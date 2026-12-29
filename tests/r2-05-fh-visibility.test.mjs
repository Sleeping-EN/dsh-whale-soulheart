import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createFDiaryService } from '../src/host/f-diary-service.js';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const CLIENT = fs.readFileSync(path.join(ROOT, 'src', 'client', 'index.js'), 'utf8');
const RPC = fs.readFileSync(path.join(ROOT, 'src', 'host', 'rpc.js'), 'utf8');
const T0 = Date.parse('2026-12-29T10:00:00.000Z');

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-r2-05-${label}-`)); }

async function addDiary(service, scope, body) {
  const preview = await service.previewAction('add', {
    ...scope, author: 'user', perspective: 'observation', body, occurredAt: new Date(T0).toISOString(), sourceKind: 'manual',
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPreview({ previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied.entry;
}

test('R2-05 F: owner-only and current-session diary records stay separate; a non-matching session reads neither', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-r2-05-f-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const service = createFDiaryService({ statePath: path.join(dir, 'f-diary.json'), now: () => T0 });
  const owner = { workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner' };
  const session = { workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'session:sess-a' };
  const other = { workspaceId: 'ws-a', sessionId: 'sess-b', contextAudience: 'session:sess-b' };
  const ownerEntry = await addDiary(service, owner, 'R2-05 仅本人可见的合成日记');
  assert.deepEqual(ownerEntry.audience, ['owner']);
  const sessionEntry = await addDiary(service, session, 'R2-05 当前会话可读的合成日记');
  assert.deepEqual(sessionEntry.audience, ['session:sess-a']);

  const ownerView = await service.view(owner);
  assert.deepEqual(ownerView.entries.map((entry) => entry.body), ['R2-05 仅本人可见的合成日记']);
  assert.equal(JSON.stringify(ownerView).includes('当前会话可读'), false, 'owner view does not leak session-only entries');
  const sessionView = await service.view(session);
  assert.deepEqual(sessionView.entries.map((entry) => entry.body), ['R2-05 当前会话可读的合成日记']);
  assert.equal(JSON.stringify(sessionView).includes('仅本人可见'), false, 'session view does not leak owner-only entries');
  const otherView = await service.view(other);
  assert.equal(otherView.entries.length, 0, 'another session cannot read the current-session entry');
  assert.equal(JSON.stringify(otherView).includes('R2-05'), false, 'another session sees no hidden existence, count or text');
});

test('R2-05 H: audience alone, grant alone and both are distinct; revocation removes access without leaking counts or text', (t) => {
  const root = mkroot('h');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const owner = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };
    const h = service.h416;
    h.setPolicy(owner, { contextEnabled: true, contextPurpose: 'chat', contextMaxItems: 2, contextBudgetChars: 1200 });
    const secret = service.addCandidate(owner, { content: 'R2-05 会话甲的合成秘密', audience: ['owner', 'session:session-s-a'] });
    service.confirm(owner, secret.memoryId);
    const ownerOnly = service.addCandidate(owner, { content: 'R2-05 仅 owner 的合成秘密', audience: ['owner'] });
    service.confirm(owner, ownerOnly.memoryId);

    // Audience matches, no grant: nothing is recalled or injected.
    assert.equal(h.contextForSession('session-s-a', 'R2-05').text, '', 'audience alone is not context injection');
    const noGrant = h.recallMemory(owner, { actor: 'agent:session-s-a', purpose: 'chat', action: 'read', contextAudience: 'session:session-s-a', query: 'R2-05' });
    assert.equal(noGrant.ok, false);
    assert.equal(noGrant.code, 'not-authorized');
    assert.equal(JSON.stringify(noGrant).includes('R2-05'), false, 'a refused read leaks no content or count');

    // Grant matches the purpose, but only an owner-only record exists for that term: still hidden.
    const grant = service.grant(owner, { subjectId: 'agent:session-s-a', actions: ['read', 'context'], purposes: ['chat'], expiresAt: null });
    assert.equal(grant.ok, true);
    const grantOnly = h.recallMemory(owner, { actor: 'agent:session-s-a', purpose: 'chat', action: 'read', contextAudience: 'session:session-s-a', query: '仅 owner' });
    assert.equal(grantOnly.ok, true);
    assert.equal(grantOnly.total, 0, 'a grant alone cannot expose a different audience');
    assert.equal(JSON.stringify(grantOnly).includes('仅 owner 的合成秘密'), false);

    // Both match: the session can read and receives context.
    const both = h.recallMemory(owner, { actor: 'agent:session-s-a', purpose: 'chat', action: 'read', contextAudience: 'session:session-s-a', query: 'R2-05' });
    assert.equal(both.ok, true);
    assert.equal(both.total, 1);
    assert.equal(both.items[0].content, 'R2-05 会话甲的合成秘密');
    const assembly = h.contextForSession('session-s-a', 'R2-05');
    assert.equal(assembly.items.length, 1);
    assert.ok(assembly.text.includes('R2-05 会话甲的合成秘密'));
    assert.equal(assembly.text.includes('仅 owner'), false);

    // Revoke: next query and assembly have no access and no leaked hidden count/content.
    assert.equal(service.revokeGrant(owner, grant.grantId).ok, true);
    const revoked = h.recallMemory(owner, { actor: 'agent:session-s-a', purpose: 'chat', action: 'read', contextAudience: 'session:session-s-a', query: 'R2-05' });
    assert.equal(revoked.code, 'not-authorized');
    assert.equal(JSON.stringify(revoked).includes('R2-05'), false);
    const after = h.contextForSession('session-s-a', 'R2-05');
    assert.equal(after.text, '');
    assert.equal(after.items.length, 0);
  } finally {
    service.close();
  }
});

test('R2-05 UI: F exposes only owner/current-session scopes and H separates import, audience, read grant and context recall', () => {
  // F: a select with exactly the two verified scopes, no free-text audience input.
  const diaryStart = CLIENT.indexOf('function DiaryPanel');
  const diaryEnd = CLIENT.indexOf('function AutonomyPanel', diaryStart);
  const diary = CLIENT.slice(diaryStart, diaryEnd);
  assert.match(diary, /const \[audience, setAudienceState\] = React\.useState\('owner'\)/);
  assert.match(diary, /sessionAudience = diaryContext\?\.sessionId \? `session:\$\{diaryContext\.sessionId\}` : null/);
  assert.match(diary, /h\('select', \{\s*id: 'soulheart-diary-audience'/);
  assert.match(diary, /L\('仅本人可见（owner）', 'Owner only \(owner\)'\)/);
  assert.match(diary, /L\('当前会话可读（仅此会话）', 'Current session can read \(this session only\)'\)/);
  assert.doesNotMatch(diary, /h\('input', \{ id: 'soulheart-diary-audience'/);
  assert.match(diary, /仅本人可见：只有以本人（owner）范围读取时返回/);
  assert.match(diary, /不会共享给其他会话/);
  assert.match(diary, /保存范围：仅本人可见（owner）/);

  // H: four separate states, jump entries and an explicit grant form with no preselected actions.
  const hStart = CLIENT.indexOf('function HMemory416Panel');
  const hEnd = CLIENT.indexOf('function HMemoryPanel', hStart);
  const h = CLIENT.slice(hStart, hEnd);
  for (const label of ['导入完成：', '受众范围：', '读取授权：', '上下文召回：']) {
    assert.ok(h.includes(label), `missing H state label ${label}`);
  }
  assert.match(h, /id: 'soulheart-h416-state'/);
  assert.match(h, /id: 'soulheart-h416-policy'/);
  assert.match(h, /id: 'soulheart-h416-grant-form'/);
  assert.match(CLIENT, /id: 'soulheart-h-legacy'/, 'the legacy import section has the jump target');
  assert.match(h, /jumpTo\('soulheart-h416-grant-form'\)/);
  assert.match(h, /React\.useState\(\[\]\)/, 'no action is preselected for an H grant');
  assert.match(h, /将授予：会话 agent:\$\{hctx\?\.sessionId \?\? '—'\}（仅此会话）；动作：\$\{accessActions\.length \? accessActions\.join\('\/'\) : '未选择'\}；用途：\$\{purposes\.trim\(\) \|\| '未填写'\}/);
  assert.match(h, /不返回隐藏记录的存在、数量或正文/);
  assert.match(h, /策略已开启，且当前会话有匹配用途/);
  assert.match(h, /策略已开启，但当前会话没有匹配用途/);
  assert.equal(CLIENT.includes("允许本会话显式查询（read/context）"), false, 'no one-click broad grant button remains');

  // RPC: both grant entry points require explicit actions and purposes; no hidden defaults.
  const h416Block = RPC.slice(RPC.indexOf("handlers['h416.grantSession']"), RPC.indexOf("handlers['h416.detail']"));
  assert.doesNotMatch(h416Block, /: \['read', 'context'\]/);
  assert.doesNotMatch(h416Block, /: \['\*'\]/);
  assert.match(h416Block, /invalid-grant-actions/);
  assert.match(h416Block, /invalid-grant-purposes/);
  const hBlock = RPC.slice(RPC.indexOf("handlers['h.grantSession']"), RPC.indexOf("handlers['h.legacyPreview']"));
  assert.doesNotMatch(hBlock, /purposes: \['\*'\]/);
  assert.match(hBlock, /invalid-grant-purposes/);
});
