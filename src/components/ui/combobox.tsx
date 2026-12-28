import * as React from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export interface ComboboxOption {
  value: string;
  label: string;
  /** Second line that tells apart people with the same name: an MRN or a department. */
  detail?: string;
}

interface ComboboxProps {
  id?: string;
  options: ComboboxOption[];
  value: string;
  onValueChange: (value: string) => void;
  /** "Choose a patient". */
  placeholder: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  'aria-required'?: boolean;
  /** The options are still loading. */
  'aria-busy'?: boolean;
}

/** Typeahead over a list that is too long for a Select. Matches every typed word, in any order. */
export function Combobox({
  id,
  options,
  value,
  onValueChange,
  placeholder,
  searchPlaceholder = 'Type to filter',
  emptyMessage = 'Nothing matches. Check the spelling or clear the filter.',
  disabled,
  className,
  ...aria
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(0);
  const listId = React.useId();
  const selected = options.find((option) => option.value === value);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = options.filter((option) => {
    const text = `${option.label} ${option.detail ?? ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });

  const choose = (option: ComboboxOption | undefined) => {
    if (!option) return;
    onValueChange(option.value);
    setOpen(false);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const last = matches.length - 1;
    const next = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setActive(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(matches[active]);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setQuery('');
        setActive(
          Math.max(
            0,
            options.findIndex((option) => option.value === value)
          )
        );
      }}
    >
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          disabled={disabled}
          className={cn(
            'flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 text-left text-sm transition-colors duration-press hover:border-foreground/60 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 aria-[invalid=true]:border-destructive aria-[invalid=true]:bg-destructive-subtle touch:h-11',
            className
          )}
          {...aria}
        >
          <span className={cn('truncate', !selected && 'text-muted-foreground')}>
            {selected?.label ?? placeholder}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[max(var(--radix-popover-trigger-width),16rem)] p-1"
      >
        <Input
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
          aria-label={searchPlaceholder}
          placeholder={searchPlaceholder}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
        />
        <ul
          id={listId}
          role="listbox"
          aria-label={placeholder}
          className="mt-1 max-h-64 overflow-y-auto"
        >
          {matches.map((option, index) => (
            <li
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={option.value === value}
              onPointerMove={() => setActive(index)}
              onClick={() => choose(option)}
              className={cn(
                'flex cursor-default items-center gap-2 rounded-lg px-2 py-2 text-sm',
                index === active && 'bg-accent'
              )}
            >
              <Check
                className={cn('size-4 shrink-0', option.value !== value && 'invisible')}
                aria-hidden="true"
              />
              <span className="min-w-0">
                <span className="block truncate">{option.label}</span>
                {option.detail && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {option.detail}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
        <p
          role="status"
          className={cn(
            'px-2 text-sm text-muted-foreground',
            matches.length === 0 && 'py-6 text-center'
          )}
        >
          {matches.length === 0 ? (
            emptyMessage
          ) : (
            <span className="sr-only">{matches.length} matches</span>
          )}
        </p>
      </PopoverContent>
    </Popover>
  );
}
