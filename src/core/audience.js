/**
 * 4.6 audience labels for private / group scoped content.
 *
 * An audience is an opaque, explicit allowlist identifier. Closeness and an
 * "owner" role are not implicit grants. Derived content only inherits the
 * intersection of all sources; an unknown source has no audience and must
 * stay quarantined rather than falling back to a permissive default.
 */
export const AUDIENCE_LIMIT = 32;

export function normalizeAudience(audiences) {
  if (!Array.isArray(audiences)) return { ok: false, code: 'invalid-audience' };
  const cleaned = [];
  for (const value of audiences) {
    if (typeof value !== 'string') return { ok: false, code: 'invalid-audience' };
    const text = value.trim();
    if (!text || text.length > 160 || /[\r\n]/.test(text)) return { ok: false, code: 'invalid-audience' };
    if (!cleaned.includes(text)) cleaned.push(text);
  }
  if (cleaned.length === 0 || cleaned.length > AUDIENCE_LIMIT) return { ok: false, code: 'invalid-audience' };
  cleaned.sort();
  return { ok: true, audiences: cleaned };
}

export function intersectAudiences(lists) {
  if (!Array.isArray(lists) || lists.length === 0) return { ok: false, code: 'no-sources' };
  let current = null;
  for (const list of lists) {
    const normalized = normalizeAudience(list);
    if (!normalized.ok) return normalized;
    current = current === null ? new Set(normalized.audiences) : new Set(normalized.audiences.filter((item) => current.has(item)));
    if (current.size === 0) return { ok: false, code: 'empty-audience-intersection', audiences: [] };
  }
  return { ok: true, audiences: [...current].sort() };
}

/**
 * Sources are records with `audience` string arrays. A missing/null/empty
 * audience is a quarantined source, not a public source.
 */
export function deriveSourceAudience(sources) {
  if (!Array.isArray(sources) || sources.length === 0) return { ok: false, code: 'no-sources' };
  const lists = [];
  for (const source of sources) {
    if (!source || typeof source !== 'object') return { ok: false, code: 'unknown-source-audience' };
    const normalized = normalizeAudience(source.audience);
    if (!normalized.ok) return { ok: false, code: 'unknown-source-audience' };
    lists.push(normalized.audiences);
  }
  return intersectAudiences(lists);
}

export function audienceAllows(audiences, contextAudience) {
  if (typeof contextAudience !== 'string' || !contextAudience.trim()) return false;
  if (!Array.isArray(audiences)) return false;
  return audiences.includes(contextAudience.trim());
}
