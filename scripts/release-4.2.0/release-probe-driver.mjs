import fs from 'node:fs';
import path from 'node:path';

export const name = 'soulheart-release-4-2-probe';
export const inject = ['loader'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function writeResult(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function inspectTools(ctx) {
  let tools;
  try { tools = ctx.get('tools'); } catch (error) { return { error: `get-tools:${error?.message || error}` }; }
  if (!tools) return { present: false };
  const report = { present: true };
  try {
    report.soulheartTools = typeof tools.getAll === 'function'
      ? tools.getAll().map((tool) => tool.name).filter((toolName) => toolName.startsWith('soulheart_')).sort()
      : null;
  } catch (error) { report.listError = String(error?.message || error); }
  try {
    const readiness = typeof tools.get === 'function' ? tools.get('soulheart_readiness') : null;
    if (readiness && typeof readiness.execute === 'function') {
      report.readiness = await readiness.execute({}, { signal: new AbortController().signal });
    }
  } catch (error) { report.readinessError = String(error?.message || error); }
  return report;
}

export function apply(ctx, config) {
  const timer = setTimeout(async () => {
    const report = { label: config.label ?? null, atUtcMs: Date.now() };
    try {
      let heartbeat = null;
      try { heartbeat = ctx.get('soulheartHeartbeat'); } catch (error) {
        report.heartbeatServiceError = String(error?.message || error);
      }
      report.heartbeatServicePresent = Boolean(heartbeat);
      if (heartbeat) {
        try { report.heartbeatView = await heartbeat.viewState(); } catch (error) {
          report.heartbeatViewError = String(error?.message || error);
        }
      }
      report.tools = await inspectTools(ctx);
      if (config.migrationPreview === true) {
        try {
          const tools = ctx.get('tools');
          const previewTool = tools && typeof tools.get === 'function'
            ? tools.get('soulheart_routine_migration_preview') : null;
          if (previewTool && typeof previewTool.execute === 'function') {
            report.migrationPreview = await previewTool.execute(
              { timeZone: config.migrationTimeZone || 'Asia/Shanghai' },
              { signal: new AbortController().signal },
            );
          } else {
            report.migrationPreview = { ok: false, code: 'tool-unavailable' };
          }
        } catch (error) { report.migrationPreviewError = String(error?.message || error); }
      }
      if (config.settleMs > 0) await sleep(config.settleMs);
    } catch (error) {
      report.error = String(error?.stack || error);
    }
    writeResult(config.resultFile, report);
  }, config.readyDelayMs ?? 900);
  ctx.effect(() => () => clearTimeout(timer));
}
