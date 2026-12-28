import { supabase } from '@/integrations/supabase/client';
import type { Json, TablesInsert } from '@/integrations/supabase/types';
import type { Medication } from '@/lib/hooks/pharmacy';
import { MEDICATION_COLUMNS } from '@/lib/queryColumns';
import { changeStock } from '@/modules/prescription-dispensing';

import { medicineName, productKey, type StockProduct } from './stock';

/** Who makes the change. `userId` is the sign-in, `profileId` the staff record. */
export interface Actor {
  userId: string;
  profileId: string;
  hospitalId: string;
}

export type Saved<T = object> = ({ ok: true } & T) | { ok: false; reason: string };

/** Why the number on the shelf changes, other than by dispensing or a delivery on an order. */
export const STOCK_REASONS = {
  counted: { label: 'I counted the shelf', change: 'set' },
  received: { label: 'Received without an order', change: 'add' },
  broken: { label: 'Broken, spilt or lost', change: 'remove' },
  expired: { label: 'Out of date, taken off the shelf', change: 'remove' },
  returned: { label: 'Sent back to the supplier', change: 'remove' },
  relabel: { label: 'The batch number or expiry date is wrong', change: 'none' },
} as const;
export type StockReason = keyof typeof STOCK_REASONS;

interface LogEntry {
  action: string;
  entity?: 'medications' | 'purchase_orders';
  entityId: string;
  isWarning?: boolean;
  before?: Json;
  after?: Json;
  details: Json;
}

/** Writes who changed what, and why. `false` when that was not saved. */
export async function logStock(actor: Actor, entry: LogEntry): Promise<boolean> {
  const { error } = await supabase.from('activity_logs').insert({
    user_id: actor.userId,
    hospital_id: actor.hospitalId,
    action_type: entry.action,
    entity_type: entry.entity ?? 'medications',
    entity_id: entry.entityId,
    severity: entry.isWarning ? 'warning' : 'info',
    old_values: entry.before ?? null,
    new_values: entry.after ?? null,
    details: entry.details,
  });
  return !error;
}

/** What is printed on the pack. */
export interface BatchLabel {
  batch: string | null;
  expiry: string | null;
}

const sameText = (a: string | null, b: string | null) =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

const isSameBatch = (row: Medication, label: BatchLabel) =>
  sameText(row.batch_number, label.batch) &&
  (row.expiry_date?.slice(0, 10) ?? null) === label.expiry;

class Taken extends Error {}

/**
 * Adds a delivery to the batch that it belongs to. A new batch takes an empty row of the same
 * product, or gets a row of its own, so that the expiry date of what is on the shelf stays right.
 */
export async function putInStock(
  actor: Actor,
  item: Medication,
  quantity: number,
  label: BatchLabel
): Promise<Saved<{ medicationId: string; before: number; after: number }>> {
  const { data, error } = await supabase
    .from('medications')
    .select(MEDICATION_COLUMNS.list)
    .eq('hospital_id', actor.hospitalId)
    .eq('is_active', true)
    .eq('name', item.name);
  if (error) return { ok: false, reason: 'the stock could not be read' };
  const rows = (data as unknown as Medication[]).filter(
    (row) => productKey(row) === productKey(item)
  );

  const same = rows.find((row) => isSameBatch(row, label));
  if (same) {
    const outcome = await changeStock(same.id, { type: 'add', quantity });
    return outcome.ok ? { ...outcome, medicationId: same.id } : outcome;
  }

  for (const empty of rows.filter((row) => row.current_stock === 0)) {
    try {
      const outcome = await changeStock(empty.id, { type: 'add', quantity }, (now) => {
        // A colleague filled this row in the meantime: it is another batch now.
        if (now.current_stock !== 0) throw new Taken();
        return { batch_number: label.batch, expiry_date: label.expiry };
      });
      return outcome.ok ? { ...outcome, medicationId: empty.id } : outcome;
    } catch (cause) {
      if (!(cause instanceof Taken)) throw cause;
    }
  }

  const row: TablesInsert<'medications'> = {
    hospital_id: actor.hospitalId,
    name: item.name,
    generic_name: item.generic_name,
    category: item.category,
    form: item.form,
    strength: item.strength,
    unit: item.unit,
    manufacturer: item.manufacturer,
    minimum_stock: item.minimum_stock,
    unit_price: item.unit_price,
    current_stock: quantity,
    batch_number: label.batch,
    expiry_date: label.expiry,
    is_active: true,
  };
  const { data: added, error: insertError } = await supabase
    .from('medications')
    .insert(row)
    .select('id');
  if (insertError || !added?.length) return { ok: false, reason: 'the stock could not be changed' };
  return { ok: true, medicationId: added[0].id, before: 0, after: quantity };
}

export interface StockAdjustment {
  batch: Medication;
  reason: StockReason;
  /** The new number for a count, else how many come on or go off. Not used for `relabel`. */
  quantity: number;
  note: string;
  /** For `received` and `relabel`. */
  label?: BatchLabel;
}

/** Changes one batch and writes the reason to the activity log. */
export async function adjustStock(
  actor: Actor,
  { batch, reason, quantity, note, label }: StockAdjustment
): Promise<Saved<{ before: number; after: number; isLogged: boolean }>> {
  const { change, label: reasonText } = STOCK_REASONS[reason];
  const changed = await (async (): Promise<
    Saved<{ before: number; after: number; medicationId?: string }>
  > => {
    if (change === 'set')
      return changeStock(batch.id, { type: 'set', quantity, seen: batch.current_stock });
    if (change === 'remove') return changeStock(batch.id, { type: 'remove', quantity });
    if (change === 'add') return putInStock(actor, batch, quantity, label!);
    return correctLabel(batch, label!);
  })();
  if (!changed.ok) return changed;

  const isLogged = await logStock(actor, {
    action: reason === 'relabel' ? 'STOCK_BATCH_CORRECTED' : 'STOCK_ADJUSTED',
    entityId: changed.medicationId ?? batch.id,
    isWarning: change === 'remove' || (change === 'set' && changed.after < changed.before),
    before:
      reason === 'relabel'
        ? { batch_number: batch.batch_number, expiry_date: batch.expiry_date }
        : { current_stock: changed.before },
    after:
      reason === 'relabel'
        ? { batch_number: label!.batch, expiry_date: label!.expiry }
        : { current_stock: changed.after },
    details: {
      medicine: medicineName(batch),
      batch: label?.batch ?? batch.batch_number,
      reason: reasonText,
      note: note.trim() || null,
    },
  });
  return { ok: true, before: changed.before, after: changed.after, isLogged };
}

async function correctLabel(
  batch: Medication,
  label: BatchLabel
): Promise<Saved<{ before: number; after: number }>> {
  const { data, error } = await supabase
    .from('medications')
    .update({
      batch_number: label.batch,
      expiry_date: label.expiry,
      updated_at: new Date().toISOString(),
    })
    .eq('id', batch.id)
    .select('id');
  if (error || !data?.length) return { ok: false, reason: 'the batch could not be changed' };
  return { ok: true, before: batch.current_stock, after: batch.current_stock };
}

/** What all batches of a product share. */
export type ItemFields = Pick<
  TablesInsert<'medications'>,
  | 'name'
  | 'generic_name'
  | 'category'
  | 'form'
  | 'strength'
  | 'unit'
  | 'manufacturer'
  | 'minimum_stock'
  | 'unit_price'
>;

/** Puts a new item on the list, with what is on the shelf now. */
export async function addItem(
  actor: Actor,
  fields: ItemFields,
  opening: BatchLabel & { quantity: number }
): Promise<Saved<{ isLogged: boolean }>> {
  const { data, error } = await supabase
    .from('medications')
    .insert({
      ...fields,
      hospital_id: actor.hospitalId,
      current_stock: opening.quantity,
      batch_number: opening.batch,
      expiry_date: opening.expiry,
      is_active: true,
    })
    .select('id');
  if (error || !data?.length) return { ok: false, reason: 'the item could not be saved' };
  const isLogged = await logStock(actor, {
    action: 'STOCK_ITEM_ADDED',
    entityId: data[0].id,
    after: { current_stock: opening.quantity },
    details: { medicine: medicineName({ name: fields.name, strength: fields.strength ?? null }) },
  });
  return { ok: true, isLogged };
}

/** Changes every batch of the product, so that they stay one product. */
async function updateBatches(
  product: StockProduct,
  change: Partial<ItemFields> & { is_active?: boolean }
) {
  const ids = product.batches.map(({ id }) => id);
  const { data, error } = await supabase
    .from('medications')
    .update({ ...change, updated_at: new Date().toISOString() })
    .in('id', ids)
    .select('id');
  if (error) return 'the item could not be saved';
  return data.length < ids.length
    ? `only ${data.length} of ${ids.length} batches were changed`
    : null;
}

export async function editItem(
  actor: Actor,
  product: StockProduct,
  fields: ItemFields
): Promise<Saved<{ isLogged: boolean }>> {
  const reason = await updateBatches(product, fields);
  if (reason) return { ok: false, reason };
  const [batch] = product.batches;
  const changed = (Object.keys(fields) as (keyof ItemFields)[]).filter(
    (field) => (fields[field] ?? null) !== (batch[field] ?? null)
  );
  const isLogged = await logStock(actor, {
    action: 'STOCK_ITEM_CHANGED',
    entityId: batch.id,
    before: Object.fromEntries(changed.map((field) => [field, batch[field] ?? null])),
    after: Object.fromEntries(changed.map((field) => [field, fields[field] ?? null])),
    details: { medicine: medicineName(batch) },
  });
  return { ok: true, isLogged };
}

/** The item leaves the stock list. Old prescriptions and orders keep pointing at it. */
export async function takeOffList(
  actor: Actor,
  product: StockProduct
): Promise<Saved<{ isLogged: boolean }>> {
  if (product.usable + product.expired > 0)
    return { ok: false, reason: 'there is still stock on the shelf' };
  const reason = await updateBatches(product, { is_active: false });
  if (reason) return { ok: false, reason };
  const isLogged = await logStock(actor, {
    action: 'STOCK_ITEM_REMOVED',
    entityId: product.batches[0].id,
    isWarning: true,
    details: { medicine: medicineName(product.batches[0]) },
  });
  return { ok: true, isLogged };
}
