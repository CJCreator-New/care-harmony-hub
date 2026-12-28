import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface FieldProps {
  /** Same id as the control inside, so the label names it. */
  id: string;
  label: React.ReactNode;
  /** Shown under the control. Point the control's aria-describedby at `${id}-error`. */
  error?: string;
  className?: string;
  children: React.ReactNode;
}

/** A label above its control, for the inventory and supplier forms that keep their own state. */
export function Field({ id, label, error, className, children }: FieldProps) {
  return (
    <div className={cn('min-w-0 space-y-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
