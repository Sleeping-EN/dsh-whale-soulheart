/**
 * Soulheart 4.18 Q662 read-only entry health tool. It works even when the
 * sidebar/entry is invisible: the Agent can call it and read the same guidance
 * as docs/4.18/4.18.0-troubleshooting.md. It never reinstalls or resets.
 */
const RESULT_SCHEMA = { type: 'object', additionalProperties: true };
function text(value) { return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }]; }
function renderResult(_args, value) { return text(value); }

export function createSoulheartEntryHealthTools({ entryHealth }) {
  const definitions = [{
    name: 'soulheart_entry_health',
    description: 'Read-only entry health for Soulheart: installation, Host background load, frontend registration, sidebar visibility and main panel availability, with installed vs loaded versions and a redacted diagnostic. Works without the visible UI. It never reinstalls, resets configuration or restarts DSH. If an observation is unavailable it reports unknown, not failure.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: { schema: RESULT_SCHEMA, render: renderResult },
    execute: async () => {
      try {
        if (!entryHealth) return { ok: false, code: 'entry-health-unavailable' };
        const health = await entryHealth.health({});
        if (!health?.ok) return health;
        return {
          ok: true, checkedAt: health.checkedAt, overall: health.overall,
          stages: health.stages, failedStages: health.failedStages, unknownStages: health.unknownStages,
          guidance: health.guidance, actionsTaken: health.actionsTaken, autoRepair: health.autoRepair,
          redactedDiagnostics: health.redactedDiagnostics,
        };
      } catch { return { ok: false, code: 'entry-health-failed' }; }
    },
  }];
  return {
    definitions,
    register(tools) {
      const disposers = definitions.map((definition) => tools.register(definition));
      return () => { for (const dispose of disposers.reverse()) { try { dispose(); } catch { /* already disposed */ } } };
    },
  };
}
