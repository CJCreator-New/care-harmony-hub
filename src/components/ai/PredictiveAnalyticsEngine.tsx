import { useState } from 'react';
import { AIWorkspace, FigureList, SampleDataNotice } from './AIToolLayout';
import { describeConfidence } from './confidence';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { format } from 'date-fns';
import { useAI, AIUnavailableError } from '@/hooks/useAI';
import { useToast } from '@/hooks/use-toast';

interface ReadmissionRisk {
  patientId: string;
  riskScore: number;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  predictedReadmissionDate: string;
  confidence: number;
  factors: {
    name: string;
    impact: number;
    description: string;
  }[];
  interventions: {
    type: string;
    priority: 'high' | 'medium' | 'low';
    description: string;
    expectedImpact: number;
  }[];
  modelMetrics: {
    auc: number;
    accuracy: number;
    precision: number;
    recall: number;
  };
}

interface PatientData {
  id: string;
  age: number;
  gender: string;
  diagnosis: string[];
  comorbidities: string[];
  previousAdmissions: number;
  lengthOfStay: number;
  dischargeDate: string;
  medications: string[];
  vitals: {
    bloodPressure: string;
    heartRate: number;
    oxygenSaturation: number;
    temperature: number;
  };
  labResults: Record<string, any>;
  socialFactors: {
    livingSituation: string;
    supportSystem: string;
    transportation: string;
    insurance: string;
  };
}

// Sample data, labelled as such on the page.
const patientHistory: PatientData[] = [
  {
    id: 'P001',
    age: 68,
    gender: 'female',
    diagnosis: ['Heart Failure', 'Diabetes'],
    comorbidities: ['Hypertension', 'COPD'],
    previousAdmissions: 3,
    lengthOfStay: 7,
    dischargeDate: '2026-01-20',
    medications: ['Lisinopril', 'Metformin', 'Aspirin'],
    vitals: {
      bloodPressure: '140/90',
      heartRate: 88,
      oxygenSaturation: 95,
      temperature: 98.6,
    },
    labResults: {
      creatinine: 1.8,
      hemoglobin: 11.2,
      glucose: 180,
    },
    socialFactors: {
      livingSituation: 'alone',
      supportSystem: 'limited',
      transportation: 'limited',
      insurance: 'medicare',
    },
  },
  {
    id: 'P002',
    age: 45,
    gender: 'male',
    diagnosis: ['Pneumonia'],
    comorbidities: ['Asthma'],
    previousAdmissions: 1,
    lengthOfStay: 3,
    dischargeDate: '2026-01-25',
    medications: ['Azithromycin', 'Albuterol'],
    vitals: {
      bloodPressure: '120/80',
      heartRate: 72,
      oxygenSaturation: 98,
      temperature: 98.2,
    },
    labResults: {
      wbc: 12.5,
      chestXray: 'clear',
    },
    socialFactors: {
      livingSituation: 'with family',
      supportSystem: 'good',
      transportation: 'own vehicle',
      insurance: 'private',
    },
  },
];

const analytics = {
  totalPatients: patientHistory.length,
  highRiskPatients: 1,
  predictedReadmissions: 2,
  modelAccuracy: 87.5,
};

export default function PredictiveAnalyticsEngine() {
  const { predictReadmissionRisk, isLoading, error, clearError } = useAI({ purpose: 'research' });
  const { toast } = useToast();

  const [selectedPatient, setSelectedPatient] = useState<PatientData | null>(null);
  const [readmissionRisk, setReadmissionRisk] = useState<ReadmissionRisk | null>(null);

  const handlePredictRisk = async (patient: PatientData) => {
    setSelectedPatient(patient);

    try {
      const result = await predictReadmissionRisk({
        patientData: patient,
        context: '30-day readmission risk prediction with intervention recommendations',
      });

      if (result.success && result.risk) {
        setReadmissionRisk(result.risk);
        toast({
          title: 'Risk Assessment Complete',
          description: `Readmission risk calculated for patient ${patient.id}`,
        });
      } else {
        throw new Error(result.error || 'Failed to predict readmission risk');
      }
    } catch (error) {
      console.error('Readmission risk prediction error:', error);
      toast({
        title: 'Prediction Failed',
        description:
          error instanceof AIUnavailableError
            ? error.message
            : 'Failed to calculate readmission risk. Try again.',
        variant: 'destructive',
      });
    }
  };

  // Read the patient from the result, not from the last button pressed: a failed run leaves the
  // earlier patient's result on screen.
  const assessedPatient = patientHistory.find(
    (patient) => patient.id === readmissionRisk?.patientId
  );

  return (
    <div className="space-y-6">
      <SampleDataNotice>
        The two patients and the four figures on this page are samples. They are not patients of
        this hospital.
      </SampleDataNotice>

      <AIWorkspace
        inputTitle="Choose a patient"
        inputDescription="Estimates the risk of readmission within 30 days."
        input={
          <ul aria-label="Sample patients" className="divide-y border-t">
            {patientHistory.map((patient) => (
              <li
                key={patient.id}
                className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-4 text-sm last:pb-0"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-medium">Sample patient {patient.id}</h3>
                  <p className="text-muted-foreground">
                    {patient.age} y, {patient.gender}, {patient.diagnosis.join(', ')}
                  </p>
                  <p className="text-muted-foreground">
                    Previous admissions: {patient.previousAdmissions}. Discharged{' '}
                    {format(new Date(patient.dischargeDate), 'd MMM yyyy')}.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handlePredictRisk(patient)}
                  loading={isLoading && selectedPatient?.id === patient.id}
                  disabled={isLoading}
                >
                  Assess risk
                  <span className="sr-only"> for sample patient {patient.id}</span>
                </Button>
              </li>
            ))}
          </ul>
        }
        resultTitle="Estimated readmission risk"
        emptyDescription="The estimate, what drives it and what could lower it appear here."
        isLoading={isLoading}
        error={error}
        onDismissError={clearError}
        result={
          readmissionRisk && (
            <div className="space-y-5 text-sm">
              <div className="space-y-1">
                <p className="text-muted-foreground">
                  {assessedPatient
                    ? `Sample patient ${assessedPatient.id}, ${assessedPatient.age} y, ${assessedPatient.gender}`
                    : 'The result does not say which patient it is for.'}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                  {readmissionRisk.riskScore}% estimated risk
                  <Badge
                    variant={
                      readmissionRisk.riskLevel === 'critical'
                        ? 'destructive'
                        : readmissionRisk.riskLevel === 'low'
                          ? 'outline'
                          : 'warning'
                    }
                  >
                    {readmissionRisk.riskLevel} risk
                  </Badge>
                </p>
                <p className="text-muted-foreground">
                  {describeConfidence(readmissionRisk.confidence / 100)}. Predicted readmission date{' '}
                  {format(new Date(readmissionRisk.predictedReadmissionDate), 'd MMM yyyy')}.
                </p>
              </div>

              <div>
                <h3 className="text-sm font-medium">What drives the estimate</h3>
                <ul className="mt-2 divide-y border-y">
                  {readmissionRisk.factors.map((factor) => (
                    <li key={factor.name} className="flex justify-between gap-4 py-2">
                      <div className="min-w-0">
                        <p className="font-medium">{factor.name}</p>
                        <p className="text-muted-foreground">{factor.description}</p>
                      </div>
                      <p className="shrink-0 tabular-nums">
                        {factor.impact > 0 ? '+' : ''}
                        {factor.impact}% risk
                      </p>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-sm font-medium">What could lower it</h3>
                <ul className="mt-2 divide-y border-y">
                  {readmissionRisk.interventions.map((intervention) => (
                    <li
                      key={`${intervention.type}-${intervention.priority}`}
                      className="flex justify-between gap-4 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-medium">
                          {intervention.type}{' '}
                          <span className="font-normal text-muted-foreground">
                            ({intervention.priority} priority)
                          </span>
                        </p>
                        <p className="text-muted-foreground">{intervention.description}</p>
                      </div>
                      <p className="shrink-0 tabular-nums">-{intervention.expectedImpact}% risk</p>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-sm font-medium">How well the model performs</h3>
                <FigureList
                  rows={[
                    ['AUC score', readmissionRisk.modelMetrics.auc.toFixed(3)],
                    ['Accuracy', `${readmissionRisk.modelMetrics.accuracy.toFixed(1)}%`],
                    ['Precision', `${readmissionRisk.modelMetrics.precision.toFixed(1)}%`],
                    ['Recall', `${readmissionRisk.modelMetrics.recall.toFixed(1)}%`],
                  ]}
                />
              </div>
            </div>
          )
        }
        disclaimer="An estimate, not a finding. Check it against the patient before acting on it."
      />

      <StatGroup aria-label="Sample figures">
        <Stat label="Total patients" value={analytics.totalPatients} hint="sample" />
        <Stat label="High risk patients" value={analytics.highRiskPatients} hint="sample" />
        <Stat
          label="Predicted readmissions"
          value={analytics.predictedReadmissions}
          hint="sample"
        />
        <Stat label="Model accuracy" value={`${analytics.modelAccuracy}%`} hint="sample" />
      </StatGroup>
    </div>
  );
}
