import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';

import PharmacistDashboard from '@/components/pharmacist/PharmacistDashboard';
import { usePrescriptionStats } from '@/lib/hooks/pharmacy';
import { render } from '@/test/test-utils';

vi.mock('@/lib/hooks/pharmacy', () => ({ usePrescriptionStats: vi.fn() }));
vi.mock('@/components/pharmacist/PrescriptionQueue', () => ({ PrescriptionQueue: () => null }));
vi.mock('@/components/pharmacist/RefillRequests', () => ({ RefillRequests: () => null }));
vi.mock('@/components/workflow/TaskList', () => ({ TaskList: () => null }));

const setStats = (more: object) =>
  vi.mocked(usePrescriptionStats).mockReturnValue({
    data: undefined,
    isError: false,
    ...more,
  } as unknown as ReturnType<typeof usePrescriptionStats>);

describe('PharmacistDashboard data states', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ['failed', { isError: true }, 'Prescription counts unavailable'],
    ['loading', {}, 'Counting prescriptions'],
    [
      'loaded, a real zero included',
      { data: { toCheck: 4, toDispense: 0, dispensedToday: 2 } },
      '4 to check, 0 to dispense, 2 dispensed today',
    ],
  ])('says what is known when the counts are %s', (_state, stats, text) => {
    setStats(stats);
    render(<PharmacistDashboard />);
    expect(screen.getByText(text)).toBeVisible();
  });
});
