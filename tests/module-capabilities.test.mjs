import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { MODULES } from '../src/core/modules.js';
import {
  MODULE_CAPABILITY_STAGE_IDS,
  MODULE_CAPABILITY_STAGES,
  buildModuleStatusSnapshot,
  moduleCapabilityStage,
  summarizeModuleStages,
} from '../src/core/module-capabilities.js';

test('A–H have one shared four-stage vocabulary and the manifest is its canonical source', () => {
  assert.deepEqual([...MODULE_CAPABILITY_STAGE_IDS], ['planned', 'research', 'partial', 'implemented']);
  assert.equal(MODULES.length, 8);
  for (const module of MODULES) {
    assert.ok(MODULE_CAPABILITY_STAGE_IDS.includes(module.capabilityStage), module.id);
    assert.ok(moduleCapabilityStage(module), module.id);
    assert.ok(module.summary.zh.length > 0 && module.summary.en.length > 0, module.id);
  }
  assert.deepEqual(summarizeModuleStages(), { planned: 1, research: 2, partial: 3, implemented: 2 });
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
  for (const id of ['B', 'D', 'E', 'F', 'G', 'H']) {
    assert.equal(status[id].enablement, 'not-exposed');
    assert.equal(status[id].authorization, 'not-applicable');
    assert.equal(status[id].runtime, 'not-applicable');
    assert.notEqual(status[id].runtime, 'disabled');
  }
});

test('the old uniform “documented / not connected” module hardcode is removed from the Dashboard template', async () => {
  const source = await fs.readFile(new URL('../src/client/index.js', import.meta.url), 'utf8');
  assert.equal(source.includes("'module.status'"), false);
  assert.equal(source.includes("'文档协议 · 未接入'"), false);
  assert.equal(source.includes("'Documented · not connected'"), false);
  assert.match(source, /module\.capabilityStage/);
  assert.match(source, /module\.field\.runtime/);
});
