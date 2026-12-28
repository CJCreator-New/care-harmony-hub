import { useQueryClient, type QueryKey } from '@tanstack/react-query';

/**
 * `useDischargeWorkflow` returns an empty list when its query fails. This reads the failure
 * from the query cache, so a failed load is never shown as "nothing waiting".
 */
export function useDischargeQueryError(queryKey: QueryKey) {
  const queryClient = useQueryClient();
  return {
    isError: queryClient.getQueryState(queryKey)?.status === 'error',
    retry: () => void queryClient.refetchQueries({ queryKey }),
  };
}
