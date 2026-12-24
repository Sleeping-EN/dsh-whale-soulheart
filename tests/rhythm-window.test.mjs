import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  buildWindows, localToUtcCandidates, resolvePeriodicBoundary, resolveAt, nextHeartbeatAfter,
  formatLocalDateTime, offsetMinutesAt,
} from '../src/core/rhythm-window.js';
import { buildRhythmPreview, formatRhythmPreview } from '../src/core/rhythm-preview.js';

const shanghai = 'Asia/Shanghai';
const berlin = 'Europe/Berlin';
const shanghaiProfile = { sleepAt: '23:00', wakeAt: '07:00', timeZone: shanghai };
const sampleNow = Date.parse('2026-12-23T23:15:00+08:00');
const sampleAnchor = Date.parse('2026-12-23T22:30:00+08:00');

function range(profile, start, end, overrides = []) {
  const result = buildWindows(profile, overrides, start, end);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.windows;
}

test('A1 windows: cross-day, same-day, left-closed/right-open and equality rejection', () => {
  const windows = range(shanghaiProfile, '2026-12-23', '2026-12-24');
  assert.equal(windows.length, 2);
  assert.equal(windows[0].source, 'profile');
  assert.equal(windows[0].windowStartDate, '2026-12-23');
  assert.equal(windows[0].startLocal, '2026-12-23T23:00');
  assert.equal(windows[0].endLocal, '2026-12-24T07:00');
  assert.equal(windows[0].valid, true);
  assert.equal(windows[0].startUtcMs, Date.parse('2026-12-23T23:00:00+08:00'));
  assert.equal(windows[0].endUtcMs, Date.parse('2026-12-24T07:00:00+08:00'));
  assert.equal(buildWindows(shanghaiProfile, [], '2026-12-23', '2026-12-24').crossDay, true);

  const sameDay = buildWindows({ ...shanghaiProfile, sleepAt: '01:00', wakeAt: '09:00' }, [], '2026-12-23', '2026-12-23');
  assert.equal(sameDay.ok, true);
  assert.equal(sameDay.crossDay, false);
  assert.equal(sameDay.windows[0].startLocal, '2026-12-23T01:00');
  assert.equal(sameDay.windows[0].endLocal, '2026-12-23T09:00');

  const equal = buildWindows({ ...shanghaiProfile, sleepAt: '23:00', wakeAt: '23:00' }, [], '2026-12-23', '2026-12-24');
  assert.equal(equal.ok, false);
  assert.equal(equal.code, 'invalid-equal-sleep-wake');
  assert.equal(buildWindows({ ...shanghaiProfile, timeZone: 'Mars/Olympus' }, [], '2026-12-23', '2026-12-24').code, 'invalid-timezone');

  const start = windows[0].startUtcMs;
  const end = windows[0].endUtcMs;
  assert.equal(resolveAt(shanghaiProfile, [], start).phase, 'sleep-window');
  assert.equal(resolveAt(shanghaiProfile, [], start - 1).phase, 'awake');
  assert.equal(resolveAt(shanghaiProfile, [], end - 1).phase, 'sleep-window');
  assert.equal(resolveAt(shanghaiProfile, [], end).phase, 'awake');
});

test('A1 local time: DST gap and ambiguous candidates are explicit', () => {
  const gap = localToUtcCandidates(berlin, '2026-03-29T02:30');
  assert.equal(gap.ok, true);
  assert.equal(gap.kind, 'gap');
  assert.deepEqual(gap.candidates, []);

  const ambiguous = localToUtcCandidates(berlin, '2026-10-25T02:30');
  assert.equal(ambiguous.ok, true);
  assert.equal(ambiguous.kind, 'ambiguous');
  assert.deepEqual(ambiguous.candidates.map((x) => new Date(x).toISOString()), [
    '2026-10-25T00:30:00.000Z', '2026-10-25T01:30:00.000Z',
  ]);
  assert.deepEqual(ambiguous.candidateDetails.map((x) => x.offsetMinutes), [120, 60]);
  assert.equal(ambiguous.candidateDetails[0].localDateTime, '2026-10-25T02:30');
  assert.equal(offsetMinutesAt(ambiguous.candidates[0], berlin), 120);
  assert.equal(offsetMinutesAt(ambiguous.candidates[1], berlin), 60);

  assert.equal(localToUtcCandidates(berlin, '2026-02-30T12:00').code, 'invalid-local-time');
  assert.equal(localToUtcCandidates('Not/AZone', '2026-02-20T12:00').code, 'invalid-timezone');

  const springA = resolvePeriodicBoundary('2026-03-29T02:10', berlin);
  const springB = resolvePeriodicBoundary('2026-03-29T02:50', berlin);
  assert.equal(springA.kind, 'gap-shifted');
  assert.equal(springA.actualLocal, '2026-03-29T03:00');
  assert.equal(springA.shiftedMinutes, 50);
  assert.equal(springB.actualLocal, '2026-03-29T03:00');
  assert.equal(springB.shiftedMinutes, 10);

  const fall = resolvePeriodicBoundary('2026-10-25T02:30', berlin);
  assert.equal(fall.kind, 'ambiguous');
  assert.equal(fall.chosen, 'earlier');
  assert.equal(fall.utcMs, ambiguous.candidates[0]);
});

test('A1 timezone classification is generic IANA data (New York, Sydney, Kathmandu)', () => {
  assert.equal(localToUtcCandidates('America/New_York', '2026-03-08T02:30').kind, 'gap');
  assert.equal(localToUtcCandidates('America/New_York', '2026-11-01T01:30').kind, 'ambiguous');
  assert.equal(localToUtcCandidates('Australia/Sydney', '2026-10-04T02:30').kind, 'gap');
  assert.equal(localToUtcCandidates('Australia/Sydney', '2026-04-05T02:30').kind, 'ambiguous');
  const kathmandu = localToUtcCandidates('Asia/Kathmandu', '2026-12-23T12:00');
  assert.equal(kathmandu.kind, 'unique');
  assert.equal(offsetMinutesAt(kathmandu.candidates[0], 'Asia/Kathmandu'), 345);
});

test('A1 DST windows: endpoint shift can be valid, but equal shifted endpoints are invalid (not all-day)', () => {
  const shiftedStart = range({ sleepAt: '02:10', wakeAt: '03:30', timeZone: berlin }, '2026-03-29', '2026-03-29');
  assert.equal(shiftedStart[0].valid, true);
  assert.equal(shiftedStart[0].startShifted, true);
  assert.equal(shiftedStart[0].startLocal, '2026-03-29T03:00');
  assert.equal(shiftedStart[0].endLocal, '2026-03-29T03:30');

  const collapsed = buildWindows({ sleepAt: '02:10', wakeAt: '02:50', timeZone: berlin }, [], '2026-03-29', '2026-03-29');
  assert.equal(collapsed.ok, true);
  assert.equal(collapsed.windows[0].valid, false);
  assert.equal(collapsed.windows[0].code, 'window-length-zero-after-dst-shift');
  assert.equal(collapsed.windows[0].startUtcMs, collapsed.windows[0].endUtcMs);
  assert.equal(collapsed.invalidWindows.length, 1);
  assert.equal(collapsed.issues[0].code, 'window-length-zero-after-dst-shift');

  const blockedState = resolveAt({ sleepAt: '02:10', wakeAt: '02:50', timeZone: berlin }, [], Date.parse('2026-03-29T12:00:00+02:00'));
  assert.equal(blockedState.ok, false);
  assert.equal(blockedState.code, 'invalid-sleep-window');
  const blockedNext = nextHeartbeatAfter({
    anchorUtcMs: Date.parse('2026-03-29T00:10:00+01:00'), intervalMs: 60 * 60 * 1000,
    nowUtcMs: Date.parse('2026-03-29T01:30:00+01:00'),
    profile: { sleepAt: '02:10', wakeAt: '02:50', timeZone: berlin },
  });
  assert.equal(blockedNext.ok, false);
  assert.equal(blockedNext.code, 'invalid-sleep-window');
  assert.equal(blockedNext.window.valid, false);
  const beforeInvalidWindow = nextHeartbeatAfter({
    anchorUtcMs: Date.parse('2026-03-29T00:10:00+01:00'), intervalMs: 60 * 60 * 1000,
    nowUtcMs: Date.parse('2026-03-29T00:30:00+01:00'),
    profile: { sleepAt: '02:10', wakeAt: '02:50', timeZone: berlin },
  });
  assert.equal(beforeInvalidWindow.ok, true);
  assert.equal(beforeInvalidWindow.atLocal, '2026-03-29T01:10:00');
  const lookAhead = resolveAt({ sleepAt: '02:10', wakeAt: '02:50', timeZone: berlin }, [], Date.parse('2026-03-28T12:00:00+01:00'));
  assert.equal(lookAhead.ok, false);
  assert.equal(lookAhead.code, 'invalid-sleep-window');
  assert.equal(lookAhead.window.windowStartDate, '2026-03-29');

  const repeatedNight = range({ sleepAt: '02:30', wakeAt: '03:30', timeZone: berlin }, '2026-10-25', '2026-10-25');
  assert.equal(repeatedNight[0].valid, true);
  assert.equal(repeatedNight[0].startKind, 'ambiguous');
  assert.equal(repeatedNight[0].startUtcMs, Date.parse('2026-10-25T00:30:00Z'));
  assert.equal(repeatedNight[0].endLocal, '2026-10-25T03:30');

  const springNight = range({ sleepAt: '23:00', wakeAt: '07:00', timeZone: berlin }, '2026-03-28', '2026-03-28');
  assert.equal(springNight[0].valid, true);
  assert.equal(springNight[0].endLocal, '2026-03-29T07:00');
  assert.equal(springNight[0].endUtcMs - springNight[0].startUtcMs, 7 * 60 * 60 * 1000);
});

test('A1 overrides replace by windowStartDate; cancel returns to the unchanged baseline; overlap is rejected', () => {
  const override = {
    id: 'tonight', windowStartDate: '2026-12-23',
    startUtcMs: Date.parse('2026-12-24T01:00:00+08:00'),
    endUtcMs: Date.parse('2026-12-24T09:00:00+08:00'),
  };
  const windows = range(shanghaiProfile, '2026-12-23', '2026-12-24', [override]);
  assert.equal(windows.length, 2);
  assert.equal(windows[0].source, 'override');
  assert.equal(windows[0].id, 'tonight');
  assert.equal(windows[0].windowStartDate, '2026-12-23');
  assert.equal(windows[0].startLocal, '2026-12-24T01:00');
  assert.equal(windows[0].endLocal, '2026-12-24T09:00');
  assert.equal(windows[1].source, 'profile');
  assert.equal(windows[1].windowStartDate, '2026-12-24');
  assert.equal(windows.some((window) => window.source === 'profile' && window.windowStartDate === '2026-12-23'), false);

  const state = resolveAt(shanghaiProfile, [override], sampleNow);
  assert.equal(state.ok, true);
  assert.equal(state.phase, 'awake');
  assert.equal(state.nextBoundary.localDateTime, '2026-12-24T01:00:00');
  assert.equal(state.nextBoundary.toPhase, 'sleep-window');
  const next = nextHeartbeatAfter({ anchorUtcMs: sampleAnchor, intervalMs: 3600000, nowUtcMs: sampleNow, profile: shanghaiProfile, overrides: [override] });
  assert.equal(next.atLocal, '2026-12-23T23:30:00');

  const baseline = range(shanghaiProfile, '2026-12-23', '2026-12-24');
  assert.equal(baseline[0].source, 'profile');
  assert.equal(baseline[0].startLocal, '2026-12-23T23:00');
  const baselineAgain = range(shanghaiProfile, '2026-12-23', '2026-12-24');
  assert.deepEqual(baselineAgain, baseline);

  const conflict = buildWindows(shanghaiProfile, [{
    windowStartDate: '2026-12-23',
    startUtcMs: Date.parse('2026-12-24T01:00:00+08:00'),
    endUtcMs: Date.parse('2026-12-24T23:30:00+08:00'),
  }], '2026-12-23', '2026-12-24');
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'windows-overlap');
  assert.equal(buildWindows(shanghaiProfile, [
    override, { ...override, id: 'second' },
  ], '2026-12-23', '2026-12-24').code, 'duplicate-override-window');
  assert.equal(buildWindows(shanghaiProfile, [{ ...override, endUtcMs: override.startUtcMs }], '2026-12-23', '2026-12-24').code, 'invalid-override-window');
});

test('A1 resolveAt reports the sample at 23:15 as a planned sleep window with next boundary 07:00', () => {
  const state = resolveAt(shanghaiProfile, [], sampleNow);
  assert.equal(state.ok, true);
  assert.equal(state.timeZone, shanghai);
  assert.equal(state.offsetMinutes, 480);
  assert.equal(state.localDateTime, '2026-12-23T23:15:00');
  assert.equal(state.phase, 'sleep-window');
  assert.equal(state.plannedOnly, true);
  assert.equal(state.nextBoundary.localDateTime, '2026-12-24T07:00:00');
  assert.equal(state.nextBoundary.toPhase, 'awake');
  assert.equal(state.crossDay, true);

  const awake = resolveAt(shanghaiProfile, [], Date.parse('2026-12-24T07:00:00+08:00'));
  assert.equal(awake.phase, 'awake');
  assert.equal(awake.nextBoundary.localDateTime, '2026-12-24T23:00:00');
  assert.equal(awake.nextBoundary.toPhase, 'sleep-window');
});

test('A1-01 adjacent windows remain continuously quiet and report the real next awake boundary', () => {
  const consecutiveOverride = {
    windowStartDate: '2026-12-23',
    startUtcMs: Date.parse('2026-12-24T05:00:00+08:00'),
    endUtcMs: Date.parse('2026-12-24T23:00:00+08:00'),
  };
  const boundary = Date.parse('2026-12-24T23:00:00+08:00');
  for (const now of [boundary - 1, boundary, boundary + 1]) {
    const state = resolveAt(shanghaiProfile, [consecutiveOverride], now);
    assert.equal(state.ok, true);
    assert.equal(state.phase, 'sleep-window');
    assert.equal(state.nextBoundary.localDateTime, '2026-12-25T07:00:00');
  }
  for (const now of [Date.parse('2026-12-24T06:00:00+08:00'), Date.parse('2026-12-24T23:00:00+08:00')]) {
    const next = nextHeartbeatAfter({
      anchorUtcMs: sampleAnchor, intervalMs: 3600000,
      nowUtcMs: now, profile: shanghaiProfile, overrides: [consecutiveOverride],
    });
    assert.equal(next.ok, true);
    assert.equal(next.atLocal, '2026-12-25T07:30:00');
  }

  const separatedOverride = { ...consecutiveOverride, endUtcMs: Date.parse('2026-12-24T22:59:00+08:00') };
  const beforeGap = resolveAt(shanghaiProfile, [separatedOverride], Date.parse('2026-12-24T22:58:59.999+08:00'));
  assert.equal(beforeGap.phase, 'sleep-window');
  assert.equal(beforeGap.nextBoundary.localDateTime, '2026-12-24T22:59:00');
  const inGap = resolveAt(shanghaiProfile, [separatedOverride], Date.parse('2026-12-24T22:59:30+08:00'));
  assert.equal(inGap.phase, 'awake');
  assert.equal(inGap.nextBoundary.localDateTime, '2026-12-24T23:00:00');
  assert.equal(inGap.nextBoundary.toPhase, 'sleep-window');
  const afterGap = resolveAt(shanghaiProfile, [separatedOverride], Date.parse('2026-12-24T23:00:00.001+08:00'));
  assert.equal(afterGap.phase, 'sleep-window');
  assert.equal(afterGap.nextBoundary.localDateTime, '2026-12-25T07:00:00');
});

test('A1 nextHeartbeatAfter: sample gives next day 07:30, skips 8 candidates and does not catch up', () => {
  const next = nextHeartbeatAfter({ anchorUtcMs: sampleAnchor, intervalMs: 3600000, nowUtcMs: sampleNow, profile: shanghaiProfile });
  assert.equal(next.ok, true);
  assert.equal(next.atLocal, '2026-12-24T07:30:00');
  assert.equal(next.atUtcMs, Date.parse('2026-12-24T07:30:00+08:00'));
  assert.equal(next.skippedCount, 8);
  assert.equal(next.reason, 'sleep-window-skip');
  assert.equal(next.catchUp, false);
  assert.equal(next.strictAfterNow, true);
  assert.equal(next.search.localDays, 32);
  assert.equal(next.search.limited, false);

  // The anchor is the original grid; moving the preview within the same interval
  // does not recompute a new anchor.
  const later = nextHeartbeatAfter({ anchorUtcMs: sampleAnchor, intervalMs: 3600000, nowUtcMs: Date.parse('2026-12-23T23:50:00+08:00'), profile: shanghaiProfile });
  assert.equal(later.atUtcMs, next.atUtcMs);
  const repeat = nextHeartbeatAfter({ anchorUtcMs: sampleAnchor, intervalMs: 3600000, nowUtcMs: sampleNow, profile: shanghaiProfile });
  assert.deepEqual(repeat, next);
});

test('A1 nextHeartbeatAfter: strict after now, skip start boundary, allow end boundary', () => {
  const equalNow = nextHeartbeatAfter({
    anchorUtcMs: Date.parse('2026-12-24T07:30:00+08:00'), intervalMs: 3600000,
    nowUtcMs: Date.parse('2026-12-24T07:30:00+08:00'), profile: shanghaiProfile,
  });
  assert.equal(equalNow.ok, true);
  assert.equal(equalNow.atLocal, '2026-12-24T08:30:00');
  assert.equal(equalNow.atUtcMs > Date.parse('2026-12-24T07:30:00+08:00'), true);

  const atStart = nextHeartbeatAfter({
    anchorUtcMs: Date.parse('2026-12-23T23:00:00+08:00'), intervalMs: 3600000,
    nowUtcMs: Date.parse('2026-12-23T22:59:00+08:00'), profile: shanghaiProfile,
  });
  assert.equal(atStart.ok, true);
  assert.equal(atStart.atLocal, '2026-12-24T07:00:00');
  assert.equal(atStart.skippedCount, 8);
  const outOfDateRange = nextHeartbeatAfter({
    anchorUtcMs: sampleAnchor, intervalMs: 3600000, nowUtcMs: 9_000_000_000_000_000, profile: shanghaiProfile,
  });
  assert.equal(outOfDateRange.ok, false);
  assert.equal(outOfDateRange.code, 'invalid-clock');
});

test('A1 nextHeartbeatAfter: 24h cycle fully inside sleep hits the 32-local-day limit instead of guessing', () => {
  const limited = nextHeartbeatAfter({
    anchorUtcMs: Date.parse('2026-12-23T23:30:00+08:00'), intervalMs: 24 * 3600000,
    nowUtcMs: Date.parse('2026-12-23T22:00:00+08:00'), profile: shanghaiProfile,
  });
  assert.equal(limited.ok, false);
  assert.equal(limited.code, 'search-limited');
  assert.equal(limited.reason, 'local-day-limit');
  assert.equal(limited.searchedLocalDays, 32);
  assert.equal(limited.startDate, '2026-12-23');
  assert.equal(limited.lastDate, '2027-01-23');
  assert.equal(limited.skippedCount, 32);
  assert.equal(limited.search.limited, true);
  assert.equal(nextHeartbeatAfter({
    anchorUtcMs: Date.parse('2026-12-23T23:30:00+08:00'), intervalMs: 24 * 3600000,
    nowUtcMs: Date.parse('2026-12-23T22:00:00+08:00'), profile: shanghaiProfile, searchLocalDays: 40,
  }).code, 'invalid-search-days');
});

test('A1 nextHeartbeatAfter across the Berlin spring change keeps the original UTC anchor grid', () => {
  const next = nextHeartbeatAfter({
    anchorUtcMs: Date.parse('2026-03-28T22:30:00+01:00'), intervalMs: 3600000,
    nowUtcMs: Date.parse('2026-03-28T23:15:00+01:00'),
    profile: { sleepAt: '23:00', wakeAt: '07:00', timeZone: berlin },
  });
  assert.equal(next.ok, true);
  assert.equal(next.atLocal, '2026-03-29T07:30:00');
  assert.equal(next.atUtcMs, Date.parse('2026-03-29T07:30:00+02:00'));
  assert.equal(next.skippedCount, 7);
});

test('A1 preview: user-readable sample includes timezone, cross-day, quiet window, 07:30 and no side effects', () => {
  const preview = buildRhythmPreview({ profile: shanghaiProfile, anchorUtcMs: sampleAnchor, intervalMs: 3600000, nowUtcMs: sampleNow });
  assert.equal(preview.ok, true);
  assert.equal(preview.phase, 'sleep-window');
  assert.equal(preview.nextHeartbeat.atLocal, '2026-12-24T07:30:00');
  const text = formatRhythmPreview(preview);
  assert.match(text, /时区：Asia\/Shanghai（UTC\+08:00）/);
  assert.match(text, /跨日/);
  assert.match(text, /计划睡眠窗内（静默）/);
  assert.match(text, /下一次预计心跳：2026-12-24 07:30/);
  assert.match(text, /不补发/);
  assert.match(text, /没有保存配置、创建或修改 DSH 任务、发送消息/);
  assert.equal(text.includes('07:00'), true);
  assert.match(text, /下一次边界：2026-12-24 07:00 → 离开计划睡眠窗/);
  assert.match(text, /下一次边界 UTC：2026-12-23T23:00:00\.000Z/);

  const shiftedPreview = buildRhythmPreview({
    profile: { sleepAt: '02:10', wakeAt: '03:30', timeZone: berlin },
    anchorUtcMs: Date.parse('2026-03-29T01:30:00+01:00'), intervalMs: 3600000,
    nowUtcMs: Date.parse('2026-03-29T01:00:00+01:00'),
  });
  assert.equal(shiftedPreview.ok, true);
  assert.match(formatRhythmPreview(shiftedPreview), /DST 顺延（请求 → 实际）：2026-03-29：开始 2026-03-29T02:10 → 2026-03-29T03:00（\+50 分钟）/);

  const invalid = buildRhythmPreview({ profile: { ...shanghaiProfile, wakeAt: '23:00' }, anchorUtcMs: sampleAnchor, intervalMs: 3600000, nowUtcMs: sampleNow });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, 'invalid-equal-sleep-wake');
  assert.match(formatRhythmPreview(invalid), /原配置应保持不变/);
});

test('A1 CLI preview is runnable and prints the expected sample output', async () => {
  const script = fileURLToPath(new URL('../scripts/preview-rhythm.mjs', import.meta.url));
  const run = promisify(execFile);
  const { stdout, stderr } = await run(process.execPath, [script], { timeout: 20000 });
  assert.match(stdout, /Asia\/Shanghai/);
  assert.match(stdout, /下一次预计心跳：2026-12-24 07:30/);
  assert.match(stdout, /没有保存配置、创建或修改 DSH 任务、发送消息/);
  assert.equal(stderr, '');
});

test('A1 CLI requires a choice for an ambiguous explicit override time', async () => {
  const script = fileURLToPath(new URL('../scripts/preview-rhythm.mjs', import.meta.url));
  const run = promisify(execFile);
  const baseArgs = [
    script, '--time-zone', 'Europe/Berlin', '--sleep', '09:00', '--wake', '10:00',
    '--now', '2026-10-25T01:45:00+02:00', '--anchor', '2026-10-25T01:30:00+02:00',
    '--override-window-start', '2026-10-25', '--override-start', '2026-10-25T02:30',
    '--override-end', '2026-10-25T10:30',
  ];
  await assert.rejects(run(process.execPath, baseArgs, { timeout: 20000 }), (error) => {
    assert.match(error.stderr, /ambiguous in Europe\/Berlin; choose earlier or later/);
    assert.match(error.stderr, /UTC\+02:00/);
    assert.match(error.stderr, /UTC\+01:00/);
    return true;
  });
  const { stdout } = await run(process.execPath, [...baseArgs, '--override-start-choice', 'earlier'], { timeout: 20000 });
  assert.match(stdout, /下一次边界：2026-10-25 02:30 → 进入计划睡眠窗/);
  assert.match(stdout, /下一次预计心跳：2026-10-25 10:30/);
  await assert.rejects(run(process.execPath, [script, '--now', '2026-12-23T23:15', '--anchor', '2026-12-23T22:30'], { timeout: 20000 }), (error) => {
    assert.match(error.stderr, /must include an explicit timezone offset/);
    return true;
  });
});
