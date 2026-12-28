import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PatientAppointmentsPage from '@/pages/patient/PatientAppointmentsPage';

const cancelAppointmentRequest = vi.fn();
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/telemedicine/PatientVideoCallModal', () => ({
  PatientVideoCallModal: () => null,
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ logout: vi.fn() }) }));
vi.mock('@/lib/hooks/patients', () => ({
  usePatientAppointments: () => ({
    appointments: [
      {
        id: 'video',
        status: 'scheduled',
        scheduled_date: '2999-01-06',
        scheduled_time: '10:00:00',
        appointment_type: 'telemedicine',
      },
      {
        id: 'clinic',
        status: 'scheduled',
        scheduled_date: '2999-01-07',
        scheduled_time: '10:00:00',
        appointment_type: 'Consultation',
      },
    ],
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));
vi.mock('@/lib/hooks/appointments', () => ({
  useCreateAppointmentRequest: () => ({ mutateAsync: vi.fn(), isPending: false }),
  usePatientAppointmentRequests: () => ({
    appointmentRequests: [
      { id: 'open', status: 'pending', preferred_date: '2999-01-04', appointment_type: 'Visit' },
      { id: 'done', status: 'approved', preferred_date: '2999-01-05', appointment_type: 'Visit' },
    ],
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    cancelAppointmentRequest,
    isCancelling: false,
  }),
}));

describe('PatientAppointmentsPage', () => {
  it('says where the doctor calls, for a video visit only', () => {
    render(<PatientAppointmentsPage />, { wrapper: MemoryRouter });
    const notes = screen.getAllByText(/The doctor calls you on this page/);
    expect(notes).toHaveLength(1);
    expect(notes[0].closest('li')).toHaveTextContent('6 Jan 2999');
  });

  it('lets a patient cancel a request that is still open, after asking', () => {
    render(<PatientAppointmentsPage />, { wrapper: MemoryRouter });
    const tab = screen.getByRole('tab', { name: 'Requests (1)' });
    fireEvent.mouseDown(tab, { button: 0 });

    const buttons = screen.getAllByRole('button', { name: /Cancel the request for/ });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('4 Jan 2999');
    expect(cancelAppointmentRequest).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel the request' }));
    expect(cancelAppointmentRequest).toHaveBeenCalledWith('open');
  });
});
