import type { Page, Request, Route } from '@playwright/test';
import { requestProblems } from '../../support/schema';
import { FIXED_NOW, rpcResults, tables } from './fixtures';

/**
 * In-browser stand-in for Supabase. No request leaves the machine.
 *
 * - `data`: synthetic rows
 * - `empty`: every table has zero rows, except the hospital and the signed-in patient's own record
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

/** The auth user that owns `patients[0]` in the fixtures. */
const PATIENT_USER_ID = '00000000-0000-0000-0000-000000000016';

/**
 * Mock sign-in creates no Supabase session, but the patient pages find their own record through
 * one. Without this they show "Could not load" however healthy the backend is. Not a real token.
 */
const patientSession = JSON.stringify({
  access_token: 'stub.stub.stub',
  refresh_token: 'stub',
  token_type: 'bearer',
  expires_in: 86_400,
  expires_at: Math.floor(FIXED_NOW.getTime() / 1000) + 86_400,
  user: { id: PATIENT_USER_ID, aud: 'authenticated', email: ROLE_EMAIL.patient },
});

/** The path each page was opened with, so `settle` can tell when a guard sent it somewhere else. */
export const requestedPath = new WeakMap<Page, string>();

/** What a page asked for that the live database does not have. `settle` fails the test on it. */
export const refusedRequests = new WeakMap<Page, Set<string>>();

const bodyOf = (request: Request): unknown => {
  try {
    return request.postDataJSON();
  } catch {
    return undefined;
  }
};

/** AI is off by default. The stub turns it on in these places so that its screens are checked too. */
const WITH_AI = /^\/(consultations\/.+|settings)$/;

const HEALTH_REPORT = {
  status: 'healthy',
  timestamp: FIXED_NOW.toISOString(),
  uptime: 86_400,
  services: { database: 'healthy', auth: 'healthy', storage: 'healthy' },
  external_apis: { email_service: 'healthy' },
  metrics: { response_time_ms: 42, memory_usage_mb: 128 },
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

/** People ids differ between mock sign-in and the fixtures, so ownership filters are not applied. */
const OWNERSHIP = /(_by|_to|doctor_id|recipient_id|sender_id|user_id|profile_id)$/;

/** Whether one term of an `or` filter, such as `name.ilike.%25para%25`, is true for the row. */
function isTrue(row: Record<string, unknown>, term: string) {
  const [, column, path, operator, value] = /^(\w+)((?:->>?\w+)*)\.(\w+)\.(.*)$/s.exec(term) ?? [];
  if (!column || !(column in row)) return false;
  const actual = path
    .split(/->>?/)
    .slice(1)
    .reduce<unknown>(
      (at, key) => (at as Record<string, unknown> | null)?.[key] ?? null,
      row[column]
    );
  if (operator === 'is') return actual === null;
  if (actual === null || actual === undefined) return false;
  if (operator === 'eq') return String(actual) === value;
  if (operator === 'neq') return String(actual) !== value;
  if (operator === 'ilike')
    return String(actual).toLowerCase().includes(value.replace(/[%*]/g, '').toLowerCase());
  return true;
}

/** Applies the `eq`, `neq`, `in` and `or` filters, on top-level scalar columns only. */
function applyFilters(rows: Record<string, unknown>[], params: URLSearchParams) {
  let result = rows;
  for (const [column, raw] of params) {
    if (column === 'or') {
      const terms = raw.replace(/^\(|\)$/g, '').split(/,(?=\w+(?:->>?\w+)*\.\w+\.)/);
      if (!terms.some((term) => OWNERSHIP.test(term.split('.')[0])))
        result = result.filter((row) => terms.some((term) => isTrue(row, term)));
      continue;
    }
    if (['select', 'order', 'limit', 'offset', 'and', 'on_conflict', 'columns'].includes(column))
      continue;
    if (column === 'hospital_id' || column.includes('.')) continue;
    const eq = /^eq\.(.*)$/.exec(raw);
    const neq = /^neq\.(.*)$/.exec(raw);
    const inList = /^in\.\((.*)\)$/.exec(raw);
    const has = (row: Record<string, unknown>) => column in row;
    if (OWNERSHIP.test(column)) continue;
    if (eq) result = result.filter((row) => !has(row) || String(row[column]) === eq[1]);
    if (neq) result = result.filter((row) => !has(row) || String(row[column]) !== neq[1]);
    if (inList) {
      const values = inList[1].split(',').map((value) => value.replace(/^"|"$/g, ''));
      result = result.filter((row) => !has(row) || values.includes(String(row[column])));
    }
  }
  return result;
}

/** Sorts by the `order` parameter, such as `check_in_time.asc,id.desc`, on top-level columns only. */
function applyOrder(rows: Record<string, unknown>[], order: string | null) {
  const keys = (order ?? '').split(',').map((key) => key.split('.'));
  return [...rows].sort((a, b) => {
    for (const [column, direction] of keys) {
      const [left, right] = [a[column], b[column]];
      if (left === right || left == null || right == null) continue;
      return (left < right ? -1 : 1) * (direction === 'desc' ? -1 : 1);
    }
    return 0;
  });
}

/** One time for every answer, or a time for each table. */
type Latency = number | ((table: string) => number);

export async function stubBackend(page: Page, scenario: Scenario = 'data', latencyMs: Latency = 0) {
  await page.route(/https:\/\/[^/]+\.supabase\.co\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const wait =
      typeof latencyMs === 'number' ? latencyMs : latencyMs(url.pathname.split('/').pop() ?? '');
    if (wait > 0) await new Promise((done) => setTimeout(done, wait));
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });

    // Answer an impossible question the way PostgREST does, whatever the scenario.
    const problems = requestProblems(request.method(), url, bodyOf(request));
    if (problems.length > 0) {
      const refused = refusedRequests.get(page) ?? new Set();
      problems.forEach((problem) => refused.add(problem));
      refusedRequests.set(page, refused);
      return json(route, 400, { code: 'PGRST204', message: problems.join('; ') });
    }

    if (url.pathname === '/rest/v1/feature_flags' && WITH_AI.test(requestedPath.get(page) ?? ''))
      return json(route, 200, [{ flag_name: 'ai_assistance', enabled: true }]);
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
      // The signed-in patient has exactly one record.
      const ownRecord = table === 'patients' && url.searchParams.has('user_id');
      const kept = ownRecord || table === 'hospitals';
      const source = scenario === 'empty' && !kept ? [] : (tables[table] ?? []);
      const matching = applyOrder(
        applyFilters(source, url.searchParams),
        url.searchParams.get('order')
      );
      const limit = ownRecord ? 1 : Number(url.searchParams.get('limit')) || matching.length;
      const rows = matching.slice(0, limit);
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
      const range = rows.length ? `0-${rows.length - 1}/${matching.length}` : '*/0';
      return json(route, 200, rows, { 'content-range': range });
    }
    if (url.pathname.startsWith('/functions/v1/')) {
      if (scenario === 'loading') return;
      if (scenario === 'error') return json(route, 500, { message: 'Stubbed failure' });
      return json(route, 200, url.pathname.endsWith('/health-check') ? HEALTH_REPORT : {});
    }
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
  options: { scenario?: Scenario; theme?: 'light' | 'dark'; latencyMs?: Latency } = {}
) {
  requestedPath.set(page, path.split('?')[0]);
  await page.clock.setFixedTime(FIXED_NOW);
  await stubBackend(page, options.scenario, options.latencyMs);
  await page.addInitScript(
    ([email, theme, session]) => {
      if (email) window.localStorage.setItem('e2e-mock-auth-user', email);
      else window.localStorage.removeItem('e2e-mock-auth-user');
      window.localStorage.setItem('caresync-theme', theme);
      if (session) window.sessionStorage.setItem('sb-stub-auth-token', session);
    },
    [
      role ? ROLE_EMAIL[role] : null,
      options.theme ?? 'light',
      role === 'patient' ? patientSession : null,
    ] as const
  );
  await page.goto(path);
}
