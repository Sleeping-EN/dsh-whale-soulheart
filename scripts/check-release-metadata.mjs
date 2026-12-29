#!/usr/bin/env node
/**
 * Long-term release metadata check (UI-002 / UI-003).
 * Keeps the plugin introduction, Dashboard-facing copy, README capabilities,
 * npm package metadata and the locally rendered DSH detail document aligned.
 * No network and no extra dependencies.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const stalePhrases = [
  '心跳只读', 'Heartbeat is read-only', 'A–H 与记忆未接入', 'A–H and memory are not connected',
  'B–H 与记忆未接入', '专用心情流程仍在规划中', 'a dedicated mood workflow is still planned',
  '文档协议 · 未接入', 'Documented · not connected',
  '不发送主动消息', 'sends no external proactive messages',
];

function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 24 || b.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), bytes: b.length };
}

function detailCheck(rel) {
  const issues = [];
  if (typeof rel !== 'string' || !rel.startsWith('docs/') || rel.includes('..') || !rel.endsWith('.md')) {
    return [`invalid meta.detail path: ${JSON.stringify(rel)}`];
  }
  if (!exists(rel)) return [`missing detail document: ${rel}`];
  if (fs.statSync(path.join(ROOT, rel)).size > 1024 * 1024) issues.push(`${rel}: detail document exceeds Host 1 MiB detailMaxBytes`);
  const text = read(rel).replace(/\r\n/g, '\n');
  const lines = text.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length !== 1) issues.push(`${rel}: detail document must be exactly one image line`);
  const m = /^!\[[^\]]+\]\(([^)]+)\)$/.exec(lines[0]?.trim() ?? '');
  if (!m) issues.push(`${rel}: detail document line is not one Markdown image with alt text`);
  else {
    const target = m[1].trim();
    if (/^[a-z]+:/i.test(target) || target.startsWith('/') || target.includes('..') || !/\.(png|jpe?g|webp)$/i.test(target)) {
      issues.push(`${rel}: detail image must be a local package-relative image, got ${target}`);
    } else if (!exists(path.posix.join(path.posix.dirname(rel), target))) {
      issues.push(`${rel}: missing packaged detail image ${target}`);
    } else {
      const img = path.join(ROOT, path.posix.dirname(rel), target);
      const size = fs.statSync(img).size;
      if (size > 5 * 1024 * 1024) issues.push(`${rel}: detail image exceeds Host 5 MiB limit`);
      const png = pngSize(img);
      if (!png) issues.push(`${rel}: detail image is not a valid PNG`);
    }
  }
  return issues;
}

export function checkReleaseMetadata({ root = ROOT, runPack = true } = {}) {
  const issues = [];
  const pkg = JSON.parse(read('package.json'));
  const zh = JSON.parse(read('locale/zh.json')).meta;
  const en = JSON.parse(read('locale/en.json')).meta;
  if (pkg.description !== zh.description) issues.push('package.json description must equal locale/zh.json meta.description');
  for (const [name, meta, required] of [
    ['zh', zh, ['本地优先', 'DSH 长提示词文档模式', 'DSH 原生插件模式', 'C 心情', '双主体', '独立账本', 'A 模块', '内部心跳', 'H 记忆', '视角', '完整知识库未接入', 'J 知识', '主动联系默认关闭', '原生会话通知', '无已读回执', '尚未验证', '不迁移旧授权']],
    ['en', en, ['local-first', 'Document Mode', 'native plugin', 'C mood', 'dual-subject', 'separate ledgers', 'internal heartbeat', 'H memory', 'perspective', 'complete knowledge base', 'J knowledge', 'proactive contact is off by default', 'native session notice', 'no read receipt', 'unverified', 'legacy grants are not migrated']],
  ]) {
    if (meta?.title !== 'Soulheart') issues.push(`locale/${name}.json meta.title must be Soulheart`);
    if (typeof meta?.description !== 'string') issues.push(`locale/${name}.json meta.description missing`);
    else for (const phrase of required) if (!meta.description.includes(phrase)) issues.push(`locale/${name}.json description lacks: ${phrase}`);
    for (const phrase of stalePhrases) if (String(meta?.description ?? '').includes(phrase)) issues.push(`locale/${name}.json still says: ${phrase}`);
  }
  issues.push(...detailCheck(zh.detail).map((x) => `zh ${x}`));
  issues.push(...detailCheck(en.detail).map((x) => `en ${x}`));

  for (const file of ['README.md', 'README.en.md', 'package.json']) {
    const text = read(file);
    for (const phrase of stalePhrases) if (text.includes(phrase)) issues.push(`${file} still contains stale phrase: ${phrase}`);
  }
  for (const [file, phrases] of [
    ['README.md', ['独立账本', '主动联系默认关闭', '原生会话通知', '视角']],
    ['README.en.md', ['separate ledgers', 'proactive contact is off by default', 'native session notice', 'perspective']],
  ]) {
    for (const phrase of phrases) {
      if (!read(file).includes(phrase)) issues.push(`${file} capability text does not mention: ${phrase}`);
    }
  }
  const client = read('src/client/index.js');
  if (!client.includes("'module.field.runtime'") || !client.includes('module.capabilityStage')) {
    issues.push('Dashboard must render separate implementation/enablement/authorization/runtime fields from module.capabilityStage');
  }
  for (const phrase of ['这一版原型做什么', '仍未接入', 'Phase 0 的作用域与可靠性决策', 'What this phase does', 'Still not connected', 'Phase 0 scope and reliability decisions']) {
    if (client.includes(phrase)) issues.push(`Dashboard still contains stale prototype copy: ${phrase}`);
  }
  if (!client.includes("'header.lead': '当前个体、一键暂停、集中授权与按需工具，都在本地完成。'")) issues.push('Dashboard Chinese header lead is not updated');
  if (!client.includes("'header.lead': 'Current individual, one-click pause, authorizations and on-demand tools, all local.'")) issues.push('Dashboard English header lead is not updated');

  if (pkg.exports?.['./icon'] !== './icon.png') issues.push('package exports ./icon must stay ./icon.png');
  if (!Array.isArray(pkg.files) || !pkg.files.includes('icon.png')) issues.push('files must include icon.png');
  if (!exists('icon.png')) issues.push('icon.png missing'); else { const s = pngSize(path.join(ROOT, 'icon.png')); if (!s || s.width !== 512 || s.height !== 512) issues.push('icon.png must remain the 512x512 Lumen whale logo'); }
  if (!client.includes('HEART_PATH') || !client.includes('function SidebarIcon')) issues.push('existing heart sidebar icon source missing');
  if (!fs.readFileSync(path.join(ROOT, 'scripts/document-mode-mood-ui.mjs'), 'utf8').includes('C 心情')) issues.push('Document Mode C page title missing');

  if (runPack) {
    if (!Array.isArray(pkg.files) || !pkg.files.includes('locale')) issues.push('package files must include locale');
    if (pkg.files?.includes('docs')) issues.push('package files must use an explicit docs allowlist, not the whole docs directory');
    const npmCli = process.env.npm_execpath;
    const args = [npmCli, 'pack', '--dry-run', '--json', '--ignore-scripts'];
    let r;
    if (npmCli) r = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 30000 });
    else if (process.platform === 'win32') r = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm pack --dry-run --json --ignore-scripts'], { cwd: root, encoding: 'utf8', timeout: 30000 });
    else r = spawnSync('npm', args.slice(1), { cwd: root, encoding: 'utf8', timeout: 30000 });
    if (r.status !== 0) issues.push(`npm pack --dry-run failed: ${(r.stderr || r.error?.message || '').slice(0, 500)}`);
    else {
      try {
        const start = r.stdout.indexOf('[');
        const pack = JSON.parse(r.stdout.slice(start));
        const names = new Set((pack[0]?.files ?? []).map((f) => String(f.path).replaceAll('\\', '/')));
        for (const need of ['README.md', 'README.en.md', 'package.json', 'locale/zh.json', 'locale/en.json', en.detail, zh.detail, path.posix.join(path.posix.dirname(en.detail), /\(([^)]+)\)/.exec(read(en.detail))[1])]) {
          if (!names.has(need)) issues.push(`npm pack is missing ${need}`);
        }
        if (names.size === 0) issues.push('npm pack returned no files');
      } catch (error) { issues.push(`could not parse npm pack output: ${error.message}`); }
    }
  }
  return { ok: issues.length === 0, issues };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkReleaseMetadata();
  if (!result.ok) { console.error(result.issues.join('\n')); process.exitCode = 1; }
  else console.log('release metadata consistency: locale/package/Dashboard/README/npm pack/detail image checks passed.');
}
