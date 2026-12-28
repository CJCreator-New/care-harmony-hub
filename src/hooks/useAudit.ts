import { useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import type { Json } from '@/integrations/supabase/types';
import { recordActivity } from '@/utils/auditLogQueue';

interface AuditParams {
  actionType: string;
  entityType?: string;
  entityId?: string;
  details?: Record<string, unknown>;
  severity?: 'info' | 'warning' | 'error' | 'critical';
  oldValues?: unknown;
  newValues?: unknown;
}

/** Writes who changed what, with the values before and after. An entry is kept and sent again when offline. */
export function useAudit() {
  const { session, profile } = useAuth();
  const userId = session?.user?.id;
  const hospitalId = profile?.hospital_id;

  const logActivity = useCallback(
    async (params: AuditParams) => {
      if (!userId || !hospitalId) return;
      await recordActivity({
        hospital_id: hospitalId,
        user_id: userId,
        action_type: params.actionType,
        entity_type: params.entityType,
        entity_id: params.entityId,
        old_values: params.oldValues as Json,
        new_values: params.newValues as Json,
        details: { ...params.details, pathname: window.location.pathname } as Json,
        severity: params.severity ?? 'info',
        user_agent: navigator.userAgent,
      });
    },
    [userId, hospitalId]
  );

  return { logActivity };
}
