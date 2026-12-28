import * as React from 'react';
import { Search } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type SearchFieldProps = Omit<React.ComponentProps<typeof Input>, 'onChange' | 'type' | 'value'> & {
  /** Says what is searched. Read out, because the placeholder disappears while typing. */
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/** Search box for front-desk lists and pickers. `className` sizes the box, not the input. */
export const SearchField = React.forwardRef<HTMLInputElement, SearchFieldProps>(
  ({ label, value, onChange, className, ...props }, ref) => (
    <div className={cn('relative', className)}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        ref={ref}
        type="search"
        aria-label={label}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...props}
        className="pl-9"
      />
    </div>
  )
);
SearchField.displayName = 'SearchField';
