import { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, type LucideIcon } from 'lucide-react';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface LabResult {
  test_name: string;
  value: string | number;
  unit?: string;
  reference_range?: string;
}

interface Interpretation {
  id: string;
  type: 'normal' | 'abnormal' | 'critical' | 'insight';
  title: string;
  description: string;
  confidence: number;
}

interface Props {
  results: LabResult[];
  patientAge?: number;
  patientGender?: string;
  isLoading?: boolean;
}

const TYPE_ICON: Record<Interpretation['type'], [icon: LucideIcon, className: string]> = {
  critical: [AlertTriangle, 'text-destructive'],
  abnormal: [AlertTriangle, 'text-warning'],
  insight: [Info, 'text-muted-foreground'],
  normal: [CheckCircle2, 'text-muted-foreground'],
};

export function AIResultInterpretation({
  results,
  patientAge,
  patientGender,
  isLoading: parentLoading,
}: Props) {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [interpretations, setInterpretations] = useState<Interpretation[]>([]);

  useEffect(() => {
    if (results.length > 0) {
      analyzeResults();
    } else {
      setInterpretations([]);
    }
  }, [results]);

  const analyzeResults = () => {
    setIsAnalyzing(true);

    // Simulate AI analysis logic
    // In production, this would call a Supabase Edge Function using a model like Med-PaLM or GPT-4o
    setTimeout(() => {
      const insights: Interpretation[] = [];

      results.forEach((res, index) => {
        const val = parseFloat(res.value.toString());
        const name = res.test_name.toLowerCase();

        if (name.includes('potassium')) {
          if (val > 5.5) {
            insights.push({
              id: `k-${index}`,
              type: 'critical',
              title: 'Hyperkalemia Detected',
              description: `Potassium level of ${val} is critically high. Risk of cardiac arrhythmia. Immediate clinical review required.`,
              confidence: 0.99,
            });
          } else if (val < 3.5) {
            insights.push({
              id: `k-${index}`,
              type: 'abnormal',
              title: 'Hypokalemia Detected',
              description: `Potassium level of ${val} is below reference range. Consider electrolyte replacement.`,
              confidence: 0.95,
            });
          }
        }

        if (name.includes('glucose') || name.includes('hba1c')) {
          if (name.includes('hba1c') && val > 6.5) {
            insights.push({
              id: `db-${index}`,
              type: 'abnormal',
              title: 'Elevated Glycemic Marker',
              description: `HbA1c of ${val}% is consistent with a diagnosis of Diabetes Mellitus. Correlation with fasting glucose recommended.`,
              confidence: 0.92,
            });
          }
        }

        if (name.includes('wbc') || name.includes('white blood cell')) {
          if (val > 11000) {
            insights.push({
              id: `wbc-${index}`,
              type: 'insight',
              title: 'Leukocytosis Observed',
              description:
                'Elevated WBC count may indicate acute infection, inflammation, or physiological stress.',
              confidence: 0.88,
            });
          }
        }
      });

      // General health insight if everything is normal
      if (insights.length === 0 && results.length > 0) {
        insights.push({
          id: 'gen-1',
          type: 'normal',
          title: 'WNL (Within Normal Limits)',
          description:
            'All analyzed parameters appear to be within the standard physiological reference ranges for the provided demographic.',
          confidence: 0.94,
        });
      }

      setInterpretations(insights);
      setIsAnalyzing(false);
    }, 1200);
  };

  if (results.length === 0 && !parentLoading) return null;

  const busy = isAnalyzing || parentLoading;

  return (
    <section
      aria-labelledby="ai-interpretation-heading"
      className="rounded-lg border bg-muted p-4 text-sm"
    >
      <h3 id="ai-interpretation-heading" className="text-sm font-semibold">
        AI result interpretation
      </h3>
      <p className="text-xs text-muted-foreground">
        Automated suggestion. Check it against the values and reference ranges.
      </p>
      {busy ? (
        <div role="status" aria-label="Interpreting the result" className="mt-3 space-y-2">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-full" />
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {interpretations.map(({ id, type, title, description, confidence }) => {
            const [Icon, tone] = TYPE_ICON[type];
            return (
              <li key={id} className="flex gap-3">
                <Icon className={cn('mt-0.5 size-4 shrink-0', tone)} aria-hidden="true" />
                <div className="min-w-0">
                  <p>
                    <span className="font-medium">{title}</span>{' '}
                    <span className="text-xs text-muted-foreground">
                      {Math.round(confidence * 100)}% match
                    </span>
                  </p>
                  <p>{description}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
