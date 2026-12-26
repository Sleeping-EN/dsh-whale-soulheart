/**
 * H memory path checks, adapted from the disposable H-0 prototype.
 *
 * Production H data lives under $DSH_HOME/soulheart/h-memory, not under the
 * system temp directory. The root is resolved natively once; every candidate
 * path is checked by path segments and by the deepest existing real ancestor
 * so a directory link/junction cannot silently escape the H data root.
 */
import fs from 'node:fs';
import path from 'node:path';

export class HMemoryPathError extends Error {
  constructor(message) {
    super(message);
    this.code = 'H_MEMORY_PATH_OUTSIDE';
  }
}

export function ensureHMemoryRoot(rootDir) {
  if (typeof rootDir !== 'string' || !rootDir.trim()) throw new HMemoryPathError('H memory rootDir required');
  const absolute = path.resolve(rootDir);
  fs.mkdirSync(absolute, { recursive: true });
  let root;
  try { root = fs.realpathSync.native(absolute); } catch { throw new HMemoryPathError(`H memory root cannot be resolved: ${rootDir}`); }
  if (!fs.statSync(root).isDirectory()) throw new HMemoryPathError(`H memory root is not a directory: ${rootDir}`);
  return root;
}

export function resolveInsideHMemoryRoot(rootDir, candidate) {
  const rootReal = fs.realpathSync.native(path.resolve(rootDir));
  const absolute = path.resolve(rootReal, candidate);
  const rel = path.relative(rootReal, absolute);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new HMemoryPathError(`path is outside the H memory root: ${candidate}`);
  }
  let existing = absolute;
  while (!fs.existsSync(existing)) {
    const parent = path.dirname(existing);
    if (parent === existing) break;
    existing = parent;
  }
  const existingReal = fs.realpathSync.native(existing);
  const realRel = path.relative(rootReal, existingReal);
  if (realRel === '..' || realRel.startsWith(`..${path.sep}`) || path.isAbsolute(realRel)) {
    throw new HMemoryPathError(`path resolves outside the H memory root via a link: ${candidate}`);
  }
  return absolute;
}

export function relativeInsideHMemoryRoot(rootDir, relativePath) {
  return resolveInsideHMemoryRoot(rootDir, relativePath);
}
