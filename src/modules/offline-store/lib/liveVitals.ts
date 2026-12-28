import { fahrenheitToCelsius, inferTemperatureUnit } from '@/modules/vital-signs';

type Row = Record<string, unknown>;

/**
 * Earlier versions of the app queued vitals under column names that `vital_signs` does not have,
 * and wrote 0 for a reading that was not taken. Those entries may still be waiting on devices.
 */
const RENAMED: Record<string, string> = {
  systolic_bp: 'blood_pressure_systolic',
  diastolic_bp: 'blood_pressure_diastolic',
  spo2: 'oxygen_saturation',
};
const READINGS = [
  'blood_pressure_systolic',
  'blood_pressure_diastolic',
  'heart_rate',
  'temperature',
  'respiratory_rate',
  'oxygen_saturation',
  'weight',
  'height',
  'pain_level',
];
const OLD_KEYS = [...Object.keys(RENAMED), 'captured_at', 'is_offline_capture', 'chief_complaint'];

const isOldEntry = (data: Row) => OLD_KEYS.some((key) => key in data);

/**
 * The `vital_signs` row for a queued entry, or `null` when an old entry holds no reading and no
 * note. In an old entry 0 meant "not taken", so it becomes null: it is never stored as a reading.
 */
export function toLiveVitalsRow(data: Row): Row | null {
  if (!isOldEntry(data)) return data;

  const named: Row = {};
  for (const [key, value] of Object.entries(data)) named[RENAMED[key] ?? key] = value;

  const row: Row = { patient_id: data.patient_id };
  if (data.id) row.id = data.id;
  for (const key of READINGS) {
    const value = Number(named[key]);
    row[key] = Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof row.temperature === 'number' && inferTemperatureUnit(row.temperature) === 'fahrenheit')
    row.temperature = fahrenheitToCelsius(row.temperature);

  const complaint = typeof data.chief_complaint === 'string' ? data.chief_complaint.trim() : '';
  row.notes = complaint ? `Chief complaint: ${complaint}` : null;

  if (!row.notes && READINGS.every((key) => row[key] === null)) return null;

  const at = data.client_recorded_at ?? data.captured_at;
  if (typeof at === 'string') row.client_recorded_at = at;
  return row;
}
