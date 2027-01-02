    /* Soulheart 5.1.0 control centre — shared visual system. Scoped to .sh51-*. */
    const SH51_STYLE = `
.sh51-root{height:100%;overflow-y:auto;overscroll-behavior:contain;box-sizing:border-box;padding-top:var(--dsh-frame-top-clearance,0px);background:var(--dsw-alias-bg-base,#f5f7fb);color:var(--dsw-alias-label-primary,#1f2a44);font-family:inherit;-webkit-font-smoothing:antialiased;--sh51-bg:var(--dsw-alias-bg-base,#f5f7fb);--sh51-surface:var(--dsw-alias-bg-layer-1,#ffffff);--sh51-surface-2:var(--dsw-alias-bg-layer-2,#eef2f9);--sh51-overlay:var(--dsw-alias-bg-overlay,#ffffff);--sh51-border:var(--dsw-alias-border-l1,rgba(106,127,173,.18));--sh51-border-strong:var(--dsw-alias-border-l2,rgba(106,127,173,.3));--sh51-text:var(--dsw-alias-label-primary,#1f2a44);--sh51-muted:var(--dsw-alias-label-secondary,#66748f);--sh51-brand:var(--dsw-alias-brand-primary,#4c7cf3);--sh51-error:var(--dsw-alias-state-error-primary,#d14343);--sh51-idle:var(--dsw-alias-state-idle-primary,#8793a8);--sh51-ok:var(--dsw-alias-state-success-primary,#1f9d72);--sh51-warn:var(--dsw-alias-state-warn-primary,#d58a1c);--sh51-blue:#6c8ff5;--sh51-purple:#9b83ef;--sh51-radius:18px;--sh51-shadow:0 12px 34px rgba(48,72,128,.08),0 2px 8px rgba(48,72,128,.035);--sh51-shadow-strong:0 24px 70px rgba(30,48,90,.2)}
.sh51-root *,.sh51-root *::before,.sh51-root *::after{box-sizing:border-box}
.sh51-root button,.sh51-root input,.sh51-root select,.sh51-root textarea{font-family:inherit}
.sh51-portal-surface{color:var(--sh51-text);font-family:inherit;-webkit-font-smoothing:antialiased;--sh51-bg:var(--dsw-alias-bg-base,#f5f7fb);--sh51-surface:var(--dsw-alias-bg-layer-1,#ffffff);--sh51-surface-2:var(--dsw-alias-bg-layer-2,#eef2f9);--sh51-overlay:var(--dsw-alias-bg-overlay,#ffffff);--sh51-border:var(--dsw-alias-border-l1,rgba(106,127,173,.18));--sh51-border-strong:var(--dsw-alias-border-l2,rgba(106,127,173,.3));--sh51-text:var(--dsw-alias-label-primary,#1f2a44);--sh51-muted:var(--dsw-alias-label-secondary,#66748f);--sh51-brand:var(--dsw-alias-brand-primary,#4c7cf3);--sh51-error:var(--dsw-alias-state-error-primary,#d14343);--sh51-idle:var(--dsw-alias-state-idle-primary,#8793a8);--sh51-ok:var(--dsw-alias-state-success-primary,#1f9d72);--sh51-warn:var(--dsw-alias-state-warn-primary,#d58a1c);--sh51-blue:#6c8ff5;--sh51-purple:#9b83ef;--sh51-radius:18px;--sh51-shadow:0 12px 34px rgba(48,72,128,.08),0 2px 8px rgba(48,72,128,.035);--sh51-shadow-strong:0 24px 70px rgba(30,48,90,.2)}
.sh51-portal-surface *,.sh51-portal-surface *::before,.sh51-portal-surface *::after{box-sizing:border-box}
.sh51-portal-surface button,.sh51-portal-surface input,.sh51-portal-surface select,.sh51-portal-surface textarea{font-family:inherit}
.sh51-shell{min-height:100%}
.sh51-topbar{position:sticky;top:0;z-index:80;background:color-mix(in srgb,var(--sh51-bg) 88%,transparent);backdrop-filter:blur(18px);border-bottom:1px solid var(--sh51-border)}
.sh51-topbar-inner{max-width:1240px;margin:0 auto;padding:0 clamp(16px,3.2vw,36px);min-height:66px;display:flex;align-items:center;gap:18px}
.sh51-brand{display:flex;align-items:center;gap:11px;flex:none;min-width:0}
.sh51-brand-mark{flex:none;width:38px;height:38px;border-radius:12px;display:flex;align-items:center;justify-content:center;color:#fff;background:linear-gradient(145deg,#5f8cf7,#7a6bea);box-shadow:0 6px 16px rgba(82,113,223,.28)}
.sh51-brand-text{display:flex;flex-direction:column;line-height:1.1;min-width:0}
.sh51-brand-name{font-size:14px;font-weight:700;letter-spacing:.01em;white-space:nowrap}
.sh51-brand-sub{font-size:10.5px;color:var(--sh51-muted);margin-top:3px;white-space:nowrap}
.sh51-tabs{display:flex;align-items:stretch;gap:2px;min-width:0;align-self:stretch}
.sh51-tab{appearance:none;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--sh51-muted);font-size:13px;font-weight:600;line-height:1.3;padding:0 13px;cursor:pointer;display:inline-flex;align-items:center;gap:7px;white-space:nowrap;position:relative;transition:color .16s ease,background .16s ease}
.sh51-tab:hover{color:var(--sh51-text);background:color-mix(in srgb,var(--sh51-brand) 6%,transparent)}
.sh51-tab.active{color:var(--sh51-brand);border-bottom-color:var(--sh51-brand)}
.sh51-tab:focus-visible,.sh51-iconbtn:focus-visible,.sh51-btn:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-tab-badge{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:color-mix(in srgb,var(--sh51-brand) 14%,var(--sh51-surface));color:var(--sh51-brand);font-size:10.5px;font-weight:700}
.sh51-tab-badge.warn{background:color-mix(in srgb,var(--sh51-warn) 16%,var(--sh51-surface));color:var(--sh51-warn)}
.sh51-top-actions{display:flex;align-items:center;gap:6px;margin-left:auto;flex:none}
.sh51-iconbtn{appearance:none;border:1px solid transparent;border-radius:10px;background:transparent;color:var(--sh51-muted);width:34px;height:34px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none;transition:background .16s ease,color .16s ease,border-color .16s ease}
.sh51-iconbtn:hover{background:var(--sh51-surface);color:var(--sh51-text);border-color:var(--sh51-border)}
.sh51-iconbtn:disabled{opacity:.45;cursor:default}
.sh51-iconbtn.spinning svg{animation:sh51-spin 1s linear infinite}
.sh51-iconbtn.has-label{width:auto;padding:0 11px;gap:7px;font-size:12.5px;font-weight:600;border-color:var(--sh51-border);background:var(--sh51-surface);color:var(--sh51-text)}
.sh51-iconbtn[aria-current="page"]{border-color:color-mix(in srgb,var(--sh51-brand) 28%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-brand) 9%,var(--sh51-surface));color:var(--sh51-brand)}
.sh51-search-trigger{border:1px solid var(--sh51-border);background:var(--sh51-surface);border-radius:11px;height:36px;padding:0 12px;display:inline-flex;align-items:center;gap:8px;color:var(--sh51-muted);font-size:12.5px;cursor:pointer;min-width:132px;justify-content:space-between;box-shadow:0 1px 2px rgba(40,60,100,.02)}
.sh51-search-trigger:hover{color:var(--sh51-text);border-color:var(--sh51-border-strong)}
.sh51-search-trigger:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-search-trigger-main{display:inline-flex;align-items:center;gap:7px}
.sh51-kbd{display:inline-flex;align-items:center;gap:2px;border:1px solid var(--sh51-border);border-radius:6px;background:var(--sh51-surface-2);padding:1px 5px;font-size:10px;line-height:1.5;color:var(--sh51-muted);font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.sh51-version{font-size:11.5px;color:var(--sh51-muted);border:1px solid var(--sh51-border);border-radius:999px;padding:4px 9px;background:var(--sh51-surface);white-space:nowrap}
.sh51-content{max-width:1240px;margin:0 auto;padding:26px clamp(16px,3.2vw,36px) 64px}
.sh51-page{display:block}
.sh51-page-head{display:flex;align-items:flex-start;gap:16px;flex-wrap:wrap;margin-bottom:18px}
.sh51-page-head-main{min-width:0;flex:1}
.sh51-page-title{margin:0;font-size:25px;line-height:1.25;font-weight:700;letter-spacing:-.025em;color:var(--sh51-text)}
.sh51-page-title:focus,.sh51-page-title:focus-visible{outline:none}
.sh51-page-lead{margin:7px 0 0;font-size:13px;line-height:1.65;color:var(--sh51-muted);max-width:760px}
.sh51-page-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sh51-crumbs{display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin:0 0 12px;font-size:12px;color:var(--sh51-muted)}
.sh51-crumb{appearance:none;border:0;background:transparent;padding:2px 3px;color:inherit;font-size:inherit;cursor:pointer;border-radius:5px}
.sh51-crumb:hover{color:var(--sh51-brand)}
.sh51-crumb:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-crumb.current{color:var(--sh51-text);font-weight:600;cursor:default}
.sh51-crumb-sep{opacity:.55}
.sh51-section-head{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;margin:24px 0 14px}
.sh51-section-head-main{min-width:0;flex:1}
.sh51-section-title{margin:0;font-size:17px;line-height:1.35;font-weight:700;letter-spacing:-.01em}
.sh51-section-sub{margin:4px 0 0;font-size:12.5px;line-height:1.55;color:var(--sh51-muted)}
.sh51-btn{appearance:none;border:1px solid var(--sh51-border);border-radius:10px;background:var(--sh51-surface);color:var(--sh51-text);font-size:12.5px;font-weight:600;line-height:1.35;padding:8px 13px;display:inline-flex;align-items:center;justify-content:center;gap:7px;cursor:pointer;white-space:nowrap;transition:background .15s ease,border-color .15s ease,transform .15s ease,box-shadow .15s ease;text-decoration:none}
.sh51-btn:hover{background:var(--sh51-surface-2);border-color:var(--sh51-border-strong)}
.sh51-btn:active{transform:translateY(1px)}
.sh51-btn:disabled,.sh51-btn[aria-disabled="true"]{opacity:.45;cursor:not-allowed;transform:none;box-shadow:none}
.sh51-btn--primary{background:var(--sh51-brand);border-color:transparent;color:#fff;box-shadow:0 5px 14px color-mix(in srgb,var(--sh51-brand) 26%,transparent)}
.sh51-btn--primary:hover{background:color-mix(in srgb,var(--sh51-brand) 88%,#000);border-color:transparent}
.sh51-btn--ghost,.sh51-btn--quiet{background:transparent;border-color:transparent;color:var(--sh51-muted)}
.sh51-btn--ghost:hover,.sh51-btn--quiet:hover{background:var(--sh51-surface-2);border-color:transparent;color:var(--sh51-text)}
.sh51-btn--danger{color:var(--sh51-error);border-color:color-mix(in srgb,var(--sh51-error) 28%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-error) 5%,var(--sh51-surface))}
.sh51-btn--danger:hover{background:color-mix(in srgb,var(--sh51-error) 11%,var(--sh51-surface))}
.sh51-btn--sm{padding:5px 9px;font-size:11.5px;border-radius:8px;gap:5px}
.sh51-btn--lg{padding:11px 17px;font-size:13.5px;border-radius:12px}
.sh51-btn--icon{padding:7px;width:32px;height:32px}
.sh51-badge{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:3px 8px;font-size:11px;font-weight:600;line-height:1.45;background:var(--sh51-surface-2);color:var(--sh51-muted);border:1px solid transparent;white-space:nowrap}
.sh51-badge--brand{background:color-mix(in srgb,var(--sh51-brand) 12%,var(--sh51-surface));color:var(--sh51-brand)}
.sh51-badge--ok{background:color-mix(in srgb,var(--sh51-ok) 12%,var(--sh51-surface));color:var(--sh51-ok)}
.sh51-badge--warn{background:color-mix(in srgb,var(--sh51-warn) 13%,var(--sh51-surface));color:var(--sh51-warn)}
.sh51-badge--error{background:color-mix(in srgb,var(--sh51-error) 12%,var(--sh51-surface));color:var(--sh51-error)}
.sh51-badge--outline{background:transparent;border-color:var(--sh51-border);color:var(--sh51-muted)}
.sh51-card{border:1px solid var(--sh51-border);border-radius:var(--sh51-radius);background:var(--sh51-surface);padding:18px;box-shadow:0 1px 2px rgba(35,55,100,.025)}
.sh51-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sh51-row--between{justify-content:space-between}
.sh51-stack{display:flex;flex-direction:column;gap:12px}
.sh51-muted{color:var(--sh51-muted)}
.sh51-small{font-size:11.5px;line-height:1.55}
.sh51-body-copy{margin:0;font-size:12.5px;line-height:1.65;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-strong{font-weight:700;color:var(--sh51-text)}
.sh51-note{border:1px solid var(--sh51-border);border-radius:12px;background:var(--sh51-surface-2);padding:10px 12px;font-size:12px;line-height:1.6;color:var(--sh51-muted);display:flex;gap:8px;align-items:flex-start}
.sh51-note svg{flex:none;margin-top:2px}
.sh51-note--info{border-color:color-mix(in srgb,var(--sh51-brand) 22%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-brand) 6%,var(--sh51-surface))}
.sh51-note--ok{border-color:color-mix(in srgb,var(--sh51-ok) 28%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-ok) 7%,var(--sh51-surface))}
.sh51-note--warn{border-color:color-mix(in srgb,var(--sh51-warn) 30%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-warn) 7%,var(--sh51-surface))}
.sh51-note--error{border-color:color-mix(in srgb,var(--sh51-error) 35%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-error) 6%,var(--sh51-surface));color:var(--sh51-error)}
.sh51-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.sh51-label{font-size:11.5px;line-height:1.5;font-weight:600;color:var(--sh51-text)}
.sh51-help{font-size:11px;line-height:1.55;color:var(--sh51-muted)}
.sh51-input,.sh51-select,.sh51-textarea{display:block;width:100%;border:1px solid var(--sh51-border);border-radius:9px;background:var(--sh51-bg);color:var(--sh51-text);padding:8px 10px;font-size:12.5px;line-height:1.45;min-height:34px}
.sh51-input::placeholder,.sh51-textarea::placeholder{color:var(--sh51-muted);opacity:.75}
.sh51-textarea{resize:vertical;min-height:88px}
.sh51-input:focus-visible,.sh51-select:focus-visible,.sh51-textarea:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:1px;border-color:transparent}
.sh51-input:disabled,.sh51-select:disabled,.sh51-textarea:disabled{opacity:.55;cursor:not-allowed}
.sh51-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--sh51-border);border-radius:999px;background:var(--sh51-surface);padding:5px 10px;font-size:11.5px;line-height:1.35;color:var(--sh51-text);max-width:100%}
.sh51-chip button{appearance:none;border:0;background:transparent;color:var(--sh51-muted);padding:0;display:inline-flex;cursor:pointer;border-radius:50%}
.sh51-chip button:hover{color:var(--sh51-error)}
.sh51-chip button:focus-visible{outline:2px solid var(--sh51-brand)}
.sh51-empty{border:1px dashed var(--sh51-border-strong);border-radius:14px;padding:24px 18px;text-align:center;color:var(--sh51-muted);background:color-mix(in srgb,var(--sh51-surface) 65%,transparent)}
.sh51-empty-icon{margin:0 auto 9px;color:var(--sh51-muted);opacity:.65}
.sh51-empty-title{margin:0;font-size:13.5px;font-weight:600;color:var(--sh51-text)}
.sh51-empty-copy{margin:5px auto 0;font-size:12px;line-height:1.6;max-width:520px}
.sh51-spinner{display:inline-flex;align-items:center;justify-content:center;color:var(--sh51-brand)}
.sh51-spinner svg{animation:sh51-spin .9s linear infinite}
.sh51-skeleton{display:block;border-radius:9px;background:linear-gradient(90deg,var(--sh51-surface-2),color-mix(in srgb,var(--sh51-surface-2) 45%,var(--sh51-surface)),var(--sh51-surface-2));background-size:200% 100%;animation:sh51-shimmer 1.5s ease-in-out infinite}
.sh51-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px}
.sh51-divider{height:1px;background:var(--sh51-border);border:0;margin:14px 0}
.sh51-code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11.5px;line-height:1.55;overflow-wrap:anywhere}
.sh51-visually-hidden{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important}
.sh51-modal-backdrop{position:fixed;inset:0;z-index:1200;background:rgba(17,26,48,.42);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:20px}
.sh51-modal{width:min(100%,560px);max-height:min(86vh,760px);border-radius:20px;background:var(--sh51-overlay);color:var(--sh51-text);border:1px solid var(--sh51-border);box-shadow:var(--sh51-shadow-strong);display:flex;flex-direction:column;overflow:hidden}
.sh51-modal-head{display:flex;align-items:flex-start;gap:12px;padding:18px 20px 12px}
.sh51-modal-head-main{flex:1;min-width:0}
.sh51-modal-title{margin:0;font-size:16px;line-height:1.4;font-weight:700}
.sh51-modal-sub{margin:4px 0 0;font-size:12px;line-height:1.55;color:var(--sh51-muted)}
.sh51-modal-body{padding:4px 20px 16px;overflow-y:auto;font-size:12.5px;line-height:1.65}
.sh51-modal-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;padding:12px 20px 16px;border-top:1px solid var(--sh51-border);background:var(--sh51-surface)}
.sh51-toast{position:sticky;bottom:16px;z-index:90;margin:14px auto 0;max-width:560px;border:1px solid var(--sh51-border);border-radius:12px;background:var(--sh51-overlay);box-shadow:var(--sh51-shadow);padding:10px 13px;font-size:12.5px;line-height:1.5;display:flex;align-items:flex-start;gap:9px}
.sh51-toast--error{border-color:color-mix(in srgb,var(--sh51-error) 35%,var(--sh51-border));color:var(--sh51-error)}
.sh51-toast--ok{border-color:color-mix(in srgb,var(--sh51-ok) 35%,var(--sh51-border))}
.sh51-searchbackdrop{position:fixed;inset:0;z-index:1100;background:rgba(17,26,48,.32);backdrop-filter:blur(3px);display:flex;align-items:flex-start;justify-content:center;padding:min(12vh,110px) 18px 20px}
.sh51-searchbox{width:min(100%,680px);max-height:min(78vh,700px);border-radius:20px;border:1px solid var(--sh51-border);background:var(--sh51-overlay);box-shadow:var(--sh51-shadow-strong);display:flex;flex-direction:column;overflow:hidden}
.sh51-searchhead{display:flex;align-items:center;gap:10px;padding:13px 16px;border-bottom:1px solid var(--sh51-border)}
.sh51-searchhead input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--sh51-text);font-size:15px;line-height:1.4;padding:4px 0}
.sh51-searchhead input::placeholder{color:var(--sh51-muted)}
.sh51-searchresults{overflow-y:auto;padding:8px}
.sh51-search-group-title{padding:8px 9px 4px;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--sh51-muted)}
.sh51-searchresult{appearance:none;width:100%;border:0;border-radius:11px;background:transparent;color:var(--sh51-text);padding:9px 10px;display:flex;align-items:center;gap:10px;text-align:left;cursor:pointer}
.sh51-searchresult:hover,.sh51-searchresult.active{background:color-mix(in srgb,var(--sh51-brand) 9%,var(--sh51-surface))}
.sh51-searchresult:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:-2px}
.sh51-searchresult-icon{flex:none;width:30px;height:30px;border-radius:9px;background:var(--sh51-surface-2);display:flex;align-items:center;justify-content:center;color:var(--sh51-brand)}
.sh51-searchresult-main{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px}
.sh51-searchresult-title{font-size:12.5px;font-weight:600;line-height:1.4;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.sh51-searchresult-sub{font-size:11.5px;color:var(--sh51-muted);line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sh51-searchfoot{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:9px 15px;border-top:1px solid var(--sh51-border);font-size:10.5px;color:var(--sh51-muted);background:var(--sh51-surface)}
.sh51-banner{display:flex;align-items:flex-start;gap:10px;border-radius:13px;padding:10px 12px;border:1px solid var(--sh51-border);background:var(--sh51-surface);font-size:12px;line-height:1.55}
.sh51-banner--error{border-color:color-mix(in srgb,var(--sh51-error) 35%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-error) 5%,var(--sh51-surface))}
.sh51-banner--warn{border-color:color-mix(in srgb,var(--sh51-warn) 35%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-warn) 6%,var(--sh51-surface))}
.sh51-banner-main{flex:1;min-width:0}
.sh51-legacy-panel{margin-top:6px}
.sh51-root.sh51-mode-simple .soulheart-advanced-only{display:none}
.sh51-root.sh51-mode-pro .soulheart-advanced-only{display:block}
.sh51-settings-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:12px}
.sh51-setting-tile{appearance:none;width:100%;text-align:left;border:1px solid var(--sh51-border);border-radius:14px;background:var(--sh51-surface);padding:15px;display:flex;flex-direction:column;gap:7px;cursor:pointer;color:var(--sh51-text);transition:transform .15s ease,box-shadow .15s ease,border-color .15s ease}
.sh51-setting-tile:hover{transform:translateY(-1px);border-color:color-mix(in srgb,var(--sh51-brand) 32%,var(--sh51-border));box-shadow:var(--sh51-shadow)}
.sh51-setting-tile:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-setting-icon{width:32px;height:32px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--sh51-brand) 10%,var(--sh51-surface));color:var(--sh51-brand)}
.sh51-setting-name{font-size:13px;font-weight:700}
.sh51-setting-copy{font-size:11.5px;line-height:1.55;color:var(--sh51-muted)}
.sh51-group-block{margin-top:20px}
.sh51-group-title{display:flex;align-items:center;gap:8px;margin:0 0 9px;font-size:12.5px;font-weight:700;color:var(--sh51-text)}
.sh51-group-count{font-size:10.5px;color:var(--sh51-muted);font-weight:500}
.sh51-function-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:8px}
.sh51-function-row{appearance:none;border:1px solid var(--sh51-border);border-radius:11px;background:var(--sh51-surface);padding:10px 11px;text-align:left;color:var(--sh51-text);cursor:pointer;display:flex;align-items:center;gap:9px}
.sh51-function-row:hover{border-color:color-mix(in srgb,var(--sh51-brand) 30%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-brand) 4%,var(--sh51-surface))}
.sh51-function-row:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-function-main{min-width:0;flex:1}
.sh51-function-name{font-size:12px;font-weight:600;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.sh51-function-summary{font-size:10.5px;line-height:1.45;color:var(--sh51-muted);margin-top:2px;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}
.sh51-function-letter{flex:none;width:26px;height:26px;border-radius:8px;background:var(--sh51-surface-2);display:flex;align-items:center;justify-content:center;font-size:10.5px;font-weight:700;color:var(--sh51-brand)}
@keyframes sh51-spin{to{transform:rotate(360deg)}}
@keyframes sh51-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
@media (max-width:1120px){.sh51-search-trigger{min-width:0}.sh51-search-trigger .sh51-search-trigger-label{display:none}.sh51-brand-sub{display:none}.sh51-tab{padding:0 10px}.sh51-top-action-label{display:none}.sh51-version{display:none}}
@media (max-width:880px){.sh51-topbar-inner{flex-wrap:wrap;gap:8px 10px;padding-top:8px;min-height:0}.sh51-brand{order:1}.sh51-top-actions{order:2}.sh51-tabs{order:3;flex-basis:100%;overflow-x:auto;scrollbar-width:none;height:40px;margin:0 -4px;align-self:auto}.sh51-tabs::-webkit-scrollbar{display:none}.sh51-tab{padding:0 11px}.sh51-content{padding-top:20px}}
@media (max-width:560px){.sh51-topbar-inner{padding-left:14px;padding-right:14px}.sh51-content{padding-left:14px;padding-right:14px;padding-bottom:44px}.sh51-page-title{font-size:22px}.sh51-brand-mark{width:34px;height:34px;border-radius:11px}.sh51-brand-name{font-size:13px}.sh51-iconbtn.has-label{display:none}.sh51-version{display:none}.sh51-search-trigger{width:36px;min-width:36px;padding:0;justify-content:center}.sh51-search-trigger .sh51-kbd{display:none}.sh51-modal-foot{flex-direction:column-reverse;align-items:stretch}.sh51-modal-foot .sh51-btn{width:100%}.sh51-searchbackdrop{padding:8vh 10px 12px}}
@media (prefers-reduced-motion:reduce){.sh51-root *,.sh51-root *::before,.sh51-root *::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}}
`;
    const SH51_ICONS = {
      logo: [['path', { d: 'M3 8.5c2.2 0 3.5-1.4 5.4-1.4S11.3 8.5 13.5 8.5s3.5-1.4 5.4-1.4S21.8 8.5 23 8.5' }], ['path', { d: 'M3 13.5c2.2 0 3.5-1.4 5.4-1.4s2.9 1.4 5.1 1.4 3.5-1.4 5.4-1.4 2.9 1.4 4.1 1.4' }], ['path', { d: 'M3 18.5c2.2 0 3.5-1.4 5.4-1.4s2.9 1.4 5.1 1.4 3.5-1.4 5.4-1.4 2.9 1.4 4.1 1.4' }]],
      home: [['path', { d: 'M3.5 10.5 12 3.5l8.5 7' }], ['path', { d: 'M5.5 9.5v10h13v-10' }], ['path', { d: 'M9.5 19.5v-5.5h5v5.5' }]],
      quiet: [['path', { d: 'M19.6 14.4A8.2 8.2 0 0 1 9.2 4.2 8.4 8.4 0 1 0 19.6 14.4Z' }]],
      wishes: [['path', { d: 'M4 5.5h16v12.5H8.5L4 21V5.5Z' }], ['path', { d: 'm8.5 11 2.2 2.2 4.8-4.8' }]],
      search: [['circle', { cx: 10.8, cy: 10.8, r: 6.8 }], ['path', { d: 'm16 16 4.5 4.5' }]],
      settings: [['circle', { cx: 12, cy: 12, r: 3.2 }], ['path', { d: 'M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7' }]],
      all: [['rect', { x: 3.5, y: 3.5, width: 7, height: 7, rx: 2 }], ['rect', { x: 13.5, y: 3.5, width: 7, height: 7, rx: 2 }], ['rect', { x: 3.5, y: 13.5, width: 7, height: 7, rx: 2 }], ['rect', { x: 13.5, y: 13.5, width: 7, height: 7, rx: 2 }]],
      grid: [['rect', { x: 3.5, y: 3.5, width: 7, height: 7, rx: 2 }], ['rect', { x: 13.5, y: 3.5, width: 7, height: 7, rx: 2 }], ['rect', { x: 3.5, y: 13.5, width: 7, height: 7, rx: 2 }], ['rect', { x: 13.5, y: 13.5, width: 7, height: 7, rx: 2 }]],
      refresh: [['path', { d: 'M20 7v5h-5' }], ['path', { d: 'M19.2 12A7.5 7.5 0 1 0 17 17.2' }]],
      'chevron-right': [['path', { d: 'm9 5 7 7-7 7' }]],
      'chevron-left': [['path', { d: 'm15 5-7 7 7 7' }]],
      'chevron-down': [['path', { d: 'm5 9 7 7 7-7' }]],
      'arrow-left': [['path', { d: 'M20 12H4' }], ['path', { d: 'm10 6-6 6 6 6' }]],
      close: [['path', { d: 'm6 6 12 12M18 6 6 18' }]],
      check: [['path', { d: 'm4.5 12.5 4.7 4.7L19.5 6.8' }]],
      alert: [['path', { d: 'M12 3.5 21 19.5H3L12 3.5Z' }], ['path', { d: 'M12 9v4.5M12 16.7v.4' }]],
      info: [['circle', { cx: 12, cy: 12, r: 8.8 }], ['path', { d: 'M12 11v5.5M12 7.5v.4' }]],
      shield: [['path', { d: 'M12 3 20 6v5.5c0 4.6-3 7.8-8 9.5-5-1.7-8-4.9-8-9.5V6l8-3Z' }], ['path', { d: 'm8.5 12 2.4 2.4 4.6-4.8' }]],
      plus: [['path', { d: 'M12 5v14M5 12h14' }]],
      user: [['circle', { cx: 12, cy: 8, r: 3.6 }], ['path', { d: 'M5 20c.6-4 3.2-6 7-6s6.4 2 7 6' }]],
      link: [['path', { d: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1.4 1.4' }], ['path', { d: 'M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1.4-1.4' }]],
      edit: [['path', { d: 'm4 20 4.2-1 10.5-10.5a2.1 2.1 0 0 0-3-3L5.2 16 4 20Z' }], ['path', { d: 'm14.5 6.5 3 3' }]],
      camera: [['path', { d: 'M4 8h3l1.4-2h7.2L17 8h3v11H4V8Z' }], ['circle', { cx: 12, cy: 13, r: 3.2 }]],
      trash: [['path', { d: 'M4 7h16M9 7V4.5h6V7M6.5 7l.8 13h9.4l.8-13' }], ['path', { d: 'M10 11v5M14 11v5' }]],
      archive: [['rect', { x: 3.5, y: 4, width: 17, height: 5, rx: 1.5 }], ['path', { d: 'M5 9v10h14V9M9.5 13h5' }]],
      moon: [['path', { d: 'M19.6 14.4A8.2 8.2 0 0 1 9.2 4.2 8.4 8.4 0 1 0 19.6 14.4Z' }]],
      sun: [['circle', { cx: 12, cy: 12, r: 4 }], ['path', { d: 'M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6' }]],
      heart: [['path', { d: 'M12 20s-7.5-4.5-7.5-9.4A4.1 4.1 0 0 1 12 8a4.1 4.1 0 0 1 7.5 2.6C19.5 15.5 12 20 12 20Z' }]],
      activity: [['path', { d: 'M2.5 12h4l2.2-5.5 4.1 11 2.7-7 1.7 3.5h4.3' }]],
      smile: [['circle', { cx: 12, cy: 12, r: 8.7 }], ['path', { d: 'M8 14.3c1 1.5 2.3 2.3 4 2.3s3-.8 4-2.3M8.7 9.3h.4M14.9 9.3h.4' }]],
      calendar: [['rect', { x: 3.8, y: 5.2, width: 16.4, height: 15, rx: 3 }], ['path', { d: 'M8 3v4M16 3v4M3.8 10.2h16.4' }]],
      book: [['path', { d: 'M4 5.5c3-1 5.7-.8 8 1v13c-2.3-1.8-5-2-8-1v-13Z' }], ['path', { d: 'M20 5.5c-3-1-5.7-.8-8 1v13c2.3-1.8 5-2 8-1v-13Z' }]],
      memory: [['path', { d: 'M9.5 5.2A3.2 3.2 0 0 0 6.3 8a3 3 0 0 0-2 5.3 3.1 3.1 0 0 0 2.2 5 3.2 3.2 0 0 0 5.8-1.1V6.8a3.1 3.1 0 0 0-2.8-1.6Z' }], ['path', { d: 'M14.5 5.2A3.2 3.2 0 0 1 17.7 8a3 3 0 0 1 2 5.3 3.1 3.1 0 0 1-2.2 5 3.2 3.2 0 0 1-5.8-1.1V6.8a3.1 3.1 0 0 1 2.8-1.6Z' }], ['path', { d: 'M7.5 10.5c1-.5 2-.3 2.5.3M14 10.8c.5-.6 1.5-.8 2.5-.3' }]],
      knowledge: [['path', { d: 'M5 4.5h11.5a2.5 2.5 0 0 1 2.5 2.5v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z' }], ['path', { d: 'M5 17a2.5 2.5 0 0 1 2.5-2.5H19M9 8.5h5.5M9 12h3.5' }]],
      sprout: [['path', { d: 'M12 21v-8.5' }], ['path', { d: 'M12 12.5C12 8 8.8 5.2 4.5 5.2c0 4.3 2.8 7.3 7.5 7.3Z' }], ['path', { d: 'M12 10c0-3.3 2.3-5.5 6.5-5.5 0 3.5-2.3 5.5-6.5 5.5Z' }]],
      persona: [['path', { d: 'M12 3.2c4.5 0 7.5 3.2 7.5 7.8 0 5.1-3.3 9.8-7.5 9.8s-7.5-4.7-7.5-9.8c0-4.6 3-7.8 7.5-7.8Z' }], ['path', { d: 'M8.5 11h.5M15 11h.5M8.7 15.2c2 1.2 4.6 1.2 6.6 0' }]],
      chat: [['path', { d: 'M4 5h16v11H9l-5 4V5Z' }], ['path', { d: 'M8 9h8M8 12h5' }]],
      coffee: [['path', { d: 'M4.5 9h12v6a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9Z' }], ['path', { d: 'M16.5 10H19a2.3 2.3 0 0 1 0 4.6h-2.5M7 3.5v2M11 3.5v2' }]],
      more: [['circle', { cx: 5.5, cy: 12, r: 1 }], ['circle', { cx: 12, cy: 12, r: 1 }], ['circle', { cx: 18.5, cy: 12, r: 1 }]],
      external: [['path', { d: 'M14 4h6v6M20 4l-9 9' }], ['path', { d: 'M18 14v5H5V6h5' }]],
      filter: [['path', { d: 'M4 5h16l-6 7v6l-4 2v-8L4 5Z' }]],
      page: [['path', { d: 'M6 3.5h8l4 4v13H6v-17Z' }], ['path', { d: 'M14 3.5v4h4M9 12h6M9 15.5h4' }]],
      clock: [['circle', { cx: 12, cy: 12, r: 8.8 }], ['path', { d: 'M12 7v5.2l3.3 2' }]],
      lock: [['rect', { x: 5, y: 10, width: 14, height: 10, rx: 3 }], ['path', { d: 'M8 10V7.5a4 4 0 0 1 8 0V10' }]],
      download: [['path', { d: 'M12 3.5v11M7.5 10 12 14.5 16.5 10M4 19.5h16' }]],
      upload: [['path', { d: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M4 19.5h16' }]],
      life: [['path', { d: 'M12 20.5V9' }], ['path', { d: 'M12 13c-4.5.1-7-2.6-7-7 4.7-.1 7 2.6 7 7ZM12 10.5c.1-3.7 2.5-5.8 6.5-5.8.1 3.7-2.4 5.8-6.5 5.8Z' }]],
    };
    function Sh51Icon({ name, size = 18, strokeWidth = 1.7, className = '', ...rest }) {
      const shapes = SH51_ICONS[name] || SH51_ICONS.info;
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
        strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
        className: `sh51-icon ${className}`.trim(), ...rest,
      }, ...shapes.map((shape, index) => h(shape[0], { key: index, ...shape[1] })));
    }
    function Sh51Spinner({ label = '', size = 18 }) {
      return h('span', { className: 'sh51-spinner', role: 'status', 'aria-live': 'polite', 'aria-label': label || undefined },
        h(Sh51Icon, { name: 'refresh', size }), label ? h('span', { className: 'sh51-visually-hidden' }, label) : null);
    }
    function Sh51Button({ children, variant = 'secondary', size = 'md', icon = null, iconOnly = false, className = '', type = 'button', ...rest }) {
      const classes = ['sh51-btn', variant && variant !== 'secondary' ? `sh51-btn--${variant}` : '', size && size !== 'md' ? `sh51-btn--${size}` : '', iconOnly ? 'sh51-btn--icon' : '', className].filter(Boolean).join(' ');
      return h('button', { type, className: classes, ...rest },
        icon ? h(Sh51Icon, { name: icon, size: size === 'sm' ? 14 : 16 }) : null, children);
    }
    function Sh51Badge({ tone = 'neutral', icon = null, children, className = '', ...rest }) {
      return h('span', { className: `sh51-badge ${tone && tone !== 'neutral' ? `sh51-badge--${tone}` : ''} ${className}`.trim(), ...rest },
        icon ? h(Sh51Icon, { name: icon, size: 12 }) : null, children);
    }
    function Sh51Card({ as = 'section', className = '', children, ...rest }) {
      return h(as, { className: `sh51-card ${className}`.trim(), ...rest }, children);
    }
    function Sh51Empty({ icon = 'info', title = '', copy = '', children }) {
      return h('div', { className: 'sh51-empty', role: 'status' },
        h('div', { className: 'sh51-empty-icon' }, h(Sh51Icon, { name: icon, size: 28 })),
        title ? h('p', { className: 'sh51-empty-title' }, title) : null,
        copy ? h('p', { className: 'sh51-empty-copy' }, copy) : null, children || null);
    }
    function Sh51SectionHead({ title, sub = null, id = null, children }) {
      return h('div', { className: 'sh51-section-head' },
        h('div', { className: 'sh51-section-head-main' },
          h('h2', { className: 'sh51-section-title', id: id || undefined }, title),
          sub ? h('p', { className: 'sh51-section-sub' }, sub) : null),
        children ? h('div', { className: 'sh51-row' }, children) : null);
    }
    function Sh51Note({ tone = 'neutral', icon = null, children, className = '', role = undefined }) {
      return h('div', { className: `sh51-note ${tone && tone !== 'neutral' ? `sh51-note--${tone}` : ''} ${className}`.trim(), role },
        h(Sh51Icon, { name: icon || (tone === 'error' || tone === 'warn' ? 'alert' : 'info'), size: 15 }),
        h('div', { style: { minWidth: 0, flex: 1 } }, children));
    }
    /*
     * R1 portal bridge. DSH passes `useDocumentPortal` as a standard Slot prop;
     * the root stores the hook for the current mounted app. Overlays use this
     * helper so they render into the application document body when available
     * (avoiding card transforms / container containment), and fall back to the
     * local fixed overlay in component tests or hosts without the hook.
     */
    let SH51_PORTAL_HOOK = null;
    function Sh51PortalMount({ children }) {
      const usePortal = SH51_PORTAL_HOOK;
      const Portal = typeof usePortal === 'function' ? usePortal() : null;
      return Portal ? h(Portal, null, h('div', { className: 'sh51-portal-surface' }, children)) : (children || null);
    }

    function Sh51Modal({ open, title, subtitle = '', onClose = null, children, footer = null, width = 560, initialFocusRef = null }) {
      const titleId = React.useId();
      const panelRef = React.useRef(null);
      const restoreRef = React.useRef(null);
      React.useEffect(() => {
        if (!open) return undefined;
        restoreRef.current = typeof document !== 'undefined' ? document.activeElement : null;
        const timer = setTimeout(() => {
          const focusTarget = initialFocusRef?.current || panelRef.current;
          if (focusTarget && typeof focusTarget.focus === 'function') focusTarget.focus();
        }, 0);
        function onKeyDown(event) {
          if (event.key === 'Escape') {
            event.preventDefault();
            if (typeof onClose === 'function') onClose();
            return;
          }
          if (event.key !== 'Tab' || !panelRef.current) return;
          const nodes = [...panelRef.current.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
            .filter((node) => node.getAttribute('aria-hidden') !== 'true' && node.getClientRects().length > 0);
          if (nodes.length === 0) { event.preventDefault(); panelRef.current.focus(); return; }
          const first = nodes[0]; const last = nodes[nodes.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
        if (typeof document !== 'undefined') document.addEventListener('keydown', onKeyDown, true);
        return () => {
          clearTimeout(timer);
          if (typeof document !== 'undefined') document.removeEventListener('keydown', onKeyDown, true);
          const restore = restoreRef.current;
          if (restore && typeof restore.focus === 'function' && document.contains(restore)) { try { restore.focus(); } catch { /* focus restoration is best-effort */ } }
        };
      }, [open]);
      if (!open) return null;
      return h(Sh51PortalMount, null, h('div', {
        className: 'sh51-modal-backdrop', onMouseDown: (event) => { if (event.target === event.currentTarget && typeof onClose === 'function') onClose(); },
      }, h('div', {
        className: 'sh51-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabIndex: -1,
        ref: panelRef, style: { width: `min(100%, ${width}px)` },
      },
      h('div', { className: 'sh51-modal-head' },
        h('div', { className: 'sh51-modal-head-main' },
          h('h2', { className: 'sh51-modal-title', id: titleId }, title),
          subtitle ? h('p', { className: 'sh51-modal-sub' }, subtitle) : null),
        typeof onClose === 'function' ? h('button', { type: 'button', className: 'sh51-iconbtn', 'aria-label': '关闭 / Close', onClick: onClose }, h(Sh51Icon, { name: 'close', size: 17 })) : null),
      h('div', { className: 'sh51-modal-body' }, children),
      footer ? h('div', { className: 'sh51-modal-foot' }, footer) : null)));
    }
