import { format } from 'date-fns';

import { personName } from '@/components/audit/auditFormat';
import type { ActivityLogRow } from '@/hooks/useActivityLogsPaginated';
import { toCsv } from '@/utils/csv';

/** The entries as a CSV file, with the same names as on the screen. Times are of this computer. */
export function auditLogCsv(logs: ActivityLogRow[]): string {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return toCsv([
    [
      `Time (${timeZone})`,
      'User',
      'Email',
      'Action',
      'Entity',
      'Entity ID',
      'Details',
      'Previous values',
      'New values',
      'Severity',
      'IP address',
    ],
    ...logs.map((log) => [
      format(new Date(log.created_at), 'yyyy-MM-dd HH:mm:ss'),
      personName(log.user),
      log.user?.email ?? log.user_id,
      log.action_type,
      log.entity_type,
      log.entity_id,
      log.details,
      log.old_values,
      log.new_values,
      log.severity,
      log.ip_address,
    ]),
  ]);
}
