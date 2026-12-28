/**
 * Optional AI suggestions for a doctor during a consultation.
 *
 * Off unless the hospital's administrator switched it on (feature_flags row
 * "ai_assistance") and an ANTHROPIC_API_KEY secret is set. The doctor must confirm
 * for each request that the patient agreed. The reply is shown to the doctor and is
 * never written to the record by this function.
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { z } from 'https://deno.land/x/zod@v3.22.4/mod.ts';
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { getAuthorizedActor } from '../_shared/authorize.ts';
import { getCorsHeaders } from '../_shared/cors.ts';
import { findInHospital, type TenantDb } from '../_shared/tenantScope.ts';
import {
  AI_ASSISTANCE_FLAG,
  AI_MODEL,
  describeVisit,
  readSuggestions,
  SUGGESTIONS_SCHEMA,
  SYSTEM_PROMPT,
} from '../_shared/aiSuggestions.ts';

const shortText = z.string().max(300);
const longText = z.string().max(6000);

const requestSchema = z.object({
  consultation_id: z.string().uuid(),
  patient_agreed: z.literal(true),
  visit: z.object({
    age: z.number().min(0).max(130).nullable(),
    sex: z.string().max(40).nullable(),
    chief_complaint: longText,
    history: longText,
    symptoms: z.array(shortText).max(50),
    examination: longText,
    vitals: z.array(shortText).max(30),
    conditions: z.array(shortText).max(50),
    medicines: z.array(shortText).max(50),
    allergies: z.array(shortText).max(50),
  }),
});

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  const reply = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const { actor, response: authResponse } = await getAuthorizedActor(req, ['doctor']);
  if (authResponse || !actor) return authResponse!;

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  // The switch is checked here as well as in the app, so a hospital that is off stays off.
  const { data: flag, error: flagError } = await supabase
    .from('feature_flags')
    .select('enabled')
    .eq('hospital_id', actor.hospitalId)
    .eq('flag_name', AI_ASSISTANCE_FLAG)
    .maybeSingle();
  if (flagError) return reply(500, { code: 'failed' });
  if (!flag?.enabled) return reply(403, { code: 'switched_off' });

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return reply(503, { code: 'not_set_up' });

  const parsed = requestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply(400, { code: 'invalid_request' });
  const { consultation_id, visit } = parsed.data;

  const db = supabase as unknown as TenantDb;
  const consultation = await findInHospital<{ patient_id: string }>(
    db,
    'consultations',
    consultation_id,
    actor.hospitalId,
    { select: 'id, patient_id, hospital_id' }
  );
  if (!consultation) return reply(404, { code: 'invalid_request' });
  // Read only to strip it from the text. Without it the name could leave, so stop.
  const patient = await findInHospital<{ first_name: string; last_name: string }>(
    db,
    'patients',
    consultation.patient_id,
    actor.hospitalId,
    { select: 'id, first_name, last_name, hospital_id' }
  );
  if (!patient) return reply(404, { code: 'invalid_request' });

  // Who asked, for which visit, and that the patient agreed. Never what was sent or returned.
  const log = (action_type: string, details: Record<string, unknown>) =>
    supabase.from('activity_logs').insert({
      user_id: actor.userId,
      hospital_id: actor.hospitalId,
      action_type,
      entity_type: 'consultation',
      entity_id: consultation_id,
      details,
    });
  // Written first: if the request cannot be recorded, nothing is sent.
  const { error: auditError } = await log('ai_suggestions_requested', { patient_agreed: true });
  if (auditError) return reply(500, { code: 'failed' });

  const client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 });
  try {
    const message = await client.beta.messages.create({
      model: AI_MODEL,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [
        { role: 'user', content: describeVisit(visit, [patient.first_name, patient.last_name]) },
      ],
      output_config: {
        effort: 'medium',
        format: { type: 'json_schema', schema: SUGGESTIONS_SCHEMA },
      },
      // If the model declines a clinical question, the service answers it with another one.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });

    const suggestions = readSuggestions(message);

    await log('ai_suggestions_returned', {
      model: message.model,
      outcome: suggestions ? 'answered' : (message.stop_reason ?? 'unknown'),
      input_tokens: message.usage.input_tokens,
      output_tokens: message.usage.output_tokens,
    });
    if (!suggestions) return reply(502, { code: 'no_answer' });

    // Keep a code only when it is in the hospital's own ICD-10 list.
    const codes = suggestions.diagnoses.map((d) => d.icd10).filter(Boolean);
    const { data: known } = codes.length
      ? await supabase.from('icd10_codes').select('code, short_description').in('code', codes)
      : { data: [] };
    const descriptions = new Map((known ?? []).map((row) => [row.code, row.short_description]));

    return reply(200, {
      suggestions: {
        ...suggestions,
        diagnoses: suggestions.diagnoses.map((d) => ({
          ...d,
          icd10: descriptions.has(d.icd10) ? d.icd10 : '',
          icd10_description: descriptions.get(d.icd10) ?? '',
        })),
      },
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return reply(503, { code: 'not_set_up' });
    if (error instanceof Anthropic.RateLimitError) return reply(503, { code: 'busy' });
    if (error instanceof Anthropic.APIError) return reply(502, { code: 'no_answer' });
    return reply(500, { code: 'failed' });
  }
};

serve((req) => withRateLimit(req, handler, { maxRequests: 10, windowMs: 60000 }));
