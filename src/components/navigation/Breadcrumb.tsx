import { useLocation, Link } from 'react-router-dom';
import { ChevronRight, Home } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { flatRouteManifest } from '@/config/routeManifest';

interface BreadcrumbItem {
  label: string;
  href: string;
  icon?: React.ElementType;
}

interface BreadcrumbProps {
  className?: string;
  customItems?: BreadcrumbItem[];
}

// Route to breadcrumb mapping
const routeLabels: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/patients': 'Patients',
  '/patients/new': 'New patient',
  '/patients/profile': 'Patient profile',
  '/appointments': 'Appointments',
  '/appointments/new': 'New appointment',
  '/queue': 'Queue management',
  '/consultations': 'Consultations',
  '/telemedicine': 'Telemedicine',
  '/pharmacy': 'Pharmacy',
  '/pharmacy/clinical': 'Clinical pharmacy',
  '/inventory': 'Inventory',
  '/laboratory': 'Laboratory queue',
  '/laboratory/automation': 'Lab automation',
  '/laboratory/analysis': 'Hematology analysis',
  '/laboratory/qc': 'Quality control',
  '/reports': 'Reports',
  '/billing': 'Billing',
  '/settings': 'Settings',
  '/settings/staff': 'Staff management',
  '/settings/performance': 'Staff performance',
  '/settings/activity': 'Activity logs',
  '/settings/monitoring': 'System monitoring',
  '/profile': 'Profile settings',
  '/messages': 'Messages',
  '/ai-demo': 'AI demo',
  '/differential-diagnosis': 'Differential diagnosis',
  '/treatment-recommendations': 'Treatment recommendations',
  '/treatment-plan-optimization': 'Treatment plan optimization',
  '/predictive-analytics': 'Predictive analytics',
  '/length-of-stay-forecasting': 'Length of stay forecasting',
  '/resource-utilization-optimization': 'Resource utilization',
  '/voice-clinical-notes': 'Voice clinical notes',
  '/nurse/protocols': 'Care protocols',
  '/documents': 'Documents',
  '/notifications': 'Notifications',
  '/integration/workflow': 'Workflow dashboard',
  // Patient portal routes
  '/patient/portal': 'My health portal',
  '/patient/appointments': 'My appointments',
  '/patient/prescriptions': 'My prescriptions',
  '/patient/lab-results': 'Lab results',
  '/patient/medical-history': 'Medical history',
};

// Routes that belong to a logical parent group not represented by a URL segment
const AI_ANALYTICS_ROUTES = new Set([
  '/ai-demo',
  '/differential-diagnosis',
  '/treatment-recommendations',
  '/treatment-plan-optimization',
  '/predictive-analytics',
  '/length-of-stay-forecasting',
  '/resource-utilization-optimization',
]);
const PHARMACY_INVENTORY_ROUTES = new Set(['/inventory']);

const manifestRouteLabels = Object.fromEntries(
  flatRouteManifest.map((route) => [route.href, route.label])
);

export function Breadcrumb({ className, customItems }: BreadcrumbProps) {
  const location = useLocation();
  const { hospital } = useAuth();
  const hospitalId = hospital?.id;

  // Detect if we're on a patient profile page and fetch the patient name
  const patientIdMatch = location.pathname.match(
    /^\/patients\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
  );
  const patientId = patientIdMatch ? patientIdMatch[1] : null;

  const { data: patientName } = useQuery({
    queryKey: ['breadcrumb-patient', hospitalId, patientId],
    queryFn: async () => {
      const { data } = await supabase
        .from('patients')
        .select('first_name, last_name')
        .eq('id', patientId!)
        .single();
      return data ? `${data.first_name} ${data.last_name}` : 'Patient details';
    },
    enabled: !!patientId,
    staleTime: 5 * 60 * 1000,
  });

  const generateBreadcrumbs = (): BreadcrumbItem[] => {
    if (customItems) {
      return customItems;
    }

    const pathSegments = location.pathname.split('/').filter(Boolean);
    const breadcrumbs: BreadcrumbItem[] = [{ label: 'Home', href: '/dashboard', icon: Home }];

    let currentPath = '';

    for (const segment of pathSegments) {
      currentPath += `/${segment}`;
      const label = routeLabels[currentPath] || manifestRouteLabels[currentPath];

      // Dynamic segments (UUIDs / numeric IDs) must be checked first regardless of routeLabels
      if (segment.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)) {
        // UUID - check if this is a patient profile (previous segment was 'patients')
        const prevSegment = pathSegments[pathSegments.indexOf(segment) - 1];
        const label =
          prevSegment === 'patients'
            ? patientName || 'Patient details'
            : prevSegment === 'consultations'
              ? 'Consultation'
              : 'Details';
        breadcrumbs.push({ label, href: currentPath });
      } else if (segment.match(/^\d+$/)) {
        // Numeric ID
        breadcrumbs.push({ label: 'Details', href: currentPath });
      } else if (label) {
        breadcrumbs.push({ label, href: currentPath });
      }
    }

    return breadcrumbs;
  };

  let breadcrumbs = generateBreadcrumbs();

  // Inject "AI & Analytics" parent for AI sub-pages — moved inside function scope for consistency
  if (
    AI_ANALYTICS_ROUTES.has(location.pathname) &&
    !breadcrumbs.some((b) => b.label === 'AI & analytics')
  ) {
    breadcrumbs = [
      breadcrumbs[0],
      { label: 'AI & analytics', href: '/ai-demo' },
      ...breadcrumbs.slice(1),
    ];
  }
  if (
    PHARMACY_INVENTORY_ROUTES.has(location.pathname) &&
    !breadcrumbs.some((b) => b.label === 'Pharmacy & inventory')
  ) {
    breadcrumbs = [
      breadcrumbs[0],
      { label: 'Pharmacy & inventory', href: '/pharmacy' },
      ...breadcrumbs.slice(1),
    ];
  }

  // Phones have room for the current page only.
  return (
    <nav className={className} aria-label="Breadcrumb">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {breadcrumbs.map((item, index) => {
          const isLast = index === breadcrumbs.length - 1;
          const Icon = item.icon;
          return (
            <li
              key={`${item.href}-${index}`}
              className={cn(
                'items-center gap-1.5',
                isLast ? 'flex min-w-0' : 'hidden shrink-0 sm:flex'
              )}
            >
              {index > 0 && (
                <ChevronRight
                  className="hidden size-3.5 text-muted-foreground sm:block"
                  aria-hidden="true"
                />
              )}
              {isLast ? (
                <span aria-current="page" className="truncate font-medium">
                  {breadcrumbs.length === 1 ? 'Dashboard' : item.label}
                </span>
              ) : (
                <Link
                  to={item.href}
                  className="rounded-md text-muted-foreground transition-colors duration-press hover:text-foreground"
                >
                  {Icon ? <Icon className="size-4" aria-label={item.label} /> : item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
