import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLog } from '@/hooks/useActivityLog';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { supabase } from '@/integrations/supabase/client';

/**
 * The one switch for AI in the app. It is off until an administrator turns it on,
 * and it reads as off while loading or when the setting cannot be read, so no page
 * may depend on it.
 */
export function useAIAssistance() {
  const { hospital } = useAuth();
  const { isEnabled, isLoading } = useFeatureFlags();
  const { logActivity } = useActivityLog();
  const queryClient = useQueryClient();

  const setEnabled = useMutation({
    mutationFn: async (enabled: boolean) => {
      if (!hospital?.id) throw new Error('No hospital is selected.');
      const { error } = await supabase.from('feature_flags').upsert(
        {
          hospital_id: hospital.id,
          flag_name: 'ai_assistance',
          enabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'hospital_id,flag_name' }
      );
      if (error) throw error;
      await logActivity({
        actionType: 'settings_update',
        entityType: 'hospital',
        entityId: hospital.id,
        details: { ai_assistance: enabled },
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['feature-flags', hospital?.id] }),
  });

  return { enabled: isEnabled('ai_assistance'), isLoading, setEnabled };
}

export interface AISuggestions {
  urgent: string[];
  diagnoses: { name: string; icd10: string; icd10_description: string; why: string }[];
  questions: string[];
  tests: { name: string; why: string }[];
}

/** The visit as it stands on screen, saved or not. It has no name, phone or record number. */
export interface AIVisitDetails {
  age: number | null;
  sex: string | null;
  chief_complaint: string;
  history: string;
  symptoms: string[];
  examination: string;
  vitals: string[];
  conditions: string[];
  medicines: string[];
  allergies: string[];
}

const FAILURES: Record<string, string> = {
  switched_off: 'AI assistance is switched off for this hospital.',
  not_set_up:
    'AI assistance is switched on, but the service is not connected yet. Ask your administrator.',
  busy: 'The AI service is busy. Try again in a minute.',
  no_answer: 'The AI service did not give a complete answer. Try again.',
};

async function readFailure(error: unknown): Promise<string> {
  const response = (error as { context?: Response } | null)?.context;
  const body = await response?.json?.().catch(() => null);
  return (
    FAILURES[(body as { code?: string } | null)?.code ?? ''] ??
    'Could not get suggestions. Check your connection and try again.'
  );
}

export function useAISuggestions(consultationId: string) {
  return useMutation({
    mutationFn: async (visit: AIVisitDetails): Promise<AISuggestions> => {
      const { data, error } = await supabase.functions.invoke('ai-clinical-support', {
        body: { consultation_id: consultationId, patient_agreed: true, visit },
      });
      if (error) throw new Error(await readFailure(error));
      if (!data?.suggestions) throw new Error(FAILURES.no_answer);
      return data.suggestions as AISuggestions;
    },
  });
}
