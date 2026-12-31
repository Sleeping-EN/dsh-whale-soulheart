import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const WS = 'ws_w2_blank_init';
const WS_OTHER = 'ws_w2_blank_init_other';
const T0 = Date.parse('2026-12-31T10:00:00.000Z');
const PREVIEW_TTL_MS = 10 * 60 * 1000;
const OWNER = { workspaceId: WS, sessionId: 'session-owner', contextAudience: 'owner' };
const OWNER_OTHER = { workspaceId: WS_OTHER, sessionId: 'session-owner-other', contextAudience: 'owner' };

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-w2-blank-init-${label}-`)); }
function makeService(t, label = 'main', clock = { t: T0 }) {
  const root = mkroot(label);
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  t.after(() => {
    try { service.close(); } catch { /* ignore */ }
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best effort */ }
  });
  return { root, service, h: service.h416, clock };
}
const iso = (ms) => new Date(ms).toISOString();

function wholeDb(service) {
  const db = service.store.db;
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()
    .map((row) => row.name)
    .filter((name) => !name.startsWith('memory_fts_'));
  const out = {};
  for (const name of tables) out[name] = db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all();
  return out;
}
function dbJson(service) { return JSON.stringify(wholeDb(service)); }

function wsState(service, workspaceId) {
  const db = service.store.db;
  return {
    primary: db.prepare('SELECT * FROM h416_provider_primary WHERE workspace_id=? ORDER BY workspace_id').all(workspaceId),
    providers: db.prepare('SELECT * FROM h416_providers WHERE workspace_id=? ORDER BY provider_id').all(workspaceId),
    takeoverEvents: db.prepare('SELECT * FROM h416_takeover_events WHERE workspace_id=? ORDER BY at,id').all(workspaceId),
    events: db.prepare('SELECT * FROM h416_events WHERE workspace_id=? ORDER BY id').all(workspaceId),
    preauth: db.prepare('SELECT * FROM h416_preauth WHERE workspace_id=? ORDER BY id').all(workspaceId),
    policy: db.prepare('SELECT * FROM h416_policy WHERE workspace_id=? ORDER BY workspace_id').all(workspaceId),
    memories: db.prepare('SELECT id,content,status,origin_kind,archived_at FROM memories WHERE scope_id=? ORDER BY id').all(workspaceId),
    sources: db.prepare('SELECT id,scope_id,content_hash FROM sources WHERE scope_id=? ORDER BY id').all(workspaceId),
    grants: db.prepare('SELECT * FROM grants WHERE scope_id=? ORDER BY id').all(workspaceId),
    tombstones: db.prepare('SELECT * FROM tombstones WHERE scope_id=? ORDER BY id').all(workspaceId),
    legacyBatches: db.prepare('SELECT * FROM legacy_batches WHERE workspace_id=? ORDER BY id').all(workspaceId),
    ownership: db.prepare('SELECT * FROM h419_memory_ownership WHERE workspace_id=? ORDER BY memory_id').all(workspaceId),
    ownershipPreserved: db.prepare('SELECT * FROM h419_ownership_preserved WHERE workspace_id=? ORDER BY memory_id').all(workspaceId),
    grantBindings: db.prepare('SELECT * FROM h419_grant_binding WHERE workspace_id=? ORDER BY grant_id').all(workspaceId),
    audit: db.prepare('SELECT id,at,actor,action,object_id,scope_id,before_hash,after_hash FROM audit_events WHERE scope_id=? ORDER BY id').all(workspaceId),
  };
}

function addUsableMemory(service, scope = OWNER, content = '合成 W2 空白初始化 可用副本 海盐气泡') {
  const created = service.addCandidate(scope, { content, audience: ['owner'] });
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(service.confirm(scope, created.memoryId).ok, true);
  return created.memoryId;
}
function addGrant(service, scope = OWNER, subjectId = 'agent:session-1') {
  const grant = service.grant(scope, { subjectId, actions: ['read'], purposes: ['w2-blank-init'] });
  assert.equal(grant.ok, true, JSON.stringify(grant));
  return grant.grantId;
}

function expectNotFresh(service, h, label, expectedReasons, scope = OWNER) {
  const before = dbJson(service);
  const facts = h.blankInitFacts(scope);
  assert.equal(facts.ok, true, `${label}: ${JSON.stringify(facts)}`);
  assert.equal(facts.fresh, false, `${label}: must not be fresh`);
  for (const reason of expectedReasons) {
    assert.ok(facts.blockedReasons.includes(reason), `${label}: missing reason ${reason} in ${JSON.stringify(facts.blockedReasons)}`);
  }
  const preview = h.blankInitPreview(scope);
  assert.equal(preview.ok, false, `${label}: preview must be rejected`);
  if (facts.alreadyH) {
    assert.equal(preview.code, 'already-h-primary', `${label}: ${JSON.stringify(preview)}`);
    assert.equal(preview.fresh, false, label);
    assert.equal(preview.alreadyH, true, label);
  } else {
    assert.equal(preview.code, 'blank-init-not-fresh', `${label}: ${JSON.stringify(preview)}`);
    assert.equal(preview.fresh, false, label);
    assert.equal(preview.alreadyH, false, label);
    assert.ok(Array.isArray(preview.nextActions), label);
    assert.ok(preview.nextActions.includes('verify-ownership'), label);
    assert.ok(preview.nextActions.includes('explicit-primary-select'), label);
    for (const reason of expectedReasons) assert.ok(preview.reasons.includes(reason), `${label}: preview reasons ${JSON.stringify(preview.reasons)}`);
    assert.equal(typeof preview.note, 'string', label);
  }
  assert.equal(dbJson(service), before, `${label}: rejected preview must write nothing`);
  return facts;
}

test('W2 blank-init: fresh empty workspace previews/cancels with zero writes and applies only primary + blank-init event + audit, persisting across reopen', (t) => {
  const clock = { t: T0 };
  const { service, h } = makeService(t, 'fresh', clock);
  const baseline = dbJson(service);

  // Read-only facts and status never write. Freshness is proven by every probe,
  // not by usableCopies===0.
  const facts = h.blankInitFacts(OWNER);
  assert.equal(facts.ok, true, JSON.stringify(facts));
  assert.equal(facts.workspaceId, WS);
  assert.equal(facts.fresh, true);
  assert.deepEqual(facts.blockedReasons, []);
  assert.equal(facts.usableCopies, 0);
  assert.equal(facts.alreadyH, false);
  for (const [key, count] of Object.entries(facts.probes)) {
    assert.equal(count, 0, `probe ${key} must be 0 on a fresh workspace`);
  }
  for (const key of ['primary', 'providers', 'memories', 'sources', 'grants', 'tombstones', 'legacyBatches', 'legacyItems',
    'events', 'takeoverEvents', 'preauth', 'archiveImports', 'legacyMeta', 'ownership', 'ownershipPreserved',
    'grantBindings', 'policyConfigured', 'contextAudit', 'usage']) {
    assert.ok(Object.hasOwn(facts.probes, key), `required freshness probe ${key}`);
  }
  assert.equal(dbJson(service), baseline, 'blankInitFacts is read-only');
  const status0 = h.providerStatus(OWNER);
  assert.equal(status0.ok, true, JSON.stringify(status0));
  assert.equal(status0.primaryUndecided, true);
  assert.equal(status0.blankInitAvailable, true);
  assert.deepEqual(status0.blankInitBlockedReasons, []);
  assert.equal(status0.blankInitProbes.memories, 0);
  assert.equal(status0.blankInitProbes.primary, 0);
  assert.equal(dbJson(service), baseline, 'providerStatus is read-only');

  const preview = h.blankInitPreview(OWNER);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.previewOnly, true);
  assert.equal(preview.wrote, false);
  assert.equal(preview.workspaceId, WS);
  assert.equal(preview.fresh, true);
  assert.equal(preview.alreadyH, false);
  assert.equal(preview.usableCopies, 0);
  assert.ok(preview.previewId.startsWith('bip_'));
  assert.ok(preview.confirmationToken.length >= 20);
  assert.equal(preview.expiresAtUtcMs, clock.t + PREVIEW_TTL_MS);
  assert.deepEqual(preview.primaryBefore, { read: null, write: null, since: null });
  for (const count of Object.values(preview.probes)) assert.equal(count, 0);
  assert.deepEqual(preview.effects, {
    primaryRead: 'soulheart', primaryWrite: 'soulheart', memoriesCreated: 0, grantsCreated: 0,
    contextInjectionEnabled: false, injectionEnabled: false, dataMigrated: false, oldProviderDisabled: false,
  });
  assert.equal(preview.noDataMigration, true);
  assert.equal(preview.noAutomaticDisable, true);
  assert.equal(preview.selectionGrantsNoAuthorization, true);
  assert.equal(preview.grantsChanged, false);
  assert.equal(preview.externalInjectionObservable, false);
  assert.equal(preview.globalDeduplicationGuaranteed, false);
  assert.equal(preview.externalDetectorAvailable, false);
  assert.equal(preview.stateSource, 'owner-manual-declaration');
  assert.equal(typeof preview.note, 'string');
  assert.equal(dbJson(service), baseline, 'blankInitPreview writes nothing');

  // Cancel writes nothing and consumes the preview.
  const cancelled = h.cancelBlankInitPreview(OWNER, preview.previewId);
  assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
  assert.deepEqual(cancelled, { ok: true, previewId: preview.previewId, cancelled: true, wrote: false });
  assert.equal(dbJson(service), baseline, 'cancel writes nothing');
  const afterCancel = h.blankInitApply(OWNER, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(afterCancel.ok, false);
  assert.equal(afterCancel.code, 'preview-not-found');
  assert.equal(dbJson(service), baseline);

  // Missing confirm / wrong token keep the preview usable and write nothing.
  const preview2 = h.blankInitPreview(OWNER);
  assert.equal(preview2.ok, true, JSON.stringify(preview2));
  const noConfirm = h.blankInitApply(OWNER, { previewId: preview2.previewId, confirmationToken: preview2.confirmationToken });
  assert.equal(noConfirm.ok, false);
  assert.equal(noConfirm.code, 'confirmation-required');
  assert.equal(dbJson(service), baseline);
  const wrongToken = h.blankInitApply(OWNER, {
    previewId: preview2.previewId, confirmationToken: 'wrong-token', confirm: true,
  });
  assert.equal(wrongToken.ok, false);
  assert.equal(wrongToken.code, 'confirmation-token-invalid');
  assert.equal(dbJson(service), baseline);
  // Expiry writes nothing and consumes the preview.
  clock.t += PREVIEW_TTL_MS + 1000;
  const expired = h.blankInitApply(OWNER, {
    previewId: preview2.previewId, confirmationToken: preview2.confirmationToken, confirm: true,
  });
  assert.equal(expired.ok, false);
  assert.equal(expired.code, 'preview-expired');
  assert.equal(dbJson(service), baseline);
  const afterExpired = h.blankInitApply(OWNER, {
    previewId: preview2.previewId, confirmationToken: preview2.confirmationToken, confirm: true,
  });
  assert.equal(afterExpired.code, 'preview-not-found');
  assert.equal(dbJson(service), baseline);

  // Successful apply.
  const preview3 = h.blankInitPreview(OWNER);
  assert.equal(preview3.ok, true, JSON.stringify(preview3));
  assert.equal(dbJson(service), baseline, 'preview before apply still writes nothing');
  const applied = h.blankInitApply(OWNER, {
    previewId: preview3.previewId, confirmationToken: preview3.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.previewOnly, false);
  assert.equal(applied.wrote, true);
  assert.equal(applied.providerId, 'soulheart');
  assert.equal(typeof applied.eventId, 'string');
  assert.equal(applied.selectionEventId, applied.eventId);
  assert.equal(applied.primaryRead, 'soulheart');
  assert.equal(applied.primaryWrite, 'soulheart');
  assert.equal(applied.before.primaryRead, null);
  assert.equal(applied.before.primaryWrite, null);
  assert.equal(applied.before.primarySince, null);
  assert.equal(applied.before.primarySelection.state, 'undecided');
  assert.equal(applied.after.primaryRead, 'soulheart');
  assert.equal(applied.after.primaryWrite, 'soulheart');
  assert.equal(applied.after.primarySelection.state, 'explicit');
  assert.equal(applied.after.primarySelection.source, 'blank-init');
  assert.equal(applied.after.primarySelection.sourceEventId, applied.eventId);
  assert.equal(applied.readback.primaryRead, 'soulheart');
  assert.equal(applied.readback.primaryWrite, 'soulheart');
  assert.equal(applied.readback.primarySelection.state, 'explicit');
  assert.equal(applied.readback.primarySelection.source, 'blank-init');
  assert.equal(applied.initialization, 'blank-h');
  assert.equal(applied.usableCopies, 0);
  assert.equal(applied.memoriesCreated, 0);
  assert.equal(applied.grantsCreated, 0);
  assert.equal(applied.grantsChanged, false);
  assert.equal(applied.contextInjectionEnabled, false);
  assert.equal(applied.injectionEnabled, false);
  assert.equal(applied.dataMigrated, false);
  assert.equal(applied.noDataMigration, true);
  assert.equal(applied.oldProviderDisabled, false);
  assert.equal(applied.noAutomaticDisable, true);
  assert.equal(applied.selectionGrantsNoAuthorization, true);
  assert.equal(applied.globalDeduplicationGuaranteed, false);
  assert.equal(applied.externalInjectionObservable, false);
  assert.equal(applied.externalDetectorAvailable, false);
  assert.equal(applied.stateSource, 'owner-manual-declaration');

  // The whole database diff after a successful apply: only the primary pointer,
  // the explicit selection event and the audit row changed.
  const baselineState = JSON.parse(baseline);
  const appliedState = wholeDb(service);
  const changedTables = Object.keys(appliedState)
    .filter((name) => JSON.stringify(appliedState[name]) !== JSON.stringify(baselineState[name])).sort();
  assert.deepEqual(changedTables, ['audit_events', 'h416_provider_primary', 'h416_takeover_events'],
    'blank-init writes only primary + takeover event + audit');

  const db = service.store.db;
  const primaryRows = db.prepare('SELECT * FROM h416_provider_primary WHERE workspace_id=?').all(WS);
  assert.equal(primaryRows.length, 1);
  assert.equal(primaryRows[0].read_provider, 'soulheart');
  assert.equal(primaryRows[0].write_provider, 'soulheart');
  assert.equal(primaryRows[0].updated_by, WS);
  assert.equal(primaryRows[0].since, applied.after.primarySince);
  const takeoverRows = db.prepare('SELECT * FROM h416_takeover_events WHERE workspace_id=?').all(WS);
  assert.equal(takeoverRows.length, 1);
  assert.equal(takeoverRows[0].id, applied.eventId);
  assert.equal(takeoverRows[0].action, 'blank-init');
  assert.equal(takeoverRows[0].from_provider, null);
  assert.equal(takeoverRows[0].to_provider, 'soulheart');
  assert.equal(takeoverRows[0].authorization_id, null);
  assert.equal(takeoverRows[0].actor, WS);
  assert.equal(takeoverRows[0].h_only_json, '[]');
  assert.equal(takeoverRows[0].at, primaryRows[0].since);
  const auditRows = db.prepare("SELECT * FROM audit_events WHERE scope_id=? AND action='h416.blank-init'").all(WS);
  assert.equal(auditRows.length, 1);
  assert.equal(auditRows[0].object_id, applied.eventId);
  assert.equal(auditRows[0].actor, WS);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM h416_providers').get().n, 0, 'blank-init writes no provider row');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM grants').get().n, 0, 'blank-init grants nothing');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM h416_policy').get().n, 0, 'blank-init configures no policy/injection');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 0, 'blank-init creates/forges no memory');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sources').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tombstones').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM h419_memory_ownership').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM h419_grant_binding').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM h419_ownership_preserved').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM h416_takeover_baseline').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM h416_events').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM legacy_batches').get().n, 0);
  const policyAfter = h.policy(WS);
  assert.equal(policyAfter.contextEnabled, false);
  assert.equal(policyAfter.autoMemoryEnabled, false);
  assert.equal(policyAfter.discoveryEnabled, false);
  assert.equal(policyAfter.revision, 0);

  const afterFacts = h.blankInitFacts(OWNER);
  assert.equal(afterFacts.fresh, false);
  assert.equal(afterFacts.alreadyH, true);
  assert.equal(afterFacts.probes.primary, 1);
  assert.equal(afterFacts.probes.takeoverEvents, 1);
  assert.equal(afterFacts.probes.auditEvents, 1);
  for (const key of ['providers', 'memories', 'sources', 'grants', 'tombstones', 'legacyBatches', 'legacyItems', 'events',
    'preauth', 'ownership', 'ownershipPreserved', 'grantBindings', 'policyConfigured', 'contextAudit', 'usage']) {
    assert.equal(afterFacts.probes[key], 0, `probe ${key} must stay zero after blank-init`);
  }
  const statusAfter = h.providerStatus(OWNER);
  assert.equal(statusAfter.primaryRead, 'soulheart');
  assert.equal(statusAfter.primaryWrite, 'soulheart');
  assert.equal(statusAfter.primarySelection.state, 'explicit');
  assert.equal(statusAfter.primarySelection.source, 'blank-init');
  assert.equal(statusAfter.primarySelection.needsConfirmation, false);
  assert.equal(statusAfter.primaryUndecided, false);
  assert.equal(statusAfter.blankInitAvailable, false);
  assert.ok(statusAfter.blankInitBlockedReasons.includes('primary-selected'));
  assert.equal(statusAfter.blankInitProbes.primary, 1);
  assert.equal(statusAfter.usableCopies, 0);
  assert.equal(statusAfter.hContextInjectionEnabled, false);
  assert.equal(statusAfter.externalDetectorAvailable, false);
  assert.equal(statusAfter.stateSource, 'owner-manual-declaration');

  // Replay is rejected with zero additional writes.
  const afterApplyJson = dbJson(service);
  const replay = h.blankInitApply(OWNER, {
    previewId: preview3.previewId, confirmationToken: preview3.confirmationToken, confirm: true,
  });
  assert.equal(replay.ok, false);
  assert.equal(replay.code, 'preview-not-found');
  assert.equal(dbJson(service), afterApplyJson, 'replay writes nothing');

  // Persisted after close/reopen.
  const rootDir = path.dirname(service.store.dbPath);
  service.close();
  const reopened = createHMemoryService({ dataDir: rootDir, now: () => clock.t });
  const restarted = reopened.h416.providerStatus(OWNER);
  assert.equal(restarted.primaryRead, 'soulheart');
  assert.equal(restarted.primaryWrite, 'soulheart');
  assert.equal(restarted.primarySelection.state, 'explicit');
  assert.equal(restarted.primarySelection.source, 'blank-init');
  assert.equal(restarted.blankInitAvailable, false);
  assert.ok(restarted.blankInitBlockedReasons.includes('primary-selected'));
  const restartedFacts = reopened.h416.blankInitFacts(OWNER);
  assert.equal(restartedFacts.fresh, false);
  assert.equal(restartedFacts.alreadyH, true);
  const restartedPreview = reopened.h416.blankInitPreview(OWNER);
  assert.equal(restartedPreview.ok, false);
  assert.equal(restartedPreview.code, 'already-h-primary');
  assert.equal(reopened.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='blank-init'").get(WS).n, 1);
  assert.equal(reopened.store.db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE scope_id=? AND action='h416.blank-init'").get(WS).n, 1);
  assert.equal(reopened.store.db.prepare('SELECT COUNT(*) AS n FROM h416_providers').get().n, 0);
  assert.equal(reopened.store.db.prepare('SELECT COUNT(*) AS n FROM grants').get().n, 0);
  assert.equal(reopened.store.db.prepare('SELECT COUNT(*) AS n FROM h416_policy').get().n, 0);
  assert.equal(reopened.store.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 0);
  reopened.close();
});

function insertPrimary(service, providerId) {
  service.store.db.prepare('INSERT INTO h416_provider_primary(workspace_id,read_provider,write_provider,since,updated_by) VALUES (?,?,?,?,?)')
    .run(WS, providerId, providerId, iso(T0), WS);
}
function insertSoulheartProviderRow(service) {
  service.store.db.prepare(`INSERT INTO h416_providers(workspace_id,provider_id,kind,status,readable,writable,authorized,copy_at,uncovered_scope,note,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(WS, 'soulheart', 'local', 'standby', 0, 0, 0, null, null, 'seed local row', iso(T0));
}
function insertLegacyBatch(service) {
  const db = service.store.db;
  db.prepare(`INSERT INTO legacy_batches(id,workspace_id,source_library_id,adapter_id,policy_version,file_digest,target_audience,status,imported_count,skipped_count,plan_json,created_at,applied_at,undone_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('lb-w2', WS, 'w2-lib', 'w2-adapter', 1, 'digest-w2', '["owner"]', 'applied', 0, 0, null, iso(T0), iso(T0), null);
  db.prepare(`INSERT INTO legacy_items(batch_id,memory_id,source_id,external_id,source_library_id,content_hash,external_kind,external_metadata,action,created_at,undone_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run('lb-w2', null, null, 'ext-w2', 'w2-lib', null, null, null, 'imported', iso(T0), null);
}
function insertH416Event(service) {
  service.store.db.prepare(`INSERT INTO h416_events(id,workspace_id,event_id,kind,memory_id,actor,data_json,created_at)
    VALUES (?,?,?,?,?,?,?,?)`).run('he4_w2_seed', WS, 'w2:event:seed', 'provider-auto-primary', null, WS, '{}', iso(T0));
}
function insertTakeoverEvent(service) {
  service.store.db.prepare(`INSERT INTO h416_takeover_events(id,workspace_id,action,from_provider,to_provider,authorization_id,actor,h_only_json,at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run('hte_w2_seed', WS, 'takeover', 'dsh-memory-engine', 'soulheart', null, WS, '[]', iso(T0));
}
function insertPreauth(service) {
  service.store.db.prepare(`INSERT INTO h416_preauth(id,workspace_id,action,target_provider,expires_at,issued_by,issued_at,status,note)
    VALUES (?,?,?,?,?,?,?,?,?)`).run('hpa_w2_seed', WS, 'takeover-on-offline', 'soulheart', null, WS, iso(T0), 'active', 'seed');
}
function insertRevokedGrant(service) {
  service.store.db.prepare(`INSERT INTO grants(id,scope_id,subject_kind,subject_id,actions,purposes,status,epoch,issued_at,expires_at,revoked_at,issued_by,note)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('g-w2-revoked', WS, 'agent', 'agent:session-revoked', '["read"]', '["w2-blank-init"]',
    'revoked', 1, iso(T0), null, iso(T0), WS, 'seed revoked grant');
}
function insertTombstone(service) {
  service.store.db.prepare(`INSERT INTO tombstones(kind,object_id,scope_id,content_hash,deleted_at,reason,meta_json)
    VALUES (?,?,?,?,?,?,?)`).run('memory', 'mem-w2-deleted', WS, null, iso(T0), 'seed tombstone', null);
}
function insertContextAudit(service) {
  service.store.db.prepare(`INSERT INTO h416_context_audit(id,at,session_id,workspace_id,query_hash,purpose,memory_ids_json,grant_ids_json,chars,outcome)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run('hca_w2_seed', iso(T0), 'session-owner', WS, null, 'w2-blank-init', '[]', '[]', 0, 'none');
}
function insertUsage(service) {
  service.store.db.prepare(`INSERT INTO h416_usage(memory_id,scope_id,last_recalled_at,recall_count,last_mode,updated_at)
    VALUES (?,?,?,?,?,?)`).run('mem-w2-usage', WS, null, 1, null, iso(T0));
}
function insertOwnership(service) {
  service.store.db.prepare(`INSERT INTO h419_memory_ownership(memory_id,workspace_id,owner_id,source_conversation_json,source_audience_json,assigned_at,assigned_by)
    VALUES (?,?,?,?,?,?,?)`).run('mem-w2-own', WS, 'fish_w2', null, null, iso(T0), WS);
}
function insertPreservedOwnership(service) {
  service.store.db.prepare(`INSERT INTO h419_ownership_preserved(memory_id,workspace_id,owner_id,source_conversation_json,source_audience_json,assigned_at,assigned_by,state,resolution_code,archive_id,archive_sha256,target_environment_id,preserved_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('mem-w2-preserved', WS, 'fish_w2', null, null, iso(T0), WS,
    'preserved-unverified', 'unverified-owner', null, null, null, iso(T0));
}
function insertGrantBinding(service) {
  service.store.db.prepare(`INSERT INTO h419_grant_binding(grant_id,workspace_id,owner_id,session_id,channel_key,channel_id,channel_revision,bound_at)
    VALUES (?,?,?,?,?,?,?,?)`).run('g-w2-bind', WS, 'fish_w2', 'session-owner', `${WS}|session-owner`, null, 1, iso(T0));
}
function insertSource(service) {
  service.store.db.prepare(`INSERT INTO sources(id,source_kind,source_module,source_ref,captured_at,occurred_at,content,content_hash,sensitivity,scope_id,grant_id,revoked_at,created_by,created_at,purged_at,idempotency_key)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('src-w2', 'conversation', 'h-autonomy', 'ref-w2', iso(T0), null, '合成来源',
    'hash-w2', 'normal', WS, null, null, WS, iso(T0), null, null);
}
function insertReferenceSource(service) {
  service.store.db.prepare(`INSERT INTO reference_sources(id,scope_id,title,locator,digest,note,status,created_by,created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run('ref-w2', WS, '合成引用来源', null, null, null, 'reserved', WS, iso(T0));
}
function insertLegacyMeta(service) {
  service.store.db.prepare(`INSERT INTO h416_legacy_meta(id,scope_id,memory_id,batch_id,memory_source_id,source_library_id,external_id,adapter_version,raw_record_json,unknown_fields_json,origin_json,source_version,unsupported_json,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('hlm-w2', WS, null, 'lb-w2', null, 'w2-lib', 'ext-w2', '1', '{}', '[]', null, null, '[]', iso(T0));
}
function insertArchiveImport(service) {
  service.store.db.prepare(`INSERT INTO h416_archive_imports(id,scope_id,archive_id,archive_sha256,imported_at,counts_json,verified)
    VALUES (?,?,?,?,?,?,?)`).run('hai-w2', WS, 'archive-w2', 'sha-w2', iso(T0), '{}', 1);
}
function insertPerson(service) {
  service.store.db.prepare(`INSERT INTO persons(id,workspace_id,kind,status,merged_into_id,created_at,updated_at,created_by)
    VALUES (?,?,?,?,?,?,?,?)`).run('person-w2', WS, 'user', 'active', null, iso(T0), iso(T0), WS);
}
function insertAuthorityBinding(service) {
  service.store.db.prepare(`INSERT INTO authority_bindings(workspace_id,subject_kind,subject_id,category,source,status,selected_by,selected_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(WS, 'fish', 'fish_w2', 'memory', 'owner', 'active', WS, iso(T0), iso(T0));
}
function insertAuditEvent(service) {
  service.store.db.prepare(`INSERT INTO audit_events(at,actor,action,object_id,grant_id,scope_id,reason,before_hash,after_hash)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(iso(T0), WS, 'h416.policy-updated', 'seed', null, WS, 'seed', null, null);
}
function insertConfirmation(service) {
  service.store.db.prepare(`INSERT INTO confirmations(id,proposal_id,decision,decided_by,scope_id,reason,decided_at)
    VALUES (?,?,?,?,?,?,?)`).run('conf-w2', 'prop-w2', 'confirm', WS, WS, null, iso(T0));
}

test('W2 blank-init counterexamples: any primary, memory, provider, legacy, grant, tombstone, policy, ownership or event history is never fresh and rejected previews write nothing', (t) => {
  const cases = [
    { label: 'candidate memory only', reasons: ['memory-data'], setup: (service) => {
      const created = service.addCandidate(OWNER, { content: '合成 W2 候选记忆 海盐', audience: ['owner'] });
      assert.equal(created.ok, true, JSON.stringify(created));
    }, check: (facts) => { assert.equal(facts.probes.memories, 1); assert.equal(facts.usableCopies, 0); } },
    { label: 'imported unowned memory', reasons: ['memory-data'], setup: (service) => {
      const created = service.addCandidate(OWNER, { content: '合成 W2 未归属导入记忆 海盐', audience: ['owner'], originKind: 'imported' });
      assert.equal(created.ok, true, JSON.stringify(created));
    }, check: (facts) => { assert.equal(facts.probes.memories, 1); assert.equal(facts.alreadyH, false); } },
    { label: 'archived memory', reasons: ['memory-data'], setup: (service) => {
      const created = service.addCandidate(OWNER, { content: '合成 W2 归档记忆 海盐', audience: ['owner'] });
      assert.equal(created.ok, true, JSON.stringify(created));
      assert.equal(service.confirm(OWNER, created.memoryId).ok, true);
      assert.equal(service.archive(OWNER, created.memoryId, true).ok, true);
    }, check: (facts) => { assert.equal(facts.probes.memories, 1); } },
    { label: 'zero usable copies with memory grant and session binding', reasons: ['memory-data', 'grants', 'grant-bindings'], setup: (service) => {
      const created = service.addCandidate(OWNER, { content: '合成 W2 无副本记忆 海盐', audience: ['owner'] });
      assert.equal(created.ok, true, JSON.stringify(created));
      addGrant(service);
      insertGrantBinding(service);
    }, check: (facts, service, h) => {
      assert.equal(facts.usableCopies, 0, 'usableCopies stays 0 in this case');
      assert.equal(h.usableCopies(WS).count, 0);
      assert.equal(facts.probes.memories, 1);
      assert.equal(facts.probes.grants, 1);
      assert.equal(facts.probes.grantBindings, 1);
      assert.equal(facts.fresh, false, 'usableCopies===0 must never be treated as fresh');
    } },
    { label: 'external provider declaration', reasons: ['external-provider-history'], setup: (service, h) => {
      const observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active',
        copyAt: iso(T0), uncoveredScope: '合成范围' });
      assert.equal(observed.ok, true, JSON.stringify(observed));
    }, check: (facts, service, h) => {
      assert.equal(h.providerStatus(OWNER).primaryWrite, null);
      assert.equal(facts.probes.providers, 1);
    } },
    { label: 'local provider row only', reasons: ['external-provider-history'], setup: (service) => {
      insertSoulheartProviderRow(service);
    }, check: (facts) => { assert.equal(facts.probes.providers, 1); } },
    { label: 'legacy batch and item', reasons: ['legacy-batches'], setup: (service) => {
      insertLegacyBatch(service);
    }, check: (facts) => { assert.equal(facts.probes.legacyBatches, 1); assert.equal(facts.probes.legacyItems, 1); } },
    { label: 'h416 event', reasons: ['h-events'], setup: (service) => { insertH416Event(service); },
      check: (facts) => { assert.equal(facts.probes.events, 1); } },
    { label: 'h416 takeover event', reasons: ['h-takeover-events'], setup: (service) => { insertTakeoverEvent(service); },
      check: (facts) => { assert.equal(facts.probes.takeoverEvents, 1); } },
    { label: 'h416 preauth', reasons: ['h-preauth'], setup: (service) => { insertPreauth(service); },
      check: (facts) => { assert.equal(facts.probes.preauth, 1); } },
    { label: 'active grant', reasons: ['grants'], setup: (service) => { addGrant(service); },
      check: (facts) => { assert.equal(facts.probes.grants, 1); } },
    { label: 'revoked grant still counts as history', reasons: ['grants'], setup: (service) => { insertRevokedGrant(service); },
      check: (facts) => { assert.equal(facts.probes.grants, 1); } },
    { label: 'tombstone', reasons: ['tombstones'], setup: (service) => { insertTombstone(service); },
      check: (facts) => { assert.equal(facts.probes.tombstones, 1); } },
    { label: 'policy row', reasons: ['policy-configured'], setup: (service, h) => {
      const policy = h.setPolicy(OWNER, { contextEnabled: true });
      assert.equal(policy.ok, true, JSON.stringify(policy));
    }, check: (facts) => {
      assert.equal(facts.probes.policyConfigured, 1);
      assert.ok(facts.blockedReasons.includes('audit-history'), 'the policy audit row is also history');
    } },
    { label: 'context audit and usage', reasons: ['context-audit', 'h-usage'], setup: (service) => {
      insertContextAudit(service); insertUsage(service);
    }, check: (facts) => { assert.equal(facts.probes.contextAudit, 1); assert.equal(facts.probes.usage, 1); } },
    { label: 'owned memory attribution row', reasons: ['ownership-history'], setup: (service) => { insertOwnership(service); },
      check: (facts) => { assert.equal(facts.probes.ownership, 1); } },
    { label: 'preserved ownership row', reasons: ['ownership-history'], setup: (service) => { insertPreservedOwnership(service); },
      check: (facts) => { assert.equal(facts.probes.ownershipPreserved, 1); } },
    { label: 'grant binding row', reasons: ['grant-bindings'], setup: (service) => { insertGrantBinding(service); },
      check: (facts) => { assert.equal(facts.probes.grantBindings, 1); } },
    { label: 'source row', reasons: ['memory-sources'], setup: (service) => { insertSource(service); },
      check: (facts) => { assert.equal(facts.probes.sources, 1); } },
    { label: 'reference source row', reasons: ['memory-sources'], setup: (service) => { insertReferenceSource(service); },
      check: (facts) => { assert.equal(facts.probes.referenceSources, 1); } },
    { label: 'legacy meta row', reasons: ['legacy-meta'], setup: (service) => { insertLegacyMeta(service); },
      check: (facts) => { assert.equal(facts.probes.legacyMeta, 1); } },
    { label: 'archive import row', reasons: ['archive-imports'], setup: (service) => { insertArchiveImport(service); },
      check: (facts) => { assert.equal(facts.probes.archiveImports, 1); } },
    { label: 'external primary row', reasons: ['primary-selected'], setup: (service) => { insertPrimary(service, 'dsh-memory-engine'); },
      check: (facts) => { assert.equal(facts.probes.primary, 1); assert.equal(facts.alreadyH, false); } },
    { label: 'H primary row', reasons: ['primary-selected'], setup: (service) => { insertPrimary(service, 'soulheart'); },
      check: (facts) => { assert.equal(facts.probes.primary, 1); assert.equal(facts.alreadyH, true); } },
    { label: 'identity person row', reasons: ['identity-history'], setup: (service) => { insertPerson(service); },
      check: (facts) => { assert.equal(facts.probes.persons, 1); } },
    { label: 'authority binding row', reasons: ['authority-config'], setup: (service) => { insertAuthorityBinding(service); },
      check: (facts) => { assert.equal(facts.probes.authorityBindings, 1); } },
    { label: 'audit event only', reasons: ['audit-history'], setup: (service) => { insertAuditEvent(service); },
      check: (facts) => { assert.equal(facts.probes.auditEvents, 1); } },
    { label: 'confirmation row', reasons: ['memory-data'], setup: (service) => { insertConfirmation(service); },
      check: (facts) => { assert.equal(facts.probes.confirmations, 1); } },
  ];
  for (const item of cases) {
    const clock = { t: T0 };
    const { service, h } = makeService(t, item.label.replace(/[^a-z0-9]+/gi, '-').slice(0, 24), clock);
    item.setup(service, h);
    const facts = expectNotFresh(service, h, item.label, item.reasons);
    if (item.check) item.check(facts, service, h);
    const status = h.providerStatus(OWNER);
    assert.equal(status.blankInitAvailable, false, `${item.label}: blankInitAvailable must be false`);
  }
});

test('W2 blank-init apply rejects any state change after preview with blank-init-state-changed-repreview-required and writes nothing', (t) => {
  const clock = { t: T0 };
  {
    const { service, h } = makeService(t, 'stale-memory', clock);
    const preview = h.blankInitPreview(OWNER);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const created = service.addCandidate(OWNER, { content: '合成 W2 预览后新增候选 海盐', audience: ['owner'] });
    assert.equal(created.ok, true, JSON.stringify(created));
    const before = dbJson(service);
    const stale = h.blankInitApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(stale.ok, false, JSON.stringify(stale));
    assert.equal(stale.code, 'blank-init-state-changed-repreview-required');
    assert.equal(stale.requiresRepreview, true);
    assert.equal(stale.current.fresh, false);
    assert.equal(stale.current.probes.memories, 1);
    assert.equal(stale.current.usableCopies, 0);
    assert.ok(stale.current.blockedReasons.includes('memory-data'));
    assert.equal(dbJson(service), before, 'a stale apply writes nothing');
    const replay = h.blankInitApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(replay.code, 'preview-not-found');
    assert.equal(dbJson(service), before);
  }
  {
    const { service, h } = makeService(t, 'stale-provider', clock);
    const preview = h.blankInitPreview(OWNER);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active', copyAt: iso(T0) });
    assert.equal(observed.ok, true, JSON.stringify(observed));
    const before = dbJson(service);
    const stale = h.blankInitApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(stale.ok, false, JSON.stringify(stale));
    assert.equal(stale.code, 'blank-init-state-changed-repreview-required');
    assert.equal(stale.current.fresh, false);
    assert.equal(stale.current.primaryWrite, null);
    assert.equal(stale.current.probes.providers, 1);
    assert.ok(stale.current.blockedReasons.includes('external-provider-history'));
    assert.equal(dbJson(service), before);
  }
  {
    const { service, h } = makeService(t, 'stale-primary', clock);
    const preview = h.blankInitPreview(OWNER);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    insertPrimary(service, 'dsh-memory-engine');
    const before = dbJson(service);
    const stale = h.blankInitApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(stale.ok, false, JSON.stringify(stale));
    assert.equal(stale.code, 'blank-init-state-changed-repreview-required');
    assert.equal(stale.current.fresh, false);
    assert.equal(stale.current.primaryWrite, 'dsh-memory-engine');
    assert.equal(stale.current.probes.primary, 1);
    assert.ok(stale.current.blockedReasons.includes('primary-selected'));
    assert.equal(dbJson(service), before, 'a primary inserted after preview is never overwritten');
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_takeover_events').get().n, 0);
  }
  {
    const { service, h } = makeService(t, 'stale-second-preview', clock);
    const first = h.blankInitPreview(OWNER);
    const second = h.blankInitPreview(OWNER);
    assert.equal(first.ok && second.ok, true);
    const applied = h.blankInitApply(OWNER, { previewId: first.previewId, confirmationToken: first.confirmationToken, confirm: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    const afterApply = dbJson(service);
    const stale = h.blankInitApply(OWNER, { previewId: second.previewId, confirmationToken: second.confirmationToken, confirm: true });
    assert.equal(stale.ok, false, JSON.stringify(stale));
    assert.equal(stale.code, 'blank-init-state-changed-repreview-required');
    assert.equal(stale.current.fresh, false);
    assert.equal(stale.current.primaryWrite, 'soulheart');
    assert.ok(stale.current.blockedReasons.includes('primary-selected'));
    assert.equal(dbJson(service), afterApply, 'the second stale preview writes nothing');
    assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='blank-init'").get(WS).n, 1);
  }
});

test('W2 external declarations never select a primary; fault takeover still needs explicit external primary + valid preauth + usable copy', (t) => {
  const clock = { t: T0 };
  // Declarations alone: provider row only, never a primary, and blank-init becomes unavailable (history).
  {
    const { service, h } = makeService(t, 'declarations', clock);
    for (const status of ['unknown', 'unavailable', 'active', 'restored', 'unavailable', 'active']) {
      const observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status,
        copyAt: iso(clock.t), uncoveredScope: '合成范围' });
      assert.equal(observed.ok, true, JSON.stringify(observed));
      assert.equal(observed.primaryWrite, null, `declaring ${status} must not select a primary`);
      assert.equal(observed.primaryRead, null);
      assert.equal(observed.autoPromotedPrimary, false);
      assert.equal(observed.observation.primaryWritten, false);
      assert.equal(observed.observation.primarySelected, false);
      assert.equal(h.providerStatus(OWNER).primaryUndecided, true);
      assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_provider_primary').get().n, 0);
    }
    const facts = h.blankInitFacts(OWNER);
    assert.equal(facts.fresh, false);
    assert.ok(facts.blockedReasons.includes('external-provider-history'));
    assert.equal(h.blankInitPreview(OWNER).code, 'blank-init-not-fresh');
    assert.equal(h.providerStatus(OWNER).blankInitAvailable, false);
  }
  // Preauth alone cannot take over without a primary or without usable copies.
  {
    const { service, h } = makeService(t, 'no-primary-preauth', clock);
    const preauth = h.preauthorizeTakeover(OWNER, { confirm: true });
    assert.equal(preauth.ok, true, JSON.stringify(preauth));
    const observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
    assert.equal(observed.ok, true, JSON.stringify(observed));
    assert.equal(observed.takeover.performed, false);
    assert.equal(observed.takeover.reason, 'no-primary-selected');
    assert.equal(observed.primaryWrite, null);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_takeover_events').get().n, 0);
  }
  {
    const { service, h } = makeService(t, 'no-copy-preauth', clock);
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
    const selectPreview = h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' });
    assert.equal(selectPreview.ok, true, JSON.stringify(selectPreview));
    const selected = h.primarySelectApply(OWNER, { previewId: selectPreview.previewId, confirmationToken: selectPreview.confirmationToken, confirm: true });
    assert.equal(selected.ok, true, JSON.stringify(selected));
    assert.equal(selected.primaryWrite, 'dsh-memory-engine');
    const preauth = h.preauthorizeTakeover(OWNER, { confirm: true });
    assert.equal(preauth.ok, true);
    const blocked = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
    assert.equal(blocked.takeover.performed, false);
    assert.equal(blocked.takeover.reason, 'no-usable-copy');
    assert.equal(blocked.primaryWrite, 'dsh-memory-engine');
    assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='takeover'").get(WS).n, 0);
    assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='blank-init'").get(WS).n, 0);
    assert.equal(h.blankInitFacts(OWNER).fresh, false);
  }
  // Full preauthorized fault takeover still uses the existing 'takeover' action, not blank-init.
  {
    const { service, h } = makeService(t, 'fault-takeover', clock);
    addUsableMemory(service, OWNER, '合成 W2 故障接管 可用副本 海盐气泡');
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active', copyAt: iso(clock.t), uncoveredScope: '合成范围' });
    const selectPreview = h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' });
    assert.equal(selectPreview.ok, true, JSON.stringify(selectPreview));
    const selected = h.primarySelectApply(OWNER, { previewId: selectPreview.previewId, confirmationToken: selectPreview.confirmationToken, confirm: true });
    assert.equal(selected.ok, true, JSON.stringify(selected));
    assert.equal(selected.primaryWrite, 'dsh-memory-engine');
    assert.equal(h.blankInitPreview(OWNER).code, 'blank-init-not-fresh');
    // No preauth -> no takeover.
    const noPreauth = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
    assert.equal(noPreauth.takeover.performed, false);
    assert.equal(noPreauth.takeover.reason, 'authorization-required');
    assert.equal(noPreauth.primaryWrite, 'dsh-memory-engine');
    // Expired preauth -> no takeover.
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    const expiring = h.preauthorizeTakeover(OWNER, { confirm: true, expiresAt: new Date(clock.t + 1000).toISOString() });
    assert.equal(expiring.ok, true, JSON.stringify(expiring));
    clock.t += 2000;
    const expiredObserved = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
    assert.equal(expiredObserved.takeover.performed, false, 'expired preauth cannot trigger takeover');
    assert.equal(expiredObserved.takeover.reason, 'authorization-required');
    assert.equal(expiredObserved.primaryWrite, 'dsh-memory-engine');
    // Valid explicit external primary + valid preauth + usable copy -> existing takeover path.
    h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    const preauth = h.preauthorizeTakeover(OWNER, { confirm: true, note: '合成一次性预授权' });
    assert.equal(preauth.ok, true, JSON.stringify(preauth));
    const observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
    assert.equal(observed.takeover.performed, true, JSON.stringify(observed));
    assert.equal(observed.takeover.authorizationId, preauth.authorizationId);
    assert.equal(observed.primaryWrite, 'soulheart');
    assert.equal(observed.autoPromotedPrimary, false);
    const statusAfter = h.providerStatus(OWNER);
    assert.equal(statusAfter.primarySelection.state, 'explicit');
    assert.equal(statusAfter.primarySelection.source, 'takeover');
    assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='takeover'").get(WS).n, 1);
    assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='blank-init'").get(WS).n, 0);
    assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE scope_id=? AND action='h416.blank-init'").get(WS).n, 0);
    assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE scope_id=? AND action='h416.provider-takeover'").get(WS).n, 1);
    const facts = h.blankInitFacts(OWNER);
    assert.equal(facts.fresh, false);
    assert.equal(facts.alreadyH, true);
    // Restoring the external provider never switches back automatically.
    const restoredObserved = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
    assert.equal(restoredObserved.primaryWrite, 'soulheart');
    assert.equal(restoredObserved.takeover, null);
  }
});

test('W2 existing usable H memory blocks blank-init while the existing explicit primary-select H path keeps working', (t) => {
  const clock = { t: T0 };
  const { service, h } = makeService(t, 'existing-h', clock);
  const memoryId = addUsableMemory(service);
  const grantId = addGrant(service);
  const baseline = dbJson(service);
  const facts = h.blankInitFacts(OWNER);
  assert.equal(facts.ok, true);
  assert.equal(facts.fresh, false);
  assert.ok(facts.blockedReasons.includes('memory-data'));
  assert.equal(facts.probes.memories, 1);
  assert.equal(facts.usableCopies, 1);
  assert.equal(facts.alreadyH, false);
  const rejected = h.blankInitPreview(OWNER);
  assert.equal(rejected.ok, false, JSON.stringify(rejected));
  assert.equal(rejected.code, 'blank-init-not-fresh');
  assert.equal(rejected.fresh, false);
  assert.ok(rejected.reasons.includes('memory-data'));
  assert.equal(rejected.usableCopies, 1);
  assert.equal(dbJson(service), baseline, 'rejected blank-init preview writes nothing');
  const statusBefore = h.providerStatus(OWNER);
  assert.equal(statusBefore.blankInitAvailable, false);
  assert.ok(statusBefore.blankInitBlockedReasons.includes('memory-data'));
  assert.equal(statusBefore.primaryWrite, null);

  // Existing explicit selection path still works unchanged.
  const preview = h.primarySelectPreview(OWNER, { providerId: 'soulheart' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.usableCopies, 1);
  assert.equal(dbJson(service), baseline, 'primary-select preview writes nothing');
  const applied = h.primarySelectApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.primaryWrite, 'soulheart');
  assert.equal(applied.primaryRead, 'soulheart');
  assert.equal(applied.after.primarySelection.state, 'explicit');
  assert.equal(applied.after.primarySelection.source, 'takeover');
  assert.equal(applied.grantsChanged, false);
  assert.equal(applied.dataMigrated, false);
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='takeover'").get(WS).n, 1);
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='blank-init'").get(WS).n, 0);
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE scope_id=? AND action='h416.blank-init'").get(WS).n, 0);
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE scope_id=? AND action='h416.provider-takeover'").get(WS).n, 1);
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM grants WHERE scope_id=?').get(WS).n, 1);
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM memories WHERE scope_id=?').get(WS).n, 1);
  const hRows = service.store.db.prepare("SELECT * FROM h416_providers WHERE workspace_id=? AND provider_id='soulheart'").all(WS);
  assert.equal(hRows.length, 1, 'the existing H takeover path still records its provider row');
  assert.equal(hRows[0].status, 'primary');
  const memory = service.store.memoryRow(memoryId);
  assert.equal(memory.status, 'active');
  const grantRow = service.store.grantRow(grantId);
  assert.equal(grantRow.status, 'active');

  // After the existing path selected H, blank-init reports already-h-primary.
  assert.equal(h.blankInitPreview(OWNER).code, 'already-h-primary');
  const statusAfter = h.providerStatus(OWNER);
  assert.equal(statusAfter.primaryWrite, 'soulheart');
  assert.equal(statusAfter.primarySelection.state, 'explicit');
  assert.equal(statusAfter.primarySelection.source, 'takeover');
  assert.equal(statusAfter.blankInitAvailable, false);
});

test('W2 blank-init freshness and writes are workspace-scoped: another workspace neither blocks this one nor is touched by its initialization', (t) => {
  const clock = { t: T0 };
  const { service, h } = makeService(t, 'multi-ws', clock);
  // Workspace B has memory, grant, policy and a provider declaration.
  addUsableMemory(service, OWNER_OTHER, '合成 W2 另一工作区 可用副本 海螺');
  addGrant(service, OWNER_OTHER, 'agent:session-b');
  assert.equal(h.setPolicy(OWNER_OTHER, { contextEnabled: true }).ok, true);
  assert.equal(h.observeProvider(OWNER_OTHER, { providerId: 'dsh-memory-engine', status: 'active' }).ok, true);
  const bBefore = JSON.stringify(wsState(service, WS_OTHER));

  const factsA = h.blankInitFacts(OWNER);
  assert.equal(factsA.ok, true);
  assert.equal(factsA.fresh, true, 'workspace B data must not block workspace A');
  assert.deepEqual(factsA.blockedReasons, []);
  assert.equal(factsA.probes.memories, 0);
  assert.equal(factsA.probes.grants, 0);
  assert.equal(factsA.probes.providers, 0);
  const factsB = h.blankInitFacts(OWNER_OTHER);
  assert.equal(factsB.fresh, false);
  assert.ok(factsB.blockedReasons.includes('memory-data'));
  assert.ok(factsB.blockedReasons.includes('grants'));
  assert.ok(factsB.blockedReasons.includes('policy-configured'));
  assert.ok(factsB.blockedReasons.includes('external-provider-history'));
  assert.equal(h.providerStatus(OWNER).blankInitAvailable, true);
  assert.equal(h.providerStatus(OWNER_OTHER).blankInitAvailable, false);
  assert.equal(h.blankInitPreview(OWNER_OTHER).code, 'blank-init-not-fresh');

  const previewA = h.blankInitPreview(OWNER);
  assert.equal(previewA.ok, true, JSON.stringify(previewA));
  // Workspace B cannot consume or cancel workspace A's preview.
  const crossApply = h.blankInitApply(OWNER_OTHER, { previewId: previewA.previewId, confirmationToken: previewA.confirmationToken, confirm: true });
  assert.equal(crossApply.ok, false);
  assert.equal(crossApply.code, 'preview-scope-mismatch');
  const crossCancel = h.cancelBlankInitPreview(OWNER_OTHER, previewA.previewId);
  assert.equal(crossCancel.ok, false);
  assert.equal(crossCancel.code, 'preview-scope-mismatch');
  assert.equal(JSON.stringify(wsState(service, WS_OTHER)), bBefore, 'rejected cross-workspace calls write nothing');
  // The preview is still valid for workspace A.
  const appliedA = h.blankInitApply(OWNER, { previewId: previewA.previewId, confirmationToken: previewA.confirmationToken, confirm: true });
  assert.equal(appliedA.ok, true, JSON.stringify(appliedA));
  assert.equal(appliedA.primaryWrite, 'soulheart');
  assert.equal(JSON.stringify(wsState(service, WS_OTHER)), bBefore, 'blank-init in workspace A leaves workspace B untouched');
  assert.equal(h.providerStatus(OWNER_OTHER).primaryWrite, null);
  assert.equal(h.blankInitPreview(OWNER_OTHER).code, 'blank-init-not-fresh');

  const factsAAfter = h.blankInitFacts(OWNER);
  assert.equal(factsAAfter.fresh, false);
  assert.equal(factsAAfter.alreadyH, true);
  assert.equal(factsAAfter.probes.primary, 1);
  assert.equal(factsAAfter.probes.memories, 0, 'workspace B memories must not leak into workspace A probes');
  assert.equal(factsAAfter.probes.grants, 0);
  assert.equal(factsAAfter.probes.policyConfigured, 0);
  assert.equal(factsAAfter.probes.providers, 0);
  assert.equal(factsAAfter.probes.auditEvents, 1);
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_provider_primary').get().n, 1);

  // Workspace B later gets its own explicit primary (existing path); workspace A keeps its blank-init primary.
  const selectB = h.primarySelectPreview(OWNER_OTHER, { providerId: 'dsh-memory-engine' });
  assert.equal(selectB.ok, true, JSON.stringify(selectB));
  const appliedB = h.primarySelectApply(OWNER_OTHER, { previewId: selectB.previewId, confirmationToken: selectB.confirmationToken, confirm: true });
  assert.equal(appliedB.ok, true, JSON.stringify(appliedB));
  assert.equal(appliedB.primaryWrite, 'dsh-memory-engine');
  assert.equal(appliedB.after.primarySelection.source, 'primary-select');
  const aPrimary = service.store.db.prepare('SELECT * FROM h416_provider_primary WHERE workspace_id=?').get(WS);
  assert.equal(aPrimary.write_provider, 'soulheart');
  assert.equal(aPrimary.read_provider, 'soulheart');
  assert.equal(aPrimary.updated_by, WS);
  const factsAAfterB = h.blankInitFacts(OWNER);
  assert.equal(factsAAfterB.alreadyH, true);
  assert.equal(factsAAfterB.fresh, false);
  assert.equal(factsAAfterB.probes.primary, 1);
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_provider_primary').get().n, 2);
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='blank-init'").get(WS).n, 1);
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='blank-init'").get(WS_OTHER).n, 0);
});

test('W2 blank-init with an existing external primary is rejected as not fresh and changes no state', (t) => {
  const clock = { t: T0 };
  const { service, h } = makeService(t, 'external-primary', clock);
  const observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active',
    copyAt: iso(clock.t), uncoveredScope: '合成范围' });
  assert.equal(observed.ok, true, JSON.stringify(observed));
  const selectPreview = h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' });
  assert.equal(selectPreview.ok, true, JSON.stringify(selectPreview));
  const selected = h.primarySelectApply(OWNER, { previewId: selectPreview.previewId, confirmationToken: selectPreview.confirmationToken, confirm: true });
  assert.equal(selected.ok, true, JSON.stringify(selected));
  assert.equal(selected.primaryRead, 'dsh-memory-engine');
  assert.equal(selected.primaryWrite, 'dsh-memory-engine');
  assert.equal(selected.after.primarySelection.state, 'explicit');
  assert.equal(selected.after.primarySelection.source, 'primary-select');
  const baseline = dbJson(service);

  const status = h.providerStatus(OWNER);
  assert.equal(status.primaryWrite, 'dsh-memory-engine');
  assert.equal(status.primarySelection.state, 'explicit');
  assert.equal(status.primarySelection.source, 'primary-select');
  assert.equal(status.blankInitAvailable, false);
  assert.ok(status.blankInitBlockedReasons.includes('primary-selected'));
  assert.ok(status.blankInitBlockedReasons.includes('external-provider-history'));

  const facts = h.blankInitFacts(OWNER);
  assert.equal(facts.ok, true);
  assert.equal(facts.fresh, false);
  assert.equal(facts.alreadyH, false);
  assert.equal(facts.probes.primary, 1);
  assert.equal(facts.probes.providers, 1);
  assert.equal(facts.probes.takeoverEvents, 1);
  assert.ok(facts.blockedReasons.includes('primary-selected'));
  assert.ok(facts.blockedReasons.includes('external-provider-history'));

  const preview = h.blankInitPreview(OWNER);
  assert.equal(preview.ok, false, JSON.stringify(preview));
  assert.equal(preview.code, 'blank-init-not-fresh');
  assert.equal(preview.fresh, false);
  assert.equal(preview.alreadyH, false);
  assert.ok(preview.reasons.includes('primary-selected'));
  assert.ok(preview.reasons.includes('external-provider-history'));
  assert.deepEqual(preview.nextActions, ['verify-ownership', 'explicit-primary-select']);
  assert.equal(typeof preview.note, 'string');
  assert.equal(preview.usableCopies, 0);
  assert.equal(preview.primaryBefore.write, 'dsh-memory-engine');
  assert.equal(dbJson(service), baseline, 'external-primary rejection writes nothing');

  // Forged apply/cancel attempts write nothing and keep the external primary.
  const forged = h.blankInitApply(OWNER, { previewId: 'bip_not-real', confirmationToken: 'guessed-token', confirm: true });
  assert.equal(forged.ok, false);
  assert.equal(forged.code, 'preview-not-found');
  const forgedCancel = h.cancelBlankInitPreview(OWNER, 'bip_not-real');
  assert.equal(forgedCancel.ok, false);
  assert.equal(forgedCancel.code, 'preview-not-found');
  assert.equal(dbJson(service), baseline);
  const after = h.providerStatus(OWNER);
  assert.equal(after.primaryRead, 'dsh-memory-engine');
  assert.equal(after.primaryWrite, 'dsh-memory-engine');
  assert.equal(after.primarySelection.state, 'explicit');
  assert.equal(after.primarySelection.source, 'primary-select');
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_provider_primary WHERE workspace_id=?').get(WS).n, 1);
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='blank-init'").get(WS).n, 0);
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE scope_id=? AND action='h416.blank-init'").get(WS).n, 0);
});

test('W2 blank-init error paths: scope/confirmation/token/expiry/replay/kind mismatch and readback mismatch never report success', (t) => {
  const clock = { t: T0 };
  const { service, h } = makeService(t, 'errors', clock);
  assert.equal(h.blankInitFacts({}).code, 'h-scope-required');
  assert.equal(h.blankInitPreview({}).code, 'h-scope-required');
  assert.equal(h.blankInitApply({}, { confirm: true }).code, 'h-scope-required');
  assert.equal(h.cancelBlankInitPreview({}, 'x').code, 'h-scope-required');
  const baseline = dbJson(service);
  assert.equal(h.cancelBlankInitPreview(OWNER, '').code, 'preview-not-found');
  assert.equal(h.cancelBlankInitPreview(OWNER, 'bip_missing').code, 'preview-not-found');
  assert.equal(h.blankInitApply(OWNER, { previewId: 'bip_missing', confirmationToken: 'x', confirm: true }).code, 'preview-not-found');
  assert.equal(h.blankInitApply(OWNER, { previewId: '', confirmationToken: 'x', confirm: true }).code, 'preview-not-found');
  assert.equal(dbJson(service), baseline);

  // A blank-init preview is not a primary-select preview and vice versa.
  {
    const other = makeService(t, 'kind-mismatch', clock);
    other.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active', copyAt: iso(T0) });
    const psPreview = other.h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' });
    assert.equal(psPreview.ok, true, JSON.stringify(psPreview));
    const before = dbJson(other.service);
    const wrongApply = other.h.blankInitApply(OWNER, { previewId: psPreview.previewId, confirmationToken: psPreview.confirmationToken, confirm: true });
    assert.equal(wrongApply.ok, false);
    assert.equal(wrongApply.code, 'preview-kind-mismatch');
    const wrongCancel = other.h.cancelBlankInitPreview(OWNER, psPreview.previewId);
    assert.equal(wrongCancel.ok, false);
    assert.equal(wrongCancel.code, 'preview-kind-mismatch');
    assert.equal(dbJson(other.service), before);
    // The primary-select preview remains usable after the mismatched calls.
    const applied = other.h.primarySelectApply(OWNER, { previewId: psPreview.previewId, confirmationToken: psPreview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
  }
  {
    const blank = makeService(t, 'kind-mismatch-reverse', clock);
    const preview = blank.h.blankInitPreview(OWNER);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const before = dbJson(blank.service);
    const wrongApply = blank.h.primarySelectApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(wrongApply.ok, false);
    assert.equal(wrongApply.code, 'preview-kind-mismatch');
    const wrongCancel = blank.h.cancelPrimarySelectPreview(OWNER, preview.previewId);
    assert.equal(wrongCancel.ok, false);
    assert.equal(wrongCancel.code, 'preview-kind-mismatch');
    assert.equal(dbJson(blank.service), before);
    // Still usable as a blank-init preview.
    const applied = blank.h.blankInitApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
  }

  // Committed primary corrupted by a trigger: report primary-readback-mismatch, never success.
  {
    const corrupt = makeService(t, 'readback-primary', clock);
    corrupt.service.store.db.exec(`CREATE TRIGGER w2_corrupt_primary AFTER INSERT ON h416_provider_primary
      BEGIN UPDATE h416_provider_primary SET read_provider='corrupted-provider', write_provider='corrupted-provider'
      WHERE workspace_id=NEW.workspace_id; END;`);
    const preview = corrupt.h.blankInitPreview(OWNER);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const mismatch = corrupt.h.blankInitApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(mismatch.ok, false, JSON.stringify(mismatch));
    assert.equal(mismatch.code, 'primary-readback-mismatch');
    assert.equal(mismatch.wrote, true);
    assert.equal(mismatch.previewConsumed, true);
    assert.equal(mismatch.expected.primaryRead, 'soulheart');
    assert.equal(mismatch.expected.primaryWrite, 'soulheart');
    assert.equal(mismatch.expected.primarySelection.state, 'explicit');
    assert.equal(mismatch.expected.primarySelection.source, 'blank-init');
    assert.equal(mismatch.readback.primaryWrite, 'corrupted-provider');
    assert.equal(mismatch.readback.primaryRead, 'corrupted-provider');
    assert.equal(mismatch.verification.primarySelectionSource, null);
    assert.equal(corrupt.h.providerStatus(OWNER).primaryWrite, 'corrupted-provider');
    const replay = corrupt.h.blankInitApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(replay.ok, false);
    assert.equal(replay.code, 'preview-not-found', 'a readback failure still consumes the preview');
  }
  // Unexpected grant created during the write is also detected as a readback mismatch.
  {
    const grantTrigger = makeService(t, 'readback-grant', clock);
    grantTrigger.service.store.db.exec(`CREATE TRIGGER w2_insert_grant AFTER INSERT ON h416_provider_primary
      BEGIN INSERT INTO grants(id,scope_id,subject_kind,subject_id,actions,purposes,status,epoch,issued_at,expires_at,revoked_at,issued_by,note)
      VALUES ('g-w2-trigger', NEW.workspace_id, 'agent', 'agent:trigger', '["read"]', '["w2"]', 'active', 1, NEW.since, NULL, NULL, 'trigger', NULL); END;`);
    const preview = grantTrigger.h.blankInitPreview(OWNER);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const mismatch = grantTrigger.h.blankInitApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(mismatch.ok, false, JSON.stringify(mismatch));
    assert.equal(mismatch.code, 'primary-readback-mismatch');
    assert.equal(mismatch.wrote, true);
    assert.equal(mismatch.previewConsumed, true);
    assert.equal(mismatch.verification.grantsBefore, 0);
    assert.equal(mismatch.verification.grantsAfter, 1);
    assert.equal(mismatch.expected.grants, 0);
  }
  // Unexpected policy created during the write is detected as a readback mismatch.
  {
    const policyTrigger = makeService(t, 'readback-policy', clock);
    policyTrigger.service.store.db.exec(`CREATE TRIGGER w2_insert_policy AFTER INSERT ON h416_provider_primary
      BEGIN INSERT INTO h416_policy(workspace_id,revision,context_enabled,updated_at,updated_by)
      VALUES (NEW.workspace_id, 1, 1, NEW.since, 'trigger'); END;`);
    const preview = policyTrigger.h.blankInitPreview(OWNER);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const mismatch = policyTrigger.h.blankInitApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(mismatch.ok, false, JSON.stringify(mismatch));
    assert.equal(mismatch.code, 'primary-readback-mismatch');
    assert.equal(mismatch.wrote, true);
    assert.equal(mismatch.verification.policyBefore, null);
    assert.equal(mismatch.verification.policyAfter, 'present');
    assert.equal(mismatch.verification.contextInjectionEnabled, true);
  }
  // Unexpected extra provider row created during the write is detected as a readback mismatch.
  {
    const providerTrigger = makeService(t, 'readback-provider', clock);
    providerTrigger.service.store.db.exec(`CREATE TRIGGER w2_insert_provider AFTER INSERT ON h416_provider_primary
      BEGIN INSERT INTO h416_providers(workspace_id,provider_id,kind,status,readable,writable,authorized,updated_at)
      VALUES (NEW.workspace_id, 'unexpected-provider', 'external', 'active', 1, 0, 0, NEW.since); END;`);
    const preview = providerTrigger.h.blankInitPreview(OWNER);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const mismatch = providerTrigger.h.blankInitApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(mismatch.ok, false, JSON.stringify(mismatch));
    assert.equal(mismatch.code, 'primary-readback-mismatch');
    assert.equal(mismatch.wrote, true);
    assert.equal(mismatch.verification.providersBefore, 0);
    assert.equal(mismatch.verification.providersAfter, 1);
    assert.ok(mismatch.readback.providers.some((provider) => provider.providerId === 'unexpected-provider'));
  }
});
