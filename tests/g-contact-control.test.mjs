import test from 'node:test';
import assert from 'node:assert/strict';
import {
  G_CONTACT_CONTROL_ACTIONS, normalizeContactControlForm, parseContactControl,
} from '../src/core/g-contact-control.js';

const NOW = Date.parse('2026-12-28T13:30:00Z'); // 21:30 Asia/Shanghai on 2026-12-28
const ZONE = 'Asia/Shanghai';
const NEXT_MIDNIGHT = Date.parse('2026-12-28T16:00:00Z'); // 2026-12-29T00:00+08:00

test('Q492 contact phrases are finite and unknown phrases are refused, never guessed', () => {
  for (const text of [
    '今晚别主动找我', '今夜不要主动找我', '今晚不用主动找我。', "don't contact me tonight",
  ]) {
    const parsed = parseContactControl(text, { nowUtcMs: NOW, timeZone: ZONE });
    assert.equal(parsed.ok, true, text);
    assert.equal(parsed.action.action, 'temporary-pause');
  }
  for (const text of ['只留本地提醒', '只保留本地提醒', 'local reminders only']) {
    assert.equal(parseContactControl(text, { nowUtcMs: NOW, timeZone: ZONE }).action.action, 'local-only');
  }
  for (const text of ['停止联系，保留学习和心跳', '停止主动联系，保留学习和心跳', 'stop contact, keep learning and heartbeat']) {
    assert.equal(parseContactControl(text, { nowUtcMs: NOW, timeZone: ZONE }).action.action, 'contact-stop-keep-learning-heartbeat');
  }
  for (const text of ['恢复之前的联系设置', 'restore previous contact settings']) {
    assert.equal(parseContactControl(text, { nowUtcMs: NOW, timeZone: ZONE }).action.action, 'restore-settings');
  }
  for (const text of ['以后都别理我', '今晚看我心情', '你可以联系我', '']) {
    const parsed = parseContactControl(text, { nowUtcMs: NOW, timeZone: ZONE });
    assert.equal(parsed.ok, false, text);
    assert.notEqual(parsed.code, undefined);
  }
});

test('Q492 tonight pause has an exact next-local-midnight instant and timezone', () => {
  const parsed = parseContactControl('今晚别主动找我', { nowUtcMs: NOW, timeZone: ZONE });
  assert.equal(parsed.ok, true);
  const action = parsed.action;
  assert.equal(action.action, 'temporary-pause');
  assert.equal(action.mode, 'immediate');
  assert.equal(action.requiresConfirmation, false);
  assert.equal(action.expiresAtUtcMs, NEXT_MIDNIGHT);
  assert.equal(action.expiresAtLocal, '2026-12-29T00:00');
  assert.equal(action.timeZone, ZONE);
  assert.equal(action.utcOffset, 'UTC+08:00');
  assert.equal(action.effects.autoExpires, true);
  assert.equal(action.effects.keepsLearningAndHeartbeat, true);
  assert.equal(parseContactControl('今晚别主动找我', { nowUtcMs: NOW }).ok, false);
  assert.equal(parseContactControl('今晚别主动找我', { nowUtcMs: NOW, timeZone: 'Not/AZone' }).ok, false);
});

test('Q492/Q499 forms produce the same normalized action as the equivalent phrases', () => {
  const phrasePause = parseContactControl('今晚别主动找我', { nowUtcMs: NOW, timeZone: ZONE }).action;
  const formPause = normalizeContactControlForm({
    action: 'temporary-pause', until: 'next-local-day', timeZone: ZONE,
  }, { nowUtcMs: NOW }).action;
  assert.deepEqual(formPause, phrasePause);

  for (const action of ['local-only', 'contact-stop-keep-learning-heartbeat', 'restore-settings']) {
    const phrase = parseContactControl(
      action === 'local-only' ? '只留本地提醒'
        : action === 'contact-stop-keep-learning-heartbeat' ? '停止联系，保留学习和心跳' : '恢复之前的联系设置',
      { nowUtcMs: NOW, timeZone: ZONE },
    ).action;
    const form = normalizeContactControlForm({ action }, { nowUtcMs: NOW }).action;
    assert.deepEqual(form, phrase, action);
  }
});

test('contact action semantics keep authorization/channel restoration off', () => {
  assert.deepEqual([...G_CONTACT_CONTROL_ACTIONS], ['temporary-pause', 'local-only', 'contact-stop-keep-learning-heartbeat', 'restore-settings']);
  const localOnly = normalizeContactControlForm({ action: 'local-only' }, { nowUtcMs: NOW }).action;
  assert.equal(localOnly.mode, 'immediate');
  assert.equal(localOnly.effects.nativeEnabled, false);
  assert.equal(localOnly.effects.localRemindersRemain, true);
  assert.equal(localOnly.effects.oldChannelGrantsRestored, false);
  const stop = normalizeContactControlForm({ action: 'contact-stop-keep-learning-heartbeat' }, { nowUtcMs: NOW }).action;
  assert.equal(stop.effects.oldAuthorizationRestored, false);
  assert.equal(stop.effects.keepsLearning, true);
  assert.equal(stop.effects.keepsHeartbeat, true);
  const restore = normalizeContactControlForm({ action: 'restore-settings' }, { nowUtcMs: NOW }).action;
  assert.equal(restore.mode, 'preview-confirm');
  assert.equal(restore.requiresConfirmation, true);
  assert.equal(restore.effects.restoreAuthorization, false);
  assert.equal(restore.effects.restoreChannelGrants, false);
});

test('explicit finite pause until and out-of-range/unknown forms are validated', () => {
  const until = NOW + 2 * 60 * 60 * 1000;
  const explicit = normalizeContactControlForm({
    action: 'temporary-pause', until: 'explicit', untilUtcMs: until, timeZone: ZONE,
  }, { nowUtcMs: NOW });
  assert.equal(explicit.ok, true);
  assert.equal(explicit.action.expiresAtUtcMs, until);
  assert.equal(explicit.action.timeZone, ZONE);
  assert.equal(normalizeContactControlForm({
    action: 'temporary-pause', until: 'explicit', untilUtcMs: NOW - 1, timeZone: ZONE,
  }, { nowUtcMs: NOW }).ok, false);
  assert.equal(normalizeContactControlForm({
    action: 'temporary-pause', until: 'explicit', untilUtcMs: NOW + 40 * 24 * 3600000, timeZone: ZONE,
  }, { nowUtcMs: NOW }).ok, false);
  assert.equal(normalizeContactControlForm({ action: 'temporary-pause', timeZone: 'Bad/Zone' }, { nowUtcMs: NOW }).ok, false);
  assert.equal(normalizeContactControlForm({ action: 'do-something-new' }, { nowUtcMs: NOW }).ok, false);
  assert.equal(normalizeContactControlForm(null, { nowUtcMs: NOW }).ok, false);
});
