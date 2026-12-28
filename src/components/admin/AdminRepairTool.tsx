import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

interface AdminRepairToolProps {
  onSuccess?: () => void;
}

/**
 * Repairs an account that has no hospital yet (roadmap S0-03).
 *
 * Tenant membership and roles are server-managed: the profiles guard trigger
 * rejects a client-side `hospital_id` change and user_roles no longer accepts
 * self-assigned roles. The only self-service repair is the hospital sign-up
 * path (`create-hospital-admin` edge function via `createHospitalAndProfile`),
 * which creates the profile if missing, a new hospital, the tenant key and the
 * admin role in one server transaction, and only for an account that has no
 * hospital and no role. An account that already has a hospital but lacks the
 * admin role must be granted it by an existing admin of that hospital.
 */
export function AdminRepairTool({ onSuccess }: AdminRepairToolProps) {
  const {
    user,
    profile,
    hospital,
    roles,
    isLoading: authLoading,
    createHospitalAndProfile,
  } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [isRepairing, setIsRepairing] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [hospitalName, setHospitalName] = useState('My Hospital');

  const hasHospital = !!hospital || !!profile?.hospital_id;
  const hasAdminRole = roles.includes('admin');
  const needsRepair = !hasHospital || !hasAdminRole;
  const canSelfRepair = !hasHospital;

  const handleRepair = async () => {
    if (!user) {
      toast({
        title: 'Not authenticated',
        description: 'Sign in first.',
        variant: 'destructive',
      });
      return;
    }

    setIsRepairing(true);

    try {
      const { error } = await createHospitalAndProfile({
        name: hospitalName.trim() || 'My Hospital',
      });
      if (error) throw error;

      toast({
        title: 'Account repaired',
        description: 'Your hospital and admin access have been configured. Refreshing.',
      });

      setDialogOpen(false);
      onSuccess?.();

      // Refresh auth session then navigate instead of doing a full page reload
      await supabase.auth.refreshSession();
      navigate('/dashboard');
    } catch (error) {
      console.error('Repair failed:', error);
      toast({
        title: 'Repair failed',
        description: error instanceof Error ? error.message : 'Something went wrong.',
        variant: 'destructive',
      });
    } finally {
      setIsRepairing(false);
    }
  };

  if (authLoading) {
    return null;
  }

  if (!needsRepair) {
    return (
      <Alert variant="success">
        <CheckCircle2 aria-hidden="true" />
        <AlertTitle>Account configured</AlertTitle>
        <AlertDescription>Your account has a hospital and admin access.</AlertDescription>
      </Alert>
    );
  }

  return (
    <Alert variant="warning">
      <AlertTriangle aria-hidden="true" />
      <AlertTitle>Account setup incomplete</AlertTitle>
      <AlertDescription className="space-y-3">
        <p>
          {!hasHospital && !hasAdminRole
            ? 'Your account is missing hospital assignment and admin role.'
            : !hasHospital
              ? 'Your account is not assigned to a hospital.'
              : 'Your account is missing the admin role.'}
        </p>
        {!canSelfRepair ? (
          <p>
            Roles are granted by an administrator of your hospital. Ask an existing admin to assign
            you the admin role from Staff Management.
          </p>
        ) : (
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button>Repair account</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Repair admin account</DialogTitle>
                <DialogDescription>
                  This creates a new hospital, assigns your account to it and makes you its admin.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                <Label htmlFor="hospitalName">Hospital name</Label>
                <Input
                  id="hospitalName"
                  autoComplete="organization"
                  value={hospitalName}
                  onChange={(e) => setHospitalName(e.target.value)}
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleRepair} loading={isRepairing}>
                  Create hospital
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </AlertDescription>
    </Alert>
  );
}
