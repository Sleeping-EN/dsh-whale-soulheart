#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeRuntimeDigest } from '../a-product-live/build-identity.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);

function option(name, required = true) {
  const index = process.argv.indexOf(name);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  if (required && (typeof value !== 'string' || !value)) throw new Error(`missing ${name}`);
  return value;
}

const candidate = path.resolve(option('--candidate'));
const prior = path.resolve(option('--prior'));
const rc4Cli = path.resolve(option('--rc4-cli'));
const outDir = path.resolve(option('--out', false) ?? path.join(repo, 'docs', 'evidence', 'release-4.2.0', `run-${stamp}`));
const rc5Cli = path.join(process.env.DSH_INSTALL_DIR, 'lib', 'bin.js');
const dshNode = process.env.DSH_NODE_EXECUTABLE;
const dshVersion = '0.3.0-rc.5';
const oldVersion = '4.1.0';
const newVersion = '4.2.0';

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const sha256File = (file) => sha256(fs.readFileSync(file));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const cleanEnv = () => {
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
  for (const key of Object.keys(env)) {
    if (/^(DSH_PROFILE|DSH_PROFILE_DIR|DSH_SESSION_ID|DSH_WEB_URL|SOULHEART_)/.test(key)) delete env[key];
    if (/^(DEEPSEEK|OPENAI|ANTHROPIC|GEMINI|GOOGLE|AZURE|OPENROUTER)_/i.test(key)
      && /(KEY|TOKEN|SECRET|CREDENTIAL|BASE_URL)/i.test(key)) delete env[key];
  }
  return env;
};
const baseEnv = cleanEnv();
const envFor = (home, cli = rc5Cli) => ({
  ...baseEnv, DSH_HOME: home, ELECTRON_RUN_AS_NODE: '1',
  DSH_INSTALL_DIR: cli === rc4Cli ? path.dirname(path.dirname(rc4Cli)) : process.env.DSH_INSTALL_DIR,
});

const commitAtStart = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim();
const worktreeStatusAtStart = spawnSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' }).stdout
  .trim().split(/\r?\n/).filter(Boolean);
const gitDirtyAtStart = worktreeStatusAtStart.length > 0;

const dirs = {
  out: outDir,
  cli: path.join(outDir, 'cli'),
  stages: path.join(outDir, 'stages'),
  overlays: path.join(outDir, 'overlays'),
  fixtures: path.join(outDir, 'fixtures'),
};
for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true });
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text, 'utf8'); };
const writeJson = (file, value) => write(file, `${JSON.stringify(value, null, 2)}\n`);
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

function runCli(cli, args, home, tag, extraEnv = {}) {
  const result = spawnSync(dshNode, [cli, ...args], {
    cwd: repo, env: { ...envFor(home, cli), ...extraEnv }, encoding: 'utf8', windowsHide: true, timeout: 180000,
  });
  write(path.join(dirs.cli, `${tag}.stdout.log`), result.stdout || '');
  write(path.join(dirs.cli, `${tag}.stderr.log`), result.stderr || '');
  return { status: result.status, error: result.error ? String(result.error) : null };
}
function cliVersion(cli, home) {
  const result = spawnSync(dshNode, [cli, '--version'], { cwd: repo, env: envFor(home, cli), encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) throw new Error(`DSH version probe failed: ${result.stderr}`);
  return (result.stdout || '').trim();
}
function createProfile(cli, home, name, tag) {
  const result = runCli(cli, ['--profile', name, '--from-default-profile', 'sdk-minimal', '--dump-config'], home, `${tag}-profile-create`);
  if (result.status !== 0) throw new Error(`${tag} profile create failed: ${JSON.stringify(result)}`);
}
function dumpProfile(cli, home, name, tag) {
  const result = spawnSync(dshNode, [cli, '--profile', name, '--dump-config'], {
    cwd: repo, env: envFor(home, cli), encoding: 'utf8', windowsHide: true, timeout: 120000,
  });
  write(path.join(dirs.cli, `${tag}.dump-config.log`), result.stdout || '');
  write(path.join(dirs.cli, `${tag}.dump-config.stderr.log`), result.stderr || '');
  return { status: result.status, hasSoulheart: (result.stdout || '').includes('dsh-whale-soulheart') };
}
function installPackage(cli, home, name, tarball, tag) {
  const result = runCli(cli, ['plugin', '--profile', name, 'add', tarball], home, `${tag}-plugin-add`);
  return { status: result.status, ...result };
}
function installedPackage(home, name) {
  const nodeModules = path.join(home, 'profiles', name, 'node_modules', 'dsh-whale-soulheart');
  let real = null;
  try { real = fs.realpathSync(nodeModules); } catch {}
  const file = path.join(nodeModules, 'package.json');
  const pkg = readJson(file);
  return { file, nodeModules, real, version: pkg?.version ?? null, name: pkg?.name ?? null, pkg };
}
function profileDependencies(home, name) {
  try { return JSON.parse(fs.readFileSync(path.join(home, 'profiles', name, 'package.json'), 'utf8')).dependencies ?? {}; }
  catch { return null; }
}
function writeOverlay(label, driverFile, config) {
  const overlay = path.join(dirs.overlays, `${label}.yml`);
  const lines = [
    '- insert:',
    `    - id: soulheart-release-${label}`,
    `      name: "${pathToFileURL(path.join(here, driverFile)).href}"`,
    '      config:',
  ];
  for (const [key, value] of Object.entries(config)) {
    if (value !== undefined) lines.push(`        ${key}: ${JSON.stringify(value)}`);
  }
  lines.push('');
  write(overlay, lines.join('\n'));
  return overlay;
}
async function runDriver({ cli, home, profile, driverFile, label, config, timeoutMs = 60000 }) {
  const resultFile = path.join(dirs.stages, `${label}.json`);
  fs.rmSync(resultFile, { force: true });
  const fullConfig = { label, resultFile, ...config };
  const overlay = writeOverlay(label, driverFile, fullConfig);
  const outFile = path.join(dirs.stages, `${label}.stdout.log`);
  const errFile = path.join(dirs.stages, `${label}.stderr.log`);
  const outFd = fs.openSync(outFile, 'w'); const errFd = fs.openSync(errFile, 'w');
  const child = spawn(dshNode, [cli, '--profile', profile, '--patch', overlay], {
    cwd: repo, env: envFor(home, cli), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
  });
  let exit = null;
  child.stdout.on('data', (data) => fs.writeSync(outFd, data));
  child.stderr.on('data', (data) => fs.writeSync(errFd, data));
  child.on('exit', (code, signal) => { exit = { code, signal }; });
  const start = Date.now();
  while (Date.now() - start < timeoutMs && !fs.existsSync(resultFile) && !exit) await sleep(250);
  const gotResult = fs.existsSync(resultFile);
  if (!exit) child.stdin.end();
  for (let index = 0; index < 160 && !exit; index += 1) await sleep(250);
  let closeStatus = 'stdin-eof-exit';
  if (!exit) { child.kill(); closeStatus = 'exit-timeout-killed'; for (let index = 0; index < 20 && !exit; index += 1) await sleep(100); }
  try { fs.closeSync(outFd); fs.closeSync(errFd); } catch {}
  return {
    label, resultFile, gotResult, exit, closeStatus, elapsedMs: Date.now() - start,
    result: readJson(resultFile), stdoutLog: outFile, stderrLog: errFile,
  };
}

function walkFiles(root) {
  const files = [];
  function walk(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(entryPath);
      else if (entry.isFile()) files.push(entryPath);
    }
  }
  walk(root);
  return files.sort();
}
function snapshotTree(home, roots) {
  const result = {};
  for (const root of roots) {
    const rootPath = path.join(home, root);
    for (const file of walkFiles(rootPath)) {
      const rel = path.relative(home, file).replaceAll('\\', '/');
      result[rel] = { sha256: sha256File(file), bytes: fs.statSync(file).size };
    }
  }
  return result;
}
function compareSnapshot(before, after) {
  const changed = []; const missing = [];
  for (const [rel, value] of Object.entries(before)) {
    if (!Object.hasOwn(after, rel)) missing.push(rel);
    else if (after[rel].sha256 !== value.sha256) changed.push(rel);
  }
  return { ok: missing.length === 0 && changed.length === 0, changed, missing, checked: Object.keys(before).length };
}
function readBaselineFiles(home, files) {
  return Object.fromEntries(files.map((file) => [file, { exists: fs.existsSync(path.join(home, file)), sha256: fs.existsSync(path.join(home, file)) ? sha256File(path.join(home, file)) : null }]));
}
function checkBaseline(home, baseline) {
  const changed = []; const missing = [];
  for (const [file, value] of Object.entries(baseline)) {
    const current = path.join(home, file);
    if (!fs.existsSync(current)) missing.push(file);
    else if (sha256File(current) !== value.sha256) changed.push(file);
  }
  return { ok: missing.length === 0 && changed.length === 0, changed, missing, checked: Object.keys(baseline).length };
}

const report = {
  startedAt: new Date().toISOString(), outDir,
  testedCommit: commitAtStart, worktreeAtStart: gitDirtyAtStart ? 'dirty' : 'clean', worktreeStatusAtStart,
  candidate: { path: candidate, sha256: sha256File(candidate), bytes: fs.statSync(candidate).size },
  prior: { path: prior, sha256: sha256File(prior), bytes: fs.statSync(prior).size },
  expected: { candidate: newVersion, prior: oldVersion, dshRc5: dshVersion },
  nodeOuter: process.versions.node, dshNodeRuntime: null, npm: null,
  fresh: null, upgrade: null, runError: null, tempHomeRemoved: null,
};

const homes = [];
let mainError = null;
try {
  report.npm = process.platform === 'win32'
    ? (spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm --version'], { encoding: 'utf8', windowsHide: true }).stdout || '').trim()
    : (spawnSync('npm', ['--version'], { encoding: 'utf8' }).stdout || '').trim();
  const runtime = spawnSync(dshNode, ['-e', 'console.log(JSON.stringify(process.versions))'], { env: baseEnv, encoding: 'utf8' });
  report.dshNodeRuntime = JSON.parse((runtime.stdout || '{}').trim() || '{}');
  report.dshRc5Version = cliVersion(rc5Cli, os.tmpdir());
  report.dshRc4Version = cliVersion(rc4Cli, os.tmpdir());

  // ---- Fresh install on the installed DSH rc.5 ----
  const freshHome = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-release-fresh-')); homes.push(freshHome);
  createProfile(rc5Cli, freshHome, 'release-fresh', 'fresh');
  const freshInstall = installPackage(rc5Cli, freshHome, 'release-fresh', candidate, 'fresh-candidate');
  const freshInstalled = installedPackage(freshHome, 'release-fresh');
  const freshDump = dumpProfile(rc5Cli, freshHome, 'release-fresh', 'fresh-after-install');
  const freshProbe = await runDriver({
    cli: rc5Cli, home: freshHome, profile: 'release-fresh', driverFile: 'release-probe-driver.mjs',
    label: 'fresh-candidate-rc5', config: {},
  });
  report.fresh = {
    homeKind: 'temporary DSH_HOME, fresh sdk-minimal profile',
    install: freshInstall, installedVersion: freshInstalled.version, installedName: freshInstalled.name,
    dependencies: profileDependencies(freshHome, 'release-fresh'),
    dumpHasSoulheart: freshDump.hasSoulheart,
    runtimeDigest: freshInstalled.real ? computeRuntimeDigest(freshInstalled.nodeModules) : null,
    probe: freshProbe,
    filesAfter: {
      config: fs.existsSync(path.join(freshHome, 'soulheart', 'config.json')),
      routine: fs.existsSync(path.join(freshHome, 'soulheart', 'a-routine.json')),
      heartbeatHostContext: fs.existsSync(path.join(freshHome, 'soulheart', 'a-heartbeat-host-context.json')),
    },
  };
  report.fresh.ok = freshInstall.status === 0 && freshInstalled.version === newVersion
    && freshDump.hasSoulheart === true && freshProbe.gotResult === true
    && freshProbe.result?.heartbeatServicePresent === true
    && freshProbe.result?.tools?.readiness?.readiness?.runtime?.dsh?.detected === report.dshRc5Version
    && freshProbe.result?.heartbeatView?.phase === 'off'
    && freshProbe.result?.heartbeatView?.timer?.armed === false
    && freshProbe.result?.heartbeatView?.authorization === null
    && freshProbe.result?.tools?.soulheartTools?.includes('soulheart_heartbeat_status') === true;

  // ---- Real 4.1.0 -> 4.2.0 upgrade + rollback on DSH rc.4 ----
  const upgradeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-release-upgrade-')); homes.push(upgradeHome);
  createProfile(rc4Cli, upgradeHome, 'release-upgrade', 'upgrade');
  const oldInstall = installPackage(rc4Cli, upgradeHome, 'release-upgrade', prior, 'upgrade-old-install');
  const oldInstalled = installedPackage(upgradeHome, 'release-upgrade');
  if (oldInstall.status !== 0 || oldInstalled.version !== oldVersion) throw new Error(`4.1.0 baseline install failed before fixture: ${JSON.stringify({ oldInstall, version: oldInstalled.version })}`);
  const oldRuntimeDigest = computeRuntimeDigest(oldInstalled.nodeModules);

  const userDir = path.join(upgradeHome, 'user-data');
  fs.mkdirSync(userDir, { recursive: true });
  const rhythmPath = path.join(userDir, 'rhythm.json');
  fs.copyFileSync(path.join(repo, 'examples', 'rhythm.json'), rhythmPath);
  const documentModeScript = path.join(oldInstalled.real, 'scripts', 'document-mode.mjs');
  const docSet = spawnSync(process.execPath, [documentModeScript, 'set', rhythmPath, 'mood', 'release rehearsal: preserve this mood'], { cwd: repo, env: baseEnv, encoding: 'utf8' });
  write(path.join(dirs.fixtures, 'document-mode-set.stdout.log'), docSet.stdout || '');
  write(path.join(dirs.fixtures, 'document-mode-set.stderr.log'), docSet.stderr || '');
  const settingsPath = path.join(upgradeHome, 'soulheart', 'config.json');
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  writeJson(settingsPath, { schemaVersion: 1, sourcePath: rhythmPath });
  writeJson(path.join(upgradeHome, 'soulheart', 'setup-plan-history.json'), {
    version: 1,
    plans: [{
      planId: 'release-validation-plan', status: 'applied', createdAt: '2026-12-20T00:00:00.000Z',
      targetPath: rhythmPath, after: { today_plan: 'release rehearsal: preserved history' },
    }],
  });
  const backupFiles = fs.readdirSync(userDir).filter((name) => name !== 'rhythm.json');
  const baselineFiles = ['soulheart/config.json', 'soulheart/setup-plan-history.json', 'user-data/rhythm.json', ...backupFiles.map((name) => `user-data/${name}`)];
  const baseline = readBaselineFiles(upgradeHome, baselineFiles);
  writeJson(path.join(dirs.fixtures, 'legacy-baseline.json'), baseline);

  const oldProbe = await runDriver({
    cli: rc4Cli, home: upgradeHome, profile: 'release-upgrade', driverFile: 'release-probe-driver.mjs',
    label: 'upgrade-old-4.1.0-rc4', config: {},
  });
  const baselineAfterOldProbe = checkBaseline(upgradeHome, baseline);
  const upgradeInstall = installPackage(rc4Cli, upgradeHome, 'release-upgrade', candidate, 'upgrade-candidate-install');
  const upgradedInstalled = installedPackage(upgradeHome, 'release-upgrade');
  const upgradedDump = dumpProfile(rc4Cli, upgradeHome, 'release-upgrade', 'upgrade-after-install');
  const candidateProbe = await runDriver({
    cli: rc4Cli, home: upgradeHome, profile: 'release-upgrade', driverFile: 'release-probe-driver.mjs',
    label: 'upgrade-candidate-4.2.0-rc4',
    config: { migrationPreview: true, migrationTimeZone: 'Asia/Shanghai' },
  });
  const baselineAfterUpgrade = checkBaseline(upgradeHome, baseline);

  const routineConfigPath = path.join(upgradeHome, 'soulheart', 'a-routine.json');
  writeJson(routineConfigPath, {
    schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00', overrides: [],
    preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt: '2026-12-24T00:00:00.000Z',
  });
  report.upgrade = {
    upgradeHost: { version: report.dshRc4Version, cli: 'isolated npm @deepseek-ai/dsh@0.3.0-rc.4' },
    oldInstall, oldVersion: oldInstalled.version,
    oldDependencies: profileDependencies(upgradeHome, 'release-upgrade'),
    oldRuntimeDigest,
    documentModeSet: { status: docSet.status, backupFiles: backupFiles.filter((name) => name.includes('.bak-')) },
    baseline: { files: baseline, afterOldProbe: baselineAfterOldProbe, afterUpgradeProbe: baselineAfterUpgrade },
    oldProbe,
    upgradeInstall, upgradedVersion: upgradedInstalled.version,
    upgradedDigest: upgradedInstalled.real ? computeRuntimeDigest(upgradedInstalled.nodeModules) : null,
    upgradedDumpHasSoulheart: upgradedDump.hasSoulheart,
    candidateProbe,
    aRoutineConfigSha256: sha256File(routineConfigPath),
  };
  report.upgrade.ok = oldInstall.status === 0 && oldProbe.gotResult === true
    && baselineAfterOldProbe.ok === true && baselineAfterUpgrade.ok === true
    && oldProbe.result?.heartbeatServicePresent === false
    && oldProbe.result?.tools?.readiness?.ok === true
    && oldProbe.result?.tools?.readiness?.readiness?.runtime?.dsh?.detected === report.dshRc4Version
    && candidateProbe.gotResult === true && candidateProbe.result?.heartbeatServicePresent === true
    && candidateProbe.result?.tools?.readiness?.ok === true
    && candidateProbe.result?.tools?.readiness?.readiness?.runtime?.dsh?.detected === report.dshRc4Version
    && upgradeInstall.status === 0 && upgradedInstalled.version === newVersion
    && upgradedDump.hasSoulheart === true && candidateProbe.result?.heartbeatView?.phase === 'off';

  const rollbackProbe = await runDriver({
    cli: rc4Cli, home: upgradeHome, profile: 'release-upgrade', driverFile: 'rollback-driver.mjs',
    label: 'rollback-authorize-cancel-rc4', config: { workDir: path.join(outDir, 'rollback-work') },
  });
  const dataAfterUse = snapshotTree(upgradeHome, ['soulheart', 'user-data']);
  const rollbackInstall = installPackage(rc4Cli, upgradeHome, 'release-upgrade', prior, 'rollback-old-install');
  const rollbackInstalled = installedPackage(upgradeHome, 'release-upgrade');
  const rollbackOldProbe = await runDriver({
    cli: rc4Cli, home: upgradeHome, profile: 'release-upgrade', driverFile: 'release-probe-driver.mjs',
    label: 'rollback-old-4.1.0-rc4', config: {},
  });
  const dataAfterRollback = snapshotTree(upgradeHome, ['soulheart', 'user-data']);
  const rollbackOldData = compareSnapshot(dataAfterUse.files ?? dataAfterUse, dataAfterRollback.files ?? dataAfterRollback);
  const reupgradeInstall = installPackage(rc4Cli, upgradeHome, 'release-upgrade', candidate, 'reupgrade-candidate-install');
  const reupgradedInstalled = installedPackage(upgradeHome, 'release-upgrade');
  const reupgradeProbe = await runDriver({
    cli: rc4Cli, home: upgradeHome, profile: 'release-upgrade', driverFile: 'release-probe-driver.mjs',
    label: 'reupgrade-candidate-4.2.0-rc4', config: {},
  });
  const dataAfterReupgrade = snapshotTree(upgradeHome, ['soulheart', 'user-data']);
  const reupgradeCore = compareSnapshot(
    Object.fromEntries(Object.entries(dataAfterRollback).filter(([rel]) => !rel.startsWith('soulheart/a-heartbeat-'))),
    Object.fromEntries(Object.entries(dataAfterReupgrade).filter(([rel]) => !rel.startsWith('soulheart/a-heartbeat-'))),
  );
  report.upgrade.rollback = {
    authorizeCancelProbe: rollbackProbe,
    dataAfterUse, dataAfterRollback, dataAfterReupgrade,
    rollbackInstall, rollbackVersion: rollbackInstalled.version, rollbackOldProbe,
    afterRollbackPreserved: rollbackOldData,
    reupgradeInstall, reupgradedVersion: reupgradedInstalled.version, reupgradeProbe,
    afterReupgradeCorePreserved: reupgradeCore,
  };
  report.upgrade.rollback.ok = rollbackProbe.gotResult === true && rollbackProbe.result?.ok === true
    && rollbackInstall.status === 0 && rollbackInstalled.version === oldVersion
    && rollbackOldProbe.gotResult === true && rollbackOldProbe.result?.heartbeatServicePresent === false
    && rollbackOldProbe.result?.tools?.readiness?.readiness?.runtime?.dsh?.detected === report.dshRc4Version
    && rollbackOldData.ok === true
    && reupgradeInstall.status === 0 && reupgradedInstalled.version === newVersion
    && reupgradeProbe.gotResult === true && reupgradeProbe.result?.heartbeatServicePresent === true
    && reupgradeProbe.result?.tools?.readiness?.readiness?.runtime?.dsh?.detected === report.dshRc4Version
    && reupgradeProbe.result?.heartbeatView?.phase === 'off'
    && reupgradeProbe.result?.heartbeatView?.reason === 'authorization-revoked'
    && reupgradeProbe.result?.heartbeatView?.authorization?.status === 'revoked'
    && reupgradeProbe.result?.heartbeatView?.timer?.armed === false
    && reupgradeProbe.result?.heartbeatView?.internalEvents?.accepted === 0
    && reupgradeCore.ok === true;
} catch (error) {
  mainError = String(error?.stack || error);
  report.runError = mainError;
  console.error(mainError);
} finally {
  report.finishedAt = new Date().toISOString();
  report.runOk = mainError === null && report.fresh?.ok === true && report.upgrade?.ok === true && report.upgrade?.rollback?.ok === true;
  for (const home of homes) { try { fs.rmSync(home, { recursive: true, force: true }); } catch {} }
  report.tempHomeRemoved = homes.every((home) => !fs.existsSync(home));
  writeJson(path.join(outDir, 'summary.json'), report);
  console.log(JSON.stringify({
    outDir, runOk: report.runOk, testedCommit: report.testedCommit, worktreeAtStart: report.worktreeAtStart,
    freshOk: report.fresh?.ok ?? null, upgradeOk: report.upgrade?.ok ?? null,
    rollbackOk: report.upgrade?.rollback?.ok ?? null, runError: report.runError,
    tempHomeRemoved: report.tempHomeRemoved,
  }, null, 2));
  if (!report.runOk) process.exitCode = 1;
}
