import { useQuery } from '@tanstack/react-query';
import { addDays, isValid } from 'date-fns';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { readEveryRow } from '@/utils/csv';

export interface ActivityLogFilters {
  actionType?: string;
  userId?: string;
  entityType?: string;
  /** A date as the date field gives it, "2026-04-18". It means that whole day on this computer. */
  from?: string;
  to?: string;
  searchQuery?: string;
  sortBy: 'created_at' | 'action_type';
  sortOrder: 'asc' | 'desc';
}

export type ActivityLogRow = Tables<'activity_logs'> & {
  user?: Pick<Tables<'profiles'>, 'first_name' | 'last_name' | 'email'> | null;
};

/** Midnight at the start of the day, by this computer's clock. */
function startOfLocalDay(date: string | undefined): Date | undefined {
  // Without a time, `new Date` would take the date as UTC: 05:30 in the morning in India.
  const start = new Date(`${date}T00:00:00`);
  return date && isValid(start) ? start : undefined;
}

function matching(hospitalId: string, filters: ActivityLogFilters, count?: 'exact') {
  let query = supabase
    .from('activity_logs')
    .select('*, user:profiles!activity_logs_user_id_profiles_fkey(first_name, last_name, email)', {
      count,
    })
    .eq('hospital_id', hospitalId);

  if (filters.actionType) query = query.eq('action_type', filters.actionType);
  if (filters.userId) query = query.eq('user_id', filters.userId);
  if (filters.entityType) query = query.eq('entity_type', filters.entityType);

  const from = startOfLocalDay(filters.from);
  if (from) query = query.gte('created_at', from.toISOString());
  const to = startOfLocalDay(filters.to);
  if (to) query = query.lt('created_at', addDays(to, 1).toISOString());

  // "Patient create" on the screen is "patient_create" in the table. The signs that are left out
  // have a meaning in the filter itself.
  const words = filters.searchQuery?.match(/[\p{L}\p{N}]+/gu);
  if (words) {
    const pattern = `%${words.join('%')}%`;
    query = query.or(`action_type.ilike.${pattern},entity_type.ilike.${pattern}`);
  }

  // The id keeps the order fixed between pages when two entries have the same time.
  return query.order(filters.sortBy, { ascending: filters.sortOrder === 'asc' }).order('id');
}

/** One page of the audit log. The first page is 1. */
export function useActivityLogsPaginated(
  filters: ActivityLogFilters,
  page: number,
  pageSize: number,
  enabled = true
) {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['activity-logs-paginated', hospital?.id, filters, page, pageSize],
    queryFn: async () => {
      const first = (page - 1) * pageSize;
      const { data, error, count } = await matching(hospital!.id, filters, 'exact').range(
        first,
        first + pageSize - 1
      );
      if (error) throw error;
      if (count === null) throw new Error('The database did not return a total.');
      const logs: ActivityLogRow[] = data;
      return { logs, total: count, pageCount: Math.ceil(count / pageSize) };
    },
    enabled: enabled && !!hospital?.id,
    staleTime: 60_000,
  });
}

/** Every entry that matches, for the export. Entries written after `until` are left out. */
export function readAllActivityLogs(
  hospitalId: string,
  filters: ActivityLogFilters,
  until = new Date()
): Promise<ActivityLogRow[]> {
  return readEveryRow<ActivityLogRow>((from, to) =>
    matching(hospitalId, filters).lte('created_at', until.toISOString()).range(from, to)
  );
}

const distinct = (values: (string | null)[]) =>
  [...new Set(values.filter((value): value is string => !!value))].sort();

/** The choices of the filters: the kinds of entry in the latest 1,000 entries, and all staff. */
export function useActivityLogFilterOptions(enabled = true) {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['activity-log-filter-options', hospital?.id],
    queryFn: async () => {
      const [entries, people] = await Promise.all([
        supabase
          .from('activity_logs')
          .select('action_type, entity_type')
          .eq('hospital_id', hospital!.id)
          .order('created_at', { ascending: false })
          .limit(1000),
        // activity_logs.user_id is the sign-in id, which is `user_id` of a profile.
        supabase
          .from('profiles')
          .select('user_id, first_name, last_name, email')
          .eq('hospital_id', hospital!.id),
      ]);
      if (entries.error) throw entries.error;
      if (people.error) throw people.error;

      return {
        actionTypes: distinct(entries.data.map((entry) => entry.action_type)),
        entityTypes: distinct(entries.data.map((entry) => entry.entity_type)),
        users: people.data
          .map(({ user_id, first_name, last_name, email }) => ({
            id: user_id,
            name: [first_name, last_name].filter(Boolean).join(' ') || email,
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      };
    },
    enabled: enabled && !!hospital?.id,
    staleTime: 10 * 60_000,
  });
}
