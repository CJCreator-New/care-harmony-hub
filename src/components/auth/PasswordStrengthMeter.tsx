import { Check, Circle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PASSWORD_RULES } from '@/utils/passwordPolicy';

interface PasswordStrengthMeterProps {
  password: string;
  id?: string;
  className?: string;
}

/** Ticks off the password rules while someone types. Link it to the field with aria-describedby. */
export function PasswordStrengthMeter({ password, id, className }: PasswordStrengthMeterProps) {
  return (
    <ul id={id} className={cn('grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2', className)}>
      {PASSWORD_RULES.map(({ label, isMet }) => {
        const met = isMet(password);
        return (
          <li
            key={label}
            className={cn('flex items-center gap-1.5', !met && 'text-muted-foreground')}
          >
            {met ? (
              <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" />
            ) : (
              <Circle className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            {label}
            {met && <span className="sr-only">, done</span>}
          </li>
        );
      })}
    </ul>
  );
}
