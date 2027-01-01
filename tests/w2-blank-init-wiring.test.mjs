import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('W2 blank H initialization: owner RPC handlers are registered', () => {
  const rpc = read('src/host/rpc.js');
  for (const name of ['h416.blankInitFacts', 'h416.blankInitPreview', 'h416.blankInitApply', 'h416.blankInitCancel']) {
    assert.ok(rpc.includes(`handlers['${name}']`), `missing RPC handler ${name}`);
  }
  assert.ok(rpc.includes('h.h416.blankInitFacts(scope.scope)'));
  assert.ok(rpc.includes('h.h416.blankInitPreview(scope.scope)'));
  assert.ok(rpc.includes('h.h416.blankInitApply(scope.scope'));
  assert.ok(rpc.includes('h.h416.cancelBlankInitPreview(scope.scope'));
  for (const block of ['h416.blankInitFacts', 'h416.blankInitPreview', 'h416.blankInitApply', 'h416.blankInitCancel']) {
    const start = rpc.indexOf(`handlers['${block}']`);
    const end = rpc.indexOf('};', start);
    const body = rpc.slice(start, end);
    assert.ok(body.includes('resolveHScope(payload)'), `${block} must resolve the owner scope`);
    assert.ok(body.includes('requireH416(scope)'), `${block} must require H`);
  }
});

test('W2 blank H initialization: client exposes preview/confirm/cancel UI only through explicit steps', () => {
  const client = read('src/client/index.js');
  for (const token of ['h416.blankInitPreview', 'h416.blankInitApply', 'h416.blankInitCancel']) {
    assert.ok(client.includes(`'${token}'`), `client does not call ${token}`);
  }
  for (const id of ['soulheart-h416-blank-init-preview', 'soulheart-h416-blank-init-apply', 'soulheart-h416-blank-init-cancel', 'soulheart-h416-blank-init-preview-panel']) {
    assert.ok(client.includes(id), `client is missing ${id}`);
  }
  assert.ok(client.includes('blankInitAvailable'), 'client does not consult blankInitAvailable');
  assert.ok(client.includes('blankInitBlockedReasons'), 'client does not render blocked reasons');
  assert.ok(client.includes('没有创建任何记忆'), 'client must report that no memory was created');
  assert.ok(client.includes('没有授予任何权限'), 'client must report that no permission was granted');
  assert.ok(client.includes('不创建记忆'), 'client must make the confirm action explicit about not creating a memory');
  assert.ok(client.includes('blank-init-not-fresh'), 'client must handle non-fresh rejection');
  assert.ok(client.includes('确认：初始化空白 H 主库') || client.includes('Explicitly confirm: initialize blank H primary'), 'confirm button must be explicit');
  // Each owner RPC is invoked from exactly one handler (preview / apply / cancel);
  // there is no effect or automatic call site that applies the preview.
  for (const token of ['h416.blankInitPreview', 'h416.blankInitApply', 'h416.blankInitCancel']) {
    const count = client.split(`'${token}'`).length - 1;
    assert.equal(count, 1, `${token} must have exactly one call site`);
  }
  assert.ok(!client.includes('useEffect(() => void previewBlankInit'), 'blank initialization must not be auto-previewed by an effect');
  assert.ok(!client.includes('useEffect(() => void applyBlankInit'), 'blank initialization must not be auto-applied by an effect');
});

test('W6 runtime stale 4.19/4.20 current-facing copy is cleaned to the 5.1.0 limits and current health guide', () => {
  const client = read('src/client/index.js');
  assert.ok(client.includes('5.1.0 控制中心重构带来'), 'limits.two zh should describe the current 5.1.0 control-centre refactor');
  assert.ok(client.includes('5.0.1 为上一公开正式版'), 'limits.two zh should name 5.0.1 as the previous public stable release');
  assert.ok(client.includes('The Soulheart 5.1.0 control-centre refactor brings'), 'limits.two en should describe the current 5.1.0 control-centre refactor');
  assert.ok(client.includes('5.0.1 is the previous public stable release'), 'limits.two en should name 5.0.1 as the previous public stable release');
  assert.equal(client.includes('4.20.0 正式版带来'), false, 'limits.two zh must not keep 4.20 as the current release');
  assert.equal(client.includes('The Soulheart 4.20.0 release brings'), false, 'limits.two en must not keep 4.20 as the current release');
  assert.equal(client.includes('4.19.0 为上一正式版'), false, 'limits.two zh must not keep 4.19 as the previous release');
  assert.equal(client.includes('the previous public release, 4.19.0'), false, 'limits.two en must not keep 4.19 as the previous release');
  const health = read('src/host/entry-health-service.js');
  assert.ok(health.includes("readmeTroubleshooting: 'docs/5.1/5.1.0-user-guide.md'"), 'entry health troubleshooting must point to the current 5.1.0 guide');
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/5.1/5.1.0-user-guide.md')), 'entry health troubleshooting guide must exist');
  assert.equal(health.includes("readmeTroubleshooting: 'docs/4.20/4.20.0-user-guide.md'"), false, 'entry health must not keep the 4.20 guide as current');
  assert.ok(!health.includes("docs/4.19/4.19.0-troubleshooting.md"), 'entry health must not point at the 4.19 troubleshooting page');
});
