import { useEffect, useId } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { subDays } from 'date-fns';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { Discharge, PatientMedicine } from '../types';
import { isSetupMissing } from './state';

// Every column is named, so that a database without the discharge update answers with an error. With
// `*` it would answer "no discharges", which is not true: it cannot hold any.
const COLUMNS =
  'id, patient_id, initiated_by, status, current_step, doctor_signed, pharmacy_cleared, billing_cleared, ' +
  'rejection_reason, clinical_notes, metadata, created_at, updated_at, ' +
  'patient:patients(id, first_name, last_name, mrn, date_of_birth, gender, allergies, current_medications, insurance_provider, insurance_policy_number)';

const FINISHED_DAYS = 7;
export const MEDICINE_DAYS = 90;

/** Discharges in progress, longest waiting first, and those finished in the last week. */
export function useDischarges() {
  const { hospital } = useAuth();
  const queryClient = useQueryClient();
  const channelId = useId();
  const hospitalId = hospital?.id;

  const query = useQuery({
    queryKey: ['discharges', hospitalId],
    queryFn: async () => {
      const [open, finished] = await Promise.all([
        supabase
          .from('discharge_workflows')
          .select(COLUMNS)
          .eq('hospital_id', hospitalId!)
          .in('status', ['in_progress', 'staging'])
          .order('created_at', { ascending: true }),
        supabase
          .from('discharge_workflows')
          .select(COLUMNS)
          .eq('hospital_id', hospitalId!)
          .in('status', ['completed', 'completed_ama', 'cancelled'])
          .gte('updated_at', subDays(new Date(), FINISHED_DAYS).toISOString())
          .order('updated_at', { ascending: false })
          .limit(50),
      ]);
      if (open.error) throw open.error;
      if (finished.error) throw finished.error;
      return {
        open: open.data as unknown as Discharge[],
        finished: finished.data as unknown as Discharge[],
      };
    },
    enabled: !!hospitalId,
    // Asking again cannot help when a column is missing.
    retry: (count, error) => !isSetupMissing(error) && count < 2,
    // In case the live connection is down: someone may be waiting to go home.
    refetchInterval: (current) => (isSetupMissing(current.state.error) ? false : 60_000),
  });

  useEffect(() => {
    if (!hospitalId) return;
    // The name is unique per use: two uses of one name share a channel, and the second fails.
    const channel = supabase
      .channel(`discharges:${hospitalId}:${channelId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'discharge_workflows',
          filter: `hospital_id=eq.${hospitalId}`,
        },
        () => void queryClient.invalidateQueries({ queryKey: ['discharges', hospitalId] })
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [hospitalId, channelId, queryClient]);

  return {
    open: query.data?.open,
    finished: query.data?.finished,
    isLoading: query.isLoading,
    isError: query.isError,
    isSetupMissing: isSetupMissing(query.error),
    refetch: query.refetch,
  };
}

interface PrescriptionRow {
  id: string;
  status: string;
  created_at: string;
  items: {
    id: string;
    medication_name: string;
    dosage: string;
    frequency: string;
    duration: string;
    instructions: string | null;
    is_dispensed: boolean | null;
  }[];
}

/** What this patient has been prescribed here in the last 90 days, newest first. Cancelled ones are left out. */
export function usePatientMedicines(patientId: string | undefined) {
  const { hospital } = useAuth();
  return useQuery({
    queryKey: ['discharge-medicines', hospital?.id, patientId],
    queryFn: async (): Promise<PatientMedicine[]> => {
      const { data, error } = await supabase
        .from('prescriptions')
        .select(
          'id, status, created_at, items:prescription_items(id, medication_name, dosage, frequency, duration, instructions, is_dispensed)'
        )
        .eq('hospital_id', hospital!.id)
        .eq('patient_id', patientId!)
        .neq('status', 'cancelled')
        .gte('created_at', subDays(new Date(), MEDICINE_DAYS).toISOString())
        .order('created_at', { ascending: false });
      if (error) throw error;

      return (data as unknown as PrescriptionRow[]).flatMap((prescription) =>
        prescription.items.map((item) => ({
          itemId: item.id,
          prescriptionId: prescription.id,
          name: item.medication_name,
          dosage: item.dosage,
          frequency: item.frequency,
          duration: item.duration,
          instructions: item.instructions,
          isDispensed: item.is_dispensed === true || prescription.status === 'dispensed',
          prescribedAt: prescription.created_at,
        }))
      );
    },
    enabled: !!hospital?.id && !!patientId,
    staleTime: 0,
  });
}

/** What the doctor should know before signing: the last visit, and results that are not back yet. */
export function useOpenForDischarge(patientId: string | undefined) {
  const { hospital } = useAuth();
  return useQuery({
    queryKey: ['discharge-open-work', hospital?.id, patientId],
    queryFn: async () => {
      const [visit, tests] = await Promise.all([
        supabase
          .from('consultations')
          .select('id, final_diagnosis, provisional_diagnosis, created_at')
          .eq('hospital_id', hospital!.id)
          .eq('patient_id', patientId!)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('lab_orders')
          .select('id, test_name')
          .eq('hospital_id', hospital!.id)
          .eq('patient_id', patientId!)
          .in('status', ['pending', 'sample_collected', 'in_progress'])
          .order('created_at', { ascending: false }),
      ]);
      if (visit.error) throw visit.error;
      if (tests.error) throw tests.error;
      const lastVisit = visit.data as {
        id: string;
        final_diagnosis: string[] | null;
        provisional_diagnosis: string[] | null;
        created_at: string;
      } | null;
      const diagnosis = lastVisit?.final_diagnosis?.length
        ? lastVisit.final_diagnosis
        : (lastVisit?.provisional_diagnosis ?? []);
      return {
        consultationId: lastVisit?.id,
        visitedAt: lastVisit?.created_at,
        diagnosis: diagnosis.filter(Boolean).join(', '),
        pendingTests: tests.data as { id: string; test_name: string }[],
      };
    },
    enabled: !!hospital?.id && !!patientId,
    staleTime: 0,
  });
}
