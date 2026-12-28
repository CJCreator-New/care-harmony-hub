import { appendToThread, parseThread } from '@/lib/clinical/prescriptionThread';

/**
 * How many of each medicine have been given.
 *
 * `prescription_items` has no column for it, so it is written into the prescription's own thread,
 * in the same update that changes the status, and read back from there:
 * `[Pharmacist, 28 Dec 2026 09:40] Given: 10 of 15 Amoxicillin 500 mg [batch B12]; 6 of 6 ...`
 */
export interface GivenAmount {
  name: string;
  quantity: number;
  /** `null` when the doctor wrote no quantity. */
  prescribed: number | null;
  /** Batch or outside supplier. */
  detail?: string;
}

const PREFIX = {
  given: 'Given: ',
  /** Given at an earlier visit, before quantities were recorded. */
  before: 'Given before: ',
  /** Takes back a "Given" that did not happen, because the stock could not be changed. */
  notGiven: 'Not given: ',
} as const;
type Kind = keyof typeof PREFIX;

const RECORD = /^(Given|Given before|Not given): (.+)$/;
const ENTRY = /^(\d+)(?: of \d+)? (.+?)(?: \[([^\]]*)\])?$/;

const oneLine = (text: string) =>
  text.replace(/;/g, ',').replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s+/g, ' ').trim();
const keyOf = (name: string) => oneLine(name).toLowerCase();

export function appendRecord(
  notes: string | null,
  kind: Kind,
  amounts: readonly GivenAmount[],
  at?: Date
): string | null {
  const entries = amounts
    .filter(({ quantity }) => quantity > 0)
    .map(
      ({ name, quantity, prescribed, detail }) =>
        `${quantity}${prescribed == null ? '' : ` of ${prescribed}`} ${oneLine(name)}${
          detail?.trim() ? ` [${oneLine(detail)}]` : ''
        }`
    );
  return entries.length > 0
    ? appendToThread(notes, 'pharmacist', PREFIX[kind] + entries.join('; '), at)
    : notes;
}

/** A free text must not be read back as a quantity. */
export const asFreeText = (text: string) =>
  RECORD.test(text.trim()) ? `Note: ${text.trim()}` : text.trim();

export const isGivenRecord = (text: string) => RECORD.test(text);

function recorded(notes: string | null | undefined) {
  const totals = new Map<string, number>();
  const details = new Map<string, string>();
  let hasRecord = false;
  for (const { role, text } of parseThread(notes).messages) {
    const match = role === 'pharmacist' && RECORD.exec(text);
    if (!match) continue;
    const isTakenBack = match[1] === 'Not given';
    for (const part of match[2].split('; ')) {
      const entry = ENTRY.exec(part);
      if (!entry) continue;
      hasRecord = true;
      const key = keyOf(entry[2]);
      totals.set(key, (totals.get(key) ?? 0) + Number(entry[1]) * (isTakenBack ? -1 : 1));
      if (entry[3] && !isTakenBack) details.set(key, entry[3]);
    }
  }
  return { totals, details, hasRecord };
}

export interface ItemProgress {
  /** `null`: some was given, and nobody wrote down how many. */
  given: number | null;
  /** `null`: not known, because the prescribed or the given quantity is not known. */
  remaining: number | null;
  /** Batch and expiry, or the outside supplier, of the last time it was given. */
  detail: string | null;
}

interface PrescribedItem {
  id: string;
  medication_name: string;
  quantity: number | null;
}

/** What the notes say was given, and what is still to give, by item id. */
export function countGiven(
  notes: string | null,
  items: readonly PrescribedItem[]
): Map<string, ItemProgress> {
  const { totals, details } = recorded(notes);
  const progress = new Map<string, ItemProgress>();
  items.forEach(({ id, medication_name, quantity }, index) => {
    const key = keyOf(medication_name);
    const total = Math.max(0, totals.get(key) ?? 0);
    // The same medicine twice on one prescription: the first line fills up before the next one.
    const isLastOfName = !items
      .slice(index + 1)
      .some((other) => keyOf(other.medication_name) === key);
    const given = quantity == null || isLastOfName ? total : Math.min(total, quantity);
    totals.set(key, total - given);
    progress.set(id, {
      given,
      remaining: quantity == null ? (given > 0 ? 0 : null) : Math.max(0, quantity - given),
      detail: given > 0 ? (details.get(key) ?? null) : null,
    });
  });
  return progress;
}

/** The same, and honest about prescriptions that were given out before quantities were recorded. */
export function itemProgress(prescription: {
  status: string;
  notes: string | null;
  dispensed_at: string | null;
  items: readonly PrescribedItem[];
}): Map<string, ItemProgress> {
  const { status, notes, dispensed_at, items } = prescription;
  const wasGiven = !!dispensed_at || status === 'partially_dispensed' || status === 'dispensed';
  if (wasGiven && !recorded(notes).hasRecord)
    return new Map(items.map(({ id }) => [id, { given: null, remaining: null, detail: null }]));
  return countGiven(notes, items);
}
