import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createIntegrationService } from '../src/host/integration-service.js';

const WS = 'ws_w2_provider';
const PURPOSE = 'w2-provider-purpose';
const FISH_A = 'fish_w2_provider_a';
const NOW = Date.parse('2026-12-30T10:00:00.000Z');
const OWNER = { workspaceId: WS, sessionId: 'session-owner', contextAudience: 'owner' };
const INTEGRATION_SCOPE = { workspaceId: WS, sessionId: 'session-owner', contextAudience: 'owner' };

function mkroot(t) {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-w2-provider-'));
}
function binding(ownerId, sessionId) {
  return { ok: true, binding: { ownerId, workspaceId: WS, sessionId, channelKey: `${WS}|${sessionId}`,
    channelId: `ch-${sessionId}`, channelRevision: 1 } };
}
function makeService(t, label, { withBinding = true } = {}) {
  const root = mkroot(t);
  const map = { 'session-a': binding(FISH_A, 'session-a') };
  const service = createHMemoryService({
    dataDir: path.join(root, label), now: () => NOW,
    ...(withBinding ? { resolveBinding: (sessionId) => map[sessionId] ?? { ok: false, code: 'channel-not-bound' } } : {}),
  });
  t.after(() => {
    try { service.close(); } catch { /* ignore */ }
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best effort */ }
  });
  return { root, service, h: service.h416 };
}
function addUsableMemory(service, content = '合成主库读回 可用副本 海盐气泡') {
  const created = service.addCandidate(OWNER, { content, audience: ['owner'] });
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(service.confirm(OWNER, created.memoryId).ok, true);
  return created.memoryId;
}
function enableContext(service, { contextEnabled = true, grant = true, actions = ['context', 'read'] } = {}) {
  const h = service.h416;
  const policy = h.setPolicy(OWNER, {
    discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: true,
    contextEnabled, contextPurpose: PURPOSE, allowedSources: ['conversation'],
  });
  assert.equal(policy.ok, true, JSON.stringify(policy));
  if (!grant) return null;
  const created = service.grant(OWNER, { subjectId: 'agent:session-a', actions, purposes: [PURPOSE] });
  assert.equal(created.ok, true, JSON.stringify(created));
  return created.grantId;
}
function assertDetectionStaysHonest(status) {
  assert.equal(status.externalDetectorAvailable, false);
  assert.equal(status.stateSource, 'owner-manual-declaration');
  assert.equal(status.externalInjectionObservable, false);
  assert.equal(status.globalDeduplicationGuaranteed, false);
  assert.equal(typeof status.possibleDuplicateInjectionNote, 'string');
  assert.ok(status.possibleDuplicateInjectionNote.includes('not detection'));
}
function makeIntegration(t, installContext, label = 'integration') {
  const root = mkroot(t);
  t.after(() => { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best effort */ } });
  return createIntegrationService({
    statePath: path.join(root, `${label}-state.json`), now: () => NOW,
    ...(installContext === undefined ? {} : { installContext }),
  });
}

test('W2 providerStatus exposes undecided/no-auto hints and preserves manual-declaration honesty', (t) => {
  const { service, h } = makeService(t, 'hints');
  let status = h.providerStatus(OWNER);
  assert.equal(status.ok, true, JSON.stringify(status));
  assert.equal(status.primaryWrite, null);
  assert.equal(status.primaryRead, null);
  assert.equal(status.primaryUndecided, true);
  assert.equal(status.autoPromotionOnFirstObserve, false);
  assert.equal(status.primarySelection.state, 'undecided');
  assert.equal(status.primarySelection.undecided, true);
  assert.equal(status.primarySelection.needsConfirmation, false);
  assert.equal(status.hContextInjectionEnabled, false);
  assert.equal(status.hContextInjectionPossible, false);
  assert.equal(status.possibleDuplicateInjection, false);
  assertDetectionStaysHonest(status);

  const first = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active',
    copyAt: new Date(NOW).toISOString(), note: '合成提供者正常' });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.autoPromotedPrimary, false, 'observing a provider never selects a primary (R1-01)');
  assert.equal(first.primaryWrite, null);
  assert.equal(first.primaryRead, null);
  assert.equal(first.primaryUndecided, true);
  assert.equal(first.primarySelection.state, 'undecided');
  assert.equal(first.observation.primaryWritten, false);
  const audit = service.store.db.prepare("SELECT * FROM h416_events WHERE workspace_id=? AND kind='provider-auto-primary'").all(WS);
  assert.equal(audit.length, 0);
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_provider_primary').get().n, 0);
  status = h.providerStatus(OWNER);
  assert.equal(status.primaryUndecided, true);
  assert.equal(status.autoPromotionOnFirstObserve, false);
  assert.equal(status.primaryWrite, null);

  const second = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.equal(second.autoPromotedPrimary, false);
  assert.equal(second.primaryWrite, null);
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_events WHERE workspace_id=? AND kind='provider-auto-primary'").get(WS).n, 0);

  // Unknown status never creates a primary row or an audit event.
  const fresh = makeService(t, 'unknown-first');
  const unknown = fresh.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'unknown' });
  assert.equal(unknown.ok, true, JSON.stringify(unknown));
  assert.equal(unknown.autoPromotedPrimary, false);
  assert.equal(unknown.primaryWrite, null);
  assert.equal(unknown.primaryUndecided, true);
  assert.equal(fresh.h.providerStatus(OWNER).primaryWrite, null);
  assert.equal(fresh.service.store.db.prepare("SELECT COUNT(*) AS n FROM h416_events WHERE workspace_id=? AND kind='provider-auto-primary'").get(WS).n, 0);
  const later = fresh.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
  assert.equal(later.autoPromotedPrimary, false);
  assert.equal(later.primaryWrite, null);
  assert.equal(later.primarySelection.state, 'undecided');
});

test('W2 possibleDuplicateInjection turns true only for external primary + H context policy + active context grant', (t) => {
  const { service, h } = makeService(t, 'duplicate');
  h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
  const selectPreview = h.primarySelectPreview(OWNER, { providerId: 'dsh-memory-engine' });
  assert.equal(selectPreview.ok, true, JSON.stringify(selectPreview));
  const selected = h.primarySelectApply(OWNER, {
    previewId: selectPreview.previewId, confirmationToken: selectPreview.confirmationToken, confirm: true,
  });
  assert.equal(selected.ok, true, JSON.stringify(selected));
  assert.equal(h.providerStatus(OWNER).primaryWrite, 'dsh-memory-engine');

  // Policy only: H could not inject yet.
  enableContext(service, { grant: false });
  let status = h.providerStatus(OWNER);
  assert.equal(status.hContextInjectionEnabled, true);
  assert.equal(status.hContextInjectionPossible, false);
  assert.equal(status.possibleDuplicateInjection, false);
  assertDetectionStaysHonest(status);

  // Policy + active context grant bound to a session: both providers may inject.
  const grantId = enableContext(service, { grant: true });
  status = h.providerStatus(OWNER);
  assert.equal(status.hContextInjectionEnabled, true);
  assert.equal(status.hContextInjectionPossible, true);
  assert.equal(status.possibleDuplicateInjection, true);
  assertDetectionStaysHonest(status);
  assert.equal(status.primaryWrite, 'dsh-memory-engine', 'the warning never changes the primary provider');

  // Revoking the grant removes the warning.
  assert.equal(service.revokeGrant(OWNER, grantId).ok, true);
  status = h.providerStatus(OWNER);
  assert.equal(status.hContextInjectionPossible, false);
  assert.equal(status.possibleDuplicateInjection, false);

  // A read-only grant is not a context grant.
  enableContext(service, { grant: true, actions: ['read'] });
  status = h.providerStatus(OWNER);
  assert.equal(status.hContextInjectionEnabled, true);
  assert.equal(status.hContextInjectionPossible, false);
  assert.equal(status.possibleDuplicateInjection, false);

  // Turning H context policy off removes the warning even with a context grant.
  enableContext(service, { contextEnabled: false, grant: true, actions: ['context'] });
  status = h.providerStatus(OWNER);
  assert.equal(status.hContextInjectionEnabled, false);
  assert.equal(status.hContextInjectionPossible, false);
  assert.equal(status.possibleDuplicateInjection, false);

  // Once H becomes primary, the external-primary duplicate warning is off.
  enableContext(service, { contextEnabled: true, grant: true, actions: ['context', 'read'] });
  addUsableMemory(service);
  const preview = h.takeoverPreview(OWNER);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const taken = h.takeoverApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(taken.ok, true, JSON.stringify(taken));
  assert.equal(taken.primaryWrite, 'soulheart');
  status = h.providerStatus(OWNER);
  assert.equal(status.primaryWrite, 'soulheart');
  assert.equal(status.hContextInjectionEnabled, true);
  assert.equal(status.hContextInjectionPossible, true);
  assert.equal(status.possibleDuplicateInjection, false);
});

test('W2 takeoverApply and providerRestoreApply return readback and fail with primary-readback-mismatch on inconsistent readback', (t) => {
  // Normal takeover readback.
  const normal = makeService(t, 'readback-normal');
  normal.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active', uncoveredScope: '合成范围' });
  const memoryId = addUsableMemory(normal.service);
  const preview = normal.h.takeoverPreview(OWNER);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const taken = normal.h.takeoverApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(taken.ok, true, JSON.stringify(taken));
  assert.equal(taken.primaryWrite, 'soulheart');
  assert.equal(taken.readback.primaryWrite, 'soulheart');
  assert.equal(taken.readback.primaryRead, 'soulheart');
  assert.equal(taken.readback.primaryUndecided, false);
  assert.equal(taken.readback.autoPromotionOnFirstObserve, false);
  assert.equal(taken.readback.externalDetectorAvailable, false);
  assert.equal(taken.readback.stateSource, 'owner-manual-declaration');
  assert.equal(taken.readback.externalInjectionObservable, false);
  assert.equal(taken.readback.globalDeduplicationGuaranteed, false);
  const hProvider = taken.readback.providers.find((provider) => provider.providerId === 'soulheart');
  assert.equal(hProvider.status, 'primary');
  assert.equal(hProvider.writable, true);
  assert.equal(taken.oldProviderDisabled, false);
  assert.equal(normal.h.providerStatus(OWNER).primaryWrite, taken.readback.primaryWrite);

  // Normal restore readback.
  normal.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
  const restorePreview = normal.h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
  assert.equal(restorePreview.ok, true, JSON.stringify(restorePreview));
  const restored = normal.h.providerRestoreApply(OWNER, {
    previewId: restorePreview.previewId, confirmationToken: restorePreview.confirmationToken, confirm: true,
  });
  assert.equal(restored.ok, true, JSON.stringify(restored));
  assert.equal(restored.primaryWrite, 'dsh-memory-engine');
  assert.equal(restored.readback.primaryWrite, 'dsh-memory-engine');
  assert.equal(restored.readback.primaryRead, 'dsh-memory-engine');
  assert.equal(restored.wroteBack, false);
  assert.equal(restored.deletedHContent, false);
  assert.equal(restored.readback.providers.find((provider) => provider.providerId === 'soulheart').status, 'standby');
  assert.equal(normal.h.providerStatus(OWNER).primaryWrite, restored.readback.primaryWrite);
  assert.equal(normal.service.store.memoryRow(memoryId).content, '合成主库读回 可用副本 海盐气泡');

  // Simulate takeover readback mismatch at the SQLite layer: the committed row
  // is corrupted right after the takeover insert, so the post-commit re-read
  // cannot match the expected 'soulheart' primary.
  const corruptTakeover = makeService(t, 'readback-corrupt-takeover');
  addUsableMemory(corruptTakeover.service);
  corruptTakeover.service.store.db.exec(`CREATE TRIGGER w2_corrupt_takeover AFTER INSERT ON h416_provider_primary
    BEGIN UPDATE h416_provider_primary SET read_provider='corrupted-provider', write_provider='corrupted-provider'
    WHERE workspace_id=NEW.workspace_id; END;`);
  const corruptPreview = corruptTakeover.h.takeoverPreview(OWNER);
  assert.equal(corruptPreview.ok, true, JSON.stringify(corruptPreview));
  const mismatch = corruptTakeover.h.takeoverApply(OWNER, {
    previewId: corruptPreview.previewId, confirmationToken: corruptPreview.confirmationToken, confirm: true,
  });
  assert.equal(mismatch.ok, false, JSON.stringify(mismatch));
  assert.equal(mismatch.code, 'primary-readback-mismatch');
  assert.equal(mismatch.wrote, true);
  assert.equal(mismatch.previewConsumed, true);
  assert.deepEqual(mismatch.expected, { primaryRead: 'soulheart', primaryWrite: 'soulheart' });
  assert.equal(mismatch.readback.primaryWrite, 'corrupted-provider');
  assert.equal(mismatch.readback.primaryRead, 'corrupted-provider');
  assert.equal(corruptTakeover.h.providerStatus(OWNER).primaryWrite, 'corrupted-provider');
  const replay = corruptTakeover.h.takeoverApply(OWNER, {
    previewId: corruptPreview.previewId, confirmationToken: corruptPreview.confirmationToken, confirm: true,
  });
  assert.equal(replay.ok, false);
  assert.equal(replay.code, 'preview-not-found', 'a readback failure still consumes the preview');

  // Simulate restore readback mismatch: the update reverts to soulheart, so the
  // H-only restore preview must not be reported as a successful switch.
  const corruptRestore = makeService(t, 'readback-corrupt-restore');
  corruptRestore.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active' });
  addUsableMemory(corruptRestore.service, '合成基线记忆 可接管');
  const takePreview = corruptRestore.h.takeoverPreview(OWNER);
  const take = corruptRestore.h.takeoverApply(OWNER, {
    previewId: takePreview.previewId, confirmationToken: takePreview.confirmationToken, confirm: true,
  });
  assert.equal(take.ok, true, JSON.stringify(take));
  const hOnlyId = addUsableMemory(corruptRestore.service, '合成仅 H 增量 不反写');
  corruptRestore.h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'restored' });
  const restorePreview2 = corruptRestore.h.restorePreview(OWNER, { targetProvider: 'dsh-memory-engine' });
  assert.equal(restorePreview2.ok, true, JSON.stringify(restorePreview2));
  corruptRestore.service.store.db.exec(`CREATE TRIGGER w2_corrupt_restore AFTER UPDATE ON h416_provider_primary
    BEGIN UPDATE h416_provider_primary SET read_provider='soulheart', write_provider='soulheart'
    WHERE workspace_id=NEW.workspace_id; END;`);
  const restoreMismatch = corruptRestore.h.providerRestoreApply(OWNER, {
    previewId: restorePreview2.previewId, confirmationToken: restorePreview2.confirmationToken, confirm: true,
  });
  assert.equal(restoreMismatch.ok, false, JSON.stringify(restoreMismatch));
  assert.equal(restoreMismatch.code, 'primary-readback-mismatch');
  assert.equal(restoreMismatch.wrote, true);
  assert.equal(restoreMismatch.previewConsumed, true);
  assert.deepEqual(restoreMismatch.expected, { primaryRead: 'dsh-memory-engine', primaryWrite: 'dsh-memory-engine' });
  assert.equal(restoreMismatch.readback.primaryWrite, 'soulheart');
  assert.equal(restoreMismatch.wroteBack, false);
  assert.equal(restoreMismatch.deletedHContent, false);
  assert.deepEqual(restoreMismatch.hOnlyPreserved, [hOnlyId]);
  assert.equal(corruptRestore.h.providerStatus(OWNER).primaryWrite, 'soulheart');
  assert.equal(corruptRestore.service.store.memoryRow(hOnlyId).content, '合成仅 H 增量 不反写');
});

test('W2 adoption recommendation only recommends native-h for a fresh install without provider/H data/legacy batches and never writes', async (t) => {
  const scope = INTEGRATION_SCOPE;
  const fresh = await makeIntegration(t, {
    fresh: true, hasExistingMemoryData: false, hasLegacyBatches: false, hasExistingProvider: false,
  }, 'fresh').adoptionPreview({ scope });
  assert.equal(fresh.ok, true, JSON.stringify(fresh));
  assert.equal(fresh.memory.mode, 'keep-external', 'the default memoryMode is unchanged');
  assert.equal(fresh.memory.recommendation.mode, 'native-h');
  assert.equal(fresh.memory.recommendation.writes, false);
  assert.equal(fresh.memory.recommendation.requiresOwnerDecision, true);
  assert.equal(fresh.memory.recommendation.reason, 'fresh-install-no-existing-provider-or-memory-data');
  assert.equal(fresh.memory.autoWrite, false);
  assert.equal(fresh.memory.autoSync, false);
  assert.equal(fresh.memory.globalDedupeClaimed, false);

  // Explicit memoryMode is passed through unchanged; recommendation writes nothing.
  const chosen = await makeIntegration(t, {
    fresh: true, hasExistingMemoryData: false, hasLegacyBatches: false, hasExistingProvider: false,
  }, 'chosen').adoptionPreview({ scope, memoryMode: 'native-h' });
  assert.equal(chosen.ok, true, JSON.stringify(chosen));
  assert.equal(chosen.memory.mode, 'native-h');
  assert.equal(chosen.memory.recommendation.mode, 'native-h');

  const cases = [
    [{ fresh: true, hasExistingMemoryData: false, hasLegacyBatches: false, hasExistingProvider: true }, 'existing-provider'],
    [{ fresh: true, hasExistingMemoryData: true, hasLegacyBatches: false, hasExistingProvider: false }, 'existing-memory-data'],
    [{ fresh: true, hasExistingMemoryData: false, hasLegacyBatches: true, hasExistingProvider: false }, 'legacy-batches'],
    [{ fresh: false, hasExistingMemoryData: false, hasLegacyBatches: false, hasExistingProvider: false }, 'not-fresh-install'],
    [{ fresh: false, hasExistingMemoryData: true, hasLegacyBatches: false, hasExistingProvider: true }, 'not-fresh-install+existing-provider+existing-memory-data'],
  ];
  for (const [installContext, expectedReason] of cases) {
    const built = await makeIntegration(t, installContext, `case-${expectedReason.replace(/\+/g, '-')}`).adoptionPreview({ scope });
    assert.equal(built.ok, true, JSON.stringify(built));
    assert.equal(built.memory.recommendation.mode, null, expectedReason);
    assert.equal(built.memory.recommendation.writes, false);
    assert.equal(built.memory.recommendation.requiresOwnerDecision, true);
    assert.equal(built.memory.recommendation.reason, expectedReason);
    assert.equal(built.memory.mode, 'keep-external');
  }

  const missing = await makeIntegration(t, undefined, 'missing').adoptionPreview({ scope });
  assert.equal(missing.ok, true, JSON.stringify(missing));
  assert.equal(missing.memory.recommendation.mode, null);
  assert.equal(missing.memory.recommendation.writes, false);
  assert.equal(missing.memory.recommendation.requiresOwnerDecision, true);
  assert.equal(missing.memory.recommendation.reason, 'install-context-unavailable');

  const incomplete = await makeIntegration(t, { fresh: true }, 'incomplete').adoptionPreview({ scope });
  assert.equal(incomplete.ok, true, JSON.stringify(incomplete));
  assert.equal(incomplete.memory.recommendation.mode, null);
  assert.equal(incomplete.memory.recommendation.reason, 'install-context-incomplete');
  assert.equal(incomplete.memory.recommendation.writes, false);
});

test('W2 real H install facts, recommendation and upgrade/keep-existing-provider do not write primary or memoryMode', async (t) => {
  const { root, service, h } = makeService(t, 'install');
  const statePath = path.join(root, 'integration-state.json');
  const integrationFor = (installContext) => createIntegrationService({ statePath, now: () => NOW, installContext });

  // Fresh empty H: no provider/H data/legacy batches; recommendation is advisory only.
  let facts = service.installFacts();
  assert.deepEqual(facts, { ok: true, hasExistingProvider: false, hasExistingMemoryData: false, hasLegacyBatches: false });
  const fresh = await integrationFor({
    fresh: true, ...factsFields(facts),
  }).adoptionPreview({ scope: INTEGRATION_SCOPE });
  assert.equal(fresh.ok, true, JSON.stringify(fresh));
  assert.equal(fresh.memory.recommendation.mode, 'native-h');
  assert.equal(h.providerStatus(OWNER).primaryWrite, null);
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_provider_primary').get().n, 0);
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_providers').get().n, 0);
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_policy').get().n, 0);
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 0);
  assert.equal(fs.existsSync(statePath), false, 'preview never writes integration state');

  // Existing H memory data blocks the fresh-install recommendation.
  addUsableMemory(service);
  facts = service.installFacts();
  assert.equal(facts.hasExistingMemoryData, true);
  assert.equal(facts.hasExistingProvider, false);
  let built = await integrationFor({ fresh: true, ...factsFields(facts) }).adoptionPreview({ scope: INTEGRATION_SCOPE });
  assert.equal(built.memory.recommendation.mode, null);
  assert.equal(built.memory.recommendation.reason, 'existing-memory-data');
  assert.equal(h.providerStatus(OWNER).primaryWrite, null);
  assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM h416_provider_primary').get().n, 0);

  // An existing declared provider blocks the recommendation and is never changed.
  const observed = h.observeProvider(OWNER, { providerId: 'dsh-memory-engine', status: 'active',
    copyAt: new Date(NOW).toISOString(), uncoveredScope: '合成旧范围' });
  assert.equal(observed.autoPromotedPrimary, false);
  assert.equal(observed.primaryWrite, null);
  const primaryBefore = JSON.stringify(service.store.db.prepare('SELECT * FROM h416_provider_primary WHERE workspace_id=?').all(WS));
  const providersBefore = JSON.stringify(service.store.db.prepare('SELECT * FROM h416_providers WHERE workspace_id=? ORDER BY provider_id').all(WS));
  facts = service.installFacts();
  assert.equal(facts.hasExistingProvider, true);
  assert.equal(facts.hasExistingMemoryData, true);
  built = await integrationFor({ fresh: true, ...factsFields(facts) }).adoptionPreview({ scope: INTEGRATION_SCOPE });
  assert.equal(built.memory.recommendation.mode, null);
  assert.equal(built.memory.recommendation.reason, 'existing-provider+existing-memory-data');
  const upgrade = await integrationFor({ fresh: false, ...factsFields(facts) }).adoptionPreview({ scope: INTEGRATION_SCOPE });
  assert.equal(upgrade.ok, true, JSON.stringify(upgrade));
  assert.equal(upgrade.memory.recommendation.mode, null);
  assert.equal(upgrade.memory.recommendation.reason, 'not-fresh-install+existing-provider+existing-memory-data');
  assert.equal(upgrade.memory.mode, 'keep-external');
  assert.equal(JSON.stringify(service.store.db.prepare('SELECT * FROM h416_provider_primary WHERE workspace_id=?').all(WS)), primaryBefore,
    'recommendation/preview never touches h416_provider_primary');
  assert.equal(JSON.stringify(service.store.db.prepare('SELECT * FROM h416_providers WHERE workspace_id=? ORDER BY provider_id').all(WS)), providersBefore,
    'recommendation/preview never touches h416_providers');
  assert.equal(h.providerStatus(OWNER).primaryWrite, null);

  // Legacy batches are also existing data and block the recommendation.
  const legacy = makeService(t, 'install-legacy');
  const raw = JSON.stringify([{ id: 'legacy-w2-1', text: '合成旧批次记忆 贝壳', kind: '印象',
    ts: Date.parse('2026-05-01T00:00:00.000Z'), heat: 2, emotion: [], boosts: 0,
    createdAt: Date.parse('2026-05-02T00:00:00.000Z'), who: '合成人物甲', pinned: false, weight: 0.8 }]);
  const legacyPreview = legacy.service.previewLegacy(OWNER, { rawText: raw, sourceLibraryId: 'w2-legacy' });
  assert.equal(legacyPreview.ok, true, JSON.stringify(legacyPreview));
  const applied = legacy.service.applyLegacy(OWNER, {
    previewId: legacyPreview.previewId, confirmationToken: legacyPreview.confirmationToken, confirm: true, rawText: raw,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const legacyFacts = legacy.service.installFacts();
  assert.equal(legacyFacts.hasLegacyBatches, true);
  assert.equal(legacyFacts.hasExistingMemoryData, true);
  assert.equal(legacyFacts.hasExistingProvider, false);
  const legacyIntegration = await createIntegrationService({
    statePath: path.join(legacy.root, 'integration-state.json'), now: () => NOW,
    installContext: { fresh: true, ...factsFields(legacyFacts) },
  }).adoptionPreview({ scope: INTEGRATION_SCOPE });
  assert.equal(legacyIntegration.ok, true, JSON.stringify(legacyIntegration));
  assert.equal(legacyIntegration.memory.recommendation.mode, null);
  assert.equal(legacyIntegration.memory.recommendation.reason, 'existing-memory-data+legacy-batches');
  assert.equal(legacy.h.providerStatus(OWNER).primaryWrite, null);
});

function factsFields(facts) {
  return {
    hasExistingMemoryData: facts.hasExistingMemoryData,
    hasLegacyBatches: facts.hasLegacyBatches,
    hasExistingProvider: facts.hasExistingProvider,
  };
}
