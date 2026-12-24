import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoutineRequest } from '../src/core/routine-request.js';
import {
  buildRoutineForecast, validateRoutineConfig, DEFAULT_ROUTINE_PREVIEW,
} from '../src/core/routine-config.js';

const shanghai = 'Asia/Shanghai';
const now = Date.parse('2026-12-23T23:15:00+08:00');

function config(overrides = []) {
  return {
    schemaVersion: 1,
    timeZone: shanghai,
    sleepAt: '23:00',
    wakeAt: '07:00',
    overrides,
    preview: { ...DEFAULT_ROUTINE_PREVIEW },
    updatedAt: '2026-12-23T15:15:00.000Z',
  };
}

test('A2 natural language: exact sentence yields regular 23:00–07:00 and tonight 01:00–09:00', () => {
  const parsed = parseRoutineRequest(
    '以后 23 点睡，早上 7 点起，今晚临时改成凌晨 1 点到 9 点',
    { nowUtcMs: now, timeZone: shanghai },
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.timeZone, shanghai);
  assert.equal(parsed.nowLocalDate, '2026-12-23');
  assert.deepEqual(parsed.regular, { sleepAt: '23:00', wakeAt: '07:00' });
  assert.deepEqual(parsed.override, {
    windowStartDate: '2026-12-23',
    startLocal: '2026-12-24T01:00',
    endLocal: '2026-12-24T09:00',
  });
});

test('A2 natural language: role labels, period words, next-day early start and midnight range', () => {
  const reversed = parseRoutineRequest('以后早上 7 点起，23 点睡', { nowUtcMs: now, timeZone: shanghai });
  assert.equal(reversed.ok, true);
  assert.deepEqual(reversed.regular, { sleepAt: '23:00', wakeAt: '07:00' });
  const wakeVerb = parseRoutineRequest('以后早上 7 点睡醒，晚上 11 点睡', { nowUtcMs: now, timeZone: shanghai });
  assert.equal(wakeVerb.ok, true);
  assert.deepEqual(wakeVerb.regular, { sleepAt: '23:00', wakeAt: '07:00' });

  const halfHours = parseRoutineRequest('以后晚上11点半睡，早上7点半起', { nowUtcMs: now, timeZone: shanghai });
  assert.equal(halfHours.ok, true);
  assert.deepEqual(halfHours.regular, { sleepAt: '23:30', wakeAt: '07:30' });
  const minuteWords = parseRoutineRequest('以后晚上 11 点 30 分睡，早上 7 点 30 分起', { nowUtcMs: now, timeZone: shanghai });
  assert.equal(minuteWords.ok, true);
  assert.deepEqual(minuteWords.regular, { sleepAt: '23:30', wakeAt: '07:30' });
  const halfOverride = parseRoutineRequest('今晚临时改成凌晨1点半到9点半', { nowUtcMs: now, timeZone: shanghai });
  assert.equal(halfOverride.ok, true);
  assert.equal(halfOverride.override.windowStartDate, '2026-12-23');
  assert.equal(halfOverride.override.startLocal, '2026-12-24T01:30');
  assert.equal(halfOverride.override.endLocal, '2026-12-24T09:30');
  const tomorrowHalf = parseRoutineRequest('明晚临时 23 点 30 分到早上 7 点半', { nowUtcMs: now, timeZone: shanghai });
  assert.equal(tomorrowHalf.ok, true);
  assert.equal(tomorrowHalf.override.windowStartDate, '2026-12-24');
  assert.equal(tomorrowHalf.override.startLocal, '2026-12-24T23:30');
  assert.equal(tomorrowHalf.override.endLocal, '2026-12-25T07:30');
  assert.equal(parseRoutineRequest('以后 11点30睡，早上7点30起', { nowUtcMs: now, timeZone: shanghai }).code, 'incomplete-minute-in-request');

  const eveningMidnight = parseRoutineRequest('今晚临时改成晚上 12 点到早上 6 点', { nowUtcMs: now, timeZone: shanghai });
  assert.equal(eveningMidnight.ok, true);
  assert.equal(eveningMidnight.override.startLocal, '2026-12-24T00:00');
  assert.equal(eveningMidnight.override.endLocal, '2026-12-24T06:00');

  const late = parseRoutineRequest('今晚临时 23点30分到早上7点', { nowUtcMs: now, timeZone: shanghai });
  assert.equal(late.ok, true);
  assert.deepEqual(late.override, {
    windowStartDate: '2026-12-23', startLocal: '2026-12-23T23:30', endLocal: '2026-12-24T07:00',
  });

  const early = parseRoutineRequest('今晚临时改成晚上 10 点到早上 6 点', { nowUtcMs: now, timeZone: shanghai });
  assert.equal(early.ok, true);
  assert.equal(early.override.startLocal, '2026-12-23T22:00');
  assert.equal(early.override.endLocal, '2026-12-24T06:00');

  assert.equal(parseRoutineRequest('以后 23 点睡，早上 7 点起，明晚临时改成 23 点到 7 点', { nowUtcMs: now, timeZone: shanghai }).override.windowStartDate, '2026-12-24');
  assert.equal(parseRoutineRequest('今天随便说说', { nowUtcMs: now, timeZone: shanghai }).code, 'unrecognized-routine-request');
  assert.equal(parseRoutineRequest('以后 23 点睡', { nowUtcMs: now, timeZone: shanghai }).code, 'invalid-regular-routine');
  assert.equal(parseRoutineRequest('以后 23 点睡，早上 7 点起', { nowUtcMs: now, timeZone: 'Mars/Olympus' }).code, 'invalid-timezone');
});

test('A2 routine config validates structure and exposes equal-time/zone/interval errors', () => {
  assert.equal(validateRoutineConfig(config()).ok, true);
  assert.equal(validateRoutineConfig({ ...config(), wakeAt: '23:00' }).code, 'invalid-equal-sleep-wake');
  assert.equal(validateRoutineConfig({ ...config(), timeZone: 'No/SuchZone' }).code, 'invalid-timezone');
  assert.equal(validateRoutineConfig({ ...config(), preview: { intervalMinutes: 0, anchorLocalTime: '22:30' } }).code, 'invalid-preview-interval');
  assert.equal(validateRoutineConfig({ ...config(), preview: { intervalMinutes: 60, anchorLocalTime: '25:00' } }).code, 'invalid-preview-anchor');
  assert.equal(validateRoutineConfig({ ...config(), updatedAt: undefined }).code, 'invalid-updated-at');
  assert.equal(validateRoutineConfig({ ...config(), overrides: [{ windowStartDate: '2026-12-23', startUtcMs: 1, endUtcMs: 2 }, { windowStartDate: '2026-12-23', startUtcMs: 3, endUtcMs: 4 }] }).code, 'duplicate-override-window');
  assert.equal(validateRoutineConfig({ ...config(), overrides: [{ windowStartDate: '2026-12-23', startUtcMs: 2, endUtcMs: 1 }] }).code, 'invalid-override-window');
  const farOverlaps = [
    { windowStartDate: '2027-02-01', startUtcMs: Date.parse('2027-02-01T20:00:00+08:00'), endUtcMs: Date.parse('2027-02-02T23:30:00+08:00') },
    { windowStartDate: '2027-02-02', startUtcMs: Date.parse('2027-02-02T20:00:00+08:00'), endUtcMs: Date.parse('2027-02-03T07:00:00+08:00') },
  ];
  assert.equal(validateRoutineConfig(config(farOverlaps)).code, 'windows-overlap',
    'far-future overlap must fail validation before the forecast horizon reaches it');
  const longOverride = {
    ...config(), sleepAt: '07:00', wakeAt: '09:00',
    overrides: [{
      windowStartDate: '2027-02-01',
      startUtcMs: Date.parse('2027-02-02T10:00:00+08:00'),
      endUtcMs: Date.parse('2027-02-03T07:30:00+08:00'),
    }],
  };
  assert.equal(validateRoutineConfig(longOverride).code, 'windows-overlap',
    'an override spanning past D+1 must still be checked through its actual end date');
});

test('A2 forecast shows timezone, local date, regular and temporary windows, phase and next heartbeat', () => {
  const overrides = [{
    windowStartDate: '2026-12-23',
    startUtcMs: Date.parse('2026-12-24T01:00:00+08:00'),
    endUtcMs: Date.parse('2026-12-24T09:00:00+08:00'),
  }];
  const forecast = buildRoutineForecast(config(overrides), now);
  assert.equal(forecast.ok, true);
  assert.equal(forecast.timeZone, shanghai);
  assert.equal(forecast.localDate, '2026-12-23');
  assert.equal(forecast.profile.sleepAt, '23:00');
  assert.equal(forecast.profile.wakeAt, '07:00');
  assert.equal(forecast.phase, 'awake');
  assert.equal(forecast.nextBoundary.localDateTime, '2026-12-24T01:00:00');
  assert.equal(forecast.nextHeartbeat.atLocal, '2026-12-23T23:30:00');
  assert.equal(forecast.overrides[0].startLocal, '2026-12-24T01:00:00');
  assert.equal(forecast.overrides[0].endLocal, '2026-12-24T09:00:00');
  assert.equal(forecast.windows.some((window) => window.source === 'override' && window.startLocal === '2026-12-24T01:00'), true);
  assert.equal(forecast.grantsSchedulingAuthority, false);
  assert.equal(forecast.heartbeatEnabled, false);
  assert.equal(forecast.anchorLocalTime, '22:30');
  assert.equal(forecast.intervalMinutes, 60);

  const baseline = buildRoutineForecast(config(), now);
  assert.equal(baseline.phase, 'sleep-window');
  assert.equal(baseline.nextHeartbeat.atLocal, '2026-12-24T07:30:00');
  assert.equal(baseline.nextHeartbeat.skippedCount, 8);
});

test('A2-03 preview anchor is fixed by config.updatedAt across midnight, non-whole-day cadence and DST', () => {
  const overrides = [{
    windowStartDate: '2026-12-23',
    startUtcMs: Date.parse('2026-12-24T01:00:00+08:00'),
    endUtcMs: Date.parse('2026-12-24T09:00:00+08:00'),
  }];
  const before = buildRoutineForecast(config(overrides), Date.parse('2026-12-23T23:59:59.999+08:00'));
  const after = buildRoutineForecast(config(overrides), Date.parse('2026-12-24T00:00:00+08:00'));
  assert.equal(before.referenceUtcMs, Date.parse('2026-12-23T15:15:00.000Z'));
  assert.equal(before.referenceLocalDateTime, '2026-12-23T23:15:00');
  assert.equal(before.anchorUtcMs, Date.parse('2026-12-23T22:30:00+08:00'));
  assert.equal(after.anchorUtcMs, before.anchorUtcMs);
  assert.equal(before.nextHeartbeat.atLocal, '2026-12-24T00:30:00');
  assert.equal(after.nextHeartbeat.atLocal, before.nextHeartbeat.atLocal);

  const ninetyFive = config(overrides);
  ninetyFive.preview = { intervalMinutes: 95, anchorLocalTime: '22:30' };
  const ninetyFiveBefore = buildRoutineForecast(ninetyFive, Date.parse('2026-12-23T23:59:59.999+08:00'));
  const ninetyFiveAfter = buildRoutineForecast(ninetyFive, Date.parse('2026-12-24T00:00:00+08:00'));
  assert.equal(ninetyFiveAfter.nextHeartbeat.atLocal, '2026-12-24T00:05:00');
  assert.equal(ninetyFiveAfter.nextHeartbeat.atUtcMs, ninetyFiveBefore.nextHeartbeat.atUtcMs);

  const berlin = { ...config(), timeZone: 'Europe/Berlin', updatedAt: '2026-03-28T22:15:00.000+01:00' };
  const berlinBefore = buildRoutineForecast(berlin, Date.parse('2026-03-28T23:59:59+01:00'));
  const berlinAfterMidnight = buildRoutineForecast(berlin, Date.parse('2026-03-29T00:00:01+01:00'));
  const berlinAfterShift = buildRoutineForecast(berlin, Date.parse('2026-03-29T03:05:00+02:00'));
  assert.equal(berlinBefore.anchorUtcMs, Date.parse('2026-03-28T21:30:00Z'));
  assert.equal(berlinAfterMidnight.anchorUtcMs, berlinBefore.anchorUtcMs);
  assert.equal(berlinAfterShift.anchorUtcMs, berlinBefore.anchorUtcMs);
  assert.equal(berlinAfterShift.nextHeartbeat.atLocal, '2026-03-29T07:30:00');
});
