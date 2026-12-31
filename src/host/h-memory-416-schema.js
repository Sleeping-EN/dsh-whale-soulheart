/**
 * Additive 4.16 H storage. The base H schema stays version 1 so existing
 * 4.8–4.15 databases remain readable; this layer is tracked separately.
 *
 * These tables never grant access. Every read still goes through H's audience
 * and grant checks, and every write is explicitly owner-driven or gated by an
 * owner-set autonomy policy plus a scoped grant.
 */
export const H416_SCHEMA_VERSION = 1;
export const H416_ARCHIVE_FORMAT = 'soulheart-h-memory-portable';
export const H416_ARCHIVE_SCHEMA_VERSION = 1;
// 4.19 additive ownership attribution carried by local exports. The value is
// stored in manifest metadata so an archive reader can tell whether ownership
// was captured without changing the portable archive schema version.
export const H419_ATTRIBUTION_VERSION = 1;
export const H416_TABLES = Object.freeze([
  'h416_policy', 'h416_memory_meta', 'h416_times', 'h416_weights', 'h416_legacy_meta',
  'h416_events', 'h416_understandings', 'h416_conflicts', 'h416_providers',
  'h416_provider_primary',
  'h416_event_groups', 'h416_event_members',
  'h416_takeover_events', 'h416_takeover_baseline', 'h416_takeover_deleted', 'h416_preauth', 'h416_context_audit',
  'h416_usage', 'h416_archive_imports',
]);

const DDL_416 = `
CREATE TABLE IF NOT EXISTS h416_policy (
  workspace_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 1,
  discovery_enabled INTEGER NOT NULL DEFAULT 0,
  auto_memory_enabled INTEGER NOT NULL DEFAULT 0,
  auto_reinforce_enabled INTEGER NOT NULL DEFAULT 0,
  auto_review_enabled INTEGER NOT NULL DEFAULT 0,
  context_enabled INTEGER NOT NULL DEFAULT 0,
  context_max_items INTEGER NOT NULL DEFAULT 6,
  context_budget_chars INTEGER NOT NULL DEFAULT 1600,
  context_purpose TEXT NOT NULL DEFAULT 'h-context-recall',
  allowed_sources_json TEXT NOT NULL DEFAULT '[]',
  natural_emotion_ranking INTEGER NOT NULL DEFAULT 0,
  presentation_forgetting INTEGER NOT NULL DEFAULT 0,
  presentation_fade_days INTEGER NOT NULL DEFAULT 365,
  historical_weight_mapping INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS h416_memory_meta (
  memory_id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL,
  layer TEXT NOT NULL DEFAULT 'confirmed',
  pinned INTEGER NOT NULL DEFAULT 0,
  protected INTEGER NOT NULL DEFAULT 0,
  protected_at TEXT,
  protection_reason TEXT,
  emotion_json TEXT NOT NULL DEFAULT '[]',
  last_used_at TEXT,
  occurrence_count INTEGER NOT NULL DEFAULT 0,
  first_seen_at TEXT,
  last_seen_at TEXT,
  created_source TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_h416_meta_scope ON h416_memory_meta(scope_id, layer);
CREATE TABLE IF NOT EXISTS h416_times (
  memory_id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL,
  event_at TEXT,
  source_record_at TEXT,
  source_created_at TEXT,
  imported_at TEXT,
  modified_at TEXT,
  time_zone TEXT,
  precision TEXT,
  status_json TEXT NOT NULL DEFAULT '{}',
  raw_json TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS h416_weights (
  memory_id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL,
  source_library_id TEXT,
  source_external_id TEXT,
  historical_weight REAL,
  historical_boosts INTEGER NOT NULL DEFAULT 0,
  mapping_base REAL NOT NULL DEFAULT 0.5,
  mapping_policy TEXT NOT NULL DEFAULT '4.16-weight-map-v1',
  mapping_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS h416_legacy_meta (
  id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL,
  memory_id TEXT,
  batch_id TEXT,
  memory_source_id TEXT,
  source_library_id TEXT,
  external_id TEXT,
  adapter_version TEXT,
  raw_record_json TEXT,
  unknown_fields_json TEXT NOT NULL DEFAULT '[]',
  origin_json TEXT,
  source_version TEXT,
  unsupported_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_h416_legacy_memory ON h416_legacy_meta(memory_id);
CREATE TABLE IF NOT EXISTS h416_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  memory_id TEXT,
  actor TEXT NOT NULL,
  data_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  UNIQUE(workspace_id, event_id, kind, memory_id)
);
CREATE INDEX IF NOT EXISTS idx_h416_events_ws ON h416_events(workspace_id, kind, created_at);
CREATE TABLE IF NOT EXISTS h416_understandings (
  id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL,
  target_memory_id TEXT NOT NULL,
  content TEXT NOT NULL,
  basis_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_h416_understanding_target ON h416_understandings(target_memory_id);
CREATE TABLE IF NOT EXISTS h416_conflicts (
  id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL,
  memory_a_id TEXT NOT NULL,
  memory_b_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  note TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(scope_id, memory_a_id, memory_b_id)
);
CREATE TABLE IF NOT EXISTS h416_event_groups (
  id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL,
  label TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS h416_event_members (
  group_id TEXT NOT NULL,
  memory_id TEXT NOT NULL,
  perspective TEXT,
  added_by TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY(group_id,memory_id)
);
CREATE INDEX IF NOT EXISTS idx_h416_event_members_memory ON h416_event_members(memory_id);
CREATE TABLE IF NOT EXISTS h416_providers (
  workspace_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  readable INTEGER NOT NULL DEFAULT 0,
  writable INTEGER NOT NULL DEFAULT 0,
  authorized INTEGER NOT NULL DEFAULT 0,
  copy_at TEXT,
  uncovered_scope TEXT,
  note TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id, provider_id)
);
CREATE TABLE IF NOT EXISTS h416_provider_primary (
  workspace_id TEXT PRIMARY KEY,
  read_provider TEXT,
  write_provider TEXT,
  since TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS h416_takeover_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  action TEXT NOT NULL,
  from_provider TEXT,
  to_provider TEXT,
  authorization_id TEXT,
  actor TEXT NOT NULL,
  h_only_json TEXT NOT NULL DEFAULT '[]',
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS h416_takeover_baseline (
  workspace_id TEXT NOT NULL,
  memory_id TEXT NOT NULL,
  takeover_event_id TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  captured_by TEXT NOT NULL,
  PRIMARY KEY (workspace_id, memory_id)
);
CREATE INDEX IF NOT EXISTS idx_h416_takeover_baseline_event ON h416_takeover_baseline(workspace_id, takeover_event_id);
CREATE TABLE IF NOT EXISTS h416_takeover_deleted (
  workspace_id TEXT NOT NULL,
  memory_id TEXT NOT NULL,
  takeover_event_id TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, memory_id)
);
CREATE INDEX IF NOT EXISTS idx_h416_takeover_deleted_event ON h416_takeover_deleted(workspace_id, takeover_event_id);
CREATE TABLE IF NOT EXISTS h416_preauth (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_provider TEXT NOT NULL,
  expires_at TEXT,
  issued_by TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  note TEXT
);
CREATE TABLE IF NOT EXISTS h416_context_audit (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  session_id TEXT,
  workspace_id TEXT,
  query_hash TEXT,
  purpose TEXT,
  memory_ids_json TEXT NOT NULL DEFAULT '[]',
  grant_ids_json TEXT NOT NULL DEFAULT '[]',
  chars INTEGER NOT NULL DEFAULT 0,
  outcome TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS h416_usage (
  memory_id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL,
  last_recalled_at TEXT,
  recall_count INTEGER NOT NULL DEFAULT 0,
  last_mode TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS h416_archive_imports (
  id TEXT PRIMARY KEY,
  scope_id TEXT,
  archive_id TEXT NOT NULL,
  archive_sha256 TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  counts_json TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0
);
-- 4.19: additive per-individual ownership. Existing rows without an ownership
-- row stay unassigned for explicit owner review; nothing is backfilled.
CREATE TABLE IF NOT EXISTS h419_memory_ownership (
  memory_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  source_conversation_json TEXT,
  source_audience_json TEXT,
  assigned_at TEXT NOT NULL,
  assigned_by TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_h419_ownership_owner ON h419_memory_ownership(workspace_id, owner_id);
CREATE TABLE IF NOT EXISTS h419_grant_binding (
  grant_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  channel_key TEXT NOT NULL,
  channel_id TEXT,
  channel_revision INTEGER NOT NULL,
  bound_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_h419_grant_binding_owner ON h419_grant_binding(workspace_id, owner_id);
-- 4.20 W2: additive quarantine for ownership that could not be verified
-- against an owner-confirmed target environment. These rows never grant
-- access: H's ownership gate only reads h419_memory_ownership, and this table
-- is not part of any export or the below-4.19 storage-version barrier.
CREATE TABLE IF NOT EXISTS h419_ownership_preserved (
  memory_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  source_conversation_json TEXT,
  source_audience_json TEXT,
  assigned_at TEXT NOT NULL,
  assigned_by TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'preserved-unverified',
  resolution_code TEXT NOT NULL,
  archive_id TEXT,
  archive_sha256 TEXT,
  target_environment_id TEXT,
  preserved_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_h419_ownership_preserved_ws ON h419_ownership_preserved(workspace_id, owner_id);
`;

export function ensureHMemory416Schema(db) {
  db.exec(DDL_416);
  const statement = db.prepare('INSERT OR IGNORE INTO meta(key,value) VALUES (?,?)');
  statement.run('h416_schema_version', String(H416_SCHEMA_VERSION));
  return { ok: true, schemaVersion: H416_SCHEMA_VERSION };
}

/** Remove every extension row that contains or identifies a deleted memory. */
export function purgeHMemory416ForMemory(db, memoryId, deletedAt = new Date().toISOString()) {
  const baseline = db.prepare('SELECT workspace_id,takeover_event_id FROM h416_takeover_baseline WHERE memory_id=?').get(memoryId);
  if (baseline) {
    // Keep only the opaque deletion identifier against the takeover baseline.
    // No text, excerpt, subject/person or source locator is retained here.
    db.prepare(`INSERT OR REPLACE INTO h416_takeover_deleted(workspace_id,memory_id,takeover_event_id,deleted_at)
      VALUES (?,?,?,?)`).run(baseline.workspace_id, memoryId, baseline.takeover_event_id, deletedAt);
  }
  db.prepare('DELETE FROM h416_memory_meta WHERE memory_id=?').run(memoryId);
  db.prepare('DELETE FROM h416_times WHERE memory_id=?').run(memoryId);
  db.prepare('DELETE FROM h416_weights WHERE memory_id=?').run(memoryId);
  db.prepare('DELETE FROM h416_usage WHERE memory_id=?').run(memoryId);
  db.prepare('DELETE FROM h416_legacy_meta WHERE memory_id=?').run(memoryId);
  db.prepare('DELETE FROM h416_events WHERE memory_id=?').run(memoryId);
  db.prepare('DELETE FROM h416_event_members WHERE memory_id=?').run(memoryId);
  db.prepare('DELETE FROM h416_understandings WHERE target_memory_id=? OR basis_json LIKE ?').run(memoryId, `%"${memoryId}"%`);
  db.prepare('DELETE FROM h416_conflicts WHERE memory_a_id=? OR memory_b_id=?').run(memoryId, memoryId);
  db.prepare('DELETE FROM h416_takeover_baseline WHERE memory_id=?').run(memoryId);
  db.prepare('DELETE FROM h419_memory_ownership WHERE memory_id=?').run(memoryId);
  db.prepare('DELETE FROM h419_ownership_preserved WHERE memory_id=?').run(memoryId);
}
