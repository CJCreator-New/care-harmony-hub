import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RequestAppointmentModal } from '@/components/patient/RequestAppointmentModal';

const mutateAsync = vi.fn();
vi.mock('@/lib/hooks/appointments', () => ({
  useCreateAppointmentRequest: () => ({ mutateAsync, isPending: false }),
}));

const onOpenChange = vi.fn();
const open = () => render(<RequestAppointmentModal open onOpenChange={onOpenChange} />);
const pickDay = (name: string) => {
  fireEvent.click(screen.getByLabelText('Preferred date (required)'));
  fireEvent.click(screen.getByRole('gridcell', { name }));
};
const pickType = (name = 'Consultation') => {
  fireEvent.keyDown(screen.getByRole('combobox', { name: 'What is it for? (required)' }), {
    key: 'Enter',
  });
  fireEvent.click(screen.getByRole('option', { name }));
};

describe('RequestAppointmentModal', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-17T09:40:00')); // a Tuesday
    vi.clearAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  it('offers today, Saturday and Sunday, and not a day that has passed', () => {
    open();
    fireEvent.click(screen.getByLabelText('Preferred date (required)'));
    const day = (name: string) => screen.getByRole('gridcell', { name });
    expect(day('16')).toBeDisabled();
    for (const name of ['17', '21', '22']) expect(day(name)).toBeEnabled();
  });

  it('offers only the times still ahead today', () => {
    open();
    pickDay('17');
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Preferred time' }), { key: 'Enter' });
    const times = screen.getAllByRole('option').map((option) => option.textContent);
    expect(times[0]).toBe('10:00');
    expect(times.at(-1)).toBe('20:00');
  });

  it('sends a Sunday as the day that was picked, then closes', async () => {
    mutateAsync.mockResolvedValue({ id: 'request-1' });
    open();
    pickType();
    pickDay('22');
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ preferred_date: '2026-03-22', appointment_type: 'Consultation' })
    );
  });

  it('asks for a video visit with the word that the Telemedicine page looks for', async () => {
    mutateAsync.mockResolvedValue({ id: 'request-1' });
    open();
    pickType('Video visit (telemedicine)');
    pickDay('18');
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ appointment_type: 'Telemedicine' })
      )
    );
  });

  it('keeps what was written when the request was not saved', async () => {
    mutateAsync.mockRejectedValue(new Error('refused'));
    open();
    pickType();
    pickDay('18');
    const reason = screen.getByLabelText('Reason for visit');
    fireEvent.change(reason, { target: { value: 'Fever for three days' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(await screen.findByText(/Your request was not sent/)).toBeInTheDocument();
    expect(reason).toHaveValue('Fever for three days');
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
