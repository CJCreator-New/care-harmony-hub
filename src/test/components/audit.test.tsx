import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DataExportTool } from '@/components/audit/DataExportTool';
import { AuditLogViewer } from '@/pages/admin/AuditLogViewer';
import { Pagination } from '@/components/ui/pagination';
import { render } from '@/test/test-utils';
import { schemaProblems } from '../../../tests/support/schema';

type Call = [string, ...unknown[]];
const db = vi.hoisted(() => ({
  rows: {} as Record<string, object[]>,
  failFrom: Infinity,
  insertError: null as object | null,
  inserted: [] as Record<string, unknown>[],
  reads: [] as { table: string; calls: [string, ...unknown[]][] }[],
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const calls: [string, ...unknown[]][] = [];
      const answer = () => {
        const all = db.rows[table] ?? [];
        const [, from, to] = (calls.find(([name]) => name === 'range') ?? []) as number[];
        return from >= db.failFrom
          ? { data: null, count: null, error: { message: 'down' } }
          : { data: all.slice(from ?? 0, (to ?? 999) + 1), count: all.length, error: null };
      };
      const query: object = new Proxy(
        {},
        {
          get: (_target, method: string) =>
            method === 'then'
              ? (resolve: (value: unknown) => unknown) => Promise.resolve(answer()).then(resolve)
              : (...args: unknown[]) => {
                  if (method === 'insert') {
                    db.inserted.push(args[0] as Record<string, unknown>);
                    return Promise.resolve({ error: db.insertError, status: 201 });
                  }
                  if (calls.length === 0) db.reads.push({ table, calls });
                  calls.push([method, ...args]);
                  return query;
                },
        }
      );
      return query;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => {
  const auth = {
    user: { id: 'auth-1' },
    hospital: { id: 'h1', name: 'City Hospital' },
    roles: ['admin'],
    primaryRole: 'admin',
  };
  return { useAuth: () => auth };
});

let file: Blob | null;
/** jsdom's Blob has no `text()`. */
const fileText = () =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(file!);
  });
const entry = (id: string, more = {}) => ({
  id,
  created_at: '2026-04-18T04:30:00Z',
  user_id: 'auth-2',
  action_type: 'patient_create',
  entity_type: 'patient',
  entity_id: 'patient-789',
  details: { note: 'Says "hello", twice' },
  old_values: null,
  new_values: null,
  severity: 'info',
  ip_address: null,
  user: { first_name: 'Jane', last_name: 'Smith', email: 'jane@example.org' },
  ...more,
});
const pageCalls = (): Call[] =>
  db.reads
    .filter(({ table, calls }) => table === 'activity_logs' && String(calls[0][1]).startsWith('*'))
    .at(-1)!.calls;

beforeEach(() => {
  Object.assign(db, {
    rows: { activity_logs: [entry('a')], profiles: [] },
    failFrom: Infinity,
    insertError: null,
    inserted: [],
    reads: [],
  });
  file = null;
  // jsdom has no layout, and Radix Select scrolls to the chosen item.
  Element.prototype.scrollIntoView = vi.fn();
  let blob: Blob;
  URL.createObjectURL = vi.fn((value: Blob) => {
    blob = value;
    return 'blob:x';
  }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
    file = blob;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('AuditLogViewer', () => {
  it('reads from the start of the first day to the end of the last day, by the local clock', async () => {
    render(<AuditLogViewer />);
    await screen.findByText('Jane Smith');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-04-17' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-04-18' } });

    await waitFor(() => {
      const calls = pageCalls();
      expect(calls).toContainEqual([
        'gte',
        'created_at',
        new Date(2026, 3, 17, 0, 0, 0).toISOString(),
      ]);
      expect(calls).toContainEqual([
        'lt',
        'created_at',
        new Date(2026, 3, 19, 0, 0, 0).toISOString(),
      ]);
    });
  });

  it('keeps the search when a date is chosen, and searches without signs', async () => {
    render(<AuditLogViewer />);
    await screen.findByText('Jane Smith');
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'Patient, (create)' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-04-18' } });
    await waitFor(() => {
      const calls = pageCalls();
      expect(calls).toContainEqual([
        'or',
        'action_type.ilike.%Patient%create%,entity_type.ilike.%Patient%create%',
      ]);
      expect(calls.some(([name]) => name === 'lt')).toBe(true);
    });
  });

  it('exports every matching entry with the name on the screen, and records the export', async () => {
    db.rows.activity_logs = [
      entry('first', { action_type: '=HYPERLINK("http://x")' }),
      ...Array.from({ length: 1200 }, (_, i) => entry(`e${i}`)),
    ];
    render(<AuditLogViewer />);
    expect(await screen.findByText('1201 entries')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Export all entries' }));
    expect(await screen.findByRole('status')).toHaveTextContent('1201 entries exported');

    const lines = (await fileText()).split('\r\n');
    expect(lines).toHaveLength(1202);
    expect(lines[1]).toContain('"Jane Smith","jane@example.org"');
    expect(lines[1]).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(lines[2]).toContain('"{""note"":""Says \\""hello\\"", twice""}"');
    expect(db.inserted).toHaveLength(1);
    expect(db.inserted[0]).toMatchObject({
      user_id: 'auth-1',
      hospital_id: 'h1',
      action_type: 'data_export',
      details: { recordCount: 1201 },
    });
    expect(schemaProblems('activity_logs', db.inserted[0], 'insert')).toEqual([]);
  });

  it('makes no file when a later page fails', async () => {
    db.rows.activity_logs = Array.from({ length: 1200 }, (_, i) => entry(`e${i}`));
    db.failFrom = 1000;
    render(<AuditLogViewer />);
    await screen.findByText('1200 entries');
    fireEvent.click(screen.getByRole('button', { name: 'Export all entries' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no file was made');
    expect(file).toBeNull();
    expect(db.inserted).toEqual([]);
  });

  it('shows an error and no table when the log cannot be read', async () => {
    db.failFrom = 0;
    render(<AuditLogViewer />);
    expect(await screen.findByText('Could not load the audit log.')).toBeInTheDocument();
    expect(screen.queryByText('No audit entries yet')).toBeNull();
    expect(screen.getByRole('button', { name: 'Export all entries' })).toBeDisabled();
  });
});

describe('DataExportTool', () => {
  const choosePatients = async () => {
    render(<DataExportTool />);
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Records' }), { key: 'Enter' });
    fireEvent.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: 'Patient records' })
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export records' }));
    });
  };

  it('exports all rows with every field quoted', async () => {
    db.rows.patients = Array.from({ length: 1001 }, (_, i) => ({
      id: `p${i}`,
      hospital_id: 'h1',
      first_name: 'Asha, "Ash"',
      phone: '+919812345678',
      notes: '-2+3',
    }));
    await choosePatients();
    expect(await screen.findByRole('status')).toHaveTextContent('1001 rows exported');
    const lines = (await fileText()).split('\r\n');
    expect(lines).toHaveLength(1002);
    expect(lines[0]).toBe('"id","first_name","phone","notes"');
    expect(lines[1]).toBe(`"p0","Asha, ""Ash""","+919812345678","'-2+3"`);
    expect(schemaProblems('activity_logs', db.inserted[0], 'insert')).toEqual([]);
  });

  it('makes no file when the export cannot be recorded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.rows.patients = [{ id: 'p1', first_name: 'Asha' }];
    db.insertError = { code: '42501', message: 'refused' };
    await choosePatients();
    expect(await screen.findByRole('alert')).toHaveTextContent('no file was made');
    expect(file).toBeNull();
  });
});

describe('Pagination', () => {
  it('says where you are and goes to the next page', () => {
    const onNext = vi.fn();
    render(
      <Pagination
        currentPage={0}
        totalPages={4}
        onPageChange={vi.fn()}
        onPrevious={vi.fn()}
        onNext={onNext}
        pageSize={25}
        totalCount={100}
      />
    );
    expect(screen.getByText('Page 1 of 4')).toBeInTheDocument();
    expect(screen.getByText('Showing 1 to 25 of 100 results')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onNext).toHaveBeenCalled();
  });
});
