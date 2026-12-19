#!/usr/bin/env node
/**
 * Document Mode validator. Run with Node alone; no DSH plugin or host API is
 * involved. Reads a state file and prints only status/issues, never its value.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseStateText, STATE_SCHEMA_VERSION } from '../protocol/validate-rhythm.mjs';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const files = args.filter((arg) => arg !== '--json');

if (files.length !== 1) {
  console.error('Usage: node scripts/check-rhythm.mjs <rhythm.json> [--json]');
  process.exit(2);
}

const filePath = path.resolve(files[0]);
let text;
try {
  text = await readFile(filePath, 'utf8');
} catch (error) {
  const code = typeof error?.code === 'string' ? error.code : 'UNKNOWN';
  console.error(`无法读取 ${filePath}: ${code}`);
  process.exit(2);
}

const result = parseStateText(text);
if (result.status === 'ok') {
  if (asJson) {
    console.log(JSON.stringify({ status: 'ok', schemaVersion: result.schemaVersion, file: filePath }));
  } else {
    console.log(`通过：${filePath}（schema_version ${result.schemaVersion}；文档模式验证只读，不修改文件）`);
  }
  process.exit(0);
}

const summary = {
  status: result.status,
  supportedSchemaVersion: STATE_SCHEMA_VERSION,
  file: filePath,
  issues: result.issues ?? [],
};
if (asJson) {
  console.log(JSON.stringify(summary));
} else {
  console.error(`未通过：${result.status}（${filePath}）`);
  for (const issue of summary.issues.slice(0, 12)) {
    console.error(`- ${issue.path}: ${issue.code}`);
  }
  if (summary.issues.length > 12) console.error(`- ... 另有 ${summary.issues.length - 12} 项`);
}
process.exit(1);
