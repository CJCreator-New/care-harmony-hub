import { useId, useState } from 'react';
import { Loader2, Search } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useICD10Codes } from '@/hooks/useICD10Codes';
import { cn } from '@/lib/utils';
import { ICD10Code } from '@/types/icd10';

interface ICD10AutocompleteProps {
  onSelect: (code: ICD10Code) => void;
  /** Adds what was typed in the doctor's own words, without a code. */
  onAddText?: (text: string) => void;
  label?: string;
  placeholder?: string;
  className?: string;
}

/** Search box with the matching codes listed below it. The list stays in the flow, so it fits any width. */
export function ICD10Autocomplete({
  onSelect,
  onAddText,
  label = 'Find a diagnosis',
  placeholder = 'Name or ICD-10 code',
  className,
}: ICD10AutocompleteProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const inputId = useId();
  const { data: codes, isFetching, isError, refetch } = useICD10Codes(searchTerm);
  const isSearching = searchTerm.trim().length >= 2;

  const handleSelect = (code: ICD10Code) => {
    onSelect(code);
    setSearchTerm('');
  };

  return (
    <div className={cn('space-y-2', className)}>
      <Label htmlFor={inputId}>{label}</Label>
      <div className="relative">
        <Search
          className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id={inputId}
          type="search"
          autoComplete="off"
          placeholder={placeholder}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="px-9"
        />
        {isSearching && isFetching && (
          <Loader2
            role="status"
            aria-label="Searching"
            className="absolute right-9 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
          />
        )}
      </div>

      {isSearching && isError ? (
        <DataError resource="ICD-10 codes" onRetry={() => refetch()} />
      ) : isSearching && codes?.length ? (
        <ul
          aria-label="Matching ICD-10 codes"
          className="max-h-72 divide-y overflow-y-auto rounded-lg border"
        >
          {codes.map((code) => (
            <li key={code.id}>
              <button
                type="button"
                onClick={() => handleSelect(code)}
                className="flex w-full items-baseline gap-3 px-3 py-2.5 text-left hover:bg-accent focus-visible:-outline-offset-2"
              >
                <span className="identifier w-16 shrink-0">{code.code}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{code.short_description}</span>
                  {code.long_description && code.long_description !== code.short_description && (
                    <span className="block text-sm text-muted-foreground">
                      {code.long_description}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : isSearching && !isFetching ? (
        <p role="status" className="text-sm text-muted-foreground">
          No ICD-10 code matches &quot;{searchTerm.trim()}&quot;
        </p>
      ) : null}

      {isSearching && onAddText && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-auto min-h-8 max-w-full whitespace-normal py-1.5 text-left"
          onClick={() => {
            onAddText(searchTerm.trim());
            setSearchTerm('');
          }}
        >
          Add &quot;{searchTerm.trim()}&quot; without a code
        </Button>
      )}
    </div>
  );
}
