import { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { AuthField } from '@/components/auth/AuthLayout';
import { BackupCodes } from '@/components/auth/BackupCodes';
import { setShowingBackupCodes } from '@/components/auth/backupCodes';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import {
  cancelTotpEnrollment,
  confirmTotpEnrollment,
  startTotpEnrollment,
  type PendingTotpEnrollment,
} from '@/lib/auth/mfa';

interface TwoFactorSetupProps {
  /** Called as soon as the factor is verified: two-factor sign-in is on from now. */
  onVerified?: () => void;
  /** Called once the user has seen their backup codes. */
  onEnabled?: () => void;
  /** Called after the user abandons the enrolment (the unverified factor is removed). */
  onCancel?: () => void;
}

/**
 * TOTP enrolment through Supabase Auth MFA:
 * enroll -> show QR/secret -> challenge + verify a code from the app -> backup codes.
 * The factor only counts once `verify` succeeds; unverified factors are
 * removed on cancel, on retry and when the component unmounts.
 */
export function TwoFactorSetup({ onVerified, onEnabled, onCancel }: TwoFactorSetupProps = {}) {
  const [pending, setPending] = useState<PendingTotpEnrollment | null>(null);
  const [isVerified, setIsVerified] = useState(false);
  const [code, setCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingFactorRef = useRef<string | null>(null);

  // Remove an unverified factor if the user navigates away mid-enrolment.
  useEffect(() => {
    return () => {
      if (pendingFactorRef.current) void cancelTotpEnrollment(pendingFactorRef.current);
      setShowingBackupCodes(false);
    };
  }, []);

  const start = async () => {
    setIsLoading(true);
    setError(null);
    setCode('');
    try {
      if (pendingFactorRef.current) {
        await cancelTotpEnrollment(pendingFactorRef.current);
        pendingFactorRef.current = null;
      }
      const enrollment = await startTotpEnrollment();
      pendingFactorRef.current = enrollment.factorId;
      setPending(enrollment);
    } catch (err) {
      setPending(null);
      setError(err instanceof Error ? err.message : 'Could not start enrolment');
      toast.error('Could not start two-factor setup');
    } finally {
      setIsLoading(false);
    }
  };

  const verify = async () => {
    if (!pending) return;
    setIsLoading(true);
    setError(null);
    try {
      // Before the call: the confirmed session arrives while it is still running.
      setShowingBackupCodes(true);
      await confirmTotpEnrollment(pending.factorId, code);
      pendingFactorRef.current = null;
      setPending(null);
      setCode('');
      setIsVerified(true);
      toast.success('Two-factor authentication is on');
      onVerified?.();
    } catch (err) {
      setShowingBackupCodes(false);
      setCode('');
      setError(err instanceof Error ? err.message : 'Invalid code');
    } finally {
      setIsLoading(false);
    }
  };

  const cancel = async () => {
    setIsLoading(true);
    if (pendingFactorRef.current) await cancelTotpEnrollment(pendingFactorRef.current);
    pendingFactorRef.current = null;
    setPending(null);
    setCode('');
    setError(null);
    setIsLoading(false);
    onCancel?.();
  };

  if (isVerified) {
    return (
      <BackupCodes
        onDone={() => {
          setShowingBackupCodes(false);
          onEnabled?.();
        }}
      />
    );
  }

  if (!pending) {
    return (
      <div className="space-y-5">
        <p className="text-sm">
          You scan a QR code with an authenticator app, for example Google Authenticator, Microsoft
          Authenticator, Authy or 1Password, and confirm with a 6-digit code. Have your phone ready.
        </p>
        {error && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Button onClick={start} loading={isLoading}>
          Set up authenticator
        </Button>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === 6 && !isLoading) void verify();
      }}
    >
      <div>
        <h2 className="text-base font-semibold">1. Scan the QR code</h2>
        {/* White in both themes: many phone cameras cannot read a code on a dark background. */}
        <div className="mt-3 flex justify-center rounded-xl border bg-white p-4">
          <img src={pending.qrCode} alt="Authenticator QR code" className="size-48" />
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Cannot scan it? Enter this key in the app:{' '}
          <code className="break-all text-foreground">{pending.secret}</code>
        </p>
      </div>

      <div>
        <h2 className="mb-3 text-base font-semibold">2. Enter the code from the app</h2>
        <AuthField id="verification-code" label="6-digit code" error={error}>
          <Input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            className="font-mono text-base tracking-[0.3em]"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </AuthField>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={isLoading} disabled={code.length !== 6}>
          Verify and enable
        </Button>
        <Button type="button" variant="outline" onClick={start} disabled={isLoading}>
          New QR code
        </Button>
        <Button type="button" variant="ghost" onClick={cancel} disabled={isLoading}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
