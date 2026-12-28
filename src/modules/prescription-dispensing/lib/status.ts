/**
 * The state of a prescription is `prescriptions.status` and nothing else (ADR-0004):
 * pending -> verified by a pharmacist -> partially_dispensed or dispensed. A question to the
 * prescriber holds it in pending_clarification until the doctor answers.
 */
export type PrescriptionStatus =
  | 'pending'
  | 'pending_clarification'
  | 'verified'
  | 'partially_dispensed'
  | 'dispensed'
  | 'cancelled';

/** Somebody still has to do something. */
export const OPEN_STATUSES = [
  'pending',
  'pending_clarification',
  'verified',
  'partially_dispensed',
] as const satisfies readonly PrescriptionStatus[];

export const FINISHED_STATUSES = [
  'dispensed',
  'cancelled',
] as const satisfies readonly PrescriptionStatus[];

/** Medicines leave the pharmacy only from these, checked again inside the update itself. */
export const DISPENSABLE_STATUSES = [
  'verified',
  'partially_dispensed',
] as const satisfies readonly PrescriptionStatus[];

/** The pharmacist can still ask the prescriber. */
export const ASKABLE_STATUSES = [
  'pending',
  'verified',
  'partially_dispensed',
] as const satisfies readonly PrescriptionStatus[];

const includes = (list: readonly string[], status: string | null | undefined) =>
  !!status && list.includes(status);

export const canDispense = (status: string | null | undefined) =>
  includes(DISPENSABLE_STATUSES, status);
export const canAsk = (status: string | null | undefined) => includes(ASKABLE_STATUSES, status);
export const isOpen = (status: string | null | undefined) => includes(OPEN_STATUSES, status);

const IN_WORDS: Record<string, string> = {
  pending: 'waiting for the pharmacist check',
  pending_clarification: 'waiting for an answer from the prescriber',
  verified: 'ready to dispense',
  partially_dispensed: 'partly dispensed',
  dispensed: 'already dispensed',
  cancelled: 'cancelled',
};
export const statusInWords = (status: string) => IN_WORDS[status] ?? status;
