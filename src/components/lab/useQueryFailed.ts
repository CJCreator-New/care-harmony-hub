import { useQueryClient, type QueryKey } from '@tanstack/react-query';

/**
 * For hooks that return an empty list when their read fails and do not say so. Asks the cache how
 * the read ended, so the page can show an error and not "nothing here". Call it next to the hook
 * that owns the query: that hook renders the page again when the read settles.
 */
export function useQueryFailed(queryKey: QueryKey) {
  const queryClient = useQueryClient();
  return {
    failed: queryClient.getQueryState(queryKey)?.status === 'error',
    retry: () => queryClient.refetchQueries({ queryKey }),
  };
}
