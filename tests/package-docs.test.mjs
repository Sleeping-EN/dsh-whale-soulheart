import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ALLOWED_DOCS, REQUIRED_PACKAGE_FILES, checkPackageDocs, getPackFiles, ROOT } from '../scripts/check-package-docs.mjs';

const packFiles = getPackFiles();
const read = (rel, mutate) => {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  return mutate && mutate[rel] ? mutate[rel](text) : text;
};

test('package docs: every shipped local link, anchor and image resolves in the npm allowlist', () => {
  const result = checkPackageDocs();
  assert.equal(result.ok, true, result.issues.join('\n'));
  assert.ok(result.stats.links > 100, `expected a meaningful link scan, got ${result.stats.links}`);
  assert.equal(result.stats.repoOnlyImages, 6, 'the two READMEs each reference three GitHub-only homepage images');
});

test('package docs: removing the DSH detail image is caught as a missing required resource', () => {
  const withoutDetail = packFiles.filter((file) => file !== 'docs/DETAIL.png');
  const result = checkPackageDocs({ files: withoutDetail });
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.includes('missing required package resource: docs/DETAIL.png')));
});

test('package docs: broken local links and missing heading anchors fail', () => {
  const broken = checkPackageDocs({ readFile: (file) => read(file, {
    'docs/README.md': (text) => `${text}\n\n[broken link](4.4/does-not-exist.md)\n`,
  }) });
  assert.equal(broken.ok, false);
  assert.ok(broken.issues.some((issue) => issue.includes('package-local link target missing: 4.4/does-not-exist.md')));
  const badAnchor = checkPackageDocs({ readFile: (file) => read(file, {
    'docs/README.md': (text) => `${text}\n\n[bad anchor](4.4/4.4.1-user-guide.md#this-anchor-does-not-exist)\n`,
  }) });
  assert.equal(badAnchor.ok, false);
  assert.ok(badAnchor.issues.some((issue) => issue.includes('missing anchor in docs/4.4/4.4.1-user-guide.md')));
});

test('package docs: old documentation accidentally added back to the package is rejected', () => {
  const extra = [...packFiles, 'docs/4.3/4.3.1-user-guide.md'];
  const result = checkPackageDocs({ files: extra });
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.includes('historical/unexpected docs file is shipped: docs/4.3/4.3.1-user-guide.md')));
});

test('package manifest uses an explicit docs allowlist and check includes the package docs checker', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(Array.isArray(pkg.files));
  assert.equal(pkg.files.includes('docs'), false);
  assert.ok(pkg.files.includes('docs/README.md') && pkg.files.includes('docs/DETAIL.png'));
  assert.match(pkg.scripts.check, /npm run package:docs:check/);
  assert.equal(pkg.scripts['package:docs:check'], 'node scripts/check-package-docs.mjs');
});

test('package docs: current 4.16 release documents are shipped; the maintenance template stays repository-only', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const current = [
    'docs/4.16/4.16.0-release-notes.md', 'docs/4.16/4.16.0-release-notes.en.md',
    'docs/4.16/4.16.0-user-guide.md', 'docs/4.16/4.16.0-user-guide.en.md',
    'docs/4.16/4.16.0-verification.md', 'docs/4.16/4.16.0-verification.en.md',
    'docs/4.16/4.16.0-exit-guide.md', 'docs/4.16/4.16.0-exit-guide.en.md',
    'docs/4.16/wiki-scope-and-status.md',
  ];
  for (const file of current) {
    assert.ok(pkg.files.includes(file), `package files missing ${file}`);
    assert.ok(packFiles.includes(file), `npm pack file list missing ${file}`);
  }
  assert.equal(pkg.files.includes('docs/maintenance/module-status-template.md'), false);
  assert.equal(packFiles.includes('docs/maintenance/module-status-template.md'), false);
});

test('package docs: current 5.1.0 candidate documents are shipped and allowlisted', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const current = [
    'docs/5.1/5.1.0-release-notes.md', 'docs/5.1/5.1.0-release-notes.en.md',
    'docs/5.1/5.1.0-user-guide.md', 'docs/5.1/5.1.0-user-guide.en.md',
    'docs/5.1/wiki-scope-and-status.md',
  ];
  for (const file of current) {
    assert.ok(pkg.files.includes(file), `package files missing ${file}`);
    assert.ok(packFiles.includes(file), `npm pack file list missing ${file}`);
    assert.ok(ALLOWED_DOCS.has(file), `package docs allowlist missing ${file}`);
    assert.ok(REQUIRED_PACKAGE_FILES.includes(file), `required package files missing ${file}`);
  }
});
