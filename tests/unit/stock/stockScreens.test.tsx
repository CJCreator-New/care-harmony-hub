import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { StockBlock } from '@/components/inventory/StockBlock';
import type { Medication } from '@/lib/hooks/pharmacy';
import InventoryPage from '@/pages/inventory/InventoryPage';
import SuppliersPage from '@/pages/suppliers/SuppliersPage';
import { db, refusedWrites, resetDb } from '../pharmacyDb';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', async () => ({
  supabase: { ...(await import('../pharmacyDb')).supabase, functions: { invoke } },
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1' },
    profile: { id: 'profile-1' },
    hospital: { id: 'h1', name: 'Example Hospital' },
    primaryRole: 'pharmacist',
  }),
}));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView ??= () => {};

const medication = (id: string, over: Partial<Medication> = {}): Medication => ({
  id,
  hospital_id: 'h1',
  name: id,
  generic_name: null,
  category: null,
  form: 'Tablet',
  strength: '500 mg',
  unit: 'tablets',
  manufacturer: null,
  current_stock: 200,
  minimum_stock: 50,
  unit_price: 2.5,
  expiry_date: '2099-06-30',
  batch_number: `B-${id}`,
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
});
const line = (id: string, medication_id: string, over: object = {}) => ({
  id,
  purchase_order_id: 'o1',
  medication_id,
  item_name: `${medication_id} 500 mg`,
  quantity: 100,
  received_quantity: 0,
  unit_price: 2,
  total: 200,
  ...over,
});
const order = (over: object = {}) => ({
  id: 'o1',
  hospital_id: 'h1',
  supplier_id: 's1',
  supplier: { id: 's1', name: 'Alpha Traders', phone: null, email: null },
  order_number: 'PO-000001',
  status: 'received',
  total_amount: 200,
  notes: null,
  ordered_at: '2026-12-01T00:00:00Z',
  expected_delivery_date: null,
  created_at: '2026-12-01T00:00:00Z',
  items: [] as object[],
  ...over,
});
const supplier = (id: string, name: string) => ({ id, hospital_id: 'h1', name, is_active: true });

const start = (medications: Medication[], orders = [order()]) =>
  resetDb({
    medications,
    purchase_orders: orders,
    purchase_order_items: orders.flatMap((one) => one.items),
    suppliers: [supplier('s1', 'Alpha Traders'), supplier('s2', 'Beta Pharma')],
    activity_logs: [],
  });

const show = (children: ReactNode, path = '/') => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
  return userEvent.setup();
};
/** Row in the wide table. The phone cards repeat it, because jsdom has no media queries. */
const tableRow = async (text: string | RegExp) =>
  (await within(await screen.findByRole('table')).findByText(text)).closest('tr')!;

beforeEach(() => vi.clearAllMocks());

const LIST = [
  medication('Aspirin', { current_stock: 0 }),
  medication('Metformin', { current_stock: 20 }),
  medication('Metformin', { id: 'Metformin-2', batch_number: 'B2', current_stock: 10 }),
  medication('Insulin', { current_stock: 90, expiry_date: '2020-01-31' }),
  medication('Furosemide'),
];

describe('the counts', () => {
  it('are the same on the inventory page and the dashboard', async () => {
    start(LIST);
    show(<InventoryPage />);
    expect(
      await screen.findByText('2 out of stock, 1 low, 0 expiring within 30 days, 1 out of date')
    ).toBeInTheDocument();

    show(<StockBlock />);
    const figure = (label: string) =>
      screen.getByRole('button', { name: label }).closest('div')!.querySelector('dd')!.textContent;
    await waitFor(() => expect(figure('Out of stock')).toBe('2'));
    expect([figure('Low'), figure('Expiring in 30 days'), figure('Out of date')]).toEqual([
      '1',
      '0',
      '1',
    ]);
  });

  it('never shows stock that is out of date as available', async () => {
    start(LIST);
    show(<InventoryPage />);
    const insulin = await tableRow('Insulin 500 mg');
    expect(within(insulin).getByText('0 tablets')).toBeInTheDocument();
    expect(within(insulin).getByText('Out of stock')).toBeInTheDocument();
    expect(within(insulin).getByText('90 out of date')).toBeInTheDocument();
  });

  it('says that the stock could not be loaded, and shows no zero', async () => {
    start(LIST);
    db.before = ({ table }) => (table === 'medications' ? { message: 'offline' } : undefined);
    show(<StockBlock />);
    expect(await screen.findByText('Could not load the stock.')).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('opens the list that a link names', async () => {
    start(LIST);
    show(<InventoryPage />, '/inventory?show=expired');
    await tableRow('Insulin 500 mg');
    expect(within(screen.getByRole('table')).queryByText('Aspirin 500 mg')).toBeNull();
  });
});

describe('ordering what is low', () => {
  it('fills one order for each supplier and leaves out what is on its way', async () => {
    start(LIST, [
      order({ items: [line('i1', 'Metformin')] }),
      order({
        id: 'o2',
        supplier_id: 's2',
        order_number: 'PO-000002',
        status: 'ordered',
        items: [line('i2', 'Insulin', { purchase_order_id: 'o2' })],
      }),
    ]);
    const user = show(<InventoryPage />);
    await user.click(await screen.findByRole('button', { name: 'Order low stock (2)' }));

    const items = within(await screen.findByRole('list', { name: 'Items to order' }));
    expect(items.getAllByRole('listitem')).toHaveLength(2);
    expect(items.getByLabelText('Order, Metformin 500 mg')).toHaveValue('70');
    expect(items.getByLabelText('Supplier, Metformin 500 mg')).toHaveTextContent('Alpha Traders');
    expect(items.getByLabelText('Supplier, Aspirin 500 mg')).toHaveTextContent('Choose a supplier');

    await user.click(screen.getByRole('button', { name: /^Save order/ }));
    expect(items.getByText('Choose a supplier', { selector: 'p' })).toBeInTheDocument();
    expect(db.writes).toEqual([]);

    await user.click(items.getByLabelText('Supplier, Aspirin 500 mg'));
    await user.click(await screen.findByRole('option', { name: /Beta Pharma/ }));
    await user.click(screen.getByRole('button', { name: 'Save 2 orders' }));

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(refusedWrites()).toEqual([]);
    expect(db.tables.purchase_orders.slice(2)).toMatchObject([
      { supplier_id: 's1', total_amount: 140, status: 'pending', order_number: 'PO-000003' },
      { supplier_id: 's2', total_amount: 250, status: 'pending', order_number: 'PO-000004' },
    ]);
    expect(db.tables.purchase_order_items.slice(2)).toMatchObject([
      { medication_id: 'Metformin', quantity: 70 },
      { medication_id: 'Aspirin', quantity: 100 },
    ]);
  });

  it('keeps the lines of an order that was not saved', async () => {
    start(LIST, [order({ items: [line('i1', 'Metformin'), line('i2', 'Aspirin')] })]);
    const user = show(<InventoryPage />);
    await user.click(await screen.findByRole('button', { name: 'Order low stock (3)' }));
    await user.click(await screen.findByLabelText('Supplier, Insulin 500 mg'));
    await user.click(await screen.findByRole('option', { name: /Beta Pharma/ }));
    db.before = ({ table, operation, nth }) =>
      table === 'purchase_orders' && operation === 'insert' && nth === 1
        ? { message: 'refused' }
        : undefined;
    await user.click(screen.getByRole('button', { name: 'Save 2 orders' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved: the order for Alpha Traders was not accepted.'
    );
    const items = within(screen.getByRole('list', { name: 'Items to order' }));
    expect(items.queryByText('Insulin 500 mg')).toBeNull();
    expect(items.getByLabelText('Order, Aspirin 500 mg')).toHaveValue('100');
  });

  it('says how many people have a notice, and says so when nobody has', async () => {
    start(LIST);
    const user = show(<InventoryPage />, '/inventory?show=order');
    const button = await screen.findByRole('button', { name: 'Give the team a notice' });
    invoke.mockResolvedValueOnce({ data: { told: 2, alreadyTold: 1 }, error: null });
    await user.click(button);
    expect(toast.success).toHaveBeenCalledWith('2 people have a notice in the app');
    invoke.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
    await user.click(button);
    expect(toast.error).toHaveBeenCalledWith('Nobody got a notice. Try again.');
  });
});

describe('receiving a delivery', () => {
  const open = () =>
    start(LIST, [
      order({ status: 'ordered', items: [line('i1', 'Metformin'), line('i2', 'Aspirin')] }),
    ]);

  it('adds a part with its batch and date and says what was added', async () => {
    open();
    const user = show(<SuppliersPage />);
    await user.click(
      within(await tableRow('Alpha Traders')).getByRole('button', { name: /Receive/ })
    );

    const items = within(await screen.findByRole('list', { name: 'Items on this order' }));
    await user.clear(items.getByLabelText('Came now, Aspirin 500 mg'));
    await user.click(screen.getByRole('button', { name: 'Add to stock' }));
    expect(items.getByText('Enter the batch number')).toBeInTheDocument();
    expect(db.writes).toEqual([]);

    await user.clear(items.getByLabelText('Came now, Metformin 500 mg'));
    await user.type(items.getByLabelText('Came now, Metformin 500 mg'), '60');
    await user.type(items.getByLabelText('Batch number, Metformin 500 mg'), 'N7');
    await user.type(items.getByLabelText('Expiry, Metformin 500 mg'), '08/2098');
    expect(items.getByText('Can be used until 31 Aug 2098')).toBeInTheDocument();
    await user.dblClick(screen.getByRole('button', { name: 'Add to stock' }));

    const saved = within(await screen.findByRole('list', { name: 'What was saved' }));
    expect(saved.getAllByRole('listitem')).toHaveLength(1);
    expect(
      saved.getByText('Added to stock, batch N7, until 31 Aug 2098. 60 in this batch now.')
    ).toBeInTheDocument();
    expect(screen.getByText('The order stays open for what is still missing.')).toBeInTheDocument();
    expect(db.tables.medications.filter((one) => one.batch_number === 'N7')).toMatchObject([
      { name: 'Metformin', current_stock: 60, expiry_date: '2098-08-31' },
    ]);
    expect(refusedWrites()).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(within(await tableRow('Alpha Traders')).getByText('Part received')).toBeInTheDocument();
  });

  it('refuses a batch that is out of date', async () => {
    open();
    const user = show(<SuppliersPage />);
    await user.click(
      within(await tableRow('Alpha Traders')).getByRole('button', { name: /Receive/ })
    );
    const items = within(await screen.findByRole('list', { name: 'Items on this order' }));
    await user.type(items.getByLabelText('Expiry, Metformin 500 mg'), '08/2020');
    await user.click(screen.getByRole('button', { name: 'Add to stock' }));
    expect(
      items.getByText('This batch is out of date. Do not put it in stock.')
    ).toBeInTheDocument();
    expect(db.writes).toEqual([]);
  });
});

describe('receiving something that is not on the stock list', () => {
  it('asks where it goes, and can only record it', async () => {
    start(LIST, [
      order({
        status: 'ordered',
        items: [line('i1', '', { medication_id: null, item_name: 'Gloves' })],
      }),
    ]);
    const user = show(<SuppliersPage />);
    await user.click(
      within(await tableRow('Alpha Traders')).getByRole('button', { name: /Receive/ })
    );
    await user.click(await screen.findByLabelText('No expiry date on the pack, Gloves'));
    await user.click(screen.getByRole('button', { name: 'Add to stock' }));
    expect(screen.getByText('Choose one, or "Not kept in stock"')).toBeInTheDocument();
    expect(db.writes).toEqual([]);

    await user.click(screen.getByLabelText('Goes to, Gloves'));
    await user.click(await screen.findByRole('option', { name: /Not kept in stock/ }));
    await user.click(screen.getByRole('button', { name: 'Add to stock' }));
    expect(
      await screen.findByText('Marked as received. No stock is kept of it.')
    ).toBeInTheDocument();
    expect(screen.getByText('The order is complete and closed.')).toBeInTheDocument();
    expect(db.writes.filter(({ table }) => table === 'medications')).toEqual([]);
  });
});

describe('changing the stock by hand', () => {
  const openDialog = async (name: string) => {
    const user = show(<InventoryPage />);
    const row = await tableRow(`${name} 500 mg`);
    await user.click(within(row).getByRole('button', { name: /Change stock/ }));
    return user;
  };

  it('needs a reason and keeps it', async () => {
    start(LIST);
    const user = await openDialog('Metformin');
    await user.click(screen.getByRole('button', { name: 'Save change' }));
    expect(screen.getByText('Choose what happened')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Broken, spilt or lost'));
    await user.click(screen.getByLabelText(/Batch B2/));
    await user.type(screen.getByLabelText('How many?'), '4');
    expect(screen.getByText('10 recorded, 6 tablets after this')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save change' }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Metformin 500 mg: 6 tablets in this batch now, was 10'
      )
    );
    expect(db.tables.activity_logs).toMatchObject([
      { entity_id: 'Metformin-2', details: { reason: 'Broken, spilt or lost' } },
    ]);
    expect(refusedWrites()).toEqual([]);
  });

  it('proposes the whole batch that is out of date', async () => {
    start(LIST);
    const user = await openDialog('Insulin');
    await user.click(screen.getByLabelText('Out of date, taken off the shelf'));
    expect(screen.getByLabelText('How many?')).toHaveValue('90');
  });

  it('keeps what was typed when it was not saved', async () => {
    start(LIST);
    const user = await openDialog('Furosemide');
    await user.click(screen.getByLabelText('I counted the shelf'));
    await user.type(screen.getByLabelText('How many are on the shelf now?'), '180');
    db.tables.medications.find((one) => one.id === 'Furosemide')!.current_stock = 190;
    await user.click(screen.getByRole('button', { name: 'Save change' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved: a colleague changed the stock to 190 in the meantime.'
    );
    expect(screen.getByLabelText('How many are on the shelf now?')).toHaveValue('180');
  });
});

describe('the item list', () => {
  it('does not add an item that is there already', async () => {
    start([...LIST, medication('Aspirin', { id: 'drops', form: null })]);
    const user = show(<InventoryPage />);
    await screen.findAllByText('Aspirin 500 mg');
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText('Name *'), 'aspirin');
    await user.type(dialog.getByLabelText('Strength'), '500mg');
    await user.type(dialog.getByLabelText('Order more when stock falls to *'), '20');
    await user.click(dialog.getByRole('button', { name: 'Add item' }));
    expect(
      dialog.getByText('Aspirin 500 mg is on the list already. Use Change stock there.')
    ).toBeInTheDocument();
    expect(db.writes).toEqual([]);
  });

  it('adds and renames an item on live columns only', async () => {
    start(LIST);
    const user = show(<InventoryPage />);
    await tableRow('Aspirin 500 mg');
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText('Name *'), 'Gauze');
    await user.type(dialog.getByLabelText('Order more when stock falls to *'), '20');
    await user.type(dialog.getByLabelText('On the shelf now'), '35');
    await user.click(dialog.getByLabelText('No expiry date on the pack'));
    await user.click(dialog.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Gauze saved'));
    expect(refusedWrites()).toEqual([]);
    expect(db.tables.medications.at(-1)).toMatchObject({
      name: 'Gauze',
      current_stock: 35,
      minimum_stock: 20,
      hospital_id: 'h1',
      expiry_date: null,
    });

    await user.click(within(await tableRow('Gauze')).getByRole('button', { name: 'Edit Gauze' }));
    const edit = within(await screen.findByRole('dialog'));
    const name = edit.getByLabelText('Name *');
    await user.clear(name);
    await user.type(name, 'Gauze roll');
    await user.click(edit.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(db.tables.medications.at(-1)).toMatchObject({ name: 'Gauze roll', current_stock: 35 })
    );
  });
});
