import { AIToolPage } from '@/components/ai/AIToolLayout';
import TreatmentPlanOptimizationEngine from '@/components/ai/TreatmentPlanOptimizationEngine';

export default function TreatmentPlanOptimizationPage() {
  return (
    <AIToolPage
      title="Treatment plan optimization"
      description="Suggests changes to a treatment plan and predicts what they would do."
      about={[
        {
          title: 'What it weighs',
          items: [
            'Efficacy, safety, cost and adherence, for this patient',
            'Age, comorbidities, socioeconomic factors and support at home',
            'Clinical guidelines',
          ],
        },
        {
          title: 'What it predicts',
          items: [
            'Success and complication rates',
            'Length of stay and quality of life',
            'Cost compared with the current plan',
          ],
        },
      ]}
    >
      <TreatmentPlanOptimizationEngine />
    </AIToolPage>
  );
}
