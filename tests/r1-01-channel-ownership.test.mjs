import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService } from '../src/host/console-view-service.js';
import { createIndividualConfigService, INDIVIDUAL_CONFIG_SCHEMA_VERSION } from '../src/host/individual-config-service.js';

const W = `ws_${'a'.repeat(32)}`;
const S = 'sess-1';
const NOW = () => Date.parse('2026-12-30T00:00:00Z');

async function setup(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-r1-01-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const viewsPath = path.join(dir, 'console-views.json');
  const configPath = path.join(dir, 'individual-config.json');
  const makeViews = () => createConsoleViewService({
    viewsPath, legacyLayoutsPath: path.join(dir, 'console-layouts.json'),
    verifyTarget: async (target) => ({ ok: true, verified: { workspaceId: W, workspaceName: '合成', sessionId: target.sessionId ?? null, sessionLabel: target.sessionId ?? null } }),
    targetCatalog: async () => ({ ok: true, candidates: [], binding: null }),
    now: NOW,
  });
  const makeConfig = () => createIndividualConfigService({ configPath, viewsPath, now: NOW });
  const views = makeViews();
  const a = (await views.createIndividual({ label: '甲' })).individual.individualId;
  const b = (await views.createIndividual({ label: '乙' })).individual.individualId;
  return { dir, viewsPath, configPath, views, config: makeConfig(), makeViews, makeConfig, a, b };
}

async function bind(env, individualId, { reassignConfirmed = false } = {}) {
  const preview = await env.views.bindChannelPreview({ individualId, target: { workspaceId: W, sessionId: S } });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await env.views.bindChannelApply({ previewId: preview.previewId, ...(reassignConfirmed ? { reassignConfirmed: true } : {}) });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

async function setIndividual(env, individualId, text) {
  const preview = await env.config.preview({ action: 'set-individual-expression', individualId, text });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal((await env.config.apply({ planId: preview.planId, confirm: true })).ok, true);
}

async function setChannel(env, text) {
  const preview = await env.config.preview({ action: 'set-channel-expression', workspaceId: W, sessionId: S, text });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal((await env.config.apply({ planId: preview.planId, confirm: true })).ok, true);
}

async function active(config, views) {
  return await config.resolve({ workspaceId: W, sessionId: S });
}

test('R1-01: direct rebind and unbind-then-rebind never carry the previous individual channel override', async (t) => {
  for (const pathKind of ['direct', 'unbind-rebind']) {
    const env = await setup(t);
    await bind(env, env.a);
    await setIndividual(env, env.b, 'B base');
    await setIndividual(env, env.a, 'A base');
    await setChannel(env, 'A override');
    assert.equal((await active(env.config, env.views)).value, 'A override');
    assert.match(env.config.expressionPromptForSession(S), /A override/);

    if (pathKind === 'unbind-rebind') {
      assert.equal((await env.views.unbindChannel({ workspaceId: W, sessionId: S })).ok, true);
      assert.equal(env.config.expressionPromptForSession(S), '', 'unbound channel injects nothing');
    }
    await bind(env, env.b, { reassignConfirmed: true });
    const resolved = await active(env.config, env.views);
    assert.equal(resolved.individualId, env.b);
    assert.equal(resolved.source, 'individual');
    assert.equal(resolved.value, 'B base');
    assert.equal(resolved.override, null, 'B must not see A channel override');
    const prompt = env.config.expressionPromptForSession(S);
    assert.match(prompt, /B base/);
    assert.doesNotMatch(prompt, /A override/);

    // Rebuild both services from the files on disk: the result must not change.
    const restartedViews = env.makeViews();
    const restartedConfig = env.makeConfig();
    const after = await restartedConfig.resolve({ workspaceId: W, sessionId: S });
    assert.equal(after.value, 'B base');
    assert.doesNotMatch(restartedConfig.expressionPromptForSession(S), /A override/);
    const cat = await restartedConfig.catalog();
    const channel = cat.channels.find((item) => item.sessionId === S);
    assert.equal(channel.override.preference, null);
    assert.equal(channel.legacy, null);
    void restartedViews;
  }
});

test('R1-01: a rebound individual without a base or its own override injects nothing', async (t) => {
  const env = await setup(t);
  await bind(env, env.a);
  await setChannel(env, 'A override');
  await bind(env, env.b, { reassignConfirmed: true });
  const resolved = await active(env.config, env.views);
  assert.equal(resolved.individualId, env.b);
  assert.equal(resolved.source, 'module-default');
  assert.equal(resolved.value, null);
  assert.equal(env.config.expressionPromptForSession(S), '');
});

test('R1-01: A -> B -> A restores only A own override and preserves B own override across restart', async (t) => {
  const env = await setup(t);
  await bind(env, env.a);
  await setIndividual(env, env.a, 'A base');
  await setIndividual(env, env.b, 'B base');
  await setChannel(env, 'A override');
  await bind(env, env.b, { reassignConfirmed: true });
  assert.equal((await active(env.config, env.views)).value, 'B base');
  await setChannel(env, 'B override');
  assert.equal((await active(env.config, env.views)).value, 'B override');
  await bind(env, env.a, { reassignConfirmed: true });
  assert.equal((await active(env.config, env.views)).value, 'A override', 'returning to A restores A owned override');
  const file = JSON.parse(await fsp.readFile(env.configPath, 'utf8'));
  assert.equal(file.channels[`${W}|${S}`].overrides[env.a].expression.preference, 'A override');
  assert.equal(file.channels[`${W}|${S}`].overrides[env.b].expression.preference, 'B override');
  await bind(env, env.b, { reassignConfirmed: true });
  const restarted = env.makeConfig();
  assert.equal((await restarted.resolve({ workspaceId: W, sessionId: S })).value, 'B override');
  assert.match(restarted.expressionPromptForSession(S), /B override/);
  assert.doesNotMatch(restarted.expressionPromptForSession(S), /A override/);
});

test('R1-01: a legacy R0 channel override with no owner is preserved but never effective until explicitly claimed', async (t) => {
  const env = await setup(t);
  await bind(env, env.a);
  await fsp.writeFile(env.configPath, `${JSON.stringify({
    schemaVersion: 1, revision: 3, updatedAt: '2026-12-29T00:00:00.000Z',
    individuals: {
      [env.a]: { expression: { preference: 'A base' }, paused: { value: false, at: null }, updatedAt: null },
      [env.b]: { expression: { preference: 'B base' }, paused: { value: false, at: null }, updatedAt: null },
    },
    channels: { [`${W}|${S}`]: { expression: { preference: 'R0 legacy override' }, updatedAt: '2026-12-29T00:00:00.000Z' } },
  }, null, 2)}\n`, 'utf8');
  const config = env.makeConfig();
  const resolved = await config.resolve({ workspaceId: W, sessionId: S });
  assert.equal(resolved.value, 'A base', 'an unowned R0 override must not apply to the currently bound fish');
  assert.equal(resolved.override, null);
  assert.equal(resolved.legacy, 'R0 legacy override');
  assert.equal(resolved.legacyRecord.status, 'unowned');
  assert.doesNotMatch(config.expressionPromptForSession(S), /R0 legacy override/);
  const cat = await config.catalog();
  const channel = cat.channels.find((item) => item.sessionId === S);
  assert.equal(channel.override.preference, null);
  assert.equal(channel.legacy.preference, 'R0 legacy override');
  assert.equal(channel.legacy.status, 'unowned');
  assert.equal(channel.legacyClaimable, true);

  const claim = await config.preview({ action: 'claim-legacy-channel-expression', workspaceId: W, sessionId: S });
  assert.equal(claim.ok, true, JSON.stringify(claim));
  assert.equal(claim.effect.to, 'R0 legacy override');
  assert.equal((await config.apply({ planId: claim.planId, confirm: true })).ok, true);
  const afterClaim = await config.resolve({ workspaceId: W, sessionId: S });
  assert.equal(afterClaim.value, 'R0 legacy override');
  assert.equal(afterClaim.source, 'channel');
  assert.equal(afterClaim.legacy, null, 'claimed legacy no longer behaves as unowned');
  assert.equal(afterClaim.legacyRecord.status, 'adopted');
  assert.equal(afterClaim.legacyRecord.adoptedBy, env.a);
  const onDisk = JSON.parse(await fsp.readFile(env.configPath, 'utf8'));
  assert.equal(onDisk.schemaVersion, INDIVIDUAL_CONFIG_SCHEMA_VERSION);
  assert.equal(onDisk.channels[`${W}|${S}`].legacy.status, 'adopted');
  assert.equal(onDisk.channels[`${W}|${S}`].legacy.expression.preference, 'R0 legacy override');
  assert.equal(onDisk.channels[`${W}|${S}`].overrides[env.a].expression.preference, 'R0 legacy override');
  // Rebind to B: the adopted legacy is A's override, not B's; B gets B base.
  await bind(env, env.b, { reassignConfirmed: true });
  assert.equal((await config.resolve({ workspaceId: W, sessionId: S })).value, 'B base');
  const fresh = env.makeConfig();
  assert.match(fresh.expressionPromptForSession(S), /B base/);
  assert.doesNotMatch(fresh.expressionPromptForSession(S), /R0 legacy override/);
});

test('R1-01: legacy unowned value can be explicitly discarded; after that it cannot be claimed', async (t) => {
  const env = await setup(t);
  await bind(env, env.a);
  await setIndividual(env, env.a, 'A base');
  await fsp.writeFile(env.configPath, `${JSON.stringify({
    schemaVersion: 1, revision: 1, updatedAt: null,
    individuals: { [env.a]: { expression: { preference: 'A base' }, paused: { value: false, at: null } } },
    channels: { [`${W}|${S}`]: { expression: { preference: 'Old unowned' }, updatedAt: null } },
  }, null, 2)}\n`, 'utf8');
  const config = env.makeConfig();
  const discard = await config.preview({ action: 'discard-legacy-channel-expression', workspaceId: W, sessionId: S });
  assert.equal(discard.ok, true, JSON.stringify(discard));
  assert.equal((await config.apply({ planId: discard.planId, confirm: true })).ok, true);
  const after = await config.resolve({ workspaceId: W, sessionId: S });
  assert.equal(after.value, 'A base');
  assert.equal(after.legacy, null);
  assert.equal(after.legacyRecord.status, 'discarded');
  const claimAgain = await config.preview({ action: 'claim-legacy-channel-expression', workspaceId: W, sessionId: S });
  assert.equal(claimAgain.ok, false);
  assert.equal(claimAgain.code, 'legacy-channel-expression-not-found');
  const file = JSON.parse(await fsp.readFile(env.configPath, 'utf8'));
  assert.equal(file.channels[`${W}|${S}`].legacy.expression.preference, 'Old unowned', 'original value is preserved in the record');
});

test('R1-01: a preview created before a rebind is stale and writes nothing', async (t) => {
  const env = await setup(t);
  await bind(env, env.a);
  await setIndividual(env, env.b, 'B base');
  const channelPreview = await env.config.preview({ action: 'set-channel-expression', workspaceId: W, sessionId: S, text: 'A new override' });
  assert.equal(channelPreview.ok, true);
  await bind(env, env.b, { reassignConfirmed: true });
  const stale = await env.config.apply({ planId: channelPreview.planId, confirm: true });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'preview-stale');
  const after = await env.config.resolve({ workspaceId: W, sessionId: S });
  assert.equal(after.individualId, env.b);
  assert.equal(after.value, 'B base');
  const file = JSON.parse(await fsp.readFile(env.configPath, 'utf8'));
  assert.equal(file.channels[`${W}|${S}`]?.overrides?.[env.b]?.expression?.preference ?? null, null);
});

test('R1-01: an override whose channelId or owner does not match the live binding is not effective', async (t) => {
  const env = await setup(t);
  await bind(env, env.a);
  await setIndividual(env, env.a, 'A base');
  await setChannel(env, 'A override');
  const file = JSON.parse(await fsp.readFile(env.configPath, 'utf8'));
  file.channels[`${W}|${S}`].overrides[env.a].channelId = 'ch_other_channel';
  await fsp.writeFile(env.configPath, `${JSON.stringify(file, null, 2)}\n`, 'utf8');
  const config = env.makeConfig();
  const resolved = await config.resolve({ workspaceId: W, sessionId: S });
  assert.equal(resolved.value, 'A base');
  assert.equal(resolved.override, null);
  assert.doesNotMatch(config.expressionPromptForSession(S), /A override/);
  // A foreign owner in overrides must never apply either.
  const foreign = JSON.parse(await fsp.readFile(env.configPath, 'utf8'));
  foreign.channels[`${W}|${S}`].overrides[env.b] = { ...foreign.channels[`${W}|${S}`].overrides[env.a], individualId: env.b, expression: { preference: 'foreign' } };
  await fsp.writeFile(env.configPath, `${JSON.stringify(foreign, null, 2)}\n`, 'utf8');
  assert.equal((await env.makeConfig().resolve({ workspaceId: W, sessionId: S })).value, 'A base');
});
