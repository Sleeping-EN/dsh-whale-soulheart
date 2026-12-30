#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  releaseInfo,
  readmeEntryContext,
  installCommandVersions,
  sourceZipVersions,
  userGuideLinks,
} from './lib/release-info.mjs';
import { checkReadmeProse } from './lib/readme-quality.mjs';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
let root = defaultRoot;
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--root') {
    const value = args[i + 1];
    if (!value) {
      process.stderr.write('用法：node scripts/check-readme.mjs [--root <仓库副本>]\n');
      process.exit(2);
    }
    root = path.resolve(value);
    i += 1;
  } else if (args[i] === '--help' || args[i] === '-h') {
    process.stdout.write('用法：node scripts/check-readme.mjs [--root <仓库副本>]\n');
    process.exit(0);
  } else {
    process.stderr.write(`未知参数：${args[i]}\n`);
    process.exit(2);
  }
}

const errors = [];
function fail(file, message) {
  errors.push(`${file}: ${message}`);
}

function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

function exists(relativePath) {
  return fs.existsSync(path.join(root, relativePath));
}

function rel(file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function stripCode(text) {
  const out = [];
  let inFence = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      out.push('');
    } else {
      out.push(inFence ? '' : line);
    }
  }
  return out.join('\n').replace(/`[^`\n]*`/g, '');
}

let pkg;
try {
  pkg = JSON.parse(read('package.json'));
} catch (error) {
  process.stderr.write(`无法读取 package.json：${error.message}\n`);
  process.exit(1);
}
const version = pkg.version;
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  fail('package.json', `version 不是可用的发布版本：${version}`);
}
const packageInfo = releaseInfo(version);
const readmeEntry = readmeEntryContext({ root, packageVersion: version });
for (const issue of readmeEntry.issues) fail('README.md', `公开稳定版入口无法确定：${issue}`);
const readmeVersion = readmeEntry.entryVersion ?? version;
const info = releaseInfo(readmeVersion);
const changelogArchiveUrl = 'https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/CHANGELOG-archive-4.3.1-and-earlier.md';

const sections = [
  {
    id: 'identity',
    zh: 'Soulheart',
    en: 'Soulheart',
    level: 1,
    label: '项目标识',
    links: [
      ['README.md', '语言切换'],
      [info.userGuide, '当前版本安装指南（顶部）'],
      ['https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki', 'Wiki（顶部）'],
      ['CHANGELOG.md', '更新日志（顶部）'],
      ['docs/credits.md', '致谢（顶部）'],
      ['https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE', 'MIT License（顶部）'],
    ],
  },
  {
    id: 'experience',
    zh: '从一次心跳开始',
    en: 'Starting with one heartbeat',
    level: 2,
    label: '实际体验',
    links: [
      ['.github/assets/readme/soulheart-routine-preview.png', '4.2.2 作息历史截图'],
      ['.github/assets/readme/soulheart-mood-preview.png', '4.3.1 心情历史截图'],
    ],
  },
  {
    id: 'quickstart',
    zh: '第一次使用',
    en: 'First steps',
    level: 2,
    label: '快速开始',
    links: [
      [info.userGuide, '公开稳定版完整安装、升级与回退指南'],
      ['docs/document-mode.md', 'Document Mode 指南'],
      ['docs/dual-modes.md', '双模式定位与边界'],
      ['docs/local-tools.md', '本地状态工具说明'],
    ],
  },
  {
    id: 'capabilities',
    zh: '想从哪里开始',
    en: 'Where to begin',
    level: 2,
    label: '能力与路线',
    links: [
      ['docs/a-h-module-status.md', 'A–J 模块状态'],
      ['ROADMAP.md', 'Roadmap'],
      ['protocol/README.md', '开放协议'],
      ['docs/README.md', '文档目录'],
      ['CHANGELOG.md', '版本历史'],
    ],
  },
  {
    id: 'origin',
    zh: '最初的 600 字',
    en: 'The first 600 characters',
    level: 2,
    label: '起源与致谢',
    links: [
      ['https://github.com/Ethostella', 'Ethostella 链接'],
      ['https://github.com/Haixing-Xiaoxi', '海星链接'],
      ['docs/credits.md', '完整 Credits 入口'],
      ['CHANGELOG.md', '历史入口'],
      [changelogArchiveUrl, '从第一版看起（完整历史归档）'],
    ],
  },
  {
    id: 'community',
    zh: '一起参与',
    en: 'Get involved',
    level: 2,
    label: '社区与许可',
    links: [
      ['https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose', 'Issues'],
      ['https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions', 'Discussions'],
      ['CONTRIBUTING.md', '贡献指南'],
      ['https://space.bilibili.com/3546767008205600', 'B 站主页'],
      ['https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU', '抖音主页'],
      ['https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE', 'MIT License'],
      ['docs/credits.md', '完整署名与致谢'],
    ],
  },
];
const expectedIds = sections.map((section) => section.id);

const languageDocs = [
  { key: 'zh', file: 'README.md' },
  { key: 'en', file: 'README.en.md' },
];

function canonicalLink(target) {
  return target
    .replace(/^<|>$/g, '')
    .split('#')[0]
    .replace(/^\.\//, '')
    .replace(/\.en\.md$/, '.md');
}

function markdownLinks(text) {
  return [...text.matchAll(/\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((match) => match[1]);
}

const docs = {};
for (const lang of languageDocs) {
  let raw;
  try {
    raw = read(lang.file);
  } catch (error) {
    fail(lang.file, `无法读取：${error.message}`);
    continue;
  }
  const text = stripCode(raw);
  const matches = [...text.matchAll(/<!--\s*readme:section\s+([a-z0-9-]+)\s*-->/gi)];
  const ids = matches.map((match) => match[1].toLowerCase());
  const missing = expectedIds.filter((id) => !ids.includes(id));
  const unknown = ids.filter((id) => !expectedIds.includes(id));
  const duplicated = ids.filter((id, index) => ids.indexOf(id) !== index);
  for (const id of missing) fail(lang.file, `缺少章节标记 readme:section ${id}`);
  for (const id of unknown) fail(lang.file, `发现未知章节标记 readme:section ${id}`);
  for (const id of [...new Set(duplicated)]) fail(lang.file, `章节标记 readme:section ${id} 重复`);
  if (missing.length === 0 && unknown.length === 0 && duplicated.length === 0 && ids.join(',') !== expectedIds.join(',')) {
    fail(lang.file, `章节顺序错误：应为 ${expectedIds.join(' → ')}；实际为 ${ids.join(' → ')}`);
  }

  const blocks = {};
  for (let i = 0; i < matches.length; i += 1) {
    const id = matches[i][1].toLowerCase();
    if (blocks[id]) continue;
    const start = matches[i].index + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    blocks[id] = text.slice(start, end);
  }
  docs[lang.key] = { file: lang.file, raw, text, ids, blocks };
  const prose = checkReadmeProse(raw, {
    language: lang.key,
    packageVersion: version,
    stableVersion: readmeVersion,
  });
  for (const issue of prose.issues) fail(lang.file, `第 ${issue.line} 行 ${issue.message}`);
}

function headings(block) {
  return block
    .split(/\r?\n/)
    .map((line) => /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line))
    .filter(Boolean)
    .map((match) => ({ level: match[1].length, text: match[2].trim() }));
}

for (const lang of languageDocs) {
  const doc = docs[lang.key];
  if (!doc) continue;
  for (const section of sections) {
    const block = doc.blocks[section.id];
    if (block === undefined) continue;
    const all = headings(block);
    const h1 = all.filter((heading) => heading.level === 1).map((heading) => heading.text);
    const h2 = all.filter((heading) => heading.level === 2).map((heading) => heading.text);
    if (section.id === 'identity') {
      if (h1.length !== 1 || h1[0] !== 'Soulheart') fail(doc.file, `项目标识标题应为唯一的 # Soulheart，实际为 ${JSON.stringify(h1)}`);
      if (h2.length !== 0) fail(doc.file, `项目标识不能包含 ## 章节：${h2.join('；')}`);
    } else {
      if (h1.length !== 0) fail(doc.file, `章节 ${section.id} 不应有 H1 标题：${h1.join('；')}`);
      const expectedHeading = section[lang.key];
      if (h2.length !== 1 || h2[0] !== expectedHeading) {
        fail(doc.file, `章节 ${section.id} 的标题应为「${expectedHeading}」，实际为 ${JSON.stringify(h2)}`);
      }
    }

    const links = markdownLinks(block).map(canonicalLink);
    const linkSet = new Set(links);
    for (const [target, label] of section.links) {
      if (!linkSet.has(canonicalLink(target))) {
        fail(doc.file, `章节 ${section.id} 缺少必需入口「${label}」：${target}`);
      }
    }
    if (section.id === 'identity' || section.id === 'quickstart') {
      const guideLinks = userGuideLinks(block);
      const wrongGuides = guideLinks.filter((link) => link !== info.userGuide && link !== info.userGuideEn);
      if (wrongGuides.length > 0) {
        fail(doc.file, `章节 ${section.id} 的用户指南入口必须是公开稳定版 ${info.userGuide}；实际指向 ${JSON.stringify([...new Set(wrongGuides)])}`);
      }
    }

    const images = [...block.matchAll(/!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)];
    for (const image of images) {
      const alt = image[1].trim();
      const target = image[2].replace(/^<|>$/g, '');
      if (alt.length < 5) fail(doc.file, `图片缺少有意义的替代文本：${target}`);
      if (/^https?:/i.test(target)) fail(doc.file, `README 图片不应依赖外部 URL：${target}`);
      const file = path.resolve(path.dirname(path.join(root, doc.file)), target.split(/[?#]/)[0]);
      if (!fs.existsSync(file)) fail(doc.file, `图片文件不存在：${target}`);
    }
    if (section.id === 'experience' && images.length === 0) {
      fail(doc.file, '实际体验章节缺少实机截图（无合适素材时可先用文字例子，但交付候选必须有图）');
    }
  }

  const identity = doc.blocks.identity ?? '';
  const identityLinks = markdownLinks(identity).map(canonicalLink);
  const releaseUrl = `https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v${readmeVersion}`;
  const npmUrl = `https://www.npmjs.com/package/dsh-whale-soulheart/v/${readmeVersion}`;
  const releaseLinks = identityLinks.filter((target) => /\/releases\/tag\/v\d/.test(target));
  const npmLinks = identityLinks.filter((target) => target.includes('npmjs.com/package/dsh-whale-soulheart/v/'));
  if (releaseLinks.length !== 1 || releaseLinks[0] !== releaseUrl) {
    fail(doc.file, `项目标识应只有公开稳定版 Release 链接 ${releaseUrl}；实际为 ${JSON.stringify(releaseLinks)}`);
  }
  if (npmLinks.length !== 1 || npmLinks[0] !== npmUrl) {
    fail(doc.file, `项目标识应只有公开稳定版 npm 链接 ${npmUrl}；实际为 ${JSON.stringify(npmLinks)}`);
  }
  if (!doc.raw.includes(`**${readmeVersion}**`)) {
    fail(doc.file, `顶部公开稳定版缺少加粗版本号 **${readmeVersion}**`);
  }

  const quickstartSource = doc.raw;
  const modePath = path.join(root, 'docs/document-mode.md');
  const prompt = fs.existsSync(modePath) ? fs.readFileSync(modePath, 'utf8') : '';
  if (!prompt.includes('给正在读这份文档的 DSH 助手') || !prompt.includes('个人运行提示词') ||
      !prompt.includes('无需安装 Soulheart 插件') || !prompt.includes('新会话') ||
      /无需 DSH 的独立使用方式|不连接 DSH、不需要安装插件/.test(prompt)) {
    fail(doc.file, 'Document Mode 需要直接交给 DSH 的配置提示词、预览和新会话验证说明');
  }
  if (!quickstartSource.includes(`dsh plugin --profile <profile> add dsh-whale-soulheart@${readmeVersion}`)) {
    fail(doc.file, `DSH 安装示例没有使用公开稳定版 dsh-whale-soulheart@${readmeVersion}`);
  }
  const wrongInstallVersions = [...new Set(installCommandVersions(quickstartSource).filter((v) => v !== readmeVersion))];
  if (wrongInstallVersions.length > 0) {
    fail(doc.file, `包含非公开稳定版的 DSH 安装命令：${JSON.stringify(wrongInstallVersions)}`);
  }
  if (!quickstartSource.includes(`archive/refs/tags/v${readmeVersion}.zip`)) {
    fail(doc.file, `源码 zip 链接没有使用公开稳定版 v${readmeVersion}`);
  }
  const wrongZipVersions = [...new Set(sourceZipVersions(quickstartSource).filter((v) => v !== readmeVersion))];
  if (wrongZipVersions.length > 0) {
    fail(doc.file, `包含非公开稳定版的源码 zip 链接：${JSON.stringify(wrongZipVersions)}`);
  }
  const startBlock = quickstartSource.split('<!-- readme:section quickstart -->')[1]?.split('<!-- readme:section')[0] ?? '';
  if (!/\]\(docs\/document-mode\.md\)/.test(startBlock) || !/提示词|configuration prompt/i.test(startBlock) || !/预览|preview/i.test(startBlock) || !/DSH/.test(startBlock)) {
    fail(doc.file, '缺少 DSH 长提示词文档入口或配置预览');
  }
  if (!/\]\(docs\/dual-modes\.md\)/.test(startBlock)) {
    fail(doc.file, '缺少双模式能力差异与验收标准入口');
  }
  if (/没有 DSH 时可用独立文档模式|独立文档模式不连接 DSH|Without DSH, you can still use Document Mode|Document Mode does not connect to DSH/i.test(quickstartSource)) {
    fail(doc.file, '本地文件工具不能代替 DSH 文档模式');
  }
  if (!quickstartSource.includes('Node.js 22')) {
    fail(doc.file, '快速开始缺少 Node.js 22 前提');
  }
  if (!quickstartSource.includes('document-mode.mjs init') || !quickstartSource.includes('document-mode.mjs read')) {
    fail(doc.file, '快速开始时缺少 本地文件工具的 init/read 示例');
  }
  if (typeof pkg.engines?.dsh !== 'string' || !pkg.engines.dsh) {
    fail('package.json', 'engines.dsh 缺失');
  } else if (!quickstartSource.includes(pkg.engines.dsh)) {
    fail(doc.file, `快速开始缺少声明的 DSH 兼容范围（${pkg.engines.dsh}）`);
  }

  const origin = doc.blocks.origin ?? '';
  if (!origin.includes('Ethostella') || !origin.includes('Haixing-Xiaoxi')) {
    fail(doc.file, '起源与致谢缺少 Ethostella 或海星姓名/链接');
  }
}

if (docs.zh && docs.en) {
  for (const section of sections) {
    const zh = markdownLinks(docs.zh.blocks[section.id] ?? '').map(canonicalLink).sort();
    const en = markdownLinks(docs.en.blocks[section.id] ?? '').map(canonicalLink).sort();
    if (JSON.stringify(zh) !== JSON.stringify(en)) {
      const missing = en.filter((target, index) => zh.filter((x) => x === target).length <= index);
      const extra = zh.filter((target, index) => en.filter((x) => x === target).length <= index);
      fail('README.en.md', `章节 ${section.id} 的链接集合与 README.md 不一致；英文缺少 ${JSON.stringify([...new Set(missing)])}，英文多出 ${JSON.stringify([...new Set(extra)])}`);
    }
  }
}

if (version) {
  const majorMinor = version.split('.').slice(0, 2).join('.');
  for (const suffix of ['.md', '.en.md']) {
    const releaseNotes = `docs/${majorMinor}/${version}-release-notes${suffix}`;
    if (!exists(releaseNotes)) fail(releaseNotes, '缺少当前版本的 Release Notes 候选');
  }
  for (const guide of [packageInfo.userGuide, packageInfo.userGuideEn]) {
    if (!exists(guide)) fail(guide, '缺少当前版本的用户指南');
  }
  let changelog = '';
  try {
    changelog = read('CHANGELOG.md');
  } catch {
    fail('CHANGELOG.md', '无法读取');
  }
  if (changelog && !changelog.includes(`## [${version}] - `)) {
    fail('CHANGELOG.md', `没有找到当前版本 ${version} 的版本标题`);
  }
}

if (errors.length > 0) {
  process.stderr.write(`README 检查未通过，共 ${errors.length} 项：\n`);
  for (const error of errors) process.stderr.write(`- ${error}\n`);
  process.exit(1);
}

const imageCount = Object.values(docs).reduce((sum, doc) => sum + [...doc.text.matchAll(/!\[([^\]\n]*)\]\(([^)\s]+)/g)].length, 0);
process.stdout.write(`README 检查通过：2 个语言版本，${sections.length} 个固定章节，公开稳定版 ${readmeVersion}（包版本 ${version}，${readmeEntry.stage ?? 'unknown'}），${imageCount} 张图片。\n`);
