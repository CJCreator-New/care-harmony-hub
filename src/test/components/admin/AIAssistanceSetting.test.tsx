import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AIAssistanceSetting } from '@/components/admin/AIAssistanceSetting';

const h = vi.hoisted(() => ({
  rows: [] as { flag_name: string; enabled: boolean }[],
  upsert: vi.fn(),
  log: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ hospital: { id: 'h1' } }) }));
vi.mock('@/hooks/useActivityLog', () => ({ useActivityLog: () => ({ logActivity: h.log }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: async () => ({ data: h.rows, error: null }) }),
      upsert: h.upsert,
    }),
  },
}));

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AIAssistanceSetting />
    </QueryClientProvider>
  );
const findSwitch = async () => {
  const control = screen.getByRole('switch', { name: /AI suggestions/ });
  await waitFor(() => expect(control).toBeEnabled());
  return control;
};

beforeEach(() => {
  h.rows = [];
  h.upsert.mockReset().mockResolvedValue({ error: null });
  h.log.mockReset();
});

describe('AIAssistanceSetting', () => {
  it('is off for a hospital that has never chosen', async () => {
    show();
    expect(await findSwitch()).not.toBeChecked();
  });

  it('asks before turning on, saves nothing on cancel, and logs the change', async () => {
    show();
    await userEvent.click(await findSwitch());
    await userEvent.click(screen.getByRole('button', { name: 'Keep it off' }));
    expect(h.upsert).not.toHaveBeenCalled();

    await userEvent.click(await findSwitch());
    await userEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    await waitFor(() => expect(h.log).toHaveBeenCalled());
    expect(h.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ hospital_id: 'h1', flag_name: 'ai_assistance', enabled: true }),
      expect.anything()
    );
  });

  it('turns off in one press', async () => {
    h.rows = [{ flag_name: 'ai_assistance', enabled: true }];
    show();
    const control = await findSwitch();
    await waitFor(() => expect(control).toBeChecked());
    await userEvent.click(control);
    await waitFor(() =>
      expect(h.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ enabled: false }),
        expect.anything()
      )
    );
  });
});
