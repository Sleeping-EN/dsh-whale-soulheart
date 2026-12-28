#!/usr/bin/env node
/**
 * Release consistency check for module stages.
 *
 * Dashboard reads protocol/modules.json; README, the module-status doc and the
 * Wiki source snapshot each carry a machine-readable block. A future change
 * to any one module must update all four or this check fails.
 *
 * The repository copy of the Wiki page follows the current package minor:
 * docs/<major.minor>/wiki-scope-and-status.md.
 * An actual local Wiki checkout can additionally be verified by passing
 * --wiki <dir> (or SOULHEART_WIKI_DIR); the script compares that file with the
 * repository snapshot byte-for-normalized-newline.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateModulesManifest } from '../protocol/validate-modules.mjs';
import { MODULE_CAPABILITY_STAGES } from '../src/core/module-capabilities.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CURRENT_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const WIKI_SNAPSHOT = `docs/${CURRENT_VERSION.split('.').slice(0, 2).join('.')}/wiki-scope-and-status.md`;
const MARKER_RE = /<!--\s*soulheart:module-status:v1\s*\r?\n([\s\S]*?)\r?\n-->/g;
const STAGES = new Set(Object.keys(MODULE_CAPABILITY_STAGES));
const LABELS = Object.fromEntries(Object.entries(MODULE_CAPABILITY_STAGES).map(([id, stage]) => [id, stage.label.zh]));
export const EXPECTED_MODULE_IDS = Object.freeze(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']);
const SOURCES = [
  'README.md',
  'README.en.md',
  'docs/a-h-module-status.md',
  WIKI_SNAPSHOT,
];
const STALE = [
  '文档协议 · 未接入',
  'Documented · not connected',
  '专用心情流程仍在规划中',
  'a dedicated mood workflow is still planned',
  '心跳只读',
  'Heartbeat is read-only',
  'A–H 与记忆未接入',
  'A–H and memory are not connected',
  'B–H 与记忆未接入',
];

function normalize(text) { return text.replace(/\r\n/g, '\n'); }

export function extractModuleStatus(text) {
  const matches = [...text.matchAll(MARKER_RE)];
  if (matches.length !== 1) return { ok: false, issues: [`expected exactly one module-status marker, found ${matches.length}`] };
  const map = {};
  const issues = [];
  for (const line of matches[0][1].split(/\r?\n/)) {
    if (line.trim() === '') continue;
    const m = /^([A-Z])=(planned|research|partial|implemented)$/.exec(line.trim());
    if (!m) { issues.push(`malformed marker line: ${line.trim()}`); continue; }
    if (Object.hasOwn(map, m[1])) issues.push(`duplicate module id ${m[1]}`);
    map[m[1]] = m[2];
  }
  return issues.length ? { ok: false, issues, map } : { ok: true, map };
}

function maskFencesAndComments(text) {
  const lines = text.split(/\r?\n/);
  let inFence = false;
  const masked = lines.map((line) => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      return '';
    }
    return inFence ? '' : line;
  });
  return masked.join('\n').replace(/<!--[\s\S]*?-->/g, (match) => match.replace(/[^\n]/g, ' '));
}

/** Split one Markdown table row; escaped pipes and pipes in code spans stay in the cell. */
export function splitTableRow(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|')) return null;
  const cells = [];
  let current = '';
  let escaped = false;
  let inCode = false;
  for (let index = 1; index < trimmed.length; index += 1) {
    const char = trimmed[index];
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      current += char;
      escaped = true;
      continue;
    }
    if (char === '`') {
      inCode = !inCode;
      current += char;
      continue;
    }
    if (char === '|' && !inCode) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim() !== '') cells.push(current.trim());
  return cells;
}

function isSeparatorRow(cells) {
  return Array.isArray(cells) && cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

const SUMMARY_HEADER = Object.freeze(['模块', '实现阶段', '简短能力']);
const DETAIL_LABELS = Object.freeze(['入口', '默认', '授权', '限制']);
const DETAIL_HEADING = /^###\s+([A-J])[.、]\s*(.+)$/;
const DETAIL_LABEL = /^-\s+\*\*(入口|默认|授权|限制)\*\*\s*[：:]\s*(.+)$/;
const MODULE_ROW_PREFIX = /^\|\s*\*\*([A-J])\./;

/**
 * Check the human-readable module document, not just its machine marker:
 * one continuous 3-column A–J table in order with unique, non-empty rows and
 * manifest stages, then one detail section per module with the four labels.
 */
export function checkModuleStatusDocument(text, expectedStages = {}) {
  const issues = [];
  const structural = maskFencesAndComments(text);
  const lines = structural.split('\n');
  const tables = [];
  for (let index = 0; index < lines.length; index += 1) {
    const header = splitTableRow(lines[index]);
    if (!header || header[0] !== '模块' || !/^实现阶段/.test(header[1] ?? '')) continue;
    const separator = splitTableRow(lines[index + 1] ?? '');
    const rows = [];
    let rowIndex = index + 2;
    while (rowIndex < lines.length) {
      const cells = splitTableRow(lines[rowIndex]);
      if (!cells) break;
      rows.push({ line: rowIndex + 1, cells });
      rowIndex += 1;
    }
    tables.push({ headerLine: index + 1, header, separatorLine: index + 2, separator, rows });
    index = rowIndex - 1;
  }

  const summaryTables = tables.filter((table) => table.header.length >= 2 && table.header[0] === '模块' && /^实现阶段/.test(table.header[1]));
  const summaryRowLines = new Set();
  if (summaryTables.length !== 1) {
    issues.push(summaryTables.length === 0
      ? '未找到模块汇总表（表头应为 模块 | 实现阶段 | 简短能力）'
      : `模块汇总表必须且只能有一张，实际发现 ${summaryTables.length} 张`);
  }
  for (const table of summaryTables) {
    if (table.header.length !== 3 || table.header.some((cell, index) => cell !== SUMMARY_HEADER[index])) {
      issues.push(`第 ${table.headerLine} 行汇总表表头必须恰好为：${SUMMARY_HEADER.join(' | ')}`);
    }
    if (!table.separator || !isSeparatorRow(table.separator) || table.separator.length !== 3) {
      issues.push(`第 ${table.separatorLine} 行汇总表缺少合法的 3 列分隔行`);
    }
    const ids = [];
    for (const row of table.rows) {
      summaryRowLines.add(row.line);
      if (row.cells.length !== 3) {
        issues.push(`第 ${row.line} 行汇总表数据必须恰有 3 列，实际 ${row.cells.length} 列`);
        continue;
      }
      const [moduleCell, stageCell, capabilityCell] = row.cells;
      const moduleMatch = /^\*\*([A-J])\.\s*(.+)\*\*$/.exec(moduleCell);
      if (!moduleMatch) {
        issues.push(`第 ${row.line} 行模块列格式应为 **A. 模块名**，实际为 ${moduleCell}`);
        continue;
      }
      const id = moduleMatch[1];
      ids.push(id);
      const expectedStage = expectedStages[id];
      const expectedLabel = expectedStage ? LABELS[expectedStage] : null;
      if (!expectedLabel || stageCell !== `**${expectedLabel}**`) {
        issues.push(`第 ${row.line} 行 ${id} 阶段应为 **${expectedLabel ?? '未知'}**，实际为 ${stageCell}`);
      }
      if (!capabilityCell || capabilityCell === '—' || /^(?:TBD|todo|待补)$/i.test(capabilityCell)) {
        issues.push(`第 ${row.line} 行 ${id} 缺少非空的简短能力`);
      }
    }
    if (ids.length !== EXPECTED_MODULE_IDS.length || ids.join(',') !== EXPECTED_MODULE_IDS.join(',')) {
      issues.push(`模块汇总表必须按 ${EXPECTED_MODULE_IDS.join('–')} 顺序各出现一次，实际为 ${ids.join(',') || '空'}`);
    }
  }

  for (let index = 0; index < lines.length; index += 1) {
    if (!MODULE_ROW_PREFIX.test(lines[index])) continue;
    if (summaryRowLines.has(index + 1)) continue;
    issues.push(`第 ${index + 1} 行模块行位于汇总表之外（表格连续，不能有空行）`);
  }

  const detailHeadings = [];
  for (let index = 0; index < lines.length; index += 1) {
    const match = DETAIL_HEADING.exec(lines[index]);
    if (match) detailHeadings.push({ id: match[1], line: index + 1, lineIndex: index });
  }
  const detailIds = detailHeadings.map((heading) => heading.id);
  if (detailIds.join(',') !== EXPECTED_MODULE_IDS.join(',')) {
    issues.push(`逐模块说明必须按 ${EXPECTED_MODULE_IDS.join('–')} 顺序各有 1 个 ### 小节，实际为 ${detailIds.join(',') || '无'}`);
  }
  for (const heading of detailHeadings) {
    let endIndex = lines.length;
    for (let index = heading.lineIndex + 1; index < lines.length; index += 1) {
      if (/^#{1,3}\s/.test(lines[index])) {
        endIndex = index;
        break;
      }
    }
    const section = lines.slice(heading.lineIndex + 1, endIndex);
    const found = new Set();
    for (const line of section) {
      const match = DETAIL_LABEL.exec(line);
      if (match && match[2].trim() !== '' && match[2].trim() !== '—') found.add(match[1]);
    }
    for (const label of DETAIL_LABELS) {
      if (!found.has(label)) issues.push(`第 ${heading.line} 行 ${heading.id} 小节缺少非空的「${label}」标签`);
    }
  }
  return { ok: issues.length === 0, issues };
}

export function checkModuleStatus({ root = ROOT, wikiDir = null, readFile = (file) => fs.readFileSync(file, 'utf8'), exists = (file) => fs.existsSync(file) } = {}) {
  const issues = [];
  let manifest;
  try { manifest = JSON.parse(readFile(path.join(root, 'protocol/modules.json'))); }
  catch (error) { return { ok: false, issues: [`cannot read modules manifest: ${error.message}`] }; }
  const validation = validateModulesManifest(manifest);
  if (!validation.ok) issues.push('protocol/modules.json: ' + validation.issues.map((entry) => `${entry.path} ${entry.code}`).join('; '));
  const expected = Object.fromEntries((manifest.modules ?? []).map((module) => [module.id, module.capabilityStage]));
  const manifestIds = Object.keys(expected);
  if (manifestIds.join(',') !== EXPECTED_MODULE_IDS.join(',')) issues.push(`manifest must contain exactly modules ${EXPECTED_MODULE_IDS.join('–')} in order`);
  for (const [id, stage] of Object.entries(expected)) if (!STAGES.has(stage)) issues.push(`manifest ${id} has invalid capabilityStage ${stage}`);

  const parsed = {};
  for (const rel of SOURCES) {
    const target = path.join(root, rel);
    if (!exists(target)) { issues.push(`missing status source: ${rel}`); continue; }
    const text = readFile(target);
    const got = extractModuleStatus(text);
    if (!got.ok) { issues.push(`${rel}: ${got.issues.join('; ')}`); continue; }
    parsed[rel] = got.map;
    if (Object.keys(got.map).join(',') !== manifestIds.join(',')) issues.push(`${rel}: marker order/ids must match manifest order`);
    for (const [id, stage] of Object.entries(expected)) {
      if (got.map[id] !== stage) issues.push(`${rel}: ${id}=${got.map[id] ?? 'missing'} does not match manifest ${id}=${stage}`);
    }
    if (Object.keys(got.map).sort().join(',') !== Object.keys(expected).sort().join(',')) issues.push(`${rel}: marker ids differ from manifest`);
    if (rel === 'docs/a-h-module-status.md') {
      // The human summary table and per-module detail labels are checked as a
      // contiguous Markdown table; a marker-only match is not enough.
      const docResult = checkModuleStatusDocument(text, expected);
      for (const issue of docResult.issues) issues.push(`${rel}: ${issue}`);
    }
  }

  for (const rel of SOURCES) {
    if (!exists(path.join(root, rel))) continue;
    const text = readFile(path.join(root, rel));
    for (const phrase of STALE) if (text.includes(phrase)) issues.push(`${rel}: stale module phrase: ${phrase}`);
  }
  // Dashboard must derive stages from the manifest, not a hardcoded generic status.
  const clientSource = path.join(root, 'src/client/index.js');
  if (exists(clientSource)) {
    const source = readFile(clientSource);
    for (const bad of ["'文档协议 · 未接入'", "'Documented · not connected'", "t('module.status')"]) {
      if (source.includes(bad)) issues.push(`src/client/index.js: hardcoded/old module status remains: ${bad}`);
    }
    if (!source.includes('module.capabilityStage')) issues.push('src/client/index.js does not read module.capabilityStage');
  }

  let wikiChecked = null;
  const snapshotPath = path.join(root, WIKI_SNAPSHOT);
  if (wikiDir) {
    const pagePath = path.join(path.resolve(wikiDir), 'Scope-and-Status.md');
    if (!exists(pagePath)) issues.push(`Wiki checkout has no Scope-and-Status.md: ${pagePath}`);
    else {
      const page = normalize(readFile(pagePath));
      const snapshot = exists(snapshotPath) ? normalize(readFile(snapshotPath)) : '';
      wikiChecked = pagePath;
      if (page !== snapshot) issues.push(`actual Wiki Scope-and-Status.md differs from ${WIKI_SNAPSHOT} snapshot`);
      const got = extractModuleStatus(page);
      if (!got.ok) issues.push(`Wiki page: ${got.issues.join('; ')}`);
    }
  }
  return { ok: issues.length === 0, issues, expected, wikiChecked };
}

function parseArgs(argv) {
  let wikiDir = process.env.SOULHEART_WIKI_DIR || null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--wiki') wikiDir = argv[++i] ?? '';
    else if (argv[i] === '--json') { /* accepted for consistency */ }
    else throw new Error(`unknown argument: ${argv[i]}`);
  }
  if (wikiDir === '') throw new Error('--wiki requires a directory');
  return { wikiDir };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { wikiDir } = parseArgs(process.argv.slice(2));
    const result = checkModuleStatus({ wikiDir });
    if (!result.ok) {
      console.error(result.issues.join('\n'));
      process.exitCode = 1;
    } else {
      console.log(`module status consistency: ${Object.keys(result.expected).length} modules match Dashboard manifest, README (zh/en), module-status doc and Wiki source snapshot${result.wikiChecked ? ' + local Wiki checkout' : ''}.`);
    }
  } catch (error) {
    console.error(error?.message ?? String(error));
    process.exitCode = 2;
  }
}
