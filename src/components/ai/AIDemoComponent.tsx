import { useState } from 'react';
import { AIWorkspace, ListField, SampleDataNotice } from './AIToolLayout';
import { describeConfidence } from './confidence';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAI, useAIProviders, useAIAudit } from '@/hooks/useAI';
import { TriangleAlert } from 'lucide-react';
import { format } from 'date-fns';

interface DemoPatientData {
  age: number;
  gender: string;
  chiefComplaint: string;
  symptoms: string[];
  vitalSigns: {
    temperature?: number;
    bloodPressure?: string;
    heartRate?: number;
  };
  medicalHistory: string[];
  currentMedications: string[];
}

export default function AIDemoComponent() {
  const [hasAttemptedOperation, setHasAttemptedOperation] = useState(false);
  const [patientData, setPatientData] = useState<DemoPatientData>({
    age: 45,
    gender: 'Female',
    chiefComplaint: 'Persistent cough and shortness of breath for 3 days',
    symptoms: ['Cough', 'Shortness of breath', 'Fever', 'Fatigue'],
    vitalSigns: {
      temperature: 101.2,
      bloodPressure: '120/80',
      heartRate: 88,
    },
    medicalHistory: ['Hypertension', 'Type 2 Diabetes'],
    currentMedications: ['Lisinopril 10mg daily', 'Metformin 500mg twice daily'],
  });

  const [customContext, setCustomContext] = useState('');

  const {
    diagnosePatient,
    createTreatmentPlan,
    reviewMedications,
    summarizeClinicalData,
    isLoading,
    lastResponse,
    error,
    complianceStatus,
    clearError,
  } = useAI({ purpose: 'diagnosis', dataRetentionDays: 30 });

  const { providers } = useAIProviders();
  const { auditHistory } = useAIAudit();

  const handleAIDiagnosis = async () => {
    setHasAttemptedOperation(true);
    try {
      await diagnosePatient(patientData, customContext);
    } catch (err) {
      console.error('AI Diagnosis failed:', err);
    }
  };

  const handleTreatmentPlan = async () => {
    setHasAttemptedOperation(true);
    try {
      await createTreatmentPlan(patientData, customContext);
    } catch (err) {
      console.error('Treatment plan failed:', err);
    }
  };

  const handleMedicationReview = async () => {
    setHasAttemptedOperation(true);
    try {
      await reviewMedications(patientData, patientData.currentMedications);
    } catch (err) {
      console.error('Medication review failed:', err);
    }
  };

  const handleClinicalSummary = async () => {
    setHasAttemptedOperation(true);
    try {
      await summarizeClinicalData(patientData);
    } catch (err) {
      console.error('Clinical summary failed:', err);
    }
  };

  const { temperature, bloodPressure, heartRate } = patientData.vitalSigns;
  const vitals = `${temperature}°F, ${bloodPressure} mmHg, ${heartRate} bpm`;
  const complianceVariant = (status: string) =>
    status === 'violation' ? 'destructive' : status === 'warning' ? 'warning' : 'outline';

  return (
    <div className="space-y-6">
      {hasAttemptedOperation && complianceStatus?.issues && complianceStatus.issues.length > 0 && (
        <Alert variant={complianceStatus.status === 'violation' ? 'destructive' : 'warning'}>
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>Compliance issues</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-5">
              {complianceStatus.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <AIWorkspace
        inputTitle="Patient Information"
        inputDescription="Automatically sanitized for HIPAA compliance before AI processing."
        input={
          <>
            <SampleDataNotice>
              The form starts with a made-up patient. Vital signs ({vitals}), history (
              {patientData.medicalHistory.join(', ')}) and medications (
              {patientData.currentMedications.join(', ')}) are sent too, and cannot be changed here.
            </SampleDataNotice>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="demo-age">Age (years)</Label>
                <Input
                  id="demo-age"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={Number.isNaN(patientData.age) ? '' : patientData.age}
                  onChange={(e) =>
                    setPatientData((prev) => ({ ...prev, age: parseInt(e.target.value) }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="demo-gender">Gender</Label>
                <Select
                  value={patientData.gender}
                  onValueChange={(gender) => setPatientData((prev) => ({ ...prev, gender }))}
                >
                  <SelectTrigger id="demo-gender">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="demo-complaint">Chief Complaint</Label>
              <Textarea
                id="demo-complaint"
                value={patientData.chiefComplaint}
                onChange={(e) =>
                  setPatientData((prev) => ({ ...prev, chiefComplaint: e.target.value }))
                }
              />
            </div>
            <ListField
              id="demo-symptoms"
              label="Symptoms"
              separator=","
              initial={patientData.symptoms}
              onChange={(symptoms) => setPatientData((prev) => ({ ...prev, symptoms }))}
            />
            <div className="space-y-1.5">
              <Label htmlFor="demo-context">Additional context (optional)</Label>
              <Textarea
                id="demo-context"
                value={customContext}
                onChange={(e) => setCustomContext(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={handleAIDiagnosis} disabled={isLoading}>
                Generate Differential Diagnosis
              </Button>
              <Button variant="outline" onClick={handleTreatmentPlan} disabled={isLoading}>
                Create Treatment Plan
              </Button>
              <Button variant="outline" onClick={handleMedicationReview} disabled={isLoading}>
                Review Medications
              </Button>
              <Button variant="outline" onClick={handleClinicalSummary} disabled={isLoading}>
                Clinical Summary
              </Button>
            </div>
          </>
        }
        resultTitle="AI Analysis"
        emptyDescription="Choose what the AI should do. Its answer appears here."
        isLoading={isLoading}
        error={error}
        onDismissError={clearError}
        result={
          lastResponse && (
            <div className="space-y-4 text-sm">
              {lastResponse.warnings && lastResponse.warnings.length > 0 && (
                <Alert variant="warning">
                  <TriangleAlert aria-hidden="true" />
                  <AlertTitle>Warnings</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc pl-5">
                      {lastResponse.warnings.map((warning: string) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
              <p className="whitespace-pre-wrap break-words">{lastResponse.response}</p>
              <p className="text-muted-foreground">
                {describeConfidence(lastResponse.confidence)}. Generated using{' '}
                {lastResponse.metadata.provider} ({lastResponse.metadata.model}),{' '}
                {lastResponse.metadata.tokensUsed} tokens, {lastResponse.metadata.processingTime}{' '}
                ms, US${lastResponse.metadata.cost.toFixed(4)}.
              </p>
            </div>
          )
        }
        disclaimer={
          <p>
            AI providers:{' '}
            {providers.length > 0
              ? providers.map((provider) => `${provider.name} (${provider.model})`).join(', ')
              : 'none configured for this hospital. Demo mode will use simulated responses.'}
          </p>
        }
      />

      {auditHistory.length > 0 && (
        <section aria-labelledby="ai-audit-heading" className="surface p-5">
          <h2 id="ai-audit-heading" className="text-base font-semibold">
            Recent AI operations
          </h2>
          <ul className="mt-3 divide-y border-t text-sm">
            {auditHistory.slice(0, 5).map((entry: any) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {entry.operation}
                    <Badge variant={complianceVariant(entry.compliance_status)}>
                      {entry.compliance_status}
                    </Badge>
                  </p>
                  <p>{entry.result_summary}</p>
                  <p className="text-muted-foreground">
                    {entry.user?.first_name} {entry.user?.last_name}
                  </p>
                </div>
                <time className="text-muted-foreground">
                  {format(new Date(entry.timestamp), 'd MMM yyyy, HH:mm')}
                </time>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
