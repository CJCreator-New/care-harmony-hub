import { format, parseISO } from 'date-fns';

import { supabase } from '@/integrations/supabase/client';
import type { TablesUpdate } from '@/integrations/supabase/types';
import { appendToThread } from '@/lib/clinical/prescriptionThread';
import { appendRecord, asFreeText, countGiven, itemProgress, type GivenAmount } from './given';
import { DISPENSABLE_STATUSES, canDispense, statusInWords } from './status';
import { changeStock, isExpired } from './stock';

export type Source =
  | { kind: 'stock'; medicationId: string; label: string; batch: string; expiry: string | null }
  /** The patient or another pharmacy supplied it: our stock stays as it is. */
  | { kind: 'outside'; from: string };

export interface DispenseLine {
  itemId: string;
  quantity: number;
  source: Source;
  /** Only for a prescription that was partly dispensed before quantities were recorded. */
  givenBefore?: number;
}

export interface DispenseRequest {
  prescriptionId: string;
  /** The version on the screen. A newer one may have other medicines or an answer to read. */
  seenVersion: number;
  lines: readonly DispenseLine[];
  /** Why only a part, or why a medicine that needs a second check. */
  reason?: string;
  note?: string;
  /** The rest will not be given. Without it, the prescription stays open for the rest. */
  isRestClosed?: boolean;
  witness?: { name: string; role: string };
}

export interface Pharmacist {
  /** `profiles.id` */
  profileId: string;
  /** `auth.users.id` */
  userId: string;
  hospitalId: string;
}

export interface LineOutcome {
  itemId: string;
  name: string;
  quantity: number;
  /**
   * `given`: recorded, and taken from stock when it came from there.
   * `not_given`: not recorded and not taken from stock.
   * `record_wrong`: the prescription says it was given, but the stock was not changed.
   */
  state: 'given' | 'not_given' | 'record_wrong';
  reason?: string;
}

export interface DispenseResult {
  status: string;
  lines: LineOutcome[];
  /** `false` when something did not happen. `lines` says what. */
  isComplete: boolean;
  /** Small things that were not saved, and that change nothing about the medicines. */
  warnings: string[];
}

/** Refused before anything was written. */
export class DispenseRefused extends Error {}

/** The words that are stored with a quantity, and that the label prints. */
export const sourceInWords = (source: Source, prescribedName: string) =>
  source.kind === 'outside'
    ? `not from our stock: ${source.from.trim()}`
    : [
        source.label !== prescribedName && source.label,
        source.batch && `batch ${source.batch.trim()}`,
        source.expiry && `expires ${format(parseISO(source.expiry), 'd MMM yyyy')}`,
      ]
        .filter(Boolean)
        .join(', ');

const CHANGED = 'Someone else changed this prescription in the meantime. Open it again.';

const refuse = (reason: string): never => {
  throw new DispenseRefused(`Nothing was given or changed. ${reason}`);
};

/**
 * Gives medicines out. The order of the writes is what makes it safe:
 *
 * 1. Read the prescription and the stock again. Anything wrong stops here, with nothing written.
 * 2. Claim the prescription: status, quantities and version in one conditional update. Of two
 *    people who press the button, one gets it. From here on nobody can give the same again.
 * 3. Take each medicine from stock, never below zero. The first failure stops the rest, and the
 *    prescription is corrected to what was really given.
 */
export async function dispensePrescription(
  request: DispenseRequest,
  pharmacist: Pharmacist
): Promise<DispenseResult> {
  // 1. Read again: the screen may be minutes old.
  const { data: now, error: readError } = await supabase
    .from('prescriptions')
    .select(
      'status, version, notes, dispensed_by, dispensed_at, items:prescription_items(id, medication_name, quantity)'
    )
    .eq('id', request.prescriptionId)
    .maybeSingle();
  if (readError || !now) return refuse('The prescription could not be read. Try again.');
  if (!canDispense(now.status))
    return refuse(`This prescription is ${statusInWords(now.status)}, so it cannot be dispensed.`);
  if (now.version !== request.seenVersion) return refuse(CHANGED);

  const items = now.items;
  let baseNotes = now.notes;
  const before = request.lines.flatMap(({ itemId, givenBefore }) => {
    const item = items.find(({ id }) => id === itemId);
    return item && givenBefore
      ? [{ name: item.medication_name, quantity: givenBefore, prescribed: item.quantity }]
      : [];
  });
  if (before.length > 0) baseNotes = appendRecord(baseNotes, 'before', before);

  const progress = itemProgress({ ...now, notes: baseNotes });
  const lines = request.lines
    .filter(({ quantity }) => quantity !== 0)
    .map((line) => {
      const item = items.find(({ id }) => id === line.itemId);
      if (!item) return refuse('The doctor changed the medicines. Open the prescription again.');
      if (!Number.isInteger(line.quantity) || line.quantity < 0)
        return refuse(`The quantity of ${item.medication_name} is not a whole number.`);
      const remaining = progress.get(item.id)?.remaining;
      if (remaining != null && line.quantity > remaining)
        return refuse(`Only ${remaining} of ${item.medication_name} are still to be given.`);
      return { ...line, name: item.medication_name, prescribed: item.quantity };
    });
  const wasGiven = [...progress.values()].some(({ given }) => given !== 0);
  if (lines.length === 0 && !(request.isRestClosed && wasGiven))
    return refuse('Enter how many to give.');

  const wanted = new Map<string, number>();
  for (const { source, quantity } of lines) {
    if (source.kind === 'outside') {
      if (!source.from.trim()) return refuse('Write who supplied the medicine.');
    } else wanted.set(source.medicationId, (wanted.get(source.medicationId) ?? 0) + quantity);
  }
  if (wanted.size > 0) {
    const { data: stock, error } = await supabase
      .from('medications')
      .select('id, name, current_stock, expiry_date, is_active')
      .in('id', [...wanted.keys()]);
    if (error) return refuse('The stock could not be read. Try again.');
    for (const [id, quantity] of wanted) {
      const found = stock.find((one) => one.id === id && one.is_active !== false);
      if (!found) return refuse('A stock item no longer exists. Choose it again.');
      if (isExpired(found)) return refuse(`${found.name} has expired. Choose another batch.`);
      if (found.current_stock < quantity)
        return refuse(`Only ${found.current_stock} of ${found.name} are in stock.`);
    }
  }

  // 2. Claim it, with the quantities in the same row.
  const amounts: GivenAmount[] = lines.map(({ name, quantity, prescribed, source }) => ({
    name,
    quantity,
    prescribed,
    detail: sourceInWords(source, name),
  }));
  let notes = appendRecord(baseNotes, 'given', amounts);
  for (const text of [
    request.reason && `Reason: ${request.reason.trim()}`,
    request.witness && `Second check: ${request.witness.name.trim()} (${request.witness.role})`,
    request.note && asFreeText(request.note),
  ]) {
    if (text) notes = appendToThread(notes, 'pharmacist', text);
  }
  const isAllGiven = [...countGiven(notes, items).values()].every(
    ({ remaining }) => remaining === 0
  );
  const status = request.isRestClosed || isAllGiven ? 'dispensed' : 'partially_dispensed';
  const time = new Date().toISOString();
  const { data: claimed, error: claimError } = await supabase
    .from('prescriptions')
    .update({
      status,
      notes,
      version: now.version + 1,
      dispensed_by: pharmacist.profileId,
      dispensed_at: time,
      updated_at: time,
    })
    .eq('id', request.prescriptionId)
    .eq('version', now.version)
    .in('status', [...DISPENSABLE_STATUSES])
    .select('id');
  if (claimError) return refuse('The prescription could not be saved. Try again.');
  if (!claimed?.length) return refuse(CHANGED);

  // 3. Take it from stock, one medicine after the other.
  const outcomes: LineOutcome[] = [];
  let failure: string | undefined;
  for (const { itemId, name, quantity, source } of lines) {
    if (!failure && source.kind === 'stock') {
      const taken = await changeStock(source.medicationId, { type: 'remove', quantity });
      if (taken.ok === false) failure = taken.reason;
    }
    outcomes.push({
      itemId,
      name,
      quantity,
      state: failure ? 'not_given' : 'given',
      ...(failure && { reason: failure }),
    });
  }

  const result: DispenseResult = {
    status,
    lines: outcomes,
    isComplete: !failure,
    warnings: [],
  };

  if (failure) {
    // The claim said that everything was given. Correct it, in the same append-only way.
    const isPart = outcomes.some(({ state }) => state === 'given');
    notes = appendRecord(
      notes,
      'notGiven',
      amounts
        .filter((_, index) => outcomes[index].state === 'not_given')
        .map((amount) => ({ ...amount, detail: failure }))
    );
    const correction: TablesUpdate<'prescriptions'> = {
      status: isPart ? 'partially_dispensed' : now.status,
      notes,
      version: now.version + 2,
      updated_at: new Date().toISOString(),
      ...(!isPart && { dispensed_by: now.dispensed_by, dispensed_at: now.dispensed_at }),
    };
    const { data: corrected, error } = await supabase
      .from('prescriptions')
      .update(correction)
      .eq('id', request.prescriptionId)
      .eq('version', now.version + 1)
      .select('id');
    if (error || !corrected?.length) {
      result.lines = outcomes.map((line) =>
        line.state === 'not_given' ? { ...line, state: 'record_wrong' } : line
      );
    } else result.status = correction.status as string;
  }

  const after = countGiven(notes, items);
  const finished = items.filter(({ id }) => after.get(id)?.remaining === 0).map(({ id }) => id);
  if (finished.length > 0) {
    const { data: ticked, error } = await supabase
      .from('prescription_items')
      .update({ is_dispensed: true })
      .in('id', finished)
      .select('id');
    if (error || ticked.length < finished.length)
      result.warnings.push('The medicines were not ticked off on the discharge list.');
  }

  const { error: logError } = await supabase.from('activity_logs').insert({
    user_id: pharmacist.userId,
    hospital_id: pharmacist.hospitalId,
    action_type:
      result.status === 'dispensed' ? 'PRESCRIPTION_DISPENSED' : 'PRESCRIPTION_PARTIALLY_DISPENSED',
    entity_type: 'prescriptions',
    entity_id: request.prescriptionId,
    severity: result.isComplete ? 'info' : 'warning',
    details: JSON.parse(
      JSON.stringify({
        status: result.status,
        lines: result.lines.map((line, index) => ({ ...line, source: lines[index].source })),
        reason: request.reason ?? null,
        rest_closed: !!request.isRestClosed,
        witness: request.witness ?? null,
      })
    ),
  });
  if (logError) result.warnings.push('The activity log entry was not saved.');
  return result;
}
