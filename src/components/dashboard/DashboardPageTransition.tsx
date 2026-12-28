import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface SectionProps {
  children: ReactNode;
  className?: string;
}

/** Wraps a dashboard. Its sections fade up one after another, in CSS, so reduced motion is respected. */
export function DashboardPageTransition({ children, className }: SectionProps) {
  return <div className={cn('stagger', className)}>{children}</div>;
}

/** One section of a dashboard. */
export function DashboardSection({ children, className }: SectionProps) {
  return <div className={className}>{children}</div>;
}
