import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConsoleViewService } from '../src/host/console-view-service.js';
import { createIndividualConfigService } from '../src/host/individual-config-service.js';
import { createIndividualTemplateService, INDIVIDUAL_TEMPLATE_EXCLUDED } from '../src/host/individual-template-service.js';

const W = `ws_${'a'.repeat(32)}`;
const NOW = () => Date.parse('2026-12-30T00:00:00Z');

async function setup(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'soulheart-template-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const viewsPath = path.join(dir, 'console-views.json');
  const configPath = path.join(dir, 'individual-config.json');
  const templatePath = path.join(dir, 'individual-config-templates.json');
  const views = createConsoleViewService({
    viewsPath, legacyLayoutsPath: path.join(dir, 'console-layouts.json'),
    verifyTarget: async () => ({ ok: false }),
    targetCatalog: async () => ({ ok: true, candidates: [], binding: null }),
    now: NOW,
  });
  const config = createIndividualConfigService({ configPath, viewsPath, now: NOW });
  const templates = createIndividualTemplateService({ templatePath, configService: config, now: NOW });
  const a = (await views.createIndividual({ label: '甲鱼' })).individual.individualId;
  const b = (await views.createIndividual({ label: '乙鱼' })).individual.individualId;
  return { dir, viewsPath, configPath, templatePath, views, config, templates, a, b };
}

async function setExpression(config, individualId, text) {
  const preview = await config.preview({ action: 'set-individual-expression', individualId, text });
  assert.equal(preview.ok, true, JSON.stringify(preview));
  const applied = await config.apply({ planId: preview.planId, confirm: true });
  assert.equal(applied.ok, true, JSON.stringify(applied));
}

test('4.17 Q630/Q631: templates copy only the allow-listed expression field, exclude everything else, and apply after confirmation', async (t) => {
  const env = await setup(t);
  await setExpression(env.config, env.a, '说话短一点。');
  const savePreview = await env.templates.savePreview({ name: '简短表达', sourceIndividualId: env.a });
  assert.equal(savePreview.ok, true);
  assert.deepEqual(savePreview.fields, [{ key: 'expression.preference', value: '说话短一点。' }]);
  assert.equal(savePreview.excluded.some((item) => item.key === 'authorization'), true);
  assert.equal(savePreview.excluded.some((item) => item.key === 'memory'), true);
  assert.equal(savePreview.excluded.some((item) => item.key === 'persona-text'), true);
  assert.equal(savePreview.excluded.some((item) => item.key === 'session-bindings'), true);
  assert.equal((await env.templates.save({ planId: savePreview.planId })).code, 'confirm-required');
  assert.equal(await fsp.readFile(env.templatePath, 'utf8').catch(() => null), null, 'no file is written before confirmation');
  const saved = await env.templates.save({ planId: savePreview.planId, confirm: true });
  assert.equal(saved.ok, true);
  assert.equal(saved.template.version, 1);
  assert.equal(saved.template.source.individualId, env.a);
  assert.deepEqual(Object.keys(saved.template.fields), ['expression.preference']);

  const listed = await env.templates.list();
  assert.equal(listed.ok, true);
  assert.equal(listed.templates.length, 1);
  assert.equal(listed.individuals.length, 2);
  assert.deepEqual(listed.fields, ['expression.preference']);
  assert.equal(listed.excluded.length, INDIVIDUAL_TEMPLATE_EXCLUDED.length);
  const onDisk = JSON.parse(await fsp.readFile(env.templatePath, 'utf8'));
  assert.deepEqual(Object.keys(onDisk.templates[saved.template.templateId].fields), ['expression.preference']);
  assert.equal(JSON.stringify(onDisk).includes('说话短一点。共享'), false);

  const applyPreview = await env.templates.applyPreview({ templateId: saved.template.templateId, targetIndividualId: env.b });
  assert.equal(applyPreview.ok, true);
  assert.equal(applyPreview.fields[0].from, null);
  assert.equal(applyPreview.fields[0].to, '说话短一点。');
  assert.equal(applyPreview.template.version, 1);
  assert.equal((await env.config.catalog()).individuals.find((item) => item.individualId === env.b).expression.preference, null,
    'apply preview writes nothing');
  const applied = await env.templates.apply({ planId: applyPreview.planId, confirm: true });
  assert.equal(applied.ok, true);
  assert.equal(applied.configApplied, true);
  assert.equal((await env.config.catalog()).individuals.find((item) => item.individualId === env.b).expression.preference, '说话短一点。');
  const afterApply = await env.templates.list();
  assert.equal(afterApply.applications.length, 1);
  assert.equal(afterApply.applications[0].templateVersion, 1);
  assert.equal(afterApply.applications[0].targetIndividualId, env.b);
});

test('4.17 Q631: editing a template creates a new version and never silently follows an applied target', async (t) => {
  const env = await setup(t);
  await setExpression(env.config, env.a, '旧表达。');
  const p1 = await env.templates.savePreview({ name: '表达', sourceIndividualId: env.a });
  const t1 = (await env.templates.save({ planId: p1.planId, confirm: true })).template;
  const ap1 = await env.templates.applyPreview({ templateId: t1.templateId, targetIndividualId: env.b });
  assert.equal((await env.templates.apply({ planId: ap1.planId, confirm: true })).ok, true);

  await setExpression(env.config, env.a, '新表达。');
  const p2 = await env.templates.savePreview({ templateId: t1.templateId, name: '表达 v2', sourceIndividualId: env.a });
  assert.equal(p2.ok, true);
  const t2 = (await env.templates.save({ planId: p2.planId, confirm: true })).template;
  assert.equal(t2.version, 2);
  assert.equal(t2.templateId, t1.templateId);
  assert.equal(t2.name, '表达 v2');
  const stillOld = await env.config.catalog();
  assert.equal(stillOld.individuals.find((item) => item.individualId === env.b).expression.preference, '旧表达。',
    'editing the template does not rewrite the already applied target');
  const listed = await env.templates.list();
  assert.equal(listed.applications[0].templateVersion, 1);
  assert.equal(listed.applications[0].value, '旧表达。');

  const ap2 = await env.templates.applyPreview({ templateId: t2.templateId, targetIndividualId: env.b });
  assert.equal(ap2.template.version, 2);
  assert.equal((await env.templates.apply({ planId: ap2.planId, confirm: true })).ok, true);
  assert.equal((await env.config.catalog()).individuals.find((item) => item.individualId === env.b).expression.preference, '新表达。');
  assert.equal((await env.templates.list()).applications[0].templateVersion, 2);
});

test('4.17 Q630/Q631: stale previews and cancel write nothing', async (t) => {
  const env = await setup(t);
  await setExpression(env.config, env.a, '一。');
  const p1 = await env.templates.savePreview({ name: '模板', sourceIndividualId: env.a });
  const t1 = (await env.templates.save({ planId: p1.planId, confirm: true })).template;

  const applyPreview = await env.templates.applyPreview({ templateId: t1.templateId, targetIndividualId: env.b });
  await setExpression(env.config, env.a, '二。');
  const p2 = await env.templates.savePreview({ templateId: t1.templateId, name: '模板', sourceIndividualId: env.a });
  assert.equal((await env.templates.save({ planId: p2.planId, confirm: true })).ok, true);
  const stale = await env.templates.apply({ planId: applyPreview.planId, confirm: true });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'preview-stale');
  assert.equal((await env.config.catalog()).individuals.find((item) => item.individualId === env.b).expression.preference, null,
    'a stale template apply leaves the target untouched');

  const toCancel = await env.templates.applyPreview({ templateId: t1.templateId, targetIndividualId: env.b });
  const cancelled = await env.templates.cancel({ planId: toCancel.planId });
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.changed, true);
  assert.equal((await env.templates.apply({ planId: toCancel.planId, confirm: true })).code, 'preview-not-found');
  assert.equal((await env.config.catalog()).individuals.find((item) => item.individualId === env.b).expression.preference, null);
  assert.equal((await env.templates.list()).applications.length, 0);
});
