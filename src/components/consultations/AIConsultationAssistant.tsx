import { useState, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { describeConfidence } from '@/components/ai/confidence';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

interface Props {
  formData: Record<string, any>;
  onApplyRecommendation: (type: string, value: any) => void;
}

export function AIConsultationAssistant({ formData, onApplyRecommendation }: Props) {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [recommendations, setRecommendations] = useState<any[]>([]);

  // Simulation: Trigger AI analysis when symptoms or chief complaint changes
  useEffect(() => {
    if (!formData.chief_complaint && (!formData.symptoms || formData.symptoms.length === 0)) {
      setRecommendations([]);
      return;
    }

    const timer = setTimeout(() => {
      analyzeConsultation();
    }, 1500);

    return () => clearTimeout(timer);
  }, [formData.chief_complaint, formData.symptoms]);

  const analyzeConsultation = () => {
    setIsAnalyzing(true);

    // Simulate API call to Edge Function for AI analysis
    setTimeout(() => {
      const mockRecs = [];

      const text = (formData.chief_complaint || '').toLowerCase();

      if (text.includes('fever') || text.includes('headache')) {
        mockRecs.push({
          id: '1',
          type: 'diagnosis',
          title: 'Potential Diagnosis',
          value: 'Common Cold (J00)',
          confidence: 0.85,
          description: 'Based on reported symptoms of fever and headache.',
          action: 'Add to Diagnosis',
        });
      }

      if (text.includes('cough') || text.includes('chest')) {
        mockRecs.push({
          id: '2',
          type: 'lab',
          title: 'Recommended Lab',
          value: 'Chest X-Ray',
          confidence: 0.92,
          description: 'To rule out pneumonia or bronchitis given the respiratory symptoms.',
          action: 'Order Lab',
        });
      }

      // Drug interaction mock
      if (
        formData.prescriptions?.some((p: any) =>
          p.medication_name.toLowerCase().includes('aspirin')
        )
      ) {
        mockRecs.push({
          id: '3',
          type: 'alert',
          title: 'Drug Interaction Alert',
          value: 'Aspirin + Anticoagulants',
          confidence: 1.0,
          description: 'Increased risk of bleeding. Verify if patient is on Warfarin/Heparin.',
          severity: 'high',
        });
      }

      setRecommendations(mockRecs);
      setIsAnalyzing(false);
    }, 1000);
  };

  const alerts = recommendations.filter((rec) => rec.type === 'alert');
  const suggestions = recommendations.filter((rec) => rec.type !== 'alert');

  return (
    <section aria-labelledby="ai-assistant-heading" className="surface space-y-4 p-5">
      <div>
        <h2 id="ai-assistant-heading" className="flex items-center gap-2 text-base font-semibold">
          CareHarmony AI Assistant
          {isAnalyzing && (
            <Loader2
              role="status"
              aria-label="Looking for suggestions"
              className="size-4 animate-spin"
            />
          )}
        </h2>
        <p className="text-sm text-muted-foreground">
          AI suggestions are for guidance only. Verifying clinical judgment is required.
        </p>
      </div>

      {recommendations.length === 0 && !isAnalyzing && (
        <p className="text-sm text-muted-foreground">
          No suggestions yet. Mention symptoms or complaints to see AI suggestions.
        </p>
      )}

      {alerts.map((rec) => (
        <Alert key={rec.id} variant="destructive">
          <AlertTitle>{rec.title}</AlertTitle>
          <AlertDescription>
            <p className="font-medium">{rec.value}</p>
            <p>{rec.description}</p>
          </AlertDescription>
        </Alert>
      ))}

      {suggestions.length > 0 && (
        <ul className="divide-y border-t">
          {suggestions.map((rec) => (
            <li key={rec.id} className="space-y-1 py-3 text-sm last:pb-0">
              <p className="text-muted-foreground">{rec.title}</p>
              <p className="font-medium">{rec.value}</p>
              <p>{rec.description}</p>
              <p className="text-muted-foreground">{describeConfidence(rec.confidence)}</p>
              {rec.action && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-1"
                  onClick={() => onApplyRecommendation(rec.type, rec.value)}
                >
                  {rec.action}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
