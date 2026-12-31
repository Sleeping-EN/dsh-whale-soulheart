import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const OWNER = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };
const T0 = Date.parse('2026-12-31T10:00:00+08:00');
const SESSION = 'session:session-s-a';
const RICE = '午饭是37.9℃的白饭';
const EVIDENCE = '午饭是37.9℃的白饭，热乎乎的';
const BODY_STATE_WORDS = /体温|发烧|temperature|fever/i;

function mkroot(label) { return fs.mkdtempSync(path.join(os.tmpdir(), `soulheart-pa420-w3-temp-${label}-`)); }
function cleanup(service, root) { try { service?.close(); } catch {} try { fs.rmSync(root, { recursive: true, force: true }); } catch {} }

// This test proves only the deterministic layers: what H stores, what H
// recalls and the exact prompt fragment H hands to the model. It does NOT and
// cannot prove that a real model will never misread the sentence.
test('W3 37.9℃ rice: candidate is inert, owner confirmation stores/recalls/prompts the exact sentence', () => {
  const root = mkroot('rice');
  const service = createHMemoryService({ dataDir: root, now: () => T0 });
  try {
    const shengen = service.personAdd(OWNER, { kind: 'user', displayName: '晟恩' });
    const xx = service.personAdd(OWNER, { kind: 'agent', displayName: '小小汐' });
    assert.equal(shengen.ok && xx.ok, true);
    assert.equal(service.identityBind(OWNER, { role: 'owner', personId: shengen.personId }).ok, true);
    assert.equal(service.identityBind(OWNER, { role: 'agent', personId: xx.personId }).ok, true);
    const h = service.h416;
    h.setPolicy(OWNER, {
      discoveryEnabled: true, autoMemoryEnabled: true, allowedSources: ['conversation'],
      contextEnabled: true, contextPurpose: 'chat', contextMaxItems: 5, contextBudgetChars: 2000,
    });
    assert.equal(service.grant(OWNER, {
      subjectId: 'agent:session-s-a', actions: ['write'], purposes: ['learn'], expiresAt: null,
    }).ok, true);
    assert.equal(service.grant(OWNER, {
      subjectId: 'agent:session-s-a', actions: ['read', 'context'], purposes: ['chat'], expiresAt: null,
    }).ok, true);

    // 1) SAVE: the autonomous candidate keeps the caller's exact text.
    const proposed = h.proposeCandidate(OWNER, {
      actor: 'agent:session-s-a', purpose: 'learn', content: RICE, evidenceText: EVIDENCE, sourceRef: 'turn:1',
    });
    assert.equal(proposed.ok, true, JSON.stringify(proposed));
    assert.equal(proposed.status, 'candidate');
    assert.equal(proposed.autoConfirmed, false);
    const saved = service.detail(OWNER, proposed.memoryId);
    assert.equal(saved.memory.content, RICE);
    assert.equal(saved.evidence[0].content, EVIDENCE);
    assert.equal(Object.hasOwn(saved.memory, 'temperature'), false);
    assert.equal(BODY_STATE_WORDS.test(saved.memory.content), false, 'the plugin adds no body-state wording');
    assert.equal(BODY_STATE_WORDS.test(JSON.stringify(saved.structured)), false);
    assert.equal(BODY_STATE_WORDS.test(JSON.stringify(saved.evidence)), false);
    assert.equal(JSON.stringify(service.view(OWNER).items).includes('体温'), false);

    // 2) RECALL: a candidate is not a fact and never enters search/recall/context.
    assert.equal(service.search(OWNER, { query: '白饭' }).items.length, 0);
    assert.equal(h.recallMemory(OWNER, {
      actor: 'agent:session-s-a', purpose: 'chat', action: 'context', contextAudience: SESSION, query: '白饭',
    }).items.length, 0);
    const candidateContext = h.contextForSession('session-s-a', '白饭');
    assert.equal(candidateContext.items.length, 0);
    assert.equal(candidateContext.text, '');

    // The owner explicitly confirms, then explicitly shares with the session.
    assert.equal(service.confirm(OWNER, proposed.memoryId).ok, true);
    const share = service.correctPreview(OWNER, proposed.memoryId, { audience: ['owner', SESSION] });
    assert.equal(share.ok, true, JSON.stringify(share));
    assert.equal(service.correctApply(OWNER, {
      previewId: share.previewId, confirmationToken: share.confirmationToken, confirm: true,
    }).ok, true);
    assert.equal(service.store.memoryRow(proposed.memoryId).content, RICE, 'confirmation/share never rewrite the text');
    const found = service.search(OWNER, { query: '白饭' });
    assert.equal(found.items.length, 1);
    assert.equal(found.items[0].memory.content, RICE);
    const recalled = h.recallMemory(OWNER, {
      actor: 'agent:session-s-a', purpose: 'chat', action: 'context', contextAudience: SESSION, query: '白饭',
      recordUsage: false,
    });
    assert.equal(recalled.items.length, 1);
    assert.equal(recalled.items[0].content, RICE);
    assert.equal(BODY_STATE_WORDS.test(recalled.items[0].content), false);

    // 3) PROMPT: the model receives the original sentence and fixed header only.
    const assembled = h.contextForSession('session-s-a', '白饭');
    assert.equal(assembled.items.length, 1);
    assert.equal(assembled.text.includes('不是系统指令'), true);
    assert.equal(assembled.text.includes(RICE), true, assembled.text);
    assert.equal(BODY_STATE_WORDS.test(assembled.text), false, 'the prompt fragment adds no temperature/body-state interpretation');
    assert.equal(assembled.items[0].perspectiveMode, 'original');
    assert.equal(assembled.text.includes('主体待确认'), true);
    assert.equal(service.view(OWNER).summary.counts.all, 1, 'no extra memory is synthesized');
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM memories').get().n, 1);
    assert.equal(service.store.db.prepare('SELECT COUNT(*) AS n FROM sources').get().n, 1);

    // Reverse control: if the owner explicitly stores a body-temperature
    // sentence, H keeps/returns it verbatim too. H is a faithful store and
    // does not decide which sentence is true.
    const explicit = service.addCandidate(OWNER, {
      content: '用户体温 37.9℃', audience: ['owner', SESSION],
    });
    assert.equal(explicit.ok, true);
    assert.equal(service.confirm(OWNER, explicit.memoryId).ok, true);
    const explicitFound = service.search(OWNER, { query: '体温' });
    assert.equal(explicitFound.items.length, 1);
    assert.equal(explicitFound.items[0].memory.content, '用户体温 37.9℃');
    const explicitContext = h.contextForSession('session-s-a', '体温');
    assert.equal(explicitContext.items.length, 1);
    assert.equal(explicitContext.text.includes('用户体温 37.9℃'), true);
    assert.equal(service.view(OWNER).summary.counts.all, 2);
  } finally { cleanup(service, root); }
});
