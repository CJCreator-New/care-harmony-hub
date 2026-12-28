import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLog } from '@/hooks/useActivityLog';
import { supabase } from '@/integrations/supabase/client';
import type { Json, TablesInsert, TablesUpdate } from '@/integrations/supabase/types';
import { phoneDigits } from '@/lib/format/phone';
import { hasPermission } from '@/lib/permissions';
import { decryptRecordFields } from '@/utils/dataProtection';
import { sanitizePostgrestFilterValue } from '@/utils/sanitize';

export interface Patient {
  id: string;
  hospital_id: string;
  user_id: string | null;
  mrn: string;
  first_name: string;
  /** Empty for a person with one name. */
  last_name: string;
  date_of_birth: string;
  gender: 'male' | 'female' | 'other' | 'prefer_not_to_say';
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relationship: string | null;
  insurance_provider: string | null;
  insurance_policy_number: string | null;
  insurance_group_number: string | null;
  allergies: string[];
  chronic_conditions: string[];
  current_medications: Json;
  blood_type: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** What registration must know. Everything else can be added later. */
export type NewPatient = Pick<Patient, 'first_name' | 'date_of_birth' | 'gender'> &
  Partial<Omit<Patient, 'id' | 'hospital_id' | 'mrn' | 'created_at' | 'updated_at'>>;

const STORAGE_TOKEN = '__ENCRYPTED__';

/**
 * Patient records are saved as entered: phone search and portal sign-up match on them.
 * Some older rows may hold encrypted fields, with the ciphertext in `encryption_metadata`.
 * That column does not exist in every database, so reads use `*` and look for it here.
 */
async function readable(row: Record<string, unknown> & { id: string }): Promise<Patient> {
  const plain = await decryptRecordFields(row, { resourceType: 'patients', resourceId: row.id });
  return Object.fromEntries(
    Object.entries(plain).map(([field, value]) => [
      field,
      typeof value === 'string' && value.startsWith(STORAGE_TOKEN) ? '[Encrypted]' : value,
    ])
  ) as unknown as Patient;
}

/** A number long enough to look up by phone, or null when the text is a name or an MRN. */
const asPhoneSearch = (term: string) => {
  const digits = phoneDigits(term);
  return /^[\d+()\s-]+$/.test(term) && digits.length >= 4 ? digits : null;
};

/** Numbers are saved the way people type them, so spaces may sit between any two digits. */
const phonePattern = (digits: string) => `phone.ilike.%${digits.split('').join('%')}%`;

/** For part of a number. One space or dash is allowed for: "4012" finds "98401 2345" as well. */
const partOfPhone = (digits: string) =>
  Array.from({ length: digits.length }, (_, at) =>
    at === 0 ? digits : `${digits.slice(0, at)}_${digits.slice(at)}`
  ).map((part) => `phone.ilike.%${part}%`);

/** Each filter must match: one for a phone number, or one per word, so any word order works. */
function searchFilters(term: string): string[] {
  const digits = asPhoneSearch(term);
  if (digits) {
    const phones = digits.length < 10 ? partOfPhone(digits) : [phonePattern(digits)];
    return [[`mrn.ilike.%${digits}%`, ...phones].join(',')];
  }
  return sanitizePostgrestFilterValue(term)
    .split(' ')
    .filter(Boolean)
    .slice(0, 4)
    .map((word) => `first_name.ilike.%${word}%,last_name.ilike.%${word}%,mrn.ilike.%${word}%`);
}

/** One page of the patient list. `search` takes a name (words in any order), an MRN or a phone. */
export function usePatients(options?: {
  page?: number;
  limit?: number;
  search?: string;
  gender?: Patient['gender'];
}) {
  const { hospital } = useAuth();
  const page = options?.page ?? 1;
  const limit = options?.limit ?? 50;
  const offset = (page - 1) * limit;
  const search = options?.search?.trim() ?? '';
  const gender = options?.gender;

  return useQuery({
    queryKey: ['patients', hospital?.id, page, limit, search, gender],
    queryFn: async () => {
      if (!hospital?.id) return { patients: [], total: 0 };

      let query = supabase
        .from('patients')
        .select('*', { count: 'exact' })
        .eq('hospital_id', hospital.id)
        .eq('is_active', true);
      if (gender) query = query.eq('gender', gender);
      if (search) for (const filter of searchFilters(search)) query = query.or(filter);

      const { data, count, error } = await query
        .order('first_name', { ascending: true })
        .order('last_name', { ascending: true })
        .range(offset, offset + limit - 1);
      if (error) throw error;

      const total = count ?? 0;
      return {
        patients: await Promise.all((data ?? []).map(readable)),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      };
    },
    enabled: !!hospital?.id,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

export function usePatient(patientId: string | undefined) {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['patient', patientId, hospital?.id],
    queryFn: async () => {
      if (!patientId || !hospital?.id) return null;

      const { data, error } = await supabase
        .from('patients')
        .select('*')
        .eq('id', patientId)
        .eq('hospital_id', hospital.id)
        .maybeSingle();
      if (error) throw error;
      return data ? readable(data) : null;
    },
    enabled: !!patientId && !!hospital?.id,
  });
}

/** Registers a patient. The caller shows the outcome, so that a failure can stay beside the form. */
export function useCreatePatient() {
  const queryClient = useQueryClient();
  const { hospital, primaryRole } = useAuth();
  const { logActivity } = useActivityLog();

  return useMutation({
    mutationFn: async (patient: NewPatient) => {
      if (!hospital?.id) throw new Error('Your account is not linked to a hospital.');
      if (!hasPermission(primaryRole, 'patients:write')) {
        throw new Error('Your role cannot register patients.');
      }

      const { data: mrn, error: mrnError } = await supabase.rpc('generate_mrn', {
        hospital_id: hospital.id,
      });
      if (mrnError) throw mrnError;
      if (!mrn) throw new Error('No record number (MRN) was issued. Try again.');

      const row: TablesInsert<'patients'> = {
        ...patient,
        // The column is required. Many people have one name, so an empty last name is a real answer.
        last_name: patient.last_name ?? '',
        hospital_id: hospital.id,
        mrn,
      };
      const { data, error } = await supabase.from('patients').insert(row).select().single();
      if (error) throw error;
      return data as Patient;
    },
    onSuccess: (patient) => {
      void queryClient.invalidateQueries({ queryKey: ['patients'] });
      void logActivity({
        actionType: 'patient_create',
        entityType: 'patient',
        entityId: patient.id,
        details: { mrn: patient.mrn },
      });
    },
  });
}

export function useUpdatePatient() {
  const queryClient = useQueryClient();
  const { primaryRole } = useAuth();

  return useMutation({
    /** Writes only the fields given. `updated_at` is the version the person was editing. */
    mutationFn: async ({
      id,
      updated_at: editedVersion,
      ...changes
    }: Partial<Patient> & { id: string }) => {
      if (!hasPermission(primaryRole, 'patients:write')) {
        throw new Error('Your role cannot change patient details.');
      }

      const row: TablesUpdate<'patients'> = { ...changes, updated_at: new Date().toISOString() };
      let query = supabase.from('patients').update(row).eq('id', id);
      if (editedVersion) query = query.eq('updated_at', editedVersion);

      const { data, error } = await query.select().maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error(
          'This record was changed by someone else, or your role cannot edit it. Reload the page and try again.'
        );
      }
      return data as Patient;
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['patients'] });
      void queryClient.invalidateQueries({ queryKey: ['patient', data.id] });
      toast.success('Patient details saved');
    },
    onError: (error: Error) => {
      toast.error(`Patient details not saved. ${error.message}`);
    },
  });
}

/** Finds patients by name (any order), MRN or phone. */
export function useSearchPatients(searchTerm: string) {
  const { hospital } = useAuth();
  const term = searchTerm.trim();

  return useQuery({
    queryKey: ['patients', 'search', term, hospital?.id],
    queryFn: async () => {
      const filters = searchFilters(term);
      if (!hospital?.id || filters.length === 0) return [];

      const digits = asPhoneSearch(term);
      let query = supabase
        .from('patients')
        .select('*')
        .eq('hospital_id', hospital.id)
        .eq('is_active', true);
      for (const filter of filters) query = query.or(filter);

      const { data, error } = await query
        .order('first_name', { ascending: true })
        .limit(digits ? 50 : 20);
      if (error) throw error;

      const found = await Promise.all((data ?? []).map(readable));
      if (digits) {
        return found.filter(
          (patient) => patient.mrn.includes(digits) || phoneDigits(patient.phone).includes(digits)
        );
      }
      // "John" should list John Davis before Sarah Johnson.
      const startsWithTerm = (patient: Patient) =>
        `${patient.first_name} ${patient.last_name}`.toLowerCase().startsWith(term.toLowerCase());
      return found.sort((a, b) => Number(startsWithTerm(b)) - Number(startsWithTerm(a)));
    },
    enabled: !!hospital?.id && term.length >= 2,
  });
}

/** Two records that may be one person: the same phone number, or names that agree as far as they go. */
export function looksLikeSamePerson(
  a: { first_name: string; last_name?: string | null; phone?: string | null },
  b: { first_name: string; last_name?: string | null; phone?: string | null }
): boolean {
  const phone = phoneDigits(a.phone);
  if (phone.length >= 10 && phone === phoneDigits(b.phone)) return true;

  const clean = (name?: string | null) => (name ?? '').trim().toLowerCase();
  if (clean(a.first_name) !== clean(b.first_name)) return false;
  const [lastA, lastB] = [clean(a.last_name), clean(b.last_name)];
  // "Raju", "Raju K" and "Raju Kumar" can all be one man. "Raju Kumar" and "Raju Singh" are not.
  return lastA.startsWith(lastB) || lastB.startsWith(lastA);
}

/** Other records with this patient's phone number: a second chart of theirs, or a relative. */
export function useSamePhone(patient: Pick<Patient, 'id' | 'phone'>) {
  const { hospital } = useAuth();
  const digits = phoneDigits(patient.phone);

  return useQuery({
    queryKey: ['patients', 'same-phone', hospital?.id, patient.id, digits],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('patients')
        .select('*')
        .eq('hospital_id', hospital!.id)
        .eq('is_active', true)
        .neq('id', patient.id)
        .or(phonePattern(digits))
        .limit(20);
      if (error) throw error;
      const found = await Promise.all((data ?? []).map(readable));
      return found.filter((other) => phoneDigits(other.phone) === digits);
    },
    enabled: !!hospital?.id && digits.length >= 10,
  });
}

/** Records on file that may already be this person. Throws when the check itself fails. */
export function useFindSimilarPatients() {
  const { hospital } = useAuth();

  return async (person: { first_name: string; last_name?: string; phone?: string | null }) => {
    if (!hospital?.id) return [];
    const digits = phoneDigits(person.phone);
    const name = sanitizePostgrestFilterValue(person.first_name);
    const { data, error } = await supabase
      .from('patients')
      .select('*')
      .eq('hospital_id', hospital.id)
      .eq('is_active', true)
      .or(
        [name && `first_name.ilike.${name}`, digits.length >= 10 && phonePattern(digits)]
          .filter(Boolean)
          .join(',')
      )
      .limit(50);
    if (error) throw error;
    const found = await Promise.all((data ?? []).map(readable));
    return found.filter((patient) => looksLikeSamePerson(person, patient));
  };
}
