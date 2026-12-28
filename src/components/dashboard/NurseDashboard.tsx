import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MoreHorizontal } from 'lucide-react';
import { isReadyForDoctor, useActiveQueue, type QueueEntry } from '@/hooks/useQueue';
import { HandoversForMe } from '@/components/nurse/HandoversForMe';
import { NursePatientQueue } from '@/components/nurse/NursePatientQueue';
import { NurseTaskPanel } from '@/components/nurse/NurseTaskPanel';
import { PatientPrepModal } from '@/components/nurse/PatientPrepModal';
import { RecordVitalsModal, type VitalsPatient } from '@/components/nurse/RecordVitalsModal';
import { WaitingToSend } from '@/components/nurse/WaitingToSend';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/ui/page-header';

export function NurseDashboard() {
  /** The patient to record vitals for. `'choose'` when the nurse has not picked one. */
  const [vitalsFor, setVitalsFor] = useState<VitalsPatient | 'choose' | null>(null);
  const [prepEntry, setPrepEntry] = useState<QueueEntry | null>(null);

  const { data: queue, isError: queueError } = useActiveQueue();

  const waiting = queue?.filter((entry) => entry.status !== 'in_service') ?? [];
  const ready = waiting.filter(isReadyForDoctor).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nursing"
        description={
          queue
            ? `${waiting.length - ready} to prepare, ${ready} ready for the doctor`
            : 'Queue count unavailable'
        }
        descriptionPending={!queue && !queueError}
        actions={
          <>
            {/* CLIN-29: a dose is given from a prescription, so this opens the list of doses. */}
            <Button variant="outline" className="touch:min-h-11" asChild>
              <Link to="/hospital/nurse/medications">Administer medication</Link>
            </Button>
            <Button variant="outline" onClick={() => setVitalsFor('choose')}>
              Record vitals
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More nursing actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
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

      <WaitingToSend />

      <div className="grid items-start gap-x-6 gap-y-8 max-lg:load-in-order lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <NursePatientQueue onStartPrep={setPrepEntry} onRecordVitals={setVitalsFor} />
        <div className="min-w-0 space-y-8">
          <NurseTaskPanel />
          <HandoversForMe />
        </div>
      </div>

      <PatientPrepModal entry={prepEntry} onClose={() => setPrepEntry(null)} />
      <RecordVitalsModal
        open={vitalsFor !== null}
        onOpenChange={(open) => !open && setVitalsFor(null)}
        patient={vitalsFor === 'choose' ? null : vitalsFor}
      />
    </div>
  );
}
