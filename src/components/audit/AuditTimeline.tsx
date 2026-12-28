import { useId, useState } from 'react';
import { useAuditTrail, type RecordType, type Amendment } from '@/hooks/useAuditTrail';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';

/**
 * Phase 2B: Audit Timeline Component
 *
 * Visual timeline showing all amendments to a record with:
 * - Chronological events (original → amendment1 → amendment2 → current)
 * - Timestamp, actor, reason, before/after values
 * - Color coding by event type
 * - Hover tooltips with full details
 * - Expandable detail view
 * - "View Full Details" link to forensic modal
 *
 * @example
 * ```typescript
 * <AuditTimeline
 *   recordId="rx_123"
 *   recordType="prescription"
 *   onViewForensics={() => setShowForensicModal(true)}
 * />
 * ```
 */

export interface AuditTimelineProps {
  /** Record ID to show audit trail for */
  recordId: string;
  /** Type of record (prescription, lab_result, appointment) */
  recordType?: RecordType;
  /** Callback when "View Full Details" clicked */
  onViewForensics?: () => void;
  /** Max amendments to show (rest in "show more") */
  maxAmendments?: number;
  /** Hide if no amendments */
  hideIfEmpty?: boolean;
}

const severityBadges = {
  CRITICAL: { label: 'Critical', variant: 'destructive' },
  HIGH: { label: 'High', variant: 'warning' },
  MEDIUM: { label: 'Medium', variant: 'secondary' },
  LOW: { label: 'Low', variant: 'secondary' },
} as const;

const changeTypeLabels: Record<string, string> = {
  CREATE: 'Created',
  APPROVE: 'Approved',
  REJECT: 'Rejected',
  AMEND: 'Amended',
  VERIFIED: 'Verified',
  CORRECTED: 'Corrected',
  INVALIDATED: 'Invalidated',
  CRITICAL_ALERT: 'Critical alert',
  RESCHEDULE: 'Rescheduled',
  CANCEL: 'Cancelled',
};

export function AuditTimeline({
  recordId,
  recordType = 'prescription',
  onViewForensics,
  maxAmendments = 3,
  hideIfEmpty = false,
}: AuditTimelineProps) {
  const { auditTrail, isLoading, error, hasAmendments, refetch } = useAuditTrail(
    recordId,
    recordType
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);

  // Hide if no amendments and hideIfEmpty is true
  if (hideIfEmpty && !hasAmendments && !isLoading) {
    return null;
  }

  const displayedAmendments = showMore ? auditTrail : auditTrail.slice(0, maxAmendments);
  const hasMoreAmendments = auditTrail.length > maxAmendments;

  return (
    <section className="space-y-3">
      <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        {recordType === 'prescription' ? 'Prescription' : 'Record'} history
        {hasAmendments && (
          <span className="font-normal text-muted-foreground">
            {auditTrail.length} {auditTrail.length === 1 ? 'amendment' : 'amendments'}
          </span>
        )}
      </h3>

      {isLoading && (
        <div className="space-y-3" role="status" aria-label="Loading the history">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      )}

      {error && <DataError resource="the history" onRetry={() => void refetch()} />}

      {!isLoading && !error && !hasAmendments && (
        <p className="py-4 text-sm text-muted-foreground">No amendments yet</p>
      )}

      {!isLoading && !error && hasAmendments && (
        <>
          <ol className="divide-y border-y text-sm">
            {displayedAmendments.map((amendment) => (
              <TimelineEvent
                key={amendment.amendmentId}
                amendment={amendment}
                isExpanded={expandedId === amendment.amendmentId}
                onToggleExpand={() =>
                  setExpandedId(expandedId === amendment.amendmentId ? null : amendment.amendmentId)
                }
              />
            ))}
          </ol>

          {hasMoreAmendments && (
            <Button variant="ghost" size="sm" onClick={() => setShowMore(!showMore)}>
              {showMore ? 'Show fewer' : `Show ${auditTrail.length - maxAmendments} more`}
            </Button>
          )}
          {onViewForensics && (
            <Button variant="outline" size="sm" onClick={onViewForensics}>
              View full details
            </Button>
          )}
        </>
      )}
    </section>
  );
}

interface TimelineEventProps {
  amendment: Amendment;
  isExpanded: boolean;
  onToggleExpand: () => void;
}

function TimelineEvent({ amendment, isExpanded, onToggleExpand }: TimelineEventProps) {
  const detailsId = useId();
  const severity = severityBadges[amendment.severity];
  const originalDisplay = formatValue(amendment.originalValue);
  const amendedDisplay = formatValue(amendment.amendedValue);

  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {changeTypeLabels[amendment.changeType] ?? amendment.changeType}
            {severity && <Badge variant={severity.variant}>{severity.label}</Badge>}
          </p>
          <p className="break-words text-muted-foreground">
            {amendment.amendedBy.name}, {amendment.amendedBy.role}
          </p>
          <p className="tabular-nums text-muted-foreground">
            {format(new Date(amendment.timestamp), 'd MMM yyyy, HH:mm')} (
            {formatDistanceToNow(new Date(amendment.timestamp), { addSuffix: true })})
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={onToggleExpand}
          aria-expanded={isExpanded}
          aria-controls={isExpanded ? detailsId : undefined}
        >
          {isExpanded ? 'Hide details' : 'Show details'}
          {isExpanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </Button>
      </div>

      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Before</dt>
          <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{originalDisplay}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">After</dt>
          <dd className="whitespace-pre-wrap font-semibold [overflow-wrap:anywhere]">
            {amendedDisplay}
          </dd>
        </div>
      </dl>

      {isExpanded && (
        <dl id={detailsId} className="space-y-2">
          {amendment.reason && (
            <div>
              <dt className="text-xs text-muted-foreground">Reason</dt>
              <dd className="break-words">{amendment.reason}</dd>
            </div>
          )}
          {amendment.approvedBy && (
            <div>
              <dt className="text-xs text-muted-foreground">Reviewed by</dt>
              <dd className="break-words">
                {amendment.approvedBy.name}, {amendment.approvedBy.role}
              </dd>
            </div>
          )}
          {amendment.legalHoldAt && (
            <div>
              <dt className="text-xs text-muted-foreground">Legal hold</dt>
              <dd>
                <Badge variant="warning">Under legal hold</Badge>
              </dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-muted-foreground">Amendment ID</dt>
            <dd className="identifier [overflow-wrap:anywhere]">{amendment.amendmentId}</dd>
          </div>
        </dl>
      )}
    </li>
  );
}

/**
 * Format value for display (handles objects, nulls, etc.)
 */
function formatValue(value: unknown): string {
  if (value === null || value === undefined) {
    return 'Not recorded';
  }
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }
  return String(value);
}
