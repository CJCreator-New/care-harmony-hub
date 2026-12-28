import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@/test/test-utils';
import {
  usePatientAppointments,
  usePatientLabResults,
  usePatientPrescriptions,
} from '@/lib/hooks/patients';
import { usePatientAppointmentRequests } from '@/lib/hooks/appointments';
import { NO_PATIENT_RECORD, SIGN_IN_ENDED } from '@/lib/hooks/patients/portalAccess';
import { PatientDashboard } from '@/components/dashboard/PatientDashboard';

const logout = vi.fn(async () => undefined);
const navigate = vi.fn();
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ profile: { first_name: 'Ana' }, logout }),
}));
vi.mock('@/lib/hooks/patients', () => ({
  usePatientProfile: vi.fn(() => ({ profile: null })),
  usePatientAppointments: vi.fn(),
  usePatientPrescriptions: vi.fn(),
  usePatientLabResults: vi.fn(),
}));
vi.mock('@/lib/hooks/appointments', () => ({
  usePatientAppointmentRequests: vi.fn(),
  useCreateAppointmentRequest: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
const unread = vi.hoisted(() => ({ data: 0 as number | undefined, isError: false }));
vi.mock('@/hooks/useSecureMessaging', () => ({ useUnreadMessagesCount: () => unread }));

type Source = { rows?: unknown[]; loading?: boolean; error?: string | null };
const refetch = {
  visits: vi.fn(),
  requests: vi.fn(),
  medicines: vi.fn(),
  labs: vi.fn(),
};

function setSources({
  visits = {},
  requests = {},
  medicines = {},
  labs = {},
}: Partial<Record<'visits' | 'requests' | 'medicines' | 'labs', Source>> = {}) {
  const state = ({ loading = false, error = null }: Source) => ({ loading, error });
  vi.mocked(usePatientAppointments).mockReturnValue({
    appointments: visits.rows ?? [],
    ...state(visits),
    refetch: refetch.visits,
  } as unknown as ReturnType<typeof usePatientAppointments>);
  vi.mocked(usePatientAppointmentRequests).mockReturnValue({
    appointmentRequests: requests.rows,
    isLoading: requests.loading ?? false,
    error: requests.error ? new Error(requests.error) : null,
    refetch: refetch.requests,
  } as unknown as ReturnType<typeof usePatientAppointmentRequests>);
  vi.mocked(usePatientPrescriptions).mockReturnValue({
    prescriptions: medicines.rows ?? [],
    ...state(medicines),
    refetch: refetch.medicines,
  } as unknown as ReturnType<typeof usePatientPrescriptions>);
  vi.mocked(usePatientLabResults).mockReturnValue({
    labResults: labs.rows ?? [],
    ...state(labs),
    refetch: refetch.labs,
  } as unknown as ReturnType<typeof usePatientLabResults>);
}

const section = (name: string) =>
  within(screen.getByRole('heading', { name }).closest('section') as HTMLElement);

describe('PatientDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(unread, { data: 0, isError: false });
  });

  it('shows how to take a medicine once the pharmacy has given it, in plain words', () => {
    const today = new Date().toISOString();
    setSources({
      medicines: {
        rows: [
          {
            id: 'rx-1',
            status: 'dispensed',
            created_at: today,
            dispensed_at: today,
            items: [
              {
                id: 'item-1',
                medication_name: 'Amoxicillin 500 mg',
                dosage: '1 tab',
                frequency: 'TDS',
                duration: '5 days',
                instructions: 'PC',
              },
            ],
          },
        ],
      },
    });
    render(<PatientDashboard />);

    const take = section('What to take');
    expect(take.getByText('Amoxicillin 500 mg')).toBeInTheDocument();
    expect(
      take.getByText('1 tablet, three times a day, after food, for 5 days')
    ).toBeInTheDocument();
    expect(take.queryByText(/TDS/)).not.toBeInTheDocument();
  });

  it('says that a requested visit is not booked until the front desk confirms it', () => {
    setSources({
      requests: {
        rows: [
          { id: 'r1', status: 'pending', preferred_date: '2999-01-04', preferred_time: '10:00:00' },
        ],
      },
    });
    render(<PatientDashboard />);

    const next = section('Next visit');
    expect(next.getByText(/You asked for .*4 Jan 2999, 10:00/)).toBeInTheDocument();
    expect(next.getByText(/not booked yet/)).toBeInTheDocument();
    expect(next.queryByText(/No visit is booked/)).not.toBeInTheDocument();
  });

  it('names each list that failed, and never shows it as empty', () => {
    setSources({
      visits: { error: 'network' },
      medicines: { error: 'network' },
      labs: { error: 'network' },
    });
    render(<PatientDashboard />);

    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      'Could not load your visits.Retry',
      'Could not load your medicines.Retry',
      'Could not load your lab results.Retry',
    ]);
    expect(screen.queryByText(/No visit is booked|No medicines|No results/)).toBeNull();

    fireEvent.click(section('What to take').getByRole('button', { name: 'Retry' }));
    expect(refetch.medicines).toHaveBeenCalledTimes(1);
    expect(refetch.visits).not.toHaveBeenCalled();
  });

  it('does not show a list as empty while it is loading', () => {
    setSources({ medicines: { loading: true } });
    render(<PatientDashboard />);
    expect(section('What to take').getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText(/No medicines/)).toBeNull();
  });

  it('tells a sign-in without a record what the front desk can really do', async () => {
    const error = NO_PATIENT_RECORD;
    setSources({ visits: { error }, medicines: { error }, labs: { error } });
    render(<PatientDashboard />);

    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent('not linked to a patient record');
    expect(notice).toHaveTextContent('put your email address on your record');
    expect(notice).not.toHaveTextContent('can link it');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    // The numbers to call do not depend on the record.
    expect(screen.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112');

    fireEvent.click(screen.getByRole('button', { name: 'Sign out and register again' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/patient-register'));
    expect(logout).toHaveBeenCalled();
  });

  it('sends an ended sign-in to the sign-in page, not to the front desk', async () => {
    const error = SIGN_IN_ENDED;
    setSources({ visits: { error }, medicines: { error }, labs: { error } });
    render(<PatientDashboard />);

    expect(screen.getByRole('status')).toHaveTextContent('Your sign-in has ended');
    expect(screen.queryByText(/not linked/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/patient-login'));
    expect(logout).toHaveBeenCalled();
  });

  it('counts new messages, and says when it could not', () => {
    setSources();
    unread.data = 2;
    const { unmount } = render(<PatientDashboard />);
    expect(screen.getByText('2 new messages for you.')).toBeInTheDocument();
    unmount();

    Object.assign(unread, { data: undefined, isError: true });
    render(<PatientDashboard />);
    expect(screen.getByText('We could not check for new messages.')).toBeInTheDocument();
  });

  it('has one main button, and it opens the request on this page', () => {
    setSources();
    render(<PatientDashboard />);
    fireEvent.click(screen.getByRole('button', { name: 'Request a visit' }));
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Your visit is booked only when the front desk confirms it'
    );
  });
});
