import { Activity, AlertCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { DataError } from '@/components/common/DataStatus';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';

interface ActivityItem {
  id: string;
  type: 'patient_registered' | 'consultation' | 'prescription' | 'lab_order' | 'payment' | 'alert';
  title: string;
  description: string;
  time: string;
  status?: 'success' | 'warning' | 'pending';
}

interface RecentActivityProps {
  activities?: ActivityItem[];
}

export function RecentActivity({ activities: propActivities }: RecentActivityProps) {
  const { hospital } = useAuth();

  const {
    data: fetchActivities,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['recent-activities', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) return [];
      const { data, error } = await supabase
        .from('activity_logs')
        .select('*')
        .eq('hospital_id', hospital.id)
        .order('created_at', { ascending: false })
        .limit(10);

      // Thrown, so that a failure is not shown as "no activity".
      if (error) throw error;

      return data.map((log: any) => ({
        id: log.id,
        title: log.action_type?.replace(/_/g, ' ') || 'Activity',
        description:
          typeof log.details === 'string'
            ? log.details
            : log.details?.reason ||
              log.details?.notes ||
              log.entity_type?.replace(/_/g, ' ') ||
              'System action',
        time: formatDistanceToNow(new Date(log.created_at), { addSuffix: true }),
        type:
          log.entity_type === 'patients'
            ? 'patient_registered'
            : log.entity_type === 'consultation'
              ? 'consultation'
              : log.entity_type === 'prescription'
                ? 'prescription'
                : log.entity_type === 'lab_order'
                  ? 'lab_order'
                  : 'alert',
        status: log.severity === 'error' ? 'warning' : 'success',
      }));
    },
    enabled: !!hospital?.id && (!propActivities || propActivities.length === 0),
  });

  const activities = propActivities?.length ? propActivities : fetchActivities;

  return (
    <section aria-labelledby="recent-activity" className="space-y-3">
      <h2 id="recent-activity" className="text-base font-semibold">
        Recent activity
      </h2>

      {isError ? (
        <DataError resource="recent activity" onRetry={() => void refetch()} />
      ) : !activities ? (
        <div role="status" aria-label="Loading recent activity" className="surface divide-y">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="space-y-2 px-4 py-3">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-4 w-3/5" />
            </div>
          ))}
        </div>
      ) : activities.length === 0 ? (
        <EmptyState
          icon={Activity}
          size="sm"
          className="surface"
          title="No activity yet"
          description="Changes to patients, orders and payments appear here."
        />
      ) : (
        <ul className="surface divide-y">
          {activities.map((activity) => (
            <li
              key={activity.id}
              className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3 text-sm"
            >
              <div className="min-w-0 flex-[1_1_8rem]">
                <p className="flex items-center gap-1.5 font-medium">
                  {activity.status === 'warning' && (
                    <>
                      <AlertCircle className="size-4 shrink-0 text-warning" aria-hidden="true" />
                      <span className="sr-only">Warning: </span>
                    </>
                  )}
                  <span className="min-w-0 break-words first-letter:uppercase">
                    {activity.title}
                  </span>
                </p>
                <p className="line-clamp-2 break-words text-muted-foreground">
                  {activity.description}
                </p>
              </div>
              <p className="text-muted-foreground">{activity.time}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
