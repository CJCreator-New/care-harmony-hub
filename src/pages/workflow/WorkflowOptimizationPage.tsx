import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/ui/page-header';
import { UnifiedCommunicationHub } from '@/components/workflow/UnifiedCommunicationHub';
import { WorkflowRulesEngine } from '@/components/workflow/WorkflowRulesEngine';
import { WorkflowPerformanceMonitor } from '@/components/workflow/WorkflowPerformanceMonitor';
import { EnhancedTaskManagement } from '@/components/workflow/EnhancedTaskManagement';
import { RoleHandoffStatusPanel } from '@/components/workflow/RoleHandoffStatusPanel';

export default function WorkflowOptimizationPage() {
  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Workflow optimization"
          description="Where patients and orders are waiting between roles."
        />

        <Tabs defaultValue="handoffs">
          <TabsList>
            <TabsTrigger value="handoffs">Handoffs</TabsTrigger>
            <TabsTrigger value="performance">Performance</TabsTrigger>
            <TabsTrigger value="tasks">Tasks</TabsTrigger>
            <TabsTrigger value="communication">Messages</TabsTrigger>
            <TabsTrigger value="automation">Automation rules</TabsTrigger>
          </TabsList>

          <TabsContent value="handoffs">
            <RoleHandoffStatusPanel />
          </TabsContent>
          <TabsContent value="performance">
            <WorkflowPerformanceMonitor />
          </TabsContent>
          <TabsContent value="tasks">
            <EnhancedTaskManagement />
          </TabsContent>
          <TabsContent value="communication">
            <UnifiedCommunicationHub />
          </TabsContent>
          <TabsContent value="automation">
            <WorkflowRulesEngine />
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}
