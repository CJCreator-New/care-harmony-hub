import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import type { SystemAlert } from '@/types/monitoring';

const ACKNOWLEDGED = 'alert_acknowledged';

interface LogRow {
  id: string;
  action_type: string;
  severity: SystemAlert['severity'];
  details: { message?: string; category?: SystemAlert['category'] } | null;
  created_at: string;
}

/**
 * Entries of medium severity and up in the activity log that nobody has acknowledged yet, newest
 * first. The log can only be added to, so an acknowledgement is an entry of its own that names the
 * alert; the alert itself never changes.
 */
export function useAutomatedAlerts() {
  const { hospital, user } = useAuth();
  const queryClient = useQueryClient();

  const { data: activeAlerts, isLoading } = useQuery({
    queryKey: ['automated-alerts', hospital?.id],
    queryFn: async (): Promise<SystemAlert[]> => {
      const { data, error } = await supabase
        .from('activity_logs')
        .select('id, action_type, severity, details, created_at')
        .eq('hospital_id', hospital!.id)
        .in('severity', ['medium', 'high', 'critical'])
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      const alerts = data as unknown as LogRow[];
      if (alerts.length === 0) return [];

      const seen = await supabase
        .from('activity_logs')
        .select('entity_id')
        .eq('hospital_id', hospital!.id)
        .eq('action_type', ACKNOWLEDGED)
        .in(
          'entity_id',
          alerts.map((alert) => alert.id)
        );
      if (seen.error) throw seen.error;
      const acknowledged = new Set(
        (seen.data as { entity_id: string }[]).map((row) => row.entity_id)
      );

      return alerts
        .filter((alert) => !acknowledged.has(alert.id))
        .map((alert) => ({
          id: alert.id,
          severity: alert.severity,
          message: alert.details?.message || alert.action_type.replace(/_/g, ' '),
          timestamp: alert.created_at,
          acknowledged: false,
          category: alert.details?.category ?? 'system',
          source: alert.action_type,
        }));
    },
    enabled: !!hospital?.id,
    refetchInterval: 60_000,
  });

  const { mutate: acknowledgeAlert, isPending: isAcknowledging } = useMutation({
    mutationFn: async ({ alertId }: { alertId: string; userId?: string }) => {
      const entry: TablesInsert<'activity_logs'> = {
        hospital_id: hospital!.id,
        user_id: user!.id,
        action_type: ACKNOWLEDGED,
        entity_type: 'activity_log',
        entity_id: alertId,
        severity: 'info',
      };
      const { error } = await supabase.from('activity_logs').insert(entry);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('Alert acknowledged');
      return queryClient.invalidateQueries({ queryKey: ['automated-alerts'] });
    },
    onError: () =>
      toast.error('The alert is still open', {
        description: 'The acknowledgement was not saved. Try again.',
      }),
  });

  return { activeAlerts, isLoading, acknowledgeAlert, isAcknowledging };
}
