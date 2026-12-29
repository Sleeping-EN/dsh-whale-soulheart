/**
 * Q616 on-demand resource snapshot.
 *
 * The snapshot is computed only when a caller invokes snapshot(). There is no
 * timer, background sampler, file scan or network access in this module.
 *
 * Tool definitions are read from the optional Host `tools` service through
 * ctx.get('tools').getAll() on every snapshot. A missing service, missing
 * getAll, a throwing registry or a non-array result produces an explicit
 * `unavailable` section instead of zero-valued claims. Tools whose
 * ToolSchema has `deferLoading: true` are reported as lazy; the other selected
 * tools are reported as immediately exposed by the loader.
 * A permanent loader tool (default `soulheart_load_tools`) is reported
 * separately. When the main thread supplies the optional lazy-tool registry,
 * its registered definitions and, with snapshot({ scope }), loaded/unloaded
 * splits are included; that registry is not discovered or mutated here.
 *
 * JSON size is measured from a deterministic projection of the model-facing
 * ToolSchema fields (name, description, parameters). It is not claimed to be
 * byte-identical to the Host's request assembly. Tokens are an estimate using
 * ceil(JSON characters / 4), never a tokenizer result. Process memory is a
 * real instant reading of process.memoryUsage().
 */

export const RESOURCE_STATS_SCHEMA_VERSION = 1;
export const RESOURCE_TOKEN_ESTIMATE_NOTE = 'Estimated with ceil(JSON characters / 4), not a tokenizer result.';

const DEFAULT_TOOL_PREFIX = 'soulheart_';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function messageOf(error) {
  return String(error?.message ?? error ?? 'unknown error').slice(0, 500);
}

function isoNow(now) {
  try {
    const value = typeof now === 'function' ? now() : new Date();
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isFinite(date.getTime())) return date.toISOString();
  } catch { /* fall back to the wall clock */ }
  return new Date().toISOString();
}

function byteCount(value) {
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

function memorySnapshot(raw) {
  if (!isRecord(raw)) return null;
  const rssBytes = byteCount(raw.rss);
  const heapTotalBytes = byteCount(raw.heapTotal);
  const heapUsedBytes = byteCount(raw.heapUsed);
  if (rssBytes === null || heapTotalBytes === null || heapUsedBytes === null) return null;
  return {
    rssBytes,
    heapTotalBytes,
    heapUsedBytes,
    externalBytes: byteCount(raw.external),
    arrayBuffersBytes: byteCount(raw.arrayBuffers),
  };
}

function schemaJson(tool) {
  const name = typeof tool?.name === 'string' ? tool.name : '';
  const description = typeof tool?.description === 'string' ? tool.description : '';
  const parameters = tool?.parameters === undefined ? null : tool.parameters;
  return JSON.stringify({ name, description, parameters });
}

function measureTools(tools) {
  const items = [];
  const unmeasurable = [];
  for (const tool of tools) {
    const name = typeof tool?.name === 'string' ? tool.name : '';
    let json;
    try {
      json = schemaJson(tool);
    } catch {
      unmeasurable.push(name || '(unnamed)');
      continue;
    }
    items.push({
      name,
      deferred: tool?.deferLoading === true,
      jsonCharacters: json.length,
      jsonBytes: Buffer.byteLength(json, 'utf8'),
    });
  }
  return { items, unmeasurable };
}

function summarize(items, { includeNames = false } = {}) {
  let jsonCharacters = 0;
  let jsonBytes = 0;
  for (const item of items) {
    jsonCharacters += item.jsonCharacters;
    jsonBytes += item.jsonBytes;
  }
  return {
    count: items.length,
    immediateCount: items.filter((item) => !item.deferred).length,
    deferredCount: items.filter((item) => item.deferred).length,
    jsonCharacters,
    jsonBytes,
    estimatedTokens: Math.ceil(jsonCharacters / 4),
    ...(includeNames ? { names: items.map((item) => item.name) } : {}),
  };
}

function summarizeExposure(items, { includeNames = false } = {}) {
  return summarize(items, { includeNames });
}

function unavailableTools(code, reason, toolPrefix) {
  return {
    status: 'unavailable',
    code,
    reason,
    service: 'Host tools.getAll()',
    filter: { toolPrefix },
    allVisible: null,
    plugin: null,
    loaderImmediate: null,
    lazy: null,
  };
}

export function createResourceStatsService({
  ctx = null,
  now = () => new Date(),
  toolPrefix = DEFAULT_TOOL_PREFIX,
  loaderToolName = 'soulheart_load_tools',
  memoryUsage = () => process.memoryUsage(),
  uptimeSeconds = () => process.uptime(),
  nodeVersion = process.version,
  getTools = null,
  lazyRegistry = null,
  getLazyRegistry = null,
} = {}) {
  const prefix = typeof toolPrefix === 'string' ? toolPrefix : DEFAULT_TOOL_PREFIX;
  const loaderName = typeof loaderToolName === 'string' && loaderToolName ? loaderToolName : null;

  function resolveTools() {
    return typeof getTools === 'function' ? getTools() : ctx?.get?.('tools');
  }

  function resolveLazyRegistry() {
    if (typeof getLazyRegistry === 'function') return getLazyRegistry();
    return lazyRegistry;
  }

  function toolsSection(tools, includeNames, scope) {
    if (!tools) {
      return unavailableTools('tools-service-unavailable', 'Host tools service is not provided', prefix);
    }
    if (typeof tools.getAll !== 'function') {
      return unavailableTools('tools-getAll-unavailable', 'Host tools service has no getAll()', prefix);
    }
    const list = scope === undefined ? tools.getAll() : tools.getAll(scope);
    return Promise.resolve(list).then((definitions) => {
      if (!Array.isArray(definitions)) {
        return unavailableTools('tools-list-invalid', 'Host tools.getAll() did not return an array', prefix);
      }
      const measured = measureTools(definitions);
      // Host getAll() without a scope lists the unscoped catalogue, which
      // includes every tool in an included lazy registry. When the injected
      // lazy registry is present, classify those names as deferred for the
      // default exposure view. A caller-supplied Agent scope already reflects
      // what that Agent may see and is not reclassified here.
      if (scope === undefined) {
        const registry = resolveLazyRegistry();
        if (registry && typeof registry.getAll === 'function') {
          try {
            const registered = registry.getAll();
            if (Array.isArray(registered)) {
              const lazyNames = new Set(registered
                .map((definition) => (typeof definition?.name === 'string' ? definition.name : ''))
                .filter(Boolean));
              measured.items = measured.items.map((item) => (
                lazyNames.has(item.name) ? { ...item, deferred: true } : item
              ));
            }
          } catch { /* an unusable optional registry is reported separately */ }
        }
      }
      const selected = prefix
        ? measured.items.filter((item) => item.name.startsWith(prefix))
        : measured.items;
      const immediate = selected.filter((item) => !item.deferred);
      const lazy = selected.filter((item) => item.deferred);
      const loaderTool = loaderName
        ? measured.items.find((item) => item.name === loaderName) ?? null
        : null;
      return {
        status: measured.unmeasurable.length > 0 ? 'partial' : 'ok',
        service: 'Host tools.getAll()',
        ...(scope === undefined ? {} : { scope: 'caller-supplied scope' }),
        filter: { toolPrefix: prefix },
        measurement: {
          method: 'JSON.stringify of name, description and parameters',
          requestPayloadExact: false,
          note: 'Measured from the visible ToolSchema projection; the Host request assembly is not read or claimed to be byte-identical.',
        },
        allVisible: summarize(measured.items, { includeNames }),
        plugin: summarize(selected, { includeNames }),
        loaderImmediate: summarizeExposure(immediate, { includeNames }),
        lazy: summarizeExposure(lazy, { includeNames }),
        loader: loaderTool === null
          ? {
            status: loaderName ? 'not-listed' : 'not-configured',
            count: null,
            jsonCharacters: null,
            jsonBytes: null,
            estimatedTokens: null,
          }
          : { status: 'listed', ...summarize([loaderTool], { includeNames }) },
        ...(measured.unmeasurable.length > 0 ? { unmeasurable: measured.unmeasurable } : {}),
      };
    });
  }

  function lazyRegistrySection(registry, scope, includeNames) {
    if (!registry) return null;
    if (typeof registry !== 'object' || typeof registry.getAll !== 'function') {
      return {
        status: 'unavailable',
        code: 'lazy-registry-unavailable',
        reason: 'Injected lazy registry has no getAll()',
        source: 'injected lazy registry',
      };
    }
    try {
      const registeredDefinitions = registry.getAll();
      if (!Array.isArray(registeredDefinitions)) {
        return {
          status: 'unavailable',
          code: 'lazy-registry-list-invalid',
          reason: 'Injected lazy registry getAll() did not return an array',
          source: 'injected lazy registry',
        };
      }
      const registered = measureTools(registeredDefinitions);
      let loaded = null;
      let unloaded = null;
      let status = registered.unmeasurable.length > 0 ? 'partial' : 'ok';
      if (scope !== undefined) {
        const loadedDefinitions = registry.getAll(scope);
        if (!Array.isArray(loadedDefinitions)) {
          status = 'partial';
        } else {
          loaded = measureTools(loadedDefinitions);
          const loadedNames = new Set(loaded.items.map((item) => item.name));
          const unloadedDefinitions = registeredDefinitions.filter((definition) => (
            !loadedNames.has(typeof definition?.name === 'string' ? definition.name : '')
          ));
          unloaded = measureTools(unloadedDefinitions);
          if (loaded.unmeasurable.length > 0 || unloaded.unmeasurable.length > 0) status = 'partial';
        }
      }
      return {
        status,
        source: 'injected lazy registry getAll(scope)',
        scopeApplied: scope !== undefined,
        registered: summarize(registered.items, { includeNames }),
        loaded: loaded === null ? null : summarize(loaded.items, { includeNames }),
        unloaded: unloaded === null ? null : summarize(unloaded.items, { includeNames }),
        ...(scope === undefined
          ? { note: 'Pass snapshot({ scope }) to split registered lazy tools into loaded and unloaded.' }
          : {}),
        ...(registered.unmeasurable.length > 0 ? { unmeasurable: registered.unmeasurable } : {}),
      };
    } catch (error) {
      return {
        status: 'unavailable',
        code: 'lazy-registry-query-failed',
        reason: messageOf(error),
        source: 'injected lazy registry',
      };
    }
  }

  function resourcesSection(checkedAt) {
    try {
      const memory = memorySnapshot(typeof memoryUsage === 'function' ? memoryUsage() : memoryUsage);
      if (!memory) {
        return {
          status: 'unavailable',
          code: 'memory-reading-invalid',
          reason: 'process.memoryUsage() did not return finite rss, heapTotal and heapUsed values',
          measuredAt: checkedAt,
        };
      }
      let uptime = null;
      try {
        const value = typeof uptimeSeconds === 'function' ? uptimeSeconds() : uptimeSeconds;
        if (Number.isFinite(value) && value >= 0) uptime = value;
      } catch { /* uptime is supplementary */ }
      return {
        status: 'ok',
        service: 'process.memoryUsage()',
        memory,
        uptimeSeconds: uptime,
        nodeVersion: typeof nodeVersion === 'string' ? nodeVersion : null,
        measuredAt: checkedAt,
      };
    } catch (error) {
      return {
        status: 'unavailable',
        code: 'memory-reading-failed',
        reason: messageOf(error),
        measuredAt: checkedAt,
      };
    }
  }

  async function snapshot(options = {}) {
    const opts = isRecord(options) ? options : {};
    const includeNames = opts.includeNames === true;
    const scope = opts.scope;
    const checkedAt = isoNow(now);
    let tools;
    try {
      const resolved = resolveTools();
      tools = await toolsSection(resolved, includeNames, scope);
    } catch (error) {
      tools = unavailableTools('tools-query-failed', messageOf(error), prefix);
    }
    try {
      const registry = resolveLazyRegistry();
      const lazyStats = lazyRegistrySection(registry, scope, includeNames);
      if (lazyStats) tools.lazyRegistry = lazyStats;
    } catch (error) {
      tools.lazyRegistry = {
        status: 'unavailable',
        code: 'lazy-registry-query-failed',
        reason: messageOf(error),
        source: 'injected lazy registry',
      };
    }
    const resources = resourcesSection(checkedAt);
    const lazyPartial = tools.lazyRegistry ? tools.lazyRegistry.status !== 'ok' : false;
    const partial = tools.status !== 'ok' || resources.status !== 'ok' || lazyPartial;
    return {
      schemaVersion: RESOURCE_STATS_SCHEMA_VERSION,
      ok: true,
      partial,
      checkedAt,
      onDemand: true,
      sampling: 'none',
      source: 'Host tools.getAll() and process.memoryUsage()',
      tools,
      resources,
      tokenEstimate: {
        appliesTo: 'tools.plugin.jsonCharacters',
        method: 'ceil(JSON characters / 4)',
        estimated: true,
        note: RESOURCE_TOKEN_ESTIMATE_NOTE,
      },
    };
  }

  return {
    name: 'soulheart-resource-stats',
    snapshot,
  };
}
