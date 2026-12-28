import { CircleAlert, OctagonAlert } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { evaluateVitalSigns } from '@/modules/vital-signs';

/**
 * Normal ranges for adults. Critical and implausible values come from `evaluateVitalSigns`.
 * `changesWithAge` marks the ranges that are wrong for a child.
 */
const VITALS = {
  bloodPressureSystolic: {
    label: 'Systolic BP',
    unit: 'mmHg',
    normal: [90, 140],
    changesWithAge: true,
  },
  bloodPressureDiastolic: {
    label: 'Diastolic BP',
    unit: 'mmHg',
    normal: [60, 90],
    changesWithAge: true,
  },
  heartRate: { label: 'Heart rate', unit: 'bpm', normal: [60, 100], changesWithAge: true },
  temperature: { label: 'Temperature', unit: '°C', normal: [36.1, 37.2], step: '0.1' },
  respiratoryRate: {
    label: 'Respiratory rate',
    unit: '/min',
    normal: [12, 20],
    changesWithAge: true,
  },
  oxygenSaturation: { label: 'SpO2', unit: '%', normal: [95, 100] },
  painScale: { label: 'Pain', unit: '0-10', hint: '0 is no pain, 10 is the worst' },
  weightKg: { label: 'Weight', unit: 'kg', step: '0.1' },
  heightCm: { label: 'Height', unit: 'cm', step: '0.1' },
} as const satisfies Record<
  string,
  {
    label: string;
    unit: string;
    normal?: readonly [number, number];
    changesWithAge?: true;
    hint?: string;
    step?: string;
  }
>;

export type VitalKey = keyof typeof VITALS;

interface VitalFieldProps extends Omit<
  React.ComponentProps<typeof Input>,
  'value' | 'onChange' | 'type'
> {
  vital: VitalKey;
  id: string;
  value: string | number;
  onValueChange: (value: string) => void;
  label?: string;
  /** Replaces the reading below the field, for the form's own validation message. */
  error?: string;
  /** Under 16: the adult limits that change with age are not shown and not judged. */
  forChild?: boolean;
}

function readVital(vital: VitalKey, value: string | number, forChild: boolean) {
  const number = parseFloat(String(value));
  if (!Number.isFinite(number)) return null;
  const { validationErrors, criticalAlert } = evaluateVitalSigns({ [vital]: number });
  const implausible = Object.values(validationErrors)[0];
  if (implausible) return { level: 'invalid', text: implausible } as const;
  const spec = VITALS[vital];
  if (forChild && 'changesWithAge' in spec) return null;
  const critical = criticalAlert.criticalFlags[0];
  if (critical) return { level: 'critical', text: critical } as const;
  if (!('normal' in spec)) return null;
  if (number > spec.normal[1]) return { level: 'warning', text: 'High' } as const;
  if (number < spec.normal[0]) return { level: 'warning', text: 'Low' } as const;
  return null;
}

/** One vital sign: label, unit, normal range, and a sentence as soon as the value is out of range. */
export function VitalField({
  vital,
  id,
  value,
  onValueChange,
  label,
  error,
  forChild = false,
  className,
  required,
  ...props
}: VitalFieldProps) {
  const spec = VITALS[vital];
  const reading = error ? null : readVital(vital, value, forChild);
  const range =
    'normal' in spec && !(forChild && 'changesWithAge' in spec)
      ? `Normal ${spec.normal[0]} to ${spec.normal[1]}`
      : undefined;
  const hint = 'hint' in spec ? spec.hint : range;
  const Icon = reading?.level === 'warning' ? CircleAlert : OctagonAlert;
  const message = error ?? reading?.text;

  return (
    <div className={cn('min-w-0 space-y-2', className)}>
      <Label htmlFor={id}>
        {label ?? spec.label}
        <span className="sr-only"> ({spec.unit})</span>
        {required && <span aria-hidden="true"> *</span>}
      </Label>
      <div className="relative">
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          step={'step' in spec ? spec.step : undefined}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          aria-required={required}
          aria-invalid={error || reading?.level === 'invalid' ? true : undefined}
          aria-describedby={`${id}-note`}
          className={cn(
            'h-12 pr-16 text-lg font-medium tabular-nums [appearance:textfield] touch:h-12 [&::-webkit-inner-spin-button]:appearance-none',
            reading?.level === 'critical' && 'border-destructive bg-destructive-subtle'
          )}
          {...props}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
        >
          {spec.unit}
        </span>
      </div>
      <p id={`${id}-note`} aria-live="polite" className="text-xs text-muted-foreground">
        {message && (
          <span
            className={cn(
              'mr-1 font-semibold',
              reading?.level === 'warning' ? 'text-warning' : 'text-destructive'
            )}
          >
            <Icon className="mr-1 inline size-3.5 align-[-0.15em]" aria-hidden="true" />
            {message}
            {hint && !/[.!]$/.test(message) && '.'}
          </span>
        )}
        {hint}
      </p>
    </div>
  );
}
