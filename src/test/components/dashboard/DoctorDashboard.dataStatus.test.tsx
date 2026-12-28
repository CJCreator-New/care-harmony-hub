import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { render } from '@/test/test-utils';
import { useDoctorStats } from '@/hooks/useDoctorStats';
import { useActiveQueue } from '@/hooks/useQueue';
import { useMyResults } from '@/components/consultations/labResults';
import { usePharmacistQuestions } from '@/components/prescriptions/pharmacistQuestions';
import { DoctorDashboard } from '@/components/dashboard/DoctorDashboard';

const start = vi.hoisted(() => vi.fn(async () => ({ id: 'visit-1' })));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ profile: { id: 'doctor-1', first_name: 'Asha' }, hospital: { id: 'h1' } }),
}));
vi.mock('@/hooks/useSecureMessaging', () => ({ useUnreadMessagesCount: () => ({ data: 0 }) }));
vi.mock('@/hooks/useDoctorStats', () => ({ useDoctorStats: vi.fn() }));
vi.mock('@/hooks/useConsultations', () => ({
  useGetOrCreateConsultation: () => ({ mutateAsync: start, isPending: false }),
}));
vi.mock('@/hooks/useQueue', async (original) => ({
  ...(await original<object>()),
  useActiveQueue: vi.fn(),
}));
vi.mock('@/components/consultations/labResults', async (original) => ({
  ...(await original<object>()),
  useMyResults: vi.fn(),
  useMarkReviewed: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/components/prescriptions/pharmacistQuestions', () => ({
  usePharmacistQuestions: vi.fn(),
}));
// Panels with their own data and their own tests.
vi.mock('@/components/dashboard/PatientQueue', () => ({ PatientQueue: () => null }));
vi.mock('@/components/dashboard/UpcomingAppointments', () => ({
  UpcomingAppointments: () => null,
}));
vi.mock('@/components/consultations/MyTasks', () => ({ MyTasks: () => null }));
vi.mock('@/components/consultations/StartConsultationModal', () => ({
  StartConsultationModal: () => null,
}));
vi.mock('@/components/prescriptions/AnswerPharmacistDialog', () => ({
  AnswerPharmacistDialog: () => <p>Answer dialog</p>,
}));

const refetch = { stats: vi.fn(), queue: vi.fn(), results: vi.fn(), questions: vi.fn() };
const loaded = (data: unknown, retry = vi.fn()) =>
  ({ data, isLoading: false, isError: false, refetch: retry }) as any;
const failed = (retry: () => void) =>
  ({ data: undefined, isLoading: false, isError: true, refetch: retry }) as any;

const patient = {
  id: 'patient-1',
  first_name: 'Kavitha',
  last_name: 'Raman',
  mrn: 'MRN-1',
  allergies: ['Penicillin'],
};
const entry = {
  id: 'q1',
  patient_id: 'patient-1',
  status: 'waiting',
  priority: 'urgent',
  queue_number: 3,
  check_in_time: new Date().toISOString(),
  prep: [{ ready_for_doctor: true }],
  patient,
};

/** The value is the <dd> that follows the metric's <dt>. */
function statValue(title: string) {
  const value = screen
    .getByText(title)
    .closest('dt')
    ?.parentElement?.querySelector('dd [data-numeric]');
  if (!value) throw new Error(`no value for ${title}`);
  return value as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useDoctorStats).mockReturnValue(
    loaded({ appointmentsToday: 0, completedToday: 0, testsAtLab: 0 })
  );
  vi.mocked(useActiveQueue).mockReturnValue(loaded([]));
  vi.mocked(useMyResults).mockReturnValue(loaded({ total: 0, results: [] }));
  vi.mocked(usePharmacistQuestions).mockReturnValue(loaded([]));
});

describe('DoctorDashboard data states', () => {
  it('shows a dash, not zero, when the figures cannot be counted', () => {
    vi.mocked(useDoctorStats).mockReturnValue(failed(refetch.stats));
    render(<DoctorDashboard />);
    for (const title of [
      'Appointments today',
      'Visits completed today',
      'Tests at the laboratory',
    ]) {
      expect(statValue(title)).toHaveTextContent('—');
    }
  });

  it('does not say "nobody is ready" when the queue cannot be read', () => {
    vi.mocked(useActiveQueue).mockReturnValue(failed(refetch.queue));
    render(<DoctorDashboard />);
    expect(screen.getByText('Could not load patients ready for consultation.')).toBeInTheDocument();
    expect(screen.queryByText('No patients ready')).not.toBeInTheDocument();
    expect(statValue('Patients waiting')).toHaveTextContent('—');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch.queue).toHaveBeenCalled();
  });

  it('does not say "no results" or hide the questions when those cannot be read', () => {
    vi.mocked(useMyResults).mockReturnValue(failed(refetch.results));
    vi.mocked(usePharmacistQuestions).mockReturnValue(failed(refetch.questions));
    render(<DoctorDashboard />);
    expect(screen.getByText('Could not load your results.')).toBeInTheDocument();
    expect(screen.getByText("Could not load the pharmacist's questions.")).toBeInTheDocument();
    expect(screen.queryByText('No results to review')).not.toBeInTheDocument();
  });

  it('shows real counts and empty wording only when every query succeeded', () => {
    render(<DoctorDashboard />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(statValue('Appointments today')).toHaveTextContent('0');
    expect(screen.getByText('No patients ready')).toBeInTheDocument();
    expect(screen.getByText('No results to review')).toBeInTheDocument();
    expect(screen.queryByText('Questions from the pharmacist')).not.toBeInTheDocument();
  });
});

describe('DoctorDashboard work', () => {
  it('opens the next patient in one press', () => {
    vi.mocked(useActiveQueue).mockReturnValue(loaded([entry]));
    render(<DoctorDashboard />);
    expect(screen.getByText('Kavitha Raman')).toBeInTheDocument();
    expect(screen.getByText('Allergies: Penicillin')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'See next patient' }));
    expect(start).toHaveBeenCalledWith('patient-1');
  });

  it('shows the question of the pharmacist, and a critical result with its patient', () => {
    vi.mocked(usePharmacistQuestions).mockReturnValue(
      loaded([
        {
          id: 'rx-1',
          notes: 'Fever\n[Pharmacist, 28 Dec 2026 09:40] Is 500 mg right?',
          patient,
          items: [{ id: 'i1', medication_name: 'Amoxicillin' }],
        },
      ])
    );
    vi.mocked(useMyResults).mockReturnValue(
      loaded({
        total: 1,
        results: [
          {
            id: 'lab-1',
            patient_id: 'patient-1',
            patient,
            test_name: 'Potassium',
            is_critical: true,
            completed_at: '2026-12-28T04:00:00Z',
            result_notes: '6.8 mmol/L',
          },
        ],
      })
    );
    render(<DoctorDashboard />);
    expect(screen.getByText('Is 500 mg right?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Answer ?the question/ }));
    expect(screen.getByText('Answer dialog')).toBeInTheDocument();

    const results = screen.getByRole('region', { name: /My results/ });
    expect(within(results).getByText('Critical')).toBeInTheDocument();
    expect(within(results).getByText('6.8 mmol/L')).toBeInTheDocument();
    expect(within(results).getByRole('link', { name: 'Kavitha Raman' })).toHaveAttribute(
      'href',
      '/patients/patient-1'
    );
  });
});
