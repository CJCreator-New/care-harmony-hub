import { CircleCheck, OctagonAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import type { HandoffOutcome } from '@/hooks/useWorkflowOrchestrator';

/** Who has a critical notice, and why it was sent. */
export type CriticalNoticeResult = HandoffOutcome & { reasons: string[] };

const people = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** What really happened to a critical notice. It is red until a doctor has it. */
export function DoctorNotice({ told, onlyAdmins, reasons }: CriticalNoticeResult) {
  const why = reasons.length > 0 && <AlertDescription>{reasons.join(', ')}.</AlertDescription>;

  if (told === 0 || onlyAdmins)
    return (
      <Alert variant="destructive">
        <OctagonAlert />
        <AlertDescription className="mb-0.5 text-base font-semibold">
          {told === 0 ? 'Not sent. Call the doctor now.' : 'No doctor has this. Call a doctor now.'}
        </AlertDescription>
        {why}
        {told > 0 && (
          <AlertDescription>
            {people(told, 'administrator has', 'administrators have')} a notice, because no other
            doctor is active in the app.
          </AlertDescription>
        )}
      </Alert>
    );
  return (
    <Alert variant="warning">
      <CircleCheck />
      <AlertDescription className="mb-0.5 text-base font-semibold">
        Notice sent to {people(told, 'doctor', 'doctors')}.
      </AlertDescription>
      {why}
      <AlertDescription>
        A notice can be missed. If nobody comes, or the patient is getting worse, call the doctor.
      </AlertDescription>
    </Alert>
  );
}
