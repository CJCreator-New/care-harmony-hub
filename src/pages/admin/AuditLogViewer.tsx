import { useState } from 'react';
import { format } from 'date-fns';
import { Download, RefreshCw } from 'lucide-react';

import {
  codeToWords,
  detailsText,
  personName,
  STACKED_ON_PHONE,
} from '@/components/audit/auditFormat';
import { DataExportTool } from '@/components/audit/DataExportTool';
import { DataError } from '@/components/common/DataStatus';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import {
  readAllActivityLogs,
  useActivityLogFilterOptions,
  useActivityLogsPaginated,
  type ActivityLogFilters,
} from '@/hooks/useActivityLogsPaginated';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { usePermissions } from '@/hooks/usePermissions';
import { auditLogCsv } from '@/utils/auditLogExport';
import { recordActivity } from '@/utils/auditLogQueue';
import { downloadCsv } from '@/utils/csv';

/** Radix Select throws on an empty item value, so "all" has a value of its own. */
const ALL = '__all__';
const NO_FILTERS: ActivityLogFilters = { sortBy: 'created_at', sortOrder: 'desc' };

/** Who did what in this hospital. Only an admin can read it. */
export function AuditLogViewer({ pageSize = 50 }: { pageSize?: number }) {
  const { can } = usePermissions();
  const { hospital, user } = useAuth();
  const mayRead = can('audit-logs');

  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<ActivityLogFilters>(NO_FILTERS);
  const [isExporting, setIsExporting] = useState(false);
  const [exported, setExported] = useState<{ failed: boolean; text: string } | null>(null);
  const searchQuery = useDebouncedValue(chosen.searchQuery, 300);
  const filters = { ...chosen, searchQuery };

  const { data, isLoading, isError, isFetching, refetch } = useActivityLogsPaginated(
    filters,
    page,
    pageSize,
    mayRead
  );
  const options = useActivityLogFilterOptions(mayRead);

  if (!mayRead) return <p>You do not have permission to view the audit log.</p>;

  const change = (changes: Partial<ActivityLogFilters>) => {
    setPage(1);
    setExported(null);
    setChosen((before) => ({ ...before, ...changes }));
  };
  const toPage = (next: number) => {
    setPage(next);
    window.scrollTo({ top: 0 });
  };

  const exportAll = async () => {
    if (!hospital || !user) return;
    setIsExporting(true);
    setExported(null);
    try {
      const logs = await readAllActivityLogs(hospital.id, filters);
      const outcome = await recordActivity({
        user_id: user.id,
        hospital_id: hospital.id,
        action_type: 'data_export',
        entity_type: 'activity_logs',
        details: { exportType: 'activity_logs', recordCount: logs.length, exportFormat: 'CSV' },
      });
      if (outcome !== 'saved') throw new Error('The export could not be recorded.');
      downloadCsv(`audit-log-${format(new Date(), 'yyyy-MM-dd-HHmm')}.csv`, auditLogCsv(logs));
      setExported({
        failed: false,
        text: `${logs.length} ${logs.length === 1 ? 'entry' : 'entries'} exported`,
      });
    } catch {
      setExported({ failed: true, text: 'The export failed and no file was made. Try again.' });
    } finally {
      setIsExporting(false);
    }
  };

  const logs = data?.logs ?? [];
  const isFiltered = Boolean(
    chosen.searchQuery ||
    chosen.actionType ||
    chosen.entityType ||
    chosen.userId ||
    chosen.from ||
    chosen.to
  );

  const choice = (
    key: 'actionType' | 'entityType' | 'userId',
    label: string,
    allLabel: string,
    items: { value: string; label: string }[]
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`audit-${key}`}>{label}</Label>
      <Select
        value={chosen[key] ?? ALL}
        onValueChange={(value) => change({ [key]: value === ALL ? undefined : value })}
      >
        <SelectTrigger id={`audit-${key}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  const codes = (values: string[] | undefined) =>
    (values ?? []).map((value) => ({ value, label: codeToWords(value) }));

  return (
    <div className="load-in-order space-y-6">
      <PageHeader
        title="Audit log"
        description={
          data && !isError
            ? `${data.total} ${data.total === 1 ? 'entry' : 'entries'}${isFiltered ? ' match' : ''}`
            : undefined
        }
        descriptionPending={isLoading}
        actions={
          <>
            <Button variant="outline" onClick={() => void refetch()} loading={isFetching}>
              <RefreshCw aria-hidden="true" />
              Refresh
            </Button>
            <Button
              variant="outline"
              onClick={() => void exportAll()}
              disabled={isError || !data?.total}
              loading={isExporting}
            >
              <Download aria-hidden="true" />
              {isFiltered ? 'Export these entries' : 'Export all entries'}
            </Button>
          </>
        }
      />
      {exported && (
        <p
          role={exported.failed ? 'alert' : 'status'}
          className={exported.failed ? 'text-sm text-destructive' : 'text-sm'}
        >
          {exported.text}
        </p>
      )}

      <section aria-labelledby="audit-filters" className="space-y-3">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
          <h2 id="audit-filters" className="text-base font-semibold">
            Filters
          </h2>
          {isFiltered && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setPage(1);
                setChosen(NO_FILTERS);
              }}
            >
              Clear all
            </Button>
          )}
        </div>
        {options.isError && (
          <DataError resource="the choices of the filters" onRetry={() => void options.refetch()} />
        )}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="audit-search">Search</Label>
            <Input
              id="audit-search"
              type="search"
              placeholder="Action or entity"
              value={chosen.searchQuery ?? ''}
              onChange={(event) => change({ searchQuery: event.target.value })}
            />
          </div>
          {choice('actionType', 'Action', 'All actions', codes(options.data?.actionTypes))}
          {choice('entityType', 'Entity', 'All entities', codes(options.data?.entityTypes))}
          {choice(
            'userId',
            'User',
            'All users',
            (options.data?.users ?? []).map(({ id, name }) => ({ value: id, label: name }))
          )}
          <div className="space-y-1.5">
            <Label htmlFor="audit-start">From</Label>
            <Input
              id="audit-start"
              type="date"
              max={chosen.to}
              value={chosen.from ?? ''}
              onChange={(event) => change({ from: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-end">To</Label>
            <Input
              id="audit-end"
              type="date"
              min={chosen.from}
              value={chosen.to ?? ''}
              onChange={(event) => change({ to: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-sort">Order</Label>
            <Select
              value={`${chosen.sortBy}-${chosen.sortOrder}`}
              onValueChange={(value) => {
                const [sortBy, sortOrder] = value.split('-') as [
                  ActivityLogFilters['sortBy'],
                  ActivityLogFilters['sortOrder'],
                ];
                change({ sortBy, sortOrder });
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

      {isError ? (
        <DataError resource="the audit log" onRetry={() => void refetch()} />
      ) : (
        <div className="surface overflow-hidden">
          <Table scrollLabel="Audit log" className={STACKED_ON_PHONE}>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 10 }, (_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={5}>
                      {/* The height of a loaded row, so nothing below moves when the entries arrive. */}
                      <Skeleton className="h-32 w-full md:h-9" />
                    </TableCell>
                  </TableRow>
                ))
              ) : logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground md:py-8">
                    {isFiltered ? 'No entries match these choices' : 'No audit entries yet'}
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((log) => {
                  const details = detailsText(log.details);
                  return (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
                        {format(new Date(log.created_at), 'd MMM yyyy, HH:mm:ss')}
                      </TableCell>
                      <TableCell className="[overflow-wrap:anywhere]">
                        <p className="font-medium">{personName(log.user)}</p>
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
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {data && data.pageCount > 1 && (
        <Pagination
          currentPage={page - 1}
          totalPages={data.pageCount}
          onPageChange={(next) => toPage(next + 1)}
          onPrevious={() => toPage(page - 1)}
          onNext={() => toPage(page + 1)}
          pageSize={pageSize}
          totalCount={data.total}
        />
      )}

      <DataExportTool />
    </div>
  );
}

export default function AuditLogViewerPage() {
  return (
    <DashboardLayout>
      <AuditLogViewer />
    </DashboardLayout>
  );
}
