import { AIToolPage } from '@/components/ai/AIToolLayout';
import PredictiveAnalyticsEngine from '@/components/ai/PredictiveAnalyticsEngine';

export default function PredictiveAnalyticsPage() {
  return (
    <AIToolPage
      title="Predictive analytics"
      description="Estimates how likely a patient is to be readmitted, and why."
      about={[
        {
          title: 'What it looks at',
          items: [
            'Demographics and clinical history',
            'Vital signs and laboratory results',
            'Medication history and comorbidities',
            'Socioeconomic and support factors',
          ],
        },
      ]}
    >
      <PredictiveAnalyticsEngine />
    </AIToolPage>
  );
}
