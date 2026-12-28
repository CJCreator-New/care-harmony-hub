/**
 * Audit Log Viewer Component
 * Admin-only dashboard for viewing and filtering activity logs
 * Supports pagination, filtering, sorting, and CSV export for compliance
 */

import { useState } from 'react';
import { format } from 'date-fns';
import { usePermissions } from '@/hooks/usePermissions';
import {
  useActivityLogsPaginated,
  useActivityLogFilterOptions,
  ActivityLogFilterParams,
} from '@/hooks/useActivityLogsPaginated';
import { downloadLogsAsCSV, generateCSVWithMetadata } from '@/utils/auditLogExport';
import { useAuth } from '@/contexts/AuthContext';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { DataError } from '@/components/common/DataStatus';
import { DataExportTool } from '@/components/audit/DataExportTool';
import { codeToWords, detailsText, STACKED_ON_PHONE } from '@/components/audit/auditFormat';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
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
import { Pagination } from '@/components/ui/pagination';
import { AlertCircle, Download, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';

/** Radix Select throws on an empty-string item value, so "all" uses a sentinel. */
const ALL_OPTION = '__all__';

export interface AuditLogViewerProps {
  pageSize?: number;
  showUserAgent?: boolean;
}

/**
 * Main Audit Log Viewer Component
 * Displays activity logs in a paginated, filterable table
 */
export function AuditLogViewer({ pageSize = 50, showUserAgent = false }: AuditLogViewerProps) {
  // FUNC-17: usePermissions() has no `hasPermission`; calling it crashed the page.
  const { can } = usePermissions();
  const { hospital, profile } = useAuth();

  const hasAuditPermission = can('audit-logs');

  // Filter state
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<ActivityLogFilterParams>({
    page,
    pageSize,
    sortBy: 'created_at',
    sortOrder: 'desc',
  });

  // Date range state
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // Query data
  const { data, isLoading, error, refetch } = useActivityLogsPaginated(filters, hasAuditPermission);

  const { data: filterOptions, isLoading: isLoadingFilters } =
    useActivityLogFilterOptions(hasAuditPermission);

  // Handle filter changes
  const handleFilterChange = (key: keyof ActivityLogFilterParams, value: any) => {
    setPage(1);
    setFilters((prev) => ({
      ...prev,
      [key]: value,
      page: 1,
    }));
  };

  // Handle date range filter
  const handleDateRangeChange = (start: string, end: string) => {
    setStartDate(start);
    setEndDate(end);

    const filters: ActivityLogFilterParams = {
      page: 1,
      pageSize,
      sortBy: 'created_at',
      sortOrder: 'desc',
    };

    if (start) {
      filters.startDate = new Date(start);
    }
    if (end) {
      filters.endDate = new Date(end);
    }

    setFilters(filters);
    setPage(1);
  };

  // Handle pagination
  const handlePageChange = (newPage: number) => {
    setPage(newPage);
    setFilters((prev) => ({
      ...prev,
      page: newPage,
    }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Handle CSV export
  const handleExport = () => {
    if (!data?.logs || data.logs.length === 0) {
      toast.error('No logs to export');
      return;
    }

    try {
      const csv = generateCSVWithMetadata(
        data.logs,
        `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim(),
        hospital?.name,
        {
          filename: `audit_logs_${hospital?.id}_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.csv`,
          includeDetails: true,
          includeUserAgent: showUserAgent,
          sanitizePHI: false, // Audit logs can include sensitive data for admins
        }
      );

      downloadLogsAsCSV(data.logs, {
        filename: `audit_logs_${hospital?.id}_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.csv`,
      });

      toast.success(`Exported ${data.logs.length} audit log entries`, {
        duration: 5000,
      });
    } catch (err) {
      toast.error(`Export failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  };

  // Handle refresh
  const handleRefresh = () => {
    refetch();
    toast.success('Audit logs refreshed', { duration: 3000 });
  };

  const logs = data?.logs ?? [];
  const isFiltered = Boolean(
    filters.searchQuery ||
    filters.actionType ||
    filters.entityType ||
    filters.userId ||
    startDate ||
    endDate
  );

  if (!hasAuditPermission) {
    return (
      <p className="flex items-center gap-2">
        <AlertCircle aria-hidden="true" className="h-5 w-5 shrink-0" />
        You do not have permission to view audit logs.
      </p>
    );
  }

  const selectFilter = (
    key: 'actionType' | 'entityType' | 'userId',
    label: string,
    allLabel: string,
    options: Array<{ value: string; label: string }>
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`audit-${key}`}>{label}</Label>
      <Select
        value={filters[key] ?? ALL_OPTION}
        onValueChange={(value) => handleFilterChange(key, value === ALL_OPTION ? undefined : value)}
      >
        <SelectTrigger id={`audit-${key}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_OPTION}>{allLabel}</SelectItem>
          {isLoadingFilters ? (
            <SelectItem value="loading" disabled>
              Loading...
            </SelectItem>
          ) : (
            options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
    </div>
  );

  const codeOptions = (codes: string[] | undefined) =>
    (codes ?? []).map((code) => ({ value: code, label: codeToWords(code) }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs"
        description={
          !isLoading && !error && data
            ? `${data.total} ${data.total === 1 ? 'entry' : 'entries'}${isFiltered ? ' match' : ''}`
            : undefined
        }
        descriptionPending={isLoading}
        actions={
          <>
            <Button variant="outline" onClick={handleRefresh} disabled={isLoading}>
              <RefreshCw aria-hidden="true" />
              Refresh
            </Button>
            <Button
              variant="outline"
              onClick={handleExport}
              disabled={isLoading || !data?.logs || data.logs.length === 0}
            >
              <Download aria-hidden="true" />
              Export CSV
            </Button>
          </>
        }
      />

      <section aria-labelledby="audit-filters" className="space-y-3">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
          <h2 id="audit-filters" className="text-base font-semibold">
            Filters
          </h2>
          {isFiltered && (
            <Button variant="ghost" size="sm" onClick={() => handleDateRangeChange('', '')}>
              Clear all
            </Button>
          )}
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="audit-search">Search</Label>
            <Input
              id="audit-search"
              type="search"
              placeholder="Action or entity"
              value={filters.searchQuery ?? ''}
              onChange={(e) => handleFilterChange('searchQuery', e.target.value)}
            />
          </div>
          {selectFilter(
            'actionType',
            'Action',
            'All actions',
            codeOptions(filterOptions?.actionTypes)
          )}
          {selectFilter(
            'entityType',
            'Entity',
            'All entities',
            codeOptions(filterOptions?.entityTypes)
          )}
          {selectFilter(
            'userId',
            'User',
            'All users',
            (filterOptions?.userIds ?? []).map((user) => ({
              value: user.id,
              label: user.name || user.email,
            }))
          )}
          <div className="space-y-1.5">
            <Label htmlFor="audit-start">From</Label>
            <Input
              id="audit-start"
              type="date"
              value={startDate}
              onChange={(e) => handleDateRangeChange(e.target.value, endDate)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-end">To</Label>
            <Input
              id="audit-end"
              type="date"
              value={endDate}
              onChange={(e) => handleDateRangeChange(startDate, e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-sort">Order</Label>
            <Select
              value={`${filters.sortBy}-${filters.sortOrder}`}
              onValueChange={(value) => {
                const [sortBy, sortOrder] = value.split('-');
                handleFilterChange('sortBy', sortBy);
                handleFilterChange('sortOrder', sortOrder);
              }}
            >
              <SelectTrigger id="audit-sort">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="created_at-desc">Newest first</SelectItem>
                <SelectItem value="created_at-asc">Oldest first</SelectItem>
                <SelectItem value="action_type-asc">Action, A to Z</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </section>

      {error ? (
        <DataError resource="the audit log" onRetry={() => void refetch()} />
      ) : (
        <div className="surface overflow-hidden">
          <Table scrollLabel="Audit log" className={STACKED_ON_PHONE}>
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Details</TableHead>
                {showUserAgent && <TableHead>IP address</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 10 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={6}>
                      {/* The height of a loaded row, so nothing below moves when the entries arrive. */}
                      <Skeleton className="h-32 w-full md:h-9" />
                    </TableCell>
                  </TableRow>
                ))
              ) : logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground md:py-8">
                    {isFiltered ? 'No entries match these choices' : 'No audit entries yet'}
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((log) => {
                  const name = [log.user?.first_name, log.user?.last_name]
                    .filter(Boolean)
                    .join(' ');
                  const details = detailsText(log.details);
                  return (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
                        {format(new Date(log.created_at), 'd MMM yyyy, HH:mm:ss')}
                      </TableCell>
                      <TableCell className="[overflow-wrap:anywhere]">
                        <p className="font-medium">{name || 'Name not on record'}</p>
                        <p className="text-xs text-muted-foreground">
                          {log.user?.email ?? log.user_id}
                        </p>
                      </TableCell>
                      <TableCell>{codeToWords(log.action_type)}</TableCell>
                      <TableCell>
                        {log.entity_type && codeToWords(log.entity_type)}
                        {log.entity_id && (
                          <span
                            className="identifier block text-xs text-muted-foreground"
                            title={log.entity_id}
                          >
                            {log.entity_id.substring(0, 8)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-xs text-xs text-muted-foreground">
                        <span className="line-clamp-2 [overflow-wrap:anywhere]" title={details}>
                          {details || '—'}
                        </span>
                      </TableCell>
                      {showUserAgent && (
                        <TableCell className="identifier text-xs text-muted-foreground">
                          {log.ip_address}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {data && data.pageCount > 1 && (
        <>
          <Pagination
            currentPage={page - 1}
            totalPages={data.pageCount}
            onPageChange={(p) => handlePageChange(p + 1)}
            onPrevious={() => page > 1 && handlePageChange(page - 1)}
            onNext={() => page < data.pageCount && handlePageChange(page + 1)}
            pageSize={pageSize}
            totalCount={data.total}
          />
          <p className="text-sm text-muted-foreground">The export holds this page only.</p>
        </>
      )}

      <DataExportTool />
    </div>
  );
}

/** Route page: renders inside the app shell so navigation stays available (FUNC-17). */
export default function AuditLogViewerPage() {
  return (
    <DashboardLayout>
      <AuditLogViewer />
    </DashboardLayout>
  );
}
