import { Badge, type BadgeProps } from '@/components/ui/badge';

const LEVELS: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  stat: { label: 'STAT', variant: 'emergency' },
  emergency: { label: 'Emergency', variant: 'emergency' },
  urgent: { label: 'Urgent', variant: 'urgent' },
  high: { label: 'High', variant: 'warning' },
  normal: { label: 'Normal', variant: 'normal' },
  routine: { label: 'Routine', variant: 'normal' },
  low: { label: 'Low', variant: 'low' },
};

/**
 * Priority of a patient, order, sample or prescription: a shape and a word, never colour alone.
 * An unknown value is shown as it is. Reading it as "Normal" could hide an urgent case.
 */
export function PriorityBadge({ priority }: { priority: string | null | undefined }) {
  if (!priority) return <Badge variant="low">Not set</Badge>;
  const key = priority.toLowerCase();
  const level = LEVELS[key] ?? { label: priority, variant: 'secondary' };
  return (
    <Badge variant={level.variant}>
      {key === 'high' && <span aria-hidden="true" className="glyph-high" />}
      {level.label}
    </Badge>
  );
}
