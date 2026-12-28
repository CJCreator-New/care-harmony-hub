import { useId, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Check, ChevronDown, Clock3 } from 'lucide-react';
import { toast } from 'sonner';

import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { ageAndSex, fullName } from '@/components/patients/patientFormat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  toldText,
  useDischargeActions,
  waitsFor,
  type Discharge,
  type DischargeHistoryEntry,
  type DischargePart,
} from '@/modules/discharge-pipeline';

const ACTION_LABEL: Record<DischargePart, string> = {
  doctor: 'Sign again',
  pharmacy: 'Clear medicines',
  billing: 'Clear bill',
  nurse: 'Release',
};

const HISTORY_LABEL: Record<DischargeHistoryEntry['action'], string> = {
  started: 'Started',
  signed_again: 'Signed again',
  pharmacy_cleared: 'Medicines cleared',
  billing_cleared: 'Bill cleared',
  released: 'Released',
  sent_back: 'Sent back',
  cancelled: 'Cancelled',
  left_against_advice: 'Left against medical advice',
};

const PLACE: Record<string, string> = {
  doctor: 'to the doctor',
  pharmacist: 'to pharmacy',
  billing: 'to billing',
};

/** The four parts and which are done. Pharmacy and billing are side by side, not one after the other. */
function Parts({ discharge }: { discharge: Discharge }) {
  const open = waitsFor(discharge);
  const parts: { part: DischargePart; name: string; done: boolean }[] = [
    { part: 'doctor', name: 'Doctor', done: discharge.doctor_signed },
    { part: 'pharmacy', name: 'Pharmacy', done: discharge.pharmacy_cleared },
    { part: 'billing', name: 'Billing', done: discharge.billing_cleared },
    { part: 'nurse', name: 'Nurse', done: discharge.status === 'completed' },
  ];
  return (
    <ul aria-label="Progress" className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {parts.map(({ part, name, done }) => {
        const isOpen = open.includes(part);
        const Icon = done ? Check : Clock3;
        return (
          <li
            key={part}
            className={cn('flex items-center gap-1.5', !done && !isOpen && 'text-muted-foreground')}
          >
            <Icon className={cn('size-4', done && 'text-success')} aria-hidden="true" />
            <span className={cn(isOpen && 'font-medium')}>
              {name}: {done ? 'done' : isOpen ? 'waiting' : 'later'}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function History({ entries }: { entries: DischargeHistoryEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing was recorded.</p>;
  }
  return (
    <ol className="space-y-3 border-l pl-4 text-sm">
      {entries.map((entry, index) => (
        <li key={index}>
          <p>
            <span className="font-medium">
              {HISTORY_LABEL[entry.action] ?? entry.action}
              {entry.action === 'sent_back' && ` ${PLACE[entry.to] ?? ''}`}
            </span>{' '}
            by {entry.by},{' '}
            <time dateTime={entry.at} className="tabular-nums text-muted-foreground">
              {formatDate(entry.at, {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })}
            </time>
          </p>
          {entry.reason && <p className="break-words text-muted-foreground">{entry.reason}</p>}
        </li>
      ))}
    </ol>
  );
}

interface DischargeRowProps {
  discharge: Discharge;
  /** The part this person can do now. Without it the row only shows where the discharge is. */
  part?: DischargePart;
  /** One primary button per page: the first row that waits for this person. */
  isFirst?: boolean;
  canCancel?: boolean;
  onOpen?: () => void;
}

export function DischargeRow({ discharge, part, isFirst, canCancel, onOpen }: DischargeRowProps) {
  const [showHistory, setShowHistory] = useState(false);
  const historyId = useId();
  const { cancel, isPending } = useDischargeActions();
  const { patient } = discharge;
  const name = patient ? fullName(patient) : 'Patient name not available';
  const isOpen = discharge.status === 'staging' || discharge.status === 'in_progress';

  const cancelDischarge = async (reason: string) => {
    try {
      const told = await cancel(discharge.id, reason);
      toast.success(`Discharge of ${name} cancelled`, { description: toldText(told) });
    } catch (error) {
      toast.error('The discharge was not cancelled', { description: (error as Error).message });
      throw error;
    }
  };

  return (
    <li
      id={`discharge-${discharge.patient_id}`}
      tabIndex={-1}
      className="space-y-3 p-4 focus-visible:-outline-offset-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-64 space-y-1">
          <h3 className="break-words font-semibold">{name}</h3>
          <p className="break-words text-sm text-muted-foreground">
            {patient && (
              <>
                <span className="identifier">{patient.mrn}</span>,{' '}
                {ageAndSex(patient.date_of_birth, patient.gender)}.{' '}
              </>
            )}
            {isOpen ? 'Started ' : 'Finished '}
            {formatDistanceToNow(new Date(isOpen ? discharge.created_at : discharge.updated_at), {
              addSuffix: true,
            })}
            {discharge.clinical_notes?.diagnosis && `. ${discharge.clinical_notes.diagnosis}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showHistory}
            aria-controls={historyId}
            onClick={() => setShowHistory(!showHistory)}
          >
            History <span className="sr-only">of {name}</span>
            <ChevronDown
              className={cn('transition-transform', showHistory && 'rotate-180')}
              aria-hidden="true"
            />
          </Button>
          {canCancel && (
            <ConfirmDestructiveAction
              trigger={
                <Button variant="ghost" size="sm">
                  Cancel discharge <span className="sr-only">of {name}</span>
                </Button>
              }
              title={`Cancel the discharge of ${name}?`}
              description="The patient stays. To discharge them later, start again."
              confirmLabel="Cancel the discharge"
              reasonLabel="Why does the patient stay?"
              reasonPlaceholder=""
              isPending={isPending}
              onConfirm={cancelDischarge}
            />
          )}
          {part && (
            <Button variant={isFirst ? 'default' : 'outline'} onClick={onOpen}>
              {ACTION_LABEL[part]} <span className="sr-only">for {name}</span>
            </Button>
          )}
        </div>
      </div>

      {isOpen ? (
        <Parts discharge={discharge} />
      ) : (
        <Badge variant={discharge.status === 'completed_ama' ? 'warning' : 'secondary'}>
          {discharge.status === 'completed'
            ? 'Released'
            : discharge.status === 'cancelled'
              ? 'Cancelled'
              : 'Left against medical advice'}
        </Badge>
      )}
      {isOpen && discharge.rejection_reason && (
        <p className="break-words text-sm">
          <span className="font-medium">Sent back:</span> {discharge.rejection_reason}
        </p>
      )}
      <div id={historyId} hidden={!showHistory}>
        <History entries={discharge.metadata?.history ?? []} />
      </div>
    </li>
  );
}
