import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';

import { RowsSkeleton } from '@/components/billing/BillingTable';
import { ChosenPatient } from '@/components/billing/ChosenPatient';
import { ClaimsTab } from '@/components/billing/ClaimsTab';
import { InvoicesTab } from '@/components/billing/InvoicesTab';
import { NewInvoiceDialog } from '@/components/billing/NewInvoiceDialog';
import { PlansTab } from '@/components/billing/PlansTab';
import { DataError } from '@/components/common/DataStatus';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useBillingRealtime, useInvoiceStats } from '@/hooks/useBilling';
import { usePermissions } from '@/hooks/usePermissions';
import { formatCurrency } from '@/lib/format';
import { usePatient } from '@/lib/hooks/patients';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The patient of `/billing?patient=<id>`. An id that no patient of this hospital has counts as no
 * id at all. A read that failed is not the same: nobody knows then whose bill was asked for.
 */
function useRequestedPatient() {
  const [params, setParams] = useSearchParams();
  const id = params.get('patient');
  const request = usePatient(id && UUID.test(id) ? id : undefined);
  return {
    patient: request.data ?? null,
    isLoading: request.isLoading,
    isError: request.isError,
    refetch: request.refetch,
    clear: () =>
      setParams(
        (current) => {
          current.delete('patient');
          return current;
        },
        { replace: true }
      ),
  };
}

export default function BillingPage() {
  useBillingRealtime();
  const canTakePayment = usePermissions().can('billing:write');
  const { patient, clear, ...request } = useRequestedPatient();
  const { data: stats, isError: statsFailed, refetch: refetchStats } = useInvoiceStats();
  const [isCreating, setIsCreating] = useState(false);

  const renderInvoices = () => {
    if (request.isLoading) return <RowsSkeleton label="Loading the invoices of this patient" />;
    return (
      <InvoicesTab
        key={patient?.id}
        patientId={patient?.id}
        openCount={statsFailed ? undefined : stats?.openCount}
        canTakePayment={canTakePayment}
      />
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Billing"
          // Nothing is said until the totals have loaded: a placeholder ₹0.00 reads as "all paid".
          description={
            stats && !statsFailed
              ? `${formatCurrency(stats.totalOutstanding)} to collect on ${stats.openCount} ${stats.openCount === 1 ? 'invoice' : 'invoices'}`
              : undefined
          }
          descriptionPending={!stats && !statsFailed}
          actions={
            canTakePayment && (
              <Button onClick={() => setIsCreating(true)}>
                <Plus />
                New invoice
              </Button>
            )
          }
        />
        {statsFailed && (
          <DataError resource="the billing totals" onRetry={() => void refetchStats()} />
        )}
        {request.isError && (
          <DataError
            resource="the patient you came from. The list below shows everyone"
            onRetry={() => void request.refetch()}
          />
        )}
        {patient && (
          <ChosenPatient patient={patient} onChange={clear} changeLabel="Show all patients" />
        )}

        <Tabs defaultValue="invoices" className="space-y-4">
          <TabsList>
            <TabsTrigger value="invoices">Invoices</TabsTrigger>
            <TabsTrigger value="claims">Insurance claims</TabsTrigger>
            <TabsTrigger value="plans">Payment plans</TabsTrigger>
          </TabsList>
          <TabsContent value="invoices">{renderInvoices()}</TabsContent>
          <TabsContent value="claims">
            <ClaimsTab canTakePayment={canTakePayment} />
          </TabsContent>
          <TabsContent value="plans">
            <PlansTab canTakePayment={canTakePayment} />
          </TabsContent>
        </Tabs>
      </div>

      <NewInvoiceDialog open={isCreating} onOpenChange={setIsCreating} patient={patient} />
    </DashboardLayout>
  );
}
