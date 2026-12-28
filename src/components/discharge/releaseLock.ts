import type { DischargeWorkflow } from '@/hooks/useDischargeWorkflow';

/** Same rule and wording as the server's nursing release gate (ADR-0014). */
export const RELEASE_LOCKED =
  'Discharge release locked: doctor signature, pharmacy clearance, and billing clearance are all required before nursing handover.';

export const isReleaseLocked = (workflow: DischargeWorkflow) =>
  !(workflow.doctor_signed && workflow.pharmacy_cleared && workflow.billing_cleared);
