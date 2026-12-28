import { Badge, type BadgeProps } from '@/components/ui/badge';

const STATUS: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  pending: { label: 'Pending Review', variant: 'warning' },
  verified: { label: 'Ready to dispense', variant: 'info' },
  partially_dispensed: { label: 'Partly dispensed', variant: 'warning' },
  dispensed: { label: 'Dispensed', variant: 'success' },
  pending_clarification: { label: 'Waiting for prescriber', variant: 'secondary' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
};

export function PrescriptionStatusBadge({ status }: { status: string }) {
  const { label, variant } = STATUS[status] ?? { label: status, variant: 'outline' as const };
  return (
    <Badge variant={variant} className="whitespace-normal md:whitespace-nowrap">
      {label}
    </Badge>
  );
}
