import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createDocumentUiServer } from '../scripts/document-mode-ui.mjs';

const TOKEN = 'c-mood-test-token';
const BASE = { occurred_date: '2026-12-23', occurred_time: null, time_zone: 'Asia/Shanghai', text: '有点紧张' };

function api(ui, route, data) {
  const init = data === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
  return fetch(`${ui.url}api/${route}`, init).then(async (res) => ({ status: res.status, body: await res.json() }));
}

test('Document Mode mood page is token-gated and shares one local workspace-bound ledger through preview and confirmation', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-doc-mood-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'rhythm.json');
  const dataRoot = path.join(dir, 'state');
  const ui = await createDocumentUiServer({ filePath: file, token: TOKEN, moodDataRoot: dataRoot });
  try {
    const main = await fetch(ui.url);
    assert.match(await main.text(), /打开 C 心情页面/);
    const moodPage = await fetch(`${ui.url}mood`);
    assert.equal(moodPage.status, 200);
    assert.match(await moodPage.text(), /C 心情与变化/);
    const noToken = await fetch(ui.url.replace(`/t/${TOKEN}/`, '/api/mood'));
    assert.equal(noToken.status, 404);

    let snap = await api(ui, 'mood');
    assert.equal(snap.status, 200);
    assert.equal(snap.body.ok, true);
    assert.equal(snap.body.user.status, 'missing');
    assert.equal(snap.body.agent.enabled, false);
    assert.equal(snap.body.workspace.root, await fsp.realpath(dir));

    const preview = await api(ui, 'mood/preview', { action: 'user-add', input: BASE });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.ok, true);
    assert.equal(typeof preview.body.confirmationToken, 'string');
    const before = await api(ui, 'mood');
    assert.equal(before.body.user.records.length, 0);
    const noTokenApply = await api(ui, 'mood/apply', { planId: preview.body.planId });
    assert.equal(noTokenApply.status, 200);
    assert.equal(noTokenApply.body.ok, false);
    assert.equal(noTokenApply.body.code, 'confirmation-required');
    const applied = await api(ui, 'mood/apply', { planId: preview.body.planId, confirmationToken: preview.body.confirmationToken });
    assert.equal(applied.body.ok, true);
    assert.equal(applied.body.view.user.records.length, 1);
    const recordId = applied.body.view.user.records[0].id;

    const purge = await api(ui, 'mood/preview', { action: 'user-purge', input: { recordId } });
    assert.equal(purge.body.ok, true);
    const wrong = await api(ui, 'mood/apply', { planId: purge.body.planId, confirmationToken: purge.body.confirmationToken });
    assert.equal(wrong.body.ok, false);
    assert.equal(wrong.body.code, 'separate-confirmation-required');
    const purged = await api(ui, 'mood/purge', { planId: purge.body.planId, confirmationToken: purge.body.confirmationToken });
    assert.equal(purged.body.ok, true);
    assert.equal(purged.body.view.user.records.length, 0);

    const backups = await api(ui, 'mood');
    assert.ok(backups.body.backups.user.length > 0);
    const exportRes = await fetch(`${ui.url}api/mood/export?subject=user`);
    assert.equal(exportRes.status, 200);
    const exported = JSON.parse(await exportRes.text());
    assert.equal(exported.kind, 'c-user-mood');
  } finally { await ui.close(); }
});

test('Document Mode mood endpoints follow the file-derived workspace; a different workspace does not see the first ledger', async (t) => {
  const one = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-doc-mood-one-'));
  const two = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-doc-mood-two-'));
  t.after(() => Promise.all([fsp.rm(one, { recursive: true, force: true }), fsp.rm(two, { recursive: true, force: true })]));
  const dataRoot = path.join(one, 'state');
  const ui = await createDocumentUiServer({ filePath: path.join(one, 'rhythm.json'), token: TOKEN, moodDataRoot: dataRoot });
  try {
    const p = await api(ui, 'mood/preview', { action: 'user-add', input: BASE });
    const a = await api(ui, 'mood/apply', { planId: p.body.planId, confirmationToken: p.body.confirmationToken });
    assert.equal(a.body.ok, true);
    const oneSnap = await api(ui, 'mood');
    assert.equal(oneSnap.body.user.records.length, 1);

    // Switch the Document Mode file to another workspace directory. The same
    // server process must show an empty (separate) ledger, not the first one.
    await fsp.writeFile(path.join(two, 'rhythm.json'), '{}', 'utf8');
    const switched = await api(ui, 'select', { path: path.join(two, 'rhythm.json') });
    assert.equal(switched.status, 200);
    const second = await api(ui, 'mood');
    assert.equal(second.body.ok, true);
    assert.equal(second.body.user.status, 'missing');
    assert.notEqual(second.body.workspace.id, oneSnap.body.workspace.id);

    const p2 = await api(ui, 'mood/preview', { action: 'user-add', input: { ...BASE, text: '另一个工作区' } });
    assert.equal(p2.body.ok, true);
    const a2 = await api(ui, 'mood/apply', { planId: p2.body.planId, confirmationToken: p2.body.confirmationToken });
    assert.equal(a2.body.ok, true);
    assert.equal(a2.body.view.user.records[0].text, '另一个工作区');
    const oneAgain = JSON.parse(await fsp.readFile(path.join(dataRoot, oneSnap.body.workspace.id, 'c-user-mood.json'), 'utf8'));
    assert.equal(oneAgain.records.length, 1);
    assert.equal(oneAgain.records[0].text, '有点紧张');
  } finally { await ui.close(); }
});
