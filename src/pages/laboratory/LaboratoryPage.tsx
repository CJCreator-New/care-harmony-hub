import { useState } from 'react';
import { Plus, Scan, Search, TestTube2 } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';

import { DataError } from '@/components/common/DataStatus';
import { CreateLabOrderModal } from '@/components/lab/CreateLabOrderModal';
import { labCounts } from '@/components/lab/labCounts';
import { COLLECTED_STATUSES, IMAGING_CATEGORY, needsReadBack } from '@/components/lab/labOrder';
import { LabWorklist } from '@/components/lab/LabWorklist';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SkeletonTable } from '@/components/ui/skeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  FINISHED_LIMIT,
  useLabOrder,
  useLabOrderStats,
  useLabWorklist,
  type LabOrderWithPatient,
} from '@/hooks/useLabOrders';
import { usePermissions } from '@/hooks/usePermissions';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'collect', label: 'To collect' },
  { value: 'results', label: 'Waiting for result' },
  { value: 'finished', label: 'Finished' },
] as const;

type Filter = (typeof FILTERS)[number]['value'];

const STATUSES: Record<Filter, readonly string[] | null> = {
  all: null,
  collect: ['pending'],
  results: COLLECTED_STATUSES,
  finished: ['completed', 'cancelled'],
};

/** Links from before the two steps after the collection became one. */
const OLD_TABS: Record<string, Filter> = { collected: 'results', in_progress: 'results' };

function filterOf(tab: string | null): Filter {
  const known = FILTERS.find(({ value }) => value === tab)?.value;
  return known ?? OLD_TABS[tab ?? ''] ?? 'all';
}

/** A critical result that nobody has read back stays in the list whatever the filter is. */
const matches = (filter: Filter) => (order: LabOrderWithPatient) =>
  needsReadBack(order) || (STATUSES[filter]?.includes(order.status) ?? true);

export default function LaboratoryPage() {
  const [params, setParams] = useSearchParams();
  const linkedId = params.get('id');
  const [isOrdering, setIsOrdering] = useState(false);
  const { data: stats, isPending: isCounting, isError: isUncounted } = useLabOrderStats();
  const { actingRole, can } = usePermissions();

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Laboratory"
          description={isUncounted ? 'The counts could not be loaded' : stats && labCounts(stats)}
          descriptionPending={isCounting}
          actions={
            // The database takes a new order from a doctor only.
            actingRole === 'doctor' &&
            can('lab:write') && (
              <Button onClick={() => setIsOrdering(true)}>
                <Plus aria-hidden="true" />
                New lab order
              </Button>
            )
          }
        />
        {linkedId ? (
          <LinkedOrder
            id={linkedId}
            opensReadBack={params.get('step') === 'read-back'}
            onShowAll={() => setParams({})}
          />
        ) : (
          <Orders
            filter={filterOf(params.get('tab'))}
            onFilterChange={(filter) =>
              setParams(filter === 'all' ? {} : { tab: filter }, { replace: true })
            }
          />
        )}
      </div>
      <CreateLabOrderModal open={isOrdering} onOpenChange={setIsOrdering} />
    </DashboardLayout>
  );
}

const LoadingOrders = () => (
  <div role="status" aria-label="Loading lab orders">
    <SkeletonTable rows={6} columns={5} />
  </div>
);

interface OrdersProps {
  filter: Filter;
  onFilterChange: (filter: Filter) => void;
}

function Orders({ filter, onFilterChange }: OrdersProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const search = useDebouncedValue(searchTerm.trim(), 300);
  const { data, isError, refetch } = useLabWorklist(search);
  const orders = data?.orders.filter(matches(filter));
  const isNarrowed = !!search || filter !== 'all';

  return (
    <section aria-label="Lab orders" className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 basis-64 sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search lab orders by patient, MRN or test"
            placeholder="Patient, MRN or test"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            className="pl-9"
          />
        </div>
        <SegmentedControl
          label="Show"
          className="flex-wrap"
          value={filter}
          onValueChange={onFilterChange}
          options={[...FILTERS]}
        />
      </div>

      {isError ? (
        <DataError resource="lab orders" onRetry={() => void refetch()} />
      ) : !data || !orders ? (
        <LoadingOrders />
      ) : orders.length > 0 ? (
        <LabWorklist orders={orders} />
      ) : (
        <div className="surface">
          <EmptyState
            icon={TestTube2}
            title={isNarrowed ? 'No lab order matches' : 'No lab orders'}
            description={
              search
                ? `Nothing found for “${search}”. The search looks at patient names, MRNs and tests.`
                : isNarrowed
                  ? 'Nothing is at this step now.'
                  : 'A test appears here as soon as a doctor orders it.'
            }
            action={
              isNarrowed && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearchTerm('');
                    onFilterChange('all');
                  }}
                >
                  Show all orders
                </Button>
              )
            }
          />
        </div>
      )}

      {data?.openCut && (
        <p className="text-sm text-muted-foreground">
          There are more open orders than fit here. Search for a patient to see the others.
        </p>
      )}
      {data?.finishedCut && (filter === 'all' || filter === 'finished') && (
        <p className="text-sm text-muted-foreground">
          Only the newest {FINISHED_LIMIT} finished orders are listed. Search for a patient to find
          older ones.
        </p>
      )}
    </section>
  );
}

interface LinkedOrderProps {
  id: string;
  opensReadBack: boolean;
  onShowAll: () => void;
}

/** Global search and the bar for critical results link to one order. */
function LinkedOrder({ id, opensReadBack, onShowAll }: LinkedOrderProps) {
  const { data: order, isPending, isError, refetch } = useLabOrder(id);
  // The same link pressed again opens the read-back again.
  const visit = useLocation().key;
  return (
    <section aria-label="Lab order" className="space-y-4">
      {isError ? (
        <DataError resource="this lab order" onRetry={() => void refetch()} />
      ) : isPending ? (
        <LoadingOrders />
      ) : order?.test_category === IMAGING_CATEGORY ? (
        <div className="surface">
          <EmptyState
            icon={Scan}
            title={`${order.test_name} is a scan`}
            description="Scans have a page of their own."
            action={
              <Button asChild>
                <Link to="/radiology">Open radiology</Link>
              </Button>
            }
          />
        </div>
      ) : order ? (
        <LabWorklist key={visit} orders={[order]} opensReadBack={opensReadBack} />
      ) : (
        <div className="surface">
          <EmptyState
            icon={TestTube2}
            title="This lab order was not found"
            description="It may belong to another hospital, or the link is not complete."
          />
        </div>
      )}
      <Button variant="outline" onClick={onShowAll}>
        Show all orders
      </Button>
    </section>
  );
}
