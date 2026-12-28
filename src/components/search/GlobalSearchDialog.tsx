import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  FlaskConical,
  Loader2,
  Package,
  Pill,
  ScanLine,
  Search,
  User,
  type LucideIcon,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { visibleNavigation } from '@/components/layout/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import type { UserRole } from '@/types/auth';

import { useRecordSearch, type FoundRecord } from './useRecordSearch';

interface GlobalSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The acting role, which decides the pages offered. Records follow the signed-in role. */
  role?: UserRole | null;
}

const RECORDS: Record<FoundRecord['type'], { heading: string; icon: LucideIcon }> = {
  patient: { heading: 'Patients', icon: User },
  appointment: { heading: 'Appointments', icon: Calendar },
  prescription: { heading: 'Prescriptions', icon: Pill },
  lab: { heading: 'Lab orders', icon: FlaskConical },
  scan: { heading: 'Scans', icon: ScanLine },
  stock: { heading: 'Stock', icon: Package },
};

interface Entry {
  key: string;
  group: string;
  title: string;
  detail?: string;
  badge?: string;
  icon: React.ElementType;
  href: string;
}

/** Command palette: type a page name to jump to it, or two letters of a patient, drug or test to find a record. */
export function GlobalSearchDialog({ open, onOpenChange, role }: GlobalSearchDialogProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const { primaryRole } = useAuth();
  const { records: found, isSearching, hasFailed } = useRecordSearch(open ? query : '');
  const navigate = useNavigate();
  const listId = useId();

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const pages: Entry[] = visibleNavigation(role ?? primaryRole)
    .flatMap((group) => group.items.map((item) => ({ ...item, group: group.label })))
    .filter((item) =>
      words.every((word) => `${item.label} ${item.group}`.toLowerCase().includes(word))
    )
    .map((item) => ({
      key: item.href,
      group: 'Go to',
      title: item.label,
      icon: item.icon,
      href: item.href,
    }));

  const records: Entry[] = (Object.keys(RECORDS) as FoundRecord['type'][]).flatMap((type) =>
    found
      .filter((record) => record.type === type)
      .map(({ id, ...record }) => ({
        ...record,
        key: `${type}-${id}`,
        group: RECORDS[type].heading,
        icon: RECORDS[type].icon,
      }))
  );

  // Records first once someone has typed: a name is far more often searched than a page.
  const entries = words.length > 0 ? [...records, ...pages.slice(0, 5)] : pages;
  const current = entries[active];

  const select = (entry: Entry | undefined) => {
    if (!entry) return;
    onOpenChange(false);
    navigate(entry.href);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const last = entries.length - 1;
    const next = {
      ArrowDown: active >= last ? 0 : active + 1,
      ArrowUp: active <= 0 ? last : active - 1,
    }[event.key];
    if (next !== undefined && last >= 0) {
      event.preventDefault();
      setActive(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      select(current);
    } else if (event.key === 'Escape' && query) {
      // First Escape clears, the second closes.
      event.preventDefault();
      event.stopPropagation();
      setQuery('');
    }
  };

  const message = hasFailed
    ? 'Search did not finish. Check the connection and type again.'
    : isSearching
      ? 'Searching records'
      : words.length > 0 && entries.length === 0
        ? `Nothing found for “${query}”. Try an MRN, phone number or a shorter spelling.`
        : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="gap-0 overflow-hidden p-0 sm:mt-[12vh] sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Search or jump to</DialogTitle>
        <div className="flex items-center gap-3 border-b py-1 pl-4 pr-14 has-[:focus-visible]:border-primary">
          {isSearching ? (
            <Loader2
              className="size-5 shrink-0 animate-spin text-muted-foreground"
              aria-hidden="true"
            />
          ) : (
            <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <input
            role="combobox"
            aria-label="Search patients, orders and pages"
            aria-expanded={entries.length > 0}
            aria-controls={listId}
            aria-activedescendant={current ? `${listId}-${active}` : undefined}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            placeholder="Patient, MRN, drug, test or page"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="h-12 w-full min-w-0 bg-transparent text-base placeholder:text-muted-foreground focus-visible:outline-none"
          />
        </div>

        {/* Fixed height, so results arriving do not move the row under the pointer. */}
        <div className="h-[min(24rem,55dvh)] overflow-y-auto overscroll-contain p-2">
          <ul id={listId} role="listbox" aria-label="Results">
            {entries.map((entry, index) => (
              <li key={entry.key} role="presentation">
                {entry.group !== entries[index - 1]?.group && (
                  <p
                    className="px-3 pb-1 pt-3 text-xs font-semibold text-muted-foreground"
                    aria-hidden="true"
                  >
                    {entry.group}
                  </p>
                )}
                <div
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  onPointerMove={() => setActive(index)}
                  onClick={() => select(entry)}
                  className={cn(
                    'flex min-h-10 cursor-default items-center gap-3 rounded-lg px-3 py-2 text-sm',
                    index === active && 'bg-accent'
                  )}
                >
                  <entry.icon
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{entry.title}</span>
                    {entry.detail && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {entry.detail}
                      </span>
                    )}
                  </span>
                  {entry.badge && (
                    <Badge variant="outline" className="shrink-0">
                      {entry.badge}
                    </Badge>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p role="status" className={cn('px-3 text-sm text-muted-foreground', message && 'py-3')}>
            {message}
          </p>
        </div>

        <div className="hidden items-center gap-4 border-t px-4 py-2 text-xs text-muted-foreground fine:flex">
          <span className="flex items-center gap-1.5">
            <Kbd keys={['↑', '↓']} /> Move
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd keys={['Enter']} /> Open
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd keys={['Esc']} /> Clear, then close
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
