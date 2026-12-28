/**
 * Discharges (ADR-0014): the doctor signs, pharmacy and billing clear in either order, the nurse
 * releases.
 *
 * The rules run on the server: `supabase/functions/discharge-workflow/rules.ts` decides, and the
 * functions in `supabase/pending-migrations/20261228_discharge.sql` enforce them under a row lock.
 * This module reads discharges and asks for steps; it does not repeat the rules.
 */
export { useDischarges, usePatientMedicines, useOpenForDischarge } from './lib/queries';
export { useDischargeActions } from './lib/actions';
export { isWaitingFor, myPart, waitsFor, toldText, SETUP_MISSING } from './lib/state';
export { DischargeError } from './types';
export type * from './types';
