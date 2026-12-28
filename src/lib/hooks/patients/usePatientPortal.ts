import { useQuery } from '@tanstack/react-query';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type { Tables } from '@/integrations/supabase/types';
import { decryptRecordFields } from '@/utils/dataProtection';
import { NO_PATIENT_RECORD, SIGN_IN_ENDED, hasNoAccess } from './portalAccess';

/** PostgREST's answers to a token that has run out or is not accepted. */
const TOKEN_ERRORS = ['PGRST301', 'PGRST302', 'PGRST303'];

function readable({ data, error }: { data: any; error: { code?: string } | null }) {
  if (error) throw TOKEN_ERRORS.includes(error.code ?? '') ? new Error(SIGN_IN_ENDED) : error;
  return data;
}

const retry = (failures: number, error: Error) => failures < 1 && !hasNoAccess(error.message);

type Person = Pick<Tables<'profiles'>, 'id' | 'first_name' | 'last_name'>;
export type PatientVisit = Omit<Tables<'appointments'>, 'status'> & {
  status: string;
  doctor: Person | null;
};
export type PatientPrescription = Tables<'prescriptions'> & {
  prescriber: Person | null;
  items: Tables<'prescription_items'>[];
};
export type PatientLabOrder = Tables<'lab_orders'> & { ordered_by_profile: Person | null };

async function fetchOwnRecord(): Promise<Tables<'patients'>> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();
  // The sign-in could not be renewed because the network is down: that is not an ended sign-in.
  if (isAuthRetryableFetchError(error)) throw error;
  if (!session?.user) throw new Error(SIGN_IN_ENDED);

  const record = readable(
    await supabase.from('patients').select('*').eq('user_id', session.user.id).maybeSingle()
  );
  if (!record) throw new Error(NO_PATIENT_RECORD);
  return record;
}

/** The record of the patient who is signed in. Every other hook here starts from it. */
function useOwnRecord() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['patient-portal', user?.id, 'record'],
    queryFn: fetchOwnRecord,
    retry,
  });
}

/** One list from the patient's own record. It is loading until the record itself is known. */
function useOwnRows<Row>(name: string, fetchRows: (patientId: string) => Promise<Row[]>) {
  const { user } = useAuth();
  const record = useOwnRecord();
  const patientId = record.data?.id;
  const rows = useQuery({
    queryKey: ['patient-portal', user?.id, name],
    queryFn: () => fetchRows(patientId!),
    enabled: !!patientId,
    // The hospital changes these while the patient waits. What is cached shows, then updates.
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry,
  });
  const error = record.error ?? rows.error;
  return {
    rows: rows.data ?? [],
    loading: record.isPending || (!record.isError && rows.isPending),
    error: error ? error.message || `Failed to fetch ${name}` : null,
    refetch: () => (record.isError ? record.refetch() : rows.refetch()),
  };
}

export const usePatientProfile = () => {
  const { data, isPending, error, refetch } = useOwnRecord();
  return {
    profile: data ?? null,
    loading: isPending,
    error: error ? error.message || 'Failed to fetch profile' : null,
    refetch,
  };
};

export const usePatientAppointments = () => {
  const { rows, ...state } = useOwnRows<PatientVisit>('appointments', async (patientId) => {
    const visits: (Omit<PatientVisit, 'status'> & { status: string | null })[] =
      readable(
        await supabase
          .from('appointments')
          .select('*, doctor:profiles!appointments_doctor_id_fkey(id, first_name, last_name)')
          .eq('patient_id', patientId)
          .order('scheduled_date', { ascending: false })
          .order('scheduled_time', { ascending: false })
      ) ?? [];
    // The column can be empty; its default is a booked visit.
    return visits.map((visit) => ({ ...visit, status: visit.status ?? 'scheduled' }));
  });
  return { appointments: rows, ...state };
};

export const usePatientPrescriptions = () => {
  const { rows, ...state } = useOwnRows<PatientPrescription>('prescriptions', async (patientId) => {
    const prescriptions: PatientPrescription[] =
      readable(
        await supabase
          .from('prescriptions')
          .select(
            '*, prescriber:profiles!prescriptions_prescribed_by_fkey(id, first_name, last_name), items:prescription_items(*)'
          )
          .eq('patient_id', patientId)
          .order('created_at', { ascending: false })
      ) ?? [];
    // Notes can be stored encrypted; a patient must never be shown the storage token.
    return Promise.all(
      prescriptions.map((prescription) =>
        decryptRecordFields(prescription, {
          resourceType: 'prescriptions',
          resourceId: prescription.id,
        })
      )
    );
  });
  return { prescriptions: rows, ...state };
};

export const usePatientVitals = () => {
  const { rows, ...state } = useOwnRows<Tables<'vital_signs'>>(
    'vitals',
    async (patientId) =>
      readable(
        await supabase
          .from('vital_signs')
          .select('*')
          .eq('patient_id', patientId)
          .order('recorded_at', { ascending: false })
      ) ?? []
  );
  return { vitals: rows, ...state };
};

export const usePatientLabResults = () => {
  const { rows, ...state } = useOwnRows<PatientLabOrder>(
    'lab results',
    async (patientId) =>
      readable(
        await supabase
          .from('lab_orders')
          .select(
            '*, ordered_by_profile:profiles!lab_orders_ordered_by_fkey(id, first_name, last_name)'
          )
          .eq('patient_id', patientId)
          .order('ordered_at', { ascending: false })
      ) ?? []
  );
  return { labResults: rows, ...state };
};
