import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/contexts/AuthContext';
import { useMfaAssurance } from '@/lib/hooks/auth/useMfaAssurance';
import { removeTotpFactor } from '@/lib/auth/mfa';
import { BackupCodes } from '@/components/auth/BackupCodes';
import { countBackupCodes } from '@/components/auth/backupCodes';
import { TwoFactorSetupModal } from '@/components/auth/TwoFactorSetupModal';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { formatPhone } from '@/lib/format/phone';
import { toast } from 'sonner';
import { getRoleLabel } from '@/types/rbac';

export function UserProfilePage() {
  const { profile, hospital, primaryRole } = useAuth();
  const { assurance, mandatory, refresh } = useMfaAssurance();
  const [showTwoFactorSetup, setShowTwoFactorSetup] = useState(false);
  const [showBackupCodes, setShowBackupCodes] = useState(false);
  const [isDisabling, setIsDisabling] = useState(false);
  const queryClient = useQueryClient();
  // Status comes from Supabase Auth MFA, not the legacy profiles.two_factor_enabled flag.
  const totpFactorId = assurance.status === 'ready' ? assurance.verifiedTotpFactorId : null;
  const twoFactorEnabled = totpFactorId !== null;
  const codesKey = ['backup-codes-left', profile?.user_id];
  const { data: codesLeft } = useQuery({
    queryKey: codesKey,
    queryFn: countBackupCodes,
    enabled: twoFactorEnabled,
  });
  const closeBackupCodes = () => {
    setShowBackupCodes(false);
    void queryClient.invalidateQueries({ queryKey: codesKey });
  };

  const handleDisable2FA = async () => {
    if (!totpFactorId || mandatory) return;
    setIsDisabling(true);
    try {
      await removeTotpFactor(totpFactorId);
      toast.success('Two-factor authentication turned off');
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Could not turn off two-factor authentication'
      );
    } finally {
      setIsDisabling(false);
      refresh();
    }
  };

  // The profile arrives after sign-in, so its absence means it is still loading.
  if (!profile) {
    return (
      <DashboardLayout>
        <div className="max-w-3xl space-y-6" role="status" aria-label="Loading your profile">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </DashboardLayout>
    );
  }

  const address = [hospital?.address, hospital?.city, hospital?.state].filter(Boolean).join(', ');
  const details: Array<[string, ReactNode]> = [
    ['Email', profile.email],
    ['Phone', formatPhone(profile.phone)],
    ['Role', primaryRole && getRoleLabel(primaryRole)],
    ['Hospital', hospital?.name],
    ['Hospital address', [address, hospital?.zip].filter(Boolean).join(' ')],
  ];

  return (
    <DashboardLayout>
      <div className="max-w-3xl space-y-6">
        <PageHeader title="My profile" description={`${profile.first_name} ${profile.last_name}`} />

        <section className="surface">
          <h2 className="border-b px-4 py-3 text-base font-semibold">Your details</h2>
          <dl className="grid gap-4 p-4 text-sm sm:grid-cols-2">
            {details.map(
              ([label, value]) =>
                value && (
                  <div key={label} className="min-w-0">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
                  </div>
                )
            )}
          </dl>
        </section>

        <section className="surface divide-y">
          <h2 className="px-4 py-3 text-base font-semibold">Sign-in and security</h2>

          <div className="flex flex-wrap items-center justify-between gap-4 p-4">
            {assurance.status === 'error' ? (
              <DataError resource="your two-factor status" onRetry={refresh} className="w-full" />
            ) : (
              <>
                <div className="min-w-0 flex-1 basis-60 space-y-1">
                  <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    Two-factor authentication
                    {assurance.status === 'ready' && (
                      <Badge variant={twoFactorEnabled ? 'success' : 'warning'}>
                        {twoFactorEnabled ? 'On' : 'Off'}
                      </Badge>
                    )}
                  </h3>
                  {assurance.status === 'ready' ? (
                    <p className="text-sm text-muted-foreground">
                      {twoFactorEnabled && mandatory
                        ? 'Your role requires it, so it cannot be turned off.'
                        : twoFactorEnabled
                          ? 'You enter a code from your phone when you sign in.'
                          : 'Adds a code from your phone to your password.'}
                    </p>
                  ) : (
                    <Skeleton className="h-5 w-48" />
                  )}
                </div>
                {twoFactorEnabled ? (
                  <Button
                    variant="outline"
                    onClick={handleDisable2FA}
                    loading={isDisabling}
                    disabled={mandatory}
                  >
                    Turn off
                  </Button>
                ) : (
                  <Button
                    onClick={() => setShowTwoFactorSetup(true)}
                    disabled={assurance.status !== 'ready'}
                  >
                    Set up
                  </Button>
                )}
              </>
            )}
          </div>

          {twoFactorEnabled && (
            <div className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="min-w-0 flex-1 basis-60 space-y-1">
                <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  Backup codes
                  {typeof codesLeft === 'number' && (
                    <Badge variant={codesLeft > 2 ? 'secondary' : 'warning'}>
                      {codesLeft === 0 ? 'None left' : `${codesLeft} left`}
                    </Badge>
                  )}
                </h3>
                <p className="text-sm text-muted-foreground">
                  They let you sign in if you lose your phone. When you make new codes, the old ones
                  stop working.
                </p>
              </div>
              <Button variant="outline" onClick={() => setShowBackupCodes(true)}>
                Make new codes
              </Button>
            </div>
          )}

          <div className="space-y-1 p-4">
            <h3 className="text-sm font-medium">Password</h3>
            <p className="text-sm text-muted-foreground">
              To change it, sign out and choose the forgotten password link on the sign-in page.
            </p>
          </div>
        </section>

        <Dialog open={showBackupCodes} onOpenChange={(open) => !open && closeBackupCodes()}>
          <DialogContent
            className="max-w-md"
            onInteractOutside={(event) => event.preventDefault()}
            onEscapeKeyDown={(event) => event.preventDefault()}
          >
            <DialogHeader>
              <DialogTitle>New backup codes</DialogTitle>
              <DialogDescription>
                Once the new codes appear, the old ones no longer work.
              </DialogDescription>
            </DialogHeader>
            {showBackupCodes && <BackupCodes onDone={closeBackupCodes} />}
          </DialogContent>
        </Dialog>

        <TwoFactorSetupModal
          open={showTwoFactorSetup}
          onOpenChange={setShowTwoFactorSetup}
          onSuccess={refresh}
        />
      </div>
    </DashboardLayout>
  );
}

export default UserProfilePage;
