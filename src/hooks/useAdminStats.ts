import { useQuery } from '@tanstack/react-query';
import { format, startOfDay } from 'date-fns';

import { minutesWaited } from '@/components/queue/waitTime';
import { useAuth } from '@/contexts/AuthContext';
import { useActiveQueue } from '@/hooks/useQueue';
import { useWaitingOrders } from '@/hooks/useWaitingOrders';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { useDischarges, waitsFor } from '@/modules/discharge-pipeline';

const REFRESH_MS = 60_000;

/** From this many minutes after check-in, a patient who is not with a doctor waits too long. */
export const LONG_WAIT_MINUTES = 60;

type Visit = Pick<
  Tables<'patient_queue'>,
  'department' | 'status' | 'check_in_time' | 'service_start_time'
>;

export interface DepartmentToday {
  name: string;
  patients: number;
  completed: number;
  /** Whole minutes from check-in to the start of the visit. Null when nobody has been seen. */
  averageWait: number | null;
}

function averageWait(visits: Visit[]): number | null {
  const waits = visits.flatMap(({ check_in_time, service_start_time }) => {
    if (!service_start_time) return [];
    const minutes = (Date.parse(service_start_time) - Date.parse(check_in_time)) / 60_000;
    return minutes >= 0 ? [minutes] : [];
  });
  return waits.length === 0
    ? null
    : Math.round(waits.reduce((sum, minutes) => sum + minutes, 0) / waits.length);
}

function byDepartment(visits: Visit[]): DepartmentToday[] {
  const groups = new Map<string, Visit[]>();
  for (const visit of visits) {
    const name = visit.department || 'No department';
    groups.set(name, [...(groups.get(name) ?? []), visit]);
  }
  return [...groups]
    .map(([name, group]) => ({
      name,
      patients: group.length,
      completed: group.filter((visit) => visit.status === 'completed').length,
      averageWait: averageWait(group),
    }))
    .sort((a, b) => b.patients - a.patients || a.name.localeCompare(b.name));
}

/** What has happened today, by the clock of this computer. Every figure is counted from its rows. */
export function useAdminStats() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['admin-stats', hospital?.id],
    queryFn: async () => {
      const now = new Date();
      const midnight = startOfDay(now).toISOString();
      const [appointments, queue, payments, unpaid] = await Promise.all([
        supabase
          .from('appointments')
          .select('status')
          .eq('hospital_id', hospital!.id)
          .eq('scheduled_date', format(now, 'yyyy-MM-dd')),
        supabase
          .from('patient_queue')
          .select('department, status, check_in_time, service_start_time')
          .eq('hospital_id', hospital!.id)
          .gte('check_in_time', midnight),
        supabase
          .from('payments')
          .select('amount')
          .eq('hospital_id', hospital!.id)
          .gte('payment_date', midnight),
        supabase
          .from('invoices')
          .select('id', { count: 'exact', head: true })
          .eq('hospital_id', hospital!.id)
          .in('status', ['pending', 'partial']),
      ]);

      // A failed read must not look like a real 0.
      for (const { error } of [appointments, queue, payments, unpaid]) if (error) throw error;
      if (unpaid.count === null) throw new Error('The database did not return a total.');

      const booked: Pick<Tables<'appointments'>, 'status'>[] = appointments.data ?? [];
      const visits: Visit[] = queue.data ?? [];
      const received: Pick<Tables<'payments'>, 'amount'>[] = payments.data ?? [];
      const inStatus = (status: string) => booked.filter((row) => row.status === status).length;
      return {
        appointments: booked.length,
        completed: inStatus('completed'),
        cancelled: inStatus('cancelled'),
        checkedIn: visits.length,
        inService: visits.filter((visit) => visit.status === 'in_service').length,
        averageWait: averageWait(visits),
        collected: received.reduce((sum, { amount }) => sum + Number(amount), 0),
        unpaidBills: unpaid.count,
        departments: byDepartment(visits),
      };
    },
    enabled: !!hospital?.id,
    refetchInterval: REFRESH_MS,
  });
}

export interface AttentionItem {
  /** Names the figure when it could not be loaded, for example "critical results". */
  resource: string;
  path: string;
  /** Someone can come to harm. */
  isUrgent?: boolean;
  /** Undefined until it has loaded. Null when there is nothing to do. */
  text: string | null | undefined;
  /** Since when, for the one that has waited longest. */
  since?: string | null;
  isError: boolean;
  refetch: () => void;
}

const many = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`;
const oldest = (times: (string | undefined)[]) =>
  times.filter((time): time is string => !!time).sort()[0];

/** Work that has waited too long or that nobody else will pick up, the most harmful first. */
export function useAdminAttention(): AttentionItem[] {
  const { hospital } = useAuth();
  const hospitalId = hospital?.id;
  const queue = useActiveQueue();
  const discharges = useDischarges();
  const atPharmacy = useWaitingOrders().filter((order) => order.path === '/pharmacy');

  const critical = useQuery({
    queryKey: ['admin-attention', hospitalId, 'critical'],
    queryFn: async () => {
      const { data, count, error } = await supabase
        .from('lab_orders')
        .select('completed_at', { count: 'exact' })
        .eq('hospital_id', hospitalId!)
        .eq('is_critical', true)
        .neq('status', 'cancelled')
        // As `needsReadBack` in lab/labOrder.ts: only a confirmed read-back closes a critical result.
        .or(
          'results->acknowledgment->>verbalReadBackConfirmed.is.null,' +
            'results->acknowledgment->>verbalReadBackConfirmed.neq.true'
        )
        .order('completed_at', { ascending: true })
        .limit(1);
      if (error) throw error;
      if (count === null) throw new Error('The database did not return a total.');
      const [first]: Pick<Tables<'lab_orders'>, 'completed_at'>[] = data ?? [];
      return { count, since: first?.completed_at };
    },
    enabled: !!hospitalId,
    refetchInterval: REFRESH_MS,
  });

  const stock = useQuery({
    queryKey: ['admin-attention', hospitalId, 'stock'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('medications')
        .select('current_stock, minimum_stock')
        .eq('hospital_id', hospitalId!)
        .eq('is_active', true);
      if (error) throw error;
      const medicines: Pick<Tables<'medications'>, 'current_stock' | 'minimum_stock'>[] =
        data ?? [];
      const inStock = medicines.filter((medicine) => medicine.current_stock > 0);
      return {
        out: medicines.length - inStock.length,
        low: inStock.filter((medicine) => medicine.current_stock <= medicine.minimum_stock).length,
      };
    },
    enabled: !!hospitalId,
    refetchInterval: REFRESH_MS,
  });

  const invitations = useQuery({
    queryKey: ['admin-attention', hospitalId, 'invitations'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('staff_invitations')
        .select('expires_at')
        .eq('hospital_id', hospitalId!)
        .eq('status', 'pending');
      if (error) throw error;
      const open: Pick<Tables<'staff_invitations'>, 'expires_at'>[] = data ?? [];
      return {
        open: open.length,
        expired: open.filter((row) => Date.parse(row.expires_at) <= Date.now()).length,
      };
    },
    enabled: !!hospitalId,
    refetchInterval: REFRESH_MS,
  });

  /** Undefined while loading, null for none, else the sentence. */
  const sentence = (count: number | undefined, text: (count: number) => string) =>
    count === undefined ? undefined : count === 0 ? null : text(count);

  const longWaits = queue.data?.filter(
    (entry) =>
      entry.status !== 'in_service' && minutesWaited(entry.check_in_time) >= LONG_WAIT_MINUTES
  );
  const unpaid = discharges.open?.filter((discharge) => waitsFor(discharge).includes('billing'));

  const items: AttentionItem[] = [
    {
      resource: 'critical results',
      path: '/laboratory',
      isUrgent: true,
      text: sentence(
        critical.data?.count,
        (count) =>
          `${many(count, 'critical result is', 'critical results are')} not acknowledged yet`
      ),
      since: critical.data?.since,
      isError: critical.isError,
      refetch: () => void critical.refetch(),
    },
    {
      resource: 'waiting patients',
      path: '/queue',
      isUrgent: true,
      text: sentence(
        longWaits?.length,
        (count) => `${many(count, 'patient has', 'patients have')} waited an hour or more`
      ),
      since: longWaits && oldest(longWaits.map((entry) => entry.check_in_time)),
      isError: queue.isError,
      refetch: () => void queue.refetch(),
    },
    {
      resource: 'prescriptions',
      path: '/pharmacy',
      text: sentence(
        atPharmacy.some((order) => order.count === undefined)
          ? undefined
          : atPharmacy.reduce((sum, order) => sum + (order.count ?? 0), 0),
        (count) => `${many(count, 'prescription waits', 'prescriptions wait')} at the pharmacy`
      ),
      since: oldest(atPharmacy.map((order) => order.since)),
      isError: atPharmacy.some((order) => order.isError),
      refetch: () => atPharmacy.forEach((order) => order.refetch()),
    },
    {
      resource: 'medicine stock',
      path: '/inventory',
      text: sentence(stock.data && stock.data.out + stock.data.low, () =>
        [
          stock.data!.out &&
            `${many(stock.data!.out, 'medicine is', 'medicines are')} out of stock`,
          stock.data!.low && `${many(stock.data!.low, 'medicine is', 'medicines are')} running low`,
        ]
          .filter(Boolean)
          .join(', ')
      ),
      isError: stock.isError,
      refetch: () => void stock.refetch(),
    },
    {
      resource: 'discharges',
      path: '/workflow/discharge',
      text: sentence(
        unpaid?.length,
        (count) => `${many(count, 'discharge waits', 'discharges wait')} for the bill to be cleared`
      ),
      since: unpaid && oldest(unpaid.map((discharge) => discharge.updated_at)),
      isError: discharges.isError,
      refetch: () => void discharges.refetch(),
    },
    {
      resource: 'staff invitations',
      path: '/settings/staff',
      text: sentence(invitations.data?.open, (count) => {
        const { expired } = invitations.data!;
        const links = expired > 0 ? `, ${many(expired, 'link has', 'links have')} expired` : '';
        return `${many(count, 'staff invitation is', 'staff invitations are')} not accepted yet${links}`;
      }),
      isError: invitations.isError,
      refetch: () => void invitations.refetch(),
    },
  ];
  // Without its database update there can be no discharges, and the discharge page says so.
  return items.filter((item) => item.resource !== 'discharges' || !discharges.isSetupMissing);
}
