import type { InputHTMLAttributes, ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLatestVitals } from '@/hooks/useVitalSigns';
import { format } from 'date-fns';
import { inferTemperatureUnit } from '@/modules/vital-signs';
import {
  HEIGHT_UNITS,
  TEMPERATURE_UNITS,
  WEIGHT_UNITS,
  buildNurseVitalsPatch,
  heightNeedsUnit,
  isTemperatureUnit,
  switchTemperatureUnit,
  switchWeightUnit,
  weightNeedsUnit,
} from './consultationVitals';
import { addPrompts, HISTORY_PROMPTS } from '../prompts';
import type { UpdateVisit, VisitDraft } from '../useVisitDraft';
import { NEEDED } from '../visitRules';
import { StepHeading, StepSection } from './StepSection';

function UnitToggle<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: unknown;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={`${name} unit`}
      className="inline-flex shrink-0 rounded-md border"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          aria-label={`${name} in ${o.label}`}
          onClick={() => onChange(o.value)}
          className={`h-6 min-w-7 px-1.5 text-xs font-medium first:rounded-l-md last:rounded-r-md ${
            value === o.value
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-muted'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface VitalInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  id: string;
  label: string;
  /** Unit switch, for measurements whose unit the doctor must state. */
  unit?: ReactNode;
  hint?: ReactNode;
  onValueChange: (value: string) => void;
}

function VitalInput({ id, label, unit, hint, onValueChange, ...input }: VitalInputProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {unit}
      </div>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onValueChange(e.target.value)}
        {...input}
      />
      {hint && <div id={`${id}-hint`}>{hint}</div>}
    </div>
  );
}

interface ChiefComplaintStepProps {
  data: Partial<VisitDraft>;
  onUpdate: UpdateVisit;
  patient?: {
    id: string;
    first_name: string;
    last_name: string;
  };
}

export function ChiefComplaintStep({ data, onUpdate, patient }: ChiefComplaintStepProps) {
  const vitals = data.vitals || {};
  const { data: latestVitals, isLoading: vitalsLoading } = useLatestVitals(patient?.id || '');

  // Only fill fields the doctor has NOT already entered — prevents silent overwrite.
  // Weight/height are copied without a unit (CLIN-09): the doctor must state it.
  const handleUseNurseVitals = () => {
    const patch = buildNurseVitalsPatch(vitals, latestVitals);
    if (Object.keys(patch).length > 0) {
      onUpdate('vitals', { ...vitals, ...patch });
    }
  };

  const handleVitalsChange = (key: string, value: string) => {
    onUpdate('vitals', { ...vitals, [key]: value });
  };

  const statedTemperatureUnit = isTemperatureUnit(vitals.temperature_unit)
    ? vitals.temperature_unit
    : undefined;
  const inferredTemperatureUnit =
    !statedTemperatureUnit && vitals.temperature
      ? inferTemperatureUnit(parseFloat(vitals.temperature))
      : undefined;

  return (
    <div className="space-y-6">
      <StepHeading
        title="Chief complaint and history"
        description="Why the patient came, and the story behind it."
      />

      <div className="space-y-2">
        <Label htmlFor="chief_complaint">Chief complaint *</Label>
        <Textarea
          id="chief_complaint"
          placeholder="In the patient's own words"
          className="min-h-20"
          aria-required="true"
          aria-describedby="chief_complaint-hint"
          value={data.chief_complaint || ''}
          onChange={(e) => onUpdate('chief_complaint', e.target.value)}
        />
        <p id="chief_complaint-hint" className="text-sm text-muted-foreground">
          {NEEDED.complaint}
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="history">History</Label>
        <Textarea
          id="history"
          className="min-h-36"
          aria-describedby="history-hint"
          value={data.history_of_present_illness || ''}
          onChange={(e) => onUpdate('history_of_present_illness', e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p id="history-hint" className="text-sm text-muted-foreground">
            Write freely, or add prompts. Prompts you leave empty are not saved.
          </p>
          <div role="group" aria-label="Add prompts" className="flex flex-wrap gap-1.5">
            {Object.entries(HISTORY_PROMPTS).map(([name, prompts]) => (
              <Button
                key={name}
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  onUpdate('history_of_present_illness', (now) => addPrompts(now, prompts))
                }
              >
                {name}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <StepSection title="Vital signs">
        {vitalsLoading && (
          <Skeleton role="status" aria-label="Loading nurse vitals" className="h-12 w-full" />
        )}
        {latestVitals && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-muted px-4 py-3 text-sm"
          >
            <p className="min-w-0">
              <span className="font-medium">Nurse vitals available</span>
              {latestVitals.recorder && (
                <>
                  {' '}
                  recorded by {latestVitals.recorder.first_name} {latestVitals.recorder.last_name}
                </>
              )}
              {latestVitals.recorded_at && (
                <>, {format(new Date(latestVitals.recorded_at), 'd MMM yyyy, HH:mm')}</>
              )}
            </p>
            <Button type="button" size="sm" variant="outline" onClick={handleUseNurseVitals}>
              Use these vitals
            </Button>
          </div>
        )}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9.25rem,100%),1fr))] gap-4">
          <VitalInput
            id="consult-temperature"
            label="Temperature"
            step="0.1"
            placeholder={statedTemperatureUnit === 'fahrenheit' ? '98.6' : '37.0'}
            value={vitals.temperature || ''}
            onValueChange={(value) => handleVitalsChange('temperature', value)}
            unit={
              <UnitToggle
                name="Temperature"
                value={statedTemperatureUnit ?? inferredTemperatureUnit}
                options={TEMPERATURE_UNITS}
                onChange={(unit) =>
                  onUpdate('vitals', { ...vitals, ...switchTemperatureUnit(vitals, unit) })
                }
              />
            }
            hint={
              inferredTemperatureUnit && (
                <p className="text-xs text-muted-foreground">
                  Unit not stated; read as {inferredTemperatureUnit === 'celsius' ? '°C' : '°F'}{' '}
                  from the value.
                </p>
              )
            }
          />
          <VitalInput
            id="consult-heart-rate"
            label="Heart rate (/min)"
            placeholder="72"
            value={vitals.heart_rate || ''}
            onValueChange={(value) => handleVitalsChange('heart_rate', value)}
          />
          <VitalInput
            id="consult-blood-pressure"
            label="Blood pressure"
            type="text"
            inputMode="text"
            placeholder="120/80"
            value={vitals.blood_pressure || ''}
            onValueChange={(value) => handleVitalsChange('blood_pressure', value)}
          />
          <VitalInput
            id="consult-respiratory-rate"
            label="Breathing rate (/min)"
            placeholder="16"
            value={vitals.respiratory_rate || ''}
            onValueChange={(value) => handleVitalsChange('respiratory_rate', value)}
          />
          <VitalInput
            id="consult-oxygen"
            label="SpO₂ (%)"
            placeholder="98"
            value={vitals.oxygen_saturation || ''}
            onValueChange={(value) => handleVitalsChange('oxygen_saturation', value)}
          />
          <VitalInput
            id="consult-weight"
            label="Weight"
            step="0.1"
            placeholder={vitals.weight_unit === 'lb' ? '150' : '70'}
            value={vitals.weight || ''}
            onValueChange={(value) => handleVitalsChange('weight', value)}
            aria-invalid={weightNeedsUnit(vitals)}
            unit={
              <UnitToggle
                name="Weight"
                value={vitals.weight_unit}
                options={WEIGHT_UNITS}
                onChange={(unit) =>
                  onUpdate('vitals', { ...vitals, ...switchWeightUnit(vitals, unit) })
                }
              />
            }
            hint={
              weightNeedsUnit(vitals) && (
                <p role="alert" className="text-sm font-medium text-warning">
                  Select kg or lb. Weight without a unit is not used for dose checks.
                </p>
              )
            }
          />
          <VitalInput
            id="consult-height"
            label="Height"
            placeholder={vitals.height_unit === 'in' ? '68' : '170'}
            value={vitals.height || ''}
            onValueChange={(value) => handleVitalsChange('height', value)}
            aria-invalid={heightNeedsUnit(vitals)}
            unit={
              <UnitToggle
                name="Height"
                value={vitals.height_unit}
                options={HEIGHT_UNITS}
                onChange={(unit) => handleVitalsChange('height_unit', unit)}
              />
            }
            hint={
              heightNeedsUnit(vitals) && (
                <p role="alert" className="text-sm font-medium text-warning">
                  Select cm or in.
                </p>
              )
            }
          />
          <VitalInput
            id="consult-pain"
            label="Pain (0-10)"
            min="0"
            max="10"
            placeholder="0"
            value={vitals.pain_level || ''}
            onValueChange={(value) => handleVitalsChange('pain_level', value)}
          />
        </div>
      </StepSection>
    </div>
  );
}
