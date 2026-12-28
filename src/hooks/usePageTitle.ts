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
  '/pharmacy/clinical': 'Clinical pharmacy',
  '/laboratory': 'Laboratory',
  '/laboratory/automation': 'Lab automation',
  '/billing': 'Billing',
  '/inventory': 'Inventory',
  '/reports': 'Reports',
  '/queue': 'Queue management',
  '/scheduler': 'Smart scheduler',
  '/telemedicine': 'Telemedicine',
  '/voice-clinical-notes': 'Voice clinical notes',
  '/messages': 'Messages',
  '/notifications': 'Notifications',
  '/documents': 'Documents',
  '/settings': 'Hospital settings',
  '/settings/staff': 'Staff management',
  '/settings/performance': 'Staff performance',
  '/settings/activity': 'Activity logs',
  '/settings/monitoring': 'System monitoring',
  '/profile': 'My profile',
  '/patient/portal': 'My health portal',
  '/patient/appointments': 'My appointments',
  '/patient/prescriptions': 'My prescriptions',
  '/patient/lab-results': 'Lab results',
  '/patient/medical-history': 'Medical history',
  '/ai-demo': 'AI demo',
  '/differential-diagnosis': 'Differential diagnosis',
  '/treatment-recommendations': 'Treatment recommendations',
  '/treatment-plan-optimization': 'Treatment plan optimization',
  '/predictive-analytics': 'Predictive analytics',
  '/length-of-stay-forecasting': 'Length of stay forecasting',
  '/resource-utilization-optimization': 'Resource utilization',
  '/integration/workflow': 'Workflow dashboard',
  '/consultations/mobile': 'Mobile consultation',
  '/hospital/pharmacy/queue': 'Prescription queue',
  '/hospital/nurse/medications': 'Medication administration',
  '/radiology': 'Radiology',
  '/patient/messages': 'Messages',
  '/settings/health': 'System health',
  '/settings/audit-logs': 'Audit logs',
  '/suppliers': 'Suppliers',
  '/scheduling': 'Scheduling',
  '/receptionist/smart-scheduler': 'Smart scheduler',
  '/kiosk': 'Self-service check-in',
  '/nurse/protocols': 'Care protocols',
  '/workflow/optimization': 'Workflow optimization',
  '/workflow/discharge': 'Discharge workflow',
  '/testing': 'Testing',
};

/**
 * Updates document.title to reflect the current route.
 * Call once in DashboardLayout (or another layout component)
 * instead of separate `document.title =` calls per page.
 *
 * @param custom - Optional override; pass a page-specific title from a page component
 *                 (e.g. a patient name after it loads) to replace the route default.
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
      document.title = `${ROUTE_TITLES[prefix]} | ${BASE_TITLE}`;
    } else {
      document.title = BASE_TITLE;
    }
  }, [pathname, custom]);
}
