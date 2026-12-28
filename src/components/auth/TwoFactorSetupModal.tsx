import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { TwoFactorSetup } from '@/components/auth/TwoFactorSetup';

interface TwoFactorSetupModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

/**
 * Optional (self-service) TOTP enrolment from the profile page. Uses the same
 * Supabase Auth MFA flow as the mandatory enrolment page. Closing the dialog
 * unmounts TwoFactorSetup, which removes any unverified factor. Once the backup
 * codes are on screen, only a button closes it: a stray click would lose them.
 */
export const TwoFactorSetupModal: React.FC<TwoFactorSetupModalProps> = ({
  open,
  onOpenChange,
  onSuccess,
}) => {
  const [isVerified, setIsVerified] = useState(false);
  const change = (next: boolean) => {
    if (!next) setIsVerified(false);
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent
        className="max-w-md"
        onInteractOutside={(event) => isVerified && event.preventDefault()}
        onEscapeKeyDown={(event) => isVerified && event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            {isVerified ? 'Two-factor authentication is on' : 'Set up two-factor authentication'}
          </DialogTitle>
          <DialogDescription>
            Protect your account with a code from an authenticator app.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <TwoFactorSetup
            onVerified={() => {
              setIsVerified(true);
              onSuccess?.();
            }}
            onEnabled={() => change(false)}
            onCancel={() => change(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
