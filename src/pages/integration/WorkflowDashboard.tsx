import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PageHeader } from '@/components/ui/page-header';
import { TaskList } from '@/components/workflow/TaskList';
import { WaitingWork } from '@/components/workflow/WaitingWork';

/** Hand-offs: what a colleague gave to you, and where work waits between teams. */
export default function WorkflowDashboard() {
  return (
    <DashboardLayout>
      <div className="load-in-order max-w-3xl space-y-8">
        <PageHeader title="Hand-offs" />
        <TaskList />
        <WaitingWork />
      </div>
    </DashboardLayout>
  );
}
