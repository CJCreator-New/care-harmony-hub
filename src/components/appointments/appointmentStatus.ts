import type { BadgeProps } from '@/components/ui/badge';

const STATUS: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  scheduled: { label: 'Booked', variant: 'secondary' },
  checked_in: { label: 'Checked in', variant: 'info' },
  in_progress: { label: 'In progress', variant: 'info' },
  completed: { label: 'Completed', variant: 'outline' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
  no_show: { label: 'No-show', variant: 'warning' },
};

/** Words for a stored appointment status. A status this list does not know is shown as stored. */
export const appointmentStatus = (status: string) =>
  STATUS[status] ?? { label: status.replace(/_/g, ' '), variant: 'secondary' as const };
