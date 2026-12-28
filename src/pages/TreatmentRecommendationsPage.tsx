import { AIToolPage } from '@/components/ai/AIToolLayout';
import TreatmentRecommendationsEngine from '@/components/ai/TreatmentRecommendationsEngine';

export default function TreatmentRecommendationsPage() {
  return (
    <AIToolPage
      title="Treatment recommendations"
      description="Suggests treatments to consider for the diagnoses you enter."
      notice={{
        title: 'Clinical Decision Support Tool',
        body: (
          <>
            <p>
              <strong>This tool is designed to assist, not replace, clinical judgment.</strong> All
              AI-generated treatment recommendations should be reviewed and validated by qualified
              healthcare professionals.
            </p>
            <p>
              The system considers patient allergies, current medications, comorbidities, and
              evidence-based guidelines to provide comprehensive treatment planning.
            </p>
          </>
        ),
      }}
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
        {
          title: 'How data is handled',
          items: ['All patient data is encrypted and processed with full HIPAA compliance'],
        },
        {
          title: 'AI providers',
          items: ['OpenAI GPT-4 Turbo', 'Anthropic Claude 3', 'Google Vertex AI (future)'],
        },
      ]}
    >
      <TreatmentRecommendationsEngine />
    </AIToolPage>
  );
}
