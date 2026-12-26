import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAudience, intersectAudiences, deriveSourceAudience, audienceAllows } from '../src/core/audience.js';

test('4.6 audience labels are normalized as an explicit non-empty allowlist', () => {
  assert.deepEqual(normalizeAudience([' friend:alice ', 'owner', 'friend:alice']), { ok: true, audiences: ['friend:alice', 'owner'] });
  assert.equal(normalizeAudience([]).ok, false);
  assert.equal(normalizeAudience(['']).ok, false);
  assert.equal(normalizeAudience('owner').ok, false);
});

test('4.6 multi-source audience uses the intersection and never widens to a union', () => {
  const merged = intersectAudiences([['owner', 'friend:alice'], ['friend:alice', 'group:g1'], ['friend:alice']]);
  assert.equal(merged.ok, true);
  assert.deepEqual(merged.audiences, ['friend:alice']);
  const empty = intersectAudiences([['owner'], ['friend:alice']]);
  assert.equal(empty.ok, false);
  assert.equal(empty.code, 'empty-audience-intersection');
  assert.equal(intersectAudiences([]).ok, false);
});

test('4.6 unknown source is quarantined and audiences do not grant access by closeness or owner status', () => {
  const known = deriveSourceAudience([{ audience: ['friend:alice'] }, { audience: ['friend:alice', 'owner'] }]);
  assert.equal(known.ok, true);
  assert.deepEqual(known.audiences, ['friend:alice']);
  assert.equal(audienceAllows(known.audiences, 'friend:alice'), true);
  assert.equal(audienceAllows(known.audiences, 'owner'), false);
  const unknown = deriveSourceAudience([{ audience: ['friend:alice'] }, { audience: null }]);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.code, 'unknown-source-audience');
  assert.equal(audienceAllows(known.audiences, 'friend:bob'), false);
});
