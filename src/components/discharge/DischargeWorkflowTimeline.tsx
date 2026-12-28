import { formatDate } from '@/lib/format';
import { Skeleton } from '@/components/ui/skeleton';
import type { DischargeWorkflowAuditEntry } from '@/hooks/useDischargeWorkflow';

interface DischargeWorkflowTimelineProps {
  entries: DischargeWorkflowAuditEntry[];
  isLoading?: boolean;
}

const ACTION_LABEL: Record<string, string> = {
  initiate: 'Started',
  approve: 'Approved',
  reject: 'Returned',
  cancel: 'Cancelled',
  discharge_ama: 'Discharged against medical advice',
};

const STEP_LABEL: Record<string, string> = {
  doctor: 'doctor',
  pharmacist: 'pharmacy',
  billing: 'billing',
  nurse: 'nursing',
  completed: 'completed',
  completed_ama: 'completed (AMA)',
  cancelled: 'cancelled',
};

const stepLabel = (step: string) => STEP_LABEL[step] ?? step;

export function DischargeWorkflowTimeline({ entries, isLoading }: DischargeWorkflowTimelineProps) {
  if (isLoading) {
    return <Skeleton className="h-32 rounded-xl" role="status" aria-label="Loading history" />;
  }
  if (entries.length === 0) {
    return (
      <p className="py-4 text-sm text-muted-foreground">
        No audit entries for the selected workflow yet.
      </p>
    );
  }
  return (
    <ol className="surface divide-y">
      {entries.map((entry) => (
        <li key={entry.id} className="space-y-1 px-4 py-3 text-sm">
          <p className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span>
              <span className="font-medium">
                {ACTION_LABEL[entry.transition_action] ?? entry.transition_action}
              </span>{' '}
              by {entry.actor_role.replace(/_/g, ' ')}
            </span>
            <time dateTime={entry.created_at} className="tabular-nums text-muted-foreground">
              {formatDate(entry.created_at, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })}
            </time>
          </p>
          {entry.from_step && entry.to_step && entry.from_step !== entry.to_step && (
            <p className="text-muted-foreground">
              From {stepLabel(entry.from_step)} to {stepLabel(entry.to_step)}
            </p>
          )}
          {entry.reason && <p className="break-words">Reason: {entry.reason}</p>}
        </li>
      ))}
    </ol>
  );
}
