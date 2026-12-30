/**
 * Soulheart 4.17 Q634/Q635 individual identity migration.
 *
 * Runs as a synchronous, idempotent Q619 migration step before any service is
 * constructed. It only adds explicit channel bindings and the mapping record to
 * the existing schema-1 console-views.json. Views, fish, layouts, accesses and
 * every business ledger keep their meaning, and 4.16.1 can still read the same
 * file because it ignores unknown top-level keys.
 *
 * Only records that already name an exact target and an owner are used. A
 * channel attributed to two different individuals is not guessed: it stays
 * unbound and is listed in individualMigration.pending for the owner. Recorded
 * workspace "accesses" are deliberately not converted into bindings because
 * visiting a workspace is not an explicit session-to-individual decision.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';

export const INDIVIDUAL_MIGRATION_ID = 'individual-identity-v1';
export const INDIVIDUAL_MIGRATION_VERSION = 1;

const FISH_ID = /^fish_[a-f0-9]{16,32}$/;
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const channelKey = (workspaceId, sessionId) => `${workspaceId}|${sessionId ?? ''}`;
const hashHex = (value, length = 32) => createHash('sha256').update(value, 'utf8').digest('hex').slice(0, length);
const fishIdForWorkspace = (workspaceId) => `fish_${hashHex(workspaceId, 16)}`;
const newChannelId = () => `ch_${randomUUID().replace(/-/g, '')}`;
const iso = (ms) => new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString();

function fail(code, message) {
  const error = new Error(message ?? code);
  error.code = code;
  return error;
}

/**
 * Pure mapping step over a parsed console-views state. Returns the next
 * channels/migration record without touching the input object.
 */
export function buildIndividualIdentityMigration(raw, { now = Date.now() } = {}) {
  if (!isRecord(raw) || raw.schemaVersion !== 1) throw fail('individual-migration-source-invalid', 'console-views.json is not schema 1');
  if (!isRecord(raw.views) || !isRecord(raw.fish)) throw fail('individual-migration-source-invalid', 'console-views.json has no views/fish records');
  const existing = isRecord(raw.channels) ? raw.channels : {};
  const version = isRecord(raw.individualMigration) && Number.isInteger(raw.individualMigration.version)
    ? raw.individualMigration.version : 0;
  if (version > INDIVIDUAL_MIGRATION_VERSION) {
    throw fail('individual-migration-version-unsupported', 'console-views.json was written by a newer individual mapping');
  }
  if (version === INDIVIDUAL_MIGRATION_VERSION && isRecord(raw.individualMigration) && raw.individualMigration.appliedAt) {
    return { changed: false, alreadyMigrated: true, channels: null, individualMigration: null };
  }
  const pending = [];
  // R1-02: aggregate every valid and anomalous piece of evidence per channel
  // key BEFORE deciding. A key with any unresolved anomaly never gets a new
  // active binding; other unique keys migrate normally. Existing channel
  // records are never overwritten.
  const evidence = new Map();
  const ensureEvidence = (workspaceId, sessionId) => {
    const key = channelKey(workspaceId, sessionId);
    let item = evidence.get(key);
    if (!item) {
      item = { key, workspaceId, sessionId, candidates: [], removedCandidates: [], anomalies: [] };
      evidence.set(key, item);
    }
    return item;
  };
  for (const view of Object.values(raw.views)) {
    if (!isRecord(view)) continue;
    const target = view.target;
    if (!target || typeof target.workspaceId !== 'string' || !target.workspaceId) continue;
    if (typeof target.sessionId !== 'string' || !target.sessionId) continue;
    const item = ensureEvidence(target.workspaceId, target.sessionId);
    const removed = Boolean(view.removedAt);
    const source = { viewId: view.viewId ?? null, removed };
    const fish = typeof view.fishId === 'string' ? raw.fish[view.fishId] ?? null : null;
    let individualId = null;
    if (fish) {
      if (fish.workspaceId === null || fish.workspaceId === undefined || fish.workspaceId === ''
        || fish.workspaceId === target.workspaceId) {
        individualId = view.fishId;
      } else {
        item.anomalies.push({
          kind: 'view-fish-workspace-mismatch', ...source,
          recordedFishId: view.fishId, fishWorkspaceId: fish.workspaceId ?? null,
        });
      }
    } else {
      const legacyId = fishIdForWorkspace(target.workspaceId);
      // Only the deterministic legacy id with an existing fish record is
      // trusted. A missing or unrelated fish id is unresolved, never guessed.
      if (typeof view.fishId === 'string' && view.fishId === legacyId && raw.fish[legacyId]) individualId = legacyId;
      else item.anomalies.push({
        kind: 'view-individual-unresolved', ...source,
        recordedFishId: typeof view.fishId === 'string' ? view.fishId : null,
      });
    }
    if (individualId) {
      if (removed) item.removedCandidates.push({ individualId, ...source });
      else item.candidates.push({ individualId, ...source });
    }
  }
  const channels = { ...existing };
  let added = 0;
  for (const item of evidence.values()) {
    const activeIds = [...new Set(item.candidates.map((candidate) => candidate.individualId))];
    const removedIds = [...new Set(item.removedCandidates.map((candidate) => candidate.individualId))];
    const allIds = [...new Set([...activeIds, ...removedIds])];
    const anomalies = [...item.anomalies];
    if (activeIds.length === 0 && removedIds.length > 0) {
      anomalies.push({
        kind: 'removed-view-only', viewIds: item.removedCandidates.map((candidate) => candidate.viewId),
        individualIds: removedIds,
      });
    }
    const removedConflicts = removedIds.filter((individualId) => !activeIds.includes(individualId));
    if (activeIds.length > 0 && removedConflicts.length > 0) {
      anomalies.push({
        kind: 'removed-view-owner-conflict', individualIds: allIds,
        removedIndividualIds: removedConflicts,
      });
    }
    const sourceList = [...item.candidates, ...item.removedCandidates].map((candidate) => ({
      individualId: candidate.individualId, viewId: candidate.viewId, removed: candidate.removed,
    }));
    // Include fish ids referenced by anomalous views so the owner can see
    // every candidate involved in the unresolved conflict.
    const referencedIds = [...new Set([
      ...allIds,
      ...anomalies.map((anomaly) => anomaly.recordedFishId).filter((id) => typeof id === 'string'),
    ])];
    const current = existing[item.key];
    const unresolved = anomalies.length > 0 || allIds.length > 1;
    if (unresolved) {
      if (current) {
        // An existing explicit binding (active or unbound) stays untouched.
        if (isRecord(current) && current.status === 'active'
          && (anomalies.length > 0 || allIds.length === 0 || allIds.length !== 1 || allIds[0] !== current.individualId)) {
          pending.push({
            kind: 'channel-conflict', channelKey: item.key,
            workspaceId: item.workspaceId, sessionId: item.sessionId,
            individualIds: referencedIds.length > 0 ? referencedIds : [current.individualId],
            existingIndividualId: current.individualId, sources: sourceList, anomalies,
            reason: anomalies.length > 0 ? 'unresolved-legacy-evidence' : 'existing-binding-differs',
          });
        }
        continue;
      }
      pending.push({
        kind: anomalies.length > 0 && allIds.length === 0 ? anomalies[0].kind : 'channel-conflict',
        channelKey: item.key, workspaceId: item.workspaceId, sessionId: item.sessionId,
        individualIds: referencedIds, sources: sourceList, anomalies,
        reason: anomalies.length > 0 ? 'unresolved-legacy-evidence' : 'multiple-owners',
      });
      continue;
    }
    if (allIds.length !== 1) continue;
    const individualId = allIds[0];
    if (current) {
      if (isRecord(current) && current.status === 'active' && current.individualId !== individualId) {
        pending.push({
          kind: 'channel-conflict', channelKey: item.key,
          workspaceId: item.workspaceId, sessionId: item.sessionId,
          individualIds: [current.individualId, individualId],
          existingIndividualId: current.individualId, sources: sourceList, anomalies: [],
          reason: 'existing-binding-differs',
        });
      }
      continue;
    }
    const at = iso(now);
    channels[item.key] = {
      channelId: newChannelId(),
      workspaceId: item.workspaceId, sessionId: item.sessionId,
      individualId, status: 'active', source: 'legacy-view-migration',
      createdAt: at, updatedAt: at, revision: 1, previousBindings: [],
    };
    added += 1;
  }
  const individualMigration = {
    version: INDIVIDUAL_MIGRATION_VERSION,
    appliedAt: iso(now),
    mappedFish: Object.values(raw.fish).filter((fish) => isRecord(fish) && typeof fish.workspaceId === 'string' && fish.workspaceId).length,
    mappedChannels: Object.values(channels).filter((channel) => isRecord(channel) && channel.status === 'active').length,
    addedChannels: added,
    pending,
  };
  return { changed: true, alreadyMigrated: false, channels, individualMigration };
}

/** Synchronous migration entry used by the Q619 upgrade step. */
export function runIndividualIdentityMigration({ dataRoot, now = Date.now() } = {}) {
  if (typeof dataRoot !== 'string' || !dataRoot) throw fail('individual-migration-data-root-required');
  const filePath = path.join(dataRoot, 'console-views.json');
  let text;
  try { text = fs.readFileSync(filePath, 'utf8'); }
  catch (error) {
    if (error?.code === 'ENOENT') return { ok: true, changed: false, skipped: 'no-console-views', filePath };
    throw fail('individual-migration-source-unreadable', error?.message);
  }
  let raw;
  try { raw = JSON.parse(text); }
  catch { throw fail('individual-migration-source-invalid', 'console-views.json is not valid JSON'); }
  const next = buildIndividualIdentityMigration(raw, { now });
  if (!next.changed) return { ok: true, changed: false, alreadyMigrated: true, filePath };
  const updated = { ...raw, channels: next.channels, individualMigration: next.individualMigration };
  const temp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(temp, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
    fs.renameSync(temp, filePath);
  } catch (error) {
    try { fs.rmSync(temp, { force: true }); } catch { /* best effort */ }
    throw fail('individual-migration-write-failed', error?.message);
  }
  // Read back what was actually committed before reporting success.
  const readback = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!isRecord(readback.individualMigration) || readback.individualMigration.version !== INDIVIDUAL_MIGRATION_VERSION) {
    throw fail('individual-migration-readback-failed');
  }
  return {
    ok: true, changed: true, filePath,
    mappedChannels: next.individualMigration.mappedChannels,
    addedChannels: next.individualMigration.addedChannels,
    pending: next.individualMigration.pending.length,
  };
}

/**
 * Q619 migration step descriptor. `idempotent` lets the journal retry a step
 * whose write completed before its status was recorded; the apply function
 * verifies the on-disk version so a retry is a no-op after a successful write.
 */
export const individualIdentityMigration = Object.freeze({
  id: INDIVIDUAL_MIGRATION_ID,
  label: '个体与渠道归属映射 v1',
  idempotent: true,
  declaredChanges: [
    { component: 'console-views', kind: 'changed' },
    { component: 'console-views', kind: 'added' },
  ],
  apply: (context = {}) => runIndividualIdentityMigration({
    dataRoot: context.dataRoot,
    now: Number.isFinite(context.now) ? context.now : Date.now(),
  }),
});
