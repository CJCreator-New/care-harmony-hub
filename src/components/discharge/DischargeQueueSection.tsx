import { useMemo, type ReactNode } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Check, ClipboardCheck, Clock3, LockKeyhole, TriangleAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Stepper } from '@/components/ui/stepper';
import { DataError } from '@/components/common/DataStatus';
import { useAuth } from '@/contexts/AuthContext';
import type { DischargeWorkflow, DischargeWorkflowQueueStep } from '@/hooks/useDischargeWorkflow';
import { usePatient } from '@/lib/hooks/patients';
import { isReleaseLocked, RELEASE_LOCKED } from './releaseLock';
import { useDischargeQueryError } from './useDischargeQueryError';

/** Pharmacy and billing work at the same time once the doctor signs (ADR-0014), so they share a step. */
const STAGES = [
  { id: 'doctor', label: 'Doctor signs' },
  { id: 'clearance', label: 'Pharmacy and billing clear' },
  { id: 'nurse', label: 'Nurse releases' },
];

function PatientDisplay({ patientId }: { patientId: string }) {
  const { data: patient } = usePatient(patientId);
  if (!patient) return <span>Patient {patientId.slice(0, 8)}</span>;
  return (
    <>
      {patient.first_name} {patient.last_name}
      {patient.mrn && (
        <span className="identifier ml-2 text-sm font-normal text-muted-foreground">
          {patient.mrn}
        </span>
      )}
    </>
  );
}

function Clearance({
  name,
  cleared,
  pending,
}: {
  name: string;
  cleared: boolean;
  pending: string;
}) {
  const Icon = cleared ? Check : Clock3;
  return (
    <li className="flex items-center gap-2">
      <Icon
        className={cleared ? 'size-4 text-success' : 'size-4 text-muted-foreground'}
        aria-hidden="true"
      />
      <span>
        {name}: <span className="font-medium">{cleared ? 'Cleared' : pending}</span>
      </span>
    </li>
  );
}

/** Where the discharge is, who holds it, and what stops the patient from leaving. */
function DischargeProgress({ workflow, label }: { workflow: DischargeWorkflow; label: string }) {
  const step = workflow.current_step;
  const locked = step === 'nurse' && isReleaseLocked(workflow);
  // A locked release still waits on an earlier stage, so that stage stays the current one.
  const stage =
    step === 'doctor' || (locked && !workflow.doctor_signed)
      ? 0
      : step === 'nurse' && !locked
        ? 2
        : 1;

  return (
    <div className="space-y-3">
      <Stepper label={label} steps={STAGES} current={stage} className="max-w-3xl" />
      {step !== 'doctor' && (step !== 'nurse' || locked) && (
        <div className="space-y-2 text-sm">
          <ul className="flex flex-wrap gap-x-6 gap-y-1">
            <Clearance
              name="Pharmacy"
              cleared={workflow.pharmacy_cleared}
              pending="Pending reconciliation"
            />
            <Clearance
              name="Billing"
              cleared={workflow.billing_cleared}
              pending="Pending invoice"
            />
          </ul>
          <p className="flex items-start gap-2 font-medium">
            <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {locked
              ? RELEASE_LOCKED
              : workflow.status === 'staging'
                ? 'Preparation running in parallel. Patient release locked until all clearances complete.'
                : 'Patient release locked until all clearances complete.'}
          </p>
        </div>
      )}
    </div>
  );
}

function holder(workflow: DischargeWorkflow) {
  if (workflow.status !== 'staging') {
    const names: Record<string, string> = {
      doctor: 'the doctor',
      pharmacist: 'pharmacy',
      billing: 'billing',
      nurse: 'nursing',
    };
    return names[workflow.current_step] ?? workflow.current_step;
  }
  const waiting = [
    !workflow.pharmacy_cleared && 'pharmacy',
    !workflow.billing_cleared && 'billing',
  ].filter(Boolean);
  return waiting.join(' and ') || 'nursing';
}

interface DischargeQueueSectionProps {
  step: DischargeWorkflowQueueStep;
  title: string;
  description: string;
  workflows: DischargeWorkflow[];
  isLoading?: boolean;
  emptyLabel: string;
  actionLabel: string;
  onOpen: (workflow: DischargeWorkflow) => void;
  onViewHistory?: (workflowId: string) => void;
  /** The section's own primary button. With one, the rows use outline buttons. */
  action?: ReactNode;
  isMutating?: boolean;
}

export function DischargeQueueSection({
  step,
  title,
  description,
  workflows,
  isLoading,
  emptyLabel,
  actionLabel,
  onOpen,
  onViewHistory,
  action,
  isMutating,
}: DischargeQueueSectionProps) {
  const { hospital } = useAuth();
  const { isError, retry } = useDischargeQueryError([
    'discharge-workflow-queue',
    hospital?.id,
    step,
  ]);

  // Returned cases first, then whoever has waited longest.
  const sortedWorkflows = useMemo(
    () =>
      [...workflows].sort(
        (a, b) =>
          Number(!!b.rejection_reason) - Number(!!a.rejection_reason) ||
          new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime()
      ),
    [workflows]
  );

  return (
    <section aria-labelledby={`discharge-${step}`} className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id={`discharge-${step}`} className="text-lg font-semibold">
            {title}
          </h2>
          <p className="max-w-measure text-sm text-muted-foreground">{description}</p>
        </div>
        {action}
      </div>

      {isError && <DataError resource="the discharge queue" onRetry={retry} />}

      {isLoading ? (
        <div className="space-y-3" role="status" aria-label="Loading the discharge queue">
          <Skeleton className="h-44 w-full rounded-xl" />
          <Skeleton className="h-44 w-full rounded-xl" />
        </div>
      ) : sortedWorkflows.length === 0 ? (
        !isError && <EmptyState icon={ClipboardCheck} title={emptyLabel} />
      ) : (
        <ul className="surface divide-y">
          {sortedWorkflows.map((workflow, index) => {
            const clinical = workflow.metadata?.clinicalSummary as
              { dischargeDiagnosis?: string; dischargeDisposition?: string } | undefined;

            return (
              <li key={workflow.id} className="space-y-4 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                  <div className="min-w-0 flex-1 basis-64 space-y-1">
                    <h3 className="break-words font-semibold">
                      <PatientDisplay patientId={workflow.patient_id} />
                    </h3>
                    <p className="text-sm">
                      With {holder(workflow)}, updated{' '}
                      {formatDistanceToNow(new Date(workflow.updated_at), { addSuffix: true })}
                    </p>
                    {clinical?.dischargeDiagnosis && (
                      <p className="break-words text-sm text-muted-foreground">
                        {clinical.dischargeDiagnosis}
                        {clinical.dischargeDisposition &&
                          `. Going to: ${clinical.dischargeDisposition.replace(/_/g, ' ')}`}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {onViewHistory && (
                      <Button variant="ghost" onClick={() => onViewHistory(workflow.id)}>
                        View history
                      </Button>
                    )}
                    <Button
                      variant={!action && index === 0 ? 'default' : 'outline'}
                      onClick={() => onOpen(workflow)}
                      disabled={isMutating}
                    >
                      {actionLabel}
                    </Button>
                  </div>
                </div>

                {workflow.rejection_reason && (
                  <Alert variant="destructive">
                    <TriangleAlert />
                    <AlertDescription className="mb-0.5 flex font-semibold flex-wrap items-center gap-2">
                      Discipline return rationale
                      <Badge variant="destructive">Returned</Badge>
                    </AlertDescription>
                    <AlertDescription className="break-words">
                      {workflow.rejection_reason}
                    </AlertDescription>
                  </Alert>
                )}

                <DischargeProgress
                  workflow={workflow}
                  label={`Discharge progress, patient ${index + 1} of ${sortedWorkflows.length}`}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
