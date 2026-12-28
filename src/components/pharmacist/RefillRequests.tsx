import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { RefreshCw } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { PrescriptionItemLines } from '@/components/pharmacy/PrescriptionSummary';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SkeletonList } from '@/components/ui/skeleton';
import {
  useHospitalRefillRequests,
  useUpdateRefillRequest,
  type RefillAnswer,
} from '@/hooks/useRefillRequests';

type RefillView = 'pending' | 'processed';

const STATUS: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  pending: { label: 'Pending', variant: 'warning' },
  approved: { label: 'Approved', variant: 'info' },
  denied: { label: 'Denied', variant: 'destructive' },
  fulfilled: { label: 'Fulfilled', variant: 'success' },
};

export function RefillRequests() {
  const [view, setView] = useState<RefillView>('pending');
  const {
    data: requests = [],
    isLoading,
    isError,
    refetch,
  } = useHospitalRefillRequests(view === 'pending' ? 'pending' : undefined);
  const updateRefillMutation = useUpdateRefillRequest();

  const shown = requests.filter((r) => (r.status === 'pending') === (view === 'pending'));

  // The hook says so when it is not saved, and the row keeps its buttons.
  const handleRefillAction = (id: string, status: RefillAnswer) =>
    updateRefillMutation.mutate({ id, status });

  return (
    <section aria-label="Refill requests" className="space-y-4">
      <SegmentedControl<RefillView>
        label="Refill requests to show"
        value={view}
        onValueChange={setView}
        options={[
          { value: 'pending', label: 'Pending' },
          { value: 'processed', label: 'Processed' },
        ]}
      />

      {isError ? (
        <DataError resource="refill requests" onRetry={() => refetch()} />
      ) : isLoading ? (
        <div role="status" aria-label="Loading refill requests">
          <SkeletonList items={5} />
        </div>
      ) : shown.length === 0 ? (
        <div className="surface">
          <EmptyState
            icon={RefreshCw}
            title={`No ${view} refill requests`}
            description={
              view === 'pending'
                ? 'Requests from patients show here.'
                : 'Requests show here after you approve or deny them.'
            }
          />
        </div>
      ) : (
        <ul className="surface divide-y text-sm">
          {shown.map((request) => {
            const patient = `${request.patient?.first_name ?? ''} ${request.patient?.last_name ?? ''}`;
            const status = STATUS[request.status] ?? {
              label: request.status,
              variant: 'secondary' as const,
            };
            const forPatient = <span className="sr-only"> refill for {patient}</span>;
            return (
              <li key={request.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 p-4">
                <div className="min-w-0 flex-1 basis-44">
                  <p className="break-words font-medium">{patient}</p>
                  <p className="identifier text-muted-foreground">{request.patient?.mrn}</p>
                </div>
                <div className="min-w-0 flex-1 basis-56">
                  <PrescriptionItemLines items={request.prescription?.prescription_items} />
                </div>
                <div className="min-w-0 flex-1 basis-44">
                  <p className="break-words">{request.reason || 'No reason given'}</p>
                  <p className="text-muted-foreground">
                    Asked {format(parseISO(request.requested_at), 'd MMM yyyy')}
                  </p>
                </div>
                <Badge variant={status.variant}>{status.label}</Badge>
                <div className="flex w-full flex-wrap gap-2 sm:w-44 sm:justify-end">
                  {request.status === 'pending' && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleRefillAction(request.id, 'denied')}
                        disabled={updateRefillMutation.isPending}
                      >
                        Deny
                        {forPatient}
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleRefillAction(request.id, 'approved')}
                        disabled={updateRefillMutation.isPending}
                      >
                        Approve
                        {forPatient}
                      </Button>
                    </>
                  )}
                  {request.status === 'approved' && (
                    <p className="w-full text-muted-foreground sm:text-right">
                      Dispense the doctor’s new prescription first.
                    </p>
                  )}
                  {request.status === 'approved' && (
                    <Button
                      size="sm"
                      onClick={() => handleRefillAction(request.id, 'fulfilled')}
                      disabled={updateRefillMutation.isPending}
                    >
                      Mark fulfilled
                      {forPatient}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
