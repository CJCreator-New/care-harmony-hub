/**
 * What the discharge-workflow function reads, writes and answers. The database is a recorder: it gives
 * the rows it is told to give and keeps every query, so that a missing hospital filter or a column that
 * does not exist fails here. The SQL functions are tested in supabase/pending-migrations/tests.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { handleDischarge, type Actor } from '../../supabase/functions/discharge-workflow/service';
import { schemaProblems } from '../support/schema';

type Row = Record<string, unknown>;
interface Query {
  table: string;
  filters: Row;
  inserted?: Row | Row[];
}

let rows: Record<string, Row[]>;
let errors: Record<string, { code?: string; message: string }>;
let queries: Query[];
let calls: { name: string; args: Row }[];

const matches = (row: Row, filters: Row) =>
  Object.entries(filters).every(([column, wanted]) =>
    Array.isArray(wanted) ? wanted.includes(row[column]) : row[column] === wanted
  );

const db = {
  from(table: string) {
    const query: Query = { table, filters: {} };
    queries.push(query);
    const answer = (single: boolean) => {
      const error = errors[query.inserted ? `insert ${table}` : table] ?? null;
      if (error) return { data: null, error };
      if (query.inserted) {
        const saved = Array.isArray(query.inserted)
          ? query.inserted
          : { id: 'wf-new', pharmacy_cleared: false, billing_cleared: false, ...query.inserted };
        return { data: saved, error: null };
      }
      const found = (rows[table] ?? []).filter((row) => matches(row, query.filters));
      return { data: single ? (found[0] ?? null) : found, error: null };
    };
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => ((query.filters[column] = value), builder),
      in: (column: string, value: unknown[]) => ((query.filters[column] = value), builder),
      insert: (payload: Row | Row[]) => ((query.inserted = payload), builder),
      maybeSingle: async () => answer(true),
      single: async () => answer(true),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(answer(false)).then(resolve),
    };
    return builder;
  },
  rpc: async (name: string, args: object) => {
    calls.push({ name, args: args as Row });
    if (errors[name]) return { data: null, error: errors[name] };
    return { data: rows[name]?.[0] ?? null, error: null };
  },
};

const H = 'hospital-a';
const person = (id: string, role: string, active = true) => {
  rows.profiles.push({ id: `p-${id}`, user_id: `u-${id}`, hospital_id: H, is_active: active });
  rows.user_roles.push({ user_id: `u-${id}`, role, hospital_id: H });
};
const as = (id: string, ...roles: string[]): Actor => ({
  userId: `u-${id}`,
  profileId: `p-${id}`,
  hospitalId: H,
  roles,
});
const workflow = (more: Row = {}): Row => ({
  id: 'wf-1',
  hospital_id: H,
  patient_id: 'patient-1',
  initiated_by: 'p-dev',
  status: 'staging',
  current_step: 'pharmacist',
  pharmacy_cleared: false,
  billing_cleared: false,
  ...more,
});
const notices = () =>
  queries.flatMap((query) =>
    query.table === 'notifications' && query.inserted ? (query.inserted as Row[]) : []
  );
/** The update that makes admission_id optional is part of 20261228_discharge.sql. */
const problems = (table: string, payload: Row) =>
  schemaProblems(table, payload).filter((problem) => !problem.includes('admission_id: required'));

beforeEach(() => {
  rows = {
    profiles: [],
    user_roles: [],
    patients: [
      { id: 'patient-1', hospital_id: H, first_name: 'Meena', last_name: 'Rao', mrn: 'M-42' },
    ],
    discharge_workflows: [workflow()],
  };
  errors = {};
  queries = [];
  calls = [];
  person('dev', 'doctor');
  person('priya', 'pharmacist');
  person('gone', 'pharmacist', false);
  person('rohan', 'receptionist');
  person('nisha', 'nurse');
});

describe('starting a discharge', () => {
  const start = {
    action: 'initiate',
    patientId: 'patient-1',
    metadata: { diagnosis: 'Asthma' },
  } as const;

  it('writes only columns that exist, with profile ids for people', async () => {
    const reply = await handleDischarge(db, as('dev', 'doctor'), start);

    expect(reply.status).toBe(200);
    const saved = queries.find((q) => q.table === 'discharge_workflows' && q.inserted)!
      .inserted as Row;
    expect(problems('discharge_workflows', saved)).toEqual([]);
    expect(saved).toMatchObject({
      hospital_id: H,
      initiated_by: 'p-dev',
      last_action_by: 'p-dev',
      status: 'staging',
      doctor_signed: true,
      clinical_notes: { diagnosis: 'Asthma' },
    });
  });

  it('tells active pharmacists and the front desk, and answers how many were told', async () => {
    const reply = await handleDischarge(db, as('dev', 'doctor'), start);

    expect(reply.body.told).toEqual({ pharmacist: 1, receptionist: 1 });
    expect(notices().map((notice) => notice.recipient_id)).toEqual(['u-priya', 'u-rohan']);
    for (const notice of notices()) {
      expect(schemaProblems('notifications', notice)).toEqual([]);
      expect(notice.action_url).toBe('/workflow/discharge');
      expect(notice.message).toContain('Meena Rao (M-42)');
    }
  });

  it('answers 0 when the notice could not be written, and still saves the discharge', async () => {
    errors['insert notifications'] = { message: 'refused' };
    const reply = await handleDischarge(db, as('dev', 'doctor'), start);
    expect(reply.status).toBe(200);
    expect(reply.body.told).toEqual({ pharmacist: 0, receptionist: 0 });
  });

  it('refuses a patient of another hospital, and roles that may not start one', async () => {
    rows.patients[0].hospital_id = 'hospital-b';
    expect((await handleDischarge(db, as('dev', 'doctor'), start)).status).toBe(403);
    expect((await handleDischarge(db, as('nisha', 'nurse'), start)).status).toBe(403);
    expect(queries.some((query) => query.inserted)).toBe(false);
  });

  it('says that the database update is missing', async () => {
    errors['insert discharge_workflows'] = {
      code: 'PGRST204',
      message: "Could not find the 'doctor_signed' column",
    };
    expect(await handleDischarge(db, as('dev', 'doctor'), start)).toMatchObject({
      status: 503,
      body: { code: 'SETUP_MISSING' },
    });
  });
});

describe('clearing', () => {
  it('lets billing clear a discharge that stands at pharmacy (used to answer 403)', async () => {
    rows.approve_discharge_step = [workflow({ billing_cleared: true })];
    const reply = await handleDischarge(db, as('rohan', 'receptionist'), {
      action: 'approve',
      workflowId: 'wf-1',
      metadata: { invoices: [] },
    });

    expect(reply.status).toBe(200);
    expect(calls[0]).toMatchObject({
      name: 'approve_discharge_step',
      args: {
        p_clearance: 'billing',
        p_actor_id: 'p-rohan',
        p_hospital_id: H,
        p_metadata: { invoices: [] },
      },
    });
  });

  it('lets the doctor sign again after it came back (used to answer 400)', async () => {
    rows.discharge_workflows = [workflow({ status: 'in_progress', current_step: 'doctor' })];
    rows.approve_discharge_step = [workflow()];
    const reply = await handleDischarge(db, as('dev', 'doctor'), {
      action: 'approve',
      workflowId: 'wf-1',
      reason: 'Changed the dose',
    });
    expect(reply.status).toBe(200);
    expect(calls[0].args).toMatchObject({
      p_clearance: 'doctor',
      p_metadata: { reason: 'Changed the dose' },
    });
    expect(reply.body.told).toEqual({ pharmacist: 1, receptionist: 1 });
  });

  it('passes on the amount that is still owed', async () => {
    errors.approve_discharge_step = { code: '23514', message: 'BALANCE_DUE: 1200.00' };
    const reply = await handleDischarge(db, as('rohan', 'receptionist'), {
      action: 'approve',
      workflowId: 'wf-1',
    });
    expect(reply).toMatchObject({ status: 409, body: { code: 'BALANCE_DUE', due: 1200 } });
    expect(notices()).toEqual([]);
  });

  it('tells the nurse once both have cleared', async () => {
    rows.discharge_workflows = [workflow({ billing_cleared: true })];
    rows.approve_discharge_step = [
      workflow({
        status: 'in_progress',
        current_step: 'nurse',
        pharmacy_cleared: true,
        billing_cleared: true,
      }),
    ];
    const reply = await handleDischarge(db, as('priya', 'pharmacist'), {
      action: 'approve',
      workflowId: 'wf-1',
    });
    expect(reply.body.told).toEqual({ nurse: 1 });
  });
});

describe('sending back, cancelling and leaving against advice', () => {
  it('sends it to the doctor with the reason, and tells that doctor', async () => {
    person('other', 'doctor');
    rows.transition_discharge_workflow = [
      workflow({ status: 'in_progress', current_step: 'doctor' }),
    ];
    const reply = await handleDischarge(db, as('priya', 'pharmacist'), {
      action: 'reject',
      workflowId: 'wf-1',
      reason: 'Two blood thinners',
    });

    expect(calls[0]).toMatchObject({
      name: 'transition_discharge_workflow',
      args: {
        p_next_step: 'doctor',
        p_next_status: 'in_progress',
        p_rejection_reason: 'Two blood thinners',
      },
    });
    expect(reply.body.told).toEqual({ doctor: 1 });
    expect(notices()[0]).toMatchObject({ recipient_id: 'u-dev' });
  });

  it.each(['reject', 'cancel', 'discharge_ama'] as const)(
    'asks for a reason: %s',
    async (action) => {
      const reply = await handleDischarge(db, as('dev', 'doctor', 'admin'), {
        action,
        workflowId: 'wf-1',
        reason: 'no',
      });
      expect(reply.status).toBe(400);
      expect(calls).toEqual([]);
    }
  );

  it('keeps the reason for a cancellation', async () => {
    rows.transition_discharge_workflow = [
      workflow({ status: 'cancelled', current_step: 'cancelled' }),
    ];
    await handleDischarge(db, as('dev', 'doctor'), {
      action: 'cancel',
      workflowId: 'wf-1',
      reason: 'Fever again',
    });
    expect(calls[0].args).toMatchObject({
      p_next_step: 'cancelled',
      p_rejection_reason: 'Fever again',
    });
  });

  it('closes the discharge in progress when the patient leaves against advice', async () => {
    rows.transition_discharge_workflow = [
      workflow({ status: 'completed_ama', current_step: 'completed_ama' }),
    ];
    await handleDischarge(db, as('dev', 'doctor'), {
      action: 'discharge_ama',
      patientId: 'patient-1',
      reason: 'Wants to go home',
    });
    expect(calls[0].args).toMatchObject({ p_workflow_id: 'wf-1', p_next_step: 'completed_ama' });
  });

  it('records it in one write when there was no discharge in progress', async () => {
    rows.discharge_workflows = [];
    const reply = await handleDischarge(db, as('dev', 'doctor'), {
      action: 'discharge_ama',
      patientId: 'patient-1',
      reason: 'Wants to go home',
    });
    expect(reply.status).toBe(200);
    const saved = queries.find((q) => q.inserted)!.inserted as Row;
    expect(problems('discharge_workflows', saved)).toEqual([]);
    expect(saved).toMatchObject({
      status: 'completed_ama',
      metadata: { last_reason: 'Wants to go home' },
    });
  });
});

describe('other hospitals', () => {
  it('does not find a discharge of another hospital', async () => {
    rows.discharge_workflows = [workflow({ hospital_id: 'hospital-b' })];
    const reply = await handleDischarge(db, as('priya', 'pharmacist'), {
      action: 'approve',
      workflowId: 'wf-1',
    });
    expect(reply.status).toBe(404);
    expect(calls).toEqual([]);
  });

  it('names the hospital of the caller in every query', async () => {
    rows.transition_discharge_workflow = [
      workflow({ status: 'in_progress', current_step: 'doctor' }),
    ];
    await handleDischarge(db, as('priya', 'pharmacist'), {
      action: 'reject',
      workflowId: 'wf-1',
      reason: 'Two blood thinners',
    });
    await handleDischarge(db, as('dev', 'doctor'), { action: 'initiate', patientId: 'patient-1' });
    for (const query of queries.filter((q) => !q.inserted)) {
      expect(query.filters, query.table).toHaveProperty('hospital_id', H);
    }
    for (const call of calls) expect(call.args.p_hospital_id).toBe(H);
  });

  it('refuses someone without a staff profile', async () => {
    const reply = await handleDischarge(
      db,
      { ...as('dev', 'doctor'), profileId: null },
      {
        action: 'initiate',
        patientId: 'patient-1',
      }
    );
    expect(reply.status).toBe(403);
  });
});
