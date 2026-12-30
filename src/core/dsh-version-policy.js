/**
 * Soulheart 4.17 Q620/Q638/Q639 DSH version and maintenance policy.
 *
 * Pure functions only: callers inject records and a clock. A version accepted
 * by engines.dsh is NOT verified and NOT maintained; only an exact
 * verification record (stable, verified, with a date and evidence) can open a
 * maintenance slot. Pre-releases are tracked separately and never occupy a
 * stable slot. No calendar-based eviction happens without a newly verified
 * stable series.
 */
import semver from 'semver';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const DAY_MS = 24 * 60 * 60 * 1000;
const isoOrNull = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);

/** Semantic classification for one exact Host version. */
export function classifyDshVersion(version) {
  const text = typeof version === 'string' ? version.trim() : '';
  if (!text) return { ok: false, code: 'version-required', version: null };
  const parsed = semver.parse(text);
  if (!parsed) return { ok: false, code: 'invalid-version', version: text };
  return {
    ok: true,
    version: text,
    stable: parsed.prerelease.length === 0,
    prerelease: parsed.prerelease.length > 0,
    majorMinor: `${parsed.major}.${parsed.minor}`,
    seriesLabel: `${parsed.major}.${parsed.minor}.x`,
  };
}

/** Whether a declared range accepts the exact Host version. */
export function evaluateEnginesRange(enginesDsh, version) {
  if (typeof enginesDsh !== 'string' || !enginesDsh.trim()) {
    return { hasRequirement: false, accepted: null };
  }
  if (!semver.valid(version)) return { hasRequirement: true, accepted: false, reason: 'invalid-version' };
  return {
    hasRequirement: true,
    accepted: semver.satisfies(version, enginesDsh, { includePrerelease: true }),
  };
}

/**
 * Verified stable series only. A record counts only when verification is
 * exactly "verified", the version is stable and verifiedAt is a real date.
 * Dense patches inside one major.minor do not add a second series slot.
 */
export function groupVerifiedStableSeries(records, { asOfMs = null } = {}) {
  const map = new Map();
  const cutoff = Number.isFinite(asOfMs) ? asOfMs : null;
  for (const record of Array.isArray(records) ? records : []) {
    if (!isRecord(record) || record.verification !== 'verified') continue;
    const info = classifyDshVersion(record.version);
    if (!info.ok || !info.stable) continue;
    const at = typeof record.verifiedAt === 'string' ? Date.parse(record.verifiedAt) : Number.NaN;
    if (!Number.isFinite(at)) continue;
    // R1-03 Q620: a verification that happens after the evaluation clock is
    // not evidence yet. Never roll the window forward using future records.
    if (cutoff !== null && at > cutoff) continue;
    const current = map.get(info.majorMinor) ?? {
      series: info.majorMinor, label: info.seriesLabel, versions: [], acceptedAtMs: at,
    };
    if (!current.versions.includes(info.version)) current.versions.push(info.version);
    if (at < current.acceptedAtMs) current.acceptedAtMs = at;
    map.set(info.majorMinor, current);
  }
  return [...map.values()]
    .map((entry) => ({ ...entry, versions: [...entry.versions].sort((a, b) => semver.compare(a, b)) }))
    .sort((a, b) => a.acceptedAtMs - b.acceptedAtMs
      || semver.compare(a.versions[0], b.versions[0]));
}

/**
 * Evaluate the rolling maintenance window at a given clock.
 * A series leaves the window when newer verified stable series fill all slots;
 * it then keeps a transition period during which only severe compatibility,
 * data protection and migration issues are handled.
 */
export function evaluateMaintenanceWindow(records, {
  now = Date.now(), maxStableSeries = 2, transitionDays = 7,
} = {}) {
  const max = Number.isInteger(maxStableSeries) && maxStableSeries > 0 ? maxStableSeries : 2;
  const days = Number.isFinite(transitionDays) && transitionDays >= 0 ? transitionDays : 7;
  const transitionMs = days * DAY_MS;
  const series = groupVerifiedStableSeries(records, { asOfMs: now });
  const kept = series.slice(-max);
  const keptKeys = new Set(kept.map((entry) => entry.series));
  const transitions = [];
  const exited = [];
  for (let index = 0; index < series.length; index += 1) {
    const entry = series[index];
    if (keptKeys.has(entry.series)) continue;
    const anchor = series[index + max] ?? null;
    const exitAtMs = anchor ? anchor.acceptedAtMs : null;
    const transitionUntilMs = Number.isFinite(exitAtMs) ? exitAtMs + transitionMs : null;
    const expired = Number.isFinite(transitionUntilMs) ? now >= transitionUntilMs : false;
    const view = {
      series: entry.series, label: entry.label, versions: entry.versions,
      verifiedAt: isoOrNull(entry.acceptedAtMs),
      exitAt: isoOrNull(exitAtMs), transitionUntil: isoOrNull(transitionUntilMs), expired,
    };
    if (expired) exited.push(view); else transitions.push(view);
  }
  return {
    evaluatedAt: new Date(now).toISOString(),
    policy: { maxStableSeries: max, transitionDays: days, prereleaseSeparate: true },
    maintained: kept.map((entry) => ({
      series: entry.series, label: entry.label, versions: entry.versions, verifiedAt: isoOrNull(entry.acceptedAtMs),
    })),
    transitions,
    exited,
    verifiedStableSeriesCount: series.length,
    note: series.length === 0 ? 'no-verified-stable-series' : null,
  };
}

/** Maintenance status of one exact version against the evaluated window. */
export function maintenanceStatusForVersion(windowResult, version) {
  const info = classifyDshVersion(version);
  if (!info.ok) return { status: 'unknown', reason: 'invalid-version' };
  if (info.prerelease) {
    return { status: 'prerelease-reference', series: info.seriesLabel, reason: 'prerelease-is-observed-separately' };
  }
  if (!isRecord(windowResult)) return { status: 'unknown', reason: 'window-unavailable' };
  if ((windowResult.maintained ?? []).some((entry) => entry.series === info.majorMinor)) {
    return { status: 'maintained', series: info.seriesLabel };
  }
  const transition = (windowResult.transitions ?? []).find((entry) => entry.series === info.majorMinor);
  if (transition) {
    return { status: 'transition', series: info.seriesLabel, transitionUntil: transition.transitionUntil ?? null };
  }
  const exited = (windowResult.exited ?? []).find((entry) => entry.series === info.majorMinor);
  if (exited) return { status: 'out-of-window', series: info.seriesLabel, transitionUntil: exited.transitionUntil ?? null };
  return { status: 'unknown', series: info.seriesLabel, reason: 'series-not-verified' };
}
