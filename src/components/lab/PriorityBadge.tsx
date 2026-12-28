import { Badge, type BadgeProps } from '@/components/ui/badge';

type Level = { label: string; variant: BadgeProps['variant'] };

const LEVELS: Record<string, Level> = {
  stat: { label: 'STAT', variant: 'emergency' },
  emergency: { label: 'Emergency', variant: 'emergency' },
  urgent: { label: 'Urgent', variant: 'urgent' },
  high: { label: 'High', variant: 'warning' },
  normal: { label: 'Normal', variant: 'normal' },
  routine: { label: 'Routine', variant: 'normal' },
  low: { label: 'Low', variant: 'low' },
};

/** Priority of an order, sample, scan or prescription: a shape and a word, never colour alone. */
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
