import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { recordingSupabase, type Reply } from './recordingSupabase';

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.client;
  },
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    profile: { id: 'nurse-1', user_id: 'u-1' },
    hospital: { id: 'h-1' },
    primaryRole: 'nurse',
  }),
}));

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { NurseTaskPanel } from '@/components/nurse/NurseTaskPanel';

let fake: ReturnType<typeof recordingSupabase>;
let insertReply: Reply;
beforeEach(() => {
  insertReply = {};
  fake = recordingSupabase((call) => (call.operation === 'insert' ? insertReply : undefined));
  db.client = fake.client;
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <NurseTaskPanel />
      </MemoryRouter>
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Add my own task' }));
  fireEvent.change(screen.getByLabelText(/What to do/), { target: { value: ' Repeat sugar ' } });
});
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Add task' }));

it('saves the task with live columns: no `context`, and no empty text as a date', async () => {
  add();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(fake.written('task_assignments')).toMatchObject([
    {
      title: 'Repeat sugar',
      assigned_to: 'nurse-1',
      assigned_by: 'nurse-1',
      hospital_id: 'h-1',
      due_date: null,
    },
  ]);
  expect(fake.refusedWrites()).toEqual([]);
});

it('saves the due time as the local time that was typed', async () => {
  fireEvent.change(screen.getByLabelText(/When/), { target: { value: '2026-12-28T14:30' } });
  add();
  await waitFor(() => expect(fake.written('task_assignments')).toHaveLength(1));
  expect(fake.written('task_assignments')[0].due_date).toBe(
    new Date(2026, 11, 28, 14, 30).toISOString()
  );
});

it('keeps the text and says so when the save fails', async () => {
  insertReply = { error: { message: 'down' } };
  add();
  expect(await screen.findByText(/^Not saved/)).toBeInTheDocument();
  expect(screen.getByLabelText(/What to do/)).toHaveValue(' Repeat sugar ');
});
