import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare as compareSemverValues } from 'semver';
import { readmeEntryContext } from './lib/release-info.mjs';
import { findVersionedLinkMismatches } from './lib/readme-quality.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const stats = { markdown: 0, links: 0, json: 0 };
const VERSIONED_ENTRY_DOCS = new Set([
  'README.md', 'README.en.md', 'CONTRIBUTING.md', 'ROADMAP.md',
  'docs/README.md', 'docs/a-h-module-status.md', 'docs/dual-modes.md',
  'docs/versioning.md', 'docs/maintenance/readme-style.md',
]);

function rel(file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function fail(file, message) {
  errors.push(`${file}: ${message}`);
}

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries.flatMap((entry) => {
    if (entry.name === '.git' || entry.name === 'node_modules') return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function stripCode(text) {
  const withoutFences = [];
  let inFence = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      withoutFences.push('');
    } else {
      withoutFences.push(inFence ? '' : line);
    }
  }
  if (inFence) return { text: withoutFences.join('\n'), unterminatedFence: true };
  return {
    text: withoutFences.join('\n').replace(/`[^`\n]*`/g, ''),
    unterminatedFence: false,
  };
}

const files = walk(root);
const markdownFiles = files.filter((file) => file.endsWith('.md'));
const jsonFiles = files.filter((file) => file.endsWith('.json'));

for (const file of jsonFiles) {
  stats.json += 1;
  try {
    JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    fail(rel(file), `JSON 解析失败：${error.message}`);
  }
}

for (const file of markdownFiles) {
  stats.markdown += 1;
  const relative = rel(file);
  const raw = fs.readFileSync(file, 'utf8');
  const { text, unterminatedFence } = stripCode(raw);
  if (unterminatedFence) fail(relative, '有未闭合的代码围栏');

  const placeholderPattern = /<(?:助手名|主人|你的定时任务 id)>/;
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (placeholderPattern.test(line)) {
      fail(relative, `第 ${index + 1} 行有未用反引号包住的占位符，GitHub 可能把它当 HTML 标签`);
    }
  }

  for (const match of raw.matchAll(/\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1].replace(/^<|>$/g, '');
    stats.links += 1;
    if (
      /^(https?:|mailto:|#)/.test(target)
      || target.includes('/issues')
      || target.includes('/discussions')
    ) {
      continue;
    }
    const localPath = decodeURIComponent(target.split(/[?#]/)[0]);
    if (!localPath) continue;
    const resolved = path.resolve(path.dirname(file), localPath);
    if (!fs.existsSync(resolved)) {
      fail(relative, `本地链接目标不存在：${target}`);
    }
  }
  if (VERSIONED_ENTRY_DOCS.has(relative)) {
    for (const issue of findVersionedLinkMismatches(raw).issues) {
      fail(relative, `第 ${issue.line} 行版本链接不一致：${issue.message}`);
    }
  }
}

let pkg;
try {
  pkg = JSON.parse(read('package.json'));
} catch {
  pkg = null;
}

if (!pkg) {
  fail('package.json', '无法读取');
} else {
  const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
  if (!semver.test(pkg.version)) fail('package.json', `version 不是合法 SemVer：${pkg.version}`);
  if (pkg.name !== 'dsh-whale-soulheart') fail('package.json', `name 应为 dsh-whale-soulheart，当前是 ${pkg.name}`);
  if (pkg.license !== 'MIT') fail('package.json', 'license 应为 MIT');
  if (!String(pkg.repository?.url ?? '').includes('Sleeping-EN/dsh-whale-soulheart')) {
    fail('package.json', 'repository.url 没有指向 Sleeping-EN/dsh-whale-soulheart');
  }
  if (!String(pkg.bugs?.url ?? '').includes('Sleeping-EN/dsh-whale-soulheart/issues')) {
    fail('package.json', 'bugs.url 没有指向仓库 Issues');
  }

  const changelog = read('CHANGELOG.md');
  if (!changelog.includes(`## [${pkg.version}] - `)) {
    fail('CHANGELOG.md', `没有找到 ${pkg.version} 的版本标题`);
  }
  const headingVersions = [...changelog.matchAll(/^## \[(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]/gm)].map((m) => m[1]);
  if (headingVersions[0] !== pkg.version) {
    fail('CHANGELOG.md', `最新版本应是 ${pkg.version}，当前最新标题是 ${headingVersions[0]}`);
  }
  const compareSemver = (left, right) => compareSemverValues(left, right);
  for (let i = 1; i < headingVersions.length; i += 1) {
    if (compareSemver(headingVersions[i - 1], headingVersions[i]) <= 0) {
      fail('CHANGELOG.md', `${headingVersions[i - 1]} 应排在 ${headingVersions[i]} 之前`);
    }
  }

  const readme = read('README.md');
  const readmeEntry = readmeEntryContext({ root, packageVersion: pkg.version });
  for (const issue of readmeEntry.issues) fail('README.md', `公开稳定版入口无法确定：${issue}`);
  const entryVersion = readmeEntry.entryVersion ?? pkg.version;
  if (!readme.includes(`**${entryVersion}**`)) {
    fail('README.md', `没有找到 README 公开稳定版入口 **${entryVersion}**（包版本 ${pkg.version}）`);
  }
  if (!read(`LICENSE`).includes('MIT License')) fail('LICENSE', '缺少 MIT License 标题');
  if (!read(`LICENSE`).includes('Copyright (c) 2026 晟恩')) fail('LICENSE', '版权行与确认结果不一致');

  for (const entry of pkg.files ?? []) {
    if (entry.startsWith('!')) continue;
    if (!fs.existsSync(path.join(root, entry))) {
      fail('package.json', `files 中列出的路径不存在：${entry}`);
    }
  }

  for (const template of [
    '.github/ISSUE_TEMPLATE/bug_report.yml',
    '.github/ISSUE_TEMPLATE/feature_request.yml',
  ]) {
    if (!fs.existsSync(path.join(root, template))) fail(template, '缺少 Issue 表单');
  }
}

for (const file of files) {
  const relative = rel(file);
  const raw = fs.readFileSync(file, 'utf8');
  if (/schedule-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(raw)) {
    fail(relative, '发现疑似真实定时任务 id，请替换成 <你的定时任务 id>');
  }
  if (/session-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(raw)) {
    fail(relative, '发现疑似真实会话 id');
  }
}

const rhythm = JSON.parse(read('examples/rhythm.json'));
const requiredRhythmFields = [
  'date', 'sleep_at', 'wake_at', 'last_speak', 'mood', 'dream', 'sleep_quality',
  'pending', 'dates', 'today_plan', 'next_question', 'diary_last',
];
for (const field of requiredRhythmFields) {
  if (!(field in rhythm)) fail('examples/rhythm.json', `示例缺少字段 ${field}`);
}

if (errors.length > 0) {
  process.stderr.write(`检查未通过，共 ${errors.length} 项：\n`);
  for (const error of errors) process.stderr.write(`- ${error}\n`);
  process.exit(1);
}

process.stdout.write(
  `检查通过：${stats.markdown} 个 Markdown 文件，${stats.links} 个链接，${stats.json} 个 JSON 文件。\n`,
);
