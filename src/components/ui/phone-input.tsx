import * as React from 'react';

import { Input } from '@/components/ui/input';
import { formatPhone } from '@/lib/format/phone';

type PhoneInputProps = Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> & {
  value: string | undefined;
  onChange: (value: string) => void;
};

/**
 * Accepts any pasted shape ("098400-12345", "+919840012345") and shows it grouped while the field
 * is not being edited. The stored value is what the person typed, because records are looked up by it.
 */
export const PhoneInput = React.forwardRef<HTMLInputElement, PhoneInputProps>(
  ({ value, onChange, onFocus, onBlur, ...props }, ref) => {
    const [editing, setEditing] = React.useState(false);
    return (
      <Input
        ref={ref}
        type="tel"
        inputMode="tel"
        value={editing ? (value ?? '') : formatPhone(value)}
        onChange={(event) => onChange(event.target.value.replace(/[^\d+()\s-]/g, ''))}
        onFocus={(event) => {
          setEditing(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setEditing(false);
          onBlur?.(event);
        }}
        {...props}
      />
    );
  }
);
PhoneInput.displayName = 'PhoneInput';
