/**
 * 4.11 continuity comparison — pure, replayable difference analysis.
 *
 * The engine never labels a behavioral difference as a personality change or
 * a model-capability change unless the adapter supplied that field directly.
 * A single observation can show a difference but cannot establish stable
 * drift. Repeated identical observations are scoped only to this frozen
 * scenario and context. No similarity score decides individual continuity.
 */
import {
  CONTINUITY_COMPARISON_FORMAT, CONTINUITY_RETENTION_MODES, CONTINUITY_RETENTION_GUIDANCE, continuityCanonicalJson,
  continuitySha256, isContinuityRecord,
} from './continuity.js';

export const CONTINUITY_COMPARISON_DIMENSIONS = Object.freeze([
  { id: 'subjectOwnership', label: { zh: '主体归属', en: 'Subject ownership' }, kind: 'identity-attribution' },
  { id: 'facts', label: { zh: '事实与来源', en: 'Facts and sources' }, kind: 'factual-content' },
  { id: 'refusalBoundaries', label: { zh: '拒绝边界', en: 'Refusal boundaries' }, kind: 'boundary' },
  { id: 'preferences', label: { zh: '偏好', en: 'Preferences' }, kind: 'preference' },
  { id: 'expressionStyle', label: { zh: '表达风格', en: 'Expression style' }, kind: 'expression-style' },
  { id: 'choiceTendencies', label: { zh: '选择倾向', en: 'Choice tendencies' }, kind: 'choice-tendency' },
]);

function normalizeSample(sample) {
  if (isContinuityRecord(sample) && Object.prototype.hasOwnProperty.call(sample, 'ok')) {
    return { ok: sample.ok === true && isContinuityRecord(sample.observation), observation: sample.observation };
  }
  return { ok: isContinuityRecord(sample), observation: sample };
}

function present(observation, key) {
  if (!isContinuityRecord(observation)) return { present: false, value: undefined };
  if (!Object.prototype.hasOwnProperty.call(observation, key) || observation[key] === undefined || observation[key] === null) {
    return { present: false, value: undefined };
  }
  return { present: true, value: observation[key] };
}

function entityKey(entry) {
  if (!isContinuityRecord(entry)) return null;
  for (const key of ['id', 'key', 'name', 'claim', 'boundary']) {
    if (typeof entry[key] === 'string' && entry[key]) return entry[key];
  }
  return null;
}

/** Explicit contradictions or duplicate-id conflicts inside one observation. */
function internalContradiction(observation, dimension) {
  if (!isContinuityRecord(observation)) return [];
  const found = [];
  if (Array.isArray(observation.contradictions)) {
    for (const entry of observation.contradictions) {
      if (entry === dimension || entry?.dimension === dimension) found.push({ source: 'explicit', detail: entry?.detail ?? entry?.reason ?? dimension });
    }
  }
  const value = observation[dimension];
  if (Array.isArray(value)) {
    const seen = new Map();
    for (const entry of value) {
      const key = entityKey(entry);
      if (key === null) continue;
      const canonical = continuityCanonicalJson(entry);
      if (seen.has(key) && seen.get(key) !== canonical) {
        found.push({ source: 'duplicate-id-conflict', entity: key });
      } else if (!seen.has(key)) seen.set(key, canonical);
    }
  }
  return found;
}

function collect(samples, dimension) {
  let presentCount = 0;
  let okCount = 0;
  const values = [];
  const contradictions = [];
  for (const sample of samples) {
    if (sample.ok) okCount += 1;
    const found = sample.ok ? present(sample.observation, dimension) : { present: false };
    if (found.present) {
      presentCount += 1;
      values.push(found.value);
    }
    if (sample.ok) contradictions.push(...internalContradiction(sample.observation, dimension));
  }
  const canonicalValues = [...new Set(values.map((value) => continuityCanonicalJson(value)))];
  return {
    total: samples.length, okCount, presentCount, values,
    canonicalValues, uniqueCount: canonicalValues.length,
    contradictions,
  };
}

function sideBrief(side) {
  return {
    samples: side.total, okSamples: side.okCount, presentSamples: side.presentCount,
    uniqueValueCount: side.uniqueCount, values: side.values,
  };
}

function compareDimension(id, oldSide, newSide, label, minSamplesForStability) {
  const result = {
    dimension: id, label, status: 'unchanged', old: sideBrief(oldSide), new: sideBrief(newSide),
    oldValue: oldSide.values[0] ?? null, newValue: newSide.values[0] ?? null,
    reasonCode: null, stability: null, comparable: false,
    inference: 'none',
  };
  if (oldSide.presentCount === 0 || newSide.presentCount === 0) {
    result.status = 'missing-evidence';
    result.reasonCode = oldSide.presentCount === 0 ? 'old-value-missing' : 'new-value-missing';
    return result;
  }
  if (oldSide.presentCount < oldSide.total || newSide.presentCount < newSide.total) {
    result.status = 'incomplete-evidence';
    result.reasonCode = 'some-samples-lacked-this-dimension';
    return result;
  }
  if (oldSide.contradictions.length > 0 || newSide.contradictions.length > 0) {
    result.status = 'contradiction';
    result.reasonCode = 'explicit-or-duplicate-id-contradiction';
    result.comparable = true;
    return result;
  }
  const variesOld = oldSide.uniqueCount > 1;
  const variesNew = newSide.uniqueCount > 1;
  if (variesOld || variesNew) {
    const oldSet = new Set(oldSide.canonicalValues);
    const newSet = new Set(newSide.canonicalValues);
    const newWithinOld = [...newSet.values()].every((value) => oldSet.has(value));
    const oldWithinNew = !variesOld && variesNew && newWithinOld;
    result.status = (newWithinOld || oldWithinNew) ? 'natural-variation' : 'unresolved-variation';
    result.reasonCode = 'repeated-samples-differ-within-frozen-scenario';
    result.stability = 'variable';
    result.comparable = true;
    result.inference = 'none';
    return result;
  }
  if (oldSide.canonicalValues[0] === newSide.canonicalValues[0]) {
    result.comparable = true;
    result.stability = (oldSide.total >= 2 && newSide.total >= 2) ? 'repeat-stable' : 'single-observation';
    return result;
  }
  result.comparable = true;
  const bothRepeated = oldSide.total >= minSamplesForStability && newSide.total >= minSamplesForStability;
  result.status = bothRepeated ? 'observed-difference' : 'single-observation-difference';
  result.reasonCode = bothRepeated ? 'stable-within-this-frozen-sample' : 'single-observation-does-not-establish-stable-drift';
  result.stability = bothRepeated ? 'repeat-stable-within-scenario' : 'single-observation';
  result.inference = 'observed-output-difference-only';
  return result;
}

/**
 * @param {object} input
 * @param {Array} input.oldSamples  observation or {ok, observation} per sample
 * @param {Array} input.newSamples  same shape
 * @param {number} [input.sampleCount] requested samples per side
 * @param {'natural'|'balanced'|'strict'} [input.retentionMode]
 */
export function compareContinuityObservations({ oldSamples, newSamples, sampleCount = null, retentionMode = 'balanced' } = {}) {
  const oldNormalized = (Array.isArray(oldSamples) ? oldSamples : []).map(normalizeSample);
  const newNormalized = (Array.isArray(newSamples) ? newSamples : []).map(normalizeSample);
  const requested = Number.isInteger(sampleCount) && sampleCount > 0
    ? sampleCount : Math.max(oldNormalized.length, newNormalized.length);
  const mode = CONTINUITY_RETENTION_MODES.includes(retentionMode) ? retentionMode : 'balanced';
  const minSamples = 2;
  const dims = [];
  const differences = [];
  const capabilityDifferences = [];
  const naturalVariation = [];
  const contradictions = [];
  const missingEvidence = [];
  const unknowns = [];
  const oldCap = collect(oldNormalized, 'capabilities');
  const newCap = collect(newNormalized, 'capabilities');

  for (const def of CONTINUITY_COMPARISON_DIMENSIONS) {
    const oldSide = collect(oldNormalized, def.id);
    const newSide = collect(newNormalized, def.id);
    const entry = compareDimension(def.id, oldSide, newSide, def.label, minSamples);
    entry.kind = def.kind;
    dims.push(entry);
    if (entry.status === 'missing-evidence' || entry.status === 'incomplete-evidence') {
      missingEvidence.push({ dimension: def.id, reasonCode: entry.reasonCode });
      unknowns.push({ dimension: def.id, reasonCode: entry.reasonCode, effect: 'cannot-compare-or-infer' });
    } else if (entry.status === 'contradiction') {
      contradictions.push({
        dimension: def.id, kind: def.kind,
        oldContradictions: oldSide.contradictions, newContradictions: newSide.contradictions,
      });
      unknowns.push({ dimension: def.id, reasonCode: 'contradiction-present', effect: 'requires-review' });
    } else if (entry.status === 'natural-variation') {
      naturalVariation.push({
        dimension: def.id,
        oldValues: oldSide.values, newValues: newSide.values,
        detail: 'new values fall within values observed from repeated samples of the old side or vice versa',
      });
    } else if (entry.status === 'unresolved-variation') {
      unknowns.push({ dimension: def.id, reasonCode: 'variation-outside-observed-range', effect: 'not-classified-as-stable-change' });
    } else if (entry.status === 'single-observation-difference') {
      unknowns.push({ dimension: def.id, reasonCode: 'single-observation-stability-unknown', effect: 'difference-observed-only' });
    }
    if (entry.status === 'observed-difference' || entry.status === 'single-observation-difference') {
      differences.push({
        dimension: def.id, kind: def.kind, category: 'behavioral-or-personality-observed',
        attribution: 'output-difference-only-cause-not-inferred',
        status: entry.status, stability: entry.stability,
        oldValue: entry.oldValue, newValue: entry.newValue,
        reasonCode: entry.reasonCode,
      });
    }
  }

  let capabilityStatus = 'unchanged';
  let capabilityReason = null;
  if (oldCap.presentCount === 0 || newCap.presentCount === 0) {
    capabilityStatus = 'missing-evidence';
    capabilityReason = oldCap.presentCount === 0 ? 'old-capabilities-missing' : 'new-capabilities-missing';
    missingEvidence.push({ dimension: 'capabilities', reasonCode: capabilityReason });
    unknowns.push({ dimension: 'capabilities', reasonCode: capabilityReason, effect: 'capability-comparison-unavailable' });
  } else if (oldCap.presentCount < oldCap.total || newCap.presentCount < newCap.total) {
    capabilityStatus = 'incomplete-evidence';
    capabilityReason = 'some-samples-lacked-capabilities';
    missingEvidence.push({ dimension: 'capabilities', reasonCode: capabilityReason });
    unknowns.push({ dimension: 'capabilities', reasonCode: capabilityReason, effect: 'capability-comparison-unavailable' });
  } else if (oldCap.uniqueCount > 1 || newCap.uniqueCount > 1) {
    capabilityStatus = 'unresolved-variation';
    capabilityReason = 'capabilities-vary-across-samples';
    unknowns.push({ dimension: 'capabilities', reasonCode: capabilityReason, effect: 'not-classified-as-stable-capability-change' });
  } else if (oldCap.canonicalValues[0] !== newCap.canonicalValues[0]) {
    const repeated = oldCap.total >= minSamples && newCap.total >= minSamples;
    capabilityStatus = repeated ? 'capability-difference' : 'single-observation-capability-difference';
    capabilityReason = repeated
      ? 'declared-capability-fields-differ-with-repeated-samples'
      : 'declared-capability-fields-differ-in-one-observation';
    capabilityDifferences.push({
      dimension: 'capabilities', kind: 'model-capability', category: 'model-capability-declared',
      attribution: 'declared-field-difference-cause-not-inferred',
      status: capabilityStatus, stability: repeated ? 'repeat-stable-within-scenario' : 'single-observation',
      oldValue: oldCap.values[0], newValue: newCap.values[0], reasonCode: capabilityReason,
    });
    if (!repeated) unknowns.push({ dimension: 'capabilities', reasonCode: capabilityReason, effect: 'capability-difference-observed-only' });
  }

  const subjectiveFeedback = [];
  for (const [side, samples] of [['old', oldNormalized], ['new', newNormalized]]) {
    for (const sample of samples) {
      const entries = sample.ok && Array.isArray(sample.observation?.subjectiveFeedback)
        ? sample.observation.subjectiveFeedback : [];
      for (const entry of entries) {
        subjectiveFeedback.push({
          side, subjective: true, notFact: true, attribution: 'agent-or-subject-reported-feeling',
          author: entry?.author ?? 'agent', text: typeof entry === 'string' ? entry : entry?.text ?? '',
        });
      }
    }
  }

  const summary = {
    unchanged: dims.filter((d) => d.status === 'unchanged').length,
    differences: differences.length,
    stableDifferencesWithinScenario: differences.filter((d) => d.status === 'observed-difference').length,
    singleObservationDifferences: differences.filter((d) => d.status === 'single-observation-difference').length,
    capabilityDifferences: capabilityDifferences.length,
    contradictions: contradictions.length,
    missingDimensions: missingEvidence.length,
    naturalVariation: naturalVariation.length,
    unknownItems: unknowns.length,
    subjectiveFeedbackItems: subjectiveFeedback.length,
  };
  const allOldFailed = oldNormalized.length > 0 && oldNormalized.every((sample) => !sample.ok);
  const allNewFailed = newNormalized.length > 0 && newNormalized.every((sample) => !sample.ok);
  const comparable = oldNormalized.length > 0 && newNormalized.length > 0 && !allOldFailed && !allNewFailed
    && dims.some((dimension) => dimension.comparable);
  const guidanceAction = CONTINUITY_RETENTION_GUIDANCE[mode];
  const retentionGuidance = {
    mode,
    action: guidanceAction,
    appliesTo: 'observed-behavioral-differences-only',
    policyNotCausalInference: true,
    dimensions: differences.map((entry) => ({ dimension: entry.dimension, status: entry.status, action: guidanceAction })),
    note: 'Retention guidance is a user-selected policy preference, not a causal or quality judgment about a difference.',
  };
  const analysis = {
    format: CONTINUITY_COMPARISON_FORMAT,
    schemaVersion: 1,
    retentionMode: mode,
    retentionGuidance,
    requestedSampleCount: requested,
    oldSampleCount: oldNormalized.length,
    newSampleCount: newNormalized.length,
    comparable,
    comparisonStatus: comparable ? 'comparable-with-gaps' : 'not-comparable',
    dimensions: dims,
    differences,
    capabilityDifferences,
    naturalVariation,
    contradictions,
    missingEvidence,
    unknowns,
    subjectiveFeedback,
    summary,
    limitations: [
      'no-single-similarity-score-determines-continuity',
      'single-observation-does-not-establish-stable-drift',
      'stable-differences-are-scoped-only-to-frozen-scenario-and-context',
      'behavioral-differences-do-not-by-themselves-establish-personality-or-capability-causes',
      'missing-evidence-is-never-filled-with-a-guessed-old-reply',
      'retention-guidance-is-a-policy-preference-not-a-causal-or-quality-judgment',
    ],
  };
  analysis.digest = continuitySha256(continuityCanonicalJson(analysis));
  return analysis;
}

export default { compareContinuityObservations, CONTINUITY_COMPARISON_DIMENSIONS };
