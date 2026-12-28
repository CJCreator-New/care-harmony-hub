/** The bell: a notice opens the work it is about, and arrives even when the live connection is down. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationsSystem } from '@/components/common/NotificationsSystem';
import { recordingSupabase } from '@/test/nurse/recordingSupabase';

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof recordingSupabase> }));
const auth = vi.hoisted(() => ({ user: { id: 'u-0' } }));
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.current.client;
  },
}));

const notice = (id: string, more: object = {}) => ({
  id,
  title: `Notice ${id}`,
  message: 'Check it.',
  type: 'task',
  priority: 'normal',
  is_read: false,
  action_url: '/workflow/discharge',
  created_at: `2026-12-28T05:0${id}:00Z`,
  ...more,
});
let rows: object[];
let client: QueryClient;
const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
const renderBell = () =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <NotificationsSystem />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>
  );

let person = 0;
beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { id: `u-${(person += 1)}` };
  rows = [notice('1')];
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  db.current = recordingSupabase((call) => (call.operation === 'select' ? { data: rows } : {}));
});

describe('the bell', () => {
  it('opens the work in one press and marks the notice as read', async () => {
    renderBell();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Notifications, 1 unread/ }));
    await user.click(screen.getByRole('button', { name: /Notice 1/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/workflow/discharge');
    await waitFor(() =>
      expect(db.current.written('notifications', 'update')).toMatchObject([{ is_read: true }])
    );
    expect(db.current.refusedWrites()).toEqual([]);
  });

  it('never follows an address outside the app', async () => {
    rows = [notice('1', { action_url: '//example.com/login' })];
    renderBell();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Notifications, 1 unread/ }));
    await user.click(screen.getByRole('button', { name: /Notice 1/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard');
  });

  it('announces only what is new, and keeps the error look for urgent notices', async () => {
    renderBell();
    await screen.findByRole('button', { name: /1 unread/ });
    expect(toast.info).not.toHaveBeenCalled();

    // No realtime event: this is the minute-by-minute read.
    rows = [notice('3', { priority: 'urgent' }), notice('2', { priority: 'high' }), notice('1')];
    await act(() => client.refetchQueries({ queryKey: ['notifications'] }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith('Notice 3', expect.anything());
    expect(toast.warning).toHaveBeenCalledWith('Notice 2', expect.anything());
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('says so when "read" was not saved', async () => {
    db.current.setReply((call) =>
      call.operation === 'select' ? { data: rows } : { error: { message: 'offline' } }
    );
    renderBell();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /1 unread/ }));
    await user.click(screen.getByRole('button', { name: 'Mark all read' }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Still marked as new', expect.anything())
    );
  });
});
