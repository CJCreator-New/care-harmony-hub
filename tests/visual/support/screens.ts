import type { Role } from './backend';
import { consultations, patients } from './fixtures';

/** One entry per kind of page, with the role that uses it most. */
export const PAGES: [name: string, role: Role | null, path: string][] = [
  ['landing', null, '/hospital'],
  ['login', null, '/hospital/login'],
  ['patient-login', null, '/patient-login'],
  ['signup', null, '/hospital/signup'],
  ['patient-register', null, '/patient-register'],
  ['design-system', null, '/design-system'],
  ['dashboard-doctor', 'doctor', '/dashboard'],
  ['dashboard-nurse', 'nurse', '/dashboard'],
  ['dashboard-receptionist', 'receptionist', '/dashboard'],
  ['dashboard-pharmacist', 'pharmacist', '/dashboard'],
  ['dashboard-lab', 'lab_technician', '/dashboard'],
  ['dashboard-admin', 'admin', '/dashboard'],
  ['dashboard-patient', 'patient', '/dashboard'],
  ['patient-appointments', 'patient', '/patient/appointments'],
  ['patient-prescriptions', 'patient', '/patient/prescriptions'],
  ['patient-results', 'patient', '/patient/lab-results'],
  ['patient-history', 'patient', '/patient/medical-history'],
  ['patient-messages', 'patient', '/patient/messages'],
  ['queue', 'nurse', '/queue'],
  ['patients', 'receptionist', '/patients'],
  ['appointments', 'receptionist', '/appointments'],
  ['billing', 'receptionist', '/billing'],
  ['consultations', 'doctor', '/consultations'],
  ['consultation', 'doctor', `/consultations/${consultations[0].id}`],
  ['patient-profile', 'doctor', `/patients/${patients[0].id}`],
  ['telemedicine', 'doctor', '/telemedicine'],
  ['messages', 'doctor', '/messages'],
  ['radiology', 'doctor', '/radiology'],
  ['medications', 'nurse', '/hospital/nurse/medications'],
  ['discharge', 'nurse', '/workflow/discharge'],
  ['scheduling', 'receptionist', '/scheduling'],
  ['documents', 'nurse', '/documents'],
  ['documents-add', 'receptionist', '/documents'],
  ['laboratory', 'lab_technician', '/laboratory'],
  ['pharmacy', 'pharmacist', '/pharmacy'],
  ['inventory', 'pharmacist', '/inventory'],
  ['suppliers', 'pharmacist', '/suppliers'],
  ['staff', 'admin', '/settings/staff'],
  ['system-health', 'admin', '/settings/health'],
  ['settings', 'admin', '/settings'],
  ['reports', 'admin', '/reports'],
  ['reports-visits', 'admin', '/reports?view=visits'],
  ['reports-work', 'admin', '/reports?view=work'],
  ['audit-logs', 'admin', '/settings/audit-logs'],
  ['hand-offs', 'admin', '/integration/workflow'],
  ['notifications', 'nurse', '/notifications'],
  ['profile', 'doctor', '/profile'],
];

/** Pages that read nothing from the server, so they have no loading or failed state. */
export const NO_READS = new Set([
  'profile', // comes from the sign-in
  'settings', // the same: the hospital is loaded with the account
  'documents-add', // the front desk may add documents, not read them
]);
