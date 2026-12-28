import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { useAudit } from '@/hooks/useAudit';
import { NOW_OR_NEVER, requireConnection } from '@/hooks/useBilling';
import { supabase } from '@/integrations/supabase/client';
import { toMoney } from '@/lib/clinical/billingMath';
import { hasPermission } from '@/lib/permissions';

/** The statuses that `insurance_claims` accepts. */
export type ClaimStatus =
  | 'pending'
  | 'submitted'
  | 'in_review'
  | 'approved'
  | 'partially_approved'
  | 'denied'
  | 'appealed'
  | 'paid';

export interface InsuranceClaim {
  id: string;
  patient_id: string;
  invoice_id: string | null;
  claim_number: string;
  insurance_provider: string;
  policy_number: string | null;
  diagnosis_codes: string[] | null;
  claim_amount: number;
  approved_amount: number | null;
  paid_amount: number | null;
  status: ClaimStatus;
  denial_reason: string | null;
  notes: string | null;
  created_at: string;
  patient: { first_name: string; last_name: string; mrn: string } | null;
}

export function useInsuranceClaims() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['insurance-claims', hospital?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('insurance_claims')
        .select('*, patient:patients(first_name, last_name, mrn)')
        .eq('hospital_id', hospital!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as InsuranceClaim[];
    },
    enabled: !!hospital?.id,
  });
}

export interface NewClaim {
  patientId: string;
  invoiceId: string;
  insurer: string;
  policyNumber?: string;
  groupNumber?: string;
  amount: number;
  diagnosisCode?: string;
  notes?: string;
}

/** What the insurer answered, or what the desk did. */
export type ClaimStep =
  | { status: 'submitted' | 'appealed' }
  | { status: 'approved' | 'partially_approved'; approvedAmount: number }
  | { status: 'denied'; reason: string }
  | { status: 'paid'; paidNow: number };

/**
 * Keeps track of claims by hand. Nothing here is sent to an insurer: there is no connection to
 * one. A claim is filed on the insurer's own site, and its answer is written down here.
 */
export function useClaimActions() {
  const { hospital, primaryRole } = useAuth();
  const queryClient = useQueryClient();
  const { logActivity } = useAudit();

  const allow = () => {
    if (!hasPermission(primaryRole ?? undefined, 'billing:write'))
      throw new Error('You do not have permission to change insurance claims.');
    requireConnection();
    if (!hospital?.id) throw new Error('No hospital context');
    return hospital.id;
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['insurance-claims'] });

  const create = useMutation({
    ...NOW_OR_NEVER,
    mutationFn: async (claim: NewClaim) => {
      const hospitalId = allow();
      const { data: claimNumber, error: numberError } = await supabase.rpc(
        'generate_claim_number',
        { p_hospital_id: hospitalId }
      );
      if (numberError) throw numberError;
      const { data, error } = await supabase
        .from('insurance_claims')
        .insert({
          hospital_id: hospitalId,
          patient_id: claim.patientId,
          invoice_id: claim.invoiceId,
          claim_number: claimNumber,
          insurance_provider: claim.insurer,
          policy_number: claim.policyNumber,
          group_number: claim.groupNumber,
          claim_amount: toMoney(claim.amount),
          diagnosis_codes: claim.diagnosisCode ? [claim.diagnosisCode] : undefined,
          notes: claim.notes,
          status: 'pending',
        })
        .select('id')
        .single();
      if (error) throw error;
      // HIPAA §164.506: a claim discloses patient data to an insurer, so it is on the audit trail.
      void logActivity({
        actionType: 'INSURANCE_CLAIM_CREATED',
        entityType: 'insurance_claims',
        entityId: data.id,
        details: { patient_id: claim.patientId, insurance_provider: claim.insurer },
        severity: 'info',
      });
    },
    onSuccess: refresh,
  });

  const advance = useMutation({
    ...NOW_OR_NEVER,
    mutationFn: async ({ claim, step }: { claim: InsuranceClaim; step: ClaimStep }) => {
      allow();
      const now = new Date().toISOString();
      const { data, error } = await supabase
        .from('insurance_claims')
        .update({
          status: step.status,
          ...(step.status === 'submitted' && { submitted_at: now }),
          ...('approvedAmount' in step && {
            approved_amount: toMoney(step.approvedAmount),
            patient_responsibility: Math.max(0, toMoney(claim.claim_amount - step.approvedAmount)),
            denial_reason: null,
            reviewed_at: now,
          }),
          ...('reason' in step && { denial_reason: step.reason, reviewed_at: now }),
          ...('paidNow' in step && {
            paid_amount: toMoney((claim.paid_amount ?? 0) + step.paidNow),
            paid_at: now,
          }),
        })
        .eq('id', claim.id)
        // Someone else may have written down another answer since the list was read.
        .eq('status', claim.status)
        // A refused update changes no row and returns no error, so the row is asked for.
        .select('id');
      if (error) throw error;
      if (data.length === 0)
        throw new Error(
          'Nothing was changed. Someone else may have changed this claim: look at it again first.'
        );
      void logActivity({
        actionType: 'INSURANCE_CLAIM_UPDATED',
        entityType: 'insurance_claims',
        entityId: claim.id,
        details: { status: step.status },
        severity: step.status === 'submitted' ? 'warning' : 'info',
      });
    },
    onSettled: refresh,
  });

  return { create, advance };
}
