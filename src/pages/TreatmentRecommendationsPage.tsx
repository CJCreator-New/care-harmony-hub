import { AIToolPage } from '@/components/ai/AIToolLayout';
import TreatmentRecommendationsEngine from '@/components/ai/TreatmentRecommendationsEngine';

export default function TreatmentRecommendationsPage() {
  return (
    <AIToolPage
      title="Treatment recommendations"
      description="Suggests treatments to consider for the diagnoses you enter."
      about={[
        {
          title: 'What you get',
          items: [
            'Pharmacological, non-pharmacological, lifestyle and monitoring options',
            'High, medium or low priority for each',
            'Evidence level from A to D',
            'Contraindications, monitoring and follow-up',
          ],
        },
      ]}
    >
      <TreatmentRecommendationsEngine />
    </AIToolPage>
  );
}
