import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { DataError, StatValue } from '@/components/common/DataStatus';
import { PageHeader } from '@/components/ui/page-header';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useConsultations } from '@/hooks/useConsultations';
import { useInventoryAutomation } from '@/hooks/useInventoryAutomation';
import { usePrescriptionStats } from '@/lib/hooks/pharmacy';

import { ClinicalServices } from './ClinicalServices';
import { InventoryDashboard } from './InventoryDashboard';
import { PrescriptionQueue } from './PrescriptionQueue';
import { RefillRequests } from './RefillRequests';
import { WorkflowTasks } from './WorkflowTasks';

const TABS = ['queue', 'refills', 'tasks', 'clinical', 'inventory'];

export default function PharmacistDashboard() {
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('queue');
  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
    refetch: refetchStats,
  } = usePrescriptionStats();
  const {
    stockAlerts,
    isLoading: inventoryLoading,
    alertsError: inventoryError,
    refetchAlerts,
  } = useInventoryAutomation();
  const {
    data: consultations,
    isLoading: consultationsLoading,
    isError: consultationsError,
    refetch: refetchConsultations,
  } = useConsultations();

  // Counts are derived only from successful data. On error they are not used.
  const activeConsultationCount = (consultations ?? []).filter(
    (c) => c.status !== 'completed' && c.status !== 'cancelled'
  ).length;
  const inventoryAlertCount = (stockAlerts ?? []).filter((a) => a.status !== 'resolved').length;

  const anyError = statsError || consultationsError || inventoryError;
  const retryAll = () => {
    void refetchStats();
    void refetchConsultations();
    void refetchAlerts();
  };

  useEffect(() => {
    const tab = searchParams.get('tab');
    // The old "analytics" tab repeated the figures that are now under the queue.
    if (tab === 'analytics') setActiveTab('queue');
    else if (tab && TABS.includes(tab)) setActiveTab(tab);
  }, [searchParams]);

  // Each metric carries its own loading/error flags. A failed or pending query
  // renders "—" or a skeleton, and the all-clear wording is only used on success.
  const metrics = [
    {
      title: 'Pending Prescriptions',
      resource: 'pending prescriptions',
      value: stats?.pending ?? 0,
      loading: statsLoading,
      error: statsError,
      hint: stats?.pending ? 'Waiting for dispensing' : 'Up to date',
    },
    {
      title: 'Dispensed Today',
      resource: 'dispensed prescriptions',
      value: stats?.dispensed ?? 0,
      loading: statsLoading,
      error: statsError,
      hint: stats?.dispensed ? 'Completed orders' : 'None today',
    },
    {
      title: 'Active Consultations',
      resource: 'active consultations',
      value: activeConsultationCount,
      loading: consultationsLoading,
      error: consultationsError,
      hint: activeConsultationCount > 0 ? 'Requiring pharmacy review' : 'None pending',
    },
    {
      title: 'Inventory Alerts',
      resource: 'inventory alerts',
      value: inventoryAlertCount,
      loading: inventoryLoading,
      error: inventoryError,
      hint: inventoryAlertCount > 0 ? 'Unresolved' : 'Stock levels OK',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pharmacy"
        description={
          statsError
            ? 'Prescription counts unavailable'
            : stats
              ? `${stats.pending} waiting, ${stats.dispensed} dispensed today`
              : 'Counting prescriptions'
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="queue">Prescription queue</TabsTrigger>
          <TabsTrigger value="refills">Refill requests</TabsTrigger>
          <TabsTrigger value="tasks">Workflow tasks</TabsTrigger>
          <TabsTrigger value="clinical">Clinical services</TabsTrigger>
          <TabsTrigger value="inventory">Inventory & stock</TabsTrigger>
        </TabsList>

        {/* The figures sit under a list of unknown length, so they wait for its height. */}
        <TabsContent value="queue" className="space-y-6 [&:has([aria-busy=true])>*+*]:hidden">
          <PrescriptionQueue />
          <div className="space-y-3">
            {anyError && <DataError resource="pharmacy figures" onRetry={retryAll} />}
            <StatGroup aria-label="Pharmacy figures">
              {metrics.map((metric) => (
                <Stat
                  key={metric.title}
                  label={metric.title}
                  value={
                    <StatValue
                      isLoading={metric.loading}
                      isError={metric.error}
                      value={metric.value}
                      resource={metric.resource}
                    />
                  }
                  hint={metric.error ? 'Could not load' : metric.loading ? undefined : metric.hint}
                />
              ))}
            </StatGroup>
          </div>
        </TabsContent>

        <TabsContent value="refills">
          <RefillRequests />
        </TabsContent>

        <TabsContent value="tasks">
          <WorkflowTasks />
        </TabsContent>

        <TabsContent value="clinical">
          <ClinicalServices />
        </TabsContent>

        <TabsContent value="inventory">
          <InventoryDashboard />
        </TabsContent>
      </Tabs>
    </div>
  );
}
