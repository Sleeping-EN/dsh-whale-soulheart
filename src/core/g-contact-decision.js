/**
 * 4.14.0 G proactive contact — strict internal decision contract.
 *
 * This module is pure: it has no Host, channel, model or storage access. A
 * caller may give the validated result to a coordinator; nothing here sends,
 * writes a reminder or creates chat content.
 */

export const G_CONTACT_DECISION_SCHEMA_VERSION = 1;
export const G_CONTACT_DECISIONS = Object.freeze(['contact', 'rest', 'defer', 'keep-thought', 'abandon']);
export const G_CONTACT_CONTENT_SOURCES = Object.freeze(['static-template', 'user-template', 'model', 'source-content']);
export const G_CONTACT_REASON_CLASSES = Object.freeze(['voluntary', 'system', 'delivery']);
export const G_CONTACT_CONTENT_MAX_LENGTH = 1000;

/**
 * Reason codes are bounded by decision. The service only uses a subset when
 * it is the decision author (rules); a hidden model provider must use this
 * same table. Unknown reasons are rejected instead of being stored.
 */
export const G_CONTACT_REASON_CODES = Object.freeze({
  contact: Object.freeze(['configured-template', 'approved-source', 'user-requested', 'model-selected']),
  rest: Object.freeze(['voluntary-rest', 'not-now', 'low-energy', 'chose-silence']),
  defer: Object.freeze(['later', 'quiet-now', 'timing']),
  'keep-thought': Object.freeze(['keep-private', 'not-shared']),
  abandon: Object.freeze(['no-longer-relevant', 'stale', 'avoid-pressure']),
});

const DECISION_FIELDS = new Set(['schemaVersion', 'decision', 'reasonCode', 'deferUntilUtcMs']);
const DEFAULT_MAX_DEFER_MS = 7 * 24 * 60 * 60 * 1000;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function fail(code, detail = undefined) {
  return { ok: false, code, ...(detail === undefined ? {} : { detail }) };
}

function reasonAllowed(decision, reasonCode) {
  return G_CONTACT_REASON_CODES[decision]?.includes(reasonCode) === true;
}

/**
 * Strictly validate an already structured decision. No string coercion, no
 * defaulting, no extra fields. `contact` carries no message text; content is
 * produced only after a valid contact decision.
 */
export function validateContactDecision(raw, {
  nowUtcMs = Date.now(),
  maxDeferMs = DEFAULT_MAX_DEFER_MS,
  minDeferMs = 1,
} = {}) {
  if (!isRecord(raw)) return fail('invalid-decision', 'expected-structured-object');
  for (const key of Object.keys(raw)) {
    if (!DECISION_FIELDS.has(key)) return fail('invalid-decision', 'unexpected-field');
  }
  if (raw.schemaVersion !== G_CONTACT_DECISION_SCHEMA_VERSION) return fail('invalid-decision', 'unsupported-schema');
  if (typeof raw.decision !== 'string' || !G_CONTACT_DECISIONS.includes(raw.decision)) {
    return fail('invalid-decision', 'unknown-decision');
  }
  if (typeof raw.reasonCode !== 'string' || !reasonAllowed(raw.decision, raw.reasonCode)) {
    return fail('invalid-decision', 'reason-code-not-allowed');
  }
  if (raw.decision === 'defer') {
    if (!Number.isFinite(raw.deferUntilUtcMs)) return fail('invalid-decision', 'defer-time-required');
    if (!Number.isFinite(nowUtcMs)) return fail('invalid-decision', 'invalid-now');
    if (!Number.isFinite(maxDeferMs) || maxDeferMs <= 0) return fail('invalid-decision', 'invalid-defer-bound');
    if (raw.deferUntilUtcMs <= nowUtcMs + Math.max(0, minDeferMs)) return fail('invalid-decision', 'defer-time-not-in-future');
    if (raw.deferUntilUtcMs > nowUtcMs + maxDeferMs) return fail('invalid-decision', 'defer-time-too-far');
  } else if (Object.prototype.hasOwnProperty.call(raw, 'deferUntilUtcMs')) {
    return fail('invalid-decision', 'unexpected-defer-time');
  }
  return {
    ok: true,
    decision: {
      schemaVersion: G_CONTACT_DECISION_SCHEMA_VERSION,
      decision: raw.decision,
      reasonCode: raw.reasonCode,
      ...(raw.decision === 'defer' ? { deferUntilUtcMs: raw.deferUntilUtcMs } : {}),
    },
  };
}

/**
 * Parse raw hidden-provider output. Only one plain JSON object is accepted.
 * Blank, NO_REPLY, bracketed actions, fenced JSON, prose, arrays and malformed
 * output are invalid and are never coerced to rest/quiet.
 */
export function parseContactDecisionOutput(output, options = {}) {
  let raw = output;
  if (typeof raw === 'string') {
    const view = visibleValidationText(raw);
    if (!view) return fail('invalid-decision', 'empty-output');
    if (isNoReplyPlaceholder(view)) return fail('invalid-decision', 'no-reply-placeholder');
    if (view.startsWith('```') || view.endsWith('```')) return fail('invalid-decision', 'fenced-output');
    if (!view.startsWith('{') || !view.endsWith('}')) return fail('invalid-decision', 'not-json-object');
    try { raw = JSON.parse(view); } catch { return fail('invalid-decision', 'malformed-json'); }
  }
  return validateContactDecision(raw, options);
}

const INVISIBLE_CHARACTERS = /[\p{Cf}\u200B-\u200D\u2060\uFEFF]/gu;
const PLACEHOLDER_SEPARATORS = /[\s\p{P}\p{Z}\p{Cf}]+/gu;
const BRACKET_GROUP = String.raw`(?:\([^()\r\n]{1,200}\)|（[^（）\r\n]{1,200}）|\[[^\[\]\r\n]{1,200}\]|【[^【】\r\n]{1,200}】)`;
const BRACKET_ONLY = new RegExp(`^(?:${BRACKET_GROUP}[\\p{P}\\p{Z}\\s]*)+$`, 'u');
const MEANINGFUL_CONTENT = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
const PURE_PLACEHOLDERS = new Set([
  'noreply',
  '保持沉默', '保持静默', '选择沉默', '选择静默', '不予回复', '无需回复', '不用回复',
  '不要回复', '暂不回复', '不作回复', '不回复', '不回复了', '沉默', '静默',
]);

/**
 * Validation view: remove invisible format characters (zero-width spaces,
 * joiners, BOM and bidi controls) only for deciding whether content is empty
 * or a placeholder. The accepted text itself is returned unchanged (apart
 * from ordinary leading/trailing whitespace) so legitimate emoji ZWJ sequences
 * and the original wording are preserved.
 */
function visibleValidationText(text) {
  return text.replace(INVISIBLE_CHARACTERS, '').trim();
}

function comparablePlaceholderText(view) {
  return view.replace(PLACEHOLDER_SEPARATORS, '').toLowerCase();
}

function isNoReplyPlaceholder(view) {
  const normalized = comparablePlaceholderText(view);
  if (!normalized) return false;
  // Newlines, tabs, non-breaking/ideographic spaces and repeated placeholder
  // phrases must not evade the placeholder check. Segment the normalized
  // text with the known phrases: "NO\nREPLY" and
  // "（保持静默）\n（不回复）" are placeholders, while prose such as
  // "No reply is needed, ..." or "保持静默，但想陪着你。" is not.
  const reachable = new Array(normalized.length + 1).fill(false);
  reachable[0] = true;
  for (let index = 0; index < normalized.length; index += 1) {
    if (!reachable[index]) continue;
    for (const token of PURE_PLACEHOLDERS) {
      if (normalized.startsWith(token, index)) reachable[index + token.length] = true;
    }
  }
  return reachable[normalized.length];
}

function isBracketedAction(view) {
  // Pure action/placeholder such as "（保持沉默）", "(stretch)" or "[silence]".
  // Sentence punctuation, whitespace or line breaks between/after bracket
  // groups, such as "（保持静默）。\n……" or "（保持静默）\n（不回复）", do not
  // make them ordinary prose. A sentence that merely contains a bracketed
  // word or the word 沉默 is not affected.
  if (view.length > 400) return false;
  return BRACKET_ONLY.test(view);
}

function hasMeaningfulContent(view) {
  return MEANINGFUL_CONTENT.test(view);
}

/**
 * Content is the only field allowed to become user-visible. Empty/placeholder
 * strings are rejected; ordinary prose containing 沉默 is not rejected.
 */
export function validateContactContent(text, { maxLength = G_CONTACT_CONTENT_MAX_LENGTH } = {}) {
  if (typeof text !== 'string') return fail('no-valid-content', 'content-not-string');
  const original = text.trim();
  const view = visibleValidationText(text);
  if (!view) return fail('no-valid-content', 'empty-content');
  if (!Number.isInteger(maxLength) || maxLength < 1 || original.length > maxLength || view.length > maxLength) {
    return fail('no-valid-content', 'content-too-long');
  }
  if (isNoReplyPlaceholder(view)) return fail('no-valid-content', 'no-reply-placeholder');
  if (/^```/.test(view) || /```$/.test(view)) return fail('no-valid-content', 'fenced-content');
  if (isBracketedAction(view)) return fail('no-valid-content', 'bracketed-action');
  // Pure punctuation/symbol noise is not a message. Letters, numbers and
  // pictographic emoji are meaningful; ordinary prose containing 沉默 passes.
  if (!hasMeaningfulContent(view)) return fail('no-valid-content', 'no-meaningful-content');
  return { ok: true, text: original };
}

export function validContentSource(value) {
  return typeof value === 'string' && G_CONTACT_CONTENT_SOURCES.includes(value);
}

/**
 * Deterministic rule path. Rules can only choose contact when an already
 * authorized static/user/source content exists; a missing content source is a
 * system reason, not an autonomous refusal. Rules never invent rest, defer,
 * keep-thought or abandon on the Agent's behalf.
 */
export function decideByRules({ hasContent = false, reasonCode = 'configured-template' } = {}) {
  if (!hasContent) return { ok: false, code: 'no-content-source', reasonClass: 'system' };
  if (!reasonAllowed('contact', reasonCode)) return { ok: false, code: 'invalid-rule-reason-code', reasonClass: 'system' };
  return {
    ok: true,
    decisionSource: 'rules',
    reasonClass: 'voluntary',
    decision: {
      schemaVersion: G_CONTACT_DECISION_SCHEMA_VERSION,
      decision: 'contact',
      reasonCode,
    },
  };
}

export function decisionReasonClass(decision) {
  return decision && G_CONTACT_DECISIONS.includes(decision) ? 'voluntary' : 'system';
}
