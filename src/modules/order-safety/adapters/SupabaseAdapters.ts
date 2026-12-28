/**
 * Production Adapters for OrderSafetyEngine Ports
 * Interfaces with Supabase PostgreSQL and RxNorm REST API.
 */

import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { fieldEncryption } from '@/utils/dataProtection';
import { sameMedicine } from '../core/drugNameMatch';
import {
  ageFromDateOfBirth,
  mapGender,
  medicationsFromRecord,
  normalizeAllergyList,
} from '../core/orderIntent';
import {
  ActivePatientMedication,
  AuditLoggerPort,
  AuditSafetyEvent,
  LocalContraindicationRule,
  LocalDdiRepositoryPort,
  RxNormTerminologyPort,
  TerminologyInteraction,
} from '../ports';

export class SupabaseLocalDdiAdapter implements LocalDdiRepositoryPort {
  async getPatientActiveMedications(
    patientId: string,
    hospitalId: string
  ): Promise<readonly ActivePatientMedication[]> {
    const { medications } = await loadActivePrescriptionMedications(patientId, hospitalId);
    return medications;
  }

  async findLocalContraindications(
    drugNameOrRxcui: string,
    hospitalId: string
  ): Promise<readonly LocalContraindicationRule[]> {
    const names = (name: string, rxcui: string) =>
      sameMedicine(name, drugNameOrRxcui) || (rxcui !== '0' && rxcui === drugNameOrRxcui);

    return (await this.readList(hospitalId)).flatMap((row) => {
      const isFirst = names(row.drug1_name, row.drug1_rxcui);
      if (!isFirst && !names(row.drug2_name, row.drug2_rxcui)) return [];
      const ageMonths = readAgeRange(row.age_ranges);
      return [
        {
          primaryDrug: drugNameOrRxcui,
          interactingDrug: isFirst ? row.drug2_name : row.drug1_name,
          severity: readSeverity(row.severity),
          description: row.description,
          clinicalRecommendation: row.clinical_recommendation || 'Ask the pharmacist.',
          ...(ageMonths ? { ageMonths, isAgeRule: row.drug2_rxcui === '0' } : {}),
          contraindicatedInPregnancy: row.contraindicated_in_pregnancy === true,
          contraindicatedInLactation: row.contraindicated_in_lactation === true,
        },
      ];
    });
  }

  async isListEmpty(hospitalId: string): Promise<boolean> {
    return (await this.readList(hospitalId)).length === 0;
  }

  /**
   * The whole list of one hospital. The names in it are bare ("Ibuprofen") and an
   * order says "Ibuprofen 400 mg tablet", so the match is made here and not in the
   * query. One assessment asks once per medicine; they share one read.
   */
  private readList(hospitalId: string): Promise<InteractionRow[]> {
    if (this.list?.hospitalId !== hospitalId || Date.now() - this.list.readAt > LIST_MAX_AGE_MS) {
      const list = { hospitalId, readAt: Date.now(), rows: fetchInteractions(hospitalId) };
      this.list = list;
      // A failed read is not kept, so that the next check tries again.
      list.rows.catch(() => {
        if (this.list === list) this.list = undefined;
      });
    }
    return this.list.rows;
  }

  private list?: { hospitalId: string; readAt: number; rows: Promise<InteractionRow[]> };
}

const LIST_MAX_AGE_MS = 60_000;
const PAGE = 1000;

type InteractionRow = Pick<
  Tables<'drug_interactions'>,
  | 'drug1_name'
  | 'drug1_rxcui'
  | 'drug2_name'
  | 'drug2_rxcui'
  | 'severity'
  | 'description'
  | 'clinical_recommendation'
  | 'age_ranges'
  | 'contraindicated_in_pregnancy'
  | 'contraindicated_in_lactation'
>;

async function fetchInteractions(hospitalId: string): Promise<InteractionRow[]> {
  const rows: InteractionRow[] = [];
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await supabase
      .from('drug_interactions')
      .select(
        'drug1_name, drug1_rxcui, drug2_name, drug2_rxcui, severity, description, clinical_recommendation, age_ranges, contraindicated_in_pregnancy, contraindicated_in_lactation'
      )
      .eq('hospital_id', hospitalId)
      .order('id')
      .range(start, start + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

/** A severity this app does not know is treated as serious. */
const readSeverity = (value: string): LocalContraindicationRule['severity'] =>
  value === 'contraindicated' || value === 'moderate' || value === 'minor' ? value : 'serious';

function readAgeRange(value: unknown): { min: number; max: number } | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { min_age_months: min, max_age_months: max } = value as Record<string, unknown>;
  if (min == null && max == null) return undefined;
  return { min: Number(min ?? 0), max: max == null ? Infinity : Number(max) };
}

export class HttpRxNormAdapter implements RxNormTerminologyPort {
  private readonly baseUrl = 'https://rxnav.nlm.nih.gov/REST';
  private readonly timeoutMs: number;

  constructor(timeoutMs = 4000) {
    this.timeoutMs = timeoutMs;
  }

  async checkInteractions(
    rxcuis: readonly string[],
    signal?: AbortSignal
  ): Promise<{
    readonly interactions: readonly TerminologyInteraction[];
    readonly isDegraded: boolean;
    readonly error?: string;
  }> {
    if (rxcuis.length < 2) {
      return { interactions: [], isDegraded: false };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    // If caller provided an abort signal, listen to it
    if (signal) {
      signal.addEventListener('abort', () => controller.abort());
    }

    try {
      const query = rxcuis.join('+');
      const res = await fetch(`${this.baseUrl}/interaction/list.json?rxcuis=${query}`, {
        signal: controller.signal,
      });

      if (!res.ok) {
        return {
          interactions: [],
          isDegraded: true,
          error: `RxNorm API responded with HTTP status ${res.status}`,
        };
      }

      const data = await res.json();
      const interactions: TerminologyInteraction[] = [];

      if (data?.interactionTypeGroup) {
        for (const group of data.interactionTypeGroup) {
          for (const type of group.interactionType || []) {
            for (const pair of type.interactionPair || []) {
              const concepts = pair.interactionConcept || [];
              const drug1 = concepts[0]?.minConceptItem?.name || 'Drug A';
              const drug2 = concepts[1]?.minConceptItem?.name || 'Drug B';
              const severityRaw = pair.severity?.toLowerCase() || 'unknown';
              const severity: 'high' | 'medium' | 'low' | 'unknown' =
                severityRaw === 'high' || severityRaw === 'contraindicated'
                  ? 'high'
                  : severityRaw === 'moderate'
                    ? 'medium'
                    : 'low';

              interactions.push({
                drug1,
                drug2,
                severity,
                description: pair.description || 'Potential clinical interaction.',
              });
            }
          }
        }
      }

      return { interactions, isDegraded: false };
    } catch (err: any) {
      const isAbort = err.name === 'AbortError';
      return {
        interactions: [],
        isDegraded: true,
        error: isAbort ? `RxNorm API timed out after ${this.timeoutMs}ms` : err.message,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Writes order-safety audit events to public.activity_logs, the audit table the
 * rest of the application uses (public.audit_logs is not present in the live
 * schema; audit item DB-08).
 */
export class SupabaseActivityLogAuditAdapter implements AuditLoggerPort {
  async logSafetyEvent(event: AuditSafetyEvent): Promise<string> {
    try {
      const overridesCount = Number((event.details as Record<string, unknown>)?.overridesCount ?? 0);
      const { data, error } = await supabase
        .from('activity_logs')
        .insert({
          hospital_id: event.hospitalId,
          user_id: event.performedBy,
          action_type: event.actionType,
          entity_type: event.resourceType,
          entity_id: event.resourceId ?? null,
          details: event.details,
          severity: overridesCount > 0 ? 'warning' : 'info',
        })
        .select('id')
        .single();
      if (error) {
        console.warn('Failed to insert order safety activity log entry:', error.message);
        return 'unrecorded-audit-fallback';
      }
      return data?.id || 'logged-audit-id';
    } catch (err) {
      console.warn('Activity log audit exception:', err);
      return 'unrecorded-audit-exception';
    }
  }
}

// ─── Patient clinical context loader (fail-closed) ─────────────────────────────

const INACTIVE_PRESCRIPTION_STATUSES = '(cancelled,rejected,discontinued,expired)';
const ENCRYPTED_PREFIX = '__ENCRYPTED__';

/**
 * Medications on the patient's recent, not-cancelled prescriptions in this
 * hospital. Encrypted medication names are decrypted in one batch. Anything
 * that cannot be read is reported in `gaps`, never silently dropped.
 */
export async function loadActivePrescriptionMedications(
  patientId: string,
  hospitalId: string,
  options: { excludePrescriptionId?: string; lookbackDays?: number } = {}
): Promise<{ medications: ActivePatientMedication[]; gaps: string[] }> {
  const gaps: string[] = [];
  const since = new Date(Date.now() - (options.lookbackDays ?? 90) * 86400000).toISOString();
  let query = supabase
    .from('prescriptions')
    .select('id, status, created_at, prescription_items(*)')
    .eq('patient_id', patientId)
    .eq('hospital_id', hospitalId)
    .gte('created_at', since)
    .not('status', 'in', INACTIVE_PRESCRIPTION_STATUSES);
  if (options.excludePrescriptionId) query = query.neq('id', options.excludePrescriptionId);

  const { data, error } = await query;
  if (error) {
    return { medications: [], gaps: ['existing prescriptions could not be loaded'] };
  }

  const items = (data || []).flatMap((rx: any) => (Array.isArray(rx.prescription_items) ? rx.prescription_items : []));
  const plain: string[] = [];
  const encrypted: Array<{ meta: any }> = [];
  let unreadable = 0;
  for (const item of items) {
    const name = typeof item?.medication_name === 'string' ? item.medication_name : '';
    if (!name) continue;
    if (name.startsWith(ENCRYPTED_PREFIX)) {
      const meta = item?.encryption_metadata?.medication_name;
      if (meta) encrypted.push({ meta });
      else unreadable++;
    } else {
      plain.push(name);
    }
  }
  if (encrypted.length > 0) {
    try {
      // phi-crypto refuses non-admin decryption without a resource context
      // (supabase/functions/phi-crypto/index.ts, SEC-001) and re-checks that
      // the caller can read that resource under RLS. These items were just read
      // through this patient's prescriptions, so the patient is the resource.
      const decrypted = await fieldEncryption.decryptFields(
        encrypted.map((e) => e.meta),
        { resourceType: 'patients', resourceId: patientId }
      );
      // Walk the requested items, not the response, so a short response leaves
      // gaps instead of silently dropping medications. A value equal to the
      // ciphertext (decryptFields' test-mode fallback) is not a drug name.
      encrypted.forEach((e, i) => {
        const n = Array.isArray(decrypted) ? decrypted[i] : undefined;
        if (typeof n === 'string' && n && !n.startsWith(ENCRYPTED_PREFIX) && n !== e.meta?.encrypted) {
          plain.push(n);
        } else {
          unreadable++;
        }
      });
    } catch {
      unreadable += encrypted.length;
    }
  }
  if (unreadable > 0) {
    gaps.push(`${unreadable} existing prescription item(s) could not be decrypted for interaction screening`);
  }
  const medications = [...new Map(plain.map((n) => [n.toLowerCase().trim(), { drugName: n.trim() }])).values()];
  return { medications, gaps };
}

export interface LoadedPatientRecord {
  readonly patientId: string;
  readonly hospitalId: string;
  readonly ageYears?: number;
  readonly ageMonths?: number;
  readonly gender?: 'M' | 'F' | 'O';
  readonly allergies: string[];
  readonly allergyStatusUnknown: boolean;
  readonly homeMedications: Array<{ drugName: string; dosageMg?: number }>;
  readonly activePrescriptionMedications: ActivePatientMedication[];
  readonly gaps: string[];
}

/**
 * Loads everything the order-safety engine needs about a patient. Never throws:
 * failures become `gaps`, which the engine turns into a fail-closed finding.
 */
export async function loadPatientClinicalRecord(
  patientId: string,
  options: { excludePrescriptionId?: string; lookbackDays?: number } = {}
): Promise<LoadedPatientRecord | null> {
  const { data: patient, error } = await supabase
    .from('patients')
    .select('id, hospital_id, date_of_birth, gender, allergies, current_medications')
    .eq('id', patientId)
    .maybeSingle();

  if (error || !patient) return null;

  const gaps: string[] = [];
  const age = ageFromDateOfBirth((patient as any).date_of_birth);
  if (!age) gaps.push('date of birth missing or invalid (pediatric dose screening not possible)');
  const { allergies, recorded } = normalizeAllergyList((patient as any).allergies);
  const homeMedications = medicationsFromRecord((patient as any).current_medications);

  let activePrescriptionMedications: ActivePatientMedication[] = [];
  try {
    const active = await loadActivePrescriptionMedications(patientId, (patient as any).hospital_id, options);
    activePrescriptionMedications = active.medications;
    gaps.push(...active.gaps);
  } catch {
    gaps.push('existing prescriptions could not be loaded');
  }

  return {
    patientId,
    hospitalId: (patient as any).hospital_id,
    ...(age ? { ageYears: age.ageYears, ageMonths: age.ageMonths } : {}),
    gender: mapGender((patient as any).gender),
    allergies,
    allergyStatusUnknown: !recorded,
    homeMedications,
    activePrescriptionMedications,
    gaps,
  };
}
