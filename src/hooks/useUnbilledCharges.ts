import { subDays } from 'date-fns';
import { useQuery } from '@tanstack/react-query';

import { fullName } from '@/components/patients/patientFormat';
import { useAuth } from '@/contexts/AuthContext';
import { NOW_OR_NEVER } from '@/hooks/useBilling';
import { supabase } from '@/integrations/supabase/client';
import type { UserRole } from '@/types/auth';

type Source = 'lab' | 'medication' | 'consultation';

/** Work done for a patient that is on no invoice. */
export interface UnbilledCharge {
  /** Id of the lab order, prescription item or consultation. */
  id: string;
  source: Source;
  description: string;
  /** `null`: the record does not say how many. */
  quantity: number | null;
  /** `null`: the app holds no price for it. */
  unitPrice: number | null;
  date: string;
  /** The test has a result, the medicine was handed over, the consultation has ended. */
  isDone: boolean;
  /** An older invoice that names the same thing without a link to this record. */
  maybeOn?: string;
}

const DAYS_BACK = 90;

/**
 * Who may read lab orders, prescriptions and consultations. Anyone else gets an empty answer
 * without an error, which must not be shown as "nothing to bill".
 */
const MAY_READ_WORK: UserRole[] = ['admin', 'doctor', 'nurse'];

const RESOURCES: Record<Source, string> = {
  lab: 'lab tests',
  medication: 'medicines',
  consultation: 'consultations',
};

// The client does not know the foreign keys and types a many-to-one embed as a list. It is one object.
interface MedicineRow {
  id: string;
  medication_name: string;
  dosage: string | null;
  quantity: number | null;
  is_dispensed: boolean | null;
  created_at: string;
  medication: { unit_price: number | null } | null;
  prescription: { status: string };
}
interface VisitRow {
  id: string;
  completed_at: string | null;
  created_at: string;
  doctor: { first_name: string; last_name: string } | null;
}

async function readLabOrders(hospitalId: string, patientId: string, since: string) {
  const { data, error } = await supabase
    .from('lab_orders')
    .select('id, test_name, status, created_at')
    .eq('hospital_id', hospitalId)
    .eq('patient_id', patientId)
    .neq('status', 'cancelled')
    .gte('created_at', since)
    .order('created_at');
  if (error) throw error;
  return data.map((order): UnbilledCharge => ({
    id: order.id,
    source: 'lab',
    description: order.test_name,
    quantity: 1,
    unitPrice: null,
    date: order.created_at,
    isDone: order.status === 'completed',
  }));
}

async function readMedicines(hospitalId: string, patientId: string, since: string) {
  const { data, error } = await supabase
    .from('prescription_items')
    .select(
      'id, medication_name, dosage, quantity, is_dispensed, created_at, medication:medications(unit_price), prescription:prescriptions!inner(patient_id, status)'
    )
    .eq('hospital_id', hospitalId)
    .eq('prescription.patient_id', patientId)
    .neq('prescription.status', 'cancelled')
    .gte('created_at', since)
    .order('created_at');
  if (error) throw error;
  return (data as unknown as MedicineRow[]).map((item): UnbilledCharge => ({
    id: item.id,
    source: 'medication',
    description: [item.medication_name, item.dosage].filter(Boolean).join(' '),
    quantity: item.quantity,
    unitPrice: item.medication?.unit_price ?? null,
    date: item.created_at,
    isDone: !!item.is_dispensed || item.prescription.status === 'dispensed',
  }));
}

async function readConsultations(hospitalId: string, patientId: string, since: string) {
  const { data, error } = await supabase
    .from('consultations')
    .select(
      'id, completed_at, created_at, doctor:profiles!consultations_doctor_id_fkey(first_name, last_name)'
    )
    .eq('hospital_id', hospitalId)
    .eq('patient_id', patientId)
    .eq('status', 'completed')
    .gte('created_at', since)
    .order('created_at');
  if (error) throw error;
  return (data as unknown as VisitRow[]).map((visit): UnbilledCharge => ({
    id: visit.id,
    source: 'consultation',
    description: visit.doctor
      ? `Consultation, Dr ${fullName(visit.doctor).replace(/^Dr\.?\s+/i, '')}`
      : 'Consultation',
    quantity: 1,
    unitPrice: null,
    date: visit.completed_at ?? visit.created_at,
    isDone: true,
  }));
}

/** What is on the invoices of this patient that count. */
async function readBilled(hospitalId: string, patientId: string) {
  const { data, error } = await supabase
    .from('invoices')
    .select(
      'invoice_number, consultation_id, created_at, items:invoice_items(id, description, item_type)'
    )
    .eq('hospital_id', hospitalId)
    .eq('patient_id', patientId)
    .neq('status', 'cancelled');
  if (error) throw error;
  return data;
}

type Billed = Awaited<ReturnType<typeof readBilled>>;

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Items from before the id of an item was the id of the work can only be compared by name. A match
 * is shown to the cashier to decide on; it never hides a charge.
 */
function findByName(charge: UnbilledCharge, billed: Billed, known: Set<string>) {
  const day = charge.date.slice(0, 10);
  const name = charge.source === 'consultation' ? 'consultation' : plain(charge.description);
  return billed.find(
    (invoice) =>
      invoice.created_at.slice(0, 10) >= day &&
      invoice.items.some((item) => !known.has(item.id) && plain(item.description).includes(name))
  )?.invoice_number;
}

/**
 * Lab tests, medicines and consultations of the last 90 days that are on no invoice.
 *
 * `isHidden`: this person may not read that work, so nothing is known about it.
 * Fails as a whole when the invoices cannot be read: without them, everything looks unbilled. A
 * list that cannot be read is named in `failed`, so nobody takes a short list for a full one.
 */
export function useUnbilledCharges(patientId: string | null | undefined) {
  const { hospital, roles } = useAuth();
  const mayRead = roles.some((role) => MAY_READ_WORK.includes(role));

  return useQuery({
    queryKey: ['unbilled-charges', hospital?.id, patientId, mayRead],
    queryFn: async () => {
      if (!mayRead) return { charges: [], failed: [], isHidden: true };
      const ids = [hospital!.id, patientId!] as const;
      const since = subDays(new Date(), DAYS_BACK).toISOString();
      const billed = await readBilled(...ids);
      const reads = await Promise.allSettled([
        readLabOrders(...ids, since),
        readMedicines(...ids, since),
        readConsultations(...ids, since),
      ]);
      const sources = Object.keys(RESOURCES) as Source[];
      const failed = sources.filter((_, i) => reads[i].status === 'rejected');
      const found = reads.flatMap((read) => (read.status === 'fulfilled' ? read.value : []));

      const known = new Set(found.map((charge) => charge.id));
      const onInvoice = new Set(
        billed.flatMap((invoice) => [invoice.consultation_id, ...invoice.items.map((i) => i.id)])
      );
      return {
        charges: found
          .filter((charge) => !onInvoice.has(charge.id))
          .map((charge) => ({ ...charge, maybeOn: findByName(charge, billed, known) })),
        failed: failed.map((source) => RESOURCES[source]),
        isHidden: false,
      };
    },
    enabled: !!hospital?.id && !!patientId,
    // Read when an invoice is being made: an older answer could offer what was billed since.
    staleTime: 0,
    ...NOW_OR_NEVER,
  });
}
