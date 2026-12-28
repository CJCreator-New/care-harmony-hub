import { useMemo, useState } from 'react';
import { Package, Pencil, Plus, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { DataError } from '@/components/common/DataStatus';
import { ChangeStockDialog } from '@/components/inventory/ChangeStockDialog';
import { ItemDialog } from '@/components/inventory/ItemDialog';
import { StockList } from '@/components/inventory/StockList';
import {
  STOCK_FILTERS,
  countStock,
  isStockFilter,
  sortByNeed,
  type StockFilter,
  type StockProduct,
} from '@/components/inventory/stock';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { OrderDialog } from '@/components/suppliers/OrderDialog';
import { orderHistory, stillToOrder } from '@/components/suppliers/orders';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SkeletonTable } from '@/components/ui/skeleton';
import { usePermissions } from '@/hooks/usePermissions';
import { useStock } from '@/hooks/useStock';
import { usePurchaseOrders } from '@/hooks/useSuppliers';
import { supabase } from '@/integrations/supabase/client';
import { useMedicationsRealtime } from '@/lib/hooks/pharmacy';

export default function InventoryPage() {
  useMedicationsRealtime();
  const canChange = usePermissions().can('inventory:write');

  const [params, setParams] = useSearchParams();
  const show = params.get('show');
  const filter: StockFilter = isStockFilter(show) ? show : 'all';
  const setFilter = (next: StockFilter) =>
    setParams(next === 'all' ? {} : { show: next }, { replace: true });

  const [searchTerm, setSearchTerm] = useState('');
  const [item, setItem] = useState<StockProduct | 'new' | null>(null);
  const [changing, setChanging] = useState<StockProduct | null>(null);
  const [isOrdering, setIsOrdering] = useState(false);

  const { products, isLoading, isError, refetch } = useStock();
  const orders = usePurchaseOrders();
  const counts = products && countStock(products);
  const history = useMemo(
    () => (products && orders.data ? orderHistory(orders.data, products) : undefined),
    [products, orders.data]
  );
  const toOrder =
    products && history
      ? products.filter((product) => stillToOrder(product, history) > 0).length
      : 0;

  const words = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = sortByNeed(
    products?.filter((product) => {
      if (!STOCK_FILTERS[filter](product)) return false;
      const text = product.batches
        .map((one) =>
          [one.name, one.generic_name, one.strength, one.category, one.batch_number].join(' ')
        )
        .join(' ')
        .toLowerCase();
      return words.every((word) => text.includes(word));
    }) ?? []
  );

  const [isTelling, setIsTelling] = useState(false);
  const tellTeam = async () => {
    setIsTelling(true);
    const { data, error } = await supabase.functions.invoke<{ told: number; alreadyTold: number }>(
      'check-low-stock'
    );
    setIsTelling(false);
    if (error || typeof data?.told !== 'number') toast.error('Nobody got a notice. Try again.');
    else if (data.told > 0)
      toast.success(
        `${data.told} ${data.told === 1 ? 'person has' : 'people have'} a notice in the app`
      );
    else if (data.alreadyTold > 0)
      toast.info('Everybody has a notice already that they have not read yet');
    else toast.info('No notice was needed: nothing is low or out of date');
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Inventory"
          description={
            isError
              ? 'Stock counts unavailable'
              : counts
                ? `${counts.out} out of stock, ${counts.low} low, ${counts.expiring} expiring within 30 days, ${counts.expired} out of date`
                : 'Counting stock'
          }
          actions={
            canChange && (
              <>
                <Button variant="outline" onClick={() => setItem('new')} disabled={!products}>
                  <Plus aria-hidden="true" />
                  Add item
                </Button>
                <Button onClick={() => setIsOrdering(true)} disabled={toOrder === 0}>
                  {toOrder > 0 ? `Order these (${toOrder})` : 'Nothing to order'}
                </Button>
              </>
            )
          }
        />

        <section aria-label="Medicine stock" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              label="Stock to show"
              value={filter}
              onValueChange={setFilter}
              options={[
                { value: 'all', label: 'All', count: counts?.total },
                { value: 'order', label: 'Low or out', count: counts && counts.low + counts.out },
                { value: 'expiring', label: 'Expiring soon', count: counts?.expiring },
                { value: 'expired', label: 'Out of date', count: counts?.expired },
              ]}
            />
            <div className="relative w-full min-w-0 sm:w-auto sm:max-w-md sm:flex-1 sm:basis-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search the stock"
                placeholder="Name, category or batch number"
                className="pl-9"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
              />
            </div>
            {filter === 'order' && rows.length > 0 && (
              <Button variant="ghost" onClick={() => void tellTeam()} loading={isTelling}>
                Give the team a notice
              </Button>
            )}
          </div>
          {orders.isError && (
            <DataError
              resource="the orders, so what is on its way does not show"
              onRetry={() => void orders.refetch()}
            />
          )}

          {isError ? (
            <DataError resource="the stock" onRetry={() => void refetch()} />
          ) : isLoading || !products ? (
            <div role="status" aria-label="Loading the stock">
              <SkeletonTable rows={8} columns={6} />
            </div>
          ) : rows.length > 0 ? (
            <StockList
              products={rows}
              onOrder={history?.onOrder}
              renderActions={(product) =>
                canChange && (
                  <>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 touch:size-11"
                      onClick={() => setItem(product)}
                      aria-label={`Edit ${product.batches[0].name} ${product.batches[0].strength ?? ''}`}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setChanging(product)}>
                      Change stock
                      <span className="sr-only">
                        {` of ${product.batches[0].name} ${product.batches[0].strength ?? ''}`}
                      </span>
                    </Button>
                  </>
                )
              }
            />
          ) : (
            <div className="surface">
              {products.length > 0 ? (
                <EmptyState
                  icon={Search}
                  title={words.length > 0 ? 'Nothing matches' : 'Nothing here'}
                  description={
                    words.length > 0
                      ? 'Check the spelling, or show all items.'
                      : 'No item needs this today.'
                  }
                  action={
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearchTerm('');
                        setFilter('all');
                      }}
                    >
                      Show all items
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={Package}
                  title="No items yet"
                  description="Add the medicines you keep. The app then counts what is low."
                />
              )}
            </div>
          )}
        </section>
      </div>

      <ItemDialog item={item} products={products ?? []} onClose={() => setItem(null)} />
      <ChangeStockDialog product={changing} onClose={() => setChanging(null)} />
      {products && history && (
        <OrderDialog
          open={isOrdering}
          onOpenChange={setIsOrdering}
          products={products}
          history={history}
          isLowStock
        />
      )}
    </DashboardLayout>
  );
}
