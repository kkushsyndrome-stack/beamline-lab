/* MR physics lab: the section "mrphys" (Imaging lab group, all three pathways), its overview, its one workbench and the shared
   helpers every part uses (BL.mrphys), so the nine parts look like one instrument. The engine is BL.mr
   (src/mods/mrphys_bloch.js). Routes: #mrphys (overview), #mrphys-<part> (a part at its first set-up), #mrphys-<preset>.

   ================================================================ HOW A PART PLUGS IN (the contract)
   A part registers itself from its own file, at load, with nothing else done at load:

     (BL.MRPARTS = BL.MRPARTS || []).push({
       id: 'contrast', order: 1, title: 'Image and contrast',      // id: lowercase letters only; order: 1 to 9
       tab: 'Contrast',                                              // optional: a shorter label for the page tab
       blurb: 'One sentence for the overview.',
       purpose: 'Two lines for the page head.',
       limits: 'One paragraph: what this model leaves out.',
       about() { return [h('p', {}, '...')]; },                      // optional longer explanation (nodes)
       presets: [{ id: 'contrast-t1w', title: 'T1-weighted spin echo', hint: 'optional tooltip' }],   // 2 to 4 (5 for part 2); the first is the default
       enter(wb, presetId, ctx) { ...build the pictures, the dock and the read-outs...; return function leave() {}; }
     });

   - Preset ids begin with the part id and a hyphen and use a-z, 0-9 and hyphens. Every preset is registered for the section
     (BL.PRESETS.mrphys), so #mrphys-<preset> works from tutorials, missions and search. Mission ids: mrphys-<part>-<name>,
     section 'mrphys', preset '<preset id>'; the overview counts a part's missions by that id prefix.
   - Load order does not matter: this file also accepts parts pushed before it loaded. Read BL.mr, BL.mrphys and other
     registries inside functions only. A part that adds its own pure functions puts them under BL.mr.<part id>, created with
     BL.mr = BL.mr || {} (this file creates BL.mr at load, but a part file may sort before it).
   - The shell opens one BL.ui.workbench, id 'mrphys-lab', for every page of the section: root class mrphys-part with
     data-part="<part>", eyebrow "Imaging lab", the part's title with its number in the purpose line, and one switcher that lists
     every set-up of the nine parts, grouped by part. The part tabs (ids mrphys-tab-<part>, mrphys-tab-overview) write the route.
     The workbench owns the element ids mrphys-lab-*; mrphys-<part>-title and -limits belong to the shell. Give controls ids such
     as mrphys-<part>-te, and CSS classes the prefix mrphys-.
   - A part builds in this order: S = ctx.keep({ ...the set-up's own values }); the pictures with BL.mrphys.panes(wb, [...]); the
     dock with wb.rail.appendChild(ui.group(...)), the group a trainee changes first in front; the read-outs in wb.tiles and then
     BL.mrphys.strip(wb, lead), or wb.strip.set; one main action with wb.own(button); a prediction with wb.predictSlot; the line
     under the picture with wb.status(text); the main chart named by wb.trace({ chart }); the analysis as panels. Every tile has a
     sub line. What a person must hear goes through BL.ui.announce: no part has a live region of its own.
   - enter(wb, presetId, ctx) is called once per visit. Every change of set-up, of part or of route is a new route, so the
     shell calls the returned leave() and then enter() again on a fresh page. presetId is null for a part with no presets.
     If enter throws, the shell shows a notice in the stage, logs the error and keeps the rest of the lab working.
   - wb is what BL.ui.workbench returns (see ui.js).
   - ctx gives a part its saved state and navigation, and does the leave hygiene for it:
       ctx.part, ctx.n (1 to 9), ctx.total (9), ctx.preset (id or null), ctx.presetInfo ({ id, title, hint }), ctx.presets, ctx.wb
       ctx.get(key, def), ctx.set(key, value), ctx.state()   this part's saved values (JSON only), under the store key 'mrphys'
       ctx.keep(def, drop)                the values of this set-up: def at a first visit and after Reset set-up (then ctx.fresh is
                                          true), and what they were last left at when the page is opened again. drop: keys that
                                          are never carried over, with their starting values ({ job: null })
       ctx.go(id)                         BL.go('mrphys-' + id) for a set-up or part id; ctx.go() opens the overview
       ctx.href(id)                       '#mrphys-' + id, for links
       ctx.own(x)                         x is destroyed on leave: x.destroy() (stages, charts, helpers) or x() if a function
       ctx.onLeave(fn)                    fn() runs on leave (after the part's own leave)
       ctx.frame(fn)                      requestAnimationFrame that is cancelled on leave (fn(timestamp)); returns its id
       ctx.timer(fn, ms)                  setTimeout that is cleared on leave
       ctx.work(step, { budget = 10, onDone, onProgress })   calls step() repeatedly for about budget ms per animation frame
                                          until it returns true; stops on leave. Returns { stop(), done }.
       ctx.alive()                        false once the part has been left (check it in callbacks you scheduled yourself)
       ctx.reduced()                      true when motion should be off: show stills instead of animating
   - Checks: BL.mrphys.problems() lists what is wrong with the registered parts (empty when all is well). Each builder's test
     should assert that it is empty once the part is loaded.

   ================================================================ SHARED HELPERS (BL.mrphys), three-line examples
   Every helper takes a host element (or null, then place .el yourself), draws on the dark stage, redraws itself on theme
   change and resize, and has destroy(): hand it to ctx.own so it is destroyed on leave.

   imageView(host, { id, label, unit, scaleBar = true, readout = true, aspect = 1, maxH, map = 'gray', format, overlay(ctx, st, v) })
     A grey-scale image with window and level (drag with Shift, or the controls), a scale bar in mm and a pixel read-out
     (pointer, or focus the image and use the arrow keys). Ids: <id> (wrapper), <id>-canvas, <id>-readout.
       const view = ctx.own(BL.mrphys.imageView(null, { id: 'mrphys-contrast-img', label: 'Head slice', unit: 'a.u.' }));
       view.set({ data: img, nx: 128, ny: 128, dx: ph.dx });          // Float32Array, row-major, row 0 at the top; dx in mm
       wb.rail.appendChild(BL.ui.group('Display', [view.controls()])); // window width and level sliders and an Auto button
     Also: view.setWindow(lo, hi), view.auto(), view.window() -> { lo, hi }, view.valueAt(i, j), view.probe(i, j), view.redraw().

   kspaceView(host, { id, label, floor = 1e-4, dk (1/mm per line, optional), readout = true, maxH, overlay })
     The log magnitude of centred k-space, log(1 + |k| / (floor x max|k|)), with lines not acquired dimmed and chosen lines
     outlined. Ids as imageView.
       const kv = ctx.own(BL.mrphys.kspaceView(null, { id: 'mrphys-kspace-k' }));
       kv.set(BL.mr.toKspace(img, 128, 128), 128, 128);               // { re, im } with the zero frequency at (nx/2, ny/2)
       kv.mask(BL.mr.lineMask(128, { R: 2 })); kv.rows([64]);           // dim the lines not acquired; outline line 64
     Also: kv.cols(true) when the mask runs along columns; kv.mask(null) and kv.rows([]) clear them.

   panes(wb, [{ id, title, pic | chart | el, min, caption, onShow }], { layout })     the pictures of a set-up, side by side on the stage
   chart(ctx, id, options)            a BL.Chart that fills its pane, in the box #<id>-box
   strip(wb, lead)                    the tiles in wb.tiles, the lead one first
   predict(wb, prefix, name, o)       "Predict first" under the read-outs, with its Show the answer button
   transport(wb, ctx, o)              Play, One line, Eight lines and Clear, for a set-up that fills k-space line by line
   outline(c, path, { width, color, dash })     a cursor or a region on a picture, readable on any grey
   headSlice(ctx, done)               the head slice most parts image, worked out once in a session

   seqDiagram(host, { id, rows = ['rf', 'gss', 'gpe', 'gro', 'sig'], names, label, height, fill })
     A pulse-sequence timing diagram: rows for RF, the slice, phase and read gradients and the signal; segments that can be
     highlighted; a time cursor. Item kinds: 'sinc', 'hard' (RF); 'trap', 'table' (gradients: a trapezoid, or a phase-encode
     table of steps); 'echo', 'fid', 'adc' (signal row); 'block'. amp is -1 to 1.
       const sd = ctx.own(BL.mrphys.seqDiagram(null, { id: 'mrphys-encoding-seq' })); wb.panels.appendChild(BL.ui.panel('Sequence', sd.el));
       sd.set(BL.mrphys.seq.spinEcho({ TE: 20, TR: 500 }));           // or { duration, items: [{ row, t0, t1, kind, amp, key, label }], spans, marks, note }
       sd.highlight(['pe']); sd.cursor(12.5);                           // light up the phase-encode table; a cursor at 12.5 ms
     Builders: seq.spinEcho({ TE, TR }), seq.gradientEcho({ TE, TR, flip }), seq.inversionRecovery({ TI, TE, TR }) (keys rf90,
     rf180, rfinv, ss, ssr, pe, rop, ro, echo, adc, spoil). Also sd.seq(), sd.redraw(), and sd.layout (read only: the boxes of
     the item labels, the cursor position and the axis title as last drawn, in CSS pixels). The axis title has a line of its own
     below the tick labels, and an item label that would sit on the time cursor is moved beside it.

   legend(keys, { id, values: { key: text }, names }), swatch(key), tissueColor(key), tissueName(key)
     Tissue colours are tokens (--mrp-wm and so on, the same in both themes, as they mark tissue on the dark stage).
       wb.panels.appendChild(BL.ui.panel('Tissues', BL.mrphys.legend(['wm', 'gm', 'csf'], { id: 'mrphys-contrast-legend', values: { wm: '0.62' } })));
       const col = BL.mrphys.tissueColor('csf');                       // a CSS colour string for canvas drawing
       h('li', null, BL.mrphys.swatch('fat'), ' Fat');                 // a small square in the tissue's colour
     Keys: wm, gm, csf, fat, muscle, lesion, bone, fill, feature, air.

   cite(key, where), citeText(key, where), typical()
     The citation shown beside a sourced number, and the "typical" label for a teaching value.
       wb.tiles.appendChild(BL.ui.tile({ id: 'mrphys-safety-sar', label: 'Whole-body SAR, normal mode', value: 2, unit: 'W/kg', sub: BL.mrphys.citeText('mhra2026', 'Table A2.3') }));
       wb.panels.appendChild(h('p', null, 'Limit 2 W/kg. ', BL.mrphys.cite('mhra2026', 'Table A2.3')));
       h('span', null, '3.5 ppm ', BL.mrphys.typical());
     Reference keys registered here: codata2022, baselice2014, acrphantom2022, mhra2026, acrmrsafety2024, qibadwi2022 (with
     mcrobbie and aapm100 from the reading lists).

   autoWindow(data) -> { lo, hi }: 0.5 and 99.5 percentiles (lo never above 0 for data without negative values).
   parts(), part(id), presets(), resolve(arg), problems(), current(), missionsOf(partId), PLAN, TOTAL: for the shell, tests
   and tutorials.
*/
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  BL.mr = BL.mr || {};
  const SEC = 'mrphys', KEY = 'mrphys', TOTAL = 9, ROOT = 'mrphys-lab', AREA = 'Imaging lab';
  const PLAN = [['contrast', 1, 'Image and contrast'], ['spins', 2, 'Spins and signal'], ['encoding', 3, 'Spatial encoding'], ['kspace', 4, 'k-space'],
    ['artefacts', 5, 'Artefacts'], ['fast', 6, 'Fast imaging'], ['diffusion', 7, 'Diffusion'], ['safety', 8, 'Safety'], ['qa', 9, 'Quality assurance']];
  const M = BL.mrphys = { PLAN: PLAN.map(p => ({ id: p[0], order: p[1], title: p[2] })), TOTAL: TOTAL };
  const UI = () => BL.ui;
  let seqN = 0;

  // ================================================================ the registry of parts
  let reg = adopt(BL.MRPARTS, []);
  function adopt(list, old) {
    const a = Array.isArray(list) ? list : [];
    for (const x of old || []) if (a.indexOf(x) < 0) Array.prototype.push.call(a, x);
    if (!a.__mrphys) {
      Object.defineProperty(a, '__mrphys', { value: true });
      Object.defineProperty(a, 'push', { configurable: true, writable: true, value: function () { const n = Array.prototype.push.apply(this, arguments); try { sync(); } catch (e) { console.error(e); } return n; } });
    }
    BL.MRPARTS = a;
    return a;
  }
  function current() { if (BL.MRPARTS !== reg) reg = adopt(BL.MRPARTS, reg); return reg; }
  const planIndex = id => { const i = PLAN.findIndex(p => p[0] === id); return i < 0 ? 99 : i; };
  function norm(raw, problems) {
    if (!raw || typeof raw !== 'object') { problems.push('A registered part is not an object.'); return null; }
    const id = String(raw.id || '');
    if (!/^[a-z]+$/.test(id)) { problems.push('Part id "' + id + '" must be lowercase letters only.'); return null; }
    const presets = [];
    for (const p of Array.isArray(raw.presets) ? raw.presets : []) {
      const pid = p && p.id !== undefined ? String(p.id) : '';
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(pid)) { problems.push('Part ' + id + ': set-up id "' + pid + '" is not usable in a route (a-z, 0-9 and hyphens).'); continue; }
      if (pid.indexOf(id + '-') !== 0) problems.push('Part ' + id + ': set-up id "' + pid + '" should begin with "' + id + '-".');
      presets.push({ id: pid, title: String(p.title || pid), hint: p.hint ? String(p.hint) : null, part: id });
    }
    const order = isFinite(+raw.order) && raw.order !== null && raw.order !== '' ? +raw.order : 99;
    return { id: id, order: order, title: String(raw.title || id), tab: raw.tab ? String(raw.tab) : null, blurb: raw.blurb ? String(raw.blurb) : '',
      purpose: raw.purpose ? String(raw.purpose) : '', limits: raw.limits ? String(raw.limits) : '', about: typeof raw.about === 'function' ? raw.about : null,
      presets: presets, enter: typeof raw.enter === 'function' ? raw.enter : null, raw: raw };
  }
  function collect() {
    const problems = [], byId = new Map();
    for (const raw of current()) { const p = norm(raw, problems); if (p) { if (byId.has(p.id)) byId.delete(p.id); byId.set(p.id, p); } }
    const list = Array.from(byId.values()).sort((a, b) => a.order - b.order || planIndex(a.id) - planIndex(b.id) || (a.id < b.id ? -1 : 1));
    return { list: list, problems: problems };
  }
  M.parts = () => collect().list;
  M.part = id => collect().list.find(p => p.id === id) || null;
  M.presets = () => { const out = []; for (const p of collect().list) for (const s of p.presets) out.push(Object.assign({}, s)); return out; };
  M.missionsOf = id => (BL.missions ? BL.missions.list(SEC, true) : []).filter(m => m.id.indexOf(SEC + '-' + id + '-') === 0);
  M.problems = function () {
    const c = collect(), out = c.problems.slice(), seen = new Map(), orders = new Map();
    for (const p of c.list) {
      if (!p.enter) out.push('Part ' + p.id + ' has no enter(wb, presetId, ctx) function.');
      for (const f of ['blurb', 'purpose', 'limits']) if (!p[f]) out.push('Part ' + p.id + ' has no ' + f + '.');
      const maxSets = p.id === 'spins' ? 5 : 4;                       // the brief lists five set-ups for part 2, and 2 to 4 for every other part
      if (p.presets.length < 2 || p.presets.length > maxSets) out.push('Part ' + p.id + ' has ' + p.presets.length + ' set-ups (2 to ' + maxSets + ' expected).');
      if (!(p.order >= 1 && p.order <= TOTAL)) out.push('Part ' + p.id + ' has order ' + p.order + ' (1 to ' + TOTAL + ' expected).');
      if (orders.has(p.order)) out.push('Parts ' + orders.get(p.order) + ' and ' + p.id + ' share order ' + p.order + '.'); else orders.set(p.order, p.id);
      for (const s of p.presets) {
        if (seen.has(s.id)) out.push('Set-up id ' + s.id + ' is used by parts ' + seen.get(s.id) + ' and ' + p.id + '.'); else seen.set(s.id, p.id);
        if (c.list.some(q => q.id === s.id)) out.push('Set-up id ' + s.id + ' is also a part id.');
      }
    }
    for (const m of BL.MISSIONS || []) if (m.section === SEC && !c.list.some(p => m.id.indexOf(SEC + '-' + p.id + '-') === 0)) out.push('Mission ' + m.id + ' does not begin with mrphys-<part id>- of a registered part.');
    return out;
  };
  // every part's presets are the section's presets, in part order (BL.addPresets('mrphys', ...)); called on every push and on enter
  function sync() {
    const all = [];
    for (const p of collect().list) for (const s of p.presets) { const x = { id: s.id, title: s.title, part: p.id, group: p.title }; if (s.hint) x.hint = s.hint; all.push(x); }
    const ours = new Set(all.map(x => x.id));
    BL.PRESETS[SEC] = (BL.PRESETS[SEC] || []).filter(x => !x.part && !ours.has(x.id));
    BL.addPresets(SEC, all);
  }
  M.sync = sync;
  M.resolve = function (arg) {
    const list = collect().list;
    if (!arg || arg === 'overview') return { kind: 'overview' };
    let p = list.find(x => x.id === arg);
    if (p) return { kind: 'part', part: p, preset: p.presets[0] || null };
    for (const x of list) { const s = x.presets.find(q => q.id === arg); if (s) return { kind: 'part', part: x, preset: s }; }
    p = list.find(x => arg.indexOf(x.id + '-') === 0);
    if (p) return { kind: 'part', part: p, preset: p.presets[0] || null, missing: arg };
    return { kind: 'overview', missing: arg };
  };

  // ================================================================ saved state: one store key, 'mrphys'
  // { last: route argument, seen: { preset or part id: time }, parts: { part id: { the part's own values } } }
  function load() {
    let s = BL.store.get(KEY, null);
    if (!s || typeof s !== 'object' || Array.isArray(s)) s = {};
    s = Object.assign({}, s);
    if (!s.parts || typeof s.parts !== 'object' || Array.isArray(s.parts)) s.parts = {};
    if (!s.seen || typeof s.seen !== 'object' || Array.isArray(s.seen)) s.seen = {};
    return s;
  }
  const save = s => BL.store.set(KEY, s);

  // ================================================================ ctx: state, navigation and leave hygiene for one visit
  // KEPT: the values each set-up was last left with in this visit to the program, so Back opens a page as it was (ctx.keep)
  const KEPT = new Map();
  function makeCtx(part, preset, wb, n) {
    let alive = true, asked = false;
    const owned = [], frames = new Set(), timers = new Set();
    const ctx = {
      section: SEC, part: part.id, n: n, total: TOTAL, preset: preset ? preset.id : null, presetInfo: preset ? { id: preset.id, title: preset.title, hint: preset.hint } : null,
      presets: part.presets.map(p => ({ id: p.id, title: p.title, hint: p.hint })), wb: wb,
      alive: () => alive,
      get(key, def) { const o = load().parts[part.id]; return o && o[key] !== undefined ? o[key] : def; },
      set(key, value) { const s = load(), o = Object.assign({}, s.parts[part.id]); if (value === undefined) delete o[key]; else o[key] = value; s.parts = Object.assign({}, s.parts); s.parts[part.id] = o; save(s); return value; },
      state() { return Object.assign({}, load().parts[part.id]); },
      keep(def, drop) {
        const id = preset ? preset.id : part.id, old = KEPT.get(id);
        let fresh = false; asked = true;
        wb.setup(preset ? preset.id : null, () => { fresh = true; });
        ctx.fresh = fresh;
        const st = fresh || !old ? def : Object.assign(def, old, drop || {});
        KEPT.set(id, st); return st;
      },
      settle() { if (!asked && wb.setup) { asked = true; wb.setup(preset ? preset.id : null, () => {}); } },
      go(id) { BL.go(id ? SEC + '-' + id : SEC); },
      href: id => '#' + SEC + (id ? '-' + id : ''),
      own(x) { if (x) owned.push(x); return x; },
      onLeave(fn) { if (typeof fn === 'function') owned.push(fn); return fn; },
      frame(fn) {
        if (!alive) return 0;
        const id = requestAnimationFrame(ts => { frames.delete(id); if (alive) fn(ts); });
        frames.add(id); return id;
      },
      cancelFrame(id) { cancelAnimationFrame(id); frames.delete(id); },
      timer(fn, ms) { if (!alive) return 0; const id = setTimeout(() => { timers.delete(id); if (alive) fn(); }, ms); timers.add(id); return id; },
      work(step, o) {
        o = o || {};
        const budget = o.budget || 10, now = () => (window.performance && performance.now ? performance.now() : Date.now());
        let raf = 0, stopped = false;
        const job = { done: false, stop() { stopped = true; if (raf) ctx.cancelFrame(raf); raf = 0; } };
        const tick = () => {
          raf = 0;
          if (stopped || !alive) return;
          const t0 = now(); let fin = false;
          try { do { fin = step() === true; } while (!fin && now() - t0 < budget); } catch (e) { console.error(e); stopped = true; return; }
          if (fin) { job.done = true; if (o.onDone) o.onDone(); return; }
          if (o.onProgress) o.onProgress();
          raf = ctx.frame(tick);
        };
        raf = ctx.frame(tick);
        return job;
      },
      reduced: () => !!(BL.ui && BL.ui.reduced && BL.ui.reduced()),
    };
    ctx._close = function (partLeave) {
      alive = false;
      for (const id of frames) cancelAnimationFrame(id); frames.clear();
      for (const id of timers) clearTimeout(id); timers.clear();
      if (partLeave) { try { partLeave(); } catch (e) { console.error(e); } }
      for (const x of owned.splice(0).reverse()) { try { if (typeof x === 'function') x(); else if (x && typeof x.destroy === 'function') x.destroy(); } catch (e) { console.error(e); } }
    };
    return ctx;
  }

  // ================================================================ the view: one workbench for the overview and the nine parts
  // The root is #mrphys-lab (no element carries the name of a route); the switcher lists every set-up of the lab under its part,
  // and the topics row (the page tabs, #mrphys-tab) goes to the overview and the nine parts.
  let V = null;
  M.current = () => (V ? { kind: V.kind, part: V.part || null, preset: V.preset || null, ctx: V.ctx || null } : null);
  BL.addSection('imaging', SEC, 'MR physics lab', 35, ['dimp', 'romp', 'hp']);
  BL.views[SEC] = {
    title: 'MR physics lab',
    enter(root, arg) {
      sync();
      const list = collect().list, r = M.resolve(arg);
      if (r.kind === 'part') buildPart(root, r, list); else buildOverview(root, r, list);
      if (r.missing) BL.unknownArg(SEC, r.missing, r.kind === 'part' ? 'set-up' : 'part or set-up');
    },
    leave() {
      const v = V; V = null;
      if (!v) return;
      if (v.ctx) v.ctx._close(v.leave); else if (v.leave) { try { v.leave(); } catch (e) { console.error(e); } }
    },
  };

  // the frame both kinds of page share: the workbench, the grouped switcher and the topics row
  function openFrame(root, list, cur, o) {
    const ui = UI();
    const wb = ui.workbench({ id: ROOT, section: SEC, eyebrow: AREA, title: o.title, purpose: o.purpose, stageTitle: o.stageTitle,
      presets: { view: SEC, id: SEC + '-presets', current: o.preset, items: (BL.PRESETS[SEC] || []).filter(x => x.part) }, limits: o.limits, about: o.about, aboutTitle: o.aboutTitle, missions: SEC });
    wb.root.setAttribute('data-part', cur);
    root.appendChild(wb.root);
    const status = wb.status; wb.status = x => status(typeof x === 'string' ? M.tidy(x) : x);
    const set = wb.strip.set; wb.strip.set = (tiles, so) => { (tiles || []).forEach(tidyTile); return set(tiles, so); };
    const body = wb.root.querySelector('.wb-body'); body.id = SEC + '-tab-panel';
    const items = [['overview', 'Overview']].concat(list.map(p => [p.id, p.tab || p.title]));
    wb.topics(ui.tabs({ id: SEC + '-tab', label: 'Parts of the MR physics lab', items: items, value: cur, panel: body, onChange: v => BL.go(v === 'overview' ? SEC : SEC + '-' + v) }));
    return wb;
  }
  // The dock of a part: the first group stays open, the rest are folded (R4). A group is a titled section; it becomes a details
  // element with the same body (the controls are moved, never rebuilt), so every control id and every held reference still works.
  function foldRail(rail) {
    if (!rail || !rail.querySelectorAll) return;
    const groups = Array.from(rail.querySelectorAll('section.ui-group')).filter(g => !g.closest('details'));
    groups.forEach((g, i) => {
      if (i === 0) return;
      const title = g.querySelector(':scope > .ui-group-title'), body = g.querySelector(':scope > .ui-group-body');
      if (!title || !body) return;
      const UIx = UI(), d = h('details', { class: 'ui-group collapsible', id: g.id || null }, h('summary', { class: 'ui-group-title' }, h('span', null, title.textContent), UIx.icon('chevron-down', { size: 16, class: 'ui-group-chev' })), body);
      d.body = body; g.parentNode.replaceChild(d, g);
    });
  }
  const numberOf = (p, list) => (p.order >= 1 && p.order <= TOTAL && Math.round(p.order) === p.order ? p.order : list.indexOf(p) + 1);
  const retag = (el, id) => { if (el) el.id = id; };

  function buildPart(root, r, list) {
    const part = r.part, preset = r.preset, n = numberOf(part, list), ui = UI();
    let about = null;
    if (part.about) { try { about = part.about(); } catch (e) { console.error(e); about = null; } }
    const wb = openFrame(root, list, part.id, { title: part.title, purpose: 'Part ' + n + ' of ' + TOTAL + '. ' + (part.purpose || part.blurb), stageTitle: preset ? preset.title : part.title, preset: preset ? preset.id : null, limits: part.limits, about: about });
    wb.root.classList.add('mrphys-part');
    retag(wb.root.querySelector('.wb-subtitle'), SEC + '-' + part.id + '-title'); retag(wb.aboutEl.querySelector('.wb-limits'), SEC + '-' + part.id + '-limits');
    wb.root.appendChild(pnNav(part, list));
    const ctx = makeCtx(part, preset, wb, n);
    V = { kind: 'part', part: part.id, preset: preset ? preset.id : null, ctx: ctx, leave: null };
    const s = load(); s.seen = Object.assign({}, s.seen); s.seen[preset ? preset.id : part.id] = Date.now(); s.last = preset ? preset.id : part.id; save(s);
    if (!part.enter) { wb.stage.appendChild(ui.callout('note', 'This part is registered but has nothing to show yet.')); return; }
    try {
      const lv = part.enter(wb, preset ? preset.id : null, ctx);
      if (V && V.ctx === ctx) V.leave = typeof lv === 'function' ? lv : null;
      ctx.settle();
      foldRail(wb.rail);
    } catch (e) {
      console.error(e);
      wb.panes(null);
      wb.stage.appendChild(ui.callout('warn', 'This part failed to open (' + (e && e.message ? e.message : String(e)) + '). The other parts of the lab still work.', { title: 'Part failed' }));
    }
  }
  function pnNav(part, list) {
    const i = list.indexOf(part), prev = list[i - 1], next = list[i + 1], ui = UI();
    const link = (p, id, label, icon, after) => h('a', { class: 'btn quiet mrphys-pn-' + id, id: SEC + '-' + id, href: p ? '#' + SEC + '-' + p.id : '#' + SEC },
      after ? null : ui.icon(icon, { size: 16 }), h('span', { class: 'btn-label', text: label }), after ? ui.icon(icon, { size: 16 }) : null);
    return h('nav', { class: 'mrphys-pn', id: SEC + '-pn', 'aria-label': 'Previous and next parts' },
      prev ? link(prev, 'prev', 'Part ' + numberOf(prev, list) + ': ' + prev.title, 'chevron-left') : link(null, 'prev', 'Overview of the lab', 'chevron-left'),
      next ? link(next, 'next', 'Next, part ' + numberOf(next, list) + ': ' + next.title, 'chevron-right', true) : link(null, 'next', 'Back to the overview', 'chevron-right', true));
  }

  const LEAD = 'Nine connected simulators, from the image and why tissues differ in it, down to the spins that make the signal, and back up through ' +
    'encoding and k-space to artefacts, fast imaging, diffusion, safety and quality assurance.';
  const LIMITS = 'A teaching instrument, not a scanner. Signals come from the Bloch equation and from closed-form signal equations; tissue values are ' +
    'typical unless a source is shown beside them; phantoms are drawn from simple shapes. Nothing here is clinical advice: in practice the site’s own ' +
    'procedures, the scanner’s operating modes and each device’s conditions decide.';

  // The overview: the head slice and its k-space on the stage (the object most parts work on), what has been done in the strip,
  // the start or carry-on link as the page's main action, and the nine parts as item cards below.
  function buildOverview(root, r, list) {
    const ui = UI(), s = load(), seen = s.seen, Ms = BL.missions;
    const byId = new Map(list.map(p => [p.id, p]));
    const steps = PLAN.map(p => ({ id: p[0], plan: p, part: byId.get(p[0]) || null })).concat(list.filter(p => planIndex(p.id) === 99).map(p => ({ id: p.id, plan: null, part: p })));
    steps.sort((a, b) => (a.part ? a.part.order : a.plan[1]) - (b.part ? b.part.order : b.plan[1]) || (a.part ? 0 : 1) - (b.part ? 0 : 1));
    let setups = 0, opened = 0, mTotal = 0, mDone = 0, stars = 0;
    for (const p of list) for (const q of p.presets) { setups++; if (seen[q.id]) opened++; }
    for (const m of Ms ? Ms.list(SEC, true) : []) { const st = Ms.state(m.id); mTotal++; if (st.done) mDone++; stars += st.stars || 0; }
    const newcomer = !Object.keys(seen).length, first = list[0] || null, last = s.last ? M.resolve(s.last) : null;
    const wb = openFrame(root, list, 'overview', { purpose: LEAD, stageTitle: 'Head slice', preset: null, limits: LIMITS, aboutTitle: 'About this lab and its limits' });
    wb.root.classList.add('mrphys-ov');
    const ctx = makeCtx({ id: 'overview', presets: [] }, null, wb, 0);
    V = { kind: 'overview', ctx: ctx, leave: null };
    // start here (a newcomer) or carry on (someone who has been here)
    let start;
    if (!first) start = [h('p', { text: 'No part of the lab is in this build yet. The path below shows what is planned.' })];
    else if (newcomer || !last || last.kind !== 'part') {
      start = [h('h4', { class: 'mrphys-start-t', text: 'New to MR? Start here' }), h('p', { class: 'mrphys-start-p', text: 'Part ' + numberOf(first, list) + ', ' + first.title + ': ' + (first.blurb || 'the first part of the path.') })];
      wb.own(h('a', { class: 'btn primary', id: SEC + '-start', 'data-short': 'Part ' + numberOf(first, list), href: '#' + SEC + '-' + first.id }, ui.icon('play', { size: 16 }), h('span', { class: 'btn-label', text: 'Start with part ' + numberOf(first, list) })));
    } else {
      const lp = last.part, lpre = last.preset;
      start = [h('h4', { class: 'mrphys-start-t', text: 'Carry on where you left off' }), h('p', { class: 'mrphys-start-p' }, 'Part ' + numberOf(lp, list) + ', ' + lp.title + (lpre ? ': ' + lpre.title : '') + '. ', h('a', { class: 'link', href: '#' + SEC + '-' + first.id, id: SEC + '-restart', text: 'Or start again from part ' + numberOf(first, list) }), '.')];
      wb.own(h('a', { class: 'btn primary', id: SEC + '-start', href: '#' + SEC + '-' + (lpre ? lpre.id : lp.id) }, ui.icon('arrow-right', { size: 16 }), h('span', { class: 'btn-label', text: 'Carry on' })));
    }
    wb.rail.appendChild(ui.group('Your path', [h('div', { id: SEC + '-start-box' }, start)]));
    // the picture: one slice of the head, and the k-space it is made from
    if (BL.mr && BL.mr.phantom && BL.mr.toKspace) {
      const vi = ctx.own(M.imageView(null, { id: SEC + '-ov-img', label: 'Head slice, T1 weighted', unit: 'a.u.' })), kv = ctx.own(M.kspaceView(null, { id: SEC + '-ov-k', label: 'k-space of the head slice, log magnitude' }));
      M.panes(wb, [{ id: 'img', title: 'T1-weighted image', short: 'Image', pic: vi }, { id: 'k', title: 'k-space', short: 'k-space', pic: kv }]);
      wb.status('One slice of the head, and the k-space a scanner would measure to make it.');
      wb.rail.appendChild(ui.group('Image display', [vi.controls()]));
      M.headSlice(ctx, m => { vi.set({ data: m.data, nx: m.n, ny: m.n, dx: m.fov / m.n }); kv.set(BL.mr.toKspace(m.data, m.n, m.n), m.n, m.n); });
    }
    wb.strip.set([
      ui.tile({ id: SEC + '-tile-setups', label: 'Set-ups opened', value: opened + ' of ' + setups, sub: opened ? 'Marked on the cards below' : 'Choose one from Set-ups beside the title, or open a part below' }),
      list.length < TOTAL ? ui.tile({ id: SEC + '-tile-parts', label: 'Parts in this build', value: list.length + ' of ' + TOTAL, sub: 'The others are named below' })
        : ui.tile({ id: SEC + '-tile-parts', label: 'Parts opened', value: list.filter(p => seen[p.id] || p.presets.some(q => seen[q.id])).length + ' of ' + TOTAL, sub: 'From the picture down to the proton, and back up' }),
      ui.tile({ id: SEC + '-tile-missions', label: 'Missions done', value: mDone + ' of ' + mTotal, sub: 'Three in each part' }),
      ui.tile({ id: SEC + '-tile-stars', label: 'Stars', value: stars + ' of ' + 3 * mTotal, sub: 'Three a mission' }),
    ], { lead: 0 });
    // the path: the nine parts in order, with what the trainee has done in each
    const ol = h('ol', { class: 'mrphys-path items cards', id: SEC + '-path', 'aria-labelledby': SEC + '-path-title' });
    for (const st of steps) {
      const p = st.part, num = p ? numberOf(p, list) : st.plan[1], title = p ? p.title : st.plan[2], pid = SEC + '-ov-' + st.id, badge = h('span', { class: 'mrphys-step-n', 'aria-hidden': 'true', text: String(num) });
      if (!p) { ol.appendChild(h('li', { class: 'mrphys-step is-missing', id: pid, 'data-part': st.id }, ui.item({ id: pid + '-card', glyph: badge, title: title, desc: 'Not in this build yet.' }))); continue; }
      const ms = M.missionsOf(p.id), done = Ms ? ms.filter(m => Ms.state(m.id).done).length : 0, nStars = Ms ? ms.reduce((a, m) => a + (Ms.state(m.id).stars || 0), 0) : 0;
      const nSeen = p.presets.filter(q => seen[q.id]).length, any = nSeen > 0 || !!seen[p.id], all = p.presets.length > 0 && nSeen === p.presets.length;
      const card = ui.item({ id: pid + '-card', glyph: badge, title: p.title, href: '#' + SEC + '-' + p.id, desc: p.blurb, progress: any && p.presets.length ? nSeen / p.presets.length : null, state: all ? { kind: 'done', icon: 'check', word: 'All opened' } : null,
        meta: [h('span', { id: pid + '-setups', text: 'Set-ups opened: ' + nSeen + ' of ' + p.presets.length }), h('span', { id: pid + '-missions', text: ms.length ? 'Missions done: ' + done + ' of ' + ms.length + ', stars ' + nStars + ' of ' + 3 * ms.length : 'No missions yet' })] });
      const a = card.querySelector('a.item-link'); a.id = pid + '-link'; a.insertBefore(h('span', { class: 'sr', text: 'Part ' + num + ': ' }), a.firstChild);
      ol.appendChild(h('li', { class: 'mrphys-step' + (any ? ' is-seen' : ''), id: pid, 'data-part': p.id }, card));
    }
    // reading and the related pages elsewhere in the program
    const refs = BL.REFS || {}, mc = refs.mcrobbie && refs.mcrobbie.cite ? refs.mcrobbie.cite : 'McRobbie D W, Moore E A, Graves M J, Prince M R. MRI from Picture to Proton. Cambridge University Press.';
    const also = [['imaging-contrast', 'MR contrast in brief'], ['imaging-kspace', 'k-space, aliasing, ringing and ghosts'], ['imaging-distortion', 'Geometric distortion and chemical shift'],
      ['imaging-safety', 'MR safety scenarios'], ['imaging-own', 'Your own MR phantom images']].filter(x => BL.views.imaging);
    if (BL.views.mrl) also.push(['mrl', 'MR-linac lab']);
    const grid = h('div', { class: 'ui-dash mrphys-ov-grid' },
      ui.panel('Recommended reading', [h('p', { text: 'The order of the parts, from the picture down to the proton, follows the teaching order of this book, which is recommended reading alongside the lab:' }),
        h('p', { class: 'mrphys-ref', id: SEC + '-reading', text: mc }),
        h('p', { class: 'mrphys-note', text: 'Each part cites the documents behind any limit or criterion it shows, beside the number.' })], { id: SEC + '-reading-panel' }),
      also.length ? ui.panel('Also in this program', h('ul', { class: 'mrphys-also' }, also.map(x => h('li', null, h('a', { class: 'link', href: '#' + x[0], id: SEC + '-also-' + x[0], text: x[1] })))), { id: SEC + '-also' }) : null);
    wb.wide.appendChild(h('div', { class: 'mrphys-ov-wide', id: SEC + '-overview' }, h('h2', { class: 'wb-h2', id: SEC + '-path-title', text: 'The nine parts, in order' }), ol, grid));
    wb.wide.hidden = false;
  }

  // ================================================================ shared helpers: tissue colours, legend, citations
  // Each tissue is one of the stage's own colours, or a mix of two of them, so no colour value lives here: [token] or
  // [token, second token, share of the first]. The amber of the lamp is never a tissue. The style block sets the same mixes as
  // --mrp-<tissue> for the swatches.
  const TCOL = { wm: ['--screen-ink'], gm: ['--ss4', '--screen-dim', 0.35], csf: ['--ss1'], fat: ['--ss2', '--screen-ink', 0.45], muscle: ['--ss2'],
    lesion: ['--ss4'], bone: ['--screen-dim'], fill: ['--ss3', '--screen-ink', 0.6], feature: ['--screen-ctl'], air: ['--screen'] };
  const TNAME = { wm: 'White matter', gm: 'Grey matter', csf: 'Cerebrospinal fluid', fat: 'Fat', muscle: 'Muscle', lesion: 'Lesion', bone: 'Bone (no MR signal here)',
    fill: 'Phantom liquid', feature: 'Plastic insert (no signal)', air: 'Air' };
  const hex3 = c => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c); return m ? [1, 2, 3].map(i => parseInt(m[i], 16)) : null; };
  M.tissueColor = key => {
    const t = TCOL[key] || TCOL.wm, a = BL.css(t[0]), b = t[1] ? BL.css(t[1]) : '';
    const x = hex3(a), y = hex3(b); if (!x || !y) return a || b || 'currentColor';
    return 'rgb(' + x.map((v, i) => Math.round(v * t[2] + y[i] * (1 - t[2]))).join(',') + ')';
  };
  M.tissueName = key => TNAME[key] || key;
  M.swatch = key => h('span', { class: 'mrphys-sw', 'data-tissue': key, 'aria-hidden': 'true' });
  M.legend = function (keys, o) {
    o = o || {};
    return h('ul', { class: 'mrphys-legend', id: o.id || null, 'aria-label': o.label || 'Tissues' }, (keys || []).map(k => h('li', { 'data-tissue': k, id: o.id ? o.id + '-' + k : null },
      M.swatch(k), h('span', { class: 'mrphys-legend-n', text: (o.names && o.names[k]) || M.tissueName(k) }), o.values && o.values[k] !== undefined ? h('span', { class: 'mrphys-legend-v', text: String(o.values[k]) }) : null)));
  };
  M.citeText = function (key, where) {
    const r = (BL.REFS || {})[key], c = r && r.cite ? r.cite : key + ' (reference not loaded)';
    return 'Source: ' + c + (where ? ', ' + where : '');
  };
  M.cite = (key, where) => h('span', { class: 'mrphys-cite', 'data-ref': key, text: M.citeText(key, where) });
  M.typical = () => h('span', { class: 'mrphys-typ', title: 'A teaching value, not taken from a cited document', text: 'typical' });
  M.autoWindow = function (data) {
    const n = data.length; if (!n) return { lo: 0, hi: 1 };
    const step = Math.max(1, Math.floor(n / 8192)), s = [];
    for (let i = 0; i < n; i += step) { const v = data[i]; if (isFinite(v)) s.push(v); }
    if (!s.length) return { lo: 0, hi: 1 };
    s.sort((a, b) => a - b);
    const q = f => s[Math.min(s.length - 1, Math.max(0, Math.round(f * (s.length - 1))))];
    let lo = q(0.005), hi = q(0.995);
    if (s[0] >= 0) lo = 0;
    if (!(hi > lo)) { hi = s[s.length - 1]; if (!(hi > lo)) hi = lo + (Math.abs(lo) || 1); }
    return { lo: lo, hi: hi };
  };

  // ================================================================ shared helpers: the head slice most parts image
  // headSlice(ctx, done): a slice of the head phantom at 1.5 T, spin echo TR 500 ms, TE 20 ms, 256 x 256 over its own field of
  // view, relative to the brightest tissue; built a row at a time once, then kept for the session: done({ data, n, fov })
  let SLICE = null;
  M.headSlice = function (ctx, done) {
    if (SLICE) { done(SLICE); return null; }
    const mr = BL.mr, ph = mr.phantom('head', 8), sig = {}, N = 256, data = new Float32Array(N * N);
    let mx = 0;
    for (const t of mr.tissues(1.5)) { sig[t.key] = mr.se(t, 500, 20); if (sig[t.key] > mx) mx = sig[t.key]; }
    const val = ph.keys.map(k => (sig[k] || 0) / (mx || 1));
    let row = 0;
    return ctx.work(() => { for (let i = 0; i < N; i++) data[row * N + i] = val[ph.labelAt(2 * (i + 0.5) / N - 1, 1 - 2 * (row + 0.5) / N)]; row++; return row >= N; },
      { budget: 8, onDone() { SLICE = { data: data, n: N, fov: ph.fov }; done(SLICE); } });
  };

  // ================================================================ shared helpers: the stage of a set-up
  // panes(wb, [{ id, title, short, pic | chart | el, min, caption, onShow }], o): the pictures of a set-up side by side in the stage
  // body (wb.panes). pic is what imageView or kspaceView returns (its read-out line becomes the pane's caption), chart what
  // chart() returns. o: { layout } for more than two. The first picture is the one a phone shows; the kit's switch has the rest.
  // short is the picture's name on that switch (one or two words); the full title stays above the picture and as the button's tip.
  M.panes = function (wb, list, o) {
    const L = list.filter(Boolean), P = wb.panes(L.map(x => ({ id: x.id, title: x.title, short: x.short, el: x.el || (x.pic || x.chart).el, min: x.min || 380, caption: x.caption || (x.pic && x.pic.read) || null, onShow: x.onShow })), Object.assign({ layout: 'two' }, o));
    L.forEach((x, i) => {
      const b = x.short ? document.getElementById(SEC + '-lab-pane-switch-' + i) : null; if (!b || b.textContent === x.short) return;
      b.textContent = x.short; b.title = x.title;
    });
    // a phone need not repeat the switch above the picture when the title says no more than the short name
    // (it is hidden from sight on purpose and kept for a screen reader: the marker tells the page test so)
    if (L.length > 1 && P) L.forEach((x, i) => {
      if (!x.short || x.short.toLowerCase() !== String(x.title).toLowerCase()) return;
      P.panes[i].setAttribute('data-named', 'true'); const t = P.panes[i].querySelector('.wb-pane-title'); if (t) t.setAttribute('data-v4-allow-clip', '');
    });
    // the panes give a picture its height when the page's own size changes; larger text above or below it takes from that height
    if (P && window.ResizeObserver) L.forEach((x, i) => {
      const box = x.pic && x.pic.stage && P.panes[i].querySelector('.wb-pane-box'); if (!box) return;
      new ResizeObserver(() => requestAnimationFrame(() => { if (box.isConnected && box.scrollHeight > box.clientHeight + 1) P.apply(); })).observe(box);
    });
    return P;
  };
  // sym('Signal, {|Mxy|}'): a label whose braced part is a symbol, kept on one line and in its own letters (a tile's name is set in
  // capitals, and |MXY| is not |Mxy|). Give it to ui.tile as its label.
  M.sym = text => h('span', null, String(text).split(/(\{[^}]*\})/).filter(Boolean).map(t => (t[0] === '{' ? h('span', { class: 'mrphys-sym', text: t.slice(1, -1) }) : t)));
  // chart(ctx, id): a BL.Chart that fills its pane on the stage; .el is its box (#<id>-box). Give it to wb.trace as { chart }.
  M.chart = (ctx, id, o) => ctx.own(new BL.Chart(h('div', { class: 'mrphys-chart', id: id + '-box' }), Object.assign({ aspect: 0.62, minH: 180, maxH: 760, fill: true }, o)));
  // tidy(text): a sentence or a tile's second line in the form the lab uses: a capital first (unless it starts with a symbol such as
  // kx or mT) and no line break between a number and its unit
  const UNIT = '(?:T/m/s|T/m|T/s|mT/m|mT|T|ms|µs|s/mm²|mm²/s|s|min|mm|cm²|cm|m³|m|kHz|Hz|ppm|W/kg|W min/kg|µT|°C|dB\\(A\\)|dB\\(C\\)|%|a\\.u\\.|pixels?|lines?|degrees|litres)', RE_UNIT = new RegExp('(\\d) (?=' + UNIT + '(?![A-Za-z0-9]))', 'g');
  M.tidy = function (t) {
    if (typeof t !== 'string' || !t) return t;
    const w = /^[a-z]{2,}(?=[ ,.:;(-]|$)/.exec(t);
    if (w && !/^(kx|ky|kz|ms|mm|cm)$/.test(w[0])) t = t.charAt(0).toUpperCase() + t.slice(1);
    return t.replace(RE_UNIT, '$1\u00a0');
  };
  const tidyTile = function (t) {
    if (t.mrpTidy || typeof t.update !== 'function') return; t.mrpTidy = true;
    const up = t.update, sub = t.querySelector('.ui-tile-sub');
    t.update = p => up(p && typeof p.sub === 'string' ? Object.assign({}, p, { sub: M.tidy(p.sub) }) : p);
    if (sub && sub.textContent) t.update({ sub: sub.textContent });
  };
  // strip(wb, lead): the read-outs a part has put in wb.tiles, with the lead tile first
  M.strip = function (wb, lead) { const all = Array.from(wb.tiles.children); return wb.strip.set([lead].concat(all.filter(t => t !== lead)), { lead: 0 }); };
  // predict(wb, prefix, name, { prompt, unit, actual(), after(result), ...ui.predict's own }): "Predict first" in the slot under
  // the read-outs, with its button. Ids <prefix>-predict-<name> and <prefix>-reveal-<name>.
  M.predict = function (wb, prefix, name, o) {
    const p = UI().predict(Object.assign({ id: prefix + '-predict-' + name, relative: true, tolerance: 0.05 }, o));
    const btn = UI().button({ id: prefix + '-reveal-' + name, label: 'Show the answer', icon: 'eye', onClick: () => { const x = p.reveal(o.actual()); if (o.after) o.after(x); } });
    wb.predictSlot(h('div', { class: 'mrphys-stack' }, p.el, btn));
    return p;
  };
  // a cursor, a region or a chosen line on a picture: the stage's accent on a dark under-stroke, so it reads on any grey
  M.outline = function (c, path, o) {
    o = o || {};
    c.save(); c.lineJoin = 'round'; if (o.dash) c.setLineDash(o.dash);
    c.strokeStyle = BL.css('--screen'); c.lineWidth = (o.width || 1.5) + 2; c.beginPath(); path(c); c.stroke();
    c.strokeStyle = o.color || BL.css('--screen-accent'); c.lineWidth = o.width || 1.5; c.beginPath(); path(c); c.stroke();
    c.restore();
  };
  // mapBar(s, map, { min, max, ticks, label }): the colour scale of a map at the right-hand edge of its stage, in the margin that
  // mapPad() keeps free for it, so nothing of the map is covered. mapPad(rest) is the stage's pad: right and top for the bar and
  // its name, following the text size; rest is { l, b } for the other two sides, b a number or a function.
  M.mapPad = rest => { const px = UI().px, r = rest || {}; return { l: r.l || 6, get r() { return px(38) + 26; }, get t() { return px(12) + 14; }, get b() { return typeof r.b === 'function' ? r.b() : r.b || 6; } }; };
  M.mapBar = function (s, map, o) {
    const px = UI().px, t = px(12) + 20;
    s.colorBar(map, { x: s.w - px(38) - 18, y: t, w: 12, h: Math.max(60, Math.min(180, s.h - t - 16)), min: o.min, max: o.max, ticks: o.ticks });
    s.text(o.label, s.w - 6, px(12) + 2, { align: 'right', halo: false, color: BL.css('--screen-dim') });
  };
  // playLook(button, playing): a Play button shows what a press does now, in its word and in its icon
  M.playLook = (b, on) => { b.setLabel(on ? 'Pause' : 'Play', on ? 'pause' : 'play'); const old = b.querySelector('.ui-icon'); if (old && old.parentNode) old.parentNode.replaceChild(UI().icon(on ? 'pause' : 'play', { size: 16 }), old); };
  // transport(wb, ctx, { id, unit, unitLabel, total, count, set(n), rate, onStop }): Play (the page's main action), one step,
  // eight steps and back to the start, for a set-up that fills k-space line by line. It plays at rate() lines a second while the
  // stage is in view and motion is on; with motion off Play is aria-disabled and the status line says what to use instead.
  M.transport = function (wb, ctx, o) {
    const ui = UI(), T = { playing: false };
    let L = null, last = 0, carry = 0;
    const play = ui.button({ id: o.id + '-play', label: 'Play', icon: 'play', kind: 'primary', onClick: () => T.toggle() });
    const jump = n => { T.stop(); o.set(o.count() + n); };
    wb.own(play);
    wb.own(ui.button({ id: o.id + '-stepline', label: 'One line', icon: 'step', kind: 'quiet', onClick: () => jump(1) }));
    wb.own(ui.button({ id: o.id + '-step8', label: 'Eight lines', icon: 'chevrons-right', kind: 'quiet', onClick: () => jump(8) }));
    wb.own(ui.button({ id: o.id + '-reset', label: 'Clear', icon: 'reset', kind: 'quiet', title: 'Take every line away again', onClick: () => { T.stop(); o.set(0); } }));
    T.still = () => ui.reduced() || ui.motionPaused();
    const hint = () => wb.status(T.still() ? 'Motion is off. Use One line or Eight lines, or the share of the lines in the dock.' : o.hint);
    const paint = () => { const off = T.still(); if (off) { play.setAttribute('aria-disabled', 'true'); play.setAttribute('data-kit-off', 'true'); } else { play.removeAttribute('aria-disabled'); play.removeAttribute('data-kit-off'); } };
    T.stop = function (done) {
      if (!T.playing) return;
      T.playing = false; last = 0; if (L) { L.off(); L = null; }
      M.playLook(play, false); wb.busy(false, { done: !!done, say: done && o.say ? o.say() : undefined }); paint(); hint();
    };
    T.toggle = function () {
      if (T.playing) { T.stop(); return; }
      if (T.still()) { hint(); ui.announce('Motion is off. Use One line or Eight lines instead.'); return; }
      if (o.count() >= o.total()) o.set(0);
      T.playing = true; last = 0; carry = 0; M.playLook(play, true);
      wb.busy(true, { label: 'Filling k-space', value: o.count(), max: o.total(), stop: true });
      ui.animates();
      L = ui.loop(ts => {
        if (!T.playing) return;
        if (last) {
          carry += Math.min(0.25, (ts - last) / 1000) * o.rate();
          const whole = Math.floor(carry);
          if (whole > 0) { carry -= whole; o.set(o.count() + whole); if (o.count() >= o.total()) { T.stop(true); return; } wb.busy(true, { value: o.count(), max: o.total() }); }
        }
        last = ts;
      }, { host: wb.stageEl });
    };
    ctx.own(() => { T.playing = false; if (L) L.off(); });
    ctx.own(ui.onMotion(() => { if (T.still()) T.stop(); paint(); hint(); }));
    paint(); hint();
    T.play = play;
    return T;
  };

  // ================================================================ shared helpers: the picture (image and k-space displays)
  function picture(host, o, mode) {
    o = o || {};
    const ui = UI(), id = o.id || SEC + '-pic-' + (++seqN), isK = mode === 'kspace', name = o.label || (isK ? 'k-space, log magnitude' : 'Image');
    const canvas = h('canvas', { id: id + '-canvas' });
    const read = o.readout === false ? null : h('span', { class: 'mrphys-readout is-hint', id: id + '-readout', text: isK ? 'Tap or point to read a line' : 'Tap or point to read a pixel' });
    const el = h('div', { class: 'mrphys-pic', id: id }, canvas, read);
    const P = { el: el, canvas: canvas, read: read, id: id, data: null, nx: 0, ny: 0, dx: 1, dy: 1, lo: 0, hi: 1, ref: 1, at: null, maskArr: null, maskCols: false, rowsArr: [], raw: null };
    if (read && o.empty) read.hidden = true;                      // no picture yet: nothing to point at
    if (host) host.appendChild(el);
    const map = ui.colormap(o.map || 'gray');
    let drag = null, ctl = null;
    // the name stays the same; the state sentence (what is shown now, and the pixel read) is the stage's description
    const describe = () => {
      if (!P.data) return o.empty || 'Nothing to show yet.';
      const base = o.describe ? o.describe(P) : isK ? P.ny + ' lines of ' + P.nx + ' points, brightest at the centre' + (P.maskArr ? '; ' + Array.from(P.maskArr).filter(Boolean).length + ' lines acquired' : '') + '.' : P.nx + ' by ' + P.ny + ' pixels, ' + fmt.fix(P.nx * P.dx, 0) + ' by ' + fmt.fix(P.ny * P.dy, 0) + ' mm.';
      return base + (isK ? '' : ' Window ' + f(P.hi - P.lo) + ', level ' + f((P.hi + P.lo) / 2) + '.') + (P.at && read ? ' Read: ' + read.textContent : '');
    };
    // the margins hold the grey or colour scale (right) and the scale bar with the window (below), so nothing lies on the picture
    const PAD = { l: 6, t: 10, get r() { return ui.px(38) + 24; }, get b() { return ui.px(12) + 26; } };
    const st = ui.stage(canvas, { world: { x0: 0, x1: 1, y0: 0, y1: 1 }, aspect: o.aspect || 1, minH: o.minH || 160, maxH: o.maxH || 760, pad: o.pad === undefined ? PAD : o.pad,
      label: name, keys: 'Arrow keys read a ' + (isK ? 'point' : 'pixel') + ', Shift ten at a time; plus and minus zoom.', describe: describe,
      draw: (c, s) => draw(c, s), onPointer: (kind, w, ev) => pointer(kind, w, ev), onKey: ev => key(ev) });
    P.stage = st;
    const box = (s, i0, j0, i1, j1) => { const a = s.toScreen(i0 * P.dx, j0 * P.dy), b = s.toScreen(i1 * P.dx, j1 * P.dy); return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; };
    const lineBox = (s, j) => (P.maskCols ? box(s, j, 0, j + 1, P.ny) : box(s, 0, j, P.nx, j + 1));
    function draw(c, s) {
      if (!P.data) { s.text(o.empty || 'Nothing to show yet', s.w / 2, s.h / 2, { align: 'center', baseline: 'middle', color: BL.css('--screen-dim') }); return; }
      s.image({ nx: P.nx, ny: P.ny, x0: P.dx / 2, y0: P.dy / 2, dx: P.dx, dy: P.dy, v: P.data }, map, { min: P.lo, max: P.hi, smooth: false });
      if (isK && P.maskArr) {
        c.save(); c.fillStyle = BL.css('--screen'); c.globalAlpha = 0.72;
        const n = P.maskCols ? P.nx : P.ny;
        for (let j = 0; j < n; j++) if (!P.maskArr[j]) { const b = lineBox(s, j); c.fillRect(b[0], b[1], b[2], b[3]); }
        c.restore();
      }
      if (isK) for (const j of P.rowsArr) { const b = lineBox(s, j); M.outline(c, k => k.rect(b[0] + 0.5, b[1] + 0.5, Math.max(1, b[2] - 1), Math.max(1, b[3] - 1))); }
      if (P.at) { const b = box(s, P.at[0], P.at[1], P.at[0] + 1, P.at[1] + 1); M.outline(c, k => k.rect(b[0] - 1.5, b[1] - 1.5, Math.max(3, b[2]) + 3, Math.max(3, b[3]) + 3)); }
      if (o.pad === undefined) margins(c, s); else if (!isK && o.scaleBar !== false && P.dx > 0) s.scaleBar({ unit: 'mm' });
      if (o.overlay) { try { o.overlay(c, s, P); } catch (e) { console.error(e); } }
    }
    function margins(c, s) {
      const a = s.toScreen(0, 0), b = s.toScreen(P.nx * P.dx, P.ny * P.dy), R = s.w - PAD.r, B = s.h - PAD.b, L = Math.max(PAD.l, a[0]), r = Math.min(R, b[0]), t = Math.max(PAD.t, a[1]), y = Math.min(B, b[1]), dim = BL.css('--screen-dim');
      // a picture that has been zoomed in runs under the margins: they are painted again first
      if (b[0] > R + 1 || b[1] > B + 1) { c.save(); c.fillStyle = BL.css('--screen'); c.fillRect(R, 0, PAD.r, s.h); c.fillRect(0, B, s.w, PAD.b); c.restore(); }
      s.colorBar(map, { x: r + 8, y: t, w: 10, h: Math.max(40, Math.min(180, y - t)), min: P.lo, max: P.hi, ticks: isK ? [] : [P.lo, P.hi] });
      const base = y + ui.px(12) + 18;
      if (isK) { s.text('kx across, ky up. Log scale', L, base - 6, { halo: false, color: dim }); return; }
      let x = L;
      if (o.scaleBar !== false && P.dx > 0) x = L + s.len(s.scaleBar({ unit: 'mm', x: L, y: base, maxPx: Math.min(110, (r - L) * 0.4) })) + 14;
      const txt = 'W ' + f(P.hi - P.lo) + '  L ' + f((P.hi + P.lo) / 2);
      if (s.textWidth(txt, { mono: true }) < r - x) s.text(txt, r, base, { align: 'right', mono: true, halo: false, color: dim });
    }
    function pixelOf(w) { const i = Math.floor(w[0] / P.dx), j = Math.floor(w[1] / P.dy); return i >= 0 && j >= 0 && i < P.nx && j < P.ny ? [i, j] : null; }
    function pointer(kind, w, ev) {
      if (!P.data) return false;
      if (kind === 'down' && ev && ev.shiftKey) { drag = { x: ev.clientX, y: ev.clientY, lo: P.lo, hi: P.hi }; return true; }
      if (kind === 'move' && drag) {
        const span = (drag.hi - drag.lo) || 1, wdt = Math.max(span * 0.01, span * Math.exp((ev.clientX - drag.x) / 200)), lev = (drag.lo + drag.hi) / 2 - (ev.clientY - drag.y) / 200 * span;
        P.setWindow(lev - wdt / 2, lev + wdt / 2); return true;
      }
      if (kind === 'up') { drag = null; return true; }
      if (kind === 'hover' || kind === 'down') { const p = pixelOf(w); if (p) P.probe(p[0], p[1]); }
      return false;
    }
    function key(ev) {
      if (!P.data || !/^Arrow/.test(ev.key)) return false;
      const d = ev.shiftKey ? 10 : 1, p = P.at ? P.at.slice() : [P.nx >> 1, P.ny >> 1];
      if (ev.key === 'ArrowLeft') p[0] -= d; if (ev.key === 'ArrowRight') p[0] += d; if (ev.key === 'ArrowUp') p[1] -= d; if (ev.key === 'ArrowDown') p[1] += d;
      P.probe(Math.max(0, Math.min(P.nx - 1, p[0])), Math.max(0, Math.min(P.ny - 1, p[1])));
      if (read) ui.announceResults(read.textContent);
      return true;
    }
    const f = v => (o.format ? o.format(v) : fmt.sig(v, 3));
    P.valueAt = (i, j) => (P.data && i >= 0 && j >= 0 && i < P.nx && j < P.ny ? P.data[j * P.nx + i] : NaN);
    P.probe = function (i, j) {
      if (!P.data) return;
      P.at = [i, j];
      if (read) {
        read.classList.remove('is-hint');
        if (isK) {
          const kx = i - (P.nx >> 1), ky = (P.ny >> 1) - j, raw = P.raw ? Math.hypot(P.raw.re[j * P.nx + i], P.raw.im[j * P.nx + i]) : NaN;
          const kxs = o.dk ? fmt.sig(kx * o.dk, 3) + ' 1/mm' : String(kx), kys = o.dk ? fmt.sig(ky * o.dk, 3) + ' 1/mm' : String(ky);
          read.textContent = 'kx ' + kxs + ', ky ' + kys + ' (line ' + (P.maskCols ? i : j) + (P.maskArr ? (P.maskArr[P.maskCols ? i : j] ? ', acquired' : ', not acquired') : '') + '): magnitude ' + (isFinite(raw) ? fmt.sig(raw, 3) : '-') + ', log display ' + fmt.sig(P.valueAt(i, j), 3);
        } else {
          read.textContent = 'x ' + fmt.fix((i + 0.5) * P.dx, 1) + ' mm, y ' + fmt.fix((j + 0.5) * P.dy, 1) + ' mm (pixel ' + i + ', ' + j + '): ' + f(P.valueAt(i, j)) + (o.unit ? ' ' + o.unit : '');
        }
      }
      st.redraw();
    };
    P.setWindow = function (lo, hi) { if (!(hi > lo)) hi = lo + 1e-12; P.lo = lo; P.hi = hi; syncCtl(); st.redraw(); };
    P.window = () => ({ lo: P.lo, hi: P.hi });
    P.auto = function () { if (!P.data) return; const w = isK ? { lo: 0, hi: maxOf(P.data) || 1 } : M.autoWindow(P.data); P.ref = Math.max(Math.abs(w.hi), Math.abs(w.lo)) || 1; P.setWindow(w.lo, w.hi); };
    function maxOf(a) { let m = -Infinity; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; }
    function syncCtl() { if (!ctl) return; ctl.ww.value = 100 * (P.hi - P.lo) / P.ref; ctl.wl.value = 100 * (P.hi + P.lo) / 2 / P.ref; }
    // clear(): back to the empty state (o.empty says what to do), with no scale, no scale bar and no pointer hint
    P.clear = function () { P.data = null; P.at = null; if (read) read.hidden = true; st.redraw(); return P; };
    P.set = function (img, a, b) {
      if (read) read.hidden = false;
      if (isK) {
        const nx = a || img.nx, ny = b || img.ny, L = new Float32Array(nx * ny);
        let mx = 0; for (let i = 0; i < nx * ny; i++) { const m = Math.hypot(img.re[i], img.im ? img.im[i] : 0); L[i] = m; if (m > mx) mx = m; }
        const s = mx * (o.floor || 1e-4) || 1;
        for (let i = 0; i < L.length; i++) L[i] = Math.log(1 + L[i] / s);
        P.raw = { re: img.re, im: img.im || new Float32Array(nx * ny) }; P.data = L; P.nx = nx; P.ny = ny; P.dx = 1; P.dy = 1;
      } else {
        P.data = img.data; P.nx = img.nx; P.ny = img.ny; P.dx = img.dx > 0 ? img.dx : 1; P.dy = img.dy > 0 ? img.dy : P.dx;
      }
      st.setWorld({ x0: 0, x1: P.nx * P.dx, y0: 0, y1: P.ny * P.dy });
      if (P.at && (P.at[0] >= P.nx || P.at[1] >= P.ny)) P.at = null;
      const keepW = (a && a.keepWindow) || (img && img.keepWindow);
      if (!keepW || !(P.hi > P.lo)) P.auto(); else st.redraw();
      if (P.at) P.probe(P.at[0], P.at[1]);
      return P;
    };
    P.mask = function (m) { P.maskArr = m || null; st.redraw(); return P; };
    P.cols = function (on) { P.maskCols = !!on; st.redraw(); return P; };
    P.rows = function (list) { P.rowsArr = Array.isArray(list) ? list.slice() : []; st.redraw(); return P; };
    P.controls = function (c) {
      c = c || {};
      const pre = c.idPrefix || id;
      const ww = ui.slider({ id: pre + '-ww', label: 'Window width', unit: '%', min: 1, max: 200, step: 1, value: 100, onChange: v => { const lev = (P.lo + P.hi) / 2, w = v / 100 * P.ref; P.setWindow(lev - w / 2, lev + w / 2); } });
      const wl = ui.slider({ id: pre + '-wl', label: 'Window level', unit: '%', min: -50, max: 150, step: 1, value: 50, onChange: v => { const w = P.hi - P.lo, lev = v / 100 * P.ref; P.setWindow(lev - w / 2, lev + w / 2); } });
      const auto = ui.button({ id: pre + '-auto', label: 'Auto window', icon: 'contrast', size: 'small', onClick: () => P.auto() });
      ctl = { ww: ww, wl: wl };
      syncCtl();
      return h('div', { class: 'mrphys-wl', id: pre + '-wl-box' }, ww, wl, auto, h('p', { class: 'ui-hint', text: 'Both are per cent of the reference, the bright end of the automatic window. Shift and drag on the picture also sets the window.' }));
    };
    P.redraw = () => st.redraw();
    P.destroy = function () { st.destroy(); ctl = null; };
    return P;
  }
  M.imageView = (host, o) => picture(host, o, 'image');
  M.kspaceView = (host, o) => picture(host, o, 'kspace');

  // ================================================================ shared helpers: the pulse-sequence timing diagram
  const ROWNAME = { rf: 'RF', gss: 'Slice', gpe: 'Phase', gro: 'Read', sig: 'Signal', adc: 'ADC' };
  M.seqDiagram = function (host, o) {
    o = o || {};
    const ui = UI(), id = o.id || SEC + '-seq-' + (++seqN), rows = o.rows || ['rf', 'gss', 'gpe', 'gro', 'sig'], names = Object.assign({}, ROWNAME, o.names || {}), px = ui.px;
    const canvas = h('canvas', { id: id + '-canvas' });
    const el = h('div', { class: 'mrphys-pic mrphys-seq', id: id }, canvas);
    if (host) host.appendChild(el);
    const D = { el: el, canvas: canvas, data: { duration: 10, items: [] }, hi: [], t: null, layout: null }, name = o.label || 'Pulse-sequence timing diagram';
    // the bottom margin holds the tick labels and, on a line of its own below them, the axis title (so they never meet); the
    // margins follow the text size. On the stage (o.fill) the rows share the height of the pane.
    const st = ui.stage(canvas, { world: { x0: 0, x1: 10, y0: 0, y1: rows.length }, stretch: true, zoom: false, height: () => (o.fill ? 760 : o.height || rows.length * px(38) + px(46) + 16), minH: 140, maxH: o.fill ? 760 : 620,
      pad: { get l() { return px(46) + 14; }, r: 14, get t() { return px(12) + 6; }, get b() { return px(34) + 14; } }, label: name, describe: () => describe(), draw: (c, s) => draw(c, s) });
    D.stage = st;
    const lit = it => D.hi.length && (D.hi.indexOf(it.key) >= 0 || D.hi.indexOf(it.row) >= 0);
    function draw(c, s) {
      const d = D.data, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), line = BL.css('--screen-line'), hot = BL.css('--screen-accent');
      rows.forEach((r, k) => {
        const y = s.toScreen(0, k + 0.5)[1];
        c.save(); c.strokeStyle = line; c.lineWidth = 1; c.beginPath(); c.moveTo(s.toScreen(0, 0)[0], Math.round(y) + 0.5); c.lineTo(s.toScreen(d.duration, 0)[0], Math.round(y) + 0.5); c.stroke(); c.restore();
        s.text(names[r] || r, 8, y, { size: 12, weight: D.hi.indexOf(r) >= 0 ? 600 : undefined, baseline: 'middle', color: D.hi.indexOf(r) >= 0 ? hot : dim, halo: false });
      });
      const ry = Math.abs(s.toScreen(0, 1)[1] - s.toScreen(0, 0)[1]) * 0.4 || 16, labels = [];
      for (const it of d.items) {
        const k = rows.indexOf(it.row); if (k < 0) continue;
        const y0 = s.toScreen(0, k + 0.5)[1], x0 = s.toScreen(it.t0, 0)[0], x1 = s.toScreen(it.t1, 0)[0], A = (it.amp === undefined ? 1 : it.amp) * ry, on = lit(it);
        c.save(); c.strokeStyle = on ? hot : ink; c.fillStyle = on ? hot : ink; c.globalAlpha = D.hi.length && !on ? 0.45 : 1; c.lineWidth = on ? 2 : 1.5; c.lineJoin = 'round';
        const W = x1 - x0;
        c.beginPath();
        if (it.kind === 'sinc' || it.kind === 'echo') {
          const L = it.lobes || (it.kind === 'echo' ? 4 : 2);
          for (let q = 0; q <= 48; q++) { const u = q / 48, x = L * (2 * u - 1), sn = Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x), env = it.kind === 'echo' ? Math.exp(-Math.pow(2.2 * (2 * u - 1), 2)) * Math.cos(Math.PI * 6 * (2 * u - 1)) : sn; const px = x0 + u * W, py = y0 - A * env; if (q) c.lineTo(px, py); else c.moveTo(px, py); }
          c.stroke();
        } else if (it.kind === 'fid') {
          for (let q = 0; q <= 64; q++) { const u = q / 64, px = x0 + u * W, py = y0 - A * Math.exp(-3 * u) * Math.cos(Math.PI * 10 * u); if (q) c.lineTo(px, py); else c.moveTo(px, py); }
          c.stroke();
        } else if (it.kind === 'trap' || it.kind === 'table') {
          const rmp = Math.min(W * 0.2, Math.max(2, W * 0.12));
          const trap = a => { c.moveTo(x0, y0); c.lineTo(x0 + rmp, y0 - a); c.lineTo(x1 - rmp, y0 - a); c.lineTo(x1, y0); };
          if (it.kind === 'table') { const nS = it.steps || 7; for (let q = 0; q < nS; q++) trap(A * (2 * q / (nS - 1) - 1)); c.globalAlpha *= 0.85; c.stroke(); }
          else { trap(A); c.globalAlpha *= 0.25; c.closePath(); c.fill(); c.globalAlpha = D.hi.length && !on ? 0.45 : 1; c.beginPath(); trap(A); c.stroke(); }
        } else if (it.kind === 'adc') {
          c.setLineDash([4, 3]); c.strokeRect(x0, y0 - ry * 0.55, W, ry * 1.1); c.setLineDash([]);
        } else {
          c.rect(x0, Math.min(y0, y0 - A), Math.max(1, W), Math.abs(A)); c.globalAlpha *= 0.3; c.fill(); c.globalAlpha = D.hi.length && !on ? 0.45 : 1; c.stroke();
        }
        c.restore();
        if (it.label && (on || it.showLabel)) labels.push({ text: it.label, cx: (x0 + x1) / 2, y: y0 - Math.abs(A) - 6, color: on ? hot : dim });
      }
      for (const m of d.marks || []) {
        const x = s.toScreen(m.t, 0)[0];
        c.save(); c.strokeStyle = dim; c.setLineDash([2, 3]); c.beginPath(); c.moveTo(Math.round(x) + 0.5, s.toScreen(0, 0)[1]); c.lineTo(Math.round(x) + 0.5, s.toScreen(0, rows.length)[1]); c.stroke(); c.restore();
        if (m.label) s.text(m.label, x + 3, s.toScreen(0, 0)[1] + px(12), { color: dim });
      }
      const yb = s.toScreen(0, rows.length)[1] + 10;
      for (const sp of d.spans || []) s.dim(s.toScreen(sp.t0, 0)[0], yb, s.toScreen(sp.t1, 0)[0], yb, sp.label || '', { color: dim, textColor: ink, labelGap: px(6) + 6 });
      const axisY = s.toScreen(0, rows.length)[1], xL = s.toScreen(0, 0)[0], xR = s.toScreen(d.duration, 0)[0], L = { labels: [], cursor: null, title: null, axisY: axisY, tickBottom: axisY + 9 + px(12) };
      if (d.axis !== false && !(d.spans && d.spans.length)) {
        s.axis({ edge: 'bottom', from: 0, to: d.duration, at: rows.length, color: dim });
        const tt = 'Time (ms)', tw = s.text(tt, xR, L.tickBottom + 4 + px(12), { align: 'right', color: dim, halo: false });
        L.title = { x0: xR - tw, x1: xR, y0: L.tickBottom + 4, y1: L.tickBottom + 4 + px(12) };
      }
      if (d.note && s.textWidth(d.note) < s.w - 16) s.text(d.note, s.w - 8, px(12), { align: 'right', color: dim });
      let cx = null;
      if (D.t !== null && isFinite(D.t)) {
        cx = s.toScreen(D.t, 0)[0]; L.cursor = cx;
        M.outline(c, k => { k.moveTo(Math.round(cx) + 0.5, s.toScreen(0, 0)[1]); k.lineTo(Math.round(cx) + 0.5, axisY); });
      }
      // item labels last: kept inside the plot, and moved beside the time cursor when they would sit on it
      for (const lb of labels) {
        const tw = s.textWidth(lb.text);
        let x0 = Math.max(xL, Math.min(lb.cx - tw / 2, Math.max(xL, xR - tw)));
        if (cx !== null && x0 < cx + 5 && x0 + tw > cx - 5) x0 = cx + 6 + tw <= Math.max(xR, s.w - 4) ? cx + 6 : Math.max(2, cx - 6 - tw);
        s.text(lb.text, x0, lb.y, { align: 'left', color: lb.color });
        L.labels.push({ text: lb.text, x0: x0, x1: x0 + tw, y: lb.y });
      }
      D.layout = L;
    }
    // the state sentence of the stage: the rows, what is highlighted and where the cursor stands
    function describe() {
      const d = D.data, lits = d.items.filter(lit).map(it => it.label || it.key).filter(Boolean);
      return 'Rows ' + rows.map(r => names[r] || r).join(', ') + '; ' + fmt.sig(d.duration, 3) + ' ms shown' +
        (lits.length ? '; highlighted: ' + lits.join(', ') : '') + (D.t !== null ? '; cursor at ' + fmt.sig(D.t, 3) + ' ms' : '') + (d.note ? '. ' + d.note : '') + '.';
    }
    D.set = function (seq) { D.data = Object.assign({ duration: 10, items: [] }, seq || {}); st.setWorld({ x0: 0, x1: D.data.duration || 1, y0: 0, y1: rows.length }); return D; };
    D.highlight = function (keys) { D.hi = Array.isArray(keys) ? keys.slice() : keys ? [keys] : []; st.redraw(); return D; };
    D.cursor = function (t) { D.t = t === null || t === undefined ? null : +t; st.redraw(); return D; };
    D.seq = () => D.data;
    D.redraw = () => st.redraw();
    D.destroy = () => st.destroy();
    return D;
  };
  // schematic sequences for the diagram (times in ms; the drawing is to scale in time unless note says otherwise)
  function seBlock(t90, TE, w, items, refocus) {
    const r = w * 0.25, half = TE / 2, ro = Math.max(w, Math.min(TE * 0.45, half)), lobe = Math.max(w * 0.6, Math.min(half - w - r, TE * 0.18));
    items.push({ row: 'rf', t0: t90 - w / 2, t1: t90 + w / 2, kind: 'sinc', amp: 0.7, key: 'rf90', label: refocus ? '90°' : 'Excitation' });
    items.push({ row: 'gss', t0: t90 - w / 2 - r, t1: t90 + w / 2 + r, kind: 'trap', amp: 0.6, key: 'ss', label: 'Slice select' });
    items.push({ row: 'gss', t0: t90 + w / 2 + r, t1: t90 + w / 2 + r + w * 0.6, kind: 'trap', amp: -0.6, key: 'ssr', label: 'Slice rephase' });
    const pe0 = t90 + w / 2 + r + w * 0.6, pe1 = pe0 + lobe;
    items.push({ row: 'gpe', t0: pe0, t1: pe1, kind: 'table', amp: 0.7, key: 'pe', label: 'Phase encode', steps: 7 });
    items.push({ row: 'gro', t0: pe0, t1: pe1, kind: 'trap', amp: refocus ? 0.5 : -0.5, key: 'rop', label: 'Read prephase' });
    if (refocus) {
      items.push({ row: 'rf', t0: t90 + half - w / 2, t1: t90 + half + w / 2, kind: 'sinc', amp: 1, key: 'rf180', label: '180°' });
      items.push({ row: 'gss', t0: t90 + half - w / 2 - r, t1: t90 + half + w / 2 + r, kind: 'trap', amp: 0.6, key: 'ss', label: 'Slice select' });
    }
    items.push({ row: 'gro', t0: t90 + TE - ro / 2 - r, t1: t90 + TE + ro / 2 + r, kind: 'trap', amp: 0.5, key: 'ro', label: 'Read (frequency encode)' });
    items.push({ row: 'sig', t0: t90 + TE - ro / 2, t1: t90 + TE + ro / 2, kind: 'echo', amp: 0.8, key: 'echo', label: 'Echo' });
    items.push({ row: 'sig', t0: t90 + TE - ro / 2, t1: t90 + TE + ro / 2, kind: 'adc', key: 'adc', label: 'Sampling' });
    return t90 + TE + ro / 2 + r;
  }
  M.seq = {
    spinEcho(o) {
      o = o || {}; const TE = o.TE || 20, w = Math.max(0.8, Math.min(3, TE * 0.12)), t90 = w / 2 + 0.5, items = [];
      const end = seBlock(t90, TE, w, items, true);
      return { duration: end + w, items: items, spans: [{ t0: t90, t1: t90 + TE, label: 'TE ' + fmt.sig(TE, 3) + ' ms' }], note: o.TR ? 'TR ' + fmt.sig(o.TR, 4) + ' ms (the next excitation is off the right edge)' : '' };
    },
    gradientEcho(o) {
      o = o || {}; const TE = o.TE || 5, w = Math.max(0.4, Math.min(2, TE * 0.25)), t90 = w / 2 + 0.5, items = [];
      const end = seBlock(t90, TE, w, items, false);
      items[0].label = (o.flip !== undefined ? fmt.sig(o.flip, 3) + '°' : 'Small flip') + ' pulse';
      items.push({ row: 'gss', t0: end, t1: end + w * 1.5, kind: 'trap', amp: 0.8, key: 'spoil', label: 'Spoiler' });
      return { duration: end + w * 2, items: items, spans: [{ t0: t90, t1: t90 + TE, label: 'TE ' + fmt.sig(TE, 3) + ' ms' }], note: o.TR ? 'TR ' + fmt.sig(o.TR, 4) + ' ms' : '' };
    },
    inversionRecovery(o) {
      o = o || {}; const TE = o.TE || 20, TI = o.TI || 500, w = Math.max(0.8, Math.min(3, TE * 0.12)), items = [], tInv = w / 2 + 0.5, gap = Math.max(3 * w, TE * 0.6), t90 = tInv + gap;
      items.push({ row: 'rf', t0: tInv - w / 2, t1: tInv + w / 2, kind: 'sinc', amp: 1, key: 'rfinv', label: '180° inversion' });
      items.push({ row: 'gss', t0: tInv - w / 2 - w * 0.25, t1: tInv + w / 2 + w * 0.25, kind: 'trap', amp: 0.6, key: 'ss', label: 'Slice select' });
      const end = seBlock(t90, TE, w, items, true);
      return { duration: end + w, items: items, axis: false, spans: [{ t0: tInv, t1: t90, label: 'TI ' + fmt.sig(TI, 4) + ' ms (not to scale)' }, { t0: t90, t1: t90 + TE, label: 'TE ' + fmt.sig(TE, 3) + ' ms' }],
        note: 'Schematic: TI is shortened to fit' + (o.TR ? '; TR ' + fmt.sig(o.TR, 4) + ' ms' : '') };
    },
  };

  // ================================================================ reading references used across the lab (from the notes of 7 Dec 2026)
  BL.addRefs({
    codata2022: { kind: 'report', free: true, cite: 'CODATA 2022 recommended values of the fundamental physical constants, published by NIST (physics.nist.gov/constants): proton gyromagnetic ratio over 2 pi, in MHz/T.' },
    baselice2014: { kind: 'paper', free: true, cite: 'Baselice F, Ferraioli G, Grassia A, Pascazio V (2014). Optimal configuration for relaxation times estimation in complex spin echo imaging. Sensors 14, 2182.' },
    acrphantom2022: { kind: 'report', free: true, cite: 'American College of Radiology. Large and Medium Phantom Test Guidance for the ACR MRI Accreditation Program (document dated 19 October 2022).' },
    mhra2026: { kind: 'report', free: true, cite: 'Medicines and Healthcare products Regulatory Agency (2026). Safety Guidelines for Magnetic Resonance Imaging Equipment in Clinical Use, 5th edition (30 July 2026).' },
    acrmrsafety2024: { kind: 'report', free: true, cite: 'American College of Radiology (2024). ACR Manual on MR Safety, 2024 edition.' },
    qibadwi2022: { kind: 'protocol', free: true, cite: 'RSNA Quantitative Imaging Biomarkers Alliance (2022). MR diffusion-weighted imaging (DWI/ADC) Profile, Clinically Feasible version, 15 December 2022.' },
  });

  // ================================================================ styles: tokens only (classes prefixed mrphys-)
  // Every part's page uses these; a part's own block holds only what no other part has.
  BL.addStyle(SEC, ':root{--mrp-wm:var(--screen-ink);--mrp-gm:color-mix(in srgb,var(--ss4) 35%,var(--screen-dim));--mrp-csf:var(--ss1);--mrp-fat:color-mix(in srgb,var(--ss2) 45%,var(--screen-ink));--mrp-muscle:var(--ss2);--mrp-lesion:var(--ss4);' +
    '--mrp-bone:var(--screen-dim);--mrp-fill:color-mix(in srgb,var(--ss3) 60%,var(--screen-ink));--mrp-feature:var(--screen-ctl);--mrp-air:var(--screen)}' +
    Object.keys(TCOL).map(k => '.mrphys-sw[data-tissue="' + k + '"]{background:var(--mrp-' + k + ')}').join('') +
    '.mrphys-sw{display:inline-block;width:var(--sp-3);height:var(--sp-3);border-radius:var(--r-xs);border:1px solid var(--line-ctl);flex:none;vertical-align:middle}' +
    // the overview
    '.mrphys-ov-wide{display:grid;gap:var(--sp-4);min-width:0}.mrphys-path{list-style:none;margin:0;padding:0}.mrphys-path>li{min-width:0;display:grid}.mrphys-path>li>.item{height:100%}' +
    '.mrphys-step-n{flex:none;display:grid;place-items:center;min-width:var(--sp-5);height:var(--sp-5);border:1px solid var(--line-ctl);border-radius:var(--r-xs);font:var(--w-num) var(--t-s)/var(--lh-head) var(--font-m);color:var(--ink-2)}' +
    '.mrphys-step.is-seen .mrphys-step-n{border-color:var(--accent);color:var(--accent)}.mrphys-step.is-missing .item{color:var(--ink-3)}' +
    '.mrphys-start-t{margin:0 0 var(--sp-1);font-size:var(--t-m);font-weight:var(--w-head)}.mrphys-start-p{margin:0;color:var(--ink-2);font-size:var(--t-s)}' +
    '.mrphys-ref{font-size:var(--t-s)}.mrphys-note{color:var(--ink-3);font-size:var(--t-xs)}.mrphys-also{margin:0;padding-left:var(--sp-4)}.mrphys-also a{display:inline-flex;align-items:center;min-height:24px}' +
    // on the overview the two pictures are lower than on a part's page, so that the first of the nine parts show under them
    '#view:is([data-tier="wide"],[data-tier="expanded"]) #mrphys-lab[data-part="overview"] .wb-stage-body.has-panes{height:min(var(--stage-h),max(240px,36vh))}' +
    // a part's page
    // the part's name stands on one line before its purpose; on a phone the tab row under it already names the part
    '#mrphys-lab .wb-subtitle{flex:none;white-space:nowrap}#view[data-tier="compact"] #mrphys-lab .wb-subtitle{display:none}' +
    // the first view at 1440 px: four read-outs in the first row, wide enough for a one-line name and value, and the dock at the
    // width the kit gives the tier below, so the stage keeps half of the view beside ten part tabs
    '#view[data-tier="wide"] #mrphys-lab{--dock-w:264px}#mrphys-lab .wb-topics{margin-top:calc(var(--sp-2) - 2px)}' +
    // a tab row wider than the page leaves room for its arrows, so they stand beside the tabs and not on them
    '#mrphys-lab .wb-topics.is-cut .tabs{margin-right:var(--hit)}#mrphys-lab .wb-topics.is-cut-start .tabs{margin-left:var(--hit)}' +
    '#view:is([data-tier="wide"],[data-tier="expanded"]) #mrphys-lab .wb-tiles>.ui-tile:not(.lead){flex-basis:200px}#mrphys-lab .wb-tiles>.ui-tile{padding-bottom:var(--sp-2)}' +
    '#mrphys-lab .wb-tiles .ui-tile-label{flex-wrap:nowrap}' +
    // one picture at a time on a phone: its box keeps 240 px, and its title and read-out stand outside that height
    '#view[data-tier="compact"] #mrphys-lab .wb-stage-body.has-panes{--mrp-h:max(240px,calc(var(--stage-h) - 56px));height:auto;grid-template-rows:auto}#view[data-tier="compact"] #mrphys-lab .wb-pane-box{flex:none;height:var(--mrp-h)}#view[data-tier="compact"] #mrphys-lab .wb-pane-box:has(.mrphys-chart){height:auto;min-height:var(--mrp-h)}' +
    // a phone shows one picture at a time: the switch has their short names and a row of its own under the buttons, and the choice of
    // one, two or four side by side is left out
    '#view[data-tier="compact"] #mrphys-lab .wb-toolbar{flex-wrap:wrap}#view[data-tier="compact"] #mrphys-lab .wb-toolbar-end{order:1}#view[data-tier="compact"] #mrphys-lab .wb-pane-switch:not([hidden]){display:flex;order:9;flex:1 0 100%;min-width:0}#view[data-tier="compact"] #mrphys-lab .wb-pane-switch>*{flex:1 1 auto;justify-content:center}' +
    '#view[data-tier="compact"] #mrphys-lab .wb-pane[data-named]>.wb-pane-title:not(:has(.wb-pane-tools)){position:absolute;width:1px;height:1px;min-height:0;padding:0;overflow:hidden;clip:rect(0 0 0 0)}#view[data-tier="compact"] #mrphys-lab .wb-pane-tools{flex-wrap:nowrap;gap:0}#view[data-tier="compact"] #mrphys-lab-pane-layout{display:none}' +
    // the described state of a picture (for a screen reader) lies over the picture, so that it adds no height under it
    '#mrphys-lab .wb-pane-box .ui-stage-state{top:0}' +
    // a symbol in a tile's name keeps its own letters
    '.mrphys-sym{text-transform:none;letter-spacing:0;white-space:nowrap}' +
    '#view[data-tier="compact"] #mrphys-lab .wb-title-row{column-gap:var(--sp-2)}#view[data-tier="compact"] #mrphys-lab .ui-chips.setup>.ui-chips-open.setup-open{padding-inline:var(--sp-2);gap:var(--sp-1)}' +
    '#view[data-tier="medium"] #mrphys-lab .wb-toolbar-label,#view[data-tier="expanded"] #mrphys-lab[data-part="overview"] .wb-toolbar-label{display:none}' +
    '.mrphys-pn{display:flex;flex-wrap:wrap;justify-content:space-between;gap:var(--sp-2)}.mrphys-pn .btn{max-width:100%;white-space:normal;text-align:left}' +
    '.mrphys-pic{min-width:0}.mrphys-pic canvas,.mrphys-canvas{display:block;width:100%}.mrphys-chart{min-width:0}' +
    '.mrphys-readout{font-family:var(--font-m);font-size:var(--t-xs);color:var(--screen-ink);overflow-wrap:anywhere}.mrphys-readout.is-hint{font-family:var(--font-b);color:var(--screen-dim)}.mrphys-pic>.mrphys-readout{display:block;padding:var(--sp-1) var(--sp-3) var(--sp-2)}' +
    '.mrphys-stack{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--sp-3);justify-items:start;min-width:0}.mrphys-stack>*{max-width:100%;margin:0}.mrphys-stack>.ui-field,.mrphys-stack>.ui-predict,.mrphys-stack>.wide{justify-self:stretch}' +
    '.mrphys-wl{display:grid;gap:var(--sp-3);min-width:0}.mrphys-wl>.btn{justify-self:start}.mrphys-row{display:flex;flex-wrap:wrap;gap:var(--sp-2)}.mrphys-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:var(--sp-5)}.mrphys-pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:var(--sp-3)}.mrphys-fields{display:grid;gap:var(--sp-3);align-content:start;min-width:0}.mrphys-fields>*{margin:0;min-width:0}.mrphys-row.end{align-items:end;gap:var(--sp-3)}' +
    '.mrphys-legend{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:var(--sp-2) var(--sp-4);font-size:var(--t-s)}.mrphys-legend li{display:inline-flex;align-items:center;gap:var(--sp-2)}' +
    '.mrphys-legend-v{font-family:var(--font-m);color:var(--ink-2)}.mrphys-text{margin:0;font-size:var(--t-s);color:var(--ink-2)}' +
    '.mrphys-lims{margin:0;padding-left:var(--sp-4);font-size:var(--t-s);color:var(--ink-2)}.mrphys-lims li+li{margin-top:var(--sp-1)}' +
    '.mrphys-cite,.mrphys-typ{font-size:var(--t-xs);color:var(--ink-3)}.mrphys-typ{font-style:italic}.mrphys-lim-v{font-family:var(--font-m)}');
})();
