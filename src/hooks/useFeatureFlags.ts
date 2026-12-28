/**
 * Per-hospital switches, read from the feature_flags table.
 *
 * A hospital without a row has the switch off, and so does one whose switches cannot
 * be read. Administrators change them in Hospital settings.
 */

import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export type FeatureFlagName = 'ai_assistance';

export type FeatureFlags = Record<FeatureFlagName, boolean>;

const DEFAULT_FLAGS: FeatureFlags = { ai_assistance: false };

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useFeatureFlags() {
  const { hospital } = useAuth();

  const query = useQuery({
    queryKey: ['feature-flags', hospital?.id],
    queryFn: async (): Promise<FeatureFlags> => {
      if (!hospital?.id) return { ...DEFAULT_FLAGS };

      const { data, error } = await supabase
        .from('feature_flags')
        .select('flag_name, enabled')
        .eq('hospital_id', hospital.id);

      if (error) {
        // Table may not exist yet in dev — fall back to defaults silently
        console.warn('[useFeatureFlags] Could not load feature flags:', error.message);
        return { ...DEFAULT_FLAGS };
      }

      const flags: FeatureFlags = { ...DEFAULT_FLAGS };
      for (const row of (data ?? []) as { flag_name: string; enabled: boolean }[]) {
        if (row.flag_name in flags) {
          (flags as Record<string, boolean>)[row.flag_name] = row.enabled;
        }
      }
      return flags;
    },
    staleTime: 5 * 60 * 1000, // Re-fetch every 5 minutes
    enabled: !!hospital?.id,
  });

  /**
   * Type-safe flag checker.
   * Returns `false` while loading or if the query fails.
   */
  const isEnabled = (flagName: FeatureFlagName): boolean => {
    return query.data?.[flagName] ?? false;
  };

  return {
    /** Record of all known flags with their current enabled state. */
    flags: query.data ?? DEFAULT_FLAGS,
    /** Type-safe helper: `isEnabled('ai_assistance')` */
    isEnabled,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}
