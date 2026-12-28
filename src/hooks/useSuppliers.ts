import { useQuery } from '@tanstack/react-query';

import { CLOSED_STATUSES, OPEN_STATUSES, type PurchaseOrder } from '@/components/suppliers/orders';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';

export type Supplier = Tables<'suppliers'>;

export function useSuppliers() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['suppliers', hospital?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('suppliers')
        .select('*')
        .eq('hospital_id', hospital!.id)
        .eq('is_active', true)
        .order('name');
      if (error) throw error;
      return data;
    },
    enabled: !!hospital?.id,
  });
}

export const FINISHED_ORDERS_SHOWN = 100;

const ORDER_COLUMNS = `
  *,
  supplier:suppliers(id, name, phone, email),
  items:purchase_order_items(id, medication_id, item_name, quantity, received_quantity, unit_price, total)
`;

/** Every open order and the last 100 finished ones, the newest first. */
export function usePurchaseOrders() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['purchase-orders', hospital?.id],
    queryFn: async () => {
      const orders = (statuses: string[], limit: number) =>
        supabase
          .from('purchase_orders')
          .select(ORDER_COLUMNS)
          .eq('hospital_id', hospital!.id)
          .in('status', statuses)
          .order('created_at', { ascending: false })
          .limit(limit);
      const [open, finished] = await Promise.all([
        orders(OPEN_STATUSES, 1000),
        orders(CLOSED_STATUSES, FINISHED_ORDERS_SHOWN),
      ]);
      if (open.error) throw open.error;
      if (finished.error) throw finished.error;
      return [...open.data, ...finished.data].sort((a, b) =>
        b.created_at.localeCompare(a.created_at)
      ) as PurchaseOrder[];
    },
    enabled: !!hospital?.id,
  });
}
