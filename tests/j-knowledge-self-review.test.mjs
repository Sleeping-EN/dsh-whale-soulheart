import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createJKnowledgeService } from '../src/host/j-knowledge-service.js';
import { openJKnowledgeStore } from '../src/host/j-knowledge-store.js';
import { createAHeartbeatService } from '../src/host/a-heartbeat-service.js';

const NOW0 = Date.parse('2026-12-27T12:00:00+08:00');
const OWNER = { workspaceId: 'ws-a', contextAudience: 'owner' };
function rootDir(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-j-self-${label}-`)); }
function cleanup(service, root) { try { service?.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } catch {} }
function packageAt(dir, { packageId, domainHint = 'manual', extraFiles = [] } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const files = [{ path: 'manual.md', sourceKey: `${domainHint}-manual`, version: '1.0', title: `${domainHint} 手册`, topics: ['摄影'],
    content: '# 手册\n\n## 基础\n摄影 曝光 学习。\n\n## 曝光\n快门速度越慢，进光量越多。\n' }, ...extraFiles];
  for (const file of files) fs.writeFileSync(path.join(dir, file.path), file.content, 'utf8');
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ format: 'soulheart-j-package', schemaVersion: 1, packageId: packageId ?? domainHint, packageVersion: '1.0.0', publisher: 'synthetic', license: 'CC0-1.0',
    files: files.map(({ content: _content, ...rest }) => rest) }));
}
function importPackage(service, owner, dir, domainId) {
  const p = service.importPreview(owner, { path: dir, domainId }); assert.equal(p.ok, true, JSON.stringify(p));
  const a = service.importApply(owner, { previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a)); return { preview: p, applied: a };
}

test('J import mid-transaction fault rolls back the whole batch and the same preview can retry after the fault clears', () => {
  const root = rootDir('rollback'); const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => NOW0 });
  try {
    const pkg = path.join(root, 'pkg'); packageAt(pkg, { packageId: 'rollback', domainHint: 'rbtest' });
    const p = service.importPreview(OWNER, { path: pkg, domainId: 'photo' }); assert.equal(p.ok, true);
    service.store.faults.failAfterImportSource = true;
    const failed = service.importApply(OWNER, { previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
    assert.equal(failed.ok, false); assert.equal(failed.code, 'j-import-write-failed');
    assert.equal(service.view(OWNER).summary.sourceCount, 0, 'nothing from the failed batch is visible');
    assert.equal(service.importBatches(OWNER).items.length, 0, 'no half-written import batch remains');
    service.store.faults.failAfterImportSource = false;
    const retry = service.importApply(OWNER, { previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
    assert.equal(retry.ok, true); assert.equal(retry.counts.inserted, 1); assert.equal(service.view(OWNER).summary.sourceCount, 1);
    const found = service.search(OWNER, { query: '进光量' }); assert.ok(found.items.length >= 1);
    assert.equal(found.items[0].provider, 'local-markdown');
    const full = service.get(OWNER, found.items[0].sectionId); assert.equal(full.provider, 'local-markdown');
    const verified = service.verify(OWNER, { claim: '摄影' }); assert.ok(verified.evidence.some((e) => e.provider === 'local-markdown'));
  } finally { cleanup(service, root); }
});

test('J confirm is idempotent across two independent service/SQLite connections with separate preview tokens', () => {
  const root = rootDir('dupe'); const dataDir = path.join(root, 'store');
  const one = createJKnowledgeService({ dataDir, now: () => NOW0 }); const two = createJKnowledgeService({ dataDir, now: () => NOW0 });
  try {
    const pkg = path.join(root, 'pkg'); packageAt(pkg, { domainHint: 'dupe' });
    const p1 = one.importPreview(OWNER, { path: pkg, domainId: 'photo' }); const p2 = two.importPreview(OWNER, { path: pkg, domainId: 'photo' });
    assert.equal(p1.ok, true); assert.equal(p2.ok, true);
    const a1 = one.importApply(OWNER, { previewId: p1.previewId, confirmationToken: p1.confirmationToken, confirm: true });
    const a2 = two.importApply(OWNER, { previewId: p2.previewId, confirmationToken: p2.confirmationToken, confirm: true });
    assert.equal(a1.ok, true); assert.equal(a1.counts.inserted, 1);
    assert.equal(a2.ok, true); assert.equal(a2.counts.inserted, 0); assert.equal(a2.counts.duplicate, 1);
    assert.equal(one.view(OWNER).summary.sourceCount, 1, 'two tokens cannot create two source copies');
  } finally { cleanup(one, root); try { two.close(); } catch {} }
});

test('J two-connection undo: a lock between preview and apply yields stale; inside BEGIN IMMEDIATE the other connection cannot write after recheck', () => {
  const root = rootDir('two-conn'); const dataDir = path.join(root, 'store');
  const service = createJKnowledgeService({ dataDir, now: () => NOW0 }); let other = null;
  try {
    const pkg = path.join(root, 'pkg'); packageAt(pkg, { domainHint: 'twoconn', extraFiles: [{
      path: 'second.md', sourceKey: 'twoconn-second', version: '1.0', title: 'twoconn second', content: '# second\n\n## s\n摄影 second content。\n' }] });
    const { applied } = importPackage(service, OWNER, pkg, 'photo');
    const sources = service.listSources(OWNER).items; assert.equal(sources.length, 2);
    other = openJKnowledgeStore({ rootDir: dataDir, now: () => NOW0 });
    other.db.exec('PRAGMA busy_timeout=0');
    const otherOwner = { workspaceId: 'ws-a', contextAudience: 'owner' };
    const before = service.undoPreview(OWNER, applied.batchId); assert.equal(before.deletable.length, 2);
    assert.equal(other.setLocked(otherOwner, sources[0].sourceId, true).ok, true);
    const stale = service.undoApply(OWNER, { undoPreviewId: before.undoPreviewId, undoConfirmationToken: before.undoConfirmationToken, batchId: applied.batchId, confirm: true });
    assert.equal(stale.ok, false); assert.equal(stale.code, 'j-undo-stale');
    assert.equal(service.listSources(OWNER).items.length, 2, 'a lock made by the second connection prevents the old preview from deleting');
    assert.equal(other.setLocked(otherOwner, sources[0].sourceId, false).ok, true);
    const fresh = service.undoPreview(OWNER, applied.batchId); assert.equal(fresh.deletable.length, 2);
    let probe = null;
    service.store.faults.afterUndoRecheck = () => {
      try { other.setLocked(otherOwner, sources[0].sourceId, true); probe = 'write-succeeded'; }
      catch (error) { probe = error?.code ?? 'write-error'; }
    };
    const undone = service.undoApply(OWNER, { undoPreviewId: fresh.undoPreviewId, undoConfirmationToken: fresh.undoConfirmationToken, batchId: applied.batchId, confirm: true });
    assert.notEqual(probe, 'write-succeeded', 'the write transaction must block the second connection after the in-transaction recheck');
    assert.equal(undone.ok, true, JSON.stringify(undone)); assert.equal(undone.status, 'undone');
    assert.equal(service.listSources(OWNER).items.length, 0);
  } finally { delete service.store?.faults?.afterUndoRecheck; cleanup(service, root); try { other?.close(); } catch {} }
});

test('J multi-domain learning searches all allowed domains instead of taking a global top-5 that a disallowed domain can fill', () => {
  const root = rootDir('multi'); const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => NOW0, legacyHReferences: null });
  try {
    // Three domains: two allowed and one high-scoring decoy that the user did not allow for this direction.
    packageAt(path.join(root, 'photo'), { packageId: 'photo', domainHint: 'photo' }); importPackage(service, OWNER, path.join(root, 'photo'), 'photo');
    packageAt(path.join(root, 'notes'), { packageId: 'notes', domainHint: 'notes' }); importPackage(service, OWNER, path.join(root, 'notes'), 'notes');
    const decoySections = Array.from({ length: 8 }, (_, i) => `\n## 摄影 摄影 摄影 摄影 ${i}\n摄影 摄影 摄影 摄影 摄影。\n`).join('');
    packageAt(path.join(root, 'decoy'), { packageId: 'decoy', domainHint: 'decoy', extraFiles: [{ path: 'decoy.md', sourceKey: 'decoy-handbook', version: '1.0', title: '摄影 decoy', content: `# decoy\n${decoySections}` }] });
    importPackage(service, OWNER, path.join(root, 'decoy'), 'decoy');
    const p = service.learningPreview({ ...OWNER, sessionId: 's-multi' }, { topic: '多域摄影', query: '摄影', domainIds: ['photo', 'notes'], dailyLimit: 1, cooldownMs: 0, sessionId: 's-multi' });
    assert.equal(p.ok, true, JSON.stringify(p));
    const a = service.learningApply({ ...OWNER, sessionId: 's-multi' }, { previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
    assert.equal(a.ok, true, JSON.stringify(a));
    const run = service.learningRun(OWNER, { directionId: a.direction.id });
    assert.equal(run.status, 'completed', JSON.stringify(run));
    const note = service.learningNotes(OWNER).items.find((n) => n.id === run.noteId); assert.ok(note);
    assert.ok(note.content.includes('photo 手册')); assert.ok(note.content.includes('notes 手册'));
    assert.equal(note.content.includes('decoy'), false, 'disallowed domain must not be selected');
  } finally { cleanup(service, root); }
});

test('A accepted internal event reaches the J opportunity hook once and respects J daily limit without a new timer', async () => {
  const root = rootDir('a-to-j'); const service = createJKnowledgeService({ dataDir: path.join(root, 'j-store'), now: () => NOW0 });
  try {
    packageAt(path.join(root, 'pkg'), { domainHint: 'aj' }); importPackage(service, OWNER, path.join(root, 'pkg'), 'photo');
    const ownerWithSession = { ...OWNER, sessionId: 'session-a' };
    const preview = service.learningPreview(ownerWithSession, { topic: 'A 给的摄影机会', query: '摄影', domainIds: ['photo'], dailyLimit: 1, cooldownMs: 0, sessionId: 'session-a' });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    const applied = service.learningApply(ownerWithSession, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    let start = Date.parse('2026-12-24T09:00:00+08:00'); let seq = 0; const timers = new Set();
    const settle = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setImmediate(r)); await new Promise((r) => setTimeout(r, 30)); };
    const clock = {
      now: () => start,
      timeout: (callback, delay) => { const item = { id: ++seq, at: start + delay, callback, active: true }; timers.add(item); return () => { item.active = false; timers.delete(item); }; },
      async advance(ms) { start += ms; for (let guard = 0; guard < 20; guard += 1) { const due = [...timers].filter((i) => i.active && i.at <= start).sort((a, b) => a.at - b.at)[0]; if (!due) break; due.active = false; timers.delete(due); due.callback(); await settle(); } await settle(); },
    };
    const dir = path.join(root, 'a'); fs.mkdirSync(dir, { recursive: true });
    const configPath = path.join(dir, 'a-routine.json'); const ledgerPath = path.join(dir, 'a-heartbeat-ledger.json');
    const hostContextPath = path.join(dir, 'a-heartbeat-host-context.json'); const dynamicStatePath = path.join(dir, 'a-heartbeat-dynamic.json');
    fs.writeFileSync(configPath, JSON.stringify({ schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00', overrides: [], preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt: '2026-12-24T00:00:00.000Z' }));
    const events = [];
    const aService = createAHeartbeatService({ configPath, ledgerPath, hostContextPath, dynamicStatePath, now: clock.now, timerTimeout: clock.timeout,
      isSessionValid: async (id) => (id === 'session-a' ? { valid: true, via: 'live' } : { valid: false, code: 'session-missing' }),
      listSessions: async () => [{ id: 'session-a', live: true }],
      onInternalEvent: async (event) => { events.push(event); if (event.sessionId) for (const decision of event.decisions ?? []) service.learningOpportunity({ sessionId: event.sessionId, eventId: decision.callbackId, atUtcMs: event.atUtcMs }); } });
    await aService.start();
    const auth = await aService.authorize({ sessionId: 'session-a', intervalMinutes: 60, confirmation: { kind: 'dashboard', confirm: true } });
    assert.equal(auth.ok, true, JSON.stringify(auth));
    await clock.advance(auth.nextDueAtUtcMs - clock.now() + 4);
    assert.ok(events.length >= 1, 'A timer accepted an internal event and called the J hook');
    assert.equal(events[0].sessionId, 'session-a'); assert.ok(events[0].decisions.length >= 1);
    let notes = service.learningNotes(OWNER).items.filter((n) => n.status === 'active');
    assert.equal(notes.length, 1, 'one accepted A event caused one J learning attempt');
    assert.equal(notes[0].kind, 'learning-steps'); assert.equal(notes[0].authorKind, 'local');
    const afterFirst = await aService.viewState(); assert.equal(afterFirst.phase, 'active');
    await clock.advance(afterFirst.nextDueAtUtcMs - clock.now() + 4);
    notes = service.learningNotes(OWNER).items.filter((n) => n.status === 'active');
    assert.equal(notes.length, 1, 'a second A event is blocked by J daily limit (no extra note)');
    const view = service.view(OWNER).summary.lastLearning;
    assert.equal(view.status, 'skipped'); assert.equal(view.reason, 'daily-limit');
    await aService.dispose();
  } finally { cleanup(service, root); }
});

test('Agent learning proposal needs propose grant, stays pending until owner approval, and a rejected identical proposal cannot repeat', () => {
  const root = rootDir('proposal'); const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => NOW0 });
  try {
    const agent = { workspaceId: 'ws-a', sessionId: 's-proposal', actor: 'agent:s-proposal', contextAudience: 'session:s-proposal' };
    assert.equal(service.learningPropose(agent, { topic: '曝光', purpose: 'study', domainIds: ['photo'] }).code, 'not-authorized');
    assert.equal(service.grant(OWNER, { subjectId: 'agent:s-proposal', actions: ['propose-learning'], purposes: ['study'] }).ok, true);
    const p = service.learningPropose(agent, { topic: '曝光', purpose: 'study', query: '曝光 光圈', domainIds: ['photo'], dailyLimit: 2 });
    assert.equal(p.ok, true); assert.equal(p.proposal.status, 'pending'); assert.equal(p.written, true);
    assert.equal(service.learningList(OWNER).items.length, 0, 'pending proposal must not create an active direction');
    assert.equal(service.learningPropose(agent, { topic: '曝光', purpose: 'study', query: '曝光 光圈', domainIds: ['photo'], dailyLimit: 1 }).duplicatePending, true);
    assert.equal(service.learningProposals(OWNER).items.filter((x) => x.status === 'pending').length, 1);
    const approved = service.learningProposalApprove(OWNER, p.proposal.id, { topic: '调整后的曝光', query: '调整 光圈', domainIds: ['photo', 'notes'], dailyLimit: 3, cooldownMs: 123456, maxSourcesPerRun: 4 });
    assert.equal(approved.ok, true);
    const dir = service.learningList(OWNER).items[0]; assert.equal(dir.topic, '调整后的曝光'); assert.equal(dir.query, '调整 光圈');
    assert.deepEqual(dir.domainIds, ['photo', 'notes']); assert.equal(dir.dailyLimit, 3); assert.equal(dir.cooldownMs, 123456); assert.equal(dir.maxSourcesPerRun, 4);
    assert.equal(dir.status, 'active');
    assert.equal(service.learningProposals(OWNER).items.find((x) => x.id === p.proposal.id).status, 'approved');
    assert.equal(service.learningPropose(agent, { topic: '曝光', purpose: 'study', query: '曝光 光圈', domainIds: ['photo'] }).code, 'j-learning-proposal-already-approved');
    const p2 = service.learningPropose(agent, { topic: '曝光实操', purpose: 'study', query: '曝光', domainIds: ['photo'] });
    assert.equal(p2.ok, true);
    assert.equal(service.learningProposalReject(OWNER, p2.proposal.id, 'owner says no').proposal.status, 'rejected');
    assert.equal(service.learningPropose(agent, { topic: '曝光实操', purpose: 'study', query: '曝光', domainIds: ['photo'] }).code, 'j-learning-proposal-already-rejected');
  } finally { cleanup(service, root); }
});

test('local legacy providers isolate failure and owner explicitly migrates one reference to a source-only J copy without text, grants or duplicates', () => {
  const root = rootDir('legacy'); let legacyCalls = 0;
  const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => NOW0, legacyProviders: [
    { id: 'local-refs', list: (scope) => { legacyCalls += 1; return { ok: true, items: scope.workspaceId === 'ws-a' ? [{ id: 'old-1', title: '旧资料', locator: 'meta://old-1', digest: 'abc', note: 'old note', status: 'reserved', createdAt: '2025-01-01T00:00:00.000Z', referenceId: 'old-1', createdBy: 'user' }] : [] }; } },
    { id: 'broken-refs', list: () => { throw new Error('local provider offline'); } },
  ] });
  try {
    const listed = service.legacyReferences(OWNER); assert.equal(listed.ok, true); assert.equal(listed.readOnly, true); assert.equal(listed.items.length, 1);
    assert.equal(listed.items[0].provider, 'local-refs'); assert.equal(listed.providers.find((x) => x.id === 'broken-refs').available, false);
    assert.equal(service.listSources(OWNER).items.length, 0, 'listing legacy providers never migrates');
    const migrated = service.legacyMigrateReference(OWNER, { providerId: 'local-refs', referenceId: 'old-1', domainId: 'photo' });
    assert.equal(migrated.ok, true, JSON.stringify(migrated)); assert.equal(migrated.sourceOnly, true); assert.equal(migrated.importedText, false);
    const sources = service.listSources(OWNER).items; assert.equal(sources.length, 1); assert.equal(sources[0].provider, 'legacy:local-refs');
    assert.equal(sources[0].sourceOnly, true); assert.equal(sources[0].importedText, false); assert.equal(sources[0].version, 'source-only');
    assert.equal(service.search(OWNER, { query: '旧资料' }).returnedCount, 0, 'source-only legacy metadata is not searchable as content');
    const again = service.legacyMigrateReference(OWNER, { providerId: 'local-refs', referenceId: 'old-1' });
    assert.equal(again.ok, true); assert.equal(again.alreadyMigrated, true); assert.equal(again.sourceId, migrated.sourceId);
    assert.equal(service.listSources(OWNER).items.length, 1, 'repeat migration is idempotent');
    assert.equal(service.legacyReferences(OWNER).items[0].migratedSourceId, migrated.sourceId);
    assert.equal(service.grants(OWNER).items.length, 0, 'migration creates no new grant');
    const other = { workspaceId: 'ws-b', contextAudience: 'owner' }; assert.equal(service.legacyReferences(other).items.length, 0); assert.equal(service.legacyMigrateReference(other, { providerId: 'local-refs', referenceId: 'old-1' }).code, 'j-legacy-reference-not-found');
    assert.ok(legacyCalls >= 2);
  } finally { cleanup(service, root); }
});

test('J pending proposals survive a >20 handled history query and the client separates pending/history queries', () => {
  const root = rootDir('pending-history'); const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => NOW0 });
  try {
    const agent = { workspaceId: 'ws-a', sessionId: 's-history', actor: 'agent:s-history', contextAudience: 'session:s-history' };
    assert.equal(service.grant(OWNER, { subjectId: 'agent:s-history', actions: ['propose-learning'], purposes: ['study'] }).ok, true);
    const early = service.learningPropose(agent, { topic: '早期待审批提案', query: '摄影', purpose: 'study', domainIds: ['photo'] });
    assert.equal(early.ok, true);
    for (let i = 0; i < 25; i += 1) {
      const h = service.learningPropose(agent, { topic: `已处理提案 ${i}`, query: '摄影', purpose: 'study', domainIds: ['photo'] });
      assert.equal(h.ok, true); assert.equal(service.learningProposalReject(OWNER, h.proposal.id).ok, true);
    }
    const pending = service.learningProposals(OWNER, { status: 'pending' }).items;
    assert.equal(pending.length, 1); assert.equal(pending[0].id, early.proposal.id);
    const src = fs.readFileSync(new URL('../src/client/index.js', import.meta.url), 'utf8');
    assert.match(src, /status: 'pending'/); assert.match(src, /proposalHistory/);
    assert.doesNotMatch(src, /proposals\.slice\(0, 20\)/);
    assert.match(src, /proposals\.map\(\(p\)/);
  } finally { cleanup(service, root); }
});

test('J returns all 25 legacy references, the 25th is migratable, and the client has load-more and partial-provider warning', () => {
  const root = rootDir('legacy-25'); const refs = Array.from({ length: 25 }, (_, i) => ({ id: `old-${i + 1}`, title: `旧参考 ${i + 1}`, locator: `meta://old-${i + 1}`, digest: `d${i + 1}`, note: null, status: 'reserved', createdAt: '2025-01-01T00:00:00.000Z' }));
  const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => NOW0, legacyProviders: [
    { id: 'many-refs', label: '合成旧参考', list: () => ({ ok: true, items: refs }) },
    { id: 'broken-refs', label: '故障旧参考', list: () => ({ ok: false, code: 'provider-offline' }) },
  ] });
  try {
    const listed = service.legacyReferences(OWNER);
    assert.equal(listed.ok, true); assert.equal(listed.items.length, 25);
    assert.equal(listed.items[24].referenceId, 'old-25'); assert.equal(listed.providers.find((p) => p.id === 'broken-refs').available, false);
    const last = listed.items[24]; const migrated = service.legacyMigrateReference(OWNER, { providerId: last.provider, referenceId: last.referenceId, domainId: 'photo' });
    assert.equal(migrated.ok, true); assert.equal(migrated.sourceOnly, true); assert.equal(migrated.importedText, false);
    const src = fs.readFileSync(new URL('../src/client/index.js', import.meta.url), 'utf8');
    assert.match(src, /legacyShown/); assert.match(src, /items\.slice\(0, legacyShown\)/);
    assert.doesNotMatch(src, /legacyRefs\.items\.slice\(0, 20\)/);
    assert.match(src, /failedLegacyProviders/); assert.match(src, /部分旧 H 参考提供者不可用/);
    assert.match(src, /显示更多旧参考/);
  } finally { cleanup(service, root); }
});
