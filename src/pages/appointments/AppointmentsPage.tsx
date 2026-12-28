import { Fragment, useEffect, useRef, useState } from 'react';
import { addDays, format, isToday, parseISO } from 'date-fns';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Plus,
} from 'lucide-react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { AuditTimeline } from '@/components/audit/AuditTimeline';
import { AppointmentCalendar } from '@/components/appointments/AppointmentCalendar';
import {
  ScheduleAppointmentModal,
  type BookingPatient,
} from '@/components/appointments/ScheduleAppointmentModal';
import { appointmentStatus } from '@/components/appointments/appointmentStatus';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { DataError } from '@/components/common/DataStatus';
import { PatientFacts } from '@/components/patients/PatientSearch';
import { SearchField } from '@/components/patients/SearchField';
import { formatClock, formatDay, fullName } from '@/components/patients/patientFormat';
import { PatientCheckInModal } from '@/components/receptionist/PatientCheckInModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { phoneDigits } from '@/lib/format/phone';
import {
  localDay,
  useAppointmentDay,
  useAppointments,
  useAppointmentsRealtime,
  useUpdateAppointment,
  type Appointment,
} from '@/lib/hooks/appointments';
import { usePatient } from '@/lib/hooks/patients';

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
  (appointment.patient && fullName(appointment.patient)) || 'Unknown patient';

/** Which dialog is open, and for whom. */
type Task =
  | { name: 'book'; patient?: BookingPatient }
  | { name: 'move' | 'checkIn' | 'cancel' | 'noShow' | 'history'; appointment: Appointment };

export default function AppointmentsPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // Enable realtime updates
  useAppointmentsRealtime();

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [task, setTask] = useState<Task | null>(null);

  // Global search links to one appointment. Open the day it is on, once.
  const linkedId = searchParams.get('id');
  const { data: linkedDay } = useAppointmentDay(linkedId);
  const openedLink = useRef<string | null>(null);
  useEffect(() => {
    if (!linkedDay || openedLink.current === linkedId) return;
    openedLink.current = linkedId;
    setSelectedDate(parseISO(linkedDay));
  }, [linkedDay, linkedId]);

  // Another page can send a patient along: the booking opens on them.
  const carriedPatientId = (location.state as { patientId?: string } | null)?.patientId;
  const { data: carriedPatient } = usePatient(carriedPatientId);
  const openedPatient = useRef<string | null>(null);
  useEffect(() => {
    if (!carriedPatient || openedPatient.current === carriedPatient.id) return;
    openedPatient.current = carriedPatient.id;
    setTask({ name: 'book', patient: carriedPatient });
  }, [carriedPatient]);

  const dateString = localDay(selectedDate);
  const dayQuery = useAppointments(dateString);
  const appointments = dayQuery.data;
  const updateAppointment = useUpdateAppointment();

  const words = searchTerm.toLowerCase().split(' ').filter(Boolean);
  const digits = phoneDigits(searchTerm);
  const isMatch = (appointment: Appointment) => {
    if (statusFilter !== 'all' && appointment.status !== statusFilter) return false;
    if (digits.length >= 4 && phoneDigits(appointment.patient?.phone).includes(digits)) return true;
    const text = `${nameOf(appointment)} ${appointment.patient?.mrn ?? ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const isFiltered = searchTerm.trim() !== '' || statusFilter !== 'all';
  const dayAppointments = (appointments ?? []).filter(isMatch);
  const count = (status: string) =>
    appointments?.filter((appointment) => appointment.status === status).length ?? 0;

  const summary =
    !appointments?.length || dayQuery.isError
      ? undefined
      : `${count('scheduled')} still to arrive, ${count('checked_in')} checked in, ${count('completed')} completed`;

  const close = (open: boolean) => !open && setTask(null);
  const moveDay = (days: number) => setSelectedDate((current) => addDays(current, days));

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
            {appointment.doctor ? `Dr ${fullName(appointment.doctor)}` : 'No doctor yet'}
            {`, ${appointment.reason_for_visit || appointment.appointment_type}`}
          </p>
          {appointment.patient && <PatientFacts patient={appointment.patient} />}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {appointment.queue_number && (
            <span className="font-semibold tabular-nums">
              <span className="sr-only">Queue number </span>#{appointment.queue_number}
            </span>
          )}
          <Badge variant={status.variant}>{status.label}</Badge>
          {appointment.status === 'scheduled' && isToday(selectedDate) && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setTask({ name: 'checkIn', appointment })}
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
              {appointment.status === 'scheduled' && (
                <DropdownMenuItem onSelect={() => setTask({ name: 'move', appointment })}>
                  Change day or time
                </DropdownMenuItem>
              )}
              {appointment.status === 'scheduled' && dateString <= localDay() && (
                <DropdownMenuItem onSelect={() => setTask({ name: 'noShow', appointment })}>
                  Did not come
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setTask({ name: 'history', appointment })}>
                View history
              </DropdownMenuItem>
              {appointment.status === 'scheduled' && (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() => setTask({ name: 'cancel', appointment })}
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
    if (dayQuery.isError)
      return <DataError resource="appointments" onRetry={() => void dayQuery.refetch()} />;
    if (!appointments)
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
          description="Only this day is searched. Check the name, or clear the filters."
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
          description="Choose another day, or book one."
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
            <Button onClick={() => setTask({ name: 'book' })}>
              <Plus />
              Book appointment
            </Button>
          }
        />

        <SegmentedControl
          label="View"
          value={viewMode}
          onValueChange={setViewMode}
          options={[
            { value: 'list', label: 'Day' },
            { value: 'calendar', label: 'Calendar' },
          ]}
        />

        {viewMode === 'calendar' ? (
          <AppointmentCalendar
            day={selectedDate}
            onOpenDay={(day) => {
              setSelectedDate(day);
              setViewMode('list');
            }}
          />
        ) : (
          <>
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
                    if (event.target.value) setSelectedDate(parseISO(event.target.value));
                  }}
                />
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Next day"
                  onClick={() => moveDay(1)}
                >
                  <ChevronRight />
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <SearchField
                label="Search this day by name, MRN or phone"
                placeholder="Search this day by name, MRN or phone"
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
            </div>
            {renderDay()}
          </>
        )}
      </div>

      <ScheduleAppointmentModal
        open={task?.name === 'book' || task?.name === 'move'}
        onOpenChange={close}
        selectedDate={selectedDate}
        patient={
          task?.name === 'book'
            ? task.patient
            : task?.name === 'move'
              ? (task.appointment.patient as BookingPatient | undefined)
              : undefined
        }
        appointment={task?.name === 'move' ? task.appointment : undefined}
      />

      <PatientCheckInModal
        open={task?.name === 'checkIn'}
        onOpenChange={close}
        patientId={task?.name === 'checkIn' ? task.appointment.patient_id : undefined}
        appointmentId={task?.name === 'checkIn' ? task.appointment.id : undefined}
        onBook={(patient) => setTask({ name: 'book', patient })}
      />

      <ConfirmDestructiveAction
        open={task?.name === 'cancel'}
        onOpenChange={close}
        title="Cancel this appointment?"
        description={
          task?.name === 'cancel' && (
            <p>
              {nameOf(task.appointment)}, {formatDay(task.appointment.scheduled_date)} at{' '}
              {formatClock(task.appointment.scheduled_time)}. The time is free again, and the
              patient gets a message in the portal if they use it.
            </p>
          )
        }
        confirmLabel="Cancel appointment"
        onConfirm={async (reason) => {
          // Rejects when the update fails, so the confirmation stays open with the reason.
          if (task?.name === 'cancel')
            await updateAppointment.mutateAsync({
              id: task.appointment.id,
              status: 'cancelled',
              cancellationReason: reason,
            });
        }}
      />

      <Dialog open={task?.name === 'noShow'} onOpenChange={close}>
        <DialogContent>
          {task?.name === 'noShow' && (
            <>
              <DialogHeader>
                <DialogTitle>Mark {nameOf(task.appointment)} as not come?</DialogTitle>
                <DialogDescription>
                  Booked at {formatClock(task.appointment.scheduled_time)}. If they still arrive,
                  check them in as a walk-in.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setTask(null)}>
                  Keep the booking
                </Button>
                <Button
                  loading={updateAppointment.isPending}
                  onClick={() =>
                    updateAppointment.mutate(
                      { id: task.appointment.id, status: 'no_show' },
                      { onSuccess: () => setTask(null) }
                    )
                  }
                >
                  Did not come
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={task?.name === 'history'} onOpenChange={close}>
        <DialogContent className="sm:max-w-3xl">
          {task?.name === 'history' && (
            <>
              <DialogHeader>
                <DialogTitle>Appointment history</DialogTitle>
                <DialogDescription>
                  {nameOf(task.appointment)}, {formatDay(task.appointment.scheduled_date)} at{' '}
                  {formatClock(task.appointment.scheduled_time)}
                </DialogDescription>
              </DialogHeader>
              <AuditTimeline recordId={task.appointment.id} recordType="appointment" />
              <DialogFooter>
                <Button variant="outline" onClick={() => setTask(null)}>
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
