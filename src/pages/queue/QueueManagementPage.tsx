import { useEffect, useRef, useState } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { AlertTriangle, MoreHorizontal, Users } from 'lucide-react';
import {
  useActiveQueue,
  useCallNextPatient,
  useStartService,
  useCompleteService,
  useQueueRealtime,
  QueueEntry,
} from '@/hooks/useQueue';
import { usePatientChecklists } from '@/hooks/useNurseWorkflow';
import { usePermissions } from '@/hooks/usePermissions';
import { formatDistanceToNow } from 'date-fns';
import { RecordVitalsModal } from '@/components/nurse/RecordVitalsModal';
import { PatientPrepChecklistCard } from '@/components/nurse/PatientPrepChecklistCard';
import { WalkInRegistrationModal } from '@/components/receptionist/WalkInRegistrationModal';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { RoutePatientDialog } from '@/components/queue/RoutePatientDialog';
import { formatWait, minutesWaited } from '@/components/queue/waitTime';
import { DataError } from '@/components/common/DataStatus';
import { cn } from '@/lib/utils';

type PriorityFilter = 'all' | 'emergency' | 'urgent' | 'high' | 'routine';

const PRIORITY_FILTERS: { value: PriorityFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'emergency', label: 'Emergency' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'high', label: 'High' },
  { value: 'routine', label: 'Normal and low' },
];

const priorityGroup = (entry: QueueEntry): PriorityFilter =>
  entry.priority === 'emergency' || entry.priority === 'urgent' || entry.priority === 'high'
    ? entry.priority
    : 'routine';

const isPinned = (entry: QueueEntry) => entry.emergency_bypass || entry.triage_acuity === 'red';

const patientName = (entry: QueueEntry) =>
  [entry.patient?.first_name, entry.patient?.last_name].filter(Boolean).join(' ') ||
  'Unknown patient';

const isActing = (action: { isPending: boolean; variables: string | undefined }, id: string) =>
  action.isPending && action.variables === id;

const PREP_LABEL: Record<string, string> = {
  in_progress: 'Prep in progress',
  started: 'Prep started',
};

/** One template for the column names and the rows, so waiting times line up. */
const ROW_GRID =
  'grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 px-4 md:grid-cols-[6.75rem_2.75rem_minmax(0,1fr)_6rem_9.75rem] md:items-center';

export default function QueueManagementPage() {
  const {
    data: queue = [],
    isLoading,
    isError: queueError,
    refetch: refetchQueue,
  } = useActiveQueue();
  const {
    checklists = [],
    error: checklistsError,
    refetch: refetchChecklists,
  } = usePatientChecklists();
  const permissions = usePermissions();
  const callNext = useCallNextPatient();
  const startService = useStartService();
  const completeService = useCompleteService();

  // Enable realtime updates
  useQueueRealtime();

  // Nurse workflow state
  const [isWalkInModalOpen, setIsWalkInModalOpen] = useState(false);
  const [isVitalsModalOpen, setIsVitalsModalOpen] = useState(false);
  const [selectedPatientForVitals, setSelectedPatientForVitals] = useState<any>(null);
  const [selectedQueueEntryForPrep, setSelectedQueueEntryForPrep] = useState<QueueEntry | null>(
    null
  );
  const [routeEntry, setRouteEntry] = useState<QueueEntry | null>(null);
  const [confirmCompleteId, setConfirmCompleteId] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const prepRef = useRef<HTMLElement>(null);

  // The checklist opens above the list, so bring it to the person who asked for it.
  useEffect(() => {
    if (selectedQueueEntryForPrep) prepRef.current?.focus();
  }, [selectedQueueEntryForPrep]);

  const canRecordVitals = permissions.can('vitals:write');
  const canManageQueue = permissions.can('queue:write');

  // Force re-render every minute for wait times
  const [, setTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 60000);
    return () => clearInterval(interval);
  }, []);

  // Get prep status for each patient
  const getPatientPrepStatus = (patientId: string) => {
    const checklist = checklists.find((c) => c.patient_id === patientId);
    if (!checklist) return 'not_started';
    if (checklist.ready_for_doctor) return 'ready';
    if (checklist.vitals_completed) return 'in_progress';
    return 'started';
  };

  const readyPatients = queue.filter(
    (q) => q.status === 'waiting' && getPatientPrepStatus(q.patient_id) === 'ready'
  );
  const waitingPatients = queue.filter(
    (q) => q.status === 'waiting' && getPatientPrepStatus(q.patient_id) !== 'ready'
  );
  const calledPatients = queue.filter((q) => q.status === 'called');
  const inServicePatients = queue.filter((q) => q.status === 'in_service');

  const waits = waitingPatients.map((entry) => minutesWaited(entry.check_in_time));
  const avgWaitTime =
    waits.length > 0 ? Math.round(waits.reduce((sum, wait) => sum + wait, 0) / waits.length) : 0;

  const summary = [
    `${waitingPatients.length} waiting`,
    waits.length > 0 && `longest ${formatWait(Math.max(...waits))}`,
    waits.length > 0 && `average ${formatWait(avgWaitTime)}`,
    checklistsError && 'preparation status unknown',
  ]
    .filter(Boolean)
    .join(', ');

  // A pinned patient stays in view whatever the filter says.
  const visiblePatients = waitingPatients.filter(
    (entry) =>
      priorityFilter === 'all' || isPinned(entry) || priorityGroup(entry) === priorityFilter
  );

  const handleCallNext = (id: string) => {
    callNext.mutate(id);
  };

  const handleStartService = (id: string) => {
    startService.mutate(id);
  };

  const handleComplete = (id: string) => {
    setConfirmCompleteId(id);
  };

  const handleConfirmComplete = () => {
    if (confirmCompleteId) {
      completeService.mutate(confirmCompleteId);
      setConfirmCompleteId(null);
    }
  };

  const handleRecordVitals = (entry: QueueEntry) => {
    setSelectedPatientForVitals({
      id: entry.patient?.id,
      first_name: entry.patient?.first_name,
      last_name: entry.patient?.last_name,
      mrn: entry.patient?.mrn,
    });
    setIsVitalsModalOpen(true);
  };

  const handleStartPrep = (entry: QueueEntry) => {
    setSelectedQueueEntryForPrep(entry);
  };

  const handlePrepComplete = () => {
    setSelectedQueueEntryForPrep(null);
  };

  const renderNextStep = (entry: QueueEntry) => {
    const prepLabel =
      getPatientPrepStatus(entry.patient_id) === 'not_started' ? 'Start prep' : 'Continue prep';
    const steps = [
      canRecordVitals && { label: prepLabel, run: () => handleStartPrep(entry) },
      canManageQueue && { label: 'Call', run: () => handleCallNext(entry.id) },
      canRecordVitals && { label: 'Record vitals', run: () => handleRecordVitals(entry) },
      canManageQueue && { label: 'Route to doctor', run: () => setRouteEntry(entry) },
    ].filter((step) => !!step);
    if (steps.length === 0) return null;

    // Bypass means routine intake is skipped, so prep is not the next step.
    const nextIndex = entry.emergency_bypass
      ? Math.max(
          0,
          steps.findIndex((step) => step.label === 'Call')
        )
      : 0;
    const next = steps[nextIndex];
    const others = steps.filter((step) => step !== next);

    return (
      <>
        <Button
          size="sm"
          variant="outline"
          onClick={next.run}
          loading={next.label === 'Call' && isActing(callNext, entry.id)}
        >
          {next.label}
          <span className="sr-only">: {patientName(entry)}</span>
        </Button>
        {others.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="size-8"
                aria-label={`More actions for ${patientName(entry)}`}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {others.map((step) => (
                <DropdownMenuItem key={step.label} onSelect={step.run}>
                  {step.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </>
    );
  };

  const renderActiveRow = (
    entry: QueueEntry,
    detail: string,
    action: string,
    onAction: (id: string) => void,
    loading: boolean
  ) => (
    <li key={entry.id} className="flex items-start gap-3 px-4 py-3">
      <span className="identifier pt-0.5 font-semibold">#{entry.queue_number}</span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium">{patientName(entry)}</p>
        <p className="text-xs text-muted-foreground">
          {detail}
          {entry.assigned_room && `, ${entry.assigned_room}`}
        </p>
        {isPinned(entry) && (
          <Badge variant="emergency" className="mt-1">
            {entry.emergency_bypass ? 'Emergency bypass' : 'Red acuity'}
          </Badge>
        )}
      </div>
      {canManageQueue && (
        <Button size="sm" variant="outline" onClick={() => onAction(entry.id)} loading={loading}>
          {action}
          <span className="sr-only">: {patientName(entry)}</span>
        </Button>
      )}
    </li>
  );

  const activeGroups = [
    {
      title: 'Ready for doctor',
      entries: readyPatients,
      empty: null,
      row: (entry: QueueEntry) =>
        renderActiveRow(
          entry,
          `Waited ${formatWait(minutesWaited(entry.check_in_time))}`,
          'Call',
          handleCallNext,
          isActing(callNext, entry.id)
        ),
    },
    {
      title: 'Called',
      entries: calledPatients,
      empty: 'No patients called',
      row: (entry: QueueEntry) =>
        renderActiveRow(
          entry,
          entry.called_time
            ? `Called ${formatDistanceToNow(new Date(entry.called_time), { addSuffix: true })}`
            : 'Called',
          'Start service',
          handleStartService,
          isActing(startService, entry.id)
        ),
    },
    {
      title: 'In service',
      entries: inServicePatients,
      empty: 'No patients in service',
      row: (entry: QueueEntry) =>
        renderActiveRow(
          entry,
          entry.service_start_time
            ? `Started ${formatDistanceToNow(new Date(entry.service_start_time), { addSuffix: true })}`
            : 'In service',
          'Complete',
          handleComplete,
          isActing(completeService, entry.id)
        ),
    },
  ].filter((group) => group.entries.length > 0 || group.empty);

  const confirmEntry = queue.find((entry) => entry.id === confirmCompleteId);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Queue"
          description={
            queueError ? undefined : isLoading ? 'Loading patients in the queue' : `${summary}.`
          }
          actions={
            <>
              {canManageQueue && (
                <Button
                  variant={canRecordVitals ? 'outline' : 'default'}
                  onClick={() => setIsWalkInModalOpen(true)}
                >
                  Register walk-in
                </Button>
              )}
              {canRecordVitals && (
                <Button onClick={() => setIsVitalsModalOpen(true)}>Record vitals</Button>
              )}
            </>
          }
        />

        {selectedQueueEntryForPrep && (
          <section
            ref={prepRef}
            tabIndex={-1}
            aria-label={`Preparation for ${patientName(selectedQueueEntryForPrep)}`}
            className="space-y-2 rounded-xl"
          >
            <div className="flex justify-end">
              <Button size="sm" variant="ghost" onClick={handlePrepComplete}>
                Close preparation
              </Button>
            </div>
            <PatientPrepChecklistCard
              patientId={selectedQueueEntryForPrep.patient_id}
              patientName={`${selectedQueueEntryForPrep.patient?.first_name} ${selectedQueueEntryForPrep.patient?.last_name}`}
              queueEntryId={selectedQueueEntryForPrep.id}
              appointmentId={selectedQueueEntryForPrep.appointment_id || undefined}
              onComplete={handlePrepComplete}
            />
          </section>
        )}

        {queueError ? (
          <DataError resource="the patient queue" onRetry={() => void refetchQueue()} />
        ) : (
          <div className="grid gap-6 max-xl:load-in-order xl:grid-cols-[minmax(0,1fr)_21rem] xl:items-start">
            <section aria-labelledby="queue-waiting" className="min-w-0 space-y-3">
              <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <h2 id="queue-waiting" className="text-base font-semibold">
                  Waiting
                </h2>
                {waitingPatients.length > 0 && (
                  <SegmentedControl
                    label="Priority"
                    value={priorityFilter}
                    onValueChange={setPriorityFilter}
                    options={PRIORITY_FILTERS.map((option) => ({
                      ...option,
                      count:
                        option.value === 'all'
                          ? waitingPatients.length
                          : waitingPatients.filter((entry) => priorityGroup(entry) === option.value)
                              .length,
                    }))}
                  />
                )}
              </div>

              <div className="surface overflow-hidden">
                {isLoading ? (
                  <div role="status" aria-label="Loading waiting patients" className="divide-y">
                    {[0, 1, 2, 3, 4].map((row) => (
                      <div key={row} className={cn(ROW_GRID, 'py-3')}>
                        <Skeleton className="h-6 w-20" />
                        <Skeleton className="h-5 w-8" />
                        <Skeleton className="col-span-3 h-10 w-48 max-w-full md:col-span-1" />
                      </div>
                    ))}
                  </div>
                ) : waitingPatients.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="No patients waiting"
                    description="New patients will appear here when checked in."
                  />
                ) : visiblePatients.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="No waiting patient has this priority"
                    action={
                      <Button size="sm" variant="outline" onClick={() => setPriorityFilter('all')}>
                        Show all {waitingPatients.length}
                      </Button>
                    }
                  />
                ) : (
                  <>
                    <div
                      aria-hidden="true"
                      className={cn(
                        ROW_GRID,
                        'hidden border-b bg-muted py-2.5 text-xs font-medium text-muted-foreground md:grid'
                      )}
                    >
                      <span>Priority</span>
                      <span>Token</span>
                      <span>Patient</span>
                      <span className="text-right">Waiting</span>
                      <span />
                    </div>
                    <ol className="divide-y">
                      {visiblePatients.map((entry) => {
                        const prep = PREP_LABEL[getPatientPrepStatus(entry.patient_id)];
                        return (
                          <li
                            key={entry.id}
                            className={cn(
                              ROW_GRID,
                              'py-3',
                              (isPinned(entry) || entry.priority === 'emergency') &&
                                'bg-destructive-subtle'
                            )}
                          >
                            <div>
                              <PriorityBadge priority={entry.priority} />
                            </div>
                            <span className="identifier self-center font-semibold">
                              #{entry.queue_number}
                            </span>
                            <div className="col-span-2 col-start-1 row-start-2 min-w-0 md:col-span-1 md:col-start-3 md:row-start-1">
                              <p className="break-words font-medium">{patientName(entry)}</p>
                              <p className="text-sm text-muted-foreground">
                                <span className="identifier">{entry.patient?.mrn}</span>
                                {' · '}
                                {entry.department || 'General'}
                                {prep && ` · ${prep}`}
                              </p>
                              {isPinned(entry) && (
                                <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-destructive">
                                  <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                                  {entry.emergency_bypass ? 'Emergency bypass' : 'Red acuity'},
                                  pinned
                                </p>
                              )}
                            </div>
                            <p className="col-start-3 row-start-1 self-center text-right font-semibold tabular-nums md:col-start-4">
                              <span className="sr-only">Waiting </span>
                              {formatWait(minutesWaited(entry.check_in_time))}
                            </p>
                            <div className="col-start-3 row-start-2 flex items-center justify-end gap-1 self-end md:col-start-5 md:row-start-1 md:self-center">
                              {renderNextStep(entry)}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </>
                )}
              </div>
              {/* Below the list, so a late failure cannot push the row someone is about to press. */}
              {checklistsError && (
                <DataError resource="preparation status" onRetry={() => void refetchChecklists()} />
              )}
            </section>

            <div className="load-in-order surface min-w-0 divide-y">
              {activeGroups.map((group) => (
                <section key={group.title} aria-label={group.title} className="py-3">
                  <h2 className="flex items-baseline gap-2 px-4 text-base font-semibold">
                    {group.title}
                    {!isLoading && (
                      <span className="text-sm font-normal tabular-nums text-muted-foreground">
                        {group.entries.length}
                      </span>
                    )}
                  </h2>
                  {isLoading ? (
                    <Skeleton className="mx-4 mt-3 h-10" />
                  ) : group.entries.length === 0 ? (
                    <p className="px-4 pt-1 text-sm text-muted-foreground">{group.empty}</p>
                  ) : (
                    <ul>{group.entries.map(group.row)}</ul>
                  )}
                </section>
              ))}
            </div>
          </div>
        )}
      </div>

      <WalkInRegistrationModal open={isWalkInModalOpen} onOpenChange={setIsWalkInModalOpen} />

      <RoutePatientDialog
        entry={routeEntry}
        open={!!routeEntry}
        onOpenChange={(open) => !open && setRouteEntry(null)}
      />

      <RecordVitalsModal
        open={isVitalsModalOpen}
        onOpenChange={(open) => {
          setIsVitalsModalOpen(open);
          if (!open) setSelectedPatientForVitals(null);
        }}
        patient={selectedPatientForVitals}
        showPatientSelector={!selectedPatientForVitals}
      />

      <AlertDialog
        open={canManageQueue && !!confirmCompleteId}
        onOpenChange={(open) => !open && setConfirmCompleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Complete service{confirmEntry ? ` for ${patientName(confirmEntry)}` : ''}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will mark the patient's service as completed and remove them from the active
              queue. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmComplete}>Complete service</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
