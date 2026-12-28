import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { AuthLayout, AuthLink } from '@/components/auth/AuthLayout';

const roles = [
  {
    id: 'receptionist',
    title: 'Receptionist',
    description: 'Registration, appointments, check-in and invoices',
  },
  { id: 'nurse', title: 'Nurse', description: 'Triage, vitals and medication administration' },
  {
    id: 'doctor',
    title: 'Doctor',
    description: 'Consultations, prescriptions and lab orders',
  },
  {
    id: 'lab_technician',
    title: 'Lab technician',
    description: 'Sample collection, results and critical values',
  },
  {
    id: 'pharmacist',
    title: 'Pharmacist',
    description: 'Prescription checks, dispensing and stock',
  },
  {
    id: 'admin',
    title: 'Administrator',
    description: 'Staff, settings, reports and the audit log',
  },
];

export default function QuickAccessPage() {
  return (
    <AuthLayout
      title="Who is signing in?"
      description="Every role uses the same staff sign-in. Your account decides what you can open."
      topLink={<AuthLink to="/patient-login">Patient sign-in</AuthLink>}
      footer={
        <p>
          New to CareHarmony? <AuthLink to="/hospital/signup">Register your hospital</AuthLink>
        </p>
      }
    >
      <ul className="surface divide-y overflow-hidden">
        {roles.map((role) => (
          <li key={role.id}>
            <Link
              to={`/hospital/login?role=${role.id}`}
              className="flex items-center gap-4 px-4 py-3 hover:bg-accent focus-visible:-outline-offset-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{role.title}</span>
                <span className="block text-sm text-muted-foreground">{role.description}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </AuthLayout>
  );
}
