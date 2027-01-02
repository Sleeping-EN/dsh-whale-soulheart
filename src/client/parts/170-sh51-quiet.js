    /* Soulheart 5.1.0 quiet centre — read-only summary of the 11 investigated silence sources.
       Only read RPCs are used here: g.view, gContact.status/view, sleep.view, dates.view,
       habit.view, life.view, autonomy.view, mood.conversationView, control.status,
       authorization.view. Nothing on this page writes a rule, pause, sharing switch or
       unified quiet policy. */
    const SH51_QUIET_STYLE = `
.sh51-quiet-page{display:block}
.sh51-quiet-summary{display:flex;flex-direction:column;gap:9px;padding:14px 16px;border-radius:15px;background:var(--sh51-surface);border:1px solid var(--sh51-border)}
.sh51-quiet-stats{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.sh51-quiet-time{margin:0;font-size:11px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-quiet-legend{margin:0;font-size:11.5px;line-height:1.65;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-quiet-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,328px),1fr));gap:12px;align-items:stretch}
.sh51-quiet-card{position:relative;display:flex;flex-direction:column;gap:10px;min-width:0;padding:15px 15px 12px 17px;border:1px solid var(--sh51-border);border-left:3px solid var(--sh51-quiet-accent,var(--sh51-brand));border-radius:15px;background:var(--sh51-surface);box-shadow:0 1px 2px rgba(35,55,100,.025);overflow-wrap:anywhere}
.sh51-quiet-card-head{display:flex;align-items:flex-start;gap:9px;flex-wrap:wrap;min-width:0}
.sh51-quiet-mark{flex:none;width:34px;height:34px;border-radius:11px;display:inline-flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--sh51-quiet-accent,var(--sh51-brand)) 18%,var(--sh51-surface));border:1px solid color-mix(in srgb,var(--sh51-quiet-accent,var(--sh51-brand)) 30%,var(--sh51-border));color:var(--sh51-text)}
.sh51-quiet-head-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.sh51-quiet-tags{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:10px;line-height:1.4;color:var(--sh51-muted)}
.sh51-quiet-module{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:6px;background:color-mix(in srgb,var(--sh51-quiet-accent,var(--sh51-brand)) 18%,var(--sh51-surface-2));color:var(--sh51-text);font-size:10px;font-weight:700;letter-spacing:.02em}
.sh51-quiet-source{min-width:0;overflow-wrap:anywhere}
.sh51-quiet-title{margin:0;font-size:14px;line-height:1.4;font-weight:700;letter-spacing:-.01em;color:var(--sh51-text)}
.sh51-quiet-badge{flex:none;margin-left:auto;max-width:100%;white-space:normal;text-align:left}
.sh51-quiet-desc{margin:0;font-size:11.5px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-quiet-facts{margin:0;display:flex;flex-direction:column;gap:7px}
.sh51-quiet-fact{display:grid;grid-template-columns:64px minmax(0,1fr);gap:8px;align-items:start;border-top:1px dashed color-mix(in srgb,var(--sh51-border) 80%,transparent);padding-top:7px}
.sh51-quiet-fact:first-child{border-top:0;padding-top:0}
.sh51-quiet-fact dt{font-size:10.5px;font-weight:700;line-height:1.6;color:var(--sh51-muted);letter-spacing:.02em}
.sh51-quiet-fact dd{margin:0;min-width:0;font-size:11.5px;line-height:1.65;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-quiet-line{margin:0 0 2px;overflow-wrap:anywhere}
.sh51-quiet-line:last-child{margin-bottom:0}
.sh51-quiet-issues{display:flex;flex-direction:column;gap:6px}
.sh51-quiet-issues .sh51-note{padding:8px 10px;font-size:11px;line-height:1.55}
.sh51-quiet-foot{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--sh51-border)}
.sh51-quiet-readmeta{flex:1 1 160px;min-width:0;font-size:10.5px;line-height:1.5;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-quiet-foot .sh51-btn{flex:none}
.sh51-quiet-headline{margin:0;font-size:13px;line-height:1.55;font-weight:650;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-quiet-impact{margin:0;font-size:11.5px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-quiet-impact-label{font-weight:700;color:var(--sh51-text)}
.sh51-quiet-now{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 6px;border:1px solid var(--sh51-border);border-radius:10px;padding:7px 10px;background:var(--sh51-surface-2);font-size:11.5px;line-height:1.55}
.sh51-quiet-now-label{font-size:10px;font-weight:700;letter-spacing:.02em;color:var(--sh51-muted);white-space:nowrap}
.sh51-quiet-now-value{font-weight:650;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-quiet-now--yes{border-color:color-mix(in srgb,var(--sh51-brand) 32%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-brand) 7%,var(--sh51-surface))}
.sh51-quiet-now--unknown{border-style:dashed;border-color:color-mix(in srgb,var(--sh51-warn) 36%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-warn) 5%,var(--sh51-surface))}
.sh51-quiet-now--na{border-style:dashed;background:var(--sh51-surface)}
.sh51-quiet-card--compact .sh51-quiet-now{padding:6px 9px;font-size:11px}
.sh51-quiet-now-stats{margin-top:-1px;padding-top:8px;border-top:1px dashed var(--sh51-border)}
.sh51-quiet-now-stats-label{font-size:10.5px;font-weight:700;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-quiet-meta{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:10.5px;line-height:1.55;color:var(--sh51-muted)}
.sh51-quiet-meta span{overflow-wrap:anywhere}
.sh51-quiet-next{display:flex;flex-direction:column;gap:3px;border:1px solid color-mix(in srgb,var(--sh51-quiet-accent,var(--sh51-brand)) 24%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-quiet-accent,var(--sh51-brand)) 5%,var(--sh51-surface));border-radius:11px;padding:8px 10px}
.sh51-quiet-next-label{font-size:10px;font-weight:700;letter-spacing:.02em;color:var(--sh51-muted)}
.sh51-quiet-details{border-top:1px solid var(--sh51-border);padding-top:7px}
.sh51-quiet-details summary{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap;cursor:pointer;font-size:10.5px;line-height:1.5;color:var(--sh51-muted);border-radius:6px;outline:none}
.sh51-quiet-details summary .sh51-quiet-readmeta{flex:0 1 auto;margin-left:auto;text-align:right}
.sh51-quiet-details summary:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-quiet-details-body{display:flex;flex-direction:column;gap:7px;margin-top:7px}
.sh51-quiet-details-body .sh51-quiet-fact{border-top:1px dashed color-mix(in srgb,var(--sh51-border) 80%,transparent);padding-top:6px}
.sh51-quiet-details-body .sh51-quiet-fact:first-child{border-top:0;padding-top:0}
.sh51-quiet-card--active{background:color-mix(in srgb,var(--sh51-quiet-accent,var(--sh51-brand)) 4%,var(--sh51-surface));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--sh51-quiet-accent,var(--sh51-brand)) 16%,transparent),0 1px 2px rgba(35,55,100,.025)}
.sh51-quiet-card--compact{padding:12px 13px 10px 15px;gap:8px;border-radius:14px}
.sh51-quiet-card--compact .sh51-quiet-mark{width:30px;height:30px;border-radius:10px}
.sh51-quiet-card--compact .sh51-quiet-title{font-size:13px}
.sh51-quiet-card--compact .sh51-quiet-headline{font-size:12px}
.sh51-quiet-grid--active{grid-template-columns:repeat(auto-fit,minmax(min(100%,430px),1fr))}
.sh51-quiet-group{margin-bottom:4px}
.sh51-quiet-group .sh51-quiet-grid{margin-bottom:6px}
.sh51-quiet-card .sh51-quiet-foot{justify-content:flex-end}
@media (max-width:560px){.sh51-quiet-grid{gap:10px}.sh51-quiet-card{padding:13px 13px 11px 14px;border-radius:14px}.sh51-quiet-card--compact{padding:11px 12px 9px 13px}.sh51-quiet-fact{grid-template-columns:56px minmax(0,1fr);gap:6px}.sh51-quiet-title{font-size:13.5px}}
@media (prefers-reduced-motion:reduce){.sh51-quiet-card,.sh51-quiet-summary{animation:none;transition:none}}
`;
    function Sh51QuietL(lang, zh, en) { return lang === 'zh' ? zh : en; }
    function Sh51QuietText(value) { return value === null || value === undefined ? '' : String(value); }
    function Sh51QuietShort(value) {
      const text = Sh51QuietText(value);
      if (!text) return '';
      return text.length > 8 ? `…${text.slice(-6)}` : text;
    }
    function Sh51QuietFmtDate(value, lang, timeZone) {
      if (value === null || value === undefined || value === '') return '';
      const date = typeof value === 'number' ? new Date(value) : new Date(String(value));
      if (!date || Number.isNaN(date.getTime())) return typeof value === 'string' ? String(value).slice(0, 80) : '';
      const base = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' };
      const locale = lang === 'zh' ? 'zh-CN' : 'en-US';
      if (timeZone) {
        try { return new Intl.DateTimeFormat(locale, { ...base, timeZone }).format(date); } catch { /* fall back to local time */ }
      }
      try { return new Intl.DateTimeFormat(locale, base).format(date); } catch { return date.toISOString(); }
    }
    function Sh51QuietMoment(value, lang, timeZone) {
      const text = Sh51QuietFmtDate(value, lang, timeZone);
      if (!text) return '';
      if (timeZone) return `${text} (${timeZone})`;
      return `${text} ${Sh51QuietL(lang, '（本机时区显示）', '(shown in local time)')}`;
    }
    function Sh51QuietLocalMoment(value, lang, timeZone) {
      const text = Sh51QuietText(value);
      if (!text) return '';
      if (timeZone) return `${text} (${timeZone})`;
      return `${text} ${Sh51QuietL(lang, '（来源本地时间；时区未提供）', '(source local time; time zone not provided)')}`;
    }
    function Sh51QuietDuration(ms, lang) {
      const value = Number(ms);
      if (!Number.isFinite(value) || value < 0) return Sh51QuietL(lang, '未提供', 'not provided');
      const minutes = value / 60000;
      if (Number.isInteger(minutes)) return Sh51QuietL(lang, `${minutes} 分钟`, `${minutes} min`);
      return Sh51QuietL(lang, `${value} 毫秒`, `${value} ms`);
    }
    function Sh51QuietReadMeta(lang, data, options = {}) {
      const parts = [];
      const add = (label, at) => {
        const text = Sh51QuietFmtDate(at, lang);
        if (text) parts.push(`${label} ${text}`);
      };
      if (options.serverAt) add(Sh51QuietL(lang, '来源读取', 'source read'), options.serverAt);
      if (options.snapshot && !options.serverAt && data?.fetchedAt) add(Sh51QuietL(lang, '快照', 'snapshot'), data.fetchedAt);
      for (const item of Array.isArray(options.rpc) ? options.rpc : []) {
        if (item && item.at) add(item.label || Sh51QuietL(lang, '只读 RPC', 'read-only RPC'), item.at);
      }
      return parts.join(' · ');
    }
    function Sh51QuietNextFallback(lang) {
      return Sh51QuietL(lang, '未提供（以原设置为准）', 'Not provided (the original setting applies)');
    }
    function Sh51QuietCurrentModel(lang, kind, textZh, textEn, detailZh, detailEn) {
      return {
        currentActuallyQuiet: kind,
        currentActuallyQuietText: Sh51QuietL(lang, textZh, textEn),
        currentActuallyQuietDetail: Sh51QuietL(lang, detailZh, detailEn),
      };
    }
    function Sh51QuietCurrentUnknown(lang, detailZh, detailEn) {
      return Sh51QuietCurrentModel(
        lang, 'unknown',
        '未知（来源未提供当前命中/不作推断）', 'Unknown (the source provides no current-hit field; nothing is derived)',
        detailZh, detailEn,
      );
    }
    function Sh51QuietCallEntry(extra, key) {
      if (extra && extra.calls && Object.prototype.hasOwnProperty.call(extra.calls, key)) return extra.calls[key];
      if (extra && extra.status === 'done') return { status: 'absent' };
      return { status: 'loading' };
    }
    function Sh51QuietCallError(label, entry, lang) {
      if (!entry || entry.status !== 'failed') return '';
      const code = Sh51QuietText(entry.code) || 'failed';
      const message = Sh51QuietText(entry.message).replace(/\s+/g, ' ').trim().slice(0, 180);
      return Sh51QuietL(lang, `读取失败：${label} · ${code}${message ? ` · ${message}` : ''}`, `Read failed: ${label} · ${code}${message ? ` · ${message}` : ''}`);
    }
    function Sh51QuietSnapshotError(label, record, lang, supplemented) {
      if (!record || record.ok !== false) return '';
      const code = Sh51QuietText(record.code) || 'unavailable';
      return supplemented
        ? Sh51QuietL(lang, `快照 ${label} 不可用（${code}）；已改用本页只读补读。`, `Snapshot ${label} unavailable (${code}); supplemented by a read-only RPC from this page.`)
        : Sh51QuietL(lang, `快照 ${label} 不可用（${code}）。`, `Snapshot ${label} unavailable (${code}).`);
    }
    function Sh51QuietPhaseLabel(phase, lang) {
      const map = {
        active: ['已启用', 'Enabled'], paused: ['已暂停', 'Paused'], off: ['未启用', 'Not enabled'],
        stopped: ['已停止', 'Stopped'], 'stop-pending': ['停止待写入', 'Stop pending'],
        resting: ['休息中', 'Resting'], 'needs-attention': ['需要处理', 'Needs attention'],
      };
      const hit = map[phase];
      return hit ? Sh51QuietL(lang, hit[0], hit[1]) : (Sh51QuietText(phase) || Sh51QuietL(lang, '未知', 'unknown'));
    }
    function Sh51QuietPhaseBadge(phase, lang) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      if (phase === 'active') return { label: L('已启用', 'Enabled'), tone: 'brand', icon: 'activity' };
      if (phase === 'paused') return { label: L('已暂停', 'Paused'), tone: 'warn', icon: 'clock' };
      if (phase === 'off') return { label: L('未启用', 'Not enabled'), tone: 'outline', icon: 'clock' };
      if (phase === 'resting') return { label: L('已休息', 'Resting'), tone: 'brand', icon: 'moon' };
      if (phase === 'stopped') return { label: L('已停止', 'Stopped'), tone: 'outline', icon: 'clock' };
      if (phase === 'stop-pending') return { label: L('停止待写入', 'Stop pending'), tone: 'warn', icon: 'alert' };
      if (phase === 'needs-attention') return { label: L('需要处理', 'Needs attention'), tone: 'warn', icon: 'alert' };
      return { label: L('未知', 'Unknown'), tone: 'warn', icon: 'alert' };
    }
    function Sh51QuietModeLabel(mode, lang) {
      const map = {
        none: ['未设静默', 'None'], absolute: ['绝对静默', 'Absolute'],
        conditional: ['条件静默', 'Conditional'], flexible: ['柔性静默', 'Flexible'],
      };
      const hit = map[mode];
      return hit ? Sh51QuietL(lang, hit[0], hit[1]) : (Sh51QuietText(mode) || Sh51QuietL(lang, '未知', 'unknown'));
    }
    function Sh51QuietSleepDuringLabel(during, lang) {
      const map = {
        stop: ['停止所有自动活动', 'Stop all automatic activity'],
        'low-frequency': ['低频内部活动（仍由 A 心跳机会触发）', 'Low-frequency internal activity (still triggered by A heartbeat opportunities)'],
      };
      const hit = map[during];
      return hit ? Sh51QuietL(lang, hit[0], hit[1]) : (Sh51QuietText(during) || Sh51QuietL(lang, '未提供', 'not provided'));
    }
    function Sh51QuietKindLabel(kind, lang) {
      if (kind === 'leave') return Sh51QuietL(lang, '休假（当天不生效）', 'Leave (not active that day)');
      if (kind === 'skip') return Sh51QuietL(lang, '跳过（当天不生效）', 'Skip (not active that day)');
      if (kind === 'override') return Sh51QuietL(lang, '覆盖为另一时段', 'Override with another window');
      return Sh51QuietText(kind) || Sh51QuietL(lang, '未知', 'unknown');
    }
    function Sh51QuietClockMinutes(value) {
      const match = /^(\d{1,2}):(\d{2})$/.exec(Sh51QuietText(value));
      if (!match) return null;
      return Number(match[1]) * 60 + Number(match[2]);
    }
    function Sh51QuietSleepWindowText(sleepAt, wakeAt, lang) {
      const start = Sh51QuietText(sleepAt) || '—';
      const end = Sh51QuietText(wakeAt) || '—';
      const startMinutes = Sh51QuietClockMinutes(sleepAt);
      const endMinutes = Sh51QuietClockMinutes(wakeAt);
      const crosses = startMinutes !== null && endMinutes !== null && startMinutes > endMinutes;
      return `${start}–${end}${crosses ? Sh51QuietL(lang, '（跨午夜）', ' (crosses midnight)') : ''}`;
    }
    function Sh51QuietWindowsText(windows, lang) {
      const list = Array.isArray(windows) ? windows.filter((item) => item && (item.start || item.end)) : [];
      if (!list.length) return '';
      return list.map((item) => {
        const start = Sh51QuietText(item.start) || '—';
        const end = Sh51QuietText(item.end) || '—';
        const startMinutes = Sh51QuietClockMinutes(item.start);
        const endMinutes = Sh51QuietClockMinutes(item.end);
        const same = startMinutes !== null && endMinutes !== null ? startMinutes === endMinutes : start === end;
        const crosses = !same && startMinutes !== null && endMinutes !== null && startMinutes > endMinutes;
        const suffix = same ? Sh51QuietL(lang, '（全天）', ' (all day)') : crosses ? Sh51QuietL(lang, '（跨午夜）', ' (crosses midnight)') : '';
        return `${start}–${end}${suffix}`;
      }).join(Sh51QuietL(lang, '，', ', '));
    }
    function Sh51QuietPolicyLines(quiet, lang) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      if (!quiet || typeof quiet !== 'object') return [];
      const lines = [];
      if (typeof quiet.mode === 'string') lines.push(L(`静默模式：${Sh51QuietModeLabel(quiet.mode, lang)}`, `Quiet mode: ${Sh51QuietModeLabel(quiet.mode, lang)}`));
      const windows = Sh51QuietWindowsText(quiet.windows, lang);
      if (windows) lines.push(L(`静默时段：${windows}`, `Quiet windows: ${windows}`));
      else if (quiet.mode === 'none') lines.push(L('静默时段：无（mode=none）', 'Quiet windows: none (mode=none)'));
      else if (typeof quiet.mode === 'string') lines.push(L('静默时段：未返回', 'Quiet windows: not returned'));
      if (Array.isArray(quiet.exceptions) && quiet.exceptions.length) {
        lines.push(L(`例外类别：${quiet.exceptions.join('，')}`, `Exception categories: ${quiet.exceptions.join(', ')}`));
      } else if (quiet.mode === 'conditional' || quiet.mode === 'flexible') {
        lines.push(L('例外类别：无', 'Exception categories: none'));
      }
      return lines;
    }
    function Sh51QuietPauseCounts(record, lang) {
      if (!record || record.active !== true || !record.counts || typeof record.counts !== 'object') return '';
      const counts = record.counts;
      const parts = [];
      const add = (key, zhLabel, enLabel) => { if (Number.isFinite(counts[key]) && counts[key] > 0) parts.push(Sh51QuietL(lang, `${zhLabel} ${counts[key]}`, `${enLabel} ${counts[key]}`)); };
      add('paused', '已暂停', 'paused'); add('alreadyPaused', '此前已暂停', 'already paused');
      add('failed', '失败', 'failed'); add('unknown', '未知', 'unknown'); add('skipped', '跳过', 'skipped');
      return parts.length ? Sh51QuietL(lang, `（${parts.join('，')}）`, ` (${parts.join(', ')})`) : '';
    }

    function Sh51QuietCardA({ lang, data }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const routine = data?.routine; const hb = data?.heartbeatRuntime; const legacyState = data?.state;
      const issues = []; const statusLines = []; const nextLines = [];
      const routineStatus = routine?.status;
      const routineValid = routineStatus === 'valid' && routine?.config;
      const routineMissing = routineStatus === 'missing';
      const routineKnown = Boolean(routineValid || routineMissing);
      const hbPresent = Boolean(hb && typeof hb === 'object' && typeof hb.phase === 'string');
      const dynamic = hbPresent && hb.dynamic && typeof hb.dynamic === 'object' ? hb.dynamic : null;
      const activePlan = dynamic?.activePlan && typeof dynamic.activePlan === 'object' ? dynamic.activePlan : null;
      const savedPlan = dynamic?.plan && typeof dynamic.plan === 'object' ? dynamic.plan : null;
      const activePauseKnown = Boolean(activePlan && typeof activePlan.pauseDuringSleep === 'boolean');
      const activePauseOn = activePauseKnown && activePlan.pauseDuringSleep === true;
      if (routine && (routineStatus === 'invalid' || routineStatus === 'unreadable')) {
        issues.push({ tone: 'warn', text: L(`A 作息不可读：status=${routineStatus}${routine?.code ? ` · ${routine.code}` : ''}`, `A routine unreadable: status=${routineStatus}${routine?.code ? ` · ${routine.code}` : ''}`) });
      } else if (!routine && data) {
        issues.push({ tone: 'warn', text: L('A 作息未读取：快照无 routine 字段；不推断为关闭。', 'A routine not read: the snapshot has no routine field; this is not treated as off.') });
      }
      if (!hbPresent && data) issues.push({ tone: 'warn', text: L('心跳运行时未读取：快照无 heartbeatRuntime；不推断为关闭。', 'Heartbeat runtime not read: no heartbeatRuntime in the snapshot; this is not treated as off.') });

      if (routineValid) {
        const config = routine.config;
        statusLines.push(L(`A 作息：睡眠窗 ${Sh51QuietSleepWindowText(config.sleepAt, config.wakeAt, lang)}（${config.timeZone ?? '时区未提供'}）`, `A routine: sleep window ${Sh51QuietSleepWindowText(config.sleepAt, config.wakeAt, lang)} (${config.timeZone ?? 'time zone not provided'})`));
        const overrides = Array.isArray(config.overrides) ? config.overrides.length : 0;
        if (overrides > 0) statusLines.push(L(`按日期覆盖：已保存 ${overrides} 条（来源只读）`, `Date overrides saved: ${overrides} (read-only from source)`));
      } else if (routineMissing) {
        statusLines.push(L('A 作息：未配置（status=missing；没有已保存睡眠窗）', 'A routine: not configured (status=missing; no saved sleep window)'));
      } else if (routine && (routineStatus === 'invalid' || routineStatus === 'unreadable')) {
        statusLines.push(L(`A 作息：${routineStatus}（配置不可读；不推断为关闭）`, `A routine: ${routineStatus} (configuration unreadable; not treated as off)`));
      } else {
        statusLines.push(L('A 作息：未读取（快照无有效 routine 字段）', 'A routine: not read (no usable routine field in the snapshot)'));
      }
      if (hbPresent) {
        const phaseText = Sh51QuietPhaseLabel(hb.phase, lang);
        const reasonText = hb.reason ? ` (${hb.reason})` : '';
        const modeText = hb.mode === 'dynamic' ? L('动态方案', 'dynamic plan') : hb.mode === 'fixed' ? L('固定周期', 'fixed interval') : L('未提供', 'not provided');
        statusLines.push(L(`心跳阶段：${phaseText}${reasonText}；模式：${modeText}`, `Heartbeat phase: ${phaseText}${reasonText}; mode: ${modeText}`));
        if (hb.mode === 'dynamic') {
          if (activePlan && typeof activePlan.pauseDuringSleep === 'boolean') {
            statusLines.push(L(`动态心跳睡眠暂停（当前运行方案）：${activePlan.pauseDuringSleep ? '开启（睡眠窗内顺延）' : '关闭'}`, `Dynamic heartbeat sleep pause (running plan): ${activePlan.pauseDuringSleep ? 'on (deferred inside the sleep window)' : 'off'}`));
          } else if (savedPlan && typeof savedPlan.pauseDuringSleep === 'boolean') {
            statusLines.push(L(`已保存动态方案睡眠暂停：${savedPlan.pauseDuringSleep ? '开启' : '关闭'}；当前运行方案未读取`, `Saved dynamic plan sleep pause: ${savedPlan.pauseDuringSleep ? 'on' : 'off'}; running plan not read`));
          } else {
            statusLines.push(L('动态心跳睡眠暂停：未读取（来源 dynamic.plan 未提供）', 'Dynamic heartbeat sleep pause: not read (source dynamic.plan unavailable)'));
          }
        } else if (hb.mode === 'fixed') {
          statusLines.push(L('当前为固定周期心跳；动态方案的睡眠暂停未在运行（来源 mode=fixed）', 'Heartbeat uses a fixed interval; the dynamic sleep pause is not running (source mode=fixed)'));
          if (savedPlan && typeof savedPlan.pauseDuringSleep === 'boolean') statusLines.push(L(`已保存动态方案（未运行）睡眠暂停：${savedPlan.pauseDuringSleep ? '开启' : '关闭'}`, `Saved dynamic plan (not running) sleep pause: ${savedPlan.pauseDuringSleep ? 'on' : 'off'}`));
        } else {
          statusLines.push(L('动态心跳睡眠暂停：未读取（模式未提供）', 'Dynamic heartbeat sleep pause: not read (mode not provided)'));
        }
        if (dynamic?.savedButNotRunning === true) statusLines.push(L('已保存动态方案未授权运行（savedButNotRunning=true）', 'Saved dynamic plan is not authorized to run (savedButNotRunning=true)'));
        if (dynamic && dynamic.status === 'invalid') statusLines.push(L('动态方案状态：不可读（dynamic.status=invalid）', 'Dynamic plan state: unreadable (dynamic.status=invalid)'));
        if (hb.authorization && hb.authorization.status === 'paused') statusLines.push(L('心跳授权：已暂停（authorization.status=paused）', 'Heartbeat authorization: paused (authorization.status=paused)'));
      } else {
        statusLines.push(L('心跳运行时：未读取（快照无 heartbeatRuntime）', 'Heartbeat runtime: not read (no heartbeatRuntime in the snapshot)'));
      }
      if (legacyState && legacyState.status === 'ok' && legacyState.data && typeof legacyState.data.sleep_at === 'string' && typeof legacyState.data.wake_at === 'string') {
        statusLines.push(L(`旧 rhythm.json（只读参考，不决定 A 当前睡眠窗）：${legacyState.data.sleep_at}–${legacyState.data.wake_at}`, `Legacy rhythm.json (read-only reference; does not define A's current sleep window): ${legacyState.data.sleep_at}–${legacyState.data.wake_at}`));
      }

      let readTone = 'ok'; let stateKnown = true; let badge;
      if (!routine && !hbPresent) { readTone = 'unread'; stateKnown = false; badge = { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' }; }
      else {
        stateKnown = Boolean(routineKnown && hbPresent);
        if (stateKnown && hbPresent && hb.phase === 'active' && !['dynamic', 'fixed'].includes(hb.mode)) stateKnown = false;
        if (stateKnown && hbPresent && hb.mode === 'dynamic' && hb.phase === 'active' && !activePauseKnown) stateKnown = false;
        readTone = stateKnown ? 'ok' : 'partial';
        badge = hbPresent ? Sh51QuietPhaseBadge(hb.phase, lang) : { label: L('部分读取', 'Partially read'), tone: 'warn', icon: 'clock' };
      }
      const activeNow = stateKnown && routineValid && hbPresent && hb.phase === 'active' && hb.mode === 'dynamic' && activePauseOn;
      const group = stateKnown ? (activeNow ? 'active' : 'inactive') : 'unknown';
      if (group === 'active') badge = { label: L('策略已启用', 'Policy enabled'), tone: 'brand', icon: 'moon' };
      else if (group === 'inactive') {
        if (routineMissing) badge = { label: L('未配置', 'Not configured'), tone: 'outline', icon: 'clock' };
        else if (hbPresent && hb.phase !== 'active') badge = Sh51QuietPhaseBadge(hb.phase, lang);
        else if (hbPresent && hb.mode === 'dynamic' && activePauseKnown && activePlan.pauseDuringSleep === false) badge = { label: L('未开启睡眠暂停', 'Sleep pause off'), tone: 'outline', icon: 'moon' };
        else if (hbPresent && hb.mode === 'fixed') badge = { label: L('固定周期', 'Fixed interval'), tone: 'outline', icon: 'clock' };
        else badge = { label: L('未启用', 'Not enabled'), tone: 'outline', icon: 'clock' };
      } else badge = readTone === 'unread'
        ? { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' }
        : { label: L('未知', 'Unknown'), tone: 'warn', icon: 'alert' };
      let headline;
      if (activeNow) headline = L(`策略已启用：睡眠窗 ${Sh51QuietSleepWindowText(routine.config.sleepAt, routine.config.wakeAt, lang)}；动态心跳在睡眠窗内顺延`, `Policy enabled: sleep window ${Sh51QuietSleepWindowText(routine.config.sleepAt, routine.config.wakeAt, lang)}; the dynamic heartbeat defers inside the sleep window`);
      else if (!stateKnown) headline = L('策略状态未完整读取：睡眠窗或动态心跳字段不完整', 'Policy state was not fully read: the sleep window or dynamic heartbeat fields are incomplete');
      else if (routineMissing) headline = L('A 作息未配置；没有可用的睡眠窗', 'A routine is not configured; no sleep window is available');
      else if (hbPresent && hb.phase !== 'active') headline = L(`策略未启用：心跳${Sh51QuietPhaseLabel(hb.phase, lang)}；睡眠窗动态顺延未运行`, `Policy not enabled: heartbeat ${Sh51QuietPhaseLabel(hb.phase, lang)}; the dynamic sleep-window deferral is not running`);
      else if (hbPresent && hb.mode === 'dynamic' && activePauseKnown && activePlan.pauseDuringSleep === false) headline = L('策略未启用：动态心跳在运行，但睡眠窗内不暂停（pauseDuringSleep=false）', 'Policy not enabled: the dynamic heartbeat is running, but it does not pause inside the sleep window (pauseDuringSleep=false)');
      else if (hbPresent && hb.mode === 'fixed') headline = L('策略未启用：当前为固定周期心跳；不使用动态睡眠暂停', 'Policy not enabled: the heartbeat uses a fixed interval; no dynamic sleep pause');
      else headline = L('策略未启用：A 作息睡眠窗动态顺延未启用', 'Policy not enabled: the A routine sleep-window dynamic deferral is not enabled');

      if (routineValid) {
        const forecast = routine.forecast;
        const zone = routine.config?.timeZone;
        if (forecast && forecast.ok === true) {
          if (forecast.nextBoundary && forecast.nextBoundary.localDateTime) {
            nextLines.push(L(`作息预测边界：${Sh51QuietLocalMoment(forecast.nextBoundary.localDateTime, lang, zone)} → ${forecast.nextBoundary.toPhase === 'awake' ? '醒来（离开睡眠窗）' : '进入睡眠窗'}（只读预测，非调度授权）`, `Routine forecast boundary: ${Sh51QuietLocalMoment(forecast.nextBoundary.localDateTime, lang, zone)} → ${forecast.nextBoundary.toPhase === 'awake' ? 'awake (leaving the sleep window)' : 'inside the sleep window'} (read-only forecast; not scheduling authority)`));
          }
          if (forecast.nextHeartbeat && forecast.nextHeartbeat.atLocal) {
            const reason = forecast.nextHeartbeat.reason === 'sleep-window-skip' ? L('跳过睡眠窗', 'sleep-window skip') : forecast.nextHeartbeat.reason === 'next-cycle' ? L('下一周期', 'next cycle') : (forecast.nextHeartbeat.reason || L('未提供', 'not provided'));
            const skipped = Number.isFinite(forecast.nextHeartbeat.skippedCount) && forecast.nextHeartbeat.skippedCount > 0 ? L(`；跳过 ${forecast.nextHeartbeat.skippedCount} 次`, `; skipped ${forecast.nextHeartbeat.skippedCount}`) : '';
            nextLines.push(L(`下一次心跳（来源预测）：${Sh51QuietLocalMoment(forecast.nextHeartbeat.atLocal, lang, zone)}；理由：${reason}${skipped}（只读预测）`, `Next heartbeat (source forecast): ${Sh51QuietLocalMoment(forecast.nextHeartbeat.atLocal, lang, zone)}; reason: ${reason}${skipped} (read-only forecast)`));
          }
        }
      }
      if (hbPresent) {
        if (hb.phase === 'active' && Number.isFinite(hb.nextDueAtUtcMs)) {
          nextLines.push(L(`心跳下一次到点（来源返回）：${Sh51QuietMoment(hb.nextDueAtUtcMs, lang, routineValid ? routine.config?.timeZone : null)}`, `Next heartbeat due (source): ${Sh51QuietMoment(hb.nextDueAtUtcMs, lang, routineValid ? routine.config?.timeZone : null)}`));
        } else if (Number.isFinite(hb.nextCandidateDueAtUtcMs)) {
          nextLines.push(L(`心跳下一次候选到点（来源返回）：${Sh51QuietMoment(hb.nextCandidateDueAtUtcMs, lang, routineValid ? routine.config?.timeZone : null)}`, `Next candidate heartbeat (source): ${Sh51QuietMoment(hb.nextCandidateDueAtUtcMs, lang, routineValid ? routine.config?.timeZone : null)}`));
        }
      }
      if (!nextLines.length) nextLines.push(Sh51QuietNextFallback(lang));

      return {
        id: 'routine', module: 'A', accent: '#e5577e', icon: 'activity', legacyId: 'routine',
        group,
        ...Sh51QuietCurrentUnknown(lang, 'A: routine.forecast（来源 routine.viewState）为 plannedOnly 的计划预测；heartbeatRuntime 只有阶段与运行方案，来源未返回“此刻是否命中睡眠窗”的字段；不推出当前命中', 'A: routine.forecast (from routine.viewState) is a plannedOnly forecast; heartbeatRuntime exposes only phase and the running plan. The source returns no “currently inside the sleep window” field; nothing is derived.'),
        title: L('睡眠窗内的动态心跳', 'Dynamic heartbeat inside the sleep window'),
        headline,
        impact: L('仅影响 A 动态心跳（睡眠窗内顺延到醒来）；固定周期、一次性调整、A3 交付门不由此项推算。', 'Only affects the A dynamic heartbeat (deferred to waking inside the sleep window); fixed intervals, one-shot adjustments and the A3 delivery gate are not inferred here.'),
        sourceShort: L('A 作息与心跳', 'A routine & heartbeat'),
        scopeShort: L('A 作息：全安装；心跳：绑定会话', 'A routine: installation-wide; heartbeat: bound to a session'),
        sourceName: L('A 作息与心跳 · a-routine.json / heartbeatRuntime', 'A routine & heartbeat · a-routine.json / heartbeatRuntime'),
        description: L('A 作息睡眠窗与动态心跳的 pauseDuringSleep。动态方案在睡眠窗内顺延到醒来；固定周期、一次性调整与交付门不在这里推算。', 'A routine sleep window and the dynamic heartbeat pauseDuringSleep flag. A dynamic plan defers to waking; fixed intervals, one-shot adjustments and delivery gates are not inferred here.'),
        scope: L(`A 作息：全安装；心跳：${hbPresent ? (hb.sessionId ? `绑定会话 #${Sh51QuietShort(hb.sessionId)}` : '未绑定会话（来源未返回）') : '未读取'}`, `A routine: installation-wide; heartbeat: ${hbPresent ? (hb.sessionId ? `bound to session #${Sh51QuietShort(hb.sessionId)}` : 'no bound session (source did not return one)') : 'not read'}`),
        timeZone: routineValid ? (routine.config?.timeZone || L('未提供', 'Not provided')) : L('未提供', 'Not provided'),
        badge, statusLines, nextLines, issues, readTone, stateKnown,
        readAtText: Sh51QuietReadMeta(lang, data, { serverAt: (routineValid && routine.generatedAt) || hb?.observedAtUtcMs, snapshot: true }),
      };
    }

    function Sh51QuietCardB({ lang, data, extra, ctx }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const summary = data?.sleepSummary; const summaryOk = summary?.ok === true;
      const issues = []; const statusLines = []; let tonight = null; let tracking = null; let dreamAllowed = null;
      let loading = false; let readTone = 'unread'; let stateKnown = false; let badge; let entry = null; let fromRpc = false;
      if (summaryOk) {
        tonight = summary.tonight && Sh51QuietTonightOk(summary.tonight) ? summary.tonight : null;
        tracking = typeof summary.sleepTrackingEnabled === 'boolean' ? summary.sleepTrackingEnabled : null;
      } else if (ctx.canCall && ctx.diaryScope) {
        entry = Sh51QuietCallEntry(extra, 'sleep.view');
        if (entry.status === 'loading') loading = true;
        else if (entry.status === 'ok') {
          fromRpc = true; tonight = entry.data?.tonight && Sh51QuietTonightOk(entry.data.tonight) ? entry.data.tonight : null;
          tracking = typeof entry.data?.sleepTrackingEnabled === 'boolean' ? entry.data.sleepTrackingEnabled : null;
          dreamAllowed = tonight && typeof tonight.dreamRecordingAllowed === 'boolean' ? tonight.dreamRecordingAllowed : null;
          issues.push(...[Sh51QuietSnapshotError('sleepSummary', summary, lang, true)].filter(Boolean).map((text) => ({ tone: 'warn', text })));
        } else if (entry.status === 'failed') {
          const text = Sh51QuietCallError('sleep.view', entry, lang); if (text) issues.push({ tone: 'error', text });
        } else {
          issues.push({ tone: 'warn', text: L('未读取 sleep.view（未发起；缺少可信作用域或调用不可用）；不推断为关闭。', 'sleep.view not read (not launched; no trusted scope or call unavailable); this is not treated as off.') });
        }
      } else {
        const code = summary && summary.ok === false ? summary.code : '';
        issues.push({ tone: 'warn', text: L(`未读取：没有可信的工作区/会话作用域${code ? `（sleepSummary: ${code}）` : ''}；不推断为关闭。`, `Not read: no trusted workspace/session scope${code ? ` (sleepSummary: ${code})` : ''}; this is not treated as off.`) });
      }
      const known = Boolean(tonight && typeof tonight.suppressionActive === 'boolean');
      if (loading) {
        readTone = 'loading'; badge = { label: L('读取中…', 'Reading…'), tone: 'outline', icon: 'clock' };
        statusLines.push(L('正在读取 B 睡眠与今晚不记梦状态…', 'Reading B sleep and no-dream-tonight state…'));
      } else if (known) {
        readTone = 'ok'; stateKnown = true;
        badge = tonight.suppressionActive === true
          ? { label: L('今晚不记梦', 'No dreams tonight'), tone: 'brand', icon: 'moon' }
          : { label: L('未开启', 'Not enabled'), tone: 'outline', icon: 'moon' };
        statusLines.push(L(`今晚不记梦：${tonight.suppressionActive === true ? '已开启（suppressionActive=true）' : '未开启（suppressionActive=false）'}`, `No-dream-tonight: ${tonight.suppressionActive === true ? 'on (suppressionActive=true)' : 'not enabled (suppressionActive=false)'}`));
        if (tonight.nightDate) statusLines.push(L(`适用夜晚日期：${tonight.nightDate}（来源返回）`, `Night date: ${tonight.nightDate} (from source)`));
        if (tracking !== null) statusLines.push(L(`睡眠记录：${tracking ? '开启' : '关闭'}（来源字段 sleepTrackingEnabled）`, `Sleep tracking: ${tracking ? 'on' : 'off'} (source field sleepTrackingEnabled)`));
        if (dreamAllowed !== null) statusLines.push(L(`今晚允许自动梦记录：${dreamAllowed ? '是' : '否'}（sleep.view 返回）`, `Automatic dream recording allowed tonight: ${dreamAllowed ? 'yes' : 'no'} (returned by sleep.view)`));
      } else if (tonight || summaryOk || fromRpc) {
        readTone = 'partial'; stateKnown = false;
        badge = { label: L('未知', 'Unknown'), tone: 'warn', icon: 'alert' };
        statusLines.push(L('今晚不记梦：未知（来源未返回 tonight / suppressionActive）；不推断为关闭。', 'No-dream-tonight: unknown (source did not return tonight / suppressionActive); this is not treated as off.'));
        if (tracking !== null) statusLines.push(L(`睡眠记录：${tracking ? '开启' : '关闭'}（来源字段 sleepTrackingEnabled）`, `Sleep tracking: ${tracking ? 'on' : 'off'} (source field sleepTrackingEnabled)`));
        issues.push({ tone: 'warn', text: L('今晚抑制状态未读取：来源未返回 suppressionActive；不当作关闭。', 'Tonight suppression was not read: the source did not return suppressionActive; this is not treated as off.') });
      } else {
        const failed = entry && entry.status === 'failed';
        readTone = failed ? 'failed' : 'unread';
        badge = failed ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' } : { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        statusLines.push(L('今晚不记梦：未读取（不推断为关闭）。', 'No-dream-tonight: not read (not treated as off).'));
      }
      const group = loading ? 'unknown' : known ? (tonight.suppressionActive === true ? 'active' : 'inactive') : 'unknown';
      const headline = group === 'active'
        ? L(`今晚不记梦：已开启${tonight?.nightDate ? `（${tonight.nightDate}）` : ''}`, `No-dream-tonight: on${tonight?.nightDate ? ` (${tonight.nightDate})` : ''}`)
        : group === 'inactive' ? L('今晚不记梦：未开启', 'No-dream-tonight: not enabled')
          : readTone === 'loading' ? L('今晚不记梦：读取中…', 'No-dream-tonight: reading…') : L('今晚不记梦：未知', 'No-dream-tonight: unknown');
      let currentModel;
      if (!known) {
        currentModel = Sh51QuietCurrentUnknown(lang,
          'B: 来源未返回 tonight.suppressionActive（或字段不是布尔值）；不推断为已开启或关闭',
          'B: the source did not return tonight.suppressionActive (or it is not boolean); not treated as on or off');
      } else {
        const active = tonight.suppressionActive === true;
        const night = tonight.nightDate ? `，夜晚 ${tonight.nightDate}` : '';
        const nightEn = tonight.nightDate ? `, night ${tonight.nightDate}` : '';
        currentModel = Sh51QuietCurrentModel(
          lang, active ? 'yes' : 'no',
          active ? `当前静默（suppressionActive=true${night}）` : `当前不静默（suppressionActive=false${night}）`,
          active ? `Quiet right now (suppressionActive=true${nightEn})` : `Not quiet right now (suppressionActive=false${nightEn})`,
          `B: sleepSummary.tonight.suppressionActive / sleep.view.tonight.suppressionActive === ${active}（今晚 ${tonight.nightDate || '日期未提供'} ${active ? '存在 active 的不记梦指令' : '没有 active 的不记梦指令'}）`,
          `B: sleepSummary.tonight.suppressionActive / sleep.view.tonight.suppressionActive === ${active} (${active ? 'an active' : 'no active'} no-dream directive for tonight ${tonight.nightDate || 'date not provided'})`,
        );
      }
      return {
        id: 'sleep', module: 'B', accent: '#7763d8', icon: 'moon', legacyId: 'sleep',
        group,
        ...currentModel,
        title: L('今晚不记梦', 'No dreams tonight'),
        headline,
        impact: L('仅阻止当晚自动 life 模拟梦；不影响手动睡眠记录、A 心跳、G/GContact 或用户发言。', 'Only suppresses automatic life-simulated dreams for that night; it does not affect manual sleep records, A heartbeat, G/GContact or user messages.'),
        sourceShort: L('B 睡眠与梦境', 'B sleep & dreams'),
        scopeShort: L('工作区（每 workspace 一份）', 'Workspace (one per workspace)'),
        sourceName: L('B 睡眠与梦境 · sleepSummary / sleep.view', 'B sleep & dreams · sleepSummary / sleep.view'),
        description: L('今晚不记梦只阻止当晚自动 life 模拟梦；睡眠记录是手动记录，A 作息只作计划参考，不代表正在睡觉。', 'No-dream-tonight only suppresses automatic life-simulated dreams for that night. Sleep sessions are recorded manually; the A routine is only a plan reference, not evidence of sleeping.'),
        scope: L(`工作区（每 workspace 一份）；今晚抑制按夜晚日期与时区${ctx.diaryScope?.workspaceId ? ` · 工作区 #${Sh51QuietShort(ctx.diaryScope.workspaceId)}` : ''}`, `Workspace (one per workspace); tonight’s suppression follows the night date and time zone${ctx.diaryScope?.workspaceId ? ` · workspace #${Sh51QuietShort(ctx.diaryScope.workspaceId)}` : ''}`),
        timeZone: tonight?.timeZone || L('未提供', 'Not provided'),
        badge, statusLines,
        nextLines: [Sh51QuietNextFallback(lang)],
        issues, readTone, stateKnown,
        readAtText: Sh51QuietReadMeta(lang, data, fromRpc ? { rpc: [{ label: 'sleep.view', at: entry?.at }] } : { snapshot: true }),
      };
    }
    function Sh51QuietTonightOk(tonight) { return Boolean(tonight && tonight.ok !== false); }

    function Sh51QuietCardG({ lang, data, extra, ctx }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const snapshot = data?.gProactive; let view = snapshot?.ok === true ? snapshot : null;
      const issues = []; const statusLines = []; const nextLines = [];
      let entry = null; let loading = false; let readTone = 'unread'; let stateKnown = false; let badge;
      if (!view) {
        if (ctx.canCall && ctx.diaryScope) {
          entry = Sh51QuietCallEntry(extra, 'g.view');
          if (entry.status === 'loading') loading = true;
          else if (entry.status === 'ok') {
            view = entry.data;
            issues.push(...[Sh51QuietSnapshotError('gProactive', snapshot, lang, true)].filter(Boolean).map((text) => ({ tone: 'warn', text })));
          } else if (entry.status === 'failed') {
            const text = Sh51QuietCallError('g.view', entry, lang); if (text) issues.push({ tone: 'error', text });
          } else {
            issues.push({ tone: 'warn', text: L('未读取 g.view（未发起；缺少可信作用域或调用不可用）；不推断为关闭。', 'g.view not read (not launched; no trusted scope or call unavailable); this is not treated as off.') });
          }
        } else {
          const code = snapshot && snapshot.ok === false ? snapshot.code : '';
          issues.push({ tone: 'warn', text: L(`未读取 G 主动沟通：没有可信的工作区/会话作用域${code ? `（gProactive: ${code}）` : ''}；不推断为关闭。`, `G proactive not read: no trusted workspace/session scope${code ? ` (gProactive: ${code})` : ''}; this is not treated as off.`) });
        }
      }
      if (loading) {
        readTone = 'loading'; badge = { label: L('读取中…', 'Reading…'), tone: 'outline', icon: 'clock' };
        statusLines.push(L('正在读取 G 主动沟通状态…', 'Reading G proactive state…'));
      } else if (!view) {
        const failed = entry && entry.status === 'failed';
        readTone = failed ? 'failed' : 'unread';
        badge = failed ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' } : { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        statusLines.push(L('G 静默：未读取（不推断为关闭）。', 'G quiet: not read (not treated as off).'));
        nextLines.push(Sh51QuietNextFallback(lang));
      } else {
        const policy = view.policy && typeof view.policy === 'object' ? view.policy : null;
        const quiet = policy?.quiet && typeof policy.quiet === 'object' ? policy.quiet : null;
        const phase = view.phase;
        stateKnown = Boolean(phase) && (policy ? typeof quiet?.mode === 'string' : (phase === 'off' || phase === 'stopped'));
        if (view.ownerRequired) stateKnown = false;
        readTone = stateKnown ? 'ok' : 'partial';
        if (phase === 'active') {
          if (!policy) badge = { label: L('策略已启用（静默未读取）', 'Policy enabled (quiet not read)'), tone: 'warn', icon: 'chat' };
          else if (quiet && quiet.mode === 'none') badge = { label: L('策略已启用（未设静默）', 'Policy enabled (quiet none)'), tone: 'brand', icon: 'chat' };
          else if (quiet && typeof quiet.mode === 'string') badge = { label: `${L('策略已启用', 'Policy enabled')} · ${Sh51QuietModeLabel(quiet.mode, lang)}`, tone: 'brand', icon: 'chat' };
          else badge = { label: L('策略已启用（静默未读取）', 'Policy enabled (quiet not read)'), tone: 'warn', icon: 'chat' };
        } else badge = Sh51QuietPhaseBadge(phase, lang);
        if (view.ownerRequired) badge = { label: L('归属不一致', 'Owner mismatch'), tone: 'warn', icon: 'alert' };
        statusLines.push(L(`阶段：${Sh51QuietPhaseLabel(phase, lang)}${view.reason ? `（${view.reason}）` : ''}`, `Phase: ${Sh51QuietPhaseLabel(phase, lang)}${view.reason ? ` (${view.reason})` : ''}`));
        if (view.ownerRequired) {
          statusLines.push(L('当前作用域不是该 G 策略的归属；策略未读取（不推断为关闭）。', 'This scope is not the owner of the G policy; the policy was not read (not treated as off).'));
          issues.push({ tone: 'warn', text: L(`G 策略归属冲突：${view.ownerBlockReason || 'owner-required'}`, `G policy owner conflict: ${view.ownerBlockReason || 'owner-required'}`) });
        }
        if (!policy) {
          if (view.ownerRequired) {
            statusLines.push(L('G 策略归属冲突，policy 未返回；静默设置未读取（不推断为关闭）。', 'G policy owner conflict; policy was not returned; quiet settings were not read (not treated as off).'));
          } else {
            statusLines.push(L('尚未保存 G 策略（policy=null）；静默设置未读取（不推断为关闭）。', 'No saved G policy (policy=null); quiet settings were not read (not treated as off).'));
            issues.push({ tone: 'warn', text: L('G 策略未读取：policy=null；不把没有策略当作“静默关闭”。', 'G policy not read: policy=null; an absent policy is not presented as “quiet off”.') });
          }
        } else {
          statusLines.push(...Sh51QuietPolicyLines(quiet, lang));
          const defer = policy.defer === 'delay' ? L('延后', 'delay') : policy.defer === 'drop' ? L('丢弃', 'drop') : (policy.defer || L('未提供', 'not provided'));
          statusLines.push(L(`命中静默/限额时：${defer}（policy.defer）`, `When quiet/limit applies: ${defer} (policy.defer)`));
        }
        if (phase === 'active' && Number.isFinite(view.nextEvaluationAtUtcMs)) {
          statusLines.push(L(`下一次可提醒评估（来源返回；不是静默边界）：${Sh51QuietMoment(view.nextEvaluationAtUtcMs, lang, policy?.timeZone)}`, `Next eligible-reminder evaluation (source; not a quiet boundary): ${Sh51QuietMoment(view.nextEvaluationAtUtcMs, lang, policy?.timeZone)}`));
        }
        nextLines.push(Sh51QuietNextFallback(lang));
      }
      const finalPolicy = view?.policy && typeof view.policy === 'object' ? view.policy : null;
      const finalQuiet = finalPolicy?.quiet && typeof finalPolicy.quiet === 'object' ? finalPolicy.quiet : null;
      const finalPhase = view?.phase;
      let group = 'unknown';
      let headline;
      if (loading) headline = L('G 静默：读取中…', 'G quiet: reading…');
      else if (!view) headline = readTone === 'failed' ? L('G 静默：读取失败', 'G quiet: read failed') : L('G 静默：未读取', 'G quiet: not read');
      else if (!view.ownerRequired && finalPhase === 'active' && finalPolicy && finalQuiet && typeof finalQuiet.mode === 'string' && finalQuiet.mode !== 'none') {
        group = 'active';
        const windows = Sh51QuietWindowsText(finalQuiet.windows, lang);
        headline = L(`策略已启用：静默模式 ${Sh51QuietModeLabel(finalQuiet.mode, lang)}${windows ? `；时段 ${windows}` : ''}`, `Policy enabled: quiet mode ${Sh51QuietModeLabel(finalQuiet.mode, lang)}${windows ? `; windows ${windows}` : ''}`);
      } else if (!view.ownerRequired && finalPhase && finalPhase !== 'active' && ['paused', 'off', 'stopped', 'stop-pending'].includes(finalPhase)) {
        group = 'inactive';
        headline = L(`G ${Sh51QuietPhaseLabel(finalPhase, lang)}；静默规则未运行`, `G ${Sh51QuietPhaseLabel(finalPhase, lang)}; the quiet rule is not running`);
      } else if (!view.ownerRequired && finalPhase === 'active' && finalPolicy && finalQuiet && finalQuiet.mode === 'none') {
        group = 'inactive';
        headline = L('G 已启用，但未设静默（mode=none）', 'G is active, but quiet is none (mode=none)');
      } else if (view.ownerRequired) headline = L('归属不一致；G 策略未读取', 'Owner mismatch; the G policy was not read');
      else headline = L('G 静默：状态未完整读取', 'G quiet: state was not fully read');
      if (group === 'unknown' && !loading && readTone === 'ok') readTone = 'partial';
      if (group === 'inactive' && finalPhase === 'active' && finalQuiet && finalQuiet.mode === 'none') badge = { label: L('未设静默', 'Quiet none'), tone: 'outline', icon: 'chat' };
      else if (group === 'unknown' && !view?.ownerRequired && !loading) badge = readTone === 'unread' ? { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' } : (readTone === 'failed' ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' } : { label: L('未知', 'Unknown'), tone: 'warn', icon: 'alert' });
      return {
        id: 'g', module: 'G', accent: '#4b73df', icon: 'chat', legacyId: 'g',
        group,
        ...Sh51QuietCurrentUnknown(lang, 'G: g.view 未返回 quietNow/当前命中字段；phase 与 policy.quiet.mode/windows 都是策略，不推算当前是否静默（mode=none 也不推算为当前不静默）', 'G: g.view returns no quietNow/current-hit field; phase and policy.quiet.mode/windows are policy only. Whether quiet applies right now is not derived, even when mode=none.'),
        title: L('主动沟通静默（G 本地提醒）', 'Proactive quiet (G local reminders)'),
        headline,
        impact: L('仅影响旧版 G 的本地提醒候选与投递；不约束 A 心跳、自主生活、F 日记或你的发言；与 GContact 独立。', 'Only affects legacy G local reminder candidates and delivery; it does not constrain A heartbeat, autonomous life, F diary or your messages; independent of GContact.'),
        sourceShort: L('G 主动沟通', 'G proactive communication'),
        scopeShort: view?.scope ? L(`工作区 × 会话 × 受众 ${view.scope.contextAudience || '未提供'}`, `Workspace × session × audience ${view.scope.contextAudience || 'not provided'}`) : L('会话级（scope 未返回）', 'Session-level (scope not returned)'),
        sourceName: L('G 主动沟通 · gProactive / g.view', 'G proactive communication · gProactive / g.view'),
        description: L('只影响旧版 G 的本地提醒候选与投递；不约束 A 心跳、自主生活、F 日记或你的发言。G 与 GContact 是两套独立策略，默认关闭。', 'Only affects legacy G local reminder candidates and delivery; it does not constrain A heartbeat, autonomous life, F diary or your messages. G and GContact are two independent policies, off by default.'),
        scope: view?.scope ? L(`工作区 × 会话 × 受众 ${view.scope.contextAudience || '未提供'}（G 与 GContact 各自独立）`, `Workspace × session × audience ${view.scope.contextAudience || 'not provided'} (G and GContact are independent)`) : L('会话级（来源未返回 scope）', 'Session-level (source did not return scope)'),
        timeZone: view?.policy?.timeZone || L('未提供', 'Not provided'),
        badge, statusLines, nextLines, issues, readTone, stateKnown,
        readAtText: Sh51QuietReadMeta(lang, data, { serverAt: view?.evaluatedAtUtcMs, snapshot: !entry, rpc: entry && entry.status === 'ok' ? [{ label: 'g.view', at: entry.at }] : [] }),
      };
    }

    function Sh51QuietCardGContact({ lang, data, extra, ctx }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const snapshot = data?.gContactStatus;
      let status = snapshot?.ok === true ? snapshot : null;
      let view = null; let statusEntry = null; let viewEntry = null;
      const issues = []; const statusLines = []; const nextLines = [];
      let loading = false; let readTone = 'unread'; let stateKnown = false; let badge;
      const canSupplement = Boolean(ctx.canCall && ctx.diaryScope);
      if (!status) {
        if (canSupplement) {
          statusEntry = Sh51QuietCallEntry(extra, 'gContact.status');
          if (statusEntry.status === 'loading') loading = true;
          else if (statusEntry.status === 'ok') status = statusEntry.data;
          else if (statusEntry.status === 'failed') { const text = Sh51QuietCallError('gContact.status', statusEntry, lang); if (text) issues.push({ tone: 'error', text }); }
          else issues.push({ tone: 'warn', text: L('未读取 gContact.status（未发起）；不推断为关闭。', 'gContact.status not read (not launched); this is not treated as off.') });
        } else {
          const code = snapshot && snapshot.ok === false ? snapshot.code : '';
          issues.push({ tone: 'warn', text: L(`未读取 gContact.status：没有可信的工作区/会话作用域${code ? `（gContactStatus: ${code}）` : ''}；不推断为关闭。`, `gContact.status not read: no trusted workspace/session scope${code ? ` (gContactStatus: ${code})` : ''}; this is not treated as off.`) });
        }
      }
      if (canSupplement) {
        viewEntry = Sh51QuietCallEntry(extra, 'gContact.view');
        if (viewEntry.status === 'loading') loading = true;
        else if (viewEntry.status === 'ok') view = viewEntry.data;
        else if (viewEntry.status === 'failed') { const text = Sh51QuietCallError('gContact.view', viewEntry, lang); if (text) issues.push({ tone: 'error', text }); }
        else issues.push({ tone: 'warn', text: L('未读取 gContact.view（未发起）；静默模式/时段不推断。', 'gContact.view not read (not launched); quiet mode/windows are not inferred.') });
      } else {
        issues.push({ tone: 'warn', text: L('GContact 静默策略未读取：没有可信的工作区/会话作用域；不推断为关闭。', 'GContact quiet policy not read: no trusted workspace/session scope; this is not treated as off.') });
      }
      if (snapshot && snapshot.ok === false && (status || view)) {
        const text = Sh51QuietSnapshotError('gContactStatus', snapshot, lang, true); if (text) issues.push({ tone: 'warn', text });
      }

      const anyData = Boolean(status || view);
      const ownerBlocked = Boolean(status?.ownerRequired === true || view?.ownerRequired === true);
      const ownerBlockReason = status?.ownerBlockReason || view?.ownerBlockReason || 'owner-required';
      const phase = status?.phase || view?.policy?.authorization?.status || (view?.policy?.configured === false ? 'off' : '');
      const configured = typeof status?.configured === 'boolean' ? status.configured : (typeof view?.policy?.configured === 'boolean' ? view.policy.configured : null);
      const quiet = view?.policy?.schedule?.quiet && typeof view.policy.schedule.quiet === 'object' ? view.policy.schedule.quiet : null;
      const policyZone = view?.policy?.schedule?.timeZone || null;
      const viewTemporaryPause = view?.policy?.schedule?.temporaryPause;
      let temporaryPause = null;
      if (!ownerBlocked) {
        const statusHasTemporaryPause = Boolean(status && Object.prototype.hasOwnProperty.call(status, 'temporaryPause'));
        if (statusHasTemporaryPause) {
          if (status.temporaryPause && status.temporaryPause.active === true) temporaryPause = status.temporaryPause;
        } else if (viewTemporaryPause && viewTemporaryPause.active === true) {
          temporaryPause = viewTemporaryPause;
        }
      }
      const quietNow = !ownerBlocked && status?.quietNow && typeof status.quietNow === 'object' ? status.quietNow : null;
      const pauseZone = temporaryPause?.timeZone || null;

      if (loading && !anyData) {
        readTone = 'loading'; badge = { label: L('读取中…', 'Reading…'), tone: 'outline', icon: 'clock' };
        statusLines.push(L('正在读取 GContact 状态…', 'Reading GContact state…'));
        nextLines.push(Sh51QuietNextFallback(lang));
      } else if (anyData) {
        const phaseKnown = Boolean(phase);
        const modeKnown = Boolean(quiet && typeof quiet.mode === 'string');
        let known = phaseKnown && typeof configured === 'boolean' && (configured === false || modeKnown);
        if (known && configured !== false && phase === 'active') known = Boolean(quietNow);
        if (ownerBlocked) known = false;
        stateKnown = known;
        if (ownerBlocked) badge = { label: L('归属不一致', 'Owner mismatch'), tone: 'warn', icon: 'alert' };
        else if (temporaryPause) badge = { label: L('当前临时暂停', 'Temporarily paused now'), tone: 'warn', icon: 'clock' };
        else if (phase === 'active') {
          if (quietNow?.active === true) badge = { label: L('当前静默', 'Quiet right now'), tone: 'brand', icon: 'moon' };
          else if (quiet && quiet.mode === 'none') badge = { label: L('策略已启用（未设静默）', 'Policy enabled (quiet none)'), tone: 'brand', icon: 'chat' };
          else if (quiet && typeof quiet.mode === 'string') badge = { label: L('策略已启用', 'Policy enabled'), tone: 'brand', icon: 'chat' };
          else badge = { label: L('策略已启用（静默未读取）', 'Policy enabled (quiet not read)'), tone: 'warn', icon: 'chat' };
        } else if (phase === 'off' && configured === false) badge = { label: L('未配置', 'Not configured'), tone: 'outline', icon: 'clock' };
        else badge = Sh51QuietPhaseBadge(phase, lang);
        statusLines.push(L(`阶段：${ownerBlocked ? '归属不一致' : Sh51QuietPhaseLabel(phase || 'unknown', lang)}；已配置：${configured === true ? '是' : configured === false ? '否' : '未读取'}`, `Phase: ${ownerBlocked ? 'owner mismatch' : Sh51QuietPhaseLabel(phase || 'unknown', lang)}; configured: ${configured === true ? 'yes' : configured === false ? 'no' : 'not read'}`));
        if (ownerBlocked) {
          statusLines.push(L(`当前作用域不是该 GContact 策略的归属（${ownerBlockReason}）；策略未读取（不推断为关闭/未命中）。`, `This scope does not own the GContact policy (${ownerBlockReason}); the policy was not read (not treated as off/no quiet hit).`));
          issues.push({ tone: 'warn', text: L(`GContact 策略归属冲突：${ownerBlockReason}`, `GContact policy owner conflict: ${ownerBlockReason}`) });
        }
        if (view) {
          if (quiet) statusLines.push(...Sh51QuietPolicyLines(quiet, lang));
          else statusLines.push(L('静默模式/时段：来源未返回', 'Quiet mode/windows: not returned'));
        } else {
          statusLines.push(L('静默模式/时段：未读取（gContact.view 不可用）', 'Quiet mode/windows: not read (gContact.view unavailable)'));
        }
        if (temporaryPause) {
          const until = temporaryPause.untilLocal || (Number.isFinite(temporaryPause.untilUtcMs) ? Sh51QuietMoment(temporaryPause.untilUtcMs, lang, pauseZone) : '');
          statusLines.push(L(`临时暂停：进行中，至 ${until || '时间未提供'}（${temporaryPause.timeZone || '时区未提供'}）`, `Temporary pause: active until ${until || 'time not provided'} (${temporaryPause.timeZone || 'time zone not provided'})`));
        } else if (status && !ownerBlocked) statusLines.push(L('临时暂停：无（来源返回）', 'Temporary pause: none (from source)'));
        else if (view && !ownerBlocked) statusLines.push(L('临时暂停：无（策略返回）', 'Temporary pause: none (from policy)'));
        else statusLines.push(L('临时暂停：未读取', 'Temporary pause: not read'));
        if (!status && !loading && canSupplement) issues.push({ tone: 'warn', text: L('当前静默命中/临时暂停未读取：需要 gContact.status；不推断为未命中。', 'Current quiet hit / temporary pause not read: gContact.status is needed; this is not treated as not in quiet hours.') });
        if (!view && !loading && canSupplement) issues.push({ tone: 'warn', text: L('静默模式/时段未读取：gContact.view 不可用；不推断为关闭。', 'Quiet mode/windows not read: gContact.view unavailable; this is not treated as off.') });

        const zoneForQuiet = policyZone || pauseZone;
        if (temporaryPause) {
          const until = temporaryPause.untilLocal ? Sh51QuietLocalMoment(temporaryPause.untilLocal, lang, temporaryPause.timeZone) : Sh51QuietMoment(temporaryPause.untilUtcMs, lang, temporaryPause.timeZone || null);
          if (until) nextLines.push(L(`临时暂停至（来源返回）：${until}`, `Temporary pause until (source): ${until}`));
        }
        if (quietNow?.active === true && Number.isFinite(quietNow.nextEndAtUtcMs)) {
          nextLines.push(L(`当前静默窗结束（来源返回）：${Sh51QuietMoment(quietNow.nextEndAtUtcMs, lang, zoneForQuiet)}`, `Current quiet window ends (source): ${Sh51QuietMoment(quietNow.nextEndAtUtcMs, lang, zoneForQuiet)}`));
        }
        if (!nextLines.length) nextLines.push(Sh51QuietNextFallback(lang));
        readTone = loading ? 'loading' : (stateKnown ? 'ok' : 'partial');
        if (loading) statusLines.push(L('补充读取中（只读）…', 'Supplemental read in progress (read-only)…'));
      } else {
        const failed = (statusEntry && statusEntry.status === 'failed') || (viewEntry && viewEntry.status === 'failed');
        readTone = failed ? 'failed' : 'unread';
        badge = failed ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' } : { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        statusLines.push(L('GContact 静默：未读取（不推断为关闭）。', 'GContact quiet: not read (not treated as off).'));
        nextLines.push(Sh51QuietNextFallback(lang));
      }
      const scope = status?.scope || view?.scope || view?.policy?.target || null;
      const audience = scope?.contextAudience;
      const phaseKnownForGroup = Boolean(phase);
      const modeKnownForGroup = Boolean(quiet && typeof quiet.mode === 'string');
      let group = 'unknown';
      let headline;
      if (loading && !anyData) headline = L('GContact 静默：读取中…', 'GContact quiet: reading…');
      else if (!anyData) headline = readTone === 'failed' ? L('GContact 静默：读取失败', 'GContact quiet: read failed') : L('GContact 静默：未读取', 'GContact quiet: not read');
      else if (ownerBlocked) headline = L('归属不一致；GContact 策略未读取', 'Owner mismatch; the GContact policy was not read');
      else {
        const knownActive = phase === 'active' && (Boolean(temporaryPause) || quietNow?.active === true || (modeKnownForGroup && quiet.mode !== 'none'));
        const knownInactive = configured === false
          || (phaseKnownForGroup && phase !== 'active')
          || (phase === 'active' && modeKnownForGroup && quiet.mode === 'none' && !temporaryPause && quietNow?.active !== true);
        if (knownActive) {
          group = 'active';
          if (temporaryPause) {
            const until = temporaryPause.untilLocal
              ? `${temporaryPause.untilLocal}${temporaryPause.timeZone ? ` (${temporaryPause.timeZone})` : ''}`
              : Sh51QuietMoment(temporaryPause.untilUtcMs, lang, pauseZone);
            headline = L(`临时暂停至 ${until || '时间未提供'}`, `Temporarily paused until ${until || 'time not provided'}`);
          } else if (quietNow?.active === true) {
            headline = L(`当前处于静默时段${quiet?.mode ? `（${Sh51QuietModeLabel(quiet.mode, lang)}）` : ''}`, `Quiet hours are active now${quiet?.mode ? ` (${Sh51QuietModeLabel(quiet.mode, lang)})` : ''}`);
          } else {
            const windows = Sh51QuietWindowsText(quiet?.windows, lang);
            headline = L(`策略已启用：静默模式 ${Sh51QuietModeLabel(quiet.mode, lang)}${windows ? `；时段 ${windows}` : ''}`, `Policy enabled: quiet mode ${Sh51QuietModeLabel(quiet.mode, lang)}${windows ? `; windows ${windows}` : ''}`);
          }
        } else if (knownInactive) {
          group = 'inactive';
          if (configured === false) headline = L('GContact 尚未配置', 'GContact is not configured');
          else if (phaseKnownForGroup && phase !== 'active') headline = L(`GContact ${Sh51QuietPhaseLabel(phase, lang)}；静默未运行`, `GContact ${Sh51QuietPhaseLabel(phase, lang)}; quiet is not running`);
          else headline = L('GContact 已启用，但未设静默', 'GContact is active, but quiet is none');
        } else headline = L('GContact 静默：状态未完整读取', 'GContact quiet: state was not fully read');
      }
      if (group === 'inactive') {
        if (configured === false) badge = { label: L('未配置', 'Not configured'), tone: 'outline', icon: 'clock' };
        else if (phaseKnownForGroup && phase !== 'active') badge = Sh51QuietPhaseBadge(phase, lang);
        else if (phase === 'active' && quiet && quiet.mode === 'none') badge = { label: L('未设静默', 'Quiet none'), tone: 'outline', icon: 'chat' };
      } else if (group === 'unknown' && !ownerBlocked) {
        if (loading) badge = { label: L('读取中…', 'Reading…'), tone: 'outline', icon: 'clock' };
        else badge = readTone === 'unread' ? { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' } : (readTone === 'failed' ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' } : { label: L('未知', 'Unknown'), tone: 'warn', icon: 'alert' });
      }
      const quietNowKnown = Boolean(quietNow && typeof quietNow.active === 'boolean');
      let currentModel;
      if (ownerBlocked) {
        currentModel = Sh51QuietCurrentUnknown(lang, 'GContact: 策略归属不一致，当前命中字段未读取；不推断', 'GContact: policy owner mismatch; current-hit fields were not read; not derived');
      } else if (temporaryPause || (quietNowKnown && quietNow.active === true)) {
        const bits = [];
        if (temporaryPause) bits.push('temporaryPause.active=true');
        if (quietNowKnown && quietNow.active === true) bits.push('quietNow.active=true');
        currentModel = Sh51QuietCurrentModel(
          lang, 'yes',
          `当前静默（${bits.join('；')}）`, `Quiet right now (${bits.join('; ')})`,
          `GContact: ${bits.join('；')}（来源 status/view 的当前命中字段）`,
          `GContact: ${bits.join('; ')} (current-hit fields from status/view)`,
        );
      } else if (quietNowKnown && quietNow.active === false) {
        currentModel = Sh51QuietCurrentModel(
          lang, 'no',
          '当前不静默（quietNow.active=false）', 'Not quiet right now (quietNow.active=false)',
          'GContact: gContact.status.quietNow.active=false，且无 active 的临时暂停（来源当前命中字段）',
          'GContact: gContact.status.quietNow.active=false and no active temporary pause (current-hit fields from source)',
        );
      } else {
        currentModel = Sh51QuietCurrentUnknown(lang,
          'GContact: 来源未返回 quietNow.active（或它不是布尔值），也没有 active 的临时暂停；不推断',
          'GContact: the source returned no quietNow.active (or it is not boolean) and no active temporary pause; not derived');
      }
      const rpcUsed = [];
      if (statusEntry && statusEntry.status === 'ok') rpcUsed.push({ label: 'gContact.status', at: statusEntry.at });
      if (viewEntry && viewEntry.status === 'ok') rpcUsed.push({ label: 'gContact.view', at: viewEntry.at });
      return {
        id: 'gcontact', module: 'GContact', accent: '#2f8fbf', icon: 'chat', legacyId: 'g',
        group,
        ...currentModel,
        title: L('主动联系静默（GContact 扩展）', 'Proactive contact quiet (GContact extension)'),
        headline,
        impact: L('仅影响 GContact 主动联系（临时暂停、静默时段与频率）；不影响旧 G、A 心跳、自主生活或用户发言。', 'Only affects GContact proactive contact (temporary pause, quiet windows and frequency); it does not affect legacy G, A heartbeat, autonomous life or user messages.'),
        sourceShort: L('GContact 联系通道', 'GContact channel'),
        scopeShort: L(`工作区 × 会话 × 受众 ${audience || '未提供'}（独立于旧 G）`, `Workspace × session × audience ${audience || 'not provided'} (independent of legacy G)`),
        sourceName: L('G 联系通道 · gContactStatus / gContact.view（只读）', 'G contact channel · gContactStatus / gContact.view (read-only)'),
        description: L('GContact 是独立于旧版 G 的主动联系授权：检查临时暂停、静默时段与例外、频率等。仅影响主动联系，不影响 A 心跳、自主生活或用户发言；默认关闭，默认时区 UTC。', 'GContact is a proactive-contact authorization separate from legacy G: it checks temporary pauses, quiet windows and exceptions, frequency and more. It only affects proactive contact, never A heartbeat, autonomous life or user messages; off by default, default time zone UTC.'),
        scope: L(`工作区 × 会话 × 受众 ${audience || '未提供'}（GContact 独立于旧 G）`, `Workspace × session × audience ${audience || 'not provided'} (GContact is independent of legacy G)`),
        timeZone: policyZone ? policyZone : (pauseZone ? L(`${pauseZone}（临时暂停时区）`, `${pauseZone} (temporary pause time zone)`) : L('未提供', 'Not provided')),
        badge, statusLines, nextLines, issues, readTone, stateKnown,
        readAtText: Sh51QuietReadMeta(lang, data, { snapshot: Boolean(status && snapshot?.ok === true), rpc: rpcUsed }),
      };
    }

    function Sh51QuietCardE({ lang, data, extra, ctx }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const summary = data?.datesSummary; const summaryOk = summary?.ok === true;
      let viewEntry = null; let view = null; const issues = []; const statusLines = [];
      let loading = false; let readTone = 'unread'; let stateKnown = false; let badge;
      const canSupplement = Boolean(ctx.canCall && ctx.diaryScope);
      if (canSupplement) {
        viewEntry = Sh51QuietCallEntry(extra, 'dates.view');
        if (viewEntry.status === 'loading') loading = true;
        else if (viewEntry.status === 'ok') view = viewEntry.data;
        else if (viewEntry.status === 'failed') { const text = Sh51QuietCallError('dates.view', viewEntry, lang); if (text) issues.push({ tone: 'error', text }); }
        else issues.push({ tone: 'warn', text: L('未读取 dates.view（未发起）；静默事件详情未知。', 'dates.view not read (not launched); quiet-event details are unknown.') });
      } else {
        issues.push({ tone: 'warn', text: L('未读取 dates.view：没有可信的工作区/会话作用域；不推断为关闭。', 'dates.view not read: no trusted workspace/session scope; this is not treated as off.') });
      }
      if (summary && summary.ok === false && view) {
        const text = Sh51QuietSnapshotError('datesSummary', summary, lang, true); if (text) issues.push({ tone: 'warn', text });
      }
      const summaryLine = summaryOk
        ? L(`纪念日摘要：共 ${summary.eventCount ?? '—'} 条 · 隐藏 ${summary.hiddenCount ?? '—'} · 待确认候选 ${summary.candidateCount ?? '—'} · 可提醒 ${summary.reminderEligibleCount ?? '—'}（来源返回）`, `Anniversary summary: ${summary.eventCount ?? '—'} total · ${summary.hiddenCount ?? '—'} hidden · ${summary.candidateCount ?? '—'} candidates · ${summary.reminderEligibleCount ?? '—'} reminder-eligible (from source)`)
        : '';
      let silentActive = []; let silentOther = []; let eligible = null; let timeZone = L('未提供', 'Not provided'); let eventsKnown = false;
      if (view) {
        eventsKnown = Array.isArray(view.events);
        const events = eventsKnown ? view.events : [];
        silentActive = events.filter((event) => event && event.silent === true && event.status === 'active');
        silentOther = events.filter((event) => event && event.silent === true && event.status !== 'active');
        eligible = summaryOk ? summary.reminderEligibleCount : events.filter((event) => event && event.reminderEligible === true).length;
        const zones = [...new Set((silentActive.length ? silentActive : silentOther).map((event) => event?.startTimeZone).filter((value) => typeof value === 'string' && value))];
        if (zones.length) timeZone = zones.join(' / ');
      }
      if (view) {
        if (!eventsKnown) {
          stateKnown = false; readTone = 'partial';
          badge = { label: L('未知', 'Unknown'), tone: 'warn', icon: 'alert' };
          if (summaryLine) statusLines.push(summaryLine);
          statusLines.push(L('事件列表未返回（view.events 非数组）：事件级静默状态未知；不当作关闭/0。', 'Event list not returned (view.events is not an array): event-level quiet state is unknown; this is not treated as off/0.'));
          issues.push({ tone: 'warn', text: L('dates.view 未返回事件列表；静默条数不当作 0。', 'dates.view did not return an event list; the quiet count is not treated as 0.') });
        } else {
          stateKnown = true; readTone = 'ok';
          badge = silentActive.length > 0
            ? { label: L('静默策略已配置', 'Quiet policy configured'), tone: 'brand', icon: 'moon' }
            : { label: L('无启用的静默事件', 'No event with quiet on'), tone: 'outline', icon: 'calendar' };
          if (summaryLine) statusLines.push(summaryLine);
          statusLines.push(L(`启用静默的活跃事件：${silentActive.length} 条（silent=true；不产生提醒）`, `Active events with quiet on: ${silentActive.length} (silent=true; no reminders)`));
          if (silentOther.length > 0) statusLines.push(L(`已静默但非活跃事件：${silentOther.length} 条（不计入策略已配置）`, `Quiet events not active: ${silentOther.length} (not counted as configured)`));
          if (Number.isFinite(eligible)) statusLines.push(L(`可提醒事件（已排除静默）：${eligible} 条（来源返回）`, `Reminder-eligible events (quiet excluded): ${eligible} (from source)`));
          if (silentActive.length === 0) statusLines.push(L('未发现启用了静默的活跃事件（来源返回 0 条）。', 'No active event has quiet enabled (source returned 0).'));
        }
      } else if (loading) {
        readTone = 'loading'; badge = { label: L('读取中…', 'Reading…'), tone: 'outline', icon: 'clock' };
        if (summaryLine) statusLines.push(summaryLine);
        statusLines.push(L('事件级静默详情：读取中…', 'Event-level quiet details: reading…'));
      } else if (summaryOk) {
        readTone = 'partial'; stateKnown = false;
        badge = { label: L('未知', 'Unknown'), tone: 'warn', icon: 'alert' };
        statusLines.push(summaryLine);
        statusLines.push(L('事件级静默状态：未知（未读取 dates.view）；不当作关闭。', 'Event-level quiet state: unknown (dates.view not read); this is not treated as off.'));
        issues.push({ tone: 'warn', text: L('静默事件条数未读取：没有 dates.view 结果；不当作 0。', 'Quiet-event count not read: no dates.view result; this is not treated as 0.') });
      } else {
        const failed = viewEntry && viewEntry.status === 'failed';
        readTone = failed ? 'failed' : 'unread';
        badge = failed ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' } : { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        statusLines.push(L('纪念日静默：未读取（不推断为关闭）。', 'Anniversary quiet: not read (not treated as off).'));
      }
      const group = view && eventsKnown ? (silentActive.length > 0 ? 'active' : 'inactive') : 'unknown';
      const headline = group === 'active'
        ? L(`静默策略已配置：活跃事件 ${silentActive.length} 条（silent=true）`, `Quiet policy configured: ${silentActive.length} active event(s) (silent=true)`)
        : group === 'inactive'
          ? L(`未配置静默的活跃事件${silentOther.length > 0 ? `；非活跃静默 ${silentOther.length} 条` : ''}`, `No active event with quiet configured${silentOther.length > 0 ? `; ${silentOther.length} non-active quiet event(s)` : ''}`)
          : readTone === 'loading' ? L('纪念日静默：读取中…', 'Anniversary quiet: reading…') : L('纪念日静默：未知', 'Anniversary quiet: unknown');
      return {
        id: 'dates', module: 'E', accent: '#c06a9f', icon: 'calendar', legacyId: 'dates',
        group,
        ...Sh51QuietCurrentUnknown(lang, 'E: dates.view.events[].silent/status 是事件级配置；来源不返回“此刻命中/当前生效”的字段，不推出当前静默', 'E: dates.view.events[].silent/status is per-event configuration; the source returns no “applies right now/current” field, so current quiet is not derived'),
        title: L('纪念日静默（不产生提醒）', 'Anniversary quiet (no reminders)'),
        headline,
        impact: L('仅让启用了静默的单条纪念日不产生提醒（不进入 G 日期提醒）；不影响其他纪念日，也不是时间窗。', 'Only disables reminders for individual anniversaries with quiet enabled (not offered to G date reminders); other anniversaries are unaffected, and this is not a time window.'),
        sourceShort: L('E 纪念日', 'E anniversaries'),
        scopeShort: L(`工作区 × ${view?.scope?.contextAudience || 'owner'}；按单条事件`, `Workspace × ${view?.scope?.contextAudience || 'owner'}; applied per event`),
        sourceName: L('E 纪念日 · datesSummary / dates.view', 'E anniversaries · datesSummary / dates.view'),
        description: L('静默是事件级布尔：silent=true 的纪念日不产生提醒（不进入 G 日期提醒）；不是时间窗。隐藏事件标题在本页不读取。', 'Quiet is a per-event boolean: an anniversary with silent=true produces no reminder (it is not offered to G date reminders); it is not a time window. Hidden event titles are not read on this page.'),
        scope: L(`工作区 × ${view?.scope?.contextAudience || 'owner'}；按单条事件生效${view?.scope?.workspaceId || ctx.diaryScope?.workspaceId ? ` · 工作区 #${Sh51QuietShort(view?.scope?.workspaceId || ctx.diaryScope?.workspaceId)}` : ''}`, `Workspace × ${view?.scope?.contextAudience || 'owner'}; applied per event${view?.scope?.workspaceId || ctx.diaryScope?.workspaceId ? ` · workspace #${Sh51QuietShort(view?.scope?.workspaceId || ctx.diaryScope?.workspaceId)}` : ''}`),
        timeZone, badge, statusLines,
        nextLines: [Sh51QuietNextFallback(lang)],
        issues, readTone, stateKnown,
        readAtText: Sh51QuietReadMeta(lang, data, { serverAt: view?.generatedAtUtcMs, snapshot: true, rpc: viewEntry && viewEntry.status === 'ok' ? [{ label: 'dates.view', at: viewEntry.at }] : [] }),
      };
    }

    function Sh51QuietCardD({ lang, data, extra, ctx }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const summary = data?.dayPlanSummary; const summaryOk = summary?.ok === true;
      let entry = null; let view = null; const issues = []; const statusLines = [];
      let loading = false; let readTone = 'unread'; let stateKnown = false; let badge;
      const workspaceId = ctx.contextWorkspaceId;
      const ownerId = ctx.habitOwnerId || 'owner';
      if (workspaceId && ctx.canCall) {
        entry = Sh51QuietCallEntry(extra, 'habit.view');
        if (entry.status === 'loading') loading = true;
        else if (entry.status === 'ok') view = entry.data;
        else if (entry.status === 'failed') { const text = Sh51QuietCallError('habit.view', entry, lang); if (text) issues.push({ tone: 'error', text }); }
        else issues.push({ tone: 'warn', text: L('未读取 habit.view（未发起）；单日例外不推断。', 'habit.view not read (not launched); single-day exceptions are not inferred.') });
      } else {
        issues.push({ tone: 'warn', text: L('未读取 habit.view：没有可信的工作区或只读调用不可用；不推断为没有例外。', 'habit.view not read: no trusted workspace or read-only call unavailable; this is not treated as having no exceptions.') });
      }
      if (summary && summary.ok === false && view) {
        const text = Sh51QuietSnapshotError('dayPlanSummary', summary, lang, true); if (text) issues.push({ tone: 'warn', text });
      }
      const summaryLine = summaryOk
        ? L(`D 计划摘要：计划 ${summary.planCount ?? '—'}（进行中 ${summary.activePlanCount ?? '—'} · 暂停 ${summary.pausedPlanCount ?? '—'}）· 待确认提案 ${summary.draftProposalCount ?? '—'} · 兴趣 ${summary.interestCount ?? '—'}（来源返回）`, `D day-plan summary: ${summary.planCount ?? '—'} plans (${summary.activePlanCount ?? '—'} active · ${summary.pausedPlanCount ?? '—'} paused) · ${summary.draftProposalCount ?? '—'} pending proposals · ${summary.interestCount ?? '—'} interests (from source)`)
        : '';
      let timeZone = L('未提供', 'Not provided');
      let dayCounts = null;
      if (view) {
        const listsKnown = Array.isArray(view.habits) && Array.isArray(view.exceptions);
        if (!listsKnown) {
          stateKnown = false; readTone = 'partial';
          badge = { label: L('未知', 'Unknown'), tone: 'warn', icon: 'alert' };
          if (summaryLine) statusLines.push(summaryLine);
          statusLines.push(L('习惯/例外列表未返回（habits/exceptions 非数组）：单日例外状态未知；不当作没有例外/关闭。', 'Habit/exception lists not returned (habits/exceptions are not arrays): single-day exception state is unknown; this is not treated as none/off.'));
          issues.push({ tone: 'warn', text: L('habit.view 返回的习惯/例外列表不完整；单日例外不当作 0。', 'habit.view returned incomplete habit/exception lists; single-day exceptions are not treated as 0.') });
        } else {
          stateKnown = true; readTone = 'ok';
          const habits = view.habits;
          const exceptions = view.exceptions;
          const confirmed = exceptions.filter((item) => item && item.status === 'confirmed');
          const pending = exceptions.filter((item) => item && item.status === 'pending-owner');
          const cancelled = exceptions.filter((item) => item && item.status === 'cancelled');
          const leave = confirmed.filter((item) => item.kind === 'leave');
          const skip = confirmed.filter((item) => item.kind === 'skip');
          const override = confirmed.filter((item) => item.kind === 'override');
          const activeHabits = habits.filter((item) => item && item.status === 'active');
          const pausedHabits = habits.filter((item) => item && item.status === 'paused');
          dayCounts = { confirmed: confirmed.length, leave: leave.length, skip: skip.length, override: override.length, pending: pending.length, quiet: leave.length + skip.length };
          badge = leave.length + skip.length > 0
            ? { label: L(`策略已配置 · 休假/跳过 ${leave.length + skip.length} 条`, `Policy configured · leave/skip ${leave.length + skip.length}`), tone: 'brand', icon: 'sun' }
            : override.length > 0
              ? { label: L(`策略已配置 · 覆盖 ${override.length} 条`, `Policy configured · overrides: ${override.length}`), tone: 'outline', icon: 'sun' }
              : { label: L('无已确认例外', 'No confirmed exceptions'), tone: 'outline', icon: 'sun' };
          if (summaryLine) statusLines.push(summaryLine);
          statusLines.push(L(`已确认单日例外：${confirmed.length} 条（休假 ${leave.length} · 跳过 ${skip.length} · 覆盖 ${override.length}）`, `Confirmed single-day exceptions: ${confirmed.length} (leave ${leave.length} · skip ${skip.length} · override ${override.length})`));
          if (pending.length || cancelled.length) statusLines.push(L(`待确认例外：${pending.length} 条；已取消：${cancelled.length} 条`, `Pending exceptions: ${pending.length}; cancelled: ${cancelled.length}`));
          statusLines.push(L(`长期习惯（来源返回）：启用 ${activeHabits.length} 条${pausedHabits.length ? `；暂停 ${pausedHabits.length} 条` : ''}`, `Long-term habits (from source): ${activeHabits.length} enabled${pausedHabits.length ? `; ${pausedHabits.length} paused` : ''}`));
          const withDates = confirmed.filter((item) => typeof item.date === 'string' && item.date).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
          if (withDates.length) {
            const shown = withDates.slice(0, 4).map((item) => `${item.date} · ${Sh51QuietKindLabel(item.kind, lang)} · ${item.timeZone || L('时区未提供', 'time zone not provided')}`);
            statusLines.push(L(`已记录的例外日期（来源返回）：${shown.join('；')}${withDates.length > 4 ? `；等共 ${withDates.length} 条` : ''}`, `Recorded exception dates (from source): ${shown.join('; ')}${withDates.length > 4 ? `; ${withDates.length} in total` : ''}`));
          }
          const zones = [...new Set(confirmed.map((item) => item.timeZone).filter((value) => typeof value === 'string' && value))];
          if (zones.length) timeZone = zones.join(' / ');
        }
      } else if (loading) {
        readTone = 'loading'; badge = { label: L('读取中…', 'Reading…'), tone: 'outline', icon: 'clock' };
        if (summaryLine) statusLines.push(summaryLine);
        statusLines.push(L('单日例外与习惯：读取中…', 'Single-day exceptions and habits: reading…'));
      } else if (summaryOk) {
        readTone = 'partial'; stateKnown = false;
        badge = { label: L('未知', 'Unknown'), tone: 'warn', icon: 'alert' };
        statusLines.push(summaryLine);
        statusLines.push(L('单日例外与习惯：未知（未读取 habit.view）；不当作没有例外。', 'Single-day exceptions and habits: unknown (habit.view not read); this is not treated as having no exceptions.'));
        issues.push({ tone: 'warn', text: L('单日例外未读取：没有 habit.view 结果；不当作 0。', 'Single-day exceptions not read: no habit.view result; this is not treated as 0.') });
      } else {
        const failed = entry && entry.status === 'failed';
        readTone = failed ? 'failed' : 'unread';
        badge = failed ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' } : { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        statusLines.push(L('单日例外：未读取（不推断为没有例外/关闭）。', 'Single-day exceptions: not read (not treated as none/off).'));
      }
      const ownerText = ownerId === 'owner' ? L('负责人（owner）', 'Owner (owner)') : L(`个体 #${Sh51QuietShort(ownerId)}`, `individual #${Sh51QuietShort(ownerId)}`);
      const group = dayCounts ? (dayCounts.quiet > 0 ? 'active' : 'inactive') : 'unknown';
      const headline = group === 'active'
        ? L(`策略已配置：已确认休假/跳过 ${dayCounts.quiet} 条（休假 ${dayCounts.leave} · 跳过 ${dayCounts.skip}）${dayCounts.override > 0 ? `；另有覆盖 ${dayCounts.override} 条` : ''}`, `Policy configured: confirmed leave/skip ${dayCounts.quiet} (leave ${dayCounts.leave} · skip ${dayCounts.skip})${dayCounts.override > 0 ? `; plus ${dayCounts.override} override(s)` : ''}`)
        : group === 'inactive'
          ? L(`策略未配置休假/跳过${dayCounts.override > 0 ? `；覆盖 ${dayCounts.override} 条` : ''}${dayCounts.pending > 0 ? `；待确认 ${dayCounts.pending} 条` : ''}`, `No leave/skip configured${dayCounts.override > 0 ? `; ${dayCounts.override} override(s)` : ''}${dayCounts.pending > 0 ? `; ${dayCounts.pending} pending` : ''}`)
          : readTone === 'loading' ? L('单日例外：读取中…', 'Single-day exceptions: reading…') : L('单日例外：未知', 'Single-day exceptions: unknown');
      return {
        id: 'days', module: 'D', accent: '#d47a45', icon: 'sun', legacyId: 'days',
        group,
        ...Sh51QuietCurrentUnknown(lang, 'D: habit.view.exceptions 只返回例外日期、类型与时段；来源没有“今天/当前是否命中例外”的字段，不推算例外日期是否为今天', 'D: habit.view.exceptions returns only exception dates, kinds and windows; there is no “today/current exception hit” field, so whether an exception applies today is not derived'),
        title: L('小日子 · 单日休假 / 跳过', 'Small days · single-day leave / skip'),
        headline,
        impact: L('单日例外只让对应习惯在指定日期不生效或替换时段；不改 A 作息，也不影响其他习惯或日期。', 'Single-day exceptions only disable the matching habit or replace its window on the specified date; they do not change A routine or affect other habits or dates.'),
        sourceShort: L('D 小日子', 'D small days'),
        scopeShort: L('工作区 × 负责人（owner）', 'Workspace × owner'),
        sourceName: L('D 小日子 · dayPlanSummary / habit.view', 'D small days · dayPlanSummary / habit.view'),
        description: L('休假/跳过让对应习惯当天不生效，覆盖则替换时段；都只是单日例外，不改 A 作息。来源只返回例外日期，不返回切换时刻。', 'Leave/skip disable the matching habit for that day, and override replaces its window; all are single-day exceptions and never change A routine. The source returns exception dates but no switch time.'),
        scope: L(`工作区${workspaceId ? ` #${Sh51QuietShort(workspaceId)}` : ''} × ${ownerText}；单日例外不改 A 作息`, `Workspace${workspaceId ? ` #${Sh51QuietShort(workspaceId)}` : ''} × ${ownerText}; single-day exceptions do not change A routine`),
        timeZone, badge, statusLines,
        nextLines: [Sh51QuietNextFallback(lang)],
        issues, readTone, stateKnown,
        readAtText: Sh51QuietReadMeta(lang, data, { snapshot: summaryOk, rpc: entry && entry.status === 'ok' ? [{ label: 'habit.view', at: entry.at }] : [] }),
      };
    }

    function Sh51QuietCardLife({ lang, data, extra, ctx }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const snapshot = data?.autonomousLife;
      let life = snapshot?.ok === true ? snapshot : null;
      let entry = null; const issues = []; const statusLines = []; const nextLines = [];
      let loading = false; let readTone = 'unread'; let stateKnown = false; let badge;
      if (!life) {
        if (ctx.canCall && ctx.diaryScope) {
          entry = Sh51QuietCallEntry(extra, 'life.view');
          if (entry.status === 'loading') loading = true;
          else if (entry.status === 'ok') {
            life = entry.data;
            issues.push(...[Sh51QuietSnapshotError('autonomousLife', snapshot, lang, true)].filter(Boolean).map((text) => ({ tone: 'warn', text })));
          } else if (entry.status === 'failed') { const text = Sh51QuietCallError('life.view', entry, lang); if (text) issues.push({ tone: 'error', text }); }
          else issues.push({ tone: 'warn', text: L('未读取 life.view（未发起）；不推断为关闭。', 'life.view not read (not launched); this is not treated as off.') });
        } else {
          const code = snapshot && snapshot.ok === false ? snapshot.code : '';
          issues.push({ tone: 'warn', text: L(`未读取自主生活：没有可信的工作区/会话作用域${code ? `（autonomousLife: ${code}）` : ''}；不推断为关闭。`, `Autonomous life not read: no trusted workspace/session scope${code ? ` (autonomousLife: ${code})` : ''}; this is not treated as off.`) });
        }
      }
      if (loading) {
        readTone = 'loading'; badge = { label: L('读取中…', 'Reading…'), tone: 'outline', icon: 'clock' };
        statusLines.push(L('正在读取自主生活状态…', 'Reading autonomous life state…'));
        nextLines.push(Sh51QuietNextFallback(lang));
      } else if (!life) {
        const failed = entry && entry.status === 'failed';
        readTone = failed ? 'failed' : 'unread';
        badge = failed ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' } : { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        statusLines.push(L('life 睡眠时段行为：未读取（不推断为关闭）。', 'life sleep-window behaviour: not read (not treated as off).'));
        nextLines.push(Sh51QuietNextFallback(lang));
      } else {
        const policy = life.policy && typeof life.policy === 'object' ? life.policy : null;
        const phase = life.phase;
        const during = policy?.sleep?.during;
        let known = Boolean(phase);
        if (life.ownerRequired) known = false;
        else if (policy && typeof during === 'string') known = true;
        else if (life.configured === false && (phase === 'off' || phase === 'paused' || phase === 'needs-attention')) known = true;
        else known = false;
        stateKnown = known; readTone = known ? 'ok' : 'partial';
        if (life.ownerRequired) badge = { label: L('归属不一致', 'Owner mismatch'), tone: 'warn', icon: 'alert' };
        else if (phase === 'active' && policy && during === 'stop') badge = { label: L('策略已启用 · 停止活动', 'Policy enabled · stop activity'), tone: 'brand', icon: 'moon' };
        else if (phase === 'active' && policy && during === 'low-frequency') badge = { label: L('策略已启用 · 低频活动', 'Policy enabled · low-frequency'), tone: 'brand', icon: 'moon' };
        else if (phase === 'active') badge = { label: L('睡眠行为未读取', 'Sleep mode: not read'), tone: 'warn', icon: 'alert' };
        else if (phase === 'off') badge = { label: life.configured === false ? L('未配置', 'Not configured') : L('未启用', 'Not enabled'), tone: 'outline', icon: 'clock' };
        else badge = Sh51QuietPhaseBadge(phase, lang);
        statusLines.push(L(`阶段：${Sh51QuietPhaseLabel(phase, lang)}；已配置：${life.configured === true ? '是' : life.configured === false ? '否' : '未读取'}`, `Phase: ${Sh51QuietPhaseLabel(phase, lang)}; configured: ${life.configured === true ? 'yes' : life.configured === false ? 'no' : 'not read'}`));
        if (life.ownerRequired) {
          statusLines.push(L(`当前作用域与 life 策略归属不一致（${life.ownerBlockReason || 'owner-required'}）；策略未读取（不推断为关闭）。`, `This scope does not match the life policy owner (${life.ownerBlockReason || 'owner-required'}); the policy was not read (not treated as off).`));
          issues.push({ tone: 'warn', text: L(`life 策略归属冲突：${life.ownerBlockReason || 'owner-required'}`, `life policy owner conflict: ${life.ownerBlockReason || 'owner-required'}`) });
        }
        if (policy) {
          statusLines.push(L(`睡眠时段行为：${Sh51QuietSleepDuringLabel(during, lang)}`, `Sleep-window behaviour: ${Sh51QuietSleepDuringLabel(during, lang)}`));
          if (policy.sleep && Number.isFinite(policy.sleep.minIntervalMs)) statusLines.push(L(`睡眠低频最小间隔：${Sh51QuietDuration(policy.sleep.minIntervalMs, lang)}（policy.sleep.minIntervalMs）`, `Minimum low-frequency interval during sleep: ${Sh51QuietDuration(policy.sleep.minIntervalMs, lang)} (policy.sleep.minIntervalMs)`));
          const fallbackSleep = policy.schedule?.sleepAt || policy.schedule?.wakeAt
            ? L(`策略内回退时段 ${Sh51QuietSleepWindowText(policy.schedule?.sleepAt, policy.schedule?.wakeAt, lang)}（policy.schedule）`, `policy fallback window ${Sh51QuietSleepWindowText(policy.schedule?.sleepAt, policy.schedule?.wakeAt, lang)} (policy.schedule)`)
            : '';
          statusLines.push(L(`睡眠窗：沿用当前 A 作息（lifeSleepAt 优先当前 routine${fallbackSleep ? `；${fallbackSleep}` : ''}）；不是 life 自己的独立时间窗。`, `Sleep window: follows the current A routine (lifeSleepAt prefers the current routine${fallbackSleep ? `; ${fallbackSleep}` : ''}); it is not a separate life window.`));
          if (typeof policy.mode === 'string') statusLines.push(L(`策略模式：${policy.mode}（来源返回）`, `Policy mode: ${policy.mode} (from source)`));
        } else if (life.ownerRequired) {
          // explained above
        } else if (life.configured === false) {
          statusLines.push(L('当前作用域没有适用的生命策略（configured=false, policy=null）；不推断为关闭。', 'No applicable life policy in this scope (configured=false, policy=null); this is not treated as off.'));
        } else {
          statusLines.push(L('生命策略未读取（policy=null）；不推断为关闭。', 'Life policy not read (policy=null); this is not treated as off.'));
          issues.push({ tone: 'warn', text: L('life 策略未读取（policy=null）；不推断为关闭。', 'life policy not read (policy=null); this is not treated as off.') });
        }
        const opportunity = life.nextOpportunity;
        if (opportunity && opportunity.known === false) statusLines.push(L('下一次活动：来源 nextOpportunity.known=false（未提供，不推算）', 'Next activity: source nextOpportunity.known=false (not provided; not derived)'));
        nextLines.push(Sh51QuietNextFallback(lang));
      }
      const policy = life?.policy && typeof life.policy === 'object' ? life.policy : null;
      const lifePhase = life?.phase;
      const lifeDuring = policy?.sleep?.during;
      const group = stateKnown ? (lifePhase === 'active' && typeof lifeDuring === 'string' ? 'active' : 'inactive') : 'unknown';
      let headline;
      if (group === 'active') {
        const interval = lifeDuring === 'low-frequency' && Number.isFinite(policy?.sleep?.minIntervalMs) ? `；最小间隔 ${Sh51QuietDuration(policy.sleep.minIntervalMs, lang)}` : '';
        headline = L(`策略已启用：睡眠时段内${Sh51QuietSleepDuringLabel(lifeDuring, lang)}${interval}`, `Policy enabled: ${Sh51QuietSleepDuringLabel(lifeDuring, lang)} during the sleep window${lifeDuring === 'low-frequency' && Number.isFinite(policy?.sleep?.minIntervalMs) ? `; minimum interval ${Sh51QuietDuration(policy.sleep.minIntervalMs, lang)}` : ''}`);
      } else if (group === 'inactive') {
        if (life?.configured === false) headline = L('当前作用域未配置 life 策略', 'No life policy configured in this scope');
        else headline = L(`策略未启用（阶段：${Sh51QuietPhaseLabel(lifePhase, lang)}）；睡眠时段行为未运行`, `Policy not enabled (phase: ${Sh51QuietPhaseLabel(lifePhase, lang)}); sleep-window behaviour is not running`);
      } else if (life?.ownerRequired) headline = L('归属不一致；life 策略未读取', 'Owner mismatch; the life policy was not read');
      else headline = readTone === 'loading' ? L('life 睡眠时段行为：读取中…', 'life sleep-window behaviour: reading…') : L('life 睡眠时段行为：未读取', 'life sleep-window behaviour: not read');
      const scopeBits = ctx.diaryScope
        ? L(`工作区 #${Sh51QuietShort(ctx.diaryScope.workspaceId)} × 会话 #${Sh51QuietShort(ctx.diaryScope.sessionId)} × 受众 ${policy?.contextAudience || 'owner'}`, `workspace #${Sh51QuietShort(ctx.diaryScope.workspaceId)} × session #${Sh51QuietShort(ctx.diaryScope.sessionId)} × audience ${policy?.contextAudience || 'owner'}`)
        : L('当前没有可信的会话作用域', 'no trusted session scope right now');
      return {
        id: 'life', module: 'life', accent: '#d77e48', icon: 'coffee', legacyId: 'life',
        group,
        ...Sh51QuietCurrentUnknown(lang, 'life: life.view 返回 policy/phase/nextOpportunity（known=false）；不返回“当前是否处于睡眠窗/当前命中”字段；A 作息与时间窗不用于推算', 'life: life.view returns policy/phase/nextOpportunity (known=false) but no “currently in the sleep window/current hit” field; the A routine and time windows are not used to derive it'),
        title: L('自主生活 · 睡眠时段行为', 'Autonomous life · sleep-window behaviour'),
        headline,
        impact: L('在 A 作息睡眠窗内停止所有自动活动或只做低频内部活动；沿用 A 作息窗口（不是 life 独立时间窗）；不影响用户发言或授权。', 'Inside the A routine sleep window, it stops all automatic activity or only performs low-frequency internal activity; it uses the A routine window (not a separate life window) and does not affect user messages or authorization.'),
        sourceShort: L('life 自主生活', 'life autonomous life'),
        scopeShort: ctx.diaryScope
          ? L(`工作区 × 会话 × 受众 ${policy?.contextAudience || 'owner'}（单槽策略）`, `Workspace × session × audience ${policy?.contextAudience || 'owner'} (single-slot policy)`)
          : L('当前没有可信的会话作用域', 'No trusted session scope right now'),
        sourceName: L('life 自主生活 · autonomousLife / life.view', 'life autonomous life · autonomousLife / life.view'),
        description: L('life 在 A 作息睡眠窗内：停止所有自动活动，或只做低频内部活动（仍由 A 心跳机会触发）。睡眠窗沿用 A 作息；本页只读，不推算下一次活动。', 'Inside the A routine sleep window, life either stops all automatic activity or only performs low-frequency internal activity (still triggered by A heartbeat opportunities). The sleep window follows A routine; this page is read-only and does not derive the next activity.'),
        scope: L(`${scopeBits}（单槽策略；目标写在策略内）`, `${scopeBits} (single-slot policy; target stored in the policy)`),
        timeZone: policy?.timeZone || policy?.schedule?.timeZone || L('未提供', 'Not provided'),
        badge, statusLines, nextLines, issues, readTone, stateKnown,
        readAtText: Sh51QuietReadMeta(lang, data, { snapshot: !entry, rpc: entry && entry.status === 'ok' ? [{ label: 'life.view', at: entry.at }] : [] }),
      };
    }

    function Sh51QuietCardAutonomy({ lang, data, extra, ctx }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const snapshot = data?.autonomy;
      let aut = snapshot?.ok === true ? snapshot : null;
      let entry = null; const issues = []; const statusLines = []; const nextLines = [];
      let loading = false; let readTone = 'unread'; let stateKnown = false; let badge;
      if (!aut) {
        if (ctx.canCall) {
          entry = Sh51QuietCallEntry(extra, 'autonomy.view');
          if (entry.status === 'loading') loading = true;
          else if (entry.status === 'ok') {
            aut = entry.data;
            issues.push(...[Sh51QuietSnapshotError('autonomy', snapshot, lang, true)].filter(Boolean).map((text) => ({ tone: 'warn', text })));
          } else if (entry.status === 'failed') { const text = Sh51QuietCallError('autonomy.view', entry, lang); if (text) issues.push({ tone: 'error', text }); }
          else issues.push({ tone: 'warn', text: L('未读取 autonomy.view（未发起）；不推断为关闭。', 'autonomy.view not read (not launched); this is not treated as off.') });
        } else {
          const code = snapshot && snapshot.ok === false ? snapshot.code : '';
          issues.push({ tone: 'warn', text: L(`未读取 autonomy：只读调用不可用${code ? `（autonomy: ${code}）` : ''}；不推断为关闭。`, `autonomy not read: read-only call unavailable${code ? ` (autonomy: ${code})` : ''}; this is not treated as off.`) });
        }
      }
      if (loading) {
        readTone = 'loading'; badge = { label: L('读取中…', 'Reading…'), tone: 'outline', icon: 'clock' };
        statusLines.push(L('正在读取自主行为状态…', 'Reading autonomy state…'));
        nextLines.push(Sh51QuietNextFallback(lang));
      } else if (!aut) {
        const failed = entry && entry.status === 'failed';
        readTone = failed ? 'failed' : 'unread';
        badge = failed ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' } : { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        statusLines.push(L('自主行为休息：未读取（不推断为关闭）。', 'Autonomy rest: not read (not treated as off).'));
        nextLines.push(Sh51QuietNextFallback(lang));
      } else {
        const phase = aut.phase; const policy = aut.policy && typeof aut.policy === 'object' ? aut.policy : null;
        stateKnown = typeof phase === 'string';
        readTone = stateKnown ? 'ok' : 'partial';
        badge = Sh51QuietPhaseBadge(phase, lang);
        statusLines.push(L(`阶段：${Sh51QuietPhaseLabel(phase, lang)}${aut.reason ? `（${aut.reason}）` : ''}`, `Phase: ${Sh51QuietPhaseLabel(phase, lang)}${aut.reason ? ` (${aut.reason})` : ''}`));
        if (aut.authorization && typeof aut.authorization === 'object') statusLines.push(L(`授权状态：${Sh51QuietText(aut.authorization.status) || '未提供'}（authorization.status）`, `Authorization status: ${Sh51QuietText(aut.authorization.status) || 'not provided'} (authorization.status)`));
        const restRemaining = Number.isFinite(aut.restUntilUtcMs) && aut.restUntilUtcMs > 0;
        if (phase === 'resting') {
          if (restRemaining) statusLines.push(L(`休息：进行中，至 ${Sh51QuietMoment(aut.restUntilUtcMs, lang, policy?.routine?.timeZone)}（来源 phase=resting；restUntilUtcMs）`, `Rest: in progress until ${Sh51QuietMoment(aut.restUntilUtcMs, lang, policy?.routine?.timeZone)} (source phase=resting; restUntilUtcMs)`));
          else statusLines.push(L('休息：进行中（来源 phase=resting；结束时间未返回）', 'Rest: in progress (source phase=resting; end time not returned)'));
        } else if (restRemaining) {
          statusLines.push(L(`休息：未进行（来源 phase=${Sh51QuietText(phase) || '未提供'}；restUntilUtcMs 仍有剩余至 ${Sh51QuietMoment(aut.restUntilUtcMs, lang, policy?.routine?.timeZone)}；不视为正在休息）`, `Rest: not in progress (source phase=${Sh51QuietText(phase) || 'not provided'}; restUntilUtcMs still has time remaining until ${Sh51QuietMoment(aut.restUntilUtcMs, lang, policy?.routine?.timeZone)}; not treated as resting)`));
        } else if (aut.restUntilUtcMs === 0) statusLines.push(L('休息：当前无（来源 restUntilUtcMs=0）', 'Rest: none right now (source restUntilUtcMs=0)'));
        else statusLines.push(L('休息：未读取（来源未返回 restUntilUtcMs）', 'Rest: not read (source did not return restUntilUtcMs)'));
        if (policy) {
          const actions = Array.isArray(policy.allowedActions) ? policy.allowedActions : null;
          statusLines.push(actions
            ? L(`允许动作（来源）：${actions.join(' / ')}；包含 rest：${actions.includes('rest') ? '是' : '否'}`, `Allowed actions (source): ${actions.join(' / ')}; includes rest: ${actions.includes('rest') ? 'yes' : 'no'}`)
            : L('允许动作：来源未返回；包含 rest：未读取', 'Allowed actions: not returned by source; includes rest: not read'));
        } else {
          statusLines.push(L('策略未读取（policy=null）；不推断为关闭。', 'Policy not read (policy=null); this is not treated as off.'));
        }
        if (restRemaining && phase === 'resting') nextLines.push(L(`休息结束（来源返回）：${Sh51QuietMoment(aut.restUntilUtcMs, lang, policy?.routine?.timeZone)}`, `Rest ends (source): ${Sh51QuietMoment(aut.restUntilUtcMs, lang, policy?.routine?.timeZone)}`));
        if (Number.isFinite(aut.nextDueAtUtcMs)) nextLines.push(L(`下一次到点（来源返回）：${Sh51QuietMoment(aut.nextDueAtUtcMs, lang, policy?.routine?.timeZone)}`, `Next due (source): ${Sh51QuietMoment(aut.nextDueAtUtcMs, lang, policy?.routine?.timeZone)}`));
        if (!nextLines.length) nextLines.push(Sh51QuietNextFallback(lang));
      }
      const policy = aut?.policy && typeof aut.policy === 'object' ? aut.policy : null;
      const restHasTime = Boolean(aut && Number.isFinite(aut.restUntilUtcMs) && aut.restUntilUtcMs > 0);
      const restMoment = restHasTime ? Sh51QuietMoment(aut.restUntilUtcMs, lang, policy?.routine?.timeZone) : '';
      const restingNow = Boolean(stateKnown && aut && aut.phase === 'resting');
      const group = stateKnown ? (restingNow ? 'active' : 'inactive') : 'unknown';
      const headline = group === 'active'
        ? (restHasTime
          ? L(`休息中，至 ${restMoment}`, `Resting until ${restMoment}`)
          : L('休息中（结束时间未读取）', 'Resting (end time not read)'))
        : group === 'inactive'
          ? (aut.phase === 'active' ? L('当前未休息（自主行为阶段：已启用）', 'Not resting right now (autonomy phase: enabled)') : L(`阶段：${Sh51QuietPhaseLabel(aut.phase, lang)}；当前无休息`, `Phase: ${Sh51QuietPhaseLabel(aut.phase, lang)}; no rest right now`))
          : readTone === 'loading' ? L('休息状态：读取中…', 'Rest state: reading…') : L('休息状态：未读取', 'Rest state: not read');
      if (group === 'active') badge = { label: L('当前休息中', 'Resting right now'), tone: 'brand', icon: 'moon' };
      else if (group === 'inactive' && aut?.phase === 'active') badge = { label: L('未休息', 'Not resting'), tone: 'outline', icon: 'clock' };
      else if (group === 'unknown' && !loading) badge = readTone === 'unread' ? { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' } : (readTone === 'failed' ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' } : { label: L('未知', 'Unknown'), tone: 'warn', icon: 'alert' });
      let currentModel;
      if (!aut || typeof aut.phase !== 'string') {
        currentModel = Sh51QuietCurrentUnknown(lang, 'autonomy: 来源未返回 phase（或不是字符串）；不推断当前是否休息', 'autonomy: the source did not return phase (or it is not a string); current rest is not derived');
      } else if (aut.phase === 'resting') {
        currentModel = Sh51QuietCurrentModel(
          lang, 'yes',
          `当前静默（phase=resting${restHasTime ? `，至 ${restMoment}` : ''}）`,
          `Quiet right now (phase=resting${restHasTime ? `, until ${restMoment}` : ''})`,
          `autonomy: autonomy.view.phase='resting'${restHasTime ? `；restUntilUtcMs=${aut.restUntilUtcMs}` : ''}（来源明确返回当前休息状态）`,
          `autonomy: autonomy.view.phase='resting'${restHasTime ? `; restUntilUtcMs=${aut.restUntilUtcMs}` : ''} (current rest explicitly returned by the source)`,
        );
      } else {
        currentModel = Sh51QuietCurrentModel(
          lang, 'no',
          `当前不静默（phase=${aut.phase}）`, `Not quiet right now (phase=${aut.phase})`,
          `autonomy: autonomy.view.phase='${aut.phase}'（非 resting，来源明确返回）${restHasTime ? '；restUntilUtcMs 虽有余量但当前 phase 非 resting，不视为休息中' : ''}`,
          `autonomy: autonomy.view.phase='${aut.phase}' (not resting; explicitly returned by the source)${restHasTime ? '; restUntilUtcMs has time left but phase is not resting, so it is not treated as resting now' : ''}`,
        );
      }
      return {
        id: 'autonomy', module: 'autonomy', accent: '#0f8f8a', icon: 'activity', legacyId: 'autonomy',
        group,
        ...currentModel,
        title: L('自主行为 · 休息（30 分钟）', 'Autonomy · rest (30 minutes)'),
        headline,
        impact: L('休息是手动运行状态（30 分钟、可提前结束），不是时间窗；暂停/休息不撤销授权；不影响 life 自主生活。', 'Rest is a manual runtime state (30 minutes, endable early), not a time window; pausing/resting does not revoke authorization and does not affect life.'),
        sourceShort: L('autonomy 自主行为', 'autonomy'),
        scopeShort: L('安装级单槽；目标写在策略内', 'Installation-level single slot; target stored in the policy'),
        sourceName: L('autonomy 自主行为 · autonomy / autonomy.view', 'autonomy · autonomy / autonomy.view'),
        description: L('休息 30 分钟/提前结束休息是手动运行状态，不是时间窗；暂停不等于撤销授权。与 life 自主生活是两套，本页只读，不调用 rest/endRest。', 'Resting for 30 minutes / ending rest early is a manual runtime state, not a time window; a pause does not revoke authorization. This is separate from life; this page is read-only and never calls rest/endRest.'),
        scope: policy
          ? L(`安装级单槽；策略目标：工作区 #${Sh51QuietShort(policy.workspaceId)} × 会话 #${Sh51QuietShort(policy.sessionId)} × 受众 ${policy.audience || '未提供'}`, `Installation-level single slot; policy target: workspace #${Sh51QuietShort(policy.workspaceId)} × session #${Sh51QuietShort(policy.sessionId)} × audience ${policy.audience || 'not provided'}`)
          : L('安装级单槽；当前策略目标未读取', 'Installation-level single slot; current policy target not read'),
        timeZone: policy?.routine?.timeZone || L('未提供', 'Not provided'),
        badge, statusLines, nextLines, issues, readTone, stateKnown,
        readAtText: Sh51QuietReadMeta(lang, data, { serverAt: aut?.observedAtUtcMs, snapshot: !entry, rpc: entry && entry.status === 'ok' ? [{ label: 'autonomy.view', at: entry.at }] : [] }),
      };
    }

    function Sh51QuietCardConsole({ lang, data, extra, ctx }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const target = ctx.target;
      const issues = []; const statusLines = []; const nextLines = [];
      let auth = null; let control = null; let authEntry = null; let controlEntry = null; let loading = false;
      let readTone = 'unread'; let stateKnown = false; let badge;
      let group = 'unknown'; let headline;
      if (!target) {
        readTone = 'unread'; stateKnown = false;
        badge = { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        issues.push({ tone: 'warn', text: L('未读取：没有可靠的当前查看对象；不推断为未暂停。请先在总览选择有效的查看对象。', 'Not read: no reliable current view target; this is not treated as unpaused. Select a valid view in Overview first.') });
        statusLines.push(L('控制暂停与授权暂停层：未读取（没有可靠查看对象）。', 'Control pause and authorization pause layers: not read (no reliable view target).'));
        nextLines.push(Sh51QuietNextFallback(lang));
        group = 'unknown';
        headline = L('暂停状态：未读取（没有可靠查看对象）', 'Pause state: not read (no reliable view target)');
      } else {
        const authPlanned = Boolean(ctx.canCall);
        const controlPlanned = Boolean(ctx.canCall && ctx.controlSessionKnown && target.viewId);
        if (authPlanned) {
          authEntry = Sh51QuietCallEntry(extra, 'authorization.view');
          if (authEntry.status === 'loading') loading = true;
          else if (authEntry.status === 'ok') auth = authEntry.data;
          else if (authEntry.status === 'failed') { const text = Sh51QuietCallError('authorization.view', authEntry, lang); if (text) issues.push({ tone: 'error', text }); }
          else issues.push({ tone: 'warn', text: L('未读取 authorization.view（未发起）；不推断为未暂停。', 'authorization.view not read (not launched); this is not treated as unpaused.') });
        } else {
          issues.push({ tone: 'warn', text: L('未读取 authorization.view：只读调用不可用；不推断为未暂停。', 'authorization.view not read: read-only call unavailable; this is not treated as unpaused.') });
        }
        if (controlPlanned) {
          controlEntry = Sh51QuietCallEntry(extra, 'control.status');
          if (controlEntry.status === 'loading') loading = true;
          else if (controlEntry.status === 'ok') control = controlEntry.data;
          else if (controlEntry.status === 'failed') { const text = Sh51QuietCallError('control.status', controlEntry, lang); if (text) issues.push({ tone: 'error', text }); }
          else issues.push({ tone: 'warn', text: L('未读取 control.status（未发起）；control 暂停未读取。', 'control.status not read (not launched); control pause is not read.') });
        } else if (ctx.canCall && !ctx.controlSessionKnown) {
          issues.push({ tone: 'warn', text: L('control 暂停未读取：当前查看对象没有会话（control.status 需要带会话的查看对象）；不推断为未暂停。', 'control pause not read: the current view has no session (control.status requires a view with a session); this is not treated as unpaused.') });
        } else if (!ctx.canCall) {
          issues.push({ tone: 'warn', text: L('control 暂停未读取：只读调用不可用；不推断为未暂停。', 'control pause not read: read-only call unavailable; this is not treated as unpaused.') });
        }
        let pausedByControl = 0; let lastPauseResumable = false; let controlKnown = false;
        if (control) {
          const activitiesKnown = Array.isArray(control.activities);
          if (activitiesKnown) {
            controlKnown = true;
            const activities = control.activities;
            const pausable = activities.filter((item) => item && item.pausable === true);
            const paused = activities.filter((item) => item && item.alreadyPaused === true);
            pausedByControl = paused.length;
            const labels = paused.map((item) => lang === 'zh' ? (item.label || item.id || '—') : (item.labelEn || item.label || item.id || '—'));
            statusLines.push(L(`control 暂停（当前查看对象）：可暂停项 ${pausable.length}；来源标记已暂停 ${paused.length}`, `control pause (current view): ${pausable.length} pausable; ${paused.length} marked paused by the source`));
            if (labels.length) statusLines.push(L(`已暂停项：${labels.join('，')}`, `Paused items: ${labels.join(', ')}`));
          } else {
            statusLines.push(L('control 活动列表未返回（activities 非数组）：暂停项未知；不当作 0/未暂停。', 'control activity list not returned (activities is not an array): pause items are unknown; this is not treated as 0/unpaused.'));
            issues.push({ tone: 'warn', text: L('control.status 未返回活动列表；控制暂停项不当作 0。', 'control.status did not return the activity list; control pause items are not treated as 0.') });
          }
          const lastPause = control.lastPause;
          if (lastPause) {
            lastPauseResumable = lastPause.consumed !== true;
            statusLines.push(L(`本进程最近暂停批次：${lastPause.itemCount ?? '—'} 项 · ${lastPause.consumed === true ? '已处理' : '可恢复'}（来源返回）`, `Latest pause batch in this process: ${lastPause.itemCount ?? '—'} item(s) · ${lastPause.consumed === true ? 'processed' : 'resumable'} (from source)`));
          } else statusLines.push(L('本进程最近暂停批次：无（来源返回）', 'Latest pause batch in this process: none (from source)'));
          if (typeof control.recordPersisted === 'boolean') statusLines.push(L(`暂停记录持久化：${control.recordPersisted ? '是' : '否'}（recordPersisted=${String(control.recordPersisted)}；记录仅保留在当前进程）`, `Pause record persisted: ${control.recordPersisted ? 'yes' : 'no'} (recordPersisted=${String(control.recordPersisted)}; kept only in this process)`));
        } else if (controlEntry && controlEntry.status === 'loading') {
          statusLines.push(L('control 暂停：读取中…', 'control pause: reading…'));
        } else if (controlEntry && controlEntry.status === 'failed') {
          statusLines.push(L('control 暂停：读取失败（不推断为未暂停）。', 'control pause: read failed (not treated as unpaused).'));
        } else {
          statusLines.push(L('control 暂停：未读取（不推断为未暂停）。', 'control pause: not read (not treated as unpaused).'));
        }
        let authGlobalActive = false; let authIndividualActive = false;
        if (auth) {
          if (auth.selectionRequired === true) {
            const globalPause = auth.globalPause;
            authGlobalActive = globalPause?.active === true;
            statusLines.push(L(`授权暂停层（全局）：${authGlobalActive ? '当前生效' : (globalPause && globalPause.active === false ? '未生效' : '未读取')}${Sh51QuietPauseCounts(globalPause, lang)}`, `Authorization pause layer (global): ${authGlobalActive ? 'active' : (globalPause && globalPause.active === false ? 'not active' : 'not read')}${Sh51QuietPauseCounts(globalPause, lang)}`));
            statusLines.push(L('当前个体暂停层：未读取（selectionRequired；目标未解析）', 'Current individual pause layer: not read (selectionRequired; target unresolved)'));
            issues.push({ tone: 'warn', text: L(`授权暂停层目标未解析：${auth.code || 'target-required'}`, `Authorization pause-layer target unresolved: ${auth.code || 'target-required'}`) });
          } else {
            const pause = auth.pause && typeof auth.pause === 'object' ? auth.pause : {};
            const global = pause.global; const individual = pause.individual;
            authGlobalActive = global?.active === true; authIndividualActive = individual?.active === true;
            statusLines.push(L(`授权暂停层（全局）：${authGlobalActive ? '当前生效' : (global && global.active === false ? '未生效' : '未读取')}${Sh51QuietPauseCounts(global, lang)}`, `Authorization pause layer (global): ${authGlobalActive ? 'active' : (global && global.active === false ? 'not active' : 'not read')}${Sh51QuietPauseCounts(global, lang)}`));
            statusLines.push(L(`当前个体暂停层：${authIndividualActive ? '当前生效' : (individual && individual.active === false ? '未生效' : '未读取')}${Sh51QuietPauseCounts(individual, lang)}`, `Current individual pause layer: ${authIndividualActive ? 'active' : (individual && individual.active === false ? 'not active' : 'not read')}${Sh51QuietPauseCounts(individual, lang)}`));
            if (Array.isArray(pause.pendingResumes) || pause.retry) {
              const pendingCount = Array.isArray(pause.pendingResumes) ? pause.pendingResumes.length : '—';
              const yesText = L('是', 'yes');
              const noText = L('否', 'no');
              const retryGlobal = pause.retry?.global?.available === true ? yesText : pause.retry?.global ? noText : '—';
              const retryIndividual = pause.retry?.individual?.available === true ? yesText : pause.retry?.individual ? noText : '—';
              statusLines.push(L(`待恢复项：${pendingCount} 条；重试可用：全局 ${retryGlobal}、个体 ${retryIndividual}（来源返回）`, `Pending resumes: ${pendingCount}; retry available: global ${retryGlobal}, individual ${retryIndividual} (from source)`));
            }
          }
        } else if (authEntry && authEntry.status === 'loading') {
          statusLines.push(L('授权暂停层：读取中…', 'Authorization pause layer: reading…'));
        } else if (authEntry && authEntry.status === 'failed') {
          statusLines.push(L('授权暂停层：读取失败（不推断为未暂停）。', 'Authorization pause layer: read failed (not treated as unpaused).'));
        } else {
          statusLines.push(L('授权暂停层：未读取（不推断为未暂停）。', 'Authorization pause layer: not read (not treated as unpaused).'));
        }
        const authComplete = Boolean(auth && auth.selectionRequired !== true && auth.pause);
        const controlComplete = Boolean(control) && controlKnown;
        stateKnown = authComplete && controlComplete;
        if (pausedByControl > 0) badge = { label: L(`已暂停 ${pausedByControl} 项`, `Paused: ${pausedByControl} item(s)`), tone: 'warn', icon: 'lock' };
        else if (authGlobalActive || authIndividualActive) badge = { label: L('暂停层当前生效', 'Pause layer active'), tone: 'warn', icon: 'lock' };
        else if (lastPauseResumable) badge = { label: L('有可恢复暂停批次', 'Resumable pause batch'), tone: 'warn', icon: 'clock' };
        else if (loading) badge = { label: L('读取中…', 'Reading…'), tone: 'outline', icon: 'clock' };
        else if (authComplete && controlComplete) badge = { label: L('未发现暂停', 'No pause found'), tone: 'outline', icon: 'lock' };
        else if (auth || control) badge = { label: L('部分读取', 'Partially read'), tone: 'warn', icon: 'clock' };
        else badge = ((authEntry && authEntry.status === 'failed') || (controlEntry && controlEntry.status === 'failed'))
          ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' }
          : { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        readTone = loading ? 'loading' : (stateKnown ? 'ok' : ((auth || control) ? 'partial' : (badge.tone === 'error' ? 'failed' : 'unread')));
        const consoleActive = pausedByControl > 0 || authGlobalActive || authIndividualActive;
        group = consoleActive ? 'active' : (stateKnown ? 'inactive' : 'unknown');
        if (group === 'active') {
          if (pausedByControl > 0 && (authGlobalActive || authIndividualActive)) headline = L(`control 已暂停 ${pausedByControl} 项；授权暂停层当前生效`, `control paused: ${pausedByControl} item(s); authorization pause layer is active`);
          else if (pausedByControl > 0) headline = L(`control 已暂停 ${pausedByControl} 项`, `control paused: ${pausedByControl} item(s)`);
          else headline = L(`授权暂停层当前生效${authGlobalActive ? '（全局）' : ''}${authIndividualActive ? '（当前个体）' : ''}`, `Authorization pause layer is active${authGlobalActive ? ' (global)' : ''}${authIndividualActive ? ' (current individual)' : ''}`);
        } else if (group === 'inactive') {
          badge = { label: L('当前无暂停', 'No current pause'), tone: 'outline', icon: 'lock' };
          headline = L('未发现当前暂停', 'No current pause found');
        } else {
          if (loading) badge = { label: L('读取中…', 'Reading…'), tone: 'outline', icon: 'clock' };
          else if (auth || control) badge = { label: L('部分读取', 'Partially read'), tone: 'warn', icon: 'clock' };
          else badge = ((authEntry && authEntry.status === 'failed') || (controlEntry && controlEntry.status === 'failed'))
            ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' }
            : { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
          headline = loading ? L('暂停状态：读取中…', 'Pause state: reading…') : L('暂停状态：未完整读取', 'Pause state: not fully read');
        }
        nextLines.push(Sh51QuietNextFallback(lang));
      }
      const rpcUsed = [];
      if (controlEntry && controlEntry.status === 'ok') rpcUsed.push({ label: 'control.status', at: controlEntry.at });
      if (authEntry && authEntry.status === 'ok' && !(auth && auth.checkedAt)) rpcUsed.push({ label: 'authorization.view', at: authEntry.at });
      const targetBits = target
        ? L(`${ctx.contextWorkspaceId ? `工作区 #${Sh51QuietShort(ctx.contextWorkspaceId)}` : '工作区未提供'}${ctx.contextSessionId ? ` / 会话 #${Sh51QuietShort(ctx.contextSessionId)}` : ' / 会话未提供'}`, `${ctx.contextWorkspaceId ? `workspace #${Sh51QuietShort(ctx.contextWorkspaceId)}` : 'workspace not provided'}${ctx.contextSessionId ? ` / session #${Sh51QuietShort(ctx.contextSessionId)}` : ' / session not provided'}`)
        : L('当前查看对象未确定', 'current view target not determined');
      return {
        id: 'console', module: 'console', accent: '#5b6fd6', icon: 'lock', legacyId: 'console',
        group,
        ...Sh51QuietCurrentUnknown(lang, 'console: control.status.activities[].alreadyPaused 与 authorization.view.pause.*.active 只表示控制/授权暂停层状态；来源不返回“当前静默”命中字段，不把暂停当静默', 'console: control.status.activities[].alreadyPaused and authorization.view.pause.*.active describe the control/authorization pause layers only; the source returns no “current quiet” hit field, so pause is not treated as quiet'),
        title: L('控制暂停与授权暂停层', 'Control pause and authorization pause layer'),
        headline,
        impact: L('control 仅暂停当前查看对象的可暂停项（仅本进程可恢复）；authorization 暂停层按全局/个体暂停活动；console 视图切换不暂停授权；不影响其他目标。', 'control pauses only pausable items for the current view (resumable only in this process); the authorization pause layer pauses activity globally or for one individual; switching console views pauses no authorization; other targets are unaffected.'),
        sourceShort: L('总控台 / 授权中心', 'Control centre / authorization centre'),
        scopeShort: L('当前查看对象；暂停层：全局 + 当前个体', 'Current view; pause layer: global + current individual'),
        sourceName: L('总控台 / 长期授权中心 · control.status + authorization.view（只读）', 'Control centre / authorization centre · control.status + authorization.view (read-only)'),
        description: L('两套不同层次的暂停：control 只暂停当前查看对象可暂停的模块项（仅本次运行可恢复，记录不持久化）；authorization 暂停层按全局/个体暂停活动，恢复前需重新核对。console 视图切换不暂停任何授权；本页不调用暂停/恢复。', 'Two different pause layers: control pauses only pausable module items for the current view (resumable only in this run; the record is not persisted); the authorization pause layer pauses activity globally or for one individual and re-checks before resuming. Switching console views pauses no authorization; this page calls neither pause nor resume.'),
        scope: L(`${targetBits}；暂停层：全局 + 当前个体`, `${targetBits}; pause layer: global + current individual`),
        timeZone: L('未提供', 'Not provided'),
        badge, statusLines, nextLines, issues, readTone, stateKnown,
        readAtText: Sh51QuietReadMeta(lang, data, { serverAt: auth?.checkedAt, snapshot: false, rpc: rpcUsed }),
      };
    }

    function Sh51QuietCardMood({ lang, data, extra, ctx }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const workspaceId = ctx.contextWorkspaceId; const sessionId = ctx.contextSessionId; const ownerId = ctx.moodOwnerId;
      let entry = null; let view = null; const issues = []; const statusLines = [];
      let loading = false; let readTone = 'unread'; let stateKnown = false; let badge;
      if (!workspaceId) {
        readTone = 'unread'; badge = { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        issues.push({ tone: 'warn', text: L('未读取：当前没有可信的工作区/对话作用域；不推断为共享或关闭。', 'Not read: no trusted workspace/conversation scope; this is not treated as shared or off.') });
        statusLines.push(L('对话共享读写：未读取（不推断为共享/关闭）。', 'Conversation sharing: not read (not treated as shared or off).'));
      } else if (!ownerId) {
        readTone = 'unread'; badge = { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        issues.push({ tone: 'warn', text: L('未读取：无法核实当前对话所属的个体（owner）；不按当前鱼猜测。', 'Not read: cannot verify the individual (owner) of this conversation; no guess from the current fish.') });
        statusLines.push(L('对话共享读写：未读取（无法核实 owner）。', 'Conversation sharing: not read (owner could not be verified).'));
      } else if (!ctx.canCall) {
        readTone = 'unread'; badge = { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        issues.push({ tone: 'warn', text: L('未读取：只读调用不可用；不推断为共享或关闭。', 'Not read: read-only call unavailable; this is not treated as shared or off.') });
        statusLines.push(L('对话共享读写：未读取。', 'Conversation sharing: not read.'));
      } else {
        entry = Sh51QuietCallEntry(extra, 'mood.conversationView');
        if (entry.status === 'loading') loading = true;
        else if (entry.status === 'ok') view = entry.data;
        else if (entry.status === 'failed') { const text = Sh51QuietCallError('mood.conversationView', entry, lang); if (text) issues.push({ tone: 'error', text }); }
        else issues.push({ tone: 'warn', text: L('未读取 mood.conversationView（未发起）；不推断为共享或关闭。', 'mood.conversationView not read (not launched); this is not treated as shared or off.') });
      }
      let moodCurrentDisabled = false;
      let moodCurrentEntry = null;
      if (loading) {
        readTone = 'loading'; badge = { label: L('读取中…', 'Reading…'), tone: 'outline', icon: 'clock' };
        statusLines.push(L('正在读取对话共享读写例外…', 'Reading conversation sharing exceptions…'));
      } else if (view) {
        const listsKnown = Array.isArray(view.exceptions);
        if (!listsKnown) {
          stateKnown = false; readTone = 'partial';
          badge = { label: L('未知', 'Unknown'), tone: 'warn', icon: 'alert' };
          if (view.defaultSharing) statusLines.push(L(`默认共享：${view.defaultSharing === 'shared' ? '共享' : view.defaultSharing}（来源返回）`, `Default sharing: ${view.defaultSharing === 'shared' ? 'shared' : view.defaultSharing} (from source)`));
          statusLines.push(L('对话共享例外列表未返回（exceptions 非数组）：无法判定本对话共享状态；不推断为共享/关闭。', 'Conversation sharing exception list not returned (exceptions is not an array): this conversation’s sharing state cannot be determined; this is not treated as shared or off.'));
          issues.push({ tone: 'warn', text: L('mood.conversationView 未返回例外列表；不把缺失当作“共享”或“关闭”。', 'mood.conversationView did not return the exception list; missing data is not treated as “shared” or “off”.') });
        } else {
          const exceptions = view.exceptions;
          const disabledIds = Array.isArray(view.disabledSessionIds)
            ? view.disabledSessionIds
            : exceptions.filter((item) => item && item.disabled === true).map((item) => item.session_id || item.sessionId).filter(Boolean);
          const currentEntry = sessionId ? exceptions.find((item) => item && (item.session_id === sessionId || item.sessionId === sessionId)) || null : null;
          const currentDisabled = Boolean(currentEntry?.disabled === true || (sessionId && disabledIds.includes(sessionId)));
          moodCurrentEntry = currentEntry;
          moodCurrentDisabled = currentDisabled;
          stateKnown = Boolean(sessionId);
          readTone = stateKnown ? 'ok' : 'partial';
          if (!sessionId) {
            badge = { label: L('当前对话未提供', 'Current conversation not provided'), tone: 'warn', icon: 'clock' };
            issues.push({ tone: 'warn', text: L('当前对话未提供：无法判定本对话的共享读写状态（不推断为共享/关闭）。', 'Current conversation not provided: this conversation’s sharing state cannot be determined (not treated as shared or off).') });
          } else if (currentDisabled) badge = { label: L('共享已关闭', 'Sharing off'), tone: 'warn', icon: 'lock' };
          else if (currentEntry) badge = { label: L('共享（来源返回）', 'Shared (source)'), tone: 'outline', icon: 'link' };
          else badge = { label: L('共享（默认）', 'Shared (default)'), tone: 'outline', icon: 'link' };
          statusLines.push(L(`默认共享：${view.defaultSharing === 'shared' ? '共享' : (view.defaultSharing || '未提供')}（来源返回）`, `Default sharing: ${view.defaultSharing === 'shared' ? 'shared' : (view.defaultSharing || 'not provided')} (from source)`));
          if (sessionId) {
            statusLines.push(L(`本对话 #${Sh51QuietShort(sessionId)} 的共享读写：${currentDisabled ? '已关闭' : '共享'}${currentEntry ? '（有显式例外条目）' : '（无例外条目，沿用默认）'}`, `Sharing for conversation #${Sh51QuietShort(sessionId)}: ${currentDisabled ? 'off' : 'shared'}${currentEntry ? ' (explicit exception entry)' : ' (no exception entry; default applies)'}`));
            if (currentEntry?.updated_at) statusLines.push(L(`最近更新：${Sh51QuietMoment(currentEntry.updated_at, lang)}（来源返回）`, `Last updated: ${Sh51QuietMoment(currentEntry.updated_at, lang)} (from source)`));
          } else {
            statusLines.push(L('本对话：未提供，无法判定（不是“共享”也不是“关闭”）。', 'This conversation: not provided, cannot be determined (neither “shared” nor “off”).'));
          }
          statusLines.push(L(`已关闭共享的对话：${disabledIds.length} 条；异常条目：${exceptions.length} 条（来源返回）`, `Conversations with sharing off: ${disabledIds.length}; exception entries: ${exceptions.length} (from source)`));
        }
      } else {
        const failed = entry && entry.status === 'failed';
        readTone = failed ? 'failed' : 'unread';
        badge = failed ? { label: L('读取失败', 'Read failed'), tone: 'error', icon: 'alert' } : { label: L('未读取', 'Not read'), tone: 'warn', icon: 'clock' };
        statusLines.push(L('对话共享读写：未读取（不推断为共享/关闭）。', 'Conversation sharing: not read (not treated as shared or off).'));
      }
      const group = stateKnown ? (moodCurrentDisabled ? 'active' : 'inactive') : 'unknown';
      const headline = group === 'active'
        ? L('本对话共享读写：已关闭', 'This conversation’s sharing is off')
        : group === 'inactive'
          ? L(`本对话共享读写：共享${moodCurrentEntry ? '（显式例外条目）' : '（默认）'}`, `This conversation’s sharing: shared${moodCurrentEntry ? ' (explicit exception entry)' : ' (default)'}`)
          : readTone === 'loading' ? L('本对话共享读写：读取中…', 'This conversation’s sharing: reading…')
            : readTone === 'failed' || readTone === 'unread' ? L('本对话共享读写：未读取', 'This conversation’s sharing: not read') : L('本对话共享读写：未知', 'This conversation’s sharing: unknown');
      return {
        id: 'mood', module: 'mood', accent: '#e59a25', icon: 'smile', legacyId: 'mood',
        group,
        ...Sh51QuietCurrentUnknown(lang, 'mood: mood.conversationView 只返回对话共享配置与例外；来源不返回当前静默命中字段，不推断', 'mood: mood.conversationView returns only conversation-sharing configuration and exceptions; the source returns no current quiet-hit field, so it is not derived'),
        title: L('心情 · 对话共享读写例外', 'Mood · conversation sharing exception'),
        headline,
        impact: L('只影响这条鱼×这个对话的共享读写；其他鱼和对话不受影响；不复制、删除或迁移记录，用户账本不受影响。', 'Only affects sharing for this fish × this conversation; other fish and conversations are unaffected; no record is copied, deleted or migrated and the user ledger is unaffected.'),
        sourceShort: L('C 心情', 'C mood'),
        scopeShort: L('工作区 × 对话 × 个体（owner）', 'Workspace × conversation × individual (owner)'),
        sourceName: L('C 心情 · mood.conversationView（只读）', 'C mood · mood.conversationView (read-only)'),
        description: L('关闭只针对“这条鱼 × 这个对话”的共享读写；其他对话和其他鱼不受影响。不会复制、删除或迁移任何记录，用户账本不受影响；这里只读，不调用设置接口。', 'Turning it off affects only this fish × this conversation; other conversations and fish are unaffected. No record is copied, deleted or migrated and the user ledger is unaffected; this page is read-only and calls no setter.'),
        scope: L(`工作区${workspaceId ? ` #${Sh51QuietShort(workspaceId)}` : ' 未提供'} × 对话${sessionId ? ` #${Sh51QuietShort(sessionId)}` : ' 未提供'} × 个体${ownerId ? ` #${Sh51QuietShort(ownerId)}` : ' 未提供'}（owner）`, `Workspace${workspaceId ? ` #${Sh51QuietShort(workspaceId)}` : ' not provided'} × conversation${sessionId ? ` #${Sh51QuietShort(sessionId)}` : ' not provided'} × individual${ownerId ? ` #${Sh51QuietShort(ownerId)}` : ' not provided'} (owner)`),
        timeZone: L('未提供', 'Not provided'),
        badge, statusLines,
        nextLines: [Sh51QuietNextFallback(lang)],
        issues, readTone, stateKnown,
        readAtText: Sh51QuietReadMeta(lang, data, { snapshot: false, rpc: entry && entry.status === 'ok' ? [{ label: 'mood.conversationView', at: entry.at }] : [] }),
      };
    }

    function Sh51QuietCardGuide({ lang }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      return {
        id: 'guide', module: 'guide', accent: '#5c7a94', icon: 'book', legacyId: 'guide',
        group: 'explain',
        ...Sh51QuietCurrentModel(
          lang, 'n/a',
          '不适用（说明项）', 'Not applicable (explanatory item)',
          '说明项：无运行时读取，不参与当前实际静默统计',
          'Explanation: no runtime read; not counted as current actual quiet',
        ),
        title: L('向导说明：不改动静默', 'Guide statement: quiet is not changed'),
        headline: L('“作息睡眠窗和主动联系的静默由各自页面管理；本向导不改动。”', '“Routine sleep windows and proactive-contact quiet rules stay on their own pages; this wizard changes neither.”'),
        impact: L('说明项：不授权、不启用、不暂停、不改动任何静默；需要修改时到对应原页单独确认。', 'Explanation: grants nothing, enables nothing, pauses nothing and alters no quiet setting; make changes on the matching original page.'),
        sourceShort: L('使用引导', 'Guide'),
        scopeShort: L('全局说明', 'Global explanation'),
        sourceName: L('使用引导 / 五问向导（Q5 · 静默）说明', 'Guide / five-question wizard (Q5 · Quiet) statement'),
        description: L('向导只解释入口，不授权、不启用、不暂停、不修改静默。此卡是说明项，不是运行时状态读取。', 'The wizard only explains entry points: it grants nothing, enables nothing, pauses nothing and alters no quiet setting. This card is explanatory, not a runtime status read.'),
        scope: L('全局说明（不创建任何开关或策略）', 'Global explanation (creates no switch or policy)'),
        timeZone: L('未提供', 'Not provided'),
        badge: { label: L('说明项', 'Explanation'), tone: 'outline', icon: 'book' },
        statusLines: [
          L('原文：“作息睡眠窗和主动联系的静默由各自页面管理；本向导不改动。”', 'Source text: “Routine sleep windows and proactive-contact quiet rules stay on their own pages; this wizard changes neither.”'),
          L('Q5 只说明权限、预算、静默、关闭、日记各自独立；需要修改时请到对应原页面单独预览并确认。', 'Q5 only explains that permissions, budgets, quiet, stopping and diary are independent; changes require a separate preview and confirmation on the matching original page.'),
        ],
        nextLines: [Sh51QuietNextFallback(lang)],
        issues: [], readTone: 'explain', stateKnown: false, readAtText: '',
      };
    }

    function Sh51QuietBuildCards({ lang, data, extra, ctx }) {
      return [
        Sh51QuietCardA({ lang, data }),
        Sh51QuietCardB({ lang, data, extra, ctx }),
        Sh51QuietCardG({ lang, data, extra, ctx }),
        Sh51QuietCardGContact({ lang, data, extra, ctx }),
        Sh51QuietCardE({ lang, data, extra, ctx }),
        Sh51QuietCardD({ lang, data, extra, ctx }),
        Sh51QuietCardLife({ lang, data, extra, ctx }),
        Sh51QuietCardAutonomy({ lang, data, extra, ctx }),
        Sh51QuietCardConsole({ lang, data, extra, ctx }),
        Sh51QuietCardMood({ lang, data, extra, ctx }),
        Sh51QuietCardGuide({ lang }),
      ];
    }

    function Sh51QuietSummary({ lang, cards, data, extra }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const counts = { ok: 0, partial: 0, failed: 0, unread: 0, loading: 0, explain: 0, unknown: 0 };
      const groups = { active: 0, inactive: 0, unknown: 0, explain: 0 };
      const current = { yes: 0, no: 0, unknown: 0, na: 0 };
      let runtimeTotal = 0;
      for (const card of cards) {
        if (Object.prototype.hasOwnProperty.call(groups, card.group)) groups[card.group] += 1;
        else groups.unknown += 1;
        const currentKey = card.currentActuallyQuiet === 'n/a' ? 'na' : card.currentActuallyQuiet;
        if (Object.prototype.hasOwnProperty.call(current, currentKey)) current[currentKey] += 1;
        else current.unknown += 1;
        if (card.readTone === 'explain') counts.explain += 1;
        else {
          runtimeTotal += 1;
          if (Object.prototype.hasOwnProperty.call(counts, card.readTone)) counts[card.readTone] += 1;
          if ((card.readTone === 'ok' || card.readTone === 'partial') && card.stateKnown === false) counts.unknown += 1;
        }
      }
      const snapshotTime = Sh51QuietFmtDate(data?.fetchedAt, lang);
      const extraTime = extra?.loadedAt
        ? Sh51QuietFmtDate(extra.loadedAt, lang)
        : (extra?.status === 'loading' || extra?.status === 'idle' ? L('读取中…', 'Reading…') : L('无（未发起补充读取）', 'None (no supplemental reads)'));
      const stats = [
        h(Sh51Badge, { key: 'total', tone: 'brand' }, L(`来源 ${cards.length}（运行状态 ${runtimeTotal} · 说明 ${counts.explain}）`, `Sources ${cards.length} (runtime ${runtimeTotal} · explanation ${counts.explain})`)),
        h(Sh51Badge, { key: 'active', tone: groups.active > 0 ? 'brand' : 'neutral', icon: 'activity' }, L(`策略已启用/已配置/当前有状态 ${groups.active}`, `Policy enabled/configured/current state ${groups.active}`)),
        h(Sh51Badge, { key: 'inactive', tone: 'outline' }, L(`策略未启用/未配置/当前无活动状态 ${groups.inactive}`, `Policy not enabled/configured/no active state ${groups.inactive}`)),
        h(Sh51Badge, { key: 'unknown', tone: groups.unknown > 0 ? 'warn' : 'neutral', icon: 'clock' }, L(`未知 ${groups.unknown}`, `Unknown ${groups.unknown}`)),
        h(Sh51Badge, { key: 'explain', tone: 'neutral', icon: 'book' }, L(`说明 ${groups.explain}`, `Explanation ${groups.explain}`)),
      ];
      const nowStats = [
        h('span', { key: 'label', className: 'sh51-quiet-now-stats-label' }, L('当前实际静默（仅来源明确返回当前命中时；不作推断）：', 'Current actual quiet (only when the source returns a current hit; nothing derived):')),
        h(Sh51Badge, { key: 'now-yes', tone: current.yes > 0 ? 'brand' : 'neutral', icon: 'moon' }, L(`当前静默 ${current.yes}`, `Quiet right now ${current.yes}`)),
        h(Sh51Badge, { key: 'now-no', tone: 'outline' }, L(`当前不静默 ${current.no}`, `Not quiet right now ${current.no}`)),
        h(Sh51Badge, { key: 'now-unknown', tone: current.unknown > 0 ? 'warn' : 'neutral', icon: 'clock' }, L(`当前是否静默未知 ${current.unknown}`, `Current quiet unknown ${current.unknown}`)),
        h(Sh51Badge, { key: 'now-na', tone: 'neutral', icon: 'book' }, L(`不适用 ${current.na}`, `Not applicable ${current.na}`)),
      ];
      const readStats = L(
        `完整读取 ${counts.ok} · 部分读取 ${counts.partial} · 读取失败 ${counts.failed} · 未读取 ${counts.unread}${counts.loading > 0 ? ` · 读取中 ${counts.loading}` : ''}${counts.unknown > 0 ? ` · 状态未知 ${counts.unknown}` : ''}`,
        `Fully read ${counts.ok} · partially read ${counts.partial} · read failed ${counts.failed} · not read ${counts.unread}${counts.loading > 0 ? ` · reading ${counts.loading}` : ''}${counts.unknown > 0 ? ` · state unknown ${counts.unknown}` : ''}`,
      );
      return h(Sh51Card, { as: 'section', className: 'sh51-quiet-summary', 'aria-label': L('静默来源读取摘要', 'Quiet-source read summary') },
        h('div', { className: 'sh51-quiet-stats' }, ...stats),
        h('div', { className: 'sh51-quiet-stats sh51-quiet-now-stats', 'data-sh51-quiet-now-stats': '1' }, ...nowStats),
        h('p', { className: 'sh51-quiet-time' }, L(`快照读取：${snapshotTime || '未提供'} · 本页补充读取：${extraTime || '未提供'} · ${readStats}`, `Snapshot read: ${snapshotTime || 'not provided'} · supplemental reads on this page: ${extraTime || 'not provided'} · ${readStats}`)),
        h('p', { className: 'sh51-quiet-legend' }, L('分组只表示规则/策略已启用、已配置或来源当前有状态，不代表当前正在静默；当前是否静默只看每卡“当前是否静默”，仅在来源明确返回当前命中字段时判定，否则显示未知。完整读取只表示取到该来源的真实字段，不表示它处于静默；未知/未读取不等于关闭。下一次变化只在来源明确返回时显示，本页不推算。来源色仅用于识别，不代表统一策略。', 'Groups only mean a rule/policy is enabled, configured or has a current source state; they do not mean the source is quiet right now. Whether you are quiet right now is shown per card and only when the source explicitly returns a current-hit field; otherwise it is unknown. Fully read only means the source’s real fields were obtained; it does not mean the source is quiet. Unknown / not read is not off. A next change is shown only when the source explicitly returns it; nothing is derived here. Source colours are for identification only and imply no unified policy.')));
    }

    function Sh51QuietSourceCard({ model, lang, idBase, onOpenLegacy }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const titleId = `${idBase}-sh51-quiet-${model.id}`;
      const canOpen = typeof onOpenLegacy === 'function';
      const group = model.group || 'unknown';
      const active = group === 'active';
      const compact = !active;
      const readText = model.readTone === 'loading'
        ? L('读取中…', 'Reading…')
        : (model.readAtText ? `${L('读取：', 'Read: ')}${model.readAtText}` : (model.readTone === 'explain' ? L('说明项（无运行时读取）', 'Explanation (no runtime read)') : L('读取时间未提供', 'Read time not provided')));
      const statusList = model.statusLines && model.statusLines.length ? model.statusLines : [L('未知', 'Unknown')];
      const nextList = model.nextLines && model.nextLines.length ? model.nextLines : [Sh51QuietNextFallback(lang)];
      const nowKind = model.currentActuallyQuiet || 'unknown';
      const nowText = model.currentActuallyQuietText || L('未知（来源未提供当前命中/不作推断）', 'Unknown (the source provides no current-hit field; nothing is derived)');
      const fact = (key, label, content) => h('div', { key, className: 'sh51-quiet-fact' }, h('dt', null, label), h('dd', null, content));
      const cardClass = `sh51-quiet-card sh51-quiet-card--${group}${active ? ' sh51-quiet-card--active' : ''}${compact ? ' sh51-quiet-card--compact' : ''}`;
      return h('article', {
        className: cardClass, 'data-sh51-quiet': model.id, 'data-sh51-quiet-read': model.readTone, 'data-sh51-quiet-group': group,
        'aria-labelledby': titleId, style: { '--sh51-quiet-accent': model.accent },
      },
        h('div', { className: 'sh51-quiet-card-head' },
          h('span', { className: 'sh51-quiet-mark', 'aria-hidden': 'true' }, h(Sh51Icon, { name: model.icon, size: 18 })),
          h('div', { className: 'sh51-quiet-head-main' },
            h('div', { className: 'sh51-quiet-tags' },
              h('span', { className: 'sh51-quiet-module' }, model.module),
              h('span', { className: 'sh51-quiet-source' }, model.sourceShort || model.sourceName)),
            h('h3', { className: 'sh51-quiet-title', id: titleId }, model.title)),
          h(Sh51Badge, { tone: model.badge?.tone || 'neutral', icon: model.badge?.icon || null, className: 'sh51-quiet-badge' }, model.badge?.label || L('未知', 'Unknown'))),
        h('p', { className: 'sh51-quiet-headline' }, model.headline || L('状态未知', 'State unknown')),
        h('div', { className: `sh51-quiet-now sh51-quiet-now--${nowKind}`, 'data-sh51-quiet-now': nowKind },
          h('span', { className: 'sh51-quiet-now-label' }, L('当前是否静默：', 'Quiet right now: ')),
          h('strong', { className: 'sh51-quiet-now-value' }, nowText)),
        h('p', { className: 'sh51-quiet-impact' },
          h('span', { className: 'sh51-quiet-impact-label' }, L('影响：', 'Impact: ')),
          model.impact || ''),
        h('div', { className: 'sh51-quiet-meta' },
          h('span', null, L('作用域：', 'Scope: '), model.scopeShort || model.scope),
          h('span', null, L('时区：', 'Time zone: '), model.timeZone || L('未提供', 'Not provided'))),
        model.issues && model.issues.length
          ? h('div', { className: 'sh51-quiet-issues' }, ...model.issues.map((issue, index) => h(Sh51Note, {
              key: index, tone: issue.tone === 'error' ? 'error' : 'warn', role: issue.tone === 'error' ? 'alert' : 'status',
            }, issue.text)))
          : null,
        active ? h('div', { className: 'sh51-quiet-next' },
          h('span', { className: 'sh51-quiet-next-label' }, L('下一次变化（仅来源明确返回时显示）', 'Next change (shown only when the source returns it)')),
          ...nextList.map((line, index) => h('p', { key: index, className: 'sh51-quiet-line' }, line))) : null,
        h('details', { className: 'sh51-quiet-details' },
          h('summary', null,
            h('span', null, L('详细信息 / 技术字段', 'Details / technical fields')),
            h('span', { className: 'sh51-quiet-readmeta' }, readText)),
          h('div', { className: 'sh51-quiet-details-body' },
            h('dl', { className: 'sh51-quiet-facts' },
              fact('source', L('来源字段 / RPC', 'Source fields / RPC'), model.sourceName),
              fact('scope', L('作用域（含短标识）', 'Scope (with short ids)'), model.scope),
              fact('timezone', L('时区', 'Time zone'), model.timeZone || L('未提供', 'Not provided')),
              fact('status', L('当前状态明细', 'Current state details'), statusList.map((line, index) => h('p', { key: index, className: 'sh51-quiet-line' }, line))),
              active ? null : fact('next', L('下一次变化', 'Next change'), nextList.map((line, index) => h('p', { key: index, className: 'sh51-quiet-line' }, line))),
              fact('description', L('补充说明', 'Additional notes'), model.description),
              fact('read', L('读取时间', 'Read time'), readText)))),
        h('div', { className: 'sh51-quiet-foot' },
          h(Sh51Button, {
            variant: 'secondary', size: 'sm', icon: 'chevron-right', disabled: !canOpen,
            onClick: canOpen ? () => onOpenLegacy(model.legacyId) : undefined,
            title: canOpen ? undefined : L('原设置入口不可用', 'Original-setting entry unavailable'),
            'aria-label': `${L('去原设置：', 'Open original setting: ')}${model.title}`,
          }, L('去原设置', 'Open setting'))));
    }

    function Sh51QuietPage({ lang, t, data, call, onRefresh, onOpenLegacy, scopeKey }) {
      const L = (zh, en) => Sh51QuietL(lang, zh, en);
      const idBase = React.useId();
      const seqRef = React.useRef(0);
      const [extra, setExtra] = React.useState({ key: '', status: 'idle', loadedAt: null, calls: {} });
      const [readNonce, setReadNonce] = React.useState(0);
      const [refreshing, setRefreshing] = React.useState(false);
      const [refreshError, setRefreshError] = React.useState('');
      const caller = typeof call === 'function' ? call : null;
      let target = null;
      try { target = sh51CurrentTarget(data) || null; } catch { target = null; }
      const diaryContext = data?.diaryContext && data.diaryContext.workspaceId && data.diaryContext.sessionId ? data.diaryContext : null;
      const diaryScope = diaryContext ? { workspaceId: diaryContext.workspaceId, sessionId: diaryContext.sessionId, contextAudience: 'owner' } : null;
      const directoryChannels = Array.isArray(data?.consoleDirectory?.channels) ? data.consoleDirectory.channels : [];
      const consoleContext = data?.consoleContext || null;
      const contextWorkspaceId = consoleContext?.workspaceId || data?.diaryContext?.workspaceId || data?.scopeStatus?.binding?.workspaceId || '';
      const contextSessionId = consoleContext
        ? (consoleContext.sessionId || '')
        : (data?.diaryContext?.sessionId || data?.scopeStatus?.binding?.sessionId || '');
      const boundChannel = contextWorkspaceId && contextSessionId
        ? directoryChannels.find((channel) => channel && channel.status === 'active' && channel.individualId
          && channel.workspaceId === contextWorkspaceId && channel.sessionId === contextSessionId) || null
        : null;
      const habitOwnerId = (boundChannel && boundChannel.individualId) || 'owner';
      const moodOwnerId = (boundChannel && boundChannel.individualId) || (target && target.individualId) || '';
      const controlSessionKnown = Boolean(data?.consoleContext?.sessionId);
      const snapshotFlags = [
        data?.gProactive?.ok === true ? '1' : '0', data?.gContactStatus?.ok === true ? '1' : '0',
        data?.sleepSummary?.ok === true ? '1' : '0', data?.autonomousLife?.ok === true ? '1' : '0',
        data?.autonomy?.ok === true ? '1' : '0', data?.datesSummary?.ok === true ? '1' : '0',
        data?.dayPlanSummary?.ok === true ? '1' : '0',
      ].join('');
      const readKey = [
        String(scopeKey || ''), String(data?.fetchedAt || ''), data ? '1' : '0', snapshotFlags,
        target?.viewId || '', target?.individualId || '',
        diaryScope?.workspaceId || '', diaryScope?.sessionId || '',
        contextWorkspaceId, contextSessionId, habitOwnerId, moodOwnerId,
        controlSessionKnown ? '1' : '0', String(data?.consoleContext?.targetRevision ?? ''),
      ].join('|');
      const activeExtra = extra.key === readKey ? extra : { key: readKey, status: 'loading', loadedAt: null, calls: {} };
      const ctx = { diaryScope, contextWorkspaceId, contextSessionId, habitOwnerId, moodOwnerId, target, canCall: Boolean(caller), controlSessionKnown };

      React.useEffect(() => {
        const seq = ++seqRef.current;
        if (!caller) {
          setExtra({ key: readKey, status: 'done', loadedAt: null, calls: {} });
          return () => { seqRef.current += 1; };
        }
        setExtra({ key: readKey, status: 'loading', loadedAt: null, calls: {} });
        const tasks = [];
        const launch = (key, method, payload) => {
          tasks.push((async () => {
            setExtra((prev) => prev.key === readKey ? { ...prev, calls: { ...prev.calls, [key]: { status: 'loading' } } } : prev);
            try {
              const result = await caller(method, payload);
              if (seq !== seqRef.current) return;
              const at = Date.now();
              if (result && result.ok === true) {
                setExtra((prev) => prev.key === readKey ? { ...prev, calls: { ...prev.calls, [key]: { status: 'ok', data: result, at } } } : prev);
              } else {
                setExtra((prev) => prev.key === readKey ? { ...prev, calls: { ...prev.calls, [key]: { status: 'failed', code: result?.code || 'unknown', message: typeof result?.message === 'string' ? result.message : '', at } } } : prev);
              }
            } catch (error) {
              if (seq !== seqRef.current) return;
              const at = Date.now();
              setExtra((prev) => prev.key === readKey ? { ...prev, calls: { ...prev.calls, [key]: { status: 'failed', code: 'transport', message: sh51ErrorText(error, 'rpc-failed'), at } } } : prev);
            }
          })());
        };
        if (!data) {
          launch('autonomy.view', 'autonomy.view', undefined);
        } else {
          if (diaryScope && data.gProactive?.ok !== true) launch('g.view', 'g.view', diaryScope);
          if (diaryScope) {
            if (data.gContactStatus?.ok !== true) launch('gContact.status', 'gContact.status', diaryScope);
            launch('gContact.view', 'gContact.view', diaryScope);
            if (data.sleepSummary?.ok !== true) launch('sleep.view', 'sleep.view', diaryScope);
            launch('dates.view', 'dates.view', { ...diaryScope, options: { revealHidden: false } });
            if (data.autonomousLife?.ok !== true) launch('life.view', 'life.view', { scope: diaryScope });
          }
          if (contextWorkspaceId) launch('habit.view', 'habit.view', { workspaceId: contextWorkspaceId, ownerId: habitOwnerId, contextAudience: 'owner' });
          if (data.autonomy?.ok !== true) launch('autonomy.view', 'autonomy.view', undefined);
          if (target) {
            launch('authorization.view', 'authorization.view', target.viewId ? { viewId: target.viewId } : { individualId: target.individualId });
            if (controlSessionKnown && target.viewId) {
              launch('control.status', 'control.status', {
                viewId: target.viewId,
                ...(Number.isInteger(data?.consoleContext?.targetRevision) ? { viewRevision: data.consoleContext.targetRevision } : {}),
              });
            }
          }
          if (contextWorkspaceId && moodOwnerId) launch('mood.conversationView', 'mood.conversationView', { workspaceId: contextWorkspaceId, ownerId: moodOwnerId });
        }
        if (tasks.length === 0) setExtra((prev) => prev.key === readKey ? { ...prev, status: 'done' } : prev);
        else Promise.allSettled(tasks).then(() => {
          if (seq !== seqRef.current) return;
          setExtra((prev) => prev.key === readKey ? { ...prev, status: 'done', loadedAt: Date.now() } : prev);
        });
        return () => { seqRef.current += 1; };
      }, [caller, readKey, readNonce]);

      async function handleRefresh() {
        if (refreshing) return;
        setRefreshing(true); setRefreshError('');
        try {
          if (typeof onRefresh === 'function') await onRefresh();
        } catch (error) {
          setRefreshError(`${L('刷新失败：', 'Refresh failed: ')}${sh51ErrorText(error, L('未知错误', 'unknown error'))}`);
        } finally {
          setReadNonce((value) => value + 1);
          setRefreshing(false);
        }
      }

      const cards = Sh51QuietBuildCards({ lang, data, extra: activeExtra, ctx });
      const liveText = refreshing
        ? L('正在重新读取', 'Re-reading')
        : activeExtra.status === 'loading' ? L('正在读取补充来源', 'Reading supplemental sources') : L('读取完成', 'Read complete');
      const groupSpec = [
        { id: 'active', zh: '策略已启用 / 已配置 / 当前有状态（不代表当前正在静默）', en: 'Policy enabled / configured / current state present (not necessarily quiet right now)', subZh: '按来源真实字段：规则/策略已启用或已配置，或来源明确返回当前有状态（如当前休息、quietNow、临时暂停、暂停层）；本组不代表当前正在静默。当前实际是否静默只看每卡“当前是否静默”，仅来源明确返回当前命中时判定，否则未知、不推算。各来源按自身作用域独立，不合并为统一策略。', subEn: 'From each source’s real fields: the rule/policy is enabled or configured, or the source explicitly returns a current state (e.g. resting, quietNow, temporary pause, pause layers). Being in this group does not mean the source is quiet right now. Current actual quiet is shown per card only when the source explicitly returns a current-hit field; otherwise it is unknown and not derived. Each source has its own scope; no unified policy is merged.' },
        { id: 'inactive', zh: '策略未启用 / 未配置 / 当前无活动状态', en: 'Policy not enabled / not configured / no active current state', subZh: '按来源真实字段未启用、未配置或当前无活动状态（如未设静默、没有已确认例外、没有当前暂停、共享仍开启）；本组不代表当前不静默，当前实际是否静默以每卡“当前是否静默”为准。需要时到原设置页修改。', subEn: 'From each source’s real fields: not enabled, not configured or no active current state (e.g. quiet is none, no confirmed exception, no current pause, sharing still on). Being in this group does not mean the source is not quiet right now; the current-actual verdict is shown per card. Change them on their original setting pages.' },
        { id: 'unknown', zh: '未知', en: 'Unknown', subZh: '未能完整读取或无法确认的来源；未知不当作关闭，也不当作启用/有状态；当前实际是否静默以每卡“当前是否静默”为准。', subEn: 'Sources that were not fully read or cannot be confirmed; unknown is neither off nor enabled/active; the current-actual verdict is shown per card.' },
        { id: 'explain', zh: '说明', en: 'Explanation', subZh: '说明项不创建开关，不参与策略启用/当前命中统计。', subEn: 'Explanatory items create no switch and are not counted as enabled policies or current hits.' },
      ];
      const renderGroups = groupSpec.map((spec) => {
        const list = cards.filter((card) => (card.group || 'unknown') === spec.id);
        return { ...spec, cards: list, title: L(`${spec.zh}（${list.length}）`, `${spec.en} (${list.length})`), sub: L(spec.subZh, spec.subEn) };
      });
      const pendingLoading = cards.some((card) => card.readTone === 'loading');
      return h('div', { className: 'sh51-page sh51-quiet-page' },
        h('style', null, SH51_QUIET_STYLE),
        h('div', { className: 'sh51-page-head' },
          h('div', { className: 'sh51-page-head-main' },
            h('h1', { className: 'sh51-page-title' }, L('静默中心', 'Quiet centre')),
            h('p', { className: 'sh51-page-lead' }, L('本期只读汇总，各来源按自身作用域独立适用；这里不保存统一策略、不创建个体例外', 'This is a read-only summary: each source applies independently in its own scope; no unified policy is stored here and no individual exceptions are created.'))),
          h('div', { className: 'sh51-page-actions' },
            h(Sh51Button, {
              variant: 'secondary', icon: refreshing ? null : 'refresh', onClick: handleRefresh, disabled: refreshing,
              'aria-busy': refreshing ? 'true' : undefined,
              'aria-label': L('重新读取（只读，不保存）', 'Re-read (read-only, saves nothing)'),
            }, refreshing ? h(React.Fragment, null, h(Sh51Spinner, { size: 14 }), L('读取中…', 'Reading…')) : L('重新读取', 'Re-read')))),
        h('span', { className: 'sh51-visually-hidden', role: 'status', 'aria-live': 'polite' }, liveText),
        refreshError ? h(Sh51Note, { tone: 'error', role: 'alert' }, refreshError) : null,
        !data ? h(Sh51Note, { tone: 'warn', role: 'status' }, L('未收到快照数据；快照类来源显示为未读取。未读取不等于关闭，本页仍只发起不依赖快照的只读补充读取。', 'No snapshot data was received; snapshot-based sources are shown as not read. Not read is not off; this page still performs only read-only supplemental reads that do not depend on the snapshot.')) : null,
        h(Sh51QuietSummary, { lang, cards, data, extra: activeExtra }),
        ...renderGroups.map((group) => {
          if (group.cards.length === 0 && group.id !== 'active') return null;
          const headingId = `${idBase}-quiet-group-${group.id}`;
          const content = group.cards.length > 0
            ? h('div', { className: `sh51-quiet-grid${group.id === 'active' ? ' sh51-quiet-grid--active' : ''}` },
              ...group.cards.map((model) => h(Sh51QuietSourceCard, { key: model.id, model, lang, idBase, onOpenLegacy })))
            : h(Sh51Empty, {
              icon: 'quiet',
              title: L('当前没有可确认已启用、已配置或当前有状态的来源', 'No source is confirmed enabled, configured or currently active'),
              copy: pendingLoading
                ? L('部分来源仍在读取中，结果随后更新；本页不据此推断统一静默。', 'Some sources are still being read and may update; this page does not infer a unified quiet state from that.')
                : L('未启用/未配置/当前无活动状态、未知和说明见下方；本页不据此推断统一静默。', 'Not enabled / not configured / no active current state, unknown and explanation sources are below; this page does not infer a unified quiet state from that.'),
            });
          return h('section', {
            key: group.id, className: 'sh51-quiet-group', role: 'region', 'aria-labelledby': headingId,
            'data-sh51-quiet-group-section': group.id,
          },
            h(Sh51SectionHead, { title: group.title, sub: group.sub, id: headingId }),
            content);
        }));
    }
