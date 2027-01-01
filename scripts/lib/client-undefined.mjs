/**
 * Lightweight static guard for bare, locally-styled function calls.
 *
 * It tokenizes the single-file browser client and reports identifiers called
 * as NAME(...) that are never declared anywhere in the file and are not known
 * JavaScript / browser globals. It deliberately ignores member calls
 * (object.method()) and method definitions. It is not a full parser: its job
 * is to catch a missing or misspelled local helper such as
 * consoleViewReasonText before the bundle reaches a user.
 */
const GLOBALS = new Set([
  'React', 'console', 'window', 'document', 'globalThis', 'navigator', 'localStorage', 'sessionStorage',
  'Math', 'JSON', 'Object', 'Array', 'String', 'Number', 'Boolean', 'Date', 'RegExp', 'Map', 'Set', 'WeakMap',
  'WeakSet', 'Promise', 'Intl', 'Error', 'TypeError', 'RangeError', 'SyntaxError', 'Symbol', 'BigInt', 'URL',
  'URLSearchParams', 'TextEncoder', 'TextDecoder', 'AbortController', 'AbortSignal', 'Blob', 'File', 'FileReader', 'Uint8Array', 'FormData',
  'Event', 'CustomEvent', 'Node', 'Element', 'HTMLElement', 'MutationObserver', 'ResizeObserver',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'requestAnimationFrame',
  'cancelAnimationFrame', 'fetch', 'structuredClone', 'isNaN', 'isFinite', 'parseInt', 'parseFloat',
  'encodeURI', 'decodeURI', 'encodeURIComponent', 'decodeURIComponent', 'eval', 'Function', 'require',
  'Infinity', 'NaN', 'undefined', 'arguments', 'this', 'super',
]);
const KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'try', 'catch', 'finally', 'throw',
  'return', 'break', 'continue', 'function', 'class', 'new', 'delete', 'typeof', 'instanceof', 'in', 'of',
  'void', 'yield', 'await', 'async', 'const', 'let', 'var', 'import', 'export', 'from', 'as', 'extends',
  'static', 'get', 'set', 'with', 'debugger',
]);

function isStart(c) { return /[A-Za-z_$]/.test(c); }
function isPart(c) { return /[A-Za-z0-9_$]/.test(c); }

/** Tokenize code while keeping identifiers inside template `${...}` expressions. */
export function tokenizeClient(code) {
  const tokens = [];
  let i = 0;
  const n = code.length;
  function skipString(quote) {
    i += 1;
    while (i < n) {
      if (code[i] === '\\') { i += 2; continue; }
      if (code[i] === quote) { i += 1; return; }
      i += 1;
    }
  }
  function scanTemplate() {
    i += 1; // opening backtick
    while (i < n) {
      const c = code[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '`') { i += 1; return; }
      if (c === '$' && code[i + 1] === '{') {
        i += 2;
        scanCode(true);
        continue;
      }
      i += 1;
    }
  }
  function scanCode(stopAtTemplateBrace = false) {
    let braceDepth = 0;
    while (i < n) {
      const c = code[i];
      if (/\s/.test(c)) { i += 1; continue; }
      if (c === '/' && code[i + 1] === '/') {
        i += 2;
        while (i < n && code[i] !== '\n' && code[i] !== '\r') i += 1;
        continue;
      }
      if (c === '/' && code[i + 1] === '*') {
        i += 2;
        while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i += 1;
        i += 2;
        continue;
      }
      if (c === '/' && code[i + 1] !== '/' && code[i + 1] !== '*') {
        const prev = tokens[tokens.length - 1]?.value;
        const regexAllowed = prev === undefined
          || ['(', '[', '{', ',', ';', ':', '=', '!', '?', '&', '|', '+', '-', '*', '%', '~', '<', '>'].includes(prev)
          || ['return', 'case', 'throw', 'typeof', 'void', 'delete', 'in', 'of', 'else', 'do', 'yield', 'await'].includes(prev);
        if (regexAllowed) {
          i += 1;
          let inClass = false;
          while (i < n) {
            if (code[i] === '\\') { i += 2; continue; }
            if (code[i] === '[') inClass = true;
            else if (code[i] === ']') inClass = false;
            else if (code[i] === '/' && !inClass) { i += 1; break; }
            i += 1;
          }
          while (i < n && /[a-z]/i.test(code[i])) i += 1;
          continue;
        }
      }
      if (c === '\'' || c === '"') { skipString(c); continue; }
      if (c === '`') { scanTemplate(); continue; }
      if (stopAtTemplateBrace) {
        if (c === '{') braceDepth += 1;
        if (c === '}') {
          if (braceDepth === 0) { i += 1; return; }
          braceDepth -= 1;
        }
      }
      if (isStart(c)) {
        let j = i + 1;
        while (j < n && isPart(code[j])) j += 1;
        tokens.push({ type: 'id', value: code.slice(i, j) });
        i = j;
        continue;
      }
      if (/[0-9]/.test(c)) {
        let j = i + 1;
        while (j < n && /[A-Za-z0-9._]/.test(code[j])) j += 1;
        tokens.push({ type: 'number', value: code.slice(i, j) });
        i = j;
        continue;
      }
      // Keep multi-character operators separate; only '.' and the keyword
      // context matter for this check.
      tokens.push({ type: 'punct', value: c });
      i += 1;
    }
  }
  scanCode(false);
  return tokens;
}

function collectParams(tokens, openIndex, declared) {
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    const value = tokens[i].value;
    if (tokens[i].type === 'punct' && value === '(') depth += 1;
    if (tokens[i].type === 'punct' && value === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
    if (i > openIndex && tokens[i].type === 'id') declared.add(value);
  }
  return tokens.length - 1;
}

/** Return sorted undeclared bare call identifiers. */
export function findUndefinedClientCalls(source) {
  const tokens = tokenizeClient(source);
  const declared = new Set();
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== 'id') continue;
    const prev = tokens[i - 1]?.value;
    const next = tokens[i + 1];
    if (next?.type === 'punct' && next.value === '(') {
      // Function declarations, object/class methods: NAME(params) followed by '{'.
      const after = collectParams(tokens, i + 1, new Set());
      if (prev === 'function' || tokens[after + 1]?.value === '{') declared.add(token.value);
      if (prev === 'catch') declared.add(token.value);
    }
    if (prev === 'function' || prev === 'class') declared.add(token.value);
    if (['const', 'let', 'var'].includes(token.value)) {
      // Collect identifiers in the declaration pattern up to '=' (over-collect
      // destructuring keys, which is safe for this missing-name check).
      let depth = 0;
      for (let j = i + 1; j < tokens.length; j += 1) {
        const t = tokens[j];
        if (t.type === 'punct' && ['(', '[', '{'].includes(t.value)) depth += 1;
        if (t.type === 'punct' && [')', ']', '}'].includes(t.value)) depth -= 1;
        if (t.type === 'punct' && t.value === '=' && depth <= 0) break;
        if (t.type === 'punct' && t.value === ';' && depth <= 0) break;
        if (t.type === 'id' && ['in', 'of'].includes(t.value) && depth <= 0) break;
        if (t.type === 'id' && !['const', 'let', 'var'].includes(t.value)) declared.add(t.value);
      }
    }
    if (prev === 'catch') {
      if (next?.type === 'punct' && next.value === '(') collectParams(tokens, i + 1, declared);
    }
    if (token.value === 'function') {
      const nameIndex = next?.type === 'id' ? i + 1 : i;
      const open = tokens[nameIndex + 1]?.value === '(' ? nameIndex + 1 : (tokens[nameIndex + 2]?.value === '(' ? nameIndex + 2 : -1);
      if (open >= 0) collectParams(tokens, open, declared);
    }
  }
  // Arrow parameters. Handle both x => and (a, b) => forms.
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i].type !== 'punct' || tokens[i].value !== '=' || tokens[i + 1]?.value !== '>') continue;
    const before = tokens[i - 1];
    if (!before) continue;
    if (before.type === 'id') { declared.add(before.value); continue; }
    if (before.type === 'punct' && before.value === ')') {
      let depth = 0; let open = -1;
      for (let j = i - 1; j >= 0; j -= 1) {
        if (tokens[j].type === 'punct' && tokens[j].value === ')') depth += 1;
        if (tokens[j].type === 'punct' && tokens[j].value === '(') {
          depth -= 1;
          if (depth === 0) { open = j; break; }
        }
      }
      if (open >= 0) collectParams(tokens, open, declared);
    }
  }
  const missing = new Set();
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== 'id' || KEYWORDS.has(token.value) || GLOBALS.has(token.value)) continue;
    if (tokens[i + 1]?.type !== 'punct' || tokens[i + 1]?.value !== '(') continue;
    if (tokens[i - 1]?.value === '.' || tokens[i - 1]?.value === 'function') continue;
    if (declared.has(token.value)) continue;
    // A method definition is not a call.
    let depth = 0; let close = -1;
    for (let j = i + 1; j < tokens.length; j += 1) {
      if (tokens[j].type === 'punct' && tokens[j].value === '(') depth += 1;
      if (tokens[j].type === 'punct' && tokens[j].value === ')') {
        depth -= 1;
        if (depth === 0) { close = j; break; }
      }
    }
    if (close >= 0 && tokens[close + 1]?.value === '{') continue;
    missing.add(token.value);
  }
  return [...missing].sort();
}
