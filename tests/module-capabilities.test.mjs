import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODULES } from '../src/core/modules.js';
import {
  MODULE_CAPABILITY_STAGE_IDS,
  MODULE_CAPABILITY_STAGES,
  buildModuleStatusSnapshot,
  moduleCapabilityStage,
  summarizeModuleStages,
} from '../src/core/module-capabilities.js';
import { createCMoodService } from '../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../src/host/c-mood-workspace.js';
import { cMoodLedgerPaths } from '../src/host/c-mood-store.js';

test('A–J have one shared four-stage vocabulary and the manifest is its canonical source', () => {
  assert.deepEqual([...MODULE_CAPABILITY_STAGE_IDS], ['planned', 'research', 'partial', 'implemented']);
  assert.equal(MODULES.length, 10);
  for (const module of MODULES) {
    assert.ok(MODULE_CAPABILITY_STAGE_IDS.includes(module.capabilityStage), module.id);
    assert.ok(moduleCapabilityStage(module), module.id);
    assert.ok(module.summary.zh.length > 0 && module.summary.en.length > 0, module.id);
  }
  assert.deepEqual(summarizeModuleStages(), { planned: 0, research: 0, partial: 6, implemented: 4 });
  assert.equal(MODULE_CAPABILITY_STAGES.implemented.label.zh, '已实现');
  assert.equal(MODULE_CAPABILITY_STAGES.planned.label.en, 'Planned');
});

test('unreadable A heartbeat state is unknown, not disabled; real phases map to authorization/runtime separately', () => {
  let status = buildModuleStatusSnapshot({ heartbeatRuntime: null });
  assert.equal(status.A.capabilityStage, 'implemented');
  assert.equal(status.A.enablement, 'not-exposed');
  assert.equal(status.A.authorization, 'unknown');
  assert.equal(status.A.runtime, 'unknown');

  status = buildModuleStatusSnapshot({ heartbeatRuntime: { phase: 'active', authorization: { status: 'active' } } });
  assert.equal(status.A.authorization, 'active');
  assert.equal(status.A.runtime, 'running');
  assert.equal(status.A.enablement, 'not-exposed'); // no invented module toggle

  status = buildModuleStatusSnapshot({ heartbeatRuntime: { phase: 'paused', authorization: { status: 'paused' } } });
  assert.equal(status.A.authorization, 'paused');
  assert.equal(status.A.runtime, 'paused');

  status = buildModuleStatusSnapshot({ heartbeatRuntime: { phase: 'off', reason: 'not-authorized', authorization: null } });
  assert.equal(status.A.authorization, 'none');
  assert.equal(status.A.runtime, 'off');

  status = buildModuleStatusSnapshot({ heartbeatRuntime: { phase: 'needs-attention', reason: 'ledger-invalid', authorization: null } });
  assert.equal(status.A.authorization, 'unknown');
  assert.equal(status.A.runtime, 'attention');
});

test('C reads its current state: Agent self-state defaults to disabled, user self-report remains available; other modules are not disabled', () => {
  let status = buildModuleStatusSnapshot({ cMood: null });
  assert.equal(status.C.capabilityStage, 'implemented');
  assert.equal(status.C.enablement, 'unknown');
  assert.equal(status.C.runtime, 'unknown');
  assert.equal(status.C.authorization, 'per-action');

  status = buildModuleStatusSnapshot({ cMood: { ok: true, user: { status: 'missing' }, agent: { status: 'missing', enabled: false } } });
  assert.equal(status.C.enablement, 'c-agent-disabled');
  assert.equal(status.C.runtime, 'local-ready');
  assert.equal(status.C.authorization, 'per-action');

  status = buildModuleStatusSnapshot({ cMood: { ok: true, user: { status: 'ok' }, agent: { status: 'ok', enabled: true } } });
  assert.equal(status.C.enablement, 'c-agent-enabled');
  assert.equal(status.C.runtime, 'local-ready');
  for (const id of ['B', 'D', 'E']) {
    assert.equal(status[id].enablement, 'unknown');
    assert.equal(status[id].authorization, 'per-action');
    assert.equal(status[id].runtime, 'unknown');
    assert.notEqual(status[id].runtime, 'disabled');
  }
  const bde = buildModuleStatusSnapshot({
    sleepDream: { ok: true, sleepTrackingEnabled: true, currentSession: null, savedDreamCount: 2, lifeDreamCount: 0 },
    dayPlan: { ok: true, planCount: 3, activePlanCount: 2, pausedPlanCount: 1, draftProposalCount: 1, interestCount: 1 },
    dateOccasion: { ok: true, eventCount: 2, hiddenCount: 1, candidateCount: 1, reminderEligibleCount: 1 },
  });
  for (const id of ['B', 'D', 'E']) {
    assert.equal(bde[id].enablement, 'local-manual');
    assert.equal(bde[id].authorization, 'per-action');
    assert.equal(bde[id].runtime, 'local-ready');
  }
  assert.equal(status.H.enablement, 'unknown');
  assert.equal(status.H.authorization, 'per-action');
  assert.equal(status.H.runtime, 'unknown');
  assert.equal(status.G.capabilityStage, 'partial');
  assert.equal(status.G.enablement, 'unknown');
  assert.equal(status.F.capabilityStage, 'implemented');
  assert.equal(status.F.enablement, 'unknown');
  assert.equal(status.F.runtime, 'unknown');
  assert.equal(status.F.authorization, 'per-action');
});

test('I distinguishes saved, attached and verified instead of treating saved text as effective', () => {
  let status = buildModuleStatusSnapshot({ persona: null });
  assert.equal(status.I.runtime, 'unknown');
  assert.equal(status.I.saved, null);
  status = buildModuleStatusSnapshot({ persona: { ok: true, hasContent: false } });
  assert.equal(status.I.runtime, 'empty');
  assert.equal(status.I.saved, false);
  status = buildModuleStatusSnapshot({ persona: { ok: true, hasContent: true, attached: false, verified: false } });
  assert.equal(status.I.runtime, 'saved');
  status = buildModuleStatusSnapshot({ persona: { ok: true, hasContent: true, attached: true, verified: false } });
  assert.equal(status.I.runtime, 'attached');
  status = buildModuleStatusSnapshot({ persona: { ok: true, hasContent: true, attached: true, verified: true } });
  assert.equal(status.I.runtime, 'verified');
  assert.equal(status.I.verified, true);
});

test('UI-004: a corrupt/unreadable/abnormal Agent mood ledger makes enablement unknown, never disabled', () => {
  for (const badStatus of ['invalid-json', 'unreadable', 'incompatible-version', 'invalid-ledger', 'workspace-mismatch']) {
    const status = buildModuleStatusSnapshot({
      cMood: { ok: true, user: { status: 'ok' }, agent: { status: badStatus } },
    });
    assert.equal(status.C.enablement, 'unknown', badStatus);
    assert.equal(status.C.runtime, 'attention', badStatus);
    assert.notEqual(status.C.enablement, 'c-agent-disabled', badStatus);
  }
  // Positive controls: only valid ok or confirmed missing ledgers can determine enablement.
  assert.equal(buildModuleStatusSnapshot({ cMood: { ok: true, user: { status: 'ok' }, agent: { status: 'ok', enabled: false } } }).C.enablement, 'c-agent-disabled');
  assert.equal(buildModuleStatusSnapshot({ cMood: { ok: true, user: { status: 'ok' }, agent: { status: 'missing' } } }).C.enablement, 'c-agent-disabled');
  assert.equal(buildModuleStatusSnapshot({ cMood: { ok: true, user: { status: 'ok' }, agent: { status: 'ok', enabled: true } } }).C.enablement, 'c-agent-enabled');
});

test('UI-004 integration: corrupt Agent ledger on disk yields agent.status invalid-json and C enablement unknown', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-ui004-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const dataRoot = path.join(dir, 'state');
  const workspace = makeWorkspaceIdentity(dir, 'UI-004');
  const service = createCMoodService({ dataRoot });
  let view = await service.view(workspace);
  assert.equal(view.agent.status, 'missing');
  assert.equal(buildModuleStatusSnapshot({ cMood: view }).C.enablement, 'c-agent-disabled');
  const agentFile = cMoodLedgerPaths(dataRoot, workspace).agent;
  await fsp.mkdir(path.dirname(agentFile), { recursive: true });
  await fsp.writeFile(agentFile, '{ this is not JSON', 'utf8');
  view = await service.view(workspace);
  assert.equal(view.ok, true);
  assert.equal(view.agent.status, 'invalid-json');
  const status = buildModuleStatusSnapshot({ cMood: view });
  assert.equal(status.C.enablement, 'unknown');
  assert.equal(status.C.runtime, 'attention');
});

test('the old uniform “documented / not connected” module hardcode is removed from the Dashboard template', async () => {
  const source = await fs.readFile(new URL('../src/client/index.js', import.meta.url), 'utf8');
  assert.equal(source.includes("'module.status'"), false);
  assert.equal(source.includes("'文档协议 · 未接入'"), false);
  assert.equal(source.includes("'Documented · not connected'"), false);
  assert.match(source, /module\.capabilityStage/);
  assert.match(source, /module\.field\.runtime/);
  assert.match(source, /const agentKnown = agent\?\.status === 'ok' \|\| agent\?\.status === 'missing';/);
  assert.match(source, /t\('mood\.agentEnableUnknown'\)/);
});
