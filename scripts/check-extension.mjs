#!/usr/bin/env node
/**
 * Document Mode helper for user-owned Soulheart extensions. It validates an
 * extension file, prints a starter template, or creates a new template only
 * when the destination does not exist. It never edits official protocol files.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseExtensionText } from '../protocol/validate-extension.mjs';

export const TEMPLATE = {
  protocolVersion: '1.0.0',
  notes: 'User-owned Soulheart extension. Official protocol files remain the defaults.',
  modules: [
    {
      id: 'custom.example',
      name: 'Example custom module',
      description: 'A format example only; this module is not executed by the plugin.',
      fields: { example_field: { type: 'string', description: 'Describe your field here.' } },
      rules: ['Describe a user-defined behavior rule here.'],
    },
  ],
};

const args = process.argv.slice(2);
if (args.includes('--template')) {
  console.log(JSON.stringify(TEMPLATE, null, 2));
  process.exit(0);
}

if (args[0] === '--init') {
  const target = args[1];
  if (!target) {
    console.error('Usage: node scripts/check-extension.mjs --init <file.json>');
    process.exit(2);
  }
  try {
    await writeFile(path.resolve(target), `${JSON.stringify(TEMPLATE, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    console.log(`created: ${path.resolve(target)}`);
    process.exit(0);
  } catch (error) {
    if (error?.code === 'EEXIST') {
      console.error(`refused: ${path.resolve(target)} already exists`);
    } else {
      console.error(`failed: ${error?.code ?? 'UNKNOWN'}`);
    }
    process.exit(1);
  }
}

const asJson = args.includes('--json');
const files = args.filter((arg) => arg !== '--json');
if (files.length !== 1) {
  console.error('Usage: node scripts/check-extension.mjs <file.json> [--json]');
  process.exit(2);
}

const filePath = path.resolve(files[0]);
let text;
try {
  text = await readFile(filePath, 'utf8');
} catch (error) {
  console.error(`无法读取 ${filePath}: ${error?.code ?? 'UNKNOWN'}`);
  process.exit(2);
}
const result = parseExtensionText(text);
if (result.status === 'ok') {
  console.log(asJson
    ? JSON.stringify({ status: 'ok', file: filePath, moduleCount: result.data.modules?.length ?? 0 })
    : `通过：${filePath}（用户扩展文件；当前插件不执行自定义模块）`);
  process.exit(0);
}
const summary = { status: result.status, file: filePath, issues: result.issues ?? [] };
if (asJson) console.log(JSON.stringify(summary));
else {
  console.error(`未通过：${result.status}（${filePath}）`);
  for (const issue of summary.issues.slice(0, 12)) console.error(`- ${issue.path || '$'}: ${issue.code}`);
}
process.exit(1);
