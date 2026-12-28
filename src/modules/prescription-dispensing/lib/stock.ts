import { format } from 'date-fns';

import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';

export type StockItem = Pick<
  Tables<'medications'>,
  | 'id'
  | 'name'
  | 'generic_name'
  | 'strength'
  | 'form'
  | 'unit'
  | 'current_stock'
  | 'expiry_date'
  | 'batch_number'
>;

interface PrescribedMedicine {
  medication_id?: string | null;
  medication_name: string;
  dosage?: string | null;
}

/** A medicine can be used up to and including its expiry date. */
export const isExpired = (
  { expiry_date }: Pick<StockItem, 'expiry_date'>,
  now: Date = new Date()
) => !!expiry_date && expiry_date.slice(0, 10) < format(now, 'yyyy-MM-dd');

/** Medicines that a second person has to check: narcotics, sedatives and high-alert medicines. */
const SECOND_CHECK = [
  'morphine',
  'fentanyl',
  'oxycodone',
  'codeine',
  'tramadol',
  'tapentadol',
  'lorazepam',
  'diazepam',
  'midazolam',
  'alprazolam',
  'clonazepam',
  'methadone',
  'hydromorphone',
  'ketamine',
  'propofol',
  'buprenorphine',
  'pethidine',
  'meperidine',
  'insulin',
  'heparin',
  'potassium chloride',
  'warfarin',
];
export const needsSecondCheck = (...names: (string | null | undefined)[]) =>
  names.some((name) => SECOND_CHECK.some((word) => name?.toLowerCase().includes(word)));

// --- Which stock item is this medicine? -------------------------------------------------------

const STRENGTH = /(\d+(?:\.\d+)?)\s*(mcg|µg|ug|mg|gm|g|ml|iu|units?|%)(?![a-z])/gi;
const FORM_WORD =
  /\b(?:tablets?|tabs?|capsules?|caps?|syrups?|syp|injections?|inj|creams?|ointments?|drops?|inhalers?|suspensions?)\b/g;

/** "0.5 g" and "500mg" are the same strength. Volumes ("/5 ml") only say what it is dissolved in. */
function strengthsIn(text: string | null | undefined): string[] {
  return [...(text ?? '').replace(/(\d),(?=\d{3}\b)/g, '$1').matchAll(STRENGTH)]
    .map(([, amount, unit]) => {
      const value = Number(amount);
      const name = unit.toLowerCase();
      if (name === 'ml') return '';
      if (name === 'g' || name === 'gm') return `${value * 1000} mg`;
      if (name === 'mcg' || name === 'ug' || name === 'µg') return `${value / 1000} mg`;
      return `${value} ${name.startsWith('unit') ? 'iu' : name}`;
    })
    .filter(Boolean)
    .sort();
}

/** `null` when one of the two does not say. "625 mg" and "500 mg + 125 mg" are the same. */
function isSameStrength(a: string[], b: string[]): boolean | null {
  if (a.length === 0 || b.length === 0) return null;
  const total = (list: string[]) =>
    list.every((one) => one.endsWith(' mg'))
      ? Math.round(list.reduce((sum, one) => sum + parseFloat(one), 0) * 1e6)
      : list.join('+');
  return total(a) === total(b);
}

const baseName = (name: string | null | undefined) =>
  (name ?? '')
    .toLowerCase()
    .replace(STRENGTH, ' ')
    .replace(FORM_WORD, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const hasName = (medicine: PrescribedMedicine, stock: StockItem) => {
  const wanted = baseName(medicine.medication_name);
  return !!wanted && [stock.name, stock.generic_name].some((name) => baseName(name) === wanted);
};
const stockStrength = (stock: Pick<StockItem, 'name' | 'strength'>) => strengthsIn(stock.strength || stock.name);
/** Two rows with the same key are two batches of one product. */
export const productKey = (
  stock: Pick<StockItem, 'name' | 'strength' | 'form'>
) =>
  [baseName(stock.name), stockStrength(stock).join('+'), stock.form?.toLowerCase() ?? ''].join('|');

export type MatchDoubt =
  /** The strengths differ. This is another medicine: only the prescriber can decide. */
  | 'strength'
  /** Another product than the one prescribed, which is on our stock list. The prescriber decides. */
  | 'substitute'
  /** Nothing in stock has the name on the prescription. The pharmacist says that it is the same. */
  | 'name'
  /** The dose is not the strength of one unit, for example 1000 mg from 500 mg tablets. */
  | 'dose';

/** Why the pharmacist should look twice at this choice, or `null` when it is what was prescribed. */
export function matchDoubt(
  medicine: PrescribedMedicine,
  stock: StockItem,
  all: readonly StockItem[] = [stock]
): MatchDoubt | null {
  const picked = all.find(({ id }) => id === medicine.medication_id);
  const inName = strengthsIn(medicine.medication_name);
  const inStock = stockStrength(stock);
  const wanted = inName.length > 0 ? inName : picked ? stockStrength(picked) : [];
  if (isSameStrength(wanted, inStock) === false) return 'strength';

  const prescribed = all.filter((one) => one === picked || hasName(medicine, one));
  if (!prescribed.some((one) => productKey(one) === productKey(stock)))
    return prescribed.length > 0 ? 'substitute' : 'name';
  if (inName.length === 0 && isSameStrength(strengthsIn(medicine.dosage), inStock) === false)
    return 'dose';
  return null;
}

const isUsable = (stock: StockItem) => stock.current_stock > 0 && !isExpired(stock);
/** The batch that expires first goes first. One without a date goes last. */
const byExpiry = (a: StockItem, b: StockItem) =>
  (a.expiry_date ?? '9999').localeCompare(b.expiry_date ?? '9999');

/**
 * The stock item to take a medicine from, or `null` when that is not certain. Never a guess: the
 * screen then asks the pharmacist.
 */
export function suggestStock(
  medicine: PrescribedMedicine,
  stock: readonly StockItem[]
): StockItem | null {
  const chosen = stock.find((one) => one.id === medicine.medication_id);
  const candidates = chosen
    ? stock.filter((one) => productKey(one) === productKey(chosen))
    : stock.filter((one) => hasName(medicine, one) && !matchDoubt(medicine, one));
  if (candidates.length === 0) return null;
  if (new Set(candidates.map(productKey)).size > 1) return null;
  return candidates.filter(isUsable).sort(byExpiry)[0] ?? chosen ?? candidates[0];
}

/** Other products in stock with the same generic and strength. The prescriber decides. */
export function substitutesFor(
  medicine: PrescribedMedicine,
  chosen: StockItem | null,
  stock: readonly StockItem[]
): StockItem[] {
  const generic = baseName(chosen?.generic_name || chosen?.name || medicine.medication_name);
  const strength = chosen
    ? stockStrength(chosen)
    : strengthsIn(`${medicine.medication_name} ${medicine.dosage ?? ''}`);
  if (!generic) return [];
  const seen = new Set(chosen ? [productKey(chosen)] : []);
  return stock
    .filter(isUsable)
    .filter(
      (one) =>
        [one.name, one.generic_name].some((name) => baseName(name) === generic) &&
        isSameStrength(strength, stockStrength(one)) === true
    )
    .sort(byExpiry)
    .filter((one) => !seen.has(productKey(one)) && seen.add(productKey(one)));
}

// --- The number on the shelf ------------------------------------------------------------------

export type StockChange =
  | { type: 'add' | 'remove'; quantity: number }
  /** `seen` is the number the person was looking at when they typed the new one. */
  | { type: 'set'; quantity: number; seen: number };

export type StockOutcome =
  { ok: true; before: number; after: number } | { ok: false; reason: string };

const ATTEMPTS = 4;

/**
 * Changes the stock only when nobody changed it in between, and tries again when somebody did.
 * It never goes below zero and never overwrites a colleague's change.
 */
export async function changeStock(
  medicationId: string,
  change: StockChange,
  alsoSet?: (current: StockItem) => Partial<Pick<StockItem, 'batch_number' | 'expiry_date'>>
): Promise<StockOutcome> {
  if (!Number.isInteger(change.quantity) || change.quantity < 0)
    return { ok: false, reason: 'the quantity is not a whole number' };
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const { data: current, error: readError } = await supabase
      .from('medications')
      .select(
        'id, name, generic_name, strength, form, unit, current_stock, expiry_date, batch_number'
      )
      .eq('id', medicationId)
      .maybeSingle();
    if (readError || !current) return { ok: false, reason: 'the stock could not be read' };
    const before = current.current_stock;
    if (change.type === 'remove' && before < change.quantity)
      return { ok: false, reason: `only ${before} left in stock` };
    if (change.type === 'set' && before !== change.seen)
      return { ok: false, reason: `a colleague changed the stock to ${before} in the meantime` };
    const after =
      change.type === 'add'
        ? before + change.quantity
        : change.type === 'remove'
          ? before - change.quantity
          : change.quantity;
    const { data, error } = await supabase
      .from('medications')
      .update({
        current_stock: after,
        updated_at: new Date().toISOString(),
        ...alsoSet?.(current),
      })
      .eq('id', medicationId)
      .eq('current_stock', before)
      .select('id');
    if (error) return { ok: false, reason: 'the stock could not be changed' };
    if (data?.length) return { ok: true, before, after };
  }
  return { ok: false, reason: 'the stock could not be changed' };
}
