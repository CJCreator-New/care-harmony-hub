import { useQueries } from '@tanstack/react-query';

import { IMAGING_CATEGORY, NOT_IMAGING, OPEN_STATUSES } from '@/components/lab/labOrder';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { UserRole } from '@/modules/rbac';

export interface WaitingOrders {
  name: string;
  /** Who has to act. */
  team: UserRole;
  /** Where they do it. */
  path: string;
  count?: number;
  /** When the one that has waited longest was made. */
  since?: string;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

/**
 * Orders that one team made and another has to act on. `readers` are the roles whose rows the database
 * returns: anyone else would get no rows and no error, and "0 waiting" would be untrue for them.
 */
const KINDS: (Pick<WaitingOrders, 'name' | 'team' | 'path'> & {
  table: 'lab_orders' | 'prescriptions' | 'invoices';
  statuses: string[];
  /** Scans and samples are in one table, and each has its own line. */
  scans?: boolean;
  readers: UserRole[];
})[] = [
  {
    name: 'Samples to collect',
    team: 'lab_technician',
    path: '/laboratory',
    table: 'lab_orders',
    statuses: ['pending'],
    scans: false,
    readers: ['admin', 'doctor', 'nurse', 'lab_technician'],
  },
  {
    name: 'Tests to finish',
    team: 'lab_technician',
    path: '/laboratory',
    table: 'lab_orders',
    statuses: ['sample_collected', 'in_progress'],
    scans: false,
    readers: ['admin', 'doctor', 'nurse', 'lab_technician'],
  },
  {
    name: 'Scans to finish',
    team: 'lab_technician',
    path: '/radiology',
    table: 'lab_orders',
    statuses: OPEN_STATUSES,
    scans: true,
    readers: ['admin', 'doctor', 'nurse', 'lab_technician'],
  },
  {
    name: 'Prescriptions to check',
    team: 'pharmacist',
    path: '/pharmacy',
    table: 'prescriptions',
    statuses: ['pending'],
    readers: ['admin', 'doctor', 'nurse', 'pharmacist'],
  },
  {
    name: 'Pharmacist questions to answer',
    team: 'doctor',
    path: '/dashboard',
    table: 'prescriptions',
    statuses: ['pending_clarification'],
    readers: ['admin', 'doctor', 'nurse', 'pharmacist'],
  },
  {
    name: 'Medicines to give out',
    team: 'pharmacist',
    path: '/pharmacy',
    table: 'prescriptions',
    statuses: ['verified', 'partially_dispensed'],
    readers: ['admin', 'doctor', 'nurse', 'pharmacist'],
  },
  {
    name: 'Bills to pay',
    team: 'receptionist',
    path: '/billing',
    table: 'invoices',
    statuses: ['pending', 'partial'],
    readers: ['admin', 'receptionist'],
  },
];

/** How many orders wait for each team, and since when, for the kinds this role can read. */
export function useWaitingOrders(): WaitingOrders[] {
  const { hospital, primaryRole } = useAuth();
  const kinds = KINDS.filter((kind) => kind.readers.includes(primaryRole as UserRole));

  const results = useQueries({
    queries: kinds.map(({ table, statuses, scans }) => ({
      queryKey: ['waiting-orders', hospital?.id, table, statuses, scans],
      queryFn: async () => {
        // The oldest row and the total, in one request.
        let query = supabase
          .from(table)
          .select('created_at', { count: 'exact' })
          .eq('hospital_id', hospital!.id)
          .in('status', statuses);
        if (scans === true) query = query.eq('test_category', IMAGING_CATEGORY);
        if (scans === false) query = query.or(NOT_IMAGING);
        const { data, count, error } = await query
          .order('created_at', { ascending: true })
          .limit(1);
        if (error) throw error;
        if (count === null) throw new Error('The database did not return a total.');
        return { count, since: (data as { created_at: string }[])[0]?.created_at };
      },
      enabled: !!hospital?.id,
      refetchInterval: 60_000,
    })),
  });

  return kinds.map(({ name, team, path }, index) => ({
    name,
    team,
    path,
    ...results[index].data,
    isLoading: results[index].isLoading,
    isError: results[index].isError,
    refetch: () => void results[index].refetch(),
  }));
}
