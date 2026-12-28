import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AISuggestionsPanel } from '@/components/consultations/AISuggestionsPanel';
import type { AIVisitDetails } from '@/hooks/useAIAssistance';

const h = vi.hoisted(() => ({ on: false, invoke: vi.fn() }));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ hospital: { id: 'h1' } }) }));
vi.mock('@/hooks/useActivityLog', () => ({ useActivityLog: () => ({ logActivity: vi.fn() }) }));
vi.mock('@/hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => ({ isEnabled: () => h.on, isLoading: false }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: h.invoke } },
}));

const visit = { chief_complaint: 'Fever' } as AIVisitDetails;
const suggestions = {
  urgent: ['Low blood pressure'],
  diagnoses: [
    { name: 'Dengue fever', icd10: 'A90', icd10_description: 'Dengue fever', why: 'Fever.' },
    { name: 'Rare thing', icd10: '', icd10_description: '', why: 'Rash.' },
  ],
  questions: ['Any bleeding?'],
  tests: [{ name: 'Platelet count', why: 'Falls in dengue.' }],
};

function show(onAddDiagnosis = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AISuggestionsPanel
        consultationId="c1"
        getVisit={() => visit}
        addedCodes={[]}
        onAddDiagnosis={onAddDiagnosis}
      />
    </QueryClientProvider>
  );
  return onAddDiagnosis;
}

async function ask() {
  await userEvent.click(screen.getByRole('button', { name: /AI suggestions/ }));
  await userEvent.click(screen.getByRole('checkbox', { name: /patient has agreed/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Get suggestions' }));
}

beforeEach(() => {
  h.on = false;
  h.invoke.mockReset();
});

describe('AISuggestionsPanel', () => {
  it('is not there at all when the hospital has AI off', () => {
    show();
    expect(screen.queryByText(/AI/)).not.toBeInTheDocument();
  });

  it('starts closed, and sends nothing until the patient has agreed', async () => {
    h.on = true;
    show();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /AI suggestions/ }));
    expect(screen.getByRole('button', { name: 'Get suggestions' })).toBeDisabled();
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('adds a diagnosis only when the doctor presses the button, and only with a known code', async () => {
    h.on = true;
    h.invoke.mockResolvedValue({ data: { suggestions }, error: null });
    const onAdd = show();
    await ask();
    expect(await screen.findByText('Dengue fever')).toBeInTheDocument();
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getAllByRole('button', { name: /Add as differential/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /Add as differential/ }));
    expect(onAdd).toHaveBeenCalledWith(suggestions.diagnoses[0]);
  });

  it('says what is wrong when the service is not connected', async () => {
    h.on = true;
    h.invoke.mockResolvedValue({
      data: null,
      error: { context: { json: async () => ({ code: 'not_set_up' }) } },
    });
    show();
    await ask();
    expect(await screen.findByText(/not connected yet/)).toBeInTheDocument();
  });
});
