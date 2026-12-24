#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeBuildIdentity } from './build-identity.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const commitAtStart = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim();
const worktreeStatusAtStart = spawnSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' }).stdout
  .trim().split(/\r?\n/).filter(Boolean);
let buildIdentity = null;
const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
const outDir = path.join(repo, 'docs', 'evidence', 'a-product-live', `reload-${stamp}`);
const workDir = path.join(outDir, 'work');
const resultFile = path.join(workDir, 'reload-result.json');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-a-product-reload-'));
fs.mkdirSync(workDir, { recursive: true });
const exe = process.env.DSH_NODE_EXECUTABLE;
const bin = path.join(process.env.DSH_INSTALL_DIR, 'lib', 'bin.js');
const env = { ...process.env, DSH_HOME: home, ELECTRON_RUN_AS_NODE: '1' };
for (const key of Object.keys(env)) {
  if (/^(DSH_PROFILE|DSH_PROFILE_DIR|DSH_SESSION_ID|DSH_WEB_URL|SOULHEART_)/.test(key)) delete env[key];
  if (/^(DEEPSEEK|OPENAI|ANTHROPIC|GEMINI|GOOGLE|AZURE|OPENROUTER)_/i.test(key)
    && /(KEY|TOKEN|SECRET|CREDENTIAL|BASE_URL)/i.test(key)) delete env[key];
}
const write = (file, value) => fs.writeFileSync(file, value, 'utf8');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function runCli(args, name) {
  const result = spawnSync(exe, [bin, ...args], { cwd: repo, env, encoding: 'utf8', windowsHide: true });
  write(path.join(outDir, `${name}.stdout.txt`), result.stdout || '');
  write(path.join(outDir, `${name}.stderr.txt`), result.stderr || '');
  return result;
}
let runError = null; let result = null; let exit = null;
try {
  const version = spawnSync(exe, [bin, '--version'], { cwd: repo, env, encoding: 'utf8', windowsHide: true }).stdout.trim();
  write(path.join(outDir, 'dsh-version.txt'), `${version}\n`);
  if (runCli(['--profile', 'a-product-reload', '--from-default-profile', 'sdk-minimal', '--dump-config'], 'profile-create').status !== 0) throw new Error('profile create failed');
  if (runCli(['plugin', '--profile', 'a-product-reload', 'add', repo], 'plugin-install').status !== 0) throw new Error('plugin install failed');
  const installedDir = path.join(home, 'profiles', 'a-product-reload', 'node_modules', 'dsh-whale-soulheart');
  buildIdentity = computeBuildIdentity({
    repo, installedDir, commit: commitAtStart, worktreeStatus: worktreeStatusAtStart,
  });
  write(path.join(outDir, 'build-identity.json'), `${JSON.stringify(buildIdentity, null, 2)}\n`);
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour').value); const minute = Number(parts.find((p) => p.type === 'minute').value);
  const hhmm = (value) => `${String(Math.floor(((value % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((value % 1440) + 1440) % 1440 % 60).padStart(2, '0')}`;
  const configValue = {
    schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: hhmm(hour * 60 + minute + 120), wakeAt: hhmm(hour * 60 + minute + 180),
    overrides: [], preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt: '2026-12-24T00:00:00.000Z',
  };
  fs.mkdirSync(path.join(home, 'soulheart'), { recursive: true });
  write(path.join(home, 'soulheart', 'a-routine.json'), `${JSON.stringify(configValue, null, 2)}\n`);
  write(path.join(outDir, 'routine-config-used.json'), `${JSON.stringify(configValue, null, 2)}\n`);
  const overlay = path.join(outDir, 'overlay.yml');
  write(overlay, [
    '- insert:',
    '    - id: a-product-live-reload-driver',
    `      name: "${pathToFileURL(path.join(here, 'reload-driver.mjs')).href}"`,
    '      config:',
    `        resultFile: ${JSON.stringify(resultFile)}`,
    `        workDir: ${JSON.stringify(workDir)}`,
    `        buildIdentity: ${JSON.stringify(buildIdentity)}`,
    '',
  ].join('\n'));
  const outFd = fs.openSync(path.join(outDir, 'dsh.stdout.log'), 'w'); const errFd = fs.openSync(path.join(outDir, 'dsh.stderr.log'), 'w');
  const child = spawn(exe, [bin, '--profile', 'a-product-reload', '--patch', overlay], { cwd: repo, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  child.stdout.on('data', (data) => fs.writeSync(outFd, data));
  child.stderr.on('data', (data) => fs.writeSync(errFd, data));
  child.on('exit', (code, signal) => { exit = { code, signal }; });
  const start = Date.now();
  while (Date.now() - start < 160000 && !fs.existsSync(resultFile) && !exit) await sleep(300);
  if (!exit) child.stdin.end();
  for (let i = 0; i < 120 && !exit; i += 1) await sleep(250);
  let closeStatus = 'stdin-eof-exit';
  if (!exit) { child.kill(); closeStatus = 'exit-timeout-killed'; for (let i = 0; i < 20 && !exit; i += 1) await sleep(100); }
  try { fs.closeSync(outFd); fs.closeSync(errFd); } catch {}
  if (fs.existsSync(resultFile)) result = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
  else runError = 'reload driver produced no result';
  if (!result?.ok && !runError) runError = 'reload driver reported not ok';
} catch (error) { runError = String(error?.stack || error); }
finally {
  try { fs.rmSync(home, { recursive: true, force: true }); } catch {}
  const summary = { ts: new Date().toISOString(), outDir, dshVersion: fs.readFileSync(path.join(outDir, 'dsh-version.txt'), 'utf8').trim(),
    runError, exit, tempHomeRemoved: !fs.existsSync(home), resultFile,
    testedCommit: commitAtStart, worktreeAtStart: worktreeStatusAtStart.length === 0 ? 'clean' : 'dirty',
    worktreeStatusAtStart, buildIdentity,
    resultOk: result?.ok ?? null,
    duplicateLoad: result?.duplicateLoad ? { created: result.duplicateLoad.created, sameProvider: result.duplicateLoad.sameProvider, onlyOneTimer: result.duplicateLoad.onlyOneTimer, error: result.duplicateLoad.error ?? null } : null,
    unloaded: result?.unloaded ?? null, reloaded: result?.reloaded ?? null,
    sameProviderAfterReload: result?.sameProviderAfterReload ?? null,
    afterReloadDue: result?.afterReloadDue ? { lastResult: result.afterReloadDue.lastResult, internalEvents: result.afterReloadDue.internalEvents, timer: result.afterReloadDue.timer, phase: result.afterReloadDue.phase } : null,
    acceptedDelayMs: result?.acceptedDelayMs ?? null, acceptedOnce: result?.acceptedOnce ?? null,
    cancel: result?.cancel ?? null, afterCancel: result?.afterCancel ? { phase: result.afterCancel.phase, reason: result.afterCancel.reason, timer: result.afterCancel.timer } : null,
    environment: result?.environment ?? null };
  write(path.join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary, null, 2));
  if (runError) process.exitCode = 1;
}
