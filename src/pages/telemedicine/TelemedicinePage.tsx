import { useState } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton, SkeletonTable } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Search, SearchX, Video } from 'lucide-react';
import { VideoCallModal } from '@/components/telemedicine/VideoCallModal';
import { isVideoVisit } from '@/components/telemedicine/videoVisit';
import { formatClock, formatDay, fullName } from '@/components/patients/patientFormat';
import { localDay, useAppointments, type Appointment } from '@/lib/hooks/appointments';
import { addDays } from 'date-fns';
import { Link } from 'react-router-dom';

/** A visit whose patient could be read: somebody to call. */
type Visit = Appointment & { patient: NonNullable<Appointment['patient']> };

const DAYS_AHEAD = 30;

const STATUS: Record<
  string,
  { label: string; variant: 'success' | 'info' | 'secondary' | 'outline' }
> = {
  scheduled: { label: 'Scheduled', variant: 'secondary' },
  pending_confirmation: { label: 'Not confirmed', variant: 'secondary' },
  checked_in: { label: 'Ready', variant: 'success' },
  in_progress: { label: 'In progress', variant: 'info' },
  completed: { label: 'Completed', variant: 'outline' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
  no_show: { label: 'Did not come', variant: 'outline' },
};

const isOver = ({ status }: Appointment) => ['completed', 'cancelled', 'no_show'].includes(status);
const isVideo = ({ appointment_type }: Appointment) => isVideoVisit(appointment_type);

/** Who can be joined now, then what comes next, then what is over (latest first). */
function byUrgency(a: Appointment, b: Appointment) {
  const rank = (apt: Appointment) =>
    isOver(apt) ? 2 : apt.status === 'checked_in' || apt.status === 'in_progress' ? 0 : 1;
  const at = (apt: Appointment) => `${apt.scheduled_date} ${apt.scheduled_time}`;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  return isOver(a) ? at(b).localeCompare(at(a)) : at(a).localeCompare(at(b));
}

export default function TelemedicinePage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [calling, setCalling] = useState<Visit | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickedId, setPickedId] = useState('');
  const [pickerError, setPickerError] = useState(false);

  const today = localDay();
  const { data, isLoading, isError, refetch } = useAppointments({
    from: today,
    to: localDay(addDays(new Date(), DAYS_AHEAD)),
  });
  const visits = (data ?? []).filter((visit): visit is Visit => !!visit.patient);
  const sessions = visits.filter(isVideo);
  const todaysSessions = sessions.filter((visit) => visit.scheduled_date === today);
  // The patient's page listens for a call on every visit from today on, whatever its kind.
  const otherVisits = visits.filter((visit) => !isVideo(visit) && !isOver(visit));

  const words = searchTerm.toLowerCase().split(' ').filter(Boolean);
  const shown = sessions
    .filter(({ patient }) => {
      const text = `${fullName(patient)} ${patient.mrn}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort(byUrgency);

  const openPicker = () => {
    setPickedId('');
    setPickerError(false);
    setIsPickerOpen(true);
  };

  const callPicked = () => {
    const visit = otherVisits.find(({ id }) => id === pickedId);
    if (!visit) {
      setPickerError(true);
      return;
    }
    setIsPickerOpen(false);
    setCalling(visit);
  };

  const countOf = (list: Visit[], status: string) =>
    list.filter((visit) => visit.status === status).length;
  const readyCount = countOf(todaysSessions, 'checked_in');
  const figures = [
    { label: 'Ready now', value: readyCount },
    { label: 'Today', value: todaysSessions.length },
    { label: 'Completed today', value: countOf(todaysSessions, 'completed') },
    {
      label: `Next ${DAYS_AHEAD} days`,
      value: sessions.filter((visit) => visit.scheduled_date > today && !isOver(visit)).length,
    },
  ];

  const when = (visit: Visit) =>
    `${formatDay(visit.scheduled_date)}, ${formatClock(visit.scheduled_time)}`;
  const doctorOf = (visit: Visit) =>
    visit.doctor ? `Dr. ${fullName(visit.doctor)}` : 'Any doctor';
  const statusBadge = (visit: Visit) => {
    const status = STATUS[visit.status];
    return <Badge variant={status?.variant ?? 'secondary'}>{status?.label ?? visit.status}</Badge>;
  };
  const callButton = (visit: Visit) =>
    !isOver(visit) && (
      <Button
        size="sm"
        variant={visit.status === 'checked_in' ? 'default' : 'outline'}
        onClick={() => setCalling(visit)}
      >
        Call
        <span className="sr-only"> {fullName(visit.patient)}</span>
      </Button>
    );

  return (
    <DashboardLayout>
      <div className="load-in-order space-y-6">
        <PageHeader
          title="Telemedicine"
          description={
            isLoading
              ? 'Loading sessions'
              : isError
                ? undefined
                : `${todaysSessions.length} today, ${readyCount} ready now`
          }
          actions={
            <Button variant="outline" onClick={openPicker}>
              Call another patient
            </Button>
          }
        />

        <section aria-label="Telemedicine sessions" className="space-y-4">
          <div className="relative sm:max-w-md">
            <Search
              className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search by patient name or MRN"
              placeholder="Search by patient name or MRN"
              className="pl-9"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {isError ? (
            <DataError resource="telemedicine sessions" onRetry={() => refetch()} />
          ) : isLoading ? (
            <div role="status" aria-label="Loading telemedicine sessions">
              <SkeletonTable rows={5} columns={5} />
            </div>
          ) : shown.length === 0 ? (
            searchTerm ? (
              <EmptyState
                className="surface"
                icon={SearchX}
                title="No sessions match"
                description={`No telemedicine session has a patient or MRN like "${searchTerm}".`}
                action={
                  <Button variant="outline" size="sm" onClick={() => setSearchTerm('')}>
                    Clear search
                  </Button>
                }
              />
            ) : (
              <EmptyState
                className="surface"
                icon={Video}
                title="No video visits booked"
                description={`Video visits of today and the next ${DAYS_AHEAD} days appear here. You can also call a patient who has any other visit booked.`}
                action={
                  <Button variant="outline" size="sm" onClick={openPicker}>
                    Call another patient
                  </Button>
                }
              />
            )
          ) : (
            <>
              <div className="surface hidden overflow-hidden md:block">
                <Table scrollLabel="Telemedicine sessions">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Patient</TableHead>
                      <TableHead>Date and time</TableHead>
                      <TableHead>Doctor</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((appointment) => (
                      <TableRow key={appointment.id}>
                        <TableCell>
                          <span className="font-medium">{fullName(appointment.patient)}</span>
                          <span className="identifier block text-muted-foreground">
                            {appointment.patient.mrn}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{when(appointment)}</TableCell>
                        <TableCell>{doctorOf(appointment)}</TableCell>
                        <TableCell>{statusBadge(appointment)}</TableCell>
                        <TableCell className="text-right">{callButton(appointment)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <TableCardList>
                {shown.map((appointment) => (
                  <TableCard
                    key={appointment.id}
                    title={
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        {fullName(appointment.patient)}
                        {statusBadge(appointment)}
                      </span>
                    }
                    fields={[
                      { label: 'Date and time', value: when(appointment) },
                      {
                        label: 'MRN',
                        value: <span className="identifier">{appointment.patient.mrn}</span>,
                      },
                      { label: 'Doctor', value: doctorOf(appointment) },
                    ]}
                    actions={callButton(appointment)}
                  />
                ))}
              </TableCardList>
            </>
          )}
        </section>

        <StatGroup>
          {figures.map((figure) => (
            <Stat
              key={figure.label}
              label={figure.label}
              value={
                <StatValue
                  isLoading={isLoading}
                  isError={isError}
                  value={figure.value}
                  resource={figure.label}
                />
              }
            />
          ))}
        </StatGroup>
      </div>

      {calling && <VideoCallModal appointment={calling} onClose={() => setCalling(null)} />}

      <Dialog open={isPickerOpen} onOpenChange={setIsPickerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Call another patient</DialogTitle>
            <DialogDescription>
              A patient can take a call when they have a visit booked for today or later, of any
              kind.
            </DialogDescription>
          </DialogHeader>
          {isError ? (
            <DataError resource="visits" onRetry={() => refetch()} />
          ) : (
            <div className="space-y-2">
              <Label htmlFor="call-visit">Patient and visit</Label>
              {isLoading ? (
                <Skeleton role="status" aria-label="Loading visits" className="h-9 w-full" />
              ) : (
                <Combobox
                  id="call-visit"
                  options={otherVisits.map((visit) => ({
                    value: visit.id,
                    label: fullName(visit.patient),
                    detail: `${visit.patient.mrn}, ${when(visit)}`,
                  }))}
                  value={pickedId}
                  onValueChange={(value) => {
                    setPickedId(value);
                    setPickerError(false);
                  }}
                  placeholder="Choose a patient"
                  searchPlaceholder="Name or MRN"
                  emptyMessage="No visit found."
                  aria-invalid={pickerError}
                  aria-describedby={pickerError ? 'call-visit-error' : undefined}
                />
              )}
              {pickerError && (
                <p
                  id="call-visit-error"
                  role="alert"
                  className="text-sm font-medium text-destructive"
                >
                  Choose a patient to call.
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                Not in the list?{' '}
                <Link to="/appointments" className="underline underline-offset-4">
                  Book a visit first
                </Link>
                .
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsPickerOpen(false)}>
              Cancel
            </Button>
            <Button onClick={callPicked}>Continue</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
