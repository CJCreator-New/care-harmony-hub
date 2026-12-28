import { format, parseISO } from 'date-fns';
import { History } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';

interface TimelineEvent {
  id: string;
  date: string;
  type: 'consultation' | 'prescription' | 'lab' | 'vitals';
  title: string;
  description: string;
  status?: string;
}

interface Props {
  patientId: string;
  events?: TimelineEvent[];
}

/** Clinical events, newest first as given. It never fills in events that were not passed to it. */
export function PatientTimeline({ events = [] }: Props) {
  if (events.length === 0)
    return (
      <EmptyState
        icon={History}
        className="surface"
        title="Clinical history is not shown here yet"
        description="This does not mean there is none. Look under Consultations, Prescriptions and Laboratory."
      />
    );

  return (
    <ol className="surface divide-y">
      {events.map((event) => (
        <li key={event.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3 text-sm">
          <time dateTime={event.date} className="w-28 shrink-0 tabular-nums text-muted-foreground">
            {format(parseISO(event.date), 'd MMM yyyy')}
            <span className="block">{format(parseISO(event.date), 'HH:mm')}</span>
          </time>
          <div className="min-w-0 flex-1 basis-56">
            <div className="flex flex-wrap items-center gap-2">
              <p className="break-words font-medium">{event.title}</p>
              {event.status && (
                <Badge
                  variant={event.status === 'pending' ? 'warning' : 'secondary'}
                  className="capitalize"
                >
                  {event.status}
                </Badge>
              )}
            </div>
            <p className="break-words text-muted-foreground">{event.description}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
