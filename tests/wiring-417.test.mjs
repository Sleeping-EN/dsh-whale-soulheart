import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('4.17 wiring: Host RPC registers identity, channel, individual config and template handlers', () => {
  const rpc = read('src/host/rpc.js');
  for (const handler of [
    'console.createIndividualPreview', 'console.createIndividualApply', 'console.setIndividualDisplay', 'console.bindChannelPreview',
    'console.bindChannelApply', 'console.unbindChannel',
    'individualConfig.catalog', 'individualConfig.resolve', 'individualConfig.preview',
    'individualConfig.apply', 'individualConfig.cancel',
    'individualTemplate.list', 'individualTemplate.savePreview', 'individualTemplate.save',
    'individualTemplate.applyPreview', 'individualTemplate.apply', 'individualTemplate.cancel',
  ]) {
    assert.equal(rpc.includes(`handlers['${handler}']`), true, `missing RPC handler ${handler}`);
  }
  assert.equal(rpc.includes("handlers['console.rebindApply']"), true, 'existing view rebind handler must remain');
  assert.equal(rpc.includes("handlers['console.unbindApply']"), true, 'existing view unbind handler must remain');
});

test('4.17 wiring: Host constructs the services, registers the migration step, passes them to RPC and attaches the prompt context', () => {
  const host = read('src/host/index.js');
  assert.equal(host.includes('migrations: [individualIdentityMigration]'), true);
  assert.equal(host.includes('createIndividualConfigService('), true);
  assert.equal(host.includes('createIndividualTemplateService('), true);
  assert.equal(host.includes('individualConfig: individualConfigService'), true);
  assert.equal(host.includes('individualTemplates: individualTemplateService'), true);
  assert.equal(host.includes('attachIndividualPrompt(prompt, individualConfigService)'), true);
  assert.equal(host.includes("'soulheart.individual-expression-prompt'"), true);
  assert.equal(host.includes('hostCapabilities: probeHostCapabilities()'), true);
  const data = read('src/host/data-service.js');
  assert.equal(data.includes('buildHostCompatibility('), true);
  assert.equal(data.includes("'maintenance', 'dsh-compatibility-matrix.json'"), true);
  const layout = read('src/host/data-layout.js');
  for (const id of ['individual-config', 'individual-templates', 'ui-preferences', 'g-proactive-stop-intent']) {
    assert.equal(layout.includes(`id: '${id}'`), true, `data layout missing ${id}`);
  }
});

test('4.17 wiring: the control centre mounts the new sections and they never stop or delete modules', () => {
  const client = read('src/client/index.js');
  for (const component of ['IndividualChannelSection', 'IndividualConfigSection', 'ConfigTemplateSection', 'HostCompatCard']) {
    assert.equal(client.includes(`function ${component}(`), true, `client component missing ${component}`);
    assert.equal(client.includes(`h(${component},`), true, `client component not mounted ${component}`);
  }
  const start = client.indexOf('function IndividualChannelSection(');
  const end = client.indexOf('function Dashboard(', start);
  assert.ok(start > 0 && end > start);
  const block = client.slice(start, end);
  for (const forbidden of ['integration.exit', 'heartbeat.cancel', 'life.cancel', 'autonomy.cancel', "control.pauseCurrent", 'control.resumeLast']) {
    assert.equal(block.includes(forbidden), false, `4.17 UI block must not call ${forbidden}`);
  }
  for (const rpc of [
    'console.createIndividualPreview', 'console.createIndividualApply', 'console.setIndividualDisplay', 'console.bindChannelPreview',
    'console.bindChannelApply', 'console.unbindChannel', 'individualConfig.catalog',
    'individualConfig.preview', 'individualConfig.apply', 'individualTemplate.list',
    'individualTemplate.savePreview', 'individualTemplate.applyPreview', 'individualTemplate.apply',
  ]) {
    assert.equal(block.includes(`'${rpc}'`), true, `client does not call ${rpc}`);
  }
  assert.equal(block.includes("scope.candidates"), true);
  assert.equal(block.includes("confirm: true"), true, 'config and template applies require explicit confirmation');
  assert.equal(client.includes('soulheart-417-host'), true);
});
