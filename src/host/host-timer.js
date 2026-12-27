/**
 * Resolve the Host timer across DSH 0.3 and DSH 0.4.
 *
 * DSH 0.3 exposes `timer`; DSH 0.4 moved the same service to `std:timer`
 * (and `ctx.std.timer`). Keep the direct service lookup, because the old
 * heartbeat runtime already relied on it without declaring a timer inject.
 */
export function pickHostTimer(ctx) {
  for (const name of ['std:timer', 'timer']) {
    try {
      const timer = ctx.get?.(name);
      if (timer && typeof timer.timeout === 'function') return timer;
    } catch { /* try the next host generation */ }
  }
  try {
    const timer = ctx.std?.timer ?? ctx.timer;
    if (timer && typeof timer.timeout === 'function') return timer;
  } catch { /* no timer service */ }
  return null;
}
