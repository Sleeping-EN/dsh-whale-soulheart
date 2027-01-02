    /* Soulheart 5.1.0 — H legacy JSON copy import (W8). Scope: only this part. */
    // ---- Sh51Mi helpers begin ----
    // Pure helpers + a pure reducer. agents/w8/logic.test.mjs loads this block
    // verbatim and exercises it without React, the Host or the network.
    const SH51_MI_PAGE_SIZE = 20;
    const SH51_MI_DEFAULT_SOURCE = 'dsh-memory-engine';
    const SH51_MI_STATUSES = ['new', 'duplicate', 'changed', 'conflicting', 'invalid', 'not-selected'];
    const SH51_MI_LARGE_FILE_BYTES = 2 * 1024 * 1024;
    const SH51_MI_ERROR_LABELS = {
      'legacy-copy-required': { zh: '请选择非空的旧记忆 JSON 副本文件。', en: 'Choose a non-empty legacy memory JSON copy.' },
      'invalid-json': { zh: '文件不是有效 JSON（可能被截断或损坏）。', en: 'The file is not valid JSON (possibly truncated or damaged).' },
      'source-reported-failure': { zh: '该副本自报失败（ok:false），不能作为迁移来源。', en: 'The copy reports failure (ok:false) and cannot be a migration source.' },
      'unrecognized-format': { zh: '未识别格式：需要 store.read() 数组，或 /api/list 的 {ok:true,data:{items,total}} 副本。', en: 'Unrecognized format: expected a store.read() array or an /api/list {ok:true,data:{items,total}} copy.' },
      'legacy-preview-blocked': { zh: '副本不完整或含阻断问题（如数量不符、分页片段），未生成预览。', en: 'The copy is incomplete or has blocking issues (for example a count mismatch or a partial page); no preview was created.' },
      'invalid-selection': { zh: '选择列表无效（空或不是字符串数组）。', en: 'The selection list is invalid (empty or not an array of strings).' },
      'invalid-audience': { zh: '目标受众无效；本页不传受众，使用 Host 默认 owner。', en: 'The target audience is invalid; this page sends no audience and uses the Host default owner.' },
      'h-scope-required': { zh: '缺少可信的 Host 工作区作用域。', en: 'A trusted Host workspace scope is required.' },
      'h-scope-unavailable': { zh: 'Host 当前无法解析工作区作用域。', en: 'The Host cannot resolve the workspace scope right now.' },
      'h-call-unavailable': { zh: '当前没有可用的 Host RPC 调用函数。', en: 'No Host RPC caller is available.' },
      'preview-expired': { zh: '预览已过期，请重新预览。', en: 'The preview expired; preview again.' },
      'preview-not-found': { zh: '预览不存在或已被使用，请重新预览。', en: 'The preview was not found or was already used; preview again.' },
      'preview-scope-mismatch': { zh: '预览属于其他工作区作用域，请重新预览。', en: 'The preview belongs to another workspace scope; preview again.' },
      'policy-version-mismatch': { zh: '导入策略版本已变化，请重新预览。', en: 'The import policy version changed; preview again.' },
      'confirmation-token-invalid': { zh: '确认令牌无效，请重新预览。', en: 'The confirmation token is invalid; preview again.' },
      'file-changed-repreview-required': { zh: '文件内容与预览时不一致，请重新预览。', en: 'The file text no longer matches the preview; preview again.' },
      'file-digest-required': { zh: '缺少文件摘要，请重新预览。', en: 'The file digest is missing; preview again.' },
      'confirmation-required': { zh: '缺少明确确认（confirm:true），未写入。', en: 'Explicit confirmation (confirm:true) is missing; nothing was written.' },
      'nothing-to-import': { zh: '没有可导入的 new 条目（零选中禁止提交）。', en: 'There are no importable new items (an empty selection cannot be submitted).' },
      'import-failed-rolled-back': { zh: '导入失败并已整体回滚，没有部分写入；请重新预览后再试。', en: 'The import failed and rolled back atomically; nothing was written. Preview again before retrying.' },
      'legacy-selection-empty': { zh: '未选择任何条目；零选中禁止提交。', en: 'No items are selected; an empty selection cannot be submitted.' },
      'preview-required': { zh: '需要先生成 Host 预览。', en: 'A Host preview is required first.' },
      'preview-incomplete': { zh: 'Host 预览缺少 previewId/confirmationToken，未进入确认。', en: 'The Host preview lacked previewId/confirmationToken; confirmation was not offered.' },
      'preview-source-mismatch': { zh: '预览的来源库与当前输入不一致，请重新预览。', en: 'The preview source library differs from the current input; preview again.' },
      'selection-no-longer-importable': { zh: '新预览里已选条目均不再可导入（可能已重复或变化）；请重新预览并调整选择。', en: 'None of the selected items are importable in the fresh preview (they may now be duplicates or changed); preview again and adjust the selection.' },
      'selection-changed': { zh: '选择已变化，请重新预览并确认。', en: 'The selection changed; preview again before confirming.' },
      'preview-target-changed': { zh: '目标工作区已变化，请重新预览。', en: 'The target workspace changed; preview again.' },
      'preview-source-changed': { zh: '来源库已变化，请重新预览。', en: 'The source library changed; preview again.' },
      'preview-scope-changed': { zh: '作用域或当前查看对象已变化，请重新预览。', en: 'The scope or current view changed; preview again.' },
      'repreview-required': { zh: '上次导入结果未知；请先回读批次并重新预览确认状态，不能直接再次提交。', en: 'The previous import result is unknown; read back batches and preview again before any further submit.' },
      'old-authorization-unexpected': { zh: 'Host 预览声明会恢复旧授权；按安全规则已阻止确认（预期 authorizationRestored=false）。', en: 'The Host preview claims old authorization would be restored; confirmation is blocked (expected authorizationRestored=false).' },
      'apply-result-unknown': { zh: '导入结果未知：没有收到可确认的 Host 结果。不会自动重放；已尝试回读批次，请核对。', en: 'Import result unknown: no confirmable Host result was received. Nothing is replayed automatically; batches were read back for verification.' },
      'file-not-utf8': { zh: '文件不是有效的 UTF-8 文本（或为 UTF-16）；请另存为 UTF-8 JSON。当前输入未替换。', en: 'The file is not valid UTF-8 text (or is UTF-16); save it as UTF-8 JSON. The current input was not replaced.' },
      'file-read-failed': { zh: '读取本地文件失败；当前输入未替换。', en: 'Reading the local file failed; the current input was not replaced.' },
      'h-legacy-preview-failed': { zh: '预览请求失败；未写入。', en: 'The preview request failed; nothing was written.' },
      'h-legacy-repreview-failed': { zh: '提交前的重新预览失败；未写入。', en: 'The fresh preview before submit failed; nothing was written.' },
      'h-legacy-apply-failed': { zh: '导入请求失败。', en: 'The import request failed.' },
      'h-legacy-batches-failed': { zh: '读取导入批次失败。', en: 'Reading import batches failed.' },
    };
    const SH51_MI_ISSUE_LABELS = {
      'item-not-object': { zh: '条目不是对象', en: 'Item is not an object' },
      'invalid-id': { zh: '缺少或无效的 id', en: 'Missing or invalid id' },
      'invalid-text': { zh: '缺少或无效的 text', en: 'Missing or invalid text' },
      'text-too-long': { zh: 'text 超过 2000 字', en: 'text exceeds 2000 characters' },
      'invalid-kind': { zh: 'kind 无效', en: 'Invalid kind' },
      'invalid-heat': { zh: 'heat 不在 1–3', en: 'heat is not 1–3' },
      'invalid-boosts': { zh: 'boosts 无效', en: 'Invalid boosts' },
      'invalid-emotion': { zh: 'emotion 无效', en: 'Invalid emotion' },
      'invalid-who': { zh: 'who 不是字符串', en: 'who is not a string' },
      'invalid-pinned': { zh: 'pinned 不是布尔值', en: 'pinned is not a boolean' },
      'invalid-weight': { zh: 'weight 不是数值', en: 'weight is not a number' },
      'batch-duplicate-id': { zh: '文件内重复 externalId（后出现的条目无效）', en: 'Duplicate externalId inside this file (later item invalid)' },
      'missing-': { zh: '缺少字段 {field}', en: 'Missing field {field}' },
      'time-anomaly': { zh: '旧时间字段超出常见范围（原样保留）', en: 'Legacy time outside the usual range (preserved as-is)' },
      'invalid-ts-preserved': { zh: '旧 ts 无效（原样保留）', en: 'Legacy ts is invalid (preserved as-is)' },
      'createdAt-anomaly': { zh: '旧 createdAt 超出常见范围（原样保留）', en: 'Legacy createdAt is outside the usual range (preserved as-is)' },
      'invalid-createdAt-preserved': { zh: '旧 createdAt 无效（原样保留）', en: 'Legacy createdAt is invalid (preserved as-is)' },
      'count-mismatch': { zh: '声明总数与实际条目数不符', en: 'Declared total differs from received items' },
      'partial-page': { zh: '这只是分页片段，不是完整副本', en: 'This is a partial page, not a complete copy' },
    };
    function Sh51MiErrorLabel(code, lang) {
      const item = typeof code === 'string' ? SH51_MI_ERROR_LABELS[code] : null;
      if (!item) return '';
      return lang === 'zh' ? item.zh : item.en;
    }
    function Sh51MiIssueLabel(code, lang) {
      if (typeof code !== 'string' || !code) return '';
      const key = code.startsWith('missing-') ? 'missing-' : code;
      const item = SH51_MI_ISSUE_LABELS[key];
      if (!item) return code;
      const text = lang === 'zh' ? item.zh : item.en;
      return key === 'missing-' ? text.replace('{field}', code.slice(8)) : text;
    }
    function Sh51MiStatusLabel(status, lang) {
      const labels = {
        new: ['新条目', 'New'], duplicate: ['原样重复', 'Duplicate'], changed: ['同 ID 改文', 'Changed'],
        conflicting: ['冲突', 'Conflicting'], invalid: ['无效', 'Invalid'], 'not-selected': ['本次未选中', 'Not selected'],
      };
      const item = labels[status];
      return item ? (lang === 'zh' ? item[0] : item[1]) : (typeof status === 'string' && status ? status : '—');
    }
    function Sh51MiStatusTone(status) {
      if (status === 'new') return 'ok';
      if (status === 'changed') return 'warn';
      if (status === 'conflicting' || status === 'invalid') return 'error';
      return 'neutral';
    }
    function Sh51MiBatchTone(status) {
      if (status === 'applied') return 'ok';
      if (status === 'partially-undone' || status === 'undo-blocked') return 'warn';
      return 'neutral';
    }
    function Sh51MiReasonLabel(reason, lang) {
      const labels = {
        'same-library-same-id-same-content': { zh: '同库同 ID 同内容：不导入、不合并', en: 'Same library, same ID and text: not imported, not merged' },
        'same-library-same-id-different-content': { zh: '同库同 ID 内容不同：不覆盖、不合并', en: 'Same library, same ID, different text: not overwritten or merged' },
        'source-id-was-deleted-or-missing': { zh: '该 ID 曾导入但原记录已删除或缺失：不导入', en: 'This ID was imported before but the record is deleted or missing: not imported' },
        'other-library-same-id-is-distinct': { zh: '其他来源库同 ID 按不同身份处理', en: 'Same ID in another source library is treated as a distinct identity' },
        'not-selected': { zh: '本次未选中', en: 'Not selected in this preview' },
      };
      const item = labels[reason];
      if (item) return lang === 'zh' ? item.zh : item.en;
      return typeof reason === 'string' && reason ? reason.slice(0, 100) : '';
    }
    function Sh51MiInitialState(sourceInput = SH51_MI_DEFAULT_SOURCE) {
      return {
        raw: '', fileName: '', fileSize: 0,
        sourceInput: typeof sourceInput === 'string' ? sourceInput : SH51_MI_DEFAULT_SOURCE,
        preview: null, selected: new Set(), confirm: null, lastResult: null,
        error: null, notice: null, filters: { query: '', status: 'all' }, page: 1,
        needsRepreview: false, unknownReadback: null,
      };
    }
    function Sh51MiItems(preview) { return preview && Array.isArray(preview.items) ? preview.items : []; }
    function Sh51MiNormalizeSourceId(value) {
      return typeof value === 'string' && value.trim() ? value.trim().slice(0, 160) : SH51_MI_DEFAULT_SOURCE;
    }
    function Sh51MiEligible(item) {
      return Boolean(item && item.status === 'new' && item.selectable === true
        && typeof item.externalId === 'string' && item.externalId);
    }
    function Sh51MiEligibleIds(preview) {
      const out = []; const seen = new Set();
      for (const item of Sh51MiItems(preview)) {
        if (Sh51MiEligible(item) && !seen.has(item.externalId)) { seen.add(item.externalId); out.push(item.externalId); }
      }
      return out;
    }
    function Sh51MiClip(value, max = 120) {
      if (value === null || value === undefined) return '';
      const text = String(value).replace(/\s+/g, ' ').trim();
      const limit = Number.isFinite(max) && max > 0 ? Math.trunc(max) : 120;
      const chars = Array.from(text);
      if (chars.length <= limit) return text;
      return chars.slice(0, Math.max(0, limit - 1)).join('').trimEnd() + '…';
    }
    function Sh51MiTitle(item, max = 96) {
      const title = item && item.rawRecord && typeof item.rawRecord.title === 'string' ? item.rawRecord.title : '';
      const chosen = title.trim() ? title : (item && typeof item.text === 'string' ? item.text : '');
      return Sh51MiClip(chosen, max) || '—';
    }
    function Sh51MiSummary(item, max = 180) {
      return Sh51MiClip(item && typeof item.text === 'string' ? item.text : '', max);
    }
    function Sh51MiHaystack(item) {
      const parts = [item.externalId, item.status, item.reason, item.kind, item.mappedKind,
        item.rawRecord && item.rawRecord.title, item.text];
      if (Array.isArray(item.codes)) parts.push(...item.codes);
      if (Array.isArray(item.warnings)) parts.push(...item.warnings);
      if (Array.isArray(item.otherLibrarySameId)) parts.push(...item.otherLibrarySameId);
      return parts.filter((part) => typeof part === 'string' && part).join('\n').normalize('NFKC').toLowerCase();
    }
    function Sh51MiMatchesQuery(item, query) {
      const needle = typeof query === 'string' ? query.trim().normalize('NFKC').toLowerCase() : '';
      if (!needle) return true;
      return Sh51MiHaystack(item).includes(needle);
    }
    function Sh51MiFilterItems(items, query, status) {
      const list = Array.isArray(items) ? items : [];
      const wanted = typeof status === 'string' && status && status !== 'all' ? status : '';
      return list.filter((item) => (!wanted || item.status === wanted) && Sh51MiMatchesQuery(item, query));
    }
    function Sh51MiPaginate(items, page, pageSize = SH51_MI_PAGE_SIZE) {
      const list = Array.isArray(items) ? items : [];
      const size = Number.isFinite(pageSize) && pageSize > 0 ? Math.trunc(pageSize) : SH51_MI_PAGE_SIZE;
      const total = list.length;
      const pageCount = total === 0 ? 0 : Math.ceil(total / size);
      const wanted = Number.isFinite(Number(page)) ? Math.trunc(Number(page)) : 1;
      const pageNo = total === 0 ? 0 : Math.min(Math.max(1, wanted), pageCount);
      const start = total === 0 ? 0 : (pageNo - 1) * size;
      const end = total === 0 ? 0 : Math.min(total, start + size);
      return { page: pageNo, pageCount, total, pageSize: size, start, end, items: total === 0 ? [] : list.slice(start, end) };
    }
    function Sh51MiAsSet(selected) {
      if (Array.isArray(selected)) return new Set(selected);
      // Duck-type Set-like iterables so cross-realm Sets (tests, other realms) work.
      if (selected && typeof selected === 'object' && typeof selected[Symbol.iterator] === 'function') {
        try { return new Set(selected); } catch { return new Set(); }
      }
      return new Set();
    }
    function Sh51MiAddSelection(selected, ids, allowedIds) {
      const next = Sh51MiAsSet(selected);
      const allowed = allowedIds === null || allowedIds === undefined ? null : Sh51MiAsSet(allowedIds);
      for (const id of Array.isArray(ids) ? ids : []) {
        if (typeof id === 'string' && id && (!allowed || allowed.has(id))) next.add(id);
      }
      return next;
    }
    function Sh51MiRemoveSelection(selected, ids) {
      const next = Sh51MiAsSet(selected);
      for (const id of Array.isArray(ids) ? ids : []) next.delete(id);
      return next;
    }
    function Sh51MiSelectedSummary(selected, filteredEligibleIds) {
      const chosen = Sh51MiAsSet(selected);
      const inFilter = new Set(Array.isArray(filteredEligibleIds) ? filteredEligibleIds : []);
      let outsideFilter = 0; let matchingSelected = 0;
      for (const id of chosen) { if (inFilter.has(id)) matchingSelected += 1; else outsideFilter += 1; }
      return { total: chosen.size, matchingSelected, outsideFilter };
    }
    function Sh51MiConfirmImportableIds(preview, selectedIds) {
      const wanted = new Set(Array.isArray(selectedIds) ? selectedIds : []);
      const out = []; const seen = new Set();
      for (const item of Sh51MiItems(preview)) {
        if (wanted.has(item.externalId) && Sh51MiEligible(item) && !seen.has(item.externalId)) {
          seen.add(item.externalId); out.push(item.externalId);
        }
      }
      return out;
    }
    function Sh51MiSelectionChanged(selected, ids) {
      const a = Sh51MiAsSet(selected); const b = new Set(Array.isArray(ids) ? ids : []);
      if (a.size !== b.size) return true;
      for (const id of a) if (!b.has(id)) return true;
      return false;
    }
    function Sh51MiApplyGuard(confirm, context) {
      const ctx = context && typeof context === 'object' ? context : {};
      const chosen = Sh51MiAsSet(ctx.selectedIds);
      if (!confirm || !confirm.preview
        || typeof confirm.preview.previewId !== 'string' || !confirm.preview.previewId
        || typeof confirm.preview.confirmationToken !== 'string' || !confirm.preview.confirmationToken) {
        return { ok: false, code: 'preview-required', importableIds: [] };
      }
      if (chosen.size === 0) return { ok: false, code: 'legacy-selection-empty', importableIds: [] };
      const confirmSelected = Array.isArray(confirm.selectedIds) ? confirm.selectedIds : [];
      if (Sh51MiSelectionChanged(chosen, confirmSelected)) return { ok: false, code: 'selection-changed', importableIds: [] };
      if (typeof ctx.now === 'number' && Number.isFinite(confirm.preview.expiresAtUtcMs)
        && ctx.now > confirm.preview.expiresAtUtcMs) return { ok: false, code: 'preview-expired', importableIds: [] };
      if (typeof confirm.resetKeyAt === 'string' && confirm.resetKeyAt !== (typeof ctx.resetKey === 'string' ? ctx.resetKey : '')) {
        return { ok: false, code: 'preview-scope-changed', importableIds: [] };
      }
      if (confirm.workspaceId && ctx.workspaceId && confirm.workspaceId !== ctx.workspaceId) {
        return { ok: false, code: 'preview-target-changed', importableIds: [] };
      }
      if (confirm.preview.target && confirm.preview.target.workspaceId && ctx.workspaceId
        && confirm.preview.target.workspaceId !== ctx.workspaceId) {
        return { ok: false, code: 'preview-target-changed', importableIds: [] };
      }
      if (Sh51MiNormalizeSourceId(confirm.preview.sourceLibraryId) !== Sh51MiNormalizeSourceId(ctx.sourceInput)) {
        return { ok: false, code: 'preview-source-changed', importableIds: [] };
      }
      if (typeof ctx.raw !== 'string' || !ctx.raw.trim()) return { ok: false, code: 'legacy-copy-required', importableIds: [] };
      const importableIds = Sh51MiConfirmImportableIds(confirm.preview, confirmSelected);
      if (importableIds.length === 0) return { ok: false, code: 'nothing-to-import', importableIds: [] };
      return { ok: true, importableIds };
    }
    function Sh51MiHostError(result, fallbackCode) {
      const source = result && typeof result === 'object' ? result : {};
      const code = typeof source.code === 'string' && source.code ? source.code : (fallbackCode || 'request-failed');
      const rawMessage = typeof source.message === 'string' && source.message ? source.message
        : (typeof source.detail === 'string' && source.detail ? source.detail : '');
      const out = { code, source: 'host', message: Sh51MiClip(rawMessage, 260) };
      if (Array.isArray(source.issues)) {
        out.issues = source.issues.slice(0, 12).map((issue) => ({
          blocking: issue?.blocking === true, index: issue?.index ?? null,
          externalId: typeof issue?.externalId === 'string' ? Sh51MiClip(issue.externalId, 80) : null,
          code: typeof issue?.code === 'string' ? issue.code : 'issue',
          detail: typeof issue?.detail === 'string' ? Sh51MiClip(issue.detail, 160) : '',
        }));
      }
      if (typeof source.rolledBack === 'boolean') out.rolledBack = source.rolledBack;
      if (typeof source.status === 'string') out.status = source.status;
      return out;
    }
    function Sh51MiThrownError(error, fallbackCode) {
      const message = error instanceof Error ? error.message
        : (error && typeof error.message === 'string' ? error.message : String(error ?? ''));
      return { code: fallbackCode || 'request-failed', source: 'exception', message: Sh51MiClip(message || (fallbackCode || 'request-failed'), 260) };
    }
    function Sh51MiReadFailure(read) {
      const source = read && typeof read === 'object' ? read : {};
      const out = { code: typeof source.code === 'string' ? source.code : 'file-read-failed', source: 'local' };
      const name = typeof source.fileName === 'string' && source.fileName ? Sh51MiClip(source.fileName, 120) : '';
      const detail = typeof source.detail === 'string' && source.detail ? Sh51MiClip(source.detail, 200) : '';
      if (name || detail) out.message = [name, detail].filter(Boolean).join(': ');
      return out;
    }
    async function Sh51MiReadFileText(file, name, size) {
      if (typeof file.text === 'function') {
        const text = await file.text();
        return { ok: true, text: typeof text === 'string' ? text : String(text ?? ''), fileName: name, size: size ?? null };
      }
      if (typeof FileReader !== 'undefined') {
        return await new Promise((resolve) => {
          try {
            const reader = new FileReader();
            reader.onerror = () => resolve({ ok: false, code: 'file-read-failed', fileName: name, size: size ?? null, detail: 'FileReader error' });
            reader.onload = () => resolve({ ok: true, text: typeof reader.result === 'string' ? reader.result : '', fileName: name, size: size ?? null });
            reader.readAsText(file, 'utf-8');
          } catch (error) {
            resolve({ ok: false, code: 'file-read-failed', fileName: name, size: size ?? null, detail: error instanceof Error ? error.message : String(error) });
          }
        });
      }
      return { ok: false, code: 'file-read-failed', fileName: name, size: size ?? null, detail: 'no file reader available' };
    }
    async function Sh51MiReadFile(file) {
      if (!file || typeof file !== 'object') return { ok: false, code: 'file-read-failed', detail: 'no file selected' };
      const name = typeof file.name === 'string' ? file.name : '';
      const reportedSize = Number.isFinite(file.size) ? file.size : null;
      try {
        if (typeof file.arrayBuffer === 'function' && typeof TextDecoder !== 'undefined') {
          const buffer = await file.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          if (bytes.length >= 2 && ((bytes[0] === 0xFF && bytes[1] === 0xFE) || (bytes[0] === 0xFE && bytes[1] === 0xFF))) {
            return { ok: false, code: 'file-not-utf8', fileName: name, size: bytes.length, detail: 'UTF-16 byte order mark detected; save the copy as UTF-8 JSON' };
          }
          let decoder = null;
          try { decoder = new TextDecoder('utf-8', { fatal: true }); } catch { decoder = null; }
          if (!decoder) { try { decoder = new TextDecoder('utf-8'); } catch { decoder = null; } }
          if (!decoder) return await Sh51MiReadFileText(file, name, reportedSize);
          let text;
          try { text = decoder.decode(bytes); }
          catch { return { ok: false, code: 'file-not-utf8', fileName: name, size: bytes.length, detail: 'invalid UTF-8 byte sequence; save the copy as UTF-8 JSON' }; }
          return { ok: true, text, fileName: name, size: bytes.length };
        }
        return await Sh51MiReadFileText(file, name, reportedSize);
      } catch (error) {
        return { ok: false, code: 'file-read-failed', fileName: name, size: reportedSize, detail: error instanceof Error ? error.message : String(error) };
      }
    }
    function Sh51MiFormatBytes(bytes) {
      const n = Number(bytes);
      if (!Number.isFinite(n) || n < 0) return '—';
      if (n < 1024) return `${Math.trunc(n)} B`;
      if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
      return `${(n / (1024 * 1024)).toFixed(1)} MiB`;
    }
    function Sh51MiPad2(value) { return String(value).padStart(2, '0'); }
    function Sh51MiFormatTime(ms) {
      const n = Number(ms);
      if (!Number.isFinite(n) || n <= 0) return '—';
      const date = new Date(n);
      if (Number.isNaN(date.getTime())) return '—';
      return `${date.getFullYear()}-${Sh51MiPad2(date.getMonth() + 1)}-${Sh51MiPad2(date.getDate())} `
        + `${Sh51MiPad2(date.getHours())}:${Sh51MiPad2(date.getMinutes())}:${Sh51MiPad2(date.getSeconds())}`;
    }
    function Sh51MiFormatIso(value) {
      if (typeof value !== 'string' || !value) return '—';
      const ms = Date.parse(value);
      return Number.isFinite(ms) ? Sh51MiFormatTime(ms) : Sh51MiClip(value, 40);
    }
    function Sh51MiReducer(state, action) {
      const base = state || Sh51MiInitialState();
      const type = action && action.type;
      switch (type) {
        case 'scope-changed': {
          const next = Sh51MiInitialState(base.sourceInput);
          next.filters = base.filters || { query: '', status: 'all' };
          // First data load (no scope yet, no work) is not a user-visible scope change.
          next.notice = action.silent ? null : { code: 'scope-changed' };
          return next;
        }
        case 'source-changed': {
          const value = typeof action.value === 'string' ? action.value : '';
          if (value === base.sourceInput) return base;
          const cleared = Boolean(base.preview || base.confirm || base.selected.size > 0);
          if (!cleared) return { ...base, sourceInput: value, error: null };
          return { ...base, sourceInput: value, error: null, preview: null, confirm: null, selected: new Set(), page: 1,
            needsRepreview: base.needsRepreview === true, unknownReadback: base.unknownReadback || null,
            notice: { code: 'source-changed' } };
        }
        case 'input-selected': {
          const next = Sh51MiInitialState(base.sourceInput);
          next.raw = typeof action.raw === 'string' ? action.raw : '';
          next.fileName = typeof action.fileName === 'string' ? action.fileName : '';
          next.fileSize = Number.isFinite(action.fileSize) ? action.fileSize : 0;
          // An unknown apply outcome stays pending until a successful fresh
          // preview (or an explicit discard) verifies the current state; picking
          // another file must not silently turn it into "no pending work".
          next.needsRepreview = base.needsRepreview === true;
          next.unknownReadback = base.unknownReadback || null;
          next.notice = action.hadSelection ? { code: 'input-changed-cleared' } : null;
          return next;
        }
        case 'input-rejected':
          return { ...base, error: action.error || null, notice: null };
        case 'show-error':
          return { ...base, error: action.error || null, notice: null };
        case 'preview-started': {
          const had = action.hadSelection === true;
          const nextNotice = action.preserveNotice ? base.notice
            : (action.repreview && had ? { code: 'repreview-cleared' } : null);
          return { ...base, preview: null, confirm: null, selected: new Set(), error: null,
            notice: nextNotice, page: action.repreview ? 1 : base.page };
        }
        case 'preview-succeeded': {
          const cleared = base.notice && (base.notice.code === 'input-changed-cleared' || base.notice.code === 'repreview-cleared')
            ? base.notice.code : null;
          return { ...base, preview: action.preview || null, error: null, selected: new Set(), confirm: null,
            page: 1, needsRepreview: false, unknownReadback: null, notice: { code: 'preview-ready', cleared } };
        }
        case 'preview-failed': {
          const keepNotice = base.notice && (base.notice.code === 'input-changed-cleared' || base.notice.code === 'repreview-cleared');
          return { ...base, preview: null, confirm: null, selected: new Set(), error: action.error || null,
            notice: keepNotice ? base.notice : null };
        }
        case 'prepare-started':
          return { ...base, confirm: null, error: null, notice: null };
        case 'prepare-succeeded':
          return { ...base, confirm: action.confirm || null, error: null, notice: { code: 'confirm-ready' } };
        case 'prepare-failed':
          return { ...base, confirm: null, error: action.error || null, notice: null };
        case 'confirm-cancel':
          return { ...base, confirm: null, error: null, notice: null };
        case 'confirm-invalidated':
          return { ...base, confirm: null, error: action.error || null, notice: null };
        case 'guard-discard': {
          const wasPending = base.needsRepreview === true;
          const hadConfirm = Boolean(base.confirm);
          const unknownError = Boolean(base.error && (base.error.code === 'apply-result-unknown' || base.error.code === 'repreview-required'));
          return { ...base, confirm: null, needsRepreview: false, unknownReadback: null,
            error: wasPending || unknownError ? null : base.error,
            notice: wasPending ? { code: 'guard-discarded' } : (hadConfirm ? null : base.notice) };
        }
        case 'selection-add': {
          const allowed = new Set(Sh51MiEligibleIds(base.preview));
          const next = Sh51MiAddSelection(base.selected, action.ids, allowed);
          if (next.size === base.selected.size) return base;
          return { ...base, selected: next, confirm: null, error: null, notice: null };
        }
        case 'selection-remove': {
          const next = Sh51MiRemoveSelection(base.selected, action.ids);
          if (next.size === base.selected.size) return base;
          return { ...base, selected: next, confirm: null, error: null, notice: null };
        }
        case 'selection-toggle': {
          const id = action.id;
          if (action.checked === true) {
            const allowed = new Set(Sh51MiEligibleIds(base.preview));
            if (typeof id !== 'string' || !allowed.has(id)) return base;
            const next = Sh51MiAddSelection(base.selected, [id], allowed);
            if (next.size === base.selected.size) return base;
            return { ...base, selected: next, confirm: null, error: null, notice: null };
          }
          const next = Sh51MiRemoveSelection(base.selected, [id]);
          if (next.size === base.selected.size) return base;
          return { ...base, selected: next, confirm: null, error: null, notice: null };
        }
        case 'selection-clear':
          if (base.selected.size === 0 && !base.confirm) return base;
          return { ...base, selected: new Set(), confirm: null, error: null, notice: null };
        case 'filters-changed':
          return { ...base, filters: {
            query: action.query !== undefined ? action.query : base.filters.query,
            status: action.status !== undefined ? action.status : base.filters.status,
          }, page: 1 };
        case 'page-changed':
          return { ...base, page: Number.isFinite(Number(action.page)) ? Math.max(1, Math.trunc(Number(action.page))) : 1 };
        case 'apply-started':
          return { ...base, error: null, notice: null };
        case 'apply-failed':
          return { ...base, confirm: null, error: action.error || null, notice: null };
        case 'apply-unknown':
          return { ...base, confirm: null, error: action.error || null, notice: null, needsRepreview: true, unknownReadback: null };
        case 'unknown-readback':
          return { ...base, unknownReadback: action.readback || null };
        case 'apply-succeeded':
          return { ...base, raw: '', fileName: '', fileSize: 0, preview: null, confirm: null,
            selected: new Set(), error: null, notice: null, page: 1, needsRepreview: false,
            unknownReadback: null, lastResult: action.lastResult || null };
        case 'result-readback':
          return base.lastResult ? { ...base, lastResult: { ...base.lastResult, readback: action.readback || null } } : base;
        default:
          return base;
      }
    }
    // ---- Sh51Mi helpers end ----

    const SH51_MI_STYLE = `
.sh51-mi{display:flex;flex-direction:column;gap:14px;min-width:0;container-type:inline-size}
.sh51-mi-panel{display:flex;flex-direction:column;gap:2px;min-width:0}
.sh51-mi-grid{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:14px;align-items:start}
.sh51-mi-subhead{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:0 0 10px}
.sh51-mi-subtitle{margin:0;font-size:14px;line-height:1.45;font-weight:700;letter-spacing:-.005em}
.sh51-mi-current{margin:12px 0 0;padding:9px 11px;border-radius:10px;background:var(--sh51-surface-2);font-size:11.5px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-mi-copy{margin:8px 0 0;font-size:12px;line-height:1.65;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-mi-copy--strong{color:var(--sh51-text);font-weight:600}
.sh51-mi-bullets{margin:5px 0 0;padding-left:18px;font-size:11.5px;line-height:1.6;color:var(--sh51-muted);display:flex;flex-direction:column;gap:3px}
.sh51-mi-note-title{margin:0;font-size:12px;line-height:1.55;font-weight:700;color:var(--sh51-text)}
.sh51-mi-loading{display:flex;align-items:center;gap:8px;font-size:12px;line-height:1.5;color:var(--sh51-muted);margin:0}
.sh51-mi-counts{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:8px;margin:10px 0}
.sh51-mi-count{display:flex;flex-direction:column;gap:2px;border:1px solid var(--sh51-border);border-radius:12px;background:var(--sh51-bg);padding:9px 11px;min-width:0}
.sh51-mi-count-n{font-size:17px;line-height:1.2;font-weight:700;font-variant-numeric:tabular-nums;color:var(--sh51-text)}
.sh51-mi-count-l{font-size:10.5px;line-height:1.4;color:var(--sh51-muted)}
.sh51-mi-count--ok .sh51-mi-count-n{color:var(--sh51-ok)}
.sh51-mi-count--muted .sh51-mi-count-n{color:var(--sh51-muted)}
.sh51-mi-count--warn .sh51-mi-count-n{color:var(--sh51-warn)}
.sh51-mi-count--error .sh51-mi-count-n{color:var(--sh51-error)}
.sh51-mi-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:6px 18px;margin:10px 0 0}
.sh51-mi-fact{display:flex;gap:8px;align-items:baseline;min-width:0}
.sh51-mi-fact dt{flex:none;font-size:11px;line-height:1.55;color:var(--sh51-muted)}
.sh51-mi-fact dd{margin:0;min-width:0;font-size:11.5px;line-height:1.55;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-mi-keyline{margin:8px 0 0;font-size:11.5px;line-height:1.6;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-mi-keyline strong{color:var(--sh51-text);font-weight:600}
.sh51-mi-keyfacts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:8px;margin:10px 0 0}
.sh51-mi-keyfact{display:flex;flex-direction:column;gap:2px;min-width:0;border:1px solid var(--sh51-border);border-radius:12px;background:var(--sh51-bg);padding:8px 10px}
.sh51-mi-keyfact dt{font-size:10.5px;line-height:1.45;color:var(--sh51-muted)}
.sh51-mi-keyfact dd{margin:0;font-size:12.5px;line-height:1.5;font-weight:700;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-mi-keyfact--auth{background:color-mix(in srgb,var(--sh51-warn) 7%,var(--sh51-bg));border-color:color-mix(in srgb,var(--sh51-warn) 25%,var(--sh51-border))}
.sh51-mi-details{margin:10px 0 0;border:1px solid var(--sh51-border);border-radius:12px;background:var(--sh51-bg);padding:8px 11px}
.sh51-mi-details>summary{cursor:pointer;font-size:11.5px;line-height:1.55;font-weight:600;color:var(--sh51-text);overflow-wrap:anywhere;outline-offset:2px}
.sh51-mi-details>summary:focus-visible{outline:2px solid var(--sh51-brand)}
.sh51-mi-details[open]>summary{margin-bottom:6px}
.sh51-mi-details .sh51-mi-facts{margin-top:4px}
.sh51-mi-details+.sh51-mi-details{margin-top:8px}
.sh51-mi-toolbar{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin:12px 0 8px}
.sh51-mi-toolbar .sh51-field{flex:1 1 210px}
.sh51-mi-toolbar .sh51-field--status{flex:0 1 190px}
.sh51-mi-selbar{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;border:1px solid var(--sh51-border);border-radius:12px;background:var(--sh51-surface-2);padding:9px 11px;margin:6px 0 10px}
.sh51-mi-selcount{margin:0;font-size:12px;line-height:1.55;color:var(--sh51-text)}
.sh51-mi-selcount strong{font-weight:700}
.sh51-mi-selcount span{color:var(--sh51-muted)}
.sh51-mi-tablewrap{border:1px solid var(--sh51-border);border-radius:14px;overflow:auto;background:var(--sh51-surface);max-height:min(62vh,620px)}
.sh51-mi-table{width:100%;border-collapse:collapse;font-size:12px;line-height:1.5}
.sh51-mi-table th{position:sticky;top:0;z-index:1;background:var(--sh51-surface-2);text-align:left;font-size:10.5px;font-weight:700;letter-spacing:.02em;color:var(--sh51-muted);padding:9px 10px;border-bottom:1px solid var(--sh51-border);white-space:nowrap}
.sh51-mi-table td{padding:10px;border-bottom:1px solid var(--sh51-border);vertical-align:top}
.sh51-mi-table tbody tr:last-child td{border-bottom:0}
.sh51-mi-table tbody tr:hover td{background:color-mix(in srgb,var(--sh51-brand) 3%,var(--sh51-surface))}
.sh51-mi-th-check,.sh51-mi-td-check{width:34px;padding-right:2px!important;text-align:center}
.sh51-mi-idtext{display:block;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.5px;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere;max-width:190px}
.sh51-mi-titletext{margin:0;font-size:12px;line-height:1.55;font-weight:600;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-mi-summarytext{margin:3px 0 0;font-size:11px;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.sh51-mi-status{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-width:112px}
.sh51-mi-reason{margin:0;font-size:10.5px;line-height:1.5;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-mi-hints{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-width:140px;max-width:280px}
.sh51-mi-chip{border-radius:7px;background:var(--sh51-surface-2);color:var(--sh51-muted);padding:2px 7px;font-size:10.5px;line-height:1.5;overflow-wrap:anywhere;max-width:100%}
.sh51-mi-chip--warn{background:color-mix(in srgb,var(--sh51-warn) 12%,var(--sh51-surface));color:var(--sh51-warn)}
.sh51-mi-chip--err{background:color-mix(in srgb,var(--sh51-error) 10%,var(--sh51-surface));color:var(--sh51-error)}
.sh51-mi-cards{display:none;flex-direction:column;gap:9px}
.sh51-mi-card{border:1px solid var(--sh51-border);border-radius:13px;background:var(--sh51-surface);padding:12px}
.sh51-mi-card-top{display:flex;align-items:flex-start;gap:9px}
.sh51-mi-card-main{min-width:0;flex:1;display:flex;flex-direction:column;gap:5px}
.sh51-mi-card-idrow{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.sh51-mi-card-title{margin:0;font-size:12.5px;line-height:1.55;font-weight:600;overflow-wrap:anywhere}
.sh51-mi-card-text{margin:0;font-size:11px;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-mi-card-meta{display:flex;gap:5px;flex-wrap:wrap}
.sh51-mi-check{width:16px;height:16px;margin:1px 0 0;accent-color:var(--sh51-brand);cursor:pointer;flex:none}
.sh51-mi-check:disabled{cursor:not-allowed;opacity:.6}
.sh51-mi-check:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-mi-pager{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;margin:10px 0 0}
.sh51-mi-pageinfo{margin:0;font-size:11.5px;line-height:1.5;color:var(--sh51-muted)}
.sh51-mi-pagebtns{display:flex;align-items:center;gap:6px}
.sh51-mi-confirm{border-color:color-mix(in srgb,var(--sh51-brand) 30%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-brand) 4%,var(--sh51-surface));display:flex;flex-direction:column;gap:2px;min-width:0}
.sh51-mi-result{border-color:color-mix(in srgb,var(--sh51-ok) 32%,var(--sh51-border));background:color-mix(in srgb,var(--sh51-ok) 4%,var(--sh51-surface));display:flex;flex-direction:column;gap:2px;min-width:0}
.sh51-mi-result-lead{margin:0 0 4px;font-size:12.5px;line-height:1.6;color:var(--sh51-text)}
.sh51-mi-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px}
.sh51-mi-selectedlist{margin:8px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:5px;max-height:240px;overflow:auto}
.sh51-mi-selecteditem{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;border-radius:8px;background:var(--sh51-bg);padding:5px 8px;font-size:11px;line-height:1.5;overflow-wrap:anywhere}
.sh51-mi-selecteditem code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.5px;color:var(--sh51-muted)}
.sh51-mi-errorhead{margin:0;font-size:11.5px;line-height:1.6;color:var(--sh51-error);overflow-wrap:anywhere}
.sh51-mi-errorcopy{margin:4px 0 0;font-size:11.5px;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-mi-errorissues{margin:5px 0 0;padding-left:18px;font-size:11px;line-height:1.55;color:var(--sh51-muted);display:flex;flex-direction:column;gap:2px;overflow-wrap:anywhere}
.sh51-mi-batchlist{margin:8px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px;max-height:340px;overflow:auto}
.sh51-mi-batch{border:1px solid var(--sh51-border);border-radius:12px;background:var(--sh51-bg);padding:9px 11px}
.sh51-mi-batch-top{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px}
.sh51-mi-batchid{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.5px;line-height:1.5;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-mi-batchline{margin:2px 0 0;font-size:10.5px;line-height:1.55;color:var(--sh51-muted);overflow-wrap:anywhere}
@container (max-width:820px){.sh51-mi-grid{grid-template-columns:minmax(0,1fr)}.sh51-mi-tablewrap{display:none}.sh51-mi-cards{display:flex}}
@container (max-width:620px){.sh51-mi-toolbar{align-items:stretch}.sh51-mi-toolbar .sh51-field,.sh51-mi-toolbar .sh51-field--status{flex-basis:100%}}
@media (max-width:820px){.sh51-mi-grid{grid-template-columns:minmax(0,1fr)}.sh51-mi-tablewrap{display:none}.sh51-mi-cards{display:flex}}
@media (max-width:620px){.sh51-mi-toolbar{align-items:stretch}.sh51-mi-toolbar .sh51-field,.sh51-mi-toolbar .sh51-field--status{flex-basis:100%}}
@media (prefers-reduced-motion:reduce){.sh51-mi *,.sh51-mi *::before,.sh51-mi *::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important}}
`;

    function Sh51MemoryImportPanel({ lang, data, call, onRefresh, scopeKey, requestAction, registerEditorGuard }) {
      // requestAction is kept for the frozen prop contract. This panel performs
      // no navigation; navigation guards belong to the root's route actions.
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const hctx = data?.diaryContext ?? null;
      const scope = hctx && hctx.workspaceId && hctx.sessionId
        ? { workspaceId: hctx.workspaceId, sessionId: hctx.sessionId, contextAudience: 'owner' }
        : null;
      const viewKey = (() => { try { return sh51TargetKey(sh51CurrentTarget(data)) || ''; } catch { return ''; } })();
      const rawScopeKey = typeof scopeKey === 'string' && scopeKey
        ? scopeKey : (() => { try { return sh51ScopeKey(data); } catch { return ''; } })();
      // The D4 scopeKey starts with scopeStatus.revision. A revision bump after
      // our own successful import refresh is not a scope change, so strip only
      // that leading segment; real scope fields, the current view and a custom
      // (pipe-free) key still drive the reset + notice below.
      const stableScopeKey = typeof rawScopeKey === 'string' ? rawScopeKey.replace(/^[^|]*\|/, '') : '';
      const resetKey = `${stableScopeKey}|${hctx?.workspaceId ?? ''}|${hctx?.sessionId ?? ''}|${hctx?.contextAudience ?? ''}|${data?.workspaceContext?.workspaceId ?? ''}|${viewKey}`;
      const resetKeyRef = React.useRef(resetKey); resetKeyRef.current = resetKey;
      const scopeRef = React.useRef(scope); scopeRef.current = scope;
      const callRef = React.useRef(call); callRef.current = call;
      const onRefreshRef = React.useRef(onRefresh); onRefreshRef.current = onRefresh;
      const canCall = typeof call === 'function';

      const [state, dispatch] = React.useReducer(Sh51MiReducer, undefined, () => Sh51MiInitialState());
      const stateRef = React.useRef(state); stateRef.current = state;
      const [busy, setBusy] = React.useState('');
      const busyRef = React.useRef('');
      const [batches, setBatches] = React.useState({ items: [], loading: false, error: null, loadedAt: 0 });
      const batchesRef = React.useRef(batches); batchesRef.current = batches;
      const [nowMs, setNowMs] = React.useState(() => Date.now());
      const epochRef = React.useRef(0);
      const opRef = React.useRef(0);
      const batchSeqRef = React.useRef(0);
      // R1 write-feedback guard: h.legacyApply in flight vs. unknown outcome
      // awaiting verification. Methods read refs so the root sees the state
      // synchronously before/after awaits, independent of React render timing.
      const applyInFlightRef = React.useRef(false);
      const pendingVerificationRef = React.useRef(false);
      const editorGuardRef = React.useRef(null);
      if (!editorGuardRef.current) {
        editorGuardRef.current = {
          isDirty: () => false,
          saveAndLeave: () => Promise.resolve({ ok: false, stay: true, reason: 'h-import-no-save-and-leave' }),
          discard: () => {
            if (applyInFlightRef.current) return;
            pendingVerificationRef.current = false;
            dispatch({ type: 'guard-discard' });
          },
          isSubmitting: () => applyInFlightRef.current === true,
          isPendingVerification: () => pendingVerificationRef.current === true,
        };
      }
      const hasRegisterGuard = typeof registerEditorGuard === 'function';
      const registerGuardRef = React.useRef(registerEditorGuard);
      registerGuardRef.current = registerEditorGuard;
      const uid = String(React.useId()).replace(/[^a-zA-Z0-9_-]/g, '');
      const idBase = `sh51-mi-${uid}`;
      const ids = {
        file: `${idBase}-file`, source: `${idBase}-source`, fileHelp: `${idBase}-file-help`, sourceHelp: `${idBase}-source-help`,
        inputTitle: `${idBase}-input-title`, previewTitle: `${idBase}-preview-title`, search: `${idBase}-search`,
        status: `${idBase}-status`, table: `${idBase}-table`, confirmTitle: `${idBase}-confirm-title`,
        resultTitle: `${idBase}-result-title`, batchesTitle: `${idBase}-batches-title`,
      };

      const loadBatches = React.useCallback(async (targetScope) => {
        const caller = callRef.current;
        if (!targetScope || typeof caller !== 'function') {
          setBatches({ items: [], loading: false, error: targetScope ? { code: 'h-call-unavailable', source: 'local' } : null, loadedAt: Date.now() });
          return { ok: false, code: targetScope ? 'h-call-unavailable' : 'h-scope-required' };
        }
        const seq = ++batchSeqRef.current;
        setBatches((prev) => ({ ...prev, loading: true, error: null }));
        try {
          const result = await caller('h.legacyBatches', { ...targetScope });
          if (seq !== batchSeqRef.current) return { ok: false, code: 'stale-batches' };
          if (result && result.ok === true) {
            const items = Array.isArray(result.items) ? result.items : [];
            setBatches({ items, loading: false, error: null, loadedAt: Date.now() });
            return result;
          }
          setBatches((prev) => ({ ...prev, loading: false, error: Sh51MiHostError(result, 'h-legacy-batches-failed') }));
          return result && typeof result === 'object' ? result : { ok: false, code: 'h-legacy-batches-failed' };
        } catch (error) {
          if (seq !== batchSeqRef.current) return { ok: false, code: 'stale-batches' };
          setBatches((prev) => ({ ...prev, loading: false, error: Sh51MiThrownError(error, 'h-legacy-batches-failed') }));
          return { ok: false, code: 'h-legacy-batches-failed' };
        }
      }, []);

      const initialResetKeyRef = React.useRef(resetKey);
      React.useEffect(() => {
        if (initialResetKeyRef.current === resetKey) return;
        initialResetKeyRef.current = resetKey;
        epochRef.current += 1;
        opRef.current += 1;
        busyRef.current = '';
        setBusy('');
        pendingVerificationRef.current = false;
        const hadWork = Boolean(stateRef.current.raw || stateRef.current.preview
          || stateRef.current.selected.size > 0 || stateRef.current.confirm || stateRef.current.lastResult);
        dispatch({ type: 'scope-changed', silent: !hadWork });
      }, [resetKey]);

      React.useEffect(() => {
        void loadBatches(scopeRef.current);
        return () => { batchSeqRef.current += 1; };
      }, [resetKey, loadBatches]);

      React.useEffect(() => () => {
        epochRef.current += 1;
        opRef.current += 1;
        batchSeqRef.current += 1;
        busyRef.current = '';
      }, []);

      React.useEffect(() => {
        if (!hasRegisterGuard) return undefined;
        const register = registerGuardRef.current;
        if (typeof register !== 'function') return undefined;
        try { register(editorGuardRef.current); } catch { /* the root owns guard storage */ }
        return () => {
          try { register(null); } catch { /* the root may be unmounting */ }
        };
      }, [hasRegisterGuard]);

      const confirmOpen = Boolean(state.confirm);
      const confirmExpiresAt = state.confirm?.preview?.expiresAtUtcMs;
      React.useEffect(() => {
        if (!confirmOpen) return undefined;
        setNowMs(Date.now());
        const timer = setInterval(() => setNowMs(Date.now()), 1000);
        return () => clearInterval(timer);
      }, [confirmOpen, confirmExpiresAt]);

      async function handleFileChange(event) {
        const input = event?.target ?? null;
        const file = input && input.files ? input.files[0] : null;
        if (input) { try { input.value = ''; } catch { /* file inputs can be reset */ } }
        if (!file) return;
        const currentScope = scopeRef.current;
        if (!currentScope || busyRef.current || typeof callRef.current !== 'function') return;
        epochRef.current += 1;
        const epoch = epochRef.current;
        const token = ++opRef.current;
        busyRef.current = 'read'; setBusy('read');
        let previewStarted = false;
        try {
          const read = await Sh51MiReadFile(file);
          if (epoch !== epochRef.current || opRef.current !== token) return;
          if (!read || read.ok !== true) {
            dispatch({ type: 'input-rejected', error: Sh51MiReadFailure(read || {}) });
            return;
          }
          const hadSelection = stateRef.current.selected.size > 0;
          dispatch({
            type: 'input-selected', raw: read.text,
            fileName: read.fileName || (typeof file.name === 'string' ? file.name : ''),
            fileSize: Number.isFinite(read.size) ? read.size : (Number.isFinite(file.size) ? file.size : 0),
            hadSelection,
          });
          if (typeof read.text !== 'string' || !read.text.trim()) {
            dispatch({ type: 'preview-failed', error: { code: 'legacy-copy-required', source: 'local' } });
            return;
          }
          const sourceInput = stateRef.current.sourceInput;
          busyRef.current = 'preview'; setBusy('preview');
          previewStarted = true;
          dispatch({ type: 'preview-started', repreview: false, hadSelection, preserveNotice: true });
          const result = await callRef.current('h.legacyPreview', { ...currentScope, rawText: read.text, sourceLibraryId: sourceInput });
          if (epoch !== epochRef.current || opRef.current !== token) return;
          if (result && result.ok === true) {
            pendingVerificationRef.current = false;
            dispatch({ type: 'preview-succeeded', preview: result });
          }
          else dispatch({ type: 'preview-failed', error: Sh51MiHostError(result, 'h-legacy-preview-failed') });
        } catch (error) {
          if (epoch === epochRef.current && opRef.current === token) {
            dispatch({ type: 'preview-failed', error: Sh51MiThrownError(error, previewStarted ? 'h-legacy-preview-failed' : 'file-read-failed') });
          }
        } finally {
          if (opRef.current === token) { busyRef.current = ''; setBusy(''); }
        }
      }

      async function runPrimaryPreview(repreview) {
        const currentScope = scopeRef.current; const current = stateRef.current;
        if (!currentScope || busyRef.current || typeof callRef.current !== 'function') return;
        if (typeof current.raw !== 'string' || !current.raw.trim()) {
          dispatch({ type: 'show-error', error: { code: 'legacy-copy-required', source: 'local' } });
          return;
        }
        epochRef.current += 1;
        const epoch = epochRef.current;
        const token = ++opRef.current;
        busyRef.current = 'preview'; setBusy('preview');
        const hadSelection = current.selected.size > 0;
        dispatch({ type: 'preview-started', repreview: Boolean(repreview), hadSelection, preserveNotice: false });
        try {
          const result = await callRef.current('h.legacyPreview', { ...currentScope, rawText: current.raw, sourceLibraryId: current.sourceInput });
          if (epoch !== epochRef.current || opRef.current !== token) return;
          if (result && result.ok === true) {
            pendingVerificationRef.current = false;
            dispatch({ type: 'preview-succeeded', preview: result });
          }
          else dispatch({ type: 'preview-failed', error: Sh51MiHostError(result, 'h-legacy-preview-failed') });
        } catch (error) {
          if (epoch === epochRef.current && opRef.current === token) {
            dispatch({ type: 'preview-failed', error: Sh51MiThrownError(error, 'h-legacy-preview-failed') });
          }
        } finally {
          if (opRef.current === token) { busyRef.current = ''; setBusy(''); }
        }
      }

      async function prepareImport() {
        const currentScope = scopeRef.current; const current = stateRef.current;
        if (!currentScope || busyRef.current || typeof callRef.current !== 'function') return;
        if (current.needsRepreview) {
          dispatch({ type: 'show-error', error: { code: 'repreview-required', source: 'local' } });
          return;
        }
        if (!current.selected || current.selected.size === 0) {
          dispatch({ type: 'show-error', error: { code: 'legacy-selection-empty', source: 'local' } });
          return;
        }
        if (typeof current.raw !== 'string' || !current.raw.trim()) {
          dispatch({ type: 'show-error', error: { code: 'legacy-copy-required', source: 'local' } });
          return;
        }
        if (current.confirm) return;
        const selectedIds = [...current.selected];
        const sourceInput = current.sourceInput;
        const token = ++opRef.current;
        busyRef.current = 'prepare'; setBusy('prepare');
        dispatch({ type: 'prepare-started' });
        try {
          const result = await callRef.current('h.legacyPreview', {
            ...currentScope, rawText: current.raw, sourceLibraryId: sourceInput, selectedExternalIds: selectedIds,
          });
          if (opRef.current !== token) return;
          if (!(result && result.ok === true)) {
            dispatch({ type: 'prepare-failed', error: Sh51MiHostError(result, 'h-legacy-repreview-failed') });
            return;
          }
          if (typeof result.previewId !== 'string' || !result.previewId
            || typeof result.confirmationToken !== 'string' || !result.confirmationToken) {
            dispatch({ type: 'prepare-failed', error: { code: 'preview-incomplete', source: 'local' } });
            return;
          }
          if (result.target && result.target.workspaceId && String(result.target.workspaceId) !== String(currentScope.workspaceId)) {
            dispatch({ type: 'prepare-failed', error: { code: 'preview-scope-mismatch', source: 'local' } });
            return;
          }
          if (Sh51MiNormalizeSourceId(result.sourceLibraryId) !== Sh51MiNormalizeSourceId(sourceInput)) {
            dispatch({ type: 'prepare-failed', error: { code: 'preview-source-mismatch', source: 'local' } });
            return;
          }
          if (result.authorizationRestored === true) {
            dispatch({ type: 'prepare-failed', error: { code: 'old-authorization-unexpected', source: 'local' } });
            return;
          }
          const importableIds = Sh51MiConfirmImportableIds(result, selectedIds);
          if (importableIds.length === 0) {
            dispatch({ type: 'prepare-failed', error: { code: 'selection-no-longer-importable', source: 'local' } });
            return;
          }
          let baseline = null; let baselineReady = false;
          const baselineResult = await loadBatches(currentScope);
          if (opRef.current !== token) return;
          if (baselineResult && baselineResult.ok === true && Array.isArray(baselineResult.items)) {
            baseline = baselineResult.items.map((batch) => batch && batch.id).filter((id) => typeof id === 'string');
            baselineReady = true;
          }
          const confirm = {
            preview: result, selectedIds, importableIds, requestedAt: Date.now(),
            resetKeyAt: resetKeyRef.current, workspaceId: currentScope.workspaceId,
            sourceAt: Sh51MiNormalizeSourceId(result.sourceLibraryId),
            fileName: current.fileName, fileSize: current.fileSize,
            primaryCounts: current.preview && current.preview.counts && typeof current.preview.counts === 'object' ? current.preview.counts : null,
            similarCount: Sh51MiItems(current.preview).filter((item) => Array.isArray(item.suggestions) && item.suggestions.length > 0).length,
            audience: Array.isArray(result.target?.audience) ? result.target.audience : [],
            authorizationRestored: result.authorizationRestored === true ? true : result.authorizationRestored === false ? false : null,
            batchBaseline: baseline, batchBaselineReady: baselineReady,
          };
          dispatch({ type: 'prepare-succeeded', confirm });
        } catch (error) {
          if (opRef.current === token) dispatch({ type: 'prepare-failed', error: Sh51MiThrownError(error, 'h-legacy-repreview-failed') });
        } finally {
          if (opRef.current === token) { busyRef.current = ''; setBusy(''); }
        }
      }

      async function confirmApply() {
        const currentScope = scopeRef.current; const current = stateRef.current;
        if (!currentScope || busyRef.current || typeof callRef.current !== 'function') return;
        if (current.needsRepreview) {
          dispatch({ type: 'show-error', error: { code: 'repreview-required', source: 'local' } });
          return;
        }
        const conf = current.confirm;
        const guard = Sh51MiApplyGuard(conf, {
          selectedIds: current.selected, resetKey: resetKeyRef.current, workspaceId: currentScope.workspaceId,
          sourceInput: current.sourceInput, raw: current.raw, now: Date.now(),
        });
        if (!guard.ok) {
          dispatch({ type: 'confirm-invalidated', error: { code: guard.code, source: 'local' } });
          return;
        }
        const token = ++opRef.current;
        // Synchronously entering "submitting" before the await lets the root's
        // guard block navigation/discard from the very first click.
        applyInFlightRef.current = true;
        busyRef.current = 'apply'; setBusy('apply');
        dispatch({ type: 'apply-started' });
        let result = null; let thrown = null;
        try {
          result = await callRef.current('h.legacyApply', {
            ...currentScope,
            previewId: conf.preview.previewId,
            confirmationToken: conf.preview.confirmationToken,
            rawText: current.raw,
            confirm: true,
          });
        } catch (error) { thrown = error; } finally { applyInFlightRef.current = false; }
        if (opRef.current !== token) return;
        if (!thrown && result && result.ok === true && typeof result.batchId === 'string' && result.batchId) {
          const lastResult = {
            ok: true, batchId: result.batchId,
            imported: typeof result.imported === 'number' && Number.isFinite(result.imported) ? result.imported : null,
            skipped: typeof result.skipped === 'number' && Number.isFinite(result.skipped) ? result.skipped : null,
            counts: result.counts && typeof result.counts === 'object' ? result.counts : null,
            indexCleanup: typeof result.indexCleanup === 'string' ? result.indexCleanup : null,
            fileName: conf.fileName, fileSize: conf.fileSize,
            sourceLibraryId: conf.preview.sourceLibraryId || Sh51MiNormalizeSourceId(current.sourceInput),
            selectedCount: conf.importableIds.length,
            adapterId: typeof conf.preview.adapterId === 'string' ? conf.preview.adapterId : null,
            target: conf.preview.target && typeof conf.preview.target === 'object'
              ? { workspaceId: conf.preview.target.workspaceId, audience: Array.isArray(conf.preview.target.audience) ? conf.preview.target.audience : [] }
              : null,
            audience: conf.audience, authorizationRestored: conf.authorizationRestored,
            appliedAt: Date.now(), readback: null,
          };
          pendingVerificationRef.current = false;
          busyRef.current = 'readback'; setBusy('readback');
          dispatch({ type: 'apply-succeeded', lastResult });
          let readback = null;
          try { readback = await loadBatches(currentScope); }
          catch { readback = { ok: false, code: 'h-legacy-batches-failed' }; }
          if (opRef.current !== token) return;
          let info;
          if (readback && readback.ok === true) {
            const found = (Array.isArray(readback.items) ? readback.items : []).find((batch) => batch && batch.id === result.batchId) || null;
            info = { ok: true, found: Boolean(found), batch: found, checkedAt: Date.now() };
          } else {
            info = { ok: false, found: false, checkedAt: Date.now(), error: Sh51MiHostError(readback, 'h-legacy-batches-failed') };
          }
          dispatch({ type: 'result-readback', readback: info });
          try { if (typeof onRefreshRef.current === 'function') await onRefreshRef.current(); } catch { /* refresh failure must not turn a committed import into failure */ }
          if (opRef.current === token) { busyRef.current = ''; setBusy(''); }
          return;
        }
        if (!thrown && result && result.ok === false) {
          pendingVerificationRef.current = false;
          dispatch({ type: 'apply-failed', error: Sh51MiHostError(result, 'h-legacy-apply-failed') });
          if (opRef.current === token) { busyRef.current = ''; setBusy(''); }
          return;
        }
        // Unknown outcome: never replay. Keep input and selection, clear the
        // confirmation token via reducer, read batches and refresh for readback.
        const cause = thrown ? Sh51MiThrownError(thrown, '') : null;
        pendingVerificationRef.current = true;
        busyRef.current = 'readback'; setBusy('readback');
        dispatch({ type: 'apply-unknown', error: {
          code: 'apply-result-unknown', source: thrown ? 'transport' : 'host',
          message: cause && cause.message ? cause.message : '',
        } });
        let after = null;
        try { after = await loadBatches(currentScope); }
        catch { after = { ok: false, code: 'h-legacy-batches-failed' }; }
        if (opRef.current !== token) return;
        let info;
        if (after && after.ok === true) {
          const items = Array.isArray(after.items) ? after.items : [];
          const baseline = Array.isArray(conf.batchBaseline) ? new Set(conf.batchBaseline) : null;
          const matchesDigest = (batch) => Boolean(batch && conf.preview
            && batch.fileDigest === conf.preview.fileDigest
            && batch.sourceLibraryId === conf.preview.sourceLibraryId
            && (!batch.adapterId || !conf.preview.adapterId || batch.adapterId === conf.preview.adapterId));
          if (conf.batchBaselineReady && baseline) {
            const fresh = items.filter((batch) => batch && typeof batch.id === 'string' && !baseline.has(batch.id));
            info = { ok: true, baselineReady: true, checkedAt: Date.now(), matches: fresh.filter(matchesDigest), newBatchCount: fresh.length };
          } else {
            info = { ok: true, baselineReady: false, checkedAt: Date.now(), matches: [], digestMatches: items.filter(matchesDigest) };
          }
        } else {
          info = { ok: false, baselineReady: false, checkedAt: Date.now(), error: Sh51MiHostError(after, 'h-legacy-batches-failed') };
        }
        dispatch({ type: 'unknown-readback', readback: info });
        try { if (typeof onRefreshRef.current === 'function') await onRefreshRef.current(); } catch { /* best effort */ }
        if (opRef.current === token) { busyRef.current = ''; setBusy(''); }
      }

      function handleSourceChange(event) {
        if (busyRef.current) return;
        const value = typeof event?.target?.value === 'string' ? event.target.value : '';
        epochRef.current += 1;
        dispatch({ type: 'source-changed', value });
      }

      function handleReloadBatches() {
        if (busyRef.current) return;
        void loadBatches(scopeRef.current);
      }

      const items = Sh51MiItems(state.preview);
      const counts = state.preview && state.preview.counts && typeof state.preview.counts === 'object' ? state.preview.counts : {};
      const filtered = Sh51MiFilterItems(items, state.filters.query, state.filters.status);
      const pg = Sh51MiPaginate(filtered, state.page, SH51_MI_PAGE_SIZE);
      const filteredEligible = filtered.filter(Sh51MiEligible).map((item) => item.externalId);
      const pageEligible = pg.items.filter(Sh51MiEligible).map((item) => item.externalId);
      const pageSelected = pg.items.map((item) => item.externalId).filter((id) => typeof id === 'string' && state.selected.has(id));
      const selection = Sh51MiSelectedSummary(state.selected, filteredEligible);
      const allEligibleIds = Sh51MiEligibleIds(state.preview);
      const selectedImportableNow = allEligibleIds.filter((id) => state.selected.has(id)).length;
      const locked = Boolean(busy) || !scope || !canCall;
      const previewItemsAll = items.length;
      const statusKeys = [];
      for (const status of SH51_MI_STATUSES) if (items.some((item) => item.status === status)) statusKeys.push(status);
      for (const item of items) if (typeof item.status === 'string' && item.status && !statusKeys.includes(item.status)) statusKeys.push(item.status);
      if (state.filters.status !== 'all' && !statusKeys.includes(state.filters.status)) statusKeys.push(state.filters.status);
      const statusCounts = {};
      for (const item of items) statusCounts[item.status] = (statusCounts[item.status] || 0) + 1;
      const audienceText = Array.isArray(state.preview?.target?.audience) && state.preview.target.audience.length
        ? state.preview.target.audience.join(', ') : '—';
      const authorizationText = (value) => value === false ? L('false（不继承/不恢复旧授权；旧授权保持 inactive）', 'false (old grants not inherited or restored; they stay inactive)')
        : value === true ? L('true（与安全规则不符）', 'true (conflicts with the safety rule)')
          : L('—（Host 未返回该字段；本页不写授权）', '— (field absent; this page writes no grants)');
      const authorizationShort = (value) => value === false ? L('不继承/不恢复（旧授权保持 inactive）', 'Not inherited/restored (old grants stay inactive)')
        : value === true ? L('true（与安全规则不符）', 'true (conflicts with the safety rule)')
          : L('—（Host 未返回；本页不写授权）', '— (field absent; this page writes no grants)');
      const completeText = (value) => value === true ? L('是（Host：完整副本）', 'Yes (Host: complete copy)') : value === false ? L('否', 'No') : '—';
      const cv = (value) => typeof value === 'number' && Number.isFinite(value) ? String(value)
        : (typeof value === 'boolean' ? (value ? 'true' : 'false') : '—');
      const humanBool = (value) => value === true ? L('是', 'Yes') : value === false ? L('否', 'No') : '—';
      const digestText = (value) => typeof value === 'string' && value ? `${value.slice(0, 16)}…` : '—';

      function fact(label, value) {
        return h('div', { className: 'sh51-mi-fact', key: label },
          h('dt', null, label),
          h('dd', null, value === null || value === undefined || value === '' ? '—' : value));
      }

      function keyFact(label, value, extraClass = '', useCode = false) {
        return h('div', { className: `sh51-mi-keyfact${extraClass ? ` ${extraClass}` : ''}`, key: label },
          h('dt', null, label),
          h('dd', null, useCode ? h('code', { className: 'sh51-mi-batchid' }, value) : value));
      }

      function errorBlock(error) {
        if (!error) return null;
        const label = Sh51MiErrorLabel(error.code, lang);
        const server = typeof error.message === 'string' && error.message.trim() ? Sh51MiClip(error.message, 260) : '';
        const issues = Array.isArray(error.issues) ? error.issues : [];
        return h(Sh51Note, { tone: 'error', icon: 'alert', role: 'alert' },
          h('p', { className: 'sh51-mi-errorhead' },
            h('code', { className: 'sh51-code' }, error.code || 'error'),
            label ? ` — ${label}` : ''),
          server && server !== label ? h('p', { className: 'sh51-mi-errorcopy' }, server) : null,
          issues.length ? h('ul', { className: 'sh51-mi-errorissues' },
            issues.slice(0, 8).map((issue, index) => {
              const raw = issue.code || 'issue';
              const issueLabel = Sh51MiIssueLabel(raw, lang);
              const name = issueLabel && issueLabel !== raw ? `${issueLabel} (${raw})` : raw;
              const at = issue.index === null || issue.index === undefined ? 'batch' : `#${issue.index}`;
              return h('li', { key: index },
                `${at} · ${name}${issue.externalId ? ` · ${issue.externalId}` : ''}${issue.blocking === false ? ` · ${L('非阻断警告', 'non-blocking warning')}` : ''}${issue.detail ? ` · ${issue.detail}` : ''}`);
            })) : null,
          issues.length > 8 ? h('p', { className: 'sh51-mi-errorcopy' },
            L(`仅显示前 8 条（共保留 ${issues.length} 条问题摘要）。`, `Only the first 8 are shown (${issues.length} issue summaries kept).`)) : null);
      }

      function noticeText(notice) {
        if (!notice || !notice.code) return '';
        switch (notice.code) {
          case 'scope-changed': return L('作用域或当前查看对象已变化：已清空本地输入、预览与选择；请在新作用域下重新选择文件。', 'Scope or current view changed: local input, preview and selection were cleared; choose the file again in the new scope.');
          case 'source-changed': return L('来源库标识已变化：原预览与选择已清空（原始文本仍保留）；请重新预览。', 'Source library changed: the preview and selection were cleared (raw text kept); preview again.');
          case 'input-changed-cleared': return L('已切换来源文件：原预览与选择已清空，正在请求新预览。', 'Source file changed: the previous preview and selection were cleared; requesting a fresh preview.');
          case 'repreview-cleared': return L('正在重新预览：已清空之前的预览、全部已选（包括筛选外已选）与待确认令牌；未写入任何内容。', 'Previewing again: the previous preview, all selected items (including those outside the filter) and the confirmation token were cleared; nothing was written.');
          case 'preview-ready': return notice.cleared
            ? L('预览已更新（未写入）；原选择已清空。', 'Preview refreshed (nothing written); the previous selection was cleared.')
            : L('预览完成，未写入任何内容。', 'Preview complete; nothing was written.');
          case 'confirm-ready': return L('已生成新的预览与确认令牌；尚未写入，请核对后确认。', 'A fresh preview and confirmation token were created; nothing written yet — review and confirm.');
          case 'guard-discarded': return L('已放弃本地待核对/待确认状态；已提交的导入不会被撤销，离开或重开后以 Host 批次回读为准。', 'Local pending-verification/confirmation state was discarded; a submitted import is not rolled back — after leaving or reopening, rely on the Host batch readback.');
          default: return '';
        }
      }

      function renderNotice() {
        const text = noticeText(state.notice);
        if (!text) return null;
        return h(Sh51Note, { tone: 'info', icon: 'info', role: 'status' }, text);
      }

      function busyLine() {
        if (!busy || busy === 'apply') return null;
        const text = busy === 'read' ? L('正在读取本地文件（UTF-8 校验中）…', 'Reading the local file (checking UTF-8)…')
          : busy === 'preview' ? L('正在请求 Host 预览（不写入）…', 'Requesting the Host preview (nothing written)…')
            : busy === 'prepare' ? L('正在按选中条目重新预览并生成确认令牌…', 'Previewing the selection again and creating a confirmation token…')
              : busy === 'readback' ? L('导入请求已返回，正在回读 Host 批次并刷新（不会再次提交导入）…', 'The import request returned; reading Host batches back and refreshing (no second import request)…')
                : '';
        if (!text) return null;
        return h('div', { className: 'sh51-mi-loading', role: 'status', 'aria-live': 'polite' },
          h(Sh51Spinner, { label: text, size: 16 }), h('span', { 'aria-hidden': 'true' }, text));
      }

      function submittingBanner() {
        if (busy !== 'apply') return null;
        return h(Sh51Note, { tone: 'warn', icon: 'clock', role: 'status' },
          h('div', null,
            h('p', { className: 'sh51-mi-note-title' }, L('正在提交，请稍候', 'Submitting, please wait')),
            h('p', { className: 'sh51-mi-copy' },
              L('Host 尚未返回。提交中不能离开、切换查看对象、返回、搜索跳转、放弃或关闭；重复点击会被忽略，本页只提交一次，不会自动重发。',
                'The Host has not answered yet. While submitting you cannot leave, switch the view, go back, jump via search, discard or close; repeat clicks are ignored, this page submits once and never replays automatically.'))));
      }

      function repreviewHelp() {
        if (state.selected.size === 0) {
          return L('重新预览会清空当前预览与待确认令牌（当前没有已选条目）；不会写入任何内容。',
            'Previewing again clears the current preview and confirmation token (there are no selected items); nothing is written.');
        }
        return L(`重新预览会清空当前预览、全部已选 ${state.selected.size} 条（其中筛选外已选 ${selection.outsideFilter} 条）与待确认令牌；不会写入任何内容。`,
          `Previewing again clears the current preview, all ${state.selected.size} selected item(s) (${selection.outsideFilter} outside the current filter) and the confirmation token; nothing is written.`);
      }

      function reopenBatchSummary() {
        if (state.raw || state.preview || state.confirm || state.needsRepreview || state.lastResult) return null;
        if (batches.loading || batches.error || batches.items.length === 0) return null;
        const latest = batches.items[0] || {};
        return h(Sh51Note, { tone: 'info', icon: 'archive', role: 'status' },
          L(`已按当前作用域回读 Host 权威批次 ${batches.items.length} 条；最近 ${latest.id || '—'}（${latest.status || '—'} · 导入 ${cv(latest.importedCount)} · 跳过 ${cv(latest.skippedCount)}）。离开或重开后以此为准；未找到不代表未导入。`,
            `Host authoritative batches read back for this scope: ${batches.items.length}; latest ${latest.id || '—'} (${latest.status || '—'} · imported ${cv(latest.importedCount)} · skipped ${cv(latest.skippedCount)}). After leaving or reopening, rely on this list; finding no batch does not prove an import failed.`));
      }

      function previewPanel() {
        const preview = state.preview;
        if (!preview) return null;
        const tiles = [
          { key: 'total', tone: '', label: L('条目总数', 'Total items'), value: counts.total },
          { key: 'new', tone: 'ok', label: L('可导入 new', 'New importable'), value: counts.new },
          { key: 'duplicate', tone: 'muted', label: L('原样重复', 'Duplicate'), value: counts.duplicate },
          { key: 'changed', tone: 'warn', label: L('同 ID 改文', 'Changed'), value: counts.changed },
          { key: 'conflicting', tone: 'error', label: L('冲突', 'Conflicting'), value: counts.conflicting },
          { key: 'invalid', tone: 'error', label: L('无效', 'Invalid'), value: counts.invalid },
        ];
        const facts = [
          fact(L('来源文件', 'Source file'), state.fileName ? Sh51MiClip(state.fileName, 120) : '—'),
          fact(L('大小', 'Size'), Sh51MiFormatBytes(state.fileSize)),
          fact(L('来源库', 'Source library'), preview.sourceLibraryId || '—'),
          fact(L('格式', 'Format'), preview.format || '—'),
          fact(L('摘要', 'Digest'), digestText(preview.fileDigest)),
          fact(L('适配器', 'Adapter'), `${preview.adapterId || '—'}${preview.adapterVersion !== undefined && preview.adapterVersion !== null ? ` · v${preview.adapterVersion}` : ''}`),
          fact(L('声明 / 收到', 'Declared / received'), `${preview.declaredTotal ?? '—'} / ${preview.received ?? items.length}`),
          fact(L('完整性', 'Completeness'), completeText(preview.complete)),
          fact(L('目标工作区', 'Target workspace'), preview.target?.workspaceId || '—'),
          fact(L('问题 / 警告', 'Issues / warnings'), Array.isArray(preview.issues) ? String(preview.issues.length) : '—'),
        ];
        return h(Sh51Card, { as: 'section', className: 'sh51-mi-panel', 'aria-labelledby': ids.previewTitle },
          h('div', { className: 'sh51-mi-subhead' },
            h('h3', { id: ids.previewTitle, className: 'sh51-mi-subtitle' }, L('Host 预览（未写入）', 'Host preview (nothing written)'))),
          h('div', { className: 'sh51-mi-counts' }, tiles.map((tile) => h('div', { key: tile.key, className: `sh51-mi-count${tile.tone ? ` sh51-mi-count--${tile.tone}` : ''}` },
            h('span', { className: 'sh51-mi-count-n' }, cv(tile.value)),
            h('span', { className: 'sh51-mi-count-l' }, tile.label)))),
          h('p', { className: 'sh51-mi-keyline' },
            h('strong', null, L('归属（Host 实际受众）：', 'Ownership (actual Host audience): ')), audienceText,
            ' · ',
            h('strong', null, L('旧授权：', 'Old grants: ')), authorizationShort(preview.authorizationRestored)),
          h('details', { className: 'sh51-mi-details' },
            h('summary', null, L(`来源文件与技术明细${state.fileName ? `（${Sh51MiClip(state.fileName, 48)}）` : ''}`,
              `Source file & technical details${state.fileName ? ` (${Sh51MiClip(state.fileName, 48)})` : ''}`)),
            h('dl', { className: 'sh51-mi-facts' }, facts),
            h('p', { className: 'sh51-mi-copy' },
              L('全部条目均由 Host 预览返回，本页不在本地解析或生成条目。相似建议仅提示、不合并；同 ID 改文不覆盖；重复、冲突、无效条目不可勾选。',
                'Every item comes from the Host preview; this page neither parses nor synthesizes items locally. Similarity hints are never merged; changed same-ID items are not overwritten; duplicate, conflicting and invalid items cannot be selected.'))),
          previewItemsAll === 0
            ? h('div', { style: { marginTop: '10px' } },
              h(Sh51Empty, { icon: 'memory', title: L('这个副本没有条目', 'This copy contains no items'), copy: L('Host 预览返回 0 条；不能提交导入。', 'The Host preview returned 0 items; nothing can be submitted.') }))
            : null);
      }

      function rowModel(item, index) {
        const eligible = Sh51MiEligible(item);
        const id = typeof item.externalId === 'string' ? item.externalId : '';
        const status = typeof item.status === 'string' ? item.status : '';
        const reason = Sh51MiReasonLabel(item.reason, lang);
        const checked = eligible && typeof id === 'string' && state.selected.has(id);
        const title = Sh51MiTitle(item, 96);
        const text = Sh51MiSummary(item, 180);
        const statusLabel = Sh51MiStatusLabel(status, lang);
        const chips = [];
        const suggestions = Array.isArray(item.suggestions) ? item.suggestions.slice(0, 3) : [];
        for (const suggestion of suggestions) {
          const sim = Number(suggestion?.similarity);
          const memoryId = typeof suggestion?.memoryId === 'string' ? suggestion.memoryId : '';
          chips.push({ tone: 'warn', text: L(`相似 ${Number.isFinite(sim) ? sim.toFixed(3) : '—'} · #${Sh51MiClip(memoryId, 14) || '?'}`, `Similar ${Number.isFinite(sim) ? sim.toFixed(3) : '—'} · #${Sh51MiClip(memoryId, 14) || '?'}`) });
        }
        if (suggestions.length > 0) chips.push({ tone: '', text: L('相似建议仅提示，不合并', 'Similarity hints only, never merged') });
        if (Array.isArray(item.otherLibrarySameId) && item.otherLibrarySameId.length > 0) {
          chips.push({ tone: '', text: L(`其他来源库同 ID：${Sh51MiClip(item.otherLibrarySameId.join(', '), 80)}（不同身份）`, `Same ID in other source libraries: ${Sh51MiClip(item.otherLibrarySameId.join(', '), 80)} (distinct identities)`) });
        }
        for (const code of Array.isArray(item.warnings) ? item.warnings.slice(0, 2) : []) {
          chips.push({ tone: 'warn', text: `${Sh51MiIssueLabel(code, lang)} · ${code}` });
        }
        if (status === 'invalid') {
          for (const code of Array.isArray(item.codes) ? item.codes.slice(0, 3) : []) {
            chips.push({ tone: 'err', text: `${Sh51MiIssueLabel(code, lang)} · ${code}` });
          }
        }
        const kind = typeof item.kind === 'string' && item.kind ? item.kind : '—';
        const mapped = typeof item.mappedKind === 'string' && item.mappedKind ? item.mappedKind : '';
        const kindText = mapped && mapped !== kind ? `${kind} → ${mapped}` : kind;
        const checkboxAria = L(`选择条目 ${id || `#${item.index ?? index}`}：${title}（${statusLabel}${reason ? '，' + reason : ''}）`,
          `Select item ${id || `#${item.index ?? index}`}: ${title} (${statusLabel}${reason ? ', ' + reason : ''})`);
        return { item, index, eligible, id, status, title, text, statusLabel, reason, checked, chips, kindText, checkboxAria };
      }

      function chipsNode(chips, keyPrefix) {
        if (!chips.length) return h('span', { className: 'sh51-muted' }, '—');
        return h('div', { className: 'sh51-mi-hints' },
          chips.map((chip, index) => h('span', { key: `${keyPrefix}-${index}`, className: `sh51-mi-chip${chip.tone ? ` sh51-mi-chip--${chip.tone}` : ''}` }, chip.text)));
      }

      function previewTable(rows) {
        return h('div', { className: 'sh51-mi-tablewrap' },
          h('table', { className: 'sh51-mi-table', 'aria-describedby': ids.previewTitle },
            h('caption', { className: 'sh51-visually-hidden' },
              L('Host 预览条目；仅 new 且可勾选的条目可以选中', 'Host preview items; only new selectable items can be chosen')),
            h('thead', null, h('tr', null,
              h('th', { scope: 'col', className: 'sh51-mi-th-check' }, h('span', { className: 'sh51-visually-hidden' }, L('选择', 'Select'))),
              h('th', { scope: 'col' }, L('外部 ID', 'External ID')),
              h('th', { scope: 'col' }, L('标题 / 内容摘要', 'Title / content summary')),
              h('th', { scope: 'col' }, L('类型', 'Kind')),
              h('th', { scope: 'col' }, L('受众', 'Audience')),
              h('th', { scope: 'col' }, L('状态', 'Status')),
              h('th', { scope: 'col' }, L('相似 / 重复提示', 'Similarity / duplicate hints')))),
            h('tbody', null, rows.map((row) => h('tr', { key: `${row.index}-${row.id || 'none'}` },
              h('td', { className: 'sh51-mi-td-check' },
                h('input', {
                  type: 'checkbox', className: 'sh51-mi-check', checked: row.checked, disabled: !row.eligible || locked || state.needsRepreview,
                  'aria-label': row.checkboxAria,
                  title: row.eligible ? '' : (row.reason || L('只有 new 且可勾选的条目可以选中', 'Only new selectable items can be chosen')),
                  onChange: (event) => dispatch({ type: 'selection-toggle', id: row.id, checked: event.target.checked }),
                })),
              h('td', null, h('span', { className: 'sh51-mi-idtext' }, row.id ? Sh51MiClip(row.id, 80) : L('（无外部 ID）', '(no external id)'))),
              h('td', null,
                h('p', { className: 'sh51-mi-titletext' }, row.title),
                row.text && row.text !== row.title ? h('p', { className: 'sh51-mi-summarytext' }, row.text) : null),
              h('td', null, row.kindText),
              h('td', null, audienceText),
              h('td', null, h('div', { className: 'sh51-mi-status' },
                h(Sh51Badge, { tone: Sh51MiStatusTone(row.status) }, row.statusLabel),
                row.reason ? h('p', { className: 'sh51-mi-reason' }, row.reason) : null)),
              h('td', null, chipsNode(row.chips, `t-${row.index}`)))))));
      }

      function previewCards(rows) {
        return h('div', { className: 'sh51-mi-cards' },
          rows.map((row) => h('article', { key: `${row.index}-${row.id || 'none'}`, className: 'sh51-mi-card' },
            h('div', { className: 'sh51-mi-card-top' },
              h('input', {
                type: 'checkbox', className: 'sh51-mi-check', checked: row.checked, disabled: !row.eligible || locked || state.needsRepreview,
                'aria-label': row.checkboxAria,
                title: row.eligible ? '' : (row.reason || L('只有 new 且可勾选的条目可以选中', 'Only new selectable items can be chosen')),
                onChange: (event) => dispatch({ type: 'selection-toggle', id: row.id, checked: event.target.checked }),
              }),
              h('div', { className: 'sh51-mi-card-main' },
                h('div', { className: 'sh51-mi-card-idrow' },
                  h('span', { className: 'sh51-mi-idtext' }, row.id ? Sh51MiClip(row.id, 80) : L('（无外部 ID）', '(no external id)')),
                  h(Sh51Badge, { tone: Sh51MiStatusTone(row.status) }, row.statusLabel)),
                h('p', { className: 'sh51-mi-card-title' }, row.title),
                row.text && row.text !== row.title ? h('p', { className: 'sh51-mi-card-text' }, row.text) : null,
                h('div', { className: 'sh51-mi-card-meta' },
                  h(Sh51Badge, { tone: 'outline' }, `${L('类型', 'Kind')}: ${row.kindText}`),
                  h(Sh51Badge, { tone: 'outline' }, `${L('受众', 'Audience')}: ${audienceText}`)),
                row.reason ? h('p', { className: 'sh51-mi-reason' }, row.reason) : null,
                chipsNode(row.chips, `c-${row.index}`))))));
      }

      function previewList() {
        if (!state.preview) return null;
        const rows = pg.items.map((item, index) => rowModel(item, pg.start + index));
        if (previewItemsAll === 0) return null;
        return h('div', null,
          h('div', { className: 'sh51-mi-toolbar' },
            h('div', { className: 'sh51-field' },
              h('label', { className: 'sh51-label', htmlFor: ids.search }, L('筛选（外部 ID / 标题 / 文本 / 类型 / 状态码）', 'Filter (external ID / title / text / kind / status codes)')),
              h('input', { id: ids.search, className: 'sh51-input', type: 'search', value: state.filters.query,
                placeholder: L('例如：old-1、桂花、duplicate', 'For example: old-1, tea, duplicate'),
                onChange: (event) => dispatch({ type: 'filters-changed', query: event.target.value }) })),
            h('div', { className: 'sh51-field sh51-field--status' },
              h('label', { className: 'sh51-label', htmlFor: ids.status }, L('状态筛选', 'Status filter')),
              h('select', { id: ids.status, className: 'sh51-select', value: state.filters.status,
                onChange: (event) => dispatch({ type: 'filters-changed', status: event.target.value }) },
                h('option', { value: 'all' }, `${L('全部状态', 'All statuses')} (${items.length})`),
                statusKeys.map((status) => h('option', { key: status, value: status }, `${Sh51MiStatusLabel(status, lang)} (${statusCounts[status] || 0})`)))),
            (state.filters.query || state.filters.status !== 'all')
              ? h(Sh51Button, { variant: 'quiet', size: 'sm', onClick: () => dispatch({ type: 'filters-changed', query: '', status: 'all' }) }, L('清除筛选', 'Clear filters'))
              : null),
          h('div', { className: 'sh51-mi-selbar' },
            h('p', { className: 'sh51-mi-selcount', role: 'status', 'aria-live': 'polite' },
              h('strong', null, L(`已选 ${selection.total} 条（仅 new）`, `${selection.total} selected (new only)`)),
              h('span', null, ` · ${L(`筛选外已选 ${selection.outsideFilter} 条`, `${selection.outsideFilter} selected outside the current filter`)}`)),
            h('div', { className: 'sh51-row' },
              h(Sh51Button, { size: 'sm', disabled: locked || state.needsRepreview || pageEligible.length === 0 || pageEligible.every((id) => state.selected.has(id)),
                onClick: () => dispatch({ type: 'selection-add', ids: pageEligible }) },
                L(`本页全选（${pageEligible.length}）`, `Select this page (${pageEligible.length})`)),
              h(Sh51Button, { size: 'sm', disabled: locked || pageSelected.length === 0,
                onClick: () => dispatch({ type: 'selection-remove', ids: pageSelected }) }, L('取消本页', 'Unselect this page')),
              h(Sh51Button, { size: 'sm', disabled: locked || state.needsRepreview || filteredEligible.length === 0 || filteredEligible.every((id) => state.selected.has(id)),
                onClick: () => dispatch({ type: 'selection-add', ids: filteredEligible }) },
                L(`全部匹配选中（${filteredEligible.length}）`, `Select all matching (${filteredEligible.length})`)),
              h(Sh51Button, { size: 'sm', variant: 'quiet', disabled: locked || (state.selected.size === 0 && !state.confirm),
                onClick: () => dispatch({ type: 'selection-clear' }) }, L('清空选择', 'Clear selection')))),
          selection.total > 0 && selectedImportableNow === 0
            ? h(Sh51Note, { tone: 'warn', icon: 'alert' }, L('已选 ID 在当前预览中都不是 new 且可勾选的条目；请清空后重新选择。', 'None of the selected IDs are new and selectable in the current preview; clear and choose again.'))
            : null,
          counts.new === 0
            ? h('div', { style: { marginBottom: '10px' } },
              h(Sh51Note, { tone: 'warn', icon: 'alert' }, L('此预览没有可导入的 new 条目：重复、改文、冲突、无效条目都不能提交；如需导入请更换副本或来源库。', 'This preview has no importable new items: duplicate, changed, conflicting and invalid items cannot be submitted; use another copy or source library if needed.')))
            : null,
          h('div', { className: 'sh51-mi-actions' },
            h(Sh51Button, {
              variant: 'primary', icon: 'upload',
              disabled: locked || !state.preview || state.selected.size === 0 || selectedImportableNow === 0 || Boolean(state.confirm) || state.needsRepreview || !state.raw,
              onClick: () => void prepareImport(),
            }, L(`预览/导入选中（${selection.total} 条）`, `Preview / import selected (${selection.total})`)),
            state.confirm
              ? h('span', { className: 'sh51-help' }, L('已生成确认预览，请在上方确认区核对确认或返回修改选择。', 'A confirmation preview is waiting in the confirm area above; review and confirm or go back to change the selection.'))
              : h('span', { className: 'sh51-help' },
                state.needsRepreview ? L('上次导入结果待核对：需先重新预览确认状态后才能再次提交。', 'The previous import result is pending verification: preview again before any further submit.')
                  : selection.total === 0 ? L('零选中禁止提交：请先勾选 new 条目。', 'An empty selection cannot be submitted: select new items first.')
                    : L(`将请求一次新的 Host 预览并生成确认令牌；尚未写入。`, 'This requests a fresh Host preview and a confirmation token; nothing is written yet.'))),
          filtered.length === 0
            ? h(Sh51Empty, { icon: 'filter', title: L('当前筛选没有匹配条目', 'No items match the current filter'),
              copy: L(`共 ${items.length} 条，当前筛选为 0 条。清空或调整筛选后继续；已选 ${selection.total} 条（筛选外 ${selection.outsideFilter} 条）。`,
                `${items.length} items in total, 0 match the current filter. Clear or adjust the filter; ${selection.total} selected (${selection.outsideFilter} outside the filter).`) },
              h('div', { style: { marginTop: '10px' } },
                h(Sh51Button, { size: 'sm', onClick: () => dispatch({ type: 'filters-changed', query: '', status: 'all' }) }, L('清除筛选', 'Clear filters'))))
            : h('div', null, previewTable(rows), previewCards(rows)),
          h('nav', { className: 'sh51-mi-pager', 'aria-label': L('预览分页', 'Preview pagination') },
            h('p', { className: 'sh51-mi-pageinfo', role: 'status' },
              L(`共 ${pg.total} 条 · 第 ${pg.page} / ${pg.pageCount} 页 · 每页 ${pg.pageSize} 条（前端分页，不是服务端限流）`,
                `${pg.total} items · page ${pg.page} / ${pg.pageCount} · ${pg.pageSize} per page (front-end paging only, not server throttling)`)),
            h('div', { className: 'sh51-mi-pagebtns' },
              h(Sh51Button, { size: 'sm', icon: 'chevron-left', disabled: pg.page <= 1,
                onClick: () => dispatch({ type: 'page-changed', page: Math.max(1, pg.page - 1) }) }, L('上一页', 'Previous')),
              h(Sh51Button, { size: 'sm', disabled: pg.pageCount === 0 || pg.page >= pg.pageCount,
                onClick: () => dispatch({ type: 'page-changed', page: pg.page + 1 }) },
                L('下一页', 'Next'), h(Sh51Icon, { name: 'chevron-right', size: 14 })))),
          h('p', { className: 'sh51-mi-copy' },
            L('选择跨页保留（按稳定 externalId 的 Set）；切换来源库、切换文件、重新预览或作用域/当前查看对象变化时清空并提示。',
              'Selection is kept across pages (a Set keyed by stable externalId); it is cleared with a notice when the source library, file, preview or scope/current view changes.')));
      }

      function confirmPanel() {
        const conf = state.confirm;
        if (!conf) return null;
        const preview = conf.preview || {};
        const freshItems = Sh51MiItems(preview);
        const selectedSet = new Set(Array.isArray(conf.selectedIds) ? conf.selectedIds : []);
        const importableItems = freshItems.filter((item) => selectedSet.has(item.externalId) && Sh51MiEligible(item));
        const droppedItems = freshItems.filter((item) => selectedSet.has(item.externalId) && !Sh51MiEligible(item));
        const freshIds = new Set(freshItems.map((item) => item.externalId).filter((id) => typeof id === 'string'));
        const missingIds = (Array.isArray(conf.selectedIds) ? conf.selectedIds : []).filter((id) => !freshIds.has(id));
        const importableCount = Array.isArray(conf.importableIds) ? conf.importableIds.length : importableItems.length;
        const expiresAt = Number(preview.expiresAtUtcMs);
        const expired = Number.isFinite(expiresAt) && nowMs > expiresAt;
        const primary = conf.primaryCounts && typeof conf.primaryCounts === 'object' ? conf.primaryCounts : {};
        const confirmAudience = Array.isArray(preview.target?.audience) && preview.target.audience.length
          ? preview.target.audience.join(', ')
          : (Array.isArray(conf.audience) && conf.audience.length ? conf.audience.join(', ') : '—');
        const facts = [
          fact(L('来源文件', 'Source file'), conf.fileName ? Sh51MiClip(conf.fileName, 120) : '—'),
          fact(L('大小', 'Size'), Sh51MiFormatBytes(conf.fileSize)),
          fact(L('来源库', 'Source library'), preview.sourceLibraryId || '—'),
          fact(L('格式', 'Format'), preview.format || '—'),
          fact(L('摘要', 'Digest'), digestText(preview.fileDigest)),
          fact(L('适配器', 'Adapter'), `${preview.adapterId || '—'}${preview.adapterVersion !== undefined && preview.adapterVersion !== null ? ` · v${preview.adapterVersion}` : ''}`),
          fact(L('目标工作区', 'Target workspace'), preview.target?.workspaceId || conf.workspaceId || '—'),
          fact(L('已有状态（主预览）', 'Existing statuses (first preview)'),
            `${L('重复', 'Duplicate')} ${cv(primary.duplicate)} · ${L('改文', 'Changed')} ${cv(primary.changed)} · ${L('冲突', 'Conflicting')} ${cv(primary.conflicting)} · ${L('无效', 'Invalid')} ${cv(primary.invalid)}`),
          fact(L('相似建议', 'Similarity hints'), L(`${cv(conf.similarCount)} 条有建议（仅提示，不合并）`, `${cv(conf.similarCount)} item(s) have hints (hints only, never merged)`)),
          fact(L('预览有效期至', 'Preview valid until'), Sh51MiFormatTime(expiresAt)),
        ];
        return h(Sh51Card, { as: 'section', className: 'sh51-mi-confirm', 'aria-labelledby': ids.confirmTitle },
          h('div', { className: 'sh51-mi-subhead' },
            h('h3', { id: ids.confirmTitle, className: 'sh51-mi-subtitle' }, L('确认导入（先核对，尚未写入）', 'Confirm import (review first; nothing written yet)')),
            h(Sh51Badge, { tone: expired ? 'warn' : 'brand', icon: expired ? 'alert' : 'shield' },
              expired ? L('预览已过期', 'Preview expired') : L('等待确认', 'Awaiting confirmation'))),
          h('dl', { className: 'sh51-mi-keyfacts' },
            keyFact(L('已选总数', 'Selected total'), L(`${selectedSet.size} 条`, String(selectedSet.size))),
            keyFact(L('筛选外已选（当前筛选）', 'Selected outside the current filter'), L(`${selection.outsideFilter} 条`, String(selection.outsideFilter))),
            keyFact(L('新预览可导入', 'Importable in fresh preview'), L(`${importableCount} 条`, String(importableCount))),
            keyFact(L('归属（Host 实际受众）', 'Ownership (actual Host audience)'), confirmAudience),
            keyFact(L('旧授权', 'Old grants'), authorizationShort(conf.authorizationRestored), 'sh51-mi-keyfact--auth')),
          expired
            ? h('div', { style: { marginTop: '10px' } },
              h(Sh51Note, { tone: 'warn', icon: 'clock' }, L('预览已过期：确认按钮已禁用。请返回修改选择后重新预览；不会重放旧确认令牌。', 'The preview expired: confirming is disabled. Go back and preview again; the old confirmation token is never replayed.')))
            : null,
          droppedItems.length > 0
            ? h('div', { style: { marginTop: '8px' } },
              h('p', { className: 'sh51-mi-copy sh51-mi-copy--strong' }, L(`以下 ${droppedItems.length} 条已不再是可导入的 new 条目（不会写入）：`, `These ${droppedItems.length} selected item(s) are no longer importable new items (none will be written):`)),
              h('ul', { className: 'sh51-mi-errorissues' }, droppedItems.slice(0, 10).map((item) => h('li', { key: `drop-${item.index}-${item.externalId || 'none'}` },
                `${Sh51MiClip(item.externalId || L('（无外部 ID）', '(no external id)'), 60)} · ${Sh51MiStatusLabel(item.status, lang)}${Sh51MiReasonLabel(item.reason, lang) ? ` · ${Sh51MiReasonLabel(item.reason, lang)}` : ''}`))),
              droppedItems.length > 10 ? h('p', { className: 'sh51-mi-copy' }, L('仅显示前 10 条不可导入项。', 'Only the first 10 non-importable items are shown.')) : null)
            : null,
          missingIds.length > 0
            ? h('p', { className: 'sh51-mi-copy' }, L(`注意：${missingIds.length} 个已选 ID 未出现在新预览中（不会写入）。请返回修改选择后重新预览。`, `Note: ${missingIds.length} selected ID(s) are absent from the fresh preview (none will be written). Go back, adjust and preview again.`))
            : null,
          h('p', { className: 'sh51-mi-copy' },
            L('只导入新预览中仍为 new 且可勾选的条目；原样重复、同 ID 改文、冲突、无效与未选中的条目不写入、不合并、不覆盖。相似建议仅提示，不合并。',
              'Only items still new and selectable in the fresh preview are imported; duplicate, changed, conflicting, invalid and unselected items are not written, merged or overwritten. Similarity hints never merge.')),
          h('div', { className: 'sh51-mi-actions' },
            h(Sh51Button, { variant: 'primary', icon: 'check', disabled: locked || expired || importableCount === 0,
              onClick: () => void confirmApply() },
            busy === 'apply' ? L('正在提交，请稍候…', 'Submitting, please wait…') : L(`确认导入 ${importableCount} 条`, `Confirm import of ${importableCount} item(s)`)),
            h(Sh51Button, { variant: 'quiet', disabled: locked, onClick: () => dispatch({ type: 'confirm-cancel' }) },
              L('返回修改选择（不写入）', 'Back to selection (write nothing)'))),
          h('details', { className: 'sh51-mi-details' },
            h('summary', null, L('处理规则与归属说明', 'Rules and ownership notes')),
            h('p', { className: 'sh51-mi-copy' },
              L('原样重复、同 ID 改文、冲突、无效与本次未选中的条目都不导入、不合并、不覆盖。默认按 Host 预览的 target.audience 归属（本页不传受众，Host 默认 owner）；不写 ownerId、不恢复旧授权（旧授权保持 inactive）；未认领不向任何个体/鱼开放。',
                'Duplicate, changed, conflicting, invalid and unselected items are not imported, merged or overwritten. Ownership follows the Host preview target.audience (this page sends no audience; the Host default is owner); no ownerId is written and old grants are never restored (they stay inactive); nothing is opened to any individual or fish before a separate claim.')),
            h('p', { className: 'sh51-mi-copy' },
              L('仅点击“确认导入”会调用一次 h.legacyApply，并携带 previewId、confirmationToken、rawText 与 confirm:true；提交中不能离开、切换、返回或放弃，双击/在途请求会被忽略，结果未知时不会自动重放。',
                'Only “Confirm import” calls h.legacyApply, once, with previewId, confirmationToken, rawText and confirm:true; while submitting you cannot leave, switch, go back or discard, double-clicks/in-flight requests are ignored, and an unknown outcome is never replayed.'))),
          importableItems.length > 0
            ? h('details', { className: 'sh51-mi-details' },
              h('summary', null, L(`将导入的条目（前 ${Math.min(importableItems.length, 50)} / ${importableItems.length} 条）`, `Items to import (first ${Math.min(importableItems.length, 50)} of ${importableItems.length})`)),
              h('ul', { className: 'sh51-mi-selectedlist', 'aria-label': L('将导入的条目', 'Items to import') },
                importableItems.slice(0, 50).map((item) => h('li', { key: `keep-${item.index}-${item.externalId}`, className: 'sh51-mi-selecteditem' },
                  h('code', null, Sh51MiClip(item.externalId, 60)),
                  h('span', { className: 'sh51-strong' }, Sh51MiTitle(item, 80)),
                  h('span', { className: 'sh51-muted' }, `${typeof item.kind === 'string' && item.kind ? item.kind : '—'} · ${Sh51MiStatusLabel(item.status, lang)}`)))),
              importableItems.length > 50 ? h('p', { className: 'sh51-mi-copy' }, L(`其余 ${importableItems.length - 50} 条未逐条列出；导入数量与结果以 Host 返回为准。`, `The remaining ${importableItems.length - 50} item(s) are not listed; counts and results come from the Host.`)) : null)
            : null,
          h('details', { className: 'sh51-mi-details' },
            h('summary', null, L(`来源文件与技术明细${conf.fileName ? `（${Sh51MiClip(conf.fileName, 48)}）` : ''}`,
              `Source file & technical details${conf.fileName ? ` (${Sh51MiClip(conf.fileName, 48)})` : ''}`)),
            h('dl', { className: 'sh51-mi-facts' }, facts)));
      }

      function resultPanel() {
        const result = state.lastResult;
        if (!result) return null;
        const readback = result.readback;
        let readbackNode = null;
        if (!readback) {
          readbackNode = h('p', { className: 'sh51-mi-loading', role: 'status' },
            h(Sh51Spinner, { label: L('正在回读导入批次…', 'Reading back import batches…'), size: 14 }),
            h('span', { 'aria-hidden': 'true' }, L('正在回读导入批次…', 'Reading back import batches…')));
        } else if (!readback.ok) {
          readbackNode = h('div', { style: { marginTop: '8px' } },
            h(Sh51Note, { tone: 'warn', icon: 'alert' },
              h('div', null,
                h('p', { className: 'sh51-mi-note-title' }, L('批次回读失败（导入结果仍以 Host 返回为准）', 'Batch readback failed (the Host apply result still stands)')),
                errorBlock(readback.error || { code: 'h-legacy-batches-failed', source: 'host' }))));
        } else if (readback.found) {
          const batch = readback.batch || {};
          readbackNode = h('div', { style: { marginTop: '8px' } },
            h(Sh51Note, { tone: 'ok', icon: 'check', role: 'status' },
              L(`批次回读：已找到 ${result.batchId}（状态 ${batch.status || '—'} · 导入 ${cv(batch.importedCount)} · 跳过 ${cv(batch.skippedCount)} · appliedAt ${Sh51MiFormatIso(batch.appliedAt)}）。`,
                `Batch readback: found ${result.batchId} (status ${batch.status || '—'} · imported ${cv(batch.importedCount)} · skipped ${cv(batch.skippedCount)} · appliedAt ${Sh51MiFormatIso(batch.appliedAt)}).`)));
        } else {
          readbackNode = h('div', { style: { marginTop: '8px' } },
            h(Sh51Note, { tone: 'warn', icon: 'alert', role: 'status' },
              L('批次回读暂未找到该批次（Host 可能仍在写入索引）；结果以 Host 返回为准，请稍后“回读批次”核对。',
                'The batch was not found in the readback yet (the Host may still be updating); the Host result stands — reload batches later to verify.')));
        }
        const hostCounts = result.counts && typeof result.counts === 'object'
          ? `${L('选中', 'selected')} ${cv(result.counts.selected)} · ${L('有效', 'valid')} ${cv(result.counts.valid)} · ${L('总数', 'total')} ${cv(result.counts.total)}`
          : '—';
        const resultAudience = Array.isArray(result.audience) && result.audience.length
          ? result.audience.join(', ')
          : (Array.isArray(result.target?.audience) && result.target.audience.length ? result.target.audience.join(', ') : '—');
        const facts = [
          fact(L('索引清理', 'Index cleanup'), result.indexCleanup || '—'),
          fact(L('来源库', 'Source library'), result.sourceLibraryId || '—'),
          fact(L('来源文件', 'Source file'), result.fileName ? Sh51MiClip(result.fileName, 120) : '—'),
          fact(L('本次选中', 'Selected this round'), cv(result.selectedCount)),
          fact(L('Host 计数', 'Host counts'), hostCounts),
          fact(L('目标工作区', 'Target workspace'), result.target?.workspaceId || '—'),
          fact(L('完成时间', 'Completed at'), Sh51MiFormatTime(result.appliedAt)),
          fact(L('适配器', 'Adapter'), result.adapterId || '—'),
        ];
        return h(Sh51Card, { as: 'section', className: 'sh51-mi-result', 'aria-labelledby': ids.resultTitle },
          h('div', { className: 'sh51-mi-subhead' },
            h('h3', { id: ids.resultTitle, className: 'sh51-mi-subtitle' }, L('导入完成（Host 返回的真实结果）', 'Import complete (real Host result)')),
            h(Sh51Badge, { tone: 'ok', icon: 'check' }, L('已提交一次', 'Submitted once'))),
          h('p', { className: 'sh51-mi-result-lead', role: 'status' },
            L(`Host 返回 ok；导入 ${cv(result.imported)} 条、跳过 ${cv(result.skipped)} 条，批次 ${result.batchId}。本页没有再次提交。`,
              `Host returned ok; imported ${cv(result.imported)}, skipped ${cv(result.skipped)}, batch ${result.batchId}. This page did not submit again.`)),
          h('dl', { className: 'sh51-mi-keyfacts sh51-mi-keyfacts--result' },
            keyFact(L('批次', 'Batch'), result.batchId, '', true),
            keyFact(L('导入', 'Imported'), L(`${cv(result.imported)} 条`, cv(result.imported))),
            keyFact(L('跳过', 'Skipped'), L(`${cv(result.skipped)} 条`, cv(result.skipped))),
            keyFact(L('归属（Host 实际受众）', 'Ownership (actual Host audience)'), resultAudience),
            keyFact(L('旧授权', 'Old grants'), authorizationShort(result.authorizationRestored), 'sh51-mi-keyfact--auth')),
          readbackNode,
          h('details', { className: 'sh51-mi-details' },
            h('summary', null, L('技术明细', 'Technical details')),
            h('dl', { className: 'sh51-mi-facts' }, facts)),
          h('p', { className: 'sh51-mi-copy' },
            L('后续：撤销批次、查看 H 条目与旧资料认领（legacyClaim）请走旧 H 面板或其入口；认领是独立流程，不授予权限。本页不写 ownerId、不恢复旧授权；旧授权保持 inactive，未认领不向鱼开放。',
              'Next: use the legacy H panel or its entry points for batch undo, H entries and legacy claims (legacyClaim); a claim is a separate flow that grants no permissions. This page writes no ownerId and restores no old grants; they stay inactive and nothing is opened to fish before a claim.')));
      }

      function unknownReadbackPanel() {
        if (!state.needsRepreview) return null;
        const info = state.unknownReadback;
        const title = L('结果待核对，离开不会撤销', 'Result pending verification; leaving will not undo it');
        const explain = L('导入结果未知：本页不会自动重发，也不凭界面推断失败；离开或重开不会撤销已提交内容，重开后以 Host 权威批次为准。',
          'Import result unknown: this page never replays automatically and never infers failure from the UI; leaving or reopening does not roll back submitted content, and the next open reads the authoritative Host batches.');
        if (!info) {
          return h(Sh51Card, { as: 'section', className: 'sh51-mi-panel', role: 'region', 'aria-label': L('导入结果待核对：批次回读', 'Import result pending verification: batch readback') },
            h(Sh51Note, { tone: 'warn', icon: 'clock', role: 'status' },
              h('div', null,
                h('p', { className: 'sh51-mi-note-title' }, title),
                h('p', { className: 'sh51-mi-copy' }, explain),
                h('p', { className: 'sh51-mi-loading' },
                  h(Sh51Spinner, { label: L('正在回读批次以核对导入结果…', 'Reading batches back to verify the import result…'), size: 14 }),
                  h('span', { 'aria-hidden': 'true' }, L('正在按原目标回读批次以核对导入结果…', 'Reading batches for the original target to verify the import result…'))))));
        }
        const lines = [];
        if (!info.ok) {
          lines.push(L(`批次回读失败：${info.error?.code || 'h-legacy-batches-failed'}。无法据此判断本次是否写入；请不要立即重复提交，先重新预览确认当前状态。`,
            `Batch readback failed: ${info.error?.code || 'h-legacy-batches-failed'}. This cannot tell whether the import was written; do not resubmit; preview again to confirm the current state.`));
          if (info.error?.message) lines.push(info.error.message);
        } else if (info.baselineReady) {
          if (Array.isArray(info.matches) && info.matches.length > 0) {
            lines.push(L('回读发现自生成确认预览以来新增的匹配批次（可能是本次提交；请以批次与 H 列表核对）：',
              'Readback found matching batch(es) created since the confirmation preview (possibly this submit; verify against the batch and H list):'));
            for (const batch of info.matches.slice(0, 5)) {
              lines.push(`${batch.id} · ${batch.status || '—'} · ${L('导入', 'imported')} ${cv(batch.importedCount)} · ${L('跳过', 'skipped')} ${cv(batch.skippedCount)} · ${Sh51MiFormatIso(batch.createdAt)}`);
            }
          } else {
            lines.push(L('自生成确认预览以来没有发现匹配的新批次。本次提交可能未写入、仍在处理，或未产生可匹配的批次；请不要立即重复提交，先重新预览确认当前状态。',
              'No matching new batch was found since the confirmation preview. This submit may not have been written, may still be processing, or may not have produced a match; do not resubmit; preview again to confirm the current state.'));
          }
        } else {
          const matches = Array.isArray(info.digestMatches) ? info.digestMatches : [];
          lines.push(L('生成确认预览时没有可用的批次基线，回读只能按摘要/来源匹配，无法判定是否本次新增：',
            'No usable batch baseline existed when the confirmation preview was created; readback can only match by digest/source and cannot tell whether a batch is new:'));
          if (matches.length === 0) lines.push(L('未发现摘要匹配的批次。', 'No batch with a matching digest was found.'));
          for (const batch of matches.slice(0, 5)) {
            lines.push(`${batch.id} · ${batch.status || '—'} · ${L('导入', 'imported')} ${cv(batch.importedCount)} · ${Sh51MiFormatIso(batch.createdAt)}`);
          }
        }
        return h(Sh51Card, { as: 'section', className: 'sh51-mi-panel', role: 'region', 'aria-label': L('导入结果待核对：批次回读', 'Import result pending verification: batch readback') },
          h(Sh51Note, { tone: 'warn', icon: 'alert', role: 'status' },
            h('div', null,
              h('p', { className: 'sh51-mi-note-title' }, title),
              h('p', { className: 'sh51-mi-copy' }, explain),
              h('ul', { className: 'sh51-mi-bullets' }, lines.map((line, index) => h('li', { key: index }, line))))),
          h('div', { className: 'sh51-mi-actions' },
            h(Sh51Button, { variant: 'primary', icon: 'refresh', disabled: locked || !state.raw, onClick: () => void runPrimaryPreview(true) },
              L('重新预览以核对状态（清空选择）', 'Preview again to verify (clears selection)')),
            h(Sh51Button, { variant: 'quiet', icon: 'refresh', disabled: !scope || !canCall || Boolean(busy) || batches.loading,
              onClick: handleReloadBatches }, L('回读批次', 'Reload batches'))),
          h('p', { className: 'sh51-mi-copy' }, repreviewHelp()));
      }

      function batchesPanel() {
        const highlight = new Set();
        if (state.lastResult && state.lastResult.batchId) highlight.add(state.lastResult.batchId);
        if (state.unknownReadback && Array.isArray(state.unknownReadback.matches)) {
          for (const batch of state.unknownReadback.matches) if (batch && batch.id) highlight.add(batch.id);
        }
        return h(Sh51Card, { as: 'section', className: 'sh51-mi-panel', 'aria-labelledby': ids.batchesTitle },
          h('div', { className: 'sh51-mi-subhead' },
            h('h3', { id: ids.batchesTitle, className: 'sh51-mi-subtitle' }, L('导入批次（只读回读）', 'Import batches (read-only readback)')),
            h(Sh51Button, { size: 'sm', variant: 'quiet', icon: 'refresh', disabled: !scope || !canCall || Boolean(busy) || batches.loading,
              onClick: handleReloadBatches }, batches.loading ? L('读取中…', 'Loading…') : L('回读批次', 'Reload batches'))),
          batches.error ? errorBlock(batches.error) : null,
          batches.items.length === 0
            ? h('p', { className: 'sh51-mi-copy' }, batches.loading
              ? L('正在读取批次…', 'Loading batches…')
              : L('当前工作区暂无导入批次。', 'No import batches in this workspace yet.'))
            : h('ul', { className: 'sh51-mi-batchlist' }, batches.items.map((batch, index) => {
              const batchId = typeof batch?.id === 'string' ? batch.id : '';
              const audience = Array.isArray(batch?.targetAudience) && batch.targetAudience.length ? batch.targetAudience.join(', ') : '—';
              return h('li', { key: batchId || `batch-${index}`, className: 'sh51-mi-batch' },
                h('div', { className: 'sh51-mi-batch-top' },
                  h('code', { className: 'sh51-mi-batchid' }, batchId || '—'),
                  h(Sh51Badge, { tone: Sh51MiBatchTone(batch?.status) }, typeof batch?.status === 'string' && batch.status ? batch.status : '—'),
                  highlight.has(batchId) ? h(Sh51Badge, { tone: 'brand', icon: 'check' }, L('本次 / 回读匹配', 'This import / readback match')) : null),
                h('p', { className: 'sh51-mi-batchline' },
                  `${L('来源', 'Source')}: ${batch?.sourceLibraryId || '—'} · ${L('导入', 'Imported')} ${cv(batch?.importedCount)} · ${L('跳过', 'Skipped')} ${cv(batch?.skippedCount)} · ${L('受众', 'Audience')} ${audience}`),
                h('p', { className: 'sh51-mi-batchline' },
                  `${L('适配器', 'Adapter')}: ${batch?.adapterId || '—'} · ${L('策略', 'Policy')} ${batch?.policyVersion ?? '—'} · ${L('摘要', 'Digest')} ${digestText(batch?.fileDigest)}`),
                h('p', { className: 'sh51-mi-batchline' },
                  `${L('创建', 'Created')} ${Sh51MiFormatIso(batch?.createdAt)} · ${L('应用', 'Applied')} ${Sh51MiFormatIso(batch?.appliedAt)} · ${L('撤销', 'Undone')} ${Sh51MiFormatIso(batch?.undoneAt)}`));
            })),
          h('p', { className: 'sh51-mi-copy' },
            L('只读回读。离开或重开后，以这里的 Host 权威批次为准；未找到不代表未导入，本页不会自动重发，也不凭界面推断失败。批次撤销、H 整库恢复/隔离恢复、旧资料认领（legacyClaim）与故障接管不在此页；它们保留旧流程，本页不调用。',
              'Read-only readback. After leaving or reopening, rely on these authoritative Host batches; finding no batch does not prove an import failed, this page never resends automatically and never infers failure from the UI. Batch undo, whole-H/isolated restore, legacy claims (legacyClaim) and takeover are not on this page; they keep their legacy flows and this page does not call them.')));
      }

      const largeMiB = Math.round(SH51_MI_LARGE_FILE_BYTES / (1024 * 1024));

      return h('section', {
        className: 'sh51-mi', id: idBase, 'aria-label': L('导入旧记忆副本', 'Import a legacy memory copy'),
        'aria-busy': busy ? 'true' : undefined,
      },
      h('style', null, SH51_MI_STYLE),
      h(Sh51SectionHead, {
        title: L('导入旧记忆副本', 'Import a legacy memory copy'),
        sub: L('仅旧 dsh-memory-engine JSON 副本：先由 Host 预览，再选择 new 条目并生成确认预览，最后由 Host 写入 H。前端分页不等于服务端限流。',
          'Only a legacy dsh-memory-engine JSON copy: the Host previews first, new items are selected and re-previewed for confirmation, then the Host writes to H. Front-end paging is not server throttling.'),
      }),
      !scope ? h(Sh51Note, { tone: 'warn', icon: 'lock' },
        L('当前没有可信的 Host 工作区作用域（需要 data.diaryContext 的 workspaceId 与 sessionId）。读取与提交已禁用；请先在旧 H 页面确认当前工作区与会话。',
          'No trusted Host workspace scope is available (data.diaryContext needs workspaceId and sessionId). Reading and submission are disabled; confirm the current workspace and session in the legacy H page first.')) : null,
      submittingBanner(),
      busyLine(),
      errorBlock(state.error),
      renderNotice(),
      unknownReadbackPanel(),
      confirmPanel(),
      resultPanel(),
      reopenBatchSummary(),
      h(Sh51Note, { tone: 'info', icon: 'info' },
        h('div', null,
          h('p', { className: 'sh51-mi-note-title' }, L('本页只做旧 dsh-memory-engine JSON 副本导入', 'This page only imports a legacy dsh-memory-engine JSON copy')),
          h('ul', { className: 'sh51-mi-bullets' },
            h('li', null, L('旧资料认领（legacyClaim）是独立流程：本页不认领、不授予任何个体或鱼权限；导入记录未认领前不向鱼开放。',
              'Legacy claim (legacyClaim) is a separate flow: this page does not claim records or grant access to any individual or fish; imported records stay closed to fish until claimed elsewhere.')),
            h('li', null, L('H 整库导出/隔离恢复、批次撤销、J 知识库、档案与故障接管保留旧流程，本页不提供入口或调用。',
              'Whole-H export/isolated restore, batch undo, J knowledge, archives and takeover stay in the legacy flows; this page neither offers nor calls them.')),
            h('li', null, L('导入只使用 Host 的 h.legacyPreview 与 h.legacyApply；不写 ownerId，不继承/恢复旧授权（旧授权保持 inactive）。',
              'Import uses only the Host’s h.legacyPreview and h.legacyApply; it writes no ownerId and never inherits/restores old authorizations (old grants stay inactive).'))))),
      h(Sh51Card, { as: 'section', className: 'sh51-mi-panel', 'aria-labelledby': ids.inputTitle },
        h('div', { className: 'sh51-mi-subhead' },
          h('h3', { id: ids.inputTitle, className: 'sh51-mi-subtitle' }, L('选择来源文件', 'Choose the source file')),
          h(Sh51Badge, { tone: 'outline', icon: 'lock' }, L('本地文件 · UTF-8', 'Local file · UTF-8'))),
        h('div', { className: 'sh51-mi-grid' },
          h('div', { className: 'sh51-field' },
            h('label', { className: 'sh51-label', htmlFor: ids.file }, L('旧 dsh-memory-engine JSON 副本文件', 'Legacy dsh-memory-engine JSON copy file')),
            h('input', {
              id: ids.file, className: 'sh51-input sh51-mi-fileinput', type: 'file', accept: 'application/json',
              disabled: locked, 'aria-describedby': ids.fileHelp, onChange: handleFileChange,
            }),
            h('p', { className: 'sh51-help', id: ids.fileHelp },
              L('只在本机读取，不上传到外部网络；再由本地 Host 预览。空文件、坏 JSON、格式不符与重复外部 ID 会显示真实错误或逐项状态。',
                'Read locally, never uploaded to an external network; then previewed by the local Host. Empty files, bad JSON, unrecognized formats and duplicate external IDs surface real errors or per-item statuses.'))),
          h('div', { className: 'sh51-field' },
            h('label', { className: 'sh51-label', htmlFor: ids.source }, L('来源库标识（区分不同旧库）', 'Source library ID (separates legacy libraries)')),
            h('input', {
              id: ids.source, className: 'sh51-input', type: 'text', value: state.sourceInput, maxLength: 160,
              disabled: !scope || Boolean(busy), placeholder: SH51_MI_DEFAULT_SOURCE,
              'aria-describedby': ids.sourceHelp, onChange: handleSourceChange,
            }),
            h('p', { className: 'sh51-help', id: ids.sourceHelp },
              L('默认 dsh-memory-engine；同一个外部 ID 在不同来源库中视为不同身份。来源库变化会清空旧预览与选择。',
                'Defaults to dsh-memory-engine; the same external ID in another source library is a distinct identity. Changing it clears the previous preview and selection.')))),
        h('p', { className: 'sh51-mi-current' },
          state.fileName
            ? L(`当前输入：${Sh51MiClip(state.fileName, 120)} · ${Sh51MiFormatBytes(state.fileSize)} · ${state.raw.length} 个字符${state.preview ? '' : '（尚无可用预览）'}`,
              `Current input: ${Sh51MiClip(state.fileName, 120)} · ${Sh51MiFormatBytes(state.fileSize)} · ${state.raw.length} characters${state.preview ? '' : ' (no usable preview yet)'}`)
            : L('当前输入：尚未读取文件', 'Current input: no file read yet')),
        state.fileSize > SH51_MI_LARGE_FILE_BYTES
          ? h('div', { style: { marginTop: '10px' } },
            h(Sh51Note, { tone: 'warn', icon: 'alert' },
              L(`文件较大（超过 ${largeMiB} MiB）：Host 预览会一次返回全部 items，浏览器端只做分页显示；大样本可能耗时较长。若请求超时导致导入结果未知，请先回读批次并重新预览核对，不要立即重复提交。`,
                `This file is large (over ${largeMiB} MiB): the Host preview returns all items at once and the browser only pages them. Large samples may take a while. If a timeout leaves the import outcome unknown, read batches back and preview again to verify; do not resubmit.`)))
          : null,
        h('div', { className: 'sh51-mi-actions' },
          h(Sh51Button, { size: 'sm', icon: 'refresh', disabled: locked || !state.raw, onClick: () => void runPrimaryPreview(true) },
            L('重新预览文件（清空选择）', 'Preview the file again (clears selection)')),
          h('span', { className: 'sh51-help' }, repreviewHelp()))),
      previewPanel(),
      previewList(),
      batchesPanel());
    }
