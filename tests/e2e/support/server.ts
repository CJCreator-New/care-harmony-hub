/**
 * The rest of the hospital's server: sign-in, database functions, edge functions and live updates.
 * It answers only what it knows. An unknown name is refused and fails the test.
 */
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { handleDischarge, type Payload } from '../../../supabase/functions/discharge-workflow/service';
import { liveSchema, requestProblems } from '../../support/schema';
import type { Caller, Change, Database, Reply, Row } from './database';

/** Every account signs in with this. It is checked by the fake server only. */
export const PASSWORD = 'Ward-7-window!';
/** What the authenticator app of doctors and administrators shows. */
export const AUTHENTICATOR_CODE = '482913';

const NEEDS_SECOND_FACTOR = ['admin', 'doctor'];

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

const refusal = (status: number, code: string, message: string): Reply => ({
  status,
  body: { code, error_code: code, message, msg: message },
});

export class Server {
  constructor(readonly db: Database) {}

  private roleOf(userId: string) {
    return String(this.db.find('user_roles', { user_id: userId })[0]?.role);
  }

  // ------------------------------------------------------------------------------------- sign-in

  private user(userId: string) {
    const profile = this.db.find('profiles', { user_id: userId })[0];
    if (!profile) return null;
    const since = String(profile.created_at);
    return {
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email: profile.email,
      email_confirmed_at: since,
      created_at: since,
      updated_at: since,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      identities: [],
      factors: NEEDS_SECOND_FACTOR.includes(this.roleOf(userId))
        ? [
            {
              id: userId.replace(/^.{8}/, 'fac70000'),
              factor_type: 'totp',
              status: 'verified',
              friendly_name: 'Phone',
              created_at: since,
              updated_at: since,
            },
          ]
        : [],
    };
  }

  /** What Supabase Auth hands out. The app reads the level (`aal`) from inside the token. */
  session(userId: string, aal: 'aal1' | 'aal2') {
    const now = Math.floor(this.db.now().getTime() / 1000);
    const claims = { sub: userId, aud: 'authenticated', role: 'authenticated', aal };
    const more = { session_id: randomUUID(), iat: now, exp: now + 86_400 };
    return {
      access_token: `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ ...claims, ...more })}.${base64url({})}`,
      refresh_token: `refresh-${userId}-${aal}`,
      token_type: 'bearer',
      expires_in: 86_400,
      expires_at: now + 86_400,
      user: this.user(userId),
    };
  }

  caller(authorization: string): { userId: string | null } {
    try {
      const claims = JSON.parse(
        Buffer.from(authorization.split('.')[1], 'base64url').toString('utf8')
      ) as { sub?: string };
      return { userId: claims.sub ?? null };
    } catch {
      return { userId: null }; // the public key, sent before sign-in
    }
  }

  private auth(method: string, url: URL, body: Row, userId: string | null): Reply {
    const route = `${method} ${url.pathname.replace('/auth/v1/', '')}`;
    if (route === 'POST token' && url.searchParams.get('grant_type') === 'password') {
      const profile = this.db.find('profiles', { email: String(body.email).toLowerCase() })[0];
      if (!profile || body.password !== PASSWORD)
        return refusal(400, 'invalid_credentials', 'Invalid login credentials');
      return { status: 200, body: this.session(String(profile.user_id), 'aal1') };
    }
    if (route === 'POST token') {
      const [, id, aal] = /^refresh-(.*)-(aal[12])$/.exec(String(body.refresh_token)) ?? [];
      return id
        ? { status: 200, body: this.session(id, aal as 'aal1') }
        : refusal(400, 'refresh_token_not_found', 'Invalid Refresh Token');
    }
    if (!userId) return refusal(401, 'no_authorization', 'This endpoint requires a Bearer token');
    if (route === 'GET user') return { status: 200, body: this.user(userId) };
    if (route === 'POST logout') return { status: 204 };
    if (/^POST factors\/[^/]+\/challenge$/.test(route))
      return { status: 200, body: { id: randomUUID(), type: 'totp', expires_at: 4e9 } };
    if (/^POST factors\/[^/]+\/verify$/.test(route))
      return body.code === AUTHENTICATOR_CODE
        ? { status: 200, body: this.session(userId, 'aal2') }
        : refusal(422, 'mfa_verification_failed', 'Invalid TOTP code entered');
    return this.unknown(`sign-in request ${route}`);
  }

  // -------------------------------------------------------------------------- database functions

  private raise(code: string, message: string): Reply {
    return { status: 400, body: { code, message, details: null, hint: null } };
  }

  private rpc(name: string, url: URL, args: Row, caller: Caller): Reply {
    const problems = requestProblems('POST', url, args);
    if (problems.length) {
      this.db.refused.push(...problems);
      return this.raise('PGRST202', problems.join('; '));
    }
    switch (name) {
      case 'log_security_event':
      case 'reset_failed_login':
        return { status: 204 };
      case 'generate_mrn':
        return {
          status: 200,
          body: `MRN-26${String(20_000 + this.db.rows('patients').length).padStart(6, '0')}`,
        };
      case 'get_next_queue_number': {
        const today = this.db.now().toDateString();
        const numbers = this.db
          .rows('patient_queue')
          .filter((row) => new Date(String(row.created_at)).toDateString() === today)
          .map((row) => Number(row.queue_number));
        return { status: 200, body: Math.max(0, ...numbers) + 1 };
      }
      // Not in the live database yet. The app falls back to plain updates, and that is what is tested.
      case 'claim_queue_patient':
      case 'route_queue_patient':
        return {
          status: 404,
          body: { code: 'PGRST202', message: `Could not find the function public.${name}` },
        };
      case 'approve_discharge_step':
      case 'transition_discharge_workflow':
        if (caller !== 'service') return refusal(403, '42501', `permission denied for ${name}`);
        return name === 'approve_discharge_step' ? this.clearDischarge(args) : this.moveDischarge(args);
      default:
        return this.unknown(`database function ${name}()`);
    }
  }

  private openDischarge(args: Row): Row | Reply {
    const found = this.db.find('discharge_workflows', {
      id: args.p_workflow_id,
      hospital_id: args.p_hospital_id,
    })[0];
    if (!found) return this.raise('P0002', 'WORKFLOW_NOT_FOUND');
    return ['completed', 'completed_ama', 'cancelled'].includes(String(found.status))
      ? this.raise('23514', `TERMINAL_STATE: this discharge is ${String(found.status)}`)
      : found;
  }

  private actorHolds(args: Row, roles: string[]) {
    const actor = this.db.find('profiles', { id: args.p_actor_id })[0];
    return !!actor && roles.includes(this.roleOf(String(actor.user_id)));
  }

  /** approve_discharge_step of 20261228_discharge.sql, tested there on PostgreSQL. */
  private clearDischarge(args: Row): Reply {
    const before = this.openDischarge(args);
    if ('body' in before) return before as unknown as Reply;
    const by = String(args.p_clearance);
    const roles = {
      doctor: ['doctor'],
      pharmacy: ['pharmacist'],
      billing: ['receptionist', 'admin'],
      nurse: ['nurse'],
    }[by];
    if (!roles) return this.raise('23514', `INVALID_CLEARANCE: ${by}`);
    if (!this.actorHolds(args, roles)) return this.raise('42501', 'ROLE_FORBIDDEN');
    if ((by === 'doctor' || by === 'nurse') && before.current_step !== by)
      return this.raise('23514', `STEP_MISMATCH: expected ${by}, got ${String(before.current_step)}`);
    if ((by === 'pharmacy' && before.pharmacy_cleared) || (by === 'billing' && before.billing_cleared))
      return this.raise('23505', `ALREADY_CLEARED: ${by}`);
    if ((by === 'pharmacy' || by === 'billing') && before.status !== 'staging')
      return this.raise('23514', 'STEP_MISMATCH: the doctor has not signed');

    const details = { ...(args.p_metadata as Row) };
    if (by === 'billing') {
      const due = this.db
        .find('invoices', { patient_id: before.patient_id })
        .filter((invoice) => invoice.status !== 'cancelled')
        .reduce((sum, one) => sum + Math.max(Number(one.total) - Number(one.paid_amount), 0), 0);
      if (due > 0 && String(details.reason ?? '').trim().length < 5)
        return this.raise('23514', `BALANCE_DUE: ${due.toFixed(2)}`);
      details.balance_due = due;
    }
    const pharmacy = by === 'pharmacy' || !!before.pharmacy_cleared;
    const billing = by === 'billing' || !!before.billing_cleared;
    const isReady = pharmacy && billing;
    const now = this.db.now().toISOString();
    return this.saveDischarge(before, {
      doctor_signed: true,
      pharmacy_cleared: pharmacy,
      billing_cleared: billing,
      current_step:
        by === 'nurse' ? 'completed' : isReady ? 'nurse' : pharmacy ? 'billing' : 'pharmacist',
      status: by === 'nurse' ? 'completed' : isReady ? 'in_progress' : 'staging',
      ...{
        doctor: { clinical_notes: details, doctor_clearance_by: args.p_actor_id },
        pharmacy: { medication_reconciliation: details, pharmacist_reconciliation_by: args.p_actor_id },
        billing: { financial_details: details, billing_clearance_by: args.p_actor_id },
        nurse: { checkout_details: details, nurse_confirmed_by: args.p_actor_id },
      }[by],
      rejection_reason: null,
      last_action_by: args.p_actor_id,
      last_action_at: now,
    });
  }

  /** transition_discharge_workflow: sending back, cancelling, leaving against advice. */
  private moveDischarge(args: Row): Reply {
    const before = this.openDischarge(args);
    if ('body' in before) return before as unknown as Reply;
    if (before.current_step !== args.p_expected_step) return this.raise('23514', 'STEP_MISMATCH');
    const next = String(args.p_next_step);
    const reason = String(args.p_rejection_reason ?? '').trim();
    if (reason.length < 5) return this.raise('23514', 'REASON_REQUIRED');
    return this.saveDischarge(before, {
      current_step: next,
      status: args.p_next_status,
      doctor_signed: !!before.doctor_signed && next !== 'doctor',
      pharmacy_cleared: !!before.pharmacy_cleared && !['doctor', 'pharmacist'].includes(next),
      billing_cleared: !!before.billing_cleared && !['doctor', 'billing'].includes(next),
      rejection_reason: ['doctor', 'pharmacist', 'billing'].includes(next) ? reason : null,
      cancellation_reason: next === 'cancelled' ? reason : before.cancellation_reason,
      last_action_by: args.p_actor_id,
      last_action_at: this.db.now().toISOString(),
    });
  }

  private saveDischarge(before: Row, values: Row): Reply {
    const url = new URL(`http://db/rest/v1/discharge_workflows?id=eq.${String(before.id)}`);
    const saved = this.db.rest(
      'PATCH',
      url,
      (name) => (name === 'prefer' ? 'return=representation' : ''),
      values,
      'service'
    );
    return { status: 200, body: (saved.body as Row[])[0] };
  }

  // ------------------------------------------------------------------------------ edge functions

  /** A client with the service role, as the edge functions have: it ignores the access rules. */
  private readonly serviceClient = createClient('http://db', 'service-role', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const headers = new Headers(init?.headers);
        const url = new URL(String(input));
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        const reply = url.pathname.startsWith('/rest/v1/rpc/')
          ? this.rpc(url.pathname.split('/').pop()!, url, body ?? {}, 'service')
          : this.db.rest(
              init?.method ?? 'GET',
              url,
              (name) => headers.get(name) ?? '',
              body,
              'service'
            );
        return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
          status: reply.status,
          headers: { 'content-type': 'application/json', ...reply.headers },
        });
      },
    },
  });

  private async edge(name: string, body: Row, userId: string | null): Promise<Reply> {
    if (!userId) return refusal(401, 'unauthorized', 'Unauthorized');
    switch (name) {
      case 'phi-crypto':
        return this.crypt(body, userId);
      case 'discharge-workflow': {
        const profile = this.db.find('profiles', { user_id: userId })[0];
        return handleDischarge(
          this.serviceClient,
          {
            userId,
            profileId: String(profile.id),
            hospitalId: String(profile.hospital_id),
            roles: [this.roleOf(userId)],
          },
          body as unknown as Payload,
          (stage, error) => this.db.refused.push(`discharge-workflow ${stage}: ${JSON.stringify(error)}`)
        );
      }
      case 'health-check':
        return {
          status: 200,
          body: {
            status: 'healthy',
            timestamp: this.db.now().toISOString(),
            uptime: 1,
            services: { database: 'healthy', auth: 'healthy', storage: 'healthy' },
            external_apis: { email_service: 'healthy' },
            metrics: { response_time_ms: 5, memory_usage_mb: 100 },
          },
        };
      default:
        return this.unknown(`edge function ${name}`);
    }
  }

  /** phi-crypto: like the real one, it opens a text only for someone who may read its row. */
  private crypt(body: Row, userId: string): Reply {
    if (body.action === 'encrypt')
      return {
        status: 200,
        body: {
          results: (body.values as string[]).map((value) => ({
            encrypted: value ? Buffer.from(value).toString('base64') : '',
            iv: 'aXY=',
            keyVersion: 'v1',
          })),
        },
      };
    const table = String(body.resourceType ?? '').replace(/s?$/, 's');
    const row = liveSchema.tables.has(table) && this.db.find(table, { id: body.resourceId })[0];
    if (!row || !this.db.canRead(table, row, { userId })) {
      this.db.refused.push(`phi-crypto: ${this.roleOf(userId)} may not open a text of ${table}`);
      return refusal(403, 'forbidden', 'Forbidden');
    }
    return {
      status: 200,
      body: {
        results: (body.items as { encrypted: string }[]).map((item) =>
          Buffer.from(item.encrypted, 'base64').toString('utf8')
        ),
      },
    };
  }

  private unknown(what: string): Reply {
    this.db.refused.push(`The suite does not know the ${what}`);
    return refusal(404, 'not_found', `Unknown ${what}`);
  }

  // ------------------------------------------------------------------------------------ requests

  async answer(
    method: string,
    url: URL,
    header: (name: string) => string,
    body: unknown
  ): Promise<Reply> {
    const caller = this.caller(header('authorization'));
    const values = (body ?? {}) as Row;
    const name = url.pathname.split('/').pop()!;
    if (url.pathname.startsWith('/auth/v1/')) return this.auth(method, url, values, caller.userId);
    if (url.pathname.startsWith('/rest/v1/rpc/')) return this.rpc(name, url, values, caller);
    if (url.pathname.startsWith('/rest/v1/')) return this.db.rest(method, url, header, body, caller);
    if (url.pathname.startsWith('/functions/v1/')) return this.edge(name, values, caller.userId);
    return this.unknown(`address ${url.pathname}`);
  }

  /**
   * One realtime connection. It answers every join, and sends the changes a person subscribed to and
   * may read. `send` gets the text of a message.
   */
  live(send: (message: string) => void) {
    type Wanted = { id: number; event: string; table: string; filter?: string };
    const channels = new Map<string, { joinRef: unknown; caller: Caller; wanted: Wanted[] }>();
    const post = (joinRef: unknown, ref: unknown, topic: string, event: string, payload: object) =>
      send(JSON.stringify({ join_ref: joinRef, ref, topic, event, payload }));

    const stop = this.db.onChange(({ table, type, row, old }: Change) => {
      for (const [topic, { joinRef, caller, wanted }] of channels) {
        const ids = wanted
          .filter((one) => one.table === table && ['*', type].includes(one.event))
          .filter((one) => !one.filter || this.db.matches(type === 'DELETE' ? old : row, one.filter))
          .map((one) => one.id);
        if (ids.length === 0) continue;
        if (type !== 'DELETE' && !this.db.canRead(table, row, caller)) continue;
        const data = {
          schema: 'public',
          table,
          type,
          commit_timestamp: this.db.now().toISOString(),
          columns: [],
          record: row,
          old_record: type === 'INSERT' ? {} : { id: old.id },
          errors: null,
        };
        post(joinRef, null, topic, 'postgres_changes', { ids, data });
      }
    });

    return {
      stop,
      receive: (raw: string) => {
        const { join_ref: joinRef, ref, topic, event, payload } = JSON.parse(raw);
        let changes: Wanted[] = [];
        if (event === 'phx_join') {
          const asked = (payload?.config?.postgres_changes ?? []) as Omit<Wanted, 'id'>[];
          changes = asked.map((one, index) => ({ ...one, id: index + 1 }));
          for (const { table } of changes)
            if (table && !liveSchema.tables.has(table))
              this.db.refused.push(`live updates of ${table}: no such table in the live schema`);
          const caller = this.caller(String(payload?.access_token ?? ''));
          channels.set(topic, { joinRef, caller, wanted: changes });
        }
        if (event === 'phx_leave') channels.delete(topic);
        if (event === 'access_token') {
          const channel = channels.get(topic);
          if (channel) channel.caller = this.caller(String(payload?.access_token ?? ''));
        }
        post(joinRef, ref, topic, 'phx_reply', {
          status: 'ok',
          response: { postgres_changes: changes },
        });
      },
    };
  }
}
