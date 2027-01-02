    /* Soulheart 5.1.0 W5 — quick authorization (single individual, single operation, set-rule only).
       Owner UI only. Host semantics are never changed here:
       authorization.view (read) -> authorization.preview {kind:'set-rule'} (no write)
       -> explicit owner confirmation -> authorization.apply {previewId, confirmationToken, confirm:true}
       -> reloadAuth() readback. Failures keep the draft; unknown outcomes only re-read, never replay.
       R2: "Save and leave" waits for the original-target readback before it may return ok.
       A failed/mismatched/timed-out readback keeps the drawer open with a visible
       pending prompt and a read-only "Recheck" entry; it never auto-navigates or replays.
       All CSS is scoped under .sh51-qa; new helpers use the Sh51QA / Sh51Qa / SH51_QA prefixes. */
    const SH51_QA_MODES = ['forbid', 'ask', 'session', 'timed', 'longterm'];
    const SH51_QA_DAY_MS = 24 * 60 * 60 * 1000;
    const SH51_QA_MAX_EXPIRY_MS = 366 * SH51_QA_DAY_MS;
    const SH51_QA_INSTANCE_SEQ = { value: 0 };
    const SH51_QA_GUARD = { owner: null };
    const SH51_QA_EDITORS = new Map();
    /* R1: bounded in-memory ledger for apply calls. Nothing here is persisted. */
    const SH51_QA_APPLY_BOUND_MS = 20000;
    const SH51_QA_READBACK_BOUND_MS = 20000;
    const SH51_QA_APPLY_LEDGER = new Map();
    const SH51_QA_APPLY_LISTENERS = new Set();

    const SH51_QA_MODE_LABELS = {
      forbid: ['禁止', 'Forbidden'],
      ask: ['每次询问', 'Ask every time'],
      session: ['本次会话', 'This session'],
      timed: ['限时', 'Time-limited'],
      longterm: ['长期', 'Long-term'],
      inherit: ['沿用现有模块授权（无中心规则）', 'Inherit the existing module authorization (no central rule)'],
      expired: ['已到期的限时规则', 'Expired time-limited rule'],
      revoked: ['已撤销', 'Revoked'],
    };
    const SH51_QA_SUMMARY_MODE_LABELS = {
      forbid: ['已禁止', 'Forbidden'],
      ask: ['询问', 'Ask'],
      session: ['仅本会话', 'This session only'],
      timed: ['限时', 'Time-limited'],
      longterm: ['长期允许', 'Long-term allow'],
    };
    const SH51_QA_MODE_HELP = {
      forbid: ['明确禁止心海（Agent/后台）执行该操作；不会拦截你本人在模块界面里的手动写入，也不会删除模块授权。', 'Explicitly forbids Soulheart (Agent/background) from this operation; it does not block your own manual writes in the module UI, and does not delete module grants.'],
      ask: ['每次由心海执行前都要你确认（心海这一层）；模块授权与 DSH 审批（如适用）仍然生效。', 'You confirm each time before Soulheart performs it (the Soulheart layer); module grants and DSH approval (where applicable) still apply.'],
      session: ['只在选定的活跃会话绑定内有效；会话失效或绑定变化后不再生效，必须选择可靠活跃通道。', 'Valid only within the selected active session binding; it stops when the session or binding changes. A reliable active channel is required.'],
      timed: ['到指定时间后自动失效；到期后不再提供中心层允许，仍按模块授权与宿主条件处理。', 'Expires automatically at the chosen time; after that it grants nothing at the central layer and module/Host conditions apply as usual.'],
      longterm: ['长期有效（直到你修改/撤销或其他条件变化）。不是“完全放行”：模块授权、DSH 审批、暂停层仍可能限制。', 'Long-term (until you change/revoke it or another condition changes). Not a blanket allow: module grants, DSH approval and pause layers may still restrict.'],
      '': ['没有中心规则：沿用模块自身授权。它既不代表允许，也不代表拒绝。', 'No central rule: the module’s own authorization applies. This means neither allow nor deny.'],
    };
    const SH51_QA_ACTION_LABELS = {
      create: ['新建规则', 'Create rule'],
      update: ['更新规则', 'Update rule'],
      reactivate: ['恢复规则', 'Reactivate rule'],
      revoke: ['撤销规则', 'Revoke rule'],
      none: ['无需改动', 'No change'],
      blocked: ['受保护，不会写入', 'Protected; not written'],
    };
    const SH51_QA_DECISION_LABELS = {
      allowed: ['当前可执行', 'Currently executable'],
      denied: ['当前被拒绝', 'Currently denied'],
      'needs-confirmation': ['当前仍需确认', 'Confirmation still needed'],
      'needs-host-approval': ['DSH 仍需逐次审批', 'DSH approval still required'],
      blocked: ['当前被宿主条件阻止', 'Blocked by a host condition'],
      unknown: ['当前判定未知（未知不等于允许）', 'Current decision unknown (unknown is not allowed)'],
    };
    const SH51_QA_RULE_STATUS_LABELS = {
      active: ['生效中', 'Active'],
      forbid: ['禁止生效中', 'Forbidden (effective)'],
      ask: ['每次询问', 'Ask every time'],
      paused: ['已暂停（暂停层覆盖）', 'Paused (pause layer applies)'],
      expired: ['已到期', 'Expired'],
      'review-required': ['需复核', 'Needs review'],
      revoked: ['已撤销', 'Revoked'],
      inherit: ['沿用模块授权（无中心规则）', 'Inherit module authorization (no central rule)'],
      suspended: ['已暂停（个体归档）', 'Suspended (individual archived)'],
      unknown: ['未知', 'Unknown'],
    };
    const SH51_QA_CODE_COPY = {
      'target-required': ['需要先选择可靠的个体/查看对象；不会猜测默认个体或通道。', 'Choose a reliable individual/view first; no default individual or channel is guessed.'],
      'selection-required': ['需要先选择可靠的个体/查看对象。', 'Choose a reliable individual/view first.'],
      'view-not-found': ['当前查看对象不存在或已移除。', 'The current view was not found or was removed.'],
      'fish-not-found': ['找不到该个体（可能已不存在）。', 'The individual was not found (it may no longer exist).'],
      'channel-individual-mismatch': ['该通道不属于所选个体。', 'That channel does not belong to the selected individual.'],
      'channel-not-owned': ['所选通道不属于该个体，或绑定已不活跃。', 'The selected channel is not owned by this individual or its binding is inactive.'],
      'operation-unavailable': ['该操作不在当前模块可设置项内。', 'This operation is not available for this module.'],
      'operation-unknown': ['Host 不认识这个操作。', 'The Host does not recognise this operation.'],
      'mode-invalid': ['规则模式无效。', 'Invalid rule mode.'],
      'mode-required': ['请选择要设置的规则模式。', 'Choose a rule mode to set.'],
      'channel-required': ['请选择一个活跃通道。', 'Choose an active channel.'],
      'channel-inactive': ['所选通道不属于该个体，或绑定已不活跃。', 'The selected channel is not owned by this individual or its binding is inactive.'],
      'session-channel-required': ['本次会话模式需要至少一个可靠活跃通道；当前没有可用的活跃通道。', 'Session mode needs at least one reliable active channel; none is available.'],
      'session-channel-not-live': ['所选通道的会话当前不活跃，不能用于本次会话模式。', 'The selected channel’s session is not live and cannot be used for session mode.'],
      'session-scope-required': ['Host 要求本次会话模式绑定一个活跃通道；请选择通道。', 'The Host requires session mode to be bound to an active channel; choose one.'],
      'session-unavailable': ['所选会话当前不可核实或已失效；本次会话模式未写入。', 'The selected session cannot be verified or is no longer valid; session mode was not written.'],
      'expiry-required': ['请选择限时规则的截止时间。', 'Choose an expiry time for the time-limited rule.'],
      'expiry-invalid': ['截止时间格式无效。', 'Invalid expiry time format.'],
      'expiry-past': ['截止时间必须晚于当前时间。', 'The expiry must be later than now.'],
      'expiry-too-long': ['限时规则最长 366 天。', 'A time-limited rule can be at most 366 days long.'],
      'individual-archived': ['该个体已归档：不能写入新规则；请先在总控/个体管理中恢复。', 'The individual is archived: no new rule can be written. Restore the individual first.'],
      'preview-not-found': ['Host 找不到这个预览（可能已过期、已使用或 Host 已重启）；没有自动重放。', 'The Host no longer knows this preview (it may have expired, been used, or the Host restarted); nothing was replayed.'],
      'preview-expired': ['预览已过期，没有写入；请重新预览。', 'The preview expired and nothing was written; preview again.'],
      'preview-stale': ['授权状态在预览后已变化，没有写入；请重新预览。', 'Authorization state changed after the preview; nothing was written. Preview again.'],
      'channel-changed': ['渠道绑定在预览后已变化，没有写入；请重新读取并预览。', 'The channel binding changed after the preview; nothing was written. Reload and preview again.'],
      'confirmation-required': ['需要明确确认；未写入。', 'Explicit confirmation required; nothing was written.'],
      'confirmation-token-invalid': ['确认令牌不匹配；未写入。', 'The confirmation token did not match; nothing was written.'],
      'authorization-persist-failed': ['Host 保存授权状态失败；未写入。', 'The Host failed to persist the authorization state; nothing was written.'],
      'authorization-state-unreadable': ['Host 读取授权状态失败。', 'The Host could not read the authorization state.'],
      'authorization-state-invalid': ['Host 的授权状态文件格式无效。', 'The Host’s authorization state is invalid.'],
      'authorization-directory-unavailable': ['Host 暂时读不到个体/通道目录。', 'The Host cannot read the individual/channel directory right now.'],
      'authorization-view-failed': ['读取授权状态失败。', 'Failed to read authorization state.'],
      'authorization-preview-failed': ['生成预览失败。', 'Failed to generate the preview.'],
      'preview-kind-invalid': ['不支持的预览类型。', 'Unsupported preview kind.'],
      'host-unreachable': ['无法连接 Host，结果无法核实。', 'The Host is unreachable; the result cannot be verified.'],
      'readback-unavailable': ['无法回读授权状态；结果尚未核实。', 'The authorization state could not be read back; the result is unverified.'],
      'call-unavailable': ['授权接口不可用。', 'The authorization interface is unavailable.'],
      'view-error': ['授权状态当前读取失败。', 'Authorization state currently failed to load.'],
      'draft-missing': ['请选择要设置的操作与模式。', 'Choose an operation and a mode.'],
      'preview-missing': ['还没有有效预览。', 'There is no valid preview yet.'],
      'preview-protected': ['该预览受保护，不会写入；请重新预览或取消。', 'This preview is protected and would not be written; preview again or cancel.'],
      'not-applied': ['Host 返回成功但没有写入任何更改；已回读核对。', 'The Host returned success but no change was applied; read back to verify.'],
      'busy': ['正在处理中，请稍候。', 'A request is already running.'],
    };
    const SH51_QA_NO_WRITE_CODES = [
      'confirmation-required', 'confirmation-token-invalid', 'preview-expired', 'preview-stale',
      'channel-changed', 'session-unavailable', 'individual-archived', 'authorization-persist-failed',
      'authorization-state-unreadable', 'authorization-state-invalid', 'authorization-directory-unavailable',
      'preview-kind-invalid', 'fish-not-found', 'channel-not-owned', 'target-required', 'view-not-found',
      'operation-unknown', 'mode-invalid', 'expiry-invalid', 'expiry-too-long', 'session-scope-required',
    ];

    const SH51_QA_STYLE = `
.sh51-qa{container-type:inline-size;container-name:sh51qa;color:var(--sh51-text);font-size:12px;line-height:1.55;min-width:0}
.sh51-qa *,.sh51-qa *::before,.sh51-qa *::after{box-sizing:border-box}
.sh51-qa--card{position:relative;margin-top:6px;padding-top:6px;border-top:1px dashed var(--sh51-border)}
.sh51-qa-bar{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;min-width:0}
.sh51-qa-bar-main{flex:1;min-width:min(100%,180px);display:flex;flex-direction:column;gap:4px}
.sh51-qa-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;color:var(--sh51-brand);margin-top:1px}
.sh51-qa-kicker{font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--sh51-muted);white-space:nowrap}
.sh51-qa-title-row{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0}
.sh51-qa-title{margin:0;font-size:15px;line-height:1.4;font-weight:700;color:var(--sh51-text)}
.sh51-qa-lead{margin:5px 0 0;font-size:12px;line-height:1.65;color:var(--sh51-muted);max-width:780px;overflow-wrap:anywhere}
.sh51-qa-summary-line{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.sh51-qa-summary{font-size:12px;line-height:1.5;color:var(--sh51-text);min-width:0;overflow-wrap:anywhere}
.sh51-qa-badges{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:3px}
.sh51-qa-badges--inline{display:inline-flex;gap:4px;margin-top:0}
.sh51-qa-toggle-wrap{display:inline-flex;flex:none;align-items:center}
.sh51-qa-live{margin-top:8px}
.sh51-qa-body{display:flex;flex-direction:column;gap:9px;margin-top:10px;min-width:0}
.sh51-qa-extended{display:flex;flex-direction:column;gap:9px;min-width:0}
.sh51-qa-head{display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap}
.sh51-qa-head-main{flex:1;min-width:min(100%,220px)}
.sh51-qa-head-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex:none}
.sh51-qa-target{display:flex;align-items:center;gap:5px 9px;flex-wrap:wrap;font-size:11.5px;line-height:1.6;color:var(--sh51-muted);min-width:0}
.sh51-qa-target b{color:var(--sh51-text);font-weight:600;overflow-wrap:anywhere}
.sh51-qa-spin-row{display:flex;align-items:center;gap:7px;font-size:11.5px;line-height:1.55;color:var(--sh51-muted)}
.sh51-qa-note-main{min-width:0;overflow-wrap:anywhere}
.sh51-qa-note-actions{display:inline-flex;align-items:center;gap:6px;margin-left:6px;flex-wrap:wrap;vertical-align:middle}
.sh51-qa-editor{margin-top:6px;border:1px solid var(--sh51-border);border-radius:14px;background:var(--sh51-surface-2);padding:12px;display:flex;flex-direction:column;gap:10px;outline:none;min-width:0}
.sh51-qa-editor:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-qa-editor-head{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap;min-width:0}
.sh51-qa-editor-title{margin:0;font-size:12.5px;line-height:1.45;font-weight:700;color:var(--sh51-text)}
.sh51-qa-editor-sub{margin:3px 0 0;font-size:11px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-qa-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,168px),1fr));gap:10px;min-width:0}
.sh51-qa-fields .sh51-field{min-width:0}
.sh51-qa-wide{grid-column:1 / -1;min-width:0}
.sh51-qa-static{border:1px solid var(--sh51-border);border-radius:9px;background:var(--sh51-bg);padding:8px 10px;font-size:12px;line-height:1.45;color:var(--sh51-text);min-height:34px;overflow-wrap:anywhere}
.sh51-qa-ruleline{display:flex;flex-direction:column;gap:3px;border:1px solid var(--sh51-border);border-radius:10px;padding:8px 10px;background:color-mix(in srgb,var(--sh51-surface) 70%,transparent);font-size:11px;line-height:1.6;color:var(--sh51-muted);min-width:0;overflow-wrap:anywhere}
.sh51-qa-ruleline b{color:var(--sh51-text);font-weight:600}
.sh51-qa-problem{font-size:11px;line-height:1.55;color:var(--sh51-warn);overflow-wrap:anywhere}
.sh51-qa-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.sh51-qa-actions-note{font-size:10.5px;line-height:1.55;color:var(--sh51-muted);flex:1;min-width:min(100%,160px);overflow-wrap:anywhere}
.sh51-qa-confirm{border:1px solid color-mix(in srgb,var(--sh51-warn) 35%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-warn) 8%,var(--sh51-surface));border-radius:11px;padding:9px 10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.sh51-qa-confirm-text{flex:1;min-width:min(100%,160px);font-size:11.5px;line-height:1.55;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-qa-preview{margin-top:2px;border:1px solid color-mix(in srgb,var(--sh51-brand) 24%,var(--sh51-border));border-radius:13px;background:var(--sh51-surface);padding:12px;display:flex;flex-direction:column;gap:9px;min-width:0}
.sh51-qa-preview-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;min-width:0}
.sh51-qa-preview-title{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12.5px;font-weight:700;line-height:1.45;color:var(--sh51-text);margin:0}
.sh51-qa-diff{margin:0;display:grid;grid-template-columns:minmax(84px,max-content) minmax(0,1fr);gap:5px 10px;font-size:11.5px;line-height:1.6}
.sh51-qa-diff dt{color:var(--sh51-muted);font-weight:600}
.sh51-qa-diff dd{margin:0;min-width:0;overflow-wrap:anywhere;color:var(--sh51-text)}
.sh51-qa-arrow{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.sh51-qa-preview-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sh51-qa-preview-note{font-size:10.5px;line-height:1.55;color:var(--sh51-muted);flex:1;min-width:min(100%,170px);overflow-wrap:anywhere}
.sh51-qa-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px;min-width:0}
.sh51-qa-item{border:1px solid var(--sh51-border);border-radius:11px;background:var(--sh51-surface);padding:9px 10px;display:flex;flex-direction:column;gap:4px;min-width:0}
.sh51-qa-item-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.sh51-qa-item-name{font-size:12px;font-weight:600;line-height:1.45;color:var(--sh51-text);min-width:0;overflow-wrap:anywhere}
.sh51-qa-source{font-size:10.5px;line-height:1.5;color:var(--sh51-muted)}
.sh51-qa-item-meta{font-size:10.5px;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-qa-details{margin:0}
.sh51-qa-details summary{cursor:pointer;font-size:11.5px;font-weight:600;color:var(--sh51-text);border-radius:6px;padding:2px 0}
.sh51-qa-details summary:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-qa-details-body{margin-top:5px;display:flex;flex-direction:column;gap:5px}
.sh51-qa-code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.5px;line-height:1.5;overflow-wrap:anywhere;color:var(--sh51-muted)}
.sh51-qa-empty-copy{margin:0;font-size:11.5px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-qa-check{display:flex;align-items:flex-start;gap:7px;font-size:11.5px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-qa-check b{color:var(--sh51-text);font-weight:600}
.sh51-qa-check svg{flex:none;margin-top:2px;color:var(--sh51-brand)}
.sh51-qa-checks{display:flex;flex-direction:column;gap:5px;min-width:0}
.sh51-qa-list-head{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:11.5px;font-weight:700;color:var(--sh51-text);margin:0}
.sh51-qa-subtle{font-size:10.5px;line-height:1.55;color:var(--sh51-muted);font-weight:400}
.sh51-qa.sh51-qa--panel{padding:14px 16px}
.sh51-qa-overlay{position:fixed;inset:0;z-index:1150;display:flex;justify-content:flex-end;background:rgba(17,26,48,.42);backdrop-filter:blur(4px);color:var(--dsw-alias-label-primary,#1f2a44);font-family:inherit;font-size:12px;line-height:1.55;-webkit-font-smoothing:antialiased;--sh51-bg:var(--dsw-alias-bg-base,#f5f7fb);--sh51-surface:var(--dsw-alias-bg-layer-1,#ffffff);--sh51-surface-2:var(--dsw-alias-bg-layer-2,#eef2f9);--sh51-overlay:var(--dsw-alias-bg-overlay,#ffffff);--sh51-border:var(--dsw-alias-border-l1,rgba(106,127,173,.18));--sh51-border-strong:var(--dsw-alias-border-l2,rgba(106,127,173,.3));--sh51-text:var(--dsw-alias-label-primary,#1f2a44);--sh51-muted:var(--dsw-alias-label-secondary,#66748f);--sh51-brand:var(--dsw-alias-brand-primary,#4c7cf3);--sh51-error:var(--dsw-alias-state-error-primary,#d14343);--sh51-idle:var(--dsw-alias-state-idle-primary,#8793a8);--sh51-ok:var(--dsw-alias-state-success-primary,#1f9d72);--sh51-warn:var(--dsw-alias-state-warn-primary,#d58a1c);--sh51-blue:#6c8ff5;--sh51-purple:#9b83ef;--sh51-radius:18px;--sh51-shadow:0 12px 34px rgba(48,72,128,.08),0 2px 8px rgba(48,72,128,.035);--sh51-shadow-strong:0 24px 70px rgba(30,48,90,.2)}
.sh51-qa-overlay *,.sh51-qa-overlay *::before,.sh51-qa-overlay *::after{box-sizing:border-box}
.sh51-qa-overlay button,.sh51-qa-overlay input,.sh51-qa-overlay select,.sh51-qa-overlay textarea{font-family:inherit}
.sh51-qa-drawer{width:min(100%,580px);height:100%;min-width:0;display:flex;flex-direction:column;background:var(--sh51-overlay);color:var(--sh51-text);border-left:1px solid var(--sh51-border);box-shadow:var(--sh51-shadow-strong);outline:none}
.sh51-qa-drawer:focus{outline:none}
.sh51-qa-drawer-head{flex:none;display:flex;align-items:flex-start;gap:12px;padding:16px 18px 12px;border-bottom:1px solid var(--sh51-border);min-width:0}
.sh51-qa-drawer-head-main{flex:1;min-width:0}
.sh51-qa-drawer-kicker{margin:0;font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--sh51-muted)}
.sh51-qa-drawer-title{margin:3px 0 0;font-size:16px;line-height:1.35;font-weight:700;color:var(--sh51-text)}
.sh51-qa-drawer-context{margin:6px 0 0;font-size:11.5px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-qa-drawer-context b{color:var(--sh51-text);font-weight:600}
.sh51-qa-drawer-close{flex:none}
.sh51-qa-drawer-body{flex:1;min-height:0;overflow-y:auto;padding:14px 18px 18px;display:flex;flex-direction:column;gap:10px;min-width:0}
.sh51-qa-drawer-foot{flex:none;padding:11px 18px 14px;border-top:1px solid var(--sh51-border);background:var(--sh51-surface);display:flex;flex-direction:column;gap:8px;min-width:0}
.sh51-qa-drawer-foot .sh51-qa-actions{width:100%}
.sh51-qa-drawer .sh51-qa-editor{margin-top:0;border:0;border-radius:0;background:transparent;padding:0;gap:10px}
.sh51-qa-apply-banner{border:1px solid color-mix(in srgb,var(--sh51-warn) 35%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-warn) 8%,var(--sh51-surface));border-radius:12px;padding:9px 11px;display:flex;align-items:flex-start;gap:9px;font-size:12px;line-height:1.6;color:var(--sh51-text);min-width:0;overflow-wrap:anywhere}
.sh51-qa-apply-banner--submitting{border-color:color-mix(in srgb,var(--sh51-brand) 35%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-brand) 7%,var(--sh51-surface))}
.sh51-qa-apply-banner-main{flex:1;min-width:0}
.sh51-qa-apply-banner-title{font-weight:700;color:var(--sh51-text)}
.sh51-qa-apply-banner-sub{font-size:11px;line-height:1.6;color:var(--sh51-muted);margin-top:2px}
.sh51-qa-apply-banner--readback{border-color:color-mix(in srgb,var(--sh51-brand) 35%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-brand) 7%,var(--sh51-surface))}
.sh51-qa-recheck{flex:none;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 18px 0;min-width:0}
.sh51-qa-recheck-hint{flex:1;min-width:min(100%,160px);font-size:11px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
@container sh51qa (max-width: 430px){
  .sh51-qa-diff{grid-template-columns:minmax(0,1fr);gap:2px}
  .sh51-qa-diff dt{margin-top:5px}
  .sh51-qa-head-actions{width:100%}
  .sh51-qa-editor{padding:10px}
}
@media (max-width:560px){
  .sh51-qa-diff{grid-template-columns:minmax(0,1fr);gap:2px}
  .sh51-qa-diff dt{margin-top:5px}
  .sh51-qa-drawer{width:100%;border-left:0}
  .sh51-qa-drawer-head{padding:13px 14px 10px}
  .sh51-qa-drawer-body{padding:12px 14px 16px}
  .sh51-qa-drawer-foot{padding:10px 14px 12px}
}
`;
    function SH51_QA_STR(lang, pair) {
      if (pair === null || pair === undefined) return '';
      if (typeof pair === 'string') return pair;
      if (Array.isArray(pair)) return pair[lang === 'zh' ? 0 : 1] || pair[0] || '';
      return pair[lang] || pair.zh || pair.en || '';
    }
    function Sh51QaText(lang, value) {
      if (value === null || value === undefined) return '';
      if (typeof value === 'string') return value;
      if (typeof value === 'number' || typeof value === 'boolean') return String(value);
      if (typeof value === 'object') {
        const picked = value[lang] ?? value.zh ?? value.en;
        return typeof picked === 'string' ? picked : '';
      }
      return '';
    }
    function Sh51QaErrorText(error, fallback = '') {
      if (!error) return fallback;
      if (typeof error === 'string') return error.replace(/\s+/g, ' ').trim().slice(0, 260) || fallback;
      if (error instanceof Error) return String(error.message || '').replace(/\s+/g, ' ').trim().slice(0, 260) || fallback;
      if (typeof error === 'object') {
        const message = typeof error.message === 'string' ? error.message : '';
        if (message.trim()) return message.replace(/\s+/g, ' ').trim().slice(0, 260);
        if (error.code) return String(error.code);
      }
      return String(error).replace(/\s+/g, ' ').trim().slice(0, 260) || fallback;
    }
    function Sh51QaCodeText(code, lang) {
      const key = String(code || '');
      const entry = SH51_QA_CODE_COPY[key];
      return entry ? SH51_QA_STR(lang, entry) : '';
    }
    function Sh51QaModeLabel(mode, lang) {
      if (mode === null || mode === undefined || mode === '') return SH51_QA_STR(lang, SH51_QA_MODE_LABELS.inherit);
      return SH51_QA_STR(lang, SH51_QA_MODE_LABELS[mode] || [String(mode), String(mode)]);
    }
    function Sh51QaSummaryModeLabel(mode, lang) {
      return SH51_QA_STR(lang, SH51_QA_SUMMARY_MODE_LABELS[mode] || SH51_QA_MODE_LABELS[mode] || [String(mode), String(mode)]);
    }
    function Sh51QaModeHelp(mode, lang) {
      const entry = SH51_QA_MODE_HELP[SH51_QA_MODES.includes(mode) ? mode : ''] || SH51_QA_MODE_HELP[''];
      return SH51_QA_STR(lang, entry);
    }
    function Sh51QaActionLabel(action, lang) {
      return SH51_QA_STR(lang, SH51_QA_ACTION_LABELS[action] || [String(action || '—'), String(action || '—')]);
    }
    function Sh51QaRuleStatusLabel(status, lang) {
      return SH51_QA_STR(lang, SH51_QA_RULE_STATUS_LABELS[status] || [String(status || 'unknown'), String(status || 'unknown')]);
    }
    function Sh51QaDecisionText(item, lang) {
      const copy = SH51_QA_STR(lang, SH51_QA_DECISION_LABELS[item && item.decision] || SH51_QA_DECISION_LABELS.unknown);
      const parts = [copy];
      if (item && item.code) parts.push(String(item.code));
      if (item && item.basis) parts.push(String(item.basis));
      return parts.join(' · ');
    }
    function Sh51QaDecisionLabel(item, lang) {
      return SH51_QA_STR(lang, SH51_QA_DECISION_LABELS[item && item.decision] || SH51_QA_DECISION_LABELS.unknown);
    }
    function Sh51QaModuleStateText(item, lang) {
      const state = (item && item.moduleState) || {};
      if (!item || item.moduleCheckKnown === false || state.allowed === null || state.allowed === undefined) {
        return lang === 'zh' ? '模块条件：未知（未知不等于允许）' : 'Module conditions: unknown (unknown is not allowed)';
      }
      if (state.allowed === true) return lang === 'zh' ? '模块条件：当前满足' : 'Module conditions: currently satisfied';
      return lang === 'zh'
        ? `模块条件：当前未满足${state.code ? `（${state.code}）` : ''}`
        : `Module conditions: not satisfied${state.code ? ` (${state.code})` : ''}`;
    }
    function Sh51QaModuleStateLabel(item, lang) {
      const state = (item && item.moduleState) || {};
      if (!item || item.moduleCheckKnown === false || state.allowed === null || state.allowed === undefined) return lang === 'zh' ? '模块条件：未知' : 'Module conditions: unknown';
      if (state.allowed === true) return lang === 'zh' ? '模块条件：满足' : 'Module conditions: satisfied';
      return lang === 'zh' ? '模块条件：未满足' : 'Module conditions: not satisfied';
    }
    function Sh51QaSupportText(support, lang) {
      switch (support) {
        case 'host-approval-required':
          return lang === 'zh'
            ? '即使长期允许，DSH 仍需在每次执行时逐次审批；中心规则只能提前禁止或记录心海决定，不能免去 Host 审批。'
            : 'Even with a long-term allow, DSH still asks for approval on every execution; a central rule can only forbid early or record Soulheart’s decision, never remove Host approval.';
        case 'module-gated':
          return lang === 'zh'
            ? '仍需模块自身的授权、受众与用途条件（例如 H/J）；control.grants 等模块条件仍会被检查，中心规则不能替代。'
            : 'The owning module’s own grant, audience and purpose conditions (e.g. H/J) still apply; module conditions such as control.grants are still checked, and a central rule cannot replace them.';
        case 'local-partial':
          return lang === 'zh'
            ? '心海只能决定本地部分；宿主/外部效果仍受限制，不能视为完全放行。'
            : 'Soulheart decides only the local part; Host/external effects remain limited — not a blanket allow.';
        case 'not-implemented':
          return lang === 'zh'
            ? '当前候选没有实际执行路径；规则不会凭空让它可执行。'
            : 'No execution path exists in this candidate; a rule cannot make it executable.';
        default:
          return lang === 'zh'
            ? '心海可决定的操作仍会先检查模块状态、受众、用途与 Host 条件（未知不等于允许）。'
            : 'Soulheart-decided operations still check module state, audience, purpose and Host conditions first (unknown is never allowed).';
      }
    }
    function Sh51QaShortLabel(label) {
      const text = typeof label === 'string' ? label.trim() : '';
      if (!text) return '';
      const short = text.replace(/[（(][^（）()]{0,48}[）)]/g, '').replace(/\s+/g, ' ').trim();
      return short || text;
    }
    function Sh51QaDateInputToMs(text) {
      if (typeof text !== 'string') return NaN;
      const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text.trim());
      if (!match) return NaN;
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const hour = Number(match[4]);
      const minute = Number(match[5]);
      const second = match[6] === undefined ? 0 : Number(match[6]);
      if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return NaN;
      const date = new Date(year, month - 1, day, hour, minute, second, 0);
      if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day
        || date.getHours() !== hour || date.getMinutes() !== minute || date.getSeconds() !== second) return NaN;
      return date.getTime();
    }
    function Sh51QaDateInput(ms) {
      if (!Number.isFinite(ms)) return '';
      const date = new Date(ms);
      if (!Number.isFinite(date.getTime())) return '';
      const pad = (value) => String(value).padStart(2, '0');
      const base = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
      if (date.getSeconds() !== 0 || date.getMilliseconds() !== 0) return `${base}:${pad(date.getSeconds())}`;
      return base;
    }
    function Sh51QaFormatTime(ms) {
      if (!Number.isFinite(ms)) return '';
      const date = new Date(ms);
      if (!Number.isFinite(date.getTime())) return '';
      const pad = (value) => String(value).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    function Sh51QaFormatUtc(ms) {
      if (!Number.isFinite(ms)) return '';
      const date = new Date(ms);
      return Number.isFinite(date.getTime()) ? date.toISOString() : '';
    }
    function Sh51QaViewToken(view) {
      if (!view) return '';
      return [view.checkedAt || '', view.revision ?? '', view.updatedAt || ''].join('|');
    }
    function Sh51QaModuleId(card) {
      return card && typeof card.moduleId === 'string' && card.moduleId ? card.moduleId : '';
    }
    function Sh51QaModuleItems(view, card) {
      const moduleId = Sh51QaModuleId(card);
      if (!moduleId || !view || view.selectionRequired === true || !Array.isArray(view.items)) return [];
      return view.items.filter((item) => item && item.module === moduleId && typeof item.operation === 'string' && item.operation);
    }
    function Sh51QaChannelList(target) {
      const list = [];
      const seen = new Set();
      if (target && Array.isArray(target.channels)) {
        for (const channel of target.channels) {
          if (!channel || typeof channel.channelKey !== 'string' || !channel.channelKey || seen.has(channel.channelKey)) continue;
          seen.add(channel.channelKey);
          list.push({
            channelKey: channel.channelKey,
            channelId: channel.channelId ?? null,
            workspaceId: channel.workspaceId ?? null,
            sessionId: channel.sessionId ?? null,
            workspaceName: channel.workspaceName ?? null,
            sessionLabel: channel.sessionLabel ?? null,
            status: channel.status ?? null,
            active: channel.status === 'active',
            live: channel.sessionLive === false ? false : (channel.sessionLive === true ? true : null),
            bound: !!(target.channelKey && target.channelKey === channel.channelKey),
          });
        }
      }
      if (target && target.channelKey && !seen.has(target.channelKey)) {
        list.push({
          channelKey: target.channelKey,
          channelId: target.channelId ?? null,
          workspaceId: target.workspaceId ?? null,
          sessionId: target.sessionId ?? null,
          workspaceName: target.workspaceName ?? null,
          sessionLabel: target.sessionLabel ?? null,
          status: 'active',
          active: true,
          live: null,
          bound: true,
          fromTarget: true,
        });
      }
      const active = list.filter((channel) => channel.active);
      const sessionUsable = active.filter((channel) => channel.live !== false);
      return { all: list, active, sessionUsable, hasActive: active.length > 0, hasSession: sessionUsable.length > 0, boundKey: target && target.channelKey ? target.channelKey : '' };
    }
    function Sh51QaChannelText(channel, lang) {
      if (!channel) return '';
      const session = channel.sessionLabel || channel.sessionId || channel.channelKey || '—';
      const workspace = channel.workspaceName || channel.workspaceId || '';
      let text = workspace ? `${session} · ${workspace}` : String(session);
      if (channel.channelKey && !channel.sessionLabel && !channel.workspaceName && !channel.sessionId) {
        const key = String(channel.channelKey);
        text = `${key.slice(0, 8)}…${key.slice(-6)}`;
      }
      if (channel.active === false) text += lang === 'zh' ? '（绑定未激活）' : ' (inactive binding)';
      if (channel.live === false) text += lang === 'zh' ? '（会话当前不活跃）' : ' (session not live)';
      if (channel.bound) text += lang === 'zh' ? '（当前绑定）' : ' (current binding)';
      return text;
    }
    function Sh51QaChannelByKey(target, key) {
      if (!key) return null;
      const list = Sh51QaChannelList(target).all;
      return list.find((channel) => channel.channelKey === key) || null;
    }
    function Sh51QaChannelOptions(draft, target) {
      const info = Sh51QaChannelList(target);
      const base = draft && draft.mode === 'session' ? info.sessionUsable : info.active;
      const options = base.slice();
      if (draft && draft.channelKey && !options.some((channel) => channel.channelKey === draft.channelKey)) {
        const existing = info.all.find((channel) => channel.channelKey === draft.channelKey);
        options.push(existing || { channelKey: draft.channelKey, active: false, live: null, bound: false, synthetic: true });
      }
      return { info, base, options, usableKeys: new Set(base.map((channel) => channel.channelKey)) };
    }
    function Sh51QaDraftKey(draft) {
      if (!draft) return '';
      const mode = SH51_QA_MODES.includes(draft.mode) ? draft.mode : '';
      const scope = mode === 'session' ? 'channel' : (draft.scope === 'channel' ? 'channel' : 'individual');
      return JSON.stringify([
        draft.operation || '',
        mode,
        scope,
        scope === 'channel' ? (draft.channelKey || '') : '',
        mode === 'timed' ? (draft.expiryText || '') : '',
      ]);
    }
    function Sh51QaDraftForItem(item, target) {
      const operation = item && item.operation ? item.operation : '';
      const mode = item && SH51_QA_MODES.includes(item.ruleMode) ? item.ruleMode : '';
      const channels = Sh51QaChannelList(target);
      let scope = 'individual';
      let channelKey = '';
      if (mode) {
        if (item.channelKey) { scope = 'channel'; channelKey = item.channelKey; } else scope = 'individual';
      } else if (target && target.channelKey && channels.active.some((channel) => channel.channelKey === target.channelKey)) {
        scope = 'channel';
        channelKey = target.channelKey;
      }
      if (mode === 'session') {
        scope = 'channel';
        if (channelKey && channels.sessionUsable.some((channel) => channel.channelKey === channelKey)) {
          /* keep the rule's channel */
        } else if (target && target.channelKey && channels.sessionUsable.some((channel) => channel.channelKey === target.channelKey)) {
          channelKey = target.channelKey;
        } else if (channels.sessionUsable.length === 1) {
          channelKey = channels.sessionUsable[0].channelKey;
        } else if (channels.sessionUsable.length === 0) {
          channelKey = '';
        } else if (channelKey && !channels.sessionUsable.some((channel) => channel.channelKey === channelKey)) {
          channelKey = '';
        }
      }
      let expiryText = '';
      if (mode === 'timed' && Number.isFinite(item && item.expiresAtUtcMs)) expiryText = Sh51QaDateInput(item.expiresAtUtcMs);
      return { operation, mode, expiryText, scope, channelKey: scope === 'channel' ? channelKey : '' };
    }
    function Sh51QaSeedDraft(items, previousOperation, target) {
      const list = Array.isArray(items) ? items : [];
      if (list.length === 0) return null;
      let item = previousOperation ? list.find((entry) => entry.operation === previousOperation) : null;
      if (!item) item = list.find((entry) => SH51_QA_MODES.includes(entry.ruleMode)) || list[0];
      return Sh51QaDraftForItem(item, target);
    }
    function Sh51QaValidateDraft({ draft, items, target, nowMs }) {
      const now = Number.isFinite(nowMs) ? nowMs : Date.now();
      if (!target || !target.individualId) return { ok: false, code: 'target-required' };
      if (!draft || !Array.isArray(items)) return { ok: false, code: 'draft-missing' };
      const item = items.find((entry) => entry && entry.operation === draft.operation) || null;
      if (!item) return { ok: false, code: 'operation-unavailable' };
      if (!draft.mode) return { ok: false, code: 'mode-required' };
      if (!SH51_QA_MODES.includes(draft.mode)) return { ok: false, code: 'mode-invalid' };
      const channels = Sh51QaChannelList(target);
      const selected = draft.channelKey || '';
      if (draft.mode === 'session') {
        if (!channels.hasSession) return { ok: false, code: 'session-channel-required' };
        if (draft.scope !== 'channel' || !selected) return { ok: false, code: 'channel-required' };
        const channel = channels.sessionUsable.find((entry) => entry.channelKey === selected);
        if (!channel) {
          const any = channels.all.find((entry) => entry.channelKey === selected);
          if (!any) return { ok: false, code: 'channel-inactive' };
          if (!any.active) return { ok: false, code: 'channel-inactive' };
          return { ok: false, code: 'session-channel-not-live' };
        }
      } else if (draft.scope === 'channel') {
        if (!selected) return { ok: false, code: 'channel-required' };
        if (!channels.active.some((entry) => entry.channelKey === selected)) return { ok: false, code: 'channel-inactive' };
      }
      const channelKey = draft.mode === 'session' || draft.scope === 'channel' ? selected : null;
      if (draft.mode === 'timed') {
        if (!draft.expiryText) return { ok: false, code: 'expiry-required' };
        const expiry = Sh51QaDateInputToMs(draft.expiryText);
        if (!Number.isFinite(expiry)) return { ok: false, code: 'expiry-invalid' };
        if (expiry <= now) return { ok: false, code: 'expiry-past' };
        if (expiry - now > SH51_QA_MAX_EXPIRY_MS) return { ok: false, code: 'expiry-too-long' };
        return { ok: true, code: '', expiresAtUtcMs: expiry, channelKey };
      }
      return { ok: true, code: '', expiresAtUtcMs: null, channelKey };
    }
    function Sh51QaViewSignature(view, operation, scopeKey) {
      if (!view || view.selectionRequired === true || !view.target) return '';
      const item = (Array.isArray(view.items) ? view.items : []).find((entry) => entry && entry.operation === operation) || null;
      return JSON.stringify([
        String(scopeKey ?? ''),
        Sh51QaViewToken(view),
        view.target.individualId || '',
        view.target.channelKey || '',
        view.target.status || '',
        operation || '',
        item && SH51_QA_MODES.includes(item.ruleMode) ? item.ruleMode : '',
        item ? (item.expiresAtUtcMs ?? null) : null,
        item ? (item.channelKey || '') : '',
        item ? (item.ruleId || '') : '',
      ]);
    }
    function Sh51QaRuleScopeText(item, lang) {
      if (!item || !SH51_QA_MODES.includes(item.ruleMode)) return lang === 'zh' ? '无中心规则' : 'No central rule';
      return item.channelKey
        ? (lang === 'zh' ? '通道级规则' : 'Channel-specific rule')
        : (lang === 'zh' ? '个体级规则' : 'Individual-level rule');
    }
    function Sh51QaPreviewStale({ preview, view, draft, items, target, scopeKey, nowMs }) {
      const now = Number.isFinite(nowMs) ? nowMs : Date.now();
      if (!preview || !preview.raw) return { ok: false, code: 'preview-missing', applicable: false };
      if (preview.scopeKey !== scopeKey) return { ok: false, code: 'scope-changed', applicable: false };
      if (!view || view.selectionRequired === true || !view.target) return { ok: false, code: 'view-unavailable', applicable: false };
      if (!target || !target.individualId) return { ok: false, code: 'target-changed', applicable: false };
      if (target.individualId !== preview.identity || target.status === 'archived') return { ok: false, code: 'target-changed', applicable: false };
      if (view.target.individualId && view.target.individualId !== preview.identity) return { ok: false, code: 'target-changed', applicable: false };
      if (!draft) return { ok: false, code: 'draft-changed', applicable: false };
      if (Sh51QaDraftKey(draft) !== preview.draftKey) return { ok: false, code: 'draft-changed', applicable: false };
      if (preview.viewToken !== Sh51QaViewToken(view)) return { ok: false, code: 'reload', applicable: false };
      const item = (Array.isArray(items) ? items : []).find((entry) => entry && entry.operation === draft.operation) || null;
      if (!item) return { ok: false, code: 'operation-changed', applicable: false };
      if (preview.signature !== Sh51QaViewSignature(view, draft.operation, scopeKey)) return { ok: false, code: 'view-changed', applicable: false };
      const validation = Sh51QaValidateDraft({ draft, items, target, nowMs: now });
      if (!validation.ok) {
        return { ok: false, code: validation.code === 'expiry-past' ? 'expiry-past' : (`draft-invalid:${validation.code}`), applicable: false };
      }
      const raw = preview.raw;
      if (raw.kind !== 'set-rule' || !Array.isArray(raw.items) || raw.items.length !== 1) return { ok: false, code: 'preview-malformed', applicable: false };
      const diff = raw.items[0];
      if (!diff || typeof diff !== 'object' || diff.operation !== draft.operation) return { ok: false, code: 'preview-malformed', applicable: false };
      if ((diff.channelKey || null) !== (validation.channelKey || null)) return { ok: false, code: 'preview-malformed', applicable: false };
      if (diff.requestedMode !== draft.mode) return { ok: false, code: 'preview-malformed', applicable: false };
      if (!raw.target || raw.target.individualId !== target.individualId) return { ok: false, code: 'preview-malformed', applicable: false };
      if (validation.channelKey && (raw.target.channelKey || null) !== validation.channelKey) return { ok: false, code: 'preview-malformed', applicable: false };
      if (!diff.blocked && diff.action !== 'blocked') {
        const expectedExpiry = validation.expiresAtUtcMs ?? null;
        if ((diff.expiresAtUtcMs ?? null) !== expectedExpiry) return { ok: false, code: 'preview-malformed', applicable: false };
      }
      if (!Number.isFinite(raw.expiresAtUtcMs) || raw.expiresAtUtcMs <= now) return { ok: false, code: 'preview-expired', applicable: false };
      if (typeof raw.previewId !== 'string' || !raw.previewId || typeof raw.confirmationToken !== 'string' || !raw.confirmationToken) {
        return { ok: false, code: 'preview-malformed', applicable: false };
      }
      if (diff.action === 'blocked' || diff.protected === true || diff.action === 'revoke') return { ok: true, code: 'preview-protected', applicable: false };
      return { ok: true, code: '', applicable: true };
    }
    function Sh51QaPreviewStaleText(code, lang) {
      const key = String(code || '');
      const zh = lang === 'zh';
      if (key === 'preview-expired') return zh ? '预览已过期，尚未写入；请重新预览后再保存并应用。' : 'The preview expired and nothing was written; preview again before saving and applying.';
      if (key === 'reload' || key === 'view-changed') return zh ? '授权状态已重新读取或发生变化，旧预览已失效；请重新预览后再保存并应用。' : 'Authorization state was reloaded or changed; the old preview is void. Preview again before saving and applying.';
      if (key === 'target-changed') return zh ? '目标个体或归档状态已变化，旧预览已失效；请重新预览。' : 'The target individual or its archived state changed; the old preview is void. Preview again.';
      if (key === 'scope-changed') return zh ? '作用域（scopeKey）已变化，旧预览已失效；请重新预览。' : 'The scope (scopeKey) changed; the old preview is void. Preview again.';
      if (key === 'draft-changed') return zh ? '设置已修改，旧预览已失效；请重新预览后再保存并应用。' : 'Settings changed; the old preview is void. Preview again before saving and applying.';
      if (key === 'expiry-past') return zh ? '限时截止时间已过，旧预览已失效；请选择未来时间并重新预览。' : 'The expiry time has passed; the old preview is void. Choose a future time and preview again.';
      if (key === 'operation-changed') return zh ? '所选操作已变化，旧预览已失效；请重新预览。' : 'The selected operation changed; the old preview is void. Preview again.';
      if (key === 'view-unavailable') return zh ? '授权状态当前不可读取，旧预览已作废；请重新读取后再预览。' : 'Authorization state is unavailable; the old preview is void. Reload, then preview again.';
      if (key === 'preview-malformed') return zh ? '预览返回与当前选择不一致，已作废；请重新预览。' : 'The preview does not match the current selection and was voided; preview again.';
      if (key.startsWith('draft-invalid:')) {
        const inner = Sh51QaCodeText(key.slice('draft-invalid:'.length), lang);
        return zh ? `当前设置不再有效${inner ? `（${inner}）` : ''}；旧预览已失效，请修正后重新预览。` : `The current settings are no longer valid${inner ? ` (${inner})` : ''}; the old preview is void. Fix and preview again.`;
      }
      return zh ? '旧预览已失效；请重新预览后再保存并应用。' : 'The old preview is void; preview again before saving and applying.';
    }
    function Sh51QaReadbackRule(view, pending) {
      const rules = view && Array.isArray(view.rules) ? view.rules : [];
      if (!pending || !pending.operation) return null;
      const channelKey = pending.channelKey || null;
      return rules.find((rule) => rule && !rule.revokedAt && rule.operation === pending.operation
        && (rule.channelKey ?? null) === channelKey && rule.mode === pending.mode
        && (pending.mode !== 'timed' || (rule.expiresAtUtcMs ?? null) === (pending.expiresAtUtcMs ?? null))) || null;
    }
    function Sh51QaApplyUnknown(code, result) {
      if (result && result.persisted === false) return false;
      const key = String(code || '');
      if (key === 'preview-not-found') return true;
      return !SH51_QA_NO_WRITE_CODES.includes(key);
    }
    /* R1 in-memory apply ledger. No private content and no persistence. */
    function Sh51QaApplyKey(identity, operation, channelKey) {
      return JSON.stringify([String(identity || ''), String(operation || ''), String(channelKey || '')]);
    }
    function Sh51QaApplyEffective(record, nowMs) {
      if (!record) return '';
      const now = Number.isFinite(nowMs) ? nowMs : Date.now();
      if (record.status === 'inflight' && now >= record.boundAt) return 'unknown';
      return record.status || '';
    }
    function Sh51QaApplyRecords(identity, nowMs) {
      if (!identity) return [];
      const now = Number.isFinite(nowMs) ? nowMs : Date.now();
      const output = [];
      for (const record of SH51_QA_APPLY_LEDGER.values()) {
        if (!record || record.identity !== identity) continue;
        output.push({ ...record, effective: Sh51QaApplyEffective(record, now) });
      }
      return output;
    }
    function Sh51QaApplyPhase(identity, nowMs) {
      if (!identity) return '';
      let pending = false;
      for (const record of SH51_QA_APPLY_LEDGER.values()) {
        if (!record || record.identity !== identity) continue;
        const effective = Sh51QaApplyEffective(record, nowMs);
        if (effective === 'inflight') return 'inflight';
        if (effective === 'unknown') pending = true;
      }
      return pending ? 'pending' : '';
    }
    function Sh51QaApplyNotify() {
      for (const listener of [...SH51_QA_APPLY_LISTENERS]) {
        try { listener(); } catch { /* a listener is best-effort */ }
      }
    }
    function Sh51QaApplyPut(record) {
      if (!record || !record.key) return;
      SH51_QA_APPLY_LEDGER.set(record.key, record);
      Sh51QaApplyNotify();
    }
    function Sh51QaApplyDrop(key) {
      if (SH51_QA_APPLY_LEDGER.delete(key)) Sh51QaApplyNotify();
    }
    function Sh51QaApplyRecord(key) {
      return SH51_QA_APPLY_LEDGER.get(key) || null;
    }
    function Sh51QaRuleMatchesRecord(view, record) {
      if (!view || view.selectionRequired === true || !view.target) return false;
      if (view.target.individualId !== record.identity) return false;
      return !!Sh51QaReadbackRule(view, {
        operation: record.operation, mode: record.mode,
        expiresAtUtcMs: record.expiresAtUtcMs ?? null, channelKey: record.channelKey || null,
      });
    }
    function Sh51QaScrollSnapshot(trigger) {
      const win = typeof window !== 'undefined' ? window : null;
      const doc = typeof document !== 'undefined' ? document : null;
      let container = null;
      let node = trigger && typeof trigger.closest === 'function' ? trigger : null;
      while (node && (!doc || node !== doc.body)) {
        let scrollable = false;
        try {
          const style = win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(node) : null;
          const overflow = style ? String(style.overflowY || style.overflow || '') : '';
          scrollable = (node.scrollHeight > node.clientHeight + 1) && (/(auto|scroll|overlay)/.test(overflow) || String(node.className || '').includes('sh51-root'));
        } catch { scrollable = false; }
        if (scrollable) { container = node; break; }
        node = node.parentElement || null;
      }
      return {
        winX: win ? (win.scrollX || win.pageXOffset || 0) : 0,
        winY: win ? (win.scrollY || win.pageYOffset || 0) : 0,
        container,
        containerTop: container ? (container.scrollTop || 0) : 0,
        containerLeft: container ? (container.scrollLeft || 0) : 0,
        target: trigger || null,
      };
    }
    function Sh51QaRestoreScroll(snapshot) {
      if (!snapshot) return;
      const win = typeof window !== 'undefined' ? window : null;
      if (win && typeof win.scrollTo === 'function') {
        try { win.scrollTo(snapshot.winX || 0, snapshot.winY || 0); } catch { /* best effort */ }
      }
      if (snapshot.container) {
        try {
          snapshot.container.scrollTop = snapshot.containerTop || 0;
          snapshot.container.scrollLeft = snapshot.containerLeft || 0;
        } catch { /* best effort */ }
      }
    }
    function Sh51QaRuleSummary(items, lang) {
      const list = Array.isArray(items) ? items : [];
      if (list.length === 0) return null;
      const rows = list.map((item) => {
        const label = Sh51QaText(lang, item && item.label) || (item && item.operation) || '';
        const mode = item && SH51_QA_MODES.includes(item.ruleMode) ? item.ruleMode : '';
        return {
          operation: item && item.operation ? item.operation : '',
          label,
          short: Sh51QaShortLabel(label) || label,
          mode,
          modeLabel: mode ? Sh51QaSummaryModeLabel(mode, lang) : '',
          configured: !!mode,
          scope: mode ? (item.channelKey ? 'channel' : 'individual') : 'none',
          support: item && item.support ? item.support : 'unknown',
          status: item && item.status ? item.status : '',
          decision: item && item.decision ? item.decision : '',
          code: item && item.code ? item.code : '',
        };
      });
      const configured = rows.filter((row) => row.configured);
      const modes = [...new Set(configured.map((row) => row.mode))];
      const total = rows.length;
      const scopeValues = [...new Set(configured.map((row) => row.scope))];
      const scope = configured.length === 0 ? 'none' : (scopeValues.length === 1 ? scopeValues[0] : 'mixed');
      const attentionStatuses = ['paused', 'expired', 'needs-review', 'unknown', 'not-authorized', 'suspended', 'host-limited', 'audience-limited', 'purpose-limited', 'needs-confirmation'];
      const attention = configured.filter((row) => row.mode !== 'ask' && row.mode !== 'forbid' && attentionStatuses.includes(row.status)).length;
      const hasHost = rows.some((row) => row.support === 'host-approval-required');
      const hasModule = rows.some((row) => row.support === 'module-gated');
      const hasPartial = rows.some((row) => row.support === 'local-partial');
      const hasMissing = rows.some((row) => row.support === 'not-implemented');
      let state = 'unconfigured';
      let badge = '';
      let tone = 'neutral';
      let detail = '';
      let shortDetail = '';
      let tinyDetail = '';
      if (configured.length === 0) {
        state = 'unconfigured';
        badge = lang === 'zh' ? '未配置' : 'Not configured';
        tone = 'neutral';
        detail = lang === 'zh' ? '沿用模块授权（无中心规则）' : 'Module authorization applies (no central rule)';
        shortDetail = detail;
        tinyDetail = lang === 'zh' ? '沿用模块授权' : 'Module authorization applies';
      } else if (configured.length === total && modes.length === 1) {
        state = 'uniform';
        badge = Sh51QaSummaryModeLabel(modes[0], lang);
        tone = modes[0] === 'forbid' ? 'error' : (modes[0] === 'ask' ? 'warn' : 'brand');
        detail = lang === 'zh' ? `全部 ${total} 项` : `All ${total} item(s)`;
        shortDetail = detail;
        tinyDetail = detail;
      } else {
        state = 'mixed';
        badge = lang === 'zh' ? '自定义' : 'Custom';
        tone = 'brand';
        const segments = configured.map((row) => `${row.short} · ${row.modeLabel}`);
        const missing = total - configured.length;
        const tail = missing > 0 ? (lang === 'zh' ? `其余 ${missing} 项未配置` : `${missing} more not configured`) : '';
        detail = segments.concat(tail ? [tail] : []).join(' / ');
        shortDetail = segments.slice(0, 3).join(' / ') + (segments.length > 3 ? ` +${segments.length - 3}` : '') + (tail ? ` / ${tail}` : '');
        const rest = Math.max(0, segments.length - 2) + missing;
        tinyDetail = segments.slice(0, 2).join(' / ') + (rest > 0 ? ` +${rest}` : '');
      }
      return { state, badge, tone, detail, shortDetail, tinyDetail, rows, configuredCount: configured.length, total, modes, scope, attention, hasHost, hasModule, hasPartial, hasMissing };
    }
    function Sh51QaClaimOpen(instanceId) {
      /* R1: a submit in flight can never be replaced. Other drawers may be
         replaced only when clean, or when their write is already pending
         verification (the root has already offered safe exit). */
      for (const [id, entry] of SH51_QA_EDITORS) {
        if (id === instanceId) continue;
        if (typeof entry.isSubmitting === 'function' && entry.isSubmitting()) return false;
      }
      for (const [id, entry] of SH51_QA_EDITORS) {
        if (id === instanceId) continue;
        if (typeof entry.canReplace === 'function' && !entry.canReplace()) return false;
      }
      for (const [id, entry] of SH51_QA_EDITORS) {
        if (id === instanceId) continue;
        try { if (typeof entry.closeForReplacement === 'function') entry.closeForReplacement(); } catch { /* another editor closing is best effort */ }
      }
      return true;
    }
    function Sh51QaRunAction(requestAction, action) {
      if (typeof action !== 'function') return;
      if (typeof requestAction === 'function') {
        try {
          const result = requestAction(action);
          if (result && typeof result.catch === 'function') result.catch(() => {});
        } catch { /* the root guard owns failure reporting */ }
        return;
      }
      try { action(); } catch { /* navigation errors belong to the owner */ }
    }
    function Sh51QaFocusNode(ref) {
      const node = ref && ref.current;
      if (!node) return;
      let target = node;
      if (typeof node.focus !== 'function' || (node.tagName && !['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A'].includes(String(node.tagName).toUpperCase()) && !node.hasAttribute('tabindex'))) {
        target = typeof node.querySelector === 'function' ? node.querySelector('button:not([disabled]),select:not([disabled]),input:not([disabled]),[tabindex]') : null;
      }
      if (target && typeof target.focus === 'function') { try { target.focus(); } catch { /* focus is best effort */ } }
    }

    function Sh51QaController(props) {
      const { card, data, call, auth, authLoading, authError, reloadAuth, registerEditorGuard, requestAction, scopeKey, surface, onRefresh, onOpenModule, onNeedTarget } = props;
      const lang = props.lang === 'zh' ? 'zh' : 'en';
      const L = (zh, en) => (lang === 'zh' ? zh : en);
      const instanceSeqRef = React.useRef(null);
      if (instanceSeqRef.current === null) { SH51_QA_INSTANCE_SEQ.value += 1; instanceSeqRef.current = SH51_QA_INSTANCE_SEQ.value; }
      const useIdResult = typeof React.useId === 'function' ? React.useId() : `fallback-${instanceSeqRef.current}`;
      const instanceId = `${String(useIdResult)}:${instanceSeqRef.current}`;
      const domId = `sh51qa-${instanceSeqRef.current}-${String(useIdResult).replace(/[^A-Za-z0-9_-]/g, '')}`;
      const editorId = `${domId}-editor`;
      const editorTitleId = `${domId}-editor-title`;
      const hintId = `${domId}-hint`;

      const wrappedAuth = !!(auth && typeof auth === 'object' && !Array.isArray(auth)
        && Object.prototype.hasOwnProperty.call(auth, 'view')
        && !Object.prototype.hasOwnProperty.call(auth, 'items')
        && !Object.prototype.hasOwnProperty.call(auth, 'target'));
      const rawAuthView = wrappedAuth ? (auth.view || null) : (auth || null);
      const viewCandidate = rawAuthView && typeof rawAuthView === 'object' && rawAuthView.ok !== false ? rawAuthView : null;
      const hookLoading = wrappedAuth && auth.loading === true;
      const loading = authLoading === true || hookLoading;
      const propError = Sh51QaErrorText(authError, '');
      const hookError = wrappedAuth ? Sh51QaErrorText(auth.error, '') : '';
      const viewError = !viewCandidate && rawAuthView && typeof rawAuthView === 'object' && rawAuthView.code ? String(rawAuthView.code) : '';
      const error = propError || hookError || viewError;
      const targetRequiredProp = wrappedAuth && auth.targetRequired === true;
      const hookTargetKey = wrappedAuth && typeof auth.targetKey === 'string' ? auth.targetKey : '';
      const reloadFn = typeof reloadAuth === 'function' ? reloadAuth : (wrappedAuth && typeof auth.reload === 'function' ? auth.reload : null);
      const callable = typeof call === 'function';

      const stickyRef = React.useRef(null);
      const sticky = stickyRef.current;
      const stickyMatches = !!sticky && (!hookTargetKey || !sticky.requestKey || sticky.requestKey === hookTargetKey);
      const stickyUsable = !!sticky && stickyMatches && !viewCandidate && (loading || !!error);
      const view = viewCandidate || (stickyUsable ? sticky.view : null);
      const selectionRequired = !!view && (view.selectionRequired === true || !view.target || !view.target.individualId);
      const targetRequired = targetRequiredProp || selectionRequired;
      const awaiting = !view && !loading && !error && !targetRequired;
      const target = !selectionRequired && view && view.target ? view.target : null;
      const identity = target && typeof target.individualId === 'string' ? target.individualId : '';
      const archived = !!(target && target.status === 'archived');
      const viewToken = view ? Sh51QaViewToken(view) : '';
      const items = Sh51QaModuleItems(view, card);
      const hasItems = items.length > 0;
      const hasView = !!view && !selectionRequired;
      const ready = !!viewCandidate && !loading && !error && !targetRequired;
      const canEdit = callable && ready && !!target && !archived && hasItems;
      const moduleName = Sh51QaText(lang, card && card.name) || L('模块', 'Module');
      const targetName = target ? (Sh51QaText(lang, target.label) || L('未命名个体', 'Unnamed individual')) : '';
      const targetShort = target && target.individualId ? String(target.individualId).slice(-6) : '';
      const targetChannels = target ? Sh51QaChannelList(target) : null;
      const targetChannel = target && target.channelKey ? (targetChannels.all.find((channel) => channel.channelKey === target.channelKey) || null) : null;
      const targetChannelText = targetChannel ? Sh51QaChannelText(targetChannel, lang) : (target && target.channelKey ? String(target.channelKey) : '');
      const pauseGlobal = !!(view && view.pause && view.pause.global && view.pause.global.active === true);
      const pauseIndividual = !!(view && view.pause && view.pause.individual && view.pause.individual.active === true);
      const pauseActive = pauseGlobal || pauseIndividual;
      const hostNote = view && view.hostApproval && view.hostApproval.note ? Sh51QaText(lang, view.hostApproval.note) : '';
      const summary = Sh51QaRuleSummary(items, lang);
      const reloadAvailable = typeof reloadFn === 'function';
      const hasTargetEntry = typeof onNeedTarget === 'function' || typeof onOpenModule === 'function';
      const moduleEntryAvailable = typeof onOpenModule === 'function';

      const [editorOpen, setEditorOpen] = React.useState(false);
      const [draft, setDraft] = React.useState(null);
      const [baseline, setBaseline] = React.useState(null);
      const [preview, setPreview] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [notice, setNotice] = React.useState(null);
      const [staleNote, setStaleNote] = React.useState('');
      const [confirmClose, setConfirmClose] = React.useState(false);
      const [pendingReadback, setPendingReadback] = React.useState(null);
      const [ledgerTick, setLedgerTick] = React.useState(0);
      const [leaveWait, setLeaveWait] = React.useState(false);

      const openRef = React.useRef(editorOpen);
      const busyRef = React.useRef(false);
      const busyOwnerRef = React.useRef('');
      const dirtyRef = React.useRef(false);
      const draftRef = React.useRef(draft);
      const baselineRef = React.useRef(baseline);
      const previewRef = React.useRef(preview);
      const itemsRef = React.useRef(items);
      const targetRef = React.useRef(target);
      const viewRef = React.useRef(view);
      const rawViewRef = React.useRef(viewCandidate);
      const scopeKeyRef = React.useRef(scopeKey);
      const loadingRef = React.useRef(loading);
      const errorRef = React.useRef(error);
      const callableRef = React.useRef(callable);
      const callRef = React.useRef(call);
      const langRef = React.useRef(lang);
      const reloadRef = React.useRef(reloadFn);
      const refreshOuterRef = React.useRef(typeof onRefresh === 'function' ? onRefresh : null);
      const registerRef = React.useRef(registerEditorGuard);
      const requestActionRef = React.useRef(requestAction);
      const onOpenModuleRef = React.useRef(onOpenModule);
      const onNeedTargetRef = React.useRef(onNeedTarget);
      const epochRef = React.useRef(0);
      const previewSeqRef = React.useRef(0);
      const mountedRef = React.useRef(true);
      const previewPromiseRef = React.useRef(null);
      const applyPromiseRef = React.useRef(null);
      const pendingReadbackRef = React.useRef(null);
      const leaveWaitRef = React.useRef(false);
      const leaveGateRef = React.useRef(null);
      const noticeRef = React.useRef(notice);
      const noticeSeqRef = React.useRef(0);
      const lastOperationRef = React.useRef('');
      const returnFocusRef = React.useRef(false);
      const triggerRef = React.useRef(null);
      const editorRef = React.useRef(null);
      const keepBtnRef = React.useRef(null);
      const wasOpenRef = React.useRef(false);
      const prevConfirmRef = React.useRef(false);
      const resetKeyRef = React.useRef(null);
      const guardRef = React.useRef(null);
      const drawerRef = React.useRef(null);
      const scrollSnapRef = React.useRef(null);
      const identityRef = React.useRef('');

      openRef.current = editorOpen;
      draftRef.current = draft;
      baselineRef.current = baseline;
      previewRef.current = preview;
      itemsRef.current = items;
      targetRef.current = target;
      viewRef.current = view;
      rawViewRef.current = viewCandidate;
      scopeKeyRef.current = scopeKey;
      loadingRef.current = loading;
      errorRef.current = error;
      callableRef.current = callable;
      callRef.current = call;
      langRef.current = lang;
      reloadRef.current = reloadFn;
      refreshOuterRef.current = typeof onRefresh === 'function' ? onRefresh : null;
      registerRef.current = registerEditorGuard;
      requestActionRef.current = requestAction;
      onOpenModuleRef.current = onOpenModule;
      onNeedTargetRef.current = onNeedTarget;
      noticeRef.current = notice;
      identityRef.current = identity;

      const draftKey = draft ? Sh51QaDraftKey(draft) : '';
      const draftModified = !!draft && baseline !== null && draftKey !== baseline;
      const previewState = preview
        ? Sh51QaPreviewStale({ preview, view, draft, items, target, scopeKey, nowMs: Date.now() })
        : { ok: false, code: 'preview-missing', applicable: false };
      const previewPending = !!(preview && previewState.ok);
      const dirty = editorOpen && (draftModified || previewPending);
      dirtyRef.current = dirty;
      const draftValidation = draft && ready
        ? Sh51QaValidateDraft({ draft, items, target, nowMs: Date.now() })
        : { ok: false, code: draft ? (draft.mode ? 'view-error' : 'mode-required') : 'mode-required' };
      const draftProblem = !draft ? ''
        : (!draft.mode ? Sh51QaCodeText('mode-required', lang)
          : (!ready ? '' : (draftValidation.ok ? '' : (Sh51QaCodeText(draftValidation.code, lang) || draftValidation.code))));
      const itemForDraft = draft ? (items.find((entry) => entry && entry.operation === draft.operation) || null) : null;
      const channelsInfo = target ? Sh51QaChannelList(target) : { all: [], active: [], sessionUsable: [], hasActive: false, hasSession: false, boundKey: '' };
      const previewRawItem = preview && preview.raw && Array.isArray(preview.raw.items) ? preview.raw.items[0] : null;
      const previewAction = previewRawItem ? previewRawItem.action : '';
      const previewUsable = !!(preview && previewState.ok);
      const previewApplicable = previewUsable && previewState.applicable !== false;
      const identityPhase = identity ? Sh51QaApplyPhase(identity) : '';
      const identityRecords = identity ? Sh51QaApplyRecords(identity) : [];
      const submitting = identityPhase === 'inflight';
      const pendingVerification = identityPhase === 'pending';
      const readbackWaiting = leaveWait === true;
      const readbackIssueRecord = identityRecords.find((record) => record.effective === 'unknown' && record.readbackIssue) || null;
      const readbackIssue = readbackIssueRecord ? String(readbackIssueRecord.readbackIssue) : '';
      const previewPendingRecord = preview
        ? (identityRecords.find((record) => record.effective === 'unknown'
          && record.operation === preview.operation
          && (record.channelKey || null) === (preview.channelKey || null)) || null)
        : null;
      const canPreview = callable && ready && !!target && !archived && hasItems && !!draft && draftValidation.ok && !busy && !submitting && !readbackWaiting && editorOpen;
      const canApplyPreview = callable && ready && !!target && !archived && hasItems && previewApplicable && previewAction !== 'none'
        && !(previewRawItem && previewRawItem.protected === true) && !busy && !submitting && !readbackWaiting && !previewPendingRecord && editorOpen;
      const editorVisible = editorOpen && hasItems && hasView && !!target && !selectionRequired;
      const triggerVisible = editorVisible || canEdit || (hasView && hasItems && !!target && !archived);
      const showTargetEntry = targetRequired && hasTargetEntry;
      const targetEntryLabel = typeof onNeedTarget === 'function'
        ? L('选择个体/查看对象', 'Choose individual/view')
        : L('打开总控台', 'Open control centre');

      if (!guardRef.current) {
        guardRef.current = {
          isDirty: () => dirtyRef.current,
          isSubmitting: () => Sh51QaApplyPhase(identityRef.current) === 'inflight',
          isPendingVerification: () => Sh51QaApplyPhase(identityRef.current) === 'pending',
          saveAndLeave: () => (typeof saveAndLeave === 'function' ? saveAndLeave() : Promise.resolve({ ok: false, stay: true, reason: '' })),
          discard: () => { if (typeof discard === 'function') return discard(); return false; },
        };
      }

      function nextNoticeId() {
        noticeSeqRef.current += 1;
        return noticeSeqRef.current;
      }
      function setNoticeNow(tone, text, code, id) {
        setNotice({ id: id || nextNoticeId(), tone, text, ...(code ? { code } : {}) });
      }
      function releaseOwnGuard() {
        if (SH51_QA_GUARD.owner !== instanceId) return;
        SH51_QA_GUARD.owner = null;
        const reg = registerRef.current;
        if (typeof reg === 'function') { try { reg(null); } catch { /* the root may be unmounting */ } }
      }
      function markCleanForLeave() {
        dirtyRef.current = false;
        SH51_QA_EDITORS.delete(instanceId);
        releaseOwnGuard();
      }
      function leaveGateActive() {
        const gate = leaveGateRef.current;
        return !!(gate && !gate.settled);
      }
      function settleLeaveGate(kind) {
        const gate = leaveGateRef.current;
        if (!gate || gate.settled || typeof gate.settle !== 'function') return;
        try { gate.settle(kind); } catch { /* the pending prompt/ledger state still records the issue */ }
      }
      function invalidatePreview(code) {
        previewRef.current = null;
        setPreview(null);
        setStaleNote(Sh51QaPreviewStaleText(code, langRef.current));
      }
      function closeEditor(returnFocus, options) {
        const opts = options || {};
        if (!opts.force && (Sh51QaApplyPhase(identityRef.current) === 'inflight' || leaveGateActive())) return false;
        if (leaveGateActive()) settleLeaveGate('closed');
        leaveWaitRef.current = false;
        setLeaveWait(false);
        returnFocusRef.current = returnFocus === true;
        if (returnFocus === true) Sh51QaRestoreScroll(scrollSnapRef.current);
        scrollSnapRef.current = null;
        openRef.current = false;
        dirtyRef.current = false;
        SH51_QA_EDITORS.delete(instanceId);
        releaseOwnGuard();
        draftRef.current = null;
        baselineRef.current = null;
        previewRef.current = null;
        setEditorOpen(false);
        setDraft(null);
        setBaseline(null);
        setPreview(null);
        setConfirmClose(false);
        setStaleNote('');
        setPendingReadback(null);
        pendingReadbackRef.current = null;
        return true;
      }
      function discard(options) {
        /* R1: an apply that has been sent cannot be discarded. */
        if (Sh51QaApplyPhase(identityRef.current) === 'inflight' || leaveGateActive()) return false;
        leaveWaitRef.current = false;
        setLeaveWait(false);
        const returnFocus = !!(options && options.returnFocus === true);
        epochRef.current += 1;
        previewSeqRef.current += 1;
        busyOwnerRef.current = '';
        busyRef.current = false;
        setBusy(false);
        previewPromiseRef.current = null;
        applyPromiseRef.current = null;
        pendingReadbackRef.current = null;
        markCleanForLeave();
        if (returnFocus === true) Sh51QaRestoreScroll(scrollSnapRef.current);
        scrollSnapRef.current = null;
        openRef.current = false;
        returnFocusRef.current = returnFocus;
        draftRef.current = null;
        baselineRef.current = null;
        previewRef.current = null;
        setEditorOpen(false);
        setDraft(null);
        setBaseline(null);
        setPreview(null);
        setConfirmClose(false);
        setStaleNote('');
        setNotice(null);
        setPendingReadback(null);
        return true;
      }
      function applyDraftChange(next, staleText) {
        if (!next) return;
        if (Sh51QaApplyPhase(identityRef.current) === 'inflight' || leaveGateActive()) return;
        draftRef.current = next;
        setDraft(next);
        if (previewRef.current) {
          previewRef.current = null;
          setPreview(null);
          setStaleNote(staleText || L('已修改设置，旧预览已失效；请重新预览后再保存并应用。', 'Settings changed; the old preview is void. Preview again before saving and applying.'));
        }
        setNotice(null);
        setConfirmClose(false);
      }
      function openNow() {
        if (!mountedRef.current) return false;
        const viewNow = viewRef.current;
        const targetNow = targetRef.current;
        const itemsNow = itemsRef.current;
        if (!viewNow || !targetNow || !itemsNow.length || targetNow.status === 'archived'
          || !callableRef.current || loadingRef.current || errorRef.current) return false;
        if (!Sh51QaClaimOpen(instanceId)) {
          setNoticeNow('warn', L('另一个权限编辑器有未保存的更改；请先保存或放弃它，再打开这里。', 'Another permission editor has unsaved changes; save or discard it before opening this one.'));
          return false;
        }
        scrollSnapRef.current = Sh51QaScrollSnapshot(triggerRef.current);
        const seed = Sh51QaSeedDraft(itemsNow, lastOperationRef.current, targetNow);
        if (seed) {
          const key = Sh51QaDraftKey(seed);
          draftRef.current = seed;
          baselineRef.current = key;
          setDraft(seed);
          setBaseline(key);
        }
        setNotice(null);
        setStaleNote('');
        setConfirmClose(false);
        openRef.current = true;
        returnFocusRef.current = false;
        setEditorOpen(true);
        /* R1: reopening reads the authoritative state again. */
        refreshAuth();
        return true;
      }
      function requestClose() {
        if (Sh51QaApplyPhase(identityRef.current) === 'inflight' || leaveGateActive()) return;
        if (busyRef.current) return;
        if (dirtyRef.current) { setConfirmClose(true); return; }
        closeEditor(true);
      }
      function toggleEditor() {
        if (Sh51QaApplyPhase(identityRef.current) === 'inflight' || leaveGateActive()) return;
        if (busyRef.current) return;
        if (openRef.current) { requestClose(); return; }
        Sh51QaRunAction(requestActionRef.current, () => { openNow(); });
      }
      function keepEditing() {
        setConfirmClose(false);
      }
      function cancelPreview() {
        if (Sh51QaApplyPhase(identityRef.current) === 'inflight' || leaveGateActive() || busyRef.current) return;
        previewRef.current = null;
        setPreview(null);
        setStaleNote('');
        setConfirmClose(false);
        setNoticeNow('info', L('已取消预览，未写入任何更改。', 'Preview cancelled; nothing was written.'));
      }
      function refreshAuth() {
        if (busyRef.current || loadingRef.current) return;
        const reload = reloadRef.current;
        if (typeof reload !== 'function') return;
        try {
          const result = reload();
          if (result && typeof result.catch === 'function') result.catch(() => {});
        } catch { /* the hook reports its own error */ }
      }
      function recheckAuth() {
        /* R2: "Recheck" is read-only and may start a fresh authorization.view even
           when an older readback request is still loading. The hook ignores stale
           responses by sequence; this never calls authorization.apply. */
        if (busyRef.current || leaveGateActive()) return;
        if (Sh51QaApplyPhase(identityRef.current) === 'inflight') return;
        const reload = reloadRef.current;
        if (typeof reload !== 'function') return;
        try {
          const result = reload();
          if (result && typeof result.catch === 'function') result.catch(() => {});
        } catch { /* the hook reports its own error */ }
      }
      function onOverlayKeyDown(event) {
        if (!event) return;
        if (event.key === 'Escape') {
          if (typeof event.preventDefault === 'function') event.preventDefault();
          if (typeof event.stopPropagation === 'function') event.stopPropagation();
          requestClose();
          return;
        }
        if (event.key !== 'Tab') return;
        const panel = drawerRef.current;
        if (!panel || typeof panel.querySelectorAll !== 'function') return;
        const nodes = [...panel.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
          .filter((node) => (!node.getAttribute || node.getAttribute('aria-hidden') !== 'true')
            && (typeof node.getClientRects !== 'function' || node.getClientRects().length > 0));
        if (nodes.length === 0) {
          if (typeof event.preventDefault === 'function') event.preventDefault();
          if (typeof panel.focus === 'function') { try { panel.focus(); } catch { /* best effort */ } }
          return;
        }
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        if (event.shiftKey && (active === first || active === panel)) {
          if (typeof event.preventDefault === 'function') event.preventDefault();
          try { last.focus(); } catch { /* best effort */ }
        } else if (!event.shiftKey && active === last) {
          if (typeof event.preventDefault === 'function') event.preventDefault();
          try { first.focus(); } catch { /* best effort */ }
        }
      }
      function goModule(id) {
        const fn = onOpenModuleRef.current;
        if (typeof fn !== 'function') return;
        Sh51QaRunAction(requestActionRef.current, () => { fn(id); });
      }
      function needTarget() {
        const need = onNeedTargetRef.current;
        if (typeof need === 'function') {
          Sh51QaRunAction(requestActionRef.current, () => { need(); });
          return;
        }
        goModule('console');
      }
      function changeOperation(operation) {
        if (busyRef.current) return;
        const item = itemsRef.current.find((entry) => entry && entry.operation === operation);
        if (!item) return;
        lastOperationRef.current = operation;
        applyDraftChange(Sh51QaDraftForItem(item, targetRef.current));
      }
      function changeMode(mode) {
        if (busyRef.current) return;
        const current = draftRef.current;
        if (!current) return;
        const next = { ...current, mode };
        if (mode === 'session') {
          next.scope = 'channel';
          const info = Sh51QaChannelList(targetRef.current);
          if (!next.channelKey || !info.sessionUsable.some((channel) => channel.channelKey === next.channelKey)) {
            const bound = targetRef.current && targetRef.current.channelKey;
            if (bound && info.sessionUsable.some((channel) => channel.channelKey === bound)) next.channelKey = bound;
            else if (info.sessionUsable.length === 1) next.channelKey = info.sessionUsable[0].channelKey;
            else next.channelKey = '';
          }
        } else if (!next.scope) {
          next.scope = 'individual';
        }
        applyDraftChange(next);
      }
      function changeScope(scope) {
        if (busyRef.current) return;
        const current = draftRef.current;
        if (!current) return;
        if (current.mode === 'session' && scope !== 'channel') return;
        let channelKey = scope === 'channel' ? (current.channelKey || '') : '';
        if (scope === 'channel') {
          const info = Sh51QaChannelList(targetRef.current);
          const base = current.mode === 'session' ? info.sessionUsable : info.active;
          if (!channelKey || !base.some((channel) => channel.channelKey === channelKey)) {
            const bound = targetRef.current && targetRef.current.channelKey;
            if (bound && base.some((channel) => channel.channelKey === bound)) channelKey = bound;
            else if (base.length === 1) channelKey = base[0].channelKey;
            else channelKey = '';
          }
        }
        applyDraftChange({ ...current, scope, channelKey });
      }
      function changeChannel(channelKey) {
        if (busyRef.current) return;
        const current = draftRef.current;
        if (!current) return;
        const info = Sh51QaChannelList(targetRef.current);
        const base = current.mode === 'session' ? info.sessionUsable : info.active;
        if (channelKey && !base.some((channel) => channel.channelKey === channelKey)) return;
        applyDraftChange({ ...current, scope: 'channel', channelKey });
      }
      function changeExpiry(expiryText) {
        if (busyRef.current) return;
        const current = draftRef.current;
        if (!current) return;
        applyDraftChange({ ...current, expiryText: typeof expiryText === 'string' ? expiryText : '' });
      }
      function runPreview() {
        if (busyRef.current) return Promise.resolve({ ok: false, code: 'busy' });
        if (Sh51QaApplyPhase(identityRef.current) === 'inflight') return Promise.resolve({ ok: false, code: 'submitting' });
        const targetNow = targetRef.current;
        const itemsNow = itemsRef.current;
        const draftNow = draftRef.current;
        const viewNow = viewRef.current;
        if (!callableRef.current) { setNoticeNow('error', L('授权接口不可用，无法预览。', 'The authorization interface is unavailable; cannot preview.')); return Promise.resolve({ ok: false, code: 'call-unavailable' }); }
        if (loadingRef.current) { setNoticeNow('info', L('授权状态正在重新读取，请稍候再预览。', 'Authorization state is being reloaded; wait before previewing.')); return Promise.resolve({ ok: false, code: 'loading' }); }
        if (errorRef.current) { setNoticeNow('error', L('授权状态读取失败，无法预览。', 'Authorization state failed to load; cannot preview.'), errorRef.current); return Promise.resolve({ ok: false, code: 'view-error' }); }
        if (!viewNow || !targetNow) { setNoticeNow('error', Sh51QaCodeText('target-required', lang)); return Promise.resolve({ ok: false, code: 'target-required' }); }
        if (targetNow.status === 'archived') { setNoticeNow('error', Sh51QaCodeText('individual-archived', lang), 'individual-archived'); return Promise.resolve({ ok: false, code: 'individual-archived' }); }
        if (!draftNow || !itemsNow.length) { setNoticeNow('error', L('请选择要设置的操作与模式。', 'Choose an operation and a mode.')); return Promise.resolve({ ok: false, code: 'draft-missing' }); }
        const validation = Sh51QaValidateDraft({ draft: draftNow, items: itemsNow, target: targetNow, nowMs: Date.now() });
        if (!validation.ok) {
          previewRef.current = null;
          setPreview(null);
          setStaleNote('');
          setNoticeNow('error', Sh51QaCodeText(validation.code, lang) || validation.code, validation.code);
          return Promise.resolve({ ok: false, code: validation.code });
        }
        const currentDraftKey = Sh51QaDraftKey(draftNow);
        const currentViewToken = Sh51QaViewToken(viewNow);
        const currentSignature = Sh51QaViewSignature(viewNow, draftNow.operation, scopeKeyRef.current);
        const identityNow = targetNow.individualId;
        const payload = { kind: 'set-rule', individualId: identityNow, operation: draftNow.operation, mode: draftNow.mode };
        if (draftNow.mode === 'timed' && validation.expiresAtUtcMs !== null) payload.expiresAtUtcMs = validation.expiresAtUtcMs;
        if (validation.channelKey) payload.channelKey = validation.channelKey;
        const mine = epochRef.current;
        const seq = ++previewSeqRef.current;
        const noticeId = nextNoticeId();
        pendingReadbackRef.current = null;
        setPendingReadback(null);
        setStaleNote('');
        setConfirmClose(false);
        busyOwnerRef.current = `preview:${seq}`;
        busyRef.current = true;
        setBusy(true);
        setNotice({ id: noticeId, tone: 'info', text: L('正在生成预览…', 'Generating the preview…') });
        const job = (async () => {
          let result = null;
          let failure = null;
          try { result = await callRef.current('authorization.preview', payload); } catch (err) { failure = err; }
          if (!mountedRef.current || epochRef.current !== mine || seq !== previewSeqRef.current) return { ok: false, code: 'stale' };
          if (failure) {
            const code = (failure && typeof failure === 'object' && failure.code ? String(failure.code) : '') || 'authorization-preview-failed';
            const detail = Sh51QaErrorText(failure, code);
            previewRef.current = null;
            setPreview(null);
            const explain = Sh51QaCodeText(code, lang);
            setNotice({ id: noticeId, tone: 'error', code, text: L(`预览失败（${code}）：${explain || detail}。未写入任何更改，你的输入已保留。`, `Preview failed (${code}): ${explain || detail}. Nothing was written; your input is kept.`) });
            return { ok: false, code };
          }
          if (!result || result.ok !== true) {
            const code = (result && result.code) || 'authorization-preview-failed';
            const detail = result && result.message ? Sh51QaText(lang, result.message) : '';
            previewRef.current = null;
            setPreview(null);
            const explain = Sh51QaCodeText(code, lang);
            setNotice({ id: noticeId, tone: 'error', code, text: L(`预览失败（${code}）${explain ? `：${explain}` : ''}${detail ? ` · ${detail}` : ''}。未写入任何更改，你的输入已保留。`, `Preview failed (${code})${explain ? `: ${explain}` : ''}${detail ? ` · ${detail}` : ''}. Nothing was written; your input is kept.`) });
            return { ok: false, code };
          }
          const draftAfter = draftRef.current;
          if (!draftAfter || Sh51QaDraftKey(draftAfter) !== currentDraftKey
            || Sh51QaViewToken(viewRef.current) !== currentViewToken
            || Sh51QaViewSignature(viewRef.current, draftNow.operation, scopeKeyRef.current) !== currentSignature
            || !targetRef.current || targetRef.current.individualId !== identityNow) {
            previewRef.current = null;
            setPreview(null);
            setNotice({ id: noticeId, tone: 'warn', text: L('预览返回时设置或授权状态已变化，未展示旧预览；请重新预览。', 'Settings or authorization state changed while the preview was being prepared; the old preview was not shown. Preview again.') });
            return { ok: false, code: 'context-changed' };
          }
          const meta = {
            raw: result,
            operation: draftNow.operation,
            mode: draftNow.mode,
            expiresAtUtcMs: validation.expiresAtUtcMs ?? null,
            channelKey: validation.channelKey || null,
            draftKey: currentDraftKey,
            signature: currentSignature,
            viewToken: currentViewToken,
            scopeKey: scopeKeyRef.current,
            identity: identityNow,
            action: result.items && result.items[0] ? result.items[0].action : '',
            createdAt: Date.now(),
          };
          const check = Sh51QaPreviewStale({ preview: meta, view: viewRef.current, draft: draftRef.current, items: itemsRef.current, target: targetRef.current, scopeKey: scopeKeyRef.current, nowMs: Date.now() });
          if (!check.ok) {
            previewRef.current = null;
            setPreview(null);
            setNotice({ id: noticeId, tone: 'error', code: 'preview-malformed', text: L(`预览返回与当前选择不一致（${check.code || 'preview-malformed'}）；未展示确认，未写入任何更改。`, `The preview does not match the current selection (${check.code || 'preview-malformed'}); no confirmation was shown and nothing was written.`) });
            return { ok: false, code: 'preview-malformed' };
          }
          previewRef.current = meta;
          setPreview(meta);
          const diff = result.items[0];
          const before = Sh51QaModeLabel(diff.before, lang);
          const after = Sh51QaModeLabel(diff.after, lang);
          setNotice({ id: noticeId, tone: 'info', text: L(`预览已生成：${Sh51QaText(lang, diff.label) || diff.operation} ${before} → ${after}（${Sh51QaActionLabel(diff.action, lang)}）。尚未写入；请查看差异，确认后点击「保存并应用」。`, `Preview ready: ${Sh51QaText(lang, diff.label) || diff.operation} ${before} → ${after} (${Sh51QaActionLabel(diff.action, lang)}). Not written yet; review the diff and click “Save and apply” to confirm.`) });
          return { ok: true };
        })();
        previewPromiseRef.current = job;
        return job.finally(() => {
          if (previewPromiseRef.current === job) previewPromiseRef.current = null;
          if (epochRef.current === mine && seq === previewSeqRef.current && mountedRef.current && busyOwnerRef.current === `preview:${seq}`) {
            busyOwnerRef.current = '';
            busyRef.current = false;
            setBusy(false);
          }
        });
      }
      function runApply(options) {
        const opts = options || {};
        if (busyRef.current) return Promise.resolve({ ok: false, stay: true, code: 'busy', reason: L('正在处理中，请稍候。', 'A request is already running.') });
        if (leaveGateActive()) return Promise.resolve({ ok: false, stay: true, pending: true, readbackWaiting: true, reason: L('正在回读核对；请稍候。不会重复提交。', 'Verifying by readback; please wait. Nothing is resubmitted.') });
        const draftNow = draftRef.current;
        const itemsNow = itemsRef.current;
        const targetNow = targetRef.current;
        const viewNow = viewRef.current;
        const previewNow = previewRef.current;
        if (!callableRef.current || !draftNow || !targetNow || !viewNow) return Promise.resolve({ ok: false, stay: true, reason: L('授权状态尚不可用，无法保存。', 'Authorization state is not available; cannot save.') });
        if (loadingRef.current || errorRef.current) return Promise.resolve({ ok: false, stay: true, reason: L('授权状态正在读取或读取失败，请稍后再试。', 'Authorization state is loading or failed; try again later.') });
        const identityNow = targetNow.individualId;
        const phaseNow = Sh51QaApplyPhase(identityNow);
        if (phaseNow === 'inflight') return Promise.resolve({ ok: false, stay: true, submitting: true, reason: L('正在提交，请稍候。', 'Submitting; please wait.') });
        const stale = previewNow
          ? Sh51QaPreviewStale({ preview: previewNow, view: viewNow, draft: draftNow, items: itemsNow, target: targetNow, scopeKey: scopeKeyRef.current, nowMs: Date.now() })
          : { ok: false, code: 'preview-missing', applicable: false };
        if (!stale.ok) {
          if (previewNow) invalidatePreview(stale.code);
          return Promise.resolve({ ok: false, stay: true, reason: L('当前没有有效预览；请先点击「预览差异」，确认差异后再保存并应用。', 'There is no valid preview; click “Preview diff” first and save/apply after reviewing it.') });
        }
        if (stale.applicable === false) {
          setNoticeNow('error', L('该预览受保护或不会写入；请重新预览或取消。', 'This preview is protected and would not be written; preview again or cancel.'), 'preview-protected');
          return Promise.resolve({ ok: false, stay: true, reason: L('该预览不会写入任何更改。', 'This preview would not write any change.') });
        }
        const raw = previewNow.raw;
        const item = raw && Array.isArray(raw.items) ? raw.items[0] : null;
        if (!item) {
          invalidatePreview('preview-malformed');
          return Promise.resolve({ ok: false, stay: true, reason: L('预览不完整，请重新预览。', 'The preview is incomplete; preview again.') });
        }
        const recordKey = Sh51QaApplyKey(identityNow, previewNow.operation, previewNow.channelKey || null);
        const existing = Sh51QaApplyRecords(identityNow).find((entry) => entry.key === recordKey);
        if (existing && existing.effective === 'inflight') return Promise.resolve({ ok: false, stay: true, submitting: true, reason: L('正在提交，请稍候。', 'Submitting; please wait.') });
        if (existing && existing.effective === 'unknown') return Promise.resolve({ ok: false, stay: true, pending: true, reason: L('该操作的结果待核对，暂不重复提交；请先核对，或直接离开。', 'This operation has a pending result and will not be resubmitted; verify it or leave.') });
        if (item.action === 'none') {
          previewRef.current = null;
          setPreview(null);
          setStaleNote('');
          setConfirmClose(false);
          const key = Sh51QaDraftKey(draftNow);
          baselineRef.current = key;
          setBaseline(key);
          setNoticeNow('info', L('当前预览与现有规则相同，无需写入；未发生更改。', 'The preview matches the existing rule; nothing was written.'));
          if (opts.fromSaveAndLeave === true) {
            closeEditor(false);
            markCleanForLeave();
            return Promise.resolve({ ok: true, noop: true, stay: false });
          }
          return Promise.resolve({ ok: true, noop: true, stay: false });
        }
        const mine = epochRef.current;
        const noticeId = nextNoticeId();
        const langNow = langRef.current;
        const LNow = (zh, en) => (langNow === 'zh' ? zh : en);
        const now = Date.now();
        const appliedDraftKey = Sh51QaDraftKey(draftNow);
        const record = {
          key: recordKey, identity: identityNow, operation: previewNow.operation, mode: previewNow.mode,
          expiresAtUtcMs: previewNow.expiresAtUtcMs ?? null, channelKey: previewNow.channelKey || null,
          previewId: raw.previewId, owner: instanceId, startedAt: now, boundAt: now + SH51_QA_APPLY_BOUND_MS, status: 'inflight',
          draftKey: appliedDraftKey,
        };
        pendingReadbackRef.current = null;
        setPendingReadback(null);
        setStaleNote('');
        setConfirmClose(false);
        setNotice({ id: noticeId, tone: 'info', text: LNow('正在提交，请稍候…', 'Submitting; please wait…') });
        busyOwnerRef.current = `apply:${noticeId}`;
        busyRef.current = true;
        setBusy(true);
        Sh51QaApplyPut(record);
        const uiAlive = () => mountedRef.current && epochRef.current === mine && identityRef.current === identityNow;
        const currentNoticeIsMine = () => !noticeRef.current || noticeRef.current.id === noticeId;
        const releaseLocalBusy = () => {
          if (busyOwnerRef.current !== `apply:${noticeId}`) return;
          busyOwnerRef.current = '';
          if (epochRef.current === mine && mountedRef.current) { busyRef.current = false; setBusy(false); }
        };
        const reloadNow = () => {
          const reload = reloadRef.current;
          if (typeof reload !== 'function') return;
          try { const result = reload(); if (result && typeof result.catch === 'function') result.catch(() => {}); } catch { /* optional */ }
        };
        const dropOwnRecord = () => {
          const current = Sh51QaApplyRecord(recordKey);
          if (current === record) Sh51QaApplyDrop(recordKey);
        };
        const markUnknown = () => {
          if (record.status !== 'inflight') return;
          record.status = 'unknown';
          if (Sh51QaApplyRecord(recordKey) === record) Sh51QaApplyPut(record);
          else Sh51QaApplyNotify();
        };
        const clearOldPreview = () => {
          if (previewRef.current === previewNow) {
            previewRef.current = null;
            setPreview(null);
            setStaleNote('');
            setConfirmClose(false);
          }
        };
        let timer = null;
        let callerDone = false;
        let resolveOutcome = null;
        const outcome = new Promise((resolve) => { resolveOutcome = resolve; });
        const finishCaller = (value) => {
          if (callerDone) return;
          callerDone = true;
          if (timer) { clearTimeout(timer); timer = null; }
          if (resolveOutcome) resolveOutcome(value);
        };
        const pendingReason = () => LNow('结果待核对，离开不会撤销。', 'The result is pending verification; leaving will not undo it.');
        const handleSuccess = (result) => {
          const fromLeave = opts.fromSaveAndLeave === true;
          const wasCurrent = Sh51QaApplyRecord(recordKey) === record;
          if (!fromLeave) dropOwnRecord();
          const appliedCount = result && Array.isArray(result.applied) ? result.applied.length : 0;
          const skippedItems = result && Array.isArray(result.skipped) ? result.skipped : [];
          const skippedCount = skippedItems.length;
          const skipReasons = skippedItems.map((entry) => (entry && (entry.action || entry.reason)) || 'skip').filter(Boolean).slice(0, 3).join('/');
          const idempotent = !!(result && result.idempotent === true);
          const sameDraft = Sh51QaDraftKey(draftRef.current || {}) === appliedDraftKey;
          const refreshAfterSuccess = () => {
            reloadNow();
            const outer = refreshOuterRef.current;
            if (typeof outer === 'function') {
              try { const extra = outer(); if (extra && typeof extra.catch === 'function') extra.catch(() => {}); } catch { /* outer refresh is optional */ }
            }
          };
          if (uiAlive()) {
            if (wasCurrent || currentNoticeIsMine() || fromLeave) {
              const skipNote = skippedCount > 0 ? LNow(`，skipped ${skippedCount}${skipReasons ? `（${skipReasons}）` : ''}`, `, skipped ${skippedCount}${skipReasons ? ` (${skipReasons})` : ''}`) : '';
              if (sameDraft) {
                clearOldPreview();
                baselineRef.current = appliedDraftKey;
                setBaseline(appliedDraftKey);
                setNotice({
                  id: noticeId, tone: 'info',
                  text: idempotent
                    ? LNow(`服务端表示该预览此前已应用（幂等）；正在回读核对（revision ${result.revision ?? '—'}）。`, `The server reports this preview was already applied (idempotent); verifying by readback (revision ${result.revision ?? '—'}).`)
                    : LNow(`已应用（服务端确认）：applied ${appliedCount}${skipNote}，revision ${result.revision ?? '—'}。正在回读核对；不会因回读失败而误报未写入。`, `Applied (server-confirmed): applied ${appliedCount}${skipNote}, revision ${result.revision ?? '—'}. Verifying by readback; a readback failure will not be reported as unwritten.`),
                });
                const pending = {
                  kind: 'success', noticeId, oldView: rawViewRef.current, identity: identityNow,
                  operation: record.operation, mode: record.mode, expiresAtUtcMs: record.expiresAtUtcMs, channelKey: record.channelKey,
                  appliedCount, skippedCount, changed: !!(result && result.changed === true), idempotent,
                  revision: result && result.revision !== undefined ? result.revision : null, errorNoted: false,
                  fromSaveAndLeave: fromLeave,
                };
                pendingReadbackRef.current = pending;
                setPendingReadback(pending);
              } else {
                setNotice({ id: noticeId, tone: 'info', text: LNow('此前提交的规则已由 Host 确认写入。你在这之后修改的内容尚未保存；请核对后重新预览。', 'The earlier rule was confirmed written by the Host. Changes you made afterwards are not saved; review and preview again.') });
              }
            }
            releaseLocalBusy();
          }
          if (!fromLeave) {
            refreshAfterSuccess();
            finishCaller({ ok: true, stay: false });
            return;
          }
          /* R2: "Save and leave" must observe the original-target readback before
             it may close the drawer and let root perform the one navigation. */
          const markLeaveIssue = (kind) => {
            record.status = 'unknown';
            record.readbackIssue = kind;
            if (Sh51QaApplyRecord(recordKey) === record) Sh51QaApplyPut(record);
            else Sh51QaApplyNotify();
          };
          if (!uiAlive()) {
            markLeaveIssue('unmounted');
            refreshAfterSuccess();
            finishCaller({ ok: false, stay: true, pending: true, readbackIssue: 'unmounted', reason: pendingReason() });
            return;
          }
          if (callerDone) {
            /* The apply bound already returned stay/pending. A late Host success
               must not close the drawer or navigate on its own. */
            markLeaveIssue('late');
            refreshAfterSuccess();
            return;
          }
          if (!sameDraft) {
            markLeaveIssue('draft-changed');
            refreshAfterSuccess();
            finishCaller({ ok: false, stay: true, pending: true, readbackIssue: 'draft-changed', reason: pendingReason() });
            return;
          }
          if (timer) { clearTimeout(timer); timer = null; }
          record.status = 'unknown';
          record.oldView = rawViewRef.current;
          record.readbackIssue = '';
          if (Sh51QaApplyRecord(recordKey) === record) Sh51QaApplyPut(record);
          else Sh51QaApplyNotify();
          leaveWaitRef.current = true;
          setLeaveWait(true);
          let gateTimer = null;
          const gate = {
            pendingId: noticeId, identity: identityNow, operation: record.operation, channelKey: record.channelKey || null,
            settled: false,
            settle: (kind) => {
              if (gate.settled) return;
              gate.settled = true;
              if (leaveGateRef.current === gate) leaveGateRef.current = null;
              if (gateTimer) { clearTimeout(gateTimer); gateTimer = null; }
              leaveWaitRef.current = false;
              if (mountedRef.current) setLeaveWait(false);
              if (kind === 'match') {
                if (Sh51QaApplyRecord(recordKey) === record) Sh51QaApplyDrop(recordKey);
                if (uiAlive()) closeEditor(false);
                finishCaller({ ok: true, stay: false });
                return;
              }
              const safeKind = kind || 'unavailable';
              if (Sh51QaApplyRecord(recordKey) === record && record.status === 'unknown') {
                record.readbackIssue = safeKind;
                Sh51QaApplyPut(record);
              }
              if (safeKind === 'timeout' && uiAlive() && currentNoticeIsMine()) {
                setNotice({
                  id: noticeId, tone: 'warn',
                  text: LNow('已提交（Host 已确认），但回读超时；结果待核对，离开不会撤销。请点击「重新核对」只重新读取授权状态；不会重复提交，也不会自动离开。', 'Submitted (Host-confirmed), but the readback timed out; the result is pending verification and leaving will not undo it. Choose “Recheck” to only reload authorization state; nothing is resubmitted and nothing leaves automatically.'),
                  technical: LNow('回读等待达到 20 秒上限；没有自动重发。', 'Readback wait reached the 20 second bound; nothing was resent automatically.'),
                });
              }
              finishCaller({ ok: false, stay: true, pending: true, readbackIssue: safeKind, reason: pendingReason() });
            },
          };
          leaveGateRef.current = gate;
          gateTimer = setTimeout(() => { gateTimer = null; gate.settle('timeout'); }, SH51_QA_READBACK_BOUND_MS);
          refreshAfterSuccess();
        };
        const handleKnownFailure = (code, detail) => {
          dropOwnRecord();
          if (uiAlive()) {
            if (currentNoticeIsMine()) {
              clearOldPreview();
              const explain = Sh51QaCodeText(code, langNow);
              const detailPart = detail ? ` · ${detail}` : '';
              setNotice({ id: noticeId, tone: 'error', code, text: LNow(`应用失败（${code}）：${explain || 'Host 拒绝了本次写入'}${detailPart}。未写入，你的输入已保留；旧预览已作废，可重新预览。`, `Apply failed (${code}): ${explain || 'the Host rejected this write'}${detailPart}. Nothing was written; your input is kept; the old preview is void and can be previewed again.`) });
            }
            releaseLocalBusy();
          }
          reloadNow();
          finishCaller({ ok: false, stay: true, reason: Sh51QaCodeText(code, langNow) || detail || code });
        };
        const handleUnknown = (code, detail) => {
          const wasCurrent = Sh51QaApplyRecord(recordKey) === record;
          markUnknown();
          if (uiAlive()) {
            if (wasCurrent || currentNoticeIsMine()) {
              clearOldPreview();
              const explain = Sh51QaCodeText(code, langNow);
              const detailPart = detail ? ` · ${detail}` : '';
              setNotice({ id: noticeId, tone: 'warn', code: code || 'pending-verification', text: LNow(`结果待核对，离开不会撤销。写入结果未知${code ? `（${code}）` : ''}${explain ? `：${explain}` : ''}${detailPart}。正在按原目标重新读取授权状态；不会自动重试或重放，你的输入已保留。`, `The result is pending verification; leaving will not undo it. The write result is unknown${code ? ` (${code})` : ''}${explain ? `: ${explain}` : ''}${detailPart}. Authorization state is being reloaded for the original target; nothing is retried or replayed automatically, and your input is kept.`) });
            }
            releaseLocalBusy();
          }
          reloadNow();
          finishCaller({ ok: false, stay: true, pending: true, reason: pendingReason() });
        };
        timer = setTimeout(() => {
          timer = null;
          if (record.status === 'inflight') {
            record.status = 'unknown';
            if (Sh51QaApplyRecord(recordKey) === record) Sh51QaApplyPut(record);
            else Sh51QaApplyNotify();
          }
          if (uiAlive()) {
            if (currentNoticeIsMine()) {
              clearOldPreview();
              setNotice({ id: noticeId, tone: 'warn', code: 'pending-verification', text: LNow('正在提交已超时；结果待核对，离开不会撤销。已按原目标重新读取授权状态；不会自动重试或重放，你的输入已保留。', 'Submission timed out; the result is pending verification and leaving will not undo it. Authorization state is being reloaded for the original target; nothing is retried or replayed automatically, and your input is kept.') });
            }
            releaseLocalBusy();
          }
          reloadNow();
          finishCaller({ ok: false, stay: true, pending: true, reason: LNow('正在提交已超时；结果待核对，离开不会撤销。', 'Submission timed out; the result is pending verification and leaving will not undo it.') });
        }, SH51_QA_APPLY_BOUND_MS);
        let transport = null;
        try {
          transport = callRef.current('authorization.apply', { previewId: raw.previewId, confirmationToken: raw.confirmationToken, confirm: true });
        } catch (failure) {
          transport = Promise.reject(failure);
        }
        Promise.resolve(transport).then((result) => {
          const ok = result && result.ok === true;
          const changed = !!(result && result.changed === true);
          const idempotent = !!(result && result.idempotent === true);
          if (ok && (changed || idempotent)) { handleSuccess(result); return; }
          if (ok) {
            /* Host said ok but wrote nothing; never claim success. */
            const wasCurrent = Sh51QaApplyRecord(recordKey) === record;
            markUnknown();
            if (uiAlive()) {
              if (wasCurrent || currentNoticeIsMine()) {
                clearOldPreview();
                const appliedCount = Array.isArray(result.applied) ? result.applied.length : 0;
                const skippedCount = Array.isArray(result.skipped) ? result.skipped.length : 0;
                setNotice({ id: noticeId, tone: 'warn', code: 'not-applied', text: LNow(`Host 返回成功但没有写入任何更改（applied ${appliedCount}，skipped ${skippedCount}）；结果待核对，离开不会撤销。正在按原目标重新读取授权状态；你的输入已保留，不会自动重试。`, `The Host returned success but wrote nothing (applied ${appliedCount}, skipped ${skippedCount}); the result is pending verification and leaving will not undo it. Authorization state is being reloaded for the original target; your input is kept and nothing is retried automatically.`) });
              }
              releaseLocalBusy();
            }
            reloadNow();
            finishCaller({ ok: false, stay: true, pending: true, reason: pendingReason() });
            return;
          }
          const code = (result && result.code) ? String(result.code) : 'apply-failed';
          const detail = result && result.message ? Sh51QaText(langNow, result.message) : '';
          if (Sh51QaApplyUnknown(code, result)) handleUnknown(code, detail);
          else handleKnownFailure(code, detail);
        }, (failure) => {
          const code = (failure && typeof failure === 'object' && failure.code ? String(failure.code) : '') || 'host-unreachable';
          const detail = Sh51QaErrorText(failure, '');
          handleUnknown(code, detail);
        });
        return outcome;
      }
      async function saveAndLeave() {
        if (!openRef.current) return { ok: true };
        if (leaveGateActive()) {
          return {
            ok: false, stay: true, pending: true, readbackWaiting: true,
            reason: L('正在回读核对；请稍候。不会重复提交。', 'Verifying by readback; please wait. Nothing is resubmitted.'),
            message: L('已提交，正在回读核对；不会重复提交，也不会自动离开。', 'Submitted; verifying by readback. Nothing is resubmitted and nothing leaves automatically.'),
          };
        }
        const identityNow = identityRef.current || '';
        const phaseNow = Sh51QaApplyPhase(identityNow);
        if (phaseNow === 'inflight') {
          return { ok: false, stay: true, submitting: true, reason: L('正在提交，请稍候。', 'Submitting; please wait.') };
        }
        if (phaseNow === 'pending') {
          return { ok: false, stay: true, pending: true, reason: L('结果待核对，离开不会撤销。本次不会自动重试；请直接安全离开或继续编辑。', 'The result is pending verification; leaving will not undo it. This action will not retry automatically; leave safely or keep editing.') };
        }
        if (!dirtyRef.current && !previewRef.current) { closeEditor(false); return { ok: true }; }
        if (busyRef.current) {
          if (previewPromiseRef.current) {
            try { await previewPromiseRef.current; } catch { /* reported in the editor */ }
            return { ok: false, stay: true, reason: L('预览正在生成或已生成；请先查看差异，确认后再点击「保存并应用」。', 'The preview is being prepared or is ready; review the diff and confirm with “Save and apply” before leaving.') };
          }
          return { ok: false, stay: true, reason: L('正在处理中，请稍候。', 'A request is still in progress.') };
        }
        const draftNow = draftRef.current;
        const itemsNow = itemsRef.current;
        const targetNow = targetRef.current;
        const viewNow = viewRef.current;
        if (!callableRef.current || !draftNow || !targetNow || !viewNow) {
          return { ok: false, stay: true, reason: L('授权状态尚不可用，无法保存。', 'Authorization state is not available; cannot save.') };
        }
        const validation = Sh51QaValidateDraft({ draft: draftNow, items: itemsNow, target: targetNow, nowMs: Date.now() });
        if (!validation.ok) {
          setNoticeNow('error', Sh51QaCodeText(validation.code, lang) || validation.code, validation.code);
          return { ok: false, stay: true, reason: Sh51QaCodeText(validation.code, lang) || validation.code };
        }
        const pendingPreview = previewRef.current;
        const stale = pendingPreview
          ? Sh51QaPreviewStale({ preview: pendingPreview, view: viewNow, draft: draftNow, items: itemsNow, target: targetNow, scopeKey: scopeKeyRef.current, nowMs: Date.now() })
          : { ok: false, code: 'preview-missing', applicable: false };
        if (pendingPreview && stale.ok) {
          if (stale.applicable === false) {
            setNoticeNow('error', L('该预览受保护或不会写入；请重新预览后再离开。', 'This preview is protected and would not be written; preview again before leaving.'), 'preview-protected');
            return { ok: false, stay: true, reason: L('该预览不会写入任何更改。', 'This preview would not write any change.') };
          }
          const diff = pendingPreview.raw && Array.isArray(pendingPreview.raw.items) ? pendingPreview.raw.items[0] : null;
          if (diff && diff.action === 'none') {
            closeEditor(false);
            markCleanForLeave();
            return { ok: true };
          }
          const outcome = await runApply({ fromSaveAndLeave: true });
          if (outcome && outcome.ok === true) {
            markCleanForLeave();
            return { ok: true };
          }
          const pendingNow = !!(outcome && outcome.pending);
          return {
            ok: false, stay: true,
            ...(pendingNow ? { pending: true } : {}),
            ...(outcome && outcome.readbackIssue ? { readbackIssue: outcome.readbackIssue } : {}),
            reason: (outcome && outcome.reason) || L('应用未成功，留在当前编辑。', 'The change was not applied; staying in the editor.'),
            ...(pendingNow ? {
              message: L('回读尚未确认；结果待核对，离开不会撤销。已保留当前抽屉，请点击「重新核对」只重新读取授权状态；不会重复提交，也不会自动离开。', 'Readback is not confirmed; the result is pending verification and leaving will not undo it. The drawer stays open: choose “Recheck” to only reload authorization state. Nothing is resubmitted and nothing leaves automatically.'),
            } : {}),
          };
        }
        const result = await runPreview();
        if (result && result.ok === true) {
          return { ok: false, stay: true, reason: L('预览已生成，尚未写入。请查看差异，确认后点击「保存并应用」再离开。', 'The preview is ready and nothing was written. Review the diff and confirm with “Save and apply” before leaving.') };
        }
        return { ok: false, stay: true, reason: L('无法生成预览，已留在当前编辑；请查看错误。', 'The preview could not be generated; staying in the editor and showing the error.') };
      }
      void data;

      React.useEffect(() => {
        const current = stickyRef.current;
        if (hookTargetKey && current && current.requestKey && current.requestKey !== hookTargetKey) stickyRef.current = null;
        if (viewCandidate && viewCandidate.selectionRequired !== true && viewCandidate.target) {
          stickyRef.current = { view: viewCandidate, requestKey: hookTargetKey || (current && current.requestKey) || '' };
        } else if (!loading && (targetRequiredProp || !error)) {
          stickyRef.current = null;
        }
      }, [viewCandidate, loading, error, targetRequiredProp, hookTargetKey]);

      React.useEffect(() => {
        mountedRef.current = true;
        return () => {
          mountedRef.current = false;
          epochRef.current += 1;
          if (leaveGateActive()) settleLeaveGate('unmounted');
          leaveWaitRef.current = false;
          SH51_QA_EDITORS.delete(instanceId);
          /* R1: an unmount is an external interruption. The request may still
             reach the Host, so the record becomes "pending verification" rather
             than staying "submitting" forever in another mounted instance. */
          for (const record of SH51_QA_APPLY_LEDGER.values()) {
            if (record && record.owner === instanceId && record.status === 'inflight') {
              record.status = 'unknown';
              if (SH51_QA_APPLY_LEDGER.get(record.key) === record) Sh51QaApplyPut(record);
              else Sh51QaApplyNotify();
            }
          }
          if (SH51_QA_GUARD.owner === instanceId) {
            SH51_QA_GUARD.owner = null;
            const reg = registerRef.current;
            if (typeof reg === 'function') { try { reg(null); } catch { /* root may be unmounting */ } }
          }
        };
      }, [instanceId]);

      React.useEffect(() => {
        if (!editorOpen || !hasItems) return undefined;
        const entry = {
          isSubmitting: () => Sh51QaApplyPhase(identityRef.current) === 'inflight',
          isPending: () => Sh51QaApplyPhase(identityRef.current) === 'pending',
          isDirty: () => !!dirtyRef.current,
          canReplace: () => Sh51QaApplyPhase(identityRef.current) !== 'inflight'
            && (!dirtyRef.current || Sh51QaApplyPhase(identityRef.current) === 'pending'),
          closeForReplacement: () => {
            if (Sh51QaApplyPhase(identityRef.current) === 'inflight') return false;
            return closeEditor(false);
          },
        };
        SH51_QA_EDITORS.set(instanceId, entry);
        return () => { if (SH51_QA_EDITORS.get(instanceId) === entry) SH51_QA_EDITORS.delete(instanceId); };
      }, [editorOpen, hasItems, instanceId]);

      const regReady = typeof registerEditorGuard === 'function';
      React.useEffect(() => {
        /* R1: the guard is registered for the whole time the drawer is open,
           not only while dirty, because root checks submitting -> pending -> dirty. */
        if (!editorOpen || !regReady) return undefined;
        const reg = registerRef.current;
        if (typeof reg !== 'function') return undefined;
        SH51_QA_GUARD.owner = instanceId;
        try { reg(guardRef.current); } catch { /* the root owns guard storage */ }
        return () => {
          if (SH51_QA_GUARD.owner === instanceId) {
            SH51_QA_GUARD.owner = null;
            const currentReg = registerRef.current || reg;
            try { currentReg(null); } catch { /* root may be unmounting */ }
          }
        };
      }, [editorOpen, regReady, instanceId]);

      React.useEffect(() => {
        const listener = () => setLedgerTick((value) => (value + 1) % 1000000);
        SH51_QA_APPLY_LISTENERS.add(listener);
        return () => { SH51_QA_APPLY_LISTENERS.delete(listener); };
      }, []);

      React.useEffect(() => {
        if (!identity) return undefined;
        const now = Date.now();
        let deadline = 0;
        for (const record of Sh51QaApplyRecords(identity)) {
          if (record.effective !== 'inflight') continue;
          if (record.boundAt > now && (!deadline || record.boundAt < deadline)) deadline = record.boundAt;
        }
        if (!deadline) return undefined;
        const timer = setTimeout(() => {
          setLedgerTick((value) => (value + 1) % 1000000);
          if (identityRef.current === identity) refreshAuth();
        }, Math.max(0, deadline - Date.now()) + 30);
        return () => clearTimeout(timer);
      }, [ledgerTick, identity]);

      React.useEffect(() => {
        const prev = resetKeyRef.current;
        if (!prev) { resetKeyRef.current = { scopeKey, identity }; return; }
        if (prev.scopeKey === scopeKey && prev.identity === identity) return;
        const targetChanged = prev.identity !== identity;
        resetKeyRef.current = { scopeKey, identity };
        if (leaveGateActive()) settleLeaveGate('target-changed');
        leaveWaitRef.current = false;
        setLeaveWait(false);
        epochRef.current += 1;
        previewSeqRef.current += 1;
        busyOwnerRef.current = '';
        busyRef.current = false;
        setBusy(false);
        previewPromiseRef.current = null;
        applyPromiseRef.current = null;
        pendingReadbackRef.current = null;
        setPendingReadback(null);
        setPreview(null);
        setConfirmClose(false);
        setNotice(null);
        setStaleNote('');
        setDraft(null);
        setBaseline(null);
        dirtyRef.current = false;
        returnFocusRef.current = false;
        releaseOwnGuard();
        if (targetChanged) lastOperationRef.current = '';
        openRef.current = false;
        setEditorOpen(false);
      }, [scopeKey, identity, surface]);

      React.useEffect(() => {
        const p = previewRef.current;
        if (!p) return;
        if (!loading && error) { invalidatePreview('view-unavailable'); return; }
        const stale = Sh51QaPreviewStale({ preview: p, view: viewRef.current, draft: draftRef.current, items: itemsRef.current, target: targetRef.current, scopeKey: scopeKeyRef.current, nowMs: Date.now() });
        if (!stale.ok) invalidatePreview(stale.code);
      }, [viewToken, scopeKey, identity, loading, error, editorOpen]);

      React.useEffect(() => {
        if (!preview) return undefined;
        const now = Date.now();
        let deadline = Number.isFinite(preview.raw && preview.raw.expiresAtUtcMs) ? preview.raw.expiresAtUtcMs : 0;
        let reason = 'preview-expired';
        const currentDraft = draftRef.current;
        if (currentDraft && currentDraft.mode === 'timed') {
          const expiry = Sh51QaDateInputToMs(currentDraft.expiryText);
          if (Number.isFinite(expiry) && (deadline === 0 || expiry < deadline)) { deadline = expiry; reason = 'expiry-past'; }
        }
        if (!deadline) return undefined;
        const delay = deadline - now + 30;
        if (delay < 0 || delay > 2147483000) return undefined;
        const timer = setTimeout(() => {
          if (previewRef.current === preview) invalidatePreview(reason);
        }, delay);
        return () => clearTimeout(timer);
      }, [preview, draft ? draft.mode : '', draft ? draft.expiryText : '']);

      React.useEffect(() => {
        if (!editorOpen) return;
        const itemsNow = itemsRef.current;
        const targetNow = targetRef.current;
        if (!itemsNow.length || !targetNow) return;
        const current = draftRef.current;
        const baselineNow = baselineRef.current;
        if (!current) {
          const seed = Sh51QaSeedDraft(itemsNow, lastOperationRef.current, targetNow);
          if (seed) {
            const key = Sh51QaDraftKey(seed);
            draftRef.current = seed;
            baselineRef.current = key;
            setDraft(seed);
            setBaseline(key);
          }
          return;
        }
        const currentKey = Sh51QaDraftKey(current);
        const p = previewRef.current;
        const pendingPreview = !!(p && Sh51QaPreviewStale({ preview: p, view: viewRef.current, draft: current, items: itemsNow, target: targetNow, scopeKey: scopeKeyRef.current, nowMs: Date.now() }).ok);
        const modified = baselineNow !== null && currentKey !== baselineNow;
        if (!modified && !pendingPreview) {
          const item = itemsNow.find((entry) => entry && entry.operation === current.operation);
          const seed = item ? Sh51QaDraftForItem(item, targetNow) : Sh51QaSeedDraft(itemsNow, null, targetNow);
          if (seed) {
            const key = Sh51QaDraftKey(seed);
            if (currentKey !== key) {
              draftRef.current = seed;
              setDraft(seed);
            }
            if (baselineNow !== key) {
              baselineRef.current = key;
              setBaseline(key);
            }
          }
        } else if (!itemsNow.some((entry) => entry && entry.operation === current.operation)) {
          const seed = Sh51QaSeedDraft(itemsNow, null, targetNow);
          if (seed) {
            const key = Sh51QaDraftKey(seed);
            draftRef.current = seed;
            baselineRef.current = key;
            setDraft(seed);
            setBaseline(key);
          }
          setStaleNote(L('所选操作已不可用，已切回可用项；请重新预览。', 'The selected operation is no longer available; switched back to an available one. Preview again.'));
        }
      }, [viewToken, editorOpen, identity, scopeKey, hasItems]);

      React.useEffect(() => {
        const pending = pendingReadback;
        if (!pending) return;
        const gateForPending = leaveGateRef.current;
        const gateHere = !!(gateForPending && !gateForPending.settled
          && gateForPending.pendingId === pending.noticeId && gateForPending.identity === pending.identity);
        if (!editorOpen) {
          if (gateHere) gateForPending.settle('closed');
          return;
        }
        if (pending.identity !== identityRef.current) {
          if (gateHere) gateForPending.settle('target-changed');
          pendingReadbackRef.current = null;
          setPendingReadback(null);
          return;
        }
        if (loading) return;
        const currentView = viewCandidate;
        const mismatchNotice = noticeRef.current && noticeRef.current.id === pending.noticeId;
        if (currentView && currentView.target && currentView.target.individualId && currentView.target.individualId !== pending.identity) {
          if (gateHere) gateForPending.settle('target-changed');
          pendingReadbackRef.current = null;
          setPendingReadback(null);
          return;
        }
        if (!currentView || currentView.selectionRequired === true || !currentView.target) {
          if (error && !pending.errorNoted) {
            pending.errorNoted = true;
            if (mismatchNotice) {
              setNotice({
                id: pending.noticeId, tone: 'warn',
                text: pending.kind === 'success'
                  ? L(`已应用（服务端确认），但回读失败；请重新读取授权状态核对。可在当前抽屉点击「重新核对」。不会重复提交，也不会自动离开。applied ${pending.appliedCount ?? '—'}，skipped ${pending.skippedCount ?? '—'}。`, `Applied (server-confirmed), but readback failed; reload to verify. Choose “Recheck” in this drawer. Nothing is resubmitted and nothing leaves automatically. applied ${pending.appliedCount ?? '—'}, skipped ${pending.skippedCount ?? '—'}.`)
                  : L('写入结果未知，且回读失败；请重新读取授权状态核对，不会自动重试。可在当前抽屉点击「重新核对」。', 'The write result is unknown and readback failed; reload to verify. Nothing is retried automatically. Choose “Recheck” in this drawer.'),
                technical: L(`回读错误：${String(error)}`, `Readback error: ${String(error)}`),
              });
            }
            if (gateHere) gateForPending.settle('failed');
          }
          return;
        }
        if (pending.oldView && currentView === pending.oldView) return;
        const rule = Sh51QaReadbackRule(currentView, pending);
        pendingReadbackRef.current = null;
        setPendingReadback(null);
        if (gateHere) gateForPending.settle(rule ? 'match' : 'mismatch');
        if (pending.fromSaveAndLeave === true && pending.kind === 'success' && rule) {
          const readbackKey = Sh51QaApplyKey(pending.identity, pending.operation, pending.channelKey || null);
          const readbackRecord = Sh51QaApplyRecord(readbackKey);
          if (readbackRecord && readbackRecord.status === 'unknown') Sh51QaApplyDrop(readbackKey);
        }
        if (!mismatchNotice) return;
        const viewLang = langRef.current;
        const targetNow = currentView.target || null;
        const opLabel = rule
          ? (Sh51QaText(viewLang, rule.operationLabel) || rule.operation)
          : (Sh51QaText(viewLang, (Array.isArray(currentView.items) ? currentView.items : []).find((entry) => entry && entry.operation === pending.operation)?.label) || pending.operation);
        const scopeText = pending.channelKey
          ? (() => { const channel = Sh51QaChannelByKey(targetNow, pending.channelKey); return `${viewLang === 'zh' ? '通道级' : 'channel-specific'}${channel ? ` · ${Sh51QaChannelText(channel, viewLang)}` : ` · ${pending.channelKey}`}`; })()
          : (viewLang === 'zh' ? '个体级' : 'individual-level');
        const modeText = Sh51QaModeLabel(pending.mode, viewLang);
        if (pending.kind === 'success') {
          if (rule) {
            const statusText = Sh51QaRuleStatusLabel(rule.status, viewLang);
            const extra = !['active', 'forbid'].includes(rule.status)
              ? (viewLang === 'zh' ? '规则已写入，但当前不处于生效状态；请核对暂停层、到期时间或复核条件。' : 'The rule was written but is not currently effective; check pause layers, expiry or review conditions.')
              : '';
            setNotice({
              id: pending.noticeId, tone: 'ok',
              text: viewLang === 'zh'
                ? `已应用并回读：${opLabel} → ${modeText}（${scopeText}），当前状态：${statusText}。applied ${pending.appliedCount} · skipped ${pending.skippedCount} · revision ${pending.revision ?? currentView.revision ?? '—'}。${extra}`
                : `Applied and read back: ${opLabel} → ${modeText} (${scopeText}), current status: ${statusText}. applied ${pending.appliedCount} · skipped ${pending.skippedCount} · revision ${pending.revision ?? currentView.revision ?? '—'}. ${extra}`,
            });
          } else {
            setNotice({
              id: pending.noticeId, tone: 'warn',
              text: L(`服务端返回应用成功，但回读未看到匹配规则（${opLabel} → ${modeText}，${scopeText}）；可能未生效或随后被改动。请核对规则列表，可在当前抽屉点击「重新核对」；不会自动重试，也不会自动离开。`, `The server reported success, but readback shows no matching rule (${opLabel} → ${modeText}, ${scopeText}); it may not have taken effect or was changed later. Check the rule list or choose “Recheck” in this drawer; nothing is retried automatically and nothing leaves automatically.`),
            });
          }
          return;
        }
        if (rule) {
          const statusText = Sh51QaRuleStatusLabel(rule.status, viewLang);
          setNotice({
            id: pending.noticeId, tone: 'ok',
            text: viewLang === 'zh'
              ? `回读核对：规则已写入（${opLabel} → ${modeText}，${scopeText}，当前状态：${statusText}）。未自动重放。`
              : `Readback check: the rule is present (${opLabel} → ${modeText}, ${scopeText}, current status: ${statusText}). Nothing was replayed.`,
          });
        } else {
          setNotice({
            id: pending.noticeId, tone: 'warn',
            text: L(`回读核对：未看到匹配规则（${opLabel} → ${modeText}，${scopeText}）；本次写入未确认成功。你的输入已保留，请重新预览后再确认；未自动重放。`, `Readback check: no matching rule was found (${opLabel} → ${modeText}, ${scopeText}); the write is not confirmed. Your input is kept; preview and confirm again. Nothing was replayed.`),
          });
        }
      }, [pendingReadback, viewCandidate, loading, error, editorOpen, identity]);

      React.useEffect(() => {
        /* R1: verify an unresolved apply only in the open drawer, against the
           original target identity. A readback match resolves the unknown and
           replaces the pending state; a mismatch never turns into "unwritten". */
        if (!editorOpen || loading || error) return;
        const currentView = viewCandidate;
        if (!currentView || currentView.selectionRequired === true || !currentView.target) return;
        const identityNow = currentView.target.individualId;
        if (!identityNow || identityNow !== identityRef.current) return;
        const pendingRecords = Sh51QaApplyRecords(identityNow).filter((record) => record.effective === 'unknown');
        if (!pendingRecords.length) return;
        const viewLang = langRef.current;
        for (const record of pendingRecords) {
          /* A post-success record must wait for a fresh view; the pre-apply
             view must not be mistaken for the Host's readback. */
          if (record.oldView && currentView === record.oldView) continue;
          const rule = Sh51QaReadbackRule(currentView, {
            operation: record.operation, mode: record.mode,
            expiresAtUtcMs: record.expiresAtUtcMs ?? null, channelKey: record.channelKey || null,
          });
          if (!rule) continue;
          Sh51QaApplyDrop(record.key);
          const opLabel = Sh51QaText(viewLang, rule.operationLabel)
            || Sh51QaText(viewLang, (Array.isArray(currentView.items) ? currentView.items : []).find((entry) => entry && entry.operation === record.operation)?.label)
            || record.operation;
          const channel = record.channelKey ? Sh51QaChannelByKey(currentView.target, record.channelKey) : null;
          const scopeText = record.channelKey
            ? `${viewLang === 'zh' ? '通道级' : 'channel-specific'}${channel ? ` · ${Sh51QaChannelText(channel, viewLang)}` : ` · ${record.channelKey}`}`
            : (viewLang === 'zh' ? '个体级' : 'individual-level');
          /* The readback proves the draft currently in the editor was written.
             Only when the draft still equals the applied draft do we adopt it as
             the new baseline; later edits are never wiped or marked clean. */
          if (typeof record.draftKey === 'string' && record.draftKey
            && draftRef.current && Sh51QaDraftKey(draftRef.current) === record.draftKey) {
            baselineRef.current = record.draftKey;
            setBaseline(record.draftKey);
          }
          const modeText = Sh51QaModeLabel(record.mode, viewLang);
          const statusText = Sh51QaRuleStatusLabel(rule.status, viewLang);
          const extra = !['active', 'forbid'].includes(rule.status)
            ? (viewLang === 'zh' ? '规则已写入，但当前不处于生效状态；请核对暂停层、到期时间或复核条件。' : 'The rule was written but is not currently effective; check pause layers, expiry or review conditions.')
            : '';
          setNotice({
            id: nextNoticeId(), tone: 'ok',
            text: viewLang === 'zh'
              ? `回读核对：规则已写入（${opLabel} → ${modeText}，${scopeText}，当前状态：${statusText}）。未自动重放。${extra}`
              : `Readback check: the rule is written (${opLabel} → ${modeText}, ${scopeText}, current status: ${statusText}). Nothing was replayed. ${extra}`,
          });
        }
      }, [editorOpen, viewCandidate, loading, error, identity, ledgerTick]);

      React.useEffect(() => {
        const was = wasOpenRef.current;
        wasOpenRef.current = editorOpen;
        if (editorOpen && !was) {
          const node = drawerRef.current || editorRef.current;
          if (node && typeof node.focus === 'function') { try { node.focus(); } catch { /* best effort */ } }
        } else if (!editorOpen && was && returnFocusRef.current) {
          returnFocusRef.current = false;
          Sh51QaFocusNode(triggerRef);
        }
      }, [editorOpen]);

      React.useEffect(() => {
        const prev = prevConfirmRef.current;
        prevConfirmRef.current = confirmClose;
        if (confirmClose && !prev) {
          Sh51QaFocusNode(keepBtnRef);
        } else if (!confirmClose && prev && editorOpen) {
          const node = editorRef.current;
          if (node && typeof node.focus === 'function') { try { node.focus(); } catch { /* best effort */ } }
        }
      }, [confirmClose, editorOpen]);

      return {
        lang, L, instanceId, domId, editorId, editorTitleId, hintId, surface, card, data, moduleName,
        view, loading, error, targetRequired, awaiting, selectionRequired, noTarget: targetRequired,
        target, targetName, targetShort, targetChannelText, archived, ready, hasItems, hasView, items,
        callable, reloadAvailable, pauseActive, pauseGlobal, pauseIndividual, hostNote, summary,
        viewToken, identity, scopeKey, editorOpen, editorVisible, triggerVisible, canEdit, busy, dirty,
        draft, draftKey, baseline, draftValidation, draftProblem, itemForDraft, channelsInfo,
        preview, previewState, previewUsable, previewApplicable, previewAction, previewRawItem,
        canPreview, canApplyPreview, notice, staleNote, confirmClose, pendingReadback,
        submitting, pendingVerification, readbackWaiting, readbackIssue, identityPhase, identityRecords, previewPendingRecord, ledgerTick,
        drawerRef, onOverlayKeyDown,
        showTargetEntry, targetEntryLabel, moduleEntryAvailable, hasTargetEntry,
        triggerRef, editorRef, keepBtnRef,
        toggleEditor, requestClose, discard, keepEditing, cancelPreview, refreshAuth, recheckAuth, goModule, needTarget,
        runPreview, runApply, changeOperation, changeMode, changeScope, changeChannel, changeExpiry,
      };
    }

    function Sh51QaNoticeView(notice) {
      if (!notice) return null;
      const tone = ['ok', 'warn', 'error', 'info'].includes(notice.tone) ? notice.tone : 'info';
      return h('div', { className: 'sh51-qa-live', role: tone === 'error' ? 'alert' : 'status', 'aria-live': tone === 'error' ? 'assertive' : 'polite' },
        h(Sh51Note, { tone, icon: tone === 'ok' ? 'check' : (tone === 'warn' || tone === 'error' ? 'alert' : 'info') },
          h('span', { className: 'sh51-qa-note-main' }, notice.code ? h('code', { className: 'sh51-qa-code', style: { marginRight: '5px' } }, notice.code) : null, notice.text || '')),
        notice.technical
          ? h('details', { className: 'sh51-qa-details' },
            h('summary', null, '技术详情 / Technical details'),
            h('div', { className: 'sh51-qa-details-body' }, notice.technical))
          : null);
    }
    function Sh51QaLoadingRow(ctrl, text) {
      return h('div', { className: 'sh51-qa-spin-row', role: 'status' },
        h(Sh51Spinner, { size: 15, label: ctrl.L('读取中', 'Loading') }),
        h('span', null, text || ctrl.L('正在读取权限状态…', 'Reading authorization state…')));
    }
    function Sh51QaCompactError(ctrl) {
      const raw = String(ctrl.error || 'error');
      return h('div', { className: 'sh51-qa-spin-row', role: 'alert', style: { flexWrap: 'wrap' } },
        h(Sh51Icon, { name: 'alert', size: 15 }),
        h('span', { style: { minWidth: 0, overflowWrap: 'anywhere' } }, ctrl.L('权限状态读取失败：', 'Authorization failed to load: '), h('code', { className: 'sh51-qa-code' }, raw)),
        ctrl.reloadAvailable
          ? h(Sh51Button, { size: 'sm', variant: 'ghost', icon: 'refresh', disabled: ctrl.loading || ctrl.busy || ctrl.submitting || ctrl.readbackWaiting, onClick: ctrl.refreshAuth }, ctrl.L('重试', 'Retry'))
          : null);
    }
    function Sh51QaErrorNote(ctrl) {
      const raw = String(ctrl.error || 'error');
      const explain = Sh51QaCodeText(ctrl.error, ctrl.lang);
      const detail = explain && explain !== raw ? ` · ${explain}` : '';
      return h(Sh51Note, { tone: 'error', role: 'alert', icon: 'alert' },
        h('span', { className: 'sh51-qa-note-main' },
          ctrl.L('授权状态读取失败：', 'Authorization state failed to load: '),
          h('code', { className: 'sh51-qa-code' }, raw), detail,
          ctrl.reloadAvailable
            ? h('span', { className: 'sh51-qa-note-actions' }, h(Sh51Button, { size: 'sm', variant: 'ghost', icon: 'refresh', disabled: ctrl.loading || ctrl.busy || ctrl.submitting || ctrl.readbackWaiting, onClick: ctrl.refreshAuth }, ctrl.L('重新读取', 'Reload')))
            : null));
    }
    function Sh51QaSupportBadges(ctrl, summary, compact = false) {
      if (!summary) return null;
      const badges = [];
      if (summary.scope && summary.scope !== 'none') {
        badges.push(h(Sh51Badge, { key: 'scope', tone: 'outline' }, summary.scope === 'individual'
          ? ctrl.L('个体级', 'Individual-level')
          : (summary.scope === 'channel' ? ctrl.L('通道级', 'Channel-specific') : ctrl.L('范围混合', 'Mixed scopes'))));
      }
      if (summary.hasHost) badges.push(h(Sh51Badge, { key: 'host', tone: 'warn', icon: 'alert' }, compact ? ctrl.L('需 DSH 审批', 'Needs DSH approval') : ctrl.L('即使长期允许仍需 DSH 审批', 'Even a long-term allow still needs DSH approval')));
      if (summary.hasModule) badges.push(h(Sh51Badge, { key: 'module', tone: 'warn', icon: 'shield' }, compact ? ctrl.L('需模块授权', 'Needs module auth') : ctrl.L('仍需模块授权（H/J 等）', 'Module authorization still required (H/J etc.)')));
      if (summary.hasPartial) badges.push(h(Sh51Badge, { key: 'partial', tone: 'neutral' }, compact ? ctrl.L('宿主仍受限', 'Host limits apply') : ctrl.L('宿主/外部效果仍受限', 'Host/external effects still limited')));
      if (summary.hasMissing) badges.push(h(Sh51Badge, { key: 'missing', tone: 'neutral' }, compact ? ctrl.L('暂无执行路径', 'No execution path') : ctrl.L('尚无执行路径', 'No execution path yet')));
      if (ctrl.pauseActive) badges.push(h(Sh51Badge, { key: 'pause', tone: 'warn', icon: 'clock' }, compact ? ctrl.L('暂停中', 'Paused') : ctrl.L('暂停层生效中', 'Pause layer active')));
      if (summary.attention > 0) badges.push(h(Sh51Badge, { key: 'attention', tone: 'warn', icon: 'alert' }, compact ? ctrl.L('有未生效项', 'Needs attention') : ctrl.L('有未生效项', 'Some rules need attention')));
      if (ctrl.submitting) badges.push(h(Sh51Badge, { key: 'submitting', tone: 'brand', icon: 'refresh' }, compact ? ctrl.L('提交中', 'Submitting') : ctrl.L('正在提交', 'Submitting')));
      else if (ctrl.pendingVerification) badges.push(h(Sh51Badge, { key: 'pending', tone: 'warn', icon: 'clock' }, compact ? ctrl.L('待核对', 'Pending') : ctrl.L('结果待核对', 'Pending verification')));
      if (badges.length === 0) return null;
      return h('div', { className: `sh51-qa-badges${compact ? ' sh51-qa-badges--inline' : ''}` }, ...badges);
    }
    function Sh51QaSummaryLine(ctrl, compact) {
      const summary = ctrl.summary;
      if (!summary) return null;
      const badge = h(Sh51Badge, { tone: summary.tone, icon: summary.state === 'mixed' ? 'edit' : (summary.state === 'unconfigured' ? 'info' : 'shield') }, summary.badge);
      if (compact) {
        return h('div', { className: 'sh51-qa-summary-line' },
          badge,
          h('span', { className: 'sh51-qa-summary', title: summary.detail }, summary.tinyDetail),
          Sh51QaSupportBadges(ctrl, summary, true));
      }
      return h('div', { className: 'sh51-qa-summary-wrap' },
        h('div', { className: 'sh51-qa-summary-line' },
          badge,
          h('span', { className: 'sh51-qa-summary', title: summary.detail }, summary.detail)),
        Sh51QaSupportBadges(ctrl, summary, false));
    }
    function Sh51QaEntryButtons(ctrl, compact) {
      if (ctrl.noTarget) {
        if (!ctrl.showTargetEntry) return null;
        return h('span', { className: 'sh51-qa-note-actions' },
          h(Sh51Button, { size: 'sm', variant: 'secondary', icon: 'user', disabled: ctrl.busy || ctrl.submitting, onClick: ctrl.needTarget }, ctrl.targetEntryLabel));
      }
      if (ctrl.view && ctrl.target && ctrl.archived) {
        if (!ctrl.moduleEntryAvailable) return null;
        return h('span', { className: 'sh51-qa-note-actions' },
          h(Sh51Button, { size: 'sm', variant: 'secondary', icon: 'grid', disabled: ctrl.busy || ctrl.submitting, onClick: () => ctrl.goModule('console') }, ctrl.L('打开总控台', 'Open control centre')));
      }
      if (ctrl.hasView && ctrl.target && !ctrl.hasItems) {
        if (!ctrl.moduleEntryAvailable) return null;
        return h('span', { className: 'sh51-qa-note-actions' },
          h(Sh51Button, { size: 'sm', variant: 'secondary', icon: 'external', disabled: ctrl.busy || ctrl.submitting, onClick: () => ctrl.goModule(ctrl.card && ctrl.card.id ? ctrl.card.id : '') }, ctrl.L('在模块中设置', 'Open module settings')));
      }
      return null;
    }
    function Sh51QaHeadline(ctrl, compact) {
      const { L } = ctrl;
      if (ctrl.error && !ctrl.view) {
        return h('div', { className: 'sh51-qa-summary' }, L('权限状态读取失败（无数据）', 'Authorization state failed to load (no data)'));
      }
      if (ctrl.noTarget) {
        return h('div', { className: 'sh51-qa-summary' }, L('需要先选择可靠的个体/查看对象（当前只读）', 'Choose a reliable individual/view first (currently read-only)'));
      }
      if (!ctrl.view) return Sh51QaLoadingRow(ctrl);
      if (ctrl.archived) {
        return h('div', { className: 'sh51-qa-summary' }, L('该个体已归档：中心规则只读，不能写入', 'This individual is archived: central rules are read-only'));
      }
      if (!ctrl.hasItems) {
        return h('div', { className: 'sh51-qa-summary' }, L('本模块没有中心规则项 · 沿用模块授权', 'This module has no central rule items · module authorization applies'));
      }
      return Sh51QaSummaryLine(ctrl, compact);
    }
    function Sh51QaToggle(ctrl, compact) {
      if (!ctrl.triggerVisible) return null;
      return h('span', { className: 'sh51-qa-toggle-wrap', ref: ctrl.triggerRef },
        h(Sh51Button, {
          size: compact ? 'sm' : 'md', variant: ctrl.editorOpen ? 'ghost' : 'secondary',
        icon: 'edit', disabled: ctrl.busy || ctrl.submitting || ctrl.readbackWaiting || (!ctrl.editorOpen && !ctrl.canEdit),
          'aria-expanded': ctrl.editorOpen ? 'true' : 'false',
          'aria-controls': ctrl.editorVisible ? ctrl.editorId : undefined,
          onClick: ctrl.toggleEditor,
        }, ctrl.L('编辑权限', 'Edit permissions')));
    }
    function Sh51QaApplyHint(ctrl) {
      const L = ctrl.L;
      if (ctrl.submitting) return L('正在提交，请稍候；关闭、遮罩、Esc 与导航暂时禁用。', 'Submitting; please wait. Close, backdrop, Esc and navigation are temporarily disabled.');
      if (ctrl.readbackWaiting) return L('已提交，正在回读核对；不会重复提交，也不会自动离开。', 'Submitted; verifying by readback. Nothing is resubmitted and nothing leaves automatically.');
      if (ctrl.previewPendingRecord) return L('该操作结果待核对，暂不重复提交；可重新读取或安全离开。', 'This operation has a pending result and will not be resubmitted; reload or leave safely.');
      if (!ctrl.previewUsable) {
        if (ctrl.pendingVerification) return L('结果待核对，离开不会撤销；不会自动重试。', 'The result is pending verification; leaving will not undo it. Nothing is retried automatically.');
        return ctrl.draftProblem || (ctrl.busy
          ? L('正在处理中…', 'Working…')
          : L('两步：先点击「预览差异」查看真实差异与仍需审批；确认后再点击「保存并应用」。', 'Two steps: click “Preview diff” to see the real diff and remaining approvals first; then click “Save and apply” after confirming.'));
      }
      if (!ctrl.previewApplicable) return L('该预览受保护，不会写入；请取消并重新选择。', 'This preview is protected and would not be written; cancel and choose again.');
      if (ctrl.previewAction === 'none') return L('与现有规则相同，无需写入。', 'Matches the existing rule; nothing needs to be written.');
      if (ctrl.canApplyPreview) return L('预览已展示：确认后点击唯一的主按钮「保存并应用」写入。', 'Preview shown: click the single primary “Save and apply” to write after confirming.');
      if (ctrl.busy) return L('正在处理中…', 'Working…');
      return L('授权状态正在读取或暂不可用，稍后再保存并应用。', 'Authorization state is loading or unavailable; save and apply later.');
    }
    function Sh51QaRenderPreview(ctrl) {
      const { lang, L } = ctrl;
      const preview = ctrl.preview;
      if (!preview || !preview.raw) return null;
      const state = ctrl.previewState;
      const raw = preview.raw;
      const diff = ctrl.previewRawItem;
      if (!state.ok || !diff) {
        return h('div', { className: 'sh51-qa-preview', role: 'region', 'aria-label': L('授权预览（已失效）', 'Authorization preview (invalid)') },
          h(Sh51Note, { tone: 'warn', icon: 'alert' }, Sh51QaPreviewStaleText(state.code, lang)),
          h('div', { className: 'sh51-qa-preview-actions' },
            h(Sh51Button, { size: 'sm', variant: 'ghost', icon: 'close', disabled: ctrl.busy || ctrl.submitting || ctrl.readbackWaiting, onClick: ctrl.cancelPreview }, L('取消预览', 'Cancel preview'))));
      }
      const targetNow = ctrl.target || {};
      const scopeChannel = diff.channelKey ? Sh51QaChannelByKey(targetNow, diff.channelKey) : null;
      const scopeText = diff.channelKey
        ? `${L('通道级', 'Channel-specific')}${scopeChannel ? ` · ${Sh51QaChannelText(scopeChannel, lang)}` : ` · ${diff.channelKey}`}`
        : L('个体级（该个体所有对话）', 'Individual-level (all conversations for this individual)');
      const beforeLabel = Sh51QaModeLabel(diff.before, lang);
      const afterLabel = Sh51QaModeLabel(diff.after, lang);
      const requestedDiffers = diff.requestedMode && diff.requestedMode !== diff.after;
      const beforeBits = [];
      if (diff.beforeStatus && !['inherit', 'active'].includes(diff.beforeStatus)) beforeBits.push(L('状态：', 'status: ') + diff.beforeStatus);
      if (diff.beforeSource) beforeBits.push(L('来源：', 'source: ') + diff.beforeSource);
      if (Number.isFinite(diff.beforeExpiresAtUtcMs)) beforeBits.push(L('到期：', 'expires: ') + Sh51QaFormatTime(diff.beforeExpiresAtUtcMs) + ` (${Sh51QaFormatUtc(diff.beforeExpiresAtUtcMs)})`);
      const afterBits = [];
      if (diff.afterSource) afterBits.push(L('来源：', 'source: ') + diff.afterSource);
      if (Number.isFinite(diff.afterExpiresAtUtcMs)) afterBits.push(L('到期：', 'expires: ') + Sh51QaFormatTime(diff.afterExpiresAtUtcMs) + ` (${Sh51QaFormatUtc(diff.afterExpiresAtUtcMs)})`);
      const support = diff.support || (ctrl.itemForDraft && ctrl.itemForDraft.support) || 'unknown';
      const supportShort = support === 'host-approval-required'
        ? L('即使长期允许，DSH 仍需逐次审批；本预览不改变 Host 审批。', 'Even with a long-term allow, DSH still asks each time; this preview does not change Host approval.')
        : support === 'module-gated'
          ? L('仍需 H/J 等模块自身授权；中心规则不能替代。', 'H/J module authorization is still required; a central rule cannot replace it.')
          : support === 'local-partial'
            ? L('宿主/外部效果仍受限，不能视为完全放行。', 'Host/external effects remain limited; not a blanket allow.')
            : L('仍会检查模块状态、受众、用途与 Host 条件（未知不等于允许）。', 'Module state, audience, purpose and Host conditions are still checked (unknown is not allowed).');
      const notes = [];
      notes.push(h('div', { key: 'note', className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'info', size: 14 }), h('span', null, L('预览不会写入。点击「保存并应用」前请确认目标、范围与差异；Host 会在确认时重新核对目标、渠道、目录修订与模块条件。', 'A preview writes nothing. Before choosing “Save and apply”, confirm the target, scope and diff; the Host re-checks the target, channel, directory revision and module conditions on confirmation.'))));
      if (diff.changes === false || diff.action === 'none') {
        notes.push(h('div', { key: 'none', className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'info', size: 14 }), h('span', null, L('与现有规则相同，无需写入；可以取消预览或关闭。', 'Matches the existing rule; nothing needs to be written. Cancel the preview or close.'))));
      }
      if (diff.overwrite === true) {
        notes.push(h('div', { key: 'overwrite', className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'alert', size: 14 }), h('span', null, L('这会覆盖现有规则', 'This overwrites the existing rule') + (diff.beforeSource ? `（${L('原来源：', 'old source: ')}${diff.beforeSource}）` : '') + (diff.previousMode ? `（${L('原模式：', 'old mode: ')}${Sh51QaModeLabel(diff.previousMode, lang)}）` : '') + '。')));
      }
      if (diff.protected === true || diff.action === 'blocked') {
        notes.push(h('div', { key: 'protected', className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'lock', size: 14 }), h('span', null, L('该预览受保护，不会写入；请重新预览或取消。', 'This preview is protected and would not be written; preview again or cancel.'))));
      }
      if (diff.actionReason) {
        notes.push(h('div', { key: 'reason', className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'info', size: 14 }), h('span', null, `${L('规则动作原因：', 'Rule action reason: ')}${diff.actionReason}`)));
      }
      notes.push(h('div', { key: 'support', className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'shield', size: 14 }), h('span', null, supportShort)));
      if (ctrl.pauseActive) {
        notes.push(h('div', { key: 'pause', className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'clock', size: 14 }), h('span', null, L('暂停层当前生效：即使应用该规则，Agent/后台活动仍会被暂停，直到你解除暂停。', 'A pause layer is active: even with this rule applied, Agent/background activity stays paused until you resume it.'))));
      }
      const technical = h('details', { className: 'sh51-qa-details' },
        h('summary', null, L('预览技术详情', 'Preview technical details')),
        h('div', { className: 'sh51-qa-details-body' },
          h('div', { className: 'sh51-qa-item-meta' }, `${L('目标 individualId：', 'Target individualId: ')}${String((raw.target && raw.target.individualId) || targetNow.individualId || '—')}${raw.target && raw.target.channelKey ? ` · ${L('目标绑定通道：', 'target bound channel: ')}${raw.target.channelKey}` : ''}`),
          h('div', { className: 'sh51-qa-item-meta' }, `${L('预览有效至：', 'Preview valid until: ')}${Sh51QaFormatTime(raw.expiresAtUtcMs)} (${Sh51QaFormatUtc(raw.expiresAtUtcMs)})`),
          raw.baseRevision !== null && raw.baseRevision !== undefined ? h('div', { className: 'sh51-qa-item-meta' }, `${L('授权版本：', 'Authorization revision: ')}${raw.baseRevision}`) : null,
          h('div', { className: 'sh51-qa-item-meta' }, `${L('请求模式：', 'Requested mode: ')}${Sh51QaModeLabel(diff.requestedMode, lang)} · ${L('beforeStatus：', 'beforeStatus: ')}${diff.beforeStatus || '—'} · ${L('operation：', 'operation: ')}${diff.operation || '—'}`),
          Array.isArray(raw.stillNeedsApproval) && raw.stillNeedsApproval.length > 0
            ? h('div', { className: 'sh51-qa-item-meta' }, L('目录中始终需要 DSH 审批的操作（与本次选择无关）：', 'Operations in the catalog that always need DSH approval (unrelated to this selection): '), raw.stillNeedsApproval.map((entry) => `${entry.module} · ${Sh51QaText(lang, entry.label) || entry.operation}${entry.tool ? ` · ${entry.tool}` : ''}`).join(' / '))
            : null));
      return h('div', { className: 'sh51-qa-preview', role: 'region', 'aria-label': L('授权预览（尚未写入）', 'Authorization preview (not written yet)') },
        h('div', { className: 'sh51-qa-preview-head' },
          h('p', { className: 'sh51-qa-preview-title' }, h(Sh51Icon, { name: 'shield', size: 14 }),
            L('授权预览', 'Authorization preview'),
            h(Sh51Badge, { tone: 'warn', icon: 'alert' }, L('尚未写入', 'Not written yet'))),
          h(Sh51Badge, { tone: diff.changes ? 'brand' : 'neutral' }, diff.changes ? L('1 项变化', '1 change') : L('无变化', 'No change'))),
        h('dl', { className: 'sh51-qa-diff' },
          h('dt', null, L('目标', 'Target')), h('dd', null, `${Sh51QaText(lang, raw.target && raw.target.label) || targetNow.label || L('未命名个体', 'Unnamed individual')}`),
          h('dt', null, L('操作', 'Operation')), h('dd', null, h('span', null, Sh51QaText(lang, diff.label) || diff.operation)),
          h('dt', null, L('范围', 'Scope')), h('dd', null, scopeText),
          h('dt', null, L('当前规则', 'Before')), h('dd', null, h('span', { className: 'sh51-qa-arrow' }, h(Sh51Badge, { tone: diff.before === 'forbid' ? 'error' : (diff.before === 'ask' ? 'warn' : 'outline') }, beforeLabel), beforeBits.length ? h('span', { className: 'sh51-qa-source' }, beforeBits.join(' · ')) : null)),
          h('dt', null, L('应用后', 'After')), h('dd', null, h('span', { className: 'sh51-qa-arrow' }, h(Sh51Badge, { tone: diff.after === 'forbid' ? 'error' : (diff.after === 'ask' ? 'warn' : (diff.after === 'inherit' ? 'outline' : 'brand')) }, afterLabel), requestedDiffers ? h('span', { className: 'sh51-qa-source' }, `${L('请求', 'requested')} ${Sh51QaModeLabel(diff.requestedMode, lang)}`) : null, afterBits.length ? h('span', { className: 'sh51-qa-source' }, afterBits.join(' · ')) : null)),
          h('dt', null, L('动作', 'Action')), h('dd', null, Sh51QaActionLabel(diff.action, lang))),
        h('div', { className: 'sh51-qa-checks' }, ...notes),
        raw.note ? h('div', { className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'info', size: 14 }), h('span', null, Sh51QaText(lang, raw.note))) : null,
        technical,
        h('div', { className: 'sh51-qa-preview-actions' },
          h(Sh51Button, { size: 'sm', variant: 'ghost', icon: 'close', disabled: ctrl.busy || ctrl.submitting || ctrl.readbackWaiting, onClick: ctrl.cancelPreview }, L('取消预览', 'Cancel preview')),
          h('span', { className: 'sh51-qa-preview-note' }, L('确认会写入：请查看上方差异后，点击抽屉底部唯一的「保存并应用」。', 'Confirm to write: review the diff above, then click the single “Save and apply” at the bottom of this drawer.'))));
    }
    function Sh51QaRenderEditor(ctrl) {
      const { lang, L, draft, itemForDraft, channelsInfo } = ctrl;
      if (!ctrl.editorVisible || !draft) return null;
      const disabled = ctrl.busy || ctrl.submitting || ctrl.readbackWaiting || !ctrl.canEdit;
      const currentMode = draft.mode || '';
      const channelOptions = Sh51QaChannelOptions(draft, ctrl.target);
      const hasSessionChannel = channelsInfo.hasSession;
      const selectedItem = itemForDraft;
      const expiryMs = currentMode === 'timed' ? Sh51QaDateInputToMs(draft.expiryText) : NaN;
      const expiryUtc = Number.isFinite(expiryMs) ? Sh51QaFormatUtc(expiryMs) : '';
      const currentRuleText = selectedItem && SH51_QA_MODES.includes(selectedItem.ruleMode)
        ? `${Sh51QaModeLabel(selectedItem.ruleMode, lang)} · ${Sh51QaRuleScopeText(selectedItem, lang)}${Number.isFinite(selectedItem.expiresAtUtcMs) ? ` · ${L('到期', 'expires')} ${Sh51QaFormatTime(selectedItem.expiresAtUtcMs)}` : ''}`
        : L('无中心规则（沿用模块授权）', 'No central rule (module authorization applies)');
      const selectedSupport = selectedItem && selectedItem.support ? selectedItem.support : 'unknown';
      const expiryProblem = currentMode === 'timed' && draft.expiryText && !Number.isFinite(expiryMs) ? L('截止时间格式无效。', 'Invalid expiry time format.') : '';
      const readAt = ctrl.view && ctrl.view.checkedAt ? Sh51QaFormatTime(Date.parse(ctrl.view.checkedAt)) : '';
      const target = ctrl.target || {};
      const ruleList = ctrl.hasItems ? h('details', { className: 'sh51-qa-details' },
        h('summary', null, L('模块内操作与当前判定', 'Operations in this module and current decisions')),
        h('div', { className: 'sh51-qa-details-body' },
          h('div', { className: 'sh51-qa-list-head' }, L('模块内操作', 'Operations in this module'), h('span', { className: 'sh51-qa-subtle' }, L(`${ctrl.items.length} 项${readAt ? ` · 读取于 ${readAt}` : ''}`, `${ctrl.items.length} item(s)${readAt ? ` · read at ${readAt}` : ''}`))),
          h('ul', { className: 'sh51-qa-list' }, ...ctrl.items.map((item) => {
            const mode = SH51_QA_MODES.includes(item.ruleMode) ? item.ruleMode : '';
            return h('li', { className: 'sh51-qa-item', key: item.operation },
              h('div', { className: 'sh51-qa-item-row' },
                h('span', { className: 'sh51-qa-item-name' }, Sh51QaText(lang, item.label) || item.operation),
                h(Sh51Badge, { tone: mode === 'forbid' ? 'error' : (mode === 'ask' ? 'warn' : (mode ? 'brand' : 'outline')) }, mode ? Sh51QaSummaryModeLabel(mode, lang) : L('未配置', 'Not configured')),
                h('span', { className: 'sh51-qa-source' }, mode ? L(`来源：中心规则 · ${Sh51QaRuleScopeText(item, lang)}`, `Source: central rule · ${Sh51QaRuleScopeText(item, lang)}`) : L('继承：沿用模块授权（无中心规则）', 'Inherit: module authorization (no central rule)'))),
              h('div', { className: 'sh51-qa-item-meta' }, `${L('当前判定：', 'Current decision: ')}${Sh51QaDecisionText(item, lang)} · ${Sh51QaModuleStateText(item, lang)}`),
              h('div', { className: 'sh51-qa-item-meta' }, Sh51QaSupportText(item.support, lang)));
          }))))
        : null;
      const boundary = h('details', { className: 'sh51-qa-details' },
        h('summary', null, L('规则边界、审批与说明', 'Rule boundaries, approvals and details')),
        h('div', { className: 'sh51-qa-details-body' },
          h('div', { className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'shield', size: 14 }), h('span', null, L('中心规则只约束心海（Agent/后台）发起的操作；你本人在模块界面里的写入不经过这条规则，也不会被它拦截或放开。', 'A central rule constrains only operations initiated by Soulheart (Agent/background); your own writes in the module UI do not go through this rule and are neither blocked nor opened by it.'))),
          h('div', { className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'info', size: 14 }), h('span', null, Sh51QaSupportText(selectedSupport, lang))),
          h('div', { className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'info', size: 14 }), h('span', null, Sh51QaModeHelp(currentMode, lang))),
          ctrl.hostNote || (ctrl.summary && ctrl.summary.hasHost)
            ? h('div', { className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'alert', size: 14 }), h('span', null, ctrl.hostNote || L('DSH 的审批只有“每次询问/从不询问”；本插件不能减免或替代。即使长期允许，仍需 DSH 审批的操作会逐次询问。', 'DSH approval is only ask/never; this plugin cannot reduce or replace it. Even with a long-term allow, operations that need DSH approval still ask every time.')))
            : null,
          ctrl.pauseActive
            ? h('div', { className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'clock', size: 14 }), h('span', null, L(`暂停层当前生效${ctrl.pauseGlobal ? '（全局）' : ''}${ctrl.pauseGlobal && ctrl.pauseIndividual ? '＋' : ''}${ctrl.pauseIndividual ? '（该个体）' : ''}：即使规则允许，Agent/后台活动仍会被暂停；本页不会解除暂停。`, `A pause layer is active${ctrl.pauseGlobal ? ' (global)' : ''}${ctrl.pauseGlobal && ctrl.pauseIndividual ? ' +' : ''}${ctrl.pauseIndividual ? ' (this individual)' : ''}: even an allowing rule cannot run Agent/background activity while paused; this page never resumes it.`)))
            : null,
          h('div', { className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'shield', size: 14 }), h('span', null, L('层级分开：① 中心规则（本页，只约束心海 Agent/后台）；② 模块授权（H/J 等，仍须满足）；③ control.grants 等模块内条件与受众/用途；④ DSH 宿主审批。它们分别检查，中心规则不会绕过 ②③④；“继承/沿用模块授权”只是没有中心规则的显示来源，不代表允许或拒绝。', 'Separate layers: (1) central rules (this page; Soulheart Agent/background only); (2) module authorization (H/J etc.; still required); (3) module conditions such as control.grants, audience and purpose; (4) DSH Host approval. Each is checked separately and a central rule never bypasses 2–4; “inherit/module authorization applies” only means there is no central rule — it means neither allow nor deny.'))),
          selectedItem && selectedItem.note ? h('div', { className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'info', size: 14 }), h('span', null, Sh51QaText(lang, selectedItem.note))) : null));
      const technical = h('details', { className: 'sh51-qa-details' },
        h('summary', null, L('技术详情', 'Technical details')),
        h('div', { className: 'sh51-qa-details-body' },
          h('div', { className: 'sh51-qa-item-meta' }, `${L('当前查看个体：', 'Current individual: ')}${ctrl.targetName || '—'} · ${L('短 ID', 'short id')} ${ctrl.targetShort || '—'} · ${ctrl.archived ? L('已归档', 'archived') : L('有效', 'active')}`),
          h('div', { className: 'sh51-qa-item-meta' }, `${L('原始 individualId：', 'Raw individualId: ')}${target.individualId || '—'} · ${L('绑定通道：', 'Bound channel: ')}${target.channelKey || '—'}`),
          h('div', { className: 'sh51-qa-item-meta' }, `${L('授权 revision：', 'Authorization revision: ')}${ctrl.view && ctrl.view.revision !== undefined ? ctrl.view.revision : '—'} · ${L('protocol：', 'protocol: ')}${ctrl.view && ctrl.view.semanticsVersion !== undefined ? ctrl.view.semanticsVersion : '—'} · ${L('读取于：', 'read at: ')}${readAt || '—'}`),
          h('div', { className: 'sh51-qa-item-meta' }, `${L('操作：', 'Operation: ')}${selectedItem ? selectedItem.operation : '—'} · ${L('ruleId：', 'ruleId: ')}${selectedItem && selectedItem.ruleId ? selectedItem.ruleId : '—'} · ${L('code：', 'code: ')}${selectedItem && selectedItem.code ? selectedItem.code : '—'}`),
          selectedItem ? h('div', { className: 'sh51-qa-item-meta' }, `${L('完整判定：', 'Full decision: ')}${Sh51QaDecisionText(selectedItem, lang)} · ${Sh51QaModuleStateText(selectedItem, lang)}`) : null));
      return h('div', { className: 'sh51-qa-editor', id: ctrl.editorId, ref: ctrl.editorRef, tabIndex: -1, role: 'region', 'aria-label': L('权限规则编辑区', 'Permission rule editor') },
        h('div', { className: 'sh51-qa-fields' },
          h('div', { className: 'sh51-field' },
            h('label', { className: 'sh51-label', htmlFor: `${ctrl.domId}-op` }, L('操作（一次一个）', 'Operation (one at a time)')),
            ctrl.items.length > 1
              ? h('select', { id: `${ctrl.domId}-op`, className: 'sh51-select', value: draft.operation, disabled, onChange: (event) => ctrl.changeOperation(event.target.value) },
                ...ctrl.items.map((item) => h('option', { key: item.operation, value: item.operation }, Sh51QaText(lang, item.label) || item.operation)))
              : h('div', { className: 'sh51-qa-static' }, Sh51QaText(lang, selectedItem && selectedItem.label) || draft.operation)),
          h('div', { className: 'sh51-field' },
            h('label', { className: 'sh51-label', htmlFor: `${ctrl.domId}-mode` }, L('规则模式', 'Rule mode')),
            h('select', { id: `${ctrl.domId}-mode`, className: 'sh51-select', value: currentMode, disabled, onChange: (event) => ctrl.changeMode(event.target.value) },
              h('option', { value: '', disabled: !!(selectedItem && SH51_QA_MODES.includes(selectedItem.ruleMode)) }, L('沿用模块授权（无中心规则）', 'Inherit module authorization (no central rule)')),
              ...SH51_QA_MODES.map((mode) => h('option', { key: mode, value: mode, disabled: mode === 'session' && !hasSessionChannel }, `${Sh51QaModeLabel(mode, lang)}${mode === 'session' && !hasSessionChannel ? L('（无可靠活跃通道）', ' (no reliable active channel)') : ''}`)))),
          h('div', { className: 'sh51-qa-wide' },
            selectedItem && SH51_QA_MODES.includes(currentMode) && (currentMode === 'session' || currentMode === 'timed' || currentMode === 'longterm')
              ? h('div', { className: 'sh51-qa-problem', role: 'status' }, L('即使设置为长期允许，仍需模块授权、DSH 审批（适用时）；暂停层也可能覆盖。本页不会把它显示为完全放行。', 'Even a long-term allow still depends on module authorization and DSH approval (where applicable), and pause layers may override it; this page never presents it as a blanket allow.'))
              : null,
            !hasSessionChannel
              ? h('div', { className: 'sh51-qa-problem', role: 'status' }, L('本次会话模式不可用：当前个体没有可靠的活跃通道（绑定未激活或会话不活跃）。请先绑定/恢复一个活跃会话，或改选其他模式。', 'Session mode is unavailable: this individual has no reliable active channel (binding inactive or session not live). Bind/restore an active session first, or choose another mode.'))
              : null),
          h('div', { className: 'sh51-field' },
            h('label', { className: 'sh51-label', htmlFor: `${ctrl.domId}-scope` }, L('范围', 'Scope')),
            h('select', { id: `${ctrl.domId}-scope`, className: 'sh51-select', value: draft.scope === 'channel' ? 'channel' : 'individual', disabled, onChange: (event) => ctrl.changeScope(event.target.value) },
              h('option', { value: 'individual', disabled: currentMode === 'session' }, L('个体级（该个体所有对话；更具体的通道规则优先）', 'Individual-level (all conversations for this individual; a channel-specific rule takes priority)')),
              h('option', { value: 'channel', disabled: !channelsInfo.hasActive }, L('仅指定通道（只对该会话绑定生效）', 'Specified channel only (valid only for that session binding)')))),
          draft.scope === 'channel' || currentMode === 'session'
            ? h('div', { className: 'sh51-field' },
              h('label', { className: 'sh51-label', htmlFor: `${ctrl.domId}-channel` }, L('通道（只选已绑定的活跃通道，不猜通道）', 'Channel (active bound channels only; never guessed)')),
              h('select', { id: `${ctrl.domId}-channel`, className: 'sh51-select', value: draft.channelKey || '', disabled: disabled || channelOptions.options.length === 0, onChange: (event) => ctrl.changeChannel(event.target.value) },
                h('option', { value: '' }, L('请选择通道', 'Choose a channel')),
                ...channelOptions.options.map((channel) => h('option', { key: channel.channelKey, value: channel.channelKey, disabled: !channelOptions.usableKeys.has(channel.channelKey) }, Sh51QaChannelText(channel, lang) + (channelOptions.usableKeys.has(channel.channelKey) ? '' : L('（不可用于当前模式）', ' (not usable for the current mode)'))))),
              h('div', { className: 'sh51-help' }, L('通道级规则只对所选会话绑定生效，并且优先于个体级规则；个体级规则在该个体所有对话中生效（没有更具体的通道规则时）。', 'A channel-specific rule applies only to the selected session binding and takes priority over an individual-level rule; an individual-level rule applies to all conversations for the individual when no more specific channel rule exists.')))
            : h('div', { className: 'sh51-field' },
              h('span', { className: 'sh51-label' }, L('通道', 'Channel')),
              h('div', { className: 'sh51-help' }, channelsInfo.hasActive ? L('当前为个体级规则，不绑定通道。需要仅对某个会话生效时，选择“仅指定通道”。', 'This is an individual-level rule and is not bound to a channel. Choose “Specified channel only” to limit it to one session.') : L('该个体没有活跃的已绑定通道；只能设置个体级规则（本次会话模式不可用）。', 'This individual has no active bound channel; only an individual-level rule is available (session mode is unavailable).'))),
          currentMode === 'timed'
            ? h('div', { className: 'sh51-field', style: { gridColumn: '1 / -1' } },
              h('label', { className: 'sh51-label', htmlFor: `${ctrl.domId}-expiry` }, L('截止时间（必填，未来时间，最长 366 天）', 'Expiry (required, future, at most 366 days)')),
              h('input', {
                id: `${ctrl.domId}-expiry`, className: 'sh51-input', type: 'datetime-local', value: draft.expiryText,
                step: draft.expiryText && draft.expiryText.length > 16 ? 1 : 60,
                min: Sh51QaDateInput(Math.ceil((Date.now() + 60000) / 60000) * 60000),
                disabled, 'aria-invalid': expiryProblem ? 'true' : undefined,
                onChange: (event) => ctrl.changeExpiry(event.target.value),
              }),
              h('div', { className: 'sh51-help' }, L('按你所在时区的本地时间输入；提交时转换为 UTC 毫秒。', 'Entered as local time in your timezone; converted to UTC milliseconds on submit.'),
                expiryProblem ? ` ${expiryProblem}` : (expiryUtc ? ` ${L('对应 UTC：', 'UTC: ')}${expiryUtc}` : '')))
            : null),
        h('div', { className: 'sh51-qa-ruleline' },
          h('div', null, h('b', null, L('读取时的当前规则：', 'Current rule at read time: ')), currentRuleText),
          h('div', null, h('b', null, L('当前判定：', 'Current decision: ')), Sh51QaDecisionLabel(selectedItem, lang)),
          h('div', null, h('b', null, L('模块条件：', 'Module conditions: ')), Sh51QaModuleStateLabel(selectedItem, lang))),
        h('div', { className: 'sh51-qa-check' }, h(Sh51Icon, { name: 'shield', size: 14 }), h('span', null, L('中心规则只约束 Agent/后台，不拦 owner 在模块 UI 的写入；DSH 审批、模块授权与暂停层仍可能限制。', 'Central rules constrain Agent/background only and do not block owner writes in the module UI; DSH approval, module grants and pause layers may still limit.'))),
        Sh51QaRenderPreview(ctrl),
        ctrl.staleNote ? h('div', { className: 'sh51-qa-live', role: 'status', 'aria-live': 'polite' }, h(Sh51Note, { tone: 'warn', icon: 'alert' }, ctrl.staleNote)) : null,
        ctrl.draftProblem ? h('div', { className: 'sh51-qa-problem', role: 'status' }, ctrl.draftProblem) : null,
        boundary,
        ruleList,
        technical);
    }
    function Sh51QaApplyBanner(ctrl) {
      if (!ctrl.submitting && !ctrl.pendingVerification && !ctrl.readbackWaiting) return null;
      const { L } = ctrl;
      const records = ctrl.identityRecords;
      const record = ctrl.submitting
        ? records.find((entry) => entry.effective === 'inflight')
        : records.find((entry) => entry.effective === 'unknown');
      const item = record ? ctrl.items.find((entry) => entry.operation === record.operation) : null;
      const opLabel = record ? (Sh51QaText(ctrl.lang, item && item.label) || record.operation) : '';
      const scopeText = record && record.channelKey ? L('通道级', 'Channel-specific') : L('个体级', 'Individual-level');
      const who = ctrl.targetName || L('当前个体', 'current individual');
      const waitingReadback = ctrl.readbackWaiting === true && !ctrl.submitting;
      return h('div', { className: `sh51-qa-apply-banner${ctrl.submitting ? ' sh51-qa-apply-banner--submitting' : ''}${waitingReadback ? ' sh51-qa-apply-banner--readback' : ''}`, role: 'status', 'aria-live': 'polite' },
        ctrl.submitting ? h(Sh51Spinner, { size: 16, label: L('正在提交', 'Submitting') })
          : (waitingReadback ? h(Sh51Spinner, { size: 16, label: L('正在回读核对', 'Verifying by readback') }) : h(Sh51Icon, { name: 'clock', size: 16 })),
        h('div', { className: 'sh51-qa-apply-banner-main' },
          h('div', { className: 'sh51-qa-apply-banner-title' }, ctrl.submitting
            ? L('正在提交，请稍候', 'Submitting; please wait')
            : (waitingReadback ? L('已提交，正在回读核对', 'Submitted; verifying by readback') : L('结果待核对，离开不会撤销', 'Pending verification; leaving will not undo it'))),
          h('div', { className: 'sh51-qa-apply-banner-sub' }, ctrl.submitting
            ? L(`${who} · ${opLabel} · ${scopeText}。正在等待 Host 确认；关闭、遮罩、Esc 与切换已暂时禁用。`, `${who} · ${opLabel} · ${scopeText}. Waiting for Host confirmation; close, backdrop, Esc and navigation are temporarily disabled.`)
            : (waitingReadback
              ? L(`${who} · ${opLabel} · ${scopeText}。正在按原目标读取最终规则；不会重复提交。若回读失败或超时，会保留待核对提示与「重新核对」入口。`, `${who} · ${opLabel} · ${scopeText}. Reading the final rule for the original target; nothing is resubmitted. If the readback fails or times out, the pending prompt and “Recheck” entry remain.`)
              : L(`${who} · ${opLabel} · ${scopeText}。不会自动重试或重放；可按原目标回读，或安全离开（离开不会撤销）。`, `${who} · ${opLabel} · ${scopeText}. Nothing is retried or replayed automatically; read back for the original target or leave safely (leaving will not undo it).`)))),
        !ctrl.submitting && !waitingReadback
          ? h(Sh51Button, { size: 'sm', variant: 'ghost', icon: 'refresh', disabled: ctrl.busy || ctrl.loading, onClick: ctrl.refreshAuth }, L('重新读取', 'Reload'))
          : null);
    }
    function Sh51QaDrawerContext(ctrl) {
      const { L, draft, itemForDraft } = ctrl;
      const opLabel = itemForDraft ? (Sh51QaText(ctrl.lang, itemForDraft.label) || itemForDraft.operation) : (draft && draft.operation ? draft.operation : '—');
      let scopeText = '—';
      if (draft) {
        const channelScoped = draft.scope === 'channel' || draft.mode === 'session';
        if (channelScoped) {
          const channel = draft.channelKey ? Sh51QaChannelByKey(ctrl.target, draft.channelKey) : null;
          scopeText = `${L('通道级', 'Channel-specific')}${channel ? ` · ${Sh51QaChannelText(channel, ctrl.lang)}` : (draft.channelKey ? '' : L(' · 未选择通道', ' · no channel selected'))}`;
        } else {
          scopeText = L('个体级', 'Individual-level');
        }
      }
      return h('span', null,
        L('个体：', 'Individual: '), h('b', null, ctrl.targetName || L('未选择', 'none')), ctrl.targetShort ? ` (#${ctrl.targetShort})` : '',
        ' · ', L('操作：', 'Operation: '), h('b', null, opLabel),
        ' · ', L('作用域：', 'Scope: '), h('b', null, scopeText));
    }
    function Sh51QaRenderDrawer(ctrl) {
      if (!ctrl.editorOpen) return null;
      const { L } = ctrl;
      const titleId = `${ctrl.domId}-drawer-title`;
      const contextId = `${ctrl.domId}-drawer-context`;
      const drawer = h('div', {
        className: 'sh51-qa-overlay',
        onMouseDown: (event) => { if (event && event.target === event.currentTarget) ctrl.requestClose(); },
        onKeyDown: ctrl.onOverlayKeyDown,
      },
      h('div', { className: 'sh51-qa-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, 'aria-describedby': contextId, tabIndex: -1, ref: ctrl.drawerRef },
        h('div', { className: 'sh51-qa-drawer-head' },
          h('div', { className: 'sh51-qa-drawer-head-main' },
            h('p', { className: 'sh51-qa-drawer-kicker' }, `${ctrl.moduleName} · ${L('快速权限', 'Quick permissions')}`),
            h('h3', { className: 'sh51-qa-drawer-title', id: titleId }, L('编辑权限', 'Edit permissions')),
            h('p', { className: 'sh51-qa-drawer-context', id: contextId }, Sh51QaDrawerContext(ctrl))),
          h('button', {
            type: 'button', className: 'sh51-iconbtn sh51-qa-drawer-close', 'aria-label': L('关闭编辑', 'Close editor'),
            disabled: ctrl.submitting || ctrl.busy || ctrl.readbackWaiting, onClick: ctrl.requestClose,
          }, h(Sh51Icon, { name: 'close', size: 18 }))),
        Sh51QaApplyBanner(ctrl),
        ctrl.notice ? h('div', { style: { padding: '8px 18px 0', flex: 'none' } }, Sh51QaNoticeView(ctrl.notice)) : null,
        (ctrl.pendingVerification && !ctrl.readbackWaiting)
          ? h('div', { className: 'sh51-qa-recheck', role: 'group', 'aria-label': L('回读核对', 'Readback verification') },
            h(Sh51Button, { size: 'sm', variant: 'secondary', icon: 'refresh', disabled: ctrl.busy || ctrl.submitting || ctrl.readbackWaiting, onClick: ctrl.recheckAuth }, L('重新核对', 'Recheck')),
            h('span', { className: 'sh51-qa-recheck-hint' }, L('只重新读取授权状态，不会重复提交，也不会自动离开。', 'Reads authorization state again; nothing is resubmitted and nothing leaves automatically.')))
          : null,
        h('div', { className: 'sh51-qa-drawer-body' },
          !ctrl.editorVisible
            ? (ctrl.error ? Sh51QaErrorNote(ctrl) : Sh51QaLoadingRow(ctrl, L('正在准备编辑区…', 'Preparing the editor…')))
            : h('div', { className: 'sh51-qa-editor-wrap' },
              ctrl.error ? Sh51QaErrorNote(ctrl) : null,
              Sh51QaRenderEditor(ctrl))),
        h('div', { className: 'sh51-qa-drawer-foot' },
          ctrl.confirmClose
            ? h('div', { className: 'sh51-qa-confirm', role: 'group', 'aria-label': L('未保存更改确认', 'Unsaved changes confirmation'), onKeyDown: (event) => { if (event.key === 'Escape') { event.stopPropagation(); ctrl.keepEditing(); } } },
              h('span', { className: 'sh51-qa-confirm-text' }, L('有未保存的更改或尚未确认的预览。放弃并收起？', 'There are unsaved changes or an unconfirmed preview. Discard and close?')),
              h('span', { className: 'sh51-qa-note-actions', ref: ctrl.keepBtnRef },
                h(Sh51Button, { size: 'sm', variant: 'secondary', onClick: ctrl.keepEditing }, L('继续编辑', 'Keep editing')),
                h(Sh51Button, { size: 'sm', variant: 'danger', onClick: () => ctrl.discard({ returnFocus: true }) }, L('放弃更改', 'Discard changes'))))
            : h('div', { className: 'sh51-qa-actions' },
              h('span', { className: 'sh51-qa-actions-note', id: ctrl.hintId }, Sh51QaApplyHint(ctrl)),
              h(Sh51Button, { size: 'sm', variant: 'ghost', icon: 'refresh', disabled: !ctrl.canPreview, onClick: () => { void ctrl.runPreview(); } }, ctrl.previewUsable ? L('重新预览', 'Preview again') : L('预览差异', 'Preview diff')),
              h(Sh51Button, { size: 'md', variant: 'primary', icon: 'check', disabled: !ctrl.canApplyPreview, 'aria-describedby': ctrl.hintId, onClick: () => { void ctrl.runApply(); } }, L('保存并应用', 'Save and apply'))))));
      return h(Sh51PortalMount, null, drawer);
    }
    function Sh51QaRenderCard(ctrl) {
      const { L } = ctrl;
      return h(React.Fragment, null,
        h('div', { className: 'sh51-qa sh51-qa--card', role: 'group', 'aria-label': L('权限摘要', 'Permission summary'), onClick: (event) => { if (event && typeof event.stopPropagation === 'function') event.stopPropagation(); } },
          h('style', null, SH51_QA_STYLE),
          h('div', { className: 'sh51-qa-bar' },
            h('span', { className: 'sh51-qa-icon' }, h(Sh51Icon, { name: 'shield', size: 15 })),
            h('div', { className: 'sh51-qa-bar-main' }, Sh51QaHeadline(ctrl, true)),
            Sh51QaToggle(ctrl, true)),
          ctrl.error ? Sh51QaCompactError(ctrl) : null,
          ctrl.noTarget ? Sh51QaEntryButtons(ctrl, true) : null,
          ctrl.view && ctrl.archived ? Sh51QaEntryButtons(ctrl, true) : null,
          ctrl.view && ctrl.target && !ctrl.hasItems ? Sh51QaEntryButtons(ctrl, true) : null),
        Sh51QaRenderDrawer(ctrl));
    }
    function Sh51QaRenderPanel(ctrl) {
      const { L } = ctrl;
      const titleId = `${ctrl.domId}-title`;
      return h(React.Fragment, null,
        h('section', { className: 'sh51-card sh51-qa sh51-qa--panel', 'aria-labelledby': titleId },
          h('style', null, SH51_QA_STYLE),
          h('div', { className: 'sh51-qa-head' },
            h('div', { className: 'sh51-qa-head-main' },
              h('div', { className: 'sh51-qa-title-row' },
                h('span', { className: 'sh51-qa-icon' }, h(Sh51Icon, { name: 'shield', size: 17 })),
                h('h3', { className: 'sh51-qa-title', id: titleId }, L('快速权限', 'Quick permissions')),
                h('span', { className: 'sh51-qa-kicker' }, ctrl.moduleName))),
            h('div', { className: 'sh51-qa-head-actions' },
              h(Sh51Button, { size: 'sm', variant: 'ghost', icon: 'refresh', iconOnly: true, 'aria-label': L('重新读取权限状态', 'Reload permission state'), disabled: ctrl.loading || ctrl.busy || ctrl.submitting || ctrl.readbackWaiting || !ctrl.reloadAvailable, onClick: ctrl.refreshAuth }),
              Sh51QaToggle(ctrl, false))),
          h('div', { className: 'sh51-qa-body', style: { marginTop: 8 } },
            !ctrl.view && !ctrl.error && !ctrl.noTarget ? Sh51QaLoadingRow(ctrl) : null,
            ctrl.error ? Sh51QaCompactError(ctrl) : null,
            ctrl.noTarget
              ? h(Sh51Note, { tone: 'info', icon: 'user' },
                h('span', { className: 'sh51-qa-note-main' }, L('需要先选择可靠的个体/查看对象；当前只读，不会猜测。', 'Choose a reliable individual/view first; this area is read-only and never guesses.'), Sh51QaEntryButtons(ctrl, false)))
              : null,
            ctrl.view && ctrl.target && ctrl.archived
              ? h(Sh51Note, { tone: 'warn', icon: 'alert' },
                h('span', { className: 'sh51-qa-note-main' }, L('该个体已归档：中心规则只读，不能写入。', 'This individual is archived: central rules are read-only and cannot be written.'), Sh51QaEntryButtons(ctrl, false)))
              : null,
            ctrl.view && ctrl.target && !ctrl.archived && !ctrl.hasItems
              ? h(Sh51Note, { tone: 'info', icon: 'info' },
                h('span', { className: 'sh51-qa-note-main' }, L('本模块没有中心规则项；沿用模块授权。', 'This module has no central rule items; module authorization applies.'), Sh51QaEntryButtons(ctrl, false)))
              : null,
            ctrl.hasItems ? Sh51QaSummaryLine(ctrl, false) : null)),
        Sh51QaRenderDrawer(ctrl));
    }
    function Sh51QaView(ctrl) {
      return ctrl.surface === 'card' ? Sh51QaRenderCard(ctrl) : Sh51QaRenderPanel(ctrl);
    }
    function Sh51CardPermission({ card, lang, data, call, auth, authLoading, authError, reloadAuth, registerEditorGuard, requestAction, scopeKey, onOpenModule, onNeedTarget }) {
      const ctrl = Sh51QaController({
        card, lang, data, call, auth, authLoading, authError, reloadAuth, registerEditorGuard, requestAction,
        scopeKey, surface: 'card', onRefresh: null, onOpenModule, onNeedTarget,
      });
      return Sh51QaView(ctrl);
    }
    function Sh51QuickAuthPanel({ card, lang, data, call, auth, authLoading, authError, reloadAuth, registerEditorGuard, requestAction, scopeKey, onRefresh, onNeedTarget, onOpenModule }) {
      const ctrl = Sh51QaController({
        card, lang, data, call, auth, authLoading, authError, reloadAuth, registerEditorGuard, requestAction,
        scopeKey, surface: 'panel', onRefresh, onOpenModule, onNeedTarget,
      });
      return Sh51QaView(ctrl);
    }
