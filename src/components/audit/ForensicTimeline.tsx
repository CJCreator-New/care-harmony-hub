import { Fragment, useId, useState } from 'react';
import { usePrescriptionAmendmentChain } from '@/hooks/useForensicQueries';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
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
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { Label } from '@/components/ui/label';
import { STACKED_ON_PHONE } from '@/components/audit/auditFormat';
import { ChevronDown, ChevronUp, Download } from 'lucide-react';
import { format } from 'date-fns';
import { sanitizeHtml } from '@/utils/sanitize';

/**
 * Phase 2B: Forensic Timeline Component
 *
 * Read-only forensic amendment chain viewer showing:
 * - Event time (UTC)
 * - Action type (CREATE, APPROVE, AMEND, etc.)
 * - Actor (role, email)
 * - Changes (before/after state for measurable fields)
 * - Change reason & justification
 *
 * Features:
 * - Role-based visibility (doctor sees own amendments, admin sees all)
 * - Expandable details for each amendment
 * - Date range filter
 * - CSV export
 */

export interface ForensicTimelineProps {
  /** Prescription ID to show amendment chain for */
  prescriptionId: string;
  /** Show only amendments by current user (doctor view) */
  showOwnOnly?: boolean;
}

interface ExpandedRows {
  [key: string]: boolean;
}

const actionTypeLabels: Record<string, string> = {
  CREATE: 'Created',
  APPROVE: 'Approved',
  REJECT: 'Rejected',
  DISPENSE: 'Dispensed',
  AMEND: 'Amended',
  REVERSAL: 'Reversed',
  VERIFY: 'Verified',
  PENDING: 'Pending',
};

export function ForensicTimeline({ prescriptionId, showOwnOnly = false }: ForensicTimelineProps) {
  const { session } = useAuth();
  const roleFilterId = useId();
  const {
    data: amendmentChain = [],
    isLoading,
    error,
    refetch,
  } = usePrescriptionAmendmentChain(prescriptionId);

  const [expandedRows, setExpandedRows] = useState<ExpandedRows>({});
  const [roleFilter, setRoleFilter] = useState<string>('all');

  // Filter by role if applicable
  const filteredChain = amendmentChain.filter((record) => {
    if (roleFilter !== 'all' && record.actor_role !== roleFilter) {
      return false;
    }
    if (showOwnOnly && record.actor_email !== session?.user?.email) {
      return false;
    }
    return true;
  });

  // Toggle row expansion
  const toggleExpand = (auditId: string) => {
    setExpandedRows((prev) => ({
      ...prev,
      [auditId]: !prev[auditId],
    }));
  };

  // Export to CSV
  const handleExport = () => {
    const headers = [
      'Sequence',
      'Date/Time (UTC)',
      'Action',
      'Actor Role',
      'Actor Email',
      'Dosage Before',
      'Dosage After',
      'Quantity Before',
      'Quantity After',
      'Change Reason',
      'Amendment Justification',
    ];

    const rows = filteredChain.map((record) => [
      record.sequence_number,
      record.event_time,
      record.action_type,
      record.actor_role,
      record.actor_email,
      record.dosage_before || '',
      record.dosage_after || '',
      record.quantity_before || '',
      record.quantity_after || '',
      record.change_reason || '',
      record.amendment_justification || '',
    ]);

    // Create CSV content
    const csvContent = [
      headers.join(','),
      ...rows.map((row) =>
        row
          .map((cell) => {
            // Escape quotes and wrap in quotes if contains comma
            const cellStr = String(cell || '');
            return cellStr.includes(',') ? `"${cellStr.replace(/"/g, '""')}"` : cellStr;
          })
          .join(',')
      ),
    ].join('\n');

    // Download
    const element = document.createElement('a');
    element.setAttribute('href', `data:text/csv;charset=utf-8,${encodeURIComponent(csvContent)}`);
    element.setAttribute(
      'download',
      `prescription_${prescriptionId.slice(0, 8)}_audit_trail_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.csv`
    );
    element.style.display = 'none';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  // Get unique roles for filter
  const uniqueRoles = Array.from(new Set(amendmentChain.map((r) => r.actor_role))).sort();

  const showRole = (role: string) => role.charAt(0).toUpperCase() + role.slice(1);
  const change = (before: unknown, after: unknown, unit = '') => (
    <>
      {String(before)}
      {unit} to{' '}
      <strong className="font-semibold">
        {String(after)}
        {unit}
      </strong>
    </>
  );

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">
          Amendment timeline{' '}
          <span className="identifier font-normal text-muted-foreground">
            Rx {prescriptionId.slice(0, 8)}
          </span>
        </h3>
        <Button
          variant="outline"
          size="sm"
          onClick={handleExport}
          disabled={filteredChain.length === 0}
        >
          <Download aria-hidden="true" />
          Export CSV
        </Button>
      </div>

      {uniqueRoles.length > 1 && (
        <div className="max-w-48 space-y-1.5">
          <Label htmlFor={roleFilterId}>Role</Label>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger id={roleFilterId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All roles</SelectItem>
              {uniqueRoles.map((role) => (
                <SelectItem key={role} value={role}>
                  {showRole(role)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3" role="status" aria-label="Loading the amendment timeline">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : error ? (
        <DataError resource="the amendment timeline" onRetry={() => void refetch()} />
      ) : filteredChain.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">
          {amendmentChain.length > 0
            ? 'No amendments match this view'
            : 'No amendments found for this prescription'}
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <Table scrollLabel="Amendment timeline" className={STACKED_ON_PHONE}>
            <TableHeader>
              <TableRow>
                <TableHead>No.</TableHead>
                <TableHead>Date and time</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Person</TableHead>
                <TableHead>Dosage</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>
                  <span className="sr-only">Details</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredChain.map((record) => {
                const isOpen = Boolean(expandedRows[record.audit_id]);
                return (
                  <Fragment key={record.audit_id}>
                    <TableRow>
                      <TableCell className="tabular-nums text-muted-foreground">
                        <span className="md:hidden">Entry </span>
                        {record.sequence_number}
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {format(new Date(record.event_time), 'd MMM yyyy, HH:mm:ss')}
                      </TableCell>
                      <TableCell className="font-medium">
                        {actionTypeLabels[record.action_type] || record.action_type}
                      </TableCell>
                      <TableCell className="[overflow-wrap:anywhere]">
                        {sanitizeHtml(record.actor_email)}
                        <span className="block text-xs text-muted-foreground">
                          {showRole(record.actor_role)}
                        </span>
                      </TableCell>
                      <TableCell>
                        {record.dosage_before && record.dosage_after
                          ? change(record.dosage_before, record.dosage_after)
                          : 'No change'}
                      </TableCell>
                      <TableCell className="max-w-xs break-words">
                        {record.change_reason || 'No reason recorded'}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleExpand(record.audit_id)}
                          aria-expanded={isOpen}
                          aria-label={`${isOpen ? 'Hide' : 'Show'} details of entry ${record.sequence_number}`}
                        >
                          Details
                          {isOpen ? (
                            <ChevronUp aria-hidden="true" />
                          ) : (
                            <ChevronDown aria-hidden="true" />
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                    {isOpen && (
                      <TableRow className="bg-muted">
                        <TableCell colSpan={7}>
                          <dl className="space-y-2">
                            {record.quantity_before && record.quantity_after && (
                              <div>
                                <dt className="text-xs text-muted-foreground">Quantity</dt>
                                <dd>
                                  {change(record.quantity_before, record.quantity_after, ' units')}
                                </dd>
                              </div>
                            )}
                            {record.amendment_justification && (
                              <div>
                                <dt className="text-xs text-muted-foreground">
                                  Clinical justification
                                </dt>
                                <dd className="break-words">
                                  {sanitizeHtml(record.amendment_justification)}
                                </dd>
                              </div>
                            )}
                            <div>
                              <dt className="text-xs text-muted-foreground">Audit ID</dt>
                              <dd className="identifier [overflow-wrap:anywhere]">
                                {record.audit_id}
                              </dd>
                            </div>
                          </dl>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {!isLoading && !error && (
        <p className="text-xs text-muted-foreground">
          Showing {filteredChain.length} of {amendmentChain.length}{' '}
          {amendmentChain.length === 1 ? 'record' : 'records'}. All entries are immutable and
          cryptographically linked.
        </p>
      )}
    </section>
  );
}
