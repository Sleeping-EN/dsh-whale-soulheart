/**
 * User-facing view over the in-memory setup/schedule plans.
 * Listing is read-only. Undo here is only reachable from the Dashboard RPC
 * after an explicit click and confirmation; Agent undo still requires the
 * Host approval outcome in the plan services.
 */
export function createChangeService({ setupService, scheduleService } = {}) {
  function list(limit = 20) {
    const all = [
      ...(setupService?.listPlans?.() ?? []),
      ...(scheduleService?.listPlans?.() ?? []),
    ];
    all.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
    return all.slice(0, limit);
  }

  async function undo(planId, { confirm } = {}) {
    if (confirm !== true) return { ok: false, code: 'confirmation-required' };
    if (typeof planId !== 'string' || planId.trim().length === 0) return { ok: false, code: 'invalid-plan-id' };
    if (setupService?.describePlan?.(planId)?.ok) return await setupService.undoPlanForUser(planId);
    if (scheduleService?.describePlan?.(planId)?.ok) return await scheduleService.undoPlanForUser(planId);
    return { ok: false, code: 'plan-not-found' };
  }

  return { list, undo };
}
