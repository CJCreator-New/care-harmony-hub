/**
 * S0-08: critical results without a read-back are shown on every page, and to every doctor and
 * nurse from 5 minutes (ADR-0005 ladder).
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { minutesSinceResult } from '@/components/lab/labOrder';
import { CriticalResultSafeguardBanner } from '@/components/safety/CriticalResultSafeguardBanner';
import type { LabOrder } from '@/components/lab/labOrder';
import {
  criticalHeadline,
  criticalSince,
  safeguardInstruction,
  safeguardStep,
  selectSafeguardAlerts,
  stageFor,
  readBackRecorded,
} from '@/lib/clinical/criticalResultSafeguard';
import { render } from '@/test/test-utils';
import { schemaProblems } from '../support/schema';

const NOW = new Date('2026-11-05T10:00:00Z').getTime();
const minsAgo = (m: number) => new Date(NOW - m * 60000).toISOString();
const order = (over: Record<string, unknown> = {}) => ({
  id: 'lo-1',
  is_critical: true,
  status: 'completed',
  ordered_by: 'prof-doc-1',
  critical_notified_at: minsAgo(1),
  results: { criticalSummary: 'K+ 6.9' },
  ...over,
});

describe('selectSafeguardAlerts', () => {
  it('stages follow the 5/10-minute ladder', () => {
    expect(stageFor(0)).toBe('primary');
    expect(stageFor(5)).toBe('on_call');
    expect(stageFor(10)).toBe('ed');
  });

  it('shows a fresh critical result to the ordering doctor and the lab, not other doctors', () => {
    const o = [order()];
    expect(
      selectSafeguardAlerts(o, { profileId: 'prof-doc-1', roles: ['doctor'] }, NOW)
    ).toHaveLength(1);
    expect(
      selectSafeguardAlerts(o, { profileId: 'x', roles: ['lab_technician'] }, NOW)
    ).toHaveLength(1);
    expect(
      selectSafeguardAlerts(o, { profileId: 'prof-doc-2', roles: ['doctor'] }, NOW)
    ).toHaveLength(0);
    expect(selectSafeguardAlerts(o, { profileId: 'r', roles: ['receptionist'] }, NOW)).toHaveLength(
      0
    );
  });

  it('widens to every doctor and nurse after 5 minutes, ED stage after 10', () => {
    const at6 = selectSafeguardAlerts(
      [order({ critical_notified_at: minsAgo(6) })],
      { profileId: 'n', roles: ['nurse'] },
      NOW
    );
    expect(at6[0]?.stage).toBe('on_call');
    const at11 = selectSafeguardAlerts(
      [order({ critical_notified_at: minsAgo(11) })],
      { profileId: 'd2', roles: ['doctor'] },
      NOW
    );
    expect(at11[0]?.stage).toBe('ed');
  });

  it('clears only on recorded read-back', () => {
    const acked = order({ results: { acknowledgment: { verbalReadBackConfirmed: true } } });
    expect(readBackRecorded(acked.results)).toBe(true);
    expect(selectSafeguardAlerts([acked], { roles: ['lab_technician'] }, NOW)).toHaveLength(0);
    expect(
      selectSafeguardAlerts(
        [order({ results: { acknowledgment: { verbalReadBackConfirmed: false } } })],
        { roles: ['lab_technician'] },
        NOW
      )
    ).toHaveLength(1);
  });

  it('a clinician receipt hides it for that clinician only; the lab still sees it', () => {
    const o = [order()];
    const receipts = new Set(['lo-1']);
    expect(
      selectSafeguardAlerts(o, { profileId: 'prof-doc-1', roles: ['doctor'] }, NOW, receipts)
    ).toHaveLength(0);
    expect(selectSafeguardAlerts(o, { roles: ['lab_technician'] }, NOW, receipts)).toHaveLength(1);
  });

  it('fails closed when the result has no timestamp (treated as overdue)', () => {
    const o = [order({ critical_notified_at: null, completed_at: null, updated_at: null })];
    expect(selectSafeguardAlerts(o, { profileId: 'n', roles: ['nurse'] }, NOW)[0]?.stage).toBe(
      'ed'
    );
  });

  it('ignores non-critical and cancelled orders, sorts oldest first', () => {
    const list = selectSafeguardAlerts(
      [
        order({ id: 'a', is_critical: false }),
        order({ id: 'b', status: 'cancelled' }),
        order({ id: 'c' }),
        order({ id: 'd', critical_notified_at: minsAgo(8) }),
      ],
      { roles: ['admin'] },
      NOW
    );
    expect(list.map((a) => a.order.id)).toEqual(['d', 'c']);
  });
});

describe('criticalSince', () => {
  it('counts from the result, so a notice that arrives late does not set the clock back', () => {
    const late = order({ completed_at: minsAgo(12), critical_notified_at: minsAgo(1) });
    expect(criticalSince(late)).toBe(Date.parse(minsAgo(12)));
    expect(minutesSinceResult(late as unknown as LabOrder, NOW)).toBe(12);
  });

  it('counts from the finding on a scan, which is known before the report is final', () => {
    const scan = order({
      completed_at: minsAgo(2),
      results: { imaging: { criticalFoundAt: minsAgo(9) } },
    });
    expect(criticalSince(scan)).toBe(Date.parse(minsAgo(9)));
  });
});

describe('what the bar says', () => {
  const says = (role: 'lab_technician' | 'doctor' | 'nurse' | 'admin', minutesOpen: number) =>
    safeguardInstruction({ role, minutesOpen });

  it('names whom the laboratory phones at every step of the procedure', () => {
    expect(says('lab_technician', 4)).toBe('Phone the ordering doctor.');
    expect(says('lab_technician', 5)).toBe('Phone the on-call doctor.');
    expect(says('lab_technician', 10)).toBe('Phone the Emergency Department lead.');
    expect(says('lab_technician', 15)).toBe(
      'Phone the Medical Director or the administrator on duty.'
    );
    expect([0, 5, 10, 15].map((minutes) => safeguardStep(minutes).slice(0, 11))).toEqual([
      'Step 1 of 4',
      'Step 2 of 4',
      'Step 3 of 4',
      'Step 4 of 4',
    ]);
  });

  it('keeps telling the ordering doctor that it is their patient', () => {
    for (const minutesOpen of [0, 5, 10, 15])
      expect(safeguardInstruction({ role: 'doctor', minutesOpen, isOrderingClinician: true })).toBe(
        'See your patient, then phone the laboratory and read the result back.'
      );
  });

  it('sends doctors to radiology for a scan', () => {
    expect(safeguardInstruction({ role: 'doctor', minutesOpen: 6, from: 'radiology' })).toBe(
      'If you are on call, see the patient and phone radiology.'
    );
  });

  it.each([
    [
      'Serum potassium',
      { criticalSummary: 'Potassium (K+) 6.8 mmol/L' },
      null,
      'Potassium (K+) 6.8 mmol/L',
    ],
    [
      'Serum potassium',
      null,
      'Potassium 6.8 mmol/L. Repeat sample requested.',
      'Potassium 6.8 mmol/L',
    ],
    [
      'Malaria antigen',
      { criticalSummary: 'Positive for P. falciparum' },
      null,
      'Malaria antigen, Positive for P. falciparum',
    ],
    [
      'CT head',
      null,
      'Impression: Subdural haematoma, 12 mm.\nFindings: ...',
      'CT head, Subdural haematoma, 12 mm',
    ],
    ['Blood culture', null, null, 'Blood culture'],
  ])('puts the test and the value of %s in one line', (test_name, results, result_notes, line) => {
    expect(criticalHeadline({ test_name, results, result_notes })).toBe(line);
  });
});

// ─── The bar in the dock ─────────────────────────────────────────────────────

const mockUseAuth = vi.hoisted(() => vi.fn());
vi.mock('@/contexts/AuthContext', () => ({ useAuth: mockUseAuth }));
const db = await vi.hoisted(async () =>
  (await import('@/test/frontdesk/recordingSupabase')).recordingSupabase()
);
vi.mock('@/integrations/supabase/client', () => ({ supabase: db.client }));

const signIn = (role: string) =>
  mockUseAuth.mockReturnValue({
    user: { id: 'u-1' },
    profile: { id: 'prof-doc-1', hospital_id: 'h-1' },
    roles: [role],
  });

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const potassium = {
  ...order({ results: null, completed_at: minutesAgo(8), critical_notified_at: minutesAgo(8) }),
  test_name: 'Serum potassium',
  test_category: null,
  result_notes: 'Potassium 6.8 mmol/L. Repeat sample requested.',
  patient_id: 'p1',
  patient: { first_name: 'Ana', last_name: 'Lee', mrn: 'MRN-1' },
};
const scan = {
  ...potassium,
  id: 'lo-2',
  test_name: 'CT head',
  test_category: 'Radiology',
  result_notes: 'Impression: Subdural haematoma.',
};

const showing = (...orders: object[]) =>
  db.respond(({ table }) => ({ data: table === 'lab_orders' ? orders : [] }));
const bar = () => screen.findByRole('alert', { name: 'Critical results without a read-back' });

describe('CriticalResultSafeguardBanner', () => {
  beforeEach(() => {
    db.reset();
    signIn('doctor');
  });

  it('says what, who, how long and what to do now', async () => {
    showing(potassium);
    render(<CriticalResultSafeguardBanner />);
    const region = await bar();
    expect(region).toHaveTextContent('Critical: Potassium 6.8 mmol/L');
    expect(region).toHaveTextContent('Ana Lee MRN-1');
    expect(region).toHaveTextContent('8 min, not confirmed');
    expect(region).toHaveTextContent(
      'Open 8 min, no read-back. See your patient, then phone the laboratory and read the result back.'
    );
    expect(region).not.toHaveTextContent('Repeat sample requested');
  });

  it('shows the step and the whole result behind "More", in the same place', async () => {
    showing(potassium);
    render(<CriticalResultSafeguardBanner />);
    const more = await screen.findByRole('button', { name: 'More about Serum potassium' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    const less = screen.getByRole('button', { name: 'Less about Serum potassium' });
    expect(less).toHaveAttribute('aria-expanded', 'true');
    const details = document.getElementById(less.getAttribute('aria-controls')!)!;
    expect(details).toHaveTextContent('Step 2 of 4, after 5 minutes: the on-call doctor.');
    expect(details).toHaveTextContent('Repeat sample requested.');
  });

  it('takes the laboratory to the read-back of this order, and a scan to radiology', async () => {
    signIn('lab_technician');
    showing(potassium, scan);
    render(<CriticalResultSafeguardBanner />);
    const links = within(await bar()).getAllByRole('link', { name: 'Record read-back' });
    expect(links.map((link) => link.getAttribute('href')).sort()).toEqual([
      '/laboratory?id=lo-1&step=read-back',
      '/radiology',
    ]);
  });

  it('does not offer an administrator a read-back they may not record', async () => {
    signIn('admin');
    showing(potassium, scan);
    render(<CriticalResultSafeguardBanner />);
    const region = within(await bar());
    expect(region.getByRole('link', { name: 'Open the laboratory' })).toBeInTheDocument();
    expect(region.getByRole('link', { name: 'Open radiology' })).toBeInTheDocument();
    expect(region.queryByRole('link', { name: 'Record read-back' })).not.toBeInTheDocument();
  });

  it('keeps every result one press away when there are several', async () => {
    showing(potassium, { ...scan, completed_at: minutesAgo(20) });
    render(<CriticalResultSafeguardBanner />);
    const all = await screen.findByRole('button', { name: 'Show 1 more critical result' });
    expect(all).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(all);
    expect(screen.getByRole('button', { name: 'Show only the oldest' })).toBeInTheDocument();
  });

  it('keeps a result that is open for days in one line, below a new one', async () => {
    const days = (count: number) => ({
      ...potassium,
      completed_at: minutesAgo(count * 1440),
      critical_notified_at: null,
    });
    showing({ ...days(5), id: 'old-1' }, { ...days(40), id: 'old-2' }, scan);
    render(<CriticalResultSafeguardBanner />);
    const region = await bar();
    expect(region).toHaveTextContent('Critical: CT head');
    expect(region).not.toHaveTextContent('Potassium');
    await userEvent.click(
      screen.getByRole('button', {
        name: /2 critical results without a read-back for 3 days or more/,
      })
    );
    expect(region).toHaveTextContent('Open 40 days, no read-back');
    expect(region).toHaveTextContent('Open 5 days, no read-back');
  });

  it('asks for every open result, however old', async () => {
    showing(potassium);
    render(<CriticalResultSafeguardBanner />);
    await bar();
    const [read] = db.find('lab_orders', 'select');
    expect(JSON.stringify(read)).toContain('verbalReadBackConfirmed');
    expect(JSON.stringify(read)).not.toContain('gte');
  });

  it("reads every page, so other doctors' results cannot hide an escalated one", async () => {
    const fresh = Array.from({ length: 500 }, (_, index) => ({
      ...potassium,
      id: `a-${String(index).padStart(3, '0')}`,
      ordered_by: 'prof-doc-2',
      completed_at: minutesAgo(1),
    }));
    db.respond(({ table, filters }) => {
      if (table !== 'lab_orders') return { data: [] };
      const after = filters.find(([method]) => method === 'gt')?.[2];
      return { data: after === 'a-499' ? [scan] : fresh };
    });
    render(<CriticalResultSafeguardBanner />);
    expect(await bar()).toHaveTextContent('Critical: CT head');
    expect(db.find('lab_orders', 'select')).toHaveLength(2);
  });

  it('logs a review on real columns', async () => {
    showing(potassium);
    render(<CriticalResultSafeguardBanner />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'I have reviewed this result' })
    );
    const [review] = db.find('activity_logs', 'insert');
    expect(review.payload).toMatchObject({ entity_id: 'lo-1', user_id: 'u-1' });
    expect(schemaProblems('activity_logs', review.payload, 'insert')).toEqual([]);
  });

  it('says that critical results are missing when they cannot be loaded', async () => {
    db.respond(({ table }) =>
      table === 'lab_orders' ? { error: { message: 'permission denied' } } : { data: [] }
    );
    render(<CriticalResultSafeguardBanner />);
    expect(await bar()).toHaveTextContent('Critical-result safeguard unavailable.');
    expect(await bar()).not.toHaveTextContent('permission denied');
  });

  it('asks for nothing and shows nothing to other roles', () => {
    signIn('receptionist');
    render(<CriticalResultSafeguardBanner />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(db.calls).toEqual([]);
  });
});
