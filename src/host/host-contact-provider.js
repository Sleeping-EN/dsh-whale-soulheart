/**
 * Lazy bridge from an optional DSH Host service to the G proactive-contact
 * hidden providers. The G service requires `hiddenOutput: true` and calls
 * `decide(context)` / `generate(context)`. A Host bundle may register the
 * provider either nested (`{decision:{decide}, content:{generate}}`) or
 * directly (`{decide, generate}`), as an object or a callable function, and
 * may expose it after Soulheart's apply() has run. Nothing here calls a model
 * until the service invokes a method.
 */

function methodCallable(instance, method) {
  return typeof instance === 'function'
    || typeof instance?.[method] === 'function'
    || typeof instance?.invoke === 'function';
}

function selectProvider(root, method) {
  if (!root || typeof root !== 'object') return null;
  const group = method === 'decide' ? root.decision : root.content;
  if (methodCallable(group, method) && group?.hiddenOutput === true) return group;
  const direct = root[method];
  if (methodCallable(direct, method)) return direct;
  return direct ?? group ?? null;
}

function available(instance, method) {
  if (!instance || !methodCallable(instance, method)) return false;
  if (instance.hiddenOutput !== true) return false;
  if (typeof instance.available === 'function') {
    try { return instance.available() !== false; } catch { return false; }
  }
  return instance.available !== false;
}

/**
 * Return a G-service-compatible provider whose availability and method are
 * resolved lazily on every use. A missing provider is unavailable, not a
 * successful empty response.
 */
export function createHiddenContactProvider(readProviders, method) {
  if (typeof readProviders !== 'function') throw new Error('readProviders must be a function');
  if (method !== 'decide' && method !== 'generate') throw new Error('unsupported contact provider method');
  function current() {
    let root;
    try { root = readProviders(); } catch { return null; }
    return selectProvider(root, method);
  }
  return {
    hiddenOutput: true,
    available: () => available(current(), method),
    [method]: async (context) => {
      const instance = current();
      if (!instance || instance.hiddenOutput !== true) {
        const error = new Error('contact-provider-unavailable');
        error.code = 'model-unavailable';
        throw error;
      }
      if (typeof instance.available === 'function') {
        let ok;
        try { ok = instance.available() !== false; } catch { ok = false; }
        if (!ok) {
          const error = new Error('contact-provider-unavailable');
          error.code = 'model-unavailable';
          throw error;
        }
      } else if (instance.available === false) {
        const error = new Error('contact-provider-unavailable');
        error.code = 'model-unavailable';
        throw error;
      }
      if (typeof instance === 'function') return await instance(context);
      if (typeof instance[method] === 'function') return await instance[method](context);
      if (typeof instance.invoke === 'function') return await instance.invoke(context);
      const error = new Error('contact-provider-unavailable');
      error.code = 'model-unavailable';
      throw error;
    },
  };
}
