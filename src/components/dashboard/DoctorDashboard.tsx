import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { differenceInMinutes, differenceInYears } from 'date-fns';
import { ChevronRight, MoreHorizontal, TriangleAlert, UserCheck } from 'lucide-react';

import { StaffPerformanceMetrics } from '@/components/analytics/StaffPerformanceMetrics';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { StartConsultationModal } from '@/components/consultations/StartConsultationModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { EnhancedTaskManagement } from '@/components/workflow/EnhancedTaskManagement';
import { useAudit } from '@/hooks/useAudit';
import { useDoctorStats } from '@/hooks/useDoctorStats';
import { useUnreadMessagesCount } from '@/hooks/useSecureMessaging';
import { usePatientsReadyForDoctor } from '@/lib/hooks/patients';
import { cn } from '@/lib/utils';
import { PatientQueue } from './PatientQueue';
import { UpcomingAppointments } from './UpcomingAppointments';

type ReadyPatient = NonNullable<ReturnType<typeof usePatientsReadyForDoctor>['data']>[number];

const PRIORITY_RANK: Record<string, number> = { emergency: 0, urgent: 1, high: 2 };
const PRIORITY_BADGE = { emergency: 'emergency', urgent: 'urgent' } as const;

/** Emergencies first, then urgent, then whoever has waited longest. */
function byNeed(a: ReadyPatient, b: ReadyPatient) {
  const rank = (entry: ReadyPatient) => PRIORITY_RANK[entry.queue_entry?.priority ?? ''] ?? 3;
  const arrived = (entry: ReadyPatient) =>
    entry.queue_entry ? new Date(entry.queue_entry.check_in_time).getTime() : Infinity;
  return rank(a) - rank(b) || arrived(a) - arrived(b);
}

const waitMinutes = (entry: ReadyPatient) =>
  entry.queue_entry
    ? Math.max(0, differenceInMinutes(new Date(), new Date(entry.queue_entry.check_in_time)))
    : null;

const formatWait = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;

export function DoctorDashboard() {
  const navigate = useNavigate();
  const { data: unreadCount } = useUnreadMessagesCount();
  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
    refetch: refetchStats,
  } = useDoctorStats();
  const {
    data: patientsReadyData,
    isLoading: readyLoading,
    isError: readyError,
    refetch: refetchReady,
  } = usePatientsReadyForDoctor();
  const [showConsultationModal, setShowConsultationModal] = useState(false);
  const { logActivity } = useAudit();

  // A failed query is never shown as an empty list.
  const patientsReady = useMemo(
    () => (readyError ? [] : [...(patientsReadyData ?? [])].sort(byNeed)),
    [patientsReadyData, readyError]
  );
  const [nextPatient, ...otherPatients] = patientsReady;
  const longestWait = Math.max(0, ...patientsReady.map((entry) => waitMinutes(entry) ?? 0));

  const handleStartConsultation = (patientId: string) => {
    logActivity({
      actionType: 'START_CONSULTATION',
      entityType: 'patients',
      entityId: patientId,
      severity: 'info',
    });
    navigate(`/consultations?patientId=${patientId}`);
  };

  // With nobody ready, claiming from the queue is the next thing to do. Keys keep the panels mounted.
  const ownTasks = <EnhancedTaskManagement key="tasks" />;
  const waitingQueue = <PatientQueue key="queue" />;

  const reviewItems = [
    {
      label: 'Lab results to review',
      to: '/laboratory',
      count: stats?.pendingLabReviews,
      unit: 'pending',
    },
    {
      label: 'Prescriptions pending',
      to: '/consultations',
      count: stats?.pendingPrescriptions,
      unit: 'pending',
    },
    { label: 'Follow-up notes', to: '/consultations', count: stats?.pendingFollowUps, unit: 'due' },
  ];
  const figures = [
    { label: "Today's Patients", value: stats?.todaysPatients, hint: 'scheduled' },
    { label: 'Consultations', value: stats?.completedConsultations, hint: 'completed today' },
    { label: 'Pending Labs', value: stats?.pendingLabs, hint: 'awaiting results' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          readyError
            ? 'Could not check who is ready for you'
            : readyLoading && !patientsReadyData
              ? 'Checking who is ready for you'
              : patientsReady.length === 0
                ? 'No patients are ready for you yet'
                : `${patientsReady.length} ${patientsReady.length === 1 ? 'patient' : 'patients'} ready for you, longest wait ${formatWait(longestWait)}`
        }
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link to="/consultations/mobile">Quick notes</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/patients">Patients</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/telemedicine">Telemedicine</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/messages">
                    {unreadCount ? `Messages (${unreadCount} unread)` : 'Messages'}
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {/* The next patient carries the primary action; this one only leads when nobody is ready. */}
            <Button
              variant={nextPatient ? 'outline' : 'default'}
              onClick={() => setShowConsultationModal(true)}
            >
              Start Consultation
            </Button>
          </>
        }
      />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Clinical overview</TabsTrigger>
          <TabsTrigger value="performance">My performance</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="load-in-order space-y-6">
          <section aria-labelledby="ready-heading" className="space-y-3">
            <h2 id="ready-heading" className="text-base font-semibold">
              Ready for consultation
            </h2>
            {readyError ? (
              <DataError
                resource="patients ready for consultation"
                onRetry={() => refetchReady()}
              />
            ) : readyLoading && !patientsReadyData ? (
              <Skeleton
                role="status"
                aria-label="Loading patients ready for consultation"
                className="h-32 w-full rounded-xl"
              />
            ) : !nextPatient ? (
              <EmptyState
                icon={UserCheck}
                title="No patients ready"
                description="Patients appear here when the nurse finishes their preparation. You can claim a waiting patient from the queue below."
                size="sm"
                className="surface"
              />
            ) : (
              <div className="surface divide-y">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 p-5">
                  <PatientSummary entry={nextPatient} isNext />
                  <Button
                    size="lg"
                    className="w-full sm:w-auto"
                    onClick={() => handleStartConsultation(nextPatient.patient.id)}
                  >
                    See next patient
                  </Button>
                </div>
                {otherPatients.length > 0 && (
                  <ul className="divide-y" aria-label="Other patients ready">
                    {otherPatients.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-3"
                      >
                        <PatientSummary entry={entry} />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleStartConsultation(entry.patient.id)}
                        >
                          Start
                          <span className="sr-only">
                            {' '}
                            consultation for {entry.patient.first_name} {entry.patient.last_name}
                          </span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          <section aria-labelledby="review-heading" className="space-y-3">
            <h2 id="review-heading" className="text-base font-semibold">
              To sign or review
            </h2>
            {statsError ? (
              <DataError resource="pending actions" onRetry={() => refetchStats()} />
            ) : (
              <ul className="surface grid divide-y overflow-hidden sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {reviewItems.map((item) => (
                  <li key={item.label}>
                    <Link
                      to={item.to}
                      className="flex h-full items-center justify-between gap-3 px-5 py-3 transition-colors duration-press hover:bg-muted focus-visible:-outline-offset-2"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{item.label}</span>
                        {statsLoading ? (
                          <Skeleton className="mt-1 h-4 w-16" />
                        ) : (
                          <span
                            className={
                              item.count ? 'text-sm font-medium' : 'text-sm text-muted-foreground'
                            }
                          >
                            {`${item.count ?? 0} ${item.unit}`}
                          </span>
                        )}
                      </span>
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Side by side only while both have room, so larger text stacks them instead of clipping. */}
          <div className="flex flex-wrap items-start gap-6 max-lg:load-in-order">
            <div className="load-in-order min-w-0 flex-[3_1_28rem] space-y-6">
              {nextPatient ? [ownTasks, waitingQueue] : [waitingQueue, ownTasks]}
            </div>
            <div className="min-w-0 flex-[1_1_18rem] space-y-6">
              <StatGroup>
                <Stat
                  label="Ready for Consult"
                  value={
                    <StatValue
                      isLoading={readyLoading}
                      isError={readyError}
                      value={patientsReadyData?.length ?? 0}
                      resource="Patients ready"
                    />
                  }
                  hint="awaiting you"
                />
                {figures.map((figure) => (
                  <Stat
                    key={figure.label}
                    label={figure.label}
                    value={
                      <StatValue
                        isLoading={statsLoading}
                        isError={statsError}
                        value={figure.value ?? 0}
                        resource={figure.label}
                      />
                    }
                    hint={figure.hint}
                  />
                ))}
              </StatGroup>
              <UpcomingAppointments />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="performance">
          <StaffPerformanceMetrics role="doctor" />
        </TabsContent>
      </Tabs>

      <StartConsultationModal
        open={showConsultationModal}
        onOpenChange={setShowConsultationModal}
      />
    </div>
  );
}

function PatientSummary({ entry, isNext = false }: { entry: ReadyPatient; isNext?: boolean }) {
  const { patient, queue_entry: queue } = entry;
  const wait = waitMinutes(entry);
  const badge = PRIORITY_BADGE[queue?.priority as keyof typeof PRIORITY_BADGE];
  const facts = [
    queue && `#${queue.queue_number}`,
    patient.date_of_birth && `${differenceInYears(new Date(), new Date(patient.date_of_birth))} y`,
    patient.gender,
    queue?.department || 'General',
    wait !== null && `waiting ${formatWait(wait)}`,
  ].filter(Boolean);

  return (
    <div className="min-w-0 flex-1 basis-64 space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className={cn('min-w-0 break-words', isNext ? 'text-xl font-semibold' : 'font-medium')}>
          {patient.first_name} {patient.last_name}
        </p>
        {badge && (
          <Badge variant={badge} className="capitalize">
            {queue?.priority}
          </Badge>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        <span className="identifier">{patient.mrn}</span> · {facts.join(' · ')}
      </p>
      {patient.allergies && patient.allergies.length > 0 && (
        <p className="flex items-start gap-1.5 text-sm font-medium text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>Allergies: {patient.allergies.join(', ')}</span>
        </p>
      )}
    </div>
  );
}
