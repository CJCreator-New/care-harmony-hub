/** Staff messages on the live `messages` table: the one messaging feature of the app. */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DoctorMessagesPage from '@/pages/messaging/DoctorMessagesPage';
import { recordingSupabase, type Call } from '@/test/nurse/recordingSupabase';

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof recordingSupabase> }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    hospital: { id: 'h1' },
    user: { id: 'u-me' },
    profile: { id: 'p-me', first_name: 'Rohan', last_name: 'Iyer' },
    roles: ['receptionist'],
    primaryRole: 'receptionist',
  }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.current.client;
  },
}));

const message = (id: string, from: string, to: string, more: object = {}) => ({
  id,
  hospital_id: 'h1',
  sender_id: from,
  recipient_id: to,
  content: `text ${id}`,
  is_read: false,
  created_at: `2026-12-28T05:0${id}:00Z`,
  ...more,
});
let messages: object[];
let refuse: string | null;

beforeEach(() => {
  messages = [message('2', 'u-meena', 'u-me')];
  refuse = null;
  db.current = recordingSupabase((call: Call) => {
    if (call.operation !== 'select') {
      if (refuse === call.table) return { error: { message: 'offline' } };
      return { data: call.payload };
    }
    switch (call.table) {
      case 'messages':
        return { data: messages };
      case 'profiles':
        return {
          data: [
            { user_id: 'u-me', first_name: 'Rohan', last_name: 'Iyer' },
            { user_id: 'u-priya', first_name: 'Priya', last_name: 'Nair' },
          ],
        };
      case 'user_roles':
        return { data: [{ user_id: 'u-priya', role: 'pharmacist' }] };
      case 'patients':
        return {
          data: [{ user_id: 'u-meena', first_name: 'Meena', last_name: 'Rao', mrn: 'MRN-42' }],
        };
      default:
        return {};
    }
  });
});

const openPage = () => {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <DoctorMessagesPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return userEvent.setup();
};
const writeTo = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
  await waitFor(() => expect(screen.getByLabelText('Write to')).toBeEnabled());
  await user.click(screen.getByLabelText('Write to'));
  await user.click(await screen.findByRole('option', { name }));
};

describe('messages', () => {
  it('starts a conversation with a colleague, and gives them a notice', async () => {
    const user = openPage();
    await writeTo(user, /Priya Nair.*Pharmacist/);
    messages = [];
    await user.type(screen.getByLabelText('Your message'), 'Is the insulin in stock?{Enter}');

    await waitFor(() => expect(db.current.written('notifications')).toHaveLength(1));
    expect(db.current.written('messages')).toMatchObject([
      { sender_id: 'u-me', recipient_id: 'u-priya', content: 'Is the insulin in stock?' },
    ]);
    expect(db.current.written('notifications')).toMatchObject([
      { recipient_id: 'u-priya', type: 'message', action_url: '/messages' },
    ]);
    expect(db.current.refusedWrites()).toEqual([]);
    await waitFor(() => expect(screen.getByLabelText('Your message')).toHaveValue(''));
  });

  it('shows a patient by the name on their record, who has no staff profile', async () => {
    openPage();
    expect(await screen.findByRole('button', { name: /Meena Rao.*1 unread/ })).toBeInTheDocument();
  });

  it('keeps the text when it was not sent, and never carries it to another person', async () => {
    refuse = 'messages';
    const user = openPage();
    await writeTo(user, /Priya Nair/);
    await user.type(screen.getByLabelText('Your message'), 'For Priya only{Enter}');
    expect(await screen.findByText(/Not sent. Your message is still here/)).toBeInTheDocument();
    expect(screen.getByLabelText('Your message')).toHaveValue('For Priya only');

    await user.click(screen.getByRole('button', { name: /Meena Rao/ }));
    expect(screen.getByLabelText('Your message')).toHaveValue('');
    await writeTo(user, /Priya Nair/);
    expect(screen.getByLabelText('Your message')).toHaveValue('For Priya only');
  });

  it('marks what was opened as read', async () => {
    const user = openPage();
    await user.click(await screen.findByRole('button', { name: /Meena Rao/ }));
    const thread = screen.getByRole('region', { name: 'Conversation with Meena Rao' });
    expect(await within(thread).findByText('text 2')).toBeInTheDocument();
    await waitFor(() =>
      expect(db.current.written('messages', 'update')).toMatchObject([{ is_read: true }])
    );
  });
});
