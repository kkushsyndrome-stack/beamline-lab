// Validation centre: the benchmark registry (lab/validation/benchmarks.json, embedded by the build as BL.BENCHMARKS)
// shown as a workbench. Every number on this page is read from the registry, and every result in the registry names
// the run file it came from (tools/t_benchmarks.mjs checks that the quoted text is in that file). Nothing is computed
// or typed here. Route: #validation or #validation-<benchmark id>.
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const TIER = { regression: ['Internal consistency', ''], analytic: ['Analytic expectation', 'accent'], secondcode: ['Own second code', 'accent'], published: ['Published reference', 'accent'], independent: ['Independent validation', 'good'] };
  const VERDICT = { pass: ['Agrees', 'good'], bias: ['Known bias', 'warn'], unresolved: ['Unresolved', 'warn'], fail: ['Fails', 'bad'], reported: ['Reported only', ''], pending: ['Needs reference data', 'warn'] };
  const CSS = '.valc-desc p{margin:0 0 8px}.valc-kv{display:grid;grid-template-columns:minmax(120px,max-content) 1fr;gap:4px 14px;margin:0}.valc-kv dt{color:var(--ink-3)}.valc-kv dd{margin:0}' +
    '.valc-code{font-family:var(--mono,monospace);font-size:var(--t-xs);background:var(--bg-2);padding:6px 8px;border-radius:6px;overflow-x:auto;white-space:pre}.valc-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px}';
  const V = { chart: null };
  const reg = () => BL.BENCHMARKS || { benchmarks: [], discrepancies: [] };
  const routeId = id => String(id).toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const kv = rows => h('dl', { class: 'valc-kv small' }, rows.filter(r => r && r[1] !== undefined && r[1] !== null && r[1] !== '').map(r => [h('dt', { text: r[0] }), h('dd', null, r[1])]));
  const list = items => h('ul', { class: 'valc-list small' }, (items || []).map(t => h('li', { text: t })));

  // the chart: reference and calculation against the benchmark's x, with the reference uncertainty as a band and the
  // residual (calculated minus reference, in the reference's own unit or in standard uncertainties) below
  function chartSpec(b) {
    const pts = b.points || [], x = b.x || { name: 'case', unit: '' }, y = b.y || { name: 'value', unit: '' };
    if (!pts.length) return { x: { label: x.name, unit: x.unit }, y: { label: y.name, unit: y.unit }, series: [], empty: b.needs_independent_reference ? 'Waiting for reference data' : 'No plotted points', label: b.title };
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
    const spec = { x: { label: x.name, unit: x.unit }, y: { label: y.name, unit: y.unit, min: lo, max: hi }, series: series, legendAlways: true, label: b.title + ': reference and calculated values', file: 'validation-' + routeId(b.id) };
    if (both.length) {
      const rel = b.residual === 'relative';
      spec.diff = { label: rel ? 'Calculated / reference − 1' : 'Calculated − reference', unit: rel ? '%' : y.unit, symmetric: true,
        series: [{ name: 'Residual', color: '--s2', markers: 'circle', pts: both.map(p => [p.x, rel ? 100 * (p.calc / p.ref - 1) : p.calc - p.ref]),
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
      let tier = st.tier || 'all';
      let cur = all.find(b => routeId(b.id) === arg) || all.find(b => b.id === st.id) || all[0];
      const wb = ux.workbench({ id: 'valc', eyebrow: 'About and validation', title: 'Validation centre', stage: 'surface', stageTitle: 'Reference and calculation',
        purpose: 'Every benchmark the engine is checked against, with its reference, its configuration, the result of the last recorded run and its limits. Internal consistency checks are kept apart from comparisons with published or independent data.',
        limits: 'The results shown are those recorded in the registry from named runs of the Node test suites; this page does not run them. No benchmark here has yet been compared with independently generated EGSnrc or Geant4 data: the ones that need it say so. Some published reference values are recalled rather than read from the source, and are marked.',
        about: [h('p', { text: 'Five kinds of benchmark are kept apart. Internal consistency checks (energy balance, tallies that add up) show the code does what it says, not that the physics is right. Analytic expectations (exp(−μx), a Fano ratio of 1, the inverse square law) test the transport against an exact answer. Own second code: the reference is calculated with a second program of our own that uses the same cross-sections and the same model of the interactions; it tests the transport, the geometry and the scoring, not the data. Published references compare with a table or measurement from the literature. Independent validation would compare with a separate, trusted code or measurement made for the purpose; there is none yet.' }),
          h('p', { text: 'Each benchmark records its seed and number of histories, so the run can be repeated exactly with the command shown. A result older than the engine it describes is a regression risk: run the suite again before quoting it.' }),
          ux.callout('warn', h('p', null, h('b', { text: 'Not a certification. ' }), 'This is the developers’ record of what the engine reproduces, for teaching. It is not an independent external review.'))] });
      root.appendChild(wb.root);
      if (!all.length) { wb.stage.appendChild(ux.callout('warn', 'The benchmark registry is not part of this build.')); return; }

      const pick = h('div');
      const tiers = [['all', 'All']].concat(Object.keys(TIER).map(k => [k, TIER[k][0]])).concat([['pending', 'Needs reference']]);
      const inTier = b => tier === 'all' || (tier === 'pending' ? !!b.needs_independent_reference : b.tier === tier);
      const search = h('input', { class: 'input', id: 'valc-search', type: 'search', placeholder: 'Search benchmarks', 'aria-label': 'Search benchmarks' });
      function buildPick() {
        BL.clear(pick);
        const q = search.value.trim().toLowerCase(), shown = all.filter(b => inTier(b) && (!q || (b.id + ' ' + b.title + ' ' + (b.domain || '')).toLowerCase().includes(q)));
        if (!shown.length) { pick.appendChild(h('p', { class: 'small muted', id: 'valc-none', text: 'No benchmark matches.' })); return; }
        if (!shown.includes(cur)) cur = shown[0];
        pick.appendChild(ux.select({ id: 'valc-pick', label: 'Benchmark', value: cur.id, items: shown.map(b => [b.id, b.id + ': ' + b.title]), onChange: v => { cur = all.find(b => b.id === v); save(); show(); } }));
      }
      function save() { BL.store.set('valc', { tier: tier, id: cur && cur.id }); }
      search.addEventListener('input', () => { buildPick(); show(); });
      wb.rail.appendChild(ux.group('Find', [ux.seg({ id: 'valc-tier', label: 'Kind', items: tiers, value: tier, onChange: v => { tier = v; buildPick(); save(); show(); } }), BL.field('Search', search, 'valc-search'), pick]));
      const counts = {}; for (const b of all) counts[b.verdict] = (counts[b.verdict] || 0) + 1;
      wb.rail.appendChild(ux.group('Registry', [kv([['Benchmarks', String(all.length)], ['Agree', String(counts.pass || 0)], ['Known bias or unresolved', String((counts.bias || 0) + (counts.unresolved || 0))], ['Waiting for reference data', String(all.filter(b => b.needs_independent_reference).length)], ['Independent validations', String(all.filter(b => b.tier === 'independent').length)], ['Registry updated', R.updated], ['For program version', R.program_version]])]));

      const chartBox = h('div', { id: 'valc-chart' });
      wb.stage.appendChild(chartBox);
      V.chart = new BL.Chart(chartBox, { aspect: 0.5, maxH: 420, minH: 240 });
      const desc = h('div', { class: 'valc-desc' }), conf = h('div'), lim = h('div'), refs = h('div');
      wb.panels.appendChild(ux.panel('Benchmark', desc, { id: 'valc-desc' }));
      wb.panels.appendChild(ux.panel('Reproduce this run', conf, { id: 'valc-config' }));
      wb.panels.appendChild(ux.panel('Reference and provenance', refs, { id: 'valc-refs' }));
      wb.panels.appendChild(ux.panel('Limitations and open questions', lim, { id: 'valc-limits' }));
      const disc = R.discrepancies || [];
      wb.panels.appendChild(ux.panel('Register of unresolved scientific discrepancies', disc.length ? ux.table({ id: 'valc-disc', columns: ['Id', 'Discrepancy', 'Severity', 'Status'], rows: disc.map(d => [d.id, d.title + (d.detail ? ': ' + d.detail : ''), d.severity, d.status]) }) : h('p', { class: 'small muted', text: 'None recorded.' }), { id: 'valc-disc-panel', span: 'all' }));
      wb.panels.appendChild(ux.panel('All benchmarks', ux.table({ id: 'valc-all', sortable: true, columns: ['Id', 'Benchmark', 'Kind', 'Verdict', 'Last run'], rows: all.map(b => [b.id, b.title, TIER[b.tier] ? TIER[b.tier][0] : b.tier, (VERDICT[b.verdict] || [b.verdict])[0], b.result && b.result.date ? b.result.date : 'none']) }), { id: 'valc-all-panel', span: 'all' }));

      function show() {
        const b = cur;
        BL.clear(wb.tiles); BL.clear(desc); BL.clear(conf); BL.clear(lim); BL.clear(refs);
        if (!b) { V.chart.set({ series: [], empty: 'No benchmark selected.' }); return; }
        const v = VERDICT[b.verdict] || [b.verdict, ''], t = TIER[b.tier] || [b.tier, ''], sig = significance(b), sim = b.simulation || {};
        wb.tiles.appendChild(ux.tiles([ux.tile({ id: 'valc-t-verdict', label: 'Verdict', value: v[0], state: v[1] }), ux.tile({ id: 'valc-t-kind', label: 'Kind', value: t[0] }),
          ux.tile({ id: 'valc-t-hist', label: 'Histories', value: sim.histories ? fmt.int(sim.histories) : 'n/a', sub: sim.seed !== undefined ? 'seed ' + sim.seed : '' }),
          ux.tile({ id: 'valc-t-sig', label: 'Largest difference', value: sig === null ? 'n/a' : fmt.fix(sig, 1), unit: sig === null ? '' : 'σ', sub: sig === null ? 'no stated uncertainty' : 'combined standard uncertainty' })], { dense: true }));
        V.chart.set(chartSpec(b));
        desc.appendChild(h('p', null, h('b', { text: b.id + '. ' }), b.title));
        if (b.description) desc.appendChild(h('p', { class: 'small', text: b.description }));
        desc.appendChild(kv([['Domain', b.domain], ['Quantities', (b.quantities || []).map(q => q.name + (q.unit ? ' (' + q.unit + ')' : '')).join('; ')], ['Geometry', b.geometry], ['Acceptance', b.acceptance && b.acceptance.rule],
          ['As coded', b.acceptance && b.acceptance.as_coded], ['Result', b.result && b.result.summary], ['Run', b.result && b.result.run ? b.result.run + (b.result.date ? ' (' + b.result.date + ')' : '') : 'not run']]));
        conf.appendChild(kv([['Suite', sim.suite], ['Check', sim.test], ['Grid', sim.grid], ['Source', sim.source], ['Histories', sim.histories ? fmt.int(sim.histories) : null], ['Seed', sim.seed !== undefined ? String(sim.seed) : null], ['Cut-offs', sim.cutoffs], ['Calculated uncertainty', b.result && b.result.uncertainty]]));
        if (sim.command) conf.appendChild(h('div', { class: 'valc-code', id: 'valc-cmd', text: sim.command }));
        const r = b.reference || {};
        refs.appendChild(kv([['Reference kind', r.kind], ['Provenance', r.provenance], ['Reference uncertainty', r.uncertainty], ['Note', r.provenance_note]]));
        if ((r.citations || []).length) refs.appendChild(list(r.citations));
        if ((r.datasets || []).length) refs.appendChild(h('div', null, h('div', { class: 'legend', text: 'Datasets' }), list(r.datasets)));
        if (b.needs_independent_reference) refs.appendChild(ux.callout('warn', h('p', { class: 'small' }, h('b', { text: 'Needs independent reference data (' + b.needs_independent_reference.code + '). ' }), b.needs_independent_reference.what)));
        lim.appendChild((b.limitations || []).length ? list(b.limitations) : h('p', { class: 'small muted', text: 'None recorded.' }));
        if ((b.discrepancies || []).length) lim.appendChild(h('p', { class: 'small', text: 'Open discrepancies: ' + b.discrepancies.join(', ') + ' (see the register below).' }));
      }
      buildPick(); show();
    },
    leave() { if (V.chart) { V.chart.destroy(); V.chart = null; } },
  };
  BL.addSection('ref', 'validation', 'Validation centre', 21);
})();
