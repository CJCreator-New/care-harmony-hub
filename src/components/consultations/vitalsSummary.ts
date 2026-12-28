import type { VitalSignsEvaluationResult } from '@/modules/vital-signs';

/** The vitals of a consultation record as label and value, in the order they are read aloud. */
export function describeVitals(
  vitals: Record<string, any> | undefined,
  evaluation: VitalSignsEvaluationResult | null
): { label: string; value: string }[] {
  if (!vitals) return [];
  const bloodPressure =
    vitals.blood_pressure ||
    (vitals.systolic_bp && vitals.diastolic_bp
      ? `${vitals.systolic_bp}/${vitals.diastolic_bp}`
      : '');
  const heartRate = vitals.heart_rate || vitals.pulse;
  const celsius = evaluation?.normalized.temperatureCelsius;

  return [
    { label: 'BP', value: bloodPressure },
    { label: 'HR', value: heartRate && `${heartRate} bpm` },
    { label: 'RR', value: vitals.respiratory_rate && `${vitals.respiratory_rate}/min` },
    { label: 'SpO₂', value: vitals.oxygen_saturation && `${vitals.oxygen_saturation}%` },
    {
      label: 'Temp',
      value: vitals.temperature && (celsius != null ? `${celsius}°C` : String(vitals.temperature)),
    },
  ].filter((item) => Boolean(item.value));
}

/** Badge look for a NEWS2 risk level. High is the only solid red. */
export function news2Variant(riskLevel: string): 'emergency' | 'warning' | 'success' {
  if (riskLevel === 'high') return 'emergency';
  return riskLevel === 'medium' || riskLevel === 'low_medium' ? 'warning' : 'success';
}
