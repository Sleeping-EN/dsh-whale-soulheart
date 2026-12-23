/**
 * Shared preview lifecycle for setup, schedule and daily plan services.
 * Previews are memory-only and never user data; expired previews should not
 * retain before/after text indefinitely or grow the list work without bound.
 */
export const MAX_ACTIVE_PREVIEWS = 100;

export function pruneExpiredPreviews(plans, nowMs) {
  let removed = 0;
  for (const [planId, plan] of plans) {
    if (plan.status === 'previewed' && nowMs() >= plan.expiresAtMs) {
      plans.delete(planId);
      removed += 1;
    }
  }
  return removed;
}

export function activePreviewCount(plans) {
  let count = 0;
  for (const plan of plans.values()) if (plan.status === 'previewed') count += 1;
  return count;
}
