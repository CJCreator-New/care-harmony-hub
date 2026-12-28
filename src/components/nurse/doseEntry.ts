import { inferRoute } from '@/modules/order-safety';

export const ROUTES = [
  'Oral (PO)',
  'IV injection',
  'IV infusion',
  'Subcutaneous (SC)',
  'Intramuscular (IM)',
  'Sublingual (SL)',
  'Rectal (PR)',
  'Inhaled or nebulised',
  'On the skin',
  'Eye',
  'Ear',
  'Nose',
  'Feeding tube',
] as const;

/** Only where the order's words have one meaning. "IV" alone can be an injection or an infusion. */
const ROUTE_WORDS: Partial<Record<ReturnType<typeof inferRoute>, (typeof ROUTES)[number]>> = {
  PO: 'Oral (PO)',
  SC: 'Subcutaneous (SC)',
  IM: 'Intramuscular (IM)',
  SL: 'Sublingual (SL)',
  PR: 'Rectal (PR)',
  Inhaled: 'Inhaled or nebulised',
  Topical: 'On the skin',
};

/** The route that the order itself states. Empty when it does not: the nurse chooses. */
export function routeOnOrder(order: {
  medicationName: string;
  dosage: string;
  frequency?: string | null;
  instructions?: string | null;
}): string {
  return ROUTE_WORDS[inferRoute(order.medicationName, order.dosage, order.instructions)] ?? '';
}

export const PRN_OTHER = 'Other (write it in the remarks)';
export const PRN_REASONS = [
  'Pain',
  'Fever',
  'Nausea or vomiting',
  'Breathlessness or wheeze',
  'Anxiety or agitation',
  'Cannot sleep',
  PRN_OTHER,
] as const;

export interface DoseNotesInput {
  /** Given although the record has an allergy to it, and who confirmed that. */
  allergy?: { to: string; confirmedBy: string };
  prn?: { reason: string; score: string };
  site?: string;
  check?: { name: string; value: number; unit: string; override?: string };
  witness?: string;
  /** Clock time of a dose that is written down later: the witness was there then, not now. */
  givenAt?: string;
  remarks?: string;
}

/** Everything the table has no column for, in the order a doctor reads it. */
export function doseNotes({
  allergy,
  prn,
  site,
  check,
  witness,
  givenAt,
  remarks,
}: DoseNotesInput): string {
  return [
    allergy &&
      `Allergy on record: ${allergy.to}. Given after ${allergy.confirmedBy.trim()} confirmed it.`,
    prn && `PRN for: ${prn.reason}. Before the dose: ${prn.score.trim()}.`,
    check && `${check.name} before the dose: ${check.value} ${check.unit}.`,
    check?.override &&
      `Given below the safe minimum on a doctor's verbal order: ${check.override.trim()}.`,
    witness && `Witness: ${witness}${givenAt ? `, at ${givenAt}` : ''}.`,
    site?.trim() && `Site: ${site.trim()}.`,
    remarks?.trim(),
  ]
    .filter(Boolean)
    .join(' ');
}

export const OUTCOMES = {
  effective: 'Effective: clear relief',
  partially_effective: 'Partly effective: some relief',
  ineffective: 'Not effective: no change',
  adverse_reaction: 'Adverse reaction or too drowsy',
} as const;
export type Outcome = keyof typeof OUTCOMES;
