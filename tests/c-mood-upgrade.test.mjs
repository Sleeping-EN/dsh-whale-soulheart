import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseStateText } from '../protocol/validate-rhythm.mjs';
import { readSettings } from '../src/host/settings-store.js';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';
import { cMoodLedgerPaths } from '../src/host/c-mood-store.js';

const LEGACY_MOOD = 'legacy-mood-from-4.2.3-do-not-migrate';
const NEW_TEXT = '4.3 升级后新增的合成自述';
const exists = (file) => fsp.stat(file).then(() => true).catch((error) => { if (error.code === 'ENOENT') return false; throw error; });

test('RELEASE-4 4.2.3 upgrade compatibility: legacy rhythm/settings stay untouched and never seed the new C ledgers', async (t) => {
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-upgrade-'));
  t.after(() => fsp.rm(home, { recursive: true, force: true }));
  const workspaceDir = path.join(home, 'workspace');
  await fsp.mkdir(workspaceDir, { recursive: true });
  const workspace = makeWorkspaceIdentity(workspaceDir, 'Upgrade workspace');

  const legacy = JSON.parse(await fsp.readFile(new URL('../examples/rhythm.json', import.meta.url), 'utf8'));
  legacy.mood = LEGACY_MOOD;
  legacy.legacy_unknown_field = 'must-survive';
  const rhythmText = `${JSON.stringify(legacy, null, 2)}\n`;
  const rhythmPath = path.join(workspaceDir, 'rhythm.json');
  await fsp.writeFile(rhythmPath, rhythmText, 'utf8');
  assert.equal(parseStateText(rhythmText).status, 'ok');
  assert.equal(parseStateText(rhythmText).data.mood, LEGACY_MOOD);
  assert.equal(JSON.parse(rhythmText).legacy_unknown_field, 'must-survive');

  // The legacy DSH/Soulheart settings file may contain fields unknown to 4.3; it must remain readable and unchanged.
  const settingsDir = path.join(home, 'soulheart');
  const settingsPath = path.join(settingsDir, 'config.json');
  const settingsText = `${JSON.stringify({ schemaVersion: 1, sourcePath: rhythmPath, legacyUnknownSetting: 'keep-me' }, null, 2)}\n`;
  await fsp.mkdir(settingsDir, { recursive: true });
  await fsp.writeFile(settingsPath, settingsText, 'utf8');
  const beforeSettings = await readSettings(settingsPath);
  assert.equal(beforeSettings.status, 'ok');
  assert.equal(beforeSettings.settings.legacyUnknownSetting, 'keep-me');

  const dataRoot = path.join(settingsDir, 'c-mood');
  assert.equal(await exists(dataRoot), false, '4.2.3 has no c-mood directory');
  const service = createCMoodService({ dataRoot, now: () => Date.parse('2026-12-24T12:00:00.000Z') });

  // First 4.3 read defaults both subjects to empty and creates nothing. The legacy mood is not a C record or Agent baseline.
  const first = await service.view(workspace);
  assert.equal(first.ok, true);
  assert.equal(first.user.status, 'missing');
  assert.equal(first.user.records.length, 0);
  assert.equal(first.agent.status, 'missing');
  assert.equal(first.agent.enabled, false);
  assert.deepEqual(first.agent.settings.baseline, { valence: 50, energy: 50, tension: 50 });
  assert.equal(first.agent.settings.impactScale, 1);
  assert.equal(first.agent.settings.halfLifeMinutes, 720);
  assert.equal(await exists(dataRoot), false, 'read-only view must not create the C data root');

  // Preview remains read-only too; it must not auto-migrate the old value.
  const preview = await service.previewAction(workspace, 'user-add', {
    occurred_date: '2026-12-24', occurred_time: null, time_zone: 'Asia/Shanghai', text: NEW_TEXT,
  }, { entry: 'dashboard' });
  assert.equal(preview.ok, true);
  assert.equal(await exists(dataRoot), false);

  const applied = await service.applyPlanFromDashboard(preview.planId, { workspace, confirmationToken: preview.confirmationToken });
  assert.equal(applied.ok, true);
  assert.equal(applied.view.user.records.length, 1);
  assert.equal(applied.view.user.records[0].text, NEW_TEXT);
  const enabledPreview = await service.previewAction(workspace, 'agent-enable', {}, { entry: 'dashboard' });
  assert.equal((await service.applyPlanFromDashboard(enabledPreview.planId, { workspace, confirmationToken: enabledPreview.confirmationToken })).ok, true);
  const event = await service.recordAgentEvent(workspace, { summary: '升级后第一件事', appraisal: '有点期待', impact: { valence: 8, energy: 0, tension: 0 } }, { entry: 'conversation', actor: 'agent', sessionId: 'upgrade-session' });
  assert.equal(event.ok, true);

  // Neither the legacy rhythm nor the legacy settings may be rewritten by the new C writes.
  assert.equal(await fsp.readFile(rhythmPath, 'utf8'), rhythmText);
  assert.equal(await fsp.readFile(settingsPath, 'utf8'), settingsText);
  assert.equal(parseStateText(await fsp.readFile(rhythmPath, 'utf8')).data.mood, LEGACY_MOOD);
  assert.equal(JSON.parse(await fsp.readFile(rhythmPath, 'utf8')).legacy_unknown_field, 'must-survive');
  const afterSettings = await readSettings(settingsPath);
  assert.equal(afterSettings.status, 'ok');
  assert.deepEqual(afterSettings.settings, beforeSettings.settings);

  // Only the explicitly added record exists; the old mood string is not copied into either new ledger.
  const paths = cMoodLedgerPaths(dataRoot, workspace);
  const userText = await fsp.readFile(paths.user, 'utf8');
  const agentText = await fsp.readFile(paths.agent, 'utf8');
  assert.equal(userText.includes(LEGACY_MOOD), false);
  assert.equal(agentText.includes(LEGACY_MOOD), false);
  const user = JSON.parse(userText);
  assert.equal(user.records.length, 1);
  assert.equal(user.records[0].text, NEW_TEXT);
  const freshView = await service.view(workspace);
  assert.equal(freshView.user.records.some((record) => record.text === LEGACY_MOOD), false);
  assert.equal(freshView.agent.events.length, 1);
});
