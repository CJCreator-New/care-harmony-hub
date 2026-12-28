import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ClipboardCheck, DatabaseZap, Info } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';

import { DataError } from '@/components/common/DataStatus';
import { ClearBill } from '@/components/discharge/ClearBill';
import { ClearMedicines } from '@/components/discharge/ClearMedicines';
import { DischargeRow } from '@/components/discharge/DischargeRow';
import { ReleasePatient } from '@/components/discharge/ReleasePatient';
import { SignAgain } from '@/components/discharge/SignAgain';
import { StartDischarge } from '@/components/discharge/StartDischarge';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { usePatient, type Patient } from '@/lib/hooks/patients';
import {
  isWaitingFor,
  myPart,
  SETUP_MISSING,
  useDischarges,
  type Discharge,
  type DischargePart,
} from '@/modules/discharge-pipeline';

const STEPS: Record<DischargePart, typeof SignAgain> = {
  doctor: SignAgain,
  pharmacy: ClearMedicines,
  billing: ClearBill,
  nurse: ReleasePatient,
};

export default function DischargeWorkflowPage() {
  const { primaryRole, profile } = useAuth();
  const { open, finished, isLoading, isError, isSetupMissing, refetch } = useDischarges();
  const part = myPart(primaryRole);
  const canStart = primaryRole === 'doctor' || primaryRole === 'admin';

  const [step, setStep] = useState<Discharge | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [patient, setPatient] = useState<Patient | null>(null);

  // `?patient=<id>`: their discharge when there is one, or else a new one for them.
  const [params, setParams] = useSearchParams();
  const linkedId = params.get('patient') ?? undefined;
  const { data: linkedPatient, isLoading: isLinkedLoading } = usePatient(linkedId);
  const isLinkedOpen = !!open?.some((discharge) => discharge.patient_id === linkedId);
  const isLinkedMissing = !!linkedId && !!open && !isLinkedOpen;
  const handledLink = useRef<string>();

  const startFor = (next: Patient | null) => {
    setPatient(next);
    setIsStarting(true);
    setIsDialogOpen(true);
  };
  const openStep = (discharge: Discharge) => {
    setStep(discharge);
    setIsStarting(false);
    setIsDialogOpen(true);
  };
  const close = () => {
    setIsDialogOpen(false);
    if (linkedId) setParams({}, { replace: true });
  };

  useEffect(() => {
    if (!linkedId || handledLink.current === linkedId) return;
    if (isLinkedOpen) {
      handledLink.current = linkedId;
      const row = document.getElementById(`discharge-${linkedId}`);
      row?.focus();
      row?.scrollIntoView?.({ block: 'center' });
    } else if (isLinkedMissing && canStart && !isLinkedLoading) {
      handledLink.current = linkedId;
      startFor(linkedPatient ?? null);
    }
  }, [linkedId, isLinkedOpen, isLinkedMissing, isLinkedLoading, linkedPatient, canStart]);

  const mine = (open ?? []).filter((discharge) => isWaitingFor(discharge, part));
  const others = (open ?? []).filter((discharge) => !isWaitingFor(discharge, part));
  const canCancel = (discharge: Discharge) =>
    primaryRole === 'admin' ||
    (primaryRole === 'doctor' && !!profile && discharge.initiated_by === profile.id);
  const Step = part ? STEPS[part] : null;

  return (
    <DashboardLayout>
      <div className="load-in-order space-y-6">
        <PageHeader
          title="Discharge"
          description={
            open ? `${mine.length} waiting for you, ${others.length} with others` : undefined
          }
          descriptionPending={isLoading}
          actions={
            canStart &&
            !isSetupMissing && (
              <Button
                variant={mine.length > 0 ? 'outline' : 'default'}
                onClick={() => startFor(null)}
              >
                Start a discharge
              </Button>
            )
          }
        />

        {isSetupMissing ? (
          <Alert variant="warning">
            <DatabaseZap />
            <AlertDescription>{SETUP_MISSING}</AlertDescription>
          </Alert>
        ) : isError ? (
          <DataError resource="the discharges" onRetry={() => void refetch()} />
        ) : isLoading || !open ? (
          <div role="status" aria-label="Loading discharges" className="space-y-3">
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
          </div>
        ) : (
          <>
            {isLinkedMissing && !canStart && !isLinkedLoading && (
              <Alert variant="info">
                <Info />
                <AlertDescription>
                  {linkedPatient ? fullName(linkedPatient) : 'This patient'} has no discharge in
                  progress. A doctor starts it.
                </AlertDescription>
              </Alert>
            )}
            <Section id="discharges-mine" title="Waiting for you">
              {mine.length === 0 ? (
                <EmptyState
                  icon={ClipboardCheck}
                  size="sm"
                  title="No discharge is waiting for you"
                  description={
                    canStart ? undefined : 'You get a notice when a discharge needs you.'
                  }
                />
              ) : (
                <ul className="surface divide-y">
                  {mine.map((discharge, index) => (
                    <DischargeRow
                      key={discharge.id}
                      discharge={discharge}
                      part={part ?? undefined}
                      isFirst={index === 0}
                      canCancel={canCancel(discharge)}
                      onOpen={() => openStep(discharge)}
                    />
                  ))}
                </ul>
              )}
            </Section>
            {others.length > 0 && (
              <Section id="discharges-others" title="With others">
                <ul className="surface divide-y">
                  {others.map((discharge) => (
                    <DischargeRow
                      key={discharge.id}
                      discharge={discharge}
                      canCancel={canCancel(discharge)}
                    />
                  ))}
                </ul>
              </Section>
            )}
            {!!finished?.length && (
              <Section id="discharges-finished" title="Finished in the last 7 days">
                <ul className="surface divide-y">
                  {finished.map((discharge) => (
                    <DischargeRow key={discharge.id} discharge={discharge} />
                  ))}
                </ul>
              </Section>
            )}
          </>
        )}
      </div>

      <Dialog open={isDialogOpen} onOpenChange={(next) => !next && close()}>
        {/* A press beside the dialog does not close it: what was typed would be lost. */}
        <DialogContent
          className="sm:max-w-2xl"
          onInteractOutside={(event) => event.preventDefault()}
        >
          {isStarting ? (
            <StartDischarge
              patient={patient}
              onPatientChange={setPatient}
              onDone={close}
              onCancel={close}
            />
          ) : (
            step && Step && <Step discharge={step} onDone={close} onCancel={close} />
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}

const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section aria-labelledby={id} className="space-y-3">
    <h2 id={id} className="text-base font-semibold">
      {title}
    </h2>
    {children}
  </section>
);
