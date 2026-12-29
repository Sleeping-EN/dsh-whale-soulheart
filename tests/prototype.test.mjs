import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import semver from 'semver';
import { MODULES, MODULE_IDS } from '../src/core/modules.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

const pkg = JSON.parse(read('package.json'));

test('package manifest declares a DSH Bundle and Client entry', () => {
  assert.equal(pkg.name, 'dsh-whale-soulheart');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml');
  assert.equal(pkg.dsh?.client?.platform, 'web');
  assert.equal(pkg.exports['.'], './src/host/index.js');
  assert.equal(pkg.exports['./client'], './client.js');
  assert.equal(pkg.exports['./icon'], './icon.png');
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json');
  assert.equal(pkg.engines?.dsh, '^0.4.0-rc.1');
  const compatible = (version) => semver.satisfies(version, pkg.engines.dsh, { includePrerelease: true });
  assert.equal(compatible('0.3.0-rc.5'), false);
  assert.equal(compatible('0.4.0-rc.1'), true);
  assert.equal(compatible('0.4.0-rc.2'), true, 'range acceptance is not verification');
  assert.equal(compatible('0.4.0'), true);
  assert.equal(compatible('0.4.1-alpha.1'), true);
  assert.equal(compatible('0.4.1'), true);
  assert.equal(compatible('0.5.0-rc.1'), false);
  assert.ok(pkg.files.includes('client.js'));
  assert.ok(pkg.files.includes('src'));
  assert.ok(pkg.files.includes('icon.png'));
  assert.ok(pkg.files.includes('cordis.patch.yml'));
  assert.ok(pkg.files.includes('locale'));
});

test('Bundle patch inserts the Soulheart Host row', () => {
  const patch = read('cordis.patch.yml');
  assert.match(patch, /^- insert:/m);
  assert.match(patch, /id: soulheart$/m);
  assert.match(patch, /name: dsh-whale-soulheart$/m);
});

test('the Host module exports an apply lifecycle', async () => {
  const host = await import('../src/host/index.js');
  assert.equal(typeof host.apply, 'function');
});

test('A–J module definitions are complete and explicitly documented-only', () => {
  assert.equal(MODULES.length, 10);
  assert.deepEqual([...MODULE_IDS], ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']);
  for (const module of MODULES) {
    assert.ok(module.name.zh && module.name.en);
    assert.ok(module.summary.zh && module.summary.en);
    assert.equal(module.state, 'documented');
    assert.equal(typeof module.requiresMemory, 'boolean');
  }
  assert.deepEqual(
    MODULES.filter((module) => module.requiresMemory).map((module) => module.id),
    ['F', 'H'],
  );
});

test('the generated client bundle matches the source', () => {
  const result = execFileSync(process.execPath, ['scripts/build-client.mjs', '--check'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.match(result, /matches the source/);
});

test('the Client bundle is a ModuleLoader module with a main panel and sidebar entry', () => {
  const client = read('client.js');
  assert.match(client, /window\.__ModuleLoader__\.load\(\{/);
  assert.match(client, /id: 'dsh-whale-soulheart'/);
  assert.match(client, /ctx\.slots\.inject\('main'/);
  assert.match(client, /ctx\.slots\.inject\('sidebar\.panellist'/);
  assert.match(client, /name: 'main', key: 'soulheart'/);
  assert.match(client, /name: 'sidebar\.panellist',\s+id: 'soulheart'/);
  assert.equal(client.includes('__SOULHEART_MODULES__'), false);
  assert.equal(client.includes('__SOULHEART_VERSION__'), false);
});

test('the Client loads one read-only snapshot through the scoped connection RPC', () => {
  const client = read('client.js');
  assert.match(client, /ctx\.connection\.rpc\.call\('\/api', 'soulheart'/);
  assert.match(client, /method: 'snapshot'/);
  assert.equal(client.includes("fetch('/api"), false);
});

test('the Host only lists schedule tasks and never calls a mutation API', () => {
  const host = ['src/host/index.js', 'src/host/state-service.js', 'src/host/rpc.js', 'src/host/state-file.js']
    .map(read).join('\n');
  assert.match(host, /schedule\.list\(/);
  for (const forbidden of [
    'schedule_create', 'schedule_edit', 'schedule.remove(', 'schedule.update(',
    'schedule.create(', 'schedule.edit(', 'schedule.delete(', 'schedule.pause(', 'schedule.resume(',
  ]) {
    assert.equal(host.includes(forbidden), false, forbidden);
  }
  assert.equal(/\.on\(['"]/.test(host), false);
});

test('user RPC mutations stay confirmation-gated; Agent setup is exposed only through Host approval', () => {
  const rpc = read('src/host/rpc.js');
  const data = read('src/host/data-service.js');
  for (const method of ['source.select', 'state.initialize', 'state.import', 'migration.apply', 'backups.restore']) {
    assert.equal(rpc.includes(`'${method}'`), true, method);
  }
  assert.match(data, /if \(confirm !== true\) return failure\('confirmation-required'\)/);
  for (const hostFile of ['src/host/rpc.js', 'src/host/data-service.js']) {
    const source = read(hostFile);
    assert.equal(source.includes('ctx.tools'), false, hostFile);
    assert.equal(source.includes('ctx.systemPrompt'), false, hostFile);
    assert.equal(source.includes('schedule.create'), false, hostFile);
    assert.equal(source.includes('schedule_edit'), false, hostFile);
  }
  const index = read('src/host/index.js');
  const tools = read('src/host/agent-tools.js');
  const service = read('src/host/setup-plan-service.js');
  assert.match(index, /createSoulheartAgentTools/);
  assert.match(index, /ctx\.inject\(\['tools'\],/);
  assert.equal(index.includes("ctx.get?.('tools')"), false);
  assert.match(tools, /approval\.request\(/);
  assert.match(service, /approvalOutcome !== APPROVAL_GRANT/);
  assert.equal(index.includes('ctx.systemPrompt'), false);
});

test('the prototype does not load private UI packages or embed a page', () => {
  const client = read('client.js');
  assert.equal(client.includes('@deepseek-ai/dsh-client-ui-primitives'), false);
  assert.equal(client.includes('<iframe'), false);
  assert.equal(client.includes('iframe'), false);
  assert.equal(client.includes('schedule_create'), false);
  assert.equal(client.includes('schedule_edit'), false);
  assert.equal(client.includes('fetch('), false);
});

test('locale metadata exists for the plugin entry', () => {
  for (const locale of ['en', 'zh']) {
    const metadata = JSON.parse(read(`locale/${locale}.json`)).meta;
    assert.equal(metadata.title, 'Soulheart');
    assert.ok(metadata.description.length > 20);
    assert.match(metadata.detail, /^docs\/DETAIL(?:\.zh)?\.md$/);
    const detail = read(metadata.detail);
    const lines = detail.split(/\r?\n/).filter((line) => line.trim());
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^!\[[^\]]+\]\([^)]+\.png\)$/);
  }
});

test('the project icon is a local 512px transparent PNG within the display size limit', () => {
  const icon = fs.readFileSync(path.join(root, 'icon.png'));
  assert.deepEqual([...icon.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(icon.readUInt32BE(16), 512);
  assert.equal(icon.readUInt32BE(20), 512);
  assert.equal(icon[25], 6);
  assert.ok(icon.length <= 256 * 1024);
});
