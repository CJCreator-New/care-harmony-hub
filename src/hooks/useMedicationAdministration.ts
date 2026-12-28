import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Tables, TablesInsert } from '@/integrations/supabase/types';
import { useAuth } from '@/contexts/AuthContext';
import {
  administrationBlock,
  isAsNeeded,
  isForLine,
  isGivenStatus,
  isInLastHours,
  MAX_HOURS_BACK,
} from '@/components/nurse/medicationDoseGuard';

/** The prescription statuses after the pharmacist's check. "approved" is an older word for "verified". */
const CHECKED_STATUSES = ['verified', 'approved', 'partially_dispensed', 'dispensed'];
/** Longer than the longest interval the guard knows (a month). */
const LOOK_BACK_DAYS = 32;
const DUPLICATE = '23505';
/** The database refused it: a colleague saved the same dose in the same minute. */
const JUST_RECORDED = '23P01';

export type DosePatient = Pick<
  Tables<'patients'>,
  'id' | 'first_name' | 'last_name' | 'mrn' | 'date_of_birth' | 'gender' | 'allergies'
>;

/** One medicine line of a prescription that a pharmacist has checked. */
export interface DoseOrder {
  /** `prescription_items.id` */
  itemId: string;
  prescriptionId: string;
  patient: DosePatient;
  medicationName: string;
  dosage: string;
  frequency: string;
  instructions: string | null;
  asNeeded: boolean;
  prescriber: { userId: string; name: string } | null;
}

export interface DoseOrders {
  orders: DoseOrder[];
  /** Prescriptions that came back without any medicine line, so nothing of them can be shown. */
  withoutMedicines: number;
}

interface PrescriptionRow {
  id: string;
  patient: DosePatient | null;
  prescriber: { user_id: string; first_name: string; last_name: string } | null;
  items: Tables<'prescription_items'>[] | null;
}

/** Medicines to give, for one patient or for everybody, newest prescription first. */
export function useDoseOrders(patientId: string | null) {
  const { hospital } = useAuth();
  return useQuery({
    queryKey: ['prescriptions', hospital?.id, 'to-give', patientId],
    enabled: !!hospital?.id,
    refetchInterval: 60_000,
    queryFn: async (): Promise<DoseOrders> => {
      let query = supabase
        .from('prescriptions')
        .select(
          `
          id,
          patient:patients(id, first_name, last_name, mrn, date_of_birth, gender, allergies),
          prescriber:profiles!prescriptions_prescribed_by_fkey(user_id, first_name, last_name),
          items:prescription_items(*)
        `
        )
        .eq('hospital_id', hospital!.id)
        .in('status', CHECKED_STATUSES);
      if (patientId) query = query.eq('patient_id', patientId);
      const { data, error } = await query.order('created_at', { ascending: false }).limit(100);
      if (error) throw error;

      const rows = (data ?? []) as unknown as PrescriptionRow[];
      return {
        withoutMedicines: rows.filter((row) => !row.items?.length).length,
        orders: rows.flatMap(({ id, patient, prescriber, items }) =>
          patient
            ? (items ?? []).map((item) => ({
                itemId: item.id,
                prescriptionId: id,
                patient,
                medicationName: item.medication_name,
                dosage: item.dosage,
                frequency: item.frequency,
                instructions: item.instructions,
                asNeeded: isAsNeeded(item),
                prescriber: prescriber && {
                  userId: prescriber.user_id,
                  name: `Dr ${prescriber.first_name} ${prescriber.last_name}`.trim(),
                },
              }))
            : []
        ),
      };
    },
  });
}

export type Administration = Tables<'medication_administrations'> & {
  patient: Pick<DosePatient, 'id' | 'first_name' | 'last_name' | 'mrn' | 'allergies'> | null;
  nurse: { first_name: string; last_name: string } | null;
};

/** What was given, held, refused and reassessed in the last month, newest first. */
export function useAdministrations(patientId: string | null) {
  const { hospital } = useAuth();
  return useQuery({
    queryKey: ['medication-administrations', hospital?.id, patientId],
    enabled: !!hospital?.id,
    refetchInterval: 60_000,
    queryFn: async (): Promise<Administration[]> => {
      const since = new Date(Date.now() - LOOK_BACK_DAYS * 24 * 60 * 60 * 1000).toISOString();
      let query = supabase
        .from('medication_administrations')
        .select(
          `
          *,
          patient:patients(id, first_name, last_name, mrn, allergies),
          nurse:profiles!medication_administrations_administered_by_fkey(first_name, last_name)
        `
        )
        .eq('hospital_id', hospital!.id)
        .gte('administered_at', since);
      if (patientId) query = query.eq('patient_id', patientId);
      const { data, error } = await query
        .order('administered_at', { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as unknown as Administration[];
    },
  });
}

export interface DoseRecord {
  /** Made when the dialog opens, so that trying again after a failure cannot record two doses. */
  id: string;
  order: Pick<
    DoseOrder,
    'itemId' | 'prescriptionId' | 'medicationName' | 'dosage' | 'frequency' | 'instructions'
  > & { patient: { id: string } };
  /** The words the table was made for, and "reassessed": how an as-needed dose worked. */
  status: 'given' | 'held' | 'refused' | 'reassessed';
  /** When it was given, for a dose that is written down later. Now, when left out. */
  givenAt?: Date;
  route?: string | null;
  witnessId?: string | null;
  notes?: string | null;
}

/** A reason that the nurse can act on. Nothing was recorded. */
export class DoseNotRecordedError extends Error {}

const clock = (date: Date) =>
  date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

/**
 * Records one dose. Before "given", the last doses of this line are read again, because another
 * nurse may have given it a minute ago. If that check cannot be made, nothing is recorded.
 */
export function useRecordDose() {
  const { hospital, profile } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, order, status, givenAt, route, witnessId, notes }: DoseRecord) => {
      if (!hospital?.id || !profile?.id)
        throw new DoseNotRecordedError('Your profile has not loaded. Sign in again.');
      const now = new Date();
      const time = givenAt ?? now;
      if (!isInLastHours(time, now))
        throw new DoseNotRecordedError(
          `The time given must be in the last ${MAX_HOURS_BACK} hours, and not later than now.`
        );

      if (status === 'given') {
        const { data, error } = await supabase
          .from('medication_administrations')
          .select(
            'id, prescription_id, prescription_item_id, medication_name, status, administered_at'
          )
          .eq('patient_id', order.patient.id)
          .eq('prescription_id', order.prescriptionId)
          .in('status', ['given', 'administered'])
          .order('administered_at', { ascending: false })
          .limit(50);
        if (error)
          throw new DoseNotRecordedError(
            'The app could not check whether this dose was given already. Check the connection and try again.'
          );
        if (data?.some((record) => record.id === id)) return;
        const block = administrationBlock({
          ...order,
          prescriptionItemId: order.itemId,
          administrations: data ?? [],
          now: time,
        });
        if (givenAt && block.tooCloseTo)
          throw new DoseNotRecordedError(
            `A dose of this order is on the record for ${clock(block.tooCloseTo)}, which is too close to the time you gave. If the patient had both, call the doctor now.`
          );
        if (block.blocked && block.lastGivenAt)
          throw new DoseNotRecordedError(
            `This dose was given already, on ${clock(block.lastGivenAt)}. ${
              block.nextDueAt
                ? `The next one is due on ${clock(block.nextDueAt)}.`
                : 'The order is for one dose only.'
            }`
          );
      }

      const row: TablesInsert<'medication_administrations'> = {
        id,
        hospital_id: hospital.id,
        patient_id: order.patient.id,
        prescription_id: order.prescriptionId,
        prescription_item_id: order.itemId,
        medication_name: order.medicationName,
        dosage: order.dosage,
        route: route ?? null,
        administered_by: profile.id,
        administered_at: time.toISOString(),
        witness_id: witnessId ?? null,
        status,
        notes: notes?.trim() || null,
      };
      const { error } = await supabase.from('medication_administrations').insert(row);
      if (error?.code === JUST_RECORDED)
        throw new DoseNotRecordedError(
          'A colleague recorded this dose a moment ago. Look at History before you give anything.'
        );
      if (error && error.code !== DUPLICATE) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['medication-administrations'] }),
  });
}

/** Why nothing was recorded, in words for the nurse. */
export const doseProblem = (error: unknown) =>
  error instanceof DoseNotRecordedError
    ? `Not recorded. ${error.message}`
    : 'Not recorded. Your entries are still here: check the connection and try again.';

/** Tells the doctor who prescribed it that a dose was not given. False when they have no notice. */
export function useTellPrescriber() {
  const { hospital, profile } = useAuth();
  return useCallback(
    async (order: DoseOrder, status: 'held' | 'refused', reason: string): Promise<boolean> => {
      if (!hospital?.id || !order.prescriber) return false;
      const patient = `${order.patient.first_name} ${order.patient.last_name}`;
      const notice: TablesInsert<'notifications'> = {
        hospital_id: hospital.id,
        recipient_id: order.prescriber.userId,
        sender_id: profile?.user_id ?? null,
        type: 'alert',
        category: 'clinical',
        priority: 'high',
        title: `Dose ${status}: ${patient}`,
        message: `${order.medicationName} ${order.dosage} was ${
          status === 'refused' ? 'refused by the patient' : 'held by the nurse'
        }. ${reason}`,
        action_url: `/patients/${order.patient.id}`,
        metadata: { event: `dose.${status}`, patient_id: order.patient.id },
      };
      try {
        const { error } = await supabase.from('notifications').insert(notice);
        return !error;
      } catch {
        return false;
      }
    },
    [hospital?.id, profile?.user_id]
  );
}

/**
 * The as-needed dose of this line that nobody has reassessed yet, within a day. The live table
 * lets nurses add rows but not change them, so a reassessment is a row of its own.
 */
export function doseToReassess(
  administrations: readonly Administration[],
  order: Pick<DoseOrder, 'itemId' | 'prescriptionId' | 'medicationName'>,
  now: Date
): Administration | null {
  const latest = administrations
    .filter(
      (record) =>
        (isGivenStatus(record.status) || record.status === 'reassessed') &&
        isForLine(record, { ...order, prescriptionItemId: order.itemId })
    )
    .sort((a, b) => b.administered_at.localeCompare(a.administered_at))[0];
  if (!latest || latest.status === 'reassessed') return null;
  const hours = (now.getTime() - new Date(latest.administered_at).getTime()) / 3_600_000;
  return hours < 24 ? latest : null;
}
