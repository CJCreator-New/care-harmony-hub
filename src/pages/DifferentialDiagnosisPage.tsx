import { AIToolPage } from '@/components/ai/AIToolLayout';
import DifferentialDiagnosisEngine from '@/components/ai/DifferentialDiagnosisEngine';

export default function DifferentialDiagnosisPage() {
  return (
    <AIToolPage
      title="Differential diagnosis"
      description="Lists conditions to consider from the complaint and history you enter."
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
      ]}
    >
      <DifferentialDiagnosisEngine />
    </AIToolPage>
  );
}
