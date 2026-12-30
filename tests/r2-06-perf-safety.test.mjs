import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPersonaService } from '../src/host/persona-service.js';
import { attachHMemoryPrompt } from '../src/host/h-memory-prompt.js';
import { createHMemoryService } from '../src/host/h-memory-service.js';

const T0 = Date.parse('2026-12-29T10:00:00.000Z');

test('R2-06 persona prompt cache follows writes, external changes and deletion without stale text', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-r2-06-persona-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const statePath = path.join(dir, 'persona', 'state.json');
  let clock = T0;
  const service = createPersonaService({ statePath, now: () => clock });
  assert.equal(service.promptText('fish-a'), '', 'missing file produces an empty prompt');

  const preview = await service.previewAction('source-add', {
    label: 'QA 性能人设', key: 'qa-perf', text: '人设来源：回答保持简短。',
  }, { entry: 'dashboard', actor: 'user', ownerId: 'fish-a', target: { individualId: 'fish-a' } });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal((await service.applyPlanFromDashboard(preview.planId, { confirmationToken: preview.confirmationToken, ownerId: 'fish-a', target: { individualId: 'fish-a' } })).ok, true);
  const first = service.promptText('fish-a');
  assert.ok(first.includes('人设来源：回答保持简短。'));
  assert.equal(first.includes('第二版偏好'), false);
  assert.equal(service.promptText('fish-a'), first, 'unchanged state returns the cached text');

  // A later explicit edit changes the stat key and must not return the old cache.
  clock += 1000;
  const edit = await service.previewAction('preference-add', {
    text: '第二版偏好：回答时说明依据。', scope: 'global',
  }, { entry: 'dashboard', actor: 'user', ownerId: 'fish-a', target: { individualId: 'fish-a' } });
  assert.equal(edit.ok, true, JSON.stringify(edit));
  assert.equal((await service.applyPlanFromDashboard(edit.planId, { confirmationToken: edit.confirmationToken, ownerId: 'fish-a', target: { individualId: 'fish-a' } })).ok, true);
  const second = service.promptText('fish-a');
  assert.ok(second.includes('第二版偏好：回答时说明依据。'), 'new revision is reflected immediately');
  assert.ok(second.includes('人设来源：回答保持简短。'), 'unchanged source stays present');

  // External write with a different size/mtime must invalidate the cache.
  clock += 1000;
  const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  raw.sources[0].text = '外部版本：直接改文件的合成文本。';
  fs.writeFileSync(statePath, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
  const external = service.promptText('fish-a');
  assert.ok(external.includes('外部版本：直接改文件的合成文本。'), 'external file edits are not served from a stale cache');

  fs.rmSync(statePath, { force: true });
  assert.equal(service.promptText('fish-a'), '', 'deleting the file clears the prompt');
  fs.writeFileSync(statePath, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
  assert.ok(service.promptText('fish-a').includes('外部版本'), 'recreated file is read again');
});

test('R2-06 H prompt skips session-history scanning until policy, grant and purpose all allow context', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-r2-06-hprompt-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const service = createHMemoryService({ dataDir: dir, now: () => T0 });
  try {
    const owner = { workspaceId: 'ws-a', sessionId: 'session-s-a', contextAudience: 'owner' };
    const h = service.h416;
    const memory = service.addCandidate(owner, {
      content: 'R2-06 H 性能合成记忆：海风。', audience: ['owner', 'session:session-s-a'],
    });
    service.confirm(owner, memory.memoryId);

    let registered = null;
    const promptService = {
      context(definition) { registered = definition; return () => { registered = null; }; },
      section() { throw new Error('no section expected'); },
    };
    const bridge = attachHMemoryPrompt(promptService, service);
    assert.equal(bridge.attached, true);
    let scans = 0;
    const session = {
      id: 'session-s-a',
      deriveMessages() { scans += 1; return [{ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '海风 查询' }] }]; },
      snapshotEvents() { scans += 1; return []; },
    };
    const text = () => registered.text({ session });

    assert.equal(text(), '', 'policy off: empty context');
    assert.equal(scans, 0, 'policy off: the session history is not scanned');
    assert.equal(h.hasContextCandidate('session-s-a'), false);

    h.setPolicy(owner, { contextEnabled: true, contextPurpose: 'chat', contextMaxItems: 2, contextBudgetChars: 1200 });
    assert.equal(text(), '', 'grant missing: empty context');
    assert.equal(scans, 0, 'no context grant: the session history is not scanned');
    assert.equal(h.hasContextCandidate('session-s-a'), false);

    const grant = service.grant(owner, { subjectId: 'agent:session-s-a', actions: ['read'], purposes: ['chat'], expiresAt: null });
    assert.equal(grant.ok, true);
    assert.equal(h.hasContextCandidate('session-s-a'), false, 'a read-only grant is not a context grant');
    assert.equal(text(), '', 'read grant alone injects nothing');
    assert.equal(scans, 0);

    const contextGrant = service.grant(owner, { subjectId: 'agent:session-s-a', actions: ['context'], purposes: ['learn'], expiresAt: null });
    assert.equal(contextGrant.ok, true);
    assert.equal(h.hasContextCandidate('session-s-a'), false, 'purpose mismatch is not eligible');
    assert.equal(text(), '', 'purpose mismatch injects nothing');
    assert.equal(scans, 0);

    const matching = service.grant(owner, { subjectId: 'agent:session-s-a', actions: ['context'], purposes: ['chat'], expiresAt: null });
    assert.equal(matching.ok, true);
    assert.equal(h.hasContextCandidate('session-s-a'), true);
    const injected = text();
    assert.ok(injected.includes('R2-06 H 性能合成记忆：海风。'));
    assert.ok(scans > 0, 'eligible context scans the session for the latest human text');

    assert.equal(service.revokeGrant(owner, matching.grantId).ok, true);
    scans = 0;
    assert.equal(text(), '', 'revoked grant removes context at the next assembly');
    assert.equal(scans, 0, 'revoked grant skips scanning again');
    bridge.dispose();
  } finally {
    service.close();
  }
});

test('R2-06 safety: the tool exposure finding is real (all module tool groups registered unconditionally) and no tool was hidden as a shortcut', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const source = fs.readFileSync(path.join(root, 'src', 'host', 'index.js'), 'utf8');
  for (const constructor of [
    'createSoulheartAgentTools', 'createSoulheartMoodTools', 'createSoulheartPersonaTools', 'createSoulheartFDiaryTools',
    'createSoulheartHMemoryTools', 'createSoulheartHMemory416Tools', 'createSoulheartJKnowledgeTools',
    'createSoulheartLifeTools', 'createSoulheartContinuityTools', 'createSoulheartIntegrationTools',
    'createSoulheartConsoleViewTools', 'createSoulheartBdeTools',
  ]) {
    assert.ok(source.includes(constructor), `tool group still wired: ${constructor}`);
  }
  assert.equal(source.includes('tools.restrict'), false, 'no per-agent restriction was added that could hide documented capabilities');
  assert.equal(/deferLoading\s*:/.test(source), false, 'no unverified deferred-loading flag was added to production tools');
});
