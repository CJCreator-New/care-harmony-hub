import { Toaster as Sonner, toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Info, XOctagon } from 'lucide-react';

import { useTheme } from '@/contexts/ThemeContext';

type ToasterProps = React.ComponentProps<typeof Sonner>;

/** Bottom right on desktop, above the tab bar and the critical-result dock on phones. */
const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme();

  return (
    <Sonner
      theme={resolvedTheme}
      className="toaster group !z-toast"
      closeButton
      offset="calc(1.5rem + var(--dock-height) + var(--tabbar-height))"
      icons={{
        success: <CheckCircle2 className="size-4 text-success" />,
        error: <XOctagon className="size-4 text-destructive" />,
        warning: <AlertTriangle className="size-4 text-warning" />,
        info: <Info className="size-4 text-info" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            'group toast group-[.toaster]:!rounded-xl group-[.toaster]:!border-border group-[.toaster]:!bg-popover group-[.toaster]:!font-sans group-[.toaster]:!text-popover-foreground group-[.toaster]:!shadow-lg',
          description: 'group-[.toast]:!text-muted-foreground',
          actionButton:
            'group-[.toast]:!h-8 group-[.toast]:!rounded-lg group-[.toast]:!bg-primary group-[.toast]:!text-primary-foreground',
          cancelButton: 'group-[.toast]:!bg-secondary group-[.toast]:!text-foreground',
          closeButton:
            'group-[.toast]:!border-border group-[.toast]:!bg-popover group-[.toast]:!text-foreground',
        },
      }}
      {...props}
    />
  );
};

/** Prefer this to a "Are you sure?" dialog whenever the action can be reversed. */
// eslint-disable-next-line react-refresh/only-export-components
export function toastWithUndo(message: string, onUndo: () => void, description?: string) {
  return toast.success(message, {
    description,
    duration: 8000,
    action: { label: 'Undo', onClick: onUndo },
  });
}

export { Toaster, toast };
