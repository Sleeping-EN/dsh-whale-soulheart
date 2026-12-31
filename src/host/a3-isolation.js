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
import crypto from 'node:crypto';
import { withStateFileLock } from './state-file.js';
import { readRoutineConfig } from './routine-service.js';
import { resolveAt } from '../core/rhythm-window.js';
import { evaluateA3DeliveryGate } from '../core/a3-delivery-gate.js';

const LEDGER_VERSION = 1;
// R1 owner-tagged activations use version 3. Versions 1 and 2 remain readable
// for legacy and non-owner ledgers; version 3 is a hard downgrade barrier for
// older builds that would ignore the activation owner.
const COMPATIBLE_LEDGER_VERSIONS = new Set([1, 2, 3]);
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
    periods: {},
    sinkEvents: [],
    counters: { simulatedSinkCalls: 0, sinkClaims: 0, blocked: 0, missed: 0 },
    audit: [],
  };
}

export function createA3Isolation({
  configPath, ledgerPath, now = () => Date.now(), label = 'synthetic-a3', hostContext,
  taskIdPrefix = 'a3-synthetic-task',
} = {}) {
  if (typeof configPath !== 'string' || !configPath) throw new Error('A3 isolation requires configPath');
  if (typeof ledgerPath !== 'string' || !ledgerPath) throw new Error('A3 isolation requires ledgerPath');
  if (!hostContext || typeof hostContext.hostIdentity !== 'function'
    || typeof hostContext.configIdentity !== 'function' || typeof hostContext.ledgerIdentity !== 'function'
    || typeof hostContext.isRevoked !== 'function' || typeof hostContext.revokeActivation !== 'function'
    || typeof hostContext.issueActivation !== 'function' || typeof hostContext.getActivation !== 'function'
    || typeof hostContext.pauseActivation !== 'function' || typeof hostContext.resumeActivation !== 'function'
    || typeof hostContext.peekConfigIdentity !== 'function') {
    throw new Error('A3 isolation requires hostContext');
  }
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
    if (!COMPATIBLE_LEDGER_VERSIONS.has(parsed?.version)) throw new Error('A3 isolation ledger version unsupported');
    const ownerBound = Object.values(parsed.activations ?? {}).some((activation) =>
      activation && typeof activation === 'object' && activation.owner
      && typeof activation.owner === 'object' && typeof activation.owner.ownerId === 'string'
      && activation.owner.ownerId);
    if (ownerBound && parsed.version < 3) {
      parsed.version = 3;
      const temp = `${absoluteLedger}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      try {
        fs.writeFileSync(temp, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
        fs.renameSync(temp, absoluteLedger);
      } catch (error) {
        try { fs.rmSync(temp, { force: true }); } catch { /* original error is useful */ }
        throw error;
      }
    }
    if (!parsed.periods) parsed.periods = {};
    if (!parsed.counters) parsed.counters = { simulatedSinkCalls: 0, sinkClaims: 0, blocked: 0, missed: 0 };
    return parsed;
  }

  function currentIdentities() {
    return {
      hostIdentity: hostContext.hostIdentity(),
      configIdentity: hostContext.configIdentity(configPath),
      ledgerIdentity: hostContext.ledgerIdentity(absoluteLedger),
    };
  }

  function contextMatchesRegistration(record, identities) {
    return Boolean(record)
      && record.hostIdentity === identities.hostIdentity
      && record.configIdentity === identities.configIdentity
      && record.ledgerIdentity === identities.ledgerIdentity;
  }

  function registrationMatchesActivation(record, activation) {
    return Boolean(record) && Boolean(activation)
      && record.hostIdentity === activation.hostIdentity
      && record.configIdentity === activation.configIdentity
      && record.ledgerIdentity === activation.ledgerIdentity
      && record.sessionId === activation.sessionId
      && record.taskId === activation.taskId
      && record.configRevision === activation.configRevision
      && record.anchorUtcMs === activation.anchorUtcMs
      && record.intervalMinutes === activation.intervalMinutes
      && (record.mode ?? 'fixed') === (activation.mode ?? 'fixed')
      && JSON.stringify(record.policy ?? null) === JSON.stringify(activation.policy ?? null)
      && JSON.stringify(record.owner ?? null) === JSON.stringify(activation.owner ?? null)
      && record.authorizationVersion === activation.authorizationVersion;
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
      intervalMinutes: activation.intervalMinutes,
      taskId: activation.taskId,
      hostIdentity: activation.hostIdentity,
      configIdentity: activation.configIdentity,
      ledgerIdentity: activation.ledgerIdentity,
      createdAt: activation.createdAt,
      updatedAt: activation.updatedAt,
      ...(activation.mode === 'dynamic' ? { mode: activation.mode, policy: activation.policy ?? null } : {}),
      ...(activation.owner ? { owner: JSON.parse(JSON.stringify(activation.owner)) } : {}),
      ...(activation.pausedAt !== undefined ? { pausedAt: activation.pausedAt } : {}),
      ...(activation.resumedAt !== undefined ? { resumedAt: activation.resumedAt } : {}),
      ...(activation.revokedAt !== undefined ? { revokedAt: activation.revokedAt } : {}),
    };
  }

  function nextDueFor(activation, afterUtcMs) {
    const intervalMinutes = activation.intervalMinutes;
    if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1440
      || !Number.isFinite(activation.anchorUtcMs) || !Number.isFinite(afterUtcMs)) return null;
    const step = intervalMinutes * 60_000;
    const n = Math.max(1, Math.floor((afterUtcMs - activation.anchorUtcMs) / step) + 1);
    return activation.anchorUtcMs + n * step;
  }

  async function authorize({ sessionId, intervalMinutes = 60, nowUtcMs = nowMs(), mode = 'fixed', policy = null, owner = null } = {}) {
    if (typeof sessionId !== 'string' || sessionId.trim().length === 0) return { ok: false, code: 'session-id-required' };
    if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1440) {
      return { ok: false, code: 'invalid-interval-minutes' };
    }
    if (typeof nowUtcMs !== 'number' || !Number.isFinite(nowUtcMs)) return { ok: false, code: 'invalid-now' };
    return await withLedger(async () => {
      const read = await readRoutineConfig(configPath);
      if (read.status !== 'valid') return { ok: false, code: 'routine-config-unavailable', status: read.status };
      const identities = currentIdentities();
      const current = currentActivation();
      if (current && ['active', 'paused'].includes(current.status)) {
        const hostRecord = hostContext.getActivation(current.activationId);
        if (contextMatchesRegistration(hostRecord, identities) && ['active', 'paused'].includes(hostRecord.status)) {
          return { ok: false, code: 'activation-already-exists', activation: publicActivation(current) };
        }
        // An unregistered/context-mismatched/revoked host record is not a live
        // authorization here. Only an explicit authorize() may replace it.
      }
      const taskId = `${taskIdPrefix}-${state.nextTask++}`;
      const issued = hostContext.issueActivation({
        configIdentity: identities.configIdentity,
        ledgerIdentity: identities.ledgerIdentity,
        sessionId: sessionId.trim(),
        taskId,
        configRevision: read.revision,
        anchorUtcMs: nowUtcMs,
        intervalMinutes,
        createdAt: nowUtcMs,
        ...(mode === 'dynamic' ? { mode, policy } : {}),
        ...(owner ? { owner } : {}),
      });
      const activation = { ...issued };
      const activationId = activation.activationId;
      state.activations[activationId] = activation;
      state.currentActivationId = activationId;
      state.tasks[taskId] = {
        taskId, activationId, sessionId: activation.sessionId, exists: true, enabled: true,
        synthetic: true, createdAt: nowUtcMs, ...identities,
      };
      audit('activation-created', nowUtcMs, {
        activationId, authorizationVersion: activation.authorizationVersion, taskId, simulatedOnly: true,
      });
      persist();
      return {
        ok: true, activation: publicActivation(activation), task: { ...state.tasks[taskId] },
        nextDueAtUtcMs: mode === 'dynamic' ? null : nextDueFor(activation, nowUtcMs),
        simulatedOnly: true, realScheduling: false, realHostTaskMutations: REAL_HOST_TASK_MUTATIONS,
      };
    });
  }

  async function pause({ nowUtcMs = nowMs() } = {}) {
    return await withLedger(async () => {
      const activation = currentActivation();
      if (!activation) return { ok: false, code: 'no-activation' };
      if (activation.status !== 'active') return { ok: false, code: 'not-active', status: activation.status };
      const identities = currentIdentities();
      const hostRecord = hostContext.getActivation(activation.activationId);
      if (!hostRecord) return { ok: false, code: 'activation-not-registered' };
      if (!contextMatchesRegistration(hostRecord, identities)) return { ok: false, code: 'activation-context-mismatch' };
      if (hostRecord.status === 'revoked') return { ok: false, code: 'authorization-revoked', status: hostRecord.status };
      if (hostRecord.status !== 'active') return { ok: false, code: 'not-active', status: hostRecord.status };
      if (!registrationMatchesActivation(hostRecord, activation)) return { ok: false, code: 'activation-registration-mismatch' };
      const hostPaused = hostContext.pauseActivation(activation.activationId, nowUtcMs);
      if (!hostPaused || hostPaused.status !== 'paused') return { ok: false, code: 'activation-registration-mismatch' };
      activation.status = hostPaused.status;
      activation.pausedAt = hostPaused.pausedAt;
      activation.updatedAt = hostPaused.updatedAt;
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
      const identities = currentIdentities();
      const hostRecord = hostContext.getActivation(activation.activationId);
      if (!hostRecord) return { ok: false, code: 'activation-not-registered' };
      if (!contextMatchesRegistration(hostRecord, identities)) return { ok: false, code: 'activation-context-mismatch' };
      if (hostRecord.status === 'revoked') return { ok: false, code: 'authorization-revoked', status: hostRecord.status };
      if (hostRecord.status !== 'paused') return { ok: false, code: 'not-paused', status: hostRecord.status };
      if (!registrationMatchesActivation(hostRecord, activation)) return { ok: false, code: 'activation-registration-mismatch' };
      const hostResumed = hostContext.resumeActivation(activation.activationId, nowUtcMs);
      if (!hostResumed || hostResumed.status !== 'active') return { ok: false, code: 'activation-registration-mismatch' };
      activation.status = hostResumed.status;
      activation.authorizationVersion = hostResumed.authorizationVersion;
      activation.resumedAt = hostResumed.resumedAt;
      activation.updatedAt = hostResumed.updatedAt;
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
      const identities = currentIdentities();
      const hostRecord = hostContext.getActivation(activation.activationId);
      if (!hostRecord) return { ok: false, code: 'activation-not-registered' };
      if (!contextMatchesRegistration(hostRecord, identities)) return { ok: false, code: 'activation-context-mismatch' };
      // Host-owned tombstone first: restoring an older ledger snapshot must
      // not revive this activation after the host has seen the revocation.
      const hostRevokedRecord = hostContext.revokeActivation(activation.activationId, nowUtcMs);
      if (!hostRevokedRecord) return { ok: false, code: 'activation-not-registered' };
      activation.status = hostRevokedRecord.status;
      activation.revokedAt = hostRevokedRecord.revokedAt;
      activation.updatedAt = hostRevokedRecord.updatedAt;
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

  async function enqueueTriggerUnlocked({
    dueAtUtcMs, activationId = null, taskId = null, sessionId = null,
    authorizationVersion = null, configRevision = null,
  } = {}) {
    const activation = activationId ? state.activations[activationId] : currentActivation();
    if (!activation) return { ok: false, code: 'no-activation' };
    const capturedTaskId = taskId ?? activation.taskId;
    const capturedVersion = authorizationVersion ?? activation.authorizationVersion;
    const capturedConfigRevision = configRevision ?? activation.configRevision;
    const periodSource = [
      activation.hostIdentity, activation.configIdentity, activation.ledgerIdentity,
      activation.activationId, capturedTaskId, capturedVersion, dueAtUtcMs,
    ].join('\0');
    const periodId = `a3-period-${crypto.createHash('sha256').update(periodSource).digest('hex')}`;
    const existing = state.periods[periodId];
    if (existing) {
      return {
        ok: true, queued: false, duplicate: true, periodId, existingCallbackId: existing.callbackId,
        simulatedOnly: true, realScheduling: false,
      };
    }
    const callback = {
      callbackId: `a3-callback-${state.nextCallback++}`,
      periodId,
      activationId: activation.activationId,
      taskId: capturedTaskId,
      sessionId: sessionId ?? activation.sessionId,
      authorizationVersion: capturedVersion,
      configRevision: capturedConfigRevision,
      hostIdentity: activation.hostIdentity,
      configIdentity: activation.configIdentity,
      ledgerIdentity: activation.ledgerIdentity,
      dueAtUtcMs, enqueuedAtUtcMs: nowMs(), status: 'queued',
    };
    state.callbacks[callback.callbackId] = callback;
    state.periods[periodId] = {
      periodId, callbackId: callback.callbackId, dueAtUtcMs, createdAtUtcMs: nowMs(),
    };
    audit('callback-enqueued', nowMs(), { callbackId: callback.callbackId, periodId, dueAtUtcMs, simulatedOnly: true });
    persist();
    return {
      ok: true, queued: true, duplicate: false, periodId, callbackId: callback.callbackId, callback: { ...callback },
      simulatedOnly: true, realScheduling: false,
    };
  }

  async function enqueueTrigger({
    dueAtUtcMs, activationId = null, taskId = null, sessionId = null,
    authorizationVersion = null, configRevision = null,
  } = {}) {
    if (typeof dueAtUtcMs !== 'number' || !Number.isFinite(dueAtUtcMs)) return { ok: false, code: 'invalid-due-time' };
    return await withLedger(() => enqueueTriggerUnlocked({
      dueAtUtcMs, activationId, taskId, sessionId, authorizationVersion, configRevision,
    }));
  }

  async function nextDueAt({ afterUtcMs = nowMs() } = {}) {
    if (typeof afterUtcMs !== 'number' || !Number.isFinite(afterUtcMs)) return { ok: false, code: 'invalid-after-time' };
    return await withLedger(async () => {
      const activation = currentActivation();
      if (!activation) return { ok: false, code: 'no-activation' };
      if (activation.status !== 'active') return { ok: false, code: 'not-active', status: activation.status };
      const dueAtUtcMs = nextDueFor(activation, afterUtcMs);
      if (dueAtUtcMs === null) return { ok: false, code: 'invalid-anchor-cadence' };
      return { ok: true, dueAtUtcMs, anchorUtcMs: activation.anchorUtcMs, intervalMinutes: activation.intervalMinutes };
    });
  }

  async function scheduleNextPeriod({ afterUtcMs = nowMs() } = {}) {
    if (typeof afterUtcMs !== 'number' || !Number.isFinite(afterUtcMs)) return { ok: false, code: 'invalid-after-time' };
    return await withLedger(async () => {
      const activation = currentActivation();
      if (!activation) return { ok: false, code: 'no-activation' };
      if (activation.status !== 'active') return { ok: false, code: 'not-active', status: activation.status };
      const dueAtUtcMs = nextDueFor(activation, afterUtcMs);
      if (dueAtUtcMs === null) return { ok: false, code: 'invalid-anchor-cadence' };
      const queued = await enqueueTriggerUnlocked({ dueAtUtcMs });
      if (!queued.ok) return queued;
      return {
        ...queued, dueAtUtcMs, anchorUtcMs: activation.anchorUtcMs,
        intervalMinutes: activation.intervalMinutes, derivedFromAnchor: true,
      };
    });
  }

async function processDueUnlocked(nowUtcMs, { restartReconciliation = false, sessionCheck } = {}) {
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
    const identities = currentIdentities();
    const decisions = [];
    let sinksThisRun = 0;
    for (const callback of Object.values(state.callbacks)) {
      if (callback.status !== 'queued' || callback.dueAtUtcMs > nowUtcMs) continue;
      const activation = state.activations[callback.activationId] ?? null;
      const task = state.tasks[callback.taskId] ?? null;
      const decision = evaluateA3DeliveryGate({
        callback, activation, task, currentConfigRevision, quiet, nowUtcMs,
        currentHostIdentity: identities.hostIdentity,
        currentConfigIdentity: identities.configIdentity,
        currentLedgerIdentity: identities.ledgerIdentity,
        hostRevoked: hostContext.isRevoked(callback.activationId),
        hostActivation: hostContext.getActivation(callback.activationId), restartReconciliation,
        sessionCheck,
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

  async function processDue({ nowUtcMs = nowMs(), sessionCheck } = {}) {
    return await withLedger(() => processDueUnlocked(nowUtcMs, { sessionCheck }));
  }

  async function reconcileAfterRestart({ nowUtcMs = nowMs(), sessionCheck } = {}) {
    return await withLedger(async () => {
      const processed = await processDueUnlocked(nowUtcMs, { restartReconciliation: true, sessionCheck });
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
      const identities = {
        hostIdentity: hostContext.hostIdentity(),
        configIdentity: hostContext.peekConfigIdentity(configPath),
        ledgerIdentity: hostContext.ledgerIdentity(absoluteLedger),
      };
      return {
        isolationOnly: true,
        realScheduling: 'disabled',
        realHostTaskMutations: REAL_HOST_TASK_MUTATIONS,
        ledgerPath: absoluteLedger,
        config: { status: read.status, revision: read.revision ?? null },
        hostContext: {
          ...identities,
          ...hostContext.snapshot(),
          activationTombstoned: activation ? hostContext.isRevoked(activation.activationId) : false,
        },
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
          periods: Object.keys(state.periods).length,
          sinkClaims: state.counters.sinkClaims ?? 0,
          simulatedSinkCalls: state.counters.simulatedSinkCalls,
          blocked: state.counters.blocked, missed: state.counters.missed,
        },
        callbacks: callbacks.map((item) => ({
          callbackId: item.callbackId, periodId: item.periodId ?? null, status: item.status, reason: item.reason ?? null,
          dueAtUtcMs: item.dueAtUtcMs,
        })),
        recentAudit: state.audit.slice(-8),
      };
    });
  }

  async function setCompatibilityVersion(version) {
    if (!COMPATIBLE_LEDGER_VERSIONS.has(version)) return { ok: false, code: 'unsupported-ledger-version' };
    return await withLedger(async () => {
      state.version = version;
      audit('ledger-compatibility-version', nowMs(), { version });
      persist();
      return { ok: true, version };
    });
  }

  return {
    authorize, pause, resume, revoke, simulateTaskDeletion, simulateTaskPause, simulateTaskResume,
    enqueueTrigger, nextDueAt, scheduleNextPeriod, processDue, reconcileAfterRestart, status,
    setCompatibilityVersion,
  };
}
