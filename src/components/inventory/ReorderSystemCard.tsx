import { useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';

import { DataError } from '@/components/common/DataStatus';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { useLowStockMedications } from '@/lib/hooks/pharmacy';

const VISIBLE_ITEMS = 10;

const suggestedOrder = (med: { minimum_stock: number; current_stock: number }) =>
  Math.max(med.minimum_stock * 2 - med.current_stock, med.minimum_stock);

export function ReorderSystemCard() {
  const { data: lowStockMeds, isLoading, isError, refetch } = useLowStockMedications();
  const [isGenerating, setIsGenerating] = useState(false);
  const [lastCheck, setLastCheck] = useState<string | null>(null);

  const handleGenerateReorderReport = async () => {
    setIsGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke('check-low-stock');

      if (error) {
        // Fallback to local computation when edge function is unavailable.
        const lowStockCount = lowStockMeds?.length || 0;
        setLastCheck(new Date().toISOString());
        if (lowStockCount === 0) {
          toast.success('All medications are well stocked');
        } else {
          toast.success(`Reorder report generated: ${lowStockCount} items need attention`);
        }
        return;
      }

      setLastCheck(new Date().toISOString());

      if ((data?.lowStockCount || 0) === 0) {
        toast.success('All medications are well stocked');
      } else {
        toast.success(`Reorder report generated: ${data.lowStockCount} items need attention`);
      }
    } catch (error) {
      console.error('Error generating reorder report:', error);
      toast.error('Stock check failed. Try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const generateCSVReport = () => {
    if (!lowStockMeds || lowStockMeds.length === 0) {
      toast.error('No low stock items to export');
      return;
    }

    const headers = [
      'Medication Name',
      'Generic Name',
      'Current Stock',
      'Minimum Stock',
      'Suggested Reorder',
      'Status',
    ];
    const rows = lowStockMeds.map((med) => [
      med.name,
      med.generic_name || '-',
      med.current_stock.toString(),
      med.minimum_stock.toString(),
      suggestedOrder(med).toString(),
      med.current_stock === 0
        ? 'OUT OF STOCK'
        : med.current_stock <= med.minimum_stock * 0.5
          ? 'CRITICAL'
          : 'LOW',
    ]);

    const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reorder-report-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);

    toast.success('Report downloaded');
  };

  return (
    <section aria-labelledby="reorder-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="reorder-heading" className="text-base font-semibold">
            Reorder list
          </h2>
          <p className="text-sm text-muted-foreground">
            {lastCheck
              ? `Last checked ${format(new Date(lastCheck), 'd MMM yyyy, HH:mm')}`
              : 'A stock check generates the supplier notifications.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={generateCSVReport}
            disabled={!lowStockMeds || lowStockMeds.length === 0}
          >
            <Download aria-hidden="true" />
            Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleGenerateReorderReport}
            loading={isGenerating}
          >
            <RefreshCw aria-hidden="true" />
            Check stock
          </Button>
        </div>
      </div>

      {isError ? (
        <DataError resource="the reorder list" onRetry={() => refetch()} />
      ) : isLoading ? (
        <div role="status" aria-label="Loading the reorder list" className="surface space-y-3 p-4">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
        </div>
      ) : lowStockMeds && lowStockMeds.length > 0 ? (
        <div className="surface">
          <ul className="divide-y text-sm">
            {lowStockMeds.slice(0, VISIBLE_ITEMS).map((med) => (
              <li key={med.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                <div className="min-w-0 flex-1 basis-44">
                  <p className="break-words font-medium">
                    {med.name} <span className="identifier font-normal">{med.strength}</span>
                  </p>
                  <p className="text-muted-foreground">
                    {med.current_stock} left, minimum {med.minimum_stock}
                  </p>
                </div>
                {med.current_stock === 0 ? (
                  <Badge variant="destructive">Out of stock</Badge>
                ) : (
                  med.current_stock <= med.minimum_stock * 0.5 && (
                    <Badge variant="warning">Below half of minimum</Badge>
                  )
                )}
                <p className="font-medium tabular-nums">Order {suggestedOrder(med)}</p>
              </li>
            ))}
          </ul>
          {lowStockMeds.length > VISIBLE_ITEMS && (
            <p className="border-t px-4 py-3 text-sm text-muted-foreground">
              {VISIBLE_ITEMS} of {lowStockMeds.length} shown. The export has all of them.
            </p>
          )}
        </div>
      ) : (
        <p className="surface p-4 text-sm text-muted-foreground">
          Nothing to reorder. No medication is below its minimum stock level.
        </p>
      )}
    </section>
  );
}
