import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSoulheartBdeTools } from '../src/host/bde-tools.js';
import { createDayPlanBookService } from '../src/host/day-plan-service.js';
import { PROPOSABLE_ACTIONS } from '../src/core/day-plan.js';

function mount({ dayPlan = {}, dateOccasion = {} } = {}) {
  const calls = [];
  const tools = createSoulheartBdeTools({
    dayPlan: {
      view: async (scope, options) => {
        calls.push(['dayplan.view', scope, options]);
        return {
          ok: true,
          plans: [{ planId: 'p1', subject: 'agent', title: 'Plan', kind: 'activity', date: '2026-12-28', timeZone: 'Asia/Shanghai', status: 'active', tags: [], progress: { text: 'p2' }, revision: 1, note: 'PRIVATE NOTE' }],
          proposals: [{ proposalId: 'prop1', status: 'pending-owner', action: 'pause-plan' }],
          legacy: { owner: 'unknown', today_plan: 'legacy', pending: ['old'] },
        };
      },
      proposePlan: async (...args) => { calls.push(['dayplan.propose', ...args]); return { ok: true, proposalId: 'prop2', status: 'pending-owner' }; },
      ...dayPlan,
    },
    dateOccasion: {
      proposeEvent: async (...args) => { calls.push(['dates.propose', ...args]); return { ok: true, candidate: { id: 'c1' }, status: 'pending' }; },
      ...dateOccasion,
    },
    moodWorkspaces: { forSession: async () => ({ id: 'ws-tools' }) },
  });
  return { tools, calls };
}

const exec = { agent: { session: { id: 'session-tools' } } };

test('4.13 BDE Agent surfaces only list and pending proposals, derived scope cannot be supplied by the Agent', async () => {
  const { tools, calls } = mount();
  assert.deepEqual(tools.definitions.map((tool) => tool.name), [
    'soulheart_dayplan_list', 'soulheart_dayplan_propose', 'soulheart_anniversary_propose',
  ]);
  const byName = Object.fromEntries(tools.definitions.map((tool) => [tool.name, tool]));
  for (const name of Object.keys(byName)) {
    const props = byName[name].parameters.properties ?? {};
    for (const forbidden of ['workspaceId', 'sessionId', 'scope', 'confirm', 'confirmedBy', 'approvedBy', 'actor', 'actorKind']) {
      assert.equal(Object.hasOwn(props, forbidden), false, `${name} must not accept ${forbidden}`);
    }
  }
  const listed = await byName.soulheart_dayplan_list.execute({}, exec);
  assert.equal(listed.ok, true);
  assert.equal(JSON.stringify(listed).includes('PRIVATE NOTE'), false, 'compact Agent list must not return plan notes');
  assert.equal(listed.plans[0].planId, 'p1');
  assert.equal(listed.legacy.todayPlanPresent, true);
  assert.equal(calls.at(-1)[0], 'dayplan.view');
  assert.deepEqual(calls.at(-1)[1], { workspaceId: 'ws-tools', sessionId: 'session-tools', contextAudience: 'owner' });

  const proposed = await byName.soulheart_dayplan_propose.execute({
    action: 'reschedule-plan', planId: 'p1', rationale: 'move one day',
    input: { toDate: '2026-12-29', confirm: true, confirmedBy: 'user', workspaceId: 'evil', sessionId: 'evil' },
  }, exec);
  assert.equal(proposed.ok, true);
  assert.equal(proposed.applied, false);
  assert.equal(proposed.agentCannotConfirm, true);
  assert.equal(proposed.ownerActionRequired, true);
  const proposalCall = calls.at(-1);
  assert.equal(proposalCall[0], 'dayplan.propose');
  assert.deepEqual(proposalCall[1], { workspaceId: 'ws-tools', sessionId: 'session-tools', contextAudience: 'owner' });
  assert.equal(proposalCall[2], 'session-tools');
  assert.equal(proposalCall[3].action, 'reschedule-plan');
  assert.deepEqual(proposalCall[3].input, { toDate: '2026-12-29', planId: 'p1', rationale: 'move one day' });

  const anniversary = await byName.soulheart_anniversary_propose.execute({
    title: '她的满月', subject: 'agent', startDate: '2026-11-25', startTimeZone: 'Asia/Shanghai',
    rule: { kind: 'monthly' }, confirm: true, workspaceId: 'evil',
  }, exec);
  assert.equal(anniversary.ok, true);
  assert.equal(anniversary.applied, false);
  assert.equal(anniversary.ownerActionRequired, true);
  const dateCall = calls.at(-1);
  assert.equal(dateCall[0], 'dates.propose');
  assert.deepEqual(dateCall[1], { workspaceId: 'ws-tools', sessionId: 'session-tools', contextAudience: 'owner' });
  assert.equal(dateCall[2], 'session-tools');
  assert.equal(dateCall[3].title, '她的满月');
  assert.equal(Object.hasOwn(dateCall[3], 'confirm'), false);
  assert.equal(Object.hasOwn(dateCall[3], 'workspaceId'), false);
});

test('BDE Agent surfaces fail closed without Host session, workspace, or services', async () => {
  const { tools } = mount();
  const byName = Object.fromEntries(tools.definitions.map((tool) => [tool.name, tool]));
  const noSession = await byName.soulheart_dayplan_list.execute({}, {});
  assert.equal(noSession.ok, false);
  assert.equal(noSession.code, 'session-identity-required');
  const noService = createSoulheartBdeTools({ dayPlan: null, dateOccasion: null, moodWorkspaces: null });
  const result = await noService.definitions[0].execute({}, exec);
  assert.equal(result.code, 'day-plan-unavailable');
  const noDate = await noService.definitions[2].execute({}, exec);
  assert.equal(noDate.code, 'date-occasion-unavailable');
});

test('4.13 dayplan propose schema advertises exactly PROPOSABLE_ACTIONS and omits attempts, results and interests', () => {
  const { tools } = mount();
  const propose = tools.definitions.find((tool) => tool.name === 'soulheart_dayplan_propose');
  assert.ok(propose);
  const enumValues = propose.parameters.properties.action.enum;
  assert.deepEqual(enumValues, [...PROPOSABLE_ACTIONS]);
  for (const excluded of [
    'record-attempt', 'record-result', 'create-interest', 'edit-interest',
    'pause-interest', 'resume-interest', 'progress-interest',
  ]) {
    assert.equal(enumValues.includes(excluded), false, `${excluded} must not be advertised`);
    assert.equal(propose.description.includes(excluded), false, `${excluded} must not appear in the description`);
  }
  assert.equal(/record-attempt|record-result|create-interest|edit-interest|pause-interest|resume-interest|progress-interest/.test(propose.description), false);
  assert.equal(/\binterests?\b/i.test(propose.description), false);
  assert.equal(/attempts?/i.test(propose.description), false);
});

test('4.13 dayplan propose accepts every advertised action at the real D proposal boundary and rejects non-proposable actions', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-bde-tools-propose-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const nowMs = Date.parse('2027-02-15T04:00:00Z');
  const scope = { workspaceId: 'ws-tools', sessionId: 'session-tools', contextAudience: 'owner' };
  const dayPlan = createDayPlanBookService({
    statePath: path.join(dir, 'day-plan-state.json'),
    now: () => nowMs,
    readLifeEntry: async () => ({ ok: true, entry: { eventId: 'life-event-1', id: 'entry-1' } }),
  });
  const applyAction = async (action, input) => {
    const preview = await dayPlan.preview(scope, action, input);
    assert.equal(preview.ok, true, `${action}: ${JSON.stringify(preview)}`);
    const applied = await dayPlan.apply(scope, preview.previewId, {
      confirmationToken: preview.confirmationToken, confirm: true,
    });
    assert.equal(applied.ok, true, `${action}: ${JSON.stringify(applied)}`);
    return applied.result;
  };
  const createPlan = async (title) => (await applyAction('create-plan', {
    subject: 'agent', title, date: '2027-02-15', timeZone: 'Asia/Shanghai',
  })).planId;
  const activeId = await createPlan('Active plan');
  const pausedId = await createPlan('Paused plan');
  await applyAction('pause-plan', { planId: pausedId });
  const cancelledId = await createPlan('Cancelled plan');
  await applyAction('cancel-plan', { planId: cancelledId });

  const tools = createSoulheartBdeTools({
    dayPlan,
    dateOccasion: null,
    moodWorkspaces: { forSession: async () => ({ id: 'ws-tools' }) },
  });
  const propose = tools.definitions.find((tool) => tool.name === 'soulheart_dayplan_propose');
  const advertised = propose.parameters.properties.action.enum;
  const cases = [
    ['create-plan', { input: { subject: 'agent', title: 'Proposed plan', date: '2027-02-16', timeZone: 'Asia/Shanghai' } }],
    ['edit-plan', { planId: activeId, input: { title: 'Edited title' } }],
    ['pause-plan', { planId: activeId }],
    ['resume-plan', { planId: pausedId }],
    ['reschedule-plan', { planId: activeId, input: { date: '2027-02-16' } }],
    ['cancel-plan', { planId: activeId }],
    ['restore-plan', { planId: cancelledId }],
    ['archive-plan', { planId: activeId }],
    ['progress-plan', { planId: activeId, input: { progress: 'halfway' } }],
    ['link-j', { planId: activeId, input: { noteId: 'j-note-1' } }],
    ['link-life', { planId: activeId, input: { eventId: 'life-event-1' } }],
  ];
  assert.deepEqual(cases.map(([action]) => action).sort(), [...PROPOSABLE_ACTIONS].sort());
  assert.deepEqual(cases.map(([action]) => action).sort(), [...advertised].sort());

  for (const [action, args] of cases) {
    const result = await propose.execute({ action, ...args }, exec);
    assert.equal(result.ok, true, `${action}: ${JSON.stringify(result)}`);
    assert.equal(result.proposal?.status, 'pending-owner', action);
    assert.equal(result.proposal?.action, action);
    assert.equal(result.ownerActionRequired, true, action);
    assert.equal(result.applied, false, action);
    assert.equal(result.agentCannotConfirm, true, action);
  }

  for (const action of [
    'record-attempt', 'record-result', 'create-interest', 'edit-interest',
    'pause-interest', 'resume-interest', 'progress-interest',
  ]) {
    assert.equal(advertised.includes(action), false);
    const result = await propose.execute({ action, planId: activeId, input: { status: 'attempted' } }, exec);
    assert.equal(result.ok, false, action);
    assert.equal(result.code, 'proposal-action-unsupported', action);
  }
});
