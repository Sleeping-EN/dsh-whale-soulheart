/**
 * Minimal synthetic interfaces for H's P1 neighbours (09–12).
 * They do not call models, schedules, C mood storage, persona storage or G
 * delivery. H owns facts/access; these helpers may only reorder or propose.
 */
export function cAssistRanking(authorizedCandidates, { preferMemoryIds = [] } = {}) {
  const source = Array.isArray(authorizedCandidates) ? authorizedCandidates : [];
  const preferred = new Set(Array.isArray(preferMemoryIds) ? preferMemoryIds : []);
  const items = source.map((item, index) => ({ item, index }))
    .sort((a, b) => Number(preferred.has(b.item?.memory?.id ?? b.item?.id)) - Number(preferred.has(a.item?.memory?.id ?? a.item?.id)) || a.index - b.index)
    .map((entry) => entry.item);
  return { items, originalCount: source.length, sameMembers: items.length === source.length, contentChanged: false, scopeChanged: false };
}

export function considerGroomingOpportunity({ eventId = null, candidates = 0, budget = 1 } = {}) {
  const count = Number.isFinite(candidates) ? Math.max(0, candidates) : 0;
  const remaining = Number.isFinite(budget) ? budget : 0;
  if (count === 0) return { decision: 'skip', reason: 'no-candidates', writes: 0, scheduled: false };
  if (remaining <= 0) return { decision: 'skip', reason: 'budget-exhausted', writes: 0, scheduled: false };
  return { decision: 'consider', reason: 'controlled-opportunity', candidates: count, budget: remaining, writes: 0, scheduled: false, eventId };
}

export function growthSuggestionCandidates(memories = []) {
  const items = [];
  for (const memory of Array.isArray(memories) ? memories : []) {
    if (!memory || memory.status !== 'active') continue;
    if ((memory.marks ?? []).some((mark) => mark === 'reference_only' || mark === 'do_not_infer')) continue;
    if (!['rule', 'goal', 'fact', 'preference'].includes(memory.kind)) continue;
    items.push({ target: 'I', memoryId: memory.id ?? null, suggestion: `可考虑把这条已确认内容交给 I 核对：${String(memory.content ?? '').slice(0, 120)}`,
      writesPersona: false, requiresExistingUserRule: true });
  }
  return items;
}

export function explicitReviewCandidates(authorizedMemories = []) {
  return (Array.isArray(authorizedMemories) ? authorizedMemories : [])
    .filter((memory) => memory && memory.status === 'active' && !(memory.marks ?? []).some((mark) => mark === 'no_proactive' || mark === 'reference_only'))
    .map((memory) => ({ memoryId: memory.id, status: memory.status }));
}

/**
 * REF-06: verification effort is proportional to declared impact (importance).
 * This is a read-only assessment: it never upgrades epistemic/confidence and
 * never claims a claim is true merely because the user saved it.
 */
export function verificationAssessment(memory = {}) {
  const importance = memory.importance ?? 'normal';
  const highImpact = importance === 'core' || importance === 'important';
  const confirmed = memory.confidence === 'confirmed' && memory.epistemic !== 'inferred';
  return {
    memoryId: memory.id ?? null,
    impactLevel: highImpact ? 'high' : 'ordinary',
    importance,
    confidence: memory.confidence ?? null,
    epistemic: memory.epistemic ?? null,
    verified: confirmed,
    needsExplicitVerification: highImpact && !confirmed,
    confidenceChanged: false,
    note: 'Impact raises the verification requirement; it does not change confidence or truth.',
  };
}
