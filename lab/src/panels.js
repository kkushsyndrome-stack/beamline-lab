/* Beamline Lab panels: the instruments that read the bench, and the source and build controls beside it.
 * The instruments are analysis panels (BL.ui.panel) with a chart, stat tiles and, for the depth and profile curves, a
 * statistical band (k = 1, from the spread between batches of histories) and an overlay of the trainee's own measured curve. */
(function () {
  'use strict';
  const BL = window.BL, B = BL.B, h = BL.h, fmt = BL.fmt, M = BL.metrics, MATS = B.MATS;
  const ux = () => BL.ui;
  const coarse = () => { try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { return false; } };      // a finger has no right button
  // the older helpers other sections still use
  const card = (title, body, extra) => h('section', { class: 'panel' }, h('header', null, h('span', { class: 'legend', text: title }), extra || null), h('div', { class: 'body stack' }, body));
  const readout = (label, value, unit) => h('div', { class: 'readout' }, h('span', { class: 'legend', text: label }), h('b', null, value, unit ? h('small', { text: unit }) : null));
  BL.card = card; BL.readout = readout;
  const cm = (v, d) => (isFinite(v) ? fmt.fix(v, d === undefined ? 2 : d) : '–');

  // ---------- stat tiles that keep their place between updates ----------
  // setTiles(box, key, [[id, label, value, unit, sub]]): the tiles are rebuilt only when the list of labels changes
  function setTiles(box, prefix, list) {
    const sig = list.map(x => x[1]).join('|');
    if (box.sig !== sig) {
      BL.clear(box); box.tiles = {};
      list.forEach((x, i) => { const t = ux().tile({ id: prefix + '-' + x[0], label: x[1], unit: x[3] || '' }); box.tiles[x[0]] = t; box.appendChild(t); });
      box.sig = sig;
    }
    for (const x of list) box.tiles[x[0]].update({ value: x[2], unit: x[3] || '', sub: x[4] || '' });
    const x = list[0]; return x ? { label: x[1], value: x[2], unit: x[3] || '', sub: x[4] || '' } : null;
  }
  const tileBox = () => h('div', { class: 'ui-tiles dense' });
  const num = (v, d) => (isFinite(v) ? fmt.fix(v, d) : '–');
  // the first number of a result, for the read-out strip: { label, value, unit, sub }
  const headOf = (r, sub) => ({ label: r.label, value: num(r.v, r.dec), unit: r.unit, sub: sub || '' });

  // A panel's chart that the stage may take: under a flat picture the bench draws the same data (bench.giveCurve), the panel hides its own chart
  // and says in one line where the curve is. The focus stays on the curve when it changes place.
  function stageChart(bench, kind, title, box, opts) {
    const chart = new BL.Chart(box, opts), line = h('p', { class: 'small dim', id: 'bench-' + kind + '-where', hidden: true, text: 'The curve is on the stage, under the picture.' });
    let last = null, stale = false;
    const there = () => !!(bench.stageCurve && bench.stageCurve(kind));
    function show(focus) {
      const on = there(), mine = box.contains(document.activeElement);
      if (box.hidden !== on) { box.hidden = on; line.hidden = !on; }
      if (!on && stale && last) { stale = false; chart.set(last); }
      const to = on ? bench.curve && bench.curve.chart.canvas : chart.canvas;
      if ((on ? mine : focus) && to) to.focus({ preventScroll: true });
    }
    const off = bench.on('curve', e => { if (kind === bench.curveKind) show(e.focus); });
    return { line: line, set: spec => { last = spec; stale = true; if (bench.giveCurve) bench.giveCurve(kind, title, spec); show(false); }, destroy: () => { off(); chart.destroy(); } };
  }

  // ---------- analysis of a depth curve and a profile (the same functions run on simulated and on the trainee's data) ----------
  // dose: [[depth, value]] in any unit; q: particle charge code of the source; sc: the scene. Returns rows and the marks for the chart.
  function depthRows(dose, q, sc, enough) {
    const pk = M.peak(dose), norm = pk.v > 0 ? 100 / pk.v : 0, sm = M.smooth(dose), rows = [], marks = [];
    const ok = enough && pk.v > 0, at = d => (ok ? M.at(sm, d) * norm : NaN);
    const add = (key, label, v, unit, dec) => rows.push({ key: key, label: label, v: v, unit: unit, dec: dec });
    if (q === 0) {
      if (ok) marks.push({ x: pk.x, label: 'max' });
      add('dmax', 'Depth of maximum', ok ? pk.x : NaN, 'cm', 2);
      for (const d of (sc.depth && sc.depth.marks) || [5, 10, 20]) add('d' + d, 'Dose at ' + d + ' cm', at(d), '%', 1);
      if (!(sc.depth && sc.depth.marks)) { const r = at(20) / at(10); add('r2010', 'Ratio 20 / 10 cm', r, '', 3); }
    } else if (q === 2) {
      const r80 = M.fall(dose, 0.8, pk), r20 = M.fall(dose, 0.2, pk), ent = M.at(sm, Math.min(1, pk.x / 4));
      if (ok) { marks.push({ x: pk.x, label: 'peak' }); marks.push({ x: r80, label: 'R80' }); }
      add('peak', 'Peak depth', ok ? pk.x : NaN, 'cm', 2); add('r80', 'Range (distal 80%)', ok ? r80 : NaN, 'cm', 2);
      add('fall', 'Fall-off 80% to 20%', ok ? r20 - r80 : NaN, 'cm', 2); add('pe', 'Peak to entrance', ok ? pk.v / ent : NaN, '', 2);
    } else {
      const r90 = M.fall(dose, 0.9, pk), r80 = M.fall(dose, 0.8, pk), r50 = M.fall(dose, 0.5, pk), rp = M.practicalRange(dose);
      if (ok) { marks.push({ x: r50, label: 'R50' }); marks.push({ x: rp, label: 'Rp' }); }
      add('dmax', 'Depth of maximum', ok ? pk.x : NaN, 'cm', 2); add('r90', 'R90', ok ? r90 : NaN, 'cm', 2); add('r80', 'R80', ok ? r80 : NaN, 'cm', 2);
      add('r50', 'R50', ok ? r50 : NaN, 'cm', 2); add('rp', 'Practical range', ok ? rp : NaN, 'cm', 2);
      add('surf', 'Surface dose', ok ? dose[0][1] * norm : NaN, '%', 0);
    }
    return { rows: rows, marks: marks, norm: norm, pk: pk };
  }
  function profileRows(pts, enough) {
    const f = enough ? M.field(pts) : null, rows = [];
    rows.push({ key: 'width', label: 'Width at half height', v: f ? f.width : NaN, unit: 'cm', dec: 2 });
    rows.push({ key: 'centre', label: 'Centre', v: f ? f.centre : NaN, unit: 'cm', dec: 2 });
    rows.push({ key: 'penL', label: 'Penumbra 80% to 20%, left', v: f ? f.penL * 10 : NaN, unit: 'mm', dec: 1 });
    rows.push({ key: 'penR', label: 'Penumbra 80% to 20%, right', v: f ? f.penR * 10 : NaN, unit: 'mm', dec: 1 });
    rows.push({ key: 'flat', label: 'Flatness, central 80%', v: f ? 100 * f.flat : NaN, unit: '%', dec: 1 });
    rows.push({ key: 'sym', label: 'Asymmetry', v: f ? 100 * f.sym : NaN, unit: '%', dec: 1 });
    return { rows: rows, f: f, norm: f && f.central > 0 ? 100 / f.central : 0 };
  }

  // ---------- the trainee's own measured curve ----------
  const OWN_COLUMNS = [{ id: 'pos', label: 'Depth or position', match: /depth|pos|dist|off|^x|^y|^z/i, index: 0, units: [['cm', 1], ['mm', 0.1]] }, { id: 'dose', label: 'Dose or reading', match: /dose|signal|read|ion|rel|value|%/i, index: 1 }];
  function ownFromTable(res) {
    if (!res || res.kind !== 'table') throw new Error('Choose a table with a position column and a dose column.');
    let xs, ys;
    if (res.map && res.map.pos && res.map.dose) { xs = res.map.pos.values; ys = res.map.dose.values; }
    else { const unit = String(res.columns && res.columns[0] && res.columns[0].unit || '').toLowerCase(), f = unit === 'mm' ? 0.1 : 1; xs = (res.rows || []).map(r => +r[0] * f); ys = (res.rows || []).map(r => +r[1]); }
    const pairs = [];
    for (let i = 0; i < xs.length; i++) { const x = +xs[i], y = +ys[i]; if (isFinite(x) && isFinite(y)) pairs.push([x, y]); }
    pairs.sort((a, b) => a[0] - b[0]);
    const pts = [];
    for (const p of pairs) { const q = pts[pts.length - 1]; if (q && Math.abs(q[0] - p[0]) < 1e-9) { q[1] = (q[1] * q[2] + p[1]) / (q[2] + 1); q[2]++; } else pts.push([p[0], p[1], 1]); }
    if (pts.length < 5) throw new Error('At least five readings are needed; ' + pts.length + ' were found.');
    return { name: String(res.name || 'my curve').replace(/\.[a-z0-9]+$/i, ''), pts: pts.map(p => [p[0], p[1]]), n: pts.length, fromSample: !!res.fromSample };
  }
  function rngOf(seed) { let a = seed >>> 0; const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return () => { let x, y, r; do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0); return x * Math.sqrt(-2 * Math.log(r) / r); }; }
  // make sure the bench holds some histories before a sample is cut from it (a short run, at most about a second and a half)
  function ensureHistories(bench, n) {
    const W = bench.W; if (!W || bench.running || W.nPrim >= n) return;
    const t0 = performance.now();
    while (W.nPrim < n && (W.nPrim < 20000 || performance.now() - t0 < 1500)) { B.run(W, bench.beams, 2000); }
    bench.dirty = true; bench.lastDose = 0; bench.statTick(); bench.emit('update');
  }
  // A synthetic example for a trainee without data: this bench's own curve, a 1 mm shift, 0.8% noise, written in mm and %.
  function makeSample(bench, kind) {
    ensureHistories(bench, 40000);
    const rnd = rngOf(kind === 'depth' ? 71 : 72), pts = kind === 'depth' ? bench.depthCurve().dose : bench.lateralProfile(), W = bench.W;
    const sm = M.smooth(pts), rows = [];
    let norm, shift, x0, x1;
    if (kind === 'depth') { const pk = M.peak(pts); norm = pk.v > 0 ? 100 / pk.v : 1; shift = 0.1; x0 = pts[0][0]; x1 = pts[pts.length - 1][0]; }
    else { const f = M.field(pts); norm = f && f.central > 0 ? 100 / f.central : 1; shift = f ? f.centre : bench.src.y; x0 = pts[0][0]; x1 = pts[pts.length - 1][0]; }
    const step = Math.max(0.1, (x1 - x0) / 120);
    for (let x = x0 + step; x < x1 - step; x += step) {
      const v = M.at(sm, kind === 'depth' ? x - shift : x);
      if (!isFinite(v)) continue;
      rows.push([+((kind === 'depth' ? x : x - shift) * 10).toFixed(1), +(v * norm * (1 + 0.008 * rnd())).toFixed(2)]);
    }
    return { kind: 'table', name: 'Synthetic ' + (kind === 'depth' ? 'depth dose' : 'profile') + ' from this bench (not a measurement)', columns: [{ name: kind === 'depth' ? 'depth' : 'position', unit: 'mm' }, { name: 'dose', unit: '%' }], rows: rows, fromSample: true, meta: { format: 'synthetic', delimiter: 'tab', header: true } };
  }
  // RMS difference between two curves over the x range they share, in the unit of the curves
  function rmsDiff(a, b) {
    const sa = M.smooth(a); let s = 0, n = 0;
    for (const p of b) { const v = M.at(sa, p[0]); if (isFinite(v) && isFinite(p[1])) { s += (p[1] - v) * (p[1] - v); n++; } }
    return n >= 3 ? { rms: Math.sqrt(s / n), n: n } : null;
  }

  // The own-data block under a chart: buttons, the comparison table, the assumptions. kind: 'depth' | 'profile'.
  function ownBlock(bench, kind, st, redraw) {
    const key = 'bench-' + kind, box = h('div', { class: 'stack', id: key + '-own' });
    st.own = null;
    try { const r = BL.importer && BL.importer.recall ? BL.importer.recall(key) : null; if (r) st.own = ownFromTable(r); } catch (e) { st.own = null; }
    st.centre = true;
    function open() {
      if (!BL.importer || !BL.importer.open) { BL.toast('The importer is not part of this build.'); return; }
      BL.importer.open({ accept: ['table'], title: kind === 'depth' ? 'Load my own depth curve' : 'Load my own profile', columns: OWN_COLUMNS, sample: () => makeSample(bench, kind),
        help: kind === 'depth' ? 'A depth-dose curve from your own scanning system or film, as a table: a column of depth along the beam and a column of dose or reading. The curve is drawn on the Monte Carlo curve of this bench, normalised to its own maximum, so set the bench up like your measurement first (beam, energy, field width, material).'
          : 'A profile across the beam from your own scanning system or film, as a table: a column of position across the beam and a column of dose or reading. It is centred on its 50% points and normalised to its centre, and drawn on the Monte Carlo profile at the depth set above.',
        onData: res => { try { st.own = ownFromTable(res); } catch (e) { BL.toast(e); return; } if (BL.importer.remember) BL.importer.remember(key, res, !!res.keep); render(); redraw(); BL.toast('Loaded ' + st.own.n + ' readings.'); } });
    }
    function clear() { st.own = null; if (BL.importer && BL.importer.forget) BL.importer.forget(key); render(); redraw(); }
    function render() {
      BL.clear(box);
      const have = !!(BL.importer && BL.importer.open), cur = st.own;
      if (!cur) {
        box.appendChild(h('div', { class: 'row' }, ux().button({ id: key + '-own-load', label: 'Compare with my own curve', icon: 'download', kind: 'quiet', size: 'small', disabled: !have, onClick: open }),
          h('span', { class: 'small dim', text: kind === 'depth' ? 'A table of depth and dose; or use the sample to see how it works.' : 'A table of position and dose; or use the sample to see how it works.' })));
        return;
      }
      box.appendChild(h('div', { class: 'row' }, ux().badge(cur.fromSample ? 'Synthetic example' : 'My data', cur.fromSample ? '' : 'accent'), h('b', { text: cur.name }), h('span', { class: 'small dim', text: cur.n + ' readings' }), h('span', { class: 'grow' }),
        ux().button({ id: key + '-own-replace', label: 'Load another', icon: 'download', kind: 'quiet', size: 'small', onClick: open }),
        BL.importer && BL.importer.clearButton ? BL.importer.clearButton(key, clear) : ux().button({ id: 'imp-clear-' + key, label: 'Clear my data', kind: 'quiet', size: 'small', onClick: clear })));
      if (kind === 'profile') box.appendChild(ux().toggle({ id: key + '-own-centre', label: 'Centre my profile on its 50% points', value: st.centre, onChange: v => { st.centre = v; redraw(); } }));
      st.tableBox = h('div', { id: key + '-own-table-box' }); box.appendChild(st.tableBox);
      box.appendChild(h('p', { class: 'small dim', id: key + '-own-assume', text: kind === 'depth'
        ? 'What the analysis assumes: depths in the unit you chose (converted to cm) measured from the surface of the bench; your curve is normalised to its own maximum (a parabola through the top points) and the Monte Carlo curve to its own. The same functions measure both.'
        : 'What the analysis assumes: positions in the unit you chose (converted to cm); with the box ticked your profile is shifted so that its 50% points are centred on the beam, otherwise positions are taken from the beam axis; each profile is normalised to its central value. The same functions measure both.' }));
      if (BL.importer && BL.importer.privacyNote) box.appendChild(BL.importer.privacyNote());
    }
    render();
    return { el: box, render: render };
  }
  // fill the comparison table of an own-data block
  function ownTable(st, key, mc, mine) {
    if (!st.tableBox) return;
    const rows = mc.map((r, i) => { const m = mine[i], d = isFinite(r.v) && isFinite(m.v) ? m.v - r.v : NaN; return { name: r.label, mc: isFinite(r.v) ? fmt.fix(r.v, r.dec) + (r.unit ? ' ' + r.unit : '') : '–', mine: isFinite(m.v) ? fmt.fix(m.v, r.dec) + (r.unit ? ' ' + r.unit : '') : '–', diff: isFinite(d) ? (d >= 0 ? '+' : '−') + fmt.fix(Math.abs(d), r.dec) + (r.unit ? ' ' + r.unit : '') : '–' }; });
    const t = ux().table({ id: key + '-own-table', columns: [{ key: 'name', label: 'Quantity' }, { key: 'mc', label: 'Monte Carlo', num: true }, { key: 'mine', label: 'My data', num: true, cellId: (r, i) => key + '-own-m-' + i }, { key: 'diff', label: 'Mine minus Monte Carlo', num: true }], rows: rows });
    BL.clear(st.tableBox); st.tableBox.appendChild(t);
    if (st.summary) st.tableBox.appendChild(h('p', { class: 'small', id: key + '-own-rms', text: st.summary }));
  }

  // ---------- instruments ----------
  const INSTR = {};
  const CHART_X = { depth: { label: 'Depth', name: 'depth', unit: 'cm', min: 0 } };
  INSTR.depth = function (bench) {
    const box = h('div'), tiles = tileBox(), chart = stageChart(bench, 'depth', 'Dose along the beam', box, { aspect: 0.5, maxH: 340, minH: 220 });
    const note = h('p', { class: 'small dim', id: 'bench-depth-note' }), st = {};
    const own = ownBlock(bench, 'depth', st, () => update());
    const me = { update: update, destroy: () => chart.destroy() };
    const el = me.el = ux().panel('Dose along the beam', [box, chart.line, tiles, note, own.el], { id: 'bench-ins-depth', help: 'Dose averaged over the dashed band on the bench, normalised to its maximum. The shaded band is one standard uncertainty (k = 1), from the spread between batches of histories; it appears after a few thousand histories.' });
    function update() {
      bench.statTick();
      const sc = bench.scene, W = bench.W, c = bench.depthCurve(), q = bench.src.q, enough = W.nPrim > 3000;
      const D = depthRows(c.dose, q, sc, enough), norm = D.norm, scale = pts => pts.map(p => [p[0], p[1] * norm]);
      const un = bench.uncert('depth'), main = scale(c.dose);
      const key = q === 0 ? 'dmax' : q === 2 ? 'peak' : 'r50';
      me.lead = headOf(D.rows.find(r => r.key === key), key === 'r50' ? 'dose down to half' : 'along the beam');
      const band = un && norm ? c.dose.map((p, i) => { const v = p[1] * norm, e = isFinite(un[i]) ? Math.min(un[i], 0.5) * v : 0; return [p[0], Math.max(0, v - e), v + e]; }) : null;
      const series = [{ name: 'Monte Carlo', color: '--s1', pts: main, fill: !c.kerma && !band, band: band || undefined }];
      if (c.kerma) { series.push({ name: 'Kerma', color: '--s2', pts: scale(c.kerma), dash: [5, 4] }); series.push({ name: 'Collision kerma', color: '--s3', pts: scale(c.kcol) }); }
      const list = D.rows.map(r => [r.key, r.label, r.v, r.unit, '']);
      if (c.kerma) {
        const b = sc.depth.beta || 10, sm = M.smooth, kc = M.at(sm(c.kcol), b), k = M.at(sm(c.kerma), b), d = M.at(sm(c.dose), b);
        list.push(['beta', 'Dose ÷ collision kerma', enough && pk0(D) ? d / kc : NaN, '', 'at ' + b + ' cm']); list.push(['g', 'Kerma radiated', enough && pk0(D) ? 100 * (1 - kc / k) : NaN, '%', 'share of kerma, g']);
      }
      setTiles(tiles, 'bench-depth', list.map(x => [x[0], x[1], typeof x[2] === 'number' && isFinite(x[2]) ? fmt.fix(x[2], (D.rows.find(r => r.key === x[0]) || { dec: x[0] === 'beta' ? 3 : 2 }).dec) : '–', x[3], x[4]]));
      let diff = null;
      if (st.own) {
        const op = st.own.pts, ownR = depthRows(op, q, sc, true), no = ownR.norm;
        if (no > 0) {
          const ownPts = op.map(p => [p[0], p[1] * no]);
          series.push({ name: 'My data: ' + st.own.name, color: '--s4', dash: [2, 3], width: 1.6, markers: ownPts.length <= 90 ? 'circle' : false, markerSize: 2.6, pts: ownPts });
          const r = enough ? rmsDiff(main, ownPts) : null;
          st.summary = r ? 'Over the ' + r.n + ' readings that fall on the Monte Carlo curve, my curve differs from it by ' + fmt.fix(r.rms, 1) + '% of the maximum (root mean square).' : 'Run the beam to compare: the Monte Carlo curve needs a few thousand histories.';
          if (enough) { ownTable(st, 'bench-depth', D.rows, ownR.rows); const sm = M.smooth(main), dp = []; for (const p of ownPts) { const v = M.at(sm, p[0]); if (isFinite(v)) dp.push([p[0], p[1] - v]); } if (dp.length > 3) diff = { label: 'Mine minus Monte Carlo', name: 'difference', unit: '% of maximum', series: [{ name: 'Mine minus Monte Carlo', color: '--s2', width: 1.4, pts: dp }] }; }
          else if (st.tableBox) { BL.clear(st.tableBox); st.tableBox.appendChild(h('p', { class: 'small dim', text: st.summary })); }
        }
      }
      const spec = { x: CHART_X.depth, y: { label: 'Dose', unit: '% of maximum', min: 0 }, series: series, marks: D.marks, legendAlways: series.length > 1 || !!band, keepZoom: true, file: 'bench-depth', label: 'Dose against depth' + (st.own ? ', with my own curve' : ''), empty: 'Run the beam to measure the curve.' };
      if (diff) spec.diff = diff;
      chart.set(spec);
      note.textContent = (W.pt ? 'Point-source geometry: intensity falls with the inverse square of distance from the source. ' : (W.mirrorY ? 'The top and bottom edges are mirrors, so this is an infinitely wide beam. ' : 'Parallel beam: no inverse-square fall-off. ')) + (W.nPrim ? fmt.count(W.nPrim) + ' histories' + (band ? '; band is ±1 standard uncertainty.' : '.') : '');
    }
    const pk0 = D => D.pk && D.pk.v > 0;
    return me;
  };
  INSTR.profile = function (bench) {
    const box = h('div'), tiles = tileBox(), chart = stageChart(bench, 'profile', 'Dose across the beam', box, { aspect: 0.5, maxH: 320, minH: 220 }), st = {};
    const own = ownBlock(bench, 'profile', st, () => update());
    const pf0 = bench.profileSpec(), x0 = bench.scene.depth ? bench.scene.depth.x0 : 0;
    const depthIn = ux().number({ id: 'profile-depth', label: 'At depth', unit: 'cm', min: 0, max: 1000, step: 0.5, value: +(pf0.x - x0).toFixed(2), onChange: v => { bench.profileX = Math.max(0, Math.min(bench.W.nx * bench.W.h - bench.W.h, v + x0)); bench.needDraw = true; update(); } });
    const me = { update: update, destroy: () => { chart.destroy(); bench.profileX = undefined; } };
    const el = me.el = ux().panel('Dose across the beam', [h('div', { class: 'row' }, depthIn), box, chart.line, tiles, own.el], { id: 'bench-ins-profile', help: 'Dose across the beam at the depth you choose (the amber line on the bench), averaged over three columns of cells and normalised to its central value. The shaded band is one standard uncertainty.' });
    function update() {
      bench.statTick();
      const p = bench.lateralProfile(), enough = bench.W.nPrim > 3000, P = profileRows(p, enough), norm = P.norm || 1;
      me.lead = Object.assign(headOf(P.rows[0], 'at half height'), { label: 'Field width' });
      const un = bench.uncert('prof'), main = p.map(q => [q[0], q[1] * norm]);
      const band = un && P.norm ? p.map((q, i) => { const v = q[1] * norm, e = isFinite(un[i]) ? Math.min(un[i], 0.5) * v : 0; return [q[0], Math.max(0, v - e), v + e]; }) : null;
      const series = [{ name: 'Monte Carlo', color: '--s1', pts: main, fill: !band, band: band || undefined }];
      const SHORT = { width: ['Width at 50%', 'at half height'], centre: ['Centre', ''], penL: ['Penumbra, left', '80% to 20%'], penR: ['Penumbra, right', '80% to 20%'], flat: ['Flatness', 'central 80%'], sym: ['Asymmetry', 'central 80%'] };
      setTiles(tiles, 'bench-profile', P.rows.map(r => [r.key, SHORT[r.key][0], isFinite(r.v) ? fmt.fix(r.v, r.dec) : '–', r.unit, SHORT[r.key][1]]));
      let diff = null;
      if (st.own) {
        let pts = st.own.pts.map(q => [q[0], q[1]]);
        const ownP = profileRows(pts, true);
        if (ownP.f && ownP.norm > 0) {
          const axis = bench.src && isFinite(bench.src.y) ? bench.src.y : 0, mcC = P.f ? P.f.centre : axis;
          const shift = st.centre ? mcC - ownP.f.centre : axis;
          pts = pts.map(q => [q[0] + shift, q[1] * ownP.norm]);
          series.push({ name: 'My data: ' + st.own.name, color: '--s4', dash: [2, 3], width: 1.6, markers: pts.length <= 90 ? 'circle' : false, markerSize: 2.6, pts: pts });
          const ownR = profileRows(pts, true);
          const r = enough ? rmsDiff(main, pts) : null;
          st.summary = r ? 'Over the ' + r.n + ' readings that fall on the Monte Carlo profile, my profile differs from it by ' + fmt.fix(r.rms, 1) + '% of the central dose (root mean square).' : 'Run the beam to compare: the Monte Carlo profile needs a few thousand histories.';
          if (enough) { ownTable(st, 'bench-profile', P.rows, ownR.rows); const sm = M.smooth(main), dp = []; for (const q of pts) { const v = M.at(sm, q[0]); if (isFinite(v)) dp.push([q[0], q[1] - v]); } if (dp.length > 3) diff = { label: 'Mine minus Monte Carlo', name: 'difference', unit: '% of central dose', series: [{ name: 'Mine minus Monte Carlo', color: '--s2', width: 1.4, pts: dp }] }; }
          else if (st.tableBox) { BL.clear(st.tableBox); st.tableBox.appendChild(h('p', { class: 'small dim', text: st.summary })); }
        }
      }
      const spec = { x: { label: 'Position across the beam', name: 'position', unit: 'cm' }, y: { label: 'Dose', unit: '% of central dose', min: 0 }, series: series, legendAlways: series.length > 1 || !!band, keepZoom: true, file: 'bench-profile', label: 'Dose across the beam' + (st.own ? ', with my own profile' : ''), empty: 'Run the beam to measure the profile.' };
      if (diff) spec.diff = diff;
      chart.set(spec);
    }
    return me;
  };
  INSTR.regions = function (bench) {
    const body = h('div');
    const me = { update: update, destroy() {} };
    const el = me.el = ux().panel('Detectors and scoring regions', [body], { id: 'bench-ins-regions', help: 'Each region painted as a detector, a crystal or a collector scores the energy deposited in it. The uncertainty is one standard deviation of the mean, from the spread between batches of 500 histories.' });
    function update() {
      const W = bench.W, ids = [], names = {};
      for (const R of (bench.scene.regions || [])) names[R.id] = R.name;
      const seen = new Uint8Array(16);
      for (let i = 0; i < W.reg.length; i++) seen[W.reg[i]] = 1;
      for (let r = 1; r <= B.NREG; r++) if (seen[r]) ids.push(r);
      BL.clear(body); me.lead = { label: 'Share of beam energy', value: '–', unit: '', sub: 'nothing is scored', none: true };
      if (!ids.length) { body.appendChild(h('p', { class: 'small dim', text: 'Nothing is being scored. Paint a detector or a collector on the bench.' })); return; }
      const rows = ids.map(r => {
        const a = bench.regionReading(r), ideal = B.MATS[W.mat[W.reg.indexOf(r)]].ideal;
        return { name: names[r] || (r === 1 ? 'Detector' : r === 2 ? 'Crystal' : r === 3 ? 'Collector' : 'Region ' + r), dose: ideal || !a.mass ? '–' : fmt.sig(a.dose, 4), unc: isFinite(a.rel) ? '±' + fmt.fix(100 * a.rel, a.rel < 0.02 ? 2 : 1) + '%' : '–', share: W.pt ? '–' : fmt.pct(a.share), rid: r };
      });
      // the first region: its share of the beam energy, or its dose where the readings are weighted for distance (three figures, two where
      // it is known to no better than 5%; the table keeps four)
      const first = rows[0], some = W.nPrim > 3000, a0 = bench.regionReading(first.rid);
      me.lead = W.pt ? { label: first.name, value: some && first.dose !== '–' ? fmt.sig(a0.dose, a0.rel < 0.05 ? 3 : 2) : '–', unit: 'pGy per particle', sub: some && first.unc !== '–' ? first.unc : 'dose', sure: some && first.unc !== '–' } : { label: first.name, value: some ? first.share : '–', unit: '', sub: 'share of the beam energy' };
      body.appendChild(ux().table({ id: 'bench-regions-table', columns: [{ key: 'name', label: 'Region' }, { key: 'dose', label: 'Dose, pGy per particle', num: true, cellId: r => 'bench-reg-dose-' + r.rid }, { key: 'unc', label: 'Uncertainty (k = 1)', num: true }, { key: 'share', label: 'Share of beam energy', num: true }], rows: rows }));
      body.appendChild(h('p', { class: 'small dim', text: (W.pt ? 'With a point source the readings are weighted for distance, so shares of the beam energy are not shown. ' : '') + fmt.count(W.nPrim) + ' histories.' }));
    }
    return me;
  };
  INSTR.ledger = function (bench) {
    const bar = h('div', { class: 'bench-ledger-bar', role: 'img', 'aria-label': 'Share of the beam energy deposited in each material' }), list = h('dl', { class: 'kv small' });
    bar.style.cssText = 'display:flex;height:16px;border-radius:4px;overflow:hidden;background:var(--well)';
    const me = { update: update, destroy() {} };
    const el = me.el = ux().panel('Where the energy went', [bar, list], { id: 'bench-ins-ledger', help: 'The energy of every source particle is accounted for: what each material absorbed, what left the bench, and, for protons, what went to neutrons and gammas that are not followed.' });
    function update() {
      const L = bench.ledger();
      me.lead = { label: L.length ? L[0].name : 'Energy absorbed', value: L.length && bench.W.nPrim > 3000 ? fmt.fix(100 * L[0].share, 1) : '–', unit: '%', sub: 'share of the beam energy' };
      BL.clear(bar); BL.clear(list);
      if (!L.length) { list.appendChild(h('dt', { text: 'Run the beam to fill this in.' })); return; }
      for (const p of L) {
        const s = h('div'); s.style.width = 100 * p.share + '%'; s.style.background = p.color; s.title = p.name + ' ' + fmt.pct(p.share); bar.appendChild(s);
        const sw = h('span', { class: 'swatch', style: 'display:inline-block;vertical-align:-2px;margin-right:7px' }); sw.style.background = p.color;
        list.appendChild(h('dt', null, sw, p.name)); list.appendChild(h('dd', { text: fmt.fix(100 * p.share, 1) + '%' }));
      }
    }
    return me;
  };
  INSTR.spectrum = function (bench) {
    const box = h('div'), tiles = tileBox(), chart = stageChart(bench, 'spectrum', 'Spectrum of photons', box, { aspect: 0.5, maxH: 320, minH: 200 });
    const me = { update: update, destroy: () => chart.destroy() };
    const el = me.el = ux().panel('Spectrum of photons reaching the collector', [box, chart.line, tiles], { id: 'bench-ins-spectrum' });
    function update() {
      const W = bench.W, regs = (bench.scene.spectrumRegions || [3]).filter(r => W.reg.indexOf(r) >= 0), cols = ['--s2', '--s1', '--s3'];
      const names = {}; for (const R of (bench.scene.regions || [])) names[R.id] = R.name;
      const list = [];
      const series = regs.map((r, k) => {
        const s = bench.collectorSpectrum(r), tot = s.nPhoton || 1, bw = W.cspecMax / B.NCS;
        list.push(['mean' + r, 'Mean energy' + (regs.length > 1 ? ', ' + (names[r] || 'region ' + r) : ''), s.nPhoton > 50 ? fmt.fix(s.meanPhoton, 2) : '–', 'MeV', s.nPhoton > 0 ? fmt.count(s.nPhoton) + ' photons' : '']);
        return { name: names[r] || 'Photons', color: cols[k % 3], type: 'step', pts: s.photons.map(p => [p[0], p[1] / tot / bw]) };
      });
      me.lead = setTiles(tiles, 'bench-spectrum', list);
      chart.set({ x: { label: 'Photon energy', name: 'energy', unit: 'MeV', min: 0 }, y: { label: 'Share of photons per MeV', min: 0 }, series: series, legendAlways: regs.length > 1, file: 'bench-spectrum', label: 'Photon spectrum', empty: 'Run the beam: photons reaching the collector are counted by energy.' });
    }
    return me;
  };
  INSTR.pulse = function (bench) {
    const box = h('div'), tiles = tileBox(), chart = stageChart(bench, 'pulse', 'Energy left in the detector', box, { aspect: 0.5, maxH: 300, minH: 200 });
    const me = { update: update, destroy: () => chart.destroy() };
    const el = me.el = ux().panel('Energy left in the detector, particle by particle', [box, chart.line, tiles], { id: 'bench-ins-pulse' });
    function update() {
      const W = bench.W, r = bench.scene.pulseRegion || (W.reg.indexOf(2) >= 0 ? 2 : 1), n = B.NSPEC, pts = [];
      for (let i = 0; i < n; i++) pts.push([(i + 0.5) / n * W.specMax, W.spec[r * n + i]]);
      chart.set({ x: { label: 'Energy deposited', name: 'energy', unit: 'MeV', min: 0 }, y: { label: 'Counts, log scale', log: true, decades: 3 }, series: [{ name: 'Counts', color: '--s1', type: 'bars', pts: pts }], file: 'bench-pulse', label: 'Pulse-height spectrum' });
      me.lead = setTiles(tiles, 'bench-pulse', [['some', 'Left some energy', W.nPrim ? fmt.pct(W.hits[r] / W.nPrim) : '–', '', ''], ['all', 'Left all of it', W.nPrim ? fmt.pct(W.full[r] / W.nPrim) : '–', '', '']]);
    }
    return me;
  };
  INSTR.fluence = function (bench) {
    const box = h('div'), tiles = tileBox(), chart = stageChart(bench, 'fluence', 'Electron fluence', box, { aspect: 0.5, maxH: 300, minH: 200 });
    const me = { update: update, destroy: () => chart.destroy() };
    const el = me.el = ux().panel('Electron fluence in the marked region', [box, chart.line, tiles], { id: 'bench-ins-fluence', help: 'The electron fluence scored in the marked region, and the mean stopping-power ratio it gives: restricted is the Spencer-Attix form that cavity theory uses.' });
    function update() {
      const f = bench.fluence(), top = bench.W.specMax || 10;
      const pts = f.electrons.filter(p => p[0] >= 0.02 && p[0] <= top).map(p => [p[0], p[1] * p[0]]);
      chart.set({ x: { label: 'Electron energy', name: 'energy', unit: 'MeV', log: true, min: 0.02, max: top }, y: { label: 'Fluence per logarithmic interval', min: 0 }, series: [{ name: 'Electrons', color: '--s1', pts: pts, fill: true }], file: 'bench-fluence', label: 'Electron fluence spectrum' });
      const pair = bench.scene.sprPair || ['water', 'air'];
      me.lead = setTiles(tiles, 'bench-fluence', [['mean', 'Mean electron energy', f.nE > 0 ? fmt.fix(f.meanE, 2) : '–', 'MeV', ''], ['spr', 'Stopping-power ratio', f.nE > 0 ? fmt.fix(bench.stoppingRatio(pair[0], pair[1], false), 3) : '–', '', pair.join(' / ')],
        ['sprr', 'Restricted ratio', f.nE > 0 ? fmt.fix(bench.stoppingRatio(pair[0], pair[1], true), 3) : '–', '', 'cut-off ' + B.DCUT * 1000 + ' keV']]);
    }
    return me;
  };
  // The field measured at the exit plane of a head scene (the same numbers as the plane panel): { f, norm } or null until there are histories.
  BL.benchPlane = function (bench) {
    const W = bench.W, nx = W.nx, pts = [];
    if (!W.colE) return null;
    for (let iy = 0; iy < W.ny; iy++) { let e = 0; for (let ix = 0; ix < nx; ix++) e += W.colE[iy * nx + ix]; pts.push([(iy + 0.5) * W.h, e]); }
    const step = Math.max(1, Math.round(0.5 / W.h)), sm = [];
    for (let i = 0; i + step <= pts.length; i += step) { let t = 0; for (let j = 0; j < step; j++) t += pts[i + j][1]; sm.push([pts[i][0] + (step - 1) * W.h / 2, t / step]); }
    const f = W.nPrim > 2000 ? M.field(sm) : null;
    return f ? { f: f, pts: sm } : null;
  };
  INSTR.plane = function (bench) {
    const box = h('div'), tiles = tileBox(), chart = stageChart(bench, 'plane', 'Photon fluence at the exit', box, { aspect: 0.5, maxH: 320, minH: 200 });
    const me = { update: update, destroy: () => chart.destroy() };
    const el = me.el = ux().panel('Photon energy fluence across the exit plane', [box, chart.line, tiles], { id: 'bench-ins-plane' });
    function update() {
      const W = bench.W, nx = W.nx, pts = [];
      if (W.colE) for (let iy = 0; iy < W.ny; iy++) { let e = 0; for (let ix = 0; ix < nx; ix++) e += W.colE[iy * nx + ix]; pts.push([(iy + 0.5) * W.h, e]); }
      // average in 5 mm steps so the shape shows through the noise
      const step = Math.max(1, Math.round(0.5 / W.h)), sm = [];
      for (let i = 0; i + step <= pts.length; i += step) { let s = 0; for (let j = 0; j < step; j++) s += pts[i + j][1]; sm.push([pts[i][0] + (step - 1) * W.h / 2, s / step]); }
      const f = W.nPrim > 2000 ? M.field(sm) : null, norm = f && f.central > 0 ? 100 / f.central : 0;
      chart.set({ x: { label: 'Position across the exit plane', name: 'position', unit: 'cm' }, y: { label: 'Photon energy fluence', unit: '% of the central value', min: 0 }, series: [{ name: 'Photon energy fluence', color: '--s2', pts: norm ? sm.map(p => [p[0], p[1] * norm]) : [], fill: true }], file: 'bench-plane', label: 'Fluence across the exit plane', empty: 'Run the beam: very few electrons make a photon that gets out, so give it time.' });
      const sc = bench.scene, mag = sc.planeScale || 1, list = [['w', 'Field width', cm(f ? f.width : NaN, 1), 'cm', 'at the exit plane']];
      if (mag !== 1) list.push(['w100', 'Projected to 100 cm', cm(f ? f.width * mag : NaN, 1), 'cm', '']);
      list.push(['flat', 'Flatness', f ? fmt.fix(100 * f.flat, 1) : '–', '%', 'central 80%'], ['sym', 'Asymmetry', f ? fmt.fix(100 * f.sym, 1) : '–', '%', '']);
      me.lead = setTiles(tiles, 'bench-plane', list);
    }
    return me;
  };
  // Builds the instruments a scene asks for, keeps them updated, and returns a function that removes them. onLead hears the scene's own number
  // after every update: the first of its depth result, else of the first result that is not the energy account. One that has nothing to give (no
  // region is painted) leaves the place to the next.
  BL.instruments = function (bench, box, list, onLead) {
    const keys = (list || []).filter(k => INSTR[k]), made = keys.map(k => INSTR[k](bench));
    for (const i of made) box.appendChild(i.el);
    const main = made[Math.max(0, keys.indexOf('depth') >= 0 ? keys.indexOf('depth') : keys.findIndex(k => k !== 'ledger'))];
    const refresh = () => { for (const i of made) i.update(); if (onLead && main) { const from = [main].concat(made).find(i => i.lead && !i.lead.none) || main; onLead(from.lead || null); } };
    const off = bench.on('update', refresh);
    refresh();
    return () => { off(); for (const i of made) { i.destroy(); i.el.remove(); } };
  };
  BL.benchOwn = { depthRows: depthRows, profileRows: profileRows, fromTable: ownFromTable, makeSample: makeSample, rmsDiff: rmsDiff };

  // ---------- missions and predictions (wave 3) ----------
  // Every call is guarded: the mission framework (BL.missions, BL.addMission) and BL.ui.predict are built in other files.
  // BL.s2.defs keeps every mission this group of sections registered, so a test can check them with or without the framework.
  const S2 = BL.s2 = BL.s2 || { defs: [] };
  S2.mission = function (def) {
    if (!S2.defs.some(d => d.id === def.id)) S2.defs.push(def);
    if (BL.addMission) { try { BL.addMission(def); } catch (e) { /* the framework may refuse a duplicate */ } }
    return def;
  };
  S2.done = function (id, o) { if (BL.missions && BL.missions.complete) { try { BL.missions.complete(id, o || {}); } catch (e) { /* a mission must never break a page */ } } };
  S2.step = function (id, i) { if (BL.missions && BL.missions.step) { try { BL.missions.step(id, i); } catch (e) { /* as above */ } } };
  S2.progress = function (id, f, note) { if (BL.missions && BL.missions.progress) { try { BL.missions.progress(id, f, note); } catch (e) { /* as above */ } } };
  // stars from a list of conditions, best first: the number of leading true entries counts from the end (3 stars needs all three)
  S2.stars = function (conds) { let s = 0; for (const c of conds) { if (c) s++; else break; } return s; };
  /* A prediction the trainee makes before a result is shown (BL.ui.predict). api.reveal(actual) shows how close it was; a number typed
   * but not locked in is taken, and with nothing typed the measured value is shown. api.el is null when the component is not built. */
  S2.predict = function (o) {
    let p = null;
    try { p = BL.ui && BL.ui.predict ? BL.ui.predict(o) : null; } catch (e) { p = null; }
    const api = { p: p, el: p ? p.el : null };
    const stateOf = () => { try { return p && p.state ? p.state() : ''; } catch (e) { return ''; } };
    api.value = function () { if (!p) return NaN; try { const v = p.value(); return v === null || v === undefined || v === '' ? NaN : +v; } catch (e) { return NaN; } };
    api.locked = function () { return !!p && isFinite(api.value()) && stateOf() !== 'revealed'; };
    api.ready = function () { return !!p && stateOf() !== 'revealed'; };
    api.reveal = function (actual) { if (!api.ready() || !isFinite(actual)) return false; try { p.reveal(actual); return true; } catch (e) { return false; } };
    api.reset = function () { try { if (p) p.reset(); } catch (e) { /* nothing to reset */ } };
    return api;
  };
  // A prediction about something the page can work out at once: it is revealed when the trainee locks the number in (a click or Enter).
  S2.predictNow = function (o, actualFn) {
    const api = S2.predict(o);
    if (api.el && api.el.addEventListener) {
      const go = () => setTimeout(() => { if (api.locked()) { let a = NaN; try { a = actualFn(); } catch (e) { a = NaN; } api.reveal(a); } }, 0);
      api.el.addEventListener('click', go);
      api.el.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
    }
    return api;
  };

  // ---------- the source ----------
  const PART = [[0, 'Photons'], [-1, 'Electrons'], [1, 'Positrons'], [2, 'Protons']];
  const ENERGIES = { '0': [0.03, 0.06, 0.1, 0.3, 0.662, 1.25, 2, 6, 10, 18], '-1': [1, 2, 4, 6, 9, 12, 15, 20], '1': [1, 2, 6, 12], '2': [70, 100, 130, 150, 180, 200, 230] };
  function seg(id, items, value, onPick) {
    const s = h('div', { class: 'seg', id: id, role: 'group' });
    for (const it of items) s.appendChild(h('button', { type: 'button', id: id ? id + '-' + String(it[0]).replace(/[^a-zA-Z0-9_-]/g, '_') : null, 'data-v': String(it[0]), 'aria-pressed': String(String(it[0]) === String(value)), text: it[1], on: { click: () => onPick(it[0]) } }));
    return s;
  }
  BL.seg = seg;
  BL.field = (label, control, id) => h('div', { class: 'field' }, h('label', { 'for': id || null, text: label }), control);
  BL.sourcePanel = function (bench, box) {
    function render() {
      BL.clear(box);
      const U = ux(), sc = bench.scene, s = bench.src, lock = sc.lockSource, allow = k => !lock && (!sc.sourceEdit || sc.sourceEdit.indexOf(k) >= 0);
      const set = patch => { bench.setSource(Object.assign({}, bench.src, patch)); render(); };
      const e = BL.sourceEnergy(s);
      box.appendChild(h('p', { class: 'small muted', id: 'src-summary', text: BL.QNAME[String(s.q)] + (s.spec ? ', ' + BL.SPECTRA[s.spec].name + ' (mean ' + fmt.fix(e.mean, 2) + ' MeV)' : ', ' + fmt.energy(s.E)) + (s.geom === 'point' ? ', point source ' + s.ssd + ' cm from the edge of the bench' : s.geom === 'iso' ? ', in all directions' : s.geom === 'fano' ? ', born everywhere in proportion to mass' : ', parallel beam') + '.' }));
      if (lock) { box.appendChild(h('p', { class: 'small dim', text: 'This experiment fixes the source.' })); return; }
      if (allow('q')) box.appendChild(U.seg({ id: 'src-q', label: 'Particle', items: PART, value: s.q, size: 'small', onChange: q => set({ q: +q, spec: null, E: +q === 2 ? 150 : 6 }) }));
      if (allow('E')) {
        const items = [];
        if (s.q === 0) items.push({ group: 'Spectra', items: Object.keys(BL.SPECTRA).map(k => ['s:' + k, BL.SPECTRA[k].name]) });
        items.push({ group: 'Single energy', items: ENERGIES[String(s.q)].map(E => ['e:' + E, fmt.energy(E)]) });
        const cur = s.spec ? 's:' + s.spec : 'e:' + s.E;
        if (!ENERGIES[String(s.q)].some(E => 'e:' + E === cur) && !s.spec) items[items.length - 1].items.push([cur, fmt.energy(s.E)]);
        box.appendChild(U.select({ id: 'src-energy', label: 'Energy', items: items, value: cur, onChange: v => { if (v[0] === 's') set({ spec: v.slice(2), q: 0 }); else set({ spec: null, E: parseFloat(v.slice(2)) }); } }));
      }
      if (allow('geom')) box.appendChild(U.seg({ id: 'src-geom', label: 'Shape', items: [['pencil', 'Pencil'], ['parallel', 'Parallel'], ['point', 'Point source'], ['iso', 'All directions']], value: s.geom, size: 'small',
        onChange: g => set({ geom: g, ssd: s.ssd || 100, x: g === 'iso' ? Math.max(s.x || 0, bench.W.nx * bench.W.h * 0.25) : 0.01, width: g === 'pencil' ? 0.3 : Math.max(s.width || 0, 2) }) }));
      const Hh = bench.W.ny * bench.W.h, nums = [];
      const num = (key, label, unit, step, min, max) => U.number({ id: 'src-' + key, label: label, unit: unit, min: min, max: max, step: step, value: s[key] === undefined ? 0 : s[key], onChange: v => set({ [key]: v }) });
      if (allow('width') && s.geom !== 'iso' && s.geom !== 'pencil') nums.push(num('width', s.geom === 'point' ? 'Width at the bench edge' : 'Beam width', 'cm', 0.5, 0.1, Hh));
      if (allow('y')) nums.push(num('y', 'Position', 'cm', 0.5, 0, Hh));
      if (allow('ssd') && s.geom === 'point') nums.push(num('ssd', 'Source to bench edge', 'cm', 5, 5, 1000));
      if (allow('spot') && s.geom === 'point') { nums.push(num('spot', 'Source size (sigma)', 'cm', 0.05, 0, 2)); nums.push(num('scd', 'Source to collimator', 'cm', 5, 0, 990)); }
      if (allow('angle') && (s.geom === 'pencil' || s.geom === 'parallel')) nums.push(num('angle', 'Angle', 'deg', 5, -80, 80));
      for (const n of nums) box.appendChild(n);
      if (s.geom === 'point') box.appendChild(h('p', { class: 'small dim', text: (s.q === 0 ? 'A strip of photons scatters like a wider square field. At 10 cm depth that square is about 1.7 times as wide with cobalt-60 and 6 MV (1.9 to 2 times for a 2 cm strip, 1.4 times for 20 cm), and 1.4 to 1.6 times at 18 MV. ' : '') + 'With a source size and a collimator distance the field edge gets its geometric penumbra.' }));
    }
    render();
    return bench.on('scene', render);
  };

  // ---------- building: the tool rail ----------
  const ALL = ['water', 'air', 'vacuum', 'lung', 'bone', 'pmma', 'plastic', 'graphite', 'concrete', 'aluminium', 'iron', 'copper', 'lead', 'tungsten', 'detector', 'crystal', 'collector'];
  BL.buildPanel = function (bench, box, box2) {
    // box2 (optional): a second place, a folded rail group, for the shape, mirror and undo controls
    function render() {
      BL.clear(box); if (box2) BL.clear(box2);
      const sbox = box2 || box;
      if (box2) { const g = box2.closest ? box2.closest('.ui-group') : null; if (g) g.hidden = bench.scene.edit === 'none'; }
      const U = ux(), sc = bench.scene;
      if (sc.edit === 'none') { box.appendChild(h('p', { class: 'small dim', text: 'This experiment has a fixed bench. Open “Free bench” to build your own.' })); return; }
      const pal = h('div', { class: 'palette', id: 'palette', role: 'group', 'aria-label': 'Materials and tools' });
      const item = (id, pressed, bg, name, small, pick) => {
        const sw = h('span', { class: 'swatch' }); sw.style.background = bg;
        pal.appendChild(h('button', { type: 'button', id: id, 'aria-pressed': String(pressed), title: name + ', ' + small, on: { click: () => { pick(); render(); } } }, sw, h('span', { class: 'nm', text: name }), h('small', { text: small })));
      };
      item('tool-erase', bench.tool.kind === 'erase', 'repeating-linear-gradient(45deg,#33415a 0 4px,#0a0f1a 4px 8px)', 'Erase', coarse() ? 'back to the background' : 'or right-drag', () => { bench.tool = { kind: 'erase' }; });
      for (const k of (sc.tools || ALL)) {
        const m = MATS[BL.ID[k]];
        const dens = !m.rho ? (m.ideal ? 'counts everything' : 'empty') : (m.rho >= 10 ? m.rho.toFixed(1) : m.rho < 0.01 ? m.rho.toFixed(4) : m.rho.toFixed(2)) + ' g/cm³';
        item('mat-' + k, bench.tool.kind === 'mat' && bench.tool.key === k, BL.matColor(k), m.name, dens, () => { bench.tool = { kind: 'mat', key: k }; });
      }
      const fields = sc.magnets === undefined ? [0.35, 0.5, 1, 1.5, 3] : sc.magnets;
      if (fields && fields.length) item('tool-magnet', bench.tool.kind === 'field', 'linear-gradient(135deg,rgb(122,140,255),rgb(255,150,84))', 'Magnetic field', 'through the bench', () => { bench.tool = { kind: 'field' }; if (fields.indexOf(bench.fieldB) < 0) bench.fieldB = fields[0]; });
      box.appendChild(pal);
      if (bench.tool.kind === 'field' && fields) {
        box.appendChild(U.seg({ id: 'seg-field', label: 'Field strength', items: fields.map(f => [f, f + ' T']), value: bench.fieldB, size: 'small', onChange: f => { bench.fieldB = +f; render(); } }));
        box.appendChild(U.seg({ id: 'seg-pol', label: 'Direction', items: [[1, '⊗ into the bench'], [-1, '⊙ out of it']], value: bench.fieldSign, size: 'small', onChange: s => { bench.fieldSign = +s; render(); } }));
        box.appendChild(h('p', { class: 'small dim', text: bench.fieldSign > 0 ? 'Into the bench: positive charges turn up the screen, electrons down.' : 'Out of the bench: positive charges turn down the screen, electrons up.' }));
      }
      sbox.appendChild(U.seg({ id: 'seg-shape', label: 'Shape', items: [['brush', 'Brush'], ['rect', 'Rectangle'], ['disc', 'Circle']], value: bench.shape, size: 'small', onChange: s => { bench.shape = s; render(); } }));
      if (bench.shape === 'brush') sbox.appendChild(U.seg({ id: 'seg-brush', label: 'Brush size', items: [[1, '1'], [2, '2'], [3, '3'], [6, '6']].map(b => [b[0], fmt.sig(b[0] * bench.W.h * 10, 2) + ' mm']), value: bench.brush, size: 'small', onChange: b => { bench.brush = +b; render(); } }));
      sbox.appendChild(U.toggle({ id: 'tg-mirror', label: 'Mirror top to bottom', value: bench.mirror, onChange: v => { bench.mirror = v; } }));
      sbox.appendChild(h('div', { class: 'row' },
        U.button({ id: 'btn-undo', label: 'Undo', icon: 'reset', size: 'small', onClick: () => bench.swapHistory(bench.undo, bench.redo) }),
        U.button({ id: 'btn-redo', label: 'Redo', size: 'small', onClick: () => bench.swapHistory(bench.redo, bench.undo) }),
        U.button({ id: 'btn-reset-bench', label: 'Put it back', kind: 'quiet', size: 'small', onClick: () => bench.resetScene() })));
      sbox.appendChild(h('p', { class: 'small dim', text: (coarse() ? 'Draw on the bench to build; choose Erase to rub out.' : 'Drag on the bench to build; right-drag erases.') + ' One grid square is 1 cm; one cell is ' + fmt.sig(bench.W.h * 10, 2) + (coarse() ? ' mm.' : ' mm. Ctrl+Z undoes.') }));
    }
    render();
    return bench.on('scene', render);
  };
})();

// ---------- calm interface, stage 2: shared page furniture for the simulator pages of the second group
// (kept in this base file so a page works whichever plug-in files are loaded)
// For the simulator pages of the second group (x-ray, planning, protection, radiobiology, brachytherapy and so on).
// What every one of those pages shares, so each file needs only a line or two:
//   BL.calmL2.setup(wb, { stageless })   marks the page (class calm2: regions split by hairlines, not boxes); on a page that has dropped
//                                        its picture area the Missions button moves into the page head, so no idle missions line is shown
//   BL.calmL2.hint(wb, id, text)         "Try this: ..." as the one quiet line under the stage (wb.hint), keeping the old id
//   BL.calmL2.line(id)                   the same line for a page with no stage: an element for under the tabs; el.say(text) sets or hides it
//   BL.calmL2.foldRail(wb) or setup(wb, { fold: true })  a long rail: the first group with three or more fields stays open, the others fold (ids
//                                        and elements unchanged). A group the page wants open too: data-fold-open on it (or { fold: { open: [title] } }).
//   BL.calmL2.reveal(controlId)          opens the folded groups around a control and scrolls it into view (no focus move); the rail does the same
//                                        for a control that takes the focus, a control a "Try this" line or the current mission step names by label
//   BL.calmL2.more(wb, prefix, buttons)  moves secondary buttons (hidden, ids kept) into the "More" menu
//   BL.calmL2.say(text)                  announceResults, guarded
//   BL.calmL2.menu(wb, prefix, items)    a "More" menu at the right-hand end of the stage toolbar (or the head, when there is no stage)
// Nothing here touches a model or a drawing; it only restyles and re-homes page furniture.
(function () {
  'use strict';
  const BL = window.BL, h = BL.h;
  const CSS = [
    // regions: hairlines and space, not boxes
    '.calm2 .wb-stage.surface{background:transparent;border:0;border-radius:0;box-shadow:none}',
    '.calm2 .wb-stage.surface .wb-toolbar{background:transparent;border-radius:0;padding-inline:0;border-bottom:1px solid var(--line)}',
    '.calm2 .wb-stage.surface .wb-stage-body{padding:var(--sp-3) 0}',
    // a dark stage is one box: its toolbar and foot are bands on it (a hairline, no fill of their own)
    '.calm2 .wb-stage.screen .wb-toolbar,.calm2 .wb-stage.screen .wb-stage-foot{background:transparent}',
    '.calm2 .tbl th{background:transparent}',
    '.calm2 .ui-predict{border:0;border-top:1px solid var(--line);border-radius:0;background:transparent;padding:var(--sp-3) 0}',
    '.calm2 .ui-predict:not([data-state="open"]) .ui-numbox{background:transparent}',
    '.calm2 :is(.card,.panel):not(.ui-panel):not(.wb-stage){background:transparent;border:0;border-top:1px solid var(--line);border-radius:0;box-shadow:none}',
    '.calm2 .card.pad{padding:var(--sp-3) 0}',
    '.calm2 .panel:not(.ui-panel)>header{padding-inline:0}',
    '.calm2 .panel:not(.ui-panel)>.body{padding-inline:0}',
    '.calm2 :is(.card,.panel,.wb-rail,.ui-disc-body) .ui-tile,.calm2 .wb-rail .ui-tile{background:transparent;border-radius:0;padding-inline:0}',
    '.calm2 :is(.card,.panel,.wb-rail,.ui-disc-body) .ui-tiles.dense .ui-tile{background:transparent;border-radius:0;border-bottom:1px solid var(--line)}',
    '.calm2 .wb-head-actions .ui-field{flex-direction:row;align-items:center;gap:var(--sp-2)}',
    '.calm2 .wb-head-actions .btn.ms-tool{font-size:var(--t-s)}',
    '.calm2 .wb-head-actions .btn.ms-tool .btn-label{font-family:var(--font-m);font-weight:500;letter-spacing:0}',
    '.calm2 .calm2-try{margin:var(--sp-2) 0 var(--sp-3)}',
    '.calm2 .wb-panels>.calm2-try{grid-column:1/-1}',
    // a rail group the trainee can fold (the group stays the same element; its title becomes a button)
    '.ui-group-fold{display:flex;align-items:center;gap:6px;width:calc(100% + 12px);min-height:32px;margin:-8px -6px;padding:4px 6px;border:0;border-radius:var(--r-xs);background:transparent;color:inherit;font:inherit;letter-spacing:inherit;text-transform:inherit;text-align:left;cursor:pointer}',
    '.ui-group-fold>span{flex:1}',
    '.ui-group-fold:hover{color:var(--ink)}',
    '.ui-group.fold.is-closed{gap:0}',
    '.ui-group.fold.is-closed .ui-group-chev{transform:rotate(-90deg)}',
    '.ui-group-body[hidden]{display:none}',
    '.calm2-moved{display:none!important}',
    // a phone: the purpose line and its button share a row, so the head stays short (65-workbench.css lays out the title's own row)
    '@media (max-width:559.98px){.calm2 .wb-purpose-row:has(.wb-purpose.is-clamped){flex-wrap:nowrap;align-items:center}.calm2 .wb-purpose-row:has(.wb-purpose.is-clamped) .wb-purpose{flex:1 1 0}.calm2 .wb-title-row>.ui-chips{flex:0 1 auto;max-width:100%}.calm2 .wb-purpose-row{display:flex;align-items:center;gap:var(--sp-2)}.calm2 .wb-purpose-row>.wb-purpose{flex:1 1 0;min-width:0}.calm2 .wb-purpose-row>.wb-more{flex:none}}',
  ].join('\n');

  const FOLDED = {}; let FOLDN = 0;   // a rail group the trainee opened or closed: page + title -> open
  const api = {
    setup(wb, o) {
      o = o || {};
      if (!wb || !wb.root) return wb;
      BL.addStyle('calm_l2', CSS);
      wb.root.classList.add('calm2');
      if (o.stageless) api.missionsToHead(wb);
      if (o.fold) api.foldRail(wb, typeof o.fold === 'object' ? o.fold : {});
      if (o.announce) api.watchResults(wb);
      return wb;
    },
    // A long rail (more than o.min controls, default 16): the first group with more than two controls stays open, the others fold.
    // A group stays the same element (the title becomes a button; the body is hidden), so every id and every held reference still works.
    // Groups added later (a page that rebuilds its rail) are folded the same way; a choice the trainee made is remembered per page and title.
    // A group the page wants open from the start: data-fold-open on the group (a page sets it where the group holds the controls to set
    // before the first run), or its title (or id) in o.open. A group so marked is open in either branch below, and does not use up
    // the "first group open" place. A choice the trainee made (FOLDED) still wins.
    foldRail(wb, o) {
      o = o || {};
      const rail = wb && wb.rail;
      if (!rail || rail._calmFold) return wb;
      rail._calmFold = true;
      BL.addStyle('calm_l2', CSS);
      const page = o.key || (wb.root && wb.root.id) || 'page', min = o.min === undefined ? 16 : o.min, CTRL = 'input,select,textarea,button';
      const kidsOf = (el, cls) => Array.from(el.children).find(c => c.classList && c.classList.contains(cls));
      // the group that starts open when no page asked for one: the first with at least three fields (a row of buttons or a mode switch is one field)
      const fieldsOf = g => { let n = g.querySelectorAll('input:not([type=range]),select,textarea').length; n += g.querySelectorAll('.ui-seg,[role=group],[role=radiogroup]').length; return n; };
      const wanted = (g, name) => g.hasAttribute('data-fold-open') || (Array.isArray(o.open) && (o.open.indexOf(name) >= 0 || (g.id && o.open.indexOf(g.id) >= 0)));
      const run = () => {
        const groups = Array.from(rail.querySelectorAll('.ui-group')).filter(g => !g.classList.contains('fold') && !(g.parentNode && g.parentNode.closest && g.parentNode.closest('.ui-group')));
        if (!groups.length || rail.querySelectorAll(CTRL).length <= min) return;
        let first = !rail.querySelector('.ui-group.fold:not(.is-closed)');
        for (const g of groups) {
          if (g.tagName === 'DETAILS') {
            // a group the page already folds: its own open flag is not a request (every collapsible starts open), so the rule is applied here
            const sum = kidsOf(g, 'ui-group-title');
            if (!sum || g.querySelectorAll(CTRL).length <= 2 || fieldsOf(g) <= 1) continue;   // a lone row (one mode switch or one choice) is left in view
            const name = (sum.textContent || '').trim(), key = page + '|' + name, want = wanted(g, name);
            let open = FOLDED[key];
            const take = first && g.open && fieldsOf(g) >= 3;
            if (open === undefined) open = want || take;
            if (take) first = false;
            g.open = open; if (open) g.setAttribute('open', ''); else g.removeAttribute('open');
            g.classList.add('fold'); g.classList.toggle('is-closed', !open);
            g._calmSet = on => { g.open = on; if (on) g.setAttribute('open', ''); else g.removeAttribute('open'); FOLDED[key] = on; g.classList.toggle('is-closed', !on); };
            g.addEventListener('toggle', () => { FOLDED[key] = g.open; g.classList.toggle('is-closed', !g.open); });
            continue;
          }
          const title = kidsOf(g, 'ui-group-title'), body = kidsOf(g, 'ui-group-body');
          if (!title || !body || body.querySelectorAll(CTRL).length <= 2 || fieldsOf(g) <= 1) continue;
          const name = (title.textContent || '').trim(), key = page + '|' + name, want = wanted(g, name);
          let open = FOLDED[key];
          const take = first && fieldsOf(g) >= 3;
          if (open === undefined) { open = want || take; }
          if (take) first = false;
          const bid = (g.id || 'grp' + (++FOLDN)) + '-body';
          if (!body.id) body.id = bid;
          const label = h('span', { text: name }), chev = BL.ui.icon('chevron-down', { size: 16, class: 'ui-group-chev' });
          const btn = h('button', { type: 'button', class: 'ui-group-fold', 'aria-controls': body.id, 'aria-expanded': String(open) }, label, chev);
          const paint = on => { btn.setAttribute('aria-expanded', String(on)); body.hidden = !on; g.classList.toggle('is-closed', !on); };
          g._calmSet = on => { FOLDED[key] = on; paint(on); };
          btn.addEventListener('click', () => g._calmSet(btn.getAttribute('aria-expanded') !== 'true'));
          BL.clear(title); title.appendChild(btn); g.classList.add('fold'); paint(open);
        }
      };
      run();
      try { if (window.MutationObserver) new MutationObserver(run).observe(rail, { childList: true, subtree: true }); } catch (e) { /* the rail is simply left open */ }
      // a control that takes the focus opens the folded group around it (a group the trainee tabs into, or a script that focuses a control)
      try { rail.addEventListener('focusin', ev => api.reveal(ev.target, { scroll: false })); } catch (e) { /* the rail is simply left as it is */ }
      // a mission step that names a control opens the group holding it (the mission bar is part of the page, so it is watched here)
      try {
        if (window.MutationObserver && wb.root) {
          let t = 0;
          const look = () => {
            t = 0;
            const steps = wb.root.querySelector('.ms-steps'); if (!steps) return;
            const cur = Array.from(steps.children).find(li => !li.classList.contains('on')); if (cur) api.revealNamed(rail, cur.textContent);
          };
          new MutationObserver(() => { if (!t) t = setTimeout(look, 60); }).observe(wb.root, { childList: true, subtree: true });
        }
      } catch (e) { /* a mission still shows its steps */ }
      return wb;
    },
    // Open every folded group around a control (an element or its id) so that it is visible; scroll it into view when a group was opened
    // (o.scroll === false: never). The focus is not moved. Returns true when it opened a group.
    // For a set-up or a mission step that sets or names a control inside a fold: call BL.calmL2.reveal(id) (guarded) from the page.
    reveal(target, o) {
      o = o || {};
      try {
        if (Array.isArray(target)) { let any = false; for (const t of target) any = api.reveal(t, o) || any; return any; }
        const el = typeof target === 'string' ? document.getElementById(target) : target;
        if (!el) return false;
        let opened = false;
        for (let g = el.parentNode; g && g.classList; g = g.parentNode) {
          if (!g.classList.contains('fold') || !g._calmSet) continue;
          const shut = g.tagName === 'DETAILS' ? !g.open : g.classList.contains('is-closed');
          if (shut) { g._calmSet(true); opened = true; }
        }
        if (opened && o.scroll !== false && el.scrollIntoView) { try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* the control is open */ } }
        return opened;
      } catch (e) { console.error(e); return false; }
    },
    // Open the folded groups whose controls a line of text names (a "Try this" line, a mission step): a control is named when its label,
    // without the unit in brackets, is in the text (labels under five letters are too common to count). The rail or the workbench is given.
    revealNamed(where, text) {
      try {
        const rail = where && where.rail ? where.rail : where, txt = ' ' + String(text || '').toLowerCase().replace(/[‑–−-]/g, '-') + ' ';
        if (!rail || !rail.querySelectorAll || txt.length < 8) return false;
        const clean = s => String(s || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[‑–−-]/g, '-').replace(/[:*]/g, ' ').replace(/\s+/g, ' ').trim();
        let any = false;
        for (const c of Array.from(rail.querySelectorAll('input,select,textarea,[role="group"],[role="radiogroup"],[role="tablist"]'))) {
          let name = c.getAttribute('aria-label') || '';
          if (!name && c.getAttribute('aria-labelledby')) name = c.getAttribute('aria-labelledby').split(/\s+/).map(i => { const e = document.getElementById(i); return e ? e.textContent : ''; }).join(' ');
          if (!name.trim() && c.labels && c.labels[0]) name = c.labels[0].textContent;
          name = clean(name);
          if (name.length >= 5 && txt.indexOf(name) >= 0) any = api.reveal(c, { scroll: false }) || any;
        }
        return any;
      } catch (e) { console.error(e); return false; }
    },
    // Move secondary buttons (load, copy, clear, export) into one "More" menu. The buttons stay in the page, hidden, so their ids,
    // their state and every test that clicks them still work; the menu lists those that are shown and enabled when it opens.
    more(wb, prefix, buttons, o) {
      o = o || {};
      const list = (buttons || []).filter(Boolean);
      if (!list.length || !wb) return null;
      for (const b of list) b.classList.add('calm2-moved');
      const nameOf = b => (b.getAttribute('aria-label') || b.textContent || b.title || '').trim();
      const live = () => list.filter(b => !b.hidden && !b.disabled);
      const btn = api.menu(wb, prefix, () => {
        const it = live().map(b => ({ id: b.id ? b.id + '-menu' : null, label: nameOf(b), onSelect: () => b.click() }));
        return it.length ? it : [{ label: 'Nothing more to do here', onSelect: () => {} }];
      }, { label: o.label || 'More actions' });
      const sync = () => { if (btn) btn.hidden = !live().length; };
      sync();
      try { if (window.MutationObserver) { const mo = new MutationObserver(sync); for (const b of list) mo.observe(b, { attributes: true, attributeFilter: ['hidden', 'disabled'] }); } } catch (e) { /* the menu simply stays */ }
      return btn;
    },
    // Secondary toolbar buttons into the "More" menu, found in the stage toolbar by id or by their accessible name (a button the page
    // makes without an id, such as the stage's zoom buttons, is found by name). spec: { ids: [...], names: RegExp }.
    tidy(wb, prefix, spec) {
      try {
        spec = spec || {};
        const tb = wb && wb.toolbar; if (!tb) return null;
        const nameOf = b => (b.getAttribute('aria-label') || b.title || b.textContent || '').trim();
        const found = Array.from(tb.querySelectorAll('button')).filter(b => !b.classList.contains('calm2-moved') && ((spec.ids || []).indexOf(b.id) >= 0 || (spec.names && spec.names.test(nameOf(b)))));
        return found.length ? api.more(wb, prefix, found) : null;
      } catch (e) { console.error(e); return null; }
    },
    // say a finished result through the one status region (a plain sentence with the headline numbers and units)
    // After a calculation or a run, say the headline tiles through the status region: one plain sentence made from what the page shows
    // (label, value, unit of the first three tiles with a value). It waits until the tiles have been still for 1.2 s, so a run that
    // updates them over and over is said once, when it settles; the first fill of a page is not said.
    watchResults(wb, o) {
      o = o || {};
      const host = o.host || (wb && wb.tiles);
      if (!host || host._calmWatch || !window.MutationObserver) return wb;
      host._calmWatch = true;
      let timer = 0, armed = false;
      const text = () => {
        const out = [];
        for (const t of Array.from(host.querySelectorAll('.ui-tile'))) {
          const lab = t.querySelector('.ui-tile-label > span'), num = t.querySelector('.ui-tile-num'), un = t.querySelector('.ui-tile-unit');
          const v = num && num.textContent.trim();
          if (!lab || !v || v === '-' || v === '–' || v === '—') continue;
          out.push(lab.textContent.trim() + ' ' + v + (un && un.textContent.trim() ? ' ' + un.textContent.trim() : ''));
          if (out.length >= 3) break;
        }
        return out.length ? 'Result: ' + out.join('; ') + '.' : '';
      };
      // on a workbench the sentence also shows under the strip (wb.words) and is said once: the kit says nothing twice within 3 s
      const fire = () => {
        timer = 0; if (!host.isConnected) return;
        const t = text();
        if (t && wb && typeof wb.words === 'function' && host === wb.tiles) { wb.words(t, { say: armed }); armed = true; return; }
        if (t && armed) api.say(t); armed = true;
      };
      new MutationObserver(() => { if (timer) clearTimeout(timer); timer = setTimeout(fire, 1200); }).observe(host, { childList: true, subtree: true, characterData: true });
      setTimeout(() => { armed = true; }, 2500);
      return wb;
    },
    say(text) { try { if (text && BL.ui && BL.ui.announceResults) BL.ui.announceResults(String(text)); } catch (e) { /* a result is still on the page */ } },
    // a page with no picture area has no toolbar, so its Missions button goes beside the title (the workbench would otherwise show the idle line)
    missionsToHead(wb) {
      try {
        const b = wb.dock && wb.dock.button, row = wb.head && wb.head.querySelector('.wb-title-row'), eb = wb.head && wb.head.querySelector('.wb-eyebrow');
        if (!b) return;
        if (eb) { eb.classList.add('has-tool'); eb.appendChild(b); return; }
        if (!row) return;
        let act = row.querySelector('.wb-head-actions');
        if (!act) { act = h('div', { class: 'wb-head-actions' }); row.appendChild(act); }
        act.appendChild(b);
      } catch (e) { console.error(e); }
    },
    // for a hand-built page head: the purpose clamped to one line with "Show more", as the workbench does
    purposeRow(id, text) {
      const ui = BL.ui, p = h('p', { class: 'wb-purpose is-clamped', id: id, text: text });
      const label = h('span', { text: 'Show more' });
      const more = h('button', { type: 'button', class: 'wb-more', id: id + '-more', 'aria-expanded': 'false', 'aria-controls': id, hidden: true }, label, ui.icon('chevron-down', { size: 14 }));
      more.addEventListener('click', () => { const on = more.getAttribute('aria-expanded') !== 'true'; more.setAttribute('aria-expanded', String(on)); p.classList.toggle('is-clamped', !on); label.textContent = on ? 'Show less' : 'Show more'; });
      const check = () => { if (more.getAttribute('aria-expanded') !== 'true' && p.isConnected) more.hidden = !(p.scrollHeight > p.clientHeight + 2); };
      let frame = 0;
      ui.onSize(p, () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; check(); }); });      // without it the text is still there
      try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(check); } catch (e) { /* ignore */ }
      return h('div', { class: 'wb-purpose-row' }, p, more);
    },
    hint(wb, id, text) {
      try {
        if (wb && typeof wb.hint === 'function' && !text) { wb.hint(null); return null; }
        if (wb && typeof wb.hint === 'function') { const q = wb.hint('Try this: ' + text); if (q) { if (id) q.id = id; setTimeout(() => api.revealNamed(wb, text), 0); return q; } }
      } catch (e) { /* the page works without its hint */ }
      return null;
    },
    // the same line placed in the hint slot of an existing workbench root (when the workbench object is not at hand)
    hintIn(rootEl, id, text) {
      const slot = rootEl && rootEl.querySelector('.wb-hint-slot');
      if (!slot || !text) return null;
      BL.clear(slot);
      const el = BL.ui.hint('Try this: ' + text, { id: id });
      slot.appendChild(el);
      setTimeout(() => api.revealNamed(rootEl.querySelector('.wb-rail'), text), 0);
      return el;
    },
    line(id) {
      const el = BL.ui.hint('', { id: id, class: 'calm2-try' });
      el.say = t => { el.set(t ? 'Try this: ' + t : null); el.hidden = !t; if (t) setTimeout(() => { const w = el.closest && el.closest('.wb'); api.revealNamed(w && w.querySelector('.wb-rail'), t); }, 0); return el; };
      el.hidden = true;
      return el;
    },
    // items: [{ id, label, onSelect }]; the button is a quiet "more" button with an accessible name
    menu(wb, prefix, items, o) {
      o = o || {};
      const ux = BL.ui;
      const btn = ux.button({ id: prefix + '-more', icon: 'more', kind: 'quiet', size: 'small', title: 'More', ariaLabel: o.label || 'More actions' });
      ux.menu(btn, { id: prefix + '-more-menu', label: 'More actions', items: items });
      const end = wb.toolbar && wb.toolbar.querySelector('.wb-toolbar-end');
      if (end && wb.toolbar.isConnected !== false && wb.stageEl && wb.stageEl.parentNode) end.insertBefore(btn, end.firstChild);
      else { const row = wb.head && wb.head.querySelector('.wb-title-row'); if (row) { let act = row.querySelector('.wb-head-actions'); if (!act) { act = h('div', { class: 'wb-head-actions' }); row.appendChild(act); } act.appendChild(btn); } }
      return btn;
    },
  };
  BL.calmL2 = api;
})();
