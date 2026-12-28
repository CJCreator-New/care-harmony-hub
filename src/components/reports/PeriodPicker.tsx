import { useId, useState } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PERIODS, periodProblem, type Period, type PeriodKey } from './period';

interface PeriodPickerProps {
  value: PeriodKey;
  period: Period;
  onChange: (key: PeriodKey, period: Period) => void;
}

/** Which days the report covers. Two days that make no sense stay in the fields and change nothing. */
export function PeriodPicker({ value, period, onChange }: PeriodPickerProps) {
  const id = useId();
  const [draft, setDraft] = useState<Period | null>(null);
  const shown = draft ?? period;
  const problem = draft ? periodProblem(draft) : undefined;

  const change = (days: Partial<Period>) => {
    const next = { ...shown, ...days };
    const isUsable = !periodProblem(next);
    setDraft(isUsable ? null : next);
    if (isUsable) onChange('other', next);
  };

  const day = (side: keyof Period, label: string) => (
    <div className="min-w-0 flex-1 space-y-1">
      <Label htmlFor={`${id}-${side}`}>{label}</Label>
      <Input
        id={`${id}-${side}`}
        type="date"
        value={shown[side]}
        onChange={(event) => change({ [side]: event.target.value })}
        aria-invalid={!!problem}
        aria-describedby={problem ? `${id}-problem` : undefined}
      />
    </div>
  );

  return (
    <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
      <Select
        value={value}
        onValueChange={(key) => {
          setDraft(null);
          onChange(key as PeriodKey, period);
        }}
      >
        <SelectTrigger aria-label="Days in the report" className="w-full sm:w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PERIODS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {value === 'other' && (
        <div className="flex w-full flex-wrap gap-3 sm:w-auto">
          {day('from', 'First day')}
          {day('to', 'Last day')}
        </div>
      )}
      {problem && (
        <p id={`${id}-problem`} role="alert" className="w-full text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
