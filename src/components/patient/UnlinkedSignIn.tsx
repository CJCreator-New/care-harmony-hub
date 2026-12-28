import { Link2Off } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

/** Shown instead of an error with Retry: only the hospital can link a sign-in to a record. */
export function UnlinkedSignIn() {
  return (
    <Alert role="status" variant="warning" className="text-base">
      <Link2Off aria-hidden="true" />
      <p className="font-semibold">This sign-in is not linked to a patient record yet</p>
      <AlertDescription className="text-base">
        The front desk can link it. Your appointments, prescriptions and results will then show
        here.
      </AlertDescription>
    </Alert>
  );
}
