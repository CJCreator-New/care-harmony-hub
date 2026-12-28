/**
 * SEC-009 / REL-002: a discharge stays inside its hospital, each role does only its own part, and two
 * people who act at once cannot both win.
 *
 * This runs the code that the server runs. The database half (row lock, roles, billing at ₹0) runs on a
 * real Postgres in supabase/pending-migrations/tests/20261228-discharge/run.sh; here only its text is
 * checked, so that nobody drops the lock or opens the functions to signed-in users.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  clearanceFor,
  refusalFor,
  type Clearance,
} from '../../supabase/functions/discharge-workflow/rules';
import { handleDischarge, type Payload } from '../../supabase/functions/discharge-workflow/service';

const OTHER = 'hospital-b';

/** A database that holds one discharge and one patient of another hospital, and records what is asked. */
function databaseOf(hospital: string) {
  const rpcs: string[] = [];
  const writes: string[] = [];
  const row = {
    id: 'wf-b',
    hospital_id: hospital,
    patient_id: 'patient-b',
    initiated_by: 'p-b',
    status: 'staging',
    current_step: 'pharmacist',
    pharmacy_cleared: false,
    billing_cleared: false,
  };
  const db = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const rows: Record<string, Record<string, unknown>> = {
        discharge_workflows: row,
        patients: { id: 'patient-b', hospital_id: hospital },
      };
      const find = async () => {
        const candidate = rows[table];
        const isMatch =
          !!candidate &&
          Object.entries(filters).every(([column, wanted]) =>
            Array.isArray(wanted)
              ? wanted.includes(candidate[column])
              : candidate[column] === wanted
          );
        return { data: isMatch ? candidate : null, error: null };
      };
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => ((filters[column] = value), builder),
        in: (column: string, value: unknown[]) => ((filters[column] = value), builder),
        insert: () => (writes.push(table), builder),
        maybeSingle: find,
        single: find,
      };
      return builder;
    },
    rpc: async (name: string) => (rpcs.push(name), { data: null, error: null }),
  };
  return { db, rpcs, writes };
}

const ALL_ROLES = ['doctor', 'admin', 'pharmacist', 'receptionist', 'nurse'];
const caller = { userId: 'u-a', profileId: 'p-a', hospitalId: 'hospital-a', roles: ALL_ROLES };

describe('SEC-009: another hospital', () => {
  const byWorkflow: Payload[] = [
    { action: 'approve', workflowId: 'wf-b' },
    { action: 'reject', workflowId: 'wf-b', reason: 'a real reason' },
    { action: 'cancel', workflowId: 'wf-b', reason: 'a real reason' },
    { action: 'discharge_ama', workflowId: 'wf-b', reason: 'a real reason' },
  ];
  it.each(byWorkflow)('$action answers 404 and changes nothing', async (payload) => {
    const { db, rpcs, writes } = databaseOf(OTHER);
    const reply = await handleDischarge(db, caller, payload);
    expect(reply.status).toBe(404);
    expect(rpcs).toEqual([]);
    expect(writes).toEqual([]);
  });

  const byPatient: Payload[] = [
    { action: 'initiate', patientId: 'patient-b' },
    { action: 'discharge_ama', patientId: 'patient-b', reason: 'a real reason' },
  ];
  it.each(byPatient)('$action for their patient answers 403', async (payload) => {
    const { db, writes } = databaseOf(OTHER);
    const reply = await handleDischarge(db, caller, payload);
    expect(reply.status).toBe(403);
    expect(writes).toEqual([]);
  });
});

describe('each role gives only its own clearance', () => {
  const open = {
    status: 'staging',
    current_step: 'pharmacist',
    pharmacy_cleared: false,
    billing_cleared: false,
    initiated_by: 'p-b',
  };
  const others: [string, Clearance][] = [
    ['pharmacist', 'billing'],
    ['receptionist', 'pharmacy'],
    ['nurse', 'pharmacy'],
    ['nurse', 'billing'],
    ['doctor', 'pharmacy'],
    ['doctor', 'billing'],
  ];
  it.each(others)('%s cannot clear for %s', (role, clearance) => {
    expect(clearanceFor(open, [role], clearance)).toMatchObject({ ok: false });
  });
});

describe('REL-002: two people at once', () => {
  const migration = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/pending-migrations/20261228_discharge.sql'),
    'utf8'
  );

  it('answers 409 to the one who came second', () => {
    expect(refusalFor({ code: 'P0001', message: 'STEP_MISMATCH' })).toMatchObject({
      status: 409,
      code: 'CONFLICT',
    });
  });

  it('locks the row in both functions', () => {
    expect(migration.match(/FOR UPDATE/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('lets only the server call them', () => {
    for (const name of ['approve_discharge_step', 'transition_discharge_workflow']) {
      const grants = [
        ...migration.matchAll(new RegExp(`GRANT EXECUTE ON FUNCTION[^;]*${name}[^;]*;`, 'g')),
      ];
      expect(grants.length).toBeGreaterThan(0);
      for (const [grant] of grants) expect(grant).not.toMatch(/\b(anon|authenticated|PUBLIC)\b/);
    }
  });
});
