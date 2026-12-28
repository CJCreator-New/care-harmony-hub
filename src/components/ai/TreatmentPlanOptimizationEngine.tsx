import { useState } from 'react';
import { AIWorkspace, FigureList, ListField } from './AIToolLayout';
import { describeConfidence } from './confidence';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { formatCurrency } from '@/lib/format';
import { useAI, AIUnavailableError } from '@/hooks/useAI';
import { useToast } from '@/hooks/use-toast';

interface OptimizationResult {
  id: string;
  originalPlan: any;
  optimizedPlan: any;
  improvements: {
    efficacy: number;
    safety: number;
    cost: number;
    adherence: number;
    overall: number;
  };
  rationale: string;
  predictedOutcomes: {
    successRate: number;
    complicationRate: number;
    hospitalStay: number;
    costSavings: number;
    qualityOfLife: number;
  };
  alternatives: any[];
  confidence: number;
}

interface PatientData {
  age: number;
  gender: string;
  weight: number;
  comorbidities: string[];
  allergies: string[];
  currentMedications: string[];
  vitals: {
    bloodPressure: string;
    heartRate: number;
    oxygenSaturation: number;
  };
  labResults: Record<string, any>;
  socioeconomicFactors: {
    insurance: string;
    income: string;
    transportation: string;
    support: string;
  };
}

const CRITERIA = [
  { key: 'prioritizeEfficacy', label: 'Prioritize efficacy' },
  { key: 'prioritizeSafety', label: 'Prioritize safety' },
  { key: 'prioritizeCost', label: 'Prioritize cost' },
  { key: 'prioritizeAdherence', label: 'Prioritize adherence' },
  { key: 'considerSocioeconomic', label: 'Consider socioeconomic factors' },
] as const;

const formatChange = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;

/** The model returns plans as free text or as an object of any shape. */
const planText = (plan: unknown) =>
  typeof plan === 'string' ? plan : JSON.stringify(plan, null, 2);

export default function TreatmentPlanOptimizationEngine() {
  const { optimizeTreatmentPlan, isLoading, error, clearError } = useAI({
    purpose: 'treatment_plan',
  });
  const { toast } = useToast();

  const [patientData, setPatientData] = useState<PatientData>({
    age: 0,
    gender: '',
    weight: 0,
    comorbidities: [],
    allergies: [],
    currentMedications: [],
    vitals: {
      bloodPressure: '',
      heartRate: 0,
      oxygenSaturation: 0,
    },
    labResults: {},
    socioeconomicFactors: {
      insurance: '',
      income: '',
      transportation: '',
      support: '',
    },
  });

  const [currentTreatmentPlan, setCurrentTreatmentPlan] = useState<string>('');
  const [diagnoses, setDiagnoses] = useState<string[]>([]);
  const [optimizationResults, setOptimizationResults] = useState<OptimizationResult[]>([]);
  const [selectedOptimization, setSelectedOptimization] = useState<OptimizationResult | null>(null);
  const [optimizationCriteria, setOptimizationCriteria] = useState({
    prioritizeEfficacy: true,
    prioritizeSafety: true,
    prioritizeCost: false,
    prioritizeAdherence: true,
    considerSocioeconomic: true,
  });

  const handleOptimizePlan = async () => {
    if (!currentTreatmentPlan.trim()) {
      toast({
        title: 'Missing Information',
        description: 'Enter the current treatment plan to optimize.',
        variant: 'destructive',
      });
      return;
    }

    if (!diagnoses.length) {
      toast({
        title: 'Missing Information',
        description: 'Enter at least one diagnosis.',
        variant: 'destructive',
      });
      return;
    }

    try {
      const result = await optimizeTreatmentPlan({
        patientData,
        currentPlan: currentTreatmentPlan,
        diagnoses,
        criteria: optimizationCriteria,
        context: 'treatment plan optimization with outcome prediction',
      });

      if (result.success && result.optimizations) {
        setOptimizationResults(result.optimizations);
        if (result.optimizations.length > 0) {
          setSelectedOptimization(result.optimizations[0]);
        }
        toast({
          title: 'Optimization Complete',
          description: `Generated ${result.optimizations.length} optimized treatment plans.`,
        });
      } else {
        throw new Error(result.error || 'Failed to optimize treatment plan');
      }
    } catch (error) {
      console.error('Treatment optimization error:', error);
      toast({
        title: 'Optimization Failed',
        description:
          error instanceof AIUnavailableError
            ? error.message
            : 'Failed to optimize treatment plan. Try again.',
        variant: 'destructive',
      });
    }
  };

  const setSocioeconomic = (changes: Partial<PatientData['socioeconomicFactors']>) =>
    setPatientData((prev) => ({
      ...prev,
      socioeconomicFactors: { ...prev.socioeconomicFactors, ...changes },
    }));

  return (
    <AIWorkspace
      inputTitle="Patient information and current plan"
      inputDescription="A diagnosis and the current plan are required."
      input={
        <>
          <ListField
            id="tp-diagnoses"
            label="Diagnoses"
            required
            initial={diagnoses}
            onChange={setDiagnoses}
          />
          <div className="space-y-1.5">
            <Label htmlFor="tp-plan">Current treatment plan</Label>
            <Textarea
              id="tp-plan"
              className="min-h-32"
              required
              aria-describedby="tp-plan-hint"
              value={currentTreatmentPlan}
              onChange={(e) => setCurrentTreatmentPlan(e.target.value)}
            />
            <p id="tp-plan-hint" className="text-xs text-muted-foreground">
              Include medications, therapies and follow-up.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tp-age">Age (years)</Label>
              <Input
                id="tp-age"
                type="number"
                inputMode="numeric"
                min={0}
                value={patientData.age || ''}
                onChange={(e) =>
                  setPatientData((prev) => ({ ...prev, age: parseInt(e.target.value) || 0 }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tp-gender">Gender</Label>
              <Select
                value={patientData.gender}
                onValueChange={(gender) => setPatientData((prev) => ({ ...prev, gender }))}
              >
                <SelectTrigger id="tp-gender">
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="male">Male</SelectItem>
                  <SelectItem value="female">Female</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tp-insurance">Insurance type</Label>
              <Select
                value={patientData.socioeconomicFactors.insurance}
                onValueChange={(insurance) => setSocioeconomic({ insurance })}
              >
                <SelectTrigger id="tp-insurance">
                  <SelectValue placeholder="Select insurance" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="private">Private</SelectItem>
                  <SelectItem value="medicare">Medicare</SelectItem>
                  <SelectItem value="medicaid">Medicaid</SelectItem>
                  <SelectItem value="uninsured">Uninsured</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tp-support">Support at home</Label>
              <Select
                value={patientData.socioeconomicFactors.support}
                onValueChange={(support) => setSocioeconomic({ support })}
              >
                <SelectTrigger id="tp-support">
                  <SelectValue placeholder="Select support" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="excellent">Excellent</SelectItem>
                  <SelectItem value="good">Good</SelectItem>
                  <SelectItem value="limited">Limited</SelectItem>
                  <SelectItem value="none">None</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">What matters most</legend>
            {CRITERIA.map(({ key, label }) => (
              <div key={key} className="flex items-center gap-3">
                <Checkbox
                  id={`tp-${key}`}
                  checked={optimizationCriteria[key]}
                  onCheckedChange={(checked) =>
                    setOptimizationCriteria((prev) => ({ ...prev, [key]: checked === true }))
                  }
                />
                <Label htmlFor={`tp-${key}`} className="font-normal">
                  {label}
                </Label>
              </div>
            ))}
          </fieldset>
          <Button
            onClick={handleOptimizePlan}
            loading={isLoading}
            disabled={!currentTreatmentPlan.trim() || !diagnoses.length}
          >
            Optimize Treatment Plan
          </Button>
        </>
      }
      resultTitle="Suggested plan"
      emptyDescription="A suggested plan next to the current one, with the predicted change, appears here."
      isLoading={isLoading}
      error={error}
      onDismissError={clearError}
      result={
        selectedOptimization && (
          <div className="space-y-5 text-sm">
            {optimizationResults.length > 1 && (
              <div className="space-y-1.5">
                <Label htmlFor="tp-result">Plan to view</Label>
                <Select
                  value={selectedOptimization.id}
                  onValueChange={(value) =>
                    setSelectedOptimization(
                      optimizationResults.find((option) => option.id === value) ?? null
                    )
                  }
                >
                  <SelectTrigger id="tp-result">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {optimizationResults.map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        Plan {option.id}, predicted change{' '}
                        {formatChange(option.improvements.overall)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <PlanBlock title="Suggested plan" plan={selectedOptimization.optimizedPlan} />
            <PlanBlock title="Current plan" plan={selectedOptimization.originalPlan} />

            <div>
              <h3 className="text-sm font-medium">Why this plan</h3>
              <p>{selectedOptimization.rationale}</p>
              <p className="mt-1 text-muted-foreground">
                {describeConfidence(selectedOptimization.confidence / 100)}
              </p>
            </div>

            <div>
              <h3 className="text-sm font-medium">Predicted change against the current plan</h3>
              <FigureList
                rows={[
                  ['Overall', formatChange(selectedOptimization.improvements.overall)],
                  ['Efficacy', formatChange(selectedOptimization.improvements.efficacy)],
                  ['Safety', formatChange(selectedOptimization.improvements.safety)],
                  ['Cost reduction', formatChange(selectedOptimization.improvements.cost)],
                  ['Adherence', formatChange(selectedOptimization.improvements.adherence)],
                ]}
              />
            </div>

            <div>
              <h3 className="text-sm font-medium">Predicted outcomes</h3>
              <FigureList
                rows={[
                  [
                    'Complication rate',
                    `${selectedOptimization.predictedOutcomes.complicationRate.toFixed(1)}%`,
                  ],
                  [
                    'Success rate',
                    `${selectedOptimization.predictedOutcomes.successRate.toFixed(1)}%`,
                  ],
                  [
                    'Hospital stay',
                    `${selectedOptimization.predictedOutcomes.hospitalStay.toFixed(1)} days`,
                  ],
                  [
                    'Quality of life',
                    `${selectedOptimization.predictedOutcomes.qualityOfLife.toFixed(1)} out of 10`,
                  ],
                  [
                    'Cost savings',
                    formatCurrency(selectedOptimization.predictedOutcomes.costSavings, {
                      fractionDigits: 0,
                    }),
                  ],
                ]}
              />
            </div>

            {selectedOptimization.alternatives.map((alternative, index) => (
              <PlanBlock
                key={planText(alternative)}
                title={`Alternative plan ${index + 1}`}
                plan={alternative}
              />
            ))}
          </div>
        )
      }
      disclaimer="Treatment plan optimization uses predictive analytics and multi-criteria decision analysis. All recommendations should be reviewed by qualified healthcare professionals and validated against current clinical evidence and patient-specific factors."
    />
  );
}

function PlanBlock({ title, plan }: { title: string; plan: unknown }) {
  return (
    <div>
      <h3 className="text-sm font-medium">{title}</h3>
      <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-muted p-3">
        {planText(plan)}
      </p>
    </div>
  );
}
