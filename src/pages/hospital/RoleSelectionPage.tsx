import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { UserRole } from '@/types/auth';
import { ChevronRight } from 'lucide-react';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { getRoleLabel } from '@/types/rbac';

/** What opens for each role. Also guards against roles this page does not know. */
const ROLE_DESCRIPTION: Record<UserRole, string> = {
  admin: 'Staff, hospital settings, reports and the audit log.',
  doctor: 'Consultations, lab results and prescriptions.',
  nurse: 'Triage, vitals and medication administration.',
  receptionist: 'Appointments, check-in, the queue and invoices.',
  pharmacist: 'Prescription checks, dispensing and stock.',
  lab_technician: 'Lab orders, results and critical values.',
  patient: 'Your appointments, prescriptions, lab results and medical history.',
};

export default function RoleSelectionPage() {
  const { roles, profile, confirmRoleSelection, logout } = useAuth();
  const navigate = useNavigate();
  // When unchecked the role preference is NOT persisted to localStorage so
  // the selector will appear again on the next login.
  const [remember, setRemember] = useState(true);

  const handleSelect = (role: UserRole) => {
    confirmRoleSelection(role);
    // If the user explicitly opted out of remembering, clear the stored preference
    // so the selector shows again on the next login.
    if (!remember) {
      try {
        localStorage.removeItem('preferredRole');
      } catch {
        /* ignore */
      }
    }
    toast.success(`Working as ${getRoleLabel(role)}`);
    // Patients go to their portal; all other roles go to the main dashboard.
    navigate(role === 'patient' ? '/patient/portal' : '/dashboard', { replace: true });
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/hospital/login', { replace: true });
  };

  const available = roles.filter((r): r is UserRole => r in ROLE_DESCRIPTION);

  return (
    <AuthLayout
      title="Choose your role for this session"
      description={`${profile?.first_name ? `${profile.first_name}, you` : 'You'} have more than one role in this hospital. To change it later, sign out and in again.`}
      topLink={
        <Button variant="ghost" size="sm" onClick={handleSignOut}>
          Sign out
        </Button>
      }
    >
      <ul className="surface divide-y overflow-hidden">
        {available.map((role) => (
          <li key={role}>
            <button
              type="button"
              onClick={() => handleSelect(role)}
              className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-accent focus-visible:-outline-offset-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{getRoleLabel(role)}</span>
                <span className="block text-sm text-muted-foreground">
                  {ROLE_DESCRIPTION[role]}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-5 flex items-center gap-3">
        <Checkbox
          id="remember-role"
          checked={remember}
          onCheckedChange={(v) => setRemember(v === true)}
        />
        <Label htmlFor="remember-role" className="font-normal">
          Remember this choice on this device
        </Label>
      </div>
    </AuthLayout>
  );
}
