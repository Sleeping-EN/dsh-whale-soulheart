/**
 * Soulheart 4.17 Q639/Q640 Host compatibility status.
 *
 * Read-only classification of a runtime observation plus the committed
 * compatibility matrix. It never probes the network, never treats an accepted
 * engines range as verification and never says "compatible" or "latest" when
 * the Host version is unknown.
 */
import {
  classifyDshVersion, evaluateEnginesRange, evaluateMaintenanceWindow, maintenanceStatusForVersion,
} from './dsh-version-policy.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isoNow = (now) => new Date(Number.isFinite(now) ? now : Date.now()).toISOString();

/**
 * R1-03 Q620: a record verified on Web/CLI must not verify an Electron
 * Desktop runtime (or the reverse) merely because OS and architecture match.
 */
function runtimeEnvironment(runtime) {
  return typeof runtime?.electron === 'string' && runtime.electron ? 'desktop' : 'web';
}
function recordEnvironment(kind) {
  if (typeof kind !== 'string' || !kind.trim()) return null;
  const normalized = kind.toLowerCase();
  if (normalized.includes('web') || normalized.includes('cli')) return 'web';
  if (normalized.includes('desktop')) return 'desktop';
  return null;
}

function nextStepFor({ verification, maintenance, detectedKnown, matrixAvailable }) {
  if (!detectedKnown) {
    return {
      code: 'detect-host-version',
      text: {
        zh: '无法读取 Host 版本，不能判定验证状态。请从 DSH 安装目录或 CLI 核对版本后重试。',
        en: 'The Host version cannot be read, so verification cannot be determined. Check the DSH installation or CLI and retry.',
      },
    };
  }
  if (!matrixAvailable) {
    return {
      code: 'restore-compatibility-metadata',
      text: {
        zh: '兼容矩阵源稿缺失或损坏，无法判定验证状态。请恢复安装包的 maintenance 目录；不要按 engines 匹配推断为已验证。',
        en: 'The compatibility matrix is missing or damaged, so verification cannot be determined. Restore the package maintenance directory; never infer verification from an engines match.',
      },
    };
  }
  if (verification === 'incompatible') {
    return {
      code: 'host-exemption-or-older-version',
      text: {
        zh: '此 Host 不在声明的 engines 范围内。旧宿主可由用户在 Host 侧选择兼容性豁免；插件不代开、不绕开限制。可继续使用历史版本或按迁移指引升级。',
        en: 'This Host is outside the declared engines range. For older Hosts the user may choose the Host-supported compatibility exemption; the plugin never enables or bypasses it. Keep an older release or follow the migration guidance.',
      },
    };
  }
  if (verification === 'pending') {
    return {
      code: 'isolated-verification-required',
      text: {
        zh: '此 Host 版本在声明范围内，但还没有当前版本的实测记录。请在隔离沙盒完成回归；在此之前保持数据不动，不宣称已验证。',
        en: 'This Host version is inside the declared range but has no recorded verification for this release yet. Run the isolated regression first; keep data untouched and do not claim verified status.',
      },
    };
  }
  if (verification === 'partial') {
    return {
      code: 'read-verification-limitations',
      text: {
        zh: '只有部分平台或环境完成实测，请查看限制；未验证的平台、Desktop 或长期运行不推断为通过。',
        en: 'Only some platforms or environments were verified; read the limitations. Untested platforms, Desktop and long-running use are not inferred as passing.',
      },
    };
  }
  if (verification === 'verified' && (maintenance === 'transition' || maintenance === 'out-of-window')) {
    return {
      code: maintenance === 'transition' ? 'transition-maintenance-only' : 'out-of-window-use-supported-release',
      text: maintenance === 'transition'
        ? { zh: '该宿主处于维护过渡期：只处理严重兼容、数据保护和迁移问题。', en: 'This Host is in the maintenance transition: only severe compatibility, data protection and migration issues are handled.' }
        : { zh: '该宿主已退出维护窗口：建议按矩阵升级或回退到受支持版本。', en: 'This Host has left the maintenance window: upgrade or roll back to a supported version from the matrix.' },
    };
  }
  return {
    code: 'none',
    text: {
      zh: '此精确版本与测试环境已有当前版本的实测记录；其它平台或长期运行不在推断范围内。',
      en: 'An exact verification record exists for this release in the recorded environment; other platforms and long-running use are not inferred.',
    },
  };
}

export function buildHostCompatibility({
  runtime = {}, packageVersion = null, enginesDsh = null, matrix = null, matrixError = null, now = Date.now(),
} = {}) {
  const version = typeof runtime?.dshVersion === 'string' && runtime.dshVersion ? runtime.dshVersion : null;
  const detected = {
    version,
    source: runtime?.dshVersionSource ?? null,
    known: version !== null,
  };
  const classification = version ? classifyDshVersion(version) : { ok: false, code: 'version-required' };
  const engines = {
    dsh: typeof enginesDsh === 'string' && enginesDsh ? enginesDsh : null,
    accepted: version ? evaluateEnginesRange(enginesDsh, version).accepted : null,
  };
  const matrixAvailable = isRecord(matrix) && Array.isArray(matrix.records);
  const records = matrixAvailable ? matrix.records : [];
  const windowResult = matrixAvailable
    ? evaluateMaintenanceWindow(records, {
      now,
      maxStableSeries: Number.isInteger(matrix.policy?.maxStableSeries) ? matrix.policy.maxStableSeries : 2,
      transitionDays: Number.isFinite(matrix.policy?.transitionDays) ? matrix.policy.transitionDays : 7,
    })
    : null;
  const maintenanceInfo = version
    ? maintenanceStatusForVersion(windowResult, version)
    : { status: 'unknown', reason: 'host-version-unknown' };

  let verification = 'unknown';
  let verificationReason = 'host-version-unknown';
  let testedOn = null;
  if (version && !classification.ok) {
    verificationReason = 'invalid-host-version';
  } else if (version && !matrixAvailable) {
    verificationReason = matrixError || 'metadata-unavailable';
  } else if (version) {
    const matching = records.filter((record) => isRecord(record)
      && classifyDshVersion(record.version).ok && record.version === version);
    const envMatching = matching.filter((record) => {
      const env = isRecord(record.verifiedOn) ? record.verifiedOn : null;
      if (!env) return false;
      if (typeof env.platform === 'string' && env.platform && env.platform !== runtime?.platform) return false;
      if (typeof env.arch === 'string' && env.arch && env.arch !== runtime?.arch) return false;
      // Fail closed when the recorded environment does not say whether it was
      // Desktop or Web/CLI: OS+arch alone never proves the other environment.
      if (recordEnvironment(env.kind) !== runtimeEnvironment(runtime)) return false;
      return true;
    });
    const forThisRelease = envMatching.filter((record) => Array.isArray(record.soulheartVersions)
      && typeof packageVersion === 'string' && record.soulheartVersions.includes(packageVersion));
    if (engines.accepted === false) {
      verification = 'incompatible';
      verificationReason = 'engines-declared-range';
    } else if (forThisRelease.some((record) => record.verification === 'verified')) {
      verification = 'verified';
      verificationReason = 'verified-record';
      const record = forThisRelease.find((item) => item.verification === 'verified');
      testedOn = {
        platform: record.verifiedOn?.platform ?? null, arch: record.verifiedOn?.arch ?? null,
        host: record.verifiedOn?.host ?? null, profile: record.verifiedOn?.profile ?? null,
        kind: record.verifiedOn?.kind ?? null, date: record.verifiedAt ?? null,
        soulheartVersions: [...record.soulheartVersions],
        evidence: Array.isArray(record.evidence) ? [...record.evidence] : [],
        limitations: Array.isArray(record.limitations) ? [...record.limitations] : [],
      };
    } else if (forThisRelease.some((record) => record.verification === 'partial')) {
      verification = 'partial';
      verificationReason = 'partial-record';
      const record = forThisRelease.find((item) => item.verification === 'partial');
      testedOn = {
        platform: record.verifiedOn?.platform ?? null, arch: record.verifiedOn?.arch ?? null,
        host: record.verifiedOn?.host ?? null, profile: record.verifiedOn?.profile ?? null,
        kind: record.verifiedOn?.kind ?? null, date: record.verifiedAt ?? null,
        soulheartVersions: [...record.soulheartVersions],
        evidence: Array.isArray(record.evidence) ? [...record.evidence] : [],
        limitations: Array.isArray(record.limitations) ? [...record.limitations] : [],
      };
    } else if (matching.some((record) => record.verification === 'incompatible')) {
      verification = 'incompatible';
      verificationReason = 'recorded-incompatible';
    } else if (matching.length > 0 && envMatching.length === 0) {
      verification = 'pending';
      verificationReason = 'environment-not-covered';
    } else {
      verification = 'pending';
      verificationReason = matching.length > 0 ? 'no-record-for-this-release' : 'no-record-for-this-host-version';
    }
  }

  return {
    ok: true,
    schemaVersion: 1,
    checkedAt: isoNow(now),
    detected,
    packageVersion: typeof packageVersion === 'string' ? packageVersion : null,
    engines,
    verification,
    verificationReason,
    maintenance: maintenanceInfo.status,
    maintenanceDetail: maintenanceInfo,
    verifiedStableSeriesCount: windowResult?.verifiedStableSeriesCount ?? 0,
    testedOn,
    matrix: {
      available: matrixAvailable,
      asOfDate: matrixAvailable && typeof matrix.asOfDate === 'string' ? matrix.asOfDate : null,
      error: matrixAvailable ? null : (matrixError || 'metadata-unavailable'),
      source: 'maintenance/dsh-compatibility-matrix.json',
    },
    window: windowResult,
    nextStep: nextStepFor({
      verification, maintenance: maintenanceInfo.status, detectedKnown: detected.known, matrixAvailable,
    }),
  };
}
