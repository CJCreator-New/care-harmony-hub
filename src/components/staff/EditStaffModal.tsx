import { useState, useEffect } from 'react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { UserRole } from '@/types/auth';
import { getRoleLabel } from '@/types/rbac';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { PhoneInput } from '@/components/ui/phone-input';

interface StaffMember {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  roles: UserRole[];
  created_at: string;
}

interface EditStaffModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: StaffMember | null;
  onSuccess: () => void;
}

const availableRoles: { value: UserRole; label: string; description: string }[] = [
  { value: 'admin', label: getRoleLabel('admin'), description: 'Full system access' },
  {
    value: 'doctor',
    label: getRoleLabel('doctor'),
    description: 'Consultations, prescriptions, lab orders',
  },
  {
    value: 'nurse',
    label: getRoleLabel('nurse'),
    description: 'Vitals, patient prep, doctor assistance',
  },
  {
    value: 'receptionist',
    label: getRoleLabel('receptionist'),
    description: 'Check-in, appointments, billing',
  },
  {
    value: 'pharmacist',
    label: getRoleLabel('pharmacist'),
    description: 'Dispensing, inventory management',
  },
  {
    value: 'lab_technician',
    label: getRoleLabel('lab_technician'),
    description: 'Lab tests, results entry',
  },
];

export function EditStaffModal({ open, onOpenChange, staff, onSuccess }: EditStaffModalProps) {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    phone: '',
  });
  const [selectedRoles, setSelectedRoles] = useState<UserRole[]>([]);
  const [rolesError, setRolesError] = useState(false);

  useEffect(() => {
    if (staff) {
      setFormData({
        first_name: staff.first_name,
        last_name: staff.last_name,
        phone: staff.phone || '',
      });
      setSelectedRoles(staff.roles);
      setRolesError(false);
    }
  }, [staff]);

  const toggleRole = (role: UserRole) => {
    setRolesError(false);
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staff) return;

    if (selectedRoles.length === 0) {
      setRolesError(true);
      return;
    }

    setIsLoading(true);
    try {
      // Update profile
      const { error: profileError } = await supabase
        .from('profiles')
        .update({
          first_name: formData.first_name,
          last_name: formData.last_name,
          phone: formData.phone || null,
        })
        .eq('id', staff.id);

      if (profileError) throw profileError;

      // Get current roles
      const { data: currentRoles } = await supabase
        .from('user_roles')
        .select('id, role')
        .eq('user_id', staff.user_id);

      const currentRoleValues = (currentRoles || []).map((r) => r.role as UserRole);

      // Roles to add
      const rolesToAdd = selectedRoles.filter((r) => !currentRoleValues.includes(r));

      // Roles to remove
      const rolesToRemove = currentRoleValues.filter((r) => !selectedRoles.includes(r));

      // Add new roles
      if (rolesToAdd.length > 0) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('hospital_id')
          .eq('id', staff.id)
          .single();

        const { error: addError } = await supabase.from('user_roles').insert(
          rolesToAdd.map((role) => ({
            user_id: staff.user_id,
            role,
            hospital_id: profile?.hospital_id,
          }))
        );

        if (addError) throw addError;
      }

      // Remove old roles
      if (rolesToRemove.length > 0) {
        const roleIdsToRemove = (currentRoles || [])
          .filter((r) => rolesToRemove.includes(r.role as UserRole))
          .map((r) => r.id);

        const { error: removeError } = await supabase
          .from('user_roles')
          .delete()
          .in('id', roleIdsToRemove);

        if (removeError) throw removeError;
      }

      toast({
        title: `${formData.first_name} ${formData.last_name} updated`,
      });

      onSuccess();
      onOpenChange(false);
    } catch (error) {
      console.error('Error updating staff:', error);
      toast({
        title: 'Could not save all changes',
        description: 'Reload the staff list to see which changes were saved.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const name = staff ? `${staff.first_name} ${staff.last_name}` : 'staff member';
  const addedRoles = selectedRoles.filter((role) => !staff?.roles.includes(role));
  const removedRoles = (staff?.roles ?? []).filter((role) => !selectedRoles.includes(role));
  const roleList = (roles: UserRole[]) => roles.map((role) => getRoleLabel(role)).join(', ');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit {name}</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {staff?.email}. The email address cannot be changed here.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="first_name">First name</Label>
              <Input
                id="first_name"
                value={formData.first_name}
                onChange={(e) => setFormData((prev) => ({ ...prev, first_name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="last_name">Last name</Label>
              <Input
                id="last_name"
                value={formData.last_name}
                onChange={(e) => setFormData((prev) => ({ ...prev, last_name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="phone">Phone number (optional)</Label>
              <PhoneInput
                id="phone"
                value={formData.phone}
                onChange={(phone) => setFormData((prev) => ({ ...prev, phone }))}
              />
            </div>
          </div>

          <fieldset aria-describedby="roles-help">
            <legend className="text-sm font-medium">Roles</legend>
            <p id="roles-help" className="text-sm text-muted-foreground">
              Roles decide what {staff?.first_name ?? 'this person'} can see and do.
            </p>
            <div className="mt-2 divide-y rounded-lg border">
              {availableRoles.map((role) => (
                <label
                  key={role.value}
                  className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-muted"
                >
                  <Checkbox
                    className="mt-0.5"
                    checked={selectedRoles.includes(role.value)}
                    onCheckedChange={() => toggleRole(role.value)}
                    aria-invalid={rolesError || undefined}
                  />
                  <span className="min-w-0 text-sm">
                    <span className="block font-medium">{role.label}</span>
                    <span className="block text-muted-foreground">{role.description}</span>
                  </span>
                </label>
              ))}
            </div>
            {rolesError && (
              <p role="alert" className="mt-2 text-sm text-destructive">
                Choose at least one role.
              </p>
            )}
          </fieldset>

          {(addedRoles.length > 0 || removedRoles.length > 0) && (
            <div role="status" className="rounded-lg bg-muted p-3 text-sm">
              <p className="font-medium">When you save, {name}:</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {addedRoles.length > 0 && <li>gets the access of {roleList(addedRoles)}</li>}
                {removedRoles.length > 0 && <li>loses the access of {roleList(removedRoles)}</li>}
              </ul>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isLoading}>
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
