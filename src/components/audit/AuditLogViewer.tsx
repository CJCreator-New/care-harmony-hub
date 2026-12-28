import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { usePaginatedQuery } from '@/hooks/usePaginatedQuery';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { codeToWords, detailsText, STACKED_ON_PHONE } from '@/components/audit/auditFormat';
import { Pagination } from '@/components/ui/pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { AlertTriangle, Download, ScrollText } from 'lucide-react';
import { format } from 'date-fns';
import { sanitizeForLog } from '@/utils/sanitize';

interface AuditLog {
  id: string;
  user_id: string;
  hospital_id: string | null;
  action_type: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  ip_address: string | null;
  user_agent: string | null;
  severity: string | null;
  created_at: string;
  user_email?: string;
}

const actionTypeLabels: Record<string, string> = {
  login: 'Login',
  logout: 'Logout',
  patient_create: 'Patient Created',
  patient_view: 'Patient Viewed',
  patient_update: 'Patient Updated',
  prescription_create: 'Prescription Created',
  lab_result_view: 'Lab Result Viewed',
  appointment_create: 'Appointment Created',
  billing_create: 'Bill Created',
  security_event: 'Security Event',
};

const severityVariants: Record<string, 'secondary' | 'warning' | 'destructive'> = {
  warning: 'warning',
  error: 'destructive',
  critical: 'destructive',
};

/** Phone numbers, emails and similar are masked on this page. */
const maskedDetails = (log: AuditLog) => sanitizeForLog(detailsText(log.details));

export function AuditLogViewer() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');

  const filters = {
    hospital_id: profile?.hospital_id,
    ...(actionFilter !== 'all' && { action_type: actionFilter }),
    ...(severityFilter !== 'all' && { severity: severityFilter }),
  };

  const {
    data: auditLogsRaw,
    count,
    totalPages,
    currentPage,
    pageSize,
    isLoading,
    error,
    nextPage,
    prevPage,
    goToPage,
  } = usePaginatedQuery({
    table: 'activity_logs',
    select: '*',
    filters,
    orderBy: { column: 'created_at', ascending: false },
    pageSize: 50,
  });

  const auditLogs = auditLogsRaw as unknown as AuditLog[];

  const filteredLogs = auditLogs.filter((log) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      log.user_email?.toLowerCase().includes(query) ||
      log.action_type?.toLowerCase().includes(query) ||
      log.entity_type?.toLowerCase().includes(query) ||
      JSON.stringify(log.details || {})
        .toLowerCase()
        .includes(query)
    );
  });

  const exportAuditLogs = async () => {
    const csvContent = [
      ['Timestamp', 'User', 'Action', 'Entity', 'Severity', 'IP Address', 'Details'].join(','),
      ...filteredLogs.map((log) =>
        [
          format(new Date(log.created_at), 'yyyy-MM-dd HH:mm:ss'),
          log.user_email || 'System',
          actionTypeLabels[log.action_type] || log.action_type,
          log.entity_type || '',
          log.severity || 'info',
          log.ip_address || '',
          JSON.stringify(log.details || {}).replace(/"/g, '""'),
        ].join(',')
      ),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-logs-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isFiltered = Boolean(searchQuery) || actionFilter !== 'all' || severityFilter !== 'all';
  const clearFilters = () => {
    setSearchQuery('');
    setActionFilter('all');
    setSeverityFilter('all');
  };

  return (
    <section className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Audit Trail</h2>
        <Button
          variant="outline"
          size="sm"
          onClick={exportAuditLogs}
          disabled={filteredLogs.length === 0}
        >
          <Download aria-hidden="true" />
          Export CSV
        </Button>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="trail-search">Search this page</Label>
          <Input
            id="trail-search"
            type="search"
            placeholder="Search by user, action or details"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="trail-action">Action</Label>
          <Select value={actionFilter} onValueChange={setActionFilter}>
            <SelectTrigger id="trail-action">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All actions</SelectItem>
              <SelectItem value="login">Logins</SelectItem>
              <SelectItem value="patient_view">Patient access</SelectItem>
              <SelectItem value="security_event">Security events</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="trail-severity">Severity</Label>
          <Select value={severityFilter} onValueChange={setSeverityFilter}>
            <SelectTrigger id="trail-severity">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All levels</SelectItem>
              <SelectItem value="info">Info</SelectItem>
              <SelectItem value="warning">Warning</SelectItem>
              <SelectItem value="error">Error</SelectItem>
              <SelectItem value="critical">Critical</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {error ? (
        <DataError
          resource="the audit trail"
          onRetry={() => void queryClient.invalidateQueries({ queryKey: ['activity_logs'] })}
        />
      ) : isLoading ? (
        <div className="surface space-y-3 p-4" role="status" aria-label="Loading the audit trail">
          {['a', 'b', 'c', 'd', 'e'].map((key) => (
            <Skeleton key={key} className="h-8 w-full" />
          ))}
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="surface">
          <EmptyState
            icon={ScrollText}
            title={isFiltered ? 'No entries match these choices' : 'No audit entries yet'}
            action={
              isFiltered && (
                <Button variant="outline" onClick={clearFilters}>
                  Show all entries
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className="surface overflow-hidden">
          <Table scrollLabel="Audit trail" className={STACKED_ON_PHONE}>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>IP address</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredLogs.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
                    {format(new Date(log.created_at), 'd MMM yyyy, HH:mm:ss')}
                  </TableCell>
                  <TableCell className="font-medium [overflow-wrap:anywhere]">
                    {log.user_email ||
                      (log.user_id ? (
                        <span title={log.user_id}>
                          User <span className="identifier">{log.user_id.slice(0, 8)}</span>
                        </span>
                      ) : (
                        'System'
                      ))}
                  </TableCell>
                  <TableCell>
                    <p>{codeToWords(actionTypeLabels[log.action_type] || log.action_type)}</p>
                    {log.entity_type && (
                      <p className="text-xs text-muted-foreground">
                        {codeToWords(log.entity_type)}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={severityVariants[log.severity ?? 'info'] ?? 'secondary'}>
                      {log.severity === 'critical' && <AlertTriangle aria-hidden="true" />}
                      {codeToWords(log.severity || 'info')}
                    </Badge>
                  </TableCell>
                  <TableCell className="identifier text-xs text-muted-foreground max-md:empty:hidden">
                    {log.ip_address}
                  </TableCell>
                  <TableCell className="max-w-xs text-xs text-muted-foreground">
                    <span
                      className="line-clamp-2 [overflow-wrap:anywhere]"
                      title={maskedDetails(log)}
                    >
                      {maskedDetails(log) || '—'}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {totalPages > 1 && (
            <div className="border-t p-4">
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={goToPage}
                onPrevious={prevPage}
                onNext={nextPage}
                pageSize={pageSize}
                totalCount={count}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
