// All labs (route labs, and labs-<group> for one area): the whole laboratory in one view. Every section is a drawn tile in the
// rack of its area; the racks flow down columns of 208 px from the
// expanded tier up (compact tiles: a lit window, the name, the set-up count), and stack as full tiles with the blurb below
// 900 px of view width. A detail panel (from 1100 px of view width) shows the tile that has the focus or was pressed last:
// its lit window, facts, Open, the pin and every set-up as a link; below 1100 px the set-up count of a tile (#labs-su-<id>)
// opens the same in a sheet. Each rack is one Tab stop: the arrows move by what is seen on screen, Enter opens, "." pins.
// Published: BL.views.labs (enter, leave, title), BL.launcher.shown() (the id the panel shows), BL.launcher.next() (the
// Continue target's section, or null), BL.launcher.sectionOf(route) (the section a route belongs to, or ''), the key "."
// (ui.keys id labs-pin: pin the section in focus or open).
(function () {
  'use strict';
  const BL = window.BL;
  if (!BL || !BL.views || !BL.h) return;
  const h = BL.h, clear = BL.clear;
  // the racks in reading order: the six lab areas, a long one beside a short one so that the columns come out level, then
  // reference, assessment and study
  const ORDER = ['physics', 'clinic', 'beamlab', 'protect', 'planning', 'imaging', 'ref', 'assess', 'learn'];
  const KIND = { simulator: 'Simulator', reference: 'Reference', reading: 'Reading', planner: 'Planner', assessment: 'Assessment' };
  // routes that open inside another section's page: a challenge, an assignment, a tutorial, a lesson (a module opens in Home)
  const SUB = { challenge: 'challenges', assignment: 'assignments', tutorial: 'tutorials', module: 'home' };
  const ROUTE = /^([a-z]+)(?:-([a-z0-9-]+))?$/;
  const NB = '\u00a0';

  const icon = (n, o) => { try { return BL.ui && BL.ui.icon ? BL.ui.icon(n, o) : null; } catch (e) { return null; } };
  const meta = id => { try { return BL.meta ? BL.meta(id) : null; } catch (e) { return null; } };
  const say = t => { try { if (BL.ui && BL.ui.announce) BL.ui.announce(t); } catch (e) { /* speech is a convenience */ } };
  const tier = () => { try { return BL.ui && BL.ui.tier ? BL.ui.tier() : 'wide'; } catch (e) { return 'wide'; } };
  const split = r => { const m = String(r || '').match(ROUTE); return m ? { name: m[1], arg: m[2] || '' } : null; };
  // every section with a page of its own; Home is where the labs are found, not one of them
  const every = () => BL.sections(null, true).filter(s => BL.views[s.id] && s.id !== 'home');
  function nameOf(id) {
    const m = meta(id); if (m && m.title) return m.title;
    const s = BL.sections(null, true).find(x => x.id === id);
    return s ? s.title : id;
  }
  function groupTitle(g) {
    try { const m = BL.meta && BL.meta.group ? BL.meta.group(g) : null; if (m && m.title) return m.title; } catch (e) { /* the registry name */ }
    const x = BL.GROUPS.find(y => y[0] === g); return x ? x[1] : g;
  }
  const groups = () => ORDER.filter(g => BL.GROUPS.some(x => x[0] === g)).concat(BL.GROUPS.map(x => x[0]).filter(g => ORDER.indexOf(g) < 0));
  const presets = id => (BL.PRESETS && BL.PRESETS[id] || []).filter(p => p && p.id && /^[a-z0-9-]+$/.test(String(p.id)));
  // the number of set-ups a lab really lists (the number the lab itself shows); the typed fact only where there is no list
  function setupCount(id) { const n = presets(id).length; if (n) return n; const m = meta(id); return m && m.setups > 0 ? m.setups : 0; }
  const plural = (n, one, many) => n.toLocaleString('en-AU') + NB + (n === 1 ? one : many);
  // what a section that has no set-ups offers: counted from the program's own registries, else in a few words of its own. With
  // neither a tile falls back to its kind word.
  const OFFERS = { data: 'Tables and formulas', about: 'Limits and sources' };
  function fact(id, kindToo) {
    const len = a => (Array.isArray(a) ? a.length : 0);
    try {
      if (id === 'tutorials' && len(BL.TUTORIALS)) return plural(len(BL.TUTORIALS), 'tutorial', 'tutorials');
      if (id === 'questions' && len(BL.BANK)) return plural(len(BL.BANK), 'question', 'questions');
      if (id === 'missions' && len(BL.MISSIONS)) return plural(len(BL.MISSIONS), 'mission', 'missions');
      if (id === 'assignments' && len(BL.ASSIGNMENTS)) return plural(len(BL.ASSIGNMENTS), 'assignment', 'assignments');
      if (id === 'challenges' && BL.G && len(BL.G.LEVELS)) return plural(len(BL.G.LEVELS), 'challenge', 'challenges');
      if (id === 'validation' && BL.BENCHMARKS && len(BL.BENCHMARKS.benchmarks)) return plural(len(BL.BENCHMARKS.benchmarks), 'benchmark', 'benchmarks');
      if (id === 'map') { const n = Object.values(BL.CURRICULA || {}).filter(c => c && len(c.areas)).length; if (n) return plural(n, 'curriculum', 'curricula'); }
      if (id === 'library') { const n = Object.keys(BL.REFS || {}).length; if (n) return plural(n, 'document', 'documents'); }
    } catch (e) { /* no count */ }
    if (OFFERS[id]) return OFFERS[id];
    if (kindToo) { const m = meta(id); if (m && KIND[m.kind]) return KIND[m.kind]; }
    return '';
  }
  // the section a route belongs to (a set-up route to its section; a challenge or assignment to its list), or ''
  function sectionOf(route) {
    const r = split(route); if (!r) return '';
    const id = SUB[r.name] || r.name;
    return BL.sections(null, true).some(s => s.id === id) ? id : '';
  }
  function visits() { try { return BL.visits ? BL.visits() : []; } catch (e) { return []; } }
  const openedSet = () => { const s = new Set(); for (const v of visits()) { const id = sectionOf(v.r); if (id) s.add(id); } return s; };
  // My pathway: the sections that serve the chosen pathway (all of them with none chosen), whatever "Show all sections" says
  const pathSet = () => new Set(every().filter(s => BL.serves(s)).map(s => s.id));
  function whenText(t) {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const days = Math.floor((d0.getTime() - t) / 86400000) + 1;
    if (t >= d0.getTime()) return 'Opened today';
    if (days <= 1) return 'Opened yesterday';
    if (days < 14) return 'Opened ' + days + ' days ago';
    return 'Opened ' + new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  }
  // the Continue target: the section of the place Continue opens; for a lesson or tutorial (or nothing opened yet), the section of
  // the mission in hand, else of the mission the program suggests (BL.syllabus.suggestMission, the suggestion of 3.0.2 that Home's
  // "Today" also shows)
  function nextTarget() { return nextNow().id; }
  // the same with how it came about: suggested is true when nothing was opened or begun there, only proposed ("Suggested" on its tile)
  function nextNow() {
    let id = '', suggested = false;
    try { const r = BL.resume ? BL.resume() : null; if (r) id = sectionOf(r.r); } catch (e) { id = ''; }
    if (!id || id === 'home' || id === 'tutorials') {
      id = '';
      try { const a = BL.missions && BL.missions.active ? BL.missions.active() : null, m = a ? BL.missions.get(a) : null; if (m && BL.views[m.section]) id = m.section; } catch (e) { id = ''; }
      if (!id) { try { const m = BL.syllabus && BL.syllabus.suggestMission ? BL.syllabus.suggestMission(BL.role ? BL.role() : null) : null; if (m && BL.views[m.section]) { id = m.section; suggested = true; } } catch (e) { id = ''; } }
    }
    return id && BL.views[id] ? { id: id, suggested: suggested } : { id: null, suggested: false };
  }
  // the trainee's last run (store key lastRun, written by the workbench kit: { id, setup, title, when, lead: [{ label, value,
  // unit }], x: { label, unit }, y: { label, unit }, series: [{ name, dash, pts }] }; also the column form x: [...], series:
  // [{ y: [...] }]), when it belongs to this section and holds a curve. Nothing is computed from it: it is drawn as stored.
  function lastRunOf(id) {
    let L = null; try { L = BL.store.get('lastRun', null); } catch (e) { L = null; }
    if (!L || typeof L !== 'object' || L.id !== id || !Array.isArray(L.series) || !L.series.length) return null;
    const xs = Array.isArray(L.x) ? L.x : null;
    const series = [];
    for (const s of L.series.slice(0, 2)) {
      let pts = [];
      if (Array.isArray(s) && Array.isArray(s[0])) pts = s;
      else if (s && Array.isArray(s.pts)) pts = s.pts;
      else if (xs && s && Array.isArray(s.y)) pts = s.y.map((y, i) => [xs[i], y]);
      else if (xs && Array.isArray(s)) pts = s.map((y, i) => [xs[i], y]);
      pts = pts.filter(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])).map(p => [+p[0], +p[1]]);
      if (pts.length > 1) series.push({ name: String((s && s.name) || ''), dash: s && (Array.isArray(s.dash) || s.dash === true) ? s.dash : undefined, pts: pts });      // a list or true (dashed) is the lab's own form; else the kit gives the forms (solid, then dashed)
    }
    if (!series.length) return null;
    const axis = (a, b) => { const o = a && typeof a === 'object' && !Array.isArray(a) ? a : (b && typeof b === 'object' ? b : {}); return { label: String(o.label || o.name || ''), unit: String(o.unit || '') }; };
    const lead = (Array.isArray(L.lead) ? L.lead : []).filter(r => r && r.value !== undefined && r.value !== null && String(r.value).trim()).slice(0, 3)
      .map(r => ({ label: String(r.label || ''), value: String(r.value), unit: String(r.unit || '') }));
    return { series: series, x: axis(L.x, L.xAxis), y: axis(L.y, L.yAxis), lead: lead, title: String(L.title || L.setup || '') };
  }
  // a plate chart (BL.Chart with { plate: true }: stage tokens, no tools, role img) where the program has one
  const plateChart = () => !!(BL.Chart && BL.Chart.prototype && typeof BL.Chart.prototype.snapshot === 'function');
  // an axis end as lettering: the value as drawn, at most three significant figures
  function tickText(v) {
    const a = Math.abs(v), d = a >= 100 || a === 0 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
    return (+v.toFixed(d)).toLocaleString('en-AU');
  }
  // the last run on the plate: the mark (glyph and "Your last run") in its own row, the plot under it with its axes, the ends of
  // each axis lettered with their unit; under the plate up to three read-outs exactly as stored
  function runPlate(id, run) {
    const gl = BL.glyph ? BL.glyph(id, { size: 20 }) : null;
    const mark = h('span', { class: 'labs-run-mark' }, gl, h('span', { text: 'Your last run' }));
    const plot = h('div', { class: 'labs-plot' });
    const label = 'Your last run' + (run.title ? ': ' + run.title : '') + '.';
    let drawn = false;
    if (plateChart()) {
      try {
        const ch = new BL.Chart(plot, { plate: true, label: label.replace(/\.$/, ''), aspect: 0.4, minH: 104, maxH: 128 });
        ch.set({ x: { label: run.x.label, unit: run.x.unit }, y: { label: run.y.label, unit: run.y.unit }, series: run.series.map(s => ({ name: s.name, dash: s.dash, pts: s.pts })) });
        plot.classList.add('is-chart'); plot.blLabsChart = ch; drawn = true;
      } catch (e) { clear(plot); drawn = false; }
    }
    if (!drawn) {
      const NS = 'http://www.w3.org/2000/svg', all = [].concat.apply([], run.series.map(s => s.pts)), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
      const x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min(0, Math.min.apply(null, ys)), y1 = Math.max.apply(null, ys);
      const sx = x => 100 * (x - x0) / ((x1 - x0) || 1), sy = y => 100 - 100 * (y - y0) / ((y1 - y0) || 1);
      const svg = document.createElementNS(NS, 'svg');
      for (const [k, v] of [['viewBox', '0 0 100 100'], ['preserveAspectRatio', 'none'], ['class', 'labs-run'], ['aria-hidden', 'true'], ['focusable', 'false']]) svg.setAttribute(k, v);
      const line = (d, cls) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', cls); p.setAttribute('vector-effect', 'non-scaling-stroke'); svg.appendChild(p); };
      line('M0 0V100H100', 'labs-axis');
      run.series.forEach((s, i) => line(s.pts.map((p, j) => (j ? 'L' : 'M') + sx(p[0]).toFixed(2) + ' ' + sy(p[1]).toFixed(2)).join(''), 'labs-s' + (i + 1) + (s.dash || i ? ' is-dash' : '')));
      const unit = u => (u ? NB + u : '');
      plot.appendChild(h('div', { class: 'labs-plot-area' }, svg));
      plot.appendChild(h('div', { class: 'labs-ticks', 'aria-hidden': 'true' },
        h('span', { class: 'labs-tk is-y1', text: tickText(y1) + unit(run.y.unit) }), h('span', { class: 'labs-tk is-y0', text: tickText(y0) }),
        h('span', { class: 'labs-tk is-x0', text: tickText(x0) }), h('span', { class: 'labs-tk is-x1', text: tickText(x1) + unit(run.x.unit) })));
      plot.appendChild(h('span', { class: 'sr', text: label }));
    }
    return [mark, plot];
  }
  function runReads(run) {
    if (!run || !run.lead.length) return null;
    return h('dl', { class: 'labs-reads' }, run.lead.map(r => h('div', { class: 'labs-read' },
      h('dt', { class: 'labs-read-l', text: r.label }),
      h('dd', null, h('span', { class: 'labs-read-v', text: r.value }), r.unit ? h('span', { class: 'labs-read-u', text: NB + r.unit }) : null))));
  }
  // charts drawn in a part that is being replaced let go of their listeners
  function dropCharts(el) {
    if (!el || !el.querySelectorAll) return;
    for (const p of el.querySelectorAll('.labs-plot.is-chart')) { try { if (p.blLabsChart && p.blLabsChart.destroy) p.blLabsChart.destroy(); } catch (e) { /* ignore */ } p.blLabsChart = null; }
  }
  const lit = (id, size) => { try { return BL.litWindow ? BL.litWindow(id, { size: size }) : null; } catch (e) { return null; } };

  // ---------------------------------------------------------------- the key "." (registered once, for every page)
  let S = null;              // the state of the page while All labs is open
  // The filter and the chip of All labs, kept in the history entry itself (history.state.labs, beside the scroll place and the focus that
  // core.js keeps there): a step Back (or forward) to the page, also after a reload, finds the same rows; a new visit starts clean.
  // The entry is the counter core.js keeps in history.state.
  const entryOf = () => { try { const s = history.state; return s && typeof s === 'object' && s.bl !== undefined && s.bl !== null ? String(s.bl) : ''; } catch (e) { return ''; } };
  // The history entry is written once the typing rests (browsers limit how often it may be), and at once when the box is left.
  let keepT = 0;
  function keepSoon() { clearTimeout(keepT); keepT = setTimeout(keepNow, 300); }
  function keepNow() { clearTimeout(keepT); keepT = 0; if (S && S.entry) keep(S.q, S.chip); }
  function keep(q, chip) {
    try {
      const s = history.state && typeof history.state === 'object' ? history.state : null;
      if (!s || String(s.bl) !== S.entry || (s.labs && s.labs.q === q && s.labs.chip === chip)) return;
      history.replaceState(Object.assign({}, s, { labs: { q: q, chip: chip } }), '', location.href);
    } catch (e) { /* the filter is then not kept */ }
  }
  function pinKey() {
    const a = document.activeElement;
    let id = '';
    const t = a && a.closest ? a.closest('[data-labs-id]') : null;
    if (t) id = t.getAttribute('data-labs-id');
    else if (S && S.aside && a && S.aside.contains(a)) id = S.shown;
    if (!id) { try { const r = BL.route ? BL.route() : null; if (r && BL.sections(null, true).some(s => s.id === r.name)) id = r.name; } catch (e) { id = ''; } }
    if (!id || !BL.pins) return false;
    BL.pins.toggle(id);             // it says "<name> pinned" or "<name> unpinned" once
    return true;
  }
  function addKey() {
    if (addKey.done || !BL.ui || !BL.ui.keys || !BL.ui.keys.add) return;
    addKey.done = true;
    BL.ui.keys.add({ id: 'labs-pin', keys: '.', global: true, label: 'Pin or unpin the section in focus, or the section that is open', where: 'All labs and every section', run: pinKey });
  }
  addKey();

  // ---------------------------------------------------------------- tiles
  function pinButton(id, bid, cls) {
    const b = h('button', { type: 'button', class: cls, id: bid, 'data-pin': id, 'aria-pressed': 'false', 'aria-label': 'Pin ' + nameOf(id) });
    b.addEventListener('click', ev => { ev.stopPropagation(); if (BL.pins) BL.pins.toggle(id); });
    return b;
  }
  function tile(s, next) {
    const id = s.id, m = meta(id) || {}, n = setupCount(id), lab = n > 0;
    const blurbId = 'labs-b-' + id, desc = [next ? 'labs-next' : '', m.blurb ? blurbId : ''].filter(Boolean).join(' ');
    const a = h('a', { class: 'labs-a', id: 'labs-t-' + id, href: '#' + id, tabindex: '-1', 'aria-describedby': desc || null, text: nameOf(id) });
    const extra = [];
    if (lab) { if (m.missions > 0) extra.push(plural(m.missions, 'mission', 'missions')); if (m.has3d) extra.push('3D'); }
    const fx = lab ? extra.join(' · ') : fact(id, true);
    const txt = h('div', { class: 'labs-txt' }, a,
      next ? h('span', { class: 'labs-next', id: 'labs-next', text: next.suggested ? 'Suggested' : 'Next step' }) : null,
      m.blurb ? h('p', { class: 'labs-blurb', id: blurbId, text: m.blurb }) : null,
      fx ? h('p', { class: 'labs-fact' + (lab ? ' is-lab' : ''), text: fx }) : null);
    let su = null;
    if (lab) {
      su = h('button', { type: 'button', class: 'labs-su', id: 'labs-su-' + id, tabindex: '-1', 'data-su': id, 'aria-label': plural(n, 'set-up', 'set-ups') + ' in ' + nameOf(id) },
        h('span', { class: 'labs-su-n', text: String(n) }), h('span', { class: 'labs-su-w', text: NB + (n === 1 ? 'set-up' : 'set-ups') }), icon('chevron-right', { size: 16 }));
      su.addEventListener('click', ev => { ev.stopPropagation(); setUps(id, su); });
    }
    const pin = pinButton(id, 'labs-pin-' + id, 'labs-pin');
    pin.setAttribute('tabindex', '-1');
    const li = h('li', { class: 'labs-tile' + (lab ? ' is-lab' : '') + (next ? ' is-next' : ''), 'data-labs-id': id }, h('span', { class: 'labs-lit' }, lit(id, litSize())), txt, su, pin);
    return { id: id, li: li, a: a, su: su, pin: pin, lab: lab };
  }
  function litSize() {
    if (form() === 'cards') return 56;
    let tall = false; try { tall = !!(window.matchMedia && window.matchMedia('(min-height: 1048px)').matches); } catch (e) { tall = false; }
    return tall ? 48 : 40;
  }
  const form = () => (/^(compact|medium)$/.test(tier()) ? 'cards' : 'racks');

  // ---------------------------------------------------------------- the detail (panel and sheet)
  function detail(id, o) {
    o = o || {};
    const m = meta(id) || {}, n = setupCount(id), list = presets(id), name = nameOf(id), pre = o.sheet ? 'labs-sheet' : 'labs-detail';
    const run = lastRunOf(id);
    const plate = h('div', { class: 'labs-plate' + (run ? ' has-run' : '') }, run ? runPlate(id, run) : lit(id, 148));
    const facts = h('p', { class: 'labs-dfacts' });
    const fact1 = (num, word) => facts.appendChild(h('span', null, h('b', { text: num.toLocaleString('en-AU') }), NB + word));
    if (n) fact1(n, n === 1 ? 'set-up' : 'set-ups');
    if (m.missions > 0) {
      let done = 0;
      try { for (const x of BL.missions.list(id, true)) if (BL.missions.state(x.id).done) done++; } catch (e) { done = 0; }
      facts.appendChild(h('span', null, h('b', { text: String(m.missions) }), NB + (m.missions === 1 ? 'mission' : 'missions') + ', ', h('b', { text: String(done) }), NB + 'done'));
    }
    if (m.has3d) facts.appendChild(h('span', { text: '3D' }));
    if (!n) { const f = fact(id); if (f) facts.appendChild(h('span', { text: f })); }
    const last = visits().find(v => sectionOf(v.r) === id);
    facts.appendChild(h('span', { class: 'labs-when', text: last ? whenText(last.t) : 'Not opened yet' }));
    const open = h('a', { class: 'btn primary labs-open', id: pre + '-open', href: '#' + id }, h('span', { class: 'btn-label', text: 'Open ' + name }), icon('arrow-right', { size: 16 }));
    const pin = o.sheet ? null : pinButton(id, pre + '-pin', 'btn quiet icon-only labs-dpin');     // a sheet carries its pin in its head
    const out = [plate, runReads(run),
      h('div', { class: 'labs-dtop' },
        h('p', { class: 'labs-eyebrow', text: groupTitle(m.group || '') + (KIND[m.kind] ? ' · ' + KIND[m.kind] : '') }),
        o.sheet ? null : h('h2', { class: 'labs-dh', id: 'labs-detail-h', text: name }),
        facts),
      h('div', { class: 'labs-dbody' }, m.blurb ? h('p', { class: 'labs-dblurb', text: m.blurb }) : null, h('div', { class: 'labs-drow' }, open, pin))];
    if (list.length) {
      const hid = pre + '-su-h', seenR = new Set(visits().map(v => v.r));
      // the list is one Tab stop (a roving tabindex): ArrowUp and ArrowDown move, Home and End jump, Tab goes on
      const ol = h('ol', { class: 'labs-sulist', id: pre + '-setups', 'aria-labelledby': hid }, list.map((p, i) => {
        const r = id + '-' + p.id;
        return h('li', null, h('a', { class: 'labs-surow', href: '#' + r, tabindex: i ? '-1' : '0' },
          h('span', { class: 'labs-su-k', 'aria-hidden': 'true', text: String(i + 1) }),
          h('span', { class: 'labs-su-t', text: String(p.title || p.id) }),
          seenR.has(r) ? h('span', { class: 'labs-su-seen' }, icon('check', { size: 16 }), h('span', { class: 'sr', text: ', opened before' })) : null));
      }));
      const rove = a => { for (const x of ol.querySelectorAll('a.labs-surow')) x.setAttribute('tabindex', x === a ? '0' : '-1'); };
      ol.addEventListener('focusin', ev => { if (ev.target.matches && ev.target.matches('a.labs-surow')) rove(ev.target); });
      ol.addEventListener('keydown', ev => {
        if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
        const k = ev.key; if (!/^(ArrowUp|ArrowDown|Home|End)$/.test(k)) return;
        const as = [...ol.querySelectorAll('a.labs-surow')], i = as.indexOf(ev.target); if (i < 0) return;
        ev.preventDefault();
        const j = k === 'Home' ? 0 : k === 'End' ? as.length - 1 : Math.max(0, Math.min(as.length - 1, i + (k === 'ArrowDown' ? 1 : -1)));
        rove(as[j]); try { as[j].focus(); } catch (e) { /* ignore */ }
      });
      out.push(h('div', { class: 'labs-sus' },
        h('h3', { class: 'labs-sus-h', id: hid }, h('span', { text: 'Set-ups' }), h('span', { class: 'labs-sus-n', 'aria-hidden': 'true', text: String(list.length) })),
        ol));
    }
    paintPins(out);
    return out;
  }
  function paintPins(scope) {
    const pins = BL.pins ? BL.pins.list() : [];
    const els = [];
    for (const s of [].concat(scope || [])) { if (!s || !s.querySelectorAll) continue; if (s.hasAttribute && s.hasAttribute('data-pin')) els.push(s); for (const e of s.querySelectorAll('[data-pin]')) els.push(e); }
    for (const b of els) {
      const on = pins.indexOf(b.getAttribute('data-pin')) >= 0;
      if (b.getAttribute('aria-pressed') === String(on) && b.firstChild) continue;
      b.setAttribute('aria-pressed', String(on));
      clear(b).appendChild(icon(on ? 'pinned' : 'pin', { size: 16 }) || document.createTextNode(on ? 'Pinned' : 'Pin'));
    }
  }
  // the panel stands beside the racks from 1100 px of view width: the width of #view (the same measure as the tiers), not of the
  // window, so that a page narrowed by the open sidebar or the display column lays itself out again
  const viewW = () => { const v = BL.$('view'); return (v && v.clientWidth) || window.innerWidth || 1280; };
  function setPanel() {
    if (!S) return;
    const on = viewW() >= 1100;
    if (on !== S.layout.hasAttribute('data-panel')) S.layout.toggleAttribute('data-panel', on);
  }
  const panelShown = () => !!(S && S.layout && S.layout.hasAttribute('data-panel'));
  function show(id) {
    if (!S || !id || !S.tiles.has(id)) return;
    const was = S.shown; S.shown = id;
    for (const t of S.tiles.values()) t.li.classList.toggle('is-shown', t.id === id);
    if (was === id && S.aside.firstChild) return;
    dropCharts(S.aside);
    clear(S.aside);
    for (const n of detail(id)) if (n) S.aside.appendChild(n);
    S.aside.setAttribute('aria-labelledby', 'labs-detail-h');
  }
  // the set-ups of a lab: in the panel where it is shown (the focus goes to its list), else in the sheet. There is one sheet a
  // visit: made on first use, then given the lab's title, parts and pin at each opening.
  function setUps(id, opener) {
    if (!S) return;
    if (panelShown()) {
      show(id);
      const f = S.aside.querySelector('.labs-sulist a[tabindex="0"]') || S.aside.querySelector('a[href]');
      if (f) { S.from = bandOf(id); S.via = true; try { f.focus(); } catch (e) { /* ignore */ } S.via = false; }
      return;
    }
    if (S.sh && S.sh.isOpen()) { const same = S.sheetFor === id; S.sh.close('button'); if (same) return; }
    show(id);
    if (!BL.ui || !BL.ui.sheet) return;
    if (!S.sh) {
      const sh = S.sh = BL.ui.sheet({ id: 'labs-sheet', title: '', side: 'right', host: S.layout });
      sh.el.classList.add('labs-sheet');
      // "." in the sheet pins the lab it shows. ui.keys leaves character keys alone while the focus is in an open layer, so the
      // sheet listens for it itself, with the same rules: single keys on, not while typing, nothing prevented already.
      sh.el.addEventListener('keydown', ev => {
        if (ev.key !== '.' || ev.ctrlKey || ev.altKey || ev.metaKey || ev.defaultPrevented || !S || !S.sheetFor || !BL.pins) return;
        let on = true; try { on = BL.ui.keys.single ? BL.ui.keys.single() : true; } catch (e) { on = true; }
        const t = ev.target;
        if (!on || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable))) return;
        ev.preventDefault();
        BL.pins.toggle(S.sheetFor);
      });
      sh.onClose(() => {
        if (!S || S.sh !== sh) return;
        const o = S.sheetOpener;
        if (o) { o.setAttribute('aria-expanded', 'false'); o.removeAttribute('aria-controls'); }
        S.sheetFor = ''; S.sheetOpener = null;
      });
    }
    const sh = S.sh, head = sh.el.querySelector('.ui-sheet-head'), x = sh.el.querySelector('#labs-sheet-close'), tt = sh.el.querySelector('.ui-sheet-title');
    if (tt) tt.textContent = nameOf(id);
    dropCharts(sh.body);
    clear(sh.body).appendChild(h('div', { class: 'labs-sheet-body' }, detail(id, { sheet: true })));
    const old = sh.el.querySelector('#labs-sheet-pin'); if (old) old.remove();
    const pin = pinButton(id, 'labs-sheet-pin', 'btn quiet small icon-only labs-dpin');
    if (head) head.insertBefore(pin, x && x.parentNode === head ? x : null);
    paintPins(pin);
    S.sheetFor = id; S.sheetOpener = opener || null;
    sh.open(opener);
    if (opener) { opener.setAttribute('aria-expanded', 'true'); opener.setAttribute('aria-controls', 'labs-sheet'); }
  }
  // the sheet covers the racks at the inline end and is not modal: when the focus goes anywhere outside it (a press, Shift Tab,
  // a key of another part) it closes, as the rail's fly-out does, and the focus stays where it went. The count that opened it
  // is left out, so that a second press on it closes the sheet as before.
  function sheetGuard(ev) {
    if (!S || !S.sh || !S.sh.isOpen()) return;
    const t = ev.target;
    if (!t || t === document.body || t === document || S.sh.el.contains(t) || t === S.sheetOpener) return;
    S.sh.close('focus');                                   // it gives the focus back to the count; then it goes where it was going
    if (t.isConnected && document.activeElement !== t) { try { t.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  // a set-up count is a disclosure (aria-expanded) only where it opens a sheet, below 1100 px of view width
  function syncSu() {
    if (!S) return;
    const panel = panelShown();
    if (panel === S.panelWas) return;
    S.panelWas = panel;
    for (const t of S.tiles.values()) {
      if (!t.su) continue;
      if (panel) { t.su.removeAttribute('aria-expanded'); t.su.removeAttribute('aria-controls'); }
      else if (!t.su.hasAttribute('aria-expanded')) t.su.setAttribute('aria-expanded', 'false');
    }
    if (panel && S.sh && S.sh.isOpen()) S.sh.close('layout');
  }

  // ---------------------------------------------------------------- keyboard: one Tab stop a rack, arrows by position
  const bandOf = id => { const t = S && S.tiles.get(id); const b = t && t.li.closest('section'); return b ? b.getAttribute('data-g') : ''; };
  const shownTiles = () => [...S.tiles.values()].filter(t => !t.li.hidden && !(t.li.parentNode && t.li.closest('section').hidden));
  function setStop(t) {
    const band = t.li.closest('section'); if (!band) return;
    for (const a of band.querySelectorAll('a.labs-a')) a.setAttribute('tabindex', a === t.a ? '0' : '-1');
  }
  function fixStops() {
    for (const band of S.flow.querySelectorAll('section.labs-band')) {
      const links = [...band.querySelectorAll('a.labs-a')], vis = links.filter(a => !a.closest('li').hidden);
      const cur = vis.find(a => a.getAttribute('tabindex') === '0') || vis[0] || null;
      for (const a of links) a.setAttribute('tabindex', a === cur ? '0' : '-1');
    }
  }
  function go(t) { if (!t) return; setStop(t); try { t.a.focus(); } catch (e) { /* ignore */ } }
  function arrows(ev) {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const k = ev.key; if (!/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End)$/.test(k)) return;
    const li = ev.target && ev.target.closest ? ev.target.closest('li.labs-tile') : null;
    if (!li || !ev.target.matches('a.labs-a')) return;
    const all = shownTiles(), me = all.find(t => t.li === li); if (!me) return;
    ev.preventDefault();
    if (k === 'Home' || k === 'End') {
      const mine = all.filter(t => t.li.parentNode === li.parentNode);
      go(k === 'Home' ? mine[0] : mine[mine.length - 1]); return;
    }
    const R = t => t.li.getBoundingClientRect(), c = R(me);
    const cx = r => r.left + r.width / 2, cy = r => r.top + r.height / 2;
    const sameCol = r => Math.abs(cx(r) - cx(c)) < Math.max(8, c.width / 2);
    const rs = all.filter(t => t !== me).map(t => ({ t: t, r: R(t) }));
    let pick = null;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      const down = k === 'ArrowDown';
      const col = rs.filter(x => sameCol(x.r) && (down ? x.r.top > c.top + 1 : x.r.top < c.top - 1));
      if (col.length) pick = col.reduce((b, x) => (down ? x.r.top < b.r.top : x.r.top > b.r.top) ? x : b);
      else {
        // the end of a column: on to the top of the next column, or back to the foot of the one before
        const other = rs.filter(x => down ? cx(x.r) > cx(c) + c.width / 2 : cx(x.r) < cx(c) - c.width / 2);
        if (other.length) {
          const edge = other.reduce((b, x) => (down ? cx(x.r) < cx(b.r) : cx(x.r) > cx(b.r)) ? x : b), col2 = other.filter(x => Math.abs(cx(x.r) - cx(edge.r)) < Math.max(8, edge.r.width / 2));
          pick = col2.reduce((b, x) => (down ? x.r.top < b.r.top : x.r.top > b.r.top) ? x : b);
        }
      }
    } else {
      const right = k === 'ArrowRight';
      const other = rs.filter(x => right ? cx(x.r) > cx(c) + c.width / 2 : cx(x.r) < cx(c) - c.width / 2);
      if (other.length) {
        const edge = other.reduce((b, x) => (right ? cx(x.r) < cx(b.r) : cx(x.r) > cx(b.r)) ? x : b), col2 = other.filter(x => Math.abs(cx(x.r) - cx(edge.r)) < Math.max(8, edge.r.width / 2));
        pick = col2.reduce((b, x) => Math.abs(cy(x.r) - cy(c)) < Math.abs(cy(b.r) - cy(c)) ? x : b);
      }
    }
    if (pick) go(pick.t);
  }
  const focusables = el => [...el.querySelectorAll('a[href], button:not([disabled])')].filter(e => e.getClientRects().length && !e.closest('[hidden]') && e.getAttribute('tabindex') !== '-1');
  function nextBandStop(g) {
    const bands = [...S.flow.querySelectorAll('section.labs-band')].filter(b => !b.hidden), i = bands.findIndex(b => b.getAttribute('data-g') === g);
    for (let j = i + 1; j < bands.length && i >= 0; j++) { const a = bands[j].querySelector('a.labs-a[tabindex="0"]'); if (a) return a; }
    return null;
  }
  // Tab from a tile reaches what belongs to it: the panel (Open, pin, every set-up) where it shows, else the tile's own set-up
  // count and pin; Tab from the last of those goes on to the next rack, Shift Tab from the first comes back to the tile
  function tabs(ev) {
    if (ev.key !== 'Tab' || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const t = ev.target, li = t && t.closest ? t.closest('li.labs-tile') : null;
    const to = el => { if (!el) return false; ev.preventDefault(); try { el.focus(); } catch (e) { /* ignore */ } return true; };
    if (li && S.flow.contains(li)) {
      const T = S.tiles.get(li.getAttribute('data-labs-id')); if (!T) return;
      if (panelShown()) {
        if (!ev.shiftKey && t === T.a) { S.from = bandOf(T.id); S.via = true; show(T.id); if (!to(focusables(S.aside)[0])) S.via = false; }
        return;
      }
      const chain = [T.a, T.su, T.pin].filter(Boolean), i = chain.indexOf(t);
      if (i < 0) return;
      if (!ev.shiftKey && i < chain.length - 1) to(chain[i + 1]);
      else if (ev.shiftKey && i > 0) to(chain[i - 1]);
      else if (!ev.shiftKey && i === chain.length - 1) to(nextBandStop(bandOf(T.id)));
      return;
    }
    if (S.aside.contains(t) && S.from) {
      const f = focusables(S.aside);
      if (!ev.shiftKey && t === f[f.length - 1]) to(nextBandStop(S.from));
      else if (ev.shiftKey && t === f[0]) { const T = S.tiles.get(S.shown); if (T) to(T.a); }
      return;
    }
    // the sheet sits after the racks in the page: Tab off its end goes on to the next rack, Shift Tab off its start goes back to
    // the count that opened it (the sheet closes on the way, see sheetGuard)
    if (S.sh && S.sh.isOpen() && S.sh.el.contains(t)) {
      const f = focusables(S.sh.el), first = f[0], last = f[f.length - 1];
      if (!ev.shiftKey && (t === last || !f.length)) { const g = bandOf(S.sheetFor); if (!to(nextBandStop(g))) { ev.preventDefault(); S.sh.close('focus'); } }
      else if (ev.shiftKey && (t === first || t.classList.contains('ui-sheet-title'))) { ev.preventDefault(); S.sh.close('focus'); }
    }
  }

  // ---------------------------------------------------------------- filters
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  function hay(id) {
    const m = meta(id) || {};
    return norm([nameOf(id), m.short, groupTitle(m.group || ''), (m.keywords || []).join(' '), m.blurb].join(' '));
  }
  function chipSets() {
    const pins = new Set(BL.pins ? BL.pins.list() : []), opened = openedSet(), path = pathSet();
    return { all: () => true, path: id => path.has(id), pins: id => pins.has(id), new: id => !opened.has(id) };
  }
  function paintChips() {
    const sets = chipSets();
    for (const c of S.chips) {
      const n = [...S.tiles.keys()].filter(sets[c.k]).length;
      c.num.textContent = String(n);
      c.b.setAttribute('aria-pressed', String(S.chip === c.k));
    }
  }
  function apply(speak) {
    const sets = chipSets(), test = sets[S.chip] || sets.all, words = norm(S.q).split(' ').filter(Boolean);
    let n = 0;
    if (S.entry) keepSoon();
    for (const t of S.tiles.values()) {
      const ok = test(t.id) && (!words.length || words.every(w => t.hay.indexOf(w) >= 0));
      t.li.hidden = !ok; if (ok) n++;
    }
    for (const band of S.flow.querySelectorAll('section.labs-band')) band.hidden = ![...band.querySelectorAll('li.labs-tile')].some(li => !li.hidden);
    fixStops();
    paintChips();
    const total = S.tiles.size, filtered = n < total || words.length || S.chip !== 'all';
    S.result.hidden = !filtered;
    S.result.classList.toggle('is-empty', n === 0);
    // nothing matches: the panel goes with the tiles (it would show a section no longer in the list) and the line is the state
    S.layout.toggleAttribute('data-empty', n === 0);
    clear(S.resultText).appendChild(document.createTextNode(n === 0 ? 'No section matches' + (S.q.trim() ? ' “' + S.q.trim() + '”' : '') + '.' : n + ' of ' + total + ' sections shown.'));
    if (S.shown && S.tiles.get(S.shown) && S.tiles.get(S.shown).li.hidden) { const first = shownTiles()[0]; if (first) show(first.id); }
    if (speak) say(n === 0 ? 'No section matches.' : n + (n === 1 ? ' section' : ' sections') + ' shown.');
    // a tile that had the focus and is now hidden hands it to the first tile shown, else to the chip row
    const a = document.activeElement;
    if (a && a !== document.body && S.flow.contains(a) && a.closest('[hidden]')) { const f = shownTiles()[0]; if (f) go(f); else { const c = S.chips.find(x => x.k === S.chip); if (c) c.b.focus(); } }
    return n;
  }

  // ---------------------------------------------------------------- the page
  function build(root) {
    const list = every(), nx = nextNow(), next = nx.id, byGroup = new Map();
    for (const s of list) { if (!byGroup.has(s.group)) byGroup.set(s.group, []); byGroup.get(s.group).push(s); }
    S = { entry: entryOf(), tiles: new Map(), chips: [], chip: 'all', q: '', shown: '', from: '', via: false, sh: null, sheetFor: '', sheetOpener: null, offs: [], panelWas: null, sayT: 0 };
    // the h1 shows "All labs 43" and is named "All labs, 43 sections" (a visually hidden comma would be read with a space before it)
    const count = h('span', { class: 'labs-count' }, String(list.length));
    const input = h('input', { id: 'labs-filter', type: 'search', class: 'labs-input', placeholder: 'Filter by name', autocomplete: 'off', spellcheck: 'false' });
    const find = h('label', { class: 'labs-find', for: 'labs-filter' }, icon('search', { size: 16 }), h('span', { class: 'sr', text: 'Filter the sections by name or topic' }), input);
    const chipRow = h('div', { class: 'labs-chips', id: 'labs-chips', role: 'group', 'aria-label': 'Show' });
    for (const [k, label] of [['all', 'All'], ['path', 'My pathway'], ['pins', 'Pinned'], ['new', 'Not opened yet']]) {
      const num = h('span', { class: 'labs-chip-n', text: '0' });
      const b = h('button', { type: 'button', class: 'labs-chip', id: 'labs-chip-' + k, 'aria-pressed': 'false' }, icon('check', { size: 16 }), h('span', { text: label }), num);
      b.addEventListener('click', () => { S.chip = k; apply(true); });
      S.chips.push({ k: k, b: b, num: num });
    }
    for (const c of S.chips) chipRow.appendChild(c.b);
    input.addEventListener('input', () => {
      S.q = input.value; apply(false);
      clearTimeout(S.sayT); S.sayT = setTimeout(() => { if (S && S.q === input.value) { const n = shownTiles().length; say(n === 0 ? 'No section matches.' : n + (n === 1 ? ' section' : ' sections') + ' shown.'); } }, 700);
    });
    const resultText = h('span', null);
    const reset = h('button', { type: 'button', class: 'btn quiet small labs-reset', id: 'labs-reset' }, h('span', { class: 'btn-label', text: 'Show all' }));
    input.addEventListener('blur', keepNow);
    reset.addEventListener('click', () => { S.q = ''; input.value = ''; S.chip = 'all'; apply(true); try { input.focus(); } catch (e) { /* ignore */ } });
    S.result = h('p', { class: 'labs-result', id: 'labs-result', hidden: true }, resultText, reset);
    S.resultText = resultText;
    const head = h('header', { class: 'labs-head' }, h('h1', { class: 'labs-title', 'aria-label': 'All labs, ' + list.length + ' sections' }, h('span', null, 'All labs'), count), h('div', { class: 'labs-tools' }, find, chipRow));
    const flow = h('div', { class: 'labs-flow', id: 'labs-bands', 'data-form': form() });
    for (const g of groups()) {
      const secs = byGroup.get(g); if (!secs || !secs.length) continue;
      const hid = 'labs-h-' + g, gi = BL.ui && BL.ui.GROUP_ICON ? BL.ui.GROUP_ICON[g] : null;
      const tiles = secs.map(s => tile(s, s.id === next ? nx : null));
      const anyLab = tiles.some(t => t.lab);
      const band = h('section', { class: 'labs-band', id: 'labsband-' + g, 'data-g': g, 'aria-labelledby': hid },
        h('h2', { class: 'labs-band-h', id: hid, tabindex: '-1' }, gi ? icon(gi, { size: 16 }) : null, h('span', { class: 'labs-band-t', text: groupTitle(g) }), anyLab ? h('span', { class: 'labs-band-k', 'aria-hidden': 'true', text: 'Set-ups' }) : null),
        h('ul', { class: 'labs-list', role: 'list' }, tiles.map(t => t.li)));
      for (const t of tiles) { t.hay = hay(t.id); S.tiles.set(t.id, t); }
      flow.appendChild(band);
    }
    const aside = h('aside', { class: 'labs-detail', id: 'labs-detail', 'aria-labelledby': 'labs-detail-h' });
    const layout = h('div', { class: 'labs-layout' }, flow, aside);
    const wrap = h('div', { class: 'wrap labs-page' }, head, S.result, layout);
    Object.assign(S, { root: root, wrap: wrap, flow: flow, aside: aside, layout: layout, input: input });
    root.appendChild(wrap);
    setPanel();
    fixStops();
    paintPins(wrap);
    const kept = S.entry && BL.navKind && BL.navKind() === 'back' && history.state ? history.state.labs : null;
    if (kept) { S.q = String(kept.q || ''); S.chip = S.chips.some(c => c.k === kept.chip) ? kept.chip : 'all'; input.value = S.q; }
    apply(false);
    // on arrival the panel shows the Continue target (for a newcomer the suggested mission's lab), else the first lab of the
    // chosen pathway, else the first lab
    const path = pathSet(), labs = [...S.tiles.values()].filter(t => t.lab);
    const first = next && S.tiles.has(next) ? next : ((labs.find(t => path.has(t.id)) || labs[0] || [...S.tiles.values()][0] || {}).id);
    if (first) { show(first); if (next === first) setStop(S.tiles.get(first)); }
    // events
    // what was typed or chosen is in the history entry before anything opened from here takes its place
    wrap.addEventListener('click', keepNow, true);
    window.addEventListener('pagehide', keepNow); S.offs.push(() => window.removeEventListener('pagehide', keepNow));
    flow.addEventListener('keydown', arrows);
    wrap.addEventListener('keydown', tabs);
    flow.addEventListener('focusin', ev => {
      const li = ev.target.closest ? ev.target.closest('li.labs-tile') : null; if (!li) return;
      const T = S.tiles.get(li.getAttribute('data-labs-id')); if (!T) return;
      if (ev.target === T.a) setStop(T);
      show(T.id);
    });
    flow.addEventListener('pointerdown', ev => { const li = ev.target.closest ? ev.target.closest('li.labs-tile') : null; if (li) show(li.getAttribute('data-labs-id')); });
    // the panel remembers the rack it was reached from by Tab (or by a set-up count) only; any other way in forgets it
    aside.addEventListener('focusin', ev => { if (ev.relatedTarget && aside.contains(ev.relatedTarget)) return; if (!S.via) S.from = ''; S.via = false; });
    if (BL.pins && BL.pins.on) S.offs.push(BL.pins.on(() => { if (!S) return; paintPins([S.wrap].concat(S.sh ? [S.sh.el] : [])); if (S.chip === 'pins') apply(false); else paintChips(); }));
    const relayout = () => {
      if (!S) return;
      const f = form();
      if (f !== S.flow.getAttribute('data-form') || litSize() !== S.lit) {
        S.flow.setAttribute('data-form', f); S.lit = litSize();
        for (const t of S.tiles.values()) { const box = t.li.querySelector('.labs-lit'); if (box) { clear(box); const l = lit(t.id, S.lit); if (l) box.appendChild(l); } }
      }
      syncSu();
    };
    S.lit = litSize();
    try { if (BL.ui && BL.ui.onTier) S.offs.push(BL.ui.onTier(relayout)); } catch (e) { /* the form is set once */ }
    try {
      const mq = window.matchMedia ? window.matchMedia('(min-height: 1048px)') : null;
      if (mq && mq.addEventListener) { mq.addEventListener('change', relayout); S.offs.push(() => mq.removeEventListener('change', relayout)); }
    } catch (e) { /* the tile height is set once */ }
    // the panel follows the width of the view (#view), measured
    try {
      if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => { setPanel(); syncSu(); });
        ro.observe(BL.$('view') || wrap); ro.observe(wrap); S.offs.push(() => ro.disconnect());
      }
    } catch (e) { /* measured once */ }
    const onResize = () => { setPanel(); syncSu(); };
    window.addEventListener('resize', onResize); S.offs.push(() => window.removeEventListener('resize', onResize));
    document.addEventListener('focusin', sheetGuard); S.offs.push(() => document.removeEventListener('focusin', sheetGuard));
    syncSu();
  }

  // the route of one area: its rack's heading takes the focus, and the page scrolls to it when it is not in view
  function toBand(g, quiet) {
    if (!S) return false;
    const band = BL.$('labsband-' + g), hd = BL.$('labs-h-' + g); if (!band || !hd || band.hidden) return false;
    try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }      // measured from the top, wherever the page before was
    const bar = document.querySelector('header.top'), r = band.getBoundingClientRect(), top = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 48;
    if (r.top < top || r.bottom > (window.innerHeight || 0)) { try { window.scrollTo(0, Math.max(0, Math.round(r.top + (window.scrollY || 0) - top - 12))); } catch (e) { /* ignore */ } }
    try { hd.focus(quiet ? { preventScroll: true, focusVisible: false } : { preventScroll: true }); } catch (e) { /* ignore */ }
    return true;
  }

  BL.views.labs = {
    title: 'All labs',
    enter(root, arg) {
      try { document.documentElement.setAttribute('data-page', 'launcher'); if (BL.sideNow) BL.sideNow(); } catch (e) { /* the attribute only styles the shell */ }
      addKey();
      const known = !arg || BL.GROUPS.some(g => g[0] === arg);
      build(root);
      if (!known) BL.unknownArg('labs', arg, 'area');
    },
    // an area's address goes to its rack (core.js calls this once the page is built); a step Back, or a reload lower down the page,
    // keeps the place and the focus it had
    place(root, arg, o) {
      if (!arg || !BL.GROUPS.some(g => g[0] === arg) || (o && o.target)) return false;
      const ok = toBand(arg, !!o && o.kind === 'load');
      // the panel opens on that area too: the Continue target where it stands there, else the area's first section shown
      if (ok) {
        const band = BL.$('labsband-' + arg), its = shownTiles().filter(t => band.contains(t.li)), T = its.find(t => t.li.classList.contains('is-next')) || its[0];
        band.classList.add('is-asked');
        if (T) { show(T.id); setStop(T); }
      }
      return ok;
    },
    leave() {
      if (!S) return;
      clearTimeout(S.sayT); clearTimeout(keepT);
      if (S.sh) { try { if (S.sh.isOpen()) S.sh.close('leave'); } catch (e) { /* ignore */ } dropCharts(S.sh.el); if (S.sh.el.parentNode) S.sh.el.parentNode.removeChild(S.sh.el); }
      dropCharts(S.aside);
      for (const f of S.offs) { try { f(); } catch (e) { /* ignore */ } }
      S = null;
    },
  };
  BL.launcher = { shown: () => (S ? S.shown : null), next: () => nextTarget(), sectionOf: sectionOf };
})();
