import { useState } from 'react';
import { AIList, AIWorkspace, ListField } from './AIToolLayout';
import { describeConfidence } from './confidence';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SearchX, TriangleAlert } from 'lucide-react';
import { useAI, AIUnavailableError } from '@/hooks/useAI';
import { useToast } from '@/hooks/use-toast';

interface TreatmentRecommendation {
  id: string;
  condition: string;
  treatment: string;
  category: 'pharmacological' | 'non-pharmacological' | 'lifestyle' | 'monitoring';
  priority: 'high' | 'medium' | 'low';
  evidenceLevel: 'A' | 'B' | 'C' | 'D';
  confidence: number;
  rationale: string;
  references: string[];
  contraindications: string[];
  monitoring: string[];
  duration: string;
  followUp: string;
}

interface PatientData {
  age: number;
  gender: string;
  weight: number;
  allergies: string[];
  comorbidities: string[];
  medications: string[];
  vitals: {
    bloodPressure: string;
    heartRate: number;
    temperature: number;
    oxygenSaturation: number;
  };
  labResults: Record<string, any>;
}

export default function TreatmentRecommendationsEngine() {
  const { generateTreatmentRecommendations, isLoading, error, clearError } = useAI({
    purpose: 'treatment',
  });
  const { toast } = useToast();

  const [patientData, setPatientData] = useState<PatientData>({
    age: 0,
    gender: '',
    weight: 0,
    allergies: [],
    comorbidities: [],
    medications: [],
    vitals: {
      bloodPressure: '',
      heartRate: 0,
      temperature: 0,
      oxygenSaturation: 0,
    },
    labResults: {},
  });

  const [diagnoses, setDiagnoses] = useState<string[]>([]);
  const [recommendations, setRecommendations] = useState<TreatmentRecommendation[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPriority, setSelectedPriority] = useState<string>('all');

  const handleGenerateRecommendations = async () => {
    if (!diagnoses.length) {
      toast({
        title: 'Missing Information',
        description: 'Enter at least one diagnosis to generate treatment recommendations.',
        variant: 'destructive',
      });
      return;
    }

    try {
      const result = await generateTreatmentRecommendations(
        patientData,
        diagnoses,
        'evidence-based treatment planning'
      );

      if (result.success && result.recommendations) {
        setRecommendations(result.recommendations);
        toast({
          title: 'Recommendations Generated',
          description: `Generated ${result.recommendations.length} treatment recommendations.`,
        });
      } else {
        throw new Error(result.error || 'Failed to generate recommendations');
      }
    } catch (error) {
      console.error('Treatment recommendation error:', error);
      toast({
        title: 'Generation Failed',
        description:
          error instanceof AIUnavailableError
            ? error.message
            : 'Failed to generate treatment recommendations. Try again.',
        variant: 'destructive',
      });
    }
  };

  const filteredRecommendations = recommendations.filter((rec) => {
    const categoryMatch = selectedCategory === 'all' || rec.category === selectedCategory;
    const priorityMatch = selectedPriority === 'all' || rec.priority === selectedPriority;
    return categoryMatch && priorityMatch;
  });

  return (
    <AIWorkspace
      inputTitle="Patient information and diagnoses"
      inputDescription="At least one diagnosis is required."
      input={
        <>
          <ListField
            id="tr-diagnoses"
            label="Diagnoses"
            rows={4}
            required
            initial={diagnoses}
            onChange={setDiagnoses}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <ListField
              id="tr-allergies"
              label="Allergies"
              initial={patientData.allergies}
              onChange={(allergies) => setPatientData((prev) => ({ ...prev, allergies }))}
            />
            <ListField
              id="tr-medications"
              label="Current medications"
              initial={patientData.medications}
              onChange={(medications) => setPatientData((prev) => ({ ...prev, medications }))}
            />
            <div className="space-y-1.5">
              <Label htmlFor="tr-age">Age (years)</Label>
              <Input
                id="tr-age"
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
              <Label htmlFor="tr-gender">Gender</Label>
              <Select
                value={patientData.gender}
                onValueChange={(gender) => setPatientData((prev) => ({ ...prev, gender }))}
              >
                <SelectTrigger id="tr-gender">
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
              <Label htmlFor="tr-weight">Weight (kg)</Label>
              <Input
                id="tr-weight"
                type="number"
                inputMode="numeric"
                min={0}
                value={patientData.weight || ''}
                onChange={(e) =>
                  setPatientData((prev) => ({ ...prev, weight: parseInt(e.target.value) || 0 }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tr-bp">Blood pressure (mmHg)</Label>
              <Input
                id="tr-bp"
                placeholder="120/80"
                value={patientData.vitals.bloodPressure}
                onChange={(e) =>
                  setPatientData((prev) => ({
                    ...prev,
                    vitals: { ...prev.vitals, bloodPressure: e.target.value },
                  }))
                }
              />
            </div>
          </div>
          <Button
            onClick={handleGenerateRecommendations}
            loading={isLoading}
            disabled={!diagnoses.length}
          >
            Generate Treatment Recommendations
          </Button>
        </>
      }
      resultTitle="Treatment recommendations"
      emptyDescription="Treatments to consider, with contraindications and monitoring, appear here."
      isLoading={isLoading}
      error={error}
      onDismissError={clearError}
      result={
        recommendations.length > 0 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger aria-label="Category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  <SelectItem value="pharmacological">Pharmacological</SelectItem>
                  <SelectItem value="non-pharmacological">Non-pharmacological</SelectItem>
                  <SelectItem value="lifestyle">Lifestyle</SelectItem>
                  <SelectItem value="monitoring">Monitoring</SelectItem>
                </SelectContent>
              </Select>
              <Select value={selectedPriority} onValueChange={setSelectedPriority}>
                <SelectTrigger aria-label="Priority">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All priorities</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="text-sm text-muted-foreground" role="status">
              Showing {filteredRecommendations.length} of {recommendations.length}
            </p>
            {filteredRecommendations.length === 0 ? (
              <EmptyState
                size="sm"
                icon={SearchX}
                title="No recommendation matches these filters"
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedCategory('all');
                      setSelectedPriority('all');
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y border-t">
                {filteredRecommendations.map((rec) => (
                  <li key={rec.id ?? rec.treatment} className="space-y-3 py-4 text-sm last:pb-0">
                    <div className="space-y-1">
                      <h3 className="text-base font-semibold">{rec.treatment}</h3>
                      <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
                        <Badge variant={rec.priority === 'high' ? 'warning' : 'outline'}>
                          {rec.priority} priority
                        </Badge>
                        <span className="capitalize">{rec.category}</span>
                        <span>Level {rec.evidenceLevel} evidence</span>
                        <span>{describeConfidence(rec.confidence / 100)}</span>
                      </p>
                    </div>
                    {rec.contraindications.length > 0 && (
                      <Alert variant="destructive">
                        <TriangleAlert aria-hidden="true" />
                        <AlertTitle>Contraindications</AlertTitle>
                        <AlertDescription>
                          <ul className="list-disc pl-5">
                            {rec.contraindications.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </AlertDescription>
                      </Alert>
                    )}
                    <p>{rec.rationale}</p>
                    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
                      <dt className="text-muted-foreground">Duration</dt>
                      <dd>{rec.duration}</dd>
                      <dt className="text-muted-foreground">Follow-up</dt>
                      <dd>{rec.followUp}</dd>
                    </dl>
                    <AIList title="Monitoring" items={rec.monitoring} />
                    <AIList title="References" items={rec.references} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      }
      disclaimer="These recommendations are generated using AI and should be reviewed and validated by qualified healthcare professionals. Individual patient factors, clinical judgment, and the latest medical evidence should always take precedence."
    />
  );
}
