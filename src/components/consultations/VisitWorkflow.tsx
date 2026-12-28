import { useEffect, useMemo, useRef, useState } from 'react';
import { differenceInYears, format } from 'date-fns';
import { MoreHorizontal, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

import { missingFrom, isTyped } from '@/components/prescriptions/medicine';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/ui/page-header';
import { Stepper } from '@/components/ui/stepper';
import type { AISuggestions, AIVisitDetails } from '@/hooks/useAIAssistance';
import type { Consultation } from '@/hooks/useConsultations';
import { usePermissions } from '@/hooks/usePermissions';
import { toOrderItems, useOrderSafety, usePatientClinicalContext } from '@/modules/order-safety';
import {
  evaluateVitalSigns,
  fromVitalsRecord,
  hasNews2Parameters,
  verifiedWeightKg,
} from '@/modules/vital-signs';
import { AddendumDialog } from './AddendumDialog';
import { AISuggestionsPanel } from './AISuggestionsPanel';
import { ConsultationTemplateSelector } from './ConsultationTemplateSelector';
import { isSentPrescription } from './finishVisit';
import { PatientContextBar } from './PatientContextBar';
import { PatientSidebar } from './PatientSidebar';
import { addPrompts, dropUnanswered, type VisitTemplate } from './prompts';
import { ChiefComplaintStep } from './steps/ChiefComplaintStep';
import { DiagnosisStepEnhanced } from './steps/DiagnosisStepEnhanced';
import { PhysicalExamStep } from './steps/PhysicalExamStep';
import { SummaryStep } from './steps/SummaryStep';
import { TreatmentPlanStep } from './steps/TreatmentPlanStep';
import { commitTyped, NOTHING_TYPED, type TypedOrders } from './typedOrders';
import { useFinishVisit } from './useFinishVisit';
import { VisitRecord } from './SoapNote';
import { stepProgress, unreadableFields, useVisitDraft } from './useVisitDraft';
import { VisitDone } from './VisitDone';
import { missingToClose, STEP } from './visitRules';
import { describeVitals } from './vitalsSummary';

const STEP_TITLES = [
  'Chief complaint',
  'Physical exam',
  'Diagnosis',
  'Treatment plan',
  'Summary and hand-off',
];

const SHORTCUTS = [
  { action: 'Save now', keys: 'Ctrl + S' },
  { action: 'Next step', keys: 'Ctrl + Enter' },
  { action: 'Show shortcuts', keys: 'Ctrl + /' },
];

interface VisitWorkflowProps {
  consultation: Consultation;
  onReload: () => void;
}

/** One visit note: five steps, saved while the doctor writes, sent when the visit is completed. */
export function VisitWorkflow({ consultation, onReload }: VisitWorkflowProps) {
  const canWrite = usePermissions().can('consultations:write');
  const isFinalized = consultation.status === 'completed';
  const isReadOnly = isFinalized || !canWrite;

  const visit = useVisitDraft(consultation, !isReadOnly);
  const { draft, update, save } = visit;
  const [step, setStep] = useState(() =>
    Math.min(Math.max(consultation.current_step, 1), STEP_TITLES.length)
  );
  const [furthest, setFurthest] = useState(step);
  const [typed, setTyped] = useState<TypedOrders>(NOTHING_TYPED);
  const [showMissing, setShowMissing] = useState(false);
  const [suggestedTests, setSuggestedTests] = useState<string[]>([]);
  const [isTemplateOpen, setIsTemplateOpen] = useState(false);
  const [isAddendumOpen, setIsAddendumOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  // ── Order safety (S0-07) ──────────────────────────────────────────────────
  // One fail-closed evaluation of the medicines that are not sent yet drives what the prescriber
  // sees in the Treatment Plan step AND the step-4 / completion gates. The weight for paediatric
  // doses counts only when its unit is stated (CLIN-09).
  const unsent = useMemo(
    () => draft.prescriptions.filter((item) => !isSentPrescription(item)),
    [draft.prescriptions]
  );
  const orderItems = useMemo(() => toOrderItems(unsent, 'rx'), [unsent]);
  const safetyContext = usePatientClinicalContext({
    patientId: consultation.patient_id,
    enabled: !isReadOnly,
    weightKg: verifiedWeightKg(draft.vitals),
    additionalMedications: draft.prescriptions
      .filter(isSentPrescription)
      .map((item) => ({ name: item.medication_name, dosage: item.dosage })),
  });
  const orderSafety = useOrderSafety({
    patient: safetyContext.context,
    items: orderItems,
    actingRole: 'doctor',
    enabled: !isReadOnly,
    isContextLoading: safetyContext.isLoading,
    contextError: safetyContext.loadError,
  });
  const safetyBlockMessage = () => {
    if (orderSafety.errorMessage) return `Cannot continue: ${orderSafety.errorMessage}`;
    if (orderSafety.hardStops.length > 0) {
      return `Cannot continue: ${orderSafety.hardStops[0].title}. Change or remove that medicine.`;
    }
    return `Cannot continue: write your reason for ${orderSafety.unhandledOverrides.length} safety finding(s) under Medicines.`;
  };

  const finishing = useFinishVisit({ consultation, visit, orderSafety });
  const { outcome, isFinishing } = finishing;

  const evaluation = useMemo(() => {
    const input = fromVitalsRecord(draft.vitals);
    return hasNews2Parameters(input) ? evaluateVitalSigns(input) : null;
  }, [draft.vitals]);
  const vitals = describeVitals(draft.vitals, evaluation);

  const openStep = (next: number) => {
    setStep(next);
    setIsWaiting(false);
  };

  // "Next" adds what was typed, waits for the medicine check of exactly those medicines, and only
  // then goes on. The check never runs against an older list.
  const [isWaiting, setIsWaiting] = useState(false);
  const goOn = () => {
    if (isReadOnly || isFinishing || isWaiting) return;
    const left = commitTyped(typed, update);
    setTyped(left);
    if (isTyped(left.medicine)) {
      setShowMissing(true);
      setStep(STEP.treatment);
      const [first] = Object.values(missingFrom(left.medicine));
      toast.error(
        `${left.medicine.medication_name.trim() || 'The medicine you typed'} is not finished. ${first} Or clear it.`
      );
      return;
    }
    setIsWaiting(true);
  };
  const goOnChecked = () => {
    if (step >= STEP.treatment && orderItems.length > 0 && !orderSafety.canProceed) {
      toast.error(safetyBlockMessage());
      setStep(STEP.treatment);
      return;
    }
    const history = dropUnanswered(draft.history_of_present_illness);
    if (history !== draft.history_of_present_illness) update('history_of_present_illness', history);
    const findings = Object.entries(draft.physical_examination);
    if (findings.some(([, text]) => dropUnanswered(text) !== text)) {
      update(
        'physical_examination',
        Object.fromEntries(findings.map(([system, text]) => [system, dropUnanswered(text)]))
      );
    }
    if (step === STEP.summary) {
      if (missingToClose(draft).length === 0) void finishing.finish();
      return;
    }
    const next = step + 1;
    setStep(next);
    setFurthest((now) => Math.max(now, next));
    // The step is on screen already. When the save fails, the status line says so and tries again.
    void save(stepProgress(consultation, next)).catch(() => {});
  };
  const whenChecked = useRef(goOnChecked);
  useEffect(() => {
    whenChecked.current = goOnChecked;
  });
  useEffect(() => {
    if (!isWaiting || orderSafety.isChecking) return;
    setIsWaiting(false);
    whenChecked.current();
  }, [isWaiting, orderSafety.isChecking]);

  const saveNow = () => {
    if (!isReadOnly) void save().catch(() => {});
  };
  const shortcuts = useRef({ goOn, saveNow });
  useEffect(() => {
    shortcuts.current = { goOn, saveNow };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.shiftKey) return;
      if (event.key === 's') shortcuts.current.saveNow();
      else if (event.key === 'Enter') shortcuts.current.goOn();
      else if (event.key === '/') setIsHelpOpen(true);
      else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const applyTemplate = (template: VisitTemplate) => {
    update('history_of_present_illness', (now) => addPrompts(now, template.history));
    update('physical_examination', (now) => ({
      ...now,
      ...Object.fromEntries(
        Object.entries(template.examination).map(([system, prompts]) => [
          system,
          addPrompts(now[system], prompts),
        ])
      ),
    }));
    setSuggestedTests(template.tests);
    toast.success(`${template.specialty}: prompts added to the history and the examination`);
  };

  /** What is on screen now, without anything that names the patient. */
  const getVisitForAI = (): AIVisitDetails => {
    const { patient } = consultation;
    return {
      age: patient?.date_of_birth
        ? differenceInYears(new Date(), new Date(patient.date_of_birth))
        : null,
      sex: patient?.gender ?? null,
      chief_complaint: draft.chief_complaint,
      history: draft.history_of_present_illness,
      symptoms: draft.symptoms,
      examination: Object.entries(draft.physical_examination)
        .filter(([, finding]) => Boolean(finding))
        .map(([system, finding]) => `${system}: ${finding}`)
        .join('. '),
      vitals: vitals.map(({ label, value }) => `${label} ${value}`),
      conditions: patient?.chronic_conditions || [],
      medicines: (safetyContext.context?.activeMedications || []).map((m) => m.drugName),
      allergies: patient?.allergies || [],
    };
  };
  const addSuggestedDiagnosis = (diagnosis: AISuggestions['diagnoses'][number]) => {
    update('diagnoses', (now) => [
      ...now,
      {
        id: crypto.randomUUID(),
        icd_code: diagnosis.icd10,
        description: diagnosis.icd10_description,
        type: 'differential',
        added_at: new Date().toISOString(),
        notes: 'Added from an AI suggestion',
      },
    ]);
    toast.success(`${diagnosis.icd10_description} added as a differential`);
  };

  // A new step starts at its top, with focus on it, so nobody lands halfway down a form.
  const stepRef = useRef<HTMLElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    stepRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  if (outcome?.done) return <VisitDone consultation={consultation} outcome={outcome} />;

  const unreadable = unreadableFields(consultation);
  const missing = step === STEP.summary ? missingToClose(draft) : [];
  const saveState = {
    saving: 'Saving…',
    saved: visit.savedAt ? `Saved ${format(visit.savedAt, 'HH:mm')}` : null,
    unsaved: 'Not saved yet',
    failed: 'Not saved. Trying again.',
  }[visit.status];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Consultation"
        meta={isFinalized && <Badge variant="success">Finalized record</Badge>}
        actions={
          isReadOnly ? (
            isFinalized &&
            canWrite && (
              <Button
                onClick={() => setIsAddendumOpen(true)}
                // The addendum is written after the stored text, so that text must be readable.
                disabled={unreadable.includes('clinical_notes')}
              >
                Add signed addendum
              </Button>
            )
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setIsTemplateOpen(true)}>
                  Add prompts from a template
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setIsHelpOpen(true)}>
                  Keyboard shortcuts
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      />

      <PatientContextBar
        patient={consultation.patient}
        vitals={draft.vitals}
        evaluation={evaluation}
      />

      {evaluation && (evaluation.news2.totalScore >= 5 || evaluation.news2.hasRedFlag) && (
        <Alert
          variant="destructive"
          role={evaluation.news2.riskLevel === 'high' ? 'alert' : 'status'}
        >
          <TriangleAlert aria-hidden="true" />
          <AlertTitle className="flex flex-wrap items-center gap-2 text-base text-destructive">
            CLINICAL DETERIORATION ALERT: NEWS2 score {evaluation.news2.totalScore}
            <Badge variant="emergency">Act now</Badge>
          </AlertTitle>
          <AlertDescription>{evaluation.news2.clinicalResponse}</AlertDescription>
        </Alert>
      )}

      {unreadable.length > 0 && (
        <Alert variant="warning" role="status">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>Part of this note could not be read</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>
              {unreadable.map(fieldName).join(', ')}. Load it again before you write there: new text
              would replace what is stored.
            </p>
            <Button size="sm" variant="outline" onClick={onReload}>
              Load again
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {!canWrite && (
        <Alert variant="warning" role="status">
          <AlertDescription>
            You can read this note. Only users with consultation write access can change it.
          </AlertDescription>
        </Alert>
      )}

      {outcome && !outcome.done && (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>The visit is not completed. The note is still open.</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>Not saved:</p>
            <ul className="list-disc space-y-1 pl-5">
              {outcome.notSaved.map(({ what, why }) => (
                <li key={what}>
                  <span className="font-medium">{what}</span>: {why}
                </li>
              ))}
            </ul>
            {outcome.saved.length > 0 && (
              <p>Already sent, and not sent again: {outcome.saved.join('; ')}.</p>
            )}
            <p>Press Complete consultation to try again.</p>
          </AlertDescription>
        </Alert>
      )}

      {!isReadOnly && (
        <Stepper
          label="Consultation steps"
          steps={STEP_TITLES.map((label, index) => ({ id: index + 1, label }))}
          current={step - 1}
          onStepSelect={(index) => openStep(index + 1)}
        />
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        {isReadOnly ? (
          <VisitRecord draft={draft} vitals={vitals} />
        ) : (
          <div className="min-w-0">
            <section
              ref={stepRef}
              tabIndex={-1}
              aria-label={STEP_TITLES[step - 1]}
              className="surface p-4 focus:outline-none sm:p-6 [&_:is(input,textarea,button,a)]:scroll-mt-28"
            >
              <fieldset disabled={isFinishing} className="contents">
                {step === STEP.history && (
                  <ChiefComplaintStep
                    data={draft}
                    onUpdate={update}
                    patient={consultation.patient}
                  />
                )}
                {step === STEP.examination && (
                  <PhysicalExamStep
                    data={draft}
                    onUpdate={update}
                    newSymptom={typed.symptom}
                    onNewSymptom={(symptom) => setTyped((now) => ({ ...now, symptom }))}
                  />
                )}
                {step === STEP.diagnosis && (
                  <DiagnosisStepEnhanced data={draft} onUpdate={update} />
                )}
                {step === STEP.treatment && (
                  <TreatmentPlanStep
                    data={draft}
                    onUpdate={update}
                    typed={typed}
                    onType={(patch) => setTyped((now) => ({ ...now, ...patch }))}
                    showMissing={showMissing}
                    onShowMissing={setShowMissing}
                    orderSafety={orderSafety}
                    patientContext={safetyContext.context}
                    suggestedTests={suggestedTests}
                    onSendTest={(order) => void finishing.sendTest(order)}
                    isSending={isFinishing}
                  />
                )}
                {step === STEP.summary && (
                  <SummaryStep
                    data={draft}
                    onUpdate={update}
                    vitals={vitals}
                    onOpenStep={openStep}
                  />
                )}
              </fieldset>
              {missing.length > 0 && (
                <Alert variant="warning" role="status" className="mt-6">
                  <TriangleAlert aria-hidden="true" />
                  <AlertTitle>Before you can complete the visit</AlertTitle>
                  <AlertDescription className="flex flex-wrap gap-2 pt-1">
                    {missing.map(({ what, step: at }) => (
                      <Button key={what} size="sm" variant="outline" onClick={() => openStep(at)}>
                        Add: {what.toLowerCase()}
                      </Button>
                    ))}
                  </AlertDescription>
                </Alert>
              )}
            </section>

            {/* Back and forward stay in one place. They return to the flow on a short window. */}
            <div
              data-footbar=""
              className="flex flex-wrap items-center gap-2 bg-background py-3 [@media(min-height:44rem)]:sticky [@media(min-height:44rem)]:bottom-[calc(var(--dock-height)+var(--tabbar-height))] [@media(min-height:44rem)]:z-20"
            >
              <Button
                variant="outline"
                onClick={() => openStep(step - 1)}
                disabled={step === 1 || isFinishing}
              >
                Previous
              </Button>
              {step < furthest && (
                <Button variant="ghost" onClick={() => openStep(furthest)}>
                  Go to {STEP_TITLES[furthest - 1]}
                </Button>
              )}
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                <span
                  role="status"
                  className={
                    visit.status === 'failed'
                      ? 'px-1 text-sm font-medium text-destructive'
                      : 'px-1 text-sm text-muted-foreground'
                  }
                >
                  {saveState}
                </span>
                <Button
                  onClick={goOn}
                  loading={isFinishing || isWaiting}
                  disabled={missing.length > 0}
                >
                  {step === STEP.summary ? 'Complete consultation' : 'Next'}
                </Button>
              </div>
            </div>
          </div>
        )}

        <aside aria-label="Patient details" className="min-w-0 space-y-6">
          <PatientSidebar patient={consultation.patient} vitals={draft.vitals} />
          {!isReadOnly && (
            <AISuggestionsPanel
              consultationId={consultation.id}
              getVisit={getVisitForAI}
              addedCodes={draft.diagnoses.map((diagnosis) => diagnosis.icd_code)}
              onAddDiagnosis={addSuggestedDiagnosis}
            />
          )}
        </aside>
      </div>

      <AddendumDialog
        consultation={consultation}
        open={isAddendumOpen}
        onOpenChange={setIsAddendumOpen}
      />
      <Dialog open={isHelpOpen} onOpenChange={setIsHelpOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>
              The note is saved while you write. These are for moving faster.
            </DialogDescription>
          </DialogHeader>
          <dl className="divide-y">
            {SHORTCUTS.map(({ action, keys }) => (
              <div key={keys} className="flex items-center justify-between gap-4 py-2">
                <dt className="text-sm">{action}</dt>
                <dd>
                  <kbd className="rounded-md border bg-muted px-2 py-1 font-mono text-xs">
                    {keys}
                  </kbd>
                </dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
      <ConsultationTemplateSelector
        open={isTemplateOpen}
        onOpenChange={setIsTemplateOpen}
        onApply={applyTemplate}
      />
    </div>
  );
}

const fieldName = (field: string) => {
  const words = field.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};
