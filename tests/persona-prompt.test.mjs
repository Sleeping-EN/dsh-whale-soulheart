import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createPersonaService } from '../src/host/persona-service.js';
import { attachPersonaPrompt, PERSONA_PROMPT_SECTION, PERSONA_PROMPT_HEADER } from '../src/host/persona-prompt.js';

function makePromptService() {
  const sections = new Map();
  const calls = { section: 0, context: 0, assemble: 0 };
  return {
    calls, sections,
    section(definition) { calls.section += 1; sections.set(definition.name, definition); return () => sections.delete(definition.name); },
    context() { calls.context += 1; return () => {}; },
    async assemble(context = {}) {
      calls.assemble += 1;
      return { sections: [...sections.values()].map((definition) => ({ name: definition.name, text: typeof definition.text === 'function' ? definition.text(context) : definition.text })) };
    },
  };
}
async function withTemp(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-persona-prompt-'));
  try { return await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}
async function addSource(service) {
  const plan = await service.previewAction('source-add', { label: '语气', key: 'tone', scope: 'global', priority: 100, text: '平时说话温柔但不刻意卖萌。' }, { entry: 'dashboard', ownerId: 'fish-a', target: { individualId: 'fish-a' } });
  const applied = await service.applyPlanFromDashboard(plan.planId, { confirmationToken: plan.confirmationToken, ownerId: 'fish-a', target: { individualId: 'fish-a' } });
  assert.equal(applied.ok, true);
}

test('T05/T09: saved, attached and verified are distinct; real Host assemble contains exactly one persona section and survives restart', async () => withTemp(async (dir) => {
  const statePath = path.join(dir, 'persona', 'persona-state.json');
  const service = createPersonaService({ statePath, now: () => Date.parse('2026-12-25T00:00:00Z') });
  await addSource(service);
  let view = await service.view('fish-a');
  assert.equal(view.host.attached, false);
  assert.equal(view.host.verified, false);
  assert.match(view.effectivePrompt, new RegExp(PERSONA_PROMPT_HEADER));

  const prompt = makePromptService();
  const resolver = (sessionId) => sessionId === 'session-a' ? { ok: true, individualId: 'fish-a' } : { ok: false, code: 'channel-not-bound' };
  const bridge = attachPersonaPrompt(prompt, service, { resolveOwner: resolver });
  assert.equal(bridge.attached, true);
  assert.equal(prompt.calls.section, 1);
  assert.equal(prompt.calls.context, 0);
  await bridge.verify();
  await bridge.verify();
  view = await service.view('fish-a');
  assert.equal(view.host.attached, true);
  assert.equal(view.host.verified, true);
  assert.equal(view.host.markerCount, 1);
  const assembled = await prompt.assemble({ session: { id: 'session-a' } });
  assert.equal(assembled.sections.filter((section) => section.name === PERSONA_PROMPT_SECTION).length, 1);
  const text = assembled.sections.find((section) => section.name === PERSONA_PROMPT_SECTION).text;
  assert.equal(text, view.effectivePrompt);
  assert.equal((text.match(new RegExp(PERSONA_PROMPT_HEADER, 'g')) || []).length, 1);
  const emptyAssembly = await prompt.assemble();
  assert.equal(emptyAssembly.sections.find((section) => section.name === PERSONA_PROMPT_SECTION).text, '', 'no session means no individual persona text');

  // Restart the service from the same file and attach a fresh Host prompt.
  const restarted = createPersonaService({ statePath, now: () => Date.parse('2026-12-25T00:00:00Z') });
  const restartedPrompt = makePromptService();
  const restartedBridge = attachPersonaPrompt(restartedPrompt, restarted, { resolveOwner: resolver });
  await restartedBridge.verify();
  const restartedView = await restarted.view('fish-a');
  assert.equal(restartedView.sources.length, 1);
  assert.equal(restartedView.host.verified, true);
  assert.equal(restartedView.effectivePrompt, view.effectivePrompt);

  restartedBridge.dispose();
  const afterDispose = await restarted.view('fish-a');
  assert.equal(afterDispose.host.attached, false);
  assert.equal(restartedPrompt.sections.size, 0);
  bridge.dispose();
}));

test('T09: a transient boot-time assemble failure is retried instead of leaving a saved persona permanently unverified', async () => withTemp(async (dir) => {
  const statePath = path.join(dir, 'persona', 'persona-state.json');
  const service = createPersonaService({ statePath, now: () => Date.parse('2026-12-25T00:00:00Z') });
  await addSource(service);
  const base = makePromptService();
  const prompt = { ...base, async assemble() { if (!this.flaked) { this.flaked = true; throw new Error('host is still starting'); } return base.assemble(); } };
  const bridge = attachPersonaPrompt(prompt, service, { retryDelays: [10, 20, 40], resolveOwner: () => ({ ok: true, individualId: 'fish-a' }) });
  assert.equal(bridge.attached, true);
  await new Promise((resolve) => setTimeout(resolve, 150));
  const view = await service.view('fish-a');
  assert.equal(view.host.verified, true, `reason=${view.host.reason}`);
  assert.equal(view.host.reason, 'registered; empty-context-no-injection');
  await bridge.verify();
  assert.equal((await service.view('fish-a')).host.verified, true);
  bridge.dispose();
}));
