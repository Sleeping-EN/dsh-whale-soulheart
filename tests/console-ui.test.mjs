import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src/client/index.js'), 'utf8');

function loadPlugin(options = {}) {
  let definition;
  const React = { createElement: () => null, Component: class {} };
  const sandbox = { window: { __ModuleLoader__: { load(value) { definition = value; } } }, console: options.console || console };
  vm.runInNewContext(source, sandbox, { filename: 'src/client/index.js' });
  assert.ok(definition && typeof definition.factory === 'function');
  return definition.factory((name) => { if (name === 'react') return React; throw new Error('unexpected require ' + name); });
}

test('T04/T07: card registry has required fields, unique ids, bilingual keys, A/C/I coverage and no unimplemented module cards', () => {
  const plugin = loadPlugin();
  const cards = plugin.__consoleRegistry.cards;
  const ids = new Set();
  for (const card of cards) {
    for (const field of ['id', 'moduleId', 'titleKey', 'descriptionKey', 'render', 'available', 'dataNeeds']) assert.ok(card[field] !== undefined, `${card.id} missing ${field}`);
    assert.equal(typeof card.available, 'function');
    assert.equal(typeof card.read, 'function', `${card.id} must have a per-card reader`);
    assert.equal(Array.isArray(card.dataNeeds), true);
    assert.equal(ids.has(card.id), false, `duplicate ${card.id}`);
    ids.add(card.id);
    for (const key of [card.titleKey, card.descriptionKey]) {
      const count = (source.match(new RegExp(`'${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':`, 'g')) || []).length;
      assert.ok(count >= 2, `${key} must have zh and en dictionary entries`);
    }
  }
  const modulesOf = (moduleId) => cards.filter((card) => card.moduleId === moduleId).map((card) => card.id);
  assert.ok(modulesOf('A').includes('heartbeat') && modulesOf('A').includes('routine-summary'));
  assert.ok(modulesOf('C').includes('mood-summary'));
  assert.ok(modulesOf('F').includes('f-diary-summary'));
  assert.ok(modulesOf('G').includes('g-proactive'));
  assert.ok(modulesOf('I').includes('persona-status'));
  for (const notDelivered of ['H']) assert.equal(modulesOf(notDelivered).length, 0, `${notDelivered} must not have a placeholder card`);
  assert.ok(cards.some((card) => card.id === 'heartbeat-details'));
  assert.ok(cards.some((card) => card.id === 'overview-notes'));
});

test('T04: a test card in an existing module and a simulated new module only appear when explicitly selected; old layouts stay unchanged', () => {
  const plugin = loadPlugin();
  const { cards, createRegistry } = plugin.__consoleRegistry;
  const existingModuleTestCard = { id: 'test-existing-module-card', moduleId: 'A', titleKey: 'card.source', descriptionKey: 'console.card.source.desc', dataNeeds: ['state'], available: () => true, render: () => null };
  const simulatedNewModuleCard = { id: 'test-simulated-module-card', moduleId: 'TEST', titleKey: 'card.today', descriptionKey: 'console.card.today.desc', dataNeeds: ['state'], available: () => true, render: () => null };
  const registry = createRegistry([...cards, existingModuleTestCard, simulatedNewModuleCard]);
  const oldSelection = ['source', 'heartbeat', 'persona-status'];
  const oldResolved = registry.resolve(oldSelection).map((card) => card.id);
  assert.deepEqual(oldResolved, oldSelection);
  assert.equal(oldResolved.includes(existingModuleTestCard.id), false);
  assert.equal(oldResolved.includes(simulatedNewModuleCard.id), false);
  assert.deepEqual(registry.resolve(['source', 'removed-or-unknown']).map((card) => card.id), ['source']);
  assert.deepEqual(registry.resolve(['source', 'removed-or-unknown', 'heartbeat', 'persona-status']).map((card) => card.id), ['source', 'heartbeat', 'persona-status']);
  assert.deepEqual(registry.resolve(['source', existingModuleTestCard.id, simulatedNewModuleCard.id]).map((card) => card.id), ['source', existingModuleTestCard.id, simulatedNewModuleCard.id]);
  assert.equal(registry.byId.get(simulatedNewModuleCard.id).moduleId, 'TEST');
  assert.throws(() => createRegistry([...cards, cards[0]]), /duplicate console card id/);
});

test('T03/T04: Overview shell is registry-driven (no per-module alphabet branch or direct per-card fetch)', () => {
  const start = source.indexOf('function Overview(');
  const end = source.indexOf('function Modules(', start);
  assert.ok(start > 0 && end > start);
  const overview = source.slice(start, end);
  assert.match(overview, /CONSOLE_REGISTRY\.resolve\(layout\.selectedCardIds\)/);
  assert.match(overview, /selected\.map\(\(def\)/);
  assert.equal(source.includes('buildConsoleViewModels'), false);
  assert.equal(overview.includes('buildConsoleViewModels'), false);
  assert.equal(overview.includes('models = null'), false);
  assert.match(overview, /readConsoleCard\(def, \{ t, lang, data, loading, error \}\)/);
  assert.match(overview, /retryTick/);
  assert.match(overview, /onRetry: retryCard/);
  assert.match(source, /consoleCardAvailability\(card, data\)/);
  assert.equal(/moduleId\s*===\s*['"][A-Z]/.test(overview), false);
  assert.equal(overview.includes("call('mood."), false);
  assert.equal(overview.includes("call('routine."), false);
  assert.equal(overview.includes("call('heartbeat."), false);
  assert.equal(overview.includes('fetch('), false);
  assert.match(overview, /layout\.selectedCardIds\.length === 0/);
  assert.match(source, /class ConsoleCardBoundary extends React\.Component/);
  assert.match(source, /static getDerivedStateFromError\(\)/);
  assert.match(source, /componentDidCatch\(\)/);
  assert.match(source, /soulheart\.console\.card_error/);
  assert.match(source, /function ConsoleCardFailure/);
  assert.match(source, /if \(!Array\.isArray\(tasks\)\) return null;/);
});

test('T04: a per-card read adapter failure is isolated, reports only cardId/kind, and other cards still resolve', () => {
  const warnings = [];
  const plugin = loadPlugin({ console: { warn: (...args) => warnings.push(args) } });
  const readCard = plugin.__consoleRegistry.readCard;
  const context = { t: (key) => key, lang: 'zh', data: null, loading: false, error: null };
  const failed = readCard({ id: 'qa-read-fail', read() { throw new Error('QA secret payload that must not be logged'); } }, context);
  assert.equal(failed.ok, false);
  assert.equal(failed.model, null);
  assert.equal(warnings.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(warnings[0])), ['soulheart.console.card_error', { cardId: 'qa-read-fail', kind: 'read' }]);
  assert.equal(JSON.stringify(warnings).includes('secret payload'), false);
  const good = readCard({ id: 'normal-card', read: () => ({ label: 'still works' }) }, context);
  assert.equal(good.ok, true);
  assert.equal(good.model.label, 'still works');
  const legacy = readCard({ id: 'legacy-card' }, context);
  assert.equal(legacy.ok, true);
  assert.equal(legacy.model, null);
});

test('T04-A/B: heartbeat container and every task are validated, preserving valid active tasks after bad entries', () => {
  const plugin = loadPlugin();
  const view = plugin.__consoleRegistry.heartbeatView;
  const active = { id: 'active-1', title: '有效活动任务', status: 'active' };
  const kinds = (heartbeat) => view({ heartbeat });
  assert.equal(kinds({ status: 'ok', tasks: [null, active] }).kind, 'ok');
  assert.deepEqual(JSON.parse(JSON.stringify(kinds({ status: 'ok', tasks: [null, active] }).tasks)), [active]);
  assert.equal(kinds({ status: 'ok', tasks: [null, active] }).invalidCount, 1);
  assert.equal(kinds({ status: 'ok', tasks: [{}, active] }).kind, 'ok');
  assert.equal(kinds({ status: 'ok', tasks: [{ id: 'x', status: 'active' }, active] }).invalidCount, 1, 'missing title is invalid but does not hide the valid item');
  assert.equal(kinds({ status: 'ok', tasks: [active, { id: 'bad', title: 'x', status: 7 }] }).kind, 'ok');
  assert.equal(kinds({ status: 'ok', tasks: [null] }).kind, 'invalid');
  assert.equal(kinds({ status: 'ok', tasks: [{ id: 'no-status', title: 'x' }] }).kind, 'invalid');
  assert.equal(kinds({ status: 'ok', tasks: [] }).kind, 'empty');
  assert.equal(kinds({ status: 'ok', tasks: {} }).kind, 'invalid');
  assert.equal(kinds({ status: 'ok', tasks: 'bad' }).kind, 'invalid');
  assert.equal(kinds({ status: 'ok' }).kind, 'invalid');
  assert.equal(kinds({ status: 'unverified', tasks: [] }).kind, 'unknown');
  assert.equal(kinds({ status: 'unverified', tasks: [null] }).kind, 'invalid');
  assert.equal(kinds({ status: 'unverified', tasks: [null, active] }).kind, 'unknown');
  assert.equal(kinds({ status: 'unverified', tasks: [active] }).kind, 'unknown');
  assert.equal(kinds({ status: 'mystery', tasks: [active] }).kind, 'unknown');
  assert.equal(kinds({ status: 'error', tasks: [active] }).kind, 'error');
  assert.equal(kinds({ status: 'unavailable', tasks: [active] }).kind, 'unavailable');
  assert.equal(kinds({ status: 'error', tasks: [] }).kind, 'error');
  assert.equal(kinds({ status: 'unavailable', tasks: [] }).kind, 'unavailable');
  assert.equal(kinds(undefined).kind, 'invalid');
});

test('PA4 P2: unverified/unknown status never renders an active task or delivery as confirmed', () => {
  const plugin = loadPlugin();
  const cards = Object.fromEntries(plugin.__consoleRegistry.cards.map((card) => [card.id, card]));
  const t = (key, vars) => vars ? `${key}:${JSON.stringify(vars)}` : key;
  const active = { id: '1', title: 'X', status: 'active', scheduledAtLocal: '2026-12-25T17:00:00+08:00', lastDelivery: { deliveredAt: '2026-12-25T09:00:00.000Z', scheduledAt: '2026-12-25T09:00:00.000Z' } };
  for (const status of ['unverified', 'mystery']) {
    const ctx = { t, lang: 'zh', data: { heartbeat: { status, tasks: [active] } }, loading: false, error: null };
    const summary = plugin.__consoleRegistry.readCard(cards.heartbeat, ctx);
    const delivery = plugin.__consoleRegistry.readCard(cards.delivery, ctx);
    const details = plugin.__consoleRegistry.readCard(cards['heartbeat-details'], ctx);
    assert.equal(summary.ok, true);
    assert.equal(summary.model.value, 'heartbeat.stateUnknown');
    assert.equal(delivery.ok, true);
    assert.equal(delivery.model.value, 'heartbeat.stateUnknown');
    assert.equal(details.ok, true);
    assert.equal(details.model.kind, 'unknown');
  }
});

test('T04-C/D: invalid heartbeat read is local to heartbeat cards; other built-in cards still read normally', () => {
  const warnings = [];
  const plugin = loadPlugin({ console: { warn: (...args) => warnings.push(args) } });
  const cards = Object.fromEntries(plugin.__consoleRegistry.cards.map((card) => [card.id, card]));
  const t = (key, vars) => vars ? `${key}:${JSON.stringify(vars)}` : key;
  const data = {
    fetchedAt: '2026-12-25T00:00:00.000Z',
    state: { status: 'missing', source: { displayPath: 'rhythm.json', basis: 'environment' }, data: null },
    heartbeat: { status: 'ok', tasks: [null] },
    cMoodSummary: { ok: false },
    personaSummary: { ok: false },
  };
  const ctx = { t, lang: 'zh', data, loading: false, error: null };
  assert.equal(plugin.__consoleRegistry.readCard(cards.heartbeat, ctx).ok, false);
  assert.equal(plugin.__consoleRegistry.readCard(cards['heartbeat-details'], ctx).ok, false);
  assert.equal(plugin.__consoleRegistry.readCard(cards.source, ctx).ok, true);
  assert.equal(plugin.__consoleRegistry.readCard(cards['persona-status'], ctx).ok, true);
  assert.equal(plugin.__consoleRegistry.readCard(cards['mood-summary'], ctx).ok, true);
  assert.ok(warnings.some((args) => args[1]?.cardId === 'heartbeat' && args[1]?.kind === 'read'));
  const mixed = { ...ctx, data: { ...data, heartbeat: { status: 'ok', tasks: [null, { id: 'active-1', title: '有效活动任务', status: 'active' }] } } };
  const good = plugin.__consoleRegistry.readCard(cards.heartbeat, mixed);
  assert.equal(good.ok, true);
  assert.equal(good.model.help[0], '有效活动任务');
});

test('T04-D: availability exceptions are contained and logged with cardId/category only', () => {
  const warnings = [];
  const plugin = loadPlugin({ console: { warn: (...args) => warnings.push(args) } });
  const probe = plugin.__consoleRegistry.cardAvailability;
  const failed = probe({ id: 'qa-avail-fail', available() { throw new Error('QA availability secret'); } }, {});
  assert.equal(failed.ok, false);
  assert.equal(failed.available, false);
  assert.deepEqual(JSON.parse(JSON.stringify(warnings[0])), ['soulheart.console.card_error', { cardId: 'qa-avail-fail', kind: 'availability' }]);
  assert.equal(JSON.stringify(warnings).includes('availability secret'), false);
  assert.equal(probe({ id: 'yes', available: () => true }, {}).available, true);
  assert.equal(probe({ id: 'no', available: () => false }, {}).available, false);
});

test('V05: an unreadable user C ledger is never summarized as zero user records; the Agent state remains visible', () => {
  const plugin = loadPlugin();
  const cards = Object.fromEntries(plugin.__consoleRegistry.cards.map((card) => [card.id, card]));
  const t = (key, vars) => vars ? `${key}:${JSON.stringify(vars)}` : key;
  const base = {
    cMoodSummary: {
      ok: true, userStatus: 'invalid-json', userActiveCount: 0,
      agentStatus: 'ok', agentEnabled: true, agentDerived: { valence: 50, energy: 50, tension: 50 },
    },
  };
  const bad = plugin.__consoleRegistry.readCard(cards['mood-summary'], { t, lang: 'zh', data: base, loading: false, error: null });
  assert.equal(bad.ok, true);
  assert.equal(bad.model.value, 'console.moodUserUnavailable · console.moodAgentOn');
  assert.equal(JSON.stringify(bad.model).includes('console.moodUserCount'), false);
  const good = plugin.__consoleRegistry.readCard(cards['mood-summary'], {
    t, lang: 'zh', data: { cMoodSummary: { ...base.cMoodSummary, userStatus: 'ok', userActiveCount: 1 } }, loading: false, error: null,
  });
  assert.equal(good.ok, true);
  assert.equal(good.model.value, 'console.moodUserCount:{"count":1} · console.moodAgentOn');
});

test('4.6 V07: F diary and autonomy cards isolate malformed reads and never present an unknown state as success', () => {
  const warnings = [];
  const plugin = loadPlugin({ console: { warn: (...args) => warnings.push(args) } });
  const cards = Object.fromEntries(plugin.__consoleRegistry.cards.map((card) => [card.id, card]));
  const diary = cards['f-diary-summary'];
  const autonomy = cards['autonomy-status'];
  assert.ok(diary && autonomy, '4.6 cards must be registered');
  const t = (key) => key;
  const context = (data) => ({ t, lang: 'zh', data, loading: false, error: null });
  const readCard = plugin.__consoleRegistry.readCard;

  const badDiary = readCard(diary, context({ fDiarySummary: 'BAD_SECRET_VALUE' }));
  assert.equal(badDiary.ok, false);
  assert.equal(badDiary.model, null);
  const badAutonomy = readCard(autonomy, context({ autonomy: 42 }));
  assert.equal(badAutonomy.ok, false);
  assert.equal(badAutonomy.model, null);
  assert.deepEqual(warnings.map(([event, meta]) => [event, meta.cardId, meta.kind]), [
    ['soulheart.console.card_error', 'f-diary-summary', 'read'],
    ['soulheart.console.card_error', 'autonomy-status', 'read'],
  ]);
  assert.equal(JSON.stringify(warnings).includes('BAD_SECRET_VALUE'), false);

  const unknownDiary = readCard(diary, context({ fDiarySummary: { ok: false, code: 'secret-code', count: 5 } }));
  assert.equal(unknownDiary.ok, true);
  assert.equal(unknownDiary.model.value, 'value.unavailable');
  assert.equal(JSON.stringify(unknownDiary.model).includes('secret-code'), false);
  const unknownAutonomy = readCard(autonomy, context({ autonomy: { ok: false, code: 'secret-code' } }));
  assert.equal(unknownAutonomy.ok, true);
  assert.equal(unknownAutonomy.model.value, 'value.unavailable');
  assert.equal(JSON.stringify(unknownAutonomy.model).includes('secret-code'), false);

  const goodDiary = readCard(diary, context({ fDiarySummary: { ok: true, count: 2, quarantinedCount: 0, latestOccurredAt: null } }));
  assert.equal(goodDiary.ok, true);
  assert.equal(goodDiary.model.label, 'card.fDiary');
  assert.equal(goodDiary.model.value, 'console.fDiarySummary');
  const goodAutonomy = readCard(autonomy, context({
    autonomy: { ok: true, phase: 'active', budget: { calls: 1, limits: { maxCallsPerDay: 3 }, tokens: 10, limits2: null },
      userSummary: { sources: ['diary-review'] }, lastDecision: { outcome: 'quiet', candidates: ['diary-review'] }, nextDueAtUtcMs: null },
  }));
  assert.equal(goodAutonomy.ok, true);
  assert.equal(goodAutonomy.model.value, 'console.autonomySummary');
  assert.match(goodAutonomy.model.help, /console\.autonomyLast/);
});
