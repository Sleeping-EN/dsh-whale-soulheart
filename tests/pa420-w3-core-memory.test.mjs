import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createPortableArchive, validatePortableArchive, rebuildPortableArchive } from '../src/host/h-memory-416-archive.js';

const OWNER = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };
const T0 = Date.parse('2026-12-31T10:00:00+08:00');
const EVENT_AT = '2026-12-31T09:00:00+08:00';
const SESSION = 'session:session-s-a';

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-pa420-w3-core-${label}-`)); }
function cleanup(service, root) { try { service?.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} }

function claim(actor, target) {
  return {
    predicate: '对', objectText: '说过重要的话', occurredAt: EVENT_AT, certainty: 'confirmed',
    roles: [
      { role: 'actor', personId: actor, resolution: 'resolved' },
      { role: 'target', personId: target, resolution: 'resolved' },
    ],
  };
}

test('W3 core memory: protection keeps credibility/audience, never blocks owner deletion and is preserved by backup', () => {
  const root = mkroot('core');
  const clock = { t: T0 };
  let service = createHMemoryService({ dataDir: root, now: () => clock.t });
  let restored = null;
  let reopened = null;
  try {
    const shengen = service.personAdd(OWNER, { kind: 'user', displayName: '晟恩' });
    const xx = service.personAdd(OWNER, { kind: 'agent', displayName: '小小汐' });
    assert.equal(shengen.ok && xx.ok, true);
    const ids = { shengen: shengen.personId, xx: xx.personId };
    const core = service.addCandidate(OWNER, {
      content: '第一句话：晟恩叫小小汐', kind: 'event', importance: 'core', audience: ['owner', SESSION],
      utterance: { quotePolicy: 'reference-only', speakerPersonId: ids.shengen, listenerPersonId: ids.xx, occurredAt: EVENT_AT },
      claims: [claim(ids.shengen, ids.xx)],
    });
    assert.equal(core.ok, true, JSON.stringify(core));
    assert.equal(service.confirm(OWNER, core.memoryId).ok, true);
    const pact = service.addCandidate(OWNER, {
      content: '重要约定：每年一起看海', kind: 'rule', importance: 'important', audience: ['owner', SESSION],
      claims: [claim(ids.shengen, ids.xx)],
    });
    assert.equal(pact.ok, true, JSON.stringify(pact));
    assert.equal(service.confirm(OWNER, pact.memoryId).ok, true);

    // View: core/important are ordinary H records with explicit importance.
    const beforeCore = service.store.memoryRow(core.memoryId);
    assert.equal(beforeCore.importance, 'core');
    assert.equal(beforeCore.epistemic, 'user_stated');
    assert.equal(beforeCore.confidence, 'confirmed');
    assert.deepEqual(JSON.parse(beforeCore.audience), ['owner', SESSION]);
    const detailBefore = service.detail(OWNER, core.memoryId);
    assert.equal(detailBefore.memory.important, undefined);
    assert.equal(detailBefore.memory.importance, 'core');
    assert.equal(detailBefore.structured.claims.length, 1);
    assert.equal(detailBefore.history.length, 2);
    const briefBefore = service.verificationBrief(OWNER, core.memoryId);
    assert.equal(briefBefore.impactLevel, 'high');
    assert.equal(briefBefore.confidence, 'confirmed');
    assert.equal(briefBefore.verified, true);
    assert.equal(briefBefore.needsExplicitVerification, false);
    assert.equal(briefBefore.confidenceChanged, false);

    // Protection: pinned + protected are separate from locked and never widen
    // the audience or raise confidence/epistemic.
    const protectedCore = service.h416.setProtection(OWNER, core.memoryId, { pinned: true, protected: true, reason: '合成核心记忆' });
    assert.equal(protectedCore.ok, true, JSON.stringify(protectedCore));
    assert.equal(protectedCore.protected, true);
    assert.equal(protectedCore.pinned, true);
    assert.equal(protectedCore.locked, false);
    assert.equal(protectedCore.accessScopeUnchanged, true);
    const protectedPact = service.h416.setProtection(OWNER, pact.memoryId, { pinned: true, protected: true, reason: '合成重要约定' });
    assert.equal(protectedPact.ok, true);
    const afterProtect = service.store.memoryRow(core.memoryId);
    assert.equal(afterProtect.importance, 'core');
    assert.equal(afterProtect.epistemic, beforeCore.epistemic);
    assert.equal(afterProtect.confidence, beforeCore.confidence);
    assert.equal(afterProtect.locked, 0);
    assert.equal(afterProtect.content, beforeCore.content);
    assert.deepEqual(JSON.parse(afterProtect.audience), ['owner', SESSION], 'protection never widens or narrows the audience');
    const meta = service.h416.detail(OWNER, core.memoryId).meta;
    assert.equal(meta.pinned, true);
    assert.equal(meta.protected, true);
    assert.equal(meta.protectionReason, '合成核心记忆');
    const briefAfter = service.verificationBrief(OWNER, core.memoryId);
    assert.equal(briefAfter.impactLevel, 'high');
    assert.equal(briefAfter.confidence, beforeCore.confidence, 'protection never upgrades confidence');
    assert.equal(briefAfter.confidenceChanged, false);
    assert.equal(briefAfter.epistemic, beforeCore.epistemic);

    // Autonomous reinforcement is blocked while protection is on.
    service.h416.setPolicy(OWNER, {
      discoveryEnabled: true, autoMemoryEnabled: true, autoReinforceEnabled: true, allowedSources: ['conversation'],
    });
    assert.equal(service.grant(OWNER, { subjectId: 'agent:session-s-a', actions: ['reinforce'], purposes: ['learn'], expiresAt: null }).ok, true);
    assert.equal(service.grant(OWNER, { subjectId: 'agent:session-s-a', actions: ['read', 'context'], purposes: ['chat'], expiresAt: null }).ok, true);
    const blocked = service.h416.autonomousReinforce(OWNER, {
      actor: 'agent:session-s-a', purpose: 'learn', contextAudience: SESSION,
      memoryId: core.memoryId, evidenceEventId: 'w3-protect-1', basis: '合成复核依据',
    });
    assert.equal(blocked.code, 'user-protected');
    assert.equal(service.store.memoryRow(core.memoryId).recall_weight, beforeCore.recall_weight);

    // Backup/rebuild preserves protection, content, importance and audience,
    // but never revives old grants or context authorization.
    const backupResult = createPortableArchive({
      store: service.store, workspaceId: 'ws-a', mode: 'backup', now: () => clock.t, ext: service.h416,
    });
    assert.equal(backupResult.ok, true, JSON.stringify(backupResult));
    assert.equal(validatePortableArchive(backupResult.archive).ok, true);
    const target = path.join(root, 'rebuilt-target');
    const rebuilt = rebuildPortableArchive({ archive: backupResult.archive, rootDir: target, now: () => clock.t });
    assert.equal(rebuilt.ok, true, JSON.stringify(rebuilt));
    assert.equal(rebuilt.verified, true);
    assert.equal(rebuilt.grantsInactive, true);
    assert.equal(rebuilt.authorizationRestored, false);
    restored = createHMemoryService({ dataDir: target, now: () => clock.t });
    const restoredRow = restored.store.memoryRow(core.memoryId);
    assert.equal(restoredRow.content, '第一句话：晟恩叫小小汐');
    assert.equal(restoredRow.importance, 'core');
    assert.equal(restoredRow.confidence, beforeCore.confidence);
    assert.equal(restoredRow.epistemic, beforeCore.epistemic);
    assert.deepEqual(JSON.parse(restoredRow.audience), ['owner', SESSION]);
    const restoredMeta = restored.h416.detail(OWNER, core.memoryId).meta;
    assert.equal(restoredMeta.pinned, true);
    assert.equal(restoredMeta.protected, true);
    assert.equal(restoredMeta.protectionReason, '合成核心记忆');
    assert.equal(restored.store.memoryRow(pact.memoryId).importance, 'important');
    const restoredGrants = restored.store.db.prepare('SELECT status FROM grants').all();
    assert.equal(restoredGrants.length >= 2, true);
    assert.equal(restoredGrants.every((grant) => grant.status === 'inactive-import'), true);
    assert.equal(restored.h416.policy('ws-a').contextEnabled, false);
    assert.equal(restored.h416.contextForSession('session-s-a', '第一句话').text, '', 'old grants are not revived');
    assert.equal(restored.store.searchMemory({
      actor: 'agent:session-s-a', query: '第一句话', purpose: 'chat', contextAudience: SESSION, includeHistory: true,
    }).total, 0, 'an inactive imported grant cannot read current or historical rows');

    // Old snapshot captured before deletion must not resurrect the deleted
    // protected memory/claims/utterances after the owner explicitly deletes it.
    const snapshot = service.exportScope(OWNER).package;
    assert.equal(JSON.stringify(snapshot).includes('第一句话：晟恩叫小小汐'), true);
    const delPreview = service.deletePreview(OWNER, core.memoryId);
    assert.equal(delPreview.ok, true, 'protection never blocks owner deletion preview');
    assert.equal(delPreview.confirmable, true);
    const deleted = service.deleteMemory(OWNER, core.memoryId, { confirm: true, purgeSourceCopies: true });
    assert.equal(deleted.ok, true, JSON.stringify(deleted));
    assert.equal(service.detail(OWNER, core.memoryId).code, 'not-found');
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM claims WHERE memory_id=?').get(core.memoryId).n, 0);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM utterance_events WHERE memory_id=?').get(core.memoryId).n, 0);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM memory_versions WHERE memory_id=?').get(core.memoryId).n, 0);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM tombstones WHERE kind=? AND object_id=?').get('memory', core.memoryId).n, 1);
    assert.equal(service.store.getHistory({ memoryId: core.memoryId, actor: 'ws-a' }).code, 'not-found');
    assert.equal(service.store.memoryRow(pact.memoryId).status, 'active', 'deleting one core memory never touches another');

    service.close();
    service = null;
    for (const suffix of ['', '-wal', '-shm']) {
      try { fs.rmSync(path.join(root, `h-memory.sqlite${suffix}`), { force: true }); } catch { /* absent */ }
    }
    assert.equal(fs.existsSync(path.join(root, 'tombstone-guard.json')), true);
    reopened = createHMemoryService({ dataDir: root, now: () => clock.t });
    const imported = reopened.importApply(OWNER, snapshot, { confirm: true, acknowledgeSnapshotRisk: true });
    assert.equal(imported.ok, true, JSON.stringify(imported));
    assert.equal(reopened.detail(OWNER, core.memoryId).code, 'not-found', 'old snapshot never resurrects the deleted memory');
    assert.equal(reopened.store.db.prepare('SELECT COUNT(*) AS n FROM claims WHERE memory_id=?').get(core.memoryId).n, 0);
    assert.equal(reopened.store.db.prepare('SELECT COUNT(*) AS n FROM utterance_events WHERE memory_id=?').get(core.memoryId).n, 0);
    assert.equal(JSON.stringify(reopened.exportScope(OWNER).package).includes('第一句话：晟恩叫小小汐'), false);
    assert.equal(reopened.view(OWNER).summary.counts.all, 1, 'only the non-deleted convention is imported back');
    assert.equal(reopened.store.memoryRow(pact.memoryId).content, '重要约定：每年一起看海');
  } finally {
    try { restored?.close(); } catch {}
    try { reopened?.close(); } catch {}
    try { service?.close(); } catch {}
    try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
  }
});
