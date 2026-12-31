/**
 * Isolation stand-in for the host-owned identity/revocation context.
 *
 * This file is intentionally NOT the routine config and NOT the A3 ledger.
 * The host creates it outside any config/ledger backup, keeps it across
 * restarts, and it is the only source for:
 *   - a stable host identity (hostId),
 *   - the config-instance identity assigned to a canonical config path
 *     (a copied config at another path gets a different identity),
 *   - a monotonic revocation tombstone set (an old ledger backup cannot
 *     revive a revoked activation in this host).
 *
 * It is a synthetic isolation boundary, not a replacement for a real host
 * capability audit. A real adapter must supply the equivalent from the
 * current host runtime; copying a token out of a ledger is never proof.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const STATE_VERSION = 1;

function canonicalPath(filePath) {
  const absolute = path.resolve(filePath);
  // Do NOT use realpathSync here: on Windows a missing file falls back to a
  // short/raw path, while the same path after creation can resolve to a long
  // casing/8.3 form. That made ledgerIdentity change between authorize and
  // the first processDue (seen on a Windows CI runner). The normalized
  // absolute path is stable before and after file creation.
  return process.platform === 'win32' ? absolute.toLowerCase() : absolute;
}

function hash(...parts) {
  return crypto.createHash('sha256').update(parts.join('\0')).digest('hex');
}

function emptyState() {
  return { version: STATE_VERSION, hostId: null, configs: {}, activations: {}, revoked: {} };
}

export function createA3HostContext({ statePath } = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('A3 host context requires statePath');
  const absoluteStatePath = path.resolve(statePath);

  function load() {
    let text;
    try { text = fs.readFileSync(absoluteStatePath, 'utf8'); } catch (error) {
      if (error?.code === 'ENOENT') return emptyState();
      throw error;
    }
    const parsed = JSON.parse(text);
    if (parsed?.version !== STATE_VERSION || typeof parsed.hostId !== 'string' || !parsed.hostId) {
      throw new Error('A3 host context is invalid');
    }
    if (!parsed.configs || typeof parsed.configs !== 'object' || !parsed.revoked || typeof parsed.revoked !== 'object') {
      throw new Error('A3 host context is incomplete');
    }
    if (!parsed.activations || typeof parsed.activations !== 'object') parsed.activations = {};
    return parsed;
  }

  function save(state) {
    fs.mkdirSync(path.dirname(absoluteStatePath), { recursive: true });
    const temp = `${absoluteStatePath}.tmp-${process.pid}`;
    fs.writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    fs.renameSync(temp, absoluteStatePath);
  }

  let state = load();
  if (!state.hostId) {
    state.hostId = crypto.randomUUID();
    save(state);
  }

  function reload() { state = load(); }
  function clone(record) { return record ? JSON.parse(JSON.stringify(record)) : null; }

  /** Stable host identity. It lives outside config/ledger copies. */
  function hostIdentity() {
    reload();
    return state.hostId;
  }

  /**
   * The host assigns an identity to the config instance registered at this
   * canonical path. Moving/copying the bytes to another path never inherits
   * it, while a normal restart at the same path does.
   */
  function configIdentity(configPath) {
    if (typeof configPath !== 'string' || !configPath) throw new Error('configIdentity requires configPath');
    reload();
    const key = canonicalPath(configPath);
    if (!state.configs[key]) {
      state.configs[key] = { id: `a3-config-${crypto.randomUUID()}`, createdAt: new Date().toISOString() };
      save(state);
    }
    return state.configs[key].id;
  }

  /** Read-only variant for status(): never registers a new config mapping. */
  function peekConfigIdentity(configPath) {
    if (typeof configPath !== 'string' || !configPath) return null;
    reload();
    return state.configs[canonicalPath(configPath)]?.id ?? null;
  }

  /** Ledger path is also host-scoped: copying only the ledger to another path does not inherit it. */
  function ledgerIdentity(ledgerPath) {
    if (typeof ledgerPath !== 'string' || !ledgerPath) throw new Error('ledgerIdentity requires ledgerPath');
    return hash('ledger', state.hostId, canonicalPath(ledgerPath));
  }

  /**
   * Issue and persistently register an activation in the host context. The
   * activation id and initial authorizationVersion are host-issued; a ledger
   * rewrite cannot invent a registered activation, change its bound fields,
   * or roll its host-recorded authorizationVersion backwards.
   */
  function issueActivation({
    configIdentity, ledgerIdentity: boundLedgerIdentity, sessionId, taskId, configRevision,
    anchorUtcMs, intervalMinutes, createdAt, mode, policy, owner,
  }) {
    reload();
    const activationId = `a3-activation-${crypto.randomUUID()}`;
    const record = {
      activationId, hostIdentity: state.hostId, configIdentity, ledgerIdentity: boundLedgerIdentity,
      sessionId, taskId, configRevision, anchorUtcMs, intervalMinutes,
      authorizationVersion: 1, status: 'active', createdAt, updatedAt: createdAt,
      ...(mode === 'dynamic' ? { mode, policy: policy === undefined ? null : JSON.parse(JSON.stringify(policy)) } : {}),
      ...(owner && typeof owner.ownerId === 'string' && owner.ownerId
        ? { owner: { ownerId: owner.ownerId, channelRevision: Number.isInteger(owner.channelRevision) ? owner.channelRevision : null } }
        : {}),
    };
    state.activations[activationId] = record;
    save(state);
    return clone(record);
  }

  function getActivation(activationId) {
    reload();
    return Object.hasOwn(state.activations, activationId) ? clone(state.activations[activationId]) : null;
  }

  /**
   * Read-only lookup used when the ledger cannot name its current activation.
   * Only records bound to this exact Host/config/ledger tuple qualify, so a
   * missing-ledger cancellation can never select an unrelated authorization.
   */
  function liveActivations({ configIdentity: boundConfigIdentity, ledgerIdentity: boundLedgerIdentity } = {}) {
    reload();
    if (typeof boundConfigIdentity !== 'string' || !boundConfigIdentity
      || typeof boundLedgerIdentity !== 'string' || !boundLedgerIdentity) return [];
    return Object.values(state.activations).filter((record) => record
      && record.configIdentity === boundConfigIdentity
      && record.ledgerIdentity === boundLedgerIdentity
      && (record.status === 'active' || record.status === 'paused')
      && !Object.hasOwn(state.revoked, record.activationId)).map(clone);
  }

  /** Persist revocation for every live record on exactly one binding. */
  function revokeLiveActivations({ configIdentity: boundConfigIdentity, ledgerIdentity: boundLedgerIdentity, atUtcMs }) {
    reload();
    if (typeof boundConfigIdentity !== 'string' || !boundConfigIdentity
      || typeof boundLedgerIdentity !== 'string' || !boundLedgerIdentity) {
      throw new Error('revokeLiveActivations requires exact config and ledger identities');
    }
    const live = Object.values(state.activations).filter((record) => record
      && record.configIdentity === boundConfigIdentity
      && record.ledgerIdentity === boundLedgerIdentity
      && (record.status === 'active' || record.status === 'paused')
      && !Object.hasOwn(state.revoked, record.activationId));
    if (live.length === 0) return [];
    for (const record of live) {
      record.status = 'revoked';
      record.revokedAt = atUtcMs;
      record.updatedAt = atUtcMs;
      state.revoked[record.activationId] = { atUtcMs };
    }
    save(state);
    return live.map(clone);
  }

  function pauseActivation(activationId, atUtcMs) {
    reload();
    const record = Object.hasOwn(state.activations, activationId) ? state.activations[activationId] : null;
    if (!record) return null;
    if (record.status === 'active') {
      record.status = 'paused';
      record.pausedAt = atUtcMs;
      record.updatedAt = atUtcMs;
      save(state);
    }
    return clone(record);
  }

  function resumeActivation(activationId, atUtcMs) {
    reload();
    const record = Object.hasOwn(state.activations, activationId) ? state.activations[activationId] : null;
    if (!record || record.status !== 'paused') return null;
    record.status = 'active';
    record.authorizationVersion += 1;
    record.resumedAt = atUtcMs;
    record.updatedAt = atUtcMs;
    save(state);
    return clone(record);
  }

  /** True after revoke even if an old active ledger snapshot is restored. */
  function isRevoked(activationId) {
    reload();
    return Object.hasOwn(state.revoked, activationId)
      || (Object.hasOwn(state.activations, activationId) && state.activations[activationId]?.status === 'revoked');
  }

  function revokeActivation(activationId, atUtcMs) {
    if (typeof activationId !== 'string' || !activationId) throw new Error('revokeActivation requires activationId');
    reload();
    const record = Object.hasOwn(state.activations, activationId) ? state.activations[activationId] : null;
    if (!record) return false;
    record.status = 'revoked';
    record.revokedAt = atUtcMs;
    record.updatedAt = atUtcMs;
    state.revoked[activationId] = { atUtcMs };
    save(state);
    return clone(record);
  }

  function snapshot() {
    reload();
    return {
      hostIdentity: state.hostId,
      configCount: Object.keys(state.configs).length,
      activationCount: Object.keys(state.activations).length,
      revokedCount: Object.keys(state.revoked).length,
      statePath: absoluteStatePath,
    };
  }

  return {
    hostIdentity, configIdentity, peekConfigIdentity, ledgerIdentity,
    issueActivation, getActivation, liveActivations, revokeLiveActivations, pauseActivation, resumeActivation,
    isRevoked, revokeActivation, snapshot,
  };
}
