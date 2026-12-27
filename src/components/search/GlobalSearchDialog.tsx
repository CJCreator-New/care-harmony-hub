import { useCallback, useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  FileText,
  FlaskConical,
  Loader2,
  Package,
  Pill,
  Search,
  User,
  type LucideIcon,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';

import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { visibleNavigation } from '@/components/layout/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { supabase } from '@/integrations/supabase/client';
import { hasPermission } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import type { UserRole } from '@/types/auth';

interface SearchResult {
  id: string;
  type: 'patient' | 'appointment' | 'prescription' | 'lab' | 'document' | 'inventory';
  title: string;
  subtitle: string;
  badge?: string;
  badgeVariant?: string;
}

interface GlobalSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The acting role, which decides the pages offered. Records follow the signed-in role. */
  role?: UserRole | null;
}

const RECORDS: Record<
  SearchResult['type'],
  { heading: string; icon: LucideIcon; href: (id: string) => string }
> = {
  patient: { heading: 'Patients', icon: User, href: (id) => `/patients/${id}` },
  appointment: { heading: 'Appointments', icon: Calendar, href: (id) => `/appointments?id=${id}` },
  prescription: { heading: 'Prescriptions', icon: Pill, href: (id) => `/pharmacy?id=${id}` },
  lab: { heading: 'Lab orders', icon: FlaskConical, href: (id) => `/laboratory?id=${id}` },
  document: { heading: 'Documents', icon: FileText, href: (id) => `/documents?id=${id}` },
  inventory: { heading: 'Stock', icon: Package, href: () => '/inventory' },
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
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const { hospital, primaryRole } = useAuth();
  const { isEnabled, isLoading: flagsLoading } = useFeatureFlags();
  const navigate = useNavigate();
  const listId = useId();

  const performSearch = useCallback(
    async (searchQuery: string) => {
      if (!searchQuery.trim() || !hospital?.id || !primaryRole) {
        setResults([]);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setFailed(false);
      const searchResults: SearchResult[] = [];

      try {
        // Search patients (if has permission)
        if (hasPermission(primaryRole, 'patients')) {
          const { data: patients } = await supabase
            .from('patients')
            .select('id, first_name, last_name, mrn, phone')
            .eq('hospital_id', hospital.id)
            .or(
              `first_name.ilike.%${searchQuery}%,last_name.ilike.%${searchQuery}%,mrn.ilike.%${searchQuery}%,phone.ilike.%${searchQuery}%`
            )
            .limit(10);

          if (patients) {
            patients.forEach((p) => {
              searchResults.push({
                id: p.id,
                type: 'patient',
                title: `${p.first_name} ${p.last_name}`,
                subtitle: `MRN: ${p.mrn}${p.phone ? `, ${p.phone}` : ''}`,
              });
            });
          }
        }

        // Search appointments (if has permission)
        if (hasPermission(primaryRole, 'appointments')) {
          const { data: appointments } = await supabase
            .from('appointments')
            .select(
              `
            id, 
            scheduled_date, 
            scheduled_time, 
            appointment_type,
            status,
            patient:patients(first_name, last_name, mrn)
          `
            )
            .eq('hospital_id', hospital.id)
            .limit(10);

          if (appointments) {
            appointments
              .filter((a) => {
                const patientName =
                  `${(a.patient as any)?.first_name} ${(a.patient as any)?.last_name}`.toLowerCase();
                return (
                  patientName.includes(searchQuery.toLowerCase()) ||
                  a.appointment_type.toLowerCase().includes(searchQuery.toLowerCase())
                );
              })
              .forEach((a) => {
                searchResults.push({
                  id: a.id,
                  type: 'appointment',
                  title: `${(a.patient as any)?.first_name} ${(a.patient as any)?.last_name}`,
                  subtitle: `${format(parseISO(a.scheduled_date), 'd MMM yyyy')} at ${a.scheduled_time}, ${a.appointment_type}`,
                  badge: a.status || 'scheduled',
                });
              });
          }
        }

        // Search prescriptions (if has permission)
        if (
          hasPermission(primaryRole, 'pharmacy') ||
          hasPermission(primaryRole, 'prescriptions:read')
        ) {
          const { data: prescriptions } = await supabase
            .from('prescriptions')
            .select(
              `
            id,
            status,
            created_at,
            patient:patients(first_name, last_name, mrn),
            items:prescription_items(medication_name)
          `
            )
            .eq('hospital_id', hospital.id)
            .limit(10);

          if (prescriptions) {
            prescriptions
              .filter((rx: any) => {
                const p = Array.isArray(rx.patient) ? rx.patient[0] : rx.patient;
                const patientName = `${p?.first_name} ${p?.last_name}`.toLowerCase();
                const meds =
                  (rx.items || [])?.map((i: any) => i.medication_name?.toLowerCase()).join(' ') ||
                  '';
                return (
                  patientName.includes(searchQuery.toLowerCase()) ||
                  meds.includes(searchQuery.toLowerCase())
                );
              })
              .forEach((rx: any) => {
                const p = Array.isArray(rx.patient) ? rx.patient[0] : rx.patient;
                const meds =
                  (rx.items || [])
                    ?.slice(0, 2)
                    .map((i: any) => i.medication_name)
                    .join(', ') || 'No medications';
                searchResults.push({
                  id: rx.id,
                  type: 'prescription',
                  title: `${p?.first_name} ${p?.last_name}`,
                  subtitle: meds,
                  badge: rx.status,
                });
              });
          }
        }

        // Search lab orders (if has permission)
        if (hasPermission(primaryRole, 'lab') || hasPermission(primaryRole, 'lab:read')) {
          const { data: labOrders } = await supabase
            .from('lab_orders')
            .select(
              `
            id,
            test_name,
            status,
            patient:patients(first_name, last_name, mrn)
          `
            )
            .eq('hospital_id', hospital.id)
            .limit(10);

          if (labOrders) {
            labOrders
              .filter((lab: any) => {
                const p = Array.isArray(lab.patient) ? lab.patient[0] : lab.patient;
                const patientName = `${p?.first_name} ${p?.last_name}`.toLowerCase();
                return (
                  patientName.includes(searchQuery.toLowerCase()) ||
                  lab.test_name.toLowerCase().includes(searchQuery.toLowerCase())
                );
              })
              .forEach((lab: any) => {
                const p = Array.isArray(lab.patient) ? lab.patient[0] : lab.patient;
                searchResults.push({
                  id: lab.id,
                  type: 'lab',
                  title: `${p?.first_name} ${p?.last_name}`,
                  subtitle: lab.test_name,
                  badge: lab.status,
                });
              });
          }
        }

        // Search inventory medications (if has permission)
        if (
          hasPermission(primaryRole, 'inventory:read') ||
          hasPermission(primaryRole, 'inventory')
        ) {
          const { data: meds } = await supabase
            .from('medications')
            .select('id, name, generic_name, current_stock, minimum_stock')
            .eq('is_active', true)
            .limit(10);

          if (meds) {
            meds
              .filter(
                (m) =>
                  m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                  (m.generic_name || '').toLowerCase().includes(searchQuery.toLowerCase())
              )
              .forEach((m) => {
                searchResults.push({
                  id: m.id,
                  type: 'inventory',
                  title: m.name,
                  subtitle: `${m.generic_name || 'No generic name'}, Stock: ${m.current_stock}/${m.minimum_stock}`,
                  badge: m.current_stock <= m.minimum_stock ? 'low stock' : 'in stock',
                });
              });
          }
        }

        setResults(searchResults);
        setActive(0);
      } catch (error) {
        console.error('Search error:', error);
        setFailed(true);
      } finally {
        setIsLoading(false);
      }
    },
    [hospital?.id, primaryRole]
  );

  useEffect(() => {
    const debounce = setTimeout(() => {
      performSearch(query);
    }, 300);

    return () => clearTimeout(debounce);
  }, [query, performSearch]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      setActive(0);
      setFailed(false);
    }
  }, [open]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const pages: Entry[] = visibleNavigation(
    role ?? primaryRole,
    (flag) => !flagsLoading && isEnabled(flag as never)
  )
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

  const records: Entry[] = (Object.keys(RECORDS) as SearchResult['type'][]).flatMap((type) =>
    results
      .filter((result) => result.type === type)
      .map((result) => ({
        key: `${type}-${result.id}`,
        group: RECORDS[type].heading,
        title: result.title,
        detail: result.subtitle,
        badge: result.badge,
        icon: RECORDS[type].icon,
        href: RECORDS[type].href(result.id),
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

  const message = failed
    ? 'Search did not finish. Check the connection and type again.'
    : isLoading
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
          {isLoading ? (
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
                      {entry.badge.replace(/_/g, ' ')}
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
