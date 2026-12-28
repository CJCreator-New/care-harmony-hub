import { memo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { PatientQueue } from './PatientQueue';
import { UpcomingAppointments } from './UpcomingAppointments';
import { RecentActivity } from './RecentActivity';
import { AdminRepairTool } from '@/components/admin/AdminRepairTool';
import { AdminAnalytics } from '@/components/admin/AdminAnalytics';
import { ResourceManagement } from '@/components/admin/ResourceManagement';
import { DepartmentManagement } from '@/components/admin/DepartmentManagement';
import { StaffOnboardingWizard } from '@/components/admin/StaffOnboardingWizard';
import { RealTimeDashboard } from '@/components/admin/RealTimeDashboard';
import { WorkflowOrchestrationPanel } from '@/components/admin/WorkflowOrchestrationPanel';
import { WorkflowMetricsDashboard } from '@/components/workflow/WorkflowMetricsDashboard';
import { StaffPerformanceMetrics } from '@/components/analytics/StaffPerformanceMetrics';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DashboardPageTransition, DashboardSection } from './DashboardPageTransition';

export function AdminDashboardComponent() {
  const { hospital, roles } = useAuth();
  const needsRepair = !hospital || !roles.includes('admin');

  return (
    <DashboardPageTransition className="space-y-6">
      <DashboardSection>
        <PageHeader
          title="Dashboard"
          description={hospital?.name}
          actions={<StaffOnboardingWizard />}
        />
      </DashboardSection>

      {needsRepair && (
        <DashboardSection>
          <AdminRepairTool />
        </DashboardSection>
      )}

      <DashboardSection>
        <AdminAnalytics />
      </DashboardSection>

      <DashboardSection>
        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="monitoring">Monitoring</TabsTrigger>
            <TabsTrigger value="workflows">Automation</TabsTrigger>
            <TabsTrigger value="resources">Resources</TabsTrigger>
            <TabsTrigger value="departments">Departments</TabsTrigger>
            <TabsTrigger value="performance">Staff performance</TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="min-w-0 space-y-6 lg:col-span-2">
                <PatientQueue />
                <UpcomingAppointments />
              </div>
              <div className="min-w-0">
                <RecentActivity />
              </div>
            </div>
            <WorkflowMetricsDashboard />
          </TabsContent>
          <TabsContent value="monitoring">
            <RealTimeDashboard />
          </TabsContent>
          <TabsContent value="workflows">
            <WorkflowOrchestrationPanel />
          </TabsContent>
          <TabsContent value="resources">
            <ResourceManagement />
          </TabsContent>
          <TabsContent value="departments">
            <DepartmentManagement />
          </TabsContent>
          <TabsContent value="performance">
            <StaffPerformanceMetrics role="admin" />
          </TabsContent>
        </Tabs>
      </DashboardSection>
    </DashboardPageTransition>
  );
}

export const AdminDashboard = memo(AdminDashboardComponent);
