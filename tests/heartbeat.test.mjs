import test from 'node:test';
import assert from 'node:assert/strict';
import { classifySoulheartTask, selectSoulheartTasks, summarizeSoulheartTask } from '../src/core/heartbeat.js';

function soulheartTask() {
  return {
    id: 'schedule-test-own-1',
    title: '测试的Soulheart',
    prompt: '读取 workspace/rhythm.json，并用 schedule_edit 更新 id 为 schedule-test-own-1 的任务。',
    status: 'active',
    kind: 'rrule',
    scheduledAt: '2026-01-01T00:00:00.000Z',
    scheduledAtLocal: '2026-01-01T08:00:00+08:00',
    updatedAt: '2025-12-31T23:00:00.000Z',
    lastDelivery: {
      scheduledAt: '2025-12-31T23:00:00.000Z',
      deliveredAt: '2025-12-31T23:00:01.000Z',
      targetSessionId: 'session-should-not-be-forwarded',
    },
    target: { kind: 'session', sessionId: 'session-should-not-be-forwarded' },
  };
}

test('all three protocol signatures are required', () => {
  assert.equal(classifySoulheartTask(soulheartTask()).matched, true);
  const noId = soulheartTask();
  noId.prompt = noId.prompt.replaceAll(noId.id, 'schedule-other');
  assert.equal(classifySoulheartTask(noId).matched, false);

  const noRhythm = soulheartTask();
  noRhythm.prompt = noRhythm.prompt.replaceAll('rhythm.json', 'something.json');
  assert.equal(classifySoulheartTask(noRhythm).matched, false);

  const noBrand = soulheartTask();
  noBrand.title = '一条普通提醒';
  noBrand.prompt = noBrand.prompt.replaceAll('Soulheart', '普通');
  assert.equal(classifySoulheartTask(noBrand).matched, false);
});

test('summaries omit prompt, target, and session ids', () => {
  const summary = summarizeSoulheartTask(soulheartTask());
  assert.ok(summary);
  assert.equal(summary.ownership, 'protocol-signature');
  assert.deepEqual(summary.matchedBy, ['own-id-in-prompt', 'rhythm-json-in-prompt', 'soulheart-name']);
  assert.equal('prompt' in summary, false);
  assert.equal('target' in summary, false);
  assert.equal('sessionId' in summary, false);
  assert.equal('targetSessionId' in (summary.lastDelivery || {}), false);
});

test('unrelated tasks are not returned as Soulheart tasks', () => {
  const unrelated = {
    id: 'schedule-test-other-2',
    title: '普通提醒',
    prompt: '给用户发一条普通提醒。',
    status: 'active',
  };
  assert.deepEqual(selectSoulheartTasks([soulheartTask(), unrelated, null]).map((task) => task.id), [soulheartTask().id]);
});
