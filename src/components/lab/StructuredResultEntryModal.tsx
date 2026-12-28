import { useState, useEffect, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { OctagonAlert } from 'lucide-react';
import {
  matchLabPanel,
  evaluateLabPanel,
  LabPanelDefinition,
  PanelEvaluationResult,
} from '@/modules/critical-lab-escalation';
import { AIResultInterpretation } from '@/components/lab/AIResultInterpretation';
import { LabOrderSummary } from '@/components/lab/LabOrderSummary';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

export interface StructuredResultEntryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: any;
  onSubmitResults: (data: {
    orderId: string;
    rawValues: Record<string, any>;
    resultNotes: string;
    isCritical: boolean;
    criticalSummary?: string;
  }) => Promise<void>;
  isLoading?: boolean;
}

export function StructuredResultEntryModal({
  open,
  onOpenChange,
  order,
  onSubmitResults,
  isLoading = false,
}: StructuredResultEntryModalProps) {
  const [paramValues, setParamValues] = useState<Record<string, string>>({});
  const [genericResult, setGenericResult] = useState('');
  const [resultNotes, setResultNotes] = useState('');
  const [manualCritical, setManualCritical] = useState(false);
  const [verifiedOnRepeat, setVerifiedOnRepeat] = useState(false);

  // Match test panel definition
  const matchedPanel: LabPanelDefinition | null = useMemo(() => {
    if (!order?.test_name) return null;
    return matchLabPanel(order.test_name);
  }, [order?.test_name]);

  // Evaluate panel results in real time
  const panelEvaluation: PanelEvaluationResult | null = useMemo(() => {
    if (!matchedPanel) return null;
    return evaluateLabPanel(matchedPanel, paramValues);
  }, [matchedPanel, paramValues]);

  // Determine if critical panic values exist (automated or manual)
  const isCritical = Boolean(panelEvaluation?.hasCriticalPanic || manualCritical);

  // Reset or initialize state when order changes
  useEffect(() => {
    if (order && open) {
      setParamValues({});
      setGenericResult('');
      setResultNotes(order.result_notes || '');
      setManualCritical(Boolean(order.is_critical));
      setVerifiedOnRepeat(false);

      // Pre-fill if previous results exist
      if (order.results && typeof order.results === 'object' && !Array.isArray(order.results)) {
        const prevParams = (order.results as any).rawValues;
        if (prevParams && typeof prevParams === 'object') {
          const stringified: Record<string, string> = {};
          for (const [k, v] of Object.entries(prevParams)) {
            stringified[k] = String(v ?? '');
          }
          setParamValues(stringified);
        }
      }
    }
  }, [order, open]);

  // Auto-sync formatted report into resultNotes if user clicks generate
  const handleAutoGenerateReport = () => {
    if (panelEvaluation) {
      setResultNotes(panelEvaluation.formattedReport);
      toast.success('Report text filled in from the values');
    }
  };

  const handleParamChange = (paramId: string, val: string) => {
    setParamValues((prev) => ({
      ...prev,
      [paramId]: val,
    }));
  };

  const handleSubmit = async () => {
    if (!order?.id) return;

    if (matchedPanel) {
      const enteredCount = Object.values(paramValues).filter((v) => v.trim() !== '').length;
      if (enteredCount === 0) {
        toast.error('Enter at least one parameter result for this panel.');
        return;
      }
    } else if (!genericResult.trim() && !resultNotes.trim()) {
      toast.error('Enter result findings or notes before submitting.');
      return;
    }

    if (isCritical && !verifiedOnRepeat) {
      toast.error('Acknowledge that critical panic values have been verified prior to submission.');
      return;
    }

    const finalNotes =
      resultNotes.trim() ||
      (panelEvaluation ? panelEvaluation.formattedReport : genericResult.trim());

    await onSubmitResults({
      orderId: order.id,
      rawValues: matchedPanel ? paramValues : { value: genericResult },
      resultNotes: finalNotes,
      isCritical,
      criticalSummary: panelEvaluation?.hasCriticalPanic
        ? panelEvaluation.criticalSummary
        : undefined,
    });
  };

  if (!order) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Enter results</DialogTitle>
          <DialogDescription>
            Values are checked against reference ranges and critical thresholds as you type.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <LabOrderSummary order={order}>
            <p className="text-muted-foreground">
              {order.test_category || (matchedPanel ? matchedPanel.category : 'General')},
              container: {matchedPanel ? matchedPanel.tubeColor : 'Standard'}
            </p>
          </LabOrderSummary>

          {matchedPanel ? (
            <section aria-labelledby="panel-heading">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="panel-heading" className="text-sm font-semibold">
                  {matchedPanel.panelName}
                </h3>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAutoGenerateReport}
                >
                  Fill report text
                </Button>
              </div>

              <ul className="mt-2 divide-y border-y">
                {matchedPanel.parameters.map((param) => {
                  const evalRes = panelEvaluation?.results.find((r) => r.parameterId === param.id);
                  const inputId = `result-${param.id}`;
                  const hasCriticalLimit =
                    param.criticalLow !== undefined || param.criticalHigh !== undefined;

                  return (
                    <li
                      key={param.id}
                      className={cn(
                        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_9.5rem_8rem]',
                        evalRes?.isCritical && 'bg-destructive-subtle'
                      )}
                    >
                      <div className="min-w-0">
                        <Label htmlFor={inputId}>{param.name}</Label>
                        <p id={`${inputId}-range`} className="text-xs text-muted-foreground">
                          <span className="block">
                            Reference {param.normalMin} to {param.normalMax} {param.unit}
                          </span>
                          {hasCriticalLimit && (
                            <span className="block">
                              Critical{' '}
                              {[
                                param.criticalLow !== undefined && `below ${param.criticalLow}`,
                                param.criticalHigh !== undefined && `above ${param.criticalHigh}`,
                              ]
                                .filter(Boolean)
                                .join(' or ')}
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="relative w-36 sm:w-auto">
                        <Input
                          id={inputId}
                          type="number"
                          inputMode="decimal"
                          step="any"
                          value={paramValues[param.id] || ''}
                          onChange={(e) => handleParamChange(param.id, e.target.value)}
                          aria-describedby={`${inputId}-range ${inputId}-status`}
                          className={cn(
                            'pr-20 font-mono',
                            evalRes?.isCritical && 'border-destructive',
                            evalRes &&
                              !evalRes.isCritical &&
                              evalRes.status !== 'normal' &&
                              'border-warning'
                          )}
                        />
                        <span
                          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground"
                          aria-hidden="true"
                        >
                          {param.unit}
                        </span>
                      </div>
                      <div
                        id={`${inputId}-status`}
                        role="status"
                        className="col-span-2 empty:hidden sm:col-span-1 sm:justify-self-end sm:empty:block"
                      >
                        {evalRes &&
                          (evalRes.isCritical ? (
                            <Badge variant="emergency">
                              Critical {evalRes.status === 'critical_high' ? 'high' : 'low'}
                            </Badge>
                          ) : evalRes.status === 'high' ? (
                            <Badge variant="warning">High</Badge>
                          ) : evalRes.status === 'low' ? (
                            <Badge variant="warning">Low</Badge>
                          ) : (
                            <Badge variant="success">Normal</Badge>
                          ))}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="generic-result">Result value *</Label>
                <Input
                  id="generic-result"
                  value={genericResult}
                  onChange={(e) => setGenericResult(e.target.value)}
                  placeholder="142 mmol/L, Reactive, Negative, 1.025"
                  aria-describedby="generic-result-hint"
                />
                <p id="generic-result-hint" className="text-xs text-muted-foreground">
                  Include the unit. No reference range is stored for this test, so it is not checked
                  automatically.
                </p>
              </div>

              <div className="flex items-start gap-3">
                <Checkbox
                  id="manual-critical-check"
                  checked={manualCritical}
                  onCheckedChange={(c) => setManualCritical(Boolean(c))}
                  className="mt-0.5"
                />
                <Label htmlFor="manual-critical-check">
                  Mark this result as Critical Panic Value (Initiates rapid physician escalation)
                </Label>
              </div>
            </div>
          )}

          {isCritical && (
            <div className="space-y-3 rounded-lg border border-critical bg-destructive-subtle p-4 text-sm">
              <div role="alert" className="flex items-start gap-3">
                <OctagonAlert
                  className="mt-0.5 size-5 shrink-0 text-destructive"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-1">
                  <h3 className="text-base font-semibold text-destructive">
                    Critical lab value detected: rapid escalation required
                  </h3>
                  <p className="font-medium">
                    {panelEvaluation?.criticalSummary ||
                      'One or more values breached clinical panic thresholds.'}
                  </p>
                  <p>
                    Submitting this result initiates the 15-minute closed-loop notification SLA and
                    alerts the attending clinician.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 border-t border-destructive-border pt-3">
                <Checkbox
                  id="panic-verify"
                  checked={verifiedOnRepeat}
                  onCheckedChange={(c) => setVerifiedOnRepeat(Boolean(c))}
                  className="mt-0.5"
                />
                <Label htmlFor="panic-verify">
                  I verify that critical values were re-checked / delta-checked against previous
                  patient specimens.
                </Label>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="result-notes">Lab report and diagnostic remarks</Label>
            <Textarea
              id="result-notes"
              value={resultNotes}
              onChange={(e) => setResultNotes(e.target.value)}
              placeholder="Findings, method, or remarks about the specimen"
              rows={5}
              className="font-mono"
            />
          </div>

          {(resultNotes.length > 10 || (panelEvaluation && panelEvaluation.results.length > 0)) && (
            <AIResultInterpretation
              results={[
                {
                  test_name: order.test_name,
                  value: resultNotes || panelEvaluation?.formattedReport || genericResult,
                },
              ]}
            />
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={isCritical ? 'destructive' : 'default'}
            onClick={handleSubmit}
            disabled={isCritical && !verifiedOnRepeat}
            loading={isLoading}
          >
            {isCritical ? 'Submit critical result' : 'Save and complete result'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
