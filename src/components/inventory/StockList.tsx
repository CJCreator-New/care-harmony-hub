import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

import {
  amount,
  dateText,
  isExpired,
  isExpiring,
  medicineName,
  priceText,
  type StockProduct,
} from './stock';

const PAGE = 100;
const BATCHES_SHOWN = 3;

interface StockListProps {
  products: readonly StockProduct[];
  /** Units on their way, by product. */
  onOrder?: ReadonlyMap<string, number>;
  renderActions: (product: StockProduct) => React.ReactNode;
}

export function StockBadges({ product }: { product: StockProduct }) {
  const { level, expired, expiring } = product;
  if (level === 'ok' && !expired && !expiring)
    return <span className="text-muted-foreground">In stock</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {level === 'out' && <Badge variant="destructive">Out of stock</Badge>}
      {level === 'low' && <Badge variant="warning">Low</Badge>}
      {expired > 0 && (
        <Badge variant="destructive">{expired.toLocaleString('en-IN')} out of date</Badge>
      )}
      {expiring > 0 && (
        <Badge variant="warning">{expiring.toLocaleString('en-IN')} expire soon</Badge>
      )}
    </span>
  );
}

function Level({ product, coming }: { product: StockProduct; coming: number }) {
  const { unit } = product.batches[0];
  return (
    <>
      <span
        className={cn(
          'block font-medium',
          product.level === 'out' && 'text-destructive',
          product.level === 'low' && 'text-warning'
        )}
      >
        {amount(product.usable, unit)}
      </span>
      <span className="block text-xs text-muted-foreground">
        Order at {product.minimum.toLocaleString('en-IN')}
        {coming > 0 && `, ${coming.toLocaleString('en-IN')} on order`}
      </span>
    </>
  );
}

/** The batches on the shelf, what to use first at the top. */
function Batches({ product }: { product: StockProduct }) {
  const onShelf = product.batches.filter((batch) => batch.current_stock > 0);
  if (onShelf.length === 0) return <span className="text-muted-foreground">None on the shelf</span>;
  const hidden = onShelf.length - BATCHES_SHOWN;
  return (
    <ul className="space-y-1">
      {onShelf.slice(0, BATCHES_SHOWN).map((batch) => (
        <li key={batch.id} className="flex flex-wrap gap-x-2">
          <span className="identifier">{batch.batch_number || 'No batch number'}</span>
          <span
            className={cn(
              'whitespace-nowrap text-muted-foreground',
              isExpired(batch) && 'text-destructive',
              isExpiring(batch) && 'text-warning'
            )}
          >
            {batch.expiry_date
              ? `${isExpired(batch) ? 'out of date since' : 'until'} ${dateText(batch.expiry_date)}`
              : 'no expiry date'}
          </span>
          {onShelf.length > 1 && (
            <span className="whitespace-nowrap text-muted-foreground">
              {amount(batch.current_stock, batch.unit)}
            </span>
          )}
        </li>
      ))}
      {hidden > 0 && <li className="text-muted-foreground">and {hidden} more</li>}
    </ul>
  );
}

const secondLine = ({ batches: [{ generic_name, form, category }] }: StockProduct) =>
  [generic_name, form, category]
    .filter(
      (part, index, all) =>
        part && all.findIndex((other) => other?.toLowerCase() === part.toLowerCase()) === index
    )
    .join(', ');

/** The stock by medicine, with its batches. A table, or cards on a phone. */
export function StockList({ products, onOrder, renderActions }: StockListProps) {
  const [shown, setShown] = useState(PAGE);
  const rows = products.slice(0, shown);
  return (
    <div className="space-y-4">
      <div className="surface hidden md:block">
        <Table scrollLabel="Medicine stock">
          <TableHeader>
            <TableRow>
              <TableHead>Medicine</TableHead>
              <TableHead>In stock</TableHead>
              <TableHead>Batches</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((product) => (
              <TableRow key={product.key}>
                <TableCell>
                  <span className="font-medium">{medicineName(product.batches[0])}</span>
                  <span className="block text-xs text-muted-foreground">{secondLine(product)}</span>
                </TableCell>
                <TableCell>
                  <Level product={product} coming={onOrder?.get(product.key) ?? 0} />
                </TableCell>
                <TableCell>
                  <Batches product={product} />
                </TableCell>
                <TableCell>
                  <StockBadges product={product} />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {priceText(product.batches[0].unit_price)}
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-2">{renderActions(product)}</div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <TableCardList>
        {rows.map((product) => (
          <TableCard
            key={product.key}
            title={
              <span className="flex flex-wrap items-start justify-between gap-2">
                <span className="min-w-0 break-words">{medicineName(product.batches[0])}</span>
                <StockBadges product={product} />
              </span>
            }
            fields={[
              {
                label: 'In stock',
                value: <Level product={product} coming={onOrder?.get(product.key) ?? 0} />,
              },
              { label: 'Price', value: priceText(product.batches[0].unit_price) },
              { label: 'Batches', value: <Batches product={product} /> },
            ]}
            actions={renderActions(product)}
          />
        ))}
      </TableCardList>
      {products.length > shown && (
        <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground">
          {shown} of {products.length.toLocaleString('en-IN')} shown
          <Button variant="outline" size="sm" onClick={() => setShown(shown + PAGE)}>
            Show more
          </Button>
        </div>
      )}
    </div>
  );
}
