import { useQueries, useQuery } from '@tanstack/react-query';

import { daysBefore, momentsOf, type Period } from '@/components/reports/period';
import {
  bookingReport,
  moneyReport,
  waitReport,
  type Person,
  type WorkDone,
} from '@/components/reports/reportMath';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { readEveryRow } from '@/utils/csv';

const FRESH = { staleTime: 60_000 };

/** What was billed and collected, and the same for as many days before. */
export function useMoneyReport(period: Period) {
  const { hospital } = useAuth();
  return useQuery({
    ...FRESH,
    queryKey: ['reports', hospital?.id, 'money', period.from, period.to],
    enabled: !!hospital?.id,
    queryFn: async () => {
      const { start, end } = momentsOf({ from: daysBefore(period).from, to: period.to });
      const [payments, invoices] = await Promise.all([
        readEveryRow((from, to) =>
          supabase
            .from('payments')
            .select('id, amount, payment_method, payment_date')
            .eq('hospital_id', hospital!.id)
            .gte('payment_date', start)
            .lt('payment_date', end)
            .order('id')
            .range(from, to)
        ),
        readEveryRow((from, to) =>
          supabase
            .from('invoices')
            .select('id, total, paid_amount, status, created_at, payments(amount)')
            .eq('hospital_id', hospital!.id)
            .gte('created_at', start)
            .lt('created_at', end)
            .order('id')
            .range(from, to)
        ),
      ]);
      return moneyReport(payments, invoices, period);
    },
  });
}

/** Visits that a doctor completed, booked or not, and how many in as many days before. */
export function useCompletedVisits(period: Period) {
  const { hospital } = useAuth();
  return useQuery({
    ...FRESH,
    queryKey: ['reports', hospital?.id, 'completed-visits', period.from, period.to],
    enabled: !!hospital?.id,
    queryFn: async () => {
      const [now, before] = await Promise.all(
        [period, daysBefore(period)].map(async (days) => {
          const { start, end } = momentsOf(days);
          const { count, error } = await supabase
            .from('consultations')
            .select('id', { count: 'exact', head: true })
            .eq('hospital_id', hospital!.id)
            .eq('status', 'completed')
            .gte('completed_at', start)
            .lt('completed_at', end);
          if (error) throw error;
          return count ?? 0;
        })
      );
      return { now, before };
    },
  });
}

/** What became of the booked visits. */
export function useBookingReport(period: Period) {
  const { hospital } = useAuth();
  return useQuery({
    ...FRESH,
    queryKey: ['reports', hospital?.id, 'bookings', period.from, period.to],
    enabled: !!hospital?.id,
    queryFn: async () => {
      const bookings = await readEveryRow((from, to) =>
        supabase
          .from('appointments')
          .select('id, scheduled_date, status')
          .eq('hospital_id', hospital!.id)
          .gte('scheduled_date', period.from)
          .lte('scheduled_date', period.to)
          .order('id')
          .range(from, to)
      );
      return bookingReport(bookings, period);
    },
  });
}

/** How long patients waited between check-in and the start of the visit. */
export function useWaitReport(period: Period) {
  const { hospital } = useAuth();
  return useQuery({
    ...FRESH,
    queryKey: ['reports', hospital?.id, 'waits', period.from, period.to],
    enabled: !!hospital?.id,
    queryFn: async () => {
      const { start, end } = momentsOf(period);
      const arrivals = await readEveryRow((from, to) =>
        supabase
          .from('patient_queue')
          .select('id, check_in_time, service_start_time')
          .eq('hospital_id', hospital!.id)
          .gte('check_in_time', start)
          .lt('check_in_time', end)
          .order('id')
          .range(from, to)
      );
      return waitReport(arrivals, period);
    },
  });
}

/** Everybody who works here or did, with their roles. */
function useStaffList() {
  const { hospital } = useAuth();
  return useQuery({
    ...FRESH,
    queryKey: ['reports', hospital?.id, 'staff'],
    enabled: !!hospital?.id,
    queryFn: async (): Promise<Person[]> => {
      const [people, roles] = await Promise.all([
        readEveryRow((from, to) =>
          supabase
            .from('profiles')
            .select('id, user_id, first_name, last_name, is_active')
            .eq('hospital_id', hospital!.id)
            .eq('is_staff', true)
            .order('id')
            .range(from, to)
        ),
        readEveryRow((from, to) =>
          supabase
            .from('user_roles')
            .select('id, user_id, role')
            .eq('hospital_id', hospital!.id)
            .order('id')
            .range(from, to)
        ),
      ]);
      return people.map(({ id, user_id, first_name, last_name, is_active }) => ({
        id,
        user_id,
        name: `${first_name} ${last_name}`.trim() || 'No name on record',
        roles: roles.filter((role) => role.user_id === user_id).map(({ role }) => role),
        isActive: is_active !== false,
      }));
    },
  });
}

interface Reading {
  hospitalId: string;
  start: string;
  end: string;
}
type Read = (reading: Reading) => Promise<(string | null)[]>;

/** One read for each kind of work: who did it, once per record. */
const WORK_READS = {
  'Visits completed': ({ hospitalId, start, end }) =>
    readEveryRow((from, to) =>
      supabase
        .from('consultations')
        .select('id, doctor_id')
        .eq('hospital_id', hospitalId)
        .eq('status', 'completed')
        .gte('completed_at', start)
        .lt('completed_at', end)
        .order('id')
        .range(from, to)
    ).then((rows) => rows.map((row) => row.doctor_id)),
  'Prescriptions written': ({ hospitalId, start, end }) =>
    readEveryRow((from, to) =>
      supabase
        .from('prescriptions')
        .select('id, prescribed_by')
        .eq('hospital_id', hospitalId)
        .neq('status', 'cancelled')
        .gte('created_at', start)
        .lt('created_at', end)
        .order('id')
        .range(from, to)
    ).then((rows) => rows.map((row) => row.prescribed_by)),
  'Tests and scans ordered': ({ hospitalId, start, end }) =>
    readEveryRow((from, to) =>
      supabase
        .from('lab_orders')
        .select('id, ordered_by')
        .eq('hospital_id', hospitalId)
        .neq('status', 'cancelled')
        .gte('ordered_at', start)
        .lt('ordered_at', end)
        .order('id')
        .range(from, to)
    ).then((rows) => rows.map((row) => row.ordered_by)),
  'Vital signs recorded': ({ hospitalId, start, end }) =>
    readEveryRow((from, to) =>
      supabase
        .from('vital_signs')
        .select('id, recorded_by')
        .eq('hospital_id', hospitalId)
        .gte('recorded_at', start)
        .lt('recorded_at', end)
        .order('id')
        .range(from, to)
    ).then((rows) => rows.map((row) => row.recorded_by)),
  'Doses given': ({ hospitalId, start, end }) =>
    readEveryRow((from, to) =>
      supabase
        .from('medication_administrations')
        .select('id, administered_by')
        .eq('hospital_id', hospitalId)
        .in('status', ['given', 'administered'])
        .gte('administered_at', start)
        .lt('administered_at', end)
        .order('id')
        .range(from, to)
    ).then((rows) => rows.map((row) => row.administered_by)),
  'Prescriptions dispensed': ({ hospitalId, start, end }) =>
    readEveryRow((from, to) =>
      supabase
        .from('prescriptions')
        .select('id, dispensed_by')
        .eq('hospital_id', hospitalId)
        .gte('dispensed_at', start)
        .lt('dispensed_at', end)
        .order('id')
        .range(from, to)
    ).then((rows) => rows.map((row) => row.dispensed_by)),
  'Tests and scans finished': ({ hospitalId, start, end }) =>
    readEveryRow((from, to) =>
      supabase
        .from('lab_orders')
        .select('id, processed_by')
        .eq('hospital_id', hospitalId)
        .neq('status', 'cancelled')
        .gte('completed_at', start)
        .lt('completed_at', end)
        .order('id')
        .range(from, to)
    ).then((rows) => rows.map((row) => row.processed_by)),
  'Visits booked': ({ hospitalId, start, end }) =>
    readEveryRow((from, to) =>
      supabase
        .from('appointments')
        .select('id, created_by')
        .eq('hospital_id', hospitalId)
        .gte('created_at', start)
        .lt('created_at', end)
        .order('id')
        .range(from, to)
    ).then((rows) => rows.map((row) => row.created_by)),
  'Payments taken': ({ hospitalId, start, end }) =>
    readEveryRow((from, to) =>
      supabase
        .from('payments')
        .select('id, received_by')
        .eq('hospital_id', hospitalId)
        .gte('payment_date', start)
        .lt('payment_date', end)
        .order('id')
        .range(from, to)
    ).then((rows) => rows.map((row) => row.received_by)),
} satisfies Record<string, Read>;
export type WorkKind = keyof typeof WORK_READS;
const WORK_KINDS = Object.keys(WORK_READS) as WorkKind[];

/** Who recorded what. Each kind of work is its own read, so one that fails leaves the others. */
export function useWorkRecorded(period: Period) {
  const { hospital } = useAuth();
  const staff = useStaffList();
  const reads = useQueries({
    queries: WORK_KINDS.map((kind) => ({
      ...FRESH,
      queryKey: ['reports', hospital?.id, 'work', kind, period.from, period.to],
      enabled: !!hospital?.id,
      queryFn: () => WORK_READS[kind]({ hospitalId: hospital!.id, ...momentsOf(period) }),
    })),
  });

  const done: WorkDone = {};
  // A list from before a failed re-read may be out of date, so it is not shown.
  WORK_KINDS.forEach((kind, index) => {
    done[kind] = reads[index].isError ? undefined : reads[index].data;
  });
  return {
    people: staff.data,
    done,
    isLoading: staff.isPending || reads.some((read) => read.isPending),
    isError: staff.isError,
    failed: WORK_KINDS.filter((_, index) => reads[index].isError),
    retry: () => {
      if (staff.isError) void staff.refetch();
      for (const read of reads) if (read.isError) void read.refetch();
    },
  };
}
