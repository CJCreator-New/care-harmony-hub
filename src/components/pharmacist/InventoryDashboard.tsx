import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, Search } from 'lucide-react';

import { DataError, displayStat } from '@/components/common/DataStatus';
import { MedicationStockList } from '@/components/inventory/MedicationStockList';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { SkeletonTable } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useMedications, useMedicationStats } from '@/lib/hooks/pharmacy';

export function InventoryDashboard() {
  const [searchTerm, setSearchTerm] = useState('');
  const { data: medications, isLoading, isError, refetch } = useMedications();
  const { data: stats, isLoading: statsLoading, isError: statsError } = useMedicationStats();

  const filteredMeds = medications?.filter(
    (med) =>
      med.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      med.generic_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      med.category?.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const stat = (value: number | undefined) =>
    displayStat({ isLoading: statsLoading, isError: statsError, value });

  return (
    <section aria-label="Stock" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full min-w-0 sm:w-auto sm:max-w-md sm:flex-1 sm:basis-56">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search stock"
            placeholder="Name, generic name or category"
            className="pl-9"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <Button variant="outline" asChild>
          <Link to="/inventory">Manage inventory</Link>
        </Button>
      </div>

      {isError ? (
        <DataError resource="inventory" onRetry={() => refetch()} />
      ) : isLoading ? (
        <div role="status" aria-label="Loading inventory">
          <SkeletonTable rows={6} columns={6} />
        </div>
      ) : !filteredMeds?.length ? (
        <div className="surface">
          {searchTerm ? (
            <EmptyState
              icon={Search}
              title="No medications match"
              description={`Nothing found for "${searchTerm}".`}
              action={
                <Button variant="outline" onClick={() => setSearchTerm('')}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState icon={Package} title="No medications yet" />
          )}
        </div>
      ) : (
        <MedicationStockList medications={filteredMeds} />
      )}

      {/* Below a list of unknown length: shown once the list has its height. */}
      {!isLoading && (
        <StatGroup aria-label="Stock figures">
          <Stat
            label="Out of stock"
            value={stat(stats?.outOfStock)}
            tone={stats?.outOfStock ? 'critical' : 'neutral'}
          />
          <Stat
            label="Low stock"
            value={stat(stats?.lowStock)}
            tone={stats?.lowStock ? 'warning' : 'neutral'}
          />
          <Stat
            label="Expiring in 30 days"
            value={stat(stats?.expiringSoon)}
            tone={stats?.expiringSoon ? 'warning' : 'neutral'}
          />
          <Stat label="Items stocked" value={stat(stats?.total)} />
        </StatGroup>
      )}
    </section>
  );
}
