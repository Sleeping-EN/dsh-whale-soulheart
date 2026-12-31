import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ensureHMemoryRoot, resolveInsideHMemoryRoot, HMemoryPathError } from './h-memory-paths.js';
import { normalizeAudience } from '../core/audience.js';
import { ensureHMemory416Schema, purgeHMemory416ForMemory, H419_ATTRIBUTION_VERSION } from './h-memory-416-schema.js';
import {
  H_PERSON_KINDS, H_NAME_KINDS, H_QUOTE_POLICIES, H_CLAIM_ROLES, H_ROLE_RESOLUTIONS,
  H_CLAIM_CERTAINTIES, normalizePersonName, displayNameText,
} from '../core/h-memory-perspective.js';

export const H_MEMORY_SCHEMA_VERSION = 1;
// 4.19 R1: the SQLite storage version is deliberately newer than the
// portable/export schema version. When ownership-aware R1 opens an older H
// database it upgrades this marker; 4.18 compares schema_version against 1 and
// fails closed instead of exposing owner-tagged rows as workspace-shared data.
export const H_MEMORY_STORAGE_VERSION = 2;
export const H_MEMORY_EXPORT_FORMAT = 'soulheart-h-memory-export';
export const H_MEMORY_IDENTITY_SCHEMA_VERSION = 1;
export const H_MEMORY_PERSON_KINDS = H_PERSON_KINDS;
export const H_MEMORY_NAME_KINDS = H_NAME_KINDS;
export const H_MEMORY_QUOTE_POLICIES = H_QUOTE_POLICIES;
export const H_MEMORY_CLAIM_ROLES = H_CLAIM_ROLES;
export const H_MEMORY_ROLE_RESOLUTIONS = H_ROLE_RESOLUTIONS;
export const H_MEMORY_CLAIM_CERTAINTIES = H_CLAIM_CERTAINTIES;
const KINDS = ['event', 'fact', 'preference', 'state', 'goal', 'rule', 'summary'];
const EPISTEMICS = ['user_stated', 'observed', 'inferred'];
const CONFIDENCES = ['confirmed', 'medium', 'low'];
const IMPORTANCE = ['core', 'important', 'normal', 'low'];
const SUBJECT_KINDS = ['user', 'agent', 'shared', 'other'];
const ORIGIN_KINDS = ['live', 'simulation', 'dream', 'imported'];
const DEFAULT_AUDIENCE = Object.freeze(['*']);
const MARKS = ['important', 'temporary', 'do_not_infer', 'no_proactive', 'reference_only'];
const GRANT_ACTIONS = ['read', 'write', 'confirm', 'delete', 'share', 'mark', 'export', 'context', 'archive', 'reinforce', 'persist'];
export const H_MEMORY_REINFORCEMENT_DEFAULT = Object.freeze({ enabled: true, maxWeight: 1, perEvent: 0.1, dailyLimit: 3, cooldownMs: 60 * 60 * 1000 });
const H_MEMORY_BASE_WEIGHT = 0.5;

const DDL = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS guard_transactions (tx_id TEXT PRIMARY KEY, committed_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reference_sources (
  id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL,
  title TEXT NOT NULL,
  locator TEXT,
  digest TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'reserved',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  source_kind TEXT NOT NULL,
  source_module TEXT NOT NULL,
  source_ref TEXT,
  captured_at TEXT NOT NULL,
  occurred_at TEXT,
  content TEXT,
  content_hash TEXT NOT NULL,
  sensitivity TEXT NOT NULL DEFAULT 'normal',
  scope_id TEXT NOT NULL,
  grant_id TEXT,
  revoked_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  purged_at TEXT,
  idempotency_key TEXT,
  UNIQUE(scope_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  content TEXT NOT NULL,
  subject TEXT,
  subject_kind TEXT NOT NULL DEFAULT 'user',
  origin_kind TEXT NOT NULL DEFAULT 'live',
  audience TEXT NOT NULL DEFAULT '["*"]',
  recall_weight REAL NOT NULL DEFAULT 0.5,
  locked INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  epistemic TEXT NOT NULL,
  confidence TEXT NOT NULL,
  verification TEXT NOT NULL,
  importance TEXT NOT NULL,
  status TEXT NOT NULL,
  valid_from TEXT,
  valid_to TEXT,
  scope_id TEXT NOT NULL,
  current_source_id TEXT,
  supersedes_id TEXT,
  superseded_by_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  extraction_actor TEXT,
  sensitivity TEXT NOT NULL DEFAULT 'normal',
  idempotency_key TEXT,
  UNIQUE(scope_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS memory_versions (
  version_id INTEGER PRIMARY KEY AUTOINCREMENT,
  memory_id TEXT NOT NULL,
  version_no INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL,
  reason TEXT,
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL,
  confirmation_id TEXT,
  UNIQUE(memory_id, version_no)
);
CREATE TABLE IF NOT EXISTS memory_sources (
  memory_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  evidence_role TEXT NOT NULL DEFAULT 'supports',
  quote_start INTEGER,
  quote_end INTEGER,
  PRIMARY KEY(memory_id, source_id, evidence_role)
);
CREATE TABLE IF NOT EXISTS relations (
  id TEXT PRIMARY KEY,
  from_memory_id TEXT NOT NULL,
  to_memory_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  origin TEXT NOT NULL,
  confidence TEXT NOT NULL,
  status TEXT NOT NULL,
  valid_from TEXT,
  valid_to TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS grants (
  id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL,
  subject_kind TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  actions TEXT NOT NULL,
  purposes TEXT NOT NULL,
  status TEXT NOT NULL,
  epoch INTEGER NOT NULL DEFAULT 1,
  issued_at TEXT NOT NULL,
  expires_at TEXT,
  revoked_at TEXT,
  issued_by TEXT NOT NULL,
  note TEXT
);
CREATE TABLE IF NOT EXISTS confirmations (
  id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL,
  decision TEXT NOT NULL,
  decided_by TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  reason TEXT,
  decided_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  object_id TEXT,
  grant_id TEXT,
  scope_id TEXT,
  reason TEXT,
  before_hash TEXT,
  after_hash TEXT
);
CREATE TABLE IF NOT EXISTS memory_marks (
  memory_id TEXT NOT NULL,
  mark TEXT NOT NULL,
  set_by TEXT NOT NULL,
  set_at TEXT NOT NULL,
  revoked_at TEXT,
  PRIMARY KEY(memory_id, mark)
);
CREATE TABLE IF NOT EXISTS index_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tombstones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  object_id TEXT NOT NULL,
  scope_id TEXT,
  content_hash TEXT,
  deleted_at TEXT NOT NULL,
  reason TEXT,
  meta_json TEXT
);
CREATE TABLE IF NOT EXISTS reinforcement_events (
  id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL,
  evidence_event_id TEXT NOT NULL,
  source TEXT NOT NULL,
  reason TEXT,
  actor TEXT NOT NULL,
  kind TEXT NOT NULL,
  before_weight REAL NOT NULL,
  after_weight REAL NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  revoked_by TEXT,
  revoke_reason TEXT,
  UNIQUE(memory_id, evidence_event_id)
);
CREATE TABLE IF NOT EXISTS authority_bindings (
  workspace_id TEXT NOT NULL,
  subject_kind TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  category TEXT NOT NULL,
  source TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  selected_by TEXT NOT NULL,
  selected_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id, subject_kind, subject_id, category)
);
CREATE TABLE IF NOT EXISTS legacy_batches (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  source_library_id TEXT NOT NULL,
  adapter_id TEXT NOT NULL,
  policy_version INTEGER NOT NULL,
  file_digest TEXT NOT NULL,
  target_audience TEXT NOT NULL,
  status TEXT NOT NULL,
  imported_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  plan_json TEXT,
  created_at TEXT NOT NULL,
  applied_at TEXT,
  undone_at TEXT
);
CREATE TABLE IF NOT EXISTS legacy_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id TEXT NOT NULL,
  memory_id TEXT,
  source_id TEXT,
  external_id TEXT NOT NULL,
  source_library_id TEXT NOT NULL,
  content_hash TEXT,
  external_kind TEXT,
  external_metadata TEXT,
  action TEXT NOT NULL,
  created_at TEXT NOT NULL,
  undone_at TEXT,
  UNIQUE(batch_id, external_id)
);
CREATE TABLE IF NOT EXISTS persons (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  merged_into_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS person_names (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  name_kind TEXT NOT NULL DEFAULT 'display',
  is_primary INTEGER NOT NULL DEFAULT 0,
  valid_from TEXT,
  valid_to TEXT,
  source_id TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS utterance_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  memory_id TEXT,
  source_id TEXT,
  speaker_person_id TEXT,
  listener_person_id TEXT,
  occurred_at TEXT,
  captured_at TEXT,
  scene TEXT,
  session_id TEXT,
  origin_module TEXT,
  origin_ref TEXT,
  quote_policy TEXT NOT NULL DEFAULT 'reference-only',
  raw_quote_sha256 TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  memory_id TEXT,
  utterance_id TEXT,
  parent_claim_id TEXT,
  layer INTEGER NOT NULL DEFAULT 0,
  predicate TEXT,
  object_text TEXT,
  reported INTEGER NOT NULL DEFAULT 0,
  occurred_at TEXT,
  certainty TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS claim_roles (
  claim_id TEXT NOT NULL,
  role TEXT NOT NULL,
  person_id TEXT,
  surface_text TEXT,
  resolution TEXT NOT NULL DEFAULT 'unresolved',
  certainty TEXT NOT NULL DEFAULT 'medium',
  ordinal INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(claim_id, role, ordinal)
);
CREATE TABLE IF NOT EXISTS memory_derivations (
  derived_memory_id TEXT NOT NULL,
  source_memory_id TEXT NOT NULL,
  source_version_no INTEGER NOT NULL,
  source_revision_token TEXT,
  relation TEXT NOT NULL DEFAULT 'summarizes',
  created_at TEXT NOT NULL,
  PRIMARY KEY(derived_memory_id, source_memory_id, relation)
);
CREATE TABLE IF NOT EXISTS identity_bindings (
  workspace_id TEXT NOT NULL,
  role TEXT NOT NULL,
  person_id TEXT NOT NULL,
  confirmed_by TEXT NOT NULL,
  confirmed_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id, role)
);
CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(memory_id UNINDEXED, content, tokenize='unicode61');
CREATE INDEX IF NOT EXISTS idx_sources_scope ON sources(scope_id);
CREATE INDEX IF NOT EXISTS idx_memories_scope_status ON memories(scope_id, status);
CREATE INDEX IF NOT EXISTS idx_memory_sources_source ON memory_sources(source_id);
CREATE INDEX IF NOT EXISTS idx_grants_scope_subject ON grants(scope_id, subject_id, status);
CREATE INDEX IF NOT EXISTS idx_versions_memory ON memory_versions(memory_id);
CREATE INDEX IF NOT EXISTS idx_reinforcement_memory ON reinforcement_events(memory_id, created_at);
CREATE INDEX IF NOT EXISTS idx_authority_scope ON authority_bindings(workspace_id, subject_kind, subject_id, category);
CREATE INDEX IF NOT EXISTS idx_legacy_batches_scope ON legacy_batches(workspace_id, created_at);
CREATE INDEX IF NOT EXISTS idx_legacy_items_lookup ON legacy_items(source_library_id, external_id);
CREATE INDEX IF NOT EXISTS idx_legacy_items_batch ON legacy_items(batch_id);
CREATE INDEX IF NOT EXISTS idx_persons_scope ON persons(workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_person_names_lookup ON person_names(workspace_id, normalized_name);
CREATE INDEX IF NOT EXISTS idx_person_names_person ON person_names(person_id);
CREATE INDEX IF NOT EXISTS idx_utterance_events_scope ON utterance_events(workspace_id, memory_id);
CREATE INDEX IF NOT EXISTS idx_claims_scope_memory ON claims(workspace_id, memory_id);
CREATE INDEX IF NOT EXISTS idx_claims_utterance ON claims(utterance_id);
CREATE INDEX IF NOT EXISTS idx_claim_roles_person ON claim_roles(person_id);
CREATE INDEX IF NOT EXISTS idx_derivations_source ON memory_derivations(source_memory_id);
`;

function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}
function iso(ms) { return new Date(ms).toISOString(); }
function clone(value) { return value === undefined ? undefined : JSON.parse(JSON.stringify(value)); }
function safeJson(value, fallback) {
  try { return JSON.parse(value); } catch { return fallback; }
}
function normalize(value) { return String(value ?? '').normalize('NFKC').toLowerCase(); }

function queryTerms(query) {
  const norm = normalize(query);
  const words = (norm.match(/[a-z0-9_]+/g) || []).filter((word) => word.length >= 2);
  const cjkRuns = norm.match(/[\u3400-\u9fff]+/g) || [];
  const grams = [];
  for (const run of cjkRuns) {
    if (run.length === 1) grams.push(run);
    else for (let i = 0; i < run.length - 1; i += 1) grams.push(run.slice(i, i + 2));
  }
  return { norm, terms: [...new Set([...words, ...grams])], hasCjk: cjkRuns.length > 0 };
}

function scoreText(query, terms, text, subject = '') {
  if (terms.length === 0) return 0;
  const hay = normalize(`${subject ?? ''}\n${text ?? ''}`);
  const matched = terms.filter((term) => hay.includes(term));
  if (matched.length === 0) return 0;
  let score = matched.length / terms.length;
  if (query && hay.includes(normalize(query))) score += 1;
  return score + matched.length * 0.01;
}

function permissionDenied() { return { ok: false, code: 'not-authorized' }; }

/**
 * Open the H memory store. The caller owns the data root (in DSH it is
 * $DSH_HOME/soulheart/h-memory). An existing empty, corrupt, or incompatible
 * database is refused rather than replaced. No network or model is read.
 */
export function openHMemoryStore({ rootDir, dbFile = 'h-memory.sqlite', now = () => Date.now(), faults = {}, capacity = 5000, reinforcementPolicy = {} } = {}) {
  const root = ensureHMemoryRoot(rootDir);
  const dbPath = resolveInsideHMemoryRoot(root, dbFile);
  const existed = fs.existsSync(dbPath);
  if (existed) {
    let stat;
    try { stat = fs.statSync(dbPath); } catch { stat = null; }
    if (!stat || !stat.isFile() || stat.size === 0) {
      const error = new Error('existing H memory database is empty or not a file');
      error.code = 'h-memory-store-invalid';
      throw error;
    }
  }
  let db = null;
  try {
    db = new DatabaseSync(dbPath);
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    let version = null;
    if (existed) {
      const hasMeta = db.prepare("SELECT 1 AS n FROM sqlite_master WHERE type='table' AND name='meta'").get()?.n === 1;
      if (!hasMeta) {
        const error = new Error('existing H memory database has no recognized schema');
        error.code = 'h-memory-store-invalid';
        throw error;
      }
      version = db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.value ?? null;
      if (version !== String(H_MEMORY_SCHEMA_VERSION) && version !== String(H_MEMORY_STORAGE_VERSION)) {
        const error = new Error(`H memory schema version mismatch: ${version}`);
        error.code = 'h-memory-schema-version-mismatch';
        throw error;
      }
      const columns = new Set(db.prepare('PRAGMA table_info(memories)').all().map((column) => column.name));
      for (const required of ['subject_kind', 'origin_kind', 'audience', 'recall_weight', 'locked', 'archived_at']) {
        if (!columns.has(required)) throw Object.assign(new Error(`H memory schema needs an explicit upgrade: missing ${required}`), { code: 'h-memory-schema-needs-upgrade' });
      }
    } else {
      db.exec(DDL);
      db.prepare('INSERT OR IGNORE INTO meta(key,value) VALUES (?,?)').run('schema_version', String(H_MEMORY_SCHEMA_VERSION));
      db.prepare('INSERT OR IGNORE INTO meta(key,value) VALUES (?,?)').run('db_id', crypto.randomUUID());
      db.prepare('INSERT OR IGNORE INTO meta(key,value) VALUES (?,?)').run('created_at', iso(now()));
    }
    db.exec(DDL);
    ensureHMemory416Schema(db);
    const storageVersion = db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.value ?? null;
    if (storageVersion === String(H_MEMORY_SCHEMA_VERSION)) {
      const hasOwnership = db.prepare('SELECT 1 AS n FROM h419_memory_ownership LIMIT 1').get()?.n === 1
        || db.prepare('SELECT 1 AS n FROM h419_grant_binding LIMIT 1').get()?.n === 1;
      if (hasOwnership) {
        db.prepare("UPDATE meta SET value=? WHERE key='schema_version'").run(String(H_MEMORY_STORAGE_VERSION));
      }
    }
    version = db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.value ?? null;
    if (version !== String(H_MEMORY_SCHEMA_VERSION) && version !== String(H_MEMORY_STORAGE_VERSION)) {
      throw Object.assign(new Error(`H memory schema version mismatch: ${version}`), { code: 'h-memory-schema-version-mismatch' });
    }
    db.prepare('INSERT OR IGNORE INTO meta(key,value) VALUES (?,?)').run('identity_schema', String(H_MEMORY_IDENTITY_SCHEMA_VERSION));
    db.exec('PRAGMA journal_mode=WAL;');
    const policy = { ...H_MEMORY_REINFORCEMENT_DEFAULT, ...(reinforcementPolicy && typeof reinforcementPolicy === 'object' ? reinforcementPolicy : {}) };
    if (!Number.isFinite(policy.maxWeight) || policy.maxWeight < H_MEMORY_BASE_WEIGHT) throw Object.assign(new Error('invalid reinforcement policy'), { code: 'h-memory-invalid-policy' });
    return new HMemoryStore({ db, dbPath, rootDir: root, now, faults, capacity, reinforcementPolicy: policy });
  } catch (error) {
    try { db?.close(); } catch { /* preserve the original error */ }
    throw error;
  }
}

class HMemoryStore {
  constructor({ db, dbPath, rootDir, now, faults, capacity, reinforcementPolicy }) {
    this.db = db;
    this.dbPath = dbPath;
    this.rootDir = rootDir;
    this.now = now;
    this.faults = faults || {};
    this.capacity = Number.isFinite(capacity) && capacity > 0 ? Math.floor(capacity) : null;
    this.reinforcementPolicy = { ...H_MEMORY_REINFORCEMENT_DEFAULT, ...(reinforcementPolicy || {}) };
    this.guardPath = path.join(path.dirname(this.dbPath), 'tombstone-guard.json');
    this.tombstoneGuard = { memory: new Set(), source: new Set(), grant: new Set() };
    this.guardError = null;
    this.guardFinalizePending = false;
    this._guardTx = null;
    this.loadTombstoneGuard();
  }

  close() { this.db.close(); }
  nowIso() { return iso(this.now()); }
  newId(prefix) { return `${prefix}_${crypto.randomUUID()}`; }
  dbId() { return this.db.prepare("SELECT value FROM meta WHERE key='db_id'").get().value; }
  meta(key) { return this.db.prepare('SELECT value FROM meta WHERE key=?').get(key)?.value ?? null; }

  loadTombstoneGuard() {
    let pending = null;
    if (fs.existsSync(this.guardPath)) {
      try {
        const data = JSON.parse(fs.readFileSync(this.guardPath, 'utf8'));
        if (!data || ![1, 2].includes(data.version)) throw new Error('unsupported tombstone guard');
        for (const kind of ['memory', 'source', 'grant']) {
          if (!Array.isArray(data[kind])) throw new Error('invalid tombstone guard');
          for (const id of data[kind]) if (typeof id === 'string') this.tombstoneGuard[kind].add(id);
        }
        if (data.version === 2 && data.pending) {
          if (typeof data.pending.txId !== 'string' || !data.pending.entries) throw new Error('invalid pending tombstone guard');
          pending = data.pending;
        }
      } catch { this.guardError = 'tombstone-guard-unreadable'; }
    }
    if (pending && !this.guardError) {
      let committed = false;
      try { committed = Boolean(this.db.prepare('SELECT 1 AS ok FROM guard_transactions WHERE tx_id=?').get(pending.txId)); } catch { committed = false; }
      if (committed) {
        for (const kind of ['memory', 'source', 'grant']) for (const id of (pending.entries[kind] ?? [])) this.tombstoneGuard[kind].add(id);
      }
      try { this.saveTombstoneGuard(); } catch { this.guardError = 'tombstone-guard-write-failed'; }
    }
    try {
      for (const row of this.db.prepare('SELECT kind,object_id FROM tombstones').all()) {
        if (this.tombstoneGuard[row.kind]) this.tombstoneGuard[row.kind].add(row.object_id);
      }
      if (!this.guardError && (this.tombstoneGuard.memory.size || this.tombstoneGuard.source.size || this.tombstoneGuard.grant.size)) {
        this.saveTombstoneGuard();
      }
    } catch { /* older databases may not yet have the table; 4.8 fresh stores do */ }
  }

  saveTombstoneGuard() {
    if (this.guardError) return;
    this.writeTombstoneGuard();
  }

  writeTombstoneGuard(pending = null) {
    const data = { version: 2, memory: [...this.tombstoneGuard.memory].sort(), source: [...this.tombstoneGuard.source].sort(), grant: [...this.tombstoneGuard.grant].sort() };
    if (pending) {
      data.pending = { txId: pending.txId, at: this.nowIso(), entries: {
        memory: [...pending.entries.memory].sort(), source: [...pending.entries.source].sort(), grant: [...pending.entries.grant].sort(),
      } };
    }
    const tmp = `${this.guardPath}.${process.pid}.tmp`;
    let fd = null;
    try {
      fd = fs.openSync(tmp, 'w'); fs.writeFileSync(fd, JSON.stringify(data, null, 2) + '\n', 'utf8'); fs.fsyncSync(fd); fs.closeSync(fd); fd = null;
      fs.renameSync(tmp, this.guardPath);
      try { const dir = fs.openSync(path.dirname(this.guardPath), 'r'); fs.fsyncSync(dir); fs.closeSync(dir); } catch { /* directory fsync is not available on every Windows volume */ }
    } catch (error) { if (fd !== null) try { fs.closeSync(fd); } catch {} try { fs.rmSync(tmp, { force: true }); } catch {} throw error; }
  }

  rememberDeletion(kind, id) {
    if (!this.tombstoneGuard[kind]) return;
    if (this.guardError) throw new Error('tombstone-guard-unavailable');
    if (!this._guardTx) throw new Error('tombstone-guard-outside-transaction');
    this._guardTx.entries[kind].add(id);
  }

  tx(fn) {
    if (this._guardTx) throw new Error('nested-transaction-not-supported');
    const txId = `gtx_${crypto.randomUUID()}`;
    const entries = { memory: new Set(), source: new Set(), grant: new Set() };
    this._guardTx = { txId, entries };
    let pendingWritten = false;
    try {
      this.db.exec('BEGIN IMMEDIATE');
      const result = fn();
      const hasPending = entries.memory.size > 0 || entries.source.size > 0 || entries.grant.size > 0;
      if (hasPending) {
        if (this.faults.failNextGuardWrite) { this.faults.failNextGuardWrite = false; throw new Error('injected-guard-write-failure'); }
        this.writeTombstoneGuard({ txId, entries });
        pendingWritten = true;
        this.db.prepare('INSERT OR REPLACE INTO guard_transactions(tx_id, committed_at) VALUES (?,?)').run(txId, this.nowIso());
        if (this.faults.failNextDbCommit) { this.faults.failNextDbCommit = false; throw new Error('injected-db-commit-failure'); }
      }
      this.db.exec('COMMIT');
      if (hasPending) {
        for (const kind of ['memory', 'source', 'grant']) for (const id of entries[kind]) this.tombstoneGuard[kind].add(id);
        if (this.faults.failNextGuardFinalizeWrite) { this.faults.failNextGuardFinalizeWrite = false; this.guardFinalizePending = true; }
        else {
          try { this.saveTombstoneGuard(); this.guardFinalizePending = false; }
          catch { this.guardFinalizePending = true; }
        }
      }
      return result;
    } catch (error) {
      try { this.db.exec('ROLLBACK'); } catch { /* ignore */ }
      if (pendingWritten) {
        try { this.saveTombstoneGuard(); } catch { this.guardError = 'tombstone-guard-cleanup-failed'; }
      }
      throw error;
    } finally { this._guardTx = null; }
  }

  audit({ actor, action, objectId = null, grantId = null, scopeId = null, reason = null, before = null, after = null }) {
    this.db.prepare(`INSERT INTO audit_events
      (at, actor, action, object_id, grant_id, scope_id, reason, before_hash, after_hash)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(
      this.nowIso(), actor, action, objectId, grantId, scopeId, reason ?? null,
      before === null ? null : sha256(JSON.stringify(before)),
      after === null ? null : sha256(JSON.stringify(after)),
    );
  }

  grantRow(grantId) { return this.db.prepare('SELECT * FROM grants WHERE id=?').get(grantId) ?? null; }
  grantAction(grant, action, purpose) {
    if (!grant || grant.status !== 'active') return false;
    if (grant.expires_at && Date.parse(grant.expires_at) <= this.now()) return false;
    const actions = safeJson(grant.actions, []);
    if (!actions.includes(action) && !actions.includes('*')) return false;
    if (!purpose) return false;
    const purposes = safeJson(grant.purposes, []);
    return purposes.includes('*') || purposes.includes(purpose);
  }
  hasPermission(actor, scopeId, action, purpose = null) {
    if (typeof actor !== 'string' || !actor) return false;
    if (actor === scopeId) return action === '*' ? true : (GRANT_ACTIONS.includes(action) || action === 'read');
    const grants = this.db.prepare("SELECT * FROM grants WHERE scope_id=? AND subject_id=? AND status='active'").all(scopeId, actor);
    return grants.some((grant) => this.grantAction(grant, action, purpose));
  }
  memoryAudienceAllows(memory, contextAudience) {
    const audience = safeJson(memory?.audience, []);
    if (!Array.isArray(audience) || audience.length === 0) return false;
    if (audience.includes('*')) return true;
    return typeof contextAudience === 'string' && audience.includes(contextAudience);
  }
  canAccessMemory(actor, memory, { action = 'read', purpose = null, contextAudience = null } = {}) {
    if (!memory || !this.hasPermission(actor, memory.scope_id, action, purpose)) return false;
    const hasContext = typeof contextAudience === 'string' && contextAudience.length > 0;
    if (actor === memory.scope_id) return hasContext ? this.memoryAudienceAllows(memory, contextAudience) : true;
    return hasContext && this.memoryAudienceAllows(memory, contextAudience);
  }
  /**
   * 4.20 W3 history boundary: a historical snapshot is readable only when the
   * CURRENT record is still readable by the same actor/audience AND the
   * snapshot itself allows that audience. Narrowing an audience therefore
   * withdraws older versions too; widening never exposes an older, narrower
   * version. Deleted records have no current row, so their history disappears
   * with them.
   */
  historyVersionAllows(actor, current, snapshot, { action = 'read', purpose = null, contextAudience = null } = {}) {
    if (!current || !snapshot) return false;
    if (!this.canAccessMemory(actor, current, { action, purpose, contextAudience })) return false;
    return this.canAccessMemory(actor, { ...snapshot, scope_id: snapshot.scope_id ?? current.scope_id },
      { action, purpose, contextAudience });
  }
  deny() { return permissionDenied(); }

  personRow(personId) {
    return this.db.prepare('SELECT * FROM persons WHERE id=?').get(personId) ?? null;
  }

  personNameRows(personId) {
    return this.db.prepare(`SELECT * FROM person_names WHERE person_id=?
      ORDER BY is_primary DESC, created_at, id`).all(personId).map((row) => ({
      id: row.id, name: row.name, normalizedName: row.normalized_name, nameKind: row.name_kind,
      isPrimary: row.is_primary === 1, validFrom: row.valid_from, validTo: row.valid_to,
      sourceId: row.source_id, createdAt: row.created_at,
    }));
  }

  personView(personId, scopeId = null) {
    const row = this.personRow(personId);
    if (!row || (scopeId !== null && row.workspace_id !== scopeId)) return null;
    const names = this.personNameRows(personId);
    const primary = names.find((name) => name.isPrimary) ?? names[0] ?? null;
    return {
      id: row.id, workspaceId: row.workspace_id, kind: row.kind, status: row.status,
      mergedIntoId: row.merged_into_id, displayName: primary?.name ?? null, names,
      createdAt: row.created_at, updatedAt: row.updated_at,
    };
  }

  createPerson({ scopeId, actor, kind = 'other', displayName, nameKind = 'display' } = {}) {
    if (!this.hasPermission(actor, scopeId, 'write')) return this.deny();
    if (!H_PERSON_KINDS.includes(kind)) return { ok: false, code: 'invalid-person-kind' };
    if (!H_NAME_KINDS.includes(nameKind)) return { ok: false, code: 'invalid-name-kind' };
    const name = displayNameText(displayName);
    if (!name || name.length > 200) return { ok: false, code: 'invalid-person-name' };
    const id = this.newId('per');
    const at = this.nowIso();
    this.tx(() => {
      this.db.prepare(`INSERT INTO persons(id,workspace_id,kind,status,merged_into_id,created_at,updated_at,created_by)
        VALUES (?,?,?,?,?,?,?,?)`).run(id, scopeId, kind, 'active', null, at, at, actor);
      this.db.prepare(`INSERT INTO person_names(id,workspace_id,person_id,name,normalized_name,name_kind,is_primary,
        valid_from,valid_to,source_id,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(this.newId('pnm'), scopeId, id, name, normalizePersonName(name), nameKind, 1, null, null, null, at, actor);
      this.audit({ actor, action: 'person.created', objectId: id, scopeId, after: { kind, name } });
    });
    return { ok: true, personId: id, person: this.personView(id, scopeId) };
  }

  listPersons({ scopeId, actor = scopeId } = {}) {
    if (actor && !this.hasPermission(actor, scopeId, 'read')) return this.deny();
    const rows = this.db.prepare('SELECT * FROM persons WHERE workspace_id=? ORDER BY created_at, id').all(scopeId);
    const items = rows.map((row) => this.personView(row.id, scopeId)).filter(Boolean);
    return { ok: true, items, total: items.length };
  }

  renamePerson({ personId, actor, name, reason = 'person-renamed' } = {}) {
    const row = this.personRow(personId);
    if (!row) return { ok: false, code: 'not-found' };
    if (!this.hasPermission(actor, row.workspace_id, 'write')) return this.deny();
    const displayName = displayNameText(name);
    if (!displayName || displayName.length > 200) return { ok: false, code: 'invalid-person-name' };
    const at = this.nowIso();
    const before = this.personView(personId, row.workspace_id).displayName;
    this.tx(() => {
      this.db.prepare('UPDATE person_names SET is_primary=0 WHERE person_id=? AND workspace_id=? AND is_primary=1')
        .run(personId, row.workspace_id);
      this.db.prepare(`INSERT INTO person_names(id,workspace_id,person_id,name,normalized_name,name_kind,is_primary,
        valid_from,valid_to,source_id,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(this.newId('pnm'), row.workspace_id, personId, displayName, normalizePersonName(displayName), 'display', 1, null, null, null, at, actor);
      this.db.prepare('UPDATE persons SET updated_at=? WHERE id=?').run(at, personId);
      this.audit({ actor, action: 'person.renamed', objectId: personId, scopeId: row.workspace_id, reason,
        before: { displayName: before }, after: { displayName } });
    });
    return { ok: true, personId, person: this.personView(personId, row.workspace_id), previousDisplayName: before };
  }

  addPersonName({ personId, actor, name, nameKind = 'alias', validFrom = null, validTo = null, sourceId = null, primary = false } = {}) {
    const row = this.personRow(personId);
    if (!row) return { ok: false, code: 'not-found' };
    if (!this.hasPermission(actor, row.workspace_id, 'write')) return this.deny();
    if (!H_NAME_KINDS.includes(nameKind)) return { ok: false, code: 'invalid-name-kind' };
    const value = displayNameText(name);
    if (!value || value.length > 200) return { ok: false, code: 'invalid-person-name' };
    if (sourceId) {
      const source = this.sourceRow(sourceId);
      if (!source || source.scope_id !== row.workspace_id) return { ok: false, code: 'invalid-source' };
    }
    const at = this.nowIso();
    const id = this.newId('pnm');
    this.tx(() => {
      if (primary === true || nameKind === 'display' && primary !== false) {
        this.db.prepare('UPDATE person_names SET is_primary=0 WHERE person_id=? AND workspace_id=? AND is_primary=1')
          .run(personId, row.workspace_id);
      }
      this.db.prepare(`INSERT INTO person_names(id,workspace_id,person_id,name,normalized_name,name_kind,is_primary,
        valid_from,valid_to,source_id,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, row.workspace_id, personId, value, normalizePersonName(value), nameKind, primary === true ? 1 : 0,
          validFrom ?? null, validTo ?? null, sourceId ?? null, at, actor);
      this.db.prepare('UPDATE persons SET updated_at=? WHERE id=?').run(at, personId);
      this.audit({ actor, action: 'person.name-added', objectId: personId, scopeId: row.workspace_id,
        after: { name: value, nameKind, primary: primary === true } });
    });
    return { ok: true, personId, nameId: id, person: this.personView(personId, row.workspace_id) };
  }

  resolvePersonByName({ scopeId, name } = {}) {
    const normalized = normalizePersonName(name);
    if (!normalized) return { ok: true, items: [], ambiguous: false };
    const rows = this.db.prepare(`SELECT p.id, p.kind, p.status, n.name, n.name_kind, n.is_primary
      FROM person_names n JOIN persons p ON p.id=n.person_id
      WHERE n.workspace_id=? AND n.normalized_name=? AND p.workspace_id=? AND p.status='active'
      ORDER BY n.is_primary DESC, n.created_at, n.id`).all(scopeId, normalized, scopeId);
    const seen = new Set();
    const items = [];
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      const person = this.personView(row.id, scopeId);
      items.push({ personId: row.id, kind: row.kind, displayName: person?.displayName ?? row.name,
        matchedName: row.name, matchedNameKind: row.name_kind, isPrimary: row.is_primary === 1 });
    }
    return { ok: true, items, ambiguous: items.length !== 1, found: items.length > 0 };
  }

  recordSourceReference({ scopeId, actor, kind = 'utterance-reference', module = 'manual', ref = null,
    occurredAt = null, capturedAt = null, idempotencyKey = null, sensitivity = 'normal', digest = null } = {}) {
    if (!this.hasPermission(actor, scopeId, 'write')) return this.deny();
    if (idempotencyKey) {
      const existing = this.db.prepare('SELECT * FROM sources WHERE scope_id=? AND idempotency_key=?').get(scopeId, idempotencyKey);
      if (existing) return { ok: true, sourceId: existing.id, deduplicated: true, contentStored: false };
      const otherScope = this.db.prepare('SELECT 1 FROM sources WHERE idempotency_key=? AND scope_id<>? LIMIT 1').get(idempotencyKey, scopeId);
      if (otherScope) return { ok: false, code: 'idempotency-key-conflict' };
    }
    const id = this.newId('src');
    const at = this.nowIso();
    const contentHash = typeof digest === 'string' && digest.trim() ? digest.trim() : sha256(`reference:${module}:${ref ?? ''}:${kind}`);
    this.tx(() => {
      this.db.prepare(`INSERT INTO sources(id,source_kind,source_module,source_ref,captured_at,occurred_at,content,content_hash,
        sensitivity,scope_id,grant_id,created_by,created_at,idempotency_key)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        id, kind, module, ref, capturedAt ?? at, occurredAt, null, contentHash, sensitivity, scopeId, null, actor, at, idempotencyKey);
      this.audit({ actor, action: 'source.reference-reserved', objectId: id, scopeId, after: { contentHash, kind, module, ref } });
    });
    return { ok: true, sourceId: id, contentHash, contentStored: false };
  }

  setIdentityBinding({ workspaceId, role, personId, actor } = {}) {
    if (!this.hasPermission(actor, workspaceId, 'write')) return this.deny();
    if (!['owner', 'agent'].includes(role)) return { ok: false, code: 'invalid-identity-role' };
    const person = this.personRow(personId);
    if (!person || person.workspace_id !== workspaceId || person.status !== 'active') {
      return { ok: false, code: 'invalid-identity-person' };
    }
    const at = this.nowIso();
    this.tx(() => {
      this.db.prepare(`INSERT INTO identity_bindings(workspace_id,role,person_id,confirmed_by,confirmed_at)
        VALUES (?,?,?,?,?) ON CONFLICT(workspace_id,role) DO UPDATE SET
        person_id=excluded.person_id, confirmed_by=excluded.confirmed_by, confirmed_at=excluded.confirmed_at`)
        .run(workspaceId, role, personId, actor, at);
      this.audit({ actor, action: 'identity.bound', objectId: `${workspaceId}:${role}`, scopeId: workspaceId,
        after: { role, personId } });
    });
    return { ok: true, binding: { workspaceId, role, personId, confirmedBy: actor, confirmedAt: at } };
  }

  clearIdentityBinding({ workspaceId, role, actor } = {}) {
    if (!this.hasPermission(actor, workspaceId, 'write')) return this.deny();
    if (!['owner', 'agent'].includes(role)) return { ok: false, code: 'invalid-identity-role' };
    this.tx(() => {
      this.db.prepare('DELETE FROM identity_bindings WHERE workspace_id=? AND role=?').run(workspaceId, role);
      this.audit({ actor, action: 'identity.unbound', objectId: `${workspaceId}:${role}`, scopeId: workspaceId, before: { role } });
    });
    return { ok: true, workspaceId, role, removed: true };
  }

  listIdentityBindings(workspaceId) {
    return this.db.prepare('SELECT * FROM identity_bindings WHERE workspace_id=? ORDER BY role').all(workspaceId).map((row) => {
      const person = this.personView(row.person_id, workspaceId);
      return {
        workspaceId: row.workspace_id, role: row.role, personId: row.person_id,
        displayName: person?.displayName ?? null, confirmedBy: row.confirmed_by, confirmedAt: row.confirmed_at,
      };
    });
  }

  getIdentityBinding(workspaceId, role) {
    return this.listIdentityBindings(workspaceId).find((item) => item.role === role) ?? null;
  }

  addGrant({ scopeId, subjectId, actions, purposes = ['*'], actor, note = null, expiresAt = null }) {
    if (actor !== scopeId) return this.deny();
    if (!Array.isArray(actions) || actions.length === 0 || actions.some((a) => !GRANT_ACTIONS.includes(a))) {
      return { ok: false, code: 'invalid-grant-actions' };
    }
    if (!Array.isArray(purposes) || purposes.length === 0) return { ok: false, code: 'invalid-grant-purposes' };
    if (typeof subjectId !== 'string' || !subjectId) return { ok: false, code: 'invalid-grant-subject' };
    if (expiresAt !== null && (typeof expiresAt !== 'string' || !Number.isFinite(Date.parse(expiresAt)))) return { ok: false, code: 'invalid-grant-expiry' };
    const id = this.newId('grant');
    const at = this.nowIso();
    this.tx(() => {
      this.db.prepare(`INSERT INTO grants(id,scope_id,subject_kind,subject_id,actions,purposes,status,epoch,issued_at,expires_at,issued_by,note)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, scopeId, 'workspace', subjectId, JSON.stringify(actions), JSON.stringify(purposes), 'active', 1, at, expiresAt, actor, note);
      this.audit({ actor, action: 'grant.created', objectId: id, grantId: id, scopeId, after: { subjectId, actions, purposes } });
    });
    return { ok: true, grantId: id, scopeId, subjectId, actions, purposes, expiresAt };
  }

  revokeGrant({ grantId, actor }) {
    const grant = this.grantRow(grantId);
    if (!grant) return { ok: false, code: 'not-found' };
    if (actor !== grant.scope_id) return this.deny();
    const at = this.nowIso();
    this.tx(() => {
      this.db.prepare("UPDATE grants SET status='revoked', revoked_at=?, epoch=epoch+1 WHERE id=?").run(at, grantId);
      this.db.prepare("INSERT INTO tombstones(kind,object_id,scope_id,content_hash,deleted_at,reason) VALUES('grant',?,?,?,?,?)")
        .run(grantId, grant.scope_id, null, at, 'grant-revoked');
      this.rememberDeletion('grant', grantId);
      this.audit({ actor, action: 'grant.revoked', objectId: grantId, grantId, scopeId: grant.scope_id,
        before: { status: grant.status, epoch: grant.epoch }, after: { status: 'revoked', epoch: grant.epoch + 1 } });
    });
    return { ok: true, grantId, revoked: true };
  }

  recordSource({ scopeId, actor, kind = 'user_message', module = 'user', ref = null, content,
    occurredAt = null, capturedAt = null, idempotencyKey = null, sensitivity = 'normal', grantId = null,
    purpose = null }) {
    if (!this.hasPermission(actor, scopeId, 'write', purpose)) return this.deny();
    if (typeof content !== 'string' || content.length === 0) return { ok: false, code: 'empty-source-content' };
    if (idempotencyKey) {
      const existing = this.db.prepare('SELECT * FROM sources WHERE scope_id=? AND idempotency_key=?').get(scopeId, idempotencyKey);
      if (existing) return { ok: true, sourceId: existing.id, deduplicated: true };
      const otherScope = this.db.prepare('SELECT 1 FROM sources WHERE idempotency_key=? AND scope_id<>? LIMIT 1').get(idempotencyKey, scopeId);
      if (otherScope) return { ok: false, code: 'idempotency-key-conflict' };
    }
    const id = this.newId('src');
    const at = this.nowIso();
    const contentHash = sha256(content);
    this.tx(() => {
      this.db.prepare(`INSERT INTO sources(id,source_kind,source_module,source_ref,captured_at,occurred_at,content,content_hash,
        sensitivity,scope_id,grant_id,created_by,created_at,idempotency_key)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        id, kind, module, ref, capturedAt ?? at, occurredAt, content, contentHash, sensitivity, scopeId, grantId, actor, at, idempotencyKey);
      this.audit({ actor, action: 'source.created', objectId: id, scopeId, after: { contentHash, kind, module, ref } });
    });
    return { ok: true, sourceId: id, contentHash };
  }

  sourceRow(sourceId) { return this.db.prepare('SELECT * FROM sources WHERE id=?').get(sourceId) ?? null; }
  memoryRow(memoryId) { return this.db.prepare('SELECT * FROM memories WHERE id=?').get(memoryId) ?? null; }
  memoryVersionNext(memoryId) {
    return (this.db.prepare('SELECT COALESCE(MAX(version_no),0) AS n FROM memory_versions WHERE memory_id=?').get(memoryId).n) + 1;
  }
  insertionSnapshot(memory) { return clone(memory); }

  /*
   * 4.14 identity records. All new tables live in this same H database. The
   * schema_version stays 1 so an older 4.13.0 reader can still open and read
   * plain memories. New records are workspace-scoped like memories/sources.
   */
  normalizeStructured({ scopeId, memoryId, actor, structured } = {}) {
    if (structured === undefined || structured === null) return { ok: true, structured: null };
    if (typeof structured !== 'object' || Array.isArray(structured)) return { ok: false, code: 'invalid-structured-data' };
    let rawUtterances;
    if (Array.isArray(structured.utterances)) rawUtterances = structured.utterances;
    else if (structured.utterance !== undefined && structured.utterance !== null) rawUtterances = [structured.utterance];
    else if (structured.utterances === undefined) rawUtterances = [];
    else return { ok: false, code: 'invalid-structured-utterances' };
    let rawClaims;
    if (structured.claims === undefined) rawClaims = [];
    else if (Array.isArray(structured.claims)) rawClaims = structured.claims;
    else return { ok: false, code: 'invalid-structured-claims' };
    const at = this.nowIso();
    const utteranceIds = new Set();
    const utterances = [];
    for (const raw of rawUtterances) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, code: 'invalid-utterance' };
      const existingId = typeof raw.id === 'string' && raw.id ? raw.id : null;
      let existing = null;
      if (existingId) {
        existing = this.db.prepare('SELECT * FROM utterance_events WHERE id=?').get(existingId) ?? null;
        if (existing && (existing.workspace_id !== scopeId || (existing.memory_id && existing.memory_id !== memoryId))) {
          return { ok: false, code: 'invalid-utterance-id' };
        }
      }
      const id = existingId ?? this.newId('utt');
      if (utteranceIds.has(id)) return { ok: false, code: 'duplicate-utterance-id' };
      utteranceIds.add(id);
      const quotePolicy = raw.quotePolicy === undefined ? 'reference-only' : raw.quotePolicy;
      if (!H_QUOTE_POLICIES.includes(quotePolicy)) return { ok: false, code: 'invalid-quote-policy' };
      const sourceId = typeof raw.sourceId === 'string' && raw.sourceId ? raw.sourceId : null;
      let source = null;
      const sameExistingSource = Boolean(existing && (existing.source_id ?? null) === (sourceId ?? null));
      if (sourceId) {
        source = this.sourceRow(sourceId);
        if (!source || source.scope_id !== scopeId) {
          return { ok: false, code: 'invalid-source' };
        }
        if (!sameExistingSource && (source.revoked_at || source.purged_at)) return { ok: false, code: 'invalid-source' };
      }
      if (quotePolicy === 'stored') {
        if (!source) return { ok: false, code: 'raw-quote-source-required' };
        const sourceUnavailable = Boolean(source.revoked_at || source.purged_at);
        if (!sameExistingSource && (typeof source.content !== 'string' || !source.content)) return { ok: false, code: 'raw-quote-unavailable' };
        if (sameExistingSource && !sourceUnavailable && (typeof source.content !== 'string' || !source.content)) {
          return { ok: false, code: 'raw-quote-unavailable' };
        }
      }
      for (const field of ['speakerPersonId', 'listenerPersonId']) {
        const personId = raw[field];
        if (personId === undefined || personId === null) continue;
        if (typeof personId !== 'string' || !personId) return { ok: false, code: 'invalid-person' };
        const person = this.personRow(personId);
        if (!person || person.workspace_id !== scopeId) return { ok: false, code: 'invalid-person' };
      }
      const textField = (value) => (typeof value === 'string' && value.length > 0 ? value : null);
      utterances.push({
        id, sourceId, speakerPersonId: raw.speakerPersonId ?? null, listenerPersonId: raw.listenerPersonId ?? null,
        occurredAt: textField(raw.occurredAt), capturedAt: textField(raw.capturedAt), scene: textField(raw.scene),
        sessionId: textField(raw.sessionId), originModule: textField(raw.originModule), originRef: textField(raw.originRef),
        quotePolicy, rawQuoteSha256: source?.content_hash ?? (typeof raw.rawQuoteSha256 === 'string' ? raw.rawQuoteSha256 : null),
        status: 'active', createdAt: existing?.created_at ?? null, updatedAt: at,
      });
    }
    const claimIds = new Set();
    const claims = [];
    const roleRowsFor = (rawClaim, rolesIn) => {
      let roles = rolesIn;
      if (roles === undefined || roles === null) {
        roles = [];
        const pushPerson = (role, personId, ordinal) => {
          if (typeof personId === 'string' && personId) roles.push({ role, personId, ordinal });
        };
        pushPerson('actor', rawClaim.actorPersonId ?? rawClaim.actor, 0);
        pushPerson('target', rawClaim.targetPersonId ?? rawClaim.target, 0);
        pushPerson('speaker', rawClaim.speakerPersonId ?? rawClaim.speaker, 0);
        pushPerson('listener', rawClaim.listenerPersonId ?? rawClaim.listener, 0);
        if (Array.isArray(rawClaim.mentioned)) {
          rawClaim.mentioned.forEach((personId, index) => pushPerson('mentioned', typeof personId === 'string' ? personId : personId?.personId, index));
        }
      }
      return roles;
    };
    for (const raw of rawClaims) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, code: 'invalid-claim' };
      const rawId = typeof raw.id === 'string' && raw.id ? raw.id : null;
      const existing = rawId ? this.db.prepare('SELECT * FROM claims WHERE id=?').get(rawId) ?? null : null;
      if (existing && (existing.workspace_id !== scopeId || (existing.memory_id && existing.memory_id !== memoryId))) {
        return { ok: false, code: 'invalid-claim-id' };
      }
      const id = rawId ?? this.newId('clm');
      if (claimIds.has(id)) return { ok: false, code: 'duplicate-claim-id' };
      claimIds.add(id);
      const certainty = raw.certainty === undefined ? 'medium' : raw.certainty;
      if (!H_CLAIM_CERTAINTIES.includes(certainty)) return { ok: false, code: 'invalid-certainty' };
      const rawRoles = roleRowsFor(raw, raw.roles);
      if (!Array.isArray(rawRoles)) return { ok: false, code: 'invalid-claim-roles' };
      const roles = [];
      rawRoles.forEach((rawRole, index) => {
        if (!rawRole || typeof rawRole !== 'object' || Array.isArray(rawRole)) {
          roles.push({ invalid: 'invalid-claim-role' });
          return;
        }
        if (!H_CLAIM_ROLES.includes(rawRole.role)) {
          roles.push({ invalid: 'invalid-claim-role' });
          return;
        }
        const personId = typeof rawRole.personId === 'string' && rawRole.personId ? rawRole.personId : null;
        if (personId) {
          const person = this.personRow(personId);
          if (!person || person.workspace_id !== scopeId) {
            roles.push({ invalid: 'invalid-person', role: rawRole.role, personId });
            return;
          }
        }
        const resolution = rawRole.resolution === undefined ? (personId ? 'resolved' : 'unresolved') : rawRole.resolution;
        if (!H_ROLE_RESOLUTIONS.includes(resolution)) {
          roles.push({ invalid: 'invalid-resolution', role: rawRole.role, personId });
          return;
        }
        if (resolution === 'resolved' && !personId) {
          roles.push({ invalid: 'resolved-role-requires-person', role: rawRole.role, personId });
          return;
        }
        const roleCertainty = rawRole.certainty === undefined ? 'medium' : rawRole.certainty;
        if (!H_CLAIM_CERTAINTIES.includes(roleCertainty)) {
          roles.push({ invalid: 'invalid-certainty', role: rawRole.role, personId });
          return;
        }
        roles.push({
          role: rawRole.role, personId, surfaceText: typeof rawRole.surfaceText === 'string' ? rawRole.surfaceText : null,
          resolution, certainty: roleCertainty,
          ordinal: Number.isInteger(rawRole.ordinal) && rawRole.ordinal >= 0 ? rawRole.ordinal : index,
        });
      });
      const invalidRole = roles.find((role) => role.invalid);
      if (invalidRole) return { ok: false, code: invalidRole.invalid };
      const rawLayer = raw.layer === undefined ? null : raw.layer;
      if (rawLayer !== null && (!Number.isInteger(rawLayer) || rawLayer < 0)) return { ok: false, code: 'invalid-layer' };
      claims.push({
        id, utteranceId: typeof raw.utteranceId === 'string' && raw.utteranceId ? raw.utteranceId : null,
        parentClaimId: typeof raw.parentClaimId === 'string' && raw.parentClaimId ? raw.parentClaimId : null,
        rawLayer, predicate: typeof raw.predicate === 'string' ? raw.predicate : null,
        objectText: typeof raw.objectText === 'string' ? raw.objectText : null,
        reported: raw.reported === true, occurredAt: typeof raw.occurredAt === 'string' ? raw.occurredAt : null,
        certainty, status: 'active', roles, createdAt: existing?.created_at ?? null, updatedAt: at,
      });
    }
    const claimById = new Map(claims.map((claim) => [claim.id, claim]));
    for (const claim of claims) {
      if (claim.utteranceId && !utteranceIds.has(claim.utteranceId)) return { ok: false, code: 'invalid-claim-utterance' };
      if (claim.parentClaimId) {
        if (claim.parentClaimId === claim.id || !claimById.has(claim.parentClaimId)) return { ok: false, code: 'invalid-parent-claim' };
        const parent = claimById.get(claim.parentClaimId);
        if (parent.parentClaimId === claim.id) return { ok: false, code: 'invalid-parent-claim' };
        claim.layer = claim.rawLayer ?? ((Number.isInteger(parent.layer) ? parent.layer : 0) + 1);
      } else {
        claim.layer = claim.rawLayer ?? 0;
      }
      if (claim.utteranceId === null && utterances.length === 1) claim.utteranceId = utterances[0].id;
      claim.reported = claim.reported === true || claim.layer > 0;
      delete claim.rawLayer;
    }
    return { ok: true, structured: { utterances, claims } };
  }

  insertStructuredTx({ scopeId, actor, memoryId, structured }) {
    const at = this.nowIso();
    for (const claim of this.db.prepare('SELECT id FROM claims WHERE memory_id=? AND workspace_id=?').all(memoryId, scopeId)) {
      this.db.prepare('DELETE FROM claim_roles WHERE claim_id=?').run(claim.id);
    }
    this.db.prepare('DELETE FROM claims WHERE memory_id=? AND workspace_id=?').run(memoryId, scopeId);
    this.db.prepare('DELETE FROM utterance_events WHERE memory_id=? AND workspace_id=?').run(memoryId, scopeId);
    for (const utterance of structured.utterances) {
      this.db.prepare(`INSERT INTO utterance_events(id,workspace_id,memory_id,source_id,speaker_person_id,listener_person_id,
        occurred_at,captured_at,scene,session_id,origin_module,origin_ref,quote_policy,raw_quote_sha256,status,created_at,updated_at,created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        utterance.id, scopeId, memoryId, utterance.sourceId ?? null, utterance.speakerPersonId ?? null,
        utterance.listenerPersonId ?? null, utterance.occurredAt ?? null, utterance.capturedAt ?? null,
        utterance.scene ?? null, utterance.sessionId ?? null, utterance.originModule ?? null, utterance.originRef ?? null,
        utterance.quotePolicy, utterance.rawQuoteSha256 ?? null, 'active', utterance.createdAt ?? at, utterance.updatedAt ?? at, actor);
    }
    for (const claim of structured.claims) {
      this.db.prepare(`INSERT INTO claims(id,workspace_id,memory_id,utterance_id,parent_claim_id,layer,predicate,object_text,
        reported,occurred_at,certainty,status,created_at,updated_at,created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        claim.id, scopeId, memoryId, claim.utteranceId ?? null, claim.parentClaimId ?? null, claim.layer,
        claim.predicate ?? null, claim.objectText ?? null, claim.reported ? 1 : 0, claim.occurredAt ?? null,
        claim.certainty, 'active', claim.createdAt ?? at, claim.updatedAt ?? at, actor);
      for (const role of claim.roles) {
        this.db.prepare(`INSERT INTO claim_roles(claim_id,role,person_id,surface_text,resolution,certainty,ordinal)
          VALUES (?,?,?,?,?,?,?)`).run(claim.id, role.role, role.personId ?? null, role.surfaceText ?? null,
          role.resolution, role.certainty, role.ordinal);
      }
    }
  }

  structuredRows(memoryId) {
    const utterances = this.db.prepare(`SELECT * FROM utterance_events WHERE memory_id=? ORDER BY created_at, id`).all(memoryId);
    const claims = this.db.prepare(`SELECT * FROM claims WHERE memory_id=? ORDER BY layer, created_at, id`).all(memoryId);
    const roleRows = this.db.prepare(`SELECT cr.* FROM claim_roles cr JOIN claims c ON c.id=cr.claim_id
      WHERE c.memory_id=? ORDER BY cr.claim_id, cr.role, cr.ordinal`).all(memoryId);
    const roleMap = new Map();
    for (const row of roleRows) {
      if (!roleMap.has(row.claim_id)) roleMap.set(row.claim_id, []);
      roleMap.get(row.claim_id).push({
        role: row.role, personId: row.person_id ?? null, surfaceText: row.surface_text ?? null,
        resolution: row.resolution, certainty: row.certainty, ordinal: row.ordinal,
      });
    }
    return { utterances, claims, roleMap };
  }

  structuredSnapshot(memoryId) {
    if (!memoryId) return null;
    const { utterances, claims, roleMap } = this.structuredRows(memoryId);
    const derivations = this.db.prepare('SELECT * FROM memory_derivations WHERE derived_memory_id=? ORDER BY source_memory_id').all(memoryId);
    if (utterances.length === 0 && claims.length === 0 && derivations.length === 0) return null;
    const personIds = new Set();
    for (const utterance of utterances) {
      if (utterance.speaker_person_id) personIds.add(utterance.speaker_person_id);
      if (utterance.listener_person_id) personIds.add(utterance.listener_person_id);
    }
    for (const claim of claims) for (const role of roleMap.get(claim.id) ?? []) if (role.personId) personIds.add(role.personId);
    const persons = {};
    for (const personId of personIds) {
      const person = this.personRow(personId);
      if (!person) continue;
      const primary = this.personNameRows(person.id).find((name) => name.isPrimary) ?? this.personNameRows(person.id)[0] ?? null;
      persons[personId] = { id: person.id, kind: person.kind, displayName: primary?.name ?? null };
    }
    return {
      persons,
      utterances: utterances.map((row) => ({
        id: row.id, sourceId: row.source_id ?? null, speakerPersonId: row.speaker_person_id ?? null,
        listenerPersonId: row.listener_person_id ?? null, occurredAt: row.occurred_at ?? null,
        capturedAt: row.captured_at ?? null, scene: row.scene ?? null, sessionId: row.session_id ?? null,
        originModule: row.origin_module ?? null, originRef: row.origin_ref ?? null,
        quotePolicy: row.quote_policy, rawQuoteSha256: row.raw_quote_sha256 ?? null, status: row.status,
      })),
      claims: claims.map((row) => ({
        id: row.id, utteranceId: row.utterance_id ?? null, parentClaimId: row.parent_claim_id ?? null,
        layer: row.layer, predicate: row.predicate, objectText: row.object_text,
        reported: row.reported === 1, occurredAt: row.occurred_at ?? null, certainty: row.certainty,
        status: row.status, roles: roleMap.get(row.id) ?? [],
      })),
      derivations: derivations.map((row) => ({
        sourceMemoryId: row.source_memory_id, sourceVersionNo: row.source_version_no,
        sourceRevisionToken: row.source_revision_token ?? null, relation: row.relation,
      })),
    };
  }

  composeStructuredView({ scopeId, memoryId, structured, derivations = [] } = {}) {
    const spec = structured ?? { utterances: [], claims: [] };
    const personIds = new Set();
    for (const utterance of spec.utterances ?? []) {
      if (utterance.speakerPersonId) personIds.add(utterance.speakerPersonId);
      if (utterance.listenerPersonId) personIds.add(utterance.listenerPersonId);
    }
    for (const claim of spec.claims ?? []) for (const role of claim.roles ?? []) if (role.personId) personIds.add(role.personId);
    const persons = {};
    for (const personId of personIds) {
      const person = this.personRow(personId);
      if (!person || person.workspace_id !== scopeId) continue;
      persons[personId] = this.personView(personId, scopeId);
    }
    const utterances = (spec.utterances ?? []).map((utterance) => {
      let source = null;
      if (utterance.sourceId) source = this.sourceRow(utterance.sourceId);
      const sourceAvailable = Boolean(source && source.scope_id === scopeId && !source.revoked_at && !source.purged_at);
      const quoteAvailable = utterance.quotePolicy === 'stored' && sourceAvailable && typeof source?.content === 'string' && source.content.length > 0;
      let quoteUnavailableReason = null;
      if (!quoteAvailable) {
        if (utterance.quotePolicy !== 'stored') quoteUnavailableReason = 'reference-only';
        else if (!source) quoteUnavailableReason = 'source-missing';
        else if (source.revoked_at) quoteUnavailableReason = 'source-revoked';
        else if (source.purged_at) quoteUnavailableReason = 'source-purged';
        else quoteUnavailableReason = 'quote-not-stored';
      }
      return {
        id: utterance.id, sourceId: utterance.sourceId ?? null, memoryId,
        speakerPersonId: utterance.speakerPersonId ?? null, listenerPersonId: utterance.listenerPersonId ?? null,
        occurredAt: utterance.occurredAt ?? null, capturedAt: utterance.capturedAt ?? null,
        scene: utterance.scene ?? null, sessionId: utterance.sessionId ?? null,
        originModule: utterance.originModule ?? null, originRef: utterance.originRef ?? null,
        quotePolicy: utterance.quotePolicy, rawQuoteSha256: utterance.rawQuoteSha256 ?? null, status: utterance.status ?? 'active',
        quoteAvailable, rawQuote: quoteAvailable ? source.content : null, quoteUnavailableReason,
        sourceRef: source?.source_ref ?? null, sourceModule: source?.source_module ?? null,
      };
    });
    const claims = (spec.claims ?? []).map((claim) => ({
      id: claim.id, memoryId, utteranceId: claim.utteranceId ?? null, parentClaimId: claim.parentClaimId ?? null,
      layer: claim.layer, predicate: claim.predicate ?? null, objectText: claim.objectText ?? null,
      reported: claim.reported === true, occurredAt: claim.occurredAt ?? null, certainty: claim.certainty,
      status: claim.status ?? 'active',
      roles: (claim.roles ?? []).map((role) => ({
        role: role.role, personId: role.personId ?? null, surfaceText: role.surfaceText ?? null,
        resolution: role.resolution, certainty: role.certainty, ordinal: role.ordinal,
        person: role.personId && persons[role.personId] ? { id: role.personId, displayName: persons[role.personId].displayName, kind: persons[role.personId].kind } : null,
      })),
    }));
    let partial = false;
    let roleCount = 0;
    for (const claim of claims) {
      for (const role of claim.roles) {
        roleCount += 1;
        if (role.resolution === 'resolved') {
          if (!role.personId || !persons[role.personId] || !persons[role.personId].displayName) partial = true;
        } else if (role.resolution === 'group') {
          if (!role.surfaceText && !(role.personId && persons[role.personId]?.displayName)) partial = true;
        } else partial = true;
      }
    }
    for (const utterance of utterances) {
      if (!utterance.speakerPersonId || !persons[utterance.speakerPersonId]?.displayName) partial = true;
      if (!utterance.listenerPersonId || !persons[utterance.listenerPersonId]?.displayName) partial = true;
    }
    const legacy = claims.length === 0 && utterances.length === 0;
    const identityStatus = legacy ? 'unresolved'
      : (partial ? 'partial' : (roleCount === 0 && utterances.length > 0 ? 'partial' : (roleCount === 0 ? 'unresolved' : 'resolved')));
    return {
      memoryId, scopeId, legacy, identityStatus, persons, utterances, claims,
      derivations: derivations.map((row) => ({
        sourceMemoryId: row.source_memory_id ?? row.sourceMemoryId,
        sourceVersionNo: row.source_version_no ?? row.sourceVersionNo,
        sourceRevisionToken: row.source_revision_token ?? row.sourceRevisionToken ?? null,
        relation: row.relation,
      })),
    };
  }

  getStructured(memoryId) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return null;
    const { utterances, claims, roleMap } = this.structuredRows(memoryId);
    const spec = {
      utterances: utterances.map((row) => ({
        id: row.id, sourceId: row.source_id ?? null, speakerPersonId: row.speaker_person_id ?? null,
        listenerPersonId: row.listener_person_id ?? null, occurredAt: row.occurred_at ?? null,
        capturedAt: row.captured_at ?? null, scene: row.scene ?? null, sessionId: row.session_id ?? null,
        originModule: row.origin_module ?? null, originRef: row.origin_ref ?? null,
        quotePolicy: row.quote_policy, rawQuoteSha256: row.raw_quote_sha256 ?? null, status: row.status,
      })),
      claims: claims.map((row) => ({
        id: row.id, utteranceId: row.utterance_id ?? null, parentClaimId: row.parent_claim_id ?? null,
        layer: row.layer, predicate: row.predicate, objectText: row.object_text,
        reported: row.reported === 1, occurredAt: row.occurred_at ?? null, certainty: row.certainty,
        status: row.status, roles: roleMap.get(row.id) ?? [],
      })),
    };
    const derivations = this.db.prepare('SELECT * FROM memory_derivations WHERE derived_memory_id=?').all(memoryId);
    return this.composeStructuredView({ scopeId: memory.scope_id, memoryId, structured: spec, derivations });
  }

  structuredViewForSpec({ scopeId, memoryId, structured }) {
    if (!structured) return null;
    const derivations = memoryId
      ? this.db.prepare('SELECT * FROM memory_derivations WHERE derived_memory_id=?').all(memoryId) : [];
    return this.composeStructuredView({ scopeId, memoryId, structured, derivations });
  }

  memoryRevisionToken(memoryId) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return null;
    const versionRow = this.db.prepare('SELECT COALESCE(MAX(version_no),0) AS n FROM memory_versions WHERE memory_id=?').get(memoryId);
    const personIds = new Set();
    const { utterances, claims, roleMap } = this.structuredRows(memoryId);
    for (const utterance of utterances) {
      if (utterance.speaker_person_id) personIds.add(utterance.speaker_person_id);
      if (utterance.listener_person_id) personIds.add(utterance.listener_person_id);
    }
    for (const claim of claims) for (const role of roleMap.get(claim.id) ?? []) if (role.personId) personIds.add(role.personId);
    const identities = [...personIds].sort().map((personId) => {
      const person = this.personRow(personId);
      const view = person ? this.personView(personId, memory.scope_id) : null;
      return { personId, updatedAt: person?.updated_at ?? null, displayName: view?.displayName ?? null };
    });
    const contentHash = sha256(memory.content ?? '');
    const identityRevision = sha256(JSON.stringify(identities));
    const audience = safeJson(memory.audience, []);
    const evidenceState = this.sourceLinkIds(memoryId).map((sourceId) => {
      const source = this.sourceRow(sourceId);
      return { sourceId, available: Boolean(source && !source.revoked_at && !source.purged_at) };
    });
    const evidenceRevision = sha256(JSON.stringify(evidenceState));
    const payload = { memoryId, versionNo: versionRow?.n ?? 0, status: memory.status, contentHash, identityRevision,
      audience, evidenceRevision };
    return { ...payload, token: sha256(JSON.stringify(payload)), updatedAt: memory.updated_at };
  }

  setDerivation({ derivedMemoryId, sourceMemoryId, sourceVersionNo, sourceRevisionToken = null, relation = 'summarizes' } = {}) {
    const derived = this.memoryRow(derivedMemoryId);
    const source = this.memoryRow(sourceMemoryId);
    if (!derived || !source || derived.scope_id !== source.scope_id) return { ok: false, code: 'invalid-derivation' };
    if (derivedMemoryId === sourceMemoryId) return { ok: false, code: 'self-derivation' };
    if (!Number.isInteger(sourceVersionNo) || sourceVersionNo < 1) return { ok: false, code: 'invalid-derivation-version' };
    const at = this.nowIso();
    this.tx(() => {
      const token = sourceRevisionToken ?? this.memoryRevisionToken(sourceMemoryId)?.token ?? null;
      this.db.prepare(`INSERT INTO memory_derivations(derived_memory_id,source_memory_id,source_version_no,source_revision_token,relation,created_at)
        VALUES (?,?,?,?,?,?) ON CONFLICT(derived_memory_id,source_memory_id,relation) DO UPDATE SET
        source_version_no=excluded.source_version_no, source_revision_token=excluded.source_revision_token`)
        .run(derivedMemoryId, sourceMemoryId, sourceVersionNo, token, relation, at);
      this.audit({ actor: derived.scope_id, action: 'memory.derivation-set', objectId: derivedMemoryId,
        scopeId: derived.scope_id, after: { sourceMemoryId, sourceVersionNo, relation } });
    });
    return { ok: true, derivedMemoryId, sourceMemoryId, sourceVersionNo, relation };
  }

  listDerivations(memoryId) {
    return this.db.prepare('SELECT * FROM memory_derivations WHERE derived_memory_id=? ORDER BY source_memory_id, relation').all(memoryId)
      .map((row) => ({ derivedMemoryId: row.derived_memory_id, sourceMemoryId: row.source_memory_id,
        sourceVersionNo: row.source_version_no, sourceRevisionToken: row.source_revision_token ?? null,
        relation: row.relation, createdAt: row.created_at }));
  }

  derivedStatus(memoryId) {
    const rows = this.listDerivations(memoryId);
    if (rows.length === 0) return { isDerived: false, stale: false, reasons: [], sources: [] };
    const derivedMemory = this.memoryRow(memoryId);
    const derivedAudience = safeJson(derivedMemory?.audience, []);
    const ownership = (id) => {
      try { return this.db.prepare('SELECT workspace_id,owner_id FROM h419_memory_ownership WHERE memory_id=?').get(id) ?? null; }
      catch { return null; }
    };
    const derivedOwnership = ownership(memoryId);
    const reasons = [];
    const sources = [];
    for (const row of rows) {
      const source = this.memoryRow(row.sourceMemoryId);
      if (!source) {
        sources.push({ memoryId: row.sourceMemoryId, recordedVersionNo: row.sourceVersionNo, currentVersionNo: null, status: null, missing: true });
        reasons.push(`source-missing:${row.sourceMemoryId}`);
        continue;
      }
      const currentVersionNo = this.db.prepare('SELECT COALESCE(MAX(version_no),0) AS n FROM memory_versions WHERE memory_id=?').get(row.sourceMemoryId)?.n ?? 0;
      const currentToken = this.memoryRevisionToken(row.sourceMemoryId)?.token ?? null;
      sources.push({ memoryId: row.sourceMemoryId, recordedVersionNo: row.sourceVersionNo,
        recordedRevisionToken: row.sourceRevisionToken ?? null, currentRevisionToken: currentToken,
        currentVersionNo, status: source.status, missing: false });
      if (source.status !== 'active') reasons.push(`source-not-active:${row.sourceMemoryId}`);
      if (currentVersionNo !== row.sourceVersionNo) reasons.push(`source-version-changed:${row.sourceMemoryId}`);
      if (row.sourceRevisionToken && currentToken && row.sourceRevisionToken !== currentToken) {
        reasons.push(`source-revision-changed:${row.sourceMemoryId}`);
      }
      const evidenceIds = this.sourceLinkIds(source.id);
      if (evidenceIds.length === 0) reasons.push(`source-evidence-missing:${row.sourceMemoryId}`);
      else if (!evidenceIds.some((sourceId) => {
        const evidence = this.sourceRow(sourceId);
        return Boolean(evidence && !evidence.revoked_at && !evidence.purged_at);
      })) reasons.push(`source-evidence-unavailable:${row.sourceMemoryId}`);
      const sourceAudience = safeJson(source.audience, []);
      if (Array.isArray(derivedAudience) && derivedAudience.length > 0
        && !derivedAudience.every((label) => sourceAudience.includes('*') || sourceAudience.includes(label))) {
        reasons.push(`source-audience-narrowed:${row.sourceMemoryId}`);
      }
      if (this.activeMarks(source.id).some((mark) => mark === 'do_not_infer' || mark === 'reference_only')) {
        reasons.push(`source-inference-blocked:${row.sourceMemoryId}`);
      }
      // 4.19: a derived summary is only valid while every source belongs to
      // the same owner as the summary itself. Missing attribution is not
      // treated as "same owner": unknown/mixed ownership fails closed.
      const sourceOwnership = ownership(row.sourceMemoryId);
      if (derivedOwnership || sourceOwnership) {
        if (!derivedOwnership) reasons.push(`derived-ownership-unknown:${memoryId}`);
        else if (!sourceOwnership) reasons.push(`source-ownership-unknown:${row.sourceMemoryId}`);
        else if (sourceOwnership.workspace_id !== derivedOwnership.workspace_id
          || sourceOwnership.owner_id !== derivedOwnership.owner_id) {
          reasons.push(`source-owner-mismatch:${row.sourceMemoryId}`);
        }
      }
    }
    return { isDerived: true, stale: reasons.length > 0, reasons, sources };
  }

  listDerivedMemories(sourceMemoryId) {
    return this.db.prepare('SELECT DISTINCT derived_memory_id FROM memory_derivations WHERE source_memory_id=?').all(sourceMemoryId)
      .map((row) => row.derived_memory_id);
  }

  listMemoriesForPerson(workspaceId, personId) {
    const ids = new Set();
    for (const row of this.db.prepare(`SELECT DISTINCT c.memory_id FROM claim_roles cr JOIN claims c ON c.id=cr.claim_id
      WHERE c.workspace_id=? AND cr.person_id=?`).all(workspaceId, personId)) if (row.memory_id) ids.add(row.memory_id);
    for (const row of this.db.prepare(`SELECT DISTINCT memory_id FROM utterance_events WHERE workspace_id=?
      AND (speaker_person_id=? OR listener_person_id=?)`).all(workspaceId, personId, personId)) if (row.memory_id) ids.add(row.memory_id);
    return [...ids];
  }

  writableStructuredFromView(view) {
    if (!view) return { utterances: [], claims: [] };
    return {
      utterances: (view.utterances ?? []).map((utterance) => ({
        id: utterance.id, sourceId: utterance.sourceId ?? null,
        speakerPersonId: utterance.speakerPersonId ?? null, listenerPersonId: utterance.listenerPersonId ?? null,
        occurredAt: utterance.occurredAt ?? null, capturedAt: utterance.capturedAt ?? null,
        scene: utterance.scene ?? null, sessionId: utterance.sessionId ?? null,
        originModule: utterance.originModule ?? null, originRef: utterance.originRef ?? null,
        quotePolicy: utterance.quotePolicy, rawQuoteSha256: utterance.rawQuoteSha256 ?? null,
      })),
      claims: (view.claims ?? []).map((claim) => ({
        id: claim.id, utteranceId: claim.utteranceId ?? null, parentClaimId: claim.parentClaimId ?? null,
        layer: claim.layer, predicate: claim.predicate ?? null, objectText: claim.objectText ?? null,
        reported: claim.reported === true, occurredAt: claim.occurredAt ?? null, certainty: claim.certainty,
        roles: (claim.roles ?? []).map((role) => ({
          role: role.role, personId: role.personId ?? null, surfaceText: role.surfaceText ?? null,
          resolution: role.resolution, certainty: role.certainty, ordinal: role.ordinal,
        })),
      })),
    };
  }

  appendStructured({ memoryId, actor, scopeId = null, utterance = null, claims = [], reason = 'structure-added' } = {}) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (scopeId !== null && memory.scope_id !== scopeId) return { ok: false, code: 'not-found' };
    if (!this.hasPermission(actor, memory.scope_id, 'write')) return this.deny();
    const current = this.getStructured(memoryId);
    const currentSpec = this.writableStructuredFromView(current);
    const merged = {
      utterances: [...currentSpec.utterances, ...(utterance ? [utterance] : [])],
      claims: [...currentSpec.claims, ...(Array.isArray(claims) ? claims : [])],
    };
    const normalized = this.normalizeStructured({ scopeId: memory.scope_id, memoryId, actor, structured: merged });
    if (!normalized.ok) return normalized;
    const at = this.nowIso();
    const updated = { ...memory, updated_at: at };
    let versionNo = 0;
    this.tx(() => {
      this.insertStructuredTx({ scopeId: memory.scope_id, actor, memoryId, structured: normalized.structured });
      this.db.prepare('UPDATE memories SET updated_at=? WHERE id=?').run(at, memoryId);
      versionNo = this.memoryVersionNext(memoryId);
      const snapshot = { ...updated, structured: this.structuredSnapshot(memoryId) };
      this.db.prepare(`INSERT INTO memory_versions(memory_id,version_no,snapshot_json,reason,actor,created_at,confirmation_id)
        VALUES (?,?,?,?,?,?,?)`).run(memoryId, versionNo, JSON.stringify(snapshot), reason, actor, at, null);
      this.audit({ actor, action: 'memory.structure-updated', objectId: memoryId, scopeId: memory.scope_id, reason,
        after: { versionNo } });
      this.queueIndexTx(memoryId, 'upsert', 'structure-updated');
    });
    const index = this.flushIndexJobs();
    return {
      ok: true, memoryId, versionNo, revisionToken: this.memoryRevisionToken(memoryId),
      indexCleanup: index.ok ? 'complete' : 'pending',
    };
  }

  recordUtterance({ scopeId, actor, memoryId, sourceId = null, speakerPersonId = null, listenerPersonId = null,
    occurredAt = null, capturedAt = null, scene = null, sessionId = null, originModule = null, originRef = null,
    quotePolicy = 'reference-only', rawQuoteSha256 = null } = {}) {
    if (!this.hasPermission(actor, scopeId, 'write')) return this.deny();
    const memory = this.memoryRow(memoryId);
    if (!memory || memory.scope_id !== scopeId) return { ok: false, code: 'not-found' };
    const utterance = this.newId('utt');
    const result = this.appendStructured({
      memoryId, actor, scopeId, reason: 'utterance-added',
      utterance: { id: utterance, sourceId, speakerPersonId, listenerPersonId, occurredAt, capturedAt, scene,
        sessionId, originModule, originRef, quotePolicy, rawQuoteSha256 },
      claims: [],
    });
    if (!result.ok) return result;
    return { ...result, utteranceId: utterance };
  }

  addClaim({ scopeId, actor, memoryId, utteranceId = null, parentClaimId = null, layer = null, predicate = null,
    objectText = null, occurredAt = null, certainty = 'medium', reported = false, roles = [], id = null } = {}) {
    if (!this.hasPermission(actor, scopeId, 'write')) return this.deny();
    const memory = this.memoryRow(memoryId);
    if (!memory || memory.scope_id !== scopeId) return { ok: false, code: 'not-found' };
    const claimId = typeof id === 'string' && id ? id : this.newId('clm');
    const result = this.appendStructured({
      memoryId, actor, scopeId, reason: 'claim-added',
      claims: [{ id: claimId, utteranceId, parentClaimId, layer: layer === null ? undefined : layer, predicate,
        objectText, occurredAt, certainty, reported, roles }],
    });
    if (!result.ok) return result;
    return { ...result, claimId };
  }

  identitySearchText(memoryId) {
    const structured = this.getStructured(memoryId);
    if (!structured) return '';
    const parts = [];
    for (const claim of structured.claims) {
      if (claim.predicate) parts.push(claim.predicate);
      if (claim.objectText) parts.push(claim.objectText);
      for (const role of claim.roles) {
        if (role.surfaceText) parts.push(role.surfaceText);
        if (role.personId && structured.persons[role.personId]) {
          for (const name of structured.persons[role.personId].names ?? []) parts.push(name.name);
        }
      }
    }
    for (const utterance of structured.utterances) {
      for (const personId of [utterance.speakerPersonId, utterance.listenerPersonId]) {
        if (personId && structured.persons[personId]) {
          for (const name of structured.persons[personId].names ?? []) parts.push(name.name);
        }
      }
    }
    return parts.join(' ');
  }

  queueIndexTx(targetId, operation, reason) {
    const at = this.nowIso();
    this.db.prepare(`INSERT INTO index_jobs(target_id,operation,reason,status,attempts,created_at,updated_at)
      VALUES (?,?,?,'pending',0,?,?)`).run(targetId, operation, reason, at, at);
  }

  createMemory({ scopeId, actor, kind = 'event', content, subject = null, subjectKind = 'user', originKind = 'live',
    audience = DEFAULT_AUDIENCE, epistemic = 'user_stated', confidence = 'confirmed', importance = 'normal',
    status = 'candidate', sourceIds, idempotencyKey = null, validFrom = null, validTo = null, sensitivity = 'normal',
    extractionActor = null, locked = false, reason = 'created', structured = null, derivations = null,
    purpose = null }) {
    if (!this.hasPermission(actor, scopeId, 'write', purpose)) return this.deny();
    if (!KINDS.includes(kind)) return { ok: false, code: 'invalid-kind' };
    if (!SUBJECT_KINDS.includes(subjectKind)) return { ok: false, code: 'invalid-subject-kind' };
    if (!ORIGIN_KINDS.includes(originKind)) return { ok: false, code: 'invalid-origin-kind' };
    if (!EPISTEMICS.includes(epistemic)) return { ok: false, code: 'invalid-epistemic' };
    if (!CONFIDENCES.includes(confidence)) return { ok: false, code: 'invalid-confidence' };
    if (!IMPORTANCE.includes(importance)) return { ok: false, code: 'invalid-importance' };
    if (!['candidate', 'active'].includes(status)) return { ok: false, code: 'invalid-status' };
    if (typeof content !== 'string' || !content.trim()) return { ok: false, code: 'empty-memory-content' };
    if (!Array.isArray(sourceIds) || sourceIds.length === 0) return { ok: false, code: 'source-required' };
    if (epistemic === 'inferred' && status === 'active') return { ok: false, code: 'inferred-must-be-candidate' };
    if (kind === 'preference' && status === 'active') return { ok: false, code: 'candidate-confirmation-required' };
    const aud = normalizeAudience(audience === undefined ? [...DEFAULT_AUDIENCE] : audience);
    if (!aud.ok) return { ok: false, code: 'invalid-audience' };
    const sources = sourceIds.map((id) => this.sourceRow(id));
    if (sources.some((s) => !s || s.scope_id !== scopeId || s.revoked_at || s.purged_at)) {
      return { ok: false, code: 'invalid-or-revoked-source' };
    }
    if (idempotencyKey) {
      const existing = this.db.prepare('SELECT * FROM memories WHERE scope_id=? AND idempotency_key=?').get(scopeId, idempotencyKey);
      if (existing) return { ok: true, memoryId: existing.id, status: existing.status, deduplicated: true };
      const otherScope = this.db.prepare('SELECT 1 FROM memories WHERE idempotency_key=? AND scope_id<>? LIMIT 1').get(idempotencyKey, scopeId);
      if (otherScope) return { ok: false, code: 'idempotency-key-conflict' };
    }
    if (this.capacity !== null) {
      const existingCount = this.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n;
      if (existingCount >= this.capacity) return { ok: false, code: 'memory-capacity-full', capacity: this.capacity, existing: existingCount };
    }
    const memoryId = this.newId('mem');
    const at = this.nowIso();
    let normalizedStructured = null;
    if (structured !== null && structured !== undefined) {
      const normalized = this.normalizeStructured({ scopeId, memoryId, actor, structured });
      if (!normalized.ok) return normalized;
      normalizedStructured = normalized.structured;
    }
    const normalizedDerivations = [];
    if (derivations !== null && derivations !== undefined) {
      if (!Array.isArray(derivations)) return { ok: false, code: 'invalid-derivations' };
      const seen = new Set();
      for (const raw of derivations) {
        if (!raw || typeof raw !== 'object' || typeof raw.sourceMemoryId !== 'string' || !raw.sourceMemoryId) {
          return { ok: false, code: 'invalid-derivation' };
        }
        if (raw.sourceMemoryId === memoryId || seen.has(raw.sourceMemoryId)) return { ok: false, code: 'invalid-derivation' };
        seen.add(raw.sourceMemoryId);
        const source = this.memoryRow(raw.sourceMemoryId);
        if (!source || source.scope_id !== scopeId) return { ok: false, code: 'invalid-derivation-source' };
        if (source.status !== 'active') return { ok: false, code: 'invalid-derivation-source-status' };
        const currentVersion = this.db.prepare('SELECT COALESCE(MAX(version_no),0) AS n FROM memory_versions WHERE memory_id=?').get(source.id)?.n ?? 0;
        const requestedVersion = raw.sourceVersionNo === undefined ? currentVersion : raw.sourceVersionNo;
        if (!Number.isInteger(requestedVersion) || requestedVersion < 1 || requestedVersion !== currentVersion) {
          return { ok: false, code: 'invalid-derivation-version' };
        }
        normalizedDerivations.push({
          sourceMemoryId: source.id, sourceVersionNo: requestedVersion,
          sourceRevisionToken: this.memoryRevisionToken(source.id)?.token ?? null,
          relation: typeof raw.relation === 'string' && raw.relation ? raw.relation : 'summarizes',
        });
      }
    }
    let confirmationId = null;
    const memory = {
      id: memoryId, kind, content, subject, subject_kind: subjectKind, origin_kind: originKind,
      audience: JSON.stringify(aud.audiences), recall_weight: H_MEMORY_BASE_WEIGHT, locked: locked ? 1 : 0,
      archived_at: null, epistemic, confidence,
      verification: status === 'active' ? 'user_confirmed' : 'unconfirmed', importance, status,
      valid_from: validFrom, valid_to: validTo, scope_id: scopeId, current_source_id: sourceIds[0],
      supersedes_id: null, superseded_by_id: null, created_at: at, updated_at: at, created_by: actor,
      extraction_actor: extractionActor, sensitivity, idempotency_key: idempotencyKey,
    };
    try {
      this.tx(() => {
        const fields = ['id', 'kind', 'content', 'subject', 'subject_kind', 'origin_kind', 'audience', 'recall_weight',
          'locked', 'archived_at', 'epistemic', 'confidence', 'verification', 'importance', 'status', 'valid_from',
          'valid_to', 'scope_id', 'current_source_id', 'supersedes_id', 'superseded_by_id', 'created_at', 'updated_at',
          'created_by', 'extraction_actor', 'sensitivity', 'idempotency_key'];
        this.db.prepare(`INSERT INTO memories(${fields.join(',')}) VALUES (${fields.map(() => '?').join(',')})`).run(
          ...fields.map((field) => memory[field] ?? null));
        for (const sourceId of sourceIds) {
          this.db.prepare('INSERT OR IGNORE INTO memory_sources(memory_id,source_id,evidence_role) VALUES (?,?,?)').run(memoryId, sourceId, 'supports');
        }
        if (normalizedStructured) {
          this.insertStructuredTx({ scopeId, actor, memoryId, structured: normalizedStructured });
        }
        for (const derivation of normalizedDerivations) {
          this.db.prepare(`INSERT INTO memory_derivations(derived_memory_id,source_memory_id,source_version_no,source_revision_token,relation,created_at)
            VALUES (?,?,?,?,?,?)`).run(memoryId, derivation.sourceMemoryId, derivation.sourceVersionNo,
            derivation.sourceRevisionToken, derivation.relation, at);
        }
        const structuredSnapshot = this.structuredSnapshot(memoryId);
        this.db.prepare(`INSERT INTO memory_versions(memory_id,version_no,snapshot_json,reason,actor,created_at,confirmation_id)
          VALUES (?,?,?,?,?,?,?)`).run(memoryId, 1,
          JSON.stringify(structuredSnapshot ? { ...memory, structured: structuredSnapshot } : memory),
          reason, actor, at, confirmationId);
        this.audit({ actor, action: status === 'active' ? 'memory.created-active' : 'memory.created-candidate',
          objectId: memoryId, scopeId, reason, after: { contentHash: sha256(content), status, epistemic, confidence } });
        this.queueIndexTx(memoryId, 'upsert', 'created');
      });
    } catch (error) {
      if (String(error?.message || '').includes('UNIQUE')) return { ok: false, code: 'duplicate-idempotency-key' };
      throw error;
    }
    const index = this.flushIndexJobs();
    return { ok: true, memoryId, status: memory.status, epistemic, confidence,
      revisionToken: this.memoryRevisionToken(memoryId), indexCleanup: index.ok ? 'complete' : 'pending' };
  }

  confirmMemory({ memoryId, actor, reason = 'user-confirmed' }) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (!this.hasPermission(actor, memory.scope_id, 'confirm')) return this.deny();
    if (memory.status !== 'candidate') return { ok: false, code: 'candidate-required', status: memory.status };
    const linkedSourceIds = this.sourceLinkIds(memoryId);
    if (!linkedSourceIds.length) return { ok: false, code: 'source-required' };
    const availableEvidence = linkedSourceIds.some((sourceId) => {
      const source = this.sourceRow(sourceId);
      return Boolean(source && source.scope_id === memory.scope_id && !source.revoked_at && !source.purged_at);
    });
    if (!availableEvidence) return { ok: false, code: 'source-unavailable' };
    const derived = this.derivedStatus(memoryId);
    if (derived.isDerived && derived.stale) return { ok: false, code: 'derivation-stale', derivedStatus: derived };
    const at = this.nowIso();
    const confirmationId = this.newId('conf');
    const updated = { ...memory, status: 'active', verification: 'user_confirmed', updated_at: at };
    this.tx(() => {
      this.db.prepare("UPDATE memories SET status='active', verification='user_confirmed', updated_at=? WHERE id=?").run(at, memoryId);
      this.db.prepare('INSERT INTO confirmations(id,proposal_id,decision,decided_by,scope_id,reason,decided_at) VALUES (?,?,?,?,?,?,?)')
        .run(confirmationId, memoryId, 'approved', actor, memory.scope_id, reason, at);
      const version = this.memoryVersionNext(memoryId);
      const structuredSnapshot = this.structuredSnapshot(memoryId);
      this.db.prepare('INSERT INTO memory_versions(memory_id,version_no,snapshot_json,reason,actor,created_at,confirmation_id) VALUES (?,?,?,?,?,?,?)')
        .run(memoryId, version, JSON.stringify(structuredSnapshot ? { ...updated, structured: structuredSnapshot } : updated),
          'confirmed', actor, at, confirmationId);
      this.audit({ actor, action: 'memory.confirmed', objectId: memoryId, scopeId: memory.scope_id,
        before: { status: memory.status }, after: { status: 'active', confirmationId } });
      this.queueIndexTx(memoryId, 'upsert', 'confirmed');
    });
    const index = this.flushIndexJobs();
    return { ok: true, memoryId, status: 'active', confirmationId,
      revisionToken: this.memoryRevisionToken(memoryId), indexCleanup: index.ok ? 'complete' : 'pending' };
  }

  sourceLinkIds(memoryId) {
    return this.db.prepare('SELECT source_id FROM memory_sources WHERE memory_id=? ORDER BY source_id').all(memoryId).map((r) => r.source_id);
  }

  correctMemory({ memoryId, actor, content, reason = 'user-corrected', epistemic, confidence, importance,
    subject, subjectKind, kind, audience, validFrom, validTo, structured = undefined }) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (!this.hasPermission(actor, memory.scope_id, 'write')) return this.deny();
    if (memory.status !== 'active') return { ok: false, code: 'active-required', status: memory.status };
    if (typeof content !== 'string' || !content.trim()) return { ok: false, code: 'empty-memory-content' };
    if (subjectKind !== undefined && !SUBJECT_KINDS.includes(subjectKind)) return { ok: false, code: 'invalid-subject-kind' };
    if (kind !== undefined && !KINDS.includes(kind)) return { ok: false, code: 'invalid-kind' };
    if (epistemic !== undefined && !EPISTEMICS.includes(epistemic)) return { ok: false, code: 'invalid-epistemic' };
    if (confidence !== undefined && !CONFIDENCES.includes(confidence)) return { ok: false, code: 'invalid-confidence' };
    if (importance !== undefined && !IMPORTANCE.includes(importance)) return { ok: false, code: 'invalid-importance' };
    let aud = null;
    if (audience !== undefined) {
      aud = normalizeAudience(audience);
      if (!aud.ok) return { ok: false, code: 'invalid-audience' };
    }
    let normalizedStructured = null;
    if (structured !== undefined && structured !== null) {
      const normalized = this.normalizeStructured({ scopeId: memory.scope_id, memoryId, actor, structured });
      if (!normalized.ok) return normalized;
      normalizedStructured = normalized.structured;
    }
    const at = this.nowIso();
    const confirmationId = this.newId('conf');
    const updated = {
      ...memory, content, updated_at: at, verification: 'user_confirmed',
      ...(epistemic ? { epistemic } : {}), ...(confidence ? { confidence } : {}), ...(importance ? { importance } : {}),
      ...(subject !== undefined ? { subject: subject === null ? null : String(subject) } : {}),
      ...(subjectKind !== undefined ? { subject_kind: subjectKind } : {}),
      ...(kind !== undefined ? { kind } : {}),
      ...(aud ? { audience: JSON.stringify(aud.audiences) } : {}),
      ...(validFrom !== undefined ? { valid_from: validFrom } : {}),
      ...(validTo !== undefined ? { valid_to: validTo } : {}),
    };
    this.tx(() => {
      if (normalizedStructured) {
        this.insertStructuredTx({ scopeId: memory.scope_id, actor, memoryId, structured: normalizedStructured });
      }
      this.db.prepare(`UPDATE memories SET content=?, subject=?, subject_kind=?, kind=?, audience=?, epistemic=?, confidence=?,
        importance=?, valid_from=?, valid_to=?, verification=?, updated_at=? WHERE id=?`)
        .run(updated.content, updated.subject ?? null, updated.subject_kind, updated.kind, updated.audience,
          updated.epistemic, updated.confidence, updated.importance, updated.valid_from ?? null, updated.valid_to ?? null,
          updated.verification, at, memoryId);
      this.db.prepare('INSERT INTO confirmations(id,proposal_id,decision,decided_by,scope_id,reason,decided_at) VALUES (?,?,?,?,?,?,?)')
        .run(confirmationId, memoryId, 'approved', actor, memory.scope_id, reason, at);
      const version = this.memoryVersionNext(memoryId);
      const structuredSnapshot = this.structuredSnapshot(memoryId);
      this.db.prepare('INSERT INTO memory_versions(memory_id,version_no,snapshot_json,reason,actor,created_at,confirmation_id) VALUES (?,?,?,?,?,?,?)')
        .run(memoryId, version, JSON.stringify(structuredSnapshot ? { ...updated, structured: structuredSnapshot } : updated),
          'corrected', actor, at, confirmationId);
      this.audit({ actor, action: 'memory.corrected', objectId: memoryId, scopeId: memory.scope_id, reason,
        before: { contentHash: sha256(memory.content) }, after: { contentHash: sha256(content), confirmationId } });
      this.queueIndexTx(memoryId, 'upsert', 'corrected');
    });
    const index = this.flushIndexJobs();
    return { ok: true, memoryId, confirmationId, versionNo: this.memoryVersionNext(memoryId) - 1,
      revisionToken: this.memoryRevisionToken(memoryId), indexCleanup: index.ok ? 'complete' : 'pending' };
  }

  getHistory({ memoryId, actor, purpose = null, contextAudience = null }) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (!this.canAccessMemory(actor, memory, { purpose, contextAudience })) return { ok: false, code: 'not-found' };
    const versions = this.db.prepare('SELECT * FROM memory_versions WHERE memory_id=? ORDER BY version_no').all(memoryId)
      .map((v) => ({ versionId: v.version_id, versionNo: v.version_no, reason: v.reason, actor: v.actor,
        createdAt: v.created_at, confirmationId: v.confirmation_id, snapshot: safeJson(v.snapshot_json, null) }))
      // Historical versions belong to the same audience boundary as today's
      // record: the current row and the snapshot must both be readable. A
      // later narrowing withdraws old versions; a later widening never exposes
      // an older, narrower entry.
      .filter((v) => this.historyVersionAllows(actor, memory,
        { ...(v.snapshot ?? {}), audience: v.snapshot?.audience ?? memory.audience }, { purpose, contextAudience }));
    return { ok: true, memoryId, versions };
  }

  evidenceFor(memoryId) {
    const rows = this.db.prepare(`SELECT ms.evidence_role, s.* FROM memory_sources ms
      JOIN sources s ON s.id=ms.source_id WHERE ms.memory_id=? ORDER BY s.created_at, s.id`).all(memoryId);
    return rows.map((r) => ({
      sourceId: r.id, role: r.evidence_role, sourceKind: r.source_kind, sourceModule: r.source_module,
      sourceRef: r.source_ref, capturedAt: r.captured_at, occurredAt: r.occurred_at,
      available: !r.revoked_at && !r.purged_at, revokedAt: r.revoked_at, purgedAt: r.purged_at,
      content: (!r.revoked_at && !r.purged_at) ? r.content : null,
    }));
  }

  getMemory({ memoryId, actor, purpose = null, contextAudience = null, action = 'read' }) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (!this.canAccessMemory(actor, memory, { action, purpose, contextAudience })) return { ok: false, code: 'not-found' };
    const structured = this.getStructured(memoryId);
    const derivedStatus = this.derivedStatus(memoryId);
    return {
      ok: true, memory: clone(memory), evidence: this.evidenceFor(memoryId),
      structured, derivedStatus, stale: derivedStatus.isDerived && derivedStatus.stale,
      revisionToken: this.memoryRevisionToken(memoryId),
    };
  }

  searchMemory({ actor, query, scopeId = null, purpose = null, contextAudience = null, includeHistory = false, includeReferences = false, limit = 20, action = 'read' }) {
    if (typeof query !== 'string' || !query.trim()) return { ok: true, items: [], total: 0 };
    if (scopeId && !this.hasPermission(actor, scopeId, action, purpose)) return { ok: true, items: [], total: 0 };
    const parsed = queryTerms(query);
    if (parsed.terms.length === 0) return { ok: true, items: [] };
    const limitN = Math.max(1, Math.min(100, Number(limit) || 20));

    if (includeHistory) {
      const rows = this.db.prepare(`SELECT v.*, m.scope_id AS memory_scope FROM memory_versions v
        JOIN memories m ON m.id=v.memory_id ORDER BY v.memory_id, v.version_no`).all();
      const items = [];
      for (const row of rows) {
        if (scopeId && row.memory_scope !== scopeId) continue;
        const current = this.memoryRow(row.memory_id);
        if (!current) continue;
        const snapshot = safeJson(row.snapshot_json, {});
        if (!this.historyVersionAllows(actor, current, snapshot, { action, purpose, contextAudience })) continue;
        const score = scoreText(query, parsed.terms, snapshot.content, snapshot.subject);
        if (score > 0) items.push({ memoryId: row.memory_id, versionNo: row.version_no, versionId: row.version_id,
          content: snapshot.content, kind: snapshot.kind, epistemic: snapshot.epistemic, status: snapshot.status,
          reason: row.reason, createdAt: row.created_at, score });
      }
      items.sort((a, b) => b.score - a.score);
      return { ok: true, items: items.slice(0, limitN), total: items.length, history: true };
    }

    let rows = this.db.prepare("SELECT * FROM memories WHERE status='active'" + (scopeId ? ' AND scope_id=?' : '')).all(...(scopeId ? [scopeId] : []));
    rows = rows.filter((row) => this.canAccessMemory(actor, row, { action, purpose, contextAudience }));
    if (includeReferences !== true) rows = rows.filter((row) => !this.activeMarks(row.id).includes('reference_only'));
    rows = rows.filter((row) => !this.derivedStatus(row.id).stale);
    const identityTexts = new Map();
    const identityMatches = new Set();
    for (const row of rows) {
      const identityText = this.identitySearchText(row.id);
      identityTexts.set(row.id, identityText);
      if (identityText && scoreText(query, parsed.terms, identityText) > 0) identityMatches.add(row.id);
    }
    let usedFts = false;
    let ftsNote = null;
    const indexState = this.indexStats();
    const indexDirty = indexState.pending > 0 || indexState.failed > 0;
    if (!parsed.hasCjk && !indexDirty) {
      try {
        const ftsQuery = parsed.terms.map((t) => `"${t.replace(/"/g, '""')}"`).join(' OR ');
        const ftsRows = this.db.prepare(`SELECT memory_fts.memory_id AS id FROM memory_fts
          JOIN memories m ON m.id=memory_fts.memory_id WHERE memory_fts MATCH ? AND m.status='active'`).all(ftsQuery);
        if (ftsRows.length > 0) {
          const ids = new Set(ftsRows.map((r) => r.id));
          rows = rows.filter((row) => ids.has(row.id) || identityMatches.has(row.id));
          usedFts = true;
        } else ftsNote = 'fts-zero-fallback';
      } catch (error) { ftsNote = `fts-error-fallback: ${error?.message || 'unknown'}`; }
    } else if (parsed.hasCjk) {
      ftsNote = 'cjk-bigram-fallback (SQLite unicode61 does not match short CJK terms)';
    } else {
      ftsNote = 'index-pending-fallback';
    }
    const items = [];
    for (const row of rows) {
      const baseScore = scoreText(query, parsed.terms, `${row.content ?? ''} ${identityTexts.get(row.id) ?? ''}`, row.subject);
      if (baseScore <= 0) continue;
      const weight = Number.isFinite(row.recall_weight) ? row.recall_weight : H_MEMORY_BASE_WEIGHT;
      const ageDays = Math.max(0, (this.now() - Date.parse(row.created_at)) / 86400000);
      const decay = row.locked ? 1 : Math.max(0.5, 1 / (1 + ageDays / 365));
      const score = baseScore * (0.75 + weight * 0.5) * decay;
      items.push({ memory: { ...clone(row), marks: this.activeMarks(row.id) }, score, evidence: this.evidenceFor(row.id) });
    }
    items.sort((a, b) => b.score - a.score || String(b.memory.updated_at).localeCompare(String(a.memory.updated_at)));
    return { ok: true, items: items.slice(0, limitN), total: items.length, usedFts, fallback: ftsNote };
  }

  setMemoryMark({ memoryId, actor, mark }) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (actor !== memory.scope_id) return this.deny();
    if (!MARKS.includes(mark)) return { ok: false, code: 'invalid-mark' };
    const at = this.nowIso();
    this.tx(() => {
      this.db.prepare(`INSERT INTO memory_marks(memory_id,mark,set_by,set_at,revoked_at) VALUES (?,?,?,?,NULL)
        ON CONFLICT(memory_id,mark) DO UPDATE SET set_by=excluded.set_by, set_at=excluded.set_at, revoked_at=NULL`)
        .run(memoryId, mark, actor, at);
      this.audit({ actor, action: 'memory.marked', objectId: memoryId, scopeId: memory.scope_id, after: { mark } });
    });
    return { ok: true, memoryId, mark };
  }

  clearMemoryMark({ memoryId, actor, mark }) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (actor !== memory.scope_id) return this.deny();
    const at = this.nowIso();
    this.tx(() => {
      this.db.prepare('UPDATE memory_marks SET revoked_at=? WHERE memory_id=? AND mark=? AND revoked_at IS NULL').run(at, memoryId, mark);
      this.audit({ actor, action: 'memory.mark-cleared', objectId: memoryId, scopeId: memory.scope_id, before: { mark } });
    });
    return { ok: true, memoryId, mark };
  }

  activeMarks(memoryId) {
    return this.db.prepare('SELECT mark FROM memory_marks WHERE memory_id=? AND revoked_at IS NULL').all(memoryId).map((r) => r.mark);
  }

  canInfer(memoryId) { return !this.activeMarks(memoryId).some((mark) => mark === 'do_not_infer' || mark === 'reference_only'); }

  policy() { return { ...this.reinforcementPolicy, capacity: this.capacity }; }

  hasCapacity() {
    if (this.capacity === null) return true;
    return this.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n < this.capacity;
  }

  summarizeScope({ actor, scopeId, purpose = null, contextAudience = null }) {
    if (!this.hasPermission(actor, scopeId, 'read', purpose)) return this.deny();
    const rows = this.db.prepare('SELECT * FROM memories WHERE scope_id=?').all(scopeId)
      .filter((row) => this.canAccessMemory(actor, row, { purpose, contextAudience }));
    const count = (status) => rows.filter((row) => row.status === status).length;
    const latest = rows.reduce((max, row) => (!max || String(row.updated_at) > max ? row.updated_at : max), null);
    const staleDerived = rows.filter((row) => row.status === 'active' && this.derivedStatus(row.id).stale).length;
    return { ok: true, scopeId, counts: { all: rows.length, active: count('active'), candidate: count('candidate'), archived: count('archived'), locked: rows.filter((row) => row.locked === 1).length, staleDerived }, lastChangedAt: latest, index: this.indexStats() };
  }

  listForScope({ actor, scopeId, purpose = null, contextAudience = null, includeArchived = false }) {
    if (!this.hasPermission(actor, scopeId, 'read', purpose)) return this.deny();
    const rows = this.db.prepare('SELECT * FROM memories WHERE scope_id=? ORDER BY updated_at DESC, id DESC').all(scopeId)
      .filter((row) => this.canAccessMemory(actor, row, { purpose, contextAudience }) && (includeArchived || row.status !== 'archived'));
    return {
      ok: true,
      items: rows.map((row) => {
        const derivedStatus = this.derivedStatus(row.id);
        return { id: row.id, kind: row.kind, status: row.status, epistemic: row.epistemic,
          confidence: row.confidence, importance: row.importance, subject: row.subject, subjectKind: row.subject_kind,
          originKind: row.origin_kind, locked: row.locked === 1, recallWeight: row.recall_weight,
          updatedAt: row.updated_at, createdAt: row.created_at, archivedAt: row.archived_at,
          derived: derivedStatus.isDerived, stale: derivedStatus.isDerived && derivedStatus.stale,
          usableAsCurrent: !(derivedStatus.isDerived && derivedStatus.stale) };
      }),
      total: rows.length,
    };
  }

  setMemoryLocked({ memoryId, actor, locked, reason = 'user-lock' }) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (!this.hasPermission(actor, memory.scope_id, 'mark')) return this.deny();
    const at = this.nowIso();
    const value = locked ? 1 : 0;
    this.tx(() => {
      this.db.prepare('UPDATE memories SET locked=?, updated_at=? WHERE id=?').run(value, at, memoryId);
      this.audit({ actor, action: value ? 'memory.locked' : 'memory.unlocked', objectId: memoryId, scopeId: memory.scope_id, reason });
    });
    return { ok: true, memoryId, locked: Boolean(value) };
  }

  archiveMemory({ memoryId, actor, reason = 'user-archive', archive = true }) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (!this.hasPermission(actor, memory.scope_id, 'archive')) return this.deny();
    if (archive && memory.status !== 'active') return { ok: false, code: 'active-required', status: memory.status };
    if (!archive && memory.status !== 'archived') return { ok: false, code: 'archived-required', status: memory.status };
    const at = this.nowIso();
    const updated = { ...memory, status: archive ? 'archived' : 'active', archived_at: archive ? at : null, updated_at: at };
    this.tx(() => {
      this.db.prepare('UPDATE memories SET status=?, archived_at=?, updated_at=? WHERE id=?').run(updated.status, updated.archived_at, at, memoryId);
      const version = this.memoryVersionNext(memoryId);
      const structuredSnapshot = this.structuredSnapshot(memoryId);
      this.db.prepare('INSERT INTO memory_versions(memory_id,version_no,snapshot_json,reason,actor,created_at,confirmation_id) VALUES (?,?,?,?,?,?,?)')
        .run(memoryId, version, JSON.stringify(structuredSnapshot ? { ...updated, structured: structuredSnapshot } : updated),
          archive ? 'archived' : 'unarchived', actor, at, null);
      this.audit({ actor, action: archive ? 'memory.archived' : 'memory.unarchived', objectId: memoryId, scopeId: memory.scope_id, reason,
        before: { status: memory.status }, after: { status: updated.status } });
      this.queueIndexTx(memoryId, archive ? 'delete' : 'upsert', archive ? 'archived' : 'unarchived');
    });
    const index = this.flushIndexJobs();
    return { ok: true, memoryId, status: updated.status, archivedAt: updated.archived_at, indexCleanup: index.ok ? 'complete' : 'pending' };
  }

  reinforceMemory({ memoryId, actor, evidenceEventId, source = 'user-explicit', kind = 'explicit', reason = 'user-request', confirm = false, purpose = null }) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (!this.hasPermission(actor, memory.scope_id, 'reinforce', purpose)) return this.deny();
    if (!this.reinforcementPolicy.enabled) return { ok: false, code: 'reinforcement-disabled' };
    if (confirm !== true) return { ok: false, code: 'confirmation-required' };
    if (typeof evidenceEventId !== 'string' || !evidenceEventId.trim()) return { ok: false, code: 'evidence-event-required' };
    if (!['explicit', 'evidence'].includes(kind)) return { ok: false, code: 'invalid-reinforcement-kind' };
    if (memory.status !== 'active') return { ok: false, code: 'active-required', status: memory.status };
    if (memory.locked === 1 && kind === 'evidence') return { ok: false, code: 'memory-locked' };
    const existing = this.db.prepare('SELECT * FROM reinforcement_events WHERE memory_id=? AND evidence_event_id=?').get(memoryId, evidenceEventId);
    if (existing) return { ok: true, memoryId, eventId: existing.id, deduplicated: true, changed: false, strength: memory.recall_weight, revoked: Boolean(existing.revoked_at) };
    const current = Number.isFinite(memory.recall_weight) ? memory.recall_weight : H_MEMORY_BASE_WEIGHT;
    if (current >= this.reinforcementPolicy.maxWeight) return { ok: false, code: 'memory-strength-max', strength: current };
    const now = this.now();
    const day = iso(now).slice(0, 10);
    const active = this.db.prepare('SELECT created_at FROM reinforcement_events WHERE memory_id=? AND revoked_at IS NULL ORDER BY created_at DESC').all(memoryId);
    const todayCount = active.filter((row) => String(row.created_at).startsWith(day)).length;
    if (todayCount >= this.reinforcementPolicy.dailyLimit) return { ok: false, code: 'reinforcement-daily-limit', limit: this.reinforcementPolicy.dailyLimit };
    const last = active[0] ? Date.parse(active[0].created_at) : null;
    if (last !== null && now - last < this.reinforcementPolicy.cooldownMs) return { ok: false, code: 'reinforcement-cooldown', retryAfterMs: this.reinforcementPolicy.cooldownMs - (now - last) };
    const before = current;
    const after = Math.min(this.reinforcementPolicy.maxWeight, before + this.reinforcementPolicy.perEvent);
    const id = this.newId('rfe');
    const at = this.nowIso();
    this.tx(() => {
      this.db.prepare(`INSERT INTO reinforcement_events(id,memory_id,evidence_event_id,source,reason,actor,kind,before_weight,after_weight,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, memoryId, evidenceEventId, source, reason, actor, kind, before, after, at);
      this.db.prepare('UPDATE memories SET recall_weight=?, updated_at=? WHERE id=?').run(after, at, memoryId);
      this.audit({ actor, action: 'memory.reinforced', objectId: memoryId, scopeId: memory.scope_id, reason,
        before: { recallWeight: before, confidence: memory.confidence }, after: { recallWeight: after, confidence: memory.confidence, evidenceEventId } });
    });
    return { ok: true, memoryId, eventId: id, changed: true, before, after, strength: after, evidenceEventId, confidenceUnchanged: memory.confidence };
  }

  revokeReinforcement({ eventId, actor, reason = 'user-revoked-reinforcement' }) {
    const row = this.db.prepare('SELECT * FROM reinforcement_events WHERE id=?').get(eventId);
    if (!row) return { ok: false, code: 'not-found' };
    const memory = this.memoryRow(row.memory_id);
    if (!memory) return { ok: false, code: 'not-found' };
    if (!this.hasPermission(actor, memory.scope_id, 'reinforce')) return this.deny();
    if (row.revoked_at) return { ok: true, eventId, alreadyRevoked: true, strength: memory.recall_weight };
    const at = this.nowIso();
    const activeCount = this.db.prepare('SELECT COUNT(*) AS n FROM reinforcement_events WHERE memory_id=? AND revoked_at IS NULL AND id<>?').get(memory.id, eventId).n;
    const recomputed = Math.min(this.reinforcementPolicy.maxWeight, H_MEMORY_BASE_WEIGHT + activeCount * this.reinforcementPolicy.perEvent);
    this.tx(() => {
      this.db.prepare('UPDATE reinforcement_events SET revoked_at=?, revoked_by=?, revoke_reason=? WHERE id=?').run(at, actor, reason, eventId);
      this.db.prepare('UPDATE memories SET recall_weight=?, updated_at=? WHERE id=?').run(recomputed, at, memory.id);
      this.audit({ actor, action: 'memory.reinforcement-revoked', objectId: memory.id, scopeId: memory.scope_id, reason,
        before: { recallWeight: memory.recall_weight, eventId }, after: { recallWeight: recomputed, activeReinforcements: activeCount } });
    });
    return { ok: true, eventId, memoryId: memory.id, before: memory.recall_weight, after: recomputed, activeReinforcements: activeCount, contentPreserved: true };
  }

  listReinforcements({ memoryId, actor, purpose = null, contextAudience = null }) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (!this.canAccessMemory(actor, memory, { purpose, contextAudience })) return { ok: false, code: 'not-found' };
    const rows = this.db.prepare('SELECT * FROM reinforcement_events WHERE memory_id=? ORDER BY created_at, id').all(memoryId);
    return { ok: true, items: rows.map((row) => ({ id: row.id, evidenceEventId: row.evidence_event_id,
      source: row.source, reason: row.reason, actor: row.actor, kind: row.kind, before: row.before_weight, after: row.after_weight,
      createdAt: row.created_at, revokedAt: row.revoked_at, revokedBy: row.revoked_by, revokeReason: row.revoke_reason })) };
  }

  listReviewCandidates({ actor, scopeId = null, purpose = null, contextAudience = null }) {
    let rows = this.db.prepare("SELECT * FROM memories WHERE status='active'" + (scopeId ? ' AND scope_id=?' : '')).all(...(scopeId ? [scopeId] : []));
    rows = rows.filter((row) => this.canAccessMemory(actor, row, { purpose, contextAudience })
      && !this.activeMarks(row.id).some((mark) => mark === 'no_proactive' || mark === 'reference_only')
      && !this.derivedStatus(row.id).stale);
    return { ok: true, items: rows.map((row) => clone(row)) };
  }

  revokeSource({ sourceId, actor, reason = 'revoked' }) {
    const source = this.sourceRow(sourceId);
    if (!source) return { ok: false, code: 'not-found' };
    if (!this.hasPermission(actor, source.scope_id, 'write')) return this.deny();
    if (source.revoked_at) return { ok: true, sourceId, alreadyRevoked: true };
    const at = this.nowIso();
    this.tx(() => {
      this.db.prepare('UPDATE sources SET revoked_at=? WHERE id=?').run(at, sourceId);
      this.rememberDeletion('source', sourceId);
      this.audit({ actor, action: 'source.revoked', objectId: sourceId, scopeId: source.scope_id, reason,
        before: { revokedAt: null }, after: { revokedAt: at } });
    });
    return { ok: true, sourceId, revokedAt: at };
  }

  sourceDeleteInfo(sourceId, excludingMemoryId = null) {
    const linkRows = this.db.prepare('SELECT DISTINCT memory_id FROM memory_sources WHERE source_id=?').all(sourceId);
    const currentRows = this.db.prepare('SELECT id FROM memories WHERE current_source_id=?').all(sourceId);
    const ids = new Set([...linkRows, ...currentRows].map((r) => r.memory_id ?? r.id));
    if (excludingMemoryId) ids.delete(excludingMemoryId);
    return [...ids];
  }

  previewMemoryDeletion({ memoryId, actor }) {
    const memory = this.memoryRow(memoryId);
    if (!memory) return { ok: false, code: 'not-found' };
    if (!this.hasPermission(actor, memory.scope_id, 'delete')) return this.deny();
    const sourceIds = [...new Set([...this.sourceLinkIds(memoryId), ...(memory.current_source_id ? [memory.current_source_id] : [])])];
    const exclusiveSources = [];
    const sharedSources = [];
    for (const sourceId of sourceIds) {
      const source = this.sourceRow(sourceId);
      if (!source) continue;
      const others = this.sourceDeleteInfo(sourceId, memoryId);
      if (others.length === 0) exclusiveSources.push({ sourceId, contentHash: source.content_hash, sourceRef: source.source_ref });
      else sharedSources.push({ sourceId, contentHash: source.content_hash, sourceRef: source.source_ref, otherMemoryIds: others });
    }
    return { ok: true, memoryId, exclusiveSources, sharedSources,
      hint: 'purgeSourceCopies=true deletes only exclusive H source copies; shared sources are retained. Module-owned originals are outside H.' };
  }

  deleteMemory({ memoryId, actor, confirm = false, purgeSourceCopies = false, reason = 'user-delete', inTransaction = false }) {
    const preview = this.previewMemoryDeletion({ memoryId, actor });
    if (!preview.ok) return preview;
    if (!confirm) return { ok: false, code: 'confirmation-required', preview };
    const memory = this.memoryRow(memoryId);
    const ownership = this.db.prepare('SELECT workspace_id, owner_id FROM h419_memory_ownership WHERE memory_id=?').get(memoryId) ?? null;
    const at = this.nowIso();
    const exclusiveIds = preview.exclusiveSources.map((s) => s.sourceId);
    const retainedSharedSourceIds = preview.sharedSources.map((s) => s.sourceId);
    const deletedSourceIds = purgeSourceCopies ? exclusiveIds : [];
    const perform = () => {
      const tombstoneMeta = ownership && ownership.workspace_id === memory.scope_id && typeof ownership.owner_id === 'string'
        && ownership.owner_id ? JSON.stringify({ ownerId: ownership.owner_id, workspaceId: ownership.workspace_id }) : null;
      this.db.prepare("INSERT INTO tombstones(kind,object_id,scope_id,content_hash,deleted_at,reason,meta_json) VALUES('memory',?,?,?,?,?,?)")
        .run(memoryId, memory.scope_id, sha256(memory.content), at, reason, tombstoneMeta);
      this.rememberDeletion('memory', memoryId);
      this.db.prepare('DELETE FROM memory_marks WHERE memory_id=?').run(memoryId);
      this.db.prepare('DELETE FROM memory_sources WHERE memory_id=?').run(memoryId);
      for (const claim of this.db.prepare('SELECT id FROM claims WHERE memory_id=?').all(memoryId)) {
        this.db.prepare('DELETE FROM claim_roles WHERE claim_id=?').run(claim.id);
      }
      this.db.prepare('DELETE FROM claims WHERE memory_id=?').run(memoryId);
      this.db.prepare('DELETE FROM utterance_events WHERE memory_id=?').run(memoryId);
      this.db.prepare('DELETE FROM memory_derivations WHERE derived_memory_id=?').run(memoryId);
      this.db.prepare('DELETE FROM relations WHERE from_memory_id=? OR to_memory_id=?').run(memoryId, memoryId);
      this.db.prepare('DELETE FROM memory_versions WHERE memory_id=?').run(memoryId);
      this.db.prepare('DELETE FROM confirmations WHERE proposal_id=?').run(memoryId);
      this.db.prepare('DELETE FROM reinforcement_events WHERE memory_id=?').run(memoryId);
      purgeHMemory416ForMemory(this.db, memoryId, at);
      this.db.prepare('DELETE FROM memories WHERE id=?').run(memoryId);
      if (purgeSourceCopies) {
        for (const sourceId of exclusiveIds) {
          // Only H's own source copy. A–G originals are outside this store.
          const refs = this.sourceDeleteInfo(sourceId, memoryId);
          if (refs.length > 0) throw new Error(`refusing to purge shared source ${sourceId}`);
          const src = this.sourceRow(sourceId);
          this.db.prepare("UPDATE sources SET content=NULL, purged_at=? WHERE id=?").run(at, sourceId);
          this.db.prepare("INSERT INTO tombstones(kind,object_id,scope_id,content_hash,deleted_at,reason) VALUES('source',?,?,?,?,?)")
            .run(sourceId, src?.scope_id ?? null, src?.content_hash ?? null, at, 'source-copy-purged');
          this.rememberDeletion('source', sourceId);
        }
      }
      this.audit({ actor, action: 'memory.deleted', objectId: memoryId, scopeId: memory.scope_id, reason,
        before: { contentHash: sha256(memory.content) }, after: { purgedSources: deletedSourceIds.length, retainedSharedSources: retainedSharedSourceIds.length } });
      this.queueIndexTx(memoryId, 'delete', 'deleted');
    };
    if (inTransaction) perform(); else this.tx(perform);
    if (inTransaction) return { ok: true, memoryId, deletedSourceIds, retainedSharedSourceIds, purgeSourceCopies,
      indexCleanup: 'pending-outer-transaction', indexError: null };
    const index = this.flushIndexJobs();
    return { ok: true, memoryId, deletedSourceIds, retainedSharedSourceIds, purgeSourceCopies,
      indexCleanup: index.ok ? 'complete' : 'pending', indexError: index.ok ? null : index.error ?? null };
  }

  flushIndexJobs() {
    const jobs = this.db.prepare("SELECT * FROM index_jobs WHERE status='pending' ORDER BY id").all();
    if (jobs.length === 0) return { ok: true, processed: 0 };
    if (this.faults.failNextIndexFlush) {
      this.faults.failNextIndexFlush = false;
      const job = jobs[0];
      this.db.prepare("UPDATE index_jobs SET status='failed', attempts=attempts+1, last_error=?, updated_at=? WHERE id=?")
        .run('injected-index-flush-failure', this.nowIso(), job.id);
      return { ok: false, processed: 0, error: 'injected-index-flush-failure', pending: jobs.length };
    }
    let processed = 0;
    let firstError = null;
    for (const job of jobs) {
      const at = this.nowIso();
      try {
        if (job.operation === 'delete') {
          this.db.prepare('DELETE FROM memory_fts WHERE memory_id=?').run(job.target_id);
        } else {
          const memory = this.memoryRow(job.target_id);
          this.db.prepare('DELETE FROM memory_fts WHERE memory_id=?').run(job.target_id);
          if (memory && memory.status === 'active') {
            this.db.prepare('INSERT INTO memory_fts(memory_id,content) VALUES (?,?)').run(memory.id, memory.content);
          }
        }
        this.db.prepare("UPDATE index_jobs SET status='done', attempts=attempts+1, last_error=NULL, updated_at=? WHERE id=?").run(at, job.id);
        processed += 1;
      } catch (error) {
        firstError = String(error?.message || error);
        this.db.prepare("UPDATE index_jobs SET status='failed', attempts=attempts+1, last_error=?, updated_at=? WHERE id=?")
          .run(firstError, at, job.id);
      }
    }
    return firstError ? { ok: false, processed, error: firstError } : { ok: true, processed };
  }

  rebuildIndex() {
    this.tx(() => {
      this.db.exec('DELETE FROM memory_fts');
      const rows = this.db.prepare("SELECT id,content FROM memories WHERE status='active'").all();
      for (const row of rows) this.db.prepare('INSERT INTO memory_fts(memory_id,content) VALUES (?,?)').run(row.id, row.content);
      this.db.prepare("UPDATE index_jobs SET status='done', last_error=NULL, updated_at=? WHERE status IN ('pending','failed')").run(this.nowIso());
    });
    return { ok: true, activeIndexed: this.db.prepare('SELECT COUNT(*) AS n FROM memory_fts').get().n };
  }

  indexStats() {
    const jobs = this.db.prepare('SELECT status, COUNT(*) AS n FROM index_jobs GROUP BY status').all();
    const out = { total: 0, pending: 0, done: 0, failed: 0 };
    for (const j of jobs) { out[j.status] = j.n; out.total += j.n; }
    out.ftsRows = this.db.prepare('SELECT COUNT(*) AS n FROM memory_fts').get().n;
    return out;
  }

  _tables() {
    const read = (table) => this.db.prepare(`SELECT * FROM ${table}`).all().map(clone);
    return {
      sources: read('sources'), memories: read('memories'), memoryVersions: read('memory_versions'),
      memorySources: read('memory_sources'), relations: read('relations'), grants: read('grants'),
      memoryMarks: read('memory_marks'), confirmations: read('confirmations'), tombstones: read('tombstones'),
      reinforcementEvents: read('reinforcement_events'), referenceSources: read('reference_sources'),
      persons: read('persons'), personNames: read('person_names'), utteranceEvents: read('utterance_events'),
      claims: read('claims'), claimRoles: read('claim_roles'), memoryDerivations: read('memory_derivations'),
      identityBindings: read('identity_bindings'), memoryOwnership: read('h419_memory_ownership'),
    };
  }

  exportPackage() {
    const tables = this._tables();
    return {
      format: H_MEMORY_EXPORT_FORMAT,
      schemaVersion: H_MEMORY_SCHEMA_VERSION,
      packageId: crypto.randomUUID(),
      exportedAt: this.nowIso(),
      dbId: this.dbId(),
      manifest: {
        snapshotOnly: true,
        authorizationRestored: false,
        exportKind: 'whole-db-backup',
        ownershipVersion: H419_ATTRIBUTION_VERSION,
        grantBindingsExported: false,
        note: 'Snapshot cannot prove no later deletion/revocation occurred. Import is preview-only by default; acceptImport requires explicit acknowledgement; all imported grants are inactive.',
      },
      tables,
    };
  }

  saveExport(relativePath) {
    if (typeof relativePath !== 'string' || !relativePath) return { ok: false, code: 'invalid-export-path' };
    const target = resolveInsideHMemoryRoot(this.rootDir, relativePath);
    const norm = (value) => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
    const protectedPaths = new Set([this.dbPath, `${this.dbPath}-wal`, `${this.dbPath}-shm`, `${this.dbPath}-journal`].map(norm));
    if (protectedPaths.has(norm(target))) {
      const error = new HMemoryPathError(`export target is a live H-0 database/sidecar path: ${relativePath}`);
      error.code = 'H0_EXPORT_PATH_PROTECTED';
      throw error;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    // Re-check after mkdir in case an ancestor was a link/race.
    resolveInsideHMemoryRoot(this.rootDir, relativePath);
    const pkg = this.exportPackage();
    let fd = null;
    try {
      // wx: never overwrite an existing file (including a hardlink victim).
      fd = fs.openSync(target, 'wx');
      fs.writeFileSync(fd, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
      fs.fsyncSync(fd);
    } catch (error) {
      if (fd !== null) { try { fs.closeSync(fd); } catch {} fd = null; try { fs.unlinkSync(target); } catch {} }
      if (error?.code === 'EEXIST') {
        const exists = new HMemoryPathError(`export target already exists: ${relativePath}`);
        exists.code = 'H0_EXPORT_PATH_EXISTS';
        throw exists;
      }
      throw error;
    } finally { if (fd !== null) { try { fs.closeSync(fd); } catch {} } }
    return { ok: true, path: target, packageId: pkg.packageId, counts: this.exportCounts(pkg) };
  }

  exportCounts(pkg) {
    const t = pkg?.tables || {};
    return {
      sources: t.sources?.length ?? 0, memories: t.memories?.length ?? 0,
      memoryVersions: t.memoryVersions?.length ?? 0, grants: t.grants?.length ?? 0,
      tombstones: t.tombstones?.length ?? 0, reinforcementEvents: t.reinforcementEvents?.length ?? 0,
      referenceSources: t.referenceSources?.length ?? 0,
      persons: t.persons?.length ?? 0, personNames: t.personNames?.length ?? 0,
      utteranceEvents: t.utteranceEvents?.length ?? 0, claims: t.claims?.length ?? 0,
      claimRoles: t.claimRoles?.length ?? 0, memoryDerivations: t.memoryDerivations?.length ?? 0,
      identityBindings: t.identityBindings?.length ?? 0,
      memoryOwnership: t.memoryOwnership?.length ?? 0,
    };
  }

  validatePackage(pkg) {
    if (!pkg || pkg.format !== H_MEMORY_EXPORT_FORMAT || pkg.schemaVersion !== H_MEMORY_SCHEMA_VERSION || !pkg.tables) {
      return { ok: false, code: 'invalid-or-unsupported-export' };
    }
    for (const name of ['sources', 'memories', 'memoryVersions', 'memorySources', 'relations', 'grants', 'memoryMarks', 'confirmations', 'tombstones', 'reinforcementEvents']) {
      if (!Array.isArray(pkg.tables[name])) return { ok: false, code: 'invalid-export-tables' };
    }
    if (pkg.tables.referenceSources !== undefined && !Array.isArray(pkg.tables.referenceSources)) return { ok: false, code: 'invalid-export-tables' };
    for (const name of ['persons', 'personNames', 'utteranceEvents', 'claims', 'claimRoles', 'memoryDerivations', 'identityBindings']) {
      if (pkg.tables[name] !== undefined && !Array.isArray(pkg.tables[name])) return { ok: false, code: 'invalid-export-tables' };
    }
    if (pkg.tables.memoryOwnership !== undefined && !Array.isArray(pkg.tables.memoryOwnership)) {
      return { ok: false, code: 'invalid-export-tables' };
    }
    return { ok: true };
  }

  previewImport(pkg) {
    const valid = this.validatePackage(pkg);
    if (!valid.ok) return valid;
    const t = pkg.tables;
    const tomb = { memory: new Set(), source: new Set(), grant: new Set() };
    for (const row of t.tombstones) if (tomb[row.kind]) tomb[row.kind].add(row.object_id);
    const importableMemories = t.memories.filter((m) => !tomb.memory.has(m.id)).length;
    const importableSources = t.sources.filter((s) => !tomb.source.has(s.id)).length;
    const activeGrants = t.grants.filter((g) => g.status === 'active').length;
    return { ok: true, previewOnly: true, packageId: pkg.packageId, exportedAt: pkg.exportedAt,
      counts: { memories: importableMemories, sources: importableSources,
        tombstonedMemories: tomb.memory.size, tombstonedSources: tomb.source.size, tombstonedGrants: tomb.grant.size,
        exportedGrants: t.grants.length, exportedActiveGrants: activeGrants,
        persons: (t.persons ?? []).length, personNames: (t.personNames ?? []).length,
        utteranceEvents: (t.utteranceEvents ?? []).length, claims: (t.claims ?? []).length,
        memoryDerivations: (t.memoryDerivations ?? []).length, identityBindings: (t.identityBindings ?? []).length,
        memoryOwnership: (t.memoryOwnership ?? []).length,
        memoriesWithoutOwnership: importableMemories - t.memories.filter((m) => !tomb.memory.has(m.id)
          && (t.memoryOwnership ?? []).some((row) => row?.memory_id === m.id && row?.workspace_id === m.scope_id)).length },
      authorizationRestored: false, grantsWillBeInactive: true,
      warning: 'This is a snapshot, not a live replica: it cannot prove later deletions or revocations did not occur. Nothing becomes active/searchable from previewImport; explicit acceptImport(acknowledgeSnapshotRisk=true) is required and imports all grants inactive.' };
  }

  acceptImport(pkg, { confirm = false, acknowledgeSnapshotRisk = false } = {}) {
    const valid = this.validatePackage(pkg);
    if (!valid.ok) return valid;
    if (!confirm) return { ok: false, code: 'confirmation-required' };
    if (!acknowledgeSnapshotRisk) return { ok: false, code: 'snapshot-risk-unacknowledged' };
    if (this.guardError) return { ok: false, code: this.guardError };
    const existing = this.db.prepare(`SELECT (SELECT COUNT(*) FROM memories)+(SELECT COUNT(*) FROM sources)+(SELECT COUNT(*) FROM grants)
      +(SELECT COUNT(*) FROM tombstones)+(SELECT COUNT(*) FROM confirmations)+(SELECT COUNT(*) FROM persons)
      +(SELECT COUNT(*) FROM utterance_events)+(SELECT COUNT(*) FROM claims)+(SELECT COUNT(*) FROM memory_derivations)
      +(SELECT COUNT(*) FROM identity_bindings) AS n`).get().n;
    if (existing > 0) return { ok: false, code: 'destination-not-empty' };
    const t = pkg.tables;
    const tomb = { memory: new Set(), source: new Set(), grant: new Set(), person: new Set() };
    for (const row of t.tombstones) if (tomb[row.kind]) tomb[row.kind].add(row.object_id);
    for (const kind of ['memory', 'source', 'grant']) for (const id of this.tombstoneGuard[kind]) tomb[kind].add(id);
    let imported = { sources: 0, memories: 0, versions: 0, memorySources: 0, relations: 0, grants: 0, tombstones: 0,
      reinforcementEvents: 0, referenceSources: 0, persons: 0, personNames: 0, utteranceEvents: 0, claims: 0,
      claimRoles: 0, memoryDerivations: 0, identityBindings: 0, memoryOwnership: 0 };
    this.tx(() => {
      const insert = (sql, values) => this.db.prepare(sql).run(...values);
      for (const s of t.sources) {
        if (tomb.source.has(s.id)) continue;
        insert(`INSERT INTO sources(id,source_kind,source_module,source_ref,captured_at,occurred_at,content,content_hash,sensitivity,
          scope_id,grant_id,revoked_at,created_by,created_at,purged_at,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [s.id, s.source_kind, s.source_module, s.source_ref ?? null, s.captured_at, s.occurred_at ?? null, s.content ?? null,
          s.content_hash, s.sensitivity ?? 'normal', s.scope_id, s.grant_id ?? null, s.revoked_at ?? null, s.created_by ?? 'import',
          s.created_at ?? pkg.exportedAt, s.purged_at ?? null, s.idempotency_key ?? null]);
        imported.sources += 1;
      }
      for (const m of t.memories) {
        if (tomb.memory.has(m.id)) continue;
        const fields = ['id', 'kind', 'content', 'subject', 'subject_kind', 'origin_kind', 'audience', 'recall_weight',
          'locked', 'archived_at', 'epistemic', 'confidence', 'verification', 'importance', 'status', 'valid_from',
          'valid_to', 'scope_id', 'current_source_id', 'supersedes_id', 'superseded_by_id', 'created_at', 'updated_at',
          'created_by', 'extraction_actor', 'sensitivity', 'idempotency_key'];
        const restored = { ...m, subject_kind: m.subject_kind ?? 'user', origin_kind: m.origin_kind ?? 'live',
          audience: m.audience ?? '["*"]', recall_weight: m.recall_weight ?? H_MEMORY_BASE_WEIGHT,
          locked: m.locked ?? 0, archived_at: m.archived_at ?? null, updated_at: m.updated_at ?? m.created_at,
          created_by: m.created_by ?? 'import', sensitivity: m.sensitivity ?? 'normal' };
        insert(`INSERT INTO memories(${fields.join(',')}) VALUES (${fields.map(() => '?').join(',')})`,
          fields.map((field) => restored[field] ?? null));
        imported.memories += 1;
      }
      // 4.19 ownership is carried by whole-database snapshots (and only by
      // them; share/portable archives carry a versioned, redactable copy).
      // It is restored one-to-one for imported memories and never backfilled
      // for packages that predate the table. Grant bindings are never part of
      // any export and therefore cannot be copied by an import.
      if (Array.isArray(t.memoryOwnership)) {
        const importedMemoryIds = new Set(t.memories.filter((m) => !tomb.memory.has(m.id)).map((m) => m.id));
        const memoryScope = new Map(t.memories.map((m) => [m.id, m.scope_id]));
        for (const row of t.memoryOwnership) {
          if (!row || typeof row.memory_id !== 'string' || !importedMemoryIds.has(row.memory_id)) continue;
          if (typeof row.owner_id !== 'string' || !row.owner_id || typeof row.workspace_id !== 'string'
            || row.workspace_id !== memoryScope.get(row.memory_id)) continue;
          insert(`INSERT OR IGNORE INTO h419_memory_ownership(memory_id,workspace_id,owner_id,source_conversation_json,
            source_audience_json,assigned_at,assigned_by) VALUES (?,?,?,?,?,?,?)`,
          [row.memory_id, row.workspace_id, row.owner_id, row.source_conversation_json ?? null,
            row.source_audience_json ?? '[]', row.assigned_at ?? pkg.exportedAt, row.assigned_by ?? 'import']);
          imported.memoryOwnership += 1;
        }
        if (imported.memoryOwnership > 0) {
          this.db.prepare("UPDATE meta SET value=? WHERE key='schema_version'").run(String(H_MEMORY_STORAGE_VERSION));
        }
      }
      for (const v of t.memoryVersions) {
        if (tomb.memory.has(v.memory_id)) continue;
        insert(`INSERT INTO memory_versions(memory_id,version_no,snapshot_json,reason,actor,created_at,confirmation_id) VALUES (?,?,?,?,?,?,?)`,
        [v.memory_id, v.version_no, v.snapshot_json, v.reason ?? null, v.actor ?? 'import', v.created_at, v.confirmation_id ?? null]);
        imported.versions += 1;
      }
      for (const ms of t.memorySources) {
        if (tomb.memory.has(ms.memory_id) || tomb.source.has(ms.source_id)) continue;
        insert('INSERT OR IGNORE INTO memory_sources(memory_id,source_id,evidence_role,quote_start,quote_end) VALUES (?,?,?,?,?)',
          [ms.memory_id, ms.source_id, ms.evidence_role ?? 'supports', ms.quote_start ?? null, ms.quote_end ?? null]);
        imported.memorySources += 1;
      }
      for (const r of t.relations) {
        if (tomb.memory.has(r.from_memory_id) || tomb.memory.has(r.to_memory_id)) continue;
        insert('INSERT INTO relations(id,from_memory_id,to_memory_id,relation_type,origin,confidence,status,valid_from,valid_to,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
          [r.id, r.from_memory_id, r.to_memory_id, r.relation_type, r.origin, r.confidence, r.status, r.valid_from ?? null, r.valid_to ?? null, r.created_at, r.created_by]);
        imported.relations += 1;
      }
      for (const g of t.grants) {
        // Never restore authorization from a snapshot. Keep the row for
        // transparency, but with an inert status until the user grants again.
        insert('INSERT INTO grants(id,scope_id,subject_kind,subject_id,actions,purposes,status,epoch,issued_at,expires_at,revoked_at,issued_by,note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          [g.id, g.scope_id, g.subject_kind, g.subject_id, g.actions, g.purposes, 'inactive-import', g.epoch ?? 1,
            g.issued_at, g.expires_at ?? null, g.revoked_at ?? null, g.issued_by ?? 'import', 'imported inactive; re-grant explicitly']);
        imported.grants += 1;
      }
      for (const r of (t.referenceSources ?? [])) {
        insert('INSERT INTO reference_sources(id,scope_id,title,locator,digest,note,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
          [r.id, r.scope_id, r.title, r.locator ?? null, r.digest ?? null, r.note ?? null, r.status ?? 'reserved', r.created_by ?? 'import', r.created_at]);
        imported.referenceSources += 1;
      }
      for (const ev of (t.reinforcementEvents ?? [])) {
        if (tomb.memory.has(ev.memory_id)) continue;
        insert(`INSERT OR IGNORE INTO reinforcement_events(id,memory_id,evidence_event_id,source,reason,actor,kind,before_weight,after_weight,created_at,revoked_at,revoked_by,revoke_reason)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, [ev.id, ev.memory_id, ev.evidence_event_id, ev.source, ev.reason ?? null, ev.actor,
          ev.kind, ev.before_weight, ev.after_weight, ev.created_at, ev.revoked_at ?? null, ev.revoked_by ?? null, ev.revoke_reason ?? null]);
        imported.reinforcementEvents += 1;
      }
      for (const mk of t.memoryMarks) {
        if (tomb.memory.has(mk.memory_id)) continue;
        insert('INSERT INTO memory_marks(memory_id,mark,set_by,set_at,revoked_at) VALUES (?,?,?,?,?)',
          [mk.memory_id, mk.mark, mk.set_by ?? 'import', mk.set_at, mk.revoked_at ?? null]);
      }
      for (const c of t.confirmations) {
        if (tomb.memory.has(c.proposal_id)) continue;
        insert('INSERT INTO confirmations(id,proposal_id,decision,decided_by,scope_id,reason,decided_at) VALUES (?,?,?,?,?,?,?)',
          [c.id, c.proposal_id, c.decision, c.decided_by ?? 'import', c.scope_id, c.reason ?? null, c.decided_at]);
      }
      const importedPersons = new Set();
      for (const p of (t.persons ?? [])) {
        if (!p || typeof p.id !== 'string' || tomb.person.has(p.id)) continue;
        insert(`INSERT INTO persons(id,workspace_id,kind,status,merged_into_id,created_at,updated_at,created_by)
          VALUES (?,?,?,?,?,?,?,?)`,
        [p.id, p.workspace_id, p.kind ?? 'other', p.status ?? 'active', p.merged_into_id ?? null,
          p.created_at ?? pkg.exportedAt, p.updated_at ?? p.created_at ?? pkg.exportedAt, p.created_by ?? 'import']);
        importedPersons.add(p.id);
        imported.persons += 1;
      }
      for (const pn of (t.personNames ?? [])) {
        if (!pn || typeof pn.id !== 'string' || !pn.person_id || !importedPersons.has(pn.person_id)) continue;
        insert(`INSERT INTO person_names(id,workspace_id,person_id,name,normalized_name,name_kind,is_primary,
          valid_from,valid_to,source_id,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [pn.id, pn.workspace_id, pn.person_id, pn.name, pn.normalized_name ?? normalizePersonName(pn.name),
          pn.name_kind ?? 'display', pn.is_primary ?? 0, pn.valid_from ?? null, pn.valid_to ?? null,
          pn.source_id ?? null, pn.created_at ?? pkg.exportedAt, pn.created_by ?? 'import']);
        imported.personNames += 1;
      }
      const importedUtterances = new Set();
      for (const utt of (t.utteranceEvents ?? [])) {
        if (!utt || typeof utt.id !== 'string') continue;
        if (utt.memory_id && tomb.memory.has(utt.memory_id)) continue;
        if (utt.source_id && tomb.source.has(utt.source_id)) continue;
        insert(`INSERT INTO utterance_events(id,workspace_id,memory_id,source_id,speaker_person_id,listener_person_id,
          occurred_at,captured_at,scene,session_id,origin_module,origin_ref,quote_policy,raw_quote_sha256,status,
          created_at,updated_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [utt.id, utt.workspace_id, utt.memory_id ?? null, utt.source_id ?? null,
          importedPersons.has(utt.speaker_person_id) ? utt.speaker_person_id : null,
          importedPersons.has(utt.listener_person_id) ? utt.listener_person_id : null,
          utt.occurred_at ?? null, utt.captured_at ?? null, utt.scene ?? null, utt.session_id ?? null,
          utt.origin_module ?? null, utt.origin_ref ?? null, utt.quote_policy ?? 'reference-only',
          utt.raw_quote_sha256 ?? null, utt.status ?? 'active', utt.created_at ?? pkg.exportedAt,
          utt.updated_at ?? utt.created_at ?? pkg.exportedAt, utt.created_by ?? 'import']);
        importedUtterances.add(utt.id);
        imported.utteranceEvents += 1;
      }
      const importedClaims = new Set();
      const importableClaimIds = new Set((t.claims ?? []).filter((claim) => claim && !tomb.memory.has(claim.memory_id)).map((claim) => claim.id));
      for (const claim of (t.claims ?? [])) {
        if (!claim || typeof claim.id !== 'string' || tomb.memory.has(claim.memory_id)) continue;
        const utteranceId = importedUtterances.has(claim.utterance_id) ? claim.utterance_id : null;
        const parentClaimId = claim.parent_claim_id && importableClaimIds.has(claim.parent_claim_id) && claim.parent_claim_id !== claim.id
          ? claim.parent_claim_id : null;
        insert(`INSERT INTO claims(id,workspace_id,memory_id,utterance_id,parent_claim_id,layer,predicate,object_text,
          reported,occurred_at,certainty,status,created_at,updated_at,created_by)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [claim.id, claim.workspace_id, claim.memory_id ?? null, utteranceId, parentClaimId, claim.layer ?? 0,
          claim.predicate ?? null, claim.object_text ?? null, claim.reported ?? 0, claim.occurred_at ?? null,
          claim.certainty ?? 'medium', claim.status ?? 'active', claim.created_at ?? pkg.exportedAt,
          claim.updated_at ?? claim.created_at ?? pkg.exportedAt, claim.created_by ?? 'import']);
        importedClaims.add(claim.id);
        imported.claims += 1;
      }
      for (const role of (t.claimRoles ?? [])) {
        if (!role || !importedClaims.has(role.claim_id)) continue;
        const personId = role.person_id && importedPersons.has(role.person_id) ? role.person_id : null;
        let resolution = role.resolution ?? (personId ? 'resolved' : 'unresolved');
        if (!personId && resolution === 'resolved') resolution = 'unresolved';
        insert(`INSERT OR IGNORE INTO claim_roles(claim_id,role,person_id,surface_text,resolution,certainty,ordinal)
          VALUES (?,?,?,?,?,?,?)`,
        [role.claim_id, role.role, personId, role.surface_text ?? null, resolution, role.certainty ?? 'medium', role.ordinal ?? 0]);
        imported.claimRoles += 1;
      }
      for (const binding of (t.identityBindings ?? [])) {
        if (!binding || !importedPersons.has(binding.person_id)) continue;
        insert(`INSERT INTO identity_bindings(workspace_id,role,person_id,confirmed_by,confirmed_at)
          VALUES (?,?,?,?,?) ON CONFLICT(workspace_id,role) DO UPDATE SET
          person_id=excluded.person_id, confirmed_by=excluded.confirmed_by, confirmed_at=excluded.confirmed_at`,
        [binding.workspace_id, binding.role, binding.person_id, binding.confirmed_by ?? 'import', binding.confirmed_at ?? pkg.exportedAt]);
        imported.identityBindings += 1;
      }
      for (const derivation of (t.memoryDerivations ?? [])) {
        if (!derivation || tomb.memory.has(derivation.derived_memory_id)) continue;
        insert(`INSERT OR IGNORE INTO memory_derivations(derived_memory_id,source_memory_id,source_version_no,source_revision_token,relation,created_at)
          VALUES (?,?,?,?,?,?)`,
        [derivation.derived_memory_id, derivation.source_memory_id, derivation.source_version_no ?? 1,
          derivation.source_revision_token ?? null, derivation.relation ?? 'summarizes', derivation.created_at ?? pkg.exportedAt]);
        imported.memoryDerivations += 1;
      }
      for (const row of t.tombstones) {
        insert('INSERT INTO tombstones(kind,object_id,scope_id,content_hash,deleted_at,reason,meta_json) VALUES (?,?,?,?,?,?,?)',
          [row.kind, row.object_id, row.scope_id ?? null, row.content_hash ?? null, row.deleted_at, row.reason ?? null, row.meta_json ?? null]);
        imported.tombstones += 1;
      }
      this.audit({ actor: 'import', action: 'snapshot.imported', objectId: pkg.packageId,
        after: { imported, grantsInactive: true } });
      for (const kind of ['memory', 'source', 'grant']) for (const id of tomb[kind]) {
        if (!this.tombstoneGuard[kind].has(id)) this.rememberDeletion(kind, id);
      }
    });
    this.rebuildIndex();
    return { ok: true, imported, authorizationRestored: false, grantsInactive: true, snapshotRiskAcknowledged: true };
  }

  registerReferenceSource({ scopeId, actor, title, locator = null, digest = null, note = null } = {}) {
    if (!scopeId) return { ok: false, code: 'scope-required' };
    if (actor !== scopeId) return this.deny();
    if (typeof title !== 'string' || !title.trim()) return { ok: false, code: 'reference-title-required' };
    if (locator !== null && locator !== undefined && typeof locator !== 'string') return { ok: false, code: 'invalid-reference-locator' };
    if (digest !== null && digest !== undefined && typeof digest !== 'string') return { ok: false, code: 'invalid-reference-digest' };
    if (note !== null && note !== undefined && typeof note !== 'string') return { ok: false, code: 'invalid-reference-note' };
    const titleText = title.trim().slice(0, 300); const locatorText = locator?.trim()?.slice(0, 1000) || null;
    const noteText = note?.trim()?.slice(0, 1000) || null; const digestText = digest?.trim()?.slice(0, 300) || sha256(`${titleText}\n${locatorText ?? ''}\n${noteText ?? ''}`);
    const id = this.newId('ref'); const at = this.nowIso();
    this.tx(() => {
      this.db.prepare('INSERT INTO reference_sources(id,scope_id,title,locator,digest,note,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(id, scopeId, titleText, locatorText, digestText, noteText, 'reserved', actor, at);
      this.audit({ actor, action: 'reference.reserved', objectId: id, scopeId, after: { title: titleText, locator: locatorText, digest: digestText } });
    });
    return { ok: true, referenceId: id, scopeId, title: titleText, locator: locatorText, digest: digestText, note: noteText,
      status: 'reserved', createdAt: at, contentStored: false };
  }

  listReferenceSources(workspaceId) {
    return this.db.prepare('SELECT * FROM reference_sources WHERE scope_id=? ORDER BY created_at, id').all(workspaceId).map((row) => ({
      id: row.id, referenceId: row.id, scopeId: row.scope_id, title: row.title, locator: row.locator,
      digest: row.digest, note: row.note, status: row.status, createdBy: row.created_by, createdAt: row.created_at,
    }));
  }

  listAuthorityBindings(workspaceId) {
    return this.db.prepare('SELECT * FROM authority_bindings WHERE workspace_id=? ORDER BY subject_kind,subject_id,category').all(workspaceId).map((row) => ({
      workspaceId: row.workspace_id, subjectKind: row.subject_kind, subjectId: row.subject_id, category: row.category,
      source: row.source, status: row.status, selectedBy: row.selected_by, selectedAt: row.selected_at, updatedAt: row.updated_at,
    }));
  }

  getAuthorityBinding({ workspaceId, subjectKind, subjectId, category }) {
    const row = this.db.prepare('SELECT * FROM authority_bindings WHERE workspace_id=? AND subject_kind=? AND subject_id=? AND category=?')
      .get(workspaceId, subjectKind, subjectId, category);
    if (!row) return { ok: false, code: 'authority-unselected' };
    const binding = { workspaceId: row.workspace_id, subjectKind: row.subject_kind, subjectId: row.subject_id, category: row.category,
      source: row.source, status: row.status, selectedBy: row.selected_by, selectedAt: row.selected_at, updatedAt: row.updated_at };
    if (row.status !== 'active') return { ok: false, code: 'authority-inactive', binding };
    return { ok: true, binding };
  }

  selectAuthorityBinding({ workspaceId, subjectKind, subjectId, category, source, actor, replace = false } = {}) {
    if (!workspaceId) return { ok: false, code: 'scope-required' };
    if (!SUBJECT_KINDS.includes(subjectKind)) return { ok: false, code: 'invalid-subject-kind' };
    if (typeof subjectId !== 'string' || !subjectId.trim()) return { ok: false, code: 'authority-subject-required' };
    if (!KINDS.includes(category)) return { ok: false, code: 'invalid-kind' };
    if (typeof source !== 'string' || !source.trim()) return { ok: false, code: 'authority-source-required' };
    if (typeof actor !== 'string' || !actor.trim()) return { ok: false, code: 'actor-required' };
    const old = this.db.prepare('SELECT * FROM authority_bindings WHERE workspace_id=? AND subject_kind=? AND subject_id=? AND category=?')
      .get(workspaceId, subjectKind, subjectId, category);
    if (old && old.source !== source && replace !== true) {
      return { ok: false, code: 'authority-conflict', existing: { source: old.source, status: old.status },
        hint: 'authority not changed; pass replace:true for an explicit manual override' };
    }
    const at = this.nowIso();
    this.db.prepare(`INSERT INTO authority_bindings(workspace_id,subject_kind,subject_id,category,source,status,selected_by,selected_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(workspace_id,subject_kind,subject_id,category) DO UPDATE SET
      source=excluded.source,status='active',selected_by=excluded.selected_by,selected_at=excluded.selected_at,updated_at=excluded.updated_at`)
      .run(workspaceId, subjectKind, subjectId, category, source, 'active', actor, at, at);
    this.audit({ actor, action: old ? 'authority.replaced' : 'authority.selected', objectId: `${workspaceId}:${subjectKind}:${subjectId}:${category}`,
      scopeId: workspaceId, before: old ? { source: old.source } : null, after: { source } });
    const binding = { workspaceId, subjectKind, subjectId, category, source, status: 'active', selectedBy: actor, selectedAt: at, updatedAt: at };
    return { ok: true, binding, replaced: Boolean(old), previousSource: old?.source ?? null };
  }
}

export { scoreText, queryTerms, KINDS as H_MEMORY_KINDS, EPISTEMICS as H_MEMORY_EPISTEMICS, CONFIDENCES as H_MEMORY_CONFIDENCES, IMPORTANCE as H_MEMORY_IMPORTANCE, SUBJECT_KINDS as H_MEMORY_SUBJECT_KINDS, ORIGIN_KINDS as H_MEMORY_ORIGIN_KINDS, MARKS as H_MEMORY_MARKS, GRANT_ACTIONS as H_MEMORY_GRANT_ACTIONS };
