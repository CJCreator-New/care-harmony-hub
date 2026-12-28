import { FileQuestion } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import { DataError } from '@/components/common/DataStatus';
import { VisitWorkflow } from '@/components/consultations/VisitWorkflow';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton, SkeletonForm } from '@/components/ui/skeleton';
import { useConsultation } from '@/hooks/useConsultations';

export default function ConsultationWorkflowPage() {
  const { id } = useParams<{ id: string }>();
  const { data: consultation, isLoading, error, refetch } = useConsultation(id);

  if (isLoading) {
    return (
      <DashboardLayout>
        <div role="status" aria-label="Loading consultation" className="space-y-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-6 w-full" />
          <div className="surface p-5">
            <SkeletonForm fields={5} />
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      {consultation ? (
        // The next patient's note starts afresh: nothing typed here may carry over.
        <VisitWorkflow
          key={consultation.id}
          consultation={consultation}
          onReload={() => void refetch()}
        />
      ) : (
        <div className="space-y-6">
          <PageHeader
            title="Consultation"
            actions={
              <Button variant="outline" asChild>
                <Link to="/consultations">Back to consultations</Link>
              </Button>
            }
          />
          {error ? (
            <DataError resource="this consultation" onRetry={() => refetch()} />
          ) : (
            <EmptyState
              className="surface"
              icon={FileQuestion}
              title="Consultation not found"
              description="It may have been removed, or the link is incomplete."
            />
          )}
        </div>
      )}
    </DashboardLayout>
  );
}
