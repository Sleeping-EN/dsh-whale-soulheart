import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createGContactService } from '../src/host/g-contact-service.js';
import {
  createDshSessionNoticeAdapter, createGChannelRegistry, createLocalReminderCenterAdapter,
} from '../src/host/g-channel-adapters.js';

const T0 = Date.parse('2026-12-28T12:00:00Z'); // 20:00 Asia/Shanghai
const SCOPE = { workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner' };
const NATIVE_SCOPE = { ...SCOPE, hostWorkspaceId: 'dsh-ws-a' };
const TEMPLATE = { id: 'greet-1', text: '今天也来打个招呼。', label: 'user-template' };

function draft(overrides = {}) {
  return {
    timeZone: 'Asia/Shanghai', channel: 'local-reminder-center',
    sources: { greeting: true }, templates: [TEMPLATE],
    quiet: { mode: 'none', windows: [], exceptions: [] },
    limits: { daily: 10, weekly: 100, minIntervalMs: 0 },
    ...overrides,
  };
}

function modelPolicy(overrides = {}) {
  return draft({ model: { enabled: true, maxCallsPerDay: 20, timeoutMs: 2000 }, ...overrides });
}

function validDecision(decision, reasonCode, extra = {}) {
  return { schemaVersion: 1, decision, reasonCode, ...extra };
}

function scriptedRegistry(script, { readback = null, cancel = null } = {}) {
  const requests = [];
  let index = 0;
  return {
    requests,
    get sendCalls() { return index; },
    names: () => ['local-reminder-center'],
    async describe(name) {
      return {
        ok: true, name, available: name === 'local-reminder-center',
        semantics: {}, limitations: [], cost: { kind: 'none' },
      };
    },
    async describeAll() { return []; },
    async send(name, request) {
      requests.push(request);
      const item = script[Math.min(index, script.length - 1)];
      index += 1;
      const result = typeof item === 'function' ? await item(request) : item;
      return { channel: name, ...result };
    },
    readback: readback ?? (async () => ({ ok: false, code: 'readback-unavailable', unavailable: true })),
    cancel: cancel ?? (async () => ({ ok: false, code: 'cancel-unavailable', retracted: false })),
  };
}

function fakeNativeHost({ flush = true, followup = null, membership = true, archive = [] } = {}) {
  const messages = [];
  const calls = { followup: 0, flush: 0, membership: 0 };
  const header = { id: 'sess-a', delegationDepth: 0 };
  const session = { id: 'sess-a', header, deriveMessages: () => messages.slice() };
  const agent = {
    session,
    inbox: { nextTurn: [], nextStep: [], remove: () => true },
    followup(message) {
      calls.followup += 1;
      messages.push(message);
      if (followup) followup(message);
    },
  };
  const services = {
    workspaceRegistry: {
      resolveBySession(id) {
        calls.membership += 1;
        return membership && id === 'sess-a' ? { id: 'dsh-ws-a' } : undefined;
      },
      archivedSessionIds: archive,
    },
    sessionController: { resolveAgent: async () => ({ agent }) },
    sessionPersistence: { stat: async () => ({ found: true, header }) },
    agents: { get: () => agent },
    sessions: {
      get: () => session,
      async flush() { calls.flush += 1; return flush; },
    },
  };
  return { services, calls, messages, session, agent };
}

async function makeEnv(t, {
  scope = SCOPE, registry = null, decisionProvider = null, contentProvider = null,
  sourceAdapters = {}, maxAttempts = 2, onContactStopped = null, nowValue = T0,
} = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-g-contact-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const clock = { now: nowValue };
  let allow = true;
  let bindingRevision = 1;
  const baseRegistry = registry ?? createGChannelRegistry({});
  const sends = [];
  const wrapped = {
    ...baseRegistry,
    async send(name, request) {
      sends.push({ name, request });
      return await baseRegistry.send(name, request);
    },
  };
  const service = createGContactService({
    statePath: path.join(dir, 'g-contact.json'), now: () => clock.now,
    channelRegistry: wrapped, decisionProvider, contentProvider, sourceAdapters,
    verifyScope: async () => allow ? { ok: true, bindingRevision } : { ok: false, code: 'scope-denied' },
    describeScope: async () => ({ workspaceName: '工作区 A', sessionName: '会话 A' }),
    maxAttempts, onContactStopped,
  });
  return {
    dir, statePath: path.join(dir, 'g-contact.json'), clock, service, registry: wrapped,
    sends, setAllow(value) { allow = value; }, setBindingRevision(value) { bindingRevision = value; },
  };
}

async function enable(service, scope, overrides = {}, channel = 'local-reminder-center') {
  const policy = await service.previewPolicy(scope, draft({ ...overrides, channel }));
  assert.equal(policy.ok, true, JSON.stringify(policy));
  const applied = await service.applyPolicyPreview({
    previewId: policy.previewId, confirmationToken: policy.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  return applied;
}

async function waitFor(predicate, label = 'condition') {
  for (let i = 0; i < 200; i += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  throw new Error(`timed out waiting for ${label}`);
}

test('policy is off by default, preview exposes explicit scope/source/schedule/frequency/cost/stop, and legacy G state is untouched', async (t) => {
  const env = await makeEnv(t);
  const legacyPath = path.join(env.dir, 'g-proactive.json');
  await fsp.writeFile(legacyPath, JSON.stringify({ legacySentinel: 'keep-me' }, null, 2));
  const legacyBefore = await fsp.readFile(legacyPath, 'utf8');

  const before = await env.service.status(SCOPE);
  assert.equal(before.ok, true);
  assert.equal(before.phase, 'off');
  assert.equal(before.configured, false);
  const disabled = await env.service.runOpportunity(SCOPE, { opportunityId: 'off-1', source: 'greeting' });
  assert.equal(disabled.outcome, 'contact-disabled');
  assert.equal(disabled.candidate, null);

  const preview = await env.service.previewPolicy(SCOPE, draft());
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const p = preview.preview;
  assert.deepEqual({ workspaceId: p.target.workspaceId, sessionId: p.target.sessionId }, {
    workspaceId: SCOPE.workspaceId, sessionId: SCOPE.sessionId,
  });
  assert.equal(p.target.workspaceName, '工作区 A');
  assert.equal(p.target.sessionName, '会话 A');
  assert.equal(p.audience.context, 'owner');
  assert.equal(p.channel.name, 'local-reminder-center');
  assert.equal(p.channel.available, true);
  assert.equal(p.sources.greeting, true);
  assert.equal(p.schedule.timeZone, 'Asia/Shanghai');
  assert.equal(p.frequency.daily, 10);
  assert.equal(p.cost.modelEnabled, false);
  assert.equal(p.grants[0], 'local-reminder-center');
  assert.equal(p.oldGrantsMigrated, false);
  assert.ok(p.stop.pause && p.stop.temporaryPause && p.stop.stop && p.stop.restore);
  assert.ok(p.prerequisites.some((line) => line.includes('never sends')));
  assert.equal(p.channel.semantics.wakesAgent, false);
  assert.equal(p.channel.semantics.pageVisibleOnly, true);

  assert.equal((await env.service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: false,
  })).code, 'confirm-required');
  assert.equal((await env.service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: 'wrong', confirm: true,
  })).code, 'preview-token-mismatch');
  const applied = await env.service.applyPolicyPreview({
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true);
  assert.equal(applied.authorization.status, 'active');
  assert.equal(applied.policy.channel, 'local-reminder-center');
  assert.equal(await fsp.readFile(legacyPath, 'utf8'), legacyBefore, 'legacy local state must not be migrated or rewritten');
});

test('Q500/Q502 voluntary rest creates no candidate, no reminder and zero channel calls; the provider sees no channel access', async (t) => {
  let providerContext = null;
  let providerCalls = 0;
  const provider = {
    hiddenOutput: true,
    async decide(context) {
      providerCalls += 1;
      providerContext = context;
      return validDecision('rest', 'voluntary-rest');
    },
  };
  const env = await makeEnv(t, { decisionProvider: provider });
  await enable(env.service, SCOPE, modelPolicy());
  const result = await env.service.runOpportunity(SCOPE, { opportunityId: 'rest-1', source: 'greeting', trigger: 'test' });
  assert.equal(result.ok, true);
  assert.equal(result.outcome, 'voluntary-rest');
  assert.equal(result.sent, false);
  assert.equal(result.candidate, null);
  assert.equal(result.decision.decision, 'rest');
  assert.equal(env.sends.length, 0);
  const v = await env.service.view(SCOPE);
  assert.equal(v.candidates.length, 0);
  assert.equal(v.localReminders.length, 0);
  const stored = JSON.parse(await fsp.readFile(env.statePath, 'utf8'));
  assert.equal(stored.candidates.length, 0);
  assert.equal(stored.localReminders.length, 0);
  assert.equal(stored.decisions.at(-1).decision, 'rest');
  assert.equal(stored.decisions.at(-1).reasonClass, 'voluntary');
  assert.equal(providerContext.channel, undefined);
  assert.equal(providerContext.channelRegistry, undefined);
  assert.equal(providerContext.services, undefined);
  assert.equal('unanswered' in providerContext, false);
  assert.equal('replies' in providerContext, false);
  assert.equal(Object.prototype.hasOwnProperty.call(providerContext.candidate, 'content'), false);
  const repeated = await env.service.runOpportunity(SCOPE, { opportunityId: 'rest-1', source: 'greeting', trigger: 'test' });
  assert.equal(repeated.outcome, 'voluntary-rest');
  assert.equal(repeated.duplicateDecision, true);
  assert.equal(providerCalls, 1, 'a durable voluntary silence decision is not re-decided for the same opportunity');
  assert.equal(env.sends.length, 0);
});

test('Q502 blank/NO_REPLY/bracketed/fenced/malformed/extra-field decisions are invalid and never coerced', async (t) => {
  const invalidOutputs = [
    '', 'NO_REPLY', '（保持沉默）', '```json\n{"schemaVersion":1,"decision":"rest","reasonCode":"voluntary-rest"}\n```',
    '{}', { schemaVersion: 1, decision: 'rest', reasonCode: 'voluntary-rest', extra: true },
    { schemaVersion: 1, decision: 'rest' }, { schemaVersion: 1, decision: 'rest', reasonCode: 'configured-template' },
  ];
  let nextOutput = invalidOutputs[0];
  const provider = { hiddenOutput: true, async decide() { return nextOutput; } };
  const env = await makeEnv(t, { decisionProvider: provider });
  await enable(env.service, SCOPE, modelPolicy({ templates: [{ id: 'silent-ok', text: '今天听到你说沉默，我来问问你还好吗？', label: 'user-template' }] }));
  for (let index = 0; index < invalidOutputs.length; index += 1) {
    nextOutput = invalidOutputs[index];
    const result = await env.service.runOpportunity(SCOPE, { opportunityId: `invalid-${index}`, source: 'greeting' });
    assert.equal(result.outcome, 'invalid-decision', `case ${index}`);
    assert.equal(result.sent, false);
    assert.equal(result.candidate, null);
  }
  let v = await env.service.view(SCOPE);
  assert.equal(v.candidates.length, 0);
  assert.equal(v.localReminders.length, 0);
  assert.equal(env.sends.length, 0);
  assert.equal(v.decisions.every((entry) => entry.reasonClass === 'system' && entry.reasonCode === 'invalid-decision'), true);
  assert.equal(v.decisions.length, invalidOutputs.length);

  nextOutput = validDecision('contact', 'model-selected');
  const accepted = await env.service.runOpportunity(SCOPE, { opportunityId: 'silence-word', source: 'greeting' });
  assert.equal(accepted.outcome, 'contact-stored-local');
  v = await env.service.view(SCOPE);
  assert.equal(v.localReminders.length, 1);
  assert.equal(v.localReminders[0].content.includes('沉默'), true, 'normal prose containing 沉默 is not stripped');
});

test('hidden provider unavailable/error falls back to rules; invalid model output does not fall back; missing content is a system reason', async (t) => {
  const env = await makeEnv(t, { decisionProvider: null });
  await enable(env.service, SCOPE, modelPolicy());
  const first = await env.service.runOpportunity(SCOPE, { opportunityId: 'fallback-1', source: 'greeting' });
  assert.equal(first.outcome, 'contact-stored-local');
  assert.equal(first.decisionSource, 'rules');
  assert.equal(env.sends.length, 1);
  let v = await env.service.view(SCOPE);
  assert.ok(v.decisions.some((entry) => entry.reasonClass === 'system' && entry.reasonCode === 'model-unavailable'));
  assert.ok(v.decisions.some((entry) => entry.reasonClass === 'voluntary' && entry.decision === 'contact' && entry.decisionSource === 'rules'));

  let failMode = 'throw';
  const failingProvider = {
    hiddenOutput: true,
    async decide() {
      if (failMode === 'throw') throw new Error('model down');
      if (failMode === 'invalid') return 'NO_REPLY';
      return validDecision('contact', 'model-selected');
    },
  };
  const env2 = await makeEnv(t, { decisionProvider: failingProvider });
  await enable(env2.service, SCOPE, modelPolicy());
  const failed = await env2.service.runOpportunity(SCOPE, { opportunityId: 'err-1', source: 'greeting' });
  assert.equal(failed.outcome, 'contact-stored-local');
  assert.equal(failed.decisionSource, 'rules');
  v = await env2.service.view(SCOPE);
  assert.ok(v.decisions.some((entry) => entry.reasonClass === 'system' && entry.reasonCode === 'model-error'));
  failMode = 'invalid';
  const beforeInvalid = env2.sends.length;
  const invalid = await env2.service.runOpportunity(SCOPE, { opportunityId: 'err-2', source: 'greeting' });
  assert.equal(invalid.outcome, 'invalid-decision');
  assert.equal(env2.sends.length, beforeInvalid, 'invalid model output must not fall through to rules contact');

  const env3 = await makeEnv(t, { decisionProvider: null });
  await enable(env3.service, SCOPE, draft({ templates: [] }));
  const noContent = await env3.service.runOpportunity(SCOPE, { opportunityId: 'empty-1', source: 'greeting' });
  assert.equal(noContent.outcome, 'no-content-source');
  assert.equal(noContent.candidate, null);
  assert.equal(env3.sends.length, 0);
  v = await env3.service.view(SCOPE);
  assert.equal(v.decisions.at(-1).reasonClass, 'system');
  assert.equal(v.decisions.at(-1).reasonCode, 'no-content-source');
});

test('system constraints block before any model call/candidate and use distinct system reasons', async (t) => {
  let modelCalls = 0;
  const provider = {
    hiddenOutput: true,
    async decide() { modelCalls += 1; return validDecision('contact', 'model-selected'); },
  };
  const env = await makeEnv(t, { decisionProvider: provider });
  await enable(env.service, SCOPE, modelPolicy({ limits: { daily: 1, weekly: 100, minIntervalMs: 0 } }));
  const first = await env.service.runOpportunity(SCOPE, { opportunityId: 'cap-1', source: 'greeting' });
  assert.equal(first.outcome, 'contact-stored-local');
  assert.equal(modelCalls, 1);
  const second = await env.service.runOpportunity(SCOPE, { opportunityId: 'cap-2', source: 'greeting' });
  assert.equal(second.outcome, 'contact-blocked');
  assert.equal(second.reasonCode, 'daily-limit');
  assert.equal(second.reasonClass, 'system');
  assert.equal(modelCalls, 1, 'daily limit must block before invoking the hidden decision provider');
  assert.equal(env.sends.length, 1);
  assert.equal((await env.service.view(SCOPE)).candidates.length, 1);

  const quietEnv = await makeEnv(t, { decisionProvider: provider });
  await enable(quietEnv.service, SCOPE, modelPolicy({ quiet: { mode: 'absolute', windows: [{ start: '00:00', end: '00:00' }], exceptions: [] } }));
  const quiet = await quietEnv.service.runOpportunity(SCOPE, { opportunityId: 'quiet-1', source: 'greeting' });
  assert.equal(quiet.outcome, 'contact-blocked');
  assert.equal(quiet.reasonCode, 'quiet-absolute');
  assert.equal(modelCalls, 1);
  assert.equal(quietEnv.sends.length, 0);
  assert.equal((await quietEnv.service.view(SCOPE)).candidates.length, 0);
});

test('Q491 definite failures retry only within the bound; unknown is never retried blindly', async (t) => {
  const retryEnv = await makeEnv(t, {
    registry: scriptedRegistry([
      { status: 'failed', definitelyNotSent: true, reason: 'definite-failure' },
      { status: 'stored-local' },
    ]),
  });
  await enable(retryEnv.service, SCOPE, draft());
  const retried = await retryEnv.service.runOpportunity(SCOPE, { opportunityId: 'retry-1', source: 'greeting' });
  assert.equal(retried.outcome, 'contact-stored-local');
  assert.equal(retryEnv.sends.length, 2);
  let candidate = (await retryEnv.service.view(SCOPE)).candidates[0];
  assert.equal(candidate.attempts.length, 2);
  assert.equal(candidate.attempts[0].status, 'failed');
  assert.equal(candidate.attempts[1].status, 'stored-local');

  const failedEnv = await makeEnv(t, {
    registry: scriptedRegistry([{ status: 'failed', definitelyNotSent: true, reason: 'always-fails' }]),
  });
  await enable(failedEnv.service, SCOPE, draft());
  const failed = await failedEnv.service.runOpportunity(SCOPE, { opportunityId: 'retry-2', source: 'greeting' });
  assert.equal(failed.outcome, 'contact-failed');
  assert.equal(failedEnv.sends.length, 2, 'maxAttempts=2 is enforced');
  candidate = (await failedEnv.service.view(SCOPE)).candidates[0];
  assert.equal(candidate.status, 'failed');
  assert.equal(candidate.attempts.length, 2);

  const unknownEnv = await makeEnv(t, {
    registry: scriptedRegistry([{ status: 'unknown', reason: 'ambiguous', definitelyNotSent: false }, { status: 'stored-local' }]),
  });
  await enable(unknownEnv.service, SCOPE, draft());
  const unknown = await unknownEnv.service.runOpportunity(SCOPE, { opportunityId: 'unknown-1', source: 'greeting' });
  assert.equal(unknown.outcome, 'contact-unknown');
  assert.equal(unknownEnv.sends.length, 1, 'unknown result must not be retried');
  candidate = (await unknownEnv.service.view(SCOPE)).candidates[0];
  assert.equal(candidate.status, 'unknown');
  assert.equal(candidate.attempts.length, 1);

  const ambiguousFailEnv = await makeEnv(t, {
    registry: scriptedRegistry([{ status: 'failed', reason: 'failed-without-proof', definitelyNotSent: false }]),
  });
  await enable(ambiguousFailEnv.service, SCOPE, draft());
  const ambiguous = await ambiguousFailEnv.service.runOpportunity(SCOPE, { opportunityId: 'unknown-2', source: 'greeting' });
  assert.equal(ambiguous.outcome, 'contact-unknown');
  assert.equal(ambiguousFailEnv.sends.length, 1);
});

test('auth/binding invalidation before retry cancels the candidate and never calls the channel again', async (t) => {
  const env = await makeEnv(t, {
    registry: scriptedRegistry([
      async () => { env.setBindingRevision(2); return { status: 'failed', definitelyNotSent: true, reason: 'first-failure' }; },
      { status: 'stored-local' },
    ]),
  });
  await enable(env.service, SCOPE, draft());
  const result = await env.service.runOpportunity(SCOPE, { opportunityId: 'binding-1', source: 'greeting' });
  assert.equal(result.outcome, 'contact-blocked');
  assert.equal(result.reasonCode, 'binding-changed');
  assert.equal(env.sends.length, 1);
  const candidate = (await env.service.view(SCOPE)).candidates[0];
  assert.equal(candidate.status, 'cancelled');

  const authEnv = await makeEnv(t, {
    registry: scriptedRegistry([
      async () => { authEnv.setAllow(false); return { status: 'failed', definitelyNotSent: true, reason: 'first-failure' }; },
      { status: 'stored-local' },
    ]),
  });
  await enable(authEnv.service, SCOPE, draft());
  const result2 = await authEnv.service.runOpportunity(SCOPE, { opportunityId: 'scope-1', source: 'greeting' });
  assert.equal(result2.outcome, 'contact-blocked');
  assert.equal(result2.reasonCode, 'scope-denied');
  assert.equal(authEnv.sends.length, 1);
  authEnv.setAllow(true);
  assert.equal((await authEnv.service.view(SCOPE)).candidates[0].status, 'cancelled');
});

test('restart recovery turns an in-flight reservation into unknown and never resends', async (t) => {
  const env = await makeEnv(t, {
    registry: scriptedRegistry([{ status: 'stored-local' }]),
  });
  // Replace send with a gate after service creation; the persisted dispatching
  // attempt is what a Host crash leaves behind.
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const originalSend = env.registry.send;
  env.registry.send = async (name, request) => {
    env.sends.push({ name, request });
    await gate;
    return { channel: name, status: 'stored-local' };
  };
  await enable(env.service, SCOPE, draft());
  const pendingRun = env.service.runOpportunity(SCOPE, { opportunityId: 'crash-1', source: 'greeting' });
  await waitFor(() => env.sends.length === 1, 'dispatching send');
  const onDisk = JSON.parse(await fsp.readFile(env.statePath, 'utf8'));
  const candidateDisk = onDisk.candidates.find((candidate) => candidate.opportunityId === 'crash-1');
  assert.equal(candidateDisk.status, 'pending');
  assert.equal(candidateDisk.attempts[0].status, 'dispatching');
  env.service.dispose();
  const restarted = createGContactService({
    statePath: env.statePath, now: () => env.clock.now, channelRegistry: env.registry,
    verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
  });
  const restartedView = await restarted.view(SCOPE);
  assert.equal(restartedView.ok, true, JSON.stringify(restartedView));
  const recovered = restartedView.candidates.find((candidate) => candidate.opportunityId === 'crash-1');
  assert.equal(recovered.status, 'unknown');
  assert.equal(recovered.attempts[0].status, 'unknown');
  const duplicate = await restarted.runOpportunity(SCOPE, { opportunityId: 'crash-1', source: 'greeting' });
  assert.equal(duplicate.outcome, 'duplicate');
  assert.equal(env.sends.length, 1, 'restart must not auto-resend an unknown reservation');
  release();
  await pendingRun;
  restarted.dispose();
});

test('readback-first unknown can become inbox-accepted without another send', async (t) => {
  const host = fakeNativeHost({ flush: false });
  const native = createDshSessionNoticeAdapter({ services: host.services });
  const registry = createGChannelRegistry({ native });
  const env = await makeEnv(t, { scope: NATIVE_SCOPE, registry });
  await enable(env.service, NATIVE_SCOPE, draft({ channel: 'dsh-session-notice' }), 'dsh-session-notice');
  const sent = await env.service.runOpportunity(NATIVE_SCOPE, { opportunityId: 'readback-1', source: 'greeting' });
  assert.equal(sent.outcome, 'contact-unknown');
  assert.equal(host.calls.followup, 1);
  assert.equal(host.calls.flush, 1);
  assert.equal(env.sends.length, 1);
  const candidate = (await env.service.view(NATIVE_SCOPE)).candidates[0];
  assert.equal(candidate.status, 'unknown');
  const readback = await env.service.readbackCandidate(NATIVE_SCOPE, candidate.id);
  assert.equal(readback.ok, true);
  assert.equal(readback.changed, true);
  assert.equal(readback.candidate.status, 'delivered');
  assert.equal(host.calls.followup, 1, 'readback must not send again');
  assert.equal(env.sends.length, 1);
  const status = await env.service.status(NATIVE_SCOPE);
  assert.equal(status.counts.delivered, 1);
  assert.equal(status.lastDelivery.read, false);
  assert.equal(status.lastDelivery.execution, false);
  assert.equal(status.lastDelivery.assistantReply, false);
});

test('local storage and native inbox acceptance are distinct states', async (t) => {
  const host = fakeNativeHost({ flush: true });
  const native = createDshSessionNoticeAdapter({ services: host.services });
  const registry = createGChannelRegistry({ native });
  const localEnv = await makeEnv(t);
  await enable(localEnv.service, SCOPE, draft());
  const localResult = await localEnv.service.runOpportunity(SCOPE, { opportunityId: 'local-1', source: 'greeting' });
  assert.equal(localResult.outcome, 'contact-stored-local');
  const localCandidate = (await localEnv.service.view(SCOPE)).candidates[0];
  assert.equal(localCandidate.status, 'stored-local');
  assert.equal(localCandidate.receipt.kind, 'stored-local');

  const nativeEnv = await makeEnv(t, { scope: NATIVE_SCOPE, registry });
  await enable(nativeEnv.service, NATIVE_SCOPE, draft({ channel: 'dsh-session-notice' }), 'dsh-session-notice');
  const nativeResult = await nativeEnv.service.runOpportunity(NATIVE_SCOPE, { opportunityId: 'native-1', source: 'greeting' });
  assert.equal(nativeResult.outcome, 'contact-delivered');
  const nativeCandidate = (await nativeEnv.service.view(NATIVE_SCOPE)).candidates[0];
  assert.equal(nativeCandidate.status, 'delivered');
  assert.equal(nativeCandidate.receipt.kind, 'inbox-accepted');
  assert.equal(nativeCandidate.receipt.meaning, 'inbox-persisted');
  assert.equal(host.calls.followup, 1);
});

test('B/C/H/J source adapters support explicit preview/refusal and source invalidation before submit, without auto-scan', async (t) => {
  let valid = true;
  const calls = { preview: 0, verify: 0, reject: 0 };
  const adapter = {
    async preview({ ref }) {
      calls.preview += 1;
      return {
        ok: true, content: '梦到一片安静的海。', contentSource: 'source-content',
        contentLabel: 'simulated-dream', sourceRef: { kind: 'dream', id: ref.id }, sourceVersion: 'dream-v1',
        kind: 'simulated-dream', category: 'b-simulated-dream',
        labels: { simulated: true, isDream: true, contentIsReality: false },
      };
    },
    async verify() {
      calls.verify += 1;
      return valid ? { ok: true, status: 'valid', sourceVersion: 'dream-v1' }
        : { ok: false, status: 'deleted', code: 'source-deleted' };
    },
    async reject() { calls.reject += 1; return { ok: true }; },
  };
  const env = await makeEnv(t, { sourceAdapters: { 'b-simulated-dream': adapter } });
  await enable(env.service, SCOPE, draft({ sources: { bDreams: true }, templates: [TEMPLATE] }));
  const preview = await env.service.previewCandidate(SCOPE, { source: 'b-simulated-dream', sourceRef: { id: 'dream-1' } });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.candidate.source, 'b-simulated-dream');
  assert.equal(preview.preview.candidate.contentSource, 'source-content');
  assert.deepEqual(preview.preview.candidate.labels, { simulated: true, isDream: true, contentIsReality: false });
  assert.equal(preview.preview.candidate.content, '梦到一片安静的海。');
  assert.equal(calls.preview, 1, 'preview must be explicit, not a scan');
  assert.equal((await env.service.view(SCOPE)).candidates.length, 0);
  const rejected = await env.service.rejectCandidatePreview(SCOPE, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(rejected.ok, true);
  assert.equal(rejected.rejected, true);
  assert.equal(calls.reject, 1);
  assert.equal(env.sends.length, 0);

  const second = await env.service.previewCandidate(SCOPE, { source: 'b-simulated-dream', sourceRef: { id: 'dream-2' } });
  valid = false;
  const submitted = await env.service.submitCandidate(SCOPE, {
    previewId: second.previewId, confirmationToken: second.confirmationToken, confirm: true,
  });
  assert.equal(submitted.ok, true);
  assert.equal(submitted.outcome, 'contact-blocked');
  assert.equal(submitted.reasonCode, 'source-deleted');
  assert.equal(submitted.candidate, null);
  assert.equal(env.sends.length, 0);
  assert.equal((await env.service.view(SCOPE)).candidates.length, 0);
  assert.equal(valid, false);
  const status = await env.service.status(SCOPE);
  assert.equal(status.lastDecision.reasonClass, 'system');
  assert.equal(status.lastDecision.reasonCode, 'source-deleted');

  const sourceOff = await makeEnv(t, { sourceAdapters: { 'b-simulated-dream': adapter } });
  await enable(sourceOff.service, SCOPE, draft());
  const denied = await sourceOff.service.previewCandidate(SCOPE, { source: 'b-simulated-dream', sourceRef: { id: 'dream-3' } });
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'source-disabled');
  assert.equal(calls.preview, 2, 'a disabled explicit source is rejected before adapter preview');
});

test('Q492/Q499 phrase and form controls: pause expiry, stop, local-only and no old grant restoration', async (t) => {
  const stopped = [];
  const env = await makeEnv(t, { onContactStopped: async (scope, info) => { stopped.push({ scope, info }); } });
  await enable(env.service, SCOPE, draft());
  const phrasePreview = await env.service.previewContactControl(SCOPE, { text: '今晚别主动找我' });
  assert.equal(phrasePreview.ok, true, JSON.stringify(phrasePreview));
  const formPreview = await env.service.previewContactControl(SCOPE, {
    form: { action: 'temporary-pause', until: 'next-local-day', timeZone: 'Asia/Shanghai' },
  });
  assert.equal(formPreview.ok, true);
  assert.deepEqual(formPreview.action, phrasePreview.action);
  const pause = phrasePreview.action;
  assert.equal(pause.expiresAtUtcMs, Date.parse('2026-12-28T16:00:00Z'));
  assert.equal(pause.expiresAtLocal, '2026-12-29T00:00');
  const applied = await env.service.applyContactControl(SCOPE, {
    previewId: phrasePreview.previewId, confirmationToken: phrasePreview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.changed, true);
  assert.equal(applied.phase, 'active');
  assert.equal((await env.service.status(SCOPE)).temporaryPause.active, true);
  const blocked = await env.service.runOpportunity(SCOPE, { opportunityId: 'paused-1', source: 'greeting' });
  assert.equal(blocked.outcome, 'contact-blocked');
  assert.equal(blocked.reasonCode, 'temporary-pause');
  assert.equal(env.sends.length, 0);
  env.clock.now = pause.expiresAtUtcMs + 1;
  const afterExpiry = await env.service.runOpportunity(SCOPE, { opportunityId: 'expired-1', source: 'greeting' });
  assert.equal(afterExpiry.outcome, 'contact-stored-local');
  assert.equal(env.sends.length, 1);

  const stopPreview = await env.service.previewContactControl(SCOPE, { text: '停止联系，保留学习和心跳' });
  assert.equal(stopPreview.ok, true);
  assert.equal(stopPreview.preview.change.keepsLearningAndHeartbeat, true);
  assert.equal(stopPreview.preview.change.oldAuthorizationRestored, false);
  const stopApplied = await env.service.applyContactControl(SCOPE, {
    previewId: stopPreview.previewId, confirmationToken: stopPreview.confirmationToken, confirm: true,
  });
  assert.equal(stopApplied.ok, true);
  assert.equal(stopApplied.phase, 'stopped');
  assert.equal(stopped.length, 1);
  assert.equal(stopped[0].info.reason, 'contact-stop-keep-learning-heartbeat');
  assert.equal((await env.service.view(SCOPE)).localReminders.length, 0, 'stopping contact hides old local reminders');
  const afterStop = await env.service.runOpportunity(SCOPE, { opportunityId: 'stopped-1', source: 'greeting' });
  assert.equal(afterStop.outcome, 'contact-blocked');
  assert.equal(afterStop.reasonCode, 'contact-stopped');
  assert.equal(env.sends.length, 1, 'a stopped contact never sends');
  const restorePreview = await env.service.previewContactControl(SCOPE, { text: '恢复之前的联系设置' });
  assert.equal(restorePreview.ok, true);
  const restoreApplied = await env.service.applyContactControl(SCOPE, {
    previewId: restorePreview.previewId, confirmationToken: restorePreview.confirmationToken, confirm: true,
  });
  assert.equal(restoreApplied.ok, true);
  assert.equal(restoreApplied.phase, 'stopped', 'restore-settings must not restore G authorization');
  assert.equal(restoreApplied.changed, false, 'unchanged settings only while stopped');

  const localEnv = await makeEnv(t);
  await enable(localEnv.service, SCOPE, draft());
  const pausePreview = await localEnv.service.previewContactControl(SCOPE, { form: { action: 'local-only' } });
  assert.equal(pausePreview.ok, true);
  assert.equal(pausePreview.action.effects.nativeEnabled, false);
});

test('local-only disables a native policy while local reminders remain, and cannot restore the old channel grant', async (t) => {
  const host = fakeNativeHost({ flush: true });
  const native = createDshSessionNoticeAdapter({ services: host.services });
  const registry = createGChannelRegistry({ native });
  const env = await makeEnv(t, { scope: NATIVE_SCOPE, registry });
  await enable(env.service, NATIVE_SCOPE, draft({ channel: 'dsh-session-notice' }), 'dsh-session-notice');
  const first = await env.service.runOpportunity(NATIVE_SCOPE, { opportunityId: 'n-1', source: 'greeting' });
  assert.equal(first.outcome, 'contact-delivered');
  assert.equal(host.calls.followup, 1);
  const preview = await env.service.previewContactControl(NATIVE_SCOPE, { text: '只留本地提醒' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.change.channel.from, 'dsh-session-notice');
  assert.equal(preview.preview.change.channel.to, 'local-reminder-center');
  const applied = await env.service.applyContactControl(NATIVE_SCOPE, {
    previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true);
  assert.equal(applied.channel, 'local-reminder-center');
  assert.equal(applied.phase, 'active');
  assert.equal(host.calls.followup, 1);
  const second = await env.service.runOpportunity(NATIVE_SCOPE, { opportunityId: 'n-2', source: 'greeting' });
  assert.equal(second.outcome, 'contact-stored-local');
  assert.equal(host.calls.followup, 1, 'native must not be used after local-only');
  assert.equal(env.sends.at(-1).name, 'local-reminder-center');
  const restore = await env.service.previewContactControl(NATIVE_SCOPE, { text: '恢复之前的联系设置' });
  assert.equal(restore.ok, true);
  assert.equal(restore.action.effects.restoreChannelGrants, false);
  const restored = await env.service.applyContactControl(NATIVE_SCOPE, {
    previewId: restore.previewId, confirmationToken: restore.confirmationToken, confirm: true,
  });
  assert.equal(restored.ok, true);
  assert.equal(restored.channel, 'local-reminder-center', 'restore settings must not restore native channel grant');
  assert.equal((await env.service.view(NATIVE_SCOPE)).policy.channel, 'local-reminder-center');
});

test('restore-settings changes only safe settings, preserves current authorization status and leaves sources/model grants untouched', async (t) => {
  const env = await makeEnv(t);
  await enable(env.service, SCOPE, draft({
    limits: { daily: 5, weekly: 100, minIntervalMs: 0 },
    templates: [{ id: 'a', text: '旧设置问候。', label: 'user-template' }],
  }));
  const stop = await env.service.previewContactControl(SCOPE, { text: '停止联系，保留学习和心跳' });
  await env.service.applyContactControl(SCOPE, {
    previewId: stop.previewId, confirmationToken: stop.confirmationToken, confirm: true,
  });
  // Fresh policy while stopped: this is a new explicit authorization, not a restore.
  await enable(env.service, SCOPE, draft({
    limits: { daily: 9, weekly: 100, minIntervalMs: 0 },
    templates: [{ id: 'b', text: '新设置问候。', label: 'user-template' }],
    sources: { greeting: false },
  }));
  assert.equal((await env.service.status(SCOPE)).phase, 'active');
  const restorePreview = await env.service.previewContactControl(SCOPE, { text: '恢复之前的联系设置' });
  assert.equal(restorePreview.ok, true, JSON.stringify(restorePreview));
  const diff = restorePreview.preview.settingsDiff;
  assert.ok(diff.some((item) => item.field === 'limits'));
  assert.ok(diff.some((item) => item.field === 'templates'));
  const restored = await env.service.applyContactControl(SCOPE, {
    previewId: restorePreview.previewId, confirmationToken: restorePreview.confirmationToken, confirm: true,
  });
  assert.equal(restored.ok, true, JSON.stringify(restored));
  const policy = (await env.service.view(SCOPE)).policy;
  assert.equal(policy.limits.daily, 5);
  assert.equal(policy.templates[0].id, 'a');
  assert.equal(policy.sources.greeting, false, 'source toggles are not restored as a grant');
  assert.equal(policy.authorization.status, 'active', 'current authorization status is preserved, not restored');
  assert.equal(restored.channel, 'local-reminder-center');
  const restoreAgain = await env.service.previewContactControl(SCOPE, { text: '恢复之前的联系设置' });
  assert.equal(restoreAgain.ok, true);
  assert.equal(restoreAgain.preview.settingsDiff.length > 0, true, 'restore remains an explicit previewable toggle');
});

test('pause and resume are explicit, and stopping during an in-flight send does not wait for the adapter and redacts unsent content', async (t) => {
  const pausedEnv = await makeEnv(t);
  await enable(pausedEnv.service, SCOPE, draft());
  const p = await pausedEnv.service.pause(SCOPE, { confirm: true });
  assert.equal(p.ok, true);
  assert.equal(p.phase, 'paused');
  const blocked = await pausedEnv.service.runOpportunity(SCOPE, { opportunityId: 'paused-2', source: 'greeting' });
  assert.equal(blocked.outcome, 'contact-blocked');
  assert.equal(blocked.reasonCode, 'contact-paused');
  const r = await pausedEnv.service.resume(SCOPE, { confirm: true });
  assert.equal(r.ok, true);
  assert.equal(r.phase, 'active');

  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let sendStarted = false;
  const env = await makeEnv(t, {
    registry: {
      names: () => ['local-reminder-center'],
      async describe(name) { return { ok: true, name, available: true, semantics: {}, limitations: [], cost: { kind: 'none' } }; },
      async describeAll() { return []; },
      async send(name) {
        sendStarted = true;
        await gate;
        return { channel: name, status: 'failed', definitelyNotSent: true, reason: 'late-definite' };
      },
      async readback() { return { ok: false, code: 'readback-unavailable', unavailable: true }; },
      async cancel() { return { ok: false, code: 'cancel-unavailable', retracted: false }; },
    },
  });
  await enable(env.service, SCOPE, draft());
  const running = env.service.runOpportunity(SCOPE, { opportunityId: 'inflight-1', source: 'greeting' });
  await waitFor(() => sendStarted, 'in-flight send');
  const stopPreview = await env.service.previewContactControl(SCOPE, { text: '停止联系，保留学习和心跳' });
  const stopApplied = await env.service.applyContactControl(SCOPE, {
    previewId: stopPreview.previewId, confirmationToken: stopPreview.confirmationToken, confirm: true,
  });
  assert.equal(stopApplied.ok, true, 'stop must complete without waiting for the hung adapter');
  const during = await env.service.view(SCOPE);
  assert.equal(during.candidates[0].status, 'pending', 'the already-dispatched attempt is not falsely cancelled');
  release();
  const finished = await running;
  assert.equal(finished.outcome, 'contact-blocked');
  const after = (await env.service.view(SCOPE)).candidates[0];
  assert.equal(after.status, 'cancelled');
  assert.equal(after.contentRedacted, true);
  assert.equal(after.content, undefined);
  const storedState = JSON.parse(await fsp.readFile(env.statePath, 'utf8'));
  const storedCandidate = storedState.candidates.find((candidate) => candidate.opportunityId === 'inflight-1');
  assert.equal(storedCandidate.content ?? null, null, 'unsent candidate content is redacted after invalidation');
  assert.equal(storedCandidate.contentRedacted, true);
});

test('native target/workspace/archive checks are rechecked by the adapter at send; there is no cross-target or cross-channel fallback', async (t) => {
  const host = fakeNativeHost({ membership: false });
  const native = createDshSessionNoticeAdapter({ services: host.services });
  const registry = createGChannelRegistry({ native });
  const env = await makeEnv(t, { scope: NATIVE_SCOPE, registry });
  await enable(env.service, NATIVE_SCOPE, draft({ channel: 'dsh-session-notice' }), 'dsh-session-notice');
  const result = await env.service.runOpportunity(NATIVE_SCOPE, { opportunityId: 'miss-1', source: 'greeting' });
  assert.equal(result.outcome, 'contact-failed');
  assert.equal(result.reasonCode, 'target-not-in-registered-workspace');
  assert.equal(host.calls.followup, 0);
  assert.equal(host.calls.flush, 0);
  assert.equal(env.sends.length, 2, 'only the same target/channel is retried within the bound');
  assert.equal(env.sends.every((item) => item.name === 'dsh-session-notice'), true);
  assert.equal(env.sends.every((item) => item.request.target.sessionId === 'sess-a'), true);
  const candidate = (await env.service.view(NATIVE_SCOPE)).candidates[0];
  assert.equal(candidate.channel, 'dsh-session-notice');
  assert.equal(candidate.status, 'failed');
});

test('status/view are read-only, content-free at the status layer, and show decision/delivery/capability semantics', async (t) => {
  const env = await makeEnv(t);
  await enable(env.service, SCOPE, draft({
    templates: [{ id: 'private-text', text: '这段文字不应出现在状态里。', label: 'user-template' }],
  }));
  const sent = await env.service.runOpportunity(SCOPE, { opportunityId: 'status-1', source: 'greeting' });
  assert.equal(sent.outcome, 'contact-stored-local');
  const sendsBefore = env.sends.length;
  const status = await env.service.status(SCOPE);
  const view = await env.service.view(SCOPE);
  assert.equal(env.sends.length, sendsBefore, 'status/view must not call a channel');
  assert.equal(status.ok, true);
  assert.equal(status.phase, 'active');
  assert.equal(status.lastDecision.decision, 'contact');
  assert.equal(status.lastDecision.reasonClass, 'voluntary');
  assert.equal(status.counts.storedLocal, 1);
  assert.equal(status.lastDelivery.status, 'stored-local');
  assert.equal(status.lastDelivery.read, false);
  assert.equal(status.lastDelivery.execution, false);
  assert.equal(status.lastDelivery.assistantReply, false);
  assert.equal(status.lastDelivery.meaning, 'stored-in-local-reminder-store');
  assert.ok(Array.isArray(status.capabilities));
  assert.equal(JSON.stringify(status).includes('这段文字不应出现在状态里。'), false);
  assert.equal('content' in status.lastDecision, false);
  assert.equal('content' in status.lastDelivery, false);
  assert.equal(view.readOnly, true);
  assert.equal(view.candidates[0].content, undefined);
  assert.equal(view.localReminders[0].content, '这段文字不应出现在状态里。');
  const redacted = await env.service.view(SCOPE, { includeLocalContent: false });
  assert.equal(redacted.localReminders[0].content, null);
  assert.equal(redacted.localReminders[0].contentRedacted, true);
});

test('C/H/J fake source adapters expose explicit preview and refusal with source-specific labels, with no automatic scan', async (t) => {
  const calls = { preview: 0, verify: 0, reject: 0 };
  function fakeSource(content, labels, sourceKind) {
    return {
      async preview({ ref }) {
        calls.preview += 1;
        return {
          ok: true, content, contentSource: 'source-content', contentLabel: sourceKind,
          sourceRef: { kind: sourceKind, id: ref.id }, sourceVersion: `${sourceKind}-v1`,
          kind: sourceKind, category: sourceKind, labels,
        };
      },
      async verify() { calls.verify += 1; return { ok: true, status: 'valid', sourceVersion: `${sourceKind}-v1` }; },
      async reject() { calls.reject += 1; return { ok: true }; },
    };
  }
  const sourceAdapters = {
    'c-agent-state': fakeSource('今天我这里的模拟心情很平静。', { agentOnly: true, simulated: true, userLedgerRead: false }, 'c-agent-state'),
    'h-memory': fakeSource('我记得那次一起看海。', { sourceBacked: true, subject: 'agent', sourceRefs: ['mem-source-1'] }, 'h-memory'),
    'j-learning-share': fakeSource('我读到一段关于光的记录，想和你分享。', { provenance: true, sourceIds: ['j-src-1'] }, 'j-learning-share'),
  };
  const env = await makeEnv(t, { sourceAdapters });
  await enable(env.service, SCOPE, draft({
    sources: { greeting: false, cAgentState: true, hMemory: true, jLearning: true },
    templates: [],
  }));
  const cases = [
    ['c-agent-state', { agentOnly: true, simulated: true, userLedgerRead: false }],
    ['h-memory', { sourceBacked: true, subject: 'agent', sourceRefs: ['mem-source-1'] }],
    ['j-learning-share', { provenance: true, sourceIds: ['j-src-1'] }],
  ];
  for (const [source, labels] of cases) {
    const preview = await env.service.previewCandidate(SCOPE, { source, sourceRef: { id: `${source}-1` } });
    assert.equal(preview.ok, true, JSON.stringify(preview));
    assert.equal(preview.preview.candidate.source, source);
    assert.deepEqual(preview.preview.candidate.labels, labels);
    const rejected = await env.service.rejectCandidatePreview(SCOPE, {
      previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(rejected.ok, true);
    const acceptedPreview = await env.service.previewCandidate(SCOPE, { source, sourceRef: { id: `${source}-2` } });
    assert.equal(acceptedPreview.ok, true);
    const submitted = await env.service.submitCandidate(SCOPE, {
      previewId: acceptedPreview.previewId, confirmationToken: acceptedPreview.confirmationToken, confirm: true,
    });
    assert.equal(submitted.outcome, 'contact-stored-local', `${source}: ${JSON.stringify(submitted)}`);
    assert.equal(submitted.candidate.source, source);
    assert.equal(submitted.candidate.contentSource, 'source-content');
    assert.deepEqual(submitted.candidate.labels, labels);
  }
  assert.equal(calls.preview, 6, 'two explicit previews per source, not an automatic scan');
  assert.equal(calls.reject, 3);
  assert.equal(calls.verify >= 3, true);
  assert.equal((await env.service.view(SCOPE)).candidates.length, 3);
});

test('model content is labelled model and counted in the model budget; static templates are never relabelled as model', async (t) => {
  let env;
  let decideCalls = 0; let contentCalls = 0;
  const provider = {
    hiddenOutput: true,
    async decide() {
      decideCalls += 1;
      return { output: validDecision('contact', 'model-selected'), usage: { tokens: 1, costMicros: 1 } };
    },
  };
  const contentProvider = {
    hiddenOutput: true,
    async generate() { contentCalls += 1; return { text: '模型生成候选。', usage: { tokens: 3, costMicros: 1 } }; },
  };
  env = await makeEnv(t, { decisionProvider: provider, contentProvider });
  await enable(env.service, SCOPE, modelPolicy({
    templates: [], candidateTtlMs: 10 * 60 * 1000,
    model: { enabled: true, maxCallsPerDay: 5, maxTokensPerDay: 100, maxCostMicrosPerDay: 100, timeoutMs: 2000 },
  }));
  const modelResult = await env.service.runOpportunity(SCOPE, { opportunityId: 'model-content-1', source: 'greeting' });
  assert.equal(modelResult.outcome, 'contact-stored-local');
  assert.equal(modelResult.candidate.contentSource, 'model');
  assert.equal(decideCalls, 1);
  assert.equal(contentCalls, 1);
  const stored = JSON.parse(await fsp.readFile(env.statePath, 'utf8'));
  assert.equal(stored.usage[modelResult.candidate.scopeKey].calls, 2, 'decision + content calls are both budgeted');
  assert.equal((await env.service.view(SCOPE)).localReminders[0].content, '模型生成候选。');

  let staticContentCalls = 0;
  const staticEnv = await makeEnv(t, {
    decisionProvider: provider,
    contentProvider: { hiddenOutput: true, async generate() { staticContentCalls += 1; return { text: '不应调用' }; } },
  });
  await enable(staticEnv.service, SCOPE, modelPolicy({ templates: [TEMPLATE] }));
  const staticResult = await staticEnv.service.runOpportunity(SCOPE, { opportunityId: 'static-content-1', source: 'greeting' });
  assert.equal(staticResult.outcome, 'contact-stored-local');
  assert.equal(staticResult.candidate.contentSource, 'user-template');
  assert.equal(staticContentCalls, 0, 'deterministic template content is not relabelled or regenerated as model content');
});

test('candidate expiry before dispatch blocks the send with a system reason and no channel call', async (t) => {
  let env;
  const provider = {
    hiddenOutput: true,
    async decide() {
      env.clock.now = T0 + 2000;
      return validDecision('contact', 'model-selected');
    },
  };
  env = await makeEnv(t, { decisionProvider: provider });
  await enable(env.service, SCOPE, modelPolicy({ candidateTtlMs: 1000 }));
  const result = await env.service.runOpportunity(SCOPE, { opportunityId: 'expiry-1', source: 'greeting' });
  assert.equal(result.outcome, 'contact-blocked');
  assert.equal(result.reasonCode, 'candidate-expired');
  assert.equal(result.sent, false);
  assert.equal(env.sends.length, 0);
  const candidate = (await env.service.view(SCOPE)).candidates[0];
  assert.equal(candidate.status, 'expired');
});

test('model call budgets are enforced before invocation; unknown usage blocks further model calls and falls back to rules', async (t) => {
  let providerCalls = 0;
  const budgetedProvider = {
    hiddenOutput: true,
    async decide() {
      providerCalls += 1;
      return { output: validDecision('contact', 'model-selected'), usage: { tokens: 2, costMicros: 1 } };
    },
  };
  const env = await makeEnv(t, { decisionProvider: budgetedProvider });
  await enable(env.service, SCOPE, modelPolicy({
    model: { enabled: true, maxCallsPerDay: 1, maxTokensPerDay: 100, maxCostMicrosPerDay: 100, timeoutMs: 2000 },
  }));
  const first = await env.service.runOpportunity(SCOPE, { opportunityId: 'budget-1', source: 'greeting' });
  assert.equal(first.outcome, 'contact-stored-local');
  assert.equal(first.decisionSource, 'model');
  const second = await env.service.runOpportunity(SCOPE, { opportunityId: 'budget-2', source: 'greeting' });
  assert.equal(second.outcome, 'contact-stored-local');
  assert.equal(second.decisionSource, 'rules');
  assert.equal(providerCalls, 1, 'a call cap must prevent the second provider call');
  let view = await env.service.view(SCOPE);
  assert.ok(view.decisions.some((entry) => entry.reasonClass === 'system' && entry.reasonCode === 'budget-exhausted'));

  let unknownCalls = 0;
  const unknownProvider = {
    hiddenOutput: true,
    async decide() {
      unknownCalls += 1;
      return validDecision('contact', 'model-selected'); // no usage
    },
  };
  const unknownEnv = await makeEnv(t, { decisionProvider: unknownProvider });
  await enable(unknownEnv.service, SCOPE, modelPolicy({
    model: { enabled: true, maxCallsPerDay: 5, maxTokensPerDay: 100, maxCostMicrosPerDay: null, timeoutMs: 2000 },
  }));
  const unknown = await unknownEnv.service.runOpportunity(SCOPE, { opportunityId: 'usage-1', source: 'greeting' });
  assert.equal(unknown.outcome, 'contact-stored-local');
  assert.equal(unknown.decisionSource, 'rules');
  assert.equal(unknownCalls, 1);
  const afterUnknown = await unknownEnv.service.runOpportunity(SCOPE, { opportunityId: 'usage-2', source: 'greeting' });
  assert.equal(afterUnknown.outcome, 'contact-stored-local');
  assert.equal(afterUnknown.decisionSource, 'rules');
  assert.equal(unknownCalls, 1, 'accounting-pending must block further model calls');
  view = await unknownEnv.service.view(SCOPE);
  assert.ok(view.decisions.some((entry) => entry.reasonClass === 'system' && entry.reasonCode === 'model-usage-unknown'));
  assert.ok(view.decisions.some((entry) => entry.reasonClass === 'system' && entry.reasonCode === 'budget-accounting-pending'));
});

test('native submitted (flush unavailable) maps to submitted and becomes unknown on restart without resend', async (t) => {
  const host = fakeNativeHost();
  delete host.services.sessions.flush;
  const native = createDshSessionNoticeAdapter({ services: host.services });
  const registry = createGChannelRegistry({ native });
  const env = await makeEnv(t, { scope: NATIVE_SCOPE, registry });
  await enable(env.service, NATIVE_SCOPE, draft({ channel: 'dsh-session-notice' }), 'dsh-session-notice');
  const result = await env.service.runOpportunity(NATIVE_SCOPE, { opportunityId: 'submitted-1', source: 'greeting' });
  assert.equal(result.outcome, 'contact-submitted');
  let candidate = (await env.service.view(NATIVE_SCOPE)).candidates[0];
  assert.equal(candidate.status, 'submitted');
  assert.equal(candidate.receipt.kind, 'submitted');
  assert.equal(host.calls.followup, 1);
  const restarted = createGContactService({
    statePath: env.statePath, now: () => env.clock.now, channelRegistry: env.registry,
    verifyScope: async () => ({ ok: true, bindingRevision: 1 }),
  });
  candidate = (await restarted.view(NATIVE_SCOPE)).candidates[0];
  assert.equal(candidate.status, 'unknown');
  assert.equal(host.calls.followup, 1, 'restart of a submitted-but-not-flushed send must not resend');
  restarted.dispose();
});
