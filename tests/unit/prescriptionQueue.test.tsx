/**
 * The pharmacist's screen from end to end: check, approve, dispense, ask. The database is an
 * in-memory one; the dispensing rules are the real ones.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PrescriptionQueue } from '@/components/pharmacist/PrescriptionQueue';
import { Toaster } from '@/components/ui/sonner';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { db, refusedWrites, resetDb, row } from './pharmacyDb';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('./pharmacyDb')).supabase,
}));
// The messages are part of what is tested here.
vi.unmock('sonner');
const auth = vi.hoisted(() => ({ role: 'pharmacist' }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1' },
    profile: { id: 'profile-1' },
    hospital: { id: 'hosp-1', name: 'City Hospital', phone: '+911234567890' },
    roles: [auth.role],
    primaryRole: auth.role,
  }),
}));
vi.mock('@/hooks/useAudit', () => ({ useAudit: () => ({ logActivity: vi.fn() }) }));
const { triggerWorkflow } = vi.hoisted(() => ({ triggerWorkflow: vi.fn() }));
vi.mock('@/hooks/useWorkflowOrchestrator', () => ({
  useWorkflowOrchestrator: () => ({ triggerWorkflow }),
  WORKFLOW_EVENT_TYPES: {},
}));
vi.mock('@/modules/order-safety', async (original) => ({
  ...(await original<object>()),
  usePatientClinicalContext: () => ({
    context: { allergies: [], allergyStatusUnknown: false },
    isLoading: false,
    loadError: null,
  }),
  useOrderSafety: () => ({
    status: 'cleared',
    findings: [],
    canProceed: true,
    clearAndSign: async () => ({ overridesApplied: [] }),
  }),
  buildPrescriptionSafetyColumns: () => ({ allergy_alerts: [], drug_interactions: [] }),
}));

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);
Element.prototype.scrollIntoView = () => {};

const item = (more = {}) => ({
  id: 'item-1',
  prescription_id: 'rx-1',
  medication_id: 'novamox',
  medication_name: 'Novamox',
  dosage: '500 mg',
  frequency: 'TDS',
  duration: '5 days',
  quantity: 15,
  instructions: 'after food',
  created_at: '2026-12-28T09:00:00Z',
  ...more,
});
const medicine = (id: string, name: string, more = {}) => ({
  id,
  hospital_id: 'hosp-1',
  name,
  generic_name: 'Amoxicillin',
  strength: '500 mg',
  form: 'capsule',
  unit: 'capsules',
  current_stock: 40,
  minimum_stock: 10,
  expiry_date: '2099-01-31',
  batch_number: 'B7',
  is_active: true,
  ...more,
});

function start(prescription = {}, stock = [medicine('novamox', 'Novamox')], items = [item()]) {
  resetDb({
    prescriptions: [
      {
        id: 'rx-1',
        hospital_id: 'hosp-1',
        patient_id: 'patient-1',
        prescribed_by: 'doctor-1',
        status: 'pending',
        version: 1,
        notes: 'Finish the course',
        priority: 'normal',
        allergy_alerts: [],
        drug_interactions: [],
        dispensed_at: null,
        dispensed_by: null,
        created_at: '2026-12-28T09:00:00Z',
        updated_at: '2026-12-28T09:00:00Z',
        patient: { id: 'patient-1', first_name: 'Asha', last_name: 'Rao', mrn: 'MRN1' },
        prescriber: { id: 'doctor-1', first_name: 'Vikram', last_name: 'Shah' },
        items,
        ...prescription,
      },
    ],
    prescription_items: structuredClone(items),
    medications: stock,
    activity_logs: [],
  });
}

const show = (address = '/pharmacy') =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ThemeProvider>
        <MemoryRouter initialEntries={[address]}>
          <PrescriptionQueue />
        </MemoryRouter>
        <Toaster />
      </ThemeProvider>
    </QueryClientProvider>
  );
/** The table and the cards for phones are both in the document; CSS shows one. */
const press = async (name: RegExp) =>
  userEvent.click((await screen.findAllByRole('button', { name }))[0]);
const dialog = () => screen.findByRole('dialog');
const tickBoth = async () => {
  await userEvent.click(await screen.findByRole('checkbox', { name: /patient’s name and MRN/ }));
  await userEvent.click(screen.getByRole('checkbox', { name: /on every pack/ }));
};
const stockOf = (id: string) => row('medications', id).current_stock;

beforeEach(() => {
  vi.clearAllMocks();
  auth.role = 'pharmacist';
  triggerWorkflow.mockResolvedValue({ told: 1 });
  start();
});

describe('a full supply', () => {
  it('takes 5 clicks, from the queue to dispensed, and no typing', async () => {
    show();
    await press(/^Review & Approve/); // 1
    await press(/^Approve & Release/); // 2, and the next dialog opens by itself
    expect(await screen.findByLabelText(/Quantity to give/)).toHaveValue('15');
    expect(screen.getByLabelText(/Batch on the pack/)).toHaveValue('B7');
    await tickBoth(); // 3, 4
    await press(/^Dispense$/); // 5

    expect(await screen.findByText('Dispensed for Asha Rao')).toBeVisible();
    expect(row('prescriptions', 'rx-1')).toMatchObject({ status: 'dispensed', version: 3 });
    expect(row('prescriptions', 'rx-1').notes).toMatch(/^Finish the course\n\[Pharmacist, /);
    expect(stockOf('novamox')).toBe(25);
    expect(refusedWrites()).toEqual([]);
  });

  it('opens the prescription that the dashboard links to', async () => {
    show('/pharmacy?prescription=rx-1');
    expect(await dialog()).toHaveTextContent('Pharmacist Clinical Verification');
  });

  it('says what is missing next to the field, and does not dispense', async () => {
    start({ status: 'verified' });
    show();
    await press(/^Dispense\s*for/);
    await userEvent.click(await screen.findByRole('button', { name: 'Dispense' }));
    expect(screen.getByRole('checkbox', { name: /patient’s name/ })).toHaveAccessibleDescription(
      'Check who the patient is'
    );
    expect(db.writes).toEqual([]);
  });
});

describe('stock', () => {
  it('blocks a medicine that is not found: it used to count as 999 in stock', async () => {
    start({ status: 'verified' }, [medicine('other', 'Azee', { generic_name: 'Azithromycin' })]);
    show();
    await press(/^Dispense\s*for/);
    await tickBoth();
    await press(/^Dispense$/);
    expect(await screen.findByText(/Choose the stock item, or tick/)).toBeVisible();
    expect(db.writes).toEqual([]);

    await userEvent.click(screen.getByRole('checkbox', { name: /Not from our stock/ }));
    await userEvent.type(screen.getByLabelText(/Supplied by/), 'City Pharmacy');
    await press(/^Dispense$/);
    expect(await screen.findByText('Dispensed for Asha Rao')).toBeVisible();
    expect(row('prescriptions', 'rx-1').notes).toContain('not from our stock: City Pharmacy');
  });

  it('gives a part with a reason, keeps the rest open and offers only the rest later', async () => {
    start({ status: 'verified' }, [medicine('novamox', 'Novamox', { current_stock: 10 })]);
    show();
    await press(/^Dispense\s*for/);
    expect(await screen.findByLabelText(/Quantity to give/)).toHaveValue('10');
    await tickBoth();
    await press(/^Dispense part$/);
    expect(await screen.findByText('Write why it is not given in full')).toBeVisible();
    await userEvent.type(screen.getByLabelText('Reason'), 'Rest tomorrow');
    await press(/^Dispense part$/);

    await waitFor(() => expect(row('prescriptions', 'rx-1').status).toBe('partially_dispensed'));
    row('medications', 'novamox').current_stock = 40;
    await press(/^Dispense remainder/);
    await waitFor(() => expect(screen.getByLabelText(/Quantity to give/)).toHaveValue('5'));
    expect(within(await dialog()).getByText('15 prescribed, 10 given before')).toBeVisible();
  });

  it('stays open and says what was not given when the stock could not be changed', async () => {
    start({ status: 'verified' });
    show();
    await press(/^Dispense\s*for/);
    await tickBoth();
    db.before = ({ table, operation }) =>
      table === 'medications' && operation === 'update' ? { message: 'offline' } : undefined;
    await press(/^Dispense$/);
    const failed = await screen.findByRole('dialog', { name: 'Not everything was dispensed' });
    expect(failed).toHaveTextContent('Not given. The prescription still has it to give.');
    expect(row('prescriptions', 'rx-1').status).toBe('verified');
  });
});

describe('a controlled or high-alert medicine', () => {
  it('needs a reason, a named witness with a role, a photo ID and a count', async () => {
    start(
      { status: 'verified' },
      [medicine('m', 'Morphine', { generic_name: 'Morphine', strength: '10 mg' })],
      [item({ medication_id: 'm', medication_name: 'Morphine', dosage: '10 mg' })]
    );
    show();
    await press(/^Dispense\s*for/);
    await tickBoth();
    await press(/^Dispense$/);
    for (const message of [
      'Write the name of the witness',
      'Choose the role of the witness',
      'Check the photo ID',
      'The witness has to count',
      'Write why this medicine is given',
    ])
      expect(await screen.findByText(message)).toBeVisible();
    expect(db.writes).toEqual([]);
  });
});

describe('asking the prescriber', () => {
  const novamoxOut = [
    medicine('novamox', 'Novamox', { current_stock: 0 }),
    medicine('mox', 'Mox', { batch_number: 'M1' }),
  ];

  it('proposes the same medicine under another name, and the doctor decides', async () => {
    start({ status: 'verified' }, novamoxOut);
    show();
    await press(/^Dispense\s*for/);
    await press(/^Ask prescriber\s*to change to Mox/);
    expect(screen.getByLabelText('Your question')).toHaveValue(
      'We do not have enough Novamox. May I give Mox 500 mg instead? It is the same medicine and strength.'
    );
    await press(/^Send question$/);
    expect(await screen.findByText('Dr. Vikram Shah was told in the app')).toBeVisible();
    expect(row('prescriptions', 'rx-1').status).toBe('pending_clarification');
  });

  it('allows it only after the doctor answered', async () => {
    const pick = async () => {
      await press(/^Dispense\s*for/);
      await userEvent.click(await screen.findByRole('combobox', { name: /From stock/ }));
      await userEvent.click(await screen.findByRole('option', { name: /Mox 500 mg.*M1/ }));
    };
    start({ status: 'verified' }, novamoxOut);
    const { unmount } = show();
    await pick();
    expect(screen.getByText(/another product than prescribed/)).toBeVisible();
    unmount();

    start({ status: 'verified', notes: '[Doctor, 28 Dec 2026 10:00] Yes, give Mox' }, novamoxOut);
    show();
    await pick();
    await userEvent.click(screen.getByRole('checkbox', { name: /prescriber agreed to Mox/ }));
    await tickBoth();
    await press(/^Dispense$/);
    expect(await screen.findByText('Dispensed for Asha Rao')).toBeVisible();
    expect(stockOf('mox')).toBe(25);
  });

  it('does not claim that the doctor was told when nobody was', async () => {
    triggerWorkflow.mockResolvedValue({ told: 0 });
    show();
    await press(/^Ask prescriber\s*for/);
    await userEvent.type(screen.getByLabelText('Your question'), 'Is this right?');
    await press(/^Send question$/);
    expect(await screen.findByText('Question saved, but nobody was told')).toBeVisible();
  });

  it('keeps the question on screen when it was not saved', async () => {
    db.before = ({ operation }) => (operation === 'update' ? { message: 'offline' } : undefined);
    show();
    await press(/^Ask prescriber\s*for/);
    await userEvent.type(screen.getByLabelText('Your question'), 'Is this right?');
    await press(/^Send question$/);
    expect(await screen.findByText(/was not saved. Try again/)).toBeVisible();
    expect(screen.getByLabelText('Your question')).toHaveValue('Is this right?');
  });
});

describe('what is work and what is not', () => {
  it.each(['dispensed', 'cancelled'])('shows a %s prescription read only', async (status) => {
    start({ status, dispensed_at: '2026-12-28T10:00:00Z' });
    show();
    expect(await screen.findByText('No prescriptions to check or dispense')).toBeVisible();
    await userEvent.click(screen.getByRole('radio', { name: /Finished/ }));
    await press(/^Details\s*for/);
    const details = await screen.findByRole('dialog', { name: 'Prescription details' });
    expect(within(details).queryByRole('button', { name: /^Dispense/ })).toBeNull();
    expect(within(details).getByText(/number given not recorded/)).toBeVisible();
  });

  it('gives an administrator no dispensing or approval', async () => {
    auth.role = 'admin';
    show();
    expect((await screen.findAllByRole('button', { name: /^Details/ })).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Approve|Dispense/ })).toBeNull();
  });

  it('never lists a prescription without medicines as work', async () => {
    start({ created_at: '2026-01-01T00:00:00Z' }, [], []);
    show();
    expect(await screen.findByText('No prescriptions to check or dispense')).toBeVisible();
    expect(screen.getByText('One prescription was saved without medicines')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Review/ })).toBeNull();
  });
});

describe('labels', () => {
  it('prints plain directions, quantity, batch and expiry', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    start({ status: 'verified' });
    show();
    await press(/^Dispense\s*for/);
    await screen.findByLabelText(/Quantity to give/);
    await press(/^Print labels$/);
    expect(print).toHaveBeenCalledTimes(1);
    const label = document.querySelector('[data-print-sheet] article')!;
    expect(label).toHaveTextContent(/City Hospital.*Asha Rao, MRN1.*Novamox/);
    expect(label).toHaveTextContent(/three times a day/i);
    expect(label).toHaveTextContent(/Quantity 15, .*batch B7, expires 31 Jan 2099/);
    window.dispatchEvent(new Event('afterprint'));
    await waitFor(() => expect(document.querySelector('[data-print-sheet]')).toBeNull());
  });
});
