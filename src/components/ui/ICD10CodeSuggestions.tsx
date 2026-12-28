import React, { useState, useEffect, useCallback } from 'react';
import { useClinicalCodingService, ClinicalCodeMapping } from '@/lib/medical/ClinicalCodingService';
import { ICD10Suggestion } from '@/lib/medical/ICD10Service';
import { describeConfidence } from '@/components/ai/confidence';
import { DataError } from '@/components/common/DataStatus';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SkeletonList } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface ICD10CodeSuggestionsProps {
  clinicalText: string;
  onCodeSelected?: (code: ICD10Suggestion) => void;
  onCodesConfirmed?: (codes: ICD10Suggestion[]) => void;
  selectedCodes?: ICD10Suggestion[];
  className?: string;
}

export const ICD10CodeSuggestions: React.FC<ICD10CodeSuggestionsProps> = ({
  clinicalText,
  onCodeSelected,
  onCodesConfirmed,
  selectedCodes = [],
  className,
}) => {
  const [analysis, setAnalysis] = useState<ClinicalCodeMapping | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localSelectedCodes, setLocalSelectedCodes] = useState<ICD10Suggestion[]>(selectedCodes);

  const clinicalCodingService = useClinicalCodingService();

  // Update local state when selectedCodes prop changes
  useEffect(() => {
    setLocalSelectedCodes(selectedCodes);
  }, [selectedCodes]);

  const analyzeText = useCallback(async () => {
    if (!clinicalText.trim()) {
      setAnalysis(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await clinicalCodingService.analyzeClinicalText(clinicalText);
      setAnalysis(result);
    } catch (err) {
      setError('Failed to analyze clinical text for ICD-10 codes');
      console.error('ICD-10 analysis error:', err);
    } finally {
      setLoading(false);
    }
  }, [clinicalText, clinicalCodingService]);

  // Analyze text when clinicalText changes
  useEffect(() => {
    const debounceTimer = setTimeout(analyzeText, 500);
    return () => clearTimeout(debounceTimer);
  }, [analyzeText]);

  const handleCodeToggle = (code: ICD10Suggestion) => {
    const isSelected = localSelectedCodes.some((selected) => selected.code === code.code);

    let newSelectedCodes: ICD10Suggestion[];
    if (isSelected) {
      newSelectedCodes = localSelectedCodes.filter((selected) => selected.code !== code.code);
    } else {
      newSelectedCodes = [...localSelectedCodes, code];
    }

    setLocalSelectedCodes(newSelectedCodes);
    onCodeSelected?.(code);
  };

  const handleConfirmCodes = () => {
    onCodesConfirmed?.(localSelectedCodes);
  };

  const isSelected = (code: ICD10Suggestion) =>
    localSelectedCodes.some((selected) => selected.code === code.code);

  const context = analysis?.clinicalContext;
  const detected = [
    { label: 'Symptoms', items: context?.symptoms ?? [] },
    { label: 'Diagnoses', items: context?.diagnoses ?? [] },
    { label: 'Procedures', items: context?.procedures ?? [] },
  ].filter(({ items }) => items.length > 0);

  return (
    <section
      aria-labelledby="icd10-suggestions"
      className={cn('space-y-3 border-t pt-4 text-sm', className)}
    >
      <h3 id="icd10-suggestions" className="text-base font-semibold">
        ICD-10 Code Suggestions
      </h3>

      {loading ? (
        <div role="status" aria-label="Analyzing clinical text">
          <SkeletonList items={3} />
        </div>
      ) : error ? (
        <DataError resource="ICD-10 code suggestions" onRetry={analyzeText} />
      ) : !analysis ? (
        <p className="text-muted-foreground">Enter clinical text to get ICD-10 code suggestions.</p>
      ) : (
        <>
          {detected.length > 0 && (
            <p className="text-muted-foreground">
              Found in the text.{' '}
              {detected.map(({ label, items }) => `${label}: ${items.join(', ')}.`).join(' ')}
            </p>
          )}
          {(analysis.primaryCode || analysis.secondaryCodes.length > 0) && (
            <ul className="max-h-96 divide-y overflow-y-auto border-y">
              {analysis.primaryCode && (
                <CodeSuggestionRow
                  suggestion={analysis.primaryCode}
                  system="ICD-10"
                  tag="Best match"
                  selected={isSelected(analysis.primaryCode)}
                  onToggle={() => handleCodeToggle(analysis.primaryCode!)}
                />
              )}
              {analysis.secondaryCodes.map((code) => (
                <CodeSuggestionRow
                  key={code.code}
                  suggestion={code}
                  system="ICD-10"
                  selected={isSelected(code)}
                  onToggle={() => handleCodeToggle(code)}
                />
              ))}
            </ul>
          )}
          <p className="text-muted-foreground">{analysis.reasoning}</p>
        </>
      )}

      {!loading && !error && analysis && localSelectedCodes.length > 0 && (
        <div className="space-y-2">
          <p>
            <span className="font-medium">Selected codes ({localSelectedCodes.length}):</span>{' '}
            {localSelectedCodes.map((code) => code.code).join(', ')}
          </p>
          <Button onClick={handleConfirmCodes} size="sm">
            Confirm Selected Codes
          </Button>
        </div>
      )}
    </section>
  );
};

interface CodeSuggestionRowProps {
  suggestion: {
    code: string;
    description: string;
    category: string;
    confidence: number;
    matchedKeywords?: string[];
    notes?: string;
  };
  /** The code system, for the button's name: "Add ICD-10 code I10". */
  system: 'ICD-10' | 'CPT';
  tag?: string;
  selected: boolean;
  onToggle: () => void;
}

/** One suggested code with its confidence and the button that adds or removes it. */
export function CodeSuggestionRow({
  suggestion,
  system,
  tag,
  selected,
  onToggle,
}: CodeSuggestionRowProps) {
  return (
    <li className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0 space-y-0.5">
        <p className="flex flex-wrap items-center gap-2">
          <span className="identifier font-medium">{suggestion.code}</span>
          {tag && <Badge variant="secondary">{tag}</Badge>}
          {selected && <Badge variant="outline">Selected</Badge>}
        </p>
        <p className="break-words">{suggestion.description}</p>
        <p className="text-muted-foreground">
          {[
            describeConfidence(suggestion.confidence),
            suggestion.category,
            suggestion.matchedKeywords?.length &&
              `matched ${suggestion.matchedKeywords.join(', ')}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {suggestion.notes && <p className="text-muted-foreground">{suggestion.notes}</p>}
      </div>
      <Button size="sm" variant="outline" onClick={onToggle}>
        {selected ? 'Remove' : 'Add'}
        <span className="sr-only">
          {' '}
          {system} code {suggestion.code}
        </span>
      </Button>
    </li>
  );
}
