import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';

import { cn } from '@/lib/utils';

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-modal bg-overlay/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:duration-enter data-[state=closed]:duration-exit dark:bg-overlay/70',
      className
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

/**
 * Records what had focus when the dialog opens. It reads during the first render because a child
 * with `autoFocus` takes focus as soon as it mounts, before Radix calls `onOpenAutoFocus`.
 */
function RememberFocus({ target }: { target: React.MutableRefObject<HTMLElement | null> }) {
  React.useState(() => {
    target.current = document.activeElement as HTMLElement | null;
  });
  return null;
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    initialFocusSelector?: string;
    restoreFocusSelector?: string;
    returnFocusOnClose?: boolean;
  }
>(
  (
    {
      className,
      children,
      initialFocusSelector = '[data-autofocus="true"]',
      restoreFocusSelector,
      returnFocusOnClose = true,
      onOpenAutoFocus,
      onCloseAutoFocus,
      ...props
    },
    ref
  ) => {
    const lastFocusedElementRef = React.useRef<HTMLElement | null>(null);
    const focusableSelector =
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

    return (
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          ref={ref}
          onOpenAutoFocus={(event) => {
            onOpenAutoFocus?.(event);
            if (event.defaultPrevented) return;

            const target = event.currentTarget as HTMLElement;
            // First field, so typing can start and Enter cannot submit a form nobody has read. On
            // touch the dialog itself takes focus, so the keyboard does not cover the content.
            const isTouch = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
            const focusTarget =
              target.querySelector<HTMLElement>(initialFocusSelector) ??
              (isTouch
                ? target
                : (target.querySelector<HTMLElement>(
                    'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), [role="combobox"]:not([disabled])'
                  ) ??
                  target.querySelector<HTMLElement>('[data-primary-action="true"]') ??
                  target.querySelector<HTMLElement>(focusableSelector)));
            if (focusTarget) {
              event.preventDefault();
              focusTarget.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            onCloseAutoFocus?.(event);
            if (event.defaultPrevented || !returnFocusOnClose) return;

            const selectorTarget = restoreFocusSelector
              ? document.querySelector<HTMLElement>(restoreFocusSelector)
              : null;
            const focusTarget = selectorTarget ?? lastFocusedElementRef.current;
            if (focusTarget) {
              event.preventDefault();
              focusTarget.focus();
            }
          }}
          className={cn(
            'surface-modal fixed inset-x-0 bottom-0 z-modal grid max-h-[calc(100dvh-2rem)] w-full gap-4 overflow-y-auto overscroll-contain rounded-t-2xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:slide-out-to-bottom-4 data-[state=open]:slide-in-from-bottom-4 data-[state=open]:duration-enter data-[state=closed]:duration-exit sm:inset-0 sm:m-auto sm:h-fit sm:max-w-lg sm:rounded-2xl sm:pb-6 sm:data-[state=closed]:zoom-out-[0.98] sm:data-[state=open]:zoom-in-[0.98]',
            className
          )}
          {...props}
        >
          <RememberFocus target={lastFocusedElementRef} />
          {children}
          <DialogPrimitive.Close
            aria-label="Close dialog"
            className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none touch:h-11 touch:w-11"
          >
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPortal>
    );
  }
);
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col gap-1.5 text-left', className)} {...props} />
);
DialogHeader.displayName = 'DialogHeader';

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
    {...props}
  />
);
DialogFooter.displayName = 'DialogFooter';

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('pr-8 text-lg font-semibold', className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
