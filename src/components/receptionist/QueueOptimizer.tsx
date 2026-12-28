import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Users } from 'lucide-react';
import { toast } from 'sonner';

import { DataError } from '@/components/common/DataStatus';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { formatWait } from '@/components/queue/waitTime';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

interface QueueEntry {
  id: string;
  patient_id: string;
  patient_name: string;
  priority: 'routine' | 'urgent' | 'emergency';
  status: 'waiting' | 'in_prep' | 'in_service' | 'completed';
  checked_in_at: string;
  estimated_wait_time: number;
  assigned_doctor_id?: string;
  doctor_name?: string;
  room_number?: string;
  optimization_score?: number;
}

export function QueueOptimizer() {
  const { hospital } = useAuth();
  const queryClient = useQueryClient();
  const [isOptimizing, setIsOptimizing] = useState(false);

  const {
    data: queue,
    isError,
    isFetching,
  } = useQuery({
    queryKey: ['active-queue', hospital?.id],
    queryFn: async () => {
      // In a real app, this would be a complex join
      // For now, we simulate the active queue fetching
      const { data, error } = await supabase
        .from('appointments')
        .select(
          `
          id,
          patient_id,
          priority,
          status,
          created_at,
          doctor_id,
          profiles:doctor_id (full_name),
          patients:patient_id (first_name, last_name)
        `
        )
        .eq('hospital_id', hospital?.id)
        .in('status', ['waiting', 'called', 'in_prep', 'in_service'])
        .order('created_at', { ascending: true });

      if (error) throw error;

      return data.map((item) => ({
        id: item.id,
        patient_id: item.patient_id,
        patient_name: `${(item.patients as any)?.first_name} ${(item.patients as any)?.last_name}`,
        priority: item.priority as any,
        status: normalizeQueueStatus(item.status),
        checked_in_at: item.created_at,
        doctor_name: (item.profiles as any)?.full_name,
        estimated_wait_time: calculateInitialWait(item.created_at),
        optimization_score: calculateScore(item),
      })) as QueueEntry[];
    },
    enabled: !!hospital?.id,
  });

  const calculateInitialWait = (createdAt: string) => {
    const minutes = Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000);
    return Math.max(0, minutes);
  };

  const calculateScore = (item: any) => {
    let score = 0;
    if (item.priority === 'emergency') score += 100;
    if (item.priority === 'urgent') score += 50;
    const waitTime = Math.floor((Date.now() - new Date(item.created_at).getTime()) / 60000);
    score += waitTime * 2;
    return score;
  };

  const optimizeMutation = useMutation({
    mutationFn: async () => {
      if (!queue?.length) {
        toast.info('Nobody is in the queue');
        return;
      }
      setIsOptimizing(true);
      // Simulate AI processing time
      await new Promise((resolve) => setTimeout(resolve, 2500));

      // In a real app, this would call a Supabase Edge Function
      const { data, error } = await supabase.functions.invoke('optimize-queue', {
        body: { hospitalId: hospital?.id },
      });

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['active-queue'] });
      toast.success('Queue order updated');
      setIsOptimizing(false);
    },
    onError: (error) => {
      console.error('Optimization error:', error);
      toast.error('Queue order not updated. Try again.');
      setIsOptimizing(false);
    },
  });

  const ranked = [...(queue ?? [])].sort(
    (a, b) => (b.optimization_score || 0) - (a.optimization_score || 0)
  );

  const renderQueue = () => {
    if (isError)
      return (
        <DataError
          resource="the queue"
          onRetry={() => void queryClient.invalidateQueries({ queryKey: ['active-queue'] })}
        />
      );
    if (!queue)
      return (
        <div role="status" aria-label="Loading the queue" className="surface divide-y">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="space-y-2 px-4 py-4">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-4 w-3/5" />
            </div>
          ))}
        </div>
      );
    if (ranked.length === 0)
      return (
        <EmptyState
          icon={Users}
          className="surface"
          title="Nobody is in the queue"
          description="Patients appear here after check-in."
        />
      );
    return (
      <ol className="surface divide-y">
        {ranked.map((entry, index) => (
          <li key={entry.id} className="flex items-start gap-4 px-4 py-3 text-sm">
            <span className="w-6 shrink-0 text-right font-semibold tabular-nums">{index + 1}</span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 break-words font-medium">{entry.patient_name}</span>
                <PriorityBadge priority={entry.priority} />
                <Badge variant="outline">{STATUS_LABELS[entry.status]}</Badge>
              </div>
              <p className="text-muted-foreground">
                Waited {formatWait(entry.estimated_wait_time)},{' '}
                {entry.doctor_name ? `Dr. ${entry.doctor_name}` : 'no doctor yet'}
              </p>
            </div>
            <p className="shrink-0 text-right text-muted-foreground">
              Score{' '}
              <span className="font-semibold tabular-nums text-foreground">
                {(entry.optimization_score || 0).toFixed(0)}
              </span>
            </p>
          </li>
        ))}
      </ol>
    );
  };

  return (
    <section aria-labelledby="queue-optimization" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-prose space-y-1">
          <h2 id="queue-optimization" className="text-base font-semibold">
            Suggested order
          </h2>
          <p className="text-sm text-muted-foreground">
            The score adds priority and time waited, so a long wait can rank above an emergency.
            Read the priority as well as the order.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            loading={isFetching}
            onClick={() => queryClient.invalidateQueries({ queryKey: ['active-queue'] })}
          >
            <RefreshCw />
            Refresh
          </Button>
          <Button
            variant="outline"
            onClick={() => optimizeMutation.mutate()}
            loading={isOptimizing}
            disabled={isOptimizing || !queue?.length}
          >
            Run optimization
          </Button>
        </div>
      </div>
      {renderQueue()}
    </section>
  );
}

const STATUS_LABELS: Record<QueueEntry['status'], string> = {
  waiting: 'Waiting',
  in_prep: 'In preparation',
  in_service: 'In service',
  completed: 'Completed',
};

const normalizeQueueStatus = (status: string): QueueEntry['status'] => {
  switch (status) {
    case 'prepping':
    case 'in_prep':
      return 'in_prep';
    case 'consulting':
    case 'in_service':
      return 'in_service';
    case 'completed':
      return 'completed';
    default:
      return 'waiting';
  }
};
