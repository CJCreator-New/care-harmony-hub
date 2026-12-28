import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, TriangleAlert } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useGetOrCreateConsultation, type Consultation } from '@/hooks/useConsultations';
import { queueReason, useActiveQueue } from '@/hooks/useQueue';
import { readyForMe } from './readyPatients';
import type { FinishOutcome } from './useFinishVisit';

interface VisitDoneProps {
  consultation: Consultation;
  outcome: Extract<FinishOutcome, { done: true }>;
}

/** What was sent, what is left to do by hand, and the next patient. */
export function VisitDone({ consultation, outcome }: VisitDoneProps) {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { data: queue } = useActiveQueue();
  const start = useGetOrCreateConsultation();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);

  const { prescriptions, lab_orders } = outcome.orders;
  const name = `${consultation.patient?.first_name ?? ''} ${consultation.patient?.last_name ?? ''}`;
  const ready = readyForMe(queue, profile?.id, consultation.patient_id);
  const next = ready[0];
  const nextName = `${next?.patient?.first_name ?? ''} ${next?.patient?.last_name ?? ''}`.trim();

  const seeNext = async () => {
    if (!next) return;
    try {
      const visit = await start.mutateAsync(next.patient_id);
      navigate(`/consultations/${visit.id}`);
    } catch {
      // The hook has said why. The button stays for another try.
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="surface space-y-5 p-6">
        <div className="flex items-start gap-3">
          <Check className="mt-1 size-5 shrink-0 text-success" aria-hidden="true" />
          <div className="min-w-0">
            <h1 ref={heading} tabIndex={-1} className="text-xl font-semibold focus:outline-none">
              Consultation completed
            </h1>
            <p className="text-sm text-muted-foreground">{name}</p>
          </div>
        </div>

        <ul className="space-y-1 text-sm">
          <li>
            {prescriptions.length > 0
              ? `Sent to the pharmacy: ${prescriptions.map((p) => p.medication_name).join(', ')}`
              : 'No medicines prescribed'}
          </li>
          <li>
            {lab_orders.length > 0
              ? `Sent to the laboratory: ${lab_orders.map((order) => order.test).join(', ')}`
              : 'No lab tests ordered'}
          </li>
        </ul>

        {outcome.followUps.length > 0 && (
          <Alert variant="warning" role="status">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>Still to do by hand</AlertTitle>
            <AlertDescription>
              <ul className="space-y-1">
                {outcome.followUps.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap gap-2">
          {next ? (
            <Button onClick={seeNext} loading={start.isPending} className="max-w-full">
              <span className="truncate">See next patient: {nextName}</span>
            </Button>
          ) : (
            <Button asChild>
              <Link to="/dashboard">Back to my dashboard</Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link to={`/workflow/discharge?patient=${consultation.patient_id}`}>
              Start discharge
            </Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link to="/consultations">All consultations</Link>
          </Button>
        </div>
        <p className="min-h-5 text-sm text-muted-foreground">
          {next
            ? [queueReason(next), ready.length > 1 && `${ready.length} patients are ready`]
                .filter(Boolean)
                .join('. ')
            : queue && 'Nobody else is ready for you now.'}
        </p>
      </div>
    </div>
  );
}
