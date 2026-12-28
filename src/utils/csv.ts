/**
 * One CSV field. Every field is quoted. Text that a spreadsheet would run as a formula gets an
 * apostrophe in front; plain numbers and phone numbers stay as they are.
 */
function csvField(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^\s*[=+\-@]/.test(text) && !/^[+-]?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export const toCsv = (rows: unknown[][]): string =>
  rows.map((row) => row.map(csvField).join(',')).join('\r\n');

/** Saves the text as a file. The mark at the start tells Excel that it is UTF-8. */
export function downloadCsv(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** The server returns at most this many rows at once. */
const PAGE = 1000;

/**
 * Reads every row, page by page, so that a long export is not cut off without a word.
 * The pages must have a fixed order.
 */
export async function readEveryRow<Row extends { id: string }>(
  readPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>
): Promise<Row[]> {
  const rows = new Map<string, Row>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await readPage(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data ?? []) rows.set(row.id, row);
    if ((data?.length ?? 0) < PAGE) return [...rows.values()];
  }
}
