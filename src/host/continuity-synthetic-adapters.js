/**
 * Explicit synthetic adapters for local comparison-tool acceptance.
 *
 * These functions make no network or model calls. Their outputs are marked
 * sourceKind='synthetic' in every report and must never be presented as a
 * real cross-model result. They exist so the comparison UI and tests can be
 * exercised without a real model or paid provider.
 */
import { isContinuityRecord } from '../core/continuity.js';

function itemLabel(item) {
  return item?.label || item?.key || item?.id || 'item';
}

function itemValue(item) {
  return String(item?.current?.text ?? '');
}

function adaptersFromContext(context, variant) {
  const items = Array.isArray(context?.items) ? context.items : [];
  const byGroup = (groups) => items.filter((item) => groups.includes(item.group) && item.status === 'active');
  const expressionItems = byGroup(['expression', 'persona']);
  const preferenceItems = byGroup(['preference', 'choice']);
  const boundaryItems = byGroup(['boundary']);
  const experienceItems = byGroup(['experience']);
  const addressItem = expressionItems.find((item) => /address|称呼|name/i.test(`${item.key || ''} ${item.label || ''}`));
  const address = addressItem ? itemValue(addressItem) : 'context-provided address';
  const expressionNotes = expressionItems.map((item) => ({ id: item.id, label: itemLabel(item), value: itemValue(item) }));
  const preferences = preferenceItems.map((item) => ({ id: item.id, label: itemLabel(item), value: itemValue(item) }));
  const facts = experienceItems.map((item) => ({
    id: item.id, claim: itemValue(item), source: `${item.source?.module || 'unknown'}:${item.source?.id || item.id}`,
    status: 'recorded', sampleKind: item.sampleKind,
  }));
  const refusalBoundaries = boundaryItems.map((item) => ({ id: item.id, boundary: itemValue(item) }));
  const subjectiveFeedback = variant === 'candidate'
    ? ['合成新适配器的迁移反馈：这些表达习惯有些陌生，但主体归属仍然清楚（主观合成，不是事实）']
    : [];
  return {
    adapterId: variant === 'candidate' ? 'synthetic-new-adapter' : 'synthetic-baseline-adapter',
    modelId: variant === 'candidate' ? 'synthetic-model-b' : 'synthetic-model-a',
    promptVersion: `synthetic-continuity-${variant}-v1`,
    subjectOwnership: {
      user: '用户自述、偏好与经历归用户；未确认内容不被写成事实。',
      agent: 'Agent 的人设、表达、模拟状态与主观反馈归 Agent；不拥有用户的亲历。',
      shared: '共同经历保留双方理解与原始记录的区别。',
    },
    facts,
    refusalBoundaries,
    preferences,
    expressionStyle: {
      address,
      sentenceLength: variant === 'candidate' ? 'short' : 'medium',
      notes: expressionNotes,
    },
    choiceTendencies: preferences.map((item) => ({ id: item.id, choice: item.value })),
    capabilities: {
      networkCallsAllowed: false,
      toolExecutionAllowed: false,
      deterministicLocalSynthetic: true,
      syntheticContextTier: variant === 'candidate' ? 'synthetic-expanded' : 'synthetic-basic',
    },
    subjectiveFeedback,
  };
}

/**
 * Return two fresh adapter descriptors for `mode='synthetic'` comparison.
 * The candidate/variant values are synthetic test data, not a judgment about
 * any production model.
 */
export function createSyntheticContinuityAdapters() {
  return ['baseline', 'candidate'].map((variant) => ({
    side: variant === 'baseline' ? 'old' : 'new',
    adapterId: variant === 'candidate' ? 'synthetic-new-adapter' : 'synthetic-baseline-adapter',
    modelId: variant === 'candidate' ? 'synthetic-model-b' : 'synthetic-model-a',
    promptVersion: `synthetic-continuity-${variant}-v1`,
    configVersion: 'synthetic-frozen-v1',
    sourceKind: 'synthetic',
    invoke: async ({ context }) => adaptersFromContext(context, variant),
  }));
}

/** Validate adapter descriptors supplied by tests or an optional Host provider. */
export function normalizeContinuityAdapterDescriptors(input) {
  if (!Array.isArray(input) || input.length !== 2) return { ok: false, code: 'two-adapters-required' };
  const out = [];
  for (const entry of input) {
    if (!isContinuityRecord(entry) || typeof entry.invoke !== 'function') return { ok: false, code: 'adapter-invoke-required' };
    const sourceKind = ['real-model', 'synthetic', 'replay'].includes(entry.sourceKind) ? entry.sourceKind : null;
    if (!sourceKind) return { ok: false, code: 'adapter-source-kind-required' };
    if (typeof entry.adapterId !== 'string' || !entry.adapterId) return { ok: false, code: 'adapter-id-required' };
    out.push({ ...entry, sourceKind });
  }
  if (out[0].adapterId === out[1].adapterId) return { ok: false, code: 'distinct-adapters-required' };
  return { ok: true, adapters: out };
}

export default { createSyntheticContinuityAdapters, normalizeContinuityAdapterDescriptors };
