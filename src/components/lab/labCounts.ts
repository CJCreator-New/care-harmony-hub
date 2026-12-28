import type { useLabOrderStats } from '@/hooks/useLabOrders';

type LabStats = NonNullable<ReturnType<typeof useLabOrderStats>['data']>;

/** "3 to collect, 2 waiting for a result, 5 finished today". */
export const labCounts = ({ pending, inProgress, completedToday }: LabStats) =>
  `${pending} to collect, ${inProgress} waiting for a result, ${completedToday} finished today`;
