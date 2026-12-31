/**
 * Soulheart 4.20 W5: five-question setup wizard (owner UI orchestration).
 *
 * This service never writes a business state file itself. Every business write
 * goes through the existing, already-verified service primitives:
 *   consoleViews.createIndividualPreview / createIndividualApply (named fish)
 *   consoleViews.createIndividual (unnamed fish, label may be null)
 *   consoleViews.setIndividualDisplay (rename; id and ownership stay)
 *   consoleViews.bindChannelPreview / bindChannelApply (session binding)
 *   consoleViews.unbindChannel (undo a binding that this batch created)
 *   consoleViews.applyIndividualLifecycle({action:'archive'}) (undo a creation)
 *
 * The only file this service writes is `<dataRoot>/setup-wizard.json`
 * (schemaVersion 1: revision, skippedAt, deferredAt, proposals, answers,
 * updatedAt). Previews are memory-only and expire. Skipping, deferring,
 * rejecting, cancelling, missing confirmation, expiry and target changes write
 * no business state; a preview itself writes nothing at all.
 *
 * Q5 ("what may she do on her own") is explanation only. This service never
 * grants, enables, pauses, expands permissions, changes budgets or alters
 * quiet hours. It only reports entry points and read-only summaries.
 *
 * Fish/model proposals are `pending-owner` records only. They cannot preview
 * for apply or confirm anything; apply rejects agent-marked calls and plans
 * whose preview originated from an agent source.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const SETUP_WIZARD_SCHEMA_VERSION = 1;
export const SETUP_WIZARD_PREVIEW_TTL_MS = 15 * 60 * 1000;
export const SETUP_WIZARD_MAX_FISH = 20;
export const SETUP_WIZARD_MAX_BINDINGS = 40;
export const SETUP_WIZARD_MAX_PREVIEWS = 30;
export const SETUP_WIZARD_MAX_PROPOSALS = 40;

const FISH_ID = /^fish_[a-f0-9]{16,32}$/;
const MAX_LABEL = 60;
const fail = (code, extra = {}) => ({ ok: false, code, ...extra });
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => structuredClone(value);
const cleanKey = (value) => (typeof value === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(value) ? value : null);
const cleanText = (value, max = 500) => (typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const planIdOf = (payload) => {
  const value = payload?.planId ?? payload?.previewId;
  return typeof value === 'string' && value ? value : null;
};
const channelKey = (workspaceId, sessionId) => `${workspaceId}|${sessionId ?? ''}`;

function cleanName(value) {
  if (value === null || value === '') return { ok: true, value: null };
  if (typeof value !== 'string') return fail('invalid-label');
  if (/[\u0000-\u001f\u007f]/.test(value)) return fail('invalid-label');
  const collapsed = value.replace(/\s+/g, ' ').trim();
  if (!collapsed) return { ok: true, value: null };
  if (Array.from(collapsed).length > MAX_LABEL) return fail('label-too-long');
  return { ok: true, value: collapsed };
}

function cleanScope(scope) {
  if (!isRecord(scope)) return null;
  const workspaceId = typeof scope.workspaceId === 'string' && scope.workspaceId ? scope.workspaceId.slice(0, 200) : '';
  const sessionId = typeof scope.sessionId === 'string' && scope.sessionId ? scope.sessionId.slice(0, 200) : '';
  if (!workspaceId && !sessionId) return null;
  return {
    workspaceId: workspaceId || null,
    sessionId: sessionId || null,
    contextAudience: scope.contextAudience === 'session' ? 'session' : 'owner',
  };
}

function sameScope(left, right) {
  if (!left || !right) return true;
  return (left.workspaceId ?? null) === (right.workspaceId ?? null)
    && (left.sessionId ?? null) === (right.sessionId ?? null);
}

function agentMarked(payload) {
  if (!isRecord(payload)) return false;
  const source = typeof payload.source === 'string' ? payload.source.toLowerCase() : '';
  const actor = typeof payload.actor === 'string' ? payload.actor.toLowerCase() : '';
  const origin = typeof payload.origin === 'string' ? payload.origin.toLowerCase() : '';
  return payload.agent === true || payload.fromAgent === true || payload.agentCall === true
    || ['agent', 'model', 'tool', 'fish'].includes(source)
    || ['agent', 'model', 'tool', 'fish'].includes(actor)
    || ['agent', 'model', 'tool', 'fish'].includes(origin);
}

function defaultState() {
  return {
    schemaVersion: SETUP_WIZARD_SCHEMA_VERSION,
    revision: 0,
    skippedAt: null,
    deferredAt: null,
    proposals: [],
    answers: null,
    updatedAt: null,
  };
}

function normalizeWizardState(raw) {
  if (!isRecord(raw) || raw.schemaVersion !== SETUP_WIZARD_SCHEMA_VERSION) return null;
  if (!Number.isInteger(raw.revision) || raw.revision < 0) return null;
  if (raw.skippedAt !== null && raw.skippedAt !== undefined && typeof raw.skippedAt !== 'string') return null;
  if (raw.deferredAt !== null && raw.deferredAt !== undefined && typeof raw.deferredAt !== 'string') return null;
  if (!Array.isArray(raw.proposals)) return null;
  if (raw.answers !== null && raw.answers !== undefined && !isRecord(raw.answers)) return null;
  if (raw.updatedAt !== null && raw.updatedAt !== undefined && typeof raw.updatedAt !== 'string') return null;
  const proposals = [];
  for (const proposal of raw.proposals) {
    if (!isRecord(proposal) || typeof proposal.proposalId !== 'string' || !proposal.proposalId) continue;
    if (!Array.isArray(proposal.items)) continue;
    if (typeof proposal.status !== 'string') continue;
    proposals.push(clone(proposal));
  }
  return {
    schemaVersion: SETUP_WIZARD_SCHEMA_VERSION,
    revision: raw.revision,
    skippedAt: raw.skippedAt ?? null,
    deferredAt: raw.deferredAt ?? null,
    proposals,
    answers: raw.answers ?? null,
    updatedAt: raw.updatedAt ?? null,
  };
}

function proposalView(proposal) {
  return {
    proposalId: proposal.proposalId,
    status: proposal.status,
    source: proposal.source ?? 'agent',
    items: clone(Array.isArray(proposal.items) ? proposal.items : []),
    rationale: typeof proposal.rationale === 'string' ? proposal.rationale : '',
    scope: proposal.scope ?? null,
    createdAt: proposal.createdAt ?? null,
    updatedAt: proposal.updatedAt ?? null,
    decidedAt: proposal.decidedAt ?? null,
    decision: proposal.decision ?? null,
    appliedPlanId: proposal.appliedPlanId ?? null,
    lastApply: proposal.lastApply ? clone(proposal.lastApply) : null,
    agentCannotConfirm: true,
    cannotApply: true,
  };
}

function proposalWritable(proposal) {
  return ['pending-owner', 'deferred'].includes(proposal.status);
}

function normalizeProposalItem(raw) {
  if (!isRecord(raw)) return fail('proposal-item-invalid');
  const kind = typeof raw.kind === 'string' ? raw.kind : '';
  if (kind === 'individual.create') {
    const name = cleanName(raw.name ?? raw.label ?? null);
    if (!name.ok) return name;
    const key = cleanKey(raw.key ?? raw.fishKey ?? raw.clientKey);
    return { ok: true, value: { kind, ...(key ? { key } : {}), label: name.value } };
  }
  if (kind === 'individual.rename') {
    const individualId = typeof raw.individualId === 'string' && raw.individualId ? raw.individualId : null;
    if (!individualId) return fail('proposal-item-invalid', { reason: 'individualId-required' });
    const name = cleanName(raw.name ?? raw.label ?? null);
    if (!name.ok) return name;
    return { ok: true, value: { kind, individualId, label: name.value } };
  }
  if (kind === 'channel.bind') {
    const target = isRecord(raw.target) ? raw.target : raw;
    const workspaceId = typeof target.workspaceId === 'string' ? target.workspaceId : '';
    const sessionId = typeof target.sessionId === 'string' ? target.sessionId : '';
    if (!workspaceId || !sessionId) return fail('proposal-item-invalid', { reason: 'target-required' });
    const fishKey = cleanKey(raw.fishKey ?? raw.key);
    const individualId = typeof raw.individualId === 'string' && raw.individualId ? raw.individualId : null;
    return { ok: true, value: { kind, workspaceId, sessionId, ...(fishKey ? { fishKey } : {}), ...(individualId ? { individualId } : {}) } };
  }
  if (kind === 'existing.keep') {
    return { ok: true, value: { kind, keepPersona: raw.keepPersona !== false, keepMemory: raw.keepMemory !== false } };
  }
  if (kind === 'capability.none' || kind === 'autonomy.none') return { ok: true, value: { kind: 'capability.none' } };
  return fail('proposal-item-unsupported', { kind: kind.slice(0, 40) });
}

/**
 * Normalize owner answers. Unknown fields are ignored; permission/budget/quiet
 * requests are never accepted as actions (Q5 stays explanation only).
 */
function normalizeAnswers(input) {
  const raw = isRecord(input) ? input : {};
  const existingRaw = isRecord(raw.existing) ? raw.existing : {};
  const reported = (value) => (value === true || value === 'yes' ? true : value === false || value === 'no' ? false : null);
  const existing = {
    keepPersona: existingRaw.keepPersona !== false,
    keepMemory: existingRaw.keepMemory !== false,
    reportedPersonaPlugin: reported(existingRaw.reportedPersonaPlugin ?? existingRaw.hasPersonaPlugin),
    reportedMemoryPlugin: reported(existingRaw.reportedMemoryPlugin ?? existingRaw.hasMemoryPlugin),
    note: cleanText(existingRaw.note, 200),
  };
  const autonomy = {
    expanded: false,
    requested: [],
    q5Touched: raw.autonomy?.touched === true,
  };
  if (raw.skipped === true || raw.skip === true || raw.skipQ1 === true) {
    return { ok: true, answers: { skipped: true, fishCount: null, fish: [], bindings: [], existing, autonomy } };
  }
  const rawCount = raw.fishCount ?? raw.q1?.count ?? null;
  let fishCount = null;
  if (rawCount !== null && rawCount !== undefined && rawCount !== '') {
    const count = Number(rawCount);
    if (!Number.isInteger(count) || count < 0) return fail('invalid-fish-count');
    if (count > SETUP_WIZARD_MAX_FISH) return fail('fish-count-too-large', { limit: SETUP_WIZARD_MAX_FISH });
    fishCount = count;
  }
  const rawFish = Array.isArray(raw.fish) ? raw.fish : (Array.isArray(raw.individuals) ? raw.individuals : null);
  let fishSource;
  if (rawFish) fishSource = rawFish.slice(0, SETUP_WIZARD_MAX_FISH);
  else if (fishCount !== null) fishSource = Array.from({ length: fishCount }, () => ({}));
  else fishSource = [];
  const fish = [];
  const keys = new Set();
  for (let index = 0; index < fishSource.length; index += 1) {
    const row = isRecord(fishSource[index]) ? fishSource[index] : {};
    const key = cleanKey(row.key ?? row.fishKey ?? row.clientKey ?? row.id) ?? `fish-${index + 1}`;
    if (keys.has(key)) return fail('fish-key-duplicate', { key });
    keys.add(key);
    const existingId = typeof row.existingId === 'string' && row.existingId
      ? row.existingId : (typeof row.individualId === 'string' && row.individualId ? row.individualId : null);
    if (existingId !== null && !FISH_ID.test(existingId)) return fail('invalid-fish-id');
    const nameProvided = Object.prototype.hasOwnProperty.call(row, 'name') || Object.prototype.hasOwnProperty.call(row, 'label');
    const name = cleanName(nameProvided ? (row.name ?? row.label ?? null) : null);
    if (!name.ok) return name;
    fish.push({ key, existingId, name: name.value, nameProvided });
  }
  const rawBindings = Array.isArray(raw.bindings) ? raw.bindings : (Array.isArray(raw.conversations) ? raw.conversations : []);
  const bindings = [];
  const targets = new Set();
  for (let index = 0; index < rawBindings.slice(0, SETUP_WIZARD_MAX_BINDINGS).length; index += 1) {
    const row = isRecord(rawBindings[index]) ? rawBindings[index] : {};
    const target = isRecord(row.target) ? row.target : row;
    const workspaceId = typeof target.workspaceId === 'string' ? target.workspaceId.trim() : '';
    const sessionId = typeof target.sessionId === 'string' ? target.sessionId.trim() : '';
    if (!workspaceId) return fail('binding-workspace-required');
    if (!sessionId) return fail('binding-session-required');
    const targetKey = channelKey(workspaceId, sessionId);
    if (targets.has(targetKey)) return fail('binding-target-duplicate', { workspaceId, sessionId });
    targets.add(targetKey);
    const fishRef = cleanKey(row.fishKey ?? row.key ?? row.fish);
    const existingId = typeof row.individualId === 'string' && row.individualId
      ? row.individualId : (typeof row.existingId === 'string' && row.existingId ? row.existingId : null);
    if (existingId !== null && !FISH_ID.test(existingId)) return fail('invalid-fish-id');
    if (!fishRef && !existingId) return fail('binding-fish-required');
    bindings.push({
      bindingId: `binding-${index + 1}`,
      fishKey: fishRef,
      existingId,
      workspaceId,
      sessionId,
      reassignConfirmed: row.reassignConfirmed === true,
    });
  }
  return { ok: true, answers: { skipped: false, fishCount, fish, bindings, existing, autonomy } };
}

function publicItem(item) {
  return {
    itemId: item.itemId,
    kind: item.kind,
    fishKey: item.fishKey ?? null,
    target: clone(item.target ?? null),
    before: clone(item.before ?? null),
    after: clone(item.after ?? null),
    effect: clone(item.effect ?? null),
    undo: clone(item.undo ?? null),
    warnings: [...(item.warnings ?? [])],
    noop: item.noop === true,
    changed: item.changed === true,
    conflict: item.conflict === true,
    requiresReassignConfirmation: item.requiresReassignConfirmation === true,
    description: clone(item.description ?? null),
  };
}

function publicResultItem(item) {
  return {
    ...publicItem(item),
    status: item.status ?? 'planned',
    fishId: item.result?.fishId ?? null,
    shortId: item.result?.shortId ?? null,
    applied: item.status === 'applied' || item.status === 'noop',
    error: item.error ?? null,
    reason: item.reason ?? null,
    result: item.result ? clone(item.result) : null,
  };
}

export function createSetupWizardService({
  dataRoot = null,
  now = () => Date.now(),
  consoleViews = null,
  individualConfig = null,
  authorizationCenter = null,
  autonomy = null,
  integration = null,
  fDiary = null,
  scopeBinding = null,
  ttlMs = SETUP_WIZARD_PREVIEW_TTL_MS,
  makeId = (prefix) => `${prefix}_${randomUUID().replace(/-/g, '')}`,
} = {}) {
  const statePath = typeof dataRoot === 'string' && dataRoot ? path.join(path.resolve(dataRoot), 'setup-wizard.json') : null;
  let queue = Promise.resolve();
  const previews = new Map();

  const nowMs = () => {
    const value = now();
    return value instanceof Date ? value.getTime() : Number(value);
  };
  const stamp = () => new Date(Number.isFinite(nowMs()) ? nowMs() : Date.now()).toISOString();

  function serialized(task) {
    const run = queue.then(task, task);
    queue = run.then(() => undefined, () => undefined);
    return run;
  }

  async function readWizardState() {
    if (!statePath) return { ok: false, code: 'wizard-state-unavailable', state: defaultState() };
    let text;
    try {
      text = await fs.readFile(statePath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, state: defaultState(), fresh: true };
      return { ok: false, code: 'wizard-state-unreadable', state: defaultState() };
    }
    try {
      const state = normalizeWizardState(JSON.parse(text));
      if (!state) return { ok: false, code: 'wizard-state-invalid', state: defaultState() };
      return { ok: true, state, fresh: false };
    } catch {
      return { ok: false, code: 'wizard-state-invalid', state: defaultState() };
    }
  }

  async function writeWizardState(state) {
    if (!statePath) return { ok: false, code: 'wizard-state-unavailable' };
    await fs.mkdir(path.dirname(statePath), { recursive: true });
    const temp = `${statePath}.${process.pid}.${nowMs()}.${Math.random().toString(16).slice(2)}.tmp`;
    try {
      await fs.writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
      await fs.rename(temp, statePath);
    } catch (error) {
      try { await fs.rm(temp, { force: true }); } catch { /* best effort */ }
      return { ok: false, code: 'wizard-state-write-failed', detail: error?.code ?? null };
    }
    return { ok: true };
  }

  async function mutateWizardState(mutator) {
    return await serialized(async () => {
      const read = await readWizardState();
      if (!read.ok) return read;
      const state = read.state;
      const outcome = await mutator(state);
      if (outcome && outcome.ok === false) return outcome;
      state.revision += 1;
      state.updatedAt = stamp();
      const written = await writeWizardState(state);
      if (!written.ok) return written;
      return { ok: true, state, outcome: outcome ?? null };
    });
  }

  function prunePreviews() {
    const at = nowMs();
    for (const [planId, plan] of previews) {
      if (plan.status === 'previewed' && at > plan.expiresAtUtcMs) {
        plan.status = 'expired';
        if (previews.size > SETUP_WIZARD_MAX_PREVIEWS) previews.delete(planId);
      }
    }
    while (previews.size > SETUP_WIZARD_MAX_PREVIEWS) {
      let oldest = null;
      for (const [planId, plan] of previews) {
        if (plan.status === 'previewed') continue;
        if (!oldest || plan.createdAtMs < oldest.createdAtMs) oldest = { planId, createdAtMs: plan.createdAtMs };
      }
      if (!oldest) break;
      previews.delete(oldest.planId);
    }
  }

  async function readDirectory() {
    if (typeof consoleViews?.catalog !== 'function') {
      return fail('console-service-unavailable', { capability: 'consoleViews' });
    }
    try {
      const cat = await consoleViews.catalog();
      if (!cat?.ok) return fail(cat?.code ?? 'directory-unavailable', { directory: cat ?? null });
      return {
        ok: true,
        directoryRevision: cat.directoryRevision,
        individuals: Array.isArray(cat.individuals) ? cat.individuals : (Array.isArray(cat.fish) ? cat.fish : []),
        channels: Array.isArray(cat.channels) ? cat.channels : [],
      };
    } catch {
      return fail('directory-unavailable');
    }
  }

  function operatorText() {
    return {
      scope: {
        installation: { zh: '安装范围是整个 DSH profile：插件和模块配置对这份配置生效。', en: 'Installation scope is the whole DSH profile: plugin and module configuration applies to this profile.' },
        binding: { zh: '个体绑定只决定某条对话（工作区/会话）显示哪条鱼、使用哪份个体配置；不改归属、不搬记录。', en: 'Individual binding only decides which fish a conversation (workspace/session) displays and which individual settings it uses; it never moves ownership or records.' },
      },
      q5: {
        defaultNoExpansion: true,
        note: {
          zh: '这一步只说明入口。本向导不会授权、启用、扩权、修改预算、改变静默或关闭任何东西；请到对应页面逐项确认。',
          en: 'This step only explains the entries. This wizard never grants, enables, expands permissions, changes budgets, alters quiet hours or stops anything; confirm each item on its own page.',
        },
        entries: [
          { id: 'permissions', tab: 'permissions' },
          { id: 'budget', tab: 'autonomy' },
          { id: 'quiet', tab: 'routine' },
          { id: 'stop', tab: 'life' },
          { id: 'diary', tab: 'diary' },
        ],
      },
    };
  }

  function trimmedCandidate(entry) {
    return {
      workspaceId: typeof entry?.workspaceId === 'string' ? entry.workspaceId : '',
      workspaceName: typeof entry?.workspaceName === 'string' ? entry.workspaceName : null,
      title: typeof entry?.title === 'string' ? entry.title : null,
      sessions: (Array.isArray(entry?.sessions) ? entry.sessions : []).slice(0, 200).map((session) => ({
        sessionId: typeof session?.sessionId === 'string' ? session.sessionId : '',
        sessionLabel: session?.sessionLabel ?? session?.label ?? null,
        sessionName: session?.sessionName ?? session?.displayName ?? null,
        availability: session?.availability ?? null,
        live: session?.live ?? null,
        selectable: session?.selectable !== false,
      })).filter((session) => session.sessionId),
    };
  }

  /**
   * Read-only aggregate for the five questions. Missing dependencies degrade
   * to capabilities=false / reason strings; nothing is written.
   */
  async function view(input = {}) {
    const scope = cleanScope(isRecord(input) ? (input.scope ?? input) : null);
    const stateRead = await readWizardState();
    const state = stateRead.state;
    const warnings = [];
    if (!stateRead.ok) warnings.push(stateRead.code);

    const directoryRead = await readDirectory();
    const directory = directoryRead.ok
      ? { ok: true, directoryRevision: directoryRead.directoryRevision }
      : { ok: false, code: directoryRead.code };
    const individuals = directoryRead.ok ? directoryRead.individuals.map((fish) => {
      const id = fish.individualId ?? fish.fishId ?? null;
      const tail = typeof id === 'string' ? id.slice(-6) : '';
      const channels = directoryRead.channels.filter((channel) => channel.individualId === id);
      return {
        individualId: id,
        fishId: id,
        label: fish.label ?? null,
        shortId: fish.shortId ?? (tail || null),
        workspaceId: fish.workspaceId ?? null,
        workspaceNameHint: fish.workspaceNameHint ?? null,
        status: fish.status === 'archived' ? 'archived' : 'active',
        viewCount: Number.isInteger(fish.viewCount) ? fish.viewCount : 0,
        channelCount: channels.length,
        activeChannelCount: channels.filter((channel) => channel.status === 'active').length,
      };
    }).filter((fish) => typeof fish.individualId === 'string' && fish.individualId) : [];
    const channels = directoryRead.ok ? directoryRead.channels.map((channel) => ({
      channelId: channel.channelId ?? null,
      channelKey: channelKey(channel.workspaceId, channel.sessionId),
      workspaceId: channel.workspaceId,
      sessionId: channel.sessionId ?? null,
      individualId: channel.individualId,
      label: channel.label ?? null,
      status: channel.status === 'active' ? 'active' : 'unbound',
      revision: Number.isInteger(channel.revision) ? channel.revision : 0,
      updatedAt: channel.updatedAt ?? null,
    })) : [];

    let candidates = null;
    let candidatesState;
    if (typeof scopeBinding?.listChoices === 'function') {
      try {
        const listed = await scopeBinding.listChoices();
        if (listed?.ok) {
          candidates = (Array.isArray(listed.candidates) ? listed.candidates : []).slice(0, 40).map(trimmedCandidate);
          candidatesState = { ok: true, revision: listed.revision ?? null };
        } else {
          candidatesState = { ok: false, code: listed?.code ?? listed?.failure?.code ?? 'candidates-unavailable' };
        }
      } catch {
        candidatesState = { ok: false, code: 'candidates-unavailable' };
      }
    } else {
      candidatesState = { ok: false, code: 'scope-binding-unavailable' };
    }

    let existingSetup = { available: false, reason: 'integration-unavailable', health: [], onboarding: null };
    if (typeof integration?.view === 'function' && scope) {
      try {
        const integrationView = await integration.view(scope);
        if (integrationView?.ok) {
          existingSetup = {
            available: true,
            health: (Array.isArray(integrationView.health) ? integrationView.health : []).slice(0, 20).map((entry) => ({
              id: entry.id ?? null, module: entry.module ?? null, ok: entry.ok === true,
              status: entry.status ?? 'unknown', code: entry.code ?? null,
            })),
            onboarding: integrationView.onboarding?.status ?? null,
          };
        } else {
          existingSetup = { available: false, reason: integrationView?.code ?? 'integration-unavailable', health: [], onboarding: null };
        }
      } catch {
        existingSetup = { available: false, reason: 'integration-view-failed', health: [], onboarding: null };
      }
    }

    let individualConfigInfo = { available: typeof individualConfig?.catalog === 'function', ok: false, configuredIndividuals: null, code: null };
    if (typeof individualConfig?.catalog === 'function') {
      try {
        const catalog = await individualConfig.catalog();
        if (catalog?.ok) {
          individualConfigInfo = {
            available: true, ok: true,
            configuredIndividuals: (Array.isArray(catalog.individuals) ? catalog.individuals : [])
              .filter((entry) => Boolean(entry?.expression?.preference) || entry?.paused === true).length,
            code: null,
          };
        } else {
          individualConfigInfo = { available: true, ok: false, configuredIndividuals: null, code: catalog?.code ?? 'individual-config-unavailable' };
        }
      } catch {
        individualConfigInfo = { available: true, ok: false, configuredIndividuals: null, code: 'individual-config-unavailable' };
      }
    }

    const activeIndividuals = individuals.filter((fish) => fish.status === 'active');
    let focusId = null;
    if (scope?.workspaceId && scope?.sessionId) {
      const bound = channels.find((channel) => channel.status === 'active'
        && channel.workspaceId === scope.workspaceId && (channel.sessionId ?? null) === scope.sessionId);
      if (bound) focusId = bound.individualId;
    }
    if (!focusId && activeIndividuals.length > 0) focusId = activeIndividuals[0].individualId;
    let permissions = {
      available: typeof authorizationCenter?.view === 'function',
      ok: false, targetIndividualId: focusId, rulesCount: null, pendingProposalCount: null,
      paused: { global: null, individual: null }, code: null,
    };
    if (typeof authorizationCenter?.view === 'function') {
      if (focusId) {
        try {
          const value = await authorizationCenter.view({ individualId: focusId });
          if (value?.ok) {
            permissions = {
              available: true, ok: true, targetIndividualId: focusId,
              rulesCount: Array.isArray(value.rules) ? value.rules.length : null,
              pendingProposalCount: Array.isArray(value.pendingProposals) ? value.pendingProposals.length
                : (Number.isInteger(value.pendingProposals) ? value.pendingProposals : null),
              paused: { global: value.pause?.global?.active === true, individual: value.pause?.individual?.active === true },
              code: null,
            };
          } else {
            permissions = {
              available: true, ok: false, targetIndividualId: focusId, rulesCount: null, pendingProposalCount: null,
              paused: { global: null, individual: null }, code: value?.code ?? 'authorization-unavailable',
            };
          }
        } catch {
          permissions = {
            available: true, ok: false, targetIndividualId: focusId, rulesCount: null, pendingProposalCount: null,
            paused: { global: null, individual: null }, code: 'authorization-view-failed',
          };
        }
      } else {
        permissions = { ...permissions, ok: true };
      }
    }

    let autonomyInfo = { available: false, ok: false, phase: null, reason: null, budget: null, code: null };
    if (typeof autonomy?.viewState === 'function') {
      try {
        const value = await autonomy.viewState(scope ?? null);
        if (value?.ok) {
          autonomyInfo = {
            available: true, ok: true, phase: value.phase ?? null, reason: value.reason ?? null,
            budget: value.budget ? {
              dayKey: value.budget.dayKey ?? null,
              calls: value.budget.calls ?? null,
              tokens: value.budget.tokens ?? null,
              costMicros: value.budget.costMicros ?? null,
              timeMs: value.budget.timeMs ?? null,
              limits: value.budget.limits ? clone(value.budget.limits) : null,
            } : null,
            code: null,
          };
        } else {
          autonomyInfo = { available: true, ok: false, phase: null, reason: null, budget: null, code: value?.code ?? 'autonomy-unavailable' };
        }
      } catch {
        autonomyInfo = { available: true, ok: false, phase: null, reason: null, budget: null, code: 'autonomy-view-failed' };
      }
    }

    const proposals = state.proposals.map(proposalView)
      .sort((left, right) => {
        const leftPending = proposalWritable(left) ? 0 : 1;
        const rightPending = proposalWritable(right) ? 0 : 1;
        if (leftPending !== rightPending) return leftPending - rightPending;
        return String(right.updatedAt ?? '').localeCompare(String(left.updatedAt ?? ''));
      })
      .slice(0, 30);

    const capabilities = {
      stateFile: { supported: Boolean(statePath), ok: stateRead.ok, code: stateRead.ok ? null : stateRead.code },
      consoleViews: typeof consoleViews?.catalog === 'function',
      createIndividual: typeof consoleViews?.createIndividualPreview === 'function' && typeof consoleViews?.createIndividualApply === 'function' && typeof consoleViews?.createIndividual === 'function',
      renameIndividual: typeof consoleViews?.setIndividualDisplay === 'function',
      bindChannel: typeof consoleViews?.bindChannelPreview === 'function' && typeof consoleViews?.bindChannelApply === 'function',
      unbindChannel: typeof consoleViews?.unbindChannel === 'function',
      individualLifecycle: typeof consoleViews?.applyIndividualLifecycle === 'function',
      individualConfig: individualConfigInfo.available,
      authorizationCenter: typeof authorizationCenter?.view === 'function',
      autonomy: typeof autonomy?.viewState === 'function',
      integration: typeof integration?.view === 'function',
      scopeBinding: typeof scopeBinding?.listChoices === 'function',
      fDiary: typeof fDiary?.view === 'function' || typeof fDiary?.summary === 'function',
    };
    return {
      ok: true,
      schemaVersion: SETUP_WIZARD_SCHEMA_VERSION,
      revision: state.revision,
      updatedAt: state.updatedAt ?? null,
      skippedAt: state.skippedAt ?? null,
      deferredAt: state.deferredAt ?? null,
      skipped: Boolean(state.skippedAt),
      deferred: Boolean(state.deferredAt),
      answers: state.answers ? clone(state.answers) : null,
      proposals,
      pendingProposalCount: state.proposals.filter((proposal) => proposalWritable(proposal)).length,
      directory,
      directoryRevision: directoryRead.ok ? directoryRead.directoryRevision : null,
      individuals,
      channels,
      candidates,
      candidatesState,
      existingSetup,
      individualConfig: individualConfigInfo,
      permissions,
      autonomy: autonomyInfo,
      fDiary: {
        ownerOnly: true,
        available: typeof fDiary?.view === 'function' || typeof fDiary?.summary === 'function',
        contentRead: false,
        note: {
          zh: 'F 的 owner 独享日记只在你本人（owner）范围读取时可见；会话里看不到是设计，不是丢失。鱼端不会得知这些记录的存在或数量。',
          en: 'F owner-only diary entries are visible only when read with your owner scope. Not seeing them in a session is by design, not data loss. Fish never learn that those entries exist or how many there are.',
        },
      },
      scope,
      capabilities,
      operator: operatorText(),
      warnings,
    };
  }

  function buildPlanItems(answers, directory) {
    const errors = [];
    const items = [];
    const notes = [];
    const conflicts = [];
    const warnings = [];
    const fishByKey = new Map();
    const individualById = new Map(directory.individuals.map((fish) => [fish.individualId, fish]));
    const activeFish = directory.individuals.filter((fish) => fish.status !== 'archived');
    const plannedNameCounts = new Map();
    const activeChannelByKey = new Map();
    for (const channel of directory.channels) {
      if (channel.status === 'active') activeChannelByKey.set(channelKey(channel.workspaceId, channel.sessionId), channel);
    }

    for (let index = 0; index < answers.fish.length; index += 1) {
      const row = answers.fish[index];
      if (row.existingId) {
        const fish = individualById.get(row.existingId);
        if (!fish) { errors.push({ code: 'fish-not-found', fishKey: row.key, individualId: row.existingId }); continue; }
        if (fish.status === 'archived') { errors.push({ code: 'individual-archived', fishKey: row.key, individualId: row.existingId }); continue; }
        fishByKey.set(row.key, { kind: 'existing', individualId: fish.individualId, label: fish.label ?? null });
        if (row.nameProvided && (row.name ?? null) !== (fish.label ?? null)) {
          items.push({
            itemId: `rename-${row.key}`,
            kind: 'individual.rename',
            fishKey: row.key,
            target: { individualId: fish.individualId, label: fish.label ?? null, shortId: fish.shortId ?? fish.individualId.slice(-6) },
            before: { label: fish.label ?? null },
            after: { label: row.name ?? null },
            effect: { changes: ['display-label'], dataMoved: false, authorizationGranted: false, audienceChanged: false, tasksChanged: false, autoInject: false },
            undo: {
              kind: 'rename-back', reversible: true,
              individualId: fish.individualId, previousLabel: fish.label ?? null,
              description: { zh: '撤销只把显示名改回本批之前的名字；个体 ID、归属和记录不变。', en: 'Undo only restores the previous display name; the individual id, ownership and records stay unchanged.' },
            },
            warnings: [],
            description: { zh: `把「${fish.label ?? '未命名'}」改名为「${row.name ?? '未命名'}」；不改归属。`, en: `Rename “${fish.label ?? 'unnamed'}” to “${row.name ?? 'unnamed'}”; ownership is unchanged.` },
          });
        } else {
          notes.push({ kind: 'no-change', message: { zh: '名字没有变化，不会写入。', en: 'The name did not change; nothing will be written.' } });
        }
        continue;
      }
      const label = row.name ?? null;
      const sameName = label === null ? [] : activeFish.filter((fish) => (fish.label ?? null) === label);
      const plannedBefore = label === null ? 0 : (plannedNameCounts.get(label) ?? 0);
      const sameNameCount = sameName.length + plannedBefore;
      if (label !== null) plannedNameCounts.set(label, plannedBefore + 1);
      const itemWarnings = sameNameCount > 0 ? ['duplicate-name-allowed-short-id-distinguishes'] : [];
      if (sameNameCount > 0) warnings.push({ kind: 'duplicate-name', fishKey: row.key, label, sameNameCount });
      fishByKey.set(row.key, { kind: 'new', itemId: `create-${row.key}`, label });
      items.push({
        itemId: `create-${row.key}`,
        kind: 'individual.create',
        fishKey: row.key,
        target: { label, unnamed: label === null },
        before: null,
        after: {
          label, status: 'active', unnamed: label === null,
          sameNameCount,
          sameNameShortIds: sameName.map((fish) => fish.shortId ?? fish.individualId.slice(-6)),
        },
        effect: {
          changes: ['individual-record'], createsActivity: false, grantsPermissions: false,
          authorizationGranted: false, audienceChanged: false, tasksChanged: false, autoInject: false,
          createsViews: false, bindsChannels: false,
        },
        undo: {
          kind: 'archive-individual', reversible: true,
          description: { zh: '撤销会归档本批新建的个体（保留数据，可恢复），不会删除任何记录。', en: 'Undo archives the individual created by this batch (data kept, recoverable); no record is deleted.' },
        },
        warnings: itemWarnings,
        description: label === null
          ? { zh: '新建一条未命名个体（之后可改名）。不会创建任务、授权、记忆或心跳。', en: 'Create an unnamed individual (renameable later). No task, grant, memory or heartbeat is created.' }
          : { zh: `新建个体「${label}」。不会创建任务、授权、记忆或心跳。`, en: `Create individual “${label}”. No task, grant, memory or heartbeat is created.` },
      });
    }

    for (const binding of answers.bindings) {
      let resolved = null;
      if (binding.existingId) {
        const fish = individualById.get(binding.existingId);
        if (!fish) { errors.push({ code: 'fish-not-found', bindingId: binding.bindingId, individualId: binding.existingId }); continue; }
        if (fish.status === 'archived') { errors.push({ code: 'individual-archived', bindingId: binding.bindingId, individualId: binding.existingId }); continue; }
        resolved = { kind: 'existing', individualId: fish.individualId, label: fish.label ?? null, shortId: fish.shortId ?? fish.individualId.slice(-6) };
      } else if (binding.fishKey) {
        resolved = fishByKey.get(binding.fishKey) ?? null;
        if (!resolved) { errors.push({ code: 'binding-fish-unknown', bindingId: binding.bindingId, fishKey: binding.fishKey }); continue; }
      }
      if (!resolved) { errors.push({ code: 'binding-fish-required', bindingId: binding.bindingId }); continue; }
      const key = channelKey(binding.workspaceId, binding.sessionId);
      const current = activeChannelByKey.get(key) ?? null;
      const currentOwnerId = current?.individualId ?? null;
      const currentRevision = Number.isInteger(current?.revision) ? current.revision : null;
      const targetExistingId = resolved.kind === 'existing' ? resolved.individualId : null;
      const sameOwner = currentOwnerId !== null && targetExistingId !== null && currentOwnerId === targetExistingId;
      const conflict = currentOwnerId !== null && !sameOwner;
      const noop = sameOwner;
      const fishLabel = resolved.kind === 'existing' ? resolved.label : resolved.label;
      const item = {
        itemId: `bind-${binding.bindingId}`,
        kind: 'channel.bind',
        bindingId: binding.bindingId,
        fishKey: resolved.kind === 'new' ? binding.fishKey ?? null : null,
        existingId: resolved.kind === 'existing' ? resolved.individualId : null,
        target: {
          workspaceId: binding.workspaceId, sessionId: binding.sessionId,
          fishRef: resolved.kind === 'existing' ? resolved.individualId : `new:${binding.fishKey}`,
          fishLabel: fishLabel ?? null,
          shortId: resolved.kind === 'existing' ? resolved.shortId : null,
        },
        before: { activeOwnerId: currentOwnerId, channelRevision: currentRevision, hadActiveChannel: currentOwnerId !== null },
        after: { activeOwnerId: resolved.kind === 'existing' ? resolved.individualId : `new:${binding.fishKey}`, status: 'active' },
        noop, conflict, requiresReassignConfirmation: conflict,
        effect: {
          changes: noop ? [] : ['channel-binding'], dataMoved: false, dataDeleted: false, tasksChanged: false,
          authorizationGranted: false, audienceChanged: false, autoInject: false, historyMoved: false,
        },
        undo: noop
          ? { kind: 'none', reversible: false, reason: 'no-change', description: { zh: '本项不会改变绑定，无需撤销。', en: 'This item changes no binding; nothing to undo.' } }
          : conflict
            ? {
              kind: 'restore-channel-binding', reversible: true, target: { workspaceId: binding.workspaceId, sessionId: binding.sessionId },
              previousIndividualId: currentOwnerId,
              description: { zh: `撤销只在绑定未被后续修改时把该对话恢复给原来的个体（${currentOwnerId}）；原个体已归档或绑定又改了就不能自动恢复。记录不会被搬迁或删除。`, en: `Undo restores this conversation to the previous individual (${currentOwnerId}) only while the binding is unchanged; if that individual was archived or the binding changed again it cannot be restored automatically. Records are never moved or deleted.` },
            }
            : {
              kind: 'unbind-channel', reversible: true, target: { workspaceId: binding.workspaceId, sessionId: binding.sessionId },
              description: { zh: '撤销只解除本批新建的这条绑定，保留记录与其他对话的绑定。', en: 'Undo only unbinds the binding created by this batch; records and other conversations stay as they are.' },
            },
        warnings: conflict ? ['channel-bound-to-other-individual-requires-confirmation'] : [],
        description: noop
          ? { zh: `这条对话本来就绑定到「${fishLabel ?? resolved.individualId}」，不会重复写入。`, en: `This conversation is already bound to “${fishLabel ?? resolved.individualId}”; nothing will be written again.` }
          : conflict
            ? { zh: `把对话 ${binding.workspaceId}/${binding.sessionId} 从原个体改绑到「${fishLabel ?? '新个体'}」；需要你再次明确确认改绑，只改显示与个体配置，不搬迁记录、不共享内容、不改授权或任务。`, en: `Reassign conversation ${binding.workspaceId}/${binding.sessionId} from its current individual to “${fishLabel ?? 'new individual'}”; this needs your explicit reassign confirmation. Only display and individual settings change; no records move, no content is shared, and no grant or task changes.` }
            : { zh: `把对话 ${binding.workspaceId}/${binding.sessionId} 绑定到「${fishLabel ?? '新个体'}」；只决定显示与个体配置，不搬迁记录、不共享内容、不改授权或任务。`, en: `Bind conversation ${binding.workspaceId}/${binding.sessionId} to “${fishLabel ?? 'new individual'}”; this only decides display and individual settings. No records move, no content is shared, and no grant or task changes.` },
      };
      if (noop) {
        item.before = { activeOwnerId: currentOwnerId, channelRevision: currentRevision, hadActiveChannel: true };
      }
      if (conflict) conflicts.push({
        itemId: item.itemId, bindingId: binding.bindingId,
        workspaceId: binding.workspaceId, sessionId: binding.sessionId,
        existingOwnerId: currentOwnerId,
        targetFishKey: resolved.kind === 'new' ? (binding.fishKey ?? null) : null,
        targetIndividualId: resolved.kind === 'existing' ? resolved.individualId : null,
      });
      items.push(item);
    }

    // Order writes so creations happen before renames and bindings can resolve
    // newly created ids. (Renames only touch existing fish; bindings follow.)
    const order = { 'individual.create': 0, 'individual.rename': 1, 'channel.bind': 2 };
    items.sort((left, right) => (order[left.kind] ?? 9) - (order[right.kind] ?? 9));
    const notesForSetup = {
      existingSetup: {
        keepPersona: answers.existing.keepPersona,
        keepMemory: answers.existing.keepMemory,
        reportedPersonaPlugin: answers.existing.reportedPersonaPlugin,
        reportedMemoryPlugin: answers.existing.reportedMemoryPlugin,
        appliesChanges: false,
        note: { zh: '默认保留已有的人设/记忆插件和设置；本向导不安装、不卸载、不覆盖、不改变主记忆库。', en: 'Existing persona/memory plugins and settings are kept by default; this wizard installs, uninstalls, overwrites and changes nothing about the primary memory store.' },
      },
      autonomy: {
        expanded: false, requested: [],
        note: { zh: '本向导不授权、不启用、不暂停、不修改预算、不改变静默、不关闭任何模块。', en: 'This wizard grants nothing, enables nothing, pauses nothing, changes no budget, alters no quiet hours and stops no module.' },
      },
    };
    return { ok: errors.length === 0, items, errors, notes, conflicts, warnings, notesForSetup };
  }

  function previewEnvelope(plan) {
    return {
      ok: true,
      previewId: plan.planId,
      planId: plan.planId,
      confirmationToken: plan.confirmationToken,
      expiresAtUtcMs: plan.expiresAtUtcMs,
      expiresAt: new Date(plan.expiresAtUtcMs).toISOString(),
      status: 'previewed',
      wrote: false,
      revision: plan.wizardRevision,
      directoryRevision: plan.directoryRevision,
      scope: plan.scope,
      source: plan.source,
      proposalId: plan.proposalId,
      appliesNothing: plan.items.filter((item) => !item.noop).length === 0,
      items: plan.items.map(publicItem),
      conflicts: clone(plan.conflicts),
      requiresReassignConfirmation: plan.conflicts.length > 0,
      warnings: clone(plan.warnings),
      notes: clone(plan.notes),
      notice: {
        zh: '预览不会写入。确认时需要 confirm:true、匹配的确认令牌、相同的目录修订；冲突改绑还需要 reassignConfirmed:true。',
        en: 'Preview writes nothing. Confirmation needs confirm:true, the matching confirmation token and the same directory revision; a conflicting reassignment also needs reassignConfirmed:true.',
      },
    };
  }

  async function preview(input = {}) {
    const rawAnswers = isRecord(input) ? input.answers : null;
    const normalized = normalizeAnswers(rawAnswers);
    if (!normalized.ok) return normalized;
    const answers = normalized.answers;
    const source = agentMarked({ source: input?.source, agent: input?.agent, origin: input?.origin }) ? (input?.source === 'model' ? 'model' : 'agent') : 'owner';
    const scope = cleanScope(input?.scope ?? input);
    let proposalId = null;
    if (typeof input?.proposalId === 'string' && input.proposalId) {
      const stateRead = await readWizardState();
      if (!stateRead.ok) return stateRead;
      const proposal = stateRead.state.proposals.find((entry) => entry.proposalId === input.proposalId);
      if (!proposal) return fail('proposal-not-found');
      if (!proposalWritable(proposal)) return fail('proposal-not-pending', { status: proposal.status });
      proposalId = proposal.proposalId;
    }
    if (answers.skipped) {
      return {
        ok: true, previewId: null, planId: null, confirmationToken: null, appliesNothing: true, skipped: true,
        wrote: false, items: [], conflicts: [], requiresReassignConfirmation: false, warnings: [],
        notice: { zh: '已跳过：不会创建或修改任何东西，也不会写入业务配置。', en: 'Skipped: nothing is created or changed, and no business configuration is written.' },
      };
    }
    const directoryRead = await readDirectory();
    if (!directoryRead.ok) return directoryRead;
    const before = await buildPlanItems(answers, directoryRead);
    if (!before.ok) return fail(before.errors[0].code, { errors: before.errors, wrote: false, previewId: null });
    const items = before.items;
    if (items.length === 0) {
      return {
        ok: true, previewId: null, planId: null, confirmationToken: null, appliesNothing: true, skipped: false,
        wrote: false, items: [], conflicts: [], requiresReassignConfirmation: false, warnings: before.warnings,
        notes: { ...before.notesForSetup, noChanges: true },
        notice: { zh: '没有需要写入的更改；确认前不会写入，也没有可确认的方案。', en: 'No changes to write; nothing is written before confirmation and there is no plan to confirm.' },
      };
    }
    prunePreviews();
    const stateRead = await readWizardState();
    // A corrupt wizard-state file must not block an in-memory preview. The
    // warning is surfaced by view(), and apply() reports stateWarning if the
    // answers still cannot be recorded; nothing is silently overwritten.
    const wizardRevision = stateRead.ok ? stateRead.state.revision : 0;
    const createdAtMs = nowMs();
    const planId = makeId('wizp');
    const plan = {
      planId,
      previewId: planId,
      confirmationToken: randomUUID().replace(/-/g, ''),
      createdAt: new Date(createdAtMs).toISOString(),
      createdAtMs,
      expiresAtMs: createdAtMs + ttlMs,
      expiresAtUtcMs: createdAtMs + ttlMs,
      status: 'previewed',
      source,
      scope,
      proposalId,
      wizardRevision,
      skippedAt: stateRead.ok ? stateRead.state.skippedAt : null,
      deferredAt: stateRead.ok ? stateRead.state.deferredAt : null,
      directoryRevision: directoryRead.directoryRevision,
      answers,
      items,
      conflicts: before.conflicts,
      warnings: before.warnings,
      notes: before.notesForSetup,
      result: null,
    };
    previews.set(planId, plan);
    return previewEnvelope(plan);
  }

  function validatePlanAgainstDirectory(plan, directory) {
    const individualById = new Map(directory.individuals.map((fish) => [fish.individualId, fish]));
    const activeChannelByKey = new Map();
    for (const channel of directory.channels) {
      if (channel.status === 'active') activeChannelByKey.set(channelKey(channel.workspaceId, channel.sessionId), channel);
    }
    const createItemIds = new Set(plan.items.filter((item) => item.kind === 'individual.create').map((item) => item.itemId));
    for (const item of plan.items) {
      if (item.kind === 'individual.rename') {
        const fish = individualById.get(item.target.individualId);
        if (!fish) return fail('fish-not-found', { itemId: item.itemId, requiresRepreview: true });
        if (fish.status === 'archived') return fail('individual-archived', { itemId: item.itemId, requiresRepreview: true });
        if ((fish.label ?? null) !== (item.before.label ?? null)) {
          return fail('preview-stale', { reason: 'rename-target-changed', itemId: item.itemId, requiresRepreview: true });
        }
      }
      if (item.kind === 'channel.bind') {
        if (item.existingId) {
          const fish = individualById.get(item.existingId);
          if (!fish) return fail('fish-not-found', { itemId: item.itemId, requiresRepreview: true });
          if (fish.status === 'archived') return fail('individual-archived', { itemId: item.itemId, requiresRepreview: true });
        } else if (item.fishKey) {
          const createItem = plan.items.find((entry) => entry.kind === 'individual.create' && entry.fishKey === item.fishKey);
          if (!createItem || !createItemIds.has(createItem.itemId)) {
            return fail('binding-fish-unknown', { itemId: item.itemId, requiresRepreview: true });
          }
        }
        const current = activeChannelByKey.get(channelKey(item.target.workspaceId, item.target.sessionId)) ?? null;
        const currentOwner = current?.individualId ?? null;
        if (currentOwner !== (item.before.activeOwnerId ?? null)) {
          return fail('preview-stale', { reason: 'binding-changed', itemId: item.itemId, requiresRepreview: true });
        }
      }
    }
    return { ok: true };
  }

  function operationId(plan, item, suffix) {
    const base = `wz${String(plan.planId).replace(/^wizp_/, '').slice(0, 20)}`;
    const part = `${item.itemId}-${suffix}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 56);
    return `${base}-${part}`.slice(0, 96);
  }

  async function persistAnswersUnlocked(answers, existingState = null) {
    if (!statePath || !answers) return { ok: true, skipped: true };
    const read = existingState ? { ok: true, state: existingState } : await readWizardState();
    if (!read.ok) return { ok: false, code: read.code };
    const state = read.state;
    state.answers = clone(answers);
    state.revision += 1;
    state.updatedAt = stamp();
    const written = await writeWizardState(state);
    if (!written.ok) return written;
    return { ok: true, revision: state.revision };
  }

  async function applyUnlocked(payload = {}, options = {}) {
    if (agentMarked(payload)) return fail('agent-cannot-apply', { reason: 'only-owner-can-confirm', wrote: false });
    if (payload.confirm !== true) return fail('confirmation-required', { wrote: false });
    const id = planIdOf(payload);
    if (!id) return fail('preview-not-found', { wrote: false });
    prunePreviews();
    const plan = previews.get(id);
    if (!plan) return fail('preview-not-found', { wrote: false });
    if (plan.source !== 'owner') return fail('agent-cannot-apply', { reason: 'preview-is-agent-source', wrote: false });
    if (typeof payload.confirmationToken !== 'string' || payload.confirmationToken !== plan.confirmationToken) {
      return fail('confirmation-token-invalid', { wrote: false });
    }
    if (plan.status === 'cancelled') return fail('preview-cancelled', { wrote: false });
    if (plan.status === 'expired') return fail('preview-expired', { wrote: false });
    if (['applied', 'partial', 'failed', 'undone', 'partially-undone', 'undo-blocked'].includes(plan.status)) {
      if (plan.result) return { ...clone(plan.result), idempotent: true };
      return fail('preview-not-available', { status: plan.status, wrote: false });
    }
    if (plan.status !== 'previewed') return fail('preview-not-available', { status: plan.status, wrote: false });
    if (nowMs() > plan.expiresAtUtcMs) { plan.status = 'expired'; return fail('preview-expired', { wrote: false }); }
    const expectedDirectory = [payload.expectedDirectoryRevision, payload.directoryRevision]
      .find((value) => Number.isInteger(value));
    if (Number.isInteger(expectedDirectory) && expectedDirectory !== plan.directoryRevision) {
      return fail('preview-stale', { reason: 'expected-directory-revision-mismatch', currentRevision: plan.directoryRevision, wrote: false, requiresRepreview: true });
    }
    if (Number.isInteger(payload.expectedRevision) && payload.expectedRevision !== plan.wizardRevision) {
      return fail('preview-stale', { reason: 'expected-wizard-revision-mismatch', currentRevision: plan.wizardRevision, wrote: false, requiresRepreview: true });
    }
    const wizardStateRead = await readWizardState();
    if (wizardStateRead.ok
      && ((wizardStateRead.state.skippedAt ?? null) !== (plan.skippedAt ?? null)
        || (wizardStateRead.state.deferredAt ?? null) !== (plan.deferredAt ?? null))) {
      return fail('preview-stale', { reason: 'wizard-state-changed', wrote: false, requiresRepreview: true });
    }
    const payloadScope = cleanScope(payload.scope ?? payload);
    if (plan.scope && payloadScope && !sameScope(plan.scope, payloadScope)) {
      return fail('preview-scope-changed', { wrote: false, requiresRepreview: true });
    }
    const directoryRead = await readDirectory();
    if (!directoryRead.ok) return { ...directoryRead, wrote: false };
    if (directoryRead.directoryRevision !== plan.directoryRevision) {
      return fail('preview-stale', { reason: 'directory-changed', currentRevision: directoryRead.directoryRevision, previewRevision: plan.directoryRevision, wrote: false, requiresRepreview: true });
    }
    const checked = validatePlanAgainstDirectory(plan, directoryRead);
    if (!checked.ok) return { ...checked, wrote: false };
    if (plan.conflicts.length > 0 && payload.reassignConfirmed !== true) {
      return fail('channel-conflict-requires-confirmation', { conflicts: clone(plan.conflicts), requiresReassignConfirmation: true, wrote: false });
    }
    if (typeof consoleViews?.inspectTarget === 'function') {
      for (const item of plan.items) {
        if (item.kind !== 'channel.bind' || item.noop) continue;
        let verified;
        try { verified = await consoleViews.inspectTarget({ target: { workspaceId: item.target.workspaceId, sessionId: item.target.sessionId } }); }
        catch { verified = fail('target-verification-unavailable'); }
        if (!verified?.ok) {
          return fail('target-invalid', { reason: verified?.reason ?? verified?.code ?? 'target-invalid', itemId: item.itemId, wrote: false, requiresRepreview: true });
        }
      }
    }

    plan.status = 'applying';
    let currentRevision = directoryRead.directoryRevision;
    const fishIdByKey = new Map();
    let appliedCount = 0;
    let firstError = null;
    const failure = (item, code, extra = {}) => {
      item.status = 'failed';
      item.changed = false;
      item.error = { code, ...(extra.reason ? { reason: extra.reason } : {}) };
      item.reason = extra.reason ?? null;
      if (!firstError) firstError = { code, ...(extra.reason ? { reason: extra.reason } : {}) };
    };

    for (const item of plan.items) {
      if (firstError) {
        item.status = 'skipped';
        item.reason = 'not-attempted-after-failure';
        continue;
      }
      if (item.noop) {
        item.status = 'noop';
        item.changed = false;
        item.result = { noop: true };
        if (item.existingId) fishIdByKey.set(`existing:${item.existingId}`, item.existingId);
        continue;
      }
      if (item.kind === 'individual.create') {
        const named = item.after.label !== null;
        if (named) {
          if (typeof consoleViews?.createIndividualPreview !== 'function' || typeof consoleViews?.createIndividualApply !== 'function') {
            failure(item, 'console-method-unavailable', { reason: 'createIndividualPreview/Apply' });
            continue;
          }
          let child;
          try { child = await consoleViews.createIndividualPreview({ label: item.after.label }); }
          catch { child = fail('create-preview-failed'); }
          if (!child?.ok) { failure(item, child?.code ?? 'create-preview-failed', { reason: child?.reason ?? null }); continue; }
          let created;
          try {
            created = await consoleViews.createIndividualApply({
              previewId: child.previewId, confirmationToken: child.confirmationToken, confirm: true,
              operationId: operationId(plan, item, 'create'),
            });
          } catch { created = fail('create-apply-failed'); }
          if (!created?.ok) { failure(item, created?.code ?? 'create-apply-failed', { reason: created?.reason ?? null }); continue; }
          const fish = created.individual ?? null;
          const fishId = fish?.individualId ?? fish?.fishId ?? null;
          if (!fishId) { failure(item, 'create-apply-failed', { reason: 'no-individual-returned' }); continue; }
          fishIdByKey.set(item.fishKey, fishId);
          item.status = 'applied';
          item.changed = created.changed !== false;
          item.result = {
            fishId, shortId: fish?.shortId ?? fishId.slice(-6), label: fish?.label ?? item.after.label,
            directoryRevision: created.directoryRevision ?? currentRevision,
          };
          if (Number.isInteger(created.directoryRevision)) currentRevision = created.directoryRevision;
          item.target = { ...item.target, fishId, shortId: item.result.shortId };
          item.after = { ...item.after, fishId, shortId: item.result.shortId };
          item.undo = { ...item.undo, individualId: fishId };
          appliedCount += 1;
        } else {
          if (typeof consoleViews?.createIndividual !== 'function') {
            failure(item, 'console-method-unavailable', { reason: 'createIndividual' });
            continue;
          }
          let created;
          try {
            created = await consoleViews.createIndividual({
              label: null, workspaceId: '', expectedDirectoryRevision: currentRevision,
              operationId: operationId(plan, item, 'create'),
            });
          } catch { created = fail('create-apply-failed'); }
          if (!created?.ok) { failure(item, created?.code ?? 'create-apply-failed', { reason: created?.reason ?? null }); continue; }
          const fish = created.individual ?? null;
          const fishId = fish?.individualId ?? fish?.fishId ?? null;
          if (!fishId) { failure(item, 'create-apply-failed', { reason: 'no-individual-returned' }); continue; }
          fishIdByKey.set(item.fishKey, fishId);
          item.status = 'applied';
          item.changed = created.changed !== false;
          item.result = {
            fishId, shortId: fish?.shortId ?? fishId.slice(-6), label: fish?.label ?? null,
            directoryRevision: created.directoryRevision ?? currentRevision,
          };
          if (Number.isInteger(created.directoryRevision)) currentRevision = created.directoryRevision;
          item.target = { ...item.target, fishId, shortId: item.result.shortId };
          item.after = { ...item.after, fishId, shortId: item.result.shortId };
          item.undo = { ...item.undo, individualId: fishId };
          appliedCount += 1;
        }
        continue;
      }
      if (item.kind === 'individual.rename') {
        if (typeof consoleViews?.setIndividualDisplay !== 'function') {
          failure(item, 'console-method-unavailable', { reason: 'setIndividualDisplay' });
          continue;
        }
        let changed;
        try {
          changed = await consoleViews.setIndividualDisplay({
            individualId: item.target.individualId, label: item.after.label ?? null,
            expectedDirectoryRevision: currentRevision, operationId: operationId(plan, item, 'rename'),
          });
        } catch { changed = fail('rename-failed'); }
        if (!changed?.ok) { failure(item, changed?.code ?? 'rename-failed', { reason: changed?.reason ?? null }); continue; }
        item.status = 'applied';
        item.changed = changed.changed !== false;
        item.result = {
          fishId: item.target.individualId, label: changed.individual?.label ?? item.after.label ?? null,
          directoryRevision: changed.directoryRevision ?? currentRevision,
        };
        if (Number.isInteger(changed.directoryRevision)) currentRevision = changed.directoryRevision;
        appliedCount += 1;
        continue;
      }
      if (item.kind === 'channel.bind') {
        let fishId = item.existingId ?? null;
        if (!fishId && item.fishKey) fishId = fishIdByKey.get(item.fishKey) ?? null;
        if (!fishId) { failure(item, 'fish-not-found', { reason: 'binding-fish-unresolved' }); continue; }
        if (typeof consoleViews?.bindChannelPreview !== 'function' || typeof consoleViews?.bindChannelApply !== 'function') {
          failure(item, 'console-method-unavailable', { reason: 'bindChannelPreview/Apply' });
          continue;
        }
        let child;
        try { child = await consoleViews.bindChannelPreview({ individualId: fishId, target: { workspaceId: item.target.workspaceId, sessionId: item.target.sessionId } }); }
        catch { child = fail('bind-preview-failed'); }
        if (!child?.ok) { failure(item, child?.code ?? 'bind-preview-failed', { reason: child?.reason ?? null }); continue; }
        const needsReassign = child.conflict === true || child.requiresReassignConfirmation === true;
        if (needsReassign && payload.reassignConfirmed !== true) {
          failure(item, 'channel-conflict-requires-confirmation', { reason: 'reassign-confirmation-required' });
          continue;
        }
        if (needsReassign !== item.conflict) {
          failure(item, 'preview-stale', { reason: 'binding-conflict-changed' });
          continue;
        }
        let bound;
        try {
          bound = await consoleViews.bindChannelApply({
            previewId: child.previewId,
            ...(needsReassign ? { reassignConfirmed: true } : {}),
            operationId: operationId(plan, item, 'bind'),
          });
        } catch { bound = fail('bind-apply-failed'); }
        if (!bound?.ok) { failure(item, bound?.code ?? 'bind-apply-failed', { reason: bound?.reason ?? null }); continue; }
        item.status = 'applied';
        item.changed = bound.changed !== false;
        item.result = {
          fishId,
          channelId: bound.channel?.channelId ?? null,
          channelRevision: Number.isInteger(bound.channel?.revision) ? bound.channel.revision : null,
          viewsUpdated: Number.isInteger(bound.viewsUpdated) ? bound.viewsUpdated : 0,
          directoryRevision: bound.directoryRevision ?? currentRevision,
        };
        if (Number.isInteger(bound.directoryRevision)) currentRevision = bound.directoryRevision;
        item.undo = bound.changed === false
          ? { kind: 'none', reversible: false, reason: 'no-change', description: { zh: '绑定未变化，无需撤销。', en: 'The binding did not change; there is nothing to undo.' } }
          : item.undo;
        appliedCount += 1;
        continue;
      }
      failure(item, 'wizard-item-unsupported', { reason: item.kind });
    }

    const failedItems = plan.items.filter((item) => item.status === 'failed' || item.status === 'skipped');
    const status = failedItems.length === 0 ? 'applied' : (appliedCount > 0 ? 'partial' : 'failed');
    let readback = { ok: false, code: 'readback-unavailable' };
    try {
      const after = await readDirectory();
      if (after.ok) {
        const relevantFishIds = new Set();
        const relevantTargets = new Map();
        for (const item of plan.items) {
          if (item.status !== 'applied' && item.status !== 'noop') continue;
          if (item.kind === 'individual.create' || item.kind === 'individual.rename') {
            const id = item.result?.fishId ?? item.undo?.individualId ?? item.target?.individualId ?? null;
            if (id) relevantFishIds.add(id);
          }
          if (item.kind === 'channel.bind') {
            relevantTargets.set(channelKey(item.target.workspaceId, item.target.sessionId), item);
          }
        }
        readback = {
          ok: true,
          directoryRevision: after.directoryRevision,
          individuals: after.individuals.filter((fish) => relevantFishIds.has(fish.individualId)).map((fish) => ({
            individualId: fish.individualId, label: fish.label ?? null, shortId: fish.shortId ?? fish.individualId.slice(-6),
            status: fish.status === 'archived' ? 'archived' : 'active',
          })),
          channels: after.channels.filter((channel) => relevantTargets.has(channelKey(channel.workspaceId, channel.sessionId))).map((channel) => ({
            workspaceId: channel.workspaceId, sessionId: channel.sessionId ?? null,
            individualId: channel.individualId, status: channel.status === 'active' ? 'active' : 'unbound',
            revision: Number.isInteger(channel.revision) ? channel.revision : 0,
          })),
        };
      } else {
        readback = { ok: false, code: after.code };
      }
    } catch {
      readback = { ok: false, code: 'readback-failed' };
    }

    plan.status = status;
    plan.appliedAt = stamp();
    plan.directoryRevisionAfter = readback.ok ? readback.directoryRevision : currentRevision;
    const result = {
      ok: status === 'applied',
      ...(status === 'applied' ? {} : { code: status === 'partial' ? 'wizard-apply-partial' : (firstError?.code ?? 'wizard-apply-failed') }),
      status,
      plansStatus: status,
      planId: plan.planId,
      previewId: plan.planId,
      applied: status === 'applied',
      changed: appliedCount > 0,
      appliedCount,
      failedCount: plan.items.filter((item) => item.status === 'failed').length,
      skippedCount: plan.items.filter((item) => item.status === 'skipped').length,
      idempotent: false,
      items: plan.items.map(publicResultItem),
      ...(firstError ? { error: firstError } : {}),
      readback,
      undo: {
        available: appliedCount > 0,
        ...(appliedCount > 0 ? { rpc: 'wizard.undo', payload: { undoPlanId: plan.planId, confirm: true } } : {}),
        note: { zh: '撤销只回退本批仍可逆的写入；之后被单独改过、改绑或删除的项会保留并说明原因。', en: 'Undo only reverts writes from this batch that are still reversible; items edited, rebound or deleted afterwards are kept and explained.' },
      },
      answers: clone(plan.answers),
      revision: plan.wizardRevision,
      directoryRevision: readback.ok ? readback.directoryRevision : currentRevision,
      notice: status === 'applied'
        ? { zh: '已确认并回读；只写入预览中列出的项目。', en: 'Confirmed and read back; only the previewed items were written.' }
        : { zh: '部分项目未完成，已如实列出每项状态；完成的项目可撤销，未完成项没有写入。', en: 'Some items did not complete; each item state is listed. Completed items can be undone; incomplete items were not written.' },
    };
    if (!options.skipAnswersSave && appliedCount > 0) {
      const saved = await persistAnswersUnlocked(plan.answers);
      if (!saved.ok) result.stateWarning = saved.code;
    }
    plan.result = clone(result);
    return result;
  }

  async function apply(payload = {}) {
    return await serialized(async () => await applyUnlocked(payload));
  }

  async function undoUnlocked(payload = {}) {
    if (agentMarked(payload)) return fail('agent-cannot-undo', { reason: 'only-owner-can-undo', wrote: false });
    if (payload.confirm !== true) return fail('confirmation-required', { wrote: false });
    // Undo accepts undoPlanId so the RPC preview-owner guard (which keys on
    // planId/previewId) cannot block undoing this batch after the owner
    // switched the foreground view. The service still revalidates everything.
    const id = planIdOf(payload) ?? (typeof payload.undoPlanId === 'string' && payload.undoPlanId ? payload.undoPlanId : null);
    if (!id) return fail('preview-not-found', { wrote: false });
    const plan = previews.get(id);
    if (!plan) return fail('preview-not-found', { wrote: false });
    if (plan.status === 'undone' || plan.status === 'partially-undone') {
      if (plan.undoResult) return { ...clone(plan.undoResult), idempotent: true };
      return fail('preview-not-undoable', { status: plan.status, wrote: false });
    }
    if (!['applied', 'partial'].includes(plan.status)) {
      return fail('preview-not-undoable', { status: plan.status, wrote: false });
    }
    const appliedItems = plan.items.filter((item) => (item.status === 'applied') && item.changed !== false);
    if (appliedItems.length === 0) return fail('nothing-to-undo', { wrote: false });
    const before = await readDirectory();
    if (!before.ok) return before;
    let currentRevision = before.directoryRevision;
    const results = [];

    for (const item of [...appliedItems].reverse()) {
      const directoryRead = await readDirectory();
      if (!directoryRead.ok) {
        results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: 'directory-unavailable' });
        continue;
      }
      currentRevision = directoryRead.directoryRevision;
      const individualById = new Map(directoryRead.individuals.map((fish) => [fish.individualId, fish]));
      const channelByKey = new Map();
      for (const channel of directoryRead.channels) channelByKey.set(channelKey(channel.workspaceId, channel.sessionId), channel);

      if (item.kind === 'individual.rename') {
        const fish = individualById.get(item.target.individualId);
        if (!fish) { results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: 'fish-missing' }); continue; }
        if (fish.status === 'archived') { results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: 'individual-archived' }); continue; }
        if ((fish.label ?? null) !== (item.after.label ?? null)) {
          results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: 'edited-after-apply' });
          continue;
        }
        let reverted;
        try {
          reverted = await consoleViews.setIndividualDisplay({
            individualId: fish.individualId, label: item.before.label ?? null,
            expectedDirectoryRevision: currentRevision, operationId: operationId(plan, item, 'undo'),
          });
        } catch { reverted = fail('rename-undo-failed'); }
        if (!reverted?.ok) { results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: reverted?.code ?? 'rename-undo-failed' }); continue; }
        if (Number.isInteger(reverted.directoryRevision)) currentRevision = reverted.directoryRevision;
        results.push({ itemId: item.itemId, kind: item.kind, undone: true, status: 'reverted', fishId: fish.individualId, label: item.before.label ?? null });
        continue;
      }

      if (item.kind === 'channel.bind') {
        const key = channelKey(item.target.workspaceId, item.target.sessionId);
        const channel = channelByKey.get(key) ?? null;
        if (!channel || channel.status !== 'active') {
          results.push({ itemId: item.itemId, kind: item.kind, undone: true, already: true, status: 'already-reverted', reason: 'channel-not-active' });
          continue;
        }
        if (channel.individualId !== (item.result?.fishId ?? null)) {
          results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: 'binding-changed-after-apply' });
          continue;
        }
        const expectedChannelRevision = item.result?.channelRevision ?? null;
        if (expectedChannelRevision !== null && channel.revision !== expectedChannelRevision) {
          results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: 'binding-changed-after-apply' });
          continue;
        }
        if (item.undo?.kind === 'restore-channel-binding') {
          const previousId = item.undo.previousIndividualId;
          const previousFish = previousId ? individualById.get(previousId) : null;
          if (!previousFish || previousFish.status === 'archived') {
            results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: 'previous-individual-unavailable' });
            continue;
          }
          let child;
          try { child = await consoleViews.bindChannelPreview({ individualId: previousId, target: { workspaceId: item.target.workspaceId, sessionId: item.target.sessionId } }); }
          catch { child = fail('bind-preview-failed'); }
          if (!child?.ok) { results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: child?.code ?? 'bind-preview-failed' }); continue; }
          let restored;
          try {
            restored = await consoleViews.bindChannelApply({
              previewId: child.previewId, reassignConfirmed: true, operationId: operationId(plan, item, 'undo'),
            });
          } catch { restored = fail('bind-undo-failed'); }
          if (!restored?.ok) { results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: restored?.code ?? 'bind-undo-failed' }); continue; }
          if (Number.isInteger(restored.directoryRevision)) currentRevision = restored.directoryRevision;
          results.push({ itemId: item.itemId, kind: item.kind, undone: true, status: 'restored', previousIndividualId: previousId, workspaceId: item.target.workspaceId, sessionId: item.target.sessionId });
          continue;
        }
        let unbound;
        try {
          unbound = await consoleViews.unbindChannel({
            target: { workspaceId: item.target.workspaceId, sessionId: item.target.sessionId },
            expectedDirectoryRevision: currentRevision, operationId: operationId(plan, item, 'undo'),
          });
        } catch { unbound = fail('unbind-failed'); }
        if (!unbound?.ok) { results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: unbound?.code ?? 'unbind-failed' }); continue; }
        if (Number.isInteger(unbound.directoryRevision)) currentRevision = unbound.directoryRevision;
        results.push({ itemId: item.itemId, kind: item.kind, undone: true, status: 'unbound', workspaceId: item.target.workspaceId, sessionId: item.target.sessionId });
        continue;
      }

      if (item.kind === 'individual.create') {
        const fishId = item.result?.fishId ?? item.undo?.individualId ?? null;
        const fish = fishId ? individualById.get(fishId) : null;
        if (!fish) {
          results.push({ itemId: item.itemId, kind: item.kind, undone: true, already: true, status: 'already-reverted', reason: 'fish-missing' });
          continue;
        }
        if (fish.status === 'archived') {
          results.push({ itemId: item.itemId, kind: item.kind, undone: true, already: true, status: 'already-reverted', reason: 'already-archived' });
          continue;
        }
        if ((fish.label ?? null) !== (item.result?.label ?? null)) {
          results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: 'edited-after-apply' });
          continue;
        }
        const activeChannels = directoryRead.channels.filter((channel) => channel.status === 'active' && channel.individualId === fishId);
        if (activeChannels.length > 0) {
          results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: 'channels-present-after-apply', channelKeys: activeChannels.map((channel) => channelKey(channel.workspaceId, channel.sessionId)) });
          continue;
        }
        if (typeof consoleViews?.applyIndividualLifecycle !== 'function') {
          results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: 'undo-primitive-unavailable' });
          continue;
        }
        let archived;
        try {
          archived = await consoleViews.applyIndividualLifecycle({
            action: 'archive', individualId: fish.individualId, confirm: true, actor: 'owner',
            expectedDirectoryRevision: currentRevision, operationId: operationId(plan, item, 'undo'),
          });
        } catch { archived = fail('archive-failed'); }
        if (!archived?.ok) { results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: archived?.code ?? 'archive-failed' }); continue; }
        if (Number.isInteger(archived.directoryRevision)) currentRevision = archived.directoryRevision;
        results.push({ itemId: item.itemId, kind: item.kind, undone: true, status: 'archived', fishId: fish.individualId, note: 'archived-keeps-data' });
        continue;
      }
      results.push({ itemId: item.itemId, kind: item.kind, undone: false, status: 'blocked', reason: 'not-undoable-kind' });
    }

    const undoneCount = results.filter((entry) => entry.undone === true).length;
    const blockedCount = results.filter((entry) => entry.undone !== true).length;
    const allDone = blockedCount === 0;
    if (allDone) plan.status = 'undone';
    else if (undoneCount > 0) plan.status = 'partially-undone';
    const undoResult = {
      ok: allDone || undoneCount > 0,
      ...(allDone || undoneCount > 0 ? {} : { code: 'undo-blocked' }),
      status: allDone ? 'undone' : (undoneCount > 0 ? 'partially-undone' : 'undo-blocked'),
      planId: plan.planId,
      undoneCount,
      blockedCount,
      items: results,
      idempotent: false,
      wrote: undoneCount > 0,
      notice: {
        zh: '撤销只处理本批仍可逆的项目；被后续编辑、改绑、依赖或删除保护的项目保留并列出原因。',
        en: 'Undo only touches items from this batch that are still reversible; items later edited, rebound, depended on or protected from deletion are kept with their reasons.',
      },
    };
    if (allDone || undoneCount > 0) plan.undoResult = clone(undoResult);
    return undoResult;
  }

  async function undo(payload = {}) {
    return await serialized(async () => await undoUnlocked(payload));
  }

  async function cancelPreview(payload = {}) {
    const id = planIdOf(payload);
    if (!id) return fail('preview-not-found');
    const plan = previews.get(id);
    if (!plan) return fail('preview-not-found');
    if (plan.status === 'cancelled') return { ok: true, cancelled: true, already: true, planId: id, applied: false, wrote: false };
    if (plan.status !== 'previewed') return fail('preview-not-cancellable', { status: plan.status, applied: plan.status === 'applied' });
    plan.status = 'cancelled';
    return {
      ok: true, cancelled: true, already: false, planId: id, previewId: id, applied: false, wrote: false,
      notice: { zh: '预览已取消，不会写入任何配置；需要时请重新生成预览。', en: 'Preview cancelled; nothing is written. Generate a new preview when needed.' },
    };
  }

  async function skip(input = {}) {
    const outcome = await mutateWizardState((state) => {
      state.skippedAt = stamp();
      state.deferredAt = null;
    });
    if (!outcome.ok) return outcome;
    return {
      ok: true, skipped: true, skippedAt: outcome.state.skippedAt, applied: false,
      appliedToBusiness: false, wroteBusiness: false, revision: outcome.state.revision,
      notice: { zh: '已跳过：没有创建或修改任何鱼、绑定、授权或预算。之后可以重新打开向导。', en: 'Skipped: no fish, binding, grant or budget was created or changed. You can reopen the wizard later.' },
      scope: cleanScope(input?.scope),
    };
  }

  async function defer(input = {}) {
    const outcome = await mutateWizardState((state) => {
      state.deferredAt = stamp();
    });
    if (!outcome.ok) return outcome;
    return {
      ok: true, deferred: true, deferredAt: outcome.state.deferredAt, applied: false,
      appliedToBusiness: false, wroteBusiness: false, revision: outcome.state.revision,
      notice: { zh: '已暂缓：没有写入任何配置，问题会保留；稍后可以从这里继续。', en: 'Deferred: no configuration was written and the questions are kept; you can continue here later.' },
      scope: cleanScope(input?.scope),
    };
  }

  async function reopen(input = {}) {
    const outcome = await mutateWizardState((state) => {
      state.skippedAt = null;
      state.deferredAt = null;
    });
    if (!outcome.ok) return outcome;
    const current = await view({ scope: input?.scope });
    return {
      ok: true, reopened: true, applied: false, appliedToBusiness: false, wroteBusiness: false,
      revision: outcome.state.revision, view: current,
      notice: { zh: '向导已重新打开：只读取当前状态，不初始化、不清空历史，也不会强制重配。', en: 'The wizard is open again: it only reads the current state, initialises nothing, clears no history and forces no reconfiguration.' },
    };
  }

  async function propose(payload = {}) {
    if (payload.source === 'owner') return fail('propose-source-not-allowed', { wrote: false });
    const sourceRaw = typeof payload.source === 'string' && payload.source ? payload.source.toLowerCase() : 'agent';
    if (!['agent', 'model', 'fish', 'tool'].includes(sourceRaw)) return fail('propose-source-not-allowed', { wrote: false });
    const source = sourceRaw === 'model' ? 'model' : 'agent';
    const rationale = cleanText(payload.rationale, 1000);
    if (!rationale) return fail('rationale-required', { wrote: false });
    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    if (rawItems.length === 0) return fail('proposal-items-required', { wrote: false });
    if (rawItems.length > 20) return fail('proposal-too-large', { limit: 20, wrote: false });
    const items = [];
    for (const raw of rawItems) {
      const normalized = normalizeProposalItem(raw);
      if (!normalized.ok) return { ...normalized, wrote: false };
      items.push(normalized.value);
    }
    const scope = cleanScope(payload.scope);
    return await serialized(async () => {
      const read = await readWizardState();
      if (!read.ok) return read;
      const state = read.state;
      const proposal = {
        proposalId: makeId('wizprop'),
        status: 'pending-owner',
        source,
        items,
        rationale,
        scope,
        createdAt: stamp(),
        updatedAt: stamp(),
        decidedAt: null,
        decision: null,
        agentCannotConfirm: true,
        cannotApply: true,
      };
      state.proposals.push(proposal);
      if (state.proposals.length > SETUP_WIZARD_MAX_PROPOSALS) {
        const pending = state.proposals.filter(proposalWritable);
        const decided = state.proposals.filter((entry) => !proposalWritable(entry))
          .sort((left, right) => String(right.updatedAt ?? '').localeCompare(String(left.updatedAt ?? '')));
        state.proposals = [...decided.slice(0, Math.max(0, SETUP_WIZARD_MAX_PROPOSALS - pending.length)), ...pending]
          .sort((left, right) => String(left.createdAt ?? '').localeCompare(String(right.createdAt ?? '')));
      }
      state.revision += 1;
      state.updatedAt = stamp();
      const written = await writeWizardState(state);
      if (!written.ok) return written;
      return {
        ok: true,
        proposal: proposalView(proposal),
        proposalId: proposal.proposalId,
        status: 'pending-owner',
        applied: false,
        wroteBusiness: false,
        wroteBusinessState: false,
        agentCannotConfirm: true,
        cannotApply: true,
        notice: { zh: '提案只等你确认，不会自动应用；你不能确认或写入，只能由负责人在界面里修改、重新预览、拒绝、暂缓或确认。', en: 'The proposal waits for the owner and never applies automatically; an agent cannot confirm or write. Only the owner can edit, re-preview, reject, defer or confirm it in the UI.' },
      };
    });
  }

  async function decideProposal(payload = {}) {
    if (agentMarked(payload) || (typeof payload.source === 'string' && payload.source && payload.source !== 'owner')) {
      return fail('agent-cannot-decide', { reason: 'only-owner-can-decide', wrote: false });
    }
    if (payload.confirm !== true) return fail('confirmation-required', { wrote: false });
    const action = payload.action;
    if (!['reject', 'defer', 'accept'].includes(action)) return fail('proposal-action-invalid', { wrote: false });
    const proposalId = typeof payload.proposalId === 'string' && payload.proposalId ? payload.proposalId : null;
    if (!proposalId) return fail('proposal-not-found', { wrote: false });
    return await serialized(async () => {
      const read = await readWizardState();
      if (!read.ok) return read;
      const state = read.state;
      const proposal = state.proposals.find((entry) => entry.proposalId === proposalId);
      if (!proposal) return fail('proposal-not-found', { wrote: false });
      if (!proposalWritable(proposal)) {
        if (action === 'reject' && proposal.status === 'rejected') {
          return { ok: true, proposalId, action, status: 'rejected', applied: false, wroteBusiness: false, idempotent: true, proposal: proposalView(proposal) };
        }
        if (action === 'defer' && proposal.status === 'deferred') {
          return { ok: true, proposalId, action, status: 'deferred', applied: false, wroteBusiness: false, idempotent: true, proposal: proposalView(proposal) };
        }
        if (action === 'accept' && proposal.status === 'accepted') {
          return { ok: true, proposalId, action, status: 'accepted', applied: true, wroteBusiness: false, idempotent: true, proposal: proposalView(proposal) };
        }
        return fail('proposal-not-pending', { status: proposal.status, wrote: false });
      }
      if (action === 'reject' || action === 'defer') {
        proposal.status = action === 'reject' ? 'rejected' : 'deferred';
        proposal.decision = action;
        proposal.updatedAt = stamp();
        if (action === 'reject') proposal.decidedAt = stamp();
        state.revision += 1;
        state.updatedAt = stamp();
        const written = await writeWizardState(state);
        if (!written.ok) return written;
        return {
          ok: true, proposalId, action, status: proposal.status, applied: false,
          wroteBusiness: false, wroteBusinessState: false,
          proposal: proposalView(proposal),
          notice: action === 'reject'
            ? { zh: '已拒绝：提案不会应用，任何鱼、绑定、授权或预算都没有变化。', en: 'Rejected: the proposal is not applied and no fish, binding, grant or budget changed.' }
            : { zh: '已暂缓：提案不会应用，等你想处理时再回来决定。', en: 'Deferred: the proposal is not applied; come back when you want to decide.' },
        };
      }
      // accept: requires a fresh preview that was created for this proposal.
      const previewId = planIdOf(payload);
      if (!previewId) return fail('preview-required', { reason: 'preview-before-accept', wrote: false });
      const plan = previews.get(previewId);
      if (!plan) return fail('preview-not-found', { wrote: false });
      if (plan.proposalId !== proposalId) return fail('proposal-preview-mismatch', { wrote: false });
      const applied = await applyUnlocked({
        ...payload, planId: previewId, confirm: true, source: 'owner', scope: plan.scope ?? payload.scope,
      }, { skipAnswersSave: true });
      if (!applied.ok) {
        if (applied.status === 'partial' || applied.status === 'failed') {
          proposal.lastApply = { status: applied.status, planId: previewId, code: applied.code ?? null, at: stamp() };
          proposal.updatedAt = stamp();
          state.revision += 1;
          state.updatedAt = stamp();
          await writeWizardState(state);
        }
        return applied;
      }
      const fresh = await readWizardState();
      if (!fresh.ok) return { ...applied, proposalId, proposalStatus: 'pending-owner', proposalWarning: fresh.code };
      const freshProposal = fresh.state.proposals.find((entry) => entry.proposalId === proposalId);
      if (freshProposal) {
        freshProposal.status = 'accepted';
        freshProposal.decision = 'accept';
        freshProposal.decidedAt = stamp();
        freshProposal.updatedAt = stamp();
        freshProposal.appliedPlanId = previewId;
        freshProposal.lastApply = { status: applied.status, planId: previewId, at: stamp() };
      }
      fresh.state.answers = clone(plan.answers);
      fresh.state.revision += 1;
      fresh.state.updatedAt = stamp();
      const written = await writeWizardState(fresh.state);
      if (!written.ok) return { ...applied, proposalId, proposalStatus: 'pending-owner', proposalWarning: written.code };
      return { ...applied, proposalId, proposalStatus: 'accepted', proposal: freshProposal ? proposalView(freshProposal) : null };
    });
  }

  function readOnlyPlans() {
    prunePreviews();
    return [...previews.values()].map((plan) => ({
      planId: plan.planId, status: plan.status, createdAt: plan.createdAt, expiresAtUtcMs: plan.expiresAtUtcMs,
      directoryRevision: plan.directoryRevision, itemCount: plan.items.length,
    }));
  }

  return {
    statePath,
    view,
    preview,
    apply,
    undo,
    cancelPreview,
    skip,
    defer,
    reopen,
    propose,
    decideProposal,
    /** Read-only helper for diagnostics/tests; never included in RPC views. */
    plans: readOnlyPlans,
  };
}

export const __internal = { normalizeAnswers, normalizeProposalItem, cleanScope, agentMarked };
