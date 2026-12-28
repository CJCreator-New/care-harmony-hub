import { useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';

import { stockProducts } from '@/components/inventory/stock';
import { IMAGING_CATEGORY } from '@/components/lab/labOrder';
import { useAuth } from '@/contexts/AuthContext';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { supabase } from '@/integrations/supabase/client';
import { useSearchPatients } from '@/lib/hooks/patients';
import type { Medication } from '@/lib/hooks/pharmacy';
import { decideRouteAccess } from '@/modules/rbac';
import { sanitizePostgrestFilterValue } from '@/utils/sanitize';

export interface FoundRecord {
  id: string;
  type: 'patient' | 'appointment' | 'prescription' | 'lab' | 'scan' | 'stock';
  title: string;
  detail: string;
  badge?: string;
  href: string;
}

const PER_KIND = 5;
const MIN_LETTERS = 2;

/** The generated types call the joined patient a list; the database returns one row or null. */
const nameOf = (person: unknown) => {
  const { first_name = '', last_name = '' } = (person ?? {}) as Partial<Record<string, string>>;
  return `${first_name} ${last_name}`.trim() || 'Unknown patient';
};

const inWords = (status: string | null) => status?.replace(/_/g, ' ');

/** An order for one of the patients, or, for tests, one with the typed name. */
async function findOrders(hospitalId: string, text: string, patientIds: string[]) {
  const { data, error } = await supabase
    .from('lab_orders')
    .select('id, test_name, test_category, status, patient:patients(first_name, last_name)')
    .eq('hospital_id', hospitalId)
    .or(
      [
        `test_name.ilike.%${text}%`,
        ...(patientIds.length ? [`patient_id.in.(${patientIds.join(',')})`] : []),
      ].join(',')
    )
    .order('created_at', { ascending: false })
    .limit(PER_KIND * 2);
  if (error) throw error;
  return data.map(({ id, test_name, test_category, status, patient }): FoundRecord => {
    const isScan = test_category === IMAGING_CATEGORY;
    return {
      id,
      type: isScan ? 'scan' : 'lab',
      title: nameOf(patient),
      detail: test_name,
      badge: inWords(status),
      href: isScan ? '/radiology' : `/laboratory?id=${id}`,
    };
  });
}

/** Visits from today on. Earlier ones are on the patient's own page. */
async function findVisits(hospitalId: string, patientIds: string[]) {
  const { data, error } = await supabase
    .from('appointments')
    .select(
      'id, scheduled_date, scheduled_time, appointment_type, status, patient:patients(first_name, last_name)'
    )
    .eq('hospital_id', hospitalId)
    .in('patient_id', patientIds)
    .gte('scheduled_date', format(new Date(), 'yyyy-MM-dd'))
    .order('scheduled_date', { ascending: true })
    .order('scheduled_time', { ascending: true })
    .limit(PER_KIND);
  if (error) throw error;
  return data.map((visit): FoundRecord => ({
    id: visit.id,
    type: 'appointment',
    title: nameOf(visit.patient),
    detail: `${format(parseISO(visit.scheduled_date), 'd MMM yyyy')} at ${visit.scheduled_time.slice(0, 5)}, ${visit.appointment_type}`,
    badge: inWords(visit.status),
    href: `/appointments?id=${visit.id}`,
  }));
}

async function findPrescriptions(hospitalId: string, patientIds: string[]) {
  const { data, error } = await supabase
    .from('prescriptions')
    .select(
      'id, status, patient:patients(first_name, last_name), items:prescription_items(medication_name)'
    )
    .eq('hospital_id', hospitalId)
    .in('patient_id', patientIds)
    .order('created_at', { ascending: false })
    .limit(PER_KIND);
  if (error) throw error;
  return data.map(({ id, status, patient, items }): FoundRecord => ({
    id,
    type: 'prescription',
    title: nameOf(patient),
    detail: items.map((item) => item.medication_name).join(', ') || 'No medicines',
    badge: inWords(status),
    href: `/pharmacy?prescription=${id}`,
  }));
}

/** One row per medicine, not per batch. What is out of date does not count as stock. */
async function findStock(hospitalId: string, text: string) {
  const { data, error } = await supabase
    .from('medications')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('is_active', true)
    .or(`name.ilike.%${text}%,generic_name.ilike.%${text}%`)
    .order('name', { ascending: true })
    .limit(100);
  if (error) throw error;
  return stockProducts(data as Medication[])
    .slice(0, PER_KIND)
    .map(({ key, batches: [{ name, generic_name }], usable, level }): FoundRecord => {
      const units = `${usable.toLocaleString('en-IN')} in stock`;
      return {
        id: key,
        type: 'stock',
        title: name,
        detail: generic_name ? `${generic_name}, ${units}` : units,
        badge: { out: 'out of stock', low: 'low', ok: undefined }[level],
        href: '/inventory',
      };
    });
}

/**
 * Finds records by patient (name, MRN or phone), by test and by medicine. The database does the
 * search, so it covers all records. A kind is left out when the person may not open its page.
 */
export function useRecordSearch(query: string) {
  const { hospital, primaryRole } = useAuth();
  const typed = query.trim();
  const term = useDebouncedValue(typed, 250);
  const isLongEnough = term.length >= MIN_LETTERS;
  const mayOpen = (page: string) => decideRouteAccess(page, primaryRole).allowed;
  const kinds = {
    patients: mayOpen('/patients/sample'),
    visits: mayOpen('/appointments'),
    prescriptions: mayOpen('/pharmacy'),
    lab: mayOpen('/laboratory'),
    scans: mayOpen('/radiology'),
    stock: mayOpen('/inventory'),
  };
  const isStaff = Object.values(kinds).some(Boolean);

  const patients = useSearchPatients(isStaff && isLongEnough ? term : '');
  const ids = patients.data?.slice(0, 20).map(({ id }) => id);

  const others = useQuery({
    queryKey: ['record-search', hospital?.id, primaryRole, term, ids],
    enabled: !!hospital?.id && isStaff && isLongEnough && !!ids,
    staleTime: 30_000,
    queryFn: async () => {
      const text = sanitizePostgrestFilterValue(term);
      const found = await Promise.all([
        kinds.visits && ids!.length > 0 ? findVisits(hospital!.id, ids!) : [],
        kinds.prescriptions && ids!.length > 0 ? findPrescriptions(hospital!.id, ids!) : [],
        text && (kinds.lab || kinds.scans) ? findOrders(hospital!.id, text, ids!) : [],
        text && kinds.stock ? findStock(hospital!.id, text) : [],
      ]);
      return found
        .flat()
        .filter(({ type }) => (type === 'lab' ? kinds.lab : type === 'scan' ? kinds.scans : true));
    },
  });

  const records: FoundRecord[] =
    typed.length < MIN_LETTERS
      ? []
      : [
          ...(kinds.patients ? (patients.data ?? []) : [])
            .slice(0, PER_KIND)
            .map(({ id, first_name, last_name, mrn, phone }) => ({
              id,
              type: 'patient' as const,
              title: nameOf({ first_name, last_name }),
              detail: [mrn, phone].filter(Boolean).join(', '),
              href: `/patients/${id}`,
            })),
          ...(others.data ?? []),
        ];

  return {
    records,
    isSearching:
      isStaff &&
      typed.length >= MIN_LETTERS &&
      (typed !== term || patients.isFetching || others.isFetching),
    hasFailed: patients.isError || others.isError,
  };
}
