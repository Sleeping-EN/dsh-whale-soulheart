import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPersonaService, PERSONA_HISTORY_LIMIT } from '../src/host/persona-service.js';

const T0 = Date.parse('2026-12-31T00:00:00Z');
const ISO = '2026-12-31T00:00:00.000Z';
function temp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-r3-01-')); }
function source(id, text, extra = {}) {
  return { id, key: id, label: id, scope: 'global', priority: 850, locked: true, text, ...extra };
}
function preference(id, text, extra = {}) {
  return { id, text, scope: 'global', kind: 'long_term', ...extra };
}
function snapshot(sources = [], preferences = []) { return { sources, preferences }; }
function stateFile(dir) { return path.join(dir, 'persona', 'persona-state.json'); }
function writeState(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}
function readState(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function legacyR1State() {
  const s = source('ps_legacy_source', 'A_TEXT');
  const p = preference('pp_legacy_pref', 'PREF');
  return {
    schemaVersion: 1, revision: 2, updatedAt: ISO,
    sources: [s], preferences: [p],
    history: [{ revision: 1, at: ISO, action: 'source-add', summary: '新增旧来源', snapshot: snapshot([s], []) }],
  };
}
async function addPlan(service, action, input, ownerId = 'fish-a') {
  const target = { individualId: ownerId };
  const preview = await service.previewAction(action, input, { entry: 'dashboard', actor: 'user', ownerId, target });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await service.applyPlanFromDashboard(preview.planId, { confirmationToken: preview.confirmationToken, ownerId, target });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}
async function assign(service) { return await addPlan(service, 'assign-unassigned', {}, 'fish-a'); }
async function rollback(service, revision) {
  const ownerId = 'fish-a';
  const target = { individualId: ownerId };
  const preview = await service.previewAction('rollback', { revision }, { entry: 'dashboard', actor: 'user', ownerId, target });
  return { preview, target, ownerId };
}
async function applyPreview(service, preview) {
  const ownerId = 'fish-a';
  return await service.applyPlanFromDashboard(preview.planId, {
    confirmationToken: preview.confirmationToken, ownerId, target: { individualId: ownerId },
  });
}
function backupBytes(file, meta) {
  if (!meta?.file) return null;
  return fs.readFileSync(path.join(path.dirname(file), meta.file));
}

test('R3-01 legacy R1 assignment restores both historical versions and keeps a full original backup', async () => {
  const base = legacyR1State();
  for (const revision of [1, 2]) {
    const dir = temp();
    const file = stateFile(dir);
    writeState(file, base);
    const originalBytes = fs.readFileSync(file);
    const service = createPersonaService({ statePath: file, now: () => T0 });
    const before = await service.view('fish-a');
    assert.equal(before.sources.length, 0);
    assert.equal(before.migration.unassignedSources, 1);
    await assign(service);
    const view = await service.view('fish-a');
    assert.equal(view.sources.length, 1);
    assert.equal(view.preferences.length, 1);
    const v1 = view.history.find((entry) => entry.revision === 1);
    const v2 = view.history.find((entry) => entry.revision === 2);
    assert.equal(v1.sourceCount, 1);
    assert.equal(v1.preferenceCount, 0);
    assert.equal(v2.sourceCount, 1);
    assert.equal(v2.preferenceCount, 1);
    const raw = readState(file);
    assert.equal(raw.history.every((entry) => entry.ownerId === 'fish-a'), true);
    assert.equal(raw.history.every((entry) => entry.snapshot.sources.every((item) => item.ownerId === 'fish-a')), true);
    assert.equal(raw.history.every((entry) => entry.snapshot.preferences.every((item) => item.ownerId === 'fish-a')), true);
    const backup = raw.ownershipHistory?.backups?.[0];
    assert.ok(backup, 'assignment must record a pre-migration backup');
    assert.equal(backup.action, 'assign-unassigned');
    assert.equal(backup.fromRevision, 2);
    assert.deepEqual(backupBytes(file, backup), originalBytes, 'backup keeps the exact original bytes');
    const { preview } = await rollback(service, revision);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.scope === null || preview.scope?.signature === undefined, true);
    const rolled = await applyPreview(service, preview);
    assert.equal(rolled.ok, true, JSON.stringify(rolled));
    const restored = await service.view('fish-a');
    assert.equal(restored.sources.length, 1);
    assert.equal(restored.sources[0].text, 'A_TEXT');
    assert.equal(restored.sources[0].locked, true);
    assert.equal(restored.sources[0].priority, 850);
    assert.equal(restored.sources[0].scope, 'global');
    if (revision === 1) {
      assert.equal(restored.preferences.length, 0);
      assert.equal(service.promptText('fish-a').includes('PREF'), false);
    } else {
      assert.equal(restored.preferences.length, 1);
      assert.equal(restored.preferences[0].text, 'PREF');
      assert.equal(service.promptText('fish-a').includes('PREF'), true);
    }
    const reopened = createPersonaService({ statePath: file, now: () => T0 });
    const afterRestart = await reopened.view('fish-a');
    assert.equal(afterRestart.sources.length, 1);
    assert.equal(afterRestart.sources[0].text, 'A_TEXT');
    assert.equal(afterRestart.sources[0].locked, true);
    assert.equal(afterRestart.preferences.length, revision === 1 ? 0 : 1);
    assert.match(reopened.promptText('fish-a'), /A_TEXT/);
  }
});

test('R3-01 an already R2-migrated history (outer owner, unowned snapshot items) can roll back without reinstall', async () => {
  const dir = temp();
  const file = stateFile(dir);
  const s = source('ps_legacy_source', 'A_TEXT');
  const p = preference('pp_legacy_pref', 'PREF');
  const r2State = {
    schemaVersion: 1, revision: 3, updatedAt: ISO,
    sources: [{ ...s, ownerId: 'fish-a' }], preferences: [{ ...p, ownerId: 'fish-a' }],
    history: [
      { revision: 1, at: ISO, action: 'source-add', summary: '旧版本1', snapshot: snapshot([s], []), ownerId: 'fish-a' },
      { revision: 2, at: ISO, action: 'assign-unassigned', summary: '旧版本2', snapshot: snapshot([s], [p]), ownerId: 'fish-a' },
    ],
  };
  writeState(file, r2State);
  const rawBefore = fs.readFileSync(file);
  const service = createPersonaService({ statePath: file, now: () => T0 });
  const view = await service.view('fish-a');
  assert.equal(view.history.find((entry) => entry.revision === 1).sourceCount, 1);
  assert.equal(view.history.find((entry) => entry.revision === 1).preferenceCount, 0);
  assert.equal(view.history.find((entry) => entry.revision === 2).sourceCount, 1);
  assert.equal(view.history.find((entry) => entry.revision === 2).preferenceCount, 1);
  assert.deepEqual(fs.readFileSync(file), rawBefore, 'view is read-only on an R2-migrated file');
  const { preview } = await rollback(service, 1);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.diff?.after?.sources, 1);
  const applied = await applyPreview(service, preview);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const rawAfter = readState(file);
  assert.equal(rawAfter.sources.length, 1);
  assert.equal(rawAfter.sources[0].text, 'A_TEXT');
  assert.equal(rawAfter.sources[0].locked, true);
  assert.equal(rawAfter.sources[0].priority, 850);
  assert.equal(rawAfter.preferences.length, 0);
  assert.equal(rawAfter.history.every((entry) => entry.ownerId === 'fish-a'), true);
  assert.equal(rawAfter.history.filter((entry) => entry.revision <= 2).every((entry) => entry.snapshot.sources.every((item) => item.ownerId === 'fish-a')), true);
  const backup = rawAfter.ownershipHistory?.backups?.[0];
  assert.ok(backup);
  assert.deepEqual(backupBytes(file, backup), rawBefore, 'repair keeps the original R2 state bytes');
  const reopened = createPersonaService({ statePath: file, now: () => T0 });
  assert.match(reopened.promptText('fish-a'), /A_TEXT/);
  assert.equal(reopened.promptText('fish-a').includes('PREF'), false);
});

test('R3-01 mixed owners are isolated; true empty versions restore empty; ambiguous history is refused', async () => {
  const dir = temp();
  const file = stateFile(dir);
  const a = source('ps_a', 'A_TEXT', { ownerId: 'fish-a' });
  const b = source('ps_b', 'B_TEXT', { ownerId: 'fish-b' });
  const p = preference('pp_a', 'A_PREF', { ownerId: 'fish-a' });
  // A's history snapshot includes an unowned copy of B's current source, which must not be claimed by A.
  writeState(file, {
    schemaVersion: 1, revision: 4, updatedAt: ISO,
    sources: [a, b], preferences: [p],
    history: [
      { revision: 1, at: ISO, action: 'source-add', summary: 'old A', snapshot: snapshot([{ ...a, ownerId: undefined }, { ...b, ownerId: undefined }], []), ownerId: 'fish-a' },
      { revision: 2, at: ISO, action: 'preference-add', summary: 'old B', snapshot: snapshot([{ ...b, ownerId: 'fish-b' }], []), ownerId: 'fish-b' },
    ],
  });
  const service = createPersonaService({ statePath: file, now: () => T0 });
  const viewA = await service.view('fish-a');
  assert.equal(viewA.history.find((entry) => entry.revision === 1).sourceCount, 1, 'B current owner excludes it from A');
  const { preview } = await rollback(service, 1);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await applyPreview(service, preview);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const current = await service.view('fish-a');
  assert.equal(current.sources.length, 1);
  assert.equal(current.sources[0].text, 'A_TEXT');
  assert.equal(current.preferences.length, 0);
  const viewB = await service.view('fish-b');
  assert.equal(viewB.sources.length, 1);
  assert.equal(viewB.sources[0].text, 'B_TEXT');
  assert.equal(viewB.history.length, 1);
  const raw = readState(file);
  const aHistory = raw.history.find((entry) => entry.ownerId === 'fish-a');
  assert.equal(aHistory.snapshot.sources.find((item) => item.id === 'ps_b').ownerId ?? null, null, 'B is never assigned to A');

  // A genuinely empty historical version must be restorable (A becomes empty, B stays).
  const dir2 = temp();
  const file2 = stateFile(dir2);
  writeState(file2, {
    schemaVersion: 1, revision: 2, updatedAt: ISO,
    sources: [{ ...source('ps_empty_test', 'A_TEXT'), ownerId: 'fish-a' }], preferences: [],
    history: [{ revision: 1, at: ISO, action: 'clear', summary: 'true empty', snapshot: snapshot([], []), ownerId: 'fish-a' }],
  });
  const emptyService = createPersonaService({ statePath: file2, now: () => T0 });
  const emptyPreview = (await rollback(emptyService, 1)).preview;
  assert.equal(emptyPreview.ok, true, JSON.stringify(emptyPreview));
  assert.equal(emptyPreview.diff.after.sources, 0);
  assert.equal((await applyPreview(emptyService, emptyPreview)).ok, true);
  assert.equal((await emptyService.view('fish-a')).sources.length, 0);

  // An unowned item still pending in current data makes an old snapshot ambiguous.
  const dir3 = temp();
  const file3 = stateFile(dir3);
  const pending = source('ps_pending', 'PENDING');
  writeState(file3, {
    schemaVersion: 1, revision: 3, updatedAt: ISO,
    sources: [{ ...source('ps_wrong', 'WRONG_MARK'), ownerId: 'fish-a' }, pending], preferences: [],
    history: [{ revision: 1, at: ISO, action: 'source-add', summary: 'ambiguous', snapshot: snapshot([pending], []), ownerId: 'fish-a' }],
  });
  const ambiguous = createPersonaService({ statePath: file3, now: () => T0 });
  const beforeBytes = fs.readFileSync(file3);
  const ambiguousView = await ambiguous.view('fish-a');
  assert.equal(ambiguousView.history[0].restoreBlocked, true);
  const rejected = await ambiguous.previewAction('rollback', { revision: 1 }, { entry: 'dashboard', actor: 'user', ownerId: 'fish-a', target: { individualId: 'fish-a' } });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, 'history-ownership-ambiguous');
  assert.deepEqual(fs.readFileSync(file3), beforeBytes, 'ambiguous rollback writes nothing');
});

test('R3-01 cancel/repeat migration is idempotent; the global 30-entry cap can remove an older owner history', async () => {
  const dir = temp();
  const file = stateFile(dir);
  writeState(file, legacyR1State());
  const service = createPersonaService({ statePath: file, now: () => T0 });
  const original = fs.readFileSync(file);
  const cancelPreview = await service.previewAction('assign-unassigned', {}, { entry: 'dashboard', actor: 'user', ownerId: 'fish-a', target: { individualId: 'fish-a' } });
  assert.equal(cancelPreview.ok, true);
  assert.equal(service.cancel(cancelPreview.planId, { ownerId: 'fish-a', target: { individualId: 'fish-a' } }).ok, true);
  assert.deepEqual(fs.readFileSync(file), original, 'cancel does not migrate or create a backup');
  await assign(service);
  const once = readState(file);
  assert.equal((once.ownershipHistory?.backups ?? []).length, 1);
  const second = await service.previewAction('assign-unassigned', {}, { entry: 'dashboard', actor: 'user', ownerId: 'fish-a', target: { individualId: 'fish-a' } });
  assert.equal(second.ok, false);
  assert.equal(second.code, 'no-unassigned-persona');
  assert.equal((readState(file).ownershipHistory?.backups ?? []).length, 1);
  const reopened = createPersonaService({ statePath: file, now: () => T0 });
  assert.equal((await reopened.view('fish-a')).sources.length, 1);
  assert.equal((await reopened.view('fish-a')).preferences.length, 1);

  // B makes 30 ordinary edits. The shared history cap pushes A's old revisions out.
  const beforeB = await reopened.view('fish-a');
  assert.equal(beforeB.history.some((entry) => entry.revision === 1), true);
  for (let index = 0; index < PERSONA_HISTORY_LIMIT; index += 1) {
    await addPlan(reopened, 'preference-add', { text: `B_EDIT_${index}`, scope: 'global' }, 'fish-b');
  }
  const raw = readState(file);
  assert.equal(raw.history.length, PERSONA_HISTORY_LIMIT);
  const afterB = await reopened.view('fish-a');
  assert.equal(afterB.sources.length, 1, 'A current content is still present');
  assert.equal(afterB.history.some((entry) => entry.revision === 1), false, 'B edits consumed the shared 30-entry history window');
  const oldRollback = await reopened.previewAction('rollback', { revision: 1 }, { entry: 'dashboard', actor: 'user', ownerId: 'fish-a', target: { individualId: 'fish-a' } });
  assert.equal(oldRollback.ok, false);
  assert.equal(oldRollback.code, 'revision-not-found');
});
