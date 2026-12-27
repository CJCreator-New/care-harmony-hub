import { useState } from 'react';
import { usePrescriptionStats } from '@/lib/hooks/pharmacy';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { cn } from '@/lib/utils';
import { useInventoryAutomation } from '@/hooks/useInventoryAutomation';
import { useConsultations } from '@/hooks/useConsultations';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PrescriptionQueue } from './PrescriptionQueue';
import { ClinicalServices } from './ClinicalServices';
import { RefillRequests } from './RefillRequests';
import { WorkflowTasks } from './WorkflowTasks';
import {
  Pill,
  Settings,
  ClipboardList,
  BarChart3,
  Zap,
  AlertCircle,
  Activity,
  Package,
  Clock,
  CheckCircle2,
  RefreshCcw,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { InventoryDashboard } from './InventoryDashboard';
import { useSearchParams } from 'react-router-dom';
import { useEffect } from 'react';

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
    if (
      tab === 'refills' ||
      tab === 'queue' ||
      tab === 'tasks' ||
      tab === 'clinical' ||
      tab === 'inventory' ||
      tab === 'analytics'
    ) {
      setActiveTab(tab);
    }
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
      icon: <Clock className="h-4 w-4 text-warning" />,
      description: 'Waiting for dispensing',
      okTrend: stats?.pending ? `${stats.pending} awaiting` : 'Up to date',
    },
    {
      title: 'Dispensed Today',
      resource: 'dispensed prescriptions',
      value: stats?.dispensed ?? 0,
      loading: statsLoading,
      error: statsError,
      icon: <CheckCircle2 className="h-4 w-4 text-success" />,
      description: 'Completed orders',
      okTrend: stats?.dispensed ? `${stats.dispensed} total today` : 'None today',
    },
    {
      title: 'Active Consultations',
      resource: 'active consultations',
      value: activeConsultationCount,
      loading: consultationsLoading,
      error: consultationsError,
      icon: <Zap className="h-4 w-4 text-info" />,
      description: 'Requiring pharmacy review',
      okTrend: activeConsultationCount > 0 ? `${activeConsultationCount} open` : 'None pending',
    },
    {
      title: 'Inventory Alerts',
      resource: 'inventory alerts',
      value: inventoryAlertCount,
      loading: inventoryLoading,
      error: inventoryError,
      icon: <AlertCircle className="h-4 w-4 text-destructive" />,
      description: 'Items below threshold',
      okTrend: inventoryAlertCount > 0 ? `${inventoryAlertCount} unresolved` : 'Stock levels OK',
    },
  ].map((m) => ({
    ...m,
    trend: m.error ? 'Could not load' : m.loading ? '' : m.okTrend,
  }));

  return (
    <div className="space-y-6 container mx-auto px-4 py-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold">Pharmacist Command Center</h1>
          <p className="text-muted-foreground">
            Manage prescriptions, inventory, and clinical pharmacy services.
          </p>
        </div>
      </div>

      {/* Metrics Section */}
      {anyError && <DataError resource="pharmacy figures" onRetry={retryAll} />}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {metrics.map((metric) => (
          <Card key={metric.title}>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-muted-foreground">{metric.title}</p>
                  {/* div instead of p: Skeleton renders a <div> which cannot be a descendant of <p> */}
                  <div className="text-2xl font-bold">
                    <StatValue
                      isLoading={metric.loading}
                      isError={metric.error}
                      value={metric.value}
                      resource={metric.resource}
                    />
                  </div>
                </div>
                <div className="p-2 bg-muted rounded-full">{metric.icon}</div>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{metric.description}</span>
                <span
                  className={cn('font-medium', metric.error ? 'text-destructive' : 'text-success')}
                >
                  {metric.trend}
                </span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="overflow-x-auto">
          <TabsList className="grid min-w-[980px] w-full grid-cols-6">
            <TabsTrigger value="queue" className="flex gap-2">
              <ClipboardList className="h-4 w-4" />
              Prescription Queue
              {(stats?.pending || 0) > 0 && (
                <Badge
                  variant="destructive"
                  className="ml-2 h-5 w-5 p-0 flex items-center justify-center rounded-full text-xs"
                >
                  {stats?.pending}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="tasks" className="flex gap-2">
              <Zap className="h-4 w-4" />
              Workflow Tasks
            </TabsTrigger>
            <TabsTrigger value="refills" className="flex gap-2">
              <RefreshCcw className="h-4 w-4" />
              Refill Requests
            </TabsTrigger>
            <TabsTrigger value="clinical" className="flex gap-2">
              <Activity className="h-4 w-4" />
              Clinical Services
            </TabsTrigger>
            <TabsTrigger value="inventory" className="flex gap-2">
              <Package className="h-4 w-4" />
              Inventory & Stock
            </TabsTrigger>
            <TabsTrigger value="analytics" className="flex gap-2">
              <BarChart3 className="h-4 w-4" />
              Pharmacy Insights
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="queue" className="space-y-4">
          <PrescriptionQueue />
        </TabsContent>

        <TabsContent value="tasks" className="space-y-4">
          <WorkflowTasks />
        </TabsContent>

        <TabsContent value="refills" className="space-y-4">
          <RefillRequests />
        </TabsContent>

        <TabsContent value="clinical" className="space-y-4">
          <ClinicalServices />
        </TabsContent>

        <TabsContent value="inventory" className="space-y-4">
          <InventoryDashboard />
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Pharmacy Analytics</CardTitle>
              <CardDescription>
                Performance metrics and medication utilization trends
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {metrics.map((metric) => (
                  <div key={metric.title} className="p-4 rounded-lg border bg-muted/20">
                    <p className="text-sm text-muted-foreground">{metric.title}</p>
                    <div className="text-2xl font-bold">
                      <StatValue
                        isLoading={metric.loading}
                        isError={metric.error}
                        value={metric.value}
                        resource={metric.resource}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
