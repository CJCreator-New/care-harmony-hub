import type { Page, Route } from '@playwright/test';
import { FIXED_NOW, rpcResults, tables } from './fixtures';

/**
 * In-browser stand-in for Supabase. No request leaves the machine.
 *
 * - `data`: synthetic rows
 * - `empty`: every table has zero rows
 * - `error`: every read fails with a 500
 * - `loading`: reads never settle
 */
export type Scenario = 'data' | 'empty' | 'error' | 'loading';

export type Role =
  'admin' | 'doctor' | 'nurse' | 'receptionist' | 'pharmacist' | 'lab_technician' | 'patient';

const ROLE_EMAIL: Record<Role, string> = {
  admin: 'admin@testgeneral.com',
  doctor: 'doctor@testgeneral.com',
  nurse: 'nurse@testgeneral.com',
  receptionist: 'reception@testgeneral.com',
  pharmacist: 'pharmacy@testgeneral.com',
  lab_technician: 'lab@testgeneral.com',
  patient: 'patient@testgeneral.com',
};

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
  'access-control-expose-headers': 'content-range',
};

const json = (route: Route, status: number, body: unknown, headers: Record<string, string> = {}) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    headers: { ...CORS, ...headers },
    body: JSON.stringify(body),
  });

/** Applies the `eq`, `neq` and `in` filters, on top-level scalar columns only. */
function applyFilters(rows: Record<string, unknown>[], params: URLSearchParams) {
  let result = rows;
  for (const [column, raw] of params) {
    if (
      ['select', 'order', 'limit', 'offset', 'or', 'and', 'on_conflict', 'columns'].includes(column)
    )
      continue;
    if (column === 'hospital_id' || column.includes('.')) continue;
    const eq = /^eq\.(.*)$/.exec(raw);
    const neq = /^neq\.(.*)$/.exec(raw);
    const inList = /^in\.\((.*)\)$/.exec(raw);
    const has = (row: Record<string, unknown>) => column in row;
    // People ids differ between mock sign-in and the fixtures, so ownership filters are not applied.
    if (/(_by|_to|doctor_id|recipient_id|user_id|profile_id)$/.test(column)) continue;
    if (eq) result = result.filter((row) => !has(row) || String(row[column]) === eq[1]);
    if (neq) result = result.filter((row) => !has(row) || String(row[column]) !== neq[1]);
    if (inList) {
      const values = inList[1].split(',').map((value) => value.replace(/^"|"$/g, ''));
      result = result.filter((row) => !has(row) || values.includes(String(row[column])));
    }
  }
  const limit = Number(params.get('limit'));
  return limit > 0 ? result.slice(0, limit) : result;
}

export async function stubBackend(page: Page, scenario: Scenario = 'data', latencyMs = 0) {
  await page.route(/https:\/\/[^/]+\.supabase\.co\//, async (route) => {
    const request = route.request();
    if (latencyMs > 0) await new Promise((done) => setTimeout(done, latencyMs));
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });

    if (scenario === 'loading' && request.method() !== 'POST') return; // left pending on purpose
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.split('/').pop() ?? '';
      if (scenario === 'loading') return;
      if (scenario === 'error') return json(route, 500, { message: 'Stubbed failure' });
      return json(route, 200, scenario === 'empty' ? null : (rpcResults[name] ?? null));
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      if (request.method() !== 'GET' && request.method() !== 'HEAD') return json(route, 201, []);
      if (scenario === 'error') return json(route, 500, { message: 'Stubbed failure' });
      const table = url.pathname.split('/').pop() ?? '';
      const source = scenario === 'empty' ? [] : (tables[table] ?? []);
      const filtered = applyFilters(source, url.searchParams);
      // The signed-in patient has exactly one record.
      const ownRecord = table === 'patients' && url.searchParams.has('user_id');
      const rows = ownRecord ? filtered.slice(0, 1) : filtered;
      const wantsObject = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object');
      if (wantsObject) {
        return rows.length > 0
          ? json(route, 200, rows[0])
          : json(route, 406, {
              code: 'PGRST116',
              details: 'The result contains 0 rows',
              message: 'No rows',
            });
      }
      const range = rows.length ? `0-${rows.length - 1}/${rows.length}` : '*/0';
      return json(route, 200, rows, { 'content-range': range });
    }
    if (url.pathname.startsWith('/functions/v1/')) return json(route, 200, {});
    return json(route, 200, {});
  });

  // Realtime: accept every join so the "connection lost" banner stays out of screenshots.
  await page.routeWebSocket(/\.supabase\.co\/realtime/, (socket) => {
    socket.onMessage((raw) => {
      const message = JSON.parse(String(raw));
      const isArray = Array.isArray(message);
      const [joinRef, ref, topic, , payload] = isArray
        ? message
        : [message.join_ref, message.ref, message.topic, message.event, message.payload];
      const changes = payload?.config?.postgres_changes ?? [];
      const response = {
        status: 'ok',
        response: {
          postgres_changes: changes.map((change: object, id: number) => ({ id, ...change })),
        },
      };
      socket.send(
        JSON.stringify(
          isArray
            ? [joinRef, ref, topic, 'phx_reply', response]
            : { topic, event: 'phx_reply', ref, join_ref: joinRef, payload: response }
        )
      );
    });
  });
}

/** Pins the clock, signs in through the DEV-only mock auth, and stubs the backend. */
export async function openAs(
  page: Page,
  role: Role | null,
  path: string,
  options: { scenario?: Scenario; theme?: 'light' | 'dark'; latencyMs?: number } = {}
) {
  await page.clock.setFixedTime(FIXED_NOW);
  await stubBackend(page, options.scenario, options.latencyMs);
  await page.addInitScript(
    ([email, theme]) => {
      if (email) window.localStorage.setItem('e2e-mock-auth-user', email);
      else window.localStorage.removeItem('e2e-mock-auth-user');
      window.localStorage.setItem('caresync-theme', theme ?? 'light');
    },
    [role ? ROLE_EMAIL[role] : null, options.theme ?? 'light'] as const
  );
  await page.goto(path);
}
