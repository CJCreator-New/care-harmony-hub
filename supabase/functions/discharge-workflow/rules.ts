/**
 * Who may do what to a discharge (ADR-0014): the doctor signs, then pharmacy and billing clear in
 * either order, then the nurse releases. Sending back undoes the clearances after it.
 *
 * The database functions in supabase/pending-migrations/20261228_discharge.sql enforce the same rules
 * under a row lock; this file decides which of them to call, and with what. It has no imports and no
 * I/O, so it also runs in vitest (tests/unit/workflow5DischargePipeline.test.ts).
 */

export type Step =
  'doctor' | 'pharmacist' | 'billing' | 'nurse' | 'completed' | 'completed_ama' | 'cancelled';
export type Clearance = 'doctor' | 'pharmacy' | 'billing' | 'nurse';
export type ReturnTo = 'doctor' | 'pharmacist' | 'billing';

export interface DischargeState {
  status: string;
  current_step: Step;
  pharmacy_cleared: boolean;
  billing_cleared: boolean;
  initiated_by: string;
}

export type Decision<T> = { ok: true; value: T } | { ok: false; status: 403 | 409; error: string };

export const CLEARANCE_ROLES: Record<Clearance, readonly string[]> = {
  doctor: ['doctor'],
  pharmacy: ['pharmacist'],
  billing: ['receptionist', 'admin'],
  nurse: ['nurse'],
};

const NOT_YOUR_STEP = 'Forbidden for this workflow step';
const FINISHED = 'This discharge is already finished.';

const holds = (roles: readonly string[], allowed: readonly string[]) =>
  roles.some((role) => allowed.includes(role));

export const isFinished = (discharge: Pick<DischargeState, 'status'>) =>
  ['completed', 'completed_ama', 'cancelled'].includes(discharge.status);

/** The clearances a discharge waits for now. During staging that can be two at once. */
export function openClearances(discharge: DischargeState): Clearance[] {
  if (isFinished(discharge)) return [];
  if (discharge.current_step === 'doctor' || discharge.current_step === 'nurse') {
    return [discharge.current_step];
  }
  const open: Clearance[] = [];
  if (!discharge.pharmacy_cleared) open.push('pharmacy');
  if (!discharge.billing_cleared) open.push('billing');
  return open;
}

/**
 * Which clearance this person gives. It follows from their role, not from the step the row stands at:
 * a row that waits for pharmacy can be cleared by billing. `asked` is the queue they worked from, for
 * people who hold more than one of the roles.
 */
export function clearanceFor(
  discharge: DischargeState,
  roles: readonly string[],
  asked?: Clearance
): Decision<Clearance> {
  if (isFinished(discharge)) return { ok: false, status: 409, error: FINISHED };
  const mine = (Object.keys(CLEARANCE_ROLES) as Clearance[]).filter(
    (clearance) => holds(roles, CLEARANCE_ROLES[clearance]) && (!asked || asked === clearance)
  );
  if (mine.length === 0) return { ok: false, status: 403, error: NOT_YOUR_STEP };

  const open = openClearances(discharge);
  const next = mine.find((clearance) => open.includes(clearance));
  if (next) return { ok: true, value: next };
  if (mine.includes('nurse')) {
    return {
      ok: false,
      status: 409,
      error:
        'Discharge release locked: doctor signature, pharmacy clearance, and billing clearance are all required before nursing handover.',
    };
  }
  return { ok: false, status: 409, error: 'This discharge does not wait for you any more.' };
}

/** May this person send the discharge back there? Only to someone who has already done their part. */
export function returnDecision(
  discharge: DischargeState,
  roles: readonly string[],
  to: ReturnTo
): Decision<ReturnTo> {
  if (isFinished(discharge)) return { ok: false, status: 409, error: FINISHED };
  const step = discharge.current_step;
  if (step === 'doctor') {
    return { ok: false, status: 409, error: 'This discharge is already with the doctor.' };
  }
  const allowed =
    step === 'nurse'
      ? CLEARANCE_ROLES.nurse
      : to === 'doctor'
        ? [...CLEARANCE_ROLES.pharmacy, ...CLEARANCE_ROLES.billing]
        : CLEARANCE_ROLES.billing;
  if (!holds(roles, allowed)) return { ok: false, status: 403, error: NOT_YOUR_STEP };
  if (to === 'pharmacist' && !discharge.pharmacy_cleared) {
    return { ok: false, status: 409, error: 'This discharge is already with pharmacy.' };
  }
  if (to === 'billing' && !discharge.billing_cleared) {
    return { ok: false, status: 409, error: 'This discharge is already with billing.' };
  }
  return { ok: true, value: to };
}

export const canStart = (roles: readonly string[]) => holds(roles, ['doctor', 'admin']);

export const canCancel = (
  discharge: DischargeState,
  roles: readonly string[],
  profileId: string | null
) =>
  roles.includes('admin') ||
  (roles.includes('doctor') && profileId !== null && discharge.initiated_by === profileId);

/** Codes PostgREST and Postgres answer with when 20261228_discharge.sql has not been applied. */
const SETUP_CODES = [
  'PGRST202', // no such function
  'PGRST204', // no such column (write)
  'PGRST205', // no such table
  '42P01', // undefined table
  '42703', // undefined column
  '42804', // the step is still an integer
  '42883', // undefined function
  '22P02', // a word where the integer step is
];
export const SETUP_MISSING =
  'Discharges cannot be saved yet: the database update 20261228_discharge.sql has not been applied. Ask your administrator.';

export interface Refusal {
  status: number;
  code: 'SETUP_MISSING' | 'BALANCE_DUE' | 'ALREADY_OPEN' | 'CONFLICT' | 'FORBIDDEN' | 'REFUSED';
  error: string;
  due?: number;
}

/** What to answer when the database refuses. The rules it enforces raise "NAME: detail". */
export function refusalFor(error: { code?: string; message?: string }): Refusal {
  const message = error.message ?? '';
  if (message.startsWith('BALANCE_DUE')) {
    return {
      status: 409,
      code: 'BALANCE_DUE',
      error:
        'The patient still owes money. Take the payment, or write why they may leave without it.',
      due: Number(message.replace(/^BALANCE_DUE:\s*/, '')) || undefined,
    };
  }
  if (message.startsWith('ROLE_FORBIDDEN')) {
    return { status: 403, code: 'FORBIDDEN', error: NOT_YOUR_STEP };
  }
  if (message.startsWith('REASON_REQUIRED')) {
    return { status: 400, code: 'REFUSED', error: 'Write a reason of at least 5 characters.' };
  }
  if (message.includes('one_open_per_patient')) {
    return {
      status: 409,
      code: 'ALREADY_OPEN',
      error: 'This patient already has a discharge in progress.',
    };
  }
  if (/^(ALREADY_CLEARED|STEP_MISMATCH|TERMINAL_STATE|ILLEGAL_TRANSITION)/.test(message)) {
    return {
      status: 409,
      code: 'CONFLICT',
      error:
        'Nothing was saved: conflict detected or already updated by another user. Look at the discharge again.',
    };
  }
  if (error.code && SETUP_CODES.includes(error.code)) {
    return { status: 503, code: 'SETUP_MISSING', error: SETUP_MISSING };
  }
  return { status: 500, code: 'REFUSED', error: 'The discharge was not saved. Try again.' };
}

export interface Notice {
  role: 'doctor' | 'pharmacist' | 'receptionist' | 'nurse';
  title: string;
  message: string;
}

/** Who hears about a step, once it is saved. `patient` is "Meena Rao (MRN-0042)". */
export function noticesFor(
  action:
    'started' | 'signed_again' | 'cleared' | 'sent_back' | 'cancelled' | 'left_against_advice',
  after: DischargeState,
  patient: string,
  reason: string | null,
  before?: DischargeState
): Notice[] {
  const waitingRoles = (state: DischargeState): Notice['role'][] =>
    openClearances(state).map((clearance) =>
      clearance === 'pharmacy' ? 'pharmacist' : clearance === 'billing' ? 'receptionist' : clearance
    );
  const why = reason ? ` Reason: ${reason}` : '';

  switch (action) {
    case 'started':
    case 'signed_again':
      return [
        {
          role: 'pharmacist',
          title: 'Discharge: check the medicines',
          message: `${patient} is leaving. Pharmacy clearance is needed. Billing works on it at the same time.`,
        },
        {
          role: 'receptionist',
          title: 'Discharge: settle the bill',
          message: `${patient} is leaving. Billing clearance is needed. Pharmacy works on it at the same time.`,
        },
      ];
    case 'cleared':
      return after.current_step === 'nurse'
        ? [
            {
              role: 'nurse',
              title: 'Discharge: ready to release',
              message: `Pharmacy and billing have cleared ${patient}. Do the bedside checks, then release.`,
            },
          ]
        : [];
    case 'sent_back':
      return waitingRoles(after)
        .filter((role) => !before || !waitingRoles(before).includes(role))
        .map((role) => ({
          role,
          title: 'Discharge sent back to you',
          message: `The discharge of ${patient} needs a change.${why}`,
        }));
    case 'cancelled':
      return waitingRoles(before ?? after)
        .filter((role) => role !== 'doctor')
        .map((role) => ({
          role,
          title: 'Discharge cancelled',
          message: `${patient} is staying. Stop preparing the discharge.${why}`,
        }));
    case 'left_against_advice':
      return [
        {
          role: 'receptionist',
          title: 'Patient left against medical advice',
          message: `${patient} has left. Check what is still to be paid.`,
        },
      ];
  }
}
