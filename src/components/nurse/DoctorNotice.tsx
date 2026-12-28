import { CircleCheck, OctagonAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

/** What really happened to a critical notice. `told` is how many doctors have it. */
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
        {told === 1 ? 'The doctor has a notice.' : `${told} doctors have a notice.`}
      </AlertDescription>
      {why}
      <AlertDescription>
        A notice can be missed. If nobody comes, or the patient is getting worse, call.
      </AlertDescription>
    </Alert>
  );
}
