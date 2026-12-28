import { describe, expect, it } from 'vitest';
import { medicinesToTake } from '@/components/patient/medicinesToTake';
import { waitingRequests } from '@/components/patient/patientFormat';

const now = new Date('2026-03-17T10:00:00');
const item = (medication_name: string, duration = '', is_dispensed: boolean | null = null) => ({
  id: `${medication_name}-${duration}`,
  medication_name,
  duration,
  is_dispensed,
});
const given = (dispensed_at: string, ...items: ReturnType<typeof item>[]) => ({
  status: 'dispensed',
  created_at: dispensed_at,
  dispensed_at,
  items,
});
const names = (result: ReturnType<typeof medicinesToTake>) => ({
  take: result.toTake.map(({ item: medicine }) => medicine.medication_name),
  collect: result.toCollect.map((medicine) => medicine.medication_name),
});

describe('medicinesToTake', () => {
  it('shows a medicine from the moment it is given, not before', () => {
    const before = { ...given('2026-03-17T09:00:00', item('Amoxicillin')), status: 'verified' };
    expect(names(medicinesToTake([before], now))).toEqual({ take: [], collect: ['Amoxicillin'] });
    expect(
      names(medicinesToTake([given('2026-03-17T09:00:00', item('Amoxicillin'))], now))
    ).toEqual({ take: ['Amoxicillin'], collect: [] });
  });

  it('drops a course only after its last day', () => {
    const course = [given('2026-03-12T20:00:00', item('Amoxicillin', '5 days'))];
    expect(names(medicinesToTake(course, now)).take).toEqual(['Amoxicillin']);
    expect(names(medicinesToTake(course, new Date('2026-03-18T08:00:00'))).take).toEqual([]);
  });

  it('keeps a medicine whose length is not written', () => {
    const old = [given('2025-06-01T09:00:00', item('Metformin', 'ongoing'))];
    expect(names(medicinesToTake(old, now)).take).toEqual(['Metformin']);
  });

  it('shows the newest directions when the same medicine was given again', () => {
    const result = medicinesToTake(
      [
        given('2026-01-02T09:00:00', item('Metformin', 'ongoing')),
        given('2026-03-02T09:00:00', item('metformin ', '30 days')),
      ],
      now
    );
    expect(result.toTake).toHaveLength(1);
    expect(result.toTake[0].item.duration).toBe('30 days');
  });

  it('does not bring an older course back when the newer one is over', () => {
    const result = medicinesToTake(
      [
        given('2026-01-02T09:00:00', item('Prednisolone', 'ongoing')),
        given('2026-03-02T09:00:00', item('Prednisolone', '5 days')),
      ],
      now
    );
    expect(result.toTake).toEqual([]);
  });

  it('splits a prescription that was given in part, and leaves out a cancelled one', () => {
    const part = {
      ...given('2026-03-17T09:00:00', item('Paracetamol', '', true), item('Cetirizine', '', false)),
      status: 'partially_dispensed',
    };
    const cancelled = { ...given('2026-03-17T09:00:00', item('Ibuprofen')), status: 'cancelled' };
    expect(names(medicinesToTake([part, cancelled], now))).toEqual({
      take: ['Paracetamol'],
      collect: ['Cetirizine'],
    });
  });
});

describe('waitingRequests', () => {
  const request = (preferred_date: string, status = 'pending', alternate_date?: string) => ({
    preferred_date,
    status,
    alternate_date,
  });

  it('keeps what the front desk still has to answer', () => {
    const waiting = waitingRequests(
      [
        request('2026-03-20'),
        request('2026-03-18', 'pending_confirmation'),
        request('2026-03-19', 'approved'),
        request('2026-03-01'),
        request('2026-03-01', 'pending', '2026-03-17'),
      ],
      '2026-03-17'
    );
    expect(waiting.map((r) => r.preferred_date)).toEqual([
      '2026-03-01',
      '2026-03-18',
      '2026-03-20',
    ]);
  });
});
