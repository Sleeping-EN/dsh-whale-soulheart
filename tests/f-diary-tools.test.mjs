import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFDiaryService } from '../src/host/f-diary-service.js';
import { createSoulheartFDiaryTools } from '../src/host/f-diary-tools.js';

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'soulheart-f-diary-tools-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const approvals = []; let approvalOutcome = 'rejected';
  const fDiary = createFDiaryService({ statePath: path.join(dir, 'f-diary.json') });
  const ctx = { get(name) { return name === 'approval' ? { request: async (request) => { approvals.push(request); return approvalOutcome; } } : undefined; } };
  const moodWorkspaces = { forSession: async (session) => session?.id === 'sess-a' || session?.id === 'sess-b' ? { id: 'ws-a', title: 'test workspace' } : null };
  const tools = createSoulheartFDiaryTools({ ctx, fDiary, moodWorkspaces });
  const byName = Object.fromEntries(tools.definitions.map((entry) => [entry.name, entry]));
  const execA = { agent: { session: { id: 'sess-a' } }, callId: 'call-a' };
  const execB = { agent: { session: { id: 'sess-b' } }, callId: 'call-b' };
  return { dir, fDiary, approvals, byName, execA, execB, setOutcome: (value) => { approvalOutcome = value; } };
}

test('F diary Agent tools: no model-supplied scope; only the trusted exec session; preview never writes or exposes confirmation tokens; apply uses Host approval', async (t) => {
  const f = await fixture(t);
  const names = ['soulheart_diary_view', 'soulheart_diary_preview', 'soulheart_diary_apply', 'soulheart_diary_cancel'];
  for (const name of names) assert.equal(Boolean(f.byName[name]), true, name);
  for (const name of names) {
    const properties = f.byName[name].parameters.properties ?? {};
    for (const forbidden of ['workspaceId', 'sessionId', 'contextAudience', 'audience']) {
      assert.equal(properties[forbidden], undefined, `${name} must not accept ${forbidden}`);
    }
  }
  assert.equal((await f.byName.soulheart_diary_view.execute({}, {})).code, 'session-identity-required');
  assert.equal((await f.byName.soulheart_diary_view.execute({}, { agent: {} })).code, 'session-identity-required');
  assert.equal((await f.byName.soulheart_diary_view.execute({}, { agent: { session: { id: 'unknown' } } })).code, 'workspace-unavailable');
  assert.equal((await f.byName.soulheart_diary_view.execute({}, f.execA)).entries.length, 0);
  assert.equal(f.approvals.length, 0);

  const preview = await f.byName.soulheart_diary_preview.execute({ action: 'add', perspective: 'observation', body: 'TOOL_PRIVATE_A' }, f.execA);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.wrote, false);
  assert.equal(preview.approvalRequired, true);
  assert.equal(Object.prototype.hasOwnProperty.call(preview, 'confirmationToken'), false);
  assert.equal(JSON.stringify(preview).includes('confirmationToken'), false);
  assert.equal((await f.byName.soulheart_diary_view.execute({}, f.execA)).entries.length, 0, 'preview must not write');
  assert.equal((await f.byName.soulheart_diary_view.execute({}, f.execB)).entries.length, 0);

  const denied = await f.byName.soulheart_diary_apply.execute({ planId: preview.planId, confirm: true }, f.execA);
  assert.equal(denied.code, 'approval-not-granted');
  assert.equal(f.approvals.length, 1);
  assert.equal(f.approvals[0].toolName, 'soulheart_diary_apply');
  assert.equal(f.approvals[0].agent, f.execA.agent);
  assert.equal((await f.byName.soulheart_diary_view.execute({}, f.execA)).entries.length, 0, 'rejected approval must not write');

  const cross = await f.byName.soulheart_diary_apply.execute({ planId: preview.planId }, f.execB);
  assert.equal(cross.ok, false);
  assert.equal(f.approvals.length, 1, 'a plan from another session never reaches approval or the service');

  f.setOutcome('allowed-once');
  const applied = await f.byName.soulheart_diary_apply.execute({ planId: preview.planId }, f.execA);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.entry.body, 'TOOL_PRIVATE_A');
  assert.equal(f.approvals.length, 2);
  const entriesA = (await f.byName.soulheart_diary_view.execute({}, f.execA)).entries;
  assert.equal(entriesA.length, 1);
  assert.equal(entriesA[0].body, 'TOOL_PRIVATE_A');
  assert.deepEqual(entriesA[0].audience, ['session:sess-a']);
  assert.equal((await f.byName.soulheart_diary_view.execute({}, f.execB)).entries.length, 0, 'another session cannot read session-local diary entries');
});

test('F diary Agent tools: reflect stays in the same session; a plan is cancelled without write and cannot be applied after cancel', async (t) => {
  const f = await fixture(t);
  f.setOutcome('allowed-once');
  const parentPreview = await f.byName.soulheart_diary_preview.execute({ action: 'add', perspective: 'observation', body: 'TOOL_PARENT' }, f.execA);
  assert.equal(parentPreview.ok, true);
  const parent = await f.byName.soulheart_diary_apply.execute({ planId: parentPreview.planId }, f.execA);
  assert.equal(parent.ok, true, JSON.stringify(parent));
  const reflectPreview = await f.byName.soulheart_diary_preview.execute({ action: 'reflect', parentId: parent.entry.id, perspective: 'inference', body: 'TOOL_REFLECTION' }, f.execA);
  assert.equal(reflectPreview.ok, true, JSON.stringify(reflectPreview));
  const reflection = await f.byName.soulheart_diary_apply.execute({ planId: reflectPreview.planId }, f.execA);
  assert.equal(reflection.ok, true, JSON.stringify(reflection));
  assert.equal(reflection.entry.parentId, parent.entry.id);
  assert.deepEqual(reflection.entry.audience, ['session:sess-a']);
  const crossParent = await f.byName.soulheart_diary_preview.execute({ action: 'reflect', parentId: parent.entry.id, perspective: 'inference', body: 'CROSS' }, f.execB);
  assert.equal(crossParent.ok, false, 'another session cannot reflect on this parent');

  const pending = await f.byName.soulheart_diary_preview.execute({ action: 'add', perspective: 'feeling', body: 'CANCEL_ME' }, f.execA);
  const cancelled = await f.byName.soulheart_diary_cancel.execute({ planId: pending.planId }, f.execA);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.wrote, false);
  const afterCancel = await f.byName.soulheart_diary_apply.execute({ planId: pending.planId }, f.execA);
  assert.equal(afterCancel.ok, false);
  assert.equal((await f.byName.soulheart_diary_view.execute({}, f.execA)).entries.length, 2);
});
