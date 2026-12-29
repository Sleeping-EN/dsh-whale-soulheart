/**
 * Q611 Host-side update adapter.
 *
 * This module adds no scheduler, no network client and no self-update path.
 * The only way it reads or changes an installed bundle is the Host's optional
 * `pluginManager` service, resolved once on every public call through
 * `ctx.get('pluginManager')`. Host/Dsh 0.3 without that service receives a
 * structured unsupported result with the official management entry.
 *
 * Reading check/preview is network-backed only through the Host: listVersions
 * and (for an installed bundle) readBundleDetail. update() calls updateBundle
 * exactly once and never npm/exec/fetch itself. Local release-note files are
 * read for the currently installed version only; target-version notes are
 * never invented.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import semver from 'semver';

export const SOULHEART_PACKAGE_NAME = 'dsh-whale-soulheart';
export const UPDATE_SERVICE_TIMEOUT_MS = 15_000;

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Official fallback only; this service never executes it. */
export const OFFICIAL_MANAGEMENT_ENTRY = Object.freeze({
  kind: 'dsh-plugin-manager',
  tool: 'plugin_manager',
  commandHint: 'dsh plugin --profile <profile> add dsh-whale-soulheart@<version>',
  documentation: 'docs/4.16/4.16.0-user-guide.md',
  steps: Object.freeze([
    'Use the current DSH official plugin-management entry or CLI in the target profile.',
    'Choose the exact version and keep the existing Soulheart data.',
    'Back up the data first, apply the update, and restart DSH when the Host requires it.',
    'Reopen Soulheart and verify the installed version with the Host readback.',
  ]),
  note: 'Soulheart never runs npm, a shell, or its own update network request. If the Host does not offer a plugin-manager service, follow the current DSH official documentation.',
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  if (value === undefined) return undefined;
  try {
    return structuredClone(value);
  } catch {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch {
      return null;
    }
  }
}

function messageOf(error) {
  return String(error?.message ?? error ?? 'unknown error').slice(0, 500);
}

function isoNow(now) {
  try {
    const value = typeof now === 'function' ? now() : new Date();
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isFinite(date.getTime())) return date.toISOString();
  } catch { /* fall through to the wall clock */ }
  return new Date().toISOString();
}

function normalizedLanguage(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : 'zh-CN';
}

function languageIsEnglish(language) {
  return /^en(?:[-_]|$)/i.test(language);
}

function normalizedTimeout(value) {
  if (value === 0) return 0;
  return Number.isFinite(value) && value > 0 ? value : UPDATE_SERVICE_TIMEOUT_MS;
}

function timeoutError(label) {
  const error = new Error(`${label} timed out`);
  error.name = 'TimeoutError';
  error.code = 'SOULHEART_UPDATE_TIMEOUT';
  return error;
}

/**
 * Classify an exception without ever making it look like "up to date".
 * "offline", "timeout" and "network" are deliberately distinct.
 */
function classifyFailure(error, { timedOut = false, aborted = false } = {}) {
  const code = typeof error?.code === 'string' ? error.code : '';
  const text = `${code} ${messageOf(error)}`.toLowerCase();
  if (timedOut || error?.name === 'TimeoutError' || code === 'SOULHEART_UPDATE_TIMEOUT'
    || ['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'].includes(code)
    || /timed? out|timeout/.test(text)) {
    return { status: 'timeout', reason: messageOf(error) || 'timed out' };
  }
  if (aborted || error?.name === 'AbortError' || code === 'ABORT_ERR') {
    return { status: 'aborted', reason: messageOf(error) || 'aborted' };
  }
  if (['ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'ENETDOWN', 'EHOSTUNREACH'].includes(code)
    || /offline|no internet|network is unreachable|internet disconnected/.test(text)) {
    return { status: 'offline', reason: messageOf(error) || 'offline' };
  }
  if (['ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'ERR_SOCKET_CLOSED'].includes(code)
    || /network|socket|fetch failed|econn|dns/.test(text)) {
    return { status: 'network', reason: messageOf(error) || 'network error' };
  }
  return { status: 'unknown', reason: messageOf(error) };
}

async function withTimeout(work, timeoutMs, label) {
  if (!(timeoutMs > 0)) return await work();
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(work),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(timeoutError(label)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callVersionList(manager, name, hostOptions, timeoutMs, externalSignal) {
  const controller = new AbortController();
  let timedOut = false;
  let aborted = externalSignal?.aborted === true;
  const onAbort = () => {
    aborted = true;
    try { controller.abort(); } catch { /* ignore */ }
  };
  if (externalSignal && !aborted) externalSignal.addEventListener('abort', onAbort, { once: true });
  let timer;
  try {
    const run = Promise.resolve().then(() => manager.listVersions(name, hostOptions, controller.signal));
    if (!(timeoutMs > 0)) return { ok: true, value: await run };
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        try { controller.abort(); } catch { /* ignore */ }
        reject(timeoutError('listVersions'));
      }, timeoutMs);
    });
    return { ok: true, value: await Promise.race([run, timeoutPromise]) };
  } catch (error) {
    return { ok: false, error, timedOut, aborted };
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
  }
}

async function callHostTool(work, timeoutMs, label) {
  try {
    return { ok: true, value: await withTimeout(work, timeoutMs, label) };
  } catch (error) {
    return { ok: false, error, timedOut: error?.code === 'SOULHEART_UPDATE_TIMEOUT', aborted: false };
  }
}

function summarizeBundle(bundle) {
  if (!isRecord(bundle)) return null;
  return {
    name: typeof bundle.name === 'string' ? bundle.name : null,
    version: typeof bundle.version === 'string' ? bundle.version : null,
    official: bundle.official === true,
    installed: bundle.installed === true,
    enabled: bundle.enabled === true,
    availability: typeof bundle.availability === 'string' ? bundle.availability : null,
    update: bundle.update === 'git' || bundle.update === 'registry' ? bundle.update : null,
    removable: bundle.removable === true,
    source: typeof bundle.source === 'string' ? bundle.source : null,
  };
}

function normalizeVersion(entry) {
  const rawVersion = typeof entry?.version === 'string' ? entry.version : null;
  const valid = rawVersion !== null && semver.valid(rawVersion) !== null;
  return {
    version: valid ? semver.valid(rawVersion) : rawVersion,
    publishedAt: typeof entry?.publishedAt === 'string' ? entry.publishedAt : null,
    tags: Array.isArray(entry?.tags) ? entry.tags.filter((tag) => typeof tag === 'string') : [],
    prerelease: entry?.prerelease === true || (valid && semver.prerelease(rawVersion) !== null),
    deprecated: typeof entry?.deprecated === 'string' ? entry.deprecated : null,
    bundle: entry?.bundle === true,
    incompatible: isRecord(entry?.incompatible) ? clone(entry.incompatible) : null,
  };
}

/**
 * Pick the newest non-prerelease version. A stable version carrying the
 * `latest` dist-tag wins over other stable versions; otherwise the highest
 * stable semver wins. Prerelease entries are never selected as latest stable.
 */
export function pickLatestStable(versions = []) {
  const stable = (Array.isArray(versions) ? versions : [])
    .map((entry) => normalizeVersion(entry))
    .filter((entry) => entry.version !== null && semver.valid(entry.version) !== null && entry.prerelease !== true);
  if (stable.length === 0) return null;
  const tagged = stable.filter((entry) => entry.tags.includes('latest'));
  const pool = tagged.length > 0 ? tagged : stable;
  const best = pool.reduce((current, entry) => (
    semver.gt(entry.version, current.version) ? entry : current
  ));
  return { ...best, selectedBy: tagged.length > 0 ? 'tag:latest' : 'highest-stable' };
}

function emptyReleaseNotes(version = null) {
  return {
    current: {
      version,
      available: false,
      source: null,
      path: null,
      markdown: null,
      reason: 'not-read',
    },
    target: {
      version: null,
      available: false,
      source: null,
      markdown: null,
      url: null,
      reason: 'host-does-not-provide-target-version-release-notes',
    },
  };
}

function emptyBundleDetail(status = 'not-requested', reason = null) {
  return { status, origin: null, path: null, markdown: null, reason };
}

function baseResult({
  name, checkedAt, language, installedVersion = null, installedSource = null, bundle = null, warnings = [],
}) {
  return {
    ok: false,
    name,
    checkedAt,
    language,
    status: 'unknown',
    code: null,
    reason: null,
    installedVersion,
    installed: {
      name,
      version: installedVersion,
      source: installedSource,
      bundle: summarizeBundle(bundle),
    },
    latestStable: null,
    versions: [],
    prereleaseAvailable: false,
    omitted: null,
    registry: null,
    attempts: [],
    compatibility: null,
    updateAvailable: null,
    updatable: null,
    blockedReason: null,
    requiresSpec: false,
    upToDate: null,
    warnings: [...warnings],
    bundleDetail: emptyBundleDetail(),
    releaseNotes: emptyReleaseNotes(installedVersion),
    officialEntry: null,
    host: { service: 'pluginManager', available: false },
  };
}

function hostOptionsForVersions(options) {
  const out = {};
  if (Object.hasOwn(options, 'registry')) out.registry = options.registry;
  return out;
}

function hostOptionsForUpdate(options) {
  const out = {};
  for (const key of ['registry', 'spec', 'requestId', 'approvedBuilds']) {
    if (Object.hasOwn(options, key) && options[key] !== undefined) out[key] = options[key];
  }
  return out;
}

function readLocalReleaseNotes({ version, language, packageRoot, readFileSync }) {
  if (typeof version !== 'string' || semver.valid(version) === null) {
    return { available: false, source: null, path: null, markdown: null, reason: 'version-unknown' };
  }
  const parsed = semver.parse(version);
  const suffix = languageIsEnglish(language) ? '.en.md' : '.md';
  const relative = path.join('docs', `${parsed.major}.${parsed.minor}`, `${parsed.version}-release-notes${suffix}`);
  try {
    const markdown = readFileSync(path.join(path.resolve(packageRoot), relative), 'utf8');
    return {
      available: true,
      source: 'local-docs',
      path: relative.split(path.sep).join('/'),
      markdown: typeof markdown === 'string' ? markdown : String(markdown),
      reason: null,
    };
  } catch (error) {
    return {
      available: false,
      source: null,
      path: null,
      markdown: null,
      reason: error?.code === 'ENOENT' || error?.code === 'ENOTDIR' ? 'not-found' : 'unreadable',
    };
  }
}

function releaseNotesFor({ installedVersion, targetVersion, language, packageRoot, readFileSync }) {
  const local = readLocalReleaseNotes({ version: installedVersion, language, packageRoot, readFileSync });
  const current = local.available
    ? {
      version: installedVersion,
      available: true,
      source: local.source,
      path: local.path,
      markdown: local.markdown,
      reason: null,
    }
    : {
      version: installedVersion ?? null,
      available: false,
      source: null,
      path: null,
      markdown: null,
      reason: local.reason ?? 'not-found',
    };
  return {
    current,
    target: {
      version: targetVersion ?? null,
      available: false,
      source: null,
      markdown: null,
      url: null,
      reason: 'host-does-not-provide-target-version-release-notes',
    },
  };
}

export function createUpdateService({
  ctx = null,
  name = SOULHEART_PACKAGE_NAME,
  now = () => new Date(),
  packageVersion = null,
  timeoutMs = UPDATE_SERVICE_TIMEOUT_MS,
  packageRoot = PACKAGE_ROOT,
  readFileSync = fs.readFileSync,
  preflight = null,
  requireBackup = true,
  getPluginManager = null,
} = {}) {
  const serviceTimeoutMs = normalizedTimeout(timeoutMs);
  const displayName = typeof name === 'string' && name.trim() ? name.trim() : SOULHEART_PACKAGE_NAME;
  const metadataVersion = typeof packageVersion === 'string' && packageVersion.trim() ? packageVersion.trim() : null;
  let pendingReadback = null;
  let lastUpdate = null;
  let lastReadback = null;

  function resolveManager() {
    let manager;
    try {
      manager = typeof getPluginManager === 'function'
        ? getPluginManager()
        : ctx?.get?.('pluginManager');
    } catch (error) {
      return { ok: false, code: 'plugin-manager-unavailable', reason: messageOf(error) };
    }
    if (!manager || (typeof manager !== 'object' && typeof manager !== 'function')) {
      return { ok: false, code: 'plugin-manager-unavailable', reason: 'pluginManager service is not provided by this Host' };
    }
    return { ok: true, manager };
  }

  function unsupportedResult(code, reason, extra = {}) {
    return {
      ok: false,
      status: 'unsupported',
      code,
      reason,
      officialEntry: OFFICIAL_MANAGEMENT_ENTRY,
      checkedAt: isoNow(now),
      latestStable: null,
      versions: [],
      prereleaseAvailable: false,
      omitted: null,
      registry: null,
      attempts: [],
      compatibility: null,
      updateAvailable: null,
      updatable: null,
      blockedReason: null,
      upToDate: null,
      ...extra,
      host: { service: 'pluginManager', available: false },
    };
  }

  async function readBundleInfo(manager) {
    if (typeof manager.listBundles !== 'function') {
      return { ok: false, status: 'unsupported', code: 'listBundles-unavailable', reason: 'pluginManager.listBundles is unavailable' };
    }
    const call = await callHostTool(() => manager.listBundles({ names: [displayName] }), serviceTimeoutMs, 'listBundles');
    if (!call.ok) {
      const failure = classifyFailure(call.error, call);
      return {
        ok: false,
        status: failure.status,
        code: `bundle-lookup-${failure.status}`,
        reason: failure.reason,
      };
    }
    const list = Array.isArray(call.value) ? call.value : [];
    const bundle = list.find((entry) => isRecord(entry) && entry.name === displayName) ?? null;
    if (!bundle) {
      return { ok: false, status: 'not-found', code: 'bundle-not-listed', reason: 'Host did not list this bundle in the profile', bundle: null };
    }
    return { ok: true, bundle };
  }

  async function readBundleDetail(manager, language) {
    if (typeof manager.readBundleDetail !== 'function') {
      return emptyBundleDetail('unsupported', 'pluginManager.readBundleDetail is unavailable');
    }
    const call = await callHostTool(() => manager.readBundleDetail(displayName, language), serviceTimeoutMs, 'readBundleDetail');
    if (!call.ok) {
      const failure = classifyFailure(call.error, call);
      return { ...emptyBundleDetail('unavailable', failure.reason), code: `bundle-detail-${failure.status}` };
    }
    const value = call.value;
    if (value?.status === 'found') {
      return {
        status: 'found',
        origin: typeof value.origin === 'string' ? value.origin : null,
        path: typeof value.path === 'string' ? value.path : null,
        markdown: typeof value.markdown === 'string' ? value.markdown : null,
        reason: null,
      };
    }
    if (value?.status === 'none') return emptyBundleDetail('none', null);
    return emptyBundleDetail('unexpected', 'invalid readBundleDetail result');
  }

  async function attachNotes(result, manager, { language, bundle, installedVersion }) {
    result.releaseNotes = releaseNotesFor({
      installedVersion,
      targetVersion: result.latestStable?.version ?? null,
      language,
      packageRoot,
      readFileSync,
    });
    const shouldReadDetail = bundle?.installed === true
      || (bundle === null && result.installedVersion !== null && result.status === 'listed');
    if (!shouldReadDetail) {
      result.bundleDetail = emptyBundleDetail('skipped', 'bundle-not-installed-or-not-listed');
      return;
    }
    const detail = await readBundleDetail(manager, language);
    result.bundleDetail = detail;
    if (detail.status === 'unavailable' || detail.status === 'unexpected') {
      result.warnings.push(`bundle-detail:${detail.status}`);
    }
  }

  function attachLocalNotes(result, language) {
    result.releaseNotes = releaseNotesFor({
      installedVersion: result.installedVersion,
      targetVersion: null,
      language,
      packageRoot,
      readFileSync,
    });
  }

  async function check(options = {}) {
    const opts = isRecord(options) ? options : {};
    const language = normalizedLanguage(opts.language);
    const checkedAt = isoNow(now);
    try {
      const resolved = resolveManager();
      if (!resolved.ok) {
        const result = unsupportedResult(resolved.code, resolved.reason, {
          name: displayName,
          checkedAt,
          language,
          installedVersion: metadataVersion,
          installed: {
            name: displayName, version: metadataVersion, source: metadataVersion ? 'packageMetadata' : null, bundle: null,
          },
          releaseNotes: emptyReleaseNotes(metadataVersion),
          bundleDetail: emptyBundleDetail(),
        });
        attachLocalNotes(result, language);
        return result;
      }
      const manager = resolved.manager;
      if (typeof manager.listVersions !== 'function') {
        const result = unsupportedResult('plugin-manager-incomplete', 'pluginManager.listVersions is unavailable', {
          name: displayName,
          checkedAt,
          language,
          installedVersion: metadataVersion,
          installed: {
            name: displayName, version: metadataVersion, source: metadataVersion ? 'packageMetadata' : null, bundle: null,
          },
          releaseNotes: emptyReleaseNotes(metadataVersion),
          bundleDetail: emptyBundleDetail(),
        });
        attachLocalNotes(result, language);
        return result;
      }

      const warnings = [];
      const bundleLookup = await readBundleInfo(manager);
      const bundle = bundleLookup.ok ? bundleLookup.bundle : null;
      if (!bundleLookup.ok) warnings.push(`bundle-lookup:${bundleLookup.status}`);
      let installedVersion = typeof bundle?.version === 'string' ? bundle.version : metadataVersion;
      let installedSource = typeof bundle?.version === 'string'
        ? 'pluginManager.listBundles'
        : (metadataVersion ? 'packageMetadata' : null);
      const result = baseResult({
        name: displayName,
        checkedAt,
        language,
        installedVersion,
        installedSource,
        bundle,
        warnings,
      });
      result.host.available = true;

      const versionsCall = await callVersionList(
        manager, displayName, hostOptionsForVersions(opts), serviceTimeoutMs, opts.signal,
      );
      if (!versionsCall.ok) {
        const failure = classifyFailure(versionsCall.error, versionsCall);
        result.status = failure.status;
        result.code = `version-list-${failure.status}`;
        result.reason = failure.reason;
        await attachNotes(result, manager, { language, bundle, installedVersion });
        return result;
      }
      const listed = versionsCall.value;
      if (!isRecord(listed) || (listed.status !== 'listed' && listed.status !== 'refused')) {
        result.status = 'unknown';
        result.code = 'version-list-invalid';
        result.reason = 'Host returned an unexpected version-list result';
        await attachNotes(result, manager, { language, bundle, installedVersion });
        return result;
      }
      result.registry = listed.registry === null || typeof listed.registry === 'string' ? listed.registry : null;
      result.attempts = Array.isArray(listed.attempts) ? clone(listed.attempts) : [];

      if (listed.status === 'refused') {
        const problem = ['not-updatable', 'not-found', 'network', 'unknown'].includes(listed.problem)
          ? listed.problem
          : 'unknown';
        result.status = problem;
        result.code = `version-list-${problem}`;
        result.reason = typeof listed.reason === 'string' && listed.reason ? listed.reason : problem;
        if (problem === 'not-updatable') result.officialEntry = OFFICIAL_MANAGEMENT_ENTRY;
        await attachNotes(result, manager, { language, bundle, installedVersion });
        return result;
      }

      if (typeof listed.installed === 'string' && listed.installed) {
        installedVersion = listed.installed;
        installedSource = 'pluginManager.listVersions';
      }
      result.installedVersion = installedVersion ?? null;
      result.installed.version = installedVersion ?? null;
      result.installed.source = installedSource;
      result.versions = Array.isArray(listed.versions) ? listed.versions.map((entry) => normalizeVersion(entry)) : [];
      result.omitted = Number.isInteger(listed.omitted) ? listed.omitted : null;
      result.status = 'listed';
      result.ok = true;
      result.code = null;
      result.reason = null;
      result.latestStable = pickLatestStable(result.versions);
      result.releaseNotes = releaseNotesFor({
        installedVersion,
        targetVersion: result.latestStable?.version ?? null,
        language,
        packageRoot,
        readFileSync,
      });

      const installedValid = typeof installedVersion === 'string' && semver.valid(installedVersion) !== null;
      result.prereleaseAvailable = installedValid && result.versions.some((entry) => (
        entry.prerelease && entry.version && semver.valid(entry.version) !== null
        && semver.gt(entry.version, installedVersion)
      ));
      result.updateAvailable = installedValid
        ? Boolean(result.latestStable && semver.gt(result.latestStable.version, installedVersion))
        : null;
      if (installedValid) {
        if (result.updateAvailable === true) result.upToDate = false;
        else if (semver.prerelease(installedVersion) === null) result.upToDate = true;
        else result.upToDate = null;
      }
      if (result.latestStable) {
        const incompatible = result.latestStable.incompatible;
        result.compatibility = {
          status: incompatible ? 'incompatible' : 'compatible',
          compatible: incompatible ? false : true,
          source: 'pluginManager.listVersions',
          incompatible: incompatible ?? null,
        };
      }

      if (result.status === 'listed') {
        if (!bundle) {
          result.blockedReason = 'bundle-info-unavailable';
        } else if (bundle.installed !== true) {
          result.updatable = false;
          result.blockedReason = 'not-installed';
        } else if (!installedValid) {
          result.blockedReason = 'installed-version-unknown';
        } else if (!result.latestStable) {
          result.updatable = false;
          result.blockedReason = 'no-newer-stable';
        } else if (!semver.gt(result.latestStable.version, installedVersion)) {
          result.updatable = false;
          result.blockedReason = 'not-newer';
        } else if (result.latestStable.bundle !== true) {
          result.updatable = false;
          result.blockedReason = 'target-not-bundle';
        } else if (result.latestStable.incompatible) {
          result.updatable = false;
          result.blockedReason = 'incompatible';
        } else if (bundle.update === 'git') {
          result.updatable = true;
          result.requiresSpec = true;
        } else {
          result.updatable = true;
        }
      }
      if (typeof manager.updateBundle !== 'function') {
        result.updatable = false;
        result.blockedReason = 'update-unavailable';
        result.officialEntry = OFFICIAL_MANAGEMENT_ENTRY;
      }

      await attachNotes(result, manager, { language, bundle, installedVersion });
      return result;
    } catch (error) {
      const failure = classifyFailure(error);
      return {
        ...baseResult({ name: displayName, checkedAt, language }),
        status: ['timeout', 'offline', 'network', 'aborted'].includes(failure.status) ? failure.status : 'unknown',
        code: 'update-check-failed',
        reason: failure.reason,
      };
    }
  }

  function previewFailure(base, status, code, extra = {}) {
    return { ...base, ok: false, status, code, ...extra };
  }

  async function previewUpdate(version, options = {}) {
    const opts = isRecord(options) ? options : {};
    const checkedAt = isoNow(now);
    const language = normalizedLanguage(opts.language);
    const base = {
      ok: false,
      name: displayName,
      checkedAt,
      language,
      status: 'unknown',
      code: null,
      reason: null,
      version: typeof version === 'string' ? version.trim() : null,
      from: null,
      to: null,
      updateMode: null,
      requiresSpec: false,
      bundle: null,
      targetVersion: null,
      compatibility: null,
      versions: [],
      registry: null,
      attempts: [],
      backup: {
        required: requireBackup,
        preflightConfigured: typeof preflight === 'function',
      },
      releaseNotes: emptyReleaseNotes(null),
      warnings: [],
      officialEntry: null,
      host: { service: 'pluginManager', available: false },
    };
    try {
      const resolved = resolveManager();
      if (!resolved.ok) return previewFailure(base, 'unsupported', resolved.code, {
        reason: resolved.reason, officialEntry: OFFICIAL_MANAGEMENT_ENTRY,
      });
      const manager = resolved.manager;
      if (typeof manager.updateBundle !== 'function') {
        return previewFailure(base, 'unsupported', 'plugin-manager-update-unavailable', {
          reason: 'pluginManager.updateBundle is unavailable', officialEntry: OFFICIAL_MANAGEMENT_ENTRY,
        });
      }
      base.host.available = true;
      if (typeof version !== 'string' || !version.trim()) {
        return previewFailure(base, 'invalid', 'version-required', { reason: 'An exact target version is required' });
      }
      const target = version.trim();
      base.version = target;
      base.to = target;
      if (semver.valid(target) !== target) {
        return previewFailure(base, 'invalid', 'exact-version-required', {
          reason: 'An exact version string is required; tags and ranges are not accepted',
        });
      }
      const bundleLookup = await readBundleInfo(manager);
      if (!bundleLookup.ok) {
        return previewFailure(base, bundleLookup.status === 'unsupported' ? 'unsupported' : bundleLookup.status,
          bundleLookup.code, {
            reason: bundleLookup.reason,
            officialEntry: bundleLookup.status === 'unsupported' ? OFFICIAL_MANAGEMENT_ENTRY : null,
          });
      }
      const bundle = bundleLookup.bundle;
      base.bundle = summarizeBundle(bundle);
      base.from = typeof bundle.version === 'string' ? bundle.version : null;
      if (bundle.installed !== true) {
        return previewFailure(base, 'not-installed', 'not-installed', {
          reason: 'Host says this bundle is not installed in the profile',
        });
      }
      if (!base.from || semver.valid(base.from) !== base.from) {
        return previewFailure(base, 'invalid', 'installed-version-unknown', {
          reason: 'Host did not return an exact installed version',
        });
      }
      if (!semver.gt(target, base.from)) {
        return previewFailure(base, 'invalid', 'target-not-newer', {
          reason: `Target ${target} is not newer than installed ${base.from}`,
        });
      }
      const mode = bundle.update === 'git' ? 'git' : 'registry';
      base.updateMode = mode;
      base.requiresSpec = mode === 'git';
      const targetSummary = normalizeVersion({
        version: target, tags: [], prerelease: semver.prerelease(target) !== null, bundle: true,
      });
      base.targetVersion = targetSummary;
      if (targetSummary.prerelease && opts.allowPrerelease !== true) {
        return previewFailure(base, 'blocked', 'prerelease-requires-opt-in', {
          reason: 'Target is a prerelease; pass allowPrerelease: true to confirm it explicitly',
        });
      }
      if (requireBackup && typeof preflight !== 'function') {
        base.warnings.push('backup-preflight-required-but-not-configured');
      }
      if (mode === 'git') {
        if (typeof opts.spec !== 'string' || !opts.spec.trim()) {
          return previewFailure(base, 'invalid', 'git-spec-required', {
            reason: 'Host requires the full-commit Git spec for a Git-installed bundle',
          });
        }
        base.compatibility = {
          status: 'unverified',
          compatible: null,
          source: 'pluginManager.updateBundle',
          incompatible: null,
        };
        base.warnings.push('git target availability and compatibility are verified by Host updateBundle');
        base.ok = true;
        base.status = 'preview';
        base.code = null;
        base.releaseNotes = releaseNotesFor({
          installedVersion: base.from,
          targetVersion: target,
          language,
          packageRoot,
          readFileSync,
        });
        return base;
      }
      if (typeof manager.listVersions !== 'function') {
        return previewFailure(base, 'unsupported', 'plugin-manager-incomplete', {
          reason: 'pluginManager.listVersions is unavailable',
          officialEntry: OFFICIAL_MANAGEMENT_ENTRY,
        });
      }
      const versionsCall = await callVersionList(
        manager, displayName, hostOptionsForVersions(opts), serviceTimeoutMs, opts.signal,
      );
      if (!versionsCall.ok) {
        const failure = classifyFailure(versionsCall.error, versionsCall);
        return previewFailure(base, failure.status, `version-list-${failure.status}`, { reason: failure.reason });
      }
      const listed = versionsCall.value;
      if (!isRecord(listed)) {
        return previewFailure(base, 'unknown', 'version-list-invalid', {
          reason: 'Host returned an unexpected version-list result',
        });
      }
      base.registry = listed.registry === null || typeof listed.registry === 'string' ? listed.registry : null;
      base.attempts = Array.isArray(listed.attempts) ? clone(listed.attempts) : [];
      if (listed.status === 'refused') {
        const problem = ['not-updatable', 'not-found', 'network', 'unknown'].includes(listed.problem)
          ? listed.problem
          : 'unknown';
        return previewFailure(base, problem, `version-list-${problem}`, {
          reason: typeof listed.reason === 'string' && listed.reason ? listed.reason : problem,
          officialEntry: problem === 'not-updatable' ? OFFICIAL_MANAGEMENT_ENTRY : null,
        });
      }
      if (listed.status !== 'listed') {
        return previewFailure(base, 'unknown', 'version-list-unexpected', {
          reason: 'Host returned an unexpected version-list status',
        });
      }
      const versions = Array.isArray(listed.versions) ? listed.versions.map((entry) => normalizeVersion(entry)) : [];
      base.versions = versions;
      const entry = versions.find((item) => item.version === target) ?? null;
      if (!entry) {
        return previewFailure(base, 'unavailable', 'version-not-listed', {
          reason: 'Host did not list this exact version as a newer published version',
        });
      }
      base.targetVersion = entry;
      if (entry.bundle !== true) {
        return previewFailure(base, 'blocked', 'target-not-bundle', {
          reason: 'Host says this version does not declare a bundle',
        });
      }
      if (entry.incompatible) {
        base.compatibility = {
          status: 'incompatible',
          compatible: false,
          source: 'pluginManager.listVersions',
          incompatible: entry.incompatible,
        };
        return previewFailure(base, 'blocked', 'incompatible', {
          reason: 'Host reports this version is incompatible with the running DSH',
        });
      }
      base.compatibility = {
        status: 'compatible',
        compatible: true,
        source: 'pluginManager.listVersions',
        incompatible: null,
      };
      if (entry.prerelease && opts.allowPrerelease !== true) {
        return previewFailure(base, 'blocked', 'prerelease-requires-opt-in', {
          reason: 'Target is a prerelease; pass allowPrerelease: true to confirm it explicitly',
        });
      }
      base.ok = true;
      base.status = 'preview';
      base.code = null;
      base.releaseNotes = releaseNotesFor({
        installedVersion: base.from,
        targetVersion: target,
        language,
        packageRoot,
        readFileSync,
      });
      return base;
    } catch (error) {
      const failure = classifyFailure(error);
      return previewFailure(base, ['timeout', 'offline', 'network', 'aborted'].includes(failure.status)
        ? failure.status : 'unknown', 'update-preview-failed', { reason: failure.reason });
    }
  }

  function updateFailure({
    preview, checkedAt, backup, status, code, reason = null, error = null, failureKind = null,
    hostValue = null, readback = null, officialEntry = null,
  }) {
    return {
      ok: false,
      name: displayName,
      checkedAt,
      status,
      code,
      reason,
      version: preview.to ?? preview.version ?? null,
      from: preview.from ?? null,
      to: preview.to ?? preview.version ?? null,
      step: null,
      changed: null,
      application: null,
      stage: null,
      restartRequired: false,
      restartReason: null,
      verified: false,
      failureKind,
      error,
      warnings: [...(preview.warnings ?? [])],
      releaseNotes: preview.releaseNotes ?? emptyReleaseNotes(null),
      backup,
      readback: readback ?? { status: 'not-attempted' },
      hostResult: hostValue,
      restore: null,
      officialEntry,
      updateMode: preview.updateMode ?? null,
      requiresSpec: preview.requiresSpec === true,
    };
  }

  async function updateUnsafe(version, options = {}) {
    const opts = isRecord(options) ? options : {};
    const checkedAt = isoNow(now);
    const preview = await previewUpdate(version, opts);
    const initialBackup = {
      required: requireBackup,
      preflightConfigured: typeof preflight === 'function',
      status: 'not-run',
      ok: null,
    };
    if (!preview.ok) {
      return updateFailure({
        preview, checkedAt, backup: initialBackup,
        status: preview.status, code: preview.code, reason: preview.reason,
        officialEntry: preview.officialEntry ?? null,
      });
    }
    const target = preview.to;
    const from = preview.from;
    const resolved = resolveManager();
    if (!resolved.ok) {
      return updateFailure({
        preview, checkedAt, backup: initialBackup, status: 'unsupported', code: resolved.code,
        reason: resolved.reason, officialEntry: OFFICIAL_MANAGEMENT_ENTRY,
      });
    }
    const manager = resolved.manager;
    if (typeof manager.updateBundle !== 'function') {
      return updateFailure({
        preview, checkedAt, backup: initialBackup, status: 'unsupported', code: 'plugin-manager-update-unavailable',
        reason: 'pluginManager.updateBundle is unavailable', officialEntry: OFFICIAL_MANAGEMENT_ENTRY,
      });
    }
    const hostOptions = hostOptionsForUpdate(opts);
    let backup = { ...initialBackup };
    if (typeof preflight === 'function') {
      try {
        const value = await preflight({
          name: displayName,
          from,
          to: target,
          version: target,
          updateMode: preview.updateMode,
          bundle: preview.bundle,
          options: clone(hostOptions),
          checkedAt,
        });
        const ok = isRecord(value) && value.ok === true && value.verified !== false;
        backup = {
          required: requireBackup,
          preflightConfigured: true,
          status: ok ? 'ok' : 'failed',
          ok,
          result: clone(value),
        };
        if (!ok) {
          return updateFailure({
            preview, checkedAt, backup, status: 'preflight-failed', code: 'backup-preflight-failed',
            reason: 'Pre-update backup callback did not report success; the update was not attempted',
            error: isRecord(value) ? clone(value) : null,
          });
        }
      } catch (error) {
        backup = {
          required: requireBackup,
          preflightConfigured: true,
          status: 'failed',
          ok: false,
          error: { message: messageOf(error), code: typeof error?.code === 'string' ? error.code : null },
        };
        return updateFailure({
          preview, checkedAt, backup, status: 'preflight-failed', code: 'backup-preflight-failed',
          reason: 'Pre-update backup callback threw; the update was not attempted',
          error: backup.error,
        });
      }
    } else if (requireBackup) {
      backup = { ...initialBackup, status: 'unavailable', ok: false, reason: 'preflight-not-configured' };
      return updateFailure({
        preview, checkedAt, backup, status: 'preflight-failed', code: 'backup-preflight-unavailable',
        reason: 'A successful pre-update backup is required, but no preflight callback is configured',
      });
    } else {
      backup = { ...initialBackup, status: 'skipped', ok: null, reason: 'backup-not-required-by-configuration' };
    }

    pendingReadback = {
      expectedVersion: target,
      from,
      reason: 'update-running',
      startedAt: checkedAt,
    };
    let hostValue;
    try {
      hostValue = await manager.updateBundle(displayName, target, hostOptions);
    } catch (error) {
      const failure = classifyFailure(error);
      pendingReadback = { ...pendingReadback, reason: 'result-unknown' };
      lastUpdate = {
        ok: false, status: 'unknown', code: 'update-result-unknown', name: displayName,
        from, to: target, failureKind: failure.status, at: isoNow(now),
      };
      return updateFailure({
        preview, checkedAt, backup, status: 'unknown', code: 'update-result-unknown',
        reason: 'Host updateBundle threw; the installed state is not confirmed',
        error: { message: failure.reason, code: typeof error?.code === 'string' ? error.code : null },
        failureKind: failure.status,
        readback: { status: 'not-verified', expectedVersion: target, reason: 'result-unknown' },
      });
    }
    if (!isRecord(hostValue) || !isRecord(hostValue.result)) {
      pendingReadback = { ...pendingReadback, reason: 'result-unknown' };
      lastUpdate = {
        ok: false, status: 'unknown', code: 'update-result-invalid', name: displayName,
        from, to: target, at: isoNow(now),
      };
      return updateFailure({
        preview, checkedAt, backup, status: 'unknown', code: 'update-result-invalid',
        reason: 'Host updateBundle returned an unexpected result; the installed state is not confirmed',
        hostValue: clone(hostValue),
        readback: { status: 'not-verified', expectedVersion: target, reason: 'result-invalid' },
      });
    }
    const change = hostValue.result;
    const application = typeof change.application === 'string' ? change.application : 'unknown';
    if (!['applied', 'restart-required', 'overridden', 'failed', 'cancelled'].includes(application)) {
      pendingReadback = { ...pendingReadback, reason: 'result-unknown' };
      return updateFailure({
        preview, checkedAt, backup, status: 'unknown', code: 'update-result-invalid-application',
        reason: 'Host updateBundle returned an unexpected application state; the installed state is not confirmed',
        hostValue: clone(hostValue),
        readback: { status: 'not-verified', expectedVersion: target, reason: 'result-invalid-application' },
      });
    }
    const restartRequired = application === 'restart-required';
    const applied = application === 'applied' || restartRequired;
    const resultFrom = typeof hostValue.from === 'string' ? hostValue.from : from;
    const resultTo = typeof hostValue.to === 'string' ? hostValue.to : target;
    let readback;
    if (applied && !restartRequired) {
      const verified = await readbackNow({ expectedVersion: resultTo });
      readback = verified;
      if (verified.status === 'matched') {
        pendingReadback = null;
      } else {
        pendingReadback = {
          expectedVersion: resultTo, from: resultFrom, reason: 'verification-incomplete', startedAt: checkedAt,
        };
      }
    } else if (restartRequired) {
      pendingReadback = {
        expectedVersion: resultTo, from: resultFrom, reason: 'restart-required', startedAt: checkedAt,
      };
      readback = {
        ok: false,
        status: 'pending-restart',
        expectedVersion: resultTo,
        installedVersion: null,
        matched: null,
        checkedAt: isoNow(now),
        reason: 'Host requires a restart before the new version can be read back',
      };
    } else {
      pendingReadback = null;
      readback = { ok: false, status: 'not-verified', expectedVersion: resultTo, installedVersion: null, matched: null };
    }
    const verified = readback.status === 'matched';
    const errors = change.error && isRecord(change.error) ? clone(change.error) : null;
    const result = {
      ok: applied,
      name: displayName,
      checkedAt,
      status: application,
      code: applied ? (restartRequired ? 'restart-required' : 'updated') : `update-${application}`,
      reason: applied ? null : (typeof change.error?.diagnostic === 'string' ? change.error.diagnostic : null),
      version: resultTo,
      from: resultFrom,
      to: resultTo,
      step: typeof hostValue.step === 'string' ? hostValue.step : null,
      changed: change.changed === true,
      application,
      stage: typeof change.stage === 'string' ? change.stage : null,
      restartRequired,
      restartReason: typeof change.restartReason === 'string' ? change.restartReason : null,
      verified,
      failureKind: null,
      error: errors,
      warnings: [
        ...(preview.warnings ?? []),
        ...(Array.isArray(change.warnings) ? change.warnings.filter((entry) => typeof entry === 'string') : []),
      ],
      releaseNotes: preview.releaseNotes ?? emptyReleaseNotes(null),
      backup,
      readback,
      hostResult: clone(hostValue),
      restore: hostValue.restore === undefined ? null : clone(hostValue.restore),
      officialEntry: null,
      updateMode: preview.updateMode ?? null,
      requiresSpec: preview.requiresSpec === true,
    };
    lastUpdate = {
      ok: result.ok,
      status: result.status,
      code: result.code,
      name: displayName,
      from: result.from,
      to: result.to,
      step: result.step,
      restartRequired,
      verified,
      failureKind: null,
      backup: { status: backup.status, ok: backup.ok, required: backup.required },
      at: isoNow(now),
    };
    return result;
  }

  async function update(version, options = {}) {
    try {
      return await updateUnsafe(version, options);
    } catch (error) {
      const failure = classifyFailure(error);
      const checkedAt = isoNow(now);
      return {
        ok: false,
        name: displayName,
        checkedAt,
        status: 'unknown',
        code: 'update-failed',
        reason: failure.reason,
        version: typeof version === 'string' ? version.trim() : null,
        from: null,
        to: typeof version === 'string' ? version.trim() : null,
        step: null,
        changed: null,
        application: null,
        stage: null,
        restartRequired: false,
        restartReason: null,
        verified: false,
        failureKind: failure.status,
        error: { message: failure.reason },
        warnings: [],
        releaseNotes: emptyReleaseNotes(null),
        backup: {
          required: requireBackup,
          preflightConfigured: typeof preflight === 'function',
          status: 'not-run',
          ok: null,
        },
        readback: pendingReadback
          ? { status: 'not-verified', expectedVersion: pendingReadback.expectedVersion, reason: pendingReadback.reason }
          : { status: 'not-attempted' },
        hostResult: null,
        restore: null,
        officialEntry: null,
        updateMode: null,
        requiresSpec: false,
      };
    }
  }

  async function readbackNow(input = {}) {
    const payload = isRecord(input) ? input : {};
    const checkedAt = isoNow(now);
    const expectedVersion = typeof payload.expectedVersion === 'string' && payload.expectedVersion.trim()
      ? payload.expectedVersion.trim()
      : (pendingReadback?.expectedVersion ?? null);
    const resolved = resolveManager();
    if (!resolved.ok) {
      const result = {
        ok: false,
        status: 'unsupported',
        code: resolved.code,
        reason: resolved.reason,
        expectedVersion,
        installedVersion: null,
        matched: null,
        checkedAt,
        pendingReadback: pendingReadback ? clone(pendingReadback) : null,
        officialEntry: OFFICIAL_MANAGEMENT_ENTRY,
        host: { service: 'pluginManager', available: false },
      };
      lastReadback = {
        status: result.status, code: result.code, expectedVersion, installedVersion: null,
        matched: null, at: checkedAt,
      };
      return result;
    }
    const manager = resolved.manager;
    if (typeof manager.listBundles !== 'function') {
      return {
        ok: false,
        status: 'unsupported',
        code: 'plugin-manager-incomplete',
        reason: 'pluginManager.listBundles is unavailable',
        expectedVersion,
        installedVersion: null,
        matched: null,
        checkedAt,
        pendingReadback: pendingReadback ? clone(pendingReadback) : null,
        officialEntry: OFFICIAL_MANAGEMENT_ENTRY,
        host: { service: 'pluginManager', available: true },
      };
    }
    const lookup = await readBundleInfo(manager);
    if (!lookup.ok) {
      const status = lookup.status === 'not-found' ? 'unavailable' : lookup.status;
      const result = {
        ok: false,
        status,
        code: lookup.code,
        reason: lookup.reason,
        expectedVersion,
        installedVersion: null,
        matched: null,
        checkedAt,
        pendingReadback: pendingReadback ? clone(pendingReadback) : null,
        officialEntry: lookup.status === 'unsupported' ? OFFICIAL_MANAGEMENT_ENTRY : null,
        host: { service: 'pluginManager', available: true },
      };
      lastReadback = {
        status: result.status, code: result.code, expectedVersion, installedVersion: null,
        matched: null, at: checkedAt,
      };
      return result;
    }
    const bundle = lookup.bundle;
    const installedVersion = typeof bundle.version === 'string' && bundle.version ? bundle.version : null;
    if (!installedVersion) {
      const result = {
        ok: false, status: 'unavailable', code: 'installed-version-unavailable',
        reason: 'Host did not return an installed version for this bundle',
        expectedVersion, installedVersion: null, matched: null, checkedAt,
        bundle: summarizeBundle(bundle), pendingReadback: pendingReadback ? clone(pendingReadback) : null,
        host: { service: 'pluginManager', available: true },
      };
      lastReadback = {
        status: result.status, code: result.code, expectedVersion, installedVersion: null, matched: null, at: checkedAt,
      };
      return result;
    }
    const matched = expectedVersion === null ? null : installedVersion === expectedVersion;
    const pendingBefore = pendingReadback ? clone(pendingReadback) : null;
    if (matched === true && pendingReadback?.expectedVersion === expectedVersion) pendingReadback = null;
    const reconciled = pendingBefore !== null && pendingReadback === null && matched === true;
    const result = {
      ok: expectedVersion === null ? true : matched,
      status: expectedVersion === null ? 'read' : (matched ? 'matched' : 'mismatch'),
      code: expectedVersion === null ? null : (matched ? null : 'version-mismatch'),
      reason: expectedVersion === null
        ? null
        : (matched ? null : `Installed version ${installedVersion} does not match expected ${expectedVersion}`),
      expectedVersion,
      installedVersion,
      matched,
      checkedAt,
      bundle: summarizeBundle(bundle),
      reconciled,
      pendingReadback: pendingReadback ? clone(pendingReadback) : null,
      host: { service: 'pluginManager', available: true },
    };
    lastReadback = {
      status: result.status, code: result.code, expectedVersion, installedVersion, matched, at: checkedAt,
    };
    return result;
  }

  async function readback(input = {}) {
    try {
      return await readbackNow(input);
    } catch (error) {
      const failure = classifyFailure(error);
      return {
        ok: false,
        status: ['timeout', 'offline', 'network', 'aborted'].includes(failure.status) ? failure.status : 'unknown',
        code: 'update-readback-failed',
        reason: failure.reason,
        checkedAt: isoNow(now),
        pendingReadback: pendingReadback ? clone(pendingReadback) : null,
      };
    }
  }

  function getStatus() {
    return {
      ok: true,
      name: displayName,
      at: isoNow(now),
      lastUpdate: lastUpdate ? clone(lastUpdate) : null,
      lastReadback: lastReadback ? clone(lastReadback) : null,
      pendingReadback: pendingReadback ? clone(pendingReadback) : null,
    };
  }

  return {
    name: displayName,
    check,
    previewUpdate,
    update,
    readback,
    getStatus,
    officialEntry: OFFICIAL_MANAGEMENT_ENTRY,
  };
}
