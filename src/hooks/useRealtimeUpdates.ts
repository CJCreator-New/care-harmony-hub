import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { devLog } from '@/utils/sanitize';

export function useRealtimeUpdates() {
  const { hospital } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!hospital?.id) return;

    devLog('Initializing real-time subscriptions for hospital:', hospital.id);

    // 1. Patient Queue Channel
    const queueChannel = supabase
      .channel('public:patient_queue')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'patient_queue',
          filter: `hospital_id=eq.${hospital.id}`,
        },
        (payload) => {
          devLog('Queue change detected:', payload.eventType);
          queryClient.invalidateQueries({ queryKey: ['queue'] });
          queryClient.invalidateQueries({ queryKey: ['patient-stats'] });

          if (payload.eventType === 'INSERT') {
            toast.info('New patient added to queue');
          }
        }
      )
      .subscribe();

    // 2. Lab Orders Channel
    const labChannel = supabase
      .channel('public:lab_orders')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'lab_orders',
          filter: `hospital_id=eq.${hospital.id}`,
        },
        (payload) => {
          devLog('Lab order change detected:', payload.eventType);
          queryClient.invalidateQueries({ queryKey: ['lab-orders'] });
        }
      )
      .subscribe();

    // 3. Prescriptions Channel
    const prescriptionChannel = supabase
      .channel('public:prescriptions')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'prescriptions',
          filter: `hospital_id=eq.${hospital.id}`,
        },
        (payload) => {
          devLog('Prescription change detected:', payload.eventType);
          queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
          queryClient.invalidateQueries({ queryKey: ['prescription-queue'] });
        }
      )
      .subscribe();

    return () => {
      devLog('Cleaning up real-time subscriptions');
      supabase.removeChannel(queueChannel);
      supabase.removeChannel(labChannel);
      supabase.removeChannel(prescriptionChannel);
    };
  }, [hospital?.id, queryClient]);
}
