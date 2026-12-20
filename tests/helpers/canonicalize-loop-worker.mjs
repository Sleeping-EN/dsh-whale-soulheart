import fsp from 'node:fs/promises';
import { canonicalStateFilePath } from '../../src/host/state-lock.js';

const [target, readyFile] = process.argv.slice(2);
await fsp.writeFile(readyFile, 'ready', 'utf8');

for (;;) {
  try {
    canonicalStateFilePath(target);
  } catch {
    // The target is being replaced during this test; keep the loop hot.
  }
}
