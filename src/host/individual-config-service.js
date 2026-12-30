/**
 * Soulheart 4.17 Q624/Q625 individual-scoped configuration.
 *
 * This service owns one small, explicit ledger: per-individual expression
 * preferences and per-channel overrides. Effective value resolution is
 * "module default -> confirmed individual setting -> channel override" and
 * every result carries its source. Permissions, audiences and proactive
 * delivery eligibility are never fields here; they stay with their services.
 *
 * R1-01: a channel override is owned by BOTH an individual id and the exact
 * channel (channelId + workspace/session key). Rebinding a channel to another
 * individual never makes the previous individual's override effective. R0
 * records had no owner; they are kept as "legacy unowned" values that never
 * apply until the owner explicitly claims them for the currently bound
 * individual (or discards them).
 *
 * Channel bindings stay in console-views.json (owned by
 * console-view-service.js). This ledger only references their exact
 * workspaceId|sessionId key and fails closed when the binding is missing,
 * unbound, or points at an individual that no longer exists.
 *
 * The prompt-facing resolver is synchronous and reads the two small files
 * each assemble, so a rebind, unbind, pause or revoke takes effect at the next
 * assembly without stale caches or a second copy of the bindings.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const INDIVIDUAL_CONFIG_SCHEMA_VERSION = 2;
export const INDIVIDUAL_EXPRESSION_MAX = 400;
export const INDIVIDUAL_CONFIG_PLAN_TTL_MS = 10 * 60 * 1000;

export const INDIVIDUAL_CONFIG_ACTIONS = Object.freeze([
  'set-individual-expression', 'set-channel-expression', 'clear-channel-expression',
  'claim-legacy-channel-expression', 'discard-legacy-channel-expression',
  'pause-individual', 'resume-individual',
]);

/**
 * Factual scope matrix used by the settings UI. Only `editable: true` rows are
 * wired to real controls. The rest document where a module actually resolves,
 * so no ineffective per-individual switch is shown.
 */
export const INDIVIDUAL_CAPABILITY_SCOPES = Object.freeze([
  {
    key: 'expression', module: 'I', scope: 'individual+channel', editable: true,
    label: { zh: '个体表达附加偏好（4.17 新层）', en: 'Individual expression addendum (new in 4.17)' },
    note: {
      zh: '本版唯一按个体/渠道生效的配置：个体值是该个体各渠道的基础，渠道可覆盖；只向当前绑定的会话注入一段表达偏好，不改 I 的已确认人设来源、授权、受众或投递资格。',
      en: 'The only per-individual/per-channel setting in this release: the individual value is the base for its channels and a channel may override it. Only a short expression addendum is injected into the currently bound session; confirmed I persona sources, grants, audiences and delivery eligibility are not changed.',
    },
  },
  {
    key: 'persona-sources', module: 'I', scope: 'installation', editable: false,
    label: { zh: '已确认人设来源与长期偏好', en: 'Confirmed persona sources and long-term preferences' },
    note: {
      zh: '人设仍保存在安装级 persona-state.json，经确认后全局挂接；本版不复制、不按鱼拆分。',
      en: 'Persona stays in the installation-level persona-state.json and remains a confirmed global section; it is not copied or split per individual here.',
    },
  },
  {
    key: 'heartbeat', module: 'A/自主', scope: 'installation', editable: false,
    label: { zh: '心跳、到点与自主生活', en: 'Heartbeat, due points and autonomous life' },
    note: {
      zh: '心跳与自主生活是安装级单槽授权与调度，不随视图或个体切换；暂停请到原授权/控制入口按原目标操作。',
      en: 'Heartbeat and autonomous life are installation-level single-slot grants and scheduling; they do not follow views or individuals. Pause them in their original owner/target.',
    },
  },
  {
    key: 'memory', module: 'H', scope: 'workspace', editable: false,
    label: { zh: 'H 记忆与受众', en: 'H memory and audience' },
    note: {
      zh: 'H 当前按 workspace/session 与逐条受众授权，没有个体归属字段；本版不提供按记忆的跨鱼共享。',
      en: 'H currently authorizes by workspace/session and per-entry audience and has no individual owner field; cross-individual memory sharing is not offered in this release.',
    },
  },
  {
    key: 'knowledge', module: 'J', scope: 'workspace', editable: false,
    label: { zh: 'J 知识与学习', en: 'J knowledge and learning' },
    note: {
      zh: 'J 的来源、公开/私人可见性与学习方向按 workspace 作用域管理，不能安全地按个体拆分或共享。',
      en: 'J sources, public/private visibility and learning directions are workspace-scoped and cannot yet be safely split or shared per individual.',
    },
  },
  {
    key: 'proactive', module: 'G', scope: 'workspace+session', editable: false,
    label: { zh: 'G 主动沟通与联系', en: 'G proactive contact' },
    note: {
      zh: 'G 的主动沟通资格和队列按工作区/会话与受众管理，不参与配置继承。',
      en: 'G proactive eligibility and queues stay with their workspace/session and audience targets; they are not part of configuration inheritance.',
    },
  },
  {
    key: 'diary', module: 'F', scope: 'workspace+session+audience', editable: false,
    label: { zh: 'F 日记与自主行为', en: 'F diary and autonomous behavior' },
    note: {
      zh: 'F 日记按来源会话与受众读取，自主行为按原授权目标运行；绑定同一鱼不会自动互通。',
      en: 'F diaries are read by originating session and audience, and autonomy runs on its original authorized target; binding the same individual never merges them.',
    },
  },
  {
    key: 'b-sleep', module: 'B', scope: 'workspace', editable: false,
    label: { zh: 'B 睡眠与梦境', en: 'B sleep and dream' },
    note: { zh: '工作区级数据，暂不支持按个体/渠道配置，不继承。', en: 'Workspace-level data; not configurable per individual/channel here and not inherited.' },
  },
  {
    key: 'c-mood', module: 'C', scope: 'workspace', editable: false,
    label: { zh: 'C 心情', en: 'C mood' },
    note: { zh: '用户与 Agent 账本按工作区级读取，暂不支持按个体/渠道配置，不继承。', en: 'User and Agent ledgers are read at workspace level; not configurable per individual/channel here and not inherited.' },
  },
  {
    key: 'd-day-plan', module: 'D', scope: 'workspace', editable: false,
    label: { zh: 'D 小日子', en: 'D day plan' },
    note: { zh: '工作区级数据，暂不支持按个体/渠道配置，不继承。', en: 'Workspace-level data; not configurable per individual/channel here and not inherited.' },
  },
  {
    key: 'e-dates', module: 'E', scope: 'workspace', editable: false,
    label: { zh: 'E 纪念日', en: 'E date occasions' },
    note: { zh: '工作区级数据，暂不支持按个体/渠道配置，不继承；提醒仍走 G 的原授权。', en: 'Workspace-level data; not configurable per individual/channel here and not inherited; reminders still use the original G authorization.' },
  },
  {
    key: 'autonomy-life', module: '自主生活', scope: 'installation', editable: false,
    label: { zh: '自主生活', en: 'Autonomous life' },
    note: { zh: '安装级单槽策略与授权，目标和授权写在策略内；不复制给每条鱼，不改目标。', en: 'Installation-level single-slot policy and grant with its target inside; never copied to each individual and never retargeted here.' },
  },
  {
    key: 'continuity', module: '连续性', scope: 'workspace', editable: false,
    label: { zh: '个体连续性档案', en: 'Individual continuity profile' },
    note: { zh: '工作区级 baseline，档案 ID（ind_）与鱼 ID 分开，不与本页个体 ID 混用。', en: 'Workspace-level baseline with its own ind_ profile id, kept separate from the individual ids on this page.' },
  },
  {
    key: 'tools', module: '工具', scope: 'agent', editable: false,
    label: { zh: '工具注册', en: 'Tool registration' },
    note: { zh: '按 Agent 内存可见性加载，没有持久个体粒度；本版不新增每鱼工具。', en: 'Loaded by in-memory Agent visibility with no persistent per-individual granularity; no per-individual tools are added.' },
  },
]);

function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(code, extra = {}) { return { ok: false, code, ...extra }; }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
const stampOf = (now) => new Date(Number.isFinite(now()) ? now() : Date.now()).toISOString();
const channelKey = (workspaceId, sessionId) => `${workspaceId}|${sessionId}`;
const cleanPlanId = (value) => (typeof value === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(value) ? value : null);

export function cleanExpressionText(value) {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false, code: 'expression-text-invalid' };
  const collapsed = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (!collapsed) return { ok: true, value: null };
  if (Array.from(collapsed).length > INDIVIDUAL_EXPRESSION_MAX) return { ok: false, code: 'expression-text-too-long' };
  return { ok: true, value: collapsed };
}

export function defaultIndividualConfig() {
  return { schemaVersion: INDIVIDUAL_CONFIG_SCHEMA_VERSION, revision: 0, updatedAt: null, individuals: {}, channels: {} };
}

function preferenceField(value) {
  return value === null || typeof value === 'string';
}

/**
 * Normalize v1 (R0) and v2 ledgers. A v1 channel record had only
 * { expression, updatedAt } and no owner: it becomes a legacy unowned record,
 * never an effective override. This function performs no writes.
 */
export function normalizeIndividualConfig(raw) {
  if (!isRecord(raw) || !Number.isInteger(raw.schemaVersion)) return null;
  if (raw.schemaVersion < 1 || raw.schemaVersion > INDIVIDUAL_CONFIG_SCHEMA_VERSION) return null;
  if (!Number.isInteger(raw.revision) || raw.revision < 0) return null;
  if (!isRecord(raw.individuals) || !isRecord(raw.channels)) return null;
  const state = { ...defaultIndividualConfig(), ...raw };
  state.schemaVersion = INDIVIDUAL_CONFIG_SCHEMA_VERSION;
  for (const entry of Object.values(state.individuals)) {
    if (!isRecord(entry)) return null;
    if (entry.expression !== null && entry.expression !== undefined) {
      if (!isRecord(entry.expression) || !preferenceField(entry.expression.preference)) return null;
    }
    if (entry.paused !== null && entry.paused !== undefined) {
      if (!isRecord(entry.paused) || typeof entry.paused.value !== 'boolean') return null;
    }
  }
  const channels = {};
  for (const [key, entry] of Object.entries(state.channels)) {
    if (!isRecord(entry)) return null;
    if (raw.schemaVersion === 1) {
      if (entry.expression !== null && entry.expression !== undefined) {
        if (!isRecord(entry.expression) || !preferenceField(entry.expression.preference)) return null;
      }
      const separator = key.indexOf('|');
      const workspaceId = separator >= 0 ? key.slice(0, separator) : key;
      const sessionId = separator >= 0 ? key.slice(separator + 1) : '';
      const recordedAt = typeof entry.updatedAt === 'string' ? entry.updatedAt : null;
      const legacyValue = textOf(entry);
      channels[key] = {
        channelId: null, workspaceId, sessionId,
        overrides: {},
        legacy: legacyValue === null ? null : {
          expression: { preference: legacyValue }, recordedAt,
          status: 'unowned', adoptedBy: null, adoptedAt: null,
        },
        updatedAt: recordedAt,
      };
      continue;
    }
    if (!isRecord(entry.overrides)) return null;
    const channelId = entry.channelId === undefined ? null : entry.channelId;
    if (channelId !== null && typeof channelId !== 'string') return null;
    const overrides = {};
    for (const [individualId, override] of Object.entries(entry.overrides)) {
      if (!isRecord(override) || !individualId) return null;
      if (override.individualId !== undefined && override.individualId !== individualId) return null;
      if (override.channelId !== undefined && override.channelId !== null && typeof override.channelId !== 'string') return null;
      if (!isRecord(override.expression) || !preferenceField(override.expression.preference)) return null;
      overrides[individualId] = {
        individualId, channelId: override.channelId ?? null,
        expression: { preference: override.expression.preference ?? null },
        updatedAt: typeof override.updatedAt === 'string' ? override.updatedAt : null,
      };
    }
    let legacy = null;
    if (entry.legacy !== null && entry.legacy !== undefined) {
      if (!isRecord(entry.legacy) || !isRecord(entry.legacy.expression)
        || !preferenceField(entry.legacy.expression.preference)) return null;
      if (!['unowned', 'adopted', 'discarded'].includes(entry.legacy.status)) return null;
      legacy = {
        expression: { preference: entry.legacy.expression.preference },
        recordedAt: typeof entry.legacy.recordedAt === 'string' ? entry.legacy.recordedAt : null,
        status: entry.legacy.status,
        adoptedBy: typeof entry.legacy.adoptedBy === 'string' ? entry.legacy.adoptedBy : null,
        adoptedAt: typeof entry.legacy.adoptedAt === 'string' ? entry.legacy.adoptedAt : null,
      };
    }
    channels[key] = {
      channelId,
      workspaceId: typeof entry.workspaceId === 'string' ? entry.workspaceId : null,
      sessionId: typeof entry.sessionId === 'string' ? entry.sessionId : null,
      overrides, legacy,
      updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : null,
    };
  }
  state.channels = channels;
  return state;
}

/** Read channel bindings without constructing the view service (synchronous). */
function readBindingsSync(viewsPath) {
  if (typeof viewsPath !== 'string' || !viewsPath) return { ok: false, code: 'views-path-unavailable' };
  let raw;
  try { raw = JSON.parse(fs.readFileSync(viewsPath, 'utf8')); }
  catch (error) {
    return { ok: false, code: error?.code === 'ENOENT' ? 'views-absent' : 'views-unreadable' };
  }
  if (!isRecord(raw) || raw.schemaVersion !== 1 || !isRecord(raw.fish) || !isRecord(raw.channels)) {
    return { ok: false, code: 'views-invalid' };
  }
  return { ok: true, channels: raw.channels, fish: raw.fish };
}

function activeBinding(bindings, workspaceId, sessionId) {
  if (!bindings?.ok) return null;
  const channel = bindings.channels[channelKey(workspaceId, sessionId)];
  if (!isRecord(channel) || channel.status !== 'active') return null;
  if (channel.workspaceId !== workspaceId || channel.sessionId !== sessionId) return null;
  if (typeof channel.individualId !== 'string' || !bindings.fish[channel.individualId]) return null;
  return channel;
}

function textOf(entry) {
  if (!isRecord(entry) || !isRecord(entry.expression)) return null;
  const value = entry.expression.preference;
  return typeof value === 'string' && value.trim() ? value : null;
}

/**
 * Resolve the effective expression value for one channel.
 * Returns the source layer and the individual base so a UI can show inheritance.
 */
export function resolveExpressionForChannel({ config, bindings, workspaceId, sessionId }) {
  const key = channelKey(workspaceId, sessionId);
  const binding = activeBinding(bindings, workspaceId, sessionId);
  if (!binding) {
    return {
      bound: false, individualId: null, channelId: null, paused: false, value: null, source: 'module-default',
      base: null, override: null, legacy: null, legacyRecord: null, channelKey: key,
    };
  }
  const individual = config.individuals[binding.individualId] ?? null;
  const base = textOf(individual);
  const paused = individual?.paused?.value === true;
  const channelEntry = config.channels[key] ?? null;
  const channelId = typeof binding.channelId === 'string' ? binding.channelId : null;
  const owned = channelEntry?.overrides?.[binding.individualId] ?? null;
  // An override is effective only for the exact individual and channel it was
  // confirmed for. A foreign owner or a different channelId never inherits it.
  const ownershipMatches = isRecord(owned)
    && owned.individualId === binding.individualId
    && (owned.channelId ?? null) === channelId;
  const override = ownershipMatches ? textOf(owned) : null;
  const legacyRecord = isRecord(channelEntry?.legacy) ? channelEntry.legacy : null;
  const legacy = legacyRecord?.status === 'unowned' ? textOf(legacyRecord) : null;
  const legacyView = legacyRecord
    ? {
      preference: textOf(legacyRecord), status: legacyRecord.status,
      recordedAt: legacyRecord.recordedAt ?? null,
      adoptedBy: legacyRecord.adoptedBy ?? null, adoptedAt: legacyRecord.adoptedAt ?? null,
    }
    : null;
  if (paused) {
    return {
      bound: true, individualId: binding.individualId, channelId, paused: true,
      value: null, source: 'paused', base, override, legacy, legacyRecord: legacyView, channelKey: key,
    };
  }
  if (override !== null) {
    return {
      bound: true, individualId: binding.individualId, channelId, paused: false,
      value: override, source: 'channel', base, override, legacy, legacyRecord: legacyView, channelKey: key,
    };
  }
  if (base !== null) {
    return {
      bound: true, individualId: binding.individualId, channelId, paused: false,
      value: base, source: 'individual', base, override: null, legacy, legacyRecord: legacyView, channelKey: key,
    };
  }
  return {
    bound: true, individualId: binding.individualId, channelId, paused: false,
    value: null, source: 'module-default', base: null, override: null, legacy, legacyRecord: legacyView, channelKey: key,
  };
}

/** Find the one active channel for a session id; ambiguous ids fail closed. */
function bindingBySession(bindings, sessionId) {
  if (!bindings?.ok || typeof sessionId !== 'string' || !sessionId) return { ok: false, code: 'session-required' };
  const matches = Object.values(bindings.channels).filter((channel) => isRecord(channel)
    && channel.status === 'active' && channel.sessionId === sessionId);
  if (matches.length === 0) return { ok: false, code: 'channel-not-bound' };
  if (matches.length > 1) return { ok: false, code: 'channel-ambiguous' };
  const channel = matches[0];
  if (typeof channel.individualId !== 'string' || !bindings.fish[channel.individualId]) return { ok: false, code: 'individual-missing' };
  if (bindings.fish[channel.individualId].status === 'archived' || bindings.fish[channel.individualId].archivedAt) {
    return { ok: false, code: 'individual-archived' };
  }
  return { ok: true, channel };
}

export function createIndividualConfigService({ configPath, viewsPath, now = () => Date.now() } = {}) {
  if (typeof configPath !== 'string' || !configPath) throw new Error('individual config path is required');
  if (typeof viewsPath !== 'string' || !viewsPath) throw new Error('individual config requires the console views path');
  const absolutePath = path.resolve(configPath);
  const absoluteViewsPath = path.resolve(viewsPath);
  let queue = Promise.resolve();
  const plans = new Map();

  function serialized(task) {
    const run = queue.then(task, task);
    queue = run.then(() => undefined, () => undefined);
    return run;
  }

  async function readState() {
    let text;
    try { text = await fsp.readFile(absolutePath, 'utf8'); }
    catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, state: defaultIndividualConfig(), fresh: true };
      return fail('individual-config-unreadable');
    }
    try {
      const state = normalizeIndividualConfig(JSON.parse(text));
      return state ? { ok: true, state, fresh: false } : fail('individual-config-invalid');
    } catch { return fail('individual-config-invalid'); }
  }

  async function writeState(state) {
    await fsp.mkdir(path.dirname(absolutePath), { recursive: true });
    const temp = `${absolutePath}.${process.pid}.${now()}.${Math.random().toString(16).slice(2)}.tmp`;
    try {
      await fsp.writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
      await fsp.rename(temp, absolutePath);
    } catch (error) {
      try { await fsp.rm(temp, { force: true }); } catch { /* best effort */ }
      throw error;
    }
  }

  function readConfigSync() {
    let text;
    try { text = fs.readFileSync(absolutePath, 'utf8'); }
    catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, state: defaultIndividualConfig(), fresh: true };
      return fail('individual-config-unreadable');
    }
    try {
      const state = normalizeIndividualConfig(JSON.parse(text));
      return state ? { ok: true, state, fresh: false } : fail('individual-config-invalid');
    } catch { return fail('individual-config-invalid'); }
  }

  function ensureIndividual(state, individualId) {
    const entry = state.individuals[individualId] ?? null;
    if (entry) return entry;
    return null;
  }

  function targetResolved(config, bindings, workspaceId, sessionId) {
    return resolveExpressionForChannel({ config, bindings, workspaceId, sessionId });
  }

  async function catalog() {
    const read = await readState();
    if (!read.ok) return read;
    const state = read.state;
    const bindings = readBindingsSync(absoluteViewsPath);
    if (!bindings.ok) return fail(bindings.code ?? 'views-unreadable');
    const individuals = Object.values(bindings.fish).map((fish) => {
      const entry = state.individuals[fish.fishId] ?? null;
      return {
        individualId: fish.fishId,
        label: fish.label ?? null,
        display: { color: fish.color ?? null, avatar: fish.avatar ?? null, emoji: fish.emoji ?? null },
        workspaceId: fish.workspaceId ?? null,
        expression: { preference: textOf(entry) },
        paused: entry?.paused?.value === true,
      };
    });
    const channels = Object.values(bindings.channels).map((channel) => {
      const key = channelKey(channel.workspaceId, channel.sessionId);
      const resolved = targetResolved(state, bindings, channel.workspaceId, channel.sessionId);
      const entry = state.channels[key] ?? null;
      const channelId = typeof channel.channelId === 'string' ? channel.channelId : null;
      const owned = isRecord(entry?.overrides?.[channel.individualId]) ? entry.overrides[channel.individualId] : null;
      const ownershipMatches = owned && owned.individualId === channel.individualId
        && (owned.channelId ?? null) === channelId;
      const legacyRecord = isRecord(entry?.legacy) ? entry.legacy : null;
      return {
        channelKey: key,
        channelId: channel.channelId ?? null,
        workspaceId: channel.workspaceId,
        sessionId: channel.sessionId,
        individualId: channel.individualId ?? null,
        bound: resolved.bound,
        status: channel.status,
        override: {
          preference: ownershipMatches ? textOf(owned) : null,
          individualId: ownershipMatches ? owned.individualId : null,
          channelId: ownershipMatches ? (owned.channelId ?? null) : null,
        },
        legacy: legacyRecord ? {
          preference: textOf(legacyRecord), status: legacyRecord.status,
          recordedAt: legacyRecord.recordedAt ?? null,
          adoptedBy: legacyRecord.adoptedBy ?? null, adoptedAt: legacyRecord.adoptedAt ?? null,
        } : null,
        legacyClaimable: legacyRecord?.status === 'unowned' && textOf(legacyRecord) !== null
          && channel.status === 'active',
        effective: resolved,
      };
    });
    return {
      ok: true, revision: state.revision, updatedAt: state.updatedAt ?? null,
      moduleDefault: { expression: null },
      capabilities: INDIVIDUAL_CAPABILITY_SCOPES,
      individuals, channels,
    };
  }

  async function resolve(payload = {}) {
    const workspaceId = typeof payload.workspaceId === 'string' ? payload.workspaceId : '';
    const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : '';
    if (!workspaceId || !sessionId) return fail('target-required');
    const read = await readState();
    if (!read.ok) return read;
    const bindings = readBindingsSync(absoluteViewsPath);
    if (!bindings.ok) return fail(bindings.code ?? 'views-unreadable');
    return { ok: true, ...targetResolved(read.state, bindings, workspaceId, sessionId) };
  }

  function expressionPromptForSession(sessionId) {
    try {
      const read = readConfigSync();
      if (!read.ok) return '';
      const bindings = readBindingsSync(absoluteViewsPath);
      const match = bindingBySession(bindings, sessionId);
      if (!match.ok) return '';
      const resolved = targetResolved(read.state, bindings, match.channel.workspaceId, match.channel.sessionId);
      if (!resolved.bound || resolved.paused || typeof resolved.value !== 'string' || !resolved.value) return '';
      return [
        '[Soulheart 个体表达偏好]',
        '以下表达偏好由用户为该个体/渠道确认，仅适用于当前渠道。它不改变人设基础、授权、受众或投递资格。',
        resolved.value,
      ].join('\n');
    } catch { return ''; }
  }

  /** Resolve the one trusted active channel for a live Host session id. */
  function individualForSession(sessionId) {
    try {
      const bindings = readBindingsSync(absoluteViewsPath);
      const match = bindingBySession(bindings, sessionId);
      if (!match.ok) return match;
      const channel = match.channel;
      if (channel.status !== 'active' || channel.sessionId !== sessionId) return fail('channel-not-bound');
      return {
        ok: true,
        individualId: channel.individualId,
        workspaceId: channel.workspaceId,
        sessionId: channel.sessionId,
        channelKey: channelKey(channel.workspaceId, channel.sessionId),
        channelId: channel.channelId ?? null,
        channelRevision: channel.revision ?? null,
      };
    } catch { return fail('individual-lookup-failed'); }
  }

  function buildPlan(state, bindings, action, payload, at) {
    const before = clone(state);
    const next = clone(state);
    let effect = null;
    let target = null;
    if (action === 'set-individual-expression') {
      const individualId = typeof payload.individualId === 'string' ? payload.individualId : '';
      if (!individualId || !bindings.fish[individualId]) return fail('fish-not-found');
      const checked = cleanExpressionText(payload.text);
      if (!checked.ok) return checked;
      const entry = next.individuals[individualId] ?? { expression: { preference: null }, paused: { value: false, at: null }, updatedAt: null };
      entry.expression = { preference: checked.value };
      entry.updatedAt = at;
      next.individuals[individualId] = entry;
      target = { kind: 'individual', individualId };
      effect = { field: 'expression.preference', from: textOf(before.individuals[individualId]), to: checked.value, sourceBefore: null, sourceAfter: checked.value ? 'individual' : 'module-default' };
    } else if (['set-channel-expression', 'clear-channel-expression',
      'claim-legacy-channel-expression', 'discard-legacy-channel-expression'].includes(action)) {
      const workspaceId = typeof payload.workspaceId === 'string' ? payload.workspaceId : '';
      const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : '';
      if (!workspaceId || !sessionId) return fail('target-required');
      const binding = activeBinding(bindings, workspaceId, sessionId);
      if (!binding) return fail('channel-not-bound');
      const key = channelKey(workspaceId, sessionId);
      const channelId = typeof binding.channelId === 'string' ? binding.channelId : null;
      const existing = isRecord(next.channels[key]) ? next.channels[key] : null;
      const owned = isRecord(existing?.overrides?.[binding.individualId]) ? existing.overrides[binding.individualId] : null;
      const ownedMatches = owned && owned.individualId === binding.individualId && (owned.channelId ?? null) === channelId;
      const previousOverride = ownedMatches ? textOf(owned) : null;
      const resolvedBefore = targetResolved(before, bindings, workspaceId, sessionId);
      target = { kind: 'channel', workspaceId, sessionId, individualId: binding.individualId, channelId, channelKey: key };
      if (action === 'set-channel-expression') {
        const checked = cleanExpressionText(payload.text);
        if (!checked.ok) return checked;
        const entry = existing ?? { channelId, workspaceId, sessionId, overrides: {}, legacy: null, updatedAt: at };
        entry.channelId = channelId ?? entry.channelId ?? null;
        entry.workspaceId = workspaceId;
        entry.sessionId = sessionId;
        entry.overrides = isRecord(entry.overrides) ? entry.overrides : {};
        if (checked.value === null) delete entry.overrides[binding.individualId];
        else entry.overrides[binding.individualId] = {
          individualId: binding.individualId, channelId,
          expression: { preference: checked.value }, updatedAt: at,
        };
        entry.updatedAt = at;
        if (Object.keys(entry.overrides).length === 0 && !entry.legacy) delete next.channels[key];
        else next.channels[key] = entry;
        effect = {
          field: 'expression.preference', from: previousOverride, to: checked.value,
          sourceBefore: resolvedBefore.source,
          sourceAfter: checked.value === null ? 'individual-or-default' : 'channel',
        };
      } else if (action === 'clear-channel-expression') {
        if (existing) {
          if (isRecord(existing.overrides)) delete existing.overrides[binding.individualId];
          existing.updatedAt = at;
          if (!isRecord(existing.overrides) || (Object.keys(existing.overrides).length === 0 && !existing.legacy)) delete next.channels[key];
          else next.channels[key] = existing;
        }
        effect = {
          field: 'expression.preference', from: previousOverride,
          to: resolvedBefore.base !== null ? resolvedBefore.base : null,
          sourceBefore: resolvedBefore.source,
          sourceAfter: resolvedBefore.base !== null ? 'individual' : 'module-default',
        };
      } else if (action === 'claim-legacy-channel-expression') {
        const legacy = isRecord(existing?.legacy) ? existing.legacy : null;
        const legacyValue = legacy?.status === 'unowned' ? textOf(legacy) : null;
        if (legacyValue === null) return fail('legacy-channel-expression-not-found');
        existing.channelId = channelId ?? existing.channelId ?? null;
        existing.overrides = isRecord(existing.overrides) ? existing.overrides : {};
        existing.overrides[binding.individualId] = {
          individualId: binding.individualId, channelId,
          expression: { preference: legacyValue }, updatedAt: at,
        };
        existing.legacy = { ...legacy, status: 'adopted', adoptedBy: binding.individualId, adoptedAt: at };
        existing.updatedAt = at;
        next.channels[key] = existing;
        effect = {
          field: 'expression.preference', from: resolvedBefore.value, to: legacyValue,
          sourceBefore: resolvedBefore.source, sourceAfter: 'channel',
          legacyStatusFrom: 'unowned', legacyStatusTo: 'adopted',
        };
      } else {
        const legacy = isRecord(existing?.legacy) ? existing.legacy : null;
        if (legacy?.status !== 'unowned') return fail('legacy-channel-expression-not-found');
        existing.legacy = { ...legacy, status: 'discarded' };
        existing.updatedAt = at;
        next.channels[key] = existing;
        effect = {
          field: 'legacy-channel-expression', from: textOf(legacy), to: null,
          sourceBefore: 'legacy-unowned', sourceAfter: resolvedBefore.source,
        };
      }
    } else if (action === 'pause-individual' || action === 'resume-individual') {
      const individualId = typeof payload.individualId === 'string' ? payload.individualId : '';
      if (!individualId || !bindings.fish[individualId]) return fail('fish-not-found');
      const entry = next.individuals[individualId] ?? { expression: { preference: null }, paused: { value: false, at: null }, updatedAt: null };
      const paused = action === 'pause-individual';
      entry.paused = { value: paused, at: paused ? at : null };
      entry.updatedAt = at;
      next.individuals[individualId] = entry;
      target = { kind: 'individual', individualId };
      effect = { field: 'paused', from: before.individuals[individualId]?.paused?.value === true, to: paused };
    } else {
      return fail('action-not-supported');
    }
    next.revision = state.revision + 1;
    next.updatedAt = at;
    return {
      ok: true, next, target, effect,
      affectedChannels: Object.values(bindings.channels).filter((channel) => channel.status === 'active'
        && (target.kind === 'channel' ? channelKey(channel.workspaceId, channel.sessionId) === target.channelKey
          : channel.individualId === target.individualId)),
      before, state,
    };
  }

  async function preview(payload = {}) {
    const action = payload.action;
    if (!INDIVIDUAL_CONFIG_ACTIONS.includes(action)) return fail('action-not-supported');
    const read = await readState();
    if (!read.ok) return read;
    const bindings = readBindingsSync(absoluteViewsPath);
    if (!bindings.ok) return fail(bindings.code ?? 'views-unreadable');
    const at = stampOf(now);
    const built = buildPlan(read.state, bindings, action, payload, at);
    if (!built.ok) return built;
    const planId = `icp_${randomUUID().replace(/-/g, '')}`;
    const expiresAtUtcMs = now() + INDIVIDUAL_CONFIG_PLAN_TTL_MS;
    plans.set(planId, {
      planId, action, expiresAtUtcMs, revision: read.state.revision,
      target: built.target, next: built.next, effect: built.effect,
      affectedChannels: built.affectedChannels.map((channel) => ({
        workspaceId: channel.workspaceId, sessionId: channel.sessionId,
        individualId: channel.individualId, status: channel.status,
      })),
      directoryRevision: bindingsRootRevision(absoluteViewsPath),
    });
    return {
      ok: true, planId, action, expiresAtUtcMs, revision: read.state.revision,
      target: built.target, effect: built.effect,
      affectedChannels: plans.get(planId).affectedChannels,
      requiresConfirm: true,
      inheritance: 'module-default -> individual -> channel',
      notInherited: ['permissions', 'audiences', 'proactive-delivery-eligibility'],
      notice: 'Preview only. Apply re-reads the ledger, checks the revision and writes one atomic file. Authorization, audience and proactive eligibility are never part of this configuration.',
    };
  }

  function bindingsRootRevision(viewsPath) {
    try {
      const raw = JSON.parse(fs.readFileSync(viewsPath, 'utf8'));
      return Number.isInteger(raw?.directoryRevision) ? raw.directoryRevision : null;
    } catch { return null; }
  }

  async function apply(payload = {}) {
    const planId = cleanPlanId(payload.planId);
    if (!planId) return fail('preview-not-found');
    if (payload.confirm !== true) return fail('confirm-required');
    return serialized(async () => {
      const plan = plans.get(planId);
      if (!plan) return fail('preview-not-found');
      if (now() > plan.expiresAtUtcMs) { plans.delete(planId); return fail('preview-expired'); }
      const read = await readState();
      if (!read.ok) return read;
      if (read.state.revision !== plan.revision) {
        plans.delete(planId);
        return fail('preview-stale', { currentRevision: read.state.revision, reason: 'individual-config-changed' });
      }
      const bindings = readBindingsSync(absoluteViewsPath);
      if (!bindings.ok) return fail(bindings.code ?? 'views-unreadable');
      const currentDirectoryRevision = bindingsRootRevision(absoluteViewsPath);
      if (plan.directoryRevision !== currentDirectoryRevision) {
        plans.delete(planId);
        return fail('preview-stale', { currentRevision: currentDirectoryRevision, reason: 'channel-bindings-changed' });
      }
      // Re-validate the target against current bindings before writing.
      if (plan.target.kind === 'individual' && !bindings.fish[plan.target.individualId]) {
        plans.delete(planId);
        return fail('fish-not-found');
      }
      if (plan.target.kind === 'channel') {
        const binding = activeBinding(bindings, plan.target.workspaceId, plan.target.sessionId);
        if (!binding || binding.individualId !== plan.target.individualId
          || (binding.channelId ?? null) !== (plan.target.channelId ?? null)) {
          plans.delete(planId);
          return fail('preview-stale', { reason: 'channel-binding-changed' });
        }
      }
      const previousRevision = read.state.revision;
      const next = clone(plan.next);
      next.revision = previousRevision + 1;
      next.updatedAt = stampOf(now);
      try { await writeState(next); }
      catch { return fail('individual-config-write-failed', { currentRevision: previousRevision }); }
      const readback = await readState();
      if (!readback.ok || readback.state.revision !== next.revision) return fail('individual-config-readback-failed');
      plans.delete(planId);
      return {
        ok: true, changed: true, revision: readback.state.revision,
        target: plan.target, effect: plan.effect,
        appliedValue: clone(plan.target.kind === 'individual'
          ? plan.next.individuals[plan.target.individualId] ?? null
          : plan.next.channels[plan.target.channelKey]?.overrides?.[plan.target.individualId] ?? null),
      };
    });
  }

  async function cancel(payload = {}) {
    const planId = cleanPlanId(payload.planId);
    if (!planId) return fail('preview-not-found');
    const existed = plans.delete(planId);
    return { ok: true, changed: existed };
  }

  function dispose() { plans.clear(); }

  return {
    path: absolutePath,
    catalog,
    resolve,
    preview,
    apply,
    cancel,
    expressionPromptForSession,
    individualForSession,
    dispose,
  };
}
