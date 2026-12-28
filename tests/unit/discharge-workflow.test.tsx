/**
 * The discharge page, for each role: what it asks the server, and what it shows when the server or the
 * database says no. The rules themselves are tested in workflow5DischargePipeline.test.ts, the server
 * in dischargeService.test.ts.
 */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DischargeWorkflowPage from '@/pages/workflow/DischargeWorkflowPage';
import type { Discharge } from '@/modules/discharge-pipeline';

type Row = Record<string, unknown>;
const { tables, errors, invoke, auth } = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>,
  errors: {} as Record<string, { code?: string; message: string }>,
  invoke: vi.fn(),
  auth: { primaryRole: 'pharmacist' as string },
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    hospital: { id: 'h1' },
    user: { id: 'u-me' },
    profile: { id: 'p-me' },
    primaryRole: auth.primaryRole,
  }),
}));
vi.mock('@/integrations/supabase/client', () => {
  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    const answer = (single: boolean) => {
      const error = errors[table] ?? null;
      const rows = ((tables[table] ?? []) as Row[]).filter((row) =>
        Object.entries(filters).every(([column, wanted]) =>
          Array.isArray(wanted) ? wanted.includes(row[column]) : row[column] === wanted
        )
      );
      return { data: error ? null : single ? (rows[0] ?? null) : rows, count: rows.length, error };
    };
    const builder: Record<string, unknown> = {};
    for (const name of ['select', 'neq', 'gte', 'order', 'limit', 'or'])
      builder[name] = () => builder;
    builder.eq = (column: string, value: unknown) => {
      if (column !== 'hospital_id' && column !== 'is_active') filters[column] = value;
      return builder;
    };
    builder.in = (column: string, value: unknown[]) => ((filters[column] = value), builder);
    builder.maybeSingle = async () => answer(true);
    builder.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve(answer(false)).then(resolve);
    return builder;
  };
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      from,
      functions: { invoke },
      channel: () => channel,
      removeChannel: vi.fn(),
    },
  };
});

const meena = {
  id: 'patient-1',
  first_name: 'Meena',
  last_name: 'Rao',
  mrn: 'MRN-42',
  date_of_birth: '1985-03-02',
  gender: 'female',
  phone: '9876512345',
};
const discharge = (more: Partial<Discharge> = {}): Discharge => ({
  id: 'wf-1',
  patient_id: 'patient-1',
  initiated_by: 'p-doctor',
  status: 'staging',
  current_step: 'pharmacist',
  doctor_signed: true,
  pharmacy_cleared: false,
  billing_cleared: false,
  rejection_reason: null,
  clinical_notes: { diagnosis: 'Asthma', goingTo: 'Home' },
  metadata: { history: [] },
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  patient: {
    ...meena,
    allergies: ['Penicillin'],
    current_medications: ['Metformin 500 mg'],
    insurance_provider: null,
    insurance_policy_number: null,
  },
  ...more,
});
const invoice = (more: Row = {}) => ({
  id: 'inv-1',
  patient_id: 'patient-1',
  invoice_number: 'INV-2041',
  total: 1500,
  paid_amount: 300,
  status: 'partial',
  created_at: '2026-12-20T09:00:00Z',
  ...more,
});
const medicine = (more: Row = {}) => ({
  id: 'item-1',
  medication_name: 'Salbutamol',
  dosage: '100 mcg',
  frequency: 'BD',
  duration: '5 days',
  instructions: null,
  is_dispensed: true,
  ...more,
});
const refusal = (body: Row) => ({
  data: null,
  error: Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    context: new Response(JSON.stringify(body), { status: 409 }),
  }),
});
const sent = () => invoke.mock.calls.map(([, options]) => (options as { body: Row }).body);

async function openPage(role: string, path = '/workflow/discharge') {
  auth.primaryRole = role;
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <DischargeWorkflowPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await waitFor(
    () =>
      expect(screen.queryByRole('status', { name: 'Loading discharges' })).not.toBeInTheDocument(),
    { timeout: 8000 }
  );
  return userEvent.setup();
}

// Radix Select asks for these; jsdom has neither.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.scrollIntoView ??= () => undefined;

beforeEach(() => {
  vi.clearAllMocks();
  for (const key of Object.keys(tables)) delete tables[key];
  for (const key of Object.keys(errors)) delete errors[key];
  tables.discharge_workflows = [discharge()];
  tables.patients = [meena];
  tables.prescriptions = [
    {
      id: 'rx-1',
      patient_id: 'patient-1',
      status: 'dispensed',
      created_at: '2026-12-20T09:00:00Z',
      items: [medicine()],
    },
  ];
  invoke.mockResolvedValue({ data: { success: true, told: { nurse: 1 } }, error: null });
});

describe('which discharges wait for whom', () => {
  it.each([
    ['pharmacist', 'Clear medicines for Meena Rao'],
    ['receptionist', 'Clear bill for Meena Rao'],
    ['admin', 'Clear bill for Meena Rao'],
  ])('shows a new discharge to %s at the same time', async (role, action) => {
    await openPage(role);
    expect(screen.getByRole('button', { name: action })).toBeInTheDocument();
    expect(screen.getByText('1 waiting for you, 0 with others')).toBeInTheDocument();
  });

  it('shows a nurse where it is, without a way to release it', async () => {
    await openPage('nurse');
    expect(screen.getByRole('heading', { name: 'With others' })).toBeInTheDocument();
    expect(screen.getByText('Pharmacy: waiting')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Release/ })).not.toBeInTheDocument();
  });

  it('says that the database update is missing, instead of "nothing waiting"', async () => {
    errors.discharge_workflows = { code: '42703', message: 'column does not exist' };
    await openPage('doctor');
    expect(
      await screen.findByText(/20261228_discharge\.sql has not been applied/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/waiting for you/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start a discharge' })).not.toBeInTheDocument();
  });

  it('shows a failed load as failed', async () => {
    errors.discharge_workflows = { message: 'offline' };
    await openPage('pharmacist');
    expect(
      await screen.findByText('Could not load the discharges.', {}, { timeout: 8000 })
    ).toBeInTheDocument();
  });
});

describe('pharmacy', () => {
  it("lists this patient's own medicines, answers none of them, and sends the answers", async () => {
    const user = await openPage('pharmacist');
    await user.click(screen.getByRole('button', { name: 'Clear medicines for Meena Rao' }));
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText(/Salbutamol/)).toBeInTheDocument();
    expect(within(dialog).getByText('Penicillin')).toBeInTheDocument();
    expect(within(dialog).getByText('Metformin 500 mg')).toBeInTheDocument();
    expect(within(dialog).queryByText(/Furosemide|Torsemide|Lisinopril/)).not.toBeInTheDocument();
    for (const radio of within(dialog).getAllByRole('radio')) expect(radio).not.toBeChecked();

    await user.click(within(dialog).getByRole('button', { name: 'Clear the medicines' }));
    expect(invoke).not.toHaveBeenCalled();
    expect(within(dialog).getByText('Choose what happens with this medicine.')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('radio', { name: 'Takes home' }));
    await user.click(within(dialog).getByRole('button', { name: 'Clear the medicines' }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({
      action: 'approve',
      workflowId: 'wf-1',
      clearance: 'pharmacy',
      metadata: { medicines: [{ name: 'Salbutamol', decision: 'takes_home' }] },
    });
    expect(toast.success).toHaveBeenCalledWith(
      'Medicines cleared',
      expect.objectContaining({ description: 'A notice went to 1 nurse.' })
    );
  });

  it('does not let a medicine go home that was never dispensed', async () => {
    tables.prescriptions = [
      {
        id: 'rx-1',
        patient_id: 'patient-1',
        status: 'verified',
        created_at: '2026-12-20T09:00:00Z',
        items: [medicine({ is_dispensed: false })],
      },
    ];
    const user = await openPage('pharmacist');
    await user.click(screen.getByRole('button', { name: 'Clear medicines for Meena Rao' }));
    await user.click(await screen.findByRole('radio', { name: 'Takes home' }));
    expect(screen.getByText(/Not dispensed yet. Dispense it first/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear the medicines' }));
    expect(invoke).not.toHaveBeenCalled();
  });

  it('cannot clear when the prescriptions did not load', async () => {
    errors.prescriptions = { message: 'offline' };
    const user = await openPage('pharmacist');
    await user.click(screen.getByRole('button', { name: 'Clear medicines for Meena Rao' }));
    expect(
      await screen.findByText("Could not load this patient's prescriptions.")
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear the medicines' })).toBeDisabled();
  });

  it('keeps the reason on screen when sending back fails', async () => {
    invoke.mockResolvedValue(refusal({ error: 'This discharge is already with the doctor.' }));
    const user = await openPage('pharmacist');
    await user.click(screen.getByRole('button', { name: 'Clear medicines for Meena Rao' }));
    await user.click(screen.getByRole('button', { name: 'Send back to the doctor' }));
    await user.type(screen.getByLabelText('What has to change?'), 'Two blood thinners');
    await user.click(screen.getByRole('button', { name: 'Send back' }));
    expect(
      await screen.findByText('This discharge is already with the doctor.')
    ).toBeInTheDocument();
    expect(screen.getByLabelText('What has to change?')).toHaveValue('Two blood thinners');
    expect(sent()[0]).toMatchObject({
      action: 'reject',
      returnTo: 'doctor',
      reason: 'Two blood thinners',
    });
  });
});

describe('billing', () => {
  it("shows this patient's real balance and asks why they may leave with it", async () => {
    tables.invoices = [invoice()];
    const user = await openPage('receptionist');
    await user.click(screen.getByRole('button', { name: 'Clear bill for Meena Rao' }));
    expect(await screen.findByText('INV-2041')).toBeInTheDocument();
    const clear = screen.getByRole('button', { name: /^Clear with ₹1,200(\.00)? due$/ });
    await user.click(clear);
    expect(invoke).not.toHaveBeenCalled();
    expect(screen.getByText('Write at least 5 characters.')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Why may the patient leave/), 'Insurer pays on Friday');
    await user.click(clear);
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({ clearance: 'billing', reason: 'Insurer pays on Friday' });
  });

  it('clears at nothing due without a reason', async () => {
    tables.invoices = [invoice({ paid_amount: 1500, status: 'paid' })];
    const user = await openPage('receptionist');
    await user.click(screen.getByRole('button', { name: 'Clear bill for Meena Rao' }));
    await user.click(await screen.findByRole('button', { name: 'Clear the bill' }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0].reason).toBeUndefined();
  });

  it('does not take "never billed" for "nothing due"', async () => {
    tables.invoices = [];
    const user = await openPage('receptionist');
    await user.click(screen.getByRole('button', { name: 'Clear bill for Meena Rao' }));
    expect(await screen.findByText(/This patient has no invoice at all/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear the bill' }));
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe('nurse', () => {
  const ready = discharge({
    status: 'in_progress',
    current_step: 'nurse',
    pharmacy_cleared: true,
    billing_cleared: true,
  });

  it('ticks nothing in advance, and needs every check and a score', async () => {
    tables.discharge_workflows = [ready];
    const user = await openPage('nurse');
    await user.click(screen.getByRole('button', { name: 'Release for Meena Rao' }));
    for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked();
    expect(screen.getByLabelText('NEWS2 score now')).toHaveValue('');

    for (const box of screen.getAllByRole('checkbox')) await user.click(box);
    await user.click(screen.getByRole('button', { name: 'Release the patient' }));
    expect(screen.getByText('Write the score, 0 to 20.')).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('NEWS2 score now'), '1');
    await user.click(screen.getByRole('button', { name: 'Release the patient' }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({
      action: 'approve',
      clearance: 'nurse',
      metadata: { news2: 1 },
    });
  });

  it('does not release a patient with a high score', async () => {
    tables.discharge_workflows = [ready];
    const user = await openPage('nurse');
    await user.click(screen.getByRole('button', { name: 'Release for Meena Rao' }));
    await user.type(screen.getByLabelText('NEWS2 score now'), '7');
    expect(screen.getByText(/Above 4 the patient should not leave/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Release the patient' })).toBeDisabled();
  });
});

describe('doctor', () => {
  // CLIN-28: the old dialog filtered the first page of patients in the browser, and once crashed on it.
  it('finds a patient by name on the server, and can change the choice', async () => {
    tables.discharge_workflows = [];
    const user = await openPage('doctor');
    await user.click(screen.getByRole('button', { name: 'Start a discharge' }));
    const dialog = screen.getByRole('dialog', { name: 'Start a discharge' });
    await user.type(within(dialog).getByRole('searchbox'), 'Meena');
    await user.click(await within(dialog).findByRole('button', { name: /Meena Rao/ }));
    expect(within(dialog).getByLabelText('Diagnosis')).toHaveValue('');
    await user.click(within(dialog).getByRole('button', { name: 'Change patient' }));
    expect(within(dialog).getByRole('searchbox')).toBeInTheDocument();
  });

  it('opens a new discharge for the patient in the link, with nothing answered', async () => {
    tables.discharge_workflows = [];
    tables.consultations = [
      {
        id: 'visit-1',
        patient_id: 'patient-1',
        final_diagnosis: ['Asthma'],
        created_at: '2026-12-20T09:00:00Z',
      },
    ];
    tables.lab_orders = [
      { id: 'lab-1', patient_id: 'patient-1', status: 'pending', test_name: 'Creatinine' },
    ];
    invoke.mockResolvedValue({
      data: { success: true, told: { pharmacist: 0, receptionist: 2 } },
      error: null,
    });
    const user = await openPage('doctor', '/workflow/discharge?patient=patient-1');
    const dialog = await screen.findByRole('dialog', { name: 'Start a discharge' });
    expect(within(dialog).getByText('Meena Rao')).toBeInTheDocument();
    expect(await within(dialog).findByText(/Results not back yet: Creatinine/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Sign and start' }));
    expect(invoke).not.toHaveBeenCalled();
    expect(within(dialog).getByText('Choose the condition.')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Use “Asthma” from the visit/ }));
    await user.click(within(dialog).getByLabelText('Going to'));
    await user.click(await screen.findByRole('option', { name: 'Home' }));
    await user.click(within(dialog).getByLabelText('Condition when leaving'));
    await user.click(await screen.findByRole('option', { name: 'Improved' }));
    await user.click(within(dialog).getByRole('button', { name: 'Sign and start' }));

    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({
      action: 'initiate',
      patientId: 'patient-1',
      consultationId: 'visit-1',
      metadata: { diagnosis: 'Asthma', goingTo: 'Home', condition: 'Improved' },
    });
    // No pharmacist has a notice, so the screen does not say that pharmacy knows.
    expect(toast.warning).toHaveBeenCalledWith(
      'Discharge of Meena Rao started',
      expect.objectContaining({
        description:
          'A notice went to 2 people at the front desk. No pharmacist got a notice. Tell them yourself.',
      })
    );
  });

  it('records leaving against advice in one step, with the words of the doctor', async () => {
    tables.discharge_workflows = [];
    const user = await openPage('doctor', '/workflow/discharge?patient=patient-1');
    const dialog = await screen.findByRole('dialog', { name: 'Start a discharge' });
    await user.click(within(dialog).getByLabelText(/leaving against medical advice/));
    await user.click(within(dialog).getByLabelText(/understands the decision/));
    await user.click(within(dialog).getByLabelText(/signed the form/));
    await user.type(
      within(dialog).getByLabelText(/Risks you explained/),
      'May stop breathing. Has a sick child.'
    );
    await user.click(within(dialog).getByRole('button', { name: 'Record leaving against advice' }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({
      action: 'discharge_ama',
      patientId: 'patient-1',
      reason: 'May stop breathing. Has a sick child.',
    });
  });

  it('signs a returned discharge again, with the reason it came back in view', async () => {
    tables.discharge_workflows = [
      discharge({
        status: 'in_progress',
        current_step: 'doctor',
        doctor_signed: false,
        rejection_reason: 'Two blood thinners',
      }),
    ];
    const user = await openPage('doctor');
    await user.click(screen.getByRole('button', { name: 'Sign again for Meena Rao' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Two blood thinners')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('What did you change?'), 'Stopped aspirin');
    await user.click(within(dialog).getByRole('button', { name: 'Sign again' }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({
      action: 'approve',
      clearance: 'doctor',
      reason: 'Stopped aspirin',
    });
  });
});
