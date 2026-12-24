import fs from 'node:fs';
import path from 'node:path';
import { createA3HostContext } from '../../src/host/a3-host-context.js';
import { createA3Isolation } from '../../src/host/a3-isolation.js';

/** Shared module cache registry for the isolated driver + heartbeat plugin entries in one DSH process. */
export const controllers = new Map();

export class LiveController {
  constructor({ ctx, config }) {
    this.ctx = ctx; this.config = config; this.id = config.controllerId;
    this.root = path.dirname(config.configPath);
    fs.mkdirSync(this.root, { recursive: true });
    this.hostContext = createA3HostContext({ statePath: config.hostContextPath });
    this.harness = createA3Isolation({ configPath: config.configPath, ledgerPath: config.ledgerPath,
      hostContext: this.hostContext, now: () => Date.now(), label: config.label || config.controllerId });
    this.events = []; this.seq = 0; this.running = false; this.disposed = false;
    this.timerDispose = null; this.timerActive = false; this.lastArm = null; this.armedCount = 0;
  }
  record(type, detail = {}) {
    const event = { seq: ++this.seq, type, atMs: Date.now(), controllerId: this.id, ...detail };
    this.events.push(event);
    try { fs.appendFileSync(this.config.eventsFile, `${JSON.stringify(event)}\n`, 'utf8'); } catch { /* evidence file is best-effort */ }
    return event;
  }
  disarmTimer() {
    if (this.timerDispose !== null) { try { this.timerDispose(); } catch { /* already fired */ } }
    this.timerDispose = null; this.timerActive = false;
  }
  async arm(reason = 'manual') {
    if (!this.running || this.disposed) return { ok: false, code: this.disposed ? 'disposed' : 'not-running' };
    this.disarmTimer();
    const afterUtcMs = Date.now();
    const next = await this.harness.scheduleNextPeriod({ afterUtcMs });
    if (!next.ok) {
      this.record('arm-failed', { reason, afterUtcMs, code: next.code || 'schedule-failed' });
      this.lastArm = next; return next;
    }
    const period = { dueAtUtcMs: next.dueAtUtcMs, periodId: next.periodId,
      callbackId: next.callbackId ?? next.existingCallbackId ?? null, duplicate: next.duplicate === true };
    const armedAtMs = Date.now();
    const waitMs = Math.max(0, next.dueAtUtcMs - armedAtMs);
    this.lastArm = { ...period, armedAtMs, afterUtcMs, waitMs, reason };
    this.timerActive = true; this.armedCount += 1;
    const timerDispose = this.ctx.timer.timeout(() => {
      this.timerActive = false; this.timerDispose = null;
      void this.onTimer({ ...period, armedAtMs }).catch((error) => this.record('timer-error', { message: String(error?.message || error) }));
    }, waitMs);
    this.timerDispose = timerDispose;
    this.record('armed', { reason, afterUtcMs, armedAtMs, waitMs, ...period });
    return next;
  }
  async start(reason = 'start') {
    if (this.disposed) return { ok: false, code: 'disposed' };
    this.running = true;
    this.record('start-requested', { reason });
    return await this.arm(reason);
  }
  async onTimer(period) {
    const actualAtMs = Date.now();
    if (!this.running || this.disposed) { this.record('timer-fired-after-stop', { actualAtMs, ...period }); return; }
    this.record('timer-fired', { actualAtMs, plannedAtMs: period.dueAtUtcMs, delayMs: actualAtMs - period.dueAtUtcMs, ...period });
    const gateNowAtStartMs = Date.now();
    const result = await this.harness.processDue();
    this.record('process-due', { gateNowAtStartMs, ok: result.ok, code: result.code || null, decisions: result.decisions || [],
      simulatedSinkCallsThisRun: result.simulatedSinkCallsThisRun ?? null, simulatedOnly: result.simulatedOnly === true });
    this.record('tick', { plannedAtMs: period.dueAtUtcMs, actualAtMs, delayMs: actualAtMs - period.dueAtUtcMs,
      gateNowAtStartMs, periodId: period.periodId, callbackId: period.callbackId, decisions: result.decisions || [],
      allowed: (result.decisions || []).some((d) => d.reason === 'allowed') });
    if (this.running && !this.disposed) await this.arm('after-tick');
  }
  async stop() {
    this.running = false; this.disarmTimer(); this.record('stopped');
    return this.snapshot();
  }
  dispose() {
    if (this.disposed) return;
    this.running = false; this.disposed = true; this.disarmTimer();
    this.record('disposed', { timerActive: this.timerActive });
  }
  snapshot() {
    return { controllerId: this.id, running: this.running, disposed: this.disposed, timerActive: this.timerActive,
      timerDisposePresent: this.timerDispose !== null, armedCount: this.armedCount, lastArm: this.lastArm,
      events: this.events.map((e) => ({ ...e })), hostContext: this.hostContext.snapshot() };
  }
}

export function createLiveController({ ctx, config }) { return new LiveController({ ctx, config }); }
