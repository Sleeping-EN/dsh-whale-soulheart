/**
 * User-facing view over the in-memory setup/schedule plans.
 * Listing is read-only. Undo here is only reachable from the Dashboard RPC
 * after an explicit click and confirmation; Agent undo still requires the
 * Host approval outcome in the plan services.
 */
export function createChangeService({ setupService, scheduleService, dailyService = null } = {}) {
  function list(limit = 20) {
    const all = [
      ...(setupService?.listPlans?.() ?? []),
      ...(scheduleService?.listPlans?.() ?? []),
      ...(dailyService?.listPlans?.() ?? []),
    ];
    all.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
    return all.slice(0, limit);
  }

  async function undo(planId, { confirm } = {}) {
    if (confirm !== true) return { ok: false, code: 'confirmation-required' };
    if (typeof planId !== 'string' || planId.trim().length === 0) return { ok: false, code: 'invalid-plan-id' };
    if (setupService?.describePlan?.(planId)?.ok) return await setupService.undoPlanForUser(planId);
    if (scheduleService?.describePlan?.(planId)?.ok) return await scheduleService.undoPlanForUser(planId);
    if (dailyService?.describePlan?.(planId)?.ok) return await dailyService.undoPlanForUser(planId);
    return { ok: false, code: 'plan-not-found' };
  }

  function historyWarning() {
    for (const service of [setupService, scheduleService, dailyService]) {
      const warning = service?.historyWarning?.();
      if (warning) return warning;
    }
    return null;
  }

  return { list, undo, historyWarning };
}
