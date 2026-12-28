import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';

import { useAuth } from '@/contexts/AuthContext';
import { isVideoVisit } from '@/components/telemedicine/videoVisit';
import { useActivityLog } from '@/hooks/useActivityLog';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import { sanitizeForLog } from '@/utils/sanitize';
import {
  assertMayChangeSlot,
  releaseSlot,
  tellPatient,
  type PatientNotice,
} from './appointmentEffects';
import { daysAround, freeTimes, overlaps } from './freeTimes';
import { localDay, type PriorityLevel } from './useAppointments';

/** The database refused it: somebody saved an overlapping appointment after the check here. */
const JUST_BOOKED = '23P01';
/** Appointments that hold a doctor's time. */
const HOLDS_TIME = ['scheduled', 'checked_in', 'in_progress'] as const;

/** Portal requests nobody at the desk has answered yet. */
export const OPEN_REQUEST = ['pending', 'pending_confirmation', 'needs_review'];

export interface Doctor {
  id: string;
  first_name: string;
  last_name: string;
}

/** Everyone in this hospital with the doctor role. */
export function useDoctors() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['doctors', hospital?.id],
    queryFn: async (): Promise<Doctor[]> => {
      const { data: roles, error: rolesError } = await supabase
        .from('user_roles')
        .select('user_id')
        .eq('hospital_id', hospital!.id)
        .eq('role', 'doctor');
      if (rolesError) throw rolesError;

      const userIds = (roles ?? []).map((role) => role.user_id);
      if (userIds.length === 0) return [];
      const { data, error } = await supabase
        .from('profiles')
        .select('id, first_name, last_name')
        .eq('hospital_id', hospital!.id)
        .in('user_id', userIds)
        .order('first_name');
      if (error) throw error;
      return data;
    },
    enabled: !!hospital?.id,
    staleTime: 5 * 60 * 1000,
  });
}

/** What is free with one doctor on one day. `isOpen` is false when no hours are set for that day. */
export function useFreeTimes(doctorId: string, day: string, movingAppointmentId?: string) {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['appointments', 'free-times', hospital?.id, doctorId, day, movingAppointmentId],
    queryFn: async () => {
      const [slots, hours, booked] = await Promise.all([
        supabase
          .from('time_slots')
          .select('id, start_time, end_time, is_booked')
          .eq('hospital_id', hospital!.id)
          .eq('doctor_id', doctorId)
          .eq('slot_date', day),
        supabase
          .from('doctor_availability')
          .select('start_time, end_time, slot_duration_minutes')
          .eq('hospital_id', hospital!.id)
          .eq('doctor_id', doctorId)
          .eq('day_of_week', parseISO(day).getDay())
          .eq('is_active', true),
        supabase
          .from('appointments')
          .select('id, scheduled_date, scheduled_time, duration_minutes')
          .eq('hospital_id', hospital!.id)
          .eq('doctor_id', doctorId)
          .in('scheduled_date', daysAround(day))
          .in('status', HOLDS_TIME),
      ]);
      const error = slots.error ?? hours.error ?? booked.error;
      if (error) throw error;

      return {
        isOpen: !!slots.data?.length || !!hours.data?.length,
        times: freeTimes({
          slots: slots.data ?? [],
          hours: hours.data ?? [],
          booked: (booked.data ?? []).filter((visit) => visit.id !== movingAppointmentId),
          day,
          now: day === localDay() ? format(new Date(), 'HH:mm') : undefined,
        }),
      };
    },
    enabled: !!hospital?.id && !!doctorId && !!day,
    staleTime: 0,
  });
}

const dayAndTime = (day: string, time: string) =>
  `${format(parseISO(day), 'EEEE d MMM yyyy')} at ${time.slice(0, 5)}`;

export interface Booking {
  patientId: string;
  doctor?: Doctor | null;
  /** "2026-12-28" */
  day: string;
  /** "09:30" */
  time: string;
  minutes: number;
  type: string;
  priority: PriorityLevel;
  reason?: string;
  notes?: string;
  slotId?: string;
  /** Moves this appointment instead of booking a new one. */
  appointmentId?: string;
  /** The portal request this answers. */
  requestId?: string;
}

export interface BookingResult {
  appointmentId: string;
  /** Set when the patient was told, or should have been: portal requests and moved appointments. */
  notice?: PatientNotice;
  /** The appointment is booked, but the request still shows as open. */
  requestStillOpen?: boolean;
}

/** Two desks answered one request. The first answer stands, and this booking is taken back. */
async function answeredByAnother(bookedNow: string | null, when: string): Promise<never> {
  if (bookedNow) {
    const { data, error } = await supabase
      .from('appointments')
      .update({ status: 'cancelled', cancellation_reason: 'The request was already answered' })
      .eq('id', bookedNow)
      .select('id')
      .maybeSingle();
    if (error || !data)
      throw new Error(
        `Someone answered this request a moment ago, and your booking on ${when} is still there. Cancel it in Appointments.`
      );
    await releaseSlot(bookedNow);
  }
  throw new Error('Someone answered this request a moment ago. Your booking was not kept.');
}

/** Books, moves, or answers a portal request with an appointment. Throws when nothing was booked. */
export function useBookAppointment() {
  const queryClient = useQueryClient();
  const { hospital, profile, user, roles } = useAuth();
  const { logActivity } = useActivityLog();

  return useMutation({
    mutationFn: async (booking: Booking): Promise<BookingResult> => {
      if (!hospital?.id) throw new Error('Your account is not linked to a hospital.');
      const { patientId, doctor, day, time, minutes, requestId } = booking;

      if (requestId) {
        const { data: request, error } = await supabase
          .from('appointment_requests')
          .select('status')
          .eq('id', requestId)
          .single();
        if (error) throw error;
        if (!OPEN_REQUEST.includes(request.status)) {
          throw new Error('Someone has answered this request already.');
        }
      }

      // Read again: another desk may have booked this time since the list was shown.
      const { data: nearby, error: nearbyError } = await supabase
        .from('appointments')
        .select('id, patient_id, doctor_id, scheduled_date, scheduled_time, duration_minutes')
        .eq('hospital_id', hospital.id)
        .in('scheduled_date', daysAround(day))
        .in('status', HOLDS_TIME)
        .or(`patient_id.eq.${patientId}${doctor ? `,doctor_id.eq.${doctor.id}` : ''}`);
      if (nearbyError) throw nearbyError;
      const clashes = (nearby ?? []).filter(
        (visit) => visit.id !== booking.appointmentId && overlaps(time, minutes, visit, day)
      );
      const own = clashes.find((visit) => visit.patient_id === patientId);
      // Booked on an earlier try that could not close the request: link it, do not book it twice.
      const alreadyBooked =
        requestId && own?.scheduled_date === day && own.scheduled_time.slice(0, 5) === time
          ? own.id
          : undefined;
      if (!alreadyBooked) {
        if (own) {
          throw new Error(
            own.scheduled_date === day
              ? `This patient already has an appointment at ${own.scheduled_time.slice(0, 5)} that day.`
              : `This patient already has an appointment on ${dayAndTime(own.scheduled_date, own.scheduled_time)}.`
          );
        }
        if (clashes.length > 0) {
          throw new Error(
            `Dr ${doctor?.last_name || doctor?.first_name} is booked at ${time}. Choose another time.`
          );
        }
      }

      let appointmentId = alreadyBooked ?? booking.appointmentId;
      if (!alreadyBooked) {
        await assertMayChangeSlot(roles, booking);
        if (booking.slotId) {
          const { data: slot, error } = await supabase
            .from('time_slots')
            .update({ is_booked: true })
            .eq('id', booking.slotId)
            // Not `false`: the column can be empty, and such a slot is offered as free.
            .not('is_booked', 'is', true)
            .select('id')
            .maybeSingle();
          if (error) throw error;
          if (!slot) throw new Error(`Someone just booked ${time}. Choose another time.`);
        }

        const visit = {
          doctor_id: doctor?.id ?? null,
          scheduled_date: day,
          scheduled_time: time,
          duration_minutes: minutes,
        };
        const row: TablesInsert<'appointments'> = {
          ...visit,
          hospital_id: hospital.id,
          patient_id: patientId,
          appointment_type: booking.type,
          priority: booking.priority,
          reason_for_visit: booking.reason || null,
          notes: booking.notes || null,
          status: 'scheduled',
          created_by: profile?.id,
        };
        const { data: saved, error } = await (
          booking.appointmentId
            ? supabase.from('appointments').update(visit).eq('id', booking.appointmentId)
            : supabase.from('appointments').insert(row)
        )
          .select('id')
          .single();
        if (error) {
          if (booking.slotId) {
            await supabase.from('time_slots').update({ is_booked: false }).eq('id', booking.slotId);
          }
          if (error.code === JUST_BOOKED)
            throw new Error(`Someone just booked ${time}. Choose another time.`);
          throw error;
        }
        appointmentId = saved.id;

        if (booking.appointmentId) await releaseSlot(saved.id);
        if (booking.slotId) {
          const { error: linkError } = await supabase
            .from('time_slots')
            .update({ appointment_id: saved.id })
            .eq('id', booking.slotId);
          if (linkError) console.error('Slot not linked:', sanitizeForLog(linkError.message));
        }
      }

      let requestStillOpen = false;
      if (requestId) {
        const { data: closed, error } = await supabase
          .from('appointment_requests')
          .update({
            status: 'approved',
            created_appointment_id: appointmentId,
            reviewed_by: profile?.id ?? null,
            reviewed_at: new Date().toISOString(),
          })
          .eq('id', requestId)
          // Only one desk can answer it: the second one changes nothing here.
          .in('status', OPEN_REQUEST)
          .select('id')
          .maybeSingle();
        requestStillOpen = !closed;
        if (!closed) {
          const { data: request } = await supabase
            .from('appointment_requests')
            .select('status, created_appointment_id')
            .eq('id', requestId)
            .maybeSingle();
          if (request && !OPEN_REQUEST.includes(request.status)) {
            // The answer to our own update may have been lost on the way back.
            if (request.created_appointment_id !== appointmentId)
              return answeredByAnother(
                alreadyBooked || booking.appointmentId ? null : appointmentId!,
                dayAndTime(day, time)
              );
            requestStillOpen = false;
          }
        }
        if (error) console.error('Request not closed:', sanitizeForLog(error.message));
      }

      const doctorName = doctor
        ? ` with Dr ${`${doctor.first_name} ${doctor.last_name}`.trim()}`
        : '';
      const notice =
        requestId || booking.appointmentId
          ? await tellPatient({
              patientId,
              hospitalId: hospital.id,
              senderId: user?.id,
              title: requestId ? 'Your appointment is booked' : 'Your appointment has moved',
              message: `${dayAndTime(day, time)}${doctorName}. ${
                isVideoVisit(booking.type)
                  ? 'This is a video visit. A few minutes before, open My appointments and keep it open: the doctor calls you there.'
                  : 'Bring a photo ID and your insurance card if you have one.'
              }`,
            })
          : undefined;

      return { appointmentId: appointmentId!, notice, requestStillOpen };
    },
    onSuccess: ({ appointmentId }, booking) => {
      void logActivity({
        actionType: booking.appointmentId ? 'appointment_update' : 'appointment_create',
        entityType: 'appointment',
        entityId: appointmentId,
        details: {
          scheduled_date: booking.day,
          scheduled_time: booking.time,
          appointment_type: booking.type,
        },
      });
    },
    onSettled: () => {
      for (const key of [
        'appointments',
        'scheduled-appointments-today',
        'appointment-requests',
        'pending-appointment-requests',
        'time-slots',
      ]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

/** Turns a portal request down, or asks for another time. The patient reads the message. */
export function useAnswerAppointmentRequest() {
  const queryClient = useQueryClient();
  const { hospital, profile, user } = useAuth();
  const { logActivity } = useActivityLog();

  return useMutation({
    mutationFn: async ({
      requestId,
      patientId,
      answer,
      message,
    }: {
      requestId: string;
      patientId: string;
      answer: 'rejected' | 'reschedule_requested';
      message: string;
    }): Promise<PatientNotice> => {
      if (!hospital?.id) throw new Error('Your account is not linked to a hospital.');
      const { data, error } = await supabase
        .from('appointment_requests')
        .update({
          status: answer,
          reviewed_by: profile?.id ?? null,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', requestId)
        .in('status', OPEN_REQUEST)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Someone has answered this request already.');

      return tellPatient({
        patientId,
        hospitalId: hospital.id,
        senderId: user?.id,
        title:
          answer === 'rejected'
            ? 'Your appointment request was not accepted'
            : 'Please choose another time for your appointment',
        message,
      });
    },
    onSuccess: (_notice, { requestId, answer, message }) => {
      void logActivity({
        actionType: 'appointment_update',
        entityType: 'appointment_request',
        entityId: requestId,
        details: { status: answer, reason: message },
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['appointment-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['pending-appointment-requests'] });
    },
  });
}
