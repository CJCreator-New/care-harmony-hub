/**
 * CLIN-29 regression (and the same paginated-accessor defect as CLIN-28 on the eMAR page).
 *
 * 1. The nurse dashboard's "Administer Medication" shortcut opened
 *    MedicationAdministrationModal without prescription, patient or onAdminister,
 *    so confirming threw and nothing was charted. It now links to the eMAR page,
 *    where a due dose is selected first.
 * 2. The eMAR page (NurseMedicationsPage) called `.map`/`.find` on the paginated
 *    `usePatients()` result and crashed on render once patients loaded. It now takes each
 *    patient from the order itself, so no patient is missing from the list.
 */
import type { ReactNode } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NurseDashboard } from '@/components/dashboard/NurseDashboard';
import NurseMedicationsPage from '@/pages/nurse/NurseMedicationsPage';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1' },
    profile: { id: 'profile-1', first_name: 'Nina', hospital_id: 'h-1' },
    hospital: { id: 'h-1', name: 'Test Hospital' },
    roles: ['nurse'],
    primaryRole: 'nurse',
  }),
}));

const { ada } = vi.hoisted(() => ({
  ada: { id: 'p-1', first_name: 'Ada', last_name: 'Lovelace', mrn: 'MRN-001', allergies: null },
}));
vi.mock('@/integrations/supabase/client', () => {
  const reply: Record<string, unknown[]> = {
    prescriptions: [
      {
        id: 'rx-1',
        patient: ada,
        prescriber: null,
        items: [{ id: 'i-1', medication_name: 'Cefixime', dosage: '200 mg', frequency: 'BD' }],
      },
    ],
  };
  const from = (table: string) => {
    const chain: Record<string, unknown> = {
      then: (done: (value: unknown) => unknown) =>
        Promise.resolve({ data: reply[table] ?? [], error: null }).then(done),
    };
    for (const method of ['select', 'order', 'eq', 'in', 'gte', 'limit'])
      chain[method] = () => chain;
    return chain;
  };
  return { supabase: { from } };
});

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

// Dashboard: data hooks and heavy children.
vi.mock('@/hooks/useQueue', async (original) => ({
  ...(await original<typeof import('@/hooks/useQueue')>()),
  useActiveQueue: () => ({ data: [] }),
}));
const { Null } = vi.hoisted(() => ({ Null: () => null }));
vi.mock('@/components/nurse/RecordVitalsModal', () => ({ RecordVitalsModal: Null }));
vi.mock('@/components/nurse/PatientPrepModal', () => ({ PatientPrepModal: Null }));
vi.mock('@/components/nurse/HandoversForMe', () => ({ HandoversForMe: Null }));
vi.mock('@/components/nurse/NursePatientQueue', () => ({ NursePatientQueue: Null }));
vi.mock('@/components/nurse/WaitingToSend', () => ({ WaitingToSend: Null }));
vi.mock('@/components/nurse/NurseTaskPanel', () => ({ NurseTaskPanel: Null }));
vi.mock('@/components/dashboard/DashboardPageTransition', () => ({
  DashboardPageTransition: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DashboardSection: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

// eMAR page: layout and the selected patient.
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/lib/hooks/patients', () => ({ usePatient: () => ({ data: null }) }));

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Nurse medication administration entry points (CLIN-29)', () => {
  it('the dashboard shortcut links to the eMAR page instead of opening an empty modal', () => {
    renderWithProviders(<NurseDashboard />);
    const shortcut = screen.getByRole('link', { name: /administer medication/i });
    expect(shortcut).toHaveAttribute('href', '/hospital/nurse/medications');
  });

  it('the eMAR page takes patients from the orders, not from one page of the patient list', async () => {
    renderWithProviders(<NurseMedicationsPage />);
    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Give: Cefixime/ })).toBeInTheDocument();
  });
});
