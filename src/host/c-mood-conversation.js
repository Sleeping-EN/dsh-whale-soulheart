/**
 * C mood conversation-level sharing exceptions.
 *
 * This is NOT an independent Agent ledger. It only records, per workspace and
 * per (channel, fish), whether a conversation temporarily stops reading and
 * writing the fish's shared Agent mood ledger. Toggling an exception never
 * copies, moves or deletes any C record; the Agent ledger and its backups stay
 * exactly where they are.
 *
 * The exception file lives next to the workspace user ledger:
 *   <dataRoot>/<workspaceId>/c-mood-conversation.json
 *
 * A missing file means "all conversations share" (the default). An unreadable
 * or invalid file fails closed for Agent paths in conversation context with
 * `conversation-exception-unavailable`; it never silently falls back to
 * "shared". User-ledger reads/writes and the owner management view do not
 * consult this file.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { contentRevision } from './state-file.js';
import { withCMoodLock, C_MOOD_OWNER_ID } from './c-mood-store.js';

export const C_MOOD_CONVERSATION_SCHEMA_VERSION = 1;
export const C_MOOD_CONVERSATION_KIND = 'c-mood-conversation-sharing';
export const C_MOOD_CONVERSATION_FILE = 'c-mood-conversation.json';
export const C_MOOD_WORKSPACE_ID = /^ws_[a-f0-9]{32}$/;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function errorCode(error) {
  return error && typeof error === 'object' && typeof error.code === 'string' ? error.code : 'UNKNOWN';
}

function normalizeWorkspaceId(value) {
  const id = typeof value === 'string' ? value : (isRecord(value) && typeof value.id === 'string' ? value.id : null);
  return typeof id === 'string' && C_MOOD_WORKSPACE_ID.test(id) ? id : null;
}

export function cMoodConversationChannelKey(workspaceId, sessionId) {
  return `${workspaceId}|${sessionId}`;
}

export function cMoodConversationPath(dataRoot, workspaceId) {
  const wsId = normalizeWorkspaceId(workspaceId);
  if (!wsId) throw new Error('invalid C mood workspace identity');
  return path.join(path.resolve(dataRoot), wsId, C_MOOD_CONVERSATION_FILE);
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

export function validateCMoodConversationLedger(value, workspaceId) {
  const wsId = normalizeWorkspaceId(workspaceId);
  if (!wsId) return { ok: false, code: 'conversation-invalid', issues: ['invalid workspace identity'] };
  if (!isRecord(value)) return { ok: false, code: 'conversation-invalid', issues: ['ledger must be an object'] };
  const issues = [];
  if (value.schema_version !== C_MOOD_CONVERSATION_SCHEMA_VERSION) issues.push('schema_version must be 1');
  if (value.kind !== C_MOOD_CONVERSATION_KIND) issues.push(`kind must be ${C_MOOD_CONVERSATION_KIND}`);
  if (!Number.isInteger(value.revision) || value.revision < 0) issues.push('revision must be a non-negative integer');
  if (!nonEmptyString(value.updated_at)) issues.push('updated_at must be a non-empty string');
  if (!Array.isArray(value.exceptions)) issues.push('exceptions must be an array');
  const seen = new Set();
  if (Array.isArray(value.exceptions)) {
    for (const [index, exception] of value.exceptions.entries()) {
      const label = `exceptions[${index}]`;
      if (!isRecord(exception)) { issues.push(`${label} must be an object`); continue; }
      if (!nonEmptyString(exception.channel_key)
        || !exception.channel_key.startsWith(`${wsId}|`)
        || exception.channel_key.length <= wsId.length + 1) {
        issues.push(`${label}.channel_key must be ${wsId}|<sessionId>`);
      }
      if (typeof exception.owner_id !== 'string' || !C_MOOD_OWNER_ID.test(exception.owner_id)) {
        issues.push(`${label}.owner_id must be a fish id`);
      }
      if (exception.sharing !== 'disabled' && exception.sharing !== 'shared') {
        issues.push(`${label}.sharing must be disabled or shared`);
      }
      if (!nonEmptyString(exception.updated_at)) issues.push(`${label}.updated_at must be a non-empty string`);
      if (exception.updated_by !== 'owner') issues.push(`${label}.updated_by must be owner`);
      if (nonEmptyString(exception.channel_key) && typeof exception.owner_id === 'string') {
        const key = `${exception.channel_key}\u0000${exception.owner_id}`;
        if (seen.has(key)) issues.push(`${label} duplicates an earlier exception`);
        seen.add(key);
      }
    }
  }
  if (issues.length > 0) return { ok: false, code: 'conversation-invalid', issues };
  return { ok: true };
}

export async function readCMoodConversationLedger(filePath, workspaceId) {
  const wsId = normalizeWorkspaceId(workspaceId);
  const resolved = path.resolve(filePath);
  if (!wsId) return { status: 'invalid-workspace', filePath: resolved, revision: null, text: null, value: null };
  let text;
  try {
    text = await fsp.readFile(resolved, 'utf8');
  } catch (error) {
    const code = errorCode(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      return { status: 'missing', filePath: resolved, revision: null, text: null, value: null };
    }
    return { status: 'unreadable', filePath: resolved, revision: null, text: null, value: null, code };
  }
  const revision = contentRevision(text);
  let value;
  try { value = JSON.parse(text); } catch {
    return { status: 'invalid-json', filePath: resolved, revision, text, value: null };
  }
  if (isRecord(value) && value.schema_version !== C_MOOD_CONVERSATION_SCHEMA_VERSION) {
    return { status: 'incompatible-version', filePath: resolved, revision, text, value: null };
  }
  const check = validateCMoodConversationLedger(value, wsId);
  if (!check.ok) {
    return { status: 'invalid-ledger', filePath: resolved, revision, text, value: null, issues: check.issues };
  }
  return { status: 'ok', filePath: resolved, revision, text, value };
}

/**
 * Look up one conversation's sharing state for one fish. Any unreadable or
 * invalid exception file is returned as an explicit failure so callers can
 * fail closed on Agent paths without blocking the user ledger.
 */
export function conversationSharingForRead(read, { workspaceId, ownerId, sessionId }) {
  if (!read || typeof sessionId !== 'string' || sessionId.length === 0
    || typeof ownerId !== 'string' || ownerId.length === 0) {
    return { ok: true, sharing: 'shared', exception: null };
  }
  if (read.status === 'missing') return { ok: true, sharing: 'shared', exception: null };
  if (read.status !== 'ok') {
    return { ok: false, code: 'conversation-exception-unavailable', detail: read.status, issues: read.issues ?? [] };
  }
  const channelKey = cMoodConversationChannelKey(workspaceId, sessionId);
  const exception = read.value.exceptions.find((entry) => entry.channel_key === channelKey && entry.owner_id === ownerId) ?? null;
  return { ok: true, sharing: exception?.sharing === 'disabled' ? 'disabled' : 'shared', exception };
}

/**
 * Atomically update the exception file. `mutate(currentOrNull)` runs under the
 * C lock and must return `{ok:true, value}` or `{ok:true, unchanged:true}`.
 * Corrupt/unreadable files are never overwritten: they fail closed so an owner
 * can inspect or repair them deliberately.
 */
export async function commitCMoodConversation({
  dataRoot, workspaceId, mutate, now = () => Date.now(), random = () => randomBytes(5).toString('hex'),
}) {
  const wsId = normalizeWorkspaceId(workspaceId);
  if (!wsId) return { ok: false, code: 'workspace-invalid' };
  if (typeof dataRoot !== 'string' || dataRoot.trim().length === 0) return { ok: false, code: 'data-root-required' };
  if (typeof mutate !== 'function') return { ok: false, code: 'mutation-required' };
  const filePath = cMoodConversationPath(dataRoot, wsId);
  try { await fsp.mkdir(path.dirname(filePath), { recursive: true }); } catch (error) {
    return { ok: false, code: 'mkdir-failed', detail: errorCode(error) };
  }
  return withCMoodLock(filePath, async (canonical) => {
    const current = await readCMoodConversationLedger(canonical, wsId);
    if (current.status === 'unreadable') {
      return { ok: false, code: 'conversation-exception-unavailable', detail: current.code };
    }
    if (current.status !== 'ok' && current.status !== 'missing') {
      return {
        ok: false, code: 'conversation-exception-unavailable', detail: current.status,
        ...(current.issues ? { issues: current.issues } : {}),
      };
    }
    let next;
    try { next = await mutate(current.status === 'ok' ? current.value : null); } catch {
      return { ok: false, code: 'mutation-failed' };
    }
    if (!next || next.ok !== true) return next ?? { ok: false, code: 'mutation-failed' };
    if (next.unchanged === true) {
      return { ok: true, value: current.value, revision: current.status === 'ok' ? current.revision : null, unchanged: true };
    }
    const check = validateCMoodConversationLedger(next.value, wsId);
    if (!check.ok) return { ok: false, code: 'conversation-ledger-invalid', issues: check.issues };
    const nextText = JSON.stringify(next.value, null, 2) + '\n';
    if (current.status === 'ok' && current.text === nextText) {
      return { ok: true, value: next.value, revision: current.revision, unchanged: true };
    }

    let tempPath = null;
    let tempCreated = false;
    try {
      tempPath = path.join(path.dirname(canonical), `.${path.basename(canonical)}.tmp-${process.pid}-${random()}`);
      let handle;
      try {
        handle = await fsp.open(tempPath, 'wx');
        tempCreated = true;
        await handle.writeFile(nextText, 'utf8');
        await handle.sync();
      } catch (error) {
        return { ok: false, code: 'write-failed', detail: errorCode(error) };
      } finally {
        if (handle) await handle.close().catch(() => {});
      }

      // Detect an uncooperative external edit before replacing the file.
      const latest = await readCMoodConversationLedger(canonical, wsId);
      const unchangedSinceRead = current.status === 'missing'
        ? latest.status === 'missing'
        : (latest.status === 'ok' && latest.revision === current.revision);
      if (!unchangedSinceRead) {
        return {
          ok: false, code: 'revision-conflict',
          currentRevision: latest.status === 'missing' ? null : (latest.revision ?? null),
        };
      }
      try { await fsp.rename(tempPath, canonical); tempCreated = false; } catch (error) {
        return { ok: false, code: 'rename-failed', detail: errorCode(error) };
      }
      const readback = await readCMoodConversationLedger(canonical, wsId);
      if (readback.status !== 'ok' || readback.revision !== contentRevision(nextText)) {
        return { ok: false, code: 'verify-failed', revision: readback.revision ?? null };
      }
      return { ok: true, value: next.value, revision: readback.revision };
    } finally {
      if (tempCreated && tempPath) await fsp.unlink(tempPath).catch(() => {});
    }
  }, { lockTimeoutMs: 5000 });
}
