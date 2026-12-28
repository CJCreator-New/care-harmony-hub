import { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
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
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { PageHeader } from '@/components/ui/page-header';
import { SkeletonTable } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { TestTube2, Search, Plus, AlertTriangle, PhoneCall, ShieldCheck } from 'lucide-react';
import {
  useLabOrderStats,
  useUpdateLabOrder,
  useCreateLabOrder,
  LabOrder,
} from '@/hooks/useLabOrders';
import { usePatient } from '@/lib/hooks/patients';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { useClinicalMetrics } from '@/hooks/useClinicalMetrics';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { resolveAuthUserIdByProfileId } from '@/services/identityResolver';
import { format, formatDistanceToNowStrict } from 'date-fns';
import { usePaginatedQuery } from '@/hooks/usePaginatedQuery';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { LAB_ORDER_COLUMNS } from '@/lib/queryColumns';
import { Pagination } from '@/components/ui/pagination';
import { AIResultInterpretation } from '@/components/lab/AIResultInterpretation';
import { CreateLabOrderModal } from '@/components/lab/CreateLabOrderModal';
import { SpecimenCollectionModal } from '@/components/lab/SpecimenCollectionModal';
import { StructuredResultEntryModal } from '@/components/lab/StructuredResultEntryModal';
import { SpecimenRejectionModal } from '@/components/lab/SpecimenRejectionModal';
import { CriticalLabAlertBanner } from '@/components/lab/CriticalLabAlertBanner';
import { CriticalAlertAcknowledgmentModal } from '@/components/lab/CriticalAlertAcknowledgmentModal';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { AuditTimeline } from '@/components/audit/AuditTimeline';
import { ForensicTimeline } from '@/components/audit/ForensicTimeline';
import { useAmendmentAlerts } from '@/hooks/useAmendmentAlerts';
import { usePermissions } from '@/hooks/usePermissions';
import {
  useCriticalLabEscalation,
  matchLabPanel,
  buildCriticalLabCheckPayload,
  shouldRunServerCriticalCheck,
  runCriticalLabCheck,
  acknowledgeCriticalLabAlert,
  type CriticalLabCheckOutcome,
} from '@/modules/critical-lab-escalation';
import { toast } from 'sonner';

const statusConfig: Record<
  string,
  { label: string; variant: 'secondary' | 'info' | 'success' | 'destructive' }
> = {
  pending: { label: 'To collect', variant: 'secondary' },
  collected: { label: 'Sample collected', variant: 'info' },
  sample_collected: { label: 'Sample collected', variant: 'info' },
  in_progress: { label: 'In analysis', variant: 'info' },
  completed: { label: 'Completed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'secondary' },
  sample_rejected: { label: 'Sample rejected', variant: 'destructive' },
};

const LAB_CATEGORY_BY_TEST: Record<string, string> = {
  cbc: 'Hematology',
  'complete blood count': 'Hematology',
  hemoglobin: 'Hematology',
  'blood glucose': 'Biochemistry',
  glucose: 'Biochemistry',
  creatinine: 'Biochemistry',
  lipid: 'Biochemistry',
  bmp: 'Biochemistry',
  troponin: 'Biochemistry',
  cardiac: 'Biochemistry',
  coag: 'Hematology',
  inr: 'Hematology',
  urinalysis: 'Urinalysis',
  'urine routine': 'Urinalysis',
  culture: 'Microbiology',
  'x-ray': 'Radiology',
  ultrasound: 'Radiology',
};

/** Workflow metadata the lab page stores inside the `lab_orders.results` JSON column. */
interface LabAccessionMeta {
  barcode?: string;
  containerType?: string;
}
interface LabAcknowledgmentMeta {
  clinicianName?: string;
  clinicianRole?: string;
  verbalReadBackConfirmed?: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** Reads accession/acknowledgment from `results`, which may be any JSON value (or null). */
function getLabWorkflowMeta(results: LabOrder['results'] | null | undefined): {
  accession?: LabAccessionMeta;
  acknowledgment?: LabAcknowledgmentMeta;
} {
  const record = asRecord(results);
  return {
    accession: asRecord(record?.accession) as LabAccessionMeta | undefined,
    acknowledgment: asRecord(record?.acknowledgment) as LabAcknowledgmentMeta | undefined,
  };
}

function getLabCategory(order: Pick<LabOrder, 'test_name' | 'test_category'>) {
  const category = order.test_category?.trim();
  if (category && category.toLowerCase() !== order.test_name?.trim().toLowerCase()) return category;
  const testName = order.test_name?.toLowerCase() || '';
  const match = Object.entries(LAB_CATEGORY_BY_TEST).find(([needle]) => testName.includes(needle));
  return match?.[1] || 'General';
}

/** The list query joins the patient. Rows without the join look the name up. */
function PatientName({ patientId }: { patientId: string }) {
  const { data: patient } = usePatient(patientId);
  return <>{patient ? `${patient.first_name} ${patient.last_name}` : 'Loading name'}</>;
}

type OrderWithPatient = LabOrder & {
  patient?: { first_name: string; last_name: string; mrn: string } | null;
};

function OrderPatient({ order }: { order: OrderWithPatient }) {
  return (
    <>
      <span className="block break-words font-medium">
        {order.patient ? (
          `${order.patient.first_name} ${order.patient.last_name}`
        ) : (
          <PatientName patientId={order.patient_id} />
        )}
      </span>
      {order.patient?.mrn && (
        <span className="identifier block font-normal text-muted-foreground">
          {order.patient.mrn}
        </span>
      )}
    </>
  );
}

export default function LaboratoryPage() {
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const getInitialStatus = () => {
    if (initialTab === 'collected') return 'sample_collected';
    if (initialTab === 'results') return 'sample_collected';
    if (initialTab === 'in_progress') return 'in_progress';
    return 'all';
  };
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [newLabOrderOpen, setNewLabOrderOpen] = useState(false);
  const { alerts: amendmentAlerts } = useAmendmentAlerts(null);
  const [showAuditTimeline, setShowAuditTimeline] = useState(false);
  const [viewOrder, setViewOrder] = useState<LabOrder | null>(null);

  // Workflow 4 Specimen Accessioning & Collection Modal State
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [orderForCollection, setOrderForCollection] = useState<LabOrder | null>(null);

  // Workflow 4 Structured Result Entry Modal State
  const [structuredEntryOpen, setStructuredEntryOpen] = useState(false);
  const [orderForEntry, setOrderForEntry] = useState<LabOrder | null>(null);

  // Workflow 4 Specimen Rejection Modal State
  const [rejectionModalOpen, setRejectionModalOpen] = useState(false);
  const [orderForRejection, setOrderForRejection] = useState<LabOrder | null>(null);

  // Workflow 4 Closed-Loop Read-Back Acknowledgment Modal State
  const [acknowledgmentModalOpen, setAcknowledgmentModalOpen] = useState(false);
  const [orderForAck, setOrderForAck] = useState<LabOrder | null>(null);

  // Critical escalation hook
  const { refresh: refreshEscalations } = useCriticalLabEscalation();
  const invokeEdgeFunction = (name: string, options: { body: unknown }) =>
    supabase.functions.invoke(name, options as { body: Record<string, unknown> });

  // Check if selected order has recent amendments
  const getRecentAmendment = (orderId: string) => {
    return amendmentAlerts.find(
      (a) => a.recordId === orderId && a.recordType === 'lab_result' && a.unread
    );
  };

  // Sync tab param to status filter
  useEffect(() => {
    setStatusFilter(getInitialStatus());
  }, [initialTab]);

  const { user, hospital } = useAuth();
  const permissions = usePermissions();
  const { recordOperation, recordCustomEvent } = useClinicalMetrics();
  const canManageLabOrders = permissions.can('lab:write');

  // Debounce search term for server-side filtering
  const debouncedSearch = useDebouncedValue(searchTerm, 300);

  // Build filters for the query
  const filters = {
    hospital_id: hospital?.id,
    ...(statusFilter !== 'all' && { status: statusFilter }),
  };

  const {
    data: orders,
    isLoading,
    isSearching,
    error: ordersError,
    currentPage,
    totalPages,
    count: totalCount,
    nextPage,
    prevPage,
    goToPage,
  } = usePaginatedQuery({
    table: 'lab_orders',
    select: `${LAB_ORDER_COLUMNS.list},patient:patients(id, first_name, last_name, mrn)`,
    filters,
    searchQuery: debouncedSearch,
    searchColumn: 'test_name,test_category',
    orderBy: { column: 'ordered_at', ascending: false },
    pageSize: 50,
    enabled: !!hospital?.id,
  });

  const { data: stats, isError: statsError, refetch: refetchStats } = useLabOrderStats();
  const updateOrder = useUpdateLabOrder();
  const createOrder = useCreateLabOrder();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const queryClient = useQueryClient();
  const typedOrders: LabOrder[] = (orders as unknown as LabOrder[]) || [];
  const { accession: viewAccession, acknowledgment: viewAcknowledgment } = getLabWorkflowMeta(
    viewOrder?.results
  );

  // ==========================================
  // SPECIMEN ACCESSIONING & COLLECTION
  // ==========================================
  const handleOpenCollectionModal = (order: LabOrder) => {
    setOrderForCollection(order);
    setCollectionModalOpen(true);
  };

  const handleConfirmCollection = async (data: {
    orderId: string;
    specimenType: string;
    containerType: string;
    barcode: string;
    collectionSite: string;
    integrityVerified: boolean;
  }) => {
    const target = orderForCollection;
    if (!target) return;

    const prevResults = (target.results as any) || {};

    await updateOrder.mutateAsync({
      id: data.orderId,
      updates: {
        status: 'sample_collected',
        collected_by: user?.id,
        collected_at: new Date().toISOString(),
        specimen_type: data.specimenType,
        results: {
          ...prevResults,
          accession: {
            barcode: data.barcode,
            specimenType: data.specimenType,
            containerType: data.containerType,
            collectionSite: data.collectionSite,
            integrityVerified: data.integrityVerified,
            collectedAt: new Date().toISOString(),
            collectedBy: user?.id,
          },
        },
      },
    });

    void triggerWorkflow({
      type: WORKFLOW_EVENT_TYPES.LAB_SAMPLE_COLLECTED,
      patientId: target.patient_id,
      data: {
        orderId: data.orderId,
        testName: target.test_name,
        barcode: data.barcode,
        containerType: data.containerType,
      },
      priority: target.priority === 'urgent' ? 'urgent' : 'normal',
    });

    setCollectionModalOpen(false);
    setOrderForCollection(null);
    toast.success(`Sample collected. Barcode ${data.barcode}`);
  };

  const handleStartProcessing = (order: LabOrder) => {
    updateOrder.mutate({
      id: order.id,
      updates: {
        status: 'in_progress',
        processed_by: user?.id,
      },
    });
  };

  // ==========================================
  // SPECIMEN REJECTION & PRIORITY REDRAW
  // ==========================================
  const handleOpenRejectionModal = (order: LabOrder) => {
    setOrderForRejection(order);
    setRejectionModalOpen(true);
  };

  const handleConfirmRejection = async (data: {
    orderId: string;
    reasonCode: string;
    reasonLabel: string;
    clinicalNotes: string;
    dispatchRedraw: boolean;
    redrawPriority: 'urgent' | 'high' | 'normal';
  }) => {
    const target = orderForRejection;
    if (!target) return;

    const prevResults = (target.results as any) || {};

    await updateOrder.mutateAsync({
      id: data.orderId,
      updates: {
        status: 'sample_rejected',
        result_notes: `SPECIMEN REJECTED: ${data.reasonLabel}. Remarks: ${data.clinicalNotes}`,
        results: {
          ...prevResults,
          rejection: {
            reasonCode: data.reasonCode,
            reasonLabel: data.reasonLabel,
            clinicalNotes: data.clinicalNotes,
            dispatchRedraw: data.dispatchRedraw,
            redrawPriority: data.redrawPriority,
            rejectedAt: new Date().toISOString(),
            rejectedBy: user?.id,
          },
        },
      },
    });

    void triggerWorkflow({
      type: WORKFLOW_EVENT_TYPES.LAB_SAMPLE_REJECTED,
      patientId: target.patient_id,
      data: {
        orderId: data.orderId,
        testName: target.test_name,
        rejectionReason: data.reasonLabel,
        dispatchRedraw: data.dispatchRedraw,
      },
      priority: 'urgent',
    });

    // Auto-dispatch replacement redraw order to nursing / phlebotomy
    if (data.dispatchRedraw && hospital?.id) {
      await createOrder.mutateAsync({
        hospital_id: hospital.id,
        patient_id: target.patient_id,
        test_name: target.test_name,
        test_category: target.test_category,
        priority: data.redrawPriority,
        ordered_by: user?.id || target.ordered_by,
        consultation_id: target.consultation_id,
        status: 'pending',
        result_notes: `AUTOMATED REDRAW for rejected specimen (${data.reasonLabel}). Notes: ${data.clinicalNotes}`,
      });
      toast.success(`Sample rejected. A replacement order for a redraw was sent to phlebotomy.`);
    } else {
      toast.info(`Sample rejected. No redraw was requested.`);
    }

    setRejectionModalOpen(false);
    setOrderForRejection(null);
  };

  // ==========================================
  // STRUCTURED RESULT ENTRY & PANIC DETECTION
  // ==========================================
  const handleOpenStructuredResultEntry = (order: LabOrder) => {
    setOrderForEntry(order);
    setStructuredEntryOpen(true);
  };

  const handleSubmitStructuredResults = async (data: {
    orderId: string;
    rawValues: Record<string, any>;
    resultNotes: string;
    isCritical: boolean;
    criticalSummary?: string;
  }) => {
    const target = orderForEntry;
    if (!target) return;

    const prevResults = (target.results as any) || {};

    // Server-side critical-value check (S0-08). Runs for every structured panel result
    // and for anything the technologist flagged; the server re-grades and fails closed.
    const criticalPayload = buildCriticalLabCheckPayload({
      labOrderId: target.id,
      panel: target.test_name ? matchLabPanel(target.test_name) : null,
      rawValues: data.rawValues,
      flaggedCritical: data.isCritical,
      notes: data.criticalSummary,
    });
    let escalation: CriticalLabCheckOutcome | null = null;

    await recordOperation(
      {
        operationName: 'submit_lab_result',
        workflowType: 'lab',
        attributes: {
          'lab_order.id': target.id,
          'test.name': target.test_name,
          'patient.id': target.patient_id,
          is_critical: data.isCritical,
          has_notes: !!data.resultNotes,
        },
      },
      async () => {
        await updateOrder.mutateAsync({
          id: target.id,
          updates: {
            status: 'completed',
            result_notes: data.resultNotes,
            completed_at: new Date().toISOString(),
            is_critical: data.isCritical,
            // Only set once critical-lab-check confirms the notification was dispatched.
            critical_notified: false,
            critical_notified_at: null,
            processed_by: user?.id,
            results: {
              ...prevResults,
              rawValues: data.rawValues,
              hasCriticalPanic: data.isCritical,
              criticalSummary: data.criticalSummary,
              completedAt: new Date().toISOString(),
              processedBy: user?.id,
            },
          },
        });

        // S0-08: server-side critical value grading + escalation ladder. Errors are
        // surfaced to the user below; nothing is reported as notified unless the
        // function confirms it.
        if (shouldRunServerCriticalCheck(criticalPayload)) {
          escalation = await runCriticalLabCheck(invokeEdgeFunction, criticalPayload);
          if (escalation.kind === 'alert_created') {
            try {
              await updateOrder.mutateAsync({
                id: target.id,
                updates: {
                  is_critical: true,
                  ...(escalation.primaryNotified
                    ? { critical_notified: true, critical_notified_at: new Date().toISOString() }
                    : {}),
                },
              });
            } catch (flagErr) {
              // The server-side alert and ladder exist regardless; only the order's
              // display flags are stale. Do not let this hide the escalation outcome.
              console.warn('[LaboratoryPage] Could not update critical flags on order:', flagErr);
            }
          }
        }
        // The server may grade a value critical that the UI did not (hospital ranges).
        const isCritical = data.isCritical || escalation?.kind === 'alert_created';

        // Trigger workflow for lab results ready
        if (target.ordered_by) {
          const { data: patient } = await supabase
            .from('patients')
            .select('first_name, last_name')
            .eq('id', target.patient_id)
            .single();

          if (patient) {
            const orderedByUserId = await resolveAuthUserIdByProfileId(target.ordered_by);
            const patientName = `${patient.first_name} ${patient.last_name}`;
            await triggerWorkflow({
              type: WORKFLOW_EVENT_TYPES.LAB_RESULTS_READY,
              patientId: target.patient_id,
              data: {
                patientName,
                testName: target.test_name,
                labOrderId: target.id,
                isCritical,
                orderedBy: target.ordered_by,
                orderedByUserId,
              },
              priority: isCritical ? 'urgent' : 'normal',
            });

            if (isCritical) {
              await triggerWorkflow({
                type: WORKFLOW_EVENT_TYPES.LAB_CRITICAL_ALERT,
                patientId: target.patient_id,
                data: {
                  patientName,
                  testName: target.test_name,
                  labOrderId: target.id,
                  criticalSummary: data.criticalSummary,
                  orderedByUserId,
                },
                priority: 'urgent',
              });
            }
          }
        }
      }
    );
    // (cast: TS narrows `escalation` to null because it is assigned inside the callback)
    const outcome = escalation as CriticalLabCheckOutcome | null;

    recordCustomEvent('lab_result.submitted', {
      lab_order_id: target.id,
      test_name: target.test_name,
      patient_id: target.patient_id,
      is_critical: data.isCritical || outcome?.kind === 'alert_created',
    });

    setStructuredEntryOpen(false);
    setOrderForEntry(null);
    if (outcome?.kind === 'alert_created') {
      if (outcome.primaryNotified) {
        toast.error(
          'Critical value recorded. Automated escalation started: the ordering clinician has been notified; on-call at 5 min and ED at 10 min unless acknowledged. Complete the verbal read-back.',
          { duration: 12000 }
        );
      } else {
        toast.error(
          'Critical value recorded and escalation queued, but the automatic notification to the ordering clinician could not be confirmed (it will be retried). Phone the ordering clinician now and record the read-back.',
          { duration: 20000 }
        );
      }
    } else if (outcome?.kind === 'error') {
      toast.error(
        `Results saved, but the automated critical-value check FAILED: ${outcome.message}. ${
          data.isCritical
            ? 'No escalation is running. Phone the ordering clinician now and record the read-back.'
            : 'Review the values manually for panic results.'
        }`,
        { duration: 20000 }
      );
    } else if (data.isCritical) {
      // Unreachable while the server honours manual_critical; kept so a regression is visible.
      toast.warning(
        'Critical flag recorded, but the server did not open an escalation. Phone the ordering clinician now.',
        { duration: 20000 }
      );
    } else {
      toast.success('Result saved and order completed.');
    }
  };

  // ==========================================
  // CLOSED-LOOP VERBAL READ-BACK ACKNOWLEDGMENT
  // ==========================================
  const handleOpenAcknowledgmentModal = (order: LabOrder) => {
    setOrderForAck(order);
    setAcknowledgmentModalOpen(true);
  };

  const handleConfirmAcknowledgment = async (data: {
    orderId: string;
    alertId?: string;
    clinicianName: string;
    clinicianRole: string;
    communicationChannel: string;
    verbalReadBackConfirmed: boolean;
    notes?: string;
  }) => {
    const target = orderForAck;
    if (!target) return;

    const prevResults = (target.results as any) || {};

    await updateOrder.mutateAsync({
      id: data.orderId,
      updates: {
        critical_notified: true,
        results: {
          ...prevResults,
          acknowledgment: {
            clinicianName: data.clinicianName,
            clinicianRole: data.clinicianRole,
            communicationChannel: data.communicationChannel,
            verbalReadBackConfirmed: true,
            notes: data.notes,
            acknowledgedAt: new Date().toISOString(),
            acknowledgedBy: user?.id,
          },
        },
      },
    });

    // Stop the automated escalation ladder for this order (S0-08). Looked up by lab
    // order, so it works even when the modal has no alert id.
    const ack = await acknowledgeCriticalLabAlert(invokeEdgeFunction, {
      labOrderId: data.orderId,
      alertId: data.alertId,
      notes: data.notes,
      readBack: {
        clinicianName: data.clinicianName,
        clinicianRole: data.clinicianRole,
        channel: data.communicationChannel,
        confirmed: data.verbalReadBackConfirmed,
      },
    });
    void refreshEscalations();

    setAcknowledgmentModalOpen(false);
    setOrderForAck(null);
    if (ack.kind === 'error') {
      toast.error(
        `Read-back with ${data.clinicianName} was recorded, but the automated escalation could NOT be stopped: ${ack.message}. On-call/ED may still be paged; inform them the result has been acknowledged.`,
        { duration: 20000 }
      );
    } else {
      toast.success(
        `Verbal read-back verified with ${data.clinicianName}. ${
          ack.kind === 'acknowledged'
            ? 'Automated escalation stopped.'
            : 'No automated escalation was open for this order.'
        }`
      );
    }
  };

  const needsReadBack = (order: LabOrder) =>
    order.is_critical && !getLabWorkflowMeta(order.results).acknowledgment?.verbalReadBackConfirmed;

  const renderStatus = (status: string) => (
    <Badge variant={statusConfig[status]?.variant ?? 'secondary'}>
      {statusConfig[status]?.label ?? status}
    </Badge>
  );

  const renderTest = (order: LabOrder) => (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{order.test_name}</span>
        {order.is_critical && <Badge variant="emergency">Critical</Badge>}
      </span>
      <span className="block text-xs text-muted-foreground">{getLabCategory(order)}</span>
    </>
  );

  const renderSample = (order: LabOrder) => {
    const { accession } = getLabWorkflowMeta(order.results);
    return (
      <>
        {renderStatus(order.status)}
        {accession?.barcode && (
          <span className="mt-1 block text-xs text-muted-foreground">
            <span className="identifier break-all text-foreground">{accession.barcode}</span>
            <span className="block">
              {accession.containerType || order.specimen_type || 'Standard tube'}
            </span>
          </span>
        )}
      </>
    );
  };

  const renderAge = (order: LabOrder) => (
    <>
      <span className="block">
        {formatDistanceToNowStrict(new Date(order.ordered_at), { addSuffix: true })}
      </span>
      <span className="block text-xs text-muted-foreground">
        {format(new Date(order.ordered_at), 'd MMM yyyy, HH:mm')}
      </span>
    </>
  );

  /** The next step is the only strong button of a row. */
  const renderActions = (order: OrderWithPatient) => {
    // Every row repeats the same verbs: say which order the button acts on.
    const forOrder = (
      <span className="sr-only">
        {' '}
        for {order.test_name}
        {order.patient && `, ${order.patient.first_name} ${order.patient.last_name}`}
      </span>
    );
    return (
      <>
        {(order.status === 'sample_collected' || order.status === 'in_progress') && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => handleOpenRejectionModal(order)}
            disabled={!canManageLabOrders}
          >
            Reject sample
            {forOrder}
          </Button>
        )}
        {(order.status === 'completed' || order.status === 'sample_rejected') && (
          <Button size="sm" variant="ghost" onClick={() => setViewOrder(order)}>
            {order.status === 'completed' ? 'View result' : 'View details'}
            {forOrder}
          </Button>
        )}
        {order.status === 'pending' && (
          <Button
            size="sm"
            onClick={() => handleOpenCollectionModal(order)}
            disabled={!canManageLabOrders}
          >
            Collect sample
            {forOrder}
          </Button>
        )}
        {order.status === 'sample_collected' && (
          <Button
            size="sm"
            onClick={() => handleStartProcessing(order)}
            disabled={!canManageLabOrders}
          >
            Start analysis
            {forOrder}
          </Button>
        )}
        {order.status === 'in_progress' && (
          <Button
            size="sm"
            onClick={() => handleOpenStructuredResultEntry(order)}
            disabled={!canManageLabOrders}
          >
            Enter results
            {forOrder}
          </Button>
        )}
        {order.status === 'completed' && needsReadBack(order) && (
          <Button
            size="sm"
            variant="destructive"
            onClick={() => handleOpenAcknowledgmentModal(order)}
          >
            <PhoneCall aria-hidden="true" />
            Record read-back
            {forOrder}
          </Button>
        )}
      </>
    );
  };

  const isFiltered = Boolean(searchTerm) || statusFilter !== 'all';

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Laboratory"
          description={
            statsError
              ? 'Order counts unavailable'
              : stats
                ? `${stats.pending} to collect, ${stats.inProgress} in progress, ${stats.completedToday} completed today`
                : 'Counting orders'
          }
          actions={
            <Button
              variant="outline"
              onClick={() => setNewLabOrderOpen(true)}
              disabled={!canManageLabOrders}
            >
              <Plus aria-hidden="true" />
              New lab order
            </Button>
          }
        />

        <section aria-label="Lab orders" className="space-y-4">
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1 sm:max-w-md">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search lab orders by test or category"
                placeholder="Test or category"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger aria-label="Status" className="w-36 shrink-0 sm:w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All orders</SelectItem>
                <SelectItem value="pending">To collect</SelectItem>
                <SelectItem value="sample_collected">Sample collected</SelectItem>
                <SelectItem value="in_progress">In analysis</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="sample_rejected">Sample rejected</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Arrives with the orders, so it sits on the list and never pushes the filters down. */}
          <CriticalLabAlertBanner
            criticalOrders={typedOrders.filter((o) => o.is_critical)}
            onAcknowledgeClick={handleOpenAcknowledgmentModal}
          />

          {isLoading || isSearching ? (
            <div role="status" aria-label={isSearching ? 'Searching' : 'Loading lab orders'}>
              <SkeletonTable rows={6} columns={5} />
            </div>
          ) : ordersError ? (
            <DataError
              resource="lab orders"
              onRetry={() => queryClient.invalidateQueries({ queryKey: ['lab_orders'] })}
            />
          ) : typedOrders.length === 0 ? (
            <div className="surface">
              {isFiltered ? (
                <EmptyState
                  icon={TestTube2}
                  title="No lab orders match"
                  description={
                    searchTerm
                      ? `Nothing found for "${searchTerm}". Search looks at test names and categories.`
                      : 'No order has this status.'
                  }
                  action={
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearchTerm('');
                        setStatusFilter('all');
                      }}
                    >
                      Show all orders
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={TestTube2}
                  title="No lab orders"
                  description="Orders from consultations appear here."
                  action={
                    <Button variant="outline" asChild>
                      <Link to="/consultations">Open consultations</Link>
                    </Button>
                  }
                />
              )}
            </div>
          ) : (
            <>
              <div className="surface hidden md:block">
                <Table scrollLabel="Lab orders">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Priority</TableHead>
                      <TableHead>Patient</TableHead>
                      <TableHead>Test</TableHead>
                      <TableHead>Sample</TableHead>
                      <TableHead>Ordered</TableHead>
                      <TableHead className="text-right">Next step</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {typedOrders.map((order) => (
                      <TableRow
                        key={order.id}
                        className={needsReadBack(order) ? 'bg-destructive-subtle' : undefined}
                      >
                        <TableCell>
                          <PriorityBadge priority={order.priority} />
                        </TableCell>
                        <TableCell>
                          <OrderPatient order={order} />
                        </TableCell>
                        <TableCell>{renderTest(order)}</TableCell>
                        <TableCell>{renderSample(order)}</TableCell>
                        <TableCell className="whitespace-nowrap">{renderAge(order)}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-2">{renderActions(order)}</div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <TableCardList>
                {typedOrders.map((order) => (
                  <TableCard
                    key={order.id}
                    className={
                      needsReadBack(order)
                        ? 'border-destructive-border bg-destructive-subtle'
                        : undefined
                    }
                    title={<OrderPatient order={order} />}
                    fields={[
                      { label: 'Test', value: renderTest(order) },
                      { label: 'Priority', value: <PriorityBadge priority={order.priority} /> },
                      { label: 'Sample', value: renderSample(order) },
                      { label: 'Ordered', value: renderAge(order) },
                    ]}
                    actions={renderActions(order)}
                  />
                ))}
              </TableCardList>

              {totalPages > 1 && (
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={goToPage}
                  onPrevious={prevPage}
                  onNext={nextPage}
                  pageSize={50}
                  totalCount={totalCount}
                />
              )}
            </>
          )}
        </section>

        {statsError && (
          <DataError resource="lab order statistics" onRetry={() => void refetchStats()} />
        )}
      </div>

      <SpecimenCollectionModal
        open={collectionModalOpen}
        onOpenChange={setCollectionModalOpen}
        order={orderForCollection}
        onCollect={handleConfirmCollection}
        isLoading={updateOrder.isPending}
      />

      <StructuredResultEntryModal
        open={structuredEntryOpen}
        onOpenChange={setStructuredEntryOpen}
        order={orderForEntry}
        onSubmitResults={handleSubmitStructuredResults}
        isLoading={updateOrder.isPending}
      />

      <SpecimenRejectionModal
        open={rejectionModalOpen}
        onOpenChange={setRejectionModalOpen}
        order={orderForRejection}
        onRejectSpecimen={handleConfirmRejection}
        isLoading={updateOrder.isPending || createOrder.isPending}
      />

      <CriticalAlertAcknowledgmentModal
        open={acknowledgmentModalOpen}
        onOpenChange={setAcknowledgmentModalOpen}
        order={orderForAck}
        onAcknowledge={handleConfirmAcknowledgment}
        isLoading={updateOrder.isPending}
      />

      <Dialog
        open={Boolean(viewOrder) || showAuditTimeline}
        onOpenChange={(open) => {
          if (!open) {
            setViewOrder(null);
            setShowAuditTimeline(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {showAuditTimeline
                ? 'Lab result audit history'
                : viewOrder?.status === 'sample_rejected'
                  ? 'Sample rejection details'
                  : 'Lab result report'}
            </DialogTitle>
            <DialogDescription>{viewOrder?.test_name}</DialogDescription>
          </DialogHeader>

          {showAuditTimeline && viewOrder ? (
            <div className="space-y-6">
              {getRecentAmendment(viewOrder.id) && (
                <Alert variant="warning">
                  <AlertTriangle aria-hidden="true" />
                  <AlertDescription>Critical value status was recently amended</AlertDescription>
                </Alert>
              )}
              <AuditTimeline recordId={viewOrder.id} recordType="lab_result" />
              <section className="space-y-4 border-t pt-4">
                <h3 className="text-sm font-semibold">Complete audit history</h3>
                <ForensicTimeline prescriptionId={viewOrder.id} />
              </section>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowAuditTimeline(false)}>
                  Back to result
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Status</dt>
                  <dd className="mt-1">{viewOrder && renderStatus(viewOrder.status)}</dd>
                </div>
                {viewAccession && (
                  <div>
                    <dt className="text-xs text-muted-foreground">Sample barcode</dt>
                    <dd className="identifier mt-1 break-all">{viewAccession.barcode}</dd>
                  </div>
                )}
                {viewAcknowledgment && (
                  <div>
                    <dt className="text-xs text-muted-foreground">Verbal read-back clinician</dt>
                    <dd className="mt-1 flex items-center gap-1.5 font-medium">
                      <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
                      {viewAcknowledgment.clinicianName} ({viewAcknowledgment.clinicianRole})
                    </dd>
                  </div>
                )}
              </dl>

              <section>
                <h3 className="text-sm font-semibold">Laboratory findings and remarks</h3>
                <p className="mt-1 whitespace-pre-wrap break-words rounded-lg border bg-muted p-3 font-mono text-sm">
                  {viewOrder?.result_notes || 'No notes documented.'}
                </p>
              </section>

              {viewOrder?.result_notes && (
                <AIResultInterpretation
                  results={[
                    {
                      test_name: viewOrder?.test_name || '',
                      value: viewOrder?.result_notes || '',
                    },
                  ]}
                />
              )}

              <DialogFooter className="sm:justify-between">
                <Button variant="ghost" onClick={() => setShowAuditTimeline(true)}>
                  View audit history
                </Button>
                <Button variant="outline" onClick={() => setViewOrder(null)}>
                  Close
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <CreateLabOrderModal open={newLabOrderOpen} onOpenChange={setNewLabOrderOpen} />
    </DashboardLayout>
  );
}
