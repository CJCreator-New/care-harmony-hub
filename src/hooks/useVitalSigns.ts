import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface VitalSigns {
  id: string;
  patient_id: string;
  consultation_id: string | null;
  recorded_by: string | null;
  recorded_at: string;
  blood_pressure_systolic: number | null;
  blood_pressure_diastolic: number | null;
  heart_rate: number | null;
  temperature: number | null;
  respiratory_rate: number | null;
  oxygen_saturation: number | null;
  weight: number | null;
  height: number | null;
  bmi: number | null;
  pain_level: number | null;
  notes: string | null;
  recorder?: {
    first_name: string;
    last_name: string;
  };
}

export function usePatientVitalSigns(patientId: string) {
  return useQuery({
    queryKey: ['vital-signs', patientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('vital_signs')
        .select(
          `
          *,
          recorder:recorded_by(first_name, last_name)
        `
        )
        .eq('patient_id', patientId)
        .order('recorded_at', { ascending: false });

      if (error) throw error;
      return data as VitalSigns[];
    },
    enabled: !!patientId,
  });
}

export function useLatestVitals(patientId: string) {
  return useQuery({
    queryKey: ['vital-signs', 'latest', patientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('vital_signs')
        .select(
          `
          *,
          recorder:recorded_by(first_name, last_name)
        `
        )
        .eq('patient_id', patientId)
        .order('recorded_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      return data as VitalSigns | null;
    },
    enabled: !!patientId,
  });
}
