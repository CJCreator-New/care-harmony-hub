import type { ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** One line of text for new allergies or medicines, separated by commas. */
export function RecordListField({
  id,
  label,
  note,
  hint,
  value,
  onChange,
  error,
  children,
}: {
  id: string;
  label: string;
  /** What the record says already. */
  note?: string;
  /** How to write it. It stays visible while typing, unlike a placeholder. */
  hint: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  children?: ReactNode;
}) {
  const describedBy = [note && `${id}-on-record`, `${id}-hint`, error && `${id}-error`]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {note && (
        <p id={`${id}-on-record`} className="break-words text-sm">
          {note}
        </p>
      )}
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
      />
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {hint}
      </p>
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
      {children}
    </div>
  );
}
