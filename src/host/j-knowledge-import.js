/**
 * J knowledge copy reader. This module only reads user-selected local files,
 * extracts text and metadata, and computes digests. Imported documents are
 * DATA: no script, module, remote resource or instruction is evaluated.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const J_PACKAGE_FORMAT = 'soulheart-j-package';
export const J_PACKAGE_SCHEMA_VERSION = 1;
export const J_IMPORT_LIMITS = Object.freeze({
  maxFiles: 100, maxFileBytes: 2 * 1024 * 1024, maxTotalBytes: 8 * 1024 * 1024, maxSections: 4000,
});

function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function text(value) { return typeof value === 'string' ? value.trim() : ''; }
function inside(root, candidate) {
  const rel = path.relative(root, candidate);
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function normalizeClaims(value) {
  if (value === undefined) return { ok: true, claims: [] };
  if (!Array.isArray(value)) return fail('j-claims-invalid');
  const claims = [];
  for (const item of value) {
    const textValue = typeof item === 'string' ? item.trim() : text(item?.text);
    const relation = typeof item === 'object' && item ? item.relation ?? 'supports' : 'supports';
    if (!textValue || !['supports', 'conflicts', 'related'].includes(relation)) return fail('j-claims-invalid');
    claims.push({ text: textValue, relation });
  }
  return { ok: true, claims };
}

function parseMarkdownSections(title, sourceText) {
  const lines = sourceText.replace(/\r\n?/g, '\n').split('\n');
  const sections = [];
  const stack = [];
  let current = null;
  function flush(endLine) {
    if (!current) return;
    const body = lines.slice(current.startLine, endLine).join('\n').trim();
    if (!body) { current = null; return; }
    sections.push({
      title: current.title,
      locator: current.heading ? `heading:${current.heading}` : `line:${current.startLine + 1}`,
      text: body,
    });
    current = null;
  }
  for (let index = 0; index < lines.length; index += 1) {
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(lines[index]);
    if (match) {
      flush(index);
      const level = match[1].length;
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      stack.push({ level, name: match[2].trim() });
      const heading = stack.map((item) => item.name).join(' > ');
      current = { startLine: index, title: match[2].trim(), heading };
    } else if (!current && lines[index].trim()) {
      current = { startLine: index, title, heading: null };
    }
  }
  flush(lines.length);
  if (sections.length === 0) sections.push({ title, locator: 'line:1', text: sourceText.trim() || '(empty)' });
  return sections;
}

function parseJsonlSections(sourceText, fileClaims) {
  const sections = [];
  const errors = [];
  const lines = sourceText.replace(/\r\n?/g, '\n').split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].trim()) continue;
    let item;
    try { item = JSON.parse(lines[index]); } catch { errors.push({ line: index + 1, code: 'jsonl-invalid-json' }); continue; }
    if (!item || typeof item !== 'object' || Array.isArray(item)) { errors.push({ line: index + 1, code: 'jsonl-object-required' }); continue; }
    const body = typeof item.text === 'string' ? item.text.trim() : '';
    if (!body) { errors.push({ line: index + 1, code: 'jsonl-text-required' }); continue; }
    const checked = normalizeClaims(item.claims);
    if (!checked.ok) { errors.push({ line: index + 1, code: 'jsonl-claims-invalid' }); continue; }
    const claims = [...(index === 0 ? fileClaims : []), ...checked.claims];
    sections.push({
      title: text(item.title) || `Record ${sections.length + 1}`,
      locator: text(item.locator) || `line:${index + 1}`,
      text: body,
      claims,
      topics: Array.isArray(item.topics) ? item.topics.filter((t) => typeof t === 'string') : undefined,
    });
  }
  if (errors.length) return fail('j-jsonl-parse-errors', { errors: errors.slice(0, 20) });
  if (sections.length === 0) return fail('j-jsonl-empty');
  return { ok: true, sections };
}

function rootFile(rootReal, relativePath) {
  if (typeof relativePath !== 'string' || !relativePath || relativePath.includes('\0')) return { ok: false, code: 'j-import-path-invalid' };
  if (/^[a-z][a-z0-9+.-]*:/i.test(relativePath) || path.isAbsolute(relativePath) || relativePath.startsWith('\\\\')) return { ok: false, code: 'j-import-path-invalid' };
  const candidate = path.resolve(rootReal, relativePath);
  if (!inside(rootReal, candidate)) return { ok: false, code: 'j-import-path-outside' };
  let stat;
  try { stat = fs.lstatSync(candidate); } catch { return { ok: false, code: 'j-import-file-missing' }; }
  if (stat.isSymbolicLink()) return { ok: false, code: 'j-import-symlink-forbidden' };
  if (!stat.isFile()) return { ok: false, code: 'j-import-regular-file-required' };
  let real;
  try { real = fs.realpathSync.native(candidate); } catch { return { ok: false, code: 'j-import-file-unreadable' }; }
  if (!inside(rootReal, real)) return { ok: false, code: 'j-import-path-outside' };
  if (stat.size > J_IMPORT_LIMITS.maxFileBytes) return { ok: false, code: 'j-import-file-too-large', limit: J_IMPORT_LIMITS.maxFileBytes };
  return { ok: true, candidate: real, size: stat.size };
}

function singleEntry({ sourceKey, version, title, fileDigest, filePath, format, content, claims }) {
  if (format === 'markdown') {
    return { ok: true, sourceKey, version, title, fileDigest, filePath, format, claims, sections: parseMarkdownSections(title, content) };
  }
  const parsed = parseJsonlSections(content, claims);
  if (!parsed.ok) return parsed;
  return { sourceKey, version, title, fileDigest, filePath, format, claims: [], sections: parsed.sections };
}

/**
 * Read an import candidate. Returns a preview plan without writing anything.
 * input: { path } or { content, format: 'markdown'|'jsonl' }.
 */
export function readKnowledgeInput(input = {}, limits = J_IMPORT_LIMITS) {
  if (!input || typeof input !== 'object') return fail('j-import-input-required');
  const visibility = input.visibility ?? 'private';
  if (!['private', 'public', 'shared'].includes(visibility)) return fail('j-visibility-invalid');
  let manifest = null;
  let rootReal = null;
  let manifestPath = null;
  let rawManifest = null;
  let sourcePath = null;
  let sourceText = '';
  let format = input.format;
  try {
    if (typeof input.path === 'string' && input.path.trim()) {
      const chosen = path.resolve(input.path.trim());
      let chosenStat;
      try { chosenStat = fs.lstatSync(chosen); } catch { return fail('j-import-file-missing'); }
      if (chosenStat.isSymbolicLink()) return fail('j-import-symlink-forbidden');
      const resolved = fs.realpathSync.native(chosen);
      if (chosenStat.isDirectory()) {
        rootReal = resolved;
        manifestPath = path.join(rootReal, 'manifest.json');
        try { rawManifest = fs.readFileSync(manifestPath, 'utf8'); } catch { return fail('j-manifest-missing'); }
        try { manifest = JSON.parse(rawManifest.replace(/^\uFEFF/, '')); } catch { return fail('j-manifest-invalid-json'); }
      } else if (chosenStat.isFile()) {
        sourcePath = resolved;
        sourceText = fs.readFileSync(resolved, 'utf8');
        format = format ?? (path.extname(resolved).toLowerCase() === '.jsonl' ? 'jsonl' : 'markdown');
      } else return fail('j-import-regular-file-required');
    } else if (typeof input.content === 'string') {
      sourceText = input.content;
      format = format ?? 'markdown';
    } else return fail('j-import-input-required');
  } catch { return fail('j-import-unreadable'); }

  if (manifest) {
    if (manifest.format !== J_PACKAGE_FORMAT) return fail('j-manifest-format-invalid');
    if (manifest.schemaVersion !== J_PACKAGE_SCHEMA_VERSION) return fail('j-manifest-schema-unsupported');
    if (typeof manifest.packageId !== 'string' || !manifest.packageId.trim()) return fail('j-manifest-package-id-required');
    if (typeof manifest.packageVersion !== 'string' || !manifest.packageVersion.trim()) return fail('j-manifest-package-version-required');
    if (typeof manifest.publisher !== 'string' || !manifest.publisher.trim()) return fail('j-manifest-publisher-required');
    if (typeof manifest.license !== 'string' || !manifest.license.trim()) return fail('j-manifest-license-required');
    if (!Array.isArray(manifest.files) || manifest.files.length === 0) return fail('j-manifest-files-required');
    if (manifest.files.length > limits.maxFiles) return fail('j-import-file-count-exceeded', { limit: limits.maxFiles });
    if (visibility === 'public' && manifest.public !== true) return fail('j-public-import-not-declared-public');
    const entries = []; let totalBytes = 0; let totalSections = 0;
    for (const file of manifest.files) {
      if (!file || typeof file !== 'object') return fail('j-manifest-file-invalid');
      if (typeof file.sourceKey !== 'string' || !file.sourceKey.trim()) return fail('j-manifest-source-key-required');
      if (typeof file.version !== 'string' || !file.version.trim()) return fail('j-manifest-source-version-required');
      if (typeof file.title !== 'string' || !file.title.trim()) return fail('j-manifest-source-title-required');
      if (!['.md', '.markdown', '.jsonl'].includes(path.extname(String(file.path ?? '')).toLowerCase())) return fail('j-import-file-type-forbidden', { path: file.path ?? null });
      const located = rootFile(rootReal, file.path);
      if (!located.ok) return located;
      totalBytes += located.size;
      if (totalBytes > limits.maxTotalBytes) return fail('j-import-total-size-exceeded', { limit: limits.maxTotalBytes });
      const content = fs.readFileSync(located.candidate, 'utf8');
      if (content.includes('\u0000')) return fail('j-import-binary-unexpected', { path: file.path });
      const fileDigest = sha256(content);
      if (typeof file.sha256 === 'string' && file.sha256.toLowerCase() !== fileDigest) return fail('j-import-file-digest-mismatch', { path: file.path });
      const claims = normalizeClaims(file.claims); if (!claims.ok) return fail('j-claims-invalid', { path: file.path });
      const kind = path.extname(located.candidate).toLowerCase() === '.jsonl' ? 'jsonl' : 'markdown';
      let parsed;
      if (kind === 'markdown') {
        const sections = parseMarkdownSections(file.title, content);
        if (claims.claims.length && sections.length && !sections[0].claims) sections[0].claims = claims.claims;
        parsed = { ok: true, sections };
      } else parsed = parseJsonlSections(content, claims.claims);
      if (!parsed.ok) return parsed;
      totalSections += parsed.sections.length;
      if (totalSections > limits.maxSections) return fail('j-import-section-count-exceeded', { limit: limits.maxSections });
      entries.push({ sourceKey: file.sourceKey.trim(), version: file.version.trim(), title: file.title.trim(),
        publisher: text(file.publisher) || manifest.publisher.trim(), license: text(file.license) || manifest.license.trim(),
        topics: Array.isArray(file.topics) ? file.topics.filter((t) => typeof t === 'string') : [],
        validFrom: text(file.validFrom) || null, validUntil: text(file.validUntil) || null,
        supersedes: Array.isArray(file.supersedes) ? file.supersedes.filter((v) => typeof v === 'string') : [],
        conflictsWith: Array.isArray(file.conflictsWith) ? file.conflictsWith.filter((v) => typeof v === 'string') : [],
        filePath: file.path, fileDigest, format: kind, sections: parsed.sections });
    }
    const keys = new Set();
    for (const entry of entries) {
      const key = `${entry.sourceKey}\u0000${entry.version}`;
      if (keys.has(key)) return fail('j-manifest-duplicate-source-version', { sourceKey: entry.sourceKey, version: entry.version });
      keys.add(key);
    }
    const filesDigest = JSON.stringify({ kind: 'directory', manifestSha: sha256(rawManifest), files: entries.map((e) => ({ path: e.filePath, sha: e.fileDigest })).sort((a, b) => a.path.localeCompare(b.path)) });
    return { ok: true, digest: sha256(filesDigest), format: 'package', visibility, public: manifest.public === true,
      packageInfo: { packageId: manifest.packageId.trim(), packageVersion: manifest.packageVersion.trim(), publisher: manifest.publisher.trim(), license: manifest.license.trim(), manifestDigest: sha256(rawManifest) },
      entries };
  }

  const fileName = sourcePath ? path.basename(sourcePath) : (text(input.title) || 'inline-knowledge');
  if (format !== 'markdown' && format !== 'jsonl') return fail('j-import-format-invalid');
  if (Buffer.byteLength(sourceText, 'utf8') > limits.maxFileBytes) return fail('j-import-file-too-large', { limit: limits.maxFileBytes });
  const sourceKey = text(input.sourceKey) || path.basename(fileName, path.extname(fileName)) || 'imported';
  const title = text(input.title) || sourceKey;
  const fileDigest = sha256(sourceText);
  const one = singleEntry({ sourceKey, version: text(input.version) || 'file', title, fileDigest, filePath: fileName, format, content: sourceText, claims: [] });
  if (!one.ok) return one;
  if (one.sections.length > limits.maxSections) return fail('j-import-section-count-exceeded', { limit: limits.maxSections });
  return { ok: true, digest: sha256(`${format}\u0000${sourceText}`), format, visibility, public: false,
    packageInfo: { packageId: sourceKey, packageVersion: text(input.version) || 'file', publisher: text(input.publisher) || 'local-user', license: text(input.license) || 'private-local', manifestDigest: null },
    entries: [one] };
}

export { sha256 as jImportSha256, normalizeClaims as normalizeJClaims };
