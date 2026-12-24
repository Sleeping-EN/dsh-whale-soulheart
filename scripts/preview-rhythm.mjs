#!/usr/bin/env node
/**
 * A1 pure routine preview. It prints a human-readable result and never writes
 * configuration, creates DSH tasks or sends messages.
 */
import { buildRhythmPreview, formatRhythmPreview } from '../src/core/rhythm-preview.js';
import { localToUtcCandidates, offsetMinutesAt, formatUtcOffset } from '../src/core/rhythm-window.js';

const DEFAULTS = {
  now: '2026-12-23T23:15:00+08:00',
  anchor: '2026-12-23T22:30:00+08:00',
  timeZone: 'Asia/Shanghai',
  sleepAt: '23:00',
  wakeAt: '07:00',
  intervalMinutes: '60',
};

function parseArgs(argv) {
  const options = { ...DEFAULTS };
  const names = new Map([
    ['--now', 'now'], ['--anchor', 'anchor'], ['--time-zone', 'timeZone'], ['--sleep', 'sleepAt'],
    ['--wake', 'wakeAt'], ['--interval-minutes', 'intervalMinutes'],
    ['--override-window-start', 'overrideWindowStart'],
    ['--override-start', 'overrideStart'], ['--override-end', 'overrideEnd'],
    ['--override-start-choice', 'overrideStartChoice'], ['--override-end-choice', 'overrideEndChoice'],
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') return { help: true, options };
    const [name, inline] = arg.split('=', 2);
    const target = names.get(name);
    if (!target) throw new Error(`unknown option: ${arg}`);
    const value = inline ?? argv[++index];
    if (value === undefined) throw new Error(`missing value for ${name}`);
    options[target] = value;
  }
  return { help: false, options };
}

function printHelp() {
  console.log(`A1 作息预览（纯计算，无副作用）

用法：
  node scripts/preview-rhythm.mjs [选项]

示例选项（不带选项时使用首个验收样例）：
  --now 2026-12-23T23:15:00+08:00
  --anchor 2026-12-23T22:30:00+08:00
  --time-zone Asia/Shanghai
  --sleep 23:00 --wake 07:00
  --interval-minutes 60
  --now / --anchor 必须带 Z 或 ±HH:MM 的时区偏移；不带会拒绝，不按宿主机时区猜。

可选一次性覆盖（只影响本次预览，不会保存）：
  --override-window-start 2026-12-23
  --override-start 2026-12-24T01:00
  --override-end 2026-12-24T09:00
  若开始/结束时间不明确（夏令时重复），还须给
  --override-start-choice earlier|later
  --override-end-choice earlier|later
  本地时间不存在时拒绝并要求重选。

这个命令只计算时间，不写 rhythm.json/任何配置，不创建或修改 DSH 任务，不发送消息。`);
}

function utcFromInput(value, label) {
  if (typeof value !== 'string' || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value.trim())) {
    throw new Error(`${label} must include an explicit timezone offset (Z or ±HH:MM); refusing a host-local guess`);
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error(`${label} is not a valid ISO date/time: ${value}`);
  return parsed;
}

function resolveOverrideBoundary(options, localValue, label) {
  const result = localToUtcCandidates(options.timeZone, localValue);
  if (!result.ok) throw new Error(`${label}: ${result.code}`);
  if (result.kind === 'gap') throw new Error(`${label} ${localValue} does not exist in ${options.timeZone}; reselect it.`);
  if (result.kind === 'ambiguous') {
    const choice = options[`${label}Choice`];
    if (choice !== 'earlier' && choice !== 'later') {
      const candidates = result.candidateDetails.map((candidate, index) => {
        const edge = index === 0 ? 'earlier' : 'later';
        return `${candidate.localDateTime} ${formatUtcOffset(candidate.offsetMinutes)} (UTC ${new Date(candidate.utcMs).toISOString()}, ${edge})`;
      }).join(', ');
      throw new Error(`${label} ${localValue} is ambiguous in ${options.timeZone}; choose earlier or later. Candidates: ${candidates}`);
    }
    return choice === 'earlier' ? result.candidates[0] : result.candidates[result.candidates.length - 1];
  }
  return result.candidates[0];
}

function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help) {
    printHelp();
    return 0;
  }
  const options = parsed.options;
  const intervalMinutes = Number(options.intervalMinutes);
  if (!Number.isFinite(intervalMinutes) || intervalMinutes <= 0) throw new Error('--interval-minutes must be a positive number');
  const nowUtcMs = utcFromInput(options.now, '--now');
  const anchorUtcMs = utcFromInput(options.anchor, '--anchor');
  const overrides = [];
  const overrideParts = [options.overrideWindowStart, options.overrideStart, options.overrideEnd];
  if (overrideParts.some(Boolean)) {
    if (!overrideParts.every(Boolean)) throw new Error('override needs --override-window-start, --override-start and --override-end together');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(options.overrideWindowStart)) throw new Error('--override-window-start must be YYYY-MM-DD');
    overrides.push({
      windowStartDate: options.overrideWindowStart,
      startUtcMs: resolveOverrideBoundary(options, options.overrideStart, 'overrideStart'),
      endUtcMs: resolveOverrideBoundary(options, options.overrideEnd, 'overrideEnd'),
    });
  }
  const preview = buildRhythmPreview({
    profile: { sleepAt: options.sleepAt, wakeAt: options.wakeAt, timeZone: options.timeZone },
    overrides,
    anchorUtcMs,
    intervalMs: Math.round(intervalMinutes * 60_000),
    nowUtcMs,
  });
  console.log(formatRhythmPreview(preview));
  if (preview.ok) {
    console.log(`时区偏移：${offsetMinutesAt(nowUtcMs, options.timeZone)} 分钟`);
    console.log('本次预览结束——未写入任何设置，未联系 DSH schedule。');
  }
  return preview.ok ? 0 : 2;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(`预览输入无效：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
