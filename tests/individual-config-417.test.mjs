import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService } from '../src/host/console-view-service.js';
import { createIndividualConfigService, INDIVIDUAL_CAPABILITY_SCOPES } from '../src/host/individual-config-service.js';
import { attachIndividualPrompt, INDIVIDUAL_PROMPT_CONTEXT } from '../src/host/individual-prompt.js';

const W = `ws_${'a'.repeat(32)}`;
const W2 = `ws_${'b'.repeat(32)}`;
const candidates = [
  { workspaceId: W, registryId: 'reg-a', root: 'C:/synthetic/a', workspaceName: '合成工作区', sessions: [
    { sessionId: 'sess-1', sessionLabel: '会话一', availability: 'live', selectable: true },
    { sessionId: 'sess-2', sessionLabel: '会话二', availability: 'live', selectable: true },
  ] },
  { workspaceId: W2, registryId: 'reg-b', root: 'C:/synthetic/b', workspaceName: '第二工作区', sessions: [
    { sessionId: 'sess-3', sessionLabel: '会话三', availability: 'live', selectable: true },
  ] },
];

async function tempEnv() {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-individual-config-'));
  return {
    dir,
    viewsPath: path.join(dir, 'console-views.json'),
    legacyPath: path.join(dir, 'console-layouts.json'),
    configPath: path.join(dir, 'individual-config.json'),
  };
}

function viewsFor(env) {
  return createConsoleViewService({
    viewsPath: env.viewsPath,
    legacyLayoutsPath: env.legacyPath,
    verifyTarget: async (target) => {
      const workspace = candidates.find((item) => item.workspaceId === target.workspaceId);
      if (!workspace) return { ok: false, failure: { reason: 'workspace-not-registered' } };
      const session = target.sessionId ? workspace.sessions.find((item) => item.sessionId === target.sessionId) : null;
      if (target.sessionId && !session) return { ok: false, failure: { reason: 'session-not-registered' } };
      return { ok: true, verified: {
        workspaceId: workspace.workspaceId, workspaceName: workspace.workspaceName,
        sessionId: target.sessionId ?? null, sessionLabel: session?.sessionLabel ?? null,
      } };
    },
    targetCatalog: async () => ({ ok: true, candidates, binding: null }),
    now: () => Date.parse('2026-12-30T00:00:00Z'),
  });
}

function configFor(env) {
  return createIndividualConfigService({ configPath: env.configPath, viewsPath: env.viewsPath, now: () => Date.parse('2026-12-30T00:00:00Z') });
}

async function bind(views, individualId, sessionId, workspaceId = W) {
  const preview = await views.bindChannelPreview({ individualId, target: { workspaceId, sessionId } });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await views.bindChannelApply({ previewId: preview.previewId });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}

test('4.17 Q624/Q625: individual expression applies through inheritance, channel override and clear', async (t) => {
  const env = await tempEnv();
  t.after(() => fsp.rm(env.dir, { recursive: true, force: true }));
  const views = viewsFor(env);
  const config = configFor(env);
  const a = (await views.createIndividual({ label: '甲鱼' })).individual.individualId;
  const b = (await views.createIndividual({ label: '乙鱼' })).individual.individualId;
  await bind(views, a, 'sess-1');
  await bind(views, a, 'sess-2');
  await bind(views, b, 'sess-3', W2);

  const empty = await config.resolve({ workspaceId: W, sessionId: 'sess-1' });
  assert.equal(empty.ok, true);
  assert.equal(empty.bound, true);
  assert.equal(empty.source, 'module-default');
  assert.equal(empty.value, null);

  const p1 = await config.preview({ action: 'set-individual-expression', individualId: a, text: '说话短一点，别写小作文。' });
  assert.equal(p1.ok, true);
  assert.equal(p1.revision, 0);
  assert.equal(p1.effect.to, '说话短一点，别写小作文。');
  assert.deepEqual(p1.notInherited, ['permissions', 'audiences', 'proactive-delivery-eligibility']);
  assert.equal(p1.affectedChannels.length, 2, 'only the two channels bound to this individual');
  const refused = await config.apply({ planId: p1.planId });
  assert.equal(refused.ok, false);
  assert.equal(refused.code, 'confirm-required');
  const applied = await config.apply({ planId: p1.planId, confirm: true });
  assert.equal(applied.ok, true);
  assert.equal(applied.revision, 1);
  const file = JSON.parse(await fsp.readFile(env.configPath, 'utf8'));
  assert.equal(file.individuals[a].expression.preference, '说话短一点，别写小作文。');

  const s1 = await config.resolve({ workspaceId: W, sessionId: 'sess-1' });
  assert.equal(s1.source, 'individual');
  assert.equal(s1.value, '说话短一点，别写小作文。');
  const s2 = await config.resolve({ workspaceId: W, sessionId: 'sess-2' });
  assert.equal(s2.source, 'individual');
  const s3 = await config.resolve({ workspaceId: W2, sessionId: 'sess-3' });
  assert.equal(s3.individualId, b);
  assert.equal(s3.value, null, 'another individual in the same install is not affected');

  const p2 = await config.preview({ action: 'set-channel-expression', workspaceId: W, sessionId: 'sess-1', text: '对一多一点耐心。' });
  assert.equal(p2.ok, true);
  assert.equal(p2.affectedChannels.length, 1);
  assert.equal((await config.apply({ planId: p2.planId, confirm: true })).ok, true);
  const override = await config.resolve({ workspaceId: W, sessionId: 'sess-1' });
  assert.equal(override.source, 'channel');
  assert.equal(override.value, '对一多一点耐心。');
  assert.equal(override.base, '说话短一点，别写小作文。');
  const sibling = await config.resolve({ workspaceId: W, sessionId: 'sess-2' });
  assert.equal(sibling.source, 'individual', 'same individual, different channel keeps its own effective value');
  assert.equal(sibling.value, '说话短一点，别写小作文。');

  const clear = await config.preview({ action: 'clear-channel-expression', workspaceId: W, sessionId: 'sess-1' });
  assert.equal(clear.ok, true);
  assert.equal((await config.apply({ planId: clear.planId, confirm: true })).ok, true);
  const restored = await config.resolve({ workspaceId: W, sessionId: 'sess-1' });
  assert.equal(restored.source, 'individual');
  assert.equal(restored.value, '说话短一点，别写小作文。');
  assert.equal(JSON.parse(await fsp.readFile(env.configPath, 'utf8')).channels[`${W}|sess-1`], undefined);

  const cat = await config.catalog();
  assert.equal(cat.ok, true);
  assert.equal(cat.capabilities.some((item) => item.key === 'expression' && item.editable === true), true);
  assert.equal(cat.capabilities.some((item) => item.key !== 'expression' && item.editable === true), false);
  assert.equal(cat.individuals.find((item) => item.individualId === a).expression.preference, '说话短一点，别写小作文。');
  assert.equal(INDIVIDUAL_CAPABILITY_SCOPES.some((item) => item.key === 'memory' && item.editable === false), true);
});

test('4.17 Q624/Q625: prompt injection follows the bound channel, unbind and pause fail closed, and stale previews are rejected', async (t) => {
  const env = await tempEnv();
  t.after(() => fsp.rm(env.dir, { recursive: true, force: true }));
  const views = viewsFor(env);
  const config = configFor(env);
  const a = (await views.createIndividual({ label: '甲鱼' })).individual.individualId;
  await bind(views, a, 'sess-1');
  await bind(views, a, 'sess-2');

  const base = await config.preview({ action: 'set-individual-expression', individualId: a, text: '共用表达基础。' });
  assert.equal((await config.apply({ planId: base.planId, confirm: true })).ok, true);
  const override = await config.preview({ action: 'set-channel-expression', workspaceId: W, sessionId: 'sess-1', text: '渠道一的覆盖。' });
  assert.equal((await config.apply({ planId: override.planId, confirm: true })).ok, true);

  const registered = [];
  const promptService = {
    context(options) { registered.push(options); return () => { options.disposed = true; }; },
    assemble(context) { return registered.map((options) => ({ name: options.name, text: options.text(context) })); },
  };
  const bridge = attachIndividualPrompt(promptService, config);
  assert.equal(bridge.attached, true);
  assert.equal(registered[0].name, INDIVIDUAL_PROMPT_CONTEXT);
  assert.equal(registered[0].interpolate, false);

  const sections = promptService.assemble({ session: { id: 'sess-1' } });
  assert.equal(sections.length, 1);
  assert.match(sections[0].text, /Soulheart 个体表达偏好/);
  assert.match(sections[0].text, /渠道一的覆盖。/);
  assert.match(sections[0].text, /不改变人设基础、授权、受众或投递资格/);
  const second = promptService.assemble({ session: { id: 'sess-2' } });
  assert.match(second[0].text, /共用表达基础。/);
  assert.doesNotMatch(second[0].text, /渠道一的覆盖。/);
  assert.equal(promptService.assemble({ session: { id: 'sess-unknown' } })[0].text, '');
  assert.equal(promptService.assemble({})[0].text, '');

  // Unbinding one channel stops its injection immediately; the other channel keeps working.
  const unbound = await views.unbindChannel({ workspaceId: W, sessionId: 'sess-1' });
  assert.equal(unbound.ok, true);
  assert.equal(promptService.assemble({ session: { id: 'sess-1' } })[0].text, '');
  assert.equal(promptService.assemble({ session: { id: 'sess-2' } })[0].text.includes('共用表达基础。'), true);

  // Pausing the individual suppresses its layer; the binding itself stays active.
  const pause = await config.preview({ action: 'pause-individual', individualId: a });
  assert.equal((await config.apply({ planId: pause.planId, confirm: true })).ok, true);
  assert.equal(promptService.assemble({ session: { id: 'sess-2' } })[0].text, '');
  const paused = await config.resolve({ workspaceId: W, sessionId: 'sess-2' });
  assert.equal(paused.paused, true);
  assert.equal(paused.bound, true);
  assert.equal(paused.source, 'paused');
  const resume = await config.preview({ action: 'resume-individual', individualId: a });
  assert.equal((await config.apply({ planId: resume.planId, confirm: true })).ok, true);
  assert.equal(promptService.assemble({ session: { id: 'sess-2' } })[0].text.includes('共用表达基础。'), true);

  // Two previews from the same revision: the first write makes the second stale.
  const first = await config.preview({ action: 'set-individual-expression', individualId: a, text: '第一份。' });
  const secondPreview = await config.preview({ action: 'set-individual-expression', individualId: a, text: '第二份。' });
  assert.equal((await config.apply({ planId: first.planId, confirm: true })).ok, true);
  const stale = await config.apply({ planId: secondPreview.planId, confirm: true });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'preview-stale');
  assert.equal((await config.resolve({ workspaceId: W, sessionId: 'sess-2' })).value, '第一份。');

  bridge.dispose();
  assert.equal(registered[0].disposed, true);
  assert.equal(promptService.assemble({ session: { id: 'sess-2' } })[0].text, '');
});

test('4.17 Q624: invalid text, unbound channel settings and damaged state fail closed', async (t) => {
  const env = await tempEnv();
  t.after(() => fsp.rm(env.dir, { recursive: true, force: true }));
  const views = viewsFor(env);
  const config = configFor(env);
  const a = (await views.createIndividual({ label: '甲鱼' })).individual.individualId;
  const tooLong = await config.preview({ action: 'set-individual-expression', individualId: a, text: '长'.repeat(401) });
  assert.equal(tooLong.ok, false);
  assert.equal(tooLong.code, 'expression-text-too-long');
  const notBound = await config.preview({ action: 'set-channel-expression', workspaceId: W, sessionId: 'sess-1', text: '无效目标' });
  assert.equal(notBound.ok, false);
  assert.equal(notBound.code, 'channel-not-bound');
  await fsp.writeFile(env.configPath, '{ not json', 'utf8');
  const bad = await config.catalog();
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'individual-config-invalid');
  const badResolve = await config.resolve({ workspaceId: W, sessionId: 'sess-1' });
  assert.equal(badResolve.ok, false);
  assert.equal(config.expressionPromptForSession('sess-1'), '');
});

test('4.17 Q624: a session id bound in two workspaces is ambiguous and injects nothing', async (t) => {
  const env = await tempEnv();
  t.after(() => fsp.rm(env.dir, { recursive: true, force: true }));
  const fishA = `fish_${'a'.repeat(32)}`;
  const fishB = `fish_${'b'.repeat(32)}`;
  const channel = (workspaceId, individualId) => ({
    channelId: `ch_${individualId.slice(5, 13)}`, workspaceId, sessionId: 'dup-session', individualId,
    status: 'active', source: 'test', createdAt: '2026-12-30T00:00:00.000Z', updatedAt: '2026-12-30T00:00:00.000Z', revision: 1, previousBindings: [],
  });
  await fsp.writeFile(env.viewsPath, `${JSON.stringify({
    schemaVersion: 1, directoryRevision: 1, nextViewNumber: 1, views: {}, accesses: {},
    fish: {
      [fishA]: { fishId: fishA, workspaceId: W, label: '甲', color: null, avatar: null, emoji: null },
      [fishB]: { fishId: fishB, workspaceId: W2, label: '乙', color: null, avatar: null, emoji: null },
    },
    channels: { [`${W}|dup-session`]: channel(W, fishA), [`${W2}|dup-session`]: channel(W2, fishB) },
    individualMigration: { version: 1, appliedAt: '2026-12-30T00:00:00.000Z', mappedFish: 2, mappedChannels: 2, pending: [] },
    preferences: { lastSelectedViewId: null, homeViewId: null, tabBarHidden: false, unreadCountsEnabled: false },
    legacy: { initialized: false, imported: {} }, proposals: [], displayGrants: [], operations: {},
  }, null, 2)}\n`, 'utf8');
  await fsp.writeFile(env.configPath, `${JSON.stringify({
    schemaVersion: 1, revision: 2, updatedAt: null,
    individuals: {
      [fishA]: { expression: { preference: '甲的表达' }, paused: { value: false, at: null } },
      [fishB]: { expression: { preference: '乙的表达' }, paused: { value: false, at: null } },
    },
    channels: {},
  }, null, 2)}\n`, 'utf8');
  const config = configFor(env);
  assert.equal(config.expressionPromptForSession('dup-session'), '', 'ambiguous session ids must not guess a channel');
  assert.equal(config.expressionPromptForSession(''), '');
});
