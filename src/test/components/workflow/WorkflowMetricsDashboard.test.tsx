import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkflowMetricsDashboard } from '@/components/workflow/WorkflowMetricsDashboard';
import { useBottleneckDetection } from '@/hooks/useBottleneckDetection';
import { useWorkflowMetrics, useWorkflowStages } from '@/hooks/useWorkflowMetrics';

vi.mock('@/hooks/useWorkflowMetrics', () => ({
  useWorkflowMetrics: vi.fn(),
  useWorkflowStages: vi.fn(),
}));
vi.mock('@/hooks/useBottleneckDetection', () => ({ useBottleneckDetection: vi.fn() }));

const metrics = {
  checkInToNurse: 0,
  labTurnaround: 0,
  patientThroughput: 4,
  noShowRate: 5,
  timedRecords: { checkInToNurse: 3, labTurnaround: 0 },
};

const setMetrics = (value: object) =>
  vi
    .mocked(useWorkflowMetrics)
    .mockReturnValue({ isLoading: false, isError: false, refetch: vi.fn(), ...value } as never);

describe('WorkflowMetricsDashboard', () => {
  beforeEach(() => {
    vi.mocked(useBottleneckDetection).mockReturnValue({ data: [], isError: false } as never);
    vi.mocked(useWorkflowStages).mockReturnValue([
      { stage: 'Check-in to Nurse', avgTime: 0, target: 10, status: 'good', timedRecords: 3 },
      { stage: 'Lab Turnaround', avgTime: 0, target: 60, status: 'good', timedRecords: 0 },
    ]);
  });

  it('shows a real average of 0 with its status, and no status when nothing was timed', () => {
    setMetrics({ data: metrics });
    render(<WorkflowMetricsDashboard />);
    const [checkIn, lab] = screen.getAllByRole('listitem');

    expect(checkIn).toHaveTextContent('0.0 min, target 10 min');
    expect(within(checkIn).getByText('Within target')).toBeInTheDocument();
    expect(lab).toHaveTextContent('No times recorded, target 60 min');
    expect(within(lab).queryByText('Within target')).not.toBeInTheDocument();
  });

  it('shows an error instead of times when the read failed', () => {
    setMetrics({ data: undefined, isError: true });
    render(<WorkflowMetricsDashboard />);

    expect(screen.getByText('Could not load workflow times.')).toBeInTheDocument();
    expect(screen.queryByText(/0\.0/)).not.toBeInTheDocument();
    expect(screen.queryByText('Within target')).not.toBeInTheDocument();
  });
});
