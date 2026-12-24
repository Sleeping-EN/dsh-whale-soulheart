/* Child process for the C mood cross-process write race test. */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createCMoodService } from '../../src/host/c-mood-service.js';
import { makeWorkspaceIdentity } from '../../src/host/c-mood-workspace.js';

const [dir, dataRoot, text, ready, go] = process.argv.slice(2);
const workspace = makeWorkspaceIdentity(dir, 'Writer workspace');
const service = createCMoodService({ dataRoot });
const preview = await service.previewAction(workspace, 'user-add', {
  occurred_date: '2026-12-24', occurred_time: null, time_zone: 'Asia/Shanghai', text,
}, { entry: 'conversation', actor: 'agent' });
if (!preview.ok) {
  process.stdout.write(JSON.stringify({ ok: false, code: preview.code ?? 'preview-failed' }));
  process.exit(0);
}
await fsp.writeFile(ready, 'ready', 'utf8');
for (;;) {
  try { await fsp.stat(go); break; } catch { await new Promise((resolve) => setTimeout(resolve, 5)); }
}
const applied = await service.applyPlanAfterHostApproval(preview.planId, {
  workspace, approvalOutcome: 'allowed-once',
});
process.stdout.write(JSON.stringify({
  ok: applied.ok === true,
  code: applied.ok ? null : (applied.code ?? 'apply-failed'),
  revision: applied.revision ?? null,
}));
