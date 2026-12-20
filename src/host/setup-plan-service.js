/**
 * Controlled first-run setup for Agent tools.
 *
 * A preview only records an in-memory plan; it never writes user data.
 * Apply and undo require the exact host approval outcome (`allowed-once`) and
 * recheck the observed base state before touching the data service.
 */
import { randomUUID } from 'node:crypto';
import { createPlanHistory } from './plan-history.js';

export const SETUP_PLAN_TTL_MS = 10 * 60 * 1000;
export const APPROVAL_GRANT = 'allowed-once';

function planFailure(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function sourceView(source) {
  if (!source) return null;
  return { path: source.path, displayPath: source.displayPath, basis: source.basis };
}

function withoutData(snapshot) {
  return {
    stateStatus: snapshot.state.status,
    revision: snapshot.state.revision ?? null,
    source: sourceView(snapshot.state.source),
    readiness: snapshot.readiness?.overall ?? null,
  };
}

export function createSetupPlanService({
  dataService,
  now = () => new Date(),
  ttlMs = SETUP_PLAN_TTL_MS,
  makeId = () => randomUUID(),
  historyPath = null,
} = {}) {
  if (!dataService) throw new Error('createSetupPlanService requires dataService');
  const plans = new Map();
  const history = createPlanHistory(historyPath);
  for (const saved of history.load()) plans.set(saved.planId, saved);
  const nowMs = () => now().getTime();
  const iso = (milliseconds) => new Date(milliseconds).toISOString();

  function planView(plan) {
    return structuredClone({
      planId: plan.planId,
      kind: 'initialize-safe-default',
      status: plan.status,
      createdAt: plan.createdAt,
      expiresAt: plan.expiresAt,
      expired: plan.status === 'previewed' && nowMs() >= plan.expiresAtMs,
      targetPath: plan.targetPath,
      before: plan.before,
      after: plan.after,
      beforeState: plan.baseStatus,
      baseRevision: plan.baseRevision,
      requiresApproval: true,
      ...(plan.appliedAt ? { appliedAt: plan.appliedAt } : {}),
      ...(plan.undoneAt ? { undoneAt: plan.undoneAt } : {}),
    });
  }

  async function readiness() {
    return (await dataService.snapshot()).readiness;
  }

  async function previewSafeDefault(input = {}) {
    const snapshot = await dataService.snapshot();
    const ready = snapshot.readiness;
    if (!ready || ready.nextStep?.kind !== 'initialize-safe-default' || ready.initialize?.available !== true) {
      return planFailure('setup-not-available', {
        message: ready?.nextStep?.kind === 'view-overview'
          ? 'Soulheart already has a valid state; setup is not needed.'
          : 'Soulheart cannot safely initialize from the current state. Check readiness and let the user review the data issue.',
        readiness: ready,
      });
    }
    const proposal = await dataService.previewInitialize({
      path: ready.initialize.suggestedPath,
      date: input.date,
      sleep_at: input.sleep_at,
      wake_at: input.wake_at,
    });
    if (!proposal.ok) return proposal;

    const createdMs = nowMs();
    const expiresMs = createdMs + ttlMs;
    const planId = makeId();
    const plan = {
      planId,
      status: 'previewed',
      createdAt: iso(createdMs),
      expiresAt: iso(expiresMs),
      expiresAtMs: expiresMs,
      targetPath: proposal.path,
      before: sourceView(snapshot.state.source),
      after: proposal.next,
      baseStatus: snapshot.state.status,
      baseRevision: snapshot.state.revision ?? null,
    };
    plans.set(planId, plan);
    return { ok: true, plan: planView(plan) };
  }

  function describePlan(planId) {
    const plan = plans.get(planId);
    if (!plan) return planFailure('plan-not-found');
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
      return planFailure('approval-not-granted', { outcome: approvalOutcome ?? null });
    }
    const plan = plans.get(planId);
    if (!plan) return planFailure('plan-not-found');
    if (plan.status !== 'previewed') return planFailure('plan-not-available', { status: plan.status });
    if (nowMs() >= plan.expiresAtMs) return planFailure('plan-expired');

    const current = await dataService.snapshot();
    const stillSame = current.state.status === plan.baseStatus
      && (current.state.revision ?? null) === plan.baseRevision
      && current.readiness?.nextStep?.kind === 'initialize-safe-default'
      && current.readiness?.initialize?.available === true
      && current.readiness?.initialize?.suggestedPath === plan.targetPath;
    if (!stillSame) {
      return planFailure('stale-plan', { readiness: current.readiness });
    }

    const written = await dataService.initialize({
      path: plan.targetPath,
      confirm: true,
      date: plan.after.date,
      sleep_at: plan.after.sleep_at,
      wake_at: plan.after.wake_at,
      last_speak: plan.after.last_speak,
    });
    if (!written.ok) return written;

    plan.status = 'applied';
    plan.appliedAt = iso(nowMs());
    plan.appliedRevision = written.snapshot.state.revision;
    plan.appliedSourcePath = written.snapshot.state.source?.path ?? null;
    history.save(plans);
    return {
      ok: true,
      planId,
      applied: true,
      targetPath: plan.targetPath,
      revision: plan.appliedRevision,
      verification: { ok: true, readBack: true },
    };
  }

  async function verifyPlan(planId) {
    const plan = plans.get(planId);
    if (!plan) return planFailure('plan-not-found');
    if (plan.status !== 'applied') return planFailure('not-applied', { status: plan.status });
    const current = await dataService.snapshot();
    const verified = current.state.status === 'ok'
      && current.state.revision === plan.appliedRevision
      && current.state.source?.path === plan.appliedSourcePath;
    if (!verified) {
      return planFailure('state-changed', {
        verified: false, planId, stateStatus: current.state.status,
        revision: current.state.revision ?? null,
      });
    }
    return {
      ok: true, verified: true, planId, stateStatus: 'ok',
      revision: current.state.revision, readinessOverall: current.readiness?.overall ?? null,
    };
  }

  async function undoPlan(planId, { approvalOutcome } = {}) {
    if (approvalOutcome !== APPROVAL_GRANT) {
      return planFailure('approval-not-granted', { outcome: approvalOutcome ?? null });
    }
    return await undoPlanCore(plans.get(planId));
  }

  // Called only by the Dashboard RPC after an explicit user click. It keeps
  // the same revision/source checks as the approval-gated Agent path.
  async function undoPlanForUser(planId) {
    return await undoPlanCore(plans.get(planId));
  }

  async function undoPlanCore(plan) {
    if (!plan) return planFailure('plan-not-found');
    if (plan.status !== 'applied') return planFailure('plan-not-available', { status: plan.status });

    const undone = await dataService.undoInitialize({
      path: plan.targetPath,
      expectedRevision: plan.appliedRevision,
      previousSource: plan.before,
      confirm: true,
    });
    if (!undone.ok) {
      if (undone.fileRemoved) { plan.status = 'undo-partial'; history.save(plans); }
      return undone;
    }
    plan.status = 'undone';
    plan.undoneAt = iso(nowMs());
    history.save(plans);
    return {
      ok: true,
      planId: plan.planId,
      undone: true,
      stateStatus: undone.snapshot.state.status,
      readinessOverall: undone.snapshot.readiness?.overall ?? null,
      ...(undone.cleanupPending ? { cleanupPending: true, quarantinePath: undone.quarantinePath } : {}),
    };
  }

  return {
    readiness, previewSafeDefault, describePlan, listPlans, applyPlan, verifyPlan, undoPlan, undoPlanForUser,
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
