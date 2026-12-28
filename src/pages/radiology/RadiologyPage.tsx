/**
 * Radiology worklist: safety check, images, preliminary read, final report, and read-back of
 * critical findings.
 */

import { useState } from 'react';
import { format } from 'date-fns';
import { OctagonAlert, PhoneCall, Plus, Scan, Search } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { useQueryFailed } from '@/components/lab/useQueryFailed';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { CreateImagingOrderModal } from '@/components/radiology/CreateImagingOrderModal';
import { DicomViewerModal } from '@/components/radiology/DicomViewerModal';
import { PreScanSafetyModal } from '@/components/radiology/PreScanSafetyModal';
import { RadiologyReportingModal } from '@/components/radiology/RadiologyReportingModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SkeletonTable } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { useRadiologyOrders, type RadiologyOrder } from '@/hooks/useRadiologyOrders';
import {
  evaluateCriticalAlertSla,
  type ImagingModality,
} from '@/lib/clinical/radiologyWorkflowRules';
import { cn } from '@/lib/utils';

type ModalityFilter = ImagingModality | 'all';
type OrderModal = { open: boolean; order: RadiologyOrder | null };

const CLOSED: OrderModal = { open: false, order: null };

const patientName = (order: RadiologyOrder) =>
  order.patient ? `${order.patient.first_name} ${order.patient.last_name}` : 'Name not recorded';

/** Finalised studies go last and urgent ones first. The rest keep the order they arrived in. */
const need = (order: RadiologyOrder) =>
  order.status === 'completed' || order.status === 'cancelled'
    ? 2
    : order.priority === 'urgent' || order.priority === 'high'
      ? 0
      : 1;

function StudyStatus({ order }: { order: RadiologyOrder }) {
  const [label, variant] =
    order.status === 'completed'
      ? (['Finalised', 'success'] as const)
      : order.status === 'cancelled'
        ? (['Cancelled', 'secondary'] as const)
        : order.metadata?.preliminaryRead
          ? (['Preliminary read', 'info'] as const)
          : order.status === 'in_progress'
            ? (['Scanning', 'info'] as const)
            : (['Awaiting safety check', 'secondary'] as const);
  return (
    <span className="flex flex-wrap gap-1">
      {order.is_critical && <Badge variant="destructive">Critical finding</Badge>}
      <Badge variant={variant}>{label}</Badge>
    </span>
  );
}

function Impression({ order }: { order: RadiologyOrder }) {
  const preliminary = order.metadata?.preliminaryRead?.impression;
  // A critical impression is never cut.
  const className = cn('break-words', !order.is_critical && 'line-clamp-3');
  if (order.results?.impression)
    return <span className={className}>{order.results.impression}</span>;
  if (preliminary) return <span className={className}>Preliminary: {preliminary}</span>;
  return <span className="text-muted-foreground">Not read yet</span>;
}

function StudyDetail({ order }: { order: RadiologyOrder }) {
  return (
    <span className="block font-normal text-muted-foreground">
      <span className="identifier block text-xs">
        {order.specimen_barcode || 'Accession pending'}
      </span>
      <span className="block text-xs">
        {format(new Date(order.ordered_at), 'd MMM yyyy, HH:mm')},{' '}
        {order.metadata?.contrastProtocol && order.metadata.contrastProtocol !== 'none'
          ? `contrast: ${order.metadata.contrastProtocol.replace('_', ' ')}`
          : 'no contrast'}
      </span>
    </span>
  );
}

export default function RadiologyPage() {
  const { hospital } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedModality, setSelectedModality] = useState<ModalityFilter>('all');

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [safetyModal, setSafetyModal] = useState(CLOSED);
  const [viewerModal, setViewerModal] = useState(CLOSED);
  const [reportingModal, setReportingModal] = useState(CLOSED);

  const { orders, isLoading: ordersLoading } = useRadiologyOrders(selectedModality);
  // Nothing is read until the hospital is known. That is not an empty worklist.
  const isLoading = ordersLoading || !hospital;
  const { failed: isError, retry } = useQueryFailed([
    'radiology-orders',
    hospital?.id,
    selectedModality,
  ]);

  const filteredOrders = orders
    .filter((order) => {
      const term = searchTerm.toLowerCase();
      return (
        order.test_name.toLowerCase().includes(term) ||
        order.patient?.first_name.toLowerCase().includes(term) ||
        order.patient?.last_name.toLowerCase().includes(term) ||
        order.patient?.mrn.toLowerCase().includes(term) ||
        (order.specimen_barcode && order.specimen_barcode.toLowerCase().includes(term))
      );
    })
    .sort((a, b) => need(a) - need(b));

  const criticalUnnotifiedOrders = orders.filter((o) => o.is_critical && !o.critical_notified_at);

  const awaitingScanCount = orders.filter((o) => o.status === 'ordered').length;
  const inProgressCount = orders.filter((o) => o.status === 'in_progress').length;
  const preliminaryCount = orders.filter(
    (o) => o.metadata?.preliminaryRead && o.status !== 'completed'
  ).length;
  const finalizedCount = orders.filter((o) => o.status === 'completed').length;

  /** The next step is the only strong button of a row. */
  const renderActions = (order: RadiologyOrder) => {
    const forOrder = (
      <span className="sr-only">
        {' '}
        for {order.test_name}, {patientName(order)}
      </span>
    );
    const awaitingSafety = order.status === 'ordered';
    const finalised = order.status === 'completed';
    return (
      <>
        <Button size="sm" variant="ghost" onClick={() => setViewerModal({ open: true, order })}>
          Images
          {forOrder}
        </Button>
        <Button
          size="sm"
          variant={awaitingSafety || finalised ? 'outline' : 'default'}
          onClick={() => setReportingModal({ open: true, order })}
        >
          {finalised
            ? 'View report'
            : order.metadata?.preliminaryRead
              ? 'Finalise report'
              : 'Report'}
          {forOrder}
        </Button>
        {awaitingSafety && (
          <Button size="sm" onClick={() => setSafetyModal({ open: true, order })}>
            Safety check
            {forOrder}
          </Button>
        )}
      </>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Radiology"
          description={
            isError
              ? 'Study counts unavailable'
              : isLoading
                ? 'Counting studies'
                : `${awaitingScanCount} awaiting safety check, ${inProgressCount} scanning, ${preliminaryCount} to finalise, ${finalizedCount} finalised`
          }
          actions={
            <Button
              variant="outline"
              className="h-auto min-h-9 max-w-full whitespace-normal"
              onClick={() => setIsCreateModalOpen(true)}
            >
              <Plus aria-hidden="true" />
              Order imaging study
            </Button>
          }
        />

        <section aria-label="Imaging studies" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl<ModalityFilter>
              label="Modality"
              value={selectedModality}
              onValueChange={setSelectedModality}
              options={[
                { value: 'all', label: 'All' },
                { value: 'xray', label: 'X-ray' },
                { value: 'ct', label: 'CT' },
                { value: 'mri', label: 'MRI' },
                { value: 'ultrasound', label: 'Ultrasound' },
              ]}
            />
            <div className="relative w-full min-w-0 sm:w-auto sm:max-w-md sm:flex-1 sm:basis-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search studies"
                placeholder="Patient, MRN, study or accession"
                className="pl-9"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          {criticalUnnotifiedOrders.length > 0 && (
            <section
              role="alert"
              aria-labelledby="critical-findings-heading"
              className="rounded-xl border border-destructive bg-destructive-subtle text-sm"
            >
              <h2
                id="critical-findings-heading"
                className="flex items-start gap-2 px-4 py-3 text-base font-semibold text-destructive"
              >
                <OctagonAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                Critical radiology finding requiring immediate physician read-back (
                {criticalUnnotifiedOrders.length})
              </h2>
              <ul className="divide-y divide-destructive/30 border-t border-destructive/30">
                {criticalUnnotifiedOrders.map((order) => {
                  const sla = evaluateCriticalAlertSla(order.ordered_at);
                  return (
                    <li
                      key={order.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1 basis-56 break-words">
                        <p className="font-semibold">
                          {order.test_name}, {patientName(order)}{' '}
                          <span className="identifier font-normal">{order.patient?.mrn}</span>
                        </p>
                        <p>Indication: {order.metadata?.clinicalIndication || 'not recorded'}</p>
                      </div>
                      <Badge
                        variant={sla.isBreached ? 'destructive' : 'warning'}
                        className="whitespace-normal"
                      >
                        {sla.statusLabel}
                      </Badge>
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-auto min-h-8 max-w-full whitespace-normal"
                        onClick={() => setReportingModal({ open: true, order })}
                      >
                        <PhoneCall aria-hidden="true" />
                        Document read-back
                        <span className="sr-only">
                          {' '}
                          for {order.test_name}, {patientName(order)}
                        </span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {isError ? (
            <DataError resource="imaging studies" onRetry={retry} />
          ) : isLoading ? (
            <div role="status" aria-label="Loading imaging studies">
              <SkeletonTable rows={6} columns={6} />
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="surface">
              {searchTerm || selectedModality !== 'all' ? (
                <EmptyState
                  icon={Search}
                  title="No studies match"
                  description="No imaging study fits this search and modality."
                  action={
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearchTerm('');
                        setSelectedModality('all');
                      }}
                    >
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={Scan}
                  title="No imaging studies"
                  description="Studies show here as soon as they are ordered."
                />
              )}
            </div>
          ) : (
            <>
              <div className="surface hidden md:block">
                <Table scrollLabel="Imaging studies">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Priority</TableHead>
                      <TableHead>Patient</TableHead>
                      <TableHead>Study</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Impression</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredOrders.map((order) => (
                      <TableRow key={order.id}>
                        <TableCell>
                          <PriorityBadge priority={order.priority} />
                        </TableCell>
                        <TableCell>
                          <span className="font-medium">{patientName(order)}</span>
                          <span className="identifier block text-xs text-muted-foreground">
                            {order.patient?.mrn || 'MRN not recorded'}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className="font-medium">{order.test_name}</span>
                          <StudyDetail order={order} />
                        </TableCell>
                        <TableCell>
                          <StudyStatus order={order} />
                        </TableCell>
                        <TableCell className="min-w-40 max-w-72">
                          <Impression order={order} />
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap justify-end gap-2 min-[87.5rem]:flex-nowrap">
                            {renderActions(order)}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <TableCardList>
                {filteredOrders.map((order) => (
                  <TableCard
                    key={order.id}
                    title={
                      <span className="flex flex-wrap items-start justify-between gap-2">
                        <span className="min-w-0 break-words">
                          {order.test_name}
                          <StudyDetail order={order} />
                        </span>
                        <PriorityBadge priority={order.priority} />
                      </span>
                    }
                    fields={[
                      { label: 'Patient', value: patientName(order) },
                      {
                        label: 'MRN',
                        value: (
                          <span className="identifier">{order.patient?.mrn || 'Not recorded'}</span>
                        ),
                      },
                      { label: 'Status', value: <StudyStatus order={order} /> },
                      { label: 'Impression', value: <Impression order={order} /> },
                    ]}
                    actions={renderActions(order)}
                  />
                ))}
              </TableCardList>
            </>
          )}
        </section>
      </div>

      <CreateImagingOrderModal open={isCreateModalOpen} onOpenChange={setIsCreateModalOpen} />

      <PreScanSafetyModal
        open={safetyModal.open}
        onOpenChange={(open) => setSafetyModal({ open, order: safetyModal.order })}
        order={safetyModal.order}
      />

      <DicomViewerModal
        open={viewerModal.open}
        onOpenChange={(open) => setViewerModal({ open, order: viewerModal.order })}
        order={viewerModal.order}
      />

      <RadiologyReportingModal
        open={reportingModal.open}
        onOpenChange={(open) => setReportingModal({ open, order: reportingModal.order })}
        order={reportingModal.order}
      />
    </DashboardLayout>
  );
}
