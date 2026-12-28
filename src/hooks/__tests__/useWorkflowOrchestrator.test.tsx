import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schemaProblems } from '../../../tests/support/schema';
import {
  WORKFLOW_EVENT_TYPES,
  forgetRecentHandoffs,
  useWorkflowOrchestrator,
  type WorkflowEvent,
} from '../useWorkflowOrchestrator';

type Row = Record<string, unknown>;
type Filter = [string, unknown];
type Reply = { data?: unknown; error?: { message: string } | null };

const db = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  inserts: [] as { table: string; rows: Row[] }[],
  reads: [] as string[],
  failRead: new Set<string>(),
  failInsert: new Set<string>(),
  hang: false,
}));
const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.value }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const equal: Filter[] = [];
      let either: Filter[] = [];
      let within: [string, unknown[]] | null = null;
      const result = (): Promise<Reply> => {
        db.reads.push(table);
        if (db.hang) return new Promise(() => undefined);
        if (db.failRead.has(table)) {
          return Promise.resolve({ data: null, error: { message: `${table} failed` } });
        }
        const rows = (db.tables[table] ?? []).filter(
          (row) =>
            equal.every(([column, value]) => row[column] === value) &&
            (either.length === 0 || either.some(([column, value]) => row[column] === value)) &&
            (!within || within[1].includes(row[within[0]]))
        );
        return Promise.resolve({ data: rows, error: null });
      };
      const chain: Record<string, unknown> = {
        select: () => chain,
        order: () => chain,
        limit: () => chain,
        not: () => chain,
        neq: () => chain,
        eq: (column: string, value: unknown) => (equal.push([column, value]), chain),
        in: (column: string, values: unknown[]) => ((within = [column, values]), chain),
        or: (text: string) => {
          either = text.split(',').map((part) => part.split('.eq.') as unknown as Filter);
          return chain;
        },
        maybeSingle: async () => {
          const reply = await result();
          return { ...reply, data: (reply.data as Row[] | null)?.[0] ?? null };
        },
        then: (done: (reply: Reply) => unknown, failed: (error: unknown) => unknown) =>
          result().then(done, failed),
        insert: (payload: Row | Row[]) => {
          if (db.failInsert.has(table)) {
            return Promise.resolve({ error: { message: `${table} refused` } });
          }
          db.inserts.push({ table, rows: Array.isArray(payload) ? payload : [payload] });
          return Promise.resolve({ error: null });
        },
      };
      return chain;
    },
  },
}));

const HOSPITAL = 'hosp-1';
const person = (name: string, extra: Row = {}): Row => ({
  id: `profile-${name}`,
  user_id: `user-${name}`,
  hospital_id: HOSPITAL,
  is_active: true,
  ...extra,
});
const role = (name: string, kind: string): Row => ({
  user_id: `user-${name}`,
  hospital_id: HOSPITAL,
  role: kind,
});

const as = (name: string, kind: string) => {
  auth.value = {
    hospital: { id: HOSPITAL },
    profile: { id: `profile-${name}`, user_id: `user-${name}` },
    primaryRole: kind,
  };
};

const hook = () => {
  const client = new QueryClient();
  return renderHook(() => useWorkflowOrchestrator(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  }).result.current;
};
const trigger = (event: WorkflowEvent) => hook().triggerWorkflow(event);
const notices = () => db.inserts.filter((i) => i.table === 'notifications').flatMap((i) => i.rows);
const tasks = () => db.inserts.filter((i) => i.table === 'task_assignments').flatMap((i) => i.rows);

describe('hand-off notices', () => {
  beforeEach(() => {
    forgetRecentHandoffs();
    db.inserts = [];
    db.reads = [];
    db.failRead.clear();
    db.failInsert.clear();
    db.hang = false;
    db.tables = {
      patients: [
        { id: 'pat-1', first_name: 'Asha', last_name: 'Rao' },
        { id: 'pat-2', first_name: 'Ravi', last_name: 'Iyer' },
      ],
      profiles: [
        person('nurse1'),
        person('nurse2'),
        person('nurse-left', { is_active: false }),
        person('doc1'),
        person('doc2'),
        person('lab1'),
        person('pharm1'),
        person('admin1'),
        person('desk1'),
      ],
      user_roles: [
        role('nurse1', 'nurse'),
        role('nurse2', 'nurse'),
        role('nurse-left', 'nurse'),
        role('doc1', 'doctor'),
        role('doc2', 'doctor'),
        role('lab1', 'lab_technician'),
        role('pharm1', 'pharmacist'),
        role('admin1', 'admin'),
        role('desk1', 'receptionist'),
      ],
      lab_orders: [
        { id: 'lab-1', ordered_by: 'profile-doc1', test_name: 'Potassium' },
        { id: 'lab-2', ordered_by: 'profile-doc1', test_name: 'CBC' },
      ],
      prescriptions: [{ id: 'rx-1', prescribed_by: 'profile-doc2' }],
      patient_queue: [],
      consultations: [],
    };
    as('desk1', 'receptionist');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    ['2027-01-13', 'Prepare the bill. Book the follow-up for Wed 13 Jan 2027.'],
    [null, 'Prepare the bill.'],
    ['not a date', 'Prepare the bill.'],
  ])('tells the front desk the follow-up date (%s)', async (followUpDate, message) => {
    as('doc1', 'doctor');
    const outcome = await trigger({
      type: WORKFLOW_EVENT_TYPES.CONSULTATION_COMPLETED,
      patientId: 'pat-1',
      data: { followUpDate },
    });
    expect(outcome.told).toBeGreaterThan(0);
    expect(notices()[0]).toMatchObject({ title: 'Asha Rao has seen the doctor', message });
  });

  it('tells every active nurse that a patient has checked in, with live columns only', async () => {
    const outcome = await trigger({
      type: WORKFLOW_EVENT_TYPES.PATIENT_CHECKED_IN,
      patientId: 'pat-1',
      data: { queueNumber: 7 },
    });

    expect(outcome).toEqual({ told: 2 });
    expect(notices().map((n) => n.recipient_id)).toEqual(['user-nurse1', 'user-nurse2']);
    expect(notices()[0]).toMatchObject({
      title: 'Asha Rao has checked in',
      message: 'Queue number 7. Record vitals and get the patient ready.',
      action_url: '/queue',
      sender_id: 'user-desk1',
    });
    for (const notice of notices()) expect(schemaProblems('notifications', notice)).toEqual([]);
  });

  it('writes only values that the CHECKs on notifications and task_assignments allow', async () => {
    const data = { labOrderId: 'lab-1', prescriptionId: 'rx-1', reason: 'Dose?' };
    for (const [index, type] of Object.values(WORKFLOW_EVENT_TYPES).entries()) {
      as(index % 2 ? 'admin1' : 'desk1', index % 2 ? 'admin' : 'pharmacist');
      await trigger({ type, patientId: 'pat-1', data, priority: 'urgent' });
      await trigger({ type, patientId: 'pat-2', data, priority: 'low' });
    }
    expect(notices().length).toBeGreaterThan(10);
    for (const notice of notices()) {
      expect(schemaProblems('notifications', notice)).toEqual([]);
      expect(['task', 'alert', 'lab_results', 'invoice']).toContain(notice.type);
      expect(['clinical', 'administrative', 'billing']).toContain(notice.category);
      expect(['low', 'normal', 'high', 'urgent']).toContain(notice.priority);
    }
    for (const task of tasks()) {
      expect(schemaProblems('task_assignments', task)).toEqual([]);
      expect(['low', 'normal', 'high', 'urgent']).toContain(task.priority);
    }
  });

  it('sends a second patient’s result straight away: there is no cooldown', async () => {
    as('lab1', 'lab_technician');
    const { triggerWorkflow } = hook();
    const type = WORKFLOW_EVENT_TYPES.LAB_RESULTS_READY;
    await triggerWorkflow({ type, patientId: 'pat-1', data: { labOrderId: 'lab-1' } });
    await triggerWorkflow({ type, patientId: 'pat-2', data: { labOrderId: 'lab-2' } });

    expect(notices().map((n) => n.title)).toEqual([
      'Result ready for Asha Rao',
      'Result ready for Ravi Iyer',
    ]);
  });

  it('sends one notice when the hook and the screen both report the same result', async () => {
    as('lab1', 'lab_technician');
    const { triggerWorkflow } = hook();
    const type = WORKFLOW_EVENT_TYPES.LAB_RESULTS_READY;
    const [first, second] = await Promise.all([
      triggerWorkflow({
        type,
        patientId: 'pat-1',
        data: { labOrderId: 'lab-1' },
        priority: 'high',
      }),
      triggerWorkflow({
        type,
        patientId: 'pat-1',
        data: { labOrderId: 'lab-1', patientName: 'Asha Rao', orderedByUserId: 'user-doc1' },
      }),
    ]);
    expect(notices()).toHaveLength(1);
    expect(first).toEqual({ told: 1 });
    expect(second).toEqual({ told: 1 });
  });

  it('tells the ordering doctor about a result and gives them the task to review it', async () => {
    as('lab1', 'lab_technician');
    await trigger({
      type: WORKFLOW_EVENT_TYPES.LAB_RESULTS_READY,
      patientId: 'pat-1',
      data: { labOrderId: 'lab-1' },
    });
    expect(notices().map((n) => n.recipient_id)).toEqual(['user-doc1']);
    expect(tasks()).toEqual([
      expect.objectContaining({
        title: 'Review Potassium for Asha Rao',
        assigned_to: 'profile-doc1',
        assigned_by: 'profile-lab1',
        patient_id: 'pat-1',
        status: 'pending',
      }),
    ]);
  });

  it('sends a critical result as its own urgent notice, with the value', async () => {
    as('lab1', 'lab_technician');
    const { triggerWorkflow } = hook();
    await triggerWorkflow({
      type: WORKFLOW_EVENT_TYPES.LAB_RESULTS_READY,
      patientId: 'pat-1',
      data: { labOrderId: 'lab-1' },
    });
    const outcome = await triggerWorkflow({
      type: WORKFLOW_EVENT_TYPES.LAB_CRITICAL_ALERT,
      patientId: 'pat-1',
      data: { labOrderId: 'lab-1', criticalSummary: '6.9 mmol/L' },
    });
    expect(outcome).toEqual({ told: 1 });
    expect(notices().at(-1)).toMatchObject({
      title: 'Critical result: Asha Rao',
      message: 'Potassium: 6.9 mmol/L. Act on it now.',
      priority: 'urgent',
      type: 'alert',
    });
  });

  it('tells all doctors about critical vitals when no doctor is assigned, then the admin', async () => {
    as('nurse1', 'nurse');
    const event = {
      type: WORKFLOW_EVENT_TYPES.VITALS_CRITICAL_ALERT,
      patientId: 'pat-1',
      data: { summary: 'SpO2 84%' },
    };
    expect(await trigger(event)).toEqual({ told: 2 });
    expect(notices().map((n) => n.recipient_id)).toEqual(['user-doc1', 'user-doc2']);
    expect(notices()[0].message).toBe('SpO2 84%. See the patient now.');

    db.inserts = [];
    db.tables.user_roles = [role('nurse1', 'nurse'), role('admin1', 'admin')];
    expect(await trigger({ ...event, patientId: 'pat-2' })).toEqual({ told: 1, onlyAdmins: true });
    expect(notices().map((n) => n.recipient_id)).toEqual(['user-admin1']);
  });

  describe('a critical notice when the patient is assigned to somebody', () => {
    const critical = {
      type: WORKFLOW_EVENT_TYPES.VITALS_CRITICAL_ALERT,
      patientId: 'pat-1',
      data: { summary: 'SpO2 84%' },
    };
    const assignTo = (name: string) => {
      db.tables.patient_queue = [
        { patient_id: 'pat-1', assigned_to: `profile-${name}`, status: 'waiting' },
      ];
    };
    const told = () => notices().map((notice) => notice.recipient_id);

    it('tells only the assigned doctor', async () => {
      as('nurse1', 'nurse');
      assignTo('doc2');
      expect(await trigger(critical)).toEqual({ told: 1 });
      expect(told()).toEqual(['user-doc2']);
    });

    it('tells all doctors when the assigned person is not a doctor', async () => {
      as('nurse1', 'nurse');
      assignTo('nurse2');
      expect(await trigger(critical)).toEqual({ told: 2 });
      expect(told()).toEqual(['user-doc1', 'user-doc2']);
    });

    it('tells all doctors when the assigned person is the nurse who sends it', async () => {
      as('nurse1', 'nurse');
      assignTo('nurse1');
      expect(await trigger(critical)).toEqual({ told: 2 });
      expect(told()).toEqual(['user-doc1', 'user-doc2']);
    });

    it('tells the other doctors when the assigned doctor is the one who sends it', async () => {
      as('doc1', 'doctor');
      assignTo('doc1');
      expect(await trigger(critical)).toEqual({ told: 1 });
      expect(told()).toEqual(['user-doc2']);
    });

    it('tells the admin when the sender is the assigned and the only doctor', async () => {
      as('doc1', 'doctor');
      assignTo('doc1');
      db.tables.user_roles = [role('doc1', 'doctor'), role('admin1', 'admin')];
      expect(await trigger(critical)).toEqual({ told: 1, onlyAdmins: true });
      expect(told()).toEqual(['user-admin1']);
    });

    it('still tells the assigned person when the list of doctors cannot be read', async () => {
      as('nurse1', 'nurse');
      assignTo('doc2');
      db.failRead.add('user_roles');
      expect(await trigger(critical)).toEqual({ told: 1 });
      expect(told()).toEqual(['user-doc2']);
    });
  });

  it('sends "ready" to the assigned doctor only, and to all doctors when that doctor has left', async () => {
    as('nurse1', 'nurse');
    db.tables.patient_queue = [
      { patient_id: 'pat-1', assigned_to: 'profile-doc2', status: 'waiting' },
    ];
    const type = WORKFLOW_EVENT_TYPES.PATIENT_READY_FOR_DOCTOR;
    await trigger({ type, patientId: 'pat-1', data: {} });
    expect(notices().map((n) => n.recipient_id)).toEqual(['user-doc2']);

    forgetRecentHandoffs();
    db.inserts = [];
    db.tables.profiles = [person('doc1'), person('doc2', { is_active: false })];
    await trigger({ type, patientId: 'pat-1', data: {} });
    expect(notices().map((n) => n.recipient_id)).toEqual(['user-doc1']);
  });

  it('takes a pharmacist’s question to the prescriber', async () => {
    as('pharm1', 'pharmacist');
    await trigger({
      type: WORKFLOW_EVENT_TYPES.PRESCRIPTION_CLARIFICATION_REQUESTED,
      patientId: 'pat-1',
      data: { prescriptionId: 'rx-1', reason: 'Is 10 mg right for this weight?' },
    });
    expect(notices()).toEqual([
      expect.objectContaining({
        recipient_id: 'user-doc2',
        message: 'Is 10 mg right for this weight?',
      }),
    ]);
    expect(tasks()[0]).toMatchObject({ assigned_to: 'profile-doc2' });
  });

  it('says nobody was told when the insert is refused, and lets the next try through', async () => {
    db.failInsert.add('notifications');
    const event = { type: WORKFLOW_EVENT_TYPES.PATIENT_CHECKED_IN, patientId: 'pat-1', data: {} };
    expect(await trigger(event)).toEqual({ told: 0 });
    db.failInsert.clear();
    expect(await trigger(event)).toEqual({ told: 2 });
  });

  it('still sends when the patient’s name cannot be read', async () => {
    db.failRead.add('patients');
    expect(
      await trigger({ type: WORKFLOW_EVENT_TYPES.PATIENT_CHECKED_IN, patientId: 'pat-1', data: {} })
    ).toEqual({ told: 2 });
    expect(notices()[0].title).toBe('A patient has checked in');
  });

  it('gives up after 8 seconds instead of holding the screen, and never throws', async () => {
    vi.useFakeTimers();
    db.hang = true;
    const { triggerWorkflow } = hook();
    let outcome: unknown;
    void triggerWorkflow({
      type: WORKFLOW_EVENT_TYPES.PATIENT_CHECKED_IN,
      patientId: 'pat-1',
      data: {},
    }).then((value) => (outcome = value));
    await act(() => vi.advanceTimersByTimeAsync(7_900));
    expect(outcome).toBeUndefined();
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(outcome).toEqual({ told: 0 });
  });

  it('reads nothing and tells nobody for a step that needs no one', async () => {
    expect(
      await trigger({
        type: WORKFLOW_EVENT_TYPES.CONSULTATION_STARTED,
        patientId: 'pat-1',
        data: {},
      })
    ).toEqual({ told: 0 });
    expect(await trigger({ type: 'made.up', data: {} })).toEqual({ told: 0 });
    expect(db.reads).toEqual([]);
  });

  it('does not tell the front desk about a bill the front desk made', async () => {
    expect(
      await trigger({ type: WORKFLOW_EVENT_TYPES.INVOICE_CREATED, patientId: 'pat-1', data: {} })
    ).toEqual({ told: 0 });
  });
});
