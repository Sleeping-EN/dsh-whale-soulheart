    /* Soulheart 5.1.0 individual hero — real directory identity, conversations and guarded management. Owned by W3. */

    const SH51_HERO_STYLE = `
.sh51-hero-wrap{container-type:inline-size;container-name:sh51-hero;min-width:0}
.sh51-hero{position:relative;isolation:isolate;overflow:hidden;border-radius:24px;padding:18px 20px 16px;border:1px solid var(--sh51-border);border-color:color-mix(in srgb,var(--sh51-brand) 16%,var(--sh51-border));color:var(--sh51-text);background:linear-gradient(115deg,var(--sh51-surface),var(--sh51-surface-2));background:linear-gradient(115deg,color-mix(in srgb,#7cc8ff 24%,var(--sh51-surface)),color-mix(in srgb,#8ea8ff 28%,var(--sh51-surface)) 48%,color-mix(in srgb,#b89cff 26%,var(--sh51-surface)));box-shadow:0 16px 44px color-mix(in srgb,var(--sh51-brand) 10%,transparent)}
.sh51-hero-waves{position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;color:var(--sh51-surface)}
.sh51-hero-alerts{position:relative;display:flex;flex-direction:column;gap:8px;margin-bottom:12px}
.sh51-hero-notice-row{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.sh51-hero-notice-x{appearance:none;border:0;background:transparent;color:inherit;opacity:.75;width:22px;height:22px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none}
.sh51-hero-notice-x:hover{opacity:1;background:color-mix(in srgb,var(--sh51-surface) 55%,transparent)}
.sh51-hero-notice-x:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:1px}
.sh51-hero-row{position:relative;display:flex;align-items:flex-start;gap:16px;min-width:0}
.sh51-hero-main{min-width:0;flex:1 1 auto}
.sh51-hero-aside{display:flex;flex-direction:column;align-items:flex-end;gap:8px;flex:none;max-width:min(100%,420px);min-width:0}
.sh51-hero-avatar{appearance:none;position:relative;flex:none;width:76px;height:76px;padding:0;border:0;border-radius:50%;background:linear-gradient(145deg,color-mix(in srgb,var(--sh51-blue,#6c8ff5) 28%,var(--sh51-surface)),color-mix(in srgb,var(--sh51-purple,#9b83ef) 30%,var(--sh51-surface)));color:var(--sh51-text);display:flex;align-items:center;justify-content:center;overflow:visible;box-shadow:0 0 0 3px color-mix(in srgb,var(--sh51-surface) 78%,transparent),0 10px 24px color-mix(in srgb,var(--sh51-brand) 14%,transparent);font-size:32px;line-height:1;font-weight:700;cursor:pointer}
.sh51-hero-avatar:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:4px}
.sh51-hero-avatar:disabled{cursor:default;opacity:.72}
.sh51-hero-avatar--static{cursor:default;box-shadow:none;background:color-mix(in srgb,var(--sh51-surface) 55%,transparent);border:1px dashed var(--sh51-border-strong);color:var(--sh51-muted);font-size:0}
.sh51-hero-avatar img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}
.sh51-hero-avatar-glyph{display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:50%;overflow:hidden;user-select:none}
.sh51-hero-avatar-badge{position:absolute;right:-2px;bottom:1px;width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--sh51-surface);color:var(--sh51-text);border:1px solid var(--sh51-border);box-shadow:0 2px 8px rgba(40,60,110,.12)}
.sh51-hero-eyebrow{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-height:18px}
.sh51-hero-kicker{display:inline-flex;align-items:center;gap:6px;font-size:11px;line-height:1.4;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--sh51-muted)}
.sh51-hero-kicker--plain{letter-spacing:0;text-transform:none;font-size:11.5px}
.sh51-hero-kicker-dot{width:7px;height:7px;border-radius:50%;background:var(--sh51-brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--sh51-brand) 16%,transparent);flex:none}
.sh51-hero-name-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px;min-width:0}
.sh51-hero-name{margin:0;font-size:clamp(24px,2.2vw,31px);line-height:1.14;font-weight:700;letter-spacing:-.02em;color:var(--sh51-text);overflow-wrap:anywhere;min-width:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sh51-hero-name-edit{appearance:none;flex:none;width:30px;height:30px;border:1px solid transparent;border-radius:9px;background:color-mix(in srgb,var(--sh51-surface) 46%,transparent);color:var(--sh51-muted);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.sh51-hero-name-edit:hover{background:color-mix(in srgb,var(--sh51-surface) 82%,transparent);color:var(--sh51-text);border-color:var(--sh51-border)}
.sh51-hero-name-edit:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-hero-subline{display:flex;align-items:center;flex-wrap:wrap;gap:3px 7px;margin:4px 0 0;font-size:12px;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere;min-width:0}
.sh51-hero-subitem{min-width:0;overflow-wrap:anywhere}
.sh51-hero-dot{flex:none;width:4px;height:4px;border-radius:50%;background:var(--sh51-muted);opacity:.55}
.sh51-hero-statusline{display:flex;align-items:flex-start;gap:6px;margin-top:6px;font-size:12px;line-height:1.5;color:var(--sh51-muted);overflow-wrap:anywhere;min-width:0}
.sh51-hero-statusline svg{flex:none;margin-top:2px;color:var(--sh51-ok)}
.sh51-hero-statusline strong{font-weight:600;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-hero-warnline{display:flex;align-items:flex-start;gap:6px;margin-top:7px;padding:5px 8px;border-radius:9px;border-left:2px solid var(--sh51-warn);background:color-mix(in srgb,var(--sh51-warn) 10%,var(--sh51-surface));font-size:11px;line-height:1.5;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-hero-warnline svg{flex:none;margin-top:2px;color:var(--sh51-warn)}
.sh51-hero-mismatch{display:flex;flex-direction:column;gap:6px;margin-top:8px;padding:8px 10px;border:1px solid color-mix(in srgb,var(--sh51-warn) 30%,var(--sh51-border));border-radius:12px;background:color-mix(in srgb,var(--sh51-surface) 80%,transparent);color:var(--sh51-text);min-width:0}
.sh51-hero-mismatch--unbound{border-color:color-mix(in srgb,var(--sh51-border) 90%,var(--sh51-brand))}
.sh51-hero-mismatch--unknown{border-color:color-mix(in srgb,var(--sh51-warn) 40%,var(--sh51-border))}
.sh51-hero-mismatch-pair{display:flex;align-items:stretch;gap:8px;flex-wrap:wrap;min-width:0}
.sh51-hero-mismatch-side{flex:1 1 180px;min-width:0;display:flex;flex-direction:column;gap:1px}
.sh51-hero-mismatch-label{font-size:10px;line-height:1.4;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--sh51-muted)}
.sh51-hero-mismatch-name{font-size:13px;line-height:1.4;font-weight:700;color:var(--sh51-text);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sh51-hero-mismatch-meta{font-size:10.5px;line-height:1.45;color:var(--sh51-muted);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sh51-hero-mismatch-icon{flex:none;display:flex;align-items:center;padding:0 1px;color:var(--sh51-warn)}
.sh51-hero-mismatch--unbound .sh51-hero-mismatch-icon{color:var(--sh51-muted)}
.sh51-hero-mismatch-note{display:flex;align-items:flex-start;gap:6px;padding-top:6px;border-top:1px dashed color-mix(in srgb,var(--sh51-border) 80%,transparent);font-size:11px;line-height:1.5;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-hero-mismatch-note svg{flex:none;margin-top:2px;color:var(--sh51-warn)}
.sh51-hero-mismatch--unbound .sh51-hero-mismatch-note svg{color:var(--sh51-muted)}
.sh51-hero-actiongroup{display:flex;flex-direction:column;align-items:flex-end;gap:6px;max-width:100%;min-width:0}
.sh51-hero-actions{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;max-width:100%}
.sh51-hero-actions .sh51-btn{background:color-mix(in srgb,var(--sh51-surface) 62%,transparent);border-color:color-mix(in srgb,var(--sh51-surface) 40%,var(--sh51-border));box-shadow:none;font-size:11.5px;padding:6px 10px;border-radius:9px;white-space:nowrap}
.sh51-hero-actions .sh51-btn:hover{background:color-mix(in srgb,var(--sh51-surface) 90%,transparent);border-color:var(--sh51-border-strong)}
.sh51-hero-actions .sh51-btn[aria-expanded="true"]{background:color-mix(in srgb,var(--sh51-surface) 92%,transparent);border-color:color-mix(in srgb,var(--sh51-brand) 32%,var(--sh51-border));color:var(--sh51-text)}
.sh51-hero-menu-toggle .sh51-hero-chevron{transition:transform .15s ease}
.sh51-hero-menu-toggle[aria-expanded="true"] .sh51-hero-chevron{transform:rotate(180deg)}
.sh51-hero-menu{display:flex;flex-direction:column;gap:3px;min-width:216px;max-width:100%;padding:5px;border:1px solid var(--sh51-border);border-radius:12px;background:var(--sh51-surface);box-shadow:var(--sh51-shadow);box-sizing:border-box}
.sh51-hero-menu-item{appearance:none;display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:0;border-radius:8px;background:transparent;color:var(--sh51-text);font:inherit;font-size:12px;line-height:1.5;padding:7px 8px;cursor:pointer;min-width:0}
.sh51-hero-menu-item:hover{background:color-mix(in srgb,var(--sh51-brand) 7%,var(--sh51-surface))}
.sh51-hero-menu-item:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:-2px}
.sh51-hero-menu-item svg{flex:none;color:var(--sh51-muted)}
.sh51-hero-menu-main{min-width:0;flex:1;overflow-wrap:anywhere}
.sh51-hero-menu-note{flex:none;font-size:10px;line-height:1.4;color:var(--sh51-muted);white-space:nowrap}
.sh51-hero-pending{appearance:none;display:inline-flex;align-items:center;gap:6px;max-width:100%;min-height:30px;border:1px solid color-mix(in srgb,var(--sh51-surface) 40%,var(--sh51-border));border-radius:999px;background:color-mix(in srgb,var(--sh51-surface) 72%,transparent);color:var(--sh51-text);font:inherit;font-size:11.5px;line-height:1.4;padding:4px 9px;text-align:left;min-width:0;cursor:pointer;overflow:hidden}
.sh51-hero-pending:hover{background:color-mix(in srgb,var(--sh51-surface) 92%,transparent);border-color:var(--sh51-border-strong)}
.sh51-hero-pending:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-hero-pending--static{cursor:default}
.sh51-hero-pending--static:hover{background:color-mix(in srgb,var(--sh51-surface) 72%,transparent);border-color:color-mix(in srgb,var(--sh51-surface) 40%,var(--sh51-border))}
.sh51-hero-pending>svg{flex:none;color:var(--sh51-muted)}
.sh51-hero-pending-label{flex:none;font-weight:700;white-space:nowrap}
.sh51-hero-pending-count{flex:none;min-width:18px;height:18px;padding:0 5px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--sh51-brand) 11%,var(--sh51-surface));border:1px solid color-mix(in srgb,var(--sh51-brand) 26%,var(--sh51-border));color:var(--sh51-text);font-size:10px;font-weight:700;line-height:1}
.sh51-hero-pending-count--warn{background:color-mix(in srgb,var(--sh51-warn) 13%,var(--sh51-surface));border-color:color-mix(in srgb,var(--sh51-warn) 34%,var(--sh51-border))}
.sh51-hero-pending-item{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--sh51-muted)}
.sh51-hero-pending-sep{flex:none;color:var(--sh51-muted);opacity:.6}
.sh51-hero-emptyactions{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:10px}
.sh51-hero-modal{min-width:0;font-family:inherit;color:var(--sh51-text);font-size:12.5px;line-height:1.6}
.sh51-hero-ctx{display:flex;flex-direction:column;gap:7px;border:1px solid var(--sh51-border);border-radius:14px;padding:10px 12px;background:linear-gradient(135deg,color-mix(in srgb,var(--sh51-brand) 7%,var(--sh51-surface)),color-mix(in srgb,var(--sh51-purple,#9b83ef) 6%,var(--sh51-surface)));min-width:0}
.sh51-hero-ctx-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.sh51-hero-ctx-head .sh51-badge{margin-left:auto}
.sh51-hero-ctx-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px 12px;min-width:0}
.sh51-hero-ctx-cell{min-width:0;display:flex;flex-direction:column;gap:1px}
.sh51-hero-ctx-label{font-size:10px;line-height:1.4;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--sh51-muted)}
.sh51-hero-ctx-name{font-size:13px;line-height:1.45;font-weight:700;color:var(--sh51-text);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sh51-hero-ctx-sub{font-size:11px;line-height:1.5;color:var(--sh51-muted);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sh51-hero-ctx-note{font-size:11px;line-height:1.5;color:var(--sh51-text);padding-top:6px;border-top:1px dashed var(--sh51-border);overflow-wrap:anywhere}
.sh51-hero-ctx-note--warn{border-top-color:color-mix(in srgb,var(--sh51-warn) 35%,var(--sh51-border))}
.sh51-hero-tabs{display:flex;gap:4px;flex-wrap:wrap;border-bottom:1px solid var(--sh51-border);padding-bottom:6px}
.sh51-hero-tab{appearance:none;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--sh51-muted);font:inherit;font-size:12.5px;line-height:1.4;font-weight:600;padding:6px 11px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.sh51-hero-tab:hover{color:var(--sh51-text);background:color-mix(in srgb,var(--sh51-surface-2) 70%,transparent)}
.sh51-hero-tab[aria-selected="true"]{color:var(--sh51-text);background:var(--sh51-surface);border-color:var(--sh51-border);box-shadow:0 1px 2px rgba(35,55,100,.05)}
.sh51-hero-tab:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-hero-tabpanel{min-width:0}
.sh51-hero-tabpanel[hidden]{display:none!important}
.sh51-hero-bindsummary{border:1px solid var(--sh51-border);border-radius:12px;padding:9px 12px;margin:0 0 10px;background:color-mix(in srgb,var(--sh51-surface) 78%,transparent)}
.sh51-hero-bindsummary-title{margin:0 0 5px;font-size:12px;font-weight:600;line-height:1.5;color:var(--sh51-text)}
.sh51-hero-bindsummary-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px}
.sh51-hero-bindsummary-item{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 6px;min-width:0;font-size:12px;line-height:1.55}
.sh51-hero-bindsummary-owner{font-weight:600;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-hero-bindsummary-session{color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-hero-bindsummary-ws{color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-hero-bindsummary-sep{color:var(--sh51-muted);opacity:.6}
.sh51-hero-bindsummary-note{margin:6px 0 0;font-size:11.5px;line-height:1.5;color:var(--sh51-muted)}
.sh51-hero-legacy{font-size:12.5px;line-height:1.6;color:var(--sh51-text);--sh-font-page:1.75rem;--sh-font-section:1.375rem;--sh-font-title:1.125rem;--sh-font-body:.9375rem;--sh-font-help:.8125rem;--sh-control-border:var(--sh51-border-strong)}
.sh51-hero-legacy .soulheart-actions>input,.sh51-hero-legacy .soulheart-actions>select{min-height:34px;max-width:100%;border:1px solid var(--sh51-border);border-radius:9px;background:var(--sh51-bg);color:var(--sh51-text);font:inherit;font-size:12px;padding:6px 9px}
.sh51-hero-legacy .soulheart-actions>input:focus-visible,.sh51-hero-legacy .soulheart-actions>select:focus-visible,.sh51-hero-legacy .soulheart-view-field input:focus-visible,.sh51-hero-legacy .soulheart-view-field select:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:1px}
.sh51-hero-legacy .soulheart-view-manager{margin-top:0;padding:12px;border-radius:14px;background:color-mix(in srgb,var(--sh51-surface-2) 55%,transparent)}
.sh51-hero-legacy .soulheart-view-manager>.soulheart-view-row-head{display:none}
.sh51-hero-legacy #soulheart-417-individuals,.sh51-hero-legacy #soulheart-418-lifecycle{margin-top:0!important;padding:12px 14px}
.sh51-hero-legacy #soulheart-417-individuals>h3:first-child,.sh51-hero-legacy #soulheart-417-individuals>p.soulheart-source-copy:first-of-type,.sh51-hero-legacy #soulheart-418-lifecycle>h3:first-child,.sh51-hero-legacy #soulheart-418-lifecycle>p.soulheart-source-copy:first-of-type{display:none}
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
@container sh51-hero (max-width:820px){.sh51-hero-row{flex-wrap:wrap}.sh51-hero-aside{flex-basis:100%;align-items:stretch;max-width:none}.sh51-hero-actiongroup{align-items:stretch}.sh51-hero-actions{justify-content:flex-start}.sh51-hero-pending{align-self:flex-start}}
@container sh51-hero (max-width:560px){.sh51-hero{padding:14px 14px 12px;border-radius:20px}.sh51-hero-row{gap:11px}.sh51-hero-avatar{width:60px;height:60px;font-size:28px}.sh51-hero-avatar-badge{width:23px;height:23px}.sh51-hero-name{font-size:23px}.sh51-hero-menu{align-self:stretch;min-width:0}.sh51-hero-actions .sh51-btn{flex:1 1 auto}.sh51-hero-pending{align-self:stretch}.sh51-hero-pending-item{flex:1}.sh51-hero-ctx-grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
@container sh51-hero (max-width:400px){.sh51-hero-name{font-size:21px}.sh51-hero-avatar{width:52px;height:52px;font-size:24px}.sh51-hero-avatar-badge{width:21px;height:21px}.sh51-hero-row{gap:9px}.sh51-hero-ctx-grid{grid-template-columns:minmax(0,1fr)}}
@media (max-width:860px){.sh51-hero-row{flex-wrap:wrap}.sh51-hero-aside{flex-basis:100%;align-items:stretch;max-width:none}.sh51-hero-actiongroup{align-items:stretch}.sh51-hero-actions{justify-content:flex-start}.sh51-hero-pending{align-self:flex-start}}
@media (max-width:640px){.sh51-hero{padding:14px 14px 12px;border-radius:20px}.sh51-hero-row{gap:11px}.sh51-hero-avatar{width:60px;height:60px;font-size:28px}.sh51-hero-avatar-badge{width:23px;height:23px}.sh51-hero-name{font-size:23px}.sh51-hero-menu{align-self:stretch;min-width:0}.sh51-hero-actions .sh51-btn{flex:1 1 auto}.sh51-hero-pending{align-self:stretch}.sh51-hero-pending-item{flex:1}}
@media (max-width:420px){.sh51-hero-name{font-size:21px}.sh51-hero-avatar{width:52px;height:52px;font-size:24px}.sh51-hero-avatar-badge{width:21px;height:21px}.sh51-hero-row{gap:9px}.sh51-hero-ctx-grid{grid-template-columns:minmax(0,1fr)}}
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

    function sh51HeroSessionDisplay(sessions, sessionId, stored, workspaceName, lang) {
      const name = sh51HeroSessionName(sessions, sessionId, stored, lang);
      if (typeof sessionId !== 'string' || !sessionId) return name;
      const row = sh51HeroSessionRow(sessions, sessionId);
      if (!row || row.nameConflict !== true || row.nameSource === 'short-id-fallback') return name;
      const shortId = sessionId.length <= 6 ? sessionId : sessionId.slice(-6);
      const workspace = workspaceName
        || (typeof row.workspaceName === 'string' && row.workspaceName)
        || (lang === 'zh' ? '未知工作区' : 'unknown workspace');
      return lang === 'zh' ? `${name}（${workspace} · #${shortId}）` : `${name} (${workspace} · #${shortId})`;
    }

    // Duplicate session names get a short id suffix; the workspace is rendered beside it.
    function sh51HeroSessionShortDisplay(sessions, sessionId, stored, lang) {
      const name = sh51HeroSessionName(sessions, sessionId, stored, lang);
      if (typeof sessionId !== 'string' || !sessionId) return name;
      const row = sh51HeroSessionRow(sessions, sessionId);
      if (!row || row.nameConflict !== true || row.nameSource === 'short-id-fallback') return name;
      const shortId = sessionId.length <= 6 ? sessionId : sessionId.slice(-6);
      return lang === 'zh' ? `${name}（#${shortId}）` : `${name} (#${shortId})`;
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
      const menuId = `${uid}-manage-menu`;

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
      const [menuOpen, setMenuOpen] = React.useState(false);

      const closeDialogRef = React.useRef(null);
      const renameInputRef = React.useRef(null);
      const avatarInputRef = React.useRef(null);
      const menuRef = React.useRef(null);
      const menuGroupRef = React.useRef(null);
      const menuButtonRef = React.useRef(null);
      const manageTabListRef = React.useRef(null);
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
      const writeInFlightRef = React.useRef(false);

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
      const conversationIndividual = conversationChannelActive
        ? (individuals.find((item) => item && item.individualId === conversationChannel.individualId) || null) : null;
      const conversationIndividualName = conversationChannelActive
        ? (conversationIndividual ? sh51IndividualName(conversationIndividual, lang, individuals)
          : (conversationChannel.individualId ? `#${String(conversationChannel.individualId).slice(-6)}` : ''))
        : '';
      const conversationRow = conversation ? sh51HeroSessionRow(sessions, conversation.sessionId) : null;
      const conversationWorkspaceName = conversation
        ? (conversation.workspaceName || (conversationRow && conversationRow.workspaceName) || conversation.workspaceId || L('未知工作区', 'Unknown workspace'))
        : '';
      const viewedId = individual ? individual.individualId : (view && (view.fishId || view.individualId) ? (view.fishId || view.individualId) : '');
      const conversationSessionDisplay = conversation
        ? (conversation.sessionId
          ? sh51HeroSessionDisplay(sessions, conversation.sessionId, conversation.sessionName || conversation.sessionLabel, conversationWorkspaceName, lang)
          : L('仅工作区（未绑定会话）', 'Workspace only (no session)'))
        : '';
      const knownBoundName = conversationChannelActive
        ? (conversationIndividualName || (conversationChannel.individualId ? `#${String(conversationChannel.individualId).slice(-6)}` : ''))
        : '';
      const scopeNeedsAttention = Boolean(scopeStatus && conversation && (!conversation.valid || !conversation.workspaceValid));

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
          isSubmitting: () => Boolean(writeInFlightRef.current),
          isDirty: () => Boolean(draftRef.current && draftRef.current.dirty),
          saveAndLeave: () => handlersRef.current.saveAndLeave(),
          discard: () => handlersRef.current.discard(),
        };
        register(guard);
        return () => {
          try { register(null); } catch (err) { /* the root owns the guard slot */ }
        };
      }, [dirty]);

      React.useEffect(() => {
        if (!menuOpen) return undefined;
        const menu = menuRef.current;
        if (menu && typeof menu.querySelectorAll === 'function') {
          const first = menu.querySelectorAll('button')[0];
          if (first && typeof first.focus === 'function') { try { first.focus(); } catch (err) { /* focus is best-effort */ } }
        }
        function onPointerDown(event) {
          const group = menuGroupRef.current;
          if (group && typeof group.contains === 'function' && event && event.target && !group.contains(event.target)) setMenuOpen(false);
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('mousedown', onPointerDown);
        return () => {
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('mousedown', onPointerDown);
        };
      }, [menuOpen]);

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
          if (opts && opts.closeChrome && dialogRef.current && (dialogRef.current.type === 'chooser' || dialogRef.current.type === 'manage')) closeDialogNow();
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
          setMenuOpen(false);
          setDialog(next);
        });
      }

      function focusMenuButton() {
        const button = menuButtonRef.current;
        if (button && typeof button.focus === 'function') { try { button.focus(); } catch (err) { /* focus is best-effort */ } }
      }

      function closeMenu(returnFocus) {
        setMenuOpen(false);
        if (returnFocus) focusMenuButton();
      }

      function onMenuKeyDown(event) {
        if (!event) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          if (typeof event.stopPropagation === 'function') event.stopPropagation();
          closeMenu(true);
          return;
        }
        const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
        if (keys.indexOf(event.key) === -1) return;
        if (!menuOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
          event.preventDefault();
          setMenuOpen(true);
          return;
        }
        const menu = menuRef.current;
        if (!menu || typeof menu.querySelectorAll !== 'function') return;
        const items = Array.prototype.slice.call(menu.querySelectorAll('button'));
        if (items.length === 0) return;
        event.preventDefault();
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        let index = items.indexOf(active);
        if (event.key === 'ArrowDown') index = index < 0 ? 0 : (index + 1) % items.length;
        else if (event.key === 'ArrowUp') index = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
        else if (event.key === 'Home') index = 0;
        else index = items.length - 1;
        const target = items[index];
        if (target && typeof target.focus === 'function') { try { target.focus(); } catch (err) { /* focus is best-effort */ } }
      }

      function openMenuTarget(tab, intent) {
        focusMenuButton();
        setMenuOpen(false);
        openManage(tab, intent);
      }

      function openChooser() {
        if (!dirOk) return;
        openDialog({ type: 'chooser' });
      }

      function openManage(tab, intent) {
        if (!dirOk) return;
        const nextTab = tab === 'bindings' || tab === 'lifecycle' ? tab : 'views';
        openDialog({ type: 'manage', tab: nextTab, intent: intent === 'add' ? 'add' : 'manage', visited: [nextTab] });
      }

      function openBindings() { openManage('bindings', 'manage'); }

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
        writeInFlightRef.current = true;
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
      // The RPC has settled: submitting is over before the read-back refresh.
      // Otherwise the root guard would reject this refresh as an in-flight
      // navigation and the UI would keep showing the stale directory.
      writeInFlightRef.current = false;
      await safeRefresh();
      if (dialogRef.current && dialogRef.current.type === 'rename') {
        setRenameError(L(`保存结果未知：${sh51HeroThrownText(err, langRef.current)}。已重新读取目录，请核对名称后再决定是否重试。`, `The save result is unknown: ${sh51HeroThrownText(err, langRef.current)}. The directory was re-read; check the name before retrying.`));
      }
      return { ok: false };
    }
    writeInFlightRef.current = false;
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
          writeInFlightRef.current = false;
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
        writeInFlightRef.current = true;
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
      writeInFlightRef.current = false;
      if (avatarSeqRef.current === seq) {
        await safeRefresh();
        setAvatarWarn(L(`保存结果未知：${sh51HeroThrownText(err, langRef.current)}。已重新读取目录，请核对当前头像后再决定是否重试。`, `The save result is unknown: ${sh51HeroThrownText(err, langRef.current)}. The directory was re-read; check the current avatar before retrying.`));
      }
      return { ok: false };
    }
    writeInFlightRef.current = false;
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
          writeInFlightRef.current = false;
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
        writeInFlightRef.current = true;
        setAvatarBusy(true);
        setAvatarError('');
        setAvatarWarn('');
        try {
          const payload = { individualId: d.individualId };
          if (latestDir && Number.isInteger(latestDir.directoryRevision)) payload.expectedDirectoryRevision = latestDir.directoryRevision;
    let result;
    try { result = await callRef.current('console.avatarReset', payload); }
    catch (err) {
      writeInFlightRef.current = false;
      await safeRefresh();
      setAvatarWarn(L(`恢复默认头像的结果未知：${sh51HeroThrownText(err, langRef.current)}。已重新读取目录，请核对当前头像后再决定是否重试。`, `The result of resetting the avatar is unknown: ${sh51HeroThrownText(err, langRef.current)}. The directory was re-read; check the current avatar before retrying.`));
      return;
    }
    writeInFlightRef.current = false;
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
          writeInFlightRef.current = false;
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
      const viewCustomLabel = sh51HeroViewCustomLabel(view);
      const viewName = view ? sh51HeroViewName(view, lang) : '';
      const viewRefText = view
        ? (viewCustomLabel ? `${viewCustomLabel} · #${view.number ?? '—'}` : viewName)
        : '';
      const avatarModel = individual ? sh51HeroAvatarModel(individual, avatarBrokenKey, lang, individualName) : null;
      const boundCount = individual
        ? channels.filter((channel) => channel && channel.status === 'active' && channel.individualId === individual.individualId).length
        : 0;

      const noViewReasonCode = (resolution && resolution.ok === false ? (resolution.reason || resolution.code || '') : '')
        || (dir0 && dir0.selection ? (dir0.selection.reason || (dir0.selection.status === 'empty' ? 'no-views' : 'choose-a-view')) : '')
        || 'choose-a-view';
      const noViewTitle = viewsCount === 0
        ? L('还没有可查看的鱼', 'No fish to view yet')
        : L('请选择要查看的鱼', 'Choose a fish to view');
      const noViewReasonText = noViewReasonCode === 'no-views'
        ? L('还没有可查看的总览；可在“管理 → 接入 / 新增”接入已有个体。', 'No overview to view yet; use “Manage → Connect / add” to connect an individual.')
        : noViewReasonCode === 'choose-a-view'
          ? L('请选择一个要查看的对象；不会自动跳到另一条鱼。', 'Choose an object to view; it will not jump to another fish automatically.')
          : sh51HeroReasonText(noViewReasonCode, lang);
      const dirErrorCode = data && data.consoleDirectory && data.consoleDirectory.ok === false
        ? sh51HeroSanitize(data.consoleDirectory.code || data.consoleDirectory.message || '', 120) : '';
      const switchBusy = Boolean(switching);

      const renameTarget = dialog && dialog.type === 'rename'
        ? (individuals.find((item) => item && item.individualId === dialog.individualId) || null) : null;
      const avatarTarget = dialog && dialog.type === 'avatar'
        ? (individuals.find((item) => item && item.individualId === dialog.individualId) || null) : null;
      /* R1 binding state: same -> one line; different / unbound / unknown -> both sides + consequence. */
      let bindingKind = 'unknown';
      let bindingConsequence = '';
      let bindingLabel = L('未知', 'Unknown');
      let bindingMeta = L('未取得可信绑定', 'No trusted binding');
      let bindingBadge = { tone: 'warn', text: L('未知', 'Unknown') };
      if (!dirOk) {
        bindingKind = 'unknown';
        bindingLabel = L('未知', 'Unknown');
        bindingMeta = L('目录不可用', 'Directory unavailable');
        bindingConsequence = L('总览目录不可用，无法核对当前对话绑定的鱼；不会猜测。', 'The overview directory is unavailable, so the fish bound to this conversation cannot be checked; nothing is guessed.');
      } else if (!scopeStatus || !conversation) {
        bindingKind = 'unknown';
        bindingLabel = L('未知', 'Unknown');
        bindingMeta = L('未取得可信绑定', 'No trusted binding');
        bindingConsequence = scopeStatus
          ? L('Host 已返回作用域状态，但没有可信的已绑定工作区/会话；无法确认当前对话绑定的鱼，不会猜测。', 'The Host reported a scope state but no trusted bound workspace/session; the fish bound to this conversation cannot be confirmed and is not guessed.')
          : L('Host 没有返回可信作用域绑定；无法确认当前对话绑定的鱼，不会猜测。', 'The Host returned no trusted scope binding; the fish bound to this conversation cannot be confirmed and is not guessed.');
      } else if (scopeNeedsAttention) {
        bindingKind = 'unknown';
        bindingLabel = knownBoundName || L('未知', 'Unknown');
        bindingMeta = conversationSessionDisplay || L('未取得可信绑定', 'No trusted binding');
        bindingConsequence = L('当前对话的作用域绑定需要处理（工作区或会话未通过 Host 核实）；核对前无法确认它实际绑定的鱼。', 'The scope binding for this conversation needs attention (its workspace or session was not verified by the Host); the fish it actually binds cannot be confirmed until this is resolved.');
        bindingBadge = { tone: 'warn', text: L('需处理', 'Needs attention') };
      } else if (!conversation.sessionId) {
        bindingKind = 'unbound';
        bindingLabel = L('未绑定', 'Not bound');
        bindingMeta = L('仅工作区（未绑定会话）', 'Workspace only (no session)');
        bindingConsequence = L('当前对话只按工作区定位，没有会话可以绑定个体；不会自动绑定或猜测。', 'The current conversation is located by workspace only and has no session that can bind an individual; nothing is bound or guessed automatically.');
        bindingBadge = { tone: 'neutral', text: L('未绑定', 'Not bound') };
      } else if (!conversationChannelActive) {
        bindingKind = 'unbound';
        bindingLabel = L('未绑定', 'Not bound');
        bindingMeta = conversationSessionDisplay || L('未取得可信绑定', 'No trusted binding');
        bindingConsequence = conversationChannel
          ? L('当前对话已解除绑定；不会自动恢复。如需重新绑定，请用“绑定”并完成原有确认流程。', 'This conversation was unbound; it is not restored automatically. To bind it again, use “Bind” and the original confirmation flow.')
          : L('当前对话尚未绑定个体；不会自动绑定。如需绑定，请用“绑定”并完成原有确认流程。', 'This conversation is not bound to an individual yet and is not bound automatically. To bind it, use “Bind” and the original confirmation flow.');
        bindingBadge = { tone: 'neutral', text: L('未绑定', 'Not bound') };
      } else if (!viewedId || !targetVerified || !individual) {
        bindingKind = 'unknown';
        bindingLabel = knownBoundName || L('未知', 'Unknown');
        bindingMeta = conversationSessionDisplay || L('未取得可信绑定', 'No trusted binding');
        bindingConsequence = L(`当前对话绑定的是「${knownBoundName || '未知个体'}」；但正在查看的对象未通过核实或尚未选择，无法确认两者是否一致。`, `This conversation is bound to “${knownBoundName || 'unknown individual'}”, but the viewed object is not verified or not chosen, so consistency cannot be confirmed.`);
        bindingBadge = { tone: 'warn', text: L('未知', 'Unknown') };
      } else if (!conversationIndividual) {
        bindingKind = 'unknown';
        bindingLabel = knownBoundName || L('未知', 'Unknown');
        bindingMeta = conversationSessionDisplay || L('未取得可信绑定', 'No trusted binding');
        bindingConsequence = L('当前对话指向的个体不在当前目录中，无法核实身份；不会猜测或自动改绑。', 'The individual this conversation points to is not in the current directory, so identity cannot be verified; nothing is guessed or rebound automatically.');
        bindingBadge = { tone: 'warn', text: L('未知', 'Unknown') };
      } else if (viewedId === conversationChannel.individualId) {
        bindingKind = 'same';
        bindingLabel = individualName || knownBoundName;
        bindingMeta = conversationSessionDisplay || L('未命名对话', 'Unnamed conversation');
        bindingConsequence = '';
        bindingBadge = { tone: 'ok', text: L('一致', 'Matches') };
      } else {
        bindingKind = 'different';
        bindingLabel = knownBoundName;
        bindingMeta = conversationSessionDisplay || L('未命名对话', 'Unnamed conversation');
        bindingConsequence = L(`当前对话实际使用「${knownBoundName}」的显示与个体配置；改名、头像只作用于正在查看的「${individualName}」。切换查看不会改变对话绑定。`, `This conversation actually uses the display and individual settings of “${knownBoundName}”; renaming and avatars apply only to the viewed “${individualName}”. Switching the view does not change this conversation binding.`);
        bindingBadge = { tone: 'warn', text: L('不一致', 'Different') };
      }
      const viewedLabel = individualName || (view ? viewName : '') || (dirOk ? L('未选择', 'Not chosen') : L('未知', 'Unknown'));
      const viewedMeta = !dirOk
        ? L('目录不可用', 'Directory unavailable')
        : (view
          ? (targetVerified
            ? `${targetWorkspace || L('工作区未提供', 'workspace not provided')} · ${viewRefText}`
            : L('目标未核实', 'Target unverified'))
          : L('尚未选择查看对象', 'No viewed object chosen'));

      const dialogTarget = dialog && dialog.type === 'rename' ? renameTarget : (dialog && dialog.type === 'avatar' ? avatarTarget : null);
      const dialogTargetBase = dialogTarget
        ? (typeof dialogTarget.label === 'string' && dialogTarget.label.trim() ? dialogTarget.label.trim() : L('未命名个体', 'Unnamed individual'))
        : '';
      const dialogTargetLabel = dialogTarget
        ? `${dialogTargetBase} · #${String(dialogTarget.individualId).slice(-6)}`
        : L('（已不在目录中）', '(no longer in the directory)');
      const dialogBindingWarn = bindingKind === 'different' && knownBoundName
        ? (lang === 'zh'
          ? ` 当前对话绑定的是「${knownBoundName}」，这里不会修改它或对话绑定。`
          : ` This conversation is bound to “${knownBoundName}”; nothing here modifies it or the conversation binding.`)
        : '';
      const dialogLead = dialog && dialog.type === 'rename'
        ? L(`只作用于正在查看的鱼：${dialogTargetLabel}。名称写入真实个体显示设置；同名的其他个体会用短 ID 区分。${dialogBindingWarn}`, `Applies only to the viewed fish: ${dialogTargetLabel}. The name is written to the real individual display settings; duplicates are distinguished by short ID.${dialogBindingWarn}`)
        : dialog && dialog.type === 'avatar'
          ? L(`只作用于正在查看的鱼：${dialogTargetLabel}。仅支持 PNG / JPEG / WebP，文件不超过 96 KiB；预览确认后才保存到本地，不上传。${dialogBindingWarn}`, `Applies only to the viewed fish: ${dialogTargetLabel}. PNG / JPEG / WebP only, up to 96 KiB; it is saved locally only after preview confirmation, never uploaded.${dialogBindingWarn}`)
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

      const manageTabs = [
        { id: 'views', label: L('总览', 'Views'), icon: 'grid' },
        { id: 'bindings', label: L('对话绑定', 'Bindings'), icon: 'link' },
        { id: 'lifecycle', label: L('个体管理', 'Lifecycle'), icon: 'archive' },
      ];
      const manageTab = dialog && dialog.type === 'manage' && manageTabs.some((tab) => tab.id === dialog.tab) ? dialog.tab : 'views';
      const manageIntent = dialog && dialog.type === 'manage' && dialog.intent === 'add' ? 'add' : 'manage';
      const manageTabNotes = {
        views: L('总览写入只影响查看与布局：移除视图不删除鱼、资料或授权，也不停止任务；接入、隐藏、重绑、移除与布局复制仍走下方原有预览/确认。', 'Overview writes only affect viewing and layout: removing a view deletes no fish, data or grant and stops no task; connect, hide, rebind, remove and layout copy keep their original previews/confirmations below.'),
        bindings: L('绑定只改会话显示的鱼与个体配置；解除绑定 = 只解除该会话与个体的绑定，不删除聊天记录、历史、视图或授权，也不停止任务。', 'A binding only changes the fish a conversation shows and its individual settings; unbinding = removing only that conversation-individual binding. It deletes no chat history, records, views or grants and stops no task.'),
        lifecycle: L('归档 = 保留数据与历史、阻止新活动；恢复 = 只恢复记录与配置，不自动恢复授权/任务；永久删除 = 只处理归属唯一、可验证的空记录，不可由本插件撤销。', 'Archive = keeps data and history and blocks new activity; restore = restores only the record and settings, never authorizations/tasks automatically; permanent delete = only empty, verifiably attributable records, and cannot be undone by this plugin.'),
      };

      const modalOnClose = () => {
        const closer = closeDialogRef.current;
        if (typeof closer === 'function') closer();
      };
      closeDialogRef.current = requestCloseDialog;

      function changeManageTab(tabId) {
        const current = dialogRef.current;
        if (!current || current.type !== 'manage') return;
        if (!manageTabs.some((tab) => tab.id === tabId)) return;
        const previous = manageTabs.some((tab) => tab.id === current.tab) ? current.tab : 'views';
        const visited = new Set(Array.isArray(current.visited) ? current.visited : []);
        visited.add(previous);
        visited.add(tabId);
        setActionError('');
        setDialog({ ...current, tab: tabId, visited: Array.from(visited) });
      }

      function onManageTabKeyDown(event, index) {
        if (!event) return;
        const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
        if (keys.indexOf(event.key) === -1) return;
        event.preventDefault();
        let next = index;
        if (event.key === 'ArrowLeft') next = (index - 1 + manageTabs.length) % manageTabs.length;
        else if (event.key === 'ArrowRight') next = (index + 1) % manageTabs.length;
        else if (event.key === 'Home') next = 0;
        else next = manageTabs.length - 1;
        const target = manageTabs[next];
        if (!target) return;
        changeManageTab(target.id);
        const list = manageTabListRef.current;
        if (list && typeof list.querySelectorAll === 'function') {
          const buttons = list.querySelectorAll('button');
          const focusTarget = buttons[next];
          if (focusTarget && typeof focusTarget.focus === 'function') { try { focusTarget.focus(); } catch (err) { /* focus is best-effort */ } }
        }
      }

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

      const renderManageMenu = () => {
        if (!dirOk || !menuOpen) return null;
        const entries = [
          { key: 'add', label: L('接入 / 新增', 'Connect / add'), icon: 'plus', tab: 'views', intent: 'add' },
          { key: 'views', label: L('管理总览', 'Manage views'), icon: 'grid', tab: 'views', intent: 'manage' },
          { key: 'lifecycle', label: L('个体管理', 'Lifecycle'), icon: 'archive', tab: 'lifecycle', intent: 'manage' },
        ];
        return h('div', { ref: menuRef, id: menuId, className: 'sh51-hero-menu', role: 'menu', 'aria-label': L('管理菜单', 'Management menu'), onKeyDown: onMenuKeyDown },
          ...entries.map((entry) => h('button', {
            key: entry.key, type: 'button', role: 'menuitem', className: 'sh51-hero-menu-item',
            onClick: () => openMenuTarget(entry.tab, entry.intent),
          },
          h(Sh51Icon, { name: entry.icon, size: 15 }),
          h('span', { className: 'sh51-hero-menu-main' }, entry.label))));
      };

      const renderPendingLine = () => {
        if (typeof onOpenWishes !== 'function' && !pending) return null;
        let detail = '';
        if (pendingModel.entry) {
          detail = `${pendingModel.entry.source ? `${pendingModel.entry.source} · ` : ''}${pendingModel.entry.title}`;
          if (pendingModel.partial) detail += L(' · 部分来源未读取', ' · some sources unread');
        } else if (pendingModel.partial) {
          detail = L(`${pendingModel.unknownSourceCount} 个来源未读取`, `${pendingModel.unknownSourceCount} source(s) unread`);
        } else if (pendingModel.total === 0) {
          detail = L('暂无待办', 'Nothing pending');
        } else if (pendingModel.total !== null && pendingModel.total > 0) {
          detail = L(`${pendingModel.total} 项，打开许愿箱查看`, `${pendingModel.total} item(s), open the wish box`);
        } else if (pendingModel.loading) {
          detail = '';
        }
        const title = pendingModel.entry ? detail : (pendingModel.stateText || detail);
        const children = [
          h(Sh51Icon, { key: 'icon', name: 'wishes', size: 14 }),
          h('span', { key: 'label', className: 'sh51-hero-pending-label' }, L('待办', 'Pending')),
          h('span', { key: 'count', className: 'sh51-hero-pending-count' + (pendingModel.tone === 'warn' ? ' sh51-hero-pending-count--warn' : ''), 'aria-label': L(`待办数量：${pendingModel.label}`, `Pending count: ${pendingModel.label}`) }, pendingModel.label),
        ];
        if (detail) {
          children.push(h('span', { key: 'sep', className: 'sh51-hero-pending-sep', 'aria-hidden': 'true' }, '·'));
          children.push(h('span', { key: 'item', className: 'sh51-hero-pending-item', title }, detail));
        }
        const aria = `${L('待办', 'Pending')} ${pendingModel.label}${detail ? ` · ${detail}` : ''}`;
        return typeof onOpenWishes === 'function'
          ? h('button', {
            type: 'button', className: 'sh51-hero-pending', onClick: openWishes,
            title: L('打开许愿箱查看待办来源与处理入口', 'Open the wish box for the pending source and handling entry'), 'aria-label': aria,
          }, ...children)
          : h('span', { className: 'sh51-hero-pending sh51-hero-pending--static', title, 'aria-label': aria }, ...children);
      };

      const renderAside = () => h('div', { className: 'sh51-hero-aside' },
        h('div', {
          className: 'sh51-hero-actiongroup', ref: menuGroupRef,
          onBlur: (event) => {
            const next = event && event.relatedTarget;
            const group = menuGroupRef.current;
            if (next && group && typeof group.contains === 'function' && !group.contains(next)) setMenuOpen(false);
          },
        },
          h('div', { className: 'sh51-hero-actions', role: 'group', 'aria-label': L('切换、绑定与管理', 'Switch, bind and manage') },
            dirOk ? h(Sh51Button, {
              size: 'sm', icon: 'user', disabled: switchBusy, onClick: openChooser,
              title: L('切换正在查看的鱼（不改对话绑定）', 'Switch the fish being viewed (does not change conversation binding)'),
            }, L('切换查看', 'Switch view')) : null,
            dirOk ? h(Sh51Button, {
              size: 'sm', icon: 'link', disabled: switchBusy, onClick: openBindings,
              title: L('绑定 / 解除绑定对话；均为原有预览或二次确认', 'Bind / unbind conversations; original preview or two-step confirmation'),
            }, L('绑定', 'Bind')) : null,
            dirOk ? h('button', {
              type: 'button', ref: menuButtonRef, className: 'sh51-btn sh51-btn--sm sh51-hero-menu-toggle',
              'aria-haspopup': 'menu', 'aria-expanded': menuOpen, 'aria-controls': menuOpen ? menuId : undefined,
              disabled: switchBusy, onClick: () => setMenuOpen((open) => !open), onKeyDown: onMenuKeyDown,
              title: L('接入 / 新增、管理总览、个体管理', 'Connect / add, manage views, individual lifecycle'),
            },
            h(Sh51Icon, { name: 'more', size: 16 }),
            L('管理', 'Manage'),
            h(Sh51Icon, { name: 'chevron-down', size: 13, className: 'sh51-hero-chevron' })) : null,
            !dirOk && typeof onRefresh === 'function' ? h(Sh51Button, {
              size: 'sm', icon: 'refresh',
              onClick: () => { try { void onRefresh(); } catch (err) { /* the root reports refresh errors */ } },
            }, L('重新读取', 'Reload')) : null,
            !dirOk && typeof onOpenModule === 'function' ? h(Sh51Button, { size: 'sm', icon: 'grid', onClick: openConsolePage }, L('打开总控台', 'Open Control centre')) : null),
          renderManageMenu()),
        renderPendingLine());

      const renderMismatch = () => {
        const iconName = bindingKind === 'different' ? 'alert' : (bindingKind === 'unbound' ? 'link' : 'info');
        const viewedTitle = viewedLabel;
        const viewedMetaText = viewedMeta;
        const conversationTitle = bindingLabel;
        const conversationMetaText = bindingMeta;
        return h('div', { className: `sh51-hero-mismatch sh51-hero-mismatch--${bindingKind}`, role: 'status', 'aria-live': 'polite' },
          h('div', { className: 'sh51-hero-mismatch-pair' },
            h('div', { className: 'sh51-hero-mismatch-side' },
              h('span', { className: 'sh51-hero-mismatch-label' }, L('正在查看的鱼', 'Fish being viewed')),
              h('span', { className: 'sh51-hero-mismatch-name', title: viewedTitle }, viewedTitle),
              h('span', { className: 'sh51-hero-mismatch-meta', title: viewedMetaText }, viewedMetaText)),
            h('span', { className: 'sh51-hero-mismatch-icon', 'aria-hidden': 'true' }, h(Sh51Icon, { name: iconName, size: 15 })),
            h('div', { className: 'sh51-hero-mismatch-side' },
              h('span', { className: 'sh51-hero-mismatch-label' }, L('当前对话绑定的鱼', 'Fish bound to this conversation')),
              h('span', { className: 'sh51-hero-mismatch-name', title: conversationTitle }, conversationTitle),
              h('span', { className: 'sh51-hero-mismatch-meta', title: conversationMetaText }, conversationMetaText))),
          h('div', { className: 'sh51-hero-mismatch-note' },
            h(Sh51Icon, { name: 'info', size: 13 }),
            h('span', null, bindingConsequence)));
      };

      const renderAvatarNode = () => {
        const hasAvatarButton = Boolean(individual);
        return hasAvatarButton
          ? h('button', {
            type: 'button', className: 'sh51-hero-avatar', disabled: switchBusy,
            'aria-label': L(`更换 ${individualName} 的头像`, `Change avatar for ${individualName}`), title: L('更换头像（真实预览与确认）', 'Change avatar (real preview & confirmation)'),
            onClick: openAvatar,
          },
          avatarModel && avatarModel.kind === 'image'
            ? h('img', { src: avatarModel.src, alt: '', draggable: false, onError: () => setAvatarBrokenKey(`${individual.individualId}|${avatarModel.src}`) })
            : h('span', { className: 'sh51-hero-avatar-glyph', 'aria-hidden': 'true' }, avatarModel ? avatarModel.text : ''),
          h('span', { className: 'sh51-hero-avatar-badge', 'aria-hidden': 'true' }, h(Sh51Icon, { name: 'camera', size: 14 })))
          : h('div', { className: 'sh51-hero-avatar sh51-hero-avatar--static', 'aria-hidden': 'true' }, h(Sh51Icon, { name: 'user', size: 30 }));
      };

      const renderIdentity = () => {
        const eyebrowBadges = [];
        if (view) eyebrowBadges.push(h(Sh51Badge, { key: 'target', tone: targetVerified ? 'ok' : 'warn', icon: targetVerified ? 'check' : 'alert' }, targetVerified ? L('目标已核实', 'Target verified') : L('目标未核实', 'Target unverified')));
        if (individual && individual.status === 'archived') eyebrowBadges.push(h(Sh51Badge, { key: 'archived', tone: 'warn' }, L('已归档', 'archived')));
        const heading = dirOk
          ? (individualName || (view ? viewName : noViewTitle))
          : L('个体目录暂不可用', 'Individual directory unavailable');
        const sublineParts = [];
        if (!dirOk) {
          sublineParts.push(L('这次读取没有返回可靠的总览目录。', 'This read returned no reliable overview directory.'));
          if (dirErrorCode) sublineParts.push(L(`原因代码：${dirErrorCode}`, `Reason code: ${dirErrorCode}`));
        } else if (view) {
          sublineParts.push(`${L('工作区', 'Workspace')}${colon}${targetWorkspace || L('未提供', 'not provided')}`);
          sublineParts.push(`${L('查看对象', 'View')}${colon}${viewRefText}`);
          if (individual) sublineParts.push(L(`本鱼绑定 ${boundCount} 个对话`, `${boundCount} conversation(s) bound to this fish`));
        } else {
          sublineParts.push(noViewReasonText);
        }
        const sublineChildren = [];
        sublineParts.forEach((part, index) => {
          if (index > 0) sublineChildren.push(h('span', { key: `dot-${index}`, className: 'sh51-hero-dot', 'aria-hidden': 'true' }));
          sublineChildren.push(h('span', { key: `part-${index}`, className: 'sh51-hero-subitem' }, part));
        });
        const warnlines = [];
        if (view && !targetVerified) {
          const reason = String(targetReason || targetReasonCode || L('原因未提供', 'no reason provided')).replace(/[。.;；]\s*$/u, '');
          warnlines.push(h('div', { key: 'target', className: 'sh51-hero-warnline', role: 'status' },
            h(Sh51Icon, { name: 'alert', size: 13 }),
            h('span', null, L(`目标未核实：${reason}；不会自动回退到另一条鱼。`, `Target unverified: ${reason}. There is no automatic fallback to another fish.`))));
        }
        if (view && !individual) {
          warnlines.push(h('div', { key: 'missing', className: 'sh51-hero-warnline', role: 'status' },
            h(Sh51Icon, { name: 'alert', size: 13 }),
            h('span', null, L('这个总览指向的个体不在当前目录中；不显示猜测的名字或头像。', 'The individual this view points to is not in the current directory; no guessed name or avatar is shown.'))));
        }
        return h('div', { className: 'sh51-hero-main' },
          h('div', { className: 'sh51-hero-eyebrow' },
            h('span', { className: 'sh51-hero-kicker' }, h('span', { className: 'sh51-hero-kicker-dot', 'aria-hidden': 'true' }), L('正在查看的鱼', 'Fish being viewed')),
            ...eyebrowBadges),
          h('div', { className: 'sh51-hero-name-row' },
            h('h2', { className: 'sh51-hero-name', id: nameId, title: heading }, heading),
            individual ? h('button', {
              type: 'button', className: 'sh51-hero-name-edit', 'aria-label': L(`修改 ${individualName} 的显示名称`, `Rename ${individualName}`),
              title: L('改名（写入真实个体显示设置）', 'Rename (writes the real individual display setting)'), disabled: switchBusy, onClick: openRename,
            }, h(Sh51Icon, { name: 'edit', size: 15 })) : null),
          h('p', { className: 'sh51-hero-subline', title: sublineParts.join(' · ') }, ...sublineChildren),
          ...warnlines,
          bindingKind === 'same'
            ? h('p', { className: 'sh51-hero-statusline', role: 'status' },
              h(Sh51Icon, { name: 'check', size: 13 }),
              h('span', null, L('当前对话：', 'Current conversation: '), h('strong', null, conversationSessionDisplay || L('未命名对话', 'Unnamed conversation')), L(' · 与正在查看的鱼一致', ' · matches the viewed fish')))
            : renderMismatch());
      };

      const renderViewTargetMeta = (targetView) => {
        const state = targetView && targetView.targetState ? targetView.targetState : {};
        if (state.valid === true) {
          const workspace = state.workspaceName || state.workspaceId || L('未知工作区', 'Unknown workspace');
          const session = state.sessionId
            ? sh51HeroSessionDisplay(sessions, state.sessionId, state.sessionLabel || '', workspace, lang)
            : L('仅工作区（未绑定会话）', 'Workspace only (no session)');
          return `${workspace} · ${session}`;
        }
        const reason = sh51HeroReasonText(state.reason || 'target-invalid', lang);
        return `${L('目标未核实', 'Target unverified')} · ${reason}`;
      };

      const renderViewList = () => {
        if (viewsCount === 0) {
          return h(Sh51Empty, { icon: 'user', title: L('还没有可切换的总览', 'No overview to switch to yet'), copy: L('还没有可切换的总览；可以接入已有个体并新增。', 'There is no overview to switch to yet; connect an existing individual and add one.') },
            h('div', { className: 'sh51-hero-emptyactions' },
              h(Sh51Button, { size: 'sm', icon: 'plus', onClick: () => openManage('views', 'add') }, L('接入 / 新增', 'Connect / add'))));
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
          h(Sh51Button, { variant: 'primary', type: 'submit', form: renameFormId, icon: 'check', disabled: !renameDirty || renameBusy || !renameTarget }, renameBusy ? L('正在保存，请稍候…', 'Saving — please wait…') : L('保存名称', 'Save name')));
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
            renameDupCount > 0 ? h(Sh51Note, { tone: 'info' }, L(`目录中已有 ${renameDupCount} 个同名个体。允许重名保存；列表与选择器会用短 ID 区分同名个体。`, `${renameDupCount} other individual(s) already use this name. Duplicates are allowed; lists and pickers distinguish them by short ID.`)) : null));
        return h(Sh51Modal, {
          open: true, title: L('修改显示名称', 'Rename individual'), subtitle: dialogLead, onClose: modalOnClose, width: 520, initialFocusRef: renameInputRef, footer,
        },
        h('div', { className: 'sh51-hero-modal sh51-stack' },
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
          h(Sh51Button, { variant: 'primary', icon: 'check', disabled: !avatarPreviewReady || avatarBusy || !avatarTarget, onClick: () => { void applyAvatar(); } }, avatarBusy ? L('正在处理，请稍候…', 'Working — please wait…') : L('确认替换头像', 'Confirm avatar')));
        return h(Sh51Modal, {
          open: true, title: L('更换头像', 'Change avatar'), subtitle: dialogLead, onClose: modalOnClose, width: 560, initialFocusRef: avatarInputRef, footer,
        },
        h('div', { className: 'sh51-hero-modal sh51-stack' },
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
        subtitle: L('只切换“正在查看的鱼”；当前对话绑定的鱼不随这里改变，也不会自动回退到另一条鱼。', 'Only the fish being viewed changes; the fish bound to the current conversation is not changed here, and there is no automatic fallback.'),
        onClose: modalOnClose, width: 760,
        footer: h(Sh51Button, { variant: 'quiet', onClick: modalOnClose, disabled: switchBusy }, L('关闭', 'Close')),
      },
      h('div', { className: 'sh51-hero-modal sh51-stack' },
        actionError ? h(Sh51Note, { tone: 'error', role: 'alert' }, actionError) : null,
        renderViewList()));

      const renderModalContext = () => h('div', { className: 'sh51-hero-ctx' },
        h('div', { className: 'sh51-hero-ctx-head' },
          h('span', { className: 'sh51-hero-kicker sh51-hero-kicker--plain' }, h('span', { className: 'sh51-hero-kicker-dot', 'aria-hidden': 'true' }), L('先核对当前对象', 'Check the current objects first')),
          h(Sh51Badge, { tone: bindingBadge.tone }, bindingBadge.text)),
        h('div', { className: 'sh51-hero-ctx-grid' },
          h('div', { className: 'sh51-hero-ctx-cell' },
            h('span', { className: 'sh51-hero-ctx-label' }, L('正在查看的鱼', 'Fish being viewed')),
            h('span', { className: 'sh51-hero-ctx-name', title: viewedLabel }, viewedLabel),
            h('span', { className: 'sh51-hero-ctx-sub', title: viewedMeta }, viewedMeta)),
          h('div', { className: 'sh51-hero-ctx-cell' },
            h('span', { className: 'sh51-hero-ctx-label' }, L('当前对话绑定的鱼', 'Fish bound to this conversation')),
            h('span', { className: 'sh51-hero-ctx-name', title: bindingLabel }, bindingLabel),
            h('span', { className: 'sh51-hero-ctx-sub', title: bindingMeta }, bindingMeta))),
        bindingKind !== 'same' && bindingConsequence
          ? h('div', { className: 'sh51-hero-ctx-note' + (bindingKind === 'unbound' ? '' : ' sh51-hero-ctx-note--warn') }, bindingConsequence)
          : null,
        h('div', { className: 'sh51-hero-ctx-note' }, L('下方每项操作的对象以该行显示的名称、工作区与短 ID 为准，不是只作用于当前查看的鱼；确认前请核对对象。', 'Each operation below targets the object named on its own row (name, workspace and short ID), not only the currently viewed fish. Check the target before confirming.')));

      // R1 summary above the reused legacy bindings panel: shows human names and
      // disambiguates duplicate sessions with a short id plus the workspace. The
      // legacy list stays below untouched, so every unbind control remains reachable.
      const renderBindingsSummary = () => {
        const activeBindings = channels.filter((channel) => channel && channel.status === 'active');
        if (activeBindings.length === 0) return null;
        let hasConflict = false;
        for (const channel of activeBindings) {
          const row = channel.sessionId ? sh51HeroSessionRow(sessions, channel.sessionId) : null;
          if (row && row.nameConflict === true && row.nameSource !== 'short-id-fallback') { hasConflict = true; break; }
        }
        return h('div', { className: 'sh51-hero-bindsummary' },
          h('p', { className: 'sh51-hero-bindsummary-title' }, L(`当前生效的对话绑定（${activeBindings.length}）`, `Active conversation bindings (${activeBindings.length})`)),
          h('ul', { className: 'sh51-hero-bindsummary-list' }, ...activeBindings.map((channel, index) => {
            const owner = individuals.find((item) => item && item.individualId === channel.individualId) || null;
            const ownerText = owner
              ? sh51IndividualName(owner, lang, individuals)
              : (channel.individualId ? `#${String(channel.individualId).slice(-6)}` : L('未指定个体', 'No individual'));
            const row = channel.sessionId ? sh51HeroSessionRow(sessions, channel.sessionId) : null;
            const workspace = channel.workspaceName || (row && row.workspaceName) || channel.workspaceId || L('未知工作区', 'Unknown workspace');
            const sessionText = channel.sessionId
              ? sh51HeroSessionShortDisplay(sessions, channel.sessionId, channel.sessionLabel || channel.sessionName || '', lang)
              : L('仅工作区（未绑定会话）', 'Workspace only (no session)');
            return h('li', { key: channel.channelId || `${channel.workspaceId || ''}|${channel.sessionId || ''}|${channel.individualId || index}`, className: 'sh51-hero-bindsummary-item' },
              h('span', { className: 'sh51-hero-bindsummary-owner' }, ownerText),
              h('span', { className: 'sh51-hero-bindsummary-sep', 'aria-hidden': 'true' }, '·'),
              h('span', { className: 'sh51-hero-bindsummary-session' }, sessionText),
              h('span', { className: 'sh51-hero-bindsummary-sep', 'aria-hidden': 'true' }, '·'),
              h('span', { className: 'sh51-hero-bindsummary-ws' }, workspace));
          })),
          hasConflict
            ? h('p', { className: 'sh51-hero-bindsummary-note' }, L('重名会话已附短 ID；完整列表与解绑操作在下方。', 'Duplicate sessions include a short ID; the full list with unbind controls is below.'))
            : null);
      };

      const renderManagePanel = (tabId) => {
        if (tabId === 'views') {
          return h('div', { className: 'sh51-hero-legacy' },
            h(ConsoleViewManager, {
              key: `views:${manageIntent}:${scopeKey || ''}`, lang, data, call,
              initialSection: manageIntent === 'add' ? 'add' : 'views', onClose: closeDialogNow, onActivateView: handleLegacyActivate,
              onRefresh, onReloadDefault: safeReloadDefault,
            }));
        }
        if (tabId === 'bindings') {
          return h('div', { className: 'sh51-hero-legacy' },
            renderBindingsSummary(),
            h(IndividualChannelSection, { key: `bindings:${scopeKey || ''}`, lang, call, data, onRefresh }));
        }
        if (tabId === 'lifecycle') {
          return h('div', { className: 'sh51-hero-legacy' },
            h(IndividualLifecycleSection, { key: `lifecycle:${scopeKey || ''}`, lang, call, data, onRefresh }));
        }
        return null;
      };

      const renderManageModal = () => {
        // R2: keep visited tab panels mounted and hide inactive ones. A legacy tab
        // can hold unsaved text, previews, choices and two-click arm state; unmounting
        // on tab switch used to discard all of it. The hidden attribute keeps
        // inactive panels out of the accessibility tree and focus order. Everything
        // is unmounted when the dialog closes, so reopening starts fresh.
        const visitedTabs = new Set(Array.isArray(dialog && dialog.visited) ? dialog.visited : []);
        visitedTabs.add(manageTab);
        return h(Sh51Modal, {
          open: true, title: L('管理与绑定', 'Management & bindings'),
          subtitle: L('先核对当前鱼与当前对话；切换页签进入总览、对话绑定或个体管理。', 'Check the current fish and conversation first; use the tabs for views, bindings or individual lifecycle.'),
          onClose: modalOnClose, width: 920,
          footer: h(Sh51Button, { variant: 'quiet', onClick: modalOnClose }, L('关闭', 'Close')),
        },
        h('div', { className: 'sh51-hero-modal sh51-stack' },
          actionError ? h(Sh51Note, { tone: 'error', role: 'alert' }, actionError) : null,
          renderModalContext(),
          h('div', { className: 'sh51-hero-tabs', role: 'tablist', 'aria-label': L('管理内容', 'Management sections'), ref: manageTabListRef },
            ...manageTabs.map((tab, index) => h('button', {
              key: tab.id, type: 'button', role: 'tab', id: `${uid}-tab-${tab.id}`,
              'aria-selected': manageTab === tab.id, 'aria-controls': `${uid}-tabpanel-${tab.id}`,
              tabIndex: manageTab === tab.id ? 0 : -1, className: 'sh51-hero-tab',
              onClick: () => changeManageTab(tab.id), onKeyDown: (event) => onManageTabKeyDown(event, index),
            }, h(Sh51Icon, { name: tab.icon, size: 15 }), tab.label))),
          h(Sh51Note, { tone: 'info', className: 'sh51-hero-tabnote' }, manageTabNotes[manageTab] || ''),
          ...manageTabs.map((tab) => {
            const active = manageTab === tab.id;
            return h('div', {
              key: tab.id, className: 'sh51-hero-tabpanel', role: 'tabpanel',
              id: `${uid}-tabpanel-${tab.id}`, 'aria-labelledby': `${uid}-tab-${tab.id}`, hidden: !active,
            }, visitedTabs.has(tab.id) ? renderManagePanel(tab.id) : null);
          })));
      };

      const renderModals = () => {
        if (!dialog) return null;
        if (dialog.type === 'rename') return renderRenameModal();
        if (dialog.type === 'avatar') return renderAvatarModal();
        if (dialog.type === 'chooser') return renderChooserModal();
        if (dialog.type === 'manage') return renderManageModal();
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
        h('div', { className: 'sh51-hero-row' }, renderAvatarNode(), renderIdentity(), renderAside())),
        renderModals());
    }
