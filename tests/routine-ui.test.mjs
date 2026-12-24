import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const clientFile = fileURLToPath(new URL('../src/client/index.js', import.meta.url));
const source = await fsp.readFile(clientFile, 'utf8');

test('A2 Dashboard exposes a routine tab wired to the shared preview/apply/cancel/undo/migration service', () => {
  assert.match(source, /id: 'soulheart-tab-button-routine'/);
  assert.match(source, /const isRoutine = activeTab === 'routine';/);
  assert.match(source, /isRoutine\s*\n\s*\? h\(RoutinePanel, \{ t, data, loading, error, call, onSnapshot \}\)/);
  for (const method of ['routine.previewText', 'routine.preview', 'routine.migrationPreview', 'routine.cancel', 'routine.apply', 'routine.undo']) {
    assert.equal(source.includes(`call('${method}'`), true, `Dashboard must call ${method}`);
  }
  assert.match(source, /call\('routine\.apply', \{ planId: plan\.planId, confirm: true \}\)/);
  assert.match(source, /call\('routine\.undo', \{ planId, confirm: true \}\)/);
  assert.match(source, /call\('routine\.cancel', \{ planId: plan\.planId \}\)/);
  assert.match(source, /routine\.previewText/);
  assert.match(source, /t\('routine\.heartbeatOff'\)/);
  assert.match(source, /不授予持续调度权限/);
  assert.match(source, /心跳激活默认关闭/);
  assert.match(source, /role: 'tabpanel', id: 'soulheart-tab-routine'/);
  assert.match(source, /routine\.historyWarning/);
  assert.match(source, /旧 rhythm\.json 只读迁移|旧 rhythm\.json/);
});

test('A2 routine UI dictionary has matching Chinese and English keys, including all static t() references', () => {
  const zhStart = source.indexOf('zh: {');
  const enStart = source.indexOf('en: {', zhStart);
  const dictEnd = source.indexOf('\n    };', enStart);
  assert.ok(zhStart >= 0 && enStart > zhStart && dictEnd > enStart);
  const zhBlock = source.slice(zhStart, enStart);
  const enBlock = source.slice(enStart, dictEnd);
  const keysOf = (block) => [...block.matchAll(/^\s*'([^']+)':/gm)].map((match) => match[1]);
  const zhKeys = new Set(keysOf(zhBlock));
  const enKeys = new Set(keysOf(enBlock));
  const zhRoutine = [...zhKeys].filter((key) => key === 'tab.routine' || key.startsWith('routine.')).sort();
  const enRoutine = [...enKeys].filter((key) => key === 'tab.routine' || key.startsWith('routine.')).sort();
  assert.deepEqual(enRoutine, zhRoutine, 'routine keys must exist in both locales');

  const referenced = new Set([...source.matchAll(/t\('((?:routine\.|tab\.routine)[^']*)'/g)].map((match) => match[1]));
  for (const key of referenced) assert.equal(zhKeys.has(key), true, `missing Chinese dictionary key ${key}`);
  for (const key of ['routine.status.missing', 'routine.status.valid', 'routine.status.invalid', 'routine.status.unreadable',
    'routine.status.applied', 'routine.status.undone', 'routine.status.previewed',
    'routine.source.structured', 'routine.source.natural-language', 'routine.source.legacy-rhythm',
    'routine.phaseSleep', 'routine.phaseAwake']) {
    assert.equal(zhKeys.has(key), true, `missing dynamic key ${key}`);
    assert.equal(enKeys.has(key), true, `missing English dynamic key ${key}`);
  }
});

test('A2-01/A2-03 Dashboard invalidates old previews on edits/failed previews and shows anchor/reference', () => {
  assert.match(source, /function invalidatePreview\(showNotice = false\)/);
  assert.match(source, /onChange: editValue\(setZone\)/);
  assert.match(source, /onChange: editValue\(setRequestText\)/);
  assert.match(source, /onChange: editValue\(setter\)/);
  assert.match(source, /async function previewFromText\(\) \{\n\s*invalidatePreview\(false\);/);
  assert.match(source, /async function previewFromFields\(\) \{\n\s*invalidatePreview\(false\);/);
  assert.match(source, /async function previewMigration\(\) \{\n\s*invalidatePreview\(false\);/);
  assert.match(source, /value\?\.code === 'stale-plan'\) setPlan\(null\)/);
  assert.match(source, /t\('routine\.previewAnchorLine'/);
  assert.match(source, /reference: routineDisplayTime\(preview\.referenceLocalDateTime\)/);
  assert.match(source, /reference: routineDisplayTime\(forecast\.referenceLocalDateTime\)/);
  assert.equal(source.includes('onChange: (event) => setZone'), false);
  assert.equal(source.includes('onChange: (event) => setRequestText'), false);
});

test('A heartbeat formal panel exposes status, authorization explanation, session/interval and guarded actions through the shared RPC', () => {
  assert.match(source, /data\?\.heartbeatRuntime/);
  assert.match(source, /routine\.aheart\.title/);
  assert.match(source, /routine\.aheart\.stateLine/);
  assert.match(source, /routine\.aheart\.authorizeExplain/);
  assert.match(source, /routine\.aheart\.lastResultTitle/);
  assert.match(source, /routine\.aheart\.outcome\./);
  assert.match(source, /id: 'soulheart-aheart-session'/);
  assert.match(source, /id: 'soulheart-aheart-interval'/);
  assert.match(source, /function heartbeatAction\(method, payload, successKey\)/);
  assert.match(source, /call\(`heartbeat\.\$\{method\}`, \{ \.\.\.payload, confirm: true \}\)/);
  for (const action of ['authorize', 'pause', 'resume', 'cancel']) {
    assert.match(source, new RegExp(`heartbeatAction\\('${action}'`), action);
  }
  assert.match(source, /heartbeatConfirm\?\.kind === 'authorize'/);
  assert.match(source, /heartbeatConfirm\?\.kind === 'cancel'/);
  assert.match(source, /routine\.aheart\.cleanupError/);
  assert.match(source, /heartbeatSessions/);
});
