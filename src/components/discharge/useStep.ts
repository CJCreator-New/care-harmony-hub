import { useState } from 'react';
import { toast } from 'sonner';

import { toldText, type DischargeError, type Told } from '@/modules/discharge-pipeline';

/** The server refuses a shorter reason too (`REASON_REQUIRED` in 20261228_discharge.sql). */
export const MIN_REASON = 5;
export const isReason = (text: string) => text.trim().length >= MIN_REASON;

/** Runs one step. When it fails the dialog stays open with what was typed, and `error` says why. */
export function useStep(onDone: () => void) {
  const [error, setError] = useState<DischargeError | null>(null);
  const run = async (step: () => Promise<Told>, saved: string) => {
    setError(null);
    try {
      const told = await step();
      const everyoneTold = Object.values(told).every((count) => count > 0);
      toast[everyoneTold ? 'success' : 'warning'](saved, {
        description: toldText(told),
        duration: everyoneTold ? undefined : 12_000,
      });
      onDone();
    } catch (failure) {
      setError(failure as DischargeError);
    }
  };
  return { error, run };
}
