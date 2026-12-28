/**
 * Heuristics for the public READMEs. These checks are intentionally narrow:
 * they keep release history out of the homepage and catch mechanically wrong
 * versioned document links. They are not a general prose or link validator.
 */

export const README_PARAGRAPH_LIMITS = Object.freeze({ zh: 600, en: 1200 });

const FENCE_RE = /^\s*(```|~~~)/;
const RELEASE_HISTORY_START = /^\s*\*\*(?:Soulheart\s+)?(?:The\s+)?(?:released\s+|published\s+)?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/;
const VERSIONED_GUIDE_LINK = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\s+(?:用户指南|版本说明|验证记录|Release Notes|User Guide|Verification Record|Verification)(?=$|[\s（(·,，—–/-])/i;

function maskNewlinesOnly(match) {
  return match.replace(/[^\n]/g, ' ');
}

/** Blank code fences and HTML comments without changing line numbers. */
export function maskNonProse(text) {
  const lines = text.split(/\r?\n/);
  let inFence = false;
  const fenced = lines.map((line) => {
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      return '';
    }
    return inFence ? '' : line;
  });
  return fenced.join('\n')
    .replace(/<!--[\s\S]*?-->/g, maskNewlinesOnly)
    .replace(/`[^`\n]*`/g, maskNewlinesOnly);
}

export function visibleText(text) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<https?:\/\/[^>]+>/gi, ' ')
    .replace(/https?:\/\/[^\s<>()]+/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[*_~`#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pushBlock(blocks, current) {
  if (!current) return;
  const text = current.lines.join('\n');
  const visible = visibleText(text);
  if (visible.length > 0) blocks.push({ line: current.line, text: visible });
}

/**
 * Split Markdown into readable prose blocks: blank lines, headings, tables,
 * images and HTML-only lines are boundaries; list items and blockquotes keep
 * their own block so many short bullets are not counted as one paragraph.
 */
export function proseBlocks(maskedText) {
  const blocks = [];
  let current = null;
  const flush = () => {
    pushBlock(blocks, current);
    current = null;
  };
  const lines = maskedText.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();
    if (trimmed === '' || /^#{1,6}\s/.test(line) || /^\|/.test(trimmed) || /^([-*_])(?:\s*\1){2,}\s*$/.test(trimmed)) {
      flush();
      continue;
    }
    const withoutImages = line.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
    const visibleLine = visibleText(withoutImages);
    if (visibleLine.length === 0) {
      flush();
      continue;
    }
    const list = /^\s*(?:[-*+]|\d+[.)])\s+/.test(line);
    const quote = /^\s*>\s?/.test(line);
    if (list) {
      flush();
      current = { line: index + 1, kind: 'list', lines: [line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')] };
    } else if (quote) {
      if (!current || current.kind !== 'blockquote') {
        flush();
        current = { line: index + 1, kind: 'blockquote', lines: [] };
      }
      current.lines.push(line.replace(/^\s*>\s?/, ''));
    } else {
      if (!current) current = { line: index + 1, kind: 'paragraph', lines: [] };
      current.lines.push(line);
    }
  }
  flush();
  return blocks;
}

/**
 * README-only guards:
 * - paragraphs that open with a bold version headline must not describe an
 *   older release (rolling release history belongs in CHANGELOG);
 * - prose paragraphs must stay readable (visible text, not URLs/code/images).
 */
export function checkReadmeProse(text, {
  language,
  packageVersion = null,
  stableVersion = null,
} = {}) {
  const issues = [];
  const limits = README_PARAGRAPH_LIMITS;
  const limit = limits[language] ?? limits.zh;
  const masked = maskNonProse(text);
  const allowedVersions = new Set([packageVersion, stableVersion].filter(Boolean));
  const lines = masked.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const match = RELEASE_HISTORY_START.exec(lines[index]);
    if (!match) continue;
    if (allowedVersions.has(match[1])) continue;
    issues.push({
      code: 'historical-release-paragraph',
      line: index + 1,
      message: `paragraph opens with historical version ${match[1]}; keep rolling release history in CHANGELOG and release notes`,
    });
  }
  for (const block of proseBlocks(masked)) {
    if (block.text.length <= limit) continue;
    issues.push({
      code: 'overlong-paragraph',
      line: block.line,
      message: `paragraph has ${block.text.length} visible characters (limit ${limit}); shorten it or move detail to docs`,
    });
  }
  return { ok: issues.length === 0, issues };
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

/**
 * A link label that starts with one version and a document type must point to
 * that same version. Labels naming multiple versions (upgrade references) and
 * external URLs are intentionally outside this mechanical check.
 */
export function findVersionedLinkMismatches(text) {
  const masked = maskNonProse(text);
  const issues = [];
  const linkRe = /(?<!!)\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of masked.matchAll(linkRe)) {
    const label = match[1].trim();
    const target = match[2].replace(/^<|>$/g, '');
    const expected = VERSIONED_GUIDE_LINK.exec(label);
    if (!expected) continue;
    if (/^(?:https?:|mailto:|#)/i.test(target)) continue;
    const pathPart = target.split(/[?#]/)[0];
    const targetVersions = [...pathPart.matchAll(/v?(\d+\.\d+\.\d+)(?![0-9A-Za-z])/g)].map((entry) => entry[1]);
    if (targetVersions.includes(expected[1])) continue;
    issues.push({
      code: 'versioned-link-mismatch',
      line: lineOf(masked, match.index),
      message: `label names ${expected[1]} but link target ${target} does not`,
    });
  }
  return { ok: issues.length === 0, issues };
}
