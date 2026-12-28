import { useState } from 'react';
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { CalendarClock, ChevronLeft, ChevronRight, Plus } from 'lucide-react';

import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { DataError } from '@/components/common/DataStatus';
import { formatClock, formatDay } from '@/components/patients/patientFormat';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAppointments, useUpdateAppointment } from '@/lib/hooks/appointments';
import { cn } from '@/lib/utils';

interface Appointment {
  id: string;
  patient_id: string;
  doctor_id: string | null;
  scheduled_date: string;
  scheduled_time: string;
  appointment_type: string;
  status: string;
  priority?: string;
  patient?: {
    first_name: string;
    last_name: string;
    mrn: string;
  };
  doctor?: {
    first_name: string;
    last_name: string;
  };
}

interface AppointmentCalendarViewProps {
  onNewAppointment?: () => void;
  onAppointmentClick?: (appointment: Appointment) => void;
}

type View = 'month' | 'week' | 'day';

const VIEWS: { value: View; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
];

const STEP = { month: addMonths, week: addWeeks, day: addDays };

const patientName = (appointment: Appointment) =>
  appointment.patient
    ? `${appointment.patient.first_name} ${appointment.patient.last_name}`
    : 'Patient name not available';

const doctorName = (appointment: Appointment) =>
  appointment.doctor
    ? `Dr. ${appointment.doctor.first_name} ${appointment.doctor.last_name}`
    : 'No doctor yet';

const isRaised = (priority?: string) => !!priority && !['normal', 'routine'].includes(priority);

export function AppointmentCalendarView({
  onNewAppointment,
  onAppointmentClick,
}: AppointmentCalendarViewProps) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState<View>('month');
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);

  const [cancelOpen, setCancelOpen] = useState(false);
  const updateAppointment = useUpdateAppointment();

  // Reschedule and Edit have no implementation yet, so they are not rendered (UX-03).
  // Cancel goes through the same mutation as the appointments list, with a reason.
  const confirmCancel = async (reason: string) => {
    if (!selectedAppointment) return;
    await updateAppointment.mutateAsync({
      id: selectedAppointment.id,
      status: 'cancelled',
      cancellationReason: reason,
    });
    setCancelOpen(false);
    setSelectedAppointment(null);
  };

  const { data: appointments, isError, refetch } = useAppointments();
  const booked = (appointments ?? []).filter((apt) => apt.status === 'scheduled') as Appointment[];

  const range = {
    month: { start: startOfMonth(currentDate), end: endOfMonth(currentDate) },
    week: { start: startOfWeek(currentDate), end: endOfWeek(currentDate) },
    day: { start: currentDate, end: currentDate },
  }[view];
  const rangeDays = eachDayOfInterval(range);

  const rangeTitle = {
    month: format(currentDate, 'MMMM yyyy'),
    week: `${format(range.start, 'd MMM')} to ${format(range.end, 'd MMM yyyy')}`,
    day: format(currentDate, 'EEEE, d MMM yyyy'),
  }[view];

  const onDay = (date: Date, list = booked) =>
    list.filter((apt) => isSameDay(parseISO(apt.scheduled_date), date));

  const handleAppointmentClick = (appointment: Appointment) => {
    setSelectedAppointment(appointment);
    onAppointmentClick?.(appointment);
  };

  const renderEntry = (appointment: Appointment) => (
    <button
      key={appointment.id}
      type="button"
      className="block w-full rounded-md bg-accent px-2 py-1 text-left text-xs transition-colors duration-press hover:bg-primary-subtle"
      onClick={() => handleAppointmentClick(appointment)}
    >
      <span className="font-semibold tabular-nums">{formatClock(appointment.scheduled_time)}</span>{' '}
      <span className="break-words">{patientName(appointment)}</span>
      {isRaised(appointment.priority) && (
        <span className="mt-1 block">
          <PriorityBadge priority={appointment.priority} />
        </span>
      )}
    </button>
  );

  const renderAgenda = () => {
    const days = rangeDays
      .map((day) => ({ day, list: onDay(day) }))
      .filter(({ list }) => list.length > 0);
    if (days.length === 0)
      return (
        <EmptyState
          icon={CalendarClock}
          className="surface"
          title={`Nothing booked this ${view}`}
          description="Only visits that are still booked appear here."
        />
      );
    return (
      <div className="space-y-4">
        {days.map(({ day, list }) => (
          <section key={day.toISOString()} className="space-y-2">
            <h3 className="text-sm font-semibold">
              {isToday(day) && 'Today, '}
              {format(day, 'EEE d MMM')}
            </h3>
            <ul className="surface divide-y">
              {list.map((appointment) => (
                <li key={appointment.id}>
                  <button
                    type="button"
                    className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-sm transition-colors duration-press hover:bg-accent"
                    onClick={() => handleAppointmentClick(appointment)}
                  >
                    <span className="font-semibold tabular-nums">
                      {formatClock(appointment.scheduled_time)}
                    </span>
                    <span className="min-w-0 flex-1 basis-40">
                      <span className="block break-words font-medium">
                        {patientName(appointment)}
                      </span>
                      <span className="block break-words text-muted-foreground">
                        {appointment.appointment_type}, {doctorName(appointment)}
                      </span>
                    </span>
                    {isRaised(appointment.priority) && (
                      <PriorityBadge priority={appointment.priority} />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  };

  const renderMonth = () => (
    <div className="surface grid grid-cols-7 gap-px overflow-hidden bg-border">
      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
        <p key={day} className="bg-card px-2 py-2 text-xs font-medium text-muted-foreground">
          {day}
        </p>
      ))}
      {eachDayOfInterval({ start: startOfWeek(range.start), end: endOfWeek(range.end) }).map(
        (day) => {
          const list = onDay(day);
          return (
            <div
              key={day.toISOString()}
              className={cn(
                'min-h-24 min-w-0 space-y-1 p-1.5',
                isSameMonth(day, currentDate) ? 'bg-card' : 'bg-muted text-muted-foreground'
              )}
            >
              <p className="text-xs tabular-nums">
                <span
                  className={cn(
                    'inline-flex size-6 items-center justify-center rounded-full',
                    isToday(day) && 'bg-primary font-semibold text-primary-foreground'
                  )}
                >
                  {format(day, 'd')}
                </span>
                {isToday(day) && <span className="sr-only"> (today)</span>}
              </p>
              {list.slice(0, 3).map(renderEntry)}
              {list.length > 3 && (
                <button
                  type="button"
                  className="rounded px-2 text-xs text-muted-foreground hover:underline"
                  onClick={() => {
                    setCurrentDate(day);
                    setView('day');
                  }}
                >
                  {list.length - 3} more
                  <span className="sr-only"> on {format(day, 'd MMM')}</span>
                </button>
              )}
            </div>
          );
        }
      )}
    </div>
  );

  const renderWeek = () => {
    const inWeek = booked.filter((apt) =>
      rangeDays.some((day) => isSameDay(parseISO(apt.scheduled_date), day))
    );
    const rows = Array.from(new Map(inWeek.map((apt) => [apt.doctor_id, doctorName(apt)])));
    if (rows.length === 0) return renderAgenda();
    return (
      <div className="surface overflow-hidden">
        <Table scrollLabel="Appointments this week, by doctor">
          <TableHeader>
            <TableRow>
              <TableHead>Doctor</TableHead>
              {rangeDays.map((day) => (
                <TableHead
                  key={day.toISOString()}
                  className={cn(isToday(day) && 'text-foreground')}
                >
                  {format(day, 'EEE d')}
                  {isToday(day) && <span className="sr-only"> (today)</span>}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(([doctorId, name]) => (
              <TableRow key={doctorId ?? 'none'}>
                <TableCell className="align-top font-medium">{name}</TableCell>
                {rangeDays.map((day) => (
                  <TableCell key={day.toISOString()} className="min-w-28 space-y-1 align-top">
                    {onDay(
                      day,
                      inWeek.filter((apt) => apt.doctor_id === doctorId)
                    ).map(renderEntry)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  };

  const renderCalendar = () => {
    if (isError) return <DataError resource="appointments" onRetry={() => void refetch()} />;
    if (!appointments)
      return (
        <Skeleton role="status" aria-label="Loading appointments" className="h-96 rounded-xl" />
      );
    if (view === 'day') return renderAgenda();
    return (
      <>
        <div className="md:hidden">{renderAgenda()}</div>
        <div className="hidden md:block">{view === 'month' ? renderMonth() : renderWeek()}</div>
      </>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label={`Previous ${view}`}
            onClick={() => setCurrentDate((date) => STEP[view](date, -1))}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={`Next ${view}`}
            onClick={() => setCurrentDate((date) => STEP[view](date, 1))}
          >
            <ChevronRight />
          </Button>
          <h2 aria-live="polite" className="text-base font-semibold">
            {rangeTitle}
          </h2>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <SegmentedControl
            label="Calendar view"
            value={view}
            onValueChange={setView}
            options={VIEWS}
          />
          {onNewAppointment && (
            <Button variant="outline" onClick={onNewAppointment}>
              <Plus />
              New appointment
            </Button>
          )}
        </div>
      </div>

      {renderCalendar()}

      <Dialog open={!!selectedAppointment} onOpenChange={() => setSelectedAppointment(null)}>
        <DialogContent>
          {selectedAppointment && (
            <>
              <DialogHeader>
                <DialogTitle>{patientName(selectedAppointment)}</DialogTitle>
                <DialogDescription>
                  MRN <span className="identifier">{selectedAppointment.patient?.mrn}</span>
                </DialogDescription>
              </DialogHeader>
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                {[
                  { label: 'Date', value: formatDay(selectedAppointment.scheduled_date) },
                  { label: 'Time', value: formatClock(selectedAppointment.scheduled_time) },
                  { label: 'Doctor', value: doctorName(selectedAppointment) },
                  { label: 'Appointment type', value: selectedAppointment.appointment_type },
                ].map(({ label, value }) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="break-words font-medium">{value}</dd>
                  </div>
                ))}
                {selectedAppointment.priority && (
                  <div>
                    <dt className="text-muted-foreground">Priority</dt>
                    <dd>
                      <PriorityBadge priority={selectedAppointment.priority} />
                    </dd>
                  </div>
                )}
              </dl>
              <DialogFooter>
                <Button variant="outline" onClick={() => setCancelOpen(true)}>
                  Cancel appointment
                </Button>
              </DialogFooter>
              <ConfirmDestructiveAction
                open={cancelOpen}
                onOpenChange={setCancelOpen}
                title="Cancel this appointment?"
                description={
                  <p>
                    {patientName(selectedAppointment)}'s appointment on{' '}
                    {formatDay(selectedAppointment.scheduled_date)} at{' '}
                    {formatClock(selectedAppointment.scheduled_time)} will be cancelled. The reason
                    is saved in the audit history.
                  </p>
                }
                confirmLabel="Cancel appointment"
                isPending={updateAppointment.isPending}
                onConfirm={confirmCancel}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
