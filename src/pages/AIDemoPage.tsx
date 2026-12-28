import AIDemoComponent from '@/components/ai/AIDemoComponent';
import { AIToolPage } from '@/components/ai/AIToolLayout';

export default function AIDemoPage() {
  return (
    <AIToolPage
      title="AI Clinical Assistant Demo"
      description="HIPAA-compliant AI assistance for clinical decision support"
      notice={{
        title: 'Demo Environment Notice',
        variant: 'warning',
        body: (
          <>
            <p>
              <strong>This is a demonstration environment.</strong> The AI responses shown are
              simulated for educational purposes and should not be used for actual clinical
              decisions.
            </p>
            <p>
              In production, this system would integrate with real AI providers (OpenAI, Anthropic,
              etc.) while maintaining full HIPAA compliance through our security framework.
            </p>
          </>
        ),
      }}
      about={[
        {
          title: 'How data is protected',
          items: [
            'All data is encrypted and PHI is automatically sanitized before AI processing.',
            'Patient data is encrypted using AES-GCM with unique keys per session.',
            'Every AI operation is logged with compliance status and data retention policies.',
            'Continuous compliance monitoring with automatic alerts for policy violations.',
          ],
        },
        {
          title: 'What it can do',
          items: [
            'Suggest diagnoses to consider',
            'Draft a treatment plan',
            'Review medications for interactions and safety',
            'Summarize clinical data',
          ],
        },
      ]}
    >
      <AIDemoComponent />
    </AIToolPage>
  );
}
