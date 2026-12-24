import { controllers, createLiveController } from './control.mjs';

export const name = 'a4-isolated-heartbeat-probe';
export const inject = ['timer'];

/**
 * Isolated Host plugin. It only arms a real Host timer and writes synthetic
 * ledger evidence. It never imports dsh-schedule, agent, message, or model APIs.
 */
export function apply(ctx, config) {
  const controller = createLiveController({ ctx, config });
  controllers.set(config.controllerId, controller);
  ctx.effect(() => () => {
    controller.dispose();
    if (controllers.get(config.controllerId) === controller) controllers.delete(config.controllerId);
  });
  void controller.start('plugin-load').catch((error) => controller.record('start-error', { message: String(error?.message || error) }));
}
