/**
 * Soulheart prototype — Host half.
 *
 * This first prototype deliberately owns no state service, tools, event
 * listeners, schedule tasks, or agent-scoped registrations. The only user
 * facing surface is the read-only Client Dashboard. State, schedules and
 * memory stay disconnected until the Phase 0 checks have been completed.
 */
export const name = 'soulheart-prototype';

/**
 * Activate the Host row so the Bundle has a real lifecycle.
 * The disposable effect is the only Host resource registered by this version.
 */
export function apply(ctx) {
  ctx.effect(() => () => {}, 'soulheart.prototype.activation');
}
