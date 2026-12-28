import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { endOfDay, startOfDay } from 'date-fns';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { OPEN_REQUEST, useAppointments, localDay } from '@/lib/hooks/appointments';

export interface ReceptionistStats {
  /** Patients whose visit ended today. */
  completedToday: number;
  /** Minutes from check-in to the start of service. Null until someone has been seen. */
  avgWaitTime: number | null;
  /** Money received today, in rupees. */
  totalRevenue: number;
  /** Invoices with something left to pay. */
  pendingInvoices: number;
}

/** Today's figures for the desk. Fails as a whole: a count that did not load is never shown as 0. */
export function useReceptionistStats() {
  const { hospital } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!hospital?.id) return;
    const channel = supabase.channel('receptionist-realtime');
    const refresh = () =>
      void queryClient.invalidateQueries({ queryKey: ['receptionist-stats', hospital.id] });
    for (const table of ['patient_queue', 'payments']) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `hospital_id=eq.${hospital.id}` },
        refresh
      );
    }
    channel.subscribe();
    return () => {
      void channel.unsubscribe();
    };
  }, [hospital?.id, queryClient]);

  return useQuery({
    queryKey: ['receptionist-stats', hospital?.id],
    queryFn: async (): Promise<ReceptionistStats> => {
      const from = startOfDay(new Date()).toISOString();
      const to = endOfDay(new Date()).toISOString();
      const [visits, invoices, payments] = await Promise.all([
        supabase
          .from('patient_queue')
          .select('check_in_time, service_start_time')
          .eq('hospital_id', hospital!.id)
          .eq('status', 'completed')
          .gte('created_at', from)
          .lte('created_at', to),
        supabase
          .from('invoices')
          .select('id', { count: 'exact', head: true })
          .eq('hospital_id', hospital!.id)
          .in('status', ['pending', 'partial']),
        supabase
          .from('payments')
          .select('amount')
          .eq('hospital_id', hospital!.id)
          .gte('payment_date', from)
          .lte('payment_date', to),
      ]);
      const error = visits.error ?? invoices.error ?? payments.error;
      if (error) throw error;

      const waits = (visits.data ?? []).flatMap((visit) =>
        visit.check_in_time && visit.service_start_time
          ? [
              Math.max(
                0,
                new Date(visit.service_start_time).getTime() -
                  new Date(visit.check_in_time).getTime()
              ),
            ]
          : []
      );
      return {
        completedToday: visits.data?.length ?? 0,
        avgWaitTime:
          waits.length > 0
            ? Math.round(waits.reduce((sum, wait) => sum + wait, 0) / waits.length / 60_000)
            : null,
        totalRevenue: (payments.data ?? []).reduce(
          (sum, payment) => sum + Number(payment.amount),
          0
        ),
        pendingInvoices: invoices.count ?? 0,
      };
    },
    enabled: !!hospital?.id,
    // Realtime does the work. This catches what a dropped connection missed.
    refetchInterval: 60_000,
  });
}

/** Portal requests nobody at the desk has answered yet, oldest first. */
export function usePendingAppointmentRequests() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['pending-appointment-requests', hospital?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('appointment_requests')
        .select(
          `
          *,
          patient:patients!appointment_requests_patient_id_fkey(id, first_name, last_name, mrn, phone, date_of_birth, gender),
          doctor:profiles!appointment_requests_doctor_id_fkey(id, first_name, last_name)
        `
        )
        .eq('hospital_id', hospital!.id)
        .in('status', OPEN_REQUEST)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
    enabled: !!hospital?.id,
    refetchInterval: 30_000,
  });
}

/** Booked for today and not here yet, earliest first. */
export function useScheduledAppointments() {
  const query = useAppointments(localDay());
  return { ...query, data: query.data?.filter((visit) => visit.status === 'scheduled') };
}
