/**
 * Formal A heartbeat runtime for a live Soulheart Host plugin.
 *
 * The A3 isolation ledger/gate is reused for its authorization versions,
 * host-owned config/ledger identity and at-most-once period claims. Unlike
 * the A4 probe this service uses the live Host timer, the live Host session
 * store, and an explicit user/host approval before it can arm anything.
 * `simulated-sink-called` in the reused ledger means "internal rhythm event
 * accepted"; this module never calls an Agent, model, message channel or
 * DSH schedule API.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createA3HostContext } from './a3-host-context.js';
import { createA3Isolation } from './a3-isolation.js';
import { readRoutineConfig } from './routine-service.js';
import { APPROVAL_GRANT } from './setup-plan-service.js';
import {
  validateDynamicPlan, nextDynamicDue, dynamicPlanPreview,
  DYNAMIC_HEARTBEAT_STRATEGY, DYNAMIC_HEARTBEAT_PREVIEW_TTL_MS,
} from '../core/heartbeat-dynamic.js';

const RESULT_AUDIT = new Set(['simulated-sink-called', 'delivery-blocked']);
const DYNAMIC_STATE_VERSION = 1;

function emptyDynamicState() {
  return { version: DYNAMIC_STATE_VERSION, revision: 0, plan: null, previous: null, lastSchedule: null, oneShot: null, lastOneShot: null, history: [] };
}

function loadDynamicStateFile(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (error) {
    if (error?.code === 'ENOENT') return emptyDynamicState();
    throw error;
  }
  const parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!parsed || typeof parsed !== 'object' || parsed.version !== DYNAMIC_STATE_VERSION
    || !Number.isInteger(parsed.revision) || parsed.revision < 0
    || !Array.isArray(parsed.history)) throw new Error('dynamic-state-invalid');
  if (parsed.plan !== null && parsed.plan !== undefined) {
    const checked = validateDynamicPlan(parsed.plan);
    if (!checked.ok) throw new Error('dynamic-state-invalid');
  }
  return parsed;
}

function safeCode(error, fallback) {
  return typeof error?.code === 'string' ? error.code : fallback;
}

function confirmed(confirmation) {
  if (!confirmation || typeof confirmation !== 'object') return false;
  if (confirmation.kind === 'dashboard') return confirmation.confirm === true;
  if (confirmation.kind === 'host-approval') return confirmation.outcome === APPROVAL_GRANT;
  return false;
}

function normalizeSessionResult(value) {
  if (value === true) return { valid: true, via: 'host' };
  if (value && typeof value === 'object' && value.valid === true) {
    return { valid: true, ...(typeof value.via === 'string' ? { via: value.via } : {}) };
  }
  return { valid: false, code: typeof value?.code === 'string' ? value.code : 'session-missing' };
}

function nextDueFromActivation(activation, afterUtcMs) {
  if (!activation || activation.status !== 'active') return null;
  const step = activation.intervalMinutes * 60_000;
  if (!Number.isFinite(activation.anchorUtcMs) || !Number.isFinite(afterUtcMs) || !Number.isFinite(step) || step <= 0) return null;
  const n = Math.max(1, Math.floor((afterUtcMs - activation.anchorUtcMs) / step) + 1);
  return activation.anchorUtcMs + n * step;
}

export function createAHeartbeatService({
  configPath, ledgerPath, hostContextPath,
  now = () => Date.now(), timerTimeout,
  isSessionValid = null, listSessions = async () => [], listSessionCandidates = null,
  dynamicStatePath, readCMoodState = null, random = Math.random, onInternalEvent = null,
  resolveOwner = null,
} = {}) {
  if (typeof configPath !== 'string' || !configPath) throw new Error('createAHeartbeatService requires configPath');
  if (typeof ledgerPath !== 'string' || !ledgerPath) throw new Error('createAHeartbeatService requires ledgerPath');
  if (typeof hostContextPath !== 'string' || !hostContextPath) throw new Error('createAHeartbeatService requires hostContextPath');
  const absoluteConfig = path.resolve(configPath);
  const absoluteLedger = path.resolve(ledgerPath);
  const absoluteDynamic = path.resolve(dynamicStatePath || path.join(path.dirname(absoluteLedger), 'a-heartbeat-dynamic.json'));
  let dynamicState = null;
  let dynamicStateError = null;
  async function ownerForSession(sessionId) {
    if (typeof resolveOwner !== 'function') return { ok: true, owner: null };
    try {
      const resolved = await resolveOwner(sessionId);
      if (!resolved?.ok) return { ok: false, code: resolved?.code ?? 'owner-unresolved' };
      if (typeof resolved.individualId !== 'string' || !resolved.individualId) return { ok: false, code: 'owner-required' };
      return {
        ok: true,
        owner: {
          ownerId: resolved.individualId,
          channelRevision: Number.isInteger(resolved.channelRevision) ? resolved.channelRevision : null,
        },
      };
    } catch { return { ok: false, code: 'owner-resolution-failed' }; }
  }
  function ownerMatchesActivation(activation, owner) {
    if (!owner) return true;
    const stored = activation?.owner ?? null;
    if (!stored || stored.ownerId !== owner.ownerId) return false;
    if (Number.isInteger(stored.channelRevision) && Number.isInteger(owner.channelRevision)
      && stored.channelRevision !== owner.channelRevision) return false;
    return true;
  }
  function ownerIdOfActivation(activation) {
    const value = activation?.owner?.ownerId;
    return typeof value === 'string' && value.length > 0 ? value : null;
  }
  // The single A slot may only be replaced by its current fish. An activation
  // without an owner (4.18 legacy) is also protected once a fish resolves.
  // Only the occupant's stable id is returned; its session, policy, interval
  // and channel generation stay private.
  function liveOwnerConflict(activation, owner) {
    if (!owner) return null;
    const storedOwnerId = ownerIdOfActivation(activation);
    if (!storedOwnerId || storedOwnerId !== owner.ownerId) return { ownerId: storedOwnerId };
    return null;
  }
  // Resolve the owner for an explicit tool/panel scope. A scope without an
  // ownerId uses the Host owner resolver for its session; an unbound session
  // is rejected instead of falling back to the installation-wide view.
  async function scopeOwner(scope) {
    if (!scope || typeof scope !== 'object' || Array.isArray(scope)) return { ok: false, code: 'scope-required' };
    if (scope.ownerId !== undefined && scope.ownerId !== null) {
      if (typeof scope.ownerId !== 'string' || scope.ownerId.trim().length === 0) return { ok: false, code: 'owner-required' };
      return { ok: true, owner: { ownerId: scope.ownerId.trim() } };
    }
    const sessionId = typeof scope.sessionId === 'string' ? scope.sessionId.trim() : '';
    if (sessionId && typeof resolveOwner === 'function') {
      const resolved = await ownerForSession(sessionId);
      if (!resolved.ok) return { ok: false, code: resolved.code };
      if (!resolved.owner) return { ok: false, code: 'owner-required' };
      return { ok: true, owner: resolved.owner };
    }
    return { ok: false, code: 'owner-required' };
  }
  function configView(read) {
    return {
      status: read.status, revision: read.revision ?? null, code: read.code ?? null,
      ...(read.status === 'valid' ? {
        timeZone: read.config.timeZone, sleepAt: read.config.sleepAt, wakeAt: read.config.wakeAt,
        previewIntervalMinutes: read.config.preview?.intervalMinutes ?? null,
        previewAnchorLocalTime: read.config.preview?.anchorLocalTime ?? null,
      } : {}),
    };
  }
  try { dynamicState = loadDynamicStateFile(absoluteDynamic); } catch (error) {
    dynamicStateError = safeCode(error, 'dynamic-state-invalid');
  }
  const dynamicPreviews = new Map();
  const oneShotPreviews = new Map();

  let hostContext = null;
  let harness = null;
  let initFailure = null;
  try {
    hostContext = createA3HostContext({ statePath: hostContextPath });
    harness = createA3Isolation({
      configPath: absoluteConfig, ledgerPath: absoluteLedger, hostContext, now, label: 'a-heartbeat',
      taskIdPrefix: 'soulheart-a-heartbeat-plan',
    });
  } catch (error) {
    initFailure = safeCode(error, 'ledger-invalid');
  }

  const runtime = {
    started: false, disposed: false, timerDispose: null, timerDueAtMs: null, timerGeneration: 0,
    timerError: null, cleanupError: null, lastReconcile: null, lastArm: null, startError: null,
  };
  let startPromise = null;
  let tail = Promise.resolve();
  function exclusive(task) {
    const run = tail.then(task, task);
    tail = run.then(() => undefined, () => undefined);
    return run;
  }

  function clearTimer() {
    const dispose = runtime.timerDispose;
    runtime.timerDispose = null;
    runtime.timerDueAtMs = null;
    if (typeof dispose !== 'function') return { ok: true };
    try {
      dispose();
      return { ok: true };
    } catch (error) {
      runtime.cleanupError = `timer-dispose-failed:${safeCode(error, 'UNKNOWN')}`;
      return { ok: false, code: 'timer-cleanup-failed', detail: safeCode(error, 'UNKNOWN') };
    }
  }

  async function readConfig() {
    return await readRoutineConfig(absoluteConfig);
  }

  function readRawLedger() {
    try {
      return JSON.parse(fs.readFileSync(absoluteLedger, 'utf8').replace(/^\uFEFF/, ''));
    } catch {
      return null;
    }
  }

  function cloneJson(value) {
    return value === undefined || value === null ? value : JSON.parse(JSON.stringify(value));
  }

  function persistDynamicState(next) {
    fs.mkdirSync(path.dirname(absoluteDynamic), { recursive: true });
    const temp = `${absoluteDynamic}.tmp-${process.pid}`;
    fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    fs.renameSync(temp, absoluteDynamic);
    dynamicState = next;
    dynamicStateError = null;
  }

  function queuedCallbackFor(activationId) {
    const raw = readRawLedger();
    if (!raw?.callbacks || typeof raw.callbacks !== 'object') return null;
    return Object.values(raw.callbacks).find((callback) => callback?.activationId === activationId && callback.status === 'queued') ?? null;
  }

  function currentDynamicSchedule(activation) {
    const schedule = dynamicState?.lastSchedule ?? null;
    if (!activation || !schedule || schedule.activationId !== activation.activationId
      || schedule.authorizationVersion !== activation.authorizationVersion) return null;
    return schedule;
  }

  function clearDynamicOneShot(outcome) {
    if (!dynamicState?.oneShot) return true;
    try {
      persistDynamicState({
        ...dynamicState, oneShot: null,
        lastOneShot: { id: dynamicState.oneShot.id, deltaMinutes: dynamicState.oneShot.deltaMinutes, outcome, atUtcMs: now() },
      });
      return true;
    } catch {
      return false;
    }
  }

  function resultAuditFromLedger(raw, activationId) {
    if (!raw || !Array.isArray(raw.audit)) return [];
    const callbacks = raw.callbacks && typeof raw.callbacks === 'object' ? raw.callbacks : {};
    const results = [];
    for (let index = raw.audit.length - 1; index >= 0 && results.length < 5; index -= 1) {
      const entry = raw.audit[index];
      if (!RESULT_AUDIT.has(entry.event)) continue;
      const callback = callbacks[entry.callbackId] ?? null;
      if (activationId && callback?.activationId && callback.activationId !== activationId) continue;
      const accepted = entry.event === 'simulated-sink-called';
      const reason = accepted ? 'allowed' : (entry.reason ?? callback?.reason ?? null);
      results.push({
        atUtcMs: entry.atUtcMs ?? null,
        outcome: accepted ? 'internal-event-accepted' : (reason === 'overdue' ? 'missed' : 'blocked'),
        reason,
        callbackId: entry.callbackId ?? null,
        periodId: callback?.periodId ?? null,
        dueAtUtcMs: callback?.dueAtUtcMs ?? null,
      });
    }
    return results;
  }

  function hostRecordFor(activation) {
    if (!hostContext || !activation) return null;
    try { return hostContext.getActivation(activation.activationId); } catch { return null; }
  }

  function hostRecordMatches(record, activation) {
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

  function hostBindingIdentities() {
    if (!hostContext) return null;
    return {
      configIdentity: hostContext.peekConfigIdentity(absoluteConfig),
      ledgerIdentity: hostContext.ledgerIdentity(absoluteLedger),
    };
  }

  // Used only when the ledger has no current activation. A Host record can
  // still prove that an authorization exists for this exact binding. This is
  // deliberately narrower than listing every authorization in Host context.
  function hostLiveWithoutLedger() {
    try {
      const binding = hostBindingIdentities();
      if (!binding || typeof binding.configIdentity !== 'string' || !binding.configIdentity) {
        return { ok: true, binding, items: [] };
      }
      return { ok: true, binding, items: hostContext.liveActivations(binding) };
    } catch (error) {
      return {
        ok: false, binding: null, items: [], code: 'host-authorization-check-failed',
        detail: safeCode(error, 'host-context-unreadable'),
      };
    }
  }

  async function checkSession(sessionId) {
    if (typeof isSessionValid !== 'function') return { valid: false, code: 'session-validator-unavailable' };
    try {
      return normalizeSessionResult(await isSessionValid(sessionId));
    } catch {
      return { valid: false, code: 'session-check-failed' };
    }
  }

  // R2-02: a session may exist while still not being a legitimate heartbeat
  // target. When a Host candidate directory is available, the same verified
  // rules used by the panel also gate authorization; excluded rows report the
  // concrete reason instead of silently binding an unverified session.
  async function sessionEligibilityProblem(sessionId) {
    if (typeof listSessionCandidates !== 'function') return null;
    try {
      const report = await listSessionCandidates();
      if (!report || !Array.isArray(report.candidates)) return 'session-candidates-failed';
      if (report.candidates.some((entry) => entry?.sessionId === sessionId)) return null;
      const excluded = Array.isArray(report.excluded)
        ? report.excluded.find((entry) => entry?.sessionId === sessionId) : null;
      return excluded && typeof excluded.reason === 'string' && excluded.reason.length > 0
        ? excluded.reason : 'session-not-eligible';
    } catch {
      return 'session-candidates-failed';
    }
  }

  async function deliverySessionCheck(activation) {
    if (!activation || activation.status !== 'active') return undefined;
    if (typeof resolveOwner === 'function') {
      const invalid = (code) => ({
        activationId: activation.activationId, sessionId: activation.sessionId, valid: false, code,
      });
      const owner = await ownerForSession(activation.sessionId);
      if (!owner.ok) return invalid(owner.code);
      if (!ownerMatchesActivation(activation, owner.owner)) {
        return invalid(activation.owner ? 'target-owner-changed' : 'owner-authorization-required');
      }
    }
    const session = await checkSession(activation.sessionId);
    return {
      activationId: activation.activationId,
      sessionId: activation.sessionId,
      valid: session.valid === true,
      code: session.valid === true ? null : (session.code ?? 'session-check-failed'),
    };
  }

  async function healthOf(status, read) {
    const activation = status?.activation ?? null;
    if (!activation) return { ok: true };
    if (activation.mode === 'dynamic') {
      const checked = validateDynamicPlan(activation.policy?.plan);
      if (!checked.ok || activation.policy?.strategyVersion !== DYNAMIC_HEARTBEAT_STRATEGY
        || activation.intervalMinutes !== checked.plan.baseMinutes) {
        return { ok: false, code: 'dynamic-policy-invalid' };
      }
    }
    const hostRecord = hostRecordFor(activation);
    if (!hostRecord) return { ok: false, code: 'activation-not-registered' };
    if (hostContext.isRevoked(activation.activationId) || hostRecord.status === 'revoked') {
      return { ok: false, code: 'authorization-revoked', terminal: true };
    }
    if (!hostRecordMatches(hostRecord, activation)) return { ok: false, code: 'activation-registration-mismatch' };
    if (read.status !== 'valid') return { ok: false, code: 'routine-config-unavailable', detail: read.status };
    if (read.revision !== activation.configRevision) return { ok: false, code: 'configuration-changed' };
    const session = await checkSession(activation.sessionId);
    if (!session.valid) return { ok: false, code: session.code };
    return { ok: true, session };
  }

  async function inspect() {
    if (!harness) return { status: null, read: await readConfig(), health: { ok: false, code: initFailure ?? 'runtime-unavailable' } };
    let status;
    try { status = await harness.status(); } catch (error) {
      runtime.timerError = safeCode(error, 'ledger-invalid');
      return { status: null, read: await readConfig(), health: { ok: false, code: runtime.timerError } };
    }
    let read = await readConfig();
    let health = await healthOf(status, read);
    const activation = status.activation;
    if (activation?.status === 'active' && !health.ok && !health.terminal
      && health.code !== 'activation-not-registered' && health.code !== 'activation-registration-mismatch') {
      const paused = await harness.pause({ nowUtcMs: now() });
      if (paused.ok) {
        clearTimer();
        status = await harness.status();
        read = await readConfig();
        health = await healthOf(status, read);
      }
    }
    return { status, read, health };
  }

  async function readDynamicSource(plan, sessionId = null) {
    if (!plan?.stateRule?.enabled) return null;
    if (typeof readCMoodState !== 'function') return { ok: false, code: 'state-source-unavailable' };
    try {
      // C mood is read for the activation's own session/workspace, never for
      // whichever workspace happens to be the Host default.
      const snapshot = await readCMoodState(sessionId);
      return snapshot && typeof snapshot === 'object' ? snapshot : { ok: false, code: 'state-source-invalid' };
    } catch {
      return { ok: false, code: 'state-source-failed' };
    }
  }

  async function scheduleDynamicNext(activation) {
    const checked = validateDynamicPlan(activation.policy?.plan);
    if (!activation.policy || activation.policy.strategyVersion !== DYNAMIC_HEARTBEAT_STRATEGY || !checked.ok) {
      return { ok: false, code: 'dynamic-policy-missing' };
    }
    const queued = queuedCallbackFor(activation.activationId);
    if (queued) {
      return { ok: true, dueAtUtcMs: queued.dueAtUtcMs, callbackId: queued.callbackId, duplicate: true, dynamic: true, reused: true };
    }
    const read = await readConfig();
    if (read.status !== 'valid') return { ok: false, code: 'routine-config-unavailable' };
    const oneShot = dynamicState?.oneShot ?? null;
    let oneShotOffsetMinutes = 0;
    let oneShotOutcome = null;
    if (oneShot) {
      const matches = oneShot.activationId === activation.activationId
        && oneShot.authorizationVersion === activation.authorizationVersion
        && oneShot.planRevision === activation.policy.planRevision;
      if (!matches) oneShotOutcome = 'superseded';
      else if (now() >= oneShot.expiresAtUtcMs) oneShotOutcome = 'expired';
      else { oneShotOffsetMinutes = oneShot.deltaMinutes; oneShotOutcome = 'used'; }
    }
    const source = await readDynamicSource(checked.plan, activation.sessionId);
    const next = nextDynamicDue({
      plan: checked.plan, afterUtcMs: now(), routineConfig: read.config,
      stateSnapshot: source, rng: random, oneShotMinutes: oneShotOffsetMinutes,
    });
    if (!next.ok) return { ok: false, code: next.code };
    // Reserve/consume a one-shot before enqueueing. If the later schedule write fails
    // (or the process restarts), the durable state already has oneShot=null, so the
    // still-queued callback can fire once but the offset can never be redeemed twice.
    const previousDynamicState = dynamicState ? cloneJson(dynamicState) : emptyDynamicState();
    let consumedDynamicState = null;
    if (oneShotOutcome) {
      consumedDynamicState = {
        ...cloneJson(previousDynamicState),
        oneShot: null,
        lastOneShot: {
          id: oneShot.id, deltaMinutes: oneShot.deltaMinutes, outcome: oneShotOutcome, atUtcMs: now(),
        },
      };
      try {
        persistDynamicState(consumedDynamicState);
      } catch (error) {
        return { ok: false, code: 'dynamic-schedule-state-failed', detail: safeCode(error, 'UNKNOWN') };
      }
    }
    const restoreAfterEnqueueFailure = () => {
      if (!consumedDynamicState) return;
      try { persistDynamicState(previousDynamicState); } catch { /* fail closed: one-shot stays consumed */ }
    };
    let enqueued;
    try {
      enqueued = await harness.enqueueTrigger({
        dueAtUtcMs: next.dueAtUtcMs, activationId: activation.activationId, taskId: activation.taskId,
        sessionId: activation.sessionId, authorizationVersion: activation.authorizationVersion,
        configRevision: activation.configRevision,
      });
    } catch (error) {
      restoreAfterEnqueueFailure();
      return { ok: false, code: safeCode(error, 'dynamic-enqueue-failed') };
    }
    if (!enqueued.ok) {
      restoreAfterEnqueueFailure();
      return { ok: false, code: enqueued.code ?? 'dynamic-enqueue-failed' };
    }
    const schedule = {
      activationId: activation.activationId, authorizationVersion: activation.authorizationVersion,
      planRevision: activation.policy.planRevision, strategyVersion: activation.policy.strategyVersion,
      computedAtUtcMs: now(), dueAtUtcMs: next.dueAtUtcMs, firstDueAtUtcMs: next.firstDueAtUtcMs,
      delayMinutes: next.delayMinutes, breakdown: next.breakdown, reasons: next.reasons,
      sleepDeferredMs: next.sleepDeferredMs, sleepDeferral: next.sleepDeferral,
    };
    try {
      const nextDynamicState = { ...(consumedDynamicState ?? cloneJson(previousDynamicState)), lastSchedule: schedule };
      persistDynamicState(nextDynamicState);
    } catch (error) {
      if (consumedDynamicState) {
        // The enqueued period and the durable consumed marker are both already safe.
        // Keep this timer armed; pausing here would invalidate the queued callback on
        // the next authorizationVersion bump. The full lastSchedule can be rewritten
        // by the following schedule computation.
        dynamicState = { ...consumedDynamicState, lastSchedule: schedule };
        return {
          ok: true, dueAtUtcMs: next.dueAtUtcMs,
          callbackId: enqueued.callbackId ?? enqueued.existingCallbackId ?? null,
          duplicate: enqueued.duplicate === true, dynamic: true, recoveredScheduleStateWriteFailure: true,
        };
      }
      return { ok: false, code: 'dynamic-schedule-state-failed', detail: safeCode(error, 'UNKNOWN') };
    }
    return { ok: true, dueAtUtcMs: next.dueAtUtcMs, callbackId: enqueued.callbackId ?? enqueued.existingCallbackId ?? null, duplicate: enqueued.duplicate === true, dynamic: true };
  }

  async function armNextUnlocked() {
    if (runtime.disposed) return { ok: false, code: 'disposed' };
    const cleared = clearTimer();
    if (!cleared.ok) return cleared;
    if (typeof timerTimeout !== 'function') {
      runtime.timerError = 'timer-unavailable';
      return { ok: false, code: 'timer-unavailable' };
    }
    let status;
    try { status = await harness.status(); } catch (error) {
      runtime.timerError = safeCode(error, 'ledger-invalid');
      return { ok: false, code: runtime.timerError };
    }
    if (!status.activation || status.activation.status !== 'active') {
      runtime.lastArm = { ok: false, code: 'not-active', status: status.activation?.status ?? null };
      return { ok: false, code: 'not-active', status: status.activation?.status ?? null };
    }
    let scheduled;
    if (status.activation.mode === 'dynamic') {
      try { scheduled = await scheduleDynamicNext(status.activation); } catch (error) {
        runtime.timerError = safeCode(error, 'timer-schedule-failed');
        return { ok: false, code: runtime.timerError };
      }
    } else {
      try { scheduled = await harness.scheduleNextPeriod({ afterUtcMs: now() }); } catch (error) {
        runtime.timerError = safeCode(error, 'timer-schedule-failed');
        return { ok: false, code: runtime.timerError };
      }
    }
    if (!scheduled.ok) {
      runtime.timerError = scheduled.code;
      return { ok: false, code: scheduled.code };
    }
    const waitMs = Math.max(0, scheduled.dueAtUtcMs - now());
    const generation = runtime.timerGeneration + 1;
    runtime.timerGeneration = generation;
    try {
      const dispose = timerTimeout(() => { onTimer(generation); }, waitMs);
      if (typeof dispose !== 'function') throw new TypeError('timer did not return a disposer');
      runtime.timerDispose = dispose;
      runtime.timerDueAtMs = scheduled.dueAtUtcMs;
      runtime.timerError = null;
      runtime.lastArm = { ok: true, dueAtUtcMs: scheduled.dueAtUtcMs, waitMs, duplicate: scheduled.duplicate === true, callbackId: scheduled.callbackId ?? scheduled.existingCallbackId ?? null };
      return { ok: true, dueAtUtcMs: scheduled.dueAtUtcMs, waitMs, duplicate: scheduled.duplicate === true, callbackId: scheduled.callbackId ?? scheduled.existingCallbackId ?? null };
    } catch (error) {
      runtime.timerDispose = null;
      runtime.timerDueAtMs = null;
      runtime.timerError = 'timer-schedule-failed';
      return { ok: false, code: 'timer-schedule-failed', detail: safeCode(error, 'UNKNOWN') };
    }
  }

  function onTimer(generation) {
    if (runtime.disposed || generation !== runtime.timerGeneration) return;
    runtime.timerDispose = null;
    runtime.timerDueAtMs = null;
    void exclusive(async () => {
      if (runtime.disposed || generation !== runtime.timerGeneration) return;
      let sessionCheck;
      let before = null;
      try {
        before = await harness.status();
        sessionCheck = await deliverySessionCheck(before.activation);
      } catch (error) {
        runtime.timerError = safeCode(error, 'timer-process-failed');
        return;
      }
      let result;
      try { result = await harness.processDue({ nowUtcMs: now(), sessionCheck }); } catch (error) {
        runtime.timerError = safeCode(error, 'timer-process-failed');
        return;
      }
      if (!result.ok) {
        runtime.timerError = result.code ?? 'timer-process-failed';
        return;
      }
      if (typeof onInternalEvent === 'function') {
        const accepted = (result.decisions ?? []).filter((item) => item.simulatedSinkCalled === true || item.status === 'simulated-sink-called');
        if (accepted.length > 0) {
          try {
            await onInternalEvent({
              atUtcMs: now(), sessionId: before?.activation?.sessionId ?? null,
              activationId: before?.activation?.activationId ?? null,
              activationOwner: before?.activation?.owner ?? null,
              decisions: accepted.map((item) => ({ callbackId: item.callbackId, status: item.status, reason: item.reason })),
            });
          } catch { /* J opportunity failure must not alter A heartbeat processing */ }
        }
      }
      if (runtime.disposed) return;
      const inspected = await inspect();
      if (inspected.status?.activation?.status === 'active' && inspected.health.ok) {
        const armed = await armNextUnlocked();
        if (!armed.ok && !runtime.disposed) {
          await harness.pause({ nowUtcMs: now() }).catch(() => null);
        }
      }
    });
  }

  async function viewUnlocked(scope = null) {
    const inspected = await inspect();
    const { status, read, health } = inspected;
    let phase = 'off';
    let reason = null;
    let orphanCheck = null;
    const activation = status?.activation ?? null;
    if (scope && activation) {
      const conflict = liveOwnerConflict(activation, { ownerId: scope.ownerId });
      if (conflict) {
        // The installation slot is occupied by another fish (or a legacy
        // unowned activation). Keep the user-level routine config, but do not
        // expose the occupant's session, policy, interval, results or timer.
        return {
          phase: 'needs-attention', reason: 'heartbeat-owner-policy-conflict',
          observedAtUtcMs: now(),
          occupiedBy: { ownerId: conflict.ownerId },
          mode: null,
          dynamic: null,
          config: configView(read),
          authorization: null,
          policy: null,
          sessionId: null,
          nextDueAtUtcMs: null,
          nextCandidateDueAtUtcMs: null,
          recentResults: [],
          lastResult: null,
          health: { ok: false, code: 'heartbeat-owner-policy-conflict' },
          timer: { armed: false, dueAtUtcMs: null, error: null, cleanupError: null },
          sessions: null,
          sessionsError: null,
          sessionCandidates: null,
          sessionExcluded: null,
          sessionCandidatesError: null,
          sessionCandidateDiagnostics: null,
          hostAuthorizationsWithoutLedger: null,
          capabilities: {
            canAuthorize: false, canPause: false, canResume: false, canCancel: false,
            canAuthorizeDynamic: false, canSaveDynamicPlan: false,
          },
          lastReconcile: null,
          internalEvents: { accepted: 0, recentAccepted: 0 },
        };
      }
    }
    let hostRecord = hostRecordFor(activation);
    let hostMismatch = false;
    if (initFailure || !harness || !status) {
      phase = 'needs-attention'; reason = initFailure ?? runtime.timerError ?? 'ledger-invalid';
    } else if (!activation) {
      orphanCheck = hostLiveWithoutLedger();
      if (!orphanCheck.ok) { phase = 'needs-attention'; reason = orphanCheck.code; }
      else if (orphanCheck.items.length > 0) { phase = 'needs-attention'; reason = 'host-authorization-without-ledger'; }
      else {
        phase = 'off'; reason = read.status === 'valid' ? 'not-authorized' : (read.status === 'missing' ? 'routine-config-missing' : `routine-config-${read.status}`);
      }
    } else if (activation.status === 'revoked' || hostContext.isRevoked(activation.activationId) || hostRecord?.status === 'revoked') {
      phase = 'off'; reason = 'authorization-revoked';
    } else if (activation.status === 'paused' || hostRecord?.status === 'paused') {
      if (activation.status !== hostRecord?.status) { hostMismatch = true; phase = 'needs-attention'; reason = 'activation-state-mismatch'; }
      else { phase = 'paused'; reason = !health.ok ? health.code : (runtime.timerError ?? 'authorization-paused'); }
    } else if (health.ok) {
      if (activation.status === 'active' && runtime.timerDispose !== null && runtime.timerDueAtMs !== null) {
        phase = 'active'; reason = 'authorized';
      } else {
        phase = 'needs-attention'; reason = runtime.timerError ?? 'timer-not-armed';
      }
    } else {
      phase = 'needs-attention'; reason = health.code;
    }

    let sessions = null;
    let sessionsError = null;
    try {
      const listed = await listSessions();
      if (Array.isArray(listed)) {
        sessions = listed.map((entry) => typeof entry === 'string'
          ? { id: entry, live: null, persisted: null }
          : { id: entry.id, live: entry.live ?? null, persisted: entry.persisted ?? null })
          .filter((entry) => typeof entry.id === 'string' && entry.id.length > 0)
          .slice(0, 50);
      }
      } catch { sessionsError = 'session-list-failed'; }

    let sessionCandidates = null;
    let sessionExcluded = null;
    let sessionCandidatesError = null;
    let sessionCandidateDiagnostics = null;
    if (typeof listSessionCandidates === 'function') {
      try {
        const report = await listSessionCandidates();
        if (report && Array.isArray(report.candidates)) {
          sessionCandidates = report.candidates;
          sessionExcluded = Array.isArray(report.excluded) ? report.excluded : [];
          sessionCandidateDiagnostics = report.diagnostics ?? null;
          if (typeof report.error === 'string' && report.error.length > 0) sessionCandidatesError = report.error;
        } else sessionCandidatesError = 'session-candidates-failed';
      } catch { sessionCandidatesError = 'session-candidates-failed'; }
    } else {
      // No Host workspace verifier: listing sessions alone is not enough to
      // offer a binding, so the panel must explain why it cannot offer one.
      sessionCandidatesError = 'session-eligibility-unavailable';
    }

    const raw = readRawLedger();
    const recentResults = resultAuditFromLedger(raw, activation?.activationId ?? null).slice(0, 5);
    const acceptedTotal = Number.isInteger(raw?.counters?.simulatedSinkCalls)
      ? raw.counters.simulatedSinkCalls : 0;
    const canResume = phase === 'paused' && health.ok && activation?.status === 'paused' && !hostMismatch;
    const dynamicActivePolicy = activation?.mode === 'dynamic' ? (activation.policy ?? null) : null;
    const dynamicSchedule = activation?.mode === 'dynamic' ? currentDynamicSchedule(activation) : null;
    const savedDynamicPlan = dynamicStateError ? null : (dynamicState?.plan ?? null);
    const activeMatchesSaved = Boolean(dynamicActivePolicy && savedDynamicPlan
      && JSON.stringify(dynamicActivePolicy.plan ?? null) === JSON.stringify(savedDynamicPlan));
    const dynamicInfo = {
      status: dynamicStateError ? 'invalid' : (savedDynamicPlan ? 'saved' : 'none'),
      error: dynamicStateError,
      revision: dynamicState?.revision ?? null,
      plan: cloneJson(savedDynamicPlan),
      previousPlan: cloneJson(dynamicState?.previous ?? null),
      canUndo: Boolean(dynamicState?.previous),
      activePlan: cloneJson(dynamicActivePolicy?.plan ?? null),
      activePlanRevision: dynamicActivePolicy?.planRevision ?? null,
      authorizedPlanMatchesSaved: activeMatchesSaved,
      savedButNotRunning: Boolean(savedDynamicPlan && !activeMatchesSaved),
      lastSchedule: cloneJson(dynamicSchedule),
      oneShot: dynamicState?.oneShot
        ? { ...cloneJson(dynamicState.oneShot), expired: now() >= dynamicState.oneShot.expiresAtUtcMs }
        : null,
      lastOneShot: cloneJson(dynamicState?.lastOneShot ?? null),
      sourceBehavior: 'C energy is read only while stateRule.enabled and an active dynamic plan computes its next period; missing C becomes a zero state offset.',
      readAtSchedule: Boolean(dynamicActivePolicy?.plan?.stateRule?.enabled),
    };
    return {
      phase, reason, observedAtUtcMs: now(),
      mode: activation?.mode === 'dynamic' ? 'dynamic' : 'fixed',
      dynamic: dynamicInfo,
      config: configView(read),
      authorization: activation ? {
        activationId: activation.activationId, sessionId: activation.sessionId,
        intervalMinutes: activation.intervalMinutes, anchorUtcMs: activation.anchorUtcMs,
        authorizationVersion: activation.authorizationVersion, configRevision: activation.configRevision,
        status: activation.status, createdAt: activation.createdAt ?? null,
        pausedAt: activation.pausedAt ?? null, resumedAt: activation.resumedAt ?? null,
        revokedAt: activation.revokedAt ?? null,
        ...(activation.mode === 'dynamic' ? { mode: 'dynamic', policy: cloneJson(activation.policy ?? null) } : {}),
      } : null,
      health: { ok: health.ok, code: health.code ?? null },
      timer: {
        armed: runtime.timerDispose !== null && runtime.timerDueAtMs !== null,
        dueAtUtcMs: runtime.timerDueAtMs, error: runtime.timerError, cleanupError: runtime.cleanupError,
      },
      nextDueAtUtcMs: phase === 'active' ? runtime.timerDueAtMs : null,
      nextCandidateDueAtUtcMs: activation
        ? (activation.mode === 'dynamic' ? (dynamicSchedule?.dueAtUtcMs ?? null) : nextDueFromActivation(
          activation.status === 'paused' && canResume ? { ...activation, status: 'active' } : activation, now(),
        )) : null,
      recentResults, lastResult: recentResults[0] ?? null,
      sessions, sessionsError, sessionId: activation?.sessionId ?? null,
      sessionCandidates, sessionExcluded, sessionCandidatesError, sessionCandidateDiagnostics,
      hostAuthorizationsWithoutLedger: orphanCheck?.ok ? orphanCheck.items.length : null,
      capabilities: {
        canAuthorize: Boolean(harness) && !initFailure && read.status === 'valid' && (phase === 'off' || phase === 'paused'),
        canPause: phase === 'active' || (phase === 'needs-attention' && activation?.status === 'active'),
        canResume, canCancel: activation ? phase !== 'off' : Boolean(orphanCheck?.ok && orphanCheck.items.length > 0),
        canAuthorizeDynamic: Boolean(harness) && !initFailure && read.status === 'valid' && Boolean(savedDynamicPlan) && !dynamicStateError,
        canSaveDynamicPlan: Boolean(harness) && !initFailure && read.status === 'valid' && !dynamicStateError,
      },
      lastReconcile: runtime.lastReconcile,
      // The A4 isolation backend is deliberately not exposed as a production
      // scheduling capability. Internal decisions are recorded as results.
      internalEvents: {
        accepted: acceptedTotal,
        recentAccepted: recentResults.filter((entry) => entry.outcome === 'internal-event-accepted').length,
      },
    };
  }

  async function startUnlocked() {
    runtime.started = true;
    if (initFailure) return await viewUnlocked();
    try {
      const before = await harness.status();
      const sessionCheck = await deliverySessionCheck(before.activation);
      const reconciled = await harness.reconcileAfterRestart({ nowUtcMs: now(), sessionCheck });
      runtime.lastReconcile = {
        ok: reconciled.ok === true, code: reconciled.code ?? null,
        decisions: (reconciled.decisions ?? []).map((item) => ({ reason: item.reason, status: item.status })),
      };
    } catch (error) {
      runtime.startError = safeCode(error, 'reconcile-failed');
      runtime.timerError = runtime.startError;
      return await viewUnlocked();
    }
    const inspected = await inspect();
    if (inspected.status?.activation?.status === 'active' && inspected.health.ok) {
      const armed = await armNextUnlocked();
      if (!armed.ok && !runtime.disposed) {
        try { await harness.pause({ nowUtcMs: now() }); } catch { /* view will report the timer error */ }
      }
    }
    return await viewUnlocked();
  }

  function start() {
    if (!startPromise) startPromise = exclusive(startUnlocked);
    return startPromise;
  }

  function viewState(scope = null) {
    return exclusive(async () => {
      if (scope === null || scope === undefined) return await viewUnlocked(null);
      const resolved = await scopeOwner(scope);
      if (!resolved.ok) return { ok: false, code: resolved.code };
      return await viewUnlocked({ ownerId: resolved.owner.ownerId });
    });
  }

  function previewDynamic(input = {}) {
    return exclusive(async () => {
      if (initFailure) return { ok: false, code: initFailure };
      if (dynamicStateError) return { ok: false, code: dynamicStateError };
      const candidate = input && typeof input === 'object' && input.plan && typeof input.plan === 'object'
        ? input.plan : input;
      const checked = validateDynamicPlan(candidate);
      if (!checked.ok) return { ok: false, code: checked.code };
      const read = await readConfig();
      if (read.status !== 'valid') return { ok: false, code: 'routine-config-required', status: read.status };
      const current = now();
      for (const [id, pending] of dynamicPreviews) if (pending.expiresAtUtcMs <= current) dynamicPreviews.delete(id);
      const previewed = dynamicPlanPreview(checked.plan, { nowUtcMs: current, routineConfig: read.config, stateSnapshot: null });
      if (!previewed.ok) return { ok: false, code: previewed.code };
      const previewId = `dyn-preview-${crypto.randomUUID()}`;
      const confirmationToken = crypto.randomUUID();
      const expiresAtUtcMs = current + DYNAMIC_HEARTBEAT_PREVIEW_TTL_MS;
      dynamicPreviews.set(previewId, {
        plan: cloneJson(checked.plan), confirmationToken, expiresAtUtcMs,
        dynamicRevision: dynamicState.revision, routineRevision: read.revision, createdAtUtcMs: current,
      });
      return {
        ...previewed,
        previewId, confirmationToken, expiresAtUtcMs,
        originalPlan: cloneJson(dynamicState.plan),
        proposedPlan: cloneJson(checked.plan),
        originalRevision: dynamicState.revision,
        routineRevision: read.revision,
        sourceSummary: [
          { id: 'c-agent-energy', read: checked.plan.stateRule.enabled, availability: 'read only at schedule computation; same workspace; missing -> offset 0' },
          { id: 'confirmed-numeric-rule', read: false, value: checked.plan.personaOffsetMinutes, availability: 'explicit confirmed integer only; no persona prose parsing' },
          { id: 'routine-offset', read: false, value: checked.plan.routineOffsetMinutes, availability: 'explicit confirmed integer only' },
        ],
      };
    });
  }

  function saveDynamicPlan({ previewId, confirmationToken, confirmation } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      if (dynamicStateError) return { ok: false, code: dynamicStateError };
      const pending = dynamicPreviews.get(previewId);
      if (!pending) return { ok: false, code: 'preview-not-found' };
      if (pending.expiresAtUtcMs <= now()) {
        dynamicPreviews.delete(previewId);
        return { ok: false, code: 'preview-expired' };
      }
      if (pending.confirmationToken !== confirmationToken) return { ok: false, code: 'preview-token-mismatch' };
      if (pending.dynamicRevision !== dynamicState.revision) return { ok: false, code: 'stale-preview' };
      const read = await readConfig();
      if (read.status !== 'valid') return { ok: false, code: 'routine-config-required', status: read.status };
      if (read.revision !== pending.routineRevision) return { ok: false, code: 'stale-preview' };
      const checked = validateDynamicPlan(pending.plan);
      if (!checked.ok) return { ok: false, code: checked.code };
      const revision = dynamicState.revision + 1;
      const previous = cloneJson(dynamicState.plan);
      const nextState = {
        ...dynamicState, revision, plan: cloneJson(checked.plan), previous,
        history: [...dynamicState.history, {
          revision, action: 'save', atUtcMs: now(),
          summary: { baseMinutes: checked.plan.baseMinutes, minMinutes: checked.plan.minMinutes, maxMinutes: checked.plan.maxMinutes },
        }].slice(-20),
      };
      try { persistDynamicState(nextState); } catch (error) { return { ok: false, code: 'dynamic-state-write-failed', detail: safeCode(error, 'UNKNOWN') }; }
      dynamicPreviews.delete(previewId);
      return {
        ok: true, revision, plan: cloneJson(nextState.plan), previousPlan: cloneJson(previous),
        authorized: false, startsTimer: false,
        notice: 'Plan saved only. The saved plan is not running until a separate dynamic authorization.',
      };
    });
  }

  function previewDynamicOneShot(input = {}) {
    return exclusive(async () => {
      if (initFailure) return { ok: false, code: initFailure };
      if (dynamicStateError) return { ok: false, code: dynamicStateError };
      if (!validateDynamicPlan(dynamicState.plan).ok) return { ok: false, code: 'dynamic-plan-required' };
      const allowedInputKeys = new Set(['deltaMinutes', 'expiresInMinutes', 'expiresAtUtcMs', 'proposedBy']);
      if (Object.keys(input ?? {}).some((key) => !allowedInputKeys.has(key))) {
        return { ok: false, code: 'invalid-one-shot-input' };
      }
      const deltaMinutes = Number(input?.deltaMinutes);
      if (!Number.isInteger(deltaMinutes) || deltaMinutes === 0 || Math.abs(deltaMinutes) > 720) {
        return { ok: false, code: 'invalid-one-shot-offset' };
      }
      const current = now();
      let expiresAtUtcMs = Number.isFinite(input?.expiresAtUtcMs)
        ? input.expiresAtUtcMs
        : (Number.isInteger(input?.expiresInMinutes) ? current + input.expiresInMinutes * 60_000 : NaN);
      if (!Number.isFinite(expiresAtUtcMs) || expiresAtUtcMs <= current
        || expiresAtUtcMs > current + 7 * 24 * 60 * 60 * 1000) {
        return { ok: false, code: 'invalid-one-shot-expiry' };
      }
      if (dynamicState.oneShot && dynamicState.oneShot.expiresAtUtcMs > current) {
        return { ok: false, code: 'one-shot-pending' };
      }
      const inspected = await inspect();
      if (!inspected.status) return { ok: false, code: inspected.health.code ?? 'ledger-invalid' };
      const activation = inspected.status.activation;
      if (!activation || activation.mode !== 'dynamic' || activation.status !== 'active' || !inspected.health.ok) {
        return { ok: false, code: 'dynamic-authorization-required' };
      }
      for (const [id, pending] of oneShotPreviews) {
        if (pending.activationId === activation.activationId) oneShotPreviews.delete(id);
      }
      const proposalId = `one-shot-proposal-${crypto.randomUUID()}`;
      const confirmationToken = crypto.randomUUID();
      const acceptBeforeUtcMs = Math.min(expiresAtUtcMs, current + DYNAMIC_HEARTBEAT_PREVIEW_TTL_MS);
      oneShotPreviews.set(proposalId, {
        confirmationToken, deltaMinutes, expiresAtUtcMs, acceptBeforeUtcMs,
        activationId: activation.activationId, authorizationVersion: activation.authorizationVersion,
        planRevision: activation.policy?.planRevision ?? null,
      });
      return {
        ok: true, proposalId, confirmationToken,
        proposed: { deltaMinutes, expiresAtUtcMs },
        acceptBeforeUtcMs, proposedBy: typeof input?.proposedBy === 'string' ? input.proposedBy.slice(0, 40) : 'agent',
        previewExpiresAtUtcMs: acceptBeforeUtcMs,
        writes: false, grantsAuthorization: false, planUnchanged: true,
        notice: 'One-shot proposal only. The user must separately accept it; acceptance applies at most once to the next newly computed dynamic period and expires unused.',
      };
    });
  }

  function acceptDynamicOneShot({ proposalId, previewId, confirmationToken, confirmation } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      if (dynamicStateError) return { ok: false, code: dynamicStateError };
      const id = proposalId ?? previewId;
      const pending = oneShotPreviews.get(id);
      if (!pending) return { ok: false, code: 'proposal-not-found' };
      if (pending.confirmationToken !== confirmationToken) return { ok: false, code: 'proposal-token-mismatch' };
      const current = now();
      if (pending.acceptBeforeUtcMs <= current) {
        oneShotPreviews.delete(id);
        return { ok: false, code: 'proposal-expired' };
      }
      if (dynamicState.oneShot && dynamicState.oneShot.expiresAtUtcMs > current) return { ok: false, code: 'one-shot-pending' };
      const inspected = await inspect();
      if (!inspected.status) return { ok: false, code: inspected.health.code ?? 'ledger-invalid' };
      const activation = inspected.status.activation;
      if (!activation || activation.mode !== 'dynamic' || activation.status !== 'active' || !inspected.health.ok) {
        return { ok: false, code: 'dynamic-authorization-required' };
      }
      if (activation.activationId !== pending.activationId
        || activation.authorizationVersion !== pending.authorizationVersion
        || (activation.policy?.planRevision ?? null) !== pending.planRevision) {
        oneShotPreviews.delete(id);
        return { ok: false, code: 'stale-one-shot-proposal' };
      }
      const record = {
        id, deltaMinutes: pending.deltaMinutes, expiresAtUtcMs: pending.expiresAtUtcMs,
        acceptedAtUtcMs: current, activationId: pending.activationId,
        authorizationVersion: pending.authorizationVersion, planRevision: pending.planRevision,
      };
      try { persistDynamicState({ ...dynamicState, oneShot: record }); } catch (error) {
        return { ok: false, code: 'dynamic-state-write-failed', detail: safeCode(error, 'UNKNOWN') };
      }
      oneShotPreviews.delete(id);
      return {
        ok: true, accepted: true, oneShot: cloneJson(record), planUnchanged: true,
        planRevision: dynamicState.revision,
        notice: 'Accepted for one use. It applies only when the next dynamic period is newly computed; no long-term plan field changes.',
      };
    });
  }

  function rejectDynamicOneShot(input = {}) {
    const id = input?.proposalId ?? input?.previewId;
    const proposalFound = oneShotPreviews.delete(id);
    return { ok: true, rejected: true, proposalFound };
  }

  function closeDynamicOneShot({ confirmation } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      if (dynamicStateError) return { ok: false, code: dynamicStateError };
      const pending = dynamicState?.oneShot;
      if (!pending) return { ok: false, code: 'one-shot-none' };
      const current = now();
      const outcome = pending.expiresAtUtcMs <= current ? 'expired' : 'closed';
      try {
        persistDynamicState({
          ...dynamicState,
          oneShot: null,
          lastOneShot: { id: pending.id, deltaMinutes: pending.deltaMinutes, outcome, atUtcMs: current },
        });
      } catch (error) {
        return { ok: false, code: 'dynamic-state-write-failed', detail: safeCode(error, 'UNKNOWN') };
      }
      return {
        ok: true, closed: true, outcome, planUnchanged: true, planRevision: dynamicState.revision,
        notice: 'The accepted unused one-shot adjustment is closed. The saved dynamic plan and preferences are unchanged.',
      };
    });
  }

  function undoDynamicPlan({ confirmation } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      if (dynamicStateError) return { ok: false, code: dynamicStateError };
      if (!dynamicState.previous) return { ok: false, code: 'no-previous-plan' };
      const current = cloneJson(dynamicState.plan);
      const restored = cloneJson(dynamicState.previous);
      const revision = dynamicState.revision + 1;
      const nextState = {
        ...dynamicState, revision, plan: restored, previous: current,
        history: [...dynamicState.history, { revision, action: 'undo-save', atUtcMs: now() }].slice(-20),
      };
      try { persistDynamicState(nextState); } catch (error) { return { ok: false, code: 'dynamic-state-write-failed', detail: safeCode(error, 'UNKNOWN') }; }
      return {
        ok: true, revision, plan: cloneJson(restored), previousPlan: current,
        authorizationUnchanged: true,
        notice: 'Previous saved plan restored. This never revives a revoked or paused authorization.',
      };
    });
  }

  function authorizeDynamic({ sessionId, planRevision, confirmation } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      if (dynamicStateError) return { ok: false, code: dynamicStateError };
      const checked = validateDynamicPlan(dynamicState.plan);
      if (!checked.ok) return { ok: false, code: 'dynamic-plan-required' };
      if (planRevision !== dynamicState.revision) {
        return { ok: false, code: 'stale-plan', currentRevision: dynamicState.revision };
      }
      if (typeof sessionId !== 'string' || !sessionId.trim()) return { ok: false, code: 'session-id-required' };
      const read = await readConfig();
      if (read.status !== 'valid') return { ok: false, code: 'routine-config-required', status: read.status };
      const session = await checkSession(sessionId.trim());
      if (!session.valid) return { ok: false, code: session.code };
      const eligibility = await sessionEligibilityProblem(sessionId.trim());
      if (eligibility) return { ok: false, code: eligibility };
      const ownerResult = await ownerForSession(sessionId.trim());
      if (!ownerResult.ok) return { ok: false, code: ownerResult.code };
      const owner = ownerResult.owner;
      const inspected = await inspect();
      if (!inspected.status) return { ok: false, code: inspected.health.code ?? 'ledger-invalid' };
      const policy = {
        strategyVersion: DYNAMIC_HEARTBEAT_STRATEGY, planRevision: dynamicState.revision,
        plan: cloneJson(dynamicState.plan),
      };
      const activation = inspected.status.activation;
      if (!activation) {
        const orphanCheck = hostLiveWithoutLedger();
        if (!orphanCheck.ok) return { ok: false, code: orphanCheck.code };
        if (orphanCheck.items.length > 0) return { ok: false, code: 'host-authorization-without-ledger' };
      }
      const hostRecord = hostRecordFor(activation);
      const liveExisting = Boolean(activation) && ['active', 'paused'].includes(activation.status)
        && Boolean(hostRecord) && ['active', 'paused'].includes(hostRecord.status);
      if (liveExisting) {
        const conflict = liveOwnerConflict(activation, owner);
        if (conflict) return { ok: false, code: 'heartbeat-owner-policy-conflict', occupiedBy: conflict };
      }
      const sameDynamic = Boolean(activation) && activation.mode === 'dynamic'
        && activation.sessionId === sessionId.trim()
        && JSON.stringify(activation.policy ?? null) === JSON.stringify(policy)
        && ownerMatchesActivation(activation, owner);
      if (activation && activation.status === 'active' && liveExisting && sameDynamic && inspected.health.ok) {
        const armed = await armNextUnlocked();
        return armed.ok
          ? { ok: true, alreadyActive: true, activation, nextDueAtUtcMs: armed.dueAtUtcMs }
          : { ok: false, code: 'timer-arm-failed', detail: armed.code, activation };
      }
      if (activation && activation.status === 'paused' && liveExisting && sameDynamic) {
        return { ok: false, code: 'authorization-paused', activation };
      }
      const previousLive = liveExisting ? activation : null;
      if (previousLive) {
        const revoked = await harness.revoke({ nowUtcMs: now() });
        if (!revoked.ok) return { ok: false, code: revoked.code ?? 'authorization-revoke-failed' };
        clearTimer();
      }
      let issued;
      try {
        issued = await harness.authorize({
          sessionId: sessionId.trim(), intervalMinutes: checked.plan.baseMinutes,
          nowUtcMs: now(), mode: 'dynamic', policy,
          ...(owner ? { owner } : {}),
        });
      } catch (error) {
        issued = { ok: false, code: safeCode(error, 'dynamic-authorization-failed') };
      }
      if (!issued.ok) {
        let rollback = { ok: false, code: 'no-previous-authorization' };
        if (previousLive) {
          try {
            const previousAuthorize = {
              sessionId: previousLive.sessionId, intervalMinutes: previousLive.intervalMinutes, nowUtcMs: now(),
              ...(previousLive.mode === 'dynamic' ? { mode: 'dynamic', policy: previousLive.policy } : {}),
              ...(previousLive.owner ? { owner: previousLive.owner } : {}),
            };
            const restored = await harness.authorize(previousAuthorize);
            if (restored.ok) {
              const rearmed = await armNextUnlocked();
              if (rearmed.ok) rollback = { ok: true };
              else {
                try { await harness.pause({ nowUtcMs: now() }); } catch { /* record the failed rollback below */ }
                rollback = { ok: false, code: 'rollback-timer-failed', detail: rearmed.code };
              }
            } else rollback = { ok: false, code: restored.code ?? 'rollback-failed' };
          } catch (error) { rollback = { ok: false, code: safeCode(error, 'rollback-failed') }; }
          if (!rollback.ok) {
            try {
              const current = await harness.status();
              if (current.activation?.status === 'active') await harness.pause({ nowUtcMs: now() });
            } catch { /* at worst view exposes the handoff failure as needs-attention */ }
          }
        }
        return { ok: false, code: 'dynamic-authorization-failed', detail: issued.code, rollback };
      }
      clearDynamicOneShot('superseded-on-authorization');
      try {
        const barrier = await harness.setCompatibilityVersion(owner ? 3 : 2);
        if (!barrier.ok) throw new Error(barrier.code ?? 'downgrade-barrier-failed');
      } catch (error) {
        try { await harness.pause({ nowUtcMs: now() }); } catch { /* record the barrier failure below */ }
        return {
          ok: false, code: 'downgrade-barrier-failed', detail: safeCode(error, 'downgrade-barrier-failed'),
          activation: (await harness.status()).activation,
        };
      }
      const armed = await armNextUnlocked();
      if (!armed.ok) {
        try { await harness.pause({ nowUtcMs: now() }); } catch { /* record the arm failure below */ }
        runtime.timerError = `timer-arm-failed:${armed.code}`;
        return { ok: false, code: 'timer-arm-failed', detail: armed.code, activation: (await harness.status()).activation };
      }
      return {
        ok: true, activation: issued.activation, nextDueAtUtcMs: armed.dueAtUtcMs,
        authorizationVersion: issued.activation.authorizationVersion, configRevision: issued.activation.configRevision,
        dynamic: { planRevision: policy.planRevision, strategyVersion: policy.strategyVersion },
        switchedFrom: previousLive ? previousLive.mode ?? 'fixed' : null,
      };
    });
  }

  function authorize({ sessionId, intervalMinutes, confirmation } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      if (typeof sessionId !== 'string' || !sessionId.trim()) return { ok: false, code: 'session-id-required' };
      if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1440) return { ok: false, code: 'invalid-interval-minutes' };
      const read = await readConfig();
      if (read.status !== 'valid') return { ok: false, code: 'routine-config-required', status: read.status };
      const session = await checkSession(sessionId.trim());
      if (!session.valid) return { ok: false, code: session.code };
      const eligibility = await sessionEligibilityProblem(sessionId.trim());
      if (eligibility) return { ok: false, code: eligibility };
      const ownerResult = await ownerForSession(sessionId.trim());
      if (!ownerResult.ok) return { ok: false, code: ownerResult.code };
      const owner = ownerResult.owner;
      const inspected = await inspect();
      if (!inspected.status) return { ok: false, code: inspected.health.code ?? 'ledger-invalid' };
      let status = inspected.status;
      let activation = status.activation;
      if (!activation) {
        const orphanCheck = hostLiveWithoutLedger();
        if (!orphanCheck.ok) return { ok: false, code: orphanCheck.code };
        if (orphanCheck.items.length > 0) return { ok: false, code: 'host-authorization-without-ledger' };
      }
      const hostRecord = hostRecordFor(activation);
      const liveExisting = Boolean(activation) && ['active', 'paused'].includes(activation.status)
        && Boolean(hostRecord) && ['active', 'paused'].includes(hostRecord.status);
      if (liveExisting) {
        const conflict = liveOwnerConflict(activation, owner);
        if (conflict) return { ok: false, code: 'heartbeat-owner-policy-conflict', occupiedBy: conflict };
      }
      if (activation && activation.status === 'active' && liveExisting
        && activation.sessionId === sessionId.trim() && activation.intervalMinutes === intervalMinutes
        && activation.configRevision === read.revision && inspected.health.ok
        && ownerMatchesActivation(activation, owner)) {
        const armed = await armNextUnlocked();
        return armed.ok
          ? { ok: true, alreadyActive: true, activation, nextDueAtUtcMs: armed.dueAtUtcMs }
          : { ok: false, code: 'timer-arm-failed', detail: armed.code, activation };
      }
      if (activation && ['active', 'paused'].includes(activation.status) && liveExisting) {
        if (activation.status === 'active' && ownerMatchesActivation(activation, owner)) {
          return { ok: false, code: 'activation-already-exists', activation };
        }
        const revoked = await harness.revoke({ nowUtcMs: now() });
        if (!revoked.ok) return { ok: false, code: revoked.code ?? 'authorization-revoke-failed' };
        clearTimer();
      }
      const issued = await harness.authorize({
        sessionId: sessionId.trim(), intervalMinutes, nowUtcMs: now(),
        ...(owner ? { owner } : {}),
      });
      if (!issued.ok) return { ok: false, code: issued.code ?? 'authorization-failed', activation: issued.activation ?? null };
      clearDynamicOneShot('superseded-by-fixed');
      try {
        const barrier = await harness.setCompatibilityVersion(owner ? 3 : 1);
        if (!barrier.ok) throw new Error(barrier.code ?? 'downgrade-barrier-failed');
      } catch (error) {
        if (owner) {
          try { await harness.pause({ nowUtcMs: now() }); } catch { /* pause is best effort after barrier failure */ }
          return {
            ok: false, code: 'downgrade-barrier-failed', detail: safeCode(error, 'downgrade-barrier-failed'),
            activation: (await harness.status()).activation,
          };
        }
      }
      const armed = await armNextUnlocked();
      if (!armed.ok) {
        try { await harness.pause({ nowUtcMs: now() }); } catch { /* record the arm failure below */ }
        runtime.timerError = `timer-arm-failed:${armed.code}`;
        return {
          ok: false, code: 'timer-arm-failed', detail: armed.code,
          activation: (await harness.status()).activation,
        };
      }
      return {
        ok: true, activation: issued.activation, nextDueAtUtcMs: armed.dueAtUtcMs,
        authorizationVersion: issued.activation.authorizationVersion, configRevision: issued.activation.configRevision,
      };
    });
  }

  function pause({ confirmation, scope } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      let scopedOwner = null;
      if (scope !== undefined && scope !== null) {
        const resolved = await scopeOwner(scope);
        if (!resolved.ok) return { ok: false, code: resolved.code };
        scopedOwner = resolved.owner;
      }
      const status = await harness.status();
      const activation = status.activation;
      if (scopedOwner && activation) {
        const conflict = liveOwnerConflict(activation, scopedOwner);
        if (conflict) return { ok: false, code: 'heartbeat-owner-policy-conflict', occupiedBy: conflict };
      }
      if (!activation) return { ok: false, code: 'no-activation' };
      if (activation.status === 'paused') { clearTimer(); return { ok: true, alreadyPaused: true, status: 'paused' }; }
      if (activation.status === 'revoked') return { ok: false, code: 'authorization-revoked' };
      const result = await harness.pause({ nowUtcMs: now() });
      if (!result.ok) return { ok: false, code: result.code ?? 'pause-failed' };
      const cleared = clearTimer();
      return cleared.ok
        ? { ok: true, status: 'paused', activation: result.activation }
        : { ok: false, code: cleared.code, authorizationPaused: true, detail: cleared.detail ?? null };
    });
  }

  function resume({ confirmation, scope } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      let scopedOwner = null;
      if (scope !== undefined && scope !== null) {
        const resolved = await scopeOwner(scope);
        if (!resolved.ok) return { ok: false, code: resolved.code };
        scopedOwner = resolved.owner;
      }
      let status = await harness.status();
      const activation = status.activation;
      if (scopedOwner && activation) {
        const conflict = liveOwnerConflict(activation, scopedOwner);
        if (conflict) return { ok: false, code: 'heartbeat-owner-policy-conflict', occupiedBy: conflict };
      }
      if (!activation) return { ok: false, code: 'no-activation' };
      if (activation.status === 'active') return { ok: true, alreadyActive: true, activation };
      if (activation.status === 'revoked') return { ok: false, code: 'authorization-revoked' };
      if (activation.status !== 'paused') return { ok: false, code: 'not-paused', status: activation.status };
      const read = await readConfig();
      const health = await healthOf(status, read);
      if (!health.ok) return { ok: false, code: health.code };
      const result = await harness.resume({ nowUtcMs: now() });
      if (!result.ok) return { ok: false, code: result.code ?? 'resume-failed' };
      status = await harness.status();
      const armed = await armNextUnlocked();
      if (!armed.ok) {
        try { await harness.pause({ nowUtcMs: now() }); } catch { /* record the arm failure below */ }
        runtime.timerError = `timer-arm-failed:${armed.code}`;
        return { ok: false, code: 'timer-arm-failed', detail: armed.code, activation: (await harness.status()).activation };
      }
      return {
        ok: true, activation: status.activation, nextDueAtUtcMs: armed.dueAtUtcMs,
        authorizationVersion: status.activation.authorizationVersion,
      };
    });
  }

  function cancel({ confirmation, scope } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      let scopedOwner = null;
      if (scope !== undefined && scope !== null) {
        const resolved = await scopeOwner(scope);
        if (!resolved.ok) return { ok: false, code: resolved.code };
        scopedOwner = resolved.owner;
      }
      const status = await harness.status();
      const activation = status.activation;
      if (scopedOwner && activation) {
        const conflict = liveOwnerConflict(activation, scopedOwner);
        if (conflict) return { ok: false, code: 'heartbeat-owner-policy-conflict', occupiedBy: conflict };
      }
      if (!activation) {
        // A fish-side scoped cancel never sweeps Host authorizations that
        // cannot be attributed to the caller; management (no scope) keeps the
        // existing orphan-recovery path below.
        if (scopedOwner) {
          const cleared = clearTimer();
          return cleared.ok ? { ok: true, alreadyOff: true } : { ok: false, code: cleared.code };
        }
        const orphanCheck = hostLiveWithoutLedger();
        if (!orphanCheck.ok) {
          runtime.timerError = orphanCheck.code;
          return { ok: false, code: orphanCheck.code, detail: orphanCheck.detail ?? null };
        }
        if (orphanCheck.items.length > 0) {
          let revoked;
          try { revoked = hostContext.revokeLiveActivations({ ...orphanCheck.binding, atUtcMs: now() }); } catch (error) {
            runtime.timerError = 'host-authorization-revoke-failed';
            return { ok: false, code: 'host-authorization-revoke-failed', detail: safeCode(error, 'UNKNOWN') };
          }
          const cleared = clearTimer();
          const answer = {
            ok: true, status: 'revoked', recoveredHostAuthorizationWithoutLedger: true,
            revokedHostAuthorizations: revoked.map((record) => record.activationId),
          };
          return cleared.ok ? answer
            : { ok: false, code: cleared.code, authorizationRevoked: true, detail: cleared.detail ?? null, ...answer };
        }
        const cleared = clearTimer();
        return cleared.ok ? { ok: true, alreadyOff: true } : { ok: false, code: cleared.code };
      }
      if (activation.status === 'revoked' || hostContext.isRevoked(activation.activationId)) {
        const cleared = clearTimer();
        return cleared.ok ? { ok: true, alreadyCancelled: true, status: 'revoked' }
          : { ok: false, code: cleared.code, authorizationRevoked: true, detail: cleared.detail ?? null };
      }
      const revoked = await harness.revoke({ nowUtcMs: now() });
      if (!revoked.ok) return { ok: false, code: revoked.code ?? 'cancel-failed' };
      const cleared = clearTimer();
      clearDynamicOneShot('cancelled');
      let compatibilityBarrierCleared = null;
      if (revoked.activation?.mode === 'dynamic') {
        compatibilityBarrierCleared = false;
        try {
          const lowered = await harness.setCompatibilityVersion(1);
          compatibilityBarrierCleared = lowered.ok === true;
        } catch { /* keep false: old plugin remains fail-closed on the v2 ledger */ }
      }
      return cleared.ok
        ? { ok: true, status: 'revoked', activation: revoked.activation, ...(compatibilityBarrierCleared === null ? {} : { compatibilityBarrierCleared }) }
        : { ok: false, code: cleared.code, authorizationRevoked: true, detail: cleared.detail ?? null };
    });
  }

  function dispose() {
    // Mark disposed synchronously (callbacks/arm stop), but hand back the
    // current serialized tail so a Host unloading during async startup can
    // await the in-flight reconciliation before it removes its data directory.
    if (runtime.disposed) return tail;
    runtime.disposed = true;
    runtime.timerGeneration += 1;
    clearTimer();
    return tail;
  }

  return {
    start, viewState, authorize, pause, resume, cancel, dispose,
    previewDynamic, saveDynamicPlan, authorizeDynamic, undoDynamicPlan,
    previewDynamicOneShot, acceptDynamicOneShot, rejectDynamicOneShot, closeDynamicOneShot,
  };
}
