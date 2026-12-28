import { useId, useState } from 'react';
import { ChevronDown, OctagonAlert, PhoneCall, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { inMinutes } from '@/components/lab/labOrder';
import { fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import {
  isImaging,
  useCriticalResultSafeguard,
  type SafeguardOrder,
} from '@/hooks/useCriticalResultSafeguard';
import {
  criticalHeadline,
  criticalSince,
  OLD_AFTER_MIN,
  safeguardInstruction,
  safeguardStep,
  type SafeguardAlert,
  type SafeguardRole,
} from '@/lib/clinical/criticalResultSafeguard';
import { cn } from '@/lib/utils';

/**
 * Critical results nobody has read back, in the status dock of every page (ADR-0010). It cannot be
 * dismissed: a result leaves when the read-back is recorded, or for one doctor or nurse when they
 * say that they have reviewed it, which is logged. See
 * docs/operations/CRITICAL_RESULT_ESCALATION_SOP.md.
 */
export function CriticalResultSafeguardBanner() {
  const { role, alerts, hasMore, isDown, recordReceipt, recordingId } =
    useCriticalResultSafeguard();
  const [isListOpen, setIsListOpen] = useState(false);
  const [isOldOpen, setIsOldOpen] = useState(false);
  const oldId = useId();

  if (!role || (alerts.length === 0 && !isDown)) return null;
  const recent = alerts.filter(({ minutesOpen }) => minutesOpen < OLD_AFTER_MIN);
  const old = alerts.filter(({ minutesOpen }) => minutesOpen >= OLD_AFTER_MIN);
  const others = recent.length - 1;

  const review = async (alert: SafeguardAlert<SafeguardOrder>) => {
    try {
      await recordReceipt(alert);
      toast.success('Your review is recorded. The read-back is still open.');
    } catch {
      toast.error('Your review was not recorded. Try again, or phone the laboratory.');
    }
  };

  const show = (alert: SafeguardAlert<SafeguardOrder>, isHiddenOnPhone = false) => (
    <CriticalResult
      key={alert.order.id}
      alert={alert}
      role={role}
      className={isHiddenOnPhone ? 'max-sm:hidden' : undefined}
      isRecording={recordingId === alert.order.id}
      onReviewed={() => void review(alert)}
    />
  );

  return (
    // Not atomic: when the minutes change, only the minutes are read out.
    <section role="alert" aria-atomic="false" aria-label="Critical results without a read-back">
      {isDown && (
        <div className="flex items-start gap-3 border-t-2 border-critical bg-destructive-subtle px-4 py-3 text-sm lg:px-6">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
          <p className="max-w-measure">
            <strong>Critical-result safeguard unavailable.</strong> Critical results cannot be shown
            here. Phone the laboratory and radiology to ask for them.
          </p>
        </div>
      )}
      {recent.map((alert, index) => show(alert, index > 0 && !isListOpen))}
      {others > 0 && (
        <button
          type="button"
          aria-expanded={isListOpen}
          onClick={() => setIsListOpen((isOpen) => !isOpen)}
          className="flex w-full items-center justify-center gap-2 border-t bg-card px-4 py-2 text-sm font-medium sm:hidden"
        >
          {isListOpen
            ? 'Show only the oldest'
            : `Show ${others} more critical ${others === 1 ? 'result' : 'results'}`}
          <Chevron isOpen={isListOpen} />
        </button>
      )}
      {old.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={isOldOpen}
            aria-controls={isOldOpen ? oldId : undefined}
            onClick={() => setIsOldOpen((isOpen) => !isOpen)}
            className="flex w-full items-center gap-2 border-t-2 border-critical bg-destructive-subtle px-4 py-2 text-left text-sm font-medium lg:px-6"
          >
            <OctagonAlert className="size-4 shrink-0 text-destructive" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              {hasMore && 'At least '}
              {old.length} critical {old.length === 1 ? 'result' : 'results'} without a read-back
              for 3 days or more
            </span>
            {isOldOpen ? 'Hide' : 'Show'}
            <Chevron isOpen={isOldOpen} />
          </button>
          {isOldOpen && (
            <div id={oldId} className="max-h-[40dvh] overflow-y-auto">
              {old.map((alert) => show(alert))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

const Chevron = ({ isOpen }: { isOpen: boolean }) => (
  <ChevronDown
    className={cn('size-4 transition-transform duration-press', !isOpen && 'rotate-180')}
    aria-hidden="true"
  />
);

const openTime = (minutes: number) =>
  minutes < OLD_AFTER_MIN ? inMinutes(minutes) : `${Math.floor(minutes / 1440)} days`;

interface CriticalResultProps {
  alert: SafeguardAlert<SafeguardOrder>;
  role: SafeguardRole;
  className?: string;
  isRecording: boolean;
  onReviewed: () => void;
}

/** Three short lines on a phone, two on a wide screen. "More" shows the rest in the same place. */
function CriticalResult({
  alert: { order, stage, minutesOpen, isOrderingClinician },
  role,
  className,
  isRecording,
  onReviewed,
}: CriticalResultProps) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const isScan = isImaging(order);
  const { patient } = order;
  const name = patient ? fullName(patient) : 'Name not recorded';
  // Escalated results turn solid. The words carry the stage too, so colour is not the only signal.
  const isEscalated = stage !== 'primary';
  const openFor = criticalSince(order) === null ? null : openTime(minutesOpen);
  const instruction = safeguardInstruction({
    role,
    minutesOpen,
    isOrderingClinician,
    from: isScan ? 'radiology' : 'the laboratory',
  });
  const placed = 'shrink-0 sm:col-start-3 sm:row-span-2 sm:row-start-1';
  const solid = isEscalated ? 'outline' : 'destructive';

  return (
    <div
      className={cn(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t-2 border-critical px-4 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-y-0 sm:py-3 lg:px-6',
        isEscalated ? 'bg-critical text-critical-foreground' : 'bg-destructive-subtle',
        className
      )}
    >
      {/* The value never gives way: with a long name or large text, the name goes to its own line. */}
      <div className="contents sm:flex sm:min-w-0 sm:flex-wrap sm:items-baseline sm:gap-x-3">
        <p className="line-clamp-2 min-w-0 break-words font-semibold">
          <OctagonAlert
            className={cn(
              'mr-2 inline size-4 align-[-0.15em] max-sm:hidden',
              !isEscalated && 'text-destructive'
            )}
            aria-hidden="true"
          />
          Critical: {criticalHeadline(order)}
        </p>
        <p className="col-span-2 min-w-0 break-words">
          {name} {patient?.mrn && <span className="identifier ml-1">{patient.mrn}</span>}
        </p>
      </div>

      <Button
        size="sm"
        variant="ghost"
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          '-my-1.5 -mr-2 px-2 max-sm:col-start-2 max-sm:row-start-1 sm:row-span-2 sm:m-0',
          isEscalated &&
            'text-critical-foreground hover:bg-critical-foreground/15 hover:text-critical-foreground'
        )}
      >
        {isOpen ? 'Less' : 'More'} <span className="sr-only">about {order.test_name}</span>
        <Chevron isOpen={isOpen} />
      </Button>

      <div className="col-span-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:contents">
        <p className="tabular-nums sm:col-start-1 sm:row-start-2">
          <span className="sm:hidden">{openFor ?? 'Time not known'}, not confirmed</span>
          <span className="max-sm:hidden">
            {openFor ? `Open ${openFor}` : 'Time not known'}, no read-back. {instruction}
          </span>
        </p>
        {role === 'lab_technician' || role === 'admin' ? (
          <Button asChild variant={solid} className={cn(placed, 'touch:min-h-11')}>
            <Link to={isScan ? '/radiology' : `/laboratory?id=${order.id}&step=read-back`}>
              {role === 'lab_technician' && <PhoneCall aria-hidden="true" />}
              {role === 'lab_technician'
                ? 'Record read-back'
                : `Open ${isScan ? 'radiology' : 'the laboratory'}`}
            </Link>
          </Button>
        ) : (
          <Button variant={solid} className={placed} loading={isRecording} onClick={onReviewed}>
            I have reviewed this result
          </Button>
        )}
      </div>

      {isOpen && (
        <div id={id} className="col-span-full max-w-measure space-y-1 pb-1 sm:pt-2">
          <p className="font-medium sm:hidden">{instruction}</p>
          <p>{safeguardStep(minutesOpen)}</p>
          {order.result_notes && (
            <p className="whitespace-pre-line break-words">{order.result_notes}</p>
          )}
        </div>
      )}
    </div>
  );
}
