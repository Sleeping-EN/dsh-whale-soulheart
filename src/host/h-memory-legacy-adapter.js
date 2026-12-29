/**
 * dsh-memory-engine JSON copy adapter (PA2).
 *
 * Reads only a user-selected JSON snapshot from memory (never a live plugin
 * API or chat log). It preserves the source text verbatim, treats old
 * heat/emotion/boosts/who as external metadata only and never writes back to
 * the old engine or stops it. No network/model/file discovery is performed.
 */
import crypto from 'node:crypto';
import { ensureHMemory416Schema } from './h-memory-416-schema.js';

export const H_LEGACY_ADAPTER_ID = 'dsh-memory-engine-json-copy';
export const H_LEGACY_ADAPTER_VERSION = 2;
export const H_LEGACY_POLICY_VERSION = 1;
export const H_LEGACY_FIELDS = Object.freeze([
  ['id', 'external_id', 'identity'],
  ['text', 'memory.content (verbatim)', 'content'],
  ['kind', 'external_kind + mapped H kind', 'classification'],
  ['ts', 'external_metadata.ts (not forced to occurredAt)', 'external only'],
  ['heat', 'external_metadata.heat', 'external only'],
  ['emotion', 'external_metadata.emotion', 'external only'],
  ['boosts', 'external_metadata.boosts', 'external only'],
  ['createdAt', 'external_metadata.createdAt', 'external only'],
  ['who', 'subject only when present; otherwise unknown', 'optional identity'],
  ['pinned', 'external_metadata.pinned', 'external only'],
  ['weight', 'external_metadata.weight', 'external only'],
  ['stability/lastSeenAt/reviewCount', 'external_metadata', 'external only'],
  ['origin', 'original origin object, legacy_items.external_metadata.origin + raw record + H 4.16 provenance', 'preserved'],
  ['unknown extension fields', 'entire original record and unknownFields list retained verbatim in H 4.16 metadata', 'preserved'],
  ['title/retention/degree/state/daysUntilArchive/preview', 'not interpreted as H state (raw values retained)', 'preserved, not interpreted'],
]);
const REQUIRED = ['id', 'text', 'kind', 'heat', 'emotion', 'boosts'];
const KNOWN_FIELDS = new Set(['id', 'text', 'kind', 'ts', 'heat', 'emotion', 'boosts', 'createdAt', 'who', 'pinned', 'weight', 'stability', 'lastSeenAt', 'reviewCount', 'title', 'retention', 'degree', 'state', 'daysUntilArchive', 'preview', 'origin']);
const DERIVED_FIELDS = new Set(['title', 'retention', 'degree', 'state', 'daysUntilArchive', 'preview']);
const H416_WEIGHT_MAPPING_POLICY = '4.16-weight-map-v1';

function sha256(value) { return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex'); }
function isRecord(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function norm(v) { return String(v ?? '').normalize('NFKC').toLowerCase(); }
function bigrams(text) {
  const s = norm(text).replace(/\s+/g, '');
  const out = new Set();
  for (let i = 0; i + 1 < s.length; i += 1) out.add(s.slice(i, i + 2));
  return out;
}
export function legacyTextSimilarity(left, right) {
  const a = bigrams(left); const b = bigrams(right);
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0; for (const x of a) if (b.has(x)) shared += 1;
  return shared / (a.size + b.size - shared);
}
function mapKind(kind) {
  const k = norm(kind);
  if (/偏好|prefer|like|dislike/.test(k)) return 'preference';
  if (/规则|rule|原则/.test(k)) return 'rule';
  if (/目标|goal/.test(k)) return 'goal';
  if (/摘要|summary|小记/.test(k)) return 'summary';
  if (/状态|state|mood|情绪/.test(k)) return 'state';
  if (/事实|fact|知识|knowledge/.test(k)) return 'fact';
  return 'event';
}
function inputText(raw) {
  if (typeof raw === 'string') return raw;
  try { return JSON.stringify(raw); } catch { return ''; }
}

function sourceTime(value, now) {
  if (value === undefined || value === null) return { raw: value ?? null, iso: null, status: 'missing', precision: null };
  let ms = null;
  let status = 'invalid-format';
  let precision = null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    ms = value; status = 'present-number'; precision = 'millisecond';
  } else if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) { ms = parsed; status = 'normalized-string'; precision = /\d{2}:\d{2}:\d{2}/.test(value) ? 'second-or-better' : 'date-only'; }
  }
  if (ms === null) return { raw: value, iso: null, status, precision: null };
  if (ms < Date.parse('2000-01-01T00:00:00Z') || ms > now + 86400000) status = 'anomaly-preserved';
  return { raw: value, iso: new Date(ms).toISOString(), status, precision };
}

export function parseLegacyCopy(raw, { now = Date.now() } = {}) {
  const text = inputText(raw);
  const fileDigest = sha256(text);
  let root;
  try { root = typeof raw === 'string' ? JSON.parse(raw.replace(/^\uFEFF/u, '')) : raw; }
  catch { return { ok: false, code: 'invalid-json', detail: 'not valid JSON (possibly truncated)', fileDigest }; }
  let items; let format; let data = null;
  if (Array.isArray(root)) {
    items = root; format = 'store-read-array-v1';
  } else if (isRecord(root) && root.ok === false) {
    return { ok: false, code: 'source-reported-failure', fileDigest };
  } else if (isRecord(root) && isRecord(root.data) && Array.isArray(root.data.items)) {
    items = root.data.items; data = root.data; format = 'api-list-v1';
  } else if (isRecord(root) && isRecord(root.data) && Array.isArray(root.data.memories)) {
    items = root.data.memories; data = root.data; format = 'api-list-memories-v1';
  } else {
    return { ok: false, code: 'unrecognized-format', detail: 'expected store.read() array or /api/list {ok:true,data:{items,total}}', fileDigest };
  }
  const issues = [];
  const fieldCounts = {};
  const unmappedFields = new Set();
  const unknownFieldSet = new Set();
  const missingCounts = {};
  const parsedItems = [];
  const seenIds = new Set();
  const declaredTotal = data && Number.isFinite(data.total) ? data.total : null;
  const offset = data && Number.isFinite(data.offset) ? data.offset : 0;
  const limit = data && Number.isFinite(data.limit) ? data.limit : null;
  let validCount = 0;
  for (let index = 0; index < items.length; index += 1) {
    const rawItem = items[index]; const codes = []; const warnings = [];
    if (!isRecord(rawItem)) {
      parsedItems.push({ index, externalId: null, valid: false, codes: ['item-not-object'] });
      issues.push({ index, externalId: null, code: 'item-not-object', blocking: true });
      continue;
    }
    for (const key of Object.keys(rawItem)) {
      fieldCounts[key] = (fieldCounts[key] || 0) + 1;
      if (!KNOWN_FIELDS.has(key)) { unmappedFields.add(key); unknownFieldSet.add(key); }
    }
    const externalId = typeof rawItem.id === 'string' && rawItem.id ? rawItem.id : null;
    for (const field of REQUIRED) {
      if (rawItem[field] === undefined || rawItem[field] === null) {
        codes.push(`missing-${field}`); missingCounts[field] = (missingCounts[field] || 0) + 1;
      }
    }
    if (externalId === null) codes.push('invalid-id');
    if (typeof rawItem.text !== 'string' || !rawItem.text.trim()) codes.push('invalid-text');
    else if (Array.from(rawItem.text).length > 2000) codes.push('text-too-long');
    if (typeof rawItem.kind !== 'string' || !rawItem.kind.trim()) codes.push('invalid-kind');
    const tsState = sourceTime(rawItem.ts, now);
    if (rawItem.ts !== undefined && rawItem.ts !== null) {
      if (tsState.iso === null) warnings.push('invalid-ts-preserved');
      else if (tsState.status === 'anomaly-preserved') warnings.push('time-anomaly');
    }
    if (![1, 2, 3].includes(rawItem.heat)) codes.push('invalid-heat');
    if (!Number.isSafeInteger(rawItem.boosts) || rawItem.boosts < 0) codes.push('invalid-boosts');
    const createdAtState = sourceTime(rawItem.createdAt, now);
    if (rawItem.createdAt !== undefined && rawItem.createdAt !== null) {
      if (createdAtState.iso === null) warnings.push('invalid-createdAt-preserved');
      else if (createdAtState.status === 'anomaly-preserved') warnings.push('createdAt-anomaly');
    }
    if (!Array.isArray(rawItem.emotion) || rawItem.emotion.some((m) => !isRecord(m) || typeof m.tag !== 'string' || !Number.isFinite(m.w))) codes.push('invalid-emotion');
    if (rawItem.who !== undefined && typeof rawItem.who !== 'string') codes.push('invalid-who');
    if (rawItem.pinned !== undefined && typeof rawItem.pinned !== 'boolean') codes.push('invalid-pinned');
    if (rawItem.weight !== undefined && !Number.isFinite(rawItem.weight)) codes.push('invalid-weight');
    if (externalId && seenIds.has(externalId)) codes.push('batch-duplicate-id');
    if (externalId) seenIds.add(externalId);
    const valid = codes.length === 0;
    if (valid) validCount += 1;
    for (const code of codes) issues.push({ index, externalId, code, blocking: true });
    for (const code of warnings) issues.push({ index, externalId, code, blocking: false });
    parsedItems.push({
      index, externalId, valid, codes, warnings,
      text: typeof rawItem.text === 'string' ? rawItem.text : null,
      contentHash: typeof rawItem.text === 'string' ? sha256(rawItem.text) : null,
      kind: typeof rawItem.kind === 'string' ? rawItem.kind : null,
      mappedKind: mapKind(rawItem.kind), ts: rawItem.ts ?? null, heat: rawItem.heat ?? null,
      boosts: rawItem.boosts ?? null, createdAt: rawItem.createdAt ?? null,
      emotion: Array.isArray(rawItem.emotion) ? rawItem.emotion : null,
      who: typeof rawItem.who === 'string' ? rawItem.who : null,
      pinned: rawItem.pinned ?? null, weight: rawItem.weight ?? null,
      origin: rawItem.origin ?? null,
      unknownFields: Object.keys(rawItem).filter((key) => !KNOWN_FIELDS.has(key)).sort(),
      rawRecord: rawItem,
      sourceTimes: {
        sourceRecordAt: tsState.iso, sourceCreatedAt: createdAtState.iso,
        sourceRecordStatus: tsState.status, sourceCreatedAtStatus: createdAtState.status,
        precision: tsState.precision ?? createdAtState.precision,
      },
      metadata: { ts: rawItem.ts ?? null, heat: rawItem.heat ?? null, boosts: rawItem.boosts ?? null,
        createdAt: rawItem.createdAt ?? null, emotion: rawItem.emotion ?? null, who: rawItem.who ?? null,
        pinned: rawItem.pinned ?? null, weight: rawItem.weight ?? null,
        origin: rawItem.origin ?? null,
        stability: rawItem.stability ?? null, lastSeenAt: rawItem.lastSeenAt ?? null, reviewCount: rawItem.reviewCount ?? null },
    });
  }
  if (declaredTotal !== null && declaredTotal !== items.length) {
    issues.push({ index: null, externalId: null, code: 'count-mismatch', blocking: true,
      detail: `declared total ${declaredTotal} != received ${items.length}; provide a complete copy` });
  }
  if (data && (offset > 0 || (limit !== null && items.length < declaredTotal))) {
    issues.push({ index: null, externalId: null, code: 'partial-page', blocking: true,
      detail: `offset=${offset}, limit=${limit}, total=${declaredTotal}; this page is not a complete migration source` });
  }
  const blocking = issues.some((x) => x.blocking && x.index === null);
  return {
    ok: true, format, recognizedVersion: format === 'api-list-v1' ? 'dsh-memory-engine /api/list (unversioned)' : 'dsh-memory-engine store.read() rows (unversioned)',
    fileDigest, declaredTotal, received: items.length, offset, limit, complete: !blocking && (declaredTotal === null || declaredTotal === items.length),
    items: parsedItems, issues, blocking, fieldCounts, missingCounts, unmappedFields: [...unmappedFields].sort(),
    unknownFields: [...unknownFieldSet].sort(),
    derivedFieldsNotImported: [...DERIVED_FIELDS].filter((field) => fieldCounts[field] > 0),
    fields: H_LEGACY_FIELDS,
  };
}

/**
 * Turn a parsed copy into a preview. No write happens here. Apply receives a
 * separate confirmation token from the H service; this module only computes.
 */
export function planLegacyImport(store, parsed, { workspaceId, sourceLibraryId = 'dsh-memory-engine', sourceLabel = 'dsh-memory-engine', targetAudience = ['owner'], selectedExternalIds = null, now = Date.now() } = {}) {
  if (!parsed?.ok) return parsed ?? { ok: false, code: 'invalid-preview' };
  if (parsed.blocking) return { ok: false, code: 'preview-blocked', issues: parsed.issues };
  const selectedSet = Array.isArray(selectedExternalIds) ? new Set(selectedExternalIds.map(String)) : null;
  const existingRows = store.db.prepare(`SELECT li.*, m.content AS live_content, m.status AS live_status
    FROM legacy_items li LEFT JOIN memories m ON m.id=li.memory_id
    WHERE li.source_library_id=? AND li.action='imported' ORDER BY li.id DESC`).all(sourceLibraryId);
  const latestByExternal = new Map();
  for (const row of existingRows) if (!latestByExternal.has(row.external_id)) latestByExternal.set(row.external_id, row);
  const otherLibStmt = store.db.prepare('SELECT DISTINCT source_library_id FROM legacy_items WHERE external_id=? AND source_library_id<>?');
  const existingActive = store.db.prepare("SELECT id, content, kind, status FROM memories WHERE scope_id=? AND status IN ('active','candidate')").all(workspaceId);
  const outItems = [];
  const counts = { total: parsed.items.length, valid: 0, invalid: 0, new: 0, duplicate: 0, changed: 0, conflicting: 0, selected: 0, importable: 0 };
  for (const item of parsed.items) {
    if (!item.valid) { outItems.push({ ...item, status: 'invalid', selectable: false, reason: item.codes?.[0] ?? 'invalid' }); counts.invalid += 1; continue; }
    counts.valid += 1;
    const existing = latestByExternal.get(item.externalId) ?? null;
    const other = otherLibStmt.all(item.externalId, sourceLibraryId).map((r) => r.source_library_id);
    let status = 'new'; let selectable = true; let reason = null;
    if (existing) {
      const liveHash = existing.live_content != null ? sha256(existing.live_content) : null;
      if (!existing.memory_id || existing.live_content == null) { status = 'conflicting'; selectable = false; reason = 'source-id-was-deleted-or-missing'; counts.conflicting += 1; }
      else if (liveHash === item.contentHash) { status = 'duplicate'; selectable = false; reason = 'same-library-same-id-same-content'; counts.duplicate += 1; }
      else { status = 'changed'; selectable = false; reason = 'same-library-same-id-different-content'; counts.changed += 1; }
    } else if (other.length) {
      status = 'new'; selectable = true; reason = 'other-library-same-id-is-distinct'; // library ID is part of identity
    }
    const wasNew = status === 'new';
    if (wasNew) counts.new += 1;
    if (selectedSet && selectable && !selectedSet.has(item.externalId)) { selectable = false; status = 'not-selected'; }
    const suggestions = [];
    if (status === 'new' || status === 'changed') {
      for (const prior of existingActive) {
        if (store.activeMarks(prior.id).some((mark) => mark === 'do_not_infer' || mark === 'reference_only')) continue;
        const sim = legacyTextSimilarity(item.text, prior.content);
        if (sim >= 0.55) suggestions.push({ memoryId: prior.id, similarity: Number(sim.toFixed(3)), status: prior.status, hint: 'fuzzy-suggestion-only' });
      }
      suggestions.sort((a, b) => b.similarity - a.similarity);
    }
    if (status === 'new' && selectable) { counts.selected += 1; counts.importable += 1; }
    outItems.push({ ...item, status, selectable, reason, otherLibrarySameId: other.length ? other : [], suggestions: suggestions.slice(0, 3) });
  }
  return {
    ok: true, previewOnly: true, adapterId: H_LEGACY_ADAPTER_ID, adapterVersion: H_LEGACY_ADAPTER_VERSION,
    policyVersion: H_LEGACY_POLICY_VERSION, sourceLibraryId, sourceLabel, fileDigest: parsed.fileDigest,
    format: parsed.format, recognizedVersion: parsed.recognizedVersion, target: { workspaceId, audience: [...targetAudience] },
    declaredTotal: parsed.declaredTotal, received: parsed.received, complete: parsed.complete,
    counts, fields: parsed.fields, fieldCounts: parsed.fieldCounts, missingCounts: parsed.missingCounts,
    unmappedFields: parsed.unmappedFields, issues: parsed.issues, items: outItems,
    externalMetadataOnly: ['heat', 'boosts', 'emotion', 'createdAt', 'ts', 'pinned', 'weight', 'origin'],
    preserveFullRecord: true, timePolicy: 'source fields are preserved; eventAt stays unset until the owner confirms it',
    weightMappingPolicy: H416_WEIGHT_MAPPING_POLICY,
    authorizationRestored: false, backwardsWrite: false, scannedChatFiles: false, autoDisabledLegacy: false,
    limitations: ['只覆盖此副本所包含的条目；归档/其他页/聊天文件/图关系/原授权不在可识别范围。', '外部注入未知：旧插件若仍独立向 Host 注入，本适配器无法观察或承诺全局只注入一次。', '未知字段与原始记录会保留，但不会把旧 kind/who/权重解释成已核实事实、人物绑定或单次事件。'],
    testedAt: new Date(now).toISOString(),
  };
}

export function normalizeLegacyConfirmationIds(value) {
  if (value === undefined || value === null) return { ok: true, ids: null };
  if (!Array.isArray(value)) return { ok: false, code: 'invalid-selection' };
  const ids = [...new Set(value.filter((x) => typeof x === 'string' && x))];
  if (ids.length === 0) return { ok: false, code: 'invalid-selection' };
  return { ok: true, ids };
}

function insertLegacySelection(store, plan, { actor, batchId, now, faultAfterImportRows = null, afterRowInserted = null } = {}) {
  const at = new Date(now).toISOString();
  const selected = plan.items.filter((item) => item.status === 'new' && item.selectable);
  if (selected.length === 0) return { ok: false, code: 'nothing-to-import' };
  const workspaceId = plan.target.workspaceId;
  const audience = JSON.stringify(plan.target.audience);
  const db = store.db;
  const skipped = plan.counts.total - selected.length;
  db.prepare(`INSERT INTO legacy_batches(id,workspace_id,source_library_id,adapter_id,policy_version,file_digest,target_audience,status,imported_count,skipped_count,plan_json,created_at,applied_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(batchId, workspaceId, plan.sourceLibraryId, plan.adapterId, plan.policyVersion,
    plan.fileDigest, audience, 'applying', 0, skipped,
    JSON.stringify({ counts: plan.counts, target: plan.target, sourceLabel: plan.sourceLabel }), at, null);
  let imported = 0;
  for (const item of selected) {
    const sourceId = `src_${crypto.randomUUID()}`;
    const memoryId = `mem_${crypto.randomUUID()}`;
    const metadata = JSON.stringify(item.metadata ?? {});
    const memory = {
      id: memoryId, kind: item.mappedKind ?? 'event', content: item.text, subject: item.who ?? null,
      subject_kind: 'other', origin_kind: 'imported', audience, recall_weight: 0.5, locked: 0,
      archived_at: null, epistemic: 'observed', confidence: 'low', verification: 'imported-legacy',
      importance: 'normal', status: 'active', valid_from: null, valid_to: null, scope_id: workspaceId,
      current_source_id: sourceId, supersedes_id: null, superseded_by_id: null, created_at: at, updated_at: at,
      created_by: actor, extraction_actor: 'dsh-memory-engine-copy', sensitivity: 'normal',
      idempotency_key: `legacy:${plan.sourceLibraryId}:${item.externalId}:${item.contentHash}`,
    };
    db.prepare(`INSERT INTO sources(id,source_kind,source_module,source_ref,captured_at,occurred_at,content,content_hash,sensitivity,scope_id,grant_id,revoked_at,created_by,created_at,purged_at,idempotency_key)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(sourceId, 'legacy-json-copy', plan.adapterId,
      `${plan.sourceLibraryId}:${item.externalId}`, at, null, item.text, item.contentHash, 'normal', workspaceId,
      null, null, actor, at, null, `legacy-source:${batchId}:${item.externalId}`);
    const fields = ['id', 'kind', 'content', 'subject', 'subject_kind', 'origin_kind', 'audience', 'recall_weight',
      'locked', 'archived_at', 'epistemic', 'confidence', 'verification', 'importance', 'status', 'valid_from',
      'valid_to', 'scope_id', 'current_source_id', 'supersedes_id', 'superseded_by_id', 'created_at', 'updated_at',
      'created_by', 'extraction_actor', 'sensitivity', 'idempotency_key'];
    db.prepare(`INSERT INTO memories(${fields.join(',')}) VALUES (${fields.map(() => '?').join(',')})`).run(...fields.map((field) => memory[field] ?? null));
    db.prepare('INSERT INTO memory_sources(memory_id,source_id,evidence_role) VALUES (?,?,?)').run(memoryId, sourceId, 'supports');
    db.prepare('INSERT INTO memory_versions(memory_id,version_no,snapshot_json,reason,actor,created_at,confirmation_id) VALUES (?,?,?,?,?,?,?)')
      .run(memoryId, 1, JSON.stringify(memory), 'legacy-import', actor, at, batchId);
    db.prepare(`INSERT INTO legacy_items(batch_id,memory_id,source_id,external_id,source_library_id,content_hash,external_kind,external_metadata,action,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(batchId, memoryId, sourceId, item.externalId, plan.sourceLibraryId, item.contentHash, item.kind, metadata, 'imported', at);
    // 4.16: keep the complete source record and its semantic status beside the
    // imported memory without turning old presentation fields into H facts.
    const sourceTimes = item.sourceTimes ?? {};
    db.prepare(`INSERT INTO h416_memory_meta(memory_id,scope_id,layer,pinned,protected,protected_at,protection_reason,
      emotion_json,last_used_at,occurrence_count,first_seen_at,last_seen_at,created_source,updated_at)
      VALUES (?,?,?,?,0,NULL,NULL,?,NULL,1,?,?,?,?)`).run(
      memoryId, workspaceId, 'imported', item.pinned === true ? 1 : 0, JSON.stringify(item.emotion ?? []),
      at, at, 'dsh-memory-engine-copy', at);
    db.prepare(`INSERT INTO h416_times(memory_id,scope_id,event_at,source_record_at,source_created_at,imported_at,modified_at,
      time_zone,precision,status_json,raw_json) VALUES (?,?,NULL,?,?,?,?,?,?,?,?)`).run(
      memoryId, workspaceId, sourceTimes.sourceRecordAt ?? null, sourceTimes.sourceCreatedAt ?? null, at, at, null,
      sourceTimes.precision ?? null, JSON.stringify({
        eventTime: 'unassigned', sourceRecordTime: sourceTimes.sourceRecordStatus ?? 'missing',
        sourceCreatedAt: sourceTimes.sourceCreatedAtStatus ?? 'missing', importTime: 'host-clock',
        boundary: sourceTimes.sourceRecordStatus === 'anomaly-preserved' || sourceTimes.sourceCreatedAtStatus === 'anomaly-preserved'
          ? 'legacy-time-outside-expected-range' : null,
      }), JSON.stringify({ ts: item.metadata?.ts ?? null, createdAt: item.metadata?.createdAt ?? null }));
    const mappingBase = Number.isFinite(item.weight) ? Math.max(0, Math.min(1, item.weight)) : 0.5;
    db.prepare(`INSERT INTO h416_weights(memory_id,scope_id,source_library_id,source_external_id,historical_weight,
      historical_boosts,mapping_base,mapping_policy,mapping_enabled,updated_at) VALUES (?,?,?,?,?,?,?,?,1,?)`).run(
      memoryId, workspaceId, plan.sourceLibraryId, item.externalId, Number.isFinite(item.weight) ? item.weight : null,
      Number.isSafeInteger(item.boosts) && item.boosts > 0 ? item.boosts : 0, mappingBase, H416_WEIGHT_MAPPING_POLICY, at);
    db.prepare(`INSERT INTO h416_legacy_meta(id,scope_id,memory_id,batch_id,memory_source_id,source_library_id,external_id,
      adapter_version,raw_record_json,unknown_fields_json,origin_json,source_version,unsupported_json,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      `hl4_${crypto.randomUUID()}`, workspaceId, memoryId, batchId, sourceId, plan.sourceLibraryId, item.externalId,
      String(plan.adapterVersion ?? H_LEGACY_ADAPTER_VERSION), JSON.stringify(item.rawRecord ?? null),
      JSON.stringify(item.unknownFields ?? []), item.origin === null || item.origin === undefined ? null : JSON.stringify(item.origin),
      plan.recognizedVersion ?? null, JSON.stringify(['presentation fields are retained raw and not interpreted as current H state']), at);
    store.audit({ actor, action: 'legacy.imported', objectId: memoryId, scopeId: workspaceId, reason: 'dsh-memory-engine-copy',
      after: { batchId, externalId: item.externalId, sourceLibraryId: plan.sourceLibraryId, contentHash: item.contentHash } });
    store.queueIndexTx(memoryId, 'upsert', 'legacy-import');
    imported += 1;
    if (typeof afterRowInserted === 'function') afterRowInserted({ imported, memoryId });
    if (faultAfterImportRows !== null && imported >= faultAfterImportRows) throw new Error('injected-legacy-import-failure');
  }
  db.prepare("UPDATE legacy_batches SET status='applied', imported_count=?, applied_at=? WHERE id=?").run(imported, at, batchId);
  return { ok: true, batchId, imported, skipped, counts: plan.counts };
}

export function commitLegacyImport(store, plan, { actor, now = store.now(), faultAfterImportRows = null, afterRowInserted = null } = {}) {
  if (!plan?.ok || plan.previewOnly !== true) return { ok: false, code: 'preview-required' };
  if (plan.items.filter((item) => item.status === 'new' && item.selectable).length === 0) return { ok: false, code: 'nothing-to-import' };
  const batchId = `lb_${crypto.randomUUID()}`;
  let result;
  try {
    ensureHMemory416Schema(store.db);
    store.tx(() => { result = insertLegacySelection(store, plan, { actor, batchId, now, faultAfterImportRows, afterRowInserted }); });
  } catch (error) {
    if (String(error?.message || error).includes('injected-legacy-import-failure')) return { ok: false, code: 'import-failed-rolled-back', rolledBack: true };
    throw error;
  }
  const flush = store.flushIndexJobs();
  return { ...result, indexCleanup: flush.ok ? 'complete' : 'pending' };
}

export function previewLegacyUndo(store, { batchId, workspaceId }) {
  const batch = store.db.prepare('SELECT * FROM legacy_batches WHERE id=?').get(batchId);
  if (!batch) return { ok: false, code: 'not-found' };
  if (batch.workspace_id !== workspaceId) return { ok: false, code: 'not-found' };
  if (!['applied', 'partially-undone', 'undo-blocked', 'undone'].includes(batch.status)) return { ok: false, code: 'batch-not-applied', status: batch.status };
  const items = store.db.prepare('SELECT * FROM legacy_items WHERE batch_id=? AND action=? ORDER BY id').all(batchId, 'imported');
  const currentIds = new Set(items.map((item) => item.memory_id).filter(Boolean));
  const relationRows = store.db.prepare('SELECT from_memory_id,to_memory_id FROM relations').all();
  const sourceRefRows = store.db.prepare('SELECT source_id,memory_id FROM memory_sources').all();
  const deletable = []; const blocked = []; const alreadyRemoved = []; const evaluated = [];
  const comparedFields = ['kind', 'subject', 'subject_kind', 'origin_kind', 'audience', 'recall_weight', 'locked', 'archived_at',
    'epistemic', 'confidence', 'verification', 'importance', 'status', 'valid_from', 'valid_to', 'scope_id', 'current_source_id',
    'supersedes_id', 'superseded_by_id', 'created_by', 'extraction_actor', 'sensitivity', 'idempotency_key'];
  for (const item of items) {
    const memory = item.memory_id ? store.memoryRow(item.memory_id) : null;
    if (!memory) { alreadyRemoved.push({ externalId: item.external_id, memoryId: item.memory_id ?? null }); continue; }
    const reasons = [];
    if (sha256(memory.content) !== item.content_hash) reasons.push('edited-after-import');
    if (memory.locked === 1) reasons.push('locked-after-import');
    const activeReinforcements = store.db.prepare('SELECT COUNT(*) AS n FROM reinforcement_events WHERE memory_id=? AND revoked_at IS NULL').get(item.memory_id).n;
    if (activeReinforcements > 0) reasons.push('reinforced-after-import');
    if (memory.status === 'archived') reasons.push('archived-after-import');
    const versions = store.db.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(version_no),0) AS max_no FROM memory_versions WHERE memory_id=?').get(item.memory_id);
    if (versions.n > 1 || versions.max_no > 1) reasons.push('versions-changed-after-import');
    const markCount = store.db.prepare('SELECT COUNT(*) AS n FROM memory_marks WHERE memory_id=?').get(item.memory_id).n;
    if (markCount > 0) reasons.push('marks-changed-after-import');
    const baseRow = store.db.prepare("SELECT snapshot_json FROM memory_versions WHERE memory_id=? AND reason='legacy-import' ORDER BY version_no LIMIT 1").get(item.memory_id);
    let baseline = null;
    try { baseline = baseRow ? JSON.parse(baseRow.snapshot_json) : null; } catch { baseline = null; }
    if (!baseline) reasons.push('import-baseline-missing');
    else if (comparedFields.some((field) => JSON.stringify(memory[field] ?? null) !== JSON.stringify(baseline[field] ?? null))) reasons.push('metadata-changed-after-import');
    evaluated.push({ item, memory, reasons });
  }
  const relationNeighbors = new Map();
  const addNeighbor = (a, b) => { if (!relationNeighbors.has(a)) relationNeighbors.set(a, new Set()); relationNeighbors.get(a).add(b); };
  for (const row of relationRows) { addNeighbor(row.from_memory_id, row.to_memory_id); addNeighbor(row.to_memory_id, row.from_memory_id); }
  for (const entry of evaluated) {
    const { item, memory, reasons } = entry;
    const sourceDep = sourceRefRows.some((row) => row.source_id === item.source_id && row.memory_id !== item.memory_id && !currentIds.has(row.memory_id));
    const relationDep = [...(relationNeighbors.get(memory.id) ?? [])].some((other) => other !== memory.id && !currentIds.has(other));
    if (sourceDep || relationDep) reasons.push('depended-by-other-memory');
  }
  const protectedIds = new Set(evaluated.filter((entry) => entry.reasons.length > 0).map((entry) => entry.memory.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of evaluated) {
      if (entry.reasons.length > 0) continue;
      const peers = relationNeighbors.get(entry.memory.id) ?? new Set();
      if ([...peers].some((id) => currentIds.has(id) && protectedIds.has(id))) {
        entry.reasons.push('depended-by-protected-batch-item');
        protectedIds.add(entry.memory.id);
        changed = true;
      }
    }
  }
  for (const { item, memory, reasons } of evaluated) {
    if (reasons.length > 0) blocked.push({ externalId: item.external_id, memoryId: item.memory_id, reason: reasons[0], reasons });
    else deletable.push({ externalId: item.external_id, memoryId: memory.id, sourceId: item.source_id });
  }
  return { ok: true, previewOnly: true, batchId, workspaceId, status: batch.status, deletable, blocked, alreadyRemoved,
    counts: { imported: items.length, deletable: deletable.length, blocked: blocked.length, alreadyRemoved: alreadyRemoved.length },
    warning: '撤销只删除该批独占、未锁定、无有效加强、版本/元数据/标签未变且未被其他记录依赖的 H 记忆；blocked 项保留，原模块与原始对话永不删除。' };
}

export function undoRangeOf(preview) {
  return { status: preview.status,
    deletable: preview.deletable.map((x) => x.memoryId).filter(Boolean).sort(),
    blocked: preview.blocked.map((x) => x.memoryId).filter(Boolean).sort(),
    alreadyRemoved: preview.alreadyRemoved.map((x) => x.memoryId).filter(Boolean).sort() };
}

export function applyLegacyUndo(store, { batchId, workspaceId, actor, confirm = false, now = store.now(),
  expectedRange = null, allowedDeletionMemoryIds = null } = {}) {
  if (confirm !== true) return { ok: false, code: 'confirmation-required' };
  if (!expectedRange || !Array.isArray(allowedDeletionMemoryIds)) return { ok: false, code: 'undo-preview-required' };
  const allowedDeletion = new Set(allowedDeletionMemoryIds);
  let outcome = null;
  try {
    store.tx(() => {
      // BEGIN IMMEDIATE makes this recheck and all deletions one serialized
      // SQLite write transaction: a second connection cannot change locks,
      // versions, or relations between the check and the delete.
      const preview = previewLegacyUndo(store, { batchId, workspaceId });
      if (!preview.ok) { outcome = preview; return; }
      const range = undoRangeOf(preview);
      const bounded = preview.deletable.every((item) => allowedDeletion.has(item.memoryId));
      if (JSON.stringify(range) !== JSON.stringify(expectedRange) || !bounded) {
        outcome = { ok: false, code: 'undo-preview-stale', requiresRepreview: true, counts: preview.counts };
        return;
      }
      const removed = []; const alreadyRemoved = []; const at = new Date(now).toISOString();
      const markUndone = store.db.prepare("UPDATE legacy_items SET action='undone', undone_at=? WHERE batch_id=? AND external_id=?");
      for (const item of preview.alreadyRemoved) {
        markUndone.run(at, batchId, item.externalId);
        alreadyRemoved.push(item.externalId);
      }
      for (const item of preview.deletable) {
        if (!allowedDeletion.has(item.memoryId)) {
          outcome = { ok: false, code: 'undo-preview-stale', requiresRepreview: true, counts: preview.counts };
          throw new Error('undo-deletion-bound-exceeded');
        }
        let result;
        try { result = store.deleteMemory({ memoryId: item.memoryId, actor, confirm: true, purgeSourceCopies: true,
          reason: 'legacy-batch-undo', inTransaction: true }); }
        catch (error) { preview.blocked.push({ externalId: item.externalId, memoryId: item.memoryId, reason: 'delete-failed',
          detail: String(error?.message || error).slice(0, 200) }); continue; }
        if (!result.ok) {
          if (!store.memoryRow(item.memoryId)) { markUndone.run(at, batchId, item.externalId); alreadyRemoved.push(item.externalId); continue; }
          preview.blocked.push({ externalId: item.externalId, memoryId: item.memoryId, reason: result.code ?? 'delete-failed' }); continue;
        }
        markUndone.run(at, batchId, item.externalId);
        removed.push(item.externalId);
      }
      const remaining = store.db.prepare("SELECT COUNT(*) AS n FROM legacy_items WHERE batch_id=? AND action='imported'").get(batchId).n;
      const resolved = store.db.prepare("SELECT COUNT(*) AS n FROM legacy_items WHERE batch_id=? AND action='undone'").get(batchId).n;
      const status = remaining === 0 ? 'undone' : resolved > 0 ? 'partially-undone' : 'undo-blocked';
      store.db.prepare('UPDATE legacy_batches SET status=?, undone_at=? WHERE id=?').run(status, at, batchId);
      outcome = { ok: true, batchId, status, removed, alreadyRemoved, blocked: preview.blocked, removedCount: removed.length,
        alreadyRemovedCount: alreadyRemoved.length, blockedCount: preview.blocked.length };
    });
  } catch (error) {
    if (String(error?.message || error) === 'undo-deletion-bound-exceeded') return { ok: false, code: 'undo-preview-stale', requiresRepreview: true };
    return { ok: false, code: 'undo-transaction-failed', rolledBack: true, error: String(error?.message || error).slice(0, 200) };
  }
  if (outcome?.ok) {
    const index = store.flushIndexJobs();
    outcome.indexCleanup = index.ok ? 'complete' : 'pending';
  }
  return outcome;
}

export function listLegacyBatches(store, { workspaceId }) {
  const rows = store.db.prepare('SELECT * FROM legacy_batches WHERE workspace_id=? ORDER BY created_at DESC, id DESC').all(workspaceId);
  return { ok: true, items: rows.map((row) => ({ id: row.id, sourceLibraryId: row.source_library_id, adapterId: row.adapter_id,
    policyVersion: row.policy_version, fileDigest: row.file_digest, targetAudience: JSON.parse(row.target_audience || '[]'),
    status: row.status, importedCount: row.imported_count, skippedCount: row.skipped_count, createdAt: row.created_at,
    appliedAt: row.applied_at, undoneAt: row.undone_at })) };
}
