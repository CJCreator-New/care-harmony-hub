import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { TwoFactorSetup } from '@/components/auth/TwoFactorSetup';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useMfaAssurance } from '@/lib/hooks/auth/useMfaAssurance';
import { getRoleLabel } from '@/types/rbac';

/**
 * Mandatory 2FA enrolment for privileged clinical roles (admin/doctor).
 * The route guard sends a user here when their role requires a second factor
 * and they have no verified Supabase MFA TOTP factor. This includes users who
 * had enabled the retired custom 2FA: that enrolment is not carried over.
 * Completing `mfa.verify` upgrades the session to aal2, after which the guard
 * lets them through.
 */
export default function MandatoryTwoFactorSetupPage() {
  const { logout, primaryRole } = useAuth();
  const { refresh } = useMfaAssurance();
  const navigate = useNavigate();
  const [finishing, setFinishing] = useState(false);

  const handleEnabled = () => {
    setFinishing(true);
    refresh();
    navigate('/dashboard', { replace: true });
  };

  return (
    <AuthLayout
      title="Two-factor authentication required"
      description={`Your role${primaryRole ? ` (${getRoleLabel(primaryRole)})` : ''} has access to protected health information. Set up an authenticator app before you continue.`}
      topLink={
        <Button variant="ghost" size="sm" disabled={finishing} onClick={() => logout()}>
          Sign out
        </Button>
      }
      footer={
        <p>
          Set this up before? Our sign-in system has changed, so add your authenticator again. You
          can remove the old entry from your app.
        </p>
      }
    >
      <TwoFactorSetup onEnabled={handleEnabled} />
    </AuthLayout>
  );
}
