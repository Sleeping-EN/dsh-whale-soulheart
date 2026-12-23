import fs from 'node:fs';
import { createPlanHistory } from '../../src/host/plan-history.js';

const [historyFile, planId, gateFile, readyFile, targetPath] = process.argv.slice(2);
if (!historyFile || !planId || !gateFile || !readyFile || !targetPath) {
  throw new Error('usage: history-worker.mjs <historyFile> <planId> <gateFile> <readyFile> <targetPath>');
}

fs.writeFileSync(readyFile, 'ready', 'utf8');
const deadline = Date.now() + 15_000;
while (!fs.existsSync(gateFile)) {
  if (Date.now() > deadline) throw new Error('gate timeout');
  await new Promise((resolve) => setTimeout(resolve, 10));
}

const history = createPlanHistory(historyFile);
const result = await history.runExclusive((tx) => tx.persist({
  planId,
  status: 'applied',
  createdAt: new Date().toISOString(),
  targetPath,
  after: { today_plan: `cross-process ${planId}` },
}));
process.stdout.write(JSON.stringify(result));
