import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MoreHorizontal } from 'lucide-react';
import { RecordVitalsModal } from '@/components/nurse/RecordVitalsModal';
import { ShiftHandoverModal } from '@/components/nurse/ShiftHandoverModal';
import { OfflineIndicator } from '@/components/nurse/OfflineIndicator';
import { OfflineVitalsCaptureModal } from '@/components/nurse/OfflineVitalsCaptureModal';
import { OfflineVitalsHistory } from '@/components/nurse/OfflineVitalsHistory';
import { SyncProgressPanel } from '@/components/nurse/SyncProgressPanel';
import { MobileLandscapeVitalsForm } from '@/components/nurse/MobileLandscapeVitalsForm';
import { NursePatientQueue } from '@/components/nurse/NursePatientQueue';
import { PatientPrepStation } from '@/components/nurse/PatientPrepStation';
import { useTodayVitalsCount } from '@/hooks/useVitalSigns';
import { useActiveQueue } from '@/hooks/useQueue';
import { usePendingHandovers, usePatientChecklists } from '@/hooks/useNurseWorkflow';
import { NurseTaskPanel } from '@/components/nurse/NurseTaskPanel';
import { DataError } from '@/components/common/DataStatus';

export function NurseDashboard() {
  const { profile } = useAuth();
  const [isVitalsModalOpen, setIsVitalsModalOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<any>(null);
  const [handoverMode, setHandoverMode] = useState<'create' | 'view' | null>(null);
  const [isOfflineVitalsOpen, setIsOfflineVitalsOpen] = useState(false);
  const [isMobileLandscapeOpen, setIsMobileLandscapeOpen] = useState(false);

  const {
    data: vitalsCount,
    isLoading: vitalsLoading,
    isError: vitalsError,
  } = useTodayVitalsCount();
  const { data: activeQueue, isLoading: queueLoading, isError: queueError } = useActiveQueue();
  const {
    handovers: pendingHandoversData,
    error: handoversError,
    refetch: refetchHandovers,
  } = usePendingHandovers(profile?.id);
  const {
    checklists = [],
    loading: checklistsLoading,
    error: checklistsError,
  } = usePatientChecklists();

  // A failed queue or checklist query is shown as unavailable, never as zero patients.
  const waitingPatients = activeQueue ?? [];
  const pendingHandovers = pendingHandoversData ?? [];
  const queueDataUnavailable = queueError || !!checklistsError;
  const patientsInPrepCount = waitingPatients.filter((q) => {
    const checklist = checklists.find((c) => c.patient_id === q.patient_id);
    return !checklist?.ready_for_doctor && !checklist?.vitals_completed;
  }).length;
  const readyForDoctor = waitingPatients.filter(
    (q) =>
      (q.status === 'waiting' || q.status === 'called') &&
      checklists.some((c) => c.patient_id === q.patient_id && c.ready_for_doctor)
  ).length;

  // Each figure is left out while it loads and named when it failed, so a failure never reads as 0.
  const summary = [
    queueError ? 'Queue count unavailable' : !queueLoading && `${waitingPatients.length} in queue`,
    queueDataUnavailable
      ? 'prep status unavailable'
      : !queueLoading && !checklistsLoading && `${readyForDoctor} ready for doctor`,
    vitalsError ? 'vitals count unavailable' : !vitalsLoading && `${vitalsCount ?? 0} vitals today`,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nursing"
        description={
          // Always one line, so the page does not move when the figures arrive.
          <span className="block first-letter:uppercase">
            {summary.length > 0 ? summary.join(', ') : 'Loading the queue'}
          </span>
        }
        actions={
          <>
            {/* CLIN-29: administration needs a selected due dose (prescription + patient),
              so the shortcut opens the eMAR page instead of an empty modal. */}
            <Button variant="outline" className="touch:min-h-11" asChild>
              <Link to="/hospital/nurse/medications">Administer medication</Link>
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setSelectedPatient(null);
                setIsVitalsModalOpen(true);
              }}
            >
              Record vitals
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More nursing actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setIsMobileLandscapeOpen(true)}>
                  Quick vitals entry
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setIsOfflineVitalsOpen(true)}>
                  Offline vitals entry
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/nurse/protocols">Care protocols</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/queue">Manage queue</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/patients">Patient records</Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <OfflineIndicator />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Patients</TabsTrigger>
          <TabsTrigger value="prep-station">
            Prep station
            <span className="min-w-[1ch] text-xs tabular-nums text-muted-foreground">
              {patientsInPrepCount > 0 && patientsInPrepCount}
            </span>
          </TabsTrigger>
          <TabsTrigger value="offline">Offline data</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid items-start gap-x-6 gap-y-8 max-lg:load-in-order lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
            <NursePatientQueue
              onRecordVitals={(patient) => {
                setSelectedPatient(patient);
                setIsVitalsModalOpen(true);
              }}
            />
            <div className="min-w-0 space-y-8">
              <NurseTaskPanel />
              <section aria-labelledby="handover-title">
                <h2 id="handover-title" className="mb-3 text-base font-semibold">
                  Shift handover
                </h2>
                {handoversError ? (
                  <DataError
                    resource="your pending handovers"
                    onRetry={() => void refetchHandovers()}
                    className="mb-3"
                  />
                ) : (
                  <p className="mb-3 text-sm text-muted-foreground">
                    {pendingHandovers.length === 0
                      ? 'No handover is waiting for you.'
                      : `${pendingHandovers.length} ${pendingHandovers.length === 1 ? 'handover needs' : 'handovers need'} your acknowledgement.`}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {pendingHandovers.length > 0 && (
                    <Button variant="outline" onClick={() => setHandoverMode('view')}>
                      View handovers
                    </Button>
                  )}
                  <Button
                    variant={pendingHandovers.length > 0 ? 'ghost' : 'outline'}
                    onClick={() => setHandoverMode('create')}
                  >
                    Create handover
                  </Button>
                </div>
              </section>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="prep-station">
          <PatientPrepStation />
        </TabsContent>

        <TabsContent value="offline" className="space-y-8">
          <SyncProgressPanel />
          <OfflineVitalsHistory />
        </TabsContent>
      </Tabs>

      <RecordVitalsModal
        open={isVitalsModalOpen}
        onOpenChange={setIsVitalsModalOpen}
        patient={selectedPatient}
        showPatientSelector={!selectedPatient}
      />

      <OfflineVitalsCaptureModal open={isOfflineVitalsOpen} onOpenChange={setIsOfflineVitalsOpen} />

      <MobileLandscapeVitalsForm
        isOpen={isMobileLandscapeOpen}
        onClose={() => setIsMobileLandscapeOpen(false)}
      />

      <ShiftHandoverModal
        open={handoverMode !== null}
        onOpenChange={(open) => !open && setHandoverMode(null)}
        mode={handoverMode || 'create'}
      />
    </div>
  );
}
