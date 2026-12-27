import { useId, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock,
  OctagonAlert,
  TriangleAlert,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { CriticalLabAlert } from '@/hooks/useCriticalLabAlerts';
import { cn } from '@/lib/utils';

interface CriticalLabAlertBannerProps {
  alert: CriticalLabAlert;
  onAcknowledge: (notes?: string) => void;
  onResolve: (notes: string) => void;
  isLoading?: boolean;
}

const SEVERITY_LABEL: Record<string, string> = {
  critical_high: 'Critical high',
  critical_low: 'Critical low',
  warning: 'Warning',
};

const time = (value: string) =>
  new Date(value).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

/** One escalation-tracked critical result in the status dock. */
export function CriticalLabAlertBanner({
  alert,
  onAcknowledge,
  onResolve,
  isLoading = false,
}: CriticalLabAlertBannerProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [resolveNotes, setResolveNotes] = useState('');
  const notesId = useId();
  const critical = alert.severity === 'critical_high' || alert.severity === 'critical_low';
  const Icon = critical ? OctagonAlert : TriangleAlert;

  const chain = [
    {
      who: 'Ordering doctor',
      notified: alert.primary_notified_at,
      acknowledged: alert.primary_acknowledged_at,
      pending: 'not notified yet',
    },
    {
      who: 'On-call doctor',
      notified: alert.on_call_notified_at,
      acknowledged: alert.on_call_acknowledged_at,
      pending: 'notified after 5 min',
    },
    {
      who: 'Emergency department',
      notified: alert.er_notified_at,
      acknowledged: alert.er_acknowledged_at,
      pending: 'notified after 10 min',
    },
  ];
  // The latest step someone was asked to act on: the one line that answers "who has this?".
  const latest = [...chain].reverse().find((step) => step.notified || step.acknowledged);

  return (
    <div
      role="alert"
      aria-label={`Critical lab alert: ${alert.test_name}`}
      className={cn(
        'border-t-2 px-4 py-3 text-sm lg:px-6',
        critical ? 'border-critical bg-destructive-subtle' : 'border-warning bg-warning-subtle'
      )}
    >
      <div className="flex flex-col gap-x-6 gap-y-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <Icon
            className={cn('mt-0.5 size-5 shrink-0', critical ? 'text-destructive' : 'text-warning')}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="font-semibold">
              {SEVERITY_LABEL[alert.severity] ?? 'Critical'}: {alert.test_name}{' '}
              <span className="identifier">{alert.result_value}</span>
            </p>
            <p className="text-muted-foreground">
              Raised at {time(alert.created_at)}.{' '}
              {latest
                ? latest.acknowledged
                  ? `${latest.who} acknowledged at ${time(latest.acknowledged)}.`
                  : `${latest.who} notified at ${time(latest.notified as string)}, waiting for acknowledgement.`
                : 'Nobody has been notified yet.'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {!alert.primary_acknowledged_at && (
            <Button
              variant={critical ? 'destructive' : 'default'}
              onClick={() => onAcknowledge()}
              loading={isLoading}
            >
              Acknowledge
            </Button>
          )}
          {alert.primary_acknowledged_at && !alert.is_resolved && (
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">Mark resolved</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Resolve critical result: {alert.test_name}</DialogTitle>
                  <DialogDescription>
                    What was done is saved with the result and shown in the audit log.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-2">
                  <Label htmlFor={notesId}>Action taken</Label>
                  <Textarea
                    id={notesId}
                    placeholder="Repeat potassium 4.2, within range. Patient stable."
                    value={resolveNotes}
                    onChange={(e) => setResolveNotes(e.target.value)}
                    className="min-h-24"
                  />
                </div>
                <DialogFooter>
                  <Button
                    onClick={() => {
                      onResolve(resolveNotes);
                      setResolveNotes('');
                    }}
                    disabled={!resolveNotes.trim()}
                    loading={isLoading}
                  >
                    Resolve
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setIsExpanded(!isExpanded)}
            aria-expanded={isExpanded}
            aria-label={isExpanded ? 'Hide escalation details' : 'Show escalation details'}
          >
            <ChevronDown
              className={cn('transition-transform duration-press', isExpanded && 'rotate-180')}
            />
          </Button>
        </div>
      </div>

      {isExpanded && (
        <div className="mt-3 space-y-2 pl-8">
          <ol className="flex flex-wrap gap-x-6 gap-y-1">
            {chain.map(({ who, notified, acknowledged, pending }) => {
              const StepIcon = acknowledged ? CheckCircle2 : notified ? Clock : Circle;
              return (
                <li key={who} className="flex items-center gap-2">
                  <StepIcon
                    className={cn(
                      'size-4 shrink-0',
                      acknowledged
                        ? 'text-success'
                        : notified
                          ? 'text-warning'
                          : 'text-muted-foreground'
                    )}
                    aria-hidden="true"
                  />
                  <span>
                    <span className="font-medium">{who}</span>{' '}
                    {acknowledged
                      ? `acknowledged ${time(acknowledged)}`
                      : notified
                        ? `notified ${time(notified)}`
                        : pending}
                  </span>
                </li>
              );
            })}
          </ol>
          {alert.primary_action_notes && (
            <p>
              <span className="font-medium">Ordering doctor’s action:</span>{' '}
              {alert.primary_action_notes}
            </p>
          )}
          {alert.on_call_action_taken && <p>Action taken by on-call staff.</p>}
        </div>
      )}
    </div>
  );
}
