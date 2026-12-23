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
