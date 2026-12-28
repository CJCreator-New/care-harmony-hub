import { AlertTriangle } from 'lucide-react';

import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface InfectionScreeningProps {
  isolation: boolean;
  onIsolationChange: (isolation: boolean) => void;
  reason: string;
  onReasonChange: (reason: string) => void;
}

/** Asked of everyone who arrives, booked or not. */
export function InfectionScreening({
  isolation,
  onIsolationChange,
  reason,
  onReasonChange,
}: InfectionScreeningProps) {
  return (
    <div className="space-y-3 rounded-xl border border-warning-border bg-warning-subtle p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <AlertTriangle className="size-4 shrink-0 text-warning" aria-hidden="true" />
        Infection screening
      </h3>
      <div className="flex items-start gap-3">
        <Checkbox
          id="isolationRequired"
          className="mt-0.5"
          checked={isolation}
          aria-describedby="isolationRequired-help"
          onCheckedChange={(checked) => onIsolationChange(checked === true)}
        />
        <div className="min-w-0 space-y-1">
          <Label htmlFor="isolationRequired" className="leading-snug">
            Fever with cough or rash, or another sign of an infection that spreads
          </Label>
          <p id="isolationRequired-help" className="text-sm text-muted-foreground">
            Marks the visit as isolation required and raises the priority to urgent. Give a mask and
            seat the patient apart.
          </p>
        </div>
      </div>
      {isolation && (
        <div className="space-y-2">
          <Label htmlFor="isolationReason">What you see (optional)</Label>
          <Input
            id="isolationReason"
            value={reason}
            placeholder="Fever and cough since Monday"
            autoComplete="off"
            onChange={(event) => onReasonChange(event.target.value)}
          />
        </div>
      )}
    </div>
  );
}
