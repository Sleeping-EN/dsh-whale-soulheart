/**
 * Node 22 prints an ExperimentalWarning as soon as node:sqlite is imported.
 * The offline H CLI keeps machine-readable error JSON on stderr, so that
 * stream must stay parseable. Suppress only that specific SQLite banner;
 * other warnings, error codes and exit codes keep their normal behaviour.
 */
const SQLITE_EXPERIMENTAL = /^SQLite is an experimental feature\b/u;

export function suppressSqliteExperimentalWarning() {
  const original = process.emitWarning;
  process.emitWarning = function soulheartCliEmitWarning(warning, ...args) {
    const message = typeof warning === 'string' ? warning : warning?.message;
    const first = args[0];
    const type = typeof first === 'string'
      ? first
      : (first && typeof first === 'object' ? first.type : warning?.name);
    if (type === 'ExperimentalWarning' && SQLITE_EXPERIMENTAL.test(String(message ?? ''))) return;
    return original.call(process, warning, ...args);
  };
}
