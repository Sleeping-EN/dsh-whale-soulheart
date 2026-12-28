import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSleepDreamService } from '../src/host/sleep-dream-service.js';
import {
  SLEEP_DREAM_EXPORT_FORMAT, SLEEP_DREAM_PREVIEW_TTL_MS, nightDateFor,
} from '../src/core/sleep-dream.js';

const T0 = Date.parse('2026-12-28T23:30:00+08:00');
const T_MORNING = Date.parse('2026-12-29T07:00:00+08:00');
const SCOPE_A = { workspaceId: 'ws-a', sessionId: 'sess-a', contextAudience: 'owner' };
const SCOPE_A2 = { workspaceId: 'ws-a', sessionId: 'sess-b', contextAudience: 'owner' };
const SCOPE_B = { workspaceId: 'ws-b', sessionId: 'sess-b', contextAudience: 'owner' };
const ROUTINE = {
  status: 'valid',
  config: {
    schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00',
    overrides: [], preview: { intervalMinutes: 60, anchorLocalTime: '22:30' },
    updatedAt: '2026-12-01T00:00:00.000Z', revision: 'routine-rev-1',
  },
  revision: 'routine-rev-1',
};
const LIFE_FIRST = {
  id: 'life-first', atUtcMs: T0 - 120_000, createdAtUtcMs: T0 - 180_000,
  text: '【模拟梦境】她在一条银色的河上飞行，这不是现实。', simulated: true,
  dream: true, fact: false, sourceKind: 'synthetic-dream-generator',
  basedOnNoteId: 'j-note-1', basedOnTopic: '摄影', imagination: true,
};

async function makeFixture(t, options = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-b-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const clock = { t: T0 };
  let sequence = 0;
  const routineRef = { current: options.routine ?? ROUTINE };
  const lifeRef = { current: options.lifeDreams ?? [] };
  const calls = { routine: 0, life: 0, legacy: 0 };
  const statePath = path.join(dir, 'sleep-dream-state.json');

  function create(overrides = {}) {
    const args = {
      statePath,
      now: () => clock.t,
      makeId: () => `id-${++sequence}`,
      ...overrides,
    };
    if (!options.noAdapters) {
      args.readRoutine = async (scope) => {
        calls.routine += 1;
        if (typeof options.readRoutine === 'function') return options.readRoutine(scope);
        return routineRef.current;
      };
      args.readLifeDreams = async (scope) => {
        calls.life += 1;
        if (typeof options.readLifeDreams === 'function') return options.readLifeDreams(scope);
        return { ok: true, dreams: lifeRef.current };
      };
      if (typeof options.readLegacy === 'function') {
        args.readLegacy = async (scope) => {
          calls.legacy += 1;
          return options.readLegacy(scope);
        };
      } else if (options.legacy !== undefined) {
        args.readLegacy = async () => {
          calls.legacy += 1;
          return options.legacy;
        };
      }
    }
    return createSleepDreamService(args);
  }

  const service = create();
  return {
    dir, statePath, clock, calls, lifeRef, routineRef, service,
    scope: SCOPE_A,
    setClock(milliseconds) { clock.t = milliseconds; },
    advance(milliseconds) { clock.t += milliseconds; },
    setLife(dreams) { lifeRef.current = dreams; },
    setRoutine(value) { routineRef.current = value; },
    reopen(overrides = {}) { return create(overrides); },
  };
}

async function act(service, scope, action, input = {}) {
  const preview = await service.preview(scope, action, input);
  assert.equal(preview.ok, true, `preview ${action}: ${JSON.stringify(preview)}`);
  assert.equal(typeof preview.revision, 'number');
  assert.equal(preview.scope.workspaceId, scope.workspaceId);
  const applied = await service.apply(scope, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, `apply ${action}: ${JSON.stringify(applied)}`);
  assert.equal(applied.applied, true);
  assert.equal(applied.readBack, true, `readBack ${action}: ${JSON.stringify(applied)}`);
  return { preview, applied };
}

test('manual sleep creates nothing before confirmation, survives restart pending, and duplicate start reuses the session', async (t) => {
  const f = await makeFixture(t, { legacy: { ok: true, dream: 'legacy dream', sleep_quality: 'fair' } });
  const initial = await f.service.view(f.scope);
  assert.equal(initial.ok, true);
  assert.equal(initial.sleepTrackingEnabled, true);
  assert.equal(initial.sleepState.trackingEnabled, true);
  assert.deepEqual(initial.sleepState.sessions, []);
  assert.deepEqual(initial.sessions, []);
  assert.deepEqual(initial.dreams, []);
  assert.deepEqual(initial.savedDreams, []);
  assert.deepEqual(initial.lifeDreams, []);
  assert.equal(initial.currentSession, null);
  assert.equal(initial.routineReference.available, true);
  assert.equal(initial.routineReference.plannedOnly, true);
  assert.equal(initial.routineReference.recorded, false);
  assert.equal(initial.routineReference.phase, 'sleep-window');
  assert.equal(initial.tonight.nightDate, '2026-12-28');
  assert.equal(initial.tonight.timeZone, 'Asia/Shanghai');
  assert.equal(initial.legacy.available, true);
  assert.equal(initial.legacy.readOnly, true);
  assert.equal(initial.legacy.subject, 'unconfirmed');
  assert.equal(initial.legacy.dream, 'legacy dream');
  assert.equal(initial.legacy.sleep_quality, 'fair');
  assert.equal(fs.existsSync(f.statePath), false);

  const preview = await f.service.preview(f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.after.session.status, 'open');
  assert.equal(preview.preview.after.session.nightDate, '2026-12-28');
  assert.equal(preview.preview.after.session.originSessionId, 'sess-a');
  assert.equal(preview.preview.after.session.quality, null);
  assert.equal(preview.preview.after.session.wakeFeeling, null);
  assert.equal(fs.existsSync(f.statePath), false);
  assert.equal((await f.service.view(f.scope)).sessions.length, 0);

  let result = await f.service.apply(f.scope, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: false,
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'confirmation-required');
  result = await f.service.apply(f.scope, preview.previewId, {
    confirmationToken: 'wrong-token', confirm: true,
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'confirmation-token-invalid');
  assert.equal(fs.existsSync(f.statePath), false);

  result = await f.service.apply(f.scope, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.applied, true);
  assert.equal(result.readBack, true);
  assert.equal(typeof result.actionId, 'string');
  const sessionId = result.result.session.id;
  assert.equal(result.result.session.originSessionId, 'sess-a');
  assert.equal(result.result.session.startedAtUtcMs, T0);
  assert.equal(fs.existsSync(f.statePath), true);

  const verified = await f.service.verify(f.scope, result.actionId);
  assert.equal(verified.ok, true, JSON.stringify(verified));
  assert.equal(verified.verified, true);

  const rawOpen = JSON.parse(fs.readFileSync(f.statePath, 'utf8'));
  assert.equal(rawOpen.workspaces[0].sessions[0].status, 'open');

  const reopened = f.reopen();
  const afterRestart = await reopened.view(f.scope);
  assert.equal(afterRestart.currentSession.status, 'needs-confirmation');
  assert.equal(afterRestart.currentSession.endedAtUtcMs, null);
  assert.equal(afterRestart.currentSession.startedAtUtcMs, T0);
  assert.equal(afterRestart.sessions.length, 1);
  const rawStill = JSON.parse(fs.readFileSync(f.statePath, 'utf8'));
  assert.equal(rawStill.workspaces[0].sessions[0].status, 'open', 'view must not persist a recovery write');

  const duplicatePreview = await reopened.preview(f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(duplicatePreview.ok, true);
  assert.ok(duplicatePreview.preview.warnings.includes('sleep-needs-confirmation'));
  assert.equal(duplicatePreview.preview.after.session.id, sessionId);
  const duplicate = await reopened.apply(f.scope, duplicatePreview.previewId, {
    confirmationToken: duplicatePreview.confirmationToken, confirm: true,
  });
  assert.equal(duplicate.ok, true, JSON.stringify(duplicate));
  assert.equal(duplicate.result.existed, true);
  assert.equal(duplicate.result.session.id, sessionId);
  const afterDuplicate = await reopened.view(f.scope);
  assert.equal(afterDuplicate.sessions.length, 1);
  assert.equal(afterDuplicate.currentSession.status, 'needs-confirmation');
  assert.equal(afterDuplicate.currentSession.endedAtUtcMs, null);
});

test('cross-midnight wake needs no dream, keeps null quality, and corrections are audited but not undoable', async (t) => {
  const f = await makeFixture(t);
  const first = await act(f.service, f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  const sessionId = first.applied.result.session.id;
  const duplicate = await act(f.service, f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(duplicate.applied.result.existed, true);
  assert.equal(duplicate.applied.result.session.id, sessionId);

  const startUndo = await f.service.undo(f.scope, first.applied.actionId, { confirm: true });
  assert.equal(startUndo.ok, false);
  assert.equal(startUndo.code, 'undo-unavailable');

  f.setClock(T_MORNING);
  const wake = await act(f.service, f.scope, 'wake-sleep', {});
  const session = wake.applied.result.session;
  assert.equal(session.status, 'closed');
  assert.equal(session.endedAtUtcMs, T_MORNING);
  assert.equal(session.endedAtUtcMs - session.startedAtUtcMs, 7.5 * 60 * 60 * 1000);
  assert.equal(session.startedLocalDate, '2026-12-28');
  assert.equal(session.endedLocalDate, '2026-12-29');
  assert.equal(session.nightDate, '2026-12-28');
  assert.equal(session.quality, null);
  assert.equal(session.wakeFeeling, null);
  const afterWake = await f.service.view(f.scope);
  assert.equal(afterWake.currentSession, null);
  assert.deepEqual(afterWake.dreams, []);
  assert.equal((await f.service.verify(f.scope, wake.applied.actionId)).verified, true);
  const wakeUndo = await f.service.undo(f.scope, wake.applied.actionId, { confirm: true });
  assert.equal(wakeUndo.code, 'undo-unavailable');

  f.advance(30 * 60 * 1000);
  const zeroQuality = await f.service.preview(f.scope, 'correct-sleep', { sessionId, quality: 0 });
  assert.equal(zeroQuality.ok, false);
  assert.equal(zeroQuality.code, 'invalid-sleep-quality');

  const correction = await act(f.service, f.scope, 'correct-sleep', {
    sessionId,
    startedAtUtcMs: Date.parse('2026-12-28T23:00:00+08:00'),
    endedAtUtcMs: Date.parse('2026-12-29T07:15:00+08:00'),
    quality: 'good',
    wakeFeeling: 'rested',
    reason: 'manual correction',
  });
  const corrected = correction.applied.result.session;
  assert.equal(corrected.startedAtUtcMs, Date.parse('2026-12-28T23:00:00+08:00'));
  assert.equal(corrected.endedAtUtcMs, Date.parse('2026-12-29T07:15:00+08:00'));
  assert.equal(corrected.quality, 'good');
  assert.equal(corrected.wakeFeeling, 'rested');
  assert.equal(corrected.corrections.length, 1);
  assert.equal(corrected.corrections[0].reason, 'manual correction');
  const changedFields = corrected.corrections[0].changes.map((item) => item.field);
  for (const field of ['startedAtUtcMs', 'endedAtUtcMs', 'quality', 'wakeFeeling']) {
    assert.ok(changedFields.includes(field), field);
  }
  assert.equal((await f.service.verify(f.scope, correction.applied.actionId)).verified, true);
  const correctionUndo = await f.service.undo(f.scope, correction.applied.actionId, { confirm: true });
  assert.equal(correctionUndo.code, 'undo-unavailable');
  assert.equal((await f.service.view(f.scope)).sessions.length, 1);
});

test('disabling sleep blocks new starts but never waking or hiding records', async (t) => {
  const f = await makeFixture(t);
  const started = await act(f.service, f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  const sessionId = started.applied.result.session.id;
  f.advance(60 * 60 * 1000);
  const disable = await act(f.service, f.scope, 'set-sleep-enabled', { enabled: false });
  let view = await f.service.view(f.scope);
  assert.equal(view.sleepTrackingEnabled, false);
  assert.equal(view.sessions.length, 1);
  assert.equal(view.currentSession.id, sessionId);
  assert.equal(view.currentSession.status, 'open');

  f.setClock(T_MORNING);
  const wake = await act(f.service, f.scope, 'wake-sleep', { quality: null });
  assert.equal(wake.applied.result.session.status, 'closed');
  assert.equal(wake.applied.result.session.quality, null);
  const blocked = await f.service.preview(f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'sleep-tracking-disabled');
  assert.equal((await f.service.view(f.scope)).sessions.length, 1);

  const enable = await act(f.service, f.scope, 'set-sleep-enabled', { enabled: true });
  assert.equal((await f.service.verify(f.scope, enable.applied.actionId)).verified, true);
  const allowed = await f.service.preview(f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(allowed.ok, true);
  const cancelled = f.service.cancelPreview(f.scope, allowed.previewId);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.cancelled, true);
  assert.equal((await f.service.verify(f.scope, disable.applied.actionId)).code, 'action-changed');

  const undoEnable = await f.service.undo(f.scope, enable.applied.actionId, { confirm: true });
  assert.equal(undoEnable.ok, true, JSON.stringify(undoEnable));
  assert.equal(undoEnable.undone, true);
  view = await f.service.view(f.scope);
  assert.equal(view.sleepTrackingEnabled, false);
  assert.equal(view.sessions.length, 1);
  assert.equal((await f.service.verify(f.scope, enable.applied.actionId)).code, 'action-undone');
  const blockedAgain = await f.service.preview(f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(blockedAgain.ok, false);
  assert.equal(blockedAgain.code, 'sleep-tracking-disabled');
});

test('dream labels, sharing draft, revisions, archive and guarded undo follow the action chain', async (t) => {
  const f = await makeFixture(t);
  const sourceTime = T0 - 60 * 60 * 1000;
  const save = await act(f.service, f.scope, 'save-dream', {
    text: '她飞过一片银色的海。', sourceTimeUtcMs: sourceTime,
  });
  const originalId = save.applied.result.dream.id;
  assert.equal(save.applied.result.dream.kind, 'dream');
  assert.equal(save.applied.result.dream.isDream, true);
  assert.equal(save.applied.result.dream.fact, false);
  assert.equal(save.applied.result.dream.contentIsReality, false);
  assert.equal(save.applied.result.dream.simulated, false);
  assert.equal(save.applied.result.dream.imagination, true);
  assert.equal(save.applied.result.dream.source.kind, 'manual');
  assert.equal(save.applied.result.dream.sourceTimeUtcMs, sourceTime);
  assert.equal(save.applied.result.dream.recordedAtUtcMs, T0);
  assert.equal(save.applied.result.dream.revision, 1);
  assert.equal(save.applied.result.dream.revisions.length, 1);
  assert.equal(save.applied.result.dream.shareDraft, null);
  assert.equal(save.applied.result.dream.originSessionId, 'sess-a');
  assert.equal((await f.service.verify(f.scope, save.applied.actionId)).verified, true);
  const noConfirmUndo = await f.service.undo(f.scope, save.applied.actionId, { confirm: false });
  assert.equal(noConfirmUndo.ok, false);
  assert.equal(noConfirmUndo.code, 'confirmation-required');

  const share = await act(f.service, f.scope, 'prepare-share-draft', {
    dreamId: originalId, text: '一个关于银色海面的梦境草稿。',
  });
  assert.ok(share.preview.preview.warnings.includes('local-share-draft-only-not-sent'));
  const shared = share.applied.result.dream;
  assert.equal(shared.shareDraft.kind, 'dream-share-draft');
  assert.equal(shared.shareDraft.isDream, true);
  assert.equal(shared.shareDraft.contentIsReality, false);
  assert.equal(shared.shareDraft.text, '一个关于银色海面的梦境草稿。');
  assert.equal(shared.shareDraft.actionId, share.applied.actionId);
  assert.equal(shared.revision, 2);

  const correction = await act(f.service, f.scope, 'correct-dream', {
    dreamId: originalId, text: '她飞过一片月光色的海。', reason: '把颜色改准确',
  });
  assert.equal(correction.applied.result.dream.revision, 3);
  assert.equal(correction.applied.result.dream.revisions.length, 3);
  assert.equal(correction.applied.result.dream.text, '她飞过一片月光色的海。');
  const revised = correction.applied.result.dream;
  assert.equal(revised.shareDraft.text, '一个关于银色海面的梦境草稿。');
  assert.equal(revised.isDream, true);
  assert.equal(revised.fact, false);

  const archive = await act(f.service, f.scope, 'archive-dream', {
    dreamId: originalId, reason: '收起来',
  });
  assert.equal(archive.applied.result.dream.status, 'archived');
  assert.equal(typeof archive.applied.result.dream.archivedAtUtcMs, 'number');
  const archivedView = await f.service.view(f.scope);
  assert.equal(archivedView.dreams.length, 1);
  assert.equal(archivedView.dreams[0].status, 'archived');
  assert.equal(archivedView.dreams[0].fact, false);

  const blockedUndo = await f.service.undo(f.scope, correction.applied.actionId, { confirm: true });
  assert.equal(blockedUndo.ok, false);
  assert.equal(blockedUndo.code, 'action-changed');

  assert.equal((await f.service.undo(f.scope, archive.applied.actionId, { confirm: true })).ok, true);
  let view = await f.service.view(f.scope);
  assert.equal(view.dreams[0].status, 'active');
  assert.equal(view.dreams[0].revision, 3);
  assert.equal(view.dreams[0].shareDraft.text, '一个关于银色海面的梦境草稿。');

  assert.equal((await f.service.undo(f.scope, correction.applied.actionId, { confirm: true })).ok, true);
  view = await f.service.view(f.scope);
  assert.equal(view.dreams[0].revision, 2);
  assert.equal(view.dreams[0].text, '她飞过一片银色的海。');
  assert.equal(view.dreams[0].shareDraft.text, '一个关于银色海面的梦境草稿。');

  assert.equal((await f.service.undo(f.scope, share.applied.actionId, { confirm: true })).ok, true);
  view = await f.service.view(f.scope);
  assert.equal(view.dreams[0].revision, 1);
  assert.equal(view.dreams[0].shareDraft, null);

  assert.equal((await f.service.undo(f.scope, save.applied.actionId, { confirm: true })).ok, true);
  view = await f.service.view(f.scope);
  assert.equal(view.dreams.length, 0);
  const missing = await f.service.verify(f.scope, save.applied.actionId);
  assert.equal(missing.ok, false);
  assert.equal(missing.code, 'action-undone');
});

test('previews are memory-only, expire, require confirmation/token, and stale previews cannot write', async (t) => {
  const f = await makeFixture(t);
  const p1 = await f.service.preview(f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(p1.ok, true);
  const cancel = f.service.cancelPreview(f.scope, p1.previewId);
  assert.equal(cancel.ok, true);
  const cancelledApply = await f.service.apply(f.scope, p1.previewId, {
    confirmationToken: p1.confirmationToken, confirm: true,
  });
  assert.equal(cancelledApply.code, 'preview-not-found');
  assert.equal(fs.existsSync(f.statePath), false);

  const invalidZone = await f.service.preview(f.scope, 'start-sleep', { timeZone: 'Mars/Olympus' });
  assert.equal(invalidZone.ok, false);
  assert.equal(invalidZone.code, 'invalid-time-zone');
  const invalidAction = await f.service.preview(f.scope, 'not-an-action', {});
  assert.equal(invalidAction.ok, false);
  assert.equal(invalidAction.code, 'invalid-action');
  const invalidInput = await f.service.preview(f.scope, 'start-sleep', 'not-an-object');
  assert.equal(invalidInput.ok, false);
  assert.equal(invalidInput.code, 'invalid-input');

  const p2 = await f.service.preview(f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  const wrongToken = await f.service.apply(f.scope, p2.previewId, {
    confirmationToken: 'wrong', confirm: true,
  });
  assert.equal(wrongToken.code, 'confirmation-token-invalid');
  f.setClock(T0 + SLEEP_DREAM_PREVIEW_TTL_MS + 1);
  const expired = await f.service.apply(f.scope, p2.previewId, {
    confirmationToken: p2.confirmationToken, confirm: true,
  });
  assert.equal(expired.ok, false);
  assert.equal(expired.code, 'preview-expired');
  assert.equal(fs.existsSync(f.statePath), false);

  f.setClock(T0);
  const p3 = await f.service.preview(f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  const p4 = await f.service.preview(f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(p3.ok, true);
  assert.equal(p4.ok, true);
  assert.equal((await f.service.apply(f.scope, p3.previewId, {
    confirmationToken: p3.confirmationToken, confirm: true,
  })).ok, true);
  const stale = await f.service.apply(f.scope, p4.previewId, {
    confirmationToken: p4.confirmationToken, confirm: true,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'preview-stale');
  assert.equal((await f.service.view(f.scope)).sessions.length, 1);

  const orphan = await f.service.preview(f.scope, 'save-dream', { text: 'not persisted' });
  const reopened = f.reopen();
  const orphanApply = await reopened.apply(f.scope, orphan.previewId, {
    confirmationToken: orphan.confirmationToken, confirm: true,
  });
  assert.equal(orphanApply.ok, false);
  assert.equal(orphanApply.code, 'preview-not-found');
  assert.equal((await reopened.view(f.scope)).dreams.length, 0);
});

test('start-sleep uses the routine plan time zone when omitted and stale previews when that source changes', async (t) => {
  const f = await makeFixture(t);
  const preview = await f.service.preview(f.scope, 'start-sleep', {});
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.preview.timeZone, 'Asia/Shanghai');
  assert.equal(preview.preview.timeZoneSource, 'a-routine');
  assert.equal(preview.preview.after.session.startTimeZone, 'Asia/Shanghai');
  assert.equal(fs.existsSync(f.statePath), false);
  f.setRoutine({
    ...ROUTINE,
    config: { ...ROUTINE.config, timeZone: 'UTC', revision: 'routine-rev-2' },
    revision: 'routine-rev-2',
  });
  const applied = await f.service.apply(f.scope, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, false);
  assert.equal(applied.code, 'preview-stale');
  assert.equal(applied.reason, 'routine-source-changed');
  assert.equal(fs.existsSync(f.statePath), false);
});

test('correction cannot create an overlapping sleep timeline', async (t) => {
  const f = await makeFixture(t);
  const n1Start = Date.parse('2026-12-27T23:00:00+08:00');
  const n1Wake = Date.parse('2026-12-28T07:00:00+08:00');
  const n2Start = Date.parse('2026-12-28T23:00:00+08:00');
  const twelveHours = 8 * 60 * 60 * 1000;
  f.setClock(n1Start);
  const first = await act(f.service, f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  const firstId = first.applied.result.session.id;
  f.setClock(n1Wake);
  await act(f.service, f.scope, 'wake-sleep', {});
  f.setClock(n2Start);
  await act(f.service, f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  f.setClock(n2Start + twelveHours);
  await act(f.service, f.scope, 'wake-sleep', {});

  const overlap = await f.service.preview(f.scope, 'correct-sleep', {
    sessionId: firstId, endedAtUtcMs: Date.parse('2026-12-28T23:30:00+08:00'),
  });
  assert.equal(overlap.ok, false);
  assert.equal(overlap.code, 'sleep-session-overlap');
  assert.equal((await f.service.view(f.scope)).sessions[0].endedAtUtcMs, n1Wake);

  const boundary = await f.service.preview(f.scope, 'correct-sleep', {
    sessionId: firstId, endedAtUtcMs: n2Start,
  });
  assert.equal(boundary.ok, true, JSON.stringify(boundary));
  assert.equal(boundary.preview.after.session.endedAtUtcMs, n2Start);
  const cancelled = f.service.cancelPreview(f.scope, boundary.previewId);
  assert.equal(cancelled.ok, true);
});

test('backfilled sleep cannot overlap an existing closed sleep timeline', async (t) => {
  const f = await makeFixture(t);
  const n1Start = Date.parse('2026-12-27T23:00:00+08:00');
  const n1Wake = Date.parse('2026-12-28T07:00:00+08:00');
  const insideClosed = Date.parse('2026-12-28T01:00:00+08:00');
  f.setClock(n1Start);
  const first = await act(f.service, f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  const firstId = first.applied.result.session.id;
  f.setClock(n1Wake);
  await act(f.service, f.scope, 'wake-sleep', {});
  f.setClock(Date.parse('2026-12-28T12:00:00+08:00'));
  const before = await f.service.view(f.scope);

  for (const timeInput of [{ startedAtUtcMs: insideClosed }, { atUtcMs: insideClosed }]) {
    const overlap = await f.service.preview(f.scope, 'start-sleep', {
      timeZone: 'Asia/Shanghai', ...timeInput,
    });
    assert.equal(overlap.ok, false, JSON.stringify(overlap));
    assert.equal(overlap.code, 'sleep-session-overlap');
    assert.equal(overlap.conflictSessionId, firstId);
  }
  assert.deepEqual((await f.service.view(f.scope)).sessions, before.sessions);

  const boundary = await f.service.preview(f.scope, 'start-sleep', {
    timeZone: 'Asia/Shanghai', startedAtUtcMs: n1Wake,
  });
  assert.equal(boundary.ok, true, JSON.stringify(boundary));
  assert.equal(boundary.preview.after.session.startedAtUtcMs, n1Wake);
  assert.equal(f.service.cancelPreview(f.scope, boundary.previewId).ok, true);
});

test('correcting an in-progress sleep cannot overlap an existing closed timeline', async (t) => {
  const f = await makeFixture(t);
  const n1Start = Date.parse('2026-12-27T23:00:00+08:00');
  const n1Wake = Date.parse('2026-12-28T07:00:00+08:00');
  const n2Start = Date.parse('2026-12-28T23:00:00+08:00');
  f.setClock(n1Start);
  const first = await act(f.service, f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  const firstId = first.applied.result.session.id;
  f.setClock(n1Wake);
  await act(f.service, f.scope, 'wake-sleep', {});
  f.setClock(n2Start);
  const second = await act(f.service, f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  const openId = second.applied.result.session.id;
  const before = await f.service.view(f.scope);

  const overlap = await f.service.preview(f.scope, 'correct-sleep', {
    sessionId: openId, startedAtUtcMs: Date.parse('2026-12-28T06:00:00+08:00'),
  });
  assert.equal(overlap.ok, false, JSON.stringify(overlap));
  assert.equal(overlap.code, 'sleep-session-overlap');
  assert.equal(overlap.conflictSessionId, firstId);
  const after = await f.service.view(f.scope);
  assert.deepEqual(after.sessions, before.sessions);
  assert.equal(after.sessions.find((session) => session.id === openId).status, 'open');

  const boundary = await f.service.preview(f.scope, 'correct-sleep', {
    sessionId: openId, startedAtUtcMs: n1Wake,
  });
  assert.equal(boundary.ok, true, JSON.stringify(boundary));
  assert.equal(boundary.preview.after.session.startedAtUtcMs, n1Wake);
  assert.equal(boundary.preview.after.session.status, 'open');
});

test('V03: an explicit life-dream copy survives 61 saved dreams and later loss of the life source', async (t) => {
  const f = await makeFixture(t, { lifeDreams: [LIFE_FIRST] });
  const initial = await f.service.view(f.scope);
  assert.equal(initial.lifeDreams.length, 1);
  assert.equal(initial.lifeDreams[0].readOnly, true);
  assert.equal(initial.lifeDreams[0].isDream, true);
  assert.equal(initial.lifeDreams[0].fact, false);

  const firstPreview = await f.service.preview(f.scope, 'save-life-dream', { lifeDreamId: 'life-first' });
  assert.equal(firstPreview.ok, true, JSON.stringify(firstPreview));
  assert.equal(firstPreview.preview.after.dream.kind, 'dream');
  assert.equal(firstPreview.preview.after.dream.isDream, true);
  assert.equal(firstPreview.preview.after.dream.fact, false);
  assert.equal(firstPreview.preview.after.dream.contentIsReality, false);
  assert.equal(firstPreview.preview.after.dream.source.kind, 'life-simulated-dream');
  assert.equal(firstPreview.preview.after.dream.source.id, 'life-first');
  assert.equal(firstPreview.preview.after.dream.sourceTimeUtcMs, LIFE_FIRST.atUtcMs);
  assert.equal(firstPreview.preview.after.dream.text, LIFE_FIRST.text);
  assert.equal(firstPreview.preview.after.dream.originSessionId, 'sess-a');
  assert.equal(fs.existsSync(f.statePath), false);

  f.setLife([{ ...LIFE_FIRST, text: '【模拟梦境】来源在预览之后改变了。' }]);
  const stale = await f.service.apply(f.scope, firstPreview.previewId, {
    confirmationToken: firstPreview.confirmationToken, confirm: true,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'preview-stale');
  assert.equal(stale.reason, 'life-dream-source-changed');
  assert.equal(fs.existsSync(f.statePath), false);

  f.setLife([LIFE_FIRST]);
  const saved = await act(f.service, f.scope, 'save-life-dream', { lifeDreamId: 'life-first' });
  const dream = saved.applied.result.dream;
  const savedId = dream.id;
  assert.equal(dream.source.kind, 'life-simulated-dream');
  assert.equal(dream.source.module, 'life');
  assert.equal(dream.source.id, 'life-first');
  assert.equal(dream.source.originalSourceKind, 'synthetic-dream-generator');
  assert.equal(dream.source.basedOnNoteId, 'j-note-1');
  assert.equal(dream.source.basedOnTopic, '摄影');
  assert.equal(dream.source.capturedAtUtcMs, T0);
  assert.equal(dream.source.atUtcMs, LIFE_FIRST.atUtcMs);
  assert.equal(dream.sourceTimeUtcMs, LIFE_FIRST.atUtcMs);
  assert.equal(dream.simulated, true);
  assert.equal(dream.imagination, true);
  assert.equal(dream.revision, 1);

  const newer = Array.from({ length: 61 }, (_, index) => ({
    id: `life-new-${index + 1}`,
    atUtcMs: T0 + index + 1,
    createdAtUtcMs: T0 + index + 1,
    text: `【模拟梦境】新的第 ${index + 1} 条。`,
    simulated: true, dream: true, fact: false,
    sourceKind: 'synthetic-dream-generator', imagination: true,
  }));
  f.setLife(newer);
  const reopened = f.reopen();
  let view = await reopened.view(f.scope);
  assert.equal(view.lifeDreams.length, 61);
  assert.equal(view.savedDreams.length, 1);
  assert.equal(view.savedDreams[0].id, savedId);
  assert.equal(view.savedDreams[0].source.id, 'life-first');
  assert.equal(view.savedDreams[0].text, LIFE_FIRST.text);
  assert.ok(!view.lifeDreams.some((item) => item.id === 'life-first'));

  for (let index = 1; index <= 60; index += 1) {
    await act(reopened, f.scope, 'save-dream', { text: `第 ${index} 条手动梦境。` });
  }
  view = await reopened.view(f.scope);
  assert.equal(view.savedDreams.length, 61);
  assert.equal(view.dreams.length, 61);
  const firstManual = view.savedDreams.find((item) => item.text === '第 1 条手动梦境。');
  assert.equal(firstManual.sourceTimeUtcMs, T0);
  const firstSaved = view.savedDreams.find((item) => item.id === savedId);
  assert.ok(firstSaved);
  assert.equal(firstSaved.text, LIFE_FIRST.text);
  assert.equal(firstSaved.source.id, 'life-first');
  assert.equal(firstSaved.fact, false);
  assert.equal(firstSaved.isDream, true);
  assert.equal(f.lifeRef.current.length, 61);
  const raw = JSON.parse(fs.readFileSync(f.statePath, 'utf8'));
  assert.equal(raw.workspaces[0].dreams.length, 61);
  assert.equal(raw.workspaces[0].dreams[0].id, savedId);

  const exported = reopened.exportScope(f.scope);
  assert.equal(exported.ok, true);
  assert.equal(exported.bundle.format, SLEEP_DREAM_EXPORT_FORMAT);
  assert.equal(exported.bundle.dreams.length, 61);
  const exportedFirst = exported.bundle.dreams.find((item) => item.id === savedId);
  assert.equal(exportedFirst.isDream, true);
  assert.equal(exportedFirst.fact, false);
  assert.equal(exportedFirst.source.id, 'life-first');
  assert.equal(exportedFirst.sourceTimeUtcMs, LIFE_FIRST.atUtcMs);
});

test('night suppression blocks automatic dreams, leaves manual saves possible, and both suppress and unsuppress undo', async (t) => {
  const f = await makeFixture(t);
  const suppress = await act(f.service, f.scope, 'suppress-night', { timeZone: 'Asia/Shanghai' });
  assert.equal(suppress.preview.nightDate, '2026-12-28');
  assert.equal(suppress.preview.preview.nightDate, '2026-12-28');
  assert.equal(suppress.preview.preview.timeZone, 'Asia/Shanghai');
  assert.equal(suppress.applied.result.directive.status, 'active');
  assert.equal(f.service.dreamRecordingAllowed(f.scope, T0), false);
  const lifeCheck = f.service.canRecordDream({ ...f.scope, atUtcMs: T0 });
  assert.equal(lifeCheck.ok, true);
  assert.equal(lifeCheck.allowed, false);
  assert.equal(lifeCheck.reason, 'dream-suppressed-tonight');
  const directHookShape = f.service.dreamRecordingAllowed({ ...f.scope, atUtcMs: T0 });
  assert.equal(directHookShape.ok, true);
  assert.equal(directHookShape.allowed, false);
  assert.equal(f.service.dreamRecordingAllowed(f.scope, Date.parse('2026-12-29T05:59:00+08:00')), false);
  assert.equal(f.service.dreamRecordingAllowed(f.scope, Date.parse('2026-12-29T06:00:00+08:00')), true);

  const manual = await act(f.service, f.scope, 'save-dream', { text: '今晚仍然可以手动记录一个梦。' });
  assert.equal(manual.applied.result.dream.isDream, true);
  assert.equal(f.service.dreamRecordingAllowed(f.scope, T0), false);
  assert.equal((await f.service.view(f.scope)).tonight.suppressionActive, true);

  const undoSuppress = await f.service.undo(f.scope, suppress.applied.actionId, { confirm: true });
  assert.equal(undoSuppress.ok, true, JSON.stringify(undoSuppress));
  assert.equal(f.service.dreamRecordingAllowed(f.scope, T0), true);
  assert.equal(f.service.canRecordDream({ ...f.scope, atUtcMs: T0 }).allowed, true);
  assert.equal(f.service.canRecordDream({ ...f.scope, atUtcMs: T0, sessionId: '' }).ok, false);
  assert.equal((await f.service.verify(f.scope, suppress.applied.actionId)).code, 'action-undone');

  const suppress2 = await act(f.service, f.scope, 'suppress-night', { timeZone: 'Asia/Shanghai' });
  const directiveId = suppress2.applied.result.directive.id;
  assert.equal(f.service.dreamRecordingAllowed(f.scope, T0), false);
  const unsuppress = await act(f.service, f.scope, 'unsuppress-night', { directiveId });
  assert.equal(unsuppress.applied.result.directive.status, 'undone');
  assert.equal(f.service.dreamRecordingAllowed(f.scope, T0), true);
  const undoUnsuppress = await f.service.undo(f.scope, unsuppress.applied.actionId, { confirm: true });
  assert.equal(undoUnsuppress.ok, true);
  assert.equal(f.service.dreamRecordingAllowed(f.scope, T0), false);
  assert.equal((await f.service.view(f.scope)).activeSuppressions.length, 1);

  const started = await act(f.service, f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(started.applied.result.session.status, 'open');
  f.setClock(T_MORNING);
  const reopened = f.reopen();
  const pendingView = await reopened.view(f.scope);
  assert.equal(pendingView.currentSession.status, 'needs-confirmation');
  assert.equal(pendingView.tonight.nightDate, '2026-12-28');
  assert.equal(pendingView.tonight.resolutionSource, 'open-session');
  assert.equal(pendingView.tonight.suppressionActive, true);
  assert.equal(reopened.dreamRecordingAllowed(f.scope, T_MORNING), false);
  await act(reopened, f.scope, 'wake-sleep', {});
  assert.equal(reopened.dreamRecordingAllowed(f.scope, T_MORNING), true);
  const afterWake = await reopened.view(f.scope);
  assert.equal(afterWake.currentSession, null);
  assert.equal(afterWake.tonight.nightDate, '2026-12-29');
  assert.equal(afterWake.tonight.suppressionActive, false);
});

test('nightDate uses the previous local date before 06:00 without an open session', async (t) => {
  const f = await makeFixture(t);
  f.setClock(Date.parse('2026-12-29T02:00:00+08:00'));
  assert.equal(nightDateFor(f.clock.t, 'Asia/Shanghai'), '2026-12-28');
  let view = await f.service.view(f.scope);
  assert.equal(view.tonight.nightDate, '2026-12-28');
  assert.equal(view.tonight.timeZone, 'Asia/Shanghai');
  assert.equal(view.tonight.resolutionSource, 'local-clock');
  const beforeSix = await f.service.preview(f.scope, 'suppress-night', { timeZone: 'Asia/Shanghai' });
  assert.equal(beforeSix.ok, true);
  assert.equal(beforeSix.preview.nightDate, '2026-12-28');
  assert.equal(f.service.cancelPreview(f.scope, beforeSix.previewId).ok, true);

  f.setClock(Date.parse('2026-12-29T06:00:00+08:00'));
  view = await f.service.view(f.scope);
  assert.equal(view.tonight.nightDate, '2026-12-29');
  const afterSix = await f.service.preview(f.scope, 'suppress-night', { timeZone: 'Asia/Shanghai' });
  assert.equal(afterSix.ok, true);
  assert.equal(afterSix.preview.nightDate, '2026-12-29');
  assert.equal(fs.existsSync(f.statePath), false);
});

test('scope isolation: same workspace other session is allowed, another workspace is denied, provenance follows the applying session', async (t) => {
  const f = await makeFixture(t);
  const saved = await act(f.service, f.scope, 'save-dream', { text: '工作区 A 的梦境', workspaceId: 'ws-b' });
  const dreamId = saved.applied.result.dream.id;
  assert.equal(saved.applied.result.dream.workspaceId, 'ws-a');
  assert.equal(saved.applied.result.dream.originSessionId, 'sess-a');

  const otherSession = await f.service.view(SCOPE_A2);
  assert.equal(otherSession.ok, true);
  assert.equal(otherSession.dreams.length, 1);
  assert.equal(otherSession.dreams[0].id, dreamId);
  const otherWorkspace = await f.service.view(SCOPE_B);
  assert.equal(otherWorkspace.ok, true);
  assert.equal(otherWorkspace.dreams.length, 0);
  assert.equal(otherWorkspace.sessions.length, 0);
  assert.equal((await f.service.view({ ...SCOPE_A, contextAudience: 'public' })).code, 'owner-audience-required');
  assert.equal((await f.service.view({ workspaceId: 'ws-a' })).code, 'scope-required');
  const crossCorrect = await f.service.preview(SCOPE_B, 'correct-dream', { dreamId, text: '别处修改' });
  assert.equal(crossCorrect.ok, false);
  assert.equal(crossCorrect.code, 'dream-not-found');
  const crossUndo = await f.service.undo(SCOPE_B, saved.applied.actionId, { confirm: true });
  assert.equal(crossUndo.ok, false);
  assert.equal(crossUndo.code, 'action-not-found');

  const preview = await f.service.preview(f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(preview.ok, true);
  const wrong = await f.service.apply(SCOPE_B, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.code, 'preview-scope-mismatch');
  assert.equal((await f.service.view(f.scope)).sessions.length, 0);
  const applied = await f.service.apply(SCOPE_A2, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.result.session.originSessionId, 'sess-b');
  assert.equal(applied.result.session.status, 'open');
  const workspaceA = await f.service.view(f.scope);
  assert.equal(workspaceA.sessions.length, 1);
  const workspaceB = await f.service.view(SCOPE_B);
  assert.equal(workspaceB.sessions.length, 0);
});

test('invalid persisted state is returned as an error and is never overwritten or reset', async (t) => {
  const cases = [
    '{"schemaVersion":1,"revision":0,"workspaces":',
    JSON.stringify({ schemaVersion: 99, revision: 0, workspaces: [] }),
    JSON.stringify({
      schemaVersion: 1, revision: 0,
      workspaces: [{
        workspaceId: 'ws-a', contextAudience: 'owner', revision: 0,
        createdAtUtcMs: T0, updatedAtUtcMs: T0,
        settings: { sleepTrackingEnabled: true, updatedAtUtcMs: null, updatedByActionId: null },
        sessions: [{ id: 'broken' }], dreams: [], directives: [], actions: [],
      }],
    }),
  ];
  for (const content of cases) {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-b-invalid-'));
    t.after(() => fsp.rm(dir, { recursive: true, force: true }));
    const statePath = path.join(dir, 'sleep-dream-state.json');
    await fsp.writeFile(statePath, content, 'utf8');
    const service = createSleepDreamService({ statePath, now: () => T0 });
    const viewed = await service.view(SCOPE_A);
    assert.equal(viewed.ok, false);
    assert.match(viewed.code, /^sleep-dream-state-/);
    const previewed = await service.preview(SCOPE_A, 'start-sleep', { timeZone: 'Asia/Shanghai' });
    assert.equal(previewed.ok, false);
    assert.match(previewed.code, /^sleep-dream-state-/);
    const exported = service.exportScope(SCOPE_A);
    assert.equal(exported.ok, false);
    assert.equal(await fsp.readFile(statePath, 'utf8'), content);
    assert.deepEqual(await fsp.readdir(dir), ['sleep-dream-state.json']);
  }
});

test('view exposes read-only routine, life and legacy adapters without creating state', async (t) => {
  const routine = {
    ...ROUTINE,
    legacy: { available: true, status: 'ok', sleepAt: '23:00', wakeAt: '07:00', date: '2026-12-28' },
  };
  const f = await makeFixture(t, {
    routine,
    lifeDreams: [LIFE_FIRST],
    legacy: { ok: true, dream: 'legacy dream', sleep_quality: 'fair' },
  });
  const view = await f.service.view(f.scope);
  assert.equal(view.ok, true);
  assert.equal(view.routineReference.available, true);
  assert.equal(view.routineReference.status, 'valid');
  assert.equal(view.routineReference.plannedOnly, true);
  assert.equal(view.routineReference.recorded, false);
  assert.equal(view.routineReference.sleepAt, '23:00');
  assert.equal(view.routineReference.wakeAt, '07:00');
  assert.equal(view.routineReference.timeZone, 'Asia/Shanghai');
  assert.equal(view.routineReference.phase, 'sleep-window');
  assert.equal(view.routineReference.plannedWindowActive, true);
  assert.equal(view.legacy.available, true);
  assert.equal(view.legacy.readOnly, true);
  assert.equal(view.legacy.subject, 'unconfirmed');
  assert.equal(view.legacy.migrated, false);
  assert.equal(view.legacy.dream, 'legacy dream');
  assert.equal(view.legacy.sleep_quality, 'fair');
  assert.equal(view.lifeDreams.length, 1);
  assert.equal(view.lifeDreams[0].readOnly, true);
  assert.equal(view.lifeDreams[0].text, LIFE_FIRST.text);
  assert.equal(view.lifeDreams[0].isDream, true);
  assert.equal(view.lifeDreams[0].contentIsReality, false);
  assert.equal(view.lifeDreams[0].sourceTimeUtcMs, LIFE_FIRST.atUtcMs);
  assert.equal(view.lifeDreamsStatus.available, true);
  assert.ok(f.calls.routine >= 1);
  assert.ok(f.calls.life >= 1);
  assert.equal(f.calls.legacy, 1);
  assert.equal(fs.existsSync(f.statePath), false);
});

test('a life-scope-mismatch adapter response is unavailable, not an empty success, and manual B still works', async (t) => {
  const f = await makeFixture(t, {
    readLifeDreams: async () => ({
      ok: true, available: false, reason: 'life-scope-mismatch', dreams: [], count: 0,
    }),
  });
  const view = await f.service.view(f.scope);
  assert.equal(view.ok, true);
  assert.deepEqual(view.lifeDreams, []);
  assert.equal(view.lifeDreamsStatus.available, false);
  assert.equal(view.lifeDreamsStatus.code, 'life-scope-mismatch');
  const source = await f.service.preview(f.scope, 'save-life-dream', { lifeDreamId: 'life-first' });
  assert.equal(source.ok, false);
  assert.equal(source.code, 'life-source-unavailable');
  const manual = await act(f.service, f.scope, 'save-dream', { text: '手动记录不依赖 life。' });
  assert.equal(manual.applied.result.dream.source.kind, 'manual');
  assert.equal((await f.service.view(f.scope)).dreams.length, 1);
});

test('manual B works with no adapters at all', async (t) => {
  const f = await makeFixture(t, { noAdapters: true });
  const initial = await f.service.view(f.scope);
  assert.equal(initial.ok, true);
  assert.equal(initial.routineReference.available, false);
  assert.equal(initial.routineReference.recorded, false);
  assert.equal(initial.lifeDreams.length, 0);
  assert.equal(initial.lifeDreamsStatus.available, false);
  assert.equal(initial.legacy.available, false);
  assert.equal(initial.legacy.readOnly, true);
  assert.equal(initial.sleepTrackingEnabled, true);
  const wrongSubject = await f.service.preview(f.scope, 'save-dream', {
    text: '不是这个主体的梦。', subject: 'user',
  });
  assert.equal(wrongSubject.ok, false);
  assert.equal(wrongSubject.code, 'unsupported-subject');
  await act(f.service, f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  f.setClock(T_MORNING);
  await act(f.service, f.scope, 'wake-sleep', {});
  const saved = await act(f.service, f.scope, 'save-dream', { text: '没有适配器时的梦境。' });
  assert.equal(saved.applied.result.dream.kind, 'dream');
  assert.equal(saved.applied.result.dream.isDream, true);
  assert.equal((await f.service.view(f.scope)).sessions.length, 1);
});

test('export and import roundtrip preserves sessions, labels, revisions, share drafts, directives and the sleep setting', async (t) => {
  const sourceFixture = await makeFixture(t);
  const started = await act(sourceFixture.service, sourceFixture.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  const sessionId = started.applied.result.session.id;
  sourceFixture.setClock(T_MORNING);
  await act(sourceFixture.service, sourceFixture.scope, 'wake-sleep', {});
  const d1 = await act(sourceFixture.service, sourceFixture.scope, 'save-dream', {
    text: '第一段梦。', sourceTimeUtcMs: T0 - 10_000,
  });
  const dream1Id = d1.applied.result.dream.id;
  await act(sourceFixture.service, sourceFixture.scope, 'prepare-share-draft', {
    dreamId: dream1Id, text: '一段准备分享的本地草稿。',
  });
  await act(sourceFixture.service, sourceFixture.scope, 'correct-dream', {
    dreamId: dream1Id, text: '第一段梦（修正）。', reason: '核对',
  });
  const d2 = await act(sourceFixture.service, sourceFixture.scope, 'save-dream', { text: '第二段梦。' });
  const dream2Id = d2.applied.result.dream.id;
  await act(sourceFixture.service, sourceFixture.scope, 'archive-dream', { dreamId: dream2Id });
  await act(sourceFixture.service, sourceFixture.scope, 'suppress-night', { timeZone: 'Asia/Shanghai' });
  await act(sourceFixture.service, sourceFixture.scope, 'set-sleep-enabled', { enabled: false });
  const exported = sourceFixture.service.exportScope(sourceFixture.scope);
  assert.equal(exported.ok, true);
  const bundle = exported.bundle;
  assert.equal(bundle.format, SLEEP_DREAM_EXPORT_FORMAT);
  assert.equal(bundle.schemaVersion, 1);
  assert.equal(bundle.workspaceId, 'ws-a');
  assert.equal(bundle.contextAudience, 'owner');
  assert.equal(bundle.sleepTrackingEnabled, false);
  assert.equal(bundle.sessions.length, 1);
  assert.equal(bundle.sessions[0].id, sessionId);
  assert.equal(bundle.sessions[0].status, 'closed');
  assert.equal(bundle.dreams.length, 2);
  assert.equal(bundle.dreams.find((item) => item.id === dream1Id).isDream, true);
  assert.equal(bundle.dreams.find((item) => item.id === dream1Id).fact, false);
  assert.equal(bundle.dreams.find((item) => item.id === dream1Id).contentIsReality, false);
  assert.equal(bundle.dreams.find((item) => item.id === dream1Id).shareDraft.text, '一段准备分享的本地草稿。');
  assert.equal(bundle.dreams.find((item) => item.id === dream1Id).revisions.length, 3);
  assert.equal(bundle.dreams.find((item) => item.id === dream2Id).status, 'archived');
  assert.equal(bundle.directives.length, 1);
  assert.equal(bundle.directives[0].status, 'active');
  assert.equal('actions' in bundle, false);
  assert.equal('previews' in bundle, false);

  const target = await makeFixture(t);
  target.setClock(T_MORNING);
  const preview = await target.service.previewImport(target.scope, bundle);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(fs.existsSync(target.statePath), false);
  assert.equal(preview.preview.import.added.sessions.length, 1);
  assert.equal(preview.preview.import.added.dreams.length, 2);
  assert.equal(preview.preview.import.added.directives.length, 1);
  assert.equal(preview.preview.import.settingsWillChange, true);

  const wrongWorkspace = await target.service.previewImport(SCOPE_B, bundle);
  assert.equal(wrongWorkspace.ok, false);
  assert.equal(wrongWorkspace.code, 'import-workspace-mismatch');
  const noConfirm = await target.service.applyImport(target.scope, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: false,
  });
  assert.equal(noConfirm.ok, false);
  assert.equal(noConfirm.code, 'confirmation-required');
  assert.equal(fs.existsSync(target.statePath), false);
  const imported = await target.service.applyImport(target.scope, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(imported.ok, true, JSON.stringify(imported));
  assert.equal(imported.readBack, true);
  assert.equal(imported.result.imported.sessions, 1);
  assert.equal(imported.result.imported.dreams, 2);
  assert.equal(imported.result.imported.directives, 1);
  assert.equal(imported.result.settingsChanged, true);
  assert.equal((await target.service.verify(target.scope, imported.actionId)).verified, true);
  const view = await target.service.view(target.scope);
  assert.equal(view.sleepTrackingEnabled, false);
  assert.equal(view.sessions.length, 1);
  assert.equal(view.sessions[0].id, sessionId);
  assert.equal(view.sessions[0].status, 'closed');
  assert.equal(view.dreams.length, 2);
  assert.equal(view.directives.length, 1);
  const restored1 = view.dreams.find((item) => item.id === dream1Id);
  assert.equal(restored1.isDream, true);
  assert.equal(restored1.fact, false);
  assert.equal(restored1.contentIsReality, false);
  assert.equal(restored1.text, '第一段梦（修正）。');
  assert.equal(restored1.shareDraft.text, '一段准备分享的本地草稿。');
  assert.equal(restored1.shareDraft.isDream, true);
  assert.equal(restored1.revisions.length, 3);
  assert.equal(restored1.source.kind, 'manual');
  assert.equal(view.dreams.find((item) => item.id === dream2Id).status, 'archived');

  const reimportPreview = await target.service.previewImport(target.scope, bundle);
  assert.equal(reimportPreview.ok, true, JSON.stringify(reimportPreview));
  assert.equal(reimportPreview.preview.import.added.sessions.length, 0);
  assert.equal(reimportPreview.preview.import.added.dreams.length, 0);
  assert.equal(reimportPreview.preview.import.added.directives.length, 0);
  assert.ok(reimportPreview.preview.warnings.includes('already-present-skipped'));
  const reimported = await target.service.applyImport(target.scope, reimportPreview.previewId, {
    confirmationToken: reimportPreview.confirmationToken, confirm: true,
  });
  assert.equal(reimported.ok, true, JSON.stringify(reimported));
  const afterReimport = await target.service.view(target.scope);
  assert.equal(afterReimport.sessions.length, 1);
  assert.equal(afterReimport.dreams.length, 2);
  assert.equal(afterReimport.directives.length, 1);

  const badBundle = structuredClone(bundle);
  badBundle.dreams[0].isDream = false;
  const rejected = await target.service.previewImport(target.scope, badBundle);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, 'invalid-import-bundle');
  assert.equal((await target.service.view(target.scope)).dreams.length, 2);
});

test('import conflicts do not overwrite an existing dream', async (t) => {
  const sourceFixture = await makeFixture(t);
  const saved = await act(sourceFixture.service, sourceFixture.scope, 'save-dream', { text: '源梦境。' });
  const bundle = sourceFixture.service.exportScope(sourceFixture.scope).bundle;
  const dreamId = saved.applied.result.dream.id;

  const target = await makeFixture(t);
  const firstPreview = await target.service.previewImport(target.scope, bundle);
  assert.equal(firstPreview.ok, true, JSON.stringify(firstPreview));
  const firstApply = await target.service.applyImport(target.scope, firstPreview.previewId, {
    confirmationToken: firstPreview.confirmationToken, confirm: true,
  });
  assert.equal(firstApply.ok, true, JSON.stringify(firstApply));
  await act(target.service, target.scope, 'correct-dream', { dreamId, text: '目标本地修改。' });
  const before = fs.readFileSync(target.statePath, 'utf8');
  const conflict = await target.service.previewImport(target.scope, bundle);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'import-conflict');
  assert.ok(conflict.conflicts.some((item) => item.kind === 'dream' && item.id === dreamId));
  assert.equal(fs.readFileSync(target.statePath, 'utf8'), before);
  assert.equal((await target.service.view(target.scope)).dreams.find((item) => item.id === dreamId).text, '目标本地修改。');
});

test('undoing an import removes only its created records and restores the prior setting', async (t) => {
  const sourceFixture = await makeFixture(t);
  await act(sourceFixture.service, sourceFixture.scope, 'save-dream', { text: '导入的梦。' });
  await act(sourceFixture.service, sourceFixture.scope, 'set-sleep-enabled', { enabled: false });
  const bundle = sourceFixture.service.exportScope(sourceFixture.scope).bundle;
  const importedDreamId = bundle.dreams[0].id;

  const target = await makeFixture(t);
  const preview = await target.service.previewImport(target.scope, bundle);
  const imported = await target.service.applyImport(target.scope, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(imported.ok, true, JSON.stringify(imported));
  const independent = await act(target.service, target.scope, 'save-dream', { text: '导入之后的新梦。' });
  const independentId = independent.applied.result.dream.id;
  let view = await target.service.view(target.scope);
  assert.equal(view.sleepTrackingEnabled, false);
  assert.equal(view.dreams.length, 2);
  assert.equal((await target.service.verify(target.scope, imported.actionId)).verified, true);

  const undone = await target.service.undo(target.scope, imported.actionId, { confirm: true });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  view = await target.service.view(target.scope);
  assert.equal(view.sleepTrackingEnabled, true);
  assert.equal(view.dreams.length, 1);
  assert.equal(view.dreams[0].id, independentId);
  assert.ok(!view.dreams.some((item) => item.id === importedDreamId));
  assert.equal((await target.service.verify(target.scope, imported.actionId)).code, 'action-undone');
});

test('importing an exported open sleep becomes needs-confirmation and blocks a new start', async (t) => {
  const sourceFixture = await makeFixture(t);
  const started = await act(sourceFixture.service, sourceFixture.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  const sessionId = started.applied.result.session.id;
  const bundle = sourceFixture.service.exportScope(sourceFixture.scope).bundle;
  assert.equal(bundle.sessions[0].status, 'open');

  const target = await makeFixture(t);
  const preview = await target.service.previewImport(target.scope, bundle);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.ok(preview.preview.warnings.includes('open-sleep-normalized-to-needs-confirmation'));
  assert.ok(preview.preview.import.normalizedOpenSessions.includes(sessionId));
  const imported = await target.service.applyImport(target.scope, preview.previewId, {
    confirmationToken: preview.confirmationToken, confirm: true,
  });
  assert.equal(imported.ok, true, JSON.stringify(imported));
  assert.ok(imported.result.normalizedOpenSessions.includes(sessionId));
  const view = await target.service.view(target.scope);
  assert.equal(view.currentSession.id, sessionId);
  assert.equal(view.currentSession.status, 'needs-confirmation');
  assert.equal(view.currentSession.endedAtUtcMs, null);
  assert.equal(view.currentSession.startedAtUtcMs, T0);
  assert.equal(view.currentSession.originSessionId, 'sess-a');
  const duplicate = await target.service.preview(target.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  assert.equal(duplicate.ok, true);
  assert.ok(duplicate.preview.warnings.includes('sleep-needs-confirmation'));
  assert.equal(duplicate.preview.after.session.id, sessionId);
});

test('B writes only its own state file and has no timer, network, H, I or C integration', async (t) => {
  const f = await makeFixture(t);
  const sentinels = {
    'rhythm.json': '{"dream":"keep me"}',
    'h-memory.sqlite': 'sentinel-h',
    'persona-state.json': 'sentinel-i',
    'c-user-mood.json': 'sentinel-c',
    'f-diary.json': 'sentinel-f',
  };
  for (const [name, content] of Object.entries(sentinels)) {
    fs.writeFileSync(path.join(f.dir, name), content, 'utf8');
  }
  await act(f.service, f.scope, 'start-sleep', { timeZone: 'Asia/Shanghai' });
  f.setClock(T_MORNING);
  await act(f.service, f.scope, 'wake-sleep', {});
  const dream = await act(f.service, f.scope, 'save-dream', { text: '只写入 B 的梦。' });
  await act(f.service, f.scope, 'prepare-share-draft', { dreamId: dream.applied.result.dream.id });
  const files = fs.readdirSync(f.dir).sort();
  assert.deepEqual(files, [...Object.keys(sentinels), 'sleep-dream-state.json'].sort());
  for (const [name, content] of Object.entries(sentinels)) {
    assert.equal(fs.readFileSync(path.join(f.dir, name), 'utf8'), content);
  }
  const raw = JSON.parse(fs.readFileSync(f.statePath, 'utf8'));
  assert.equal(raw.workspaces[0].sessions.length, 1);
  assert.equal(raw.workspaces[0].dreams.length, 1);
  assert.equal(raw.workspaces[0].sessions[0].originSessionId, 'sess-a');
  assert.equal(raw.workspaces[0].dreams[0].originSessionId, 'sess-a');

  const serviceSource = await fsp.readFile(new URL('../src/host/sleep-dream-service.js', import.meta.url), 'utf8');
  assert.doesNotMatch(serviceSource, /\b(?:setTimeout|setInterval)\s*\(/);
  assert.doesNotMatch(serviceSource, /\bfetch\s*\(/);
  assert.doesNotMatch(serviceSource, /from\s+['"][^'"]*(?:h-memory|c-mood|persona-service|f-diary|g-proactive|autonomous-life)/);
  assert.match(serviceSource, /createSleepDreamService/);
});
