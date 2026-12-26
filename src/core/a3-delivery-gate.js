/**
 * A3 isolation-only gate. This is a pure pre-delivery decision function; it
 * never sends, schedules or authorizes anything. The harness must call it
 * immediately before its simulated sink, not merely when enqueuing work.
 *
 * `allow:true` means the synthetic delivery step may be invoked. It does not
 * prove that any real user saw a message.
 */
/** Owner-approved (2026-12-24) fixed short-latency tolerance. It is a constant,
 * never config/ledger/callback supplied, and is twelve times smaller than the
 * minimum 60s cadence. A callback outside it stays overdue and is not replayed. */
export const A3_LATE_DELIVERY_GRACE_MS = 5000;

export function evaluateA3DeliveryGate({
  callback, activation, task, currentConfigRevision, quiet, nowUtcMs,
  currentHostIdentity, currentConfigIdentity, currentLedgerIdentity, hostRevoked,
  hostActivation, restartReconciliation = false,
  // Optional formal-adapter check, taken for the bound activation immediately
  // before this delivery pass. A3 isolation tests omit it and keep their
  // synthetic-only gate semantics. A malformed or mismatched check fails closed.
  sessionCheck,
} = {}) {
  const deny = (reason, extra = {}) => ({ allow: false, reason, ...extra });
  if (!callback || typeof callback !== 'object'
    || typeof callback.callbackId !== 'string' || typeof callback.taskId !== 'string'
    || typeof callback.activationId !== 'string'
    || typeof callback.dueAtUtcMs !== 'number' || !Number.isFinite(callback.dueAtUtcMs)
    || typeof callback.authorizationVersion !== 'number'
    || typeof callback.sessionId !== 'string' || typeof callback.configRevision !== 'string'
    || typeof callback.hostIdentity !== 'string' || typeof callback.configIdentity !== 'string'
    || typeof callback.ledgerIdentity !== 'string') {
    return deny('invalid-callback');
  }
  if (typeof nowUtcMs !== 'number' || !Number.isFinite(nowUtcMs)) return deny('invalid-now');
  if (hostRevoked !== true && hostRevoked !== false) return deny('invalid-host-context');
  if (nowUtcMs < callback.dueAtUtcMs) return deny('not-due');
  // Normal callbacks may use the owner-approved short grace. Restart
  // reconciliation must never replay an already-late callback from the old
  // instance (even if it is only 1ms late); keep exact due eligible so this
  // remains a lateness rule, not a blanket drop of current-tick work.
  const lateByMs = nowUtcMs - callback.dueAtUtcMs;
  if (restartReconciliation ? lateByMs > 0 : lateByMs > A3_LATE_DELIVERY_GRACE_MS) return deny('overdue');
  if (!task || typeof task !== 'object' || task.exists !== true) return deny('task-missing');
  if (typeof task.taskId !== 'string' || task.taskId !== callback.taskId) return deny('task-id-mismatch');
  if (task.activationId !== callback.activationId) return deny('task-owner-mismatch');
  if (!activation || typeof activation !== 'object') return deny('activation-missing');
  if (typeof activation.hostIdentity !== 'string' || typeof activation.configIdentity !== 'string'
    || typeof activation.ledgerIdentity !== 'string') return deny('invalid-host-context');
  if (task.hostIdentity !== activation.hostIdentity || task.configIdentity !== activation.configIdentity
    || task.ledgerIdentity !== activation.ledgerIdentity) return deny('task-identity-mismatch');
  if (currentHostIdentity !== activation.hostIdentity) return deny('host-identity-mismatch');
  if (currentConfigIdentity !== activation.configIdentity) return deny('config-identity-changed');
  if (currentLedgerIdentity !== activation.ledgerIdentity) return deny('ledger-identity-changed');
  if (callback.hostIdentity !== activation.hostIdentity || callback.configIdentity !== activation.configIdentity
    || callback.ledgerIdentity !== activation.ledgerIdentity) return deny('old-identity-callback');
  if (hostRevoked === true) return deny('authorization-revoked');
  if (!hostActivation || hostActivation.activationId !== activation.activationId) return deny('activation-not-registered');
  if (hostActivation.hostIdentity !== activation.hostIdentity
    || hostActivation.configIdentity !== activation.configIdentity
    || hostActivation.ledgerIdentity !== activation.ledgerIdentity
    || hostActivation.sessionId !== activation.sessionId
    || hostActivation.taskId !== activation.taskId
    || hostActivation.configRevision !== activation.configRevision
    || hostActivation.anchorUtcMs !== activation.anchorUtcMs
    || hostActivation.intervalMinutes !== activation.intervalMinutes
    || (hostActivation.mode ?? 'fixed') !== (activation.mode ?? 'fixed')
    || JSON.stringify(hostActivation.policy ?? null) !== JSON.stringify(activation.policy ?? null)) return deny('activation-registration-mismatch');
  if (hostActivation.authorizationVersion !== activation.authorizationVersion) return deny('authorization-version-mismatch');
  if (hostActivation.status === 'revoked') return deny('authorization-revoked');
  if (hostActivation.status === 'paused') return deny('authorization-paused');
  if (hostActivation.status !== 'active') return deny('authorization-inactive');
  if (typeof activation.taskId !== 'string' || activation.taskId !== callback.taskId) return deny('task-id-mismatch');
  if (activation.activationId !== callback.activationId) return deny('stale-callback');
  if (task.enabled !== true || task.paused === true || task.stopped === true
    || (typeof task.status === 'string' && task.status !== 'active' && task.status !== 'enabled')) {
    return deny('task-disabled');
  }
  if (typeof task.sessionId !== 'string' || task.sessionId !== activation.sessionId) return deny('task-session-mismatch');
  if (currentConfigRevision !== activation.configRevision) return deny('config-changed');
  if (callback.configRevision !== activation.configRevision) return deny('old-config-callback');
  if (callback.sessionId !== activation.sessionId) return deny('session-mismatch');
  if (activation.status === 'revoked') return deny('authorization-revoked');
  if (activation.status === 'paused') return deny('authorization-paused');
  if (activation.status !== 'active') return deny('authorization-inactive');
  if (callback.activationId !== activation.activationId) return deny('stale-callback');
  if (callback.authorizationVersion !== activation.authorizationVersion) return deny('stale-callback');
  if (sessionCheck !== undefined) {
    if (!sessionCheck || typeof sessionCheck.valid !== 'boolean'
      || sessionCheck.activationId !== activation.activationId
      || sessionCheck.sessionId !== activation.sessionId) return deny('session-check-mismatch');
    if (sessionCheck.valid !== true) {
      return deny(typeof sessionCheck.code === 'string' && sessionCheck.code
        ? sessionCheck.code : 'session-check-failed');
    }
  }
  if (quiet === true) return deny('quiet-window');
  if (quiet !== false) return deny('quiet-check-failed');
  return { allow: true, reason: 'allowed' };
}
