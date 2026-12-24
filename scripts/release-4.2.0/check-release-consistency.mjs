#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const checks = [];
function check(name, pass, detail = null) { checks.push({ name, pass: Boolean(pass), detail }); }

check('package name', pkg.name === 'dsh-whale-soulheart', pkg.name);
check('package version 4.2.0', pkg.version === '4.2.0', pkg.version);
check('lock root version', lock.version === pkg.version, lock.version);
check('lock packages[""] version', lock.packages?.['']?.version === pkg.version, lock.packages?.['']?.version ?? null);
check('lock and package dependencies agree', JSON.stringify(lock.packages?.['']?.dependencies ?? {}) === JSON.stringify(pkg.dependencies ?? {}));
check('lock and package devDependencies agree', JSON.stringify(lock.packages?.['']?.devDependencies ?? {}) === JSON.stringify(pkg.devDependencies ?? {}));
check('node engine >=22', pkg.engines?.node === '>=22', pkg.engines?.node);
check('dsh engine ^0.3.0-rc.4', pkg.engines?.dsh === '^0.3.0-rc.4', pkg.engines?.dsh);
check('client bundle version', read('client.js').includes(`const VERSION = "${pkg.version}";`));
const releaseDocs = [
  'docs/4.2/4.2.0-release-notes.md', 'docs/4.2/4.2.0-release-notes.en.md',
  'docs/4.2/4.2.0-user-guide.md', 'docs/4.2/4.2.0-user-guide.en.md',
  'docs/4.2/4.2.0-a-product-user-guide.md', 'docs/4.2/4.2.0-a-productization.md',
  'docs/4.2/4.2.0-a-review-fix.md',
];
for (const rel of releaseDocs) check(`release doc present: ${rel}`, fs.existsSync(path.join(repo, rel)), rel);
const zh = read('README.md');
const en = read('README.en.md');
const changelog = read('CHANGELOG.md');
check('README zh names 4.2.0 release', zh.includes('**当前正式版本（2026-12-24 发布）：4.2.0**'));
check('README en names 4.2.0 release', en.includes('**Current release (released 2026-12-24): 4.2.0**'));
check('README zh links release notes', zh.includes('docs/4.2/4.2.0-release-notes.md'));
check('README en links release notes', en.includes('docs/4.2/4.2.0-release-notes.en.md'));
check('README zh links 4.2 user guide', zh.includes('docs/4.2/4.2.0-user-guide.md'));
check('README en links 4.2 user guide', en.includes('docs/4.2/4.2.0-user-guide.en.md'));
check('CHANGELOG has 4.2.0 release heading', changelog.includes('## [4.2.0] - 2026-12-24'));
check('CHANGELOG includes 4.1.1 fixes note', changelog.includes('随 4.2.0 交付的 4.1.1 修复线'));
const pkgFiles = Array.isArray(pkg.files) ? pkg.files : [];
check('package files include src', pkgFiles.includes('src'));
check('package files include docs', pkgFiles.includes('docs'));
check('package files exclude evidence', pkgFiles.includes('!docs/evidence'));
const failed = checks.filter((item) => !item.pass);
const report = { checkedAt: new Date().toISOString(), version: pkg.version, packageName: pkg.name, checks, passed: checks.length - failed.length, total: checks.length, ok: failed.length === 0 };
console.log(JSON.stringify(report, null, 2));
if (!report.ok) process.exitCode = 1;
