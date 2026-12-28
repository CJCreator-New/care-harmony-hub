import { useState, useEffect } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { CircleCheck, OctagonAlert } from 'lucide-react';
import {
  usePatientChecklist,
  useCreateChecklist,
  useUpdateChecklist,
  PatientPrepChecklist,
} from '@/hooks/useNurseWorkflow';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { useActiveQueue, useUpdateQueueEntry } from '@/hooks/useQueue';
import { toast } from 'sonner';
import { sanitizeLogMessage, sanitizeForLog } from '@/utils/sanitize';
import { AllergiesVerificationModal } from './AllergiesVerificationModal';
import { ChiefComplaintModal } from './ChiefComplaintModal';
import { MedicationsReviewModal } from './MedicationsReviewModal';
import { RecordVitalsModal } from './RecordVitalsModal';
import { TriageAssessmentModal } from './TriageAssessmentModal';
import { MedicationReconciliationCard } from './MedicationReconciliationCard';

interface PatientPrepChecklistCardProps {
  patientId: string;
  patientName: string;
  queueEntryId?: string;
  appointmentId?: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent' | 'emergency';
  esiLevel?: 1 | 2 | 3 | 4 | 5;
  onComplete?: () => void;
}

export function PatientPrepChecklistCard({
  patientId,
  patientName,
  queueEntryId,
  appointmentId,
  priority = 'normal',
  esiLevel,
  onComplete,
}: PatientPrepChecklistCardProps) {
  const {
    data: existingChecklist,
    isLoading,
    error: checklistError,
    refetch: refetchChecklist,
  } = usePatientChecklist(patientId);
  const createChecklist = useCreateChecklist();
  const updateChecklist = useUpdateChecklist();
  const updateQueueEntry = useUpdateQueueEntry();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const { data: queue = [] } = useActiveQueue();

  const [checklist, setChecklist] = useState<Partial<PatientPrepChecklist>>({
    vitals_completed: false,
    allergies_verified: false,
    medications_reviewed: false,
    chief_complaint_recorded: false,
    consent_obtained: false,
    ready_for_doctor: false,
    notes: '',
  });

  const [showVitalsModal, setShowVitalsModal] = useState(false);
  const [showAllergiesModal, setShowAllergiesModal] = useState(false);
  const [showMedicationsModal, setShowMedicationsModal] = useState(false);
  const [showTriageModal, setShowTriageModal] = useState(false);
  const [showMedReconciliation, setShowMedReconciliation] = useState(false);
  const [showComplaintModal, setShowComplaintModal] = useState(false);

  useEffect(() => {
    if (existingChecklist) {
      // Convert null values to undefined for type compatibility
      setChecklist({
        ...existingChecklist,
        vitals_completed: existingChecklist.vitals_completed ?? undefined,
        allergies_verified: existingChecklist.allergies_verified ?? undefined,
        medications_reviewed: existingChecklist.medications_reviewed ?? undefined,
        chief_complaint_recorded: existingChecklist.chief_complaint_recorded ?? undefined,
        consent_obtained: existingChecklist.consent_obtained ?? undefined,
        ready_for_doctor: existingChecklist.ready_for_doctor ?? undefined,
      });
    }
  }, [existingChecklist]);

  const handleCreateChecklist = async () => {
    try {
      const result = await createChecklist.mutateAsync({
        patientId,
        queueEntryId,
        appointmentId,
      });
      // Convert null values to undefined for type compatibility
      setChecklist({
        ...result,
        vitals_completed: result.vitals_completed ?? undefined,
        allergies_verified: result.allergies_verified ?? undefined,
        medications_reviewed: result.medications_reviewed ?? undefined,
        chief_complaint_recorded: result.chief_complaint_recorded ?? undefined,
        consent_obtained: result.consent_obtained ?? undefined,
        ready_for_doctor: result.ready_for_doctor ?? undefined,
      });
      toast.success(`Pre-consultation checklist started for ${patientName}`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      toast.error(`Failed to start checklist: ${errorMessage}`);
      console.error(
        'Error creating checklist:',
        sanitizeLogMessage(error instanceof Error ? error.message : 'Unknown error')
      );
    }
  };

  const handleVitalsComplete = () => {
    handleCheckItem('vitals_completed', true);
    setShowVitalsModal(false);
  };

  const handleAllergiesComplete = async (_data: any) => {
    try {
      await updateChecklist.mutateAsync({
        id: existingChecklist!.id,
        allergies_verified: true,
      });
      setChecklist((prev) => ({ ...prev, allergies_verified: true }));
      setShowAllergiesModal(false);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Update failed';
      toast.error(`Failed to update allergies: ${errorMessage}`);
    }
  };

  const handleMedicationsComplete = async (_data: any) => {
    try {
      await updateChecklist.mutateAsync({
        id: existingChecklist!.id,
        medications_reviewed: true,
      });
      setChecklist((prev) => ({ ...prev, medications_reviewed: true }));
      setShowMedicationsModal(false);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Update failed';
      toast.error(`Failed to update medications: ${errorMessage}`);
    }
  };

  const handleCheckItem = async (field: keyof PatientPrepChecklist, value: boolean) => {
    if (!existingChecklist?.id) return;

    const updatedChecklist = { ...checklist, [field]: value };
    setChecklist(updatedChecklist);

    try {
      await updateChecklist.mutateAsync({
        id: existingChecklist.id,
        [field]: value,
        vitals_completed: updatedChecklist.vitals_completed,
        allergies_verified: updatedChecklist.allergies_verified,
        medications_reviewed: updatedChecklist.medications_reviewed,
        chief_complaint_recorded: updatedChecklist.chief_complaint_recorded,
      });
    } catch (error) {
      setChecklist(checklist);
      const errorMessage = error instanceof Error ? error.message : 'Update failed';
      toast.error(`Failed to update checklist: ${errorMessage}`);
      console.error(
        'Error updating checklist:',
        sanitizeLogMessage(error instanceof Error ? error.message : 'Unknown error')
      );
    }
  };

  const handleMarkReady = async () => {
    if (!existingChecklist?.id) return;

    try {
      await updateChecklist.mutateAsync({
        id: existingChecklist.id,
        ready_for_doctor: true,
        completed_at: new Date().toISOString(),
      });

      const queueEntry = queue.find((q) => q.patient_id === patientId);

      if (queueEntry) {
        await updateQueueEntry.mutateAsync({
          id: queueEntry.id,
          notes: `${queueEntry.notes || ''} [Ready for doctor - prep completed]`.trim(),
        });
      }

      await triggerWorkflow({
        type: WORKFLOW_EVENT_TYPES.PATIENT_READY_FOR_DOCTOR,
        patientId,
        priority: priority === 'emergency' ? 'urgent' : priority,
        data: {
          patientName,
          queueNumber: queueEntry?.queue_number,
          queueEntryId: queueEntry?.id,
          checklistId: existingChecklist.id,
        },
      });

      toast.success(`${patientName} is ready for the doctor`);
      onComplete?.();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      toast.error(`Failed to mark patient as ready: ${errorMessage}`);
      console.error(
        'Error marking patient ready:',
        sanitizeLogMessage(error instanceof Error ? error.message : 'Unknown error')
      );
    }
  };

  const isAllComplete =
    checklist.vitals_completed &&
    checklist.allergies_verified &&
    checklist.medications_reviewed &&
    checklist.chief_complaint_recorded;

  if (isLoading) {
    return <Skeleton className="h-64 rounded-xl" role="status" aria-label="Loading checklist" />;
  }

  if (!existingChecklist) {
    return (
      <Card>
        <CardHeader>
          <CardTitle as="h3">{patientName}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {checklistError && (
            <DataError
              resource="this patient's checklist"
              onRetry={() => void refetchChecklist()}
            />
          )}
          <Button onClick={handleCreateChecklist} loading={createChecklist.isPending}>
            Start pre-consultation checklist
          </Button>
        </CardContent>
      </Card>
    );
  }

  const isUrgent = priority === 'emergency' || priority === 'urgent';
  // Ticking a step opens its form. The step is marked done when that form is saved.
  const steps: {
    id: string;
    label: string;
    checked: boolean;
    onTick: () => void;
    onUntick?: () => void;
    note?: string;
  }[] = [
    {
      id: 'vitals',
      label: 'Vitals recorded',
      checked: !!checklist.vitals_completed,
      onTick: () => setShowVitalsModal(true),
      onUntick: () => handleCheckItem('vitals_completed', false),
    },
    {
      id: 'allergies',
      label: 'Allergies verified',
      checked: !!checklist.allergies_verified,
      onTick: () => setShowAllergiesModal(true),
      onUntick: () => handleCheckItem('allergies_verified', false),
    },
    ...(isUrgent || priority === 'high'
      ? [
          {
            id: 'triage',
            label: 'Triage assessment complete',
            checked: !!esiLevel,
            onTick: () => setShowTriageModal(true),
            note: 'Required',
          },
        ]
      : []),
    {
      id: 'med_reconciliation',
      label: 'Medication reconciliation',
      checked: !!checklist.medications_reviewed,
      onTick: () => setShowMedReconciliation(true),
      onUntick: () => handleCheckItem('medications_reviewed', false),
      note: priority !== 'low' ? 'Priority' : undefined,
    },
    {
      id: 'complaint',
      label: 'Chief complaint recorded',
      checked: !!checklist.chief_complaint_recorded,
      onTick: () => setShowComplaintModal(true),
      onUntick: () => handleCheckItem('chief_complaint_recorded', false),
      note: isUrgent ? 'Critical' : undefined,
    },
    {
      id: 'consent',
      label: 'Consent obtained (optional)',
      checked: !!checklist.consent_obtained,
      onTick: () => handleCheckItem('consent_obtained', true),
      onUntick: () => handleCheckItem('consent_obtained', false),
    },
  ];

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <CardTitle as="h3" className="min-w-0 break-words">
              {patientName}
            </CardTitle>
            {isUrgent && (
              <Badge variant={priority === 'emergency' ? 'emergency' : 'urgent'}>
                {priority === 'emergency' ? 'Emergency' : 'Urgent'}
              </Badge>
            )}
            {priority === 'high' && <Badge variant="outline">High priority</Badge>}
            {esiLevel && <Badge variant="outline">ESI {esiLevel}</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">
            Pre-consultation checklist,{' '}
            {checklist.ready_for_doctor ? 'ready' : isAllComplete ? 'review needed' : 'in progress'}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {isUrgent && (
            <Alert variant="destructive">
              <OctagonAlert />
              <AlertTitle>
                {priority === 'emergency' ? 'EMERGENCY PRIORITY' : 'URGENT PRIORITY'}
              </AlertTitle>
              <AlertDescription>
                Complete preparation immediately. Patient requires expedited care.
              </AlertDescription>
            </Alert>
          )}

          <ul className="divide-y border-y">
            {steps.map((step) => (
              <li key={step.id}>
                <label
                  htmlFor={step.id}
                  className="flex min-h-12 cursor-pointer items-center gap-3 py-2.5 text-sm"
                >
                  <Checkbox
                    id={step.id}
                    checked={step.checked}
                    onCheckedChange={(checked) => (checked ? step.onTick() : step.onUntick?.())}
                    disabled={checklist.ready_for_doctor}
                  />
                  <span className="min-w-0 flex-1">{step.label}</span>
                  {step.note && (
                    <span
                      className={
                        step.note === 'Priority' || step.checked
                          ? 'text-muted-foreground'
                          : 'font-medium text-destructive'
                      }
                    >
                      {step.note}
                    </span>
                  )}
                </label>
              </li>
            ))}
          </ul>

          {!checklist.ready_for_doctor && isAllComplete && (
            <Button onClick={handleMarkReady} loading={updateChecklist.isPending}>
              Mark ready for doctor
            </Button>
          )}

          {checklist.ready_for_doctor && (
            <p className="flex items-center gap-2 text-sm font-medium">
              <CircleCheck className="size-4 text-success" aria-hidden="true" />
              Patient is ready for consultation
            </p>
          )}
        </CardContent>
      </Card>

      <TriageAssessmentModal
        isOpen={showTriageModal}
        onClose={() => setShowTriageModal(false)}
        patientId={patientId}
        appointmentId={appointmentId}
        onSave={(assessment) => {
          // Handle triage assessment save
          console.log('Triage assessment saved:', sanitizeForLog(assessment));
        }}
      />

      <Dialog open={showMedReconciliation} onOpenChange={setShowMedReconciliation}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Medication reconciliation</DialogTitle>
            <DialogDescription>
              Compare what {patientName} takes at home with what is prescribed.
            </DialogDescription>
          </DialogHeader>
          <MedicationReconciliationCard
            patientId={patientId}
            appointmentId={appointmentId}
            onSave={(reconciliation) => {
              console.log('Medication reconciliation saved:', sanitizeForLog(reconciliation));
              setShowMedReconciliation(false);
              handleCheckItem('medications_reviewed', true);
            }}
          />
        </DialogContent>
      </Dialog>

      <RecordVitalsModal
        open={showVitalsModal}
        onOpenChange={setShowVitalsModal}
        patient={{
          id: patientId,
          first_name: patientName.split(' ')[0] || '',
          last_name: patientName.split(' ').slice(1).join(' ') || '',
          mrn: '',
        }}
        onComplete={handleVitalsComplete}
      />

      <AllergiesVerificationModal
        open={showAllergiesModal}
        onOpenChange={setShowAllergiesModal}
        patientName={patientName}
        onComplete={handleAllergiesComplete}
        isLoading={updateChecklist.isPending}
      />

      <MedicationsReviewModal
        open={showMedicationsModal}
        onOpenChange={setShowMedicationsModal}
        patientName={patientName}
        onComplete={handleMedicationsComplete}
        isLoading={updateChecklist.isPending}
      />

      <ChiefComplaintModal
        open={showComplaintModal}
        onOpenChange={setShowComplaintModal}
        patientName={patientName}
        onComplete={(data) => {
          handleCheckItem('chief_complaint_recorded', true);
          setShowComplaintModal(false);
        }}
        isLoading={updateChecklist.isPending}
      />
    </>
  );
}
