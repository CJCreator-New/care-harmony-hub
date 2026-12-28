import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { z } from 'https://deno.land/x/zod@v3.22.4/mod.ts';
import { getCorsHeaders } from '../_shared/cors.ts';
import { getAuthorizedActor } from '../_shared/authorize.ts';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { validateRequest, validationErrorResponse } from '../_shared/validation.ts';
import { logEdge } from '../_shared/sanitizeLog.ts';
import { handleDischarge, type Payload } from './service.ts';

// The rules are in rules.ts and the work is in service.ts. This file only reads the request.
const requestSchema = z.object({
  workflowId: z.string().uuid().optional(),
  action: z.enum(['initiate', 'approve', 'reject', 'cancel', 'discharge_ama']),
  patientId: z.string().uuid().optional(),
  consultationId: z.string().uuid().optional(),
  reason: z.string().max(1000).optional(),
  clearance: z.enum(['doctor', 'pharmacy', 'billing', 'nurse']).optional(),
  returnTo: z.enum(['doctor', 'pharmacist', 'billing']).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const { actor, response } = await getAuthorizedActor(req, [
    'doctor',
    'pharmacist',
    'receptionist',
    'nurse',
    'admin',
  ]);
  if (response || !actor)
    return response ?? new Response(null, { status: 401, headers: corsHeaders });

  const validation = await validateRequest(req, requestSchema);
  if (!validation.success) return validationErrorResponse(validation.error, req);

  const answer = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });

  const log = (stage: string, error: unknown) =>
    logEdge('error', 'discharge-workflow', { stage, error });
  try {
    const db = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );
    const { status, body } = await handleDischarge(
      db,
      {
        userId: actor.userId,
        profileId: actor.profileId,
        hospitalId: actor.hospitalId,
        roles: actor.assignedRoles,
      },
      validation.data as Payload,
      log
    );
    return answer(status, body);
  } catch (error) {
    log('discharge_workflow', error);
    return answer(500, { error: 'The discharge was not saved. Try again.' });
  }
};

serve((req) => withRateLimit(req, handler));
