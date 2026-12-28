import type { StructuredDiagnosis } from '@/types/icd10';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { devLog } from '@/utils/sanitize';
import { executeWithRateLimitBackoff } from '@/utils/rateLimitBackoff';
import { supabase } from '@/integrations/supabase/client';
import { CONSULTATION_COLUMNS, PATIENT_COLUMNS } from '@/lib/queryColumns';
import { hasPermission } from '@/lib/permissions';
import type { Json, TablesUpdate } from '@/integrations/supabase/types';
import { queueDayStart } from '@/hooks/useQueue';
import { useAudit } from '@/hooks/useAudit';
import {
  decryptRecordFields,
  fieldEncryption,
  mergeEncryptionMetadata,
  type EncryptedData,
} from '@/utils/dataProtection';

export type ConsultationStatus =
  | 'scheduled'
  | 'patient_overview'
  | 'clinical_assessment'
  | 'treatment_planning'
  | 'final_review'
  | 'handoff'
  | 'in-progress'
  | 'completed'
  | 'cancelled';

/** Lifecycle-only status — maps to DB consultation_status column. */
export type ConsultationLifecycleStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';

/** Workflow step names — maps to DB workflow_stage column. */
export type WorkflowStageName =
  'patient_overview' | 'clinical_assessment' | 'treatment_planning' | 'final_review' | 'handoff';

/** Normalise legacy / alternate status strings to ConsultationLifecycleStatus. */
export const LEGACY_CONSULTATION_STATUS_MAP: Record<string, ConsultationLifecycleStatus> = {
  active: 'in_progress',
  'in-progress': 'in_progress',
  in_service: 'in_progress',
};

export interface Consultation {
  id: string;
  hospital_id: string;
  appointment_id: string | null;
  patient_id: string;
  doctor_id: string;
  nurse_id: string | null;
  consultation_status?: 'active' | 'completed' | 'cancelled';
  workflow_stage?: Exclude<
    ConsultationStatus,
    'scheduled' | 'in-progress' | 'completed' | 'cancelled'
  >;
  status: ConsultationStatus;
  current_step: number;
  // Step 1: Patient Overview
  vitals: Record<string, any>;
  chief_complaint: string | null;
  history_of_present_illness: string | null;
  // Step 2: Clinical Assessment
  physical_examination: Record<string, any>;
  symptoms: string[];
  provisional_diagnosis: string[];
  // Step 3: Treatment Planning
  /** Coded diagnoses. The two text lists above and below are kept for older readers. */
  diagnoses?: StructuredDiagnosis[];
  final_diagnosis: string[];
  treatment_plan: string | null;
  prescriptions: any[];
  lab_orders: any[];
  referrals: any[];
  // Step 4: Final Review
  clinical_notes: string | null;
  follow_up_date: string | null;
  follow_up_notes: string | null;
  // Step 5: Handoff
  handoff_notes: string | null;
  pharmacy_notified: boolean;
  lab_notified: boolean;
  billing_notified: boolean;
  // Metadata
  started_at: string | null;
  completed_at: string | null;
  auto_save_data: Record<string, any>;
  last_auto_save: string | null;
  created_at: string;
  updated_at: string;
  // Joined data
  patient?: {
    id: string;
    first_name: string;
    last_name: string;
    mrn: string;
    date_of_birth: string;
    gender: string;
    allergies: string[];
    chronic_conditions: string[];
  };
  doctor?: {
    id: string;
    first_name: string;
    last_name: string;
  };
}

export const CONSULTATION_STEPS = [
  {
    step: 1,
    status: 'patient_overview' as ConsultationStatus,
    label: 'Patient Overview',
    description: 'Demographics, vitals, history',
  },
  {
    step: 2,
    status: 'clinical_assessment' as ConsultationStatus,
    label: 'Clinical Assessment',
    description: 'Symptoms, physical exam',
  },
  {
    step: 3,
    status: 'treatment_planning' as ConsultationStatus,
    label: 'Treatment Planning',
    description: 'Diagnosis, prescriptions, labs',
  },
  {
    step: 4,
    status: 'final_review' as ConsultationStatus,
    label: 'Final Review',
    description: 'Summary, billing',
  },
  {
    step: 5,
    status: 'handoff' as ConsultationStatus,
    label: 'Handoff',
    description: 'Notify pharmacy/lab',
  },
];

const withConsultationRateLimit = async <T>(fn: () => Promise<T>) =>
  executeWithRateLimitBackoff(fn, {
    key: 'consultations',
    onRetry: (attempt, delayMs) => {
      toast.info(
        `Rate limited. Retrying in ${Math.round(delayMs / 1000)}s (attempt ${attempt}/4).`
      );
    },
  });

const CONSULTATION_SELECT = `
  ${CONSULTATION_COLUMNS.detail},
  patient:patients(${PATIENT_COLUMNS.detail}),
  doctor:profiles!consultations_doctor_id_fkey(id, first_name, last_name)
`;

/** The clinical text of a note is stored encrypted. */
const ENCRYPTED_FIELDS = [
  'chief_complaint',
  'history_of_present_illness',
  'treatment_plan',
  'clinical_notes',
  'follow_up_notes',
  'handoff_notes',
] as const;

/** What a note can hold. Anything else has no column, so it must not look saved. */
const WRITABLE_FIELDS = [
  ...ENCRYPTED_FIELDS,
  'vitals',
  'physical_examination',
  'symptoms',
  'provisional_diagnosis',
  'diagnoses',
  'final_diagnosis',
  'prescriptions',
  'lab_orders',
  'referrals',
  'follow_up_date',
  'pharmacy_notified',
  'lab_notified',
  'billing_notified',
  'current_step',
  'status',
  'started_at',
  'completed_at',
] as const;

export type ConsultationUpdate = Partial<Pick<Consultation, (typeof WRITABLE_FIELDS)[number]>>;

async function toColumns(updates: ConsultationUpdate) {
  const unknown = Object.keys(updates).filter(
    (field) => !(WRITABLE_FIELDS as readonly string[]).includes(field)
  );
  if (unknown.length > 0) throw new Error(`A note cannot hold: ${unknown.join(', ')}`);

  const columns = { ...updates } as TablesUpdate<'consultations'>;
  const secrets: Record<string, EncryptedData> = {};
  await Promise.all(
    ENCRYPTED_FIELDS.map(async (field) => {
      const value = updates[field];
      if (!value || value.startsWith('__ENCRYPTED__')) return;
      const encrypted = await fieldEncryption.encryptField(value);
      secrets[field] = encrypted;
      columns[field] = `__ENCRYPTED__${encrypted.keyVersion}`;
    })
  );
  return { columns, secrets };
}

/** F2.3 — Decrypt consultation clinical PHI fields if encryption_metadata is present. */
// CLIN-05: the consultation row is the resource the ciphertext belongs to, so phi-crypto authorises against it.
export async function decryptConsultationFields(consultation: any): Promise<any> {
  if (!consultation?.id) return consultation;
  return decryptRecordFields(consultation, {
    resourceType: 'consultations',
    resourceId: consultation.id,
  });
}

export function useConsultations() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['consultations', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) {
        devLog('No hospital ID available');
        return [];
      }

      devLog('Fetching consultations for hospital:', hospital.id);

      return withConsultationRateLimit(async () => {
        const { data, error } = await supabase
          .from('consultations')
          .select(CONSULTATION_SELECT)
          .eq('hospital_id', hospital.id)
          .order('created_at', { ascending: false })
          .limit(100);
        if (error) throw error;

        devLog('Consultations fetched:', data?.length ?? 0);
        const rows = (data || []) as any[];
        const decrypted = await Promise.all(rows.map(decryptConsultationFields));
        return decrypted as unknown as Consultation[];
      });
    },
    enabled: !!hospital?.id,
    staleTime: 60 * 1000, // 1 minute - consultations updated via realtime
  });
}

export function useConsultation(consultationId: string | undefined) {
  return useQuery({
    queryKey: ['consultation', consultationId],
    queryFn: async () => {
      if (!consultationId) return null;

      return withConsultationRateLimit(async () => {
        const { data, error } = await supabase
          .from('consultations')
          .select(CONSULTATION_SELECT)
          .eq('id', consultationId)
          .maybeSingle();
        if (error) throw error;

        return (await decryptConsultationFields(data)) as unknown as Consultation | null;
      });
    },
    enabled: !!consultationId,
    staleTime: 60 * 1000, // 1 minute
  });
}

export function useGetOrCreateConsultation() {
  const queryClient = useQueryClient();
  const { hospital, profile, primaryRole } = useAuth();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const { logActivity } = useAudit();

  return useMutation({
    mutationFn: async (patientId: string) => {
      if (!hospital?.id || !profile?.id) throw new Error('Not authenticated');
      if (!hasPermission(primaryRole ?? undefined, 'consultations:write')) {
        throw new Error('You do not have permission to start consultations');
      }

      return withConsultationRateLimit(async () => {
        const { data: open, error: openError } = await supabase
          .from('consultations')
          .select(CONSULTATION_SELECT)
          .eq('hospital_id', hospital.id)
          .eq('patient_id', patientId)
          .neq('status', 'completed')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (openError) throw openError;

        // The visit's queue entry carries its appointment, the only one this note completes.
        const { data: visit, error: visitError } = await supabase
          .from('patient_queue')
          .select('id, appointment_id')
          .eq('hospital_id', hospital.id)
          .eq('patient_id', patientId)
          .in('status', ['waiting', 'called', 'in_prep', 'in_service'])
          .gte('created_at', queueDayStart())
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (visitError) throw visitError;

        let consultation = open;
        if (!consultation) {
          const { data: prep } = await supabase
            .from('patient_prep_checklists')
            .select('notes')
            .eq('hospital_id', hospital.id)
            .eq('patient_id', patientId)
            .gte('created_at', queueDayStart())
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          // The nurse's words are a head start. Without encryption the note starts empty.
          const { columns, secrets } = await toColumns({
            chief_complaint: prep?.notes || null,
          }).catch(() => ({ columns: {}, secrets: {} }));
          const created = await supabase
            .from('consultations')
            .insert({
              ...columns,
              encryption_metadata: secrets as unknown as Json,
              patient_id: patientId,
              hospital_id: hospital.id,
              doctor_id: profile.id,
              appointment_id: visit?.appointment_id ?? null,
              status: 'patient_overview',
              current_step: 1,
              started_at: new Date().toISOString(),
            })
            .select(CONSULTATION_SELECT)
            .single();
          if (created.error) throw created.error;
          consultation = created.data;
        }

        if (visit) {
          const { error: queueError } = await supabase
            .from('patient_queue')
            .update({ status: 'in_service', service_start_time: new Date().toISOString() })
            .eq('id', visit.id)
            .in('status', ['waiting', 'called', 'in_prep']);
          if (queueError) {
            toast.warning('The queue still shows this patient as waiting.');
          }
        }

        return consultation as unknown as Consultation;
      });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['consultations'] });
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      queryClient.invalidateQueries({ queryKey: ['patients-ready-for-doctor'] });
      queryClient.invalidateQueries({ queryKey: ['nurse-queue'] });
      toast.success('Consultation started');
      // F3.1 — HIPAA §164.312(b): audit log
      void logActivity({
        actionType: 'CONSULTATION_CREATED',
        entityType: 'consultations',
        entityId: data.id,
        details: { patient_id: data.patient_id, doctor_id: data.doctor_id },
        severity: 'info',
      });
      void triggerWorkflow({
        type: WORKFLOW_EVENT_TYPES.CONSULTATION_STARTED,
        sourceRole: 'doctor',
        patientId: data.patient_id,
        data: { consultationId: data.id, doctorId: data.doctor_id },
        priority: 'normal',
      });
    },
    onError: (error: Error) => {
      toast.error(`Failed to load consultation: ${error.message}`);
    },
  });
}

export function useUpdateConsultation() {
  const queryClient = useQueryClient();
  const { primaryRole } = useAuth();
  const { logActivity } = useAudit();

  return useMutation({
    mutationFn: async ({ id, ...updates }: ConsultationUpdate & { id: string }) => {
      if (!hasPermission(primaryRole ?? undefined, 'consultations:write')) {
        throw new Error('You do not have permission to update consultations');
      }

      return withConsultationRateLimit(async () => {
        const { columns, secrets } = await toColumns(updates);
        if (Object.keys(secrets).length > 0) {
          // CLIN-05: a partial update (for example a signed addendum) must not replace the
          // ciphertext of the other fields.
          const { data: current, error: readError } = await supabase
            .from('consultations')
            .select('encryption_metadata')
            .eq('id', id)
            .maybeSingle();
          if (readError) throw readError;
          columns.encryption_metadata = mergeEncryptionMetadata(
            current?.encryption_metadata as unknown as Record<string, EncryptedData> | null,
            secrets
          ) as unknown as Json;
        }

        const { data, error } = await supabase
          .from('consultations')
          .update(columns)
          .eq('id', id)
          .select()
          .single();
        if (error) throw error;
        return data as unknown as Consultation;
      });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['consultations'] });
      queryClient.invalidateQueries({ queryKey: ['consultation', data.id] });
      // F3.1 — HIPAA §164.312(b): audit log for consultation update
      void logActivity({
        actionType: 'CONSULTATION_UPDATED',
        entityType: 'consultations',
        entityId: data.id,
        details: { patient_id: data.patient_id, status: data.status },
        severity: 'info',
      });
    },
    onError: (error: Error) => {
      // One message, however often autosave tries again.
      toast.error(`The note was not saved: ${error.message}`, { id: 'consultation-not-saved' });
    },
  });
}
