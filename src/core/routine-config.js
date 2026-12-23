/**
 * A2's independent routine configuration.
 *
 * This file is the only effective source for A's routine preview. It contains
 * no activation flag, no session binding and no scheduling authorization:
 * saving it is a configuration change only. The preview anchor/period below
 * are an illustrative grid for the preview, not the A3 activation anchor.
 */
import { buildRhythmPreview } from './rhythm-preview.js';
import {
  addLocalDays, buildWindows, formatLocalDateTime, isValidTimeZone, localDateOf, resolvePeriodicBoundary,
} from './rhythm-window.js';

export const ROUTINE_CONFIG_SCHEMA_VERSION = 1;
export const DEFAULT_ROUTINE_PREVIEW = Object.freeze({ intervalMinutes: 60, anchorLocalTime: '22:30' });
const MAX_DATE_MS = 8_640_000_000_000_000;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function validUtcMs(value) {
  return typeof value === 'number' && Number.isFinite(value) && Number.isSafeInteger(value)
    && Math.abs(value) <= MAX_DATE_MS;
}

/** Structural validation only; `buildRoutineForecast` validates a concrete date range. */
export function validateRoutineConfig(config) {
  if (!isRecord(config)) return { ok: false, code: 'invalid-routine-config' };
  if (config.schemaVersion !== ROUTINE_CONFIG_SCHEMA_VERSION) return { ok: false, code: 'routine-config-version-unsupported' };
  if (!isValidTimeZone(config.timeZone)) return { ok: false, code: 'invalid-timezone' };
  if (!validTime(config.sleepAt)) return { ok: false, code: 'invalid-sleep-time' };
  if (!validTime(config.wakeAt)) return { ok: false, code: 'invalid-wake-time' };
  if (config.sleepAt === config.wakeAt) return { ok: false, code: 'invalid-equal-sleep-wake' };
  if (!Array.isArray(config.overrides)) return { ok: false, code: 'invalid-routine-overrides' };
  const dates = new Set();
  for (const override of config.overrides) {
    if (!isRecord(override) || !validDate(override.windowStartDate)) return { ok: false, code: 'invalid-override-date' };
    if (dates.has(override.windowStartDate)) return { ok: false, code: 'duplicate-override-window' };
    dates.add(override.windowStartDate);
    if (!validUtcMs(override.startUtcMs) || !validUtcMs(override.endUtcMs) || override.endUtcMs <= override.startUtcMs) {
      return { ok: false, code: 'invalid-override-window' };
    }
    if (override.id !== undefined && (typeof override.id !== 'string' || override.id.length === 0)) {
      return { ok: false, code: 'invalid-override-id' };
    }
  }
  if (!isRecord(config.preview)) return { ok: false, code: 'invalid-routine-preview' };
  if (!Number.isInteger(config.preview.intervalMinutes) || config.preview.intervalMinutes < 1 || config.preview.intervalMinutes > 1440) {
    return { ok: false, code: 'invalid-preview-interval' };
  }
  if (!validTime(config.preview.anchorLocalTime)) return { ok: false, code: 'invalid-preview-anchor' };
  if (typeof config.updatedAt !== 'string' || !Number.isFinite(Date.parse(config.updatedAt))) {
    return { ok: false, code: 'invalid-updated-at' };
  }
  // Check every override against its neighbouring profile/override windows.
  // This is date-independent of the current 32-day forecast horizon, so a
  // future overlap cannot be saved and then silently become invalid later.
  for (const override of config.overrides) {
    let from = addLocalDays(override.windowStartDate, -1);
    const startDate = localDateOf(override.startUtcMs, config.timeZone);
    if (startDate !== null && startDate < from) from = addLocalDays(startDate, -1);
    let to = addLocalDays(override.windowStartDate, 1);
    const endDate = localDateOf(override.endUtcMs, config.timeZone);
    if (endDate !== null && endDate > to) to = endDate;
    const nearby = config.overrides.filter((item) => item.windowStartDate >= from && item.windowStartDate <= to);
    const built = buildWindows({ timeZone: config.timeZone, sleepAt: config.sleepAt, wakeAt: config.wakeAt }, nearby, from, to);
    if (!built.ok) return { ok: false, code: built.code };
  }
  return { ok: true };
}

export function routineProfile(config) {
  return { sleepAt: config.sleepAt, wakeAt: config.wakeAt, timeZone: config.timeZone };
}

export function overrideDisplayList(config) {
  return config.overrides
    .map((override) => ({
      id: override.id ?? null,
      windowStartDate: override.windowStartDate,
      startUtcMs: override.startUtcMs,
      endUtcMs: override.endUtcMs,
      startLocal: formatLocalDateTime(override.startUtcMs, config.timeZone, { seconds: true }),
      endLocal: formatLocalDateTime(override.endUtcMs, config.timeZone, { seconds: true }),
    }))
    .sort((left, right) => left.windowStartDate.localeCompare(right.windowStartDate));
}

/**
 * Build the read-only forecast used by both preview and Dashboard readback.
 * The preview anchor is resolved on the local date of config.updatedAt (the
 * preview's fixed starting reference), not on today's date, so a saved
 * forecast stays on the same UTC grid across midnight and after a restart.
 * It is explicitly only a preview grid and never an authorization grant.
 */
export function buildRoutineForecast(config, nowUtcMs) {
  const validated = validateRoutineConfig(config);
  if (!validated.ok) return validated;
  const localDate = localDateOf(nowUtcMs, config.timeZone);
  if (localDate === null) return { ok: false, code: 'invalid-now' };
  const referenceUtcMs = Date.parse(config.updatedAt);
  const referenceDate = localDateOf(referenceUtcMs, config.timeZone) ?? localDate;
  const anchor = resolvePeriodicBoundary(`${referenceDate}T${config.preview.anchorLocalTime}`, config.timeZone);
  if (!anchor.ok) return anchor;
  const base = buildRhythmPreview({
    profile: routineProfile(config),
    overrides: config.overrides,
    anchorUtcMs: anchor.utcMs,
    intervalMs: config.preview.intervalMinutes * 60_000,
    nowUtcMs,
  });
  return {
    ...base,
    localDate,
    referenceUtcMs,
    referenceLocalDateTime: formatLocalDateTime(referenceUtcMs, config.timeZone, { seconds: true }),
    anchorUtcMs: anchor.utcMs,
    anchorLocalTime: config.preview.anchorLocalTime,
    intervalMinutes: config.preview.intervalMinutes,
    timeZone: config.timeZone,
    overrides: overrideDisplayList(config),
    windows: base.windows ?? base.state?.windows ?? [],
    grantsSchedulingAuthority: false,
    heartbeatEnabled: false,
  };
}
