/**
 * Q619 upgrade data layout.
 *
 * A declaration-only inventory of Soulheart's on-disk data. It intentionally
 * contains no writers, no service imports and no network/tool access: the
 * upgrade gate reads it before any module service is constructed, snapshots
 * the raw data, and reconciles the same component ids afterwards.
 *
 * Paths are relative to the data root (the directory that holds config.json;
 * in DSH it is $DSH_HOME/soulheart unless SOULHEART_CONFIG_FILE overrides the
 * settings file). The layout must stay in sync with the service wiring in
 * index.js, but it never replaces or mutates that wiring.
 */

export const DATA_LAYOUT_SCHEMA_VERSION = 1;

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

const label = (zh, en) => ({ zh, en });

/**
 * Ordered groups used by the reconciliation report. They mirror the Q619
 * accounting categories, with a few additional groups for files that are not
 * part of A–J business data (settings, history, workspace bindings, runtime).
 */
export const DATA_COMPONENT_GROUPS = deepFreeze([
  { id: 'overview', label: label('总览与外观', 'Overview and appearance') },
  { id: 'A', label: label('A 作息与心跳', 'A routine and heartbeat') },
  { id: 'C', label: label('C 心情', 'C mood') },
  { id: 'I', label: label('I 人设', 'I persona') },
  { id: 'B', label: label('B 睡眠与梦', 'B sleep and dreams') },
  { id: 'D', label: label('D 计划', 'D day plan') },
  { id: 'E', label: label('E 纪念日', 'E anniversaries') },
  { id: 'F', label: label('F 日记与自主', 'F diary and autonomy') },
  { id: 'G', label: label('G 主动联系', 'G proactive contact') },
  { id: 'H', label: label('H 记忆', 'H memory') },
  { id: 'J', label: label('J 知识', 'J knowledge') },
  { id: 'life', label: label('自主生活', 'Autonomous life') },
  { id: 'continuity', label: label('个体连续性', 'Individual continuity') },
  { id: 'integration', label: label('接入与接管状态', 'Integration and adoption state') },
  { id: 'authorization', label: label('长期授权与个体生命周期', 'Long-term authorizations and individual lifecycle') },
  { id: 'history', label: label('修改历史', 'Change history') },
  { id: 'workspace', label: label('工作区与主体绑定', 'Workspace and subject binding') },
  { id: 'settings', label: label('安装与数据源设置', 'Installation and data source settings') },
]);

/**
 * Component descriptor:
 *   kind 'json'      — one JSON file, copied byte-for-byte.
 *   kind 'json-tree' — a directory whose canonical ledger files are matched by
 *                      treePattern (the rest of the directory is still copied
 *                      raw for recovery, but is not compared as business data).
 *   kind 'sqlite'    — one SQLite database, copied with an online consistent
 *                      snapshot (VACUUM INTO) and compared by schema/counts/auth.
 *
 * authSelectors are explicit JSON paths (validated by the same generic
 * authorization-key scan in upgrade-service.js). authTables are explicit
 * SQLite tables whose full row sets are hashed, in addition to the table-name
 * pattern in upgrade-service.js. The hashes never include raw values in the
 * manifest or journal.
 *
 * `external: true` marks the work-area rhythm.json: its path is not derived
 * from the data root and must be resolved by the caller or from config.json.
 */
export const DATA_COMPONENTS = deepFreeze([
  {
    id: 'config', group: 'settings', kind: 'json', relativePath: 'config.json',
    label: label('数据源与本地设置', 'Data source and local settings'),
  },
  {
    id: 'rhythm', group: 'A', kind: 'json', relativePath: null, external: true,
    label: label('工作区 rhythm.json（旧作息/旧状态）', 'Workspace rhythm.json (legacy routine/state)'),
  },
  {
    id: 'a-routine', group: 'A', kind: 'json', relativePath: 'a-routine.json',
    label: label('A 作息配置', 'A routine config'),
  },
  {
    id: 'a-heartbeat-ledger', group: 'A', kind: 'json', relativePath: 'a-heartbeat-ledger.json',
    label: label('A 心跳账本', 'A heartbeat ledger'),
    authSelectors: ['activations', 'currentActivationId', 'nextAuthorizationVersion'],
  },
  {
    id: 'a-heartbeat-host-context', group: 'A', kind: 'json', relativePath: 'a-heartbeat-host-context.json',
    label: label('A 心跳 Host 授权上下文', 'A heartbeat host authorization context'),
    authSelectors: ['hostId', 'activations', 'revoked', 'configs'],
  },
  {
    id: 'a-heartbeat-dynamic', group: 'A', kind: 'json', relativePath: 'a-heartbeat-dynamic.json',
    label: label('A 动态心跳状态', 'A dynamic heartbeat state'),
    authSelectors: ['plan', 'oneShot', 'lastOneShot', 'lastSchedule'],
  },
  {
    id: 'a-routine-plan-history', group: 'history', kind: 'json', relativePath: 'a-routine-plan-history.json',
    label: label('A 作息修改历史', 'A routine plan history'),
  },
  {
    id: 'setup-plan-history', group: 'history', kind: 'json', relativePath: 'setup-plan-history.json',
    label: label('接入计划历史', 'Setup plan history'),
  },
  {
    id: 'schedule-plan-history', group: 'history', kind: 'json', relativePath: 'schedule-plan-history.json',
    label: label('作息修改历史', 'Schedule plan history'),
  },
  {
    id: 'daily-plan-history', group: 'history', kind: 'json', relativePath: 'daily-plan-history.json',
    label: label('每日计划历史', 'Daily plan history'),
  },
  {
    id: 'workspace-bindings', group: 'workspace', kind: 'json', relativePath: 'workspace-bindings.json',
    label: label('工作区原生 ID 映射', 'Workspace native-id bindings'),
    authSelectors: ['workspaces', 'defaultRegistryId'],
  },
  {
    id: 'workspace-selection', group: 'workspace', kind: 'json', relativePath: 'workspace-selection.json',
    label: label('当前工作区/会话选择', 'Current workspace/session selection'),
    authSelectors: ['workspaceId', 'sessionId'],
  },
  {
    id: 'console-layouts', group: 'overview', kind: 'json', relativePath: 'console-layouts.json',
    label: label('旧版总览卡片布局', 'Legacy overview card layouts'),
  },
  {
    id: 'console-views', group: 'overview', kind: 'json', relativePath: 'console-views.json',
    label: label('视图目录与外观', 'View directory and appearance'),
  },
  {
    id: 'ui-preferences', group: 'overview', kind: 'json', relativePath: 'ui-preferences.json',
    label: label('界面导航与卡片显示偏好', 'UI navigation and card visibility preferences'),
  },
  {
    id: 'individual-config', group: 'I', kind: 'json', relativePath: 'individual-config.json',
    label: label('个体表达偏好与渠道覆盖', 'Individual expression preferences and channel overrides'),
  },
  {
    id: 'individual-templates', group: 'I', kind: 'json', relativePath: 'individual-config-templates.json',
    label: label('个体配置模板与应用记录', 'Individual configuration templates and applications'),
  },
  {
    id: 'authorization-center', group: 'authorization', kind: 'json', relativePath: 'authorization-center.json',
    label: label('长期授权规则、申请、暂停与最小审计历史', 'Long-term authorization rules, requests, pause batches and minimal audit history'),
    authSelectors: ['rules', 'pauses', 'autonomy'],
  },
  {
    id: 'individual-lifecycle', group: 'authorization', kind: 'json', relativePath: 'individual-lifecycle.json',
    label: label('个体归档/恢复/删除操作记录', 'Individual archive/restore/delete operation log'),
  },
  {
    id: 'persona', group: 'I', kind: 'json', relativePath: 'persona/persona-state.json',
    label: label('I 人设来源、锁定与偏好', 'I persona sources, locks and preferences'),
    authSelectors: ['sources.*.locked'],
  },
  {
    id: 'c-mood', group: 'C', kind: 'json-tree', relativePath: 'c-mood',
    treePattern: '^c-(?:user-mood|agent-state|mood-conversation)\\.json$',
    label: label('C 双主体账本目录', 'C dual-subject ledgers'),
  },
  {
    id: 'legacy-claim', group: 'workspace', kind: 'json', relativePath: 'legacy-claim.json',
    label: label('旧资料认领批次与待确认状态', 'Legacy-data claim batches and pending state'),
  },
  {
    id: 'setup-wizard', group: 'settings', kind: 'json', relativePath: 'setup-wizard.json',
    label: label('五问向导状态与提案', 'Setup wizard state and proposals'),
  },
  {
    id: 'sleep-dream', group: 'B', kind: 'json', relativePath: 'sleep-dream-state.json',
    label: label('B 睡眠与梦状态', 'B sleep and dream state'),
  },
  {
    id: 'day-plan', group: 'D', kind: 'json', relativePath: 'day-plan-state.json',
    label: label('D 小日子状态', 'D day plan state'),
  },
  {
    id: 'day-habit', group: 'D', kind: 'json', relativePath: 'day-habit-state.json',
    label: label('长期习惯与单日例外', 'Long-term habits and single-day exceptions'),
  },
  {
    id: 'date-occasion', group: 'E', kind: 'json', relativePath: 'date-occasion-state.json',
    label: label('E 纪念日状态', 'E date occasion state'),
  },
  {
    id: 'f-diary', group: 'F', kind: 'json', relativePath: 'f-diary.json',
    label: label('F 日记', 'F diary'),
  },
  {
    id: 'f-diary-revocation-guard', group: 'F', kind: 'json', relativePath: 'f-diary.json.revocation-guard.json',
    label: label('F 日记撤回保护记录', 'F diary revocation guard'),
  },
  {
    id: 'f-autonomy', group: 'F', kind: 'json', relativePath: 'f-autonomy.json',
    label: label('F 自主授权状态', 'F autonomy authorization state'),
  },
  {
    id: 'f-autonomy-stop-intent', group: 'F', kind: 'json', relativePath: 'f-autonomy.json.stop-intent.json',
    label: label('F 自主停止意图', 'F autonomy stop intent'),
    authSelectors: ['kind', 'authorizationVersion'],
  },
  {
    id: 'g-proactive', group: 'G', kind: 'json', relativePath: 'g-proactive.json',
    label: label('G 主动沟通策略', 'G proactive communication policies'),
  },
  {
    id: 'g-proactive-stop-intent', group: 'G', kind: 'json', relativePath: 'g-proactive.json.stop-intent.json',
    label: label('G 主动沟通停止意图', 'G proactive stop intent'),
    authSelectors: ['guards.*.authorizationVersion'],
  },
  {
    id: 'g-contact', group: 'G', kind: 'json', relativePath: 'g-contact.json',
    label: label('G 联系策略与队列', 'G contact policies and queue'),
  },
  {
    id: 'g-evaluation', group: 'G', kind: 'json', relativePath: 'g-evaluation.json',
    label: label('G 行为评估策略', 'G behavior evaluation state'),
  },
  {
    id: 'g-ordinary-arbiter', group: 'G', kind: 'json', relativePath: 'g-ordinary-arbiter.json',
    label: label('G 普通仲裁状态', 'G ordinary arbiter state'),
  },
  {
    id: 'autonomous-life', group: 'life', kind: 'json', relativePath: 'autonomous-life.json',
    label: label('自主生活授权与历史', 'Autonomous life authorization and history'),
  },
  {
    id: 'continuity', group: 'continuity', kind: 'json', relativePath: 'continuity-state.json',
    label: label('个体连续性与个体档案快照', 'Individual continuity and snapshots'),
  },
  {
    id: 'integration', group: 'integration', kind: 'json', relativePath: 'integration-state.json',
    label: label('接入、接管与退出状态', 'Integration, adoption and exit state'),
  },
  {
    id: 'h-memory', group: 'H', kind: 'sqlite', relativePath: 'h-memory/h-memory.sqlite',
    label: label('H 记忆数据库', 'H memory database'),
    authTables: [
      'grants', 'confirmations', 'authority_bindings', 'tombstones', 'identity_bindings',
      'h416_preauth', 'h416_takeover_deleted', 'h416_takeover_baseline', 'h416_takeover_events',
    ],
  },
  {
    id: 'j-knowledge', group: 'J', kind: 'sqlite', relativePath: 'j-knowledge/j-knowledge.sqlite',
    label: label('J 知识数据库', 'J knowledge database'),
    authTables: ['j_grants', 'j_tombstones'],
  },
]);

export const DATA_COMPONENT_IDS = deepFreeze(DATA_COMPONENTS.map((component) => component.id));

export function getDataComponent(id) {
  return DATA_COMPONENTS.find((component) => component.id === id) ?? null;
}

/** Resolve a component's data-root-relative path with platform separators. */
export function componentRelativeParts(component) {
  if (!component || typeof component.relativePath !== 'string' || component.relativePath.length === 0) return null;
  return component.relativePath.split('/');
}

/** Whether a file inside a json-tree component is a canonical business ledger. */
export function isTreeLedgerFile(component, filePath) {
  if (!component || component.kind !== 'json-tree' || typeof component.treePattern !== 'string') return false;
  let name;
  try { name = pathBasename(filePath); } catch { return false; }
  return new RegExp(component.treePattern).test(name);
}

function pathBasename(filePath) {
  const normalized = String(filePath).replace(/\\/g, '/');
  const parts = normalized.split('/');
  return parts[parts.length - 1] ?? '';
}

/**
 * Authorization-looking JSON keys. This is intentionally a superset used only
 * to compute a local digest for pre/post comparison; it never authorizes
 * anything. `audience*` is included because diary/memory visibility is a
 * security-relevant field, and `policy/policies` is included because policy
 * permissions bound an authorization's effect.
 */
export const AUTHORIZATION_KEY_PATTERN =
  /^(?:policy|policies|authorization|authorizations|authorizationVersion|authorizationVersions|authorized|authorize|grant|grants|revocation|revocations|revoked|revokedAudiences|permissionRevocations?|permissions?|tombstones?|deletedIds?|displayGrants?|preauth|approvals?|consents?|oneShot|lastOneShot|audience|audiences|audienceState|contextAudience)$/i;

/** SQLite table-name test for authorization/deletion-barrier tables. */
export const AUTHORIZATION_TABLE_PATTERN =
  /(?:^|_)(?:grant|grants|revocation|revocations|revoke|revoked|tombstone|tombstones|confirm|confirmation|confirmations|authority|authority_bindings|preauth|permission|permissions|consent|consents|approval|approvals|one_shot|identity_bindings)(?:_|$)/i;

export function isAuthorizationTableName(name) {
  return typeof name === 'string' && AUTHORIZATION_TABLE_PATTERN.test(name);
}
