import type { Discharge, DischargePart, Told } from '../types';

export const SETUP_MISSING =
  'Discharges cannot be shown or saved yet: the database update 20261228_discharge.sql has not been applied. Ask your administrator.';

/** Codes that PostgREST and Postgres answer with on a database without that update. */
const SETUP_CODES = ['42703', '42P01', '22P02', 'PGRST204', 'PGRST205'];

export const isSetupMissing = (error: unknown) =>
  SETUP_CODES.includes((error as { code?: string } | null)?.code ?? '');

/** The part of a discharge that belongs to this role, if any. */
export function myPart(role: string | null | undefined): DischargePart | null {
  switch (role) {
    case 'doctor':
    case 'nurse':
      return role;
    case 'pharmacist':
      return 'pharmacy';
    case 'receptionist':
    case 'admin':
      return 'billing';
    default:
      return null;
  }
}

export function waitsFor(discharge: Discharge): DischargePart[] {
  if (discharge.status === 'staging') {
    const open: DischargePart[] = [];
    if (!discharge.pharmacy_cleared) open.push('pharmacy');
    if (!discharge.billing_cleared) open.push('billing');
    return open;
  }
  if (discharge.status === 'in_progress') {
    return [discharge.current_step === 'nurse' ? 'nurse' : 'doctor'];
  }
  return [];
}

export const isWaitingFor = (discharge: Discharge, part: DischargePart | null) =>
  part !== null && waitsFor(discharge).includes(part);

const PEOPLE: Record<keyof Told, [one: string, many: string]> = {
  doctor: ['doctor', 'doctors'],
  pharmacist: ['pharmacist', 'pharmacists'],
  receptionist: ['person at the front desk', 'people at the front desk'],
  nurse: ['nurse', 'nurses'],
};

/** Says who has a notice, and who has to be told in person because no notice was saved. */
export function toldText(told: Told | undefined): string {
  const entries = Object.entries(told ?? {}) as [keyof Told, number][];
  const reached = entries
    .filter(([, count]) => count > 0)
    .map(([role, count]) => `${count} ${PEOPLE[role][count === 1 ? 0 : 1]}`);
  const missed = entries.filter(([, count]) => count === 0).map(([role]) => PEOPLE[role][0]);
  return [
    reached.length > 0 && `A notice went to ${reached.join(' and ')}.`,
    missed.length > 0 && `No ${missed.join(' or ')} got a notice. Tell them yourself.`,
  ]
    .filter(Boolean)
    .join(' ');
}
