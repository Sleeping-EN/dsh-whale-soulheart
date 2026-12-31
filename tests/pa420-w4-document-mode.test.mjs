import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createDocumentUiServer } from '../scripts/document-mode-ui.mjs';
import { MOOD_HTML } from '../scripts/document-mode-mood-ui.mjs';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(repo, 'scripts', 'document-mode.mjs');
const TOKEN = 'w4-document-token';
const BASE = { occurred_date: '2026-12-31', occurred_time: null, time_zone: 'Asia/Shanghai', text: 'W4 用户记录' };

function run(args, env) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: repo, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 30000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

async function listFiles(root) {
  const out = [];
  async function walk(dir) {
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else out.push(full);
    }
  }
  await walk(root);
  return out;
}

async function api(ui, route, data) {
  const init = data === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
  const res = await fetch(`${ui.url}api/${route}`, init);
  return { status: res.status, body: await res.json() };
}

test('W4 Document Mode CLI: Agent paths are owner-required, user ledger still works and no legacy c-agent-state.json is created', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-w4-doc-cli-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'rhythm.json');
  const env = { DSH_HOME: dir };

  let r = run(['mood', file], env);
  assert.equal(r.status, 0, r.stderr);
  const initial = JSON.parse(r.stdout);
  assert.equal(initial.user.status, 'missing');
  assert.equal(initial.agent.status, 'owner-required');
  assert.equal(initial.agent.enabled, false);
  assert.equal(initial.agent.settings, undefined, 'owner-required Agent view never exposes settings');
  assert.equal(initial.agent.events, undefined);
  assert.equal(initial.agent.derived, undefined);
  assert.equal(initial.backups.ownerRequired, true);
  assert.deepEqual(initial.backups.agent, []);

  // Every agent-* preview is refused; nothing is created in the C root.
  for (const action of ['agent-enable', 'agent-settings', 'agent-reset']) {
    r = run(['mood-action', file, action, '{}', '--confirm'], env);
    assert.equal(r.status, 1, `${action} must fail`);
    assert.match(r.stderr, /owner-required/, `${action}: ${r.stderr}`);
  }
  assert.equal(await fsp.stat(path.join(dir, 'soulheart', 'c-mood')).then(() => true).catch(() => false), false,
    'refused Agent actions create no c-mood directory or workspace-level Agent ledger');

  // user-* still works through preview + explicit confirmation.
  r = run(['mood-action', file, 'user-add', JSON.stringify(BASE)], env);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).wrote, false);
  r = run(['mood-action', file, 'user-add', JSON.stringify(BASE), '--confirm'], env);
  assert.equal(r.status, 0, r.stderr);
  const applied = JSON.parse(r.stdout);
  assert.equal(applied.applied, true);
  assert.equal(applied.view.user.records.length, 1);
  assert.equal(applied.view.agent.status, 'owner-required');
  assert.equal(applied.view.agent.settings, undefined);

  r = run(['mood', file], env);
  assert.equal(r.status, 0, r.stderr);
  const after = JSON.parse(r.stdout);
  assert.equal(after.user.records[0].text, 'W4 用户记录');
  assert.equal(after.agent.status, 'owner-required');
  assert.deepEqual(after.backups.agent, []);
  const files = await listFiles(path.join(dir, 'soulheart', 'c-mood'));
  assert.equal(files.some((name) => path.basename(name) === 'c-agent-state.json'), false,
    'Document Mode never creates the legacy workspace-level Agent ledger');
  assert.ok(files.some((name) => path.basename(name) === 'c-user-mood.json'), 'the shared user ledger exists');
});

test('W4 Document Mode never reads a pre-existing legacy workspace-level Agent ledger', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-w4-doc-legacy-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'rhythm.json');
  const env = { DSH_HOME: dir };
  const dataRoot = path.join(dir, 'soulheart', 'c-mood');
  const workspace = makeWorkspaceIdentity(dir, 'legacy-doc');
  const legacy = createCMoodService({ dataRoot });
  const enable = await legacy.previewAction(workspace, 'agent-enable', {}, { entry: 'dashboard' });
  assert.equal(enable.ok, true, JSON.stringify(enable));
  assert.equal((await legacy.applyPlanFromDashboard(enable.planId, {
    workspace, confirmationToken: enable.confirmationToken,
  })).ok, true);
  const event = await legacy.recordAgentEvent(workspace, {
    summary: 'LEGACY_AGENT_EVENT_SHOULD_NOT_BE_READ', appraisal: '平静', impact: { valence: 1, energy: 1, tension: 1 },
  }, { entry: 'conversation', actor: 'agent', sessionId: 'sess-legacy', bindingRevision: 1 });
  assert.equal(event.ok, true, JSON.stringify(event));
  const legacyPath = path.join(dataRoot, workspace.id, 'c-agent-state.json');
  const before = await fsp.readFile(legacyPath, 'utf8');

  const r = run(['mood', file], env);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.agent.status, 'owner-required');
  assert.equal(out.agent.settings, undefined);
  assert.equal(out.agent.events, undefined);
  assert.equal(r.stdout.includes('LEGACY_AGENT_EVENT_SHOULD_NOT_BE_READ'), false);
  assert.equal(JSON.parse(await fsp.readFile(legacyPath, 'utf8')).events[0].summary,
    'LEGACY_AGENT_EVENT_SHOULD_NOT_BE_READ');
  assert.equal(await fsp.readFile(legacyPath, 'utf8'), before, 'legacy Agent ledger is not rewritten or deleted');
  const agentsDir = path.join(dataRoot, workspace.id, 'agents');
  assert.equal(await fsp.stat(agentsDir).then(() => true).catch(() => false), false,
    'Document Mode creates no per-fish Agent directory');
});

test('W4 Document Mode UI: Agent area is owner-required, user preview/apply and export keep working, Agent export refuses the legacy file', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-w4-doc-ui-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'rhythm.json');
  const dataRoot = path.join(dir, 'state');
  const ui = await createDocumentUiServer({ filePath: file, token: TOKEN, moodDataRoot: dataRoot });
  try {
    const page = await fetch(`${ui.url}mood`);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Document Mode 不读取、也不写入旧的工作区级 Agent 账本/);
    // The page JS now guards on the owner-required Agent view and reads `mood.agent`, not `mood.view.agent`.
    assert.equal(html.includes('mood.view.agent'), false);
    assert.equal(html.includes("agent.status === 'owner-required'"), true);
    assert.equal(html.includes("if(!mood || !mood.agent || !mood.agent.settings) return;"), true);

    let snap = await api(ui, 'mood');
    assert.equal(snap.status, 200);
    assert.equal(snap.body.ok, true);
    assert.equal(snap.body.user.status, 'missing');
    assert.equal(snap.body.agent.status, 'owner-required');
    assert.equal(snap.body.agent.enabled, false);
    assert.deepEqual(snap.body.backups.agent, []);
    assert.equal(snap.body.backups.ownerRequired, true);

    const agentPreview = await api(ui, 'mood/preview', { action: 'agent-enable', input: {} });
    assert.equal(agentPreview.status, 200);
    assert.equal(agentPreview.body.ok, false);
    assert.equal(agentPreview.body.code, 'owner-required');
    const agentRestore = await api(ui, 'mood/preview', { action: 'agent-restore-backup', input: { backupName: 'c-agent-state.json.bak-x' } });
    assert.equal(agentRestore.body.code, 'owner-required');

    const preview = await api(ui, 'mood/preview', { action: 'user-add', input: BASE });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.ok, true);
    const applied = await api(ui, 'mood/apply', {
      planId: preview.body.planId, confirmationToken: preview.body.confirmationToken,
    });
    assert.equal(applied.body.ok, true, JSON.stringify(applied.body));
    assert.equal(applied.body.view.user.records.length, 1);
    assert.equal(applied.body.view.agent.status, 'owner-required');

    const agentExport = await fetch(`${ui.url}api/mood/export?subject=agent`);
    assert.equal(agentExport.status, 409);
    const agentExportBody = await agentExport.json();
    assert.equal(agentExportBody.code, 'owner-required');
    const userExport = await fetch(`${ui.url}api/mood/export?subject=user`);
    assert.equal(userExport.status, 200);
    assert.equal(JSON.parse(await userExport.text()).kind, 'c-user-mood');

    const files = await listFiles(dataRoot);
    assert.equal(files.some((name) => path.basename(name) === 'c-agent-state.json'), false,
      'UI Agent actions never create the legacy Agent ledger');
  } finally { await ui.close(); }
});

test('W4 Document Mode mood page renders owner-required safely without reading agent.settings', async () => {
  const script = MOOD_HTML.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.equal(typeof script, 'string');
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, {
        id, value: '', textContent: '', innerHTML: '', className: '', listeners: {},
        classList: {
          add(name) { classes.add(name); },
          remove(name) { classes.delete(name); },
          toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
          contains(name) { return classes.has(name); },
        },
        scrollIntoView() {}, addEventListener() {}, getAttribute() { return null; }, hasAttribute() { return false; },
      });
    }
    return elements.get(id);
  }
  const snapshot = {
    ok: true,
    workspace: { id: 'ws_test', root: '/tmp/w4-doc', title: 'W4 doc' },
    user: { status: 'missing', records: [] },
    agent: { status: 'owner-required', exists: false, enabled: false, revision: null },
    backups: { ownerRequired: true, user: [], agent: [] },
  };
  const context = {
    document: { getElementById: element, querySelectorAll: () => [] },
    fetch: async () => ({ ok: true, status: 200, json: async () => snapshot }),
    Intl, Date, Number, String, Boolean, Object, Array, JSON, Error, Promise, encodeURIComponent,
    setTimeout, clearTimeout,
  };
  vm.createContext(context);
  vm.runInContext(script, context);
  await new Promise((resolve) => setTimeout(resolve, 30));

  const notice = element('notice');
  assert.equal(notice.className.includes('error'), false, `page must not show an error: ${notice.textContent}`);
  assert.match(element('agentMeta').innerHTML, /按鱼归属/);
  assert.match(element('agentMeta').innerHTML, /Document Mode 不读取/);
  assert.equal(element('agentSettingsBlock').classList.contains('hidden'), true);
  assert.equal(element('agentExport').classList.contains('hidden'), true);
  assert.equal(element('agentState').innerHTML, '');
  assert.equal(element('agentEvents').innerHTML, '');
  assert.match(element('userList').innerHTML, /还没有用户自述记录/);
  assert.equal(element('workspaceLine').textContent, '/tmp/w4-doc · W4 doc');
});
