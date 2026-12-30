/**
 * Shared, read-only readiness assessment for both local file tooling and the
 * Plugin Mode Host. It never writes or creates a state file. Callers supply
 * real runtime/state observations; this module only classifies them.
 */
import fs from 'node:fs';
import path from 'node:path';
import semver from 'semver';

export const READINESS_SCHEMA_VERSION = 1;
export const MINIMUM_NODE_MAJOR = 22;

function nodeMajor(version) {
  const match = /^v?(\d+)(?:\.|$)/.exec(typeof version === 'string' ? version.trim() : '');
  return match ? Number(match[1]) : null;
}

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function plainRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Classify the DSH requirement using the same rules as DSH's own
 * evaluatePluginCompatibility: engines.dsh decides alone when present,
 * otherwise all @deepseek-ai/dsh* peer ranges apply. Prereleases participate
 * (includePrerelease: true). local file tooling never requires DSH, so this is
 * informational there; Plugin Mode uses it for warnings.
 */
export function evaluateDshCompatibility({ engines = {}, peerDependencies, runtimeVersion = null } = {}) {
  const hasRuntime = nonEmpty(runtimeVersion);
  if (!plainRecord(engines)) {
    return { hasRequirement: true, status: 'invalid-manifest', source: null, requirements: {}, unmet: {} };
  }
  let source = null;
  let malformed = false;
  const requirements = {};
  if (Object.hasOwn(engines, 'dsh')) {
    source = 'engines.dsh';
    if (typeof engines.dsh !== 'string') malformed = true;
    else requirements['engines.dsh'] = engines.dsh;
  } else if (peerDependencies !== undefined) {
    if (!plainRecord(peerDependencies)) malformed = true;
    else {
      for (const [name, range] of Object.entries(peerDependencies)) {
        if (name !== '@deepseek-ai/dsh' && !name.startsWith('@deepseek-ai/dsh-')) continue;
        source = 'peerDependencies';
        if (typeof range !== 'string') { malformed = true; break; }
        requirements[name] = range;
      }
    }
  }
  if (malformed) {
    return { hasRequirement: true, status: 'invalid-manifest', source, requirements, unmet: {} };
  }
  if (!source) {
    return { hasRequirement: false, status: hasRuntime ? 'detected' : 'not-detected', source: null, requirements: {}, unmet: {} };
  }
  if (!hasRuntime) return { hasRequirement: true, status: 'unverified', source, requirements, unmet: {} };
  if (semver.valid(runtimeVersion) === null) {
    return { hasRequirement: true, status: 'unverified', source, requirements, unmet: {} };
  }
  const unmet = {};
  for (const [name, range] of Object.entries(requirements)) {
    const effective = source === 'peerDependencies' && ['workspace:^', 'workspace:~', 'workspace:*'].includes(range)
      ? runtimeVersion : range;
    if (!semver.satisfies(runtimeVersion, effective, { includePrerelease: true })) unmet[name] = range;
  }
  return {
    hasRequirement: true,
    status: Object.keys(unmet).length > 0 ? 'mismatch' : 'matches',
    source, requirements, unmet,
  };
}

/**
 * Collect runtime facts without throwing. DSH is optional (local file tooling is
 * independent); its version is read from the installed CLI manifest only when
 * that manifest is readable. npm is not required at runtime; its version is
 * reported only when npm itself supplied it in npm_config_user_agent.
 */
function readDshManifest(file, readFileSync) {
  try {
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    if (manifest?.name !== '@deepseek-ai/dsh' || typeof manifest.version !== 'string' || semver.valid(manifest.version) === null) return null;
    return manifest.version;
  } catch { return null; }
}

/**
 * Q661 / Desktop version identification: read the running Host version from
 * reliable sources and keep the installed manifest separate.
 * - loaded: profileContext.runtimeVersion (provided by the launcher for both
 *   Web/CLI and Desktop; this is the actually running release).
 * - installed: the DSH package manifest found from the install directory, the
 *   executable arguments or a packaged Electron resource directory.
 * Unknown stays null with its attempts recorded; it is never filled from the
 * plugin version or an engines range.
 */
export function detectDshVersions({
  getService = null, env = process.env, argv = process.argv, resourcesPath = process.resourcesPath,
  readFileSync = fs.readFileSync,
} = {}) {
  const attempts = [];
  let loaded = null;
  if (typeof getService === 'function') {
    try {
      const context = getService('profileContext');
      const version = context?.runtimeVersion;
      if (typeof version === 'string' && semver.valid(version) !== null) {
        loaded = { version, source: 'profile-context' };
        attempts.push({ source: 'profile-context', ok: true, version });
      } else {
        attempts.push({ source: 'profile-context', ok: false, reason: context ? 'version-missing-or-invalid' : 'service-unavailable' });
      }
    } catch { attempts.push({ source: 'profile-context', ok: false, reason: 'probe-failed' }); }
  }
  let installed = null;
  const candidates = [];
  if (nonEmpty(env.DSH_INSTALL_DIR)) candidates.push({ file: path.join(env.DSH_INSTALL_DIR, 'package.json'), source: 'installation-manifest' });
  if (Array.isArray(argv)) {
    for (const arg of [argv[1], argv[0]]) {
      if (!nonEmpty(arg)) continue;
      let dir = path.dirname(path.resolve(arg));
      for (let depth = 0; depth < 8; depth += 1) {
        candidates.push({ file: path.join(dir, 'package.json'), source: 'argv-manifest' });
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
      }
    }
  }
  if (nonEmpty(resourcesPath)) {
    for (const relative of ['app.asar/dsh/package.json', 'app.asar.unpacked/dsh/package.json', 'dsh/package.json', 'app/node_modules/@deepseek-ai/dsh/package.json']) {
      candidates.push({ file: path.join(resourcesPath, relative), source: 'electron-resource-manifest' });
    }
  }
  const seen = new Set();
  for (const candidate of candidates) {
    const file = path.resolve(candidate.file);
    if (seen.has(file)) continue;
    seen.add(file);
    const version = readDshManifest(file, readFileSync);
    if (version) {
      installed = { version, source: candidate.source, path: file };
      attempts.push({ source: candidate.source, ok: true, version, path: file });
      break;
    }
  }
  if (!installed) attempts.push({ source: 'installed-manifest', ok: false, reason: 'manifest-not-found-or-unreadable' });
  return { loaded, installed, attempts };
}

export function collectRuntimeInfo({
  env = process.env,
  versions = process.versions,
  platform = process.platform,
  arch = process.arch,
  readFileSync = fs.readFileSync,
  hostVersions = null,
} = {}) {
  let dshVersion = null;
  let dshVersionSource = null;
  if (hostVersions?.loaded?.version && semver.valid(hostVersions.loaded.version) !== null) {
    dshVersion = hostVersions.loaded.version;
    dshVersionSource = hostVersions.loaded.source ?? 'profile-context';
  } else if (hostVersions?.installed?.version && semver.valid(hostVersions.installed.version) !== null) {
    dshVersion = hostVersions.installed.version;
    dshVersionSource = hostVersions.installed.source ?? 'installation-manifest';
  } else if (nonEmpty(env.DSH_INSTALL_DIR)) {
    try {
      const manifest = JSON.parse(readFileSync(path.join(env.DSH_INSTALL_DIR, 'package.json'), 'utf8'));
      if (manifest?.name === '@deepseek-ai/dsh' && typeof manifest.version === 'string') {
        dshVersion = manifest.version;
        dshVersionSource = 'installation-manifest';
      }
    } catch {
      // The manifest may be unavailable or the path may be inaccessible.
    }
  }
  const userAgent = typeof env.npm_config_user_agent === 'string' ? env.npm_config_user_agent : '';
  const npmMatch = /(?:^|\s)npm\/(\S+)/.exec(userAgent);
  return {
    node: typeof versions.node === 'string' ? versions.node : null,
    electron: typeof versions.electron === 'string' ? versions.electron : null,
    platform: typeof platform === 'string' ? platform : null,
    arch: typeof arch === 'string' ? arch : null,
    dshVersion,
    dshVersionSource,
    npmVersion: npmMatch ? npmMatch[1] : null,
    npmVersionSource: npmMatch ? 'npm_config_user_agent' : null,
  };
}

export function buildReadiness({
  version = null,
  engines = {},
  peerDependencies,
  runtime = {},
  state = null,
  modes = {},
  suggestedPath = null,
  now = () => new Date(),
} = {}) {
  const major = nodeMajor(runtime.node);
  const nodeSupported = major !== null && major >= MINIMUM_NODE_MAJOR;
  const platformTested = runtime.platform === 'win32';
  const pluginMode = modes.plugin === true;
  const documentMode = modes.document !== false;
  const dshVersion = nonEmpty(runtime.dshVersion) ? runtime.dshVersion : null;

  const dshCompatibility = evaluateDshCompatibility({ engines, peerDependencies, runtimeVersion: dshVersion });
  const dshStatus = dshCompatibility.hasRequirement
    ? dshCompatibility.status
    : (dshVersion ? 'detected' : (pluginMode ? 'unverified' : 'not-detected'));

  const stateStatus = typeof state?.status === 'string' ? state.status : 'unknown';
  const settingsStatus = typeof state?.settings === 'string' ? state.settings : null;
  const settingsBlocked = settingsStatus === 'invalid' || settingsStatus === 'unreadable';
  const dataStatuses = new Set(['ok', 'unconfigured', 'missing', 'invalid-json', 'invalid-shape', 'incompatible-version', 'unreadable']);
  const normalizedStateStatus = dataStatuses.has(stateStatus) ? stateStatus : 'unknown';
  const sourcePath = nonEmpty(suggestedPath) ? suggestedPath : null;
  const canInitialize = !settingsBlocked
    && (normalizedStateStatus === 'unconfigured' || normalizedStateStatus === 'missing')
    && nonEmpty(sourcePath);

  let overall;
  let nextStep;
  if (!nodeSupported) {
    overall = 'blocked';
    nextStep = 'upgrade-node';
  } else if (settingsBlocked) {
    overall = 'needs-attention';
    nextStep = 'review-settings';
  } else if (normalizedStateStatus === 'ok') {
    overall = 'ready';
    nextStep = 'view-overview';
  } else if (normalizedStateStatus === 'unconfigured' || normalizedStateStatus === 'missing') {
    overall = 'needs-setup';
    nextStep = canInitialize ? 'initialize-safe-default' : 'choose-data-source';
  } else {
    overall = 'needs-attention';
    nextStep = 'review-data-source';
  }

  const warnings = [];
  if (!platformTested) warnings.push('platform-untested');
  if (pluginMode && dshStatus === 'mismatch') warnings.push('dsh-version-mismatch');
  if (pluginMode && dshStatus === 'invalid-manifest') warnings.push('dsh-requirement-invalid');
  if (pluginMode && dshStatus === 'unverified') warnings.push('dsh-version-unknown');

  const dshEngine = dshCompatibility.hasRequirement ? {
    required: dshCompatibility.requirements['engines.dsh']
      ?? Object.values(dshCompatibility.requirements)[0] ?? null,
    requirements: dshCompatibility.requirements,
    unmet: dshCompatibility.unmet,
    requirementSource: dshCompatibility.source,
    detected: dshVersion,
    source: runtime.dshVersionSource ?? null,
    status: dshStatus,
  } : null;

  return {
    schemaVersion: READINESS_SCHEMA_VERSION,
    checkedAt: now().toISOString(),
    packageVersion: version,
    overall,
    nextStep: {
      kind: nextStep,
      ...(nextStep === 'view-overview' ? {
        guidance: '已就绪。打开“总览”查看当前数据，或者直接在对话里说：“把作息改成 22:15 睡、07:00 起，先给我看预览。” 写入前会请求你确认。',
      } : {}),
    },
    warnings,
    runtime: {
      node: { version: runtime.node ?? null, minimumMajor: MINIMUM_NODE_MAJOR, supported: nodeSupported },
      platform: { name: runtime.platform ?? null, arch: runtime.arch ?? null, tested: platformTested },
      dsh: dshEngine,
      npm: { version: runtime.npmVersion ?? null, source: runtime.npmVersionSource ?? null },
      electron: runtime.electron ?? null,
    },
    modes: {
      document: { available: documentMode, requiredHost: false },
      plugin: { available: pluginMode, requiredHost: true },
    },
    data: {
      status: normalizedStateStatus,
      source: state?.source ?? null,
      settings: settingsStatus,
    },
    initialize: {
      available: canInitialize,
      suggestedPath: sourcePath,
    },
  };
}
