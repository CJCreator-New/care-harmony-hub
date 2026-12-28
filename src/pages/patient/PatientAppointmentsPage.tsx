import { useState } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PageHeader } from '@/components/ui/page-header';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataError } from '@/components/common/DataStatus';
import { Calendar, Plus } from 'lucide-react';
import { usePatientAppointments } from '@/lib/hooks/patients';
import { usePatientAppointmentRequests, type AppointmentRequest } from '@/lib/hooks/appointments';
import { RequestAppointmentModal } from '@/components/patient/RequestAppointmentModal';
import { PatientStatusBadge, VisitSummary } from '@/components/patient/PatientRecordRows';
import {
  formatClock,
  formatDay,
  nextVisits,
  waitingRequests,
} from '@/components/patient/patientFormat';
import { NoAccess } from '@/components/patient/NoAccess';
import { hasNoAccess } from '@/lib/hooks/patients/portalAccess';
import { PatientVideoCallModal } from '@/components/telemedicine/PatientVideoCallModal';
import { isVideoVisit } from '@/components/telemedicine/videoVisit';
import { parseISO, isAfter, isBefore, startOfDay } from 'date-fns';

interface VisitListProps {
  resource: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  isEmpty: boolean;
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: React.ReactNode;
  children: React.ReactNode;
}

function VisitList({
  resource,
  isLoading,
  isError,
  onRetry,
  isEmpty,
  emptyTitle,
  emptyDescription,
  emptyAction,
  children,
}: VisitListProps) {
  if (isError) return <DataError resource={resource} onRetry={onRetry} />;
  if (isLoading) {
    return (
      <div className="surface divide-y" role="status" aria-label={`Loading ${resource}`}>
        {['a', 'b', 'c'].map((key) => (
          <div key={key} className="space-y-2 p-4">
            <Skeleton className="h-5 w-48 max-w-full" />
            <Skeleton className="h-5 w-64 max-w-full" />
          </div>
        ))}
      </div>
    );
  }
  if (isEmpty) {
    return (
      <div className="surface">
        <EmptyState
          icon={Calendar}
          title={emptyTitle}
          description={emptyDescription}
          action={emptyAction}
        />
      </div>
    );
  }
  return <ul className="surface divide-y">{children}</ul>;
}

export default function PatientAppointmentsPage() {
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const {
    appointments = [],
    loading: isLoading,
    error: appointmentsError,
    refetch: refetchAppointments,
  } = usePatientAppointments();
  const {
    appointmentRequests: requests = [],
    isLoading: requestsLoading,
    error: requestsError,
    refetch: refetchRequests,
    cancelAppointmentRequest,
    isCancelling,
  } = usePatientAppointmentRequests();
  const [toCancel, setToCancel] = useState<AppointmentRequest | null>(null);

  const today = startOfDay(new Date());
  // Today or later, whatever the status: a call can still arrive on any of these.
  const fromToday = appointments.filter((apt) => !isBefore(parseISO(apt.scheduled_date), today));
  const ahead = nextVisits(appointments);
  // A visit that ended today is past. One cancelled for a later day stays, so the patient sees it.
  const upcomingAppointments = fromToday.filter(
    (apt) => ahead.includes(apt) || isAfter(parseISO(apt.scheduled_date), today)
  );
  const pastAppointments = appointments.filter((apt) => !upcomingAppointments.includes(apt));
  const pendingRequests = waitingRequests(requests);

  // Soonest first, then the cancelled ones.
  const upcomingInOrder = [...ahead, ...upcomingAppointments.filter((apt) => !ahead.includes(apt))];
  const nextVisit = ahead[0];
  const count = (value: number, unknown: boolean) => (unknown ? '' : ` (${value})`);
  const visitsUnknown = isLoading || Boolean(appointmentsError);
  const blocked = hasNoAccess(appointmentsError);

  const appointmentList = {
    resource: 'your appointments',
    isLoading,
    isError: Boolean(appointmentsError),
    onRetry: () => void refetchAppointments(),
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 text-base">
        <PageHeader
          title="My appointments"
          description={
            nextVisit &&
            `Next: ${formatDay(nextVisit.scheduled_date)}, ${formatClock(nextVisit.scheduled_time)}`
          }
          actions={
            !blocked && (
              <Button onClick={() => setIsRequestModalOpen(true)}>
                <Plus aria-hidden="true" />
                Request a visit
              </Button>
            )
          }
        />

        {blocked ? (
          <NoAccess error={appointmentsError} />
        ) : (
          <Tabs defaultValue="upcoming">
            <TabsList>
              <TabsTrigger value="upcoming">
                Upcoming{count(upcomingAppointments.length, visitsUnknown)}
              </TabsTrigger>
              <TabsTrigger value="requests">
                Requests{count(pendingRequests.length, requestsLoading || Boolean(requestsError))}
              </TabsTrigger>
              <TabsTrigger value="past">
                Past{count(pastAppointments.length, visitsUnknown)}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="upcoming">
              <VisitList
                {...appointmentList}
                isEmpty={upcomingAppointments.length === 0}
                emptyTitle="No upcoming appointments"
                emptyDescription="Ask for a day and time. The front desk will confirm it."
                emptyAction={
                  <Button variant="outline" onClick={() => setIsRequestModalOpen(true)}>
                    Request a visit
                  </Button>
                }
              >
                {upcomingInOrder.map((apt) => (
                  <li key={apt.id} className="space-y-2 p-4">
                    <VisitSummary visit={apt} />
                    {/* The call reaches the patient only while this page is open. */}
                    {isVideoVisit(apt.appointment_type) && (
                      <p className="text-sm font-medium">
                        The doctor calls you on this page. Open it a few minutes before the time and
                        keep it open.
                      </p>
                    )}
                  </li>
                ))}
              </VisitList>
            </TabsContent>

            <TabsContent value="requests">
              <VisitList
                resource="your appointment requests"
                isLoading={requestsLoading}
                isError={Boolean(requestsError)}
                onRetry={() => void refetchRequests()}
                isEmpty={requests.length === 0}
                emptyTitle="No requests"
                emptyDescription="A visit you ask for shows here until the front desk confirms it."
              >
                {requests.map((req) => (
                  <li
                    key={req.id}
                    className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-4"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {formatDay(req.preferred_date)}
                        {req.preferred_time && <>, {formatClock(req.preferred_time)}</>}
                      </p>
                      <p className="break-words">{req.appointment_type}</p>
                      {req.reason_for_visit && (
                        <p className="break-words text-muted-foreground">
                          Reason: {req.reason_for_visit}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <PatientStatusBadge kind="request" status={req.status} />
                      {req.status === 'pending' && (
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Cancel the request for ${formatDay(req.preferred_date)}`}
                          onClick={() => setToCancel(req)}
                        >
                          Cancel request
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </VisitList>
            </TabsContent>

            <TabsContent value="past">
              <VisitList
                {...appointmentList}
                isEmpty={pastAppointments.length === 0}
                emptyTitle="No past appointments"
                emptyDescription="Your appointment history will appear here."
              >
                {pastAppointments.map((apt) => (
                  <li key={apt.id} className="p-4">
                    <VisitSummary visit={apt} />
                  </li>
                ))}
              </VisitList>
            </TabsContent>
          </Tabs>
        )}

        <RequestAppointmentModal open={isRequestModalOpen} onOpenChange={setIsRequestModalOpen} />

        <AlertDialog open={!!toCancel} onOpenChange={(open) => !open && setToCancel(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Cancel your request for {toCancel && formatDay(toCancel.preferred_date)}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                The front desk will no longer book it. You can ask for another day at any time.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep the request</AlertDialogCancel>
              <AlertDialogAction
                disabled={isCancelling}
                onClick={() => toCancel && cancelAppointmentRequest(toCancel.id)}
              >
                Cancel the request
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Listen for incoming telemedicine calls on every visit from today on */}
        {fromToday.map((apt) => (
          <PatientVideoCallModal
            key={apt.id}
            listening
            appointmentId={apt.id}
            doctorName={apt.doctor ? `${apt.doctor.first_name} ${apt.doctor.last_name}` : undefined}
          />
        ))}
      </div>
    </DashboardLayout>
  );
}
