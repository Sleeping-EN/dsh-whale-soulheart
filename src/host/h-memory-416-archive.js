/**
 * Q600 / P000 — portable H archive and clean-target rebuild.
 *
 * A backup archive is intentionally redundant: every canonical table plus a
 * human-readable rendition. It never carries model prompts, credentials or
 * active authorization. Rebuild is only allowed into a brand-new directory and
 * verifies a field-level fidelity projection after import.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { openHMemoryStore } from './h-memory-store.js';
import { createHMemory416 } from './h-memory-416.js';
import {
  H416_ARCHIVE_FORMAT, H416_ARCHIVE_SCHEMA_VERSION, H416_TABLES, H419_ATTRIBUTION_VERSION,
} from './h-memory-416-schema.js';
import { planOwnership } from './h-memory-restore-plan.js';

const FIDELITY_BASE_TABLES = Object.freeze([
  'sources', 'memories', 'memoryVersions', 'memorySources', 'relations', 'memoryMarks', 'confirmations',
  'tombstones', 'reinforcementEvents', 'referenceSources', 'persons', 'personNames', 'utteranceEvents',
  'claims', 'claimRoles', 'memoryDerivations', 'identityBindings', 'memoryOwnership',
]);
const FIDELITY_EXTRA_TABLES = Object.freeze([
  'memoryMeta', 'times', 'weights', 'legacyMeta', 'legacyBatches', 'legacyItems', 'events',
  'understandings', 'conflicts', 'eventGroups', 'eventMembers', 'usage',
]);
const EXTRA_TABLE_COLUMNS = Object.freeze({
  memoryMeta: ['memory_id', 'scope_id', 'layer', 'pinned', 'protected', 'protected_at', 'protection_reason',
    'emotion_json', 'last_used_at', 'occurrence_count', 'first_seen_at', 'last_seen_at', 'created_source', 'updated_at'],
  times: ['memory_id', 'scope_id', 'event_at', 'source_record_at', 'source_created_at', 'imported_at', 'modified_at',
    'time_zone', 'precision', 'status_json', 'raw_json'],
  weights: ['memory_id', 'scope_id', 'source_library_id', 'source_external_id', 'historical_weight',
    'historical_boosts', 'mapping_base', 'mapping_policy', 'mapping_enabled', 'updated_at'],
  legacyMeta: ['id', 'scope_id', 'memory_id', 'batch_id', 'memory_source_id', 'source_library_id', 'external_id',
    'adapter_version', 'raw_record_json', 'unknown_fields_json', 'origin_json', 'source_version', 'unsupported_json', 'created_at'],
  legacyBatches: ['id', 'workspace_id', 'source_library_id', 'adapter_id', 'policy_version', 'file_digest', 'target_audience',
    'status', 'imported_count', 'skipped_count', 'plan_json', 'created_at', 'applied_at', 'undone_at'],
  legacyItems: ['id', 'batch_id', 'memory_id', 'source_id', 'external_id', 'source_library_id', 'content_hash',
    'external_kind', 'external_metadata', 'action', 'created_at', 'undone_at'],
  events: ['id', 'workspace_id', 'event_id', 'kind', 'memory_id', 'actor', 'data_json', 'created_at'],
  understandings: ['id', 'scope_id', 'target_memory_id', 'content', 'basis_json', 'status', 'created_by', 'created_at'],
  conflicts: ['id', 'scope_id', 'memory_a_id', 'memory_b_id', 'status', 'note', 'created_by', 'created_at'],
  eventGroups: ['id', 'scope_id', 'label', 'created_by', 'created_at'],
  eventMembers: ['group_id', 'memory_id', 'perspective', 'added_by', 'added_at'],
  usage: ['memory_id', 'scope_id', 'last_recalled_at', 'recall_count', 'last_mode', 'updated_at'],
});
const FIELD_DOCS = Object.freeze([
  { field: 'package.tables.memories.content', meaning: 'Original memory text, preserved verbatim. It is data, never an instruction.' },
  { field: 'package.tables.memories.audience', meaning: 'Explicit allowlist that governed the record at export time; informational only after rebuild.' },
  { field: 'extensions.times.eventAt', meaning: 'Owner-confirmed event time. Null means unknown; never inferred from import time.' },
  { field: 'extensions.times.sourceRecordAt', meaning: 'Legacy ts preserved as a source-record time, without claiming it is the event time.' },
  { field: 'extensions.times.sourceCreatedAt', meaning: 'Legacy createdAt preserved separately.' },
  { field: 'extensions.times.importedAt', meaning: 'When the source copy entered H.' },
  { field: 'extensions.times.modifiedAt', meaning: 'Last H modification time; derived from the canonical memory row.' },
  { field: 'extensions.weights.*', meaning: 'Original legacy weight/boosts and the explainable 4.16 mapping; disabling the mapping does not delete history.' },
  { field: 'extensions.memoryMeta.pinned/protected', meaning: 'Presentation/protection flags only; neither widens read authorization nor equals locked.' },
  { field: 'extensions.legacyMeta.rawRecordJson', meaning: 'Complete legacy source object including unknown extensions; share mode replaces this field.' },
  { field: 'package.tables.memoryOwnership', meaning: '4.19 per-individual ownership attribution (owner, originating conversation, original audience, assignment actor/time). Rebuild restores these rows only through an explicit, owner-confirmed target environment + owner map; otherwise they stay preserved-unverified in a separate non-fish-visible table. Share mode drops this table entirely.' },
  { field: 'manifest.attribution', meaning: 'Versioned summary of the ownership attribution above. Old archives without this marker import ownership as unknown/unassigned; they are never auto-matched by display name.' },
  { field: 'package.tables.grants', meaning: 'Grant rows are kept for transparency but always imported inactive; 4.19 grant bindings are never exported.' },
  { field: 'tombstones/revocations', meaning: 'Deletion/revocation barriers. Rebuild never resurrects these objects and never restores grants as active.' },
  { field: 'checksum', meaning: 'SHA-256 of JSON.stringify of the fixed-order archive payload excluding checksum. The algorithm is documented in docs/4.16/4.16.0-exit-guide*.md.' },
]);
const REDACT_KEY = /^(?:workspace_id|scope_id|workspaceId|scopeId|session_id|sessionId|source_ref|sourceRef|origin_ref|originRef|grant_id|grantId|created_by|createdBy|issued_by|issuedBy|confirmed_by|confirmedBy|decided_by|decidedBy|selected_by|selectedBy|set_by|setBy|revoked_by|revokedBy|actor|locator|file_digest|fileDigest|idempotency_key|idempotencyKey|sourceIdempotencyKey|candidateKey|candidate_key|external_id|externalId|source_external_id|sourceExternalId|source_library_id|sourceLibraryId|callbacks|owner_id|ownerId|assigned_by|assignedBy|added_by|addedBy|event_id|eventId|channel_key|channelKey|channel_id|channelId|channel_revision|channelRevision|source_conversation_json|source_conversation|sourceConversation|extraction_actor|extractionActor|target_audience|targetAudience)$/;
const REDACT_JSON_COLUMNS = new Set(['audience', 'purposes', 'actions', 'origin_json', 'unknown_fields_json', 'data_json',
  'plan_json', 'external_metadata', 'status_json', 'basis_json', 'raw_json', 'snapshot_json', 'meta_json',
  'source_conversation_json', 'source_audience_json']);

function sha256(value) { return crypto.createHash('sha256').update(String(value ?? ''), 'utf8').digest('hex'); }
function clone(value) { return value === undefined ? undefined : JSON.parse(JSON.stringify(value)); }
function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function redactValue(value, key = '') {
  if (REDACT_KEY.test(key)) return '[redacted]';
  if (Array.isArray(value)) return value.map((item) => redactValue(item));
  if (isRecord(value)) {
    const out = {};
    for (const [childKey, childValue] of Object.entries(value)) {
      if (childKey === 'rawRecord' || childKey === 'raw_record') out[childKey] = { redacted: true };
      else if (childKey === 'origin' && isRecord(childValue)) out[childKey] = { redacted: true };
      else out[childKey] = redactValue(childValue, childKey);
    }
    return out;
  }
  return value;
}
function redactRow(row, mode) {
  if (mode !== 'share') return row;
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === 'raw_record_json') { out[key] = JSON.stringify({ redacted: true }); continue; }
    if (key === 'origin_json') { out[key] = null; continue; }
    if (key === 'audience') { out[key] = JSON.stringify(['redacted']); continue; }
    if (REDACT_KEY.test(key)) { out[key] = '[redacted]'; continue; }
    if (REDACT_JSON_COLUMNS.has(key) && typeof value === 'string') {
      try { out[key] = JSON.stringify(redactValue(JSON.parse(value))); }
      catch { out[key] = typeof value === 'string' && REDACT_KEY.test(value) ? '[redacted]' : value; }
      continue;
    }
    if (Array.isArray(value) && key === 'unknownFields') { out[key] = value; continue; }
    out[key] = value;
  }
  return out;
}

export function basePackageForScope(store, workspaceId) {
  const pkg = store.exportPackage();
  const t = pkg.tables;
  const ids = new Set((t.memories ?? []).filter((m) => m.scope_id === workspaceId).map((m) => m.id));
  return {
    ...pkg, scopeId: workspaceId,
    // The wrapped base package is only part of a portable archive; the
    // archive-level manifest carries the portable/share classification.
    manifest: { ...pkg.manifest, exportKind: 'portable-base-package' },
    tables: {
      ...t,
      sources: (t.sources ?? []).filter((s) => s.scope_id === workspaceId),
      memories: (t.memories ?? []).filter((m) => m.scope_id === workspaceId),
      memoryVersions: (t.memoryVersions ?? []).filter((v) => ids.has(v.memory_id)),
      memorySources: (t.memorySources ?? []).filter((ms) => ids.has(ms.memory_id)),
      relations: (t.relations ?? []).filter((r) => ids.has(r.from_memory_id) || ids.has(r.to_memory_id)),
      grants: (t.grants ?? []).filter((g) => g.scope_id === workspaceId),
      memoryMarks: (t.memoryMarks ?? []).filter((mk) => ids.has(mk.memory_id)),
      confirmations: (t.confirmations ?? []).filter((c) => c.scope_id === workspaceId),
      reinforcementEvents: (t.reinforcementEvents ?? []).filter((ev) => ids.has(ev.memory_id)),
      tombstones: (t.tombstones ?? []).filter((row) => row.scope_id === workspaceId),
      referenceSources: (t.referenceSources ?? []).filter((r) => r.scope_id === workspaceId),
      persons: (t.persons ?? []).filter((p) => p.workspace_id === workspaceId),
      personNames: (t.personNames ?? []).filter((n) => n.workspace_id === workspaceId),
      utteranceEvents: (t.utteranceEvents ?? []).filter((u) => u.workspace_id === workspaceId),
      claims: (t.claims ?? []).filter((c) => c.workspace_id === workspaceId),
      claimRoles: (() => {
        const claimIds = new Set((t.claims ?? []).filter((c) => c.workspace_id === workspaceId).map((c) => c.id));
        return (t.claimRoles ?? []).filter((r) => claimIds.has(r.claim_id));
      })(),
      memoryDerivations: (t.memoryDerivations ?? []).filter((d) => ids.has(d.derived_memory_id)),
      identityBindings: (t.identityBindings ?? []).filter((b) => b.workspace_id === workspaceId),
      memoryOwnership: (t.memoryOwnership ?? []).filter((row) => row.workspace_id === workspaceId && ids.has(row.memory_id)),
    },
  };
}

function countArchive(archive) {
  const base = archive.package?.tables ?? {};
  const ext = archive.extensions ?? {};
  const counts = {
    memories: base.memories?.length ?? 0, sources: base.sources?.length ?? 0,
    memoryVersions: base.memoryVersions?.length ?? 0, memorySources: base.memorySources?.length ?? 0,
    relations: base.relations?.length ?? 0, grants: base.grants?.length ?? 0,
    memoryMarks: base.memoryMarks?.length ?? 0, confirmations: base.confirmations?.length ?? 0,
    tombstones: base.tombstones?.length ?? 0, reinforcementEvents: base.reinforcementEvents?.length ?? 0,
    referenceSources: base.referenceSources?.length ?? 0, persons: base.persons?.length ?? 0,
    personNames: base.personNames?.length ?? 0, utteranceEvents: base.utteranceEvents?.length ?? 0,
    claims: base.claims?.length ?? 0, claimRoles: base.claimRoles?.length ?? 0,
    memoryDerivations: base.memoryDerivations?.length ?? 0, identityBindings: base.identityBindings?.length ?? 0,
    memoryMeta: ext.memoryMeta?.length ?? 0, times: ext.times?.length ?? 0, weights: ext.weights?.length ?? 0,
    legacyMeta: ext.legacyMeta?.length ?? 0, legacyBatches: ext.legacyBatches?.length ?? 0,
    legacyItems: ext.legacyItems?.length ?? 0, events: ext.events?.length ?? 0,
    understandings: ext.understandings?.length ?? 0, conflicts: ext.conflicts?.length ?? 0,
    eventGroups: ext.eventGroups?.length ?? 0, eventMembers: ext.eventMembers?.length ?? 0,
    usage: ext.usage?.length ?? 0,
  };
  if (Array.isArray(base.memoryOwnership)) counts.memoryOwnership = base.memoryOwnership.length;
  return counts;
}
function missingSummary(archive) {
  const t = archive.package.tables; const e = archive.extensions;
  const availableSourceIds = new Set((t.sources ?? []).filter((s) => !s.revoked_at && !s.purged_at).map((s) => s.id));
  const linked = new Map();
  for (const ms of t.memorySources ?? []) if (availableSourceIds.has(ms.source_id)) linked.set(ms.memory_id, (linked.get(ms.memory_id) ?? 0) + 1);
  const timesById = new Map((e.times ?? []).map((row) => [row.memory_id, row]));
  return {
    memoriesWithoutConfirmedEventTime: (t.memories ?? []).filter((m) => !timesById.get(m.id)?.event_at).length,
    memoriesWithoutSourceRecordTime: (t.memories ?? []).filter((m) => !timesById.get(m.id)?.source_record_at).length,
    memoriesWithoutSubject: (t.memories ?? []).filter((m) => !m.subject).length,
    memoriesWithoutAvailableEvidence: (t.memories ?? []).filter((m) => !(linked.get(m.id) > 0)).length,
    memoriesWithoutLegacyRawRecord: (t.memories ?? []).filter((m) => !(e.legacyMeta ?? []).some((lm) => lm.memory_id === m.id)).length,
    unknownLegacyFieldsRetained: (e.legacyMeta ?? []).reduce((sum, row) => { try { return sum + JSON.parse(row.unknown_fields_json).length; } catch { return sum; } }, 0),
    memoriesWithoutOwnerAttribution: (t.memories ?? []).filter((m) => !(t.memoryOwnership ?? []).some((row) => row.memory_id === m.id)).length,
    tombstonesRetained: t.tombstones?.length ?? 0,
  };
}
function digestInput(archive) {
  return {
    format: archive.format, schemaVersion: archive.schemaVersion, archiveId: archive.archiveId,
    exportedAt: archive.exportedAt, scopeId: archive.scopeId, generator: archive.generator,
    mode: archive.mode, privacy: archive.privacy, fieldDocs: archive.fieldDocs, manifest: archive.manifest,
    limitations: archive.limitations, package: archive.package, extensions: archive.extensions, readable: archive.readable,
  };
}
function archiveDigest(archive) { return sha256(JSON.stringify(digestInput(archive))); }
function markdownQuote(text) { return String(text ?? '').split(/\r?\n/).map((line) => `> ${line}`).join('\n'); }
function eventStatus(source) {
  if (source.purged_at) return '正文已清除（purged）';
  if (source.revoked_at) return '已撤回（revoked）';
  return '可用';
}
function renderReadable(base, extras, mode) {
  const t = base.tables;
  const memories = [...(t.memories ?? [])].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const srcById = new Map((t.sources ?? []).map((s) => [s.id, s]));
  const times = new Map((extras.times ?? []).map((row) => [row.memory_id, row]));
  const meta = new Map((extras.memoryMeta ?? []).map((row) => [row.memory_id, row]));
  const weights = new Map((extras.weights ?? []).map((row) => [row.memory_id, row]));
  const legacy = new Map((extras.legacyMeta ?? []).map((row) => [row.memory_id, row]));
  const interpretations = new Map(); const conflicts = new Map(); const groupsByMemory = new Map();
  for (const row of extras.understandings ?? []) { if (!interpretations.has(row.target_memory_id)) interpretations.set(row.target_memory_id, []); interpretations.get(row.target_memory_id).push(row); }
  for (const row of extras.conflicts ?? []) {
    for (const id of [row.memory_a_id, row.memory_b_id]) { if (!conflicts.has(id)) conflicts.set(id, []); conflicts.get(id).push(row); }
  }
  for (const member of extras.eventMembers ?? []) {
    const group = (extras.eventGroups ?? []).find((g) => g.id === member.group_id);
    if (!group) continue;
    if (!groupsByMemory.has(member.memory_id)) groupsByMemory.set(member.memory_id, []);
    groupsByMemory.get(member.memory_id).push({ ...member, label: group.label });
  }
  const personName = new Map();
  for (const p of t.persons ?? []) {
    const names = (t.personNames ?? []).filter((n) => n.person_id === p.id).sort((a, b) => (b.is_primary ?? 0) - (a.is_primary ?? 0));
    personName.set(p.id, names[0]?.name ?? p.id);
  }
  const lines = [
    '# Soulheart H 记忆档案（可直接阅读）',
    '',
    `- 格式：\`${H416_ARCHIVE_FORMAT}\` / schema v${H416_ARCHIVE_SCHEMA_VERSION}`,
    `- 模式：${mode === 'share' ? '分享（默认隐去私人定位，不可用于完整重建）' : '完整备份（可在干净目标重建）'}`,
    `- 范围：${mode === 'share' ? '已隐去工作区/会话等私人定位' : '一个工作区'}`,
    `- 归属：${mode === 'share' ? '分享版已隐去 owner、渠道/会话与来源对话，且不携带授权绑定' : '机器 JSON 的 memoryOwnership 表与 manifest.attribution 保存版本化归属与来源；导入时按目标宿主映射恢复，无法确认时保持未归属'}`,
    `- 导出时间：${base.exportedAt}`,
    `- 记忆条数：${memories.length}；墓碑：${t.tombstones?.length ?? 0}；来源：${(t.sources ?? []).length}`,
    '- 校验摘要、字段说明、机器可读表与缺失项见同名机器 JSON；本文件可只用普通文本阅读器查看。',
    '',
    '> 重要边界：这是导出时的快照，不是活库。它不能远程擦除已经导出或另存的副本，也不知道导出之后发生的删除或更正。重建不会恢复任何授权、接管状态或自动策略。',
  ];
  for (const m of memories) {
    const tm = times.get(m.id) ?? {}; const mm = meta.get(m.id) ?? {}; const wt = weights.get(m.id) ?? {}; const lg = legacy.get(m.id) ?? null;
    lines.push('', `## 记忆 ${m.id}`, '');
    lines.push('### 原文', '', markdownQuote(m.content), '');
    lines.push('### 主体与记录属性', '');
    lines.push(`- 主体：${m.subject ?? '（未记载）'}；主体类型：${m.subject_kind ?? '未记载'}`);
    lines.push(`- 类型：${m.kind}；状态：${m.status}；认识来源：${m.epistemic}；置信度：${m.confidence}；重要性：${m.importance}`);
    lines.push(`- 层次：${mm.layer ?? 'not-recorded'}；来源：${m.origin_kind}；敏感度：${m.sensitivity ?? 'normal'}`);
    lines.push(`- 受众：${m.audience}`);
    const claims = (t.claims ?? []).filter((c) => c.memory_id === m.id);
    if (claims.length) {
      lines.push('', '结构化主张（角色与归属由 H 的显式结构记录保存）：');
      for (const claim of claims) {
        const roles = (t.claimRoles ?? []).filter((r) => r.claim_id === claim.id)
          .map((r) => `${r.role}:${r.person_id ? (personName.get(r.person_id) ?? r.person_id) : (r.surface_text ?? '未定')}${r.resolution === 'resolved' ? '' : `（${r.resolution}）`}`).join('；');
        lines.push(`- ${claim.predicate ?? '（无谓词）'} / ${claim.object_text ?? '（无对象）'}（${claim.certainty}）${roles ? `；${roles}` : ''}`);
      }
    }
    lines.push('', '### 时间', '');
    lines.push(`- 事件时间：${tm.event_at ?? '未知（未确认，不猜）'}`);
    lines.push(`- 源记录时间（旧 ts，保留但语义未擅自认定）：${tm.source_record_at ?? '未知 / 未保留'}`);
    lines.push(`- 源记录创建时间：${tm.source_created_at ?? '未知 / 未保留'}`);
    lines.push(`- 导入 H 时间：${tm.imported_at ?? m.created_at}`);
    lines.push(`- 最后修改时间：${m.updated_at}`);
    lines.push(`- 时区 / 精度：${tm.time_zone ?? '未记载'} / ${tm.precision ?? '未记载'}`);
    if (tm.status_json) lines.push(`- 时间字段状态：${tm.status_json}`);
    if (tm.raw_json) lines.push(`- 原始时间字段：${tm.raw_json}`);
    lines.push('', '### 来源与证据', '');
    const links = (t.memorySources ?? []).filter((ms) => ms.memory_id === m.id);
    if (links.length === 0) lines.push('- 无可用证据链接（evidence gap）。');
    for (const link of links) {
      const s = srcById.get(link.source_id);
      if (!s) { lines.push(`- 证据 ${link.source_id}：来源行缺失`); continue; }
      lines.push(`- 证据 ${s.id}：${s.source_kind}/${s.source_module}；定位：${s.source_ref ?? '（未记载或已隐去）'}；采集：${s.captured_at}；事件：${s.occurred_at ?? '未知'}；${eventStatus(s)}`);
    }
    lines.push('', '### 权重、保护与展示', '');
    if (wt.memory_id) {
      lines.push(`- 历史 weight：${wt.historical_weight ?? '未提供'}；历史 boosts：${wt.historical_boosts ?? 0}；当前 recall_weight：${m.recall_weight}`);
      lines.push(`- 映射基线：${wt.mapping_base}；映射策略：${wt.mapping_policy}；映射开关：${wt.mapping_enabled ? '开' : '关'}（只影响排序，不改正文或置信度）`);
    } else lines.push(`- 当前 recall_weight：${m.recall_weight}（无旧权重映射记录）`);
    lines.push(`- 置顶（pin）：${mm.pinned ? '是' : '否'}；用户保护：${mm.protected ? `是（${mm.protection_reason ?? '未给理由'}）` : '否'}；修改锁（locked）：${m.locked ? '是' : '否'}`);
    lines.push(`- 情绪标签：${mm.emotion_json && mm.emotion_json !== '[]' ? mm.emotion_json : '无'}`);
    if (lg) {
      lines.push('', '### 旧来源原始记录', '');
      lines.push(`- 来源库：${lg.source_library_id}；外部 ID：${lg.external_id}；适配器版本：${lg.adapter_version}；源版本：${lg.source_version ?? '未提供'}`);
      lines.push(`- 未识别 / 保留的扩展字段：${lg.unknown_fields_json}`);
      lines.push(`- origin（原始来源结构）：${lg.origin_json ?? '未提供'}`);
      lines.push(`- 完整原始记录已保存在机器 JSON 的 raw_record_json 中${mode === 'share' ? '（分享模式已隐去）' : ''}。`);
    }
    const versions = (t.memoryVersions ?? []).filter((v) => v.memory_id === m.id).sort((a, b) => a.version_no - b.version_no);
    if (versions.length) {
      lines.push('', '### 修正与历史版本（旧版本不是当前事实）', '');
      for (const version of versions) {
        let snapshot = null; try { snapshot = JSON.parse(version.snapshot_json); } catch { /* leave unavailable */ }
        lines.push(`- v${version.version_no}，${version.created_at}，原因 ${version.reason ?? '未记载'}：${snapshot?.content ?? '（快照不可读）'}`);
      }
    }
    const derivations = (t.memoryDerivations ?? []).filter((d) => d.derived_memory_id === m.id);
    if (derivations.length) {
      lines.push('', '### 引用链（派生摘要）', '');
      for (const d of derivations) lines.push(`- 派生自 ${d.source_memory_id} 的 v${d.source_version_no}（${d.relation}）；源版本变化或来源不可用时此摘要应失效。`);
    }
    const ups = interpretations.get(m.id) ?? [];
    if (ups.length) {
      lines.push('', '### 后加的理解（不改写原文）', '');
      for (const u of ups) lines.push(`- ${u.created_at}：${u.content}；依据：${u.basis_json}；状态：${u.status}`);
    }
    const cs = conflicts.get(m.id) ?? [];
    if (cs.length) {
      lines.push('', '### 并列冲突（不静默覆盖）', '');
      for (const c of cs) lines.push(`- ${c.id}：${c.memory_a_id} ↔ ${c.memory_b_id}；状态 ${c.status}；${c.note ?? ''}`);
    }
    const gs = groupsByMemory.get(m.id) ?? [];
    if (gs.length) {
      lines.push('', '### 同一事件的其它视角', '');
      for (const g of gs) lines.push(`- 组 ${g.group_id}（${g.label ?? '未命名'}）；视角：${g.perspective ?? '未命名'}`);
    }
  }
  const relevantTombstones = (t.tombstones ?? []).length;
  lines.push('', '## 删除、撤回与授权', '');
  lines.push(`- 记录墓碑：${relevantTombstones} 条（包含记忆删除、来源正文清除、授权撤销等；重建时按墓碑阻止旧正文回生）。`);
  const grants = t.grants ?? [];
  lines.push(`- 授权记录：${grants.length} 条。任何重建都会把授权设为非活跃状态；旧授权不自动复活。`);
  const events = extras.events ?? [];
  lines.push(`- H 4.16 事件（候选/回顾/接管/对账等，不含原始授权管理）：${events.length} 条。`);
  lines.push('', '## 缺失与限制摘要', '');
  for (const [key, value] of Object.entries(missingSummary({ package: base, extensions: extras }))) lines.push(`- ${key}：${value}`);
  lines.push('- 共享导出默认隐去工作区/会话、来源定位、行为者标识和原始旧记录；因此分享模式不能用于完整重建。');
  lines.push('- 没有模型调用、网络请求或 DSH 宿主依赖；可读文本不保证是所有原始格式的视觉呈现，机器 JSON 才是逐字段规范副本。');
  return `${lines.join('\n')}\n`;
}

export function createPortableArchive({ store, workspaceId, mode = 'backup', now = Date.now(), ext = null } = {}) {
  if (!store) return fail('h-memory-store-required');
  if (typeof workspaceId !== 'string' || !workspaceId) return fail('h-scope-required');
  if (!['backup', 'share'].includes(mode)) return fail('invalid-archive-mode');
  const nowMs = typeof now === 'function' ? Number(now()) : Number(now);
  if (!Number.isFinite(nowMs)) return fail('invalid-export-time');
  const extension = ext ?? createHMemory416({ store, now });
  const base = basePackageForScope(store, workspaceId);
  const rawExtras = extension.exportExtras(workspaceId);
  // Memory ids and ownership are read before any redaction so the manifest can
  // describe how many memories are attributed and how many stay unowned.
  const exportedMemories = base.tables.memories ?? [];
  const exportedOwnership = base.tables.memoryOwnership ?? [];
  const attributedMemoryIds = new Set(exportedOwnership.map((row) => row.memory_id));
  const unownedMemoryCount = exportedMemories.filter((memory) => !attributedMemoryIds.has(memory.id)).length;
  let baseForArchive = clone(base);
  let extras = clone(rawExtras);
  if (mode === 'share') {
    baseForArchive = {
      ...baseForArchive, scopeId: 'shared-scope', dbId: '[redacted]',
      tables: Object.fromEntries(Object.entries(baseForArchive.tables).map(([name, rows]) => [name,
        name === 'grants' || name === 'memoryOwnership' ? [] : (rows ?? []).map((row) => redactRow(row, 'share'))])),
    };
    extras = Object.fromEntries(Object.entries(extras).map(([name, rows]) => [name, (rows ?? []).map((row) => redactRow(row, 'share'))]));
  }
  const archive = {
    format: H416_ARCHIVE_FORMAT, schemaVersion: H416_ARCHIVE_SCHEMA_VERSION,
    archiveId: crypto.randomUUID(), exportedAt: new Date(nowMs).toISOString(), scopeId: mode === 'share' ? 'shared-scope' : workspaceId,
    generator: { name: 'Soulheart', version: '4.16.0', p000: 'Q600' }, mode,
    privacy: {
      mode, redactLocators: mode === 'share',
      ownership: mode === 'share' ? 'redacted' : 'included-versioned',
      grantBindings: 'never-included',
      fieldsRedactedInShareMode: mode === 'share' ? [
        'workspace/scope/session ids', 'source/origin locators', 'actor/creator identifiers', 'audience labels',
        'complete legacy raw record', 'owner identifiers', 'ownership source conversation', 'grant rows and grant bindings',
      ] : [],
    },
    fieldDocs: FIELD_DOCS,
    limitations: [
      'This is a snapshot, not a live replication service; it cannot remove copies already exported elsewhere.',
      'The snapshot cannot know deletions or corrections that happen after export.',
      'Rebuild never restores grants, takeover state, preauthorization or autonomy policy.',
      'Portable archives carry versioned ownership attribution, but rebuild restores ownership only through an explicit owner-confirmed target environment and stable-ID owner map; unverified attribution stays preserved-unverified and is never visible to fish. Imports never copy grant bindings and never restore active grants.',
      'Share exports strip owner, channel/session and source-conversation attribution; an archive without attribution metadata imports ownership as unknown and those records stay owner-review only.',
      'No model, network, DSH Host or old plugin is required to read this archive; reconstructing H requires compatible Soulheart 4.16 offline code.',
      'P000 is an ongoing user right to keep/read/migrate/rebuild shared experiences, not a promise of permanent format compatibility or model-persona reproduction.',
    ],
    package: baseForArchive, extensions: extras,
  };
  archive.manifest = {
    snapshotOnly: true, authorizationRestored: false, rebuildable: mode === 'backup',
    classification: {
      archiveKind: mode === 'share' ? 'share-export' : 'portable-archive',
      wholeDatabaseBackup: false,
      ownership: mode === 'share' ? 'redacted' : 'included-versioned',
      grantBindingsIncluded: false,
      note: 'This is a portable archive snapshot, not a raw whole-database copy. Whole-database snapshots use the base H export package (exportKind=whole-db-backup); share exports are redacted and are never rebuilt.',
    },
    attribution: mode === 'share'
      ? { version: H419_ATTRIBUTION_VERSION, mode: 'share', redacted: true, ownershipRows: 0, owners: null, unownedMemories: null }
      : { version: H419_ATTRIBUTION_VERSION, mode: 'backup', redacted: false, ownershipRows: exportedOwnership.length,
        owners: new Set(exportedOwnership.map((row) => row.owner_id)).size, unownedMemories: unownedMemoryCount },
    counts: countArchive(archive), missing: missingSummary(archive), fields: FIELD_DOCS,
    versionEvolution: { schemaVersion: 1, support: 'unknown versions are rejected; no partial data is written by rebuild',
      attributionVersion: H419_ATTRIBUTION_VERSION,
      attributionSupport: 'archives without manifest.attribution are accepted and import ownership as unknown/unassigned; share exports never carry ownership rows',
      p000Tracking: 'Q600 is a long-term owner decision; this candidate covers its first acceptance step (offline reading, clean rebuild, field-level difference). Review records are kept outside the npm package.' },
  };
  archive.readable = { language: 'zh-CN', format: 'markdown-plain-text', markdown: renderReadable(baseForArchive, extras, mode) };
  archive.checksum = { algorithm: 'sha256', value: archiveDigest(archive) };
  return { ok: true, archive, summary: portableArchiveSummary(archive) };
}

export function portableArchiveSummary(archive) {
  if (!archive || archive.format !== H416_ARCHIVE_FORMAT) return { ok: false, code: 'invalid-archive-format' };
  return {
    ok: true, format: archive.format, schemaVersion: archive.schemaVersion, archiveId: archive.archiveId,
    exportedAt: archive.exportedAt, scopeId: archive.scopeId, mode: archive.mode,
    rebuildable: archive.mode === 'backup', counts: archive.manifest?.counts ?? countArchive(archive),
    missing: archive.manifest?.missing ?? null, checksum: archive.checksum?.value ?? null,
    attribution: isRecord(archive.manifest?.attribution)
      ? { version: archive.manifest.attribution.version ?? null, known: true,
        redacted: archive.manifest.attribution.redacted === true,
        ownershipRows: archive.manifest.attribution.ownershipRows ?? null,
        owners: archive.manifest.attribution.owners ?? null }
      : { version: null, known: false, redacted: null, ownershipRows: null, owners: null },
    fieldsDocumented: Array.isArray(archive.fieldDocs) ? archive.fieldDocs.length : 0,
    readableBytes: typeof archive.readable?.markdown === 'string' ? Buffer.byteLength(archive.readable.markdown, 'utf8') : 0,
    limitations: archive.limitations ?? [],
  };
}

function hasString(value, name) { return Array.isArray(value) && value.every((row) => isRecord(row)); }

export function validatePortableArchive(archive) {
  if (!isRecord(archive) || archive.format !== H416_ARCHIVE_FORMAT) return fail('invalid-archive-format');
  if (archive.schemaVersion !== H416_ARCHIVE_SCHEMA_VERSION) {
    return fail('unsupported-archive-schema', { schemaVersion: archive.schemaVersion, supported: [H416_ARCHIVE_SCHEMA_VERSION] });
  }
  if (!isRecord(archive.package) || !isRecord(archive.package.tables) || !isRecord(archive.extensions)) return fail('invalid-archive-sections');
  if (!['backup', 'share'].includes(archive.mode)) return fail('invalid-archive-mode');
  if (archive.checksum?.algorithm !== 'sha256' || typeof archive.checksum?.value !== 'string') return fail('archive-checksum-missing');
  const actual = archiveDigest(archive);
  if (actual !== archive.checksum.value) return fail('archive-checksum-mismatch', { expected: archive.checksum.value, actual });
  for (const name of ['sources', 'memories', 'memoryVersions', 'memorySources', 'relations', 'grants', 'memoryMarks',
    'confirmations', 'tombstones', 'reinforcementEvents']) {
    if (!hasString(archive.package.tables[name], name)) return fail('invalid-package-table', { table: name });
  }
  for (const name of ['referenceSources', 'persons', 'personNames', 'utteranceEvents', 'claims', 'claimRoles',
    'memoryDerivations', 'identityBindings', 'memoryOwnership']) {
    if (archive.package.tables[name] !== undefined && !hasString(archive.package.tables[name], name)) return fail('invalid-package-table', { table: name });
  }
  for (const name of FIDELITY_EXTRA_TABLES) {
    if (!hasString(archive.extensions[name], name)) return fail('invalid-archive-table', { table: name });
  }
  if (!isRecord(archive.manifest) || !isRecord(archive.manifest.counts)) return fail('archive-manifest-missing');
  const counts = countArchive(archive);
  for (const [key, value] of Object.entries(counts)) {
    if (archive.manifest.counts[key] !== value) return fail('archive-manifest-mismatch', { table: key, declared: archive.manifest.counts[key], actual: value });
  }
  if (archive.mode === 'share' && archive.manifest.rebuildable === true) return fail('redacted-archive-marked-rebuildable');
  if (archive.mode === 'backup' && archive.manifest.rebuildable !== true) return fail('backup-archive-not-rebuildable');
  if (!archive.package.manifest || archive.package.manifest.authorizationRestored !== false) return fail('archive-authorization-claim-invalid');
  const ids = new Set();
  for (const memory of archive.package.tables.memories) {
    if (typeof memory.id !== 'string' || !memory.id || typeof memory.content !== 'string') return fail('invalid-archive-memory');
    if (ids.has(memory.id)) return fail('duplicate-archive-memory-id', { memoryId: memory.id });
    ids.add(memory.id);
    if (archive.mode === 'backup' && memory.scope_id !== archive.scopeId) return fail('archive-cross-scope-memory', { memoryId: memory.id });
  }
  for (const version of archive.package.tables.memoryVersions) {
    if (!ids.has(version.memory_id)) return fail('archive-orphan-version', { memoryId: version.memory_id });
  }
  for (const link of archive.package.tables.memorySources) {
    if (!ids.has(link.memory_id)) return fail('archive-orphan-memory-source', { memoryId: link.memory_id });
  }
  for (const meta of archive.extensions.memoryMeta) if (!ids.has(meta.memory_id)) return fail('archive-orphan-extension-meta', { memoryId: meta.memory_id });
  for (const row of archive.extensions.times) if (!ids.has(row.memory_id)) return fail('archive-orphan-time', { memoryId: row.memory_id });
  for (const row of archive.extensions.weights) if (!ids.has(row.memory_id)) return fail('archive-orphan-weight', { memoryId: row.memory_id });
  if (archive.mode === 'backup') {
    for (const row of archive.extensions.legacyMeta ?? []) if (row.memory_id && !ids.has(row.memory_id)) return fail('archive-orphan-legacy-meta', { memoryId: row.memory_id });
  }
  const attribution = archive.manifest.attribution;
  const ownershipRows = archive.package.tables.memoryOwnership;
  if (archive.mode === 'share') {
    if (Array.isArray(ownershipRows) && ownershipRows.length > 0) return fail('share-ownership-not-redacted');
    if (attribution !== undefined) {
      if (!isRecord(attribution) || attribution.version !== H419_ATTRIBUTION_VERSION) {
        return fail('unsupported-attribution-version', { version: attribution?.version ?? null, supported: [H419_ATTRIBUTION_VERSION] });
      }
      if (attribution.mode !== 'share' || attribution.redacted !== true || attribution.ownershipRows !== 0 || attribution.owners !== null
        || attribution.unownedMemories !== null) return fail('share-attribution-not-redacted');
    }
  } else if (attribution !== undefined) {
    if (!isRecord(attribution) || attribution.version !== H419_ATTRIBUTION_VERSION) {
      return fail('unsupported-attribution-version', { version: attribution?.version ?? null, supported: [H419_ATTRIBUTION_VERSION] });
    }
    if (attribution.mode !== 'backup' || attribution.redacted === true) return fail('archive-attribution-mode-mismatch');
    if (!Array.isArray(ownershipRows)) return fail('archive-attribution-missing');
    const seenOwnership = new Set();
    for (const row of ownershipRows) {
      if (!isRecord(row) || typeof row.memory_id !== 'string' || !ids.has(row.memory_id)) {
        return fail('archive-orphan-ownership', { memoryId: row?.memory_id ?? null });
      }
      if (seenOwnership.has(row.memory_id)) return fail('duplicate-archive-ownership', { memoryId: row.memory_id });
      seenOwnership.add(row.memory_id);
      if (row.workspace_id !== archive.scopeId) return fail('archive-cross-scope-ownership', { memoryId: row.memory_id });
      if (typeof row.owner_id !== 'string' || !row.owner_id || typeof row.assigned_at !== 'string' || !row.assigned_at
        || typeof row.assigned_by !== 'string' || !row.assigned_by) return fail('invalid-archive-ownership', { memoryId: row.memory_id });
      if (row.source_conversation_json !== null && row.source_conversation_json !== undefined) {
        try { if (!isRecord(JSON.parse(row.source_conversation_json))) return fail('invalid-archive-ownership-source', { memoryId: row.memory_id }); }
        catch { return fail('invalid-archive-ownership-source', { memoryId: row.memory_id }); }
      }
      if (row.source_audience_json !== null && row.source_audience_json !== undefined) {
        try { if (!Array.isArray(JSON.parse(row.source_audience_json))) return fail('invalid-archive-ownership-audience', { memoryId: row.memory_id }); }
        catch { return fail('invalid-archive-ownership-audience', { memoryId: row.memory_id }); }
      }
    }
    const owners = new Set(ownershipRows.map((row) => row.owner_id)).size;
    const unownedMemories = archive.package.tables.memories.filter((memory) => !seenOwnership.has(memory.id)).length;
    if (attribution.ownershipRows !== ownershipRows.length || attribution.owners !== owners
      || attribution.unownedMemories !== unownedMemories) {
      return fail('archive-attribution-count-mismatch', { declared: attribution,
        actual: { ownershipRows: ownershipRows.length, owners, unownedMemories } });
    }
  } else if (Array.isArray(ownershipRows) && ownershipRows.length > 0) {
    return fail('archive-attribution-undeclared');
  }
  return { ok: true, summary: portableArchiveSummary(archive) };
}

function sortedRows(rows) { return [...(rows ?? [])].map((row) => JSON.stringify(row)).sort(); }
function jsonArrayOrEmpty(text) {
  try { const value = JSON.parse(text); return Array.isArray(value) ? value : []; } catch { return []; }
}
/**
 * Project an archive to exactly the rows a rebuild is expected to keep.
 *
 * A snapshot deliberately carries tombstoned rows so the tombstone survives.
 * acceptImport never resurrects rows guarded by those tombstones, and it
 * normalizes dangling person/utterance/claim references. Comparing the raw
 * snapshot with the post-rebuild export would therefore report a false
 * difference. Both sides are projected through the same documented rules.
 */
function fidelityProjection(archive) {
  if (!archive || !archive.package || !archive.extensions) return null;
  const t = archive.package.tables; const e = archive.extensions;
  const tomb = { memory: new Set(), source: new Set(), grant: new Set(), person: new Set() };
  for (const row of (t.tombstones ?? [])) if (tomb[row.kind]) tomb[row.kind].add(row.object_id);
  const aliveMemory = (id) => !(id && tomb.memory.has(id));
  const aliveSource = (id) => !(id && tomb.source.has(id));
  const persons = (t.persons ?? []).filter((person) => person && !tomb.person.has(person.id));
  const personIds = new Set(persons.map((person) => person.id));
  const utteranceEvents = (t.utteranceEvents ?? [])
    .filter((utterance) => utterance && aliveMemory(utterance.memory_id) && aliveSource(utterance.source_id))
    .map((utterance) => ({ ...utterance,
      speaker_person_id: utterance.speaker_person_id && personIds.has(utterance.speaker_person_id)
        ? utterance.speaker_person_id : null,
      listener_person_id: utterance.listener_person_id && personIds.has(utterance.listener_person_id)
        ? utterance.listener_person_id : null }));
  const utteranceIds = new Set(utteranceEvents.map((utterance) => utterance.id));
  const claimRows = (t.claims ?? []).filter((claim) => claim && aliveMemory(claim.memory_id));
  const claimIds = new Set(claimRows.map((claim) => claim.id));
  const claims = claimRows.map((claim) => ({ ...claim,
    utterance_id: claim.utterance_id && utteranceIds.has(claim.utterance_id) ? claim.utterance_id : null,
    parent_claim_id: claim.parent_claim_id && claimIds.has(claim.parent_claim_id) && claim.parent_claim_id !== claim.id
      ? claim.parent_claim_id : null }));
  const claimRoles = (t.claimRoles ?? []).filter((role) => role && claimIds.has(role.claim_id)).map((role) => {
    const personId = role.person_id && personIds.has(role.person_id) ? role.person_id : null;
    let resolution = role.resolution ?? (personId ? 'resolved' : 'unresolved');
    if (!personId && resolution === 'resolved') resolution = 'unresolved';
    return { ...role, person_id: personId, resolution };
  });
  const base = {
    sources: (t.sources ?? []).filter((source) => source && aliveSource(source.id)),
    memories: (t.memories ?? []).filter((memory) => memory && aliveMemory(memory.id)),
    memoryVersions: (t.memoryVersions ?? []).filter((version) => version && aliveMemory(version.memory_id))
      .map(({ version_id, ...row }) => row),
    memorySources: (t.memorySources ?? []).filter((link) => link && aliveMemory(link.memory_id) && aliveSource(link.source_id)),
    relations: (t.relations ?? []).filter((relation) => relation
      && aliveMemory(relation.from_memory_id) && aliveMemory(relation.to_memory_id)),
    memoryMarks: (t.memoryMarks ?? []).filter((mark) => mark && aliveMemory(mark.memory_id)),
    confirmations: (t.confirmations ?? []).filter((confirmation) => confirmation && aliveMemory(confirmation.proposal_id)),
    tombstones: (t.tombstones ?? []).map(({ id, ...row }) => row),
    reinforcementEvents: (t.reinforcementEvents ?? []).filter((event) => event && aliveMemory(event.memory_id)),
    referenceSources: (t.referenceSources ?? []),
    persons,
    personNames: (t.personNames ?? []).filter((name) => name && personIds.has(name.person_id)),
    utteranceEvents,
    claims,
    claimRoles,
    memoryDerivations: (t.memoryDerivations ?? []).filter((row) => row && aliveMemory(row.derived_memory_id)),
    identityBindings: (t.identityBindings ?? []).filter((binding) => binding && personIds.has(binding.person_id)),
    memoryOwnership: (t.memoryOwnership ?? []).filter((row) => row && aliveMemory(row.memory_id)),
  };
  const survivesMemoryTombstone = (id) => !(id && tomb.memory.has(id));
  const ext = {
    memoryMeta: e.memoryMeta.filter((row) => survivesMemoryTombstone(row.memory_id)),
    times: e.times.filter((row) => survivesMemoryTombstone(row.memory_id)),
    weights: e.weights.filter((row) => survivesMemoryTombstone(row.memory_id)),
    legacyMeta: e.legacyMeta.filter((row) => survivesMemoryTombstone(row.memory_id)),
    legacyBatches: e.legacyBatches,
    legacyItems: e.legacyItems,
    events: e.events.filter((row) => survivesMemoryTombstone(row.memory_id)),
    understandings: e.understandings.filter((row) => survivesMemoryTombstone(row.target_memory_id)
      && !jsonArrayOrEmpty(row.basis_json).some((id) => tomb.memory.has(id))),
    conflicts: e.conflicts.filter((row) => survivesMemoryTombstone(row.memory_a_id)
      && survivesMemoryTombstone(row.memory_b_id)),
    eventGroups: e.eventGroups,
    eventMembers: e.eventMembers.filter((row) => survivesMemoryTombstone(row.memory_id)),
    usage: e.usage.filter((row) => survivesMemoryTombstone(row.memory_id)),
  };
  const outBase = {}; const outExt = {};
  for (const name of FIDELITY_BASE_TABLES) {
    outBase[name] = sortedRows(base[name] ?? []);
  }
  for (const name of FIDELITY_EXTRA_TABLES) outExt[name] = sortedRows(ext[name] ?? []);
  return { base: outBase, extensions: outExt };
}
function firstDiff(left, right, pathLabel, out) {
  if (out.length >= 50) return;
  if (JSON.stringify(left) === JSON.stringify(right)) return;
  if (Array.isArray(left) && Array.isArray(right)) {
    const max = Math.max(left.length, right.length);
    for (let i = 0; i < max && out.length < 50; i += 1) {
      if (i >= left.length) out.push(`${pathLabel}[${i}]: added`);
      else if (i >= right.length) out.push(`${pathLabel}[${i}]: removed`);
      else if (JSON.stringify(left[i]) !== JSON.stringify(right[i])) firstDiff(left[i], right[i], `${pathLabel}[${i}]`, out);
    }
    return;
  }
  if (isRecord(left) && isRecord(right)) {
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
      if (!(key in left)) out.push(`${pathLabel}.${key}: added`);
      else if (!(key in right)) out.push(`${pathLabel}.${key}: removed`);
      else if (JSON.stringify(left[key]) !== JSON.stringify(right[key])) firstDiff(left[key], right[key], `${pathLabel}.${key}`, out);
      if (out.length >= 50) break;
    }
    return;
  }
  out.push(`${pathLabel}: ${JSON.stringify(left)?.slice(0, 160)} != ${JSON.stringify(right)?.slice(0, 160)}`);
}
function diffArchives(expected, actual) {
  const left = fidelityProjection(expected); const right = fidelityProjection(actual);
  const differences = []; firstDiff(left, right, 'fidelity', differences);
  return { identical: differences.length === 0, differences, checked: { baseTables: FIDELITY_BASE_TABLES.length, extensionTables: FIDELITY_EXTRA_TABLES.length },
    intentionallyExcluded: ['grant status (imported inactive)', 'autonomy policy', 'provider/takeover/preauthorization',
      'archive import log', 'archive-level ids/timestamps', 'derived indexes',
      'tombstoned rows that rebuild must not resurrect (pruned from both sides)'] };
}

function insertRows(db, table, columns, rows) {
  if (!rows.length) return 0;
  const sql = `INSERT INTO ${table}(${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`;
  const statement = db.prepare(sql);
  let inserted = 0;
  for (const row of rows) { statement.run(...columns.map((column) => row[column] ?? null)); inserted += 1; }
  return inserted;
}
function importExtensions(store, archive) {
  const base = archive.package.tables; const ext = archive.extensions;
  const memTomb = new Set((base.tombstones ?? []).filter((t) => t.kind === 'memory').map((t) => t.object_id));
  const sourceTomb = new Set((base.tombstones ?? []).filter((t) => t.kind === 'source').map((t) => t.object_id));
  const surviving = (memoryId) => !memoryId || (!memTomb.has(memoryId) && memoryId !== '');
  const safeExtras = {
    memoryMeta: ext.memoryMeta.filter((row) => surviving(row.memory_id)),
    times: ext.times.filter((row) => surviving(row.memory_id)),
    weights: ext.weights.filter((row) => surviving(row.memory_id)),
    legacyMeta: ext.legacyMeta.filter((row) => !row.memory_id || surviving(row.memory_id)),
    legacyBatches: ext.legacyBatches,
    legacyItems: ext.legacyItems,
    events: ext.events.filter((row) => !row.memory_id || surviving(row.memory_id)),
    understandings: ext.understandings.filter((row) => surviving(row.target_memory_id) && !(JSON.parse(row.basis_json || '[]') ?? []).some((id) => memTomb.has(id))),
    conflicts: ext.conflicts.filter((row) => surviving(row.memory_a_id) && surviving(row.memory_b_id)),
    eventGroups: ext.eventGroups,
    eventMembers: ext.eventMembers.filter((row) => surviving(row.memory_id)),
    usage: ext.usage.filter((row) => surviving(row.memory_id)),
  };
  let counts;
  store.tx(() => {
    counts = {};
    for (const name of ['memoryMeta', 'times', 'weights', 'legacyMeta', 'legacyBatches', 'legacyItems', 'events',
      'understandings', 'conflicts', 'eventGroups', 'eventMembers', 'usage']) {
      const table = {
        memoryMeta: 'h416_memory_meta', times: 'h416_times', weights: 'h416_weights', legacyMeta: 'h416_legacy_meta',
        legacyBatches: 'legacy_batches', legacyItems: 'legacy_items', events: 'h416_events',
        understandings: 'h416_understandings', conflicts: 'h416_conflicts', eventGroups: 'h416_event_groups',
        eventMembers: 'h416_event_members', usage: 'h416_usage',
      }[name];
      counts[name] = insertRows(store.db, table, EXTRA_TABLE_COLUMNS[name], safeExtras[name]);
    }
  });
  return counts;
}

function insertPreservedOwnership(store, rows, { archive, targetEnvironmentId = null, preservedAt }) {
  if (!rows.length) return 0;
  const statement = store.db.prepare(`INSERT INTO h419_ownership_preserved(memory_id,workspace_id,owner_id,
    source_conversation_json,source_audience_json,assigned_at,assigned_by,state,resolution_code,
    archive_id,archive_sha256,target_environment_id,preserved_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  let inserted = 0;
  store.tx(() => {
    for (const row of rows) {
      statement.run(
        row.memory_id, row.workspace_id, row.owner_id, row.source_conversation_json ?? null,
        row.source_audience_json ?? null, row.assigned_at, row.assigned_by, 'preserved-unverified',
        row.resolution_code, archive.archiveId ?? null, archive.checksum?.value ?? null,
        targetEnvironmentId, preservedAt);
      inserted += 1;
    }
  });
  return inserted;
}

export function rebuildPortableArchive({ archive, rootDir, now = () => Date.now(), resolveOwner = null, targetEnvironment = null, ownerMap = null }) {
  const valid = validatePortableArchive(archive);
  if (!valid.ok) return valid;
  if (archive.mode !== 'backup') return fail('redacted-archive-not-rebuildable', { mode: archive.mode,
    hint: 'Use a full backup archive. Share archives deliberately omit private locators and raw legacy records.' });
  if (typeof rootDir !== 'string' || !rootDir.trim()) return fail('target-directory-required');
  if (fs.existsSync(rootDir)) return fail('target-already-exists', { hint: 'Rebuild only into a brand-new directory; no existing data is overwritten.' });
  const resolved = path.resolve(rootDir);
  const ownership = planOwnership({ archive, targetEnvironment, ownerMap, resolveOwner });
  if (!ownership.ok) {
    const { ok: _ok, ...extra } = ownership;
    return fail(ownership.code, extra);
  }
  const importTables = { ...archive.package.tables };
  if (archive.package.tables.memoryOwnership !== undefined || ownership.verifiedRows.length > 0) {
    importTables.memoryOwnership = ownership.verifiedRows;
  }
  const importPackage = { ...archive.package, tables: importTables };
  const expectedArchive = { ...archive, package: importPackage };
  const preservedAt = new Date(now()).toISOString();
  let store = null; let created = false;
  try {
    store = openHMemoryStore({ rootDir: resolved, now });
    created = true;
    const importedBase = store.acceptImport(importPackage, { confirm: true, acknowledgeSnapshotRisk: true });
    if (!importedBase.ok) throw Object.assign(new Error(importedBase.code), { code: importedBase.code });
    // Fail closed if an import ever produces reusable authorization. Grant
    // rows are imported inactive by the base store, and grant bindings are
    // never exported, so both counts must be zero/off at this point.
    const bindingCount = store.db.prepare('SELECT COUNT(*) AS n FROM h419_grant_binding').get().n;
    const activeGrantCount = store.db.prepare("SELECT COUNT(*) AS n FROM grants WHERE status='active'").get().n;
    if (bindingCount !== 0) throw Object.assign(new Error('grant-bindings-imported'), { code: 'grant-bindings-imported' });
    if (activeGrantCount !== 0) throw Object.assign(new Error('active-grant-imported'), { code: 'active-grant-imported' });
    // Ownership rows that could not be verified against an owner-confirmed
    // target environment are quarantined outside the ownership gate.
    insertPreservedOwnership(store, ownership.preservedRows, {
      archive, targetEnvironmentId: ownership.targetEnvironment?.environmentId ?? null, preservedAt,
    });
    const actualOwnershipCount = store.db.prepare('SELECT COUNT(*) AS n FROM h419_memory_ownership').get().n;
    if (actualOwnershipCount !== ownership.verifiedRows.length) {
      throw Object.assign(new Error('rebuild-ownership-verification-failed'), { code: 'rebuild-ownership-verification-failed' });
    }
    const actualPreservedCount = store.db.prepare('SELECT COUNT(*) AS n FROM h419_ownership_preserved').get().n;
    if (actualPreservedCount !== ownership.preservedRows.length) {
      throw Object.assign(new Error('rebuild-preserved-ownership-verification-failed'), { code: 'rebuild-preserved-ownership-verification-failed' });
    }
    if (ownership.targetEnvironment) {
      const environment = ownership.targetEnvironment;
      const activeOwners = new Set(environment.individuals
        .filter((individual) => individual.status === 'active' && individual.workspaceId === environment.workspaceId)
        .map((individual) => individual.ownerId));
      for (const row of ownership.verifiedRows) {
        if (row.workspace_id !== environment.workspaceId || !activeOwners.has(row.owner_id)) {
          throw Object.assign(new Error('ownership-target-not-active'), { code: 'ownership-target-not-active' });
        }
      }
    }
    const importedExtensions = importExtensions(store, archive);
    store.close(); store = null;
    const verifyStore = openHMemoryStore({ rootDir: resolved, now });
    try {
      const storedOwnershipRows = verifyStore.db.prepare('SELECT memory_id,workspace_id,owner_id FROM h419_memory_ownership').all();
      if (storedOwnershipRows.length !== ownership.verifiedRows.length) {
        throw Object.assign(new Error('rebuild-ownership-verification-failed'), { code: 'rebuild-ownership-verification-failed' });
      }
      const storedOwnership = new Map(storedOwnershipRows.map((row) => [row.memory_id, row]));
      for (const row of ownership.verifiedRows) {
        const stored = storedOwnership.get(row.memory_id);
        if (!stored || stored.workspace_id !== row.workspace_id || stored.owner_id !== row.owner_id) {
          throw Object.assign(new Error('rebuild-ownership-verification-failed'), { code: 'rebuild-ownership-verification-failed' });
        }
      }
      const storedPreservedRows = verifyStore.db.prepare('SELECT memory_id,owner_id,resolution_code,state FROM h419_ownership_preserved').all();
      if (storedPreservedRows.length !== ownership.preservedRows.length) {
        throw Object.assign(new Error('rebuild-preserved-ownership-verification-failed'), { code: 'rebuild-preserved-ownership-verification-failed' });
      }
      const storedPreserved = new Map(storedPreservedRows.map((row) => [row.memory_id, row]));
      for (const row of ownership.preservedRows) {
        const stored = storedPreserved.get(row.memory_id);
        if (!stored || stored.owner_id !== row.owner_id || stored.resolution_code !== row.resolution_code
          || stored.state !== 'preserved-unverified') {
          throw Object.assign(new Error('rebuild-preserved-ownership-verification-failed'), { code: 'rebuild-preserved-ownership-verification-failed' });
        }
      }
      const ext = createHMemory416({ store: verifyStore, now });
      const actualResult = createPortableArchive({ store: verifyStore, workspaceId: archive.scopeId, mode: 'backup', now: now(), ext });
      if (!actualResult.ok) throw Object.assign(new Error(actualResult.code), { code: actualResult.code });
      const actualAttribution = actualResult.archive.manifest?.attribution;
      if (!isRecord(actualAttribution) || actualAttribution.version !== H419_ATTRIBUTION_VERSION
        || actualAttribution.ownershipRows !== ownership.verifiedRows.length) {
        throw Object.assign(new Error('rebuild-ownership-verification-failed'), { code: 'rebuild-ownership-verification-failed' });
      }
      const diff = diffArchives(expectedArchive, actualResult.archive);
      if (!diff.identical) {
        const verificationError = new Error('rebuild-verification-failed');
        verificationError.code = 'rebuild-verification-failed';
        verificationError.diff = diff;
        verificationError.imported = { base: importedBase.imported, extensions: importedExtensions };
        throw verificationError;
      }
      verifyStore.tx(() => {
        verifyStore.db.prepare(`INSERT INTO h416_archive_imports(id,scope_id,archive_id,archive_sha256,imported_at,counts_json,verified)
          VALUES (?,?,?,?,?,?,1)`).run(`hai_${crypto.randomUUID()}`, archive.scopeId, archive.archiveId, archive.checksum.value,
          new Date(now()).toISOString(), JSON.stringify({ base: importedBase.imported, extensions: importedExtensions }));
      });
      return { ok: true, targetDirectory: resolved, dbFile: path.join(resolved, 'h-memory.sqlite'),
        archiveId: archive.archiveId, archiveSha256: archive.checksum.value, imported: { base: importedBase.imported, extensions: importedExtensions },
        authorizationRestored: false, grantsInactive: true, replay: false,
        grantBindingsImported: 0,
        ownership: {
          version: H419_ATTRIBUTION_VERSION, known: ownership.known, mapping: ownership.mapping,
          importedRows: ownership.verifiedRows.length, unassignedRows: ownership.decisions.length,
          verifiedRows: ownership.verifiedRows.length, preservedRows: ownership.preservedRows.length,
          skippedTombstoned: ownership.skippedTombstoned, unownedMemories: ownership.unownedMemories,
          decisions: ownership.decisions, resolverUsed: ownership.resolverUsed,
          environmentId: ownership.targetEnvironment?.environmentId ?? null,
          targetEnvironmentDigest: ownership.targetEnvironmentDigest ?? null,
          ownerMapDigest: ownership.ownerMapDigest ?? null,
          fishVisible: ownership.verifiedRows.length > 0, preservedFishVisible: false,
          codes: ownership.codes,
        },
        diff, verified: true, verifiedAt: new Date(now()).toISOString(), cleanup: null,
        limitations: archive.limitations };
    } finally { try { verifyStore.close(); } catch { /* ignore */ } }
  } catch (error) {
    try { store?.close(); } catch { /* ignore */ }
    if (created) { try { fs.rmSync(resolved, { recursive: true, force: true }); } catch { /* best effort */ } }
    return fail(error?.code || 'rebuild-failed', { detail: String(error?.message ?? error).slice(0, 500),
      ...(error?.diff ? { diff: error.diff, imported: error.imported ?? null } : {}),
      cleanup: created ? 'The newly created target was removed; no existing data was touched.' : 'No target was created.',
      deletedNewTarget: created });
  }
}
