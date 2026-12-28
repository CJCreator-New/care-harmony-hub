import * as React from 'react';
import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';

import { cn } from '@/lib/utils';

interface SegmentedControlProps<T extends string> {
  /** Names the choice for screen readers: "Priority". */
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  options: { value: T; label: React.ReactNode; count?: number }[];
  className?: string;
}

/** Two to five exclusive filters that stay visible. Use Tabs to switch panels, Select for more options. */
export function SegmentedControl<T extends string>({
  label,
  value,
  onValueChange,
  options,
  className,
}: SegmentedControlProps<T>) {
  return (
    <RadioGroupPrimitive.Root
      aria-label={label}
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      orientation="horizontal"
      className={cn(
        'inline-flex max-w-full gap-0.5 overflow-x-auto rounded-xl bg-accent p-1 dark:bg-muted [scrollbar-width:none]',
        className
      )}
    >
      {options.map((option) => (
        <RadioGroupPrimitive.Item
          key={option.value}
          value={option.value}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors duration-press hover:text-foreground focus-visible:-outline-offset-2 data-[state=checked]:bg-card data-[state=checked]:text-foreground data-[state=checked]:shadow-sm touch:h-11 dark:data-[state=checked]:bg-border"
        >
          {option.label}
          {option.count !== undefined && (
            <span className="text-xs tabular-nums text-muted-foreground">{option.count}</span>
          )}
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}
