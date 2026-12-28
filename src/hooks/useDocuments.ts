import { useQuery } from '@tanstack/react-query';

import type { ClinicalDocument } from '@/components/documents/documentTypes';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { hasAnyAllowedRole } from '@/lib/permissions';
import type { UserRole } from '@/types/auth';

/** The front desk may add documents, but the database gives them none to read, without an error. */
const READS_DOCUMENTS: UserRole[] = ['admin', 'doctor', 'nurse'];

/** The hospital's documents, newest first, or those of one patient. */
export const useDocuments = (patientId?: string) => {
  const { profile, roles } = useAuth();
  const hospitalId = profile?.hospital_id;
  const canRead = hasAnyAllowedRole(roles, READS_DOCUMENTS);

  const {
    data: documents,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['documents', hospitalId, patientId],
    queryFn: async (): Promise<ClinicalDocument[]> => {
      let query = supabase
        .from('documents')
        .select(
          `
          *,
          patient:patients(first_name, last_name, mrn),
          uploader:profiles!documents_uploaded_by_fkey(first_name, last_name)
        `
        )
        .eq('hospital_id', hospitalId!)
        .order('created_at', { ascending: false });
      if (patientId) query = query.eq('patient_id', patientId);

      const { data, error } = await query;
      if (error) throw error;
      return data as ClinicalDocument[];
    },
    enabled: !!hospitalId && canRead,
  });

  const documentsByType: Record<string, ClinicalDocument[]> = {};
  for (const document of documents ?? []) {
    (documentsByType[document.document_type] ??= []).push(document);
  }

  return { canRead, documents, documentsByType, isLoading, isError, refetch };
};
