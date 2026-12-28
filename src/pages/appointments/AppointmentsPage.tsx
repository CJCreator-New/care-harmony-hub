import { Fragment, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { format, isSameDay, isToday, parseISO } from 'date-fns';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Plus,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/contexts/AuthContext';
import { AuditTimeline } from '@/components/audit/AuditTimeline';
import { ScheduleAppointmentModal } from '@/components/appointments/ScheduleAppointmentModal';
import { appointmentStatus } from '@/components/appointments/appointmentStatus';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { DataError } from '@/components/common/DataStatus';
import { SearchField } from '@/components/patients/SearchField';
import { formatClock, formatDay } from '@/components/patients/patientFormat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useCheckInAppointment,
  useUpdateAppointment,
  useAppointmentsRealtime,
} from '@/lib/hooks/appointments';
import { useAmendmentAlerts } from '@/hooks/useAmendmentAlerts';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { usePaginatedQuery } from '@/hooks/usePaginatedQuery';
import { APPOINTMENT_COLUMNS } from '@/lib/queryColumns';

// Local type for appointment data returned by usePaginatedQuery
type Appointment = {
  id: string;
  scheduled_date: string;
  scheduled_time: string;
  status: string;
  appointment_type: string;
  reason_for_visit?: string;
  notes?: string;
  queue_number?: number;
  patient?: { id: string; first_name: string; last_name: string; mrn: string; phone?: string };
  doctor?: { id: string; first_name: string; last_name: string };
};

const STATUSES = [
  'scheduled',
  'checked_in',
  'in_progress',
  'completed',
  'cancelled',
  'no_show',
] as const;

const PARTS_OF_DAY = [
  { label: 'Morning', from: 0, to: 12 },
  { label: 'Afternoon', from: 12, to: 17 },
  { label: 'Evening', from: 17, to: 24 },
];

const nameOf = (appointment: Appointment) =>
  `${appointment.patient?.first_name ?? ''} ${appointment.patient?.last_name ?? ''}`.trim() ||
  'Unknown patient';

export default function AppointmentsPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  // Enable realtime updates
  useAppointmentsRealtime();

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [historyOf, setHistoryOf] = useState<Appointment | null>(null);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);
  const { alerts: amendmentAlerts } = useAmendmentAlerts(null);

  // Check if appointment has recent amendments
  const hasRecentAmendment = (aptId: string) =>
    amendmentAlerts.some((a) => a.recordId === aptId && a.recordType === 'appointment' && a.unread);

  // Debounce search term for server-side filtering
  const debouncedSearch = useDebouncedValue(searchTerm, 300);

  const dateString = format(selectedDate, 'yyyy-MM-dd');

  // Build filters for the query
  const filters = {
    hospital_id: profile?.hospital_id,
    ...(viewMode === 'list' && dateString && { scheduled_date: dateString }),
    ...(statusFilter !== 'all' && { status: statusFilter }),
  };
  const pageSize = viewMode === 'calendar' ? 100 : 50; // Load more for calendar view

  const {
    data: rawAppointments,
    isLoading,
    error,
    currentPage,
    totalPages,
    count: totalCount,
    nextPage,
    prevPage,
    goToPage,
  } = usePaginatedQuery({
    table: 'appointments',
    select: `${APPOINTMENT_COLUMNS.list},patient:patients(id, first_name, last_name, mrn, phone),doctor:profiles!appointments_doctor_id_fkey(id, first_name, last_name)`,
    filters,
    searchQuery: debouncedSearch,
    searchColumn: 'patient.first_name,patient.last_name,patient.mrn',
    orderBy: { column: 'scheduled_time', ascending: true },
    pageSize,
  });

  // Cast to proper type
  const appointments = (rawAppointments || []) as unknown as Appointment[];

  const checkIn = useCheckInAppointment();
  const updateAppointment = useUpdateAppointment();

  // Rejects (keeping the confirmation open) when the update fails, so the reason is not lost.
  const handleCancel = async (appointmentId: string, reason: string) => {
    await updateAppointment.mutateAsync({
      id: appointmentId,
      status: 'cancelled',
      cancellationReason: reason,
    });
  };

  const isFiltered = searchTerm !== '' || statusFilter !== 'all';
  const dayAppointments = appointments
    .filter((apt) => isSameDay(parseISO(apt.scheduled_date), selectedDate))
    .sort((a, b) => a.scheduled_time.localeCompare(b.scheduled_time));
  const count = (status: string) => dayAppointments.filter((a) => a.status === status).length;

  // Said only when it is true of the whole day: loaded, unfiltered and on one page.
  const summary =
    isLoading || error || isFiltered || totalPages > 1 || dayAppointments.length === 0
      ? undefined
      : `${count('scheduled')} still to arrive, ${count('checked_in')} checked in, ${count('completed')} completed`;

  const moveDay = (days: number) =>
    setSelectedDate(
      (current) => new Date(current.getFullYear(), current.getMonth(), current.getDate() + days)
    );

  const renderRow = (appointment: Appointment) => {
    const status = appointmentStatus(appointment.status);
    const name = nameOf(appointment);
    return (
      <li
        key={appointment.id}
        className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3 text-sm"
      >
        <p className="w-12 shrink-0 font-semibold tabular-nums">
          {formatClock(appointment.scheduled_time)}
        </p>
        <div className="min-w-0 flex-1 basis-48">
          <p className="break-words font-medium">{name}</p>
          <p className="break-words text-muted-foreground">
            <span className="identifier">{appointment.patient?.mrn}</span>
            {`, ${appointment.appointment_type}, `}
            {appointment.doctor
              ? `Dr. ${appointment.doctor.first_name} ${appointment.doctor.last_name}`
              : 'no doctor assigned'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {appointment.queue_number && (
            <span className="font-semibold tabular-nums">
              <span className="sr-only">Queue number </span>#{appointment.queue_number}
            </span>
          )}
          <Badge variant={status.variant}>{status.label}</Badge>
          {appointment.status === 'scheduled' && (
            <Button
              size="sm"
              variant="outline"
              loading={checkIn.isPending && checkIn.variables === appointment.id}
              disabled={checkIn.isPending}
              onClick={() => checkIn.mutate(appointment.id)}
            >
              Check in<span className="sr-only"> {name}</span>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" aria-label={`More actions for ${name}`}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setHistoryOf(appointment)}>
                View history
              </DropdownMenuItem>
              {appointment.status === 'checked_in' && (
                <DropdownMenuItem
                  onSelect={() =>
                    updateAppointment.mutate({ id: appointment.id, status: 'no_show' })
                  }
                >
                  Mark as no-show
                </DropdownMenuItem>
              )}
              {appointment.status === 'scheduled' && (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() => setCancelling(appointment)}
                >
                  Cancel appointment
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </li>
    );
  };

  const renderDay = () => {
    if (error)
      return (
        <DataError
          resource="appointments"
          onRetry={() => void queryClient.invalidateQueries({ queryKey: ['appointments'] })}
        />
      );
    if (isLoading)
      return (
        <div role="status" aria-label="Loading appointments" className="surface divide-y">
          {Array.from({ length: 7 }, (_, index) => (
            <div key={index} className="flex items-center gap-4 px-4 py-4">
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      );
    if (dayAppointments.length === 0)
      return isFiltered ? (
        <EmptyState
          icon={CalendarIcon}
          className="surface"
          title="No appointment matches"
          description="Check the name or MRN, or clear the filters."
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('all');
              }}
            >
              Clear search and filters
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={CalendarIcon}
          className="surface"
          title="No appointments on this day"
          description="Choose another day, or schedule one."
        />
      );

    // The line that says where the day has got to: above the first visit that is still ahead.
    const now = format(new Date(), 'HH:mm');
    const nextId = isToday(selectedDate)
      ? dayAppointments.find((apt) => formatClock(apt.scheduled_time) >= now)?.id
      : undefined;

    return (
      <div data-testid="appointments-list" className="space-y-6">
        {PARTS_OF_DAY.map(({ label, from, to }) => {
          const rows = dayAppointments.filter((apt) => {
            const hour = parseInt(apt.scheduled_time, 10);
            return hour >= from && hour < to;
          });
          if (rows.length === 0) return null;
          return (
            <section key={label} aria-labelledby={`appointments-${label}`} className="space-y-2">
              <h3
                id={`appointments-${label}`}
                className="text-sm font-medium text-muted-foreground"
              >
                {label} <span className="tabular-nums">({rows.length})</span>
              </h3>
              <ul className="surface divide-y">
                {rows.map((appointment) => (
                  <Fragment key={appointment.id}>
                    {appointment.id === nextId && (
                      <li className="flex items-center gap-4 bg-primary-subtle px-4 py-1.5 text-xs font-semibold text-primary">
                        <span className="w-12 shrink-0 tabular-nums">{now}</span>
                        Now
                      </li>
                    )}
                    {renderRow(appointment)}
                  </Fragment>
                ))}
              </ul>
            </section>
          );
        })}
        {totalPages > 1 && (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={goToPage}
            onPrevious={prevPage}
            onNext={nextPage}
            pageSize={pageSize}
            totalCount={totalCount}
          />
        )}
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Appointments"
          description={summary}
          actions={
            <Button onClick={() => setIsScheduleModalOpen(true)}>
              <Plus />
              Schedule appointment
            </Button>
          }
        />

        <div className="flex flex-wrap items-center gap-3">
          <SearchField
            label="Search by patient name or MRN"
            placeholder="Search by patient name or MRN"
            className="min-w-0 flex-1 basis-60"
            value={searchTerm}
            onChange={setSearchTerm}
          />
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger
              className="min-w-0 flex-1 basis-40 sm:max-w-48"
              aria-label="Filter by appointment status"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {appointmentStatus(status).label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <SegmentedControl
            label="View"
            value={viewMode}
            onValueChange={setViewMode}
            options={[
              { value: 'list', label: 'List' },
              { value: 'calendar', label: 'Calendar' },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">{format(selectedDate, 'EEEE d MMM yyyy')}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {!isToday(selectedDate) && (
              <Button variant="ghost" onClick={() => setSelectedDate(new Date())}>
                Today
              </Button>
            )}
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous day"
              onClick={() => moveDay(-1)}
            >
              <ChevronLeft />
            </Button>
            <Input
              type="date"
              aria-label="Appointment date"
              className="w-40"
              value={dateString}
              onChange={(event) => {
                if (event.target.value) {
                  setSelectedDate(parseISO(event.target.value));
                }
              }}
            />
            <Button variant="outline" size="icon" aria-label="Next day" onClick={() => moveDay(1)}>
              <ChevronRight />
            </Button>
          </div>
        </div>

        {viewMode === 'list' ? (
          renderDay()
        ) : (
          <div className="grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)]">
            <div className="surface h-fit max-w-full overflow-x-auto p-4">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={(date) => date && setSelectedDate(date)}
                className="p-0"
                modifiers={{
                  hasAppointments: (date) =>
                    appointments.some((apt) => isSameDay(parseISO(apt.scheduled_date), date)),
                }}
                modifiersClassNames={{ hasAppointments: 'font-semibold underline' }}
              />
            </div>
            <div className="min-w-0">{renderDay()}</div>
          </div>
        )}
      </div>

      <ScheduleAppointmentModal
        open={isScheduleModalOpen}
        onOpenChange={setIsScheduleModalOpen}
        selectedDate={selectedDate}
      />

      <ConfirmDestructiveAction
        open={!!cancelling}
        onOpenChange={(open) => !open && setCancelling(null)}
        title="Cancel this appointment?"
        description={
          cancelling && (
            <>
              <p>
                {nameOf(cancelling)}&apos;s appointment at {formatClock(cancelling.scheduled_time)}{' '}
                will be marked as cancelled and removed from the queue.
              </p>
              <p>The reason is saved in the audit history.</p>
            </>
          )
        }
        confirmLabel="Cancel appointment"
        onConfirm={async (reason) => {
          if (cancelling) await handleCancel(cancelling.id, reason);
        }}
      />

      <Dialog open={!!historyOf} onOpenChange={(open) => !open && setHistoryOf(null)}>
        <DialogContent className="sm:max-w-3xl">
          {historyOf && (
            <>
              <DialogHeader>
                <DialogTitle>Appointment history</DialogTitle>
                <DialogDescription>
                  {nameOf(historyOf)}, {formatDay(historyOf.scheduled_date)} at{' '}
                  {formatClock(historyOf.scheduled_time)}
                </DialogDescription>
              </DialogHeader>
              {hasRecentAmendment(historyOf.id) && (
                <p className="flex gap-2 rounded-xl border border-warning-border bg-warning-subtle p-4 text-sm">
                  <AlertTriangle
                    className="mt-0.5 size-4 shrink-0 text-warning"
                    aria-hidden="true"
                  />
                  Appointment was recently rescheduled or cancelled
                </p>
              )}
              <AuditTimeline recordId={historyOf.id} recordType="appointment" />
              <DialogFooter>
                <Button variant="outline" onClick={() => setHistoryOf(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
