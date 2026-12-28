import { Link, useNavigate } from 'react-router-dom';

import { DataError, displayStat } from '@/components/common/DataStatus';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useStock } from '@/hooks/useStock';
import { useMedicationsRealtime } from '@/lib/hooks/pharmacy';

import { StockBadges } from './StockList';
import { amount, countStock, medicineName, sortByNeed, type StockFilter } from './stock';

const VISIBLE = 5;

/** The stock on the pharmacist's dashboard: the same counts as the Inventory page. */
export function StockBlock() {
  useMedicationsRealtime();
  const navigate = useNavigate();
  const { products, isLoading, isError, refetch } = useStock();
  const counts = products && countStock(products);
  const needy = sortByNeed(
    products?.filter(({ level, expired }) => level !== 'ok' || expired > 0) ?? []
  );

  const stat = (value: number | undefined) => displayStat({ isLoading, isError, value });
  const show = (filter: StockFilter) => () => navigate(`/inventory?show=${filter}`);

  return (
    <section aria-labelledby="stock-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="stock-heading" className="text-base font-semibold">
          Stock
        </h2>
        <Link to="/inventory" className="text-sm font-medium text-primary hover:underline">
          Open inventory
        </Link>
      </div>
      {isError && <DataError resource="the stock" onRetry={() => void refetch()} />}
      <StatGroup>
        <Stat
          label="Out of stock"
          value={stat(counts?.out)}
          tone={counts?.out ? 'critical' : 'neutral'}
          onClick={show('order')}
        />
        <Stat
          label="Low"
          value={stat(counts?.low)}
          tone={counts?.low ? 'warning' : 'neutral'}
          onClick={show('order')}
        />
        <Stat
          label="Expiring in 30 days"
          value={stat(counts?.expiring)}
          tone={counts?.expiring ? 'warning' : 'neutral'}
          onClick={show('expiring')}
        />
        <Stat
          label="Out of date"
          value={stat(counts?.expired)}
          tone={counts?.expired ? 'critical' : 'neutral'}
          onClick={show('expired')}
        />
      </StatGroup>
      {isLoading ? (
        <div role="status" aria-label="Loading the stock" className="surface space-y-3 p-4">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
        </div>
      ) : (
        needy.length > 0 && (
          <div className="surface text-sm">
            <ul aria-label="Stock that needs attention" className="divide-y">
              {needy.slice(0, VISIBLE).map((product) => (
                <li
                  key={product.key}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3"
                >
                  <div className="min-w-0 flex-1 basis-44">
                    <p className="break-words font-medium">{medicineName(product.batches[0])}</p>
                    <p className="text-muted-foreground">
                      {amount(product.usable, product.batches[0].unit)} in stock, order at{' '}
                      {product.minimum.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <StockBadges product={product} />
                </li>
              ))}
            </ul>
            <p className="border-t px-4 py-3 text-muted-foreground">
              {needy.length > VISIBLE && `${VISIBLE} of ${needy.length} shown. `}
              <Link to="/inventory?show=order" className="text-primary hover:underline">
                Order what is low
              </Link>
            </p>
          </div>
        )
      )}
    </section>
  );
}
