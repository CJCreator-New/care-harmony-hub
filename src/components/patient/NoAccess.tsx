import { useNavigate } from 'react-router-dom';
import { Link2Off, LogIn } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { SIGN_IN_ENDED } from '@/lib/hooks/patients/portalAccess';

/**
 * Shown instead of an error with Retry when trying again cannot help: the sign-in has ended, or it
 * was never linked to a patient record.
 */
export function NoAccess({ error }: { error: string | null }) {
  return error === SIGN_IN_ENDED ? <SignInEnded /> : <NotLinked />;
}

/** The public pages send a person who is still signed in back to the dashboard, so sign out first. */
function useLeaveFor() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  return (path: string) => void logout().then(() => navigate(path));
}

function SignInEnded() {
  const leaveFor = useLeaveFor();
  return (
    <Alert role="status" variant="warning" className="text-base">
      <LogIn aria-hidden="true" />
      <p className="font-semibold">Your sign-in has ended</p>
      <AlertDescription className="space-y-3 text-base">
        <p>Sign in again to see your record.</p>
        <Button onClick={() => leaveFor('/patient-login')}>Sign in again</Button>
      </AlertDescription>
    </Alert>
  );
}

/**
 * No screen links an existing sign-in: `register-patient` links a record only while it creates a
 * new account, and it needs the email address, MRN, date of birth and last name on the record.
 */
function NotLinked() {
  const leaveFor = useLeaveFor();
  return (
    <Alert role="status" variant="warning" className="text-base">
      <Link2Off aria-hidden="true" />
      <p className="font-semibold">This sign-in is not linked to a patient record</p>
      <AlertDescription className="space-y-3 text-base">
        <p>To see your visits, medicines and results here:</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Ask the front desk for the hospital code and your record number (MRN), and to put your
            email address on your record. Give them an address that you have not used here before.
          </li>
          <li>Register again with that email address.</li>
        </ol>
        <Button variant="outline" onClick={() => leaveFor('/patient-register')}>
          Sign out and register again
        </Button>
      </AlertDescription>
    </Alert>
  );
}
