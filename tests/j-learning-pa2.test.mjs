import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createJKnowledgeService } from '../src/host/j-knowledge-service.js';

const NOW0 = Date.parse('2026-12-27T12:00:00+08:00');
const OWNER = { workspaceId: 'ws-a', contextAudience: 'owner', sessionId: 's-a' };
function tempRoot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-j-learning-${label}-`)); }
function cleanup(service, root) { try { service?.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} }
function importBase(service, root) {
  const pkg = path.join(root, 'pkg'); fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, 'manual.md'), '# 摄影手册\n\n## 曝光\n快门速度越慢，进光量越多。\n\n## 光圈\n较大的光圈带来更浅的景深。\n');
  fs.writeFileSync(path.join(pkg, 'manifest.json'), JSON.stringify({ format: 'soulheart-j-package', schemaVersion: 1, packageId: 'learning-demo', packageVersion: '1.0.0', publisher: 'synthetic', license: 'CC0-1.0',
    files: [{ path: 'manual.md', sourceKey: 'learning-manual', version: '1.0', title: '摄影手册', topics: ['摄影'] }] }));
  const p = service.importPreview(OWNER, { path: pkg, domainId: 'photo' }); assert.equal(p.ok, true, JSON.stringify(p));
  assert.equal(service.importApply(OWNER, { previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true }).ok, true);
}
function makeDirection(service, overrides = {}) {
  const p = service.learningPreview(OWNER, { topic: '了解摄影曝光', query: '进光量', domainIds: ['photo'], dailyLimit: 1, cooldownMs: 0, sessionId: 's-a', ...overrides });
  assert.equal(p.ok, true, JSON.stringify(p));
  const a = service.learningApply(OWNER, { previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
  assert.equal(a.ok, true, JSON.stringify(a)); return a.direction;
}

test('PA2 preview/apply gates learning directions; read-only calls persist nothing; manual local run records only actual steps', () => {
  const root = tempRoot('preview'); const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => NOW0 });
  try {
    importBase(service, root);
    const preview = service.learningPreview(OWNER, { topic: '了解摄影曝光', query: '进光量', domainIds: ['photo'], dailyLimit: 1, cooldownMs: 0, sessionId: 's-a' });
    assert.equal(preview.ok, true); assert.equal(service.learningList(OWNER).items.length, 0, 'preview must not save a direction');
    const applied = service.learningApply(OWNER, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
    assert.equal(applied.ok, true); const direction = applied.direction;
    const before = service.store.db.prepare('SELECT COUNT(*) AS n FROM j_notes').get().n;
    const found = service.search(OWNER, { query: '进光量' }); assert.equal(found.ok, true); assert.ok(found.items.length > 0);
    service.get(OWNER, found.items[0].sectionId); service.verify(OWNER, { claim: '快门速度越慢，进光量越多' });
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM j_notes').get().n, before, 'search/get/verify must not create notes');
    assert.equal(service.view(OWNER).summary.lastLearning, null);
    const run = service.learningRun(OWNER, { directionId: direction.id });
    assert.equal(run.ok, true); assert.equal(run.status, 'completed'); assert.ok(run.noteId);
    const notes = service.learningNotes(OWNER).items; assert.equal(notes.length, 1);
    assert.equal(notes[0].kind, 'learning-steps'); assert.equal(notes[0].authorKind, 'local');
    assert.equal(notes[0].stages.length, 0, 'no stage is silently marked understood');
    assert.match(notes[0].content, /已查阅/); assert.ok(notes[0].sourceIds.length > 0);
    assert.equal(service.learningStage(OWNER, notes[0].id, 'understanding', { basis: 'user explicitly said so' }).recorded, true);
    assert.equal(service.learningNotes(OWNER).items[0].stages[0].stage, 'understanding');
  } finally { cleanup(service, root); }
});

test('PA2 one source supports two separately authored interpretations; correction keeps a replacement and retract hides it', () => {
  const root = tempRoot('interpret'); const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => NOW0 });
  try {
    importBase(service, root);
    const hit = service.search(OWNER, { query: '景深' }).items[0]; assert.ok(hit);
    const a = service.learningNoteAdd(OWNER, { title: '解读 A：光圈与景深', content: '较大的光圈会缩小景深。', kind: 'interpretation', sourceSectionIds: [hit.sectionId] });
    const b = service.learningNoteAdd(OWNER, { title: '解读 B：从拍摄用途看', content: '人像可能偏好浅景深，但这是用途讨论。', kind: 'reflection', sourceSectionIds: [hit.sectionId] });
    assert.equal(a.ok, true); assert.equal(b.ok, true);
    let notes = service.learningNotes(OWNER).items.filter((n) => n.status === 'active');
    assert.equal(notes.length, 2); assert.ok(notes.every((n) => n.sourceIds.includes(hit.sourceId)));
    const corrected = service.learningCorrectNote(OWNER, a.noteId, '较大的光圈在相同条件下会让景深变浅。');
    assert.equal(corrected.ok, true);
    notes = service.learningNotes(OWNER).items;
    assert.ok(notes.some((n) => n.id === corrected.noteId && n.content.includes('变浅')));
    assert.equal(notes.find((n) => n.id === a.noteId).status, 'superseded');
    assert.equal(service.learningRetractNote(OWNER, corrected.noteId).ok, true);
    assert.ok(service.learningNotes(OWNER).items.every((n) => n.status !== 'active' || n.id === b.noteId));
  } finally { cleanup(service, root); }
});

test('PA2 A opportunities respect pause, duplicate events, cooldown/daily budget, no-source and keep manual learning independent', () => {
  const root = tempRoot('opp'); const clock = { t: NOW0 }; const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => clock.t });
  try {
    importBase(service, root); const direction = makeDirection(service);
    const e1 = service.learningOpportunity({ sessionId: 's-a', eventId: 'evt-1', atUtcMs: clock.t });
    assert.equal(e1.ok, true); assert.equal(e1.results[0].status, 'completed');
    const e1again = service.learningOpportunity({ sessionId: 's-a', eventId: 'evt-1', atUtcMs: clock.t });
    assert.equal(e1again.results[0].status, 'skipped'); assert.equal(e1again.results[0].reason, 'duplicate-event');
    const e2 = service.learningOpportunity({ sessionId: 's-a', eventId: 'evt-2', atUtcMs: clock.t });
    assert.equal(e2.results[0].reason, 'daily-limit');
    clock.t = NOW0 + 24 * 60 * 60 * 1000;
    const e3 = service.learningOpportunity({ sessionId: 's-a', eventId: 'evt-3', atUtcMs: clock.t });
    assert.equal(e3.results[0].status, 'completed');
    service.learningSetStatus(OWNER, direction.id, 'paused');
    const e4 = service.learningOpportunity({ sessionId: 's-a', eventId: 'evt-4', atUtcMs: clock.t });
    assert.equal(e4.attempted, 0);
    const pausedManual = service.learningRun(OWNER, { directionId: direction.id });
    assert.equal(pausedManual.ok, false); assert.equal(pausedManual.code, 'j-learning-paused');
    const ownerB = { ...OWNER, sessionId: 's-b' };
    const freshPreview = service.learningPreview(ownerB, { topic: '无资料方向', query: 'x', domainIds: ['missing'], cooldownMs: 0, dailyLimit: 1 });
    assert.equal(freshPreview.ok, true, JSON.stringify(freshPreview));
    const freshApplied = service.learningApply(ownerB, { previewId: freshPreview.previewId, confirmationToken: freshPreview.confirmationToken, confirm: true });
    assert.equal(freshApplied.ok, true, JSON.stringify(freshApplied));
    const fresh = freshApplied.direction;
    const noSource = service.learningOpportunity({ sessionId: 's-b', eventId: 'evt-nosource', atUtcMs: clock.t });
    assert.equal(noSource.results[0].status, 'skipped'); assert.equal(noSource.results[0].reason, 'no-available-knowledge');
    assert.ok(fresh.id);
  } finally { cleanup(service, root); }
});

test('PA2 unconfigured model leaves only model-unavailable run; authorized cost-bounded synthetic adapter can generate a sourced note; revocation during generation drops the result', () => {
  const root = tempRoot('model'); const clock = { t: NOW0 };
  const plain = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => clock.t });
  let adapter = null; let modelCalls = 0; let service = null;
  adapter = { costBound: true, generate: ({ evidence }) => { modelCalls += 1;
    if (adapter.revokeDuring) service.learningSetStatus(OWNER, adapter.revokeDuring, 'stopped');
    return { content: `根据 ${evidence.length} 条证据的合成草稿` }; } };
  try {
    importBase(plain, root);
    const unavailableDirection = makeDirection(plain, { modelEnabled: true });
    const unavailable = plain.learningRun(OWNER, { directionId: unavailableDirection.id });
    assert.equal(unavailable.status, 'model-unavailable'); assert.equal(unavailable.noteId, null);
    assert.equal(plain.learningNotes(OWNER).items.length, 0);
    // Same store with a synthetic, explicitly cost-bounded test adapter (not a production provider).
    plain.close(); service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => clock.t, modelAdapter: adapter });
    const p = service.learningPreview(OWNER, { topic: '模型辅助摄影', query: '进光量', domainIds: ['photo'], dailyLimit: 2, cooldownMs: 0, sessionId: 's-a', modelEnabled: true });
    assert.equal(p.ok, true); const a = service.learningApply(OWNER, { previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true });
    assert.equal(a.ok, true, JSON.stringify(a));
    const run = service.learningRun(OWNER, { directionId: a.direction.id });
    assert.equal(run.status, 'completed'); assert.equal(modelCalls, 1);
    const note = service.learningNotes(OWNER).items.find((n) => n.id === run.noteId);
    assert.equal(note.authorKind, 'model'); assert.ok(note.sourceIds.length > 0);
    adapter.revokeDuring = a.direction.id;
    const next = service.learningRun(OWNER, { directionId: a.direction.id });
    assert.equal(next.status, 'skipped'); assert.equal(next.reason, 'direction-changed-during-run');
    assert.equal(service.learningNotes(OWNER).items.filter((n) => n.authorKind === 'model').length, 1);
  } finally { try { plain.close(); } catch {} cleanup(service, root); }
});

test('PA2 questions remain local candidates for G; no delivery side effect is claimed', () => {
  const root = tempRoot('question'); const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => NOW0 });
  try {
    const q = service.learningQuestion(OWNER, { question: '为什么不同手册的景深说法不同？', context: '用于请教', sourceIds: ['src-1'] });
    assert.equal(q.ok, true); assert.equal(q.delivery, 'none'); assert.equal(q.waitingForG, true);
    const listed = service.learningQuestions(OWNER); assert.equal(listed.ok, true); assert.equal(listed.items.length, 1); assert.equal(listed.items[0].status, 'open');
  } finally { cleanup(service, root); }
});
