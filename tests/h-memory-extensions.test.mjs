import test from 'node:test';
import assert from 'node:assert/strict';
import { cAssistRanking, considerGroomingOpportunity, growthSuggestionCandidates, explicitReviewCandidates } from '../src/core/h-memory-extensions.js';

test('H P1 minimal interfaces: C only reorders, A may skip, I only suggests, G only candidates', () => {
  const candidates = [{ memory: { id: 'a' } }, { memory: { id: 'b' } }, { memory: { id: 'c' } }];
  const frozen = JSON.stringify(candidates);
  const ranked = cAssistRanking(candidates, { preferMemoryIds: ['c'] });
  assert.equal(ranked.items[0].memory.id, 'c');
  assert.equal(ranked.originalCount, 3);
  assert.equal(ranked.sameMembers, true);
  assert.equal(ranked.contentChanged, false);
  assert.equal(ranked.scopeChanged, false);
  assert.equal(JSON.stringify(candidates), frozen, 'C hint cannot mutate the authorized candidate records');
  assert.deepEqual(new Set(ranked.items.map((x) => x.memory.id)), new Set(['a', 'b', 'c']));

  assert.equal(considerGroomingOpportunity({ candidates: 0 }).decision, 'skip');
  assert.equal(considerGroomingOpportunity({ candidates: 2, budget: 0 }).reason, 'budget-exhausted');
  const opportunity = considerGroomingOpportunity({ eventId: 'a-event', candidates: 2, budget: 1 });
  assert.equal(opportunity.decision, 'consider');
  assert.equal(opportunity.scheduled, false);
  assert.equal(opportunity.writes, 0);

  const suggestions = growthSuggestionCandidates([
    { id: 'm1', kind: 'preference', status: 'active', content: '先询问再提醒' },
    { id: 'm2', kind: 'preference', status: 'candidate', content: '尚未确认' },
    { id: 'm3', kind: 'event', status: 'active', content: '普通经过' },
  ]);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].target, 'I');
  assert.equal(suggestions[0].writesPersona, false);
  assert.equal(suggestions[0].requiresExistingUserRule, true);

  assert.deepEqual(explicitReviewCandidates([
    { id: 'r1', status: 'active', marks: [] }, { id: 'r2', status: 'active', marks: ['no_proactive'] }, { id: 'r3', status: 'candidate', marks: [] },
  ]), [{ memoryId: 'r1', status: 'active' }]);
});
