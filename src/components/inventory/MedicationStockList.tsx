import { format } from 'date-fns';

import { Badge } from '@/components/ui/badge';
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
import type { Medication } from '@/lib/hooks/pharmacy';
import { formatCurrency } from '@/lib/currency';
import { cn } from '@/lib/utils';

import { isExpired, isExpiring, isLow, isOut, sortByNeed } from './stock';

interface MedicationStockListProps {
  medications: readonly Medication[];
  renderAction?: (medication: Medication) => React.ReactNode;
}

function StockLevel({ med }: { med: Medication }) {
  return (
    <>
      <span
        className={cn(
          'font-medium',
          isOut(med) ? 'text-destructive' : isLow(med) && 'text-warning'
        )}
      >
        {med.current_stock} {med.unit} left
      </span>
      <span className="text-muted-foreground">, reorder at {med.minimum_stock}</span>
    </>
  );
}

function StockBadges({ med }: { med: Medication }) {
  if (!isLow(med) && !isExpiring(med))
    return <span className="text-muted-foreground">In stock</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {isOut(med) ? (
        <Badge variant="destructive">Out of stock</Badge>
      ) : (
        isLow(med) && <Badge variant="warning">Low stock</Badge>
      )}
      {isExpired(med) ? (
        <Badge variant="destructive">Expired</Badge>
      ) : (
        isExpiring(med) && <Badge variant="warning">Expires soon</Badge>
      )}
    </span>
  );
}

const expiry = (med: Medication) =>
  med.expiry_date ? format(new Date(med.expiry_date), 'd MMM yyyy') : 'Not recorded';

const price = (med: Medication) =>
  med.unit_price != null ? formatCurrency(med.unit_price) : 'Not set';

const secondLine = (med: Medication) =>
  [med.generic_name, med.form, med.category]
    .filter(
      (part, index, all) =>
        part && all.findIndex((p) => p?.toLowerCase() === part.toLowerCase()) === index
    )
    .join(', ');

/** Stock of every medication, the ones that need someone first. A table, or rows on a phone. */
export function MedicationStockList({ medications, renderAction }: MedicationStockListProps) {
  const rows = sortByNeed(medications);
  return (
    <>
      <div className="surface hidden md:block">
        <Table scrollLabel="Medication stock">
          <TableHeader>
            <TableRow>
              <TableHead>Medication</TableHead>
              <TableHead>Batch</TableHead>
              <TableHead>Stock</TableHead>
              <TableHead>Expiry</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Unit price</TableHead>
              {renderAction && <TableHead className="text-right">Action</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((med) => (
              <TableRow key={med.id}>
                <TableCell>
                  <span className="font-medium">{med.name}</span>{' '}
                  <span className="identifier">{med.strength}</span>
                  <span className="block text-xs text-muted-foreground">{secondLine(med)}</span>
                </TableCell>
                <TableCell className="identifier whitespace-nowrap">
                  {med.batch_number || 'Not recorded'}
                </TableCell>
                <TableCell>
                  <StockLevel med={med} />
                </TableCell>
                <TableCell className="whitespace-nowrap">{expiry(med)}</TableCell>
                <TableCell>
                  <StockBadges med={med} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{price(med)}</TableCell>
                {renderAction && <TableCell className="text-right">{renderAction(med)}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <TableCardList>
        {rows.map((med) => (
          <TableCard
            key={med.id}
            title={
              <span className="flex flex-wrap items-start justify-between gap-2">
                <span className="min-w-0 break-words">
                  {med.name} <span className="identifier">{med.strength}</span>
                </span>
                <StockBadges med={med} />
              </span>
            }
            fields={[
              { label: 'Stock', value: <StockLevel med={med} /> },
              { label: 'Expiry', value: expiry(med) },
              {
                label: 'Batch',
                value: <span className="identifier">{med.batch_number || 'Not recorded'}</span>,
              },
              { label: 'Unit price', value: price(med) },
            ]}
            actions={renderAction?.(med)}
          />
        ))}
      </TableCardList>
    </>
  );
}
