import { useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { stockProducts } from '@/components/inventory/stock';
import type { Actor, Saved } from '@/components/inventory/stockChanges';
import { useAuth } from '@/contexts/AuthContext';
import { useMedications } from '@/lib/hooks/pharmacy';

/** The stock list by product, counted by the one rule in `components/inventory/stock`. */
export function useStock() {
  const { data, isLoading, isError, refetch } = useMedications();
  const products = useMemo(() => data && stockProducts(data), [data]);
  return { products, isLoading, isError, refetch };
}

/**
 * Runs a change of the stock, the orders or the suppliers. `run` gives the result, or `null` when
 * nothing was saved: `problem` then says why, and the caller keeps what was typed. A second press
 * while the first one runs does nothing.
 */
export function useSave<Args extends unknown[], T>(
  save: (actor: Actor, ...args: Args) => Promise<Saved<T>>
) {
  const { user, profile, hospital } = useAuth();
  const queryClient = useQueryClient();
  const [problem, setProblem] = useState<string>();
  const isRunning = useRef(false);

  const { mutateAsync, isPending } = useMutation({
    mutationFn: (args: Args): Promise<Saved<T>> => {
      if (!user || !profile || !hospital)
        return Promise.resolve({ ok: false, reason: 'you are not signed in to a hospital' });
      const actor = { userId: user.id, profileId: profile.id, hospitalId: hospital.id };
      return save(actor, ...args);
    },
    onSettled: () => {
      for (const key of ['medications', 'purchase-orders', 'suppliers'])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });

  const run = async (...args: Args): Promise<({ ok: true } & T) | null> => {
    if (isRunning.current) return null;
    isRunning.current = true;
    setProblem(undefined);
    try {
      const saved = await mutateAsync(args);
      if (saved.ok) return saved;
      setProblem(saved.reason);
    } catch {
      setProblem('the connection failed');
    } finally {
      isRunning.current = false;
    }
    return null;
  };

  return { run, isPending, problem };
}
