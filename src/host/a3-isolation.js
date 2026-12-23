/**
 * A3 isolation-only scheduler/authorization harness.
 *
 * There is deliberately NO DSH schedule import or host write here. Everything
 * happens in a caller-provided isolated directory with synthetic session ids
 * and a fake sink. It proves the pre-delivery gate can be placed before a
 * synthetic visible sink; it is not a real scheduler, activation, message, or
 * claim that any user saw a message. Real scheduling stays disabled.
 *
 * Every ledger mutation runs through the same state-file lock and reloads the
 * ledger, so two harness instances cannot both claim the same callback. A
 * callback is durably marked sink-claimed BEFORE the synthetic sink is called;
 * retries/restarts will never call it again.
 */
import fs from 'node:fs';
import path from 'node:path';
import { withStateFileLock } from './state-file.js';
import { readRoutineConfig } from './routine-service.js';
import { resolveAt } from '../core/rhythm-window.js';
import { evaluateA3DeliveryGate } from '../core/a3-delivery-gate.js';

const LEDGER_VERSION = 1;
const REAL_HOST_TASK_MUTATIONS = 0;

function emptyState(label) {
  return {
    version: LEDGER_VERSION,
    label,
    nextActivation: 1,
    nextTask: 1,
    nextCallback: 1,
    nextAuthorizationVersion: 1,
    activations: {},
    currentActivationId: null,
    tasks: {},
    callbacks: {},
    sinkEvents: [],
    counters: { simulatedSinkCalls: 0, sinkClaims: 0, blocked: 0, missed: 0 },
    audit: [],
  };
}

export function createA3Isolation({ configPath, ledgerPath, now = () => Date.now(), label = 'synthetic-a3' } = {}) {
  if (typeof configPath !== 'string' || !configPath) throw new Error('A3 isolation requires configPath');
  if (typeof ledgerPath !== 'string' || !ledgerPath) throw new Error('A3 isolation requires ledgerPath');
  const absoluteLedger = path.resolve(ledgerPath);
  let state = loadState();
  const nowMs = () => { const value = now(); return typeof value === 'number' ? value : new Date(value).getTime(); };

  function loadState() {
    let text;
    try { text = fs.readFileSync(absoluteLedger, 'utf8'); } catch (error) {
      if (error?.code === 'ENOENT') return emptyState(label);
      throw error;
    }
    const parsed = JSON.parse(text);
    if (parsed?.version !== LEDGER_VERSION) throw new Error('A3 isolation ledger version unsupported');
    return parsed;
  }

  function persist() {
    fs.mkdirSync(path.dirname(absoluteLedger), { recursive: true });
    const temp = `${absoluteLedger}.tmp-${process.pid}`;
    fs.writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    fs.renameSync(temp, absoluteLedger);
  }

  async function withLedger(task) {
    return await withStateFileLock(absoluteLedger, async () => {
      state = loadState();
      return await task();
    });
  }

  function audit(event, atUtcMs, detail = {}) {
    state.audit.push({ event, atUtcMs, ...detail });
    if (state.audit.length > 300) state.audit = state.audit.slice(-300);
  }

  function currentActivation() {
    return state.currentActivationId ? state.activations[state.currentActivationId] ?? null : null;
  }

  function publicActivation(activation) {
    if (!activation) return null;
    return {
      activationId: activation.activationId,
      configRevision: activation.configRevision,
      sessionId: activation.sessionId,
      authorizationVersion: activation.authorizationVersion,
      status: activation.status,
      anchorUtcMs: activation.anchorUtcMs,
      taskId: activation.taskId,
      createdAt: activation.createdAt,
      updatedAt: activation.updatedAt,
      ...(activation.pausedAt !== undefined ? { pausedAt: activation.pausedAt } : {}),
      ...(activation.resumedAt !== undefined ? { resumedAt: activation.resumedAt } : {}),
      ...(activation.revokedAt !== undefined ? { revokedAt: activation.revokedAt } : {}),
    };
  }

  async function authorize({ sessionId, nowUtcMs = nowMs() } = {}) {
    if (typeof sessionId !== 'string' || sessionId.trim().length === 0) return { ok: false, code: 'session-id-required' };
    return await withLedger(async () => {
      const read = await readRoutineConfig(configPath);
      if (read.status !== 'valid') return { ok: false, code: 'routine-config-unavailable', status: read.status };
      const current = currentActivation();
      if (current && ['active', 'paused'].includes(current.status)) {
        return { ok: false, code: 'activation-already-exists', activation: publicActivation(current) };
      }
      const activationId = `a3-activation-${state.nextActivation++}`;
      const taskId = `a3-synthetic-task-${state.nextTask++}`;
      const authorizationVersion = state.nextAuthorizationVersion++;
      const activation = {
        activationId, configRevision: read.revision, sessionId: sessionId.trim(),
        authorizationVersion, status: 'active', anchorUtcMs: nowUtcMs,
        taskId, createdAt: nowUtcMs, updatedAt: nowUtcMs,
      };
      state.activations[activationId] = activation;
      state.currentActivationId = activationId;
      state.tasks[taskId] = {
        taskId, activationId, sessionId: activation.sessionId, exists: true, enabled: true,
        synthetic: true, createdAt: nowUtcMs,
      };
      audit('activation-created', nowUtcMs, { activationId, authorizationVersion, taskId, simulatedOnly: true });
      persist();
      return {
        ok: true, activation: publicActivation(activation), task: { ...state.tasks[taskId] },
        simulatedOnly: true, realScheduling: false, realHostTaskMutations: REAL_HOST_TASK_MUTATIONS,
      };
    });
  }

  async function pause({ nowUtcMs = nowMs() } = {}) {
    return await withLedger(async () => {
      const activation = currentActivation();
      if (!activation) return { ok: false, code: 'no-activation' };
      if (activation.status !== 'active') return { ok: false, code: 'not-active', status: activation.status };
      activation.status = 'paused';
      activation.pausedAt = nowUtcMs;
      activation.updatedAt = nowUtcMs;
      audit('authorization-paused', nowUtcMs, { activationId: activation.activationId });
      persist();
      return { ok: true, status: activation.status, activation: publicActivation(activation) };
    });
  }

  async function resume({ nowUtcMs = nowMs() } = {}) {
    return await withLedger(async () => {
      const activation = currentActivation();
      if (!activation) return { ok: false, code: 'no-activation' };
      if (activation.status !== 'paused') return { ok: false, code: 'not-paused', status: activation.status };
      const task = state.tasks[activation.taskId];
      if (!task || task.exists !== true) return { ok: false, code: 'task-missing', activation: publicActivation(activation) };
      activation.status = 'active';
      activation.authorizationVersion = state.nextAuthorizationVersion++;
      activation.resumedAt = nowUtcMs;
      activation.updatedAt = nowUtcMs;
      audit('authorization-resumed', nowUtcMs, {
        activationId: activation.activationId, authorizationVersion: activation.authorizationVersion,
      });
      persist();
      return { ok: true, status: activation.status, activation: publicActivation(activation) };
    });
  }

  async function revoke({ nowUtcMs = nowMs() } = {}) {
    return await withLedger(async () => {
      const activation = currentActivation();
      if (!activation) return { ok: false, code: 'no-activation' };
      activation.status = 'revoked';
      activation.revokedAt = nowUtcMs;
      activation.updatedAt = nowUtcMs;
      audit('authorization-revoked', nowUtcMs, { activationId: activation.activationId });
      persist();
      return { ok: true, status: activation.status, activation: publicActivation(activation) };
    });
  }

  async function simulateTaskDeletion(taskId, { nowUtcMs = nowMs() } = {}) {
    return await withLedger(async () => {
      const task = state.tasks[taskId];
      if (!task) return { ok: false, code: 'task-not-found' };
      if (task.exists !== true) return { ok: false, code: 'task-already-missing' };
      task.exists = false;
      task.enabled = false;
      task.status = 'deleted';
      task.deletedAt = nowUtcMs;
      audit('manual-task-deletion', nowUtcMs, { taskId, activationId: task.activationId });
      persist();
      return { ok: true, taskId, taskExists: false, taskEnabled: false };
    });
  }

  async function simulateTaskPause(taskId, { nowUtcMs = nowMs() } = {}) {
    return await withLedger(async () => {
      const task = state.tasks[taskId];
      if (!task) return { ok: false, code: 'task-not-found' };
      if (task.exists !== true) return { ok: false, code: 'task-missing' };
      task.enabled = false;
      task.status = 'paused';
      task.pausedAt = nowUtcMs;
      audit('manual-task-pause', nowUtcMs, { taskId, activationId: task.activationId });
      persist();
      return { ok: true, taskId, taskExists: true, taskEnabled: false };
    });
  }

  async function simulateTaskResume(taskId, { nowUtcMs = nowMs() } = {}) {
    return await withLedger(async () => {
      const task = state.tasks[taskId];
      if (!task) return { ok: false, code: 'task-not-found' };
      if (task.exists !== true) return { ok: false, code: 'task-missing' };
      task.enabled = true;
      task.status = 'active';
      task.resumedAt = nowUtcMs;
      audit('manual-task-resume', nowUtcMs, { taskId, activationId: task.activationId });
      persist();
      return { ok: true, taskId, taskExists: true, taskEnabled: true };
    });
  }

  async function enqueueTrigger({
    dueAtUtcMs, activationId = null, taskId = null, sessionId = null,
    authorizationVersion = null, configRevision = null,
  } = {}) {
    if (typeof dueAtUtcMs !== 'number' || !Number.isFinite(dueAtUtcMs)) return { ok: false, code: 'invalid-due-time' };
    return await withLedger(async () => {
      const activation = activationId ? state.activations[activationId] : currentActivation();
      if (!activation) return { ok: false, code: 'no-activation' };
      const callback = {
        callbackId: `a3-callback-${state.nextCallback++}`,
        activationId: activation.activationId,
        taskId: taskId ?? activation.taskId,
        sessionId: sessionId ?? activation.sessionId,
        authorizationVersion: authorizationVersion ?? activation.authorizationVersion,
        configRevision: configRevision ?? activation.configRevision,
        dueAtUtcMs, enqueuedAtUtcMs: nowMs(), status: 'queued',
      };
      state.callbacks[callback.callbackId] = callback;
      audit('callback-enqueued', nowMs(), { callbackId: callback.callbackId, dueAtUtcMs, simulatedOnly: true });
      persist();
      return {
        ok: true, queued: true, callbackId: callback.callbackId, callback: { ...callback },
        simulatedOnly: true, realScheduling: false,
      };
    });
  }

  async function processDueUnlocked(nowUtcMs) {
    const read = await readRoutineConfig(configPath);
    let quiet = null;
    if (read.status === 'valid') {
      const stateAt = resolveAt(
        { sleepAt: read.config.sleepAt, wakeAt: read.config.wakeAt, timeZone: read.config.timeZone },
        read.config.overrides, nowUtcMs,
      );
      quiet = stateAt.ok ? stateAt.phase === 'sleep-window' : null;
    }
    const currentConfigRevision = read.status === 'valid' ? read.revision : null;
    const decisions = [];
    let sinksThisRun = 0;
    for (const callback of Object.values(state.callbacks)) {
      if (callback.status !== 'queued' || callback.dueAtUtcMs > nowUtcMs) continue;
      const activation = state.activations[callback.activationId] ?? null;
      const task = state.tasks[callback.taskId] ?? null;
      const decision = evaluateA3DeliveryGate({
        callback, activation, task, currentConfigRevision, quiet, nowUtcMs,
      });
      callback.decidedAtUtcMs = nowUtcMs;
      callback.reason = decision.reason;
      if (!decision.allow) {
        callback.status = decision.reason === 'overdue' ? 'missed' : 'blocked';
        if (decision.reason === 'overdue') state.counters.missed += 1;
        else state.counters.blocked += 1;
        audit('delivery-blocked', nowUtcMs, { callbackId: callback.callbackId, reason: decision.reason });
        decisions.push({
          callbackId: callback.callbackId, status: callback.status, reason: decision.reason,
          simulatedSinkCalled: false,
        });
        continue;
      }

      // Durable claim BEFORE the synthetic visible sink call. A callback that
      // was already claimed is never considered queued again (at-most-once).
      callback.status = 'sink-claimed';
      callback.reason = 'sink-claimed';
      callback.claimedAtUtcMs = nowUtcMs;
      state.counters.sinkClaims = (state.counters.sinkClaims ?? 0) + 1;
      try {
        persist();
      } catch (error) {
        state = loadState();
        return {
          ok: false, code: 'ledger-persist-failed', stage: 'claim',
          detail: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
          decisions, simulatedSinkCallsThisRun: sinksThisRun, simulatedSinkCalls: state.counters.simulatedSinkCalls,
        };
      }

      state.counters.simulatedSinkCalls += 1;
      sinksThisRun += 1;
      callback.status = 'simulated-sink-called';
      callback.reason = 'allowed';
      callback.decidedAtUtcMs = nowUtcMs;
      state.sinkEvents.push({ callbackId: callback.callbackId, atUtcMs: nowUtcMs, simulatedOnly: true });
      audit('simulated-sink-called', nowUtcMs, { callbackId: callback.callbackId, simulatedOnly: true });
      decisions.push({
        callbackId: callback.callbackId, status: callback.status, reason: decision.reason,
        simulatedSinkCalled: true,
      });
      try {
        persist();
      } catch (error) {
        // The sink WAS called once and the claim is durable on disk. Never
        // replay it: callers receive an explicit uncertain-post-claim state.
        return {
          ok: false, code: 'ledger-persist-after-claim-failed', stage: 'after-sink',
          detail: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
          decisions, simulatedSinkCallsThisRun: sinksThisRun, simulatedSinkCalls: state.counters.simulatedSinkCalls,
        };
      }
    }
    if (decisions.length > 0) {
      try { persist(); } catch (error) {
        state = loadState();
        return {
          ok: false, code: 'ledger-persist-failed', stage: 'decisions',
          detail: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
          decisions, simulatedSinkCallsThisRun: sinksThisRun, simulatedSinkCalls: state.counters.simulatedSinkCalls,
        };
      }
    }
    return {
      ok: true, decisions, simulatedSinkCallsThisRun: sinksThisRun,
      simulatedSinkCalls: state.counters.simulatedSinkCalls, simulatedOnly: true,
    };
  }

  async function processDue({ nowUtcMs = nowMs() } = {}) {
    return await withLedger(() => processDueUnlocked(nowUtcMs));
  }

  async function reconcileAfterRestart({ nowUtcMs = nowMs() } = {}) {
    return await withLedger(async () => {
      const processed = await processDueUnlocked(nowUtcMs);
      if (processed.ok) {
        audit('restart-reconciliation', nowUtcMs, { simulatedOnly: true });
        try { persist(); } catch (error) {
          return {
            ...processed, ok: false, code: 'ledger-persist-failed', stage: 'restart-audit',
            detail: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
          };
        }
      }
      return {
        ...processed, reconciledAtUtcMs: nowUtcMs,
        overdueBlocked: processed.decisions.filter((item) => item.reason === 'overdue').length,
      };
    });
  }

  async function status() {
    return await withLedger(async () => {
      const read = await readRoutineConfig(configPath);
      const activation = currentActivation();
      const tasks = Object.values(state.tasks);
      const callbacks = Object.values(state.callbacks);
      return {
        isolationOnly: true,
        realScheduling: 'disabled',
        realHostTaskMutations: REAL_HOST_TASK_MUTATIONS,
        ledgerPath: absoluteLedger,
        config: { status: read.status, revision: read.revision ?? null },
        activation: publicActivation(activation),
        activationCount: Object.keys(state.activations).length,
        taskCount: tasks.filter((task) => task.exists === true).length,
        taskCounts: {
          syntheticExisting: tasks.filter((task) => task.exists === true).length,
          syntheticEnabled: tasks.filter((task) => task.exists === true && task.enabled === true).length,
          syntheticTotal: tasks.length,
        },
        queue: {
          queued: callbacks.filter((item) => item.status === 'queued').length,
          sinkClaims: state.counters.sinkClaims ?? 0,
          simulatedSinkCalls: state.counters.simulatedSinkCalls,
          blocked: state.counters.blocked, missed: state.counters.missed,
        },
        callbacks: callbacks.map((item) => ({
          callbackId: item.callbackId, status: item.status, reason: item.reason ?? null,
          dueAtUtcMs: item.dueAtUtcMs,
        })),
        recentAudit: state.audit.slice(-8),
      };
    });
  }

  return {
    authorize, pause, resume, revoke, simulateTaskDeletion, simulateTaskPause, simulateTaskResume,
    enqueueTrigger, processDue, reconcileAfterRestart, status,
  };
}
