(function () {
  'use strict';

  const $ = id => document.getElementById(id);

  const inputEl        = $('input');
  const outputEl       = $('output');
  const dialectEl      = $('dialect');
  const keywordCaseEl  = $('keywordCase');
  const indentStyleEl   = $('indentStyle');
  const tabWidthEl     = $('tabWidth');
  const autoFormatEl   = $('autoFormat');
  const inCountEl      = $('inCount');
  const errorMsgEl     = $('errorMsg');
  const themeToggleEl  = $('themeToggle');

  // ---- theme ----
  function applyTheme(theme) {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      themeToggleEl.textContent = 'Light';
    } else {
      document.documentElement.removeAttribute('data-theme');
      themeToggleEl.textContent = 'Dark';
    }
    try { localStorage.setItem('sqlfmt-theme', theme); } catch (e) {}
  }

  themeToggleEl.addEventListener('click', () => {
    applyTheme(document.documentElement.hasAttribute('data-theme') ? 'light' : 'dark');
  });

  // Sync button label with stored theme on boot
  (function () {
    let saved = null;
    try { saved = localStorage.getItem('sqlfmt-theme'); } catch (e) {}
    themeToggleEl.textContent = saved === 'light' ? 'Dark' : 'Light';
  })();

  // -- URL hash state --
  function syncHash() {
    const p = {};
    if (dialectEl.value      !== 'transactsql') p.d  = dialectEl.value;
    if (keywordCaseEl.value  !== 'upper')      p.k  = keywordCaseEl.value;
    if (indentStyleEl.value   !== 'standard')   p.s  = indentStyleEl.value;
    if (tabWidthEl.value     !== '4')          p.t  = tabWidthEl.value;
    if (!autoFormatEl.checked)                 p.af = '0';
    const str = Object.entries(p).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
    history.replaceState(null, '', str ? '#' + str : location.pathname + location.search);
  }

  function loadHash() {
    const hash = location.hash.slice(1);
    if (!hash) return;
    const p = new URLSearchParams(hash);
    if (p.has('d'))             dialectEl.value       = p.get('d');
    if (p.has('k'))             keywordCaseEl.value   = p.get('k');
    if (p.has('s'))             indentStyleEl.value   = p.get('s');
    if (p.has('t'))             tabWidthEl.value      = p.get('t');
    if (p.get('af') === '0')    autoFormatEl.checked  = false;
  }

  // copy
  $('copyBtn').addEventListener('click', () => {
    if (!outputEl.value) return;
    const btn = $('copyBtn');
    navigator.clipboard.writeText(outputEl.value).then(() => {
      const orig = btn.textContent;
      btn.textContent = 'Copied!';
      btn.disabled = true;
      setTimeout(() => { btn.textContent = orig; btn.disabled = false; }, 1400);
    }).catch(() => {
      outputEl.select();
      try { document.execCommand('copy'); } catch (e) {}
    });
  });

  // ---- helpers ----
  function lineCount(text) {
    if (!text.trim()) return '';
    const n = text.split('\n').length;
    return n + (n === 1 ? ' line' : ' lines');
  }

  function libReady() {
    if (typeof sqlFormatter === 'undefined') {
      errorMsgEl.textContent = 'sql-formatter failed to load';
      return false;
    }
    return true;
  }

  // ---- format/minify ----
  function format() {
    const sql = inputEl.value;
    inCountEl.textContent = lineCount(sql);
    errorMsgEl.textContent = '';
    if (!sql.trim()) { outputEl.value = ''; return; }
    if (!libReady()) return;
    try {
      outputEl.value = sqlFormatter.format(sql, {
        language:    dialectEl.value,
        keywordCase: keywordCaseEl.value,
        indentStyle: indentStyleEl.value,
        tabWidth:    parseInt(tabWidthEl.value, 10),
      });
    } catch (e) {
      errorMsgEl.textContent = e.message || 'Parse error';
      outputEl.value = '';
    }
  }

  function minify() {
    const sql = inputEl.value;
    errorMsgEl.textContent = '';
    if (!sql.trim()) { outputEl.value = ''; return; }
    const literals = [];
    let i = 0;
    const stash = m => { literals.push(m); return `\x00${i++}\x00`; };
    // Triple-quoted patterns must be extracted before single/double-quoted ones.
    let safe = sql
      .replace(/'''[\s\S]*?'''/g,            stash)  // triple single-quote (BigQuery, Spark)
      .replace(/"""[\s\S]*?"""/g,            stash)  // triple double-quote (BigQuery)
      .replace(/\$([^$]*)\$[\s\S]*?\$\1\$/g, stash)  // dollar-quoted (PostgreSQL, Snowflake, DuckDB)
      .replace(/N?'(?:[^']|'')*'/g,          stash)  // standard single-quoted strings
      .replace(/"(?:[^"]|"")*"/g,            stash)  // double-quoted strings/identifiers
      .replace(/`(?:[^`]|``)*`/g,            stash); // backtick identifiers (MySQL, Spark, etc.)
    safe = safe
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/--[^\n]*/g, ' ')
      .replace(/\/\/[^\n]*/g, ' ')  // Spark, ClickHouse
      .replace(/\s+/g, ' ')
      .trim();
    literals.forEach((str, j) => {
      safe = safe.replace(`\x00${j}\x00`, () => str);
    });
    outputEl.value = safe;
  }

  //
  let formatTimer, hashTimer;
  const debouncedFormat = () => { clearTimeout(formatTimer); formatTimer = setTimeout(format, 300); };
  const debouncedSync   = () => { clearTimeout(hashTimer);  hashTimer  = setTimeout(syncHash, 300); };

  // ---- event ---
  inputEl.addEventListener('input', () => {
    inCountEl.textContent = lineCount(inputEl.value);
    if (autoFormatEl.checked) debouncedFormat();
    debouncedSync();
  });

  [dialectEl, keywordCaseEl, indentStyleEl, tabWidthEl].forEach(el => {
    el.addEventListener('change', () => { format(); syncHash(); });
  });

  autoFormatEl.addEventListener('change', syncHash);

  $('formatBtn').addEventListener('click', format);
  $('minifyBtn').addEventListener('click', minify);

  $('clearBtn').addEventListener('click', () => {
    inputEl.value = '';
    outputEl.value = '';
    errorMsgEl.textContent = '';
    inCountEl.textContent = '';
    inputEl.focus();
  });

  $('resetBtn').addEventListener('click', () => {
    dialectEl.value     = 'transactsql';
    keywordCaseEl.value = 'upper';
    indentStyleEl.value = 'standard';
    tabWidthEl.value    = '4';
    autoFormatEl.checked  = true;
    format();
    syncHash();
  });

  loadHash();
  format();
})();
