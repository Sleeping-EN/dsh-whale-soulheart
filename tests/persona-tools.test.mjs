import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createPersonaService } from '../src/host/persona-service.js';
import { createSoulheartPersonaTools } from '../src/host/persona-tools.js';

async function fixture(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-persona-tools-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const service = createPersonaService({ statePath: path.join(dir, 'persona', 'state.json'), now: () => Date.parse('2026-12-25T00:00:00Z') });
  const approvals = [];
  let outcome = 'rejected';
  const ctx = { get(name) { return name === 'approval' ? { request: async (request) => { approvals.push(request); return outcome; } } : undefined; } };
  const tools = createSoulheartPersonaTools({
    ctx, personaService: service,
    resolveOwner: async (exec) => exec?.agent?.session?.id === 'session-persona'
      ? { ok: true, individualId: 'fish-i', channelKey: 'ws|session-persona', channelId: 'ch-i' }
      : { ok: false, code: 'channel-not-bound' },
  });
  const byName = Object.fromEntries(tools.definitions.map((definition) => [definition.name, definition]));
  const exec = { agent: { id: 'agent-1', session: { id: 'session-persona' } }, callId: 'call-persona', signal: new AbortController().signal };
  return { service, byName, exec, approvals, setOutcome: (next) => { outcome = next; } };
}

test('I tools have no model-supplied confirmation/path, preview is read-only and approval is the only grant', async (t) => {
  const f = await fixture(t);
  for (const def of Object.values(f.byName)) {
    const props = JSON.stringify(def.parameters);
    for (const forbidden of ['workspaceId', 'workspaceRoot', 'path', 'confirm', 'confirmationToken', 'approvalOutcome', 'authorized']) {
      assert.equal(props.includes(`"${forbidden}"`), false, `${def.name} exposes ${forbidden}`);
    }
  }
  const preview = await f.byName.soulheart_persona_preview.execute({ action: 'source-add', label: '口吻', key: 'tone', text: '平时简短，不要过度卖萌。' }, f.exec);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.confirmationToken, undefined);
  assert.equal((await f.service.view('fish-i')).sources.length, 0);
  assert.equal(f.approvals.length, 0);

  const denied = await f.byName.soulheart_persona_apply.execute({ planId: preview.planId, confirm: true, approvalOutcome: 'allowed-once' }, f.exec);
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'approval-not-granted');
  assert.equal(f.approvals.length, 1);
  assert.equal(f.approvals[0].toolName, 'soulheart_persona_apply');
  assert.equal(f.approvals[0].agent, f.exec.agent);
  assert.equal((await f.service.view('fish-i')).sources.length, 0);

  const wish = await f.byName.soulheart_persona_wish_suggest.execute({ text: '今晚说话萌一点' }, f.exec);
  assert.equal(wish.ok, true);
  assert.equal(wish.classification.kind, 'temporary');
  assert.equal(wish.persisted, false);
  assert.equal((await f.service.view('fish-i')).sources.length, 0);

  f.setOutcome('allowed-once');
  const applied = await f.byName.soulheart_persona_apply.execute({ planId: preview.planId }, f.exec);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.view.sources.length, 1);
  const again = await f.byName.soulheart_persona_apply.execute({ planId: preview.planId }, f.exec);
  assert.equal(again.code, 'plan-not-found');

  const dashboardPlan = await f.service.previewAction('source-add', { label: '私页', text: '用户私页确认的内容。' }, { entry: 'dashboard', ownerId: 'fish-i', target: { individualId: 'fish-i', channelKey: 'ws|session-persona', channelId: 'ch-i' } });
  const wrongEntry = await f.byName.soulheart_persona_apply.execute({ planId: dashboardPlan.planId }, f.exec);
  assert.equal(wrongEntry.code, 'approval-entry-mismatch');
  assert.equal((await f.service.view('fish-i')).sources.length, 1);

  const cancelPreview = await f.byName.soulheart_persona_preview.execute({ action: 'preference-add', text: '以后再改', scope: 'global' }, f.exec);
  assert.equal(cancelPreview.ok, true);
  assert.equal((await f.byName.soulheart_persona_cancel.execute({ planId: cancelPreview.planId }, f.exec)).ok, true);
  assert.equal((await f.byName.soulheart_persona_apply.execute({ planId: cancelPreview.planId }, f.exec)).code, 'plan-not-found');
});
