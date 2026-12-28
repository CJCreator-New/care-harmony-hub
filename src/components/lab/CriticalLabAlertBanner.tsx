import { useEffect, useState } from 'react';
import { OctagonAlert, PhoneCall } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface CriticalLabAlertBannerProps {
  criticalOrders: readonly any[];
  onAcknowledgeClick: (order: any) => void;
}

export function CriticalLabAlertBanner({
  criticalOrders,
  onAcknowledgeClick,
}: CriticalLabAlertBannerProps) {
  const [now, setNow] = useState(Date.now());

  // Tick every second for live SLA countdown
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Filter to orders that are critical and have not had closed-loop read-back completed
  const unacknowledgedCritical = criticalOrders.filter((order) => {
    if (!order.is_critical) return false;
    // Check if results object has acknowledgment recorded
    const ack = order.results?.acknowledgment;
    if (ack && ack.verbalReadBackConfirmed) return false;
    return true;
  });

  if (unacknowledgedCritical.length === 0) {
    return null;
  }

  // Focus on highest urgency (oldest notification time = least SLA time remaining)
  const sortedOrders = [...unacknowledgedCritical].sort((a, b) => {
    const timeA = new Date(a.critical_notified_at || a.completed_at || a.ordered_at).getTime();
    const timeB = new Date(b.critical_notified_at || b.completed_at || b.ordered_at).getTime();
    return timeA - timeB;
  });

  const urgentOrder = sortedOrders[0];
  const notifiedAt = new Date(
    urgentOrder.critical_notified_at || urgentOrder.completed_at || urgentOrder.ordered_at
  ).getTime();

  // 15-minute CLIA / CAP closed-loop notification SLA
  const SLA_DURATION_MS = 15 * 60 * 1000;
  const elapsedMs = now - notifiedAt;
  const remainingMs = SLA_DURATION_MS - elapsedMs;

  const isBreached = remainingMs <= 0;
  const minutes = Math.floor(Math.abs(remainingMs) / 60000);
  const seconds = String(Math.floor((Math.abs(remainingMs) % 60000) / 1000)).padStart(2, '0');
  const others = unacknowledgedCritical.length - 1;
  const { patient } = urgentOrder;
  const summary = urgentOrder.results?.criticalSummary || urgentOrder.result_notes;

  return (
    <section
      role="alert"
      aria-label="Unacknowledged critical lab value"
      className={cn(
        'flex flex-col gap-x-6 gap-y-3 rounded-xl border border-critical px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between',
        isBreached ? 'bg-critical text-critical-foreground' : 'bg-destructive-subtle'
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <OctagonAlert
          className={cn('mt-0.5 size-5 shrink-0', !isBreached && 'text-destructive')}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="flex flex-wrap items-baseline gap-x-2 font-semibold">
            <span>Critical result: {urgentOrder.test_name}</span>
            <span>
              {patient ? `${patient.first_name} ${patient.last_name}` : urgentOrder.patient_id}
            </span>
            {patient?.mrn && <span className="identifier font-normal">{patient.mrn}</span>}
          </p>
          {summary && <p className="font-medium">{summary}</p>}
          <p>
            {/* The clock ticks every second. Without this the alert would be read out each time. */}
            <strong role="timer" aria-live="off" className="font-semibold tabular-nums">
              {isBreached
                ? `Read-back overdue by ${minutes} min ${seconds} s (15 min limit).`
                : `Read-back due in ${minutes} min ${seconds} s (15 min limit).`}
            </strong>{' '}
            CLIA / CAP closed-loop protocol requires direct verbal communication with read-back
            verification to the attending caregiver.
          </p>
          {others > 0 && (
            <p className="font-medium">
              {others} more critical {others === 1 ? 'result' : 'results'} without a read-back.
            </p>
          )}
        </div>
      </div>
      <Button
        variant={isBreached ? 'outline' : 'destructive'}
        className="shrink-0"
        onClick={() => onAcknowledgeClick(urgentOrder)}
      >
        <PhoneCall aria-hidden="true" />
        Record read-back
      </Button>
    </section>
  );
}
