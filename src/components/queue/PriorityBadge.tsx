import { Badge } from '@/components/ui/badge';

const LEVELS = {
  emergency: { variant: 'emergency', label: 'Emergency' },
  urgent: { variant: 'urgent', label: 'Urgent' },
  high: { variant: 'secondary', label: 'High' },
  normal: { variant: 'normal', label: 'Normal' },
  low: { variant: 'low', label: 'Low' },
} as const;

/** Priority as shape, word and colour. "High" has a glyph but no Badge variant of its own. */
export function PriorityBadge({ priority }: { priority: string | null | undefined }) {
  const level = LEVELS[priority as keyof typeof LEVELS] ?? LEVELS.normal;
  return (
    <Badge variant={level.variant}>
      {level === LEVELS.high && <span aria-hidden="true" className="glyph-high" />}
      {level.label}
    </Badge>
  );
}
