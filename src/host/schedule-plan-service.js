/**
 * Controlled quiet-hours changes for Agent tools.
 * Preview is in-memory only. Apply and undo require the exact Host approval
 * outcome and recheck the base revision before writing.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { APPROVAL_GRANT } from './setup-plan-service.js';
import { createPlanHistory } from './plan-history.js';
import { activePreviewCount, MAX_ACTIVE_PREVIEWS, pruneExpiredPreviews } from './preview-retention.js';

export const SCHEDULE_PLAN_TTL_MS = 10 * 60 * 1000;

function failure(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function sourcePathOf(snapshot) {
  return snapshot.state.source?.path ?? null;
}

export function createSchedulePlanService({
  dataService,
  now = () => new Date(),
  ttlMs = SCHEDULE_PLAN_TTL_MS,
  makeId = () => randomUUID(),
  historyPath = null,
} = {}) {
  if (!dataService) throw new Error('createSchedulePlanService requires dataService');
  const plans = new Map();
  const history = createPlanHistory(historyPath, { now });
  const trustedEpochs = new Map();
  const initialHistory = history.loadDetailed();
  for (const saved of initialHistory.plans) {
    plans.set(saved.planId, saved);
    if (initialHistory.epochKnown) trustedEpochs.set(saved.planId, initialHistory.epoch);
  }
  const nowMs = () => now().getTime();
  const iso = (milliseconds) => new Date(milliseconds).toISOString();

  function historyReceipt(persistence) {
    return {
      status: persistence.status,
      persisted: persistence.persisted,
      ...(persistence.warning ? { warning: persistence.warning } : {}),
    };
  }

  function backupAvailable(plan) {
    if (typeof plan.appliedBackupName !== 'string') return false;
    try {
      return fs.existsSync(path.join(path.dirname(plan.targetPath), plan.appliedBackupName));
    } catch {
      return false;
    }
  }

  async function runHistory(task) {
    const outcome = await history.runExclusive(task);
    if (outcome?.code === 'lock-failed') {
      return failure('history-lock-failed', { detail: outcome.detail ?? null });
    }
    return outcome;
  }

  function syncHistoryView() {
    if (!history.enabled) return;
    const snapshot = history.snapshot();
    if (!snapshot.epochKnown) {
      for (const [planId, plan] of plans) {
        if (plan.status !== 'previewed') { plans.delete(planId); trustedEpochs.delete(planId); }
      }
      return;
    }
    for (const [planId, plan] of plans) {
      if (plan.status !== 'previewed' && trustedEpochs.get(planId) !== snapshot.epoch) {
        plans.delete(planId);
        trustedEpochs.delete(planId);
      }
    }
    if (snapshot.blocked || history.warning() !== null) return;
    for (const [planId, plan] of plans) if (plan.status !== 'previewed') { plans.delete(planId); trustedEpochs.delete(planId); }
    for (const saved of snapshot.plans) {
      plans.set(saved.planId, saved);
      trustedEpochs.set(saved.planId, snapshot.epoch);
    }
  }

  function forgetPersistedCaches() {
    for (const [planId, plan] of plans) {
      if (plan.status !== 'previewed') { plans.delete(planId); trustedEpochs.delete(planId); }
    }
  }

  function historyStatus() {
    const snapshot = history.snapshot();
    const state = history.warningState?.() ?? { writeWarning: null };
    return {
      enabled: history.enabled,
      blocked: snapshot.blocked,
      epochKnown: snapshot.epochKnown,
      resetPending: snapshot.resetPending === true,
      clearEpoch: snapshot.epoch,
      readWarning: snapshot.warning ?? null,
      writeWarning: state.writeWarning ?? null,
      warning: snapshot.warning ?? state.writeWarning ?? null,
    };
  }

  function planView(plan) {
    return structuredClone({
      planId: plan.planId,
      kind: 'update-schedule',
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

  async function previewSchedule(input = {}) {
    pruneExpiredPreviews(plans, nowMs);
    if (activePreviewCount(plans) >= MAX_ACTIVE_PREVIEWS) {
      return failure('preview-limit-reached', { limit: MAX_ACTIVE_PREVIEWS });
    }
    const snapshot = await dataService.snapshot();
    if (snapshot.readiness?.overall !== 'ready' || snapshot.state.status !== 'ok') {
      return failure('state-not-ready', { readiness: snapshot.readiness });
    }
    const proposal = await dataService.previewSchedule({
      sleep_at: input.sleep_at,
      wake_at: input.wake_at,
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
    pruneExpiredPreviews(plans, nowMs);
    if (activePreviewCount(plans) >= MAX_ACTIVE_PREVIEWS) {
      return failure('preview-limit-reached', { limit: MAX_ACTIVE_PREVIEWS });
    }
    plans.set(plan.planId, plan);
    return { ok: true, plan: planView(plan) };
  }

  function describePlan(planId) {
    pruneExpiredPreviews(plans, nowMs);
    syncHistoryView();
    const plan = plans.get(planId);
    if (!plan) return failure('plan-not-found');
    return { ok: true, plan: planView(plan) };
  }

  function listPlans(limit = 20) {
    pruneExpiredPreviews(plans, nowMs);
    syncHistoryView();
    return [...plans.values()]
      .map(planView)
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
      .slice(0, limit);
  }

  async function applyPlan(planId, { approvalOutcome } = {}) {
    if (approvalOutcome !== APPROVAL_GRANT) {
      return failure('approval-not-granted', { outcome: approvalOutcome ?? null });
    }
    return await runHistory(async (tx) => {
      const plan = plans.get(planId);
      if (!plan) return failure('plan-not-found');
      if (plan.status !== 'previewed') return failure('plan-not-available', { status: plan.status });
      if (nowMs() >= plan.expiresAtMs) {
        plans.delete(planId);
        pruneExpiredPreviews(plans, nowMs);
        return failure('plan-expired');
      }
      pruneExpiredPreviews(plans, nowMs);

      const current = await dataService.snapshot();
      if (current.readiness?.overall !== 'ready'
        || current.state.status !== 'ok'
        || current.state.revision !== plan.baseRevision
        || sourcePathOf(current) !== plan.targetPath) {
        return failure('stale-plan', { readiness: current.readiness });
      }

      const written = await dataService.applySchedule({
        path: plan.targetPath,
        expectedRevision: plan.baseRevision,
        sleep_at: plan.after.sleep_at,
        wake_at: plan.after.wake_at,
        confirm: true,
      });
      if (!written.ok) return written;

      plan.status = 'applied';
      plan.appliedAt = iso(nowMs());
      plan.appliedRevision = written.revision;
      plan.appliedBackupName = written.backupName ?? null;
      const persistence = tx.persist(plan);
      const retainLocalUndo = !tx.enabled || (tx.epochKnown
        && persistence.status !== 'not-retained' && persistence.status !== 'invalid-record');
      if (retainLocalUndo && tx.enabled) trustedEpochs.set(plan.planId, tx.clearEpoch);
      const undoNow = backupAvailable(plan) && retainLocalUndo;
      return {
        ok: true,
        planId: plan.planId,
        applied: true,
        kind: 'update-schedule',
        targetPath: plan.targetPath,
        before: plan.before,
        after: plan.after,
        revision: plan.appliedRevision,
        verification: { ok: true, readBack: true },
        undoAvailable: undoNow,
        history: historyReceipt(persistence),
        undo: { availableNow: undoNow, survivesRestart: undoNow && persistence.persisted },
      };
    });
  }

  async function verifyPlan(planId) {
    pruneExpiredPreviews(plans, nowMs);
    syncHistoryView();
    const plan = plans.get(planId);
    if (!plan) return failure('plan-not-found');
    if (plan.status !== 'applied') return failure('not-applied', { status: plan.status });
    const current = await dataService.snapshot();
    const verified = current.state.status === 'ok'
      && current.state.revision === plan.appliedRevision
      && sourcePathOf(current) === plan.targetPath
      && current.state.data?.sleep_at === plan.after.sleep_at
      && current.state.data?.wake_at === plan.after.wake_at;
    if (!verified) {
      return failure('state-changed', {
        verified: false, planId, stateStatus: current.state.status,
        revision: current.state.revision ?? null,
      });
    }
    return {
      ok: true, verified: true, planId, kind: 'update-schedule',
      stateStatus: 'ok', revision: current.state.revision,
      readinessOverall: current.readiness?.overall ?? null,
    };
  }

  async function undoPlan(planId, { approvalOutcome } = {}) {
    if (approvalOutcome !== APPROVAL_GRANT) {
      return failure('approval-not-granted', { outcome: approvalOutcome ?? null });
    }
    return await undoPlanCore(planId);
  }

  // Called only by the Dashboard RPC after an explicit user click. It keeps
  // the same revision/source checks as the approval-gated Agent path.
  async function undoPlanForUser(planId) {
    return await undoPlanCore(planId);
  }

  async function undoPlanCore(planId) {
    return await runHistory(async (tx) => {
      pruneExpiredPreviews(plans, nowMs);
      let plan = tx.enabled && !tx.blocked ? tx.get(planId) : undefined;
      if (!plan) {
        const localTrusted = tx.enabled
          ? Boolean(tx.epochKnown) && trustedEpochs.get(planId) === tx.clearEpoch
          : true;
        if (localTrusted) plan = plans.get(planId);
      }
      if (!plan) return failure('plan-not-found');
      if (plan.status !== 'applied') return failure('plan-not-available', { status: plan.status });
      if (typeof plan.appliedBackupName !== 'string') return failure('undo-unavailable');
      if (!backupAvailable(plan)) return failure('undo-unavailable');

      const current = await dataService.snapshot();
      if (current.state.status !== 'ok'
        || current.state.revision !== plan.appliedRevision
        || sourcePathOf(current) !== plan.targetPath) {
        return failure('state-changed');
      }

      const written = await dataService.undoSchedule({
        path: plan.targetPath,
        expectedRevision: plan.appliedRevision,
        backupName: plan.appliedBackupName,
        confirm: true,
      });
      if (!written.ok) return written;
      if (written.snapshot.state.revision !== plan.baseRevision
        || written.snapshot.state.data?.sleep_at !== plan.before.sleep_at
        || written.snapshot.state.data?.wake_at !== plan.before.wake_at) {
        return failure('undo-verify-failed', { revision: written.snapshot.state.revision ?? null });
      }
      plan.status = 'undone';
      plan.undoneAt = iso(nowMs());
      const persistence = tx.persist(plan);
      if (tx.enabled && tx.epochKnown) trustedEpochs.set(plan.planId, tx.clearEpoch);
      plans.set(plan.planId, plan);
      return {
        ok: true,
        planId: plan.planId,
        undone: true,
        kind: 'update-schedule',
        before: plan.before,
        stateStatus: written.snapshot.state.status,
        readinessOverall: written.snapshot.readiness?.overall ?? null,
        history: historyReceipt(persistence),
      };
    });
  }

  return {
    previewSchedule, describePlan, listPlans, applyPlan, verifyPlan, undoPlan, undoPlanForUser,
    historyWarning: () => historyStatus().warning,
    historyStatus,
    resetHistory: async () => {
      const outcome = await history.reset();
      if (outcome?.ok && outcome.reset) forgetPersistedCaches();
      return outcome;
    },
    clearHistory: async () => {
      const outcome = await history.clear();
      if (!outcome.ok) return outcome;
      const hadRecords = [...plans.values()].some((plan) => plan.status !== 'previewed');
      forgetPersistedCaches();
      return { ...outcome, ok: true, cleared: outcome.cleared || hadRecords };
    },
  };
}
