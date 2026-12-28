import React from 'react';
import { AIToolPage } from '@/components/ai/AIToolLayout';
import { LengthOfStayForecastingEngine } from '@/components/ai/LengthOfStayForecastingEngine';

const LengthOfStayForecastingPage: React.FC = () => {
  return (
    <AIToolPage
      title="Length of stay forecasting"
      description="Estimates how many days a patient is likely to stay."
      about={[
        {
          title: 'What it looks at',
          items: [
            'Age, gender, comorbidities and admission diagnosis',
            'Surgical procedures and vital sign trends',
            'Insurance, social support, transport and housing',
            'Bed availability, staffing and season',
          ],
        },
      ]}
    >
      <LengthOfStayForecastingEngine />
    </AIToolPage>
  );
};

export default LengthOfStayForecastingPage;
