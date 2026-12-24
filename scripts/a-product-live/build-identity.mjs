import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Runtime content fingerprint. It intentionally excludes tests, scripts and
// docs so that evidence documents can be added after the tested code commit
// without changing what the installed plugin executes.
export const RUNTIME_DIGEST_ROOTS = ['package.json', 'cordis.patch.yml', 'client.js', 'icon.svg', 'src', 'locale', 'protocol'];

function walk(root, relative, out) {
  const absolute = path.join(root, relative);
  let stat;
  try { stat = fs.statSync(absolute); } catch { return; }
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(absolute, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      walk(root, path.join(relative, entry.name), out);
    }
  } else if (stat.isFile()) {
    out.push(relative);
  }
}

export function computeRuntimeDigest(installedDir) {
  const files = [];
  for (const root of RUNTIME_DIGEST_ROOTS) walk(installedDir, root, files);
  files.sort();
  const hash = crypto.createHash('sha256');
  for (const relative of files) {
    hash.update(relative.replaceAll('\\', '/'));
    hash.update('\0');
    hash.update(fs.readFileSync(path.join(installedDir, relative)));
    hash.update('\0');
  }
  return {
    sha256: hash.digest('hex'),
    fileCount: files.length,
    roots: RUNTIME_DIGEST_ROOTS,
    definition: 'sha256 over sorted relative path + NUL + content + NUL for runtime files',
  };
}

export function computeBuildIdentity({ repo, installedDir, commit, worktreeStatus }) {
  return {
    testedCommit: commit,
    worktreeAtStart: worktreeStatus.length === 0 ? 'clean' : 'dirty',
    worktreeStatusAtStart: worktreeStatus,
    installedRealpathMatchesRepo: fs.realpathSync(installedDir) === fs.realpathSync(repo),
    runtimeDigest: computeRuntimeDigest(installedDir),
    recordedAt: new Date().toISOString(),
  };
}
