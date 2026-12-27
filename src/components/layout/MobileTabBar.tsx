import { Link, useLocation } from 'react-router-dom';
import {
  Calendar,
  CreditCard,
  FlaskConical,
  Home,
  LineChart,
  ListOrdered,
  Package,
  Pill,
  Stethoscope,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { decideRouteAccess } from '@/modules/rbac';
import type { UserRole } from '@/types/auth';
import { isActiveHref } from './navigation';

type Tab = [href: string, label: string, icon: LucideIcon];

const HOME: Tab = ['/dashboard', 'Home', Home];
const PATIENTS: Tab = ['/patients', 'Patients', Users];
const QUEUE: Tab = ['/queue', 'Queue', ListOrdered];
const APPOINTMENTS: Tab = ['/appointments', 'Schedule', Calendar];
const LAB: Tab = ['/laboratory', 'Lab', FlaskConical];
const PHARMACY: Tab = ['/pharmacy', 'Pharmacy', Pill];

/** The pages each role opens most on a phone. Everything else stays in the navigation drawer. */
const TABS: Record<UserRole, Tab[]> = {
  admin: [
    HOME,
    PATIENTS,
    ['/billing', 'Billing', CreditCard],
    ['/reports', 'Reports', LineChart],
    ['/settings/staff', 'Staff', UserCog],
  ],
  doctor: [HOME, ['/consultations', 'Consults', Stethoscope], PATIENTS, APPOINTMENTS, LAB],
  nurse: [HOME, QUEUE, PATIENTS, APPOINTMENTS],
  receptionist: [HOME, QUEUE, APPOINTMENTS, PATIENTS, ['/billing', 'Billing', CreditCard]],
  pharmacist: [
    HOME,
    PHARMACY,
    ['/inventory', 'Stock', Package],
    ['/pharmacy/clinical', 'Clinical', Stethoscope],
  ],
  lab_technician: [HOME, LAB, ['/laboratory/automation', 'Analysers', LineChart]],
  patient: [
    ['/patient/portal', 'Home', Home],
    ['/patient/appointments', 'Visits', Calendar],
    ['/patient/prescriptions', 'Medicines', Pill],
    ['/patient/lab-results', 'Results', FlaskConical],
  ],
};

/** Thumb-reach navigation for phones. The full menu is still one tap away in the header. */
export function MobileTabBar({ role }: { role: UserRole | null }) {
  const { pathname } = useLocation();
  const tabs = role ? TABS[role].filter(([href]) => decideRouteAccess(href, role).allowed) : [];
  if (tabs.length === 0) return null;

  return (
    <nav
      aria-label="Quick navigation"
      data-shell-chrome
      className="shell-tabbar fixed inset-x-0 bottom-0 z-header border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {tabs.map(([href, label, Icon]) => {
          const active = isActiveHref(href, pathname);
          return (
            <li key={href} className="min-w-0 flex-1">
              <Link
                to={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex h-14 flex-col items-center justify-center gap-1 px-1 text-xs text-muted-foreground focus-visible:-outline-offset-2 active:bg-accent',
                  active &&
                    'font-semibold text-foreground before:absolute before:inset-x-4 before:top-0 before:h-0.5 before:rounded-full before:bg-primary'
                )}
              >
                <Icon className={cn('size-5', active && 'text-primary')} aria-hidden="true" />
                <span className="max-w-full truncate">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
