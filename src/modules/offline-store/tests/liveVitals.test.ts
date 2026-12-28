import { describe, expect, it } from 'vitest';
import { toLiveVitalsRow } from '../index';
import { schemaProblems } from '../../../../tests/support/schema';

describe('vitals waiting on devices from earlier versions', () => {
  it('uses the live columns and keeps the time of the reading', () => {
    const row = toLiveVitalsRow({
      patient_id: 'p1',
      systolic_bp: 118,
      diastolic_bp: 76,
      temperature: 37.2,
      respiratory_rate: 16,
      spo2: 97,
      weight: 61.5,
      height: 162,
      pain_level: 3,
      chief_complaint: 'Fever for 3 days',
      captured_at: '2026-12-20T05:10:00.000Z',
      is_offline_capture: true,
    });
    expect(row).toEqual({
      patient_id: 'p1',
      blood_pressure_systolic: 118,
      blood_pressure_diastolic: 76,
      heart_rate: null,
      temperature: 37.2,
      respiratory_rate: 16,
      oxygen_saturation: 97,
      weight: 61.5,
      height: 162,
      pain_level: 3,
      notes: 'Chief complaint: Fever for 3 days',
      client_recorded_at: '2026-12-20T05:10:00.000Z',
    });
    expect(schemaProblems('vital_signs', row!)).toEqual([]);
  });

  it('never stores 0 for a reading that was not taken', () => {
    const row = toLiveVitalsRow({
      patient_id: 'p1',
      systolic_bp: 0,
      diastolic_bp: 0,
      heart_rate: 88,
      temperature: 0,
      respiratory_rate: 0,
      spo2: 0,
      weight: 0,
      height: 0,
      pain_level: 0,
      chief_complaint: '',
      captured_at: '2026-12-20T05:10:00.000Z',
    })!;
    expect(row.heart_rate).toBe(88);
    expect(Object.values(row)).not.toContain(0);
  });

  it('has nothing to send for an entry with no reading', () => {
    expect(toLiveVitalsRow({ patient_id: 'p1', systolic_bp: 0, spo2: 0 })).toBeNull();
  });

  it('leaves an entry that already uses live columns alone, a real pain score of 0 included', () => {
    const entry = { patient_id: 'p1', heart_rate: 70, pain_level: 0, client_recorded_at: 'x' };
    expect(toLiveVitalsRow(entry)).toBe(entry);
  });
});
