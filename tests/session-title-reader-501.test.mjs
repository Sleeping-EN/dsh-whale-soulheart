import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionTitleReader } from '../src/host/session-title-reader.js';
import { createSessionDirectoryService } from '../src/host/session-directory-service.js';

const ids = Array.from({ length: 119 }, (_, index) => `session-${String(index + 1).padStart(3, '0')}`);

function cacheContext({ states, clientValues = null, liveSessions = new Map(), liveTitles = new Map() } = {}) {
  const calls = { list: 0, stateCache: 0, projectionCache: 0, cold: 0, keys: [], requested: null };
  const context = {
    get(name) {
      if (name === 'sessionQuery') {
        return {
          async listSessions(signal, requested) {
            calls.list++;
            assert.equal(signal, undefined);
            calls.requested = [...requested];
            return requested.map((id) => ({ header: { id, formatVersion: 4 }, live: liveSessions.has(id), persisted: !liveSessions.has(id) }));
          },
          async readTitleSnapshots() {
            calls.cold++;
            throw new Error('cold title read must not be used when a projection cache is available');
          },
        };
      }
      if (name === 'sessionData') {
        return {
          getStatesFromCache(header, keys) {
            calls.stateCache++;
            calls.keys.push([...keys]);
            return states ? states(header, keys) : undefined;
          },
        };
      }
      if (name === 'sessionProjections') {
        return {
          getProjectionsFromCache(header, keys) {
            calls.projectionCache++;
            return clientValues ? clientValues(header, keys) : undefined;
          },
        };
      }
      if (name === 'sessions') return { get: (id) => liveSessions.get(id) ?? null };
      if (name === 'sessionTitle') return { get: (session) => liveTitles.get(session.header.id) ?? null };
      return undefined;
    },
  };
  return { context, calls };
}

test('titles for 119 persisted sessions use cached host-visible projections and never the full cold-log reader', async () => {
  const { context, calls } = cacheContext({
    states: (header) => ({
      states: {
        title: `Title ${header.id}`,
        titleSnapshot: { title: `Title ${header.id}`, source: { kind: 'user' } },
      },
      meta: {},
      asOfSeq: 0,
    }),
  });
  const rows = await createSessionTitleReader(context)(ids);
  assert.equal(calls.list, 1);
  assert.deepEqual(calls.requested, ids);
  assert.equal(calls.stateCache, 119, 'one zero-I/O cached-state read per persisted session');
  assert.equal(calls.projectionCache, 0);
  assert.equal(calls.cold, 0, 'sessionQuery.readTitleSnapshots must not scan 119 cold logs');
  assert.equal(rows.length, 119);
  assert.equal(rows[0].sessionId, ids[0]);
  assert.deepEqual(rows[0].title, { title: `Title ${ids[0]}`, source: { kind: 'user' } });
  assert.equal(rows[0].sourceKind, 'user');
  assert.deepEqual(calls.keys[0].sort(), ['title', 'titleSnapshot']);
});

test('the client-visible title projection is a fallback when host-visible states are unavailable', async () => {
  const { context, calls } = cacheContext({
    states: () => undefined,
    clientValues: (header) => ({ values: { title: `Client title ${header.id}` } }),
  });
  const rows = await createSessionTitleReader(context)(ids.slice(0, 2));
  assert.equal(calls.cold, 0);
  assert.equal(calls.stateCache, 2);
  assert.equal(calls.projectionCache, 2);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].title, { title: `Client title ${ids[0]}` });
  assert.equal(rows[0].sourceKind, null);
});

test('live sessions keep using the in-memory title service and persisted sessions use the cache', async () => {
  const liveId = ids[0];
  const persistedId = ids[1];
  const liveSession = { header: { id: liveId } };
  const { context, calls } = cacheContext({
    liveSessions: new Map([[liveId, liveSession]]),
    liveTitles: new Map([[liveId, { title: 'Live custom name', source: { kind: 'host' } }]]),
    states: (header) => ({
      states: { titleSnapshot: { title: `Cached ${header.id}`, source: { kind: 'user' } } },
    }),
  });
  const rows = await createSessionTitleReader(context)([liveId, persistedId]);
  assert.equal(calls.cold, 0);
  assert.equal(calls.stateCache, 1, 'the live session is resolved in memory without a cache read');
  assert.equal(rows.length, 2);
  const live = rows.find((row) => row.sessionId === liveId);
  const persisted = rows.find((row) => row.sessionId === persistedId);
  assert.deepEqual(live.title, { title: 'Live custom name', source: { kind: 'host' } });
  assert.equal(live.sourceKind, 'host');
  assert.deepEqual(persisted.title, { title: `Cached ${persistedId}`, source: { kind: 'user' } });
  assert.equal(persisted.sourceKind, 'user');
});

test('a plain cached title is accepted and a cache miss falls back to short id without a cold read', async () => {
  const plain = cacheContext({ states: () => ({ states: { title: 'Plain cached title' } }) });
  const plainRows = await createSessionTitleReader(plain.context)(ids.slice(0, 1));
  assert.deepEqual(plainRows[0].title, { title: 'Plain cached title' });

  const missing = cacheContext({ states: () => undefined });
  const missed = await createSessionTitleReader(missing.context)(ids.slice(0, 3));
  assert.deepEqual(missed, []);
  assert.equal(missing.calls.cold, 0, 'missing cache rows do not trigger complete cold-log reads');
});

test('failing cache reads are contained and do not fail the directory', async () => {
  const { context, calls } = cacheContext({
    states: () => { throw new Error('cache unavailable'); },
    clientValues: () => { throw new Error('projection cache unavailable'); },
  });
  const rows = await createSessionTitleReader(context)(ids.slice(0, 2));
  assert.deepEqual(rows, []);
  assert.equal(calls.cold, 0);
});

test('hosts without either projection-cache API keep the previous legacy title-reader path', async () => {
  const expected = [{ sessionId: ids[0], title: { title: 'Legacy title', source: { kind: 'user' } } }];
  let calledWith = null;
  const context = {
    get(name) {
      if (name === 'sessionQuery') {
        return {
          async readTitleSnapshots(requested) { calledWith = requested; return expected; },
        };
      }
      return undefined;
    },
  };
  const rows = await createSessionTitleReader(context)(ids.slice(0, 1));
  assert.deepEqual(rows, expected);
  assert.deepEqual(calledWith, ids.slice(0, 1));
});

test('sessionDirectory keeps the unified custom-name path from cached titleSnapshot without reading cold logs', async () => {
  const workspaceId = 'ws_' + 'a'.repeat(32);
  const sessionId = 'session-cached-0001';
  const cacheCalls = [];
  const context = {
    get(name) {
      if (name === 'sessionQuery') {
        return {
          async listSessions() { return [{ header: { id: sessionId, workspaceId }, live: false, persisted: true }]; },
          async readTitleSnapshots() { throw new Error('cold read must not be called'); },
        };
      }
      if (name === 'sessionData') {
        return {
          getStatesFromCache(header, keys) {
            cacheCalls.push(header.id);
            assert.ok(keys.has('titleSnapshot'));
            return { states: { titleSnapshot: { title: 'My named session', source: { kind: 'user' } } } };
          },
        };
      }
      if (name === 'sessionTitle') return { get: () => null };
      if (name === 'sessions') return { get: () => null };
      return undefined;
    },
  };
  const directory = createSessionDirectoryService({
    sessionAccess: {
      inspectSessions: async () => ({ sessions: [{ id: sessionId, live: false, persisted: true }], sources: { live: 'ok', persisted: 'ok', sessionQuery: 'ok' }, errors: [] }),
    },
    workspaceAccess: {
      list: async () => [{ id: workspaceId, title: 'Test workspace', root: 'C:/workspace' }],
      scopes: async () => [{ workspaceId, sessionId }],
      forSession: async () => null,
    },
    readTitles: createSessionTitleReader(context),
    now: () => 1_800_000_000_000,
  });
  const listed = await directory.list({});
  assert.equal(listed.ok, true);
  assert.equal(cacheCalls.length, 1);
  assert.equal(listed.sessions[0].displayName, 'My named session');
  assert.equal(listed.sessions[0].customName, 'My named session');
  assert.equal(listed.sessions[0].nameSource, 'user');
});
