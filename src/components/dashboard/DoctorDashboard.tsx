import { useState } from 'react';
import { MoreHorizontal, TriangleAlert, UserCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { DataError, StatValue } from '@/components/common/DataStatus';
import { MyResults } from '@/components/consultations/LabResults';
import { MyTasks } from '@/components/consultations/MyTasks';
import { readyForMe } from '@/components/consultations/readyPatients';
import { StartConsultationModal } from '@/components/consultations/StartConsultationModal';
import { ageAndSex, fullName } from '@/components/patients/patientFormat';
import { PharmacistQuestions } from '@/components/prescriptions/PharmacistQuestions';
import { formatWait, minutesWaited } from '@/components/queue/waitTime';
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
import { useAuth } from '@/contexts/AuthContext';
import { useGetOrCreateConsultation } from '@/hooks/useConsultations';
import { useDoctorStats } from '@/hooks/useDoctorStats';
import { isReadyForDoctor, queueReason, useActiveQueue, type QueueEntry } from '@/hooks/useQueue';
import { useUnreadMessagesCount } from '@/hooks/useSecureMessaging';
import { cn } from '@/lib/utils';
import { PatientQueue } from './PatientQueue';
import { UpcomingAppointments } from './UpcomingAppointments';

const PRIORITY_BADGE = { emergency: 'emergency', urgent: 'urgent' } as const;

export function DoctorDashboard() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { data: unreadCount } = useUnreadMessagesCount();
  const stats = useDoctorStats();
  const queue = useActiveQueue();
  const start = useGetOrCreateConsultation();
  const [showConsultationModal, setShowConsultationModal] = useState(false);

  // A failed query is never shown as an empty list.
  const patientsReady = queue.isError ? [] : readyForMe(queue.data, profile?.id);
  const [nextPatient, ...otherPatients] = patientsReady;
  const longestWait = Math.max(
    0,
    ...patientsReady.map((entry) => minutesWaited(entry.check_in_time))
  );

  const see = async (patientId: string) => {
    try {
      const visit = await start.mutateAsync(patientId);
      navigate(`/consultations/${visit.id}`);
    } catch {
      // The hook has said why. The row stays for another try.
    }
  };
  const isOpening = (entry: QueueEntry) => start.isPending && start.variables === entry.patient_id;

  // With nobody ready, claiming from the queue is the next thing to do. Keys keep the panels mounted.
  const ownTasks = <MyTasks key="tasks" />;
  const waitingQueue = <PatientQueue key="queue" />;

  const figures = [
    {
      label: 'Patients waiting',
      value: queue.data?.filter(({ status }) => status !== 'in_service' && status !== 'completed')
        .length,
      from: queue,
    },
    { label: 'Appointments today', value: stats.data?.appointmentsToday, from: stats },
    { label: 'Visits completed today', value: stats.data?.completedToday, from: stats },
    { label: 'Tests at the laboratory', value: stats.data?.testsAtLab, from: stats },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          queue.isError
            ? 'Could not check who is ready for you'
            : !queue.data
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
              Start consultation
            </Button>
          </>
        }
      />

      <div className="load-in-order space-y-6">
        {/* Somebody is standing at the pharmacy counter: this comes before anything else. */}
        <PharmacistQuestions />

        <section aria-labelledby="ready-heading" className="space-y-3">
          <h2 id="ready-heading" className="text-base font-semibold">
            Ready for consultation
          </h2>
          {queue.isError ? (
            <DataError
              resource="patients ready for consultation"
              onRetry={() => void queue.refetch()}
            />
          ) : !queue.data ? (
            <Skeleton
              role="status"
              aria-label="Loading patients ready for consultation"
              className="h-32 w-full rounded-xl"
            />
          ) : !nextPatient ? (
            <EmptyState
              icon={UserCheck}
              title="No patients ready"
              description={
                queue.data.some(isReadyForDoctor)
                  ? 'The patients who are ready are with other doctors. You can claim one from the queue below.'
                  : 'Patients appear here when the nurse finishes their preparation. You can claim a waiting patient from the queue below.'
              }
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
                  loading={isOpening(nextPatient)}
                  disabled={start.isPending}
                  onClick={() => see(nextPatient.patient_id)}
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
                        loading={isOpening(entry)}
                        disabled={start.isPending}
                        onClick={() => see(entry.patient_id)}
                      >
                        Start
                        <span className="sr-only">
                          {` consultation for ${entry.patient ? fullName(entry.patient) : 'this patient'}`}
                        </span>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <MyResults />

        {/* Side by side only while both have room, so larger text stacks them instead of clipping. */}
        <div className="flex flex-wrap items-start gap-6 max-lg:load-in-order">
          <div className="load-in-order min-w-0 flex-[3_1_28rem] space-y-6">
            {nextPatient ? [ownTasks, waitingQueue] : [waitingQueue, ownTasks]}
          </div>
          <div className="min-w-0 flex-[1_1_18rem] space-y-6">
            <StatGroup>
              {figures.map((figure) => (
                <Stat
                  key={figure.label}
                  label={figure.label}
                  value={
                    <StatValue
                      isLoading={figure.from.isLoading}
                      isError={figure.from.isError}
                      value={figure.value ?? 0}
                      resource={figure.label}
                    />
                  }
                />
              ))}
            </StatGroup>
            <UpcomingAppointments />
          </div>
        </div>
      </div>

      <StartConsultationModal
        open={showConsultationModal}
        onOpenChange={setShowConsultationModal}
      />
    </div>
  );
}

function PatientSummary({ entry, isNext = false }: { entry: QueueEntry; isNext?: boolean }) {
  const { patient } = entry;
  if (!patient) return <p className="text-sm">Patient record not available</p>;
  const badge = PRIORITY_BADGE[entry.priority as keyof typeof PRIORITY_BADGE];
  const facts = [
    `#${entry.queue_number}`,
    ageAndSex(patient.date_of_birth, patient.gender),
    entry.department || 'General',
    `waiting ${formatWait(minutesWaited(entry.check_in_time))}`,
  ].filter(Boolean);
  const reason = entry.appointment?.reason_for_visit || queueReason(entry);

  return (
    <div className="min-w-0 flex-1 basis-64 space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className={cn('min-w-0 break-words', isNext ? 'text-xl font-semibold' : 'font-medium')}>
          {fullName(patient)}
        </p>
        {badge && (
          <Badge variant={badge} className="capitalize">
            {entry.priority}
          </Badge>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        <span className="identifier">{patient.mrn}</span> · {facts.join(' · ')}
      </p>
      {reason && <p className="break-words text-sm">{reason}</p>}
      {patient.allergies && patient.allergies.length > 0 && (
        <p className="flex items-start gap-1.5 text-sm font-medium text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>Allergies: {patient.allergies.join(', ')}</span>
        </p>
      )}
    </div>
  );
}
