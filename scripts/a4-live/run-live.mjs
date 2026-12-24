#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.resolve(here, '..', '..');
const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
const outDir = path.join(workspace, 'docs', 'evidence', 'a4-live', `run-${stamp}`);
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-a4-live-home-'));
const workDir = path.join(outDir, 'work');
const resultFile = path.join(outDir, 'live-result.json');
const overlay = path.join(outDir, 'overlay.yml');
const stdoutLog = path.join(outDir, 'dsh-stdout.log');
const stderrLog = path.join(outDir, 'dsh-stderr.log');
fs.mkdirSync(workDir, { recursive: true });
const dshExe = process.env.DSH_NODE_EXECUTABLE;
const bin = path.join(process.env.DSH_INSTALL_DIR, 'lib', 'bin.js');
const env = { ...process.env, DSH_HOME: home, ELECTRON_RUN_AS_NODE: '1' };
for (const key of ['DSH_PROFILE', 'DSH_PROFILE_DIR', 'DSH_SESSION_ID', 'DSH_WEB_URL']) delete env[key];
const credentialEnvRemoved = [];
for (const key of Object.keys(env)) {
  if (/^(DEEPSEEK|OPENAI|ANTHROPIC|GEMINI|GOOGLE|AZURE|OPENROUTER)_/i.test(key)
    && /(KEY|TOKEN|SECRET|CREDENTIAL|BASE_URL)/i.test(key)) {
    delete env[key]; credentialEnvRemoved.push(key);
  }
}
let dshVersion = 'unknown';

function writeSummary(extra) {
  const file = path.join(outDir, 'run-summary.json');
  const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) : {};
  const summary = { ...previous, ts: new Date().toISOString(), outDir, tempHome: home, dshVersion,
    node: process.versions.node, command: `${dshExe} ${bin} --profile a4sdk --patch ${overlay}`,
    profileCreation: extra.profileCreation, resultFileExists: fs.existsSync(resultFile),
    stdoutBytes: fs.existsSync(stdoutLog) ? fs.statSync(stdoutLog).size : 0,
    stderrBytes: fs.existsSync(stderrLog) ? fs.statSync(stderrLog).size : 0,
    ...extra };
  fs.writeFileSync(file, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  return summary;
}

let summary = null;
let child = null;
try {
  const versionRun = spawnSync(dshExe, [bin, '--version'], { cwd: workspace, env, encoding: 'utf8', windowsHide: true });
  dshVersion = (versionRun.stdout || '').trim();
  if (versionRun.status !== 0 || !dshVersion) throw new Error(`dsh --version failed: status=${versionRun.status} ${versionRun.stderr || ''}`);
  const profileCreate = spawnSync(dshExe, [bin, '--profile', 'a4sdk', '--from-default-profile', 'sdk-minimal', '--dump-config'], {
    cwd: workspace, env, encoding: 'utf8', windowsHide: true,
  });
  fs.writeFileSync(path.join(outDir, 'profile-create.stdout.txt'), profileCreate.stdout || '');
  fs.writeFileSync(path.join(outDir, 'profile-create.stderr.txt'), profileCreate.stderr || '');
  writeSummary({ credentialEnvRemoved,
    profileCreation: { status: profileCreate.status, error: profileCreate.error?.message || null,
    profileExists: fs.existsSync(path.join(home, 'profiles', 'a4sdk')),
    dumpHadSdkServer: /sdk-jsonrpc-server/.test(profileCreate.stdout || '') } });
  fs.writeFileSync(overlay, [
    '- insert:',
    '    - id: a4-live-driver',
    `      name: "${pathToFileURL(path.join(here, 'driver.mjs')).href}"`,
    '      config:',
    `        resultFile: ${JSON.stringify(resultFile)}`,
    `        workDir: ${JSON.stringify(workDir)}`,
    `        dshVersion: ${JSON.stringify(dshVersion)}`,
    '',
  ].join('\n'));

  const outFd = fs.openSync(stdoutLog, 'w'); const errFd = fs.openSync(stderrLog, 'w');
  child = spawn(dshExe, [bin, '--profile', 'a4sdk', '--patch', overlay], {
    cwd: workspace, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
  });
  child.stdout.on('data', (d) => fs.writeSync(outFd, d));
  child.stderr.on('data', (d) => fs.writeSync(errFd, d));
  let exit = null;
  child.on('exit', (code, signal) => { exit = { code, signal }; });
  const t0 = Date.now();
  while (Date.now() - t0 < 300000) {
    if (fs.existsSync(resultFile)) break;
    if (exit) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const gotResult = fs.existsSync(resultFile);
  let closeStatus = null;
  if (gotResult) {
    child.stdin.end();
    for (let i = 0; i < 120 && !exit; i += 1) await new Promise((resolve) => setTimeout(resolve, 250));
    if (!exit) { closeStatus = 'exit-timeout-killed'; child.kill(); for (let i = 0; i < 20 && !exit; i += 1) await new Promise((resolve) => setTimeout(resolve, 100)); }
    else closeStatus = 'stdin-eof-exit';
  } else {
    closeStatus = 'no-result-timeout-killed';
    child.kill(); for (let i = 0; i < 20 && !exit; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  try { fs.closeSync(outFd); fs.closeSync(errFd); } catch {}
  await new Promise((resolve) => setTimeout(resolve, 300));
  let parsed = null; if (gotResult) { try { parsed = JSON.parse(fs.readFileSync(resultFile, 'utf8')); } catch (error) { parsed = { parseError: String(error) }; } }
  const scheduleStore = path.join(home, 'storages', 'schedule.json');
  writeSummary({ exit, closeStatus, gotResult, resultOk: parsed?.ok ?? null, resultError: parsed?.error ?? null,
    hasScheduleFileInTempHome: fs.existsSync(scheduleStore), liveElapsedMs: Date.now() - t0 });
  console.log(JSON.stringify({ outDir, gotResult, closeStatus, exit, ok: parsed?.ok ?? null, error: parsed?.error ?? null,
    cases: parsed?.cases ? Object.keys(parsed.cases) : [], summary: path.join(outDir, 'run-summary.json') }, null, 2));
  if (parsed?.error) console.log(parsed.error);
  if (!gotResult || !parsed?.ok) {
    console.log('--- stderr tail ---\n' + (fs.readFileSync(stderrLog, 'utf8').slice(-4000)));
    process.exitCode = 1;
  }
} catch (error) {
  console.error(String(error?.stack || error));
  writeSummary({ fatalRunnerError: String(error?.stack || error) });
  process.exitCode = 1;
} finally {
  if (child && child.exitCode === null) { try { child.kill(); } catch {} }
  // Only remove the exact temp home this runner created.
  if (path.basename(home).startsWith('soulheart-a4-live-home-') && fs.existsSync(home)) {
    try { fs.rmSync(home, { recursive: true, force: true }); } catch {}
  }
  const remaining = fs.existsSync(home);
  try {
    const file = path.join(outDir, 'run-summary.json');
    if (fs.existsSync(file)) {
      const s = JSON.parse(fs.readFileSync(file, 'utf8')); s.tempHomeRemoved = !remaining; s.outDir = outDir;
      fs.writeFileSync(file, `${JSON.stringify(s, null, 2)}\n`, 'utf8');
    }
  } catch {}
}
