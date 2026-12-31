/**
 * F diary — local-first minimal runtime (4.6.0).
 *
 * This service never calls a model and never opens a network socket. A write
 * is always previewed first and applied only after an explicit confirmation.
 * Every read/search/export path takes an explicit audience context; unknown
 * audiences and revoked sources stay invisible.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { normalizeAudience, intersectAudiences, audienceAllows } from '../core/audience.js';

// 4.19 R1: v2 is the owner-isolated state format. The state file is a single
// local JSON document, so a v2 marker is the hard downgrade barrier for
// older builds that would otherwise ignore ownerId and expose all rows as
// shared. v1 remains readable and is upgraded on the next save.
export const F_DIARY_SCHEMA_VERSION = 2;
export const F_DIARY_LEGACY_SCHEMA_VERSION = 1;
export const F_DIARY_PREVIEW_TTL_MS = 10 * 60 * 1000;
export const F_DIARY_PERSPECTIVES = Object.freeze(['fact', 'observation', 'inference', 'feeling']);
export const F_DIARY_SOURCE_KINDS = Object.freeze(['manual', 'timed', 'autonomous', 'review', 'import', 'migration']);
export const F_DIARY_SOURCE_STATUSES = Object.freeze(['fresh', 'corrected', 'deleted', 'unavailable', 'unknown']);
export const F_DIARY_OWNER_ID = /^fish_[a-f0-9]{16,32}$/;
export const F_DIARY_LIMITS = Object.freeze({
  bodyMax: 20000, workspaceMax: 200, sessionMax: 200,
  sourceRefsMax: 16, sourceRefIdMax: 200, sourceRefKindMax: 32, sourceRefTokenMax: 256, sourceRefHashMax: 128,
});

function nowMs(value) {
  return Number.isFinite(value) ? value : Date.now();
}
function emptyState() {
  return { schemaVersion: F_DIARY_SCHEMA_VERSION, revision: 0, entries: [], revokedAudiences: [], revocations: [], timedReviews: [], deletedIds: [] };
}
function fail(code, detail = null) { return { ok: false, code, ...(detail === null ? {} : { detail }) }; }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function id(prefix) { return `${prefix}_${crypto.randomBytes(9).toString('hex')}`; }
function token() { return crypto.randomBytes(24).toString('base64url'); }
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function checkedText(value, max, code) {
  if (typeof value !== 'string') return { ok: false, code };
  const text = value.trim();
  if (!text || text.length > max) return { ok: false, code };
  return { ok: true, text };
}
function validTime(value) { return typeof value === 'string' && Number.isFinite(Date.parse(value)); }
const SOURCE_REF_FIELDS = new Set(['kind', 'id', 'versionNo', 'revisionToken', 'contentHash']);
const SOURCE_REF_KIND = /^[a-z][a-z0-9._-]*$/;
const SOURCE_REF_VALUE = /^[^\s\u0000-\u001f\u007f]+$/u;
function invalidSourceRef(index, field) { return fail('invalid-source-ref', `sourceRefs[${index}].${field}`); }
function normalizeSourceRef(value, index) {
  if (!isRecord(value)) return fail('invalid-source-ref', `sourceRefs[${index}]`);
  for (const field of Object.keys(value)) {
    if (!SOURCE_REF_FIELDS.has(field)) return fail('invalid-source-ref', `sourceRefs[${index}].${field} is not allowed`);
  }
  const kind = value.kind;
  if (typeof kind !== 'string' || kind.length < 1 || kind.length > F_DIARY_LIMITS.sourceRefKindMax || !SOURCE_REF_KIND.test(kind)) {
    return invalidSourceRef(index, 'kind');
  }
  const sourceId = value.id;
  if (typeof sourceId !== 'string' || sourceId.length < 1 || sourceId.length > F_DIARY_LIMITS.sourceRefIdMax
    || !SOURCE_REF_VALUE.test(sourceId)) return invalidSourceRef(index, 'id');
  const ref = { kind, id: sourceId };
  if (value.versionNo !== undefined) {
    if (!Number.isSafeInteger(value.versionNo) || value.versionNo < 1) return invalidSourceRef(index, 'versionNo');
    ref.versionNo = value.versionNo;
  }
  if (value.revisionToken !== undefined) {
    if (typeof value.revisionToken !== 'string' || value.revisionToken.length < 1
      || value.revisionToken.length > F_DIARY_LIMITS.sourceRefTokenMax || !SOURCE_REF_VALUE.test(value.revisionToken)) {
      return invalidSourceRef(index, 'revisionToken');
    }
    ref.revisionToken = value.revisionToken;
  }
  if (value.contentHash !== undefined) {
    if (typeof value.contentHash !== 'string' || value.contentHash.length < 1
      || value.contentHash.length > F_DIARY_LIMITS.sourceRefHashMax || !SOURCE_REF_VALUE.test(value.contentHash)) {
      return invalidSourceRef(index, 'contentHash');
    }
    ref.contentHash = value.contentHash;
  }
  return { ok: true, ref };
}
function normalizeSourceRefs(value) {
  if (value === undefined) return { ok: true, refs: [], present: false };
  if (!Array.isArray(value)) return fail('invalid-source-refs', 'sourceRefs must be an array');
  if (value.length > F_DIARY_LIMITS.sourceRefsMax) return fail('invalid-source-refs', `sourceRefs must contain at most ${F_DIARY_LIMITS.sourceRefsMax} items`);
  const refs = [];
  for (let index = 0; index < value.length; index += 1) {
    if (!(index in value)) return fail('invalid-source-ref', `sourceRefs[${index}]`);
    const checked = normalizeSourceRef(value[index], index);
    if (!checked.ok) return checked;
    refs.push(checked.ref);
  }
  return { ok: true, refs, present: true };
}
function perRefStatusList(value, count) {
  if (!Array.isArray(value) || value.length !== count) return null;
  const statuses = [];
  for (let index = 0; index < count; index += 1) {
    if (!(index in value)) return null;
    const item = value[index];
    const status = typeof item === 'string' ? item : isRecord(item) ? item.status : null;
    if (typeof status !== 'string' || !F_DIARY_SOURCE_STATUSES.includes(status)) return null;
    statuses.push(status);
  }
  return statuses;
}
function aggregateSourceStatus(statuses) {
  for (const candidate of ['deleted', 'corrected', 'unavailable', 'unknown']) {
    if (statuses.includes(candidate)) return candidate;
  }
  return statuses.length > 0 ? 'fresh' : 'unknown';
}
function classifySourceFreshness(raw, count) {
  if (raw === undefined || raw === null) return 'unknown';
  if (typeof raw === 'string') return F_DIARY_SOURCE_STATUSES.includes(raw) ? raw : 'unavailable';
  if (typeof raw === 'object' && typeof raw.then === 'function') return 'unavailable';
  if (Array.isArray(raw)) {
    const statuses = perRefStatusList(raw, count);
    return statuses ? aggregateSourceStatus(statuses) : 'unavailable';
  }
  if (!isRecord(raw)) return 'unavailable';
  if (raw.ok === false) return 'unavailable';
  if (raw.statuses !== undefined || raw.refs !== undefined) {
    const statuses = perRefStatusList(raw.statuses !== undefined ? raw.statuses : raw.refs, count);
    return statuses ? aggregateSourceStatus(statuses) : 'unavailable';
  }
  if (typeof raw.status === 'string' && F_DIARY_SOURCE_STATUSES.includes(raw.status)) return raw.status;
  return 'unavailable';
}
function publicEntry(entry, statusFor = null) {
  const out = clone({
    id: entry.id, kind: entry.kind, author: entry.author,
    createdAt: entry.createdAt, updatedAt: entry.updatedAt, occurredAt: entry.occurredAt,
    workspaceId: entry.workspaceId, sessionId: entry.sessionId,
    ...(entry.ownerId !== undefined ? { ownerId: entry.ownerId } : {}),
    source: entry.source, perspective: entry.perspective, body: entry.body,
    audience: entry.audience, audienceState: entry.audienceState,
    parentId: entry.parentId ?? null, derivedFrom: entry.derivedFrom ?? [],
    revision: entry.revision,
  });
  if (Array.isArray(entry.sourceRefs) && entry.sourceRefs.length > 0) {
    out.sourceRefs = clone(entry.sourceRefs);
    out.sourceStatus = typeof statusFor === 'function' ? statusFor(entry) : 'unknown';
  }
  return out;
}
function isVisible(entry, scope, revoked = []) {
  return entry.audienceState === 'verified'
    && entry.workspaceId === scope.workspaceId
    && entry.sessionId === scope.sessionId
    && audienceAllows(entry.audience, scope.contextAudience)
    && !entry.audience.some((audience) => revoked.includes(audience));
}
function isQuarantined(entry) {
  return entry.audienceState !== 'verified'
    || typeof entry.workspaceId !== 'string' || !entry.workspaceId.trim()
    || typeof entry.sessionId !== 'string' || !entry.sessionId.trim()
    || !normalizeAudience(entry.audience).ok;
}
function expandRemoved(entries, rootId) {
  const removed = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of entries) {
      if (removed.has(entry.id)) continue;
      const referenced = [entry.parentId, ...(entry.derivedFrom ?? [])].filter(Boolean);
      if (referenced.some((ref) => removed.has(ref))) { removed.add(entry.id); changed = true; }
    }
  }
  return removed;
}
function descendantClosure(entries, seedIds) {
  const closed = new Set(seedIds);
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of entries) {
      if (closed.has(entry.id)) continue;
      const referenced = [entry.parentId, ...(entry.derivedFrom ?? [])].filter(Boolean);
      if (referenced.some((ref) => closed.has(ref))) { closed.add(entry.id); changed = true; }
    }
  }
  return closed;
}

/**
 * Optional source references (4.14.0, additive to schema version 1).
 *
 * add/revise/reflect accept `sourceRefs`: an array of at most
 * F_DIARY_LIMITS.sourceRefsMax refs shaped
 * `{ kind, id, versionNo?, revisionToken?, contentHash? }`. `kind` is a bounded
 * lowercase token (`h-memory` today); `id` and the optional strings are opaque,
 * non-empty values with length limits; `versionNo` is a positive safe integer.
 * References are provenance only: they are never written to `derivedFrom` and
 * never participate in diary delete/restore/revocation closure.
 *
 * `checkSourceFreshness(refs, context)` is optional and synchronous. It receives
 * a defensive copy of one entry's refs plus
 * `{ entryId, kind, revision, workspaceId, sessionId, contextAudience }` and may
 * return a status string (`fresh|corrected|deleted|unavailable|unknown`), a
 * per-ref array of status strings/`{ status }`, or `{ status }` / `{ refs }` /
 * `{ statuses }`. Per-ref results are aggregated with precedence
 * deleted > corrected > unavailable > unknown > fresh.
 *
 * view/review/search/export annotate each entry that has refs with `sourceRefs`
 * and `sourceStatus`. Entries without refs keep their old shape. Annotations are
 * never persisted and never rewrite body/perspective/revisions/timestamps or
 * audience state. Without a checker the status is `unknown`; a thrown, rejected,
 * or malformed checker result fails safe to `unavailable`.
 */
export function createFDiaryService({
  statePath, now = () => Date.now(), allowAutonomousWrite = null, checkSourceFreshness = null,
  verifyPreviewScope = null, ownerIsolation = false,
} = {}) {
  if (typeof statePath !== 'string' || !statePath) throw new Error('createFDiaryService requires statePath');
  const absolute = path.resolve(statePath);
  const guardPath = `${absolute}.revocation-guard.json`;
  let state = emptyState();
  let loadError = null;
  try {
    if (fs.existsSync(absolute)) {
      const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
    if (!isRecord(raw) || (raw.schemaVersion !== F_DIARY_SCHEMA_VERSION
      && raw.schemaVersion !== F_DIARY_LEGACY_SCHEMA_VERSION) || !Array.isArray(raw.entries)
        || !Number.isInteger(raw.revision) || raw.revision < 0) throw new Error('invalid state');
    state = { ...emptyState(), ...raw, schemaVersion: F_DIARY_SCHEMA_VERSION,
      revokedAudiences: Array.isArray(raw.revokedAudiences) ? raw.revokedAudiences : [],
        revocations: Array.isArray(raw.revocations) ? raw.revocations : [],
        timedReviews: Array.isArray(raw.timedReviews) ? raw.timedReviews : [], deletedIds: Array.isArray(raw.deletedIds) ? raw.deletedIds : [] };
    }
  } catch { loadError = 'f-diary-state-invalid'; }
  let protectedRevocations = [];
  try {
    if (fs.existsSync(guardPath)) {
      const guard = JSON.parse(fs.readFileSync(guardPath, 'utf8'));
      if (Array.isArray(guard?.revocations)) protectedRevocations = guard.revocations.filter((item) => item && typeof item.workspaceId === 'string'
        && typeof item.sessionId === 'string' && typeof item.audience === 'string');
    }
  } catch { /* a malformed guard file is ignored; the persisted state still contains prior revocations */ }
  const previews = new Map();
  const clock = () => nowMs(now());

  function sourceStatusFor(entry, scope) {
    const checked = normalizeSourceRefs(entry.sourceRefs);
    if (!checked.ok || checked.refs.length === 0) return 'unavailable';
    if (typeof checkSourceFreshness !== 'function') return 'unknown';
    const context = {
      entryId: entry.id, kind: entry.kind, revision: entry.revision,
      workspaceId: entry.workspaceId, sessionId: entry.sessionId,
      contextAudience: scope?.contextAudience ?? null,
    };
    let raw;
    try { raw = checkSourceFreshness(clone(checked.refs), context); } catch { return 'unavailable'; }
    const status = classifySourceFreshness(raw, checked.refs.length);
    return F_DIARY_SOURCE_STATUSES.includes(status) ? status : 'unavailable';
  }

  function save(next) {
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const temp = `${absolute}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    try {
      fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
      fs.renameSync(temp, absolute);
    } catch (error) {
      try { fs.rmSync(temp, { force: true }); } catch { /* original error is more important */ }
      throw error;
    }
    state = next;
  }
  function sameRevocation(left, right) {
    if (!(left.workspaceId === right.workspaceId && left.sessionId === right.sessionId && left.audience === right.audience)) return false;
    if (!ownerIsolation) return true;
    const leftOwned = Object.prototype.hasOwnProperty.call(left, 'ownerId');
    const rightOwned = Object.prototype.hasOwnProperty.call(right, 'ownerId');
    if (leftOwned && rightOwned) return (left.ownerId ?? null) === (right.ownerId ?? null);
    return true;
  }
  function effectiveRevoked(scope) {
    const revoked = new Set(Array.isArray(state.revokedAudiences) ? state.revokedAudiences : []);
    for (const item of [...(state.revocations ?? []), ...protectedRevocations]) {
      if (item.workspaceId !== scope.workspaceId || item.sessionId !== scope.sessionId) continue;
      if (ownerIsolation && Object.prototype.hasOwnProperty.call(item, 'ownerId')
        && (item.ownerId ?? null) !== (scope.ownerId ?? null)) continue;
      revoked.add(item.audience);
    }
    return [...revoked];
  }
  function reviewInScope(review, scope) {
    if (!(review.workspaceId === scope.workspaceId && review.sessionId === scope.sessionId
      && review.contextAudience === scope.contextAudience)) return false;
    if (!ownerIsolation || scope.ownerReview === true) return true;
    if (typeof scope.ownerId === 'string' && scope.ownerId.length > 0) return (review.ownerId ?? null) === scope.ownerId;
    // Legacy owner-managed timed reviews (no fish attribution) remain usable by
    // the G reminder owner path; they are never attributed to any fish.
    return (review.ownerId ?? null) === null;
  }
  function inScope(entry, scope) {
    if (!(entry?.workspaceId === scope.workspaceId && entry?.sessionId === scope.sessionId)) return false;
    if (!ownerIsolation || scope?.ownerReview === true) return true;
    return typeof scope?.ownerId === 'string' && scope.ownerId.length > 0 && entry?.ownerId === scope.ownerId;
  }
  function closureForScope(scope) {
    const revoked = effectiveRevoked(scope);
    const scoped = state.entries.filter((entry) => inScope(entry, scope));
    const seeds = scoped.filter((entry) => entry.audienceState !== 'verified'
      || !Array.isArray(entry.audience) || entry.audience.some((audience) => revoked.includes(audience))).map((entry) => entry.id);
    return { revoked, scoped, hidden: descendantClosure(scoped, seeds) };
  }
  function quarantinedCountFor(scope) {
    // Only the owner may learn about hidden/unreadable entries, and only those
    // in this same workspace+session scope. A session/agent audience never
    // learns the existence or count of records hidden from it, and unrelated
    // scopes are never counted into this scope.
    if (scope?.contextAudience !== 'owner') return null;
    const { hidden, scoped } = closureForScope(scope);
    const unscopedQuarantined = state.entries.filter((entry) => isQuarantined(entry)
      && (typeof entry.workspaceId !== 'string' || !entry.workspaceId
        || typeof entry.sessionId !== 'string' || !entry.sessionId)).length;
    return scoped.filter((entry) => isQuarantined(entry) || hidden.has(entry.id)).length + unscopedQuarantined;
  }
  function writeProtectionGuard() {
    if (protectedRevocations.length === 0) { try { fs.rmSync(guardPath, { force: true }); } catch { /* best effort: no pending guard */ } return; }
    fs.mkdirSync(path.dirname(guardPath), { recursive: true });
    // Deliberately direct: the guard exists because the main state rename may be the failing operation.
    fs.writeFileSync(guardPath, `${JSON.stringify({ schemaVersion: 1, revocations: protectedRevocations }, null, 2)}\n`, 'utf8');
  }
  function invalid() { return loadError ? fail(loadError) : null; }
  function audiencesFor(input, field = 'contextAudience') {
    const single = input?.[field];
    if (typeof single !== 'string' || !single.trim()) return fail('audience-required');
    const check = normalizeAudience([single]);
    return check.ok ? check : fail('invalid-audience');
  }
  function scopeFor(input = {}) {
    if (!isRecord(input)) return fail('scope-required');
    const audience = audiencesFor(input); if (!audience.ok) return audience;
    const workspace = checkedText(input.workspaceId, F_DIARY_LIMITS.workspaceMax, 'workspace-required'); if (!workspace.ok) return workspace;
    const session = checkedText(input.sessionId, F_DIARY_LIMITS.sessionMax, 'session-required'); if (!session.ok) return session;
    const scope = { workspaceId: workspace.text, sessionId: session.text, contextAudience: audience.audiences[0] };
    if (ownerIsolation) {
      const rawOwner = input.ownerId;
      if (rawOwner !== undefined && rawOwner !== null && rawOwner !== '') {
        if (typeof rawOwner !== 'string' || !F_DIARY_OWNER_ID.test(rawOwner)) return fail('invalid-owner');
        scope.ownerId = rawOwner;
      } else {
        scope.ownerId = null;
      }
      scope.ownerReview = input.ownerReview === true;
      if (Number.isInteger(input.ownerBindingRevision)) scope.ownerBindingRevision = input.ownerBindingRevision;
    }
    return { ok: true, scope };
  }
  function visibleEntries(scope) {
    const { revoked, hidden } = closureForScope(scope);
    return state.entries.filter((entry) => inScope(entry, scope) && isVisible(entry, scope, revoked) && !hidden.has(entry.id));
  }
  function canSeeEntry(entry, scope) {
    if (!entry || !inScope(entry, scope)) return false;
    const { revoked, hidden } = closureForScope(scope);
    return isVisible(entry, scope, revoked) && !hidden.has(entry.id);
  }

  function validateDraft(input) {
    if (!isRecord(input)) return fail('invalid-draft');
    const ctx = audiencesFor(input); if (!ctx.ok) return ctx;
    const workspace = checkedText(input.workspaceId, F_DIARY_LIMITS.workspaceMax, 'workspace-required'); if (!workspace.ok) return workspace;
    const session = typeof input.sessionId === 'string' && input.sessionId.trim()
      ? { ok: true, text: input.sessionId.trim() } : { ok: false, code: 'session-required' };
    if (!session.ok) return session;
    let ownerId = null;
    if (ownerIsolation) {
      const rawOwner = input.ownerId;
      if (rawOwner !== undefined && rawOwner !== null && rawOwner !== '') {
        if (typeof rawOwner !== 'string' || !F_DIARY_OWNER_ID.test(rawOwner)) return fail('invalid-owner');
        ownerId = rawOwner;
      }
    }
    if (!F_DIARY_PERSPECTIVES.includes(input.perspective)) return fail('invalid-perspective');
    if (typeof input.body !== 'string' || !input.body.trim() || input.body.length > F_DIARY_LIMITS.bodyMax) return fail('invalid-body');
    const author = input.author === 'agent' ? 'agent' : input.author === 'user' ? 'user' : null;
    if (!author) return fail('invalid-author');
    const sourceKind = input.sourceKind ?? 'manual';
    if (!F_DIARY_SOURCE_KINDS.includes(sourceKind)) return fail('invalid-source-kind');
    if (ownerIsolation && sourceKind === 'autonomous' && !ownerId) return fail('owner-required');
    if (sourceKind === 'autonomous' && (typeof allowAutonomousWrite !== 'function' || allowAutonomousWrite() !== true)) {
      return fail('autonomous-write-unauthorized');
    }
    const occurredAt = input.occurredAt === undefined ? new Date(clock()).toISOString() : input.occurredAt;
    if (!validTime(occurredAt)) return fail('invalid-occurred-at');
    const refs = normalizeSourceRefs(input.sourceRefs); if (!refs.ok) return refs;
    let allowed = [ctx.audiences[0]];
    if (input.audience !== undefined) {
      const explicit = normalizeAudience(input.audience);
      if (!explicit.ok) return explicit;
      if (!explicit.audiences.includes(ctx.audiences[0])) return fail('audience-denied');
      allowed = explicit.audiences;
    }
    return { ok: true, draft: {
      contextAudience: ctx.audiences[0], workspaceId: workspace.text, sessionId: session.text,
      author, perspective: input.perspective, body: input.body, occurredAt, sourceKind, audience: allowed, sourceRefs: refs.refs,
      ...(ownerIsolation ? { ownerId } : {}),
    } };
  }

  function buildAdd(input) {
    const v = validateDraft(input); if (!v.ok) return v;
    const d = v.draft; const at = clock(); const iso = new Date(at).toISOString();
    const entry = {
      id: id('fd'), kind: 'diary', author: d.author, createdAt: iso, updatedAt: iso,
      occurredAt: d.occurredAt, workspaceId: d.workspaceId, sessionId: d.sessionId, source: { kind: d.sourceKind },
      ...(ownerIsolation ? { ownerId: d.ownerId ?? null } : {}),
      perspective: d.perspective, body: d.body, audience: d.audience, audienceState: 'verified',
      parentId: null, derivedFrom: [], revision: 1,
      revisions: [{ revision: 1, at: iso, body: d.body, perspective: d.perspective, author: d.author, source: { kind: d.sourceKind }, audience: d.audience }],
    };
    if (d.sourceRefs.length > 0) {
      entry.sourceRefs = clone(d.sourceRefs);
      entry.revisions[0].sourceRefs = clone(d.sourceRefs);
    }
    return { ok: true, nextState: null, entry, summary: `新增日记（${d.perspective}），保存前不会写盘` };
  }

  function buildRevise(input) {
    const ctx = scopeFor(input); if (!ctx.ok) return ctx;
    const target = state.entries.find((e) => e.id === input?.id);
    if (!target) return fail('entry-not-found');
    if (!canSeeEntry(target, ctx.scope)) return fail('audience-denied');
    if (!F_DIARY_PERSPECTIVES.includes(input.perspective)) return fail('invalid-perspective');
    if (typeof input.body !== 'string' || !input.body.trim() || input.body.length > F_DIARY_LIMITS.bodyMax) return fail('invalid-body');
    const refs = normalizeSourceRefs(input.sourceRefs); if (!refs.ok) return refs;
    const at = new Date(clock()).toISOString();
    const next = clone(target);
    next.body = input.body; next.perspective = input.perspective; next.updatedAt = at; next.revision += 1;
    if (refs.present) {
      if (refs.refs.length > 0) next.sourceRefs = clone(refs.refs);
      else delete next.sourceRefs;
    }
    const revision = { revision: next.revision, at, body: next.body, perspective: next.perspective, author: next.author, source: clone(next.source), audience: [...next.audience] };
    if (Array.isArray(next.sourceRefs) && next.sourceRefs.length > 0) revision.sourceRefs = clone(next.sourceRefs);
    next.revisions.push(revision);
    return { ok: true, target, next, summary: `修订日记 ${target.id}（保留旧版本）` };
  }

  function buildReflect(input) {
    const ctx = scopeFor(input); if (!ctx.ok) return ctx;
    const parent = state.entries.find((e) => e.id === input?.parentId);
    if (!parent) return fail('entry-not-found');
    if (!canSeeEntry(parent, ctx.scope)) return fail('audience-denied');
    if (!F_DIARY_PERSPECTIVES.includes(input.perspective)) return fail('invalid-perspective');
    if (typeof input.body !== 'string' || !input.body.trim() || input.body.length > F_DIARY_LIMITS.bodyMax) return fail('invalid-body');
    const refs = normalizeSourceRefs(input.sourceRefs); if (!refs.ok) return refs;
    let allowed = [...parent.audience];
    if (input.audience !== undefined) {
      const merged = intersectAudiences([parent.audience, input.audience]);
      if (!merged.ok) return fail('audience-denied');
      allowed = merged.audiences;
    }
    if (!allowed.includes(ctx.scope.contextAudience)) return fail('audience-denied');
    const at = clock(); const iso = new Date(at).toISOString();
    const entry = {
      id: id('fd'), kind: 'reflection', author: input.author === 'agent' ? 'agent' : 'user', createdAt: iso, updatedAt: iso,
      occurredAt: validTime(input.occurredAt) ? input.occurredAt : iso, workspaceId: parent.workspaceId,
      sessionId: parent.sessionId, source: { kind: F_DIARY_SOURCE_KINDS.includes(input.sourceKind) ? input.sourceKind : 'manual' },
      ...(ownerIsolation ? { ownerId: parent.ownerId ?? null } : {}),
      perspective: input.perspective, body: input.body, audience: allowed, audienceState: 'verified',
      parentId: parent.id, derivedFrom: [parent.id], revision: 1,
      revisions: [{ revision: 1, at: iso, body: input.body, perspective: input.perspective, author: input.author === 'agent' ? 'agent' : 'user', source: { kind: 'manual' }, audience: allowed }],
    };
    if (refs.refs.length > 0) {
      entry.sourceRefs = clone(refs.refs);
      entry.revisions[0].sourceRefs = clone(refs.refs);
    }
    if (entry.source.kind === 'autonomous' && (typeof allowAutonomousWrite !== 'function' || allowAutonomousWrite() !== true)) return fail('autonomous-write-unauthorized');
    return { ok: true, entry, summary: `为 ${parent.id} 追加理解（原记录保留）` };
  }

  function buildDelete(input) {
    const ctx = scopeFor(input); if (!ctx.ok) return ctx;
    const target = state.entries.find((e) => e.id === input?.id);
    if (!target) return fail('entry-not-found');
    if (!canSeeEntry(target, ctx.scope)) return fail('audience-denied');
    const removed = expandRemoved(state.entries, target.id);
    return { ok: true, target, removedIds: [...removed], summary: `删除日记 ${target.id} 及其 ${removed.size - 1} 条派生记录（显式确认后清理）` };
  }

  function buildScheduleReview(input) {
    const ctx = scopeFor(input); if (!ctx.ok) return ctx;
    const dueAtUtcMs = Number(input.dueAtUtcMs);
    if (!Number.isFinite(dueAtUtcMs) || dueAtUtcMs <= clock()) return fail('invalid-review-time');
    if (dueAtUtcMs > clock() + 30 * 24 * 60 * 60 * 1000) return fail('review-time-too-far');
    const plan = {
      id: id('fdrv'), kind: 'timed-review', dueAtUtcMs, createdAtUtcMs: clock(),
      workspaceId: ctx.scope.workspaceId, sessionId: ctx.scope.sessionId, contextAudience: ctx.scope.contextAudience,
      ...(ownerIsolation ? { ownerId: ctx.scope.ownerId ?? null } : {}),
    };
    return { ok: true, plan, summary: '预约定时回顾（单列授权；到点只提醒，不自动写，不调用模型）' };
  }

  function buildRestore(input) {
    const ctx = scopeFor(input); if (!ctx.ok) return ctx;
    const scope = ctx.scope;
    let backup = input.backup;
    if (typeof backup === 'string') { try { backup = JSON.parse(backup); } catch { return fail('invalid-backup'); } }
    if (!isRecord(backup) || backup.format !== 'soulheart-f-diary-backup' || backup.version !== 1 || !Array.isArray(backup.entries)) return fail('invalid-backup');
    if (backup.workspaceId !== scope.workspaceId || backup.sessionId !== scope.sessionId || backup.contextAudience !== scope.contextAudience) {
      return fail('backup-scope-mismatch');
    }
    if (ownerIsolation && scope.ownerReview !== true && (backup.ownerId ?? null) !== (scope.ownerId ?? null)) {
      return fail('backup-owner-mismatch');
    }
    const revoked = effectiveRevoked(scope);
    const localVisible = new Map(visibleEntries(scope).map((entry) => [entry.id, entry]));
    const localById = new Map(state.entries.map((entry) => [entry.id, entry]));
    const deleted = new Set(state.deletedIds);
    const backupIds = new Map();
    for (const entry of backup.entries) if (isRecord(entry) && typeof entry.id === 'string' && entry.id) backupIds.set(entry.id, (backupIds.get(entry.id) ?? 0) + 1);
    const rejected = []; const rejectedById = new Map();
    const reject = (entry, reason) => {
      const entryId = typeof entry?.id === 'string' ? entry.id : null;
      rejected.push({ id: entryId, reason });
      if (entryId && !rejectedById.has(entryId)) rejectedById.set(entryId, reason);
    };
    const candidates = [];
    for (const entry of backup.entries) {
      if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id || typeof entry.body !== 'string' || !Array.isArray(entry.audience)) { reject(entry, 'invalid-entry'); continue; }
      if ((backupIds.get(entry.id) ?? 0) > 1) { reject(entry, 'duplicate-backup-id'); continue; }
      if (entry.audienceState !== 'verified') { reject(entry, 'not-verified'); continue; }
      if (entry.workspaceId !== scope.workspaceId || entry.sessionId !== scope.sessionId) { reject(entry, 'scope-mismatch'); continue; }
      if (ownerIsolation && scope.ownerReview !== true && (entry.ownerId ?? null) !== (scope.ownerId ?? null)) { reject(entry, 'owner-mismatch'); continue; }
      if (!audienceAllows(entry.audience, scope.contextAudience)) { reject(entry, 'audience-not-visible-here'); continue; }
      if (deleted.has(entry.id)) { reject(entry, 'deleted-tombstone'); continue; }
      if (entry.audience.some((audience) => revoked.includes(audience))) { reject(entry, 'audience-revoked'); continue; }
      if (state.entries.some((current) => current.id === entry.id)) { reject(entry, 'already-present'); continue; }
      if (entry.sourceRefs !== undefined) {
        const refs = normalizeSourceRefs(entry.sourceRefs);
        if (!refs.ok) { reject(entry, 'invalid-source-refs'); continue; }
      }
      candidates.push(entry);
    }
    const referencesOf = (entry) => [...new Set([entry.parentId, ...(Array.isArray(entry.derivedFrom) ? entry.derivedFrom : [])].filter((ref) => typeof ref === 'string' && ref))];
    const candidateById = new Map(candidates.map((entry) => [entry.id, entry]));
    const acceptedMap = new Map();
    const resolved = (ref) => (localVisible.has(ref) && !deleted.has(ref)) || acceptedMap.has(ref);
    let grew = true;
    while (grew) {
      grew = false;
      for (const entry of candidates) {
        if (acceptedMap.has(entry.id)) continue;
        if (referencesOf(entry).every(resolved)) { acceptedMap.set(entry.id, entry); grew = true; }
      }
    }
    const localReason = (ref) => {
      if (deleted.has(ref)) return 'ancestor-deleted';
      if (localById.has(ref)) {
        const source = localById.get(ref);
        if (Array.isArray(source.audience) && source.audience.some((audience) => revoked.includes(audience))) return 'ancestor-revoked';
        if (source.audienceState !== 'verified') return 'ancestor-unverified';
        return 'ancestor-invalid';
      }
      return null;
    };
    const backupReason = (ref, seen) => {
      if (rejectedById.has(ref)) {
        const reason = rejectedById.get(ref);
        if (reason === 'audience-revoked') return 'ancestor-revoked';
        if (reason === 'deleted-tombstone') return 'ancestor-deleted';
        if (reason === 'not-verified' || reason === 'invalid-entry') return 'ancestor-unverified';
        return 'ancestor-invalid';
      }
      if (candidateById.has(ref) && !acceptedMap.has(ref)) {
        if (seen.has(ref)) return 'ancestor-invalid';
        seen.add(ref);
        for (const upstream of referencesOf(candidateById.get(ref))) {
          if (localVisible.has(upstream) && !deleted.has(upstream)) continue;
          if (acceptedMap.has(upstream)) continue;
          const reason = localReason(upstream) ?? backupReason(upstream, seen);
          if (reason) return reason;
        }
        return 'ancestor-invalid';
      }
      return 'ancestor-missing';
    };
    for (const entry of candidates) {
      if (acceptedMap.has(entry.id)) continue;
      let reason = null;
      for (const ref of referencesOf(entry)) {
        if (resolved(ref)) continue;
        reason = localReason(ref) ?? backupReason(ref, new Set([entry.id])) ?? 'ancestor-missing';
        break;
      }
      reject(entry, reason ?? 'ancestor-invalid');
    }
    const accepted = candidates.filter((entry) => acceptedMap.has(entry.id)).map((entry) => clone(entry));
    return { ok: true, accepted, rejected, summary: `从备份预览恢复 ${accepted.length} 条，跳过 ${rejected.length} 条（删除/撤权/来源链检查）` };
  }

  function previewAction(action, input = {}) {
    const bad = invalid(); if (bad) return bad;
    let built;
    if (action === 'add') built = buildAdd(input);
    else if (action === 'revise') built = buildRevise(input);
    else if (action === 'reflect') built = buildReflect(input);
    else if (action === 'delete') built = buildDelete(input);
    else if (action === 'schedule-review') built = buildScheduleReview(input);
    else if (action === 'restore') built = buildRestore(input);
    else return fail('unknown-action');
    if (!built.ok) return built;
    const previewId = id('fdp'); const confirmationToken = token(); const expiresAtUtcMs = clock() + F_DIARY_PREVIEW_TTL_MS;
    const bindingScope = scopeFor(input);
    previews.set(previewId, {
      action, input: clone(input), built, baseRevision: state.revision, confirmationToken, expiresAtUtcMs,
      bindingScope: bindingScope.ok ? clone(bindingScope.scope) : null,
    });
    const preview = built.entry ? clone(built.entry) : built.next ? clone(built.next)
      : built.plan ? clone(built.plan)
      : built.accepted ? { acceptedCount: built.accepted.length, rejected: clone(built.rejected) }
      : { removedIds: clone(built.removedIds) };
    return { ok: true, previewId, confirmationToken, expiresAtUtcMs, wrote: false, action, summary: built.summary, preview };
  }

  function applyPreview({ previewId, confirmationToken, confirm } = {}) {
    const bad = invalid(); if (bad) return bad;
    if (confirm !== true) return fail('confirm-required');
    const pending = previews.get(previewId);
    if (!pending) return fail('preview-not-found');
    if (pending.confirmationToken !== confirmationToken) return fail('confirmation-token-invalid');
    if (clock() > pending.expiresAtUtcMs) { previews.delete(previewId); return fail('preview-expired'); }
    if (pending.baseRevision !== state.revision) { previews.delete(previewId); return fail('revision-conflict'); }
    function runVerified() {
      // Membership may change while the Host checks the trusted binding. Re-read
      // the preview and timing after that asynchronous step before writing.
      const latest = previews.get(previewId);
      if (!latest || latest !== pending) return fail('preview-not-found');
      if (clock() > pending.expiresAtUtcMs) { previews.delete(previewId); return fail('preview-expired'); }
      if (pending.baseRevision !== state.revision) { previews.delete(previewId); return fail('revision-conflict'); }
      return runApply(previewId);
    }
    function verifiedOrFailure(verified) {
      if (verified && verified.ok === true) return runVerified();
      previews.delete(previewId);
      return verified && typeof verified === 'object' ? verified : fail('scope-check-failed');
    }
    if (typeof verifyPreviewScope === 'function' && pending.bindingScope) {
      let verified;
      try { verified = verifyPreviewScope(clone(pending.bindingScope)); }
      catch { previews.delete(previewId); return fail('scope-check-failed'); }
      if (verified && typeof verified.then === 'function') {
        return Promise.resolve(verified).then(verifiedOrFailure).catch(() => {
          previews.delete(previewId);
          return fail('scope-check-failed');
        });
      }
      return verifiedOrFailure(verified);
    }
    return runVerified();
  }

  function runApply(previewId) {
    const pending = previews.get(previewId);
    if (!pending) return fail('preview-not-found');
    let next = clone(state); let result = {};
    if (pending.action === 'add') {
      next.entries.push(clone(pending.built.entry)); result = { entry: clone(pending.built.entry) };
    } else if (pending.action === 'reflect') {
      next.entries.push(clone(pending.built.entry)); result = { entry: clone(pending.built.entry) };
    } else if (pending.action === 'revise') {
      const index = next.entries.findIndex((e) => e.id === pending.built.target.id);
      if (index < 0) { previews.delete(previewId); return fail('entry-not-found'); }
      next.entries[index] = clone(pending.built.next); result = { entry: clone(pending.built.next) };
    } else if (pending.action === 'delete') {
      const removed = new Set(pending.built.removedIds);
      next.entries = next.entries.filter((e) => !removed.has(e.id));
      for (const removedId of removed) if (!next.deletedIds.includes(removedId)) next.deletedIds.push(removedId);
      result = { removedIds: pending.built.removedIds };
    } else if (pending.action === 'schedule-review') {
      next.timedReviews.push(clone(pending.built.plan)); result = { timedReview: clone(pending.built.plan) };
    } else if (pending.action === 'restore') {
      for (const entry of pending.built.accepted) { next.entries.push(clone(entry)); }
      result = { restoredCount: pending.built.accepted.length, rejected: clone(pending.built.rejected) };
    }
    next.revision += 1;
    try { save(next); } catch (error) { return fail('diary-persist-failed', String(error?.message ?? error)); }
    previews.delete(previewId);
    return { ok: true, action: pending.action, revision: next.revision, ...result };
  }

  function view(input = {}) {
    const bad = invalid(); if (bad) return bad;
    const ctx = scopeFor(input); if (!ctx.ok) return ctx;
    const entries = visibleEntries(ctx.scope).map((entry) => publicEntry(entry, (item) => sourceStatusFor(item, ctx.scope)));
    const quarantinedCount = quarantinedCountFor(ctx.scope);
    const mine = state.timedReviews.filter((review) => reviewInScope(review, ctx.scope));
    const dueReviewCount = mine.filter((review) => review.dueAtUtcMs <= clock()).length;
    const nextTimedReviewAtUtcMs = mine.reduce((best, review) => !Number.isFinite(best) || review.dueAtUtcMs < best ? review.dueAtUtcMs : best, NaN);
    return { ok: true, revision: state.revision, contextAudience: ctx.scope.contextAudience, workspaceId: ctx.scope.workspaceId, sessionId: ctx.scope.sessionId, entries, quarantinedCount,
      hiddenCountAvailable: ctx.scope.contextAudience === 'owner',
      timedReviews: clone(mine), dueReviewCount, nextTimedReviewAtUtcMs: Number.isFinite(nextTimedReviewAtUtcMs) ? nextTimedReviewAtUtcMs : null };
  }
  function search(input = {}) {
    const v = view(input); if (!v.ok) return v;
    const query = input.query;
    if (typeof query !== 'string' || !query.trim()) return { ok: true, matches: [] };
    return { ok: true, matches: v.entries.filter((e) => e.body.includes(query)) };
  }
  function review(input = {}) {
    const v = view(input); if (!v.ok) return v;
    const entry = v.entries.find((e) => e.id === input.id);
    if (!entry) return fail('entry-not-found');
    return { ok: true, wrote: false, ...clone(entry) };
  }
  function summary(input = {}) {
    const ctx = scopeFor(input); if (!ctx.ok) return ctx;
    const entries = visibleEntries(ctx.scope);
    const latest = entries.reduce((best, e) => !best || Date.parse(e.occurredAt) > Date.parse(best) ? e.occurredAt : best, null);
    const dueReviewCount = state.timedReviews.filter((review) => reviewInScope(review, ctx.scope) && review.dueAtUtcMs <= clock()).length;
    return { ok: true, count: entries.length, latestOccurredAt: latest, quarantinedCount: quarantinedCountFor(ctx.scope), hiddenCountAvailable: ctx.scope.contextAudience === 'owner', dueReviewCount };
  }
  function exportDiary(input = {}) {
    const v = view(input); if (!v.ok) return v;
    const format = input.format ?? 'json';
    if (format === 'json') return { ok: true, format, count: v.entries.length, content: JSON.stringify({ contextAudience: v.contextAudience, entries: v.entries }, null, 2) };
    if (format === 'markdown') {
      const lines = [`# F diary export (${v.contextAudience})`, ''];
      for (const e of v.entries) {
        lines.push(`## ${e.occurredAt} · ${e.perspective} · ${e.author}`, '', e.body, '', `Audience: ${e.audience.join(', ')} · revision ${e.revision}`);
        if (Array.isArray(e.sourceRefs) && e.sourceRefs.length > 0) {
          lines.push(`Source refs: ${JSON.stringify(e.sourceRefs)} · sourceStatus: ${e.sourceStatus}`);
        }
        lines.push('');
      }
      return { ok: true, format, count: v.entries.length, content: lines.join('\n') };
    }
    return fail('invalid-export-format');
  }
  function revokeAudience(input = {}) {
    const bad = invalid(); if (bad) return bad;
    const ctx = scopeFor(input); if (!ctx.ok) return ctx;
    if (input.confirm !== true) return fail('confirm-required');
    const normalized = normalizeAudience([input.audience]); if (!normalized.ok) return normalized;
    const target = normalized.audiences[0];
    const scope = ctx.scope;
    const record = {
      workspaceId: scope.workspaceId, sessionId: scope.sessionId, audience: target, atUtcMs: clock(),
      ...(ownerIsolation ? { ownerId: scope.ownerId ?? null } : {}),
    };
    const next = clone(state);
    if (!next.revocations.some((item) => sameRevocation(item, record))) next.revocations.push(record);
    const scoped = next.entries.filter((entry) => inScope(entry, scope));
    const seeds = scoped.filter((entry) => Array.isArray(entry.audience) && entry.audience.includes(target)).map((entry) => entry.id);
    const affected = descendantClosure(scoped, seeds);
    for (const entry of next.entries) if (affected.has(entry.id)) entry.audienceState = 'quarantined';
    next.revision += 1;
    try { save(next); } catch (error) {
      if (!protectedRevocations.some((item) => sameRevocation(item, record))) protectedRevocations.push(record);
      let guardWritten = false;
      try { writeProtectionGuard(); guardWritten = true; } catch { guardWritten = false; }
      return { ...fail('diary-persist-failed', String(error?.message ?? error)), audience: target, affectedCount: affected.size, persisted: false, protectedInMemory: true, restartProtected: guardWritten, retryable: true };
    }
    protectedRevocations = protectedRevocations.filter((item) => !sameRevocation(item, record));
    try { writeProtectionGuard(); } catch { /* the main state already carries the durable revocation */ }
    return { ok: true, audience: target, affectedCount: affected.size, cleanup: 'quarantined', persisted: true, workspaceId: scope.workspaceId, sessionId: scope.sessionId };
  }

  function exportBackup(input = {}) {
    const bad = invalid(); if (bad) return bad;
    const ctx = scopeFor(input); if (!ctx.ok) return ctx;
    const entries = visibleEntries(ctx.scope).map(clone);
    return { ok: true, format: 'soulheart-f-diary-backup', version: 1, generatedAtUtcMs: clock(),
      workspaceId: ctx.scope.workspaceId, sessionId: ctx.scope.sessionId, contextAudience: ctx.scope.contextAudience,
      ...(ownerIsolation ? { ownerId: ctx.scope.ownerId ?? null } : {}),
      count: entries.length, backup: { format: 'soulheart-f-diary-backup', version: 1, generatedAtUtcMs: clock(),
        workspaceId: ctx.scope.workspaceId, sessionId: ctx.scope.sessionId, contextAudience: ctx.scope.contextAudience,
        ...(ownerIsolation ? { ownerId: ctx.scope.ownerId ?? null } : {}), entries } };
  }

  function cancelTimedReview(input = {}) {
    const bad = invalid(); if (bad) return bad;
    const ctx = scopeFor(input); if (!ctx.ok) return ctx;
    if (input.confirm !== true) return fail('confirm-required');
    const next = clone(state);
    const before = next.timedReviews.length;
    next.timedReviews = next.timedReviews.filter((review) => !reviewInScope(review, ctx.scope));
    const removedCount = before - next.timedReviews.length;
    next.revision += 1;
    try { save(next); } catch (error) { return fail('diary-persist-failed', String(error?.message ?? error)); }
    return { ok: true, removedCount };
  }

  function timedReviewEvents(input = {}) {
    const bad = invalid(); if (bad) return bad;
    const ctx = scopeFor(input); if (!ctx.ok) return ctx;
    const scope = ctx.scope;
    const blocked = effectiveRevoked(scope).includes(scope.contextAudience);
    const reviews = blocked ? [] : state.timedReviews.filter((review) => reviewInScope(review, scope))
      .map((review) => ({ id: review.id, dueAtUtcMs: review.dueAtUtcMs, createdAtUtcMs: review.createdAtUtcMs }));
    return { ok: true, blocked, reason: blocked ? 'audience-revoked' : null, reviews };
  }

  // -----------------------------------------------------------------------
  // 4.20 W1: owner-initiated claim of ownerless legacy entries.
  //
  // These methods only add/remove ownership. They never rewrite the body,
  // audience, timestamps, ids, source or sourceRefs. The ownership change is
  // appended to the entry's revision history (the prior history is kept) and
  // the state file is saved through save(), so the v2 downgrade barrier takes
  // effect naturally.
  // -----------------------------------------------------------------------
  const CLAIM_REVISION_KINDS = new Set(['owner-claim', 'owner-claim-undo']);
  function ownershipDigest(entry) {
    const copy = clone(entry);
    delete copy.ownerId;
    // The claim itself bumps the entry revision; the digest is the stable
    // content identity used to detect edits outside ownership, so the
    // ownership-written revision and claim history entries are excluded.
    delete copy.revision;
    if (Array.isArray(copy.revisions)) {
      copy.revisions = copy.revisions.filter((item) => !(isRecord(item) && CLAIM_REVISION_KINDS.has(item.kind)));
    }
    return crypto.createHash('sha256').update(JSON.stringify(copy), 'utf8').digest('hex');
  }
  function entryRevoked(entry) {
    const revoked = effectiveRevoked({ workspaceId: entry.workspaceId, sessionId: entry.sessionId, ownerId: entry.ownerId ?? null });
    return Array.isArray(entry.audience) && entry.audience.some((audience) => revoked.includes(audience));
  }
  function entryAncestorDeleted(entry, deletedSet) {
    const refs = [entry.parentId, ...(Array.isArray(entry.derivedFrom) ? entry.derivedFrom : [])].filter((ref) => typeof ref === 'string' && ref);
    return refs.some((ref) => deletedSet.has(ref));
  }
  function entryOwnedValidationReason(entry, deletedSet, { includeOwnerCheck = true } = {}) {
    if (includeOwnerCheck && typeof entry.ownerId === 'string' && entry.ownerId) return 'already-owned';
    if (entry.audienceState !== 'verified') return 'not-verified';
    if (entryRevoked(entry)) return 'audience-revoked';
    if (entryAncestorDeleted(entry, deletedSet)) return 'deleted';
    return null;
  }
  function normalizeClaimSelection(input) {
    if (!isRecord(input)) return fail('invalid-input');
    let workspaceId = null;
    if (input.workspaceId !== undefined && input.workspaceId !== null) {
      const checked = checkedText(input.workspaceId, F_DIARY_LIMITS.workspaceMax, 'workspace-required');
      if (!checked.ok) return checked;
      workspaceId = checked.text;
    }
    let ownerId = null;
    if (typeof input.ownerId !== 'string' || !F_DIARY_OWNER_ID.test(input.ownerId)) return fail('invalid-owner');
    ownerId = input.ownerId;
    if (!Array.isArray(input.ids) || input.ids.length === 0) return fail('ids-required');
    const ids = [];
    for (const raw of input.ids) {
      if (typeof raw !== 'string' || !raw.trim() || raw.length > 200) return fail('ids-required');
      if (!ids.includes(raw)) ids.push(raw);
    }
    const rawExpected = input.expected;
    if (!isRecord(rawExpected) && !Array.isArray(rawExpected)) return fail('expected-required');
    const expected = {};
    for (const entryId of ids) {
      let item = null;
      if (Array.isArray(rawExpected)) item = rawExpected.find((candidate) => isRecord(candidate) && candidate.id === entryId) ?? null;
      else item = rawExpected[entryId] ?? null;
      if (!isRecord(item) || !Number.isInteger(item.revision) || item.revision < 0
        || typeof item.digest !== 'string' || !item.digest) return fail('expected-required');
      expected[entryId] = { revision: item.revision, digest: item.digest };
    }
    const actor = typeof input.actor === 'string' && input.actor.trim() ? input.actor.trim().slice(0, 64) : 'owner';
    const batchId = typeof input.batchId === 'string' && input.batchId.trim() ? input.batchId.trim().slice(0, 200) : null;
    return { ok: true, workspaceId, ownerId, ids, expected, actor, batchId };
  }
  function ownerlessEntries(input = {}) {
    const bad = invalid(); if (bad) return bad;
    if (!isRecord(input)) return fail('invalid-input');
    let workspaceId = null;
    if (input.workspaceId !== undefined && input.workspaceId !== null) {
      const checked = checkedText(input.workspaceId, F_DIARY_LIMITS.workspaceMax, 'workspace-required');
      if (!checked.ok) return checked;
      workspaceId = checked.text;
    }
    let sessionId = null;
    if (input.sessionId !== undefined && input.sessionId !== null) {
      const checked = checkedText(input.sessionId, F_DIARY_LIMITS.sessionMax, 'session-required');
      if (!checked.ok) return checked;
      sessionId = checked.text;
    }
    const deletedSet = new Set(Array.isArray(state.deletedIds) ? state.deletedIds : []);
    const entries = [];
    const owned = [];
    for (const entry of state.entries) {
      if (workspaceId && entry.workspaceId !== workspaceId) continue;
      if (sessionId && entry.sessionId !== sessionId) continue;
      if (typeof entry.ownerId === 'string' && entry.ownerId) {
        owned.push({
          id: entry.id, workspaceId: entry.workspaceId, sessionId: entry.sessionId,
          ownerId: entry.ownerId, revision: entry.revision, digest: ownershipDigest(entry),
          audienceState: entry.audienceState, revoked: entryRevoked(entry),
        });
        continue;
      }
      let reason = null;
      if (deletedSet.has(entry.id)) reason = 'deleted';
      else reason = entryOwnedValidationReason(entry, deletedSet, { includeOwnerCheck: false });
      entries.push({
        entry: clone(entry),
        // Workspace/session on the row lets a caller that scanned all
        // workspaces build a stable unit id without trusting the caller.
        workspaceId: entry.workspaceId, sessionId: entry.sessionId ?? null,
        claimable: reason === null, reason,
        expected: { revision: entry.revision, digest: ownershipDigest(entry) },
      });
    }
    return {
      ok: true, revision: state.revision,
      workspaceId, sessionId,
      entries, owned,
      deletedIds: [...deletedSet],
    };
  }
  function claimOwnerless(input = {}) {
    const bad = invalid(); if (bad) return bad;
    const selection = normalizeClaimSelection(input); if (!selection.ok) return selection;
    const { workspaceId, ownerId, ids, expected, actor, batchId } = selection;
    const deletedSet = new Set(Array.isArray(state.deletedIds) ? state.deletedIds : []);
    const targets = [];
    for (const entryId of ids) {
      const entry = state.entries.find((item) => item.id === entryId) ?? null;
      if (!entry) return fail(deletedSet.has(entryId) ? 'deleted' : 'entry-not-found', { id: entryId });
      if (workspaceId && entry.workspaceId !== workspaceId) return fail('workspace-mismatch', { id: entryId });
      if (deletedSet.has(entryId)) return fail('deleted', { id: entryId });
      const ownedReason = entryOwnedValidationReason(entry, deletedSet);
      if (ownedReason) return fail(ownedReason, { id: entryId });
      const current = expected[entryId];
      if (entry.revision !== current.revision || ownershipDigest(entry) !== current.digest) {
        return fail('record-changed', { id: entryId });
      }
      targets.push(entry);
    }
    const next = clone(state);
    const at = new Date(clock()).toISOString();
    const results = [];
    for (const target of targets) {
      const entry = next.entries.find((item) => item.id === target.id);
      entry.ownerId = ownerId;
      entry.revision += 1;
      if (!Array.isArray(entry.revisions)) entry.revisions = [];
      entry.revisions.push({
        revision: entry.revision, at, body: entry.body, perspective: entry.perspective,
        author: entry.author, source: clone(entry.source), audience: [...entry.audience],
        kind: 'owner-claim', actor, ...(batchId ? { batchId } : {}),
      });
      results.push({ id: entry.id, ownerId, revision: entry.revision, digest: ownershipDigest(entry) });
    }
    next.revision += 1;
    try { save(next); } catch (error) { return fail('diary-persist-failed', String(error?.message ?? error)); }
    return { ok: true, ownerId, ids: targets.map((item) => item.id), revision: next.revision, entries: results };
  }
  function undoClaimOwnerless(input = {}) {
    const bad = invalid(); if (bad) return bad;
    const selection = normalizeClaimSelection(input); if (!selection.ok) return selection;
    const { workspaceId, ownerId, ids, expected, actor, batchId } = selection;
    const deletedSet = new Set(Array.isArray(state.deletedIds) ? state.deletedIds : []);
    const targets = [];
    for (const entryId of ids) {
      const entry = state.entries.find((item) => item.id === entryId) ?? null;
      if (!entry) return fail(deletedSet.has(entryId) ? 'deleted-after-claim' : 'entry-not-found', { id: entryId });
      if (workspaceId && entry.workspaceId !== workspaceId) return fail('workspace-mismatch', { id: entryId });
      if (deletedSet.has(entryId)) return fail('deleted-after-claim', { id: entryId });
      if (typeof entry.ownerId !== 'string' || !entry.ownerId) return fail('already-undone', { id: entryId });
      if (entry.ownerId !== ownerId) return fail('owner-changed', { id: entryId });
      if (entry.audienceState !== 'verified') return fail('revoked-after-claim', { id: entryId });
      if (entryRevoked(entry)) return fail('revoked-after-claim', { id: entryId });
      const current = expected[entryId];
      if (entry.revision !== current.revision || ownershipDigest(entry) !== current.digest) {
        return fail('edited-after-claim', { id: entryId });
      }
      const revisions = Array.isArray(entry.revisions) ? entry.revisions : [];
      let claimRecord = null;
      for (let index = revisions.length - 1; index >= 0; index -= 1) {
        const item = revisions[index];
        if (!isRecord(item)) continue;
        if (item.kind === 'owner-claim' || item.kind === 'owner-claim-undo') { claimRecord = item; break; }
      }
      if (!claimRecord || claimRecord.kind !== 'owner-claim') return fail('ownership-not-from-claim', { id: entryId });
      if (batchId && claimRecord.batchId !== batchId) return fail('ownership-not-from-claim', { id: entryId });
      targets.push(entry);
    }
    const next = clone(state);
    const at = new Date(clock()).toISOString();
    const results = [];
    for (const target of targets) {
      const entry = next.entries.find((item) => item.id === target.id);
      entry.ownerId = null;
      entry.revision += 1;
      if (!Array.isArray(entry.revisions)) entry.revisions = [];
      entry.revisions.push({
        revision: entry.revision, at, body: entry.body, perspective: entry.perspective,
        author: entry.author, source: clone(entry.source), audience: [...entry.audience],
        kind: 'owner-claim-undo', actor, ...(batchId ? { batchId } : {}),
      });
      results.push({ id: entry.id, ownerId: null, revision: entry.revision, digest: ownershipDigest(entry) });
    }
    next.revision += 1;
    try { save(next); } catch (error) { return fail('diary-persist-failed', String(error?.message ?? error)); }
    return { ok: true, ownerId: null, ids: targets.map((item) => item.id), revision: next.revision, entries: results };
  }

  return { previewAction, applyPreview, view, search, review, summary, exportDiary, revokeAudience, exportBackup, cancelTimedReview, timedReviewEvents, ownerlessEntries, claimOwnerless, undoClaimOwnerless, statePath: absolute };
}
