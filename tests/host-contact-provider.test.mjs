import test from 'node:test';
import assert from 'node:assert/strict';
import { createHiddenContactProvider } from '../src/host/host-contact-provider.js';

test('documented nested decision/content providers are called through decide/generate', async () => {
  const root = {
    decision: {
      hiddenOutput: true, available: true, prefix: 'qa-rest',
      async decide(context) { return { schemaVersion: 1, decision: 'rest', reasonCode: this.prefix, context }; },
    },
    content: {
      hiddenOutput: true,
      async generate(context) { return { text: `generated:${context.kind}` }; },
    },
  };
  const decision = createHiddenContactProvider(() => root, 'decide');
  const content = createHiddenContactProvider(() => root, 'generate');
  assert.equal(decision.hiddenOutput, true);
  assert.equal(decision.available(), true);
  assert.equal(content.available(), true);
  assert.deepEqual(await decision.decide({ candidate: 'c1' }), {
    schemaVersion: 1, decision: 'rest', reasonCode: 'qa-rest', context: { candidate: 'c1' },
  });
  assert.deepEqual(await content.generate({ kind: 'greeting' }), { text: 'generated:greeting' });
});

test('direct callable and direct object providers are supported without an invoke shim', async () => {
  const fn = async (context) => ({ text: `fn:${context.id}` });
  fn.hiddenOutput = true;
  const direct = createHiddenContactProvider(() => ({ generate: fn }), 'generate');
  assert.equal(direct.available(), true);
  assert.deepEqual(await direct.generate({ id: 'x' }), { text: 'fn:x' });

  const object = createHiddenContactProvider(() => ({
    decision: { hiddenOutput: true, async decide() { return { decision: 'keep-thought' }; } },
  }), 'decide');
  assert.equal(object.available(), true);
  assert.deepEqual(await object.decide({}), { decision: 'keep-thought' });
});

test('legacy invoke-only providers keep working', async () => {
  const root = {
    decision: { hiddenOutput: true, async invoke(context) { return { decision: 'defer', at: context.now }; } },
  };
  const provider = createHiddenContactProvider(() => root, 'decide');
  assert.equal(provider.available(), true);
  assert.deepEqual(await provider.decide({ now: 7 }), { decision: 'defer', at: 7 });
});

test('provider visibility is lazy and every call re-reads the Host service', async () => {
  let root = null;
  const provider = createHiddenContactProvider(() => root, 'decide');
  assert.equal(provider.available(), false);
  await assert.rejects(() => provider.decide({}), (error) => error.code === 'model-unavailable');
  root = {
    decision: { hiddenOutput: true, async decide() { return { decision: 'contact' }; } },
  };
  assert.equal(provider.available(), true);
  assert.deepEqual(await provider.decide({}), { decision: 'contact' });
  root = {
    decision: { hiddenOutput: true, available: () => false, async decide() { return { decision: 'contact' }; } },
  };
  assert.equal(provider.available(), false);
  await assert.rejects(() => provider.decide({}), (error) => error.code === 'model-unavailable');
});

test('missing, visible-output and unavailable providers fail closed as unavailable', async () => {
  for (const root of [
    null,
    {},
    { decision: { hiddenOutput: false, async decide() { return { decision: 'contact' }; } } },
    { decision: { hiddenOutput: true, available: false, async decide() { return { decision: 'contact' }; } } },
  ]) {
    const provider = createHiddenContactProvider(() => root, 'decide');
    assert.equal(provider.available(), false, JSON.stringify(root));
    await assert.rejects(() => provider.decide({}), (error) => error.code === 'model-unavailable');
  }
  const readerThrows = createHiddenContactProvider(() => { throw new Error('service gone'); }, 'generate');
  assert.equal(readerThrows.available(), false);
  await assert.rejects(() => readerThrows.generate({}), (error) => error.code === 'model-unavailable');
});

test('invalid provider constructors are rejected and available() exceptions become unavailable', async () => {
  assert.throws(() => createHiddenContactProvider(null, 'decide'));
  assert.throws(() => createHiddenContactProvider(() => null, 'other'));
  const provider = createHiddenContactProvider(() => ({
    content: { hiddenOutput: true, available() { throw new Error('probe failed'); }, async generate() { return { text: 'x' }; } },
  }), 'generate');
  assert.equal(provider.available(), false);
  await assert.rejects(() => provider.generate({}), (error) => error.code === 'model-unavailable');
});
