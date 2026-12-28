import { format, parseISO } from 'date-fns';
import type { BadgeProps } from '@/components/ui/badge';

type StatusLabel = { label: string; variant: BadgeProps['variant'] };

/** "Tue 17 Mar 2026": patients plan around the weekday, so it always shows. */
export const formatDay = (iso: string) => format(parseISO(iso), 'EEE d MMM yyyy');

/** "17 Mar 2026" */
export const formatDate = (iso: string) => format(parseISO(iso), 'd MMM yyyy');

/** "09:20:00" becomes "09:20". */
export const formatClock = (time: string | null | undefined) => (time ? time.slice(0, 5) : '');

const sentence = (value: string) => {
  const text = value.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const APPOINTMENT_STATUS: Record<string, StatusLabel> = {
  scheduled: { label: 'Booked', variant: 'secondary' },
  pending_confirmation: { label: 'Waiting for the hospital to confirm', variant: 'warning' },
  checked_in: { label: 'Checked in', variant: 'info' },
  in_progress: { label: 'In progress', variant: 'info' },
  completed: { label: 'Completed', variant: 'secondary' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
  no_show: { label: 'Missed', variant: 'outline' },
};

const REQUEST_STATUS: Record<string, StatusLabel> = {
  pending: { label: 'Waiting for the hospital', variant: 'warning' },
  needs_review: { label: 'Waiting for the hospital', variant: 'warning' },
  pending_confirmation: { label: 'Waiting for the hospital', variant: 'warning' },
  approved: { label: 'Approved', variant: 'success' },
  scheduled: { label: 'Booked', variant: 'success' },
  rejected: { label: 'Not approved', variant: 'destructive' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
};

const PRESCRIPTION_STATUS: Record<string, StatusLabel> = {
  pending: { label: 'At the pharmacy', variant: 'warning' },
  approved: { label: 'Checked, at the pharmacy', variant: 'info' },
  verified: { label: 'Checked, at the pharmacy', variant: 'info' },
  partially_dispensed: { label: 'Partly given to you', variant: 'warning' },
  dispensed: { label: 'Given to you', variant: 'secondary' },
  completed: { label: 'Given to you', variant: 'secondary' },
  rejected: { label: 'Not approved', variant: 'outline' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
};

const LAB_STATUS: Record<string, StatusLabel> = {
  pending: { label: 'Test ordered', variant: 'secondary' },
  ordered: { label: 'Test ordered', variant: 'secondary' },
  collected: { label: 'Sample taken', variant: 'info' },
  sample_collected: { label: 'Sample taken', variant: 'info' },
  in_progress: { label: 'Being tested', variant: 'info' },
  // Not green: a result can be ready and outside its range.
  completed: { label: 'Result ready', variant: 'secondary' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
};

const STATUS = {
  appointment: APPOINTMENT_STATUS,
  request: REQUEST_STATUS,
  prescription: PRESCRIPTION_STATUS,
  lab: LAB_STATUS,
};

/** Plain words for a stored status. A status this list does not know is shown as stored, never hidden. */
export function patientStatus(kind: keyof typeof STATUS, status: string): StatusLabel {
  return STATUS[kind][status] ?? { label: sentence(status), variant: 'secondary' };
}

const OVER = new Set(['completed', 'cancelled', 'no_show']);

/** The visits still ahead, soonest first. Finished and cancelled visits of today are not "next". */
export function nextVisits<
  T extends { scheduled_date: string; scheduled_time?: string | null; status: string },
>(appointments: T[], today = format(new Date(), 'yyyy-MM-dd')): T[] {
  return appointments
    .filter((visit) => visit.scheduled_date.slice(0, 10) >= today && !OVER.has(visit.status))
    .sort((a, b) =>
      `${a.scheduled_date}${a.scheduled_time ?? ''}`.localeCompare(
        `${b.scheduled_date}${b.scheduled_time ?? ''}`
      )
    );
}

const WAITING = new Set(['pending', 'needs_review', 'pending_confirmation']);

/** Requests the front desk has not answered, soonest day first. A day that has passed is left out. */
export function waitingRequests<
  T extends { preferred_date: string; alternate_date?: string | null; status: string },
>(requests: T[], today = format(new Date(), 'yyyy-MM-dd')): T[] {
  return requests
    .filter(
      (request) =>
        WAITING.has(request.status) &&
        [request.preferred_date, request.alternate_date ?? ''].some((day) => day >= today)
    )
    .sort((a, b) => a.preferred_date.localeCompare(b.preferred_date));
}
