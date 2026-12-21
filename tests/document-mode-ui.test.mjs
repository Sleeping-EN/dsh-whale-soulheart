import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createDocumentUiServer } from '../scripts/document-mode-ui.mjs';
import { contentRevision, writeStateAtomically } from '../src/host/state-file.js';

async function withTempDir(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-document-ui-'));
  try { await run(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

const TOKEN = 'test-token';

function api(ui, route, data) {
  const init = data === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  };
  return fetch(`${ui.url}api/${route}`, init).then(async (res) => ({ status: res.status, body: await res.json() }));
}

test('Document Mode UI is loopback-token gated and imports no DSH/plugin runtime', async () => {
  const source = await fsp.readFile(new URL('../scripts/document-mode-ui.mjs', import.meta.url), 'utf8');
  const launcher = await fsp.readFile(new URL('../Start-Document-Mode.cmd', import.meta.url), 'utf8');
  const packageJson = JSON.parse(await fsp.readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.doesNotMatch(source, /from\s+['"]@deepseek-ai/);
  assert.doesNotMatch(source, /src\/host\/index/);
  assert.match(launcher, /document-mode-ui\.mjs/);
  assert.match(launcher, /--open/);
  assert.match(launcher, /SOULHEART_NO_OPEN/);
  assert.equal(packageJson.scripts['document:ui'], 'node scripts/document-mode-ui.mjs');
  assert.ok(packageJson.files.includes('Start-Document-Mode.cmd'));
  await withTempDir(async (dir) => {
    const ui = await createDocumentUiServer({ filePath: path.join(dir, 'rhythm.json'), token: TOKEN });
    try {
      assert.match(ui.url, new RegExp(`^http://127\\.0\\.0\\.1:\\d+/t/${TOKEN}/$`));
      const page = await fetch(ui.url);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /本地数据面板/);
      const noToken = await fetch(ui.url.replace(`/t/${TOKEN}/`, '/'));
      assert.equal(noToken.status, 404);
      const noJson = await fetch(`${ui.url}api/preview`, { method: 'POST', body: '{}' });
      assert.equal(noJson.status, 415);
    } finally { await ui.close(); }
  });
});

test('Document Mode UI: missing init, preview without write, confirmed apply, revision conflict, backups and restore', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'rhythm.json');
    const ui = await createDocumentUiServer({ filePath: file, token: TOKEN });
    try {
      let snap = await api(ui, 'snapshot');
      assert.equal(snap.status, 200);
      assert.equal(snap.body.state.status, 'missing');
      assert.equal(snap.body.initPreview.sleep_at, '23:00');
      assert.equal(snap.body.initPreview.pending, undefined);

      let result = await api(ui, 'init', { confirm: false });
      assert.equal(result.status, 400);
      assert.equal(result.body.code, 'confirmation-required');
      await assert.rejects(fsp.stat(file), { code: 'ENOENT' });

      result = await api(ui, 'init', { confirm: true });
      assert.equal(result.status, 200);
      assert.equal(result.body.snapshot.state.status, 'ok');
      assert.equal(result.body.snapshot.state.data.sleep_at, '23:00');
      assert.equal(typeof result.body.snapshot.state.revision, 'string');

      // Add an unknown field to prove UI writes preserve it.
      const withUnknown = JSON.parse(await fsp.readFile(file, 'utf8'));
      withUnknown.custom_keep = 'yes';
      const beforeUnknownWrite = contentRevision(await fsp.readFile(file, 'utf8'));
      const unknownWrite = await writeStateAtomically(file, withUnknown, { expectedRevision: beforeUnknownWrite });
      assert.equal(unknownWrite.ok, true);

      snap = await api(ui, 'snapshot');
      const revision = snap.body.state.revision;
      const beforePreview = await fsp.readFile(file, 'utf8');
      result = await api(ui, 'preview', {
        baseRevision: revision, edits: { today_plan: '整理笔记', pending: ['写周报', '散步'] },
      });
      assert.equal(result.status, 200);
      assert.equal(result.body.changes.length, 2);
      assert.equal(await fsp.readFile(file, 'utf8'), beforePreview, 'preview must not write');

      result = await api(ui, 'preview', { baseRevision: revision, edits: { schema_version: 99 } });
      assert.equal(result.status, 400);
      assert.equal(result.body.code, 'invalid-field');
      result = await api(ui, 'preview', { baseRevision: revision, edits: { date: snap.body.state.data.date } });
      assert.equal(result.status, 400);
      assert.equal(result.body.code, 'no-changes');
      result = await api(ui, 'preview', { baseRevision: revision, edits: { date: 'not-a-date' } });
      assert.equal(result.status, 400);
      assert.equal(result.body.code, 'invalid-state');

      result = await api(ui, 'apply', { confirm: false, baseRevision: revision, edits: { today_plan: '整理笔记' } });
      assert.equal(result.status, 400);
      assert.equal(result.body.code, 'confirmation-required');
      result = await api(ui, 'apply', {
        confirm: true, baseRevision: revision, edits: { today_plan: '整理笔记', pending: ['写周报', '散步'] },
      });
      assert.equal(result.status, 200);
      assert.equal(result.body.snapshot.state.data.today_plan, '整理笔记');
      assert.deepEqual(result.body.snapshot.state.data.pending, ['写周报', '散步']);
      assert.equal(result.body.snapshot.state.data.custom_keep, 'yes');
      assert.equal(typeof result.body.backupPath, 'string');
      const applyBackup = result.body.backupPath;
      assert.ok(result.body.snapshot.backups.some((backup) => backup.name === path.basename(result.body.backupPath)));
      assert.equal(result.body.snapshot.state.revision, contentRevision(await fsp.readFile(file, 'utf8')));

      result = await api(ui, 'preview', { baseRevision: revision, edits: { today_plan: '过期的修改' } });
      assert.equal(result.status, 409);
      assert.equal(result.body.code, 'revision-conflict');

      result = await api(ui, 'restore', { confirm: true, backupName: '..\\outside.json' });
      assert.equal(result.status, 400);
      assert.equal(result.body.code, 'invalid-backup-name');
      result = await api(ui, 'restore', { confirm: true, backupName: path.basename(applyBackup) });
      assert.equal(result.status, 200);
      assert.equal(Object.hasOwn(result.body.snapshot.state.data, 'today_plan'), false);
      assert.equal(result.body.snapshot.state.data.custom_keep, 'yes');
      assert.equal(typeof result.body.backupPath, 'string');
    } finally { await ui.close(); }
  });
});

test('Document Mode UI init creates a missing parent directory only after confirmation', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'Documents', 'Soulheart', 'rhythm.json');
    const parent = path.dirname(file);
    const ui = await createDocumentUiServer({ filePath: file, token: TOKEN });
    try {
      const snap = await api(ui, 'snapshot');
      assert.equal(snap.body.state.status, 'missing');
      let result = await api(ui, 'init', { confirm: false });
      assert.equal(result.status, 400);
      await assert.rejects(fsp.stat(parent), { code: 'ENOENT' });
      result = await api(ui, 'init', { confirm: true });
      assert.equal(result.status, 200);
      assert.equal(result.body.snapshot.state.status, 'ok');
      assert.equal((await fsp.stat(parent)).isDirectory(), true);
      assert.equal(JSON.parse(await fsp.readFile(file, 'utf8')).schema_version, 1);
    } finally { await ui.close(); }
  });
});

test('Document Mode UI import creates a missing parent directory only after confirmation', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'NewFolder', 'nested', 'rhythm.json');
    const parent = path.dirname(file);
    const text = `${JSON.stringify({
      schema_version: 1, date: '2026-02-04', sleep_at: '22:00', wake_at: '06:30',
      last_speak: '2026-02-04T05:00:00.000Z', custom_keep: 'imported',
    }, null, 2)}\n`;
    const ui = await createDocumentUiServer({ filePath: file, token: TOKEN });
    try {
      let result = await api(ui, 'import', { confirm: false, text });
      assert.equal(result.status, 400);
      await assert.rejects(fsp.stat(parent), { code: 'ENOENT' });
      result = await api(ui, 'import', { confirm: true, text });
      assert.equal(result.status, 200);
      assert.equal(result.body.snapshot.state.status, 'ok');
      assert.equal(await fsp.readFile(file, 'utf8'), text);
    } finally { await ui.close(); }
  });
});

test('Document Mode UI never initializes or edits invalid existing data, and can switch a path without writing', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'rhythm.json');
    await fsp.writeFile(file, '{"bad":', 'utf8');
    const ui = await createDocumentUiServer({ filePath: file, token: TOKEN });
    try {
      let snap = await api(ui, 'snapshot');
      assert.equal(snap.body.state.status, 'invalid-json');
      assert.equal(await fsp.readFile(file, 'utf8'), '{"bad":');

      let result = await api(ui, 'init', { confirm: true });
      assert.equal(result.status, 409);
      assert.equal(result.body.code, 'target-exists');
      result = await api(ui, 'preview', { baseRevision: 'x', edits: { today_plan: 'x' } });
      assert.equal(result.status, 409);
      assert.equal(result.body.code, 'state-not-editable');
      assert.equal(await fsp.readFile(file, 'utf8'), '{"bad":');

      const second = path.join(dir, 'second.json');
      result = await api(ui, 'init', { confirm: true });
      result = await api(ui, 'select', { path: second });
      assert.equal(result.status, 200);
      assert.equal(result.body.snapshot.file, second);
      assert.equal(result.body.snapshot.state.status, 'missing');
      result = await api(ui, 'init', { confirm: true });
      assert.equal(result.status, 200);
      assert.equal(result.body.snapshot.state.status, 'ok');
      assert.equal(await fsp.readFile(file, 'utf8'), '{"bad":');
    } finally { await ui.close(); }
  });
});

test('Document Mode UI exports valid raw state and imports validated JSON only into a missing target', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'imported.json');
    const ui = await createDocumentUiServer({ filePath: file, token: TOKEN });
    try {
      let result = await api(ui, 'export');
      assert.equal(result.status, 409);
      assert.equal(result.body.code, 'no-exportable-state');

      const text = `${JSON.stringify({
        schema_version: 1, date: '2026-02-04', sleep_at: '22:00', wake_at: '06:30',
        last_speak: '2026-02-04T05:00:00.000Z', custom_keep: 'imported', today_plan: '导入的旧计划',
      }, null, 2)}\n`;
      result = await api(ui, 'import', { confirm: false, text });
      assert.equal(result.status, 400);
      assert.equal(result.body.code, 'confirmation-required');
      await assert.rejects(fsp.stat(file), { code: 'ENOENT' });

      result = await api(ui, 'import', { confirm: true, text: '{"bad":' });
      assert.equal(result.status, 400);
      assert.equal(result.body.code, 'invalid-state');
      await assert.rejects(fsp.stat(file), { code: 'ENOENT' });

      result = await api(ui, 'import', { confirm: true, text });
      assert.equal(result.status, 200);
      assert.equal(result.body.snapshot.state.status, 'ok');
      assert.equal(result.body.snapshot.state.data.custom_keep, 'imported');
      assert.equal(result.body.snapshot.state.data.today_plan, '导入的旧计划');
      assert.equal(await fsp.readFile(file, 'utf8'), text);

      const exported = await fetch(`${ui.url}api/export`);
      assert.equal(exported.status, 200);
      assert.match(exported.headers.get('content-type'), /application\/json/);
      assert.match(exported.headers.get('content-disposition'), /^attachment;/);
      assert.equal(await exported.text(), text);

      result = await api(ui, 'import', { confirm: true, text });
      assert.equal(result.status, 409);
      assert.equal(result.body.code, 'target-exists');
      assert.match(result.body.message, /切换到这个路径/);
      assert.equal(await fsp.readFile(file, 'utf8'), text);
    } finally { await ui.close(); }
  });
});

test('Document Mode UI validation errors do not echo personal state values', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'rhythm.json');
    const canary = 'PRIVATE_PENDING_CANARY_62b1e8';
    await writeStateAtomically(file, {
      schema_version: 1, date: '2026-12-20', sleep_at: '23:00', wake_at: '07:00',
      last_speak: '2026-12-20T09:00:00.000Z', today_plan: canary,
    }, { expectedRevision: null });
    const ui = await createDocumentUiServer({ filePath: file, token: TOKEN });
    try {
      const snap = await api(ui, 'snapshot');
      const result = await api(ui, 'preview', {
        baseRevision: snap.body.state.revision,
        edits: { sleep_at: '99:99', today_plan: canary },
      });
      assert.equal(result.status, 400);
      assert.equal(result.body.code, 'invalid-state');
      assert.equal(JSON.stringify(result.body).includes(canary), false);
    } finally { await ui.close(); }
  });
});
