import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));

import {
  isReadyForDoctor,
  peopleAhead,
  queueDayStart,
  queueReason,
  type QueueEntry,
  type QueuePrep,
} from '@/hooks/useQueue';

const prep = (ready: boolean): QueuePrep => ({
  id: 'c1',
  ready_for_doctor: ready,
  vitals_completed: ready,
  completed_at: null,
  created_at: '2026-12-28T04:00:00Z',
  notes: null,
});

const entry = (number: number, over: Partial<QueueEntry> = {}): QueueEntry => ({
  id: `q${number}`,
  hospital_id: 'h',
  patient_id: `p${number}`,
  appointment_id: null,
  queue_number: number,
  priority: 'normal',
  status: 'waiting',
  department: null,
  assigned_to: null,
  check_in_time: '2026-12-28T04:00:00Z',
  called_time: null,
  service_start_time: null,
  service_end_time: null,
  notes: null,
  created_at: '2026-12-28T04:00:00Z',
  ...over,
});

describe('isReadyForDoctor', () => {
  it.each(['waiting', 'called'] as const)('is true for a prepared patient who is %s', (status) => {
    expect(isReadyForDoctor(entry(1, { status, prep: [prep(true)] }))).toBe(true);
  });

  it.each(['in_prep', 'in_service', 'completed'] as const)('is false once %s', (status) => {
    expect(isReadyForDoctor(entry(1, { status, prep: [prep(true)] }))).toBe(false);
  });

  it('is false while preparation is missing or unfinished', () => {
    expect(isReadyForDoctor(entry(1))).toBe(false);
    expect(isReadyForDoctor(entry(1, { prep: null }))).toBe(false);
    expect(isReadyForDoctor(entry(1, { prep: [prep(false)] }))).toBe(false);
  });

  it('does not make an emergency bypass wait for preparation', () => {
    expect(isReadyForDoctor(entry(1, { emergency_bypass: true }))).toBe(true);
    expect(isReadyForDoctor(entry(1, { notes: '[EMERGENCY BYPASS: Shock]' }))).toBe(true);
  });
});

describe('peopleAhead', () => {
  it('counts earlier tokens still in the waiting room, not people already with a doctor', () => {
    const queue = [
      entry(1, { status: 'in_service' }),
      entry(2),
      entry(3, { status: 'called' }),
      entry(4, { status: 'in_prep' }),
      entry(5),
      entry(6),
    ];
    expect(peopleAhead(queue[4], queue)).toBe(3);
    expect(peopleAhead(queue[1], queue)).toBe(0);
    expect(peopleAhead(queue[0], queue)).toBe(0);
  });

  it('puts emergency bypass first, then priority, then the token', () => {
    const queue = [
      entry(1),
      entry(2, { priority: 'urgent' }),
      entry(3, { priority: 'low', emergency_bypass: true }),
    ];
    expect(queue.map((one) => peopleAhead(one, queue))).toEqual([2, 1, 0]);
  });

  it('puts a patient who needs isolation before high priority, and keeps the reason readable', () => {
    const isolated = entry(5, { notes: '[ISOLATION REQUIRED] Rash and fever' });
    const queue = [entry(1, { priority: 'high' }), entry(2, { priority: 'urgent' }), isolated];
    expect(peopleAhead(isolated, queue)).toBe(1);
    expect(queueReason(isolated)).toBe('Rash and fever');
  });

  it('counts only the same department and the same doctor, when they are known', () => {
    const me = entry(9, { department: 'Cardiology', assigned_to: 'dr-a' });
    expect(peopleAhead(me, [entry(1, { department: 'ENT' }), me])).toBe(0);
    expect(peopleAhead(me, [entry(1, { department: 'Cardiology' }), me])).toBe(1);
    expect(peopleAhead(me, [entry(1), me])).toBe(1);
    expect(peopleAhead(me, [entry(1, { department: 'Cardiology', assigned_to: 'dr-b' }), me])).toBe(
      0
    );
  });
});

describe('queueDayStart', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is midnight in India, not midnight in London', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');
    // 10:00 on 28 December in India.
    expect(queueDayStart(new Date('2026-12-28T04:30:00Z'))).toBe('2026-12-27T18:30:00.000Z');
  });

  it('keeps a patient who came just before midnight', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');
    // 00:20 on 28 December in India: back to 18:20 the evening before.
    expect(queueDayStart(new Date('2026-12-27T18:50:00Z'))).toBe('2026-12-27T12:50:00.000Z');
  });
});
