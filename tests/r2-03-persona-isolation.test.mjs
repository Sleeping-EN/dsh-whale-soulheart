import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPersonaService } from '../src/host/persona-service.js';
import { attachPersonaPrompt, PERSONA_PROMPT_SECTION, PERSONA_PROMPT_HEADER } from '../src/host/persona-prompt.js';
import { createSoulheartPersonaTools } from '../src/host/persona-tools.js';

const T0 = Date.parse('2026-12-31T00:00:00Z');
function temp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-r2-03-persona-')); }
async function add(service, ownerId, input, action = 'source-add') {
  const context = { entry: 'dashboard', actor: 'user', ownerId, target: { individualId: ownerId } };
  const plan = await service.previewAction(action, input, context);
  assert.equal(plan.ok, true, JSON.stringify(plan));
  return await service.applyPlanFromDashboard(plan.planId, { confirmationToken: plan.confirmationToken, ownerId, target: { individualId: ownerId } });
}
function promptService() {
  const sections = new Map();
  return {
    sections,
    section(definition) { sections.set(definition.name, definition); return () => sections.delete(definition.name); },
    context() { throw new Error('persona must use one section, not a context'); },
    async assemble(context = {}) {
      return { sections: [...sections.values()].map((definition) => ({ name: definition.name, text: definition.text(context) })) };
    },
  };
}

test('R2-03 persona state: A/B/unassigned are isolated for view, compile, prompt cache and restart', async () => {
  const dir = temp();
  const statePath = path.join(dir, 'persona', 'state.json');
  const service = createPersonaService({ statePath, now: () => T0 });
  await add(service, 'fish-a', { label: '甲', key: 'base', text: 'MARK_A_BASE' });
  await add(service, 'fish-a', { text: 'MARK_A_PREF', scope: 'work' }, 'preference-add');
  await add(service, 'fish-b', { label: '乙', key: 'base', text: 'MARK_B_BASE' });
  await add(service, 'fish-b', { text: 'MARK_B_PREF', scope: 'global' }, 'preference-add');
  const a = await service.view('fish-a');
  const b = await service.view('fish-b');
  assert.equal(a.sources.length, 1);
  assert.equal(b.sources.length, 1);
  assert.match(a.effectivePrompt, /MARK_A_BASE/);
  assert.doesNotMatch(a.effectivePrompt, /MARK_B_/);
  assert.match(a.effectivePrompt, /MARK_A_PREF/, 'owner A preference belongs in A prompt');
  assert.match(a.preferences[0].text, /MARK_A_PREF/);
  assert.match(b.effectivePrompt, /MARK_B_BASE/);
  assert.doesNotMatch(b.effectivePrompt, /MARK_A_/);
  assert.equal((await service.view()).sources.length, 0, 'no owner is unassigned, not all individuals');
  assert.equal(service.promptText('fish-a').includes('MARK_A_BASE'), true);
  assert.equal(service.promptText('fish-a').includes('MARK_B_BASE'), false);
  assert.equal(service.promptText('fish-b').includes('MARK_B_BASE'), true);
  assert.equal(service.promptText(), '', 'missing owner never injects a legacy global persona');
  const aExport = service.exportRedacted('fish-a');
  assert.equal(aExport.ok, true);
  assert.equal(aExport.document.ownerId, 'fish-a');
  assert.match(JSON.stringify(aExport.document), /MARK_A_BASE/);
  assert.doesNotMatch(JSON.stringify(aExport.document), /MARK_B_/);
  assert.doesNotMatch(JSON.stringify(a.history), /MARK_B_/, 'history summary is filtered to the owner');
  assert.equal(b.history.length >= 1, true);
  assert.doesNotMatch(JSON.stringify(b.history), /MARK_A_/);
  const reopened = createPersonaService({ statePath, now: () => T0 });
  assert.equal(reopened.promptText('fish-a').includes('MARK_A_BASE'), true);
  assert.equal(reopened.promptText('fish-a').includes('MARK_B_BASE'), false);
  assert.equal((await reopened.view('fish-a')).sources[0].ownerId, 'fish-a');
});

test('R2-03 prompt assembly: session A/B, second channel, unbound and no-session are isolated; restart and concurrent order do not leak', async () => {
  const dir = temp();
  const statePath = path.join(dir, 'persona', 'state.json');
  const service = createPersonaService({ statePath, now: () => T0 });
  await add(service, 'fish-a', { label: '甲', key: 'base', text: 'MARK_A_BASE' });
  await add(service, 'fish-b', { label: '乙', key: 'base', text: 'MARK_B_BASE' });
  const prompt = promptService();
  const resolver = (sessionId) => sessionId === 'sess-a' || sessionId === 'sess-a2'
    ? { ok: true, individualId: 'fish-a' }
    : sessionId === 'sess-b' ? { ok: true, individualId: 'fish-b' } : { ok: false, code: 'channel-not-bound' };
  const bridge = attachPersonaPrompt(prompt, service, { resolveOwner: resolver });
  assert.equal(bridge.attached, true);
  const render = async (sessionId) => {
    const assembly = await prompt.assemble(sessionId ? { session: { id: sessionId } } : {});
    return assembly.sections.find((section) => section.name === PERSONA_PROMPT_SECTION)?.text ?? '';
  };
  const a = await render('sess-a'), a2 = await render('sess-a2'), b = await render('sess-b'), unbound = await render('sess-unbound'), none = await render('');
  assert.equal((a.match(/MARK_A_BASE/g) ?? []).length, 1);
  assert.equal((a.match(/MARK_B_BASE/g) ?? []).length, 0);
  assert.equal(a, a2, 'one fish second channel shares the same base persona');
  assert.equal((b.match(/MARK_B_BASE/g) ?? []).length, 1);
  assert.equal((b.match(/MARK_A_BASE/g) ?? []).length, 0);
  assert.equal(unbound, '');
  assert.equal(none, '');
  assert.equal((await Promise.all([render('sess-a'), render('sess-b'), render('sess-a2')])).join('|').match(/MARK_A_BASE/g)?.length, 2);
  await bridge.verify();
  assert.equal((await service.view('fish-a')).host.verified, true);
  assert.equal((await service.view('fish-a')).host.unboundNoInjection, true);
  const restarted = createPersonaService({ statePath, now: () => T0 });
  const prompt2 = promptService();
  attachPersonaPrompt(prompt2, restarted, { resolveOwner: resolver });
  const after = await prompt2.assemble({ session: { id: 'sess-b' } });
  assert.match(after.sections.find((section) => section.name === PERSONA_PROMPT_SECTION).text, /MARK_B_BASE/);
  assert.doesNotMatch(after.sections.find((section) => section.name === PERSONA_PROMPT_SECTION).text, /MARK_A_BASE/);
  bridge.dispose();
});

test('R2-03 tools: current session resolves to its owner only; a plan cannot be confirmed by another fish; Host approval remains separate', async () => {
  const dir = temp();
  const service = createPersonaService({ statePath: path.join(dir, 'persona.json'), now: () => T0 });
  await add(service, 'fish-a', { label: '甲', key: 'base', text: 'MARK_A_BASE' });
  await add(service, 'fish-b', { label: '乙', key: 'base', text: 'MARK_B_BASE' });
  const approvals = [];
  const ctx = { get(name) { return name === 'approval' ? { request: async (request) => { approvals.push(request); return 'allowed-once'; } } : undefined; } };
  const tools = createSoulheartPersonaTools({
    ctx, personaService: service,
    resolveOwner: async (exec) => exec?.agent?.session?.id === 'sess-a'
      ? { ok: true, individualId: 'fish-a', workspaceId: 'ws', sessionId: 'sess-a', channelKey: 'ws|sess-a', channelId: 'ch-a', channelRevision: 1 }
      : exec?.agent?.session?.id === 'sess-b'
        ? { ok: true, individualId: 'fish-b', workspaceId: 'ws', sessionId: 'sess-b', channelKey: 'ws|sess-b', channelId: 'ch-b', channelRevision: 1 }
        : { ok: false, code: 'channel-not-bound' },
  });
  const byName = Object.fromEntries(tools.definitions.map((definition) => [definition.name, definition]));
  const execA = { agent: { session: { id: 'sess-a' } } }, execB = { agent: { session: { id: 'sess-b' } } }, execNone = { agent: { session: { id: 'sess-none' } } };
  const viewA = await byName.soulheart_persona_view.execute({}, execA);
  const viewB = await byName.soulheart_persona_view.execute({}, execB);
  assert.equal(viewA.sources[0].text, 'MARK_A_BASE');
  assert.equal(viewA.sources.some((source) => /MARK_B/.test(source.text)), false);
  assert.equal(viewB.sources[0].text, 'MARK_B_BASE');
  assert.equal((await byName.soulheart_persona_view.execute({}, execNone)).ok, false);
  const preview = await byName.soulheart_persona_preview.execute({ action: 'preference-add', text: 'ONLY_A_PREF', scope: 'global' }, execA);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const wrong = await byName.soulheart_persona_apply.execute({ planId: preview.planId }, execB);
  assert.equal(wrong.code, 'owner-mismatch');
  assert.equal(approvals.length, 0, 'owner mismatch is rejected before Host approval');
  const applied = await byName.soulheart_persona_apply.execute({ planId: preview.planId }, execA);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(approvals.length, 1);
  assert.equal((await service.view('fish-b')).preferences.some((pref) => pref.text === 'ONLY_A_PREF'), false);
  assert.equal((await service.view('fish-a')).preferences.some((pref) => pref.text === 'ONLY_A_PREF'), true);
});

test('R2-03 migration: legacy global/work text is unassigned, never injected or copied to every fish; one previewed assignment preserves content/locks/history', async () => {
  const dir = temp();
  const statePath = path.join(dir, 'persona', 'state.json');
  const legacy = createPersonaService({ statePath, now: () => T0 });
  await add(legacy, null, { label: '旧人设', key: 'legacy', text: 'LEGACY_TEXT_A', scope: 'global', locked: true, priority: 850 });
  await add(legacy, null, { text: 'LEGACY_PREF_WORK', scope: 'work' }, 'preference-add');
  const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.equal('ownerId' in raw.sources[0] && raw.sources[0].ownerId, null);
  assert.equal(raw.preferences[0].ownerId, null);
  const service = createPersonaService({ statePath, now: () => T0 });
  assert.equal((await service.view('fish-a')).sources.length, 0, 'legacy text is not attached to fish A');
  assert.equal((await service.view('fish-b')).sources.length, 0, 'legacy text is not copied to fish B');
  assert.equal(service.promptText('fish-a'), '');
  assert.equal(service.promptText('fish-b'), '');
  const pending = await service.view();
  assert.equal(pending.sources.length, 1);
  assert.equal(pending.sources[0].locked, true);
  assert.equal(pending.sources[0].priority, 850);
  assert.equal(pending.migration.unassignedSources, 1);
  const ownerView = await service.view('fish-a');
  assert.equal(ownerView.migration.needsAssignment, true);
  const cancelled = await service.previewAction('assign-unassigned', {}, { entry: 'dashboard', actor: 'user', ownerId: 'fish-a', target: { individualId: 'fish-a' } });
  assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
  assert.equal(service.cancel(cancelled.planId, { ownerId: 'fish-a', target: { individualId: 'fish-a' } }).ok, true);
  const afterCancel = createPersonaService({ statePath, now: () => T0 });
  const cancelledState = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.equal(cancelledState.sources[0].ownerId, null, 'cancelling leaves the legacy source unassigned');
  assert.equal(cancelledState.preferences[0].ownerId, null, 'cancelling leaves the legacy preference unassigned');
  assert.equal((await afterCancel.view('fish-a')).sources.length, 0);
  assert.equal(afterCancel.promptText('fish-a'), '');
  const preview = await service.previewAction('assign-unassigned', {}, { entry: 'dashboard', actor: 'user', ownerId: 'fish-a', target: { individualId: 'fish-a' } });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal((await service.view('fish-a')).sources.length, 0, 'preview does not attach');
  const applied = await service.applyPlanFromDashboard(preview.planId, { confirmationToken: preview.confirmationToken, ownerId: 'fish-a', target: { individualId: 'fish-a' } });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const a = await service.view('fish-a');
  assert.equal(a.sources[0].text, 'LEGACY_TEXT_A');
  assert.equal(a.sources[0].locked, true);
  assert.equal(a.sources[0].priority, 850);
  assert.equal(a.sources[0].ownerId, 'fish-a');
  assert.equal(a.preferences[0].text, 'LEGACY_PREF_WORK');
  assert.equal(a.preferences[0].ownerId, 'fish-a');
  assert.equal(a.history.length >= 1, true);
  assert.equal((await service.view('fish-b')).sources.length, 0);
  assert.equal(service.promptText('fish-b'), '');
  const second = await service.previewAction('assign-unassigned', {}, { entry: 'dashboard', actor: 'user', ownerId: 'fish-b', target: { individualId: 'fish-b' } });
  assert.equal(second.ok, false);
  assert.equal(second.code, 'no-unassigned-persona');
  const reopened = createPersonaService({ statePath, now: () => T0 });
  assert.match(reopened.promptText('fish-a'), /LEGACY_TEXT_A/);
  const custom = await reopened.previewAction('source-lock', { sourceId: a.sources[0].id, locked: false }, { entry: 'dashboard', actor: 'user', ownerId: 'fish-b', target: { individualId: 'fish-b' } });
  assert.equal(custom.ok, false, 'another fish cannot modify the owner-scoped source');
});
