/**
 * H memory subject identity and narrative perspective — pure deterministic rules.
 *
 * This module never reads files, calls a model or talks to the network. It
 * turns explicit person IDs and role rows into a view sentence. It never
 * rewrites a stored memory summary and never changes text inside a raw quote.
 * Missing or ambiguous identity information falls back to names/neutral text.
 */

// `self` is the exact viewer-only mode: only the viewer is mapped to "我",
// every other person keeps their name, and no relative time word or aspect
// particle is added. It exists so an owner can read "我夸小小汐好看。" without
// the diary "了"/time-word suffix and without needing an addressee.
export const H_PERSPECTIVE_MODES = Object.freeze(['neutral', 'recall', 'diary', 'quote', 'self']);
export const H_VIEW_LANGUAGES = Object.freeze(['zh', 'en']);
export const H_PERSON_KINDS = Object.freeze(['user', 'agent', 'other', 'group', 'unknown']);
export const H_NAME_KINDS = Object.freeze(['display', 'alias', 'nickname', 'title']);
export const H_QUOTE_POLICIES = Object.freeze(['stored', 'reference-only']);
export const H_CLAIM_ROLES = Object.freeze(['speaker', 'listener', 'actor', 'target', 'mentioned']);
export const H_ROLE_RESOLUTIONS = Object.freeze(['resolved', 'unresolved', 'ambiguous', 'unknown', 'group']);
export const H_CLAIM_CERTAINTIES = Object.freeze(['confirmed', 'medium', 'low', 'unknown']);
export const H_LEGACY_IDENTITY_NOTICE = '主体待确认';

const CONTROL = /[\u0000-\u001f\u007f]/;
const CONTROL_ALL = /[\u0000-\u001f\u007f]/g;
const PRONOUN_ZH = /我们|你们|他们|她们|它们|咱们|自己|我|你|您|他|她|它/;
const PRONOUN_EN = /\b(?:i|me|my|mine|you|your|yours|he|him|his|she|her|hers|it|its|we|us|our|they|them|their|themselves|myself|yourself)\b/i;

export function normalizePersonName(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function displayNameText(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ');
}

export function legacySummaryHasPronouns(text) {
  if (typeof text !== 'string' || !text.trim()) return false;
  return PRONOUN_EN.test(text) || PRONOUN_ZH.test(text);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function plain(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function safeText(value, fallback = '') {
  const text = plain(value, fallback);
  return CONTROL.test(text) ? text.replace(CONTROL_ALL, ' ').trim() : text.trim();
}

function isoDayNumber(utcMs, timeZone) {
  if (!Number.isFinite(utcMs) || typeof timeZone !== 'string' || !timeZone.trim()) return null;
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone.trim(), year: 'numeric', month: '2-digit', day: '2-digit',
    });
    const values = {};
    for (const part of formatter.formatToParts(new Date(utcMs))) {
      if (part.type === 'year' || part.type === 'month' || part.type === 'day') values[part.type] = Number(part.value);
    }
    if (!Number.isFinite(values.year) || !Number.isFinite(values.month) || !Number.isFinite(values.day)) return null;
    return Date.UTC(values.year, values.month - 1, values.day) / 86400000;
  } catch {
    return null;
  }
}

/**
 * Relative day words are only produced when both the event instant and the
 * narration instant have an explicit time zone. No login/user timezone is
 * guessed. Returns { word, kind } or { word: '', kind: null }.
 */
export function timeWordFor(occurredAt, narrationAtUtcMs, timeZone, language = 'zh') {
  if (typeof occurredAt !== 'string') return { word: '', kind: null };
  const eventMs = Date.parse(occurredAt);
  if (!Number.isFinite(eventMs) || !Number.isFinite(narrationAtUtcMs)) return { word: '', kind: null };
  const eventDay = isoDayNumber(eventMs, timeZone);
  const narrationDay = isoDayNumber(narrationAtUtcMs, timeZone);
  if (eventDay === null || narrationDay === null) return { word: '', kind: null };
  const diff = narrationDay - eventDay;
  if (diff === 0) return { word: language === 'en' ? 'today' : '今天', kind: 'today' };
  if (diff === 1) return { word: language === 'en' ? 'yesterday' : '昨天', kind: 'yesterday' };
  if (diff >= 2) return { word: language === 'en' ? 'that day' : '那天', kind: 'that-day' };
  return { word: '', kind: null };
}

function personOf(persons, personId) {
  if (!personId || !isRecord(persons)) return null;
  const person = persons[personId];
  return isRecord(person) ? person : null;
}

function personName(person) {
  if (!isRecord(person)) return '';
  if (typeof person.displayName === 'string' && person.displayName.trim()) return displayNameText(person.displayName);
  if (typeof person.name === 'string' && person.name.trim()) return displayNameText(person.name);
  if (Array.isArray(person.names)) {
    const primary = person.names.find((row) => row && row.isPrimary === true && typeof row.name === 'string')
      ?? person.names.find((row) => row && typeof row.name === 'string');
    if (primary) return displayNameText(primary.name);
  }
  return '';
}

function normalizeRole(role) {
  if (!isRecord(role)) return null;
  if (!H_CLAIM_ROLES.includes(role.role)) return null;
  const personId = typeof role.personId === 'string' && role.personId ? role.personId : null;
  let resolution = H_ROLE_RESOLUTIONS.includes(role.resolution) ? role.resolution : (personId ? 'resolved' : 'unresolved');
  if (personId && role.resolution === undefined) resolution = 'resolved';
  if (!personId && role.resolution === 'resolved') resolution = 'unresolved';
  return {
    role: role.role,
    personId,
    surfaceText: typeof role.surfaceText === 'string' ? role.surfaceText : null,
    resolution,
    certainty: H_CLAIM_CERTAINTIES.includes(role.certainty) ? role.certainty : 'medium',
    ordinal: Number.isInteger(role.ordinal) && role.ordinal >= 0 ? role.ordinal : 0,
  };
}

function claimRoles(claim, roleName) {
  const roles = Array.isArray(claim?.roles) ? claim.roles.map(normalizeRole).filter(Boolean) : [];
  return roles.filter((role) => role.role === roleName).sort((a, b) => a.ordinal - b.ordinal);
}

function roleList(claim) {
  return Array.isArray(claim?.roles) ? claim.roles.map(normalizeRole).filter(Boolean) : [];
}

function identityStatusOf(claims, utterances, persons) {
  if (claims.length === 0 && utterances.length === 0) return 'unresolved';
  let sawRole = false;
  let partial = false;
  for (const claim of claims) {
    const roles = roleList(claim);
    if (roles.length > 0) sawRole = true;
    for (const role of roles) {
      if (role.resolution === 'resolved') {
        if (!role.personId || !personOf(persons, role.personId) || !personName(personOf(persons, role.personId))) partial = true;
      } else if (role.resolution === 'group') {
        const groupPerson = personOf(persons, role.personId);
        if (!role.surfaceText && !(groupPerson && personName(groupPerson))) partial = true;
      } else {
        partial = true;
      }
    }
  }
  for (const utterance of utterances) {
    if (!utterance || typeof utterance !== 'object') continue;
    if (!utterance.speakerPersonId || !personOf(persons, utterance.speakerPersonId)
      || !personName(personOf(persons, utterance.speakerPersonId))) partial = true;
    if (!utterance.listenerPersonId || !personOf(persons, utterance.listenerPersonId)
      || !personName(personOf(persons, utterance.listenerPersonId))) partial = true;
  }
  if (partial) return 'partial';
  if (!sawRole && utterances.length > 0) return 'partial';
  if (!sawRole) return 'unresolved';
  return 'resolved';
}

/**
 * Render one deterministic perspective view.
 *
 * record: { memoryId?, content, legacy?, claims[], utterances[], persons{}, identityStatus? }
 * view:   { mode, viewerPersonId?, addresseePersonId?, scene?, language?,
 *           narrationAtUtcMs?, timeZone? }
 */
export function renderPerspective(record = {}, view = {}) {
  const safeRecord = isRecord(record) ? record : {};
  const safeView = isRecord(view) ? view : {};
  let requestedMode = H_PERSPECTIVE_MODES.includes(safeView.mode) ? safeView.mode : 'neutral';
  // `viewerOnly: true` is an alias for the exact viewer-only mode when the
  // caller did not explicitly ask for quote/neutral rendering.
  if (safeView.viewerOnly === true && (safeView.mode === undefined || safeView.mode === 'neutral' || safeView.mode === 'recall')) {
    requestedMode = 'self';
  }
  const language = safeView.language === 'en' ? 'en' : 'zh';
  const claims = Array.isArray(safeRecord.claims) ? safeRecord.claims : [];
  const utterances = Array.isArray(safeRecord.utterances) ? safeRecord.utterances : [];
  const persons = isRecord(safeRecord.persons) ? safeRecord.persons : {};
  const storedContent = typeof safeRecord.content === 'string' ? safeRecord.content : '';
  const legacy = safeRecord.legacy === undefined
    ? (claims.length === 0 && utterances.length === 0)
    : safeRecord.legacy === true;
  const identityStatus = safeRecord.identityStatus && ['resolved', 'partial', 'unresolved'].includes(safeRecord.identityStatus)
    ? safeRecord.identityStatus
    : (legacy ? 'unresolved' : identityStatusOf(claims, utterances, persons));
  const narrationAtUtcMs = Number.isFinite(safeView.narrationAtUtcMs)
    ? safeView.narrationAtUtcMs
    : (Number.isFinite(safeView.nowUtcMs) ? safeView.nowUtcMs : null);
  const timeZone = typeof safeView.timeZone === 'string' ? safeView.timeZone : null;
  const segments = [];
  const unresolved = [];
  const usedPronouns = [];
  const base = {
    ok: true, requestedMode, mode: requestedMode, renderedMode: requestedMode,
    language, legacy, identityStatus, segments, unresolved, usedPronouns,
    quote: { available: false, why: 'not-quote-mode' },
    needsIdentityConfirmation: false, fallback: null, refused: false,
    notice: null, narrationAtUtcMs, timeZone, timeWord: null,
  };
  const quoteCitations = utterances.filter((utterance) => isRecord(utterance)).map((utterance) => ({
    utteranceId: utterance.id ?? null, sourceId: utterance.sourceId ?? null,
    sourceRef: utterance.sourceRef ?? null, sourceModule: utterance.sourceModule ?? null,
    quotePolicy: utterance.quotePolicy ?? null, quoteAvailable: utterance.quoteAvailable === true,
  })).filter((item) => item.sourceId || item.sourceRef || item.sourceModule || item.utteranceId);
  const citationText = quoteCitations.map((citation) => {
    const label = [citation.sourceModule, citation.sourceRef].filter(Boolean).join(':');
    return label || citation.utteranceId || citation.sourceId || '';
  }).filter(Boolean).join('; ');

  if (legacy) {
    if (storedContent) segments.push({ kind: 'legacy', text: storedContent });
    return {
      ...base,
      mode: requestedMode,
      renderedMode: 'neutral',
      text: storedContent,
      segments,
      identityStatus: 'unresolved',
      needsIdentityConfirmation: true,
      refused: requestedMode !== 'neutral',
      fallback: requestedMode === 'neutral' ? 'legacy-unresolved' : 'legacy-unresolved-refused',
      notice: H_LEGACY_IDENTITY_NOTICE,
      quote: { available: false, why: 'legacy-no-structured-quote', citations: quoteCitations, citationText },
    };
  }

  const viewer = personOf(persons, safeView.viewerPersonId);
  const addressee = personOf(persons, safeView.addresseePersonId);
  const viewerPersonId = viewer && typeof safeView.viewerPersonId === 'string' ? safeView.viewerPersonId : null;
  const addresseePersonId = addressee && typeof safeView.addresseePersonId === 'string' ? safeView.addresseePersonId : null;
  const involvedIds = new Set();
  for (const claim of claims) for (const role of roleList(claim)) if (role.personId) involvedIds.add(role.personId);
  for (const utterance of utterances) {
    if (utterance?.speakerPersonId) involvedIds.add(utterance.speakerPersonId);
    if (utterance?.listenerPersonId) involvedIds.add(utterance.listenerPersonId);
  }
  if (viewerPersonId) involvedIds.add(viewerPersonId);
  if (addresseePersonId) involvedIds.add(addresseePersonId);
  const nameCounts = new Map();
  for (const id of involvedIds) {
    const name = normalizePersonName(personName(personOf(persons, id)));
    if (!name) continue;
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }
  const ambiguousNames = new Set([...nameCounts.entries()].filter(([, count]) => count > 1).map(([name]) => name));

  const displayNameOf = (personId) => {
    const person = personOf(persons, personId);
    const display = personName(person);
    if (!person || !display) return { text: '某人', exists: false, collision: false };
    const collision = ambiguousNames.has(normalizePersonName(display));
    return {
      text: collision ? `${display}（${String(personId).slice(-4)}）` : display,
      exists: true, collision,
    };
  };

  const appendNameOrPronoun = (personId, roleName, allowPronouns) => {
    const info = displayNameOf(personId);
    if (info.exists) {
      if (allowPronouns && !info.collision) {
        if (requestedMode === 'recall') {
          if (personId === viewerPersonId && personId !== addresseePersonId) {
            usedPronouns.push({ text: '我', personId, role: roleName });
            segments.push({ kind: 'pronoun', text: '我', personId, role: roleName });
            return '我';
          }
          if (personId === addresseePersonId && personId !== viewerPersonId) {
            usedPronouns.push({ text: '你', personId, role: roleName });
            segments.push({ kind: 'pronoun', text: '你', personId, role: roleName });
            return '你';
          }
        } else if ((requestedMode === 'diary' || requestedMode === 'self') && personId === viewerPersonId) {
          usedPronouns.push({ text: '我', personId, role: roleName });
          segments.push({ kind: 'pronoun', text: '我', personId, role: roleName });
          return '我';
        }
      }
      segments.push({ kind: 'name', text: info.text, personId, role: roleName, disambiguated: info.collision });
      return info.text;
    }
    unresolved.push({ role: roleName, personId: personId ?? null, reason: 'person-missing' });
    segments.push({ kind: 'placeholder', text: '某人', role: roleName });
    return '某人';
  };

  const resolveRole = (claim, roleName) => {
    const rows = claimRoles(claim, roleName);
    if (rows.length === 0) {
      unresolved.push({ role: roleName, personId: null, reason: 'role-missing', claimId: claim?.id ?? null });
      return { ok: false, roleName, text: '某人', ambiguous: false, groupSurface: false };
    }
    const role = rows[0];
    const person = personOf(persons, role.personId);
    if (role.resolution === 'resolved' && role.personId && person && personName(person)) {
      return { ok: true, roleName, personId: role.personId, role, group: false, ambiguous: false, groupSurface: false };
    }
    if (role.resolution === 'group' && role.personId && person && personName(person)) {
      return { ok: true, roleName, personId: role.personId, role, group: true, ambiguous: false, groupSurface: false };
    }
    if (role.resolution === 'group' && role.surfaceText) {
      const text = safeText(role.surfaceText, '一些人');
      unresolved.push({ role: roleName, personId: role.personId ?? null, reason: 'group-surface', claimId: claim?.id ?? null });
      return { ok: false, roleName, text, role, ambiguous: false, group: true, groupSurface: true };
    }
    unresolved.push({
      role: roleName, personId: role.personId ?? null, reason: role.resolution, claimId: claim?.id ?? null,
    });
    return {
      ok: false, roleName, role,
      text: role.resolution === 'ambiguous' ? '某人（身份待确认）' : '某人',
      ambiguous: role.resolution === 'ambiguous', groupSurface: false,
    };
  };

  const renderEventClaim = (claim) => {
    const layer = Number.isInteger(claim.layer) && claim.layer >= 0 ? claim.layer : 0;
    const reported = claim.reported === true || layer > 0;
    const actor = resolveRole(claim, 'actor');
    const target = resolveRole(claim, 'target');
    const predicate = typeof claim.predicate === 'string' ? safeText(claim.predicate) : '';
    const objectText = typeof claim.objectText === 'string' ? claim.objectText : '';
    if (!predicate) {
      unresolved.push({ role: 'predicate', personId: null, reason: 'predicate-missing', claimId: claim?.id ?? null });
      return null;
    }
    let fallback = null;
    if (!actor.ok) fallback = actor.groupSurface ? 'group-surface' : (actor.ambiguous ? 'ambiguous-role' : 'unresolved-role');
    if (!target.ok && !fallback) fallback = target.groupSurface ? 'group-surface' : (target.ambiguous ? 'ambiguous-role' : 'unresolved-role');
    let allowPronouns = false;
    if (requestedMode === 'neutral' || reported) {
      allowPronouns = false;
    } else if (requestedMode === 'recall') {
      if (!viewerPersonId || !addresseePersonId) fallback = fallback ?? (!viewerPersonId ? 'missing-viewer' : 'missing-addressee');
      else if (viewerPersonId === addresseePersonId) fallback = fallback ?? 'viewer-addressee-same';
      else allowPronouns = true;
    } else if (requestedMode === 'diary' || requestedMode === 'self') {
      if (!viewerPersonId) fallback = fallback ?? 'missing-viewer';
      else allowPronouns = true;
    }
    if (reported) allowPronouns = false;
    if (!actor.ok || !target.ok) allowPronouns = false;
    const actorIds = claimRoles(claim, 'actor').map((role) => role.personId).filter(Boolean);
    const targetIds = claimRoles(claim, 'target').map((role) => role.personId).filter(Boolean);
    if (actorIds.length === 1 && targetIds.length === 1 && actorIds[0] === targetIds[0]) {
      allowPronouns = false;
      fallback = fallback ?? 'same-person-role';
    }
    if (actorIds.some((id) => ambiguousNames.has(normalizePersonName(personName(personOf(persons, id)))))
      || targetIds.some((id) => ambiguousNames.has(normalizePersonName(personName(personOf(persons, id)))))) {
      allowPronouns = false;
      fallback = fallback ?? 'same-name-ambiguous';
    }
    let actorText;
    if (actor.ok) actorText = appendNameOrPronoun(actor.personId, 'actor', allowPronouns && !actor.group);
    else {
      actorText = actor.text;
      segments.push({ kind: actor.groupSurface ? 'name' : 'placeholder', text: actor.text, role: 'actor', group: actor.groupSurface || actor.group });
    }
    let targetText;
    if (target.ok) targetText = appendNameOrPronoun(target.personId, 'target', allowPronouns && !target.group);
    else {
      targetText = target.text;
      segments.push({ kind: target.groupSurface ? 'name' : 'placeholder', text: target.text, role: 'target', group: target.groupSurface || target.group });
    }
    const eventAt = typeof claim.occurredAt === 'string' ? claim.occurredAt : (typeof safeRecord.occurredAt === 'string' ? safeRecord.occurredAt : null);
    // The exact viewer-only mode never adds a relative time word; neither does
    // neutral or a reported claim. Recall/diary keep their existing contract.
    const relativeMode = requestedMode === 'recall' || requestedMode === 'diary';
    const timeWord = relativeMode && (allowPronouns || (requestedMode === 'diary' && !reported && viewerPersonId))
      ? timeWordFor(eventAt, narrationAtUtcMs, timeZone, language).word : '';
    let aspect = '';
    if (language === 'zh' && requestedMode === 'diary' && !reported) aspect = '了';
    let text;
    if (language === 'en') {
      const time = timeWord ? ` ${timeWord}` : '';
      text = `${actorText}${time} ${predicate} ${targetText}${objectText ? ` ${objectText}` : ''}.`;
    } else {
      text = `${actorText}${timeWord}${predicate}${targetText}${objectText}${aspect}。`;
    }
    if (reported) {
      text = language === 'en' ? `Reported: ${text}` : `转述：${text}`;
    }
    return { text, fallback, timeWord };
  };

  if (requestedMode === 'quote') {
    const available = [];
    const unavailableReasons = [];
    for (const utterance of utterances) {
      if (!isRecord(utterance)) continue;
      const quoteText = utterance.rawQuote;
      if (utterance.quoteAvailable === true && typeof quoteText === 'string') available.push({ utterance, quoteText });
      else unavailableReasons.push(utterance.quoteUnavailableReason || utterance.quotePolicy || 'quote-unavailable');
    }
    if (available.length === 0) {
      const neutral = renderPerspective({ ...safeRecord, legacy: false }, { ...safeView, mode: 'neutral' });
      return {
        ...base,
        mode: 'quote', renderedMode: 'neutral', text: neutral.text,
        segments: neutral.segments, unresolved: neutral.unresolved, usedPronouns: [],
        identityStatus,
        quote: { available: false, why: unavailableReasons[0] || 'no-utterance', citations: quoteCitations, citationText },
        fallback: 'quote-unavailable', needsIdentityConfirmation: identityStatus !== 'resolved',
        neutralFallback: true,
      };
    }
    const quoteSegments = [];
    const quoteTexts = [];
    const sourceIds = [];
    for (const { utterance, quoteText } of available) {
      const speakerId = utterance.speakerPersonId ?? null;
      const speakerInfo = displayNameOf(speakerId);
      const speaker = speakerInfo.exists ? speakerInfo.text : '某人';
      if (!speakerInfo.exists) unresolved.push({ role: 'speaker', personId: speakerId, reason: 'person-missing', utteranceId: utterance.id ?? null });
      quoteSegments.push({ kind: 'name', text: speaker, personId: speakerId, role: 'speaker', disambiguated: speakerInfo.collision });
      quoteSegments.push({ kind: 'template', text: language === 'en' ? ' said “' : '说“' });
      quoteSegments.push({ kind: 'quote', text: quoteText, utteranceId: utterance.id ?? null, exact: true, sourceId: utterance.sourceId ?? null });
      quoteSegments.push({ kind: 'template', text: language === 'en' ? '”.' : '”。' });
      quoteTexts.push(quoteText);
      if (utterance.sourceId) sourceIds.push(utterance.sourceId);
    }
    const text = available.map(({ utterance, quoteText }) => {
      const speakerInfo = displayNameOf(utterance.speakerPersonId ?? null);
      const speaker = speakerInfo.exists ? speakerInfo.text : '某人';
      return language === 'en' ? `${speaker} said “${quoteText}”.` : `${speaker}说“${quoteText}”。`;
    }).join(language === 'en' ? ' ' : '');
    segments.push(...quoteSegments);
    return {
      ...base, mode: 'quote', renderedMode: 'quote', text, segments, identityStatus,
      quote: { available: true, exact: true, texts: quoteTexts, sourceIds: [...new Set(sourceIds)], count: quoteTexts.length,
        citations: quoteCitations, citationText },
      needsIdentityConfirmation: identityStatus !== 'resolved',
    };
  }

  const eventClaims = claims.filter((claim) => isRecord(claim)
    && (claimRoles(claim, 'actor').length > 0 || claimRoles(claim, 'target').length > 0 || typeof claim.predicate === 'string'));
  const renderedClaims = [];
  const fallbacks = [];
  for (const claim of eventClaims) {
    const rendered = renderEventClaim(claim);
    if (rendered) {
      renderedClaims.push(rendered);
      if (rendered.fallback) fallbacks.push(rendered.fallback);
    }
  }
  if (renderedClaims.length === 0) {
    if (storedContent) segments.push({ kind: 'legacy', text: storedContent });
    return {
      ...base, mode: requestedMode, renderedMode: 'neutral', text: storedContent,
      segments, identityStatus, fallback: 'no-structured-frame',
      needsIdentityConfirmation: identityStatus !== 'resolved',
      notice: identityStatus !== 'resolved' || requestedMode !== 'neutral' ? H_LEGACY_IDENTITY_NOTICE : null,
    };
  }
  const text = renderedClaims.map((item) => item.text).join(language === 'en' ? ' ' : '');
  const fallback = fallbacks[0] ?? null;
  const firstTime = renderedClaims.map((item) => item.timeWord).find(Boolean) ?? null;
  return {
    ...base, mode: requestedMode,
    renderedMode: requestedMode,
    text,
    segments,
    usedPronouns,
    unresolved,
    identityStatus,
    fallback,
    timeWord: firstTime,
    needsIdentityConfirmation: identityStatus !== 'resolved'
      || Boolean(fallback && ['unresolved-role', 'ambiguous-role', 'same-name-ambiguous', 'same-person-role', 'missing-viewer', 'missing-addressee', 'viewer-addressee-same'].includes(fallback)),
    notice: identityStatus !== 'resolved' || fallback === 'unresolved-role' || fallback === 'ambiguous-role'
      ? H_LEGACY_IDENTITY_NOTICE : null,
    quote: { available: false, why: 'not-quote-mode' },
  };
}

export default { renderPerspective, timeWordFor, legacySummaryHasPronouns, normalizePersonName, displayNameText };
