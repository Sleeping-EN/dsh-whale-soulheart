/**
 * A3 isolation-only gate. This is a pure pre-delivery decision function; it
 * never sends, schedules or authorizes anything. The harness must call it
 * immediately before its simulated sink, not merely when enqueuing work.
 *
 * `allow:true` means the synthetic delivery step may be invoked. It does not
 * prove that any real user saw a message.
 */
export function evaluateA3DeliveryGate({
  callback, activation, task, currentConfigRevision, quiet, nowUtcMs,
} = {}) {
  const deny = (reason, extra = {}) => ({ allow: false, reason, ...extra });
  if (!callback || typeof callback !== 'object'
    || typeof callback.callbackId !== 'string' || typeof callback.taskId !== 'string'
    || typeof callback.activationId !== 'string'
    || typeof callback.dueAtUtcMs !== 'number' || !Number.isFinite(callback.dueAtUtcMs)
    || typeof callback.authorizationVersion !== 'number'
    || typeof callback.sessionId !== 'string' || typeof callback.configRevision !== 'string') {
    return deny('invalid-callback');
  }
  if (typeof nowUtcMs !== 'number' || !Number.isFinite(nowUtcMs)) return deny('invalid-now');
  if (nowUtcMs < callback.dueAtUtcMs) return deny('not-due');
  if (nowUtcMs > callback.dueAtUtcMs) return deny('overdue');
  if (!task || typeof task !== 'object' || task.exists !== true) return deny('task-missing');
  if (typeof task.taskId !== 'string' || task.taskId !== callback.taskId) return deny('task-id-mismatch');
  if (task.activationId !== callback.activationId) return deny('task-owner-mismatch');
  if (!activation || typeof activation !== 'object') return deny('activation-missing');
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
  if (quiet === true) return deny('quiet-window');
  if (quiet !== false) return deny('quiet-check-failed');
  return { allow: true, reason: 'allowed' };
}
