import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Phone } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import {
  MedicineDirections,
  PatientStatusBadge,
  VisitSummary,
} from '@/components/patient/PatientRecordRows';
import {
  formatClock,
  formatDate,
  formatDay,
  nextVisits,
  waitingRequests,
} from '@/components/patient/patientFormat';
import { medicinesToTake } from '@/components/patient/medicinesToTake';
import { NoAccess } from '@/components/patient/NoAccess';
import { RequestAppointmentModal } from '@/components/patient/RequestAppointmentModal';
import {
  usePatientProfile,
  usePatientAppointments,
  usePatientPrescriptions,
  usePatientLabResults,
} from '@/lib/hooks/patients';
import { isVideoVisit } from '@/components/telemedicine/videoVisit';
import { hasNoAccess } from '@/lib/hooks/patients/portalAccess';
import { usePatientAppointmentRequests } from '@/lib/hooks/appointments';
import { useUnreadMessagesCount } from '@/hooks/useSecureMessaging';
import { DashboardPageTransition, DashboardSection } from './DashboardPageTransition';

interface RecordSectionProps {
  title: string;
  to: string;
  resource: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  isEmpty: boolean;
  empty: ReactNode;
  children: ReactNode;
}

/** One list from the record, with its own loading, failed and empty state. */
function RecordSection({
  title,
  to,
  resource,
  isLoading,
  isError,
  onRetry,
  isEmpty,
  empty,
  children,
}: RecordSectionProps) {
  return (
    <section className="surface min-w-0">
      <div className="flex items-center justify-between gap-4 border-b px-4 py-2">
        <h2 className="min-w-0 text-base font-semibold">{title}</h2>
        <Button variant="link" asChild className="-mr-3 shrink-0 px-3">
          <Link to={to}>
            See all<span className="sr-only">: {title}</span>
            <ChevronRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
      {isError ? (
        <div className="p-4">
          <DataError resource={resource} onRetry={onRetry} />
        </div>
      ) : isLoading ? (
        <div className="space-y-3 p-4" role="status" aria-label={`Loading ${resource}`}>
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-5 w-3/4" />
        </div>
      ) : isEmpty ? (
        <div className="px-4 py-6 text-muted-foreground">{empty}</div>
      ) : (
        <ul className="divide-y">{children}</ul>
      )}
    </section>
  );
}

/** One thing the patient can do, with what to expect from it. */
function Action({
  title,
  children,
  button,
}: {
  title: string;
  children: ReactNode;
  button: ReactNode;
}) {
  return (
    <section className="surface flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4">
      <div className="min-w-0 flex-[1_1_14rem]">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-muted-foreground">{children}</p>
      </div>
      {button}
    </section>
  );
}

const RESULTS_SHOWN = 3;

export function PatientDashboard() {
  const [isRequesting, setIsRequesting] = useState(false);
  const { profile } = usePatientProfile();
  const visits = usePatientAppointments();
  const requests = usePatientAppointmentRequests();
  const medicines = usePatientPrescriptions();
  const labs = usePatientLabResults();
  const unread = useUnreadMessagesCount();

  const blocked = [visits.error, medicines.error, labs.error].find(hasNoAccess);

  const [nextVisit, ...laterVisits] = nextVisits(visits.appointments).slice(0, 3);
  const waiting = waitingRequests(requests.appointmentRequests ?? []);
  const { toTake, toCollect } = medicinesToTake(medicines.prescriptions);
  const results = labs.labResults
    .filter((order) => order.status === 'completed')
    .sort((a, b) => (b.completed_at ?? b.ordered_at).localeCompare(a.completed_at ?? a.ordered_at))
    .slice(0, RESULTS_SHOWN);

  return (
    <DashboardPageTransition className="space-y-6 text-base">
      <DashboardSection>
        <PageHeader
          title="My care"
          meta={
            profile?.mrn && <span className="identifier text-muted-foreground">{profile.mrn}</span>
          }
        />
      </DashboardSection>

      {blocked ? (
        <DashboardSection>
          <NoAccess error={blocked} />
        </DashboardSection>
      ) : (
        <DashboardSection>
          <div className="grid grid-cols-1 gap-4 max-lg:load-in-order lg:grid-cols-2">
            <div className="min-w-0 lg:col-span-2">
              <RecordSection
                title="Next visit"
                to="/patient/appointments"
                resource="your visits"
                isLoading={visits.loading || requests.isLoading}
                isError={Boolean(visits.error || requests.error)}
                onRetry={() => {
                  if (visits.error) void visits.refetch();
                  if (requests.error) void requests.refetch();
                }}
                isEmpty={!nextVisit && waiting.length === 0}
                empty="No visit is booked. You can request one below."
              >
                {nextVisit && (
                  <li className="space-y-1 p-4">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <p className="text-xl font-semibold">
                        {formatDay(nextVisit.scheduled_date)}
                        {nextVisit.scheduled_time && <>, {formatClock(nextVisit.scheduled_time)}</>}
                      </p>
                      <PatientStatusBadge kind="appointment" status={nextVisit.status} />
                    </div>
                    <p className="break-words">
                      <span className="inline-block first-letter:uppercase">
                        {nextVisit.appointment_type}
                      </span>
                      {nextVisit.doctor && (
                        <>
                          {' '}
                          with Dr. {nextVisit.doctor.first_name} {nextVisit.doctor.last_name}
                        </>
                      )}
                    </p>
                    {nextVisit.reason_for_visit && (
                      <p className="break-words text-muted-foreground">
                        Reason: {nextVisit.reason_for_visit}
                      </p>
                    )}
                    {isVideoVisit(nextVisit.appointment_type) && (
                      <p className="mt-1">
                        This is a video visit. Open{' '}
                        <Link to="/patient/appointments" className="font-medium underline">
                          your visits
                        </Link>{' '}
                        a few minutes before the time: the doctor calls you there.
                      </p>
                    )}
                  </li>
                )}
                {laterVisits.map((visit) => (
                  <li key={visit.id} className="p-4">
                    <VisitSummary visit={visit} />
                  </li>
                ))}
                {waiting.map((request) => (
                  <li key={request.id} className="p-4">
                    <p className="break-words">
                      You asked for {formatDay(request.preferred_date)}
                      {request.preferred_time && <>, {formatClock(request.preferred_time)}</>}.
                    </p>
                    <p className="text-muted-foreground">
                      This is not booked yet. The front desk has to confirm it.
                    </p>
                  </li>
                ))}
              </RecordSection>
            </div>

            <RecordSection
              title="What to take"
              to="/patient/prescriptions"
              resource="your medicines"
              isLoading={medicines.loading}
              isError={Boolean(medicines.error)}
              onRetry={() => void medicines.refetch()}
              isEmpty={toTake.length === 0 && toCollect.length === 0}
              empty="No medicines to take now."
            >
              {toTake.map(({ item, givenAt }) => (
                <li key={item.id} className="p-4">
                  <MedicineDirections item={item} note={`Given on ${formatDate(givenAt)}`} />
                </li>
              ))}
              {toCollect.length > 0 && (
                <li className="p-4">
                  <p className="font-semibold">Still at the pharmacy</p>
                  <p className="break-words">
                    {toCollect.map((item) => item.medication_name).join(', ')}
                  </p>
                  <p className="text-muted-foreground">
                    How to take {toCollect.length === 1 ? 'it' : 'them'} will show here once the
                    pharmacy has given {toCollect.length === 1 ? 'it' : 'them'} to you.
                  </p>
                </li>
              )}
              {toTake.length > 0 && (
                <li className="p-4 text-muted-foreground">
                  Not sure about a medicine? Ask the care team before you stop or change it.
                </li>
              )}
            </RecordSection>

            <RecordSection
              title="New results"
              to="/patient/lab-results"
              resource="your lab results"
              isLoading={labs.loading}
              isError={Boolean(labs.error)}
              onRetry={() => void labs.refetch()}
              isEmpty={results.length === 0}
              empty="No results yet."
            >
              {results.map((order) => (
                <li
                  key={order.id}
                  className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 p-4"
                >
                  <div className="min-w-0">
                    <p className="break-words font-semibold">{order.test_name}</p>
                    <p className="text-sm text-muted-foreground">
                      Result from {formatDate(order.completed_at ?? order.ordered_at)}
                    </p>
                  </div>
                  {order.is_critical && <Badge variant="destructive">Outside range</Badge>}
                </li>
              ))}
            </RecordSection>

            <Action
              title="Message the care team"
              button={
                <Button variant="outline" asChild>
                  <Link to="/patient/messages">Open messages</Link>
                </Button>
              }
            >
              {unread.isError
                ? 'We could not check for new messages.'
                : unread.data
                  ? `${unread.data} new ${unread.data === 1 ? 'message' : 'messages'} for you.`
                  : 'Ask about a medicine, a result or a visit.'}
            </Action>

            <Action
              title="Request a visit"
              button={<Button onClick={() => setIsRequesting(true)}>Request a visit</Button>}
            >
              Choose a day and time. The front desk confirms it.
            </Action>
          </div>
        </DashboardSection>
      )}

      <DashboardSection>
        <EmergencyNumbers />
      </DashboardSection>

      <RequestAppointmentModal open={isRequesting} onOpenChange={setIsRequesting} />
    </DashboardPageTransition>
  );
}

/** Always on the page, also when the record cannot be shown. */
function EmergencyNumbers() {
  return (
    <section
      aria-label="Emergency"
      className="surface flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4"
    >
      <p>
        <span className="font-semibold">Emergency?</span> Call 112 or 108. Do not wait for an answer
        here.
      </p>
      <div className="flex flex-wrap gap-2">
        {['112', '108'].map((number) => (
          <Button key={number} variant="outline" asChild>
            <a href={`tel:${number}`}>
              <Phone aria-hidden="true" />
              Call {number}
            </a>
          </Button>
        ))}
      </div>
    </section>
  );
}
