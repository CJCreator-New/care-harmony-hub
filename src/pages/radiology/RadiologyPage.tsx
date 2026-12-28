import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Plus, Scan, Search } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { needsReadBack } from '@/components/lab/labOrder';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ageAndSex, fullName } from '@/components/patients/patientFormat';
import { SearchField } from '@/components/patients/SearchField';
import { CreateImagingOrderModal } from '@/components/radiology/CreateImagingOrderModal';
import { imagingOf, MODALITY_LABEL, optionsOf, reportOf } from '@/components/radiology/imaging';
import { ImagesModal } from '@/components/radiology/ImagesModal';
import { PreScanSafetyModal } from '@/components/radiology/PreScanSafetyModal';
import { RadiologyReportingModal } from '@/components/radiology/RadiologyReportingModal';
import { MinutesSinceResult, ReadBackDialog } from '@/components/radiology/ReadBackDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { usePermissions } from '@/hooks/usePermissions';
import {
  FINISHED_STUDIES_LIMIT,
  useImagingDocuments,
  useRadiologyOrders,
  type RadiologyOrder,
} from '@/hooks/useRadiologyOrders';
import type { ImagingModality } from '@/lib/clinical/radiologyWorkflowRules';
import { cn } from '@/lib/utils';

type Step = 'safety' | 'report' | 'read-back' | 'images';

const nameOf = ({ patient }: RadiologyOrder) => (patient ? fullName(patient) : 'Name not recorded');

const isFinished = ({ status }: RadiologyOrder) => status === 'completed' || status === 'cancelled';

function StudyStatus({ order }: { order: RadiologyOrder }) {
  const [label, variant] =
    order.status === 'completed'
      ? (['Reported', 'success'] as const)
      : order.status === 'cancelled'
        ? (['Cancelled', 'secondary'] as const)
        : imagingOf(order).preliminaryRead
          ? (['First impression only', 'info'] as const)
          : order.status === 'pending'
            ? (['To check', 'secondary'] as const)
            : (['To report', 'info'] as const);
  return (
    <span className="flex flex-wrap gap-1">
      {order.is_critical && <Badge variant="destructive">Critical finding</Badge>}
      {needsReadBack(order) && <MinutesSinceResult order={order} />}
      <Badge variant={variant}>{label}</Badge>
    </span>
  );
}

function Impression({ order }: { order: RadiologyOrder }) {
  const text =
    reportOf(order)?.impression ??
    imagingOf(order).preliminaryRead?.impression ??
    (isFinished(order) ? order.result_notes : null);
  if (!text) return <span className="text-muted-foreground">Not read yet</span>;
  // A critical impression is never cut.
  return <span className={cn('break-words', !order.is_critical && 'line-clamp-3')}>{text}</span>;
}

function Study({ order }: { order: RadiologyOrder }) {
  const { accession, clinicalIndication } = imagingOf(order);
  return (
    <>
      <span className="block break-words font-medium">{order.test_name}</span>
      <span className="block break-words text-muted-foreground">
        {clinicalIndication ?? (isFinished(order) ? null : order.result_notes)}
      </span>
      <span className="block text-muted-foreground">
        {format(parseISO(order.created_at), 'd MMM yyyy, HH:mm')}
        {accession && (
          <>
            , <span className="identifier">{accession}</span>
          </>
        )}
      </span>
    </>
  );
}

function PatientLine({ order: { patient } }: { order: RadiologyOrder }) {
  return (
    <span className="block break-words text-muted-foreground">
      <span className="identifier">{patient?.mrn ?? 'MRN not recorded'}</span>
      {patient && ` ${ageAndSex(patient.date_of_birth, patient.gender)}`}
    </span>
  );
}

const count = (orders: RadiologyOrder[]) => {
  const waiting = orders.filter(({ status }) => status === 'pending').length;
  const toReport = orders.filter((order) => !isFinished(order)).length - waiting;
  return `${waiting} to check, ${toReport} to report`;
};

/** Every word has to match: the patient, the MRN, the study or the accession number. */
const matches = (order: RadiologyOrder, words: string[]) => {
  const text = [nameOf(order), order.patient?.mrn, order.test_name, imagingOf(order).accession]
    .join(' ')
    .toLowerCase();
  return words.every((word) => text.includes(word));
};

export default function RadiologyPage() {
  const { roles } = useAuth();
  const canWrite = usePermissions().can('lab:write');
  // The database lets nobody else order a scan.
  const canOrder = roles.includes('doctor');

  const [search, setSearch] = useState('');
  const [modality, setModality] = useState<ImagingModality | 'all'>('all');
  const [isOrdering, setIsOrdering] = useState(false);
  const [current, setCurrent] = useState<{ step: Step; order: RadiologyOrder } | null>(null);

  const studies = useRadiologyOrders();
  const orders = studies.data ?? [];
  const files = useImagingDocuments(orders.map(({ patient_id }) => patient_id));
  const filesOf = (order: RadiologyOrder) =>
    (files.data ?? []).filter(({ patient_id }) => patient_id === order.patient_id);

  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = orders.filter(
    (order) =>
      matches(order, words) && (modality === 'all' || imagingOf(order).modality === modality)
  );
  const isFiltered = words.length > 0 || modality !== 'all';
  const finished = orders.filter(isFinished).length;

  const close = () => setCurrent(null);
  const orderAt = (step: Step) => (current?.step === step ? current.order : null);

  const renderActions = (order: RadiologyOrder) => {
    const action = (step: Step, label: string, variant: 'outline' | 'ghost' = 'outline') => (
      <Button
        key={step}
        size="sm"
        variant={variant}
        onClick={() => setCurrent({ step, order })}
        aria-label={`${label}: ${order.test_name}, ${nameOf(order)}`}
      >
        {label}
      </Button>
    );
    const isOpen = !isFinished(order);
    // A failed read is not the same as no images: the dialog says so and tries again.
    const hasImages = !!imagingOf(order).studyLink || filesOf(order).length > 0 || files.isError;
    return (
      <>
        {canWrite && needsReadBack(order) && action('read-back', 'Record read-back')}
        {canWrite && order.status === 'pending' && action('safety', 'Safety check')}
        {canWrite && isOpen && order.status !== 'pending' && action('report', 'Write report')}
        {order.status === 'completed' && action('report', 'View report', 'ghost')}
        {hasImages && action('images', 'Images', 'ghost')}
      </>
    );
  };

  const renderList = () => {
    if (studies.isError && !studies.data)
      return <DataError resource="scans" onRetry={() => void studies.refetch()} />;
    if (!studies.data)
      return (
        <div role="status" aria-label="Loading scans">
          <SkeletonTable rows={6} columns={5} />
        </div>
      );
    if (shown.length === 0)
      return (
        <div className="surface">
          {isFiltered ? (
            <EmptyState
              icon={Search}
              title="No scan matches"
              description="Check the spelling, or show every type of scan."
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch('');
                    setModality('all');
                  }}
                >
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Scan}
              title="No scans ordered"
              description="A scan shows here as soon as a doctor orders it."
            />
          )}
        </div>
      );
    return (
      <>
        <div className="surface hidden md:block">
          <Table scrollLabel="Scans">
            <TableHeader>
              <TableRow>
                <TableHead>Priority</TableHead>
                <TableHead>Patient</TableHead>
                <TableHead>Scan</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Impression</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((order) => (
                <TableRow key={order.id}>
                  <TableCell>
                    <PriorityBadge priority={order.priority} />
                  </TableCell>
                  <TableCell>
                    <span className="block break-words font-medium">{nameOf(order)}</span>
                    <PatientLine order={order} />
                  </TableCell>
                  <TableCell className="max-w-72">
                    <Study order={order} />
                  </TableCell>
                  <TableCell>
                    <StudyStatus order={order} />
                  </TableCell>
                  <TableCell className="min-w-40 max-w-72">
                    <Impression order={order} />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap justify-end gap-2">{renderActions(order)}</div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <TableCardList>
          {shown.map((order) => (
            <TableCard
              key={order.id}
              title={
                <span className="flex flex-wrap items-start justify-between gap-2">
                  <span className="min-w-0 break-words">
                    {nameOf(order)}
                    <span className="block text-sm font-normal">
                      <PatientLine order={order} />
                    </span>
                  </span>
                  <PriorityBadge priority={order.priority} />
                </span>
              }
              fields={[
                { label: 'Scan', value: <Study order={order} /> },
                { label: 'Status', value: <StudyStatus order={order} /> },
                { label: 'Impression', value: <Impression order={order} /> },
              ]}
              actions={renderActions(order)}
            />
          ))}
        </TableCardList>
        {finished >= FINISHED_STUDIES_LIMIT && (
          <p className="text-sm text-muted-foreground">
            Only the {FINISHED_STUDIES_LIMIT} newest finished scans are shown.
          </p>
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
            studies.data
              ? count(orders)
              : studies.isError
                ? 'Scans could not be counted'
                : undefined
          }
          descriptionPending={!studies.data && !studies.isError}
          actions={
            canOrder && (
              <Button onClick={() => setIsOrdering(true)}>
                <Plus aria-hidden="true" />
                Order a scan
              </Button>
            )
          }
        />

        <section aria-label="Scans" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <SearchField
              label="Search scans"
              placeholder="Patient, MRN, scan or accession"
              className="w-full sm:max-w-md sm:flex-1"
              value={search}
              onChange={setSearch}
            />
            <Select
              value={modality}
              onValueChange={(value) => setModality(value as ImagingModality | 'all')}
            >
              <SelectTrigger aria-label="Type of scan" className="w-full sm:w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Every type of scan</SelectItem>
                {optionsOf(MODALITY_LABEL).map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {renderList()}
        </section>
      </div>

      <CreateImagingOrderModal open={isOrdering} onOpenChange={setIsOrdering} />
      <PreScanSafetyModal order={orderAt('safety')} onClose={close} />
      <RadiologyReportingModal
        order={orderAt('report')}
        onClose={close}
        onCritical={(order) => setCurrent({ step: 'read-back', order })}
      />
      <ReadBackDialog order={orderAt('read-back')} onClose={close} />
      <ImagesModal
        order={orderAt('images')}
        onClose={close}
        documents={current ? filesOf(current.order) : []}
        documentsFailed={files.isError}
        onRetry={() => void files.refetch()}
      />
    </DashboardLayout>
  );
}
