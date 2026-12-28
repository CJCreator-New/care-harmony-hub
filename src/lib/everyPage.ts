/** Below the largest answer PostgREST gives, so a full page always means "ask again". */
export const PAGE_SIZE = 500;

/**
 * Reads all rows of a query, page after page. Each page starts after the last id of the one before,
 * not at a row number: a row that leaves the query in between would shift the numbers, and another
 * row would be skipped. The query must sort by `id`, keep to `PAGE_SIZE`, and use `after`.
 */
export async function everyPage<T extends { id: string }>(
  read: (after: string | null) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await read(rows.at(-1)?.id ?? null);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE_SIZE) return rows;
  }
}
