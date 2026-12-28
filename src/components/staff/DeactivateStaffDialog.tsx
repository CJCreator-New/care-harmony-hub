import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { getRoleLabel } from '@/types/rbac';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { changeStaffRoles, StaffChangeError, type StaffMember } from './staffRoles';

interface DeactivateStaffDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: StaffMember | null;
  onSuccess: () => void;
}

export function DeactivateStaffDialog({
  open,
  onOpenChange,
  staff,
  onSuccess,
}: DeactivateStaffDialogProps) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const name = staff ? `${staff.first_name} ${staff.last_name}` : 'this person';

  // Throws on failure so the confirmation stays open and the reason is kept.
  const removeAccess = async (reason: string) => {
    if (!staff || !user?.id || !profile?.hospital_id) return;
    setIsSaving(true);
    try {
      await changeStaffRoles({
        hospitalId: profile.hospital_id,
        actorId: user.id,
        userId: staff.user_id,
        wanted: [],
        action: 'staff_deactivate',
        reason,
      });
      toast({ title: `${name} no longer has access` });
      onSuccess();
      onOpenChange(false);
    } catch (error) {
      toast({
        title: `Could not remove the access of ${name}`,
        description:
          error instanceof StaffChangeError ? error.message : 'Check the connection and try again.',
        variant: 'destructive',
      });
      onSuccess();
      throw error;
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ConfirmDestructiveAction
      open={open}
      onOpenChange={onOpenChange}
      title={`Remove the access of ${name}?`}
      description={
        <div className="space-y-3">
          {staff && (
            <p className="[overflow-wrap:anywhere]">
              {staff.email}, {staff.roles.map(getRoleLabel).join(', ')}
            </p>
          )}
          <p>
            They lose all their roles and can no longer open this hospital&apos;s records. What they
            wrote stays. To give access again, invite the same email address.
          </p>
        </div>
      }
      confirmLabel="Remove access"
      reasonLabel="Reason (saved in the audit log)"
      reasonPlaceholder="For example: left the hospital on 31 October"
      isPending={isSaving}
      onConfirm={removeAccess}
    />
  );
}
