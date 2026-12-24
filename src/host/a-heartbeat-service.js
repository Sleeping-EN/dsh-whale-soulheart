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
import { createA3HostContext } from './a3-host-context.js';
import { createA3Isolation } from './a3-isolation.js';
import { readRoutineConfig } from './routine-service.js';
import { APPROVAL_GRANT } from './setup-plan-service.js';

const RESULT_AUDIT = new Set(['simulated-sink-called', 'delivery-blocked']);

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
  isSessionValid = null, listSessions = async () => [],
} = {}) {
  if (typeof configPath !== 'string' || !configPath) throw new Error('createAHeartbeatService requires configPath');
  if (typeof ledgerPath !== 'string' || !ledgerPath) throw new Error('createAHeartbeatService requires ledgerPath');
  if (typeof hostContextPath !== 'string' || !hostContextPath) throw new Error('createAHeartbeatService requires hostContextPath');
  const absoluteConfig = path.resolve(configPath);
  const absoluteLedger = path.resolve(ledgerPath);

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

  async function deliverySessionCheck(activation) {
    if (!activation || activation.status !== 'active') return undefined;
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
    try { scheduled = await harness.scheduleNextPeriod({ afterUtcMs: now() }); } catch (error) {
      runtime.timerError = safeCode(error, 'timer-schedule-failed');
      return { ok: false, code: runtime.timerError };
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
      try {
        const before = await harness.status();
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

  async function viewUnlocked() {
    const inspected = await inspect();
    const { status, read, health } = inspected;
    let phase = 'off';
    let reason = null;
    let orphanCheck = null;
    const activation = status?.activation ?? null;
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

    const raw = readRawLedger();
    const recentResults = resultAuditFromLedger(raw, activation?.activationId ?? null).slice(0, 5);
    const acceptedTotal = Number.isInteger(raw?.counters?.simulatedSinkCalls)
      ? raw.counters.simulatedSinkCalls : 0;
    const canResume = phase === 'paused' && health.ok && activation?.status === 'paused' && !hostMismatch;
    return {
      phase, reason, observedAtUtcMs: now(),
      config: {
        status: read.status, revision: read.revision ?? null, code: read.code ?? null,
        ...(read.status === 'valid' ? {
          timeZone: read.config.timeZone, sleepAt: read.config.sleepAt, wakeAt: read.config.wakeAt,
          previewIntervalMinutes: read.config.preview?.intervalMinutes ?? null,
          previewAnchorLocalTime: read.config.preview?.anchorLocalTime ?? null,
        } : {}),
      },
      authorization: activation ? {
        activationId: activation.activationId, sessionId: activation.sessionId,
        intervalMinutes: activation.intervalMinutes, anchorUtcMs: activation.anchorUtcMs,
        authorizationVersion: activation.authorizationVersion, configRevision: activation.configRevision,
        status: activation.status, createdAt: activation.createdAt ?? null,
        pausedAt: activation.pausedAt ?? null, resumedAt: activation.resumedAt ?? null,
        revokedAt: activation.revokedAt ?? null,
      } : null,
      health: { ok: health.ok, code: health.code ?? null },
      timer: {
        armed: runtime.timerDispose !== null && runtime.timerDueAtMs !== null,
        dueAtUtcMs: runtime.timerDueAtMs, error: runtime.timerError, cleanupError: runtime.cleanupError,
      },
      nextDueAtUtcMs: phase === 'active' ? runtime.timerDueAtMs : null,
      nextCandidateDueAtUtcMs: activation ? nextDueFromActivation(
        activation.status === 'paused' && canResume ? { ...activation, status: 'active' } : activation, now(),
      ) : null,
      recentResults, lastResult: recentResults[0] ?? null,
      sessions, sessionsError, sessionId: activation?.sessionId ?? null,
      hostAuthorizationsWithoutLedger: orphanCheck?.ok ? orphanCheck.items.length : null,
      capabilities: {
        canAuthorize: Boolean(harness) && !initFailure && read.status === 'valid' && (phase === 'off' || phase === 'paused'),
        canPause: phase === 'active' || (phase === 'needs-attention' && activation?.status === 'active'),
        canResume, canCancel: activation ? phase !== 'off' : Boolean(orphanCheck?.ok && orphanCheck.items.length > 0),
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

  function viewState() {
    return exclusive(viewUnlocked);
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
      if (activation && activation.status === 'active' && liveExisting
        && activation.sessionId === sessionId.trim() && activation.intervalMinutes === intervalMinutes
        && activation.configRevision === read.revision && inspected.health.ok) {
        const armed = await armNextUnlocked();
        return armed.ok
          ? { ok: true, alreadyActive: true, activation, nextDueAtUtcMs: armed.dueAtUtcMs }
          : { ok: false, code: 'timer-arm-failed', detail: armed.code, activation };
      }
      if (activation && ['active', 'paused'].includes(activation.status) && liveExisting) {
        if (activation.status === 'active') return { ok: false, code: 'activation-already-exists', activation };
        const revoked = await harness.revoke({ nowUtcMs: now() });
        if (!revoked.ok) return { ok: false, code: revoked.code ?? 'authorization-revoke-failed' };
        clearTimer();
      }
      const issued = await harness.authorize({ sessionId: sessionId.trim(), intervalMinutes, nowUtcMs: now() });
      if (!issued.ok) return { ok: false, code: issued.code ?? 'authorization-failed', activation: issued.activation ?? null };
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

  function pause({ confirmation } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      const status = await harness.status();
      const activation = status.activation;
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

  function resume({ confirmation } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      let status = await harness.status();
      const activation = status.activation;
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

  function cancel({ confirmation } = {}) {
    return exclusive(async () => {
      if (!confirmed(confirmation)) return { ok: false, code: 'confirmation-required' };
      if (initFailure) return { ok: false, code: initFailure };
      const status = await harness.status();
      const activation = status.activation;
      if (!activation) {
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
      return cleared.ok
        ? { ok: true, status: 'revoked', activation: revoked.activation }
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

  return { start, viewState, authorize, pause, resume, cancel, dispose };
}
