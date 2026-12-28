import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar } from 'lucide-react';
import { useLatestScheduledAppointments, useTodayAppointments } from '@/lib/hooks/appointments';
import { DataError } from '@/components/common/DataStatus';
import { appointmentStatus } from '@/components/appointments/appointmentStatus';
import { formatClock, formatDay } from '@/components/patients/patientFormat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';

interface Appointment {
  id: string;
  patientName: string;
  time: string;
  duration: string;
  type: 'in-person' | 'video';
  reason: string;
  status: 'confirmed' | 'pending' | 'cancelled';
}

interface UpcomingAppointmentsProps {
  appointments?: Appointment[];
}

export const UpcomingAppointments = React.forwardRef<HTMLDivElement, UpcomingAppointmentsProps>(
  ({ appointments: propAppointments }, ref) => {
    const { data: today, isError, refetch } = useTodayAppointments();
    const {
      data: latestScheduled,
      isPending: latestPending,
      isError: latestFailed,
    } = useLatestScheduledAppointments();

    const isFallback = !propAppointments && today?.length === 0 && !!latestScheduled?.date;
    const appointments: any[] =
      propAppointments ?? (isFallback ? latestScheduled.appointments : today) ?? [];
    // Wait for the fallback too, or the list says "none" and then fills up.
    const isLoading =
      !propAppointments && (!today || (today.length === 0 && latestPending && !latestFailed));

    return (
      <section ref={ref} aria-labelledby="upcoming-appointments" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h2 id="upcoming-appointments" className="text-base font-semibold">
              {isFallback
                ? `Appointments on ${formatDay(latestScheduled.date)}`
                : "Today's appointments"}
            </h2>
            {isFallback && (
              <p className="text-sm text-muted-foreground">
                Nothing is booked today. This is the most recent day with bookings.
              </p>
            )}
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/appointments">
              Open appointments
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>

        {!propAppointments && isError ? (
          <DataError resource="today's appointments" onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div role="status" aria-label="Loading today's appointments" className="surface divide-y">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="flex gap-4 px-4 py-3">
                <Skeleton className="h-4 w-12" />
                <Skeleton className="h-4 flex-1" />
              </div>
            ))}
          </div>
        ) : appointments.length === 0 ? (
          <EmptyState
            icon={Calendar}
            size="sm"
            className="surface"
            title="No appointments today"
            description="Booked visits appear here in time order."
          />
        ) : (
          <ul className="surface divide-y">
            {appointments.map((apt) => {
              const status = appointmentStatus(apt.status);
              return (
                <li
                  key={apt.id}
                  className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3 text-sm"
                >
                  <p className="w-12 shrink-0 font-semibold tabular-nums">
                    {formatClock(apt.scheduled_time) || '—'}
                  </p>
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="break-words font-medium">
                      {apt.patient?.first_name
                        ? `${apt.patient.first_name} ${apt.patient.last_name}`
                        : 'Unknown patient'}
                    </p>
                    <p className="break-words text-muted-foreground">
                      {[
                        apt.reason_for_visit || apt.appointment_type,
                        `${apt.duration_minutes || 30} min`,
                        apt.appointment_type === 'video' && 'video',
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  </div>
                  <Badge variant={status.variant}>{status.label}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }
);
UpcomingAppointments.displayName = 'UpcomingAppointments';
