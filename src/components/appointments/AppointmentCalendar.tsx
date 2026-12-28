import { useState } from 'react';
import {
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { CalendarClock, ChevronLeft, ChevronRight } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { formatClock, fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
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
import { localDay, useAppointments, type Appointment } from '@/lib/hooks/appointments';
import { cn } from '@/lib/utils';

type View = 'week' | 'month';

const STEP = { month: addMonths, week: addWeeks };
const WEEK = { weekStartsOn: 1 } as const;

/** Cancelled visits and no-shows leave the time free, so they are not in the calendar. */
const isKept = (visit: Appointment) => visit.status !== 'cancelled' && visit.status !== 'no_show';

const doctorOf = (visit: Appointment) =>
  visit.doctor ? `Dr ${fullName(visit.doctor)}` : 'No doctor yet';

const patientOf = (visit: Appointment) =>
  (visit.patient && fullName(visit.patient)) || 'Name not available';

/** The month or the week at a glance. Pressing a day or a visit opens that day's list. */
export function AppointmentCalendar({
  day,
  onOpenDay,
}: {
  day: Date;
  onOpenDay: (day: Date) => void;
}) {
  const [current, setCurrent] = useState(day);
  const [view, setView] = useState<View>('week');

  const from = view === 'month' ? startOfMonth(current) : startOfWeek(current, WEEK);
  const to = view === 'month' ? endOfMonth(current) : endOfWeek(current, WEEK);
  // The month grid shows whole weeks, so it needs the days before the 1st and after the last too.
  const days = eachDayOfInterval({ start: startOfWeek(from, WEEK), end: endOfWeek(to, WEEK) });
  const { data, isError, refetch } = useAppointments({
    from: localDay(days[0]),
    to: localDay(days[days.length - 1]),
  });
  const visits = (data ?? []).filter(isKept);
  const onDay = (date: Date, list = visits) =>
    list.filter((visit) => visit.scheduled_date === localDay(date));

  const renderVisit = (visit: Appointment, date: Date) => (
    <button
      key={visit.id}
      type="button"
      className="block w-full rounded-md bg-accent px-2 py-1 text-left text-xs transition-colors duration-press hover:bg-primary-subtle"
      onClick={() => onOpenDay(date)}
    >
      <span className="font-semibold tabular-nums">{formatClock(visit.scheduled_time)}</span>{' '}
      <span className="break-words">{patientOf(visit)}</span>
    </button>
  );

  const renderDays = () => {
    const booked = days
      .filter((date) => view === 'week' || isSameMonth(date, current))
      .map((date) => ({ date, count: onDay(date).length }))
      .filter(({ count }) => count > 0);
    if (booked.length === 0)
      return (
        <EmptyState
          icon={CalendarClock}
          className="surface"
          title={`Nothing booked this ${view}`}
          description={`Look at another ${view}, or book an appointment.`}
        />
      );
    return (
      <ul className="surface divide-y">
        {booked.map(({ date, count }) => (
          <li key={date.toISOString()}>
            <button
              type="button"
              className="flex min-h-11 w-full items-center justify-between gap-4 px-4 py-2.5 text-left text-sm transition-colors duration-press hover:bg-accent focus-visible:-outline-offset-2"
              onClick={() => onOpenDay(date)}
            >
              <span className="font-medium">
                {isToday(date) && 'Today, '}
                {format(date, 'EEE d MMM')}
              </span>
              <span className="flex items-center gap-2 tabular-nums text-muted-foreground">
                {count} booked
                <ChevronRight className="size-4" aria-hidden="true" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    );
  };

  const renderMonth = () => (
    <div className="surface grid grid-cols-7 gap-px overflow-hidden bg-border">
      {days.slice(0, 7).map((date) => (
        <p
          key={date.toISOString()}
          className="bg-card px-2 py-2 text-xs font-medium text-muted-foreground"
        >
          {format(date, 'EEE')}
        </p>
      ))}
      {days.map((date) => {
        const list = onDay(date);
        return (
          <div
            key={date.toISOString()}
            className={cn(
              'min-h-24 min-w-0 space-y-1 p-1.5',
              isSameMonth(date, current) ? 'bg-card' : 'bg-muted text-muted-foreground'
            )}
          >
            <button
              type="button"
              aria-label={`Open ${format(date, 'd MMMM')}${isToday(date) ? ', today' : ''}`}
              className={cn(
                'inline-flex size-6 items-center justify-center rounded-full text-xs tabular-nums hover:bg-accent',
                isToday(date) && 'bg-primary font-semibold text-primary-foreground hover:bg-primary'
              )}
              onClick={() => onOpenDay(date)}
            >
              {format(date, 'd')}
            </button>
            {list.slice(0, 3).map((visit) => renderVisit(visit, date))}
            {list.length > 3 && (
              <button
                type="button"
                className="rounded px-2 text-xs text-muted-foreground hover:underline"
                onClick={() => onOpenDay(date)}
              >
                {list.length - 3} more<span className="sr-only"> on {format(date, 'd MMM')}</span>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );

  const renderWeek = () => {
    const doctors = Array.from(new Map(visits.map((visit) => [visit.doctor_id, doctorOf(visit)])));
    if (doctors.length === 0) return renderDays();
    return (
      <div className="surface overflow-hidden">
        <Table scrollLabel="Appointments this week, by doctor">
          <TableHeader>
            <TableRow>
              <TableHead>Doctor</TableHead>
              {days.map((date) => (
                <TableHead
                  key={date.toISOString()}
                  className={cn(isToday(date) && 'text-foreground')}
                >
                  {format(date, 'EEE d')}
                  {isToday(date) && <span className="sr-only"> (today)</span>}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {doctors.map(([doctorId, name]) => (
              <TableRow key={doctorId ?? 'none'}>
                <TableCell className="align-top font-medium">{name}</TableCell>
                {days.map((date) => (
                  <TableCell key={date.toISOString()} className="min-w-28 space-y-1 align-top">
                    {onDay(
                      date,
                      visits.filter((visit) => visit.doctor_id === doctorId)
                    ).map((visit) => renderVisit(visit, date))}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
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
            onClick={() => setCurrent((date) => STEP[view](date, -1))}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={`Next ${view}`}
            onClick={() => setCurrent((date) => STEP[view](date, 1))}
          >
            <ChevronRight />
          </Button>
          <h2 aria-live="polite" className="text-base font-semibold">
            {view === 'month'
              ? format(current, 'MMMM yyyy')
              : `${format(from, 'd MMM')} to ${format(to, 'd MMM yyyy')}`}
          </h2>
        </div>
        <SegmentedControl
          label="Show"
          value={view}
          onValueChange={setView}
          options={[
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
          ]}
        />
      </div>

      {isError ? (
        <DataError resource="appointments" onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton role="status" aria-label="Loading appointments" className="h-96 rounded-xl" />
      ) : (
        <>
          <div className="md:hidden">{renderDays()}</div>
          <div className="hidden md:block">{view === 'month' ? renderMonth() : renderWeek()}</div>
        </>
      )}
    </div>
  );
}
