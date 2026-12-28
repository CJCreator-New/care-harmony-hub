import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  CalendarPlus,
  ChevronDown,
  LogIn,
  LogOut,
  Monitor,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { formatClock } from '@/components/patients/patientFormat';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { formatWait } from '@/components/queue/waitTime';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useActiveQueue } from '@/hooks/useQueue';
import {
  useReceptionistStats,
  usePendingAppointmentRequests,
  useScheduledAppointments,
} from '@/hooks/useReceptionistStats';
import {
  useUpdateAppointmentRequest,
  useAutoApproveAppointmentRequests,
  useDoctorAvailability,
} from '@/lib/hooks/appointments';
import { formatCurrency } from '@/lib/format';
import { PatientCheckInModal } from '@/components/receptionist/PatientCheckInModal';
import { PatientCheckOutModal } from '@/components/receptionist/PatientCheckOutModal';
import { WalkInRegistrationModal } from '@/components/receptionist/WalkInRegistrationModal';
import { CheckInKiosk } from '@/components/receptionist/CheckInKiosk';
import { AppointmentCalendarView } from '@/components/receptionist/AppointmentCalendarView';
import { QuickPaymentWidget } from '@/components/receptionist/QuickPaymentWidget';
import { ReceptionistMessaging } from '@/components/receptionist/ReceptionistMessaging';
import { ReceptionistAnalytics } from '@/components/receptionist/ReceptionistAnalytics';
import { EnhancedCheckIn } from '@/components/receptionist/EnhancedCheckIn';
import { QueueOptimizer } from '@/components/receptionist/QueueOptimizer';
import { DashboardPageTransition, DashboardSection } from './DashboardPageTransition';

const ARRIVALS_SHOWN = 6;
const DOCTORS_SHOWN = 5;

const DOCTOR_STATUS = {
  available: 'Available',
  in_consultation: 'In consultation',
  break: 'On break',
  offline: 'Offline',
};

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

export function ReceptionistDashboard() {
  const { profile } = useAuth();
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [checkOutOpen, setCheckOutOpen] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [kioskMode, setKioskMode] = useState(false);
  const [showAllArrivals, setShowAllArrivals] = useState(false);

  // `data` stays undefined until the first answer. A list says "none" only once it has one.
  const statsQuery = useReceptionistStats();
  const requestsQuery = usePendingAppointmentRequests();
  const arrivalsQuery = useScheduledAppointments();
  const queueQuery = useActiveQueue();
  const doctorsQuery = useDoctorAvailability();
  const stats = statsQuery.data;
  const requests = requestsQuery.data;
  const arrivals = arrivalsQuery.data;
  const queue = queueQuery.data;
  const doctors = doctorsQuery.data;
  const updateRequest = useUpdateAppointmentRequest();
  const autoApprove = useAutoApproveAppointmentRequests();

  const handleApproveRequest = useCallback(
    (requestId: string) => {
      if (!profile?.id) return;
      updateRequest.mutate({
        id: requestId,
        status: 'approved',
        reviewed_by: profile.id,
      });
    },
    [profile?.id, updateRequest]
  );

  // ADR-0015: front desk asks for a different slot instead of confirming.
  const handleRequestReschedule = useCallback(
    (requestId: string) => {
      if (!profile?.id) return;
      updateRequest.mutate({
        id: requestId,
        status: 'reschedule_requested',
        reviewed_by: profile.id,
        reason: 'Front desk requested an alternate slot',
      });
    },
    [profile?.id, updateRequest]
  );

  // Rejects with a reason. Throws on failure so the confirmation stays open with the reason.
  const handleRejectRequest = useCallback(
    async (requestId: string, reason: string) => {
      if (!profile?.id) return;
      await updateRequest.mutateAsync({
        id: requestId,
        status: 'rejected',
        reviewed_by: profile.id,
        reason,
      });
    },
    [profile?.id, updateRequest]
  );

  const countInQueue = (status: string) => queue?.filter((q) => q.status === status).length ?? 0;

  // Only what has loaded without an error, so a failed count is left out instead of shown as 0.
  const summary = [
    arrivals && !arrivalsQuery.isError && `${plural(arrivals.length, 'arrival')} still expected`,
    requests && !requestsQuery.isError && `${plural(requests.length, 'request')} to review`,
    queue && !queueQuery.isError && `${countInQueue('waiting')} waiting in the queue`,
  ].filter(Boolean);

  // useReceptionistStats turns a failed count into 0. When a list built from the same tables has
  // failed, those zeros cannot be trusted either, so show that the figures are unknown.
  const figuresUnknown =
    statsQuery.isError || arrivalsQuery.isError || queueQuery.isError || requestsQuery.isError;

  const renderStat = (label: string, value: React.ReactNode) => (
    <Stat
      label={label}
      value={
        <StatValue
          resource={label}
          isLoading={!stats && !figuresUnknown}
          isError={figuresUnknown}
          value={value}
        />
      }
    />
  );

  const renderArrivals = () => {
    if (arrivalsQuery.isError)
      return (
        <DataError resource="the scheduled arrivals" onRetry={() => void arrivalsQuery.refetch()} />
      );
    if (!arrivals) return <ListSkeleton label="Loading scheduled arrivals" rows={4} />;
    if (arrivals.length === 0)
      return (
        <EmptyState
          icon={CalendarCheck}
          size="sm"
          className="surface"
          title="No scheduled appointments remaining"
          description="Everyone booked for today has been checked in, or nothing was booked."
        />
      );
    return (
      <>
        <ul className="surface divide-y">
          {(showAllArrivals ? arrivals : arrivals.slice(0, ARRIVALS_SHOWN)).map((apt) => {
            const name = `${apt.patient?.first_name ?? ''} ${apt.patient?.last_name ?? ''}`.trim();
            return (
              <li
                key={apt.id}
                className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3 text-sm"
              >
                <p className="w-12 shrink-0 font-semibold tabular-nums">
                  {formatClock(apt.scheduled_time)}
                </p>
                <div className="min-w-0 flex-1 basis-40">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="min-w-0 break-words font-medium">{name}</p>
                    {apt.priority && apt.priority !== 'normal' && (
                      <PriorityBadge priority={apt.priority} />
                    )}
                  </div>
                  <p className="break-words text-muted-foreground">
                    <span className="identifier">{apt.patient?.mrn}</span>
                    {apt.doctor && `, Dr. ${apt.doctor.last_name}`}
                    {`, ${apt.appointment_type}`}
                    {apt.patient?.phone && `, ${apt.patient.phone}`}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setCheckInOpen(true)}>
                  Check in<span className="sr-only"> for {name}</span>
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

  const renderRequests = () => {
    if (requestsQuery.isError)
      return (
        <DataError
          resource="the appointment requests"
          onRetry={() => void requestsQuery.refetch()}
        />
      );
    if (!requests) return <ListSkeleton label="Loading appointment requests" rows={2} />;
    if (requests.length === 0)
      return <p className="text-sm text-muted-foreground">No requests waiting for review.</p>;
    return (
      <ul className="surface divide-y">
        {requests.map((request) => {
          const name =
            `${request.patient?.first_name ?? 'patient'} ${request.patient?.last_name ?? ''}`.trim();
          const preferred = [
            request.preferred_date && format(parseISO(request.preferred_date), 'EEE d MMM yyyy'),
            formatClock(request.preferred_time),
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <li
              key={request.id}
              className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 py-3 text-sm"
            >
              <div className="min-w-0 flex-1 basis-64 space-y-1">
                <p className="break-words font-medium">
                  {request.patient?.first_name} {request.patient?.last_name}
                </p>
                <p className="break-words text-muted-foreground">
                  <span className="identifier">{request.patient?.mrn}</span>
                  {`, ${request.appointment_type}`}
                </p>
                {preferred && <p className="tabular-nums">Prefers {preferred}</p>}
                {request.reason_for_visit && (
                  <p className="line-clamp-2 break-words text-muted-foreground">
                    {request.reason_for_visit}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5 empty:hidden">
                  {request.matched_patient_id && (
                    <Badge variant="destructive" className="whitespace-normal">
                      Possible duplicate (phone match) — verify MRN
                    </Badge>
                  )}
                  {request.verification_tier === 'tier1' && (
                    <Badge variant="warning" className="whitespace-normal">
                      Portal — ID check required
                    </Badge>
                  )}
                  {request.status === 'pending_confirmation' && (
                    <Badge variant="outline">Pending front-desk review</Badge>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <ConfirmDestructiveAction
                  trigger={
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      disabled={updateRequest.isPending}
                      aria-label={`Reject appointment request for ${name}`}
                    >
                      Reject
                    </Button>
                  }
                  title="Reject this appointment request?"
                  description={
                    <p>
                      The request from {name} will be marked as rejected. The reason is saved in the
                      audit history.
                    </p>
                  }
                  confirmLabel="Reject request"
                  isPending={updateRequest.isPending}
                  onConfirm={(reason) => handleRejectRequest(request.id, reason)}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Reschedule appointment request for ${name}`}
                  onClick={() => handleRequestReschedule(request.id)}
                  disabled={updateRequest.isPending}
                >
                  Reschedule
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Confirm and allocate slot for ${name}`}
                  onClick={() => handleApproveRequest(request.id)}
                  disabled={updateRequest.isPending}
                >
                  Confirm
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    );
  };

  const renderQueueStatus = () => {
    if (queueQuery.isError)
      return <DataError resource="the patient queue" onRetry={() => void queueQuery.refetch()} />;
    if (!queue) return <ListSkeleton label="Loading the queue" rows={2} />;
    if (queue.length === 0)
      return <p className="text-sm text-muted-foreground">No patients in the queue.</p>;
    return (
      <dl className="surface grid grid-cols-3 divide-x text-center">
        {[
          ['Waiting', 'waiting'],
          ['Called', 'called'],
          ['In service', 'in_service'],
        ].map(([label, status]) => (
          <div key={status} className="flex min-w-0 flex-col-reverse px-2 py-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{countInQueue(status)}</dd>
          </div>
        ))}
      </dl>
    );
  };

  const renderDoctors = () => {
    if (doctorsQuery.isError)
      return (
        <DataError resource="doctor availability" onRetry={() => void doctorsQuery.refetch()} />
      );
    if (!doctors) return <ListSkeleton label="Loading doctor availability" rows={3} />;
    if (doctors.length === 0)
      return <p className="text-sm text-muted-foreground">No doctors have hours set.</p>;
    return (
      <>
        <ul className="surface divide-y">
          {doctors.slice(0, DOCTORS_SHOWN).map((doctor) => (
            <li key={doctor.id} className="flex justify-between gap-4 px-4 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="break-words font-medium">Dr. {doctor.last_name}</p>
                <p className="text-muted-foreground">
                  {DOCTOR_STATUS[doctor.status] ?? doctor.status}
                </p>
              </div>
              <div className="shrink-0 text-right tabular-nums text-muted-foreground">
                {doctor.next_available && <p>Next {doctor.next_available}</p>}
                {doctor.current_patient_count !== undefined && (
                  <p>{doctor.current_patient_count} in queue</p>
                )}
              </div>
            </li>
          ))}
        </ul>
        {doctors.length > DOCTORS_SHOWN && (
          <Button variant="ghost" size="sm" asChild>
            <Link to="/scheduling">See all {doctors.length}</Link>
          </Button>
        )}
      </>
    );
  };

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
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost">
                    More
                    <ChevronDown aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setWalkInOpen(true)}>
                    <UserPlus />
                    Register walk-in
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/appointments">
                      <CalendarPlus />
                      Book appointment
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/receptionist/smart-scheduler">
                      <Sparkles />
                      Smart scheduler
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setKioskMode(true)}>
                    <Monitor />
                    Kiosk mode
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="outline" onClick={() => setCheckOutOpen(true)}>
                <LogOut />
                Check out
              </Button>
              <Button onClick={() => setCheckInOpen(true)}>
                <LogIn />
                Check in patient
              </Button>
            </>
          }
        />
      </DashboardSection>

      <DashboardSection>
        <Tabs defaultValue="overview" className="space-y-6">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="appointment-management">Calendar</TabsTrigger>
            <TabsTrigger value="queue-optimization">Queue optimization</TabsTrigger>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="load-in-order space-y-8">
            <div className="grid gap-8 max-lg:load-in-order lg:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="load-in-order min-w-0 space-y-8">
                <section aria-labelledby="arrivals" className="space-y-3">
                  <h2 id="arrivals" className="text-base font-semibold">
                    Today&apos;s appointments
                  </h2>
                  {renderArrivals()}
                </section>

                <section aria-labelledby="requests" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="requests" className="text-base font-semibold">
                      Appointment requests
                    </h2>
                    {!!requests?.length && !requestsQuery.isError && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={autoApprove.isPending}
                        onClick={() => autoApprove.mutate(requests.map((r) => r.id))}
                      >
                        Auto-approve eligible
                      </Button>
                    )}
                  </div>
                  {renderRequests()}
                </section>

                <EnhancedCheckIn />
              </div>

              <div className="load-in-order min-w-0 space-y-8">
                <section aria-labelledby="queue-status" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="queue-status" className="text-base font-semibold">
                      Queue
                    </h2>
                    <Button variant="ghost" size="sm" asChild>
                      <Link to="/queue">Open queue</Link>
                    </Button>
                  </div>
                  {renderQueueStatus()}
                </section>

                <section aria-labelledby="doctors" className="space-y-3">
                  <h2 id="doctors" className="text-base font-semibold">
                    Doctor availability
                  </h2>
                  {renderDoctors()}
                </section>

                <section aria-labelledby="desk-tools" className="space-y-3">
                  <h2 id="desk-tools" className="text-base font-semibold">
                    Payments and messages
                  </h2>
                  <div className="grid gap-2">
                    <QuickPaymentWidget />
                    <ReceptionistMessaging />
                  </div>
                </section>
              </div>
            </div>

            <section aria-labelledby="day-figures" className="space-y-3">
              <h2 id="day-figures" className="text-base font-semibold">
                Today in figures
              </h2>
              <StatGroup>
                {renderStat('Still scheduled', stats?.todayAppointments)}
                {renderStat('Checked in', stats?.checkedIn)}
                {renderStat('Pending requests', stats?.pendingRequests)}
                {renderStat('Patients served', stats?.completedToday)}
                {renderStat(
                  'Revenue collected',
                  formatCurrency(stats?.totalRevenue, { fractionDigits: 0 })
                )}
                {renderStat('Pending invoices', stats?.pendingInvoices)}
              </StatGroup>
              {statsQuery.isError && (
                <DataError resource="today's figures" onRetry={() => void statsQuery.refetch()} />
              )}
            </section>
          </TabsContent>

          <TabsContent value="appointment-management">
            {/* The calendar opens its own appointment details dialog on click. */}
            <AppointmentCalendarView onNewAppointment={() => setWalkInOpen(true)} />
          </TabsContent>

          <TabsContent value="queue-optimization">
            <QueueOptimizer />
          </TabsContent>

          <TabsContent value="analytics">
            <ReceptionistAnalytics />
          </TabsContent>
        </Tabs>
      </DashboardSection>

      <PatientCheckInModal open={checkInOpen} onOpenChange={setCheckInOpen} />
      <PatientCheckOutModal open={checkOutOpen} onOpenChange={setCheckOutOpen} />
      <WalkInRegistrationModal open={walkInOpen} onOpenChange={setWalkInOpen} />

      <Dialog open={kioskMode} onOpenChange={setKioskMode}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Self-service check-in</DialogTitle>
            <DialogDescription>Turn the screen to the patient.</DialogDescription>
          </DialogHeader>
          <CheckInKiosk
            onCheckIn={() => {
              setKioskMode(false);
              toast.info('Practice check-in finished', {
                description: 'Nobody was added to the queue. Use Check in patient.',
              });
            }}
            onNewRegistration={() => {
              setKioskMode(false);
              setWalkInOpen(true);
            }}
          />
        </DialogContent>
      </Dialog>
    </DashboardPageTransition>
  );
}
