import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPersonaService } from '../src/host/persona-service.js';
import { createSoulheartPersonaTools } from '../src/host/persona-tools.js';

const T0 = Date.parse('2026-12-31T00:00:00Z');
const OWNER = 'fish-a';
function temp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-r3-03-')); }
function scopeOf(count, revision = 1, name = '同名对话') {
  return {
    signature: Array.from({ length: count }, (_, index) => `ws|sess-${index + 1}|ch-${index + 1}|${revision}`).join(';'),
    count,
    conversations: Array.from({ length: count }, (_, index) => ({
      channelKey: `ws|sess-${index + 1}`, channelId: `ch-${index + 1}`, revision,
      workspaceId: 'ws', workspaceName: '工作区一', sessionId: `sess-${index + 1}`, shortId: `ss-${index + 1}`,
      name, nameConflict: count > 1, viewId: `vw_${index + 1}`,
    })),
  };
}
async function addPersona(service, input, ownerId = OWNER) {
  const target = { individualId: ownerId };
  const preview = await service.previewAction('source-add', input, { entry: 'dashboard', actor: 'user', ownerId, target });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPlanFromDashboard(preview.planId, { confirmationToken: preview.confirmationToken, ownerId, target });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}

test('R3-03 scope: view and preview carry every bound conversation; binding-range changes invalidate the old confirmation', async () => {
  const dir = temp();
  const file = path.join(dir, 'persona', 'persona-state.json');
  let current = scopeOf(2, 1);
  let scopeCalls = 0;
  const service = createPersonaService({
    statePath: file, now: () => T0,
    bindingScope: async (ownerId, target) => {
      scopeCalls += 1;
      assert.equal(ownerId, OWNER);
      return { ok: true, ...current, target: target ?? null };
    },
  });
  await addPersona(service, { label: '甲', key: 'base', text: 'SCOPE_A_BASE', scope: 'global' });
  const view = await service.view(OWNER);
  assert.equal(view.scope.count, 2);
  assert.equal(view.scope.conversations.length, 2);
  assert.equal(view.scope.conversations.every((conversation) => conversation.nameConflict === true), true);
  assert.equal(view.scope.signature, scopeOf(2, 1).signature);

  const target = { individualId: OWNER };
  const preview = await service.previewAction('preference-add', { text: 'SCOPE_A_PREF', scope: 'global' }, {
    entry: 'dashboard', actor: 'user', ownerId: OWNER, target,
  });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.scope.count, 2);
  assert.equal(preview.scope.signature, view.scope.signature);

  // A title change does not change which conversations are bound: the same preview still applies.
  current = { ...current, conversations: current.conversations.map((conversation) => ({ ...conversation, name: '改名后的对话' })) };
  const applied = await service.applyPlanFromDashboard(preview.planId, { confirmationToken: preview.confirmationToken, ownerId: OWNER, target });
  assert.equal(applied.ok, true, JSON.stringify(applied));

  // A third channel binding changes the shared range: the old confirmation must be refused.
  const stalePreview = await service.previewAction('preference-add', { text: 'SCOPE_STALE_PREF', scope: 'global' }, {
    entry: 'dashboard', actor: 'user', ownerId: OWNER, target,
  });
  assert.equal(stalePreview.ok, true);
  current = scopeOf(3, 2);
  const stale = await service.applyPlanFromDashboard(stalePreview.planId, { confirmationToken: stalePreview.confirmationToken, ownerId: OWNER, target });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'scope-changed');
  assert.equal(stale.reason, 'bound-conversation-range-changed');
  assert.equal(stale.currentCount, 3);
  const viewAfter = await service.view(OWNER);
  assert.equal(viewAfter.preferences.some((pref) => pref.text === 'SCOPE_STALE_PREF'), false, 'stale confirmation wrote nothing');
  assert.equal(viewAfter.scope.count, 3);
  const replay = await service.applyPlanFromDashboard(stalePreview.planId, { confirmationToken: stalePreview.confirmationToken, ownerId: OWNER, target });
  assert.equal(replay.ok, false);
  assert.equal(replay.code, 'plan-not-found', 'a scope-invalid preview is discarded and must be previewed again');

  // A fresh preview on the new range succeeds and reports all three conversations.
  const fresh = await service.previewAction('preference-add', { text: 'SCOPE_FRESH_PREF', scope: 'global' }, {
    entry: 'dashboard', actor: 'user', ownerId: OWNER, target,
  });
  assert.equal(fresh.ok, true);
  assert.equal(fresh.scope.count, 3);
  const freshApplied = await service.applyPlanFromDashboard(fresh.planId, { confirmationToken: fresh.confirmationToken, ownerId: OWNER, target });
  assert.equal(freshApplied.ok, true, JSON.stringify(freshApplied));
  assert.equal((await service.view(OWNER)).preferences.some((pref) => pref.text === 'SCOPE_FRESH_PREF'), true);
  assert.ok(scopeCalls >= 6);
});

test('R3-03 scope: a scope lookup failure fails closed and an unavailable scope is not claimed as current channel', async () => {
  const dir = temp();
  const file = path.join(dir, 'persona', 'persona-state.json');
  const failing = createPersonaService({
    statePath: file, now: () => T0,
    bindingScope: async () => ({ ok: false, code: 'owner-directory-unavailable' }),
  });
  const target = { individualId: OWNER };
  const preview = await failing.previewAction('preference-add', { text: 'SHOULD_NOT_STAGE', scope: 'global' }, {
    entry: 'dashboard', actor: 'user', ownerId: OWNER, target,
  });
  assert.equal(preview.ok, false);
  assert.equal(preview.code, 'owner-directory-unavailable');
  assert.equal(fs.existsSync(file), false, 'no preview write when the scope cannot be verified');
  // view still works for read-only legacy callers, but reports why scope is absent.
  const noScope = createPersonaService({ statePath: file, now: () => T0 });
  const view = await noScope.view(OWNER);
  assert.equal(view.ok, true);
  assert.equal(view.scope, null);
});

test('R3-03 tool results keep the current owner but do not expose other conversations\' names', async () => {
  const dir = temp();
  const file = path.join(dir, 'persona', 'persona-state.json');
  const service = createPersonaService({
    statePath: file, now: () => T0,
    bindingScope: async () => ({ ok: true, ...scopeOf(2, 1, '其他对话标题') }),
  });
  await addPersona(service, { label: '甲', key: 'base', text: 'TOOL_SCOPE_BASE', scope: 'global' });
  const tools = createSoulheartPersonaTools({
    ctx: { get() { return undefined; } }, personaService: service,
    resolveOwner: async () => ({ ok: true, individualId: OWNER, workspaceId: 'ws', sessionId: 'sess-1', channelKey: 'ws|sess-1', channelId: 'ch-1', channelRevision: 1 }),
  });
  const byName = Object.fromEntries(tools.definitions.map((definition) => [definition.name, definition]));
  const exec = { agent: { session: { id: 'sess-1' } } };
  const view = await byName.soulheart_persona_view.execute({}, exec);
  assert.equal(view.ok, true);
  assert.equal('scope' in view, false, 'Agent view must not receive the panel conversation list');
  const preview = await byName.soulheart_persona_preview.execute({ action: 'preference-add', text: 'TOOL_SCOPE_PREF', scope: 'global' }, exec);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal('scope' in preview, false);
  assert.equal((await service.view(OWNER)).scope.count, 2, 'the Host service still retains scope for panel enforcement');
});
