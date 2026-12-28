import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const soft = {
  neutral: 'border-border bg-secondary text-foreground',
  brand: 'border-primary-border bg-primary-subtle text-primary',
  success: 'border-success-border bg-success-subtle text-success',
  warning: 'border-warning-border bg-warning-subtle text-warning',
  info: 'border-info-border bg-info-subtle text-info',
  critical: 'border-destructive-border bg-destructive-subtle text-destructive',
};

/**
 * `emergency`, `urgent`, `normal` and `low` carry a shape as well as a colour (see `.glyph-*` in
 * index.css). Role badges are neutral on purpose: a role is not a status.
 */
const badgeVariants = cva(
  'inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium [&_svg]:size-3 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: soft.brand,
        secondary: soft.neutral,
        destructive: soft.critical,
        outline: 'border-border-strong bg-transparent text-foreground',
        success: soft.success,
        warning: soft.warning,
        info: soft.info,
        emergency: 'border-transparent bg-destructive font-semibold text-destructive-foreground',
        urgent: soft.warning,
        normal: soft.neutral,
        low: 'border-border bg-transparent text-muted-foreground',
        doctor: soft.neutral,
        nurse: soft.neutral,
        pharmacy: soft.neutral,
        receptionist: soft.neutral,
        admin: soft.neutral,
        patient: soft.neutral,
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

const GLYPH: Partial<Record<NonNullable<VariantProps<typeof badgeVariants>['variant']>, string>> = {
  emergency: 'glyph-emergency',
  urgent: 'glyph-urgent',
  normal: 'glyph-normal',
  low: 'glyph-low',
};

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant, children, ...props }, ref) => {
    const glyph = variant ? GLYPH[variant] : undefined;
    return (
      <span ref={ref} className={cn(badgeVariants({ variant }), className)} {...props}>
        {glyph && <span aria-hidden="true" className={glyph} />}
        {children}
      </span>
    );
  }
);
Badge.displayName = 'Badge';

// eslint-disable-next-line react-refresh/only-export-components
export { Badge, badgeVariants };
