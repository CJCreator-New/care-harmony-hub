import * as React from 'react';
import { type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon: LucideIcon;
  /** What is true now, as a statement: "No patients waiting". */
  title: string;
  /** What will change that, or what to do next. */
  description?: string;
  action?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const PADDING = { sm: 'py-6', md: 'py-10', lg: 'py-16' };

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  size = 'md',
  className,
}: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-4 text-center', PADDING[size], className)}>
      <Icon className="mb-3 size-6 text-muted-foreground" aria-hidden="true" />
      <p className={cn('font-medium', size === 'lg' ? 'text-lg' : 'text-sm')}>{title}</p>
      {description && (
        <p className="mt-1 max-w-[44ch] text-sm text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
