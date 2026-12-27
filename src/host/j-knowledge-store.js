/**
 * J independent knowledge store. It has its own SQLite file and never writes
 * through H's private tables. All reads first resolve the Host-derived scope;
 * no query, cache key or object id can grant a workspace/audience by itself.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const J_KNOWLEDGE_SCHEMA_VERSION = 1;
export const J_EXPORT_FORMAT = 'soulheart-j-knowledge-export';
export const J_GRANT_ACTIONS = Object.freeze(['list', 'search', 'read', 'verify', 'export', 'propose-learning']);
const LEARNING_STAGES = Object.freeze(['contact', 'collect', 'understanding', 'application', 'reflection']);
const STAGE_SET = new Set(LEARNING_STAGES);
const MAX_TEXT = 2 * 1024 * 1024;

const DDL = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS j_tombstones (kind TEXT NOT NULL, object_id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(kind, object_id));
CREATE TABLE IF NOT EXISTS j_import_batches (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, package_id TEXT NOT NULL, package_version TEXT NOT NULL,
  package_digest TEXT NOT NULL, visibility TEXT NOT NULL, domain_id TEXT NOT NULL, provider TEXT NOT NULL,
  imported_at TEXT NOT NULL, source_count INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active'
);
CREATE TABLE IF NOT EXISTS j_sources (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, domain_id TEXT NOT NULL, visibility TEXT NOT NULL,
  source_key TEXT NOT NULL, version TEXT NOT NULL, title TEXT NOT NULL, publisher TEXT, license TEXT,
  package_id TEXT, package_version TEXT, provider TEXT NOT NULL,
  topics_json TEXT NOT NULL DEFAULT '[]', valid_from TEXT, valid_until TEXT,
  supersedes_json TEXT NOT NULL DEFAULT '[]', conflicts_json TEXT NOT NULL DEFAULT '[]',
  file_digest TEXT NOT NULL, import_batch_id TEXT, imported_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  locked INTEGER NOT NULL DEFAULT 0, rank_weight REAL NOT NULL DEFAULT 1, removed_at TEXT,
  UNIQUE(workspace_id, source_key, version)
);
CREATE TABLE IF NOT EXISTS j_sections (
  id TEXT PRIMARY KEY, source_id TEXT NOT NULL, ordinal INTEGER NOT NULL, title TEXT NOT NULL,
  locator TEXT NOT NULL, text TEXT NOT NULL, claims_json TEXT NOT NULL DEFAULT '[]', topics_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(source_id, ordinal)
);
CREATE INDEX IF NOT EXISTS j_sections_source ON j_sections(source_id);
CREATE TABLE IF NOT EXISTS j_grants (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, grantee_workspace_id TEXT NOT NULL, subject_id TEXT NOT NULL,
  domain_id TEXT, actions_json TEXT NOT NULL, purposes_json TEXT NOT NULL DEFAULT '["*"]',
  expires_at TEXT, revoked_at TEXT, note TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS j_learning_directions (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, session_id TEXT, topic TEXT NOT NULL, query TEXT NOT NULL,
  domain_ids_json TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'active',
  daily_limit INTEGER NOT NULL DEFAULT 1, cooldown_ms INTEGER NOT NULL DEFAULT 86400000,
  max_sources_per_run INTEGER NOT NULL DEFAULT 3, model_enabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_run_at TEXT, version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS j_learning_runs (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, direction_id TEXT, trigger TEXT NOT NULL,
  event_id TEXT, status TEXT NOT NULL, reason TEXT, at TEXT NOT NULL, evidence_json TEXT NOT NULL DEFAULT '[]',
  note_id TEXT, source_count INTEGER NOT NULL DEFAULT 0, UNIQUE(workspace_id, event_id)
);
CREATE TABLE IF NOT EXISTS j_notes (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, direction_id TEXT, kind TEXT NOT NULL,
  title TEXT NOT NULL, content TEXT NOT NULL, author_kind TEXT NOT NULL, method TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private', status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, retracted_at TEXT, supersedes_note_id TEXT
);
CREATE TABLE IF NOT EXISTS j_note_sources (note_id TEXT NOT NULL, source_id TEXT NOT NULL, PRIMARY KEY(note_id, source_id));
CREATE TABLE IF NOT EXISTS j_note_stages (note_id TEXT NOT NULL, stage TEXT NOT NULL, at TEXT NOT NULL, evidence_json TEXT NOT NULL DEFAULT '{}', PRIMARY KEY(note_id, stage));
CREATE TABLE IF NOT EXISTS j_questions (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, direction_id TEXT, question TEXT NOT NULL,
  context TEXT, source_ids_json TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS j_learning_proposals (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, session_id TEXT, proposer_id TEXT NOT NULL,
  purpose TEXT NOT NULL, signature TEXT NOT NULL, topic TEXT NOT NULL, query TEXT NOT NULL,
  domain_ids_json TEXT NOT NULL DEFAULT '[]', daily_limit INTEGER NOT NULL DEFAULT 1,
  cooldown_ms INTEGER NOT NULL DEFAULT 86400000, max_sources_per_run INTEGER NOT NULL DEFAULT 3,
  model_enabled INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending', reason TEXT,
  direction_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, decided_at TEXT
);
CREATE INDEX IF NOT EXISTS j_learning_proposals_workspace ON j_learning_proposals(workspace_id, status, created_at);
CREATE TABLE IF NOT EXISTS j_legacy_migrations (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, provider_id TEXT NOT NULL, reference_id TEXT NOT NULL,
  source_id TEXT NOT NULL, title TEXT, locator TEXT, digest TEXT, note TEXT,
  source_status TEXT, created_by TEXT, created_at TEXT NOT NULL, UNIQUE(workspace_id, provider_id, reference_id)
);
`;

function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function nowIso(now) { return new Date(now()).toISOString(); }
function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function clampInt(value, min, max, fallback) {
  const n = Number(value); return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
function scopeOf(scope) {
  const workspaceId = typeof scope?.workspaceId === 'string' ? scope.workspaceId
    : (typeof scope?.scopeId === 'string' ? scope.scopeId : null);
  if (!workspaceId) return null;
  const isOwner = !scope.contextAudience || scope.contextAudience === 'owner' || scope.contextAudience === '*' || scope.owner === true;
  const actor = typeof scope.actor === 'string' && scope.actor ? scope.actor : (isOwner ? `workspace:${workspaceId}` : null);
  return { workspaceId, isOwner, actor, contextAudience: scope.contextAudience ?? 'owner' };
}
function normalizePurpose(value) { return typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : null; }
function sourceRecordId(workspaceId, sourceKey, version) {
  return `jsrc_${sha256(`${workspaceId}\u0000${sourceKey}\u0000${version}`).slice(0, 24)}`;
}
function sectionRecordId(sourceId, ordinal, locator, text) {
  return `jsec_${sha256(`${sourceId}\u0000${ordinal}\u0000${locator}\u0000${sha256(text)}`).slice(0, 24)}`;
}
function parseJson(value, fallback) { try { const parsed = JSON.parse(value); return parsed ?? fallback; } catch { return fallback; } }
function uniqueTokens(value) { return [...new Set(value)]; }

/** Lexical tokens only; no semantic claim is made from a keyword match. */
export function jKnowledgeTokens(input) {
  const normalized = String(input ?? '').normalize('NFKC').toLowerCase();
  const tokens = [];
  for (const match of normalized.matchAll(/[a-z0-9]+(?:[._-][a-z0-9]+)*/g)) {
    if (match[0].length >= 2 || /^\d+$/.test(match[0])) tokens.push(match[0]);
  }
  for (const match of normalized.matchAll(/[\u3400-\u9fff]+/g)) {
    const run = match[0];
    if (run.length === 1) tokens.push(run);
    else for (let index = 0; index < run.length - 1; index += 1) tokens.push(run.slice(index, index + 2));
  }
  const stop = new Set(['的', '了', '是', '在', '和', '与', '及', '对', '于', '中', '为', '有', '也', '就', '都', '而', '之', '其', '这', '那', '个', '把', '被', '从', '到', '等', '或', '但', '可以', '如果', '我们', '他们', '一个', '一种', '这个', '那个', '以及', '并且']);
  return uniqueTokens(tokens.filter((token) => !stop.has(token)));
}
function overlapCount(claimTokens, targetTokens) {
  const target = new Set(targetTokens); return claimTokens.filter((token) => target.has(token)).length;
}
function validityOf(row, atMs) {
  const from = row.valid_from ? Date.parse(row.valid_from) : null;
  const until = row.valid_until ? Date.parse(row.valid_until) : null;
  if (Number.isFinite(from) && atMs < from) return { state: 'not-yet-effective', validFrom: row.valid_from, validUntil: row.valid_until };
  if (Number.isFinite(until) && atMs > until) return { state: 'expired', validFrom: row.valid_from, validUntil: row.valid_until };
  return { state: 'current', validFrom: row.valid_from, validUntil: row.valid_until };
}
function snippetFor(text, tokens, maxLen = 320) {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= maxLen) return flat;
  const lower = flat.toLowerCase();
  let at = -1;
  for (const token of tokens) { const index = lower.indexOf(token); if (index >= 0 && (at < 0 || index < at)) at = index; }
  if (at < 0) return `${flat.slice(0, maxLen - 1)}…`;
  const start = Math.max(0, at - 80); const end = Math.min(flat.length, start + maxLen);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
}

export class JKnowledgeStore {
  constructor({ rootDir, now = () => Date.now(), faults = {} } = {}) {
    if (typeof rootDir !== 'string' || !rootDir.trim()) throw new Error('J knowledge rootDir required');
    this.rootDir = path.resolve(rootDir); this.now = now; this.faults = faults;
    fs.mkdirSync(this.rootDir, { recursive: true });
    this.rootDir = fs.realpathSync.native(this.rootDir);
    this.dbPath = path.join(this.rootDir, 'j-knowledge.sqlite');
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    if (this.faults.beforeInit) throw new Error('j-injected-init-failure');
    this.db.exec(DDL);
    const row = this.db.prepare('SELECT value FROM meta WHERE key=?').get('schema_version');
    if (row && Number(row.value) !== J_KNOWLEDGE_SCHEMA_VERSION) throw new Error('j-schema-version-unsupported');
    if (!row) this.db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run('schema_version', String(J_KNOWLEDGE_SCHEMA_VERSION));
    this.db.exec('PRAGMA journal_mode=WAL;');
  }

  close() { try { this.db.close(); } catch {} }
  tx(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { try { this.db.exec('ROLLBACK'); } catch {} throw error; }
  }
  _sources() { return this.db.prepare('SELECT * FROM j_sources').all(); }
  _source(id) { return this.db.prepare('SELECT * FROM j_sources WHERE id=?').get(id); }
  _section(id) { return this.db.prepare('SELECT * FROM j_sections WHERE id=?').get(id); }

  _activeGrants(scope, nowMs) {
    if (!scope) return [];
    const rows = this.db.prepare('SELECT * FROM j_grants WHERE grantee_workspace_id=? AND revoked_at IS NULL').all(scope.workspaceId);
    return rows.filter((row) => {
      if (row.expires_at && Date.parse(row.expires_at) <= nowMs) return false;
      if (row.subject_id !== '*' && row.subject_id !== scope.actor) return false;
      return true;
    }).map((row) => ({ ...row, actions: parseJson(row.actions_json, []), purposes: parseJson(row.purposes_json, ['*']) }));
  }
  _grantAllows(scope, action, purpose, domainId, grants = null) {
    if (!scope) return false;
    const list = grants ?? this._activeGrants(scope, this.now());
    return list.some((grant) => Array.isArray(grant.actions) && grant.actions.includes(action)
      && (!grant.domain_id || grant.domain_id === domainId)
      && (purpose ? grant.purposes.includes('*') || grant.purposes.includes(purpose) : grant.purposes.includes('*')));
  }
  _canReadSource(scope, source, action, purpose, grants = null) {
    if (!scope || !source || source.removed_at) return false;
    if (scope.isOwner && source.workspace_id === scope.workspaceId) return true;
    if (scope.isOwner && source.visibility === 'public') return true;
    if (source.workspace_id === scope.workspaceId && scope.isOwner) return true;
    return this._grantAllows(scope, action, purpose, source.domain_id, grants);
  }

  listScopes(scopeInput) {
    const scope = scopeOf(scopeInput); if (!scope) return fail('j-scope-required');
    const purpose = normalizePurpose(scopeInput?.purpose);
    const nowMs = this.now(); const grants = this._activeGrants(scope, nowMs);
    if (!scope.isOwner && !grants.some((grant) => grant.actions.includes('list')
      && (!purpose || grant.purposes.includes('*') || grant.purposes.includes(purpose)))) return fail('not-authorized');
    const domains = new Map(); let visible = 0;
    for (const source of this._sources()) {
      if (!this._canReadSource(scope, source, 'list', purpose, grants)) continue;
      visible += 1;
      let domain = domains.get(source.domain_id);
      if (!domain) { domain = { domainId: source.domain_id, visibility: source.visibility, sourceCount: 0, topics: new Set() }; domains.set(source.domain_id, domain); }
      domain.sourceCount += 1;
      if (domain.visibility !== 'public') domain.visibility = source.visibility;
      for (const topic of parseJson(source.topics_json, [])) domain.topics.add(topic);
    }
    return { ok: true, domains: [...domains.values()].map((d) => ({ ...d, topics: [...d.topics].sort() })), visibleSources: visible, defaultLimit: 5, defaultTokenBudget: 800 };
  }

  listSources(scopeInput, { domainId = null } = {}) {
    const scope = scopeOf(scopeInput); if (!scope) return fail('j-scope-required');
    const purpose = normalizePurpose(scopeInput?.purpose); const nowMs = this.now(); const grants = this._activeGrants(scope, nowMs);
    const items = [];
    for (const source of this._sources()) {
      if (!this._canReadSource(scope, source, 'list', purpose, grants)) continue;
      if (domainId && source.domain_id !== domainId) continue;
    items.push({ sourceId: source.id, sourceKey: source.source_key, title: source.title, publisher: source.publisher,
      license: source.license, version: source.version, domainId: source.domain_id, visibility: source.visibility,
      topics: parseJson(source.topics_json, []), validity: validityOf(source, nowMs), locked: source.locked === 1,
      rankWeight: source.rank_weight, importedAt: source.imported_at, importBatchId: source.import_batch_id,
      supersedes: parseJson(source.supersedes_json, []), conflictsWith: parseJson(source.conflicts_json, []), provider: source.provider,
      sourceOnly: source.package_id === 'legacy-h-reference', importedText: source.package_id !== 'legacy-h-reference' });
    }
    return { ok: true, items: items.sort((a, b) => a.title.localeCompare(b.title)), total: items.length };
  }
  importLegacyReference(scopeInput, input = {}) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const providerId = typeof input.providerId === 'string' && input.providerId ? input.providerId.slice(0, 200) : null;
    const referenceId = typeof input.referenceId === 'string' && input.referenceId ? input.referenceId.slice(0, 500) : null;
    if (!providerId) return fail('j-legacy-provider-required'); if (!referenceId) return fail('j-legacy-reference-id-required');
    const domainId = typeof input.domainId === 'string' && input.domainId.trim() ? input.domainId.trim().slice(0, 120) : 'default';
    const now = nowIso(this.now);
    return this.tx(() => {
      const existing = this.db.prepare('SELECT * FROM j_legacy_migrations WHERE workspace_id=? AND provider_id=? AND reference_id=?').get(scope.workspaceId, providerId, referenceId);
      if (existing) return { ok: true, alreadyMigrated: true, sourceId: existing.source_id, provider: `legacy:${providerId}`,
        title: existing.title, locator: existing.locator, sourceOnly: true, importedText: false, migrationId: existing.id };
      const sourceKey = `legacy:${providerId}:${referenceId}`; const version = 'source-only';
      const sid = sourceRecordId(scope.workspaceId, sourceKey, version); const title = typeof input.title === 'string' && input.title ? input.title : referenceId;
      const digest = typeof input.digest === 'string' && input.digest ? input.digest : sha256(`${providerId}\u0000${referenceId}`);
      if (!this._source(sid)) this.db.prepare(`INSERT INTO j_sources(id,workspace_id,domain_id,visibility,source_key,version,title,publisher,license,package_id,package_version,provider,topics_json,valid_from,valid_until,supersedes_json,conflicts_json,file_digest,import_batch_id,imported_at,updated_at,locked,rank_weight)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(sid, scope.workspaceId, domainId, 'private', sourceKey, version, title,
        null, null, 'legacy-h-reference', 'source-only', `legacy:${providerId}`, '[]', null, null, '[]', '[]', digest, null, now, now, 0, 1);
      const migrationId = `jlm_${crypto.randomUUID()}`;
      this.db.prepare(`INSERT INTO j_legacy_migrations(id,workspace_id,provider_id,reference_id,source_id,title,locator,digest,note,source_status,created_by,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(migrationId, scope.workspaceId, providerId, referenceId, sid, title,
        input.locator ?? null, input.digest ?? null, input.note ?? null, input.status ?? null, input.createdBy ?? null, now);
      return { ok: true, alreadyMigrated: false, sourceId: sid, provider: `legacy:${providerId}`, title,
        locator: input.locator ?? null, sourceOnly: true, importedText: false, migrationId };
    });
  }

  search(scopeInput, input = {}) {
    const scope = scopeOf(scopeInput); if (!scope) return fail('j-scope-required');
    const query = typeof input.query === 'string' ? input.query.trim().slice(0, 2000) : '';
    if (!query) return { ok: true, items: [], total: 0, limit: clampInt(input.limit, 1, 20, 5), tokenBudget: clampInt(input.tokenBudget, 100, 4000, 800), estimatedTokensApprox: 0 };
    const purpose = normalizePurpose(input.purpose ?? scopeInput?.purpose);
    const action = 'search';
    if (!scope.isOwner && !this._grantAllows(scope, action, purpose, input.domainId ?? null)) return fail('not-authorized');
    const limit = clampInt(input.limit, 1, 20, 5); const tokenBudget = clampInt(input.tokenBudget, 100, 4000, 800);
    const tokens = jKnowledgeTokens(query); const tokenSet = new Set(tokens);
    if (tokens.length === 0) return { ok: true, items: [], total: 0, limit, tokenBudget, estimatedTokensApprox: 0 };
    const nowMs = this.now(); const grants = this._activeGrants(scope, nowMs);
    const rows = this.db.prepare('SELECT s.*, src.title AS src_title, src.source_key, src.version, src.provider AS src_provider, src.valid_from, src.valid_until, src.visibility, src.workspace_id, src.domain_id, src.locked, src.rank_weight, src.removed_at FROM j_sections s JOIN j_sources src ON src.id=s.source_id').all();
    const candidates = []; let expiredCount = 0;
    for (const row of rows) {
      if (row.removed_at || !this._canReadSource(scope, row, action, purpose, grants)) continue;
      if (input.domainId && row.domain_id !== input.domainId) continue;
      if (Array.isArray(input.domainIds) && input.domainIds.length > 0 && !input.domainIds.includes(row.domain_id)) continue;
      const validity = validityOf(row, nowMs);
      if (validity.state !== 'current' && input.includeExpired !== true) { expiredCount += 1; continue; }
      const titleTokens = jKnowledgeTokens(row.title); const bodyTokens = jKnowledgeTokens(row.text);
      const hits = overlapCount(tokens, bodyTokens); const titleHits = overlapCount(tokens, titleTokens);
      if (hits === 0 && titleHits === 0) continue;
      const score = (hits + titleHits * 1.5) / Math.max(1, tokens.length);
      candidates.push({ row, validity, score: Number(score.toFixed(4)), hits });
    }
    candidates.sort((a, b) => b.score - a.score || (b.row.rank_weight - a.row.rank_weight) || a.row.ordinal - b.row.ordinal);
    const items = []; let used = 0;
    for (const candidate of candidates) {
      if (items.length >= limit) break;
      const snippet = snippetFor(candidate.row.text, tokens);
      const approx = Math.max(1, Math.ceil(snippet.length / 4));
      if (items.length > 0 && used + approx > tokenBudget) break;
      used += approx;
    items.push({ sectionId: candidate.row.id, sourceId: candidate.row.source_id, sourceKey: candidate.row.source_key, provider: candidate.row.src_provider,
        title: candidate.row.src_title, sectionTitle: candidate.row.title, version: candidate.row.version,
        locator: candidate.row.locator, snippet, validity: candidate.validity, score: candidate.score,
        tokensApprox: approx, domainId: candidate.row.domain_id, visibility: candidate.row.visibility,
        locked: candidate.row.locked === 1, rankWeight: candidate.row.rank_weight });
    }
    return { ok: true, items, total: candidates.length, limit, tokenBudget, estimatedTokensApprox: used, expiredCount,
      returnedCount: items.length, semantics: 'lexical-match-only-not-verified' };
  }

  get(scopeInput, sectionId, purpose = null) {
    const scope = scopeOf(scopeInput); if (!scope) return fail('j-scope-required');
    if (typeof sectionId !== 'string' || !sectionId) return fail('j-section-id-required');
    const row = this.db.prepare('SELECT s.*, src.title AS src_title, src.source_key, src.version, src.provider AS src_provider, src.valid_from, src.valid_until, src.visibility, src.workspace_id, src.domain_id, src.publisher, src.license, src.removed_at FROM j_sections s JOIN j_sources src ON src.id=s.source_id WHERE s.id=?').get(sectionId);
    if (!row || row.removed_at) return fail('not-found');
    const p = normalizePurpose(purpose ?? scopeInput?.purpose);
    if (!this._canReadSource(scope, row, 'read', p)) return fail('not-authorized');
    return { ok: true, id: row.id, sourceId: row.source_id, sourceKey: row.source_key, provider: row.src_provider, title: row.src_title, sectionTitle: row.title,
      locator: row.locator, text: row.text, claims: parseJson(row.claims_json, []), topics: parseJson(row.topics_json, []),
      version: row.version, publisher: row.publisher, license: row.license, validity: validityOf(row, this.now()),
      visibility: row.visibility, domainId: row.domain_id, locked: row.locked === 1 };
  }

  verify(scopeInput, input = {}) {
    const scope = scopeOf(scopeInput); if (!scope) return fail('j-scope-required');
    const claim = typeof input.claim === 'string' ? input.claim.trim().slice(0, 2000) : '';
    if (!claim) return fail('j-claim-required');
    const purpose = normalizePurpose(input.purpose ?? scopeInput?.purpose);
    if (!scope.isOwner && !this._grantAllows(scope, 'verify', purpose, input.domainId ?? null)) return fail('not-authorized');
    const at = Number.isFinite(input.asOfUtcMs) ? input.asOfUtcMs : (input.asOf ? Date.parse(input.asOf) : this.now());
    const atMs = Number.isFinite(at) ? at : this.now();
    const tokens = jKnowledgeTokens(claim); const claimSet = new Set(tokens);
    const grants = this._activeGrants(scope, this.now());
    const rows = this.db.prepare('SELECT s.*, src.title AS src_title, src.source_key, src.version, src.provider AS src_provider, src.valid_from, src.valid_until, src.visibility, src.workspace_id, src.domain_id, src.removed_at FROM j_sections s JOIN j_sources src ON src.id=s.source_id').all();
    const evidence = []; let coveredTokens = new Set(); let conflictCount = 0; let relativeCount = 0; let staleCount = 0;
    for (const row of rows) {
      if (row.removed_at || !this._canReadSource(scope, row, 'verify', purpose, grants)) continue;
      if (input.domainId && row.domain_id !== input.domainId) continue;
      const validity = validityOf(row, atMs);
      const explicit = parseJson(row.claims_json, []);
      const hitClaims = [];
      for (const declared of explicit) {
        if (!declared || typeof declared.text !== 'string') continue;
        const declaredTokens = jKnowledgeTokens(declared.text); const matched = overlapCount(tokens, declaredTokens);
        const fraction = tokens.length ? matched / tokens.length : 0;
        const relation = ['supports', 'conflicts', 'related'].includes(declared.relation) ? declared.relation : 'supports';
        if (fraction >= 0.75) hitClaims.push({ relation, matched, text: declared.text });
      }
      const lexical = overlapCount(tokens, jKnowledgeTokens(row.text));
      const lexicalFraction = tokens.length ? lexical / tokens.length : 0;
      if (hitClaims.length === 0) {
        if (lexicalFraction >= 0.34) {
          relativeCount += 1;
          evidence.push({ sectionId: row.id, sourceId: row.source_id, sourceKey: row.source_key, provider: row.src_provider, title: row.src_title, version: row.version,
            locator: row.locator, quote: snippetFor(row.text, tokens, 260), relation: 'related', reason: 'keyword-related-only',
            validity, matchedTerms: lexical, claimCoverage: Number(lexicalFraction.toFixed(3)) });
        }
        continue;
      }
      if (validity.state !== 'current') {
        staleCount += 1;
        evidence.push({ sectionId: row.id, sourceId: row.source_id, sourceKey: row.source_key, provider: row.src_provider, title: row.src_title, version: row.version,
          locator: row.locator, quote: snippetFor(row.text, tokens, 260), relation: hitClaims[0].relation, reason: validity.state,
          validity, matchedTerms: hitClaims[0].matched, claimCoverage: 1 });
        continue;
      }
      for (const hit of hitClaims) {
        if (hit.relation === 'supports') for (const token of jKnowledgeTokens(hit.text)) if (claimSet.has(token)) coveredTokens.add(token);
        if (hit.relation === 'conflicts') conflictCount += 1;
        if (hit.relation === 'related') relativeCount += 1;
        evidence.push({ sectionId: row.id, sourceId: row.source_id, sourceKey: row.source_key, provider: row.src_provider, title: row.src_title, version: row.version,
          locator: row.locator, quote: hit.text, relation: hit.relation, reason: 'declared-claim-match', validity,
          matchedTerms: hit.matched, claimCoverage: Number((hit.matched / Math.max(1, tokens.length)).toFixed(3)) });
      }
    }
    const coverageRatio = tokens.length ? coveredTokens.size / tokens.length : 0;
    let coverage; let reason;
    if (conflictCount > 0) { coverage = 'conflict'; reason = coveredTokens.size > 0 ? 'support-and-conflict' : 'conflicting-evidence'; }
    else if (coveredTokens.size > 0) { coverage = coverageRatio >= 0.999 ? 'covered' : 'partial'; reason = coverageRatio >= 0.999 ? 'declared-claim-covered' : 'partial-claim-coverage'; }
    else { coverage = 'not_covered'; reason = staleCount > 0 ? 'expired-only' : (relativeCount > 0 ? 'only-related' : 'no-evidence'); }
    const sorted = evidence.sort((a, b) => (a.relation === 'conflicts' ? 0 : a.relation === 'supports' ? 1 : 2) - (b.relation === 'conflicts' ? 0 : b.relation === 'supports' ? 1 : 2)).slice(0, clampInt(input.maxEvidence, 1, 20, 8));
    return { ok: true, claim, asOf: new Date(atMs).toISOString(), coverage, reason, evidence: sorted,
      coverageRatio: Number(coverageRatio.toFixed(3)), uncoveredTerms: tokens.filter((t) => !coveredTokens.has(t)).slice(0, 30),
      counts: { evidence: evidence.length, returned: sorted.length, conflicts: conflictCount, related: relativeCount, expired: staleCount },
      note: 'Coverage is derived only from declared claims or returned as related. Keyword matches never establish coverage.' };
  }

  _classify(plan, workspaceId) {
    const nowMs = this.now(); const sources = this._sources(); const groups = new Map();
    for (const s of sources) if (s.workspace_id === workspaceId && !s.removed_at) { if (!groups.has(s.source_key)) groups.set(s.source_key, []); groups.get(s.source_key).push(s); }
    const actions = []; const counts = { new: 0, update: 0, duplicate: 0, conflict: 0, skip: 0, error: 0 };
    for (const entry of plan.entries ?? []) {
      const existingVersions = groups.get(entry.sourceKey) ?? [];
      const sameVersion = existingVersions.find((s) => s.version === entry.version);
      if (sameVersion) {
        if (sameVersion.file_digest === entry.fileDigest && sameVersion.title === entry.title) actions.push({ ...entry, action: 'duplicate', sourceId: sameVersion.id });
        else actions.push({ ...entry, action: 'conflict', reason: 'same-source-version-different-content' });
      } else if (existingVersions.length > 0) actions.push({ ...entry, action: 'update', sourceId: sourceRecordId(workspaceId, entry.sourceKey, entry.version) });
      else actions.push({ ...entry, action: 'new', sourceId: sourceRecordId(workspaceId, entry.sourceKey, entry.version) });
    }
    for (const a of actions) counts[a.action] += 1;
    return { actions, counts };
  }

  classifyImport(plan, workspaceId) { return { ok: true, ...this._classify(plan, workspaceId) }; }

  applyImport(plan, { workspaceId, domainId, visibility, actor = null } = {}) {
    if (!plan?.ok) return fail(plan?.code ?? 'j-import-plan-invalid');
    if (!workspaceId) return fail('j-scope-required');
    const classified = this._classify(plan, workspaceId);
    const importable = classified.actions.filter((a) => a.action === 'new' || a.action === 'update' || a.action === 'duplicate');
    if (importable.length === 0) return fail('j-import-nothing-to-apply', { counts: classified.counts });
    const now = nowIso(this.now); const batchId = `jbat_${crypto.randomUUID()}`;
    try {
      return this.tx(() => {
        this.db.prepare(`INSERT INTO j_import_batches(id,workspace_id,package_id,package_version,package_digest,visibility,domain_id,provider,imported_at,source_count,status)
          VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(batchId, workspaceId, plan.packageInfo.packageId, plan.packageInfo.packageVersion,
          plan.digest, visibility, domainId, plan.format === 'package' ? 'local-package' : `local-${plan.format}`, now, importable.length, 'active');
        const sourceIds = []; let inserted = 0; let duplicate = 0; let sections = 0;
        for (const entry of importable) {
          if (entry.action === 'duplicate') { duplicate += 1; sourceIds.push(entry.sourceId); continue; }
          const sid = sourceRecordId(workspaceId, entry.sourceKey, entry.version);
          const existing = this._source(sid);
          if (existing) { duplicate += 1; sourceIds.push(sid); continue; }
          this.db.prepare(`INSERT INTO j_sources(id,workspace_id,domain_id,visibility,source_key,version,title,publisher,license,package_id,package_version,provider,
            topics_json,valid_from,valid_until,supersedes_json,conflicts_json,file_digest,import_batch_id,imported_at,updated_at,locked,rank_weight)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
            sid, workspaceId, domainId, visibility, entry.sourceKey, entry.version, entry.title, entry.publisher ?? null, entry.license ?? null,
            plan.packageInfo.packageId, plan.packageInfo.packageVersion, `local-${entry.format}`,
            JSON.stringify(entry.topics ?? []), entry.validFrom ?? null, entry.validUntil ?? null,
            JSON.stringify(entry.supersedes ?? []), JSON.stringify(entry.conflictsWith ?? []),
            entry.fileDigest, batchId, now, now, 0, 1);
          entry.sections.forEach((section, ordinal) => {
            const secId = sectionRecordId(sid, ordinal, section.locator, section.text);
            this.db.prepare(`INSERT INTO j_sections(id,source_id,ordinal,title,locator,text,claims_json,topics_json,created_at,updated_at)
              VALUES(?,?,?,?,?,?,?,?,?,?)`).run(secId, sid, ordinal, section.title, section.locator, section.text,
              JSON.stringify(section.claims ?? []), JSON.stringify(section.topics ?? entry.topics ?? []), now, now);
            sections += 1;
          });
          if (this.faults && this.faults.failAfterImportSource === true) throw new Error('j-injected-import-write-failure');
          sourceIds.push(sid); inserted += 1;
        }
        return { ok: true, batchId, sourceIds, counts: { inserted, duplicate, sections, skippedConflicts: classified.counts.conflict } };
      });
    } catch (error) { return fail('j-import-write-failed', { detail: error?.code ?? String(error?.message ?? error) }); }
  }

  setLocked(scopeInput, sourceId, locked) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const source = this._source(sourceId); if (!source || source.workspace_id !== scope.workspaceId || source.removed_at) return fail('not-found');
    this.db.prepare('UPDATE j_sources SET locked=?,updated_at=? WHERE id=?').run(locked ? 1 : 0, nowIso(this.now), sourceId);
    return { ok: true, sourceId, locked: locked === true };
  }
  demote(scopeInput, sourceId, weight = 0.5) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const source = this._source(sourceId); if (!source || source.workspace_id !== scope.workspaceId || source.removed_at) return fail('not-found');
    const rank = Math.min(1, Math.max(0.05, Number(weight) || 0.5));
    this.db.prepare('UPDATE j_sources SET rank_weight=?,updated_at=? WHERE id=?').run(rank, nowIso(this.now), sourceId);
    return { ok: true, sourceId, rankWeight: rank, deleted: false };
  }
  rebuildIndex(scopeInput) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const count = this.db.prepare('SELECT COUNT(*) AS n FROM j_sections s JOIN j_sources src ON src.id=s.source_id WHERE src.workspace_id=? AND src.removed_at IS NULL').get(scope.workspaceId)?.n ?? 0;
    return { ok: true, rebuilt: true, indexedSections: Number(count), derivedOnly: true, deleted: 0 };
  }

  addGrant(scopeInput, input = {}) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    if (typeof input.subjectId !== 'string' || !input.subjectId.trim()) return fail('j-grant-subject-required');
    const actions = Array.isArray(input.actions) ? [...new Set(input.actions.filter((a) => J_GRANT_ACTIONS.includes(a)))] : [];
    if (actions.length === 0) return fail('j-grant-actions-required');
    const grantee = typeof input.granteeWorkspaceId === 'string' && input.granteeWorkspaceId ? input.granteeWorkspaceId : scope.workspaceId;
    const domains = Array.isArray(input.domainIds) ? input.domainIds.filter((d) => typeof d === 'string') : (input.domainId ? [input.domainId] : [null]);
    if (domains.length === 0) return fail('j-grant-domain-required');
    const purposes = Array.isArray(input.purposes) && input.purposes.length ? input.purposes.filter((p) => typeof p === 'string') : ['*'];
    const now = nowIso(this.now); const ids = [];
    this.tx(() => {
      for (const domainId of domains) {
        const id = `jgr_${crypto.randomUUID()}`; ids.push(id);
        this.db.prepare(`INSERT INTO j_grants(id,workspace_id,grantee_workspace_id,subject_id,domain_id,actions_json,purposes_json,expires_at,note,created_at)
          VALUES(?,?,?,?,?,?,?,?,?,?)`).run(id, scope.workspaceId, grantee, input.subjectId.trim(), domainId, JSON.stringify(actions), JSON.stringify(purposes),
          input.expiresAt ?? null, input.note ?? null, now);
      }
    });
    return { ok: true, grantIds: ids, granteeWorkspaceId: grantee, subjectId: input.subjectId.trim(), actions, domainIds: domains };
  }
  revokeGrant(scopeInput, grantId) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const row = this.db.prepare('SELECT * FROM j_grants WHERE id=?').get(grantId);
    if (!row || row.workspace_id !== scope.workspaceId) return fail('not-found');
    this.db.prepare('UPDATE j_grants SET revoked_at=? WHERE id=?').run(nowIso(this.now), grantId);
    this.db.prepare('INSERT OR REPLACE INTO j_tombstones(kind,object_id,at) VALUES(?,?,?)').run('grant', grantId, nowIso(this.now));
    return { ok: true, grantId, revoked: true };
  }
  listGrants(scopeInput) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const items = this.db.prepare('SELECT * FROM j_grants WHERE workspace_id=? ORDER BY created_at DESC').all(scope.workspaceId).map((r) => ({
      id: r.id, workspaceId: r.workspace_id, granteeWorkspaceId: r.grantee_workspace_id, subjectId: r.subject_id,
      domainId: r.domain_id, actions: parseJson(r.actions_json, []), purposes: parseJson(r.purposes_json, ['*']),
      expiresAt: r.expires_at, revokedAt: r.revoked_at, note: r.note, createdAt: r.created_at, active: !r.revoked_at && (!r.expires_at || Date.parse(r.expires_at) > this.now()),
    }));
    return { ok: true, items };
  }

  _coveredByNote(sourceIds) { if (!sourceIds.length) return false; const marks = sourceIds.map(() => '?').join(','); return Boolean(this.db.prepare(`SELECT 1 FROM j_note_sources ns JOIN j_notes n ON n.id=ns.note_id WHERE ns.source_id IN (${marks}) AND n.status='active'`).get(...sourceIds)); }
  previewBatchUndo(scopeInput, batchId) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const batch = this.db.prepare('SELECT * FROM j_import_batches WHERE id=? AND workspace_id=?').get(batchId, scope.workspaceId);
    if (!batch) return fail('j-batch-not-found');
    const rows = this.db.prepare('SELECT * FROM j_sources WHERE import_batch_id=? AND removed_at IS NULL ORDER BY id').all(batchId);
    const blocked = []; const deletable = [];
    for (const source of rows) {
      let reason = null;
      if (source.locked === 1) reason = 'locked';
      else if (this._coveredByNote([source.id])) reason = 'referenced-by-note';
      else {
        const newer = this.db.prepare('SELECT supersedes_json FROM j_sources WHERE workspace_id=? AND removed_at IS NULL AND id<>?').all(scope.workspaceId, source.id);
        if (newer.some((row) => parseJson(row.supersedes_json, []).includes(`${source.source_key}@${source.version}`))) reason = 'superseded-dependency';
      }
      if (reason) blocked.push({ sourceId: source.id, reason }); else deletable.push(source.id);
    }
    return { ok: true, batchId, status: batch.status, deletable: deletable.sort(), blocked: blocked.sort((a, b) => a.sourceId.localeCompare(b.sourceId)) };
  }
  applyBatchUndo(scopeInput, { batchId, expectedRange, allowedDeletionSourceIds }) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    if (!Array.isArray(allowedDeletionSourceIds)) return fail('j-undo-bound-required');
    try {
      return this.tx(() => {
        const batch = this.db.prepare('SELECT * FROM j_import_batches WHERE id=? AND workspace_id=?').get(batchId, scope.workspaceId);
        if (!batch) return fail('j-batch-not-found');
        const range = this.previewBatchUndo(scopeInput, batchId); if (!range.ok) return range;
        const current = range.deletable; const allowed = [...new Set(allowedDeletionSourceIds)].filter((id) => current.includes(id));
        if (expectedRange && (JSON.stringify(expectedRange.deletable) !== JSON.stringify(range.deletable)
          || JSON.stringify(expectedRange.blocked) !== JSON.stringify(range.blocked))) return fail('j-undo-stale', { requiresRepreview: true, range });
        if (current.some((id) => !allowed.includes(id))) return fail('j-undo-bound-exceeded', { allowed: allowed.length });
        if (this.faults && typeof this.faults.afterUndoRecheck === 'function') this.faults.afterUndoRecheck();
        const now = nowIso(this.now); const removed = [];
        for (const id of allowed) {
          this.db.prepare('UPDATE j_sources SET removed_at=?,updated_at=? WHERE id=?').run(now, now, id);
          this.db.prepare('INSERT OR REPLACE INTO j_tombstones(kind,object_id,at) VALUES(?,?,?)').run('source', id, now);
          removed.push(id);
        }
        const blockedLeft = range.blocked.length;
        const status = removed.length === 0 ? 'blocked' : (blockedLeft > 0 ? 'partially-undone' : 'undone');
        this.db.prepare('UPDATE j_import_batches SET status=? WHERE id=?').run(status, batchId);
        return { ok: true, batchId, removedSourceIds: removed, blocked: range.blocked, status };
      });
    } catch (error) { return fail('j-undo-write-failed', { detail: error?.code ?? String(error?.message ?? error) }); }
  }

  exportData(scopeInput) {
    const scope = scopeOf(scopeInput); if (!scope) return fail('j-scope-required');
    if (!scope.isOwner && !this._grantAllows(scope, 'export', normalizePurpose(scopeInput?.purpose), null)) return fail('not-authorized');
    const nowMs = this.now(); const grants = this._activeGrants(scope, nowMs);
    const sources = this._sources().filter((s) => this._canReadSource(scope, s, 'export', normalizePurpose(scopeInput?.purpose), grants));
    const sourceIds = new Set(sources.map((s) => s.id));
    const sections = this.db.prepare('SELECT * FROM j_sections ORDER BY source_id, ordinal').all().filter((s) => sourceIds.has(s.source_id));
    const notes = this.db.prepare('SELECT * FROM j_notes WHERE workspace_id=?').all(scope.workspaceId).filter((n) => n.status === 'active');
    return { ok: true, format: J_EXPORT_FORMAT, version: 1, exportedAt: nowIso(this.now), workspaceId: scope.workspaceId,
      sources: sources.map((s) => ({ id: s.id, workspaceId: s.workspace_id, sourceKey: s.source_key, version: s.version, title: s.title, publisher: s.publisher, license: s.license,
        domainId: s.domain_id, visibility: s.visibility, topics: parseJson(s.topics_json, []), validFrom: s.valid_from, validUntil: s.valid_until,
        supersedes: parseJson(s.supersedes_json, []), conflictsWith: parseJson(s.conflicts_json, []), fileDigest: s.file_digest,
        locked: s.locked === 1, rankWeight: s.rank_weight })),
      sections: sections.map((s) => ({ id: s.id, sourceId: s.source_id, ordinal: s.ordinal, title: s.title, locator: s.locator, text: s.text,
        claims: parseJson(s.claims_json, []), topics: parseJson(s.topics_json, []) })),
      notes: notes.map((n) => ({ id: n.id, directionId: n.direction_id, kind: n.kind, title: n.title, content: n.content, authorKind: n.author_kind,
        method: n.method, visibility: n.visibility, createdAt: n.created_at, updatedAt: n.updated_at,
        sourceIds: this.db.prepare('SELECT source_id FROM j_note_sources WHERE note_id=?').all(n.id).map((r) => r.source_id) })),
      tombstones: this.db.prepare('SELECT kind,object_id,at FROM j_tombstones ORDER BY kind,object_id').all() };
  }
  restoreExport(scopeInput, snapshot) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    if (!snapshot || snapshot.format !== J_EXPORT_FORMAT || snapshot.version !== 1 || snapshot.workspaceId !== scope.workspaceId) return fail('j-export-invalid');
    if (!Array.isArray(snapshot.sources) || !Array.isArray(snapshot.sections)) return fail('j-export-invalid');
    const tombstones = new Set(this.db.prepare('SELECT object_id FROM j_tombstones WHERE kind=?').all('source').map((r) => r.object_id));
    const now = nowIso(this.now); const counts = { restoredSources: 0, restoredSections: 0, skippedTombstoned: 0, skippedExisting: 0, skippedForeign: 0, notesRestored: 0 };
    try {
      this.tx(() => {
        for (const source of snapshot.sources) {
          if (typeof source?.id !== 'string' || typeof source?.sourceKey !== 'string' || typeof source?.version !== 'string' || typeof source?.title !== 'string') continue;
          if (source.workspaceId && source.workspaceId !== scope.workspaceId) { counts.skippedForeign += 1; continue; }
          if (tombstones.has(source.id)) { counts.skippedTombstoned += 1; continue; }
          if (this._source(source.id)) { counts.skippedExisting += 1; continue; }
          this.db.prepare(`INSERT INTO j_sources(id,workspace_id,domain_id,visibility,source_key,version,title,publisher,license,package_id,package_version,provider,
            topics_json,valid_from,valid_until,supersedes_json,conflicts_json,file_digest,import_batch_id,imported_at,updated_at,locked,rank_weight,removed_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(source.id, scope.workspaceId, source.domainId ?? 'default', source.visibility ?? 'private',
            source.sourceKey, source.version, source.title, source.publisher ?? null, source.license ?? null, null, null, 'restored-export',
            JSON.stringify(source.topics ?? []), source.validFrom ?? null, source.validUntil ?? null, JSON.stringify(source.supersedes ?? []), JSON.stringify(source.conflictsWith ?? []),
            source.fileDigest ?? 'restored', null, now, now, source.locked === true ? 1 : 0, Number(source.rankWeight) || 1, null);
          counts.restoredSources += 1;
          for (const section of snapshot.sections.filter((s) => s.sourceId === source.id)) {
            if (!section || typeof section.id !== 'string' || typeof section.text !== 'string') continue;
            this.db.prepare(`INSERT INTO j_sections(id,source_id,ordinal,title,locator,text,claims_json,topics_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`)
              .run(section.id, source.id, Number(section.ordinal) || 0, section.title ?? '', section.locator ?? 'restored', section.text,
                JSON.stringify(section.claims ?? []), JSON.stringify(section.topics ?? []), now, now);
            counts.restoredSections += 1;
          }
        }
      });
    } catch (error) { return fail('j-restore-write-failed', { detail: error?.code ?? String(error?.message ?? error) }); }
    return { ok: true, counts, grantsRestored: 0, note: 'A snapshot cannot restore revoked grants or tombstoned sources; notes are not restored by this minimal recovery path.' };
  }

  // --- PA2: learning direction, runs, notes, stages and questions --------------------------------
  addLearningDirection(scopeInput, input = {}) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const topic = typeof input.topic === 'string' ? input.topic.trim().slice(0, 200) : ''; const query = typeof input.query === 'string' ? input.query.trim().slice(0, 2000) : topic;
    if (!topic || !query) return fail('j-learning-topic-required');
    const id = `jdir_${crypto.randomUUID()}`; const now = nowIso(this.now);
    const domains = Array.isArray(input.domainIds) ? input.domainIds.filter((d) => typeof d === 'string') : [];
    this.db.prepare(`INSERT INTO j_learning_directions(id,workspace_id,session_id,topic,query,domain_ids_json,status,daily_limit,cooldown_ms,max_sources_per_run,model_enabled,created_at,updated_at,last_run_at,version)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, scope.workspaceId, input.sessionId ?? scopeInput?.sessionId ?? null, topic, query,
      JSON.stringify(domains), 'active', clampInt(input.dailyLimit, 1, 5, 1), clampInt(input.cooldownMs, 0, 30 * 86400000, 86400000),
      clampInt(input.maxSourcesPerRun, 1, 8, 3), input.modelEnabled === true ? 1 : 0, now, now, null, 1);
    return { ok: true, direction: this._directionRow(id) };
  }
  _directionRow(id) {
    const r = this.db.prepare('SELECT * FROM j_learning_directions WHERE id=?').get(id); if (!r) return null;
    return { id: r.id, workspaceId: r.workspace_id, sessionId: r.session_id, topic: r.topic, query: r.query, domainIds: parseJson(r.domain_ids_json, []),
      status: r.status, dailyLimit: r.daily_limit, cooldownMs: r.cooldown_ms, maxSourcesPerRun: r.max_sources_per_run,
      modelEnabled: r.model_enabled === 1, createdAt: r.created_at, updatedAt: r.updated_at, lastRunAt: r.last_run_at, version: r.version };
  }
  listLearningDirections(scopeInput) {
    const scope = scopeOf(scopeInput); if (!scope) return fail('j-scope-required');
    if (!scope.isOwner) return fail('not-authorized');
    return { ok: true, items: this.db.prepare('SELECT id FROM j_learning_directions WHERE workspace_id=? ORDER BY created_at DESC').all(scope.workspaceId).map((r) => this._directionRow(r.id)) };
  }
  _proposalRow(id) {
    const r = this.db.prepare('SELECT * FROM j_learning_proposals WHERE id=?').get(id); if (!r) return null;
    return { id: r.id, workspaceId: r.workspace_id, sessionId: r.session_id, proposerId: r.proposer_id, purpose: r.purpose,
      topic: r.topic, query: r.query, domainIds: parseJson(r.domain_ids_json, []), dailyLimit: r.daily_limit,
      cooldownMs: r.cooldown_ms, maxSourcesPerRun: r.max_sources_per_run, modelEnabled: r.model_enabled === 1,
      status: r.status, reason: r.reason, directionId: r.direction_id, createdAt: r.created_at,
      updatedAt: r.updated_at, decidedAt: r.decided_at };
  }
  proposeLearning(scopeInput, input = {}) {
    const scope = scopeOf(scopeInput); if (!scope) return fail('j-scope-required');
    if (scope.isOwner) return fail('j-learning-proposal-owner-not-needed');
    const purpose = normalizePurpose(input.purpose); if (!purpose) return fail('purpose-required');
    const topic = typeof input.topic === 'string' ? input.topic.trim().slice(0, 200) : '';
    const query = typeof input.query === 'string' && input.query.trim() ? input.query.trim().slice(0, 2000) : topic;
    if (!topic || !query) return fail('j-learning-topic-required');
    if (input.modelEnabled === true) return fail('j-learning-proposal-model-not-granted');
    const domainIds = Array.isArray(input.domainIds) ? [...new Set(input.domainIds.filter((d) => typeof d === 'string' && d.trim()).map((d) => d.trim().slice(0, 120)))] : [];
    if (domainIds.length > 20) return fail('j-learning-domain-limit');
    const grants = this._activeGrants(scope, this.now());
    if (domainIds.length === 0) {
      if (!this._grantAllows(scope, 'propose-learning', purpose, null, grants)) return fail('not-authorized');
    } else {
      for (const domainId of domainIds) if (!this._grantAllows(scope, 'propose-learning', purpose, domainId, grants)) return fail('not-authorized', { domainId });
    }
    const signature = sha256(`${topic.toLowerCase()}\u0000${query.toLowerCase()}\u0000${[...domainIds].sort().join('\u0000')}`);
    const same = this.db.prepare('SELECT id,status FROM j_learning_proposals WHERE workspace_id=? AND proposer_id=? AND signature=? ORDER BY created_at DESC, rowid DESC').all(scope.workspaceId, scope.actor, signature);
    const pending = same.find((r) => r.status === 'pending');
    if (pending) return { ok: true, duplicatePending: true, written: false, proposal: this._proposalRow(pending.id) };
    const rejected = same.find((r) => r.status === 'rejected');
    if (rejected) return fail('j-learning-proposal-already-rejected', { proposalId: rejected.id });
    if (same.some((r) => r.status === 'approved')) return fail('j-learning-proposal-already-approved');
    const pendingCount = this.db.prepare("SELECT COUNT(*) AS n FROM j_learning_proposals WHERE workspace_id=? AND status='pending'").get(scope.workspaceId)?.n ?? 0;
    if (pendingCount >= 20) return fail('j-learning-proposal-limit');
    const id = `jlprop_${crypto.randomUUID()}`; const now = nowIso(this.now);
    this.db.prepare(`INSERT INTO j_learning_proposals(id,workspace_id,session_id,proposer_id,purpose,signature,topic,query,domain_ids_json,daily_limit,cooldown_ms,max_sources_per_run,model_enabled,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, scope.workspaceId, scopeInput?.sessionId ?? null, scope.actor, purpose,
      signature, topic, query, JSON.stringify(domainIds), clampInt(input.dailyLimit, 1, 5, 1), clampInt(input.cooldownMs, 0, 30 * 86400000, 86400000),
      clampInt(input.maxSourcesPerRun, 1, 8, 3), 0, 'pending', now, now);
    return { ok: true, written: true, duplicatePending: false, requiresOwnerConfirmation: true, proposal: this._proposalRow(id) };
  }
  listLearningProposals(scopeInput, { status = null } = {}) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    if (status !== null && !['pending', 'approved', 'rejected'].includes(status)) return fail('j-learning-proposal-status-invalid');
    const rows = status
      ? this.db.prepare('SELECT id FROM j_learning_proposals WHERE workspace_id=? AND status=? ORDER BY created_at DESC, rowid DESC LIMIT 100').all(scope.workspaceId, status)
      : this.db.prepare('SELECT id FROM j_learning_proposals WHERE workspace_id=? ORDER BY created_at DESC, rowid DESC LIMIT 100').all(scope.workspaceId);
    return { ok: true, items: rows.map((r) => this._proposalRow(r.id)) };
  }
  approveLearningProposal(scopeInput, proposalId, input = {}) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    if (typeof proposalId !== 'string' || !proposalId) return fail('j-learning-proposal-id-required');
    return this.tx(() => {
      const p = this.db.prepare('SELECT * FROM j_learning_proposals WHERE id=? AND workspace_id=?').get(proposalId, scope.workspaceId);
      if (!p) return fail('j-learning-proposal-not-found');
      if (p.status !== 'pending') return fail('j-learning-proposal-not-pending', { status: p.status });
      const created = this.addLearningDirection(scope, { topic: input.topic ?? p.topic, query: input.query ?? p.query,
        domainIds: Array.isArray(input.domainIds) ? input.domainIds : parseJson(p.domain_ids_json, []),
        dailyLimit: input.dailyLimit ?? p.daily_limit, cooldownMs: input.cooldownMs ?? p.cooldown_ms,
        maxSourcesPerRun: input.maxSourcesPerRun ?? p.max_sources_per_run,
        modelEnabled: input.modelEnabled === true ? true : p.model_enabled === 1, sessionId: p.session_id });
      if (!created.ok) return created;
      const now = nowIso(this.now);
      this.db.prepare("UPDATE j_learning_proposals SET status='approved',reason=NULL,direction_id=?,updated_at=?,decided_at=? WHERE id=? AND workspace_id=?")
        .run(created.direction.id, now, now, proposalId, scope.workspaceId);
      return { ok: true, proposal: this._proposalRow(proposalId), direction: created.direction };
    });
  }
  rejectLearningProposal(scopeInput, proposalId, reason = null) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    if (typeof proposalId !== 'string' || !proposalId) return fail('j-learning-proposal-id-required');
    return this.tx(() => {
      const p = this.db.prepare('SELECT * FROM j_learning_proposals WHERE id=? AND workspace_id=?').get(proposalId, scope.workspaceId);
      if (!p) return fail('j-learning-proposal-not-found');
      if (p.status === 'rejected') return { ok: true, proposal: this._proposalRow(proposalId) };
      if (p.status !== 'pending') return fail('j-learning-proposal-not-pending', { status: p.status });
      const now = nowIso(this.now); const why = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 500) : 'owner-rejected';
      this.db.prepare("UPDATE j_learning_proposals SET status='rejected',reason=?,updated_at=?,decided_at=? WHERE id=? AND workspace_id=?")
        .run(why, now, now, proposalId, scope.workspaceId);
      return { ok: true, proposal: this._proposalRow(proposalId) };
    });
  }
  setLearningDirectionStatus(scopeInput, directionId, status) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    if (!['active', 'paused', 'stopped'].includes(status)) return fail('j-learning-status-invalid');
    const row = this.db.prepare('SELECT * FROM j_learning_directions WHERE id=? AND workspace_id=?').get(directionId, scope.workspaceId);
    if (!row) return fail('j-direction-not-found');
    this.db.prepare('UPDATE j_learning_directions SET status=?,updated_at=?,version=version+1 WHERE id=?').run(status, nowIso(this.now), directionId);
    return { ok: true, direction: this._directionRow(directionId) };
  }
  _runsToday(directionId, dayKey) {
    const start = `${dayKey}T00:00:00.000Z`; // callers pass UTC day key (now ISO slice)
    return this.db.prepare('SELECT * FROM j_learning_runs WHERE direction_id=? AND at>=?').all(directionId, start).filter((r) => r.status === 'completed' || r.status === 'model-unavailable').length;
  }
  learningRun(scopeInput, { directionId, trigger = 'manual', eventId = null, modelAdapter = null, canCommit = null } = {}) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const commitGate = () => {
      if (typeof canCommit !== 'function') return { ok: true };
      try {
        const result = canCommit();
        if (result === true) return { ok: true };
        if (result && typeof result === 'object') return result;
        return { ok: false, reason: 'life-authorization-revoked' };
      } catch { return { ok: false, reason: 'life-permission-check-failed' }; }
    };
    const blocked = () => {
      const gate = commitGate();
      return gate.ok ? null : { ok: true, status: 'skipped', reason: gate.reason ?? 'life-authorization-revoked', runId: null, noteId: null };
    };
    const direction = this.db.prepare('SELECT * FROM j_learning_directions WHERE id=? AND workspace_id=?').get(directionId, scope.workspaceId);
    if (!direction) return fail('j-direction-not-found');
    if (direction.status !== 'active') return fail('j-learning-paused');
    const initialBlocked = blocked(); if (initialBlocked) return initialBlocked;
    const nowMs = this.now(); const now = new Date(nowMs).toISOString();
    const recordSkip = (reason) => {
      const id = `jrun_${crypto.randomUUID()}`;
      this.db.prepare('INSERT INTO j_learning_runs(id,workspace_id,direction_id,trigger,event_id,status,reason,at,evidence_json,note_id,source_count) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, scope.workspaceId, directionId, trigger, eventId, 'skipped', reason, now, '[]', null, 0);
      return { ok: true, status: 'skipped', reason, runId: id, noteId: null };
    };
    if (eventId) {
      const seen = this.db.prepare('SELECT id FROM j_learning_runs WHERE workspace_id=? AND event_id=?').get(scope.workspaceId, eventId);
      if (seen) return { ok: true, status: 'skipped', reason: 'duplicate-event', runId: null };
    }
    if (direction.last_run_at && direction.cooldown_ms > 0) {
      const last = Date.parse(direction.last_run_at);
      if (Number.isFinite(last) && nowMs - last < direction.cooldown_ms) return recordSkip('cooldown');
    }
    const dayKey = now.slice(0, 10);
    if (this._runsToday(directionId, dayKey) >= direction.daily_limit) return recordSkip('daily-limit');
    const dir = this._directionRow(directionId); const allowedDomains = dir.domainIds;
    const needModel = dir.modelEnabled === true;
    if (needModel && (!modelAdapter || typeof modelAdapter.generate !== 'function')) {
      const id = `jrun_${crypto.randomUUID()}`;
      this.db.prepare(`INSERT INTO j_learning_runs(id,workspace_id,direction_id,trigger,event_id,status,reason,at,evidence_json,note_id,source_count) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, scope.workspaceId, directionId, trigger, eventId, 'model-unavailable', 'model-not-configured', now, '[]', null, 0);
      return { ok: true, status: 'model-unavailable', reason: 'model-not-configured', runId: id, noteId: null };
    }
    let result = this.search(scope, { query: direction.query, domainIds: allowedDomains, limit: 5, tokenBudget: 800, purpose: 'j-learning' });
    if (!result.ok) return result;
    let items = result.items.filter((item) => allowedDomains.length === 0 || allowedDomains.includes(item.domainId));
    if (items.length === 0) {
      const id = `jrun_${crypto.randomUUID()}`;
      this.db.prepare(`INSERT INTO j_learning_runs(id,workspace_id,direction_id,trigger,event_id,status,reason,at,evidence_json,note_id,source_count) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, scope.workspaceId, directionId, trigger, eventId, 'skipped', 'no-available-knowledge', now, '[]', null, 0);
      return { ok: true, status: 'skipped', reason: 'no-available-knowledge', runId: id };
    }
    items = items.slice(0, dir.maxSourcesPerRun);
    const searchBlocked = blocked(); if (searchBlocked) return searchBlocked;
    const runId = `jrun_${crypto.randomUUID()}`; const evidence = items.map((item) => ({ sectionId: item.sectionId, sourceId: item.sourceId, sourceKey: item.sourceKey, provider: item.provider, title: item.title, version: item.version, locator: item.locator, quote: item.snippet }));
    let noteId = null; let status = 'completed'; let reason = 'local-steps-recorded'; let content = '';
    if (needModel) {
      try {
        const beforeModel = blocked(); if (beforeModel) return beforeModel;
        const generated = modelAdapter.generate({ topic: dir.topic, query: direction.query, evidence, maxTokens: 800, costBound: true });
        content = typeof generated?.content === 'string' ? generated.content.slice(0, 20000) : '';
        if (!content) return { ok: true, status: 'model-unavailable', reason: 'empty-model-output', runId };
        status = 'completed'; reason = 'model-note-recorded';
      } catch { status = 'model-unavailable'; reason = 'model-failed'; }
      const latestDirection = this.db.prepare('SELECT status FROM j_learning_directions WHERE id=? AND workspace_id=?').get(directionId, scope.workspaceId);
      if (!latestDirection || latestDirection.status !== 'active') {
        return { ok: true, status: 'skipped', reason: 'direction-changed-during-run', runId, noteId: null };
      }
    }
    const commitBlocked = blocked(); if (commitBlocked) return commitBlocked;
    if (status === 'completed') {
      noteId = `jnote_${crypto.randomUUID()}`;
      const derivedVisibility = this._deriveVisibility(items.map((item) => this._source(item.sourceId)).filter(Boolean));
      content = content || [`方向：${dir.topic}`, '', ...items.map((item) => `已查阅：[${item.title} · ${item.version ?? '未标版本'}]（${item.locator}）`)].join('\n');
      this.tx(() => {
        this.db.prepare(`INSERT INTO j_notes(id,workspace_id,direction_id,kind,title,content,author_kind,method,visibility,status,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(noteId, scope.workspaceId, directionId, needModel ? 'learning-note' : 'learning-steps',
          `${dir.topic} 学习记录`, content, needModel ? 'model' : 'local', needModel ? 'authorized-model-adapter' : 'local-search-steps',
          derivedVisibility, 'active', now, now);
        for (const item of items) this.db.prepare('INSERT OR IGNORE INTO j_note_sources(note_id,source_id) VALUES(?,?)').run(noteId, item.sourceId);
        this.db.prepare(`INSERT INTO j_learning_runs(id,workspace_id,direction_id,trigger,event_id,status,reason,at,evidence_json,note_id,source_count) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
          .run(runId, scope.workspaceId, directionId, trigger, eventId, status, reason, now, JSON.stringify(evidence), noteId, items.length);
        this.db.prepare('UPDATE j_learning_directions SET last_run_at=?,updated_at=? WHERE id=?').run(now, now, directionId);
      });
    } else {
      this.db.prepare(`INSERT INTO j_learning_runs(id,workspace_id,direction_id,trigger,event_id,status,reason,at,evidence_json,note_id,source_count) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
        .run(runId, scope.workspaceId, directionId, trigger, eventId, status, reason, now, JSON.stringify(evidence), null, items.length);
    }
    return { ok: true, status, reason, runId, noteId, evidence, stages: {} };
  }
  _deriveVisibility(sources) { return sources.every((s) => s && s.visibility === 'public') ? 'public' : 'private'; }
  addNote(scopeInput, input = {}) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const kind = typeof input.kind === 'string' ? input.kind : 'interpretation';
    if (!['interpretation', 'learning-note', 'learning-steps', 'application-attempt', 'work', 'reflection', 'growth-suggestion'].includes(kind)) return fail('j-note-kind-invalid');
    const title = typeof input.title === 'string' ? input.title.trim().slice(0, 200) : '';
    const content = typeof input.content === 'string' ? input.content.trim().slice(0, 20000) : '';
    if (!title || !content) return fail('j-note-content-required');
    const sectionIds = Array.isArray(input.sourceSectionIds) ? [...new Set(input.sourceSectionIds.filter((id) => typeof id === 'string'))] : [];
    const sources = new Map();
    for (const sectionId of sectionIds) {
      const section = this._section(sectionId); if (!section) return fail('j-section-not-found', { sectionId });
      const source = this._source(section.source_id);
      if (!source || source.removed_at || !this._canReadSource(scope, source, 'read', null)) return fail('not-authorized', { sectionId });
      sources.set(source.id, source);
    }
    const id = `jnote_${crypto.randomUUID()}`; const now = nowIso(this.now); const visibility = this._deriveVisibility([...sources.values()]);
    this.tx(() => {
      this.db.prepare(`INSERT INTO j_notes(id,workspace_id,direction_id,kind,title,content,author_kind,method,visibility,status,created_at,updated_at,supersedes_note_id)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, scope.workspaceId, input.directionId ?? null, kind, title, content, 'user', 'manual',
        visibility, 'active', now, now, null);
      for (const sourceId of sources.keys()) this.db.prepare('INSERT OR IGNORE INTO j_note_sources(note_id,source_id) VALUES(?,?)').run(id, sourceId);
    });
    return { ok: true, noteId: id, kind, visibility, sourceIds: [...sources.keys()], createdAt: now };
  }
  _accessibleNote(scope, note) {
    if (!note || note.status !== 'active') return { accessible: false, reason: 'not-active' };
    const sourceIds = this.db.prepare('SELECT source_id FROM j_note_sources WHERE note_id=?').all(note.id).map((r) => r.source_id);
    for (const id of sourceIds) { const source = this._source(id); if (!source || source.removed_at || !this._canReadSource(scope, source, 'read', normalizePurpose(scope?.purpose))) return { accessible: false, reason: 'source-access-revoked' }; }
    if (note.visibility !== 'public' && note.workspace_id !== scope.workspaceId) return { accessible: false, reason: 'wrong-workspace' };
    return { accessible: true, sourceIds };
  }
  listNotes(scopeInput, { directionId = null } = {}) {
    const scope = scopeOf(scopeInput); if (!scope) return fail('j-scope-required');
    if (!scope.isOwner) return fail('not-authorized');
    const notes = this.db.prepare('SELECT * FROM j_notes WHERE workspace_id=? ORDER BY created_at DESC').all(scope.workspaceId).filter((n) => !directionId || n.direction_id === directionId);
    const items = notes.map((note) => {
      const access = this._accessibleNote(scope, note);
      const stages = this.db.prepare('SELECT stage,at,evidence_json FROM j_note_stages WHERE note_id=?').all(note.id).map((r) => ({ stage: r.stage, at: r.at, evidence: parseJson(r.evidence_json, {}) }));
      return { id: note.id, directionId: note.direction_id, kind: note.kind, title: note.title, content: access.accessible ? note.content : null,
        authorKind: note.author_kind, method: note.method, visibility: note.visibility, status: note.status, createdAt: note.created_at, updatedAt: note.updated_at,
        stages, sourceIds: access.sourceIds ?? [], invalidated: !access.accessible, invalidationReason: access.reason ?? null };
    });
    return { ok: true, items, total: items.length };
  }
  correctNote(scopeInput, noteId, content, reason = 'user-corrected') {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const note = this.db.prepare('SELECT * FROM j_notes WHERE id=? AND workspace_id=?').get(noteId, scope.workspaceId);
    if (!note || note.status !== 'active') return fail('j-note-not-found');
    if (typeof content !== 'string' || !content.trim() || content.length > 20000) return fail('j-note-content-required');
    const newId = `jnote_${crypto.randomUUID()}`; const now = nowIso(this.now);
    this.tx(() => {
      this.db.prepare('UPDATE j_notes SET status=?,updated_at=? WHERE id=?').run('superseded', now, noteId);
      this.db.prepare(`INSERT INTO j_notes(id,workspace_id,direction_id,kind,title,content,author_kind,method,visibility,status,created_at,updated_at,supersedes_note_id)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(newId, note.workspace_id, note.direction_id, note.kind, note.title, content.trim(), 'user', `corrected:${String(reason).slice(0, 80)}`, note.visibility, 'active', now, now, noteId);
      for (const row of this.db.prepare('SELECT source_id FROM j_note_sources WHERE note_id=?').all(noteId)) this.db.prepare('INSERT INTO j_note_sources(note_id,source_id) VALUES(?,?)').run(newId, row.source_id);
    });
    return { ok: true, noteId: newId, supersedes: noteId };
  }
  retractNote(scopeInput, noteId) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const note = this.db.prepare('SELECT * FROM j_notes WHERE id=? AND workspace_id=?').get(noteId, scope.workspaceId);
    if (!note || note.status !== 'active') return fail('j-note-not-found');
    this.db.prepare('UPDATE j_notes SET status=?,retracted_at=?,updated_at=? WHERE id=?').run('retracted', nowIso(this.now), nowIso(this.now), noteId);
    return { ok: true, noteId, retracted: true };
  }
  recordStage(scopeInput, noteId, stage, evidence = {}) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    if (!STAGE_SET.has(stage)) return fail('j-learning-stage-invalid');
    const note = this.db.prepare('SELECT id FROM j_notes WHERE id=? AND workspace_id=? AND status=?').get(noteId, scope.workspaceId, 'active');
    if (!note) return fail('j-note-not-found');
    this.db.prepare('INSERT INTO j_note_stages(note_id,stage,at,evidence_json) VALUES(?,?,?,?) ON CONFLICT(note_id,stage) DO UPDATE SET at=excluded.at,evidence_json=excluded.evidence_json')
      .run(noteId, stage, nowIso(this.now), JSON.stringify(evidence && typeof evidence === 'object' ? evidence : {}));
    return { ok: true, noteId, stage, recorded: true, automatic: false };
  }
  addQuestion(scopeInput, input = {}) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    const question = typeof input.question === 'string' ? input.question.trim().slice(0, 1000) : '';
    if (!question) return fail('j-question-required');
    const id = `jq_${crypto.randomUUID()}`;
    this.db.prepare('INSERT INTO j_questions(id,workspace_id,direction_id,question,context,source_ids_json,status,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(id, scope.workspaceId, input.directionId ?? null, question, input.context ?? null, JSON.stringify(Array.isArray(input.sourceIds) ? input.sourceIds : []), 'open', nowIso(this.now));
    return { ok: true, questionId: id, delivery: 'none', waitingForG: true };
  }
  listQuestions(scopeInput) {
    const scope = scopeOf(scopeInput); if (!scope || !scope.isOwner) return fail('not-authorized');
    return { ok: true, items: this.db.prepare('SELECT * FROM j_questions WHERE workspace_id=? ORDER BY created_at DESC').all(scope.workspaceId).map((r) => ({
      id: r.id, question: r.question, context: r.context, directionId: r.direction_id, sourceIds: parseJson(r.source_ids_json, []), status: r.status, createdAt: r.created_at,
    })) };
  }
  view(scopeInput) {
    const scope = scopeOf(scopeInput); if (!scope) return fail('j-scope-required');
    if (!scope.isOwner) return fail('not-authorized');
    const nowMs = this.now(); const sources = this._sources().filter((s) => s.workspace_id === scope.workspaceId && !s.removed_at);
    const sectionCount = this.db.prepare('SELECT COUNT(*) AS n FROM j_sections s JOIN j_sources src ON src.id=s.source_id WHERE src.workspace_id=? AND src.removed_at IS NULL').get(scope.workspaceId)?.n ?? 0;
    let expired = 0; let conflicts = 0; for (const s of sources) { if (validityOf(s, nowMs).state === 'expired') expired += 1; if (parseJson(s.conflicts_json, []).length) conflicts += 1; }
    const lastRun = this.db.prepare('SELECT id,status,reason,at,direction_id,trigger,note_id,source_count FROM j_learning_runs WHERE workspace_id=? ORDER BY at DESC, rowid DESC LIMIT 1').get(scope.workspaceId) ?? null;
    const notes = this.db.prepare("SELECT COUNT(*) AS n FROM j_notes WHERE workspace_id=? AND status='active'").get(scope.workspaceId)?.n ?? 0;
    return { ok: true, summary: { sourceCount: sources.length, sectionCount: Number(sectionCount), domainCount: new Set(sources.map((s) => s.domain_id)).size,
      topicCount: new Set(sources.flatMap((s) => parseJson(s.topics_json, []))).size, conflicts, expired, notes: Number(notes),
      activeDirections: this.db.prepare("SELECT COUNT(*) AS n FROM j_learning_directions WHERE workspace_id=? AND status='active'").get(scope.workspaceId)?.n ?? 0,
      lastLearning: lastRun ? { id: lastRun.id, status: lastRun.status, reason: lastRun.reason, at: lastRun.at, directionId: lastRun.direction_id, trigger: lastRun.trigger, noteId: lastRun.note_id, sourceCount: lastRun.source_count } : null,
      modelConfigured: false, autoInject: false, externalNetwork: false, automaticDelete: false },
      policy: { defaultLimit: 5, defaultTokenBudget: 800, maxImportFileBytes: 2 * 1024 * 1024, maxImportFiles: 100 } };
  }
  learningOpportunity({ sessionId, eventId, atUtcMs = this.now() } = {}) {
    if (!sessionId || !eventId) return { ok: false, code: 'j-opportunity-event-required' };
    const directions = this.db.prepare('SELECT id,workspace_id FROM j_learning_directions WHERE status=? AND session_id=? ORDER BY created_at DESC LIMIT 1').all('active', sessionId);
    if (directions.length === 0) return { ok: true, attempted: 0, results: [] };
    const results = [];
    for (const row of directions) {
      const d = this._directionRow(row.id);
      const dirsToday = d.dailyLimit;
      const run = this.learningRun({ workspaceId: row.workspace_id, contextAudience: 'owner', purpose: 'j-heartbeat' }, { directionId: row.id, trigger: 'a-heartbeat', eventId });
      results.push({ directionId: row.id, ...run, dailyLimit: dirsToday });
    }
    return { ok: true, attempted: results.length, results };
  }
}

export function openJKnowledgeStore({ rootDir, now, faults } = {}) { return new JKnowledgeStore({ rootDir, now, faults }); }
export { scopeOf as jScopeOf, validityOf as jValidityOf };
