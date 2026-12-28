import { useId } from 'react';

import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';

import { Field } from './Field';
import { dateText, parseExpiry, type PackProblems, type PackText } from './stock';

interface PackFieldsProps {
  value: PackText;
  onChange: (value: PackText) => void;
  problems: PackProblems;
  /** Says for screen readers which medicine the fields belong to, when there are several. */
  medicine?: string;
}

/** Batch number and expiry date, typed as they are printed on the pack. */
export function PackFields({ value, onChange, problems, medicine }: PackFieldsProps) {
  const id = useId();
  const suffix = medicine && <span className="sr-only">, {medicine}</span>;
  const date = parseExpiry(value.expiry);
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
      <Field id={`${id}-batch`} label={<>Batch number{suffix}</>} error={problems.batch}>
        <Input
          id={`${id}-batch`}
          autoComplete="off"
          autoCapitalize="characters"
          className="font-mono"
          value={value.batch}
          onChange={(event) => onChange({ ...value, batch: event.target.value })}
          aria-invalid={!!problems.batch}
          aria-describedby={problems.batch && `${id}-batch-error`}
        />
      </Field>
      <Field id={`${id}-expiry`} label={<>Expiry{suffix}</>} error={problems.expiry}>
        <Input
          id={`${id}-expiry`}
          autoComplete="off"
          placeholder="MM/YYYY"
          value={value.expiry}
          disabled={value.hasNoExpiry}
          onChange={(event) => onChange({ ...value, expiry: event.target.value })}
          aria-invalid={!!problems.expiry}
          aria-describedby={problems.expiry ? `${id}-expiry-error` : `${id}-expiry-hint`}
        />
        {!problems.expiry && !value.hasNoExpiry && (
          <p id={`${id}-expiry-hint`} className="text-sm text-muted-foreground">
            {date ? `Can be used until ${dateText(date)}` : 'As on the pack'}
          </p>
        )}
      </Field>
      <label
        htmlFor={`${id}-none`}
        className="col-span-2 flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm sm:min-h-9"
      >
        <Checkbox
          id={`${id}-none`}
          checked={value.hasNoExpiry}
          onCheckedChange={(checked) =>
            onChange({ ...value, expiry: '', hasNoExpiry: checked === true })
          }
        />
        <span>No expiry date on the pack{suffix}</span>
      </label>
    </div>
  );
}
