import { useRef, useState } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/contexts/AuthContext';
import { DataError } from '@/components/common/DataStatus';
import { DoctorDischargeQueue } from '@/components/discharge/DoctorDischargeQueue';
import { PharmacistDischargeQueue } from '@/components/discharge/PharmacistDischargeQueue';
import { BillingDischargeQueue } from '@/components/discharge/BillingDischargeQueue';
import { NurseDischargeQueue } from '@/components/discharge/NurseDischargeQueue';
import { DischargeWorkflowTimeline } from '@/components/discharge/DischargeWorkflowTimeline';
import { useDischargeQueryError } from '@/components/discharge/useDischargeQueryError';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useDischargeWorkflow } from '@/hooks/useDischargeWorkflow';
import { usePermissions } from '@/hooks/usePermissions';

const getDefaultTab = (role: string | null) => {
  if (role === 'doctor') return 'doctor';
  if (role === 'pharmacist') return 'pharmacist';
  if (role === 'nurse') return 'nurse';
  if (role === 'receptionist' || role === 'admin') return 'billing';
  return 'doctor';
};

export default function DischargeWorkflowPage() {
  const { primaryRole, hospital } = useAuth();
  const permissions = usePermissions();
  const [selectedWorkflowId, setSelectedWorkflowId] = useState('');
  const historyRef = useRef<HTMLElement>(null);
  const { workflowAudit, isLoadingAudit, myQueue, isLoadingQueue, currentRoleStep } =
    useDischargeWorkflow(selectedWorkflowId || undefined);
  const queueError = useDischargeQueryError([
    'discharge-workflow-queue',
    hospital?.id,
    currentRoleStep,
  ]);
  const auditError = useDischargeQueryError(['discharge-workflow-audit', selectedWorkflowId]);
  const defaultTab = getDefaultTab(primaryRole);

  const viewHistory = (workflowId: string) => {
    setSelectedWorkflowId(workflowId);
    historyRef.current?.focus();
    historyRef.current?.scrollIntoView({ block: 'start' });
  };

  // Only the queues this role may open. The role's own queue is always there.
  const tabs = [
    {
      value: 'doctor',
      label: 'Doctor',
      allowed: permissions.can('consultations:write'),
      queue: <DoctorDischargeQueue onViewHistory={viewHistory} />,
    },
    {
      value: 'pharmacist',
      label: 'Pharmacist',
      allowed: permissions.can('prescriptions:write'),
      queue: <PharmacistDischargeQueue onViewHistory={viewHistory} />,
    },
    {
      value: 'billing',
      label: 'Billing',
      allowed: permissions.can('billing:read'),
      queue: <BillingDischargeQueue onViewHistory={viewHistory} />,
    },
    {
      value: 'nurse',
      label: 'Nurse',
      allowed: permissions.can('queue:write') || permissions.can('vitals:write'),
      queue: <NurseDischargeQueue onViewHistory={viewHistory} />,
    },
  ].filter((tab) => tab.allowed || tab.value === defaultTab);

  return (
    <DashboardLayout>
      <div className="load-in-order space-y-8">
        <PageHeader
          title="Discharge workflow"
          description={
            queueError.isError
              ? 'Your queue is unavailable'
              : isLoadingQueue
                ? 'Loading your queue'
                : `${myQueue.length} waiting for you`
          }
        />

        <Tabs defaultValue={defaultTab} className="space-y-6">
          {tabs.length > 1 && (
            <TabsList>
              {tabs.map((tab) => (
                <TabsTrigger key={tab.value} value={tab.value}>
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>
          )}
          {tabs.map((tab) => (
            <TabsContent key={tab.value} value={tab.value}>
              {tab.queue}
            </TabsContent>
          ))}
        </Tabs>

        <section
          ref={historyRef}
          tabIndex={-1}
          aria-labelledby="discharge-history"
          className="space-y-4 rounded-xl"
        >
          <h2 id="discharge-history" className="text-lg font-semibold">
            Discharge history
          </h2>
          <div className="max-w-md space-y-2">
            <Label htmlFor="audit-workflow-id">Workflow ID</Label>
            <Input
              id="audit-workflow-id"
              className="identifier"
              autoComplete="off"
              spellCheck={false}
              value={selectedWorkflowId}
              onChange={(event) => setSelectedWorkflowId(event.target.value)}
              aria-describedby="audit-workflow-hint"
            />
            <p id="audit-workflow-hint" className="text-sm text-muted-foreground">
              Choose View history on a discharge above, or paste the ID of a finished one.
            </p>
          </div>
          {selectedWorkflowId &&
            (auditError.isError ? (
              <DataError resource="the history of this discharge" onRetry={auditError.retry} />
            ) : (
              <DischargeWorkflowTimeline entries={workflowAudit} isLoading={isLoadingAudit} />
            ))}
        </section>
      </div>
    </DashboardLayout>
  );
}
