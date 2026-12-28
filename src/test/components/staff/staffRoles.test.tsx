import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { schemaProblems } from '../../../../tests/support/schema';
import { changeStaffRoles, type StaffMember } from '@/components/staff/staffRoles';
import { EditStaffModal } from '@/components/staff/EditStaffModal';
import { StaffInviteModal } from '@/components/staff/StaffInviteModal';
import type { UserRole } from '@/types/auth';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  user_roles: [] as Record<string, unknown>[],
  profiles: [] as Record<string, unknown>[],
  writes: [] as { table: string; kind: string; payload?: unknown; removed?: unknown[] }[],
  failReads: false,
  /** Rows that the access rules let the admin delete. */
  mayDelete: (_row: Record<string, unknown>) => true,
}));

/** Enough of PostgREST to hold rows: filters, count, insert, and a delete that can be refused. */
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: 'user_roles' | 'profiles') => {
      let match = (_row: Row) => true;
      let kind = 'select';
      let payload: unknown;
      let head = false;
      const and = (test: (row: Row) => boolean) => {
        const before = match;
        match = (row) => before(row) && test(row);
        return query;
      };
      const run = () => {
        if (kind === 'insert') {
          const rows = payload as Row[];
          db.writes.push({ table, kind, payload });
          db[table].push(...rows.map((row, i) => ({ id: `new-${i}`, ...row })));
          return { data: null, error: null };
        }
        if (kind === 'delete') {
          const gone = db[table].filter((row) => match(row) && db.mayDelete(row));
          db[table] = db[table].filter((row) => !gone.includes(row));
          db.writes.push({ table, kind, removed: gone.map((row) => row.role) });
          return { data: gone.map(({ id }) => ({ id })), error: null };
        }
        if (db.failReads) return { data: null, count: null, error: { message: 'down' } };
        const rows = db[table].filter(match);
        return head ? { data: null, count: rows.length, error: null } : { data: rows, error: null };
      };
      const query = {
        select: (_columns: string, options?: { head?: boolean }) => {
          head = options?.head ?? false;
          return query;
        },
        insert: (rows: unknown) => {
          kind = 'insert';
          payload = rows;
          return query;
        },
        delete: () => {
          kind = 'delete';
          return query;
        },
        eq: (column: string, value: unknown) => and((row) => row[column] === value),
        neq: (column: string, value: unknown) => and((row) => row[column] !== value),
        in: (column: string, values: unknown[]) => and((row) => values.includes(row[column])),
        limit: () => query,
        maybeSingle: async () => {
          const { data, error } = run() as { data: Row[] | null; error: unknown };
          return { data: data?.[0] ?? null, error };
        },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
      };
      return query;
    },
  },
}));

const recordActivity = vi.hoisted(() => vi.fn(async (_entry: Record<string, unknown>) => 'saved'));
vi.mock('@/utils/auditLogQueue', () => ({ recordActivity }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'boss' }, profile: { id: 'p-boss', hospital_id: 'h1' } }),
}));
const createInvitation = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useStaffInvitations', () => ({
  useStaffInvitations: () => ({ createInvitation }),
}));

const role = (user_id: string, name: UserRole, hospital_id = 'h1') => ({
  id: `${user_id}-${name}-${hospital_id}`,
  user_id,
  role: name,
  hospital_id,
});
const rolesOf = (userId: string) =>
  db.user_roles.filter((row) => row.user_id === userId).map((row) => row.role);
const change = (userId: string, wanted: UserRole[]) =>
  changeStaffRoles({
    hospitalId: 'h1',
    actorId: 'boss',
    userId,
    wanted,
    action: 'staff_role_change',
  });

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.clearAllMocks();
  Object.assign(db, { writes: [], profiles: [], failReads: false, mayDelete: () => true });
  db.user_roles = [role('boss', 'admin'), role('nina', 'nurse')];
});

describe('changing staff roles', () => {
  it('adds and removes, and logs who changed what', async () => {
    await change('nina', ['receptionist']);
    expect(rolesOf('nina')).toEqual(['receptionist']);

    const insert = db.writes.find((write) => write.kind === 'insert');
    expect(schemaProblems('user_roles', (insert?.payload as Row[])[0], 'insert')).toEqual([]);

    const entry = recordActivity.mock.calls[0][0];
    expect(schemaProblems('activity_logs', entry, 'insert')).toEqual([]);
    expect(entry).toMatchObject({
      user_id: 'boss',
      entity_id: 'nina',
      old_values: { roles: ['nurse'] },
      new_values: { roles: ['receptionist'] },
    });
  });

  it('leaves the roles of another hospital, and a patient role, alone', async () => {
    db.user_roles.push(role('nina', 'doctor', 'h2'), role('nina', 'patient'));
    await change('nina', ['nurse', 'pharmacist']);
    expect(rolesOf('nina')).toEqual(['nurse', 'doctor', 'patient', 'pharmacist']);
  });

  it('refuses to remove the last Admin, even if another hospital has one', async () => {
    db.user_roles.push(role('other', 'admin', 'h2'));
    await expect(change('boss', ['doctor'])).rejects.toThrow('This is the only administrator');
    expect(db.writes).toEqual([]);

    db.user_roles.push(role('nina', 'admin'));
    await change('boss', ['doctor']);
    expect(rolesOf('boss')).toEqual(['doctor']);
  });

  it('changes nothing when the current roles cannot be read', async () => {
    db.failReads = true;
    await expect(change('nina', ['doctor'])).rejects.toThrow('could not be read');
    expect(db.writes).toEqual([]);
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it('says so when the database refused part of it, and logs only what happened', async () => {
    db.mayDelete = () => false;
    await expect(change('nina', ['doctor'])).rejects.toThrow('Only some of the roles');
    expect(recordActivity.mock.calls[0][0]).toMatchObject({
      details: { added: ['doctor'], removed: [] },
      new_values: { roles: ['nurse', 'doctor'] },
    });
  });
});

describe('EditStaffModal', () => {
  it('keeps the form open with the reason when the change is refused', async () => {
    const onOpenChange = vi.fn();
    const staff = {
      id: 'p-boss',
      user_id: 'boss',
      first_name: 'Asha',
      last_name: 'Rao',
      email: 'asha@example.org',
      roles: ['admin'],
    } as unknown as StaffMember;
    render(<EditStaffModal open staff={staff} onOpenChange={onOpenChange} onSuccess={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Save roles' })).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox', { name: /^Admin/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /^Doctor/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save roles' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This is the only administrator');
    expect(screen.getByRole('checkbox', { name: /^Doctor/ })).toBeChecked();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe('StaffInviteModal', () => {
  const invite = (email: string) => {
    render(<StaffInviteModal open onOpenChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } });
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Role' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('option', { name: 'Nurse' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create join link' }));
  };

  it('shows the link to copy, and says that no email is sent', async () => {
    createInvitation.mockResolvedValue({
      data: { id: 'i1', token: 'tok-1', expires_at: '2026-03-24T09:00:00Z' },
      error: null,
    });
    const writeText = vi.fn(async (_text: string) => undefined);
    vi.stubGlobal('navigator', Object.assign(navigator, { clipboard: { writeText } }));
    invite(' New.Nurse@Example.org ');

    expect(await screen.findByLabelText('Join link')).toHaveValue(
      `${window.location.origin}/hospital/join/tok-1`
    );
    expect(createInvitation).toHaveBeenCalledWith({
      email: 'new.nurse@example.org',
      role: 'nurse',
    });
    expect(screen.getByRole('dialog')).toHaveTextContent('No email is sent');
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('tok-1')));
    expect(schemaProblems('activity_logs', recordActivity.mock.calls[0][0], 'insert')).toEqual([]);
  });

  it('gives access back at once to someone who had it before: a link would fail', async () => {
    db.profiles = [
      {
        user_id: 'ravi',
        first_name: 'Ravi',
        last_name: 'Kumar',
        email: 'ravi@example.org',
        hospital_id: 'h1',
      },
    ];
    invite('ravi@example.org');
    expect(await screen.findByText('Ravi Kumar has access again')).toBeInTheDocument();
    expect(rolesOf('ravi')).toEqual(['nurse']);
    expect(createInvitation).not.toHaveBeenCalled();
  });

  it('keeps the form when the email could not be checked', async () => {
    db.failReads = true;
    invite('ravi@example.org');
    expect(await screen.findByText(/Nothing was saved/)).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveValue('ravi@example.org');
    expect(createInvitation).not.toHaveBeenCalled();
  });
});
