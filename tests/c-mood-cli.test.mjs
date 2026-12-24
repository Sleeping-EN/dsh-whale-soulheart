import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(repo, 'scripts', 'document-mode.mjs');
const BASE = { occurred_date: '2026-12-23', occurred_time: null, time_zone: 'Asia/Shanghai', text: '有点紧张' };

function run(args, env) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: repo, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 30000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

test('Document Mode mood CLI previews without writing and only a separate permanent flag commits purge', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-c-cli-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'rhythm.json');
  const env = { DSH_HOME: dir };
  let r = run(['mood', file], env);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).user.status, 'missing');

  const input = JSON.stringify(BASE);
  r = run(['mood-action', file, 'user-add', input], env);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).wrote, false);
  assert.match(r.stdout, /"planId"|\"summary\"/);
  assert.equal(await fsp.stat(path.join(dir, 'soulheart', 'c-mood')).then(() => true).catch(() => false), false);

  r = run(['mood-action', file, 'user-add', input, '--confirm'], env);
  assert.equal(r.status, 0, r.stderr);
  const applied = JSON.parse(r.stdout);
  assert.equal(applied.applied, true);
  assert.equal(applied.view.user.records.length, 1);
  const id = applied.view.user.records[0].id;
  r = run(['mood', file], env);
  assert.equal(JSON.parse(r.stdout).user.records[0].text, '有点紧张');

  const purge = JSON.stringify({ recordId: id });
  r = run(['mood-action', file, 'user-purge', purge, '--confirm'], env);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).wrote, false);
  assert.match(r.stdout, /confirm-permanent-delete/);
  assert.equal(JSON.parse(run(['mood', file], env).stdout).user.records.length, 1);
  r = run(['mood-action', file, 'user-purge', purge, '--confirm-permanent-delete'], env);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).applied, true);
  assert.equal(JSON.parse(run(['mood', file], env).stdout).user.records.length, 0);
});
