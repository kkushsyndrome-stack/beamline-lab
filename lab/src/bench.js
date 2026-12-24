/* Beamline Lab bench: one world, its picture, the tools that build on it, the beam, and what is measured.
 * A scene describes an experiment:
 *   { id, title, grid: [nx, ny, h], fill, ops: [...], regions: [{ id, name }], source: {...}, world: {...},
 *     edit: 'all' | 'none' | [[x0, x1, y0, y1], ...], tools: [material keys], magnets: [tesla],
 *     depth: { y0, y1, x0 }, profile: { x, y0, y1 }, target: histories, show: { ... } }
 * ops: ['mat', key, x0, x1, y0, y1] ['field', tesla, x0, x1, y0, y1] ['disc', key, cx, cy, r]
 *      ['ring', key, cx, cy, r0, r1] ['poly', key, [[x, y], ...]] ['reg', id, x0, x1, y0, y1] ['regdisc', id, cx, cy, r]
 *      (all in cm).
 * The picture is drawn with the stage kit (BL.ui.stage): material, dose and field layers are kept at cell resolution and
 * scaled onto the canvas, the particle tracks are drawn at the screen's own resolution into a layer that fades, and the
 * labels, axes, colour bar and isodose lines are drawn crisp on top. mount(el, opts) builds the toolbar and the stage:
 * with opts.toolbar (a workbench toolbar) and opts.footHost the page supplies the places; without them it builds its own.
 * With opts.under a flat scene takes only the height its shape needs and its main curve stands under it (BL.benchStage). */
(function () {
  'use strict';
  const BL = window.BL, B = BL.B, h = BL.h, fmt = BL.fmt, MATS = B.MATS;
  const ID = {}; MATS.forEach(m => { ID[m.key] = m.index; });
  const KEYS = MATS.map(m => m.key);
  BL.ID = ID; BL.KEYS = KEYS;
  const COLOR = { vacuum: [4, 6, 11], air: [14, 22, 38], water: [20, 62, 104], plastic: [33, 88, 74], graphite: [50, 54, 62], concrete: [80, 87, 97],
    aluminium: [139, 149, 163], iron: [124, 86, 72], copper: [176, 104, 66], lead: [76, 92, 136], tungsten: [96, 76, 128], detector: [138, 100, 32],
    crystal: [142, 160, 84], collector: [22, 66, 74], lung: [34, 50, 78], bone: [176, 168, 146], pmma: [40, 104, 118], vapour: [24, 38, 64] };
  const rgb = k => 'rgb(' + COLOR[k].join(',') + ')';
  BL.matColor = rgb;
  // Particles on the stage: four hues that stay apart on the dark stage and over the dose wash (amber is the lamp colour).
  const QCOL = { '0': '#f2b759', '-1': '#62d2e8', '1': '#f07fa9', '2': '#b6a1ff' };
  const TRACK = { '0': ['rgba(242,183,89,0.30)', 1.0], '-1': ['rgba(98,210,232,0.55)', 1.1], '1': ['rgba(240,127,169,0.85)', 1.3], '2': ['rgba(182,161,255,0.70)', 1.4] };
  BL.QNAME = { '0': 'Photons', '-1': 'Electrons', '1': 'Positrons', '2': 'Protons' };
  const REGCOL = ['#f2b759', '#d2e496', '#5fd0c0', '#f07fa9', '#b6a1ff', '#62d2e8', '#ff9e7a', '#c9d3e4'];
  const PGY = 160.2;                                   // 1 MeV/g = 160.2 pGy
  const ISO = [0.9, 0.7, 0.5, 0.3, 0.1];
  const LOGSPAN = 3.2;                                 // decades of dose shown on the logarithmic scale

  BL.addStyle('bench', '.bench-cv{display:block;width:100%;touch-action:none;cursor:crosshair}.bench-cv:focus-visible{outline:2px solid var(--focus);outline-offset:-2px}' +
    '.bench-screen .wb-toolbar{border-radius:var(--r) var(--r) 0 0;flex-wrap:wrap;overflow:visible;padding-block:6px}.bench-screen .wb-toolbar>.bench-tb-group{flex:0 1 auto;min-width:0;max-width:100%}.bench-foot{align-items:flex-start;gap:6px 18px}.bench-foot .probe{flex:1 1 220px;min-width:180px;min-height:18px}' +
    '.bench-legend{display:flex;flex-wrap:wrap;gap:4px 14px;flex:2 1 260px;align-items:center}.bench-legend span{display:inline-flex;align-items:center;gap:6px;font-size:var(--t-xs);color:var(--screen-dim)}' +
    '.bench-legend i{display:inline-block;width:12px;height:12px;border-radius:3px;border:1px solid rgba(160,175,195,.45)}.bench-legend i.ln{height:3px;border:0;border-radius:2px;width:16px}' +
    '.lab-run-strip progress{-webkit-appearance:none;appearance:none;border:0;border-radius:2px;overflow:hidden;background:var(--screen-3)}.lab-run-strip progress::-webkit-progress-bar{background:var(--screen-3)}.lab-run-strip progress::-webkit-progress-value{background:var(--screen-accent)}.lab-run-strip progress::-moz-progress-bar{background:var(--screen-accent)}' +
    '.bench-legend .gap{width:1px;height:14px;background:var(--screen-line)}.bench-tb-group{display:inline-flex;gap:2px;flex-wrap:wrap;align-items:center}' +
    '.bench-h4{font-family:var(--font-d);font-size:var(--t-s);font-weight:600;color:var(--ink-3);margin:14px 0 4px}.bench-variants{display:flex;flex-wrap:wrap;align-items:flex-end}.wb-head-actions{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:flex-end}.bench-nums{display:inline-flex;gap:4px 14px;flex-wrap:wrap;font-family:var(--font-m);font-size:calc(12.5px * var(--ts));color:var(--screen-dim)}.bench-nums b{color:var(--screen-ink);font-weight:500}');

  // ---------- the layout of the stage with a curve under a flat picture ----------
  // Pure functions of the width, the shape of the scene, the room and the text size, so the heights settle in one pass and are tested
  // without a browser (tools/t_bench_stage.mjs).
  const LEAST = 190, HEAD = 44, HEAD2 = 62, MOST = 380, MOST_FULL = 520, FLAT = 0.43, CHARTED = ['depth', 'profile', 'spectrum', 'plane', 'fluence', 'pulse'];
  const stageRule = BL.benchStage = {
    // the height of the picture at the full width: the scene and its margins, 120 px at least
    natural(cw, pad, ratio) { return Math.max(120, Math.ceil((cw - pad.l - pad.r) * ratio + pad.t + pad.b - 1e-6)); },
    // { cw (width), pad { l, r, t, b }, ratio (height by width of the scene), room (what the stage has), ts (text size), full (the full window),
    // phone } gives the heights { pic, curve } and spare, the width that picture and curve leave free at the right. curve 0: the picture stays as
    // it was. A flat scene that would leave the curve less than its least gives up some of its width, less than half of it. phone: the height
    // of the curve's own head on a phone (its key and its tools: HEAD, or HEAD2 where the key takes two rows), for flat scenes only. The least of a desk holds there too; in a window of
    // 812 px and more (first) the plot is the first picture of the page and has 240 px without its head.
    flat(ratio) { return ratio <= FLAT; },
    fit(o) {
      const ts = Math.max(1, o.ts || 1), least = Math.ceil(o.phone ? Math.max(LEAST * ts + Math.max(0, o.phone - HEAD * ts), o.first ? 240 + o.phone : 0) : LEAST * ts), most = Math.round((o.full ? MOST_FULL : MOST) * ts), room = Math.floor(o.room), none = { pic: 0, curve: 0, spare: 0 };
      if (!isFinite(room) || !(room > 0) || !(o.ratio > 0) || (o.phone && o.ratio > FLAT)) return none;
      const pic = stageRule.natural(o.cw, o.pad, o.ratio);
      if (room - pic >= least) return { pic: pic, curve: Math.min(room - pic, most), spare: 0 };
      if (o.phone || o.ratio > FLAT) return none;
      const all = o.cw - o.pad.l - o.pad.r, wide = Math.floor((room - least - o.pad.t - o.pad.b) / o.ratio);
      return wide >= 0.55 * all && room - least >= 120 ? { pic: room - least, curve: least, spare: Math.max(0, all - wide) } : none;
    },
    // the curve a scene is about: its depth curve, else the first of its results that is a chart
    curveOf(list) { list = list || []; return list.indexOf('depth') >= 0 ? 'depth' : list.find(k => CHARTED.indexOf(k) >= 0) || null; },
    // the numbers of an axis: per is the pixels of one unit, need(values) the pixels from one number to the next. The step grows until the
    // numbers stand apart; where only one has room, the largest stays.
    ticks(from, to, per, need) {
      const nice = BL.ui.nice, at = s => { const a = []; for (let v = Math.ceil(from / s - 1e-9) * s; v <= to + 1e-9; v += s) a.push(+v.toFixed(10)); return a; };
      if (!(to > from)) return [];
      const first = nice((to - from) / 5);
      for (let s = first, i = 0; i < 12; i++, s = nice(s * 2.5000001)) { const a = at(s); if (a.length < 2) break; if (s * per >= need(a)) return a; }
      const a = at(first); return a.length ? [a[a.length - 1]] : [];
    },
  };

  // ---------- building a world from a scene ----------
  function eachRect(W, x0, x1, y0, y1, fn) {
    const hh = W.h, a = Math.max(0, Math.round(x0 / hh)), b = Math.min(W.nx, Math.round(x1 / hh)), c = Math.max(0, Math.round(y0 / hh)), d = Math.min(W.ny, Math.round(y1 / hh));
    for (let iy = c; iy < d; iy++) for (let ix = a; ix < b; ix++) fn(iy * W.nx + ix);
  }
  function eachDisc(W, cx, cy, r0, r1, fn) {
    const hh = W.h, a = Math.max(0, Math.floor((cx - r1) / hh)), b = Math.min(W.nx, Math.ceil((cx + r1) / hh)), c = Math.max(0, Math.floor((cy - r1) / hh)), d = Math.min(W.ny, Math.ceil((cy + r1) / hh));
    for (let iy = c; iy < d; iy++) for (let ix = a; ix < b; ix++) {
      const dx = (ix + 0.5) * hh - cx, dy = (iy + 0.5) * hh - cy, r2 = dx * dx + dy * dy;
      if (r2 < r1 * r1 && r2 >= r0 * r0) fn(iy * W.nx + ix);
    }
  }
  function eachPoly(W, pts, fn) {
    const hh = W.h;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    eachRect(W, x0, x1 + hh, y0, y1 + hh, i => {
      const x = (i % W.nx + 0.5) * hh, y = (((i / W.nx) | 0) + 0.5) * hh;
      let inside = false;
      for (let k = 0, j = pts.length - 1; k < pts.length; j = k++) {
        const a = pts[k], b = pts[j];
        if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      if (inside) fn(i);
    });
  }
  function applyOps(W, ops) {
    for (const op of ops || []) {
      const k = op[0];
      if (k === 'mat') eachRect(W, op[2], op[3], op[4], op[5], i => { W.mat[i] = ID[op[1]]; });
      else if (k === 'field') eachRect(W, op[2], op[3], op[4], op[5], i => { W.bz[i] = op[1]; });
      else if (k === 'disc') eachDisc(W, op[2], op[3], 0, op[4], i => { W.mat[i] = ID[op[1]]; });
      else if (k === 'ring') eachDisc(W, op[2], op[3], op[4], op[5], i => { W.mat[i] = ID[op[1]]; });
      else if (k === 'poly') eachPoly(W, op[2], i => { W.mat[i] = ID[op[1]]; });
      else if (k === 'reg') eachRect(W, op[2], op[3], op[4], op[5], i => { W.reg[i] = op[1]; });
      else if (k === 'regdisc') eachDisc(W, op[2], op[3], 0, op[4], i => { W.reg[i] = op[1]; });
      else if (k === 'regif') eachRect(W, op[3], op[4], op[5], op[6], i => { if (W.mat[i] === ID[op[2]]) W.reg[i] = op[1]; });   // only where the material is op[2]
      else throw new Error('unknown scene op ' + k);
    }
  }
  BL.applyOps = applyOps;

  /* A source as the controls describe it, turned into engine beams.
   * { q, E, spec, geom: 'pencil' | 'parallel' | 'point' | 'iso' | 'fano', x, y, width, angle (deg), ssd, spot, scd } */
  function makeBeams(src) {
    const b = { q: src.q, x: src.x === undefined ? 0.01 : src.x, y: src.y };
    const sp = src.spec && BL.SPECTRA && BL.SPECTRA[src.spec];
    if (sp) { b.lines = sp.lines.map(l => [l[0], l[1], 0]); b.q = sp.q; } else b.E = src.E;
    if (src.geom === 'fano') b.fano = true;
    else if (src.geom === 'iso') b.iso = true;
    else if (src.geom === 'point') { b.width = src.width; b.pt = { x: b.x - src.ssd, y: src.y, spot: src.spot || 0, scd: src.scd || 0 }; }
    else { b.width = src.geom === 'pencil' ? Math.min(src.width || 0.3, 0.5) : src.width; b.angle = (src.angle || 0) * Math.PI / 180; }
    return [b];
  }
  BL.makeBeams = makeBeams;
  BL.sourceEnergy = function (src) {
    const sp = src.spec && BL.SPECTRA && BL.SPECTRA[src.spec];
    if (!sp) return { max: src.E, mean: src.E };
    let s = 0, w = 0, mx = 0; for (const l of sp.lines) { s += l[0] * l[1]; w += l[1]; if (l[0] > mx) mx = l[0]; }
    return { max: sp.max || mx, mean: s / w };
  };


  class Bench {
    // A change that needs a draw (needDraw) or an edit to apply (changed) wakes the resting loop; a person's own action draws even when it rests.
    get needDraw() { return this._nd; } set needDraw(v) { this._nd = v; if (v && this.rest) this.rest.wake(true); }
    get changed() { return this._ch; } set changed(v) { this._ch = v; if (v && this.rest) this.rest.wake(true); }
    get raf() { return this.rest ? this.rest.id() : 0; }
    constructor() {
      this.W = null; this.scene = null; this.subs = {};
      this.tool = { kind: 'mat', key: 'water' }; this.shape = 'brush'; this.brush = 3; this.mirror = false; this.fieldB = 1; this.fieldSign = 1;
      this.show = { tracks: true, dose: true, field: true, iso: false, lin: false, live: true };
      this.running = false; this.beams = []; this.src = null; this.undo = []; this.redo = []; this.drag = null; this.hover = null;
      this.dirty = true; this.lastDose = 0; this.lastEmit = 0; this.k = 1; this.mounted = false; this.rest = null; this._nd = true; this._ch = false;
      this.trAlive = 0; this.stat = null;
      this.wb = null; this.wbOn = false; this.endTok = 0; this.runFrom = 0; this.runAsk = 1; this._desc = ''; this.nums = null; this.offKeys = [];
      this.curve = null; this.curveKind = null; this.curveH = 0; this.curveSpec = null; this.mark = null; this.linked = false; this.flat = false; this.kept = null; this.sheetMo = null; this.rateLine = null;
      this.segs = { '0': [], '-1': [], '1': [], '2': [] };
      this.addSeg = (q, x0, y0, x1, y1) => {
        this.segs[q].push(x0, y0, x1, y1);
        if (this.historyRecorder) this.historyRecorder.record(this.W.nPrim, q, x0, y0, x1, y1);
      };
    }
    on(ev, fn) { (this.subs[ev] = this.subs[ev] || new Set()).add(fn); return () => this.subs[ev].delete(fn); }
    emit(ev, a) { const s = this.subs[ev]; if (s) for (const f of Array.from(s)) f(a); }

    // ---------- DOM ----------
    // mount(el, opts): opts.toolbar (an existing workbench toolbar to fill), opts.footHost (where the legend and probe line go).
    mount(el, opts) {
      this.unmount();
      opts = this.opts = opts || {};
      const ux = BL.ui, self = this;
      const btn = (id, label, icon, title, fn) => ux.button({ id: id, label: label, icon: icon, kind: 'quiet', size: 'small', title: title, pressed: false, onClick: fn });
      this.lamp = h('span', { class: 'lamp', id: 'bench-lamp' }, h('i'), h('span', { text: 'Beam off' }));
      this.nOut = h('b', { id: 'bench-n', text: '0' }); this.rateOut = h('b', { id: 'bench-rate', text: '–' }); this.extra = h('span');
      this.btnRun = ux.button({ id: 'bench-run', label: 'Run', icon: 'play', kind: 'primary', title: 'Start or stop the beam: a full measurement', onClick: () => (this.running ? this.stop() : this.run()) });
      this.btnClear = ux.button({ id: 'bench-clear', label: 'Reset counts', icon: 'reset', title: 'Forget the histories so far and start counting again', onClick: () => this.clearTallies() });
      this.tg = {};
      const mk = (key, label, icon, title) => { const b = btn('bench-show-' + key, label, icon, title, () => { this.show[key] = !this.show[key]; this.dirty = true; this.lastDose = 0; this.needDraw = true; if (key === 'tracks') this.clearTracks(); this.syncToggles(); }); this.tg[key] = b; return b; };
      this.scaleSeg = ux.seg({ id: 'bench-scale', ariaLabel: 'Dose scale', size: 'small', items: [['log', 'Log', 'Logarithmic dose scale: three decades'], ['lin', 'Linear', 'Linear dose scale']], value: this.show.lin ? 'lin' : 'log',
        onChange: v => { this.show.lin = v === 'lin'; this.dirty = true; this.lastDose = 0; this.needDraw = true; } });
      // the frame ("workbench mode", when the page gives its toolbar): its lamp and status line carry the run state and the counts
      this.wb = opts.wb || null;
      if (!this.wb && opts.toolbar) { try { const now = ux.workbenchNow && ux.workbenchNow(); if (now && now.wb && now.wb.toolbar === opts.toolbar) this.wb = now.wb; } catch (e) { this.wb = null; } }
      const wbm = !!this.wb;
      this.touch = (() => { try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { return false; } })();
      this.nums = h('span', { class: 'bench-nums' }, h('span', null, 'Histories ', this.nOut), h('span', null, 'Rate ', this.rateOut), this.extra);
      const group = h('span', { class: 'bench-tb-group', role: 'group', 'aria-label': 'What the picture shows' }, mk('live', 'Live preview', 'beam', 'Fires a few histories by itself between runs. They are added to the result.'), mk('tracks', 'Tracks', 'scan', 'Particle tracks'), mk('dose', 'Dose', 'layers', 'Dose wash'), mk('iso', 'Isodose', 'target', 'Isodose lines at 90, 70, 50, 30 and 10% of the maximum'));
      const items = wbm ? [this.btnRun, this.btnClear, h('span', { class: 'vr' }), group, this.scaleSeg, h('span', { class: 'sep' })]
        : [this.btnRun, this.btnClear, h('span', { class: 'wb-status' }, this.lamp), this.nums, h('span', { class: 'sep' })];
      this.sk = null;
      this.canvas = this.stage = h('canvas', { class: 'bench-cv', id: 'bench-canvas', 'aria-label': 'The bench, a slice through the experiment' });
      this.probe = h('span', { class: 'probe', id: 'bench-probe', 'data-ask': '' });
      this.ask();
      this.legend = h('div', { class: 'bench-legend', id: 'bench-legend' });
      this.foot = h('div', { class: 'wb-stage-foot bench-foot', id: 'bench-foot' }, this.probe, this.legend);
      const box = h('div', { class: 'bench-box' }, this.canvas);
      this.tbOwn = !opts.toolbar;
      const toolbar = this.toolbar = opts.toolbar || h('div', { class: 'wb-toolbar', role: 'toolbar', 'aria-label': 'Bench tools' });
      // the margins follow the text size (the stage reads them at every measure, once it knows its size): the tick numbers on the left, the
      // names of the axes above and below, and on the right the colour key, where the height is what limits the picture and leaves room there
      // over a depth curve they are the margins of its plot, so one scale serves both
      const PAD = this.pad = { get l() { const p = self.plotPad(); return p ? p.l : 12 + ux.px(28); }, get t() { return ux.px(12) + 12; }, get b() { return ux.px(24) + 21; },
        get r() { const p = self.plotPad(); if (p) return p.r; const st = self.sk, W = self.W, key = ux.px(228) + 24; return st && W && st.w - PAD.l - (st.h - PAD.t - PAD.b) * W.nx / W.ny >= key ? key : 14; } };
      this.sk = ux.stage(this.canvas, { world: { x0: 0, x1: 16, y0: 0, y1: 10 }, pad: PAD, minH: 180, maxH: opts.toolbar ? 4000 : 760, zoom: true, pan: false, maxZoom: 10,
        height: cw => { const W = self.W; if (!W) return cw * 0.6; return self.layout(cw) || (cw - PAD.l - 14) * (W.ny / W.nx) + PAD.t + PAD.b; },
        describe: () => self._desc, onPointer: (kind, wp, ev) => self.pointer(kind, wp, ev), onKey: ev => self.key(ev), draw: (c, st) => self.paint(c, st) });
      const tools = this.sk.tools('bench');
      const png = ux.button({ id: 'bench-png', icon: 'download', kind: 'quiet', size: 'small', ariaLabel: 'Save the picture as a PNG file', title: 'Save the picture as a PNG file', onClick: () => this.savePng() });
      // its own toolbar has no frame to fold it, so it wraps: the run and the counts, the zoom tools as one group, then what the picture shows
      const all = items.concat(wbm ? [tools[0], tools[1], tools[2], png] : [h('span', { class: 'bench-tb-group' }, tools[0], tools[1], tools[2], png), group, this.scaleSeg]);
      this.parts = [];
      for (const n of all) toolbar.appendChild(n);
      this.tbItems = all;
      if (this.tbOwn) {
        this.root = h('div', { class: 'screen bench-screen' }, toolbar, box, this.foot); el.appendChild(this.root); this.parts = [this.root];
      } else {
        this.root = box; el.appendChild(box); (opts.footHost || el).appendChild(this.foot); this.parts = [box, this.foot];
        if (opts.under) this.mountCurve(el, box);
      }
      if (wbm && opts.counters !== false) this.wb.status(this.nums);
      // a phone's sheet has the status line read aloud at every change: the counts wait and are written once when it closes
      if (wbm && window.MutationObserver) { this.sheetMo = new MutationObserver(() => { if (!this.held()) this.writeCounts(); }); this.sheetMo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-sheet'] }); }
      if (ux.keys && ux.keys.describe) {
        this.offKeys.push(ux.keys.describe({ id: 'bench-cursor', keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], label: 'Move the cell cursor on the bench (with Shift, five cells)', where: 'Monte Carlo bench' }),
          ux.keys.describe({ id: 'bench-paint', keys: ['Enter', 'Delete', 'Escape'], label: 'Paint with the chosen tool, erase, or cancel a shape', where: 'Monte Carlo bench' }));
      }
      if (ux.benchInspection) this.releaseInspector = ux.benchInspection(this, this.foot.parentNode);
      // the page's read-outs hold the counts: the status line says how fast the run goes, and nothing at rest
      if (wbm && opts.under) { const line = this.wb.root.querySelector('.wb-statusline .txt'); if (line) { this.rateLine = h('span', { class: 'bench-nums bench-rate-now', id: 'bench-rate-now', hidden: true }); line.appendChild(this.rateLine); } }
      this.ctx = this.canvas.getContext('2d');
      this.canvas.addEventListener('contextmenu', ev => ev.preventDefault());
      this.canvas.addEventListener('blur', () => this.pointCurve(null));
      this.mounted = true;
      this.syncToggles();
      if (this.W) { this.makeLayers(); this.fitWorld(); }
      this.nameCanvas(); this.refreshDesc();
      this.syncTouch(); this.needDraw = true;
      this.rest = ux.loop((ts, o) => this.frame(ts, o), { host: this.canvas, busy: () => this.running });
      if (this.offMotion) this.offMotion();
      this.offMotion = BL.ui.onMotion ? BL.ui.onMotion(() => { this.needDraw = true; }) : null;
    }
    unmount() {
      if (this.offMotion) { this.offMotion(); this.offMotion = null; }
      this.stop();
      this.mounted = false;
      if (this.wb) {                                                    // a run ends quietly with the page
        this.endTok++;
        if (this.wbOn) { this.wbOn = false; try { this.wb.busy(false, { done: false, quiet: true }); } catch (e) { /* the page is going */ } }
        if (this.nums && this.nums.parentNode) this.nums.parentNode.removeChild(this.nums);
      }
      if (this.sheetMo) { this.sheetMo.disconnect(); this.sheetMo = null; }
      if (this.rateLine) { this.rateLine.remove(); this.rateLine = null; }
      if (this.curve) { this.curve.chart.destroy(); this.curve = null; }
      this.curveH = 0; this.curveSpec = null; this.mark = null; this.linked = false; this.kept = null;
      this.wb = null; this.nums = null;
      for (const f of this.offKeys.splice(0)) { try { f(); } catch (e) { /* already gone */ } }
      if (this.releaseInspector) { this.releaseInspector(); this.releaseInspector = null; }
      if (this.rest) { this.rest.off(); this.rest = null; }
      if (this.sk) { this.sk.destroy(); this.sk = null; }
      if (this.tbItems) for (const n of this.tbItems) if (n.parentNode) n.parentNode.removeChild(n);
      this.tbItems = null;
      if (this.parts) for (const p of this.parts) if (p.parentNode) p.parentNode.removeChild(p);
      this.parts = null; this.root = null; this.tcan = null; this.tctx = null; this.trSig = '';
    }
    // ---------- the curve under a flat picture ----------
    // the frame's place for it: a second chart, fed by the panel that owns the curve (giveCurve); nothing is moved
    mountCurve(el, box) {
      const room = h('div', { class: 'bench-room', 'aria-hidden': 'true' }), host = h('div', { id: 'bench-curve-chart' }), pane = h('div', { class: 'wb-pane bench-curve', id: 'bench-curve', hidden: true }, host);
      const name = h('span', { class: 'bench-curve-name', id: 'bench-curve-name' });
      el.appendChild(pane); el.appendChild(room); this.parts.push(pane, room);
      const chart = new BL.Chart(host, { screen: true, fill: true, minH: 120, maxH: 4000 });
      chart.top.insertBefore(name, chart.top.firstChild);
      // a cursor placed from the picture (chart.byCode) stays the picture's when new data come in: only the chart's own marks the picture
      chart.onCursor(r => { if (chart.byCode) return; this.linked = false; this.mark = r && isFinite(r.x) ? r.x : null; this.needDraw = true; });
      this.curve = { box, room, pane, host, name, chart, pic: 0, spare: 0 };
      // a depth curve and the picture have one scale, so the curve's own zoom (its buttons, its keys, a drag) zooms the picture and followView brings
      // the curve along. Any other curve zooms by itself.
      const own = BL.Chart.prototype, both = () => !!(this.sk && this.curveH && this.curveKind === 'depth' && chart.geo && chart.geo.ok);
      const tell = () => { this.sk.drawNow(); const z = chart.zoomX; chart.say(z ? 'Zoomed: depth from ' + fmt.sig(z[0], 4) + ' to ' + fmt.sig(z[1], 4) + ' cm' : 'Zoom reset: the whole x range is shown'); };
      chart.zoomBy = (f, px) => {
        if (!both()) { own.zoomBy.call(chart, f, px); return; }
        const g = chart.geo, st = this.sk; if (f > 1 && !st.zoomed()) return;
        st.zoomAt(1 / f, px === undefined || px === null ? g.L + g.pw / 2 : px, st.h / 2); tell();
      };
      chart.zoomTo = (a, b) => {
        if (!both()) { own.zoomTo.call(chart, a, b); return; }
        const g = chart.geo, st = this.sk, l = Math.max(g.L, Math.min(a, b)), r = Math.min(g.L + g.pw, Math.max(a, b)), k = Math.min(g.pw / Math.max(1, r - l), (st.opts.maxZoom || 12) / st.view.k);
        if (k > 1.001) { st.zoomAt(k, (l * k - g.L) / (k - 1), st.h / 2); tell(); }
        chart.draw();
      };
      chart.resetZoom = () => {
        if (!both()) { own.resetZoom.call(chart); return; }
        if (!this.sk.zoomed()) return;
        if (document.activeElement === chart.resetBtn) chart.zoomInBtn.focus();
        this.sk.fit(); tell();
      };
    }
    // The height of the picture where a curve stands under it, else 0. It reads the budget and the width only.
    layout(cw) {
      const C = this.curve; if (!C) return 0;
      const W = this.W, kind = this.curveKind, ux = BL.ui, ts = Math.max(1, ux.px(1));
      let got = { pic: 0, curve: 0, spare: 0 };
      if (kind && W) {
        const p = kind === 'depth' ? this.guessPad(cw) : { l: 12 + ux.px(28), r: 14 };
        got = stageRule.fit({ cw: cw, pad: { l: p.l, r: p.r, t: this.pad.t, b: this.pad.b }, ratio: W.ny / W.nx, room: C.room.offsetHeight, ts,
          full: document.documentElement.getAttribute('data-focus') === 'stage', phone: ux.tier && ux.tier() === 'compact' ? Math.ceil((this.manyLines() ? HEAD2 : HEAD) * ts) : 0, first: (window.innerHeight || 0) >= 812 });
      }
      const spare = kind === 'depth' ? got.spare : 0;      // the plot is as wide as the scene over it
      if (got.curve !== this.curveH || (got.curve && (got.pic !== C.pic || spare !== C.spare))) {
        const was = this.curveH; this.curveH = got.curve; C.pic = got.pic; C.spare = spare; C.host.style.marginRight = spare ? spare + 'px' : '';
        if (got.curve) { C.box.style.setProperty('--stage-h', got.pic + 'px'); C.pane.style.setProperty('--stage-h', got.curve + 'px'); C.pane.style.height = got.curve + 'px'; }
        else { C.box.style.removeProperty('--stage-h'); this.mark = null; }
        if (!!was !== !!got.curve) this.curveFlip(!!got.curve); else { this.drawCurve(); C.chart.soon(); }
      }
      return got.pic;
    }
    // the curve comes to the stage or leaves it: its panel shows its own chart or says where the curve is, and the focus stays on the curve
    curveFlip(on) {
      const C = this.curve, has = C.pane.contains(document.activeElement);
      C.pane.hidden = !on;
      if (on) this.drawCurve();
      this.emit('curve', { on: on, focus: has });
    }
    // more than one line in the key of the curve: on a phone the key then takes two rows
    manyLines() { const q = this.curveSpec && this.curveSpec.spec.series; return !!q && q.length > 1; }
    // does the stage show the curve of this instrument?
    stageCurve(kind) { return !!(this.curve && this.curveH && kind === this.curveKind); }
    // the panel hands over what its chart would show; the stage draws the same data
    giveCurve(kind, title, spec) { if (!this.curve || kind !== this.curveKind) return; this.curveSpec = { title, spec }; if (this.curveH) this.drawCurve(); }
    // the plot's margins, as the chart lays them out before it has data (left: the widest number; a narrow plot carries the unit there)
    guessPad(cw) {
      const px = BL.ui.px, ts = Math.max(1, px(1)), r = Math.round(16 * ts), least = Math.round(42 * ts), lean = cw - least - r < 420 * ts;
      let l = least;
      if (lean && this.sk) l = Math.max(l, Math.ceil(this.sk.textWidth('100%', { mono: true })) + Math.round(14 * ts));
      return { l, r, lean };
    }
    plotPad() {
      if (!this.curve || !this.curveH || this.curveKind !== 'depth') return null;
      const st = this.sk, C = this.curve, g = C.chart.geo, cw = (st && st.w) || C.box.clientWidth || 640;
      if (g && g.ok && C.chart.lastW === cw - C.spare) return { l: g.L, r: cw - g.L - g.pw };
      const p = this.guessPad(cw - C.spare); return { l: p.l, r: p.r + C.spare };
    }
    drawCurve() {
      const C = this.curve, S = this.curveSpec, W = this.W; if (!C || !S || !W) return;
      let spec = S.spec;
      if (this.curveKind === 'depth') {
        const x0 = this.scene.depth ? this.scene.depth.x0 : 0, lean = this.guessPad(C.host.clientWidth || 640).lean;
        spec = Object.assign({}, spec, { x: Object.assign({}, spec.x, { min: -x0, max: W.nx * W.h - x0 }), y: Object.assign({}, spec.y, lean ? { unit: '%' } : null) });
      }
      if (spec.diff && this.curveH < 340 * Math.max(1, BL.ui.px(1))) { spec = Object.assign({}, spec); delete spec.diff; }
      if (C.name.textContent !== S.title) C.name.textContent = S.title;
      C.pane.classList.toggle('has-key', this.manyLines());
      const old = C.chart.geo && C.chart.geo.L;
      C.chart.set(spec);
      if (C.chart.geo && C.chart.geo.L !== old) this.needDraw = true;
    }
    // zoomed in, the picture fills its margins too: the plot under it shows the depths that stand over it
    followView(st) {
      const C = this.curve; if (!C || !this.curveH || this.curveKind !== 'depth') return;
      const g = C.chart.geo, x0 = this.scene.depth ? this.scene.depth.x0 : 0, z = st.zoomed() && g && g.ok, a = z ? st.toWorld(g.L, 0)[0] - x0 : 0, b = z ? st.toWorld(g.L + g.pw, 0)[0] - x0 : 0;
      const now = C.chart.zoomX;
      if (z ? now && Math.abs(now[0] - a) < 1e-6 && Math.abs(now[1] - b) < 1e-6 : !now) return;
      C.chart.zoomX = z ? [a, b] : null; C.chart.zoomed(!!z); C.chart.sumStale = true; C.chart.draw();
      if (g && C.chart.geo && (C.chart.geo.L !== g.L || C.chart.geo.pw !== g.pw)) this.needDraw = true;      // its numbers took another width
    }
    // pointing at the picture moves the cursor of the curve (wp null: it goes). The chart says nothing for a cursor that is placed.
    pointCurve(wp) {
      const C = this.curve; if (!C) return;
      const W = this.W, k = this.curveKind; let x = NaN;
      if (wp && W && this.curveH && wp[0] >= 0 && wp[1] >= 0 && wp[0] < W.nx * W.h && wp[1] < W.ny * W.h) x = k === 'depth' && this.scene.depth ? wp[0] - this.scene.depth.x0 : k === 'profile' ? wp[1] : NaN;
      const g = C.chart.geo; if (!(g && g.ok && x >= Math.max(g.x0, k === 'depth' ? 0 : -Infinity) && x <= g.x1)) x = NaN;
      const on = isFinite(x); if (!on && !this.linked) return;
      if (on) { C.chart.cursorTo(x); C.chart.dropLayer(); this.mark = null; } else C.chart.clearCursor();
      this.linked = on;
    }
    // ---------- the counts in the status line ----------
    held() { return !!(this.wb && document.documentElement.hasAttribute('data-sheet') && BL.ui.tier && BL.ui.tier() === 'compact'); }
    writeCounts() {
      const W = this.W; if (!W || !this.nOut) return;
      const r = this.running ? BL.sim.rate() : 0, t = r > 0 ? fmt.count(r) + '/s' + (this.wb && BL.sim.cur && BL.sim.cur.threaded ? ' on ' + (BL.sim.threads + 1) + ' threads' : '') : '';
      this.nOut.textContent = fmt.int(W.nPrim); this.rateOut.textContent = t || '–';
      if (this.rateLine) {
        const phone = BL.ui.tier && BL.ui.tier() === 'compact';
        this.rateLine.textContent = !(r > 0) ? '' : fmt.count(r) + (phone ? ' histories/s' : ' histories per second' + (BL.sim.cur && BL.sim.cur.threaded ? ', ' + (BL.sim.threads + 1) + ' threads' : ''));
        this.rateLine.hidden = !(r > 0);
      }
    }
    syncToggles() {
      if (!this.tg) return;
      for (const k of Object.keys(this.tg)) this.tg[k].setPressed(!!this.show[k]);
      if (this.scaleSeg) this.scaleSeg.set(this.show.lin ? 'lin' : 'log');
    }
    syncTouch() { if (this.canvas) this.canvas.style.touchAction = this.scene && this.scene.edit === 'none' ? 'pan-x pan-y' : 'none'; }
    fitWorld() { const W = this.W; if (this.sk && W) { this.sk.setWorld({ x0: 0, x1: W.nx * W.h, y0: 0, y1: W.ny * W.h }); this.sk.fit(); } }
    makeLayers() {
      const W = this.W, nx = W.nx, ny = W.ny;
      const layer = (w, hh) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; };
      this.mcan = layer(nx, ny); this.mctx = this.mcan.getContext('2d'); this.mimg = this.mctx.createImageData(nx, ny);
      this.dcan = layer(nx, ny); this.dctx = this.dcan.getContext('2d'); this.dimg = this.dctx.createImageData(nx, ny);
      this.fcan = layer(nx, ny); this.fctx = this.fcan.getContext('2d'); this.fimg = this.fctx.createImageData(nx, ny);
      this.tcan = layer(2, 2); this.tctx = this.tcan.getContext('2d'); this.trSig = '';
      this.matDirty = this.fieldDirty = this.dirty = true; this.lastDose = 0; this.isoSegs = null; this.needDraw = true;
    }
    savePng() {
      if (!this.W || this.changed || this.drag) { BL.toast('Finish the edit before saving the transport figure.'); return; }
      this.renderDose();
      this.mark = null; this.sk.drawNow();
      const figure = document.createElement('canvas'), c = figure.getContext('2d');
      const dpr = this.sk.dpr, width = this.sk.w, height = this.sk.h, pad = 15, items = [];
      const add = (label, colour, line) => items.push({label, colour, line});
      for (const id of new Set(this.W.mat)) add(MATS[id].name, rgb(KEYS[id]), false);
      if (this.show.tracks) for (const q of Object.keys(QCOL)) add(BL.QNAME[q], QCOL[q], true);
      const font = '12px ' + BL.css('--font-b');
      c.font = font;
      let x = pad, y = height + 67;
      for (const item of items) {
        const size = 24 + c.measureText(item.label).width;
        if (x > pad && x + size > width - pad) { x = pad; y += 20; }
        item.x = x; item.y = y; x += size + 8;
      }
      figure.width = this.canvas.width; figure.height = Math.ceil((y + 17) * dpr);
      c.setTransform(dpr,0,0,dpr,0,0);
      c.fillStyle = BL.css('--screen'); c.fillRect(0,0,width,figure.height/dpr);
      c.drawImage(this.canvas,0,0,width,height);
      c.fillStyle = BL.css('--screen-ink'); c.font = '600 14px ' + BL.css('--font-b');
      c.fillText(this.scene.title,pad,height+19,width-2*pad);
      c.font = font; c.fillStyle = BL.css('--screen-dim');
      c.fillText(fmt.int(this.W.nPrim)+' histories · XY slice · '+fmt.sig(this.W.h,3)+' cm cells',pad,height+37,width-2*pad);
      c.fillText(this.show.dose ? 'Dose per primary · cellwise uncertainty unavailable' : 'Material and source geometry',pad,height+52,width-2*pad);
      for (const item of items) {
        c.fillStyle=item.colour; c.fillRect(item.x,item.y-(item.line?4:8),12,item.line?2:9);
        c.strokeStyle=BL.css('--screen-dim'); if (!item.line) c.strokeRect(item.x,item.y-8,12,9);
        c.fillStyle=BL.css('--screen-ink'); c.fillText(item.label,item.x+17,item.y);
      }
      const filename = 'bench-'+this.scene.id+'.png';
      figure.toBlob(blob => {
        if (blob) BL.save(filename,blob,'image/png');
        else BL.toast('The transport figure could not be saved.');
      },'image/png');
    }

    // ---------- scenes ----------
    load(scene) {
      this.stop();
      const g = scene.grid || [160, 100, 0.25], wo = scene.world || {};
      const W = this.W = B.createWorld(g[0], g[1], g[2], { kerma: !!wo.kerma, plane: !!wo.plane });
      this.scene = scene; this.N = g[0] * g[1]; this.kb = null;
      this.flat = !!(this.curve && stageRule.flat(g[1] / g[0])); if (this.foot) this.foot.classList.toggle('is-flat', this.flat);
      this.curveKind = stageRule.curveOf(scene.instruments); this.curveSpec = null; this.mark = null; this.kept = null; this.ask();
      if (this.curve) { const ch = this.curve.chart; this.linked = false; ch.zoomX = null; ch.zoomed(false); ch.hidden.clear(); if (ch.spec) ch.clearCursor(); } this.kbShape = false;
      this.fillId = ID[scene.fill || 'air'];
      W.mat.fill(this.fillId);
      applyOps(W, scene.ops);
      this.edit = new Uint8Array(this.N);
      if (scene.level) this.edit = BL.G.setup(W, scene.level);          // a challenge level places its own fixed parts and regions
      else if (scene.edit === 'all' || scene.edit === undefined) this.edit.fill(1);
      else if (Array.isArray(scene.edit)) for (const z of scene.edit) eachRect(W, z[0], z[1], z[2], z[3], i => { this.edit[i] = 1; });
      this.fixedReg = W.reg.slice();
      this.baseMat = W.mat.slice(); this.baseBz = W.bz.slice();
      for (const k of ['mirrorY', 'ecut', 'thMax', 'fluReg', 'cspecMax', 'cspecU', 'colW']) if (wo[k] !== undefined) W[k] = wo[k];
      this.undo.length = 0; this.redo.length = 0; this.stat = null;
      this.setSource(Object.assign({ q: 0, E: 6, geom: 'parallel', y: g[1] * g[2] / 2, width: 2 }, scene.source || {}), true);
      Object.assign(this.show, { tracks: true, dose: true, field: true, iso: false, lin: false }, scene.show || {});
      if (BL.ui.reduced()) this.show.live = false;
      if (this.mounted) { this.makeLayers(); this.fitWorld(); this.syncToggles(); this.syncTouch(); this.nameCanvas(); }
      this.worldChanged(true);
      this.refreshDesc();
      this.emit('scene', scene);
    }
    setSource(src, quiet) {
      this.src = src; if (this.flat) this.matDirty = true;
      this.beams = this.scene && this.scene.beams ? this.scene.beams : makeBeams(src);
      const W = this.W, wo = (this.scene && this.scene.world) || {};
      if (W) {
        const b = this.beams[0];
        W.pt = src.geom === 'point' && wo.pt !== false ? { x: b.pt.x, y: b.pt.y, ref: src.ssd + (wo.ptRef || 0) } : (src.geom === 'iso' && wo.pt ? { x: b.x, y: b.y, ref: 10 } : null);
        const e = BL.sourceEnergy(src);
        W.specMax = (e.max + (src.q === 1 ? 2 * B.ME : 0)) * 1.02;
        if (wo.cspecMax === undefined) W.cspecMax = e.max * 1.02;
      }
      this.needDraw = true;
      if (!quiet) {
        const restart = this.running;
        this.stop();
        this.clearTallies();
        this.emit('source', src);
        if (restart) this.run();
      }
    }
    prepareRegions() {
      const W = this.W, mat = W.mat, reg = W.reg, fx = this.fixedReg, auto = !this.scene || this.scene.autoRegions !== false;
      if (this.scene && this.scene.level) { BL.G.prepare(W, this.scene.level, this.edit); W.fanoCum = null; return; }
      for (let i = 0; i < this.N; i++) {
        if (fx[i]) { reg[i] = fx[i]; continue; }
        const m = mat[i];
        reg[i] = auto ? (m === B.DET ? 1 : m === B.XTAL ? 2 : m === B.COL ? 3 : 0) : 0;
      }
      W.fanoCum = null;
    }
    worldChanged(first) {
      this.stop();
      this.changed = false;
      this.prepareRegions();
      B.resetTallies(this.W); this.clearTracks(); this.stat = null;
      this.matDirty = this.fieldDirty = this.dirty = true; this.lastDose = 0; this.outlines = null; this.needDraw = true;
      if (this.kept) this.probeText(this.kept);
      if (!first) this.emit('edit');
      this.emit('update');
    }
    resetScene() { if (!this.scene) return; this.stop(); this.pushUndo(); this.W.mat.set(this.baseMat); this.W.bz.set(this.baseBz); this.worldChanged(); }

    // ---------- running ----------
    run(target) {
      if (this.running || !this.W) return;
      if (this.changed) this.worldChanged();
      const goal = this.W.nPrim + (target || (this.scene && this.scene.target) || 500000);
      this.running = true; this.runFrom = this.W.nPrim; this.runAsk = Math.max(1, goal - this.W.nPrim);
      BL.sim.start({ W: this.W, beams: this.beams, target: goal, trace: this.show.tracks ? this.addSeg : null,
        onDone: () => { this.running = false; this.syncRun('done'); this.dirty = true; this.lastDose = 0; this.emit('done'); } });
      this.syncRun(); this.emit('state');
    }
    stop() { if (!this.running) return; BL.sim.stop(); this.running = false; this.syncRun('stop'); this.emit('state'); }
    clearTallies() { const was = this.running; this.stop(); B.resetTallies(this.W); if (this.kept) this.probeText(this.kept); this.emit('resetCounts'); this.clearTracks(); this.stat = null; this.dirty = true; this.lastDose = 0; this.needDraw = true; this.emit('update'); if (was) this.run(); }
    // The run state on the frame: it starts at once and ends one microtask later, so a page that starts the next run from its done
    // handler (or an edit that stops and restarts one) shows one long run and not a flicker of Done and Running.
    syncBusy(how) {
      const wb = this.wb;
      if (!wb) return;
      if (this.running) {
        this.endTok++;
        if (this.wbOn) wb.busy(true, { value: 0, max: this.runAsk });
        else { this.wbOn = true; wb.busy(true, { label: 'Run', stop: true, lamp: 'Beam on', value: 0, max: this.runAsk }); }
      } else if (this.wbOn) {
        const tok = ++this.endTok;
        Promise.resolve().then(() => {
          if (tok !== this.endTok || this.running || !this.wb || !this.wbOn) return;
          this.wbOn = false;
          this.wb.busy(false, how === 'done' ? { say: this.doneSentence() } : { done: false, quiet: true });      // the bench says itself how far a stopped run came
        });
      }
    }
    // What a finished run says, once and through the frame: the page's own sentence (opts.doneText), else a plain one. A page on a
    // frame gives its sentence here and announces no finish itself; with none given, the frame would read out its tiles.
    doneSentence() {
      const o = this.opts || {}, W = this.W; let t = '';
      if (typeof o.doneText === 'function') { try { t = String(o.doneText() || ''); } catch (e) { console.error(e); } }
      return t || 'Run finished: ' + fmt.int(W ? W.nPrim : 0) + ' histories.';
    }
    nameCanvas() {
      if (!this.canvas || !this.scene) return;
      this.canvas.setAttribute('aria-label', 'The bench, ' + (this.scene.title || 'experiment') + '. ' + (this.scene.edit === 'none' ? '' : 'Arrow keys move a cell cursor, Enter paints with the chosen tool, Delete erases, Escape cancels a shape. ') + 'Plus and minus zoom.');
    }
    refreshDesc() {
      const W = this.W;
      this._desc = W ? fmt.int(W.nPrim) + ' histories. ' + (this.show.dose && this.doseMax > 0 ? 'Dose on a ' + (this.show.lin ? 'linear' : 'logarithmic') + ' scale' : 'Materials') + (this.show.tracks ? ', with tracks' : '') + '.' : '';
      if (this.sk && this.sk.say) this.sk.say();
    }
    syncRun(how) {
      this.syncBusy(how);
      if (!this.root) return;
      this.lamp.className = 'lamp' + (this.running ? ' on' : '');
      this.lamp.lastChild.textContent = this.running ? 'Beam on' : 'Beam off';
      this.btnRun.setLabel(this.running ? 'Stop' : 'Run', this.running ? 'stop' : 'play');
      if (!this.running && !this.held()) this.writeCounts();
      if (this.running && this.rest) this.rest.wake(); else this.needDraw = true;   // a run draws at its end only when the picture is not being watched
    }

    // One frame of the loop: o.draw false is the computation alone; o.fresh asks for the picture to be redrawn.
    frame(ts, o) { if (o && o.fresh) this._nd = true; this.tick(ts, o); }
    tick(ts, o) {
      const draw = !o || o.draw !== false;
      const W = this.W;
      if (!W || !this.root || !this.sk) return;
      let moved = false;
      if (draw) this.fadeTracks();
      if (this.changed && !this.drag) this.worldChanged(); else if (this.changed) { this.matDirty = this.fieldDirty = true; moved = true; }
      if (this.running) { BL.sim.frame(); this.dirty = true; moved = true; }
      else if (draw && this.show.live && !this.changed && this.beams.length && !document.hidden && !(BL.ui.motionPaused && BL.ui.motionPaused()) && !(this.rest && this.rest.quiet())) {       // the live trickle starts by itself, so it stands still when motion is paused
        W.trace = this.show.tracks ? this.addSeg : null;
        const t0 = performance.now();
        let n = 0;
        do { B.run(W, this.beams, 2); n += 2; } while (n < 24 && performance.now() - t0 < 4);
        W.trace = null; this.dirty = true; moved = true;
      }
      if (draw) { if (this.drawSegs()) moved = true; } else for (const q in this.segs) this.segs[q].length = 0;   // nothing is drawn, so no tracks are kept
      if (this.dirty && ts - this.lastDose > 220) {
        this.renderDose(); this.lastDose = ts; this.dirty = false; moved = true;
        if (!this.held()) this.writeCounts();
        this.refreshDesc();
        if (this.wb && this.running) this.wb.busy(true, { value: W.nPrim - this.runFrom, max: this.runAsk });
        this.statTick();
        this.emit('update');
      }
      // A modal replay fully covers the stage. Keep every tally and layer current,
      // and composite the bench again when the viewer closes.
      if (draw && !this.replayOpen && (moved || this._nd || this.trAlive > 0)) { this._nd = false; this.sk.drawNow(); }
    }

    // ---------- pictures ----------
    renderMat() {
      const mat = this.W.mat, d = this.mimg.data, seen = {};
      for (let i = 0; i < this.N; i++) { const m = mat[i], c = COLOR[KEYS[m]]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; seen[m] = 1; }
      this.mctx.putImageData(this.mimg, 0, 0);
      this.matDirty = false;
      this.renderLegend(seen);
    }
    renderLegend(seen) {
      if (!this.legend) return;
      BL.clear(this.legend);
      const pk = Object.keys(seen).map(Number).sort((a, b) => a - b);
      for (const m of pk) { const i = h('i'); i.style.background = rgb(KEYS[m]); this.legend.appendChild(h('span', null, i, MATS[m].name)); }
      if (pk.length) this.legend.appendChild(h('span', { class: 'gap', 'aria-hidden': 'true' }));
      // a flat scene has little room under it: it names the particles its source can make
      const E = this.src ? BL.sourceEnergy(this.src).max : 0, made = q => !this.flat || q === '0' || q === '-1' || (q === '2' ? this.src.q === 2 : E > 2 * B.ME || this.src.q === 1);
      for (const q of ['0', '-1', '1', '2']) if (made(q)) { const i = h('i', { class: 'ln' }); i.style.background = QCOL[q]; this.legend.appendChild(h('span', { title: 'Track colour' }, i, BL.QNAME[q])); }
    }
    // outlines in cell units: the stage scales them
    outline(test) {
      const p = new Path2D(), nx = this.W.nx, ny = this.W.ny;
      for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
        const i = iy * nx + ix;
        if (!test(i)) continue;
        const x = ix, y = iy;
        if (iy === 0 || !test(i - nx)) { p.moveTo(x, y); p.lineTo(x + 1, y); }
        if (iy === ny - 1 || !test(i + nx)) { p.moveTo(x, y + 1); p.lineTo(x + 1, y + 1); }
        if (ix === 0 || !test(i - 1)) { p.moveTo(x, y); p.lineTo(x, y + 1); }
        if (ix === nx - 1 || !test(i + 1)) { p.moveTo(x + 1, y); p.lineTo(x + 1, y + 1); }
      }
      return p;
    }
    regionOutlines() {
      const W = this.W, reg = W.reg, nx = W.nx, out = [], seen = {};
      for (let i = 0; i < this.N; i++) { const r = reg[i]; if (!r) continue; const s = seen[r] || (seen[r] = { x0: Infinity, y0: Infinity, x1: 0 }); const ix = i % nx, iy = (i / nx) | 0; if (iy < s.y0 || (iy === s.y0 && ix < s.x0)) { s.y0 = iy; s.x0 = ix; } if (ix > s.x1) s.x1 = ix; }
      const names = {};
      for (const R of (this.scene && this.scene.regions) || []) names[R.id] = R;
      for (const r of Object.keys(seen)) {
        const id = +r, R = names[id];
        if (R && R.hidden) continue;
        out.push({ id: id, path: this.outline(i => reg[i] === id), name: R ? R.name : (id === 1 ? 'detector' : id === 2 ? 'crystal' : id === 3 ? 'collector' : ''), at: seen[r], color: REGCOL[(id - 1) % REGCOL.length] });
      }
      return out;
    }
    renderField() {
      const W = this.W, bz = W.bz, nx = W.nx, ny = W.ny, d = this.fimg.data, per = Math.max(1, Math.round(1 / W.h)), syms = [];
      for (let i = 0; i < this.N; i++) {
        const b = bz[i];
        if (!b) { d[i * 4 + 3] = 0; continue; }
        const a = Math.min(0.36, 0.08 + 0.09 * Math.abs(b));
        if (b > 0) { d[i * 4] = 122; d[i * 4 + 1] = 140; d[i * 4 + 2] = 255; } else { d[i * 4] = 255; d[i * 4 + 1] = 150; d[i * 4 + 2] = 84; }
        d[i * 4 + 3] = Math.round(255 * a);
      }
      this.fctx.putImageData(this.fimg, 0, 0);
      for (let iy = per >> 1; iy < ny; iy += per) for (let ix = per >> 1; ix < nx; ix += per) { const b = bz[iy * nx + ix]; if (b) syms.push([ix, iy, b]); }
      this.fieldSyms = syms; this.fieldDirty = false;
    }
    renderDose() {
      const W = this.W, mat = W.mat, e = W.edep, d = this.dimg.data, N = this.N, lin = this.show.lin, lut = BL.ui.colormap('dose').lut;
      const val = this.doseVal || (this.doseVal = new Float32Array(N));
      if (val.length !== N) this.doseVal = new Float32Array(N);
      const v = this.doseVal;
      let vmax = 0, vall = 0;
      for (let i = 0; i < N; i++) {
        const rho = MATS[mat[i]].rho, x = rho && e[i] ? e[i] / rho : 0;
        v[i] = x;
        if (x > vall) vall = x;
        if (rho > 0.05 && x > vmax) vmax = x;
      }
      if (!vmax) vmax = vall;
      this.doseMax = vmax;
      for (let i = 0; i < N; i++) {
        let t = 0;
        if (v[i] > 0 && vmax > 0) { t = lin ? v[i] / vmax : 1 + Math.log10(v[i] / vmax) / LOGSPAN; if (t > 1) t = 1; if (t < 0) t = 0; }
        const k = Math.round(t * 255) * 3, gas = MATS[mat[i]].rho < 0.05 ? 0.3 : 1;
        d[i * 4] = lut[k]; d[i * 4 + 1] = lut[k + 1]; d[i * 4 + 2] = lut[k + 2]; d[i * 4 + 3] = Math.round(215 * gas * Math.pow(t, lin ? 0.8 : 1.1));
      }
      this.dctx.putImageData(this.dimg, 0, 0);
      this.isoSegs = this.show.iso ? this.isolines(ISO) : null;
    }
    // Peak dose in pGy per source particle (the 100% of the colour bar).
    peakDose() { const W = this.W; return this.doseMax > 0 && W.nPrim > 0 ? this.doseMax / (W.h * W.h) * PGY / W.nPrim : NaN; }
    // Lines of equal dose, as shares of the maximum, from a lightly smoothed map (marching squares).
    isolines(levels) {
      const W = this.W, nx = W.nx, ny = W.ny, v = this.doseVal, mat = W.mat, max = this.doseMax;
      if (!(max > 0) || W.nPrim < 2000) return null;
      const s = new Float32Array(nx * ny);
      for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
        let a = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const x = ix + dx, y = iy + dy;
          if (x < 0 || y < 0 || x >= nx || y >= ny) continue;
          const j = y * nx + x; if (MATS[mat[j]].rho < 0.05) continue;
          a += v[j]; n++;
        }
        s[iy * nx + ix] = n ? a / n / max : 0;
      }
      const out = [];
      for (const L of levels) {
        const segs = [];
        for (let iy = 0; iy < ny - 1; iy++) for (let ix = 0; ix < nx - 1; ix++) {
          const a = s[iy * nx + ix], b = s[iy * nx + ix + 1], c = s[(iy + 1) * nx + ix + 1], d = s[(iy + 1) * nx + ix];
          const k = (a > L ? 1 : 0) | (b > L ? 2 : 0) | (c > L ? 4 : 0) | (d > L ? 8 : 0);
          if (k === 0 || k === 15) continue;
          const t = (p, q) => (L - p) / (q - p);
          const top = [ix + 0.5 + t(a, b), iy + 0.5], right = [ix + 1.5, iy + 0.5 + t(b, c)], bot = [ix + 0.5 + t(d, c), iy + 1.5], left = [ix + 0.5, iy + 0.5 + t(a, d)];
          const add = (p, q) => segs.push(p[0], p[1], q[0], q[1]);
          if (k === 1 || k === 14) add(left, top); else if (k === 2 || k === 13) add(top, right); else if (k === 4 || k === 11) add(right, bot);
          else if (k === 8 || k === 7) add(bot, left); else if (k === 3 || k === 12) add(left, right); else if (k === 6 || k === 9) add(top, bot);
          else if (k === 5) { add(left, top); add(right, bot); } else if (k === 10) { add(top, right); add(bot, left); }
        }
        let lab = null;                                           // where to write the level: the top of the line, so nested lines get different heights
        for (let i = 0; i < segs.length; i += 2) if (!lab || segs[i + 1] < lab[1]) lab = [segs[i], segs[i + 1]];
        out.push({ level: L, segs: segs, lab: lab });
      }
      return out;
    }
    fadeTracks() {
      if (!this.tctx || !this.trAlive) return;
      const t = this.tctx;
      this.trAlive--;
      if (!this.trAlive) { t.clearRect(0, 0, this.tcan.width, this.tcan.height); return; }
      t.globalCompositeOperation = 'destination-out'; t.fillStyle = 'rgba(0,0,0,0.055)'; t.fillRect(0, 0, this.tcan.width, this.tcan.height); t.globalCompositeOperation = 'source-over';
    }
    // The track layer has the canvas's own pixels, so lines stay sharp; it is cleared when the view moves.
    syncTracks() {
      const st = this.sk, cv = st.canvas;
      if (!this.tcan) return false;
      const p0 = st.toScreen(0, 0), s = st.len(1), sig = cv.width + 'x' + cv.height + '|' + p0[0].toFixed(1) + '|' + p0[1].toFixed(1) + '|' + s.toFixed(3);
      if (sig !== this.trSig) { this.trSig = sig; this.tcan.width = cv.width; this.tcan.height = cv.height; this.trAlive = 0; this.tk = { ox: p0[0] * st.dpr, oy: p0[1] * st.dpr, s: s * st.dpr, d: st.dpr }; }
      return true;
    }
    drawSegs() {
      if (!this.tctx || !this.sk) return false;
      let any = false;
      for (const q in this.segs) if (this.segs[q].length) { any = true; break; }
      if (!any) return false;
      if (!this.show.tracks) { for (const q in this.segs) this.segs[q].length = 0; return false; }
      this.syncTracks();
      const t = this.tctx, K = this.tk, drew = [];
      t.lineCap = 'round';
      for (const q in this.segs) {
        const a = this.segs[q];
        if (!a.length) continue;
        t.strokeStyle = TRACK[q][0]; t.lineWidth = TRACK[q][1] * K.d;
        t.beginPath();
        const n = Math.min(a.length, 60000);
        for (let i = 0; i < n; i += 4) { t.moveTo(K.ox + a[i] * K.s, K.oy + a[i + 1] * K.s); t.lineTo(K.ox + a[i + 2] * K.s, K.oy + a[i + 3] * K.s); }
        t.stroke();
        a.length = 0; drew.push(q);
      }
      this.trAlive = 200;
      return true;
    }
    clearTracks() { if (this.tctx && this.tcan) this.tctx.clearRect(0, 0, this.tcan.width, this.tcan.height); this.trAlive = 0; for (const q in this.segs) this.segs[q].length = 0; this.needDraw = true; }
    drawSource(c, st, b) {
      const PX = st.len(1), col = QCOL[b.q];
      if (b.fano) return;
      const P = (x, y) => st.toScreen(x, y);
      c.save();
      c.fillStyle = col; c.strokeStyle = col; c.lineWidth = 1.5;
      const top = P(0, 0)[1], high = this.W.ny * this.W.h * PX, tip = Math.min(6, Math.max(2.5, high / 2 - 1));     // a thin scene has a smaller arrow
      if (high < 56 && !st.zoomed()) { c.beginPath(); c.rect(0, top, st.w, high); c.clip(); }
      if (b.pt) {
        const half = (b.width || 0) * PX / 2, o = P(b.x, b.y), L = (b.x - b.pt.x) * PX, sy = P(0, b.pt.y)[1], end = st.toScreen(this.W.nx * this.W.h, 0)[0];
        if (!st.zoomed()) { c.beginPath(); c.rect(0, top, st.w, high); c.clip(); }      // the edges of the field end where the scene ends
        c.globalAlpha = 0.6; c.setLineDash([5, 4]); c.beginPath();
        for (const s of [-1, 1]) { const ye = o[1] + s * half, slope = (ye - sy) / L; c.moveTo(o[0], ye); c.lineTo(end, ye + slope * (end - o[0])); }
        c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
        c.fillRect(o[0] - 1, o[1] - half, 3, 2 * half);
      } else {
        const o = P(b.x, b.y);
        c.translate(o[0], o[1]);
        if (b.iso) {
          c.beginPath(); c.arc(0, 0, 3.5, 0, 6.2832); c.fill();
          c.beginPath(); for (let a = 0; a < 8; a++) { const cs = Math.cos(a * 0.7854), sn = Math.sin(a * 0.7854); c.moveTo(6 * cs, 6 * sn); c.lineTo(10 * cs, 10 * sn); } c.stroke();
        } else {
          c.rotate(b.angle || 0);
          const w = Math.max(3, (b.width || 0) * PX);
          c.fillRect(-3, -w / 2, 4, w);
          c.beginPath(); c.moveTo(4, -tip); c.lineTo(4 + tip * 10 / 6, 0); c.lineTo(4, tip); c.closePath(); c.fill();
        }
      }
      c.restore();
    }
    // The colour key stands clear of the picture: beside it where there is room (its title, the bar with its ticks and what 100% is), else in
    // one row above it with as much of that as fits. Zoomed in, the picture fills the margins as well, and the key takes a solid box in its
    // top right corner. It is planned before the picture's labels, which keep clear of it, and drawn after them. left and base: where the row
    // may start and the line it stands on. Returns { x, y, w, h, place, draw() }, or null when no dose is shown.
    keyPlan(c, st, p0, p1, left, base) {
      if (!this.show.dose || !(this.doseMax > 0) || !(this.W.nPrim > 0)) return null;
      const px = BL.ui.px, lin = this.show.lin, mono = { size: 12, mono: true, halo: false, color: BL.css('--screen-dim') }, fs = px(12), BAR = 9;
      const tw = t => st.textWidth(t, mono), say = (t, x, y, o) => st.text(t, x, y, Object.assign({}, mono, o));
      const ticks = (lin ? [0, 0.25, 0.5, 0.75, 1] : [0.001, 0.01, 0.1, 1]).map(v => ({ f: lin ? v : 1 + Math.log10(v) / LOGSPAN, t: fmt.sig(v * 100, 3) })).filter(k => k.f > -1e-9 && k.f < 1 + 1e-9);
      const title = 'Dose, % of maximum' + (lin ? ', linear' : ', log'), note = '100% = ' + fmt.sig(this.peakDose(), 3) + ' pGy per particle';
      // the bar runs from the first tick to the last, so its ends are the numbers beside them (the map itself starts a little below 0.1%)
      const f0 = ticks[0].f, pos = k => (k.f - f0) / (1 - f0);
      const bar = (x, y, w) => {
        c.save(); c.beginPath(); c.rect(x, y, w, BAR); c.clip();
        st.colorBar(BL.ui.colormap('dose'), { x: x - w * f0 / (1 - f0), y: y, w: w / (1 - f0), h: BAR, vertical: false, min: 0, max: 1, ticks: [] });
        c.strokeStyle = BL.css('--screen'); c.lineWidth = 1; c.beginPath();
        for (const k of ticks.slice(1, -1)) { const X = Math.round(x + pos(k) * w) + 0.5; c.moveTo(X, y); c.lineTo(X, y + BAR); }
        c.stroke(); c.restore();
      };
      // the two forms: { w, h, draw(x, y) }
      const e0 = tw(ticks[0].t) / 2, e1 = tw(ticks[ticks.length - 1].t) / 2, fw = Math.max(tw(title), tw(note), px(150) + e0 + e1);
      const full = { w: fw, h: 3 * fs + BAR + 12, draw: (x, y) => {
        const bw = fw - e0 - e1, by = y + fs + 6;
        say(title, x, y, { baseline: 'top' }); bar(x + e0, by, bw);
        for (const k of ticks) say(k.t, x + e0 + pos(k) * bw, by + BAR + 3, { align: 'center', baseline: 'top' });
        say(note, x, by + BAR + 6 + fs, { baseline: 'top' });
      } };
      const row = room => {
        const gap = px(6), lo = ticks[0].t;
        for (const v of [[title, note, 110], [title, '100%', 90], ['Dose', '100%', 30]]) {
          const rest = tw(v[0]) + 2 * gap + tw(lo) + 2 * gap + tw(v[1]), bw = Math.min(px(190), room - rest);
          if (bw < px(v[2])) continue;
          return { w: rest + bw, h: fs, draw: (x, y) => {
            const m = y + fs / 2, x1 = x + tw(v[0]) + 2 * gap, x2 = x1 + tw(lo) + gap;
            say(v[0], x, m, { baseline: 'middle' }); say(lo, x1, m, { baseline: 'middle' }); bar(x2, m - BAR / 2, bw); say(v[1], x2 + bw + gap, m, { baseline: 'middle' });
          } };
        }
        return null;
      };
      const right = Math.min(p1[0], st.w);
      if (st.zoomed()) {
        const pad = px(8), room = right - Math.max(p0[0], 0) - 12 - 2 * pad, k = room >= px(420) ? full : row(room);
        if (!k) return null;
        const w = k.w + 2 * pad, hh = k.h + 2 * pad, x = right - 6 - w, y = Math.max(p0[1], 0) + 6;
        return { x: x, y: y, w: w, h: hh, place: 'over', draw: () => {
          c.save(); c.fillStyle = BL.css('--screen-2'); c.fillRect(x, y, w, hh); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, hh - 1); c.restore();
          k.draw(x + pad, y + pad);
        } };
      }
      if (st.w - p1[0] >= full.w + 18) return { x: p1[0] + 12, y: Math.max(p0[1], 0), w: full.w, h: full.h, place: 'beside', draw: () => full.draw(p1[0] + 12, Math.max(p0[1], 0)) };
      const k = row(right - Math.max(p0[0], left));
      return k ? { x: right - k.w, y: base - fs, w: k.w, h: k.h, place: 'above', draw: () => k.draw(right - k.w, base - fs) } : null;
    }
    paint(c, st) {
      const W = this.W;
      if (!W) return;
      const sc = this.scene || {}, T = n => BL.css(n);
      if (this.matDirty) this.renderMat();
      if (this.fieldDirty) this.renderField();
      const hh = W.h, p0 = st.toScreen(0, 0), p1 = st.toScreen(W.nx * hh, W.ny * hh), cell = st.len(hh), rw = p1[0] - p0[0], rh = p1[1] - p0[1], PX = st.len(1);
      c.save(); c.beginPath(); c.rect(p0[0], p0[1], rw, rh); c.clip();
      c.imageSmoothingEnabled = false; c.drawImage(this.mcan, p0[0], p0[1], rw, rh);
      st.grid({ step: 1, alpha: 0.5 });
      if (this.show.dose) { c.imageSmoothingEnabled = true; c.drawImage(this.dcan, p0[0], p0[1], rw, rh); }
      if (this.show.field) {
        c.imageSmoothingEnabled = false; c.drawImage(this.fcan, p0[0], p0[1], rw, rh);
        let glyphs = false;
        if (BL.visualField && BL.visualField.version === 1) {
          // One glyph style for the bench and the replay (BL.visualField), through the stage's own mapping. A fault in it
          // must not stop the bench: the old glyphs are drawn instead and the clip stays balanced.
          c.save();
          try {
            BL.visualField.draw(c, W, { width: st.w, height: st.h, scale: PX, ox: p0[0], oy: p0[1], x: v => st.toScreen(v, 0)[0], y: v => st.toScreen(0, v)[1] });
            glyphs = true;
          } catch (e) { glyphs = false; } finally { c.restore(); }
        }
        if (!glyphs && this.fieldSyms && this.fieldSyms.length) {
          c.lineWidth = 1.2;
          for (const s of this.fieldSyms) {
            const x = p0[0] + s[0] * cell, y = p0[1] + s[1] * cell, b = s[2];
            c.strokeStyle = c.fillStyle = b > 0 ? 'rgba(176,188,255,0.85)' : 'rgba(255,190,148,0.9)';
            c.beginPath(); c.arc(x, y, 4.6, 0, 6.2832); c.stroke();
            if (b > 0) { c.beginPath(); c.moveTo(x - 2.8, y - 2.8); c.lineTo(x + 2.8, y + 2.8); c.moveTo(x + 2.8, y - 2.8); c.lineTo(x - 2.8, y + 2.8); c.stroke(); }
            else { c.beginPath(); c.arc(x, y, 1.5, 0, 6.2832); c.fill(); }
          }
        }
      }
      if (this.show.tracks && this.tcan && this.syncTracks()) { c.globalCompositeOperation = 'lighter'; c.drawImage(this.tcan, 0, 0, st.w, st.h); c.globalCompositeOperation = 'source-over'; }
      c.imageSmoothingEnabled = true;
      // isodose lines, at 90, 70, 50, 30 and 10% of the maximum
      if (this.isoSegs && this.show.iso) {
        c.save(); c.translate(p0[0], p0[1]); c.scale(cell, cell); c.lineJoin = 'round'; c.lineCap = 'round';
        for (const L of this.isoSegs) {
          const a = L.segs; c.beginPath();
          for (let i = 0; i < a.length; i += 4) { c.moveTo(a[i], a[i + 1]); c.lineTo(a[i + 2], a[i + 3]); }
          c.strokeStyle = 'rgba(8,12,19,0.65)'; c.lineWidth = 4 / cell; c.stroke();
          c.strokeStyle = BL.ui.isoColor(L.level * 100); c.lineWidth = 1.5 / cell; c.stroke();
        }
        c.restore();
      }
      // where building is allowed, when it is only part of the bench
      if (Array.isArray(sc.edit)) {
        c.setLineDash([6, 5]); c.strokeStyle = 'rgba(223,231,243,0.45)'; c.lineWidth = 1.2;
        sc.edit.forEach((z, j) => { const a = st.toScreen(z[0], z[2]), b = st.toScreen(z[1], z[3]); c.strokeRect(a[0] + 0.5, a[1] + 0.5, b[0] - a[0] - 1, b[1] - a[1] - 1); });
        c.setLineDash([]);
      }
      // what is measured: regions outlined in their own colour
      if (!this.outlines) this.outlines = this.regionOutlines();
      for (const R of this.outlines) {
        c.save(); c.translate(p0[0], p0[1]); c.scale(cell, cell); c.lineWidth = 1.6 / cell; c.strokeStyle = R.color; c.stroke(R.path); c.restore();
      }
      const dp = sc.depth, pf = this.profileSpec();
      if (dp && this.show.guides !== false) {
        const a = st.toScreen(dp.x0, dp.y0), b = st.toScreen(W.nx * hh, dp.y1);
        c.setLineDash([2, 4]); c.strokeStyle = 'rgba(98,210,232,0.6)'; c.lineWidth = 1; c.strokeRect(a[0] + 0.5, a[1] + 0.5, b[0] - a[0] - 1, b[1] - a[1] - 1);
        if (pf) { const q0 = st.toScreen(pf.x, 0), q1 = st.toScreen(pf.x, W.ny * hh); c.strokeStyle = 'rgba(242,183,89,0.65)'; c.beginPath(); c.moveTo(q0[0], q0[1]); c.lineTo(q1[0], q1[1]); c.stroke(); }
        c.setLineDash([]);
      }
      c.restore();
      c.strokeStyle = T('--screen-line') || '#243046'; c.lineWidth = 1; c.strokeRect(p0[0] + 0.5, p0[1] + 0.5, rw - 1, rh - 1);
      if (this.mark !== null && this.curveH) {                                             // the place the cursor of the curve stands on
        const across = this.curveKind === 'profile', m = across ? st.toScreen(0, this.mark)[1] : this.curveKind === 'depth' && dp ? st.toScreen(this.mark + dp.x0, 0)[0] : NaN;
        if (across ? m >= p0[1] && m <= p1[1] : m >= p0[0] && m <= p1[0]) {
          const q = Math.round(m) + 0.5; c.beginPath(); if (across) { c.moveTo(p0[0], q); c.lineTo(p1[0], q); } else { c.moveTo(q, p0[1]); c.lineTo(q, p1[1]); }
          for (const [col, w] of [['--screen', 3], ['--screen-datum', 1]]) { c.strokeStyle = T(col); c.lineWidth = w; c.stroke(); }      // a dark edge: high doses are pale
        }
      }
      this.followView(st);
      // The words of the picture: every box is worked out before it is drawn and none lies on another. The colour key, the numbers of the axes
      // and the sources have their places; the names of the regions, the dose lines, "build here" and the scale bar take what is free, or go.
      const ux = BL.ui, fs = ux.px(12), dim = T('--screen-dim'), X1 = W.nx * hh, Y1 = W.ny * hh, high = p1[1] - p0[1], zoomed = st.zoomed();
      const nameW = st.textWidth('y (cm)'), nameX = Math.max(4, p0[0] - 8 - nameW), nameY = Math.max(10 + ux.px(6), p0[1] - 2 - ux.px(6));      // the y name, above its axis
      const kb = this.keyPlan(c, st, p0, p1, nameX + nameW + 8, nameY), taken = kb ? [{ x: kb.x, y: kb.y, w: kb.w, h: kb.h }] : [];
      const take = (x, y, w, hgt) => { taken.push({ x: x, y: y, w: w, h: hgt }); }, gap = 3;
      const hit = (x, y, w, hgt) => taken.find(b => x < b.x + b.w + gap && x + w + gap > b.x && y < b.y + b.h + gap && y + hgt + gap > b.y);
      const clear = (x, y, w, hgt) => !hit(x, y, w, hgt);
      // the axes (the visible part): a number only where it stands clear of the next one, the largest where only one has room. Zoomed in, the
      // y axis is out of view and so is its name
      const wa = st.toWorld(0, 0), wb = st.toWorld(st.w, st.h), say = v => fmt.sig(v, 4), wide = v => st.textWidth(say(v), { mono: true });
      const xs = stageRule.ticks(Math.max(0, wa[0]), Math.min(X1, wb[0]), PX, l => Math.max(...l.map(wide)) + ux.px(8));
      const ys = stageRule.ticks(Math.max(0, wa[1], st.toWorld(0, ux.px(12) + 11.5)[1]), Math.min(Y1, wb[1]), PX, () => 1.25 * fs);
      const num = { size: 12, mono: true, color: dim, halo: false };
      c.save(); c.strokeStyle = dim; c.lineWidth = 1;
      for (const v of xs) {
        const x = st.toScreen(v, 0)[0], w = wide(v);
        c.beginPath(); c.moveTo(Math.round(x) + 0.5, p1[1]); c.lineTo(Math.round(x) + 0.5, p1[1] + 5); c.stroke();
        st.text(say(v), x, p1[1] + 9, Object.assign({ align: 'center', baseline: 'top' }, num)); take(x - w / 2, p1[1] + 9, w, fs);
      }
      for (const v of ys) {
        const y = st.toScreen(0, v)[1], w = wide(v);
        c.beginPath(); c.moveTo(p0[0], Math.round(y) + 0.5); c.lineTo(p0[0] - 5, Math.round(y) + 0.5); c.stroke();
        st.text(say(v), p0[0] - 8, y, Object.assign({ align: 'right', baseline: 'middle' }, num)); take(p0[0] - 8 - w, y - fs / 2, w, fs);
      }
      c.restore();
      if (xs.length) { const w = st.textWidth('x (cm)'), x = (st.toScreen(xs[0], 0)[0] + st.toScreen(xs[xs.length - 1], 0)[0]) / 2, y = p1[1] + 17 + fs; st.text('x (cm)', x, y, { align: 'center', baseline: 'top', color: dim, halo: false }); take(x - w / 2, y, w, fs); }
      if (p0[0] > 8) { st.text('y (cm)', nameX, nameY, { align: 'left', baseline: 'bottom', halo: false, color: dim }); take(nameX, nameY - fs, nameW, fs); }
      for (const b of this.beams) if (!b.pt && !b.fano) { const o = st.toScreen(b.x, b.y); take(o[0] - 3, o[1] - 6, 14, 12); }
      const small = st.w < 500, bh = fs + 6;
      c.save();
      for (const R of this.outlines) {
        if (!R.name) continue;
        const ax = p0[0] + (R.at.x0 + 0.5) * cell, ay = p0[1] + (R.at.y0 + 0.5) * cell;
        if (ax < 0 || ax > st.w || ay < 0 || ay > st.h) continue;
        const name = small ? 'R' + R.id : R.name;
        const tpad = ux.px(5), width = Math.ceil(st.textWidth(name, { mono: true })) + 2 * tpad;
        // beside its first cell and down past whatever is there; else to the left of it; else over the picture; else not at all
        let left = 0, top = 0, found = false;
        for (const want of [ax + ux.px(9), ax - width - ux.px(9), ax - width / 2]) for (const from of [ay - bh - 4, p0[1] - bh - 3]) {
          if (found) break;
          left = Math.max(2, Math.min(st.w - width - 2, want)); top = Math.max(3, from);
          for (let i = 0, b; i < 40 && (b = hit(left, top, width, bh)); i++) top = b.y + b.h + gap;
          found = top + bh <= st.h - 2 && Math.abs(top + bh / 2 - ay) <= Math.max(90, high * 0.75);
        }
        if (!found) continue;
        take(left, top, width, bh);
        c.strokeStyle = R.color; c.lineWidth = 1; c.beginPath();
        c.moveTo(ax,ay); c.lineTo(Math.max(left, Math.min(left + width, ax < left ? left : ax)), ax < left || ax > left + width ? top + bh / 2 : top > ay ? top : top + bh); c.stroke();
        c.fillStyle = T('--screen'); c.fillRect(left,top,width,bh);
        c.fillStyle = R.color; c.fillRect(left,top,2,bh);
        st.text(name,left+tpad,top+bh/2,{color:R.color,size:12,mono:true,baseline:'middle',halo:false});
      }
      c.restore();
      if (Array.isArray(sc.edit)) {
        // in the zone at its head, at its foot or at its other end; over it with a leader where it is too low; else the cursor and the build tools tell
        const z = sc.edit[0], a = st.toScreen(z[0], z[2]), b = st.toScreen(z[1], z[3]), bw = st.textWidth('build here', { mono: true }), l = Math.max(a[0], 2) + ux.px(6), r = Math.min(b[0], st.w - 2) - ux.px(6) - bw;
        const inside = b[1] - a[1] >= fs + ux.px(6) && r >= l, head = a[1] + ux.px(3), foot = b[1] - ux.px(6) - fs, over = p0[1] - ux.px(5) - fs, under = p1[1] + ux.px(26);
        // the leader of a name over the picture, from under the name to the zone: it crosses nothing either
        const lead = q => { const x = Math.round(Math.max(a[0], Math.min(b[0], q[0] + bw / 2))) + 0.5; return { x: x, y: q[1] + fs + 1, end: a[1] + Math.min(6, (b[1] - a[1]) / 2) }; }, free = q => { if (q[1] >= a[1]) return true; const s = lead(q); return clear(s.x - 1, s.y + gap, 2, Math.max(0, a[1] - s.y - gap)); };
        const at = (inside ? [[l, head], [l, foot], [r, head], [r, foot]] : []).concat(high < 80 ? [[l, over], [r, over], [l, over - bh]] : []).find(q => q[0] >= 2 && q[0] + bw <= st.w - 2 && q[1] >= 2 && q[1] < under && clear(q[0], q[1], bw, fs) && free(q));
        if (at) {
          const ink = 'rgba(223,231,243,0.7)'; take(at[0], at[1], bw, fs);
          if (at[1] < a[1]) { const s = lead(at); c.strokeStyle = ink; c.lineWidth = 1; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x, s.end); c.stroke(); }
          st.text('build here', at[0], at[1] + fs * 0.8, { color: ink, mono: true });
        }
      }
      if (this.isoSegs && this.show.iso) {
        const xl = Math.max(p0[0], 0) + 2, xr = Math.min(p1[0], st.w) - 2;                // a label stays on the visible picture, clear of the axis numbers
        for (const L of this.isoSegs) if (L.lab) {
          const txt = Math.round(L.level * 100) + '%', tw = st.textWidth(txt, { mono: true }), ax = p0[0] + L.lab[0] * cell, x = Math.max(xl + tw / 2, Math.min(xr - tw / 2, ax)), y = Math.max(p0[1] + fs, p0[1] + L.lab[1] * cell - 5);
          if (ax < xl - 3 || ax > xr + 3) continue;                                          // its line is out of view
          if (!clear(x - tw / 2, y - 0.8 * fs, tw, fs)) continue;
          take(x - tw / 2, y - 0.8 * fs, tw, fs);
          st.text(txt, x, y, { color: BL.ui.isoColor(L.level * 100), mono: true, size: 12, align: 'center' });
        }
      }
      this.beams.forEach(b => this.drawSource(c, st, b));
      // the scale bar, in view when zoomed in, too: the axes are not. A low scene has none: its x axis says the same
      if (high >= 56 || zoomed) {
        const L = ux.nice(90 / PX), len = L * PX, w = Math.max(len, st.textWidth(L < 1 ? fmt.sig(L * 10, 2) + ' mm' : fmt.sig(L, 3) + ' cm', { mono: true })), hgt = fs + 12, off = (w - len) / 2;
        const l = Math.max(p0[0], 0) + 14, r = Math.min(p1[0], st.w) - 14 - len, foot = Math.min(p1[1], st.h) - 14, top = Math.max(p0[1], 0) + 14 + fs;
        const at = [[l, foot], [l + 22, foot], [r, foot], [(l + r) / 2, foot], [l, foot - 26], [r, top], [l + 22, top]].find(q => clear(q[0] - off, q[1] - 8 - fs, w, hgt));
        if (at) st.scaleBar({ x: at[0], y: at[1], maxPx: 90 });
      }
      if (kb) kb.draw();
      // what the pointer would do
      const d = this.drag;
      if (d && d.shape !== 'brush' && d.end) {
        c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 1.2; c.fillStyle = 'rgba(255,255,255,0.08)';
        if (d.shape === 'rect') {
          const x0 = Math.min(d.start[0], d.end[0]), x1 = Math.max(d.start[0], d.end[0]) + 1, y0 = Math.min(d.start[1], d.end[1]), y1 = Math.max(d.start[1], d.end[1]) + 1;
          c.fillRect(p0[0] + x0 * cell, p0[1] + y0 * cell, (x1 - x0) * cell, (y1 - y0) * cell); c.strokeRect(p0[0] + x0 * cell + 0.5, p0[1] + y0 * cell + 0.5, (x1 - x0) * cell - 1, (y1 - y0) * cell - 1);
          st.text(fmt.sig((x1 - x0) * hh, 3) + ' × ' + fmt.sig((y1 - y0) * hh, 3) + ' cm', p0[0] + x0 * cell, Math.max(14, p0[1] + y0 * cell - 6), { color: '#ffffff', mono: true });
        } else {
          const r = Math.hypot(d.end[0] - d.start[0], d.end[1] - d.start[1]) + 0.5, cx = p0[0] + (d.start[0] + 0.5) * cell, cy = p0[1] + (d.start[1] + 0.5) * cell;
          c.beginPath(); c.arc(cx, cy, r * cell, 0, 6.2832); c.fill(); c.stroke();
          st.text('radius ' + fmt.sig(r * hh, 3) + ' cm', cx + r * cell + 6, cy, { color: '#ffffff', mono: true });
        }
      } else if (this.hover && !this.running && this.canEdit(this.hover[0], this.hover[1]) && sc.edit !== 'none') {
        const n = this.shape === 'brush' ? this.brush : 1, o = Math.floor(n / 2);
        c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 1;
        c.strokeRect(p0[0] + (this.hover[0] - o) * cell + 0.5, p0[1] + (this.hover[1] - o) * cell + 0.5, n * cell - 1, n * cell - 1);
      }
    }

    // ---------- building ----------
    canEdit(ix, iy) { const W = this.W; return !(ix < 0 || iy < 0 || ix >= W.nx || iy >= W.ny) && this.edit[iy * W.nx + ix] === 1; }
    currentTool() { return this.tool.kind === 'field' ? { kind: 'field', b: this.fieldB * this.fieldSign } : this.tool; }
    setCell(ix, iy, tool) {
      if (!this.canEdit(ix, iy)) return false;
      const W = this.W, i = iy * W.nx + ix;
      if (tool.kind === 'mat') { const id = ID[tool.key]; if (W.mat[i] === id) return false; W.mat[i] = id; return true; }
      if (tool.kind === 'field') { if (W.bz[i] === tool.b) return false; W.bz[i] = tool.b; return true; }
      let ch = false;
      if (W.mat[i] !== this.fillId) { W.mat[i] = this.fillId; ch = true; }
      if (W.bz[i] !== 0) { W.bz[i] = 0; ch = true; }
      return ch;
    }
    block(x0, y0, x1, y1, tool, test) {
      let ch = false;
      const ny = this.W.ny;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (test && !test(x, y)) continue;
        if (this.setCell(x, y, tool)) ch = true;
        if (this.mirror && this.setCell(x, ny - 1 - y, tool)) ch = true;
      }
      return ch;
    }
    cellAt(wp) { const hh = this.W.h; return [Math.floor(wp[0] / hh), Math.floor(wp[1] / hh)]; }
    strokeTo(cl) {
      const d = this.drag, a = d.last || cl, n = Math.max(Math.abs(cl[0] - a[0]), Math.abs(cl[1] - a[1]), 1), o = Math.floor(this.brush / 2);
      for (let i = 0; i <= n; i++) {
        const x = Math.round(a[0] + (cl[0] - a[0]) * i / n) - o, y = Math.round(a[1] + (cl[1] - a[1]) * i / n) - o;
        if (this.block(x, y, x + this.brush - 1, y + this.brush - 1, d.tool)) d.changed = this.changed = true;
      }
      d.last = cl;
    }
    pushUndo() { this.undo.push({ m: this.W.mat.slice(), b: this.W.bz.slice() }); if (this.undo.length > 40) this.undo.shift(); this.redo.length = 0; }
    swapHistory(from, to) {
      if (this.running || !from.length) return;
      to.push({ m: this.W.mat.slice(), b: this.W.bz.slice() });
      const s = from.pop(); this.W.mat.set(s.m); this.W.bz.set(s.b);
      this.changed = true;
    }
    // pointer events from the stage kit: world coordinates in cm
    pointer(kind, wp, ev) {
      if (!this.W) return false;
      const cl = this.cellAt(wp), finger = !!(ev && ev.pointerType === 'touch');
      if (kind === 'hover' || kind === 'move' || (finger && kind === 'down')) this.pointCurve(wp);
      // a finger reads where it is put down, and what it read stays when it lifts
      if (kind === 'hover' || kind === 'move' || kind === 'down') this.kept = finger && cl[0] >= 0 && cl[1] >= 0 && cl[0] < this.W.nx && cl[1] < this.W.ny ? cl : null;
      if (kind === 'hover') { this.hover = cl; this.probeText(); this.needDraw = true; return false; }
      if (kind === 'leave') { this.hover = null; this.pointCurve(null); if (!this.kept) this.ask(); this.needDraw = true; return false; }
      if (kind === 'down') {
        if (finger) this.probeText(cl);
        if (this.scene && this.scene.edit === 'none') return false;
        if (this.running) { BL.toast('Stop the beam before changing the bench.'); return false; }
        if (ev && ev.preventDefault) ev.preventDefault();
        this.kbShape = false;
        this.pushUndo();
        this.drag = { tool: ev && ev.button === 2 ? { kind: 'erase' } : this.currentTool(), start: cl, end: cl, last: null, changed: false, shape: this.shape };
        if (this.shape === 'brush') { this.strokeTo(cl); if (finger) this.probeText(cl); }
        this.needDraw = true;
        return true;
      }
      if (kind === 'move') {
        this.hover = cl; this.probeText();
        if (!this.drag) return true;
        if (this.drag.shape === 'brush') this.strokeTo(cl); else this.drag.end = cl;
        this.needDraw = true;
        return true;
      }
      if (kind === 'up') { this.endDrag(true); return true; }
      return false;
    }
    // Keyboard painting (the pointer's gestures, one cell at a time). The first arrow key puts a cell cursor on the bench (the cell under the pointer,
    // else the middle); the arrows then move it (Shift: five cells). Enter or Space paints with the chosen tool and shape: the brush at once; a
    // rectangle or a disc takes two presses (the corner or centre, then the far corner or the edge), and Escape drops it. Delete or Backspace
    // erases under the brush. The cell and what was done are spoken through BL.ui.announce; the picture shows the same cursor as the pointer does.
    key(ev) {
      const W = this.W, k = ev.key;
      if (!W || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
      if (k === 'Escape' && this.linked) this.pointCurve(null);
      const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k], paint = k === 'Enter' || k === ' ', erase = k === 'Delete' || k === 'Backspace';
      if (!arrow && !paint && !erase && !(k === 'Escape' && this.kbShape)) return false;
      if (this.scene && this.scene.edit === 'none') { if (arrow || paint || erase) { BL.ui.announce('This bench cannot be edited.'); return true; } return false; }
      const say = t => { if (BL.ui && BL.ui.announce) BL.ui.announce(t); };
      const cellText = c => { const i = c[1] * W.nx + c[0], hh = W.h, dg = hh < 0.1 ? 2 : 1; return ((c[0] + 0.5) * hh).toFixed(dg) + ', ' + ((c[1] + 0.5) * hh).toFixed(dg) + ' cm, ' + MATS[W.mat[i]].name + (this.canEdit(c[0], c[1]) ? '' : ', fixed'); };
      if (k === 'Escape') { this.endDrag(false); this.kbShape = false; say('Shape cancelled.'); return true; }
      if (this.running) { BL.toast('Stop the beam before changing the bench.'); say('Stop the beam before changing the bench.'); return true; }
      if (arrow) {
        if (!this.kb) { const hv = this.hover; this.kb = hv && hv[0] >= 0 && hv[1] >= 0 && hv[0] < W.nx && hv[1] < W.ny ? hv.slice() : [Math.floor(W.nx / 2), Math.floor(W.ny / 2)]; }
        else { const n = ev.shiftKey ? 5 : 1; this.kb = [Math.max(0, Math.min(W.nx - 1, this.kb[0] + arrow[0] * n)), Math.max(0, Math.min(W.ny - 1, this.kb[1] + arrow[1] * n))]; }
        this.hover = this.kb.slice(); this.probeText(); this.pointCurve([(this.kb[0] + 0.5) * W.h, (this.kb[1] + 0.5) * W.h]); this.needDraw = true;
        if (this.drag && this.kbShape) this.drag.end = this.kb.slice();
        say(cellText(this.kb) + (this.drag && this.kbShape ? '. Press Enter to finish the shape.' : ''));
        return true;
      }
      if (!this.kb) { say('Press an arrow key first to put the cursor on the bench.'); return true; }
      const at = this.kb.slice(), tool = erase ? { kind: 'erase' } : this.currentTool(), name = tool.kind === 'mat' ? MATS[ID[tool.key]].name : tool.kind === 'field' ? 'a magnetic field' : 'the background';
      if (this.drag && this.kbShape) {                                  // the second press of a rectangle or a disc
        this.drag.end = at; const d = this.drag, done = d.shape === 'rect' ? 'Rectangle' : 'Disc';
        this.endDrag(true); this.kbShape = false; say(done + ' of ' + (d.tool.kind === 'mat' ? MATS[ID[d.tool.key]].name : d.tool.kind === 'field' ? 'a magnetic field' : 'the background') + ' placed.');
        return true;
      }
      if (this.scene && !this.canEdit(at[0], at[1])) { say('This cell is fixed and cannot be changed.'); return true; }
      this.pushUndo();
      const shape = erase ? 'brush' : this.shape;
      this.drag = { tool: tool, start: at, end: at, last: null, changed: false, shape: shape };
      if (shape === 'brush') { this.strokeTo(at); const ch = this.drag.changed; this.endDrag(true); say(ch ? 'Painted ' + name + ' at ' + cellText(at) + '.' : 'No change: that cell already holds ' + name + '.'); }
      else { this.kbShape = true; say((shape === 'rect' ? 'Corner' : 'Centre') + ' set. Move the cursor and press Enter to ' + (shape === 'rect' ? 'place the rectangle' : 'set the radius') + ', or Escape to cancel.'); }
      this.needDraw = true;
      return true;
    }
    endDrag(commit) {
      const d = this.drag;
      if (!d) return;
      if (commit && d.shape === 'rect') {
        const x0 = Math.min(d.start[0], d.end[0]), x1 = Math.max(d.start[0], d.end[0]), y0 = Math.min(d.start[1], d.end[1]), y1 = Math.max(d.start[1], d.end[1]);
        if (this.block(x0, y0, x1, y1, d.tool)) d.changed = this.changed = true;
      } else if (commit && d.shape === 'disc') {
        const r = Math.hypot(d.end[0] - d.start[0], d.end[1] - d.start[1]) + 0.5, R = Math.ceil(r), cx = d.start[0], cy = d.start[1];
        if (this.block(cx - R, cy - R, cx + R, cy + R, d.tool, (x, y) => (x - cx) * (x - cx) + (y - cy) * (y - cy) < r * r)) d.changed = this.changed = true;
      }
      if (!d.changed) this.undo.pop();
      this.drag = null; this.needDraw = true;
    }
    // what the line under the picture says while nothing is read: on a bench that can be changed, a finger builds as well
    ask() {
      if (!this.probe) return;
      const t = !this.touch ? 'Point at the bench to read material and dose.' : this.scene && this.scene.edit === 'none' ? 'Touch the bench to read material and dose.' : 'A touch reads material and dose; it also builds.';
      this.probe.classList.remove('is-reading'); this.probe.setAttribute('data-ask', t); this.probe.textContent = t;
    }
    probeText(cell) {
      const hv = cell || this.hover, W = this.W;
      if (!this.probe) return;
      if (!hv || hv[0] < 0 || hv[1] < 0 || hv[0] >= W.nx || hv[1] >= W.ny) { this.ask(); return; }
      this.probe.classList.add('is-reading');
      const i = hv[1] * W.nx + hv[0], m = MATS[W.mat[i]], b = W.bz[i], dg = W.h < 0.1 ? 2 : 1;
      let t = ((hv[0] + 0.5) * W.h).toFixed(dg) + ', ' + ((hv[1] + 0.5) * W.h).toFixed(dg) + ' cm · ' + m.name;
      if (b) t += ' · ' + Math.abs(b) + ' T ' + (b > 0 ? '⊗' : '⊙');
      if (m.rho && W.nPrim && W.edep[i] > 0 && !this.changed) t += ' · ' + fmt.sig(W.edep[i] / (m.rho * W.h * W.h) * PGY / W.nPrim, 3) + ' pGy per particle';
      this.probe.textContent = t;
    }

    // ---------- measurements ----------
    profileSpec() { const p = this.scene && this.scene.profile; if (!p) return null; return { x: this.profileX !== undefined ? this.profileX : p.x, y0: p.y0, y1: p.y1, half: p.half || 1 }; }
    // Raw sums along the beam over the rows y0..y1: positions and energy per unit mass in pGy (not yet divided by the histories).
    depthRaw() {
      const W = this.W, dp = this.scene.depth, nx = W.nx, hh = W.h;
      const a = Math.max(0, Math.round(dp.y0 / hh)), b = Math.min(W.ny, Math.round(dp.y1 / hh)), i0 = Math.round(dp.x0 / hh);
      const z = [], v = [], k = [], r = [];
      for (let ix = i0; ix < nx; ix++) {
        let e = 0, m = 0, kk = 0, rr = 0;
        for (let iy = a; iy < b; iy++) { const i = iy * nx + ix, rho = MATS[W.mat[i]].rho; if (!rho) continue; e += W.edep[i]; m += rho * hh * hh; if (W.kerma) { kk += W.kerma[i]; rr += W.krad[i]; } }
        z.push((ix - i0 + 0.5) * hh); v.push(m ? e / m * PGY : NaN);
        if (W.kerma) { k.push(m ? kk / m * PGY : NaN); r.push(m ? (kk - rr) / m * PGY : NaN); }
      }
      return { z: z, dose: v, kerma: W.kerma ? k : null, kcol: W.kerma ? r : null };
    }
    /* Dose along the beam, averaged over the rows y0..y1, as [depth, value] with depth from x0.
     * Returns { dose, kerma, kcol } (the last two only when the world scores kerma), in pGy per source particle. */
    depthCurve() {
      const W = this.W, n = W.nPrim || 1, R = this.depthRaw(), pts = a => a.map((x, i) => [R.z[i], x / n]);
      return W.kerma ? { dose: pts(R.dose), kerma: pts(R.kerma), kcol: pts(R.kcol) } : { dose: pts(R.dose) };
    }
    profRaw() {
      const W = this.W, pf = this.profileSpec(), nx = W.nx, hh = W.h;
      const ic = Math.round(pf.x / hh), a = Math.max(0, ic - pf.half), b = Math.min(nx, ic + pf.half + 1), z = [], v = [];
      const y0 = Math.max(0, Math.round((pf.y0 || 0) / hh)), y1 = Math.min(W.ny, Math.round((pf.y1 || W.ny * hh) / hh));
      for (let iy = y0; iy < y1; iy++) {
        let e = 0, m = 0;
        for (let ix = a; ix < b; ix++) { const i = iy * nx + ix, rho = MATS[W.mat[i]].rho; if (!rho) continue; e += W.edep[i]; m += rho * hh * hh; }
        z.push((iy + 0.5) * hh); v.push(m ? e / m * PGY : NaN);
      }
      return { z: z, dose: v };
    }
    // Dose across the beam at the profile depth, as [y, value].
    lateralProfile() { const n = this.W.nPrim || 1, R = this.profRaw(); return R.z.map((y, i) => [y, R.dose[i] / n]); }
    /* Statistical uncertainty of a curve from the spread between batches of histories. Every time the count has grown by a good
     * share, the increase in each bin is one independent batch; the spread of the batches about the mean rate gives the
     * standard uncertainty of the total. statTick() takes the snapshots; uncert('depth' or 'prof') gives the relative
     * uncertainty of each bin (k = 1) or null until there are enough batches. */
    statTick() {
      const W = this.W, n = W.nPrim, sc = this.scene;
      if (!W || !sc) return;
      let S = this.stat;
      if (!S || n < S.n0) S = this.stat = { n0: 0, nb: 0, C: 0, keys: {} };
      if (n - S.n0 < Math.max(1000, 0.06 * n) || n <= 0) return;
      const dn = n - S.n0, raws = {};
      if (sc.depth) raws.depth = this.depthRaw().dose;
      if (sc.profile && this.profileSpec()) raws.prof = this.profRaw().dose;
      for (const k of Object.keys(raws)) {
        const cur = raws[k], K = S.keys[k] && S.keys[k].len === cur.length ? S.keys[k] : (S.keys[k] = { len: cur.length, prev: new Float64Array(cur.length), A: new Float64Array(cur.length), Bc: new Float64Array(cur.length) });
        for (let i = 0; i < cur.length; i++) { const x = isFinite(cur[i]) ? cur[i] : 0, d = x - K.prev[i]; K.A[i] += d * d; K.Bc[i] += d * dn; K.prev[i] = x; }
      }
      S.C += dn * dn; S.nb++; S.n0 = n;
    }
    uncert(key) {
      const S = this.stat, K = S && S.keys[key];
      if (!K || S.nb < 5 || S.n0 <= 0) return null;
      const out = new Float64Array(K.len);
      for (let i = 0; i < K.len; i++) {
        const T = K.prev[i], m = T / S.n0, ss = K.A[i] - 2 * m * K.Bc[i] + m * m * S.C;
        out[i] = T > 0 ? Math.sqrt(Math.max(0, ss) * S.nb / (S.nb - 1)) / T : NaN;
      }
      return out;
    }
    // One scoring region: energy per source particle, its uncertainty, mass per cm of depth into the screen, dose.
    regionReading(r, ch) {
      const W = this.W, a = B.reading(W, r, ch || 0);
      let mass = 0, cells = 0;
      for (let i = 0; i < this.N; i++) if (W.reg[i] === r) { mass += MATS[W.mat[i]].rho * W.h * W.h; cells++; }
      return { mean: a.mean, err: a.err, rel: a.mean > 0 && isFinite(a.err) ? a.err / a.mean : Infinity, mass: mass, cells: cells, dose: mass ? a.mean / mass * PGY : NaN,
        share: W.eIn > 0 ? a.mean * W.nPrim / W.eIn : 0 };
    }
    ledger() {
      const W = this.W, out = [];
      if (!(W.eIn > 0)) return out;
      MATS.forEach(m => { if (W.matE[m.index] > 0) out.push({ name: m.name, share: W.matE[m.index] / W.eIn, color: rgb(m.key) }); });
      out.sort((a, b) => b.share - a.share);
      out.push({ name: 'Left the bench', share: (W.esc[0] + W.esc[1] + W.esc[2] + W.esc[3] + W.lost) / W.eIn, color: '#3a4660' });
      if (W.nuc > 0) out.push({ name: 'Neutrons and gammas', share: W.nuc / W.eIn, color: '#6b5a8e' });
      if (W.trapped > 0) out.push({ name: 'Circling in a field', share: W.trapped / W.eIn, color: '#5c6fd0' });
      return out;
    }
    // Spectrum of the particles a collector region has absorbed: [energy, count] for photons and electrons.
    collectorSpectrum(r) {
      const W = this.W, n = B.NCS, ph = [], el = [];
      let sp = 0, np = 0;
      for (let b = 0; b < n; b++) {
        const E = (b + 0.5) / n * W.cspecMax, a = W.cspec[(r * 2) * n + b], e = W.cspec[(r * 2 + 1) * n + b];
        ph.push([E, a]); el.push([E, e]); sp += a * E; np += a;
      }
      return { photons: ph, electrons: el, meanPhoton: np ? sp / np : NaN, nPhoton: np };
    }
    // Fluence spectra scored in the world's fluence region, and averages over them.
    fluence() {
      const W = this.W, E = B.EGRID, el = [], ph = [];
      let se = 0, ne = 0, sp = 0, np = 0;
      for (let i = 0; i < B.NG - 1; i++) {
        const Em = Math.sqrt(E[i] * E[i + 1]), dE = E[i + 1] - E[i];
        el.push([Em, W.fluE[i] / dE]); ph.push([Em, W.fluP[i] / dE]);
        se += W.fluE[i] * Em; ne += W.fluE[i]; sp += W.fluP[i] * Em; np += W.fluP[i];
      }
      return { electrons: el, photons: ph, meanE: ne ? se / ne : NaN, meanP: np ? sp / np : NaN, nE: ne, nP: np };
    }
    // Ratio of mean stopping powers, medium a to medium b, over the electron fluence in the fluence region.
    stoppingRatio(a, b, restricted) {
      const W = this.W, A = MATS[ID[a]], C = MATS[ID[b]], ta = restricted ? A.lColE : A.sColE, tc = restricted ? C.lColE : C.sColE;
      let sa = 0, sc = 0;
      for (let i = 0; i < B.NG - 1; i++) { const f = W.fluE[i]; if (!f) continue; const Em = Math.sqrt(B.EGRID[i] * B.EGRID[i + 1]); sa += f * B.tab(ta, Em); sc += f * B.tab(tc, Em); }
      return sc > 0 ? sa / sc : NaN;
    }
  }


  // ---------- numbers read off curves ----------
  const M = BL.metrics = {};
  M.smooth = function (pts) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      let s = 0, n = 0;
      for (let j = i - 1; j <= i + 1; j++) if (j >= 0 && j < pts.length && isFinite(pts[j][1])) { s += pts[j][1] * (j === i ? 2 : 1); n += j === i ? 2 : 1; }
      out.push([pts[i][0], n ? s / n : NaN]);
    }
    return out;
  };
  M.at = function (pts, x) {
    for (let i = 0; i < pts.length - 1; i++) if (pts[i][0] <= x && pts[i + 1][0] >= x) { const f = (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]); return pts[i][1] + f * (pts[i + 1][1] - pts[i][1]); }
    return NaN;
  };
  // Depth of the maximum (vertex of a parabola through the top three points of the smoothed curve) and its value.
  M.peak = function (pts) {
    const s = M.smooth(pts);
    let im = -1, vm = -Infinity;
    for (let i = 0; i < s.length; i++) if (s[i][1] > vm) { vm = s[i][1]; im = i; }
    if (im < 0 || !(vm > 0)) return { x: NaN, v: NaN, i: -1 };
    if (im === 0 || im === s.length - 1) return { x: s[im][0], v: vm, i: im };
    const a = s[im - 1][1], b = s[im][1], c = s[im + 1][1], den = a - 2 * b + c, off = den ? 0.5 * (a - c) / den : 0;
    return { x: s[im][0] + off * (s[im + 1][0] - s[im][0]), v: b - 0.25 * (a - c) * off, i: im };
  };
  // Depth beyond the maximum where the curve falls to a share of it.
  M.fall = function (pts, share, pk) {
    const p = pk || M.peak(pts);
    if (p.i < 0) return NaN;
    const s = M.smooth(pts), t = share * p.v;
    for (let i = p.i; i < s.length - 1; i++) if (s[i][1] >= t && s[i + 1][1] < t) return s[i][0] + (s[i][1] - t) / (s[i][1] - s[i + 1][1]) * (s[i + 1][0] - s[i][0]);
    return NaN;
  };
  // Practical range of an electron beam: the tangent at the steepest part of the fall, carried down to the tail.
  M.practicalRange = function (pts) {
    const pk = M.peak(pts), s = M.smooth(M.smooth(pts));
    if (pk.i < 0) return NaN;
    let best = 0, bi = -1;
    for (let i = pk.i; i < s.length - 2; i++) { const g = (s[i][1] - s[i + 2][1]) / (s[i + 2][0] - s[i][0]); if (g > best) { best = g; bi = i + 1; } }
    if (bi < 0) return NaN;
    let tail = 0, n = 0;
    const r20 = M.fall(pts, 0.03, pk);
    for (let i = 0; i < s.length; i++) if (isFinite(r20) && s[i][0] > r20 + 0.3 && s[i][0] < r20 + 2.5) { tail += s[i][1]; n++; }
    tail = n ? tail / n : 0;
    return s[bi][0] + (s[bi][1] - tail) / best;
  };
  // Field width at half height, penumbra (80% to 20%) on each side, flatness and symmetry over the central 80%.
  M.field = function (pts) {
    const s = M.smooth(pts);
    let mid = 0, n = 0;
    const c0 = Math.floor(s.length / 2);
    // the central value: mean of the middle fifth of the points above half of the largest value
    let vm = 0; for (const p of s) if (p[1] > vm) vm = p[1];
    if (!(vm > 0)) return null;
    const cross = (t, dir) => { for (let i = c0; i > 0 && i < s.length - 1; i += dir) { const a = s[i][1], b = s[i + dir][1]; if (a >= t && b < t) return s[i][0] + (a - t) / (a - b) * (s[i + dir][0] - s[i][0]); } return NaN; };
    let l = cross(0.5 * vm, -1), r = cross(0.5 * vm, 1);
    if (!isFinite(l) || !isFinite(r)) return null;
    const cx = (l + r) / 2, w = r - l;
    for (const p of s) if (Math.abs(p[0] - cx) < 0.1 * w) { mid += p[1]; n++; }
    const cv = n ? mid / n : vm;
    l = cross(0.5 * cv, -1); r = cross(0.5 * cv, 1);
    const penL = cross(0.2 * cv, -1), penL8 = cross(0.8 * cv, -1), penR = cross(0.2 * cv, 1), penR8 = cross(0.8 * cv, 1);
    let lo = Infinity, hi = 0, asym = 0;
    for (const p of s) if (Math.abs(p[0] - cx) <= 0.4 * (r - l)) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
    for (const p of s) { const d = p[0] - cx; if (d > 0 && d <= 0.4 * (r - l)) { const o = M.at(s, cx - d); if (isFinite(o)) asym = Math.max(asym, Math.abs(p[1] - o) / cv); } }
    return { centre: (l + r) / 2, width: r - l, central: cv, penL: penL8 - penL, penR: penR - penR8, flat: (hi - lo) / (hi + lo), sym: asym };
  };

  BL.Bench = Bench;
  BL.bench = new Bench();
})();
