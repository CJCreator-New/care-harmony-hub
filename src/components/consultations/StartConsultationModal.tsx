import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { DataError } from '@/components/common/DataStatus';
import { ageAndSex, fullName } from '@/components/patients/patientFormat';
import { PatientSearch } from '@/components/patients/PatientSearch';
import { formatWait, minutesWaited } from '@/components/queue/waitTime';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SkeletonList } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useGetOrCreateConsultation } from '@/hooks/useConsultations';
import { compareQueueOrder, useActiveQueue, type QueueEntry } from '@/hooks/useQueue';
import { readyForMe } from './readyPatients';

interface StartConsultationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Everybody in the queue, the ones ready for this doctor first, and a search for anybody else. */
export function StartConsultationModal({ open, onOpenChange }: StartConsultationModalProps) {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { data: queue, isError, refetch } = useActiveQueue();
  const start = useGetOrCreateConsultation();
  const [term, setTerm] = useState('');

  // Ctrl+Shift+N, on every page that has this dialog.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key === 'N' && !open) {
        event.preventDefault();
        onOpenChange(true);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onOpenChange]);

  const see = async (patientId: string) => {
    if (start.isPending) return;
    try {
      const visit = await start.mutateAsync(patientId);
      onOpenChange(false);
      navigate(`/consultations/${visit.id}`);
    } catch {
      // The hook has said why. The list stays open for another try.
    }
  };

  const ready = readyForMe(queue, profile?.id);
  const groups = [
    { title: 'Ready for you', entries: ready },
    {
      title: 'Not ready yet, or with another doctor',
      entries: (queue ?? [])
        .filter((entry) => entry.status !== 'completed' && !ready.includes(entry))
        .sort(compareQueueOrder),
    },
  ].filter(({ entries }) => entries.length > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Start consultation</DialogTitle>
          <DialogDescription>
            Choose a patient. A visit that is still open is opened again.
          </DialogDescription>
        </DialogHeader>

        {/* The search keeps room for its results. Until something is typed, the queue follows at once. */}
        <div className={term.trim() ? undefined : '[&_.min-h-32]:min-h-0'}>
          <PatientSearch
            term={term}
            onTermChange={setTerm}
            onChoose={(patient) => void see(patient.id)}
            renderDetail={(patient) => <Allergies list={patient.allergies} />}
            hint="Anybody in the hospital: type two letters of the name, the MRN or the phone number."
          />
        </div>

        {!term.trim() &&
          (isError ? (
            <DataError resource="the queue" onRetry={() => void refetch()} />
          ) : !queue ? (
            <SkeletonList items={4} />
          ) : (
            groups.map(({ title, entries }) => (
              <section key={title} aria-label={title} className="space-y-1">
                <h3 className="text-sm font-semibold">{title}</h3>
                <ul className="divide-y border-y">
                  {entries.map((entry) => (
                    <QueueRow
                      key={entry.id}
                      entry={entry}
                      isOpening={start.isPending && start.variables === entry.patient_id}
                      onStart={() => void see(entry.patient_id)}
                    />
                  ))}
                </ul>
              </section>
            ))
          ))}
      </DialogContent>
    </Dialog>
  );
}

const Allergies = ({ list }: { list: string[] | null | undefined }) =>
  list?.length ? (
    <span className="flex items-start gap-1.5 text-sm font-medium text-destructive">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      Allergies: {list.join(', ')}
    </span>
  ) : (
    <span className="block text-sm text-muted-foreground">No allergies recorded</span>
  );

function QueueRow({
  entry,
  isOpening,
  onStart,
}: {
  entry: QueueEntry;
  isOpening: boolean;
  onStart: () => void;
}) {
  const { patient, assigned_staff: staff } = entry;
  if (!patient) return null;
  const details = [
    `#${entry.queue_number}`,
    ageAndSex(patient.date_of_birth, patient.gender),
    entry.status === 'in_service'
      ? 'in consultation'
      : `waiting ${formatWait(minutesWaited(entry.check_in_time))}`,
    staff && `Dr. ${fullName(staff)}`,
  ].filter(Boolean);

  return (
    <li className="flex items-center justify-between gap-4 py-3 text-sm">
      <div className="min-w-0 space-y-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <span className="min-w-0 break-words">{fullName(patient)}</span>
          {entry.priority === 'emergency' && <Badge variant="emergency">Emergency</Badge>}
          {entry.priority === 'urgent' && <Badge variant="urgent">Urgent</Badge>}
        </p>
        <p className="text-muted-foreground">
          <span className="identifier">{patient.mrn}</span>
          {details.map((detail) => ` · ${detail}`)}
        </p>
        <Allergies list={patient.allergies} />
      </div>
      <Button size="sm" variant="outline" onClick={onStart} loading={isOpening}>
        Start
        <span className="sr-only"> for {fullName(patient)}</span>
      </Button>
    </li>
  );
}
