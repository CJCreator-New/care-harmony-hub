import React, { useState, useEffect } from 'react';
import { Search } from 'lucide-react';
import { DataError } from '@/components/common/DataStatus';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useCPTCodes } from '@/hooks/useCPTCodes';
import { formatCurrency } from '@/lib/format';
import { StepSection } from './steps/StepSection';

interface CPTCodeMapperProps {
  selectedCodes: string[];
  onChange: (codes: string[]) => void;
  diagnosisCode?: string;
}

export const CPTCodeMapper: React.FC<CPTCodeMapperProps> = ({
  selectedCodes,
  onChange,
  diagnosisCode,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const { cptCodes, loading, error, searchCPTCodes } = useCPTCodes();

  useEffect(() => {
    if (searchTerm.length >= 2) {
      searchCPTCodes(searchTerm);
    }
  }, [searchTerm, searchCPTCodes]);

  const filteredCodes = searchTerm.length >= 2 ? cptCodes : cptCodes.slice(0, 20); // Show first 20 if no search

  const handleAddCode = (code: string) => {
    if (!selectedCodes.includes(code)) {
      onChange([...selectedCodes, code]);
    }
  };

  const handleRemoveCode = (code: string) => {
    onChange(selectedCodes.filter((c) => c !== code));
  };

  const getSelectedCodeDetails = (code: string) => {
    return cptCodes.find((c) => c.code === code);
  };

  const totalFee = selectedCodes.reduce((sum, code) => {
    const cptCode = getSelectedCodeDetails(code);
    return sum + (cptCode?.base_fee || 0);
  }, 0);

  return (
    <StepSection
      title="CPT Code Selection"
      description="Select appropriate CPT codes for billing based on the diagnosis and procedures performed."
    >
      {selectedCodes.length > 0 && (
        <div>
          <ul aria-label="Selected codes" className="divide-y border-y">
            {selectedCodes.map((code) => {
              const details = getSelectedCodeDetails(code);
              return (
                <li key={code} className="flex items-center gap-3 py-2 text-sm">
                  <span className="identifier w-14 shrink-0">{code}</span>
                  <span className="min-w-0 flex-1">{details?.description}</span>
                  {details?.base_fee != null && (
                    <span className="tabular-nums">{formatCurrency(details.base_fee)}</span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveCode(code)}
                    aria-label={`Remove ${code}`}
                  >
                    Remove
                  </Button>
                </li>
              );
            })}
          </ul>
          <p className="flex justify-between gap-4 py-2 text-sm font-medium">
            <span>Total</span>
            <span className="tabular-nums">{formatCurrency(totalFee)}</span>
          </p>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="cpt-search">Find a procedure code</Label>
        <div className="relative">
          <Search
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="cpt-search"
            type="search"
            autoComplete="off"
            placeholder="Search CPT codes..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        {diagnosisCode && (
          <p className="text-sm text-muted-foreground">
            For diagnosis {diagnosisCode}, consider E&M codes (99213-99215) plus any
            procedure-specific codes.
          </p>
        )}
      </div>

      {error ? (
        <DataError resource="CPT codes" />
      ) : loading && filteredCodes.length === 0 ? (
        <Skeleton role="status" aria-label="Loading CPT codes" className="h-24 w-full" />
      ) : filteredCodes.length > 0 ? (
        <ul
          aria-label="Available CPT codes"
          className="max-h-60 divide-y overflow-y-auto rounded-lg border"
        >
          {filteredCodes.map((code) => (
            <li key={code.code} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="identifier w-14 shrink-0">{code.code}</span>
              <span className="min-w-0 flex-1">
                {code.description}
                <span className="block text-muted-foreground">
                  {code.category}
                  {code.base_fee != null && `, base fee ${formatCurrency(code.base_fee)}`}
                </span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleAddCode(code.code)}
                disabled={selectedCodes.includes(code.code)}
                aria-label={`Add ${code.code}`}
              >
                {selectedCodes.includes(code.code) ? 'Added' : 'Add'}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          {searchTerm.length >= 2
            ? `No CPT codes found for "${searchTerm}"`
            : 'Type at least 2 characters to search CPT codes'}
        </p>
      )}
    </StepSection>
  );
};
