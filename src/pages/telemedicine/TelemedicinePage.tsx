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
import { useAppointments } from '@/lib/hooks/appointments';
import { usePatients } from '@/lib/hooks/patients';
import { format, parseISO, isToday } from 'date-fns';

type Appointment = NonNullable<ReturnType<typeof useAppointments>['data']>[number];

const STATUS: Record<
  string,
  { label: string; variant: 'success' | 'info' | 'secondary' | 'outline' }
> = {
  scheduled: { label: 'Scheduled', variant: 'secondary' },
  checked_in: { label: 'Ready', variant: 'success' },
  in_progress: { label: 'In Progress', variant: 'info' },
  completed: { label: 'Completed', variant: 'outline' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
};

const isOver = (appointment: Appointment) =>
  appointment.status === 'completed' || appointment.status === 'cancelled';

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
  const [selectedPatient, setSelectedPatient] = useState<any>(null);
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
  const [isPatientPickerOpen, setIsPatientPickerOpen] = useState(false);
  const [pickerPatientId, setPickerPatientId] = useState<string>('');
  const [pickerError, setPickerError] = useState(false);

  const { data: appointments, isLoading, isError, refetch } = useAppointments();
  const {
    data: patientsData,
    isLoading: patientsLoading,
    isError: patientsFailed,
    refetch: refetchPatients,
  } = usePatients();
  const patients = Array.isArray(patientsData)
    ? patientsData
    : (patientsData as any)?.patients || [];

  // Filter for telemedicine appointments
  const telemedicineAppointments =
    appointments?.filter(
      (apt) =>
        apt.appointment_type?.toLowerCase().includes('telemedicine') ||
        apt.appointment_type?.toLowerCase().includes('video') ||
        apt.appointment_type?.toLowerCase().includes('virtual')
    ) || [];

  const todayAppointments = telemedicineAppointments.filter((apt) =>
    isToday(parseISO(apt.scheduled_date))
  );

  const filteredAppointments = telemedicineAppointments
    .filter((apt) => {
      const patientName = `${apt.patient?.first_name} ${apt.patient?.last_name}`.toLowerCase();
      return (
        patientName.includes(searchTerm.toLowerCase()) ||
        apt.patient?.mrn?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    })
    .sort(byUrgency);

  const handleStartCall = (appointment: any) => {
    setSelectedPatient(appointment.patient);
    setIsVideoModalOpen(true);
  };

  const handleStartNewCall = () => {
    setPickerPatientId('');
    setPickerError(false);
    setIsPatientPickerOpen(true);
  };

  const handleConfirmPatientPick = () => {
    const patient = patients.find((p: any) => p.id === pickerPatientId);
    if (!patient) {
      setPickerError(true);
      return;
    }
    setSelectedPatient(patient);
    setIsPatientPickerOpen(false);
    setIsVideoModalOpen(true);
  };

  const countByStatus = (list: Appointment[], status: string) =>
    list.filter((apt) => apt.status === status).length;
  const readyCount = countByStatus(telemedicineAppointments, 'checked_in');
  const figures = [
    { label: 'Ready to join', value: readyCount, hint: 'patients waiting' },
    { label: "Today's sessions", value: todayAppointments.length },
    { label: 'Upcoming', value: countByStatus(telemedicineAppointments, 'scheduled') },
    { label: 'Completed today', value: countByStatus(todayAppointments, 'completed') },
  ];

  const patientName = (appointment: Appointment) =>
    `${appointment.patient?.first_name ?? ''} ${appointment.patient?.last_name ?? ''}`.trim() ||
    'Unknown Patient';
  const when = (appointment: Appointment) =>
    `${format(parseISO(appointment.scheduled_date), 'd MMM yyyy')}, ${appointment.scheduled_time?.slice(0, 5)}`;
  const statusBadge = (appointment: Appointment) => {
    const status = STATUS[appointment.status || 'scheduled'];
    return (
      <Badge variant={status?.variant ?? 'secondary'}>{status?.label ?? appointment.status}</Badge>
    );
  };
  const joinButton = (appointment: Appointment) =>
    !isOver(appointment) && (
      <Button
        size="sm"
        variant={appointment.status === 'checked_in' ? 'default' : 'outline'}
        onClick={() => handleStartCall(appointment)}
      >
        Join Call
        <span className="sr-only"> for {patientName(appointment)}</span>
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
                : `${todayAppointments.length} today, ${readyCount} ready to join`
          }
          actions={<Button onClick={handleStartNewCall}>Start New Call</Button>}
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
          ) : filteredAppointments.length === 0 ? (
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
                title="No telemedicine appointments"
                description="Video appointments appear here once they are booked. You can also call a patient now."
                action={
                  <Button variant="outline" size="sm" onClick={handleStartNewCall}>
                    Call a patient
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
                      <TableHead>Type</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAppointments.map((appointment) => (
                      <TableRow key={appointment.id}>
                        <TableCell>
                          <span className="font-medium">{patientName(appointment)}</span>
                          <span className="identifier block text-muted-foreground">
                            {appointment.patient?.mrn || 'No MRN'}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{when(appointment)}</TableCell>
                        <TableCell className="first-letter:uppercase">
                          {appointment.appointment_type}
                        </TableCell>
                        <TableCell>{statusBadge(appointment)}</TableCell>
                        <TableCell className="text-right">{joinButton(appointment)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <TableCardList>
                {filteredAppointments.map((appointment) => (
                  <TableCard
                    key={appointment.id}
                    title={
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        {patientName(appointment)}
                        {statusBadge(appointment)}
                      </span>
                    }
                    fields={[
                      { label: 'Date and time', value: when(appointment) },
                      {
                        label: 'MRN',
                        value: (
                          <span className="identifier">{appointment.patient?.mrn || 'No MRN'}</span>
                        ),
                      },
                      {
                        label: 'Type',
                        value: (
                          <span className="block first-letter:uppercase">
                            {appointment.appointment_type}
                          </span>
                        ),
                      },
                    ]}
                    actions={joinButton(appointment)}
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
              hint={isLoading || isError ? undefined : figure.hint}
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

      <VideoCallModal
        open={isVideoModalOpen}
        onOpenChange={setIsVideoModalOpen}
        patient={selectedPatient}
      />

      {/* Patient picker for ad-hoc calls */}
      <Dialog open={isPatientPickerOpen} onOpenChange={setIsPatientPickerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Select a Patient</DialogTitle>
            <DialogDescription>Start a video call without an appointment.</DialogDescription>
          </DialogHeader>
          {patientsFailed ? (
            <DataError resource="patients" onRetry={() => refetchPatients()} />
          ) : (
            <div className="space-y-2">
              <Label htmlFor="call-patient">Patient</Label>
              {patientsLoading ? (
                <Skeleton role="status" aria-label="Loading patients" className="h-9 w-full" />
              ) : (
                <Combobox
                  id="call-patient"
                  options={patients.map((p: any) => ({
                    value: p.id,
                    label: `${p.first_name} ${p.last_name}`,
                    detail: p.mrn,
                  }))}
                  value={pickerPatientId}
                  onValueChange={(value) => {
                    setPickerPatientId(value);
                    setPickerError(false);
                  }}
                  placeholder="Choose a patient"
                  searchPlaceholder="Name or MRN"
                  aria-invalid={pickerError}
                  aria-describedby={pickerError ? 'call-patient-error' : undefined}
                />
              )}
              {pickerError && (
                <p
                  id="call-patient-error"
                  role="alert"
                  className="text-sm font-medium text-destructive"
                >
                  Choose a patient to start the call.
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsPatientPickerOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmPatientPick}>Start Call</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
