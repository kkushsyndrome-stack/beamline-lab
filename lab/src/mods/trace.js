// =================================================================================================== trace (kit)
// Trace: any lab with a curve gets a keyboard cursor that walks the curve, a bar that reads it, a table of the readings near
// it (a prediction, which has one point, is left out) and, if the lab gives one, a line over its picture at the same place (the datum). A lab asks for it with one call:
//   wb.trace({ chart, datum })   the workbench hands it to BL.trace(t)
//   chart   a BL.Chart in the workbench (its onCursor, cursorTo, clearCursor, cursorGrid and geo are used; nothing in it changes)
//   datum   optional: datum(reading) gives where the reading sits on the lab's picture, in the canvas's CSS pixels:
//           { canvas, y } a line across, { canvas, x } a line down, or { canvas, line: [x1, y1, x2, y2] }; with tag: 'text' for a
//           label beside the line and ring: [x, y] for a ring at a point. null hides it. The kit draws it over the canvas and
//           never touches the canvas's pixels.
//   wb.trace(null) (or BL.trace.clear(root)) takes the trace away. A lab that registers no chart has no Trace button.
// The Trace button (#<id>-trace) stands in the toolbar's end group before the full window button; the key t opens and closes
// it. Open, the focus goes to the chart; arrows step 2 % of the plot width (Shift five times as far), Home and End go to the
// ends; with the Step switch on "One point" the arrows step one data point. Alt with an arrow is left alone. The bar
// (#<id>-tracebar) shows x and each series' marker, name and value; one sentence is said 500 ms after the last key, once for a
// position, through the one announcer (nothing in the bar is live). Escape closes what is innermost first: the trace is a
// layer (ui.layers, kind "trace") whose element is a mark that never holds the focus. Closed from the chart, the bar or the table,
// it gives the focus back to what opened it; with that gone, to the chart.
(function () {
  'use strict';
  const ui = BL.ui, h = BL.h;
  if (!ui) return;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const STATE = new WeakMap();                 // workbench root -> its trace
  // Numbers are instruments: each column (x, and each series) keeps one number of decimals, so its points line up and a value
  // does not jump between '90' and '90.56'. x takes the fewest decimals that write every grid point exactly (at most 3), else 4
  // significant figures of its largest value; a series takes 4 significant figures of its largest value. Only the display
  // changes, never a value. The minus is U+2212; a number and its unit are joined by a no-break space (also before %).
  const MINUS = '\u2212', NB = '\u00a0';
  const fixed = (v, d) => { if (!isFinite(v)) return '\u2013'; let t = v.toFixed(d); if (/^-0(\.0+)?$/.test(t)) t = t.slice(1); return t.replace(/^-/, MINUS); };
  const sigDec = m => (isFinite(m) && m > 0 ? Math.max(0, Math.min(6, 3 - Math.floor(Math.log10(m)))) : 2);
  // A column that spans decades (a log axis) or is small throughout (its largest value under 0.0001) cannot be written with one
  // number of decimals: there a value that would keep fewer than two figures is written with 3 significant figures, in powers of
  // ten below 0.001, so it never reads as 0.
  const SUP = { '-': '\u207b', 0: '\u2070', 1: '\u00b9', 2: '\u00b2', 3: '\u00b3', 4: '\u2074', 5: '\u2075', 6: '\u2076', 7: '\u2077', 8: '\u2078', 9: '\u2079' };
  function numText(v, d, wide) {
    if (!wide || !isFinite(v) || v === 0 || Math.abs(v) >= 9.5 * Math.pow(10, -d)) return fixed(v, d);
    const a = Math.abs(v);
    if (a >= 0.001) return fixed(v, 2 - Math.floor(Math.log10(a)));
    const m = v.toExponential(2).split('e');
    return m[0].replace(/^-/, MINUS) + NB + '\u00d7' + NB + '10' + String(parseInt(m[1], 10)).split('').map(c => SUP[c]).join('');
  }
  const withUnit = (t, u) => (u ? t + NB + u : t);
  const cap1 = t => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  const DEC = new WeakMap();                   // a series' points -> its decimals
  function decY(s) {
    if (!s || !s.pts) return 2;
    const had = DEC.get(s.pts); if (had && had.n === s.pts.length) return had.d;
    let m = 0; for (const p of s.pts) { const v = Array.isArray(p) ? p[1] : p && p.y; if (isFinite(v)) m = Math.max(m, Math.abs(v)); }
    const d = sigDec(m); DEC.set(s.pts, { n: s.pts.length, d: d, tiny: m > 0 && m < 1e-4 }); return d;
  }
  const textY = (S, s, A, v) => { const d = decY(s), Y = chartOf(S).spec.y || {}; return numText(v, d, (A === Y && !!Y.log) || !!(DEC.get(s.pts) || {}).tiny); };
  const textX = (S, x) => numText(x, decX(S), !!(chartOf(S).spec.x || {}).log);
  function decX(S) {
    const c = chartOf(S); if (!c || !c.spec) return 2;
    const all = c.cursorGrid();
    if (S.dx && S.dx.spec === c.spec && S.dx.n === all.length) return S.dx.d;
    const xs = all.slice(0, 2000);
    let d = null;
    for (let k = 0; k <= 3 && d === null; k++) { const f = Math.pow(10, k); if (xs.every(v => Math.abs(v * f - Math.round(v * f)) < 1e-6 * Math.max(1, Math.abs(v * f)))) d = k; }
    if (d === null) d = sigDec(xs.reduce((m, v) => Math.max(m, Math.abs(v)), 0));
    S.dx = { spec: c.spec, n: all.length, d: d }; return d;
  }
  const rootOf = el => (el && el.closest ? el.closest('.wrap.wb, .wb') : null);
  const focusTo = el => { try { el.focus({ preventScroll: true }); return document.activeElement === el; } catch (e) { return false; } };

  BL.trace = function (t) {
    if (t === null || t === undefined) { const I = ui.workbenchNow && ui.workbenchNow(); if (I && I.wb) BL.trace.clear(I.wb.root); return null; }
    if (!t || !t.chart || !t.chart.el) return null;           // no chart: no Trace button
    let tries = 0;
    const seat = () => {
      let root = rootOf(t.chart.el);
      if (!root) { const I = ui.workbenchNow && ui.workbenchNow(); root = I && I.wb && I.wb.root && I.wb.root.contains(t.chart.el) ? I.wb.root : null; }
      if (!root) { if (++tries < 60) requestAnimationFrame(seat); return; }
      setup(root, t);
    };
    seat();
    return t;
  };
  BL.trace.clear = function (root) {
    const S = root && STATE.get(root); if (!S) return;
    close(S, 'clear');
    S.t = null;
    if (S.btn) { S.btn.remove(); S.btn = null; }
    if (S.offCursor) { S.offCursor(); S.offCursor = null; }
    if (S.chartEl) S.chartEl.removeEventListener('keydown', S.onKey, true);
    S.chartEl = null;
    unhear(S); unlisten(S);
  };
  // what a trace hears from the document and the window: taken when a curve is registered, given back when it is cleared and when
  // the page is left (ui.onLeave), so a visit leaves nothing behind
  function listen(S) {
    if (S.heard) return;
    document.addEventListener('bl:stagebudget', S.onBudget); window.addEventListener('resize', S.onBudget);
    S.heard = ui.onLeave(() => { S.heard = null; drop(S); BL.trace.clear(S.root); });
  }
  function drop(S) { document.removeEventListener('bl:stagebudget', S.onBudget); window.removeEventListener('resize', S.onBudget); }
  function unlisten(S) { if (!S.heard) return; const off = S.heard; S.heard = null; off(); drop(S); }
  // the trace of the open simulator (for tests and other kit parts): open, close, state
  BL.trace.now = function () {
    const I = ui.workbenchNow && ui.workbenchNow(), S = I && I.wb && STATE.get(I.wb.root);
    if (!S || !S.t) return null;
    return { open: S.open, x: S.x, mode: S.mode, table: S.table, toggle: () => toggle(S), close: () => close(S, 'code'), openIt: () => open(S, true), sentence: () => sentence(S) };
  };

  function setup(root, t) {
    let S = STATE.get(root);
    if (!S) {
      const id = root.id || 'wb';
      S = { root: root, id: id, t: null, open: false, x: null, mode: 'pct', table: false, saidX: undefined, sayT: 0, btn: null, bar: null, tableEl: null, datumEl: null, tagEl: null, offCursor: null, chartEl: null, offLayer: null, reading: null, ro: null };
      S.mark = h('span', { class: 'wb-layer-mark', id: id + '-trace-mark', 'aria-hidden': 'true' });
      root.appendChild(S.mark);
      S.onKey = ev => onKey(S, ev);
      S.onBudget = () => { if (S.open) place(S); };
      STATE.set(root, S);
    }
    if (S.t && S.t.chart !== t.chart) BL.trace.clear(root);
    S.t = t;
    listen(S); hear(S, t.chart);
    if (S.chartEl !== t.chart.el) {
      if (S.chartEl) S.chartEl.removeEventListener('keydown', S.onKey, true);
      S.chartEl = t.chart.el; S.chartEl.addEventListener('keydown', S.onKey, true);
      if (S.offCursor) S.offCursor();
      S.offCursor = t.chart.onCursor(r => onCursor(S, r));
    }
    button(S);
    if (S.open) refresh(S);
  }
  // New data in the chart (another run, another set-up, a series shown or hidden): the reading is taken again at the cursor's place
  // and the open table is built again, so neither keeps the numbers of the curve before.
  function refresh(S) {
    const c = chartOf(S); if (!S.open || !c || !c.spec) return;
    for (const s of (c.spec.series || []).concat((c.spec.diff && c.spec.diff.series) || [])) if (s && s.pts) DEC.delete(s.pts);      // the points may be the same array with new values
    S.dx = null;
    const xs = grid(S);
    if (S.x === null && xs.length) S.x = xs[Math.floor(xs.length / 2)];
    if (S.x !== null && xs.length) S.x = Math.max(xs[0], Math.min(xs[xs.length - 1], S.x));      // still on the new curve
    if (S.x !== null) { try { const r = c.cursorTo(S.x); ui.layers.remove(c.el); if (r && isFinite(r.x)) S.x = r.x; } catch (e) { /* the reading is still taken */ } }
    S.reading = S.x === null ? null : readingAt(S, S.x);
    if (S.table && !S.tableEl) tableOn(S);
    else if (S.table) { const sc = S.tableEl.querySelector('.trace-table-scroll'), y = sc ? sc.scrollTop : 0, held = S.tableEl.contains(document.activeElement); tableOn(S); if (held) { const row = S.tableEl.querySelector('tr.is-on'); if (row) focusTo(row); } else { const s2 = S.tableEl.querySelector('.trace-table-scroll'); if (s2) s2.scrollTop = y; markRow(S); } }
    paint(S); place(S);
  }
  // the chart's own set() is heard while a trace is registered (its cursor tells only when the value under it has changed); many sets
  // in a run are one refresh a frame, or one in 300 ms while the table is open
  function hear(S, c) {
    if (S.heardChart === c) return;
    unhear(S); S.heardChart = c;
    const own = Object.prototype.hasOwnProperty.call(c, 'set') ? c.set : null, base = c.set;
    c.set = function () { const r = base.apply(this, arguments); soon(S); return r; };
    S.unhear = () => { if (own) c.set = own; else delete c.set; };
  }
  function unhear(S) { if (S.unhear) S.unhear(); S.unhear = null; S.heardChart = null; clearTimeout(S.freshT); S.freshT = 0; }
  function soon(S) {
    if (!S.open || S.freshT) return;
    S.freshT = setTimeout(() => { S.freshT = 0; S.freshAt = Date.now(); if (S.open && S.root.isConnected) refresh(S); }, S.table ? Math.max(16, 300 - (Date.now() - (S.freshAt || 0))) : 16);
  }

  // ---- the Trace button: in the toolbar's end group, before the full window button
  function button(S) {
    if (S.btn && S.btn.isConnected) return;
    const end = document.getElementById(S.id + '-toolbar-end') || S.root.querySelector('.wb-toolbar-end');
    if (!end) return;
    S.btn = ui.button({ id: S.id + '-trace', icon: 'trace', size: 'small', kind: 'quiet', pressed: false, ariaLabel: 'Trace', title: 'Trace the curve (t)', class: 'wb-trace', onClick: () => toggle(S) });
    S.btn.setAttribute('aria-keyshortcuts', 't');
    const exp = document.getElementById(S.id + '-expand');
    end.insertBefore(S.btn, exp && exp.parentNode === end ? exp : null);
  }

  // ---- the cursor grid and the readings
  const chartOf = S => (S.t ? S.t.chart : null);
  function grid(S) { const c = chartOf(S); if (!c || !c.geo || !c.geo.ok) return []; const g = c.geo; return c.cursorGrid().filter(v => v >= g.x0 - 1e-12 && v <= g.x1 + 1e-12); }
  function readingAt(S, x) {
    const c = chartOf(S); if (!c || !c.spec || !isFinite(x)) return null;
    const X = c.spec.x || {}, Y = c.spec.y || {}, D = c.spec.diff, va = BL.chartTicks && BL.chartTicks.valueAt;
    if (!va) return null;
    const rows = [];
    const one = (s, A) => {
      if (!s.pts || !s.pts.length) return;
      const v = va(s.pts, x, s.type); if (!isFinite(v)) return;
      rows.push({ name: s.name || A.name || 'y', y: v, yText: withUnit(textY(S, s, A, v), A.unit), color: s.color || null });
    };
    for (const s of c.visible(c.spec.series || [])) one(s, Y);
    if (D) for (const s of c.visible(D.series || [])) one(s, { name: D.name || 'difference', unit: D.unit });
    const xText = withUnit(textX(S, x), X.unit);
    return { x: x, xText: xText, xName: cap1(X.name || X.label || 'x'), xHead: cap1(X.name || X.label || 'x') + ' ' + xText, rows: rows };
  }
  function sentence(S) {
    const r = S.reading || readingAt(S, S.x);
    if (!r) return 'Trace: no curve yet.';
    return r.xHead + ': ' + (r.rows.length ? r.rows.map(q => q.name + ' ' + q.yText).join('; ') : 'no value here');
  }
  function sayLater(S, prefix) {
    clearTimeout(S.sayT);
    S.sayT = setTimeout(() => {
      S.sayT = 0;
      if (!S.open || S.x === null) return;
      if (S.x === S.saidX && !prefix) return;
      S.saidX = S.x;
      ui.announce((prefix || '') + sentence(S), { delay: 0 });
    }, 500);
  }

  // ---- open and close
  function toggle(S) { if (S.open) close(S, 'toggle'); else open(S, true); }
  function open(S, focus) {
    const c = chartOf(S); if (!c || S.open) return;
    if (!c.el.isConnected) return;
    const from = document.activeElement;      // what opened it (its button, or whatever held the focus when t was pressed) gets the focus back
    S.from = from && from !== document.body && !c.el.contains(from) ? from : null;
    S.open = true; S.saidX = undefined; c.el.classList.add('is-traced');
    // pressed (and a class the toolbar's fold watches): a pressed tool never folds into More
    if (S.btn) { S.btn.setPressed(true); S.btn.classList.add('is-on'); S.btn.title = 'Close the trace (t or Escape)'; }
    buildBar(S);
    S.offLayer = ui.layers.push({ el: S.mark, kind: 'trace', close: why => close(S, why) });
    // the starting place: where the chart's cursor stands, else the grid point nearest the middle of the view
    const xs = grid(S);
    let x = c.lastCursor && isFinite(c.lastCursor.x) ? c.lastCursor.x : null;
    if (x === null && xs.length) { const g = c.geo, mid = c.pxToX(g.L + g.pw / 2); x = xs.reduce((b, v) => (Math.abs(v - mid) < Math.abs(b - mid) ? v : b), xs[0]); }
    if (x !== null) moveTo(S, x, false);
    else paint(S);
    // the chart, then the bar's reading row, in view (the stage column keeps its toolbar pinned above them, scroll-padding)
    if (focus && focusTo(c.canvas)) { try { c.canvas.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (S.bar) S.bar.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* in view as it is */ } }
    if (ui.stageBudget) ui.stageBudget();
    sayLater(S, 'Trace on. ');
  }
  function close(S, why) {
    if (!S.open) return;
    S.open = false;
    clearTimeout(S.sayT); S.sayT = 0;
    const c = chartOf(S), a = document.activeElement;
    const inside = a && ((S.bar && S.bar.contains(a)) || (S.tableEl && S.tableEl.contains(a)));
    const held = inside || !!(a && c && c.el && c.el.contains(a)), from = S.from; S.from = null;
    if (S.offLayer) { const f = S.offLayer; S.offLayer = null; f(); }
    if (S.btn) { S.btn.setPressed(false); S.btn.classList.remove('is-on'); S.btn.title = 'Trace the curve (t)'; }
    if (S.bar) { S.bar.remove(); S.bar = null; }
    tableOff(S);
    datumOff(S);
    S.x = null; S.markX = null; S.reading = null;
    if (c && c.el) c.el.classList.remove('is-traced');
    if (c) { try { c.clearCursor(); } catch (e) { /* the chart has gone */ } }
    const back = held && why !== 'all' && why !== 'clear' && why !== 'kind' && from && from.isConnected && from.getClientRects().length && focusTo(from);
    if (!back && inside && c && c.canvas && c.canvas.isConnected) focusTo(c.canvas);
    if (why !== 'all' && why !== 'clear' && why !== 'kind' && S.root.isConnected) ui.announce('Trace closed.');
    if (ui.stageBudget) ui.stageBudget();
  }

  // ---- moving the cursor (silently: the chart says nothing for cursorTo; the trace speaks its own sentence)
  function moveTo(S, x, speak) {
    const c = chartOf(S); if (!c) return;
    S.x = x;
    let r = null; try { r = c.cursorTo(x); } catch (e) { r = null; }
    // the chart's crosshair holds a layer of its own; in a trace the trace is the layer (Escape: menu, trace, full window)
    ui.layers.remove(c.el);
    if (r && isFinite(r.x)) S.x = r.x;
    S.reading = readingAt(S, S.x);
    paint(S); place(S);
    if (speak) sayLater(S);
  }
  function step(S, dir, big, home) {
    const c = chartOf(S); if (!c || !c.geo || !c.geo.ok) return;
    const xs = grid(S); if (!xs.length) return;
    const now = S.x === null ? xs[0] : S.x;
    let x;
    if (home === 'start') x = xs[0];
    else if (home === 'end') x = xs[xs.length - 1];
    else if (S.mode === 'point') {
      let i = 0, bd = Infinity; xs.forEach((v, k) => { const d = Math.abs(v - now); if (d < bd) { bd = d; i = k; } });
      x = xs[Math.max(0, Math.min(xs.length - 1, i + dir * (big ? 5 : 1)))];
    } else {
      const g = c.geo, px = Math.max(g.L, Math.min(g.L + g.pw, c.xToPx(now) + dir * g.pw * (big ? 0.1 : 0.02)));
      x = c.snapX(c.pxToX(px), true);
      if (!(dir > 0 ? x > now + 1e-12 : x < now - 1e-12)) { const nx = dir > 0 ? xs.find(v => v > now + 1e-12) : xs.slice().reverse().find(v => v < now - 1e-12); if (nx !== undefined) x = nx; }
    }
    moveTo(S, x, true);
  }
  function onKey(S, ev) {
    if (!S.open || !S.t) return;
    const c = chartOf(S); if (!c || ev.target !== c.canvas) return;
    const k = ev.key;
    const arrow = k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown';
    if (ev.altKey && (arrow || k === 'Home' || k === 'End')) { ev.stopPropagation(); return; }     // Alt with an arrow: left to the browser
    if (ev.ctrlKey || ev.metaKey) return;
    if (k === 'Escape') { ev.preventDefault(); ev.stopPropagation(); const L = ui.layers.top(); if (L) L.close('escape'); return; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { ev.preventDefault(); ev.stopPropagation(); step(S, k === 'ArrowRight' ? 1 : -1, ev.shiftKey); return; }
    if (k === 'Home' || k === 'End') { ev.preventDefault(); ev.stopPropagation(); step(S, 0, false, k === 'Home' ? 'start' : 'end'); }
  }
  function onCursor(S, r) {
    if (!S.open) return;
    if (r) {
      // the pointer moves the cursor too (said nothing: a pointer reads the chip); the trace follows it
      if (S.x === null || Math.abs(r.x - S.x) > 1e-12) { S.x = r.x; S.reading = readingAt(S, S.x); place(S); paint(S, r); return; }
      // the same place told again: the values under it have changed (new data, a series shown or hidden)
      S.reading = readingAt(S, S.x); paint(S, r); soon(S);
      return;
    }
    // the pointer left the chart: the trace's place comes back, silently
    if (S.x !== null) setTimeout(() => { const c = chartOf(S); if (S.open && c && !c.lastCursor && S.x !== null) moveTo(S, S.x, false); }, 0);
  }

  // ---- the bar: under the stage body, inside the stage section (the stage budget counts it)
  function buildBar(S) {
    if (S.bar) return;
    const id = S.id;
    const back = ui.button({ id: id + '-trace-back', icon: 'chevron-left', size: 'small', kind: 'quiet', ariaLabel: 'Step back', title: 'Step back (left arrow)', onClick: () => step(S, -1, false) });
    const fwd = ui.button({ id: id + '-trace-fwd', icon: 'chevron-right', size: 'small', kind: 'quiet', ariaLabel: 'Step on', title: 'Step on (right arrow)', onClick: () => step(S, 1, false) });
    const seg = ui.seg({ id: id + '-trace-step', ariaLabel: 'Step', size: 'small', items: [['pct', '2 %'], ['point', 'One point']], value: S.mode, onChange: v => { S.mode = v === 'point' ? 'point' : 'pct'; } });
    S.read = h('div', { class: 'trace-read', id: id + '-trace-read' });
    S.tableBtn = ui.button({ id: id + '-trace-table', icon: 'table', label: 'Table', size: 'small', kind: 'quiet', pressed: S.table, onClick: () => { S.table = !S.table; if (S.table) tableOn(S); else tableOff(S, true); S.tableBtn.setPressed(S.table); } });
    const closeBtn = ui.button({ id: id + '-trace-close', icon: 'close', label: 'Close', size: 'small', kind: 'quiet', title: 'Close the trace (t or Escape)', onClick: () => close(S, 'button') });
    closeBtn.setAttribute('aria-keyshortcuts', 't');
    S.bar = h('div', { class: 'wb-tracebar trace-bar', id: id + '-tracebar', role: 'group', 'aria-label': 'Trace' },
      h('div', { class: 'trace-steps' }, back, fwd),
      h('div', { class: 'trace-mode' }, h('span', { class: 'trace-label', id: id + '-trace-step-label', 'aria-hidden': 'true', text: 'Step' }), seg),
      S.read,
      h('div', { class: 'trace-end' }, S.tableBtn, closeBtn));
    const stage = document.getElementById(id + '-stage') || S.root.querySelector('.wb-stage');
    const body = document.getElementById(id + '-stage-body') || (stage && stage.querySelector('.wb-stage-body'));
    if (body && body.parentNode) body.parentNode.insertBefore(S.bar, body.nextSibling);
    else if (stage) stage.appendChild(S.bar);
    if (S.table) tableOn(S);
  }
  // the swatch of series i, as the chart's chip draws it (a copy: the chart's own stays where it is)
  function swatchOf(S, i, row) {
    const c = chartOf(S), tip = c && c.tip;
    const rowEl = tip && tip.children ? tip.children[i + 1] : null, sv = rowEl && rowEl.querySelector('svg');
    if (sv) { const k = sv.cloneNode(true); k.setAttribute('aria-hidden', 'true'); k.setAttribute('focusable', 'false'); return k; }
    const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('class', 'chart-sw'); s.setAttribute('width', '26'); s.setAttribute('height', '12'); s.setAttribute('viewBox', '0 0 26 12'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    const l = document.createElementNS(SVGNS, 'path'); l.setAttribute('d', 'M2 6h22'); l.setAttribute('stroke', 'currentColor'); l.setAttribute('stroke-width', '2'); s.appendChild(l);
    if (row && row.color && c && c.col) { try { s.style.color = c.col(row.color); } catch (e) { /* the ink colour then */ } }
    return s;
  }
  function paint(S, r) {
    if (!S.bar || !S.read) return;
    const rd = S.reading || r || null;
    BL.clear(S.read);
    if (!rd) { S.read.appendChild(h('span', { class: 'trace-empty', text: 'No curve yet: run the experiment, then trace it.' })); return; }
    const xh = rd.xName || rd.xHead.slice(0, rd.xHead.length - rd.xText.length).trim();
    S.read.appendChild(h('span', { class: 'trace-x' }, h('span', { class: 'trace-n', text: xh }), h('b', { class: 'trace-v', text: rd.xText })));
    rd.rows.forEach((q, i) => S.read.appendChild(h('span', { class: 'trace-s' }, swatchOf(S, i, q), h('span', { class: 'trace-n', text: q.name }), h('b', { class: 'trace-v', text: q.yText }))));
    if (!rd.rows.length) S.read.appendChild(h('span', { class: 'trace-empty', text: 'No value here.' }));
    if (S.table) markRow(S);
  }

  // ---- the table: the readings at each point of the cursor grid; the row nearest the cursor is marked and kept in view;
  // focusing a row moves the cursor there. At expanded and wider it stands at the right of the stage body; narrower, under it.
  function tableOn(S) {
    tableOff(S);
    const c = chartOf(S); if (!c || !c.spec) return;
    const id = S.id, X = c.spec.x || {}, Y = c.spec.y || {}, D = c.spec.diff;
    const xs = c.cursorGrid(), va = BL.chartTicks && BL.chartTicks.valueAt;
    const ser = c.visible(c.spec.series || []).filter(s => s.pts && s.pts.length && !s.prediction).map(s => [s, Y]).concat(D ? c.visible(D.series || []).filter(s => s.pts && s.pts.length).map(s => [s, { name: D.name, unit: D.unit }]) : []);
    // a head cell: the name, and under it the unit in small type (read as one name: "Depth, cm"). A series shows its short name
    // (the chart's s.short, else its name without a closing bracket such as "(beam model)"); the full name stays as its text
    const th = (name, u, short) => h('th', { scope: 'col' },
      short && short !== name ? [h('span', { class: 'trace-th-n', 'aria-hidden': 'true', text: short }), h('span', { class: 'sr', text: name })] : h('span', { class: 'trace-th-n', text: name }),
      u ? h('span', { class: 'trace-th-u' }, h('span', { class: 'sr', text: ', ' }), u) : null);
    const shortOf = (s, nm) => String(s.short || nm.replace(/\s*\([^()]*\)\s*$/, '') || nm);
    const head = h('tr', null, th(cap1(X.name || X.label || 'x'), X.unit), ser.map(q => { const nm = q[0].name || q[1].name || 'y'; return th(nm, q[1].unit, shortOf(q[0], nm)); }));
    const body = h('tbody');
    const N = Math.min(xs.length, 600);
    for (let i = 0; i < N; i++) {
      const x = xs[Math.round(i * (xs.length - 1) / Math.max(1, N - 1))];
      const tr = h('tr', { tabindex: '-1', 'data-x': String(x) }, h('th', { scope: 'row', class: 'n', text: textX(S, x) }), ser.map(q => { const v = va ? va(q[0].pts, x, q[0].type) : NaN; return h('td', { class: 'n', text: textY(S, q[0], q[1], v) }); }));
      body.appendChild(tr);
    }
    const cap = h('caption', { class: 'sr', text: 'Readings near the cursor' });
    const table = h('table', { class: 'tbl trace-tbl', id: id + '-tracetable-grid' }, cap, h('thead', null, head), body);
    S.tableEl = h('section', { class: 'wb-tracetable trace-table', id: id + '-tracetable', role: 'region', 'aria-labelledby': id + '-tracetable-title' },
      h('h3', { class: 'trace-table-title', id: id + '-tracetable-title', text: 'Readings near the cursor' }),
      h('div', { class: 'trace-table-scroll' }, table));
    body.addEventListener('focusin', ev => {
      const tr = ev.target && ev.target.closest ? ev.target.closest('tr[data-x]') : null; if (!tr) return;
      const x = parseFloat(tr.getAttribute('data-x')); if (!isFinite(x)) return;
      moveTo(S, x, true); markRow(S, tr);
    });
    body.addEventListener('keydown', ev => {
      const tr = ev.target && ev.target.closest ? ev.target.closest('tr[data-x]') : null; if (!tr || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const rows = Array.from(body.rows), i = rows.indexOf(tr); let j = -1;
      if (ev.key === 'ArrowDown') j = Math.min(rows.length - 1, i + 1); else if (ev.key === 'ArrowUp') j = Math.max(0, i - 1);
      else if (ev.key === 'Home') j = 0; else if (ev.key === 'End') j = rows.length - 1;
      else if (ev.key === 'PageDown') j = Math.min(rows.length - 1, i + 10); else if (ev.key === 'PageUp') j = Math.max(0, i - 10);
      if (j < 0) return;
      ev.preventDefault(); focusTo(rows[j]);
    });
    const sb = document.getElementById(id + '-stage-body') || S.root.querySelector('.wb-stage-body');
    if (sb) { sb.appendChild(S.tableEl); sb.classList.add('has-trace-table'); }
    if (S.tableBtn) S.tableBtn.setAttribute('aria-controls', S.tableEl.id);
    markRow(S);
    if (ui.stageBudget) ui.stageBudget();
  }
  function tableOff(S, by) {
    if (by) S.markX = null;      // closed by the trainee: it opens at the cursor again
    if (!S.tableEl) return;
    const a = document.activeElement, inside = a && S.tableEl.contains(a);
    const sb = S.tableEl.parentNode; S.tableEl.remove(); S.tableEl = null;
    if (sb && sb.classList) sb.classList.remove('has-trace-table');
    if (S.tableBtn) S.tableBtn.removeAttribute('aria-controls');
    if (inside && by && S.tableBtn) focusTo(S.tableBtn);
    if (ui.stageBudget) ui.stageBudget();
  }
  // the row at the cursor is brought into view when the cursor has moved (S.markX: where it was the last time); a table that is only
  // drawn again leaves the trainee where they had scrolled to
  function markRow(S, want) {
    if (!S.tableEl || S.x === null) return;
    const moved = !!want || S.x !== S.markX; S.markX = S.x;
    const rows = Array.from(S.tableEl.querySelectorAll('tbody tr[data-x]')); if (!rows.length) return;
    let best = want || null;
    if (!best) { let bd = Infinity; for (const tr of rows) { const d = Math.abs(parseFloat(tr.getAttribute('data-x')) - S.x); if (d < bd) { bd = d; best = tr; } } }
    for (const tr of rows) {
      const on = tr === best;
      tr.classList.toggle('is-on', on);
      if (on) tr.setAttribute('aria-current', 'true'); else tr.removeAttribute('aria-current');
      tr.tabIndex = on ? 0 : -1;
    }
    if (best && moved) {
      const sc = S.tableEl.querySelector('.trace-table-scroll') || S.tableEl;
      const rb = best.getBoundingClientRect(), cb = sc.getBoundingClientRect(), hd = S.tableEl.querySelector('thead'), hh = hd ? hd.getBoundingClientRect().height : 0;
      if (rb.top < cb.top + hh || rb.bottom > cb.bottom) sc.scrollTop += rb.top - cb.top - hh - (cb.height - hh - rb.height) / 2;
    }
  }

  // ---- the datum: a line over the lab's picture at the reading (an SVG over the canvas, never the canvas's own pixels)
  function datumOff(S) {
    if (S.datumEl) { S.datumEl.remove(); S.datumEl = null; }
    if (S.tagEl) { S.tagEl.remove(); S.tagEl = null; }
    if (S.ro) { S.ro.disconnect(); S.ro = null; S.roFor = null; }
  }
  function place(S) {
    if (!S.open || !S.t || typeof S.t.datum !== 'function' || !S.reading) { if (!S.t || typeof S.t.datum !== 'function') datumOff(S); return; }
    let d = null; try { d = S.t.datum(S.reading); } catch (e) { console.error(e); d = null; }
    const cv = d && d.canvas;
    if (!cv || !cv.isConnected || !cv.getClientRects().length) { if (S.datumEl) S.datumEl.hidden = true; if (S.tagEl) S.tagEl.hidden = true; return; }
    const host = cv.closest('.wb-stage-body') || cv.parentNode;
    if (!S.datumEl || S.datumEl.parentNode !== host) {
      datumOff(S);
      S.datumEl = document.createElementNS(SVGNS, 'svg');
      S.datumEl.setAttribute('class', 'wb-datum'); S.datumEl.setAttribute('id', S.id + '-datum');
      S.datumEl.setAttribute('aria-hidden', 'true'); S.datumEl.setAttribute('focusable', 'false');
      host.appendChild(S.datumEl);
      S.tagEl = h('div', { class: 'wb-datum-tag', id: S.id + '-datum-tag', 'aria-hidden': 'true' });
      host.appendChild(S.tagEl);
    }
    if (typeof window.ResizeObserver === 'function' && S.roFor !== cv) {
      if (S.ro) S.ro.disconnect();
      S.roFor = cv; S.ro = new ResizeObserver(() => { if (S.open) requestAnimationFrame(() => place(S)); }); S.ro.observe(cv);
    }
    S.datumEl.hidden = false;
    const hb = host.getBoundingClientRect(), cb = cv.getBoundingClientRect();
    const left = cb.left - hb.left + host.scrollLeft - host.clientLeft, top = cb.top - hb.top + host.scrollTop - host.clientTop, w = cb.width, hgt = cb.height;
    const sv = S.datumEl;
    sv.style.left = left + 'px'; sv.style.top = top + 'px'; sv.style.width = w + 'px'; sv.style.height = hgt + 'px';
    sv.setAttribute('viewBox', '0 0 ' + w + ' ' + hgt); sv.setAttribute('width', String(w)); sv.setAttribute('height', String(hgt));
    while (sv.firstChild) sv.removeChild(sv.firstChild);
    // the line, on half pixels so the 1 px dash is crisp; the 3 px under-line keeps it clear of light parts of the picture
    const half = v => Math.round(v) + 0.5;
    let x1, y1, x2, y2;
    if (Array.isArray(d.line) && d.line.length === 4) {
      [x1, y1, x2, y2] = d.line;
      if (Math.abs(y1 - y2) < 0.5) y1 = y2 = half((y1 + y2) / 2);          // a level or upright line lands on the pixel grid
      else if (Math.abs(x1 - x2) < 0.5) x1 = x2 = half((x1 + x2) / 2);
    }
    else if (isFinite(d.y)) { x1 = 0; x2 = w; y1 = y2 = half(d.y); }
    else if (isFinite(d.x)) { y1 = 0; y2 = hgt; x1 = x2 = half(d.x); }
    const add = (tag, a) => { const e = document.createElementNS(SVGNS, tag); for (const k in a) e.setAttribute(k, a[k]); sv.appendChild(e); return e; };
    if (isFinite(x1) && isFinite(y1)) {
      add('line', { class: 'wb-datum-under', x1: x1, y1: y1, x2: x2, y2: y2 });
      add('line', { class: 'wb-datum-line', x1: x1, y1: y1, x2: x2, y2: y2 });
    }
    if (Array.isArray(d.ring) && d.ring.length === 2 && isFinite(d.ring[0]) && isFinite(d.ring[1])) {
      const rx = y1 === y2 && isFinite(y1) ? Math.round(d.ring[0]) + 0.5 : d.ring[0], ry = y1 === y2 && isFinite(y1) ? y1 : d.ring[1];
      add('circle', { class: 'wb-datum-ring-under', cx: rx, cy: ry, r: 7 });
      add('circle', { class: 'wb-datum-ring', cx: rx, cy: ry, r: 7 });
    }
    // the tag: beside the line's right end (or the ring), on a solid plate, kept inside the picture
    const tag = d.tag === undefined ? null : d.tag;
    if (tag === null || tag === '' || !S.tagEl) { if (S.tagEl) S.tagEl.hidden = true; return; }
    S.tagEl.hidden = false; S.tagEl.textContent = String(tag);
    const tw = S.tagEl.offsetWidth || 80, th = S.tagEl.offsetHeight || 20;
    let ax = Array.isArray(d.ring) ? d.ring[0] + 12 : isFinite(d.x) ? x1 + 8 : Math.max(x1, x2) - tw - 8, ay = Array.isArray(d.ring) ? d.ring[1] - th / 2 : isFinite(d.x) ? 8 : Math.min(y1, y2) - th - 6;
    if (ay < 4) ay = Math.max(y1, y2) + 6;
    ax = Math.max(4, Math.min(w - tw - 4, ax)); ay = Math.max(4, Math.min(hgt - th - 4, ay));
    S.tagEl.style.left = Math.round(left + ax) + 'px'; S.tagEl.style.top = Math.round(top + ay) + 'px';
  }

  // the table moves between beside and under as the tier changes
  if (ui.onTier) ui.onTier(() => { const I = ui.workbenchNow && ui.workbenchNow(), S = I && I.wb && STATE.get(I.wb.root); if (S && S.open) { place(S); if (S.tableEl) markRow(S); } });

  // t: the trace of the open simulator, or back (a single key: off with the single-key switch, never while typing)
  const nowS = () => { const I = ui.workbenchNow && ui.workbenchNow(), S = I && I.wb && STATE.get(I.wb.root); return S && S.t && S.t.chart && S.t.chart.el.isConnected && (S.open || S.t.chart.el.getClientRects().length > 0) ? S : null; };
  if (ui.keys && ui.keys.add) ui.keys.add({ id: 'stage-trace', keys: 't', global: true, label: 'Trace: walk the curve with the arrow keys, or stop', where: 'Simulators',
    when: () => !!nowS(), run: () => { const S = nowS(); if (!S) return false; toggle(S); } });
})();
