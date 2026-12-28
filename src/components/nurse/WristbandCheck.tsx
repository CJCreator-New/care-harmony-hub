import { useState } from 'react';
import { CircleCheck, OctagonAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const tidy = (code: string | null | undefined) => (code ?? '').trim().toUpperCase();

/**
 * Is the person in front of the nurse the person on the order? Only a code from the wristband can
 * say so: this check never shows the MRN and never fills it in.
 */
export function WristbandCheck({
  patient,
  isMatched,
  onResult,
}: {
  patient: { id: string; mrn?: string | null; first_name: string; last_name: string };
  isMatched: boolean;
  onResult: (isMatched: boolean) => void;
}) {
  const [code, setCode] = useState('');
  const [isWrong, setIsWrong] = useState(false);

  const check = () => {
    const typed = tidy(code);
    if (!typed) return;
    const isRight = typed === tidy(patient.mrn) || typed === tidy(patient.id);
    setIsWrong(!isRight);
    onResult(isRight);
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="wristband-code">Scan the wristband, or type the MRN on it *</Label>
        <div className="flex gap-2">
          {/* Focused on touch screens too: a scanner types into the focused field. */}
          <Input
            id="wristband-code"
            data-autofocus="true"
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
              setIsWrong(false);
              onResult(false);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              check();
            }}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-required="true"
            aria-invalid={isWrong || undefined}
            aria-describedby={isWrong ? 'wristband-wrong' : undefined}
            className="identifier h-12 text-base touch:h-12"
          />
          <Button
            type="button"
            variant="outline"
            onClick={check}
            disabled={!code.trim()}
            className="h-12 touch:h-12"
          >
            Check
          </Button>
        </div>
      </div>
      {isMatched && (
        <p role="status" className="flex items-center gap-2 text-sm font-medium text-success">
          <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
          The code matches {patient.first_name} {patient.last_name}.
        </p>
      )}
      {isWrong && (
        <Alert
          id="wristband-wrong"
          variant="destructive"
          className="border-2 border-destructive text-base"
        >
          <OctagonAlert />
          <AlertDescription className="mb-0.5 text-base font-semibold">
            Wrong patient. Do not give this medicine.
          </AlertDescription>
          <AlertDescription className="text-base">
            The code does not match {patient.first_name} {patient.last_name}. Check the wristband
            and the name before you go on.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
