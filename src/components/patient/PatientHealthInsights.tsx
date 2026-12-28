import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';

/*
 * Everything below is fixed sample content. None of it is read from the patient's record, so the
 * page says so before it shows a single figure.
 */
const INSIGHTS = [
  {
    title: 'Blood pressure trend',
    description:
      'Your blood pressure has shown a consistent 5% decrease over the last 3 months. This is a positive sign reflecting your medication adherence and lifestyle changes.',
    metric: '128/82 mmHg',
  },
  {
    title: 'Vitamin D levels',
    description:
      'Your recent blood work shows slightly low Vitamin D (22 ng/mL). We recommend daily supplement of 2000 IU and 15 mins of sun exposure.',
    metric: '22 ng/mL',
  },
  {
    title: 'Sleep quality',
    description:
      'Based on your reported data, increasing your deep sleep by 20 mins could improve your morning focus levels by up to 15%.',
    metric: '6h 45m',
  },
];

const SCORES = [
  { label: 'Cardiovascular health', value: 88, note: 'Excellent (88/100), improving' },
  { label: 'Metabolic stability', value: 72, note: 'Good (72/100), stable' },
  { label: 'Bone density risk', value: 45, note: 'Moderate (45/100), monitor' },
];

const RECOMMENDATIONS = [
  {
    title: 'Schedule dental cleaning',
    detail: 'It has been 7 months since your last visit. Optimal frequency is every 6 months.',
    actions: ['Book', 'Remind me'],
  },
  {
    title: 'Hydration goal',
    detail: 'Increase daily water intake to 2.5L to improve kidney function metrics.',
    actions: ['Mark done', 'Remind me'],
  },
  {
    title: 'Meditation focus',
    detail: 'Try 5 minutes of mindful breathing to lower resting heart rate.',
    actions: ['Start now', 'Dismiss'],
  },
];

export function PatientHealthInsights() {
  const [selected, setSelected] = useState<(typeof INSIGHTS)[number] | null>(null);

  return (
    <div className="space-y-6">
      <Alert className="border-warning-border bg-warning-subtle">
        <TriangleAlert className="size-4 text-warning" aria-hidden="true" />
        <AlertTitle>Example only. This is not your health data.</AlertTitle>
        <AlertDescription>
          The figures and advice on this page are samples. They do not come from your record. Do not
          start, stop or change any medicine because of them. Your own results are under Lab
          results.
        </AlertDescription>
      </Alert>

      <section className="surface">
        <h2 className="border-b px-4 py-3 text-base font-semibold">Health insights</h2>
        <ul className="divide-y">
          {INSIGHTS.map((insight) => (
            <li key={insight.title} className="space-y-1 p-4">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <h3 className="text-base font-semibold">{insight.title}</h3>
                <Badge variant="warning">Example</Badge>
              </div>
              <p className="tabular-nums">{insight.metric}</p>
              <p className="max-w-measure text-muted-foreground">{insight.description}</p>
              <Button
                variant="outline"
                size="sm"
                className="!mt-3"
                aria-label={`Read more about ${insight.title.toLowerCase()}`}
                onClick={() => setSelected(insight)}
              >
                Read more
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="surface">
        <div className="border-b px-4 py-3">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
            Condition predictions
            <Badge variant="warning">Example</Badge>
          </h2>
        </div>
        <div className="space-y-4 p-4">
          {SCORES.map((score) => (
            <div key={score.label} className="space-y-2">
              <div className="flex flex-wrap justify-between gap-x-4">
                <span>{score.label}</span>
                <span className="font-medium">{score.note}</span>
              </div>
              <Progress value={score.value} className="h-2" aria-label={score.label} />
            </div>
          ))}
          <p className="text-sm text-muted-foreground">
            Ranges: 80-100 low risk, 60-79 moderate risk, below 60 needs closer clinical follow-up.
          </p>
          <p className="text-sm">
            These predictions are for informational purposes only and do not constitute a medical
            diagnosis. Please consult with your physician.
          </p>
        </div>
      </section>

      <section className="surface">
        <h2 className="flex flex-wrap items-center gap-2 border-b px-4 py-3 text-base font-semibold">
          Care recommendations
          <Badge variant="warning">Example</Badge>
        </h2>
        <ul className="divide-y">
          {RECOMMENDATIONS.map((item) => (
            <li
              key={item.title}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4"
            >
              <div className="min-w-0 basis-64 grow">
                <h3 className="text-base font-semibold">{item.title}</h3>
                <p className="text-muted-foreground">{item.detail}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {item.actions.map((action) => (
                  <Button
                    key={action}
                    size="sm"
                    variant="outline"
                    aria-label={`${action}: ${item.title}`}
                    onClick={() =>
                      toast.info(`${item.title} is an example. Nothing was booked or saved.`)
                    }
                  >
                    {action}
                  </Button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selected?.title}</DialogTitle>
            <DialogDescription>Example only. This is not your health data.</DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="space-y-3">
              <p>{selected.description}</p>
              <p>
                <span className="font-medium">Current value:</span> {selected.metric}
              </p>
              <p className="text-muted-foreground">
                This insight is informational and should be reviewed with your clinician for
                diagnosis or treatment decisions.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
