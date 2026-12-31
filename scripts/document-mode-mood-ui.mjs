export const MOOD_HTML = String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Soulheart · C 心情</title>
<style>
:root{color-scheme:light;--ink:#18232e;--muted:#596674;--line:#d6dee7;--bg:#f5f7fa;--card:#fff;--brand:#315eac;--soft:#e8efff;--err:#9b2c2c;--errbg:#fff0f0;--ok:#1e6b4b;--okbg:#e9f6ee}
*{box-sizing:border-box}body{margin:0;font:15px/1.55 system-ui,"Segoe UI","Microsoft YaHei",sans-serif;color:var(--ink);background:var(--bg)}header{background:#172c4f;color:#fff;padding:24px 0}header h1{margin:4px 0 6px;font-size:26px}header p{margin:0;color:#d8e3f6;max-width:75ch}.wrap{max-width:940px;margin:0 auto;padding:0 20px}main{padding:22px 0 46px;display:grid;gap:16px}.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px;box-shadow:0 2px 8px rgba(27,45,70,.04)}.card h2{margin:0 0 6px;font-size:19px}.card h3{margin:14px 0 6px;font-size:16px}.muted{color:var(--muted)}.small{font-size:13px}.mono{font-family:ui-monospace,Consolas,monospace;overflow-wrap:anywhere}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.between{justify-content:space-between}.grow{flex:1;min-width:220px}button{font:inherit;border-radius:9px;border:1px solid var(--line);padding:7px 12px;cursor:pointer;background:#fff;color:var(--ink)}button.primary{background:var(--brand);border-color:var(--brand);color:#fff}button.quiet{background:transparent;color:var(--muted)}button:disabled{opacity:.5;cursor:default}input[type=text],textarea{width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit;color:var(--ink);background:#fff}textarea{min-height:70px;resize:vertical}label{display:block;margin-top:10px;font-size:12.5px;font-weight:600}.grid{display:grid;gap:14px;grid-template-columns:1fr 1fr}@media(max-width:690px){.grid{grid-template-columns:1fr}}.hint{font-size:12.5px;color:var(--muted);margin:6px 0 0}.item{border:1px solid var(--line);border-radius:10px;padding:12px;margin-top:10px}.item .words{white-space:pre-wrap;overflow-wrap:anywhere;font-weight:600}.item .meta{font-size:12.5px;color:var(--muted);margin-top:4px}.notice{border:1px solid #b8cdfa;background:var(--soft);border-radius:10px;padding:10px 12px}.notice.error{border-color:#e8b1b1;background:var(--errbg);color:var(--err)}.notice.ok{border-color:#b7dec8;background:var(--okbg);color:var(--ok)}.hidden{display:none!important}.previewBox{border:1px solid #b8cdfa;border-radius:11px;padding:14px;background:#f8fbff;margin-top:14px}.warning{color:var(--err);font-weight:600}.secondary{font-size:12.5px;color:var(--muted)}a.linkButton{display:inline-flex;align-items:center;text-decoration:none;border-radius:9px;border:1px solid var(--line);padding:7px 12px;background:#fff;color:var(--ink)}ul.eventList{list-style:none;padding:0;margin:8px 0 0}ul.eventList li{border-top:1px solid var(--line);padding:8px 0}.pill{display:inline-block;border-radius:99px;padding:2px 9px;font-size:12px;background:#eef2f7}.pill.on{background:var(--okbg);color:var(--ok)}footer{font-size:12.5px;color:var(--muted);padding:0 0 30px}
</style>
</head>
<body>
<header><div class="wrap"><div class="small">SOULHEART · LOCAL TOOLS · C</div><h1>C 心情与变化</h1><p>用户自述账本在工作区内共享；Agent 自身心情按鱼归属，Document Mode 只管理用户账本，不读取、不写入旧的工作区级 Agent 账本。默认只访问当前数据文件所在的工作区；写入只在预览后确认。</p></div></header>
<main class="wrap">
  <div class="row"><a class="linkButton" href=".">返回本地数据面板</a><button id="refreshBtn" type="button">重新读取</button></div>
  <div id="notice" class="notice hidden" role="status" aria-live="polite"></div>
  <section class="card"><div class="row between"><h2>绑定工作区</h2><span id="workspacePill" class="pill">读取中</span></div><div id="workspaceLine" class="mono small muted"></div><p class="hint">账本位于 DSH 数据目录的 c-mood/&lt;workspace-key&gt;/；切换数据文件会按新文件目录绑定工作区。本版默认禁止跨工作区访问。</p></section>
  <section class="card"><h2>用户自述</h2><p class="hint">只记录你明确提供的原话；开始/更正/撤销/删除。观察与推断预留但不自动生成。旧 rhythm.json.mood 在返回的本地数据面板中标注，不属于这里的记录。</p><div id="userList"></div></section>
  <section class="card" id="userFormCard"><h3 id="userFormTitle">添加自述</h3><div class="grid"><div><label for="u-date">发生日期（YYYY-MM-DD）</label><input id="u-date" type="text" spellcheck="false"></div><div><label for="u-time">发生时刻（HH:mm，可留空）</label><input id="u-time" type="text" spellcheck="false"></div><div><label for="u-zone">时区（IANA）</label><input id="u-zone" type="text" spellcheck="false"></div><div></div><div style="grid-column:1/-1"><label for="u-text">原话</label><textarea id="u-text"></textarea></div><div style="grid-column:1/-1"><label for="u-reason">用户明确说过的原因（可留空）</label><input id="u-reason" type="text"></div></div><div class="row" style="margin-top:12px"><button id="userPreviewBtn" class="primary" type="button">预览新增</button><button id="editCancelBtn" class="quiet hidden" type="button">取消编辑</button></div></section>
  <section class="card" id="agentCard"><h2>Agent 自身模拟状态</h2><p class="hint">Agent 自身心情按鱼归属，由 DSH 的 C 面板在具体对话中管理。Document Mode 不读取、不写入旧的工作区级 Agent 账本。</p><div id="agentMeta"></div><div id="agentState"></div><div class="row" id="agentControls"></div><div id="agentSettingsBlock"><h3>客制化基线 / 强度 / 半衰期</h3><div class="grid"><div><label for="a-valence">愉悦度（0–100）</label><input id="a-valence" type="text"></div><div><label for="a-energy">能量（0–100）</label><input id="a-energy" type="text"></div><div><label for="a-tension">紧绷度（0–100）</label><input id="a-tension" type="text"></div><div><label for="a-impact">影响强度（0–3）</label><input id="a-impact" type="text"></div><div><label for="a-half">恢复半衰期（分钟）</label><input id="a-half" type="text"></div></div><div class="row" style="margin-top:12px"><button id="settingsPreviewBtn" class="primary" type="button">预览设置</button></div><p class="hint">Agent 事件只能由已启用的 Agent 工具记录；这里可查看、撤回或恢复事件。</p><div id="agentEvents"></div></div></section>
  <div id="previewBox" class="previewBox hidden" aria-live="polite"><div id="previewLabel" class="small"></div><p id="previewSummary"></p><p id="previewWarning" class="warning hidden"></p><div class="row"><button id="applyBtn" class="primary" type="button">确认应用</button><button id="cancelPreviewBtn" class="quiet" type="button">取消预览</button></div></div>
  <section class="card"><h2>自动备份与导出</h2><p class="hint">写入前自动保留同一目录的旧账本。备份和已导出的副本可能仍包含已彻底删除的旧记录；它们是独立的副本，不是权威账本。</p><div id="backups"></div><p class="small"><a id="userExport" class="linkButton" href="api/mood/export?subject=user" download="soulheart-c-user-mood.json">导出用户账本</a> <a id="agentExport" class="linkButton" href="api/mood/export?subject=agent" download="soulheart-c-agent-state.json">导出 Agent 账本</a></p></section>
  <footer>本机运行 · 仅监听 127.0.0.1 · 每次启动随机访问地址。关闭终端窗口即停止服务。</footer>
</main>
<script>
(function(){
  'use strict';
  var $ = function(id){ return document.getElementById(id); };
  var mood = null, preview = null, editingId = '', busy = false;
  function esc(value){ return String(value == null ? '' : value).replace(/[&<>"']/g, function(c){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
  function showNotice(text, tone){ var el = $('notice'); if(!text){ el.className = 'notice hidden'; el.textContent = ''; return; } el.className = 'notice ' + (tone || ''); el.textContent = text; el.scrollIntoView({ block: 'nearest' }); }
  function failText(e){ return (e && e.message) ? e.message : '操作失败'; }
  async function call(route, data){
    var options = data === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
    var response;
    try { response = await fetch(route, options); } catch(_) { throw new Error('本地服务不可用。请保持运行窗口开启。'); }
    var obj = null; try { obj = await response.json(); } catch(_) {}
    if(!response.ok || !obj) throw new Error((obj && obj.message) || ('请求失败（' + response.status + '）'));
    if(obj.ok === false) throw new Error(obj.code || '操作失败');
    return obj;
  }
  function todayLocal(){ var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); }
  function defaultZone(){ try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch(_) { return 'UTC'; } }
  function dims(s){ return '愉悦度 ' + s.valence + ' · 能量 ' + s.energy + ' · 紧绷度 ' + s.tension; }
  function fillFieldsFromRecord(record){ editingId=record.id; $('u-date').value=record.occurred_date; $('u-time').value=record.occurred_time||''; $('u-zone').value=record.time_zone; $('u-text').value=record.text; $('u-reason').value=record.reason||''; $('userFormTitle').textContent='更正自述'; $('userPreviewBtn').textContent='预览更正'; $('editCancelBtn').classList.remove('hidden'); }
  function clearEditing(){ editingId=''; $('userFormTitle').textContent='添加自述'; $('userPreviewBtn').textContent='预览新增'; $('editCancelBtn').classList.add('hidden'); }
  function syncAgentSettings(){
    if(!mood || !mood.agent || !mood.agent.settings) return;
    var s = mood.agent.settings;
    $('a-valence').value = s.baseline.valence; $('a-energy').value = s.baseline.energy; $('a-tension').value = s.baseline.tension; $('a-impact').value = s.impactScale; $('a-half').value = s.halfLifeMinutes;
  }
  function setBusy(next){ busy=next; var buttons=document.querySelectorAll('button'); for(var i=0;i<buttons.length;i++) buttons[i].disabled=next; }
  async function load(quiet){
    mood = await call('api/mood');
    if(mood.agent && mood.agent.settings) syncAgentSettings();
    if(!$('u-date').value) $('u-date').value=todayLocal();
    if(!$('u-zone').value) $('u-zone').value=defaultZone();
    draw();
    if(!quiet) showNotice('');
  }
  async function doPreview(action, input){
    if(busy) return; setBusy(true);
    try { preview = await call('api/mood/preview', { action: action, input: input || {} }); drawPreview(); showNotice('预览已生成；还没有写入。请检查后再确认。',''); }
    catch(e){ showNotice(failText(e),'error'); }
    finally { setBusy(false); }
  }
  function drawPreview(){
    var box=$('previewBox');
    if(!preview){ box.classList.add('hidden'); return; }
    $('previewLabel').textContent='待确认的变更 · ' + preview.plan.action;
    $('previewSummary').textContent=preview.plan.summary || '';
    $('previewWarning').classList.toggle('hidden', !preview.plan.requiresHardDelete);
    $('applyBtn').textContent = preview.plan.requiresHardDelete ? '确认永久删除（不可撤销）' : '确认应用';
    box.classList.remove('hidden');
  }
  function draw(){
    if(!mood) return;
    $('workspaceLine').textContent = mood.workspace.root + ' · ' + mood.workspace.title;
    $('workspacePill').textContent = '账本绑定';
    var user=mood.user, agent=mood.agent;
    $('userList').innerHTML = user.records.length ? user.records.map(function(r){
      var meta = esc(r.occurred_date) + (r.occurred_time ? ' ' + esc(r.occurred_time) : '') + ' · ' + esc(r.time_zone) + ' · 修订 ' + r.revision + ' · 录入 ' + esc(r.recorded_at) + ' · 来源 ' + esc(r.source && r.source.kind) + '/' + esc(r.source && r.source.channel);
      var buttons = '';
      if(r.status === 'active') buttons += '<button type="button" data-act="edit" data-id="'+esc(r.id)+'">更正</button> ';
      if(r.revision > 1) buttons += '<button type="button" data-act="user-undo" data-id="'+esc(r.id)+'" data-rev="'+r.revision+'">撤销上次更改</button> ';
      if(r.status === 'active') buttons += '<button type="button" data-act="user-delete" data-id="'+esc(r.id)+'" data-rev="'+r.revision+'">删除（可撤销）</button> ';
      buttons += '<button type="button" data-act="user-purge" data-id="'+esc(r.id)+'" data-rev="'+r.revision+'">永久删除…</button>';
      return '<div class="item" data-record="'+esc(r.id)+'"><div class="words">'+esc(r.text)+'</div><div class="meta">'+meta+(r.reason ? ' · 原因：'+esc(r.reason) : '')+(r.status === 'deleted' ? ' · 已删除（可撤销）' : '')+'</div><div class="row" style="margin-top:8px">'+buttons+'</div></div>';
    }).join('') : '<p class="muted small">还没有用户自述记录。</p>';
    var agentManaged = Boolean(agent && agent.settings && agent.derived && Array.isArray(agent.events));
    if(agentManaged){
      $('agentMeta').innerHTML = '<p><span class="pill'+(agent.enabled?' on':'')+'">'+(agent.enabled?'已启用':'未启用（默认关闭）')+'</span></p>';
      $('agentState').innerHTML = '<p>当前派生状态：' + esc(dims(agent.derived.state)) + '</p><p class="small muted">基线：' + esc(dims(agent.derived.baseline)) + ' · 计算于 ' + esc(agent.derived.evaluatedAt) + '</p>' + (agent.derived.contributions.length ? '<p class="small">生效贡献：' + agent.derived.contributions.map(function(c){ return esc(c.summary) + ' ×' + esc(c.factor); }).join('；') + '</p>' : '<p class="small muted">当前没有生效事件。</p>');
      var controls='';
      if(!agent.enabled) controls += '<button type="button" data-act="agent-enable">启用（预览）</button>';
      if(agent.enabled) controls += '<button type="button" data-act="agent-disable">停用（预览）</button>';
      if(agent.exists) controls += '<button type="button" data-act="agent-reset">重置到基线（预览）</button>';
      $('agentControls').innerHTML = controls;
      $('agentEvents').innerHTML = agent.events.length ? '<ul class="eventList">' + agent.events.map(function(ev){
        return '<li><div>'+esc(ev.summary)+' · '+esc(ev.appraisal)+'</div><div class="small muted">事件 '+esc(ev.id)+' · '+esc(ev.status)+' · 修订 '+ev.revision+' · '+esc(ev.occurred_at)+'</div><button type="button" data-act="'+(ev.status==='active'?'agent-event-void':'agent-event-restore')+'" data-id="'+esc(ev.id)+'" data-rev="'+ev.revision+'">'+(ev.status==='active'?'撤回事件':'恢复事件')+'</button></li>';
      }).join('') + '</ul>' : '<p class="small muted">还没有 Agent 自身事件。</p>';
    } else {
      var agentReason = agent && agent.status === 'owner-required'
        ? 'Agent 自身心情按鱼归属：请在 DSH 的总览/C 面板选择具体鱼后管理。Document Mode 不读取、也不写入旧的工作区级 Agent 账本。'
        : 'Agent 自身心情账本当前不可用：' + esc(agent && (agent.status || agent.error || 'unknown'));
      $('agentMeta').innerHTML = '<p class="notice">' + agentReason + '</p>';
      $('agentState').innerHTML = '';
      $('agentControls').innerHTML = '';
      $('agentEvents').innerHTML = '';
    }
    var agentSettingsBlock = $('agentSettingsBlock'); if(agentSettingsBlock) agentSettingsBlock.classList.toggle('hidden', !agentManaged);
    var agentExportLink = $('agentExport'); if(agentExportLink) agentExportLink.classList.toggle('hidden', !agentManaged);
    var backupParts=[];
    ['user','agent'].forEach(function(subject){
      (mood.backups[subject]||[]).slice(0,8).forEach(function(b){
        backupParts.push('<div class="row" style="margin-top:6px"><span class="mono small grow">'+esc(subject)+' · '+esc(b.name)+'</span><button type="button" data-act="'+subject+'-restore-backup" data-backup="'+esc(b.name)+'">恢复这个备份（预览）</button></div>');
      });
    });
    $('backups').innerHTML = backupParts.length ? backupParts.join('') : '<p class="small muted">还没有自动备份。第一次写入后会出现。</p>';
    bindActionButtons();
  }
  function bindActionButtons(){
    var buttons = document.querySelectorAll('button[data-act]');
    for(var i=0;i<buttons.length;i++){
      (function(button){
        button.addEventListener('click', async function(){
          if(busy) return;
          var act=button.getAttribute('data-act'), id=button.getAttribute('data-id'), rev=button.getAttribute('data-rev');
          if(act === 'edit'){
            var rec = mood.user.records.find(function(r){ return r.id === id; });
            if(rec) fillFieldsFromRecord(rec);
            return;
          }
          var input = {};
          if(id) input.recordId = id;
          if(rev) input.targetRevision = Number(rev);
          if(button.hasAttribute('data-backup')) input.backupName = button.getAttribute('data-backup');
          if(act.indexOf('agent-event-') === 0) { input.eventId = id; delete input.recordId; input.targetRevision = Number(rev); }
          await doPreview(act, input);
        });
      })(buttons[i]);
    }
  }
  function userInput(){
    return { occurred_date: $('u-date').value.trim(), occurred_time: $('u-time').value.trim() || null, time_zone: $('u-zone').value.trim(), text: $('u-text').value, reason: $('u-reason').value.trim() || null };
  }
  $('refreshBtn').addEventListener('click', async function(){ if(busy) return; setBusy(true); try { await load(); } catch(e){ showNotice(failText(e),'error'); } finally { setBusy(false); } });
  $('editCancelBtn').addEventListener('click', function(){ clearEditing(); preview=null; drawPreview(); });
  $('userPreviewBtn').addEventListener('click', async function(){
    var input=userInput();
    if(editingId){ var rec=mood.user.records.find(function(r){return r.id===editingId;}); input.recordId=editingId; if(rec) input.targetRevision=rec.revision; await doPreview('user-correct', input); }
    else await doPreview('user-add', input);
  });
  $('settingsPreviewBtn').addEventListener('click', function(){ doPreview('agent-settings', { baseline: { valence: Number($('a-valence').value), energy: Number($('a-energy').value), tension: Number($('a-tension').value) }, impactScale: Number($('a-impact').value), halfLifeMinutes: Number($('a-half').value) }); });
  $('cancelPreviewBtn').addEventListener('click', async function(){
    if(!preview || busy) return; setBusy(true);
    try { await call('api/mood/cancel', { planId: preview.planId }); preview=null; drawPreview(); showNotice('预览已取消，没有写入。',''); }
    catch(e){ showNotice(failText(e),'error'); }
    finally { setBusy(false); }
  });
  $('applyBtn').addEventListener('click', async function(){
    if(!preview || busy) return; setBusy(true);
    try { await call(preview.plan.requiresHardDelete ? 'api/mood/purge' : 'api/mood/apply', { planId: preview.planId, confirmationToken: preview.confirmationToken }); preview=null; drawPreview(); clearEditing(); $('u-text').value=''; $('u-reason').value=''; await load(true); showNotice('已确认并回读；旧内容已自动备份。','ok'); }
    catch(e){ showNotice(failText(e),'error'); }
    finally { setBusy(false); }
  });
  (async function(){ try { await load(); } catch(e){ showNotice(failText(e),'error'); } })();
})();
</script>
</body>
</html>`;
