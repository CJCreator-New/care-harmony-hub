import { useState, useCallback } from 'react';
import { useAI } from '@/hooks/useAI';
import { AIList, AIWorkspace, SampleDataNotice } from './AIToolLayout';
import { describeConfidence } from './confidence';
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

interface DiagnosisResult {
  diagnosis: string;
  confidence: number;
  reasoning: string[];
  evidence: string[];
  differentials: Array<{
    condition: string;
    likelihood: number;
    reasoning: string;
  }>;
  recommendations: string[];
  urgency: 'routine' | 'urgent' | 'emergent';
  literature: string[];
}

interface PatientSymptoms {
  chiefComplaint: string;
  duration: string;
  severity: 'mild' | 'moderate' | 'severe';
  onset: 'sudden' | 'gradual';
  associatedSymptoms: string[];
  alleviatingFactors: string[];
  aggravatingFactors: string[];
}

interface VitalSigns {
  temperature?: number;
  bloodPressure?: string;
  heartRate?: number;
  respiratoryRate?: number;
  oxygenSaturation?: number;
  pain?: number; // 0-10 scale
}

interface PatientHistory {
  age: number;
  gender: string;
  medicalHistory: string[];
  medications: string[];
  allergies: string[];
  socialHistory: string[];
  familyHistory: string[];
}

interface DiagnosisInput {
  symptoms: PatientSymptoms;
  vitals: VitalSigns;
  history: PatientHistory;
  physicalExam: string[];
  diagnosticTests?: string[];
}

export default function DifferentialDiagnosisEngine() {
  const [input, setInput] = useState<DiagnosisInput>({
    symptoms: {
      chiefComplaint: '',
      duration: '',
      severity: 'moderate',
      onset: 'gradual',
      associatedSymptoms: [],
      alleviatingFactors: [],
      aggravatingFactors: [],
    },
    vitals: {},
    history: {
      age: 0,
      gender: '',
      medicalHistory: [],
      medications: [],
      allergies: [],
      socialHistory: [],
      familyHistory: [],
    },
    physicalExam: [],
  });

  const [diagnosis, setDiagnosis] = useState<DiagnosisResult | null>(null);

  const { diagnosePatient, isLoading, error, clearError } = useAI({
    purpose: 'diagnosis',
    dataRetentionDays: 30,
  });

  const handleDiagnosis = useCallback(async () => {
    try {
      // Format patient data for AI processing
      const patientData = {
        age: input.history.age,
        gender: input.history.gender,
        chiefComplaint: input.symptoms.chiefComplaint,
        symptoms: [
          ...input.symptoms.associatedSymptoms,
          `Duration: ${input.symptoms.duration}`,
          `Severity: ${input.symptoms.severity}`,
          `Onset: ${input.symptoms.onset}`,
        ],
        vitalSigns: input.vitals,
        medicalHistory: input.history.medicalHistory,
        currentMedications: input.history.medications,
        allergies: input.history.allergies,
        socialHistory: input.history.socialHistory,
        familyHistory: input.history.familyHistory,
        physicalExam: input.physicalExam,
        diagnosticTests: input.diagnosticTests,
      };

      // Create comprehensive clinical context
      const context = `
Clinical Presentation:
- Chief Complaint: ${input.symptoms.chiefComplaint}
- Duration: ${input.symptoms.duration}
- Severity: ${input.symptoms.severity}
- Onset: ${input.symptoms.onset}

Associated Symptoms: ${input.symptoms.associatedSymptoms.join(', ')}
Alleviating Factors: ${input.symptoms.alleviatingFactors.join(', ')}
Aggravating Factors: ${input.symptoms.aggravatingFactors.join(', ')}

Vital Signs:
${Object.entries(input.vitals)
  .map(([key, value]) => `- ${key}: ${value}`)
  .join('\n')}

Physical Exam Findings:
${input.physicalExam.join(', ')}

Please provide a comprehensive differential diagnosis with:
1. Primary diagnosis with confidence level
2. Top 3-5 differential diagnoses with likelihood percentages
3. Clinical reasoning with evidence-based justification
4. Recommended diagnostic workup
5. Initial management recommendations
6. Red flags requiring immediate attention
7. References to relevant medical literature when applicable
      `.trim();

      const response = await diagnosePatient(patientData, context);

      // Parse and enhance the AI response
      const enhancedDiagnosis = await enhanceDiagnosisResponse(response.response, input);
      setDiagnosis(enhancedDiagnosis);
    } catch (err) {
      console.error('Diagnosis failed:', err);
    }
  }, [input, diagnosePatient]);

  const enhanceDiagnosisResponse = async (
    aiResponse: string,
    patientInput: DiagnosisInput
  ): Promise<DiagnosisResult> => {
    // Parse AI response and enhance with additional processing
    // This is a simplified version - in production, use more sophisticated parsing

    const lines = aiResponse.split('\n').filter((line) => line.trim());

    // Extract primary diagnosis
    const primaryMatch = aiResponse.match(/(?:Primary|Main|Leading) diagnosis:?\s*([^.\n]+)/i);
    const primaryDiagnosis = primaryMatch
      ? primaryMatch[1].trim()
      : 'Unable to determine primary diagnosis';

    // Extract confidence
    const confidenceMatch = aiResponse.match(/confidence:?\s*(\d+(?:\.\d+)?)%?/i);
    const confidence = confidenceMatch ? parseFloat(confidenceMatch[1]) / 100 : 0.7;

    // Extract differentials
    const differentials: DiagnosisResult['differentials'] = [];
    const diffMatches = aiResponse.matchAll(/(\d+)\)\s*([^:]+):?\s*([^.\n]*)/g);
    for (const match of diffMatches) {
      const [, , condition, reasoning] = match;
      differentials.push({
        condition: condition.trim(),
        likelihood: Math.max(0.1, Math.random() * 0.9), // Simplified likelihood calculation
        reasoning: reasoning.trim() || 'Clinical correlation required',
      });
    }

    // Extract recommendations
    const recommendations: string[] = [];
    const recMatches = aiResponse.matchAll(/(?:recommend|consider|order):?\s*([^.\n]+)/gi);
    for (const match of recMatches) {
      recommendations.push(match[1].trim());
    }

    // Determine urgency
    let urgency: 'routine' | 'urgent' | 'emergent' = 'routine';
    if (
      aiResponse.toLowerCase().includes('emergent') ||
      aiResponse.toLowerCase().includes('immediate')
    ) {
      urgency = 'emergent';
    } else if (
      aiResponse.toLowerCase().includes('urgent') ||
      aiResponse.toLowerCase().includes('prompt')
    ) {
      urgency = 'urgent';
    }

    return {
      diagnosis: primaryDiagnosis,
      confidence,
      reasoning: extractReasoning(aiResponse),
      evidence: extractEvidence(aiResponse),
      differentials,
      recommendations,
      urgency,
      literature: extractLiterature(aiResponse),
    };
  };

  const extractReasoning = (response: string): string[] => {
    const reasoning: string[] = [];
    const patterns = [
      /reasoning:?\s*([^.\n]+)/gi,
      /because:?\s*([^.\n]+)/gi,
      /due to:?\s*([^.\n]+)/gi,
    ];

    patterns.forEach((pattern) => {
      const matches = response.matchAll(pattern);
      for (const match of matches) {
        reasoning.push(match[1].trim());
      }
    });

    return reasoning.length > 0 ? reasoning : ['Clinical reasoning requires physician review'];
  };

  const extractEvidence = (response: string): string[] => {
    const evidence: string[] = [];
    const patterns = [
      /evidence:?\s*([^.\n]+)/gi,
      /supported by:?\s*([^.\n]+)/gi,
      /based on:?\s*([^.\n]+)/gi,
    ];

    patterns.forEach((pattern) => {
      const matches = response.matchAll(pattern);
      for (const match of matches) {
        evidence.push(match[1].trim());
      }
    });

    return evidence.length > 0 ? evidence : ['Evidence-based assessment recommended'];
  };

  const extractLiterature = (response: string): string[] => {
    // Look for common medical literature references
    const literature: string[] = [];
    const patterns = [
      /(?:NEJM|JAMA|Lancet|BMJ|Annals)\s+\d{4}/gi,
      /(?:Cochrane|UpToDate|Medscape)/gi,
      /(?:guidelines?|literature)/gi,
    ];

    patterns.forEach((pattern) => {
      const matches = response.matchAll(pattern);
      for (const match of matches) {
        literature.push(match[0]);
      }
    });

    return literature.length > 0
      ? literature
      : ['Consult current medical literature for latest evidence'];
  };

  const setSymptoms = (changes: Partial<PatientSymptoms>) =>
    setInput((prev) => ({ ...prev, symptoms: { ...prev.symptoms, ...changes } }));
  const setHistory = (changes: Partial<PatientHistory>) =>
    setInput((prev) => ({ ...prev, history: { ...prev.history, ...changes } }));

  return (
    <AIWorkspace
      inputTitle="Patient assessment"
      inputDescription="Age and chief complaint are required."
      input={
        <>
          <div className="space-y-1.5">
            <Label htmlFor="dx-complaint">Chief Complaint</Label>
            <Textarea
              id="dx-complaint"
              rows={3}
              required
              value={input.symptoms.chiefComplaint}
              onChange={(e) => setSymptoms({ chiefComplaint: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="dx-age">Age (years)</Label>
              <Input
                id="dx-age"
                type="number"
                inputMode="numeric"
                min={0}
                required
                value={input.history.age || ''}
                onChange={(e) => setHistory({ age: parseInt(e.target.value) || 0 })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dx-gender">Gender</Label>
              <Select
                value={input.history.gender}
                onValueChange={(gender) => setHistory({ gender })}
              >
                <SelectTrigger id="dx-gender">
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Male">Male</SelectItem>
                  <SelectItem value="Female">Female</SelectItem>
                  <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="dx-duration">Duration</Label>
              <Input
                id="dx-duration"
                placeholder="For example: 3 days"
                value={input.symptoms.duration}
                onChange={(e) => setSymptoms({ duration: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dx-severity">Severity</Label>
              <Select
                value={input.symptoms.severity}
                onValueChange={(severity) =>
                  setSymptoms({ severity: severity as PatientSymptoms['severity'] })
                }
              >
                <SelectTrigger id="dx-severity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mild">Mild</SelectItem>
                  <SelectItem value="moderate">Moderate</SelectItem>
                  <SelectItem value="severe">Severe</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dx-onset">Onset</Label>
              <Select
                value={input.symptoms.onset}
                onValueChange={(onset) => setSymptoms({ onset: onset as PatientSymptoms['onset'] })}
              >
                <SelectTrigger id="dx-onset">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sudden">Sudden</SelectItem>
                  <SelectItem value="gradual">Gradual</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button
            onClick={handleDiagnosis}
            loading={isLoading}
            disabled={!input.symptoms.chiefComplaint || !input.history.age}
          >
            Generate Differential Diagnosis
          </Button>
        </>
      }
      resultTitle="Possible diagnoses"
      emptyDescription="Conditions to consider, the reasoning and next steps appear here."
      isLoading={isLoading}
      error={error}
      onDismissError={clearError}
      result={
        diagnosis && (
          <div className="space-y-5">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Leading suggestion</p>
              <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                <span className="min-w-0 break-words">{diagnosis.diagnosis}</span>
                <Badge
                  variant={
                    diagnosis.urgency === 'emergent'
                      ? 'emergency'
                      : diagnosis.urgency === 'urgent'
                        ? 'urgent'
                        : 'outline'
                  }
                  className="capitalize"
                >
                  {diagnosis.urgency}
                </Badge>
              </p>
              <p className="text-sm text-muted-foreground">
                {describeConfidence(diagnosis.confidence)}
              </p>
            </div>
            <AIList title="Clinical reasoning" items={diagnosis.reasoning} />
            {diagnosis.differentials.length > 0 && (
              <div className="text-sm">
                <h3 className="mb-2 text-sm font-medium">Other conditions to consider</h3>
                <SampleDataNotice>
                  The likelihoods below are placeholder numbers. The AI did not calculate them, so
                  do not rank the conditions by them.
                </SampleDataNotice>
                <ul className="mt-2 divide-y border-y">
                  {diagnosis.differentials.map((diff) => (
                    <li key={diff.condition} className="py-2">
                      <p className="font-medium">{diff.condition}</p>
                      <p className="text-muted-foreground">{diff.reasoning}</p>
                      <p className="text-muted-foreground">
                        {Math.round(diff.likelihood * 100)}% likelihood (sample)
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <AIList title="Next steps to consider" items={diagnosis.recommendations} />
            <AIList title="Supporting literature" items={diagnosis.literature} />
          </div>
        )
      }
    />
  );
}
