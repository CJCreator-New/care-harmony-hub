import { AdminRepairTool } from '@/components/admin/AdminRepairTool';
import { DepartmentManagement } from '@/components/admin/DepartmentManagement';
import { NeedsAttention } from '@/components/admin/NeedsAttention';
import { ResourceManagement } from '@/components/admin/ResourceManagement';
import { TodayInFigures } from '@/components/admin/TodayInFigures';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/contexts/AuthContext';
import { useQueueRealtime } from '@/hooks/useQueue';
import { DashboardPageTransition, DashboardSection } from './DashboardPageTransition';

/** An admin's day: what needs someone now, then the figures, then what is set up rarely. */
export function AdminDashboard() {
  const { hospital, roles } = useAuth();
  const needsRepair = !hospital || !roles.includes('admin');
  useQueueRealtime();

  return (
    <DashboardPageTransition className="space-y-6">
      <DashboardSection>
        <PageHeader title="Dashboard" description={hospital?.name} />
      </DashboardSection>

      {needsRepair && (
        <DashboardSection>
          <AdminRepairTool />
        </DashboardSection>
      )}

      <DashboardSection>
        <Tabs defaultValue="today">
          <TabsList>
            <TabsTrigger value="today">Today</TabsTrigger>
            <TabsTrigger value="departments">Departments</TabsTrigger>
            <TabsTrigger value="resources">Resources</TabsTrigger>
          </TabsList>
          <TabsContent value="today" className="space-y-8">
            <NeedsAttention />
            <TodayInFigures />
          </TabsContent>
          <TabsContent value="departments">
            <DepartmentManagement />
          </TabsContent>
          <TabsContent value="resources">
            <ResourceManagement />
          </TabsContent>
        </Tabs>
      </DashboardSection>
    </DashboardPageTransition>
  );
}
