import { useId, type ReactNode } from 'react';

import { NotSaved } from '@/components/lab/OrderDialog';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';

interface StepFooterProps {
  /** Questions without an answer yet: "the reason". Nothing can be saved until it is empty. */
  missing: string[];
  error: unknown;
  onCancel: () => void;
  /** The save buttons. Spread the props on each of them. */
  children: (save: { disabled: boolean; 'aria-describedby'?: string }) => ReactNode;
}

/** The end of a lab dialog: why it cannot be saved yet, what went wrong, and the buttons. */
export function StepFooter({ missing, error, onCancel, children }: StepFooterProps) {
  const id = useId();
  const isOpen = missing.length > 0;
  return (
    <>
      <NotSaved error={error} />
      <DialogFooter className="sm:items-center">
        {isOpen && (
          <p id={id} className="text-sm text-muted-foreground sm:mr-auto">
            Still to answer: {missing.join(', ')}.
          </p>
        )}
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        {children({ disabled: isOpen, 'aria-describedby': isOpen ? id : undefined })}
      </DialogFooter>
    </>
  );
}
