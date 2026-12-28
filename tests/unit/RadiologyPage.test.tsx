/** The radiology screens from order to read-back, on a recorded database. */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { imagingOf } from '@/components/radiology/imaging';
import type { RadiologyOrder } from '@/hooks/useRadiologyOrders';
import RadiologyPage from '@/pages/radiology/RadiologyPage';
import { createMockAuthContext } from '@/test/mocks/auth';
import { render } from '@/test/test-utils';
import { schemaProblems } from '../support/schema';

const db = await vi.hoisted(async () =>
  (await import('@/test/frontdesk/recordingSupabase')).recordingSupabase()
);
const triggerWorkflow = vi.hoisted(() => vi.fn());
const role = vi.hoisted(() => ({
  current: 'lab_technician' as 'doctor' | 'lab_technician' | 'nurse',
}));
vi.mock('sonner', async (original) => ({
  ...(await original<typeof import('sonner')>()),
  toast: { success: vi.fn(), warning: vi.fn() },
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: db.client }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => createMockAuthContext({ primaryRole: role.current, roles: [role.current] }),
}));
vi.mock('@/hooks/useWorkflowOrchestrator', async (original) => ({
  ...(await original<typeof import('@/hooks/useWorkflowOrchestrator')>()),
  useWorkflowOrchestrator: () => ({ triggerWorkflow }),
}));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.scrollIntoView ??= () => undefined;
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
const study = (id: string, more: object = {}): RadiologyOrder =>
  ({
    id,
    hospital_id: 'test-hospital-id',
    patient_id: 'patient-1',
    ordered_by: DOCTOR.id,
    test_name: 'CT abdomen and pelvis, IV contrast',
    test_category: 'Radiology',
    status: 'pending',
    priority: 'normal',
    is_critical: false,
    result_notes: null,
    created_at: '2026-03-17T08:00:00Z',
    updated_at: '2026-03-17T08:00:00Z',
    completed_at: null,
    results: {
      imaging: {
        modality: 'ct',
        contrastProtocol: 'iv_contrast',
        clinicalIndication: 'Pain on the right',
      },
    },
    patient: {
      id: 'patient-1',
      first_name: 'Meena',
      last_name: 'Pillai',
      mrn: 'MRN-7',
      date_of_birth: '1994-05-02',
      gender: 'female',
      allergies: ['Iodine'],
    },
    ...more,
  }) as unknown as RadiologyOrder;

let stored: RadiologyOrder[];
let documents: object[];
const written = () => db.find('lab_orders', 'update').map(({ payload }) => payload!);
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getAllByRole('button', { name })[0]);
const answer = (question: RegExp, option: string | RegExp) =>
  fireEvent.click(
    within(screen.getByRole('radiogroup', { name: question })).getByRole('radio', { name: option })
  );

beforeEach(() => {
  db.reset();
  role.current = 'lab_technician';
  stored = [study('study-1')];
  documents = [];
  triggerWorkflow.mockReset().mockResolvedValue({ told: 0 });
  db.respond(({ table, operation, payload, filters }) => {
    if (table === 'profiles') return { data: [DOCTOR] };
    if (table === 'documents') return { data: documents };
    if (table !== 'lab_orders') return undefined;
    const id = filters.find(([method, column]) => method === 'eq' && column === 'id')?.[2];
    if (!id) return { data: stored };
    if (operation === 'update')
      stored = stored.map((order) =>
        order.id === id ? ({ ...order, ...payload } as RadiologyOrder) : order
      );
    return { data: stored.find((order) => order.id === id) };
  });
});

describe('safety check', () => {
  it('starts blank, shows the real patient and waits for every answer', async () => {
    render(<RadiologyPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: /^Safety check/ }))[0]);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Meena Pillai');
    expect(dialog).toHaveTextContent(/\d+ y, female/);
    expect(dialog).toHaveTextContent('Allergies: Iodine');
    expect(screen.getByLabelText(/Latest eGFR/)).toHaveValue('');
    expect(screen.queryAllByRole('radio', { checked: true })).toEqual([]);

    const start = screen.getByRole('button', { name: 'Save and start scan' });
    expect(start).toBeDisabled();
    expect(start).toHaveAccessibleDescription('Still to answer: name and MRN, pregnancy, eGFR.');

    fireEvent.click(screen.getByLabelText(/I checked the name and MRN/));
    answer(/pregnant/, /test negative/);
    fireEvent.change(screen.getByLabelText(/Latest eGFR/), { target: { value: '88' } });
    fireEvent.click(start);
    await waitFor(() => expect(written()).toHaveLength(1));
    expect(schemaProblems('lab_orders', written()[0], 'update')).toEqual([]);
    expect(imagingOf(written()[0] as never).preScanSafety).toMatchObject({
      patientGender: 'female',
      pregnancyScreenResult: 'negative',
      egfrValue: 88,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('carries no answer over to the next patient', async () => {
    stored = [study('study-1'), study('study-2', { created_at: '2026-03-17T09:00:00Z' })];
    render(<RadiologyPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: /^Safety check/ }))[0]);
    fireEvent.change(await screen.findByLabelText(/Latest eGFR/), { target: { value: '88' } });
    fireEvent.click(screen.getByLabelText(/I checked the name and MRN/));
    press('Cancel');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getAllByRole('button', { name: /^Safety check/ })[1]);
    expect(await screen.findByLabelText(/Latest eGFR/)).toHaveValue('');
    expect(screen.getByLabelText(/I checked the name and MRN/)).not.toBeChecked();
  });

  it('keeps the answers on the screen when they were not saved', async () => {
    render(<RadiologyPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: /^Safety check/ }))[0]);
    fireEvent.click(await screen.findByLabelText(/I checked the name and MRN/));
    answer(/pregnant/, /test negative/);
    fireEvent.change(screen.getByLabelText(/Latest eGFR/), { target: { value: '88' } });
    db.respond(() => ({ error: { message: 'offline' } }));
    press('Save and start scan');
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved.');
    expect(screen.getByLabelText(/Latest eGFR/)).toHaveValue('88');
  });
});

describe('images', () => {
  it('offers none when there are none, and shows no invented scan', async () => {
    render(<RadiologyPage />);
    await screen.findAllByText('Meena Pillai');
    expect(screen.queryByRole('button', { name: /^Images/ })).not.toBeInTheDocument();
    expect(document.querySelector('canvas')).toBeNull();
  });

  it('opens the link to the study and lists the uploaded files', async () => {
    stored = [
      study('study-1', {
        status: 'in_progress',
        results: { imaging: { modality: 'ct', studyLink: 'https://pacs.example.in/study/7' } },
      }),
    ];
    documents = [
      {
        id: 'file-1',
        patient_id: 'patient-1',
        title: 'CT film, side view',
        created_at: '2026-03-17T10:00:00Z',
      },
    ];
    render(<RadiologyPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: /^Images/ }))[0]);
    expect(await screen.findByRole('link', { name: /Open this scan/ })).toHaveAttribute(
      'href',
      'https://pacs.example.in/study/7'
    );
    expect(screen.getByRole('button', { name: /CT film, side view/ })).toHaveTextContent(
      'Uploaded 17 Mar 2026'
    );
  });
});

describe('report and read-back', () => {
  it('goes from a critical report straight to the read-back, with the doctor to phone', async () => {
    stored = [study('study-1', { status: 'in_progress' })];
    render(<RadiologyPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: /^Write report/ }))[0]);
    fireEvent.change(await screen.findByLabelText('Findings *'), { target: { value: 'Free air' } });
    fireEvent.change(screen.getByLabelText('Impression *'), { target: { value: 'Perforation' } });
    fireEvent.click(screen.getByLabelText(/Critical finding/));
    press('Sign report');
    expect(await screen.findByText('Choose the critical finding.')).toBeInTheDocument();
    expect(written()).toEqual([]);

    answer(/Which finding/, /Pneumoperitoneum/);
    press('Sign report');
    expect(await screen.findByText('Record the read-back')).toBeInTheDocument();
    // `told` was 0, so the screen must not say that the doctor knows.
    expect(toast.warning).toHaveBeenCalledWith(
      'Report signed.',
      expect.objectContaining({
        description: 'No doctor was messaged. Phone the ordering doctor now.',
      })
    );
    expect(schemaProblems('lab_orders', written()[0], 'update')).toEqual([]);

    const save = screen.getByRole('button', { name: 'Save read-back' });
    expect(save).toBeDisabled();
    await screen.findByRole('radiogroup', { name: /Who read it back/ });
    answer(/Who read it back/, /Dr Asha Rao, ordered this test.*98400 12345/);
    answer(/How did you reach them/, 'By phone');
    fireEvent.click(screen.getByLabelText(/They said the patient/));
    fireEvent.click(save);
    await waitFor(() => expect(written()).toHaveLength(2));
    expect(schemaProblems('lab_orders', written()[1], 'update')).toEqual([]);
    expect(written()[1].results).toMatchObject({
      report: { findings: 'Free air' },
      acknowledgment: { clinicianName: 'Dr Asha Rao', communicationChannel: 'Phone' },
    });
  });
});

describe('who may do what', () => {
  it('lets only a doctor order', async () => {
    const { unmount } = render(<RadiologyPage />);
    await screen.findAllByText('Meena Pillai');
    expect(screen.queryByRole('button', { name: 'Order a scan' })).not.toBeInTheDocument();
    unmount();
    role.current = 'doctor';
    render(<RadiologyPage />);
    press('Order a scan');
    expect(await screen.findByRole('button', { name: 'Order scan' })).toHaveAccessibleDescription(
      'Still to fill in: patient, type of scan, reason.'
    );
  });

  it('shows a nurse the list without the steps of radiology', async () => {
    role.current = 'nurse';
    render(<RadiologyPage />);
    await screen.findAllByText('Meena Pillai');
    expect(screen.queryByRole('button', { name: /^Safety check/ })).not.toBeInTheDocument();
  });

  it('says that the list did not load', async () => {
    db.respond(() => ({ error: { message: 'offline' } }));
    render(<RadiologyPage />);
    expect(await screen.findByText(/Could not load scans/)).toBeInTheDocument();
    expect(screen.queryByText('No scans ordered')).not.toBeInTheDocument();
  });
});
