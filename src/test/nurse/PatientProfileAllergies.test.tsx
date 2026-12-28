import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { recordingSupabase } from './recordingSupabase';

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.client;
  },
}));
const who = vi.hoisted(() => ({ role: 'nurse' }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u-1' },
    profile: { id: 'nurse-1', user_id: 'u-1' },
    hospital: { id: 'h-1' },
    roles: [who.role],
    primaryRole: who.role,
  }),
}));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/components/patients/PatientTimeline', () => ({ PatientTimeline: () => null }));

import PatientProfilePage from '@/pages/patients/PatientProfilePage';

const Address = () => <output>{useLocation().search}</output>;
const open = async (allergies: string[] | null, path = '/patients/p-1') => {
  const fake = recordingSupabase((call) =>
    call.table === 'patients'
      ? {
          data: {
            id: 'p-1',
            mrn: 'MRN-1',
            first_name: 'Asha',
            last_name: 'Rao',
            date_of_birth: '1980-01-01',
            gender: 'female',
            allergies,
            current_medications: ['Metformin 500 mg'],
            updated_at: 'v1',
          },
        }
      : undefined
  );
  db.client = fake.client;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Address />
        <Routes>
          <Route path="/patients/:id" element={<PatientProfilePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  await waitFor(() => expect(screen.queryByRole('status', { name: 'Loading patient' })).toBeNull());
};

beforeEach(() => {
  who.role = 'nurse';
});

describe('allergies on the patient page', () => {
  it.each([
    [['Penicillin'], 'Allergies: Penicillin'],
    [['NKDA'], 'No known allergies.'],
    [[], 'No allergies recorded. That is not the same as no known allergies.'],
    [null, 'No allergies recorded. That is not the same as no known allergies.'],
  ])('%j reads "%s"', async (allergies, text) => {
    await open(allergies);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('"Edit allergies" opens the lists', async () => {
    await open(['Penicillin']);
    fireEvent.click(screen.getByRole('button', { name: 'Edit allergies' }));
    expect(screen.getByLabelText('Add allergies')).toBeInTheDocument();
  });

  it('opens from the link in the prep dialog, and closing it cleans the address', async () => {
    await open(['Penicillin'], '/patients/p-1?edit=allergies');
    expect(screen.getByLabelText('Add allergies')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByLabelText('Add allergies')).toBeNull());
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it.each(['receptionist', 'admin'])('a %s reads them but cannot change them', async (role) => {
    who.role = role;
    await open(['Penicillin'], '/patients/p-1?edit=allergies');
    expect(screen.getByText('Allergies: Penicillin')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit allergies' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Metformin 500 mg')).toBeNull();
  });
});
