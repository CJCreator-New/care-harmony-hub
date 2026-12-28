import { useId } from 'react';

import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';

interface ChoiceGroupProps<T extends string> {
  label: React.ReactNode;
  /** Empty until somebody answers. */
  value: T | '';
  onValueChange: (value: T) => void;
  options: readonly { value: T; label: string; detail?: string }[];
  /** Options side by side where there is room. */
  columns?: 2 | 3;
}

/** A question with a few answers that are all visible. Nothing is chosen in advance. */
export function ChoiceGroup<T extends string>({
  label,
  value,
  onValueChange,
  options,
  columns,
}: ChoiceGroupProps<T>) {
  const id = useId();
  return (
    <div className="space-y-2">
      <p id={id} className="text-sm font-medium">
        {label}
      </p>
      <RadioGroup
        aria-labelledby={id}
        value={value}
        onValueChange={(next) => onValueChange(next as T)}
        className={cn(columns === 2 && 'sm:grid-cols-2', columns === 3 && 'sm:grid-cols-3')}
      >
        {options.map((option) => (
          <label
            key={option.value}
            htmlFor={`${id}-${option.value}`}
            className={cn(
              'flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors duration-press hover:bg-accent',
              value === option.value && 'border-primary'
            )}
          >
            <RadioGroupItem id={`${id}-${option.value}`} value={option.value} />
            <span className="min-w-0 break-words">
              {option.label}
              {option.detail && (
                <span className="block text-muted-foreground">{option.detail}</span>
              )}
            </span>
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}
