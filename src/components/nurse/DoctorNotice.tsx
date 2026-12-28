import { CircleCheck, OctagonAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

/**
 * What really happened to a critical notice. `told` is how many people have it: doctors, or the
 * administrators when no other doctor is active. The count does not say which.
 */
export function DoctorNotice({ told, reasons }: { told: number; reasons: string[] }) {
  const why = reasons.length > 0 && <AlertDescription>{reasons.join(', ')}.</AlertDescription>;

  if (told === 0)
    return (
      <Alert variant="destructive">
        <OctagonAlert />
        <AlertDescription className="mb-0.5 text-base font-semibold">
          Not sent. Call the doctor now.
        </AlertDescription>
        {why}
      </Alert>
    );
  return (
    <Alert variant="warning">
      <CircleCheck />
      <AlertDescription className="mb-0.5 text-base font-semibold">
        {told === 1 ? 'Notice sent to 1 person.' : `Notice sent to ${told} people.`}
      </AlertDescription>
      {why}
      <AlertDescription>
        It goes to a doctor, or to the administrators if no other doctor is active. A notice can be
        missed: if nobody comes, or the patient is getting worse, call the doctor.
      </AlertDescription>
    </Alert>
  );
}
