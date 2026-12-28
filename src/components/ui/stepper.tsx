import { Check } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface Step {
  id: string | number;
  label: string;
}

interface StepperProps {
  /** Names the process: "Hospital registration". */
  label: string;
  steps: Step[];
  /** Zero-based index of the current step. */
  current: number;
  /** When given, finished steps become buttons that go back. */
  onStepSelect?: (index: number) => void;
  className?: string;
}

/** Progress through a fixed sequence. Narrow containers show "Step 2 of 5" and a bar instead of every label. */
export function Stepper({ label, steps, current, onStepSelect, className }: StepperProps) {
  return (
    <nav aria-label={label} className={className}>
      <div className="md:hidden">
        <p className="flex items-baseline justify-between gap-4 text-sm">
          <span className="font-medium">{steps[current]?.label}</span>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            Step {current + 1} of {steps.length}
          </span>
        </p>
        <div className="mt-2 flex gap-1" aria-hidden="true">
          {steps.map((step, index) => (
            <span
              key={step.id}
              className={cn(
                'h-1 flex-1 rounded-full',
                index <= current ? 'bg-primary' : 'bg-border-strong'
              )}
            />
          ))}
        </div>
      </div>
      <ol className="hidden items-center gap-2 md:flex">
        {steps.map((step, index) => {
          const isDone = index < current;
          const isCurrent = index === current;
          const content = (
            <>
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
                  isDone && 'border-primary bg-primary text-primary-foreground',
                  isCurrent && 'border-2 border-primary text-primary',
                  !isDone && !isCurrent && 'border-border-strong text-muted-foreground'
                )}
              >
                {isDone ? <Check className="size-3.5" aria-hidden="true" /> : index + 1}
              </span>
              <span
                className={cn(
                  'truncate text-sm',
                  isCurrent ? 'font-medium' : 'text-muted-foreground'
                )}
              >
                {step.label}
                {isDone && <span className="sr-only"> (done)</span>}
              </span>
            </>
          );
          return (
            <li
              key={step.id}
              aria-current={isCurrent ? 'step' : undefined}
              className="flex min-w-0 flex-1 items-center gap-2 last:flex-none"
            >
              {isDone && onStepSelect ? (
                <button
                  type="button"
                  onClick={() => onStepSelect(index)}
                  className="flex min-w-0 items-center gap-2 rounded-md hover:underline"
                >
                  {content}
                </button>
              ) : (
                <span className="flex min-w-0 items-center gap-2">{content}</span>
              )}
              {index < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn('h-px min-w-4 flex-1', isDone ? 'bg-primary' : 'bg-border-strong')}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
