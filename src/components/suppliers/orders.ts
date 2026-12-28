import { medicineName, type StockProduct } from '@/components/inventory/stock';
import {
  logStock,
  putInStock,
  type Actor,
  type BatchLabel,
  type Saved,
} from '@/components/inventory/stockChanges';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import type { Medication } from '@/lib/hooks/pharmacy';

export type OrderItem = Pick<
  Tables<'purchase_order_items'>,
  'id' | 'medication_id' | 'item_name' | 'quantity' | 'received_quantity' | 'unit_price' | 'total'
>;
export type PurchaseOrder = Tables<'purchase_orders'> & {
  supplier: Pick<Tables<'suppliers'>, 'id' | 'name' | 'phone' | 'email'> | null;
  items: OrderItem[];
};

export const OPEN_STATUSES = ['pending', 'ordered', 'shipped'];
export const CLOSED_STATUSES = ['received', 'cancelled'];
export const isOpenOrder = (order: Pick<PurchaseOrder, 'status'>) =>
  !CLOSED_STATUSES.includes(order.status);

export const remaining = (item: Pick<OrderItem, 'quantity' | 'received_quantity'>) =>
  Math.max(0, item.quantity - (item.received_quantity ?? 0));
export const hasArrivals = (order: Pick<PurchaseOrder, 'items'>) =>
  order.items.some((item) => (item.received_quantity ?? 0) > 0);

// --- What is on its way, and from whom ---------------------------------------------------------

export interface OrderHistory {
  /** Units still to come, by product. */
  onOrder: Map<string, number>;
  /** Who delivered the product last, or will deliver it, and what one cost there. */
  lastOrder: Map<string, { supplierId: string; unitPrice: number }>;
}

/** `orders` has the newest first. */
export function orderHistory(
  orders: readonly PurchaseOrder[],
  products: readonly StockProduct[]
): OrderHistory {
  const keyOf = new Map(
    products.flatMap((product) => product.batches.map((batch) => [batch.id, product.key]))
  );
  const onOrder = new Map<string, number>();
  const lastOrder: OrderHistory['lastOrder'] = new Map();
  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    for (const item of order.items) {
      const key = item.medication_id && keyOf.get(item.medication_id);
      if (!key) continue;
      if (!lastOrder.has(key))
        lastOrder.set(key, { supplierId: order.supplier_id, unitPrice: item.unit_price });
      const coming = isOpenOrder(order) ? remaining(item) : 0;
      if (coming > 0) onOrder.set(key, (onOrder.get(key) ?? 0) + coming);
    }
  }
  return { onOrder, lastOrder };
}

/** What still has to be ordered: enough for twice the minimum, less what is on its way. */
export const stillToOrder = (product: StockProduct, { onOrder }: OrderHistory) =>
  Math.max(0, product.toOrder - (onOrder.get(product.key) ?? 0));

// --- Placing an order --------------------------------------------------------------------------

export interface OrderLine {
  /** The stock item, or `null` for something that is not on the stock list. */
  medicationId: string | null;
  name: string;
  quantity: number;
  unitPrice: number;
  supplierId: string;
}

export interface PlacedOrder {
  supplierId: string;
  itemCount: number;
  /** The order number, or `null` when this order was not saved. */
  number: string | null;
}

const money = (value: number) => Math.round(value * 100) / 100;
export const lineTotal = (line: Pick<OrderLine, 'quantity' | 'unitPrice'>) =>
  money(line.quantity * line.unitPrice);

async function nextOrderNumber(hospitalId: string): Promise<string | null> {
  const { data: number } = await supabase.rpc('generate_po_number', { p_hospital_id: hospitalId });
  if (number) return number;
  // The function fails for good once a number is too long for it. Count on from the usual ones.
  const { data, error } = await supabase
    .from('purchase_orders')
    .select('order_number')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false })
    .limit(1000);
  if (error) return null;
  const last = Math.max(
    0,
    ...data.map((order) => Number(/^PO-(\d{1,8})$/.exec(order.order_number)?.[1] ?? 0))
  );
  return `PO-${String(last + 1).padStart(6, '0')}`;
}

async function placeOne(
  actor: Actor,
  lines: readonly OrderLine[],
  { notes, expectedOn }: { notes: string; expectedOn: string | null }
): Promise<string | null> {
  const orderNumber = await nextOrderNumber(actor.hospitalId);
  if (!orderNumber) return null;
  const { data: order, error } = await supabase
    .from('purchase_orders')
    .insert({
      hospital_id: actor.hospitalId,
      supplier_id: lines[0].supplierId,
      order_number: orderNumber,
      status: 'pending',
      total_amount: money(lines.reduce((sum, line) => sum + lineTotal(line), 0)),
      notes: notes.trim() || null,
      expected_delivery_date: expectedOn,
      ordered_by: actor.profileId,
    })
    .select('id')
    .single();
  if (error || !order) return null;

  const { data: items, error: itemsError } = await supabase
    .from('purchase_order_items')
    .insert(
      lines.map((line) => ({
        purchase_order_id: order.id,
        medication_id: line.medicationId,
        item_name: line.name,
        quantity: line.quantity,
        unit_price: line.unitPrice,
        total: lineTotal(line),
        received_quantity: 0,
      }))
    )
    .select('id');
  if (!itemsError && items?.length === lines.length) return orderNumber;
  // Only an administrator may delete an order. An empty one must not wait for a delivery.
  await supabase
    .from('purchase_orders')
    .update({ status: 'cancelled', notes: 'Cancelled: its items could not be saved.' })
    .eq('id', order.id)
    .select('id');
  return null;
}

/** One order for each supplier, one after the other. Each is saved in full or not at all. */
export async function placeOrders(
  actor: Actor,
  lines: readonly OrderLine[],
  details: { notes: string; expectedOn: string | null }
): Promise<PlacedOrder[]> {
  const placed: PlacedOrder[] = [];
  for (const supplierId of new Set(lines.map((line) => line.supplierId))) {
    const own = lines.filter((line) => line.supplierId === supplierId);
    placed.push({
      supplierId,
      itemCount: own.length,
      number: await placeOne(actor, own, details),
    });
  }
  return placed;
}

/** The app does not send orders. This is what to paste into an email or a message. */
export const orderAsText = (order: PurchaseOrder, hospitalName: string) =>
  [
    `Purchase order ${order.order_number}`,
    hospitalName,
    '',
    ...order.items.map((item, index) => `${index + 1}. ${item.item_name}: ${item.quantity}`),
    ...(order.expected_delivery_date ? ['', `Needed by ${order.expected_delivery_date}`] : []),
    ...(order.notes ? ['', order.notes] : []),
  ].join('\n');

// --- Moving an order on ------------------------------------------------------------------------

async function setStatus(
  orderId: string,
  change: Partial<Tables<'purchase_orders'>>,
  from: string[] = OPEN_STATUSES
) {
  const { data, error } = await supabase
    .from('purchase_orders')
    .update(change)
    .eq('id', orderId)
    .in('status', from)
    .select('id');
  return !error && !!data?.length;
}

/** The person sent the order to the supplier: from now on it waits for the delivery. */
export async function markSent(actor: Actor, order: PurchaseOrder): Promise<Saved> {
  const isSaved = await setStatus(
    order.id,
    {
      status: 'ordered',
      ordered_at: new Date().toISOString(),
      ordered_by: actor.profileId,
    },
    ['pending']
  );
  return isSaved
    ? { ok: true }
    : { ok: false, reason: 'a colleague may have changed the order in the meantime' };
}

/** Nothing more will come: the order is cancelled, or closed when a part of it did arrive. */
export async function closeOrder(
  actor: Actor,
  order: PurchaseOrder,
  reason: string
): Promise<Saved<{ isLogged: boolean }>> {
  const isPart = hasArrivals(order);
  const note = `${isPart ? 'Closed without the rest' : 'Cancelled'}: ${reason.trim()}`;
  const isSaved = await setStatus(order.id, {
    ...(isPart
      ? {
          status: 'received',
          received_at: new Date().toISOString(),
          received_by: actor.profileId,
        }
      : { status: 'cancelled' }),
    notes: [order.notes, note].filter(Boolean).join('\n'),
  });
  if (!isSaved)
    return { ok: false, reason: 'a colleague may have changed the order in the meantime' };
  const isLogged = await logStock(actor, {
    action: isPart ? 'PURCHASE_ORDER_CLOSED' : 'PURCHASE_ORDER_CANCELLED',
    entity: 'purchase_orders',
    entityId: order.id,
    isWarning: true,
    details: { order_number: order.order_number, reason: reason.trim() },
  });
  return { ok: true, isLogged };
}

// --- Receiving a delivery ----------------------------------------------------------------------

export interface ArrivedLine extends BatchLabel {
  item: OrderItem;
  /** How many came with this delivery. */
  quantity: number;
  /** The stock item that it goes to, or `null` for something the hospital keeps no stock of. */
  stockItem: Medication | null;
}

export interface ArrivedResult {
  name: string;
  quantity: number;
  state:
    /** On the order and in stock. */
    | 'added'
    /** On the order only: the hospital keeps no stock of it. */
    | 'recorded'
    /** Somebody else received this line first. Nothing was added. */
    | 'changed'
    /** Neither on the order nor in stock. */
    | 'failed'
    /** The order says that it came, but it is not in stock. */
    | 'not_in_stock';
  /** The stock of the batch after the delivery. */
  after?: number;
}

export interface DeliveryResult {
  lines: ArrivedResult[];
  /** Every line of the order is in. */
  isComplete: boolean;
  warnings: string[];
}

/**
 * Counts the delivery on the order line, but only from the number that the person was looking at.
 * That is what makes a second press, or a colleague at the same moment, add nothing.
 */
async function claim(item: OrderItem, to: number): Promise<'yes' | 'changed' | 'failed'> {
  const seen = item.received_quantity;
  const update = supabase
    .from('purchase_order_items')
    .update({ received_quantity: to })
    .eq('id', item.id);
  const { data, error } = await (
    seen === null ? update.is('received_quantity', null) : update.eq('received_quantity', seen)
  ).select('id');
  if (!error) return data.length > 0 ? 'yes' : 'changed';
  // The answer can get lost after the change was saved. Look before saying that it failed.
  const { data: now } = await supabase
    .from('purchase_order_items')
    .select('received_quantity')
    .eq('id', item.id)
    .maybeSingle();
  return now?.received_quantity === to ? 'yes' : 'failed';
}

async function receiveLine(actor: Actor, line: ArrivedLine): Promise<ArrivedResult> {
  const { item, quantity, stockItem } = line;
  const result = { name: item.item_name, quantity };
  const before = item.received_quantity;
  const to = (before ?? 0) + quantity;
  const claimed = await claim(item, to);
  if (claimed !== 'yes') return { ...result, state: claimed };
  if (!stockItem) return { ...result, state: 'recorded' };

  const saved = await putInStock(actor, stockItem, quantity, line);
  if (saved.ok) return { ...result, state: 'added', after: saved.after };
  const { data: undone } = await supabase
    .from('purchase_order_items')
    .update({ received_quantity: before })
    .eq('id', item.id)
    .eq('received_quantity', to)
    .select('id');
  return { ...result, state: undone?.length ? 'failed' : 'not_in_stock' };
}

/** Adds what came to the stock, line by line, and closes the order when nothing is missing. */
export async function receiveDelivery(
  actor: Actor,
  order: PurchaseOrder,
  arrived: readonly ArrivedLine[]
): Promise<Saved<DeliveryResult>> {
  const { data: now, error } = await supabase
    .from('purchase_orders')
    .select('status')
    .eq('id', order.id)
    .maybeSingle();
  if (error || !now) return { ok: false, reason: 'the order could not be read' };
  if (!isOpenOrder(now)) return { ok: false, reason: 'the order is closed already' };

  const lines: ArrivedResult[] = [];
  /** One line can come in two batches. The second one counts on from the first. */
  const counted = new Map<string, number>();
  for (const line of arrived) {
    const seen = counted.get(line.item.id) ?? line.item.received_quantity;
    const result = await receiveLine(actor, {
      ...line,
      item: { ...line.item, received_quantity: seen },
    });
    if (result.state !== 'failed' && result.state !== 'changed')
      counted.set(line.item.id, (seen ?? 0) + line.quantity);
    lines.push(result);
  }
  const result: DeliveryResult = { lines, isComplete: false, warnings: [] };
  if (!lines.some(({ state }) => state !== 'failed' && state !== 'changed'))
    return { ok: true, ...result };

  const { data: items, error: itemsError } = await supabase
    .from('purchase_order_items')
    .select('quantity, received_quantity')
    .eq('purchase_order_id', order.id);
  result.isComplete = !itemsError && items.length > 0 && items.every((item) => !remaining(item));
  if (result.isComplete || now.status === 'pending') {
    const isMoved = await setStatus(
      order.id,
      result.isComplete
        ? {
            status: 'received',
            received_at: new Date().toISOString(),
            received_by: actor.profileId,
          }
        : { status: 'ordered' }
    );
    if (!isMoved) result.warnings.push('The order still shows its earlier status.');
  }

  const isLogged = await logStock(actor, {
    action: 'STOCK_RECEIVED',
    entity: 'purchase_orders',
    entityId: order.id,
    isWarning: lines.some(({ state }) => state === 'not_in_stock'),
    details: {
      order_number: order.order_number,
      lines: lines.map((line, index) => ({
        medicine: line.name,
        quantity: line.quantity,
        batch: arrived[index].batch,
        expiry: arrived[index].expiry,
        state: line.state,
      })),
    },
  });
  if (!isLogged) result.warnings.push('The activity log entry was not saved.');
  return { ok: true, ...result };
}

/** The stock item that an order line points at, or the one with the same name. */
export function stockItemFor(
  item: Pick<OrderItem, 'medication_id' | 'item_name'>,
  products: readonly StockProduct[]
): Medication | null {
  const linked = products.find(({ batches }) =>
    batches.some(({ id }) => id === item.medication_id)
  );
  const name = item.item_name.trim().toLowerCase();
  const named = products.filter(({ batches }) => medicineName(batches[0]).toLowerCase() === name);
  // Two forms can have the same name. Then the person chooses.
  const product = linked ?? (named.length === 1 ? named[0] : undefined);
  return product?.batches[0] ?? null;
}

// --- Suppliers ---------------------------------------------------------------------------------

export type SupplierFields = Pick<
  Tables<'suppliers'>,
  'name' | 'contact_person' | 'email' | 'phone' | 'address' | 'payment_terms' | 'notes'
>;

/** Adds a supplier, or changes one when `supplierId` is given. */
export async function saveSupplier(
  actor: Actor,
  supplierId: string | null,
  fields: SupplierFields
): Promise<Saved> {
  const table = supabase.from('suppliers');
  const { data, error } = supplierId
    ? await table.update(fields).eq('id', supplierId).select('id')
    : await table
        .insert({ ...fields, hospital_id: actor.hospitalId, is_active: true })
        .select('id');
  return error || !data?.length
    ? { ok: false, reason: 'the supplier could not be saved' }
    : { ok: true };
}
