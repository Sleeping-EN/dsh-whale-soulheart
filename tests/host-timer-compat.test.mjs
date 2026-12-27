import test from 'node:test';
import assert from 'node:assert/strict';
import { pickHostTimer } from '../src/host/host-timer.js';

test('Host timer resolves DSH 0.4 std:timer first and keeps the DSH 0.3 timer fallback', () => {
  const stdTimer = { timeout: () => () => {} };
  const legacyTimer = { timeout: () => () => {} };
  const calls = [];
  const modern = pickHostTimer({
    get(name) {
      calls.push(name);
      return name === 'std:timer' ? stdTimer : name === 'timer' ? legacyTimer : undefined;
    },
  });
  assert.equal(modern, stdTimer);
  assert.deepEqual(calls, ['std:timer']);

  const legacyCalls = [];
  const legacy = pickHostTimer({
    get(name) {
      legacyCalls.push(name);
      return name === 'timer' ? legacyTimer : undefined;
    },
  });
  assert.equal(legacy, legacyTimer);
  assert.deepEqual(legacyCalls, ['std:timer', 'timer']);

  assert.equal(pickHostTimer({ std: { timer: stdTimer } }), stdTimer);
  assert.equal(pickHostTimer({ get() { throw new Error('service unavailable'); } }), null);
  assert.equal(pickHostTimer({ get() { return { timeout: 'not-a-function' }; } }), null);
});
