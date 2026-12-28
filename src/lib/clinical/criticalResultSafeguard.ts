/**
 * Critical results in the status dock (roadmap S0-08, ADR-0010).
 *
 * Every page shows each critical laboratory result or scan whose read-back has not been recorded.
 * More people see it as time passes, in step with the ladder of ADR-0005, so an unanswered result
 * cannot stay invisible:
 *
 *   0 min   ordering doctor, laboratory and admins
 *   5 min   and every doctor and nurse in the hospital
 *  10 min   the same people, who are now asked for the Emergency Department
 *  15 min   the same people, who are now asked for the Medical Director
 *
 * The source is `lab_orders` alone (`is_critical` and `results.acknowledgment`), so the dock works
 * even when the server's own notices do not. Only the recorded read-back clears it for everybody;
 * a doctor's or nurse's receipt hides it for that person.
 */

export type SafeguardStage = 'primary' | 'on_call' | 'ed';

export interface CriticalLabOrderLike {
  readonly id: string;
  readonly is_critical?: boolean | null;
  readonly status?: string | null;
  readonly ordered_by?: string | null;
  readonly completed_at?: string | null;
  readonly critical_notified_at?: string | null;
  readonly updated_at?: string | null;
  readonly results?: unknown;
}

export interface SafeguardViewer {
  /** profiles.id of the viewer (lab_orders.ordered_by references profiles.id). */
  readonly profileId?: string | null;
  readonly roles: readonly string[];
}

export interface SafeguardAlert<T extends CriticalLabOrderLike = CriticalLabOrderLike> {
  readonly order: T;
  readonly stage: SafeguardStage;
  readonly minutesOpen: number;
  readonly isOrderingClinician: boolean;
}

export const ON_CALL_AFTER_MIN = 5;
export const ED_AFTER_MIN = 10;
const DIRECTOR_AFTER_MIN = 15;
/** From here a result shares one line with the other old ones, so that they cannot hide a new one. */
export const OLD_AFTER_MIN = 72 * 60;

const LAB_AND_ADMIN = ['lab_technician', 'admin'];
const WIDE_AUDIENCE = ['doctor', 'nurse'];

export function readBackRecorded(results: unknown): boolean {
  if (!results || typeof results !== 'object') return false;
  const ack = (results as Record<string, unknown>).acknowledgment;
  return (
    !!ack &&
    typeof ack === 'object' &&
    (ack as Record<string, unknown>).verbalReadBackConfirmed === true
  );
}

/** The same question for the database, as an `or` filter on `lab_orders`. */
export const NO_READ_BACK =
  'results->acknowledgment->>verbalReadBackConfirmed.is.null,results->acknowledgment->>verbalReadBackConfirmed.neq.true';

/** A critical finding on a scan is known before the report is final. */
function foundAt(results: unknown): unknown {
  const imaging = (results as { imaging?: { criticalFoundAt?: unknown } } | null)?.imaging;
  return imaging?.criticalFoundAt;
}

/**
 * When the result was known. The time of the notice comes after that: a notice that arrives late
 * must not set the clock back.
 */
export function criticalSince(order: CriticalLabOrderLike): number | null {
  const known = [
    foundAt(order.results),
    order.completed_at,
    order.critical_notified_at,
    order.updated_at,
  ];
  for (const v of known) {
    if (typeof v === 'string') {
      const t = new Date(v).getTime();
      if (Number.isFinite(t)) return t;
    }
  }
  return null;
}

export function stageFor(minutesOpen: number): SafeguardStage {
  if (minutesOpen >= ED_AFTER_MIN) return 'ed';
  if (minutesOpen >= ON_CALL_AFTER_MIN) return 'on_call';
  return 'primary';
}

/**
 * Returns the alerts this viewer must see, oldest first. An order with no usable
 * timestamp is treated as already overdue (fail closed).
 */
export function selectSafeguardAlerts<T extends CriticalLabOrderLike>(
  orders: readonly T[],
  viewer: SafeguardViewer,
  now: number,
  receiptsByViewer: ReadonlySet<string> = new Set()
): SafeguardAlert<T>[] {
  const roles = viewer.roles.map((r) => r.toLowerCase());
  const isLabOrAdmin = roles.some((r) => LAB_AND_ADMIN.includes(r));
  const isWide = roles.some((r) => WIDE_AUDIENCE.includes(r));

  const out: SafeguardAlert<T>[] = [];
  for (const order of orders) {
    if (!order.is_critical) continue;
    if ((order.status ?? '').toLowerCase() === 'cancelled') continue;
    if (readBackRecorded(order.results)) continue;

    const since = criticalSince(order);
    const minutesOpen =
      since === null ? ED_AFTER_MIN : Math.max(0, Math.floor((now - since) / 60000));
    const stage = stageFor(minutesOpen);
    const isOrderingClinician = !!viewer.profileId && order.ordered_by === viewer.profileId;

    const visible = isLabOrAdmin || isOrderingClinician || (isWide && stage !== 'primary');
    if (!visible) continue;
    // A clinician's receipt hides the alert for them; the lab and admins keep
    // seeing it until the read-back is recorded.
    if (!isLabOrAdmin && receiptsByViewer.has(order.id)) continue;

    out.push({ order, stage, minutesOpen, isOrderingClinician });
  }
  return out.sort((a, b) => b.minutesOpen - a.minutesOpen);
}

export type SafeguardRole = 'lab_technician' | 'doctor' | 'nurse' | 'admin';

interface Now {
  role: SafeguardRole;
  minutesOpen: number;
  /** This doctor ordered the test. */
  isOrderingClinician?: boolean;
  /** Who found the critical result and waits for the read-back. */
  from?: 'the laboratory' | 'radiology';
}

/** What this person does now, by the steps of docs/operations/CRITICAL_RESULT_ESCALATION_SOP.md. */
export function safeguardInstruction({
  role,
  minutesOpen,
  isOrderingClinician = false,
  from = 'the laboratory',
}: Now): string {
  const isDirectorsTurn = minutesOpen >= DIRECTOR_AFTER_MIN;
  const stage = stageFor(minutesOpen);
  if (role === 'lab_technician') {
    if (isDirectorsTurn) return 'Phone the Medical Director or the administrator on duty.';
    if (stage === 'ed') return 'Phone the Emergency Department lead.';
    return stage === 'on_call' ? 'Phone the on-call doctor.' : 'Phone the ordering doctor.';
  }
  if (isOrderingClinician) return `See your patient, then phone ${from} and read the result back.`;
  if (role === 'admin') {
    return isDirectorsTurn
      ? `If you are on duty, phone ${from} now.`
      : `Check that ${from} is phoning a doctor.`;
  }
  if (role === 'nurse') {
    return stage === 'on_call'
      ? 'See the patient and phone the on-call doctor.'
      : 'See the patient and phone the Emergency Department doctor.';
  }
  return stage === 'on_call'
    ? `If you are on call, see the patient and phone ${from}.`
    : `On call or in the Emergency Department: see the patient now and phone ${from}.`;
}

/** The step of the telephone procedure that is due, for everybody. */
export function safeguardStep(minutesOpen: number): string {
  if (minutesOpen >= DIRECTOR_AFTER_MIN)
    return 'Step 4 of 4, after 15 minutes: the Medical Director or the administrator on duty. Write an incident report.';
  const [step, minutes, who, next] = {
    primary: [1, 0, 'the ordering doctor', 'the on-call doctor at 5 minutes'],
    on_call: [2, 5, 'the on-call doctor', 'the Emergency Department at 10 minutes'],
    ed: [
      3,
      10,
      'the Emergency Department lead or charge nurse',
      'the Medical Director or the administrator on duty at 15 minutes',
    ],
  }[stageFor(minutesOpen)];
  return `Step ${step} of 4, ${minutes ? `after ${minutes} minutes` : 'at once'}: ${who}. Next: ${next}.`;
}

/** The same words for the public pages, which show what the doctors see. */
export const stageInstruction = (stage: SafeguardStage, isLabOrAdmin: boolean): string =>
  safeguardInstruction({
    role: isLabOrAdmin ? 'lab_technician' : 'doctor',
    isOrderingClinician: stage === 'primary',
    minutesOpen: { primary: 0, on_call: ON_CALL_AFTER_MIN, ed: ED_AFTER_MIN }[stage],
  });

/**
 * "Serum potassium 6.8 mmol/L": the test and what was found, in one line. The full text of the
 * laboratory is one press away.
 */
export function criticalHeadline(
  order: Pick<CriticalLabOrderLike, 'results'> & {
    readonly test_name: string;
    readonly result_notes?: string | null;
  }
): string {
  const { criticalSummary } = (order.results ?? {}) as { criticalSummary?: unknown };
  const summary = typeof criticalSummary === 'string' ? criticalSummary.trim() : '';
  const notes = (order.result_notes ?? '').trim().replace(/^impression:\s*/i, '');
  // The notes go on after what was found, so only their first sentence counts.
  const [found] = summary ? summary.split('\n') : notes.split(/\n|\.(?=\s|$)/);
  if (!found) return order.test_name;
  const [analyte] = found.split(' ');
  const isNamed = order.test_name.toLowerCase().includes(analyte.toLowerCase());
  return isNamed ? found : `${order.test_name}, ${found}`;
}
