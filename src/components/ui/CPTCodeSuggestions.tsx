import React, { useState, useEffect, useCallback } from 'react';
import { useClinicalCodingService, ClinicalCodeMapping } from '@/lib/medical/ClinicalCodingService';
import { CPTSuggestion } from '@/lib/medical/CPTService';
import { DataError } from '@/components/common/DataStatus';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CodeSuggestionRow } from '@/components/ui/ICD10CodeSuggestions';
import { SkeletonList } from '@/components/ui/skeleton';
import { TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

interface CPTCodeSuggestionsProps {
  clinicalText: string;
  onCodeSelected?: (code: CPTSuggestion) => void;
  onCodesConfirmed?: (codes: CPTSuggestion[]) => void;
  selectedCodes?: CPTSuggestion[];
  className?: string;
}

export const CPTCodeSuggestions: React.FC<CPTCodeSuggestionsProps> = ({
  clinicalText,
  onCodeSelected,
  onCodesConfirmed,
  selectedCodes = [],
  className,
}) => {
  const [analysis, setAnalysis] = useState<ClinicalCodeMapping | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [billingIssues, setBillingIssues] = useState<string[]>([]);

  const clinicalCodingService = useClinicalCodingService();

  const analyzeText = useCallback(async () => {
    if (!clinicalText.trim()) {
      setAnalysis(null);
      setBillingIssues([]);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await clinicalCodingService.analyzeClinicalText(clinicalText);
      setAnalysis(result);
      const validation = clinicalCodingService.validateBillingAccuracy(result.cptCodes);
      setBillingIssues(validation.issues);
    } catch (err) {
      console.error('Error analyzing clinical text for CPT codes:', err);
      setError('Failed to analyze clinical text for CPT codes');
      setAnalysis(null);
    } finally {
      setLoading(false);
    }
  }, [clinicalText, clinicalCodingService]);

  useEffect(() => {
    analyzeText();
  }, [analyzeText]);

  const handleCodeSelect = (code: CPTSuggestion) => {
    onCodeSelected?.(code);
  };

  const handleConfirmCodes = () => {
    onCodesConfirmed?.(selectedCodes);
  };

  const suggestions = analysis?.cptCodes || [];

  return (
    <section
      aria-labelledby="cpt-suggestions"
      className={cn('space-y-3 border-t pt-4 text-sm', className)}
    >
      <h3 id="cpt-suggestions" className="text-base font-semibold">
        CPT Code Suggestions
      </h3>

      {loading ? (
        <div role="status" aria-label="Analyzing for CPT codes">
          <SkeletonList items={3} />
        </div>
      ) : error ? (
        <DataError resource="CPT code suggestions" onRetry={analyzeText} />
      ) : (
        <>
          {billingIssues.length > 0 && (
            <Alert variant="warning">
              <TriangleAlert aria-hidden="true" />
              <AlertTitle>Billing validation</AlertTitle>
              <AlertDescription>{billingIssues.join(' ')}</AlertDescription>
            </Alert>
          )}
          {suggestions.length === 0 ? (
            <p className="text-muted-foreground">
              No CPT code suggestions found for the provided clinical text. Try including procedure
              names or diagnoses.
            </p>
          ) : (
            <>
              <ul className="max-h-96 divide-y overflow-y-auto border-y">
                {suggestions.map((suggestion, index) => (
                  <CodeSuggestionRow
                    key={`${suggestion.code}-${index}`}
                    suggestion={suggestion}
                    system="CPT"
                    selected={selectedCodes.some((code) => code.code === suggestion.code)}
                    onToggle={() => handleCodeSelect(suggestion)}
                  />
                ))}
              </ul>
              {selectedCodes.length > 0 && (
                <div className="space-y-2">
                  <p>
                    <span className="font-medium">Selected CPT codes:</span>{' '}
                    {selectedCodes.map((code) => code.code).join(', ')}
                  </p>
                  <Button onClick={handleConfirmCodes} size="sm">
                    Confirm CPT Codes ({selectedCodes.length})
                  </Button>
                </div>
              )}
              {analysis?.reasoning && <p className="text-muted-foreground">{analysis.reasoning}</p>}
            </>
          )}
        </>
      )}
    </section>
  );
};
