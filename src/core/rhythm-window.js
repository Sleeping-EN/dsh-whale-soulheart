/**
 * A1 — pure routine-window and next-heartbeat calculations.
 *
 * This module intentionally has no file, host, model, network or clock access:
 * every instant is supplied by the caller. All boundaries are epoch ms; local
 * forms are `YYYY-MM-DDTHH:mm` in the supplied IANA time zone.
 */
const MS_MINUTE = 60_000;
const MS_HOUR = 60 * MS_MINUTE;
const MS_DAY = 24 * MS_HOUR;
export const RHYTHM_SEARCH_LOCAL_DAYS = 32;
const MAX_WINDOW_RANGE_DAYS = 370;
const MAX_SEARCH_JUMP_GUARD = 10_000;

const formatterCache = new Map();

function formatterFor(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.length === 0) return null;
  if (formatterCache.has(timeZone)) return formatterCache.get(timeZone);
  let formatter = null;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formatter.formatToParts(new Date(0));
  } catch {
    formatter = null;
  }
  formatterCache.set(timeZone, formatter);
  return formatter;
}

export function isValidTimeZone(timeZone) {
  return formatterFor(timeZone) !== null;
}

function fail(code, details = {}) {
  return { ok: false, code, ...details };
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function partsAt(utcMs, timeZone) {
  const formatter = formatterFor(timeZone);
  if (!formatter) return null;
  const values = {};
  for (const part of formatter.formatToParts(new Date(utcMs))) {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  return {
    year: values.year, month: values.month, day: values.day,
    hour: values.hour, minute: values.minute, second: values.second,
  };
}

/** Local calendar date (`YYYY-MM-DD`) for an instant in a time zone. */
export function localDateOf(utcMs, timeZone) {
  const p = partsAt(utcMs, timeZone);
  if (!p) return null;
  return `${String(p.year).padStart(4, '0')}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** Local date-time string for an instant (seconds are omitted when zero). */
export function formatLocalDateTime(utcMs, timeZone, { seconds = false } = {}) {
  const p = partsAt(utcMs, timeZone);
  if (!p) return null;
  const base = `${String(p.year).padStart(4, '0')}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`;
  return seconds || p.second !== 0 ? `${base}:${pad2(p.second)}` : base;
}

/** Offset in minutes east of UTC at an instant (for example +480 for Shanghai). */
export function offsetMinutesAt(utcMs, timeZone) {
  const p = partsAt(utcMs, timeZone);
  if (!p) return null;
  const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((localAsUtc - (Math.floor(utcMs / 1000) * 1000)) / MS_MINUTE);
}

/** Display label such as UTC+08:00 or UTC-04:30. */
export function formatUtcOffset(minutes) {
  const rounded = Math.round(minutes);
  const sign = rounded >= 0 ? '+' : '-';
  const absolute = Math.abs(rounded);
  return `UTC${sign}${pad2(Math.floor(absolute / 60))}:${pad2(absolute % 60)}`;
}

function validDateParts(year, month, day) {
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  return validDateParts(year, month, day) ? { year, month, day, date: value } : null;
}

export function addLocalDays(date, days) {
  const parsed = parseDate(date);
  if (!parsed) return null;
  const dateValue = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day) + days * MS_DAY);
  return `${String(dateValue.getUTCFullYear()).padStart(4, '0')}-${pad2(dateValue.getUTCMonth() + 1)}-${pad2(dateValue.getUTCDate())}`;
}

function parseClock(value) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):([0-5]\d)$/.test(value)) return null;
  const [hour, minute] = value.split(':').map(Number);
  return { hour, minute, text: value, minutes: hour * 60 + minute };
}

function parseLocalDateTime(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const date = parseDate(match[1]);
  if (!date) return null;
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  if (hour > 23 || minute > 59) return null;
  return {
    date: match[1], hour, minute, second: 0,
    text: `${match[1]}T${pad2(hour)}:${pad2(minute)}`,
  };
}

function sameLocalParts(parts, target) {
  return parts !== null
    && parts.year === target.year && parts.month === target.month && parts.day === target.day
    && parts.hour === target.hour && parts.minute === target.minute && parts.second === target.second;
}

function offsetMsAtWholeSecond(utcMs, timeZone) {
  const p = partsAt(utcMs, timeZone);
  if (!p) return null;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(utcMs / 1000) * 1000;
}

/**
 * Classify a local date-time in an IANA zone.
 * Candidate order is ascending UTC; a gap has zero candidates and an ambiguous
 * local time has two. The caller decides how to disambiguate an explicit time.
 */
export function localToUtcCandidates(timeZone, localDateTime) {
  if (!isValidTimeZone(timeZone)) return fail('invalid-timezone');
  const local = parseLocalDateTime(localDateTime);
  if (!local) return fail('invalid-local-time');
  const date = parseDate(local.date);
  const nominal = Date.UTC(date.year, date.month - 1, date.day, local.hour, local.minute, 0);
  const candidateOffsets = new Set();
  for (const delta of [-48 * MS_HOUR, -24 * MS_HOUR, -6 * MS_HOUR, 0, 6 * MS_HOUR, 24 * MS_HOUR, 48 * MS_HOUR]) {
    const offset = offsetMsAtWholeSecond(nominal + delta, timeZone);
    if (offset !== null) candidateOffsets.add(offset);
  }
  const candidates = new Set();
  for (const offset of candidateOffsets) {
    const candidate = nominal - offset;
    const parts = partsAt(candidate, timeZone);
    if (sameLocalParts(parts, { year: date.year, month: date.month, day: date.day, hour: local.hour, minute: local.minute, second: 0 })) {
      candidates.add(candidate);
    }
  }
  const ordered = [...candidates].sort((left, right) => left - right);
  const candidateDetails = ordered.map((utcMs) => ({
    utcMs,
    localDateTime: formatLocalDateTime(utcMs, timeZone, { seconds: false }),
    offsetMinutes: offsetMinutesAt(utcMs, timeZone),
  }));
  return {
    ok: true,
    localDateTime: local.text, date: local.date, timeZone,
    kind: ordered.length === 0 ? 'gap' : ordered.length === 1 ? 'unique' : 'ambiguous',
    candidates: ordered,
    candidateDetails,
  };
}

/**
 * Resolve a wall-clock boundary for a repeating routine.
 * Gap → first existing local minute on the same date; ambiguous → earlier UTC.
 */
export function resolvePeriodicBoundary(localDateTime, timeZone) {
  const local = parseLocalDateTime(localDateTime);
  if (!local) return fail('invalid-local-time');
  const initial = localToUtcCandidates(timeZone, local.text);
  if (!initial.ok) return initial;
  if (initial.kind === 'unique' || initial.kind === 'ambiguous') {
    return {
      ok: true, kind: initial.kind, utcMs: initial.candidates[0], candidates: initial.candidates,
      requestedLocal: local.text, actualLocal: formatLocalDateTime(initial.candidates[0], timeZone),
      requestedDate: local.date, actualDate: localDateOf(initial.candidates[0], timeZone), shiftedMinutes: 0,
      chosen: initial.kind === 'ambiguous' ? 'earlier' : null,
    };
  }
  const requestedMinutes = local.hour * 60 + local.minute;
  for (let minutes = requestedMinutes + 1; minutes < 24 * 60; minutes += 1) {
    const candidateLocal = `${local.date}T${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
    const result = localToUtcCandidates(timeZone, candidateLocal);
    if (!result.ok) return result;
    if (result.kind === 'gap') continue;
    return {
      ok: true, kind: 'gap-shifted', utcMs: result.candidates[0], candidates: result.candidates,
      requestedLocal: local.text, actualLocal: candidateLocal, requestedDate: local.date,
      actualDate: candidateLocal.slice(0, 10), shiftedMinutes: minutes - requestedMinutes,
      chosen: result.kind === 'ambiguous' ? 'earlier' : null,
    };
  }
  return fail('gap-no-existing-time-same-date', { requestedLocal: local.text, timeZone });
}

function validateProfile(profile) {
  if (profile === null || typeof profile !== 'object' || Array.isArray(profile)) return fail('invalid-profile');
  if (!isValidTimeZone(profile.timeZone)) return fail('invalid-timezone');
  const sleep = parseClock(profile.sleepAt);
  const wake = parseClock(profile.wakeAt);
  if (!sleep) return fail('invalid-sleep-time', { field: 'sleepAt' });
  if (!wake) return fail('invalid-wake-time', { field: 'wakeAt' });
  if (sleep.minutes === wake.minutes) return fail('invalid-equal-sleep-wake', { sleepAt: sleep.text, wakeAt: wake.text });
  return {
    ok: true, sleepAt: sleep.text, wakeAt: wake.text, timeZone: profile.timeZone,
    sleepMinutes: sleep.minutes, wakeMinutes: wake.minutes, crossDay: wake.minutes < sleep.minutes,
  };
}

function validUtcMs(value) {
  return typeof value === 'number' && Number.isFinite(value) && Number.isSafeInteger(value)
    && Math.abs(value) <= 8_640_000_000_000_000;
}

function windowSort(left, right) {
  return left.startUtcMs - right.startUtcMs;
}

/**
 * Build effective sleep windows for a local-date range (inclusive).
 * Overrides replace the profile window identified by `windowStartDate`; they
 * carry absolute start/end instants selected by the caller (no hidden DST guess).
 */
export function buildWindows(profile, overrides = [], rangeStartDate, rangeEndDate) {
  const normalized = validateProfile(profile);
  if (!normalized.ok) return normalized;
  const start = parseDate(rangeStartDate);
  const end = parseDate(rangeEndDate);
  if (!start || !end) return fail('invalid-date-range');
  const startNumber = Date.UTC(start.year, start.month - 1, start.day);
  const endNumber = Date.UTC(end.year, end.month - 1, end.day);
  if (endNumber < startNumber) return fail('invalid-date-range');
  if (Math.floor((endNumber - startNumber) / MS_DAY) + 1 > MAX_WINDOW_RANGE_DAYS) return fail('window-range-too-large');
  if (!Array.isArray(overrides)) return fail('invalid-overrides');

  const overrideByDate = new Map();
  for (const override of overrides) {
    if (override === null || typeof override !== 'object' || Array.isArray(override)) return fail('invalid-overrides');
    if (!parseDate(override.windowStartDate)) return fail('invalid-override-date', { windowStartDate: override.windowStartDate });
    if (!validUtcMs(override.startUtcMs) || !validUtcMs(override.endUtcMs) || override.endUtcMs <= override.startUtcMs) {
      return fail('invalid-override-window', { windowStartDate: override.windowStartDate });
    }
    if (overrideByDate.has(override.windowStartDate)) return fail('duplicate-override-window', { windowStartDate: override.windowStartDate });
    overrideByDate.set(override.windowStartDate, override);
  }

  const windows = [];
  for (let offset = 0; startNumber + offset * MS_DAY <= endNumber; offset += 1) {
    const windowStartDate = addLocalDays(start.date, offset);
    const endDate = normalized.crossDay ? addLocalDays(windowStartDate, 1) : windowStartDate;
    const requestedStartLocal = `${windowStartDate}T${normalized.sleepAt}`;
    const requestedEndLocal = `${endDate}T${normalized.wakeAt}`;
    const startBoundary = resolvePeriodicBoundary(requestedStartLocal, normalized.timeZone);
    const endBoundary = resolvePeriodicBoundary(requestedEndLocal, normalized.timeZone);
    const startOk = startBoundary.ok;
    const endOk = endBoundary.ok;
    const startUtcMs = startOk ? startBoundary.utcMs : null;
    const endUtcMs = endOk ? endBoundary.utcMs : null;
    const valid = Boolean(startOk && endOk && endUtcMs > startUtcMs);
    let window = {
      id: `profile:${windowStartDate}`,
      windowStartDate,
      source: 'profile',
      timeZone: normalized.timeZone,
      startUtcMs, endUtcMs,
      startLocal: startOk ? startBoundary.actualLocal : null,
      endLocal: endOk ? endBoundary.actualLocal : null,
      requestedStartLocal, requestedEndLocal,
      startKind: startOk ? startBoundary.kind : 'error',
      endKind: endOk ? endBoundary.kind : 'error',
      startShifted: Boolean(startOk && startBoundary.kind === 'gap-shifted'),
      endShifted: Boolean(endOk && endBoundary.kind === 'gap-shifted'),
      startShiftedMinutes: startOk ? startBoundary.shiftedMinutes : null,
      endShiftedMinutes: endOk ? endBoundary.shiftedMinutes : null,
      valid,
    };
    if (!valid) {
      window = {
        ...window, valid: false,
        code: startOk && endOk && startUtcMs === endUtcMs ? 'window-length-zero-after-dst-shift' : 'invalid-sleep-window',
      };
    }
    const override = overrideByDate.get(windowStartDate);
    if (override) {
      window = {
        id: typeof override.id === 'string' && override.id.length > 0 ? override.id : `override:${windowStartDate}`,
        windowStartDate, source: 'override', timeZone: normalized.timeZone,
        startUtcMs: override.startUtcMs, endUtcMs: override.endUtcMs,
        startLocal: formatLocalDateTime(override.startUtcMs, normalized.timeZone),
        endLocal: formatLocalDateTime(override.endUtcMs, normalized.timeZone),
        requestedStartLocal: window.requestedStartLocal, requestedEndLocal: window.requestedEndLocal,
        startKind: 'explicit', endKind: 'explicit', startShifted: false, endShifted: false,
        startShiftedMinutes: null, endShiftedMinutes: null, valid: true,
      };
    }
    windows.push(window);
  }

  windows.sort(windowSort);
  for (let index = 1; index < windows.length; index += 1) {
    const previous = windows[index - 1];
    const current = windows[index];
    if (previous.valid && current.valid && current.startUtcMs < previous.endUtcMs) {
      return fail('windows-overlap', {
        windows: [previous.windowStartDate, current.windowStartDate],
        previousEndUtcMs: previous.endUtcMs, currentStartUtcMs: current.startUtcMs,
      });
    }
  }
  const invalid = windows.filter((window) => !window.valid);
  const issues = invalid.map((window) => ({ code: window.code, windowStartDate: window.windowStartDate }));
  return {
    ok: true, timeZone: normalized.timeZone, sleepAt: normalized.sleepAt, wakeAt: normalized.wakeAt,
    crossDay: normalized.crossDay, range: { startDate: rangeStartDate, endDate: rangeEndDate },
    windows, issues, invalidWindows: invalid,
  };
}

/**
 * The caller-supplied `now` is the only clock. The phase is a *planned* sleep
 * window, not proof that the user is actually asleep.
 */
export function resolveAt(profile, overrides, nowUtcMs) {
  if (!validUtcMs(nowUtcMs)) return fail('invalid-now');
  const normalized = validateProfile(profile);
  if (!normalized.ok) return normalized;
  const today = localDateOf(nowUtcMs, normalized.timeZone);
  const built = buildWindows(profile, overrides, addLocalDays(today, -1), addLocalDays(today, 2));
  if (!built.ok) return built;
  const invalidToday = built.windows.find((window) => window.windowStartDate === today && !window.valid);
  const localDateTime = formatLocalDateTime(nowUtcMs, normalized.timeZone, { seconds: true });
  if (invalidToday) {
    return fail('invalid-sleep-window', { window: invalidToday, timeZone: normalized.timeZone, localDateTime, nowUtcMs });
  }
  const currentWindow = built.windows.find((window) => window.valid && nowUtcMs >= window.startUtcMs && nowUtcMs < window.endUtcMs) ?? null;
  let nextBoundary = null;
  if (currentWindow) {
    // [start, end) windows can abut without overlapping. At the boundary the
    // user is still continuously inside planned quiet time, so follow the chain
    // to the first instant that actually becomes awake. A real gap (even one
    // minute) does not match this identity comparison and ends here.
    let lastWindow = currentWindow;
    for (let step = 0; step < built.windows.length; step += 1) {
      const adjacent = built.windows.find((window) => window.valid && window.startUtcMs === lastWindow.endUtcMs);
      if (!adjacent) break;
      lastWindow = adjacent;
    }
    nextBoundary = {
      atUtcMs: lastWindow.endUtcMs,
      localDateTime: formatLocalDateTime(lastWindow.endUtcMs, normalized.timeZone, { seconds: true }),
      toPhase: 'awake',
    };
  } else {
    const nextWindow = built.windows.find((window) => window.valid && window.startUtcMs > nowUtcMs);
    if (nextWindow) {
      nextBoundary = {
        atUtcMs: nextWindow.startUtcMs,
        localDateTime: formatLocalDateTime(nextWindow.startUtcMs, normalized.timeZone, { seconds: true }),
        toPhase: 'sleep-window',
      };
    }
  }
  // Do not silently jump over an upcoming invalid window and present a later,
  // valid boundary as if it were the next one.
  if (!currentWindow) {
    const nextInvalid = built.windows.find((window) => !window.valid && window.startUtcMs > nowUtcMs);
    if (nextInvalid && (!nextBoundary || nextInvalid.startUtcMs < nextBoundary.atUtcMs)) {
      return fail('invalid-sleep-window', { window: nextInvalid, timeZone: normalized.timeZone, localDateTime, nowUtcMs });
    }
  }
  return {
    ok: true, nowUtcMs, timeZone: normalized.timeZone, localDateTime, localDate: today,
    offsetMinutes: offsetMinutesAt(nowUtcMs, normalized.timeZone),
    sleepAt: normalized.sleepAt, wakeAt: normalized.wakeAt, crossDay: normalized.crossDay,
    phase: currentWindow ? 'sleep-window' : 'awake', plannedOnly: true,
    currentWindow, nextBoundary, windows: built.windows,
  };
}

function searchLimited(details) {
  return fail('search-limited', {
    ...details,
    search: { localDays: details.searchedLocalDays, startDate: details.startDate, lastDate: details.lastDate, limited: true },
  });
}

/**
 * Next candidate on the original anchor grid, strictly later than `now`.
 * Candidates inside planned sleep windows are skipped without catch-up.
 * Search covers at most 32 local calendar dates starting with now's local date.
 */
export function nextHeartbeatAfter({
  anchorUtcMs, intervalMs, nowUtcMs, profile, overrides = [],
  searchLocalDays = RHYTHM_SEARCH_LOCAL_DAYS, sleepPolicy = 'skip',
} = {}) {
  if (!validUtcMs(anchorUtcMs) || !validUtcMs(nowUtcMs)) return fail('invalid-clock');
  if (!validUtcMs(intervalMs) || intervalMs <= 0) return fail('invalid-interval');
  if (!Number.isInteger(searchLocalDays) || searchLocalDays < 1 || searchLocalDays > RHYTHM_SEARCH_LOCAL_DAYS) return fail('invalid-search-days');
  if (sleepPolicy !== 'skip') return fail('unsupported-sleep-policy');
  const normalized = validateProfile(profile);
  if (!normalized.ok) return normalized;
  const startDate = localDateOf(nowUtcMs, normalized.timeZone);
  const lastDate = addLocalDays(startDate, searchLocalDays - 1);
  const built = buildWindows(profile, overrides, addLocalDays(startDate, -1), addLocalDays(lastDate, 1));
  if (!built.ok) return built;
  const invalidByDate = new Map();
  for (const window of built.windows) {
    if (!window.valid) invalidByDate.set(window.windowStartDate, window);
  }
  const windows = built.windows.filter((window) => window.valid);

  let candidateIndex = anchorUtcMs > nowUtcMs
    ? 0
    : Math.floor((nowUtcMs - anchorUtcMs) / intervalMs) + 1;
  let skippedCount = 0;
  for (let guard = 0; guard < MAX_SEARCH_JUMP_GUARD; guard += 1) {
    const candidate = anchorUtcMs + candidateIndex * intervalMs;
    if (!Number.isSafeInteger(candidate)) {
      return searchLimited({ reason: 'iteration-limit', searchedLocalDays: searchLocalDays, skippedCount, startDate, lastDate });
    }
    const candidateDate = localDateOf(candidate, normalized.timeZone);
    if (candidateDate > lastDate) {
      return searchLimited({ reason: 'local-day-limit', searchedLocalDays: searchLocalDays, skippedCount, startDate, lastDate });
    }
    const invalid = invalidByDate.get(candidateDate);
    if (invalid && candidate >= invalid.startUtcMs) {
      return fail('invalid-sleep-window', { window: invalid, candidateUtcMs: candidate, skippedCount });
    }
    const containing = windows.find((window) => candidate >= window.startUtcMs && candidate < window.endUtcMs);
    if (containing) {
      const nextIndex = Math.ceil((containing.endUtcMs - anchorUtcMs) / intervalMs);
      const jumpedTo = Math.max(candidateIndex + 1, nextIndex);
      skippedCount += jumpedTo - candidateIndex;
      candidateIndex = jumpedTo;
      continue;
    }
    return {
      ok: true, atUtcMs: candidate, atLocal: formatLocalDateTime(candidate, normalized.timeZone, { seconds: true }),
      atLocalDate: candidateDate, timeZone: normalized.timeZone,
      anchorUtcMs, intervalMs, nowUtcMs,
      skippedCount, reason: skippedCount > 0 ? 'sleep-window-skip' : 'next-cycle',
      catchUp: false, strictAfterNow: candidate > nowUtcMs,
      search: { localDays: searchLocalDays, startDate, lastDate, limited: false },
    };
  }
  return searchLimited({ reason: 'iteration-limit', searchedLocalDays: searchLocalDays, skippedCount, startDate, lastDate });
}
