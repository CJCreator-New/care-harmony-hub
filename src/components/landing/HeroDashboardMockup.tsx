import { AlertTriangle, OctagonAlert } from 'lucide-react';

import { PriorityBadge } from '@/components/common/PriorityBadge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { stageInstruction } from '@/lib/clinical/criticalResultSafeguard';

const QUEUE = [
  {
    token: 1,
    name: 'Balasubramaniam Venkataraghavan',
    mrn: 'MRN-2610529',
    department: 'General Medicine',
    priority: 'emergency',
    waiting: '6 min',
    action: 'Call',
    pinned: true,
  },
  {
    token: 4,
    name: 'Fatima Begum',
    mrn: 'MRN-2610492',
    department: 'Cardiology',
    priority: 'urgent',
    waiting: '18 min',
    action: 'Continue prep',
  },
  {
    token: 2,
    name: 'Thomas Kurian',
    mrn: 'MRN-2610603',
    department: 'General Medicine',
    priority: 'normal',
    waiting: '41 min',
    action: 'Start prep',
  },
  {
    token: 6,
    name: 'Devendra Patil',
    mrn: 'MRN-2610677',
    department: 'Orthopaedics',
    priority: 'low',
    waiting: '12 min',
    action: 'Start prep',
  },
];

/** The nurse's queue with the critical-result dock, as the app draws them. Nothing here is live. */
export function HeroDashboardMockup() {
  return (
    <figure className="min-w-0">
      <div aria-hidden="true" className="cq surface overflow-hidden">
        <div className="flex items-baseline justify-between gap-4 border-b px-4 py-3">
          <p className="text-base font-semibold">Queue</p>
          <p className="text-sm text-muted-foreground">4 waiting, longest 41 min</p>
        </div>
        <ul className="divide-y">
          {QUEUE.map((entry) => (
            <li
              key={entry.token}
              className={cn(
                'grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 px-4 py-3 cq-md:grid-cols-[6.5rem_2rem_minmax(0,1fr)_4rem_7.5rem] cq-md:items-center',
                entry.pinned && 'bg-destructive-subtle'
              )}
            >
              <span>
                <PriorityBadge priority={entry.priority} />
              </span>
              <span className="identifier self-center font-semibold">#{entry.token}</span>
              <div className="col-span-2 col-start-1 row-start-2 min-w-0 cq-md:col-span-1 cq-md:col-start-3 cq-md:row-start-1">
                <p className="break-words font-medium">{entry.name}</p>
                <p className="text-sm text-muted-foreground">
                  <span className="identifier">{entry.mrn}</span> · {entry.department}
                </p>
                {entry.pinned && (
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-destructive">
                    <AlertTriangle className="size-4 shrink-0" />
                    Emergency bypass, pinned
                  </p>
                )}
              </div>
              <p className="col-start-3 row-start-1 self-center text-right text-sm font-semibold tabular-nums cq-md:col-start-4">
                {entry.waiting}
              </p>
              <span className="col-start-3 row-start-2 self-end justify-self-end cq-md:col-start-5 cq-md:row-start-1 cq-md:self-center">
                <Button asChild size="sm" variant="outline" className="pointer-events-none">
                  <span>{entry.action}</span>
                </Button>
              </span>
            </li>
          ))}
        </ul>
        <div className="flex items-start gap-3 border-t-2 border-critical bg-critical px-4 py-3 text-sm text-critical-foreground">
          <OctagonAlert className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0">
            <p className="flex flex-wrap items-baseline gap-x-2 font-semibold">
              <span>Critical result: Serum potassium</span>
              <span>Harpreet Gill</span>
              <span className="identifier font-normal">MRN-2610418</span>
            </p>
            <p>Potassium 6.8 mmol/L.</p>
            <p>
              <strong className="font-semibold">Escalate to on-call (5 min).</strong> Open 8 min, no
              read-back recorded. {stageInstruction('on_call', false)}
            </p>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-sm text-muted-foreground">
        A nurse's queue, with made-up patients.
        <span className="sr-only">
          {' '}
          Four patients wait in order of priority: one emergency, one urgent, one normal and one
          low, each with a token number, a waiting time and the next step. Below the list, a red bar
          reports a critical potassium result that has been open for 8 minutes without a read-back.
        </span>
      </figcaption>
    </figure>
  );
}
