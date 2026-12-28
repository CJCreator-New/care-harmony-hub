import React from 'react';
import { AIToolPage } from '@/components/ai/AIToolLayout';
import { ResourceUtilizationOptimizationEngine } from '@/components/ai/ResourceUtilizationOptimizationEngine';

const ResourceUtilizationOptimizationPage: React.FC = () => {
  return (
    <AIToolPage
      title="Resource utilization optimization"
      description="Suggests how to use beds, staff and equipment better."
      about={[
        {
          title: 'Recommended actions',
          items: [
            'Start with pilot departments (Emergency, ICU)',
            'Implement gradual changes with monitoring',
            'Train staff on new workflows',
            'Establish feedback loops for continuous improvement',
            'Monitor key performance indicators',
          ],
        },
      ]}
    >
      <ResourceUtilizationOptimizationEngine />
    </AIToolPage>
  );
};

export default ResourceUtilizationOptimizationPage;
