import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';

import type { FreeTime } from '@/lib/hooks/appointments';

const PARTS_OF_DAY = [
  { label: 'Morning', until: '12:00' },
  { label: 'Afternoon', until: '17:00' },
  { label: 'Evening', until: '24:00' },
];

const partOf = (time: string) => PARTS_OF_DAY.find(({ until }) => time < until)?.label;

interface TimeChoiceProps {
  id?: string;
  times: FreeTime[];
  value: string;
  onChange: (start: string) => void;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

/** Every free time of the day, one press away. */
export function TimeChoice({ times, value, onChange, ...props }: TimeChoiceProps) {
  return (
    <RadioGroupPrimitive.Root
      {...props}
      aria-label="Free times"
      value={value}
      onValueChange={onChange}
      className="max-h-56 space-y-3 overflow-y-auto p-0.5"
    >
      {PARTS_OF_DAY.map(({ label }) => {
        const inPart = times.filter((time) => partOf(time.start) === label);
        if (inPart.length === 0) return null;
        return (
          <div key={label} className="space-y-1.5">
            <p className="text-xs text-muted-foreground">{label}</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-1.5">
              {inPart.map((time) => (
                <RadioGroupPrimitive.Item
                  key={time.start}
                  value={time.start}
                  className="h-9 rounded-lg border bg-card text-sm tabular-nums transition-colors duration-press hover:border-foreground/60 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:font-semibold data-[state=checked]:text-primary-foreground touch:h-11"
                >
                  {time.start}
                </RadioGroupPrimitive.Item>
              ))}
            </div>
          </div>
        );
      })}
    </RadioGroupPrimitive.Root>
  );
}
