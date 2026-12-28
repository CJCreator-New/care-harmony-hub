import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

/** The patient record of the person who is signed in. */
async function ownPatient(userId: string | undefined) {
  if (!userId) throw new Error('User not authenticated');
  const { data, error } = await supabase
    .from('patients')
    .select('id, hospital_id')
    .eq('user_id', userId)
    .single();
  if (error) throw new Error(`Failed to get patient ID: ${error.message}`);
  return data;
}

/** What the signed-in patient asked for. */
export function usePatientRefillRequests() {
  const { profile } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['refill-requests', profile?.user_id],
    queryFn: async () => {
      const patient = await ownPatient(profile?.user_id);
      const { data, error } = await supabase
        .from('prescription_refill_requests')
        .select('id, prescription_id, status, requested_at')
        .eq('patient_id', patient.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.user_id,
  });
  return { refillRequests: data, isLoading, error, refetch };
}

export function useCreateRefillRequest() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      prescription_id,
      reason,
    }: {
      prescription_id: string;
      reason?: string;
    }) => {
      const patient = await ownPatient(profile?.user_id);
      const { data, error } = await supabase
        .from('prescription_refill_requests')
        .insert({
          prescription_id,
          patient_id: patient.id,
          hospital_id: patient.hospital_id,
          reason: reason?.trim() || null,
          status: 'pending',
          requested_at: new Date().toISOString(),
        })
        .select('id')
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['refill-requests'] });
      toast.success('Refill requested', {
        description: 'The pharmacy sees it now. Call the hospital if you are running out.',
      });
    },
    onError: () => toast.error('The request was not sent. Try again.'),
  });
}

export interface HospitalRefillRequest {
  id: string;
  status: string;
  reason: string | null;
  requested_at: string;
  prescription: {
    id: string;
    prescription_items: {
      medication_name: string;
      dosage: string;
      frequency: string;
      quantity: number | null;
    }[];
  } | null;
  patient: { id: string; first_name: string; last_name: string; mrn: string } | null;
}

/** Refill requests of the whole hospital, for the pharmacy. */
export function useHospitalRefillRequests(status?: 'pending') {
  const { profile } = useAuth();

  return useQuery({
    queryKey: ['hospital-refill-requests', profile?.hospital_id, status],
    queryFn: async () => {
      let query = supabase
        .from('prescription_refill_requests')
        .select(
          `id, status, reason, requested_at,
          prescription:prescriptions!prescription_refill_requests_prescription_id_fkey(
            id, prescription_items(medication_name, dosage, frequency, quantity)
          ),
          patient:patients!prescription_refill_requests_patient_id_fkey(
            id, first_name, last_name, mrn
          )`
        )
        .eq('hospital_id', profile!.hospital_id!)
        .order('created_at', { ascending: false });
      if (status) query = query.eq('status', status);

      const { data, error } = await query;
      if (error) throw error;
      return data as unknown as HospitalRefillRequest[];
    },
    enabled: !!profile?.hospital_id,
  });
}

/** A request is answered once, and only an approved one can be fulfilled. */
const BEFORE = { approved: 'pending', denied: 'pending', fulfilled: 'approved' } as const;
export type RefillAnswer = keyof typeof BEFORE;

const SAVED: Record<RefillAnswer, { title: string; description: string }> = {
  approved: {
    title: 'Refill approved',
    description:
      'Ask the doctor for a new prescription and dispense that. The app does not tell the patient.',
  },
  denied: { title: 'Refill denied', description: 'The app does not tell the patient. Call them.' },
  fulfilled: {
    title: 'Marked as fulfilled',
    description: 'Only this request changed. The stock goes down when you dispense.',
  },
};

export function useUpdateRefillRequest() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: RefillAnswer }) => {
      const now = new Date().toISOString();
      const { data, error } = await supabase
        .from('prescription_refill_requests')
        .update({ status, reviewed_by: profile?.id, reviewed_at: now, updated_at: now })
        .eq('id', id)
        .eq('status', BEFORE[status])
        .select('id');
      if (error) throw new Error('The answer was not saved. Try again.');
      if (data.length === 0)
        throw new Error('Nothing was changed. A colleague may have answered this request.');

      // The answer is saved: a log entry that fails must not say otherwise.
      if (profile?.hospital_id) {
        await supabase.from('activity_logs').insert({
          user_id: profile.user_id,
          hospital_id: profile.hospital_id,
          action_type: 'prescription_refill_updated',
          entity_type: 'prescription_refill_request',
          entity_id: id,
          details: { status, reviewed_by: profile.id },
        });
      }
    },
    onSuccess: (_, { status }) =>
      toast.success(SAVED[status].title, {
        description: SAVED[status].description,
        duration: 10_000,
      }),
    onError: (error) => toast.error(error.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['hospital-refill-requests'] }),
  });
}
