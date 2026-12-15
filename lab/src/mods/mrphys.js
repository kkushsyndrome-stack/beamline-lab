/* MR physics lab: the section "mrphys" (Imaging lab group, all three pathways), its overview and page tabs, and the shared
   drawing helpers every part uses (BL.mrphys), so the nine parts look like one instrument. The engine is BL.mr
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
       enter(wb, presetId, ctx) { ...build into wb.rail, wb.toolbar, wb.stage, wb.tiles, wb.panels...; return function leave() {}; }
     });

   - Preset ids begin with the part id and a hyphen and use a-z, 0-9 and hyphens. Every preset is registered for the section
     (BL.PRESETS.mrphys), so #mrphys-<preset> works from tutorials, missions and search. Mission ids: mrphys-<part>-<name>,
     section 'mrphys', preset '<preset id>'; the overview counts a part's missions by that id prefix.
   - Load order does not matter: this file also accepts parts pushed before it loaded. Read BL.mr, BL.mrphys and other
     registries inside functions only. A part that adds its own pure functions puts them under BL.mr.<part id>, created with
     BL.mr = BL.mr || {} (this file creates BL.mr at load, but a part file may sort before it).
   - The shell builds one BL.ui.workbench per part: id 'mrphys-<part>', eyebrow "MR physics lab, part n of 9", the part's own
     set-ups only as chips (ids mrphys-preset-<preset id>, links to #mrphys-<preset id>), the section's mission dock, the page
     tabs (ids mrphys-tab-<part>, and mrphys-tab-overview) under the page head, and previous and next links at the foot.
     The workbench owns these element ids, so a part must not use them for its controls: mrphys-<part>-title, -purpose,
     -purpose-more, -presets, -rail, -rail-body, -rail-toggle, -toolbar, -stage, -stage-body, -tiles, -panels, -about,
     -about-title, -about-more, -limits. Give controls ids such as mrphys-<part>-te, and CSS classes the prefix mrphys-.
   - enter(wb, presetId, ctx) is called once per visit. Every change of set-up, of part or of route is a new route, so the
     shell calls the returned leave() and then enter() again on a fresh page. presetId is null for a part with no presets.
     If enter throws, the shell shows a notice in the stage, logs the error and keeps the rest of the lab working.
   - wb is what BL.ui.workbench returns: { root, head, rail, railEl, stage, stageEl, toolbar, tiles, panels, about, aboutEl,
     chips, dock, setRail }.
   - ctx gives a part its saved state and navigation, and does the leave hygiene for it:
       ctx.part, ctx.n (1 to 9), ctx.total (9), ctx.preset (id or null), ctx.presetInfo ({ id, title, hint }), ctx.presets, ctx.wb
       ctx.get(key, def), ctx.set(key, value), ctx.state()   this part's saved values (JSON only), under the store key 'mrphys'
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
       const view = ctx.own(BL.mrphys.imageView(wb.stage, { id: 'mrphys-contrast-img', label: 'Head slice', unit: 'a.u.' }));
       view.set({ data: img, nx: 128, ny: 128, dx: ph.dx });          // Float32Array, row-major, row 0 at the top; dx in mm
       wb.rail.appendChild(BL.ui.group('Display', [view.controls()])); // window width and level sliders and an Auto button
     Also: view.setWindow(lo, hi), view.auto(), view.window() -> { lo, hi }, view.valueAt(i, j), view.probe(i, j), view.redraw().

   kspaceView(host, { id, label, floor = 1e-4, dk (1/mm per line, optional), readout = true, maxH, overlay })
     The log magnitude of centred k-space, log(1 + |k| / (floor x max|k|)), with lines not acquired dimmed and chosen lines
     outlined. Ids as imageView.
       const kv = ctx.own(BL.mrphys.kspaceView(wb.stage, { id: 'mrphys-kspace-k' }));
       kv.set(BL.mr.toKspace(img, 128, 128), 128, 128);               // { re, im } with the zero frequency at (nx/2, ny/2)
       kv.mask(BL.mr.lineMask(128, { R: 2 })); kv.rows([64]);           // dim the lines not acquired; outline line 64
     Also: kv.cols(true) when the mask runs along columns; kv.mask(null) and kv.rows([]) clear them.

   seqDiagram(host, { id, rows = ['rf', 'gss', 'gpe', 'gro', 'sig'], names, label, height })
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
  const SEC = 'mrphys', KEY = 'mrphys', TOTAL = 9;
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
    for (const p of collect().list) for (const s of p.presets) { const x = { id: s.id, title: s.title, part: p.id }; if (s.hint) x.hint = s.hint; all.push(x); }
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
  function makeCtx(part, preset, wb, n) {
    let alive = true;
    const owned = [], frames = new Set(), timers = new Set();
    const ctx = {
      section: SEC, part: part.id, n: n, total: TOTAL, preset: preset ? preset.id : null, presetInfo: preset ? { id: preset.id, title: preset.title, hint: preset.hint } : null,
      presets: part.presets.map(p => ({ id: p.id, title: p.title, hint: p.hint })), wb: wb,
      alive: () => alive,
      get(key, def) { const o = load().parts[part.id]; return o && o[key] !== undefined ? o[key] : def; },
      set(key, value) { const s = load(), o = Object.assign({}, s.parts[part.id]); if (value === undefined) delete o[key]; else o[key] = value; s.parts = Object.assign({}, s.parts); s.parts[part.id] = o; save(s); return value; },
      state() { return Object.assign({}, load().parts[part.id]); },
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

  // ================================================================ the view
  let V = null;
  M.current = () => (V ? { kind: V.kind, part: V.part || null, preset: V.preset || null, ctx: V.ctx || null } : null);
  BL.addSection('imaging', SEC, 'MR physics lab', 35, ['dimp', 'romp', 'hp']);
  BL.views[SEC] = {
    title: 'MR physics lab',
    enter(root, arg) {
      sync();
      const list = collect().list, r = M.resolve(arg);
      if (r.kind === 'part') buildPart(root, r, list); else buildOverview(root, r, list);
    },
    leave() {
      const v = V; V = null;
      if (!v) return;
      if (v.ctx) v.ctx._close(v.leave); else if (v.leave) { try { v.leave(); } catch (e) { console.error(e); } }
    },
  };

  function tabsFor(cur, list) {
    const items = [['overview', 'Overview']].concat(list.map(p => [p.id, p.tab || p.title]));
    const t = UI().tabs({ id: SEC + '-tab', label: 'Parts of the MR physics lab', items: items, value: cur, onChange: v => BL.go(v === 'overview' ? SEC : SEC + '-' + v) });
    const box = h('div', { class: 'mrphys-tabs', id: SEC + '-tabs' }, t);
    // ten tabs are one quiet strip that scrolls sideways, with the current part brought into view (not three wrapped rows)
    setTimeout(() => { try { const sel = t.querySelector('[aria-selected="true"]'); if (sel && t.scrollWidth > t.clientWidth) t.scrollLeft = Math.max(0, sel.offsetLeft - 48); } catch (e) { /* no layout */ } }, 0);
    return box;
  }
  // The rail of a part: the first group stays open, the rest are folded (R4). A group is a titled section; it becomes a details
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

  function buildPart(root, r, list) {
    const part = r.part, preset = r.preset, n = numberOf(part, list), ui = UI();
    let about = null;
    if (part.about) { try { about = part.about(); } catch (e) { console.error(e); about = null; } }
    const wb = ui.workbench({ id: SEC + '-' + part.id, eyebrow: 'MR physics lab, part ' + n + ' of ' + TOTAL, title: part.title, purpose: part.purpose || part.blurb,
      presets: { view: SEC, current: preset ? preset.id : null, items: part.presets }, limits: part.limits, about: about });
    wb.root.classList.add('mrphys-part'); wb.root.setAttribute('data-part', part.id);
    root.appendChild(wb.root);
    wb.root.insertBefore(tabsFor(part.id, list), wb.head.nextSibling);
    wb.root.appendChild(pnNav(part, list));
    const ctx = makeCtx(part, preset, wb, n);
    V = { kind: 'part', part: part.id, preset: preset ? preset.id : null, ctx: ctx, leave: null };
    const s = load(); s.seen = Object.assign({}, s.seen); s.seen[preset ? preset.id : part.id] = Date.now(); s.last = preset ? preset.id : part.id; save(s);
    if (r.missing) wb.stage.appendChild(ui.callout('warn', 'There is no set-up called "' + r.missing + '" in this build, so the first set-up of this part is shown.', { title: 'Set-up not found' }));
    if (!part.enter) { wb.stage.appendChild(ui.callout('note', 'This part is registered but has nothing to show yet.')); return; }
    try {
      const lv = part.enter(wb, preset ? preset.id : null, ctx);
      if (V && V.ctx === ctx) V.leave = typeof lv === 'function' ? lv : null;
      foldRail(wb.rail);
    } catch (e) {
      console.error(e);
      wb.stage.appendChild(ui.callout('warn', 'This part failed to open (' + (e && e.message ? e.message : String(e)) + '). The other parts of the lab still work.', { title: 'Part failed' }));
    }
  }
  function pnNav(part, list) {
    const i = list.indexOf(part), prev = list[i - 1], next = list[i + 1], ui = UI();
    const link = (p, id, label, icon, after) => h('a', { class: 'btn quiet mrphys-pn-' + id, id: SEC + '-' + id, href: p ? '#' + SEC + '-' + p.id : '#' + SEC },
      after ? null : ui.icon(icon, { size: 16 }), h('span', { class: 'btn-label', text: label }), after ? ui.icon(icon, { size: 16 }) : null);
    return h('nav', { class: 'mrphys-pn', id: SEC + '-pn', 'aria-label': 'Previous and next parts' },
      prev ? link(prev, 'prev', 'Part ' + numberOf(prev, list) + ': ' + prev.title, 'chevron-left') : link(null, 'prev', 'Overview of the lab', 'chevron-left'),
      h('span', { class: 'sep' }),
      next ? link(next, 'next', 'Next, part ' + numberOf(next, list) + ': ' + next.title, 'chevron-right', true) : link(null, 'next', 'Back to the overview', 'chevron-right', true));
  }

  const LEAD = 'Nine connected simulators, from the image and why tissues differ in it, down to the spins that make the signal, and back up through ' +
    'encoding and k-space to artefacts, fast imaging, diffusion, safety and quality assurance.';
  const LIMITS = 'A teaching instrument, not a scanner. Signals come from the Bloch equation and from closed-form signal equations; tissue values are ' +
    'typical unless a source is shown beside them; phantoms are drawn from simple shapes. Nothing here is clinical advice: in practice the site’s own ' +
    'procedures, the scanner’s operating modes and each device’s conditions decide.';

  function buildOverview(root, r, list) {
    const ui = UI(), s = load(), seen = s.seen, Ms = BL.missions;
    V = { kind: 'overview' };
    const byId = new Map(list.map(p => [p.id, p]));
    const steps = PLAN.map(p => ({ id: p[0], plan: p, part: byId.get(p[0]) || null })).concat(list.filter(p => planIndex(p.id) === 99).map(p => ({ id: p.id, plan: null, part: p })));
    steps.sort((a, b) => (a.part ? a.part.order : a.plan[1]) - (b.part ? b.part.order : b.plan[1]) || (a.part ? 0 : 1) - (b.part ? 0 : 1));
    let setups = 0, opened = 0, mTotal = 0, mDone = 0, stars = 0;
    for (const p of list) for (const q of p.presets) { setups++; if (seen[q.id]) opened++; }
    for (const m of Ms ? Ms.list(SEC, true) : []) { const st = Ms.state(m.id); mTotal++; if (st.done) mDone++; stars += st.stars || 0; }
    const newcomer = !Object.keys(seen).length, first = list[0] || null, last = s.last ? M.resolve(s.last) : null;
    const wrap = h('div', { class: 'wrap mrphys-ov', id: SEC + '-overview' });
    wrap.appendChild(h('header', { class: 'mrphys-ov-head' }, h('div', { class: 'wb-eyebrow', text: 'Imaging lab' }), h('h1', { class: 'wb-title', id: SEC + '-title', text: 'MR physics lab' }),
      h('p', { class: 'mrphys-lead', id: SEC + '-purpose', text: LEAD })));
    wrap.appendChild(tabsFor('overview', list));
    let dock = null; try { dock = ui.missionDock ? ui.missionDock(SEC) : null; } catch (e) { console.error(e); }
    if (dock) wrap.appendChild(dock);
    if (r.missing) wrap.appendChild(ui.callout('warn', 'There is no part or set-up called "' + r.missing + '" in this build. Choose a part below.', { title: 'Not found' }));
    const tiles = ui.tiles([
      ui.tile({ id: SEC + '-tile-parts', label: 'Parts in this build', value: list.length + ' of ' + TOTAL }),
      ui.tile({ id: SEC + '-tile-setups', label: 'Set-ups opened', value: opened + ' of ' + setups }),
      ui.tile({ id: SEC + '-tile-missions', label: 'Missions done', value: mDone + ' of ' + mTotal }),
      ui.tile({ id: SEC + '-tile-stars', label: 'Stars', value: stars + ' of ' + 3 * mTotal }),
    ], { id: SEC + '-tiles' });
    tiles.hidden = !(opened || mDone || stars);        // the four figures are zero or fixed until the first set-up is opened
    wrap.appendChild(tiles);
    // start here (a newcomer) or carry on (someone who has been here)
    let start;
    if (!first) start = ui.callout('note', 'No part of the lab is in this build yet. The path below shows what is planned.', { title: 'Being built' });
    else if (newcomer || !last || last.kind !== 'part') {
      start = h('div', { class: 'mrphys-start', id: SEC + '-start-box' }, h('div', { class: 'mrphys-start-text' }, h('h3', { text: 'New to MR? Start here' }),
        h('p', { text: 'Part ' + numberOf(first, list) + ', ' + first.title + ': ' + (first.blurb || 'the first part of the path.') })),
        h('a', { class: 'btn primary', id: SEC + '-start', href: '#' + SEC + '-' + first.id }, ui.icon('play', { size: 16 }), h('span', { class: 'btn-label', text: 'Start with part ' + numberOf(first, list) })));
    } else {
      const lp = last.part, lpre = last.preset;
      start = h('div', { class: 'mrphys-start', id: SEC + '-start-box' }, h('div', { class: 'mrphys-start-text' }, h('h3', { text: 'Carry on where you left off' }),
        h('p', null, 'Part ' + numberOf(lp, list) + ', ' + lp.title + (lpre ? ': ' + lpre.title : '') + '. ', h('a', { href: '#' + SEC + '-' + first.id, id: SEC + '-restart', text: 'Or start again from part ' + numberOf(first, list) }), '.')),
        h('a', { class: 'btn primary', id: SEC + '-start', href: '#' + SEC + '-' + (lpre ? lpre.id : lp.id) }, ui.icon('arrow-right', { size: 16 }), h('span', { class: 'btn-label', text: 'Carry on' })));
    }
    wrap.appendChild(start);
    // the path: the nine parts in order, with what the trainee has done in each
    const ol = h('ol', { class: 'mrphys-path', id: SEC + '-path', 'aria-label': 'The parts of the lab, in order' });
    for (const st of steps) {
      const p = st.part, num = p ? numberOf(p, list) : st.plan[1], title = p ? p.title : st.plan[2];
      if (!p) {
        ol.appendChild(h('li', { class: 'mrphys-step is-missing', id: SEC + '-ov-' + st.id, 'data-part': st.id }, h('span', { class: 'mrphys-step-n', 'aria-hidden': 'true', text: String(num) }),
          h('div', { class: 'mrphys-step-body' }, h('h3', { class: 'mrphys-step-t' }, h('span', { class: 'sr', text: 'Part ' + num + ': ' }), title), h('p', { class: 'mrphys-step-b', text: 'Not in this build yet.' }))));
        continue;
      }
      const ms = M.missionsOf(p.id), done = Ms ? ms.filter(m => Ms.state(m.id).done).length : 0, nStars = Ms ? ms.reduce((a, m) => a + (Ms.state(m.id).stars || 0), 0) : 0;
      const nSeen = p.presets.filter(q => seen[q.id]).length, any = nSeen > 0 || !!seen[p.id];
      const bar = h('span', { class: 'bar', role: 'presentation' }, h('i')); bar.firstChild.style.width = (p.presets.length ? Math.round(100 * nSeen / p.presets.length) : 0) + '%';
      ol.appendChild(h('li', { class: 'mrphys-step' + (any ? ' is-seen' : ''), id: SEC + '-ov-' + p.id, 'data-part': p.id },
        h('span', { class: 'mrphys-step-n', 'aria-hidden': 'true', text: String(num) }),
        h('div', { class: 'mrphys-step-body' },
          h('h3', { class: 'mrphys-step-t' }, h('a', { href: '#' + SEC + '-' + p.id, id: SEC + '-ov-' + p.id + '-link' }, h('span', { class: 'sr', text: 'Part ' + num + ': ' }), p.title)),
          p.blurb ? h('p', { class: 'mrphys-step-b', text: p.blurb }) : null,
          h('div', { class: 'mrphys-step-meta' },
            h('span', { class: 'mrphys-step-m', id: SEC + '-ov-' + p.id + '-setups' }, 'Set-ups opened: ' + nSeen + ' of ' + p.presets.length),
            h('span', { class: 'mrphys-step-m', id: SEC + '-ov-' + p.id + '-missions' }, ms.length ? 'Missions done: ' + done + ' of ' + ms.length + ', stars ' + nStars + ' of ' + 3 * ms.length : 'No missions yet')),
          p.presets.length ? h('div', { class: 'mrphys-step-sets' }, p.presets.slice(0, 2).map(q => h('a', { class: 'ui-chip' + (seen[q.id] ? ' is-seen' : ''), href: '#' + SEC + '-' + q.id, 'data-preset': q.id, id: SEC + '-ov-set-' + q.id, text: q.title }))) : null)));
    }
    wrap.appendChild(ol);
    // reading and the related pages elsewhere in the program
    const refs = BL.REFS || {}, mc = refs.mcrobbie && refs.mcrobbie.cite ? refs.mcrobbie.cite : 'McRobbie D W, Moore E A, Graves M J, Prince M R. MRI from Picture to Proton. Cambridge University Press.';
    const also = [['imaging-contrast', 'MR contrast in brief'], ['imaging-kspace', 'k-space, aliasing, ringing and ghosts'], ['imaging-distortion', 'Geometric distortion and chemical shift'],
      ['imaging-safety', 'MR safety scenarios'], ['imaging-own', 'Your own MR phantom images']].filter(x => BL.views.imaging);
    if (BL.views.mrl) also.push(['mrl', 'MR-linac lab']);
    const grid = h('div', { class: 'ui-dash mrphys-ov-grid' },
      ui.panel('Recommended reading', [h('p', { text: 'The order of the parts, from the picture down to the proton, follows the teaching order of this book, which is recommended reading alongside the lab:' }),
        h('p', { class: 'mrphys-ref', id: SEC + '-reading', text: mc }),
        h('p', { class: 'mrphys-note', text: 'Each part cites the documents behind any limit or criterion it shows, beside the number.' })], { id: SEC + '-reading-panel' }),
      also.length ? ui.panel('Also in this program', h('ul', { class: 'mrphys-also' }, also.map(x => h('li', null, h('a', { href: '#' + x[0], id: SEC + '-also-' + x[0], text: x[1] })))), { id: SEC + '-also' }) : null);
    wrap.appendChild(grid);
    wrap.appendChild(h('section', { class: 'wb-about', id: SEC + '-about' }, h('h3', { class: 'wb-about-title', text: 'About this lab and its limits' }), h('p', { class: 'wb-limits', id: SEC + '-limits', text: LIMITS })));
    root.appendChild(wrap);
  }

  // ================================================================ shared helpers: tissue colours, legend, citations
  const TCOL = { wm: ['--mrp-wm', '#e9e1cc'], gm: ['--mrp-gm', '#a196b8'], csf: ['--mrp-csf', '#4f9fe0'], fat: ['--mrp-fat', '#f0bf4c'], muscle: ['--mrp-muscle', '#c9583f'],
    lesion: ['--mrp-lesion', '#df5fbf'], bone: ['--mrp-bone', '#8b9196'], fill: ['--mrp-fill', '#6cc4c4'], feature: ['--mrp-feature', '#3a4446'], air: ['--mrp-air', '#05080a'] };
  const TNAME = { wm: 'White matter', gm: 'Grey matter', csf: 'Cerebrospinal fluid', fat: 'Fat', muscle: 'Muscle', lesion: 'Lesion', bone: 'Bone (no MR signal here)',
    fill: 'Phantom liquid', feature: 'Plastic insert (no signal)', air: 'Air' };
  M.tissueColor = key => { const t = TCOL[key]; if (!t) return BL.css('--screen-ink') || '#dfe7f3'; return BL.css(t[0]) || t[1]; };
  M.tissueName = key => TNAME[key] || key;
  M.swatch = (key, o) => h('span', { class: 'mrphys-sw', 'data-tissue': key, 'aria-hidden': 'true', style: 'background:var(' + (TCOL[key] ? TCOL[key][0] : '--screen-ink') + ')' + (o && o.size ? ';width:' + o.size + 'px;height:' + o.size + 'px' : '') });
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

  // ================================================================ shared helpers: the picture (image and k-space displays)
  function picture(host, o, mode) {
    o = o || {};
    const ui = UI(), id = o.id || SEC + '-pic-' + (++seqN), isK = mode === 'kspace';
    const canvas = h('canvas', { id: id + '-canvas', role: 'img', 'aria-label': o.label || (isK ? 'k-space, log magnitude' : 'Image') });
    const read = o.readout === false ? null : h('div', { class: 'mrphys-readout', id: id + '-readout', 'aria-live': 'polite', text: isK ? 'Point at k-space, or focus it and use the arrow keys, to read a line.' : 'Point at the image, or focus it and use the arrow keys, to read a pixel.' });
    const el = h('div', { class: 'mrphys-pic', id: id }, canvas, read);
    if (host) host.appendChild(el);
    const P = { el: el, canvas: canvas, id: id, data: null, nx: 0, ny: 0, dx: 1, dy: 1, lo: 0, hi: 1, ref: 1, at: null, maskArr: null, maskCols: false, rowsArr: [], raw: null };
    const map = ui.colormap(o.map || 'gray');
    let drag = null, ctl = null;
    const st = ui.stage(canvas, { world: { x0: 0, x1: 1, y0: 0, y1: 1 }, aspect: o.aspect || 1, minH: o.minH || 180, maxH: o.maxH || 520, pad: o.pad === undefined ? 6 : o.pad,
      draw: (c, s) => draw(c, s), onPointer: (kind, w, ev) => pointer(kind, w, ev), onKey: ev => key(ev) });
    P.stage = st;
    function draw(c, s) {
      if (!P.data) { s.text(o.empty || 'Nothing to show yet', s.w / 2, s.h / 2, { align: 'center', baseline: 'middle', color: BL.css('--screen-dim') }); return; }
      s.image({ nx: P.nx, ny: P.ny, x0: P.dx / 2, y0: P.dy / 2, dx: P.dx, dy: P.dy, v: P.data }, map, { min: P.lo, max: P.hi, smooth: false });
      if (isK && P.maskArr) {
        c.save(); c.fillStyle = BL.css('--screen') || '#070b12'; c.globalAlpha = 0.72;
        const n = P.maskCols ? P.nx : P.ny;
        for (let j = 0; j < n; j++) {
          if (P.maskArr[j]) continue;
          const a = P.maskCols ? s.toScreen(j * P.dx, 0) : s.toScreen(0, j * P.dy), b = P.maskCols ? s.toScreen((j + 1) * P.dx, P.ny * P.dy) : s.toScreen(P.nx * P.dx, (j + 1) * P.dy);
          c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
        }
        c.restore();
      }
      if (isK && P.rowsArr.length) {
        c.save(); c.strokeStyle = BL.css('--lamp') || '#f5b942'; c.lineWidth = 1.5;
        for (const j of P.rowsArr) { const a = P.maskCols ? s.toScreen(j * P.dx, 0) : s.toScreen(0, j * P.dy), b = P.maskCols ? s.toScreen((j + 1) * P.dx, P.ny * P.dy) : s.toScreen(P.nx * P.dx, (j + 1) * P.dy); c.strokeRect(a[0] + 0.5, a[1] + 0.5, Math.max(1, b[0] - a[0] - 1), Math.max(1, b[1] - a[1] - 1)); }
        c.restore();
      }
      if (P.at) {
        const a = s.toScreen(P.at[0] * P.dx, P.at[1] * P.dy), b = s.toScreen((P.at[0] + 1) * P.dx, (P.at[1] + 1) * P.dy);
        c.save(); c.strokeStyle = BL.css('--ss3') || '#4fd1c5'; c.lineWidth = 1.5; c.strokeRect(a[0] - 1.5, a[1] - 1.5, Math.max(3, b[0] - a[0]) + 3, Math.max(3, b[1] - a[1]) + 3); c.restore();
      }
      if (!isK && o.scaleBar !== false && P.dx > 0) s.scaleBar({ unit: 'mm' });
      if (o.overlay) { try { o.overlay(c, s, P); } catch (e) { console.error(e); } }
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
      return true;
    }
    const f = v => (o.format ? o.format(v) : fmt.sig(v, 3));
    P.valueAt = (i, j) => (P.data && i >= 0 && j >= 0 && i < P.nx && j < P.ny ? P.data[j * P.nx + i] : NaN);
    P.probe = function (i, j) {
      if (!P.data) return;
      P.at = [i, j];
      if (read) {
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
    function label() { if (o.describe) canvas.setAttribute('aria-label', o.describe(P)); else if (o.label) canvas.setAttribute('aria-label', o.label); }
    P.set = function (img, a, b) {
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
      label();
      return P;
    };
    P.mask = function (m) { P.maskArr = m || null; st.redraw(); return P; };
    P.cols = function (on) { P.maskCols = !!on; st.redraw(); return P; };
    P.rows = function (list) { P.rowsArr = Array.isArray(list) ? list.slice() : []; st.redraw(); return P; };
    P.controls = function (c) {
      c = c || {};
      const pre = c.idPrefix || id;
      const ww = ui.slider({ id: pre + '-ww', label: 'Window width', unit: '% of reference', min: 1, max: 200, step: 1, value: 100, onChange: v => { const lev = (P.lo + P.hi) / 2, w = v / 100 * P.ref; P.setWindow(lev - w / 2, lev + w / 2); } });
      const wl = ui.slider({ id: pre + '-wl', label: 'Window level', unit: '% of reference', min: -50, max: 150, step: 1, value: 50, onChange: v => { const w = P.hi - P.lo, lev = v / 100 * P.ref; P.setWindow(lev - w / 2, lev + w / 2); } });
      const auto = ui.button({ id: pre + '-auto', label: 'Auto window', icon: 'contrast', size: 'small', onClick: () => P.auto() });
      ctl = { ww: ww, wl: wl };
      syncCtl();
      return h('div', { class: 'mrphys-wl', id: pre + '-wl-box' }, ww, wl, auto, h('p', { class: 'ui-hint', text: 'The reference is the bright end of the automatic window. Shift and drag on the picture also sets the window.' }));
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
    const ui = UI(), id = o.id || SEC + '-seq-' + (++seqN), rows = o.rows || ['rf', 'gss', 'gpe', 'gro', 'sig'], names = Object.assign({}, ROWNAME, o.names || {});
    const canvas = h('canvas', { id: id + '-canvas', role: 'img', 'aria-label': o.label || 'Pulse-sequence timing diagram' });
    const el = h('div', { class: 'mrphys-pic mrphys-seq', id: id }, canvas);
    if (host) host.appendChild(el);
    const D = { el: el, canvas: canvas, data: { duration: 10, items: [] }, hi: [], t: null, layout: null };
    const rowH = 46;
    // the bottom margin holds the tick labels and, on a line of its own below them, the axis title (so they never meet)
    const st = ui.stage(canvas, { world: { x0: 0, x1: 10, y0: 0, y1: rows.length }, stretch: true, zoom: false, height: o.height || rows.length * rowH + 54, minH: 140, maxH: 530,
      pad: { l: 58, r: 14, t: 8, b: 46 }, draw: (c, s) => draw(c, s) });
    D.stage = st;
    const lit = it => D.hi.length && (D.hi.indexOf(it.key) >= 0 || D.hi.indexOf(it.row) >= 0);
    function draw(c, s) {
      const d = D.data, ink = BL.css('--screen-ink') || '#dfe7f3', dim = BL.css('--screen-dim') || '#8a97a8', line = BL.css('--screen-line') || '#2a3442', hot = BL.css('--lamp') || '#f5b942';
      rows.forEach((r, k) => {
        const y = s.toScreen(0, k + 0.5)[1];
        c.save(); c.strokeStyle = line; c.lineWidth = 1; c.beginPath(); c.moveTo(s.toScreen(0, 0)[0], Math.round(y) + 0.5); c.lineTo(s.toScreen(d.duration, 0)[0], Math.round(y) + 0.5); c.stroke(); c.restore();
        s.text(names[r] || r, 8, y, { size: 12, baseline: 'middle', color: D.hi.indexOf(r) >= 0 ? hot : dim, halo: false });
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
        if (m.label) s.text(m.label, x + 3, s.toScreen(0, 0)[1] + 12, { size: 11, color: dim });
      }
      const yb = s.toScreen(0, rows.length)[1] + 14;
      for (const sp of d.spans || []) s.dim(s.toScreen(sp.t0, 0)[0], yb, s.toScreen(sp.t1, 0)[0], yb, sp.label || '', { color: dim, textColor: ink, labelGap: 9 });
      const axisY = s.toScreen(0, rows.length)[1], xL = s.toScreen(0, 0)[0], xR = s.toScreen(d.duration, 0)[0], L = { labels: [], cursor: null, title: null, axisY: axisY, tickBottom: axisY + 9 + 12 };
      if (d.axis !== false && !(d.spans && d.spans.length)) {
        s.axis({ edge: 'bottom', from: 0, to: d.duration, at: rows.length, color: dim });
        const tt = 'Time (ms)', tw = s.text(tt, xR, axisY + 37, { size: 11, align: 'right', color: dim, halo: false });
        L.title = { x0: xR - tw, x1: xR, y0: axisY + 27, y1: axisY + 37 };
      }
      if (d.note) s.text(d.note, s.w - 8, 14, { size: 11, align: 'right', color: dim });
      let cx = null;
      if (D.t !== null && isFinite(D.t)) {
        cx = s.toScreen(D.t, 0)[0]; L.cursor = cx;
        c.save(); c.strokeStyle = BL.css('--ss3') || '#4fd1c5'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(Math.round(cx) + 0.5, s.toScreen(0, 0)[1]); c.lineTo(Math.round(cx) + 0.5, axisY); c.stroke(); c.restore();
      }
      // item labels last: kept inside the plot, and moved beside the time cursor when they would sit on it
      c.save(); c.font = s.font(11, 500, false);
      for (const lb of labels) {
        const tw = c.measureText(lb.text).width;
        let x0 = Math.max(xL, Math.min(lb.cx - tw / 2, Math.max(xL, xR - tw)));
        if (cx !== null && x0 < cx + 5 && x0 + tw > cx - 5) x0 = cx + 6 + tw <= Math.max(xR, s.w - 4) ? cx + 6 : Math.max(2, cx - 6 - tw);
        s.text(lb.text, x0, lb.y, { size: 11, align: 'left', color: lb.color });
        L.labels.push({ text: lb.text, x0: x0, x1: x0 + tw, y: lb.y });
      }
      c.restore();
      D.layout = L;
    }
    function describe() {
      const d = D.data, lits = d.items.filter(lit).map(it => it.label || it.key).filter(Boolean);
      canvas.setAttribute('aria-label', (o.label || 'Pulse-sequence timing diagram') + ': rows ' + rows.map(r => names[r] || r).join(', ') + '; ' + fmt.sig(d.duration, 3) + ' ms shown' +
        (lits.length ? '; highlighted: ' + lits.join(', ') : '') + (D.t !== null ? '; cursor at ' + fmt.sig(D.t, 3) + ' ms' : '') + (d.note ? '. ' + d.note : '') + '.');
    }
    D.set = function (seq) { D.data = Object.assign({ duration: 10, items: [] }, seq || {}); st.setWorld({ x0: 0, x1: D.data.duration || 1, y0: 0, y1: rows.length }); describe(); return D; };
    D.highlight = function (keys) { D.hi = Array.isArray(keys) ? keys.slice() : keys ? [keys] : []; describe(); st.redraw(); return D; };
    D.cursor = function (t) { D.t = t === null || t === undefined ? null : +t; describe(); st.redraw(); return D; };
    D.seq = () => D.data;
    D.redraw = () => st.redraw();
    D.destroy = () => st.destroy();
    describe();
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

  // ================================================================ styles (classes prefixed mrphys-; tissue colour tokens --mrp-*)
  BL.addStyle(SEC, ':root{--mrp-wm:#e9e1cc;--mrp-gm:#a196b8;--mrp-csf:#4f9fe0;--mrp-fat:#f0bf4c;--mrp-muscle:#c9583f;--mrp-lesion:#df5fbf;--mrp-bone:#8b9196;--mrp-fill:#6cc4c4;--mrp-feature:#3a4446;--mrp-air:#05080a}' +
    '.mrphys-tabs{margin:0 0 var(--sp-4,16px)}.mrphys-tabs .tabs{margin:0;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin}.mrphys-tabs [role=tab]{flex:none;white-space:nowrap}' +
    '.mrphys-ov{display:flex;flex-direction:column;gap:var(--sp-5,24px)}.mrphys-ov-head .wb-title{margin:0}.mrphys-lead{max-width:68ch;color:var(--ink-2);margin:var(--sp-2,8px) 0 0}' +
    '.mrphys-start{display:flex;flex-wrap:wrap;align-items:center;gap:var(--sp-3,12px) var(--sp-5,24px);padding:var(--sp-4,16px) 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}.mrphys-start .btn{min-height:44px;padding-inline:28px}' +
    '.mrphys-start-text{flex:1 1 260px;min-width:0}.mrphys-start h3{margin:0 0 4px;font-size:var(--t-l,16px)}.mrphys-start p{margin:0;color:var(--ink-2)}' +
    '.mrphys-path{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-3,12px);grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr))}' +
    '.mrphys-step{display:flex;gap:var(--sp-3,12px);padding:var(--sp-3,12px) 0;border-top:1px solid var(--line);min-width:0}' +
    '.mrphys-step.is-missing{color:var(--ink-3)}' +
    '.mrphys-step-n{flex:0 0 32px;height:32px;border-radius:50%;display:grid;place-items:center;font-family:var(--font-m);font-size:var(--t-m,14px);border:1px solid var(--line-2);color:var(--ink-2)}' +
    '.mrphys-step.is-seen .mrphys-step-n{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}' +
    '.mrphys-step-body{flex:1;min-width:0}.mrphys-step-t{margin:2px 0 4px;font-size:var(--t-l,16px)}.mrphys-step-b{margin:0 0 6px;color:var(--ink-2);font-size:var(--t-s,13px)}' +
    '.mrphys-step-meta{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:var(--t-xs,12px);color:var(--ink-3);align-items:center}.mrphys-step-m{display:inline-flex;align-items:center;gap:6px}.mrphys-step-m .bar{width:48px}' +
    '.mrphys-step-sets{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.mrphys-step-sets .ui-chip.is-seen{border-color:var(--accent)}' +
    '.mrphys-ov{gap:var(--sp-6,32px)}.mrphys-ov [hidden]{display:none!important}.mrphys-ov .ui-tiles{gap:var(--sp-2,8px) var(--sp-6,32px);padding:var(--sp-3,12px) 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}.mrphys-ov .ui-tile{background:none;border:0;border-radius:0;padding:0}.mrphys-ov .ui-tile::before{display:none}.mrphys-ov-grid .panel{background:none;border:0;border-top:1px solid var(--line);border-radius:0;box-shadow:none}' +
    '.mrphys-ref{font-size:var(--t-s,13px)}.mrphys-note{color:var(--ink-3);font-size:var(--t-xs,12px)}.mrphys-also{margin:0;padding-left:18px}' +
    '.mrphys-pn{display:flex;flex-wrap:wrap;gap:var(--sp-2,8px);align-items:center;margin-top:var(--sp-5,24px)}.mrphys-pn .sep{flex:1}' +
    '.mrphys-pic{background:var(--screen);border-radius:var(--r-s,6px);min-width:0}.mrphys-pic canvas{display:block;width:100%}' +
    '.mrphys-readout{font-family:var(--font-m);font-size:var(--t-xs,12px);color:var(--screen-dim);padding:4px 8px 6px;min-height:1.5em;overflow-wrap:anywhere}' +
    '.mrphys-wl{display:flex;flex-direction:column;gap:var(--sp-3,12px)}' +
    '.mrphys-legend{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px 16px;font-size:var(--t-s,13px)}.mrphys-legend li{display:inline-flex;align-items:center;gap:6px}' +
    '.mrphys-legend-v{font-family:var(--font-m);color:var(--ink-2)}' +
    '.mrphys-sw{display:inline-block;width:12px;height:12px;border-radius:3px;border:1px solid var(--line-2);flex:0 0 auto;vertical-align:middle}' +
    '.mrphys-cite{display:inline;font-size:var(--t-xs,12px);color:var(--ink-3)}.mrphys-typ{font-size:var(--t-xs,12px);color:var(--ink-3);font-style:italic}');
})();
