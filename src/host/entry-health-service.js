/**
 * Soulheart 4.18 Q662 entry health.
 *
 * Five stages are reported separately: installed, Host background load,
 * frontend registration, sidebar visibility and main panel availability. The
 * Host half cannot see the DOM; those three stages are unknown until the
 * Soulheart client observes and reports them via its own RPC. Nothing here
 * reinstalls, resets configuration or restarts DSH.
 */
import fs from 'node:fs';
import path from 'node:path';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const iso = (now) => { try { const v = typeof now === 'function' ? now() : now; const d = v instanceof Date ? v : new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString(); } catch { return new Date().toISOString(); } };

const STAGES = Object.freeze(['installed', 'backgroundLoad', 'frontendRegistered', 'sidebarVisible', 'mainPanelAvailable']);

function stage(status, detail = null, extra = {}) {
  return { status, detail, ...extra };
}

// Redacted diagnostics always expose a complete `{ status, detail }` pair.
// `hostModuleLoaded` keeps its original public string type in `stages`, so the
// mapping layer (not the public field) adapts it and never emits undefined.
function diagnosticStages(stages) {
  return Object.fromEntries(Object.entries(stages).map(([name, value]) => {
    if (typeof value === 'string') return [name, { status: value, detail: null }];
    return [name, { status: typeof value?.status === 'string' ? value.status : 'unknown', detail: value?.detail ?? null }];
  }));
}

function fromObservation(value, observedVia, reportAgeMs = null) {
  if (value === true) return stage('ok', null, { observedVia, ...(reportAgeMs === null ? {} : { reportAgeMs }) });
  if (value === false) return stage('failed', null, { observedVia, ...(reportAgeMs === null ? {} : { reportAgeMs }) });
  return stage('unknown', 'observation-unavailable', { observedVia, ...(reportAgeMs === null ? {} : { reportAgeMs }) });
}

export function createEntryHealthService({
  packageRoot,
  loadedPluginVersion = null,
  backgroundStartup = null,
  versionState = null,
  now = () => Date.now(),
  readFileSync = fs.readFileSync,
  existsSync = fs.existsSync,
} = {}) {
  const reports = [];
  const maxReports = 12;

  function readManifest() {
    try {
      const manifest = JSON.parse(readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
      if (manifest?.name === 'dsh-whale-soulheart' && typeof manifest.version === 'string') {
        return { ok: true, version: manifest.version };
      }
      return { ok: false, code: 'manifest-invalid' };
    } catch (error) {
      return { ok: false, code: error?.code === 'ENOENT' ? 'manifest-missing' : 'manifest-unreadable' };
    }
  }

  async function readBackground() {
    if (!backgroundStartup || typeof backgroundStartup.status !== 'function') return { state: 'unknown', code: 'background-status-unavailable' };
    try {
      const value = await backgroundStartup.status();
      const background = isRecord(value?.background) ? value.background : null;
      if (!background) return { state: 'unknown', code: 'background-status-missing' };
      if (background.phase === 'running') {
        return { state: 'ok', phase: background.phase, started: background.started === true, heartbeatStart: background.heartbeatStart ?? null, autonomyStart: background.autonomyStart ?? null };
      }
      if (background.phase === 'failed') {
        return { state: 'failed', phase: background.phase, code: background.lastError ?? 'background-start-failed', retryable: background.restartRequired !== true, restartRequired: background.restartRequired === true };
      }
      return { state: 'unknown', phase: background.phase ?? 'unavailable', code: 'background-not-yet-running' };
    } catch (error) {
      return { state: 'unknown', code: error?.code ?? 'background-status-failed' };
    }
  }

  function reportClient(payload = {}) {
    if (!isRecord(payload)) return { ok: false, code: 'entry-report-invalid' };
    const clientId = typeof payload.clientId === 'string' && /^[A-Za-z0-9_-]{4,96}$/.test(payload.clientId) ? payload.clientId : null;
    if (!clientId) return { ok: false, code: 'client-id-required' };
    const stages = isRecord(payload.stages) ? payload.stages : {};
    const report = {
      clientId,
      receivedAt: iso(now()),
      clientAt: typeof payload.at === 'string' ? payload.at.slice(0, 40) : null,
      pluginVersion: typeof payload.pluginVersion === 'string' ? payload.pluginVersion.slice(0, 40) : null,
      frontendRegistered: stages.frontendRegistered === true ? true : (stages.frontendRegistered === false ? false : null),
      sidebarVisible: stages.sidebarVisible === true ? true : (stages.sidebarVisible === false ? false : null),
      mainPanelAvailable: stages.mainPanelAvailable === true ? true : (stages.mainPanelAvailable === false ? false : null),
      renderError: typeof stages.renderError === 'string' && stages.renderError ? stages.renderError.slice(0, 120) : null,
      sidebarObservation: typeof stages.sidebarObservation === 'string' ? stages.sidebarObservation.slice(0, 120) : null,
      mainObservation: typeof stages.mainObservation === 'string' ? stages.mainObservation.slice(0, 120) : null,
    };
    const index = reports.findIndex((item) => item.clientId === clientId);
    if (index >= 0) reports.splice(index, 1);
    reports.push(report);
    while (reports.length > maxReports) reports.shift();
    return { ok: true, accepted: true, receivedAt: report.receivedAt };
  }

  async function health(payload = {}) {
    const at = iso(now());
    const manifest = readManifest();
    const loaded = typeof loadedPluginVersion === 'string' && loadedPluginVersion ? loadedPluginVersion : null;
    const bootstrap = await readBackground();
    const latest = reports.length > 0 ? reports[reports.length - 1] : null;
    const ageMs = latest ? Math.max(0, Date.parse(latest.receivedAt) - Date.parse(latest.receivedAt)) : null;
    const stages = {
      installed: manifest.ok
        ? stage('ok', null, { observedVia: 'host-file-read', installedVersion: manifest.version })
        : stage('unknown', manifest.code, { observedVia: 'host-file-read', installedVersion: null }),
      hostModuleLoaded: loaded ? 'ok' : 'unknown',
      backgroundLoad: bootstrap.state === 'ok'
        ? stage('ok', null, { observedVia: 'host-background-status', phase: bootstrap.phase })
        : bootstrap.state === 'failed'
          ? stage('failed', bootstrap.code, { observedVia: 'host-background-status', retryable: bootstrap.retryable === true, restartRequired: bootstrap.restartRequired === true })
          : stage('unknown', bootstrap.code ?? bootstrap.phase ?? null, { observedVia: 'host-background-status' }),
      frontendRegistered: latest
        ? fromObservation(latest.frontendRegistered, 'client-self-report')
        : stage('unknown', 'no-client-report-yet', { observedVia: 'client-self-report-unavailable' }),
      sidebarVisible: latest
        ? fromObservation(latest.sidebarVisible, 'client-dom-observation')
        : stage('unknown', 'no-client-report-yet', { observedVia: 'client-dom-observation-unavailable' }),
      mainPanelAvailable: latest
        ? fromObservation(latest.mainPanelAvailable, 'client-render-observation')
        : stage('unknown', 'no-client-report-yet', { observedVia: 'client-render-observation-unavailable' }),
    };
    const stageValues = [stages.installed, stages.backgroundLoad, stages.frontendRegistered, stages.sidebarVisible, stages.mainPanelAvailable];
    const failed = STAGES.filter((name, index) => stageValues[index].status === 'failed');
    const unknown = STAGES.filter((name, index) => stageValues[index].status === 'unknown');
    const overall = failed.length > 0 ? 'degraded' : (unknown.length > 0 ? 'unknown' : 'ok');
    let versions = null;
    if (versionState && typeof versionState.status === 'function') {
      try { versions = await versionState.status(); } catch { versions = null; }
    }
    return {
      ok: true, checkedAt: at, overall,
      stages,
      stagesOrder: [...STAGES],
      latestClientReport: latest ? { ...latest } : null,
      clientReportAvailable: Boolean(latest),
      clientReportRenderError: latest?.renderError ?? null,
      failedStages: failed, unknownStages: unknown,
      versions: versions ? {
        overallState: versions.overallState, reloadRequired: versions.reloadRequired,
        plugin: versions.components?.plugin ?? null, host: versions.components?.host ?? null,
      } : null,
      guidance: {
        orderedSteps: [
          { step: 1, zh: '先在 DSH 的“更多”或侧栏入口寻找 Soulheart；侧栏可隐藏，不能仅凭看不到入口判断未安装。', en: 'First look for Soulheart under “More” or the sidebar entry; the sidebar can be hidden, so a missing entry does not prove it is not installed.' },
          { step: 2, zh: '查看版本状态；若提示“更新已安装”，保存工作并完整退出、重新启动 DSH。', en: 'Check version state; if it says an update is installed, save work, fully exit DSH and start it again.' },
          { step: 3, zh: '重启后重新读取入口健康与版本，不自动重装或重置配置。', en: 'Re-read entry health and versions after restart; nothing is reinstalled or reset automatically.' },
          { step: 4, zh: '仍不可见时收集脱敏诊断：版本、平台、各阶段状态和错误码，不含私聊正文、日记内容或凭据。', en: 'If still invisible, collect redacted diagnostics: versions, platform, stage statuses and error codes, never private chat text, diary content or credentials.' },
        ],
        readmeTroubleshooting: 'docs/4.20/4.20.0-user-guide.md',
        agentTool: 'soulheart_entry_health',
        readOnlyToolAvailable: true,
      },
      actionsTaken: [],
      autoRepair: { reinstall: false, resetConfig: false, restart: false },
      redactedDiagnostics: {
        at, overall, platform: process.platform, arch: process.arch, node: process.versions?.node ?? null,
        plugin: { installedVersion: manifest.ok ? manifest.version : null, loadedVersion: loaded },
        host: versions?.components?.host ? {
          state: versions.components.host.state,
          installedVersion: versions.components.host.installed?.version ?? null,
          loadedVersion: versions.components.host.loaded?.version ?? null,
          loadedSource: versions.components.host.loaded?.source ?? null,
        } : null,
        stages: diagnosticStages(stages),
        clientReport: latest ? { receivedAt: latest.receivedAt, pluginVersion: latest.pluginVersion, renderError: latest.renderError ?? null, sidebarObservation: latest.sidebarObservation ?? null, mainObservation: latest.mainObservation ?? null } : null,
        privacy: 'no-private-content-no-credentials-no-paths',
      },
      note: { zh: '入口不可见时，此只读工具与 README 排障页仍可提供指引；Host 缺少观测接口时显示未知，不推断为失败。', en: 'When the entry is invisible this read-only tool and the README troubleshooting page still give guidance; without an observation interface the Host reports unknown, never failure.' },
    };
  }

  function dispose() { reports.length = 0; }

  return { health, reportClient, dispose };
}
