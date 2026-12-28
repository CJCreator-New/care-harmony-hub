import { supabase } from '@/integrations/supabase/client';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { DataError } from '@/components/common/DataStatus';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton, SkeletonForm } from '@/components/ui/skeleton';
import { Stepper } from '@/components/ui/stepper';
import { Textarea } from '@/components/ui/textarea';
import { Check, FileQuestion, MoreHorizontal, TriangleAlert } from 'lucide-react';
import { differenceInYears, format } from 'date-fns';
import { useAuth } from '@/contexts/AuthContext';
import {
  evaluateVitalSigns,
  fromVitalsRecord,
  hasNews2Parameters,
  verifiedWeightKg,
  type VitalSignsEvaluationResult,
} from '@/modules/vital-signs';
import {
  buildPrescriptionSafetyColumns,
  overrideSummary,
  toOrderItems,
  useOrderSafety,
  usePatientClinicalContext,
  type SafetyClearanceReceipt,
} from '@/modules/order-safety';
import {
  useConsultation,
  useUpdateConsultation,
  useAdvanceConsultationStep,
  CONSULTATION_STEPS,
} from '@/hooks/useConsultations';
import { useCreatePrescription } from '@/lib/hooks/pharmacy';
import { useCreateLabOrder } from '@/hooks/useLabOrders';
import { useCreateInvoice } from '@/hooks/useBilling';
import { useActivityLog } from '@/hooks/useActivityLog';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { mapToCanonicalLabPriority, mapToWorkflowPriority } from '@/utils/labPriority';
import { ChiefComplaintStep } from '@/components/consultations/steps/ChiefComplaintStep';
import { shouldHydrateConsultationForm } from '@/components/consultations/consultationFormState';
import { PhysicalExamStep } from '@/components/consultations/steps/PhysicalExamStep';
import { DiagnosisStepEnhanced } from '@/components/consultations/steps/DiagnosisStepEnhanced';
import { TreatmentPlanStep } from '@/components/consultations/steps/TreatmentPlanStep';
import { SummaryStep } from '@/components/consultations/steps/SummaryStep';
import { PatientContextBar } from '@/components/consultations/PatientContextBar';
import { PatientSidebar } from '@/components/consultations/PatientSidebar';
import { describeVitals } from '@/components/consultations/vitalsSummary';
import type { AISuggestions, AIVisitDetails } from '@/hooks/useAIAssistance';
import type { StructuredDiagnosis } from '@/types/icd10';
import { AISuggestionsPanel } from '@/components/consultations/AISuggestionsPanel';
import {
  ConsultationTemplateSelector,
  ConsultationTemplate,
} from '@/components/consultations/ConsultationTemplateSelector';
import { EnhancedTaskManagement } from '@/components/workflow/EnhancedTaskManagement';
import { usePermissions } from '@/hooks/usePermissions';
import { toast } from 'sonner';

const STEP_TITLES = [
  'Chief Complaint',
  'Physical Exam',
  'Diagnosis',
  'Treatment Plan',
  'Summary & Handoff',
];

const SHORTCUTS = [
  { action: 'Save progress', keys: 'Ctrl + S' },
  { action: 'Next step', keys: 'Ctrl + Enter' },
  { action: 'Show shortcuts', keys: 'Ctrl + /' },
  { action: 'New consultation', keys: 'Ctrl + Shift + N' },
];

const getErrorMessage = (error: unknown) => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') return message;
  }
  return 'Unknown error';
};

const buildGeneratedConsultationSummaryDescription = (summary: string) => {
  const maxLength = 1500;
  return summary.length > maxLength ? `${summary.slice(0, maxLength)}...` : summary;
};

const normalizeDiagnosisDescriptions = (value: any): string[] => {
  if (!Array.isArray(value)) return [];

  return value
    .map((entry) => {
      if (typeof entry === 'string') return entry;
      if (entry?.description) return entry.description;
      if (entry?.short_description) return entry.short_description;
      if (entry?.icd_code) return entry.icd_code;
      return null;
    })
    .filter((entry): entry is string => Boolean(entry));
};

const normalizePrescriptionDrafts = (value: any): any[] => {
  if (!Array.isArray(value)) return [];

  return value.map((item) => ({
    ...item,
    medication_name: item?.medication_name || item?.medication || '',
  }));
};

export default function ConsultationWorkflowPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: consultation, isLoading, error, refetch } = useConsultation(id);
  const { logActivity } = useActivityLog();
  const updateConsultation = useUpdateConsultation();
  const advanceStep = useAdvanceConsultationStep();
  const createPrescription = useCreatePrescription();
  const createLabOrder = useCreateLabOrder();
  const createInvoice = useCreateInvoice();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const permissions = usePermissions();
  const { profile } = useAuth();
  const [activeStep, setActiveStep] = useState(1);
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [isCompleting, setIsCompleting] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [showKeyboardHelp, setShowKeyboardHelp] = useState(false);
  const [templateSelectorOpen, setTemplateSelectorOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [addendumOpen, setAddendumOpen] = useState(false);
  const [addendumText, setAddendumText] = useState('');
  const [addendumReason, setAddendumReason] = useState('');
  const [isSavingAddendum, setIsSavingAddendum] = useState(false);
  const canEditConsultation = permissions.can('consultations:write');
  const isReadOnly = consultation?.status === 'completed' || !canEditConsultation;

  // ── Order safety (S0-07) ──────────────────────────────────────────────────
  // One fail-closed evaluation of the prescriptions drives what the prescriber
  // sees in the Treatment Plan step AND the step-4 / completion gates.
  // Weight for pediatric weight-based dose checks: only when the consultation
  // vitals state the unit (weight_unit kg/lb). A unit-less weight is never
  // guessed (CLIN-09); the engine then requires a documented override.
  const dosingWeightKg = useMemo(
    () => verifiedWeightKg(formData.vitals || consultation?.vitals),
    [formData.vitals, consultation?.vitals]
  );
  const safetyContext = usePatientClinicalContext({
    patientId: consultation?.patient_id,
    enabled: !!consultation?.patient_id && !isReadOnly,
    weightKg: dosingWeightKg,
  });
  const rxOrderItems = useMemo(
    () => toOrderItems(formData.prescriptions, 'rx'),
    [formData.prescriptions]
  );
  const orderSafety = useOrderSafety({
    patient: safetyContext.context,
    items: rxOrderItems,
    actingRole: 'doctor',
    enabled: !isReadOnly,
    isContextLoading: safetyContext.isLoading,
    contextError: safetyContext.loadError,
  });
  const safetyBlockMessage = (): string => {
    if (orderSafety.errorMessage) return `Cannot continue: ${orderSafety.errorMessage}`;
    if (orderSafety.hardStops.length > 0)
      return `Cannot continue: ${orderSafety.hardStops[0].title}. Change or remove that prescription.`;
    if (orderSafety.unhandledOverrides.length > 0)
      return `Cannot continue: document a clinical override for ${orderSafety.unhandledOverrides.length} medication safety finding(s) in the Prescriptions section.`;
    return 'Medication safety checks are still running. Try again in a moment.';
  };

  const vitalEval: VitalSignsEvaluationResult | null = useMemo(() => {
    const input = fromVitalsRecord(formData.vitals || consultation?.vitals);
    if (!hasNews2Parameters(input)) return null;
    return evaluateVitalSigns(input);
  }, [formData.vitals, consultation?.vitals]);

  const triggerWorkflowSafely = async (
    event: Parameters<typeof triggerWorkflow>[0],
    context: string
  ) => {
    try {
      await triggerWorkflow(event);
    } catch (error) {
      console.error(
        `Workflow side effect failed during ${context}:`,
        getErrorMessage(error),
        error
      );
    }
  };

  const handleApplyTemplate = (template: ConsultationTemplate) => {
    setFormData((prev) => ({
      ...prev,
      chief_complaint: template.chiefComplaint,
      history_of_present_illness: template.hpi,
      physical_examination: template.physicalExamination,
      clinical_notes: template.clinicalNotes,
    }));
    toast.success(`${template.specialty} template applied`);
  };

  const getDiagnosisSummary = () => {
    if (Array.isArray(formData.final_diagnosis) && formData.final_diagnosis.length > 0) {
      return formData.final_diagnosis.join(', ');
    }
    return 'Not documented';
  };

  // CLIN-06: hydrate the local form once per consultation. Autosave refetches the record, and
  // re-hydrating on every refetch reset the step, diagnoses and in-progress text.
  const hydratedConsultationIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      !consultation ||
      !shouldHydrateConsultationForm(hydratedConsultationIdRef.current, consultation.id)
    )
      return;
    hydratedConsultationIdRef.current = consultation.id;
    setActiveStep(consultation.current_step);
    setFormData({
      chief_complaint: consultation.chief_complaint || '',
      history_of_present_illness: consultation.history_of_present_illness || '',
      vitals: consultation.vitals || {},
      physical_examination: consultation.physical_examination || {},
      symptoms: consultation.symptoms || [],
      diagnoses: (consultation as any).diagnoses || [],
      provisional_diagnosis: consultation.provisional_diagnosis || [],
      final_diagnosis: consultation.final_diagnosis?.length
        ? consultation.final_diagnosis
        : normalizeDiagnosisDescriptions((consultation as any).diagnoses),
      treatment_plan: consultation.treatment_plan || '',
      prescriptions: normalizePrescriptionDrafts(consultation.prescriptions || []),
      lab_orders: consultation.lab_orders || [],
      referrals: consultation.referrals || [],
      clinical_notes: consultation.clinical_notes || '',
      follow_up_date: consultation.follow_up_date || '',
      follow_up_notes: consultation.follow_up_notes || '',
      handoff_notes: consultation.handoff_notes || '',
      pharmacy_notified: consultation.pharmacy_notified || false,
      lab_notified: consultation.lab_notified || false,
      billing_notified: consultation.billing_notified || false,
    });
  }, [consultation]);

  // Keyboard shortcuts for consultation workflow
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!canEditConsultation) return;
      // Ctrl+S to save draft
      if (event.ctrlKey && event.key === 's' && !event.shiftKey) {
        event.preventDefault();
        handleSaveStep();
      }
      // Ctrl+Enter to go to next step
      else if (event.ctrlKey && event.key === 'Enter') {
        event.preventDefault();
        handleNextStep();
      }
      // Ctrl+/ to show keyboard shortcuts help
      else if (event.ctrlKey && event.key === '/') {
        event.preventDefault();
        setShowKeyboardHelp(true);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [canEditConsultation, formData, id]);

  const handleUpdateField = (field: string, value: any) => {
    if (isReadOnly) return;
    setIsDirty(true);
    setSaveStatus('unsaved');
    setFormData((prev) => {
      if (field === 'diagnoses') {
        return {
          ...prev,
          diagnoses: value,
          final_diagnosis: normalizeDiagnosisDescriptions(value),
        };
      }

      if (field === 'final_diagnosis') {
        return {
          ...prev,
          final_diagnosis: normalizeDiagnosisDescriptions(value),
        };
      }

      if (field === 'prescriptions') {
        return {
          ...prev,
          prescriptions: normalizePrescriptionDrafts(value),
        };
      }

      return { ...prev, [field]: value };
    });
  };

  /** What is on screen now, without anything that names the patient. */
  const getVisitForAI = (): AIVisitDetails => {
    const patient = consultation?.patient;
    const vitals = formData.vitals || consultation?.vitals;
    return {
      age: patient?.date_of_birth
        ? differenceInYears(new Date(), new Date(patient.date_of_birth))
        : null,
      sex: patient?.gender ?? null,
      chief_complaint: formData.chief_complaint || '',
      history: formData.history_of_present_illness || '',
      symptoms: formData.symptoms || [],
      examination: Object.entries(formData.physical_examination || {})
        .filter(([, finding]) => Boolean(finding))
        .map(([system, finding]) => `${system}: ${finding}`)
        .join('. '),
      vitals: describeVitals(vitals, vitalEval).map(({ label, value }) => `${label} ${value}`),
      conditions: patient?.chronic_conditions || [],
      medicines: (safetyContext.context?.activeMedications || []).map((m) => m.drugName),
      allergies: patient?.allergies || [],
    };
  };

  const handleAddSuggestedDiagnosis = (diagnosis: AISuggestions['diagnoses'][number]) => {
    const current: StructuredDiagnosis[] = formData.diagnoses || [];
    handleUpdateField('diagnoses', [
      ...current,
      {
        id: crypto.randomUUID(),
        icd_code: diagnosis.icd10,
        description: diagnosis.icd10_description,
        type: 'differential',
        added_at: new Date().toISOString(),
        notes: 'Added from an AI suggestion',
      } satisfies StructuredDiagnosis,
    ]);
    toast.success(`${diagnosis.icd10_description} added as a differential`);
  };

  const handleSaveStep = async () => {
    if (!id) return;
    if (!canEditConsultation) {
      toast.error('You have read-only access to this consultation');
      return;
    }

    try {
      // Clean up date fields - convert empty strings to null
      const cleanedData = {
        ...formData,
        follow_up_date:
          (typeof formData.follow_up_date === 'string'
            ? formData.follow_up_date.trim()
            : formData.follow_up_date) || null,
      };

      await updateConsultation.mutateAsync({
        id,
        ...cleanedData,
      });

      // Log the activity
      await logActivity({
        actionType: 'consultation_update',
        entityType: 'consultation',
        entityId: id,
        details: { step: CONSULTATION_STEPS[activeStep - 1] },
      });

      setSaveStatus('saved');
      setLastSavedAt(new Date());
      setIsDirty(false);
      toast.success('Progress saved');
    } catch (error) {
      // Error is handled by the hook
    }
  };

  // 1.5-second debounced background autosave (A4)
  useEffect(() => {
    if (!isDirty || !id || isReadOnly || isCompleting) return;

    setSaveStatus('unsaved');
    const timer = setTimeout(async () => {
      try {
        setSaveStatus('saving');
        const cleanedData = {
          ...formData,
          follow_up_date:
            (typeof formData.follow_up_date === 'string'
              ? formData.follow_up_date.trim()
              : formData.follow_up_date) || null,
        };

        await updateConsultation.mutateAsync({
          id,
          ...cleanedData,
        });

        setSaveStatus('saved');
        setLastSavedAt(new Date());
        setIsDirty(false);
      } catch (err) {
        setSaveStatus('unsaved');
        console.error('Autosave failed:', err);
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [formData, isDirty, id, isReadOnly, isCompleting]);

  // Page exit guard
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty && !isCompleted) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty, isCompleted]);

  // Signed addendum handler for completed consultations (A5)
  const handleSaveAddendum = async () => {
    if (!addendumText.trim()) {
      toast.error('Please enter addendum content.');
      return;
    }
    if (!id || !consultation) return;

    setIsSavingAddendum(true);
    try {
      const doctorName = profile
        ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim()
        : consultation.doctor
          ? `${consultation.doctor.first_name || ''} ${consultation.doctor.last_name || ''}`.trim()
          : 'Attending Physician';
      const timestamp = new Date().toISOString();
      const formattedTimestamp = new Date().toLocaleString();
      const addendumBlock = `\n\n--- SIGNED CLINICAL ADDENDUM (${formattedTimestamp}) ---\nSigned by: Dr. ${doctorName}\nRationale: ${addendumReason || 'Post-finalization clinical update'}\nAddendum:\n${addendumText.trim()}\n--- END ADDENDUM ---`;

      const updatedNotes =
        (formData.clinical_notes || consultation.clinical_notes || '') + addendumBlock;

      await updateConsultation.mutateAsync({
        id,
        clinical_notes: updatedNotes,
      });

      await logActivity({
        actionType: 'consultation_addendum',
        entityType: 'consultation',
        entityId: id,
        details: {
          timestamp,
          doctor_name: doctorName,
          rationale: addendumReason,
        },
      });

      setFormData((prev) => ({ ...prev, clinical_notes: updatedNotes }));
      toast.success('Signed addendum appended to clinical record.');
      setAddendumOpen(false);
      setAddendumText('');
      setAddendumReason('');
    } catch (err) {
      toast.error(`Failed to save addendum: ${getErrorMessage(err)}`);
    } finally {
      setIsSavingAddendum(false);
    }
  };

  const handleNextStep = async () => {
    if (!id || !consultation) return;
    if (!canEditConsultation) {
      toast.error('You do not have permission to modify this consultation');
      return;
    }

    // Validation for DR-WF-02
    if (activeStep === 1 && (!formData.chief_complaint || formData.chief_complaint.trim() === '')) {
      toast.error('Chief Complaint is required.');
      return;
    }

    // Validate Physical Examination step (step 2)
    if (activeStep === 2) {
      const physExam = formData.physical_examination;
      const hasPhysicalData = physExam && Object.values(physExam).some((v) => v);
      if (!hasPhysicalData) {
        toast.error('At least one physical examination finding must be documented.');
        return;
      }
    }

    if (activeStep === 3) {
      const diagnoses = formData.diagnoses || [];
      if (
        diagnoses.length === 0 &&
        (!formData.final_diagnosis ||
          (Array.isArray(formData.final_diagnosis) && formData.final_diagnosis.length === 0) ||
          (typeof formData.final_diagnosis === 'string' && formData.final_diagnosis.trim() === ''))
      ) {
        toast.error('Diagnosis with ICD-10 code is required to proceed.');
        return;
      }
    }

    if (activeStep === 4) {
      if (
        !formData.treatment_plan ||
        typeof formData.treatment_plan !== 'string' ||
        formData.treatment_plan.trim() === ''
      ) {
        toast.error('Treatment Plan is required.');
        return;
      }

      // Fail-closed medication safety gate (order-safety module, S0-07)
      if (rxOrderItems.length > 0 && !orderSafety.canProceed) {
        toast.error(safetyBlockMessage());
        return;
      }
    }

    try {
      // Clean up date fields - convert empty strings to null
      const cleanedData = {
        ...formData,
        follow_up_date:
          (typeof formData.follow_up_date === 'string'
            ? formData.follow_up_date.trim()
            : formData.follow_up_date) || null,
      };

      await updateConsultation.mutateAsync({
        id,
        ...cleanedData,
      });

      if (activeStep < 5) {
        await advanceStep.mutateAsync({
          consultationId: id,
          currentStep: activeStep,
        });

        // Log the step advancement
        await logActivity({
          actionType: 'consultation_advance',
          entityType: 'consultation',
          entityId: id,
          details: {
            from_step: CONSULTATION_STEPS[activeStep - 1],
            to_step: CONSULTATION_STEPS[activeStep],
          },
        });

        setActiveStep((prev) => prev + 1);
      } else {
        // Complete consultation
        setIsCompleting(true);

        // Authoritative safety clearance (re-evaluates, validates overrides,
        // writes the audit entry) before anything is committed. Fail-closed.
        let safetyReceipt: SafetyClearanceReceipt | null = null;
        if (rxOrderItems.length > 0) {
          if (!orderSafety.canProceed) {
            toast.error(safetyBlockMessage());
            setIsCompleting(false);
            return;
          }
          try {
            safetyReceipt = await orderSafety.clearAndSign('DOCTOR_PRESCRIBE');
          } catch (err) {
            toast.error(`Prescription safety clearance failed: ${getErrorMessage(err)}`);
            setIsCompleting(false);
            return;
          }
        }

        // Extract structured diagnoses for clinical record and billing (A3)
        const structuredDx =
          Array.isArray(formData.diagnoses) && formData.diagnoses.length > 0
            ? formData.diagnoses
            : (formData.final_diagnosis || []).map((desc: string) => ({
                id: crypto.randomUUID(),
                icd_code: 'UNSPECIFIED',
                description: desc,
                type: 'primary',
              }));

        const primaryDx = structuredDx.find((d: any) => d.type === 'primary') || structuredDx[0];
        const diagnosisCodingSummary = structuredDx
          .map((d: any) => `[${d.icd_code}] ${d.description} (${d.type})`)
          .join('; ');

        // Log consultation completion
        await logActivity({
          actionType: 'consultation_complete',
          entityType: 'consultation',
          entityId: id,
          details: {
            patient_id: consultation?.patient_id,
            doctor_id: consultation?.doctor_id,
          },
        });

        // Generate clean summary without duplication
        const patientSummary = `CONSULTATION SUMMARY

Patient: ${consultation.patient?.first_name} ${consultation.patient?.last_name}
MRN: ${consultation.patient?.mrn}
Date: ${new Date().toLocaleDateString()}
Doctor: ${consultation.doctor?.first_name} ${consultation.doctor?.last_name}

CHIEF COMPLAINT:
${formData.chief_complaint || 'Not documented'}

DIAGNOSIS:
${diagnosisCodingSummary || getDiagnosisSummary()}

TREATMENT PLAN:
${formData.treatment_plan || 'Not documented'}

PRESCRIPTIONS:
${formData.prescriptions?.map((rx: any) => `- ${rx.medication_name} ${rx.dosage}, ${rx.frequency} for ${rx.duration}`).join('\n') || 'None'}

LAB ORDERS:
${formData.lab_orders?.map((order: any) => `- ${order.test} (${order.priority})`).join('\n') || 'None'}

FOLLOW-UP:
${formData.follow_up_date ? `Date: ${new Date(formData.follow_up_date).toLocaleDateString()}` : 'No follow-up scheduled'}
${formData.follow_up_notes || ''}

CLINICAL NOTES:
${formData.clinical_notes || 'None'}

SOAP NOTES:
SUBJECTIVE:
${formData.soap_subjective || 'Not documented'}

OBJECTIVE:
${formData.soap_objective || 'Not documented'}

ASSESSMENT:
${formData.soap_assessment || 'Not documented'}

PLAN:
${formData.soap_plan || 'Not documented'}`;

        // Store summary and structured diagnoses (A3)
        await updateConsultation.mutateAsync({
          id,
          status: 'completed',
          completed_at: new Date().toISOString(),
          started_at: consultation.started_at || new Date().toISOString(),
          diagnoses: structuredDx,
          final_diagnosis: structuredDx.map(
            (d: any) => `${d.icd_code ? `[${d.icd_code}] ` : ''}${d.description}`
          ),
          pharmacy_notified: formData.prescriptions?.length > 0 ? true : formData.pharmacy_notified,
          lab_notified: formData.lab_orders?.length > 0 ? true : formData.lab_notified,
        });

        // Update patient queue
        if (consultation?.patient_id) {
          await supabase
            .from('patient_queue')
            .update({ status: 'completed', service_end_time: new Date().toISOString() })
            .eq('patient_id', consultation.patient_id)
            .in('status', ['in_service', 'called', 'waiting']);

          // INT-001: Mark linked appointment as completed
          await supabase
            .from('appointments')
            .update({ status: 'completed' })
            .eq('patient_id', consultation.patient_id)
            .in('status', ['confirmed', 'checked_in', 'in_progress']);
        }

        // Best-effort generated document record. Older schemas require file metadata and do not support inline content.
        const { error: documentError } = await supabase.from('documents').insert({
          patient_id: consultation.patient_id,
          consultation_id: id,
          hospital_id: consultation.hospital_id,
          uploaded_by: consultation.doctor_id,
          document_type: 'other',
          title: `Consultation Summary - ${new Date().toLocaleDateString()}`,
          description: buildGeneratedConsultationSummaryDescription(patientSummary),
          file_name: `consultation-summary-${id}.txt`,
          file_path: `generated/consultation-summaries/${id}.txt`,
          file_size: patientSummary.length,
          mime_type: 'text/plain',
          is_confidential: true,
          tags: ['consultation', 'summary', 'generated'],
        });

        if (documentError) {
          console.error(
            'Failed to create generated consultation document:',
            getErrorMessage(documentError),
            documentError
          );
        }

        const patientName = `${consultation.patient?.first_name} ${consultation.patient?.last_name}`;

        // Create prescriptions in the database and automatically notify pharmacy
        if (formData.prescriptions?.length > 0) {
          try {
            const appliedOverrides = safetyReceipt?.overridesApplied ?? [];
            const rxHandoffNotes = [
              formData.handoff_notes,
              overrideSummary(orderSafety.findings, appliedOverrides) || undefined,
            ]
              .filter(Boolean)
              .join('\n');

            const prescriptionResult = await createPrescription.mutateAsync({
              patientId: consultation.patient_id,
              consultationId: id,
              items: formData.prescriptions.map((rx: any) => ({
                medication_name: rx.medication_name,
                dosage: rx.dosage,
                frequency: rx.frequency,
                duration: rx.duration,
                instructions: rx.instructions,
              })),
              notes: rxHandoffNotes,
              safety: buildPrescriptionSafetyColumns(orderSafety.findings, safetyReceipt),
            });

            if (appliedOverrides.length > 0) {
              await logActivity({
                actionType: 'prescription_breakglass_override',
                entityType: 'prescription',
                entityId: prescriptionResult.id,
                details: {
                  overrides: appliedOverrides.map((o) => ({
                    finding: o.findingCode,
                    reason: o.overrideReason,
                  })),
                  safety_receipt_id: safetyReceipt?.receiptId,
                  safety_audit_log_id: safetyReceipt?.auditLogId,
                  doctor_id: consultation.doctor_id,
                  patient_id: consultation.patient_id,
                },
              });
            }

            // Always notify pharmacists via workflow orchestrator when prescriptions are created
            await triggerWorkflowSafely(
              {
                type: WORKFLOW_EVENT_TYPES.PRESCRIPTION_CREATED,
                patientId: consultation.patient_id,
                data: {
                  patientName,
                  prescriptionId: prescriptionResult.id,
                  medicationCount: formData.prescriptions.length,
                  hasClinicalOverride: appliedOverrides.length > 0,
                },
              },
              'prescription creation'
            );
            toast.success(
              `${formData.prescriptions.length} prescription(s) created and sent to pharmacy`
            );
          } catch (err) {
            const message = getErrorMessage(err);
            console.error('Error creating prescription:', message, err);
            toast.error(`Failed to create prescriptions: ${message}`);
          }
        }

        // Create lab orders in the database and notify lab
        if (formData.lab_orders?.length > 0) {
          try {
            for (const order of formData.lab_orders) {
              // Use useCreateLabOrder to also insert into lab_queue (durable work queue)
              const labOrder = await createLabOrder.mutateAsync({
                hospital_id: consultation.hospital_id,
                patient_id: consultation.patient_id,
                consultation_id: id,
                ordered_by: consultation.doctor_id,
                test_name: order.test,
                priority: mapToCanonicalLabPriority(order.priority) as any,
                status: 'pending',
                result_notes: order.notes || formData.handoff_notes,
              });

              // Notify lab technicians via workflow orchestrator
              await triggerWorkflowSafely(
                {
                  type: WORKFLOW_EVENT_TYPES.LAB_ORDER_CREATED,
                  patientId: consultation.patient_id,
                  data: {
                    patientName,
                    testName: order.test,
                    labOrderId: labOrder.id,
                    priority: mapToCanonicalLabPriority(order.priority),
                  },
                  priority: mapToWorkflowPriority(order.priority),
                },
                'lab order creation'
              );
            }
            toast.success(`${formData.lab_orders.length} lab order(s) sent to laboratory`);
          } catch (err) {
            const message = getErrorMessage(err);
            console.error('Error creating lab orders:', message, err);
            toast.error(`Failed to send lab orders to laboratory: ${message}`);
            throw err;
          }
        }

        // Create invoice and notify receptionist/billing via workflow orchestrator
        if (formData.billing_notified) {
          try {
            const primaryIcdLabel =
              primaryDx?.icd_code && primaryDx.icd_code !== 'UNSPECIFIED'
                ? ` (ICD-10: ${primaryDx.icd_code})`
                : '';
            const invoiceItems =
              formData.invoice_items && Array.isArray(formData.invoice_items)
                ? formData.invoice_items
                : [
                    {
                      description: `Consultation${primaryIcdLabel}`,
                      quantity: 1,
                      unit_price: formData.consultation_fee || 0,
                      item_type: 'service',
                    },
                  ];

            const invoice = await createInvoice.mutateAsync({
              patientId: consultation.patient_id,
              consultationId: id,
              items: invoiceItems,
              notes: `Auto-generated invoice from consultation completion. Diagnoses: ${diagnosisCodingSummary || 'None documented'}`,
            });

            await triggerWorkflowSafely(
              {
                type: WORKFLOW_EVENT_TYPES.INVOICE_CREATED,
                patientId: consultation.patient_id,
                data: {
                  patientName,
                  consultationId: id,
                  invoiceId: invoice.id,
                  invoiceNumber: invoice.invoice_number,
                  amount: invoice.total,
                },
              },
              'invoice creation'
            );
          } catch (err) {
            const message = getErrorMessage(err);
            console.error('Error creating invoice:', message, err);
            toast.error(`Failed to create invoice for this consultation: ${message}`);
          }
        }

        // Auto-create tasks from consultation actions
        try {
          const tasksToCreate = [];

          // Follow-up task if follow-up date is scheduled
          if (formData.follow_up_date) {
            tasksToCreate.push({
              hospital_id: consultation.hospital_id,
              patient_id: consultation.patient_id,
              assigned_to: consultation.doctor_id,
              assigned_by: consultation.doctor_id,
              title: `Follow-up: ${consultation.patient?.first_name} ${consultation.patient?.last_name}`,
              description: `Scheduled follow-up consultation\n${formData.follow_up_notes || ''}\n\nOriginal consultation: ${new Date().toLocaleDateString()}`,
              priority: 'medium',
              status: 'pending',
              due_date: formData.follow_up_date,
              task_type: 'follow_up',
            });
          }

          // Lab review task if lab orders were created
          if (formData.lab_orders?.length > 0) {
            const urgentLabs = formData.lab_orders.filter(
              (order: any) => order.priority === 'urgent'
            );
            const priority = urgentLabs.length > 0 ? 'urgent' : 'high';

            tasksToCreate.push({
              hospital_id: consultation.hospital_id,
              patient_id: consultation.patient_id,
              assigned_to: consultation.doctor_id,
              assigned_by: consultation.doctor_id,
              title: `Review Lab Results: ${consultation.patient?.first_name} ${consultation.patient?.last_name}`,
              description: `Review results for ${formData.lab_orders.length} lab test(s) ordered:\n${formData.lab_orders.map((order: any) => `- ${order.test} (${order.priority})`).join('\n')}\n\nConsultation: ${new Date().toLocaleDateString()}`,
              priority,
              status: 'pending',
              due_date: null, // Will be set when results are available
              task_type: 'lab_review',
            });
          }

          // Referral follow-up task if referrals were made
          if (formData.referrals?.length > 0) {
            tasksToCreate.push({
              hospital_id: consultation.hospital_id,
              patient_id: consultation.patient_id,
              assigned_to: consultation.doctor_id,
              assigned_by: consultation.doctor_id,
              title: `Follow-up Referral: ${consultation.patient?.first_name} ${consultation.patient?.last_name}`,
              description: `Follow up on ${formData.referrals.length} referral(s) made:\n${formData.referrals.map((ref: any) => `- ${ref.specialty || ref.type}: ${ref.reason || ''}`).join('\n')}\n\nConsultation: ${new Date().toLocaleDateString()}`,
              priority: 'medium',
              status: 'pending',
              due_date: null,
              task_type: 'referral_followup',
            });
          }

          // Create tasks in database
          if (tasksToCreate.length > 0) {
            const { error: taskError } = await supabase
              .from('task_assignments')
              .insert(tasksToCreate);

            if (taskError) {
              console.error('Error creating auto-tasks:', taskError);
            } else {
              toast.success(`Created ${tasksToCreate.length} follow-up task(s)`);
            }
          }
        } catch (err) {
          console.error('Error creating consultation tasks:', err);
          // Don't show error toast as consultation completion was successful
        }

        setIsCompleted(true);
        toast.success('Consultation completed successfully');

        // Notify all receptionists so they can begin billing/checkout.
        // This fires unconditionally — whether or not an invoice was already
        // created inside the billing block above.
        const completionPatientName = `${consultation.patient?.first_name} ${consultation.patient?.last_name}`;
        await triggerWorkflowSafely(
          {
            type: WORKFLOW_EVENT_TYPES.CONSULTATION_COMPLETED,
            patientId: consultation.patient_id,
            data: {
              patientName: completionPatientName,
              consultationId: id ?? '',
              prescriptionCount: formData.prescriptions?.length || 0,
              labOrderCount: formData.lab_orders?.length || 0,
              billingNotified: !!formData.billing_notified,
            },
          },
          'consultation completion'
        );

        // Redirect after a short delay to show completion state
        setTimeout(() => {
          navigate('/consultations');
        }, 1500);
      }
    } catch (error) {
      console.error('Consultation completion failed:', getErrorMessage(error), error);
    } finally {
      setIsCompleting(false);
    }
  };

  const handlePrevStep = () => {
    if (activeStep > 1) {
      setActiveStep((prev) => prev - 1);
    }
  };

  // A new step starts at its top, with focus on it, so nobody lands halfway down a form.
  const stepRef = useRef<HTMLElement>(null);
  const shownStepRef = useRef<number | null>(null);
  useEffect(() => {
    if (!stepRef.current || shownStepRef.current === activeStep) return;
    if (shownStepRef.current !== null) {
      stepRef.current.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    }
    shownStepRef.current = activeStep;
  });

  if (isCompleted) {
    return (
      <DashboardLayout>
        <EmptyState
          size="lg"
          icon={Check}
          title="Consultation completed"
          description={`${consultation?.patient?.first_name} ${consultation?.patient?.last_name}. Returning to the consultations list.`}
        />
      </DashboardLayout>
    );
  }

  if (isLoading) {
    return (
      <DashboardLayout>
        <div role="status" aria-label="Loading consultation" className="space-y-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-6 w-full" />
          <div className="surface p-5">
            <SkeletonForm fields={5} />
          </div>
        </div>
      </DashboardLayout>
    );
  }

  if (error || !consultation) {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          <PageHeader
            title="Consultation Workflow"
            actions={
              <Button variant="outline" onClick={() => navigate('/consultations')}>
                Back to Consultations
              </Button>
            }
          />
          {error ? (
            <DataError resource="this consultation" onRetry={() => refetch()} />
          ) : (
            <EmptyState
              className="surface"
              icon={FileQuestion}
              title="Consultation not found"
              description="It may have been removed, or the link is incomplete."
            />
          )}
        </div>
      </DashboardLayout>
    );
  }

  const furthestStep = Math.min(consultation.current_step, STEP_TITLES.length);
  const isFinalized = consultation.status === 'completed';
  const updateField = canEditConsultation ? handleUpdateField : () => {};
  const vitals = formData.vitals || consultation.vitals;
  const saveState = {
    saving: 'Saving…',
    saved: lastSavedAt ? `Saved ${format(lastSavedAt, 'HH:mm')}` : null,
    unsaved: 'Unsaved changes',
  }[saveStatus];

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Consultation Workflow"
          meta={isFinalized && <Badge variant="success">Finalized Record</Badge>}
          actions={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  disabled={!canEditConsultation}
                  onSelect={() => setTemplateSelectorOpen(true)}
                >
                  Apply a template
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setShowKeyboardHelp(true)}>
                  Keyboard shortcuts
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />

        <PatientContextBar patient={consultation.patient} vitals={vitals} evaluation={vitalEval} />

        {/* Clinical Deterioration Alert Banner (A2) */}
        {vitalEval && (vitalEval.news2.totalScore >= 5 || vitalEval.news2.hasRedFlag) && (
          <Alert
            variant="destructive"
            role={vitalEval.news2.riskLevel === 'high' ? 'alert' : 'status'}
          >
            <TriangleAlert aria-hidden="true" />
            <AlertTitle className="flex flex-wrap items-center gap-2 text-base text-destructive">
              CLINICAL DETERIORATION ALERT — NEWS2 Score: {vitalEval.news2.totalScore} (
              {vitalEval.news2.riskLevel.toUpperCase()} RISK)
              <Badge variant="emergency">URGENT ACTION</Badge>
            </AlertTitle>
            <AlertDescription className="space-y-1">
              <p>
                <strong>Recommended Clinical Protocol:</strong> {vitalEval.news2.clinicalResponse}
              </p>
              <p>
                Immediate actions: Perform urgent sepsis screening protocol, continuous SpO₂/cardiac
                monitoring, order STAT ECG/labs if indicated, and alert senior attending physician /
                Rapid Response Team.
              </p>
            </AlertDescription>
          </Alert>
        )}

        {!canEditConsultation && (
          <Alert variant="warning" role="status">
            <AlertDescription>
              Read-only mode: you can review this consultation, but only users with consultation
              write access can change steps or complete the workflow.
            </AlertDescription>
          </Alert>
        )}

        <Stepper
          label="Consultation steps"
          steps={STEP_TITLES.map((label, index) => ({ id: index + 1, label }))}
          current={activeStep - 1}
          onStepSelect={(index) => setActiveStep(index + 1)}
        />

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-6">
            <div>
              <section
                ref={stepRef}
                tabIndex={-1}
                aria-label={STEP_TITLES[activeStep - 1]}
                className="surface p-4 focus:outline-none sm:p-6 [&_:is(input,textarea,button,a)]:scroll-mb-20 [&_:is(input,textarea,button,a)]:scroll-mt-28"
              >
                {activeStep === 1 && (
                  <ChiefComplaintStep
                    data={formData}
                    onUpdate={updateField}
                    patient={consultation.patient}
                  />
                )}
                {activeStep === 2 && <PhysicalExamStep data={formData} onUpdate={updateField} />}
                {activeStep === 3 && (
                  <DiagnosisStepEnhanced data={formData} onUpdate={updateField} />
                )}
                {activeStep === 4 && (
                  <TreatmentPlanStep
                    data={formData}
                    onUpdate={updateField}
                    patientId={consultation.patient_id}
                    consultationId={consultation.id}
                    orderSafety={orderSafety}
                    patientContext={safetyContext.context}
                  />
                )}
                {activeStep === 5 && (
                  <SummaryStep data={formData} onUpdate={updateField} consultation={consultation} />
                )}
              </section>

              {/* Back, save and forward stay in one place. They return to the flow on a short window. */}
              <div className="flex flex-wrap items-center gap-2 bg-background py-3 [@media(min-height:44rem)]:sticky [@media(min-height:44rem)]:bottom-[calc(var(--dock-height)+var(--tabbar-height))] [@media(min-height:44rem)]:z-20">
                <Button variant="outline" onClick={handlePrevStep} disabled={activeStep === 1}>
                  Previous
                </Button>
                {activeStep < furthestStep && (
                  <Button variant="ghost" onClick={() => setActiveStep(furthestStep)}>
                    Go to {STEP_TITLES[furthestStep - 1]}
                  </Button>
                )}
                <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                  {!isReadOnly && saveState && (
                    <span
                      role="status"
                      className={
                        saveStatus === 'unsaved'
                          ? 'px-1 text-sm font-medium'
                          : 'px-1 text-sm text-muted-foreground'
                      }
                    >
                      {saveState}
                    </span>
                  )}
                  {isReadOnly && activeStep < furthestStep && (
                    <Button variant="outline" onClick={() => setActiveStep((step) => step + 1)}>
                      Next
                    </Button>
                  )}
                  {isFinalized ? (
                    <Button onClick={() => setAddendumOpen(true)}>Add Signed Addendum</Button>
                  ) : (
                    canEditConsultation && (
                      <>
                        <Button
                          variant="outline"
                          onClick={handleSaveStep}
                          disabled={updateConsultation.isPending}
                        >
                          Save Progress
                        </Button>
                        <Button
                          onClick={handleNextStep}
                          loading={advanceStep.isPending || isCompleting}
                          disabled={updateConsultation.isPending || isCompleted}
                        >
                          {activeStep === 5 ? 'Complete Consultation' : 'Next'}
                        </Button>
                      </>
                    )
                  )}
                </div>
              </div>
            </div>

            <EnhancedTaskManagement patientId={consultation.patient_id} />
          </div>

          <aside aria-label="Patient details" className="min-w-0 space-y-6">
            <PatientSidebar patient={consultation.patient} vitals={vitals} />
            {!isReadOnly && (
              <AISuggestionsPanel
                consultationId={consultation.id}
                getVisit={getVisitForAI}
                addedCodes={(formData.diagnoses || []).map((d: StructuredDiagnosis) => d.icd_code)}
                onAddDiagnosis={handleAddSuggestedDiagnosis}
              />
            )}
          </aside>
        </div>
      </div>

      {/* Signed Addendum Modal (A5) */}
      <Dialog open={addendumOpen} onOpenChange={setAddendumOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Signed Clinical Addendum</DialogTitle>
            <DialogDescription>
              This consultation is finalized. All amendments are appended as an immutable,
              audit-stamped addendum signed with your clinical credentials.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Signer</dt>
              <dd>
                Dr.{' '}
                {profile
                  ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim()
                  : 'Attending Physician'}
              </dd>
              <dt className="text-muted-foreground">Encounter</dt>
              <dd className="identifier">{id?.slice(0, 8)}</dd>
              <dt className="text-muted-foreground">Time</dt>
              <dd>{format(new Date(), 'd MMM yyyy, HH:mm')}, recorded again when you sign</dd>
            </dl>
            <div className="space-y-2">
              <Label htmlFor="addendum-reason">Clinical Rationale for Amendment</Label>
              <Input
                id="addendum-reason"
                placeholder="e.g., Post-consultation lab findings review, amended dosage instructions..."
                value={addendumReason}
                onChange={(e) => setAddendumReason(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="addendum-text">Addendum Notes *</Label>
              <Textarea
                id="addendum-text"
                rows={5}
                required
                value={addendumText}
                onChange={(e) => setAddendumText(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setAddendumOpen(false)}
              disabled={isSavingAddendum}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveAddendum}
              loading={isSavingAddendum}
              disabled={!addendumText.trim()}
            >
              Sign & Append Addendum
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showKeyboardHelp} onOpenChange={setShowKeyboardHelp}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>
              Save progress and move through the consultation from the keyboard.
            </DialogDescription>
          </DialogHeader>
          <dl className="divide-y">
            {SHORTCUTS.map((shortcut) => (
              <div key={shortcut.keys} className="flex items-center justify-between gap-4 py-2">
                <dt className="text-sm">{shortcut.action}</dt>
                <dd>
                  <kbd className="rounded-md border bg-muted px-2 py-1 font-mono text-xs">
                    {shortcut.keys}
                  </kbd>
                </dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
      <ConsultationTemplateSelector
        open={templateSelectorOpen}
        onOpenChange={setTemplateSelectorOpen}
        onApply={handleApplyTemplate}
      />
    </DashboardLayout>
  );
}
