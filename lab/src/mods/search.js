/* Beamline Lab search: one box over module titles and lesson text, tutorials, simulators and presets, the reading list and question stems.
   Opened from the box on the home page and from the / key. The index is built on first use and rebuilt if the registries change. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h;
  BL.alias('search', 'home');
  const arr = x => (Array.isArray(x) ? x : []);
  const str = x => (x === undefined || x === null ? '' : String(x));
  const plain = s => str(s).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  const KINDS = [['module', 'Modules'], ['lesson', 'Lesson text'], ['tutorial', 'Tutorials'], ['sim', 'Simulators and presets'], ['ref', 'Reading list'], ['question', 'Questions']];
  const lower = s => { const l = s.toLowerCase(); return l.length === s.length ? l : s; };   // keeps offsets valid for snippets

  let index = null, indexKey = '';
  const keyNow = () => [arr(BL.MODULES).length, arr(BL.TUTORIALS).length, arr(BL.BANK).length, Object.keys(BL.REFS || {}).length, BL.sections(null, true).length, Object.keys(BL.PRESETS || {}).reduce((a, k) => a + BL.PRESETS[k].length, 0)].join(':');

  function build() {
    const docs = [], add = (kind, title, sub, text, href, w, roles) => { const t = str(title); docs.push({ kind: kind, title: t, tl: lower(t), sub: str(sub), text: str(text), xl: lower(str(text)), href: href, w: w || 0, roles: Array.isArray(roles) && roles.length ? roles : null }); };
    const S = BL.syllabus || {}, rolesOf = m => (S.rolesOf ? S.rolesOf(m) : m.roles) || null, topicRoles = {};
    const seen = new Set(), mods = [];
    for (const m of arr(BL.MODULES)) { if (!m || !m.id || seen.has(m.id)) continue; seen.add(m.id); mods.push(m); }
    const ids = new Set(mods.map(m => m.id)), vis = mods.filter(m => !(m.supersededBy && m.supersededBy !== m.id && ids.has(m.supersededBy)));
    const modTitle = {};
    for (const m of vis) {   // pathways of a question topic: those of the modules that list it (none named: every pathway)
      const r = rolesOf(m);
      for (const t of arr(m.topics).length ? arr(m.topics) : [m.id]) { if (topicRoles[t] === null) continue; if (!r) topicRoles[t] = null; else topicRoles[t] = Array.from(new Set((topicRoles[t] || []).concat(r))); }
    }
    for (const m of vis) {
      const area = BL.syllabus ? BL.syllabus.areaName(m.area || 'other') : str(m.area), title = str(m.title) || str(m.id);
      modTitle[m.id] = title;
      add('module', title, area, [m.blurb, m.teap, m.abr, arr(m.facts).map(plain).join(' ')].map(plain).join(' '), '#module-' + m.id, 2, rolesOf(m));
      arr(m.lesson).forEach((s, i) => { const hd = Array.isArray(s) ? str(s[0]) : '', body = plain(Array.isArray(s) ? s[1] : s); add('lesson', hd || title, title, body, '#module-' + m.id, 0, rolesOf(m)); });
    }
    for (const t of arr(BL.TUTORIALS)) {
      if (!t || !t.id) continue;
      const steps = arr(t.steps).map(s => str(s && s.h) + ' ' + plain(s && s.body) + ' ' + plain(s && s.ask && s.ask.q)).join(' ');
      add('tutorial', t.title || t.id, (t.minutes ? t.minutes + ' minutes' : '') + (t.level ? ', level ' + t.level : ''), plain(str(t.summary) + ' ' + steps), '#tutorial-' + t.id, 2, S.tutorialRoles ? S.tutorialRoles(t) : t.roles);
    }
    for (const s of BL.sections(null, true)) if (BL.views[s.id] && s.id !== 'home') add('sim', s.title, (arr(BL.GROUPS).find(g => g[0] === s.group) || [0, s.group])[1], '', '#' + s.id, 2, s.roles);
    for (const v of Object.keys(BL.PRESETS || {})) {
      const sec = BL.sections(null, true).find(s => s.id === v);
      for (const p of arr(BL.PRESETS[v])) if (p && p.id) add('sim', p.title || p.id, (sec ? sec.title : v) + ', preset', plain(p.blurb || ''), '#' + v + '-' + p.id, 1, sec ? sec.roles : null);
    }
    const citedBy = {};
    for (const m of vis) for (const r of arr(m.refs)) if (Array.isArray(r)) (citedBy[r[0]] || (citedBy[r[0]] = [])).push(m);
    for (const k of Object.keys(BL.REFS || {})) {
      const r = BL.REFS[k]; if (!r || !r.cite) continue;
      const by = citedBy[k] || [];
      add('ref', r.cite, by.length ? 'Cited in ' + by.slice(0, 3).map(m => str(m.title) || m.id).join(', ') : 'Reading list', by.map(m => arr(m.refs).filter(x => x[0] === k).map(x => str(x[1])).join(' ')).join(' '), by.length ? '#module-' + by[0].id : '#data', 0);
    }
    for (const q of arr(BL.BANK)) {
      if (!q || !q.q) continue;
      add('question', plain(q.q), (q.kind === 'sa' ? 'Written' : q.kind === 'wp' ? 'Worked problem' : 'Multiple choice') + (q.t ? ', ' + (modTitle[q.t] || q.t) : ''), '', '#questions' + (q.t && /^[a-z0-9-]+$/.test(q.t) ? '-' + q.t : ''), 0, topicRoles[q.t]);
    }
    return docs;
  }

  const variants = tok => {
    const v = [tok];
    if (/is(e|ed|es|ing|ation)/.test(tok)) v.push(tok.replace(/is(e|ed|es|ing|ation)/, 'iz$1'));
    if (/iz(e|ed|es|ing|ation)/.test(tok)) v.push(tok.replace(/iz(e|ed|es|ing|ation)/, 'is$1'));
    if (/re$/.test(tok) && tok.length > 4) v.push(tok.replace(/re$/, 'er'));   // centre, metre
    if (/er$/.test(tok) && tok.length > 4) v.push(tok.replace(/er$/, 're'));
    return v;
  };
  const words = q => lower(str(q)).split(/[^a-z0-9µα-ω.+]+/).map(w => w.replace(/^\.+|\.+$/g, '')).filter(Boolean).slice(0, 8);
  const atWord = (s, w) => { let i = s.indexOf(w); while (i >= 0) { if (i === 0 || !/[a-z0-9]/.test(s.charAt(i - 1))) return i; i = s.indexOf(w, i + 1); } return -1; };

  // search(query, opts) -> { query, total, groups: [{ kind, label, total, items: [{ title, sub, href, snippet, score }] }] }
  function search(query, opts) {
    const o = opts || {}, per = o.per || 8, toks = words(query);
    const res = { query: str(query), total: 0, groups: [] };
    if (!toks.length) return res;
    const key = keyNow();
    if (!index || key !== indexKey) { index = build(); indexKey = key; }
    const vs = toks.map(variants), hits = {}, role = BL.role ? BL.role() : null;
    for (const d of index) {
      let score = d.w, snipAt = -1, snipLen = 0, ok = true;
      for (const vv of vs) {
        let best = 0, at = -1, len = 0;
        for (const v of vv) {
          const t = atWord(d.tl, v), ts = t >= 0 ? (t === 0 ? 14 : 10) : d.tl.indexOf(v) >= 0 ? 6 : 0;
          let x = d.xl ? atWord(d.xl, v) : -1, xs = x >= 0 ? 4 : 0;
          if (x < 0 && d.xl) { x = d.xl.indexOf(v); xs = x >= 0 ? 2 : 0; }
          const sc = Math.max(ts, xs) + (ts && xs ? 1 : 0);
          if (sc > best) best = sc;
          if (x >= 0 && at < 0) { at = x; len = v.length; }
        }
        if (!best) { ok = false; break; }
        score += best; if (snipAt < 0 && at >= 0) { snipAt = at; snipLen = len; }
      }
      if (!ok) continue;
      const phrase = lower(str(query)).trim();
      if (toks.length > 1 && d.tl.indexOf(phrase) >= 0) score += 12; else if (toks.length > 1 && d.xl.indexOf(phrase) >= 0) { score += 6; snipAt = d.xl.indexOf(phrase); snipLen = phrase.length; }
      (hits[d.kind] || (hits[d.kind] = [])).push({ d: d, score: score, at: snipAt, len: snipLen });
    }
    for (const k of KINDS) {
      const list = hits[k[0]]; if (!list) continue;
      const other = d => (role && !BL.serves({ roles: d.roles }, role) ? 1 : 0);      // the chosen pathway's own items come first
      list.sort((a, b) => other(a.d) - other(b.d) || b.score - a.score || (a.d.title < b.d.title ? -1 : 1));
      const items = list.slice(0, o.all ? list.length : per).map(x => ({ title: x.d.title, sub: x.d.sub, href: x.d.href, score: x.score, other: !!other(x.d), snippet: x.d.text ? snip(x.d.text, x.at, x.len) : null }));
      res.groups.push({ kind: k[0], label: k[1], total: list.length, items: items });
      res.total += list.length;
    }
    return res;
  }
  // [before, match, after] around the first hit, about 150 characters wide
  function snip(text, at, len) {
    if (at < 0) return [text.length > 150 ? text.slice(0, 150) + '…' : text, '', ''];
    const a = Math.max(0, at - 60), b = Math.min(text.length, at + len + 90);
    return [(a > 0 ? '…' : '') + text.slice(a, at), text.slice(at, at + len), text.slice(at + len, b) + (b < text.length ? '…' : '')];
  }
  BL.search = { search: search, rebuild() { index = null; }, size() { if (!index) { index = build(); indexKey = keyNow(); } return index.length; }, pending: '' };

  BL.addStyle('search', `
    .search-in { display: flex; gap: 8px; max-width: 720px; } .search-in .input { flex: 1; min-height: 44px; font-size: var(--t-l); }
    .search-kinds { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .search-kinds a { text-decoration: none; }
    .search-group { scroll-margin-top: calc(var(--top-h, 92px) + 12px); }
    .search-sub { font-size: var(--t-s); color: var(--ink-3); }
    .search-snip { font-size: var(--t-s); color: var(--ink-2); margin-top: 2px; line-height: 1.5; }
    .syl-hit { display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 2px 10px; align-items: start; }
    .syl-hit .si { grid-row: 1 / 3; display: grid; place-items: center; width: 28px; height: 28px; border-radius: var(--r-s); background: var(--well); color: var(--ink-2); }
    .syl-hit > div { min-width: 0; } .syl-hit > div:last-child { grid-column: 2; }
  `);
  const KIND_ICON = { module: 'book', lesson: 'layers', tutorial: 'flask', sim: 'beam', ref: 'table', question: 'target' };

  BL.views.search = {
    enter(root, arg) {
      const wrap = h('div', { class: 'wrap pg' });
      root.appendChild(wrap);
      const input = h('input', { class: 'input', id: 'search-q', type: 'search', placeholder: 'Search lessons, tutorials, simulators, readings, questions', 'aria-label': 'Search', autocomplete: 'off' });
      const out = h('div', { class: 'stack', id: 'search-results', 'aria-live': 'polite' });
      const kinds = h('div', { class: 'search-kinds', id: 'search-kinds' });
      const expanded = new Set();
      const run = () => {
        BL.clear(out); BL.clear(kinds);
        const q = input.value.trim();
        if (!words(q).length) { out.appendChild(BL.ui.callout('note', h('p', { id: 'search-hint', text: 'Type a word or two. The search covers module titles and lesson text, tutorials, simulators and their presets, the reading list and question stems. Press / on any page to come back here.' }))); return; }
        const r = search(q, { all: false });
        if (!r.total) { out.appendChild(BL.ui.callout('note', 'Nothing found for “' + q + '”. Try a shorter or different word.', { id: 'search-none' })); return; }
        out.appendChild(h('p', { class: 'small dim', id: 'search-count', text: r.total + (r.total === 1 ? ' result' : ' results') }));
        for (const g of r.groups) kinds.appendChild(h('a', { class: 'chip accent', href: '#', 'data-kind': g.kind, text: g.label + ' ' + g.total, on: { click: ev => { ev.preventDefault(); const e = BL.$('search-g-' + g.kind); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'start' }); } } }));
        out.appendChild(kinds);
        for (const g of r.groups) {
          const full = expanded.has(g.kind) ? search(q, { all: true }).groups.find(x => x.kind === g.kind) : g;
          const list = h('div', { class: 'stack', style: 'gap:2px' }, full.items.map(it => h('a', { class: 'syl-hit', href: it.href },
            h('span', { class: 'si' }, BL.ui.icon(KIND_ICON[g.kind] || 'search', { size: 16 })),
            h('div', null, h('b', { text: it.title.length > 160 ? it.title.slice(0, 160) + '…' : it.title }), it.sub || it.other ? h('span', { class: 'search-sub', text: '  ' + [it.sub, it.other ? 'other pathway' : ''].filter(Boolean).join(', ') }) : null),
            it.snippet ? h('div', { class: 'search-snip' }, it.snippet[0], it.snippet[1] ? h('mark', { text: it.snippet[1] }) : null, it.snippet[2]) : null)));
          out.appendChild(BL.ui.panel(g.label + ' (' + g.total + ')', list, { id: 'search-g-' + g.kind, class: 'search-group',
            actions: g.total > full.items.length ? [BL.ui.button({ label: 'Show all ' + g.total, kind: 'quiet', size: 'small', onClick: () => { expanded.add(g.kind); run(); } })] : null }));
        }
      };
      input.addEventListener('input', run);
      input.addEventListener('keydown', ev => { if (ev.key === 'Escape') { input.value = ''; run(); } });
      wrap.appendChild(BL.pg.head({ eyebrow: 'Search', title: 'Find anything in the syllabus' }));
      wrap.appendChild(h('div', { class: 'search-in' }, input));
      wrap.appendChild(out);
      input.value = (arg ? arg.replace(/-/g, ' ') : BL.search.pending) || ''; BL.search.pending = '';
      run();
      if (input.focus) input.focus();
    },
  };

  // "/" opens the search from anywhere, unless the person is typing.
  if (!BL.__searchKey) {
    BL.__searchKey = true;
    document.addEventListener('keydown', ev => {
      if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target, tag = t && t.tagName ? String(t.tagName).toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && (t.isContentEditable || (t.getAttribute && t.getAttribute('contenteditable') === 'true')))) return;
      ev.preventDefault();
      const cur = BL.route(); if (cur.name === 'search') { const i = BL.$('search-q'); if (i && i.focus) i.focus(); return; }
      BL.go('search');
    });
  }
})();
