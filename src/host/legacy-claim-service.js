/**
 * 4.20 W1 — legacy claim Host service.
 *
 * One owner-only place to find ownerless legacy records, preview and confirm
 * attribution to one explicit fish, defer them, inspect batches, retry an
 * interrupted/partial batch, and undo a batch while it is still reversible.
 *
 * Hard rules enforced here and in the three first-phase source services:
 * - only records without an owner are claimable; an existing owner is never
 *   transferred, and mixed-owner units stay read-only;
 * - a claim writes ownership only: no authorization is granted, no audience
 *   is widened, no task/timer is created and no auto-injection is enabled;
 * - preview and apply both re-read the sources and the target directory;
 *   a changed record, target, binding, directory or an expired preview is
 *   refused with zero business writes;
 * - batches are persisted before the first write (`applying`) and after every
 *   unit, so a restart can report the interruption and `retry` only finishes
 *   the unfinished steps without writing a claim twice;
 * - undo only reverts the ownership written by one batch and is blocked, with
 *   a reason, when that record was edited/deleted/revoked after the claim.
 *
 * State lives in `<dataRoot>/legacy-claim.json` (schemaVersion 1). Previews
 * live in memory only with a 10 minute TTL. Every mutation is serialized.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const LEGACY_CLAIM_SCHEMA_VERSION = 1;
export const LEGACY_CLAIM_PREVIEW_TTL_MS = 10 * 60 * 1000;
export const LEGACY_CLAIM_EFFECTS = Object.freeze({
  ownershipOnly: true,
  authorizationGranted: false,
  audienceChanged: false,
  tasksChanged: false,
  autoInject: false,
});
export const LEGACY_CLAIM_SOURCE_IDS = Object.freeze(['H', 'F', 'B', 'C', 'continuity']);
export const LEGACY_CLAIM_STATE_FILE = 'legacy-claim.json';

const FISH_ID = /^fish_[a-f0-9]{16,32}$/;
const MAX_BATCHES = 200;
const MAX_OPERATIONS = 200;

const SOURCE_META = {
  H: { label: { zh: 'H 记忆', en: 'H memory' }, module: 'H' },
  F: { label: { zh: 'F 日记', en: 'F diary' }, module: 'F' },
  B: { label: { zh: 'B 睡眠与梦境', en: 'B sleep & dreams' }, module: 'B' },
  C: { label: { zh: 'C 旧 Agent 账本', en: 'C legacy agent ledger' }, module: 'C' },
  continuity: { label: { zh: '成长与连续性', en: 'Growth & continuity' }, module: 'continuity' },
};

const CONFLICT_REASONS = new Set([
  'already-owned', 'deleted', 'audience-revoked', 'not-verified', 'mixed-owner', 'record-changed', 'archived',
]);
const LOAD_FAILED_CODES = new Set([
  'f-diary-state-invalid', 'sleep-dream-state-invalid', 'sleep-dream-state-unreadable',
  'continuity-invalid', 'continuity-unreadable', 'legacy-claim-state-invalid',
  'h-memory-unavailable', 'h-memory-storage-unavailable', 'h-legacy-claim-read-failed',
  'c-mood-unavailable', 'invalid-json', 'incompatible-version', 'ledger-invalid',
  'ledger-unreadable', 'agents-unreadable',
]);
const CONFLICT_CLAIM_CODES = new Set([
  'already-owned', 'deleted', 'audience-revoked', 'not-verified', 'mixed-owner',
  'incomplete-ownership', 'target-workspace-exists', 'not-verified', 'read-only-unit-kind',
  'entry-not-found', 'workspace-not-found', 'unit-not-found', 'archived', 'target-exists', 'not-found',
  'owner-ledger-invalid',
]);
const UNDO_LIMITS = {
  F: {
    reversibleWhileUnchanged: true,
    blockedReasons: ['edited-after-claim', 'deleted-after-claim', 'revoked-after-claim', 'owner-changed', 'already-undone'],
    note: '仅当该条在认领后未被独立编辑、删除或撤权时可撤销；只还原本批写入的归属并追加撤销记录。',
  },
  B: {
    reversibleWhileUnchanged: true,
    blockedReasons: ['edited-after-claim', 'owner-changed', 'already-undone', 'not-found'],
    note: '仅当该工作区在认领后未被独立修改时可撤销；恢复为无主工作区，原会话与梦境内容保留。',
  },
  continuity: {
    reversibleWhileUnchanged: true,
    blockedReasons: ['edited-after-claim', 'owner-changed', 'already-undone', 'not-found'],
    note: '仅当该整个单元与连续性状态在认领后未被修改时可撤销；混合归属单元始终只读。',
  },
  H: {
    reversibleWhileUnchanged: true,
    blockedReasons: [
      'revised-after-claim', 'locked-after-claim', 'reinforced-after-claim', 'archived-after-claim',
      'deleted-after-claim', 'revoked-after-claim', 'owner-changed', 'ownership-not-from-claim', 'already-undone',
    ],
    note: '仅撤销本批写入的 h419_memory_ownership 归属行；认领后该记忆若被修订、锁定、加固、归档、删除或撤权则 blocked 并说明原因。',
  },
  C: {
    reversibleWhileUnchanged: true,
    blockedReasons: ['edited-after-claim', 'owner-changed', 'ownership-not-from-claim', 'already-undone'],
    note: '仅当复制到目标鱼的 c-agent-state.json 自认领后未被修改时才删除该副本；旧工作区原件与 c-user-mood.json 永不改动。',
  },
};

function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function clone(value) { return value === undefined ? undefined : JSON.parse(JSON.stringify(value)); }
function iso(ms) { return new Date(ms).toISOString(); }
function id(prefix) { return `${prefix}_${crypto.randomBytes(9).toString('hex')}`; }
function makeToken() { return crypto.randomBytes(24).toString('base64url'); }
function nowMsOf(now) {
  try {
    const value = typeof now === 'function' ? now() : Date.now();
    return Number.isFinite(value) ? Math.trunc(value) : Date.now();
  } catch { return Date.now(); }
}
function emptyState() {
  return {
    schemaVersion: LEGACY_CLAIM_SCHEMA_VERSION, revision: 0, updatedAt: null,
    deferred: [], operations: {}, batches: [], targetLocks: {},
  };
}
function validState(raw) {
  return isRecord(raw) && raw.schemaVersion === LEGACY_CLAIM_SCHEMA_VERSION
    && Number.isInteger(raw.revision) && raw.revision >= 0
    && Array.isArray(raw.deferred) && isRecord(raw.operations)
    && Array.isArray(raw.batches) && isRecord(raw.targetLocks);
}
function parseTimeFilter(value, field) {
  if (value === undefined || value === null || value === '') return { ok: true, value: null };
  const ms = typeof value === 'number' ? value : Date.parse(String(value));
  if (!Number.isFinite(ms)) return fail(`invalid-${field}`);
  return { ok: true, value: Math.trunc(ms) };
}
function unitSource(unitId) {
  if (typeof unitId !== 'string' || !unitId) return null;
  if (unitId.startsWith('continuity:')) return 'continuity';
  const prefix = unitId.split(':')[0];
  return ['H', 'F', 'B', 'C'].includes(prefix) ? prefix : null;
}
function textValue(value, max = 240) {
  return typeof value === 'string' ? (value.length > max ? value.slice(0, max) : value) : null;
}
function snippet(value, max = 120) {
  if (typeof value !== 'string') return '';
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}
function sameExpected(left, right) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}
function fieldMap(status, note) { return { status, note }; }

export function createLegacyClaimService({
  dataRoot,
  now = () => Date.now(),
  consoleViews = null,
  hMemory = null,
  fDiary = null,
  sleepDream = null,
  cMood = null,
  continuity = null,
} = {}) {
  if (typeof dataRoot !== 'string' || !dataRoot.trim()) throw new Error('createLegacyClaimService requires dataRoot');
  const statePath = path.resolve(dataRoot, LEGACY_CLAIM_STATE_FILE);
  const previews = new Map();
  const undoPreviews = new Map();
  let state = emptyState();
  let loadError = null;
  let interruptedNormalized = false;
  let tail = Promise.resolve();
  const clock = () => nowMsOf(now);

  try {
    if (fs.existsSync(statePath)) {
      const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      if (!validState(raw)) throw new Error('invalid legacy claim state');
      state = { ...emptyState(), ...raw, schemaVersion: LEGACY_CLAIM_SCHEMA_VERSION };
      for (const batch of state.batches) {
        if (isRecord(batch) && batch.status === 'applying') {
          // The process stopped in the middle of this batch. The per-item
          // statuses stay as persisted so retry can tell which steps finished.
          batch.status = 'interrupted';
          batch.interruptedAt = batch.interruptedAt ?? iso(clock());
          interruptedNormalized = true;
        }
      }
    }
  } catch { loadError = 'legacy-claim-state-invalid'; }

  function serialized(task) {
    const run = tail.then(task, task);
    tail = run.then(() => undefined, () => undefined);
    return run;
  }
  function stateFailure() { return loadError ? fail(loadError) : null; }
  function prunePreviews() {
    const currentMs = clock();
    for (const [previewId, preview] of previews) if (preview.expiresAtUtcMs <= currentMs) previews.delete(previewId);
    for (const [undoPreviewId, preview] of undoPreviews) if (preview.expiresAtUtcMs <= currentMs) undoPreviews.delete(undoPreviewId);
  }
  async function persist(next) {
    await fsp.mkdir(path.dirname(statePath), { recursive: true });
    const temp = `${statePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    try {
      await fsp.writeFile(temp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
      await fsp.rename(temp, statePath);
    } catch (error) {
      try { await fsp.rm(temp, { force: true }); } catch { /* best effort */ }
      throw error;
    }
  }
  async function commit(mutator) {
    const next = clone(state);
    mutator(next);
    next.schemaVersion = LEGACY_CLAIM_SCHEMA_VERSION;
    next.revision = state.revision + 1;
    next.updatedAt = iso(clock());
    await persist(next);
    state = next;
    interruptedNormalized = false;
    return next;
  }
  function operationRecord(operationId, method) {
    if (operationId === undefined || operationId === null || operationId === '') return { ok: true, key: null };
    if (typeof operationId !== 'string' || operationId.length > 200) return fail('invalid-operation-id');
    const saved = state.operations[operationId];
    if (!saved) return { ok: true, key: operationId };
    if (saved.method !== method) return fail('operation-id-conflict');
    return { ok: true, key: operationId, saved };
  }
  function storeOperation(next, operationId, method, result) {
    if (!operationId) return;
    next.operations[operationId] = { method, at: iso(clock()), result: clone(result) };
    const keys = Object.keys(next.operations);
    if (keys.length > MAX_OPERATIONS) {
      for (const key of keys.slice(0, keys.length - MAX_OPERATIONS)) delete next.operations[key];
    }
  }
  function pruneBatches(next) {
    while (next.batches.length > MAX_BATCHES) next.batches.shift();
  }

  // -----------------------------------------------------------------------
  // Source discovery adapters. Every one returns descriptors or a failure;
  // a missing dependency/method is "unsupported" rather than an exception.
  // -----------------------------------------------------------------------

  function sourceSupported(source) {
    if (source === 'F') {
      return Boolean(fDiary && typeof fDiary.ownerlessEntries === 'function'
        && typeof fDiary.claimOwnerless === 'function' && typeof fDiary.undoClaimOwnerless === 'function');
    }
    if (source === 'B') {
      return Boolean(sleepDream && typeof sleepDream.ownerlessWorkspaces === 'function'
        && typeof sleepDream.claimOwnerlessWorkspace === 'function' && typeof sleepDream.undoClaimOwnerlessWorkspace === 'function');
    }
    if (source === 'continuity') {
      return Boolean(continuity && typeof continuity.ownerlessUnits === 'function'
        && typeof continuity.claimOwnerlessUnit === 'function' && typeof continuity.undoClaimOwnerlessUnit === 'function');
    }
    if (source === 'H') {
      return Boolean(hMemory && typeof hMemory.ownerlessCandidates === 'function'
        && typeof hMemory.claimOwnerless === 'function' && typeof hMemory.undoClaimOwnerless === 'function');
    }
    if (source === 'C') {
      return Boolean(cMood && typeof cMood.legacyAgentView === 'function'
        && typeof cMood.claimLegacyAgent === 'function' && typeof cMood.undoClaimLegacyAgent === 'function');
    }
    return false;
  }
  function classifyFailure(code) {
    return LOAD_FAILED_CODES.has(code) ? 'load-failed' : 'unavailable';
  }

  async function catalogSnapshot() {
    if (!consoleViews || typeof consoleViews.catalog !== 'function') return fail('directory-unavailable');
    try {
      const catalog = await consoleViews.catalog();
      if (!catalog || catalog.ok !== true) return fail(catalog?.code ?? 'directory-unavailable');
      return { ok: true, catalog, directoryRevision: Number.isInteger(catalog.directoryRevision) ? catalog.directoryRevision : null };
    } catch { return fail('directory-unavailable'); }
  }
  async function catalogWorkspaceIds() {
    const snapshot = await catalogSnapshot();
    if (!snapshot.ok) return snapshot;
    const ids = new Set();
    for (const row of snapshot.catalog.individuals ?? []) if (typeof row?.workspaceId === 'string' && row.workspaceId) ids.add(row.workspaceId);
    for (const row of snapshot.catalog.channels ?? []) if (typeof row?.workspaceId === 'string' && row.workspaceId) ids.add(row.workspaceId);
    for (const row of snapshot.catalog.views ?? []) {
      const workspaceId = row?.target?.workspaceId ?? row?.targetState?.workspaceId;
      if (typeof workspaceId === 'string' && workspaceId) ids.add(workspaceId);
    }
    return { ok: true, workspaceIds: [...ids] };
  }

  function fTitle(entry) {
    const kind = entry.kind === 'reflection' ? '回顾' : '日记';
    const day = typeof entry.occurredAt === 'string' ? entry.occurredAt.slice(0, 10) : '';
    return `${kind}${day ? ` · ${day}` : ''}`;
  }
  async function discoverF({ workspaceId } = {}) {
    const res = await fDiary.ownerlessEntries({ ...(workspaceId ? { workspaceId } : {}) });
    if (!res || res.ok !== true) return { ok: false, code: res?.code ?? 'f-diary-unavailable' };
    const units = [];
    for (const item of Array.isArray(res.entries) ? res.entries : []) {
      const entry = item?.entry;
      if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id) continue;
      const workspace = entry.workspaceId;
      units.push({
        unitId: `F:${workspace}:${entry.id}`,
        source: 'F', module: 'F', unitKind: 'entry',
        workspaceId: workspace, sessionId: entry.sessionId ?? null,
        title: fTitle(entry), summary: snippet(entry.body, 140),
        oldTime: { field: entry.occurredAt ? 'occurredAt' : 'createdAt', value: entry.occurredAt ?? entry.createdAt ?? null },
        createdAt: entry.createdAt ?? null, updatedAt: entry.updatedAt ?? null,
        ownerId: null, ownerStatus: 'ownerless',
        claimable: item.claimable === true,
        reason: typeof item.reason === 'string' ? item.reason : null,
        expected: clone(item.expected),
        originalAudience: Array.isArray(entry.audience) ? [...entry.audience] : null,
        refIds: [entry.id], record: clone(entry),
      });
    }
    const owned = (Array.isArray(res.owned) ? res.owned : []).map((row) => ({
      unitId: `F:${row.workspaceId}:${row.id}`, source: 'F',
      workspaceId: row.workspaceId, sessionId: row.sessionId ?? null,
      ownerId: row.ownerId, revision: row.revision, digest: row.digest,
      audienceState: row.audienceState ?? null, revoked: row.revoked === true,
    }));
    return {
      ok: true, revision: res.revision ?? null,
      units, owned,
      deletedEntryIds: new Set(Array.isArray(res.deletedIds) ? res.deletedIds.filter((value) => typeof value === 'string') : []),
    };
  }

  async function discoverB({ workspaceId } = {}) {
    const res = await sleepDream.ownerlessWorkspaces({ ...(workspaceId ? { workspaceId } : {}) });
    if (!res || res.ok !== true) return { ok: false, code: res?.code ?? 'sleep-dream-unavailable' };
    const units = [];
    for (const row of Array.isArray(res.workspaces) ? res.workspaces : []) {
      if (!isRecord(row) || typeof row.workspaceId !== 'string') continue;
      const counts = row.counts ?? {};
      units.push({
        unitId: `B:${row.workspaceId}`,
        source: 'B', module: 'B', unitKind: 'workspace',
        workspaceId: row.workspaceId, sessionId: null,
        title: `睡眠与梦境 · ${row.workspaceId}`,
        summary: `会话 ${counts.sessions ?? 0} · 梦境 ${counts.dreams ?? 0} · 指令 ${counts.directives ?? 0} · 动作 ${counts.actions ?? 0}`,
        oldTime: { field: 'workspace.createdAtUtcMs', value: Number.isFinite(row.createdAtUtcMs) ? iso(row.createdAtUtcMs) : null },
        createdAt: Number.isFinite(row.createdAtUtcMs) ? iso(row.createdAtUtcMs) : null,
        updatedAt: Number.isFinite(row.updatedAtUtcMs) ? iso(row.updatedAtUtcMs) : null,
        ownerId: null, ownerStatus: 'ownerless',
        claimable: row.claimable === true,
        reason: typeof row.reason === 'string' ? row.reason : null,
        expected: clone(row.expected),
        originalAudience: ['owner'],
        refIds: [row.workspaceId],
        counts: { sessions: counts.sessions ?? 0, dreams: counts.dreams ?? 0, directives: counts.directives ?? 0, actions: counts.actions ?? 0 },
        record: {
          workspaceId: row.workspaceId, settings: clone(row.settings),
          sessions: clone(row.sessions ?? []), dreams: clone(row.dreams ?? []),
          directives: clone(row.directives ?? []), actions: clone(row.actions ?? []),
          revision: row.revision, createdAtUtcMs: row.createdAtUtcMs, updatedAtUtcMs: row.updatedAtUtcMs,
        },
      });
    }
    const owned = (Array.isArray(res.owned) ? res.owned : []).map((row) => ({
      unitId: `B:${row.workspaceId}`, source: 'B', workspaceId: row.workspaceId,
      ownerId: row.ownerId, revision: row.revision, digest: row.digest,
    }));
    return { ok: true, revision: res.revision ?? null, units, owned };
  }

  function continuityTitle(unitKind, record) {
    if (unitKind === 'snapshot') return textValue(record.title, 200) || '连续性快照';
    if (unitKind === 'baseline') return textValue(record.label, 200) || '连续性个体档案';
    return `${unitKind} ${textValue(record.id, 80) ?? ''}`.trim();
  }
  function continuitySummary(unitKind, record) {
    if (unitKind === 'snapshot') {
      const items = Array.isArray(record.items) ? record.items.length : 0;
      return `快照 · ${items} 项 · ${record.status ?? ''}`.trim();
    }
    if (unitKind === 'baseline') {
      const items = Array.isArray(record.items) ? record.items.length : 0;
      return `基线 v${record.version ?? '?'} · ${items} 项 · ${record.status ?? ''}`.trim();
    }
    return '只读旧记录（不作为可认领单元）';
  }
  function continuityAudience(record) {
    const audiences = new Set();
    if (Array.isArray(record?.audience)) for (const value of record.audience) if (typeof value === 'string') audiences.add(value);
    for (const entry of Array.isArray(record?.items) ? record.items : []) {
      const target = isRecord(entry?.item) ? entry.item : entry;
      if (Array.isArray(target?.audience)) for (const value of target.audience) if (typeof value === 'string') audiences.add(value);
    }
    return audiences.size > 0 ? [...audiences] : null;
  }
  async function discoverContinuity({ workspaceId } = {}) {
    const res = await continuity.ownerlessUnits({ ...(workspaceId ? { workspaceId } : {}) });
    if (!res || res.ok !== true) return { ok: false, code: res?.code ?? 'continuity-unavailable' };
    const units = [];
    for (const row of Array.isArray(res.units) ? res.units : []) {
      if (!isRecord(row) || typeof row.unitId !== 'string' || !row.unitId || typeof row.unitKind !== 'string') continue;
      const record = isRecord(row.record) ? row.record : {};
      const claimable = row.claimable === true;
      units.push({
        unitId: `continuity:${row.unitKind}:${row.unitId}`,
        source: 'continuity', module: 'continuity', unitKind: row.unitKind,
        workspaceId: row.workspaceId ?? null, sessionId: null,
        title: continuityTitle(row.unitKind, record),
        summary: continuitySummary(row.unitKind, record),
        oldTime: { field: 'createdAt', value: record.createdAt ?? null },
        createdAt: record.createdAt ?? null, updatedAt: record.updatedAt ?? null,
        ownerId: row.ownerId ?? null,
        ownerStatus: claimable ? 'ownerless' : row.reason === 'mixed-owner' ? 'mixed'
          : row.reason === 'incomplete-ownership' ? 'incomplete' : 'read-only',
        claimable, reason: typeof row.reason === 'string' ? row.reason : null,
        expected: clone(row.expected),
        originalAudience: continuityAudience(record),
        refIds: [row.unitId], record: clone(record),
      });
    }
    const owned = (Array.isArray(res.owned) ? res.owned : []).map((row) => ({
      unitId: `continuity:${row.unitKind}:${row.unitId}`, source: 'continuity',
      workspaceId: row.workspaceId ?? null, ownerId: row.ownerId,
      revision: row.revision ?? null, digest: row.digest, stateRevision: row.stateRevision,
    }));
    return { ok: true, revision: res.revision ?? null, units, owned };
  }

  // H and C are phase-two sources. The contracts are intentionally narrow so
  // the phase-two services can implement them without touching this file:
  //   hMemory.ownerlessCandidates({workspaceId?}) -> {ok, items:[{id, unitId?,
  //     workspaceId?, expected, claimable?, reason?, title?, summary?, oldTime?,
  //     createdAt?, updatedAt?, audience?, record?, fieldMapping?}], owned?}
  //   hMemory.claimOwnerless({workspaceId, ownerId, ids:[id], expected:{[id]: expected}, actor, batchId})
  //   hMemory.undoClaimOwnerless({workspaceId, ownerId, ids:[id], expected:{[id]: expected}, batchId, actor})
  //   cMood.legacyAgentView({workspaceId}) -> {ok, unit|..., expected, claimable?, reason?, title?, summary?, createdAt?, updatedAt?}
  //   cMood.claimLegacyAgent({workspaceId, ownerId, expected, actor, batchId})
  //   cMood.undoClaimLegacyAgent({workspaceId, ownerId, expected, batchId, actor})
  async function discoverH({ workspaceId } = {}) {
    const res = await hMemory.ownerlessCandidates({ ...(workspaceId ? { workspaceId } : {}) });
    if (!res || res.ok !== true) return { ok: false, code: res?.code ?? 'h-memory-unavailable' };
    const rawItems = Array.isArray(res.items) ? res.items : Array.isArray(res.candidates) ? res.candidates : [];
    const units = [];
    for (const raw of rawItems) {
      if (!isRecord(raw)) continue;
      const memoryId = textValue(raw.id ?? raw.memoryId, 200);
      const ws = raw.workspaceId ?? workspaceId ?? null;
      if (!memoryId) continue;
      const unitId = typeof raw.unitId === 'string' && raw.unitId ? raw.unitId : `H:${ws ?? ''}:${memoryId}`;
      units.push({
        unitId, source: 'H', module: 'H', unitKind: raw.unitKind ?? 'memory',
        workspaceId: ws, sessionId: raw.sessionId ?? null,
        title: textValue(raw.title, 200) || `H 记忆 ${memoryId}`,
        summary: textValue(raw.summary, 200) || snippet(raw.text ?? raw.content ?? '', 140),
        oldTime: raw.oldTime ?? { field: 'createdAt', value: raw.createdAt ?? null },
        createdAt: raw.createdAt ?? null, updatedAt: raw.updatedAt ?? null,
        ownerId: null, ownerStatus: 'ownerless',
        claimable: raw.claimable !== false,
        reason: raw.claimable === false ? (raw.reason ?? 'not-claimable') : null,
        expected: clone(raw.expected ?? { revisionToken: raw.revisionToken ?? null, contentHash: raw.contentHash ?? null }),
        originalAudience: Array.isArray(raw.audience) ? [...raw.audience]
          : Array.isArray(raw.originalAudience) ? [...raw.originalAudience] : null,
        refIds: [memoryId], record: clone(raw.record ?? raw),
        ...(isRecord(raw.fieldMapping) ? { sourceFieldMapping: clone(raw.fieldMapping) } : {}),
      });
    }
    const owned = (Array.isArray(res.owned) ? res.owned : []).map((raw) => ({
      unitId: raw.unitId ?? `H:${raw.workspaceId ?? workspaceId ?? ''}:${raw.id ?? raw.memoryId}`,
      source: 'H', workspaceId: raw.workspaceId ?? workspaceId ?? null,
      ownerId: raw.ownerId, revision: raw.revision ?? raw.revisionToken ?? null, digest: raw.digest ?? raw.contentHash ?? null,
      audienceState: raw.audienceState ?? null, revoked: raw.revoked === true,
      deleted: raw.deleted === true, claimBatchId: raw.claimBatchId ?? null,
      locked: raw.locked === true, archived: raw.archived === true,
      activeReinforcements: Number.isFinite(raw.activeReinforcements) ? raw.activeReinforcements : null,
    }));
    return { ok: true, revision: res.revision ?? null, units, owned };
  }
  async function discoverC({ workspaceId } = {}) {
    let workspaceIds;
    if (workspaceId) workspaceIds = [workspaceId];
    else {
      const listed = await catalogWorkspaceIds();
      if (!listed.ok) return { ok: false, code: listed.code };
      workspaceIds = listed.workspaceIds;
    }
    const units = [];
    const owned = [];
    for (const ws of workspaceIds) {
      const res = await cMood.legacyAgentView({ workspaceId: ws });
      if (!res || res.ok !== true) {
        if (res && (res.code === 'legacy-agent-missing' || res.status === 'missing' || res.code === 'missing')) continue;
        return { ok: false, code: res?.code ?? 'c-mood-unavailable' };
      }
      if (res.claimable === false && res.reason === 'already-owned') {
        owned.push({
          unitId: `C:${ws}`, source: 'C', workspaceId: ws,
          ownerId: res.ownerId ?? null,
          revision: res.owned?.revision ?? res.expected?.revision ?? res.revision ?? null,
          digest: res.owned?.digest ?? res.expected?.digest ?? res.digest ?? null,
        });
        continue;
      }
      const raw = isRecord(res.unit) ? res.unit : res;
      units.push({
        unitId: `C:${ws}`, source: 'C', module: 'C', unitKind: 'legacy-agent-ledger',
        workspaceId: ws, sessionId: null,
        title: textValue(raw.title, 200) || `C 旧 Agent 账本 · ${ws}`,
        summary: textValue(raw.summary ?? res.summary, 200) || '整本旧 Agent 账本（不含用户共享心情账本）',
        oldTime: raw.oldTime ?? { field: 'createdAt', value: raw.createdAt ?? null },
        createdAt: raw.createdAt ?? null, updatedAt: raw.updatedAt ?? null,
        ownerId: null, ownerStatus: 'ownerless',
        claimable: res.claimable !== false,
        reason: res.claimable === false ? (res.reason ?? 'not-claimable') : null,
        expected: clone(res.expected ?? raw.expected ?? {}),
        originalAudience: null, refIds: [ws], record: clone(isRecord(raw.record) ? raw.record : raw),
        ...(isRecord(res.fieldMapping) ? { sourceFieldMapping: clone(res.fieldMapping) } : {}),
      });
    }
    return { ok: true, revision: null, units, owned };
  }

  async function discoverSource(source, options = {}) {
    if (!sourceSupported(source)) return { ok: false, code: 'source-unsupported', unsupported: true };
    try {
      if (source === 'F') return await discoverF(options);
      if (source === 'B') return await discoverB(options);
      if (source === 'continuity') return await discoverContinuity(options);
      if (source === 'H') return await discoverH(options);
      if (source === 'C') return await discoverC(options);
    } catch { return { ok: false, code: 'source-scan-failed' }; }
    return { ok: false, code: 'source-unsupported', unsupported: true };
  }
  async function scanSources({ workspaceId, sources } = {}) {
    const wanted = Array.isArray(sources) && sources.length > 0 ? sources : [...LEGACY_CLAIM_SOURCE_IDS];
    const results = [];
    for (const source of wanted) {
      if (!LEGACY_CLAIM_SOURCE_IDS.includes(source)) continue;
      const disc = await discoverSource(source, { workspaceId });
      results.push({ source, disc });
    }
    return results;
  }
  function lookupUnit(disc, source, unitId) {
    if (!disc || disc.ok !== true) return { kind: 'unavailable' };
    const unit = disc.units.find((item) => item.unitId === unitId);
    if (unit) return { kind: 'unit', unit };
    const owned = disc.owned.find((item) => item.unitId === unitId);
    if (owned) return { kind: 'owned', owned };
    if (source === 'F') {
      const entryId = unitId.split(':').pop();
      if (disc.deletedEntryIds?.has(entryId)) return { kind: 'deleted' };
    }
    return { kind: 'missing' };
  }

  // -----------------------------------------------------------------------
  // Field / time / effect declarations.
  // -----------------------------------------------------------------------
  function fieldMappingFor(unit) {
    if (unit.source === 'F') {
      return {
        id: fieldMap('preserved', '旧 ID 保留'),
        body: fieldMap('preserved', '日记正文原样保留'),
        occurredAt: fieldMap('preserved', '原事件时间保留，不用认领时间替换'),
        createdAt: fieldMap('preserved', '原创建时间保留'),
        updatedAt: fieldMap('preserved', '原更新时间保留'),
        audience: fieldMap('preserved', '原受众保留，不扩大'),
        source: fieldMap('preserved', '原来源保留'),
        workspaceId: fieldMap('preserved', '原工作区保留'),
        sessionId: fieldMap('preserved', '原会话保留'),
        ownerId: fieldMap('converted', '仅归属从无主变为目标鱼'),
        revision: fieldMap('converted', '仅追加归属变更历史'),
        origin: fieldMap('missing', '本地 F 记录没有该字段，不编造'),
        ts: fieldMap('missing', '本地 F 记录没有该字段，不编造'),
        who: fieldMap('missing', '本地 F 记录没有该字段，不把作者推断为 who'),
        kind: fieldMap('missing', '不把本地 F 类型转换成 H 记忆分类'),
        weight: fieldMap('missing', '本地 F 记录没有该字段'),
        heat: fieldMap('missing', '本地 F 记录没有该字段'),
        boosts: fieldMap('missing', '本地 F 记录没有该字段'),
        emotion: fieldMap('missing', '本地 F 记录没有该字段'),
        pinned: fieldMap('missing', '本地 F 记录没有该字段；认领不产生锁定'),
      };
    }
    if (unit.source === 'B') {
      return {
        workspaceId: fieldMap('preserved', '工作区 ID 保留'),
        sessions: fieldMap('preserved', '原会话记录保留'),
        dreams: fieldMap('preserved', '原梦境记录保留'),
        directives: fieldMap('preserved', '原指令记录保留'),
        actions: fieldMap('preserved', '原动作记录保留（仅追加归属字段）'),
        settings: fieldMap('preserved', '原设置保留'),
        createdAtUtcMs: fieldMap('preserved', '原创建时间保留'),
        updatedAtUtcMs: fieldMap('preserved', '原更新时间保留'),
        ownerId: fieldMap('converted', '仅归属从无主变为目标鱼（工作区及动作归属字段）'),
        revision: fieldMap('converted', '仅追加归属变更历史'),
        origin: fieldMap('missing', '本地 B 记录没有该字段，不编造'),
        ts: fieldMap('missing', '本地 B 记录没有该字段，不编造'),
        createdAt: fieldMap('preserved', 'workspace.createdAtUtcMs 原值保留'),
        who: fieldMap('missing', '本地 B 记录没有该字段，不编造人物'),
        kind: fieldMap('missing', '不把 B 记录类型转换成 H 记忆分类'),
        weight: fieldMap('missing', '本地 B 记录没有该字段'),
        heat: fieldMap('missing', '本地 B 记录没有该字段'),
        boosts: fieldMap('missing', '本地 B 记录没有该字段'),
        emotion: fieldMap('missing', '本地 B 记录没有该字段'),
        pinned: fieldMap('missing', '本地 B 记录没有该字段；认领不产生锁定'),
      };
    }
    if (unit.source === 'continuity') {
      return {
        id: fieldMap('preserved', '旧基线/快照 ID 保留'),
        createdAt: fieldMap('preserved', '原创建时间保留'),
        updatedAt: fieldMap('preserved', '原更新时间保留'),
        audience: fieldMap('preserved', '原受众保留，不扩大'),
        items: fieldMap('preserved', '条目原值、原时间与版本保留'),
        source: fieldMap('preserved', '原来源引用保留'),
        personaOwnerId: fieldMap('converted', '仅归属从无主变为目标鱼'),
        origin: fieldMap('missing', '本地连续性记录没有该字段，不编造'),
        ts: fieldMap('missing', '本地连续性记录没有该字段，不编造'),
        who: fieldMap('missing', '本地连续性记录没有该字段，不把 subject 推断为 who'),
        kind: fieldMap('missing', '不把连续性分组转换成 H 记忆分类'),
        weight: fieldMap('missing', '本地连续性记录没有该字段'),
        heat: fieldMap('missing', '本地连续性记录没有该字段'),
        boosts: fieldMap('missing', '本地连续性记录没有该字段'),
        emotion: fieldMap('missing', '本地连续性记录没有该字段'),
        pinned: fieldMap('missing', '本地连续性记录没有该字段；认领不产生锁定'),
      };
    }
    if (unit.sourceFieldMapping) return unit.sourceFieldMapping;
    return {
      ownerId: fieldMap('converted', '仅归属变为目标鱼'),
      origin: fieldMap('missing', '该来源未提供字段对照，不编造'),
      ts: fieldMap('missing', '该来源未提供字段对照，不编造'),
      who: fieldMap('missing', '该来源未提供字段对照，不编造人物'),
      weight: fieldMap('missing', '该来源未提供字段对照，不编造'),
      heat: fieldMap('missing', '该来源未提供字段对照，不编造'),
      boosts: fieldMap('missing', '该来源未提供字段对照，不编造'),
      emotion: fieldMap('missing', '该来源未提供字段对照，不编造'),
      pinned: fieldMap('missing', '该来源未提供字段对照，不编造'),
    };
  }
  function timeMappingFor(unit) {
    const fields = unit.source === 'F' ? ['occurredAt', 'createdAt', 'updatedAt']
      : unit.source === 'continuity' ? ['createdAt', 'updatedAt', 'items[].occurredAt', 'timeline[].at']
        : unit.source === 'B' ? ['workspace.createdAtUtcMs', 'sessions[].startedAtUtcMs', 'dreams[].atUtcMs', 'dreams[].createdAtUtcMs', 'directives[].createdAtUtcMs']
          : ['createdAt', 'updatedAt'];
    return {
      claimTimeIsNotEventTime: true,
      eventTimeFields: fields,
      claimTimeField: 'legacy-claim.json batches[].items[].claimedAt',
      note: '认领时间只写入批次记录，不写入事件时间、创建时间或原始时间字段',
    };
  }
  function undoLimitsFor(source) { return clone(UNDO_LIMITS[source] ?? UNDO_LIMITS.H); }

  function publicUnit(unit, deferredMap) {
    const deferred = deferredMap.get(unit.unitId) ?? null;
    return {
      unitId: unit.unitId, source: unit.source, module: unit.module, unitKind: unit.unitKind,
      workspaceId: unit.workspaceId, sessionId: unit.sessionId,
      title: unit.title, summary: unit.summary,
      oldTime: clone(unit.oldTime ?? null),
      createdAt: unit.createdAt ?? null, updatedAt: unit.updatedAt ?? null,
      ownerId: unit.ownerId ?? null, ownerStatus: unit.ownerStatus,
      claimable: unit.claimable, reason: unit.reason,
      originalAudience: clone(unit.originalAudience ?? null),
      refIds: clone(unit.refIds ?? []),
      expected: clone(unit.expected ?? null),
      deferred: Boolean(deferred),
      ...(deferred ? { deferredAt: deferred.at, deferredTarget: deferred.target ?? null } : {}),
      effects: clone(LEGACY_CLAIM_EFFECTS),
    };
  }

  // -----------------------------------------------------------------------
  // Target resolution. The Host catalog is the source of truth for the fish,
  // its archive state and the channel binding generation.
  // -----------------------------------------------------------------------
  async function resolveTarget(rawTarget) {
    if (!isRecord(rawTarget)) return fail('target-required');
    const ownerId = typeof rawTarget.individualId === 'string' ? rawTarget.individualId
      : typeof rawTarget.ownerId === 'string' ? rawTarget.ownerId : '';
    if (!FISH_ID.test(ownerId)) return fail('invalid-target');
    let workspaceId = typeof rawTarget.workspaceId === 'string' && rawTarget.workspaceId ? rawTarget.workspaceId : null;
    let sessionId = typeof rawTarget.sessionId === 'string' && rawTarget.sessionId ? rawTarget.sessionId : null;
    const channelKey = typeof rawTarget.channelKey === 'string' && rawTarget.channelKey ? rawTarget.channelKey : null;
    if (channelKey && !workspaceId) {
      const [ws, session] = channelKey.split('|');
      if (ws) workspaceId = ws;
      if (session !== undefined && !sessionId) sessionId = session || null;
    }
    const snapshot = await catalogSnapshot();
    if (!snapshot.ok) return snapshot;
    const catalog = snapshot.catalog;
    const individual = (catalog.individuals ?? []).find((row) => row?.individualId === ownerId) ?? null;
    if (!individual) return fail('individual-missing');
    if (individual.status === 'archived') return fail('individual-archived');
    let channel = null;
    if (sessionId || channelKey) {
      if (workspaceId && sessionId) {
        const key = `${workspaceId}|${sessionId}`;
        channel = (catalog.channels ?? []).find((row) => `${row.workspaceId}|${row.sessionId ?? ''}` === key) ?? null;
      } else if (channelKey) {
        channel = (catalog.channels ?? []).find((row) => `${row.workspaceId}|${row.sessionId ?? ''}` === channelKey) ?? null;
      } else {
        const matches = (catalog.channels ?? []).filter((row) => row.sessionId === sessionId);
        channel = matches.length === 1 ? matches[0] : null;
      }
      if (!channel) return fail('channel-not-found');
      if (channel.status !== 'active' || channel.individualId !== ownerId) return fail('binding-changed');
      if (typeof rawTarget.channelKey === 'string' && rawTarget.channelKey
        && `${channel.workspaceId}|${channel.sessionId ?? ''}` !== rawTarget.channelKey) return fail('binding-changed');
      if (typeof rawTarget.channelId === 'string' && rawTarget.channelId
        && channel.channelId !== rawTarget.channelId) return fail('binding-changed');
      if (rawTarget.channelRevision !== undefined && rawTarget.channelRevision !== null
        && rawTarget.channelRevision !== channel.revision) return fail('binding-changed');
    }
    return {
      ok: true, directoryRevision: snapshot.directoryRevision,
      target: {
        individualId: ownerId, label: individual.label ?? null, status: individual.status ?? 'active',
        workspaceId: channel?.workspaceId ?? workspaceId ?? null,
        sessionId: channel?.sessionId ?? sessionId ?? null,
        channelKey: channel ? `${channel.workspaceId}|${channel.sessionId ?? ''}` : channelKey,
        channelId: channel?.channelId ?? null,
        channelRevision: channel?.revision ?? rawTarget.channelRevision ?? null,
        hasChannel: Boolean(channel),
      },
    };
  }

  function targetConflictFor(unit, disc, target) {
    if (unit.source === 'B') {
      return disc.owned.some((row) => row.workspaceId === unit.workspaceId && row.ownerId === target.individualId)
        ? 'target-workspace-exists' : null;
    }
    return null;
  }

  function itemFromUnit(unit, target, disc) {
    let claimable = unit.claimable === true;
    let reason = unit.reason ?? null;
    let ownerId = unit.ownerId ?? null;
    if (claimable) {
      const conflict = targetConflictFor(unit, disc, target);
      if (conflict) { claimable = false; reason = conflict; }
    }
    const status = claimable ? 'claimable' : CONFLICT_REASONS.has(reason) ? 'conflict' : 'skip';
    return {
      unitId: unit.unitId, source: unit.source, module: unit.module, unitKind: unit.unitKind,
      workspaceId: unit.workspaceId, sessionId: unit.sessionId,
      title: unit.title, summary: unit.summary, oldTime: clone(unit.oldTime ?? null),
      createdAt: unit.createdAt ?? null, updatedAt: unit.updatedAt ?? null,
      claimable, status, reason, requiresRepreview: false,
      ownerId, ownerStatus: unit.ownerStatus,
      expected: clone(unit.expected ?? null),
      refIds: clone(unit.refIds ?? []),
      target: { individualId: target.individualId },
      originalAudience: clone(unit.originalAudience ?? null),
      effects: clone(LEGACY_CLAIM_EFFECTS),
      fieldMapping: fieldMappingFor(unit),
      timeMapping: timeMappingFor(unit),
      undoLimits: undoLimitsFor(unit.source),
    };
  }
  function conflictItem(unitId, reason, extra = {}) {
    const source = unitSource(unitId);
    return {
      unitId, source, module: SOURCE_META[source]?.module ?? null,
      claimable: false, status: CONFLICT_REASONS.has(reason) ? 'conflict' : 'skip',
      reason, requiresRepreview: false, expected: null,
      effects: clone(LEGACY_CLAIM_EFFECTS), ...extra,
    };
  }
  function itemForLookup(unitId, source, lookup, target, disc) {
    if (lookup.kind === 'unit') return itemFromUnit(lookup.unit, target, disc);
    if (lookup.kind === 'owned') {
      if (lookup.owned.deleted === true) {
        return {
          ...conflictItem(unitId, 'deleted', { currentOwnerId: lookup.owned.ownerId ?? null }),
          source, module: SOURCE_META[source]?.module ?? null,
          workspaceId: lookup.owned.workspaceId ?? null,
          expected: null,
        };
      }
      return {
        ...conflictItem(unitId, 'already-owned', { currentOwnerId: lookup.owned.ownerId ?? null }),
        source, module: SOURCE_META[source]?.module ?? null,
        workspaceId: lookup.owned.workspaceId ?? null,
        expected: null,
      };
    }
    if (lookup.kind === 'deleted') return conflictItem(unitId, 'deleted', { source, module: SOURCE_META[source]?.module ?? null });
    if (lookup.kind === 'unavailable') return conflictItem(unitId, 'source-unavailable', { source, module: SOURCE_META[source]?.module ?? null });
    return conflictItem(unitId, 'not-found', { source, module: SOURCE_META[source]?.module ?? null });
  }

  // -----------------------------------------------------------------------
  // Public API.
  // -----------------------------------------------------------------------

  async function sources(input = {}) {
    const bad = stateFailure(); if (bad) return bad;
    if (!isRecord(input)) return fail('invalid-input');
    let workspaceId = null;
    if (input.workspaceId !== undefined && input.workspaceId !== null) {
      if (typeof input.workspaceId !== 'string' || !input.workspaceId.trim()) return fail('workspace-required');
      workspaceId = input.workspaceId.trim();
    }
    const results = await scanSources({ workspaceId });
    const rows = results.map(({ source, disc }) => {
      const meta = SOURCE_META[source];
      if (!disc.ok) {
        if (disc.unsupported) {
          return { source, ...meta, state: 'unsupported', code: 'source-unsupported', count: 0, message: '暂不支持' };
        }
        return { source, ...meta, state: classifyFailure(disc.code), code: disc.code ?? null, count: 0, message: null };
      }
      const claimableCount = disc.units.filter((unit) => unit.claimable).length;
      return {
        source, ...meta,
        state: disc.units.length > 0 ? 'available' : 'no-ownerless',
        code: null,
        count: disc.units.length,
        claimableCount,
        message: disc.units.length > 0 ? null : '没有待确认资料',
      };
    });
    return { ok: true, revision: state.revision, scannedAtUtcMs: clock(), workspaceId, sources: rows };
  }

  async function candidates(input = {}) {
    const bad = stateFailure(); if (bad) return bad;
    if (!isRecord(input)) return fail('invalid-input');
    let workspaceId = null;
    if (input.workspaceId !== undefined && input.workspaceId !== null) {
      if (typeof input.workspaceId !== 'string' || !input.workspaceId.trim()) return fail('workspace-required');
      workspaceId = input.workspaceId.trim();
    }
    let wantedSources = null;
    if (input.source !== undefined && input.source !== null && input.source !== '') {
      if (typeof input.source !== 'string' || !LEGACY_CLAIM_SOURCE_IDS.includes(input.source)) return fail('invalid-source');
      wantedSources = [input.source];
    }
    if (input.module !== undefined && input.module !== null && input.module !== '') {
      const moduleId = input.module === 'continuity' ? 'continuity' : input.module;
      if (!['H', 'F', 'B', 'C', 'continuity'].includes(moduleId)) return fail('invalid-module');
      if (wantedSources && wantedSources[0] !== moduleId) return fail('invalid-module');
      wantedSources = [moduleId];
    }
    const from = parseTimeFilter(input.oldTimeFrom, 'old-time-from');
    if (!from.ok) return from;
    const to = parseTimeFilter(input.oldTimeTo, 'old-time-to');
    if (!to.ok) return to;
    let ownerStatuses = null;
    if (input.ownerStatus !== undefined && input.ownerStatus !== null && input.ownerStatus !== '' && input.ownerStatus !== 'all') {
      const raw = Array.isArray(input.ownerStatus) ? input.ownerStatus : [input.ownerStatus];
      if (raw.some((value) => typeof value !== 'string' || !['ownerless', 'mixed', 'incomplete', 'read-only'].includes(value))) {
        return fail('invalid-owner-status');
      }
      ownerStatuses = raw;
    }
    const results = await scanSources({ workspaceId, sources: wantedSources ?? undefined });
    const deferredMap = new Map(state.deferred.map((entry) => [entry.unitId, entry]));
    const rows = [];
    const sourceStates = [];
    for (const { source, disc } of results) {
      if (!disc.ok) {
        sourceStates.push({ source, state: disc.unsupported ? 'unsupported' : classifyFailure(disc.code), code: disc.code });
        continue;
      }
      sourceStates.push({ source, state: disc.units.length > 0 ? 'available' : 'no-ownerless', count: disc.units.length });
      for (const unit of disc.units) {
        if (ownerStatuses && !ownerStatuses.includes(unit.ownerStatus)) continue;
        if (from.value !== null || to.value !== null) {
          const value = Number.isFinite(unit.oldTime?.value) ? unit.oldTime.value : Date.parse(unit.oldTime?.value ?? '');
          if (!Number.isFinite(value)) continue;
          if (from.value !== null && value < from.value) continue;
          if (to.value !== null && value > to.value) continue;
        }
        const row = publicUnit(unit, deferredMap);
        if (source === 'B') row.counts = clone(unit.counts ?? null);
        rows.push(row);
      }
    }
    return {
      ok: true, revision: state.revision, scannedAtUtcMs: clock(),
      filters: { source: wantedSources?.[0] ?? null, workspaceId, oldTimeFrom: from.value, oldTimeTo: to.value, ownerStatus: ownerStatuses },
      sources: sourceStates,
      candidates: rows,
      deferred: clone(state.deferred),
    };
  }

  async function detail(input = {}) {
    const bad = stateFailure(); if (bad) return bad;
    if (!isRecord(input) || typeof input.unitId !== 'string' || !input.unitId) return fail('unit-id-required');
    const unitId = input.unitId;
    const source = unitSource(unitId);
    if (!source) return fail('unit-not-found');
    if (!sourceSupported(source)) return fail('source-unsupported', { source, message: '暂不支持' });
    const disc = await discoverSource(source);
    if (!disc.ok) return fail(disc.code, { source });
    const lookup = lookupUnit(disc, source, unitId);
    const deferredMap = new Map(state.deferred.map((entry) => [entry.unitId, entry]));
    if (lookup.kind === 'unit') {
      const unit = lookup.unit;
      return {
        ok: true, unit: publicUnit(unit, deferredMap),
        detail: {
          record: clone(unit.record ?? null),
          body: source === 'F' ? (unit.record?.body ?? null) : null,
          fieldMapping: fieldMappingFor(unit),
          timeMapping: timeMappingFor(unit),
          originalAudience: clone(unit.originalAudience ?? null),
          ownerStatus: unit.ownerStatus, claimable: unit.claimable, reason: unit.reason,
          expected: clone(unit.expected ?? null),
          effects: clone(LEGACY_CLAIM_EFFECTS),
          undoLimits: undoLimitsFor(source),
          ...(unit.counts ? { counts: clone(unit.counts) } : {}),
        },
      };
    }
    if (lookup.kind === 'owned') return fail('already-owned', { unitId, ownerId: lookup.owned.ownerId ?? null });
    if (lookup.kind === 'deleted') return fail('deleted', { unitId });
    return fail('unit-not-found', { unitId });
  }

  function normalizePreviewExpected(rawExpected, unitIds) {
    if (rawExpected === undefined || rawExpected === null) return { ok: true, map: null };
    if (Array.isArray(rawExpected)) {
      const map = {};
      for (const item of rawExpected) {
        if (isRecord(item) && typeof item.unitId === 'string' && item.expected !== undefined) map[item.unitId] = item.expected;
        else if (isRecord(item) && typeof item.unitId === 'string') { const { unitId: _unitId, ...rest } = item; map[item.unitId] = rest; }
      }
      return { ok: true, map };
    }
    if (!isRecord(rawExpected)) return fail('invalid-expected');
    return { ok: true, map: rawExpected };
  }

  async function preview(input = {}) {
    const bad = stateFailure(); if (bad) return bad;
    if (!isRecord(input)) return fail('invalid-input');
    prunePreviews();
    const rawUnits = input.units ?? input.unitIds;
    if (!Array.isArray(rawUnits) || rawUnits.length === 0) return fail('units-required');
    const unitIds = [];
    for (const raw of rawUnits) {
      if (typeof raw !== 'string' || !raw || raw.length > 400) return fail('invalid-unit');
      if (!unitSource(raw)) return fail('invalid-unit', { unitId: raw });
      if (!unitIds.includes(raw)) unitIds.push(raw);
    }
    const expectedInput = normalizePreviewExpected(input.expected, unitIds);
    if (!expectedInput.ok) return expectedInput;
    const resolved = await resolveTarget(input.target);
    if (!resolved.ok) return resolved;
    const { target, directoryRevision } = resolved;
    const results = await scanSources({});
    const bySource = new Map(results.map(({ source, disc }) => [source, disc]));
    const requested = [...new Set(unitIds.map((unitId) => unitSource(unitId)))];
    for (const source of requested) {
      const disc = bySource.get(source);
      if (!disc) continue;
      if (!disc.ok && !disc.unsupported) return fail(disc.code, { source });
    }
    const items = [];
    for (const unitId of unitIds) {
      const source = unitSource(unitId);
      const disc = bySource.get(source);
      if (!disc || !disc.ok) {
        items.push(conflictItem(unitId, disc?.unsupported ? 'source-unsupported' : 'source-unavailable', {
          source, module: SOURCE_META[source]?.module ?? null,
        }));
        continue;
      }
      const lookup = lookupUnit(disc, source, unitId);
      const item = itemForLookup(unitId, source, lookup, target, disc);
      if (item.claimable && expectedInput.map && Object.prototype.hasOwnProperty.call(expectedInput.map, unitId)
        && !sameExpected(expectedInput.map[unitId], item.expected)) {
        item.claimable = false;
        item.status = 'conflict';
        item.reason = 'record-changed';
        item.requiresRepreview = true;
      }
      items.push(item);
    }
    const claimableItems = items.filter((item) => item.claimable);
    const expiresAtUtcMs = clock() + LEGACY_CLAIM_PREVIEW_TTL_MS;
    const previewId = id('lcp');
    const confirmationToken = makeToken();
    previews.set(previewId, {
      previewId, confirmationToken, createdAtUtcMs: clock(), expiresAtUtcMs,
      directoryRevision, target: clone(target),
      items: items.map((item) => ({ unitId: item.unitId, source: item.source, claimable: item.claimable, reason: item.reason, expected: clone(item.expected), status: item.status })),
    });
    return {
      ok: true, previewId, confirmationToken, expiresAtUtcMs, expiresAtIso: iso(expiresAtUtcMs),
      directoryRevision, target: clone(target),
      applyAllowed: claimableItems.length > 0,
      claimableCount: claimableItems.length,
      conflictCount: items.filter((item) => item.status === 'conflict').length,
      skipCount: items.filter((item) => item.status === 'skip').length,
      items,
      effects: clone(LEGACY_CLAIM_EFFECTS),
      undoLimits: requested.length === 1 ? undoLimitsFor(requested[0]) : null,
      preview: {
        target: clone(target), directoryRevision,
        units: items.map((item) => ({
          unitId: item.unitId, source: item.source, claimable: item.claimable, status: item.status, reason: item.reason,
          originalAudience: clone(item.originalAudience ?? null),
          fieldMapping: item.fieldMapping ? clone(item.fieldMapping) : null,
          timeMapping: item.timeMapping ? clone(item.timeMapping) : null,
          undoLimits: item.undoLimits ? clone(item.undoLimits) : undoLimitsFor(item.source ?? 'H'),
        })),
      },
    };
  }

  function normalizeSourceAfter(source, unitId, result) {
    if (source === 'F') {
      const row = (Array.isArray(result?.entries) ? result.entries : []).find((entry) => entry && entry.id === unitId.split(':').pop()) ?? (Array.isArray(result?.entries) ? result.entries[0] : null);
      return row ? { revision: row.revision, digest: row.digest } : null;
    }
    if (source === 'B') {
      return result?.expected && Number.isInteger(result.expected.revision) && typeof result.expected.digest === 'string'
        ? { revision: result.expected.revision, digest: result.expected.digest } : null;
    }
    if (source === 'continuity') {
      return result?.expected && Number.isInteger(result.expected.revision) && typeof result.expected.digest === 'string'
        ? { stateRevision: result.expected.revision, revision: result.expected.unitRevision ?? null, digest: result.expected.digest } : null;
    }
    return result?.after ?? result?.results?.[0]?.after ?? result?.expected ?? null;
  }
  function derivedAfter(item) {
    if (item.source === 'continuity') {
      return {
        stateRevision: (item.expected?.revision ?? 0) + 1,
        revision: item.expected?.unitRevision ?? null,
        digest: item.expected?.digest,
      };
    }
    return { revision: (item.expected?.revision ?? 0) + 1, digest: item.expected?.digest };
  }
  function ownedMatchesAfter(source, owned, after) {
    if (!owned || !after) return false;
    if (source === 'continuity') {
      // The continuity state revision also moves when another unit in the
      // same batch is undone; the unit's own revision and digest identify
      // whether this unit itself changed after the claim.
      return (owned.revision ?? null) === (after.revision ?? null) && (owned.digest ?? null) === (after.digest ?? null);
    }
    return (owned.revision ?? null) === (after.revision ?? null) && (owned.digest ?? null) === (after.digest ?? null);
  }
  function sourceBlockedUndoReason(source, owned) {
    // F always reports audienceState. Phase-two adapters report it only when
    // they know it; a missing audienceState is not evidence of revocation.
    if (source === 'F' && owned.audienceState !== 'verified') return 'revoked-after-claim';
    if ((source === 'F' || source === 'H') && owned.revoked === true) return 'revoked-after-claim';
    return null;
  }

  async function claimItemUnit(item, ownerId, batchId) {
    const expected = clone(item.expected);
    if (item.source === 'F') {
      const entryId = item.unitId.split(':').pop();
      return await fDiary.claimOwnerless({
        workspaceId: item.workspaceId, ownerId, ids: [entryId], expected: { [entryId]: expected }, actor: 'owner', batchId,
      });
    }
    if (item.source === 'B') {
      return await sleepDream.claimOwnerlessWorkspace({ workspaceId: item.workspaceId, ownerId, expected, actor: 'owner', batchId });
    }
    if (item.source === 'continuity') {
      return await continuity.claimOwnerlessUnit({
        workspaceId: item.workspaceId, ownerId, unitKind: item.unitKind, unitId: item.unitId.split(':').slice(2).join(':'),
        expected, actor: 'owner', batchId,
      });
    }
    if (item.source === 'H') {
      const memoryId = item.unitId.split(':').pop();
      return await hMemory.claimOwnerless({
        workspaceId: item.workspaceId, ownerId, ids: [memoryId], expected: { [memoryId]: expected }, actor: 'owner', batchId,
      });
    }
    return await cMood.claimLegacyAgent({ workspaceId: item.workspaceId, ownerId, expected, actor: 'owner', batchId });
  }
  async function undoItemUnit(item, ownerId, batchId) {
    const after = item.undoExpected ?? item.after ?? null;
    const expected = item.source === 'continuity' && after && after.stateRevision !== undefined
      ? { revision: after.stateRevision, unitRevision: after.revision ?? null, digest: after.digest }
      : after;
    if (item.source === 'F') {
      const entryId = item.unitId.split(':').pop();
      return await fDiary.undoClaimOwnerless({
        workspaceId: item.workspaceId, ownerId, ids: [entryId], expected: { [entryId]: expected }, batchId, actor: 'owner',
      });
    }
    if (item.source === 'B') {
      return await sleepDream.undoClaimOwnerlessWorkspace({ workspaceId: item.workspaceId, ownerId, expected, batchId, actor: 'owner' });
    }
    if (item.source === 'continuity') {
      return await continuity.undoClaimOwnerlessUnit({
        workspaceId: item.workspaceId, ownerId, unitKind: item.unitKind, unitId: item.unitId.split(':').slice(2).join(':'),
        expected, batchId, actor: 'owner',
      });
    }
    if (item.source === 'H') {
      const memoryId = item.unitId.split(':').pop();
      return await hMemory.undoClaimOwnerless({
        workspaceId: item.workspaceId, ownerId, ids: [memoryId], expected: { [memoryId]: expected }, batchId, actor: 'owner',
      });
    }
    return await cMood.undoClaimLegacyAgent({ workspaceId: item.workspaceId, ownerId, expected, batchId, actor: 'owner' });
  }

  function countItems(items) {
    const counts = { claimed: 0, skipped: 0, conflict: 0, failed: 0, pending: 0, attempting: 0 };
    for (const item of items) if (Object.prototype.hasOwnProperty.call(counts, item.status)) counts[item.status] += 1;
    return counts;
  }
  function batchStatusFor(items) {
    const claimed = items.filter((item) => item.status === 'claimed').length;
    if (items.length > 0 && claimed === items.length) return 'applied';
    if (claimed > 0) return 'partial';
    return 'failed';
  }
  function claimConflictCode(code) {
    if (CONFLICT_CLAIM_CODES.has(code)) return true;
    return false;
  }

  async function apply(input = {}) {
    const bad = stateFailure(); if (bad) return bad;
    return await serialized(async () => {
      if (!isRecord(input)) return fail('invalid-input');
      const operation = operationRecord(input.operationId, 'apply');
      if (!operation.ok) return operation;
      if (operation.saved) return { ...clone(operation.saved.result), idempotent: true };
      if (input.confirm !== true) return fail('confirmation-required');
      const pending = previews.get(input.previewId);
      if (!pending) return fail('preview-not-found', { requiresRepreview: true });
      if (pending.confirmationToken !== input.confirmationToken) return fail('confirmation-token-invalid');
      if (clock() > pending.expiresAtUtcMs) {
        previews.delete(input.previewId);
        return fail('preview-expired', { requiresRepreview: true });
      }
      const resolved = await resolveTarget(pending.target);
      if (!resolved.ok) {
        previews.delete(input.previewId);
        return fail(resolved.code, { requiresRepreview: true });
      }
      if (resolved.directoryRevision !== pending.directoryRevision) {
        previews.delete(input.previewId);
        return fail('directory-changed', { requiresRepreview: true });
      }
      const target = resolved.target;
      const results = await scanSources({});
      const bySource = new Map(results.map(({ source, disc }) => [source, disc]));
      const freshItems = [];
      for (const saved of pending.items) {
        const source = saved.source;
        const disc = bySource.get(source);
        if (!disc || !disc.ok) {
          previews.delete(input.previewId);
          return fail(disc?.code ?? 'source-unavailable', { source, requiresRepreview: true });
        }
        const lookup = lookupUnit(disc, source, saved.unitId);
        const item = itemForLookup(saved.unitId, source, lookup, target, disc);
        if (saved.claimable === true && item.claimable === true && !sameExpected(saved.expected, item.expected)) {
          previews.delete(input.previewId);
          return fail('record-changed', { requiresRepreview: true, unitId: saved.unitId, expected: saved.expected, current: item.expected });
        }
        if (saved.claimable !== true) {
          // It was not claimable when previewed; re-check to refresh the
          // explanation but never turn it into a claim in this batch.
          freshItems.push({
            ...item,
            claimable: false, action: 'skip', previewClaimable: false,
            status: saved.status === 'conflict' ? 'conflict' : 'skip',
            reason: saved.reason ?? item.reason ?? 'not-claimable',
            expected: item.expected ?? saved.expected ?? null,
          });
          continue;
        }
        if (item.claimable !== true) {
          freshItems.push({
            ...item,
            action: 'claim', previewClaimable: true,
            // A unit that was claimable at preview but is now owned/deleted/
            // revoked is skipped and explained; other units may still apply.
            actionDisposition: 'skipped',
            expected: saved.expected ?? null,
          });
          continue;
        }
        freshItems.push({ ...item, action: 'claim', previewClaimable: true });
      }
      const eligible = freshItems.filter((item) => item.action === 'claim' && item.claimable === true);
      if (eligible.length === 0) {
        previews.delete(input.previewId);
        return fail('no-claimable-units', {
          requiresRepreview: true,
          items: freshItems.map((item) => ({ unitId: item.unitId, source: item.source, status: item.status, reason: item.reason })),
        });
      }
      const batchId = id('lcb');
      const createdAtMs = clock();
      const batchItems = freshItems.map((item) => {
        const skip = item.action !== 'claim' || item.claimable !== true;
        return {
          unitId: item.unitId, source: item.source, module: item.module ?? null, unitKind: item.unitKind ?? null,
          workspaceId: item.workspaceId ?? null, refIds: item.refIds ?? [],
          action: item.action === 'claim' ? 'claim' : 'skip',
          status: skip ? (item.status === 'conflict' ? 'conflict' : 'skipped') : 'pending',
          reason: skip ? item.reason : null,
          previewClaimable: item.previewClaimable === true,
          expected: clone(item.expected ?? null),
          result: null, after: null, error: null,
          attempts: 0, claimedAt: null, claimedAtUtcMs: null,
          sourcePreserved: true,
        };
      });
      const batch = {
        batchId, createdAt: iso(createdAtMs), createdAtUtcMs: createdAtMs,
        updatedAt: iso(createdAtMs), updatedAtUtcMs: createdAtMs,
        actor: 'owner', target: clone(target), directoryRevision: pending.directoryRevision,
        status: 'applying', items: batchItems, undo: null, effects: clone(LEGACY_CLAIM_EFFECTS),
      };
      try {
        await commit((next) => {
          next.batches.push(batch);
          pruneBatches(next);
        });
      } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
      const liveBatch = state.batches.find((row) => row.batchId === batchId);
      for (const item of liveBatch.items) {
        if (item.status !== 'pending') continue;
        try {
          await commit((next) => {
            const row = next.batches.find((entry) => entry.batchId === batchId);
            const targetItem = row.items.find((entry) => entry.unitId === item.unitId);
            targetItem.status = 'attempting';
            targetItem.attempts += 1;
            row.updatedAt = iso(clock()); row.updatedAtUtcMs = clock();
          });
        } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
        let result;
        try { result = await claimItemUnit(item, target.individualId, batchId); }
        catch { result = { ok: false, code: 'source-claim-failed' }; }
        const succeeded = result && result.ok === true;
        const after = succeeded ? normalizeSourceAfter(item.source, item.unitId, result) : null;
        try {
          await commit((next) => {
            const row = next.batches.find((entry) => entry.batchId === batchId);
            const targetItem = row.items.find((entry) => entry.unitId === item.unitId);
            if (succeeded) {
              targetItem.status = 'claimed';
              targetItem.reason = null;
              targetItem.result = clone(result);
              targetItem.after = clone(after);
              targetItem.claimedAt = iso(clock());
              targetItem.claimedAtUtcMs = clock();
              next.targetLocks[item.unitId] = { batchId, ownerId: target.individualId, at: iso(clock()) };
              next.deferred = next.deferred.filter((entry) => entry.unitId !== item.unitId);
            } else {
              const code = result?.code ?? 'source-claim-failed';
              targetItem.error = { code };
              targetItem.reason = code;
              targetItem.status = claimConflictCode(code) ? 'conflict' : 'failed';
            }
            row.updatedAt = iso(clock()); row.updatedAtUtcMs = clock();
          });
        } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
      }
      let finalStatus;
      let finalCounts;
      try {
        const nowMs = clock();
        await commit((next) => {
          const row = next.batches.find((entry) => entry.batchId === batchId);
          row.status = batchStatusFor(row.items);
          row.updatedAt = iso(nowMs); row.updatedAtUtcMs = nowMs;
          finalStatus = row.status;
          finalCounts = countItems(row.items);
          if (operation.key) {
            storeOperation(next, operation.key, 'apply', {
              ok: true, applied: row.status === 'applied' || row.status === 'partial',
              batchId, status: row.status, target: clone(row.target), directoryRevision: row.directoryRevision,
              items: clone(row.items), counts: countItems(row.items), effects: clone(LEGACY_CLAIM_EFFECTS),
            });
          }
        });
      } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
      previews.delete(input.previewId);
      const finalBatch = state.batches.find((entry) => entry.batchId === batchId);
      return {
        ok: true, applied: finalBatch.status === 'applied' || finalBatch.status === 'partial',
        batchId, status: finalStatus, target: clone(finalBatch.target), directoryRevision: finalBatch.directoryRevision,
        items: clone(finalBatch.items), counts: finalCounts ?? countItems(finalBatch.items),
        effects: clone(LEGACY_CLAIM_EFFECTS),
        operationId: operation.key ?? undefined,
      };
    });
  }

  async function defer(input = {}) {
    const bad = stateFailure(); if (bad) return bad;
    if (!isRecord(input)) return fail('invalid-input');
    const rawIds = input.unitIds;
    if (!Array.isArray(rawIds) || rawIds.length === 0) return fail('unit-ids-required');
    const unitIds = [];
    for (const raw of rawIds) {
      if (typeof raw !== 'string' || !raw || raw.length > 400 || !unitSource(raw)) return fail('invalid-unit');
      if (!unitIds.includes(raw)) unitIds.push(raw);
    }
    let target = null;
    if (input.target !== undefined && input.target !== null) {
      if (!isRecord(input.target)) return fail('invalid-target');
      const individualId = input.target.individualId ?? input.target.ownerId;
      if (typeof individualId !== 'string' || !FISH_ID.test(individualId)) return fail('invalid-target');
      target = { individualId };
    }
    return await serialized(async () => {
      const existing = new Map(state.deferred.map((entry) => [entry.unitId, entry]));
      const additions = unitIds.filter((unitId) => !existing.has(unitId));
      if (additions.length === 0) return { ok: true, deferred: clone(state.deferred), added: 0, revision: state.revision };
      const nowMs = clock();
      await commit((next) => {
        for (const unitId of additions) {
          next.deferred.push({
            unitId, source: unitSource(unitId), at: iso(nowMs), atUtcMs: nowMs,
            ...(target ? { target: clone(target) } : {}),
          });
        }
      });
      return { ok: true, deferred: clone(state.deferred), added: additions.length, revision: state.revision };
    });
  }

  async function batches(input = {}) {
    const bad = stateFailure(); if (bad) return bad;
    if (!isRecord(input)) return fail('invalid-input');
    let limit = 50;
    if (input.limit !== undefined && input.limit !== null) {
      if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > MAX_BATCHES) return fail('invalid-limit');
      limit = input.limit;
    }
    return await serialized(async () => {
      if (interruptedNormalized) {
        try { await commit(() => {}); } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
      }
      const rows = [...state.batches]
        .sort((left, right) => (right.createdAtUtcMs ?? 0) - (left.createdAtUtcMs ?? 0))
        .slice(0, limit)
        .map((batch) => ({
          batchId: batch.batchId, createdAt: batch.createdAt, createdAtUtcMs: batch.createdAtUtcMs,
          updatedAt: batch.updatedAt, updatedAtUtcMs: batch.updatedAtUtcMs,
          actor: batch.actor ?? 'owner', target: clone(batch.target),
          directoryRevision: batch.directoryRevision, status: batch.status,
          counts: countItems(Array.isArray(batch.items) ? batch.items : []),
          items: clone(batch.items ?? []), undo: clone(batch.undo ?? null),
          interruptedAt: batch.interruptedAt ?? null,
        }));
      return {
        ok: true, revision: state.revision, total: state.batches.length,
        batches: rows, deferredCount: state.deferred.length,
      };
    });
  }

  async function evaluateUndo(batch, target) {
    const results = [];
    const claimedItems = batch.items.filter((item) => item.action === 'claim' && item.status === 'claimed');
    const sources = [...new Set(claimedItems.map((item) => item.source))];
    const discs = new Map();
    for (const source of sources) {
      const disc = await discoverSource(source);
      if (!disc.ok) return fail(disc.code, { source });
      discs.set(source, disc);
    }
    for (const item of claimedItems) {
      const disc = discs.get(item.source);
      const lookup = lookupUnit(disc, item.source, item.unitId);
      const after = item.after ?? item.undoExpected ?? derivedAfter(item);
      const expectedState = isRecord(after?.state) ? after.state : null;
      let status = 'blocked';
      let reason = null;
      let expectedAfter = clone(after);
      if (lookup.kind === 'owned') {
        if (lookup.owned.deleted === true) {
          reason = 'deleted-after-claim';
        } else if (lookup.owned.ownerId !== target.individualId) {
          reason = 'owner-changed';
        } else if (item.source === 'H' && lookup.owned.claimBatchId && lookup.owned.claimBatchId !== batch.batchId) {
          reason = 'ownership-not-from-claim';
        } else if (sourceBlockedUndoReason(item.source, lookup.owned)) {
          reason = sourceBlockedUndoReason(item.source, lookup.owned);
        } else if (item.source === 'H' && lookup.owned.archived === true && expectedState && expectedState.archivedAt == null) {
          reason = 'archived-after-claim';
        } else if (item.source === 'H' && lookup.owned.locked === true && expectedState && expectedState.locked !== true) {
          reason = 'locked-after-claim';
        } else if (item.source === 'H' && expectedState
          && Number.isFinite(lookup.owned.activeReinforcements) && Number.isFinite(expectedState.activeReinforcements)
          && lookup.owned.activeReinforcements !== expectedState.activeReinforcements) {
          reason = 'reinforced-after-claim';
        } else if (!ownedMatchesAfter(item.source, lookup.owned, after)) {
          reason = item.source === 'H' ? 'revised-after-claim' : 'edited-after-claim';
        } else {
          status = 'deletable';
        }
      } else if (lookup.kind === 'deleted') {
        reason = 'deleted-after-claim';
      } else if (lookup.kind === 'unit') {
        // Ownerless/mixed again: this batch's claim is no longer present.
        status = 'already-undone';
        reason = 'already-undone';
      } else if (lookup.kind === 'missing') {
        reason = 'not-found';
      } else {
        reason = 'source-unavailable';
      }
      results.push({
        unitId: item.unitId, source: item.source, unitKind: item.unitKind ?? null,
        workspaceId: item.workspaceId ?? null,
        status, reason, expected: expectedAfter,
      });
    }
    return { ok: true, items: results };
  }

  async function undoPreview(input = {}) {
    const bad = stateFailure(); if (bad) return bad;
    if (!isRecord(input) || typeof input.batchId !== 'string' || !input.batchId) return fail('batch-id-required');
    return await serialized(async () => {
      prunePreviews();
      const batch = state.batches.find((row) => row.batchId === input.batchId);
      if (!batch) return fail('batch-not-found');
      const claimed = batch.items.filter((item) => item.action === 'claim' && item.status === 'claimed');
      if (claimed.length === 0) return fail('no-claimed-items');
      const target = batch.target;
      const evaluated = await evaluateUndo(batch, target);
      if (!evaluated.ok) return evaluated;
      const deletable = evaluated.items.filter((item) => item.status === 'deletable');
      if (deletable.length === 0) {
        return fail('no-reversible-items', { batchId: batch.batchId, items: evaluated.items });
      }
      const nowMs = clock();
      const undoPreviewId = id('lcu');
      const undoConfirmationToken = makeToken();
      const expiresAtUtcMs = nowMs + LEGACY_CLAIM_PREVIEW_TTL_MS;
      undoPreviews.set(undoPreviewId, {
        undoPreviewId, undoConfirmationToken, batchId: batch.batchId, createdAtUtcMs: nowMs, expiresAtUtcMs,
        items: clone(evaluated.items),
      });
      try {
        await commit((next) => {
          const row = next.batches.find((entry) => entry.batchId === batch.batchId);
          row.status = 'undo-previewed';
          row.updatedAt = iso(nowMs); row.updatedAtUtcMs = nowMs;
          row.undo = {
            previewedAt: iso(nowMs), previewedAtUtcMs: nowMs,
            undoPreviewId, expiresAtUtcMs, items: clone(evaluated.items),
          };
        });
      } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
      return {
        ok: true, batchId: batch.batchId, undoPreviewId, undoConfirmationToken,
        undoExpiresAtUtcMs: expiresAtUtcMs, undoExpiresAtIso: iso(expiresAtUtcMs),
        items: evaluated.items,
        deletableCount: deletable.length,
        blockedCount: evaluated.items.filter((item) => item.status === 'blocked').length,
        alreadyUndoneCount: evaluated.items.filter((item) => item.status === 'already-undone').length,
      };
    });
  }

  async function undoApply(input = {}) {
    const bad = stateFailure(); if (bad) return bad;
    return await serialized(async () => {
      if (!isRecord(input)) return fail('invalid-input');
      const operation = operationRecord(input.operationId, 'undoApply');
      if (!operation.ok) return operation;
      if (operation.saved) return { ...clone(operation.saved.result), idempotent: true };
      if (input.confirm !== true) return fail('confirmation-required');
      if (typeof input.batchId !== 'string' || !input.batchId) return fail('batch-id-required');
      if (typeof input.undoPreviewId !== 'string' || !input.undoPreviewId) return fail('undo-preview-id-required');
      const pending = undoPreviews.get(input.undoPreviewId);
      if (!pending || pending.batchId !== input.batchId) return fail('undo-preview-not-found', { requiresRepreview: true });
      if (pending.undoConfirmationToken !== input.undoConfirmationToken) return fail('undo-confirmation-token-invalid');
      if (clock() > pending.expiresAtUtcMs) {
        undoPreviews.delete(input.undoPreviewId);
        return fail('undo-preview-expired', { requiresRepreview: true });
      }
      const batch = state.batches.find((row) => row.batchId === input.batchId);
      if (!batch) return fail('batch-not-found');
      const evaluated = await evaluateUndo(batch, batch.target);
      if (!evaluated.ok) return evaluated;
      const freshByUnit = new Map(evaluated.items.map((item) => [item.unitId, item]));
      const planned = pending.items.filter((item) => item.status === 'deletable');
      for (const plannedItem of planned) {
        const fresh = freshByUnit.get(plannedItem.unitId);
        if (!fresh || fresh.status !== 'deletable' || !sameExpected(fresh.expected, plannedItem.expected)) {
          undoPreviews.delete(input.undoPreviewId);
          return fail('undo-preview-stale', {
            requiresRepreview: true, batchId: batch.batchId,
            items: evaluated.items, staleUnitIds: [plannedItem.unitId],
          });
        }
      }
      const undoOutcome = new Map();
      for (const plannedItem of planned) {
        const rowItem = batch.items.find((entry) => entry.unitId === plannedItem.unitId);
        if (!rowItem || rowItem.status !== 'claimed') continue;
        let result;
        try { result = await undoItemUnit(rowItem, batch.target.individualId, batch.batchId); }
        catch { result = { ok: false, code: 'source-undo-failed' }; }
        const nowMs = clock();
        const succeeded = result && result.ok === true;
        const undoPassthrough = [
          'edited-after-claim', 'revoked-after-claim', 'owner-changed', 'already-undone', 'ownership-not-from-claim',
          'locked-after-claim', 'reinforced-after-claim', 'revised-after-claim', 'archived-after-claim',
        ];
        const mappedReason = succeeded ? null : (undoPassthrough.includes(result?.code) ? result.code
          : ['deleted-after-claim', 'unit-not-found', 'workspace-not-found', 'entry-not-found', 'record-changed'].includes(result?.code)
            ? (result?.code === 'record-changed' ? 'edited-after-claim' : 'deleted-after-claim')
            : (result?.code ?? 'source-undo-failed'));
        undoOutcome.set(plannedItem.unitId, {
          unitId: plannedItem.unitId, source: plannedItem.source,
          status: succeeded ? 'undone' : mappedReason === 'already-undone' ? 'already-undone' : 'blocked',
          reason: mappedReason,
          ...(succeeded ? { result: clone(result) } : { error: { code: result?.code ?? 'source-undo-failed' } }),
          at: iso(nowMs), atUtcMs: nowMs,
        });
        try {
          await commit((next) => {
            const row = next.batches.find((entry) => entry.batchId === batch.batchId);
            const targetItem = row.items.find((entry) => entry.unitId === plannedItem.unitId);
            targetItem.undo = clone(undoOutcome.get(plannedItem.unitId));
            if (succeeded && next.targetLocks[plannedItem.unitId]?.batchId === batch.batchId) delete next.targetLocks[plannedItem.unitId];
            row.updatedAt = iso(nowMs); row.updatedAtUtcMs = nowMs;
          });
        } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
      }
      const finalNow = clock();
      let finalStatus;
      let finalItems;
      try {
        await commit((next) => {
          const row = next.batches.find((entry) => entry.batchId === batch.batchId);
          const claimed = row.items.filter((item) => item.action === 'claim' && item.status === 'claimed');
          const undoItems = claimed.map((item) => {
            const outcome = undoOutcome.get(item.unitId);
            if (outcome) return clone(outcome);
            if (item.undo) return clone(item.undo);
            const fresh = freshByUnit.get(item.unitId);
            return {
              unitId: item.unitId, source: item.source,
              status: fresh?.status === 'already-undone' ? 'already-undone' : 'blocked',
              reason: fresh?.reason ?? 'not-in-undo-preview',
              at: null, atUtcMs: null,
            };
          });
          const undoneCount = undoItems.filter((entry) => entry.status === 'undone').length;
          const alreadyCount = undoItems.filter((entry) => entry.status === 'already-undone').length;
          const allUndone = claimed.length > 0 && claimed.every((item) => undoItems.find((entry) => entry.unitId === item.unitId)?.status === 'undone');
          const allAlreadyUndone = claimed.length > 0 && claimed.every((item) => {
            const entry = undoItems.find((candidate) => candidate.unitId === item.unitId);
            return entry?.status === 'already-undone' || entry?.status === 'undone';
          });
          if (allUndone || allAlreadyUndone) row.status = 'undone';
          else if (undoneCount > 0 || alreadyCount > 0) row.status = 'partially-undone';
          for (const item of claimed) {
            const entry = undoItems.find((candidate) => candidate.unitId === item.unitId);
            if (entry && ['undone', 'already-undone'].includes(entry.status)
              && next.targetLocks[item.unitId]?.batchId === row.batchId) delete next.targetLocks[item.unitId];
          }
          row.undo = {
            ...(row.undo ?? {}), appliedAt: iso(finalNow), appliedAtUtcMs: finalNow,
            items: clone(undoItems), undoneCount, blockedCount: undoItems.filter((entry) => entry.status === 'blocked').length,
          };
          row.updatedAt = iso(finalNow); row.updatedAtUtcMs = finalNow;
          finalStatus = row.status;
          finalItems = undoItems;
          if (operation.key) {
            storeOperation(next, operation.key, 'undoApply', {
              ok: true, batchId: row.batchId, status: row.status, items: clone(undoItems),
              undoneCount, blockedCount: undoItems.filter((entry) => entry.status === 'blocked').length,
            });
          }
        });
      } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
      undoPreviews.delete(input.undoPreviewId);
      const finalRow = state.batches.find((entry) => entry.batchId === batch.batchId);
      return {
        ok: true, batchId: batch.batchId, status: finalStatus ?? finalRow.status,
        items: clone(finalItems ?? finalRow.undo?.items ?? []),
        undoneCount: (finalItems ?? finalRow.undo?.items ?? []).filter((entry) => entry.status === 'undone').length,
        blockedCount: (finalItems ?? finalRow.undo?.items ?? []).filter((entry) => entry.status === 'blocked').length,
        alreadyUndoneCount: (finalItems ?? finalRow.undo?.items ?? []).filter((entry) => entry.status === 'already-undone').length,
        operationId: operation.key ?? undefined,
      };
    });
  }

  async function retry(input = {}) {
    const bad = stateFailure(); if (bad) return bad;
    return await serialized(async () => {
      if (!isRecord(input)) return fail('invalid-input');
      const operation = operationRecord(input.operationId, 'retry');
      if (!operation.ok) return operation;
      if (operation.saved) return { ...clone(operation.saved.result), idempotent: true };
      if (input.confirm !== true) return fail('confirmation-required');
      if (typeof input.batchId !== 'string' || !input.batchId) return fail('batch-id-required');
      const batch = state.batches.find((row) => row.batchId === input.batchId);
      if (!batch) return fail('batch-not-found');
      if (!['interrupted', 'partial', 'failed'].includes(batch.status)) {
        return fail('batch-not-retryable', { batchId: batch.batchId, status: batch.status });
      }
      const resolved = await resolveTarget(batch.target);
      if (!resolved.ok) return fail(resolved.code, { batchId: batch.batchId });
      const target = resolved.target;
      const retryableItems = batch.items.filter((item) => item.action === 'claim' && ['pending', 'attempting', 'failed'].includes(item.status));
      const discs = new Map();
      for (const item of retryableItems) {
        if (discs.has(item.source)) continue;
        const disc = await discoverSource(item.source);
        if (!disc.ok) return fail(disc.code, { source: item.source });
        discs.set(item.source, disc);
      }
      for (const item of retryableItems) {
        const disc = discs.get(item.source);
        const lookup = lookupUnit(disc, item.source, item.unitId);
        const freshUnit = lookup.kind === 'unit' ? lookup.unit : null;
        const after = derivedAfter(item);
        let recovered = lookup.kind === 'owned' && lookup.owned.ownerId === target.individualId
          && item.status === 'attempting' && ownedMatchesAfter(item.source, lookup.owned, after);
        let recoveredAfter = after;
        if (!recovered && lookup.kind === 'owned' && lookup.owned.ownerId === target.individualId
          && item.status === 'attempting' && (item.source === 'H' || item.source === 'C')) {
          // Phase-two adapters define their own expected token. When the
          // adapter was interrupted after its write, the owned descriptor it
          // reports now is the post-claim state to remember for undo.
          recovered = true;
          recoveredAfter = { revision: lookup.owned.revision ?? null, digest: lookup.owned.digest ?? null };
        }
        if (recovered) {
          try {
            await commit((next) => {
              const row = next.batches.find((entry) => entry.batchId === batch.batchId);
              const targetItem = row.items.find((entry) => entry.unitId === item.unitId);
              targetItem.status = 'claimed';
              targetItem.reason = null;
              targetItem.after = clone(recoveredAfter);
              targetItem.claimedAt = iso(clock()); targetItem.claimedAtUtcMs = clock();
              targetItem.result = { ok: true, recovered: true, after: clone(recoveredAfter) };
              next.targetLocks[item.unitId] = { batchId: batch.batchId, ownerId: target.individualId, at: iso(clock()) };
              next.deferred = next.deferred.filter((entry) => entry.unitId !== item.unitId);
              row.updatedAt = iso(clock()); row.updatedAtUtcMs = clock();
            });
          } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
          continue;
        }
        if (lookup.kind !== 'unit' || !freshUnit.claimable) {
          const reason = lookup.kind === 'owned' ? (lookup.owned.ownerId === target.individualId ? 'already-owned' : 'already-owned')
            : lookup.kind === 'deleted' ? 'deleted'
              : lookup.kind === 'missing' ? 'not-found'
                : freshUnit?.reason ?? 'source-unavailable';
          try {
            await commit((next) => {
              const row = next.batches.find((entry) => entry.batchId === batch.batchId);
              const targetItem = row.items.find((entry) => entry.unitId === item.unitId);
              targetItem.status = CONFLICT_REASONS.has(reason) ? 'conflict' : 'skipped';
              targetItem.reason = reason;
              targetItem.error = { code: reason };
              row.updatedAt = iso(clock()); row.updatedAtUtcMs = clock();
            });
          } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
          continue;
        }
        if (!sameExpected(item.expected, freshUnit.expected)) {
          try {
            await commit((next) => {
              const row = next.batches.find((entry) => entry.batchId === batch.batchId);
              const targetItem = row.items.find((entry) => entry.unitId === item.unitId);
              targetItem.status = 'failed';
              targetItem.reason = 'record-changed';
              targetItem.error = { code: 'record-changed', requiresRepreview: true };
              row.updatedAt = iso(clock()); row.updatedAtUtcMs = clock();
            });
          } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
          continue;
        }
        try {
          await commit((next) => {
            const row = next.batches.find((entry) => entry.batchId === batch.batchId);
            const targetItem = row.items.find((entry) => entry.unitId === item.unitId);
            targetItem.status = 'attempting';
            targetItem.attempts += 1;
            row.updatedAt = iso(clock()); row.updatedAtUtcMs = clock();
          });
        } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
        let result;
        try { result = await claimItemUnit({ ...item, expected: freshUnit.expected }, target.individualId, batch.batchId); }
        catch { result = { ok: false, code: 'source-claim-failed' }; }
        const succeeded = result && result.ok === true;
        const resultingAfter = succeeded ? normalizeSourceAfter(item.source, item.unitId, result) : null;
        try {
          await commit((next) => {
            const row = next.batches.find((entry) => entry.batchId === batch.batchId);
            const targetItem = row.items.find((entry) => entry.unitId === item.unitId);
            if (succeeded) {
              targetItem.status = 'claimed';
              targetItem.reason = null;
              targetItem.result = clone(result);
              targetItem.after = clone(resultingAfter);
              targetItem.claimedAt = iso(clock()); targetItem.claimedAtUtcMs = clock();
              next.targetLocks[item.unitId] = { batchId: batch.batchId, ownerId: target.individualId, at: iso(clock()) };
              next.deferred = next.deferred.filter((entry) => entry.unitId !== item.unitId);
            } else {
              const code = result?.code ?? 'source-claim-failed';
              targetItem.error = { code };
              targetItem.reason = code;
              targetItem.status = claimConflictCode(code) ? 'conflict' : 'failed';
            }
            row.updatedAt = iso(clock()); row.updatedAtUtcMs = clock();
          });
        } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
      }
      let finalStatus;
      let finalCounts;
      const finalNow = clock();
      try {
        await commit((next) => {
          const row = next.batches.find((entry) => entry.batchId === batch.batchId);
          row.status = batchStatusFor(row.items);
          row.updatedAt = iso(finalNow); row.updatedAtUtcMs = finalNow;
          finalStatus = row.status;
          finalCounts = countItems(row.items);
          if (operation.key) {
            storeOperation(next, operation.key, 'retry', {
              ok: true, retried: true, batchId: row.batchId, status: row.status,
              items: clone(row.items), counts: countItems(row.items),
            });
          }
        });
      } catch (error) { return fail('legacy-claim-persist-failed', String(error?.message ?? error)); }
      const finalRow = state.batches.find((entry) => entry.batchId === batch.batchId);
      return {
        ok: true, retried: true, batchId: batch.batchId, status: finalStatus ?? finalRow.status,
        items: clone(finalRow.items), counts: finalCounts ?? countItems(finalRow.items),
        operationId: operation.key ?? undefined,
      };
    });
  }

  return {
    statePath,
    ownerIsolation: true,
    sources,
    candidates,
    detail,
    preview,
    apply,
    defer,
    undoPreview,
    undoApply,
    batches,
    retry,
  };
}

export default { createLegacyClaimService, LEGACY_CLAIM_SCHEMA_VERSION, LEGACY_CLAIM_PREVIEW_TTL_MS, LEGACY_CLAIM_EFFECTS };
