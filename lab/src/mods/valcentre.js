// Validation centre: the benchmark registry (lab/validation/benchmarks.json, embedded by the build as BL.BENCHMARKS)
// shown on the reference frame (BL.ui.page), one benchmark at a time, with the list of all and the register of open
// discrepancies below it and an outline beside them. Every number on this page is read from the registry, and every result in the registry names
// the run file it came from (tools/t_benchmarks.mjs checks that the quoted text is in that file). Nothing is computed
// or typed here; only the way plain text writes a symbol (+-, mu_en/rho, cm2) is set as the rest of the program sets it (typeset). Route: #validation or #validation-<benchmark id>.
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const TIER = { regression: ['Internal consistency', ''], analytic: ['Analytic expectation', 'accent'], secondcode: ['Own second code', 'accent'], published: ['Published reference', 'accent'], independent: ['Independent validation', 'good'] };
  const VERDICT = { pass: ['Agrees', 'good'], bias: ['Known bias', 'warn'], unresolved: ['Unresolved', 'warn'], fail: ['Fails', 'bad'], reported: ['Reported only', ''], pending: ['Needs reference data', 'warn'] };
  const CSS = `
    .valc-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-4) var(--sp-5); align-items: start; }
    .valc-main { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
    .valc-main > section, .valc-main .panel { scroll-margin-top: calc(var(--top-h) + var(--sp-4)); }
    .valc-grid.beside { grid-template-columns: 208px minmax(0, 1fr); }
    .valc-grid:not(.beside) .valc-spine > .eyebrow { display: none; }
    .valc-side { position: sticky; top: calc(var(--top-h) + var(--sp-5)); }
    .valc-one { display: flex; flex-direction: column; gap: var(--sp-3); min-width: 0; }
    .valc-one > h3 { margin: var(--sp-2) 0 0; font-size: var(--t-xl); line-height: var(--lh-head); overflow-wrap: anywhere; }
    .valc-one > h3 .num { display: block; font-size: var(--t-s); font-weight: var(--w-num); color: var(--ink-2); }
    .valc-find { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-3) var(--sp-4); align-items: end; }
    #view[data-tier="compact"] .valc-find { grid-template-columns: minmax(0, 1fr); }
    .valc-find > .valc-wide { grid-column: 1 / -1; min-width: 0; }
    .valc-find .input { width: 100%; }
    .valc-desc p { margin: 0; max-width: 72ch; }
    .valc-kv { display: grid; grid-template-columns: minmax(0, max-content) minmax(0, 1fr); gap: var(--sp-1) var(--sp-4); margin: 0; }
    .valc-kv dt { color: var(--ink-2); max-width: 14em; }
    .valc-kv dd { margin: 0; overflow-wrap: anywhere; max-width: 72ch; }
    .valc-code { font-family: var(--font-m); font-size: var(--t-s); background: var(--well); padding: var(--sp-2) var(--sp-3); border-radius: var(--r-s); overflow-wrap: anywhere; }
    .valc-list { margin: 0; padding-left: var(--sp-5); display: flex; flex-direction: column; gap: var(--sp-1); max-width: 72ch; }
    #valc-all :is(tbody th, td:last-child), #valc-disc tbody th { white-space: nowrap; }
    #valc-all tbody th a { display: inline-block; min-height: 24px; padding-block: 3px; margin-block: -3px; }
    #valc-disc tbody th { vertical-align: top; }
    .valc-about { display: flex; flex-direction: column; gap: var(--sp-3); }
    .valc-about p { margin: 0; max-width: 72ch; }
    @media (max-width: 767.98px) { .valc-kv { grid-template-columns: minmax(0, 1fr); } .valc-kv dd { margin-bottom: var(--sp-2); } }
  `;
  const V = { chart: null };
  const reg = () => BL.BENCHMARKS || { benchmarks: [], discrepancies: [] };
  const routeId = id => String(id).toLowerCase().replace(/[^a-z0-9-]/g, '-');
  // plain text of the registry as the page shows it: ± for +-, × between numbers, cm² for cm2, and μ, en, col, steel and the like as
  // symbols with their subscripts. The registry itself, the commands, the file names and the condition as coded stay as they are written.
  const SYM = [[/(\d|cm|fluence|\)) x (?=\d|mu_|\()/g, '$1 × '], [/\+-/g, '±'], [/\b(cm|mm|m)([23])\b/g, (m, u, n) => u + (n === '2' ? '²' : '³')], [/([a-z)])\^2\b/g, '$1²'],
    [/\bmu_en\/rho\b/g, 'μ_en/ρ'], [/\bmu_en\/mu\b/g, 'μ_en/μ'], [/\bmu_(en|coh)\b/g, 'μ_$1'], [/\bK_col\b/g, 'K_col']];
  const SUB = /(μ|\bK|\bTVL)_(en|coh|col|steel|iron)\b/g;
  const marked = t => SYM.reduce((s, r) => s.replace(r[0], r[1]), String(t));
  const plain = t => (t === undefined || t === null ? t : marked(t).replace(SUB, '$1$2'));            // for a chart, an option, a name
  const typeset = t => {                                                                                // for the page: text and sub elements
    if (t === undefined || t === null || t === '') return t;
    const s = marked(t), out = []; let at = 0;
    s.replace(SUB, (m, sym, sub, i) => { out.push(s.slice(at, i) + sym, h('sub', { text: sub })); at = i + m.length; return m; });
    return out.concat(s.slice(at));
  };
  const kv = rows => h('dl', { class: 'valc-kv small' }, rows.filter(r => r && r[1] !== undefined && r[1] !== null && r[1] !== '').map(r => [h('dt', { text: r[0] }), h('dd', null, r[1])]));
  const list = items => h('ul', { class: 'valc-list small' }, (items || []).map(t => h('li', null, typeset(t))));

  // the chart: reference and calculation against the benchmark's x, with the reference uncertainty as a band and the
  // residual (calculated minus reference, in the reference's own unit or in standard uncertainties) below
  function chartSpec(b) {
    const pts = b.points || [], named = (o, n) => ({ name: plain(o ? o.name : n), unit: plain(o ? o.unit : '') }), x = named(b.x, 'case'), y = named(b.y, 'value'), title = plain(b.title);
    if (!pts.length) return { x: { label: x.name, unit: x.unit }, y: { label: y.name, unit: y.unit }, series: [], empty: b.needs_independent_reference ? 'Waiting for reference data' : 'No plotted points', label: title };
    const ref = pts.filter(p => typeof p.ref === 'number'), calc = pts.filter(p => typeof p.calc === 'number');
    const series = [];
    if (ref.length) series.push({ name: 'Reference', color: '--s1', pts: ref.map(p => [p.x, p.ref]), markers: 'square', dash: [4, 3], band: ref.filter(p => typeof p.ref_unc === 'number').map(p => [p.x, p.ref - p.ref_unc, p.ref + p.ref_unc]) });
    if (calc.length) series.push({ name: 'Beamline Lab', color: '--s2', pts: calc.map(p => [p.x, p.calc]), markers: 'circle', band: calc.filter(p => typeof p.calc_unc === 'number').map(p => [p.x, p.calc - p.calc_unc, p.calc + p.calc_unc]), bandStyle: 'bars' });
    const both = pts.filter(p => typeof p.ref === 'number' && typeof p.calc === 'number');
    // fit the y axis to the values and their uncertainties, so a 1 % difference is visible (never from zero)
    const vals = [];
    for (const p of pts) for (const [v, u] of [[p.ref, p.ref_unc], [p.calc, p.calc_unc]]) if (typeof v === 'number') vals.push(v - (u || 0), v + (u || 0));
    let lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    const pad = Math.max((hi - lo) * 0.25, Math.abs(hi) * 0.005, 1e-9); lo -= pad; hi += pad;
    const spec = { x: { label: x.name, unit: x.unit }, y: { label: y.name, unit: y.unit, min: lo, max: hi }, series: series, legendAlways: true, label: title + ': reference and calculated values', file: 'validation-' + routeId(b.id) };
    // one point has no range of its own: it is drawn in the middle of the axis
    const xs = pts.map(p => p.x), x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    if (x0 === x1) { spec.x.min = x0 - (Math.abs(x0) || 1) / 2; spec.x.max = x0 + (Math.abs(x0) || 1) / 2; }
    if (both.length) {
      const rel = b.residual === 'relative';
      spec.diff = { label: rel ? 'Calculated / reference − 1' : 'Calculated − reference', unit: rel ? '%' : y.unit, symmetric: true,
        series: [{ name: 'Residual', color: '--ink-2', dash: [2, 3], markers: 'diamond', pts: both.map(p => [p.x, rel ? 100 * (p.calc / p.ref - 1) : p.calc - p.ref]),
          band: both.filter(p => typeof p.calc_unc === 'number').map(p => { const r = rel ? 100 * (p.calc / p.ref - 1) : p.calc - p.ref, u = rel ? 100 * p.calc_unc / p.ref : p.calc_unc; return [p.x, r - u, r + u]; }), bandStyle: 'bars' }] };
    }
    return spec;
  }

  function significance(b) {
    const both = (b.points || []).filter(p => typeof p.ref === 'number' && typeof p.calc === 'number' && (typeof p.calc_unc === 'number' || typeof p.ref_unc === 'number'));
    if (!both.length) return null;
    let worst = 0;
    for (const p of both) { const u = Math.hypot(p.calc_unc || 0, p.ref_unc || 0); if (u > 0) worst = Math.max(worst, Math.abs(p.calc - p.ref) / u); }
    return worst;
  }

  BL.views.validation = {
    enter(root, arg) {
      BL.addStyle('valc', CSS);
      const R = reg(), all = R.benchmarks || [];
      const ux = BL.ui, st = BL.store.get('valc', {}) || {};
      let tier = st.tier || 'all', later = 0;
      const byRoute = arg ? all.find(b => routeId(b.id) === arg) : null;
      // with nothing asked for and nothing kept, the first benchmark whose points make a curve
      let cur = byRoute || all.find(b => b.id === st.id) || all.find(b => (b.points || []).length > 1) || all[0];
      const page = ux.page({ id: 'valc', section: 'validation', title: 'Validation centre',
        purpose: 'Every benchmark the engine is checked against, with its reference, the result of its last recorded run and its limits.' });
      page.root.setAttribute('data-raw', '');      // names of files and of the engine's values stay as they are typed
      root.appendChild(page.root);
      if (arg && !byRoute) BL.unknownArg('validation', arg, 'benchmark');
      const panel = (title, kids, o) => ux.panel(title, kids, Object.assign({}, o, { class: 'pp' + (o.class ? ' ' + o.class : '') }));
      if (!all.length) { page.body.appendChild(ux.callout('warn', 'The benchmark registry is not part of this build.')); return; }

      const pick = h('div');
      const tiers = [['all', 'All']].concat(Object.keys(TIER).map(k => [k, TIER[k][0]])).concat([['pending', 'Needs reference']]);
      const inTier = b => tier === 'all' || (tier === 'pending' ? !!b.needs_independent_reference : b.tier === tier);
      // the address wins over a kind kept from an earlier visit: a benchmark outside that kind opens with every kind shown
      if (byRoute && !inTier(byRoute)) tier = 'all';
      const search = h('input', { class: 'input', id: 'valc-search', type: 'search', autocomplete: 'off' });
      function buildPick() {
        BL.clear(pick);
        const q = search.value.trim().toLowerCase(), shown = all.filter(b => inTier(b) && (!q || (b.id + ' ' + b.title + ' ' + (b.domain || '')).toLowerCase().includes(q)));
        if (!shown.length) { pick.appendChild(h('p', { class: 'small muted', id: 'valc-none', text: 'No benchmark matches.' })); return; }
        if (!shown.includes(cur)) cur = shown[0];
        pick.appendChild(ux.select({ id: 'valc-pick', label: 'Benchmark', value: cur.id, items: shown.map(b => [b.id, b.id + ': ' + plain(b.title)]), onChange: v => { choose(all.find(b => b.id === v)); } }));
      }
      function save() { BL.store.set('valc', { tier: tier, id: cur && cur.id }); }
      // the address follows the benchmark, so it can be sent on or come back to
      function address() { clearTimeout(later); later = 0; save(); if (cur) BL.link('validation-' + routeId(cur.id), plain(cur.title)); }
      function choose(b) { cur = b; address(); show(); }
      // a kind or a search that leaves the benchmark out takes the first one that fits, and the address goes with it; while a word is being
      // typed the address waits for the typing to rest, so the benchmarks passed on the way are not visits
      search.addEventListener('input', () => { const was = cur; buildPick(); if (cur !== was) { show(); clearTimeout(later); later = setTimeout(address, 400); } });
      search.addEventListener('change', () => { if (later) address(); });
      ux.onLeave(() => clearTimeout(later));
      const counts = {}; for (const b of all) counts[b.verdict] = (counts[b.verdict] || 0) + 1;
      const main = h('div', { class: 'valc-main' }), chartBox = h('div', { id: 'valc-chart' }), tiles = ux.tiles([], { id: 'valc-tiles' });
      const words = h('div', { class: 'valc-desc stack' }), conf = h('div', { class: 'stack' }), lim = h('div', { class: 'stack' }), refs = h('div', { class: 'stack' });
      // first how the whole set stands, then one benchmark of it
      main.appendChild(h('div', { class: 'pp-strip', id: 'valc-overview', role: 'group', 'aria-label': 'How the whole set stands' }, ux.tiles([['n', 'Benchmarks', all.length], ['pass', 'Agree', counts.pass || 0], ['bias', 'Known bias or unresolved', (counts.bias || 0) + (counts.unresolved || 0)], ['wait', 'Waiting for reference data', all.filter(b => b.needs_independent_reference).length], ['indep', 'Independent validations', all.filter(b => b.tier === 'independent').length]].map(t => ux.tile({ id: 'valc-r-' + t[0], label: t[1], value: String(t[2]), class: t[2] ? null : 'pp-zero' })))));
      main.appendChild(panel('Choose a benchmark', h('div', { class: 'valc-find' },
        ux.field('Search benchmarks', search, { id: 'valc-search' }), pick,
        h('div', { class: 'valc-wide' }, ux.seg({ id: 'valc-tier', label: 'Kind', items: tiers, value: tier, onChange: v => { const was = cur; tier = v; buildPick(); if (cur !== was) choose(cur); else save(); } }))), { id: 'valc-find' }));
      const chosen = h('h3', { id: 'valc-chosen' });
      main.appendChild(h('div', { class: 'valc-one' }, chosen, h('div', { class: 'pp-strip' }, tiles)));
      main.appendChild(panel('Reference and calculation', chartBox, { id: 'valc-chart-panel' }));
      V.chart = new BL.Chart(chartBox, { aspect: 0.5, maxH: 420, minH: 240 });
      main.appendChild(panel('Benchmark', words, { id: 'valc-desc' }));
      main.appendChild(h('div', { class: 'pp-two' }, panel('Reproduce this run', conf, { id: 'valc-config' }), panel('Reference and provenance', refs, { id: 'valc-refs' })));
      main.appendChild(panel('Limitations and open questions', lim, { id: 'valc-limits-panel' }));
      main.appendChild(panel('All benchmarks', [
        h('p', { class: 'small muted', text: 'Registry updated ' + R.updated + ', for program version ' + R.program_version + '.' }),
        ux.table({ id: 'valc-all', sortable: true, caption: 'All benchmarks in the registry', columns: [{ key: 'id', label: 'Id', rowHeader: true }, { key: 'title', label: 'Benchmark', wide: true }, { key: 'kind', label: 'Kind' }, { key: 'verdict', label: 'Verdict' }, { key: 'date', label: 'Last run' }],
          rows: all.map(b => ({ key: b.id, id: { value: b.id, text: h('a', { href: '#validation-' + routeId(b.id), text: b.id }) }, title: { value: b.title, text: h('span', null, typeset(b.title)) }, kind: TIER[b.tier] ? TIER[b.tier][0] : b.tier, verdict: (VERDICT[b.verdict] || [b.verdict])[0], date: b.result && b.result.date ? b.result.date : 'none' })) })], { id: 'valc-all-panel', flush: true }));
      const disc = R.discrepancies || [];
      main.appendChild(panel('Register of unresolved scientific discrepancies', disc.length ? ux.table({ id: 'valc-disc', caption: 'Register of unresolved scientific discrepancies', stack: true, columns: [{ label: 'Id', rowHeader: true }, { label: 'Discrepancy', wide: true }, { label: 'Severity' }, { label: 'Status', wide: true }],
        rows: disc.map(d => [d.id, h('div', { class: 'stack' }, h('span', null, typeset(d.title)), d.detail ? ux.disclosure('What is known about ' + d.id, h('p', { class: 'pp-prose' }, typeset(d.detail)), { id: 'valc-d-' + routeId(d.id) }) : null), d.severity, h('span', null, typeset(d.status))]) }) : h('p', { class: 'small muted', text: 'None recorded.' }), { id: 'valc-disc-panel', flush: true }));
      main.appendChild(panel('About this page and its limits', h('div', { class: 'valc-about' }, h('p', { id: 'valc-limits', text: 'The results shown are those recorded in the registry from named runs of the Node test suites; this page does not run them. No benchmark here has yet been compared with independently generated EGSnrc or Geant4 data: the ones that need it say so. Some published reference values are recalled rather than read from the source, and are marked.' }), h('p', { text: 'Five kinds of benchmark are kept apart. Internal consistency checks (energy balance, tallies that add up) show the code does what it says, not that the physics is right. Analytic expectations (exp(−μx), a Fano ratio of 1, the inverse square law) test the transport against an exact answer. Own second code: the reference is calculated with a second program of our own that uses the same cross-sections and the same model of the interactions; it tests the transport, the geometry and the scoring, not the data. Published references compare with a table or measurement from the literature. Independent validation would compare with a separate, trusted code or measurement made for the purpose; there is none yet.' }),
          h('p', { text: 'Each benchmark records its seed and number of histories, so the run can be repeated exactly with the command shown. A result older than the engine it describes is a regression risk: run the suite again before quoting it.' }),
          ux.callout('warn', h('p', null, h('b', { text: 'Not a certification. ' }), 'This is the developers’ record of what the engine reproduces, for teaching. It is not an independent external review.'))), { id: 'valc-about' }));

      // the outline: the kit's spine, one entry a part. It stands beside the content where there is room; else it is one line that opens, so
      // the page begins on the first screen. It marks the part the reader is in.
      const PARTS = [['valc-find', 'Choose a benchmark'], ['valc-chart-panel', 'Reference and calculation'], ['valc-desc', 'Benchmark'], ['valc-config', 'Reproduce this run'], ['valc-refs', 'Reference and provenance'], ['valc-limits-panel', 'Limitations'], ['valc-all-panel', 'All benchmarks'], ['valc-disc-panel', 'Discrepancies'], ['valc-about', 'About this page']];
      let here = PARTS[0][0], gone = null;      // the part marked; the part last chosen from the outline
      const mark = id => { if (id === here) return; here = id; for (const p of PARTS) { const a = BL.$('valc-go-' + p[0].slice(5)); if (a) { if (p[0] === id) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); } } };
      const goPart = id => { contents.open = false; const t = BL.$(id + '-title'), p = BL.$(id); if (!t || !p) return; gone = id; mark(id); t.setAttribute('tabindex', '-1'); p.scrollIntoView({ behavior: ux.reduced() ? 'auto' : 'smooth', block: 'start' }); t.focus({ preventScroll: true }); };
      const spine = ux.reading({ id: 'valc-outline', toc: false, spine: { label: 'On this page', items: PARTS.map((p, i) => ({ id: 'valc-go-' + p[0].slice(5), label: p[1], current: !i, onSelect: () => goPart(p[0]) })) } }).spine;
      spine.classList.add('valc-spine');
      const fold = h('div'), contents = ux.disclosure('On this page', fold, { id: 'valc-contents' }), side = h('div', { class: 'valc-side' }), grid = h('div', { class: 'valc-grid' }, contents, side, main);
      const place = () => { const beside = !['compact', 'medium'].includes(ux.tier()); grid.classList.toggle('beside', beside); (beside ? side : fold).appendChild(spine); contents.hidden = beside; side.hidden = !beside; };
      place(); ux.onLeave(ux.onTier(place));
      page.body.appendChild(grid);
      // the part the reader is in: the last one whose top has passed the upper third of the window; at the end of the page the last one. A part
      // chosen from the outline that cannot come up so far (it stands beside another, or near the end) stays marked while its top is in sight.
      let frame = 0;
      const look = () => {
        frame = 0;
        const H = window.innerHeight || 0, top = id => { const e = BL.$(id); return e && e.getBoundingClientRect ? e.getBoundingClientRect().top : Infinity; };
        if (gone) { const y = top(gone); if (y > -8 && y < H * 0.9) { mark(gone); return; } gone = null; }
        const doc = document.documentElement;
        if (doc.scrollHeight - (window.scrollY || 0) - H < 4) { mark(PARTS[PARTS.length - 1][0]); return; }
        let id = PARTS[0][0], y0 = -Infinity; for (const p of PARTS) { const y = top(p[0]); if (y <= H / 3 && y > y0) { id = p[0]; y0 = y; } }
        mark(id);
      };
      const onScroll = () => { if (!frame) frame = requestAnimationFrame(look); };
      window.addEventListener('scroll', onScroll, { passive: true });
      ux.onLeave(() => { window.removeEventListener('scroll', onScroll); if (frame) cancelAnimationFrame(frame); });

      function show() {
        const b = cur;
        BL.clear(chosen); BL.clear(tiles); BL.clear(words); BL.clear(conf); BL.clear(lim); BL.clear(refs);
        if (!b) { V.chart.set({ series: [], empty: 'No benchmark selected.' }); return; }
        const v = VERDICT[b.verdict] || [b.verdict, ''], k = TIER[b.tier] || [b.tier, ''], sig = significance(b), sim = b.simulation || {};
        chosen.appendChild(h('span', { class: 'num', text: b.id })); for (const n of typeset(b.title)) chosen.appendChild(typeof n === 'string' ? document.createTextNode(n) : n);
        for (const t of [ux.tile({ id: 'valc-t-verdict', label: 'Verdict', value: v[0], state: v[1], class: 'pp-word' }), ux.tile({ id: 'valc-t-kind', label: 'Kind', value: k[0], class: 'pp-word' }),
          ux.tile({ id: 'valc-t-hist', label: 'Histories', value: sim.histories ? fmt.int(sim.histories) : 'n/a', sub: sim.seed !== undefined ? 'seed ' + sim.seed : '' }),
          ux.tile({ id: 'valc-t-sig', label: 'Largest difference', value: sig === null ? 'n/a' : fmt.fix(sig, 1), unit: sig === null ? '' : 'σ', sub: sig === null ? 'no stated uncertainty' : 'combined standard uncertainty' })]) tiles.appendChild(t);
        V.chart.set(chartSpec(b));
        if (b.description) words.appendChild(h('p', null, typeset(b.description)));
        words.appendChild(kv([['Domain', b.domain], ['Quantities', typeset((b.quantities || []).map(q => q.name + (q.unit ? ' (' + q.unit + ')' : '')).join('; '))], ['Geometry', typeset(b.geometry)], ['Acceptance', typeset(b.acceptance && b.acceptance.rule)],
          ['As coded', b.acceptance && b.acceptance.as_coded], ['Result', typeset(b.result && b.result.summary)], ['Run', b.result && b.result.run ? b.result.run + (b.result.date ? ' (' + b.result.date + ')' : '') : 'not run']]));
        conf.appendChild(kv([['Suite', sim.suite], ['Check', sim.test], ['Grid', typeset(sim.grid)], ['Source', typeset(sim.source)], ['Histories', sim.histories ? fmt.int(sim.histories) : null], ['Seed', sim.seed !== undefined ? String(sim.seed) : null], ['Cut-offs', typeset(sim.cutoffs)], ['Calculated uncertainty', typeset(b.result && b.result.uncertainty)]]));
        if (sim.command) conf.appendChild(h('div', { class: 'valc-code', id: 'valc-cmd', text: sim.command }));
        const r = b.reference || {};
        refs.appendChild(kv([['Reference kind', r.kind], ['Provenance', typeset(r.provenance)], ['Reference uncertainty', typeset(r.uncertainty)], ['Note', typeset(r.provenance_note)]]));
        if ((r.citations || []).length) refs.appendChild(list(r.citations));
        if ((r.datasets || []).length) refs.appendChild(h('div', null, h('h4', { class: 'legend', text: 'Datasets' }), list(r.datasets)));
        if (b.needs_independent_reference) refs.appendChild(ux.callout('warn', h('p', { class: 'small' }, h('b', { text: 'Needs independent reference data (' + b.needs_independent_reference.code + '). ' }), typeset(b.needs_independent_reference.what))));
        lim.appendChild((b.limitations || []).length ? list(b.limitations) : h('p', { class: 'small muted', text: 'None recorded.' }));
        if ((b.discrepancies || []).length) lim.appendChild(h('p', { class: 'small', text: 'Open discrepancies: ' + b.discrepancies.join(', ') + ' (see the register below).' }));
      }
      buildPick(); show();
    },
    leave() { if (V.chart) { V.chart.destroy(); V.chart = null; } },
  };
  BL.addSection('ref', 'validation', 'Validation centre', 21);
})();
