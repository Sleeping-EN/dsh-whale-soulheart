import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHostSessionAccess } from '../src/host/a-session-context.js';
import { buildHeartbeatSessionReport } from '../src/host/a-heartbeat-sessions.js';
import { createAHeartbeatService } from '../src/host/a-heartbeat-service.js';

const ROOT = path.resolve(import.meta.dirname, '..');

function ctxWith(sources) {
  return {
    get(name) {
      if (name === 'sessionQuery') return sources.query;
      if (name === 'sessions') return sources.sessions;
      if (name === 'sessionPersistence') return sources.persistence;
      return undefined;
    },
  };
}

test('R2-02: the Host session access merges every supported source, dedupes ids and keeps failed sources visible', async () => {
  const sessions = createHostSessionAccess(ctxWith({
    query: {
      listSessions: async () => [
        { header: { id: 'session-a' }, live: true, persisted: true },
        { header: { id: 'session-b' }, live: false, persisted: true },
      ],
    },
    sessions: {
      list: () => [
        { id: 'session-a', header: { id: 'session-a' } },
        { id: 'qq-online-session', header: { id: 'qq-online-session' } },
      ],
    },
    persistence: {
      list: async () => [
        { header: { id: 'session-b' } },
        { header: { id: 'persisted-only' } },
      ],
    },
  }));

  const inspected = await sessions.inspectSessions();
  assert.deepEqual(Object.fromEntries(inspected.sessions.map((row) => [row.id, row])), {
    'session-a': { id: 'session-a', live: true, persisted: true },
    'session-b': { id: 'session-b', live: false, persisted: true },
    'qq-online-session': { id: 'qq-online-session', live: true, persisted: false },
    'persisted-only': { id: 'persisted-only', live: false, persisted: true },
  });
  assert.deepEqual(inspected.sources, { sessionQuery: 'ok', live: 'ok', persisted: 'ok' });
  assert.deepEqual(await sessions.listSessions(), [
    { id: 'session-a', live: true, persisted: true },
    { id: 'session-b', live: false, persisted: true },
    { id: 'qq-online-session', live: true, persisted: false },
    { id: 'persisted-only', live: false, persisted: true },
  ]);
  assert.deepEqual(await sessions.isSessionValid('qq-online-session'), { valid: true, via: 'live' });
  assert.deepEqual(await sessions.isSessionValid('persisted-only'), { valid: true, via: 'persisted' });

  const brokenQuery = createHostSessionAccess(ctxWith({
    query: { listSessions: async () => { throw new Error('primary query failed'); } },
    sessions: { list: () => [{ id: 'qq-online-session' }] },
    persistence: { list: async () => [] },
  }));
  const fallback = await brokenQuery.inspectSessions();
  assert.deepEqual(fallback.sources, { sessionQuery: 'failed', live: 'ok', persisted: 'ok' });
  assert.deepEqual(fallback.sessions, [{ id: 'qq-online-session', live: true, persisted: false }]);
  assert.deepEqual(await brokenQuery.isSessionValid('qq-online-session'), { valid: true, via: 'live' });
  assert.deepEqual(await brokenQuery.isSessionValid('missing'), { valid: false, code: 'session-missing' });
});

test('R2-02: candidates require a verified session and exactly one verified workspace; same names stay distinct', () => {
  const inspected = {
    sources: { sessionQuery: 'ok', live: 'ok', persisted: 'unavailable' },
    sessions: [
      { id: 'session-ok-111111', live: true },
      { id: 'session-other-111111', live: true },
      { id: 'session-subagent', live: true, origin: 'subagent' },
      { id: 'session-unmapped', live: true },
      { id: 'session-unavailable', live: false, persisted: false },
    ],
  };
  const inventory = {
    candidates: [
      {
        workspaceId: 'ws_1', workspaceName: '同名工作区', sessions: [
          { sessionId: 'session-ok-111111', sessionName: '同名会话', ordinal: 1, shortId: '111111', selectable: true, availability: 'live' },
          { sessionId: 'session-other-111111', sessionName: '同名会话', ordinal: 2, shortId: '111111', selectable: true, availability: 'live' },
        ],
      },
      {
        workspaceId: 'ws_2', workspaceName: '同名工作区', sessions: [
          { sessionId: 'session-missing', selectable: false, availability: 'missing', failure: { code: 'session-unavailable', reason: 'session-missing' } },
          { sessionId: 'session-unavailable', selectable: true, availability: 'unknown' },
        ],
      },
      {
        workspaceId: 'ws_3', workspaceName: '另一个工作区', sessions: [
          { sessionId: 'session-subagent', selectable: true, availability: 'live' },
          { sessionId: 'session-ambiguous', selectable: true, availability: 'live' },
        ],
      },
    ],
  };
  // The registry claims the same session in two workspaces: ambiguous, never guessed.
  inventory.candidates[1].sessions.push({ sessionId: 'session-ambiguous', selectable: true, availability: 'live' });

  const report = buildHeartbeatSessionReport({ inspected, inventory });
  assert.deepEqual(report.candidates.map((item) => item.sessionId).sort(), ['session-ok-111111', 'session-other-111111']);
  assert.equal(report.candidates[0].workspaceName, '同名工作区');
  assert.deepEqual(report.candidates.map((item) => item.displayId).sort(), ['session-ok-111111', 'session-other-111111'],
    'colliding visible suffixes fall back to the full session id');
  const reasons = Object.fromEntries(report.excluded.map((item) => [item.sessionId, item.reason]));
  assert.equal(reasons['session-ambiguous'], 'session-workspace-ambiguous');
  assert.equal(reasons['session-missing'], 'session-missing');
  assert.equal(reasons['session-unavailable'], 'session-unavailable');
  assert.equal(reasons['session-subagent'], 'session-not-bindable');
  assert.equal(reasons['session-unmapped'], 'session-workspace-unmapped');
  assert.equal(report.diagnostics.hostListed, inspected.sessions.length);
  assert.equal(report.diagnostics.workspaceMapped, 6);
});

test('R2-02: no usable Host session source leaves every listed workspace session unverified', () => {
  const report = buildHeartbeatSessionReport({
    inspected: { sources: { sessionQuery: 'failed', live: 'unavailable', persisted: 'failed' }, sessions: [], errors: ['sessionQuery'] },
    inventory: { candidates: [{ workspaceId: 'ws_1', workspaceName: 'W', sessions: [{ sessionId: 's-1', selectable: true, availability: 'live' }] }] },
  });
  assert.deepEqual(report.candidates, []);
  assert.deepEqual(report.excluded.map((item) => item.reason), ['session-sources-unavailable']);
});

async function withService(run) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-r2-02-'));
  try {
    const configPath = path.join(dir, 'a-routine.json');
    await fsp.writeFile(configPath, `${JSON.stringify({
      schemaVersion: 1, timeZone: 'Asia/Shanghai', sleepAt: '23:00', wakeAt: '07:00',
      overrides: [], preview: { intervalMinutes: 60, anchorLocalTime: '22:30' }, updatedAt: '2026-12-24T00:00:00.000Z',
    }, null, 2)}\n`, 'utf8');
    let current = Date.parse('2026-12-24T01:00:00.000Z');
    const timers = new Set();
    const timerTimeout = (callback, delay) => {
      const item = { at: current + delay, callback, active: true };
      timers.add(item);
      return () => { item.active = false; timers.delete(item); };
    };
    const candidates = [
      { sessionId: 'session-ok', workspaceId: 'ws_1', workspaceName: '工作区一', sessionName: null, ordinal: 1, shortId: 'session-ok', displayId: 'session-ok', live: true, persisted: false, availability: 'live' },
    ];
    const excluded = [{ sessionId: 'session-bad', shortId: 'session-bad', reason: 'session-workspace-unmapped' }];
    const service = createAHeartbeatService({
      configPath,
      ledgerPath: path.join(dir, 'a-heartbeat-ledger.json'),
      hostContextPath: path.join(dir, 'a-heartbeat-host-context.json'),
      dynamicStatePath: path.join(dir, 'a-heartbeat-dynamic.json'),
      now: () => current,
      timerTimeout,
      isSessionValid: async (id) => ({ valid: id === 'session-ok' || id === 'session-bad', via: 'live' }),
      listSessions: async () => [
        { id: 'session-ok', live: true, persisted: false },
        { id: 'session-bad', live: true, persisted: false },
      ],
      listSessionCandidates: async () => ({ candidates, excluded, diagnostics: { sources: { sessionQuery: 'ok' } } }),
    });
    await service.start();
    try { await run({ service, candidates, excluded, timers }); }
    finally { service.dispose(); for (const item of timers) item.active = false; timers.clear(); }
  } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

test('R2-02: viewState exposes verified candidates and excluded reasons; authorization refuses excluded sessions', async () => {
  await withService(async ({ service }) => {
    const view = await service.viewState();
    assert.deepEqual(view.sessions, [
      { id: 'session-ok', live: true, persisted: false },
      { id: 'session-bad', live: true, persisted: false },
    ], 'legacy session metadata stays available for existing consumers');
    assert.deepEqual(view.sessionCandidates.map((item) => item.sessionId), ['session-ok']);
    assert.deepEqual(view.sessionExcluded.map((item) => [item.sessionId, item.reason]), [['session-bad', 'session-workspace-unmapped']]);
    assert.equal(view.sessionCandidatesError, null);

    const DASH = { kind: 'dashboard', confirm: true };
    const refused = await service.authorize({ sessionId: 'session-bad', intervalMinutes: 60, confirmation: DASH });
    assert.equal(refused.ok, false);
    assert.equal(refused.code, 'session-workspace-unmapped');
    assert.equal((await service.viewState()).authorization, null, 'a refused candidate writes no authorization');

    const accepted = await service.authorize({ sessionId: 'session-ok', intervalMinutes: 60, confirmation: DASH });
    assert.equal(accepted.ok, true);
    const after = await service.viewState();
    assert.equal(after.phase, 'active');
    assert.equal(after.authorization.sessionId, 'session-ok');
  });
});

test('R2-02: client never preselects the first candidate, offers refresh/formal scope entry and explains internal vs external', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'client', 'index.js'), 'utf8');
  assert.doesNotMatch(source, /heartbeatSessions\[0\]\?\.id/, 'first session must not be the default binding');
  assert.match(source, /heartbeatSessions\.some\(\(entry\) => entry\.sessionId === heartbeatSession\)/);
  assert.match(source, /heartbeat\?\.sessionCandidates/);
  assert.match(source, /soulheart-aheart-session-refresh/);
  assert.match(source, /soulheart-aheart-session-scope/);
  assert.match(source, /routine\.aheart\.sessionNoCandidatesHelp/);
  assert.match(source, /routine\.aheart\.internalOnly/);
  assert.match(source, /routine\.aheart\.coexist/);
  assert.match(source, /routine\.aheart\.sessionChoose/);
  assert.match(source, /key: '__choose', value: ''/);
  for (const key of ['session-workspace-unmapped', 'session-missing', 'session-not-bindable', 'session-workspace-ambiguous']) {
    assert.match(source, new RegExp(`routine\\.aheart\\.sessionReason\\.${key}`), `missing bilingual reason key ${key}`);
  }
  assert.equal(source.includes("'routine.aheart.sessionRequired': '请先从 Host 可核实的候选中明确选择一个会话。'"), true);
  assert.equal(source.includes("'routine.aheart.sessionRequired': 'Choose one session explicitly from the candidates the Host can verify.'"), true);
});
