import { OctagonAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { fahrenheitToCelsius } from '@/modules/vital-signs';
import { VitalField } from './VitalField';
import {
  CONSCIOUSNESS_LABEL,
  news2Line,
  READINGS,
  type VitalsAssessment,
  type VitalsEntry,
} from './vitalsEntry';

interface VitalsFieldsProps {
  /** Starts every field id, so that two forms cannot share one. */
  idPrefix: string;
  value: VitalsEntry;
  onChange: (value: VitalsEntry) => void;
  assessment: VitalsAssessment;
  /** After a refused save. Until then a half-typed number is not called an error. */
  showErrors: boolean;
}

const errorFor = (
  vital: string,
  entry: VitalsEntry,
  errors: Record<string, string>,
  showErrors: boolean
) => {
  if (vital === 'temperature' && errors.temperature) {
    const typed = Number.parseFloat(entry.temperature);
    // A clinical thermometer in °F reads about 93 to 110.
    if (typed >= 90 && typed <= 115)
      return `Enter °C. ${typed} °F is ${fahrenheitToCelsius(typed)} °C.`;
  }
  if (!showErrors) return undefined;
  return errors[vital] || (vital === 'bloodPressureSystolic' ? errors.bloodPressure : undefined);
};

/** The one set of vital sign fields, with NEWS2 and the critical warning as the numbers go in. */
export function VitalsFields({
  idPrefix,
  value,
  onChange,
  assessment,
  showErrors,
}: VitalsFieldsProps) {
  const { news2, critical, isChild, bmi, errors } = assessment;
  const set = <K extends keyof VitalsEntry>(key: K, next: VitalsEntry[K]) =>
    onChange({ ...value, [key]: next });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 min-[360px]:grid-cols-2 sm:grid-cols-3">
        {READINGS.map(({ column, vital }) => (
          <VitalField
            key={column}
            id={`${idPrefix}-${column}`}
            vital={vital}
            value={value[column]}
            onValueChange={(next) => set(column, next)}
            error={errorFor(vital, value, errors, showErrors)}
            forChild={isChild}
          />
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-alertness`}>Alertness</Label>
          <Select
            value={value.consciousness}
            onValueChange={(next) => set('consciousness', next as VitalsEntry['consciousness'])}
          >
            <SelectTrigger id={`${idPrefix}-alertness`}>
              <SelectValue placeholder="Choose what you see" />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(CONSCIOUSNESS_LABEL).map(([level, label]) => (
                <SelectItem key={level} value={level}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium" aria-hidden="true">
            Breathing
          </p>
          <SegmentedControl
            label="Breathing room air or oxygen"
            value={value.onOxygen}
            onValueChange={(next) => set('onOxygen', next)}
            options={[
              { value: 'no', label: 'Room air' },
              { value: 'yes', label: 'On oxygen' },
            ]}
          />
        </div>
      </div>

      {/* One line is always here, so the form does not jump while the numbers go in. */}
      <div className="min-h-10 space-y-1 text-sm" aria-live="polite">
        {isChild ? (
          <p>
            NEWS2 is for adults, so there is no score under 16. The ranges above that change with
            age are left out: use the children's chart.
          </p>
        ) : news2 ? (
          <>
            <p className="font-semibold">{news2Line(news2)}</p>
            {news2.advice && <p>{news2.advice}</p>}
          </>
        ) : (
          <p className="text-muted-foreground">
            NEWS2 appears as you enter the readings. It is for adults, and not for use in pregnancy.
          </p>
        )}
        {bmi !== null && (
          <p className="text-muted-foreground">
            BMI <span className="font-semibold tabular-nums text-foreground">{bmi}</span>
          </p>
        )}
      </div>

      {critical.length > 0 && (
        <Alert variant="destructive">
          <OctagonAlert />
          <AlertDescription className="mb-0.5 font-semibold">
            Critical: the doctor must know now
          </AlertDescription>
          <AlertDescription>
            {critical.join(', ')}. Saving sends the doctor a notice. If the patient is getting
            worse, call first.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
