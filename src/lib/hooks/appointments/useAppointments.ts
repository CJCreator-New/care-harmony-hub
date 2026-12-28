import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLog } from '@/hooks/useActivityLog';
import { format, parseISO, subDays } from 'date-fns';
import { toast } from 'sonner';
import { useEffect } from 'react';
import { APPOINTMENT_COLUMNS } from '@/lib/queryColumns';
import { createClinicalSpan, recordClinicalMetric } from '@/utils/telemetry';
import { getCorrelationId } from '@/utils/correlationId';
import { captureException } from '@/lib/monitoring/sentry';
import { queueDayStart } from '@/hooks/useQueue';
import { assertMayChangeSlot, noticeText, releaseSlot, tellPatient } from './appointmentEffects';

export type AppointmentStatus =
  'scheduled' | 'checked_in' | 'in_progress' | 'completed' | 'cancelled' | 'no_show';
export type PriorityLevel = 'low' | 'normal' | 'high' | 'urgent' | 'emergency';

export interface Appointment {
  id: string;
  hospital_id: string;
  patient_id: string;
  doctor_id: string | null;
  scheduled_date: string;
  scheduled_time: string;
  duration_minutes: number;
  appointment_type: string;
  status: AppointmentStatus;
  priority: PriorityLevel;
  reason_for_visit: string | null;
  notes: string | null;
  check_in_time: string | null;
  start_time: string | null;
  end_time: string | null;
  queue_number: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Joined data
  patient?: {
    id: string;
    first_name: string;
    last_name: string;
    mrn: string;
    phone: string | null;
    date_of_birth: string;
    gender: string;
  };
  doctor?: {
    id: string;
    first_name: string;
    last_name: string;
  };
}

const APPOINTMENT_WITH_PEOPLE = `
  ${APPOINTMENT_COLUMNS.list}, reason_for_visit, notes,
  patient:patients(id, first_name, last_name, mrn, phone, date_of_birth, gender),
  doctor:profiles!appointments_doctor_id_fkey(id, first_name, last_name)
`;

/** The server never returns more rows than this at once. */
const PAGE = 1000;

/**
 * The appointments of one day, or from one day to another. Without a day: the last 30 days and
 * everything ahead. Years of old visits would hide the coming ones behind the row limit.
 */
export function useAppointments(day?: string | { from: string; to: string }) {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['appointments', hospital?.id, day],
    queryFn: async () => {
      if (!hospital?.id) return [];

      const all: Appointment[] = [];
      for (;;) {
        let query = supabase
          .from('appointments')
          .select(APPOINTMENT_WITH_PEOPLE)
          .eq('hospital_id', hospital.id)
          .order('scheduled_date', { ascending: true })
          .order('scheduled_time', { ascending: true });
        if (typeof day === 'string') query = query.eq('scheduled_date', day);
        else if (day) query = query.gte('scheduled_date', day.from).lte('scheduled_date', day.to);
        else query = query.gte('scheduled_date', localDay(subDays(new Date(), 30)));

        const { data, error } = await query.range(all.length, all.length + PAGE - 1);
        if (error) throw error;
        all.push(...(data as unknown as Appointment[]));
        if (data.length < PAGE) return all;
      }
    },
    enabled: !!hospital?.id,
    staleTime: 60 * 1000, // 1 minute - appointments updated via realtime
  });
}

/** Today at the hospital. In UTC, "today" is still yesterday until 05:30 in India. */
export const localDay = (date = new Date()) => format(date, 'yyyy-MM-dd');

export function useTodayAppointments() {
  return useAppointments(localDay());
}

/** The day of one appointment, for a link that names only the appointment. */
export function useAppointmentDay(appointmentId: string | null) {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['appointments', 'day-of', hospital?.id, appointmentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('appointments')
        .select('scheduled_date')
        .eq('hospital_id', hospital!.id)
        .eq('id', appointmentId!)
        .maybeSingle();
      if (error) throw error;
      return data?.scheduled_date ?? null;
    },
    enabled: !!hospital?.id && !!appointmentId,
  });
}

export function useLatestScheduledAppointments(limit: number = 10) {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['appointments', 'latest-scheduled', hospital?.id, limit],
    queryFn: async () => {
      if (!hospital?.id) {
        return {
          date: null as string | null,
          appointments: [] as Appointment[],
        };
      }

      const { data: latestRows, error: latestError } = await supabase
        .from('appointments')
        .select('scheduled_date')
        .eq('hospital_id', hospital.id)
        .order('scheduled_date', { ascending: false })
        .limit(1);

      if (latestError) throw latestError;

      const latestDate = latestRows?.[0]?.scheduled_date;
      if (!latestDate) {
        return {
          date: null as string | null,
          appointments: [] as Appointment[],
        };
      }

      const { data, error } = await supabase
        .from('appointments')
        .select(APPOINTMENT_WITH_PEOPLE)
        .eq('hospital_id', hospital.id)
        .eq('scheduled_date', latestDate)
        .order('scheduled_time', { ascending: true })
        .limit(limit);

      if (error) throw error;

      return {
        date: latestDate,
        appointments: data as unknown as Appointment[],
      };
    },
    enabled: !!hospital?.id,
    staleTime: 60 * 1000,
  });
}

/** Changes the status. Cancelling also frees the time and tells the patient. */
export function useUpdateAppointment() {
  const queryClient = useQueryClient();
  const { hospital, user, roles } = useAuth();
  const { logActivity } = useActivityLog();

  return useMutation({
    mutationFn: async ({
      id,
      cancellationReason,
      ...updates
    }: Pick<Appointment, 'id' | 'status'> & { cancellationReason?: string }) => {
      const span = createClinicalSpan('appointment.update', {
        'hospital.id': hospital?.id,
        'appointment.id': id,
        status: updates.status,
      });

      try {
        if (updates.status === 'cancelled') await assertMayChangeSlot(roles, { appointmentId: id });
        const { data, error } = await supabase
          .from('appointments')
          .update({
            ...updates,
            ...(cancellationReason ? { cancellation_reason: cancellationReason } : {}),
          })
          .eq('id', id)
          .select(
            `
            *,
            patient:patients(id, first_name, last_name, mrn, phone, date_of_birth, gender)
          `
          )
          .single();

        // An old visit cannot take its time back when somebody else has it now.
        if (error?.code === '23P01')
          throw new Error('That time is booked for another visit now. Choose another time.');
        if (error) throw error;
        const saved = data as unknown as Appointment;
        if (updates.status !== 'cancelled') return { ...saved, notice: undefined };

        await releaseSlot(id);
        const notice = await tellPatient({
          patientId: saved.patient_id,
          hospitalId: saved.hospital_id,
          senderId: user?.id,
          title: 'Your appointment is cancelled',
          message: `The appointment on ${format(parseISO(saved.scheduled_date), 'EEEE d MMM yyyy')} at ${saved.scheduled_time.slice(0, 5)} is cancelled. Contact the front desk to book another.`,
        });
        return { ...saved, notice };
      } catch (error) {
        span.recordException(error as Error);
        captureException(error as Error, {
          context: 'appointment.update',
          severity: 'warning',
          attributes: {
            entityType: 'appointment',
            entityId: id,
          },
        });
        throw error;
      } finally {
        span.end();
      }
    },
    onSuccess: async (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] });

      recordClinicalMetric('appointment.update.latency', 0, {
        'hospital.id': hospital?.id || 'unknown',
        status: 'success',
      });

      // Log activity. Cancellations carry the user-entered reason (UX-02).
      const isCancellation = data.status === 'cancelled';
      await logActivity({
        actionType: isCancellation ? 'appointment_cancel' : 'appointment_update',
        entityType: 'appointment',
        entityId: data.id,
        details: {
          patient_name: `${data.patient?.first_name ?? ''} ${data.patient?.last_name ?? ''}`.trim(),
          status: data.status,
          updated_fields: Object.keys(data),
          correlation_id: getCorrelationId(hospital?.id),
          ...(isCancellation ? { reason: variables.cancellationReason?.trim() || null } : {}),
        },
      });

      if (!isCancellation) toast.success('Appointment updated');
      else if (data.notice === 'told')
        toast.success('Appointment cancelled. The patient has a message in the portal.');
      else
        toast.warning('Appointment cancelled', {
          description: noticeText(data.notice!),
          duration: 10_000,
        });
    },
    onError: (error: Error) => {
      recordClinicalMetric('appointment.update.latency', 0, {
        'hospital.id': hospital?.id || 'unknown',
        status: 'error',
      });
      toast.error(`The appointment did not change. ${error.message}`);
    },
  });
}

export interface AppointmentCheckIn {
  appointmentId: string;
  /** Raises or lowers the priority the appointment was booked with. */
  priority?: PriorityLevel;
  notes?: string | null;
}

const ACTIVE_QUEUE = ['waiting', 'called', 'in_prep', 'in_service'];

/**
 * Puts a booked patient in the queue, then marks the appointment as checked in.
 * In that order, a failure can never leave a patient "checked in" but in nobody's queue,
 * and pressing the button again finishes the job without a second queue entry.
 */
export function useCheckInAppointment() {
  const queryClient = useQueryClient();
  const { hospital } = useAuth();

  return useMutation({
    mutationFn: async ({ appointmentId, priority, notes }: AppointmentCheckIn) => {
      const span = createClinicalSpan('appointment.checkin', {
        'hospital.id': hospital?.id,
        'appointment.id': appointmentId,
      });

      try {
        if (!hospital?.id) throw new Error('Your account is not linked to a hospital.');

        const { data: appointment, error: appointmentError } = await supabase
          .from('appointments')
          .select('patient_id, priority, doctor_id')
          .eq('id', appointmentId)
          .single();
        if (appointmentError) throw appointmentError;

        const { data: active, error: activeError } = await supabase
          .from('patient_queue')
          .select('*')
          .eq('hospital_id', hospital.id)
          .eq('patient_id', appointment.patient_id)
          .in('status', ACTIVE_QUEUE)
          .gte('created_at', queueDayStart())
          .order('created_at', { ascending: false })
          .limit(1);
        if (activeError) throw activeError;

        let entry = active?.[0];
        if (entry && !entry.appointment_id) {
          // Already waiting as a walk-in: tie the visit to its appointment instead of adding a second one.
          const { data: linked, error } = await supabase
            .from('patient_queue')
            .update({ appointment_id: appointmentId })
            .eq('id', entry.id)
            .select('id')
            .maybeSingle();
          if (error) throw error;
          if (!linked) throw new Error('The patient is waiting already, without this appointment.');
        }

        if (!entry) {
          const { data: queueNumber, error: numberError } = await supabase.rpc(
            'get_next_queue_number',
            { p_hospital_id: hospital.id }
          );
          if (numberError) throw numberError;

          const { data: added, error: queueError } = await supabase
            .from('patient_queue')
            .insert({
              hospital_id: hospital.id,
              patient_id: appointment.patient_id,
              appointment_id: appointmentId,
              queue_number: queueNumber,
              priority: priority ?? appointment.priority ?? 'normal',
              notes: notes ?? null,
              status: 'waiting',
              assigned_to: appointment.doctor_id,
            })
            .select()
            .single();
          if (queueError) throw queueError;
          entry = added;
        }

        const { data: marked, error: updateError } = await supabase
          .from('appointments')
          .update({
            status: 'checked_in' as AppointmentStatus,
            check_in_time: new Date().toISOString(),
            queue_number: entry.queue_number,
          })
          .eq('id', appointmentId)
          .select('id')
          .maybeSingle();
        if (updateError) throw updateError;
        if (!marked) {
          throw new Error(
            'The patient is in the queue, but the appointment still shows as not arrived.'
          );
        }

        return entry;
      } catch (error) {
        span.recordException(error as Error);
        captureException(error as Error, {
          context: 'appointment.checkin',
          severity: 'error',
          attributes: { entityType: 'appointment', entityId: appointmentId },
        });
        throw error;
      } finally {
        span.end();
      }
    },
    onSettled: (_entry, error) => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      queryClient.invalidateQueries({ queryKey: ['scheduled-appointments-today'] });
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      recordClinicalMetric('appointment.checkin.latency', 0, {
        'hospital.id': hospital?.id || 'unknown',
        status: error ? 'error' : 'success',
      });
    },
  });
}

export function useAppointmentsRealtime() {
  const queryClient = useQueryClient();
  const { hospital } = useAuth();

  useEffect(() => {
    if (!hospital?.id) return;

    const channel = supabase
      .channel('appointments-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'appointments',
          filter: `hospital_id=eq.${hospital.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['appointments'] });
        }
      )
      .subscribe();

    return () => {
      channel.unsubscribe();
    };
  }, [hospital?.id, queryClient]);
}
