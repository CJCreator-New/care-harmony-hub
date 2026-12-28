/**
 * RoleHandoffStatusPanel
 *
 * Live view of every cross-role handoff point in the clinical pipeline.
 * Queries each handoff table directly and shows real-time counts so every
 * role can see where work is queued or blocked.
 *
 * Pipeline visualised:
 *   Receptionist → (check-in) → Nurse → (vitals/triage) → Doctor
 *   Doctor → (lab order) → Lab Tech → (results) → Doctor
 *   Doctor → (prescription) → Pharmacist → (dispense) → Patient
 *   Doctor/Receptionist → (invoice) → Patient
 */

import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Badge } from '@/components/ui/badge';
import { DataError, DataStatus } from '@/components/common/DataStatus';
import { ROLE_INFO, type UserRole } from '@/types/rbac';

interface HandoffStage {
  label: string;
  role: UserRole;
  /** null when this table could not be read. */
  count: number | null;
  description: string;
  /** Work in hand rather than waiting, so a high count is not a backlog. */
  inHand?: boolean;
}

/** null, not an empty list, when the table could not be read: a failed count is never shown as 0. */
function readStatuses(result: { data: { status: string }[] | null; error: unknown }) {
  if (result.error) return null;
  return (result.data ?? []).map((row) => row.status);
}

function countOf(statuses: string[] | null, ...wanted: string[]) {
  return statuses && statuses.filter((status) => wanted.includes(status)).length;
}

function useHandoffCounts() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['role-handoff-counts', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) return null;

      const [queueRes, labRes, rxRes, invoiceRes] = await Promise.all([
        // Patient queue states
        supabase
          .from('patient_queue')
          .select('status')
          .eq('hospital_id', hospital.id)
          .in('status', ['waiting', 'called', 'in_service']),

        // Lab orders pending/in-progress
        supabase
          .from('lab_orders')
          .select('status')
          .eq('hospital_id', hospital.id)
          .in('status', ['pending', 'sample_collected', 'in_progress']),

        // Prescriptions awaiting dispense
        supabase
          .from('prescriptions')
          .select('status')
          .eq('hospital_id', hospital.id)
          .in('status', ['pending', 'verified']),

        // Invoices awaiting payment
        supabase
          .from('invoices')
          .select('status')
          .eq('hospital_id', hospital.id)
          .in('status', ['pending', 'partial']),
      ]);

      const queue = readStatuses(queueRes);
      const labs = readStatuses(labRes);
      const rxs = readStatuses(rxRes);
      const invoices = readStatuses(invoiceRes);

      return {
        // Receptionist → Nurse: waiting in queue
        awaitingTriage: countOf(queue, 'waiting'),
        // Nurse → Doctor: called/prepped, waiting for doctor
        readyForDoctor: countOf(queue, 'called'),
        inConsultation: countOf(queue, 'in_service'),
        // Doctor → Lab Tech
        pendingLab: countOf(labs, 'pending'),
        labInProgress: countOf(labs, 'sample_collected', 'in_progress'),
        // Doctor → Pharmacist
        pendingDispense: countOf(rxs, 'pending'),
        verifiedRx: countOf(rxs, 'verified'),
        // Billing
        outstandingInvoices: invoices && invoices.length,
      };
    },
    enabled: !!hospital?.id,
    refetchInterval: 15_000,
  });
}

function StageStatus({ count, inHand }: Pick<HandoffStage, 'count' | 'inHand'>) {
  if (count === null) return <span className="text-destructive">Could not load</span>;
  if (count === 0) return <span className="text-muted-foreground">Clear</span>;
  if (count <= 3 || inHand) return <span>Pending</span>;
  return <Badge variant="warning">Backlog</Badge>;
}

function HandoffList({ title, stages }: { title: string; stages: HandoffStage[] }) {
  return (
    <section aria-label={title} className="surface min-w-0 p-5">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-2 divide-y">
        {stages.map((stage) => (
          <li key={stage.label} className="flex items-center justify-between gap-4 py-3 last:pb-0">
            <div className="min-w-0">
              <p className="font-medium">{stage.label}</p>
              <p className="text-sm text-muted-foreground">
                {ROLE_INFO[stage.role].label}. {stage.description}.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3 text-sm">
              <StageStatus count={stage.count} inHand={stage.inHand} />
              <span className="min-w-8 text-right text-lg font-semibold tabular-nums">
                {stage.count ?? '—'}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RoleHandoffStatusPanel() {
  const { data: counts, isLoading, isError, refetch } = useHandoffCounts();

  const clinicalPipeline: HandoffStage[] = counts
    ? [
        {
          label: 'Check-in queue',
          role: 'receptionist',
          count: counts.awaitingTriage,
          description: 'Awaiting nurse triage',
        },
        {
          label: 'Ready for doctor',
          role: 'nurse',
          count: counts.readyForDoctor,
          description: 'Vitals done, doctor needed',
        },
        {
          label: 'In consultation',
          role: 'doctor',
          count: counts.inConsultation,
          description: 'Currently with doctor',
          inHand: true,
        },
      ]
    : [];

  const downstream: HandoffStage[] = counts
    ? [
        {
          label: 'Lab orders pending',
          role: 'lab_technician',
          count: counts.pendingLab,
          description: 'Awaiting sample collection',
        },
        {
          label: 'Lab in progress',
          role: 'lab_technician',
          count: counts.labInProgress,
          description: 'Processing samples',
          inHand: true,
        },
        {
          label: 'Pending dispense',
          role: 'pharmacist',
          count: counts.pendingDispense,
          description: 'Prescriptions to fill',
        },
        {
          label: 'Verified, ready',
          role: 'pharmacist',
          count: counts.verifiedRx,
          description: 'Awaiting pickup',
          inHand: true,
        },
        {
          label: 'Outstanding bills',
          role: 'receptionist',
          count: counts.outstandingInvoices,
          description: 'Pending payment',
        },
      ]
    : [];

  const failed = counts && Object.values(counts).some((count) => count === null);

  return (
    <section aria-labelledby="handoffs-title" className="space-y-4">
      <div>
        <h2 id="handoffs-title" className="text-base font-semibold">
          Work waiting at each handoff
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Four or more waiting is a backlog. Counts refresh every 15 seconds.
        </p>
      </div>
      <DataStatus
        isLoading={isLoading}
        isError={isError}
        resource="handoff counts"
        onRetry={() => void refetch()}
        loadingClassName="h-64"
      >
        {failed && <DataError resource="some handoff counts" onRetry={() => void refetch()} />}
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <HandoffList title="Clinical pipeline" stages={clinicalPipeline} />
          <HandoffList title="Orders and billing" stages={downstream} />
        </div>
      </DataStatus>
    </section>
  );
}
