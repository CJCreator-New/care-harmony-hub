const RANK: Record<string, number> = { stat: 0, emergency: 0, urgent: 1, high: 2, low: 4 };

/** 0 is the most urgent. "routine", "normal" and an unknown priority share one step above "low". */
export const urgencyRank = (priority: string | null | undefined) =>
  RANK[priority?.toLowerCase() ?? ''] ?? 3;

/** Most urgent first, then the one that has waited longest. */
export const byUrgencyThenAge = (
  a: { priority?: string | null; created_at: string },
  b: { priority?: string | null; created_at: string }
) =>
  urgencyRank(a.priority) - urgencyRank(b.priority) ||
  new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
