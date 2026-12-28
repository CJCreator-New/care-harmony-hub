import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataError } from '@/components/common/DataStatus';
import { PatientHealthInsights } from '@/components/patient/PatientHealthInsights';
import {
  MedicineDirections,
  PatientStatusBadge,
  VisitSummary,
} from '@/components/patient/PatientRecordRows';
import {
  formatClock,
  formatDate,
  formatDay,
  isUnlinked,
  nextVisits,
} from '@/components/patient/patientFormat';
import { UnlinkedSignIn } from '@/components/patient/UnlinkedSignIn';
import {
  usePatientProfile,
  usePatientAppointments,
  usePatientPrescriptions,
  usePatientLabResults,
} from '@/lib/hooks/patients';
import { type PrescriptionItem } from '@/lib/hooks/pharmacy';
import { DashboardPageTransition, DashboardSection } from './DashboardPageTransition';

interface RecordSectionProps {
  title: string;
  to: string;
  resource: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  isEmpty: boolean;
  empty: string;
  emptyAction?: React.ReactNode;
  children: React.ReactNode;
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
  emptyAction,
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
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-6">
          <p className="text-muted-foreground">{empty}</p>
          {emptyAction}
        </div>
      ) : (
        <ul className="divide-y">{children}</ul>
      )}
    </section>
  );
}

export function PatientDashboard() {
  const [activeTab, setActiveTab] = useState<'overview' | 'insights'>('overview');
  const { profile: patientProfile } = usePatientProfile();
  const {
    appointments = [],
    loading: appointmentsLoading,
    error: appointmentsError,
    refetch: refetchAppointments,
  } = usePatientAppointments();
  const {
    prescriptions = [],
    loading: prescriptionsLoading,
    error: prescriptionsError,
    refetch: refetchPrescriptions,
  } = usePatientPrescriptions();
  const {
    labResults = [],
    loading: labLoading,
    error: labError,
    refetch: refetchLabResults,
  } = usePatientLabResults();

  // Records are "up to date" only when every source loaded successfully.
  const recordsError = Boolean(appointmentsError || prescriptionsError || labError);
  const unlinked = [appointmentsError, prescriptionsError, labError].some(isUnlinked);
  const recordsLoading = appointmentsLoading || prescriptionsLoading || labLoading;
  const retryRecords = () => {
    void refetchAppointments();
    void refetchPrescriptions();
    void refetchLabResults();
  };

  const [nextVisit, ...laterVisits] = nextVisits(appointments).slice(0, 3);
  const activePrescriptions = prescriptions.filter((p) => p.status === 'pending').slice(0, 3);
  const recentLabResults = labResults.filter((l) => l.status === 'completed').slice(0, 3);

  return (
    <DashboardPageTransition className="space-y-6 text-base">
      <DashboardSection>
        <PageHeader
          title="My care"
          description={recordsError ? undefined : 'All records up to date'}
          descriptionPending={recordsLoading}
          meta={
            patientProfile?.mrn && (
              <span className="identifier text-muted-foreground">{patientProfile.mrn}</span>
            )
          }
          actions={
            <Button variant="outline" asChild>
              <Link to="/patient/messages">Message your care team</Link>
            </Button>
          }
        />
      </DashboardSection>

      {recordsError && (
        <DashboardSection>
          {unlinked ? (
            <UnlinkedSignIn />
          ) : (
            <DataError resource="your health records" onRetry={retryRecords} />
          )}
        </DashboardSection>
      )}

      {!unlinked && (
        <DashboardSection>
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'overview' | 'insights')}>
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="insights">Health insights</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="lg:col-span-2">
                <RecordSection
                  title="Next appointment"
                  to="/patient/appointments"
                  resource="upcoming appointments"
                  isLoading={appointmentsLoading}
                  isError={Boolean(appointmentsError)}
                  onRetry={() => void refetchAppointments()}
                  isEmpty={!nextVisit}
                  empty="No upcoming appointments"
                  emptyAction={
                    <Button asChild>
                      <Link to="/patient/appointments">Request an appointment</Link>
                    </Button>
                  }
                >
                  {nextVisit && (
                    <li className="space-y-1 p-4">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <p className="text-xl font-semibold">
                          {formatDay(nextVisit.scheduled_date)}
                          {nextVisit.scheduled_time && (
                            <>, {formatClock(nextVisit.scheduled_time)}</>
                          )}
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
                    </li>
                  )}
                  {laterVisits.map((visit) => (
                    <li key={visit.id} className="p-4">
                      <VisitSummary visit={visit} />
                    </li>
                  ))}
                </RecordSection>
              </div>

              <RecordSection
                title="Medicines to be dispensed"
                to="/patient/prescriptions"
                resource="active prescriptions"
                isLoading={prescriptionsLoading}
                isError={Boolean(prescriptionsError)}
                onRetry={() => void refetchPrescriptions()}
                isEmpty={activePrescriptions.length === 0}
                empty="No active prescriptions"
              >
                {activePrescriptions.map((rx) => (
                  <li key={rx.id} className="space-y-3 p-4">
                    <p className="text-sm text-muted-foreground">
                      Prescribed {formatDate(rx.created_at)}
                    </p>
                    {rx.items.slice(0, 2).map((item: PrescriptionItem) => (
                      <MedicineDirections key={item.id} item={item} />
                    ))}
                    {rx.items.length > 2 && (
                      <p className="text-muted-foreground">
                        {rx.items.length - 2} more in this prescription
                      </p>
                    )}
                  </li>
                ))}
              </RecordSection>

              <RecordSection
                title="Latest lab results"
                to="/patient/lab-results"
                resource="lab results"
                isLoading={labLoading}
                isError={Boolean(labError)}
                onRetry={() => void refetchLabResults()}
                isEmpty={recentLabResults.length === 0}
                empty="No lab results available"
              >
                {recentLabResults.map((lab) => (
                  <li
                    key={lab.id}
                    className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 p-4"
                  >
                    <div className="min-w-0">
                      <p className="break-words font-semibold">{lab.test_name}</p>
                      <p className="text-sm text-muted-foreground">
                        {lab.test_category ? `${lab.test_category}, ` : ''}
                        {formatDate(lab.completed_at ?? lab.ordered_at)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {lab.is_critical && <Badge variant="destructive">Outside range</Badge>}
                      <PatientStatusBadge kind="lab" status={lab.status} />
                    </div>
                  </li>
                ))}
              </RecordSection>
            </TabsContent>

            <TabsContent value="insights">
              <PatientHealthInsights />
            </TabsContent>
          </Tabs>
        </DashboardSection>
      )}
    </DashboardPageTransition>
  );
}
