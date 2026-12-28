import type { Tables } from '@/integrations/supabase/types';
import { parseDosesPerDay, parseUnitCount } from '@/modules/order-safety';
import type { PrescriptionDraft } from '@/components/consultations/finishVisit';

/** One line of the hospital's medicine list, as much of it as a prescriber needs. */
export type StockMedicine = Pick<
  Tables<'medications'>,
  'id' | 'name' | 'generic_name' | 'strength' | 'form' | 'current_stock'
>;

export const EMPTY_MEDICINE: PrescriptionDraft = {
  medication_name: '',
  medication_id: null,
  dosage: '',
  frequency: '',
  duration: '',
  instructions: '',
  quantity: null,
};

/** Each one is read the same way by the patient's page, the label and the dose checks. */
export const FREQUENCIES = [
  'Once a day',
  'Twice a day',
  'Three times a day',
  'At night',
  'When needed',
] as const;

export const FOOD = ['After food', 'Before food'] as const;

/** The usual doses of a form that is counted. A liquid or an injection is written out. */
export function usualDoses(form: string | null | undefined): string[] {
  const unit = /tablet/i.test(form ?? '') ? 'tablet' : /capsule/i.test(form ?? '') ? 'capsule' : '';
  if (!unit) return [];
  return [...(unit === 'tablet' ? ['½ tablet'] : []), `1 ${unit}`, `2 ${unit}s`];
}

const mentions = (text: string, words: string) =>
  text.toLowerCase().includes(words.toLowerCase().trim());

/**
 * How the medicine is written on the prescription. A brand carries its generic name, because the
 * allergy and interaction checks know medicines by that name.
 */
export function medicineLabel({ name, strength, generic_name }: StockMedicine): string {
  const label = strength && !mentions(name, strength) ? `${name} ${strength}` : name;
  const [mainWord] = (generic_name ?? '').split(/[\s,+/]+/);
  return generic_name && !mentions(name, mainWord) ? `${label} (${generic_name})` : label;
}

const DAYS_IN: Record<string, number> = { day: 1, week: 7, month: 30 };

/** "5", "5 days", "x 5 days", "1 week". Undefined for anything else. */
export function parseDays(duration: string): number | undefined {
  const match = duration
    .toLowerCase()
    .trim()
    .match(/^(?:for\s+|x\s*)?(\d{1,3})\s*(day|week|month)?s?$/);
  if (!match) return undefined;
  return Number(match[1]) * DAYS_IN[match[2] ?? 'day'] || undefined;
}

/** A bare number in the days field becomes words, so that nobody has to guess the unit. */
export function tidyDuration(duration: string): string {
  const text = duration.trim();
  if (!/^\d{1,3}$/.test(text)) return text;
  return Number(text) === 1 ? '1 day' : `${Number(text)} days`;
}

/** How many tablets or capsules the whole course takes, when the directions say it exactly. */
export function quantityFor({
  dosage,
  frequency,
  duration,
}: Pick<PrescriptionDraft, 'dosage' | 'frequency' | 'duration'>): number | null {
  const total =
    parseUnitCount(dosage) * (parseDosesPerDay(frequency) ?? NaN) * (parseDays(duration) ?? NaN);
  return Number.isFinite(total) ? Math.ceil(total) : null;
}

export type MedicineField = 'medication_name' | 'dosage' | 'frequency';

/** What must be there before a medicine can go on the prescription. */
export function missingFrom(item: PrescriptionDraft): Partial<Record<MedicineField, string>> {
  return {
    ...(!item.medication_name.trim() && { medication_name: 'Choose or type a medicine.' }),
    ...(!item.dosage.trim() && { dosage: 'Say how much to take, for example 1 tablet.' }),
    ...(!item.frequency.trim() && { frequency: 'Say how often to take it.' }),
  };
}

export const isTyped = (item: PrescriptionDraft) =>
  [item.medication_name, item.dosage, item.frequency, item.duration, item.instructions].some(
    (text) => text.trim() !== ''
  );
