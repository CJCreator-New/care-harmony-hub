import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { parseISO } from 'date-fns';
import { toast } from 'sonner';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import { hasAnyAllowedRole } from '@/lib/permissions';
import type { UserRole } from '@/types/auth';
import { EDITS_SLOTS } from './appointmentEffects';
import { cutIntoSlots, overlaps } from './freeTimes';

/** The database lets only the doctor and an administrator change weekly hours. */
export const EDITS_HOURS: UserRole[] = ['admin', 'doctor'];
/** A doctor can lay out an empty day, but the database does not let them take slots away. */
export const REPLACES_SLOTS: UserRole[] = ['admin', 'receptionist'];

export interface DoctorAvailability {
  id: string;
  doctor_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_duration_minutes: number | null;
  is_telemedicine: boolean | null;
  doctor: { id: string; first_name: string; last_name: string } | null;
}

export interface TimeSlot {
  id: string;
  doctor_id: string;
  slot_date: string;
  start_time: string;
  end_time: string;
  is_booked: boolean | null;
  is_telemedicine: boolean | null;
  appointment_id: string | null;
}

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function getDayName(dayIndex: number): string {
  return DAYS_OF_WEEK[dayIndex] || '';
}

const END = '23:59';
const add = (time: string, minutes: number) => {
  const [hours, mins] = time.split(':').map(Number);
  const total = hours * 60 + mins + minutes;
  return total >= 24 * 60
    ? END
    : `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** Weekly hours, of one doctor or of everyone. */
export function useDoctorAvailability(doctorId?: string) {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['doctor-availability', hospital?.id, doctorId],
    queryFn: async (): Promise<DoctorAvailability[]> => {
      let query = supabase
        .from('doctor_availability')
        .select(
          `id, doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, is_telemedicine,
          doctor:profiles!doctor_id(id, first_name, last_name)`
        )
        .eq('hospital_id', hospital!.id)
        .eq('is_active', true);
      if (doctorId) query = query.eq('doctor_id', doctorId);

      const { data, error } = await query.order('day_of_week').order('start_time');
      if (error) throw error;
      return (data ?? []).map((row) => ({
        ...row,
        doctor: Array.isArray(row.doctor) ? (row.doctor[0] ?? null) : row.doctor,
      })) as DoctorAvailability[];
    },
    enabled: !!hospital?.id,
  });
}

export function useCreateAvailability() {
  const queryClient = useQueryClient();
  const { hospital, roles } = useAuth();

  return useMutation({
    mutationFn: async (
      hours: Pick<
        TablesInsert<'doctor_availability'>,
        | 'doctor_id'
        | 'day_of_week'
        | 'start_time'
        | 'end_time'
        | 'slot_duration_minutes'
        | 'is_telemedicine'
      >
    ) => {
      if (!hospital?.id) throw new Error('Your account is not linked to a hospital.');
      if (!hasAnyAllowedRole(roles, EDITS_HOURS)) {
        throw new Error('Only the doctor or an administrator can change weekly hours.');
      }
      if (hours.end_time <= hours.start_time) {
        throw new Error('The end time must be after the start time.');
      }
      const { error } = await supabase
        .from('doctor_availability')
        .insert({ ...hours, hospital_id: hospital.id });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['doctor-availability'] });
      void queryClient.invalidateQueries({ queryKey: ['appointments', 'free-times'] });
      toast.success('Weekly hours saved');
    },
    onError: (error) => toast.error(`Weekly hours not saved. ${error.message}`),
  });
}

export function useDeleteAvailability() {
  const queryClient = useQueryClient();
  const { roles } = useAuth();

  return useMutation({
    mutationFn: async (id: string) => {
      if (!hasAnyAllowedRole(roles, EDITS_HOURS)) {
        throw new Error('Only the doctor or an administrator can change weekly hours.');
      }
      const { data, error } = await supabase
        .from('doctor_availability')
        .update({ is_active: false })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('These hours belong to another doctor.');
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['doctor-availability'] });
      void queryClient.invalidateQueries({ queryKey: ['appointments', 'free-times'] });
      toast.success('Weekly hours removed');
    },
    onError: (error) => toast.error(`Weekly hours not removed. ${error.message}`),
  });
}

/** The slots of one doctor on one day, if that day was opened slot by slot. */
export function useTimeSlots(date: string, doctorId?: string) {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['time-slots', hospital?.id, date, doctorId],
    queryFn: async (): Promise<TimeSlot[]> => {
      const { data, error } = await supabase
        .from('time_slots')
        .select('*')
        .eq('hospital_id', hospital!.id)
        .eq('doctor_id', doctorId!)
        .eq('slot_date', date)
        .order('start_time');
      if (error) throw error;
      return data;
    },
    enabled: !!hospital?.id && !!doctorId && !!date,
  });
}

/** Lays out one day from the weekly hours, so that single slots can be closed. */
export function useGenerateTimeSlots() {
  const queryClient = useQueryClient();
  const { hospital, roles } = useAuth();

  return useMutation({
    mutationFn: async ({ doctorId, date }: { doctorId: string; date: string }) => {
      if (!hospital?.id) throw new Error('Your account is not linked to a hospital.');
      if (!hasAnyAllowedRole(roles, EDITS_SLOTS)) throw new Error('Your role cannot change slots.');

      const { data: hours, error: hoursError } = await supabase
        .from('doctor_availability')
        .select('start_time, end_time, slot_duration_minutes, is_telemedicine')
        .eq('hospital_id', hospital.id)
        .eq('doctor_id', doctorId)
        // parseISO reads the day in local time. `new Date(date)` would be the day before, west of UTC.
        .eq('day_of_week', parseISO(date).getDay())
        .eq('is_active', true);
      if (hoursError) throw hoursError;
      if (!hours?.length) throw new Error('This doctor has no weekly hours on this day.');

      // Booked and closed slots stay as they are.
      const { error: deleteError } = await supabase
        .from('time_slots')
        .delete()
        .eq('hospital_id', hospital.id)
        .eq('doctor_id', doctorId)
        .eq('slot_date', date)
        .not('is_booked', 'is', true);
      if (deleteError) throw deleteError;
      const { data: kept, error: keptError } = await supabase
        .from('time_slots')
        .select('start_time, end_time, is_booked')
        .eq('hospital_id', hospital.id)
        .eq('doctor_id', doctorId)
        .eq('slot_date', date);
      if (keptError) throw keptError;
      // A delete that the database refuses takes nothing away and gives no error.
      if (kept?.some((slot) => !slot.is_booked)) {
        throw new Error('Only the front desk or an administrator can lay this day out again.');
      }
      const lengthOf = (slot: { start_time: string; end_time: string }) =>
        (parseISO(`${date}T${slot.end_time}`).getTime() -
          parseISO(`${date}T${slot.start_time}`).getTime()) /
        60_000;

      const slots: TablesInsert<'time_slots'>[] = hours.flatMap((block) =>
        cutIntoSlots(block)
          .filter(
            ({ start, minutes }) =>
              !kept?.some((slot) =>
                overlaps(start, minutes, {
                  scheduled_time: slot.start_time,
                  duration_minutes: lengthOf(slot),
                })
              )
          )
          .map(({ start, minutes }) => ({
            hospital_id: hospital.id,
            doctor_id: doctorId,
            slot_date: date,
            start_time: start,
            end_time: add(start, minutes),
            is_telemedicine: block.is_telemedicine ?? false,
          }))
      );
      if (slots.length > 0) {
        const { error } = await supabase.from('time_slots').insert(slots);
        if (error) throw error;
      }
      return slots.length;
    },
    onSuccess: (count) =>
      toast.success(count === 1 ? '1 free slot laid out' : `${count} free slots laid out`),
    onError: (error) => toast.error(`Slots not laid out. ${error.message}`),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['time-slots'] });
      void queryClient.invalidateQueries({ queryKey: ['appointments', 'free-times'] });
    },
  });
}

/** Closes slots nobody has booked (leave, a meeting), or opens them again. */
export function useSetSlotsClosed() {
  const queryClient = useQueryClient();
  const { roles } = useAuth();

  return useMutation({
    mutationFn: async ({ slotIds, closed }: { slotIds: string[]; closed: boolean }) => {
      if (!hasAnyAllowedRole(roles, EDITS_SLOTS)) throw new Error('Your role cannot change slots.');
      const { data, error } = await supabase
        .from('time_slots')
        .update({ is_booked: closed })
        .in('id', slotIds)
        .is('appointment_id', null)
        .select('id');
      if (error) throw error;
      return slotIds.length - (data?.length ?? 0);
    },
    onSuccess: (missed) => {
      if (missed > 0)
        toast.warning(
          `${missed === 1 ? '1 slot' : `${missed} slots`} did not change. Someone may have booked it a moment ago.`
        );
    },
    onError: (error) => toast.error(`The slots did not change. ${error.message}`),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['time-slots'] });
      void queryClient.invalidateQueries({ queryKey: ['appointments', 'free-times'] });
    },
  });
}
