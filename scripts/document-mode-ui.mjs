#!/usr/bin/env node
/**
 * Soulheart Local Tools local UI.
 *
 * A Node-only, loopback HTTP server plus one self-contained page. It never
 * imports DSH host/plugin code. Writes go through the same state validator,
 * state-file lock/backup/atomic-write primitive and content revision checks as
 * the Local Tools CLI.
 */
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fsp from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseJsonText, parseStateText, validateStateObject } from '../protocol/validate-rhythm.mjs';
import { contentRevision, writeStateAtomically, writeStateTextAtomically } from '../src/host/state-file.js';
import { buildReadiness, collectRuntimeInfo } from '../src/core/readiness.js';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';
import { cMoodLedgerPaths, readCMoodLedger } from '../src/host/c-mood-store.js';
import { defaultSettingsPath } from '../src/host/settings-store.js';
import { MOOD_HTML } from './document-mode-mood-ui.mjs';

const PACKAGE = JSON.parse(await fsp.readFile(new URL('../package.json', import.meta.url), 'utf8'));
const EDIT_FIELDS = ['date', 'sleep_at', 'wake_at', 'today_plan', 'pending', 'mood', 'dream', 'sleep_quality', 'next_question'];
const MAX_BODY = 4 * 1024 * 1024;
const MAX_IMPORT_BYTES = 1024 * 1024;
const MAX_BACKUPS = 30;

class HttpError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    Object.assign(this, extra);
  }
}

function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function makeInitialState(now = new Date()) {
  return {
    schema_version: 1,
    date: localDate(now),
    sleep_at: '23:00',
    wake_at: '07:00',
    last_speak: now.toISOString(),
  };
}

function shortIssues(issues = []) {
  return issues.slice(0, 12).map((issue) => `${issue.path ?? '?'}: ${issue.code ?? 'invalid'}`);
}

function defaultFile() {
  return path.join(os.homedir(), 'Documents', 'Soulheart', 'rhythm.json');
}

async function readCurrent(filePath) {
  let text;
  try {
    text = await fsp.readFile(filePath, 'utf8');
  } catch (error) {
    return { status: error?.code === 'ENOENT' || error?.code === 'ENOTDIR' ? 'missing' : 'unreadable' };
  }
  let document;
  try {
    document = parseJsonText(text);
  } catch {
    return { status: 'invalid-json' };
  }
  const validation = validateStateObject(document);
  if (!validation.ok) {
    return {
      status: validation.code === 'incompatible-version' ? 'incompatible-version' : 'invalid-shape',
      issues: shortIssues(validation.issues),
    };
  }
  return { status: 'ok', document, revision: contentRevision(text) };
}

async function listBackups(filePath) {
  const directory = path.dirname(filePath);
  const prefix = `${path.basename(filePath)}.bak-`;
  let entries;
  try {
    entries = await fsp.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw new HttpError(500, 'backups-failed', '无法读取备份目录。');
  }
  const backups = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.startsWith(prefix)) continue;
    try {
      const stat = await fsp.stat(path.join(directory, entry.name));
      backups.push({ name: entry.name, bytes: stat.size, modifiedAt: stat.mtime.toISOString() });
    } catch { /* an entry vanished or became unreadable */ }
  }
  backups.sort((left, right) => Date.parse(right.modifiedAt) - Date.parse(left.modifiedAt) || left.name.localeCompare(right.name));
  return backups.slice(0, MAX_BACKUPS);
}

function readinessFor(filePath, current) {
  const state = {
    status: current.status,
    source: { path: filePath, displayPath: path.basename(filePath), basis: 'argument' },
    settings: null,
  };
  return buildReadiness({
    version: PACKAGE.version,
    engines: PACKAGE.engines,
    peerDependencies: PACKAGE.peerDependencies,
    runtime: collectRuntimeInfo(),
    state,
    modes: { document: true, plugin: false },
    suggestedPath: filePath,
  });
}

async function buildSnapshot(filePath) {
  const current = await readCurrent(filePath);
  let state;
  if (current.status === 'ok') {
    state = { status: 'ok', data: current.document, revision: current.revision };
  } else if (current.status === 'missing') {
    state = { status: 'missing' };
  } else {
    state = { status: current.status, issues: current.issues ?? [] };
  }
  const readiness = readinessFor(filePath, current);
  return {
    ok: true,
    file: filePath,
    state,
    readiness: {
      overall: readiness.overall,
      nextStep: readiness.nextStep,
      data: readiness.data,
      runtime: readiness.runtime,
    },
    initPreview: current.status === 'missing' ? makeInitialState() : null,
    backups: await listBackups(filePath),
  };
}

function normalizeEdits(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new HttpError(400, 'invalid-edits', '修改内容格式不正确。');
  }
  const entries = Object.entries(raw);
  if (entries.length === 0) throw new HttpError(400, 'no-edits', '还没有任何改动。');
  for (const [field] of entries) {
    if (!EDIT_FIELDS.includes(field)) throw new HttpError(400, 'invalid-field', `不能通过此界面修改字段：${field}`);
  }
  return Object.fromEntries(entries);
}

async function prepareEdit(filePath, body) {
  const current = await readCurrent(filePath);
  if (current.status !== 'ok') {
    throw new HttpError(409, 'state-not-editable', '当前数据文件不是可编辑的有效状态，取消操作或先修复/恢复备份。');
  }
  if (typeof body.baseRevision !== 'string' || body.baseRevision !== current.revision) {
    throw new HttpError(409, 'revision-conflict', '文件已被其他程序修改，请重新读取后再预览。');
  }
  const edits = normalizeEdits(body.edits);
  const next = { ...current.document, ...edits };
  const validation = validateStateObject(next);
  if (!validation.ok) {
    throw new HttpError(400, 'invalid-state', `修改后的数据不符合要求：${shortIssues(validation.issues).join('；')}`);
  }
  const changes = [];
  for (const [field, after] of Object.entries(edits)) {
    const before = Object.hasOwn(current.document, field) ? current.document[field] : undefined;
    if (JSON.stringify(before) !== JSON.stringify(after)) changes.push({ field, before, after });
  }
  if (changes.length === 0) throw new HttpError(400, 'no-changes', '任何字段都没有变化。');
  return { current, edits, next, changes };
}

async function verifyWritten(filePath, revision) {
  const text = await fsp.readFile(filePath, 'utf8');
  if (contentRevision(text) !== revision) {
    throw new HttpError(500, 'verify-failed', '写入后的读回内容与预期不一致；请检查数据文件。');
  }
  if (parseStateText(text).status !== 'ok') {
    throw new HttpError(500, 'verify-failed', '写入后的数据没有通过校验；请检查数据文件。');
  }
}

async function ensureParentDirectory(filePath) {
  try {
    await fsp.mkdir(path.dirname(filePath), { recursive: true });
  } catch {
    throw new HttpError(500, 'directory-create-failed', '无法创建数据文件夹；请检查路径是否可写。');
  }
}

async function initFile(filePath, body) {
  if (body.confirm !== true) throw new HttpError(400, 'confirmation-required', '请明确确认创建。');
  const current = await readCurrent(filePath);
  if (current.status !== 'missing') throw new HttpError(409, 'target-exists', '目标文件已经存在；此界面不会覆盖它。');
  const state = makeInitialState();
  const validation = validateStateObject(state);
  if (!validation.ok) throw new HttpError(500, 'invalid-state', shortIssues(validation.issues).join('；'));
  await ensureParentDirectory(filePath);
  const written = await writeStateAtomically(filePath, state, { expectedRevision: null });
  if (!written.ok) {
    if (written.code === 'revision-conflict') throw new HttpError(409, 'target-exists', '目标文件已经存在；此界面不会覆盖它。');
    throw new HttpError(500, written.code ?? 'write-failed', '创建失败，文件没有被覆盖。');
  }
  await verifyWritten(filePath, written.revision);
  return { ok: true, created: filePath, backupPath: written.backupPath, snapshot: await buildSnapshot(filePath) };
}

async function importFileFromUi(filePath, body) {
  if (body.confirm !== true) throw new HttpError(400, 'confirmation-required', '导入需要明确确认。');
  if (typeof body.text !== 'string') throw new HttpError(400, 'invalid-import', '没有收到要导入的 JSON 文本。');
  if (Buffer.byteLength(body.text, 'utf8') > MAX_IMPORT_BYTES) {
    throw new HttpError(413, 'import-too-large', '这个文件超过 1 MB，未导入。');
  }
  const parsed = parseStateText(body.text);
  if (parsed.status !== 'ok') {
    throw new HttpError(400, 'invalid-state', `这个文件不是有效的 Soulheart 状态（${parsed.status}）。`);
  }
  const current = await readCurrent(filePath);
  if (current.status !== 'missing') throw new HttpError(409, 'target-exists', '目标文件已经存在，不会覆盖它。要导入到别处：请在上方“文件绝对路径”里填一个尚不存在的新路径，点“切换到这个路径”，再重新导入。');
  await ensureParentDirectory(filePath);
  const written = await writeStateTextAtomically(filePath, body.text, { expectedRevision: null });
  if (!written.ok) {
    if (written.code === 'revision-conflict') throw new HttpError(409, 'target-exists', '目标文件已经存在，不会覆盖它。要导入到别处：请在上方“文件绝对路径”里填一个尚不存在的新路径，点“切换到这个路径”，再重新导入。');
    throw new HttpError(500, written.code ?? 'write-failed', '导入失败，目标文件没有被覆盖。');
  }
  await verifyWritten(filePath, written.revision);
  return { ok: true, imported: filePath, sha256: written.revision, snapshot: await buildSnapshot(filePath) };
}

async function previewEdit(filePath, body) {
  const prepared = await prepareEdit(filePath, body);
  return { ok: true, file: filePath, baseRevision: prepared.current.revision, changes: prepared.changes };
}

async function applyEdit(filePath, body) {
  if (body.confirm !== true) throw new HttpError(400, 'confirmation-required', '请先预览修改并明确确认应用。');
  const prepared = await prepareEdit(filePath, body);
  const written = await writeStateAtomically(filePath, prepared.next, { expectedRevision: prepared.current.revision });
  if (!written.ok) {
    if (written.code === 'revision-conflict') throw new HttpError(409, 'revision-conflict', '文件已被其他程序修改，未覆盖任何新内容。');
    throw new HttpError(500, written.code ?? 'write-failed', '保存失败，原文件没有被覆盖。');
  }
  await verifyWritten(filePath, written.revision);
  return { ok: true, file: filePath, backupPath: written.backupPath, snapshot: await buildSnapshot(filePath) };
}

async function restoreFromUi(filePath, body) {
  if (body.confirm !== true) throw new HttpError(400, 'confirmation-required', '恢复备份需要明确确认。');
  if (typeof body.backupName !== 'string' || path.basename(body.backupName) !== body.backupName
      || !body.backupName.startsWith(`${path.basename(filePath)}.bak-`)) {
    throw new HttpError(400, 'invalid-backup-name', '备份名不在这个数据文件的备份列表中。');
  }
  const backupPath = path.join(path.dirname(filePath), body.backupName);
  const backup = await readCurrent(backupPath);
  if (backup.status === 'missing') throw new HttpError(404, 'backup-not-found', '找不到这个备份文件。');
  if (backup.status !== 'ok') throw new HttpError(400, 'invalid-backup', '这个备份的内容无效，不能用来恢复。');
  let text;
  try {
    text = await fsp.readFile(backupPath, 'utf8');
  } catch {
    throw new HttpError(404, 'backup-not-found', '找不到这个备份文件。');
  }
  let activeText = null;
  try {
    activeText = await fsp.readFile(filePath, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw new HttpError(500, 'read-failed', '无法读取当前数据文件。');
  }
  const expectedActive = activeText === null ? null : contentRevision(activeText);
  const written = await writeStateTextAtomically(filePath, text, { expectedRevision: expectedActive });
  if (!written.ok) {
    if (written.code === 'revision-conflict') throw new HttpError(409, 'revision-conflict', '文件已被其他程序修改，未覆盖。');
    throw new HttpError(500, written.code ?? 'restore-failed', '备份恢复失败，原文件没有被覆盖。');
  }
  await verifyWritten(filePath, written.revision);
  return { ok: true, file: filePath, restored: body.backupName, backupPath: written.backupPath, snapshot: await buildSnapshot(filePath) };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, 'payload-too-large', '请求内容太大。'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const value = chunks.length === 0 ? {} : JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('not-object');
        resolve(value);
      } catch {
        reject(new HttpError(400, 'invalid-json', '请求体不是合法的 JSON 对象。'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(body);
}

const HTML = String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Soulheart · Local Tools</title>
<style>
:root{color-scheme:light;--ink:#18232e;--muted:#596674;--line:#d6dee7;--bg:#f5f7fa;--card:#ffffff;--brand:#315eac;--brand-soft:#e8efff;--ok:#1e6b4b;--okbg:#e9f6ee;--warn:#805217;--warnbg:#fff4dd;--err:#8c2f2f;--errbg:#fdeeee;--radius:14px}
*{box-sizing:border-box}body{margin:0;font:15px/1.55 system-ui,"Segoe UI","Microsoft YaHei",sans-serif;color:var(--ink);background:var(--bg)}
header{background:#172c4f;color:#fff;padding:28px 0 24px}header h1{margin:4px 0 6px;font-size:27px}header p{margin:0;color:#d8e3f6;max-width:70ch}
.wrap{max-width:940px;margin:0 auto;padding:0 20px}.eyebrow{font-size:12px;letter-spacing:.15em;color:#9ec0ff;font-weight:700}
main{padding:22px 0 46px;display:grid;gap:16px}.card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:20px;box-shadow:0 2px 8px rgba(27,45,70,.04)}
.card h2{margin:0 0 6px;font-size:19px}.card h3{margin:18px 0 8px;font-size:16px}.muted{color:var(--muted)}.small{font-size:13px}.mono{font-family:ui-monospace,Consolas,monospace;overflow-wrap:anywhere}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.grow{flex:1;min-width:220px}.between{justify-content:space-between}
.pill{display:inline-flex;align-items:center;border-radius:99px;font-size:12px;font-weight:700;padding:3px 10px;white-space:nowrap}.pill.ok{color:var(--ok);background:var(--okbg)}.pill.warn{color:var(--warn);background:var(--warnbg)}.pill.err{color:var(--err);background:var(--errbg)}
button{font:inherit;border-radius:9px;border:1px solid var(--line);padding:8px 14px;cursor:pointer;background:#fff;color:var(--ink)}button.primary{background:var(--brand);border-color:var(--brand);color:#fff;font-weight:650}button.quiet{background:var(--brand-soft);border-color:#b8cdfa;color:#234680}button:disabled{opacity:.55;cursor:wait}
a.linkButton{display:inline-flex;align-items:center;text-decoration:none;font:inherit;border-radius:9px;border:1px solid var(--line);padding:8px 14px;background:#fff;color:var(--ink)}
input[type=text],textarea{width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit;color:var(--ink);background:#fff}textarea{min-height:120px;resize:vertical}label{display:block;font-weight:600;font-size:13px;margin-bottom:4px}
.grid{display:grid;gap:14px;grid-template-columns:1fr 1fr}@media(max-width:690px){.grid{grid-template-columns:1fr}}
.field{min-width:0}.hint{font-size:12.5px;color:var(--muted);margin:6px 0 0}details{margin-top:14px}summary{cursor:pointer;font-weight:650;color:#29466e}
.notice{border:1px solid #b8cdfa;background:var(--brand-soft);border-radius:10px;padding:10px 12px}.notice.error{border-color:#e8b1b1;background:var(--errbg);color:var(--err)}.notice.ok{border-color:#b6dfc8;background:var(--okbg);color:var(--ok)}.notice.warn{border-color:#ead2a3;background:var(--warnbg);color:var(--warn)}
ul.changes{margin:8px 0 14px;padding-left:20px}ul.changes li{margin:7px 0}.before{color:#7a3030}.after{color:#1e6b4b}.backupList{list-style:none;padding:0;margin:8px 0 0;display:grid;gap:8px}.backupList li{display:flex;gap:10px;align-items:center;justify-content:space-between;border:1px solid var(--line);border-radius:9px;padding:8px 10px;flex-wrap:wrap}.backupList .name{font-size:13px;word-break:break-all}.hidden{display:none!important}
footer{font-size:12.5px;color:var(--muted);padding:0 0 30px}.previewBox{border:1px solid #b8cdfa;border-radius:11px;padding:14px;background:#f8fbff;margin-top:16px}
code{background:#eef2f7;border-radius:4px;padding:1px 4px}
</style>
</head>
<body>
<header><div class="wrap"><div class="eyebrow">SOULHEART · LOCAL TOOLS</div><h1>本地数据面板</h1><p>不需要 DSH。只读写你指定的本地文件；不会自动迁移、覆盖或启用未实现的功能。</p></div></header>
<main class="wrap">
    <div id="notice" class="notice hidden" role="status" aria-live="polite"></div>
    <div class="row"><a class="linkButton" href="mood">打开 C 心情页面（用户账本）</a></div>
  <section class="card">
    <div class="row between"><div><h2>数据文件</h2><div id="fileLine" class="mono small muted"></div></div><span id="statePill" class="pill warn">载入中</span></div>
    <div class="row" style="margin-top:12px"><div class="grow"><label for="pathInput">文件绝对路径</label><input id="pathInput" type="text" autocomplete="off" spellcheck="false"></div><button id="selectBtn" class="quiet">切换到这个路径</button><button id="reloadBtn">重新读取</button></div>
    <p class="hint">切换路径只改变当前查看的对象，不会写入。请确认路径是你要管理的 Soulheart 数据文件。</p>
    <div id="envLine" class="hint"></div>
  </section>

  <section id="missingCard" class="card hidden">
    <h2>还没有这个数据文件</h2>
    <p>这个路径目前不存在。可以创建一个<strong>安全默认状态</strong>，之后再从这里修改。</p>
    <div id="initPreview" class="small mono" style="margin:12px 0;white-space:pre-line"></div>
    <p class="hint">新文件只会包含 schema_version:1、今天的日期、默认作息 23:00–07:00 与 last_speak 时间。不会创建任务、不会启用任何记忆或主动行为。已有文件永远不会被此操作覆盖。</p>
    <div class="row" style="margin-top:12px"><button id="initBtn" class="primary">创建这个安全默认状态</button></div>
    <div class="row" style="margin-top:16px">
      <input id="importFile" type="file" accept=".json,application/json">
      <button id="importBtn" class="quiet">校验并导入所选 JSON</button>
    </div>
    <p class="hint">已有 Soulheart JSON？可以选择本机文件从这个路径开始。只在当前路径不存在时导入，已有文件永远不会被覆盖；校验失败不会写入。</p>
    <div id="importInfo" class="hint"></div>
  </section>

  <section id="invalidCard" class="card hidden">
    <h2>数据文件需要先处理</h2>
    <p id="invalidText"></p>
    <p class="hint">本界面不会修复或覆盖这个文件。请先修复它，或从下方的备份中选择恢复，然后点“重新读取”。</p>
    <pre id="invalidIssues" class="small mono" style="white-space:pre-wrap"></pre>
  </section>

  <section id="readyCard" class="card hidden">
    <div class="row between"><h2>查看并修改</h2><span class="hint" id="revisionLine"></span></div>
    <p class="hint">只显示常用字段；其他未知字段会原样保留。修改要先预览，再明确确认，保存后回读校验；旧内容会自动备份。</p>
    <form id="editForm" autocomplete="off">
      <div class="grid" style="margin-top:14px">
        <div class="field"><label for="f-date">日期（YYYY-MM-DD）</label><input id="f-date" type="text" spellcheck="false"></div>
        <div class="field"></div>
        <div class="field"><label for="f-sleep_at">入睡时间（HH:mm）</label><input id="f-sleep_at" type="text" spellcheck="false"></div>
        <div class="field"><label for="f-wake_at">起床时间（HH:mm）</label><input id="f-wake_at" type="text" spellcheck="false"></div>
        <div class="field" style="grid-column:1/-1"><label for="f-today_plan">今天的小计划</label><textarea id="f-today_plan" style="min-height:72px"></textarea></div>
        <div class="field" style="grid-column:1/-1"><label for="f-pending">待办（每行一条）</label><textarea id="f-pending" style="min-height:92px"></textarea></div>
      </div>
      <details><summary>更多可选字段（其中“旧版 mood”主体未确认，不参与 C 新账本）</summary>
        <div class="grid" style="margin-top:12px">
          <div class="field"><label for="f-mood">旧版 mood（主体未确认）</label><input id="f-mood" type="text"></div>
          <div class="field"><label for="f-sleep_quality">睡眠质量</label><input id="f-sleep_quality" type="text"></div>
          <div class="field"><label for="f-dream">梦</label><textarea id="f-dream" style="min-height:70px"></textarea></div>
          <div class="field"><label for="f-next_question">下一次想问的事</label><textarea id="f-next_question" style="min-height:70px"></textarea></div>
        </div>
      </details>
      <div class="row" style="margin-top:16px"><button type="button" id="previewBtn" class="primary">预览修改</button></div>
    </form>
    <div id="previewBox" class="previewBox hidden" aria-live="polite">
      <h3>请确认：将会有这些改动</h3><ul id="changes" class="changes"></ul>
      <p class="hint">现在还没有写入。点击“确认应用”后才会保存；写入前会先备份当前内容，写后读回校验。</p>
      <div class="row"><button id="applyBtn" class="primary">确认应用</button><button id="cancelPreviewBtn">取消</button></div>
    </div>
    <div class="row" style="margin-top:14px"><a id="exportLink" class="linkButton" href="api/export" download="soulheart-rhythm.json">导出当前 JSON</a><span class="hint">下载当前已验证内容，不修改文件。</span></div>
  </section>

  <section id="backupsCard" class="card hidden">
    <h2>自动备份</h2>
    <p class="hint">每次覆盖写入前都会留下一份旧内容。恢复备份也会先备份当前内容；只列出当前目录下匹配这个文件名的备份。</p>
    <ul id="backupList" class="backupList"></ul>
    <div id="restoreBox" class="previewBox hidden">
      <div id="restoreText"></div>
      <div class="row"><button id="restoreBtn" class="primary">确认恢复这个备份</button><button id="restoreCancelBtn">取消</button></div>
    </div>
  </section>
  <footer>本机运行 · 仅监听 127.0.0.1 · 每次启动随机访问地址。关闭运行此页面的终端窗口即停止服务。Local Tools 的 import/export 等高级操作仍可用命令行。</footer>
</main>
<script>
(function(){
  'use strict';
  var $ = function(id){ return document.getElementById(id); };
  var snap = null, prepared = null, pendingRestore = null, busy = false;
  var FIELDS = [['date','f-date'],['sleep_at','f-sleep_at'],['wake_at','f-wake_at'],['today_plan','f-today_plan'],['mood','f-mood'],['dream','f-dream'],['sleep_quality','f-sleep_quality'],['next_question','f-next_question']];
  var STATE_LABEL = {ok:'已就绪',missing:'尚未创建', 'invalid-json':'JSON 格式错误', 'invalid-shape':'数据格式不对', 'incompatible-version':'版本不兼容', unreadable:'无法读取'};
  function notice(text, tone){
    var el = $('notice');
    if(!text){ el.className = 'notice hidden'; el.textContent=''; return; }
    el.className = 'notice ' + (tone || ''); el.textContent = text;
    if(tone === 'error') el.scrollIntoView({ block: 'nearest' });
  }
  function errText(e){ return (e && e.message) ? e.message : '操作失败'; }
  async function api(route, data){
    var options = {};
    if(data !== undefined){ options = {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)}; }
    var res;
    try { res = await fetch('api/' + route, options); }
    catch(_){ throw new Error('无法连接本地服务。请确认运行窗口还开着。'); }
    var obj = null;
    try { obj = await res.json(); } catch(_){}
    if(!res.ok || !obj){ var e = new Error((obj && obj.message) || ('请求失败（' + res.status + '）')); if(obj) e.code = obj.code; throw e; }
    return obj;
  }
  function fieldValue(data, name){
    if(name === 'pending') return Array.isArray(data.pending) ? data.pending.join('\n') : '';
    var v = data[name]; return v === undefined || v === null ? '' : String(v);
  }
  function fillForm(data){
    for(var i=0;i<FIELDS.length;i++) $(FIELDS[i][1]).value = fieldValue(data, FIELDS[i][0]);
    $('f-pending').value = fieldValue(data, 'pending');
  }
  function collectEdits(){
    var data = snap.state.data, edits = {};
    for(var i=0;i<FIELDS.length;i++){
      var name=FIELDS[i][0], val=$(FIELDS[i][1]).value;
      if(val !== fieldValue(data, name)) edits[name] = val;
    }
    var pendingText = $('f-pending').value;
    if(pendingText !== fieldValue(data, 'pending')){
      edits.pending = pendingText.split(/\r?\n/).map(function(s){return s.trim();}).filter(function(s){return s.length>0;});
    }
    return edits;
  }
  function showValue(v){
    if(v === undefined) return '（未设置）';
    if(typeof v === 'string') return v.length ? v : '（空）';
    return JSON.stringify(v);
  }
  function drawPreview(){
    if(!prepared){ $('previewBox').classList.add('hidden'); return; }
    var list = $('changes'); list.textContent = '';
    for(var i=0;i<prepared.changes.length;i++){
      var ch = prepared.changes[i], li = document.createElement('li');
      var label = document.createElement('strong'); label.textContent = ch.field + '：'; li.appendChild(label);
      var before = document.createElement('span'); before.className='before'; before.textContent = showValue(ch.before); li.appendChild(before);
      var arrow = document.createElement('span'); arrow.textContent = '  →  '; li.appendChild(arrow);
      var after = document.createElement('span'); after.className='after'; after.textContent = showValue(ch.after); li.appendChild(after);
      list.appendChild(li);
    }
    $('previewBox').classList.remove('hidden');
  }
  function drawBackups(){
    var list = $('backupList'); list.textContent = '';
    var backups = (snap && snap.backups) || [];
    if(!backups.length){ var li=document.createElement('li'); li.textContent='还没有备份。第一次修改后会出现在这里。'; list.appendChild(li); return; }
    for(var i=0;i<backups.length;i++){
      var b=backups[i], li=document.createElement('li');
      var meta=document.createElement('div'); meta.className='grow';
      var name=document.createElement('div'); name.className='name mono'; name.textContent=b.name;
      var detail=document.createElement('div'); detail.className='small muted'; detail.textContent = new Date(b.modifiedAt).toLocaleString() + ' · ' + b.bytes + ' 字节';
      meta.appendChild(name); meta.appendChild(detail);
      var btn=document.createElement('button'); btn.type='button'; btn.textContent='恢复这个备份'; btn.className='quiet';
      (function(backupName){ btn.addEventListener('click',function(){ pendingRestore=backupName; drawRestore(); }); })(b.name);
      li.appendChild(meta); li.appendChild(btn); list.appendChild(li);
    }
  }
  function drawRestore(){
    if(!pendingRestore){ $('restoreBox').classList.add('hidden'); return; }
    $('restoreText').textContent = '将把数据文件恢复成这个备份的内容：' + pendingRestore + '。当前文件会先被备份；如果文件已被其他程序改动，恢复会被拒绝。';
    $('restoreBox').classList.remove('hidden');
  }
  function draw(){
    if(!snap) return;
    $('fileLine').textContent = snap.file; $('pathInput').value = snap.file;
    var st = snap.state.status, pill = $('statePill');
    pill.textContent = STATE_LABEL[st] || st; pill.className = 'pill ' + (st === 'ok' ? 'ok' : (st === 'missing' ? 'warn' : 'err'));
    var rt = snap.readiness.runtime || {};
    $('envLine').textContent = '环境：Node ' + ((rt.node && rt.node.version) || '未知') + ' · ' + ((rt.platform && rt.platform.name) || '未知') + ' · 本地就绪判断：' + snap.readiness.overall + ' · Local Tools 不需要 DSH';
    $('missingCard').classList.add('hidden'); $('invalidCard').classList.add('hidden'); $('readyCard').classList.add('hidden');
    $('backupsCard').classList.remove('hidden'); drawBackups(); drawRestore();
    if(st === 'missing'){
      $('missingCard').classList.remove('hidden');
      var p = snap.initPreview || {};
      $('initPreview').textContent = '将写入：' + snap.file + '\n日期：' + p.date + ' · 入睡：' + p.sleep_at + ' · 起床：' + p.wake_at + '\nlast_speak：' + p.last_speak;
    } else if(st === 'ok'){
      $('readyCard').classList.remove('hidden'); $('revisionLine').textContent = '当前内容版本：' + snap.state.revision.slice(0,12);
    } else {
      $('invalidCard').classList.remove('hidden');
      $('invalidText').textContent = st === 'invalid-json' ? '这个文件不是合法的 JSON，无法显示或修改其中的数据。' : (st === 'incompatible-version' ? '这个文件的 schema_version 不是此版本支持的值。' : (st === 'unreadable' ? '无法读取这个文件。' : '这个文件的内容不符合 Soulheart 数据格式。'));
      $('invalidIssues').textContent = (snap.state.issues && snap.state.issues.length) ? snap.state.issues.join('\n') : '';
    }
  }
  async function load(){
    try { snap = await api('snapshot'); prepared=null; pendingRestore=null; $('previewBox').classList.add('hidden'); if(snap.state.status === 'ok') fillForm(snap.state.data); draw(); }
    catch(e){ notice(errText(e),'error'); }
  }
  function useSnapshot(result, text){
    snap = result.snapshot; prepared=null; pendingRestore=null; $('previewBox').classList.add('hidden'); if(snap.state.status === 'ok') fillForm(snap.state.data); draw(); notice(text,'ok');
  }
  $('selectBtn').addEventListener('click', async function(){
    var p=$('pathInput').value.trim(); if(!p){ notice('请输入文件路径。','error'); return; }
    try { var r=await api('select',{path:p}); snap=r.snapshot; prepared=null; pendingRestore=null; $('previewBox').classList.add('hidden'); if(snap.state.status==='ok') fillForm(snap.state.data); draw(); notice('已切换查看的文件；没有写入任何内容。',''); }
    catch(e){ notice(errText(e),'error'); }
  });
  $('reloadBtn').addEventListener('click', async function(){ notice(''); await load(); });
  $('initBtn').addEventListener('click', async function(){
    if(busy) return; busy=true; try { var r=await api('init',{confirm:true}); useSnapshot(r,'已创建安全默认状态并回读验证。'); } catch(e){ notice(errText(e),'error'); } finally { busy=false; }
  });
  $('importFile').addEventListener('change', function(){
    var f=$('importFile').files && $('importFile').files[0];
    $('importInfo').textContent = f ? ('已选择：' + f.name + '（' + f.size + ' 字节）。点“校验并导入所选 JSON”会校验并写入当前路径。') : '';
  });
  $('importBtn').addEventListener('click', async function(){
    if(busy) return;
    var f=$('importFile').files && $('importFile').files[0];
    if(!f){ notice('请先选择要导入的 JSON 文件。','error'); return; }
    if(f.size > 1024 * 1024){ notice('这个文件超过 1 MB，未导入。','error'); return; }
    busy=true;
    try { var text=await f.text(); var r=await api('import',{confirm:true,text:text}); useSnapshot(r,'已校验并导入已有 JSON，且已回读验证。'); $('importFile').value=''; $('importInfo').textContent=''; }
    catch(e){ notice(errText(e),'error'); }
    finally { busy=false; }
  });
  $('previewBtn').addEventListener('click', async function(){
    var edits = collectEdits();
    if(Object.keys(edits).length === 0){ notice('还没有改动。修改上面的字段后再预览。',''); return; }
    try { var r=await api('preview',{baseRevision:snap.state.revision, edits:edits}); prepared={baseRevision:snap.state.revision, edits:edits, changes:r.changes}; drawPreview(); notice('预览已生成；还没有写入。请检查下面的改动再确认。',''); }
    catch(e){ notice(errText(e),'error'); }
  });
  $('editForm').addEventListener('input', function(){ if(prepared){ prepared=null; $('previewBox').classList.add('hidden'); notice('字段已修改，请重新点“预览修改”。',''); } });
  $('cancelPreviewBtn').addEventListener('click', function(){ prepared=null; $('previewBox').classList.add('hidden'); notice(''); });
  $('applyBtn').addEventListener('click', async function(){
    if(!prepared || busy) return; busy=true; try { var r=await api('apply',{confirm:true, baseRevision:prepared.baseRevision, edits:prepared.edits}); useSnapshot(r,'已保存并回读验证；覆盖前的旧内容已自动备份。'); } catch(e){ notice(errText(e),'error'); if(e.code==='revision-conflict'){ await load(); notice(errText(e),'error'); } } finally { busy=false; }
  });
  $('restoreCancelBtn').addEventListener('click', function(){ pendingRestore=null; drawRestore(); });
  $('restoreBtn').addEventListener('click', async function(){
    if(!pendingRestore || busy) return; busy=true; try { var r=await api('restore',{confirm:true,backupName:pendingRestore}); useSnapshot(r,'已从备份恢复并回读验证；恢复前的当前内容也已备份。'); } catch(e){ notice(errText(e),'error'); if(e.code==='revision-conflict'){ await load(); notice(errText(e),'error'); } } finally { busy=false; }
  });
  load();
})();
</script>
</body>
</html>`;

function sendHtml(res) {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(HTML),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:",
  });
  res.end(HTML);
}

function sendMoodHtml(res) {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(MOOD_HTML),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:",
  });
  res.end(MOOD_HTML);
}

/**
 * Create a loopback Local Tools UI server.
 * @param {{ filePath: string, token?: string, host?: string, port?: number, workspaceRoot?: string, moodDataRoot?: string }} options
 */
export async function createDocumentUiServer(options = {}) {
  if (typeof options.filePath !== 'string' || options.filePath.trim() === '') {
    throw new Error('filePath is required');
  }
  const host = options.host ?? '127.0.0.1';
  if (!['127.0.0.1', '::1'].includes(host)) throw new Error('Local Tools UI only binds to loopback');
  let activeFile = path.resolve(options.filePath);
  const token = typeof options.token === 'string' && options.token.length > 0 ? options.token : randomBytes(24).toString('hex');
  const base = `/t/${token}`;
  const explicitWorkspaceRoot = typeof options.workspaceRoot === 'string' && options.workspaceRoot.trim().length > 0
    ? path.resolve(options.workspaceRoot) : null;
  const moodDataRoot = typeof options.moodDataRoot === 'string' && options.moodDataRoot.trim().length > 0
    ? path.resolve(options.moodDataRoot)
    : path.join(path.dirname(defaultSettingsPath({ env: process.env })), 'c-mood');
  const moodService = createCMoodService({ dataRoot: moodDataRoot, ownerMode: true });
  function moodWorkspace() {
    const root = explicitWorkspaceRoot ?? path.dirname(activeFile);
    return makeWorkspaceIdentity(root, path.basename(root));
  }
  async function buildMoodSnapshot() {
    const workspace = moodWorkspace();
    if (!workspace) return { ok: false, code: 'workspace-unavailable' };
    const view = await moodService.view(workspace);
    if (!view.ok) return view;
    return { ...view, backups: await moodService.listBackups(workspace) };
  }
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (url.pathname !== base && !url.pathname.startsWith(`${base}/`)) { sendJson(res, 404, { ok: false, code: 'not-found', message: 'Not found' }); return; }
      if (url.pathname === base && req.method === 'GET') { res.writeHead(302, { Location: `${base}/` }); res.end(); return; }
      const route = url.pathname.slice(base.length);
      if (req.method === 'GET' && (route === '/' || route === '/index.html')) { sendHtml(res); return; }
      if (req.method === 'GET' && route === '/mood') { sendMoodHtml(res); return; }
      if (req.method === 'GET' && route === '/api/snapshot') { sendJson(res, 200, await buildSnapshot(activeFile)); return; }
      if (req.method === 'GET' && route === '/api/mood') { sendJson(res, 200, await buildMoodSnapshot()); return; }
      if (req.method === 'GET' && route === '/api/mood/export') {
        const subject = url.searchParams.get('subject');
        if (subject !== 'user' && subject !== 'agent') throw new HttpError(400, 'invalid-subject', 'subject 必须是 user 或 agent。');
        const workspace = moodWorkspace();
        if (!workspace) throw new HttpError(409, 'workspace-unavailable', '当前没有绑定工作区。');
        if (subject === 'agent') {
          // Agent mood is owned by a fish. Document Mode has no owner binding
          // and must never read the legacy workspace-level Agent ledger.
          throw new HttpError(409, 'owner-required', 'Document Mode 不读写按鱼的 Agent 心情账本；请在 DSH 的 C 面板按鱼查看或导出。');
        }
        const target = cMoodLedgerPaths(moodDataRoot, workspace).user;
        const read = await readCMoodLedger(target, 'user', workspace);
        if (read.status !== 'ok') throw new HttpError(409, 'no-exportable-mood-ledger', '当前没有可导出的有效 ' + subject + ' 账本。');
        const bytes = Buffer.from(read.text, 'utf8');
        const downloadName = `soulheart-c-${subject}-${workspace.id.slice(3, 11)}.json`;
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': bytes.length,
          'Content-Disposition': `attachment; filename="soulheart-c-${subject}.json"; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
          'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        });
        res.end(bytes);
        return;
      }
      if (req.method === 'GET' && route === '/api/export') {
        const current = await readCurrent(activeFile);
        if (current.status !== 'ok') throw new HttpError(409, 'no-exportable-state', '当前没有可导出的有效数据。');
        const bytes = await fsp.readFile(activeFile);
        const downloadName = path.basename(activeFile).replace(/["\r\n]/g, '_') || 'soulheart-rhythm.json';
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': bytes.length,
          'Content-Disposition': `attachment; filename="soulheart-state.json"; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        });
        res.end(bytes);
        return;
      }
      if (req.method === 'POST' && route.startsWith('/api/')) {
        const contentType = req.headers['content-type'] ?? '';
        if (!String(contentType).toLowerCase().startsWith('application/json')) {
          throw new HttpError(415, 'content-type-required', '需要 application/json 请求。');
        }
        const body = await readJsonBody(req);
        let result;
        if (route.startsWith('/api/mood/')) {
          const workspace = moodWorkspace();
          if (!workspace) result = { ok: false, code: 'workspace-unavailable' };
          else if (route === '/api/mood/preview') result = await moodService.previewAction(workspace, body.action, body.input ?? {}, { entry: 'document-mode', actor: 'user' });
          else if (route === '/api/mood/apply') result = await moodService.applyPlanFromDocumentMode(body.planId, { workspace, confirmationToken: body.confirmationToken });
          else if (route === '/api/mood/purge') result = await moodService.applyPlanFromDocumentMode(body.planId, { workspace, confirmationToken: body.confirmationToken, hardDelete: true });
          else if (route === '/api/mood/cancel') result = await moodService.cancelPlan(body.planId, workspace);
          else throw new HttpError(404, 'not-found', '未知接口。');
          sendJson(res, 200, result);
          return;
        }
        if (route === '/api/preview') result = await previewEdit(activeFile, body);
        else if (route === '/api/apply') result = await applyEdit(activeFile, body);
        else if (route === '/api/init') result = await initFile(activeFile, body);
        else if (route === '/api/import') result = await importFileFromUi(activeFile, body);
        else if (route === '/api/restore') result = await restoreFromUi(activeFile, body);
        else if (route === '/api/select') {
          if (typeof body.path !== 'string' || body.path.trim() === '') throw new HttpError(400, 'invalid-path', '请输入文件路径。');
          activeFile = path.resolve(body.path.trim());
          result = { ok: true, snapshot: await buildSnapshot(activeFile) };
        } else throw new HttpError(404, 'not-found', '未知接口。');
        sendJson(res, 200, result);
        return;
      }
      sendJson(res, 404, { ok: false, code: 'not-found', message: 'Not found' });
    } catch (error) {
      if (error instanceof HttpError) sendJson(res, error.status, { ok: false, code: error.code, message: error.message });
      else { console.error('document-mode-ui: internal request failure:', error?.name ?? 'Error'); sendJson(res, 500, { ok: false, code: 'internal-error', message: '界面服务内部错误；没有把错误详情或数据内容显示到页面。' }); }
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, host, resolve);
  });
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : null;
  const url = `http://127.0.0.1:${actualPort}${base}/`;
  return {
    server,
    url,
    token,
    filePath: activeFile,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function openBrowser(url) {
  let command, args;
  if (process.platform === 'win32') { command = 'cmd.exe'; args = ['/d', '/s', '/c', 'start', '', url]; }
  else if (process.platform === 'darwin') { command = 'open'; args = [url]; }
  else { command = 'xdg-open'; args = [url]; }
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch { /* opening a browser is optional */ }
}

function parseCli(args) {
  const flags = new Set();
  const positionals = [];
  let port = 0;
  let workspaceRoot = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--open') flags.add('--open');
    else if (arg === '--port') {
      port = Number(args[++i]);
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('invalid --port');
    } else if (arg === '--workspace-root') {
      workspaceRoot = args[++i];
      if (!workspaceRoot) throw new Error('missing value for --workspace-root');
    } else if (arg.startsWith('--')) throw new Error(`unknown option: ${arg}`);
    else positionals.push(arg);
  }
  if (positionals.length > 1) throw new Error('only one file path is accepted');
  return { filePath: positionals[0] ? path.resolve(positionals[0]) : defaultFile(), port, open: flags.has('--open'), workspaceRoot };
}

async function main() {
  let options;
  try { options = parseCli(process.argv.slice(2)); }
  catch (error) { console.error(error.message); console.error('Usage: node scripts/document-mode-ui.mjs [file] [--port N] [--open] [--workspace-root DIR]'); process.exitCode = 2; return; }
  const ui = await createDocumentUiServer({ filePath: options.filePath, port: options.port, workspaceRoot: options.workspaceRoot ?? undefined });
  console.log('Soulheart Local Tools UI — 本机运行，不需要 DSH');
  console.log(`数据文件: ${ui.filePath}`);
  console.log('请打开下面的地址（保持此窗口开启；关闭窗口即停止服务）:');
  console.log(ui.url);
  if (options.open) openBrowser(ui.url);
  process.on('SIGINT', async () => { await ui.close(); process.exit(0); });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error?.message ?? String(error)); process.exitCode = 1; });
}
