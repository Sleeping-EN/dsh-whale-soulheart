/**
 * Small, deterministic natural-language front door for A2's shared preview.
 * It extracts only routine facts (sleep/wake or a tonight override); it does
 * not approve, save, schedule or call any host service.
 */
import { isValidTimeZone, localDateOf } from './rhythm-window.js';

function fail(code, extra = {}) {
  return { ok: false, code, ...extra };
}

function addDays(date, days) {
  const [year, month, day] = date.split('-').map(Number);
  const value = new Date(Date.UTC(year, month - 1, day) + days * 86_400_000);
  return `${String(value.getUTCFullYear()).padStart(4, '0')}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function hourForPeriod(rawHour, period) {
  if (!period) return rawHour;
  if (/下午|傍晚/.test(period)) return rawHour === 12 ? 12 : (rawHour < 12 ? rawHour + 12 : rawHour);
  if (/晚上|夜里|夜间/.test(period)) return rawHour === 12 ? 0 : (rawHour < 12 ? rawHour + 12 : rawHour);
  if (/中午/.test(period)) return rawHour < 11 ? rawHour + 12 : rawHour;
  if (/凌晨|早上|早晨|清晨|上午/.test(period)) return rawHour === 12 ? 0 : rawHour;
  return rawHour;
}

const TIME_PATTERN = /(凌晨|清晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里|夜间)?\s*(\d{1,2})\s*(?:点|时)(?:\s*(半)|\s*(\d{1,2})\s*分)?/g;

function extractTimes(segment) {
  const tokens = [];
  TIME_PATTERN.lastIndex = 0;
  let match;
  while ((match = TIME_PATTERN.exec(segment)) !== null) {
    const rawHour = Number(match[2]);
    const minute = match[3] === '半' ? 30 : match[4] === undefined ? 0 : Number(match[4]);
    const hour = hourForPeriod(rawHour, match[1]);
    if (hour > 23 || hour < 0 || minute > 59) {
      return fail('invalid-clock-in-request', { text: match[0] });
    }
    // A numeric minute must be written as “N 分”; “点半” is consumed by the
    // pattern above. A dangling number (for example “11点30”) must never be
    // silently interpreted as a whole hour — ask the caller to clarify.
    const rest = segment.slice(TIME_PATTERN.lastIndex);
    const dangling = /^\s*(?:半|\d+)/.exec(rest);
    if (dangling) {
      return fail('incomplete-minute-in-request', {
        text: `${match[0]}${dangling[0]}`.trim(),
      });
    }
    const after = segment.slice(TIME_PATTERN.lastIndex, TIME_PATTERN.lastIndex + 5);
    let role = null;
    const lead = after.trimStart();
    if (/^睡醒/.test(lead)) role = 'wake';
    else if (/睡/.test(lead)) role = 'sleep';
    else if (/起|醒/.test(lead)) role = 'wake';
    tokens.push({
      raw: match[0], rawHour, hour, minute, period: match[1] ?? null, role,
      text: `${pad2(hour)}:${pad2(minute)}`,
    });
  }
  return { ok: true, tokens };
}

function invalidRequest(detail) {
  return fail('unrecognized-routine-request', detail ? { detail } : {});
}

/**
 * @returns {{ok:true, timeZone:string, regular:{sleepAt:string,wakeAt:string}|null,
 *   override:{windowStartDate:string,startLocal:string,endLocal:string}|null}|object}
 */
export function parseRoutineRequest(request, { nowUtcMs, timeZone } = {}) {
  if (typeof request !== 'string' || request.trim().length === 0) return fail('invalid-routine-request');
  if (request.length > 1000) return fail('routine-request-too-long');
  if (!isValidTimeZone(timeZone)) return fail('invalid-timezone');
  const nowLocalDate = localDateOf(nowUtcMs, timeZone);
  if (nowLocalDate === null) return fail('invalid-now');

  const marker = /今晚|明晚|临时/.exec(request);
  let regularText = request;
  let overrideText = null;
  if (marker) {
    regularText = request.slice(0, marker.index);
    overrideText = request.slice(marker.index);
  }

  let regular = null;
  const regularTimes = extractTimes(regularText);
  if (!regularTimes.ok) return regularTimes;
  if (regularTimes.tokens.length > 0) {
    if (regularTimes.tokens.length !== 2) return fail('invalid-regular-routine', { times: regularTimes.tokens.map((t) => t.text) });
    const [first, second] = regularTimes.tokens;
    let sleepToken = first.role === 'sleep' ? first : second.role === 'sleep' ? second : null;
    let wakeToken = first.role === 'wake' ? first : second.role === 'wake' ? second : null;
    if (sleepToken && wakeToken && sleepToken === wakeToken) return fail('invalid-regular-routine');
    if (!sleepToken && !wakeToken) [sleepToken, wakeToken] = [first, second];
    else if (!sleepToken) sleepToken = first === wakeToken ? second : first;
    else if (!wakeToken) wakeToken = first === sleepToken ? second : first;
    if (sleepToken === wakeToken) return fail('invalid-regular-routine');
    regular = { sleepAt: sleepToken.text, wakeAt: wakeToken.text };
  }

  let override = null;
  if (overrideText !== null) {
    const overrideTimes = extractTimes(overrideText);
    if (!overrideTimes.ok) return overrideTimes;
    if (overrideTimes.tokens.length !== 2) return fail('invalid-override-routine', { times: overrideTimes.tokens.map((t) => t.text) });
    const [start, end] = overrideTimes.tokens;
    let startHour = start.hour;
    let endHour = end.hour;
    if (startHour > 23 || endHour > 23) return fail('invalid-clock-in-request');
    if (!end.period && start.period && end.rawHour > start.rawHour) {
      endHour = hourForPeriod(end.rawHour, start.period);
    }
    if (startHour > 23 || endHour > 23) return fail('invalid-clock-in-request');
    if (start.minute === end.minute && startHour === endHour) return fail('invalid-override-window');
    const windowStartDate = /明晚/.test(overrideText) ? addDays(nowLocalDate, 1) : nowLocalDate;
    // “今晚凌晨 1 点” conventionally means 01:00 on the following calendar
    // date. The window itself is still identified by the evening date.
    const startDate = addDays(windowStartDate, startHour < 12 ? 1 : 0);
    const startMinutes = startHour * 60 + start.minute;
    const endMinutes = endHour * 60 + end.minute;
    const endDate = endMinutes <= startMinutes ? addDays(startDate, 1) : startDate;
    override = {
      windowStartDate,
      startLocal: `${startDate}T${pad2(startHour)}:${pad2(start.minute)}`,
      endLocal: `${endDate}T${pad2(endHour)}:${pad2(end.minute)}`,
    };
  }

  if (!regular && !override) return invalidRequest();
  return { ok: true, timeZone, nowLocalDate, regular, override };
}
