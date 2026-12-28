import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DepartmentManagement } from '@/components/admin/DepartmentManagement';
import { ResourceManagement } from '@/components/admin/ResourceManagement';
import { render } from '@/test/test-utils';
import { schemaProblems } from '../../../../tests/support/schema';

const db = vi.hoisted(() => ({
  rows: [] as object[],
  changed: [] as object[],
  error: null as object | null,
  writes: [] as { table: string; kind: 'insert' | 'update'; payload: Record<string, unknown> }[],
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }), toast }));
vi.mock('@/hooks/useActivityLog', () => ({ useActivityLog: () => ({ logActivity: vi.fn() }) }));
vi.mock('@/contexts/AuthContext', () => {
  const auth = { hospital: { id: 'h1' }, user: { id: 'auth-1' } };
  return { useAuth: () => auth };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      let writes = false;
      const query: Record<string, unknown> = {
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(
            writes
              ? { data: db.error ? null : db.changed, error: db.error }
              : { data: db.rows, error: null }
          ).then(resolve),
      };
      for (const kind of ['insert', 'update'] as const) {
        query[kind] = (payload: Record<string, unknown>) => {
          writes = true;
          db.writes.push({ table, kind, payload });
          return query;
        };
      }
      for (const method of ['select', 'eq', 'order']) query[method] = () => query;
      return query;
    },
  },
}));

const valid = () =>
  db.writes.flatMap(({ table, kind, payload }) => schemaProblems(table, payload, kind));

beforeEach(() => {
  toast.mockReset();
  Object.assign(db, { rows: [], changed: [{ id: 'x' }], error: null, writes: [] });
  Element.prototype.scrollIntoView = vi.fn();
});

describe('DepartmentManagement', () => {
  const ward = { id: 'd1', name: 'Ward A', code: null, description: null, is_active: true };

  it('adds a department with columns the database has', async () => {
    render(<DepartmentManagement />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add department' }));
    fireEvent.change(await screen.findByLabelText(/^Department name/), {
      target: { value: 'Cardiology' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: /^(Add|Create|Save)/ }).at(-1)!);
    await waitFor(() => expect(db.writes).toHaveLength(1));
    expect(db.writes[0]).toMatchObject({ table: 'departments', kind: 'insert' });
    expect(valid()).toEqual([]);
  });

  it('keeps the form open and says so when the change was refused without an error', async () => {
    db.rows = [ward];
    db.changed = [];
    render(<DepartmentManagement />);
    await screen.findByText('Ward A');
    fireEvent.click(screen.getByRole('button', { name: /^Edit/ }));
    fireEvent.change(await screen.findByLabelText(/^Department name/), {
      target: { value: 'Ward B' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: /^(Save|Update)/ }).at(-1)!);
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Could not save the department' })
      )
    );
    expect(screen.getByLabelText(/^Department name/)).toHaveValue('Ward B');
    expect(valid()).toEqual([]);
  });
});

describe('ResourceManagement', () => {
  it('adds a bed with columns the database has, and keeps the form when it fails', async () => {
    db.error = { message: 'down' };
    render(<ResourceManagement />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add resource' }));
    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: 'Bed 101' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add resource' }).at(-1)!);
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Could not add the resource' })
      )
    );
    expect(screen.getByLabelText(/^Name/)).toHaveValue('Bed 101');
    expect(db.writes[0]).toMatchObject({ table: 'hospital_resources', kind: 'insert' });
    expect(valid()).toEqual([]);
  });

  it('says when a new status was not saved', async () => {
    db.rows = [{ id: 'r1', resource_type: 'bed', name: 'Bed 101', status: 'available' }];
    db.changed = [];
    render(<ResourceManagement />);
    fireEvent.keyDown(await screen.findByRole('combobox', { name: 'Status of Bed 101' }), {
      key: 'Enter',
    });
    fireEvent.click(await screen.findByRole('option', { name: 'Maintenance' }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Could not save the status' })
      )
    );
    expect(db.writes[0].payload).toEqual({ status: 'maintenance' });
    expect(valid()).toEqual([]);
  });
});
