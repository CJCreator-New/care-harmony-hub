import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const BASE_TITLE = 'CareHarmony HIMS';

/** The name of each page, for the browser tab and the breadcrumb. Matches the page's own heading. */
export const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/patients': 'Patients',
  '/appointments': 'Appointments',
  '/consultations': 'Consultations',
  '/pharmacy': 'Pharmacy',
  '/laboratory': 'Laboratory',
  '/billing': 'Billing',
  '/inventory': 'Inventory',
  '/reports': 'Reports',
  '/queue': 'Queue',
  '/telemedicine': 'Telemedicine',
  '/messages': 'Messages',
  '/notifications': 'Notifications',
  '/documents': 'Documents',
  '/settings': 'Hospital settings',
  '/settings/staff': 'Staff management',
  '/settings/performance': 'Staff performance',
  '/profile': 'My profile',
  '/patient/appointments': 'My appointments',
  '/patient/prescriptions': 'My prescriptions',
  '/patient/lab-results': 'Lab results',
  '/patient/medical-history': 'Medical history',
  '/integration/workflow': 'Hand-offs',
  '/hospital/nurse/medications': 'Medication administration',
  '/radiology': 'Radiology',
  '/patient/messages': 'Messages',
  '/settings/health': 'System health',
  '/settings/audit-logs': 'Audit log',
  '/suppliers': 'Suppliers',
  '/scheduling': 'Doctor schedules',
  '/workflow/discharge': 'Discharge',
};

/**
 * Pages about one patient. Their heading is the patient's name; the browser tab does not show it,
 * because tabs and history on a shared ward computer are seen by others.
 */
const RECORD_TITLES: Record<string, string> = {
  '/patients': 'Patient record',
  '/consultations': 'Consultation',
};

/**
 * Updates document.title to reflect the current route.
 * Call once in DashboardLayout (or another layout component)
 * instead of separate `document.title =` calls per page.
 *
 * @param custom - Optional override; pass a page-specific title from a page component
 *                 (never a patient's name) to replace the route default.
 */
export function usePageTitle(custom?: string): void {
  const { pathname } = useLocation();

  useEffect(() => {
    if (custom) {
      document.title = `${custom} | ${BASE_TITLE}`;
      return;
    }

    // Exact match first, then longest-prefix match for dynamic segments
    const exact = ROUTE_TITLES[pathname];
    if (exact) {
      document.title = `${exact} | ${BASE_TITLE}`;
      return;
    }

    const prefix = Object.keys(ROUTE_TITLES)
      .filter((r) => pathname.startsWith(r + '/'))
      .sort((a, b) => b.length - a.length)[0];

    if (prefix) {
      document.title = `${RECORD_TITLES[prefix] ?? ROUTE_TITLES[prefix]} | ${BASE_TITLE}`;
    } else {
      document.title = BASE_TITLE;
    }
  }, [pathname, custom]);
}
