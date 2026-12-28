import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';

import { ScheduleAppointmentModal } from '@/components/appointments/ScheduleAppointmentModal';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { DataError } from '@/components/common/DataStatus';
import { PatientFacts } from '@/components/patients/PatientSearch';
import { formatClock, fullName } from '@/components/patients/patientFormat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { usePendingAppointmentRequests } from '@/hooks/useReceptionistStats';
import { noticeText, useAnswerAppointmentRequest } from '@/lib/hooks/appointments';
import { useSamePhone } from '@/lib/hooks/patients';

type Request = NonNullable<ReturnType<typeof usePendingAppointmentRequests>['data']>[number];

const nameOf = (request: Request) =>
  (request.patient && fullName(request.patient)) || 'this patient';

const wishOf = (day: string, time: string | null) =>
  `${format(parseISO(day), 'EEE d MMM')}${time ? ` at ${formatClock(time)}` : ', any time'}`;

/** ADR-0015: the desk compares the records before a second chart of one person is used. */
function SamePhone({ patient }: { patient: NonNullable<Request['patient']> }) {
  const others = useSamePhone(patient);
  if (others.isError)
    return (
      <DataError resource="the check for a second record" onRetry={() => void others.refetch()} />
    );
  if (!others.data?.length) return null;
  return (
    <div className="rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-sm">
      <p className="font-medium">
        {others.data.length === 1
          ? 'Another record has this phone number'
          : `${others.data.length} other records have this phone number`}
      </p>
      <ul className="space-y-1">
        {others.data.map((other) => (
          <li key={other.id}>
            <p className="break-words">{fullName(other)}</p>
            <PatientFacts patient={other} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Requests from the patient portal. Confirming one books the appointment. */
export function PortalRequests() {
  const requests = usePendingAppointmentRequests();
  const answer = useAnswerAppointmentRequest();
  const [confirming, setConfirming] = useState<Request | null>(null);
  const [rejecting, setRejecting] = useState<Request | null>(null);
  const [asking, setAsking] = useState<Request | null>(null);
  const [message, setMessage] = useState('');

  const send = async (
    request: Request,
    kind: 'rejected' | 'reschedule_requested',
    text: string
  ) => {
    try {
      const notice = await answer.mutateAsync({
        requestId: request.id,
        patientId: request.patient_id,
        answer: kind,
        message: text,
      });
      const done = kind === 'rejected' ? 'Request turned down' : 'Another time asked for';
      if (notice === 'told') toast.success(done, { description: noticeText(notice) });
      else toast.warning(done, { description: noticeText(notice), duration: 10_000 });
    } catch (error) {
      toast.error('The answer was not saved', {
        description: error instanceof Error ? error.message : 'Try again.',
      });
      // Keeps the dialog open with what was typed.
      throw error;
    }
  };

  const renderList = () => {
    if (requests.isError)
      return <DataError resource="the portal requests" onRetry={() => void requests.refetch()} />;
    if (!requests.data)
      return (
        <div role="status" aria-label="Loading portal requests" className="surface divide-y">
          {[0, 1].map((row) => (
            <div key={row} className="space-y-2 px-4 py-3">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-4 w-3/5" />
            </div>
          ))}
        </div>
      );
    if (requests.data.length === 0)
      return <p className="text-sm text-muted-foreground">No requests waiting for an answer.</p>;
    return (
      <ul className="surface divide-y">
        {requests.data.map((request) => {
          const name = nameOf(request);
          return (
            <li key={request.id} className="space-y-3 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                <div className="min-w-0 flex-1 basis-64 space-y-1">
                  <p className="break-words font-medium">{name}</p>
                  {request.patient && <PatientFacts patient={request.patient} />}
                  <p className="tabular-nums">
                    {wishOf(request.preferred_date, request.preferred_time)}
                    {request.alternate_date &&
                      `, or ${wishOf(request.alternate_date, request.alternate_time)}`}
                    {request.doctor && `, with Dr ${fullName(request.doctor)}`}
                  </p>
                  <p className="break-words text-muted-foreground">
                    {request.reason_for_visit || request.appointment_type}
                  </p>
                  {request.verification_tier === 'tier1' && (
                    <Badge variant="outline" className="whitespace-normal">
                      Check a photo ID when they arrive
                    </Badge>
                  )}
                  {/* Before the buttons: it has to be read before anyone confirms. */}
                  {request.patient && <SamePhone patient={request.patient} />}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setRejecting(request)}
                  >
                    Turn down<span className="sr-only"> the request from {name}</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setMessage('');
                      setAsking(request);
                    }}
                  >
                    Another time<span className="sr-only"> for {name}</span>
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setConfirming(request)}>
                    Confirm<span className="sr-only"> the request from {name}</span>
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <section aria-labelledby="requests" className="space-y-3">
      <h2 id="requests" className="text-base font-semibold">
        Portal requests
      </h2>
      {renderList()}

      <ScheduleAppointmentModal
        open={!!confirming}
        onOpenChange={(open) => !open && setConfirming(null)}
        patient={confirming?.patient ?? undefined}
        request={confirming ?? undefined}
      />

      <ConfirmDestructiveAction
        open={!!rejecting}
        onOpenChange={(open) => !open && setRejecting(null)}
        title="Turn this request down?"
        description={
          rejecting && (
            <p>
              {nameOf(rejecting)} asked for{' '}
              {wishOf(rejecting.preferred_date, rejecting.preferred_time)}. They read your reason in
              the portal, so write it for them.
            </p>
          )
        }
        reasonLabel="Reason, as the patient will read it"
        reasonPlaceholder="Dr Nair is on leave that week. Please call us on the hospital number."
        confirmLabel="Turn down"
        onConfirm={async (reason) => {
          if (rejecting) await send(rejecting, 'rejected', reason);
        }}
      />

      <Dialog open={!!asking} onOpenChange={(open) => !open && setAsking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ask for another time</DialogTitle>
            <DialogDescription>
              The request closes, and the patient sends a new one with a day that suits both. If you
              already know a free time, use Confirm and book that instead.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (!asking) return;
              send(asking, 'reschedule_requested', message.trim()).then(
                () => setAsking(null),
                () => undefined
              );
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="another-time">Message to the patient</Label>
              <Textarea
                id="another-time"
                rows={3}
                required
                value={message}
                placeholder="Dr Nair is away on Tuesday. Is Wednesday or Thursday morning possible?"
                onChange={(event) => setMessage(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAsking(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                loading={answer.isPending}
                disabled={!message.trim() || answer.isPending}
              >
                Send
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
