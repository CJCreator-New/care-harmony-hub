import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schemaProblems } from '../../../tests/support/schema';
import {
  finishActivityBeforeSignOut,
  forgetWaitingActivity,
  recordActivity,
  sendWaitingActivity,
  waitingActivityCount,
} from '@/utils/auditLogQueue';

type Answer = { error: { code?: string; message: string } | null; status: number };
const SAVED: Answer = { error: null, status: 201 };
const OFFLINE: Answer = { error: { code: '', message: 'TypeError: Failed to fetch' }, status: 0 };
const REFUSED: Answer = { error: { code: '42501', message: 'row-level security' }, status: 403 };

const db = vi.hoisted(() => ({ from: vi.fn(), insert: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: db.from } }));

const entry = (action: string) => ({
  user_id: 'user-1',
  hospital_id: 'hospital-1',
  action_type: action,
  entity_type: 'staff',
  entity_id: 'user-2',
  details: { reason: 'left' },
});
const sent = () => db.insert.mock.calls.map(([row]) => row.action_type);

describe('activity log', () => {
  let consoleError: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.useFakeTimers();
    forgetWaitingActivity();
    db.from.mockReset().mockReturnValue({ insert: db.insert });
    db.insert.mockReset().mockResolvedValue(SAVED);
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    forgetWaitingActivity();
    consoleError.mockRestore();
    vi.useRealTimers();
  });

  it('writes to the live activity log, in columns that exist', async () => {
    expect(await recordActivity(entry('role_change'))).toBe('saved');
    expect(db.from).toHaveBeenCalledWith('activity_logs');
    expect(schemaProblems('activity_logs', db.insert.mock.calls[0][0], 'insert')).toEqual([]);
  });

  it('keeps an entry that could not be sent, and sends it with its own time', async () => {
    vi.setSystemTime(new Date('2026-03-17T09:00:00Z'));
    db.insert.mockResolvedValue(OFFLINE);
    expect(await recordActivity(entry('first'))).toBe('not sent');
    expect(waitingActivityCount()).toBe(1);

    db.insert.mockResolvedValue(SAVED);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(waitingActivityCount()).toBe(0);
    expect(sent()).toEqual(['first', 'first']);
    expect(db.insert.mock.lastCall?.[0].created_at).toBe('2026-03-17T09:00:00.000Z');
  });

  it('goes on trying for as long as the connection is down', async () => {
    db.insert.mockRejectedValue(new TypeError('Failed to fetch'));
    await recordActivity(entry('first'));
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(waitingActivityCount()).toBe(1);

    db.insert.mockResolvedValue(SAVED);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(waitingActivityCount()).toBe(0);
  });

  it('sends each entry once, even when asked twice at the same time', async () => {
    db.insert.mockResolvedValue(OFFLINE);
    await recordActivity(entry('first'));
    await recordActivity(entry('second'));
    db.insert.mockClear().mockResolvedValue(SAVED);
    await Promise.all([sendWaitingActivity(), sendWaitingActivity()]);
    expect(sent()).toEqual(['first', 'second']);
  });

  it('says that an entry was refused, and does not repeat it for ever', async () => {
    db.insert.mockResolvedValue(REFUSED);
    expect(await recordActivity(entry('first'))).toBe('refused');
    expect(waitingActivityCount()).toBe(0);
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('"first" was refused'),
      expect.any(String)
    );
  });

  it('tries once more before sign-out, then leaves nothing for the next person', async () => {
    db.insert.mockResolvedValue(OFFLINE);
    await recordActivity(entry('first'));
    db.insert.mockResolvedValue(SAVED);
    await finishActivityBeforeSignOut();
    expect(sent()).toEqual(['first', 'first']);
    expect(consoleError).not.toHaveBeenCalled();

    db.insert.mockResolvedValue(OFFLINE);
    await recordActivity(entry('second'));
    db.insert.mockReturnValue(new Promise(() => undefined));
    const signOut = finishActivityBeforeSignOut(2000);
    await vi.advanceTimersByTimeAsync(2000);
    await signOut;
    expect(waitingActivityCount()).toBe(0);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('1 activity log entries'));
  });
});
