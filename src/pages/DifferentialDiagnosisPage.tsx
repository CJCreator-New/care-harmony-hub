import { AIToolPage } from '@/components/ai/AIToolLayout';
import DifferentialDiagnosisEngine from '@/components/ai/DifferentialDiagnosisEngine';

export default function DifferentialDiagnosisPage() {
  return (
    <AIToolPage
      title="Differential diagnosis"
      description="Lists conditions to consider from the complaint and history you enter."
      notice={{
        title: 'Clinical Decision Support Tool',
        body: (
          <>
            <p>
              <strong>This tool is designed to assist, not replace, clinical judgment.</strong> All
              AI-generated diagnoses and recommendations should be reviewed and validated by
              qualified healthcare professionals.
            </p>
            <p>
              The system provides evidence-based suggestions but cannot account for all individual
              patient factors or the latest clinical research.
            </p>
          </>
        ),
      }}
      about={[
        {
          title: 'What you get',
          items: [
            'Up to five conditions, with the reasoning for each',
            'Urgency: routine, urgent or emergent',
            'Diagnostic and treatment steps to consider',
            'References, when the model gives any',
          ],
        },
        {
          title: 'How data is handled',
          items: [
            'Patient identifiers are removed before processing',
            'All patient data is encrypted and processed with full HIPAA compliance',
          ],
        },
        {
          title: 'Supported AI providers',
          items: ['OpenAI GPT-4 Turbo', 'Anthropic Claude 3', 'Google Vertex AI (future)'],
        },
      ]}
    >
      <DifferentialDiagnosisEngine />
    </AIToolPage>
  );
}
