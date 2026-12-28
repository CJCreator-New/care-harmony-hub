import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ChevronRight, Info, Siren, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { DataError } from '@/components/common/DataStatus';
import { formatDate } from '@/components/patient/patientFormat';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useSymptomAnalysis,
  type PossibleCondition,
  type Symptom,
  type SymptomAnalysis,
} from '@/hooks/useSymptomAnalysis';

const SYMPTOM_CATEGORIES = [
  { id: 'general', name: 'General' },
  { id: 'cardiovascular', name: 'Heart and blood' },
  { id: 'respiratory', name: 'Breathing' },
  { id: 'neurological', name: 'Brain and nerves' },
  { id: 'gastrointestinal', name: 'Digestion' },
  { id: 'musculoskeletal', name: 'Bones and muscles' },
  { id: 'skin', name: 'Skin' },
  { id: 'mental', name: 'Mental health' },
];

const SEVERITIES = [
  { value: 'mild', label: 'Mild' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'severe', label: 'Severe' },
];

const DURATIONS = [
  { value: 'hours', label: 'Hours' },
  { value: '1-3 days', label: '1-3 days' },
  { value: '1 week', label: '1 week' },
  { value: '2-4 weeks', label: '2-4 weeks' },
  { value: 'months', label: 'Months' },
  { value: 'years', label: 'Years' },
];

const URGENCY: Record<
  SymptomAnalysis['urgency_level'],
  {
    label: string;
    badge: BadgeProps['variant'];
    alert: 'destructive' | 'warning' | 'default';
  }
> = {
  emergency: { label: 'Emergency', badge: 'destructive', alert: 'destructive' },
  high: { label: 'High priority', badge: 'warning', alert: 'warning' },
  medium: { label: 'Medium priority', badge: 'warning', alert: 'warning' },
  low: { label: 'Low priority', badge: 'secondary', alert: 'default' },
};
const urgencyOf = (level: SymptomAnalysis['urgency_level']) =>
  URGENCY[level] ?? { label: level, badge: 'warning' as const, alert: 'warning' as const };

const EMERGENCY_TEXT =
  'EMERGENCY: Your symptoms suggest a medical emergency. Call 112 (or 108 for an ambulance) or go to the nearest emergency room immediately!';

function Conditions({ conditions }: { conditions: PossibleCondition[] }) {
  return (
    <ul className="divide-y rounded-lg border">
      {conditions.map((condition) => (
        <li key={condition.condition} className="space-y-1 p-3">
          <p className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span className="min-w-0 break-words font-medium">{condition.condition}</span>
            <span className="text-sm tabular-nums text-muted-foreground">
              {Math.round(condition.probability * 100)}% probability
            </span>
          </p>
          <p className="text-muted-foreground">{condition.description}</p>
          {condition.recommended_action && <p>Recommended: {condition.recommended_action}</p>}
        </li>
      ))}
    </ul>
  );
}

function Recommendations({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function SymptomChecker() {
  const [selectedSymptoms, setSelectedSymptoms] = useState<Symptom[]>([]);
  const [currentCategory, setCurrentCategory] = useState('general');
  const [searchTerm, setSearchTerm] = useState('');
  const [customSymptom, setCustomSymptom] = useState('');
  const [selectedAnalysis, setSelectedAnalysis] = useState<SymptomAnalysis | null>(null);
  const [emergencyShown, setEmergencyShown] = useState(false);

  const {
    symptomHistory,
    analyzeSymptoms,
    getSymptomsByCategoryQuery,
    getTriageRecommendation,
    checkForEmergency,
    isAnalyzing,
    lastAnalysis,
  } = useSymptomAnalysis();

  const {
    data: categorySymptoms,
    isError: symptomsFailed,
    refetch: refetchSymptoms,
  } = useQuery(getSymptomsByCategoryQuery(currentCategory));

  const handleSymptomSelect = (symptomName: string) => {
    if (selectedSymptoms.find((s) => s.name === symptomName)) {
      setSelectedSymptoms((prev) => prev.filter((s) => s.name !== symptomName));
    } else {
      const newSymptom: Symptom = {
        id: Date.now().toString(),
        name: symptomName,
        category: currentCategory,
        severity: 'moderate',
        duration: '1-3 days',
      };
      setSelectedSymptoms((prev) => [...prev, newSymptom]);
    }
  };

  const handleCustomSymptomAdd = () => {
    if (customSymptom.trim()) {
      const newSymptom: Symptom = {
        id: Date.now().toString(),
        name: customSymptom.trim(),
        category: 'custom',
        severity: 'moderate',
        duration: '1-3 days',
      };
      setSelectedSymptoms((prev) => [...prev, newSymptom]);
      setCustomSymptom('');
      toast.success('Custom symptom added');
    } else {
      toast.error('Enter a symptom name first');
    }
  };

  const handleSymptomUpdate = (id: string, field: 'severity' | 'duration', value: string) => {
    setSelectedSymptoms((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const handleRemoveSymptom = (id: string) => {
    setSelectedSymptoms((prev) => prev.filter((s) => s.id !== id));
  };

  const handleAnalyze = () => {
    if (selectedSymptoms.length === 0) return;

    // Check for emergency symptoms
    if (checkForEmergency(selectedSymptoms)) {
      setEmergencyShown(true);
      alert(EMERGENCY_TEXT);
      return;
    }

    analyzeSymptoms(selectedSymptoms);
  };

  const filteredSymptoms =
    categorySymptoms?.filter((symptom) =>
      symptom.name.toLowerCase().includes(searchTerm.toLowerCase())
    ) || [];

  const symptomChoice = (
    symptom: Symptom,
    field: 'severity' | 'duration',
    label: string,
    options: typeof SEVERITIES
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`${field}-${symptom.id}`}>
        {label}
        <span className="sr-only"> of {symptom.name}</span>
      </Label>
      <Select
        value={symptom[field]}
        onValueChange={(value) => handleSymptomUpdate(symptom.id, field, value)}
      >
        <SelectTrigger id={`${field}-${symptom.id}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="space-y-6">
      <section className="surface">
        <div className="border-b px-4 py-3">
          <h2 className="text-base font-semibold">Symptom checker</h2>
          <p className="max-w-measure text-muted-foreground">
            Choose your symptoms to get an AI analysis and advice on what to do next. This tool is
            for informational purposes only and does not replace professional medical advice.
          </p>
        </div>
        <div className="space-y-4 p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="symptom-area">Type of symptom</Label>
              <Select value={currentCategory} onValueChange={setCurrentCategory}>
                <SelectTrigger id="symptom-area">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SYMPTOM_CATEGORIES.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="symptom-search">Search this list</Label>
              <Input
                id="symptom-search"
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          {symptomsFailed ? (
            <DataError resource="the list of symptoms" onRetry={() => void refetchSymptoms()} />
          ) : !categorySymptoms ? (
            <div role="status" aria-label="Loading the list of symptoms" className="flex gap-2">
              <Skeleton className="h-9 w-24" />
              <Skeleton className="h-9 w-32" />
              <Skeleton className="h-9 w-20" />
            </div>
          ) : filteredSymptoms.length === 0 ? (
            <p className="text-muted-foreground">
              {searchTerm
                ? `No symptoms match "${searchTerm}" here. You can add it in your own words below.`
                : 'No symptoms are listed here. You can add yours in your own words below.'}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Symptoms">
              {filteredSymptoms.map((symptom) => {
                const isSelected = selectedSymptoms.some((s) => s.name === symptom.name);
                return (
                  <Button
                    key={symptom.id}
                    variant={isSelected ? 'default' : 'outline'}
                    aria-pressed={isSelected}
                    onClick={() => handleSymptomSelect(symptom.name)}
                    className="h-auto min-h-9 max-w-full whitespace-normal py-1.5 text-left"
                  >
                    {symptom.name}
                  </Button>
                );
              })}
            </div>
          )}

          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="symptom-custom">Another symptom, in your own words</Label>
              <Input
                id="symptom-custom"
                value={customSymptom}
                onChange={(e) => setCustomSymptom(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCustomSymptomAdd()}
              />
            </div>
            <Button variant="outline" onClick={handleCustomSymptomAdd}>
              Add symptom
            </Button>
          </div>
        </div>
      </section>

      {selectedSymptoms.length > 0 && (
        <section className="surface">
          <h2 className="border-b px-4 py-3 text-base font-semibold">
            Your symptoms ({selectedSymptoms.length})
          </h2>
          <ul className="divide-y">
            {selectedSymptoms.map((symptom) => (
              <li key={symptom.id} className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-4">
                  <p className="min-w-0 break-words font-semibold">{symptom.name}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleRemoveSymptom(symptom.id)}
                    aria-label={`Remove ${symptom.name}`}
                  >
                    Remove
                  </Button>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {symptomChoice(symptom, 'severity', 'How bad it is', SEVERITIES)}
                  {symptomChoice(symptom, 'duration', 'How long you have had it', DURATIONS)}
                </div>
              </li>
            ))}
          </ul>
          <div className="space-y-4 border-t p-4">
            {/* Stays on the page after the dialog is closed, for as long as the symptom is listed. */}
            {emergencyShown && checkForEmergency(selectedSymptoms) && (
              <Alert variant="destructive" className="text-base">
                <Siren aria-hidden="true" />
                <AlertDescription className="text-base font-medium">
                  {EMERGENCY_TEXT}
                </AlertDescription>
              </Alert>
            )}
            <Button onClick={handleAnalyze} loading={isAnalyzing} className="w-full sm:w-auto">
              Analyse symptoms
            </Button>
          </div>
        </section>
      )}

      {lastAnalysis && (
        <section className="surface">
          <div className="border-b px-4 py-3">
            <h2 className="text-base font-semibold">Your latest analysis</h2>
            <p className="text-muted-foreground">
              From {format(new Date(lastAnalysis.analyzed_at), 'd MMM yyyy, HH:mm')}, for{' '}
              {lastAnalysis.symptoms.map((symptom) => symptom.name).join(', ')}
            </p>
          </div>
          <div className="space-y-6 p-4">
            <Alert variant={urgencyOf(lastAnalysis.urgency_level).alert} className="text-base">
              <TriangleAlert aria-hidden="true" />
              <p className="font-semibold">{urgencyOf(lastAnalysis.urgency_level).label}</p>
              <AlertDescription className="text-base">
                {getTriageRecommendation(lastAnalysis).action}
              </AlertDescription>
            </Alert>

            <div className="space-y-2">
              <h3 className="text-base font-semibold">Possible conditions</h3>
              <Conditions conditions={lastAnalysis.possible_conditions.slice(0, 3)} />
            </div>

            <div className="space-y-2">
              <h3 className="text-base font-semibold">Recommendations</h3>
              <Recommendations items={lastAnalysis.recommendations} />
            </div>

            <Alert role="note" className="text-base">
              <Info aria-hidden="true" />
              <p className="font-semibold">Important</p>
              <AlertDescription className="text-base">{lastAnalysis.disclaimer}</AlertDescription>
            </Alert>
          </div>
        </section>
      )}

      {symptomHistory && symptomHistory.length > 1 && (
        <section className="surface">
          <h2 className="border-b px-4 py-3 text-base font-semibold">Earlier analyses</h2>
          <ul className="divide-y">
            {symptomHistory.slice(1).map((analysis) => (
              <li key={analysis.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-muted focus-visible:-outline-offset-2"
                  onClick={() => setSelectedAnalysis(analysis)}
                >
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-medium">{formatDate(analysis.analyzed_at)}</span>
                      <Badge variant={urgencyOf(analysis.urgency_level).badge}>
                        {urgencyOf(analysis.urgency_level).label}
                      </Badge>
                    </span>
                    <span className="block break-words text-muted-foreground">
                      {analysis.symptoms.map((symptom) => symptom.name).join(', ')}
                    </span>
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog open={!!selectedAnalysis} onOpenChange={() => setSelectedAnalysis(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Earlier analysis</DialogTitle>
            <DialogDescription>
              {selectedAnalysis &&
                `From ${format(new Date(selectedAnalysis.analyzed_at), 'd MMM yyyy, HH:mm')}`}
            </DialogDescription>
          </DialogHeader>
          {selectedAnalysis && (
            <div className="space-y-6">
              <div className="space-y-2">
                <h3 className="text-base font-semibold">Symptoms you reported</h3>
                <ul className="list-disc pl-5">
                  {selectedAnalysis.symptoms.map((symptom) => (
                    <li key={symptom.name}>
                      {symptom.name} ({symptom.severity})
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                <h3 className="text-base font-semibold">Possible conditions</h3>
                <Conditions conditions={selectedAnalysis.possible_conditions} />
              </div>
              <div className="space-y-2">
                <h3 className="text-base font-semibold">Recommendations</h3>
                <Recommendations items={selectedAnalysis.recommendations} />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
