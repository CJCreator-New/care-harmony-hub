import type { ReactNode } from 'react';

interface StepSectionProps {
  title: ReactNode;
  description?: ReactNode;
  /** One small action that belongs to the whole section. */
  action?: ReactNode;
  children: ReactNode;
}

/** A titled part of a consultation step. A rule separates parts, so no card sits inside a card. */
export function StepSection({ title, description, action, children }: StepSectionProps) {
  return (
    <section className="space-y-4 border-t pt-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold">{title}</h3>
          {description && (
            <p className="max-w-measure text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Heading of the step itself, above its first section. */
export function StepHeading({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-measure text-sm text-muted-foreground">{description}</p>
    </div>
  );
}
