/**
 * Read-only classification of existing schedule tasks.
 *
 * The prototype never created a task, and the host schedule record has no
 * "created by" field. A match below means "Soulheart protocol signature",
 * not ownership: all three independent signatures must agree.
 */
export function classifySoulheartTask(task) {
  if (task === null || typeof task !== 'object') return { matched: false, reasons: [] };

  const id = typeof task.id === 'string' ? task.id : '';
  const prompt = typeof task.prompt === 'string' ? task.prompt : '';
  const title = typeof task.title === 'string' ? task.title : '';
  const reasons = [];

  if (id && prompt.includes(id)) reasons.push('own-id-in-prompt');
  if (/rhythm\.json/i.test(prompt)) reasons.push('rhythm-json-in-prompt');
  if (/soulheart/i.test(title) || /soulheart/i.test(prompt)) reasons.push('soulheart-name');

  return { matched: reasons.length === 3, reasons };
}

/**
 * Produce the minimal, non-content-bearing task summary sent to the Client.
 */
export function summarizeSoulheartTask(task) {
  const classification = classifySoulheartTask(task);
  if (!classification.matched) return null;

  const lastDelivery = task.lastDelivery && typeof task.lastDelivery === 'object'
    ? {
        scheduledAt: typeof task.lastDelivery.scheduledAt === 'string' ? task.lastDelivery.scheduledAt : null,
        deliveredAt: typeof task.lastDelivery.deliveredAt === 'string' ? task.lastDelivery.deliveredAt : null,
      }
    : null;

  return {
    id: task.id,
    title: typeof task.title === 'string' ? task.title : '',
    status: typeof task.status === 'string' ? task.status : 'unknown',
    kind: typeof task.kind === 'string' ? task.kind : null,
    scheduledAt: typeof task.scheduledAt === 'string' ? task.scheduledAt : null,
    scheduledAtLocal: typeof task.scheduledAtLocal === 'string' ? task.scheduledAtLocal : null,
    updatedAt: typeof task.updatedAt === 'string' ? task.updatedAt : null,
    lastDelivery,
    matchedBy: classification.reasons,
    ownership: 'protocol-signature',
  };
}

export function selectSoulheartTasks(tasks) {
  if (!Array.isArray(tasks)) return [];
  return tasks.map(summarizeSoulheartTask).filter(Boolean);
}
