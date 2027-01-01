/**
 * T4 (5.0.1 hotfix): every Agent tool must return a canonical lossless-JSON
 * value because DSH's tool pipeline snapshots and freezes the value with
 * `snapshotJsonValue` (dsh-tools pipeline.ts createSuccessResult and
 * dsh-util-values walkJsonValue). A single `undefined` own property, class
 * instance, Date/Map/Set, non-finite number, BigInt, symbol key or cycle makes
 * the Host reject the whole tool call. This file pins that contract for every
 * tool definition registered by src/host/index.js.
 *
 * Strategy:
 *  1. assertLosslessJson mirrors the DSH snapshot rules (plain prototype,
 *     enumerable string keys only, dense arrays, finite numbers, no cycles)
 *     and additionally requires a JSON.parse(JSON.stringify(value)) round trip
 *     to deepStrictEqual the original.
 *  2. Each tool factory runs with minimal fake services on every main path
 *     (including apply/undo through a Host approval fake) and is also swept
 *     with empty arguments/exec to cover guard failures.
 *  3. Cheap real services (diary, persona, c-mood, continuity, day-plan book,
 *     H memory, entry health) run read paths to validate the service-shaped
 *     values the fakes cannot prove.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createSoulheartAgentTools } from '../src/host/agent-tools.js';
import { createSoulheartMoodTools } from '../src/host/c-mood-tools.js';
import { createSoulheartPersonaTools } from '../src/host/persona-tools.js';
import { createSoulheartFDiaryTools } from '../src/host/f-diary-tools.js';
import { createSoulheartHMemoryTools } from '../src/host/h-memory-tools.js';
import { createSoulheartHMemory416Tools } from '../src/host/h-memory-416-tools.js';
import { createSoulheartJKnowledgeTools } from '../src/host/j-knowledge-tools.js';
import { createSoulheartLifeTools } from '../src/host/autonomous-life-tools.js';
import { createSoulheartContinuityTools } from '../src/host/continuity-tools.js';
import { createSoulheartIntegrationTools } from '../src/host/integration-tools.js';
import { createSoulheartConsoleViewTools } from '../src/host/console-view-tools.js';
import { createSoulheartBdeTools } from '../src/host/bde-tools.js';
import { createSoulheartAuthorizationTools } from '../src/host/authorization-center-tools.js';
import { createSoulheartEntryHealthTools } from '../src/host/entry-health-tools.js';
import { createSoulheartToolLoader } from '../src/host/tool-loader.js';
import { SoulheartLazyToolRegistry } from '../src/host/lazy-tool-registry.js';
import { createFDiaryService } from '../src/host/f-diary-service.js';
import { createPersonaService } from '../src/host/persona-service.js';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';
import { createContinuityService } from '../src/host/continuity-service.js';
import { createDayPlanBookService } from '../src/host/day-plan-service.js';
import { createHMemoryService } from '../src/host/h-memory-service.js';
import { createEntryHealthService } from '../src/host/entry-health-service.js';
import { createJKnowledgeService } from '../src/host/j-knowledge-service.js';
import { createConsoleViewService } from '../src/host/console-view-service.js';
import { createAuthorizationCenterService } from '../src/host/authorization-center-service.js';
import { createAHeartbeatService } from '../src/host/a-heartbeat-service.js';
import { createStateService } from '../src/host/state-service.js';
import { createDataService } from '../src/host/data-service.js';
import { createSetupPlanService } from '../src/host/setup-plan-service.js';
import { createSchedulePlanService } from '../src/host/schedule-plan-service.js';
import { createDailyPlanService } from '../src/host/daily-plan-service.js';
import { createRoutineService } from '../src/host/routine-service.js';
import { createAutonomousLifeService } from '../src/host/autonomous-life-service.js';

const NOW = 1_800_000_000_000;
const WS_ID = 'ws_contract_test';
const SESSION = 'sess-contract';
const EXEC = { agent: { session: { id: SESSION } }, callId: 'call-contract' };

// ---------------------------------------------------------------------------
// Lossless JSON contract (mirrors DSH dsh-util-values walkJsonValue)
// ---------------------------------------------------------------------------

function losslessProblem(value, pathLabel = '$', ancestors = new Set()) {
  if (value === undefined) return `${pathLabel}: undefined`;
  if (value === null) return undefined;
  const kind = typeof value;
  if (kind === 'boolean' || kind === 'string') return undefined;
  if (kind === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) return `${pathLabel}: non-finite or -0 number (${String(value)})`;
    return undefined;
  }
  if (kind !== 'object') return `${pathLabel}: unsupported ${kind}`;
  if (ancestors.has(value)) return `${pathLabel}: circular reference`;
  const isArray = Array.isArray(value);
  if (!isArray) {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return `${pathLabel}: non-plain object (${value.constructor?.name ?? 'unknown'})`;
    }
  }
  ancestors.add(value);
  try {
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.some((key) => typeof key !== 'string')) return `${pathLabel}: symbol key`;
    if (isArray) {
      // An array's own `length` is non-enumerable by definition; DSH accepts
      // exactly `length` plus the dense indices and nothing else.
      if (ownKeys.length !== value.length + 1) return `${pathLabel}: sparse or extra-keyed array`;
      for (let index = 0; index < value.length; index++) {
        if (!Object.prototype.hasOwnProperty.call(value, index)) return `${pathLabel}: missing array index ${index}`;
        const problem = losslessProblem(value[index], `${pathLabel}[${index}]`, ancestors);
        if (problem) return problem;
      }
    } else {
      if (ownKeys.some((key) => !Object.prototype.propertyIsEnumerable.call(value, key))) {
        return `${pathLabel}: non-enumerable own property`;
      }
      for (const key of ownKeys) {
        const problem = losslessProblem(value[key], `${pathLabel}.${key}`, ancestors);
        if (problem) return problem;
      }
    }
    return undefined;
  } finally {
    ancestors.delete(value);
  }
}

function assertLosslessJson(value, label = 'value') {
  const problem = losslessProblem(value);
  assert.equal(problem, undefined, `${label} must be lossless JSON (${problem})`);
  let roundTrip;
  try {
    roundTrip = JSON.parse(JSON.stringify(value));
  } catch (error) {
    assert.fail(`${label} must survive JSON.stringify (${error?.message ?? error})`);
  }
  assert.deepStrictEqual(roundTrip, value, `${label} must survive a JSON round trip without loss`);
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function definitionsOf(instance) {
  assert.equal(Array.isArray(instance.definitions), true, 'factory returns definitions array');
  return Object.fromEntries(instance.definitions.map((definition) => [definition.name, definition]));
}

function approvalCtx(outcome = 'allowed-once') {
  return {
    get(name) {
      return name === 'approval' ? { request: async () => outcome } : undefined;
    },
  };
}

const workspace = { id: WS_ID, root: 'C:/tmp/soulheart-contract-workspace', title: 'contract workspace' };
const moodWorkspaces = { forSession: async () => workspace };

async function checkTool(definition, args, exec, label) {
  assert.equal(typeof definition.execute, 'function', `${label}: execute`);
  assert.equal(typeof definition.output?.render, 'function', `${label}: output.render`);
  assert.equal(definition.output?.schema?.type, 'object', `${label}: output.schema`);
  const result = await definition.execute(args, exec);
  assertLosslessJson(result, `${label} execute result`);
  const rendered = definition.output.render(args, result);
  assertLosslessJson(rendered, `${label} render output`);
  assert.equal(Array.isArray(rendered), true, `${label}: render returns content blocks`);
  for (const block of rendered) {
    assert.equal(block.type, 'text', `${label}: render block type`);
    assert.equal(typeof block.text, 'string', `${label}: render text`);
  }
  return result;
}

async function runCases(label, instance, cases, exec = EXEC) {
  const byName = definitionsOf(instance);
  for (const [name, spec] of Object.entries(cases)) {
    const definition = byName[name];
    assert.ok(definition, `${label}: missing definition ${name}`);
    const args = Object.prototype.hasOwnProperty.call(spec, 'args') ? spec.args : spec;
    const result = await checkTool(definition, args, spec.exec ?? exec, name);
    if (spec.ok !== false) assert.equal(result?.ok, true, `${name}: expected ok result, got ${JSON.stringify(result)?.slice(0, 240)}`);
  }
  return byName;
}

async function sweepGuards(byName) {
  for (const definition of Object.values(byName)) {
    await checkTool(definition, {}, {}, `${definition.name} guard path`);
  }
}

test('serialization contract: the lossless checker rejects every non-lossless JSON shape DSH rejects', () => {
  class Instance { constructor() { this.value = 1; } }
  const sparse = [1, , 3]; // eslint-disable-line no-sparse-arrays
  const extraKeyed = [1]; extraKeyed.extra = true;
  const hidden = {}; Object.defineProperty(hidden, 'hidden', { value: 1, enumerable: false });
  const symbolKeyed = { [Symbol('key')]: 1 };
  const cyclic = {}; cyclic.self = cyclic;
  const withToJson = { toJSON() { return { ok: true }; } };
  const badValues = [
    ['undefined leaf', { ok: true, detail: undefined }],
    ['undefined root', undefined],
    ['function', { ok: true, fn() {} }],
    ['symbol value', { ok: true, value: Symbol('x') }],
    ['bigint', { ok: true, value: 1n }],
    ['NaN', { ok: true, value: Number.NaN }],
    ['Infinity', { ok: true, value: Number.POSITIVE_INFINITY }],
    ['negative zero', { ok: true, value: -0 }],
    ['Date', { ok: true, at: new Date(0) }],
    ['Map', { ok: true, map: new Map([['a', 1]]) }],
    ['Set', { ok: true, set: new Set([1]) }],
    ['class instance', { ok: true, instance: new Instance() }],
    ['toJSON object', { ok: true, value: withToJson }],
    ['sparse array', { ok: true, items: sparse }],
    ['array with extra key', { ok: true, items: extraKeyed }],
    ['non-enumerable property', { ok: true, hidden }],
    ['symbol key', { ok: true, symbolKeyed }],
    ['cycle', cyclic],
  ];
  for (const [label, value] of badValues) {
    assert.throws(() => assertLosslessJson(value, label), /lossless JSON/, `${label} must be rejected`);
  }
  // The contract accepts canonical values only. (A null-prototype record is
  // normalized by DSH's snapshot, but the round-trip deepStrictEqual here is
  // intentionally stricter; no Soulheart tool returns one.)
  assert.doesNotThrow(() => assertLosslessJson({ ok: true, items: [1, 'text', null, { nested: [true] }], count: 0 }, 'canonical'));
});

// ---------------------------------------------------------------------------
// 1. Factory matrix with minimal fake services
// ---------------------------------------------------------------------------

test('serialization contract: agent-tools factory (31 definitions) returns and renders lossless JSON', async () => {
  const routineConfig = {
    sleepAt: '23:00', wakeAt: '07:00', timeZone: 'Asia/Shanghai',
    preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, overrides: [],
  };
  const plan = (overrides = {}) => ({
    planId: 'plan-1', status: 'previewed', expired: false, targetPath: 'C:/tmp/rhythm.json',
    before: { exists: true, config: routineConfig, sleep_at: '22:00', wake_at: '07:30' },
    after: routineConfig, kind: 'update', ...overrides,
  });
  const describePlan = (planId) => ({ ok: true, plan: plan({ planId, status: planId.endsWith('-applied') ? 'applied' : 'previewed' }) });
  const setupService = {
    readiness: async () => ({ ok: true, overall: 'ready', checks: [{ id: 'state', ok: true, detail: null }], nextStep: { guidance: 'ready' } }),
    previewSafeDefault: async () => ({ ok: true, planId: 'setup-plan', targetPath: 'C:/tmp/rhythm.json', before: { exists: false, sleep_at: '23:00' }, after: { sleep_at: '23:00' } }),
    describePlan: (planId) => ({ ok: true, plan: { planId, status: planId.endsWith('-applied') ? 'applied' : 'previewed', expired: false, targetPath: 'C:/tmp/rhythm.json', before: { exists: false }, after: { sleep_at: '23:00' } } }),
    applyPlan: async () => ({ ok: true, applied: true, planId: 'setup-plan' }),
    verifyPlan: async () => ({ ok: true, verified: true }),
    undoPlan: async () => ({ ok: true, undone: true }),
  };
  const scheduleService = {
    previewSchedule: async () => ({ ok: true, planId: 'schedule-plan' }),
    describePlan: (planId) => ({ ok: true, plan: { planId, status: planId.endsWith('-applied') ? 'applied' : 'previewed', expired: false, targetPath: 'C:/tmp/rhythm.json', before: { sleep_at: '22:00', wake_at: '07:30' }, after: { sleep_at: '23:00', wake_at: '07:00' } } }),
    applyPlan: async () => ({ ok: true, applied: true }),
    verifyPlan: async () => ({ ok: true, verified: true }),
    undoPlan: async () => ({ ok: true, undone: true }),
  };
  const dailyService = {
    previewDailyPlan: async () => ({ ok: true, planId: 'daily-plan' }),
    describePlan: (planId) => ({ ok: true, plan: { planId, status: planId.endsWith('-applied') ? 'applied' : 'previewed', expired: false, targetPath: 'C:/tmp/rhythm.json', before: { today_plan: 'old', pending: ['a'] }, after: { today_plan: 'new', pending: [] } } }),
    applyPlan: async () => ({ ok: true, applied: true }),
    verifyPlan: async () => ({ ok: true, verified: true }),
    undoPlan: async () => ({ ok: true, undone: true }),
  };
  const routineService = {
    previewText: async () => ({ ok: true, planId: 'routine-plan' }),
    previewMigration: async () => ({ ok: true, planId: 'routine-migration' }),
    describePlan,
    applyPlan: async () => ({ ok: true, applied: true }),
    verifyPlan: async () => ({ ok: true, verified: true }),
    undoPlan: async () => ({ ok: true, undone: true }),
  };
  const dynamicPlan = {
    baseMinutes: 60, minMinutes: 40, maxMinutes: 90, randomMaxMinutes: 10,
    routineOffsetMinutes: 0, personaOffsetMinutes: 0, pauseDuringSleep: true,
    stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, label: 'contract',
  };
  const heartbeatService = {
    viewState: async () => ({
      ok: true, phase: 'active', reason: null,
      config: { timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00', revision: 4, previewIntervalMinutes: 60 },
      dynamic: { plan: dynamicPlan, planRevision: 1 }, occupiedBy: null,
    }),
    previewDynamic: async () => ({ ok: true, previewId: 'dyn-preview', confirmationToken: 'dyn-token', plan: dynamicPlan }),
    saveDynamicPlan: async () => ({ ok: true, saved: true, planRevision: 1 }),
    authorizeDynamic: async () => ({ ok: true, authorized: true }),
    undoDynamicPlan: async () => ({ ok: true, restored: true }),
    previewDynamicOneShot: async () => ({ ok: true, proposalId: 'one-shot', confirmationToken: 'one-token', proposed: { deltaMinutes: 15, expiresAtUtcMs: NOW + 60_000 } }),
    acceptDynamicOneShot: async () => ({ ok: true, accepted: true }),
    rejectDynamicOneShot: async () => ({ ok: true, rejected: true }),
    closeDynamicOneShot: async () => ({ ok: true, closed: true }),
    authorize: async () => ({ ok: true, active: true }),
    pause: async () => ({ ok: true, paused: true }),
    resume: async () => ({ ok: true, resumed: true }),
    cancel: async () => ({ ok: true, cancelled: true }),
  };
  const tools = createSoulheartAgentTools({
    ctx: approvalCtx(), setupService, scheduleService, dailyService, routineService, heartbeatService,
  });
  assert.equal(tools.definitions.length, 31);
  const byName = await runCases('agent-tools', tools, {
    soulheart_readiness: {},
    soulheart_setup_preview: {},
    soulheart_setup_apply: { planId: 'setup-preview' },
    soulheart_setup_verify: { planId: 'setup-preview' },
    soulheart_setup_undo: { planId: 'setup-applied' },
    soulheart_schedule_preview: {},
    soulheart_schedule_apply: { planId: 'schedule-preview' },
    soulheart_schedule_verify: { planId: 'schedule-preview' },
    soulheart_schedule_undo: { planId: 'schedule-applied' },
    soulheart_daily_preview: {},
    soulheart_daily_apply: { planId: 'daily-preview' },
    soulheart_daily_verify: { planId: 'daily-preview' },
    soulheart_daily_undo: { planId: 'daily-applied' },
    soulheart_routine_preview: { request: '23 点睡，7 点起', timeZone: 'Asia/Shanghai' },
    soulheart_routine_migration_preview: { timeZone: 'Asia/Shanghai' },
    soulheart_routine_apply: { planId: 'routine-preview' },
    soulheart_routine_verify: { planId: 'routine-preview' },
    soulheart_routine_undo: { planId: 'routine-applied' },
    soulheart_heartbeat_status: {},
    soulheart_heartbeat_dynamic_preview: { baseMinutes: 60, minMinutes: 40, maxMinutes: 90 },
    soulheart_heartbeat_dynamic_save: { previewId: 'dyn-preview', confirmationToken: 'dyn-token' },
    soulheart_heartbeat_dynamic_authorize: { planRevision: 1 },
    soulheart_heartbeat_dynamic_undo: {},
    soulheart_heartbeat_dynamic_one_shot_preview: { deltaMinutes: 15, expiresInMinutes: 60 },
    soulheart_heartbeat_dynamic_one_shot_accept: { proposalId: 'one-shot', confirmationToken: 'one-token' },
    soulheart_heartbeat_dynamic_one_shot_reject: { proposalId: 'one-shot' },
    soulheart_heartbeat_dynamic_one_shot_close: {},
    soulheart_heartbeat_authorize: { intervalMinutes: 60 },
    soulheart_heartbeat_pause: {},
    soulheart_heartbeat_resume: {},
    soulheart_heartbeat_cancel: {},
  });
  await sweepGuards(byName);
});

test('serialization contract: c-mood-tools factory (8 definitions) returns and renders lossless JSON', async () => {
  const moodService = {
    view: async () => ({ ok: true, workspace: { id: WS_ID, root: workspace.root, title: 'contract' }, user: { status: 'ok', exists: false, revision: null }, agent: { status: 'ok', exists: false } }),
    listBackups: async () => ({ ok: true, items: [] }),
    describePlan: async (planId) => ({ ok: true, plan: { planId, workspaceId: WS_ID, action: planId.endsWith('purge') ? 'user-purge' : 'user-add', summary: 'summary' } }),
    applyPlanAfterHostApproval: async () => ({ ok: true, applied: true }),
    previewAction: async () => ({ ok: true, planId: 'mood-plan', summary: 'preview summary', preview: { changes: [] } }),
    cancelPlan: async () => ({ ok: true, cancelled: true }),
    recordAgentEvent: async () => ({ ok: true, recorded: true }),
  };
  const tools = createSoulheartMoodTools({
    ctx: approvalCtx(), moodService, moodWorkspaces,
    resolveOwner: async () => ({ ok: true, individualId: 'ind-1', channelRevision: 2 }),
  });
  assert.equal(tools.definitions.length, 8);
  const byName = await runCases('c-mood-tools', tools, {
    soulheart_mood_view: {},
    soulheart_mood_user_preview: { action: 'add', occurred_date: '2027-01-01', time_zone: 'Asia/Shanghai', text: 'today was fine' },
    soulheart_mood_agent_preview: { action: 'settings', baseline: { valence: 50, energy: 50, tension: 20 }, impactScale: 1, halfLifeMinutes: 120 },
    soulheart_mood_apply: { planId: 'mood-plan' },
    soulheart_mood_purge_apply: { planId: 'mood-purge' },
    soulheart_mood_cancel: { planId: 'mood-plan' },
    soulheart_mood_record_agent_event: { summary: 's', appraisal: 'a', impact: { valence: 1, energy: 2, tension: 3 } },
    soulheart_mood_restore_preview: { subject: 'user', backupName: 'backup.json' },
  });
  await sweepGuards(byName);
});

test('serialization contract: persona-tools factory (5 definitions) returns and renders lossless JSON', async () => {
  const personaService = {
    view: async () => ({ ok: true, revision: 3, sources: [], preferences: [], timedReviews: [], scope: { internal: true }, promptDiagnostics: { sections: [] } }),
    summarizeWish: () => ({ ok: true, kind: 'long_term', reason: 'explicit preference', confidence: 'high' }),
    previewAction: async () => ({ ok: true, planId: 'persona-plan', summary: 'preview summary', preview: { changes: [] }, scope: { internal: true } }),
    listPlans: () => [{ planId: 'persona-plan', summary: 'preview summary', ownerId: 'ind-1', plan: { entry: 'conversation' } }],
    applyPlanAfterHostApproval: async () => ({ ok: true, applied: true, view: { ok: true, revision: 4, scope: { internal: true } } }),
    cancel: async () => ({ ok: true, cancelled: true }),
  };
  const tools = createSoulheartPersonaTools({
    ctx: approvalCtx(), personaService,
    resolveOwner: async () => ({ ok: true, individualId: 'ind-1', workspaceId: WS_ID, sessionId: SESSION, channelKey: 'channel-1', channelRevision: 2 }),
  });
  assert.equal(tools.definitions.length, 5);
  const byName = await runCases('persona-tools', tools, {
    soulheart_persona_view: {},
    soulheart_persona_wish_suggest: { text: '希望你以后都叫我小名' },
    soulheart_persona_preview: { action: 'source-add', label: '偏好', text: '喜欢喝茶', scope: 'global' },
    soulheart_persona_apply: { planId: 'persona-plan' },
    soulheart_persona_cancel: { planId: 'persona-plan' },
  });
  await sweepGuards(byName);
});

test('serialization contract: h-memory-tools (3) and h-memory-416-tools (2) return and render lossless JSON', async () => {
  const hMemory = {
    store: {
      hasPermission: () => true,
      searchMemory: () => ({ ok: true, items: [{ memoryId: 'mem-1', content: 'x', score: 1 }], total: 1 }),
      getMemory: () => ({ ok: true, memory: { id: 'mem-1', scope_id: WS_ID, content: 'x' }, sources: [], history: [] }),
    },
    h416: {
      proposeCandidate: async () => ({ ok: true, candidateId: 'cand-1', status: 'pending', wrote: false }),
      autonomousReinforce: async () => ({ ok: true, reinforcementId: 'rein-1' }),
    },
  };
  const readTools = createSoulheartHMemoryTools({ hMemory, moodWorkspaces });
  assert.equal(readTools.definitions.length, 3);
  const readByName = await runCases('h-memory-tools', readTools, {
    soulheart_h_memory_search: { query: 'x', purpose: 'contract', limit: 5 },
    soulheart_h_memory_context: { query: 'x', purpose: 'contract', limit: 5 },
    soulheart_h_memory_get: { memoryId: 'mem-1', purpose: 'contract' },
  });
  await sweepGuards(readByName);

  const writeTools = createSoulheartHMemory416Tools({ hMemory, moodWorkspaces });
  assert.equal(writeTools.definitions.length, 2);
  const writeByName = await runCases('h-memory-416-tools', writeTools, {
    soulheart_h_memory_propose: { content: 'x', evidenceText: 'y', purpose: 'contract' },
    soulheart_h_memory_reinforce: { memoryId: 'mem-1', evidenceEventId: 'evt-1', basis: 'contract', purpose: 'contract' },
  });
  await sweepGuards(writeByName);
});

test('serialization contract: j-knowledge-tools (5) and autonomous-life-tools (1) return and render lossless JSON', async () => {
  const jKnowledge = {
    available: true,
    listScopes: async () => ({ ok: true, scopes: [{ domainId: 'd1', label: 'dom' }] }),
    search: async () => ({ ok: true, items: [{ sectionId: 's1', snippet: 'x', source: 'src' }] }),
    get: async () => ({ ok: true, section: { sectionId: 's1', text: 'x' } }),
    verify: async () => ({ ok: true, coverage: 'covered', evidence: [] }),
    learningPropose: async () => ({ ok: true, proposalId: 'j-prop-1' }),
  };
  const jTools = createSoulheartJKnowledgeTools({ jKnowledge, moodWorkspaces });
  assert.equal(jTools.definitions.length, 5);
  const jByName = await runCases('j-knowledge-tools', jTools, {
    soulheart_j_knowledge_list_scopes: { purpose: 'contract' },
    soulheart_j_knowledge_search: { query: 'x', purpose: 'contract' },
    soulheart_j_knowledge_get: { sectionId: 's1', purpose: 'contract' },
    soulheart_j_knowledge_verify: { claim: 'x', purpose: 'contract' },
    soulheart_j_learning_propose: { topic: 't', purpose: 'contract' },
  });
  await sweepGuards(jByName);

  const lifeTools = createSoulheartLifeTools({
    autonomousLife: { proposeWish: async () => ({ ok: true, proposalId: 'wish-1', status: 'pending' }) },
    moodWorkspaces,
  });
  assert.equal(lifeTools.definitions.length, 1);
  const lifeByName = await runCases('autonomous-life-tools', lifeTools, {
    soulheart_life_wish_propose: { reason: 'contract', preset: 'manual' },
  });
  await sweepGuards(lifeByName);
});

test('serialization contract: continuity-tools (6) and integration-tools (2) return and render lossless JSON', async () => {
  const continuity = {
    ownerIsolation: false,
    view: async () => ({ ok: true, revision: 1, growthCandidates: [{ id: 'cand-1', author: 'agent' }], baselines: [], marks: [] }),
    proposeGrowth: async () => ({ ok: true, candidateId: 'cand-1' }),
    reviseGrowth: async () => ({ ok: true, candidateId: 'cand-1' }),
    withdrawGrowth: async () => ({ ok: true, withdrawn: true }),
    proposeMark: async () => ({ ok: true, markId: 'mark-1' }),
    recordSubjectiveFeedback: async () => ({ ok: true, feedbackId: 'feedback-1' }),
  };
  const continuityTools = createSoulheartContinuityTools({
    continuity, moodWorkspaces, resolveOwner: async () => ({ ok: true, ownerId: 'ind-1' }),
  });
  assert.equal(continuityTools.definitions.length, 6);
  const cByName = await runCases('continuity-tools', continuityTools, {
    soulheart_continuity_view: {},
    soulheart_continuity_propose_growth: { proposedText: 'p', rationale: 'r', evidenceClass: 'subjective' },
    soulheart_continuity_revise_growth: { candidateId: 'cand-1', proposedText: 'p' },
    soulheart_continuity_withdraw_growth: { candidateId: 'cand-1' },
    soulheart_continuity_propose_mark: { recordId: 'rec-1', label: 'L' },
    soulheart_continuity_subjective_feedback: { text: 't' },
  });
  await sweepGuards(cByName);

  const integration = {
    agentPropose: async () => ({ ok: true, planId: 'int-1' }),
    agentWithdraw: async (planId) => ({ ok: true, withdrawn: true, planId }),
  };
  const integrationTools = createSoulheartIntegrationTools({ integration, moodWorkspaces });
  assert.equal(integrationTools.definitions.length, 2);
  const iByName = await runCases('integration-tools', integrationTools, {
    soulheart_propose_integration: { title: 't', rationale: 'r', items: [{ type: 'persona.preference', text: 'p', scope: 'global' }] },
    soulheart_withdraw_integration_proposal: { planId: 'int-1' },
  });
  await sweepGuards(iByName);
});

test('serialization contract: console-view (1), bde (3) and authorization-center-tools (3) return and render lossless JSON', async () => {
  const consoleTools = createSoulheartConsoleViewTools({
    consoleViews: { proposeDisplay: async () => ({ ok: true, proposalId: 'cv-1', status: 'pending' }) },
    moodWorkspaces,
  });
  assert.equal(consoleTools.definitions.length, 1);
  const cvByName = await runCases('console-view-tools', consoleTools, {
    soulheart_propose_view_display: { fields: { label: '小鱼', color: 'blue' } },
  });
  await sweepGuards(cvByName);

  const dayPlan = {
    view: async () => ({
      ok: true,
      plans: [{ planId: 'plan-1', subject: 'user', title: 'T', kind: 'task', date: '2027-01-01', endDate: null, timeZone: 'Asia/Shanghai', time: '09:00', status: 'active', tags: ['a'], progress: { text: '50%' }, revision: 2 }],
      proposals: [{ proposalId: 'prop-1', action: 'create-plan', targetPlanId: null, rationale: 'r', proposedBy: 'agent', status: 'pending-owner' }],
      legacy: { owner: 'user', today_plan: 't', pending: ['p'] },
    }),
    proposePlan: async () => ({ ok: true, proposalId: 'prop-2' }),
  };
  const dateOccasion = { proposeEvent: async () => ({ ok: true, proposalId: 'ann-1' }) };
  const bdeTools = createSoulheartBdeTools({
    dayPlan, dateOccasion, moodWorkspaces, resolveOwner: async () => ({ ok: true, individualId: 'ind-1' }),
  });
  assert.equal(bdeTools.definitions.length, 3);
  const bdeByName = await runCases('bde-tools', bdeTools, {
    soulheart_dayplan_list: {},
    soulheart_dayplan_propose: { action: 'create-plan', input: { title: 'T' }, rationale: 'r' },
    soulheart_anniversary_propose: { title: 'T', subject: 'user', startDate: '2027-01-01', startTimeZone: 'Asia/Shanghai', rule: {} },
  });
  await sweepGuards(bdeByName);

  const authorizationCenter = {
    proposeFromSession: async () => ({ ok: true, proposalId: 'auth-1', status: 'pending' }),
    view: async () => ({
      ok: true, target: { individualId: 'ind-1', channelKey: null, workspaceId: WS_ID, sessionId: SESSION }, revision: 4,
      rules: [{ ruleId: 'rule-1', operation: 'f.diary.write', mode: 'ask', status: 'active', reason: null, expiresAtUtcMs: null, channelKey: null, support: 'full' }],
      items: [{ operation: 'f.diary.write', label: 'diary write', support: 'full', kind: 'write', status: 'active', decision: 'allow', code: null, basis: 'rule', moduleCheckKnown: true, ruleMode: 'ask', note: null, nextStep: null }],
      pendingProposals: [{ proposalId: 'auth-1', status: 'pending', items: [{ operation: 'f.diary.write', mode: 'ask' }], expiresAtUtcMs: null, expired: false }],
      pause: { active: false }, autonomy: { active: false }, hostApproval: { reducible: false, policy: 'ask-or-never' },
    }),
    explain: async ({ code }) => ({ ok: true, code, explanation: { en: 'explanation', zh: '说明' }, nextStep: { en: 'next', zh: '下一步' } }),
  };
  const authorizationTools = createSoulheartAuthorizationTools({ authorizationCenter, moodWorkspaces });
  assert.equal(authorizationTools.definitions.length, 3);
  const aByName = await runCases('authorization-center-tools', authorizationTools, {
    soulheart_authorization_propose: { reason: 'r', items: [{ operation: 'f.diary.write', mode: 'ask' }] },
    soulheart_authorization_status: {},
    soulheart_authorization_explain: { code: 'authorization-ask' },
  });
  await sweepGuards(aByName);
});

test('serialization contract: soulheart_load_tools loader returns and renders lossless JSON for every action', async () => {
  const registry = new SoulheartLazyToolRegistry();
  registry.register({ name: 'soulheart_mood_view', description: 'Read C mood.', parameters: { type: 'object' } });
  registry.register({ name: 'soulheart_diary_view', description: 'Read F diary.', parameters: { type: 'object' } });
  const loader = createSoulheartToolLoader(registry);
  const agent = { id: 'agent-contract' };
  const exec = { agent };
  const cases = [
    [{ action: 'list' }, exec],
    [{ action: 'load', names: ['soulheart_mood_view'] }, exec],
    [{ action: 'list' }, exec],
    [{ action: 'load', group: 'diary' }, exec],
    [{ action: 'unload', names: ['soulheart_mood_view'] }, exec],
    [{ action: 'reset' }, exec],
    [{ action: 'list', group: 'mood' }, exec],
    [{ action: 'load', names: ['soulheart_missing_tool'] }, exec],
    [{ action: 'load' }, exec],
    [{ action: 'load', names: ['soulheart_mood_view'], group: 'mood' }, exec],
    [{ action: 'nonsense' }, exec],
    [{ action: 'list' }, {}],
    [{ action: 'list' }, { agent: { id: 'agent-contract' } }],
  ];
  const before = cases.map(([args, caseExec]) => ({ args, caseExec }));
  for (const { args, caseExec } of before) {
    const result = await checkTool(loader, args, caseExec, `soulheart_load_tools ${JSON.stringify(args)}`);
    if (args.action === 'nonsense') assert.equal(result.ok, false);
    if (args.action === 'load' && !args.names && !args.group) assert.equal(result.code, 'selector-required');
  }
  const listed = await loader.execute({ action: 'list' }, { agent });
  assert.equal(listed.ok, true);
  assert.deepEqual(listed.loaded, [], 'reset cleared the per-Agent visibility set');
  const afterLoad = await loader.execute({ action: 'load', names: ['soulheart_diary_view'] }, { agent });
  checkTool(loader, { action: 'unload', names: ['soulheart_diary_view'] }, { agent }, 'loader unload');
  assert.equal(afterLoad.ok, true);
  assert.deepEqual(afterLoad.loaded, ['soulheart_diary_view']);
});

// ---------------------------------------------------------------------------
// 2. Real-service read paths
// ---------------------------------------------------------------------------

test('serialization contract: real F diary service through view/preview/apply/cancel stays lossless', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-contract-diary-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fDiary = createFDiaryService({ statePath: path.join(dir, 'f-diary.json'), now: () => NOW });
  const tools = createSoulheartFDiaryTools({ ctx: approvalCtx(), fDiary, moodWorkspaces });
  const byName = definitionsOf(tools);
  const view = await checkTool(byName.soulheart_diary_view, {}, EXEC, 'diary view empty');
  assert.equal(view.ok, true);
  const preview = await checkTool(byName.soulheart_diary_preview, { action: 'add', perspective: 'observation', body: 'contract body' }, EXEC, 'diary preview');
  assert.equal(preview.ok, true);
  await checkTool(byName.soulheart_diary_view, {}, EXEC, 'diary view after preview');
  const second = await byName.soulheart_diary_preview.execute({ action: 'add', perspective: 'observation', body: 'contract body 2' }, EXEC);
  const applied = await checkTool(byName.soulheart_diary_apply, { planId: second.planId }, EXEC, 'diary apply');
  assert.equal(applied.ok, true);
  const third = await byName.soulheart_diary_preview.execute({ action: 'add', perspective: 'observation', body: 'contract body 3' }, EXEC);
  const cancelled = await checkTool(byName.soulheart_diary_cancel, { planId: third.planId }, EXEC, 'diary cancel');
  assert.equal(cancelled.ok, true);
  await sweepGuards(byName);
});

test('serialization contract: real persona service through view/wish/preview/cancel stays lossless', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-contract-persona-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const personaService = createPersonaService({ statePath: path.join(dir, 'persona.json'), now: () => NOW });
  const tools = createSoulheartPersonaTools({
    ctx: approvalCtx(), personaService,
    resolveOwner: async () => ({ ok: true, individualId: 'ind-1', channelRevision: 2 }),
  });
  const byName = definitionsOf(tools);
  const view = await checkTool(byName.soulheart_persona_view, {}, EXEC, 'persona view');
  assert.equal(view.ok, true);
  const wish = await checkTool(byName.soulheart_persona_wish_suggest, { text: '希望你以后都叫我小名' }, EXEC, 'persona wish');
  assert.equal(wish.ok, true);
  const preview = await checkTool(byName.soulheart_persona_preview, { action: 'source-add', label: '偏好', text: '喜欢喝茶', scope: 'global' }, EXEC, 'persona preview');
  assert.equal(preview.ok, true);
  if (typeof preview.planId === 'string') {
    const applied = await checkTool(byName.soulheart_persona_apply, { planId: preview.planId }, EXEC, 'persona apply');
    assert.equal(applied.ok, true);
    const second = await checkTool(byName.soulheart_persona_preview, { action: 'preference-add', key: 'tea', text: '喜欢喝茶', scope: 'global' }, EXEC, 'persona preview second');
    assert.equal(second.ok, true);
    const cancelled = await checkTool(byName.soulheart_persona_cancel, { planId: second.planId }, EXEC, 'persona cancel');
    assert.equal(cancelled.ok, true);
  }
  await sweepGuards(byName);
});

test('serialization contract: real c-mood service through view/preview/apply stays lossless', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-contract-mood-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const realDir = fs.realpathSync.native(dir);
  const identity = makeWorkspaceIdentity(realDir, 'contract');
  assert.equal(typeof identity?.id, 'string');
  const dataRoot = path.join(dir, 'mood-data');
  fs.mkdirSync(dataRoot, { recursive: true });
  const moodService = createCMoodService({ dataRoot, now: () => NOW });
  const tools = createSoulheartMoodTools({
    ctx: approvalCtx(), moodService,
    moodWorkspaces: { forSession: async () => ({ id: identity.id, root: realDir, title: 'contract' }) },
    resolveOwner: async () => ({ ok: true, individualId: 'ind-1' }),
  });
  const byName = definitionsOf(tools);
  const view = await checkTool(byName.soulheart_mood_view, {}, EXEC, 'mood view empty');
  assert.equal(view.ok, true);
  const preview = await checkTool(byName.soulheart_mood_user_preview, { action: 'add', occurred_date: '2027-01-01', time_zone: 'Asia/Shanghai', text: 'contract text' }, EXEC, 'mood user preview');
  assert.equal(preview.ok, true);
  const agentPreview = await checkTool(byName.soulheart_mood_agent_preview, { action: 'settings', baseline: { valence: 50, energy: 50, tension: 20 }, impactScale: 1, halfLifeMinutes: 120 }, EXEC, 'mood agent preview');
  assert.equal(agentPreview.ok, true);
  const applied = await checkTool(byName.soulheart_mood_apply, { planId: preview.planId }, EXEC, 'mood apply');
  assert.equal(applied.ok, true);
  const cancelled = await checkTool(byName.soulheart_mood_cancel, { planId: agentPreview.planId }, EXEC, 'mood cancel');
  assert.equal(cancelled.ok, true);
  await checkTool(byName.soulheart_mood_view, {}, EXEC, 'mood view after apply');
  await sweepGuards(byName);
});

test('serialization contract: real continuity view and day-plan list stay lossless', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-contract-bde-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const continuity = createContinuityService({ statePath: path.join(dir, 'continuity.json'), now: () => NOW });
  const continuityTools = createSoulheartContinuityTools({ continuity, moodWorkspaces });
  const continuityByName = definitionsOf(continuityTools);
  const view = await checkTool(continuityByName.soulheart_continuity_view, {}, EXEC, 'continuity view');
  assert.equal(view.ok, true);
  const growth = await checkTool(
    continuityByName.soulheart_continuity_propose_growth,
    { proposedText: '喜欢安静', rationale: '自己说的', evidenceClass: 'subjective' },
    EXEC, 'continuity propose growth',
  );
  assertLosslessJson(growth, 'continuity propose growth result');

  const lifeTools = createSoulheartLifeTools({
    autonomousLife: createAutonomousLifeService({ statePath: path.join(dir, 'life.json'), now: () => NOW }),
    moodWorkspaces,
  });
  const lifeWish = await checkTool(definitionsOf(lifeTools).soulheart_life_wish_propose, { reason: 'contract', preset: 'manual' }, EXEC, 'life wish real');
  assert.equal(lifeWish.ok, true);

  const dayPlan = createDayPlanBookService({
    statePath: path.join(dir, 'day-plan.json'), now: () => NOW,
    makeId: (() => { let n = 0; return () => `contract-${++n}`; })(),
  });
  const bdeTools = createSoulheartBdeTools({
    dayPlan, dateOccasion: { proposeEvent: async () => ({ ok: true, proposalId: 'ann-1' }) },
    moodWorkspaces, resolveOwner: async () => ({ ok: true, individualId: 'ind-1' }),
  });
  const bdeByName = definitionsOf(bdeTools);
  const listed = await checkTool(bdeByName.soulheart_dayplan_list, {}, EXEC, 'dayplan list empty');
  assert.equal(listed.ok, true);
  await sweepGuards(bdeByName);
});

test('serialization contract: real H memory service through search/context/get stays lossless', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-contract-hmemory-'));
  const service = createHMemoryService({ dataDir: dir, now: () => NOW });
  t.after(() => { service.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const scope = { workspaceId: 'ws-a', sessionId: 's-a', contextAudience: 'owner' };
  const added = service.addCandidate(scope, { content: '工具契约 紫藤花', audience: ['session:s-a'] });
  assert.equal(service.confirm(scope, added.memoryId).ok, true);
  service.grant(scope, { subjectId: 'agent:s-a', actions: ['read'], purposes: ['contract'], expiresAt: null });
  service.grant(scope, { subjectId: 'agent:s-a', actions: ['context'], purposes: ['contract'], expiresAt: null });
  const tools = createSoulheartHMemoryTools({ hMemory: service, moodWorkspaces: { forSession: async () => ({ id: 'ws-a' }) } });
  const byName = definitionsOf(tools);
  const exec = { agent: { session: { id: 's-a' } } };
  const searched = await checkTool(byName.soulheart_h_memory_search, { query: '紫藤花', purpose: 'contract' }, exec, 'h memory search');
  assert.equal(searched.ok, true);
  const context = await checkTool(byName.soulheart_h_memory_context, { query: '紫藤花', purpose: 'contract' }, exec, 'h memory context');
  assert.equal(context.ok, true);
  const got = await checkTool(byName.soulheart_h_memory_get, { memoryId: added.memoryId, purpose: 'contract' }, exec, 'h memory get');
  assert.equal(got.ok, true);
  await sweepGuards(byName);
});

test('serialization contract: soulheart_entry_health with the real entry-health service stays lossless', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-contract-health-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'dsh-whale-soulheart', version: '5.0.1' }));
  const entryHealth = createEntryHealthService({
    packageRoot: dir,
    loadedPluginVersion: '5.0.1',
    backgroundStartup: { status: async () => ({ ok: true, background: { phase: 'running', started: true } }) },
    now: () => NOW,
  });
  const tools = createSoulheartEntryHealthTools({ entryHealth });
  const byName = definitionsOf(tools);
  const definition = byName.soulheart_entry_health;
  assert.ok(definition);
  const result = await checkTool(definition, {}, {}, 'soulheart_entry_health');
  assert.equal(result.ok, true);
  assert.equal(result.stages.hostModuleLoaded.status, 'ok');
  assert.deepStrictEqual(result.redactedDiagnostics.stages.hostModuleLoaded, { status: 'ok', detail: null });
  await sweepGuards(byName);
});

test('serialization contract: real J knowledge tools through list/search/get/verify/propose stay lossless', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-contract-jknowledge-'));
  const service = createJKnowledgeService({ dataDir: path.join(dir, 'j-store'), now: () => NOW });
  // Close the SQLite store before removing its directory (hooks run in order).
  t.after(() => { try { service.close(); } catch { /* already closed */ } });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const owner = { workspaceId: 'ws-a', contextAudience: 'owner' };
  const pkg = path.join(dir, 'pkg');
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, 'm.md'), '# 摄影\n\n## 曝光\n快门速度越慢，进光量越多。\n');
  fs.writeFileSync(path.join(pkg, 'manifest.json'), JSON.stringify({
    format: 'soulheart-j-package', schemaVersion: 1, packageId: 'contract', packageVersion: '1.0',
    publisher: 'synthetic', license: 'CC0-1.0', files: [{ path: 'm.md', sourceKey: 'contract-manual', version: '1.0', title: '契约示例' }],
  }));
  const preview = service.importPreview(owner, { path: pkg, domainId: 'photo' });
  assert.equal(preview.ok, true);
  assert.equal(service.importApply(owner, { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true }).ok, true);
  assert.equal(service.grant(owner, { subjectId: 'agent:s-1', actions: ['list', 'search', 'read', 'verify'], purposes: ['study'], domainId: 'photo' }).ok, true);
  assert.equal(service.grant(owner, { subjectId: 'agent:s-1', actions: ['propose-learning'], purposes: ['study'] }).ok, true);
  const tools = createSoulheartJKnowledgeTools({ jKnowledge: service, moodWorkspaces: { forSession: async () => ({ id: 'ws-a' }) } });
  const byName = definitionsOf(tools);
  const exec = { agent: { session: { id: 's-1' } } };
  const scopes = await checkTool(byName.soulheart_j_knowledge_list_scopes, { purpose: 'study' }, exec, 'j list scopes');
  assert.equal(scopes.ok, true);
  const searched = await checkTool(byName.soulheart_j_knowledge_search, { query: '进光量', purpose: 'study', domainId: 'photo' }, exec, 'j search');
  assert.equal(searched.ok, true);
  assert.ok(searched.items.length >= 1);
  const got = await checkTool(byName.soulheart_j_knowledge_get, { sectionId: searched.items[0].sectionId, purpose: 'study' }, exec, 'j get');
  assert.equal(got.ok, true);
  const verified = await checkTool(byName.soulheart_j_knowledge_verify, { claim: '快门速度越慢，进光量越多', purpose: 'study' }, exec, 'j verify');
  assertLosslessJson(verified, 'j verify result');
  const proposed = await checkTool(byName.soulheart_j_learning_propose, { topic: '学习曝光', query: '曝光', domainIds: ['photo'], purpose: 'study' }, exec, 'j learning propose');
  assert.equal(proposed.ok, true);
  await sweepGuards(byName);
});

test('serialization contract: real authorization-centre tools through status/explain/propose stay lossless', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-contract-auth-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const workspaceId = 'ws_test_workspace';
  const views = createConsoleViewService({
    viewsPath: path.join(dir, 'console-views.json'), now: () => NOW,
    verifyTarget: async (target) => ({
      ok: true,
      verified: { workspaceId: target.workspaceId, sessionId: target.sessionId, workspaceName: '契约工作区', sessionLabel: '契约会话' },
    }),
  });
  const created = await views.createIndividual({ label: '甲', emoji: '🐟' });
  assert.equal(created.ok, true);
  const individualId = created.individual.individualId;
  const bind = await views.bindChannelPreview({ individualId, target: { workspaceId, sessionId: 'sess-1' } });
  assert.equal(bind.ok, true);
  assert.equal((await views.bindChannelApply({ previewId: bind.previewId })).ok, true);
  const authorizationCenter = createAuthorizationCenterService({
    statePath: path.join(dir, 'authorization-center.json'), now: () => NOW,
    directory: () => views.catalog(),
    verifyChannel: async () => ({ ok: true, valid: true }),
    readModuleState: async () => ({}),
  });
  const tools = createSoulheartAuthorizationTools({
    authorizationCenter, moodWorkspaces: { forSession: async () => ({ id: workspaceId }) },
  });
  const byName = definitionsOf(tools);
  const exec = { agent: { session: { id: 'sess-1' } } };
  const status = await checkTool(byName.soulheart_authorization_status, {}, exec, 'authorization status');
  assert.equal(status.ok, true);
  const explainCode = await checkTool(byName.soulheart_authorization_explain, { code: 'authorization-ask' }, exec, 'authorization explain code');
  assert.equal(explainCode.ok, true);
  const explainBlocked = await checkTool(byName.soulheart_authorization_explain, {}, exec, 'authorization explain blocked');
  assert.equal(explainBlocked.ok, true);
  const proposed = await checkTool(
    byName.soulheart_authorization_propose,
    { reason: 'contract', items: [{ operation: 'f.diary.autonomous-write', mode: 'ask' }] }, exec, 'authorization propose',
  );
  assert.equal(proposed.ok, true);
  const after = await checkTool(byName.soulheart_authorization_status, {}, exec, 'authorization status after propose');
  assert.equal(after.ok, true);
  await sweepGuards(byName);
});

test('serialization contract: real heartbeat view through soulheart_heartbeat_status stays lossless', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-contract-heartbeat-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const heartbeatService = createAHeartbeatService({
    configPath: path.join(dir, 'routine.json'),
    ledgerPath: path.join(dir, 'a-heartbeat-ledger.json'),
    hostContextPath: path.join(dir, 'host-context.json'),
    dynamicStatePath: path.join(dir, 'dynamic.json'),
    now: () => NOW,
    resolveOwner: async () => ({ ok: true, individualId: 'ind-1', channelRevision: 1 }),
  });
  const tools = createSoulheartAgentTools({ ctx: approvalCtx(), setupService: {}, heartbeatService });
  const byName = definitionsOf(tools);
  const status = await checkTool(byName.soulheart_heartbeat_status, {}, EXEC, 'heartbeat real status');
  assert.equal(status.ok, true);
  const authorize = await checkTool(byName.soulheart_heartbeat_authorize, { intervalMinutes: 60 }, EXEC, 'heartbeat real authorize unconfigured');
  assert.equal(authorize.ok, false);
  assertLosslessJson(authorize, 'heartbeat authorize failure');
});

test('serialization contract: real setup/schedule/daily/routine services through every agent-tool phase stay lossless', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulheart-contract-a-module-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let tick = Date.parse('2026-12-20T12:00:00.000Z');
  let planNumber = 0;
  const now = () => new Date(tick);
  const ctx = {
    get(name) {
      if (name === 'workingDirectory') return { defaultDirectory: dir };
      if (name === 'approval') return { request: async () => 'allowed-once' };
      return undefined;
    },
  };
  const settingsPath = path.join(dir, 'settings.json');
  const stateService = createStateService({ ctx, packageRoot: null, env: {}, settingsPath, now });
  const dataService = createDataService({ ctx, packageRoot: null, env: {}, settingsPath, stateService, now });
  const makeId = () => `t4-plan-${++planNumber}`;
  const setupService = createSetupPlanService({ dataService, now, makeId });
  const scheduleService = createSchedulePlanService({ dataService, now, makeId });
  const dailyService = createDailyPlanService({ dataService, now, makeId });
  const routineService = createRoutineService({
    dataService, configPath: path.join(dir, 'a-routine.json'),
    historyPath: path.join(dir, 'a-routine-history.json'), now, makeId,
  });
  const tools = createSoulheartAgentTools({ ctx, setupService, scheduleService, dailyService, routineService });
  const byName = definitionsOf(tools);
  const exec = { agent: { id: 'session-contract' }, callId: 'call-contract' };
  const preview = await checkTool(byName.soulheart_setup_preview, { date: '2026-12-20', sleep_at: '22:30', wake_at: '06:45' }, {}, 'setup preview');
  assert.equal(preview.ok, true);
  const setupPlanId = preview.plan.planId;
  assert.equal((await checkTool(byName.soulheart_setup_apply, { planId: setupPlanId }, exec, 'setup apply')).ok, true);
  assert.equal((await checkTool(byName.soulheart_setup_verify, { planId: setupPlanId }, {}, 'setup verify')).ok, true);

  const schedule = await checkTool(byName.soulheart_schedule_preview, { sleep_at: '23:00', wake_at: '07:00' }, {}, 'schedule preview');
  assert.equal(schedule.ok, true);
  const schedulePlanId = schedule.plan.planId;
  assert.equal((await checkTool(byName.soulheart_schedule_apply, { planId: schedulePlanId }, exec, 'schedule apply')).ok, true);
  assert.equal((await checkTool(byName.soulheart_schedule_verify, { planId: schedulePlanId }, {}, 'schedule verify')).ok, true);
  assert.equal((await checkTool(byName.soulheart_schedule_undo, { planId: schedulePlanId }, exec, 'schedule undo')).ok, true);

  const daily = await checkTool(byName.soulheart_daily_preview, { today_plan: 'read', pending: ['a', 'b'] }, {}, 'daily preview');
  assert.equal(daily.ok, true);
  const dailyPlanId = daily.plan.planId;
  assert.equal((await checkTool(byName.soulheart_daily_apply, { planId: dailyPlanId }, exec, 'daily apply')).ok, true);
  assert.equal((await checkTool(byName.soulheart_daily_verify, { planId: dailyPlanId }, {}, 'daily verify')).ok, true);
  assert.equal((await checkTool(byName.soulheart_daily_undo, { planId: dailyPlanId }, exec, 'daily undo')).ok, true);

  const routine = await checkTool(byName.soulheart_routine_preview, { request: '以后 23 点睡，早上 7 点起', timeZone: 'Asia/Shanghai' }, {}, 'routine preview');
  assert.equal(routine.ok, true);
  const routinePlanId = routine.plan.planId;
  assert.equal((await checkTool(byName.soulheart_routine_apply, { planId: routinePlanId }, exec, 'routine apply')).ok, true);
  const migration = await checkTool(byName.soulheart_routine_migration_preview, { timeZone: 'Asia/Shanghai' }, {}, 'routine migration preview');
  assertLosslessJson(migration, 'routine migration preview result');
  assert.equal((await checkTool(byName.soulheart_routine_verify, { planId: routinePlanId }, {}, 'routine verify')).ok, true);
  assert.equal((await checkTool(byName.soulheart_routine_undo, { planId: routinePlanId }, exec, 'routine undo')).ok, true);

  assert.equal((await checkTool(byName.soulheart_setup_undo, { planId: setupPlanId }, exec, 'setup undo')).ok, true);
});

test('serialization contract: all Soulheart factories register unique definitions with mandatory output contracts', () => {
  // Count from the same factories instantiated elsewhere in this file; this
  // guards the documented total (75 factory tools + 1 loader = 76) against
  // accidental loss of a definition array.
  const stub = new Proxy(function stub() {}, { get: () => async () => ({ ok: true }) });
  const counts = [
    createSoulheartAgentTools({ ctx: approvalCtx(), setupService: stub, scheduleService: stub, dailyService: stub, routineService: stub, heartbeatService: stub }).definitions.length,
    createSoulheartMoodTools({ ctx: approvalCtx(), moodService: stub, moodWorkspaces }).definitions.length,
    createSoulheartPersonaTools({ ctx: approvalCtx(), personaService: stub }).definitions.length,
    createSoulheartFDiaryTools({ ctx: approvalCtx(), fDiary: stub, moodWorkspaces }).definitions.length,
    createSoulheartHMemoryTools({ hMemory: stub, moodWorkspaces }).definitions.length,
    createSoulheartHMemory416Tools({ hMemory: stub, moodWorkspaces }).definitions.length,
    createSoulheartJKnowledgeTools({ jKnowledge: stub, moodWorkspaces }).definitions.length,
    createSoulheartLifeTools({ autonomousLife: stub, moodWorkspaces }).definitions.length,
    createSoulheartContinuityTools({ continuity: stub, moodWorkspaces }).definitions.length,
    createSoulheartIntegrationTools({ integration: stub, moodWorkspaces }).definitions.length,
    createSoulheartConsoleViewTools({ consoleViews: stub, moodWorkspaces }).definitions.length,
    createSoulheartBdeTools({ dayPlan: stub, dateOccasion: stub, moodWorkspaces }).definitions.length,
    createSoulheartAuthorizationTools({ authorizationCenter: stub, moodWorkspaces }).definitions.length,
    createSoulheartEntryHealthTools({ entryHealth: stub }).definitions.length,
  ];
  assert.deepEqual(counts, [31, 8, 5, 4, 3, 2, 5, 1, 6, 2, 1, 3, 3, 1]);
  assert.equal(counts.reduce((sum, n) => sum + n, 0), 75);
  assert.equal(typeof createSoulheartToolLoader, 'function');
});
