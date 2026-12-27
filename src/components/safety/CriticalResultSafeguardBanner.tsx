import { Link } from 'react-router-dom';
import { OctagonAlert, PhoneCall, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { stageInstruction, type SafeguardStage } from '@/lib/clinical/criticalResultSafeguard';
import { useCriticalResultSafeguard } from '@/hooks/useCriticalResultSafeguard';

const STAGE_LABEL: Record<SafeguardStage, string> = {
  primary: 'Notify ordering clinician',
  on_call: 'Escalate to on-call (5 min)',
  ed: 'Escalate to ED (10 min)',
};

/**
 * Interim S0-08 safeguard, rendered in the status dock on every dashboard page for clinical
 * roles. It cannot be dismissed: it clears only when the laboratory records the
 * read-back, or (for a clinician) when they log receipt, which is audited.
 * See docs/operations/CRITICAL_RESULT_ESCALATION_SOP.md.
 */
export function CriticalResultSafeguardBanner() {
  const { enabled, alerts, isLabOrAdmin, loadError, recordReceipt, isRecording } =
    useCriticalResultSafeguard();

  if (!enabled || (alerts.length === 0 && !loadError)) return null;

  return (
    <section role="alert" aria-live="assertive" aria-label="Unacknowledged critical lab results">
      {loadError && (
        <div className="flex items-start gap-3 border-t-2 border-critical bg-destructive-subtle px-4 py-3 text-sm lg:px-6">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
          <p className="max-w-measure">
            <strong>Critical-result safeguard unavailable.</strong> Critical lab results cannot be
            shown here ({loadError}). Follow the telephone escalation procedure and contact the
            laboratory directly.
          </p>
        </div>
      )}

      {alerts.map((a) => {
        const p = a.order.patient;
        const name = p ? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() : '';
        // Escalated results turn solid. The words carry the stage too, so colour is not the only signal.
        const escalated = a.stage !== 'primary';
        return (
          <div
            key={a.order.id}
            className={cn(
              'flex flex-col gap-x-6 gap-y-3 border-t-2 border-critical px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between lg:px-6',
              escalated
                ? 'bg-critical text-critical-foreground'
                : 'bg-destructive-subtle text-foreground'
            )}
          >
            <div className="flex min-w-0 items-start gap-3">
              <OctagonAlert
                className={cn('mt-0.5 size-5 shrink-0', !escalated && 'text-destructive')}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="flex flex-wrap items-baseline gap-x-2 font-semibold">
                  <span>Critical result: {a.order.test_name}</span>
                  {name && <span>{name}</span>}
                  {p?.mrn && <span className="identifier font-normal">{p.mrn}</span>}
                </p>
                {a.order.result_notes && <p>{a.order.result_notes}</p>}
                <p>
                  <strong className="font-semibold">{STAGE_LABEL[a.stage]}.</strong> Open{' '}
                  {a.minutesOpen} min, no read-back recorded.{' '}
                  {stageInstruction(a.stage, isLabOrAdmin)}
                </p>
              </div>
            </div>
            {isLabOrAdmin ? (
              <Button asChild variant={escalated ? 'outline' : 'destructive'} className="shrink-0">
                <Link to="/laboratory">
                  <PhoneCall aria-hidden="true" />
                  Record read-back
                </Link>
              </Button>
            ) : (
              <Button
                variant={escalated ? 'outline' : 'destructive'}
                className="shrink-0"
                loading={isRecording}
                onClick={async () => {
                  try {
                    await recordReceipt(a);
                    toast.success(
                      'Receipt recorded. The laboratory still needs to record the read-back.'
                    );
                  } catch (err) {
                    toast.error(
                      `Receipt not recorded: ${err instanceof Error ? err.message : String(err)}. Phone the laboratory.`
                    );
                  }
                }}
              >
                I have reviewed this result
              </Button>
            )}
          </div>
        );
      })}
    </section>
  );
}
