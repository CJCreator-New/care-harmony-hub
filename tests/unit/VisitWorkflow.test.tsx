/** The visit note on screen: nothing typed is lost, and nothing unsafe goes out. */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({
  update: vi.fn(),
  lab: vi.fn(),
  prescription: vi.fn(),
  safety: {} as Record<string, any>,
  queue: [] as any[],
  start: vi.fn(),
}));

vi.mock('@/hooks/useConsultations', async (original) => ({
  ...(await original<object>()),
  useUpdateConsultation: () => ({ mutateAsync: calls.update, isPending: false }),
  useGetOrCreateConsultation: () => ({ mutateAsync: calls.start, isPending: false }),
}));
vi.mock('@/hooks/useLabOrders', () => ({
  useCreateLabOrder: () => ({ mutateAsync: calls.lab }),
}));
vi.mock('@/lib/hooks/pharmacy', () => ({
  useCreatePrescription: () => ({ mutateAsync: calls.prescription }),
  useMedications: () => ({
    data: [
      {
        id: 'med-1',
        name: 'Crocin',
        strength: '500 mg',
        generic_name: 'Paracetamol',
        form: 'Tablet',
        current_stock: 40,
      },
    ],
  }),
}));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ profile: { id: 'doctor-1', first_name: 'Meera', last_name: 'Iyer' } }),
}));
vi.mock('@/hooks/useWorkflowOrchestrator', async (original) => ({
  ...(await original<object>()),
  useWorkflowOrchestrator: () => ({ triggerWorkflow: async () => ({ told: 1 }) }),
}));
vi.mock('@/hooks/useActivityLog', () => ({ useActivityLog: () => ({ logActivity: vi.fn() }) }));
vi.mock('@/hooks/useQueue', async (original) => ({
  ...(await original<object>()),
  useActiveQueue: () => ({ data: calls.queue }),
}));
vi.mock('@/hooks/useVitalSigns', () => ({
  useLatestVitals: () => ({ data: null, isLoading: false }),
}));
vi.mock('@/hooks/useICD10Codes', () => ({
  useICD10Codes: () => ({ data: [], isFetching: false, isError: false, refetch: vi.fn() }),
}));
vi.mock('@/components/consultations/PatientSidebar', () => ({ PatientSidebar: () => null }));
vi.mock('@/components/consultations/AISuggestionsPanel', () => ({
  AISuggestionsPanel: () => null,
}));
vi.mock('@/modules/order-safety', async (original) => ({
  ...(await original<object>()),
  usePatientClinicalContext: () => ({ context: null, isLoading: false, loadError: null }),
  useOrderSafety: () => calls.safety,
}));
vi.mock('@/integrations/supabase/client', () => {
  const chain: any = { then: (done: any) => Promise.resolve({ data: [], error: null }).then(done) };
  for (const step of ['select', 'update', 'insert', 'eq', 'neq', 'in', 'gte']) {
    chain[step] = () => chain;
  }
  return { supabase: { from: () => chain } };
});

import { VisitWorkflow } from '@/components/consultations/VisitWorkflow';

const consultation = (over: object = {}) =>
  ({
    id: 'visit-1',
    hospital_id: 'hosp-1',
    patient_id: 'patient-1',
    doctor_id: 'doctor-1',
    appointment_id: 'appointment-1',
    current_step: 4,
    status: 'final_review',
    chief_complaint: 'Fever',
    treatment_plan: '',
    diagnoses: [{ id: '1', icd_code: '', description: 'Viral illness', type: 'primary' }],
    patient: {
      id: 'patient-1',
      first_name: 'Asha',
      last_name: 'Rao',
      mrn: 'MRN1',
      date_of_birth: '1990-01-01',
      gender: 'female',
    },
    ...over,
  }) as any;

function open(record = consultation()) {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
  render(<VisitWorkflow consultation={record} onReload={vi.fn()} />, { wrapper });
  return userEvent.setup();
}
const next = () => screen.getByRole('button', { name: 'Next' });

beforeEach(() => {
  window.scrollTo = vi.fn() as any;
  calls.update.mockReset().mockResolvedValue({});
  calls.lab.mockReset().mockResolvedValue({ id: 'lab-1' });
  calls.prescription.mockReset().mockResolvedValue({ id: 'rx-1' });
  calls.start.mockReset().mockResolvedValue({ id: 'visit-2' });
  calls.queue = [];
  calls.safety = {
    status: 'cleared',
    isChecking: false,
    canProceed: true,
    errorMessage: null,
    findings: [],
    hardStops: [],
    unhandledOverrides: [],
    clearAndSign: vi.fn(async () => ({ overridesApplied: [] })),
  };
});

describe('the visit note', () => {
  it('prescribes from the hospital list in a few taps, and works out the quantity', async () => {
    const user = open();
    await user.type(screen.getByLabelText('Medicine'), 'croc');
    await user.click(screen.getByRole('option', { name: /Crocin 500 mg/ }));
    await user.click(screen.getByRole('button', { name: '1 tablet' }));
    await user.click(screen.getByRole('button', { name: 'Twice a day' }));
    await user.type(screen.getByLabelText('For how many days'), '5');
    expect(screen.getByLabelText('Quantity')).toHaveValue('10');
    expect(screen.getByText('1 tablet, twice a day, for 5 days')).toBeInTheDocument();

    // Not pressing "Add prescription" used to lose it.
    await user.click(next());
    const plan = screen.getByRole('region', { name: 'Summary and hand-off' });
    expect(within(plan).getByText(/Crocin 500 mg \(Paracetamol\), 1 tablet/)).toBeInTheDocument();
  });

  it('stays at a medicine without a dose, and says what is missing', async () => {
    const user = open();
    await user.type(screen.getByLabelText('Medicine'), 'Amoxicillin');
    await user.click(next());
    expect(screen.getByRole('region', { name: 'Treatment plan' })).toBeInTheDocument();
    expect(screen.getByLabelText('Medicine')).toHaveValue('Amoxicillin');
    expect(screen.getByLabelText('Dose')).toBeInvalid();
    expect(screen.getByLabelText('Dose')).toHaveAccessibleDescription(/how much to take/);
  });

  it('keeps a typed test when the doctor looks at another step', async () => {
    const user = open();
    await user.type(screen.getByLabelText('Test'), 'Ferritin');
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    await user.click(screen.getByRole('button', { name: 'Go to Treatment plan' }));
    expect(screen.getByLabelText('Test')).toHaveValue('Ferritin');
  });

  it('does not go on with an unsafe medicine', async () => {
    calls.safety = {
      ...calls.safety,
      canProceed: false,
      hardStops: [{ title: 'Penicillin allergy' }],
    };
    const user = open(
      consultation({
        prescriptions: [{ medication_name: 'Amoxicillin', dosage: '1', frequency: 'BD' }],
      })
    );
    await user.click(next());
    expect(screen.getByRole('region', { name: 'Treatment plan' })).toBeInTheDocument();
  });

  it('waits for the medicine check instead of asking the doctor to press again', async () => {
    calls.safety = { ...calls.safety, isChecking: true, canProceed: false };
    const user = open(
      consultation({
        prescriptions: [{ medication_name: 'Paracetamol', dosage: '1', frequency: 'BD' }],
      })
    );
    await user.click(next());
    expect(screen.getByRole('region', { name: 'Treatment plan' })).toBeInTheDocument();
    calls.safety = { ...calls.safety, isChecking: false, canProceed: true };
    await user.type(screen.getByRole('textbox', { name: 'Treatment plan' }), 'x'); // any new render
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Summary and hand-off' })).toBeInTheDocument()
    );
  });

  it('says what is missing before the note can be closed, and opens that step', async () => {
    const user = open(consultation({ current_step: 5 }));
    expect(screen.getByRole('button', { name: 'Complete consultation' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Add: plan' }));
    expect(screen.getByRole('region', { name: 'Treatment plan' })).toBeInTheDocument();
  });

  it('keeps the note open and names what failed', async () => {
    calls.prescription.mockRejectedValue(new Error('The pharmacy list is locked'));
    const user = open(
      consultation({
        current_step: 5,
        prescriptions: [{ medication_name: 'Paracetamol', dosage: '1', frequency: 'BD' }],
      })
    );
    await user.click(screen.getByRole('button', { name: 'Complete consultation' }));
    const alert = await screen.findByText(/The visit is not completed/);
    expect(alert.closest('[role="alert"]')).toHaveTextContent('The pharmacy list is locked');
    expect(calls.update.mock.calls.some(([sent]) => sent.status === 'completed')).toBe(false);
  });

  it('offers the next ready patient by name, and discharge for this one', async () => {
    const waiting = {
      status: 'waiting',
      patient_id: 'patient-2',
      queue_number: 4,
      patient: { first_name: 'Ravi', last_name: 'Kumar' },
    };
    calls.queue = [
      { ...waiting, id: 'q1', patient_id: 'patient-9', prep: [] },
      { ...waiting, id: 'q2', prep: [{ ready_for_doctor: true }] },
    ];
    const user = open(consultation({ current_step: 5, treatment_plan: 'Rest' }));
    await user.click(screen.getByRole('button', { name: 'Complete consultation' }));
    const button = await screen.findByRole('button', { name: 'See next patient: Ravi Kumar' });
    expect(screen.getByRole('link', { name: 'Start discharge' })).toHaveAttribute(
      'href',
      '/workflow/discharge?patient=patient-1'
    );
    await user.click(button);
    expect(calls.start).toHaveBeenCalledWith('patient-2');
  });

  it('shows a completed visit as a note, without fields', () => {
    open(consultation({ status: 'completed', treatment_plan: 'Rest' }));
    expect(screen.getByText('Finalized record')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }));
    });
    expect(calls.update).not.toHaveBeenCalled();
  });
});
