import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AuthField, AuthLayout } from '@/components/auth/AuthLayout';
import { DataError } from '@/components/common/DataStatus';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SkeletonForm } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { useMfaAssurance } from '@/lib/hooks/auth/useMfaAssurance';
import { MFA_REENROLL_LOGIN_STATE, redeemBackupCode, verifyTotpCode } from '@/lib/auth/mfa';

/**
 * Login-time second factor. The route guard sends every signed-in user here
 * whose session is aal1 but who has a verified TOTP factor, and also when the
 * assurance lookup fails (fail closed). No app route renders until
 * `mfa.verify` upgrades the session to aal2.
 */
export default function MfaChallengePage() {
  const { logout } = useAuth();
  const { assurance, refresh } = useMfaAssurance();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'totp' | 'backup'>('totp');
  const [code, setCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const factorId = assurance.status === 'ready' ? assurance.verifiedTotpFactorId : null;

  const handleVerify = async () => {
    if (!factorId) return;
    setIsBusy(true);
    setError(null);
    try {
      await verifyTotpCode(factorId, code);
      refresh();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setCode('');
      setError(err instanceof Error ? err.message : 'Invalid code');
    } finally {
      setIsBusy(false);
    }
  };

  const handleBackupCode = async () => {
    setIsBusy(true);
    setError(null);
    try {
      const ok = await redeemBackupCode(code);
      if (!ok) {
        setError('That backup code was not accepted.');
        return;
      }
      // The server has removed the TOTP factor. End this aal1 session; at the
      // next login a mandatory-role user is sent to enrol a new authenticator.
      await supabase.auth.signOut({ scope: 'local' });
      toast.success('Backup code accepted', {
        description: 'Sign in again and set up your authenticator app.',
      });
      navigate('/hospital/login', { replace: true, state: MFA_REENROLL_LOGIN_STATE });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup code recovery failed');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSignOut = async () => {
    setIsBusy(true);
    await logout();
    navigate('/hospital/login', { replace: true });
  };

  const isTotp = mode === 'totp';
  const canSubmit = isTotp ? code.length === 6 && !!factorId : !!code.trim();

  return (
    <AuthLayout
      title={isTotp ? 'Two-factor authentication' : 'Use a backup code'}
      description={
        assurance.status === 'error'
          ? undefined
          : isTotp
            ? 'Enter the 6-digit code from your authenticator app to continue.'
            : 'Enter one of your backup codes. Your authenticator will be removed and you will set up a new one after signing in again.'
      }
      topLink={
        <Button variant="ghost" size="sm" onClick={handleSignOut} disabled={isBusy}>
          Sign out
        </Button>
      }
    >
      {assurance.status === 'error' && (
        <DataError resource="the security status of your sign-in" onRetry={refresh} />
      )}

      {assurance.status === 'loading' && <SkeletonForm fields={1} />}

      {assurance.status === 'ready' && (
        <form
          noValidate
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (isBusy || !canSubmit) return;
            void (isTotp ? handleVerify() : handleBackupCode());
          }}
        >
          <AuthField id="mfa-code" label={isTotp ? 'Code' : 'Backup code'} error={error}>
            <Input
              key={mode}
              type="text"
              inputMode={isTotp ? 'numeric' : 'text'}
              autoComplete="one-time-code"
              maxLength={isTotp ? 6 : 64}
              value={code}
              autoFocus
              className={cn('h-12 text-center font-mono text-xl', isTotp && 'tracking-[0.3em]')}
              onChange={(e) => setCode(isTotp ? e.target.value.replace(/\D/g, '') : e.target.value)}
            />
          </AuthField>

          <Button type="submit" size="lg" className="w-full" loading={isBusy} disabled={!canSubmit}>
            {isTotp ? 'Verify' : 'Use backup code'}
          </Button>

          <Button
            type="button"
            variant="link"
            className="h-auto px-0"
            disabled={isBusy}
            onClick={() => {
              setMode(isTotp ? 'backup' : 'totp');
              setCode('');
              setError(null);
            }}
          >
            {isTotp ? 'Lost your phone? Use a backup code' : 'Back to the authenticator app'}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
