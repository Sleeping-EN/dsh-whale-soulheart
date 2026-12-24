import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';
import { cMoodLedgerPaths } from '../src/host/c-mood-store.js';

const worker = fileURLToPath(new URL('./helpers/c-mood-writer.mjs', import.meta.url));

async function waitForFile(file) {
  const started = Date.now();
  for (;;) {
    if (fs.existsSync(file)) return;
    if (Date.now() - started > 10000) throw new Error(`timeout waiting for ${file}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function runWorker(args) {
  const child = spawn(process.execPath, [worker, ...args], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
  child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`worker timed out: ${stderr}`)); }, 30000);
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) { reject(new Error(`worker ${code}: ${stderr.slice(0, 1000)}`)); return; }
      try { resolve(JSON.parse(stdout)); }
      catch { reject(new Error(`worker invalid output: ${stdout.slice(0, 500)} ${stderr.slice(0, 500)}`)); }
    });
  });
}

test('cross-process lock spans the revision check through atomic write: two barrier-started writers give one success and one revision conflict', { timeout: 45000 }, async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-mood-race-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const dataRoot = path.join(dir, 'state');
  const workspace = makeWorkspaceIdentity(dir, 'Race workspace');
  const service = createCMoodService({ dataRoot });
  const seed = await service.previewAction(workspace, 'user-add', {
    occurred_date: '2026-12-24', occurred_time: null, time_zone: 'Asia/Shanghai', text: 'seed',
  }, { entry: 'dashboard' });
  const seeded = await service.applyPlanFromDashboard(seed.planId, { workspace, confirmationToken: seed.confirmationToken });
  assert.equal(seeded.ok, true);

  const go = path.join(dir, 'go');
  const readyA = path.join(dir, 'ready-a');
  const readyB = path.join(dir, 'ready-b');
  const a = runWorker([dir, dataRoot, 'writer-a', readyA, go]);
  const b = runWorker([dir, dataRoot, 'writer-b', readyB, go]);
  await Promise.all([waitForFile(readyA), waitForFile(readyB)]);
  await fsp.writeFile(go, 'go', 'utf8');
  const outcomes = await Promise.all([a, b]);
  assert.equal(outcomes.filter((result) => result.ok).length, 1, JSON.stringify(outcomes));
  assert.equal(outcomes.filter((result) => result.code === 'revision-conflict').length, 1, JSON.stringify(outcomes));
  assert.equal(outcomes[0].revision === outcomes[1].revision, false);

  const after = await service.view(workspace);
  assert.equal(after.user.records.length, 2);
  assert.ok(after.user.records.some((record) => record.text === 'writer-a') || after.user.records.some((record) => record.text === 'writer-b'));
  assert.equal(after.user.records.filter((record) => ['writer-a', 'writer-b'].includes(record.text)).length, 1);
  const names = await fsp.readdir(path.dirname(cMoodLedgerPaths(dataRoot, workspace).user));
  assert.equal(names.some((name) => name.includes('.tmp-') || name.endsWith('.c-lock')), false, names.join(', '));
  const backups = await service.listBackups(workspace);
  assert.ok(backups.user.length >= 1);
});
