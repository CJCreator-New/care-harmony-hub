import { Badge, type BadgeProps } from '@/components/ui/badge';
import type { TestStatus } from '@/types/testing';

const VARIANT: Record<TestStatus, BadgeProps['variant']> = {
  'Not Started': 'secondary',
  'In Progress': 'info',
  Passed: 'success',
  Failed: 'destructive',
  Blocked: 'warning',
  'N/A': 'outline',
};

export function TestStatusBadge({ status }: { status: TestStatus }) {
  return <Badge variant={VARIANT[status] ?? 'secondary'}>{status}</Badge>;
}
