import { beforeEach, describe, expect, it, vi } from 'vitest';

import { stockProducts } from '@/components/inventory/stock';
import {
  closeOrder,
  markSent,
  orderAsText,
  orderHistory,
  placeOrders,
  receiveDelivery,
  saveSupplier,
  stockItemFor,
  type ArrivedLine,
  type OrderItem,
  type PurchaseOrder,
} from '@/components/suppliers/orders';
import type { Medication } from '@/lib/hooks/pharmacy';
import { db, refusedWrites, resetDb, row } from '../pharmacyDb';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('../pharmacyDb')).supabase,
}));

const actor = { userId: 'user-1', profileId: 'profile-1', hospitalId: 'h1' };
const medication = (id: string, name: string, over: Partial<Medication> = {}): Medication => ({
  id,
  hospital_id: 'h1',
  name,
  generic_name: null,
  category: null,
  form: 'tablet',
  strength: '500 mg',
  unit: 'tablets',
  manufacturer: null,
  current_stock: 10,
  minimum_stock: 50,
  unit_price: 2.5,
  expiry_date: '2027-06-30',
  batch_number: 'OLD',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
});
const item = (
  id: string,
  over: Partial<OrderItem> = {}
): OrderItem & { purchase_order_id: string } => ({
  id,
  purchase_order_id: 'o1',
  medication_id: 'met',
  item_name: 'Metformin 500 mg',
  quantity: 100,
  received_quantity: 0,
  unit_price: 2,
  total: 200,
  ...over,
});
const order = (over: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
  id: 'o1',
  hospital_id: 'h1',
  supplier_id: 's1',
  order_number: 'PO-000007',
  status: 'ordered',
  total_amount: 200,
  notes: null,
  ordered_at: '2026-12-01T00:00:00Z',
  ordered_by: 'profile-1',
  expected_delivery_date: null,
  received_at: null,
  received_by: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  supplier: null,
  items: [item('i1')],
  ...over,
});

const start = (now: PurchaseOrder = order()) => {
  const { items, supplier: _supplier, ...columns } = now;
  resetDb({
    medications: [medication('met', 'Metformin'), medication('ins', 'Insulin', { strength: null })],
    purchase_orders: [columns],
    purchase_order_items: items as never,
    activity_logs: [],
  });
  return now;
};
/** The order as a screen that has just loaded shows it. */
const asShown = (): PurchaseOrder =>
  structuredClone({
    ...row('purchase_orders', 'o1'),
    supplier: null,
    items: db.tables.purchase_order_items,
  }) as PurchaseOrder;
const arrived = (
  from: PurchaseOrder,
  quantity: number,
  over: Partial<ArrivedLine> = {}
): ArrivedLine => ({
  item: from.items[0],
  quantity,
  batch: 'NEW',
  expiry: '2028-03-31',
  stockItem: medication('met', 'Metformin'),
  ...over,
});
const newBatch = () => db.tables.medications.filter((one) => one.batch_number === 'NEW');

beforeEach(() => void start());

describe('receiving a delivery', () => {
  it('adds a part delivery with its batch and date, and keeps the order open', async () => {
    const result = await receiveDelivery(actor, asShown(), [arrived(asShown(), 60)]);
    expect(result).toMatchObject({
      ok: true,
      isComplete: false,
      warnings: [],
      lines: [{ name: 'Metformin 500 mg', quantity: 60, state: 'added', after: 60 }],
    });
    expect(newBatch()).toMatchObject([{ current_stock: 60, expiry_date: '2028-03-31' }]);
    expect(row('purchase_orders', 'o1').status).toBe('ordered');
    expect(row('purchase_order_items', 'i1').received_quantity).toBe(60);
    expect(refusedWrites()).toEqual([]);
  });

  it('closes the order when the rest has come', async () => {
    await receiveDelivery(actor, asShown(), [arrived(asShown(), 60)]);
    const result = await receiveDelivery(actor, asShown(), [arrived(asShown(), 40)]);
    expect(result).toMatchObject({ isComplete: true, lines: [{ after: 100 }] });
    expect(row('purchase_orders', 'o1')).toMatchObject({
      status: 'received',
      received_by: 'profile-1',
    });
    expect(refusedWrites()).toEqual([]);
  });

  it('adds once when the button is pressed twice', async () => {
    const shown = asShown();
    const [first, second] = await Promise.all([
      receiveDelivery(actor, shown, [arrived(shown, 60)]),
      receiveDelivery(actor, shown, [arrived(shown, 60)]),
    ]);
    const states = [first, second].flatMap((one) => (one.ok ? one.lines.map((l) => l.state) : []));
    expect(states.sort()).toEqual(['added', 'changed']);
    expect(newBatch().map((one) => one.current_stock)).toEqual([60]);
    expect(row('purchase_order_items', 'i1').received_quantity).toBe(60);
  });

  it('counts two batches of one line together', async () => {
    const shown = asShown();
    const result = await receiveDelivery(actor, shown, [
      arrived(shown, 60),
      arrived(shown, 40, { batch: 'NEW-2', expiry: '2028-06-30' }),
    ]);
    expect(result).toMatchObject({
      isComplete: true,
      lines: [{ state: 'added' }, { state: 'added' }],
    });
    expect(row('purchase_order_items', 'i1').received_quantity).toBe(100);
    expect(db.tables.medications.map((one) => one.current_stock)).toEqual([10, 10, 60, 40]);
  });

  it('takes the count back when the stock could not be changed', async () => {
    db.before = ({ table, operation }) =>
      table === 'medications' && operation === 'insert' ? { message: 'refused' } : undefined;
    const result = await receiveDelivery(actor, asShown(), [arrived(asShown(), 60)]);
    expect(result).toMatchObject({ lines: [{ state: 'failed' }] });
    expect(row('purchase_order_items', 'i1').received_quantity).toBe(0);
    expect(db.tables.activity_logs).toEqual([]);
  });

  it('says so when the order counts a delivery that is not in stock', async () => {
    db.before = ({ table, operation, nth }) =>
      (table === 'medications' && operation === 'insert') ||
      (table === 'purchase_order_items' && operation === 'update' && nth === 2)
        ? { message: 'refused' }
        : undefined;
    const result = await receiveDelivery(actor, asShown(), [arrived(asShown(), 60)]);
    expect(result).toMatchObject({ lines: [{ state: 'not_in_stock' }] });
  });

  it('goes on when only the answer got lost', async () => {
    db.before = ({ table, operation }) => {
      if (table !== 'purchase_order_items' || operation !== 'update') return;
      row('purchase_order_items', 'i1').received_quantity = 60;
      return { message: 'network' };
    };
    const result = await receiveDelivery(actor, asShown(), [arrived(asShown(), 60)]);
    expect(result).toMatchObject({ lines: [{ state: 'added' }] });
  });

  it('refuses an order that a colleague closed', async () => {
    const shown = asShown();
    row('purchase_orders', 'o1').status = 'cancelled';
    expect(await receiveDelivery(actor, shown, [arrived(shown, 60)])).toEqual({
      ok: false,
      reason: 'the order is closed already',
    });
    expect(newBatch()).toEqual([]);
  });

  it('marks an order as sent when goods arrive on it', async () => {
    start(order({ status: 'pending' }));
    await receiveDelivery(actor, asShown(), [arrived(asShown(), 10)]);
    expect(row('purchase_orders', 'o1').status).toBe('ordered');
  });

  it('records something that the hospital keeps no stock of', async () => {
    const result = await receiveDelivery(actor, asShown(), [
      arrived(asShown(), 100, { stockItem: null, batch: null, expiry: null }),
    ]);
    expect(result).toMatchObject({ isComplete: true, lines: [{ state: 'recorded' }] });
    expect(newBatch()).toEqual([]);
  });

  it('reads an old order line without a received number', async () => {
    start(order({ items: [item('i1', { received_quantity: null })] }));
    await receiveDelivery(actor, asShown(), [arrived(asShown(), 100)]);
    expect(row('purchase_order_items', 'i1').received_quantity).toBe(100);
  });
});

describe('placing orders', () => {
  const line = (name: string, supplierId: string, quantity = 10, unitPrice = 2.35) => ({
    medicationId: null,
    name,
    quantity,
    unitPrice,
    supplierId,
  });
  const details = { notes: '', expectedOn: null };

  it('makes one order for each supplier', async () => {
    let number = 7;
    db.rpc = () => ({ data: `PO-${String((number += 1)).padStart(6, '0')}`, error: null });
    const placed = await placeOrders(
      actor,
      [line('A', 's1'), line('B', 's2'), line('C', 's1', 3, 0.1)],
      details
    );
    expect(placed).toEqual([
      { supplierId: 's1', itemCount: 2, number: 'PO-000008' },
      { supplierId: 's2', itemCount: 1, number: 'PO-000009' },
    ]);
    expect(db.tables.purchase_orders.slice(1).map((one) => one.total_amount)).toEqual([23.8, 23.5]);
    expect(refusedWrites()).toEqual([]);
  });

  it('counts on from the last number when the database cannot give one', async () => {
    db.tables.purchase_orders.push({ ...order(), id: 'long', order_number: 'PO-1766900000000' });
    const placed = await placeOrders(actor, [line('A', 's1')], details);
    expect(placed[0].number).toBe('PO-000008');
  });

  it('leaves no empty order behind and names the supplier that failed', async () => {
    db.before = ({ table, operation, nth }) =>
      table === 'purchase_order_items' && operation === 'insert' && nth === 1
        ? { message: 'refused' }
        : undefined;
    const placed = await placeOrders(actor, [line('A', 's1'), line('B', 's2')], details);
    expect(placed.map(({ number }) => !!number)).toEqual([false, true]);
    expect(db.tables.purchase_orders[1]).toMatchObject({ supplier_id: 's1', status: 'cancelled' });
    expect(refusedWrites()).toEqual([]);
  });
});

describe('moving an order on', () => {
  it('marks it as sent once', async () => {
    const shown = start(order({ status: 'pending' }));
    expect(await markSent(actor, shown)).toEqual({ ok: true });
    expect(await markSent(actor, shown)).toMatchObject({ ok: false });
    expect(row('purchase_orders', 'o1')).toMatchObject({
      status: 'ordered',
      ordered_by: 'profile-1',
    });
    expect(refusedWrites()).toEqual([]);
  });

  it('cancels an order of which nothing came, with the reason', async () => {
    expect(await closeOrder(actor, asShown(), 'Out of production')).toEqual({
      ok: true,
      isLogged: true,
    });
    expect(row('purchase_orders', 'o1')).toMatchObject({
      status: 'cancelled',
      notes: 'Cancelled: Out of production',
    });
    expect(refusedWrites()).toEqual([]);
  });

  it('closes an order of which a part came', async () => {
    row('purchase_order_items', 'i1').received_quantity = 60;
    await closeOrder(actor, asShown(), 'The rest is not made any more');
    expect(row('purchase_orders', 'o1').status).toBe('received');
  });
});

describe('suppliers', () => {
  const fields = {
    name: 'Example Pharma Distributors',
    contact_person: null,
    email: null,
    phone: '+919840012345',
    address: null,
    payment_terms: null,
    notes: null,
  };

  it('adds and changes a supplier on live columns only', async () => {
    db.tables.suppliers = [{ id: 's1', hospital_id: 'h1', ...fields }];
    expect(await saveSupplier(actor, null, fields)).toEqual({ ok: true });
    expect(await saveSupplier(actor, 's1', { ...fields, payment_terms: '30 days' })).toEqual({
      ok: true,
    });
    expect(row('suppliers', 's1').payment_terms).toBe('30 days');
    expect(await saveSupplier(actor, 'not-ours', fields)).toMatchObject({ ok: false });
    expect(refusedWrites()).toEqual([]);
  });
});

describe('what is on its way', () => {
  it('knows the last supplier with the price, and what is still to come', () => {
    const products = stockProducts([
      medication('met', 'Metformin'),
      medication('met-2', 'Metformin', { batch_number: 'B2' }),
      medication('ins', 'Insulin'),
    ]);
    const { onOrder, lastOrder } = orderHistory(
      [
        order({ id: 'o3', status: 'cancelled', supplier_id: 's9' }),
        order({
          id: 'o2',
          supplier_id: 's2',
          items: [item('i2', { medication_id: 'met-2', received_quantity: 30 })],
        }),
        order({ status: 'received', items: [item('i1', { received_quantity: 100 })] }),
      ],
      products
    );
    expect([...onOrder]).toEqual([[products[0].key, 70]]);
    expect([...lastOrder]).toEqual([[products[0].key, { supplierId: 's2', unitPrice: 2 }]]);
  });

  it('finds the stock item of a line, and does not guess between two', () => {
    const products = stockProducts([
      medication('met', 'Metformin'),
      medication('met-er', 'Metformin', { form: 'capsule' }),
      medication('ins', 'Insulin', { strength: null }),
    ]);
    expect(stockItemFor(item('i1'), products)?.id).toBe('met');
    expect(stockItemFor(item('i1', { medication_id: null }), products)).toBeNull();
    expect(
      stockItemFor(item('i1', { medication_id: null, item_name: 'insulin' }), products)?.id
    ).toBe('ins');
  });

  it('writes the order as plain text', () => {
    expect(orderAsText(order({ notes: 'Cold chain' }), 'Example Hospital')).toBe(
      'Purchase order PO-000007\nExample Hospital\n\n1. Metformin 500 mg: 100\n\nCold chain'
    );
  });
});
