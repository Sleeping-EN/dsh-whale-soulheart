import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createJKnowledgeService } from '../src/host/j-knowledge-service.js';
import { createSoulheartJKnowledgeTools } from '../src/host/j-knowledge-tools.js';

const NOW0 = Date.parse('2026-12-27T12:00:00+08:00');
const OWNER = { workspaceId: 'ws-a', contextAudience: 'owner' };
function cleanup(service, root) { try { service?.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} }

test('J Agent tools derive workspace/session from Host, require purpose + grant, and proposal tool only creates pending', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-j-tools-'));
  const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => NOW0 });
  try {
    const pkg = path.join(root, 'pkg'); fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, 'm.md'), '# 摄影\n\n## 曝光\n快门速度越慢，进光量越多。\n');
    fs.writeFileSync(path.join(pkg, 'manifest.json'), JSON.stringify({ format: 'soulheart-j-package', schemaVersion: 1, packageId: 'tools', packageVersion: '1.0','publisher': 'synthetic', license: 'CC0-1.0', files: [{ path: 'm.md', sourceKey: 'tools-manual', version: '1.0', title: '工具示例' }] }));
    const p = service.importPreview(OWNER, { path: pkg, domainId: 'photo' }); assert.equal(p.ok, true, JSON.stringify(p));
    assert.equal(service.importApply(OWNER, { previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true }).ok, true);
    const tools = createSoulheartJKnowledgeTools({ jKnowledge: service, moodWorkspaces: { forSession: () => ({ id: 'ws-a' }) } });
    assert.deepEqual(tools.definitions.map((d) => d.name), ['soulheart_j_knowledge_list_scopes', 'soulheart_j_knowledge_search', 'soulheart_j_knowledge_get', 'soulheart_j_knowledge_verify', 'soulheart_j_learning_propose']);
    assert.ok(tools.definitions.every((d) => !/write|delete|import/i.test(d.name)));
    const exec = { agent: { session: { id: 's-1' } } };
    const search = tools.definitions.find((d) => d.name === 'soulheart_j_knowledge_search');
    const noPurpose = await search.execute({ query: '进光量' }, exec); assert.equal(noPurpose.ok, false); assert.equal(noPurpose.code, 'purpose-required');
    const noGrant = await search.execute({ query: '进光量', purpose: 'study' }, exec); assert.equal(noGrant.ok, false); assert.equal(noGrant.code, 'not-authorized');
    assert.equal(service.grant(OWNER, { subjectId: 'agent:s-1', actions: ['list', 'search', 'read', 'verify'], purposes: ['study'], domainId: 'photo' }).ok, true);
    const ok = await search.execute({ query: '进光量', purpose: 'study', domainId: 'photo' }, exec); assert.equal(ok.ok, true); assert.ok(ok.items.length >= 1);
    const denyPurpose = await search.execute({ query: '进光量', purpose: 'another', domainId: 'photo' }, exec); assert.equal(denyPurpose.ok, false);
    const get = tools.definitions.find((d) => d.name === 'soulheart_j_knowledge_get');
    const got = await get.execute({ sectionId: ok.items[0].sectionId, purpose: 'study' }, exec); assert.equal(got.ok, true); assert.match(got.text, /进光量/);
    const noSession = await search.execute({ query: '进光量', purpose: 'study' }, {}); assert.equal(noSession.code, 'session-identity-required');
    const propose = tools.definitions.find((d) => d.name === 'soulheart_j_learning_propose');
    const proposeNoGrant = await propose.execute({ topic: '学习曝光', purpose: 'study' }, exec); assert.equal(proposeNoGrant.ok, false); assert.equal(proposeNoGrant.code, 'not-authorized');
    assert.equal(service.grant(OWNER, { subjectId: 'agent:s-1', actions: ['propose-learning'], purposes: ['study'] }).ok, true);
    const proposed = await propose.execute({ topic: '学习曝光', query: '曝光', domainIds: ['photo'], purpose: 'study' }, exec);
    assert.equal(proposed.ok, true); assert.equal(proposed.proposal.status, 'pending');
    assert.equal(service.learningList(OWNER).items.length, 0, 'a pending proposal does not create an active learning direction');
  } finally { cleanup(service, root); }
});

test('shipped synthetic J package imports offline, verifies claims/expiry/keyword-only and exports owner-scoped data', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-j-example-'));
  const service = createJKnowledgeService({ dataDir: path.join(root, 'store'), now: () => NOW0 });
  try {
    const example = path.resolve('examples/j-knowledge');
    assert.ok(fs.existsSync(path.join(example, 'manifest.json')));
    const p = service.importPreview(OWNER, { path: example, domainId: 'photography' }); assert.equal(p.ok, true, JSON.stringify(p));
    assert.deepEqual(p.counts, { new: 3, update: 0, duplicate: 0, conflict: 0, skip: 0, error: 0 });
    assert.equal(service.importApply(OWNER, { previewId: p.previewId, confirmationToken: p.confirmationToken, confirm: true }).ok, true);
    assert.equal(service.verify(OWNER, { claim: '快门速度越慢，进光量越多' }).coverage, 'covered');
    assert.equal(service.verify(OWNER, { claim: '旧版曝光公式是太阳十六法则' }).reason, 'expired-only');
    assert.equal(service.verify(OWNER, { claim: 'aperture depth' }).reason, 'only-related');
    const exp = service.exportData(OWNER); assert.equal(exp.ok, true); assert.equal(exp.format, 'soulheart-j-knowledge-export'); assert.equal(exp.sources.length, 3); assert.equal(exp.sections.length, 9);
    const files = fs.readdirSync(example); assert.ok(files.includes('export-sample.json')); assert.ok(files.includes('quick-notes.jsonl'));
  } finally { cleanup(service, root); }
});
