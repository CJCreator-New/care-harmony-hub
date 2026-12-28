/** The laboratory page from the row to the database. Every write is checked against the live columns. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { labResults, needsReadBack } from '@/components/lab/labOrder';
import type { LabOrderWithPatient } from '@/hooks/useLabOrders';
import LaboratoryPage from '@/pages/laboratory/LaboratoryPage';
import { createMockAuthContext } from '@/test/mocks/auth';
import { render } from '@/test/test-utils';
import { schemaProblems } from '../support/schema';

const db = await vi.hoisted(async () =>
  (await import('@/test/frontdesk/recordingSupabase')).recordingSupabase()
);
const triggerWorkflow = vi.hoisted(() => vi.fn());
/** The `critical-lab-check` function on the server. */
const invoke = vi.hoisted(() => vi.fn());
const role = vi.hoisted(() => ({ current: 'lab_technician' }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { ...db.client, functions: { invoke } },
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () =>
    createMockAuthContext({
      primaryRole: role.current as 'doctor',
      roles: [role.current as 'doctor'],
    }),
}));
vi.mock('@/hooks/useWorkflowOrchestrator', async (original) => ({
  ...(await original<typeof import('@/hooks/useWorkflowOrchestrator')>()),
  useWorkflowOrchestrator: () => ({ triggerWorkflow }),
}));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

// jsdom has no layout, and a radio button in a form asks for its size.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const DOCTOR = {
  id: 'doctor-profile',
  user_id: 'doctor-user',
  first_name: 'Asha',
  last_name: 'Rao',
  phone: '+91 98400 12345',
};
const PATIENT = {
  id: 'patient-1',
  first_name: 'Ravi',
  last_name: 'Kumar',
  mrn: 'MRN-1',
  date_of_birth: '1980-01-01',
  gender: 'male',
};
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const order = (id: string, more: object = {}) =>
  ({
    id,
    hospital_id: 'test-hospital-id',
    patient_id: PATIENT.id,
    ordered_by: DOCTOR.id,
    test_name: 'Potassium',
    test_category: null,
    status: 'pending',
    priority: 'normal',
    is_critical: false,
    critical_notified_at: null,
    result_notes: null,
    collection_notes: null,
    specimen_type: null,
    normal_range: null,
    created_at: minutesAgo(60),
    updated_at: minutesAgo(60),
    collected_at: null,
    completed_at: null,
    results: null,
    patient: PATIENT,
    ...more,
  }) as unknown as LabOrderWithPatient;

const success = vi.spyOn(toast, 'success');
const warning = vi.spyOn(toast, 'warning');

/** `lab_orders` as the database holds it. */
let stored: LabOrderWithPatient[];
let refuses = false;
const updates = () => db.find('lab_orders', 'update').map(({ payload }) => payload!);
/** The desktop row. The cards for phones are in the page as well. */
const row = async (test: string) =>
  (await screen.findByRole('cell', { name: new RegExp(`^${test}`) })).closest('tr')!;
const press = async (within_: HTMLElement, name: RegExp | string) =>
  userEvent.click(within(within_).getByRole('button', { name }));
const dialog = () => screen.findByRole('dialog');

beforeEach(() => {
  window.history.replaceState(null, '', '/laboratory');
  role.current = 'lab_technician';
  refuses = false;
  success.mockClear();
  warning.mockClear();
  db.reset();
  triggerWorkflow.mockReset().mockResolvedValue({ told: 1 });
  invoke.mockReset().mockResolvedValue({ data: { success: true, critical: false }, error: null });
  db.respond(({ table, operation, payload, filters }) => {
    if (table === 'profiles') return { data: [DOCTOR] };
    if (table === 'patients') return { data: [PATIENT] };
    if (table !== 'lab_orders') return undefined;
    const wanted = (column: string) =>
      filters.find(
        ([method, name]) => (method === 'eq' || method === 'in') && name === column
      )?.[2];
    const id = wanted('id');
    if (operation === 'insert') {
      return refuses
        ? { error: { code: '42501', message: 'row-level security' } }
        : { data: { id: 'new-order', ...[payload].flat()[0] } };
    }
    if (operation === 'update') {
      if (refuses) return { data: null };
      stored = stored.map((row) =>
        row.id === id ? ({ ...row, ...payload } as LabOrderWithPatient) : row
      );
    }
    if (id) return { data: stored.find((row) => row.id === id) ?? null };
    const statuses = wanted('status') as string[] | undefined;
    const rows = stored.filter(
      (row) =>
        (!statuses || statuses.includes(row.status)) &&
        (wanted('is_critical') === undefined || row.is_critical)
    );
    return { data: rows, count: rows.length };
  });
});

describe('collecting a sample', () => {
  it('takes the tube from the test, presets no place, and the row moves on by itself', async () => {
    stored = [order('order-1', { test_name: 'Arterial blood gas' })];
    render(<LaboratoryPage />);
    await press(await row('Arterial blood gas'), /Collect sample/);
    const form = within(await dialog());

    expect(form.getByRole('combobox', { name: /Tube/ })).toHaveTextContent(/^Blood gas syringe/);
    expect(form.getByRole('combobox', { name: /Sample/ })).toHaveTextContent('Arterial blood');
    expect(form.getByLabelText(/Where it was taken/)).toHaveValue('');
    expect(form.getByRole('button', { name: 'Save sample' })).toBeDisabled();
    expect(form.getByText(/Still to answer: the check of the patient/)).toBeInTheDocument();

    await userEvent.type(form.getByLabelText('Barcode on the tube'), 'TUBE-77');
    await userEvent.click(form.getByRole('checkbox', { name: /compared the name and MRN/ }));
    await userEvent.click(form.getByRole('button', { name: 'Save sample' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const [payload] = updates();
    expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(payload).toMatchObject({ status: 'sample_collected', specimen_type: 'Arterial blood' });
    expect(labResults(payload as never).accession).toMatchObject({
      barcode: 'TUBE-77',
      containerType: 'Blood gas syringe (heparinised)',
      collectionSite: null,
    });
    await waitFor(async () =>
      expect(
        within(await row('Arterial blood gas')).getByRole('button', { name: /Enter result/ })
      ).toHaveFocus()
    );
  });

  it('leaves the tube open for a test it does not know', async () => {
    stored = [order('order-1', { test_name: 'Leptospira IgM' })];
    render(<LaboratoryPage />);
    await press(await row('Leptospira'), /Collect sample/);
    const form = within(await dialog());
    expect(form.getByText(/does not know the tube/)).toBeInTheDocument();
    expect(form.getByText(/Still to answer: the sample, the tube/)).toBeInTheDocument();
  });

  it('keeps the form and says so when the database changes no row', async () => {
    stored = [order('order-1')];
    refuses = true;
    render(<LaboratoryPage />);
    await press(await row('Potassium'), /Collect sample/);
    const form = within(await dialog());
    await userEvent.type(form.getByLabelText('Barcode on the tube'), 'TUBE-77');
    await userEvent.click(form.getByRole('checkbox', { name: /compared the name and MRN/ }));
    await userEvent.click(form.getByRole('button', { name: 'Save sample' }));
    expect(await form.findByText(/^Not saved/)).toBeInTheDocument();
    expect(form.getByLabelText('Barcode on the tube')).toHaveValue('TUBE-77');
  });
});

describe('rejecting a sample', () => {
  it('asks for a new sample in one step, with the reason on the row', async () => {
    stored = [order('order-1', { status: 'sample_collected' })];
    triggerWorkflow.mockResolvedValue({ told: 2 });
    render(<LaboratoryPage />);
    await press(await row('Potassium'), /Reject sample/);
    const form = within(await dialog());
    // Nothing is chosen for the person.
    for (const choice of form.getAllByRole('radio')) expect(choice).not.toBeChecked();
    await userEvent.click(form.getByRole('radio', { name: 'Haemolysed' }));
    await userEvent.click(form.getByRole('radio', { name: 'Yes, urgent' }));
    await userEvent.click(form.getByRole('button', { name: 'Reject sample' }));

    await waitFor(() =>
      expect(success).toHaveBeenCalledWith(expect.stringContaining('back under “To collect”'), {
        description: 'A notice went to the ordering doctor and 2 nurses.',
      })
    );
    const [payload] = updates();
    expect(updates()).toHaveLength(1);
    expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(payload).toMatchObject({ status: 'pending', priority: 'urgent' });
    const [notice] = db.find('notifications', 'insert');
    expect(schemaProblems('notifications', notice.payload!)).toEqual([]);
    expect(notice.payload!.recipient_id).toBe(DOCTOR.user_id);
    const again = within(await row('Potassium'));
    expect(await again.findByText('Sample rejected: Haemolysed.')).toBeInTheDocument();
    expect(again.getByRole('button', { name: /Collect sample/ })).toBeInTheDocument();
  });

  it('names whom to phone when a notice did not arrive', async () => {
    stored = [order('order-1', { status: 'in_progress' })];
    triggerWorkflow.mockResolvedValue({ told: 0 });
    render(<LaboratoryPage />);
    await press(await row('Potassium'), /Reject sample/);
    const form = within(await dialog());
    await userEvent.click(form.getByRole('radio', { name: 'Clotted' }));
    await userEvent.click(form.getByRole('radio', { name: 'Yes, with the same priority' }));
    await userEvent.click(form.getByRole('button', { name: 'Reject sample' }));
    await waitFor(() =>
      expect(warning).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          description:
            'A notice went to the ordering doctor. No notice reached the ward: phone them.',
        })
      )
    );
    expect(updates()[0].priority).toBe('normal');
  });
});

describe('entering results', () => {
  const waiting = { status: 'sample_collected' };

  it('goes to the next most urgent sample of the whole list with "Save and next"', async () => {
    stored = [
      order('routine', { ...waiting, test_name: 'Sodium', created_at: minutesAgo(500) }),
      order('urgent', { ...waiting, test_name: 'Creatinine', priority: 'urgent' }),
      order('first', { ...waiting, test_name: 'Potassium', priority: 'emergency' }),
    ];
    render(<LaboratoryPage />);
    await row('Potassium');
    const names = screen
      .getAllByRole('row')
      .slice(1)
      .map((line) => within(line).getAllByRole('cell')[2].textContent);
    expect(names).toEqual(['Potassium', 'Creatinine', 'Sodium']);

    await press(await row('Potassium'), /Enter result/);
    await userEvent.type(within(await dialog()).getByLabelText('Potassium (K+)'), '4.2');
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Save and next' }));

    await waitFor(async () => {
      const next = within(await dialog());
      expect(next.getByText('Creatinine')).toBeInTheDocument();
      expect(next.getByLabelText('Potassium (K+)')).toHaveValue(null);
    });
    const [payload] = updates();
    expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(payload).toMatchObject({
      status: 'completed',
      is_critical: false,
      result_notes: 'Potassium (K+): 4.2 mmol/L (normal 3.5 to 5.1 mmol/L)',
    });
  });

  it('does not show the doctor’s note as a result', async () => {
    stored = [order('order-1', { ...waiting, result_notes: 'On spironolactone' })];
    render(<LaboratoryPage />);
    await press(await row('Potassium'), /Enter result/);
    const form = within(await dialog());
    expect(form.getByText('Doctor’s note: On spironolactone')).toBeInTheDocument();
    expect(form.getByLabelText('Remarks (optional)')).toHaveValue('');
  });

  it('asks whether a result is critical when it cannot check it', async () => {
    stored = [order('order-1', { ...waiting, test_name: 'Blood culture' })];
    render(<LaboratoryPage />);
    await press(await row('Blood culture'), /Enter result/);
    const form = within(await dialog());
    await userEvent.type(form.getByLabelText('Result *'), 'No growth after 48 hours');
    const save = form.getByRole('button', { name: 'Save result' });
    expect(save).toBeDisabled();
    await userEvent.click(form.getByRole('radio', { name: 'No' }));
    expect(save).toBeEnabled();
  });

  it('judges a newborn by the limits for newborns', async () => {
    stored = [
      order('order-1', { ...waiting, patient: { ...PATIENT, date_of_birth: minutesAgo(2880) } }),
    ];
    render(<LaboratoryPage />);
    await press(await row('Potassium'), /Enter result/);
    const form = within(await dialog());
    expect(form.getByText('Normal 3 to 6 mmol/L')).toBeInTheDocument();
    await userEvent.type(form.getByLabelText('Potassium (K+)'), '6.3');
    expect(form.getByText('High')).toBeInTheDocument();
    expect(form.queryByText(/^Critical:/)).not.toBeInTheDocument();
  });

  it('warns when the check on the server did not run', async () => {
    stored = [order('order-1', waiting)];
    invoke.mockResolvedValue({ data: null, error: new Error('no answer') });
    render(<LaboratoryPage />);
    await press(await row('Potassium'), /Enter result/);
    await userEvent.type(within(await dialog()).getByLabelText('Potassium (K+)'), '4.2');
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Save result' }));
    await waitFor(() =>
      expect(warning).toHaveBeenCalledWith(
        'Result saved. The second check for critical values did not run.',
        expect.anything()
      )
    );
  });
});

describe('a critical result', () => {
  it('leads from the value to the read-back by the ordering doctor', async () => {
    stored = [order('order-1', { status: 'sample_collected' })];
    invoke.mockResolvedValue({ data: null, error: new Error('no answer') });
    render(<LaboratoryPage />);
    await press(await row('Potassium'), /Enter result/);
    let form = within(await dialog());
    await userEvent.type(form.getByLabelText('Potassium (K+)'), '6.8');
    const save = form.getByRole('button', { name: 'Save and record read-back' });
    expect(save).toBeDisabled();
    await userEvent.click(form.getByRole('checkbox', { name: /I repeated the test/ }));
    await userEvent.click(save);

    await screen.findByRole('dialog', { name: 'Record the read-back' });
    form = within(await dialog());
    // No server, no automatic messages: the page may not say that anybody was told.
    expect(await form.findByText(/not telling anybody about this result/)).toBeInTheDocument();
    expect(form.getByText('0 min since the result')).toBeInTheDocument();
    await userEvent.click(await form.findByRole('radio', { name: /Dr Asha Rao/ }));
    await userEvent.click(form.getByRole('radio', { name: 'By phone' }));
    await userEvent.click(form.getByRole('checkbox', { name: /said the patient/ }));
    await userEvent.click(form.getByRole('button', { name: 'Save read-back' }));

    await waitFor(() => expect(needsReadBack(stored[0])).toBe(false));
    for (const payload of updates())
      expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(labResults(stored[0]).acknowledgment).toMatchObject({
      clinicianName: 'Dr Asha Rao',
      verbalReadBackConfirmed: true,
    });
  });

  it('stays in the list whatever is filtered, until it is read back', async () => {
    stored = [
      order('critical', { status: 'completed', is_critical: true, completed_at: minutesAgo(41) }),
      order('open', { test_name: 'Sodium' }),
    ];
    render(<LaboratoryPage />);
    await userEvent.click(await screen.findByRole('radio', { name: 'To collect' }));
    const critical = within(await row('Potassium'));
    expect(critical.getByText('41 min since the result, target 30 min')).toBeInTheDocument();
    expect(critical.getByRole('button', { name: /Record read-back/ })).toBeInTheDocument();
  });
});

describe('who sees what', () => {
  it('lets only a doctor order a test, because the database refuses everybody else', async () => {
    stored = [];
    const { unmount } = render(<LaboratoryPage />);
    await screen.findByText('No lab orders');
    expect(screen.queryByRole('button', { name: 'New lab order' })).not.toBeInTheDocument();
    unmount();
    role.current = 'doctor';
    render(<LaboratoryPage />);
    expect(await screen.findByRole('button', { name: 'New lab order' })).toBeInTheDocument();
  });

  it.each(['doctor', 'nurse', 'admin'])(
    'shows a %s the orders without the steps',
    async (viewer) => {
      role.current = viewer;
      stored = [order('order-1')];
      render(<LaboratoryPage />);
      const line = within(await row('Potassium'));
      expect(line.getAllByRole('button')).toHaveLength(1);
      expect(line.getByRole('button', { name: /View order/ })).toBeInTheDocument();
    }
  );

  it('finds orders by the name of the patient', async () => {
    stored = [order('order-1')];
    render(<LaboratoryPage />);
    await row('Potassium');
    await userEvent.type(
      screen.getByRole('searchbox', { name: /by patient, MRN or test/ }),
      'Ravi Kumar'
    );
    await waitFor(() =>
      expect(db.find('patients', 'select').at(-1)?.filters).toContainEqual([
        'or',
        'first_name.ilike.%Ravi%,last_name.ilike.%Ravi%,mrn.ilike.%Ravi%',
      ])
    );
  });

  it('opens the one order that global search links to', async () => {
    window.history.replaceState(null, '', '/laboratory?id=order-2');
    stored = [order('order-1'), order('order-2', { test_name: 'Sodium' })];
    render(<LaboratoryPage />);
    await row('Sodium');
    expect(screen.queryByRole('cell', { name: /^Potassium/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show all orders' }));
    expect(await row('Potassium')).toBeInTheDocument();
  });

  it('opens the read-back at once from the bar for critical results', async () => {
    window.history.replaceState(null, '', '/laboratory?id=order-1&step=read-back');
    stored = [
      order('order-1', { status: 'completed', is_critical: true, completed_at: minutesAgo(8) }),
    ];
    render(<LaboratoryPage />);
    expect(await screen.findByRole('dialog', { name: 'Record the read-back' })).toBeInTheDocument();
  });

  it('sends a link to a scan on to radiology', async () => {
    window.history.replaceState(null, '', '/laboratory?id=order-1');
    stored = [order('order-1', { test_name: 'CT head', test_category: 'Radiology' })];
    render(<LaboratoryPage />);
    expect(await screen.findByRole('link', { name: 'Open radiology' })).toHaveAttribute(
      'href',
      '/radiology'
    );
    expect(screen.queryByRole('button', { name: /Collect sample/ })).not.toBeInTheDocument();
  });

  describe('a doctor who orders a test', () => {
    const openForm = async () => {
      role.current = 'doctor';
      render(<LaboratoryPage />);
      await userEvent.click(await screen.findByRole('button', { name: 'New lab order' }));
      const form = within(await dialog());
      await userEvent.type(form.getByRole('searchbox'), 'Ravi');
      await userEvent.click(await form.findByRole('button', { name: /Ravi Kumar/ }));
      return form;
    };

    it('sends the patient, the test and the note, on real columns', async () => {
      const form = await openForm();
      const send = form.getByRole('button', { name: 'Send order' });
      expect(send).toBeDisabled();
      await userEvent.type(form.getByRole('textbox', { name: 'Test *' }), 'Serum potassium');
      await userEvent.click(form.getByRole('radio', { name: 'Urgent' }));
      await userEvent.type(form.getByRole('textbox', { name: /Note/ }), 'On spironolactone');
      await userEvent.click(send);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      const [written] = [db.find('lab_orders', 'insert')[0].payload].flat();
      expect(schemaProblems('lab_orders', written!, 'insert')).toEqual([]);
      expect(written).toMatchObject({
        patient_id: PATIENT.id,
        test_name: 'Serum potassium',
        priority: 'urgent',
        status: 'pending',
        result_notes: 'On spironolactone',
      });
      expect(triggerWorkflow).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'lab.order_created', priority: 'urgent' })
      );
    });

    it('keeps the form and says so when the order was not saved', async () => {
      refuses = true;
      const form = await openForm();
      await userEvent.type(form.getByRole('textbox', { name: 'Test *' }), 'Serum potassium');
      await userEvent.click(form.getByRole('button', { name: 'Send order' }));
      expect(await form.findByText(/^Not saved\./)).toBeInTheDocument();
      expect(form.getByRole('textbox', { name: 'Test *' })).toHaveValue('Serum potassium');
      expect(triggerWorkflow).not.toHaveBeenCalled();
    });

    it('sends a scan to the page that asks about contrast', async () => {
      const form = await openForm();
      await userEvent.type(form.getByRole('textbox', { name: 'Test *' }), 'CT head');
      expect(form.getByRole('link', { name: 'Radiology' })).toHaveAttribute('href', '/radiology');
      expect(form.getByRole('button', { name: 'Send order' })).toBeDisabled();
    });
  });

  it('says that the list did not load instead of showing none', async () => {
    db.respond(({ table }) =>
      table === 'lab_orders' ? { error: { message: 'down' } } : undefined
    );
    render(<LaboratoryPage />);
    expect(await screen.findByText('Could not load lab orders.')).toBeInTheDocument();
    expect(screen.queryByText('No lab orders')).not.toBeInTheDocument();
  });
});
