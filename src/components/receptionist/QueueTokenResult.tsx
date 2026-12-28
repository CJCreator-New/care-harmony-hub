import { CheckCircle2 } from 'lucide-react';

/** Last screen of walk-in and check-in: the token is what the receptionist reads out. */
export function QueueTokenResult({
  patientName,
  queueNumber,
}: {
  patientName: string;
  queueNumber: number | null;
}) {
  return (
    <div role="status" className="space-y-3 py-4 text-center">
      <p className="flex items-center justify-center gap-2 text-sm">
        <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
        <span className="min-w-0 break-words">{patientName} has been added to the queue.</span>
      </p>
      {queueNumber && (
        <p>
          <span className="block text-sm text-muted-foreground">Queue number</span>
          <span className="text-5xl font-semibold tabular-nums">#{queueNumber}</span>
        </p>
      )}
    </div>
  );
}
