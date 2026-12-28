import { useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { CalendarCheck, CalendarPlus, LogIn, LogOut, MessageSquare } from 'lucide-react';
import { Link } from 'react-router-dom';

import { ScheduleAppointmentModal } from '@/components/appointments/ScheduleAppointmentModal';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { PatientFacts } from '@/components/patients/PatientSearch';
import { formatClock, fullName } from '@/components/patients/patientFormat';
import { formatWait } from '@/components/queue/waitTime';
import { PatientCheckInModal } from '@/components/receptionist/PatientCheckInModal';
import { PatientCheckOutModal } from '@/components/receptionist/PatientCheckOutModal';
import { PortalRequests } from '@/components/receptionist/PortalRequests';
import { QuickPaymentWidget } from '@/components/receptionist/QuickPaymentWidget';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useAuth } from '@/contexts/AuthContext';
import { peopleAhead, useActiveQueue, type QueueEntry } from '@/hooks/useQueue';
import {
  usePendingAppointmentRequests,
  useReceptionistStats,
  useScheduledAppointments,
} from '@/hooks/useReceptionistStats';
import { formatCurrency } from '@/lib/format';
import {
  useAppointmentsRealtime,
  useDoctorAvailability,
  type Appointment,
} from '@/lib/hooks/appointments';
import type { Patient } from '@/lib/hooks/patients';
import { decideRouteAccess } from '@/modules/rbac';
import { DashboardPageTransition, DashboardSection } from './DashboardPageTransition';

const ARRIVALS_SHOWN = 6;
const QUEUE_SHOWN = 6;

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

const ListSkeleton = ({ label, rows }: { label: string; rows: number }) => (
  <div role="status" aria-label={label} className="surface divide-y">
    {Array.from({ length: rows }, (_, index) => (
      <div key={index} className="space-y-2 px-4 py-3">
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-4 w-3/5" />
      </div>
    ))}
  </div>
);

/** Minutes past the booked time today. Nothing to say before that. */
const minutesLate = (time: string, now: Date) => {
  const [hours, minutes] = time.split(':').map(Number);
  return now.getHours() * 60 + now.getMinutes() - (hours * 60 + minutes);
};

const whereNow = (entry: QueueEntry, queue: QueueEntry[]) => {
  if (entry.status === 'in_service') return 'With the doctor';
  if (entry.status === 'called') return 'Called, go in now';
  const ahead = peopleAhead(entry, queue);
  const place = ahead === 0 ? 'Next' : `${ahead} ahead`;
  return entry.status === 'in_prep' ? `With the nurse, ${place.toLowerCase()}` : place;
};

/** What the desk is asked all day: who comes next, what was requested, and how long it will take. */
export function ReceptionistDashboard() {
  const { primaryRole } = useAuth();
  const [checkIn, setCheckIn] = useState<{ visit?: Appointment } | null>(null);
  const [booking, setBooking] = useState<{ patient?: Patient } | null>(null);
  const [checkOutOpen, setCheckOutOpen] = useState(false);
  const [showAllArrivals, setShowAllArrivals] = useState(false);

  useAppointmentsRealtime();
  // `data` stays undefined until the first answer. A list says "none" only once it has one.
  const statsQuery = useReceptionistStats();
  const requestsQuery = usePendingAppointmentRequests();
  const arrivalsQuery = useScheduledAppointments();
  const queueQuery = useActiveQueue();
  const hoursQuery = useDoctorAvailability();
  const stats = statsQuery.data;
  const arrivals = arrivalsQuery.data;
  const queue = queueQuery.data;

  const waiting = queue?.filter((entry) => entry.status !== 'in_service').length ?? 0;
  // Only what has loaded without an error, so a failed count is left out instead of shown as 0.
  const summary = [
    arrivals && !arrivalsQuery.isError && `${arrivals.length} still to arrive`,
    requestsQuery.data &&
      !requestsQuery.isError &&
      `${plural(requestsQuery.data.length, 'request')} to answer`,
    queue && !queueQuery.isError && `${waiting} waiting`,
  ].filter(Boolean);

  const renderArrivals = () => {
    if (arrivalsQuery.isError)
      return (
        <DataError resource="today's appointments" onRetry={() => void arrivalsQuery.refetch()} />
      );
    if (!arrivals) return <ListSkeleton label="Loading today's appointments" rows={4} />;
    if (arrivals.length === 0)
      return (
        <EmptyState
          icon={CalendarCheck}
          size="sm"
          className="surface"
          title="Nobody else is booked today"
          description="Patients without an appointment can still be checked in."
        />
      );
    const now = new Date();
    return (
      <>
        <ul className="surface divide-y">
          {(showAllArrivals ? arrivals : arrivals.slice(0, ARRIVALS_SHOWN)).map((visit) => {
            const name = (visit.patient && fullName(visit.patient)) || 'Unknown patient';
            const late = minutesLate(visit.scheduled_time, now);
            return (
              <li
                key={visit.id}
                className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3 text-sm"
              >
                <div className="w-20 shrink-0 tabular-nums">
                  <p className="font-semibold">{formatClock(visit.scheduled_time)}</p>
                  {late > 0 && <p className="text-xs text-warning">{formatWait(late)} late</p>}
                </div>
                <div className="min-w-0 flex-1 basis-40">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="min-w-0 break-words font-medium">{name}</p>
                    {['high', 'urgent', 'emergency'].includes(visit.priority) && (
                      <PriorityBadge priority={visit.priority} />
                    )}
                  </div>
                  {visit.patient && <PatientFacts patient={visit.patient} />}
                  <p className="break-words text-muted-foreground">
                    {visit.doctor ? `Dr ${fullName(visit.doctor)}` : 'No doctor yet'}
                    {`, ${visit.reason_for_visit || visit.appointment_type}`}
                  </p>
                </div>
                {/* On a phone the button goes under the name, not under the time. */}
                <Button
                  size="sm"
                  variant="outline"
                  className="max-sm:ml-24"
                  onClick={() => setCheckIn({ visit })}
                >
                  Check in<span className="sr-only"> {name}</span>
                </Button>
              </li>
            );
          })}
        </ul>
        {arrivals.length > ARRIVALS_SHOWN && (
          <Button variant="ghost" size="sm" onClick={() => setShowAllArrivals((all) => !all)}>
            {showAllArrivals ? 'Show fewer' : `Show all ${arrivals.length}`}
          </Button>
        )}
      </>
    );
  };

  const renderQueue = () => {
    if (queueQuery.isError)
      return <DataError resource="the queue" onRetry={() => void queueQuery.refetch()} />;
    if (!queue) return <ListSkeleton label="Loading the queue" rows={3} />;
    if (queue.length === 0)
      return <p className="text-sm text-muted-foreground">Nobody is in the queue.</p>;
    return (
      <ol className="surface divide-y">
        {queue.slice(0, QUEUE_SHOWN).map((entry) => (
          <li key={entry.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
            <span className="w-10 shrink-0 font-semibold tabular-nums">
              <span className="sr-only">Queue number </span>#{entry.queue_number}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">
                {(entry.patient && fullName(entry.patient)) || 'Unknown patient'}
              </span>
              <span className="block break-words text-muted-foreground">
                {entry.assigned_staff ? `Dr ${fullName(entry.assigned_staff)}` : 'Any doctor'}
              </span>
            </span>
            <span className="max-w-28 shrink-0 text-right">{whereNow(entry, queue)}</span>
          </li>
        ))}
      </ol>
    );
  };

  const renderDoctors = () => {
    if (hoursQuery.isError)
      return <DataError resource="the doctors' hours" onRetry={() => void hoursQuery.refetch()} />;
    if (!hoursQuery.data) return <ListSkeleton label="Loading the doctors' hours" rows={3} />;
    const today = hoursQuery.data.filter((hours) => hours.day_of_week === new Date().getDay());
    const doctors = [...new Map(today.map((hours) => [hours.doctor_id, hours.doctor]))];
    if (doctors.length === 0)
      return (
        <p className="text-sm text-muted-foreground">
          No doctor has hours set for {format(new Date(), 'EEEE')}s.
        </p>
      );
    return (
      <ul className="surface divide-y">
        {doctors.map(([id, doctor]) => {
          const forDoctor =
            queue?.filter((entry) => entry.assigned_to === id && entry.status !== 'in_service')
              .length ?? 0;
          return (
            <li key={id} className="flex justify-between gap-4 px-4 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="break-words font-medium">
                  {doctor ? `Dr ${fullName(doctor)}` : 'Name not available'}
                </p>
                <p className="tabular-nums text-muted-foreground">
                  {today
                    .filter((hours) => hours.doctor_id === id)
                    .map(
                      (hours) =>
                        `${formatClock(hours.start_time)} to ${formatClock(hours.end_time)}`
                    )
                    .join(', ')}
                </p>
              </div>
              {queue && !queueQuery.isError && (
                <p className="shrink-0 tabular-nums text-muted-foreground">{forDoctor} waiting</p>
              )}
            </li>
          );
        })}
      </ul>
    );
  };

  const renderStat = (label: string, value: ReactNode) => (
    <Stat
      label={label}
      value={
        <StatValue
          resource={label}
          isLoading={!stats && !statsQuery.isError}
          isError={statsQuery.isError}
          value={value}
        />
      }
    />
  );

  const section = (id: string, title: string, content: ReactNode, action?: ReactNode) => (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        {action}
      </div>
      {content}
    </section>
  );

  const canOpenMessages = decideRouteAccess('/messages', primaryRole).allowed;

  return (
    <DashboardPageTransition className="space-y-6">
      <DashboardSection>
        <PageHeader
          title="Front desk"
          description={summary.length > 0 ? summary.join(', ') : undefined}
          descriptionPending={
            arrivalsQuery.isPending && requestsQuery.isPending && queueQuery.isPending
          }
          actions={
            <>
              <Button variant="outline" onClick={() => setBooking({})}>
                <CalendarPlus />
                Book
              </Button>
              <Button variant="outline" onClick={() => setCheckOutOpen(true)}>
                <LogOut />
                Check out
              </Button>
              <Button onClick={() => setCheckIn({})}>
                <LogIn />
                Check in
              </Button>
            </>
          }
        />
      </DashboardSection>

      <DashboardSection>
        <div className="space-y-8">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="load-in-order min-w-0 space-y-8">
              {section('arrivals', 'Still to arrive today', renderArrivals())}
              <PortalRequests />
            </div>
            <div className="load-in-order min-w-0 space-y-8">
              {section(
                'queue-status',
                'Queue',
                renderQueue(),
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/queue">
                    {queue && queue.length > QUEUE_SHOWN ? `See all ${queue.length}` : 'Open queue'}
                  </Link>
                </Button>
              )}
              {section('doctors', 'Doctors today', renderDoctors())}
              {section(
                'desk-tools',
                canOpenMessages ? 'Payments and messages' : 'Payments',
                <div className="grid gap-2">
                  <QuickPaymentWidget />
                  {canOpenMessages && (
                    <Button variant="outline" asChild>
                      <Link to="/messages">
                        <MessageSquare />
                        Messages
                      </Link>
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>

          {section(
            'day-figures',
            'Today in figures',
            <>
              <StatGroup>
                {renderStat('Patients seen', stats?.completedToday)}
                {renderStat(
                  'Average wait',
                  stats?.avgWaitTime == null ? 'Not known yet' : formatWait(stats.avgWaitTime)
                )}
                {renderStat(
                  'Money received',
                  formatCurrency(stats?.totalRevenue, { fractionDigits: 0 })
                )}
                {renderStat('Unpaid invoices', stats?.pendingInvoices)}
              </StatGroup>
              {statsQuery.isError && (
                <DataError resource="today's figures" onRetry={() => void statsQuery.refetch()} />
              )}
            </>
          )}
        </div>
      </DashboardSection>

      <PatientCheckInModal
        open={!!checkIn}
        onOpenChange={(open) => !open && setCheckIn(null)}
        patientId={checkIn?.visit?.patient_id}
        appointmentId={checkIn?.visit?.id}
        onBook={(patient) => {
          setCheckIn(null);
          setBooking({ patient });
        }}
      />
      <ScheduleAppointmentModal
        open={!!booking}
        onOpenChange={(open) => !open && setBooking(null)}
        patient={booking?.patient}
      />
      <PatientCheckOutModal open={checkOutOpen} onOpenChange={setCheckOutOpen} />
    </DashboardPageTransition>
  );
}
