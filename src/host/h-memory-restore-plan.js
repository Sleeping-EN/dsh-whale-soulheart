/**
 * 4.20.0 W2 — offline H restore planning.
 *
 * Pure validation and planning shared by the offline CLI, rebuildPortableArchive
 * and tests. This module deliberately has no Host, SQLite, filesystem or
 * network dependency.
 *
 * Core rule: ownership is restored only when the owner explicitly confirmed a
 * stable-ID mapping (target environment + owner map) for the exact archive.
 * Anything else stays "preserved-unverified": it is kept in a separate table
 * for the owner, never written into h419_memory_ownership and never visible to
 * any fish. Display names/labels are ignored on purpose.
 */
import crypto from 'node:crypto';
import { H419_ATTRIBUTION_VERSION } from './h-memory-416-schema.js';

export const H_TARGET_ENV_FORMAT = 'soulheart-h-target-env';
export const H_OWNER_MAP_FORMAT = 'soulheart-h-owner-map';
export const H_RESTORE_PLAN_SCHEMA_VERSION = 1;
export const H_RECOVERY_REPORT_FORMAT = 'soulheart-h-recovery-report';
export const H_RECOVERY_REPORT_SCHEMA_VERSION = 1;
export const H_PRESERVED_OWNERSHIP_STATE = 'preserved-unverified';

const TARGET_STATUSES = new Set(['active', 'archived']);

function sha256(value) { return crypto.createHash('sha256').update(String(value ?? ''), 'utf8').digest('hex'); }
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function isId(value) { return typeof value === 'string' && value.length > 0 && value.trim() === value; }
function isIsoTime(value) { return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value)); }
function canonical(value) { return JSON.stringify(value); }

/**
 * Validate and normalize a target environment document (schema v1).
 *
 * A target environment is an opaque, owner-supplied inventory of stable
 * individual IDs in one workspace. `label`/`name` fields are intentionally not
 * read, validated or copied into the normalized digest.
 */
export function normalizeTargetEnvironment(input) {
  if (!isRecord(input)) return fail('target-environment-invalid');
  if (input.format !== H_TARGET_ENV_FORMAT) return fail('target-environment-format-mismatch', { expected: H_TARGET_ENV_FORMAT });
  if (input.schemaVersion !== H_RESTORE_PLAN_SCHEMA_VERSION) {
    return fail('target-environment-schema-unsupported', { schemaVersion: input.schemaVersion ?? null, supported: [H_RESTORE_PLAN_SCHEMA_VERSION] });
  }
  if (!isId(input.environmentId)) return fail('target-environment-field-required', { field: 'environmentId' });
  if (!isId(input.workspaceId)) return fail('target-environment-field-required', { field: 'workspaceId' });
  if (!isIsoTime(input.generatedAt)) return fail('target-environment-generated-at-invalid');
  if (!Array.isArray(input.individuals)) return fail('target-environment-individuals-invalid');
  const seen = new Set();
  const individuals = [];
  for (let index = 0; index < input.individuals.length; index += 1) {
    const raw = input.individuals[index];
    if (!isRecord(raw) || !isId(raw.ownerId)) return fail('target-environment-owner-invalid', { index });
    if (!isId(raw.workspaceId) || raw.workspaceId !== input.workspaceId) {
      return fail('target-environment-workspace-mismatch', { index });
    }
    if (!TARGET_STATUSES.has(raw.status)) return fail('target-environment-status-invalid', { index });
    if (seen.has(raw.ownerId)) return fail('target-environment-owner-duplicate', { index });
    seen.add(raw.ownerId);
    individuals.push({ ownerId: raw.ownerId, workspaceId: raw.workspaceId, status: raw.status });
  }
  individuals.sort((left, right) => left.ownerId.localeCompare(right.ownerId));
  const environment = {
    format: H_TARGET_ENV_FORMAT, schemaVersion: H_RESTORE_PLAN_SCHEMA_VERSION,
    environmentId: input.environmentId, workspaceId: input.workspaceId, generatedAt: input.generatedAt, individuals,
  };
  return { ok: true, environment, digest: sha256(canonical(environment)) };
}

function environmentResultOf(value) {
  if (isRecord(value) && value.ok === true && isRecord(value.environment)) return value;
  if (value === null || value === undefined) return fail('target-environment-required');
  return normalizeTargetEnvironment(value);
}

/**
 * Validate a confirmed owner map against the archive and target environment.
 *
 * - The map must be confirmed by 'owner' with a parseable timestamp.
 * - It must name this exact archive (id + sha256) and workspace.
 * - Each target owner must exist by stable ID, be active and be in the same
 *   workspace. Two source owners may never map onto one target owner.
 */
export function validateOwnerMap(input, { archive = null, targetEnvironment = null } = {}) {
  if (!isRecord(input)) return fail('owner-map-invalid');
  if (!isRecord(archive)) return fail('archive-required');
  const envResult = environmentResultOf(targetEnvironment);
  if (!envResult.ok) return envResult;
  if (input.format !== H_OWNER_MAP_FORMAT) return fail('owner-map-format-mismatch', { expected: H_OWNER_MAP_FORMAT });
  if (input.schemaVersion !== H_RESTORE_PLAN_SCHEMA_VERSION) {
    return fail('owner-map-schema-unsupported', { schemaVersion: input.schemaVersion ?? null, supported: [H_RESTORE_PLAN_SCHEMA_VERSION] });
  }
  for (const field of ['archiveId', 'archiveSha256', 'workspaceId']) {
    if (!isId(input[field])) return fail('owner-map-field-required', { field });
  }
  if (archive.mode !== 'backup') return fail('owner-map-archive-not-backup', { mode: archive.mode ?? null });
  if (input.archiveId !== archive.archiveId) return fail('owner-map-archive-mismatch');
  if (input.archiveSha256 !== archive.checksum?.value) return fail('owner-map-archive-sha256-mismatch');
  if (input.workspaceId !== archive.scopeId) return fail('owner-map-workspace-mismatch', { field: 'archive' });
  if (input.workspaceId !== envResult.environment.workspaceId) return fail('owner-map-workspace-mismatch', { field: 'target-environment' });
  const confirmed = input.confirmed;
  if (!isRecord(confirmed) || confirmed.by !== 'owner' || !isIsoTime(confirmed.at)) return fail('owner-map-not-confirmed');
  if (!Array.isArray(input.entries)) return fail('owner-map-entries-invalid');
  const individuals = new Map(envResult.environment.individuals.map((individual) => [individual.ownerId, individual]));
  const sources = new Set();
  const targets = new Map();
  const entries = [];
  for (let index = 0; index < input.entries.length; index += 1) {
    const raw = input.entries[index];
    if (!isRecord(raw) || !isId(raw.sourceOwnerId) || !isId(raw.targetOwnerId)) return fail('owner-map-entry-invalid', { index });
    if (sources.has(raw.sourceOwnerId)) return fail('owner-map-source-duplicate', { index });
    sources.add(raw.sourceOwnerId);
    const target = individuals.get(raw.targetOwnerId);
    if (!target) return fail('owner-map-target-unknown', { index });
    if (target.status !== 'active') return fail('owner-map-target-not-active', { index, status: target.status });
    if (target.workspaceId !== input.workspaceId) return fail('owner-map-target-workspace-mismatch', { index });
    if (targets.has(raw.targetOwnerId)) return fail('owner-mapping-conflict', { index });
    targets.set(raw.targetOwnerId, raw.sourceOwnerId);
    entries.push({ sourceOwnerId: raw.sourceOwnerId, targetOwnerId: raw.targetOwnerId });
  }
  entries.sort((left, right) => left.sourceOwnerId.localeCompare(right.sourceOwnerId));
  const ownerMap = {
    format: H_OWNER_MAP_FORMAT, schemaVersion: H_RESTORE_PLAN_SCHEMA_VERSION,
    archiveId: input.archiveId, archiveSha256: input.archiveSha256, workspaceId: input.workspaceId,
    confirmed: { by: 'owner', at: confirmed.at }, entries,
  };
  return {
    ok: true, ownerMap, digest: sha256(canonical(ownerMap)),
    targetEnvironment: envResult.environment, targetEnvironmentDigest: envResult.digest,
  };
}

/**
 * Plan which ownership rows are verified and which stay preserved-unverified.
 *
 * - No target environment / owner map and no resolver: every surviving
 *   ownership row is preserved-unverified (never written to the ownership gate).
 * - Resolver only (legacy unit-test/API compatibility): rows the resolver
 *   accepts become verified; rejected or colliding rows are preserved.
 * - Target environment + owner map: validated first; only rows whose source
 *   owner has a confirmed entry become verified. The caller must fail closed
 *   when validation fails instead of downgrading to "preserve everything".
 */
export function planOwnership({ archive = null, targetEnvironment = null, ownerMap = null, resolveOwner = null } = {}) {
  if (!isRecord(archive)) return fail('archive-required');
  const hasEnvironment = targetEnvironment !== null && targetEnvironment !== undefined;
  const hasMap = ownerMap !== null && ownerMap !== undefined;
  if (hasEnvironment !== hasMap) {
    return fail('target-environment-and-owner-map-required', { hint: 'Provide both a target environment and a confirmed owner map, or neither.' });
  }
  let envResult = null; let mapResult = null; let targetBySource = null;
  if (hasEnvironment) {
    envResult = environmentResultOf(targetEnvironment);
    if (!envResult.ok) return envResult;
    mapResult = validateOwnerMap(ownerMap, { archive, targetEnvironment: envResult });
    if (!mapResult.ok) return mapResult;
    targetBySource = new Map(mapResult.ownerMap.entries.map((entry) => [entry.sourceOwnerId, entry.targetOwnerId]));
  }
  const useResolver = !hasEnvironment && typeof resolveOwner === 'function';
  const attribution = archive.manifest?.attribution;
  const known = Boolean(isRecord(attribution) && attribution.version === H419_ATTRIBUTION_VERSION
    && attribution.mode === 'backup' && attribution.redacted !== true);
  const tables = archive.package?.tables ?? {};
  const rows = Array.isArray(tables.memoryOwnership) ? tables.memoryOwnership : [];
  const memoryTombstones = new Set((tables.tombstones ?? []).filter((row) => row?.kind === 'memory').map((row) => row.object_id));
  const memories = Array.isArray(tables.memories) ? tables.memories : [];
  const survivingMemories = memories.filter((memory) => memory && !memoryTombstones.has(memory.id));
  const surviving = new Set(survivingMemories.map((memory) => memory.id));
  const decisions = [];
  const verifiedRows = [];
  const preservedRows = [];
  let skippedTombstoned = 0;
  const preserve = (row, code) => {
    preservedRows.push({
      memory_id: row.memory_id, workspace_id: row.workspace_id, owner_id: row.owner_id,
      source_conversation_json: row.source_conversation_json ?? null,
      source_audience_json: row.source_audience_json ?? null,
      assigned_at: row.assigned_at, assigned_by: row.assigned_by,
      resolution_code: code,
    });
    decisions.push({ memoryId: row.memory_id, code });
  };
  const cached = new Map();
  const resolveFor = (ownerId) => {
    if (cached.has(ownerId)) return cached.get(ownerId);
    let result;
    try {
      const raw = resolveOwner({ sourceOwnerId: ownerId, workspaceId: archive.scopeId, archiveId: archive.archiveId });
      if (!raw || raw.ok !== true) result = { ok: false, code: raw?.code ?? 'owner-unresolved' };
      else if (typeof raw.ownerId !== 'string' || !raw.ownerId) result = { ok: false, code: 'owner-unresolved' };
      else if (raw.status !== undefined && raw.status !== 'active') result = { ok: false, code: `owner-${raw.status}` };
      else result = { ok: true, ownerId: raw.ownerId };
    } catch { result = { ok: false, code: 'owner-unresolved' }; }
    cached.set(ownerId, result);
    return result;
  };
  const pending = [];
  for (const row of rows) {
    if (!row || !surviving.has(row.memory_id)) { skippedTombstoned += 1; continue; }
    if (hasEnvironment) {
      const target = targetBySource.get(row.owner_id);
      if (!target) preserve(row, 'owner-unmapped');
      else verifiedRows.push({ ...row, owner_id: target });
    } else if (useResolver) {
      const mapped = resolveFor(row.owner_id);
      if (!mapped.ok) preserve(row, mapped.code);
      else pending.push({ row, targetOwnerId: mapped.ownerId });
    } else {
      preserve(row, 'target-environment-unverified');
    }
  }
  if (useResolver) {
    const sourceOwnersByTarget = new Map();
    for (const item of pending) {
      if (!sourceOwnersByTarget.has(item.targetOwnerId)) sourceOwnersByTarget.set(item.targetOwnerId, new Set());
      sourceOwnersByTarget.get(item.targetOwnerId).add(item.row.owner_id);
    }
    const conflictingTargets = new Set();
    for (const [target, sources] of sourceOwnersByTarget) if (sources.size > 1) conflictingTargets.add(target);
    for (const item of pending) {
      if (conflictingTargets.has(item.targetOwnerId)) preserve(item.row, 'owner-mapping-conflict');
      else verifiedRows.push({ ...item.row, owner_id: item.targetOwnerId });
    }
  }
  const codes = {};
  for (const row of preservedRows) codes[row.resolution_code] = (codes[row.resolution_code] ?? 0) + 1;
  let mapping;
  if (!known && rows.length === 0) mapping = 'legacy-archive-unowned';
  else if (verifiedRows.length > 0) mapping = 'target-resolved';
  else mapping = 'preserved-unverified';
  const unownedMemories = Math.max(0, survivingMemories.length - verifiedRows.length);
  return {
    ok: true, known, mapping, verifiedRows, preservedRows, decisions, codes,
    skippedTombstoned, unownedMemories,
    counts: {
      ownershipRows: rows.length, verifiedRows: verifiedRows.length, preservedRows: preservedRows.length,
      unownedMemories, skippedTombstoned,
    },
    targetEnvironment: envResult?.environment ?? null,
    targetEnvironmentDigest: envResult?.digest ?? null,
    ownerMap: mapResult?.ownerMap ?? null,
    ownerMapDigest: mapResult?.digest ?? null,
    resolverUsed: useResolver,
  };
}

function reportSteps({ environment, paths }) {
  const archivePath = paths?.archive ?? '<archive.json>';
  const outPath = paths?.out ?? '<brand-new-directory>';
  const targetFlag = environment ? ` --target ${paths?.target ?? '<target-env.json>'}` : '';
  const mapFlag = environment ? ` --map ${paths?.map ?? '<owner-map.json>'}` : '';
  const reportFlag = paths?.report ? ` --report ${paths.report}` : '';
  const steps = [
    `1. 只读预检：node scripts/h-memory-portable.mjs preflight --archive ${archivePath} --out ${outPath}${targetFlag}${mapFlag}${reportFlag}`,
    `2. 确认后重建到全新目录：node scripts/h-memory-portable.mjs rebuild --archive ${archivePath} --out ${outPath} --confirm${targetFlag}${mapFlag}${reportFlag}`,
    '3. 不要对现有 H 数据目录原地重建、删表或覆盖；--out 必须是全新目录。',
    '4. 重建后由 Host/离线回读核对 ownership、搜索与授权状态；任何鱼的读取都必须另有 active grant。',
    '5. 旧 grant 不激活，grant 绑定不导入；需要在目标鱼/渠道重新确认授权。',
  ];
  if (!environment) {
    steps.push('6. 没有目标环境与经负责人确认的 owner map：归属保持 preserved-unverified，只写入 h419_ownership_preserved，不向任何鱼开放（fishVisible:false）；如需恢复归属，请提供 soulheart-h-target-env v1 与 soulheart-h-owner-map v1。');
  } else {
    steps.push('6. 归属只恢复映射中唯一对应、目标存在、active 且同工作区的 owner；未映射行留在 h419_ownership_preserved，仍不向鱼开放。');
  }
  steps.push('7. 回退不是直接降级：直接降级只会被版本屏障拒绝；请用升级前快照恢复到全新隔离 DSH_HOME（scripts/soulheart-restore-snapshot.mjs），不要覆盖原数据目录。');
  return steps;
}

/**
 * Build a redacted recovery report (never contains memory text, owner IDs,
 * display names, sessions/channels or memory IDs).
 */
export function ownershipReport({
  archive = null, plan = null, mode = 'preflight', generatedAt = null, paths = null,
} = {}) {
  if (!isRecord(archive)) return fail('archive-required');
  if (!isRecord(plan) || plan.ok !== true) return fail('plan-required');
  const base = archive.package?.tables ?? {};
  const counts = plan.counts ?? {};
  const kind = mode === 'rebuild' ? 'rebuild' : 'preflight';
  const environment = plan.targetEnvironment ?? null;
  const map = plan.ownerMap ?? null;
  const report = {
    format: H_RECOVERY_REPORT_FORMAT,
    schemaVersion: H_RECOVERY_REPORT_SCHEMA_VERSION,
    kind,
    ...(generatedAt ? { generatedAt: String(generatedAt) } : {}),
    archive: {
      archiveId: archive.archiveId ?? null,
      sha256: archive.checksum?.value ?? null,
      scopeId: archive.scopeId ?? null,
      mode: archive.mode ?? null,
      schemaVersion: archive.schemaVersion ?? null,
      attributionVersion: archive.manifest?.attribution?.version ?? null,
      attributionKnown: plan.known === true,
    },
    target: environment ? {
      environmentId: environment.environmentId,
      workspaceId: environment.workspaceId,
      digest: plan.targetEnvironmentDigest ?? null,
      individuals: environment.individuals.length,
    } : null,
    ownerMap: map ? {
      digest: plan.ownerMapDigest ?? null,
      confirmedBy: map.confirmed?.by ?? null,
      confirmedAt: map.confirmed?.at ?? null,
      entries: map.entries.length,
    } : null,
    ownership: {
      mapping: plan.mapping,
      fishVisible: plan.verifiedRows.length > 0,
      preservedFishVisible: false,
      counts: {
        ownershipRows: counts.ownershipRows ?? 0,
        verifiedRows: counts.verifiedRows ?? 0,
        preservedRows: counts.preservedRows ?? 0,
        unownedMemories: counts.unownedMemories ?? 0,
        skippedTombstoned: counts.skippedTombstoned ?? 0,
      },
      codes: plan.codes ?? {},
      decisionsCount: plan.decisions?.length ?? 0,
    },
    counts: {
      memories: (base.memories ?? []).length,
      sources: (base.sources ?? []).length,
      grants: (base.grants ?? []).length,
      ownershipRows: counts.ownershipRows ?? 0,
      verifiedRows: counts.verifiedRows ?? 0,
      preservedRows: counts.preservedRows ?? 0,
      unownedMemories: counts.unownedMemories ?? 0,
      skippedTombstoned: counts.skippedTombstoned ?? 0,
      tombstonesRetained: (base.tombstones ?? []).length,
      grantsInactive: true,
      grantBindingsImported: 0,
    },
    codes: plan.codes ?? {},
    checks: {
      grantsActive: 0,
      grantBindings: 0,
      tombstonesRetained: (base.tombstones ?? []).length,
      preservedRowsUnverified: (plan.preservedRows ?? []).length,
    },
    recoverySteps: reportSteps({ environment, paths }),
    notes: [
      '本报告已脱敏：不含记忆正文、个体/归属标识、姓名、会话/渠道标识或记忆 ID。',
      'preserved-unverified 的归属只写入 h419_ownership_preserved，不参与 H 的归属门，任何鱼都不可见；只有负责人可审阅。',
      '已验证归属只来自经负责人确认、稳定 ID 唯一对应、目标个体 active 且同工作区的映射；不按名称、标签或当前选中项猜测。',
      '旧 grant 一律导入为 inactive，grant 绑定从不导出也从不导入；墓碑内容不会复活。',
      '直接降级被版本屏障拒绝只证明屏障生效，不等于安全恢复；安全回退是升级前快照恢复到全新隔离目录后人工核对。',
      '重建/预检只读源档案与显式目标目录；预检不创建 --out 目录。',
    ],
  };
  return { ok: true, report, digest: sha256(canonical(report)) };
}
