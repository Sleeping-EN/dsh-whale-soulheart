/**
 * Controlled daily-plan changes for Agent tools: today_plan + pending.
 * Preview is memory-only; apply/undo require Host approval or a user RPC click.
 */
import { randomUUID } from 'node:crypto';
import { APPROVAL_GRANT } from './setup-plan-service.js';
import { createPlanHistory } from './plan-history.js';

export const DAILY_PLAN_TTL_MS = 10 * 60 * 1000;

function failure(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function sourcePathOf(snapshot) {
  return snapshot.state.source?.path ?? null;
}

function dailyData(snapshot) {
  return {
    today_plan: typeof snapshot.state.data?.today_plan === 'string' ? snapshot.state.data.today_plan : '',
    pending: Array.isArray(snapshot.state.data?.pending) ? [...snapshot.state.data.pending] : [],
  };
}

function sameDaily(left, right) {
  return left.today_plan === right.today_plan
    && JSON.stringify(left.pending) === JSON.stringify(right.pending);
}

export function createDailyPlanService({
  dataService,
  now = () => new Date(),
  ttlMs = DAILY_PLAN_TTL_MS,
  makeId = () => randomUUID(),
  historyPath = null,
} = {}) {
  if (!dataService) throw new Error('createDailyPlanService requires dataService');
  const plans = new Map();
  const history = createPlanHistory(historyPath);
  for (const saved of history.load()) plans.set(saved.planId, saved);
  const nowMs = () => now().getTime();
  const iso = (milliseconds) => new Date(milliseconds).toISOString();

  function planView(plan) {
    return structuredClone({
      planId: plan.planId,
      kind: 'update-daily-plan',
      status: plan.status,
      createdAt: plan.createdAt,
      expiresAt: plan.expiresAt,
      expired: plan.status === 'previewed' && nowMs() >= plan.expiresAtMs,
      targetPath: plan.targetPath,
      before: plan.before,
      after: plan.after,
      baseRevision: plan.baseRevision,
      requiresApproval: true,
      ...(plan.appliedAt ? { appliedAt: plan.appliedAt } : {}),
      ...(plan.undoneAt ? { undoneAt: plan.undoneAt } : {}),
    });
  }

  async function previewDailyPlan(input = {}) {
    const snapshot = await dataService.snapshot();
    if (snapshot.readiness?.overall !== 'ready' || snapshot.state.status !== 'ok') {
      return failure('state-not-ready', { readiness: snapshot.readiness });
    }
    const proposal = await dataService.previewDailyPlan({
      today_plan: input.today_plan,
      pending: input.pending,
    });
    if (!proposal.ok) return proposal;
    const createdMs = nowMs();
    const expiresMs = createdMs + ttlMs;
    const plan = {
      planId: makeId(),
      status: 'previewed',
      createdAt: iso(createdMs),
      expiresAt: iso(expiresMs),
      expiresAtMs: expiresMs,
      targetPath: proposal.path,
      before: proposal.before,
      after: proposal.after,
      baseRevision: proposal.revision,
    };
    plans.set(plan.planId, plan);
    return { ok: true, plan: planView(plan) };
  }

  function describePlan(planId) {
    const plan = plans.get(planId);
    if (!plan) return failure('plan-not-found');
    return { ok: true, plan: planView(plan) };
  }

  function listPlans(limit = 20) {
    return [...plans.values()]
      .map(planView)
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
      .slice(0, limit);
  }

  async function applyPlan(planId, { approvalOutcome } = {}) {
    if (approvalOutcome !== APPROVAL_GRANT) {
      return failure('approval-not-granted', { outcome: approvalOutcome ?? null });
    }
    const plan = plans.get(planId);
    if (!plan) return failure('plan-not-found');
    if (plan.status !== 'previewed') return failure('plan-not-available', { status: plan.status });
    if (nowMs() >= plan.expiresAtMs) return failure('plan-expired');

    const current = await dataService.snapshot();
    if (current.readiness?.overall !== 'ready'
      || current.state.status !== 'ok'
      || current.state.revision !== plan.baseRevision
      || sourcePathOf(current) !== plan.targetPath) {
      return failure('stale-plan', { readiness: current.readiness });
    }
    const written = await dataService.applyDailyPlan({
      path: plan.targetPath,
      expectedRevision: plan.baseRevision,
      today_plan: plan.after.today_plan,
      pending: plan.after.pending,
      confirm: true,
    });
    if (!written.ok) return written;
    plan.status = 'applied';
    plan.appliedAt = iso(nowMs());
    plan.appliedRevision = written.revision;
    plan.appliedBackupName = written.backupName ?? null;
    history.save(plans);
    return {
      ok: true, planId, applied: true, kind: 'update-daily-plan',
      targetPath: plan.targetPath, before: plan.before, after: plan.after,
      revision: plan.appliedRevision, verification: { ok: true, readBack: true },
      undoAvailable: Boolean(plan.appliedBackupName),
    };
  }

  async function verifyPlan(planId) {
    const plan = plans.get(planId);
    if (!plan) return failure('plan-not-found');
    if (plan.status !== 'applied') return failure('not-applied', { status: plan.status });
    const current = await dataService.snapshot();
    const actual = dailyData(current);
    const verified = current.state.status === 'ok'
      && current.state.revision === plan.appliedRevision
      && sourcePathOf(current) === plan.targetPath
      && sameDaily(actual, plan.after);
    if (!verified) {
      return failure('state-changed', {
        verified: false, planId, stateStatus: current.state.status,
        revision: current.state.revision ?? null,
      });
    }
    return {
      ok: true, verified: true, planId, kind: 'update-daily-plan', stateStatus: 'ok',
      revision: current.state.revision, readinessOverall: current.readiness?.overall ?? null,
    };
  }

  async function undoPlan(planId, { approvalOutcome } = {}) {
    if (approvalOutcome !== APPROVAL_GRANT) return failure('approval-not-granted', { outcome: approvalOutcome ?? null });
    return await undoPlanCore(plans.get(planId));
  }

  // Called only by the Dashboard RPC after an explicit user click.
  async function undoPlanForUser(planId) {
    return await undoPlanCore(plans.get(planId));
  }

  async function undoPlanCore(plan) {
    if (!plan) return failure('plan-not-found');
    if (plan.status !== 'applied') return failure('plan-not-available', { status: plan.status });
    if (typeof plan.appliedBackupName !== 'string') return failure('undo-unavailable');
    const current = await dataService.snapshot();
    if (current.state.status !== 'ok'
      || current.state.revision !== plan.appliedRevision
      || sourcePathOf(current) !== plan.targetPath) {
      return failure('state-changed');
    }
    const written = await dataService.undoDailyPlan({
      path: plan.targetPath,
      expectedRevision: plan.appliedRevision,
      backupName: plan.appliedBackupName,
      confirm: true,
    });
    if (!written.ok) return written;
    const restored = dailyData(written.snapshot);
    if (written.snapshot.state.revision !== plan.baseRevision || !sameDaily(restored, plan.before)) {
      return failure('undo-verify-failed', { revision: written.snapshot.state.revision ?? null });
    }
    plan.status = 'undone';
    plan.undoneAt = iso(nowMs());
    history.save(plans);
    return {
      ok: true, planId: plan.planId, undone: true, kind: 'update-daily-plan',
      before: plan.before, stateStatus: written.snapshot.state.status,
      readinessOverall: written.snapshot.readiness?.overall ?? null,
    };
  }

  return {
    previewDailyPlan, describePlan, listPlans, applyPlan, verifyPlan, undoPlan, undoPlanForUser,
    historyWarning: () => history.warning(),
    resetHistory: () => history.reset(),
    clearHistory: () => {
      const outcome = history.clear();
      if (!outcome.ok) return outcome;
      let removedRecords = false;
      for (const [planId, plan] of plans) if (plan.status !== 'previewed') { plans.delete(planId); removedRecords = true; }
      return { ok: true, cleared: outcome.cleared || removedRecords };
    },
  };
}
