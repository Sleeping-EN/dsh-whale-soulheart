/**
 * 4.14.0 Q492/Q499 — finite contact-control phrases and equivalent forms.
 *
 * The parser is deliberately finite and anchored. It never guesses at a
 * broader natural-language request. Phrase and form paths both return the
 * same normalized action object (provenance is returned beside it, not inside
 * it), so a preview/apply path cannot drift between the two inputs.
 */
import {
  addLocalDays, formatLocalDateTime, formatUtcOffset, isValidTimeZone, localDateOf, offsetMinutesAt,
  resolvePeriodicBoundary,
} from './rhythm-window.js';

export const G_CONTACT_CONTROL_SCHEMA_VERSION = 1;
export const G_CONTACT_CONTROL_ACTIONS = Object.freeze([
  'temporary-pause', 'local-only', 'contact-stop-keep-learning-heartbeat', 'restore-settings',
]);

export const G_CONTACT_CONTROL_PHRASES = Object.freeze({
  'temporary-pause': Object.freeze(['今晚别主动找我', '今夜别主动找我', "don't contact me tonight"]),
  'local-only': Object.freeze(['只留本地提醒', '只保留本地提醒', 'local reminders only']),
  'contact-stop-keep-learning-heartbeat': Object.freeze([
    '停止联系，保留学习和心跳', '停止主动联系，保留学习和心跳', 'stop contact, keep learning and heartbeat',
  ]),
  'restore-settings': Object.freeze(['恢复之前的联系设置', 'restore previous contact settings']),
});

const MAX_FORM_PAUSE_MS = 31 * 24 * 60 * 60 * 1000;

function fail(code, detail = undefined) {
  return { ok: false, code, ...(detail === undefined ? {} : { detail }) };
}

function requireTimeZone(timeZone) {
  return typeof timeZone === 'string' && timeZone.trim() && isValidTimeZone(timeZone.trim()) ? timeZone.trim() : null;
}

function cleanPhraseInput(text) {
  if (typeof text !== 'string') return null;
  const value = text.trim().replace(/\s+/g, ' ');
  if (!value) return null;
  return value.replace(/[。.!！?？]+$/u, '').trim();
}

function pauseAction({ timeZone, expiresAtUtcMs, local, offsetMinutes }) {
  return {
    schemaVersion: G_CONTACT_CONTROL_SCHEMA_VERSION,
    action: 'temporary-pause',
    mode: 'immediate',
    requiresConfirmation: false,
    timeZone,
    expiresAtUtcMs,
    expiresAtLocal: local,
    utcOffset: formatUtcOffset(offsetMinutes),
    effects: {
      kind: 'contact-pause',
      pauseUntilUtcMs: expiresAtUtcMs,
      pauseUntilLocal: local,
      timeZone,
      appliesTo: 'non-task proactive contact in this contact policy',
      autoExpires: true,
      cancelsPendingContact: true,
      keepsLearningAndHeartbeat: true,
    },
  };
}

function nextLocalDayMidnight(nowUtcMs, timeZone) {
  if (!Number.isFinite(nowUtcMs)) return fail('invalid-now');
  const zone = requireTimeZone(timeZone);
  if (!zone) return fail('valid-time-zone-required');
  const date = localDateOf(nowUtcMs, zone);
  if (!date) return fail('invalid-local-date');
  const nextDate = addLocalDays(date, 1);
  const boundary = resolvePeriodicBoundary(`${nextDate}T00:00`, zone);
  if (!boundary?.ok) return fail('pause-boundary-unavailable', boundary?.code ?? 'invalid-local-time');
  const expire = boundary.utcMs;
  const offset = offsetMinutesAt(expire, zone);
  const local = formatLocalDateTime(expire, zone);
  if (!Number.isFinite(expire) || offset === null || !local) return fail('pause-boundary-unavailable');
  return { ok: true, expiresAtUtcMs: expire, local, offsetMinutes: offset };
}

function fixedAction(action) {
  if (action === 'local-only') {
    return {
      schemaVersion: G_CONTACT_CONTROL_SCHEMA_VERSION,
      action,
      mode: 'immediate',
      requiresConfirmation: false,
      effects: {
        kind: 'channel-restriction',
        channel: 'local-reminder-center',
        nativeEnabled: false,
        localRemindersRemain: true,
        cancelsPendingNative: true,
        oldChannelGrantsRestored: false,
      },
    };
  }
  if (action === 'contact-stop-keep-learning-heartbeat') {
    return {
      schemaVersion: G_CONTACT_CONTROL_SCHEMA_VERSION,
      action,
      mode: 'immediate',
      requiresConfirmation: false,
      effects: {
        kind: 'contact-stop',
        stopContact: true,
        cancelPendingContact: true,
        keepsLearning: true,
        keepsHeartbeat: true,
        oldAuthorizationRestored: false,
        oldChannelGrantsRestored: false,
      },
    };
  }
  if (action === 'restore-settings') {
    return {
      schemaVersion: G_CONTACT_CONTROL_SCHEMA_VERSION,
      action,
      mode: 'preview-confirm',
      requiresConfirmation: true,
      effects: {
        kind: 'restore-contact-settings',
        restore: 'settings-only',
        restoreAuthorization: false,
        restoreChannelGrants: false,
        requiresFreshConfirmation: true,
        keepsCurrentAuthorizationStatus: true,
      },
    };
  }
  return null;
}

/**
 * Parse one of the documented finite contact-control phrases.
 * Temporary-pause requires `timeZone` so the end instant is unambiguous.
 */
export function parseContactControl(text, { nowUtcMs = Date.now(), timeZone = null } = {}) {
  const cleaned = cleanPhraseInput(text);
  if (!cleaned) return fail('contact-control-empty');
  let action = null;
  for (const [name, phrases] of Object.entries(G_CONTACT_CONTROL_PHRASES)) {
    if (phrases.some((phrase) => phrase === cleaned || phrase.toLowerCase() === cleaned.toLowerCase())) {
      action = name;
      break;
    }
  }
  // A handful of equivalent Chinese inflections for tonight are finite, not
  // open-ended NLU: 今晚/今夜 + 别/不要/不用 + 主动找我.
  if (!action && /^(?:今晚|今夜)(?:别|不要|不用)(?:再)?主动找我$/u.test(cleaned)) action = 'temporary-pause';
  if (!action && /^(?:今晚|今夜)(?:别|不要|不用)(?:再)?联系我$/u.test(cleaned)) action = 'temporary-pause';
  if (!action && /^only\s+local\s+reminders?$/i.test(cleaned)) action = 'local-only';
  if (!action) return fail('contact-control-not-understood');

  if (action === 'temporary-pause') {
    const boundary = nextLocalDayMidnight(nowUtcMs, timeZone);
    if (!boundary.ok) return boundary;
    return {
      ok: true,
      matchedPhrase: cleaned,
      action: pauseAction({
        timeZone: requireTimeZone(timeZone), expiresAtUtcMs: boundary.expiresAtUtcMs,
        local: boundary.local, offsetMinutes: boundary.offsetMinutes,
      }),
    };
  }
  const normalized = fixedAction(action);
  if (!normalized) return fail('contact-control-not-understood');
  return { ok: true, matchedPhrase: cleaned, action: normalized };
}

/**
 * Form equivalent. `{ action:'temporary-pause', until:'next-local-day',
 * timeZone }` produces the exact same normalized action as the phrase path
 * (when given the same now/time zone). A finite explicit `untilUtcMs` is
 * also supported for a future date/time control, bounded to 31 days.
 */
export function normalizeContactControlForm(input, { nowUtcMs = Date.now() } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fail('invalid-contact-control-form');
  const actionName = input.action ?? input.type;
  if (!G_CONTACT_CONTROL_ACTIONS.includes(actionName)) return fail('unknown-contact-control-action');
  if (actionName === 'temporary-pause') {
    const timeZone = requireTimeZone(input.timeZone);
    if (!timeZone) return fail('valid-time-zone-required');
    const explicitUntil = Number.isFinite(input.untilUtcMs)
      && (input.until === undefined || input.until === 'explicit');
    const until = explicitUntil ? 'explicit' : (input.until ?? input.mode ?? 'next-local-day');
    let pause;
    if (until === 'next-local-day') {
      pause = nextLocalDayMidnight(nowUtcMs, timeZone);
      if (!pause.ok) return pause;
    } else if (until === 'explicit') {
      if (!Number.isFinite(input.untilUtcMs) || !Number.isFinite(nowUtcMs)) return fail('invalid-pause-until');
      if (input.untilUtcMs <= nowUtcMs) return fail('pause-until-not-in-future');
      if (input.untilUtcMs > nowUtcMs + MAX_FORM_PAUSE_MS) return fail('pause-until-too-far');
      const offset = offsetMinutesAt(input.untilUtcMs, timeZone);
      const local = formatLocalDateTime(input.untilUtcMs, timeZone);
      if (offset === null || !local) return fail('invalid-pause-until');
      pause = { ok: true, expiresAtUtcMs: input.untilUtcMs, local, offsetMinutes: offset };
    } else {
      return fail('invalid-pause-until');
    }
    return {
      ok: true,
      action: pauseAction({
        timeZone, expiresAtUtcMs: pause.expiresAtUtcMs, local: pause.local, offsetMinutes: pause.offsetMinutes,
      }),
    };
  }
  const normalized = fixedAction(actionName);
  if (!normalized) return fail('unknown-contact-control-action');
  return { ok: true, action: normalized };
}
