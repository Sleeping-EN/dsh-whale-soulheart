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
  const attributions = new Map();
  const record = (workspaceId, sessionId, individualId, viewId) => {
    const key = channelKey(workspaceId, sessionId);
    const entry = attributions.get(key) ?? { workspaceId, sessionId, candidates: [] };
    entry.candidates.push({ individualId, viewId });
    attributions.set(key, entry);
  };
  for (const view of Object.values(raw.views)) {
    if (!isRecord(view)) continue;
    const target = view.target;
    if (!target || typeof target.workspaceId !== 'string' || !target.workspaceId) continue;
    if (typeof target.sessionId !== 'string' || !target.sessionId) continue;
    const key = channelKey(target.workspaceId, target.sessionId);
    const fish = typeof view.fishId === 'string' ? raw.fish[view.fishId] ?? null : null;
    let individualId = null;
    if (fish) {
      if (fish.workspaceId === null || fish.workspaceId === undefined || fish.workspaceId === ''
        || fish.workspaceId === target.workspaceId) {
        individualId = view.fishId;
      } else {
        pending.push({
          kind: 'view-fish-workspace-mismatch', viewId: view.viewId ?? null, channelKey: key,
          workspaceId: target.workspaceId, recordedFishId: view.fishId, fishWorkspaceId: fish.workspaceId ?? null,
        });
      }
    } else {
      const legacyId = fishIdForWorkspace(target.workspaceId);
      if (raw.fish[legacyId]) individualId = legacyId;
      else pending.push({
        kind: 'view-individual-unresolved', viewId: view.viewId ?? null, channelKey: key,
        workspaceId: target.workspaceId, recordedFishId: typeof view.fishId === 'string' ? view.fishId : null,
      });
    }
    if (individualId) record(target.workspaceId, target.sessionId, individualId, view.viewId ?? null);
  }
  const channels = { ...existing };
  let added = 0;
  for (const [key, entry] of attributions) {
    const distinct = [...new Set(entry.candidates.map((candidate) => candidate.individualId))];
    if (distinct.length !== 1) {
      pending.push({
        kind: 'channel-conflict', channelKey: key, workspaceId: entry.workspaceId, sessionId: entry.sessionId,
        individualIds: distinct,
        sources: entry.candidates.map((candidate) => ({ individualId: candidate.individualId, viewId: candidate.viewId })),
      });
      continue;
    }
    const current = existing[key];
    if (current) {
      if (isRecord(current) && current.status === 'active' && current.individualId !== distinct[0]) {
        pending.push({
          kind: 'channel-conflict', channelKey: key, workspaceId: entry.workspaceId, sessionId: entry.sessionId,
          individualIds: [current.individualId, distinct[0]],
        });
      }
      continue;
    }
    const at = iso(now);
    channels[key] = {
      channelId: newChannelId(),
      workspaceId: entry.workspaceId, sessionId: entry.sessionId,
      individualId: distinct[0], status: 'active', source: 'legacy-view-migration',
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
