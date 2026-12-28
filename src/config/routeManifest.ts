import type { ElementType } from 'react';
import {
  Activity,
  BarChart3,
  Building,
  Calendar,
  CalendarClock,
  ClipboardList,
  CreditCard,
  FileText,
  Heart,
  Home,
  LogOut,
  MessageSquare,
  Package,
  Pill,
  Scan,
  Settings,
  Shield,
  Stethoscope,
  TestTube2,
  Truck,
  Users,
  Video,
  Zap,
} from 'lucide-react';
import { CANONICAL_ROLES, findRoutePolicy, type UserRole } from '@/modules/rbac';

export type ReleaseTier = 'tier1' | 'tier2';

/**
 * `allowedRoles` and `requiredPermission` are not written here. They are derived
 * from the route policy in `@/modules/rbac`, which the route guard also reads.
 */
export interface AppRouteManifestItem {
  label: string;
  href: string;
  icon: ElementType;
  allowedRoles: UserRole[];
  requiredPermission?: string;
  badge?: string;
  releaseTier: ReleaseTier;
  testOwner: 'unit' | 'integration' | 'api-security' | 'e2e' | 'observability';
  description?: string;
}

export interface AppRouteManifestGroup {
  label: string;
  icon: ElementType;
  allowedRoles: UserRole[];
  defaultExpanded?: boolean;
  items: AppRouteManifestItem[];
}

const manifestSource: ManifestGroupSource[] = [
  {
    label: 'Core operations',
    icon: Building,
    defaultExpanded: true,
    items: [
      {
        label: 'Dashboard',
        href: '/dashboard',
        icon: Home,
        releaseTier: 'tier1',
        testOwner: 'e2e',
      },
      {
        label: 'Patients',
        href: '/patients',
        icon: Users,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Appointments',
        href: '/appointments',
        icon: Calendar,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Doctor schedules',
        href: '/scheduling',
        icon: CalendarClock,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Queue',
        href: '/queue',
        icon: ClipboardList,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Discharge',
        href: '/workflow/discharge',
        icon: LogOut,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Messages',
        href: '/messages',
        icon: MessageSquare,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Documents',
        href: '/documents',
        icon: FileText,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
    ],
  },
  {
    label: 'Clinical care',
    icon: Heart,
    defaultExpanded: true,
    items: [
      {
        label: 'Consultations',
        href: '/consultations',
        icon: Stethoscope,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Medication administration',
        href: '/hospital/nurse/medications',
        icon: Pill,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Care protocols',
        href: '/nurse/protocols',
        icon: ClipboardList,
        releaseTier: 'tier2',
        testOwner: 'integration',
      },
      {
        label: 'Telemedicine',
        href: '/telemedicine',
        icon: Video,
        releaseTier: 'tier2',
        testOwner: 'e2e',
      },
    ],
  },
  {
    label: 'Pharmacy & inventory',
    icon: Pill,
    items: [
      {
        label: 'Pharmacy',
        href: '/pharmacy',
        icon: Pill,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Clinical pharmacy',
        href: '/pharmacy/clinical',
        icon: Stethoscope,
        releaseTier: 'tier2',
        testOwner: 'integration',
      },
      {
        label: 'Inventory',
        href: '/inventory',
        icon: Package,
        releaseTier: 'tier2',
        testOwner: 'integration',
      },
      {
        label: 'Suppliers',
        href: '/suppliers',
        icon: Truck,
        releaseTier: 'tier2',
        testOwner: 'integration',
      },
    ],
  },
  {
    label: 'Laboratory',
    icon: TestTube2,
    items: [
      {
        label: 'Lab orders',
        href: '/laboratory',
        icon: TestTube2,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Radiology',
        href: '/radiology',
        icon: Scan,
        releaseTier: 'tier2',
        testOwner: 'integration',
      },
    ],
  },
  {
    label: 'Administration',
    icon: Shield,
    items: [
      {
        label: 'Staff management',
        href: '/settings/staff',
        icon: Users,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Staff performance',
        href: '/settings/performance',
        icon: Activity,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Audit log',
        href: '/settings/audit-logs',
        icon: FileText,
        releaseTier: 'tier1',
        testOwner: 'e2e',
      },
      {
        label: 'System health',
        href: '/settings/health',
        icon: Activity,
        releaseTier: 'tier1',
        testOwner: 'observability',
      },
      {
        label: 'Hospital settings',
        href: '/settings',
        icon: Settings,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
    ],
  },
  {
    label: 'Business operations',
    icon: BarChart3,
    items: [
      {
        label: 'Billing',
        href: '/billing',
        icon: CreditCard,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
      {
        label: 'Reports',
        href: '/reports',
        icon: BarChart3,
        releaseTier: 'tier2',
        testOwner: 'integration',
      },
      {
        label: 'Workflow dashboard',
        href: '/integration/workflow',
        icon: Zap,
        releaseTier: 'tier1',
        testOwner: 'api-security',
      },
    ],
  },
  {
    label: 'Patient portal',
    icon: Users,
    defaultExpanded: true,
    items: [
      {
        label: 'My health portal',
        href: '/patient/portal',
        icon: Activity,
        releaseTier: 'tier2',
        testOwner: 'e2e',
      },
      {
        label: 'My appointments',
        href: '/patient/appointments',
        icon: Calendar,
        releaseTier: 'tier2',
        testOwner: 'e2e',
      },
      {
        label: 'My prescriptions',
        href: '/patient/prescriptions',
        icon: Pill,
        releaseTier: 'tier2',
        testOwner: 'e2e',
      },
      {
        label: 'Lab results',
        href: '/patient/lab-results',
        icon: TestTube2,
        releaseTier: 'tier2',
        testOwner: 'e2e',
      },
      {
        label: 'Medical history',
        href: '/patient/medical-history',
        icon: FileText,
        releaseTier: 'tier2',
        testOwner: 'integration',
      },
      {
        label: 'Messages',
        href: '/patient/messages',
        icon: MessageSquare,
        releaseTier: 'tier1',
        testOwner: 'integration',
      },
    ],
  },
];

type ManifestItemSource = Omit<AppRouteManifestItem, 'allowedRoles' | 'requiredPermission'>;
type ManifestGroupSource = Omit<AppRouteManifestGroup, 'allowedRoles' | 'items'> & {
  items: ManifestItemSource[];
};

function withPolicy(item: ManifestItemSource): AppRouteManifestItem {
  const policy = findRoutePolicy(item.href);
  return {
    ...item,
    allowedRoles: [...(policy?.roles ?? [])],
    requiredPermission: policy?.capability,
  };
}

// A group is visible to a role when any of its items is. Derived, not hand-written.
export const routeManifest: AppRouteManifestGroup[] = manifestSource.map((group) => {
  const items = group.items.map(withPolicy);
  const groupRoles = new Set(items.flatMap((item) => item.allowedRoles));
  return {
    ...group,
    allowedRoles: CANONICAL_ROLES.filter((role) => groupRoles.has(role)),
    items,
  };
});

export const flatRouteManifest = routeManifest.flatMap((group) =>
  group.items.map((item) => ({
    ...item,
    group: group.label,
  }))
);
