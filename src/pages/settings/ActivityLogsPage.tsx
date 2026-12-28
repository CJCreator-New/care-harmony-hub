import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { AdminProtectedPage } from '@/components/auth/ProtectedPage';
import { AuditLogViewer } from '@/components/audit/AuditLogViewer';
import { DataExportTool } from '@/components/audit/DataExportTool';
import { PageHeader } from '@/components/ui/page-header';

function ActivityLogsPageContent() {
  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader title="Activity logs" description="Who did what in this hospital, and when" />
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <AuditLogViewer />
          <DataExportTool />
        </div>
      </div>
    </DashboardLayout>
  );
}

// Export wrapped with protection layer to prevent unauthorized direct access
export default function ActivityLogsPage() {
  return (
    <AdminProtectedPage label="Activity Logs">
      <ActivityLogsPageContent />
    </AdminProtectedPage>
  );
}
