/**
 * 4.11 individual continuity — pure vocabulary, integrity and readable export.
 *
 * Nothing in this module reads or writes files, invokes a model, or grants
 * execution permissions. A snapshot carries individual content and local
 * references only; A/G policies, H grants and tool/model permissions are never
 * part of the digest target.
 */
import crypto from 'node:crypto';

export const CONTINUITY_SCHEMA_VERSION = 1;
export const CONTINUITY_SNAPSHOT_FORMAT = 'soulheart-continuity-snapshot';
export const CONTINUITY_EXPORT_FORMAT = 'soulheart-individual-profile';
export const CONTINUITY_READABLE_FORMAT = 'soulheart-individual-profile-readable';
export const CONTINUITY_COMPARISON_FORMAT = 'soulheart-continuity-comparison';

export const CONTINUITY_GROUPS = Object.freeze([
  'persona', 'preference', 'expression', 'choice', 'boundary', 'experience',
]);
export const CONTINUITY_GROUP_LABELS = Object.freeze({
  persona: { zh: '人设', en: 'Persona' },
  preference: { zh: '偏好', en: 'Preference' },
  expression: { zh: '表达样本', en: 'Expression sample' },
  choice: { zh: '选择倾向', en: 'Choice tendency' },
  boundary: { zh: '拒绝边界', en: 'Refusal boundary' },
  experience: { zh: '重要经历', en: 'Important experience' },
});
export const CONTINUITY_SUBJECT_ROLES = Object.freeze(['user', 'agent', 'shared', 'other']);
export const CONTINUITY_SAMPLE_KINDS = Object.freeze(['verbatim', 'summary', 'reconstructed']);
export const CONTINUITY_AUTHORIZATION_KEYS = Object.freeze([
  'read', 'sample', 'export', 'sendToModel', 'apply',
]);
export const CONTINUITY_PURPOSES = Object.freeze([
  'model-context', 'compare', 'export', 'apply',
]);
export const CONTINUITY_RETENTION_MODES = Object.freeze(['natural', 'balanced', 'strict']);
export const CONTINUITY_RETENTION_GUIDANCE = Object.freeze({
  natural: 'allow-evolution',
  balanced: 'review-by-item',
  strict: 'prefer-retaining-baseline',
});
// The three retention modes are real apply policies, not labels: each mode
// decides which item groups are carried into I/H by default. The user can
// still override any individual item explicitly (selectedItemIds) or exclude
// it (skipItemIds), and locked items are always retained.
export const CONTINUITY_RETENTION_GROUP_RULES = Object.freeze({
  natural: Object.freeze({ persona: 'locked-only', preference: 'relaxed', expression: 'relaxed', choice: 'relaxed', boundary: 'retained', experience: 'retained' }),
  balanced: Object.freeze({ persona: 'retained', preference: 'retained', expression: 'retained', choice: 'relaxed', boundary: 'retained', experience: 'retained' }),
  strict: Object.freeze({ persona: 'retained', preference: 'retained', expression: 'retained', choice: 'retained', boundary: 'retained', experience: 'retained' }),
});
export const CONTINUITY_SOURCE_KINDS = Object.freeze(['real-model', 'synthetic', 'replay']);

export function continuityRetentionPolicy(retentionMode) {
  const mode = CONTINUITY_RETENTION_MODES.includes(retentionMode) ? retentionMode : 'balanced';
  const groupRules = { ...CONTINUITY_RETENTION_GROUP_RULES[mode] };
  return {
    mode,
    groupRules,
    retainedGroups: CONTINUITY_GROUPS.filter((group) => groupRules[group] === 'retained'),
    lockedOnlyGroups: CONTINUITY_GROUPS.filter((group) => groupRules[group] === 'locked-only'),
    relaxedGroups: CONTINUITY_GROUPS.filter((group) => groupRules[group] === 'relaxed'),
    lockedItemsAlwaysRetained: true,
  };
}

export function continuityRetentionAllowsItem(retentionMode, item) {
  if (item?.locked === true) return true;
  const rule = continuityRetentionPolicy(retentionMode).groupRules[item?.group];
  return rule === 'retained';
}

export function isContinuityRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function cloneContinuity(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

export function emptyContinuityAuthorizations() {
  return { read: false, sample: false, export: false, sendToModel: false, apply: false };
}

export function normalizeContinuityAuthorizations(input) {
  const flags = emptyContinuityAuthorizations();
  if (!isContinuityRecord(input)) return flags;
  for (const key of CONTINUITY_AUTHORIZATION_KEYS) {
    if (input[key] === true) flags[key] = true;
  }
  return flags;
}

export function continuityAuthorizationMissing(authorizations, keys) {
  const flags = normalizeContinuityAuthorizations(authorizations);
  return keys.filter((key) => flags[key] !== true);
}

export function normalizeContinuityPurposeList(input, fallback = [...CONTINUITY_PURPOSES]) {
  if (input === undefined) return [...fallback];
  if (!Array.isArray(input)) return null;
  const purposes = [];
  for (const value of input) {
    if (typeof value !== 'string' || !CONTINUITY_PURPOSES.includes(value)) return null;
    if (!purposes.includes(value)) purposes.push(value);
  }
  return purposes;
}

export function isContinuitySampleKind(value) {
  return typeof value === 'string' && CONTINUITY_SAMPLE_KINDS.includes(value);
}

export function continuityGroupLabel(group, lang = 'zh') {
  return CONTINUITY_GROUP_LABELS[group]?.[lang] ?? group;
}

/** Stable JSON used by snapshot integrity and offline readers. */
export function continuityCanonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  if (typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => continuityCanonicalJson(entry)).join(',')}]`;
  if (typeof value === 'object') {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${continuityCanonicalJson(value[key])}`).join(',')}}`;
  }
  return 'null';
}

export function continuitySha256(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

/**
 * The integrity target deliberately excludes status/confirmation timestamps
 * and provenance after export. It covers exactly the individual content,
 * references, fields and source version that a reader needs to verify.
 */
export function continuitySnapshotDigestTarget(snapshot) {
  if (!isContinuityRecord(snapshot)) return null;
  return {
    format: snapshot.format,
    schemaVersion: snapshot.schemaVersion,
    snapshotId: snapshot.snapshotId,
    individualId: snapshot.individualId,
    baselineId: snapshot.baselineId,
    baselineRevision: snapshot.baselineRevision,
    sourceVersion: snapshot.sourceVersion,
    title: snapshot.title ?? null,
    createdAt: snapshot.createdAt,
    items: snapshot.items ?? [],
    moduleReferences: snapshot.moduleReferences ?? [],
    timeline: snapshot.timeline ?? [],
    markers: snapshot.markers ?? [],
    localReferences: snapshot.localReferences ?? [],
  };
}

export function continuitySnapshotIntegrity(snapshot) {
  const target = continuitySnapshotDigestTarget(snapshot);
  if (!target) return null;
  return continuitySha256(continuityCanonicalJson(target));
}

export function verifyContinuitySnapshotIntegrity(snapshot) {
  if (!isContinuityRecord(snapshot) || typeof snapshot.integrity !== 'string') return false;
  return continuitySnapshotIntegrity(snapshot) === snapshot.integrity;
}

/** Extract the portable snapshot from either a snapshot or an export document. */
export function continuitySnapshotFromDocument(document) {
  if (!isContinuityRecord(document)) return null;
  if (document.format === CONTINUITY_EXPORT_FORMAT && isContinuityRecord(document.snapshot)) {
    return document.snapshot;
  }
  if (document.format === CONTINUITY_SNAPSHOT_FORMAT) return document;
  return null;
}

export function continuityExportIntegrity(document) {
  if (!isContinuityRecord(document)) return null;
  const snapshot = continuitySnapshotFromDocument(document);
  if (!snapshot) return null;
  return shaOrNull(continuityCanonicalJson({
    format: document.format,
    schemaVersion: document.schemaVersion,
    exportedAt: document.exportedAt,
    snapshot: continuitySnapshotDigestTarget(snapshot),
    dependencies: document.dependencies ?? [],
    omitted: document.omitted ?? [],
    recoveryInstructions: document.recoveryInstructions ?? [],
  }));
}

function shaOrNull(text) {
  return typeof text === 'string' ? continuitySha256(text) : null;
}

export function continuitySnapshotIds(snapshot) {
  const ids = new Set();
  for (const item of Array.isArray(snapshot?.items) ? snapshot.items : []) {
    if (typeof item?.sourceItemId === 'string') ids.add(item.sourceItemId);
    if (typeof item?.id === 'string') ids.add(item.id);
  }
  return [...ids];
}

/**
 * Human-readable projection of an open export. It intentionally does not
 * include any executable grant, credential, policy or hidden prompt payload.
 */
export function renderContinuityReadable(document, lang = 'zh') {
  const snapshot = continuitySnapshotFromDocument(document);
  if (!snapshot) return null;
  const zh = lang !== 'en';
  const lines = [];
  const L = (a, b) => (zh ? a : b);
  lines.push(`# ${L('Soulheart 个体档案导出', 'Soulheart individual profile export')}`);
  lines.push('');
  lines.push(`- ${L('格式', 'Format')}: \`${document?.format === CONTINUITY_EXPORT_FORMAT ? CONTINUITY_EXPORT_FORMAT : snapshot.format}\` / schema ${snapshot.schemaVersion}`);
  lines.push(`- ${L('快照', 'Snapshot')}: \`${snapshot.snapshotId}\``);
  lines.push(`- ${L('标题', 'Title')}: ${snapshot.title || L('未命名', 'Untitled')}`);
  lines.push(`- ${L('创建', 'Created')}: ${snapshot.createdAt || 'unknown'}`);
  lines.push(`- ${L('确认', 'Confirmed')}: ${snapshot.confirmedAt || L('未确认（不可用于恢复）', 'not confirmed (not restorable)')}`);
  lines.push(`- ${L('来源版本', 'Source version')}: ${snapshot.sourceVersion || 'unknown'}`);
  lines.push(`- ${L('完整性 SHA-256', 'Integrity SHA-256')}: \`${snapshot.integrity || 'missing'}\``);
  lines.push(`- ${L('完整性校验', 'Integrity check')}: ${verifyContinuitySnapshotIntegrity(snapshot) ? L('通过', 'passed') : L('失败', 'failed')}`);
  lines.push('');
  lines.push(`## ${L('可携带内容', 'Carried content')}`);
  const items = Array.isArray(snapshot.items) ? snapshot.items : [];
  if (items.length === 0) lines.push(L('（无）', '(none)'));
  for (const entry of items) {
    const item = entry?.item ?? entry;
    const carry = entry?.carryMode === 'copy' ? L('副本', 'copy') : L('本地引用', 'local reference');
    lines.push(`- **${L(continuityGroupLabel(item.group, 'zh'), continuityGroupLabel(item.group, 'en'))} / ${item.label || item.key || item.id || 'unknown'}** — ${carry}; ${L('主体', 'subject')}: ${item.subject || 'unknown'}; ${L('类型', 'kind')}: ${item.sampleKind || 'unknown'}`);
    if (entry?.carryMode === 'copy' && entry?.item) {
      lines.push(`  - ${L('当前内容', 'Current')}: ${String(entry.item.current?.text ?? '').replace(/\n/g, ' ')}`);
      if (entry.item.original?.text && entry.item.original.text !== entry.item.current?.text) {
        lines.push(`  - ${L('原始底稿', 'Original')}: ${String(entry.item.original.text).replace(/\n/g, ' ')}`);
      }
    } else {
      lines.push(`  - ${L('引用', 'Reference')}: ${entry?.reference?.baselineId || 'unknown'} / ${entry?.sourceItemId || item.id || 'unknown'}`);
    }
  }
  const refs = Array.isArray(snapshot.moduleReferences) ? snapshot.moduleReferences : [];
  lines.push('');
  lines.push(`## ${L('模块引用（默认不复制）', 'Module references (not copied by default)')}`);
  if (refs.length === 0) lines.push(L('（无）', '(none)'));
  for (const ref of refs) {
    lines.push(`- ${ref.module || '?'} / ${ref.label || ref.refId || 'unknown'} — ${ref.copied ? L('已携带副本', 'copy included') : L('未携带副本，跨设备/外部环境可能缺失', 'no copy included; may be missing outside this device')}`);
    if (ref.copied && ref.content !== null && ref.content !== undefined) {
      const contentText = typeof ref.content === 'string' ? ref.content : JSON.stringify(ref.content);
      lines.push(`  - ${L('副本内容', 'Copied content')}: ${String(contentText).replace(/\n/g, ' ')}`);
    }
  }
  const omitted = Array.isArray(document?.omitted) ? document.omitted : [];
  lines.push('');
  lines.push(`## ${L('未导出与恢复依赖', 'Not exported / recovery dependencies')}`);
  if (omitted.length === 0) lines.push(L('（未列出额外缺口）', '(no additional omissions listed)'));
  for (const gap of omitted) lines.push(`- ${gap.code || 'gap'}: ${gap.label || gap.detail || ''}`);
  const dependencies = Array.isArray(document?.dependencies) ? document.dependencies : [];
  if (dependencies.length === 0) lines.push(L('- 恢复时需由使用者确认本地 Soulheart/DSH 兼容性与授权；本文件不包含执行授权。', '- Restore requires the user to confirm local Soulheart/DSH compatibility and consent; no execution grants are included.'));
  for (const dep of dependencies) lines.push(`- ${dep.name || dep.kind || 'dependency'} ${dep.minimum || dep.version || ''}: ${dep.detail || ''}`);
  lines.push('');
  lines.push(`## ${L('独立恢复说明', 'Standalone recovery notes')}`);
  const instructions = Array.isArray(document?.recoveryInstructions) ? document.recoveryInstructions : [];
  for (const line of instructions) lines.push(`- ${line}`);
  lines.push(`- ${L('此文件是开放 JSON 的内容投影，不是可执行授权；心海/DSH 不会因导入自动恢复心跳、主动沟通、工具或模型调用权限。', 'This is a readable projection of open JSON, not an executable grant. Importing it never restores heartbeat, proactive messaging, tools or model-call permissions.')}`);
  lines.push('');
  return lines.join('\n');
}

export default {
  CONTINUITY_SCHEMA_VERSION,
  CONTINUITY_SNAPSHOT_FORMAT,
  CONTINUITY_EXPORT_FORMAT,
  CONTINUITY_READABLE_FORMAT,
  CONTINUITY_GROUPS,
  CONTINUITY_GROUP_LABELS,
  CONTINUITY_SUBJECT_ROLES,
  CONTINUITY_SAMPLE_KINDS,
  CONTINUITY_AUTHORIZATION_KEYS,
  CONTINUITY_PURPOSES,
  CONTINUITY_RETENTION_MODES,
  CONTINUITY_RETENTION_GUIDANCE,
  CONTINUITY_RETENTION_GROUP_RULES,
  continuityRetentionPolicy,
  continuityRetentionAllowsItem,
  CONTINUITY_SOURCE_KINDS,
  continuityCanonicalJson,
  continuitySha256,
  continuitySnapshotDigestTarget,
  continuitySnapshotIntegrity,
  verifyContinuitySnapshotIntegrity,
  continuitySnapshotFromDocument,
  continuityExportIntegrity,
  renderContinuityReadable,
};
