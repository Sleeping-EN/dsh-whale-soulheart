    /* Soulheart 5.1.0 individual hero — real directory identity, conversations and guarded management. Owned by W3. */

    const SH51_HERO_STYLE = `
.sh51-hero-wrap{container-type:inline-size;container-name:sh51-hero;min-width:0}
.sh51-hero{position:relative;isolation:isolate;overflow:hidden;border-radius:24px;padding:24px 26px 20px;border:1px solid var(--sh51-border);border-color:color-mix(in srgb,var(--sh51-brand) 16%,var(--sh51-border));color:var(--sh51-text);background:linear-gradient(115deg,var(--sh51-surface),var(--sh51-surface-2));background:linear-gradient(115deg,color-mix(in srgb,#7cc8ff 24%,var(--sh51-surface)),color-mix(in srgb,#8ea8ff 28%,var(--sh51-surface)) 48%,color-mix(in srgb,#b89cff 26%,var(--sh51-surface)));box-shadow:0 16px 44px color-mix(in srgb,var(--sh51-brand) 10%,transparent)}
.sh51-hero-waves{position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;color:var(--sh51-surface)}
.sh51-hero-alerts{position:relative;display:flex;flex-direction:column;gap:8px;margin-bottom:14px}
.sh51-hero-notice-row{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.sh51-hero-notice-x{appearance:none;border:0;background:transparent;color:inherit;opacity:.75;width:22px;height:22px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none}
.sh51-hero-notice-x:hover{opacity:1;background:color-mix(in srgb,var(--sh51-surface) 55%,transparent)}
.sh51-hero-notice-x:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:1px}
.sh51-hero-body{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(250px,300px);gap:22px;align-items:start}
.sh51-hero-body--single{grid-template-columns:minmax(0,1fr)}
.sh51-hero-main{display:flex;align-items:flex-start;gap:18px;min-width:0}
.sh51-hero-avatar{appearance:none;position:relative;flex:none;width:112px;height:112px;padding:0;border:0;border-radius:50%;background:linear-gradient(145deg,color-mix(in srgb,var(--sh51-blue,#6c8ff5) 28%,var(--sh51-surface)),color-mix(in srgb,var(--sh51-purple,#9b83ef) 30%,var(--sh51-surface)));color:var(--sh51-text);display:flex;align-items:center;justify-content:center;overflow:visible;box-shadow:0 0 0 4px color-mix(in srgb,var(--sh51-surface) 78%,transparent),0 12px 30px color-mix(in srgb,var(--sh51-brand) 16%,transparent);font-size:38px;line-height:1;font-weight:700;cursor:pointer}
.sh51-hero-avatar:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:5px}
.sh51-hero-avatar:disabled{cursor:default;opacity:.72}
.sh51-hero-avatar--static{cursor:default;box-shadow:none;background:color-mix(in srgb,var(--sh51-surface) 55%,transparent);border:1px dashed var(--sh51-border-strong);color:var(--sh51-muted);font-size:0}
.sh51-hero-avatar img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}
.sh51-hero-avatar-glyph{display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:50%;overflow:hidden;user-select:none}
.sh51-hero-avatar-badge{position:absolute;right:-2px;bottom:2px;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--sh51-surface);color:var(--sh51-text);border:1px solid var(--sh51-border);box-shadow:0 2px 8px rgba(40,60,110,.12)}
.sh51-hero-id{min-width:0;flex:1}
.sh51-hero-eyebrow{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-height:20px}
.sh51-hero-kicker{display:inline-flex;align-items:center;gap:6px;font-size:11px;line-height:1.4;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--sh51-muted)}
.sh51-hero-kicker--plain{letter-spacing:0;text-transform:none;font-size:11.5px}
.sh51-hero-kicker-dot{width:7px;height:7px;border-radius:50%;background:var(--sh51-brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--sh51-brand) 16%,transparent)}
.sh51-hero-name-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:5px;min-width:0}
.sh51-hero-name{margin:0;font-size:clamp(24px,2.2vw,31px);line-height:1.14;font-weight:700;letter-spacing:-.02em;color:var(--sh51-text);overflow-wrap:anywhere;min-width:0}
.sh51-hero-name-edit{appearance:none;flex:none;width:30px;height:30px;border:1px solid transparent;border-radius:9px;background:color-mix(in srgb,var(--sh51-surface) 46%,transparent);color:var(--sh51-muted);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.sh51-hero-name-edit:hover{background:color-mix(in srgb,var(--sh51-surface) 82%,transparent);color:var(--sh51-text);border-color:var(--sh51-border)}
.sh51-hero-name-edit:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-hero-targetline{margin:6px 0 0;font-size:12px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-hero-meta{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}
.sh51-hero-metapill{display:inline-flex;align-items:center;gap:6px;max-width:100%;border:1px solid color-mix(in srgb,var(--sh51-surface) 46%,var(--sh51-border));border-radius:999px;background:color-mix(in srgb,var(--sh51-surface) 56%,transparent);padding:4px 9px;font-size:11px;line-height:1.45;color:var(--sh51-muted);min-width:0}
.sh51-hero-metapill svg{flex:none}
.sh51-hero-metapill span{min-width:0;overflow-wrap:anywhere}
.sh51-hero-targetnote{margin-top:9px}
.sh51-hero-chats{margin-top:12px;min-width:0}
.sh51-hero-chats-head{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:11px;line-height:1.45;color:var(--sh51-muted)}
.sh51-hero-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px;min-width:0}
.sh51-hero-chip{display:inline-flex;align-items:center;gap:5px;max-width:100%;border:1px solid color-mix(in srgb,var(--sh51-surface) 42%,var(--sh51-border));border-radius:999px;background:color-mix(in srgb,var(--sh51-surface) 72%,transparent);padding:4px 9px;font-size:11px;line-height:1.45;color:var(--sh51-text);min-width:0}
.sh51-hero-chip svg{flex:none;color:var(--sh51-muted)}
.sh51-hero-chip-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:min(48vw,230px)}
.sh51-hero-chip-tag{flex:none;font-size:10px;font-weight:700;color:var(--sh51-text)}
.sh51-hero-chip--current{border-color:color-mix(in srgb,var(--sh51-brand) 36%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-surface) 84%,var(--sh51-brand) 9%)}
.sh51-hero-chip-more{font-size:10.5px;color:var(--sh51-muted);align-self:center}
.sh51-hero-chips-note{margin:7px 0 0;font-size:10.5px;line-height:1.5;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-hero-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px}
.sh51-hero-actions .sh51-btn{background:color-mix(in srgb,var(--sh51-surface) 62%,transparent);border-color:color-mix(in srgb,var(--sh51-surface) 40%,var(--sh51-border));box-shadow:none;font-size:11.5px;padding:6px 10px;border-radius:9px}
.sh51-hero-actions .sh51-btn:hover{background:color-mix(in srgb,var(--sh51-surface) 90%,transparent);border-color:var(--sh51-border-strong)}
.sh51-hero-side{display:flex;flex-direction:column;gap:10px;min-width:0}
.sh51-hero-sidecard{border:1px solid color-mix(in srgb,var(--sh51-surface) 38%,var(--sh51-border));border-radius:18px;background:color-mix(in srgb,var(--sh51-surface) 80%,transparent);padding:13px 14px;min-width:0;box-shadow:0 8px 26px color-mix(in srgb,var(--sh51-brand) 7%,transparent)}
.sh51-hero-conv-head,.sh51-hero-wish-head{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.sh51-hero-conv-head .sh51-badge,.sh51-hero-wish-head .sh51-badge{margin-left:auto}
.sh51-hero-conv-where{margin:7px 0 0;font-size:12px;line-height:1.5;font-weight:600;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-hero-conv-bound{display:flex;align-items:flex-start;gap:6px;margin-top:6px;font-size:11.5px;line-height:1.5;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-hero-conv-bound svg{flex:none;margin-top:2px;color:var(--sh51-muted)}
.sh51-hero-compare{display:flex;align-items:flex-start;gap:6px;margin-top:7px;padding:6px 8px;border-radius:10px;font-size:10.5px;line-height:1.5;background:color-mix(in srgb,var(--sh51-surface-2) 80%,transparent);color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-hero-compare svg{flex:none;margin-top:1px}
.sh51-hero-compare--ok{background:color-mix(in srgb,var(--sh51-ok) 10%,var(--sh51-surface));color:var(--sh51-text);border-left:2px solid var(--sh51-ok)}
.sh51-hero-compare--warn{background:color-mix(in srgb,var(--sh51-warn) 13%,var(--sh51-surface));color:var(--sh51-text);border-left:2px solid var(--sh51-warn)}
.sh51-hero-compare--error{background:color-mix(in srgb,var(--sh51-error) 10%,var(--sh51-surface));color:var(--sh51-text);border-left:2px solid var(--sh51-error)}
.sh51-hero-conv-note{margin:7px 0 0;font-size:10px;line-height:1.5;color:var(--sh51-muted)}
.sh51-hero-wish-icon{width:28px;height:28px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--sh51-purple,#9b83ef) 15%,var(--sh51-surface));color:var(--sh51-purple,#9b83ef);flex:none}
.sh51-hero-collapse{appearance:none;border:0;background:transparent;color:var(--sh51-muted);font:inherit;font-size:10.5px;line-height:1.4;padding:3px 5px;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;gap:3px;flex:none}
.sh51-hero-collapse:hover{color:var(--sh51-text);background:color-mix(in srgb,var(--sh51-surface-2) 80%,transparent)}
.sh51-hero-collapse:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:1px}
.sh51-hero-wish-item{appearance:none;display:flex;align-items:flex-start;gap:7px;width:100%;text-align:left;margin-top:9px;padding:8px 9px;border:1px solid color-mix(in srgb,var(--sh51-brand) 20%,var(--sh51-border));border-radius:11px;background:color-mix(in srgb,var(--sh51-surface) 70%,transparent);color:var(--sh51-text);font:inherit;font-size:11.5px;line-height:1.5;cursor:pointer}
.sh51-hero-wish-item:hover{background:color-mix(in srgb,var(--sh51-surface) 92%,transparent);border-color:color-mix(in srgb,var(--sh51-brand) 38%,var(--sh51-border))}
.sh51-hero-wish-item:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-hero-wish-item-main{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px}
.sh51-hero-wish-source{font-size:10px;line-height:1.4;font-weight:700;letter-spacing:.02em;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-hero-wish-title{min-width:0;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sh51-hero-wish-item>svg{flex:none;margin-top:3px;color:var(--sh51-muted)}
.sh51-hero-wish-state{margin:9px 0 0;font-size:11px;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-hero-wish-foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:9px}
.sh51-hero-wish-foot .sh51-btn{padding:5px 9px;font-size:11px}
.sh51-hero-wish-hint{font-size:10px;line-height:1.45;color:var(--sh51-muted);margin-left:auto}
.sh51-hero-foot{position:relative;display:flex;align-items:flex-start;gap:7px;margin-top:14px;padding-top:11px;border-top:1px solid color-mix(in srgb,var(--sh51-surface) 40%,var(--sh51-border));font-size:10.5px;line-height:1.55;color:var(--sh51-muted)}
.sh51-hero-foot svg{flex:none;margin-top:2px}
.sh51-hero-legacy{font-size:12.5px;line-height:1.6;color:var(--sh51-text);--sh-font-page:1.75rem;--sh-font-section:1.375rem;--sh-font-title:1.125rem;--sh-font-body:.9375rem;--sh-font-help:.8125rem;--sh-control-border:var(--sh51-border-strong)}
.sh51-hero-legacy .soulheart-actions>input,.sh51-hero-legacy .soulheart-actions>select{min-height:34px;max-width:100%;border:1px solid var(--sh51-border);border-radius:9px;background:var(--sh51-bg);color:var(--sh51-text);font:inherit;font-size:12px;padding:6px 9px}
.sh51-hero-legacy .soulheart-actions>input:focus-visible,.sh51-hero-legacy .soulheart-actions>select:focus-visible,.sh51-hero-legacy .soulheart-view-field input:focus-visible,.sh51-hero-legacy .soulheart-view-field select:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:1px}
.sh51-hero-dialog-lead{margin:0 0 10px;font-size:12px;line-height:1.6;color:var(--sh51-muted)}
.sh51-hero-viewlist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:7px}
.sh51-hero-viewitem{appearance:none;display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:1px solid var(--sh51-border);border-radius:13px;background:var(--sh51-surface);color:var(--sh51-text);font:inherit;padding:10px 11px;cursor:pointer}
.sh51-hero-viewitem:hover{border-color:color-mix(in srgb,var(--sh51-brand) 34%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-brand) 4%,var(--sh51-surface))}
.sh51-hero-viewitem:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-hero-viewitem:disabled{opacity:.56;cursor:not-allowed}
.sh51-hero-viewitem--current{border-color:color-mix(in srgb,var(--sh51-brand) 45%,var(--sh51-border));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--sh51-brand) 25%,transparent)}
.sh51-hero-viewglyph{flex:none;width:34px;height:34px;border-radius:11px;display:inline-flex;align-items:center;justify-content:center;font-size:17px;background:color-mix(in srgb,var(--sh51-brand) 9%,var(--sh51-surface));border:1px solid var(--sh51-border)}
.sh51-hero-viewmain{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.sh51-hero-viewname{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12.5px;line-height:1.45;font-weight:700;min-width:0;overflow-wrap:anywhere}
.sh51-hero-viewmeta{font-size:10.5px;line-height:1.5;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-hero-viewarrow{flex:none;color:var(--sh51-muted);display:inline-flex}
.sh51-hero-avatar-edit{display:flex;align-items:flex-start;gap:14px;flex-wrap:wrap}
.sh51-hero-avatar-preview{flex:none;width:96px;height:96px;border-radius:50%;overflow:hidden;border:1px solid var(--sh51-border);background:var(--sh51-surface-2);display:flex;align-items:center;justify-content:center;font-size:34px;color:var(--sh51-text)}
.sh51-hero-avatar-preview img{width:100%;height:100%;object-fit:cover;display:block}
.sh51-hero-avatar-fields{flex:1;min-width:190px;display:flex;flex-direction:column;gap:8px}
.sh51-hero-file{position:relative;display:inline-flex;align-items:center;gap:7px;align-self:flex-start;border:1px solid var(--sh51-border);border-radius:9px;background:var(--sh51-surface);color:var(--sh51-text);font-size:12px;line-height:1.4;font-weight:600;padding:7px 11px;cursor:pointer;overflow:hidden}
.sh51-hero-file:hover{background:var(--sh51-surface-2);border-color:var(--sh51-border-strong)}
.sh51-hero-file:focus-within{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-hero-file input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.sh51-hero-file--disabled{opacity:.5;cursor:not-allowed}
.sh51-hero-file--disabled input{cursor:not-allowed}
.sh51-hero-filemeta{margin:0;font-size:11px;line-height:1.5;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-hero-formhelp{margin:0;font-size:11px;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-hero-resetrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px;padding-top:9px;border-top:1px solid var(--sh51-border)}
.sh51-hero-resetrow .sh51-small{flex:1;min-width:140px}
.sh51-hero-warnnote{margin-bottom:10px}
@container sh51-hero (max-width:840px){.sh51-hero-body{grid-template-columns:minmax(0,1fr)}.sh51-hero-side{flex-direction:row;flex-wrap:wrap}.sh51-hero-sidecard{flex:1 1 260px}}
@container sh51-hero (max-width:560px){.sh51-hero{padding:18px 16px 16px;border-radius:20px}.sh51-hero-main{gap:13px}.sh51-hero-avatar{width:76px;height:76px;font-size:28px}.sh51-hero-avatar-badge{width:25px;height:25px}.sh51-hero-side{flex-direction:column}.sh51-hero-sidecard{flex:1 1 auto}.sh51-hero-actions .sh51-btn{flex:1 1 auto}}
@container sh51-hero (max-width:400px){.sh51-hero-main{flex-direction:column}.sh51-hero-avatar{width:64px;height:64px;font-size:24px}.sh51-hero-name{font-size:21px}.sh51-hero-actions .sh51-btn{flex:1 1 100%;justify-content:flex-start}.sh51-hero-chip-label{max-width:min(70vw,230px)}}
@media (max-width:900px){.sh51-hero-body{grid-template-columns:minmax(0,1fr)}.sh51-hero-side{flex-direction:row;flex-wrap:wrap}.sh51-hero-sidecard{flex:1 1 260px}}
@media (max-width:640px){.sh51-hero{padding:18px 16px 16px;border-radius:20px}.sh51-hero-main{gap:13px}.sh51-hero-avatar{width:76px;height:76px;font-size:28px}.sh51-hero-avatar-badge{width:25px;height:25px}.sh51-hero-name{font-size:23px}.sh51-hero-side{flex-direction:column}.sh51-hero-sidecard{flex:1 1 auto}.sh51-hero-actions .sh51-btn{flex:1 1 auto}}
@media (max-width:420px){.sh51-hero-main{flex-direction:column}.sh51-hero-avatar{width:64px;height:64px;font-size:24px}.sh51-hero-name{font-size:21px}.sh51-hero-actions .sh51-btn{flex:1 1 100%;justify-content:flex-start}}
`;

    function sh51HeroSanitize(value, max = 200) {
      const limit = typeof max === 'number' && max > 0 ? max : 200;
      const raw = typeof value === 'string' ? value : (value === null || value === undefined ? '' : String(value));
      return raw.replace(/\s+/g, ' ').trim().slice(0, limit);
    }

    function sh51HeroErrorText(code, lang) {
      const key = typeof code === 'string' ? code : '';
      const zh = {
        'stale-directory': '目录刚被其他操作更新；请再试一次。',
        'preview-stale': '预览已过期或目录已变化；请重新生成预览。',
        'preview-expired': '预览已过期；请重新生成预览。',
        'preview-not-found': '找不到这个预览（可能已被应用或清理）；请重新预览并核对结果。',
        'confirmation-token-invalid': '确认信息无效；请重新生成预览。',
        'label-too-long': '名称最多 60 个字符。',
        'invalid-label': '名称包含不可用字符（如控制字符）。',
        'individual-name-required': '名称不能为空。',
        'fish-not-found': '这个个体已不在目录中；请刷新后重新选择。',
        'individual-archived': '这个个体已归档；请先恢复它。',
        'avatar-image-required': '没有读到图片数据；请重新选择文件。',
        'avatar-image-invalid': '图片数据无效；请重新选择文件。',
        'avatar-image-too-large': '图片超过 96 KiB 上限；请压缩后再试。',
        'avatar-image-format-not-allowed': '仅支持 PNG / JPEG / WebP 图片。',
        'avatar-image-content-mismatch': '文件内容与声明的图片格式不一致；请重新导出图片。',
        'view-target-invalid': '这个总览的目标当前无法核实；请重绑或另选。',
        'view-target-missing': '这个总览还没有绑定目标。',
        'view-target-changed': '这个总览的目标版本已变化；请刷新后重试。',
        'view-target-verification-unavailable': 'Host 暂时无法核实这个总览的目标；请稍后重试。',
        'view-hidden': '这个总览已隐藏；请先在管理总览中恢复。',
        'view-removed': '这个总览已被移除。',
        'view-not-found': '找不到这个总览；请刷新。',
        'view-select-failed': '切换总览没有完成；请重试。',
        'stale-snapshot': '快照读取顺序已过期；页面会重新读取。',
        'snapshot-failed': '快照读取没有完成；请重试或刷新。',
        'host-unreachable': 'Host 连接暂不可用；请稍后重试。',
        'console-resolution-failed': '读取当前查看对象失败；请刷新。',
        'unknown-method': '当前 Host 未提供这个接口；其他模块仍可用。',
        'soulheart/unknown-method': '当前 Host 未提供这个接口；其他模块仍可用。',
        'method-not-found': '当前 Host 未提供这个接口；其他模块仍可用。',
        'target-invalid': '这个目标暂时无法核实；请刷新或在管理总览中重绑。',
        'target-verification-unavailable': 'Host 暂时无法核实这个目标；请稍后重试。',
      };
      const en = {
        'stale-directory': 'The overview directory was just updated by another action; try again.',
        'preview-stale': 'The preview is stale or the directory changed; generate a new preview.',
        'preview-expired': 'The preview expired; generate a new preview.',
        'preview-not-found': 'The preview was not found (it may have been applied or cleared); preview again and check the result.',
        'confirmation-token-invalid': 'The confirmation is invalid; generate a new preview.',
        'label-too-long': 'The name can be at most 60 characters.',
        'invalid-label': 'The name contains characters that are not allowed (such as control characters).',
        'individual-name-required': 'The name must not be empty.',
        'fish-not-found': 'This individual is no longer in the directory; refresh and choose again.',
        'individual-archived': 'This individual is archived; restore it first.',
        'avatar-image-required': 'No image data was read; choose the file again.',
        'avatar-image-invalid': 'The image data is invalid; choose the file again.',
        'avatar-image-too-large': 'The image is larger than the 96 KiB limit; compress it and try again.',
        'avatar-image-format-not-allowed': 'Only PNG / JPEG / WebP images are supported.',
        'avatar-image-content-mismatch': 'The file content does not match its declared image format; export it again.',
        'view-target-invalid': 'The target of this view cannot be verified right now; rebind it or choose another.',
        'view-target-missing': 'This view has no bound target yet.',
        'view-target-changed': 'The target version of this view changed; refresh and try again.',
        'view-target-verification-unavailable': 'The Host cannot verify this view target right now; try again later.',
        'view-hidden': 'This view is hidden; restore it in Manage overviews first.',
        'view-removed': 'This view was removed.',
        'view-not-found': 'The view was not found; refresh.',
        'view-select-failed': 'Switching the view did not complete; try again.',
        'stale-snapshot': 'The snapshot read is out of order; the page will read again.',
        'snapshot-failed': 'The snapshot read did not complete; retry or refresh.',
        'host-unreachable': 'The Host connection is unavailable; try again later.',
        'console-resolution-failed': 'Reading the currently viewed object failed; refresh.',
        'unknown-method': 'This Host does not provide that interface yet; other modules keep working.',
        'soulheart/unknown-method': 'This Host does not provide that interface yet; other modules keep working.',
        'method-not-found': 'This Host does not provide that interface yet; other modules keep working.',
        'target-invalid': 'This target cannot be verified right now; refresh or rebind it in Manage overviews.',
        'target-verification-unavailable': 'The Host cannot verify this target right now; try again later.',
      };
      const table = lang === 'zh' ? zh : en;
      if (key && Object.prototype.hasOwnProperty.call(table, key)) return table[key];
      if (!key) return lang === 'zh' ? '操作没有完成。' : 'The action did not complete.';
      return sh51HeroSanitize(key, 120);
    }

    function sh51HeroThrownText(error, lang) {
      if (error && typeof error === 'object' && typeof error.code === 'string' && error.code) return sh51HeroErrorText(error.code, lang);
      const message = error && typeof error === 'object' && typeof error.message === 'string' ? error.message : '';
      const cleaned = sh51HeroSanitize(message, 200);
      if (cleaned) return cleaned;
      return lang === 'zh' ? '请求没有完成；请稍后重试。' : 'The request did not complete; try again.';
    }

    function sh51HeroReasonText(code, lang) {
      const key = typeof code === 'string' && code ? code : '';
      if (!key) return lang === 'zh' ? '需要先选择一个查看对象。' : 'Choose an object to view first.';
      const legacy = consoleReasonText(key, lang);
      if (legacy && legacy !== key) return legacy;
      return sh51HeroErrorText(key, lang);
    }

    function sh51HeroViewCustomLabel(view) {
      return view && typeof view.customLabel === 'string' && view.customLabel.trim() ? view.customLabel.trim() : '';
    }

    function sh51HeroViewName(view, lang) {
      if (!view) return '';
      const custom = sh51HeroViewCustomLabel(view);
      if (custom) return custom;
      const labels = view.labels && typeof view.labels === 'object' ? view.labels : null;
      const label = labels ? (lang === 'zh' ? (labels.zh || labels.en) : (labels.en || labels.zh)) : '';
      if (typeof label === 'string' && label.trim()) return label.trim();
      if (typeof view.label === 'string' && view.label.trim()) return view.label.trim();
      return lang === 'zh' ? `总览-${view.number ?? ''}` : `Overview ${view.number ?? ''}`;
    }

    function sh51HeroSessionRow(sessions, sessionId) {
      if (!sessions || !sessions.byId || typeof sessionId !== 'string' || !sessionId) return null;
      const row = sessions.byId.get(sessionId);
      return row && typeof row === 'object' ? row : null;
    }

    function sh51HeroSessionName(sessions, sessionId, stored, lang) {
      const row = sh51HeroSessionRow(sessions, sessionId);
      const fromRow = row && typeof row.displayName === 'string' ? row.displayName.trim() : '';
      const storedText = typeof stored === 'string' ? stored.trim() : '';
      const shortId = typeof sessionId === 'string' && sessionId ? (sessionId.length <= 6 ? sessionId : sessionId.slice(-6)) : '';
      if (fromRow) return fromRow;
      if (storedText) return storedText;
      if (shortId) return shortId;
      return lang === 'zh' ? '仅工作区（未绑定会话）' : 'Workspace only (no session)';
    }

    function sh51HeroPendingEntry(item, lang) {
      if (!item || typeof item !== 'object') return null;
      const text = (value) => {
        if (typeof value === 'string') return value.trim();
        if (value && typeof value === 'object') {
          const picked = value[lang] || value.zh || value.en || value.label || value.title || value.name || '';
          return typeof picked === 'string' ? picked.trim() : '';
        }
        return '';
      };
      const title = text(item.title) || text(item.label) || text(item.name) || text(item.summary) || text(item.headline);
      const sourceValue = item.source && typeof item.source === 'object'
        ? (text(item.source.label) || text(item.source.name) || text(item.source.id) || text(item.source.kind)) : '';
      // W6 items carry sourceLabel (localized display name) and source (RPC name):
      // always prefer the human-readable label, never show the raw RPC name first.
      const source = sourceValue || text(item.sourceLabel) || text(item.sourceName) || text(item.source) || text(item.group) || text(item.kind);
      if (!title && !source) return null;
      return { source, title: title || (lang === 'zh' ? '未提供标题' : 'Untitled item') };
    }

    function sh51HeroPendingModel(pending, lang) {
      const L = sh51Lang(lang);
      const total = pending && typeof pending.total === 'number' && Number.isFinite(pending.total) && pending.total >= 0
        ? Math.floor(pending.total) : null;
      const errors = Array.isArray(pending && pending.errors) ? pending.errors : [];
      const unknownSources = Array.isArray(pending && pending.unknownSources) ? pending.unknownSources : [];
      const loading = Boolean(pending && pending.loading);
      const items = Array.isArray(pending && pending.items) ? pending.items : [];
      let entry = null;
      for (const item of items) {
        const normalized = sh51HeroPendingEntry(item, lang);
        if (normalized) { entry = normalized; break; }
      }
      const partial = errors.length > 0;
      let label = '';
      let tone = 'neutral';
      if (partial) {
        label = total !== null && total > 0 ? `${total}+?` : L('未知', 'Unknown');
        tone = 'warn';
      } else if (total !== null) {
        label = String(total);
        tone = total > 0 ? 'brand' : 'neutral';
      } else if (loading) {
        label = L('读取中…', 'Loading…');
      } else {
        label = L('未知', 'Unknown');
        tone = 'warn';
      }
      let stateText = '';
      if (entry) {
        stateText = '';
      } else if (partial) {
        const failedCount = unknownSources.length || errors.length;
        stateText = total !== null && total > 0
          ? L(`已读到 ${total} 项待办，但部分来源读取失败，实际可能更多。`, `${total} pending item(s) were read, but some sources failed, so there may be more.`)
          : L(`有 ${failedCount} 个来源读取失败或未读取，待办数量未知。`, `${failedCount} source(s) failed or have not loaded; the pending count is unknown.`);
      } else if (total !== null && total > 0) {
        stateText = L(`还有 ${total} 项待办，可打开许愿箱查看。`, `${total} pending item(s); open the wish box to review them.`);
      } else if (total === 0) {
        stateText = L('当前没有待处理项。', 'No pending items right now.');
      } else if (loading) {
        stateText = L('正在读取真实待办来源。', 'Reading the real pending sources.');
      } else {
        stateText = L('待办来源尚未读取或未提供总数；不显示猜测的 0。', 'Pending sources have not loaded or did not provide a total; no guessed 0 is shown.');
      }
      return { total, partial, loading, errors, unknownSourceCount: unknownSources.length || errors.length, entry, label, tone, stateText };
    }

    function sh51HeroAvatarModel(individual, brokenKey, lang, displayName) {
      const image = sh51AvatarUrl(individual);
      const id = individual && (individual.individualId || individual.fishId) ? (individual.individualId || individual.fishId) : '';
      if (image && brokenKey !== `${id}|${image}`) return { kind: 'image', src: image };
      const emoji = individual && individual.display ? individual.display.emoji : (individual && individual.emoji);
      if (typeof emoji === 'string' && emoji.trim()) return { kind: 'text', text: emoji.trim() };
      const preset = individual && individual.display ? individual.display.avatar : (individual && individual.avatar);
      if (typeof preset === 'string' && preset && SOULHEART_VIEW_GLYPHS && Object.prototype.hasOwnProperty.call(SOULHEART_VIEW_GLYPHS, preset)) {
        return { kind: 'text', text: SOULHEART_VIEW_GLYPHS[preset] };
      }
      const chars = Array.from(String(displayName || '').trim());
      return { kind: 'text', text: chars.length ? chars[0] : (lang === 'zh' ? '鱼' : '?') };
    }

    function Sh51Hero(props) {
      const {
        lang, t, data, call, onRefresh, onActivateView, requestAction,
        auth, authLoading, authError, reloadAuth, pending, onOpenWishes, onOpenModule, registerEditorGuard, scopeKey,
      } = props;
      // Optional pass-through already forwarded by Home (130): only used for the legacy
      // manager's "reload default" path after a hidden/removed/detached current view.
      const onReloadDefault = typeof props.onReloadDefault === 'function' ? props.onReloadDefault : null;
      const L = sh51Lang(lang);
      const colon = lang === 'zh' ? '：' : ': ';
      const uid = React.useId();
      const nameId = `${uid}-name`;
      const renameInputId = `${uid}-rename`;
      const renameHelpId = `${uid}-rename-help`;
      const renameFormId = `${uid}-rename-form`;
      const avatarInputId = `${uid}-avatar-file`;
      const pendingBodyId = `${uid}-pending-body`;

      const [sessions, setSessions] = React.useState({ byId: new Map(), status: 'idle', total: null, checkedAt: null, error: '' });
      const [dialog, setDialog] = React.useState(null);
      const [discardAsk, setDiscardAsk] = React.useState(false);
      const [renameValue, setRenameValue] = React.useState('');
      const [renameInitial, setRenameInitial] = React.useState('');
      const [renameError, setRenameError] = React.useState('');
      const [renameBusy, setRenameBusy] = React.useState(false);
      const [avatarPick, setAvatarPick] = React.useState(null);
      const [avatarPreview, setAvatarPreview] = React.useState(null);
      const [avatarError, setAvatarError] = React.useState('');
      const [avatarWarn, setAvatarWarn] = React.useState('');
      const [avatarBusy, setAvatarBusy] = React.useState(false);
      const [resetArm, setResetArm] = React.useState(false);
      const [switching, setSwitching] = React.useState('');
      const [actionError, setActionError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [avatarBrokenKey, setAvatarBrokenKey] = React.useState('');
      const [pendingCollapsed, setPendingCollapsed] = React.useState(false);

      const closeDialogRef = React.useRef(null);
      const renameInputRef = React.useRef(null);
      const avatarInputRef = React.useRef(null);
      const callRef = React.useRef(call);
      callRef.current = call;
      const dataRef = React.useRef(data);
      dataRef.current = data;
      const langRef = React.useRef(lang);
      langRef.current = lang;
      const refreshRef = React.useRef(onRefresh);
      refreshRef.current = onRefresh;
      const reloadRef = React.useRef(onReloadDefault);
      reloadRef.current = onReloadDefault;
      const requestActionRef = React.useRef(requestAction);
      requestActionRef.current = requestAction;
      const activateRef = React.useRef(onActivateView);
      activateRef.current = onActivateView;
      const registerGuardRef = React.useRef(registerEditorGuard);
      registerGuardRef.current = registerEditorGuard;
      const dialogRef = React.useRef(null);
      dialogRef.current = dialog;
      const switchLockRef = React.useRef(false);
      const renameOpRef = React.useRef(false);
      const avatarOpRef = React.useRef(false);
      const avatarSeqRef = React.useRef(0);

      const dir0 = data && data.consoleDirectory ? data.consoleDirectory : null;
      const dirOk = Boolean(dir0 && dir0.ok === true);
      const views = dirOk && Array.isArray(dir0.views) ? dir0.views : [];
      const individuals = dirOk && Array.isArray(dir0.individuals) ? dir0.individuals : [];
      const channels = dirOk && Array.isArray(dir0.channels) ? dir0.channels : [];
      const view = dirOk ? (sh51CurrentView(data) || (data && data.consoleContext && data.consoleContext.viewId
        ? (views.find((item) => item && item.viewId === data.consoleContext.viewId) || null) : null)) : null;
      const individual = dirOk ? (sh51CurrentIndividual(data) || (view ? (individuals.find((item) => item && (item.individualId === view.fishId || item.individualId === view.individualId)) || null) : null)) : null;
      const individualName = individual ? sh51IndividualName(individual, lang, individuals) : '';
      const rawLabel = individual
        ? (typeof individual.label === 'string' && individual.label
          ? individual.label
          : (individual.display && typeof individual.display.label === 'string' ? individual.display.label : ''))
        : '';
      const viewsCount = views.length;

      const renameDirty = Boolean(dialog && dialog.type === 'rename' && renameValue.trim() !== renameInitial.trim());
      const avatarDirty = Boolean(dialog && dialog.type === 'avatar' && (avatarPick !== null || avatarPreview !== null));
      const dirty = Boolean(renameDirty || avatarDirty);
      const draftRef = React.useRef({});
      draftRef.current = {
        dialogType: dialog ? dialog.type : '',
        dialogIndividualId: dialog && dialog.individualId ? dialog.individualId : '',
        renameDirty, avatarDirty, dirty,
        renameValue, renameInitial, renameBusy,
        avatarPick, avatarPreview, avatarBusy,
      };
      const handlersRef = React.useRef({});

      const pendingModel = sh51HeroPendingModel(pending, lang);
      const scopeStatus = data && data.scopeStatus ? data.scopeStatus : null;
      const scopeBinding = scopeStatus && scopeStatus.binding && typeof scopeStatus.binding === 'object' ? scopeStatus.binding : null;
      let conversation = null;
      if (scopeBinding && (scopeBinding.workspaceId || scopeBinding.sessionId)) {
        conversation = {
          workspaceId: typeof scopeBinding.workspaceId === 'string' ? scopeBinding.workspaceId : '',
          workspaceName: typeof scopeBinding.workspaceName === 'string' ? scopeBinding.workspaceName : '',
          sessionId: (scopeBinding.sessionBound === true || (scopeBinding.sessionBound === undefined && typeof scopeBinding.sessionId === 'string' && scopeBinding.sessionId))
            && typeof scopeBinding.sessionId === 'string' && scopeBinding.sessionId ? scopeBinding.sessionId : null,
          sessionName: typeof scopeBinding.sessionName === 'string' ? scopeBinding.sessionName : '',
          sessionLabel: typeof scopeBinding.sessionLabel === 'string' ? scopeBinding.sessionLabel : '',
          valid: scopeBinding.valid === true,
          workspaceValid: scopeBinding.workspaceValid !== false,
          availability: typeof scopeBinding.sessionAvailability === 'string' ? scopeBinding.sessionAvailability : '',
        };
      }
      const conversationChannels = conversation && conversation.sessionId
        ? channels.filter((channel) => channel && channel.workspaceId === conversation.workspaceId && channel.sessionId === conversation.sessionId)
        : [];
      const conversationChannel = conversationChannels.find((channel) => channel.status === 'active') || conversationChannels[0] || null;
      const conversationChannelActive = Boolean(conversationChannel && conversationChannel.status === 'active');
      const conversationChannelKey = conversationChannelActive ? `${conversationChannel.workspaceId}|${conversationChannel.sessionId ?? ''}` : '';
      const conversationIndividual = conversationChannelActive
        ? (individuals.find((item) => item && item.individualId === conversationChannel.individualId) || null) : null;
      const conversationIndividualName = conversationChannelActive
        ? (conversationIndividual ? sh51IndividualName(conversationIndividual, lang, individuals)
          : (conversationChannel.individualId ? `#${String(conversationChannel.individualId).slice(-6)}` : ''))
        : '';
      const conversationRow = conversation ? sh51HeroSessionRow(sessions, conversation.sessionId) : null;
      const conversationSessionName = conversation
        ? (conversation.sessionId
          ? sh51HeroSessionName(sessions, conversation.sessionId, conversation.sessionName || conversation.sessionLabel, lang)
          : L('仅工作区（未绑定会话）', 'Workspace only (no session)'))
        : '';
      const conversationWorkspaceName = conversation
        ? (conversation.workspaceName || (conversationRow && conversationRow.workspaceName) || conversation.workspaceId || L('未知工作区', 'Unknown workspace'))
        : '';
      let scopeBadge = { tone: 'neutral', text: L('未提供', 'Not provided') };
      if (scopeStatus) {
        if (!conversation) scopeBadge = { tone: 'warn', text: L('未绑定', 'Not bound') };
        else if (!conversation.valid || !conversation.workspaceValid) scopeBadge = { tone: 'warn', text: L('需处理', 'Needs attention') };
        else scopeBadge = { tone: 'ok', text: L('绑定有效', 'Binding valid') };
      }
      const viewedId = individual ? individual.individualId : (view && (view.fishId || view.individualId) ? (view.fishId || view.individualId) : '');
      let compare = { tone: 'neutral', icon: 'info', text: L('Host 没有返回可信的当前对话绑定；无法确认当前对话。', 'The Host returned no trusted current-conversation binding, so it cannot be confirmed.') };
      if (conversation) {
        if (!conversation.sessionId) {
          compare = { tone: 'neutral', icon: 'info', text: L('当前对话仅按工作区定位，没有会话可绑定到个体。', 'The current conversation is workspace-only; no session can bind to an individual.') };
        } else if (!conversationChannelActive) {
          compare = { tone: 'neutral', icon: 'info', text: conversationChannel
            ? L('这个会话已解除绑定，当前没有绑定个体。', 'This session was unbound and is not bound to an individual now.')
            : L('这个会话尚未绑定任何个体。', 'This session is not bound to any individual yet.') };
        } else if (!viewedId) {
          compare = { tone: 'neutral', icon: 'info', text: L('已绑定个体，但当前没有可对照的查看个体。', 'An individual is bound, but there is no viewed individual to compare.') };
        } else if (viewedId === conversationChannel.individualId) {
          compare = { tone: 'ok', icon: 'check', text: L('与正在查看的鱼是同一个体。', 'It is the same individual you are viewing.') };
        } else {
          compare = { tone: 'warn', icon: 'alert', text: L('绑定的不是正在查看的鱼；切换查看对象不会改变这里的绑定。', 'The bound individual differs from the one you are viewing; switching the view does not change this binding.') };
        }
      }

      React.useEffect(() => {
        let alive = true;
        if (typeof callRef.current !== 'function') {
          setSessions({ byId: new Map(), status: 'unavailable', total: null, checkedAt: null, error: '' });
          return () => { alive = false; };
        }
        setSessions((previous) => (previous.status === 'done' ? previous : { ...previous, status: 'loading' }));
        void (async () => {
          try {
            const result = await callRef.current('sessions.directory', {});
            if (!alive) return;
            if (result && result.ok === true && Array.isArray(result.sessions)) {
              const byId = new Map();
              for (const row of result.sessions) {
                if (row && typeof row.sessionId === 'string' && row.sessionId) byId.set(row.sessionId, row);
              }
              setSessions({
                byId, status: 'done', total: typeof result.total === 'number' ? result.total : null,
                checkedAt: typeof result.checkedAt === 'string' ? result.checkedAt : null, error: '',
              });
            } else {
              setSessions({ byId: new Map(), status: 'error', total: null, checkedAt: null, error: result && result.code ? String(result.code) : 'session-directory-failed' });
            }
          } catch (err) {
            if (alive) setSessions({ byId: new Map(), status: 'error', total: null, checkedAt: null, error: sh51HeroThrownText(err, langRef.current) });
          }
        })();
        return () => { alive = false; };
      }, []);

      React.useEffect(() => {
        if (!dirty && discardAsk) setDiscardAsk(false);
      }, [dirty, discardAsk]);

      React.useEffect(() => () => { avatarSeqRef.current += 1; }, []);

      React.useEffect(() => {
        if (!dirty) return undefined;
        const register = registerGuardRef.current;
        if (typeof register !== 'function') return undefined;
        const guard = {
          isDirty: () => Boolean(draftRef.current && draftRef.current.dirty),
          saveAndLeave: () => handlersRef.current.saveAndLeave(),
          discard: () => handlersRef.current.discard(),
        };
        register(guard);
        return () => {
          try { register(null); } catch (err) { /* the root owns the guard slot */ }
        };
      }, [dirty]);

      async function safeRefresh() {
        const fn = refreshRef.current;
        if (typeof fn !== 'function') return true;
        try {
          const out = await fn();
          return !(out && out.ok === false);
        } catch (err) {
          return false;
        }
      }

      async function safeReloadDefault() {
        const fn = reloadRef.current;
        let ok = true;
        if (typeof fn === 'function') {
          try {
            const out = await fn();
            if (out && out.ok === false) ok = false;
          } catch (err) { ok = false; }
        }
        const refreshed = await safeRefresh();
        return ok && refreshed;
      }

      function runGuarded(action) {
        const fn = requestActionRef.current;
        if (typeof fn !== 'function') {
          try { action(); return true; } catch (err) { setActionError(sh51HeroThrownText(err, langRef.current)); return false; }
        }
        try {
          const out = fn(action);
          if (out && typeof out.then === 'function') {
            out.catch(() => { /* the root owns the guard flow */ });
            return true;
          }
          return out !== false;
        } catch (err) {
          return false;
        }
      }

      function closeDialogNow() {
        avatarSeqRef.current += 1;
        setDialog(null);
        setDiscardAsk(false);
        setRenameValue(''); setRenameInitial(''); setRenameError(''); setRenameBusy(false);
        setAvatarPick(null); setAvatarPreview(null); setAvatarError(''); setAvatarWarn(''); setAvatarBusy(false); setResetArm(false);
      }

      function requestCloseDialog() {
        const d = dialogRef.current;
        if (!d) return;
        const s = draftRef.current || {};
        if ((d.type === 'rename' && s.renameBusy) || (d.type === 'avatar' && s.avatarBusy)) return;
        if ((d.type === 'rename' && s.renameDirty) || (d.type === 'avatar' && s.avatarDirty)) {
          setDiscardAsk(true);
          return;
        }
        closeDialogNow();
      }

      function discardDraft() {
        const d = dialogRef.current;
        if (d && (d.type === 'rename' || d.type === 'avatar')) closeDialogNow();
        else setDiscardAsk(false);
      }

      function labelForView(targetView) {
        const dirNow = dataRef.current && dataRef.current.consoleDirectory ? dataRef.current.consoleDirectory : null;
        const list = dirNow && Array.isArray(dirNow.individuals) ? dirNow.individuals : [];
        const id = targetView ? (targetView.fishId || targetView.individualId) : '';
        const found = list.find((item) => item && item.individualId === id) || null;
        if (found) return sh51IndividualName(found, langRef.current, list);
        return sh51HeroViewName(targetView, langRef.current);
      }

      async function doActivateView(targetView, opts) {
        if (!targetView || typeof targetView.viewId !== 'string' || !targetView.viewId) return { ok: false, code: 'view-required' };
        if (switchLockRef.current) return { ok: false, code: 'busy' };
        switchLockRef.current = true;
        setSwitching(targetView.viewId);
        setActionError('');
        try {
          const activate = activateRef.current;
          if (typeof activate !== 'function') {
            setActionError(L('当前外壳没有提供切换查看对象的接口；没有执行切换。', 'The shell provides no view-switch interface; nothing was switched.'));
            return { ok: false, code: 'activate-unavailable' };
          }
          let result;
          try { result = await activate(targetView); }
          catch (err) {
            setActionError(L(`切换没有完成：${sh51HeroThrownText(err, langRef.current)}`, `Switch did not complete: ${sh51HeroThrownText(err, langRef.current)}`));
            await safeRefresh();
            return { ok: false, code: 'switch-failed' };
          }
          if (result && result.ok === false) {
            const code = result.code || result.reason || 'view-select-failed';
            if (code === 'stale-snapshot' || code === 'snapshot-failed' || code === 'host-unreachable') {
              setActionError(L(`切换请求已提交，但快照读取失败（${code}）：${sh51HeroErrorText(code, langRef.current)}`, `The switch was submitted, but reading the snapshot failed (${code}): ${sh51HeroErrorText(code, langRef.current)}`));
            } else {
              setActionError(L(`切换没有完成（${code}）：${sh51HeroErrorText(code, langRef.current)}`, `Switch did not complete (${code}): ${sh51HeroErrorText(code, langRef.current)}`));
            }
            await safeRefresh();
            return result;
          }
          if (opts && opts.closeChrome && dialogRef.current && (dialogRef.current.type === 'chooser' || dialogRef.current.type === 'manager')) closeDialogNow();
          setNotice(L(`正在查看「${labelForView(targetView)}」。`, `Now viewing “${labelForView(targetView)}”.`));
          return result || { ok: true };
        } finally {
          switchLockRef.current = false;
          setSwitching('');
        }
      }

      function requestActivate(targetView, opts) {
        if (!targetView || typeof targetView.viewId !== 'string' || !targetView.viewId) return;
        if (switchLockRef.current) return;
        runGuarded(() => { void doActivateView(targetView, opts || { closeChrome: true }); });
      }

      function handleLegacyActivate(targetView) {
        return new Promise((resolve) => {
          const launched = runGuarded(() => {
            void doActivateView(targetView, { closeChrome: true }).then(resolve).catch(() => resolve({ ok: false }));
          });
          if (!launched) resolve({ ok: false, code: 'action-deferred' });
        });
      }

      function openDialog(next) {
        runGuarded(() => {
          setActionError('');
          setDiscardAsk(false);
          setResetArm(false);
          setDialog(next);
        });
      }

      function openChooser() {
        if (!dirOk) return;
        openDialog({ type: 'chooser' });
      }

      function openManager(section) {
        if (!dirOk) return;
        openDialog({ type: 'manager', section: section === 'add' ? 'add' : 'views' });
      }

      function openChannels() {
        if (!dirOk) return;
        openDialog({ type: 'channels' });
      }

      function openLifecycle() {
        if (!dirOk) return;
        openDialog({ type: 'lifecycle' });
      }

      function openRename() {
        if (!dirOk || !individual) return;
        const targetId = individual.individualId;
        const initial = rawLabel || '';
        openDialog({ type: 'rename', individualId: targetId });
        setRenameValue(initial);
        setRenameInitial(initial);
        setRenameError('');
      }

      function openAvatar() {
        if (!dirOk || !individual) return;
        avatarSeqRef.current += 1;
        setAvatarPick(null);
        setAvatarPreview(null);
        setAvatarError('');
        setAvatarWarn('');
        setResetArm(false);
        openDialog({ type: 'avatar', individualId: individual.individualId });
      }

      function openWishes() {
        if (typeof onOpenWishes !== 'function') return;
        runGuarded(() => { onOpenWishes(); });
      }

      function openConsolePage() {
        if (typeof onOpenModule !== 'function') return;
        runGuarded(() => { onOpenModule('console'); });
      }

      async function saveRename() {
        const d = dialogRef.current;
        if (!d || d.type !== 'rename') return { ok: false };
        if (renameOpRef.current) return { ok: false };
        const s = draftRef.current || {};
        const latestDir = dataRef.current && dataRef.current.consoleDirectory && dataRef.current.consoleDirectory.ok === true
          ? dataRef.current.consoleDirectory : null;
        const list = latestDir && Array.isArray(latestDir.individuals) ? latestDir.individuals : [];
        const target = list.find((item) => item && item.individualId === d.individualId) || null;
        if (!target) {
          setRenameError(L('这个个体已不在当前目录中；请关闭并刷新后重新选择。', 'This individual is no longer in the current directory; close, refresh and choose again.'));
          return { ok: false };
        }
        const value = typeof s.renameValue === 'string' ? s.renameValue.trim() : '';
        if (Array.from(value).length > 60) {
          setRenameError(L('名称最多 60 个字符。', 'The name can be at most 60 characters.'));
          return { ok: false };
        }
        renameOpRef.current = true;
        setRenameBusy(true);
        setRenameError('');
        try {
          if (typeof callRef.current !== 'function') {
            setRenameError(L('当前没有可用的 Host 连接；没有保存。', 'No Host connection is available; nothing was saved.'));
            return { ok: false };
          }
          const payload = { individualId: target.individualId, label: value || null };
          if (latestDir && Number.isInteger(latestDir.directoryRevision)) payload.expectedDirectoryRevision = latestDir.directoryRevision;
          let result;
          try { result = await callRef.current('console.setIndividualDisplay', payload); }
          catch (err) {
            await safeRefresh();
            if (dialogRef.current && dialogRef.current.type === 'rename') {
              setRenameError(L(`保存结果未知：${sh51HeroThrownText(err, langRef.current)}。已重新读取目录，请核对名称后再决定是否重试。`, `The save result is unknown: ${sh51HeroThrownText(err, langRef.current)}. The directory was re-read; check the name before retrying.`));
            }
            return { ok: false };
          }
          if (!result || result.ok !== true) {
            const code = result && result.code ? result.code : 'rename-failed';
            if (code === 'stale-directory') {
              await safeRefresh();
              setRenameError(L('目录刚被其他操作更新；已重新读取，请再点一次保存（输入已保留）。', 'The directory was just updated by another action; it was re-read. Press save again (your input is kept).'));
            } else {
              setRenameError(L(`名称没有保存（${code}）：${sh51HeroErrorText(code, langRef.current)}`, `The name was not saved (${code}): ${sh51HeroErrorText(code, langRef.current)}`));
            }
            return { ok: false };
          }
          const refreshed = await safeRefresh();
          if (dialogRef.current && dialogRef.current.type === 'rename' && dialogRef.current.individualId === target.individualId) closeDialogNow();
          setNotice(refreshed ? L('名称已保存；已请求刷新面板。', 'Name saved; a panel refresh was requested.') : L('名称已保存；但刷新请求失败，请手动刷新。', 'Name saved; the refresh request failed, refresh manually.'));
          return { ok: true };
        } finally {
          renameOpRef.current = false;
          setRenameBusy(false);
        }
      }

      async function previewAvatar(seq, individualId, dataUrl) {
        if (avatarOpRef.current) return;
        avatarOpRef.current = true;
        setAvatarBusy(true);
        setAvatarError('');
        setAvatarWarn('');
        try {
          if (typeof callRef.current !== 'function') {
            if (avatarSeqRef.current === seq) setAvatarError(L('当前没有可用的 Host 连接；没有生成预览。', 'No Host connection is available; no preview was generated.'));
            return;
          }
          let result;
          try {
            result = await callRef.current('console.avatarPreview', { individualId, dataUrl });
          } catch (err) {
            if (avatarSeqRef.current === seq) {
              setAvatarPreview(null);
              setAvatarError(L(`头像预览没有完成：${sh51HeroThrownText(err, langRef.current)}；没有写入。可重试预览。`, `The avatar preview did not complete: ${sh51HeroThrownText(err, langRef.current)}; nothing was written. You can retry the preview.`));
            }
            return;
          }
          if (avatarSeqRef.current !== seq) return;
          if (!result || result.ok !== true) {
            const code = result && result.code ? result.code : 'avatar-preview-failed';
            setAvatarPreview(null);
            setAvatarError(L(`头像预览没有生成（${code}）：${sh51HeroErrorText(code, langRef.current)}；没有写入。`, `The avatar preview was not created (${code}): ${sh51HeroErrorText(code, langRef.current)}; nothing was written.`));
            return;
          }
          if (typeof result.previewId !== 'string' || typeof result.confirmationToken !== 'string') {
            setAvatarPreview(null);
            setAvatarError(L('Host 没有返回可确认的预览信息；没有写入。', 'The Host returned no confirmable preview; nothing was written.'));
            return;
          }
          setAvatarPreview(result);
        } finally {
          avatarOpRef.current = false;
          if (avatarSeqRef.current === seq) setAvatarBusy(false);
        }
      }

      function onAvatarFile(event) {
        const input = event && event.target ? event.target : null;
        const file = input && input.files && input.files[0] ? input.files[0] : null;
        try { if (input) input.value = ''; } catch (err) { /* re-selecting the same file is best-effort */ }
        if (!file) return;
        if (avatarOpRef.current) return;
        const d = dialogRef.current;
        if (!d || d.type !== 'avatar') return;
        const seq = ++avatarSeqRef.current;
        const fileName = typeof file.name === 'string' ? file.name : '';
        const size = typeof file.size === 'number' ? file.size : 0;
        const type = typeof file.type === 'string' ? file.type.toLowerCase() : '';
        const allowed = ['image/png', 'image/jpeg', 'image/webp'];
        setAvatarError('');
        setAvatarWarn('');
        setResetArm(false);
        setAvatarPreview(null);
        setDiscardAsk(false);
        if (type && allowed.indexOf(type) === -1) {
          setAvatarPick({ name: fileName, size, dataUrl: '', problem: 'format' });
          setAvatarError(L('只支持 PNG / JPEG / WebP 图片；没有生成预览，也没有写入。', 'Only PNG / JPEG / WebP images are supported; no preview was generated and nothing was written.'));
          return;
        }
        if (size <= 0) {
          setAvatarPick({ name: fileName, size, dataUrl: '', problem: 'empty' });
          setAvatarError(L('这个文件是空的；请重新选择有效的图片。', 'This file is empty; choose a valid image.'));
          return;
        }
        if (size > 96 * 1024) {
          setAvatarPick({ name: fileName, size, dataUrl: '', problem: 'size' });
          setAvatarError(L(`图片 ${(size / 1024).toFixed(1)} KiB，超过 96 KiB 上限；没有生成预览，也没有写入。请压缩后再试。`, `The image is ${(size / 1024).toFixed(1)} KiB, over the 96 KiB limit; no preview was generated and nothing was written. Compress it and try again.`));
          return;
        }
        const Reader = globalThis.FileReader;
        if (typeof Reader !== 'function') {
          setAvatarPick({ name: fileName, size, dataUrl: '', problem: 'reader' });
          setAvatarError(L('当前浏览器不支持本地图片读取，无法生成预览。', 'This browser cannot read local images, so no preview can be generated.'));
          return;
        }
        setAvatarPick({ name: fileName, size, dataUrl: '' });
        const reader = new Reader();
        reader.onload = () => {
          if (avatarSeqRef.current !== seq) return;
          const currentDialog = dialogRef.current;
          if (!currentDialog || currentDialog.type !== 'avatar') return;
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl) {
            setAvatarPick({ name: fileName, size, dataUrl: '', problem: 'read' });
            setAvatarError(L('读不到这个文件；请重新选择。', 'This file could not be read; choose it again.'));
            return;
          }
          setAvatarPick({ name: fileName, size, dataUrl });
          void previewAvatar(seq, currentDialog.individualId, dataUrl);
        };
        reader.onerror = () => {
          if (avatarSeqRef.current !== seq) return;
          setAvatarPick({ name: fileName, size, dataUrl: '', problem: 'read' });
          setAvatarError(L('无法读取这个文件；请确认文件可访问后重试。', 'The file could not be read; make sure it is accessible and try again.'));
        };
        reader.readAsDataURL(file);
      }

      async function applyAvatar() {
        const d = dialogRef.current;
        if (!d || d.type !== 'avatar') return { ok: false };
        if (avatarOpRef.current) return { ok: false };
        const s = draftRef.current || {};
        const preview = s.avatarPreview;
        if (!preview || typeof preview.previewId !== 'string' || typeof preview.confirmationToken !== 'string') return { ok: false };
        if (typeof callRef.current !== 'function') {
          setAvatarError(L('当前没有可用的 Host 连接；没有保存。', 'No Host connection is available; nothing was saved.'));
          return { ok: false };
        }
        const seq = avatarSeqRef.current;
        avatarOpRef.current = true;
        setAvatarBusy(true);
        setAvatarError('');
        setAvatarWarn('');
        try {
          let result;
          try {
            result = await callRef.current('console.avatarApply', {
              previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
            });
          } catch (err) {
            if (avatarSeqRef.current === seq) {
              await safeRefresh();
              setAvatarWarn(L(`保存结果未知：${sh51HeroThrownText(err, langRef.current)}。已重新读取目录，请核对当前头像后再决定是否重试。`, `The save result is unknown: ${sh51HeroThrownText(err, langRef.current)}. The directory was re-read; check the current avatar before retrying.`));
            }
            return { ok: false };
          }
          if (avatarSeqRef.current !== seq) return { ok: false };
          if (!result || result.ok !== true) {
            const code = result && result.code ? result.code : 'avatar-apply-failed';
            const staleList = ['preview-stale', 'preview-expired', 'preview-not-found', 'confirmation-token-invalid', 'stale-directory'];
            if (staleList.indexOf(code) !== -1) {
              await safeRefresh();
              if (avatarSeqRef.current === seq) {
                setAvatarPreview(null);
                setAvatarError(code === 'preview-not-found'
                  ? L('没有拿到可用的预览：预览已不存在（可能已被应用或清理）；已重新读取目录，请核对当前头像后再决定是否重新预览。', 'No usable preview is available: it no longer exists (it may have been applied or cleared). The directory was re-read; check the current avatar before previewing again.')
                  : L(`头像没有替换（${code}）：预览已失效；已重新读取目录，请核对当前头像并重新预览。`, `The avatar was not replaced (${code}): the preview is invalid. The directory was re-read; check the current avatar and preview again.`));
              }
              return { ok: false };
            }
            setAvatarError(L(`头像没有替换（${code}）：${sh51HeroErrorText(code, langRef.current)}`, `The avatar was not replaced (${code}): ${sh51HeroErrorText(code, langRef.current)}`));
            return { ok: false };
          }
          const refreshed = await safeRefresh();
          if (dialogRef.current && dialogRef.current.type === 'avatar' && dialogRef.current.individualId === d.individualId) closeDialogNow();
          setNotice(refreshed ? L('头像已替换并保存到本地；已请求刷新面板。', 'Avatar replaced and saved locally; a panel refresh was requested.') : L('头像已替换并保存到本地；但刷新请求失败，请手动刷新。', 'Avatar replaced and saved locally; the refresh request failed, refresh manually.'));
          return { ok: true };
        } finally {
          avatarOpRef.current = false;
          setAvatarBusy(false);
        }
      }

      async function resetAvatar() {
        const d = dialogRef.current;
        if (!d || d.type !== 'avatar') return;
        if (avatarOpRef.current) return;
        if (typeof callRef.current !== 'function') {
          setAvatarError(L('当前没有可用的 Host 连接；没有恢复默认头像。', 'No Host connection is available; the avatar was not reset.'));
          return;
        }
        const latestDir = dataRef.current && dataRef.current.consoleDirectory && dataRef.current.consoleDirectory.ok === true
          ? dataRef.current.consoleDirectory : null;
        avatarOpRef.current = true;
        setAvatarBusy(true);
        setAvatarError('');
        setAvatarWarn('');
        try {
          const payload = { individualId: d.individualId };
          if (latestDir && Number.isInteger(latestDir.directoryRevision)) payload.expectedDirectoryRevision = latestDir.directoryRevision;
          let result;
          try { result = await callRef.current('console.avatarReset', payload); }
          catch (err) {
            await safeRefresh();
            setAvatarWarn(L(`恢复默认头像的结果未知：${sh51HeroThrownText(err, langRef.current)}。已重新读取目录，请核对当前头像后再决定是否重试。`, `The result of resetting the avatar is unknown: ${sh51HeroThrownText(err, langRef.current)}. The directory was re-read; check the current avatar before retrying.`));
            return;
          }
          if (!result || result.ok !== true) {
            const code = result && result.code ? result.code : 'avatar-reset-failed';
            if (code === 'stale-directory') {
              await safeRefresh();
              setAvatarError(L('目录刚被其他操作更新；已重新读取，请再确认一次“恢复默认头像”。', 'The directory was just updated by another action; it was re-read. Confirm “reset avatar” once more.'));
            } else {
              setAvatarError(L(`头像没有恢复默认（${code}）：${sh51HeroErrorText(code, langRef.current)}`, `The avatar was not reset (${code}): ${sh51HeroErrorText(code, langRef.current)}`));
            }
            return;
          }
          const refreshed = await safeRefresh();
          setResetArm(false);
          if (dialogRef.current && dialogRef.current.type === 'avatar') closeDialogNow();
          setNotice(refreshed ? L('头像已恢复默认；已请求刷新面板。', 'Avatar reset to default; a panel refresh was requested.') : L('头像已恢复默认；但刷新请求失败，请手动刷新。', 'Avatar reset to default; the refresh request failed, refresh manually.'));
        } finally {
          avatarOpRef.current = false;
          setAvatarBusy(false);
        }
      }

      async function guardSaveAndLeave() {
        const s = draftRef.current || {};
        const d = dialogRef.current;
        if (!d) return { ok: true };
        if (d.type === 'rename' && s.renameDirty) {
          const res = await saveRename();
          if (res && res.ok === true) return { ok: true };
          return { ok: false, stay: true, message: L('名称还没有保存成功；请修正后再试，或继续编辑。', 'The name was not saved; fix it and retry, or keep editing.') };
        }
        if (d.type === 'avatar' && s.avatarDirty) {
          const message = s.avatarPreview
            ? L('头像预览需要你明确确认后才能保存；请先确认替换头像，或放弃本次选择。', 'The avatar preview still needs your explicit confirmation. Confirm the replacement or discard this selection first.')
            : L('头像还没有可保存的预览；请先重新预览并确认，或放弃本次选择。', 'There is no saveable avatar preview yet. Preview and confirm it again, or discard this selection.');
          setAvatarWarn(message);
          return { ok: false, stay: true, message };
        }
        return { ok: true };
      }

      handlersRef.current = { saveAndLeave: guardSaveAndLeave, discard: discardDraft };

      const resolution = data && data.consoleResolution ? data.consoleResolution : null;
      const targetReasonCode = view
        ? ((resolution && resolution.ok === false ? (resolution.reason || resolution.code || '') : '') || (view.targetState && view.targetState.reason ? view.targetState.reason : '') || (view.targetState && view.targetState.valid === true ? '' : 'target-invalid'))
        : '';
      const targetVerified = Boolean(view && view.targetState && view.targetState.valid === true && !(resolution && resolution.ok === false));
      const targetReason = targetReasonCode ? sh51HeroReasonText(targetReasonCode, lang) : '';
      const ts = view && view.targetState ? view.targetState : {};
      const targetWorkspaceId = ts.workspaceId || (view && view.target ? view.target.workspaceId : '') || '';
      const targetSessionId = ts.sessionId !== undefined && ts.sessionId !== null ? ts.sessionId : (view && view.target ? view.target.sessionId : null);
      const targetWorkspace = ts.workspaceName || targetWorkspaceId || '';
      const targetSession = targetSessionId
        ? sh51HeroSessionName(sessions, targetSessionId, ts.sessionLabel || (view && view.target && view.target.sessionLabel) || '', lang)
        : L('仅工作区（未绑定会话）', 'Workspace only (no session)');
      const viewCustomLabel = sh51HeroViewCustomLabel(view);
      const viewName = view ? sh51HeroViewName(view, lang) : '';
      const viewRefText = view
        ? (viewCustomLabel ? `${viewCustomLabel} · #${view.number ?? '—'}` : viewName)
        : '';
      const avatarModel = individual ? sh51HeroAvatarModel(individual, avatarBrokenKey, lang, individualName) : null;
      const boundChannels = individual
        ? channels.filter((channel) => channel && channel.status === 'active' && channel.individualId === individual.individualId)
        : [];
      const orderedChannels = conversationChannelKey
        ? [...boundChannels].sort((left, right) => Number(`${right.workspaceId}|${right.sessionId ?? ''}` === conversationChannelKey) - Number(`${left.workspaceId}|${left.sessionId ?? ''}` === conversationChannelKey))
        : boundChannels;
      const shownChannels = orderedChannels.slice(0, 6);
      const hiddenChannelCount = Math.max(0, orderedChannels.length - shownChannels.length);
      const boundCount = boundChannels.length;

      const noViewReasonCode = (resolution && resolution.ok === false ? (resolution.reason || resolution.code || '') : '')
        || (dir0 && dir0.selection ? (dir0.selection.reason || (dir0.selection.status === 'empty' ? 'no-views' : 'choose-a-view')) : '')
        || 'choose-a-view';
      const noViewTitle = viewsCount === 0
        ? L('还没有可查看的鱼', 'No fish to view yet')
        : L('请选择要查看的鱼', 'Choose a fish to view');
      const noViewReason = sh51HeroReasonText(noViewReasonCode, lang);
      const dirErrorCode = data && data.consoleDirectory && data.consoleDirectory.ok === false
        ? sh51HeroSanitize(data.consoleDirectory.code || data.consoleDirectory.message || '', 120) : '';
      const scopeSummary = conversation
        ? `${conversationWorkspaceName} · ${conversationSessionName}`
        : '';
      const conversationTarget = conversationChannelActive
        ? (conversationIndividualName ? L(`绑定的个体：${conversationIndividualName}${conversationIndividual && conversationIndividual.status === 'archived' ? '（已归档）' : ''}`, `Bound individual: ${conversationIndividualName}${conversationIndividual && conversationIndividual.status === 'archived' ? ' (archived)' : ''}`)
          : L('已有一个个体绑定，但目录中没有它的记录', 'An individual is bound, but it has no record in the directory'))
        : '';
      const sessionDirectoryState = sessions.status === 'error'
        ? L(`会话目录暂不可用（${sessions.error || 'unavailable'}）；已回退已存名称或短 ID。`, `The session directory is unavailable (${sessions.error || 'unavailable'}); stored names or short IDs are used.`)
        : sessions.status === 'done'
          ? L('会话名来自 Host 会话目录（本次只读取一次，不轮询）；缺失时回退已存名称或短 ID，不读取聊天正文。', 'Session names come from the Host session directory (read once, not polled); missing names fall back to stored names or short IDs, never message content.')
          : sessions.status === 'loading'
            ? L('正在补充会话显示名；缺失时先显示已存名称或短 ID。', 'Adding session display names; stored names or short IDs are shown meanwhile.')
            : '';

      const renameTarget = dialog && dialog.type === 'rename'
        ? (individuals.find((item) => item && item.individualId === dialog.individualId) || null) : null;
      const avatarTarget = dialog && dialog.type === 'avatar'
        ? (individuals.find((item) => item && item.individualId === dialog.individualId) || null) : null;
      const dialogLead = dialog && dialog.type === 'rename'
        ? L(`当前个体：${renameTarget ? sh51IndividualName(renameTarget, lang, individuals) : '（已不在目录中）'}。名称写入真实个体显示设置；同名的其他个体会用短 ID 区分。`, `Current individual: ${renameTarget ? sh51IndividualName(renameTarget, lang, individuals) : '(no longer in the directory)'}. The name is written to the real individual display settings; duplicates are distinguished by short ID.`)
        : dialog && dialog.type === 'avatar'
          ? L(`当前个体：${avatarTarget ? sh51IndividualName(avatarTarget, lang, individuals) : '（已不在目录中）'}。仅支持 PNG / JPEG / WebP，文件不超过 96 KiB；预览确认后才保存到本地，不上传。`, `Current individual: ${avatarTarget ? sh51IndividualName(avatarTarget, lang, individuals) : '(no longer in the directory)'}. PNG / JPEG / WebP only, up to 96 KiB; it is saved locally only after preview confirmation, never uploaded.`)
          : '';
      const renameValueTrim = renameValue.trim();
      const renameDupCount = renameValueTrim && renameTarget
        ? individuals.filter((item) => item && item.individualId !== renameTarget.individualId && String(item.label || (item.display && item.display.label) || '').trim() === renameValueTrim).length
        : 0;
      const avatarPreviewReady = Boolean(avatarPreview && typeof avatarPreview.previewId === 'string' && typeof avatarPreview.confirmationToken === 'string');
      const avatarShownSrc = avatarPreview && typeof avatarPreview.previewDataUrl === 'string' && avatarPreview.previewDataUrl
        ? avatarPreview.previewDataUrl
        : (avatarPick && avatarPick.dataUrl ? avatarPick.dataUrl : '');
      const avatarTargetModel = avatarTarget ? sh51HeroAvatarModel(avatarTarget, avatarBrokenKey, lang, sh51IndividualName(avatarTarget, lang, individuals)) : null;
      const avatarFileMeta = avatarPick
        ? `${avatarPick.name || L('（未命名文件）', '(unnamed file)')}${typeof avatarPick.size === 'number' && avatarPick.size >= 0 ? ` · ${(avatarPick.size / 1024).toFixed(1)} KiB` : ''}`
        : '';
      const avatarPickPending = Boolean(avatarPick && avatarPick.dataUrl && !avatarPreview && !avatarBusy);
      const canOpenManager = dirOk;
      const switchBusy = Boolean(switching);

      const modalOnClose = () => {
        const closer = closeDialogRef.current;
        if (typeof closer === 'function') closer();
      };
      closeDialogRef.current = requestCloseDialog;

      const waves = h('svg', {
        className: 'sh51-hero-waves', viewBox: '0 0 1100 240', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false',
      },
      h('path', { fill: 'currentColor', opacity: 0.4, d: 'M0 150 Q150 235 370 170 T750 168 T1100 95V240H0Z' }),
      h('path', { fill: 'var(--sh51-blue,#6c8ff5)', opacity: 0.12, d: 'M0 205 Q240 130 395 195 T700 178 T1100 168V240H0Z' }),
      h('path', { stroke: 'currentColor', opacity: 0.5, fill: 'none', strokeWidth: 2, d: 'M0 170 Q115 245 350 186 T730 180 T1100 98' }));

      const alerts = h('div', { className: 'sh51-hero-alerts' },
        actionError ? h(Sh51Note, { tone: 'error', role: 'alert' }, actionError) : null,
        notice ? h(Sh51Note, { tone: 'ok', role: 'status' }, h('div', { className: 'sh51-hero-notice-row' },
          h('span', null, notice),
          h('button', { type: 'button', className: 'sh51-hero-notice-x', 'aria-label': L('关闭提示', 'Dismiss notice'), onClick: () => setNotice('') }, h(Sh51Icon, { name: 'close', size: 14 })))) : null);

      const discardNote = (kind) => h(Sh51Note, { tone: 'warn', role: 'alert', className: 'sh51-hero-warnnote' },
        h('div', null,
          h('div', { className: 'sh51-strong' }, kind === 'rename' ? L('名称还没有保存。', 'The name is not saved yet.') : L('头像选择还没有保存。', 'The avatar selection is not saved yet.')),
          h('div', { className: 'sh51-row', style: { marginTop: 8 } },
            h(Sh51Button, { size: 'sm', disabled: kind === 'rename' ? renameBusy : avatarBusy, onClick: () => setDiscardAsk(false) }, L('继续编辑', 'Keep editing')),
            h(Sh51Button, { size: 'sm', variant: 'danger', disabled: kind === 'rename' ? renameBusy : avatarBusy, onClick: closeDialogNow }, L('放弃修改', 'Discard changes')))));

      const renderPendingCard = () => {
        if (typeof onOpenWishes !== 'function' && !pending) return null;
        const body = [];
        if (pendingModel.entry) {
          body.push(h('button', {
            key: 'item', type: 'button', className: 'sh51-hero-wish-item',
            disabled: typeof onOpenWishes !== 'function',
            onClick: openWishes, title: L('打开许愿箱查看待办来源与处理入口', 'Open the wish box for the pending source and handling entry'),
          },
          h('span', { className: 'sh51-hero-wish-item-main' },
            pendingModel.entry.source ? h('span', { className: 'sh51-hero-wish-source' }, pendingModel.entry.source) : null,
            h('span', { className: 'sh51-hero-wish-title' }, pendingModel.entry.title)),
          h(Sh51Icon, { name: 'chevron-right', size: 15 })));
        } else if (pendingModel.stateText) {
          body.push(h('p', { key: 'state', className: 'sh51-hero-wish-state' }, pendingModel.stateText));
        }
        if (pendingModel.partial && pendingModel.entry) {
          body.push(h('p', { key: 'partial', className: 'sh51-hero-wish-state' }, L(`部分来源读取失败（${pendingModel.unknownSourceCount} 个来源未读取），待办数量可能不完整。`, `Some sources failed (${pendingModel.unknownSourceCount} unread); the pending count may be incomplete.`)));
        }
        body.push(h('div', { key: 'foot', className: 'sh51-hero-wish-foot' },
          typeof onOpenWishes === 'function'
            ? h(Sh51Button, { size: 'sm', icon: 'wishes', onClick: openWishes }, L('打开许愿箱', 'Open wish box'))
            : null,
          h('span', { className: 'sh51-hero-wish-hint' }, L('只展示一条；收起不会丢弃待办', 'Only one item is shown; collapsing keeps it'))));
        return h('section', { className: 'sh51-hero-sidecard sh51-hero-wish', 'aria-label': L('待办与许愿', 'Pending items and wishes') },
          h('div', { className: 'sh51-hero-wish-head' },
            h('span', { className: 'sh51-hero-wish-icon' }, h(Sh51Icon, { name: 'wishes', size: 16 })),
            h('span', { className: 'sh51-hero-kicker sh51-hero-kicker--plain' }, L('待办与许愿', 'Pending & wishes')),
            h(Sh51Badge, { tone: pendingModel.tone, 'aria-label': L(`待办数量：${pendingModel.label}`, `Pending count: ${pendingModel.label}`) }, pendingModel.label),
            h('button', {
              type: 'button', className: 'sh51-hero-collapse', 'aria-expanded': !pendingCollapsed, 'aria-controls': pendingBodyId,
              onClick: () => setPendingCollapsed((value) => !value),
            }, pendingCollapsed ? L('展开', 'Show') : L('收起', 'Hide'))),
          h('div', { id: pendingBodyId }, pendingCollapsed ? null : body));
      };

      const renderConversationCard = () => h('section', { className: 'sh51-hero-sidecard sh51-hero-conv', 'aria-label': L('当前对话绑定的鱼', 'Fish bound to this conversation') },
        h('div', { className: 'sh51-hero-conv-head' },
          h('span', { className: 'sh51-hero-kicker sh51-hero-kicker--plain' }, h('span', { className: 'sh51-hero-kicker-dot', 'aria-hidden': 'true' }), L('当前对话绑定的鱼', 'Fish bound to this conversation')),
          conversation ? h(Sh51Badge, { tone: scopeBadge.tone }, scopeBadge.text)
            : h(Sh51Badge, { tone: scopeBadge.tone }, scopeBadge.text)),
        conversation
          ? h(React.Fragment, null,
            h('p', { className: 'sh51-hero-conv-where', title: `${conversation.workspaceId || ''}${conversation.sessionId ? ` / ${conversation.sessionId}` : ''}` }, scopeSummary),
            conversationTarget
              ? h('div', { className: 'sh51-hero-conv-bound' }, h(Sh51Icon, { name: 'user', size: 14 }), h('span', null, conversationTarget))
              : h('div', { className: 'sh51-hero-conv-bound' }, h(Sh51Icon, { name: 'link', size: 14 }), h('span', null, conversation.sessionId ? L('这个会话当前没有绑定个体。', 'This session has no individual bound right now.') : L('仅工作区，没有会话可以绑定个体。', 'Workspace only; there is no session to bind an individual.'))),
            h('div', { className: 'sh51-hero-compare' + (compare.tone === 'ok' ? ' sh51-hero-compare--ok' : compare.tone === 'warn' ? ' sh51-hero-compare--warn' : '') },
              h(Sh51Icon, { name: compare.icon, size: 13 }), h('span', null, compare.text)),
            conversationRow && conversationRow.availability ? h('p', { className: 'sh51-hero-conv-note' }, `${L('会话状态来源：Host 会话目录', 'Session state source: Host session directory')} · ${conversationRow.live ? L('在线', 'live') : conversationRow.persisted ? L('离线/已持久化', 'offline/persisted') : L('不可用', 'unavailable')}`) : null,
            h('p', { className: 'sh51-hero-conv-note' }, L('这里读取 Host 的可信作用域绑定（当前对话）；它与上方“正在查看的鱼”是两件事。', 'This reads the Host trusted scope binding (the current conversation); it is separate from the “fish being viewed” above.')))
          : h('p', { className: 'sh51-hero-conv-note' }, scopeStatus
            ? L('Host 已返回作用域状态，但没有可信的已绑定的工作区/会话；不猜测当前对话。', 'The Host reported a scope state but no trusted bound workspace/session; the current conversation is not guessed.')
            : L('Host 没有返回可信作用域绑定；无法确认当前对话绑定的鱼，不猜测。', 'The Host returned no trusted scope binding; the fish bound to this conversation cannot be confirmed and is not guessed.')));

      const renderViewTargetMeta = (targetView) => {
        const state = targetView && targetView.targetState ? targetView.targetState : {};
        const target = targetView && targetView.target ? targetView.target : {};
        if (state.valid === true) {
          const workspace = state.workspaceName || state.workspaceId || L('未知工作区', 'Unknown workspace');
          const session = state.sessionId
            ? sh51HeroSessionName(sessions, state.sessionId, state.sessionLabel || '', lang)
            : L('仅工作区（未绑定会话）', 'Workspace only (no session)');
          return `${workspace} · ${session}`;
        }
        const reason = sh51HeroReasonText(state.reason || 'target-invalid', lang);
        return `${L('目标未核实', 'Target unverified')} · ${reason}`;
      };

      const renderViewList = () => {
        if (viewsCount === 0) {
          return h(Sh51Empty, { icon: 'user', title: L('还没有总览', 'No overviews yet'), copy: L('使用“接入 / 新增”接入已有个体并添加总览；不会自动绑定或创建后台任务。', 'Use “Connect / add” to connect an existing individual and add an overview; nothing is bound or started automatically.') });
        }
        return h('ul', { className: 'sh51-hero-viewlist' },
          ...views.map((viewRowItem) => {
            const targetIndividual = individuals.find((item) => item && item.individualId === (viewRowItem.fishId || viewRowItem.individualId)) || null;
            const primary = targetIndividual ? sh51IndividualName(targetIndividual, lang, individuals) : sh51HeroViewName(viewRowItem, lang);
            const custom = sh51HeroViewCustomLabel(viewRowItem);
            const current = Boolean(view && view.viewId === viewRowItem.viewId);
            const invalid = Boolean(viewRowItem.targetState && viewRowItem.targetState.valid === false);
            const hidden = viewRowItem.hidden === true;
            const isSwitching = switching === viewRowItem.viewId;
            const metaParts = [`${L('总览', 'Overview')} #${viewRowItem.number ?? '—'}`];
            if (custom && custom !== primary) metaParts.push(custom);
            metaParts.push(renderViewTargetMeta(viewRowItem));
            return h('li', { key: viewRowItem.viewId },
              h('button', {
                type: 'button', className: 'sh51-hero-viewitem' + (current ? ' sh51-hero-viewitem--current' : ''),
                'aria-current': current ? 'true' : undefined, 'aria-busy': isSwitching ? 'true' : undefined,
                disabled: switchBusy || hidden,
                title: hidden ? L('已隐藏的总览不能切换；请在管理总览中恢复', 'Hidden overviews cannot be selected; restore it in Manage overviews') : undefined,
                onClick: () => requestActivate(viewRowItem, { closeChrome: true }),
              },
              h('span', { className: 'sh51-hero-viewglyph', 'aria-hidden': 'true' }, consoleViewGlyph(viewRowItem)),
              h('span', { className: 'sh51-hero-viewmain' },
                h('span', { className: 'sh51-hero-viewname' },
                  primary,
                  current ? h(Sh51Badge, { tone: 'brand' }, L('当前查看', 'Viewing')) : null,
                  invalid ? h(Sh51Badge, { tone: 'warn', icon: 'alert' }, L('目标失效', 'target invalid')) : null,
                  hidden ? h(Sh51Badge, { tone: 'outline' }, L('已隐藏', 'hidden')) : null),
                h('span', { className: 'sh51-hero-viewmeta' }, metaParts.join(' · '))),
              h('span', { className: 'sh51-hero-viewarrow' }, isSwitching ? h(Sh51Spinner, { label: L('正在切换', 'Switching'), size: 15 }) : h(Sh51Icon, { name: 'chevron-right', size: 16 }))));
          }));
      };

      const renderRenameModal = () => {
        const footer = h(React.Fragment, null,
          h(Sh51Button, { variant: 'quiet', icon: 'close', disabled: renameBusy || (discardAsk && renameDirty), onClick: modalOnClose }, L('取消', 'Cancel')),
          h(Sh51Button, { variant: 'primary', type: 'submit', form: renameFormId, icon: 'check', disabled: !renameDirty || renameBusy || !renameTarget }, renameBusy ? L('正在保存…', 'Saving…') : L('保存名称', 'Save name')));
        const form = h('form', { id: renameFormId, onSubmit: (event) => { event.preventDefault(); void saveRename(); } },
          h('div', { className: 'sh51-field' },
            h('label', { className: 'sh51-label', htmlFor: renameInputId }, L('显示名称', 'Display name')),
            h('input', {
              id: renameInputId, ref: renameInputRef, className: 'sh51-input', type: 'text', value: renameValue, maxLength: 60,
              autoComplete: 'off', spellCheck: false, disabled: renameBusy || !renameTarget, 'aria-invalid': renameError ? 'true' : undefined,
              'aria-describedby': renameHelpId,
              onChange: (event) => { setRenameValue(event.target.value); if (renameError) setRenameError(''); if (discardAsk) setDiscardAsk(false); },
            }),
            h('p', { className: 'sh51-hero-formhelp', id: renameHelpId }, L('留空保存会清除显示名，回退为“未命名个体 · 短 ID”。最多 60 个字符；输入会保留到保存成功或你主动放弃。', 'Saving an empty value clears the display name and falls back to “Unnamed individual · short ID”. Up to 60 characters; the input is kept until saving succeeds or you discard it.')),
            renameError ? h(Sh51Note, { tone: 'error', role: 'alert' }, renameError) : null,
            renameDupCount > 0 ? h(Sh51Note, { tone: 'info' }, L(`目录中已有 ${renameDupCount} 个同名个体。允许重名保存；列表与选择器会用短 ID 区分同名个体。`, `${renameDupCount} other individual(s) already use this name. Duplicates are allowed; lists and pickers distinguish them by short ID.`)) : null,
            renameTarget ? h('p', { className: 'sh51-hero-formhelp' }, L(`个体短 ID：#${String(renameTarget.individualId).slice(-6)}。改名不会改变个体 ID。`, `Individual short ID: #${String(renameTarget.individualId).slice(-6)}. Renaming does not change the individual ID.`)) : null));
        return h(Sh51Modal, {
          open: true, title: L('修改显示名称', 'Rename individual'), subtitle: dialogLead, onClose: modalOnClose, width: 520, initialFocusRef: renameInputRef, footer,
        },
        h('div', { className: 'sh51-stack' },
          discardAsk && renameDirty ? discardNote('rename') : null,
          form));
      };

      const renderAvatarModal = () => {
        const previewNode = avatarShownSrc
          ? h('img', { src: avatarShownSrc, alt: '' })
          : (avatarTargetModel && avatarTargetModel.kind === 'image'
            ? h('img', { src: avatarTargetModel.src, alt: '', onError: () => setAvatarBrokenKey(`${avatarTarget.individualId}|${avatarTargetModel.src}`) })
            : h('span', null, avatarTargetModel ? avatarTargetModel.text : '—'));
        const pickControl = h('label', { className: 'sh51-hero-file' + (avatarBusy || !avatarTarget ? ' sh51-hero-file--disabled' : ''), htmlFor: avatarInputId },
          h(Sh51Icon, { name: 'upload', size: 15 }),
          h('span', null, L('选择本地图片', 'Choose local image')),
          h('input', {
            id: avatarInputId, ref: avatarInputRef, type: 'file', accept: 'image/png,image/jpeg,image/webp',
            'aria-label': L('选择本地头像图片（PNG、JPEG 或 WebP，最大 96 KiB）', 'Choose a local avatar image (PNG, JPEG or WebP, up to 96 KiB)'),
            disabled: avatarBusy || !avatarTarget, onChange: onAvatarFile,
          }));
        const previewBlock = avatarPreviewReady
          ? h(React.Fragment, null,
            h('p', { className: 'sh51-hero-filemeta' }, L(`预览已由 Host 复核：${avatarPreview.mime || 'image'} · ${avatarPreview.bytes ?? '—'} 字节。确认前不会替换当前头像。`, `Preview checked by the Host: ${avatarPreview.mime || 'image'} · ${avatarPreview.bytes ?? '—'} bytes. The current avatar is not replaced until you confirm.`)),
            h('div', { className: 'sh51-hero-resetrow' },
              h('span', { className: 'sh51-small' }, L('这是待确认的新头像；选“确认替换头像”后才会写入。', 'This is the pending new avatar; it is written only after “Confirm avatar”.')),
              h(Sh51Button, { size: 'sm', variant: 'quiet', disabled: avatarBusy, onClick: () => { setAvatarPreview(null); setAvatarError(''); setAvatarWarn(''); } }, L('取消这张预览', 'Discard this preview'))))
          : null;
        const retryBlock = avatarPickPending
          ? h('div', { className: 'sh51-hero-resetrow' },
            h('span', { className: 'sh51-small' }, L('本地图片已保留，但还没有可确认的预览。', 'The local image is kept, but there is no confirmable preview yet.')),
            h(Sh51Button, {
              size: 'sm', icon: 'refresh', disabled: avatarBusy,
              onClick: () => {
                const pick = draftRef.current.avatarPick;
                const current = dialogRef.current;
                if (pick && pick.dataUrl && current && current.type === 'avatar') {
                  const nextSeq = ++avatarSeqRef.current;
                  void previewAvatar(nextSeq, current.individualId, pick.dataUrl);
                }
              },
            }, L('重新预览', 'Preview again')))
          : null;
        const resetRow = h('div', { className: 'sh51-hero-resetrow' },
          h('span', { className: 'sh51-small' }, L('恢复默认会清除本地图片和预设头像，回退为无头像状态（无头像时显示色块 / emoji / 首字）。', 'Resetting clears the local image and preset avatar, falling back to no avatar (color block / emoji / initial).')),
          resetArm
            ? h(React.Fragment, null,
              h(Sh51Button, { size: 'sm', variant: 'danger', icon: 'refresh', disabled: avatarBusy || !avatarTarget, onClick: () => { void resetAvatar(); } }, L('确认恢复默认', 'Confirm reset')),
              h(Sh51Button, { size: 'sm', variant: 'quiet', disabled: avatarBusy, onClick: () => setResetArm(false) }, L('取消', 'Cancel')))
            : h(Sh51Button, { size: 'sm', variant: 'quiet', icon: 'refresh', disabled: avatarBusy || !avatarTarget, onClick: () => { setResetArm(true); setAvatarError(''); setAvatarWarn(''); } }, L('恢复默认头像…', 'Reset avatar…')));
        const footer = h(React.Fragment, null,
          h(Sh51Button, { variant: 'quiet', icon: 'close', disabled: avatarBusy || (discardAsk && avatarDirty), onClick: modalOnClose }, L('取消', 'Cancel')),
          h(Sh51Button, { variant: 'primary', icon: 'check', disabled: !avatarPreviewReady || avatarBusy || !avatarTarget, onClick: () => { void applyAvatar(); } }, avatarBusy ? L('正在处理…', 'Working…') : L('确认替换头像', 'Confirm avatar')));
        return h(Sh51Modal, {
          open: true, title: L('更换头像', 'Change avatar'), subtitle: dialogLead, onClose: modalOnClose, width: 560, initialFocusRef: avatarInputRef, footer,
        },
        h('div', { className: 'sh51-stack' },
          discardAsk && avatarDirty ? discardNote('avatar') : null,
          avatarError ? h(Sh51Note, { tone: 'error', role: 'alert' }, avatarError) : null,
          avatarWarn ? h(Sh51Note, { tone: 'warn', role: 'status' }, avatarWarn) : null,
          !avatarTarget ? h(Sh51Note, { tone: 'warn', role: 'alert' }, L('这个个体已不在当前目录中；关闭并刷新后重新选择。', 'This individual is no longer in the current directory; close, refresh and choose again.')) : null,
          h('div', { className: 'sh51-hero-avatar-edit' },
            h('div', { className: 'sh51-hero-avatar-preview', 'aria-hidden': 'true' }, previewNode),
            h('div', { className: 'sh51-hero-avatar-fields' },
              pickControl,
              avatarFileMeta ? h('p', { className: 'sh51-hero-filemeta' }, L(`已选择：${avatarFileMeta}${avatarPick && avatarPick.dataUrl ? '' : '（尚未生成可确认的预览）'}`, `Selected: ${avatarFileMeta}${avatarPick && avatarPick.dataUrl ? '' : ' (no confirmable preview yet)'}`)) : null,
              previewBlock,
              retryBlock,
              avatarPick && !avatarPick.dataUrl ? h('p', { className: 'sh51-hero-filemeta' }, L('这个文件没有通过读取或预检；请重新选择图片。已选择的文件名会保留，直到你重新选择或放弃。', 'This file did not pass reading/pre-checks; choose another image. The chosen file name is kept until you choose again or discard.')) : null,
              resetRow))));
      };

      const renderChooserModal = () => h(Sh51Modal, {
        open: true, title: L('切换查看对象', 'Switch viewed individual'),
        subtitle: L('只改变面板里查看的鱼；不会改变对话绑定、授权、任务或数据，也不会自动回退到另一条鱼。', 'Only the fish viewed in this panel changes; conversation bindings, authorizations, tasks and data are untouched, and there is no fallback to another fish.'),
        onClose: modalOnClose, width: 760,
        footer: h(Sh51Button, { variant: 'quiet', onClick: modalOnClose, disabled: switchBusy }, L('关闭', 'Close')),
      },
      h('div', { className: 'sh51-stack' },
        actionError ? h(Sh51Note, { tone: 'error', role: 'alert' }, actionError) : null,
        h('p', { className: 'sh51-hero-dialog-lead' }, L('选择后只切换“正在查看的鱼”。当前对话绑定的鱼由 Host 的通道绑定决定，不随这里的切换改变。', 'Choosing here only switches the fish being viewed. The fish bound to the current conversation is decided by the Host channel binding and does not change here.')),
        renderViewList()));

      const renderManagerModal = () => {
        const section = dialog && dialog.type === 'manager' ? dialog.section : 'views';
        return h(Sh51Modal, {
          open: true,
          title: section === 'add' ? L('接入 / 新增总览', 'Connect / add overview') : L('管理总览', 'Manage overviews'),
          subtitle: L('接入已有个体、新增/重命名/隐藏/重绑/移除总览与布局复制都调用原有 Host 流程；需要确认的写入仍走原有预览或确认，不会由本层绕过。切换与关闭弹层不会自动执行任何写入。', 'Connecting existing individuals and adding, renaming, hiding, rebinding or removing overviews and copying layouts all call the original Host flows; writes that need confirmation keep their original preview or confirmation and are never bypassed here. Switching or closing this dialog never writes by itself.'),
          onClose: modalOnClose, width: 920,
          footer: h(Sh51Button, { variant: 'quiet', onClick: modalOnClose }, L('关闭', 'Close')),
        },
        h('div', { className: 'sh51-stack' },
          actionError ? h(Sh51Note, { tone: 'error', role: 'alert' }, actionError) : null,
          h('div', { className: 'sh51-hero-legacy' },
            h(ConsoleViewManager, {
              key: `${section}:${scopeKey || ''}`, lang, data, call,
              initialSection: section, onClose: closeDialogNow, onActivateView: handleLegacyActivate,
              onRefresh, onReloadDefault: safeReloadDefault,
            }))));
      };

      const renderChannelsModal = () => h(Sh51Modal, {
        open: true, title: L('绑定与对话', 'Bindings & conversations'),
        subtitle: L('绑定只决定这段会话显示哪条鱼、使用哪份个体配置；解除绑定不会删除聊天记录、历史、视图或授权，也不停止任务。绑定、解除绑定与新建个体都沿用原有流程（真实预览或二次确认），不会自动执行。', 'A binding only decides which fish a conversation shows and which individual settings it uses. Unbinding never deletes chat history, records, views or grants, and stops no task. Binding, unbinding and creating an individual keep the original flows (real preview or two-step confirmation) and never run automatically.'),
        onClose: modalOnClose, width: 920,
        footer: h(Sh51Button, { variant: 'quiet', onClick: modalOnClose }, L('关闭', 'Close')),
      },
      h('div', { className: 'sh51-hero-legacy' },
        h(IndividualChannelSection, { key: `channels:${scopeKey || ''}`, lang, call, data, onRefresh })));

      const renderLifecycleModal = () => h(Sh51Modal, {
        open: true, title: L('个体管理（归档 / 恢复 / 删除）', 'Individual lifecycle (archive / restore / delete)'),
        subtitle: L('归档保留数据和历史；恢复只恢复个体记录与配置，不会自动恢复授权、任务或暂停项；永久删除只处理归属唯一、范围明确且可验证的空记录。以上操作都需先预览再确认。', 'Archiving keeps data and history; restoring only restores the individual record and settings and never re-enables authorizations, tasks or pauses automatically; permanent deletion only handles empty, verifiably attributable records. Every action needs a preview and confirmation first.'),
        onClose: modalOnClose, width: 920,
        footer: h(Sh51Button, { variant: 'quiet', onClick: modalOnClose }, L('关闭', 'Close')),
      },
      h('div', { className: 'sh51-hero-legacy' },
        h(IndividualLifecycleSection, { key: `lifecycle:${scopeKey || ''}`, lang, call, data, onRefresh })));

      const renderIdentity = () => {
        const hasAvatarButton = Boolean(individual);
        const avatarNode = hasAvatarButton
          ? h('button', {
            type: 'button', className: 'sh51-hero-avatar', disabled: switchBusy || !canOpenManager,
            'aria-label': L(`更换 ${individualName} 的头像`, `Change avatar for ${individualName}`), title: L('更换头像（真实预览与确认）', 'Change avatar (real preview & confirmation)'),
            onClick: openAvatar,
          },
          avatarModel && avatarModel.kind === 'image'
            ? h('img', { src: avatarModel.src, alt: '', draggable: false, onError: () => setAvatarBrokenKey(`${individual.individualId}|${avatarModel.src}`) })
            : h('span', { className: 'sh51-hero-avatar-glyph', 'aria-hidden': 'true' }, avatarModel ? avatarModel.text : ''),
          h('span', { className: 'sh51-hero-avatar-badge', 'aria-hidden': 'true' }, h(Sh51Icon, { name: 'camera', size: 15 })))
          : h('div', { className: 'sh51-hero-avatar sh51-hero-avatar--static', 'aria-hidden': 'true' }, h(Sh51Icon, { name: 'user', size: 38 }));
        const eyebrowBadges = [];
        if (view) eyebrowBadges.push(h(Sh51Badge, { key: 'target', tone: targetVerified ? 'ok' : 'warn', icon: targetVerified ? 'check' : 'alert' }, targetVerified ? L('目标已核实', 'Target verified') : L('目标未核实', 'Target unverified')));
        if (individual && individual.status === 'archived') eyebrowBadges.push(h(Sh51Badge, { key: 'archived', tone: 'warn' }, L('已归档', 'archived')));
        const heading = individualName || (view ? viewName : (dirOk ? noViewTitle : L('个体目录暂不可用', 'Individual directory unavailable')));
        const identity = h('div', { className: 'sh51-hero-id' },
          h('div', { className: 'sh51-hero-eyebrow' },
            h('span', { className: 'sh51-hero-kicker' }, h('span', { className: 'sh51-hero-kicker-dot', 'aria-hidden': 'true' }), L('正在查看的鱼', 'Fish being viewed')),
            ...eyebrowBadges),
          h('div', { className: 'sh51-hero-name-row' },
            h('h2', { className: 'sh51-hero-name', id: nameId }, heading),
            individual ? h('button', {
              type: 'button', className: 'sh51-hero-name-edit', 'aria-label': L(`修改 ${individualName} 的显示名称`, `Rename ${individualName}`),
              title: L('改名（写入真实个体显示设置）', 'Rename (writes the real individual display setting)'), onClick: openRename,
            }, h(Sh51Icon, { name: 'edit', size: 15 })) : null),
          view
            ? h('p', { className: 'sh51-hero-targetline' }, `${L('查看对象', 'View')}${colon}${viewRefText}${individual ? '' : ` · ${L('目录中没有对应的个体记录', 'no matching individual record in the directory')}`}`)
            : h('p', { className: 'sh51-hero-targetline' }, dirOk ? noViewReason : L('这次读取没有返回可靠的总览目录。', 'This read returned no reliable overview directory.')),
          view ? h('div', { className: 'sh51-hero-meta' },
            h('span', { className: 'sh51-hero-metapill', title: targetWorkspaceId || undefined }, h(Sh51Icon, { name: 'grid', size: 13 }), h('span', null, `${L('工作区', 'Workspace')}${colon}${targetWorkspace || L('未提供', 'not provided')}`)),
            h('span', { className: 'sh51-hero-metapill' }, h(Sh51Icon, { name: 'chat', size: 13 }), h('span', null, `${L('会话', 'Session')}${colon}${targetSession}`))) : null,
          view && !targetVerified
            ? h(Sh51Note, { tone: 'warn', role: 'status', className: 'sh51-hero-targetnote' }, h('div', null,
              h('div', { className: 'sh51-strong' }, L('当前查看对象的目标没有通过 Host 核实', 'The viewed target was not verified by the Host')),
              h('div', { className: 'sh51-small' }, targetReason || targetReasonCode || L('原因未提供。', 'No reason was provided.')),
              h('div', { className: 'sh51-small' }, L('不会自动回退到另一条鱼；请在“管理总览”中重绑或另选。', 'There is no automatic fallback to another fish; rebind or choose another in Manage overviews.'))))
            : null,
          view && !individual
            ? h(Sh51Note, { tone: 'warn', role: 'status', className: 'sh51-hero-targetnote' }, L('这个总览指向的个体不在当前目录中；不显示猜测的名字、头像或绑定对话。', 'The individual this view points to is not in the current directory; no guessed name, avatar or bound conversations are shown.'))
            : null,
          individual ? h('div', { className: 'sh51-hero-chats' },
            h('div', { className: 'sh51-hero-chats-head' },
              h(Sh51Icon, { name: 'link', size: 13 }),
              h('span', null, L(`这条鱼绑定的对话：${boundCount} 个（只列有效绑定）`, `Conversations bound to this fish: ${boundCount} (active bindings only)`))),
            boundCount === 0
              ? h('p', { className: 'sh51-hero-chips-note' }, L('尚未绑定任何对话。可在“绑定与对话”里绑定已有会话；一条鱼可绑定多个对话。', 'No conversation is bound yet. Bind an existing session in “Bindings & conversations”; one fish can bind several conversations.'))
              : h('div', { className: 'sh51-hero-chips' },
                ...shownChannels.map((channel) => {
                  const sessionId = typeof channel.sessionId === 'string' ? channel.sessionId : '';
                  const row = sh51HeroSessionRow(sessions, sessionId);
                  const sessionName = sessionId
                    ? sh51HeroSessionName(sessions, sessionId, channel.sessionLabel || channel.displayName || '', lang)
                    : L('仅工作区（未绑定会话）', 'Workspace only (no session)');
                  const workspaceName = (row && row.workspaceName) || channel.workspaceName || channel.workspaceId || L('未知工作区', 'Unknown workspace');
                  const stateText = row
                    ? (row.live === true ? L('在线', 'live') : row.persisted === true ? L('离线/已持久化', 'offline/persisted') : row.availability === 'unavailable' ? L('不可用', 'unavailable') : L('状态未提供', 'state not provided'))
                    : L('会话状态未提供', 'session state not provided');
                  const channelKeyText = `${channel.workspaceId}|${channel.sessionId ?? ''}`;
                  const isCurrentConversation = conversationChannelKey && channelKeyText === conversationChannelKey;
                  return h('span', {
                    key: channel.channelKey || channelKeyText, className: 'sh51-hero-chip' + (isCurrentConversation ? ' sh51-hero-chip--current' : ''),
                    title: `${workspaceName} · ${sessionName} · ${stateText}${isCurrentConversation ? ` · ${L('当前对话', 'this conversation')}` : ''}`,
                    'aria-label': `${workspaceName} · ${sessionName} · ${stateText}${isCurrentConversation ? ` · ${L('当前对话', 'this conversation')}` : ''}`,
                  },
                  h(Sh51Icon, { name: 'chat', size: 12 }),
                  h('span', { className: 'sh51-hero-chip-label' }, sessionName),
                  isCurrentConversation ? h('span', { className: 'sh51-hero-chip-tag' }, L('当前对话', 'this chat')) : null);
                }),
                hiddenChannelCount > 0 ? h('span', { className: 'sh51-hero-chip-more' }, L(`另有 ${hiddenChannelCount} 个；在“绑定与对话”查看`, `${hiddenChannelCount} more; see Bindings & conversations`)) : null),
            sessionDirectoryState ? h('p', { className: 'sh51-hero-chips-note' }, sessionDirectoryState) : null) : null,
          h('div', { className: 'sh51-hero-actions', role: 'group', 'aria-label': L('个体与查看对象管理', 'Individual and view management') },
            dirOk ? h(Sh51Button, { size: 'sm', icon: 'user', disabled: switchBusy || viewsCount === 0, onClick: openChooser, title: L('切换正在查看的鱼（不改对话绑定）', 'Switch the fish being viewed (does not change conversation binding)') }, L('切换查看', 'Switch view')) : null,
            dirOk ? h(Sh51Button, { size: 'sm', icon: 'plus', disabled: switchBusy, onClick: () => openManager('add'), title: L('接入已有个体并添加总览', 'Connect an existing individual and add an overview') }, L('接入 / 新增', 'Connect / add')) : null,
            dirOk ? h(Sh51Button, { size: 'sm', icon: 'grid', disabled: switchBusy, onClick: () => openManager('views'), title: L('管理总览：命名、隐藏、重绑、移除、复制布局', 'Manage overviews: naming, hiding, rebinding, removing, copying layouts') }, L('管理总览', 'Manage views')) : null,
            dirOk ? h(Sh51Button, { size: 'sm', icon: 'link', disabled: switchBusy, onClick: openChannels, title: L('绑定 / 解除绑定对话，新建个体；均为真实预览与确认', 'Bind / unbind conversations and create individuals; real previews and confirmations') }, L('绑定与对话', 'Bindings')) : null,
            dirOk ? h(Sh51Button, { size: 'sm', icon: 'archive', disabled: switchBusy, onClick: openLifecycle, title: L('个体管理：归档、恢复、永久删除（真实预览与确认）', 'Individual lifecycle: archive, restore, permanent delete (real preview & confirmation)') }, L('个体管理', 'Lifecycle')) : null,
            !dirOk && typeof onRefresh === 'function' ? h(Sh51Button, { size: 'sm', icon: 'refresh', onClick: () => { try { void onRefresh(); } catch (err) { /* the root reports refresh errors */ } } }, L('重新读取', 'Reload')) : null,
            !dirOk && typeof onOpenModule === 'function' ? h(Sh51Button, { size: 'sm', icon: 'grid', onClick: openConsolePage }, L('打开总控台', 'Open Control centre')) : null));
        return h('div', { className: 'sh51-hero-main' }, avatarNode, identity);
      };

      const renderSide = () => h('aside', { className: 'sh51-hero-side' },
        dirOk ? renderConversationCard() : null,
        renderPendingCard());

      const renderFooter = () => h('p', { className: 'sh51-hero-foot' },
        h(Sh51Icon, { name: 'info', size: 13 }),
        h('span', null, L('切换查看对象只改变面板显示，不会迁移授权、任务或数据；改名与头像写入真实目录。绑定/解除绑定、归档/恢复/删除与总览写入都沿用原有流程（预览、确认或二次确认），不会自动执行，也不会自动恢复授权。', 'Switching the viewed object only changes what this panel shows and never moves authorizations, tasks or data; renaming and avatars write to the real directory. Binding/unbinding, archive/restore/delete and overview writes keep the original flows (preview, confirmation or a second click), run nothing automatically and never restore authorizations automatically.')));

      const renderModals = () => {
        if (!dialog) return null;
        if (dialog.type === 'rename') return renderRenameModal();
        if (dialog.type === 'avatar') return renderAvatarModal();
        if (dialog.type === 'chooser') return renderChooserModal();
        if (dialog.type === 'manager') return renderManagerModal();
        if (dialog.type === 'channels') return renderChannelsModal();
        if (dialog.type === 'lifecycle') return renderLifecycleModal();
        return null;
      };

      return h('div', { className: 'sh51-hero-wrap' },
        h('style', null, SH51_HERO_STYLE),
        h('section', {
          className: 'sh51-hero', 'aria-labelledby': nameId, 'data-sh51-hero': '1',
          'data-view-id': view ? view.viewId : undefined, 'data-individual-id': individual ? individual.individualId : undefined,
        },
        waves,
        alerts,
        h('div', { className: 'sh51-hero-body' }, renderIdentity(), renderSide()),
        renderFooter()),
        renderModals());
    }
