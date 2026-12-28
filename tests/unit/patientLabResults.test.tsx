/** The patient's own results: the range is the one for this patient on the day of the test. */
import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import PatientLabResultsPage from '@/pages/patient/PatientLabResultsPage';

const own = vi.hoisted(() => ({ profile: {} as Record<string, unknown> }));

vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/lib/hooks/patients', () => ({
  usePatientProfile: () => ({ profile: own.profile, loading: false, error: null }),
  usePatientLabResults: () => ({
    labResults: [
      {
        id: 'o1',
        test_name: 'Complete Blood Count (CBC)',
        status: 'completed',
        ordered_at: '2026-03-17T04:00:00Z',
        completed_at: '2026-03-17T06:00:00Z',
        results: { rawValues: { hgb: 12.5 } },
      },
    ],
    loading: false,
    error: null,
  }),
}));

const openFor = (date_of_birth: string, gender: string) => {
  own.profile = { date_of_birth, gender };
  render(
    <MemoryRouter>
      <PatientLabResultsPage />
    </MemoryRouter>
  );
};

describe('my lab results', () => {
  it('judges the same haemoglobin by the range for a woman and for a man', () => {
    openFor('1980-01-01', 'female');
    expect(screen.getByText('Within range')).toBeInTheDocument();
  });

  it('marks it for a man', () => {
    openFor('1980-01-01', 'male');
    expect(screen.getByText('Outside range')).toBeInTheDocument();
  });

  it("gives no verdict on a child's value", () => {
    openFor('2019-01-01', 'female');
    expect(screen.getByText(/12.5/)).toBeInTheDocument();
    expect(screen.queryByText(/range$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Reference range/)).not.toBeInTheDocument();
  });
});
