import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import type { UserRole } from '@/types/auth';
import { getRoleLabel } from '@/types/rbac';
import { changeStaffRoles, StaffChangeError, type StaffMember } from './staffRoles';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

interface EditStaffModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: StaffMember | null;
  onSuccess: () => void;
}

const ROLES: { value: UserRole; description: string }[] = [
  { value: 'admin', description: 'Everything, including staff and settings' },
  { value: 'doctor', description: 'Consultations, prescriptions, lab orders' },
  { value: 'nurse', description: 'Vitals, preparing patients, ward care' },
  { value: 'receptionist', description: 'Check-in, appointments, billing' },
  { value: 'pharmacist', description: 'Dispensing and medicine stock' },
  { value: 'lab_technician', description: 'Lab tests and results' },
];

const roleList = (roles: UserRole[]) => roles.map(getRoleLabel).join(', ');

/** Changes what a person can see and do. Their name and phone are theirs to change. */
export function EditStaffModal({ open, onOpenChange, staff, onSuccess }: EditStaffModalProps) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const [selected, setSelected] = useState<UserRole[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && staff) {
      setSelected(staff.roles);
      setError(null);
    }
  }, [open, staff]);

  if (!staff) return null;
  const name = `${staff.first_name} ${staff.last_name}`;
  const added = selected.filter((role) => !staff.roles.includes(role));
  const removed = staff.roles.filter((role) => !selected.includes(role));

  const toggle = (role: UserRole) => {
    setError(null);
    setSelected((before) =>
      before.includes(role) ? before.filter((item) => item !== role) : [...before, role]
    );
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (selected.length === 0) {
      setError('Choose at least one role. To take away all access, use Remove access.');
      return;
    }
    if (!user?.id || !profile?.hospital_id) return;
    setIsSaving(true);
    try {
      await changeStaffRoles({
        hospitalId: profile.hospital_id,
        actorId: user.id,
        userId: staff.user_id,
        wanted: selected,
        action: 'staff_role_change',
      });
      toast({ title: `Roles of ${name} saved` });
      onSuccess();
      onOpenChange(false);
    } catch (cause) {
      setError(
        cause instanceof StaffChangeError
          ? cause.message
          : 'The roles were not saved. Check the connection and try again.'
      );
      onSuccess();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Roles of {name}</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {staff.email}. Roles decide what {staff.first_name} can see and do.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={save} className="space-y-6">
          <fieldset>
            <legend className="sr-only">Roles</legend>
            <div className="divide-y rounded-lg border">
              {ROLES.map(({ value, description }) => (
                <label
                  key={value}
                  className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-muted"
                >
                  <Checkbox
                    className="mt-0.5"
                    checked={selected.includes(value)}
                    onCheckedChange={() => toggle(value)}
                  />
                  <span className="min-w-0 text-sm">
                    <span className="block font-medium">{getRoleLabel(value)}</span>
                    <span className="block text-muted-foreground">{description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {added.length + removed.length > 0 && (
            <div role="status" className="rounded-lg bg-muted p-3 text-sm">
              <p className="font-medium">When you save, {name}:</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {added.length > 0 && <li>gets the access of {roleList(added)}</li>}
                {removed.length > 0 && <li>loses the access of {roleList(removed)}</li>}
              </ul>
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={isSaving}
              disabled={selected.length > 0 && added.length + removed.length === 0}
            >
              Save roles
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
