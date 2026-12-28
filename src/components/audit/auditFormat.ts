import type { Json } from '@/integrations/supabase/types';

/**
 * Shows a table as stacked rows on a phone. There is one copy of each row in the page, so names
 * and entries are not read twice. Column headings are hidden there: cells must make sense alone.
 */
export const STACKED_ON_PHONE =
  'max-md:block max-md:[&_thead]:hidden max-md:[&_tbody]:block max-md:[&_tr]:block max-md:[&_tr]:space-y-1 max-md:[&_tr]:px-4 max-md:[&_tr]:py-3 max-md:[&_td]:block max-md:[&_td]:max-w-none max-md:[&_td]:p-0';

/** "patient_create" becomes "Patient create". */
export const codeToWords = (code: string) => {
  const words = code.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The recorded details as text, or an empty string when there are none. */
export const detailsText = (details: Json | undefined) =>
  details && (typeof details !== 'object' || Object.keys(details).length > 0)
    ? JSON.stringify(details)
    : '';

/** The person's full name, or a plain note when the profile has none. */
export const personName = (
  person: { first_name: string | null; last_name: string | null } | null | undefined
) => [person?.first_name, person?.last_name].filter(Boolean).join(' ') || 'Name not on record';
