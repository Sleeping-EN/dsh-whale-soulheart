/**
 * Soulheart 4.18 Q661 installed vs loaded version state.
 *
 * Read-only. Separates DSH and this plugin, never restarts DSH, never treats an
 * unknown version as failure, and re-reads the files/process facts on every
 * call so a restart naturally produces a fresh loaded version. A plugin cannot
 * observe "load failed" from inside a failed load; entry-health owns explicit
 * frontend failure evidence and the UI is told to show "待核实" otherwise.
 */
import fs from 'node:fs';
import path from 'node:path';
import { detectDshVersions } from '../core/readiness.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const iso = (now) => { try { const v = typeof now === 'function' ? now() : now; const d = v instanceof Date ? v : new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString(); } catch { return new Date().toISOString(); } };

const MESSAGES = Object.freeze({
  reloadRequired: {
    zh: '更新已安装，请保存工作并完整退出、重新启动 DSH。',
    en: 'The update is installed. Save your work, fully exit DSH and start it again.',
  },
  unknown: {
    zh: '待核实：版本无法可靠读取；不据此提示成功或失败。',
    en: 'To be verified: the version cannot be read reliably; do not infer success or failure.',
  },
  current: {
    zh: '已安装版本与实际加载版本一致。',
    en: 'The installed version and the actually loaded version match.',
  },
});

const FOLLOW_UPS = Object.freeze([
  {
    id: 'miruo-update-readback', status: 'pending-revisit', confirmedDefect: false,
    note: { zh: '米若反馈尚缺重启后回读；任务书记为待回访。本版不认定为已证实缺陷，也不关闭原反馈，需在真实现场回读确认恢复后再关闭。', en: 'Miruo’s feedback still lacks a post-restart readback; recorded as pending revisit. This release does not call it a confirmed defect or close the feedback; it is closed only after a real-site readback confirms recovery.' },
  },
]);

export function createVersionStateService({
  ctx = null,
  packageRoot,
  loadedPluginVersion,
  env = process.env,
  argv = process.argv,
  resourcesPath = process.resourcesPath,
  now = () => Date.now(),
  readFileSync = fs.readFileSync,
} = {}) {
  if (typeof packageRoot !== 'string' || !packageRoot) throw new Error('versionState requires packageRoot');
  const packagePath = path.join(packageRoot, 'package.json');

  function readInstalledPlugin() {
    try {
      const manifest = JSON.parse(readFileSync(packagePath, 'utf8'));
      if (manifest?.name !== 'dsh-whale-soulheart' || typeof manifest.version !== 'string' || !manifest.version.trim()) {
        return { ok: false, code: 'installed-plugin-manifest-invalid' };
      }
      return { ok: true, version: manifest.version.trim(), source: 'installed-package-json', path: packagePath };
    } catch (error) {
      return { ok: false, code: error?.code === 'ENOENT' ? 'installed-plugin-manifest-missing' : 'installed-plugin-manifest-unreadable', reason: error?.code ?? 'read-failed' };
    }
  }

  function readHost() {
    return detectDshVersions({
      getService: (name) => { try { return ctx?.get?.(name); } catch { return undefined; } },
      env, argv, resourcesPath, readFileSync,
    });
  }

  function classify(installed, loaded) {
    if (!installed && !loaded) return 'unknown';
    if (!installed || !loaded) return 'unknown';
    if (installed !== loaded) return 'reload-required';
    return 'current';
  }

  function component(kind, installed, loaded, extras = {}) {
    const state = classify(installed?.version ?? null, loaded?.version ?? null);
    return {
      kind,
      state,
      installed: installed ? { version: installed.version, source: installed.source, ...(installed.path ? { path: installed.path } : {}) } : null,
      loaded: loaded ? { version: loaded.version, source: loaded.source } : null,
      reloadRequired: state === 'reload-required',
      message: state === 'reload-required' ? MESSAGES.reloadRequired : state === 'current' ? MESSAGES.current : MESSAGES.unknown,
      ...extras,
    };
  }

  function status() {
    const at = iso(now);
    const pluginInstalled = readInstalledPlugin();
    const pluginLoaded = typeof loadedPluginVersion === 'string' && loadedPluginVersion.trim()
      ? { version: loadedPluginVersion.trim(), source: 'process-loaded-module' } : null;
    const plugin = component('plugin', pluginInstalled.ok ? pluginInstalled : null, pluginLoaded, {
      installedError: pluginInstalled.ok ? null : pluginInstalled.code,
      packagePath,
    });
    const hostRaw = readHost();
    const host = component('host', hostRaw.installed, hostRaw.loaded, {
      attempts: hostRaw.attempts,
      environmentSource: hostRaw.loaded?.source ?? null,
    });
    const reloadRequired = plugin.reloadRequired || host.reloadRequired;
    const unknown = plugin.state === 'unknown' || host.state === 'unknown';
    const overallState = reloadRequired ? 'reload-required' : (unknown ? 'unknown' : 'current');
    const prompt = reloadRequired
      ? MESSAGES.reloadRequired
      : (unknown ? MESSAGES.unknown : MESSAGES.current);
    return {
      ok: true,
      checkedAt: at,
      overallState,
      prompt,
      reloadRequired,
      anyUnknown: unknown,
      autoRestart: false,
      readback: {
        reReadOnEveryCall: true,
        plugin: { installedVersion: plugin.installed?.version ?? null, loadedVersion: plugin.loaded?.version ?? null },
        host: { installedVersion: host.installed?.version ?? null, loadedVersion: host.loaded?.version ?? null },
      },
      components: { plugin, host },
      failure: null,
      failureNote: { zh: '只有明确的加载失败证据才显示失败；版本读不到为“待核实”。插件无法仅凭自身运行中证明前端加载失败，该项由入口健康检查提供证据。', en: 'Failure is shown only with explicit load-failure evidence; an unreadable version is “to be verified”. A running plugin cannot prove its own frontend failed to load; entry health supplies that evidence.' },
      followUps: FOLLOW_UPS.map((item) => ({ ...item })),
      note: { zh: '不自动重启；重启后本接口会重新读取已安装与已加载版本。', en: 'No automatic restart; after a restart this call re-reads the installed and loaded versions.' },
    };
  }

  return { status, packagePath };
}
