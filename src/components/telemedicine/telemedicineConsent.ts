import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { sanitizeForLog } from '@/utils/sanitize';

const queryKey = (patientId: string | undefined, hospitalId: string | undefined) =>
  ['telemedicine-consent', hospitalId, patientId] as const;

/** The day the patient agreed to video consultations here, or null when that is not on record. */
export function useTelemedicineConsent(patientId: string | undefined) {
  const { hospital } = useAuth();
  return useQuery({
    queryKey: queryKey(patientId, hospital?.id),
    enabled: !!patientId && !!hospital?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('patient_consents')
        .select('telemedicine_consent, consent_date')
        .eq('patient_id', patientId!)
        .eq('hospital_id', hospital!.id)
        .order('consent_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data?.telemedicine_consent ? data.consent_date : null;
    },
  });
}

/** Adds a record that the patient agreed. Earlier records stay as they are. */
export function useRecordTelemedicineConsent(patientId: string, appointmentId: string) {
  const queryClient = useQueryClient();
  const { user, hospital } = useAuth();
  return useMutation({
    mutationFn: async () => {
      if (!user?.id || !hospital?.id) throw new Error('signed out');
      const { data, error } = await supabase
        .from('patient_consents')
        .insert({
          patient_id: patientId,
          hospital_id: hospital.id,
          telemedicine_consent: true,
          consent_date: new Date().toISOString(),
        })
        .select('id')
        .single();
      if (error) throw error;

      // The consent table has no column for who asked; the activity log keeps that.
      const { error: logError } = await supabase.from('activity_logs').insert({
        user_id: user.id,
        hospital_id: hospital.id,
        action_type: 'telemedicine_consent_obtained',
        entity_type: 'patient_consent',
        entity_id: data.id,
        severity: 'info',
        details: { patient_id: patientId, appointment_id: appointmentId },
      });
      if (logError) console.error('Consent not logged:', sanitizeForLog(logError.message));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey(patientId, hospital?.id) }),
  });
}
