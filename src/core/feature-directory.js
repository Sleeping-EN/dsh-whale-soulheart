/**
 * Single source of truth for the 4.16.1 navigation catalogue.
 *
 * The Host serves this directory (with current module state) to the Client and
 * uses it for the read-only "where is this feature / what can it do" view.
 * Entries contain no private data and never include test-only pages: tests
 * register their synthetic module in memory through createFeatureDirectory().
 */
import { MODULES } from './modules.js';

export const FEATURE_GROUPS = Object.freeze([
  Object.freeze({ id: 'overview', label: { zh: '总览', en: 'Overview' } }),
  Object.freeze({ id: 'console', label: { zh: '总控台', en: 'Control centre' } }),
  Object.freeze({ id: 'daily', label: { zh: '日常生活', en: 'Everyday life' } }),
  Object.freeze({ id: 'autonomous', label: { zh: '自主互动', en: 'Autonomous interaction' } }),
  Object.freeze({ id: 'memory', label: { zh: '记忆与成长', en: 'Memory & growth' } }),
  Object.freeze({ id: 'settings', label: { zh: '设置', en: 'Settings' } }),
]);

const page = (id, groupId, moduleId, zh, en, summaryZh, summaryEn, aliases) => Object.freeze({
  id, groupId, moduleId, label: { zh, en }, summary: { zh: summaryZh, en: summaryEn }, aliases: Object.freeze(aliases),
});

export const FEATURE_PAGES = Object.freeze([
  page('overview', 'overview', null, '总览', 'Overview', '切换个体、查看自选卡片。', 'Switch individuals and read opt-in cards.', ['home', 'cards', 'fish', '总览', '首页', '切鱼', '卡片']),
  page('console', 'console', null, '总控台', 'Control centre', '当前个体、影响范围、待确认和快捷操作。', 'Current individual, impact, pending items and quick actions.', ['control', 'dashboard', '总控', '控制台', '快捷操作']),
  page('modules', 'console', null, '模块', 'Modules', '统一模块目录：名称、位置、状态和入口。', 'Unified module catalogue: names, places, states and entries.', ['module', 'catalog', '模块目录', '功能目录']),
  page('permissions', 'console', null, '授权', 'Authorizations', '集中查看用途、范围、期限并撤销。', 'Inspect purposes, scopes and expiry, and revoke.', ['grants', 'permission', 'auth', '权限', '授权清单']),
  page('resources', 'console', null, '资源', 'Resources', '工具数量、定义体积与估算开销。', 'Tool count, definition size and estimated cost.', ['resource', 'tools', 'tokens', '资源', '工具数', '开销']),
  page('routine', 'daily', 'A', 'A 作息与心跳', 'A Routines & heartbeat', '作息、到点与内部心跳。', 'Routine, due times and internal heartbeat.', ['A', 'heartbeat', '节奏', '作息', '心跳']),
  page('sleep', 'daily', 'B', 'B 梦与睡眠', 'B Dreams & sleep', '睡眠记录、梦境和今晚不记梦。', 'Sleep tracking, dreams and no-dream tonight.', ['B', 'dream', 'sleep', '梦', '睡眠']),
  page('mood', 'daily', 'C', 'C 心情', 'C Mood', '双主体心情与 Agent 自身模拟状态。', 'Dual-subject mood and the Agent-side state.', ['C', 'mood', '心情', '情绪']),
  page('days', 'daily', 'D', 'D 小日子', 'D Small days', '计划、兴趣和待确认候选。', 'Plans, interests and pending proposals.', ['D', 'day', 'plan', '计划', '小日子']),
  page('dates', 'daily', 'E', 'E 纪念日', 'E Dates', '纪念日、提醒与本地草稿。', 'Anniversaries, reminders and local drafts.', ['E', 'date', 'anniversary', '纪念日', '日期']),
  page('diary', 'daily', 'F', 'F 日记', 'F Diary', '按本人或当前会话保存的日记。', 'Diary entries scoped to the owner or current session.', ['F', 'diary', '日记']),
  page('g', 'autonomous', 'G', 'G 主动沟通', 'G Proactive communication', '联系策略、本地提醒和发送审批。', 'Contact policy, local reminders and send approval.', ['G', 'proactive', 'contact', '主动', '联系', '沟通']),
  page('autonomy', 'autonomous', null, '自主行为', 'Autonomy', '自主策略、暂停与恢复。', 'Autonomy policy, pause and resume.', ['autonomy', '自主', '自主行为']),
  page('life', 'autonomous', null, '自主生活', 'Autonomous life', '有界自主活动及结果。', 'Bounded autonomous life and its outcomes.', ['life', '生活', '自主生活']),
  page('h', 'memory', 'H', 'H 记忆', 'H Memory', '记忆正文、来源、受众与版本。', 'Memory records, sources, audience and versions.', ['H', 'memory', '记忆']),
  page('persona', 'memory', 'I', 'I 人设', 'I Persona', '来源、锁定、确认偏好与表达。', 'Sources, locks, confirmed preferences and expression.', ['I', 'persona', '人设', '表达']),
  page('j', 'memory', 'J', 'J 知识', 'J Knowledge', '本地知识、出处与核实。', 'Local knowledge, sources and verification.', ['J', 'knowledge', '知识']),
  page('continuity', 'memory', null, '个体连续性', 'Individual continuity', '时间线、经历与迁移对照。', 'Timeline, experience and migration comparison.', ['continuity', '连续性', '经历', '时间线']),
  page('start', 'settings', null, '接入引导', 'Get started', '接入、选择工作区与退出路径。', 'Onboarding, workspace choice and exit path.', ['start', 'setup', 'onboarding', '接入', '开始', '引导']),
  page('guide', 'settings', null, '使用引导', 'Guide', '四段体验、许愿与反馈。', 'Four guide sections, wishes and feedback.', ['guide', 'help', '使用引导', '帮助']),
  page('source', 'settings', null, '数据源', 'Data source', '读取本地来源与备份。', 'Read the local source and backups.', ['source', 'data', 'backup', '数据源', '备份']),
  page('updates', 'settings', null, '更新', 'Updates', '已装版本、检查和经 Host 更新。', 'Installed version, checks and Host-mediated updates.', ['update', 'upgrade', 'version', '更新', '升级', '版本']),
  page('backup', 'settings', null, '备份恢复', 'Backup & restore', '升级前快照、对账和失败恢复。', 'Pre-upgrade snapshots, reconciliation and recovery.', ['backup', 'restore', 'snapshot', '备份', '恢复', '快照']),
  page('appearance', 'settings', null, '外观', 'Appearance', '简洁或专业模式、导航与卡片显示。', 'Simple or Pro mode, navigation and card visibility.', ['appearance', 'display', 'theme', 'simple', '外观', '简洁', '专业', '显示']),
]);

function isPlainRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function boundedString(value, max = 80) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Validate one extension entry. Extensions are memory-only; they never persist. */
export function normalizeFeaturePage(input) {
  if (!isPlainRecord(input)) return { ok: false, code: 'invalid-page' };
  const id = boundedString(input.id, 48);
  if (!/^[a-z][a-z0-9-]{1,47}$/.test(id)) return { ok: false, code: 'invalid-page-id' };
  const groupId = boundedString(input.groupId, 40);
  if (!FEATURE_GROUPS.some((group) => group.id === groupId)) return { ok: false, code: 'unknown-group' };
  const label = isPlainRecord(input.label) ? input.label : {};
  const summary = isPlainRecord(input.summary) ? input.summary : {};
  const zh = boundedString(label.zh ?? label.en, 80);
  const en = boundedString(label.en ?? label.zh, 80);
  if (!zh || !en) return { ok: false, code: 'label-required' };
  const aliases = Array.isArray(input.aliases)
    ? [...new Set(input.aliases.map((item) => boundedString(item, 60)).filter(Boolean))].slice(0, 40)
    : [];
  return {
    ok: true,
    page: Object.freeze({
      id, groupId,
      moduleId: input.moduleId === null || input.moduleId === undefined ? null : boundedString(input.moduleId, 8) || null,
      label: { zh, en },
      summary: { zh: boundedString(summary.zh ?? '', 240), en: boundedString(summary.en ?? '', 240) },
      aliases: Object.freeze(aliases),
      extension: true,
      testOnly: input.testOnly === true,
    }),
  };
}

/**
 * Create a directory instance. Base pages are cloned; registerPage adds a
 * memory-only entry (used by tests of Q617) and returns an idempotent remover.
 */
export function createFeatureDirectory({ pages = FEATURE_PAGES, groups = FEATURE_GROUPS, modules = MODULES } = {}) {
  const pageMap = new Map(pages.map((entry) => [entry.id, entry]));
  const extraModules = [];
  const moduleById = new Map(modules.map((module) => [module.id, module]));

  function registerModule(module) {
    if (!isPlainRecord(module) || typeof module.id !== 'string' || !/^[A-Z][A-Z0-9]{0,5}$/.test(module.id)) {
      throw new TypeError('module id must be one uppercase letter (or a short uppercase code)');
    }
    if (moduleById.has(module.id)) throw new Error(`duplicate module id ${module.id}`);
    const names = isPlainRecord(module.name) ? module.name : {};
    if (!boundedString(names.zh) || !boundedString(names.en)) throw new TypeError('module name requires zh and en');
    const normalized = {
      id: module.id, slug: boundedString(module.slug, 40) || module.id.toLowerCase(),
      name: { zh: boundedString(names.zh, 80), en: boundedString(names.en, 80) },
      testOnly: module.testOnly === true,
    };
    extraModules.push(normalized);
    moduleById.set(normalized.id, normalized);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      extraModules.splice(extraModules.indexOf(normalized), 1);
      moduleById.delete(normalized.id);
    };
  }

  function registerPage(input) {
    const checked = normalizeFeaturePage(input);
    if (!checked.ok) throw new TypeError(checked.code);
    if (pageMap.has(checked.page.id)) throw new Error(`duplicate page id ${checked.page.id}`);
    if (checked.page.moduleId && !moduleById.has(checked.page.moduleId)) {
      throw new Error(`unknown module id ${checked.page.moduleId}`);
    }
    pageMap.set(checked.page.id, checked.page);
    let active = true;
    return () => { if (active) { active = false; pageMap.delete(checked.page.id); } };
  }

  function entries() {
    return [...pageMap.values()];
  }

  function directory() {
    const mods = [...moduleById.values()].filter((module) => module.testOnly !== true);
    const list = entries().filter((entry) => entry.testOnly !== true);
    return {
      ok: true,
      schemaVersion: 1,
      groups: groups.map((group) => ({
        id: group.id, label: { ...group.label },
        pages: list.filter((entry) => entry.groupId === group.id).map((entry) => ({
          id: entry.id, label: { ...entry.label }, summary: { ...entry.summary }, moduleId: entry.moduleId ?? null,
        })),
      })),
      modules: mods.map((module) => ({ id: module.id, slug: module.slug, name: { ...module.name } })),
      pages: list.map((entry) => ({
        id: entry.id, groupId: entry.groupId, moduleId: entry.moduleId ?? null,
        label: { ...entry.label }, summary: { ...entry.summary }, aliases: [...(entry.aliases ?? [])],
      })),
    };
  }

  function searchText(language) {
    return entries().map((entry) => ({
      id: entry.id, label: entry.label[language] ?? entry.label.en, summary: entry.summary[language] ?? entry.summary.en,
      aliases: [...(entry.aliases ?? [])],
    }));
  }

  return { entries, directory, registerPage, registerModule, searchText, moduleById, groups };
}

export const DEFAULT_FEATURE_DIRECTORY = createFeatureDirectory();
