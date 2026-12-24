#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeBuildIdentity } from './build-identity.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
const outDir = path.join(repo, 'docs', 'evidence', 'a-product-live', `run-${stamp}`);
const workDir = path.join(outDir, 'work');
const resultsDir = path.join(workDir, 'results');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-a-product-live-'));
const exe = process.env.DSH_NODE_EXECUTABLE;
const bin = path.join(process.env.DSH_INSTALL_DIR, 'lib', 'bin.js');
const commitAtStart = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim();
const worktreeStatusAtStart = spawnSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' }).stdout
  .trim().split(/\r?\n/).filter(Boolean);
let buildIdentity = null;
const env = { ...process.env, DSH_HOME: home, ELECTRON_RUN_AS_NODE: '1' };
for (const key of Object.keys(env)) {
  if (/^(DSH_PROFILE|DSH_PROFILE_DIR|DSH_SESSION_ID|DSH_WEB_URL|SOULHEART_)/.test(key)) delete env[key];
  if (/^(DEEPSEEK|OPENAI|ANTHROPIC|GEMINI|GOOGLE|AZURE|OPENROUTER)_/i.test(key)
    && /(KEY|TOKEN|SECRET|CREDENTIAL|BASE_URL)/i.test(key)) delete env[key];
}
fs.mkdirSync(resultsDir, { recursive: true });

function write(file, text) { fs.writeFileSync(file, text, 'utf8'); }
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function runCli(args, logName) {
  const result = spawnSync(exe, [bin, ...args], { cwd: repo, env, encoding: 'utf8', windowsHide: true });
  write(path.join(outDir, `${logName}.stdout.txt`), result.stdout || '');
  write(path.join(outDir, `${logName}.stderr.txt`), result.stderr || '');
  return result;
}

function writeOverlay(phase, resultFile) {
  const overlay = path.join(outDir, `overlay-${phase}.yml`);
  write(overlay, [
    '- insert:',
    '    - id: a-product-live-driver',
    `      name: "${pathToFileURL(path.join(here, 'driver.mjs')).href}"`,
    '      config:',
    `        phase: ${JSON.stringify(phase)}`,
    `        resultFile: ${JSON.stringify(resultFile)}`,
    `        workDir: ${JSON.stringify(workDir)}`,
    `        buildIdentity: ${JSON.stringify(buildIdentity)}`,
    '',
  ].join('\n'));
  return overlay;
}

async function runPhase(phase, { timeoutMs = 120000 } = {}) {
  const resultFile = path.join(resultsDir, phase === 'authorize' ? '01-authorize.json'
    : phase === 'restart' ? '02-restart.json' : phase === 'cancel' ? '03-cancel.json' : '04-old-ledger.json');
  fs.rmSync(resultFile, { force: true });
  const overlay = writeOverlay(phase, resultFile);
  const stdoutFile = path.join(outDir, `${phase}.stdout.log`);
  const stderrFile = path.join(outDir, `${phase}.stderr.log`);
  const outFd = fs.openSync(stdoutFile, 'w'); const errFd = fs.openSync(stderrFile, 'w');
  const child = spawn(exe, [bin, '--profile', 'a-product', '--patch', overlay], {
    cwd: repo, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
  });
  let exit = null;
  child.stdout.on('data', (data) => fs.writeSync(outFd, data));
  child.stderr.on('data', (data) => fs.writeSync(errFd, data));
  child.on('exit', (code, signal) => { exit = { code, signal }; });
  const start = Date.now();
  while (Date.now() - start < timeoutMs && !fs.existsSync(resultFile) && !exit) await sleep(300);
  const gotResult = fs.existsSync(resultFile);
  if (!exit) child.stdin.end();
  for (let i = 0; i < 120 && !exit; i += 1) await sleep(250);
  let closeStatus = 'stdin-eof-exit';
  if (!exit) { closeStatus = 'exit-timeout-killed'; child.kill(); for (let i = 0; i < 20 && !exit; i += 1) await sleep(100); }
  try { fs.closeSync(outFd); fs.closeSync(errFd); } catch {}
  const result = gotResult ? readJson(resultFile) : null;
  return { phase, resultFile, gotResult, result, exit, closeStatus, elapsedMs: Date.now() - start };
}

const phases = {};
let dshVersion = 'unknown';
let runError = null;
try {
  const versionRun = spawnSync(exe, [bin, '--version'], { cwd: repo, env, encoding: 'utf8', windowsHide: true });
  dshVersion = (versionRun.stdout || '').trim();
  write(path.join(outDir, 'dsh-version.txt'), `${dshVersion}\n`);
  const profileCreate = runCli(['--profile', 'a-product', '--from-default-profile', 'sdk-minimal', '--dump-config'], 'profile-create');
  if (profileCreate.status !== 0) throw new Error(`profile create failed: ${profileCreate.status}`);
  const install = runCli(['plugin', '--profile', 'a-product', 'add', repo], 'plugin-install');
  if (install.status !== 0) throw new Error(`plugin install failed: ${install.status}`);
  const installedDir = path.join(home, 'profiles', 'a-product', 'node_modules', 'dsh-whale-soulheart');
  buildIdentity = computeBuildIdentity({
    repo, installedDir, commit: commitAtStart, worktreeStatus: worktreeStatusAtStart,
  });
  write(path.join(outDir, 'build-identity.json'), `${JSON.stringify(buildIdentity, null, 2)}\n`);
  fs.mkdirSync(path.join(home, 'soulheart'), { recursive: true });
  const localParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const localHour = Number(localParts.find((part) => part.type === 'hour')?.value || 0);
  const localMinute = Number(localParts.find((part) => part.type === 'minute')?.value || 0);
  const localNowMinutes = localHour * 60 + localMinute;
  const hhmm = (value) => `${String(Math.floor(((value % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((value % 1440) + 1440) % 1440 % 60).padStart(2, '0')}`;
  const routine = {
    schemaVersion: 1, timeZone: 'Asia/Shanghai',
    sleepAt: hhmm(localNowMinutes + 120), wakeAt: hhmm(localNowMinutes + 180), overrides: [],
    preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt: '2026-12-24T00:00:00.000Z',
  };
  write(path.join(home, 'soulheart', 'a-routine.json'), `${JSON.stringify(routine, null, 2)}\n`);
  write(path.join(outDir, 'routine-config-used.json'), `${JSON.stringify(routine, null, 2)}\n`);

  const p1 = await runPhase('authorize');
  phases.authorize = p1;
  if (!p1.result?.ok) throw new Error(`authorize phase failed: ${p1.result?.error ?? 'no result'}`);
  const due = p1.result.dueAtUtcMs;
  await sleep(Math.max(0, due + 500 - Date.now()));
  const p2 = await runPhase('restart', { timeoutMs: 140000 });
  phases.restart = p2;
  if (!p2.result?.ok) throw new Error(`restart phase failed: ${p2.result?.error ?? 'no result'}`);
  const ledgerFile = path.join(home, 'soulheart', 'a-heartbeat-ledger.json');
  const ledgerBeforeCancel = path.join(outDir, 'ledger-before-cancel.json');
  fs.copyFileSync(ledgerFile, ledgerBeforeCancel);
  const p3 = await runPhase('cancel');
  phases.cancel = p3;
  if (!p3.result?.ok) throw new Error(`cancel phase failed: ${p3.result?.error ?? 'no result'}`);
  fs.copyFileSync(ledgerBeforeCancel, ledgerFile);
  const p4 = await runPhase('old-ledger');
  phases.oldLedger = p4;
  if (!p4.result?.ok) throw new Error(`old-ledger phase failed: ${p4.result?.error ?? 'no result'}`);
} catch (error) {
  runError = String(error?.stack || error);
  console.error(runError);
  process.exitCode = 1;
} finally {
  const summary = {
    ts: new Date().toISOString(), outDir, dshVersion, runError,
    testedCommit: commitAtStart, worktreeAtStart: worktreeStatusAtStart.length === 0 ? 'clean' : 'dirty',
    worktreeStatusAtStart, buildIdentity,
    phases: Object.fromEntries(Object.entries(phases).map(([key, phase]) => [key, {
      gotResult: phase.gotResult, exit: phase.exit, closeStatus: phase.closeStatus, elapsedMs: phase.elapsedMs,
      resultOk: phase.result?.ok ?? null, resultFile: phase.resultFile,
    }])),
    beforeCancelLedger: 'ledger-before-cancel.json',
    tempHomeRemoved: false,
  };
  try { fs.rmSync(home, { recursive: true, force: true }); } catch {}
  summary.tempHomeRemoved = !fs.existsSync(home);
  write(path.join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary, null, 2));
}
