import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GlobalSearchDialog } from '@/components/search/GlobalSearchDialog';
import { db, resetDb } from './pharmacyDb';

const auth = vi.hoisted(() => ({ role: 'admin' }));
vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('./pharmacyDb')).supabase,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1' },
    profile: { id: 'profile-1' },
    hospital: { id: 'h1' },
    primaryRole: auth.role,
  }),
}));
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView ??= () => {};

const people = Array.from({ length: 40 }, (_, at) => ({
  id: `p${at}`,
  hospital_id: 'h1',
  is_active: true,
  first_name: at === 39 ? 'Kavitha' : 'Ravi',
  last_name: at === 39 ? 'Ramanathan' : `Kumar ${at}`,
  mrn: `MRN-${1000 + at}`,
  phone: null,
}));
const patientOf = (at: number) => ({
  first_name: people[at].first_name,
  last_name: people[at].last_name,
});
const ordersOf = (over: (at: number) => object) =>
  people.map((person, at) => ({
    id: `row${at}`,
    hospital_id: 'h1',
    patient_id: person.id,
    patient: patientOf(at),
    created_at: `2026-01-01T00:00:${String(59 - at).padStart(2, '0')}Z`,
    ...over(at),
  }));
const batch = (id: string, over: object) => ({
  id,
  hospital_id: 'h1',
  name: 'Metformin 500 mg',
  generic_name: 'Metformin',
  strength: '500 mg',
  form: 'Tablet',
  is_active: true,
  minimum_stock: 50,
  ...over,
});

beforeEach(() => {
  auth.role = 'admin';
  resetDb({
    patients: people,
    appointments: ordersOf(() => ({
      scheduled_date: '2099-03-17',
      scheduled_time: '09:30:00',
      appointment_type: 'Follow-up',
      status: 'scheduled',
    })),
    prescriptions: ordersOf(() => ({
      status: 'partially_dispensed',
      items: [{ medication_name: 'Metformin 500 mg' }],
    })),
    lab_orders: ordersOf((at) => ({
      test_name: at === 39 ? 'HbA1c' : 'Urea',
      test_category: at === 38 ? 'Radiology' : 'Biochemistry',
      status: 'sample_collected',
    })),
    medications: [
      batch('b1', { current_stock: 100, expiry_date: '2099-01-01' }),
      batch('b2', { current_stock: 20, expiry_date: '2099-02-01' }),
      batch('b3', { current_stock: 900, expiry_date: '2020-01-01' }),
    ],
  });
});

const Address = () => {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
};

async function search(text: string) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        {children}
        <Address />
      </MemoryRouter>
    </QueryClientProvider>
  );
  render(<GlobalSearchDialog open onOpenChange={() => {}} />, { wrapper });
  await userEvent.type(screen.getByRole('combobox'), text);
  await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent('Searching'));
  return screen.queryAllByRole('option').map((option) => option.textContent);
}

describe('global search', () => {
  it('finds what belongs to a patient, however many records there are', async () => {
    const found = await search('ramanathan kavitha');
    expect(found).toEqual([
      'Kavitha RamanathanMRN-1039',
      'Kavitha Ramanathan17 Mar 2099 at 09:30, Follow-upscheduled',
      'Kavitha RamanathanMetformin 500 mgpartially dispensed',
      'Kavitha RamanathanHbA1csample collected',
    ]);
  });

  it('finds an order by the name of the test, and opens it', async () => {
    const found = await search('hba1c');
    expect(found).toEqual(['Kavitha RamanathanHbA1csample collected']);
    await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('address')).toHaveTextContent('/laboratory?id=row39');
  });

  it('shows a medicine once, with the units that are in date', async () => {
    expect(await search('metformin')).toEqual(['Metformin 500 mgMetformin, 120 in stock']);
  });

  it('offers only records whose page the person may open', async () => {
    auth.role = 'pharmacist';
    const found = await search('ramanathan');
    expect(found.filter((text) => text?.startsWith('Kavitha'))).toEqual([
      'Kavitha RamanathanMetformin 500 mgpartially dispensed',
    ]);
  });

  it('says so when the search failed, instead of finding nothing', async () => {
    db.before = ({ table }) => (table === 'lab_orders' ? { message: 'down' } : undefined);
    await search('hba1c');
    expect(screen.getByRole('status')).toHaveTextContent('Search did not finish');
  });
});
