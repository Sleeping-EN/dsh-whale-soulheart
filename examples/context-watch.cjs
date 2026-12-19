#!/usr/bin/env node
'use strict';

// Read-only example: find DSH's last reported context pressure and compare it
// with the default compaction threshold. This uses an internal cache layout;
// it is not a stable public DSH API.

const fs = require('node:fs');
const path = require('node:path');

function usage() {
  return [
    '用法：',
    '  node examples/context-watch.cjs <会话投影缓存.json> --output-reserve <tokens> [选项]',
    '',
    '必填：',
    '  --output-reserve <tokens>  当前请求的输出预留 O（正整数）',
    '',
    '可选：',
    '  --headroom <tokens>        额外余量 B，默认 65536',
    '  --threshold-ratio <ratio>  窗口比例，默认 0.8',
    '  --context-window <tokens>  覆盖缓存中的上下文窗口 W，仅用于排查',
    '  -h, --help                 显示这段帮助',
  ].join('\n');
}

function integerOption(name, raw, { min = 0 } = {}) {
  const number = Number(raw);
  if (raw === undefined || !Number.isInteger(number) || number < min) {
    throw new Error(`${name} 需要一个大于等于 ${min} 的整数，收到：${raw}`);
  }
  return number;
}

function parseArgs(argv) {
  const options = {
    headroom: 65536,
    thresholdRatio: 0.8,
  };
  let input;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      options.help = true;
    } else if (arg === '--output-reserve') {
      options.outputReserve = integerOption('--output-reserve', argv[++i]);
    } else if (arg === '--headroom') {
      options.headroom = integerOption('--headroom', argv[++i]);
    } else if (arg === '--threshold-ratio') {
      const raw = argv[++i];
      const ratio = Number(raw);
      if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 1) {
        throw new Error(`--threshold-ratio 需要 (0, 1] 之间的数，收到：${raw}`);
      }
      options.thresholdRatio = ratio;
    } else if (arg === '--context-window') {
      options.contextWindow = integerOption('--context-window', argv[++i], { min: 1 });
    } else if (arg.startsWith('--')) {
      throw new Error(`未知参数：${arg}`);
    } else if (input === undefined) {
      input = arg;
    } else {
      throw new Error(`只能传入一个输入文件，多出：${arg}`);
    }
  }

  if (!options.help) {
    if (!input) throw new Error('缺少会话投影缓存文件路径');
    if (options.outputReserve === undefined) throw new Error('缺少必填参数 --output-reserve');
  }
  return { input, ...options };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function findContextPressure(value) {
  if (value === null || typeof value !== 'object') return null;
  if (isRecord(value) && isRecord(value.contextPressure)) {
    return value.contextPressure;
  }
  for (const child of Object.values(value)) {
    const found = findContextPressure(child);
    if (found !== null) return found;
  }
  return null;
}

function computePressure(input, options) {
  if (!isRecord(input)) throw new Error('contextPressure 里没有可用的数值对象');
  const W = options.contextWindow ?? input.contextWindow;
  const { pressureTokens } = input;

  if (!Number.isInteger(W) || W <= 0) {
    throw new Error(`contextWindow 无效：${W}；可以用 --context-window 覆盖`);
  }
  if (!Number.isFinite(pressureTokens) || pressureTokens < 0) {
    throw new Error(`pressureTokens 无效：${pressureTokens}`);
  }

  const budgetAfterReserveAndHeadroom = W - options.outputReserve - options.headroom;
  const threshold = Math.floor(
    Math.min(W * options.thresholdRatio, budgetAfterReserveAndHeadroom),
  );
  if (threshold <= 0) {
    throw new Error(
      `阈值不是正数（W=${W}, O=${options.outputReserve}, B=${options.headroom}）。`
      + '请检查 --output-reserve、--headroom 和 --context-window。',
    );
  }

  return {
    pressureTokens,
    surfaceTokens: input.surfaceTokens ?? null,
    contextWindow: W,
    outputReserve: options.outputReserve,
    headroomTokens: options.headroom,
    thresholdRatio: options.thresholdRatio,
    threshold,
    pct: Number(((pressureTokens / threshold) * 100).toFixed(1)),
  };
}

function readContextPressure(file) {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`读取或解析缓存文件失败：${error.message}`);
  }

  const found = findContextPressure(parsed);
  if (found === null) {
    throw new Error('没有找到 contextPressure；请确认这是当前会话的投影缓存，且 DSH 版本仍使用该字段。');
  }
  return isRecord(found.val) ? found.val : found;
}

function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      process.stdout.write(`${usage()}\n`);
      return;
    }
    const pressure = readContextPressure(options.input);
    process.stdout.write(`${JSON.stringify(computePressure(pressure, options), null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`context-watch: ${error.message}\n\n${usage()}\n`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = { computePressure, findContextPressure };
