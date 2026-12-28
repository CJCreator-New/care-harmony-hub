import { OctagonAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Allergies on record. `sayWhenNone` also says that nobody has recorded any, which is not "none". */
export function AllergyLine({
  allergies,
  sayWhenNone = false,
  className,
}: {
  allergies: readonly string[] | null | undefined;
  sayWhenNone?: boolean;
  className?: string;
}) {
  const known = allergies?.filter(Boolean) ?? [];
  if (known.length === 0)
    return sayWhenNone ? (
      <p className={cn('text-sm', className)}>No allergies on record. Ask the patient.</p>
    ) : null;
  return (
    <p className={cn('flex items-start gap-1.5 text-sm font-medium text-destructive', className)}>
      <OctagonAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">Allergies: {known.join(', ')}</span>
    </p>
  );
}
