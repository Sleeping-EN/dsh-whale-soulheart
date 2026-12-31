import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const WS = 'ws_r1_01_provider';
const OWNER = { workspaceId: WS, sessionId: 'session-owner', contextAudience: 'owner' };
const T0 = Date.parse('2026-12-29T10:00:00.000Z');
const PREVIEW_TTL_MS = 10 * 60 * 1000;

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-r1-01-${label}-`)); }
function makeService(t, label = 'main', clock = { t: T0 }) {
  const root = mkroot(label);
  const service = createHMemoryService({ dataDir: root, now: () => clock.t });
  t.after(() => {
    try { service.close(); } catch { /* ignore */ }
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best effort */ }
  });
  return { root, service, h: service.h416, clock };
}
function addMemory(service, content = '合成 R1-01 可用副本 海盐气泡') {
  const created = service.addCandidate(OWNER, { content, audience: ['owner'] });
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(service.confirm(OWNER, created.memoryId).ok, true);
  return created.memoryId;
}
function addGrant(service) {
  const grant = service.grant(OWNER, { subjectId: 'agent:session-1', actions: ['read'], purposes: ['r1-01'] });
  assert.equal(grant.ok, true, JSON.stringify(grant));
  return grant.grantId;
}
function dbState(service) {
  const db = service.store.db;
  return {
    primary: db.prepare('SELECT * FROM h416_provider_primary WHERE workspace_id=? ORDER BY workspace_id').all(WS),
    providers: db.prepare('SELECT * FROM h416_providers WHERE workspace_id=? ORDER BY provider_id').all(WS),
    grants: db.prepare('SELECT * FROM grants WHERE scope_id=? ORDER BY id').all(WS),
    ownership: db.prepare('SELECT * FROM h419_memory_ownership ORDER BY memory_id').all(),
    memories: db.prepare('SELECT id,content,status,audience FROM memories WHERE scope_id=? ORDER BY id').all(WS),
    takeoverEvents: db.prepare('SELECT * FROM h416_takeover_events WHERE workspace_id=? ORDER BY at,id').all(WS),
    autoEvents: db.prepare("SELECT * FROM h416_events WHERE workspace_id=? AND kind='provider-auto-primary' ORDER BY event_id").all(WS),
    selectedAudit: db.prepare("SELECT * FROM audit_events WHERE scope_id=? AND action='h416.provider-primary-selected' ORDER BY id").all(WS),
  };
}
function providerRow(state, providerId) { return state.providers.find((row) => row.provider_id === providerId) ?? null; }
function providerStatusProvider(status, providerId) { return status.providers.find((provider) => provider.providerId === providerId) ?? null; }
function assertHonest(status) {
  assert.equal(status.externalDetectorAvailable, false);
  assert.equal(status.stateSource, 'owner-manual-declaration');
  assert.equal(status.externalInjectionObservable, false);
  assert.equal(status.globalDeduplicationGuaranteed, false);
  assert.equal(status.autoPromotionOnFirstObserve, false);
}
function seedLegacyPrimary(service, { providerId = 'dsh-memory-engine', since = '2026-12-29T09:00:00.000Z', autoEvent = false, providerStatus = 'active' } = {}) {
  const db = service.store.db;
  db.prepare('INSERT INTO h416_provider_primary(workspace_id,read_provider,write_provider,since,updated_by) VALUES (?,?,?,?,?)')
    .run(WS, providerId, providerId, since, WS);
  db.prepare(`INSERT INTO h416_providers(workspace_id,provider_id,kind,status,readable,writable,authorized,copy_at,uncovered_scope,note,updated_at)
    VALUES (?,?,?,?,?,0,0,?,?,?,?)`)
    .run(WS, providerId, 'external', providerStatus, ['active', 'restored'].includes(providerStatus) ? 1 : 0,
      null, '合成范围', 'seeded declaration', since);
  if (autoEvent) {
    db.prepare(`INSERT INTO h416_events(id,workspace_id,event_id,kind,memory_id,actor,data_json,created_at)
      VALUES (?,?,?,?,?,?,?,?)`)
      .run('he4_seed_provider_auto_primary', WS, `provider:auto-primary:${providerId}:${since}`,
        'provider-auto-primary', null, WS, JSON.stringify({ providerId, status: 'active' }), since);
  }
}
function select(service, providerId) {
  const h = service.h416;
  const preview = h.primarySelectPreview(OWNER, { providerId });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = h.primarySelectApply(OWNER, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  return { preview, applied };
}

test('R1-01 observeProvider never selects a primary: unknown/unavailable/active/restored repeated declarations keep the workspace undecided', (t) => {
  const { service, h } = makeService(t, 'observe');
  assert.equal(h.providerStatus(OWNER).primaryWrite, null);
  addMemory(service);
  const grantId = addGrant(service);
  // First declaration creates only the provider row.
  h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active', copyAt: new Date(T0).toISOString(),
    uncoveredScope: '合成范围', note: '合成声明' });
  const created = dbState(service);
  const rowBefore = providerRow(created, 'dsh-memory-engine');
  assert.ok(rowBefore);
  assert.equal(created.primary.length, 0);
  assert.equal(created.autoEvents.length, 0);
  assert.equal(created.takeoverEvents.length, 0);
  const memoriesBefore = JSON.stringify(created.memories);
  const grantsBefore = JSON.stringify(created.grants);
  const ownershipBefore = JSON.stringify(created.ownership);
  let totalEvents = service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_events WHERE workspace_id=?').get(WS).n;
  assert.equal(totalEvents, 0, 'observing active external without a primary records no event');

  const sequence = ['unknown', 'unavailable', 'active', 'restored', 'unavailable', 'active', 'unknown'];
  for (const status of sequence) {
    const result = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status, copyAt: new Date(T0).toISOString(),
      uncoveredScope: '合成范围', note: `合成声明 ${status}` });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.autoPromotedPrimary, false, `autoPromotedPrimary must stay false for ${status}`);
    assert.equal(result.autoPromotionDeprecated, true);
    assert.equal(result.primaryWrite, null, `observing ${status} must not select a primary`);
    assert.equal(result.primaryRead, null);
    assert.equal(result.primaryUndecided, true);
    assert.equal(result.primarySelection.state, 'undecided');
    assert.equal(result.observation.primaryWritten, false);
    assert.equal(result.observation.primarySelected, false);
    if (status === 'unavailable') {
      assert.equal(result.takeover.performed, false);
      assert.equal(result.takeover.reason, 'no-primary-selected');
    } else {
      assert.equal(result.takeover, null);
    }
    const statusNow = h.providerStatus(OWNER);
    assertHouseKeeping(statusNow, status);
  }
  const after = dbState(service);
  assert.equal(after.primary.length, 0);
  assert.equal(after.autoEvents.length, 0);
  assert.equal(after.takeoverEvents.length, 0);
  assert.equal(JSON.stringify(after.memories), memoriesBefore);
  assert.equal(JSON.stringify(after.grants), grantsBefore);
  assert.equal(JSON.stringify(after.ownership), ownershipBefore);
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_events WHERE workspace_id=?').get(WS).n, totalEvents,
    'no provider-auto-primary or other events are inserted by observations in undecided state');
  const rowAfter = providerRow(after, 'dsh-memory-engine');
  assert.equal(rowAfter.kind, rowBefore.kind);
  assert.equal(rowAfter.writable, 0);
  assert.equal(rowAfter.authorized, 0);
  assert.equal(after.grants.length, 1);
  assert.equal(after.grants[0].id, grantId);
  assert.equal(after.grants[0].status, 'active');
  assert.equal(after.ownership.length, 0, 'observing a provider never assigns H ownership');

  function assertHouseKeeping(statusNow, lastStatus) {
    assertHonest(statusNow);
    assert.equal(statusNow.primaryWrite, null);
    assert.equal(statusNow.primarySelection.state, 'undecided');
    assert.equal(statusNow.primarySelection.needsConfirmation, false);
    assert.equal(statusNow.primarySelection.primaryUnavailable, false);
    assert.equal(statusNow.takeoverRecommended, false);
    const external = providerStatusProvider(statusNow, 'dsh-memory-engine');
    assert.equal(external.declaration.status, lastStatus);
    assert.deepEqual(external.actualCapability, { observable: 'unknown', read: 'unknown', write: 'unknown' },
      'external providers are never probed; capability stays unknown');
    assert.equal(external.authorization.authorized, false);
    assert.equal(external.authorization.autoGranted, false);
    const soulheart = providerStatusProvider(statusNow, 'soulheart');
    assert.deepEqual(soulheart.actualCapability, { observable: true, read: false, write: false },
      'local H capability follows the primary row, which is still undecided');
    assert.equal(soulheart.authorization.autoGranted, false);
  }
});

test('R1-01 explicit primary selection of H from undecided: preview/confirm/readback and cancel/wrong token/expired/stale preview leave zero writes', (t) => {
  const clock = { t: T0 };
  const { service, h } = makeService(t, 'select-h', clock);
  addMemory(service);
  const baseline = dbState(service);
  const baselineJson = JSON.stringify(baseline);
  const preview = h.primarySelectPreview(OWNER, { providerId: 'soulheart' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.previewOnly, true);
  assert.equal(preview.wrote, false);
  assert.equal(preview.providerId, 'soulheart');
  assert.deepEqual(preview.primaryBefore, { read: null, write: null, since: null });
  assert.equal(preview.primarySelectionBefore.state, 'undecided');
  assert.equal(preview.primarySelectionBefore.undecided, true);
  assert.equal(preview.usableCopies, 1);
  assert.equal(typeof preview.copyAt, 'string');
  assert.ok(preview.confirmationToken.length >= 20);
  assert.ok(preview.expiresAtUtcMs > clock.t);
  assert.equal(preview.noDataMigration, true);
  assert.equal(preview.noAutomaticDisable, true);
  assert.equal(preview.selectionGrantsNoAuthorization, true);
  assert.equal(preview.target.providerId, 'soulheart');
  assert.equal(preview.target.kind, 'local');
  assert.equal(JSON.stringify(dbState(service)), baselineJson, 'preview writes nothing');
  const statusAfterPreview = h.providerStatus(OWNER);
  assert.equal(statusAfterPreview.primaryWrite, null);
  assert.equal(statusAfterPreview.primarySelection.state, 'undecided');

  // confirmation-required: the preview stays usable and nothing is written.
  const noConfirm = h.primarySelectApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken });
  assert.equal(noConfirm.ok, false);
  assert.equal(noConfirm.code, 'confirmation-required');
  assert.equal(JSON.stringify(dbState(service)), baselineJson);

  // Wrong token: rejected, still zero writes.
  const wrongToken = h.primarySelectApply(OWNER, { previewId: preview.previewId, confirmationToken: 'wrong-token', confirm: true });
  assert.equal(wrongToken.ok, false);
  assert.equal(wrongToken.code, 'confirmation-token-invalid');
  assert.equal(JSON.stringify(dbState(service)), baselineJson);

  // Cancel: no writes, preview can no longer be applied.
  const cancelled = h.cancelPrimarySelectPreview(OWNER, preview.previewId);
  assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.wrote, false);
  assert.equal(JSON.stringify(dbState(service)), baselineJson);
  const afterCancel = h.primarySelectApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(afterCancel.ok, false);
  assert.equal(afterCancel.code, 'preview-not-found');

  // Expired preview: rejected with zero writes.
  const expiring = h.primarySelectPreview(OWNER, { providerId: 'soulheart' });
  assert.equal(expiring.ok, true);
  clock.t += PREVIEW_TTL_MS + 1000;
  const expired = h.primarySelectApply(OWNER, { previewId: expiring.previewId, confirmationToken: expiring.confirmationToken, confirm: true });
  assert.equal(expired.ok, false);
  assert.equal(expired.code, 'preview-expired');
  assert.equal(JSON.stringify(dbState(service)), baselineJson);

  // Two previews: the second becomes stale after the first is applied and must be zero-write.
  const first = h.primarySelectPreview(OWNER, { providerId: 'soulheart' });
  const second = h.primarySelectPreview(OWNER, { providerId: 'soulheart' });
  assert.equal(first.ok && second.ok, true);
  const applied = h.primarySelectApply(OWNER, { previewId: first.previewId, confirmationToken: first.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.wrote, true);
  assert.equal(applied.previewOnly, false);
  assert.equal(applied.primaryRead, 'soulheart');
  assert.equal(applied.primaryWrite, 'soulheart');
  assert.equal(applied.providerId, 'soulheart');
  assert.equal(typeof applied.selectionEventId, 'string');
  assert.equal(applied.before.primaryWrite, null);
  assert.equal(applied.before.primarySelection.state, 'undecided');
  assert.equal(applied.after.primaryWrite, 'soulheart');
  assert.equal(applied.after.primarySelection.state, 'explicit');
  assert.equal(applied.after.primarySelection.source, 'takeover');
  assert.equal(applied.readback.primaryWrite, 'soulheart');
  assert.equal(applied.readback.primaryRead, 'soulheart');
  assert.equal(applied.readback.primarySelection.state, 'explicit');
  assert.equal(applied.dataMigrated, false);
  assert.equal(applied.noDataMigration, true);
  assert.equal(applied.oldProviderDisabled, false);
  assert.equal(applied.noAutomaticDisable, true);
  assert.equal(applied.selectionGrantsNoAuthorization, true);
  assert.equal(applied.grantsChanged, false);
  assert.equal(applied.providerRowsUpdated, true, 'the existing H takeover path updates provider rows as before');
  const stateAfterH = dbState(service);
  assert.equal(stateAfterH.primary.length, 1);
  assert.equal(stateAfterH.primary[0].write_provider, 'soulheart');
  assert.equal(stateAfterH.primary[0].read_provider, 'soulheart');
  assert.equal(stateAfterH.primary[0].since, applied.after.primarySince);
  assert.equal(stateAfterH.takeoverEvents.length, 1);
  assert.equal(stateAfterH.takeoverEvents[0].action, 'takeover');
  assert.equal(stateAfterH.takeoverEvents[0].to_provider, 'soulheart');
  assert.equal(stateAfterH.takeoverEvents[0].at, stateAfterH.primary[0].since);
  assert.equal(stateAfterH.grants.length, baseline.grants.length, 'selecting H grants no authorization');
  assert.equal(JSON.stringify(stateAfterH.ownership), JSON.stringify(baseline.ownership));
  assert.equal(JSON.stringify(stateAfterH.memories), JSON.stringify(baseline.memories));
  assert.equal(stateAfterH.autoEvents.length, 0);
  const statusAfter = h.providerStatus(OWNER);
  assert.equal(statusAfter.primaryWrite, 'soulheart');
  assert.equal(statusAfter.primarySelection.state, 'explicit');
  assert.equal(statusAfter.primarySelection.source, 'takeover');
  assert.equal(statusAfter.primaryUndecided, false);
  assert.deepEqual(providerStatusProvider(statusAfter, 'soulheart').actualCapability, { observable: true, read: true, write: true });
  assert.equal(providerStatusProvider(statusAfter, 'soulheart').authorization.autoGranted, false);

  const stale = h.primarySelectApply(OWNER, { previewId: second.previewId, confirmationToken: second.confirmationToken, confirm: true });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'primary-changed-repreview-required');
  assert.equal(stale.requiresRepreview, true);
  assert.deepEqual(dbState(service), stateAfterH, 'a stale preview writes nothing');
  const replay = h.primarySelectApply(OWNER, { previewId: first.previewId, confirmationToken: first.confirmationToken, confirm: true });
  assert.equal(replay.ok, false);
  assert.equal(replay.code, 'preview-not-found');

  // Persisted after restart.
  const rootDir = path.dirname(service.store.dbPath);
  service.close();
  const reopened = createHMemoryService({ dataDir: rootDir, now: () => clock.t });
  const restarted = reopened.h416.providerStatus(OWNER);
  assert.equal(restarted.primaryWrite, 'soulheart');
  assert.equal(restarted.primarySelection.state, 'explicit');
  assert.equal(restarted.primarySelection.source, 'takeover');
  reopened.close();
});

test('R1-01 explicit primary selection of an available external provider grants nothing, migrates nothing and leaves provider rows untouched; unavailable/unknown externals are rejected', (t) => {
  const clock = { t: T0 };
  const { service, h } = makeService(t, 'select-ext', clock);
  addMemory(service);
  addGrant(service);
  assert.equal(h.primarySelectPreview(OWNER, {}).code, 'provider-id-required');
  assert.equal(h.primarySelectPreview(OWNER, { providerId: '   ' }).code, 'provider-id-required');
  assert.equal(h.primarySelectPreview(OWNER, { providerId: 'never-observed' }).code, 'target-provider-unavailable');
  assert.equal(h.primarySelectPreview(OWNER, { providerId: 'never-observed' }).status, 'unknown');
  h.observeProvider(OWNER, { providerId: 'other-provider', status: 'unavailable' });
  assert.equal(h.primarySelectPreview(OWNER, { providerId: 'other-provider' }).code, 'target-provider-unavailable');
  h.observeProvider(OWNER, { providerId: 'other-provider', status: 'unknown' });
  assert.equal(h.primarySelectPreview(OWNER, { providerId: 'other-provider' }).code, 'target-provider-unavailable');
  const beforeObserve = dbState(service);
  assert.equal(beforeObserve.primary.length, 0);

  const observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active',
    copyAt: '2026-12-29T09:00:00.000Z', uncoveredScope: '合成范围', note: '合成声明' });
  assert.equal(observed.autoPromotedPrimary, false);
  const before = dbState(service);
  const providersBefore = JSON.stringify(before.providers);
  const memoriesBefore = JSON.stringify(before.memories);
  const grantsBefore = JSON.stringify(before.grants);
  const ownershipBefore = JSON.stringify(before.ownership);
  assert.equal(before.providers.length, 2);

  const preview = h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.previewOnly, true);
  assert.deepEqual(preview.primaryBefore, { read: null, write: null, since: null });
  assert.equal(preview.primarySelectionBefore.state, 'undecided');
  assert.equal(preview.target.providerId, 'dsh-memory-engine');
  assert.equal(preview.target.kind, 'external');
  assert.deepEqual(preview.target.declaration, { status: 'active', copyAt: '2026-12-29T09:00:00.000Z', uncoveredScope: '合成范围' });
  assert.equal(preview.usableCopies, 1);
  assert.equal(JSON.stringify(dbState(service)), JSON.stringify(before), 'preview writes nothing');
  const applied = h.primarySelectApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.previewOnly, false);
  assert.equal(applied.wrote, true);
  assert.equal(applied.providerId, 'dsh-memory-engine');
  assert.equal(applied.primaryRead, 'dsh-memory-engine');
  assert.equal(applied.primaryWrite, 'dsh-memory-engine');
  assert.equal(applied.providerRowsUpdated, false);
  assert.equal(applied.noDataMigration, true);
  assert.equal(applied.dataMigrated, false);
  assert.equal(applied.oldProviderDisabled, false);
  assert.equal(applied.noAutomaticDisable, true);
  assert.equal(applied.selectionGrantsNoAuthorization, true);
  assert.equal(applied.grantsChanged, false);
  assert.equal(applied.before.primaryWrite, null);
  assert.equal(applied.before.primarySelection.state, 'undecided');
  assert.equal(applied.after.primaryWrite, 'dsh-memory-engine');
  assert.equal(applied.after.primarySelection.state, 'explicit');
  assert.equal(applied.after.primarySelection.source, 'primary-select');
  assert.equal(applied.readback.primaryWrite, 'dsh-memory-engine');
  assert.equal(applied.readback.primarySelection.state, 'explicit');

  const after = dbState(service);
  assert.equal(JSON.stringify(after.providers), providersBefore, 'provider declaration/authorization/capability rows are untouched');
  assert.equal(JSON.stringify(after.memories), memoriesBefore, 'no memory data is migrated or changed');
  assert.equal(JSON.stringify(after.grants), grantsBefore, 'no grant is created, revoked or changed');
  assert.equal(JSON.stringify(after.ownership), ownershipBefore, 'no H ownership is assigned');
  assert.equal(after.primary.length, 1);
  assert.equal(after.primary[0].read_provider, 'dsh-memory-engine');
  assert.equal(after.primary[0].write_provider, 'dsh-memory-engine');
  assert.equal(after.takeoverEvents.length, 1);
  assert.equal(after.takeoverEvents[0].action, 'primary-select');
  assert.equal(after.takeoverEvents[0].from_provider, null);
  assert.equal(after.takeoverEvents[0].to_provider, 'dsh-memory-engine');
  assert.equal(after.takeoverEvents[0].authorization_id, null);
  assert.equal(after.takeoverEvents[0].at, after.primary[0].since);
  assert.equal(after.selectedAudit.length, 1);
  assert.equal(after.selectedAudit[0].object_id, applied.selectionEventId);
  assert.equal(after.autoEvents.length, 0);

  const status = h.providerStatus(OWNER);
  assert.equal(status.primaryWrite, 'dsh-memory-engine');
  assert.equal(status.primarySelection.state, 'explicit');
  assert.equal(status.primarySelection.source, 'primary-select');
  assert.equal(status.primarySelection.needsConfirmation, false);
  assert.equal(status.primarySelection.primaryUnavailable, false);
  assert.equal(status.primaryUnavailable, false);
  assert.equal(status.takeoverRecommended, false);
  assertHonest(status);
  const external = providerStatusProvider(status, 'dsh-memory-engine');
  assert.equal(external.declaration.status, 'active');
  assert.deepEqual(external.actualCapability, { observable: 'unknown', read: 'unknown', write: 'unknown' });
  assert.equal(external.authorization.authorized, false);
  assert.equal(external.authorization.autoGranted, false);
  const soulheart = providerStatusProvider(status, 'soulheart');
  assert.deepEqual(soulheart.actualCapability, { observable: true, read: false, write: false },
    'H is not made primary by selecting an external provider');
  assert.equal(soulheart.authorization.autoGranted, false);

  // Declaring the selected external provider unavailable makes it a clearly
  // unavailable explicit primary; it is no longer selectable again until restored.
  const preDownPreview = h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' });
  assert.equal(preDownPreview.ok, true, JSON.stringify(preDownPreview));
  const down = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
  assert.equal(down.takeover.performed, false, 'no preauthorization -> no automatic takeover');
  assert.equal(down.takeover.reason, 'authorization-required');
  assert.equal(down.primaryWrite, 'dsh-memory-engine');
  const preDownStale = h.primarySelectApply(OWNER, {
    previewId: preDownPreview.previewId, confirmationToken: preDownPreview.confirmationToken, confirm: true,
  });
  assert.equal(preDownStale.ok, false);
  assert.equal(preDownStale.code, 'provider-state-changed-repreview-required');
  assert.equal(preDownStale.requiresRepreview, true);
  assert.equal(h.providerStatus(OWNER).primaryWrite, 'dsh-memory-engine', 'a stale external selection preview writes nothing');
  const statusDown = h.providerStatus(OWNER);
  assert.equal(statusDown.primarySelection.state, 'explicit');
  assert.equal(statusDown.primarySelection.needsConfirmation, false);
  assert.equal(statusDown.primarySelection.primaryUnavailable, true);
  assert.equal(statusDown.primaryUnavailable, true);
  assert.equal(statusDown.takeoverRecommended, true, 'only an explicit external primary that is declared unavailable is takeover-recommended');
  assert.equal(h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' }).code, 'target-provider-unavailable');
  assert.equal(h.providerStatus(OWNER).primaryWrite, 'dsh-memory-engine', 'a rejected selection preview does not change the primary');

  // Restart preserves the explicit external primary.
  const root = path.dirname(service.store.dbPath);
  service.close();
  const reopened = createHMemoryService({ dataDir: root, now: () => clock.t });
  const restarted = reopened.h416.providerStatus(OWNER);
  assert.equal(restarted.primaryWrite, 'dsh-memory-engine');
  assert.equal(restarted.primarySelection.state, 'explicit');
  assert.equal(restarted.primarySelection.source, 'primary-select');
  assert.equal(restarted.primarySelection.primaryUnavailable, true);
  reopened.close();
});

test('R1-01 preauthorized fault takeover runs only for an explicit current external primary with copies and a valid preauth; unrelated/expired/no-copy/no-preauth cases do not', (t) => {
  const clock = { t: T0 };
  const { service, h } = makeService(t, 'preauth', clock);
  addMemory(service);
  h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active', copyAt: new Date(T0).toISOString(), uncoveredScope: '合成范围' });
  h.observeProvider(OWNER, { providerId: 'other-provider', status: 'active' });
  const { applied: selectedExternal } = select(service, 'dsh-memory-engine');
  assert.equal(selectedExternal.primaryWrite, 'dsh-memory-engine');

  // Unrelated provider unavailable: no takeover, only observation reasons.
  const unrelated = h.observeProvider(OWNER, { providerId: 'other-provider', status: 'unavailable' });
  assert.equal(unrelated.takeover.performed, false);
  assert.equal(unrelated.takeover.reason, 'not-primary-provider');
  assert.equal(unrelated.primaryWrite, 'dsh-memory-engine');
  assert.equal(unrelated.autoPromotedPrimary, false);

  // No preauth: pending, no switch.
  const noPreauth = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
  assert.equal(noPreauth.takeover.performed, false);
  assert.equal(noPreauth.takeover.needsAuthorization, true);
  assert.equal(noPreauth.takeover.reason, 'authorization-required');
  assert.equal(noPreauth.primaryWrite, 'dsh-memory-engine');
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_events WHERE workspace_id=? AND kind='takeover-pending'").get(WS).n, 1);
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='takeover'").get(WS).n, 0);

  // Expired preauth is ignored.
  h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
  const expiring = h.preauthorizeTakeover(OWNER, { confirm: true, expiresAt: new Date(clock.t + 1000).toISOString() });
  assert.equal(expiring.ok, true, JSON.stringify(expiring));
  clock.t += 2000;
  const expiredObserved = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
  assert.equal(expiredObserved.takeover.performed, false, 'expired preauth cannot trigger takeover');
  assert.equal(expiredObserved.takeover.reason, 'authorization-required');
  assert.equal(expiredObserved.primaryWrite, 'dsh-memory-engine');

  // Valid explicit primary + valid preauth + usable copies -> original performTakeoverTx path.
  h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
  const preauth = h.preauthorizeTakeover(OWNER, { confirm: true, note: '合成一次性预授权' });
  assert.equal(preauth.ok, true, JSON.stringify(preauth));
  assert.equal(h.providerStatus(OWNER).activePreauth.length, 1);
  const observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
  assert.equal(observed.takeover.performed, true, JSON.stringify(observed));
  assert.equal(observed.takeover.authorizationId, preauth.authorizationId);
  assert.equal(observed.primaryWrite, 'soulheart');
  assert.equal(observed.autoPromotedPrimary, false);
  assert.equal(observed.activePreauth.length, 0, 'preauthorization is consumed once');
  const statusAfterTakeover = h.providerStatus(OWNER);
  assert.equal(statusAfterTakeover.primarySelection.state, 'explicit');
  assert.equal(statusAfterTakeover.primarySelection.source, 'takeover');
  assert.equal(statusAfterTakeover.primaryUnavailable, false);
  const takeoverEvent = service.store.db.prepare("SELECT * FROM h416_takeover_events WHERE workspace_id=? AND action='takeover'").get(WS);
  assert.equal(takeoverEvent.to_provider, 'soulheart');
  assert.equal(takeoverEvent.at, statusAfterTakeover.primarySince);

  // Restoring the external provider never switches back automatically.
  const restoredObserved = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
  assert.equal(restoredObserved.primaryWrite, 'soulheart');
  assert.equal(restoredObserved.takeover, null);
  assert.equal(h.providerStatus(OWNER).primaryWrite, 'soulheart');
  assert.equal(h.providerStatus(OWNER).primarySelection.state, 'explicit');
  assert.equal(h.providerStatus(OWNER).restoreRecommended, true);
  const observedDownAgain = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
  assert.equal(observedDownAgain.takeover.performed, false, 'consumed preauthorization cannot take over again, and H is already primary');
  assert.equal(observedDownAgain.takeover.reason, 'not-primary-provider');
  assert.equal(observedDownAgain.primaryWrite, 'soulheart');

  // No usable copies: explicit external primary + valid preauth still cannot take over.
  const noCopy = makeService(t, 'no-copy', clock);
  noCopy.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
  const { applied: noCopySelected } = select(noCopy.service, 'dsh-memory-engine');
  assert.equal(noCopySelected.primaryWrite, 'dsh-memory-engine');
  const noCopyPreauth = noCopy.h.preauthorizeTakeover(OWNER, { confirm: true });
  assert.equal(noCopyPreauth.ok, true);
  const blocked = noCopy.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
  assert.equal(blocked.takeover.performed, false);
  assert.equal(blocked.takeover.reason, 'no-usable-copy');
  assert.equal(blocked.takeover.needsAuthorization, true);
  assert.equal(blocked.primaryWrite, 'dsh-memory-engine');
  assert.equal(noCopy.service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_events WHERE workspace_id=? AND kind='takeover-blocked'").get(WS).n, 1);
  assert.equal(noCopy.service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='takeover'").get(WS).n, 0);
});

test('R1-01 legacy-auto and unknown primary sources need explicit confirmation: unavailable is not taken over, status flags it, and explicit select confirms or switches', (t) => {
  const clock = { t: T0 };
  // --- legacy-auto source: seeded external primary + historical auto event ---
  const legacy = makeService(t, 'legacy-auto', clock);
  addMemory(legacy.service, '合成 R1-01 legacy 副本');
  seedLegacyPrimary(legacy.service, { autoEvent: true, providerStatus: 'active' });
  let status = legacy.h.providerStatus(OWNER);
  assert.equal(status.primaryWrite, 'dsh-memory-engine');
  assert.equal(status.primarySelection.state, 'legacy-auto');
  assert.equal(status.primarySelection.source, 'provider-auto-primary');
  assert.equal(status.primarySelection.needsConfirmation, true);
  assert.equal(status.primarySelection.primaryUnavailable, false);
  assert.equal(status.primaryUnavailable, false);
  assert.equal(status.takeoverRecommended, false);
  assert.equal(status.autoPromotionOnFirstObserve, false);
  assertHonest(status);

  const legacyPreauth = legacy.h.preauthorizeTakeover(OWNER, { confirm: true });
  assert.equal(legacyPreauth.ok, true);
  const legacyDown = legacy.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
  assert.equal(legacyDown.takeover.performed, false, 'legacy-auto primary is never auto-taken-over');
  assert.equal(legacyDown.takeover.reason, 'primary-selection-unconfirmed');
  assert.equal(legacyDown.takeover.needsConfirmation, true);
  assert.equal(legacyDown.takeover.selectionState, 'legacy-auto');
  assert.equal(legacyDown.primaryWrite, 'dsh-memory-engine');
  assert.equal(legacy.service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=?").get(WS).n, 0,
    'an unconfirmed legacy primary produces no takeover event');
  status = legacy.h.providerStatus(OWNER);
  assert.equal(status.primarySelection.state, 'legacy-auto');
  assert.equal(status.primarySelection.needsConfirmation, true);
  assert.equal(status.primarySelection.primaryUnavailable, true);
  assert.equal(status.primarySelection.declaredStatus, 'unavailable');
  assert.equal(status.primaryUnavailable, true);
  assert.equal(status.takeoverRecommended, false, 'not explicit, so takeover is not recommended');

  // Confirming the current external provider requires it to be declared available first.
  assert.equal(legacy.h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' }).code, 'target-provider-unavailable');
  legacy.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
  const confirmPreview = legacy.h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' });
  assert.equal(confirmPreview.ok, true, JSON.stringify(confirmPreview));
  assert.equal(confirmPreview.primarySelectionBefore.state, 'legacy-auto');
  assert.equal(confirmPreview.primarySelectionBefore.needsConfirmation, true);
  const confirmApply = legacy.h.primarySelectApply(OWNER, {
    previewId: confirmPreview.previewId, confirmationToken: confirmPreview.confirmationToken, confirm: true,
  });
  assert.equal(confirmApply.ok, true, JSON.stringify(confirmApply));
  assert.equal(confirmApply.primaryWrite, 'dsh-memory-engine');
  assert.equal(confirmApply.after.primarySelection.state, 'explicit');
  assert.equal(confirmApply.after.primarySelection.source, 'primary-select');
  assert.equal(confirmApply.after.primarySelection.needsConfirmation, false);
  assert.equal(confirmApply.providerRowsUpdated, false);
  assert.equal(confirmApply.noDataMigration, true);
  assert.equal(confirmApply.selectionGrantsNoAuthorization, true);
  const legacyAfter = legacy.h.providerStatus(OWNER);
  assert.equal(legacyAfter.primarySelection.state, 'explicit');
  assert.equal(legacyAfter.primarySelection.source, 'primary-select');
  assert.equal(legacyAfter.primarySelection.needsConfirmation, false);
  assert.equal(legacyAfter.takeoverRecommended, false, 'declared restored, not unavailable');
  assert.equal(legacyAfter.primaryWrite, 'dsh-memory-engine');

  // Explicit confirmation unlocks the preauthorized unavailable takeover path.
  const legacyTakeover = legacy.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
  assert.equal(legacyTakeover.takeover.performed, true, JSON.stringify(legacyTakeover));
  assert.equal(legacyTakeover.takeover.authorizationId, legacyPreauth.authorizationId);
  assert.equal(legacyTakeover.primaryWrite, 'soulheart');
  assert.equal(legacy.h.providerStatus(OWNER).primarySelection.state, 'explicit');

  // Reopen: the explicit state persists (close happens in t.after; use a fresh service object).
  const legacyRoot = path.dirname(legacy.service.store.dbPath);
  legacy.service.close();
  const legacyReopened = createHMemoryService({ dataDir: legacyRoot, now: () => clock.t });
  const legacyRestart = legacyReopened.h416.providerStatus(OWNER);
  assert.equal(legacyRestart.primaryWrite, 'soulheart');
  assert.equal(legacyRestart.primarySelection.state, 'explicit');
  assert.equal(legacyRestart.primarySelection.source, 'takeover');
  legacyReopened.close();

  // --- unknown source: seeded external primary without any matching event ---
  const unknown = makeService(t, 'unknown-source', clock);
  addMemory(unknown.service, '合成 R1-01 unknown 副本');
  seedLegacyPrimary(unknown.service, { autoEvent: false, providerStatus: 'active' });
  let unknownStatus = unknown.h.providerStatus(OWNER);
  assert.equal(unknownStatus.primaryWrite, 'dsh-memory-engine');
  assert.equal(unknownStatus.primarySelection.state, 'unknown');
  assert.equal(unknownStatus.primarySelection.source, null);
  assert.equal(unknownStatus.primarySelection.needsConfirmation, true);
  assert.equal(unknownStatus.takeoverRecommended, false);
  // State survives a restart before any confirmation.
  const unknownRoot = path.dirname(unknown.service.store.dbPath);
  unknown.service.close();
  const unknownReopened = createHMemoryService({ dataDir: unknownRoot, now: () => clock.t });
  unknownStatus = unknownReopened.h416.providerStatus(OWNER);
  assert.equal(unknownStatus.primarySelection.state, 'unknown');
  assert.equal(unknownStatus.primarySelection.needsConfirmation, true);
  const unknownPreauth = unknownReopened.h416.preauthorizeTakeover(OWNER, { confirm: true });
  assert.equal(unknownPreauth.ok, true);
  const unknownDown = unknownReopened.h416.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unavailable' });
  assert.equal(unknownDown.takeover.performed, false, 'unknown primary source is never auto-taken-over');
  assert.equal(unknownDown.takeover.reason, 'primary-selection-unconfirmed');
  assert.equal(unknownDown.takeover.selectionState, 'unknown');
  assert.equal(unknownDown.primaryWrite, 'dsh-memory-engine');
  unknownStatus = unknownReopened.h416.providerStatus(OWNER);
  assert.equal(unknownStatus.primarySelection.state, 'unknown');
  assert.equal(unknownStatus.primarySelection.needsConfirmation, true);
  assert.equal(unknownStatus.primarySelection.primaryUnavailable, true);
  assert.equal(unknownStatus.primaryUnavailable, true);
  assert.equal(unknownStatus.takeoverRecommended, false);
  assert.equal(unknownReopened.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=?").get(WS).n, 0);

  // Switch to H explicitly instead of confirming the unknown external primary.
  const switchPreview = unknownReopened.h416.primarySelectPreview(OWNER, { providerId: 'soulheart' });
  assert.equal(switchPreview.ok, true, JSON.stringify(switchPreview));
  assert.equal(switchPreview.primarySelectionBefore.state, 'unknown');
  assert.equal(switchPreview.primarySelectionBefore.needsConfirmation, true);
  const switched = unknownReopened.h416.primarySelectApply(OWNER, {
    previewId: switchPreview.previewId, confirmationToken: switchPreview.confirmationToken, confirm: true,
  });
  assert.equal(switched.ok, true, JSON.stringify(switched));
  assert.equal(switched.primaryWrite, 'soulheart');
  assert.equal(switched.after.primarySelection.state, 'explicit');
  assert.equal(switched.after.primarySelection.source, 'takeover');
  const unknownAfter = unknownReopened.h416.providerStatus(OWNER);
  assert.equal(unknownAfter.primaryWrite, 'soulheart');
  assert.equal(unknownAfter.primarySelection.state, 'explicit');
  assert.equal(unknownAfter.primarySelection.needsConfirmation, false);
  assert.equal(unknownAfter.primaryUnavailable, false);
  assert.equal(unknownReopened.store.db.prepare('SELECT COUNT(*) AS n FROM grants').get().n, 0);
  assert.equal(unknownReopened.store.db.prepare("SELECT COUNT(*) AS n FROM h416_takeover_events WHERE workspace_id=? AND action='takeover'").get(WS).n, 1);
  assert.equal(unknownReopened.store.db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE scope_id=? AND action='h416.provider-primary-selected'").get(WS).n, 0,
    'the H takeover path keeps its original audit action (h416.provider-takeover)');
  unknownReopened.close();
});

test('R1-01 primarySelectApply reports primary-readback-mismatch instead of success when the committed readback differs', (t) => {
  // External selection: the INSERT trigger corrupts the committed primary row.
  const external = makeService(t, 'readback-external');
  external.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
  external.service.store.db.exec(`CREATE TRIGGER r101_corrupt_external AFTER INSERT ON h416_provider_primary
    BEGIN UPDATE h416_provider_primary SET read_provider='corrupted-provider', write_provider='corrupted-provider'
    WHERE workspace_id=NEW.workspace_id; END;`);
  const preview = external.h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const mismatch = external.h.primarySelectApply(OWNER, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(mismatch.ok, false, JSON.stringify(mismatch));
  assert.equal(mismatch.code, 'primary-readback-mismatch');
  assert.equal(mismatch.wrote, true);
  assert.equal(mismatch.previewConsumed, true);
  assert.deepEqual(mismatch.expected, { primaryRead: 'dsh-memory-engine', primaryWrite: 'dsh-memory-engine' });
  assert.equal(mismatch.readback.primaryWrite, 'corrupted-provider');
  assert.equal(mismatch.readback.primaryRead, 'corrupted-provider');
  assert.equal(external.h.providerStatus(OWNER).primaryWrite, 'corrupted-provider');
  const replay = external.h.primarySelectApply(OWNER, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(replay.ok, false);
  assert.equal(replay.code, 'preview-not-found', 'a readback failure still consumes the preview');

  // Soulheart selection: performTakeoverTx inserts the primary row, then the
  // trigger corrupts it before the post-commit readback.
  const soulheart = makeService(t, 'readback-soulheart');
  addMemory(soulheart.service);
  soulheart.service.store.db.exec(`CREATE TRIGGER r101_corrupt_soulheart AFTER INSERT ON h416_provider_primary
    BEGIN UPDATE h416_provider_primary SET read_provider='corrupted-provider', write_provider='corrupted-provider'
    WHERE workspace_id=NEW.workspace_id; END;`);
  const previewH = soulheart.h.primarySelectPreview(OWNER, { providerId: 'soulheart' });
  assert.equal(previewH.ok, true, JSON.stringify(previewH));
  const mismatchH = soulheart.h.primarySelectApply(OWNER, {
    previewId: previewH.previewId, confirmationToken: previewH.confirmationToken, confirm: true,
  });
  assert.equal(mismatchH.ok, false, JSON.stringify(mismatchH));
  assert.equal(mismatchH.code, 'primary-readback-mismatch');
  assert.equal(mismatchH.wrote, true);
  assert.equal(mismatchH.previewConsumed, true);
  assert.deepEqual(mismatchH.expected, { primaryRead: 'soulheart', primaryWrite: 'soulheart' });
  assert.equal(mismatchH.readback.primaryWrite, 'corrupted-provider');
  assert.equal(soulheart.h.providerStatus(OWNER).primaryWrite, 'corrupted-provider');
});
