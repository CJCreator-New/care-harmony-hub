import { useCallback } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { sanitizeForLog } from '@/utils/sanitize';

export type ActionType =
  | 'login'
  | 'logout'
  | 'patient_view'
  | 'patient_record_view'
  | 'patient_create'
  | 'patient_update'
  | 'appointment_create'
  | 'appointment_update'
  | 'appointment_cancel'
  | 'consultation_start'
  | 'consultation_update'
  | 'consultation_advance'
  | 'consultation_complete'
  | 'consultation_addendum'
  | 'prescription_create'
  | 'prescription_dispense'
  | 'prescription_breakglass_override'
  | 'lab_order_create'
  | 'lab_result_enter'
  | 'invoice_create'
  | 'payment_record'
  | 'staff_invite'
  | 'staff_deactivate'
  | 'settings_update'
  | 'data_export'
  | 'prescription_approval_review'
  | 'prescription_approval_approve'
  | 'prescription_approval_reject'
  | 'prescription_approval_clarify'
  | 'prescription_approval_dispense'
  | 'prescription_approval_complete'
  // Check-in pipeline audit markers (T-89)
  | 'checkin_queue_created'
  | 'checkin_nurse_notified'
  | 'checkin_workflow_emitted';

export interface ActivityLog {
  id: string;
  user_id: string;
  hospital_id: string | null;
  action_type: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, any>;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

interface LogActivityParams {
  actionType: ActionType;
  entityType?: string;
  entityId?: string;
  details?: Record<string, any>;
}

export function useActivityLog() {
  const { user, hospital } = useAuth();
  const queryClient = useQueryClient();

  const logActivity = useCallback(
    async ({ actionType, entityType, entityId, details = {} }: LogActivityParams) => {
      if (!user) return;

      try {
        const { error } = await supabase.from('activity_logs').insert({
          user_id: user.id,
          hospital_id: hospital?.id || null,
          action_type: actionType,
          entity_type: entityType || null,
          entity_id: entityId || null,
          details,
          user_agent: navigator.userAgent,
        });

        if (error) {
          console.error('Error logging activity:', sanitizeForLog(String(error)));
        }
      } catch (err) {
        console.error('Failed to log activity:', sanitizeForLog(String(err)));
      }
    },
    [user, hospital]
  );

  return { logActivity };
}
