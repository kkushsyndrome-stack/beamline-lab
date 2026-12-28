/* Beamline Lab UI kit, BL.ui: the components every section is built from. Read DESIGN.md first.
 * Loaded right after core.js. Every component returns an element. A component that holds a value exposes
 *   el.value          get or set the value (setting never fires onChange)
 *   el.set(v, fire)   set it, and fire onChange when fire is true
 *   el.onChange(fn)   subscribe: fn(value, el); returns an unsubscribe function
 * Ids are stable for tests: the control a user types into or clicks carries opts.id, its parts opts.id + '-' + part,
 * and the labelled wrapper opts.id + '-field'. Nothing here makes a network request or loads a library. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const ui = BL.ui = { version: 1 };
  const SVGNS = 'http://www.w3.org/2000/svg';
  let nid = 0;
  const uid = p => 'ui-' + (p || 'x') + '-' + (++nid);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const num = s => parseFloat(String(s === undefined || s === null ? '' : s).trim().replace(/−/g, '-').replace(',', '.'));
  const decimalsOf = st => { if (!st || !isFinite(st)) return 0; const s = String(st); if (s.indexOf('e-') >= 0) return +s.split('e-')[1]; const i = s.indexOf('.'); return i < 0 ? 0 : s.length - i - 1; };
  const textOf = x => (x === undefined || x === null ? '' : typeof x === 'string' ? x : x.textContent !== undefined ? x.textContent : String(x));
  const safeId = v => String(v).replace(/[^a-zA-Z0-9_-]/g, '_');
  const reduced = () => { try { return document.documentElement.getAttribute('data-motion') === 'reduce' || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
  // the workbench rail sits on top of the stage (and starts collapsed) below 1000 px, and between 1024 and 1180 px where
  // the sidebar takes its share of the width (the same widths as the grid in src/styles/10-shell.css)
  const narrow = () => { try { return !!(window.matchMedia && window.matchMedia('(max-width: 999.98px), (min-width: 1024px) and (max-width: 1179.98px)').matches); } catch (e) { return false; } };
  ui.reduced = reduced; ui.uid = uid; ui.parse = num; ui.safeId = safeId;

  // ================================================================ the status region and motion that starts by itself
  // announce(text): one polite, visually hidden status region in the shell (#announcer, role=status). Page changes use it
  // (core.js), toasts (BL.toast, the mission toast), the chart's zoom and crosshair readouts, and so can a page:
  // announceResults(text) is for a result a person is waiting for (it waits 500 ms so a burst of updates is said once). It is
  // the kit's one region: the visible #toasts box and the chart's own text are not live (the search box tells the number of its
  // results in a region of its own, #cmdk-say, and a few sections still have one of theirs). Two queues of one message each:
  // a plain message (the last one said within 60 ms wins) and a result (the last one within 500 ms wins). A plain message never
  // cancels a waiting result, nor the other way round: both are said, the earlier due first, at least 150 ms apart (a message alone is never held back).
  // announce(text, { keep: true }) is for something that happens once (a prediction scored, a run done, a mission complete): it
  // is said after what is before it and no later message takes its place; tag: a later kept message with the same tag does. Text said
  // again later is announced again (the region is emptied first). While a modal dialog is open the rest of the page is hidden
  // from assistive technology, so the text goes into a status region inside the open dialog (data-announcer) and not into
  // #announcer.
  const ann = { q: { p: null, r: null }, kept: [], t: 0, clear: 0, gap: 0, keptAt: 0, n: 0 };      // n: how often something was said
  function announcer() {
    let el = BL.$('announcer'); if (el) return el;
    el = h('div', { id: 'announcer', class: 'sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
    (BL.$('app') || document.body).appendChild(el);
    return el;
  }
  // the native dialog that is open, the last one first; one that is only playing its exit counts as closed
  const isOpenDialog = d => (d.open === true || d.hasAttribute('open')) && d.getAttribute('data-state') !== 'exit';
  function openDialog() {
    try { const all = Array.from(document.querySelectorAll('dialog')).filter(isOpenDialog); return all.length ? all[all.length - 1] : null; } catch (e) { return null; }
  }
  // a modal that is not a native dialog (the importer: role dialog, aria-modal) hides the page the same way
  function openModalBox() {
    try { const all = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]:not(dialog)')).filter(d => d.isConnected && !d.closest('[hidden]') && d.getClientRects().length); return all.length ? all[all.length - 1] : null; } catch (e) { return null; }
  }
  function annTarget() {      // the region to speak in now, and whether it was only just made (a new live region needs a moment before its text counts)
    // a region made inside a dialog goes with it: a closed dialog keeps no live region of its own (one region speaks)
    for (const x of Array.from(document.querySelectorAll('[data-announcer]'))) { const d = x.parentNode; if (!d || (d.localName === 'dialog' ? !isOpenDialog(d) : !d.isConnected || d.closest('[hidden]'))) x.remove(); }
    const dlg = openDialog() || openModalBox();
    if (dlg) {
      let el = dlg.querySelector('[data-announcer]'), fresh = false;
      if (!el) { el = h('div', { class: 'sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true', 'data-announcer': '' }); dlg.appendChild(el); fresh = true; }
      return { el: el, fresh: fresh };
    }
    return { el: announcer(), fresh: false };
  }
  function annWipe() { for (const el of Array.from(document.querySelectorAll('#announcer, [data-announcer]'))) el.textContent = ''; }
  function annPump() {
    clearTimeout(ann.t); ann.t = 0;
    const items = [ann.q.p, ann.q.r].concat(ann.kept).filter(Boolean).sort((a, b) => a.due - b.due);
    if (!items.length) return;
    const it = items[0], now = Date.now(), at = Math.max(it.due, ann.gap);
    ann.t = setTimeout(() => {
      ann.t = 0;
      const tg = annTarget();
      if (tg.fresh) { it.due = Date.now() + 60; ann.t = setTimeout(annPump, 60); return; }
      if (it.kind === 'k') { const i = ann.kept.indexOf(it); if (i >= 0) ann.kept.splice(i, 1); ann.keptAt = Date.now(); } else ann.q[it.kind] = null;
      ann.gap = it.kind === 'k' || ann.q.p || ann.q.r || ann.kept.length ? Date.now() + 150 : 0;
      annWipe(); tg.el.textContent = it.msg;
      clearTimeout(ann.clear); ann.clear = setTimeout(annWipe, 10000);
      annPump();
    }, Math.max(0, at - now));
  }
  ui.announce = function (text, o) {
    const msg = String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim(), kind = o && o.keep ? 'k' : o && o.delay > 60 ? 'r' : 'p';
    announcer(); annTarget();                  // the regions exist before text goes into them
    if (!msg) { ann.q.p = ann.q.r = null; ann.kept = []; ann.gap = 0; clearTimeout(ann.t); clearTimeout(ann.clear); ann.t = 0; annWipe(); return; }
    ann.n++;
    // a kept message said a moment ago stays its 150 ms, so it is heard; anything else is emptied at once (the same text again is then new)
    if (Date.now() - ann.keptAt >= 150) { clearTimeout(ann.clear); annWipe(); }
    const it = { kind: kind, msg: msg, tag: (o && o.tag) || '', due: Date.now() + (o && o.delay >= 0 ? o.delay : 60) };
    if (kind === 'k') { if (ann.q.p && ann.q.p.msg === msg) ann.q.p = null;      // the same words waiting as a plain message are said once
      ann.kept = ann.kept.filter(x => x.msg !== msg && !(it.tag && x.tag === it.tag)); ann.kept.push(it); } else ann.q[kind] = it;
    annPump();
  };
  ui.announceResults = function (text) { ui.announce(text, { delay: 500 }); };
  // Motion: ui.motionPaused() is true when the person asked for reduced motion (the system setting or the program's) or pressed
  // "Pause motion" (remembered in BL.store as motionPaused). Anything that moves by itself for more than a moment (a loop, a
  // ticker, a beam that keeps travelling) calls ui.animates() when it starts, so the button shows for that page, and checks
  // ui.motionPaused() each frame, or uses stage.loop(fn), which does both. ui.onMotion(fn) hears the change (and returns its
  // off). Short one-time effects (a ring, a pop) are not covered: they are brief and stop under reduced motion.
  const motion = { subs: new Set(), seq: -1 };
  ui.motionPaused = () => reduced() || !!BL.store.get('motionPaused', false);
  ui.onMotion = fn => { motion.subs.add(fn); return () => motion.subs.delete(fn); };
  function motionButton() { return BL.$('top-motion'); }
  function paintMotion() {
    const b = motionButton(); if (!b) return;
    const on = !!BL.store.get('motionPaused', false), live = motion.seq === BL.navSeq;
    b.hidden = !live || reduced();
    b.setAttribute('aria-pressed', String(on));
    document.documentElement.setAttribute('data-motion-paused', on ? 'true' : 'false');
  }
  ui.setMotionPaused = function (on) {
    BL.store.set('motionPaused', !!on); paintMotion();
    for (const fn of Array.from(motion.subs)) { try { fn(ui.motionPaused()); } catch (e) { console.error(e); } }
    ui.announce(on ? 'Motion paused' : 'Motion running');
  };
  ui.animates = function () { motion.seq = BL.navSeq; paintMotion(); };
  // before a page opens: the old page's keys, layers, palette and simulator marks go, and the document listeners its parts
  // left (PAGE_OFF: a guide strip's bl:guide listener) are let go
  const PAGE_OFF = new Set();
  const ARRIVED = { said: '' };      // what ui.arrive said last on this page
  // onLeave(fn) -> off: fn once, when the page is left (a document or window listener of a part goes with its page)
  ui.onLeave = fn => { PAGE_OFF.add(fn); return () => PAGE_OFF.delete(fn); };
  // onSize(el, fn) -> the observer (disconnect() ends it), or null where there is none: fn when el changes size, until the page is
  // left. The browser keeps an observer that still observes, and with it every element its function names, so one that nobody
  // ends would keep the whole page in memory after it was left.
  ui.onSize = (el, fn) => {
    if (typeof window.ResizeObserver !== 'function') return null;
    try {
      const r = new ResizeObserver(fn), end = r.disconnect.bind(r), off = ui.onLeave(() => r.disconnect());
      r.disconnect = () => { off(); end(); };
      r.observe(el); return r;
    } catch (e) { return null; }
  };
  ui.pageChanged = function () {
    paintMotion();
    for (const f of Array.from(PAGE_OFF)) { PAGE_OFF.delete(f); try { f(); } catch (e) { console.error(e); } }
    ARRIVED.said = '';
    try {
      kstate.viewOpen = true;
      for (let i = KEYS.length - 1; i >= 0; i--) if (KEYS[i].view) KEYS.splice(i, 1);
      for (let i = KDESC.length - 1; i >= 0; i--) if (KDESC[i].view) KDESC.splice(i, 1);
      ui.layers.closeAll();
      if (ui.palette && ui.palette.isOpen()) ui.palette.close();
      if (SIM.info) { const I = SIM.info; SIM.info = null; fireWb(I, { leaving: true }); }
      { const st = BL.$('skip-tiles'); if (st) st.hidden = true; }
      document.documentElement.removeAttribute('data-page');
    } catch (e) { console.error(e); }
  };
  ui.toast = (t) => BL.toast(t);

  // value, set, onChange on any element. Every such kit control is known to the kit (VALUED), so a workbench can put a set-up's
  // values back through each control's own set() when "Reset set-up" is pressed
  const VALUED = new WeakSet();
  // a workbench toolbar's own end group (toolbar -> .wb-toolbar-end): a page that empties the toolbar takes it out, and the
  // mission dock puts this same group back (never a second one), so the toolbar's fold, scroll padding and Missions word see it
  const KIT_END = new WeakMap();
  function valued(el, get, put) {
    const subs = [];
    VALUED.add(el);
    Object.defineProperty(el, 'value', { configurable: true, enumerable: true, get: get, set: v => put(v, false) });
    el.set = (v, fire) => put(v, !!fire);
    el.onChange = fn => { if (typeof fn === 'function') subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; };
    // each new value also goes up the page as bl:control (the workbench marks a set-up "changed" from it: a slider moved by its
    // arrow keys sends no input event of its own). It goes before the page's own handlers run: a handler may build the dock
    // again, and a control that has left the page is heard by nobody
    el.emit = (v, info) => {
      try { el.dispatchEvent(new CustomEvent('bl:control', { bubbles: true, detail: { value: v } })); } catch (e) { /* no listener needs it */ }
      for (const f of subs.slice()) { try { f(v, el, info); } catch (e) { console.error(e); } }
    };
    return el;
  }
  ui.valued = valued;

  // ================================================================ icons: 24 x 24, drawn with a 1.8 px stroke in currentColor
  const P = (d, x) => ['path', Object.assign({ d: d }, x)], C = (cx, cy, r, x) => ['circle', Object.assign({ cx: cx, cy: cy, r: r }, x)];
  const R = (x, y, w, hh, rx, a) => ['rect', Object.assign({ x: x, y: y, width: w, height: hh, rx: rx || 0 }, a)], F = { fill: 'currentColor' };
  const ICONS = {
    play: [P('M7.5 5.2v13.6L18.5 12z', F)], pause: [R(6.5, 5, 3.6, 14, 1, F), R(13.9, 5, 3.6, 14, 1, F)], stop: [R(6, 6, 12, 12, 1.5, F)],
    step: [P('M6 5.6v12.8L14.8 12z', F), P('M18 5.5v13')], reset: [P('M3.8 12a8.2 8.2 0 1 0 2.4-5.8'), P('M3.6 4.2v4.4H8')],
    settings: [P('M4 7h9M17 7h3M4 17h3M11 17h9'), C(15, 7, 2), C(9, 17, 2)],
    info: [C(12, 12, 9), P('M12 11v5.5'), P('M12 7.6v.1')], warning: [P('M12 3.6l9.1 15.9H2.9z'), P('M12 9.6v4.6'), P('M12 17.2v.1')],
    check: [P('M5 12.5l4.5 4.5L19 7.5')], close: [P('M6.5 6.5l11 11M17.5 6.5l-11 11')], plus: [P('M12 5v14M5 12h14')], minus: [P('M5 12h14')],
    download: [P('M12 4v11'), P('M7.5 10.5L12 15l4.5-4.5'), P('M5 19.5h14')],
    copy: [R(9, 9, 11, 11, 2), P('M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3')],
    'zoom-in': [C(10.5, 10.5, 6.5), P('M15.5 15.5L20 20'), P('M10.5 8v5M8 10.5h5')], 'zoom-out': [C(10.5, 10.5, 6.5), P('M15.5 15.5L20 20'), P('M8 10.5h5')],
    search: [C(10.5, 10.5, 6.5), P('M15.5 15.5L20 20')],
    fit: [P('M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4')],
    layers: [P('M12 3.5l8.5 4.4-8.5 4.4-8.5-4.4z'), P('M3.5 12.2l8.5 4.3 8.5-4.3'), P('M3.5 16.4l8.5 4.3 8.5-4.3')],
    eye: [P('M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z'), C(12, 12, 2.8)],
    ruler: [P('M3.5 15.5l12-12 5 5-12 12z'), P('M7 12l1.8 1.8M10 9l1.8 1.8M13 6l1.8 1.8')],
    crosshair: [C(12, 12, 7), P('M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5')],
    beam: [R(8, 3, 8, 4, 1), P('M10 7L6.5 19.5M14 7l3.5 12.5'), P('M5 20.5h14')],
    chamber: [P('M9.5 3.5h5v9.5a2.5 2.5 0 0 1-5 0z'), P('M12 6.5v6M12 15.5V21')],
    chart: [P('M4 4v16h16'), P('M7.5 15l3.5-4.5 3 2.5 4.5-6.5')],
    table: [R(3.5, 5, 17, 14, 1.5), P('M3.5 9.5h17M3.5 14.2h17M9.5 9.5V19')],
    book: [P('M12 6.5C10 5 6.5 4.5 3.5 5v13c3-.5 6.5 0 8.5 1.5 2-1.5 5.5-2 8.5-1.5V5c-3-.5-6.5 0-8.5 1.5z'), P('M12 6.5v13')],
    flask: [P('M9.5 3.5h5M10.5 3.5V9L5 18.5a1.5 1.5 0 0 0 1.3 2.2h11.4a1.5 1.5 0 0 0 1.3-2.2L13.5 9V3.5'), P('M7.4 14.5h9.2')],
    target: [C(12, 12, 9), C(12, 12, 5.5), C(12, 12, 1.8, F)],
    shield: [P('M12 3l7.5 3v5.5c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6z')],
    atom: [C(12, 12, 1.7, F), ['ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 3.8 }], ['ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 3.8, transform: 'rotate(60 12 12)' }], ['ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 3.8, transform: 'rotate(-60 12 12)' }]],
    scan: [P('M4 8.5V5a1 1 0 0 1 1-1h3.5M15.5 4H19a1 1 0 0 1 1 1v3.5M20 15.5V19a1 1 0 0 1-1 1h-3.5M8.5 20H5a1 1 0 0 1-1-1v-3.5'), P('M4 12h16')],
    grid: [R(4, 4, 16, 16, 1.5), P('M4 9.33h16M4 14.67h16M9.33 4v16M14.67 4v16')],
    lock: [R(5, 10.5, 14, 10, 2), P('M8 10.5V7.5a4 4 0 0 1 8 0v3')], unlock: [R(5, 10.5, 14, 10, 2), P('M8 10.5V7.5a4 4 0 0 1 7.7-1.5')],
    'chevron-down': [P('M6 9.5l6 6 6-6')], 'chevron-up': [P('M6 14.5l6-6 6 6')], 'chevron-left': [P('M14.5 6l-6 6 6 6')], 'chevron-right': [P('M9.5 6l6 6-6 6')],
    'chevrons-left': [P('M11.5 6l-6 6 6 6M18.5 6l-6 6 6 6')], 'chevrons-right': [P('M12.5 6l6 6-6 6M5.5 6l6 6-6 6')],
    more: [C(6, 12, 1.6, F), C(12, 12, 1.6, F), C(18, 12, 1.6, F)], menu: [P('M4 7h16M4 12h16M4 17h16')], 'arrow-right': [P('M5 12h14M13 6l6 6-6 6')],
    image: [R(3.5, 4.5, 17, 15, 2), C(9, 10, 1.8), P('M3.5 17l5-4.5 4 3.5 3-2.5 5 4')], drop: [P('M12 3.5c3 4 6 7.3 6 10.5a6 6 0 0 1-12 0c0-3.2 3-6.5 6-10.5z')],
    sun: [C(12, 12, 4), P('M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4')],
    moon: [P('M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z')], contrast: [C(12, 12, 8.5), P('M12 3.5v17a8.5 8.5 0 0 0 0-17z', F)],
    seed: [P('M7.6 13.4l5.8-5.8a2.9 2.9 0 0 1 4.1 4.1l-5.8 5.8a2.9 2.9 0 0 1-4.1-4.1z'), P('M10.5 10.5l3.6 3.6'), P('M4 20l1.6-1.6M3.5 15.5h2M8.5 20.5v-2')],
    clipboard: [R(5.5, 4.5, 13, 16.5, 2), P('M9 3.5h6v3H9z'), P('M9 13l2.2 2.2L15.5 11')],
    library: [P('M5 4.5v15M9 4.5v15'), P('M12.6 5.4l3.8-1 3.9 14.7-3.8 1z'), P('M3.5 19.5h17')],
    home: [P('M4 11l8-6.5 8 6.5'), P('M6 9.5V20h12V9.5'), P('M10 20v-5.5h4V20')],
    star: [P('M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8-5.2-2.75-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z')],
    'star-fill': [P('M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8-5.2-2.75-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z', F)],
    bolt: [P('M13.2 3L5.5 13.4h5.6L10 21l7.9-10.6h-5.7z')], calendar: [R(4, 5.5, 16, 14.5, 2), P('M4 10h16M8.5 3.5v4M15.5 3.5v4')],
    flag: [P('M5.5 21V4'), P('M5.5 4.5h11.5l-2.2 3.7 2.2 3.8H5.5')], clock: [C(12, 12, 8.5), P('M12 7.5V12l3 2')],
    help: [C(12, 12, 9), P('M9.6 9.3a2.5 2.5 0 0 1 4.9.7c0 1.8-2.5 2.2-2.5 4'), P('M12 17.2v.1')],
    keyboard: [R(2.5, 6, 19, 12, 2), P('M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7.5 14h9')],
    compass: [C(12, 12, 9), P('M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z')],
    expand: [P('M14 4h6v6M10 20H4v-6'), P('M20 4l-6.5 6.5M4 20l6.5-6.5')], collapse: [P('M14.5 4v5.5H20M9.5 20v-5.5H4'), P('M14.5 9.5L20.5 3.5M9.5 14.5L3.5 20.5')],
    pin: [P('M9 3.5h6M10 3.5v5.5L7 13h10l-3-4V3.5'), P('M12 13v7.5')], pinned: [P('M9 3.5h6M10 3.5v5.5L7 13h10l-3-4V3.5', F), P('M12 13v7.5')],
    trace: [P('M3.5 17.5c3-1 4-9 7-9s3 6 6 6 2.5-4 4-5'), C(3.5, 17.5, 1.3, F), C(20.5, 9.5, 1.3, F)], controls: [P('M6 4v16M12 4v16M18 4v16'), R(4, 13, 4, 3, 1, F), R(10, 7, 4, 3, 1, F), R(16, 15, 4, 3, 1, F)],
    results: [R(3.5, 4.5, 7.5, 6.5, 1.5), R(13, 4.5, 7.5, 6.5, 1.5), P('M3.5 15h17M3.5 19h11')], sidebar: [R(3.5, 4.5, 17, 15, 2), P('M9 4.5v15'), P('M5.5 8.5h1.5M5.5 11.5h1.5')],
    display: [R(3, 4.5, 18, 12, 2), P('M9 20.5h6M12 16.5v4'), P('M7.5 11l2.5-3 2.5 3 2-2 2 2')], learn: [P('M2.5 9L12 4.5 21.5 9 12 13.5z'), P('M6.5 11v4.5c3 2.5 8 2.5 11 0V11'), P('M21.5 9v5')],
    next: [P('M5 12h13'), P('M13 6.5l5.5 5.5-5.5 5.5')], labs: [R(4, 4, 7, 7, 1.5), R(13, 4, 7, 7, 1.5), R(4, 13, 7, 7, 1.5), C(16.5, 16.5, 3.5)], repeat: [P('M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19'), P('M16 3l3 3-3 3'), P('M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5'), P('M8 21l-3-3 3-3')],
  };
  ui.ICONS = Object.keys(ICONS);
  // the icon of each navigation group (core.js drawNav reads it when it draws the sidebar)
  ui.GROUP_ICON = { learn: 'book', physics: 'atom', beamlab: 'beam', planning: 'target', imaging: 'scan', clinic: 'seed', protect: 'shield', assess: 'clipboard', ref: 'library' };
  ui.icon = function (name, o) {
    o = o || {};
    const spec = ICONS[name];
    if (!spec) throw new Error('BL.ui.icon: no icon named "' + name + '"');
    const s = document.createElementNS(SVGNS, 'svg'), sz = o.size || 18;
    const at = { viewBox: '0 0 24 24', width: sz, height: sz, class: 'ui-icon' + (o.class ? ' ' + o.class : ''), fill: 'none', stroke: 'currentColor', 'stroke-width': o.stroke || 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-icon': name };
    for (const k of Object.keys(at)) s.setAttribute(k, String(at[k]));
    if (o.label) { s.setAttribute('role', 'img'); s.setAttribute('aria-label', o.label); } else { s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false'); }
    for (const p of spec) { const e = document.createElementNS(SVGNS, p[0]); for (const k of Object.keys(p[1])) e.setAttribute(k, String(p[1][k])); s.appendChild(e); }
    return s;
  };

  // ================================================================ buttons
  // button({ id, label, icon, kind: 'primary' | 'quiet' | 'danger' | 'ghost', size: 'small', title, onClick, pressed, disabled })
  ui.button = function (o) {
    const only = o.icon && !o.label;
    const b = h('button', { type: 'button', class: 'btn' + (o.kind ? ' ' + o.kind : '') + (o.size === 'small' ? ' small' : '') + (only ? ' icon-only' : '') + (o.class ? ' ' + o.class : ''), id: o.id || null,
      title: o.title || (only ? o.ariaLabel || null : null), 'aria-label': only ? (o.ariaLabel || o.title || o.icon) : null, disabled: o.disabled ? true : null, 'aria-pressed': o.pressed === undefined ? null : String(!!o.pressed) },
    o.icon ? ui.icon(o.icon, { size: o.size === 'small' ? 16 : 18 }) : null, o.label ? h('span', { class: 'btn-label', text: o.label }) : null);
    if (o.onClick) b.addEventListener('click', ev => o.onClick(ev, b));
    // setLabel(t, icon): another word, and with icon another picture. A toolbar short of room takes the word from a tool whose picture
    // carries it; a word that changes while its picture stays is not carried by it, so such a tool keeps its word
    b.setLabel = (t, icon) => {
      const l = b.querySelector('.btn-label'); if (l) l.textContent = t; else b.appendChild(h('span', { class: 'btn-label', text: t }));
      const s = icon ? b.querySelector(':scope > svg') : null;
      if (s && s.getAttribute('data-icon') !== icon) b.replaceChild(ui.icon(icon, { size: +s.getAttribute('width') || 18 }), s);
      b._kitSaid = icon ? 'icon' : 'word';
      if (b._kitRetitle) b._kitRetitle();
    };
    b.setPressed = on => b.setAttribute('aria-pressed', String(!!on));
    return b;
  };

  // ================================================================ labelled fields
  function fieldBox(kind, o, id, control, extraHead, forId) {
    const lab = o.label ? h(forId ? 'label' : 'span', { class: 'ui-label', id: id + '-label', 'for': forId || null }, o.label) : null;
    const head = lab || o.help || extraHead ? h('div', { class: 'ui-field-head' }, lab, o.help ? ui.help(o.help, { label: textOf(o.label), id: id + '-help' }) : null, extraHead || null) : null;
    return h('div', { class: 'ui-field ui-' + kind + (o.class ? ' ' + o.class : ''), id: o.boxId || id + '-field' }, head, control, o.hint ? h('p', { class: 'ui-hint', id: id + '-hint', text: o.hint }) : null);
  }
  // field(label, control, { id, hint, help }): any control under a label (the replacement for BL.field)
  ui.field = function (label, control, o) {
    o = Object.assign({}, o, { label: label });
    const id = o.id || (control && control.id) || uid('field');
    return fieldBox('custom', o, id, control, null, control && /^(INPUT|SELECT|TEXTAREA)$/.test(control.tagName) ? control.id || null : null);
  };

  // A text box for numbers: accepts decimal commas and a Unicode minus; arrow keys step (Shift: 10 steps; PageUp and
  // PageDown: 10 steps); Escape puts back the last good value. commit(v) receives a finite number.
  // A typed number outside [lo, hi] is set to the nearest end, and the box says so: a message under it (id-msg), said once,
  // with aria-invalid until an entry in range, or until code sets the control to another value than the one the entry was set to
  // (box.rangeAt; the control's put() checks it, so a page that writes the same value back right after the entry keeps the message).
  function numBox(o, id, show, get, commit, nudge, lo, hi) {
    const inp = h('input', { class: 'input num ui-num', id: id, type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': o.hint ? id + '-hint' : null, 'aria-label': o.ariaLabel || null, style: o.width ? 'width:' + o.width : null });
    const msg = h('p', { class: 'ui-range-msg', id: id + '-msg', hidden: true });
    const desc = on => { const ids = String(inp.getAttribute('aria-describedby') || '').split(/\s+/).filter(x => x && x !== id + '-msg'); if (on) ids.push(id + '-msg'); if (ids.length) inp.setAttribute('aria-describedby', ids.join(' ')); else inp.removeAttribute('aria-describedby'); };
    inp.rangeAt = null;
    inp.rangeOk = function () { inp.rangeAt = null; if (!inp.hasAttribute('aria-invalid')) return; inp.removeAttribute('aria-invalid'); msg.hidden = true; msg.textContent = ''; desc(false); };
    inp.rangeKeep = function (v) { if (inp.rangeAt !== null && v !== inp.rangeAt) inp.rangeOk(); };
    function outOfRange(v) {
      const hasLo = isFinite(lo), hasHi = isFinite(hi);
      if (!(hasLo && v < lo) && !(hasHi && v > hi)) return false;
      const u = o.unit ? ' ' + o.unit : '', end = hasLo && v < lo ? lo : hi, name = textOf(o.label) || o.ariaLabel || 'This value';
      const span = hasLo && hasHi ? 'from ' + show(lo) + ' to ' + show(hi) + u : hasLo ? 'of ' + show(lo) + u + ' or more' : 'of ' + show(hi) + u + ' or less';
      const text = name + ' takes a value ' + span + '. Set to ' + show(end) + u + '.';
      msg.textContent = text; msg.hidden = false; inp.setAttribute('aria-invalid', 'true'); desc(true);
      ui.announce(text);
      return true;
    }
    // what is typed counts as it is shown: a share kept as 0 to 1 and shown as 0 to 100 takes 45 for 0.45. Only for a power of
    // ten, seen at both ends and in the middle. A format that groups its digits (20,000) is read without the marks between them
    const grouped = /\d[,\s]\d{3}(?!\d)/.test(String(show(isFinite(hi) ? hi : 1234567)));
    const read = s => num(grouped ? String(s).replace(/(\d)[,\s](?=\d{3}(?!\d))/g, '$1') : s);
    const times = () => {
      const x = [lo, (lo + hi) / 2, hi], y = x.map(v => read(show(v))), p = Math.round(Math.log10((y[2] - y[0]) / (hi - lo))), k = Math.pow(10, p);
      return p && isFinite(p) && x.every((v, i) => Math.abs(y[i] - k * v) <= 0.02 * Math.abs(y[2] - y[0])) ? k : 1;
    };
    const typed = () => read(inp.value) / times();
    inp.addEventListener('change', () => {
      const v = typed();
      if (isFinite(v)) { inp.rangeAt = null; const out = outOfRange(v); if (!out) inp.rangeOk(); commit(v); if (out) inp.rangeAt = get(); }
      else if (o.empty && String(inp.value).trim() === '') { inp.rangeOk(); commit(null); } else inp.value = show(get());
    });
    inp.msg = msg;
    inp.addEventListener('keydown', ev => {
      const k = ev.key; let d = 0;
      if (k === 'ArrowUp') d = 1; else if (k === 'ArrowDown') d = -1; else if (k === 'PageUp') d = 10; else if (k === 'PageDown') d = -10;
      else if (k === 'Escape') { inp.value = show(get()); return; }
      if (!d) return;
      ev.preventDefault(); inp.rangeOk();
      const cur = isFinite(typed()) ? typed() : get();
      commit(nudge(isFinite(cur) ? cur : 0, ev.shiftKey ? d * 10 : d));
    });
    return inp;
  }

  // slider({ id, label, min, max, step, value, unit, format, decimals, log, live, help, hint, scale, onChange })
  // The number box carries the id (type into it, or app.input('#id', '15') in a test); the range is id-range.
  ui.slider = function (o) {
    const id = o.id || uid('slider'), min = +o.min, max = +o.max, log = !!o.log && min > 0 && max > min, N = 1000;
    const step = +o.step > 0 ? +o.step : 0, dec = o.decimals !== undefined ? o.decimals : step ? decimalsOf(step) : null;
    const snap = v => {
      v = clamp(v, min, max);
      if (step) v = clamp(+(min + Math.round((v - min) / step) * step).toFixed(Math.min(12, decimalsOf(step) + decimalsOf(min) + 1)), min, max);
      else if (log) v = clamp(Number(v.toPrecision(3)), min, max);
      return v;
    };
    const show = v => (!isFinite(v) ? '' : o.format ? o.format(v) : dec !== null ? v.toFixed(dec) : fmt.sig(v, 3));
    const toPos = v => (log ? Math.round(N * Math.log(v / min) / Math.log(max / min)) : v);
    const fromPos = p => (log ? min * Math.pow(max / min, clamp(p, 0, N) / N) : +p);
    const nudge = (v, d) => {
      let nv = snap(log ? fromPos(toPos(v) + d * 10) : v + d * (step || (max - min) / 100));
      if (nv === v && step) nv = snap(v + Math.sign(d) * step);
      return nv;
    };
    let val = snap(isFinite(+o.value) ? +o.value : min), last = val;
    const range = h('input', { type: 'range', class: 'ui-range', id: id + '-range', min: String(log ? 0 : min), max: String(log ? N : max), step: log ? '1' : step ? String(step) : 'any', 'aria-label': textOf(o.label) || id });
    const box = numBox(o, id, show, () => val, v => put(v, true), nudge, min, max);
    const valBox = h('span', { class: 'ui-numbox' }, box, o.unit ? h('span', { class: 'ui-unit', text: o.unit }) : null);
    function paint() {
      box.value = show(val); range.value = String(toPos(val));
      const lo = log ? 0 : min, hi = log ? N : max;
      range.style.setProperty('--fill', (hi > lo ? clamp((toPos(val) - lo) / (hi - lo) * 100, 0, 100) : 0).toFixed(2) + '%');
      range.setAttribute('aria-valuetext', show(val) + (o.unit ? ' ' + o.unit : ''));
    }
    function put(v, fire) {
      if (v === null || v === undefined || !isFinite(+v)) { paint(); return; }
      val = snap(+v); paint(); box.rangeKeep(val);
      if (fire && val !== last) { last = val; el.emit(val); } else if (!fire) last = val;
    }
    range.addEventListener('input', () => { box.rangeOk(); const v = snap(fromPos(+range.value)); if (o.live === false) { val = v; box.value = show(v); return; } put(v, true); });
    range.addEventListener('change', () => (box.rangeOk(), put)(fromPos(+range.value), true));
    range.addEventListener('keydown', ev => {
      const k = ev.key; let nv = null;
      if (k === 'ArrowUp' || k === 'ArrowRight') nv = nudge(val, ev.shiftKey ? 10 : 1); else if (k === 'ArrowDown' || k === 'ArrowLeft') nv = nudge(val, ev.shiftKey ? -10 : -1);
      else if (k === 'PageUp') nv = nudge(val, 10); else if (k === 'PageDown') nv = nudge(val, -10); else if (k === 'Home') nv = min; else if (k === 'End') nv = max;
      if (nv === null) return;
      ev.preventDefault(); box.rangeOk(); put(nv, true);
    });
    const scale = o.scale === false ? null : h('div', { class: 'ui-scale', 'aria-hidden': 'true' }, h('span', { text: show(min) }), h('span', { text: show(max) + (o.unit ? ' ' + o.unit : '') }));
    const el = valued(fieldBox('slider', o, id, h('div', { class: 'ui-slider-track' }, range, scale), valBox, id), () => val, put);
    el.appendChild(box.msg);
    el.input = box; el.range = range;
    el.setDisabled = d => { box.disabled = !!d; range.disabled = !!d; el.classList.toggle('is-disabled', !!d); };
    paint();
    if (o.disabled) el.setDisabled(true);
    if (o.onChange) el.onChange(o.onChange);
    return el;
  };

  // number({ id, label, value, min, max, step, unit, format, decimals, empty, width, help, hint, onChange })
  ui.number = function (o) {
    const id = o.id || uid('num'), min = isFinite(+o.min) && o.min !== null && o.min !== undefined ? +o.min : -Infinity, max = isFinite(+o.max) && o.max !== null && o.max !== undefined ? +o.max : Infinity, step = +o.step > 0 ? +o.step : 1;
    const show = v => (v === null || v === undefined || !isFinite(v) ? '' : o.format ? o.format(v) : o.decimals !== undefined ? v.toFixed(o.decimals) : String(+(+v).toFixed(10)));
    let val = o.value === null || o.value === undefined || !isFinite(+o.value) ? (o.empty ? null : clamp(0, min, max)) : clamp(+o.value, min, max), last = val;
    const box = numBox(o, id, show, () => val, v => put(v, true), (v, d) => clamp(+(v + d * step).toFixed(10), min, max), min, max);
    function put(v, fire) {
      if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) { if (!o.empty) { box.value = show(val); return; } val = null; }
      else if (!isFinite(+v)) { box.value = show(val); return; } else val = clamp(+v, min, max);
      box.value = show(val); box.rangeKeep(val);
      if (fire && val !== last) { last = val; el.emit(val); } else if (!fire) last = val;
    }
    const ctl = o.unit ? h('span', { class: 'ui-numbox wide' }, box, h('span', { class: 'ui-unit', text: o.unit })) : box;
    const el = valued(o.label ? fieldBox('number', o, id, ctl, null, id) : h('span', { class: 'ui-field ui-number bare', id: o.wrapId === false ? null : id + '-field' }, ctl), () => val, put);
    el.appendChild(box.msg);
    el.input = box; el.setDisabled = d => { box.disabled = !!d; };
    box.value = show(val);
    if (o.onChange) el.onChange(o.onChange);
    return el;
  };

  // stepper({ id, label, value, min, max, step, unit, format, decimals, onChange }): a number between minus and plus buttons
  ui.stepper = function (o) {
    const id = o.id || uid('step'), inner = ui.number(Object.assign({}, o, { label: null, help: null, hint: null, id: id, onChange: null, wrapId: false }));      // the field round the whole stepper carries id-field, and it alone
    const step = +o.step > 0 ? +o.step : 1;
    const dec = ui.button({ id: id + '-dec', icon: 'minus', ariaLabel: 'Decrease ' + (textOf(o.label) || 'value'), class: 'ui-step-btn', onClick: () => inner.set(inner.value - step, true) });
    const inc = ui.button({ id: id + '-inc', icon: 'plus', ariaLabel: 'Increase ' + (textOf(o.label) || 'value'), class: 'ui-step-btn', onClick: () => inner.set(inner.value + step, true) });
    const el = valued(fieldBox('stepper', o, id, h('div', { class: 'ui-stepper-row' }, dec, inner, inc), null, id), () => inner.value, (v, fire) => inner.set(v, fire));
    inner.onChange(v => el.emit(v));
    el.input = inner.input;
    if (o.onChange) el.onChange(o.onChange);
    return el;
  };

  // select({ id, label, items: [[value, label], ...] or [{ value, label, disabled }] or [{ group, items }], value, numeric, help, hint, onChange })
  ui.select = function (o) {
    const id = o.id || uid('sel');
    const sel = h('select', { class: 'input ui-select', id: id, 'aria-describedby': o.hint ? id + '-hint' : null, 'aria-label': !o.label && o.ariaLabel ? o.ariaLabel : null });
    const addItems = (parent, items) => {
      for (const it of items || []) {
        if (it && it.group) { parent.appendChild(addItems(h('optgroup', { label: it.group }), it.items)); continue; }
        const v = Array.isArray(it) ? it[0] : it && typeof it === 'object' ? it.value : it, t = Array.isArray(it) ? it[1] : it && typeof it === 'object' ? it.label : it;
        parent.appendChild(h('option', { value: String(v), text: t === undefined || t === null ? String(v) : String(t), disabled: it && it.disabled ? true : null }));
      }
      return parent;
    };
    addItems(sel, o.items);
    const conv = v => (o.numeric ? +v : v);
    if (o.value !== undefined && o.value !== null) sel.value = String(o.value);
    sel.addEventListener('change', () => el.emit(conv(sel.value)));
    const el = valued(o.label ? fieldBox('select', o, id, sel, null, id) : h('span', { class: 'ui-field ui-select bare', id: id + '-field' }, sel), () => conv(sel.value), (v, fire) => { sel.value = String(v); if (fire) el.emit(conv(sel.value)); });
    el.input = sel;
    el.setItems = items => { const v = sel.value; BL.clear(sel); addItems(sel, items); sel.value = v; };
    if (o.onChange) el.onChange(o.onChange);
    return el;
  };

  // seg({ id, label, items: [[value, label, title], ...] or [{ value, label, title, icon, disabled }], value, multi, min, size: 'small', block, idOf, buttonId, onChange })
  // One choice: a radio group (arrow keys move and choose). multi: toggle buttons, value is an array. Buttons are id-value.
  ui.seg = function (o) {
    const id = o.id || uid('seg'), multi = !!o.multi, idOf = o.idOf || safeId;
    let val = multi ? (Array.isArray(o.value) ? o.value.slice() : []) : o.value;
    const box = h('div', { class: 'seg ui-seg' + (o.size === 'small' ? ' small' : '') + (o.block ? ' block' : ''), id: id, role: multi ? 'group' : 'radiogroup', 'aria-labelledby': o.label ? id + '-label' : null, 'aria-label': !o.label ? o.ariaLabel || null : null });
    const same = (a, b) => String(a) === String(b), btns = [];
    const isOn = v => (multi ? val.some(x => same(x, v)) : same(val, v));
    for (const it of o.items || []) {
      const arr = Array.isArray(it), v = arr ? it[0] : it.value, t = arr ? it[1] : it.label, title = arr ? it[2] : it.title;
      const b = h('button', { type: 'button', id: o.buttonId ? o.buttonId(v) : id + '-' + idOf(v), 'data-v': String(v), title: title || null, disabled: !arr && it.disabled ? true : null, role: multi ? null : 'radio' }, !arr && it.icon ? ui.icon(it.icon, { size: 16 }) : null, !arr && it.icon ? h('span', { class: 'seg-word' }, t === undefined || t === null ? String(v) : t) : t === undefined || t === null ? String(v) : t);
      b.addEventListener('click', () => pick(v, true));
      btns.push([v, b]); box.appendChild(b);
    }
    function paint() {
      let any = false;
      for (const [v, b] of btns) {
        const on = isOn(v);
        if (multi) b.setAttribute('aria-pressed', String(on));
        else { b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; if (on) any = true; }
      }
      if (!multi && !any && btns.length) btns[0][1].tabIndex = 0;
    }
    function pick(v, fire) {
      let changed = true;
      if (multi) { const i = val.findIndex(x => same(x, v)); if (i >= 0) { if (val.length > (o.min || 0)) val.splice(i, 1); else changed = false; } else val.push(v); }
      else { changed = !same(val, v); val = v; }
      paint();
      if (fire && changed) el.emit(multi ? val.slice() : val, { clicked: v });
    }
    if (!multi) box.addEventListener('keydown', ev => {
      const k = ev.key, live = btns.filter(b => !b[1].disabled), i = live.findIndex(b => b[1] === document.activeElement);
      if (i < 0) return;
      let j = -1;
      if (k === 'ArrowRight' || k === 'ArrowDown') j = (i + 1) % live.length; else if (k === 'ArrowLeft' || k === 'ArrowUp') j = (i - 1 + live.length) % live.length;
      else if (k === 'Home') j = 0; else if (k === 'End') j = live.length - 1;
      if (j < 0) return;
      ev.preventDefault(); live[j][1].focus(); pick(live[j][0], true);
    });
    // an option whose value is "field" has the id <id>-field: the box round the choice then takes <id>-box
    const el = valued(o.label || o.help || o.hint ? fieldBox('segf', btns.some(b => b[1].id === id + '-field') ? Object.assign({}, o, { boxId: id + '-box' }) : o, id, box) : box, () => (multi ? val.slice() : val), (v, fire) => { if (multi) { val = Array.isArray(v) ? v.slice() : []; paint(); if (fire) el.emit(val.slice()); } else pick(v, fire); });
    el.group = box; el.button = v => { const b = btns.find(x => same(x[0], v)); return b ? b[1] : null; };
    paint();
    if (o.onChange) el.onChange(o.onChange);
    return el;
  };

  // toggle({ id, label, value, help, hint, check: true for a plain tick box, onChange }): a switch, value true or false
  ui.toggle = function (o) {
    const id = o.id || uid('tg');
    const inp = h('input', { type: 'checkbox', role: o.check ? null : 'switch', class: o.check ? 'ui-check' : 'ui-switch', id: id, 'aria-describedby': o.hint ? id + '-hint' : null });
    inp.checked = !!o.value;
    const row = h('div', { class: 'ui-toggle-row' }, h('label', { class: 'ui-toggle' + (o.check ? ' tick' : ''), 'for': id }, inp, h('span', { class: 'ui-toggle-text', id: id + '-label' }, o.label)), o.help ? ui.help(o.help, { label: textOf(o.label), id: id + '-help' }) : null);
    const el = valued(h('div', { class: 'ui-field ui-togglef' + (o.class ? ' ' + o.class : ''), id: id + '-field' }, row, o.hint ? h('p', { class: 'ui-hint', id: id + '-hint', text: o.hint }) : null),
      () => !!inp.checked, (v, fire) => { inp.checked = !!v; if (fire) el.emit(!!v); });
    inp.addEventListener('change', () => el.emit(!!inp.checked));
    el.input = inp; el.setDisabled = d => { inp.disabled = !!d; };
    if (o.onChange) el.onChange(o.onChange);
    return el;
  };

  // menu(button, { id, label, title, items: [...] or () => [...], onOpen }): a menu of links or actions that opens under its
  // button (a sheet along the bottom of a phone screen). Items: { label, sub, href, current, preset, check, onSelect(ev) }
  // (check: true or false makes it a tick box in the menu: its state is said and drawn at the item's end).
  // The menu sits in the page right after its button (so it follows it in reading and Tab order) and is placed on screen
  // with fixed coordinates. The button gets aria-haspopup and aria-expanded, and aria-controls while the menu is open. Focus
  // moves to the current (or first) item; the arrow keys, Home and End move; Escape closes and returns focus to the button,
  // as does choosing an item; Tab closes and moves on. A menu inside a dark stage carries .casework (its own colours).
  // Returns { el, open(), close(returnFocus), isOpen(), button }.
  ui.menu = function (btn, o) {
    o = o || {};
    const id = o.id || uid('menu');
    const el = h('div', { class: 'ui-menu', id: id, role: 'menu', tabindex: '-1', 'aria-label': o.label || null });
    const scrim = h('div', { class: 'ui-menu-scrim', 'aria-hidden': 'true' });
    btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false'); btn.removeAttribute('aria-controls');
    let isOpen = false, opener = null;      // opener: the key press that opened the menu, which its own key handler ignores
    const M = { el: el, button: btn, isOpen: () => isOpen };
    const L = { el: el, kind: 'menu', close: why => close(why === 'escape') };
    const itemEls = () => Array.from(el.querySelectorAll('.ui-menu-item'));
    const sheet = () => (window.innerWidth || 1280) < 560;
    function build() {
      BL.clear(el);
      if (o.title) el.appendChild(h('div', { class: 'ui-menu-title', 'aria-hidden': 'true', text: o.title }));
      // a toolbar that folds puts its folded tools first (btn.foldItems, set by the workbench), in their order
      const folded = typeof btn.foldItems === 'function' ? (btn.foldItems() || []) : [];
      for (const it of folded.concat((typeof o.items === 'function' ? o.items() : o.items) || [])) {
        const b = h(it.href ? 'a' : 'button', { id: it.id || null, class: 'ui-menu-item', role: it.check === undefined ? 'menuitem' : 'menuitemcheckbox', 'aria-checked': it.check === undefined ? null : String(!!it.check), tabindex: '-1', href: it.href || null, type: it.href ? null : 'button', 'aria-current': it.current ? 'true' : null, 'data-preset': it.preset !== undefined && it.preset !== null ? String(it.preset) : null },
          h('span', null, h('span', { class: 'ui-menu-label', text: it.label }), it.sub ? h('span', { class: 'ui-menu-sub', text: it.sub }) : null), it.check === undefined ? null : h('span', { class: 'ui-menu-check', 'aria-hidden': 'true' }, it.check ? ui.icon('check', { size: 16, stroke: 2.6 }) : null));
        b.addEventListener('click', ev => { close(!it.href); if (it.onSelect) it.onSelect(ev); });
        el.appendChild(b);
      }
    }
    function place() {
      const sh = sheet();
      el.classList.toggle('is-sheet', sh);
      if (sh) { el.style.left = ''; el.style.top = ''; return; }
      let r; try { r = btn.getBoundingClientRect(); } catch (e) { r = { left: 0, right: 0, top: 0, bottom: 0 }; }
      const vw = (document.documentElement && document.documentElement.clientWidth) || window.innerWidth || 1280, vh = window.innerHeight || 800;
      const w = el.offsetWidth || 260, hh = el.offsetHeight || 200;
      let left = r.left; if (left + w > vw - 8) left = Math.max(8, r.right - w);
      const above = r.bottom + hh + 8 > vh && r.top - hh - 8 > 0;
      el.style.left = Math.round(left) + 'px'; el.style.top = Math.round(above ? r.top - hh - 6 : r.bottom + 6) + 'px';
    }
    const outside = ev => { if (!el.contains(ev.target) && !btn.contains(ev.target)) close(false); };
    const onResize = () => close(false);
    const onScroll = ev => { if (isOpen && !(ev && ev.target && el.contains && ev.target !== document && el.contains(ev.target))) place(); };
    function onKey(ev) {
      if (!isOpen || ev === opener) return;
      if (ev.key === 'Escape') { ev.preventDefault(); if (ev.stopPropagation) ev.stopPropagation(); close(true); return; }
      if (ev.key === 'Tab') { close(false); try { btn.focus(); } catch (e) { /* ignore */ } return; }
      const items = itemEls(), i = items.indexOf(document.activeElement);
      let j = -1;
      if (ev.key === 'ArrowDown') j = i < 0 ? 0 : (i + 1) % items.length; else if (ev.key === 'ArrowUp') j = i < 0 ? items.length - 1 : (i - 1 + items.length) % items.length;
      else if (ev.key === 'Home') j = 0; else if (ev.key === 'End') j = items.length - 1;
      if (j >= 0 && items[j]) { ev.preventDefault(); items[j].focus(); }
    }
    el.addEventListener('keydown', onKey);
    // the menu closes when the focus moves to anything outside it and its button
    el.addEventListener('focusout', ev => { const to = ev.relatedTarget; if (isOpen && to && !el.contains(to) && !btn.contains(to)) close(false); });
    function open(last) {
      if (isOpen) return M;
      build(); isOpen = true;
      el.classList.toggle('casework', !!(btn.closest && btn.closest('.screen, .wb-stage.screen')));
      const host = btn.parentNode || document.body, after = btn.parentNode ? btn.nextSibling : null;
      if (sheet()) host.insertBefore(scrim, after);
      host.insertBefore(el, sheet() ? scrim.nextSibling : after);
      el.setAttribute('data-state', 'enter');
      place();
      btn.setAttribute('aria-expanded', 'true'); btn.setAttribute('aria-controls', id);
      ui.layers.push(L);
      document.addEventListener('pointerdown', outside, true); window.addEventListener('resize', onResize); window.addEventListener('scroll', onScroll, true);
      const items = itemEls(), cur = items.find(x => x.getAttribute('aria-current') === 'true'), f = last ? items[items.length - 1] : cur || items[0];
      try { (f || el).focus(); } catch (e) { /* focus is a nicety */ }
      if (o.onOpen) o.onOpen(M);
      return M;
    }
    function close(returnFocus) {
      if (!isOpen) return;
      isOpen = false; ui.layers.remove(L);
      btn.setAttribute('aria-expanded', 'false'); btn.removeAttribute('aria-controls');
      document.removeEventListener('pointerdown', outside, true); window.removeEventListener('resize', onResize); window.removeEventListener('scroll', onScroll, true);
      scrim.remove();
      layerOut(el, () => { if (!isOpen) { el.remove(); el.removeAttribute('data-state'); } });
      if (returnFocus) { try { btn.focus(); } catch (e) { /* ignore */ } }
    }
    btn.addEventListener('click', ev => { ev.preventDefault(); if (isOpen) close(true); else open(); });
    btn.addEventListener('keydown', ev => {
      if (!isOpen && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) { ev.preventDefault(); opener = ev; open(ev.key === 'ArrowUp'); }
      else if (isOpen && ev.key === 'Escape') { ev.preventDefault(); close(true); }
    });
    scrim.addEventListener('click', () => close(true));
    M.open = open; M.close = close;
    return M;
  };

  // chips({ view, items: [{ id, title, hint }] (default BL.PRESETS[view]), current, id, title, idPrefix, onPick, wrap }): the
  // ready-made set-ups of a section. Each chip is a link to #view-id with the id view-preset-id and data-preset. The chips sit
  // on one line: those that do not fit move into a "More set-ups (n)" menu (the current one always stays in sight). On a phone
  // (below 768 px) the line gives way to one "Set-ups (n)" button that opens the whole list. wrap: true shows every chip,
  // wrapping onto more lines, at every width. menu: true (the workbench head) keeps the links in the page, out of sight, and shows
  // one button beside the title, named for the current set-up (else "Set-ups (n)"), that opens the list. nav.setCurrent(id)
  // marks another set-up; nav.fit() measures again.
  ui.chips = function (o) {
    const view = o.view, list = o.items || (BL.PRESETS && BL.PRESETS[view]) || [], pre = o.idPrefix || view + '-preset-', nid = o.id || view + '-presets';
    const asMenu = !!o.menu && !o.wrap;
    const nav = h('nav', { class: 'ui-chips' + (o.wrap ? ' is-wrap' : '') + (asMenu ? ' is-menu' : ''), id: nid, 'aria-label': o.ariaLabel || 'Ready-made set-ups' });
    let current = o.current === undefined || o.current === null ? null : String(o.current);
    const go = (pid, ev) => {
      if (ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button === 1)) return;      // a new tab or window keeps the link
      if (ev && ev.preventDefault) ev.preventDefault();
      if (o.onPick) o.onPick(pid); else BL.go(view + '-' + pid);
    };
    const chips = list.map(p => {
      const a = h('a', { class: 'ui-chip', id: pre + p.id, href: '#' + view + '-' + p.id, 'data-preset': p.id, title: p.hint || null, 'aria-current': String(p.id) === current ? 'true' : null }, p.title);
      a.addEventListener('click', ev => go(p.id, ev));
      return a;
    });
    const row = h('div', { class: 'ui-chips-row', hidden: asMenu ? true : null }, chips);
    const moreLabel = h('span', { text: 'More set-ups' });
    const more = h('button', { type: 'button', class: 'ui-chips-more', id: nid + '-more', hidden: true }, moreLabel, ui.icon('chevron-down', { size: 14 }));
    const countText = (o.title && o.title !== false ? o.title : 'Set-ups') + ' (' + list.length + ')';
    const openText = h('span', { class: 'ui-chips-open-text' });
    const openBtn = h('button', { type: 'button', class: 'ui-chips-open', id: nid + '-open' }, ui.icon('layers', { size: 16 }), openText, ui.icon('chevron-down', { size: 14 }));
    const labelOpen = () => {
      const cur = asMenu && current !== null ? list.find(p => String(p.id) === current) : null;
      openText.textContent = cur ? cur.title : countText;
      if (cur) { openBtn.setAttribute('aria-label', 'Set-ups (' + list.length + '): ' + cur.title); openBtn.title = 'Set-ups (' + list.length + '): ' + cur.title; } else { openBtn.removeAttribute('aria-label'); openBtn.removeAttribute('title'); }
    };
    if (o.switcher) return setupSwitcher(o, nav, list, row, nid, countText, () => current, c => { current = c; }, go);
    labelOpen();
    const itemsOf = onlyHidden => chips.filter(c => !onlyHidden || c.classList.contains('is-over')).map(c => {
      const pid = c.getAttribute('data-preset'), p = list.find(x => String(x.id) === pid) || {};
      return { label: p.title || pid, sub: p.hint || null, href: '#' + view + '-' + pid, current: pid === current, preset: pid, onSelect: ev => go(p.id !== undefined ? p.id : pid, ev) };
    });
    ui.menu(more, { id: nid + '-menu', label: 'More set-ups', items: () => itemsOf(true) });
    ui.menu(openBtn, { id: nid + '-sheet', label: 'Set-ups', title: 'Set-ups', items: () => itemsOf(false) });
    if (o.title !== false && !asMenu) nav.appendChild(h('span', { class: 'ui-chips-title', text: o.title || 'Set-ups' }));
    nav.appendChild(row); nav.appendChild(more); nav.appendChild(openBtn);
    if (!list.length) nav.hidden = true;
    // keep what fits on one line; the rest goes into the menu (measured in the browser: on resize, and when the fonts arrive)
    function fit() {
      if (o.wrap || asMenu || !nav.isConnected || !row.offsetParent) return;
      for (const c of chips) c.classList.remove('is-over');
      more.hidden = true;
      if (row.scrollWidth <= row.clientWidth + 1) return;
      moreLabel.textContent = 'More set-ups (' + chips.length + ')'; more.hidden = false;
      const gap = 6, avail = row.clientWidth - 6, cur = chips.find(c => c.getAttribute('aria-current') === 'true');
      let used = cur ? cur.offsetWidth : 0, n = 0, full = false;
      for (const c of chips) {
        if (c === cur) continue;
        const w = c.offsetWidth, next = used + (used ? gap : 0) + w;
        if (!full && next <= avail) used = next; else { full = true; c.classList.add('is-over'); n++; }
      }
      if (n) moreLabel.textContent = 'More set-ups (' + n + ')'; else more.hidden = true;
    }
    nav.fit = fit;
    nav.setCurrent = c => {
      current = c === undefined || c === null ? null : String(c);
      for (const b of chips) { if (b.getAttribute('data-preset') === current) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
      labelOpen(); fit();
    };
    if (!o.wrap && !asMenu) {
      // refitted on the next frame: refitting inside the observer changes the row it observes (a "ResizeObserver loop" error)
      let fitFrame = 0;
      ui.onSize(nav, () => { if (!fitFrame) fitFrame = requestAnimationFrame(() => { fitFrame = 0; fit(); }); });      // without it the chips still work, all on view
      try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fit()); } catch (e) { /* ignore */ }
    }
    return nav;
  };

  // The set-up switcher of a workbench head (ui.chips with switcher: <workbench id>; one for all labs). A disclosure, not a
  // menu: #<nid>-open (aria-expanded) shows the current set-up's name and "3 of 7" in mono; #<wb>-setup-prev and -next step
  // through the set-ups; its panel #<wb>-setup-panel (.casework, not modal) holds a labelled filter box above eight set-ups, a
  // role="listbox" #<wb>-setup-list grouped by each set-up's group (headings in the order first met; two columns in an inner
  // .setup-cols above eight, one at compact) and "Reset set-up". Arrows move, Enter picks, Escape closes; focus goes back to the
  // button. A set-up with hidden: true is left out of the list, its count, the steps and the palette (still known to
  // wb.setup); short: a shorter name for the button below the expanded tier. The chip links #<view>-preset-<p> stay in the
  // page, hidden. nav.setCurrent(id), nav.setChanged(bool), nav.setResettable(bool) (Reset set-up shows only while true),
  // nav.current() (the id shown, or null; nav.onCurrent() hears a change), nav.step(+1 | -1), nav.open(), nav.close(), nav.fit()
  // (nothing to measure), nav.onReset (set by the workbench before "Reset set-up" goes to the set-up again).
  function setupSwitcher(o, nav, list, row, nid, countText, getCur, setCur, go) {
    const wbId = o.switcher, view = o.view;
    nav.classList.add('is-menu', 'setup');
    nav.setAttribute('aria-label', o.ariaLabel || 'Set-ups');
    const shown = () => list.filter(p => !p.hidden);
    const cur = () => { const c = getCur(); return c === null ? null : list.find(p => String(p.id) === c) || null; };
    let changed = false, canReset = false, isOpen = false, active = -1, filterText = '';
    // the words of the button: the set-up's name when the address names one or the trainee has picked it; a lab opened from the
    // menu says "Set-ups (n)". Everything else (the list, the steps, Reset set-up) goes by the set-up that is open
    const chosen = () => {
      const c = cur(); if (!c || WBK.picked.get(wbId) === String(c.id)) return c;
      let r = null; try { r = BL.route ? BL.route() : null; } catch (e) { /* a page of its own */ }
      return r && r.name === view && !r.arg ? null : c;
    };
    const take = (p, ev) => { WBK.picked.set(wbId, String(p.id)); go(p.id, ev); };
    // at compact the words are hidden text (the count shows): data-v4-allow-clip marks that clip as meant
    const nameEl = h('span', { class: 'nm ui-chips-open-text', 'data-v4-allow-clip': '' }), shortEl = h('span', { class: 'nm-short', 'aria-hidden': 'true', 'data-v4-allow-clip': '' });
    const nEl = h('span', { class: 'n' }), chEl = h('span', { class: 'chip accent setup-changed', text: 'changed', hidden: true });
    const openBtn = h('button', { type: 'button', class: 'btn ui-chips-open setup-open', id: nid + '-open', 'aria-expanded': 'false', 'aria-controls': wbId + '-setup-panel' }, ui.icon('layers', { size: 16, class: 'setup-ic' }), nameEl, shortEl, chEl, nEl, ui.icon('chevron-down', { size: 14 }));
    const prev = ui.button({ id: wbId + '-setup-prev', icon: 'chevron-left', ariaLabel: 'Previous set-up', class: 'icon-only setup-step', onClick: () => step(-1) });
    const next = ui.button({ id: wbId + '-setup-next', icon: 'chevron-right', ariaLabel: 'Next set-up', class: 'icon-only setup-step', onClick: () => step(1) });
    const filter = h('input', { type: 'search', class: 'setup-filter-input', id: wbId + '-setup-filter', autocomplete: 'off', spellcheck: 'false', 'aria-controls': wbId + '-setup-list' });
    const filterBox = h('label', { class: 'ui-input setup-filter' }, ui.icon('search', { size: 16 }), h('span', { class: 'sr', text: 'Filter the set-ups' }), filter);
    const listEl = h('div', { class: 'setup-list', id: wbId + '-setup-list', role: 'listbox', tabindex: '0', 'aria-label': 'Set-ups' });
    const reset = ui.button({ id: wbId + '-setup-reset', label: 'Reset set-up', kind: 'quiet', size: 'small', icon: 'reset', onClick: () => doReset() });
    const foot = h('div', { class: 'setup-foot' }, h('span', { text: 'A set-up replaces the controls, not your results.' }), reset);
    const panel = h('div', { class: 'setup-panel casework', id: wbId + '-setup-panel', hidden: true }, filterBox, listEl, foot);
    BL.clear(nav);
    nav.appendChild(row); nav.appendChild(prev); nav.appendChild(openBtn); nav.appendChild(next); nav.appendChild(panel);
    let opts = [];
    function label() {
      const all = shown(), now = cur(), c = chosen(), at = now ? all.indexOf(now) : -1, i = c ? at : -1;
      const nm = c ? c.title : countText.replace(/\(\d+\)/, '(' + all.length + ')');
      nameEl.textContent = nm;
      shortEl.textContent = c && c.short ? c.short : nm; shortEl.hidden = !(c && c.short);
      nav.classList.toggle('has-short', !!(c && c.short));
      // with no set-up chosen the count stands alone (shown at compact, where the name is not)
      nEl.textContent = i >= 0 ? (i + 1) + ' of ' + all.length : all.length + ' set-ups'; nEl.hidden = !c && !all.length; nEl.classList.toggle('is-count', i < 0);
      if (c && i < 0) nEl.hidden = true;
      chEl.hidden = !(now && changed);
      openBtn.setAttribute('aria-label', (c ? 'Set-up: ' + c.title : nm) + (now && changed ? ', changed' : '') + (i >= 0 ? ', ' + (i + 1) + ' of ' + all.length : ''));
      const stepOk = all.length > 1 || (all.length === 1 && at < 0);
      prev.setAttribute('aria-disabled', String(!stepOk)); next.setAttribute('aria-disabled', String(!stepOk));
      prev.hidden = next.hidden = all.length < 2 && at >= 0;
      // Reset set-up shows only where the workbench can put the set-up's values back (nav.setResettable); the sheet's Reset follows
      reset.hidden = !now || !canReset;
      const sheetReset = document.getElementById(wbId + '-sheet-reset'); if (sheetReset && sheetReset.hidden !== reset.hidden) sheetReset.hidden = reset.hidden;
      nav.hidden = !list.length;
    }
    function build() {
      BL.clear(listEl); opts = [];
      const all = shown(), q = filterText.trim().toLowerCase(), c = cur();
      filterBox.hidden = all.length <= 8;
      filter.placeholder = 'Filter ' + all.length + ' set-ups';
      const groups = [], byName = new Map();
      all.forEach((p, i) => {
        const hay = (p.title + ' ' + (p.hint || '') + ' ' + (p.group || '')).toLowerCase();
        if (q && hay.indexOf(q) < 0) return;
        const g = p.group || '';
        if (!byName.has(g)) { byName.set(g, []); groups.push(g); }
        byName.get(g).push([p, i]);
      });
      const cols = h('div', { class: 'setup-cols' + (all.length > 8 ? ' is-two' : '') });
      const optEl = (p, i) => {
        const on = c === p, sid = wbId + '-setup-opt-' + safeId(p.id);
        const el = h('div', { class: 'setup-opt', id: sid, role: 'option', 'aria-selected': String(on), 'data-preset': String(p.id), 'aria-posinset': String(i + 1), 'aria-setsize': String(all.length) },
          h('span', { class: 'k', 'aria-hidden': 'true', text: String(i + 1) }),
          h('span', { class: 't' }, p.title, on && changed ? h('span', { class: 'chip accent changed', text: 'changed' }) : null, p.hint ? h('span', { class: 'hint', text: p.hint }) : null),
          on ? ui.icon('check', { size: 16 }) : null);
        el.addEventListener('pointerdown', ev => ev.preventDefault());       // the list keeps the focus
        el.addEventListener('click', ev => pick(p, ev));
        el.addEventListener('pointermove', () => { const k = opts.indexOf(el); if (k >= 0 && k !== active) setActive(k, false); });
        opts.push(el);
        return el;
      };
      if (groups.length === 1 && groups[0] === '') { for (const [p, i] of byName.get('')) cols.appendChild(optEl(p, i)); }
      else groups.forEach((g, gi) => {
        const hid = wbId + '-setup-g' + gi, items = byName.get(g);
        cols.appendChild(h('div', { class: 'setup-g', role: 'group', 'aria-labelledby': hid },
          h('div', { class: 'setup-h', id: hid }, h('span', { class: 'eyebrow', text: g || 'Other' }), h('span', { class: 'n', text: String(items.length), 'aria-hidden': 'true' })),
          items.map(([p, i]) => optEl(p, i))));
      });
      if (!opts.length) cols.appendChild(h('p', { class: 'setup-none', text: 'No set-up matches.' }));
      listEl.appendChild(cols);
      const ci = opts.findIndex(e => e.getAttribute('aria-selected') === 'true');
      setActive(ci >= 0 ? ci : opts.length ? 0 : -1, true);
    }
    function setActive(k, scroll) {
      opts.forEach((e, j) => e.classList.toggle('is-active', j === k));
      active = k;
      const e = opts[k];
      if (e) { listEl.setAttribute('aria-activedescendant', e.id); filter.setAttribute('aria-activedescendant', e.id); if (scroll) { try { e.scrollIntoView({ block: 'nearest' }); } catch (er) { /* ignore */ } } }
      else { listEl.removeAttribute('aria-activedescendant'); filter.removeAttribute('aria-activedescendant'); }
    }
    let offLayer = null;
    const outside = ev => { if (!nav.contains(ev.target)) close(false); };
    function open() {
      if (isOpen) return;
      isOpen = true; filterText = ''; filter.value = '';
      build(); panel.hidden = false; openBtn.setAttribute('aria-expanded', 'true');
      offLayer = ui.layers.push(panel, { close: () => close(true), kind: 'setup' });
      document.addEventListener('pointerdown', outside, true);
      try { (filterBox.hidden ? listEl : filter).focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      const a = opts[active]; if (a) { try { a.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ } }
    }
    function close(focusBack) {
      if (!isOpen) return;
      isOpen = false; panel.hidden = true; openBtn.setAttribute('aria-expanded', 'false');
      if (offLayer) { offLayer(); offLayer = null; }
      document.removeEventListener('pointerdown', outside, true);
      if (focusBack) { try { openBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
    function pick(p, ev) {
      if (ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey)) return;
      close(true);
      // the page arrives with the focus on the element of the same id (core.js), so the trainee stays on the switcher
      take(p, ev);
    }
    function step(d) {
      const all = shown(); if (!all.length) return;
      const c = cur(), i = c ? all.indexOf(c) : -1;
      const j = i < 0 ? (d > 0 ? 0 : all.length - 1) : (i + d + all.length) % all.length;
      if (j === i) return;
      take(all[j]);
    }
    function doReset() {
      const c = cur(); if (!c) return;
      close(true);
      if (typeof nav.onReset === 'function') nav.onReset();
      WBK.picked.set(wbId, String(c.id));
      if (o.onPick) o.onPick(c.id); else BL.go(view + '-' + c.id);
    }
    openBtn.addEventListener('click', () => { if (isOpen) close(true); else open(); });
    openBtn.addEventListener('keydown', ev => { if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && !isOpen) { ev.preventDefault(); open(); } });
    const keys = ev => {
      const k = ev.key;
      if (k === 'ArrowDown' || k === 'ArrowUp') { ev.preventDefault(); if (!opts.length) return; setActive(active < 0 ? 0 : clamp(active + (k === 'ArrowDown' ? 1 : -1), 0, opts.length - 1), true); }
      else if ((k === 'Home' || k === 'End') && ev.currentTarget === listEl) { ev.preventDefault(); setActive(k === 'Home' ? 0 : opts.length - 1, true); }
      else if (k === 'Enter') { ev.preventDefault(); const e = opts[active]; if (e) { const p = list.find(x => String(x.id) === e.getAttribute('data-preset')); if (p) pick(p); } }
      else if (k === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(true); }
      // Tab goes on to Reset set-up while it shows (the panel stays open until the focus leaves it); else out, and the panel closes
      else if (k === 'Tab') { if (!ev.shiftKey && !reset.hidden) { ev.preventDefault(); reset.focus(); } else close(false); }
    };
    reset.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(true); } });
    listEl.addEventListener('keydown', keys); filter.addEventListener('keydown', keys);
    filter.addEventListener('input', () => { filterText = filter.value; build(); });
    panel.addEventListener('focusout', ev => { const t = ev.relatedTarget; if (t && !nav.contains(t)) close(false); });
    nav.fit = () => {};
    nav.setCurrent = c => {
      setCur(c === undefined || c === null ? null : String(c));
      for (const a of Array.from(row.children)) { if (a.getAttribute('data-preset') === getCur()) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }
      label(); frame(() => { if (nav.isConnected) label(); }); if (isOpen) build();      // again when the page has written its address
      if (typeof nav.onCurrent === 'function') nav.onCurrent();
    };
    nav.current = () => getCur();
    nav.setChanged = on => { on = !!on; if (on === changed) return; changed = on; label(); if (isOpen) build(); };
    nav.setResettable = on => { on = !!on; if (on === canReset) return; canReset = on; label(); };
    nav.step = step; nav.open = open; nav.close = close; nav.button = openBtn; nav.panel = panel;
    label();
    return nav;
  }

  // notice({ id, textId, text, class }): the statement about named machines as ONE quiet line beside the machine picker: "Matched to
  // published data, not the manufacturer's; not affiliated with or endorsed by any manufacturer." and a link, "About these data", to the full statement
  // (BL.machines.notice) on the About page (section about-machines). The line is always visible and never folded. The element with
  // id textId (default id-text) holds the line's text. A caller's own text (not the machines statement itself) replaces the line.
  const NOTICE_LINE = 'Matched to published data, not the manufacturer’s; not affiliated with or endorsed by any manufacturer.';
  ui.notice = function (o) {
    o = o || {};
    const id = o.id || uid('notice');
    const own = o.text !== undefined && o.text !== null && String(o.text) !== String((BL.machines && BL.machines.notice) || '') ? String(o.text) : null;
    const link = h('a', { class: 'ui-notice-more', href: '#about', id: id + '-link' }, 'About these data');
    link.addEventListener('click', ev => {
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button === 1) return;
      ev.preventDefault(); BL.go('about');
      let tries = 0;
      const find = () => { const t = document.getElementById('about-machines'); if (t && t.scrollIntoView) { try { t.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); } catch (e) { /* the page is open anyway */ } } else if (++tries < 12) requestAnimationFrame(find); };
      requestAnimationFrame(find);
    });
    return h('p', { class: 'ui-notice' + (o.class ? ' ' + o.class : ''), id: id },
      ui.icon('info', { size: 16, class: 'ui-notice-icon' }),
      h('span', { class: 'ui-notice-line' }, h('span', { id: o.textId || id + '-text', text: own || NOTICE_LINE }), ' ', link));
  };
  // hint(content, { id }): one quiet line of guidance (no box, no fill), for under the stage. el.set(content) replaces the text.
  ui.hint = function (content, o) {
    o = o || {};
    const text = h('span', { class: 'ui-hintline-text' });
    const el = h('p', { class: 'ui-hintline' + (o.class ? ' ' + o.class : ''), id: o.id || null }, ui.icon('info', { size: 14, class: 'ui-hintline-icon' }), text);
    const put = c => { if (c === undefined || c === null || c === false) return; if (Array.isArray(c)) c.forEach(put); else text.appendChild(typeof c === 'object' && c.nodeType ? c : document.createTextNode(String(c))); };
    el.set = c => { BL.clear(text); put(c); return el; };
    el.set(content);
    return el;
  };
  // badge(text, state): a small status chip; state 'good' | 'warn' | 'bad' | 'accent' | ''. Status chips carry an icon.
  ui.badge = function (text, state, o) {
    const ic = { good: 'check', warn: 'warning', bad: 'warning' }[state];
    return h('span', { class: 'chip' + (state ? ' ' + state : ''), id: (o && o.id) || null }, ic ? ui.icon(ic, { size: 13, stroke: 2.2 }) : null, text);
  };

  // ================================================================ results
  // tile({ id, label, value, unit, sub, state: 'good' | 'warn' | 'bad', stateLabel, help, format }): el.update({...}), el.value
  const STATE_WORD = { good: 'Pass', warn: 'Check', bad: 'Fail' };
  ui.tile = function (o) {
    const id = o.id || uid('tile');
    const v = h('b', { class: 'ui-tile-num', id: id + '-value' }), u = h('span', { class: 'ui-tile-unit' }), sub = h('div', { class: 'ui-tile-sub', id: id + '-sub' }), st = h('span', { class: 'ui-tile-state', id: id + '-state' });
    const el = h('div', { class: 'ui-tile' + (o.class ? ' ' + o.class : ''), id: id, role: 'group', 'aria-labelledby': id + '-label' },
      h('div', { class: 'ui-tile-label' }, h('span', { id: id + '-label' }, o.label), o.help ? ui.help(o.help, { label: textOf(o.label), id: id + '-help' }) : null, st),
      h('div', { class: 'ui-tile-value' }, v, u), sub);
    const cur = { value: null, unit: o.unit || '', sub: o.sub || '', state: o.state || '', stateLabel: o.stateLabel || '' };
    el.update = function (p) {
      Object.assign(cur, p || {});
      const x = cur.value;
      v.textContent = x === undefined || x === null || x === '' || (typeof x === 'number' && !isFinite(x)) ? '–' : typeof x === 'number' ? (o.format ? o.format(x) : fmt.sig(x, 3)) : String(x);
      u.textContent = cur.unit ? (cur.unit === '%' ? '%' : cur.unit) : '';
      // a long value is set one step smaller (two for a very long one) and may then wrap; it is never cut
      const len = v.textContent.length + (u.textContent ? 0.6 * (u.textContent.length + 1) : 0);
      el.classList.toggle('is-long', len > 10 && len <= 13); el.classList.toggle('is-xlong', len > 13);
      sub.textContent = cur.sub || ''; sub.hidden = !cur.sub;
      BL.clear(st);
      if (cur.state) { el.setAttribute('data-state', cur.state); st.appendChild(ui.badge(cur.stateLabel || STATE_WORD[cur.state] || cur.state, cur.state)); } else el.removeAttribute('data-state');
      return el;
    };
    symSplit(el.querySelector('.ui-tile-label > span'));
    Object.defineProperty(el, 'value', { configurable: true, get: () => cur.value, set: x => el.update({ value: x }) });
    el.set = p => el.update(p && typeof p === 'object' ? p : { value: p });
    el.update({ value: o.value });
    return el;
  };
  // tiles(list, { id, dense, hideUntilValue }): hideUntilValue keeps the whole row hidden (the hidden attribute, which the
  // global rule makes display: none) until one of its tiles has a value, and shows it as soon as a tile is updated with one.
  // Tiles added later with appendChild are watched too. el.sync() re-checks by hand.
  ui.tiles = function (list, o) {
    o = o || {};
    const el = h('div', { class: 'ui-tiles' + (o.dense ? ' dense' : ''), id: o.id || null }, list || []);
    if (o.hideUntilValue) {
      const filled = t => { const v = t && t.value; return !(v === undefined || v === null || v === '' || (typeof v === 'number' && !isFinite(v))); };
      const sync = () => { el.hidden = !Array.from(el.children).some(filled); };
      const watch = t => {
        if (!t || typeof t.update !== 'function' || t._tilesWatched) return;
        t._tilesWatched = true;
        const u = t.update;
        t.update = function () { const r = u.apply(this, arguments); sync(); return r; };
      };
      const add = el.appendChild;
      el.appendChild = function (c) { watch(c); const r = add.call(this, c); sync(); return r; };
      Array.from(el.children).forEach(watch);
      el.sync = sync; sync();
    }
    return el;
  };

  // table({ id, columns, rows, caption, label, showCaption, sortable, sortBy, sortDir, empty, dense, frozen, stack, long })
  // columns: [{ key, label, labelHtml, unit, num, format, html, value, cellId, wide, cls, sort, rowHeader, check }] or labels.
  // rows: arrays or objects. A row object may carry key (setRows then patches that row in place: a node cell that is the same
  // node is left where it is, so focus and the caret in a field stay), rowId (data-row), group (a title row: { group: 'Title' })
  // and cls. A cell may be a value, a node, or { value, text, state: 'off' | 'ok' | 'warn', word }: an out-of-tolerance cell
  // carries a word ("Out of tolerance" unless word says otherwise), never colour alone. column.check(value, row) may give that
  // state too. The table is always named: caption (visually hidden unless showCaption), else label, else the heading just before
  // it (tidyPage). th carry scope; a rowHeader column is th scope="row". From six columns the first column is frozen (frozen:
  // false leaves it); from five columns (or stack: true) the table turns into label-and-value records at the compact tier
  // (stack: false keeps the grid). Every control in a cell with no name of its own is named "<row header>, <column>" (tidyPage).
  // Returns the wrap: .table, .setRows(rows), .rows().
  const CELL_WORD = { off: 'Out of tolerance', warn: 'Near the limit', ok: 'Within tolerance' };
  ui.table = function (o) {
    const id = o.id || uid('tbl'), cols = (o.columns || []).map(c => (typeof c === 'string' ? { label: c } : c));
    const frozen = o.frozen === undefined ? cols.length >= 6 : !!o.frozen, stack = o.stack === undefined ? cols.length >= 5 : !!o.stack;
    const t = h('table', { class: 'tbl ui-table' + (o.dense ? ' dense' : '') + (frozen ? ' frozen' : '') + (stack ? ' stackable' : ''), id: id, 'data-stack': stack ? 'yes' : 'no', 'data-frozen': frozen ? 'yes' : 'no' });
    if (o.caption) t.appendChild(h('caption', { class: o.showCaption ? 'ui-caption' : 'sr', id: id + '-caption', text: o.caption }));
    else if (o.label) t.setAttribute('aria-label', String(o.label));
    const head = h('tr'), tb = h('tbody'), ths = [];
    let rows = [], sortBy = o.sortBy === undefined ? null : o.sortBy, dir = o.sortDir || 1;
    const colText = c => (c.label === undefined ? '' : String(c.label)) + (c.unit ? ' (' + c.unit + ')' : '');
    cols.forEach((c, i) => {
      const th = h('th', { scope: 'col', class: (c.num ? 'n' : '') + (c.wide ? ' w' : '') || null });
      const lab = c.labelHtml ? h('span', { html: c.labelHtml }) : h('span', { text: c.label === undefined ? '' : String(c.label) });
      const unit = c.unit ? h('span', { class: 'u', text: c.unit }) : null;
      if (o.sortable && c.sort !== false) {
        const b = h('button', { type: 'button', class: 'ui-sort', id: id + '-sort-' + (c.key || i) }, lab, unit, ui.icon('chevron-down', { size: 14, class: 'ui-sort-ind' }));
        b.addEventListener('click', () => { if (sortBy === i) dir = -dir; else { sortBy = i; dir = 1; } render(); });
        th.appendChild(b);
      } else { th.appendChild(lab); if (unit) th.appendChild(unit); }
      ths.push(th); head.appendChild(th);
    });
    t.appendChild(h('thead', null, head)); t.appendChild(tb);
    const cell = (r, c, i) => (Array.isArray(r) ? r[i] : r ? r[c.key] : undefined);
    const isBox = v => !!(v && typeof v === 'object' && !v.nodeType && !Array.isArray(v) && ('value' in v || 'text' in v || 'state' in v));
    const raw = v => (isBox(v) ? v.value : v);
    const sortVal = (r, c, i) => {
      if (c.value) return c.value(r);
      const v = raw(cell(r, c, i));
      if (typeof v === 'number') return v;
      const s = v && v.nodeType ? v.textContent : String(v === undefined || v === null ? '' : v), n = num(s.replace(/[^0-9eE+\-.,−]/g, ''));
      return c.num && isFinite(n) ? n : s.toLowerCase();
    };
    const keyOf = r => (r && !Array.isArray(r) && r.key !== undefined && r.key !== null ? String(r.key) : null);
    // what a cell shows: a node, html, or text; with its state word
    function fill(td, r, c, i) {
      const v0 = cell(r, c, i), box = isBox(v0), v = box ? (v0.text !== undefined ? v0.text : v0.value) : v0;
      const state = box && v0.state ? v0.state : c.check ? c.check(raw(v0), r) : null;
      const cls = (c.num ? 'n' : '') + (c.wide ? ' w' : '') + (c.cls ? ' ' + (typeof c.cls === 'function' ? c.cls(r) : c.cls) : '') + (state === 'off' ? ' off' : state === 'ok' ? ' ok' : state === 'warn' ? ' warn' : '');
      if (cls.trim()) td.className = cls.trim(); else td.removeAttribute('class');
      const word0 = td.lastElementChild && td.lastElementChild.classList.contains('cell-word') ? td.lastElementChild : null;
      if (word0) word0.remove();
      if (v && v.nodeType) { if (td.firstChild !== v || td.childNodes.length !== 1) { BL.clear(td); td.appendChild(v); } }
      else if (c.html && typeof v === 'string') td.innerHTML = v;
      // Round only the displayed number. Sorting, calculations and exports keep the original value.
      else if (typeof v === 'number') td.textContent = !isFinite(v) ? '–' : c.format ? c.format(v) : Number.isInteger(v) ? String(v) : fmt.sig(v, 6);
      else td.textContent = v === undefined || v === null ? '–' : String(v);
      if (state && state !== 'ok' || (box && v0.word)) td.appendChild(h('small', { class: 'cell-word', text: (box && v0.word) || CELL_WORD[state] || '' }));
    }
    function rowEl(r, ri) {
      if (r && !Array.isArray(r) && r.group !== undefined) {
        return h('tr', { class: 'grp', 'data-key': keyOf(r) }, h('th', { scope: 'rowgroup', colspan: String(cols.length), text: String(r.group) }));
      }
      const tr = h('tr', { 'data-row': r && r.rowId !== undefined ? String(r.rowId) : null, 'data-key': keyOf(r), class: r && r.cls ? r.cls : null });
      cols.forEach((c, i) => {
        const td = c.rowHeader ? h('th', { scope: 'row' }) : h('td');
        if (c.cellId) td.id = c.cellId(r, ri);
        fill(td, r, c, i); tr.appendChild(td);
      });
      return tr;
    }
    function patch(tr, r, ri) {
      if (r && r.group !== undefined) { const th = tr.firstChild; if (th && th.textContent !== String(r.group)) th.textContent = String(r.group); return; }
      tr.setAttribute('class', r && r.cls ? r.cls : ''); if (!tr.getAttribute('class')) tr.removeAttribute('class');
      if (r && r.rowId !== undefined) tr.setAttribute('data-row', String(r.rowId));
      cols.forEach((c, i) => { const td = tr.children[i]; if (td) { if (c.cellId) td.id = c.cellId(r, ri); fill(td, r, c, i); } });
    }
    function render() {
      const list = rows.slice();
      if (sortBy !== null && cols[sortBy] && !list.some(r => r && r.group !== undefined)) { const c = cols[sortBy]; list.sort((a, b) => { const x = sortVal(a, c, sortBy), y = sortVal(b, c, sortBy); return (x < y ? -1 : x > y ? 1 : 0) * dir; }); }
      ths.forEach((th, i) => { if (o.sortable) th.setAttribute('aria-sort', i === sortBy ? (dir > 0 ? 'ascending' : 'descending') : 'none'); });
      // keyed rows are patched where they stand; the focus and the caret of a field inside are put back if a row had to move
      const old = new Map();
      for (const tr of Array.from(tb.children)) { const k = tr.getAttribute('data-key'); if (k !== null && !old.has(k)) old.set(k, tr); }
      const ae = document.activeElement, inT = ae && tb.contains(ae) ? ae : null;
      let caret = null; try { if (inT && typeof inT.selectionStart === 'number') caret = [inT.selectionStart, inT.selectionEnd]; } catch (e) { caret = null; }
      const want = [];
      if (!list.length && o.empty) want.push(h('tr', null, h('td', { colspan: String(cols.length), class: 'ui-empty', text: o.empty })));
      list.forEach((r, ri) => { const k = keyOf(r), tr = k !== null && old.get(k); if (tr) { old.delete(k); patch(tr, r, ri); want.push(tr); } else want.push(rowEl(r, ri)); });
      for (const tr of Array.from(tb.children)) if (want.indexOf(tr) < 0) tr.remove();
      want.forEach((tr, i) => { if (tb.children[i] !== tr) tb.insertBefore(tr, tb.children[i] || null); });
      if (inT && inT.isConnected && document.activeElement !== inT) { try { inT.focus({ preventScroll: true }); if (caret) inT.setSelectionRange(caret[0], caret[1]); } catch (e) { /* not every field keeps a caret */ } }
      tidySoon();
    }
    const long = o.long === true || (o.long !== false && (o.rows || []).length > 14);
    const wrap = h('div', { class: 'scroll-x ui-table-wrap' + (long ? ' is-long' : ''), id: id + '-wrap' }, t);
    // a long table scrolls inside its own box so its header stays in view: the box is a named region in the Tab order
    if (long) { wrap.setAttribute('role', 'region'); wrap.setAttribute('tabindex', '0'); wrap.setAttribute('data-v4-allow-clip', 'scrolls with its header in view'); if (o.caption) wrap.setAttribute('aria-labelledby', id + '-caption'); else if (o.label) wrap.setAttribute('aria-label', String(o.label)); }
    wrap.table = t; wrap.setRows = r => { rows = Array.isArray(r) ? r : []; render(); return wrap; }; wrap.rows = () => rows.slice();
    wrap.columns = cols.map(colText);
    wrap.setRows(o.rows);
    return wrap;
  };

  // ================================================================ explaining
  // help(text, { id, label }): an "i" button that opens a short explanation (a toggletip; Escape or a click outside closes it).
  // The text is said once through the announcer when it opens; the pop-over is not a live region of its own.
  ui.help = function (text, o) {
    o = o || {};
    const id = o.id || uid('help'), pid = id + '-pop', name = textOf(o.label);
    const pop = h('span', { class: 'ui-pop', id: pid, hidden: true });
    const btn = h('button', { type: 'button', class: 'ui-help', id: id, 'aria-label': name ? 'About ' + name : 'More information', 'aria-expanded': 'false', 'aria-controls': pid }, ui.icon('info', { size: 16 }));
    const wrap = h('span', { class: 'ui-helpwrap' }, btn, pop);
    let isOpen = false;
    const outside = ev => { if (!wrap.contains(ev.target)) set(false); };
    const L = { el: pop, kind: 'popover', close: why => { set(false); if (why === 'escape') { try { btn.focus(); } catch (e) { /* ignore */ } } } };
    function set(on) {
      if (on === isOpen) return;
      isOpen = on; btn.setAttribute('aria-expanded', String(on)); pop.hidden = !on; BL.clear(pop);
      if (on) {
        pop.appendChild(typeof text === 'string' ? document.createTextNode(text) : text && text.cloneNode ? text.cloneNode(true) : document.createTextNode(String(text)));
        let right = false; try { const r = wrap.getBoundingClientRect(); right = r.left + 300 > (window.innerWidth || 1280) - 16; } catch (e) { right = false; }
        pop.classList.toggle('right', right);
        document.addEventListener('pointerdown', outside); ui.layers.push(L);
        ui.announce(pop.textContent);
      } else { document.removeEventListener('pointerdown', outside); ui.layers.remove(L); }
    }
    btn.addEventListener('click', ev => { ev.preventDefault(); set(!isOpen); });
    wrap.addEventListener('focusout', ev => { if (ev.relatedTarget && !wrap.contains(ev.relatedTarget)) set(false); });
    wrap.open = () => set(true); wrap.close = () => set(false); wrap.button = btn; wrap.pop = pop;
    return wrap;
  };

  // callout(kind, body, { title, id }): kind 'note' | 'tip' | 'good' | 'warn' | 'bad'
  const CALL_ICON = { note: 'info', tip: 'flask', good: 'check', warn: 'warning', bad: 'warning' };
  ui.callout = function (kind, body, o) {
    o = o || {}; kind = CALL_ICON[kind] ? kind : 'note';
    return h('div', { class: 'callout ui-callout' + (kind !== 'note' ? ' ' + kind : ''), id: o.id || null, role: o.role || null },
      h('span', { class: 'ui-callout-icon', 'aria-hidden': 'true' }, ui.icon(CALL_ICON[kind], { size: 18 })),
      h('div', { class: 'ui-callout-body' }, o.title ? h('b', { class: 'ui-callout-title', text: o.title }) : null, typeof body === 'string' ? h('p', { text: body }) : body));
  };

  // disclosure(summary, body, { id, open, class, onToggle }): a details element with a chevron
  ui.disclosure = function (summary, body, o) {
    o = o || {};
    const bodyEl = h('div', { class: 'ui-disc-body', id: o.id ? o.id + '-body' : null }, body);
    const d = h('details', { class: 'ui-disc' + (o.class ? ' ' + o.class : ''), id: o.id || null },
      h('summary', { class: 'ui-disc-sum', id: o.id ? o.id + '-summary' : null }, ui.icon('chevron-right', { size: 16, class: 'ui-disc-chev' }), h('span', { class: 'ui-disc-title' }, summary)), bodyEl);
    d.open = !!o.open;
    if (o.open) d.setAttribute('open', '');
    if (o.onToggle) d.addEventListener('toggle', () => o.onToggle(d.open));
    d.body = bodyEl;
    return d;
  };

  // tabs({ id, items: [[value, label], ...] or [{ value, label, icon }], value, label, sub, panel, hash, scroll, onChange }): a
  // tablist with roving focus. Tabs are id-value. el.panel is the tabpanel: the caller's own element (panel: el), or one made
  // here (put the tab's content in it). A row whose panel is never put in the page (panel: false, or el.panel left unused)
  // is a row of pressed buttons instead (role group, aria-pressed, each a Tab stop), since tabs need a panel. Page tabs are underline tabs;
  // sub: true draws the second level as a small segmented control (never more than two levels in a page). hash: a prefix or a
  // function of the value; choosing a tab then writes that address in place (no new history entry). scroll (default true):
  // the row may scroll sideways and keeps the chosen tab in view.
  ui.tabs = function (o) {
    const id = o.id || uid('tabs');
    // A row wider than its room scrolls sideways (scroll: false keeps it from it, data-scroll="no"): it fades at the edge
    // where more tabs are hidden, keeps the chosen tab and the focused one in view, and only while it overflows carries the page
    // test's marker for a deliberate clip (ui.edges sets data-more and the marker).
    const list = h('div', { class: 'tabs ui-tabs' + (o.sub ? ' sub' : ''), role: 'tablist', id: id, 'aria-label': o.label || null, 'data-scroll': o.scroll === false ? 'no' : null });
    const own = o.panel && o.panel.nodeType === 1;
    const panel = own ? o.panel : h('div', { class: 'ui-tabpanel', id: id + '-panel', tabindex: '0' });
    if (!panel.id) panel.id = id + '-panel';
    let val = o.value, mode = o.panel === false ? 'buttons' : 'tabs';
    const btns = [];
    for (const it of o.items || []) {
      const arr = Array.isArray(it), v = arr ? it[0] : it.value, t = arr ? it[1] : it.label;
      const b = h('button', { type: 'button', id: id + '-' + safeId(v), 'data-v': String(v) }, !arr && it.icon ? ui.icon(it.icon, { size: 16 }) : null, t);
      b.addEventListener('click', () => select(v, true));
      btns.push([v, b]); list.appendChild(b);
    }
    function paint() {
      if (!btns.some(b => String(b[0]) === String(val)) && btns.length) val = btns[0][0];
      const tabsOn = mode === 'tabs';
      list.setAttribute('role', tabsOn ? 'tablist' : 'group');
      if (tabsOn) panel.setAttribute('role', 'tabpanel'); else if (!own) panel.removeAttribute('role');
      for (const [v, b] of btns) {
        const on = String(v) === String(val);
        b.tabIndex = on || !tabsOn ? 0 : -1;      // tabs: one Tab stop (arrows move); pressed buttons: each is a Tab stop
        if (tabsOn) { b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(on)); b.removeAttribute('aria-pressed'); if (panel.isConnected) b.setAttribute('aria-controls', panel.id); else b.removeAttribute('aria-controls'); if (on) panel.setAttribute('aria-labelledby', b.id); }
        else { b.removeAttribute('role'); b.removeAttribute('aria-selected'); b.removeAttribute('aria-controls'); b.setAttribute('aria-pressed', String(on)); }
      }
    }
    function reveal() {
      if (o.scroll === false) return;
      const b = btns.find(x => String(x[0]) === String(val)); if (!b) return;
      // the row only: the page itself never moves
      const eb = b[1].getBoundingClientRect(), lb = list.getBoundingClientRect(), l = eb.left - lb.left + list.scrollLeft, r = l + eb.width;
      if (list.scrollWidth > list.clientWidth + 1) { if (l < list.scrollLeft) list.scrollLeft = l; else if (r > list.scrollLeft + list.clientWidth) list.scrollLeft = r - list.clientWidth; }
    }
    function select(v, fire) {
      const changed = String(v) !== String(val); val = v; paint();
      if (fire && changed) {
        if (o.hash) { try { const href = typeof o.hash === 'function' ? o.hash(v) : o.hash + v; if (href && typeof BL.link === 'function') BL.link(String(href).replace(/^#/, '')); else if (href) history.replaceState(history.state, '', href.charAt(0) === '#' ? href : '#' + href); } catch (e) { /* the address is a convenience */ } }
        reveal(); list.emit(v);
      }
    }
    list.addEventListener('focusin', ev => {
      if (o.scroll === false || !(list.scrollWidth > list.clientWidth + 1)) return;
      const t = ev.target, eb = t.getBoundingClientRect(), lb = list.getBoundingClientRect();
      if (eb.left < lb.left + 24) list.scrollLeft -= lb.left + 24 - eb.left; else if (eb.right > lb.right - 24) list.scrollLeft += eb.right - lb.right + 24;
    });
    list.addEventListener('keydown', ev => {
      const i = btns.findIndex(b => b[1] === document.activeElement);
      if (i < 0) return;
      let j = -1;
      if (ev.key === 'ArrowRight') j = (i + 1) % btns.length; else if (ev.key === 'ArrowLeft') j = (i - 1 + btns.length) % btns.length; else if (ev.key === 'Home') j = 0; else if (ev.key === 'End') j = btns.length - 1;
      if (j < 0) return;
      ev.preventDefault();
      if (mode === 'tabs') { btns[j][1].focus(); select(btns[j][0], true); }
      else btns[j][1].focus();
    });
    valued(list, () => val, select);
    list.panel = panel;
    // once the row is in the page: tabs keep their panel only if it was put in the page too
    let checks = 0;
    const settle = () => {
      if (!list.isConnected) { if (++checks < 120) requestAnimationFrame(settle); return; }
      if (mode === 'tabs' && !panel.isConnected) mode = 'buttons';
      paint();
      if (o.scroll !== false) requestAnimationFrame(() => { reveal(); edges(list); });
    };
    if (mode === 'tabs') requestAnimationFrame(settle);
    paint();
    if (o.scroll !== false) {
      const updateEdges = () => edges(list), ro = sizeWatch(list, updateEdges);
      if (ro) for (const [, b] of btns) ro.observe(b);
      list.addEventListener('scroll', updateEdges, { passive: true });
    }
    if (o.onChange) list.onChange(o.onChange);
    return list;
  };

  // modal({ id, title, body, actions: [{ id, label, kind, onClick (return false to keep it open) }], wide, sheet, class, onClose })
  // returns { el, body, open(), close(), isOpen }. A native dialog: focus is trapped, Escape closes, focus returns.
  // sheet: true makes it a sheet along the bottom of a phone screen (a centred dialog on wider screens).
  // close() is done at once for the page (isOpen, the focus, onClose). Where the style sheet gives a dialog an exit of its own
  // (dialog.ui-modal[data-state="exit"]), the closed dialog stays in view, inert, with data-state="exit" until that has ended;
  // opening any dialog ends it at once.
  const LEAVING = new Set();
  const endLeaving = () => { for (const f of Array.from(LEAVING)) f(); };
  const animForm = el => { try { const c = getComputedStyle(el); return [c.animationName, c.animationDuration, c.animationDirection].join('|'); } catch (e) { return ''; } };
  function dialogOut(dlg) {
    const before = animForm(dlg);
    dlg.setAttribute('data-state', 'exit');
    const own = !reduced() && dlg.isConnected && animForm(dlg) !== before;
    try { dlg.close(); } catch (e) { dlg.removeAttribute('open'); }
    const gone = () => { if (!LEAVING.delete(gone)) return; dlg.removeAttribute('open'); dlg.removeAttribute('inert'); dlg.removeAttribute('aria-hidden'); dlg.removeAttribute('data-state'); for (const p of ['position', 'inset', 'z-index']) dlg.style.removeProperty(p); dlg.remove(); };
    LEAVING.add(gone);
    if (!own) { gone(); return; }
    // no longer modal: the page has the focus and the pointer while the picture of the dialog fades
    dlg.setAttribute('inert', ''); dlg.setAttribute('aria-hidden', 'true');
    dlg.style.position = 'fixed'; dlg.style.inset = '0'; dlg.style.zIndex = 'var(--z-tour)';
    dlg.setAttribute('open', '');
    layerOut(dlg, gone);
  }
  ui.modal = function (o) {
    o = o || {};
    const id = o.id || uid('modal');
    const body = h('div', { class: 'ui-modal-body', id: id + '-body' }, o.body || null);
    const m = { el: null, body: body, isOpen: false };
    const x = ui.button({ id: id + '-close', icon: 'close', kind: 'quiet', ariaLabel: 'Close', class: 'ui-modal-x', onClick: () => m.close() });
    const foot = o.actions && o.actions.length ? h('div', { class: 'ui-modal-foot' }, o.actions.map(a => ui.button({ id: a.id, label: a.label, kind: a.kind, icon: a.icon, onClick: () => { const r = a.onClick ? a.onClick(m) : undefined; if (r !== false) m.close(a.id || a.label); } }))) : null;
    const dlg = m.el = h('dialog', { class: 'ui-modal' + (o.wide ? ' wide' : '') + (o.sheet ? ' is-sheet' : '') + (o.class ? ' ' + o.class : ''), id: id, 'aria-labelledby': id + '-title' },
      h('div', { class: 'ui-modal-in' }, h('div', { class: 'ui-modal-head' }, h('h2', { class: 'ui-modal-title', id: id + '-title' }, o.title || ''), x), body, foot));
    let prev = null;
    m.open = function () {
      if (m.isOpen) return m;
      endLeaving();
      prev = document.activeElement; document.body.appendChild(dlg);
      try { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); } catch (e) { dlg.setAttribute('open', ''); }
      m.isOpen = true;
      const f = dlg.querySelector('[autofocus]') || dlg.querySelector('input, select, textarea') || x;
      try { f.focus(); } catch (e) { /* focus is a nicety */ }
      return m;
    };
    m.close = function (why) {
      if (!m.isOpen) return;
      m.isOpen = false;
      dialogOut(dlg);
      // a frame loop this dialog covered goes on (the close event of a dialog no longer in the page never reaches the document)
      try { if (ui.loop && ui.loop.wakeAll) ui.loop.wakeAll(); } catch (e) { /* loops then wake on wake() */ }
      // focus goes back where it was; if that button is now out of sight (moved into a "More" menu, hidden or gone), to the
      // "More" button of its toolbar, else to the first button of that toolbar
      const seen = e => !!(e && e.focus && e.isConnected !== false && !(e.closest && e.closest('[hidden], .calm2-moved')));
      let back = prev;
      if (back && !seen(back)) {
        const tb = back.closest && back.closest('.wb-toolbar, [role="toolbar"]');
        const more = tb && tb.querySelector('[id$="-more"][aria-haspopup="menu"]');
        back = seen(more) ? more : tb ? Array.from(tb.querySelectorAll('button, a[href], select, input')).find(b => seen(b) && !b.disabled) || null : null;
      }
      if (back && back.focus && back.isConnected !== false) { try { back.focus(); } catch (e) { /* the old focus may be gone */ } }
      if (o.onClose) o.onClose(why);
    };
    dlg.addEventListener('cancel', ev => { ev.preventDefault(); m.close('escape'); });
    dlg.addEventListener('click', ev => { if (ev.target === dlg) m.close('backdrop'); });
    return m;
  };

  // panel(title, body, { id, actions, help, span: 'all', flush }): a titled analysis panel for the workbench (or anywhere)
  ui.panel = function (title, body, o) {
    o = o || {};
    const id = o.id || null;
    return h('section', { class: 'panel ui-panel' + (o.span === 'all' ? ' span-all' : '') + (o.flush ? ' flush' : '') + (o.class ? ' ' + o.class : ''), id: id, 'aria-labelledby': id ? id + '-title' : null },
      h('header', null, h('h3', { class: 'ui-panel-title', id: id ? id + '-title' : null }, title), o.help ? ui.help(o.help, { label: textOf(title) }) : null, o.actions ? h('div', { class: 'ui-panel-actions' }, o.actions) : null),
      h('div', { class: 'body stack' }, body));
  };

  // group(title, kids, { id, collapsible, open, hint }): a block of related controls in the rail
  ui.group = function (title, kids, o) {
    o = o || {};
    const id = o.id || null;
    const body = h('div', { class: 'ui-group-body' }, kids, o.hint ? h('p', { class: 'ui-hint', text: o.hint }) : null);
    if (o.collapsible) {
      const d = h('details', { class: 'ui-group collapsible', id: id }, h('summary', { class: 'ui-group-title' }, h('span', null, title), ui.icon('chevron-down', { size: 16, class: 'ui-group-chev' })), body);
      d.open = o.open !== false;
      if (o.open !== false) d.setAttribute('open', '');
      d.body = body;
      return d;
    }
    const g = h('section', { class: 'ui-group', id: id, 'aria-label': textOf(title) || null }, title ? h('h3', { class: 'ui-group-title' }, title) : null, body);
    g.body = body;
    return g;
  };

  // ================================================================ the workbench layout
  // workbench({ id, section, eyebrow, title, purpose, presets: { view, current, items, restores, state }, actions, railTitle, stageTitle,
  // (restores and state: see "Reset set-up" further down)
  //   stage: 'screen' | 'surface', limits, about, aboutTitle, aboutMore, aboutOpen, missions, railSide, mark })
  // returns { root, head, rail, railEl, stage, stageEl, toolbar, tiles, panels, about, aboutEl, chips, setRail, dock, hint, under }
  // (the sixteen keys of 3.0.2) and, not enumerable, the frame of version 4: primary, busy, setup, trace, strip, words, notice,
  // predictSlot, guide, panes, learn, expand, topics, status, own, clearOwn, reset, run, wide.
  // The head: eyebrow; one row of a 36 px lit tile, the h1 (the section's name), the set-up switcher, the Learn slot and the
  // head actions; the purpose on one line with "Show more"; a topic row last (wb.topics). The head's height is measured into
  // --wb-head-h. Then the guide strip's slot, then the body: the stage column first in the page (toolbar, run line, stage body,
  // status line; the read-out strip; the result in words; the line under the stage; the prediction slot), the dock (shown at
  // its left from the expanded tier) and the analysis. --stage-h caps every picture in the stage body (65-workbench.css).
  const WBK = { applied: new Set(), changed: new Map(), open: new Map(), kept: new Map(), force: null, keysOff: null, said: { t: '', at: 0 }, snaps: new Map(), pressed: new Set(), noReset: new Set(), restore: null, back: null, picked: new Map() };
  // a Reset set-up waiting for its page to open again (Reset opens the route anew, under a new entry when the address did not name
  // the set-up): the workbench that mounts next with the same section and set-up takes the record over and sets its kit controls
  // back (I.restoreTo); a Reset that no page answers within 4 s is dropped
  function restorePending() {
    const R = WBK.restore; if (!R) return;
    if (Date.now() - R.t > 4000) { WBK.restore = null; return; }
    const I = SIM.info;
    if (!I || !I.built || !I.restoreTo || BL.navSeq === R.seq || !I.wb.root.isConnected || I.id !== R.sec || I.setupNow() !== R.cur) return;
    const k = I.snapKey();
    WBK.restore = null; WBK.snaps.set(k, R.rec); WBK.pressed.add(k); I.restoreTo(k, R.rec.set, R.rec.sure ? null : R.at);
  }
  // The record of a set-up's own values (Reset set-up, below) outlives a reload: a page may keep the trainee's values itself and
  // open with them, and they are not the set-up's. The records of this window's last 30 set-ups stand in sessionStorage by history
  // entry, section and set-up; a page opened by a reload takes its record from there.
  const SNAPKEY = 'bl-setup-records';
  // Device retention is a user decision, never a setting to replay on Reset or Back.
  // This covers both current kit fields and records written by earlier builds.
  const retentionControl = id => /(?:-|own|mine)keep(?:-field)?$/i.test(id);
  const snapBook = () => {
    try {
      const v = JSON.parse(sessionStorage.getItem(SNAPKEY) || '[]');
      if (!Array.isArray(v)) return [];
      return v.filter(r => r && Array.isArray(r.v)).map(r => {
        delete r.t; // legacy dock text could include an imported label
        r.v = r.v.filter(pair => Array.isArray(pair) && !retentionControl(pair[0]));
        return r;
      });
    } catch (e) { return []; }
  };
  function snapKeep(k, r, noReset) {
    try { const b = snapBook().filter(x => x && x.k !== k); b.push({ k: k, v: Array.from(r.set).filter(pair => !retentionControl(pair[0])), o: r.own, edited: r.edited, n: noReset ? 1 : 0, a: r.sure ? 1 : 0 }); sessionStorage.setItem(SNAPKEY, JSON.stringify(b.slice(-30))); } catch (e) { /* the record then lasts until the reload */ }
  }
  // Reset set-up opens the page afresh, and a page that opens takes the focus to its title. Once the values are back the focus goes
  // to where Reset was pressed (the Reset of the controls sheet, else the set-up switcher), unless the trainee has moved on
  // meanwhile, and one sentence says that it is done
  function resetDone(I, all) {
    const B = WBK.back; WBK.back = null; if (!B || Date.now() - B.t > 5000) return;
    const seen = e => e && !e.hidden && e.getClientRects && e.getClientRects().length, a = document.activeElement, H = CS.open ? CS.head : null;
    const to = B.sheet && H ? (seen(H.reset) ? H.reset : H.title) : I.wb.chips && I.wb.chips.button;
    if (to && to !== a && (!a || a === document.body || a.localName === 'h1' || (H && a === H.title))) { try { to.focus({ preventScroll: true }); } catch (e) { /* it stays on the title */ } }
    if (all) ui.announce('Set-up restored.', { keep: true, tag: 'reset' });
  }
  const entryNo = () => { try { const s = history.state; return s && typeof s === 'object' && s.bl !== undefined && s.bl !== null ? String(s.bl) : ''; } catch (e) { return ''; } };
  const storeGet = (k, d) => { try { const v = BL.store.get(k, d); return v === undefined || v === null ? d : v; } catch (e) { return d; } };
  const storeSet = (k, v) => { try { BL.store.set(k, v); } catch (e) { /* kept for this visit only */ } };
  const sizeWatch = ui.onSize;      // where there is no observer a part is measured once
  const frame = fn => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16));
  // the stage budget is an event: one bl:stagebudget a frame at most, whenever what --stage-h is made of changes (the
  // measured head and extra, a sheet, the full window, the tier, the window); every ui.stage in a stage body measures again
  let budgetFrame = 0;
  ui.stageBudget = function () {
    if (budgetFrame) return;
    budgetFrame = frame(() => { budgetFrame = 0; try { document.dispatchEvent(new CustomEvent('bl:stagebudget')); } catch (e) { /* no listener needs it */ } });
  };
  // page({ id, section, purpose, glyph, tabs, title, eyebrow, actions }) -> { root, head, body, tabs, panel }: the reference frame
  // for the pages that are not simulators: tutorials, map, library, plan, about, data, validation, search,
  // Questions, Missions, Assignments. The head is the workbench head without its switcher or stage (.wb-head.pg-frame):
  // the eyebrow (the section's area) and the h1 from BL.meta(section), the glyph tile, the purpose line clamped to one line with
  // "Show more", and the tabs as the head's last line. tabs: { items, value, onChange, label, hash } as ui.tabs takes them; then
  // panel is the tab panel and the content goes in it; without tabs panel is the body. glyph: false leaves the tile out, a node
  // replaces it. The body holds paper panels (.panel on the page surface).
  ui.page = function (o) {
    o = o || {};
    const sec = o.section || o.id || '', id = o.id || (sec ? sec + '-page' : uid('page'));
    const meta = BL.meta ? BL.meta(sec) : null, grp = meta && BL.meta.group ? BL.meta.group(meta.group) : null;
    const title = (meta && meta.title) || o.title || '', eyebrow = o.eyebrow !== undefined ? o.eyebrow : grp ? grp.title : '';
    const purposeText = o.purpose !== undefined ? o.purpose : meta ? meta.blurb : '';
    let glyph = null;
    if (o.glyph && o.glyph.nodeType) glyph = o.glyph;
    else if (o.glyph !== false && BL.litWindow && BL.meta && BL.meta(typeof o.glyph === 'string' ? o.glyph : sec)) { try { glyph = BL.litWindow(typeof o.glyph === 'string' ? o.glyph : sec, { size: 36 }); } catch (e) { glyph = null; } }
    if (glyph) { glyph.classList.add('wb-glyph'); glyph.setAttribute('aria-hidden', 'true'); }
    const purpose = purposeText ? h('p', { class: 'wb-purpose is-clamped', id: id + '-purpose', text: purposeText }) : null;
    const moreText = h('span', { text: 'Show more' });
    const more = purpose ? h('button', { type: 'button', class: 'wb-more', id: id + '-purpose-more', 'aria-expanded': 'false', 'aria-controls': id + '-purpose', hidden: true }, moreText, ui.icon('chevron-down', { size: 14 })) : null;
    if (more) {
      more.addEventListener('click', () => { const on = more.getAttribute('aria-expanded') !== 'true'; more.setAttribute('aria-expanded', String(on)); purpose.classList.toggle('is-clamped', !on); moreText.textContent = on ? 'Show less' : 'Show more'; });
      const check = () => { if (more.getAttribute('aria-expanded') !== 'true' && purpose.isConnected) more.hidden = !(purpose.scrollHeight > purpose.clientHeight + 2 || purpose.scrollWidth > purpose.clientWidth + 2); };
      let fr = 0; sizeWatch(purpose, () => { if (!fr) fr = requestAnimationFrame(() => { fr = 0; check(); }); });
      try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(check); } catch (e) { /* ignore */ }
    }
    const body = h('div', { class: 'pg-body', id: id + '-body' });
    let tabs = null, panel = body;
    if (o.tabs && (o.tabs.items || Array.isArray(o.tabs))) {
      const T = Array.isArray(o.tabs) ? { items: o.tabs } : o.tabs;
      panel = h('div', { class: 'ui-tabpanel pg-panel', id: id + '-panel', tabindex: '0' });
      tabs = ui.tabs(Object.assign({ id: id + '-tabs', label: T.label || (title ? title + ': parts' : 'Parts of the page') }, T, { panel: panel }));
      tabs.classList.add('pg-tabs');
      body.appendChild(panel);
    }
    const head = h('header', { class: 'wb-head pg-frame', id: id + '-head' },
      h('div', { class: 'wb-head-main' }, eyebrow ? h('div', { class: 'wb-eyebrow', id: id + '-eyebrow', text: eyebrow }) : null,
        h('div', { class: 'wb-title-row' }, glyph, h('h1', { class: 'wb-title', id: id + '-title', text: title }), o.actions ? h('div', { class: 'wb-head-actions' }, o.actions) : null),
        purpose ? h('div', { class: 'wb-purpose-row' }, purpose, more) : null),
      tabs);
    const root = h('div', { class: 'wrap pg-page', id: id, 'data-section': sec || null }, head, body);
    return { root: root, head: head, body: body, tabs: tabs, panel: panel };
  };
  // say a sentence once: the same words again within 3 s are not said twice (the kit and calmL2 may both have them)
  const sayOnce = (text, so) => { const t = String(text || '').replace(/\s+/g, ' ').trim(); if (!t) return false; const now = Date.now(); if (WBK.said.t === t && now - WBK.said.at < 3000) return false; WBK.said = { t: t, at: now }; ui.announce(t, so); return true; };
  ui.workbench = function (o) {
    o = o || {};
    const id = o.id || uid('wb');
    const secId = o.section || id;
    const meta = BL.meta ? BL.meta(secId) : null, h1Text = meta && meta.title ? meta.title : o.title || '';
    const wrapChips = !!(o.presets && o.presets.wrap);
    const chips = o.presets ? ui.chips(Object.assign({ id: id + '-presets', menu: true }, o.presets, wrapChips ? {} : { switcher: id })) : null;
    // the purpose is clamped to one line; "Show more" appears only when the text is longer than that (measured in the browser)
    const purpose = o.purpose ? h('p', { class: 'wb-purpose is-clamped', id: id + '-purpose', text: o.purpose }) : null;
    const moreText = h('span', { text: 'Show more' });
    const more = purpose ? h('button', { type: 'button', class: 'wb-more', id: id + '-purpose-more', 'aria-expanded': 'false', 'aria-controls': id + '-purpose', hidden: true }, moreText, ui.icon('chevron-down', { size: 14 })) : null;
    if (more) {
      more.addEventListener('click', () => { const on = more.getAttribute('aria-expanded') !== 'true'; more.setAttribute('aria-expanded', String(on)); purpose.classList.toggle('is-clamped', !on); moreText.textContent = on ? 'Show less' : 'Show more'; });
      const check = () => { if (more.getAttribute('aria-expanded') !== 'true' && purpose.isConnected) more.hidden = !(purpose.scrollHeight > purpose.clientHeight + 2 || purpose.scrollWidth > purpose.clientWidth + 2); };
      let checkFrame = 0;      // on the next frame, so showing the button does not resize what is observed within the same frame
      sizeWatch(purpose, () => { if (!checkFrame) checkFrame = requestAnimationFrame(() => { checkFrame = 0; check(); }); });
      try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(check); } catch (e) { /* ignore */ }
    }
    // the h1 is the section's name (BL.meta); a different title from the caller (the scene, the part) is #<id>-subtitle at the
    // start of the purpose line, so the head keeps its height
    const subtitle = meta && meta.title && o.title && String(o.title) !== meta.title ? h('p', { class: 'wb-subtitle', id: id + '-subtitle', text: o.title }) : null;
    let glyph = null;
    if (meta && BL.litWindow) { try { glyph = BL.litWindow(secId, { size: 36 }); glyph.classList.add('wb-glyph'); glyph.setAttribute('aria-hidden', 'true'); } catch (e) { glyph = null; } }
    const learn = h('span', { class: 'wb-learn', id: id + '-learn-slot' });
    const topics = h('div', { class: 'wb-topics', id: id + '-topics', hidden: true });
    const head = h('header', { class: 'wb-head' },
      h('div', { class: 'wb-head-main' }, o.eyebrow ? h('div', { class: 'wb-eyebrow', text: o.eyebrow }) : null,
        h('div', { class: 'wb-title-row' }, glyph, h('h1', { class: 'wb-title', id: id + '-title', text: h1Text }), wrapChips ? null : chips, learn, o.actions ? h('div', { class: 'wb-head-actions' }, o.actions) : null),
        purpose || subtitle ? h('div', { class: 'wb-purpose-row' + (subtitle ? ' has-subtitle' : '') }, subtitle, purpose, more) : null), wrapChips ? chips : null, topics);
    // the dock: "Set up" (h2), its groups (h3), the named-machine notice at its foot (wb.notice)
    // the dock scrolls up and down on its own beside the stage (never sideways): what is below is reached by scrolling, which
    // data-v4-allow-clip tells the page test
    const railBody = h('div', { class: 'wb-rail-body', id: id + '-rail-body', 'data-v4-allow-clip': '' });
    const noticeSlot = h('div', { class: 'wb-notice-slot', id: id + '-notice-slot', hidden: true });
    const tog = h('button', { type: 'button', class: 'wb-rail-toggle', id: id + '-rail-toggle', 'aria-expanded': 'true', 'aria-controls': id + '-rail-body' }, ui.icon('settings'), h('span', { class: 'grow', text: o.railTitle || 'Controls' }), ui.icon('chevron-down', { class: 'wb-rail-chev' }));
    const rail = h('aside', { class: 'wb-rail', id: id + '-rail', 'aria-labelledby': id + '-rail-title' }, h('div', { class: 'wb-rail-head', 'data-v4-allow-clip': '' }, h('h2', { class: 'wb-rail-title', id: id + '-rail-title', text: 'Set up' })), tog, railBody, noticeSlot);
    const setRail = open => { tog.setAttribute('aria-expanded', String(open)); rail.classList.toggle('is-collapsed', !open); };
    tog.addEventListener('click', () => setRail(tog.getAttribute('aria-expanded') !== 'true'));
    if (narrow() && o.railStartsOpen !== true) setRail(false);
    // the guide strip's slot: the mission dock (idle it is hidden; its button is in the toolbar), and a tutorial step
    let dock = null;
    if (o.missions !== false && BL.missions) {
      const sec = typeof o.missions === 'string' ? o.missions : (o.presets && o.presets.view) || (BL.route ? BL.route().name : '');
      try { dock = sec ? ui.missionDock(sec) : null; } catch (e) { console.error(e); dock = null; }
    }
    // the tutorial step of ui.guide, when its lab is this section (hidden otherwise); the slot hides while nothing in it shows
    let gsec = secId;
    if (!(BL.meta && BL.meta(gsec))) { try { const r = BL.route && BL.route(); if (r && r.name) gsec = r.name; } catch (e) { /* keep the workbench's section */ } }
    const tut = guideStrip(gsec, id);
    csWire();
    const guide = h('div', { class: 'wb-guide', id: id + '-guide-slot' }, dock, tut);
    syncGuideSlot(guide);
    const end = h('div', { class: 'wb-toolbar-end', id: id + '-toolbar-end' }, dock && dock.button ? dock.button : null);
    const toolbar = h('div', { class: 'wb-toolbar', role: 'toolbar', id: id + '-toolbar', 'aria-label': (o.stageTitle || 'Picture') + ' tools' }, end);
    KIT_END.set(toolbar, end);
    const runline = h('div', { class: 'wb-runline', id: id + '-runline', role: 'progressbar', 'aria-label': 'Run in progress', 'aria-valuemin': '0', 'aria-valuemax': '100', hidden: true }, h('i', { class: 'wb-runline-bar' }));
    const stageBody = h('div', { class: 'wb-stage-body', id: id + '-stage-body' });
    const lampWord = h('span', { class: 'wb-lamp-word', text: 'Ready' });
    const lamp = h('span', { class: 'lamp wb-lamp', id: id + '-runlamp', 'data-lamp': 'off' }, h('i', { 'aria-hidden': 'true' }), lampWord);
    const statusText = h('span', { class: 'txt', id: id + '-status-text' });
    const statusChip = h('span', { class: 'wb-status-chip', id: id + '-status-chip' });
    const limit = o.mark === false ? null : h('span', { class: 'lim', id: id + '-limit', text: 'Teaching model. Not for clinical use.' });
    const status = h('div', { class: 'wb-statusline', id: id + '-statusline' }, lamp, statusText, h('span', { class: 'end' }, statusChip, limit));
    const ready = h('button', { type: 'button', class: 'wb-ready', id: id + '-ready', hidden: true }, ui.icon('chevron-down', { size: 16 }), h('span', { text: 'Results ready' }));
    const stage = h('section', { class: 'wb-stage ' + (o.stage === 'surface' ? 'surface' : 'screen'), id: id + '-stage', 'aria-label': o.stageTitle || 'Simulation' },
      h('h2', { class: 'sr wb-stage-title', id: id + '-stage-heading', text: 'Stage' }), toolbar, runline, stageBody, status, ready);
    // the read-out strip directly under the stage: "Read-outs" for speech (the focus after a run), then the tiles
    const tilesTitle = h('h2', { class: 'sr wb-tiles-title', id: id + '-tiles-title', tabindex: '-1', text: 'Read-outs' });
    const tiles = h('div', { class: 'ui-tiles wb-tiles', id: id + '-tiles' });
    const strip = h('div', { class: 'wb-strip', id: id + '-strip' }, tilesTitle, tiles);
    const words = h('p', { class: 'wb-words', id: id + '-words', hidden: true });
    const predict = h('div', { class: 'wb-predict-slot', id: id + '-predict-slot', hidden: true });
    const panels = h('div', { class: 'wb-panels', id: id + '-panels' });
    const panelsTitle = h('h2', { class: 'wb-h2 wb-panels-title', id: id + '-panels-title', text: 'Analysis', hidden: true });
    const read = h('div', { class: 'wb-read', id: id + '-read-col' }, panelsTitle, panels);
    const wide = h('div', { class: 'wb-wide', id: id + '-wide', hidden: true });
    const aboutBody = h('div', { class: 'prose stack' }, o.about || null);
    const about = h('section', { class: 'wb-about', id: id + '-about', 'aria-labelledby': id + '-about-title' },
      h('h2', { class: 'wb-about-title', id: id + '-about-title', text: o.aboutTitle || 'About this model and its limits' }),
      o.limits ? h('p', { class: 'wb-limits', id: id + '-limits', text: o.limits }) : null,
      ui.disclosure(o.aboutMore || 'How it works, and what it leaves out', aboutBody, { id: id + '-about-more', open: !!o.aboutOpen }));
    // the one line under the stage: the hint, and quiet links to the results and the model limits
    const hintSlot = h('div', { class: 'wb-hint-slot' }), links = h('nav', { class: 'wb-links', 'aria-label': 'On this page' });
    const under = h('div', { class: 'wb-under', id: id + '-under', hidden: true }, hintSlot, links);
    const syncUnder = () => { under.hidden = !Array.from(under.children).some(c => (c === hintSlot || c === links ? c.firstChild : !c.hidden)); };
    // while the lab has said nothing in the status line and nothing has been run, the hint stands there, right under the picture;
    // with the first status, run or press of the primary it goes to its own place under the stage and stays there
    let hintEl = null, hintHome = false;
    const seatHint = () => {
      if (!hintEl) return;
      const up = !hintHome && !hintEl.hidden && !statusText.textContent.trim() && !statusChip.firstChild;
      if (up && hintEl.parentNode !== status) status.insertBefore(hintEl, statusText.nextSibling); else if (!up && hintEl.parentNode !== hintSlot) hintSlot.appendChild(hintEl);
      status.classList.toggle('has-hint', up);
    };
    const hintDown = () => { if (hintHome) return; hintHome = true; seatHint(); syncUnder(); };
    const hint = content => {
      const none = content === undefined || content === null || content === false || content === '';
      if (hintEl) hintEl.set(none ? null : content); else if (!none) { hintEl = ui.hint(content, { id: id + '-hint' }); }
      if (hintEl) { hintEl.hidden = none; seatHint(); }
      syncUnder();
      return hintEl;
    };
    const main = h('div', { class: 'wb-main', id: id + '-main' }, stage, strip, predict, words, under);
    const body = h('div', { class: 'wb-body' + (o.railSide === 'right' ? ' rail-right' : '') }, main, rail, read);
    const root = h('div', { class: 'wrap wb', id: id }, head, guide, body, wide, about);
    // the stage budget, on the root: the window less the top bar, the tab bar, the head, the guide strip and
    // the stage chrome (--wb-chrome: toolbar, status line, strip, gaps), less --wb-extra; 240 px (times the
    // text size, so a picture keeps its share of a page whose words have grown) to 760 px. --wb-head-h and
    // --wb-extra start at the head's usual 84 px and 0, and are measured once the page is in place
    root.style.setProperty('--wb-head-h', '84px'); root.style.setProperty('--wb-extra', '0px');
    root.style.setProperty('--stage-h', 'clamp(calc(240px * var(--ts, 1)), calc(100dvh - var(--top-h) - var(--tab-h) - var(--wb-head-h) - var(--wb-guide-h, 0px) - var(--wb-chrome) - var(--wb-extra)), 760px)');
    if (ui.instrumentLayout) ui.instrumentLayout(body, rail, main, root, stage, read, about, o, { id: id, toolbar: toolbar, end: end, links: links, under: under, sync: syncUnder });
    const W = { root: root, head: head, rail: railBody, railEl: rail, stage: stageBody, stageEl: stage, toolbar: toolbar, tiles: tiles, panels: panels, about: aboutBody, aboutEl: about, chips: chips, setRail: setRail, dock: dock, hint: hint, under: under };
    simulator(W, id, toolbar, end, o.section, { o: o, h1Text: h1Text, head: head, guide: guide, body: body, main: main, read: read, runline: runline, lamp: lamp, lampWord: lampWord,
      status: status, statusText: statusText, statusChip: statusChip, hintDown: hintDown, ready: ready, strip: strip, tilesTitle: tilesTitle, words: words, predict: predict, panelsTitle: panelsTitle,
      wide: wide, learn: learn, topics: topics, noticeSlot: noticeSlot, chips: chips });
    // The installed Studio keeps the same workbench API and original control nodes.
    if (document.documentElement.dataset.desktop === 'studio' && ui.desktopWorkbench) ui.desktopWorkbench(W, { id: id, body: body, main: main, read: read, wide: wide, guide: guide, learn: learn, topics: topics });
    return W;
  };
  // The simulator contract on a workbench (not enumerable, so the sixteen keys stay as they are):
  //   wb.primary()          the page's main action: the first primary button of the toolbar (else of the stage, else the rail)
  //   wb.busy(on, o)        on: { label, value, max, text, stop, by }: aria-busy on the stage, aria-disabled (never disabled) on
  //                         the primary (or on o.by, the button that started the run) unless stop: true; the run line, moved by
  //                         transform; the lamp; "<label> started" said once. Called again while busy it only moves the run line.
  //                         off: { done, say }: the lamp says Done for 2 s, the strip lands, lastRun is stored; when the focus was
  //                         on the button or lost it goes to #<id>-tiles-title, and the result sentence is said 300 ms later;
  //                         with the strip out of view a "Results ready" chip shows on the stage
  //   wb.run(label, job, o) busy, two frames (none under reduced motion), then job() once, or job(ms) -> fraction | true in
  //                         12 ms slices a frame; then busy(false). Returns true: the run has started
  //   wb.setup(arg, apply)  apply a set-up when it is picked or first opened: never on going back, never twice for one history
  //                         entry (a rebuild in the same visit keeps the trainee's values), again after "Reset set-up"
  //   wb.changed()          the trainee changed the set-up where no control of the dock shows it, on a page that gives no
  //                         presets.state: the changed mark then stays until the set-up is applied again
  //   wb.trace(o)           record the main chart (handed on to BL.trace when it exists); wb.trace(null) clears
  //   wb.strip              { el, tiles, title, set(list, { lead }), clear() }; wb.words(text, { say }); wb.notice(el);
  //                         wb.predictSlot(el | null); wb.status(text | node, { chip: { text, kind } }); wb.topics(tabs | null);
  //                         wb.panes(list, o); wb.own(node), wb.clearOwn(), wb.reset(); slots wb.guide, wb.learn, wb.wide, wb.expand
  // html[data-page="simulator"] while the page is open; the event bl:workbench { id, wb, primary, busy } is sent once the page
  // has mounted its tools (two frames after the build), when the primary button changes, at each change of busy and when the
  // page is left (leaving: true, with the last primary seen). id is the section (o.section, else the workbench id when it is
  // a section, else the route); wb is the workbench id. Toolbar rule: nothing the kit makes wraps a toolbar child, the end
  // group is kept last, the toolbar is one Tab stop (a roving tabindex; not where it holds a choice group, tabs, a select or a
  // box, which keep the arrow keys: there each tool is a Tab stop) and the arrow keys move between the tools.
  function simulator(W, id, toolbar, end, section, K) {
    let sec = section || id;
    if (!section && !(BL.meta && BL.meta(id))) { try { const r = BL.route && BL.route(); if (r && r.name && BL.meta && BL.meta(r.name)) sec = r.name; } catch (e) { /* keep the workbench id */ } }
    const I = { id: sec, wbId: id, wb: W, busy: false, busyBy: null, setups: [], traces: [], lastPrimary: null, built: false, owned: [], panes: null, doneT: 0 };
    const root = W.root, stage = W.stageEl, o = K.o;
    I.primary = () => toolbar.querySelector('.btn.primary') || W.stageEl.querySelector('.btn.primary') || W.railEl.querySelector('.btn.primary') || null;
    const def = (k, fn) => Object.defineProperty(W, k, { value: fn, enumerable: false, configurable: true, writable: true });
    const view = o.presets && o.presets.view ? o.presets.view : sec;
    const current = () => { const a = o.presets && o.presets.current; return a === undefined || a === null ? null : String(a); };
    // ---- the primary action
    let ownPrimary = null;
    def('primary', function (b) {
      if (arguments.length) { ownPrimary = b || null; if (SIM.info === I) fireWb(I); return ownPrimary; }
      return ownPrimary && ownPrimary.isConnected !== false ? ownPrimary : I.primary();
    });
    I.primary = (p => () => (ownPrimary && ownPrimary.isConnected !== false ? ownPrimary : p()))(I.primary);
    // ---- run state
    const lampSet = (state, word) => { K.lamp.setAttribute('data-lamp', state); K.lampWord.textContent = word; };
    const lineSet = r => {
      const has = r && isFinite(r.value) && isFinite(r.max === undefined ? 100 : r.max), max = r && r.max !== undefined ? +r.max : 100, f = has ? clamp(+r.value / (max || 1), 0, 1) : 1;
      const bar = K.runline.firstChild; if (bar && bar.style) bar.style.transform = 'scaleX(' + f.toFixed(4) + ')';
      if (has) { K.runline.setAttribute('aria-valuenow', String(Math.round(100 * f))); K.runline.classList.remove('is-open'); } else { K.runline.removeAttribute('aria-valuenow'); K.runline.classList.add('is-open'); }
      if (r && r.text) K.runline.setAttribute('aria-valuetext', String(r.text)); else K.runline.removeAttribute('aria-valuetext');
    };
    const inView = el => { try { const r = el.getBoundingClientRect(), vh = window.innerHeight || 800; return r.height > 0 && r.top < vh && r.bottom > 0; } catch (e) { return true; } };
    const resultSentence = () => {
      const out = [];      // read from the tiles as they stand now (the words under the strip may still be the last run's)
      for (const tl of Array.from(W.tiles.querySelectorAll('.ui-tile'))) {
        const lab = tl.querySelector('.ui-tile-label > span'), n = tl.querySelector('.ui-tile-num'), u = tl.querySelector('.ui-tile-unit'), v = n && n.textContent.trim();
        if (!lab || !v || v === '-' || v === '–') continue;
        out.push(lab.textContent.trim() + ' ' + v + (u && u.textContent.trim() ? ' ' + u.textContent.trim() : ''));
        if (out.length >= 3) break;
      }
      return out.length ? 'Result: ' + out.join('; ') + '.' : '';
    };
    def('busy', function (on, b) {
      on = !!on; b = b || {};
      if (on && I.busy) {      // a repeated call moves the run line and says nothing; stop or by re-points which button is held
        if (b.stop !== undefined || b.by) {
          const was = I.busyBy, by = b.stop ? null : (b.by && b.by.nodeType === 1 ? b.by : I.primary());
          if (was && was !== by && was.getAttribute('data-kit-off') !== 'true') was.removeAttribute('aria-disabled');
          I.busyBy = by; if (by) by.setAttribute('aria-disabled', 'true');
        }
        lineSet(b); if (b.text) K.statusText.textContent = String(b.text); return true;
      }
      if (!on && !I.busy) { return false; }
      I.busy = on; K.hintDown();
      if (on) {
        clearTimeout(I.doneT);
        stage.setAttribute('aria-busy', 'true'); stage.setAttribute('data-run', 'on');
        const by = b.by && b.by.nodeType === 1 ? b.by : I.primary(); I.busyBy = b.stop ? null : by;
        if (I.busyBy) I.busyBy.setAttribute('aria-disabled', 'true');
        I.busyName = b.label || 'Run';
        K.runline.hidden = false; lineSet(b); lampSet('on', b.lamp || 'Running');
        if (b.text) K.statusText.textContent = String(b.text);
        K.ready.hidden = true;
        sayOnce((b.label || 'Run') + ' started');
      } else {
        stage.removeAttribute('aria-busy'); stage.removeAttribute('data-run');
        const by = I.busyBy; I.busyBy = null;
        for (const x of [by, I.primary()]) if (x && x.getAttribute('aria-disabled') === 'true' && x.getAttribute('data-kit-off') !== 'true') x.removeAttribute('aria-disabled');
        K.runline.hidden = true;
        if (b.done === false) {      // said once: not where the page speaks for itself (quiet, or its own words in the same moment), nor where the run went on at once
          lampSet('off', 'Ready'); const words = b.say || b.text || (b.label || I.busyName || 'Run') + ' stopped', n = ann.n;
          if (!b.quiet) setTimeout(() => { if (!I.busy && ann.n === n && root.isConnected) sayOnce(words); }, 0);
        }
        else {
          lampSet('done', 'Done'); I.doneT = setTimeout(() => { if (!I.busy) lampSet('off', 'Ready'); }, 2000);
          W.tiles.setAttribute('data-state', 'land'); setTimeout(() => W.tiles.removeAttribute('data-state'), 1200);
          storeLastRun();
          const a = document.activeElement, lost = !a || a === document.body || a.isConnected === false || (by && (a === by || by.contains(a))) || a === I.primary();
          const filled = !!W.tiles.querySelector('.ui-tile');
          if (lost && filled) { try { K.tilesTitle.focus({ preventScroll: false }); } catch (e) { /* ignore */ } }
          const said = b.say || resultSentence();
          if (said) setTimeout(() => sayOnce(said, { keep: true }), lost && filled ? 300 : 0);      // kept: a page's own message in the same moment does not take its place
          if (filled && !inView(K.strip)) K.ready.hidden = false;
        }
      }
      fireWb(I);
      return on;
    });
    K.ready.addEventListener('click', () => { K.ready.hidden = true; try { K.tilesTitle.focus({ preventScroll: true }); K.strip.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ } });
    def('run', function (label, job, r) {
      r = r || {};
      W.busy(true, { label: label, stop: r.stop, by: r.by, text: r.text });
      const end = ok => { if (I.busy) W.busy(false, { done: ok !== false }); };
      const step = () => {
        if (!I.busy || !root.isConnected) return;
        if (job.length === 0) { let v; try { v = job(); } catch (e) { console.error(e); end(false); return; } end(v); return; }
        const until = performance.now() + 12; let f = 0;
        try { while (performance.now() < until) { f = job(12); if (f === true) break; } } catch (e) { console.error(e); end(false); return; }
        if (f === true || f >= 1) { end(); return; }
        W.busy(true, { value: 100 * f, max: 100 }); frame(step);
      };
      if (reduced()) frame(step); else frame(() => frame(step));
      return true;
    });
    // ---- set-ups: applied when picked or first opened; never on Back, never twice for one history entry
    def('setup', function (arg, apply) {
      const back = typeof BL.navKind === 'function' && BL.navKind() === 'back';
      const key = entryNo() + '|' + sec + '|' + (arg === undefined || arg === null ? '' : String(arg));
      // a Reset that no wb.setup took up is over with its page; a page that opens its set-ups in place (presets.onPick) answers at once
      const F = WBK.force, here = !!F && F.here && BL.navSeq === F.seq, forced = !!F && F.sec === sec && (here || BL.navSeq === F.seq + 1);
      WBK.force = null;
      const again = !forced && entryNo() !== '' && WBK.applied.has(key);
      const go = forced || (!back && !again), one = entryNo() + '|' + sec, last = WBK.open.get(one);
      I.setups.push({ arg: arg, applied: go });
      // a page may open one set-up after another in place, under one history entry (the experiments of the detector lab). The mark belongs to
      // the set-up that was changed: it is put by while another one is open, and is back when the page shows that set-up again as it was left
      if (last && last.seq === BL.navSeq && last.key !== key) {
        const by = WBK.changed.get(one); if (by) WBK.kept.set(last.key, by); else WBK.kept.delete(last.key);
        WBK.changed.delete(one); if (!go && WBK.kept.has(key)) WBK.changed.set(one, WBK.kept.get(key));
      }
      WBK.open.set(one, { key: key, seq: BL.navSeq });
      if (go) {
        WBK.applied.add(key); WBK.applying = true;
        try {
          if (typeof apply === 'function') apply(arg);
          if (forced && WBK.restore && WBK.restore.sec === sec && o.presets && o.presets.restoreState) {
            o.presets.restoreState(WBK.restore.rec.own);
          }
        } finally { WBK.applying = false; }
        WBK.changed.delete(one);
      }
      I.lastApply = { arg: arg, apply: apply };
      if (forced && here && WBK.restore && WBK.restore.sec === sec) { const r = WBK.restore; WBK.restore = null; if (I.restoreTo) I.restoreTo(snapKey(), r.rec.set, r.rec.sure ? null : r.at); }
      paintChanged();
      return go;
    });
    def('setups', () => I.setups.slice());
    // "Reset set-up" puts the set-up back.
    // The record: when a set-up opens (once the page has mounted, reusing its earlier record on Back), the value of every kit control in the dock is
    // kept by its id (VALUED). The page itself may still set a value after that, so the record is taken once more at the
    // trainee's first key or pointer press in the workbench, before that press does anything. From then on it only grows: a
    // control that comes into the dock later (another view, another choice) joins it with the first value it shows.
    // The mark "changed": set when the trainee changes a control in the dock, and when a press or an entry anywhere in the
    // workbench changes a value in the dock while its handlers run (an energy chosen in the toolbar, a button that adds a
    // filter). The primary action in the toolbar uses the set-up: what it moves without a word (an arc sent to its start) does
    // not mark it, nor does what the page moves by itself (an arc that plays, an automatic window). The mark goes only when
    // nothing can differ: every recorded control has the set-up's value again (for one that another view hides, the last value
    // seen counts) and the dock reads as it did before the change.
    // A page whose dock shows only a part of its set-up (one beam of a plan, the boxes of one tab) gives the kit its whole state
    // instead: presets.state() returns all that a set-up fixes as one string, without what is only looked at or calculated. The
    // mark then follows that string alone, and a change on the picture counts too. state() is asked at every key and press, so it
    // has to be quick. A page with controls on several tabs can supply presets.restoreState(signature)
    // to put back all of them before its dock mounts. Otherwise only the kit controls in the dock are replayed.
    // The same set-up has to give the same string (a number typed is a number, an option that is off is as good
    // as not there), and nothing that another page can change belongs in it. What such a page changes later than the next frame
    // is seen when its dock is built again, or at the next press. Elsewhere a change that the dock does not show, or one made on
    // the picture with the pointer, is not seen.
    // Reset opens the route again; once the page has mounted, each kit control in the dock whose value still differs, whoever
    // moved it, is set back through its own set(v, true), so the page hears the change. A control that another view hides then
    // is the page's to put back.
    // Both show only while Reset can be done: the record holds a control and nothing but kit controls was changed; a page's own
    // box changed in the dock, or a value still off after a Reset, keeps both away from that set-up for this visit's entry. A
    // page that puts everything back by itself whenever a set-up opens says so (presets.restores): there Reset always shows, also
    // after a reload and Back.
    const ek = () => entryNo() + '|' + sec;
    const snapKey = () => ek() + '|' + (current() || '');
    const kitCtls = () => Array.from(W.railEl.querySelectorAll('[id]')).filter(e => VALUED.has(e) && !retentionControl(e.id));
    const valOf = e => { try { return JSON.stringify(e.value === undefined ? null : e.value); } catch (er) { return String(e.value); } };
    // two values are the same if they read the same; in a choice of several, whatever the order they were taken in
    const flat = s => { if (s && s[0] === '[') { try { return JSON.stringify(JSON.parse(s).sort()); } catch (er) { /* as it reads */ } } return s; };
    const same2 = (a, b) => a === b || flat(a) === flat(b);
    // what the dock reads, without an open help text, a guess in a prediction box and the sheet's own buttons
    const ASIDE = ['ui-pop', 'ui-predict', 'sheet-acts'];
    const dockText = () => {
      const out = [], walk = n => { for (const c of Array.from(n.childNodes || [])) { if (c.nodeType === 3) out.push(c.textContent); else if (c.nodeType === 1 && !(c.classList && ASIDE.some(k => c.classList.contains(k)))) walk(c); } };
      walk(W.railEl); return out.join('');
    };
    const takeSnap = () => { const m = new Map(); for (const e of kitCtls()) m.set(e.id, valOf(e)); return m; };
    const differs = m => kitCtls().some(x => m.has(x.id) && !same2(valOf(x), m.get(x.id)));
    const isChanged = () => !!WBK.changed.get(ek());
    const kitOwner = t => { for (let n = t; n && n !== W.railEl; n = n.parentElement) if (VALUED.has(n)) return n; return null; };
    // only for the set-up the record was taken for (a page that moves its switcher to another set-up, as machines does when
    // its view changes, leaves that record behind), and only for a dock that is in the page (detectors and qa take only the
    // head: their own controls are not the kit's to set back)
    const shownSetup = () => { const c = K.chips && typeof K.chips.current === 'function' ? K.chips.current() : current(); return c === undefined || c === null ? null : String(c); };
    const restores = !!(o.presets && o.presets.restores);
    const ownState = () => { const g = o.presets && o.presets.state; if (typeof g !== 'function') return null; try { return String(g()); } catch (er) { console.error(er); return null; } };
    // a record is sure to hold the set-up's own values when the address names the set-up or wb.setup has applied it; a page opened by its
    // plain address may show the set-up with the values the trainee left it with
    const named = () => { try { return decodeURIComponent(location.hash.slice(1)) === view + '-' + current(); } catch (er) { return false; } };
    const isSure = () => named() || I.setups.some(x => x.applied && String(x.arg) === current());
    const newRec = () => ({ set: takeSnap(), last: new Map(), text: dockText(), own: ownState(), sure: isSure() });
    const resettable = () => { const r = WBK.snaps.get(snapKey()); return !!(current() && shownSetup() === current() && W.railEl.isConnected && r && (r.set.size || restores) && !WBK.noReset.has(snapKey())); };
    function paintChanged() {
      if (!K.chips || !K.chips.setChanged) return;
      const ok = resettable();
      if (K.chips.setResettable) K.chips.setResettable(ok);
      K.chips.setChanged(ok && isChanged());
    }
    const mark = by => { WBK.changed.set(ek(), by || WBK.changed.get(ek()) || true); paintChanged(); };
    // wb.changed(): a page without a state of its own (presets.state) says that the trainee changed the set-up where no control of
    // the dock shows it (a beam taken away). The mark then stays until the set-up is applied again
    def('changed', () => { if (!WBK.applying && current()) mark('page'); });
    I.snapKey = snapKey; I.setupNow = current;
    // the record is kept over a reload (SNAPKEY); a page that puts everything back by itself needs none
    const keepSnap = () => { const k = snapKey(), r = WBK.snaps.get(k); if (r && !restores) snapKeep(k, r, WBK.noReset.has(k)); };
    I.snapNow = () => {
      const k = snapKey();
      // after a reload: the record made when the set-up opened; by a plain address (from the sidebar, say): the one made when the set-up
      // was last opened by name. Values the page kept that differ from it are the trainee's change
      const what = s => s.slice(s.indexOf('|')), book = !restores && current() && entryNo() !== '' && !WBK.snaps.has(k) ? snapBook().filter(x => x && typeof x.k === 'string' && Array.isArray(x.v)) : [];
      // A fresh named visit to a page that retains its controls starts with the values it now shows.
      // Only a complete model signature can identify a retained edit across different history entries;
      // a generic dock record belongs to its original entry (and still survives reload and Back there).
      const kept = book.find(x => x.k === k) || book.reverse().find(x => x.a && !x.n && what(x.k) === what(k) && (!isSure() || (x.o !== null && x.edited && x.edited === ownState()))) || null;
      if (kept) {
        const r = { set: new Map(kept.v), last: new Map(), text: dockText(), own: typeof kept.o === 'string' ? kept.o : null, sure: !!kept.a }, st = r.own === null ? null : ownState();
        WBK.snaps.set(k, r); if (kept.n && kept.k === k) WBK.noReset.add(k);
        if (kept.k !== k) keepSnap();
        if (st !== null ? st !== r.own : differs(r.set)) WBK.changed.set(ek(), true);
      }
      if (current() && !WBK.snaps.has(k) && !isChanged()) { WBK.snaps.set(k, newRec()); keepSnap(); }
      if (restores) WBK.changed.delete(ek());
      settle(); paintChanged();
    };
    // look at the dock: a control new to it joins the record, the last value of each is kept; a mark goes if nothing differs
    const settle = () => {
      const r = WBK.snaps.get(snapKey());
      if (!r || WBK.applying || SIM.info !== I || !W.railEl.isConnected) return;
      let more = false;
      for (const [id, v] of takeSnap()) { if (!r.set.has(id)) { r.set.set(id, v); more = true; } r.last.set(id, v); }
      if (r.own === null && !isChanged()) { const t = dockText(); if (t !== r.text) { r.text = t; more = true; } }
      if (more) keepSnap();
      if (r.own !== null) {
        const liveState = ownState();
        if (o.presets.restoreState && !restores && r.edited !== liveState) {
          // Recognise an edit retained by the page on the next visit. A different beam loaded
          // elsewhere is a new starting point, not a change to the previous visit.
          r.edited = liveState; keepSnap();
        }
        if ((liveState !== r.own) === isChanged()) return;
        if (isChanged()) { WBK.changed.delete(ek()); paintChanged(); } else mark();
        return;
      }
      if (!isChanged() || WBK.changed.get(ek()) === 'page' || !r.set.size || dockText() !== r.text) return;
      for (const [id, v] of r.set) if (!same2(r.last.get(id), v)) return;
      WBK.changed.delete(ek()); paintChanged();
    };
    // a page with a state of its own may change it a while after the press that asked for it (a beam model that is fitted first):
    // its dock is looked at whenever it is built again, once the trainee has pressed something
    if (o.presets && typeof o.presets.state === 'function' && window.MutationObserver) {
      let due = 0; const soon = () => { if (!due && WBK.pressed.has(snapKey())) due = frame(() => { due = 0; settle(); }); };
      try { new MutationObserver(soon).observe(W.railEl, { childList: true, subtree: true }); } catch (e) { /* the next press looks */ }
    }
    // set back what differs, the first control first (a page may build its dock again after a change, so the controls are
    // looked up afresh each time); then look again over a few frames, as a page may redraw its dock a frame later. null is the
    // value of an empty box, and the page can take it; a group of choices shows null when the choice is made in another group,
    // and its page has no answer to it: that other group is the one to set
    const takes = (x, v) => v !== 'null' || !!x.querySelector('input:not([type=radio]):not([type=checkbox]), textarea') || /^(input|textarea)$/i.test(x.tagName);
    I.restoreTo = (k, snap, at) => {
      // The page can restore the complete model itself. Do not overwrite it with a partial dock
      // captured on reload, for example the slice position of a plan that was already edited.
      if (o.presets && o.presets.restoreState) {
        WBK.snaps.set(k, newRec()); WBK.changed.delete(ek()); keepSnap(); paintChanged(); resetDone(I, true);
        return;
      }
      // at: the values just before Reset, given with a record that is not sure. Only a control that the set-up left as it stood goes back to
      // the value the page opened with; then the record is made anew, as the address names the set-up now
      if (at) { const now = takeSnap(); snap = new Map(Array.from(snap).filter(x => now.has(x[0]) && at.has(x[0]) && same2(now.get(x[0]), at.get(x[0])))); }
      const tries = new Map();
      const pass = () => {
        for (let n = 0; n < 60; n++) {
          const e = kitCtls().find(x => snap.has(x.id) && !same2(valOf(x), snap.get(x.id)) && takes(x, snap.get(x.id)) && (tries.get(x.id) || 0) < 3);
          if (!e) return;
          tries.set(e.id, (tries.get(e.id) || 0) + 1);
          WBK.applying = true;
          try { e.set(JSON.parse(snap.get(e.id)), true); } catch (er) { console.error(er); } finally { WBK.applying = false; }
        }
      };
      const off = () => differs(snap);
      pass(); WBK.changed.delete(ek()); paintChanged();
      frame(() => frame(() => { if (!root.isConnected) return; if (off()) { tries.clear(); pass(); }
        frame(() => frame(() => { if (!root.isConnected) return; if (at) { WBK.snaps.set(k, newRec()); keepSnap(); } WBK.changed.delete(ek()); const left = off(); if (left) { WBK.noReset.add(k); keepSnap(); } paintChanged(); resetDone(I, !left); })); }));
    };
    let userAt = 0, within = false, before = null;      // the last press in the dock; a press or an entry is being handled; the dock as it found it
    // the first press or entry anywhere in the workbench: until then all is the set-up's, so the record is taken once more
    const firstPress = ev => {
      const k = snapKey(), r = WBK.snaps.get(k);
      if (WBK.applying || WBK.pressed.has(k) || !r) return;
      WBK.pressed.add(k);
      if (isChanged()) return;
      const rec = newRec(), e = ev.type === 'keydown' || ev.type === 'pointerdown' ? null : kitOwner(ev.target);
      // a screen reader or an access key presses a tick box with no key or pointer before it: when its click is heard the box has
      // flipped already, so for that one control the value it opened with stands
      if (e && r.set.has(e.id)) rec.set.set(e.id, r.set.get(e.id));
      rec.sure = rec.sure || !!r.sure;
      WBK.snaps.set(k, rec); keepSnap(); paintChanged();
    };
    // a press or an entry on its way in, before any handler of the page, and on its way out: a value that has changed meanwhile
    // and is not the set-up's is the trainee's change. No frame passes between the two, so what plays does not count
    const comes = ev => {
      if (ev.isTrusted === false) return;
      if (ev.currentTarget === W.railEl) userAt = Date.now();
      within = true; setTimeout(() => { within = false; }, 0);
      firstPress(ev); if (ev.type === 'keydown' || ev.type === 'pointerdown') settle();
      before = isChanged() ? null : takeSnap();
    };
    const goes = ev => {
      const was = before, r = WBK.snaps.get(snapKey());
      if (ev.isTrusted === false || !was || !r || r.own !== null || WBK.applying || isChanged() || SIM.info !== I || !W.railEl.isConnected) return;
      if (ev.target && ev.target.closest && ev.target.closest('.wb-toolbar .btn.primary')) return;
      for (const [id, v] of takeSnap()) if (was.has(id) && was.get(id) !== v && !same2(r.set.get(id), v)) { mark(); return; }
    };
    // a trusted input or change in the dock, or a kit control's new value (bl:control): within 1.5 s of the trainee's own key or
    // pointer in the dock, or while a press elsewhere is handled and the value is not the set-up's (so a value code sets while
    // the page builds, or while a set-up is applied, does not count). A kit control counts once it has its new value: a number
    // half typed is none. A guess in the kit's prediction box changes nothing
    const markChanged = ev => {
      if (WBK.applying || (ev.target && ev.target.closest && ev.target.closest('.ui-predict'))) return;
      const el = kitOwner(ev.target), r = WBK.snaps.get(snapKey());
      if (el && retentionControl(el.id)) return;
      if (r && r.own !== null) { frame(settle); return; }
      if (el && ev.type !== 'bl:control') return;
      if (ev.type === 'bl:control') { if (!(userAt && Date.now() - userAt <= 1500) && !(within && el && r && r.set.get(el.id) !== valOf(el))) return; }
      else if (!ev.isTrusted && ev.isTrusted !== undefined) return;
      if (!el && !restores) { WBK.noReset.add(snapKey()); keepSnap(); }      // a control the kit cannot set back
      mark();
    };
    for (const at of [root, W.railEl]) {      // on a phone the dock lies in a sheet outside the page
      for (const t of ['keydown', 'pointerdown', 'click', 'input', 'change']) at.addEventListener(t, comes, true);
      for (const t of ['keydown', 'click', 'input', 'change']) at.addEventListener(t, goes);
      for (const t of ['keyup', 'click', 'change', 'pointerup']) at.addEventListener(t, () => frame(settle));
    }
    W.railEl.addEventListener('input', markChanged); W.railEl.addEventListener('change', markChanged); W.railEl.addEventListener('bl:control', markChanged);
    paintChanged();
    if (K.chips) K.chips.onCurrent = () => paintChanged();
    if (K.chips) K.chips.onReset = () => {
      const r = WBK.snaps.get(snapKey());
      // wb.setup of the page that opens next applies the set-up, whatever it did before; here: this page itself does (presets.onPick)
      WBK.force = { sec: sec, seq: BL.navSeq, here: !!(o.presets && typeof o.presets.onPick === 'function') };
      WBK.changed.delete(ek()); if (r) r.last.clear();
      WBK.restore = resettable() ? { sec: sec, cur: current(), rec: r, at: takeSnap(), seq: BL.navSeq, t: Date.now() } : null;
      WBK.back = WBK.restore ? { t: Date.now(), sheet: CS.open && CS.W === W && !CS.folded } : null;
    };
    // ---- trace and lastRun
    def('trace', function (t) {
      if (t === null) { I.traces = []; if (BL.trace && typeof BL.trace.clear === 'function') { try { BL.trace.clear(root); } catch (e) { console.error(e); } } return null; }
      I.traces.push(t); if (typeof BL.trace === 'function') { try { BL.trace(t); } catch (e) { console.error(e); } } return t;
    });
    def('traces', () => I.traces.slice());
    function storeLastRun() {
      try {
        const T = I.traces.slice().reverse().find(x => x && x.chart && x.chart.spec && x.chart.spec.series);
        if (!T) return null;
        const spec = T.chart.spec, ser = spec.series.filter(s => s && s.pts && s.pts.length && !/prediction/i.test(String(s.name || ''))).slice(0, 2);
        if (!ser.length) return null;
        const sample = pts => { const n = pts.length; if (n <= 64) return pts.map(p => [+p[0], +p[1]]); const out = []; for (let i = 0; i < 64; i++) { const p = pts[Math.round(i * (n - 1) / 63)]; out.push([+p[0], +p[1]]); } return out; };
        const lead = [];
        for (const tl of Array.from(W.tiles.querySelectorAll('.ui-tile'))) {
          const lab = tl.querySelector('.ui-tile-label > span'), n = tl.querySelector('.ui-tile-num'), u = tl.querySelector('.ui-tile-unit'), v = n && n.textContent.trim();
          if (!lab || !v || v === '–' || v === '-') continue;
          lead.push({ label: lab.textContent.trim(), value: v.replace(/\u00a0/g, ' '), unit: u ? u.textContent.trim() : '' });
          if (lead.length >= 3) break;
        }
        const setupTitle = (() => { const c = current(); const it = c && ((o.presets && o.presets.items) || (BL.PRESETS && BL.PRESETS[view]) || []).find(p => String(p.id) === c); return it ? it.title : ''; })();
        const rec = { id: sec, setup: current(), title: K.h1Text + (setupTitle ? ' · ' + setupTitle : ''), when: Date.now(), lead: lead,
          x: { label: spec.x && spec.x.label || '', unit: spec.x && spec.x.unit || '' }, y: { label: spec.y && spec.y.label || '', unit: spec.y && spec.y.unit || '' },
          series: ser.map(s => ({ name: String(s.name || ''), dash: !!s.dash, pts: sample(s.pts) })) };
        storeSet('lastRun', rec);
        return rec;
      } catch (e) { console.error(e); return null; }
    }
    I.storeLastRun = storeLastRun;
    // ---- the strip, the words, the slots
    const strip = { el: K.strip, tiles: W.tiles, title: K.tilesTitle };
    strip.clear = () => { BL.clear(W.tiles); return strip; };
    strip.set = (list, so) => {
      BL.clear(W.tiles); list = (list || []).filter(Boolean);
      const li = so && so.lead !== undefined ? (typeof so.lead === 'number' ? so.lead : list.indexOf(so.lead)) : -1;
      list.forEach((t, i) => { if (li >= 0) t.classList.toggle('lead', i === li); W.tiles.appendChild(t); });
      return strip;
    };
    def('strip', strip);
    def('words', function (text, wo) {
      const t = text === undefined || text === null || text === false ? '' : typeof text === 'object' && text.nodeType ? text : String(text);
      BL.clear(K.words); if (t) K.words.appendChild(typeof t === 'string' ? document.createTextNode(t) : t);
      K.words.hidden = !t;
      if (t && wo && wo.say) sayOnce(K.words.textContent);
      return K.words;
    });
    def('notice', function (el) { BL.clear(K.noticeSlot); if (el) K.noticeSlot.appendChild(el); K.noticeSlot.hidden = !el; return el || null; });
    def('predictSlot', function (el) { if (arguments.length) { BL.clear(K.predict); if (el) K.predict.appendChild(el); K.predict.hidden = !el; } return K.predict; });
    W.predictSlot.el = K.predict;
    def('guide', K.guide);
    def('learn', K.learn);
    def('wide', K.wide);
    def('expand', Array.from(end.querySelectorAll('button')).find(b => b.getAttribute('aria-label') === 'Focus the experiment' || /-expand$/.test(b.id || '')) || null);
    def('topics', function (tabs) {
      BL.clear(K.topics); if (tabs) K.topics.appendChild(tabs); K.topics.hidden = !tabs;
      if (tabs) topicEdges(K.topics);
      return tabs || null;
    });
    // ---- the status line: words, and a chip on the stage (good, warn, bad, accent); while a chip speaks the lamp gives way
    def('status', function (text, so) {
      BL.clear(K.statusText); if (text !== undefined && text !== null && text !== false) K.statusText.appendChild(typeof text === 'object' && text.nodeType ? text : document.createTextNode(String(text)));
      BL.clear(K.statusChip);
      const c = so && so.chip;
      if (c && c.text) { const ic = { good: 'check', warn: 'warning', bad: 'warning', accent: 'check' }[c.kind]; K.statusChip.appendChild(h('span', { class: 'chip' + (c.kind ? ' ' + c.kind : '') }, ic ? ui.icon(ic, { size: 13, stroke: 2.2 }) : null, c.text)); }
      K.status.classList.toggle('has-chip', !!(c && c.text));
      if (K.statusText.textContent.trim() || (c && c.text)) K.hintDown();
      return K.status;
    });
    toolbar.addEventListener('click', ev => { if (ev.target && ev.target.closest && ev.target.closest('.btn.primary')) K.hintDown(); });
    // under a phone sheet (the controls, Display) the status line shows the lamp and the limit only (60-kit.css): what its sentence
    // changes to is then said through the announcer. In a run it changes at every step, so it is said once it has stood for 1 s
    let hidT = 0;
    try { if (window.MutationObserver) new MutationObserver(() => {
      if (K.statusText.textContent.trim()) K.hintDown();      // a page may write there itself
      const d = document.documentElement, sh = d.getAttribute('data-sheet');
      if ((sh !== 'controls' && sh !== 'display') || d.getAttribute('data-sheet-side') === 'left' || !(BL.$('view') && BL.$('view').getAttribute('data-tier') === 'compact')) return;
      clearTimeout(hidT); hidT = setTimeout(() => { if (root.isConnected && SIM.info === I) sayOnce(K.statusText.textContent); }, I.busy ? 1000 : 60);
    }).observe(K.statusText, { childList: true, characterData: true, subtree: true }); } catch (e) { /* the sentence is on the page */ }
    // ---- the toolbar: what a lab adds and takes away again
    def('own', function (node) { if (!node) return null; toolbar.insertBefore(node, end.parentNode === toolbar ? end : null); I.owned.push(node); return node; });
    def('clearOwn', function () { for (const n of I.owned) if (n.parentNode === toolbar) toolbar.removeChild(n); I.owned = []; });
    def('reset', function () {
      W.clearOwn(); W.strip.clear(); W.words(null); W.predictSlot(null); W.trace(null); W.status(null); W.primary(null); W.topics(null);
      if (I.panes) W.panes(null);
      if (I.busy) W.busy(false, { done: false });
      return W;
    });
    def('panes', function (list, po) { return panes(W, I, id, sec, list, po); });
    // ---- the toolbar: the end group stays last; one Tab stop; fold, then scroll
    const endLast = () => { const l = toolbar.lastElementChild; if (end.parentNode === toolbar && l !== end && !(l.classList.contains('ui-menu') || l.classList.contains('ui-menu-scrim'))) toolbar.appendChild(end); };
    const statusLast = () => { if (K.status.parentNode !== stage) return; const kids = Array.from(stage.children); const i = kids.indexOf(K.status); if (kids.slice(i + 1).some(k => k !== K.ready)) { stage.appendChild(K.status); stage.appendChild(K.ready); } };
    const primaryNow = () => { if (SIM.info !== I || !I.built) return; const p = I.primary(); if (p && p !== I.lastPrimary) fireWb(I); };
    const shapeChanged = muts => muts.some(m => (m.type === 'attributes' && m.attributeName !== 'tabindex' && m.target !== toolbar) || Array.from(m.addedNodes).concat(Array.from(m.removedNodes)).some(n => n.nodeType === 1));
    // what the toolbar's changes need is done once a frame, not at each change (a lab builds its toolbar in many steps)
    let tbFrame = 0, tbShape = false;
    const tbSoon = muts => { if (shapeChanged(muts)) tbShape = true; if (tbFrame) return; tbFrame = frame(() => { tbFrame = 0; endLast(); primaryNow(); roveSync(); dockSync(); if (tbShape) { tbShape = false; fold(); } }); };
    // a page that empties its toolbar (BL.clear) takes the Missions button with it: the dock lends it to the toolbar again
    const dockSync = () => { const d = W.dock; if (d && d.button && d.render && d.isConnected && d._orphan !== undefined && !d.button.isConnected) d.render(); };
    try { if (window.MutationObserver) { new MutationObserver(tbSoon).observe(toolbar, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'tabindex', 'aria-pressed'] }); new MutationObserver(statusLast).observe(stage, { childList: true }); } } catch (e) { /* the order is a nicety */ }
    frame(() => { if (K.fitHead) K.fitHead(); if (SIM.info === I && csFollow(W, false)) placeKeep(); endLast(); statusLast(); roveSync(); frame(() => { if (SIM.info === I) { csFollow(W, true); placeKeep(); } endLast(); statusLast(); roveSync(); fold(); if (SIM.info === I && !I.built) { I.built = true; if (typeof window.ResizeObserver === 'function' && !K.status.getClientRects().length) K.hintDown(); fireWb(I); restorePending(); I.snapNow(); } }); });     // after the page has mounted its tools
    // its one Tab stop, its arrow keys and its fold (barKit, further down)
    const BAR = barKit(toolbar, { end: end, id: id, primary: () => I.primary() });
    const roveSync = BAR.roveSync, fold = BAR.fold;
    // ---- the measures of the stage budget: --wb-head-h (the head as it wrapped) and --wb-extra (the status line beyond
    // --status-h, the strip or the prediction slot beyond --strip-h from a 1024 px window, the guide strip), whole pixels, written
    // only when they change; then one bl:stagebudget
    const px = (el, prop) => { try { return parseFloat(getComputedStyle(el).getPropertyValue(prop)) || 0; } catch (e) { return 0; } };
    const hOf = el => (el && !el.hidden && el.isConnected ? el.getBoundingClientRect().height : 0);
    let lastHead = -1, lastExtra = -1, lastFoot = 0, lastRow = '';
    // on a phone the head is one row: when the title would wrap beside the lit tile, the tile gives it its room; when a word
    // would then break, or three lines or more would stand higher than this, the title takes the whole width and the tile and the
    // buttons the row below.
    // Worked out only when the row's width, the text size or the words in the row have changed, and as if the Learn button and its
    // classes were not there: that button makes its own room afterwards, and neither then undoes what the other did.
    function fitHead() {
      const row = K.head.querySelector('.wb-title-row'), t = row && row.querySelector('.wb-title'); if (!t) return;
      const clear = () => { row.classList.remove('is-tight', 'is-long', 'is-tail'); row.style.removeProperty('--title-line'); };
      if (BL.$('view') && BL.$('view').getAttribute('data-tier') !== 'compact') { if (lastRow) { lastRow = ''; clear(); } return; }
      if (!row.clientWidth) return;
      const slot = row.querySelector('.wb-learn'), size = parseFloat(getComputedStyle(t).fontSize) || 26;
      const key = [row.clientWidth, size].concat(Array.from(row.children).map(c => c === slot ? '' : c.textContent + (c.offsetWidth ? '' : '-'))).join('|'); if (key === lastRow) return;
      lastRow = key; clear();
      const mine = Array.from(row.classList).filter(c => c.indexOf('learn-') === 0);
      row.classList.remove(...mine); if (slot) slot.style.display = 'none';
      seatHead(row, t, size);
      if (slot) slot.style.display = '';
      if (row.classList.contains('is-long')) endOfTitle(row, t);
      row.classList.add(...mine);
    }
    function seatHead(row, t, size) {
      const below = () => Array.from(row.children).some(c => c.offsetWidth && c.matches && c.matches('.ui-chips') && c.offsetTop >= t.offsetTop + t.offsetHeight - 8);
      if (!(t.offsetHeight > 1.9 * size) && !below()) return;
      row.classList.add('is-tight');
      t.style.overflowWrap = 'normal'; const broken = t.scrollWidth > t.clientWidth + 1; t.style.removeProperty('overflow-wrap');
      if (!broken && !below() && !(t.offsetHeight > 2.9 * size)) return;
      const must = broken || below(), high = row.offsetHeight;
      row.classList.add('is-long');
      if (!must && row.offsetHeight >= high) row.classList.remove('is-long');
    }
    function endOfTitle(row, t) {
      const kids = Array.from(row.children).filter(c => c !== t && c.offsetWidth);
      if (!kids.length || kids.some(c => !c.matches('.ui-chips, .wb-learn'))) return;
      row.classList.add('is-tail');
      let last = null; try { const r = document.createRange(); r.selectNodeContents(t); const rs = Array.from(r.getClientRects()); last = rs[rs.length - 1]; } catch (e) { /* the buttons then have a row of their own */ }
      if (last && last.right - row.getBoundingClientRect().left + kids.reduce((w, c) => w + 12 + c.offsetWidth, 0) <= row.clientWidth) row.style.setProperty('--title-line', parseFloat(getComputedStyle(t).lineHeight) + 'px'); else row.classList.remove('is-tail');
    }
    K.fitHead = fitHead;
    // the read-outs of one row: the names take the height of the tallest, so do the values (one whose unit stands on a line below is left as it is), and the numbers stand on one line
    let lastTiles = '';
    function seatTiles() {
      const ts = Array.from(W.tiles.children).filter(t => t.classList.contains('ui-tile') && t.getClientRects().length), part = (t, c) => t.querySelector(':scope > .ui-tile-' + c);
      const key = [W.tiles.clientWidth, px(root, 'font-size'), px(W.tiles, 'line-height')].concat(ts.map(t => t.textContent.length + ':' + t.offsetWidth + ':' + ((part(t, 'label') || {}).textContent || ''))).join('|');
      if (key === lastTiles) return; lastTiles = key;
      for (const c of ['label', 'value']) for (const t of ts) { const e = part(t, c); if (e) e.style.removeProperty('min-height'); }
      const rows = new Map(); for (const t of ts) { const y = Math.round(t.offsetTop / 4); if (!rows.has(y)) rows.set(y, []); rows.get(y).push(t); }
      const set = []; for (const r of rows.values()) if (r.length > 1) for (const c of ['label', 'value']) { let es = r.map(t => part(t, c)).filter(Boolean).map(e => [e, e.getBoundingClientRect().height]); if (c === 'value') { const lo = Math.min.apply(null, es.map(x => x[1])); es = es.filter(x => x[1] < 1.7 * lo); } const m = Math.max.apply(null, es.map(x => x[1])); for (const x of es) if (x[1] < m - 0.5) set.push([x[0], m]); }
      for (const [e, m] of set) e.style.minHeight = m + 'px';
    }
    function measureBudget() {
      if (!root.isConnected) return;
      fitHead(); seatTiles();
      const hh = Math.round(hOf(K.head));
      const winW = window.innerWidth || 1280, statusX = Math.max(0, hOf(K.status) - px(root, '--status-h'));
      // the strip counts to the end of its first row of tiles (the first-view rule asks for that row only)
      const tiles = Array.from(W.tiles.querySelectorAll('.ui-tile')).filter(t => t.getClientRects().length);
      let stripH = 0;
      if (tiles.length && !K.strip.hidden) {
        const rs = tiles.map(t => t.getBoundingClientRect()), top = Math.min.apply(null, rs.map(r => r.top));
        stripH = Math.max.apply(null, rs.filter(r => r.top - top < 2).map(r => r.bottom)) - K.strip.getBoundingClientRect().top;
      } else if (!K.predict.hidden) stripH = hOf(K.predict);
      const stripX = winW >= 1024 ? Math.max(0, stripH - px(root, '--strip-h')) : 0;
      // what a section adds to the stage section beside the toolbar, run line, stage body and status line (a foot line, an
      // apparatus strip), and what it puts in the stage column above the stage (a tab row): they stand in the window too
      let addX = 0;
      const stEl = W.stageEl, skip = [toolbar, K.runline, W.stage, K.status, K.ready];
      for (const c of Array.from(stEl.children)) {
        if (skip.indexOf(c) >= 0 || c.hidden || !c.getClientRects().length) continue;
        let pos = ''; try { pos = getComputedStyle(c).position; } catch (e) { pos = ''; }
        if (pos === 'absolute' || pos === 'fixed') continue;
        addX += c.getBoundingClientRect().height;
      }
      if (stEl.parentNode === K.main) addX += Math.max(0, stEl.getBoundingClientRect().top - K.main.getBoundingClientRect().top);
      // --wb-chrome leaves 16 px under the strip where nothing else stands there; in a wide window 10 px do, and the picture has the
      // rest (lastFoot: what the layout measured here already holds of it)
      let foot = 0;
      if (winW >= 1024 && stripH > 0) {
        const sr = K.strip.getBoundingClientRect(), low = sr.top + (window.scrollY || 0) + stripH - lastFoot;
        if (sr.top >= stEl.getBoundingClientRect().bottom - 1) foot = Math.max(0, Math.min(6, Math.floor((window.innerHeight || 800) - low - 10)));
      }
      lastFoot = foot;
      const extra = Math.round(statusX + stripX + addX + hOf(K.guide)) - foot;
      let changed = false;
      if (BL.desktop && root.classList.contains('desktop-workbench') && !root.classList.contains('lab-focused')) {
        // Measure from the top of the workbench to the picture. Reserve the
        // first real result row, including wrapped units and enlarged type.
        const before = W.stage.getBoundingClientRect().top - root.getBoundingClientRect().top;
        const chrome = Math.max(0, Math.ceil(before + hOf(K.status) + stripH + (stripH ? 26 : 12) - hh - extra)) + 'px';
        if (root.style.getPropertyValue('--wb-chrome') !== chrome) {
          root.style.setProperty('--wb-chrome', chrome);
          changed = true;
        }
      }
      if (hh > 0 && hh !== lastHead) { lastHead = hh; root.style.setProperty('--wb-head-h', hh + 'px'); changed = true; }
      if (extra !== lastExtra) { lastExtra = extra; root.style.setProperty('--wb-extra', extra + 'px'); changed = true; }
      if (changed) ui.stageBudget();
    }
    let budgetT = 0;
    const budgetSoon = () => { if (!budgetT) budgetT = frame(() => { budgetT = 0; measureBudget(); }); };
    const ro = sizeWatch(K.head, budgetSoon);
    if (ro) { for (const el of [K.status, K.strip, K.predict, K.guide, W.stageEl]) ro.observe(el); }
    frame(budgetSoon);
    // the Analysis heading shows while the panels hold something; "Skip to the read-outs" while the strip does
    const syncRead = () => { const any = Array.from(W.panels.children).some(c => !c.hidden && (c.textContent.trim() || c.querySelector('canvas, svg, img, table'))); K.panelsTitle.hidden = !any; };
    // the dock: no sideways scroll; when it is taller than the window its later groups start closed (store key groups, by
    // section: what the trainee opened or closed is kept)
    const GKEY = 'groups', gst = () => storeGet(GKEY, {}) || {};
    function foldGroups() {
      if (!W.railEl.isConnected || typeof window.ResizeObserver !== 'function') return;
      const groups = Array.from(W.rail.querySelectorAll('details.ui-group')); if (groups.length < 2) return;
      const mine = gst()[sec] || {}, titleOf = d => { const s = d.querySelector('summary'); return s ? s.textContent.replace(/\s+/g, ' ').trim() : ''; };
      const tall = W.rail.scrollHeight > (window.innerHeight || 900) - px(root, '--top-h') - 24;
      groups.forEach((d, i) => {
        const t = titleOf(d);
        if (Object.prototype.hasOwnProperty.call(mine, t)) d.open = !!mine[t];
        else if (tall && i > 0 && !d.querySelector('[aria-invalid="true"]') && !d.contains(document.activeElement)) d.open = false;
        if (!d._kitWatch) { d._kitWatch = true; d.addEventListener('toggle', () => { if (!d._kitUser) return; const all = gst(); all[sec] = Object.assign({}, all[sec] || {}, { [titleOf(d)]: d.open }); storeSet(GKEY, all); }); d.querySelector('summary') && d.querySelector('summary').addEventListener('click', () => { d._kitUser = true; setTimeout(() => { d._kitUser = false; }, 0); }); }
      });
    }
    frame(() => frame(foldGroups));
    SIM.info = I;
    fullFocus();
    document.documentElement.setAttribute('data-page', 'simulator');
    try { if (BL.sideNow) BL.sideNow(); } catch (e) { /* the sidebar then folds once the page is built */ }
    // the tier as the view is now that the sidebar has folded: the frame takes its columns from it before the section draws,
    // so a picture sized at build time keeps its size (the observer of #view would tell a frame late)
    try { const v0 = BL.$('view'); if (v0 && v0.clientWidth) tierSet(v0.clientWidth); } catch (e) { /* measured later */ }
    // "Skip to the read-outs" shows only while the strip holds something
    const syncSkip = () => { if (SIM.info !== I) return; const a = BL.$('skip-tiles'); if (a) a.hidden = !W.tiles.firstElementChild; };
    // before a first run the prediction stands where the strip will be; after it, under the line under the stage
    const seatPredict = () => { const fresh = !W.tiles.querySelector('.ui-tile'), want = fresh ? K.strip.nextSibling : null; if (fresh) { if (K.predict.previousSibling !== K.strip) K.main.insertBefore(K.predict, want); } else if (K.main.lastChild !== K.predict) K.main.appendChild(K.predict); };
    seatPredict();
    syncSkip(); syncRead();
    try { if (window.MutationObserver) { new MutationObserver(() => { syncSkip(); seatPredict(); budgetSoon(); }).observe(W.tiles, { childList: true }); new MutationObserver(syncRead).observe(W.panels, { childList: true, subtree: true, characterData: true }); } } catch (e) { /* the link then stays as it was */ }
    // [ and ]: the previous and next set-up (one owner at a time: a new workbench takes the keys over)
    if (WBK.keysOff) { try { WBK.keysOff(); } catch (e) { /* gone */ } WBK.keysOff = null; }
    if (K.chips && K.chips.step) {
      const off1 = ui.keys.add({ id: 'wb-setup-prev', keys: '[', label: 'Previous set-up', where: 'Simulators', when: () => SIM.info === I && root.isConnected, run: () => K.chips.step(-1) });
      const off2 = ui.keys.add({ id: 'wb-setup-next', keys: ']', label: 'Next set-up', where: 'Simulators', when: () => SIM.info === I && root.isConnected, run: () => K.chips.step(1) });
      const keysOff = WBK.keysOff = () => { if (off1) off1(); if (off2) off2(); };
      ui.onLeave(() => { if (WBK.keysOff === keysOff) { keysOff(); WBK.keysOff = null; } });
    }
  }
  // The full window keeps the head for speech only (1 x 1 px, clipped). When it opens while the focus is in the head (a mission's Start
  // puts it on the h1), the focus goes to the stage, so it can be seen and the next Tab starts from the picture's tools.
  let fullWatch = null;
  function fullFocus() {
    if (fullWatch || !window.MutationObserver) return;
    try {
      fullWatch = new MutationObserver(() => {
        const I = SIM.info, a = document.activeElement;
        if (!I || !a || document.documentElement.getAttribute('data-focus') !== 'stage' || !I.wb.head.contains(a)) return;
        const st = I.wb.stageEl; if (!st.hasAttribute('tabindex')) st.setAttribute('tabindex', '-1');
        try { st.focus({ preventScroll: true }); } catch (e) { /* the focus stays */ }
      });
      fullWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-focus'] });
    } catch (e) { fullWatch = null; }
  }
  // barKit(toolbar, { end, id, primary }): what makes a row of tools a toolbar: one Tab stop with the arrow keys between the tools,
  // the fold (tools into More, then words, then scroll) and the faded edges. The workbench's toolbar has it from the start; a bar
  // outside a workbench asks for it with ui.foldBar(el)
  function barKit(toolbar, K) {
    const end = K.end, id = K.id, primary = K.primary;
    const stopsOf = () => {
      const seen = e => !e.disabled && !(e.closest && e.closest('[hidden], .calm2-moved, .ui-menu, [data-folded]')) && !(e.getClientRects && document.body.contains(e) && e.getClientRects().length === 0 && typeof window.ResizeObserver === 'function');
      const stops = [], groups = new Set();
      for (const e of Array.from(toolbar.querySelectorAll('button, a[href], select, input, textarea, [tabindex]'))) {
        if (e.getAttribute('tabindex') === '-1' && !e.hasAttribute('data-rove')) continue;
        const rg = e.closest('[role="radiogroup"], [role="tablist"]');
        if (rg && toolbar.contains(rg)) { if (groups.has(rg)) continue; const pick = rg.querySelector('[aria-checked="true"], [aria-selected="true"]') || rg.querySelector('[role="radio"], [role="tab"]'); if (pick && seen(pick)) { groups.add(rg); stops.push(pick); } continue; }
        if (seen(e)) stops.push(e);
      }
      return stops;
    };
    // one Tab stop: every tool but one carries tabindex -1 (marked data-rove, so the kit can give it back); a radio group or a
    // tab row counts as one stop, its checked item standing for it
    // A bar that holds a radio group, tabs, a select or a box is not one stop: such a part keeps the arrow keys for itself, so
    // the arrows could never leave it for the tools after it. There every tool keeps its own Tab stop (the kit gives back any
    // tabindex it took), the arrow keys still move between the plain tools, and a group stays one stop of its own.
    const BLOCKS = '[role="radiogroup"], [role="tablist"], .ui-tabs, select, input:not([type="hidden"]), textarea, [role="slider"], [role="listbox"]';
    const holdsBlock = () => Array.from(toolbar.querySelectorAll(BLOCKS)).some(e => !(e.closest && e.closest('[hidden], .calm2-moved, .ui-menu, [data-folded]')));
    let roveAt = null;
    function roveSync() {
      if (!toolbar.isConnected && toolbar.isConnected !== undefined) return;
      if (holdsBlock()) {
        for (const e of Array.from(toolbar.querySelectorAll('[data-rove]'))) { const v = e.getAttribute('data-rove'); e.removeAttribute('data-rove'); if (v === '') e.removeAttribute('tabindex'); else e.setAttribute('tabindex', v); }
        roveAt = null; return;
      }
      const stops = stopsOf(); if (!stops.length) return;
      if (!roveAt || stops.indexOf(roveAt) < 0) { const p = primary(); roveAt = p && stops.indexOf(p) >= 0 ? p : stops[0]; }
      for (const e of stops) {
        if (e === roveAt) { if (e.hasAttribute('data-rove')) { e.removeAttribute('data-rove'); e.setAttribute('tabindex', '0'); } else if (e.getAttribute('tabindex') === '-1') e.setAttribute('tabindex', '0'); }
        else if (e.getAttribute('tabindex') !== '-1') { e.setAttribute('data-rove', e.getAttribute('tabindex') === null ? '' : e.getAttribute('tabindex')); e.setAttribute('tabindex', '-1'); }
      }
      // a radio group or tab row stands for itself: the kit leaves its inner stops as the group set them
    }
    toolbar.addEventListener('focusin', ev => {
      const t = ev.target, stops = stopsOf();
      let s = stops.indexOf(t) >= 0 ? t : null;
      if (!s) { const g = t.closest && t.closest('[role="radiogroup"], [role="tablist"]'); if (g) s = stops.find(x => g.contains(x)) || null; if (!s && g) s = t; }
      if (s && s !== roveAt) { roveAt = s; roveSync(); }
      frame(() => {
        if (document.activeElement !== t || !toolbar.classList.contains('is-scroll') || end.contains(t)) return;
        const r = t.getBoundingClientRect(), br = toolbar.getBoundingClientRect(), er = end.getBoundingClientRect(), p = primary(), pr = p && p !== t ? p.getBoundingClientRect() : null;
        const left = Math.max(br.left, pr ? pr.right : br.left) + 4, right = Math.min(br.right, er.width ? er.left : br.right) - 4;
        if (r.right > right) toolbar.scrollLeft += r.right - right;
        else if (r.left < left) toolbar.scrollLeft -= left - r.left;
      });
    });
    // the arrow keys move between the tools (a radio group counts as one stop; arrows inside a box, a list or a radio group stay
    // there); the children are read afresh at each key press
    toolbar.addEventListener('keydown', ev => {
      const k = ev.key; if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(k) < 0 || ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const t = ev.target; if (!t || !t.closest || t.closest('input, select, textarea, [role="radiogroup"], [role="menu"], [role="tablist"], [role="slider"]')) return;
      const stops = stopsOf();
      const i = stops.indexOf(t); if (i < 0 || !stops.length) return;
      const j = k === 'Home' ? 0 : k === 'End' ? stops.length - 1 : (i + (k === 'ArrowRight' ? 1 : -1) + stops.length) % stops.length;
      ev.preventDefault(); roveAt = stops[j]; roveSync(); try { stops[j].focus(); stops[j].scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ }
    });
    // fold before scroll: when the row is too narrow, (1) its label goes as soon as it no longer shows whole (never cut short),
    // (2) the plain buttons at its end (zoom, fit, full window, copy: those of the end group, then those a lab put last in the
    // row) go into More one at a time, the last first, and stand in that menu as its first items in their order, (3) the
    // Missions button keeps its count and drops its word, (4) the tools whose icon carries them drop their words, the last first
    // (.is-wordless: the word stays for speech and on hover), the switch of pictures gives way to a list of them, (5) while a tool or an option is still cut, the tick boxes and switches go
    // into More one at a time, the last first, as items that say and show their state (a box without its words would say
    // nothing, so its word never goes alone); only a row that still overflows scrolls (is-cut), with the primary
    // and the end group (More, Controls, Missions) held in sight. The fold set is worked out from widths measured while each
    // tool was shown, and only what changes is written, so a fold settles in one pass and an idle page writes nothing.
    let foldT = 0, kitMore = null, foldW = -1;
    function foldSoon() { if (!foldT) foldT = frame(() => { foldT = 0; fold(); }); }
    const nameOfBtn = b => (b.getAttribute('aria-label') || '').trim() || (b.textContent || '').trim() || (b.title || '').trim();      // its own words; the title explains them
    const moreBtn = () => Array.from(end.querySelectorAll('button')).find(b => b.getAttribute('aria-haspopup') === 'menu' && /^more\b/i.test(nameOfBtn(b)) && !b.hasAttribute('data-folded') && !b.closest('[hidden], .calm2-moved')) || null;
    // a tool whose word can go and leave its picture: a button or an option with an icon (the word stays for speech and shows on
    // hover); the primary, the Missions button and Controls keep theirs
    const WORDS = '.btn > .btn-label, .seg button > .seg-word';
    // (with "Words beside icons" on, no tool gives up its word)
    const labelsOn = () => document.documentElement.getAttribute('data-labels') === 'on';
    const wordy = () => (labelsOn() ? [] : Array.from(toolbar.querySelectorAll(WORDS)).map(w => w.parentElement).filter(b => b.querySelector(':scope > svg') && b._kitSaid !== 'word' && !b.classList.contains('primary') && !b.classList.contains('ms-tool') && !b.classList.contains('wb-controls') && b.getClientRects().length > 0));
    const wordOf = b => { const w = b.querySelector('.btn-label, .seg-word'); return w ? w.textContent.replace(/\s+/g, ' ').trim() : ''; };
    // the tooltip of a tool without its word: the word, then the page's own tooltip. A word or a tooltip that the page changes
    // meanwhile is taken in (b._kitRetitle, called by setLabel); a tooltip the page gave last is never written over
    function retitle(b) {
      const now = b.getAttribute('title'); if (b._kitWrote !== undefined && now !== b._kitWrote) b._kitTitle = now;
      const t = b._kitTitle || '', w = wordOf(b), to = t && t.toLowerCase().indexOf(w.toLowerCase()) >= 0 ? t : t ? w + ': ' + t : w;
      b._kitWrote = to; if (now !== to) b.setAttribute('title', to);
    }
    function setWord(b, gone) {
      const s = b.querySelector('.btn-label, .seg-word');
      if (b.classList.contains('is-wordless') === gone && (!s || s.classList.contains('sr') === gone)) return;
      b.classList.toggle('is-wordless', gone); if (s) s.classList.toggle('sr', gone);
      if (gone) {
        if (b._kitWrote === undefined) b._kitTitle = b.getAttribute('title');
        retitle(b);
        b._kitRetitle = () => { if (b._kitSaid === 'word') { setWord(b, false); foldSoon(); } else retitle(b); };
        return;
      }
      if (b._kitWrote !== undefined && b.getAttribute('title') === b._kitWrote) { if (b._kitTitle === null) b.removeAttribute('title'); else b.setAttribute('title', b._kitTitle); }
      b._kitWrote = undefined; b._kitRetitle = null;
    }
    const studioSwitch = b => BL.desktop && /-(studio|inset)$/.test(b.id);
    const plainBtn = b => b.tagName === 'BUTTON' && b !== kitMore && !b.getAttribute('aria-haspopup') && !b.classList.contains('primary') && !b.classList.contains('ms-tool') && !b.classList.contains('wb-controls') && (b.getAttribute('aria-pressed') !== 'true' || studioSwitch(b)) && !b.hidden && !b.classList.contains('calm2-moved') && b.getAttribute('role') !== 'radio' && b.getAttribute('role') !== 'tab';
    const skipKid = c => c === end || c.hidden || c.classList.contains('calm2-moved') || c.classList.contains('ui-menu') || c.classList.contains('ui-menu-scrim') || c.classList.contains('vr') || c.classList.contains('sep');
    // in folding order: the end group's plain buttons from the last, then the plain buttons a lab put at the end of the row, from
    // the last back to the first tool that is not one (a lamp, a counter, a switch or a choice stops it)
    function foldOrder() {
      if (document.documentElement.dataset.desktop === 'studio' && toolbar.closest('.desktop-workbench')) {
        return Array.from(end.children).filter(b => plainBtn(b) || (b.classList.contains('ms-tool') && !b.hidden)).reverse().concat(Array.from(toolbar.children).filter(plainBtn).reverse());
      }
      const out = Array.from(end.children).filter(plainBtn).reverse();
      const kids = Array.from(toolbar.children);
      for (let i = kids.length - 1; i >= 0; i--) {
        const c = kids[i];
        if (skipKid(c)) continue;
        if (!plainBtn(c)) break;
        out.push(c);
      }
      return out;
    }
    // the tick boxes and switches of the row (ui.toggle), and how far its last tool or option reaches under the end group (px): the
    // read-outs of the row do not count, since a line of text cut at the end is no reason to put a control away
    // a choice of a few words (ui.seg) that stands in the row by itself folds as a tick box does; the switch of pictures has its own list
    const isChoice = c => (c.classList.contains('ui-seg') || c.classList.contains('ui-segf')) && c.parentNode === toolbar && !c.classList.contains('wb-pane-switch') && !c.querySelector('[role="tab"]');
    const ticks = () => Array.from(toolbar.querySelectorAll('.ui-togglef, .ui-seg, .ui-segf')).filter(t => (t.classList.contains('ui-togglef') || isChoice(t)) && !t.closest('.ui-menu, .calm2-moved') && !(t.parentElement && t.parentElement.closest('[hidden]')) && !t.hidden);
    // the options of a folded choice, each a line of the menu under the choice's own name
    const choiceItems = c => {
      const g = c.classList.contains('ui-seg') ? c : c.querySelector('.ui-seg'); if (!g) return [];
      const lb = g.getAttribute('aria-labelledby'), le = lb && document.getElementById(lb), nm = String((le && le.textContent) || g.getAttribute('aria-label') || '').trim();
      return Array.from(g.querySelectorAll('button')).map(x => ({ id: x.id ? x.id + '-folded' : null, label: (nm ? nm + ': ' : '') + nameOfBtn(x), check: x.getAttribute('aria-checked') === 'true' || x.getAttribute('aria-pressed') === 'true', disabled: x.disabled || undefined, onSelect: () => x.click() }));
    };
    function cutBy() {
      const B = toolbar.getBoundingClientRect(), E = end.getClientRects().length ? end.getBoundingClientRect().left : B.right;
      let far = -Infinity;
      for (const e of Array.from(toolbar.querySelectorAll('button, a[href], select, input'))) if (!end.contains(e) && !e.closest('.ui-menu') && e !== primary() && e.getClientRects().length) { const r = (e.closest('.ui-toggle') || e).getBoundingClientRect(); far = Math.max(far, r.right + toolbar.scrollLeft); }
      return far - Math.min(E, B.right);
    }
    const setFold = (b, on) => { if (on === b.hasAttribute('data-folded')) return; if (on) b.setAttribute('data-folded', 'more'); else b.removeAttribute('data-folded'); };
    const setClass = (el, cls, on) => { if (el && el.classList.contains(cls) !== on) el.classList.toggle(cls, on); };
    const widthOf = el => { try { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0); } catch (e) { return 0; } };
    // the room left in a row that fits: the client width less what its shown tools need (a spacer at its least, the end group
    // without its automatic margin)
    function slack() {
      let cs; try { cs = getComputedStyle(toolbar); } catch (e) { return 0; }
      const gap = parseFloat(cs.columnGap) || 0;
      let used = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0), n = 0;
      for (const c of Array.from(toolbar.children)) {
        if (!c.getClientRects().length) continue;
        let ccs; try { ccs = getComputedStyle(c); } catch (e) { continue; }
        if (ccs.position === 'absolute' || ccs.position === 'fixed') continue;
        n++;
        if (c === end) { used += c.getBoundingClientRect().width + (parseFloat(ccs.marginRight) || 0); continue; }
        // a spacer counts at its least; one that holds tools (a tab row in a growing box) needs what they take
        if (c.classList.contains('sep') || c.classList.contains('grow')) {
          const kids = Array.from(c.children).filter(k => k.getClientRects().length).map(k => k.getBoundingClientRect());
          used += Math.max(parseFloat(ccs.minWidth) || 0, kids.length ? Math.max.apply(null, kids.map(r => r.right)) - Math.min.apply(null, kids.map(r => r.left)) : 0); continue;
        }
        used += widthOf(c);
      }
      used += gap * Math.max(0, n - 1);
      return toolbar.clientWidth - used;
    }
    function ensureMore() {
      const existing = moreBtn();
      if (existing) {
        if (document.documentElement.dataset.desktop === 'studio' && toolbar.closest('.desktop-workbench') && !existing.querySelector('.btn-label') && existing.setLabel) { existing.setLabel('Tools'); existing.classList.remove('icon-only'); }
        return;
      }
      if (!kitMore) { kitMore = ui.button({ id: id + '-tb-more', icon: 'more', label: document.documentElement.dataset.desktop === 'studio' && toolbar.closest('.desktop-workbench') ? 'Tools' : undefined, kind: 'quiet', size: 'small', title: 'More', ariaLabel: 'More tools' }); ui.menu(kitMore, { id: id + '-tb-more-menu', label: 'More tools', items: () => [] }); }
      if (document.documentElement.dataset.desktop === 'studio' && toolbar.closest('.desktop-workbench')) kitMore.setAttribute('aria-label', 'More tools');
      if (kitMore.parentNode !== end) end.appendChild(kitMore);
    }
    // a tool or a tick box that has the focus is not put away under the trainee's hands: the row scrolls for that moment and folds
    // again as soon as the focus has left the tool
    let foldLater = false;
    const waitForFocus = () => { if (foldLater) return; foldLater = true; toolbar.addEventListener('focusout', () => { foldLater = false; foldSoon(); }, { once: true }); };
    // the switch of pictures and the list that stands for it; the focus goes with the one that shows
    const picSwitch = () => { const s = toolbar.querySelector('.wb-pane-switch'); return s && s._pick && !s.hidden && s._pick.parentNode === toolbar ? s : null; };
    function listPics(s, on) {
      const p = s._pick, a = document.activeElement, held = on ? s.contains(a) : p.contains(a);
      if (on) { s._kitW = widthOf(s); const names = Array.from(s.querySelectorAll('button')).map(b => [b.getAttribute('data-v'), b.textContent.trim()]), was = Array.from(p.input.options).map(x => [x.value, x.textContent]); if (JSON.stringify(names) !== JSON.stringify(was)) p.setItems(names); p.value = String(s.value); }
      p.hidden = !on; s.classList.toggle('is-listed', on);      // the one that is not shown is no stop of the toolbar
      if (held) { const to = on ? p.input : s.querySelector('[aria-checked="true"]'); if (to) { try { to.focus({ preventScroll: true }); } catch (e) { /* the browser puts it on the page */ } } }
    }
    function fold() {
      if (!toolbar.isConnected || typeof window.ResizeObserver !== 'function') return;
      foldW = toolbar.clientWidth;
      const at = toolbar.contains(document.activeElement) ? document.activeElement : null, atMore = !!at && at === kitMore;
      let returned = null, chosen = null;      // the last tool that came back into the row; the switch just turned on in More
      if (labelsOn()) for (const b of Array.from(toolbar.querySelectorAll('.is-wordless'))) setWord(b, false);
      const order = foldOrder();
      const tk = ticks();
      // Studio reserves the stage bar for its primary action, picture choice and
      // first secondary action. Existing More items invoke the original controls.
      const studio = document.documentElement.dataset.desktop === 'studio' && toolbar.closest('.desktop-workbench');
      const keep = studio ? Array.from(toolbar.children).find(b => plainBtn(b) && !studioSwitch(b) && b.querySelector('.btn-label')) : null;
      const quiet = studio ? new Set(order.filter(b => b !== keep).concat(tk)) : new Set();
      for (const b of Array.from(toolbar.querySelectorAll('[data-folded]'))) if (order.indexOf(b) < 0 && tk.indexOf(b) < 0) { setFold(b, false); if (b.getClientRects().length) chosen = b; }     // no longer a plain tool
      for (const b of order) if (!b.hasAttribute('data-folded') && b.getClientRects().length) b._kitW = widthOf(b);
      for (const b of quiet) { if (at && (b === at || b.contains(at))) { waitForFocus(); continue; } setFold(b, true); ensureMore(); }
      const gap = (() => { try { return parseFloat(getComputedStyle(toolbar).columnGap) || 0; } catch (e) { return 0; } })();
      const lab = toolbar.querySelector('.wb-toolbar-label');
      const ms = Array.from(end.querySelectorAll('.ms-tool')).find(b => b.getClientRects().length) || null;
      const over = () => toolbar.scrollWidth - toolbar.clientWidth > 1;
      // (1) the label: it goes once it no longer shows whole; its whole width is kept for its return
      if (lab && !lab.classList.contains('is-squeezed') && lab.getClientRects().length) {
        lab._kitW = lab.scrollWidth;
        if (lab.scrollWidth - lab.clientWidth > 1) setClass(lab, 'is-squeezed', true);
      }
      if (over()) {
        // (2) fold, the last first, then (3) the Missions word
        for (const b of order) { if (!over()) break; if (b.hasAttribute('data-folded') || !b.getClientRects().length) continue; if (b === at) { waitForFocus(); continue; } setFold(b, true); ensureMore(); }
        const all = wordy();
        if (ms && over() && !ms.classList.contains('is-squeezed')) { const w0 = ms.getBoundingClientRect().width; setClass(ms, 'is-squeezed', true); ms._kitGain = Math.max(0, w0 - ms.getBoundingClientRect().width); }
        // (4) the words of the tools whose icon carries them, from the last: a picture less is worse than a word less
        for (let i = all.length - 1; i >= 0 && over(); i--) { const b = all[i]; if (b.classList.contains('is-wordless') || !b.getClientRects().length) continue; const w0 = widthOf(b); setWord(b, true); b._kitWord = Math.max(0, w0 - widthOf(b)); }
        const pics = picSwitch(); if (pics && over() && pics.getClientRects().length) listPics(pics, true);
        // (5) the ticks: measured with the end group where it sticks in a row that scrolls; they come back as soon as nothing is cut by it
        if (tk.length) {
          setClass(toolbar, 'is-scroll', over());
          for (let i = tk.length - 1; i >= 0 && over() && cutBy() > 0.5; i--) { const t = tk[i]; if (t.hasAttribute('data-folded') || !t.getClientRects().length) continue; if (at && t.contains(at)) { waitForFocus(); continue; } t._kitW = widthOf(t); setFold(t, true); ensureMore(); }
          for (const t of tk) if (t.hasAttribute('data-folded')) { if (over() && cutBy() + (t._kitW || 140) + gap > 0.5) break; if (over()) { setFold(t, false); returned = t; } }
        }
      } else {
        // room again: the ticks back first, then the tools' words, in their order, then the Missions word, then the folded tools in the
        // reverse order, then the label; each only when the room left holds it, so a row never folds and unfolds by turns
        let s = slack();
        const pics = picSwitch(); if (pics && pics.classList.contains('is-listed') && s + widthOf(pics._pick) - (pics._kitW || 1e4) >= 1) { listPics(pics, false); s = slack(); }
        for (const t of tk) if (t.hasAttribute('data-folded')) {
          if (quiet.has(t)) continue;
          const last = toolbar.querySelectorAll('[data-folded]').length === 1 && kitMore && kitMore.parentNode === end ? widthOf(kitMore) + gap : 0;
          if (s + last - (t._kitW || 140) - gap < 1) { s = -1; break; }
          setFold(t, false); returned = t; if (last) kitMore.remove(); s = slack();
        }
        for (const b of Array.from(toolbar.querySelectorAll('.is-wordless'))) { if (s - (b._kitWord || 60) < 1) { s = -1; break; } setWord(b, false); s = slack(); }
        if (ms && ms.classList.contains('is-squeezed') && s - (ms._kitGain || 72) >= 1) { setClass(ms, 'is-squeezed', false); s = slack(); }
        if (!(ms && ms.classList.contains('is-squeezed')) && !toolbar.querySelector('.is-wordless') && !tk.some(t => t.hasAttribute('data-folded'))) {
          const folded = order.filter(b => b.hasAttribute('data-folded')).reverse();
          folded.forEach((b, i) => {
            if (quiet.has(b)) return;
            if (s === null) return;
            const back = i === folded.length - 1 && kitMore && kitMore.parentNode === end ? widthOf(kitMore) + gap : 0;
            const need = (b._kitW || 36) + gap - back;
            if (s - need < 1) { s = null; return; }
            setFold(b, false); returned = b; s -= need;
          });
          if (s !== null && lab && lab.classList.contains('is-squeezed') && !toolbar.querySelector('[data-folded]') && s - (lab._kitW || 40) - gap >= 1 && (lab._kitW || 40) <= 0.4 * toolbar.clientWidth) setClass(lab, 'is-squeezed', false);
        }
      }
      if (kitMore && !toolbar.querySelector('[data-folded]') && kitMore.parentNode) kitMore.remove();
      // More goes when nothing is left in it: the focus it held goes to the switch turned on in it, else to the tool that came back out of it last
      if (atMore && !kitMore.isConnected) { const back = chosen || returned, to = back ? back.input || back : primary() || stopsOf()[0]; if (to) { try { to.focus({ preventScroll: true }); } catch (e) { /* the browser puts it on the page */ } } }
      const host = moreBtn() || kitMore;
      if (host) host.foldItems = () => Array.from(toolbar.querySelectorAll('[data-folded]')).flatMap(b => isChoice(b) ? choiceItems(b) : b.classList.contains('ui-togglef') ? { id: b.input.id + '-folded', label: textOf(b.querySelector('.ui-toggle-text')), check: b.input.checked, onSelect: () => b.input.click() } : ({ id: b.id ? b.id + '-folded' : null, label: nameOfBtn(b).replace(/\s*\(.*\)\s*$/, ''), check: b.hasAttribute('aria-pressed') ? b.getAttribute('aria-pressed') === 'true' : undefined, onSelect: () => b.click() }));
      edgesOf();
      // a row that scrolls and opens with its primary beyond the end group (tabs or switches before it) is scrolled once so the
      // primary stands at its left edge: what goes out of sight on the left is behind the faded edge, never under the primary
      const p = primary();
      if (!primaryShown && p && p.parentNode === toolbar && toolbar.classList.contains('is-scroll') && p.getClientRects().length) {
        primaryShown = true;
        const room = toolbar.clientWidth - (end.parentNode === toolbar ? end.getBoundingClientRect().width : 0);
        if (p.offsetLeft + p.offsetWidth > toolbar.scrollLeft + room) { toolbar.scrollLeft = Math.max(0, p.offsetLeft - (parseFloat(getComputedStyle(toolbar).paddingLeft) || 0)); edgesOf(); }
      }
      roveSync();
      watchKids();
    }
    // a tool that changes its own width after the fold (its font has loaded, a count has grown, the frame has settled) makes the
    // row fold again; the widths a fold leaves are kept, so a fold never answers itself. A read-out is no tool: its text changes
    // with the pointer, and the words of the tools must not come and go with it
    let kidRO = null, kidSig = '', kidN = new Set();
    const kidTools = () => Array.from(toolbar.children).filter(c => c === end || c.matches('button, a[href], select, input') || !!c.querySelector('button, a[href], select, input'));
    const sigOf = () => kidTools().map(c => Math.round(c.getBoundingClientRect().width)).join();
    function watchKids() {
      kidSig = sigOf();
      if (typeof window.ResizeObserver !== 'function') return;
      for (const c of kidTools()) if (!kidN.has(c)) { kidN.add(c); if (kidRO) kidRO.observe(c); else kidRO = ui.onSize(c, () => { if (toolbar.isConnected && sigOf() !== kidSig) foldSoon(); }); }
      if (!kidRO) return;
      for (const c of Array.from(kidN)) if (c.parentNode !== toolbar) { kidN.delete(c); kidRO.unobserve(c); }
    }
    let primaryShown = false;
    // a row that still scrolls holds its primary and its end group in sight: the end group sticks at the right edge, and the
    // primary at the left; their widths (--tb-pri-w, --tb-end-w) are the row's scroll padding, so a tool the arrow keys reach is
    // scrolled clear of both
    function edgesOf() {
      const max = toolbar.scrollWidth - toolbar.clientWidth;
      setClass(toolbar, 'is-cut', max > 1 && toolbar.scrollLeft < max - 1);
      const cutStart = toolbar.classList.contains('is-cut-start');
      setClass(toolbar, 'is-cut-start', max > 1 && toolbar.scrollLeft > 1);
      // the sticky primary takes a little more room once the row has scrolled: the focused tool is brought clear of the edges again
      if (cutStart !== toolbar.classList.contains('is-cut-start') && toolbar.contains(document.activeElement)) { const a = document.activeElement; frame(() => { try { if (document.activeElement === a) a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ } }); }
      setClass(toolbar, 'is-scroll', max > 1);
      const ew = max > 1 && end.parentNode === toolbar && end.getClientRects().length ? Math.round(end.getBoundingClientRect().width) + 'px' : '';
      if (toolbar.style.getPropertyValue('--tb-end-w') !== ew) { if (ew) toolbar.style.setProperty('--tb-end-w', ew); else toolbar.style.removeProperty('--tb-end-w'); }
      const p = max > 1 ? primary() : null, pw = p && p.parentNode === toolbar && p.getClientRects().length ? Math.round(p.getBoundingClientRect().width + 8) + 'px' : '';
      if (toolbar.style.getPropertyValue('--tb-pri-w') !== pw) { if (pw) toolbar.style.setProperty('--tb-pri-w', pw); else toolbar.style.removeProperty('--tb-pri-w'); }
    }
    toolbar.addEventListener('scroll', edgesOf, { passive: true });
    // the observer folds again only when the row's width has changed since the last fold (a fold changes what is inside the
    // row, never its width)
    ui.onSize(toolbar, () => { if (Math.abs(toolbar.clientWidth - foldW) >= 1) foldSoon(); });      // without it: measured on a change of the tools
    try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(foldSoon); } catch (e) { /* ignore */ }
    WORDROWS.add(foldSoon);
    const offRow = ui.onLeave(() => WORDROWS.delete(foldSoon));
    return { fold: fold, foldSoon: foldSoon, roveSync: roveSync, off() { if (kidRO) kidRO.disconnect(); WORDROWS.delete(foldSoon); offRow(); } };
  }
  // "Words beside icons" turned on or off (html data-labels, Display and access): every row works out again which words it can show
  const WORDROWS = new Set();
  try { if (window.MutationObserver) new MutationObserver(() => { for (const f of Array.from(WORDROWS)) f(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-labels'] }); } catch (e) { /* worked out at the next change of the row */ }
  // foldBar(el, { id }) -> { el, fold(), off() }: the same for any element with role="toolbar" (the bar of a 3D view, a room, a panel):
  // one call, once the bar is made. It adds an end group (.wb-toolbar-end, empty until a tool folds) when the bar has none, folds
  // again when the bar or one of its tools changes, and lets go with its page. A second call gives the first one's handle back.
  const BARS = new WeakMap();
  ui.foldBar = function (el, o) {
    if (!el || el.nodeType !== 1) return null;
    if (BARS.has(el)) return BARS.get(el);
    o = o || {};
    if (!el.getAttribute('role')) el.setAttribute('role', 'toolbar');
    el.setAttribute('data-bar', 'fold');
    let end = Array.from(el.children).find(c => c.classList.contains('wb-toolbar-end')) || null;
    if (!end) { end = h('div', { class: 'wb-toolbar-end' }); el.appendChild(end); }
    const B = barKit(el, { end: end, id: o.id || el.id || uid('bar'), primary: () => el.querySelector('.btn.primary') });
    let t = 0, mo = null;
    const soon = () => { if (t) return; t = frame(() => { t = 0; if (end.parentNode !== el || el.lastElementChild !== end) el.appendChild(end); B.fold(); }); };
    try { if (window.MutationObserver) { mo = new MutationObserver(m => { if (m.some(x => (x.type === 'attributes' ? x.target !== el : Array.from(x.addedNodes).concat(Array.from(x.removedNodes)).some(n => n.nodeType === 1)))) soon(); }); mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'aria-pressed'] }); } } catch (e) { /* fold() by hand */ }
    const H = { el: el, fold: B.fold, off() { if (mo) mo.disconnect(); B.off(); BARS.delete(el); } };
    BARS.set(el, H); ui.onLeave(H.off);
    soon();
    return H;
  };
  // the topic row: real tabs in the head's last line; wider than its box it scrolls and fades at the edge with more beyond
  function topicEdges(box) {
    const sc = box.querySelector('.tabs, [role="tablist"], .ui-tabs') || box.firstElementChild; if (!sc) return;
    const paint = () => { const max = sc.scrollWidth - sc.clientWidth; box.classList.toggle('is-cut', max > 1 && sc.scrollLeft < max - 1); box.classList.toggle('is-cut-start', max > 1 && sc.scrollLeft > 1); };
    if (!sc._kitEdges) { sc._kitEdges = true; sc.addEventListener('scroll', paint, { passive: true }); sizeWatch(sc, paint); }
    // chevrons for a pointer at a cut edge (the arrow keys already move along the tabs): not Tab stops, not read out. The box is
    // emptied when a row is taken away, so they are made again for a row that comes back
    const by = d => { try { sc.scrollBy({ left: d * Math.max(120, sc.clientWidth * 0.7), behavior: reduced() ? 'auto' : 'smooth' }); } catch (e) { sc.scrollLeft += d * 160; } };
    for (const [cls, d] of [['tabs-back', -1], ['tabs-more', 1]]) {
      if (box.querySelector('.' + cls)) continue;
      const b = h('button', { type: 'button', class: 'btn quiet small icon-only ' + cls, tabindex: '-1', 'aria-hidden': 'true' }, ui.icon('chevron-down', { size: 16 }));
      b.addEventListener('click', () => by(d)); box.appendChild(b);
    }
    frame(() => { const sel = sc.querySelector('[aria-selected="true"], [aria-pressed="true"]'); if (sel && sc.scrollWidth > sc.clientWidth) { try { sc.scrollLeft = Math.max(0, sel.offsetLeft - (sc.clientWidth - sel.offsetWidth) / 2); } catch (e) { /* ignore */ } } paint(); });
  }
  // wb.panes([{ id, title, short, el, min, onShow(first), caption, destroy }], { layouts: ['single', 'two', 'four'], layout }): the stage
  // body as a grid of panes inside --stage-h. While each pane has its min (400 px by default) they sit side by side (two-up, or
  // 2 x 2 for four); otherwise one shows and a switch of pane names (short, else title) joins the toolbar,
  // or a list named "Picture" where the names do not fit its row. With more than two panes a layout control
  // offers single, two-up and four-up, stored by section (store key panes). A pane given again in a new list is kept as it is (it is
  // measured and shown afresh); one that is no longer in the list is destroyed. wb.panes(null) takes them all away.
  function panes(W, I, id, sec, list, po) {
    po = po || {};
    const body = W.stage, P = I.panes, kept = new Set((list || []).map(p => p && p.el).filter(Boolean));
    if (P) { P.off(); for (const p of P.list) { if (kept.has(p.el)) { if (p.el.classList && p.el.classList.contains('wb-pane')) { p.el.hidden = false; p.el.style.removeProperty('--stage-h'); } } else if (typeof p.destroy === 'function') { try { p.destroy(); } catch (e) { console.error(e); } } } BL.clear(body); body.classList.remove('has-panes'); body.removeAttribute('data-layout'); if (P.sw && P.sw.parentNode) P.sw.remove(); if (P.pick && P.pick.parentNode) P.pick.remove(); if (P.lay && P.lay.parentNode) P.lay.remove(); I.panes = null; }
    if (!list || !list.length) return null;
    const S = { list: list.map(p => Object.assign({ min: 400 }, p)), shown: 0, seen: new Set(), on: new Set(), layout: null };
    const els = S.list.map((p, i) => {
      const pid = p.id || 'p' + (i + 1);
      if (p.el && p.el.classList && p.el.classList.contains('wb-pane')) return p.el;      // a pane made whole (ui.imagePane)
      const title = h('div', { class: 'wb-pane-title' }, h('h3', { class: 'eyebrow wb-pane-name', id: id + '-pane-' + pid + '-title', text: p.title || '' }));
      const box = h('div', { class: 'wb-pane-box' }, p.el || null);
      const cap = p.caption ? h('p', { class: 'wb-pane-caption cap', id: id + '-pane-' + pid + '-caption' }, p.caption) : null;
      return h('section', { class: 'wb-pane', id: id + '-pane-' + pid, 'aria-labelledby': id + '-pane-' + pid + '-title' }, title, box, cap);
    });
    body.classList.add('has-panes');
    for (const e of els) body.appendChild(e);
    const stored = (storeGet('panes', {}) || {})[sec];
    const layouts = po.layouts || (S.list.length > 2 ? ['single', 'two', 'four'] : S.list.length === 2 ? ['single', 'two'] : ['single']);
    // Start a desktop scene with one clear picture. The existing Layout menu
    // and every explicit saved choice still take priority over this default.
    const studioSingle = document.documentElement.dataset.desktop === 'studio' && S.list.length > 2 &&
      layouts.includes('single') && S.list.some(p => p.el?.querySelector?.('.ct-gl, .gl-view, .tps3d-stage') ||
        p.el?.classList?.contains('ct-gl') || (sec === 'tps' && p.id === '3d') || (sec === 'mrphys' && p.id === 'view'));
    S.layout = stored && layouts.indexOf(stored) >= 0 ? stored : studioSingle ? 'single' : po.layout && layouts.indexOf(po.layout) >= 0 ? po.layout : layouts[layouts.length - 1];
    // the switch of pane titles (shown when not every pane fits), and the layout control (more than two panes)
    const sw = ui.seg({ id: id + '-pane-switch', ariaLabel: 'Picture shown', size: 'small', items: S.list.map((p, i) => ({ value: String(i), label: p.short || p.title || 'Pane ' + (i + 1), title: p.short && p.title ? p.title : null })), value: '0', onChange: v => { S.shown = +v; apply(true); } });
    sw.classList.add('wb-pane-switch'); sw.hidden = true;
    // a pane that changes its name (ui.imagePane's setTitle) changes it on the switch too, the only name in sight on a phone
    const named = list.filter(p => p && typeof p.setTitle === 'function');
    for (const p of named) p.onTitle = t => { const i = list.indexOf(p), b = sw.button(String(i)); S.list[i].title = t; if (b) b.textContent = t; };
    // where the names do not fit the toolbar's row, a list named "Picture" stands in their place (barKit turns .is-listed on and off)
    const pick = ui.select({ id: id + '-panes-pick', ariaLabel: 'Picture', items: S.list.map((p, i) => [String(i), p.short || p.title || 'Pane ' + (i + 1)]), value: '0', onChange: v => { S.shown = +v; sw.value = v; apply(true); } });
    pick.classList.add('wb-pane-pick'); pick.hidden = true;
    sw._pick = pick;
    let lay = null;
    if (S.list.length > 2) { lay = ui.seg({ id: id + '-pane-layout', ariaLabel: 'Layout of the pictures', size: 'small', items: layouts.map(l => ({ value: l, label: l === 'single' ? 'One' : l === 'two' ? 'Two' : 'Four' })), value: S.layout, onChange: v => { S.layout = v; const all = storeGet('panes', {}) || {}; all[sec] = v; storeSet('panes', all); apply(true); } }); lay.classList.add('wb-pane-layout'); }
    const layoutSeg = lay;
    const tb = W.toolbar, endEl = tb.querySelector('.wb-toolbar-end');
    tb.insertBefore(sw, endEl); tb.insertBefore(pick, endEl); if (lay) tb.insertBefore(lay, endEl);
    // the layout is worked out again only when what it rests on has changed (the body's width, the stage budget, the layout
    // or the pane shown); a pane's own --stage-h is written only when its box has another height, and only then does the page
    // hear bl:stagebudget; onShow(first) is called when a pane comes into view, not at every measure. So panes never feed
    // their own events.
    let lastKey = '', measureT = 0;
    const budgetPx = () => { try { const v = parseFloat(getComputedStyle(body).height); return isFinite(v) ? Math.round(v) : 0; } catch (e) { return 0; } };
    function apply(force) {
      const w = body.clientWidth || 0, n = S.list.length, m = Math.max(...S.list.map(p => p.min || 400));
      let cols = 1, show = [S.shown];
      if (layoutSeg && w && layoutSeg.hidden !== (w < 2 * m)) layoutSeg.hidden = w < 2 * m;      // room for one only: no layout to choose
      const want = S.layout === 'single' ? 1 : S.layout === 'two' ? Math.min(2, n) : Math.min(4, n);
      if (w && want >= 3 && w >= 2 * m) { cols = 2; show = [0, 1, 2, 3].slice(0, n); }
      else if (w && want >= 2 && w >= 2 * m) { cols = 2; const a = n === 2 ? 0 : Math.min(S.shown, n - 2); show = [a, a + 1]; }
      const key = [w, budgetPx(), cols, show.join(','), ...els.map(e => e.querySelector('.wb-pane-box').getBoundingClientRect().height)].join('|');
      if (key === lastKey && force !== true) return;
      lastKey = key;
      const many = show.length, lay = many >= 3 ? 'four' : many === 2 ? 'two' : 'single';
      if (body.getAttribute('data-layout') !== lay) body.setAttribute('data-layout', lay);
      els.forEach((e, i) => { const hide = show.indexOf(i) < 0; if (e.hidden !== hide) e.hidden = hide; });
      if (sw.hidden !== (many >= n)) { sw.hidden = many >= n; pick.hidden = sw.hidden || !sw.classList.contains('is-listed'); }
      if (pick.value !== String(S.shown)) pick.value = String(S.shown);
      const rows = many >= 3 ? '2' : '1';
      if (body.style.getPropertyValue('--pane-cols') !== String(cols)) body.style.setProperty('--pane-cols', String(cols));
      if (body.style.getPropertyValue('--pane-rows') !== rows) body.style.setProperty('--pane-rows', rows);
      if (!measureT) measureT = frame(() => {
        measureT = 0;
        let moved = false;
        els.forEach((e, i) => {
          if (e.hidden) { S.on.delete(i); return; }
          // never more than the stage's own budget: one pane on a phone is as tall as its content, and would feed itself
          const bx = e.querySelector('.wb-pane-box'), hgt = Math.max(160, Math.round(Math.min(ui.stage.cap(body), bx.getBoundingClientRect().height))) + 'px';
          if (e.style.getPropertyValue('--stage-h') !== hgt) { e.style.setProperty('--stage-h', hgt); moved = true; }
          if (!S.on.has(i)) {
            S.on.add(i);
            const first = !S.seen.has(i); S.seen.add(i);
            const p = S.list[i]; if (typeof p.onShow === 'function') { try { p.onShow(first); } catch (er) { console.error(er); } }
          }
        });
        if (moved) ui.stageBudget();
      });
    }
    // only while this list is the current one and its panes stand in this stage: they may be in the stage of a workbench built since
    const mine = () => I.panes === S && body.isConnected && els.every(e => e.parentNode === body), onBudget = () => frame(() => { if (mine()) apply(); });
    const ro = sizeWatch(body, onBudget);
    if (ro) for (const e of els) ro.observe(e.querySelector('.wb-pane-box'));
    document.addEventListener('bl:stagebudget', onBudget);
    S.off = () => { offLeave(); for (const p of named) p.onTitle = null; if (ro) ro.disconnect(); if (measureT) { try { cancelAnimationFrame(measureT); } catch (e) { /* gone */ } measureT = 0; } document.removeEventListener('bl:stagebudget', onBudget); };
    const offLeave = ui.onLeave(() => S.off());
    S.sw = sw; S.pick = pick; S.lay = lay; S.els = els; S.apply = apply;
    I.panes = S;
    apply();
    return { el: body, panes: els, show: i => { S.shown = clamp(+i || 0, 0, S.list.length - 1); sw.value = String(S.shown); apply(true); }, layout: () => S.layout, apply: () => apply(true) };
  }

  // the frame loop of the kit: ui.loop(fn, { host, busy: () => bool }) calls fn(ts, { draw, still, fresh })
  // and gives { wake(force), off(), id(), quiet(), running }.
  //   Quiet means host is out of view, the page is hidden, motion is paused or reduced, or host is covered (an open dialog
  //   that does not hold it).
  //   Not busy (decoration): while quiet it makes one call with draw: true (still: true, the one still frame) and rests, asking
  //   for no frames, until the cause ends (back in view, the page shown, motion on, the dialog closed: each wakes it) or wake()
  //   is called; a wake while still quiet gives one more still call.
  //   Busy (a run the trainee asked for is a computation): it calls every frame, with draw: false while quiet, and makes one
  //   call with draw: true when the run ends or the host is seen again; it rests while the page is hidden.
  //   wake(true) makes the next call draw even while quiet (a person's own action); fresh is true when the picture may be out of
  //   date (frames were skipped, or this is the still frame). id() is the frame asked for (0 while resting); quiet() says
  //   whether it would rest now. The loop ends by itself once its host has left the page.
  // ui.inView(el, cb) -> off: cb(true | false) when el comes into or leaves the window (one IntersectionObserver for all).
  const VIEWS = { io: null, subs: new Map() };
  ui.inView = function (el, cb) {
    if (!el || typeof cb !== 'function') return () => {};
    if (!VIEWS.io && typeof window.IntersectionObserver === 'function') {
      VIEWS.io = new IntersectionObserver(list => { for (const en of list) { const s = VIEWS.subs.get(en.target); if (s) { s.v = en.isIntersecting; for (const f of Array.from(s.fns)) { try { f(s.v); } catch (e) { console.error(e); } } } } });
    }
    let s = VIEWS.subs.get(el);
    if (!s) { s = { v: true, fns: new Set() }; VIEWS.subs.set(el, s); if (VIEWS.io) VIEWS.io.observe(el); }
    s.fns.add(cb);
    return () => { s.fns.delete(cb); if (!s.fns.size) { VIEWS.subs.delete(el); if (VIEWS.io) VIEWS.io.unobserve(el); } };
  };
  ui.inView.now = el => { const s = VIEWS.subs.get(el); return s ? s.v : true; };
  // every loop wakes when the page is shown again and when a dialog closes (ui.modal tells them directly: its dialog has left
  // the page before its close event fires, so that event never reaches the document); a change of window size draws once
  const LOOPS = new Set();
  const loopsWake = force => { for (const L of Array.from(LOOPS)) L.wake(force); };

  try {
    document.addEventListener('visibilitychange', () => loopsWake());
    document.addEventListener('close', () => loopsWake(), true);
    window.addEventListener('resize', () => loopsWake(true));
  } catch (e) { /* loops then wake on wake() */ }
  ui.loop = function (fn, o) {
    o = o || {};
    const host = o.host || null;
    const isBusy = () => { try { return !!(o.busy && o.busy()); } catch (e) { return false; } };
    let on = true, rid = 0, seen = true, inFn = false, again = false, skipped = false, force = false, wasConnected = false;
    const covered = () => { if (!host) return false; const d = openDialog(); return !!(d && !(d.contains && d.contains(host))); };
    const quiet = () => !seen || !!document.hidden || ui.motionPaused() || covered();
    function tick(ts) {
      rid = 0; if (!on) return;
      if (host) { if (host.isConnected) wasConnected = true; else if (wasConnected) { L.off(); return; } }
      const run = isBusy();
      if (run && document.hidden) return;              // a run rests while the page is hidden; visibilitychange wakes it
      const q = quiet(), still = !run && q, draw = still || !q || force, fresh = draw && (skipped || still);
      force = false; skipped = !draw;
      inFn = true; again = false;
      try { fn(ts, { draw: draw, still: still, fresh: fresh }); } catch (e) { console.error(e); }
      inFn = false;
      if (!on) return;
      if (run || !q || again) rid = frame(tick);
    }
    const L = {
      wake(f) { if (!on) return; if (f) force = true; if (inFn) { again = true; return; } if (!rid) rid = frame(tick); },
      off() { on = false; if (rid) { try { cancelAnimationFrame(rid); } catch (e) { /* gone */ } } rid = 0; offMotion(); offView(); offLeave(); LOOPS.delete(L); },
      id: () => rid,
      quiet: quiet,
      get running() { return !!rid; },
    };
    const offMotion = ui.onMotion(() => L.wake());
    const offView = host ? ui.inView(host, v => { const was = seen; seen = v; if (v && !was) L.wake(true); }) : () => {};
    const offLeave = host ? ui.onLeave(() => { if (!host.isConnected) L.off(); }) : () => {};      // a loop at rest has no frame in which to see that its host has gone
    LOOPS.add(L);
    ui.animates();
    L.wake();
    return L;
  };
  ui.loop.wakeAll = loopsWake;      // wake every loop now (ui.modal calls it when it closes)

  // reading({ id, eyebrow, title, lead, toc: true, spine: { items, label }, progress: { value, max, text }, meta }) for lessons:
  // returns { root, head, body, spine, aside, progress, setSpine, setProgress, setMeta } and,
  // for older callers, side (= aside), buildContents and contents (the Contents button).
  // The head holds the eyebrow (a consumer may insert its own first in .rd-head), the h1 and then, once buildContents() has
  // run, a "Contents" menu button built from the h3 headings of the body (a popover; a sheet on a phone), at every width.
  // spine (the outline beside the text) and progress (the reading line) start empty and hidden, for the reading frame to fill.
  // `side` is the right-hand column (from 1100 px) for asides such as "Key point" and a tutorial's steps; it is empty and
  // out of sight until something is put in it.
  ui.reading = function (o) {
    o = o || {};
    const id = o.id || uid('read');
    const body = h('article', { class: 'rd-body prose', id: id + '-body' }), side = h('aside', { class: 'rd-side', 'aria-label': 'Beside the text', id: id + '-toc' });
    const cbtn = h('button', { type: 'button', class: 'btn quiet small rd-contents', id: id + '-contents', hidden: true }, ui.icon('menu', { size: 16 }), h('span', { class: 'btn-label', text: 'Contents' }), ui.icon('chevron-down', { size: 14 }));
    let heads = [];
    const go = x => { try { x.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); } catch (e) { /* ignore */ } try { if (!x.hasAttribute('tabindex')) x.setAttribute('tabindex', '-1'); x.focus({ preventScroll: true }); } catch (e) { /* the page has scrolled anyway */ } };
    ui.menu(cbtn, { id: id + '-contents-menu', label: 'Contents', title: 'On this page', items: () => heads.map(x => ({ label: x.textContent, onSelect: () => go(x) })) });
    const head = h('header', { class: 'rd-head' }, o.eyebrow ? h('div', { class: 'wb-eyebrow', text: o.eyebrow }) : null, h('h1', { class: 'rd-title', text: o.title || '' }), cbtn, o.lead ? h('p', { class: 'rd-lead', text: o.lead }) : null);
    const spine = h('nav', { class: 'rd-spine', id: id + '-spine', 'aria-label': 'Contents', hidden: true });
    const progress = h('div', { class: 'rd-progress', id: id + '-readline', 'aria-hidden': 'true', hidden: true });
    const metaEl = h('p', { class: 'rd-meta', id: id + '-meta', hidden: true }); head.appendChild(metaEl);
    let spineName = 'Contents';
    // setSpine([{ id, label, note, state: 'done' | 'due' | '', current, href, onSelect(ev) }], { label }): the outline beside the text; the
    // current item carries aria-current="step", a done one a tick and a word for speech, note a word of its own ('You stopped here'). setProgress({ value, max, text }):
    // the reading line; only its value and its text change. setMeta(text | node | [parts]): the quiet line under the title.
    const setSpine = (items, so) => ui.keepFocus(() => paintSpine(items, so));      // the step with the focus keeps it
    const paintSpine = (items, so) => {
      items = items || []; BL.clear(spine); spine.hidden = !items.length;
      if (so && so.label) spineName = String(so.label);
      spine.setAttribute('aria-label', spineName);
      if (!items.length) return;
      spine.appendChild(h('p', { class: 'eyebrow', 'aria-hidden': 'true', text: spineName }));
      spine.appendChild(h('ol', { class: 'rd-steps' }, items.map((it, i) => {
        const word = it.state === 'done' ? 'done' : it.state === 'due' ? 'due' : '', href = it.href || null;
        const a = h(href ? 'a' : 'button', { class: 'rd-step' + (it.state ? ' is-' + it.state : ''), id: it.id || id + '-step-' + (i + 1), href: href, type: href ? null : 'button', 'aria-current': it.current ? 'step' : null },
          h('span', { class: 'rd-step-n' }, it.label && it.label.nodeType ? it.label : String(it.label || '')), it.note ? h('span', { class: 'mark' }, String(it.note)) : null,
          word === 'done' ? h('span', { class: 'rd-step-ic', 'aria-hidden': 'true' }, ui.icon('check', { size: 16, stroke: 2.2 })) : null, word ? h('span', { class: 'sr', text: ', ' + word }) : null);
        if (typeof it.onSelect === 'function') a.addEventListener('click', ev => it.onSelect(ev, it));
        return h('li', null, a);
      })));
    };
    let pBar = null, pText = null;
    const setProgress = p => {
      if (!p) { progress.hidden = true; return; }
      if (!pBar) { BL.clear(progress); pBar = h('i', { class: 'rd-progress-bar', 'aria-hidden': 'true' }); pText = h('span', { class: 'rd-progress-text' }); progress.appendChild(h('span', { class: 'rd-progress-track', 'aria-hidden': 'true' }, pBar)); progress.appendChild(pText); progress.removeAttribute('aria-hidden'); progress.setAttribute('role', 'progressbar'); progress.setAttribute('aria-label', 'Progress'); progress.setAttribute('aria-valuemin', '0'); }
      const max = +p.max > 0 ? +p.max : 100, v = clamp(+p.value || 0, 0, max), t = p.text !== undefined && p.text !== null ? String(p.text) : v + ' of ' + max;
      progress.setAttribute('aria-valuemax', String(max)); progress.setAttribute('aria-valuenow', String(v)); progress.setAttribute('aria-valuetext', t);
      pBar.style.transform = 'scaleX(' + (v / max).toFixed(4) + ')';
      if (pText.firstChild) { if (pText.firstChild.data !== t) pText.firstChild.data = t; } else pText.appendChild(document.createTextNode(t));
      progress.hidden = false;
    };
    const setMeta = m => { const parts = m === undefined || m === null || m === '' ? [] : [].concat(m); BL.clear(metaEl); for (const p of parts) metaEl.appendChild(h('span', null, p)); metaEl.hidden = !parts.length; };
    if (o.spine) setSpine(o.spine.items || o.spine, o.spine);
    if (o.progress) setProgress(o.progress);
    if (o.meta) setMeta(o.meta);
    const root = h('div', { class: 'wrap rd', id: id }, progress, head, h('div', { class: 'rd-grid' }, spine, body, o.toc === false ? null : side));
    const build = () => {
      heads = Array.from(body.querySelectorAll('h3'));
      heads.forEach((x, i) => { if (!x.id) x.id = id + '-s' + (i + 1); });
      cbtn.hidden = !heads.length;
    };
    return { root: root, head: head, body: body, spine: spine, aside: side, progress: progress, side: side, buildContents: build, contents: cbtn, meta: metaEl, setSpine: setSpine, setProgress: setProgress, setMeta: setMeta };
  };
  // figure(content, caption, { id, n }): a numbered figure with a caption; equation(html, { n }): a displayed equation
  ui.figure = (content, caption, o) => h('figure', { class: 'ui-figure', id: (o && o.id) || null }, content, caption ? h('figcaption', null, o && o.n ? h('b', { text: 'Figure ' + o.n + '. ' }) : null, caption) : null);
  ui.equation = (html, o) => h('div', { class: 'ui-eq', role: 'math', 'aria-label': (o && o.label) || null }, h('span', { class: 'ui-eq-body', html: html }), o && o.n ? h('span', { class: 'ui-eq-n', text: '(' + o.n + ')' }) : null);

  // ================================================================ colour: OKLab helpers, colour maps, isodose and material colours
  const toLin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)), toGam = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  function oklabToLin(L, a, b) {
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b, m_ = L - 0.1055613458 * a - 0.0638541728 * b, s_ = L - 0.0894841775 * a - 1.2914855480 * b;
    const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  }
  // OKLab lightness (0 black to 1 white) of an sRGB colour given as [r, g, b] in 0..255
  ui.lightness = function (rgb) {
    const r = toLin(rgb[0] / 255), g = toLin(rgb[1] / 255), b = toLin(rgb[2] / 255);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  };
  // an OKLCH colour mapped into sRGB by lowering chroma only, so the lightness is exactly the one asked for
  function lch(L, Cc, hdeg) {
    const hr = hdeg * Math.PI / 180, inG = c => { const v = oklabToLin(L, c * Math.cos(hr), c * Math.sin(hr)); return v.every(x => x >= -1e-6 && x <= 1 + 1e-6); };
    let c = Cc;
    if (!inG(c)) { let lo = 0, hi = c; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (inG(mid)) lo = mid; else hi = mid; } c = lo; }
    const v = oklabToLin(L, c * Math.cos(hr), c * Math.sin(hr));
    return v.map(x => Math.round(255 * clamp(toGam(clamp(x, 0, 1)), 0, 1)));
  }
  const lerp = (a, b, f) => a + (b - a) * f;
  const piece = (stops, t) => { const n = stops.length - 1, x = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i; return lerp(stops[i], stops[i + 1], f); };
  // The maps. Each is defined in OKLCH with lightness set exactly (so it is monotonic, or symmetric for the diverging maps)
  // and hue and chroma varying smoothly; the colours were designed for this program, not taken from another code base.
  const MAPS = {
    // dose: deep indigo (visible on the dark stage) through magenta and coral to pale yellow; lightness 0.30 to 0.97
    dose: { kind: 'sequential', f: t => lch(lerp(0.30, 0.97, t), piece([0.13, 0.17, 0.19, 0.16, 0.09], t), piece([285, 320, 375, 420, 460], t)) },
    // diff (for the dark stage): a dark neutral centre, blue for negative, orange-red for positive; lightness rises from 0.32 to 0.88
    diff: { kind: 'diverging', f: t => { const u = Math.abs(2 * clamp(t, 0, 1) - 1); return lch(0.32 + 0.56 * u, 0.16 * Math.pow(u, 0.9), t < 0.5 ? 255 : 40); } },
    // diff-light (for light surfaces): a light neutral centre, darker and stronger to both ends; lightness 0.97 to 0.45
    'diff-light': { kind: 'diverging', f: t => { const u = Math.abs(2 * clamp(t, 0, 1) - 1); return lch(0.97 - 0.52 * u, 0.17 * Math.pow(u, 0.9), t < 0.5 ? 255 : 35); } },
    // seq (for light surfaces): one hue, light to dark blue
    seq: { kind: 'sequential', f: t => lch(lerp(0.96, 0.36, t), lerp(0.03, 0.14, t), 255) },
    gray: { kind: 'sequential', f: t => { const v = Math.round(255 * clamp(t, 0, 1)); return [v, v, v]; } },
    // hot: black, red, yellow, white; each of r, g, b rises in turn
    hot: { kind: 'sequential', f: t => { t = clamp(t, 0, 1); return [Math.round(255 * clamp(t / 0.375, 0, 1)), Math.round(255 * clamp((t - 0.375) / 0.375, 0, 1)), Math.round(255 * clamp((t - 0.75) / 0.25, 0, 1))]; } },
  };
  const mapCache = {};
  // The colour map setting (Display and access, html data-map): "standard" (the default: the maps above, as
  // in 3.0.2), "even" (the same colours in ten even steps, so a band reads as a range of values) or "grey" (each colour's own
  // OKLab lightness as a neutral grey). It changes the dose and heat maps only (dose, hot, seq): the diverging maps keep their
  // two hues, and the grey image map is already grey. The data and every number drawn with a map are unchanged.
  const MAP_SET = { dose: 1, hot: 1, seq: 1 };
  const mapSetting = () => { try { const v = document.documentElement.getAttribute('data-map'); return v === 'even' || v === 'grey' ? v : 'standard'; } catch (e) { return 'standard'; } };
  const STEPS_N = 10;
  function mapUnder(name, how) {
    const M = MAPS[name];
    if (how === 'even') return t => M.f((Math.min(STEPS_N - 1, Math.floor(clamp(t, 0, 1) * STEPS_N)) + 0.5) / STEPS_N);
    if (how === 'grey') return t => { const v = Math.round(255 * clamp(toGam(Math.pow(clamp(ui.lightness(M.f(t)), 0, 1), 3)), 0, 1)); return [v, v, v]; };
    return M.f;
  }
  // colormap(name) returns f(t) -> [r, g, b] (0..255) for t in 0..1, with f.css(t), f.lut (256 x rgb), f.stops(n), f.kind;
  // f.map names the setting it was made under. colormap.choices: the three choices of the setting, for Display and access.
  ui.colormap = function (name) {
    const M = MAPS[name];
    if (!M) throw new Error('BL.ui.colormap: no map named "' + name + '"; use ' + Object.keys(MAPS).join(', '));
    const how = MAP_SET[name] ? mapSetting() : 'standard', key = how === 'standard' ? name : name + '|' + how;
    if (mapCache[key]) return mapCache[key];
    const F = mapUnder(name, how);
    const lut = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) { const c = F(i / 255); lut[3 * i] = c[0]; lut[3 * i + 1] = c[1]; lut[3 * i + 2] = c[2]; }
    const f = t => { const i = Math.round(255 * clamp(isFinite(t) ? t : 0, 0, 1)); return [lut[3 * i], lut[3 * i + 1], lut[3 * i + 2]]; };
    f.exact = t => F(clamp(t, 0, 1)); f.lut = lut; f.kind = M.kind; f.id = name; f.map = how;
    f.css = t => { const c = f(t); return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; };
    f.stops = n => { const out = []; for (let i = 0; i < (n || 8); i++) out.push(f.css(i / ((n || 8) - 1))); return out; };
    f.gradient = (dir, n) => 'linear-gradient(' + (dir || 'to right') + ',' + f.stops(n || 12).join(',') + ')';
    return (mapCache[key] = f);
  };
  ui.colormap.choices = () => [['standard', 'Standard'], ['even', 'Even steps'], ['grey', 'Grey']];
  ui.colormap.setting = mapSetting;
  ui.COLORMAPS = Object.keys(MAPS);
  // Isodose line colours on the dark stage: the dose map, lifted so every line is light enough to read; above 100% a hot-spot red
  ui.isoColor = function (level, top) {
    const L = +level, T = top || 100;
    if (L > T + 1e-9) return '#ff6b6b';
    return ui.colormap('dose').css(0.32 + 0.68 * clamp(L / T, 0, 1));
  };
  // Material colours on the dark stage (geometry and bench agree): the bench's own table when it is loaded
  const MAT = { vacuum: [4, 6, 11], air: [14, 22, 38], water: [20, 62, 104], plastic: [33, 88, 74], graphite: [50, 54, 62], concrete: [80, 87, 97], aluminium: [139, 149, 163],
    iron: [124, 86, 72], steel: [124, 86, 72], copper: [176, 104, 66], lead: [76, 92, 136], tungsten: [96, 76, 128], detector: [138, 100, 32], crystal: [142, 160, 84], collector: [22, 66, 74],
    lung: [34, 50, 78], bone: [176, 168, 146], pmma: [40, 104, 118], vapour: [24, 38, 64], tissue: [128, 74, 70] };
  ui.mat = function (key) { if (BL.matColor && key !== 'steel' && key !== 'tissue') { try { return BL.matColor(key); } catch (e) { /* fall through */ } } const c = MAT[key] || MAT.water; return 'rgb(' + c.join(',') + ')'; };
  ui.MATERIALS = Object.keys(MAT);
  // series colour tokens, in order, for charts on light surfaces ('--s1'...) and on the stage ('--ss1'...)
  ui.SERIES = ['--s1', '--s2', '--s3', '--s4']; ui.STAGE_SERIES = ['--ss1', '--ss2', '--ss3', '--ss4'];

  // ================================================================ contours (marching squares)
  // contour(grid, level): segments [x1, y1, x2, y2] in world units; grid = { nx, ny, x0, y0, dx, dy, v } with v[j * nx + i]
  ui.contour = function (g, level) {
    const segs = [], nx = g.nx, P2 = (xa, ya, va, xb, yb, vb) => { const t = (level - va) / (vb - va); return [xa + t * (xb - xa), ya + t * (yb - ya)]; };
    for (let j = 0; j < g.ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = g.v[j * nx + i], b = g.v[j * nx + i + 1], c = g.v[(j + 1) * nx + i + 1], d = g.v[(j + 1) * nx + i];
      const A = a >= level, B = b >= level, Cc = c >= level, D = d >= level;
      if (A === B && B === Cc && Cc === D) continue;
      const xa = g.x0 + i * g.dx, xb = xa + g.dx, ya = g.y0 + j * g.dy, yb = ya + g.dy, e = [];
      if (A !== B) e.push(P2(xa, ya, a, xb, ya, b));
      if (B !== Cc) e.push(P2(xb, ya, b, xb, yb, c));
      if (D !== Cc) e.push(P2(xa, yb, d, xb, yb, c));
      if (A !== D) e.push(P2(xa, ya, a, xa, yb, d));
      if (e.length === 2) segs.push([e[0][0], e[0][1], e[1][0], e[1][1]]);
      else if (e.length === 4) { const same = ((a + b + c + d) / 4 >= level) === A, pairs = same ? [[0, 1], [2, 3]] : [[0, 3], [1, 2]]; for (const p of pairs) segs.push([e[p[0]][0], e[p[0]][1], e[p[1]][0], e[p[1]][1]]); }
    }
    return segs;
  };
  // a "nice" length for a scale bar or a tick step: 1, 2 or 5 times a power of ten, no more than max
  ui.nice = function (max) { if (!(max > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(max))); for (const m of [5, 2, 1]) if (m * p <= max + 1e-12) return m * p; return p; };

  // ================================================================ the canvas kit
  // the height a picture may have. stageCap(el): --stage-h on el or above it (any CSS length) in pixels, read with a probe element;
  // Infinity where there is none. stageFit(el, want, { minH, maxH }): in a workbench's stage body that budget wins over the
  // caller's own minimum, and at compact the picture keeps 240 px, its uniform scale letterboxing it; elsewhere the cap stays
  // a cap and minH a floor. Every picture of the kit goes through it: ui.stage, ui.stage.svg and the 3D views (gl.js).
  const capProbe = h('div', { 'aria-hidden': 'true', style: 'position:absolute;visibility:hidden;width:0;height:var(--stage-h)' });
  function stageCap(el) {
    let v = '';
    try { v = String(getComputedStyle(el).getPropertyValue('--stage-h') || '').trim(); } catch (e) { v = ''; }
    if (!v || !/^(calc|min|max|clamp)\(|^[\d.]+(px|vh|svh|dvh|lvh|rem|em|%)$/.test(v) || !el.parentNode) return Infinity;
    el.parentNode.appendChild(capProbe);
    const hh = capProbe.offsetHeight; capProbe.remove();
    return hh > 0 ? hh : Infinity;
  }
  function stageFit(el, want, o) {
    const lo = (o && o.minH) || 160, hi = (o && o.maxH) || 720, cap = stageCap(el);
    if (!(el.closest && el.closest('.wb-stage-body'))) return Math.round(clamp(Math.min(want, cap), lo, hi));
    let ch = Math.min(clamp(want, lo, hi), cap);
    if (ui.tier && ui.tier() === 'compact') ch = Math.max(ch, Math.min(240, cap));
    return Math.round(Math.max(ch, 120));
  }
  // stage(canvas, { world: { x0, x1, y0, y1 }, yUp, pad, aspect, height, minH, maxH, pan, zoom, minZoom, maxZoom, background, draw(ctx, s),
  //   onPointer(kind 'down' | 'move' | 'up' | 'hover' | 'leave', [wx, wy], ev, [px, py]) -> true to take the gesture, onKey(ev, s) })
  // The canvas fills its container's width; the backing store is width x devicePixelRatio, and drawing is in CSS pixels.
  // Ctrl or Cmd with the wheel (and a pinch) zooms about the pointer; a plain wheel scrolls the page; drag pans when pan is on.
  ui.stage = function (canvas, o) {
    o = o || {};
    const S = { canvas: canvas, ctx: canvas.getContext('2d'), w: 0, h: 0, dpr: 1, view: { k: 1, x: 0, y: 0 }, opts: o, fonts: [], raf: 0, dead: false };
    let world = Object.assign({ x0: 0, x1: 100, y0: 0, y1: 60 }, o.world), base = { s: 1, ox: 0, oy: 0 };
    canvas.classList.add('ui-stage-canvas');
    // every picture has a name: the caller's label, else a name the markup gave it, else "<page name> picture" ("... picture 2"
    // for the next one on the same page). Every picture is a Tab stop. A picture that takes the pointer or keys (onPointer,
    // onKey, pan, zoom, keys) is not announced as an image: it is a group, and when the kit itself answers keys its name ends
    // with them. A still picture stays role=img. A name the markup gave is kept as it is unless the caller passes describe or
    // keys. Its state is one sentence in a description (id-state), always there: describe(s) gives it, else the first sentence
    // of the name followed by the zoom ("Water tank picture. Whole picture shown.") or, for a still picture, "Still picture.".
    let nameBase = '';
    {
      const live = !!(o.onPointer || o.onKey || o.pan || o.zoom !== false || o.keys);
      const given = canvas.getAttribute('aria-label'), keep = !!given && !o.label && !o.describe && !o.keys;
      let name = o.label ? String(o.label) : given;
      if (!name && !canvas.getAttribute('aria-labelledby')) {
        const base = (BL.pageName ? BL.pageName() : 'This page') + ' picture';
        let k = 1; try { for (const c of Array.from(document.querySelectorAll('canvas'))) if (c !== canvas && c.isConnected !== false) { const l = c.getAttribute('aria-label') || ''; if (l.indexOf(base) === 0 && /^( \d+)?(\.|$)/.test(l.slice(base.length))) k++; } } catch (e) { k = 1; }
        name = k > 1 ? base + ' ' + k : base;
      }
      nameBase = String(name || canvas.getAttribute('aria-label') || '').split(/\.\s/)[0].replace(/[.\s]+$/, '');
      if (name && live && !keep) {
        const keys = o.keys ? String(o.keys) : o.pan ? 'Drag or use the arrow keys to move, plus and minus to zoom.' : o.zoom !== false ? 'Plus and minus zoom.' : '';
        if (keys && name.indexOf(keys) < 0) name = name.replace(/[.\s]+$/, '') + '. ' + keys;
      }
      if (name) canvas.setAttribute('aria-label', name);
      const had = canvas.getAttribute('role');
      if (!had || had === 'img') canvas.setAttribute('role', live ? 'group' : 'img');
    }
    if (!canvas.hasAttribute('tabindex') || canvas.getAttribute('tabindex') === '-1') canvas.setAttribute('tabindex', '0');
    // the state sentence: a visually hidden line after the canvas, named by aria-describedby
    const stateEl = h('span', { class: 'sr ui-stage-state', id: (canvas.id || uid('stage')) + '-state' });
    function stateSay() {
      let t = '';
      try { t = o.describe ? String(o.describe(S) || '') : ''; } catch (e) { t = ''; }
      if (!t) t = (nameBase ? nameBase + '. ' : '') + (o.zoom !== false || o.pan ? (S.zoomed && S.zoomed() ? 'Zoomed in to ' + Math.round(100 * S.view.k) + ' per cent.' : 'Whole picture shown.') : 'Still picture.');
      if (canvas.parentNode && canvas.nextSibling !== stateEl) { if (stateEl.parentNode) stateEl.parentNode.removeChild(stateEl); canvas.parentNode.insertBefore(stateEl, canvas.nextSibling); }
      if (stateEl.textContent !== t) stateEl.textContent = t;
      const d = String(canvas.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
      if (d.indexOf(stateEl.id) < 0) { d.push(stateEl.id); canvas.setAttribute('aria-describedby', d.join(' ')); }
    }
    S.say = stateSay;
    canvas.style.touchAction = o.pan ? 'none' : o.zoom !== false ? 'pan-x pan-y' : 'auto';
    const padOf = () => { const p = o.pad === undefined ? 12 : o.pad; return typeof p === 'number' ? { l: p, r: p, t: p, b: p } : Object.assign({ l: 0, r: 0, t: 0, b: 0 }, p); };
    function measure() {
      const parent = canvas.parentNode, cw = Math.max(160, Math.round(canvas.clientWidth || (parent && parent.clientWidth) || 640));
      let ch = o.height ? (typeof o.height === 'function' ? o.height(cw) : o.height) : cw * (o.aspect || 0.6);
      ch = stageFit(canvas, ch, o);
      const dpr = clamp(window.devicePixelRatio || 1, 1, 3), bw = Math.round(cw * dpr), bh = Math.round(ch * dpr);
      if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
      canvas.style.height = ch + 'px';
      S.w = cw; S.h = ch; S.dpr = dpr;
      const p = padOf(), aw = Math.max(1, cw - p.l - p.r), ah = Math.max(1, ch - p.t - p.b), W = world.x1 - world.x0 || 1, H = world.y1 - world.y0 || 1;
      const s = o.stretch ? null : Math.min(aw / W, ah / H);
      base = o.stretch ? { sx: aw / W, sy: ah / H, ox: p.l, oy: p.t } : { sx: s, sy: s, ox: p.l + (aw - W * s) / 2, oy: p.t + (ah - H * s) / 2 };
      S.scale = base.sx * S.view.k;
    }
    S.toScreen = (x, y) => [S.view.k * (base.ox + (x - world.x0) * base.sx) + S.view.x, S.view.k * (base.oy + (o.yUp ? world.y1 - y : y - world.y0) * base.sy) + S.view.y];
    S.toWorld = (px, py) => { const bx = (px - S.view.x) / S.view.k, by = (py - S.view.y) / S.view.k, y = (by - base.oy) / base.sy; return [world.x0 + (bx - base.ox) / base.sx, o.yUp ? world.y1 - y : world.y0 + y]; };
    S.len = d => d * base.sx * S.view.k;                   // a world length in screen pixels
    S.setWorld = w => { world = Object.assign({}, world, w); S.redraw(); };
    S.world = () => Object.assign({}, world);
    S.fit = () => { S.view = { k: 1, x: 0, y: 0 }; S.redraw(); if (o.onView) o.onView(S); };
    S.zoomAt = (f, px, py) => {
      const k1 = clamp(S.view.k * f, o.minZoom || 1, o.maxZoom || 12), g = k1 / S.view.k;
      if (px === undefined) { px = S.w / 2; py = S.h / 2; }
      S.view = { k: k1, x: px - g * (px - S.view.x), y: py - g * (py - S.view.y) };
      if (k1 <= (o.minZoom || 1) + 1e-9 && !o.pan) S.view = { k: k1, x: 0, y: 0 };
      S.redraw(); if (o.onView) o.onView(S);
    };
    S.zoomed = () => S.view.k > 1.0001 || Math.abs(S.view.x) > 0.5 || Math.abs(S.view.y) > 0.5;
    S.drawNow = function () {
      if (S.dead) return;
      S.raf = 0; measure();
      const c = S.ctx;
      c.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      c.clearRect(0, 0, S.w, S.h);
      if (o.background !== false) { c.fillStyle = o.background || BL.css('--screen') || '#070b12'; c.fillRect(0, 0, S.w, S.h); }
      S.fonts = [];
      if (o.draw) o.draw(c, S);
      stateSay();
    };
    S.redraw = function () { if (S.dead || S.raf) return; S.raf = requestAnimationFrame(() => S.drawNow()); };
    // loop(fn(ts, dt)): fn on every frame for motion the stage makes by itself. It tells the shell (so "Pause motion" shows),
    // runs no frame while motion is paused or the tab is hidden (the stage is drawn once more, still), and starts again on
    // resume. Returns stop(); destroy() stops every loop.
    // loop(fn(ts, dt, { draw }), { busy: () => bool }) follows ui.loop's rules with the canvas as its host: decoration rests out of
    // view, covered, paused, reduced or hidden (after one last call); a busy run keeps going (draw: false) except while hidden.
    // stop.wake(force) starts a resting loop again (force: one drawn frame even while it must rest); stop.id() and stop.quiet() are
    // those of the ui.loop handle.
    S.loops = new Set();
    S.loop = function (fn, lo) {
      lo = lo || {};
      let last = 0;
      const L = ui.loop((ts, st) => {
        if (S.dead) { stop(); return; }
        const dt = last && ts - last < 250 ? ts - last : 0; last = ts;
        fn(ts, dt, st);
      }, { host: canvas, busy: lo.busy });
      const stop = () => { L.off(); S.loops.delete(stop); };
      stop.wake = f => { last = 0; L.wake(f); }; stop.id = L.id; stop.quiet = L.quiet;
      S.loops.add(stop);
      return stop;
    };

    // --- drawing helpers, in CSS pixels
    const fam = mono => (mono ? BL.css('--font-m') : BL.css('--font-b')) || (mono ? 'monospace' : 'sans-serif');
    S.font = (size, weight, mono) => (weight || 500) + ' ' + size + 'px ' + fam(mono);
    S.text = function (str, x, y, t) {
      t = t || {};
      const c = S.ctx, size = ui.px(Math.max(12, t.size || 12));
      S.fonts.push(size);
      c.save();
      c.font = S.font(size, t.weight, t.mono); c.textAlign = t.align || 'left'; c.textBaseline = t.baseline || 'alphabetic';
      if (t.halo !== false) { c.lineJoin = 'round'; c.lineWidth = t.haloWidth || 3.5; c.strokeStyle = t.haloColor || BL.css('--screen') || '#070b12'; c.strokeText(String(str), x, y); }
      c.fillStyle = t.color || BL.css('--screen-ink') || '#dfe7f3'; c.fillText(String(str), x, y);
      const wdt = c.measureText(String(str)).width;
      c.restore();
      return wdt;
    };
    // the width S.text would draw str at (the text scale and the 12 px floor included), so a box drawn round a label can be sized
    // before it is drawn
    S.textWidth = function (str, t) { t = t || {}; const c = S.ctx; c.save(); c.font = S.font(ui.px(Math.max(12, t.size || 12)), t.weight, t.mono); const w = c.measureText(String(str)).width; c.restore(); return w; };
    S.arrow = function (x1, y1, x2, y2, t) {
      t = t || {};
      const c = S.ctx, hd = t.head || 7, a = Math.atan2(y2 - y1, x2 - x1);
      c.save(); c.strokeStyle = c.fillStyle = t.color || BL.css('--screen-ink'); c.lineWidth = t.width || 1.5; c.lineCap = 'round'; if (t.dash) c.setLineDash(t.dash);
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2 - Math.cos(a) * hd * 0.6, y2 - Math.sin(a) * hd * 0.6); c.stroke(); c.setLineDash([]);
      const head = (x, y, ang) => { c.beginPath(); c.moveTo(x, y); c.lineTo(x - hd * Math.cos(ang - 0.42), y - hd * Math.sin(ang - 0.42)); c.lineTo(x - hd * Math.cos(ang + 0.42), y - hd * Math.sin(ang + 0.42)); c.closePath(); c.fill(); };
      head(x2, y2, a); if (t.both) head(x1, y1, a + Math.PI);
      c.restore();
    };
    // dimension line between two points with a label; offset moves it sideways (pixels), ext draws extension lines
    S.dim = function (x1, y1, x2, y2, label, t) {
      t = t || {};
      const L = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / L, ny = (x2 - x1) / L, off = t.offset || 0, col = t.color || BL.css('--screen-dim');
      const a1 = [x1 + nx * off, y1 + ny * off], a2 = [x2 + nx * off, y2 + ny * off], c = S.ctx;
      if (off && t.ext !== false) { c.save(); c.strokeStyle = col; c.lineWidth = 1; c.globalAlpha = 0.6; c.beginPath(); c.moveTo(x1 + nx * Math.sign(off) * 3, y1 + ny * Math.sign(off) * 3); c.lineTo(a1[0] + nx * Math.sign(off) * 4, a1[1] + ny * Math.sign(off) * 4); c.moveTo(x2 + nx * Math.sign(off) * 3, y2 + ny * Math.sign(off) * 3); c.lineTo(a2[0] + nx * Math.sign(off) * 4, a2[1] + ny * Math.sign(off) * 4); c.stroke(); c.restore(); }
      S.arrow(a1[0], a1[1], a2[0], a2[1], { color: col, width: 1, head: 6, both: true });
      if (label) S.text(label, (a1[0] + a2[0]) / 2 + nx * (t.labelGap || 10), (a1[1] + a2[1]) / 2 + ny * (t.labelGap || 10), { size: t.size || 12, color: t.textColor || BL.css('--screen-ink'), align: 'center', baseline: 'middle', mono: true });
    };
    // scale bar: a nice length in world units (cm), drawn at (x, y) in pixels, at most maxPx long
    S.scaleBar = function (t) {
      t = t || {};
      const maxPx = t.maxPx || 110, per = S.len(1), L = ui.nice(maxPx / per), px = L * per, x = t.x === undefined ? 16 : t.x, y = t.y === undefined ? S.h - 18 : t.y, c = S.ctx, col = t.color || BL.css('--screen-ink');
      c.save(); c.strokeStyle = col; c.lineWidth = 2; c.lineCap = 'butt';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + px, y); c.moveTo(x + 0.5, y - 4); c.lineTo(x + 0.5, y + 4); c.moveTo(x + px - 0.5, y - 4); c.lineTo(x + px - 0.5, y + 4); c.stroke(); c.restore();
      const unit = t.unit || 'cm', lab = unit === 'cm' && L < 1 ? fmt.sig(L * 10, 2) + ' mm' : fmt.sig(L, 3) + ' ' + unit;
      S.text(lab, x + px / 2, y - 7, { size: t.size || 12, align: 'center', mono: true, color: col });
      return L;
    };
    // ticks along one edge of a world rectangle: axis({ edge: 'left' | 'bottom' | 'top' | 'right', from, to, step, at (world coordinate of the edge), label, unit, size })
    // In the caller's own mapping: world: v => [px, py] places each value itself (pixels), or box: { x, y, w, h } (pixels) maps
    // from..to linearly along that box's edge (left to right; bottom to top for a vertical edge). A horizontal axis has its label
    // centred under the tick row.
    S.axis = function (t) {
      const c = S.ctx, col = t.color || BL.css('--screen-dim'), step = t.step || ui.nice((t.to - t.from) / 5), vert = t.edge === 'left' || t.edge === 'right', fs = t.size || 12;
      const span = t.to - t.from || 1, B = t.box;
      const at = typeof t.world === 'function' ? v => t.world(v)
        : B ? v => { const f = (v - t.from) / span; return vert ? [t.edge === 'right' ? B.x + B.w : B.x, B.y + B.h - f * B.h] : [B.x + f * B.w, t.edge === 'top' ? B.y : B.y + B.h]; }
        : v => (vert ? S.toScreen(t.at, v) : S.toScreen(v, t.at));
      const own = typeof t.world === 'function' || !!B;
      c.save(); c.strokeStyle = col; c.lineWidth = 1;
      let lo = Infinity, hi = -Infinity;
      for (let v = Math.ceil(t.from / step - 1e-9) * step; v <= t.to + 1e-9; v += step) {
        const p = at(v), sg = t.edge === 'left' || t.edge === 'top' ? -1 : 1;
        c.beginPath(); if (vert) { c.moveTo(p[0], Math.round(p[1]) + 0.5); c.lineTo(p[0] + sg * 5, Math.round(p[1]) + 0.5); } else { c.moveTo(Math.round(p[0]) + 0.5, p[1]); c.lineTo(Math.round(p[0]) + 0.5, p[1] + sg * 5); } c.stroke();
        const txt = fmt.sig(+v.toFixed(10), 4);
        if (vert) S.text(txt, p[0] + sg * 8, p[1], { size: fs, align: sg < 0 ? 'right' : 'left', baseline: 'middle', mono: true, color: col, halo: false });
        else S.text(txt, p[0], p[1] + sg * 9, { size: fs, align: 'center', baseline: sg < 0 ? 'bottom' : 'top', mono: true, color: col, halo: false });
        lo = Math.min(lo, vert ? p[1] : p[0]); hi = Math.max(hi, vert ? p[1] : p[0]);
      }
      c.restore();
      if (!t.label) return;
      const lab = t.label + (t.unit ? ' (' + t.unit + ')' : '');
      if (own && !vert && isFinite(lo)) { const p = at(t.from), sg = t.edge === 'top' ? -1 : 1; S.text(lab, (lo + hi) / 2, p[1] + sg * (9 + ui.px(fs) + 8), { size: fs, align: 'center', baseline: sg < 0 ? 'bottom' : 'top', color: col, halo: false }); return; }
      const e = own ? at(t.to) : vert ? S.toScreen(t.at, t.to) : S.toScreen(t.to, t.at);
      S.text(lab, e[0], e[1] + (vert ? -12 : 26), { size: fs, align: vert ? 'center' : 'right', color: col, halo: false });
    };
    // a world grid (for example 1 cm squares)
    S.grid = function (t) {
      t = t || {};
      const c = S.ctx, st = t.step || 1, a = S.toWorld(0, 0), b = S.toWorld(S.w, S.h), x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
      if (S.len(st) < 6) return;
      c.save(); c.strokeStyle = t.color || BL.css('--screen-line'); c.lineWidth = 1; c.globalAlpha = t.alpha || 0.7; c.beginPath();
      for (let x = Math.ceil(x0 / st) * st; x <= x1; x += st) { const p = Math.round(S.toScreen(x, 0)[0]) + 0.5; c.moveTo(p, 0); c.lineTo(p, S.h); }
      for (let y = Math.ceil(y0 / st) * st; y <= y1; y += st) { const p = Math.round(S.toScreen(0, y)[1]) + 0.5; c.moveTo(0, p); c.lineTo(S.w, p); }
      c.stroke(); c.restore();
    };
    // colour bar for a map: colorBar(map, { x, y, w, h, min, max, label, unit, ticks: [values], vertical })
    S.colorBar = function (map, t) {
      const c = S.ctx, vert = t.vertical !== false, w = t.w || (vert ? 12 : 160), hh = t.h || (vert ? 150 : 12), x = t.x, y = t.y, lo = t.min === undefined ? 0 : t.min, hi = t.max === undefined ? 100 : t.max;
      const g = vert ? c.createLinearGradient(0, y + hh, 0, y) : c.createLinearGradient(x, 0, x + w, 0);
      // a map in even steps (the colour map setting) shows its steps with hard edges, as the picture does
      if (map.map === 'even') for (let k = 0; k < 10; k++) { const col = map.css((k + 0.5) / 10); g.addColorStop(k / 10, col); g.addColorStop((k + 1) / 10, col); }
      else for (let i = 0; i <= 16; i++) g.addColorStop(i / 16, map.css(i / 16));
      c.save(); c.fillStyle = g; c.fillRect(x, y, w, hh); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, hh - 1); c.restore();
      for (const v of t.ticks || [lo, (lo + hi) / 2, hi]) {
        const f = (v - lo) / (hi - lo || 1);
        if (vert) S.text(fmt.sig(v, 3), x + w + 6, y + hh - f * hh, { size: t.size || 12, baseline: 'middle', mono: true, halo: false, color: BL.css('--screen-dim') });
        else S.text(fmt.sig(v, 3), x + f * w, y + hh + 14, { size: t.size || 12, align: 'center', mono: true, halo: false, color: BL.css('--screen-dim') });
      }
      if (t.label) S.text(t.label + (t.unit ? ' (' + t.unit + ')' : ''), x, y - 8, { size: t.size || 12, halo: false, color: BL.css('--screen-dim') });
    };
    // paint a grid of values as an image in world coordinates: image(grid, map, { min, max, alpha: number | t => alpha, smooth })
    S.image = function (g, map, t) {
      t = t || {};
      const lo = t.min === undefined ? 0 : t.min, hi = t.max === undefined ? 100 : t.max, off = document.createElement('canvas');
      off.width = g.nx; off.height = g.ny;
      const oc = off.getContext('2d'), im = oc.createImageData(g.nx, g.ny), lut = map.lut, af = typeof t.alpha === 'function' ? t.alpha : null, a0 = t.alpha === undefined ? 1 : +t.alpha;
      for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
        const v = g.v[j * g.nx + i], f = clamp((v - lo) / (hi - lo || 1), 0, 1), q = Math.round(255 * f), k = 4 * ((o.yUp ? g.ny - 1 - j : j) * g.nx + i);
        im.data[k] = lut[3 * q]; im.data[k + 1] = lut[3 * q + 1]; im.data[k + 2] = lut[3 * q + 2]; im.data[k + 3] = Math.round(255 * clamp(af ? af(f, v) : a0, 0, 1));
      }
      oc.putImageData(im, 0, 0);
      const p0 = S.toScreen(g.x0 - g.dx / 2, o.yUp ? g.y0 + (g.ny - 0.5) * g.dy : g.y0 - g.dy / 2), p1 = S.toScreen(g.x0 + (g.nx - 0.5) * g.dx, o.yUp ? g.y0 - g.dy / 2 : g.y0 + (g.ny - 0.5) * g.dy);
      const c = S.ctx;
      c.save(); c.imageSmoothingEnabled = t.smooth !== false; c.drawImage(off, p0[0], p0[1], p1[0] - p0[0], p1[1] - p0[1]); c.restore();
    };
    // isodose lines from a grid: isolines(grid, levels, { color: level => css, width, dash: level => [], alpha, halo: true for a dark edge over a dose wash })
    S.isolines = function (g, levels, t) {
      t = t || {};
      const c = S.ctx;
      c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
      for (const L of levels) {
        const segs = ui.contour(g, L);
        c.strokeStyle = t.color ? t.color(L) : ui.isoColor(L); c.lineWidth = t.width ? (typeof t.width === 'function' ? t.width(L) : t.width) : 1.5; c.globalAlpha = t.alpha || 1;
        c.setLineDash(t.dash ? t.dash(L) || [] : []);
        c.beginPath();
        for (const s of segs) { const a = S.toScreen(s[0], s[1]), b = S.toScreen(s[2], s[3]); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
        if (t.halo) { const col = c.strokeStyle, lw = c.lineWidth; c.strokeStyle = BL.css('--screen') || '#0b1018'; c.lineWidth = lw + 2.5; c.globalAlpha = 0.65; c.stroke(); c.strokeStyle = col; c.lineWidth = lw; c.globalAlpha = t.alpha || 1; }
        c.stroke();
      }
      c.restore();
    };

    // --- interaction
    const pts = new Map(); let drag = null, pinch = null;
    const local = ev => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
    const call = (kind, p, ev) => (o.onPointer ? o.onPointer(kind, S.toWorld(p[0], p[1]), ev, p) : false);
    function down(ev) {
      const p = local(ev); pts.set(ev.pointerId, p);
      if (pts.size === 2 && o.zoom !== false) { const q = Array.from(pts.values()); pinch = { d: Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) || 1, k: S.view.k }; drag = null; return; }
      if (call('down', p, ev) === true) { drag = { tool: true }; try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* not essential */ } return; }
      if (o.pan) { drag = { x: p[0], y: p[1], vx: S.view.x, vy: S.view.y }; canvas.classList.add('is-panning'); try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* not essential */ } }
    }
    function move(ev) {
      const p = local(ev);
      if (pts.has(ev.pointerId)) pts.set(ev.pointerId, p);
      if (pinch && pts.size === 2) { const q = Array.from(pts.values()), d = Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) || 1, mid = [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2]; S.zoomAt(pinch.k * d / pinch.d / S.view.k, mid[0], mid[1]); return; }
      if (drag && drag.tool) { call('move', p, ev); return; }
      if (drag) { S.view.x = drag.vx + p[0] - drag.x; S.view.y = drag.vy + p[1] - drag.y; S.redraw(); return; }
      call('hover', p, ev);
    }
    function up(ev) {
      const p = local(ev); pts.delete(ev.pointerId);
      if (pts.size < 2) pinch = null;
      if (drag && drag.tool) call('up', p, ev);
      if (drag && !drag.tool && o.onView) o.onView(S);
      drag = null; canvas.classList.remove('is-panning');
    }
    const wheel = ev => { if (o.zoom === false || !(ev.ctrlKey || ev.metaKey)) return; ev.preventDefault(); const p = local(ev); S.zoomAt(Math.exp(-clamp(ev.deltaY, -120, 120) * 0.0035), p[0], p[1]); };
    const key = ev => {
      if (o.onKey && o.onKey(ev, S) === true) { ev.preventDefault(); return; }
      if (o.zoom === false || ev.ctrlKey || ev.metaKey || ev.altKey) return;           // Ctrl with + - 0 is the browser's own zoom
      if (ev.key === '+' || ev.key === '=') { ev.preventDefault(); S.zoomAt(1.25); } else if (ev.key === '-' || ev.key === '_') { ev.preventDefault(); S.zoomAt(0.8); } else if (ev.key === '0') { ev.preventDefault(); S.fit(); }
      else if (o.pan && /^Arrow/.test(ev.key)) { ev.preventDefault(); const d = 24; if (ev.key === 'ArrowLeft') S.view.x += d; if (ev.key === 'ArrowRight') S.view.x -= d; if (ev.key === 'ArrowUp') S.view.y += d; if (ev.key === 'ArrowDown') S.view.y -= d; S.redraw(); }
    };
    const leave = ev => { if (!drag) call('leave', local(ev), ev); };
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', leave); canvas.addEventListener('wheel', wheel, { passive: false }); canvas.addEventListener('keydown', key);
    const offTheme = BL.onTheme(() => S.redraw());
    let lastW = -1;
    const ro = ui.onSize(canvas.parentNode || canvas, () => { const w = canvas.clientWidth || 0; if (Math.abs(w - lastW) > 0.5) { lastW = w; S.redraw(); } });
    // the stage budget changed (a sheet, the full window, the tier, the head): measure again, so an idle stage takes its new height
    const onBudget = () => { if (!S.dead && canvas.isConnected) S.redraw(); };
    try { document.addEventListener('bl:stagebudget', onBudget); } catch (e) { /* measured on a width change only */ }
    S.destroy = function () {
      S.dead = true; offLeave(); if (S.raf) cancelAnimationFrame(S.raf); offTheme(); if (ro) ro.disconnect(); try { document.removeEventListener('bl:stagebudget', onBudget); } catch (e) { /* gone */ } for (const stop of Array.from(S.loops)) stop();
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('pointerleave', leave); canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('keydown', key);
    };
    const offLeave = ui.onLeave(() => S.destroy());      // a stage its page forgets goes with the page
    // toolbar buttons for this stage: zoom in, zoom out, fit (ids prefix-zoom-in, prefix-zoom-out, prefix-fit)
    S.tools = function (prefix) {
      return [ui.button({ id: prefix + '-zoom-in', icon: 'zoom-in', kind: 'quiet', size: 'small', ariaLabel: 'Zoom in (Ctrl and the wheel, or +)', onClick: () => S.zoomAt(1.25) }),
        ui.button({ id: prefix + '-zoom-out', icon: 'zoom-out', kind: 'quiet', size: 'small', ariaLabel: 'Zoom out (or -)', onClick: () => S.zoomAt(0.8) }),
        ui.button({ id: prefix + '-fit', icon: 'fit', kind: 'quiet', size: 'small', ariaLabel: 'Fit to the picture (or 0)', onClick: () => S.fit() })];
    };
    measure(); stateSay();
    return S;
  };
  ui.stage.cap = stageCap; ui.stage.fit = stageFit;

  // ---- the kit's third pass: a drawing in SVG, a chain of factors, an image, all on the stage
  // stage.svg(svg, { label, describe, keys, onKey, draw }) -> { el, svg, w, h, scale, redraw(), px(n), say(), destroy() }
  // Brings a drawing made in SVG under the rules of a canvas picture: as high as its width asks (by the viewBox), never above
  // --stage-h, at least 240 px at compact, its viewBox kept whole and centred (letterboxed); a Tab stop with a role, a name
  // (label, then keys, one sentence that says which keys work) and a state sentence (describe(S)). el is the box to put in the
  // page; an svg that already stands in the page is wrapped where it is. The geometry of the drawing is not touched. px(n) is the
  // size in viewBox units that shows at BL.ui.px(n) on the screen, so lettering keeps its size at any scale: use it in
  // draw(S), which runs after each measure, or give a text element data-px="12" and the kit sets its size.
  ui.stage.svg = function (svg, o) {
    o = o || {};
    const vb = String(svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number), good = vb.length === 4 && vb[2] > 0 && vb[3] > 0;
    const vw = good ? vb[2] : parseFloat(svg.getAttribute('width')) || 400, vh = good ? vb[3] : parseFloat(svg.getAttribute('height')) || 240;
    if (!good) svg.setAttribute('viewBox', '0 0 ' + vw + ' ' + vh);
    svg.removeAttribute('width'); svg.removeAttribute('height');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.classList.add('ui-stage-drawing');
    if (!svg.id && o.id) svg.id = o.id;
    const live = !!(o.keys || o.onKey), name = String(o.label || svg.getAttribute('aria-label') || (BL.pageName ? BL.pageName() : 'This page') + ' picture').replace(/[.\s]+$/, '');
    svg.setAttribute('role', live ? 'group' : 'img');
    svg.setAttribute('aria-label', name + (o.keys ? '. ' + String(o.keys) : ''));
    svg.setAttribute('tabindex', '0'); svg.setAttribute('focusable', 'true');
    const state = h('span', { class: 'sr ui-stage-state', id: (svg.id || uid('drawing')) + '-state' });
    const says = (svg.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean); if (says.indexOf(state.id) < 0) says.push(state.id);      // what already describes the drawing stays
    svg.setAttribute('aria-describedby', says.join(' '));
    const el = h('div', { class: 'ui-stage-svg screen' });
    if (svg.parentNode) svg.parentNode.replaceChild(el, svg);
    el.appendChild(svg); el.appendChild(state);
    const S = { el: el, svg: svg, w: 0, h: 0, scale: 0, dead: false };
    let raf = 0;
    S.say = () => { let t = ''; try { t = o.describe ? String(o.describe(S) || '') : ''; } catch (e) { t = ''; } t = t || name + '. Still picture.'; if (state.textContent !== t) state.textContent = t; };
    function measure() {
      const w = el.clientWidth || (el.parentNode && el.parentNode.clientWidth) || 0;
      if (!w) { S.w = 0; return false; }      // hidden: whatever width it comes back with is new, so what was asked for meanwhile is drawn then
      S.w = w; S.h = stageFit(svg, w * vh / vw, o); S.scale = Math.min(S.w / vw, S.h / vh);
      if (svg.style.height !== S.h + 'px') svg.style.height = S.h + 'px';
      return true;
    }
    S.px = n => { if (!S.scale) measure(); return ui.px(n) / (S.scale || 1); };
    function now() {
      raf = 0; if (S.dead || !measure()) return;
      if (typeof o.draw === 'function') { try { o.draw(S); } catch (e) { console.error(e); } }
      for (const t of Array.from(svg.querySelectorAll('[data-px]'))) { const v = S.px(Math.max(12, +t.getAttribute('data-px') || 12)).toFixed(3) + 'px'; if (t.style.fontSize !== v) t.style.fontSize = v; }
      S.say();
    }
    S.redraw = () => { if (!S.dead && !raf) raf = frame(now); };
    const key = ev => { if (o.onKey && o.onKey(ev, S) === true) ev.preventDefault(); };
    svg.addEventListener('keydown', key);
    const ro = sizeWatch(el, () => { if (Math.abs((el.clientWidth || 0) - S.w) > 0.5) S.redraw(); });
    document.addEventListener('bl:stagebudget', S.redraw);
    const offTheme = BL.onTheme(() => S.redraw());
    S.destroy = () => { S.dead = true; if (ro) ro.disconnect(); document.removeEventListener('bl:stagebudget', S.redraw); svg.removeEventListener('keydown', key); offTheme(); offLeave(); };
    const offLeave = ui.onLeave(S.destroy);
    now(); S.redraw();
    return S;
  };

  const svgEl = (tag, a, kid) => { const e = document.createElementNS(SVGNS, tag); for (const k in a || {}) if (a[k] !== null && a[k] !== undefined) e.setAttribute(k, a[k]); if (kid !== undefined && kid !== null) e.textContent = String(kid); return e; };
  // values on a grid averaged by area onto another size, one direction after the other (each pixel is the mean of what it covers)
  function areaTo(v, w, hh, W, H) {
    const pass = (src, sw, sh, dn, across) => {
      const out = new Float32Array(across ? dn * sh : sw * dn), f = (across ? sw : sh) / dn, lines = across ? sh : sw, last = (across ? sw : sh) - 1;
      for (let i = 0; i < dn; i++) {
        const a = i * f, b = a + f, p0 = Math.floor(a), p1 = Math.min(last, Math.ceil(b - 1e-9) - 1);
        for (let j = 0; j < lines; j++) { let s = 0; for (let p = p0; p <= p1; p++) s += (Math.min(b, p + 1) - Math.max(a, p)) * (across ? src[j * sw + p] : src[p * sw + j]); if (across) out[j * dn + i] = s / f; else out[i * sw + j] = s / f; }
      }
      return out;
    };
    return pass(pass(v, w, hh, W, true), W, hh, H, false);
  }
  const minus = t => String(t).replace(/^-/, '\u2212');
  // an image has a window when both its width and its level are numbers (null takes the window away)
  const windowed = q => q.W !== null && q.L !== null && isFinite(+q.W) && isFinite(+q.L);
  // stage.image(host, o) -> S: an image of values in a box that has a height of its own (a pane's box). Pixels are square and
  // crisp at the largest whole number of screen pixels each that fits (areas are averaged only where the image is larger than its
  // room), centred on the stage's own black with a 1 px edge. Under its lower left corner the scale bar, at its right edge the
  // colour bar, neither on the image. o:
  //   image     { v, nx, ny, dx, dy, x0, y0, yUp }: v[j * nx + i]; dx, dy the pixel pitch in unit; x0, y0 the centre of the first
  //             pixel (default: the middle of the image is 0, 0); row 0 is the top row unless yUp. stamp: a number that changes
  //             when v is written in place; with it the averaged copy of a large image is kept through set({ image }) while it is the same
  //   unit, map ('gray'), W and L (window width and level; null takes the window away) or min and max, valueUnit ('HU'), format(v)
  //   roi       [{ x, y, r } | { x, y, w, h }] in the image's unit (x, y the centre): --screen-accent on a dark under-stroke
  //   scaleBar, colourBar: false leaves them out;  label, keys, describe(S): as ui.stage.svg;  onKey(ev, S);
  //   onPointer(kind, [x, y], ev): 'down' | 'move' | 'up' | 'hover' | 'leave', true at 'down' takes the gesture; drag: false for a page
  //             that only reads the value under the pointer, so that a finger on the image still scrolls the page
  //   plot      { x: { label, ticks: [[f, text]] }, y: { ... } } (f from 0 to 1 along the axis, y downwards): a plot of data such as a
  //             sinogram; it fills its axes and is resampled by area, and has no scale bar
  // S: { canvas, over (the SVG on it), set(patch), setWindow(W, L), setRoi(list), setLabel(t), at(x, y), toScreen(x, y), toWorld(px, py),
  //      geom(), redraw() (after values written in place), destroy() }; geom() gives { scale (screen pixels an image pixel, CSS px), image, bar, colour } as boxes in the host.
  ui.stage.image = function (host, o) {
    o = Object.assign({ map: 'gray', unit: 'cm' }, o);
    const id = o.id || uid('image'), live = !!(o.keys || o.onKey || o.onPointer), clean = t => String(t).replace(/[.\s]+$/, '');
    let name = clean(o.label || (BL.pageName ? BL.pageName() : 'This page') + ' image');
    const cv = h('canvas', { class: 'img-px', id: id + '-canvas', role: live ? 'group' : 'img', tabindex: '0', 'aria-label': name + (o.keys ? '. ' + o.keys : ''), 'aria-describedby': id + '-state' });
    const bar = h('canvas', { class: 'img-map', 'aria-hidden': 'true', width: '1', height: '256' }), over = svgEl('svg', { class: 'img-over', 'aria-hidden': 'true', focusable: 'false' });
    const state = h('span', { class: 'sr ui-stage-state', id: id + '-state' });
    host.classList.add('img-host');
    for (const e of [cv, bar, over, state]) host.appendChild(e);
    const S = { host: host, canvas: cv, over: over, colour: bar, dead: false, G: null };
    let raf = 0, small = null;
    const range = () => { if (windowed(o)) return [o.L - o.W / 2, o.L + o.W / 2]; return [o.min === undefined ? 0 : +o.min, o.max === undefined ? 1 : +o.max]; };
    const show = v => minus(o.format ? o.format(v) : fmt.sig(v, 4));
    const grid = () => { const g = o.image || {}, nx = g.nx || 1, ny = g.ny || nx, dx = g.dx || 1, dy = g.dy || dx; return { v: g.v || g.data || [], nx: nx, ny: ny, dx: dx, dy: dy, x0: g.x0 === undefined ? -(nx - 1) / 2 * dx : g.x0, y0: g.y0 === undefined ? -(ny - 1) / 2 * dy : g.y0, up: !!g.yUp }; };
    function text(x, y, t, a) { const e = svgEl('text', Object.assign({ x: x.toFixed(1), y: y.toFixed(1) }, a), t); over.appendChild(e); return e; }
    function draw() {
      raf = 0; if (S.dead) return;
      const w = host.clientWidth, hh = host.clientHeight; if (!w || !hh || !o.image) return;
      const g = grid(), r = range(), dpr = clamp(window.devicePixelRatio || 1, 1, 3), ts = ui.px(1), P = o.plot || null, cmap = ui.colormap(o.map), snap = v => Math.round(v * dpr) / dpr;
      const fs = 12 * ts, chars = ts * 7.4, ticks = o.colourBar === false ? [] : [[r[1], 0]].concat(windowed(o) && !P ? [[+o.L, 0.5]] : [], [[r[0], 1]]);
      const tickW = ticks.reduce((m, t) => Math.max(m, show(t[0]).length), o.valueUnit ? String(o.valueUnit).length : 0) * chars, cw = ticks.length ? 10 + 10 + 9 + tickW : 0;
      const pad = Math.round(Math.min(12, w * 0.03));
      const yT = P && P.y && P.y.ticks || [], xT = P && P.x && P.x.ticks || [], left = P ? pad + (P.y && P.y.label ? 18 * ts : 0) + yT.reduce((m, t) => Math.max(m, String(t[1]).length), 0) * chars + 10 : pad;
      const unitH = ticks.length && o.valueUnit ? 20 * ts : 0;      // the colour bar's unit stands under it, inside the box
      const foot = P ? Math.max(unitH, (xT.length ? 20 * ts : 0) + (P.x && P.x.label ? 18 * ts : 0) + 6) : o.scaleBar === false ? Math.max(pad, unitH) : 28 * ts, top = 8;
      const aw = Math.max(16, w - left - pad - cw), ah = Math.max(16, hh - top - foot);
      let iw, ih, k = 0, vals = g.v, nx = g.nx, ny = g.ny;
      if (P) { iw = Math.floor(aw * dpr) / dpr; ih = Math.floor(ah * dpr) / dpr; }
      else {
        const sq = Math.abs(g.dy / g.dx - 1) < 1e-6; k = sq ? Math.floor(Math.min(aw / g.nx, ah / g.ny) * dpr + 1e-6) : 0;
        if (k >= 1) { iw = g.nx * k / dpr; ih = g.ny * k / dpr; }
        else { const s = Math.min(aw / (g.nx * g.dx), ah / (g.ny * g.dy)); iw = Math.max(1, Math.floor(g.nx * g.dx * s * dpr)) / dpr; ih = Math.max(1, Math.floor(g.ny * g.dy * s * dpr)) / dpr; }
      }
      if (!k) {
        nx = Math.max(1, Math.round(iw * dpr)); ny = Math.max(1, Math.round(ih * dpr));
        if (!small || small.of !== g.v || small.n !== o.image.stamp || small.w !== nx || small.h !== ny) small = { of: g.v, n: o.image.stamp, w: nx, h: ny, v: areaTo(g.v, g.nx, g.ny, nx, ny) };
        vals = small.v;
      }
      const ix = P ? snap(left) : snap(left + (aw - iw) / 2), iy = P ? top : snap(top + (ah - ih) / 2);
      // the pixels: one canvas pixel an image pixel (the browser repeats it whole), or one a screen pixel after averaging
      if (cv.width !== nx || cv.height !== ny) { cv.width = nx; cv.height = ny; }
      const c = cv.getContext('2d'), im = c.createImageData(nx, ny), lut = cmap.lut, f = 255 / (r[1] - r[0] || 1);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const v = vals[(g.up ? ny - 1 - j : j) * nx + i], q = 3 * Math.round(clamp((v - r[0]) * f, 0, 255) || 0), p = 4 * (j * nx + i); im.data[p] = lut[q]; im.data[p + 1] = lut[q + 1]; im.data[p + 2] = lut[q + 2]; im.data[p + 3] = 255; }
      c.putImageData(im, 0, 0);
      cv.classList.toggle('is-smooth', !k);
      const at = (e, x, y, ww, h2) => { e.style.left = x + 'px'; e.style.top = y + 'px'; e.style.width = ww + 'px'; e.style.height = h2 + 'px'; };
      at(cv, ix, iy, iw, ih);
      // what stands round it
      BL.clear(over); over.setAttribute('width', w); over.setAttribute('height', hh); over.setAttribute('viewBox', '0 0 ' + w + ' ' + hh);
      const G = S.G = { scale: iw / g.nx, image: { x: ix, y: iy, w: iw, h: ih }, bar: null, colour: null, crisp: k > 0 };
      S.map = { g: g, sx: iw / (g.nx * g.dx), sy: ih / (g.ny * g.dy) };
      if (ticks.length) {
        const bx = snap(ix + iw + 10), b = bar.getContext('2d'), bi = b.createImageData(1, 256);
        for (let i = 0; i < 256; i++) { const q = 3 * (255 - i); bi.data[4 * i] = lut[q]; bi.data[4 * i + 1] = lut[q + 1]; bi.data[4 * i + 2] = lut[q + 2]; bi.data[4 * i + 3] = 255; }
        b.putImageData(bi, 0, 0); bar.hidden = false; at(bar, bx, iy, 10, ih); G.colour = { x: bx, y: iy, w: 10, h: ih };
        over.appendChild(svgEl('rect', { class: 'img-edge', x: bx - 0.5, y: iy - 0.5, width: 11, height: ih + 1 }));
        for (const t of ticks) { const yy = Math.round(iy + t[1] * ih) + (t[1] === 1 ? -0.5 : 0.5); over.appendChild(svgEl('path', { class: 'img-tick', d: 'M' + (bx + 11) + ' ' + yy + 'h4' })); text(bx + 19, yy + (t[1] === 0 ? 9 : t[1] === 1 ? 0 : 4) * ts, show(t[0]), { 'data-of': 'colour' }); }
        if (o.valueUnit) text(bx + 19, iy + ih + 15 * ts, o.valueUnit, { class: 'w', 'data-of': 'colour' });
      } else bar.hidden = true;
      if (!P && o.scaleBar !== false) {
        const per = iw / (g.nx * g.dx), len = ui.nice(Math.min(iw * 0.4, 110 * ts) / per), px = len * per, y = Math.round(iy + ih + 15 * ts) + 0.5, x = Math.round(ix);
        over.appendChild(svgEl('path', { class: 'img-scale', d: 'M' + (x + 1) + ' ' + (y - 5) + 'v10M' + x + ' ' + y + 'h' + px.toFixed(1) + 'm-1 -5v10' }));
        text(x + px + 8, y + 4 * ts, o.unit === 'cm' && len < 1 ? fmt.sig(len * 10, 2) + ' mm' : fmt.sig(len, 3) + ' ' + o.unit, { 'data-of': 'scale' });
        G.bar = { x: x, y: y - 5, w: px, h: 10, length: len };
      }
      if (P) {
        for (const t of yT) { const yy = Math.round(iy + t[0] * ih) + 0.5; over.appendChild(svgEl('path', { class: 'img-axis', d: 'M' + (ix - 5) + ' ' + yy + 'h5' })); text(ix - 9, yy + (t[0] === 0 ? 9 : t[0] === 1 ? 0 : 4) * ts, t[1], { 'text-anchor': 'end' }); }
        for (const t of xT) { const xx = Math.round(ix + t[0] * iw) + 0.5; over.appendChild(svgEl('path', { class: 'img-axis', d: 'M' + xx + ' ' + (iy + ih) + 'v5' })); text(xx, iy + ih + 17 * ts, t[1], { 'text-anchor': t[0] === 0 ? 'start' : t[0] === 1 ? 'end' : 'middle' }); }
        if (P.x && P.x.label) text(ix + iw / 2, iy + ih + (xT.length ? 34 : 17) * ts, P.x.label, { class: 'w', 'text-anchor': 'middle' });
        if (P.y && P.y.label) text(0, 0, P.y.label, { class: 'w', 'text-anchor': 'middle', transform: 'translate(' + (pad + 11 * ts).toFixed(1) + ' ' + (iy + ih / 2).toFixed(1) + ') rotate(-90)' });
      }
      for (const q of (o.roi ? [].concat(o.roi) : [])) {
        if (!q) continue;
        const a = S.toScreen(q.x, q.y), round = q.r !== undefined;
        for (const cls of ['img-roi-under', 'img-roi']) over.appendChild(round ? svgEl('ellipse', { class: cls, cx: a[0].toFixed(1), cy: a[1].toFixed(1), rx: (q.r * S.map.sx).toFixed(1), ry: (q.r * S.map.sy).toFixed(1) })
          : svgEl('rect', { class: cls, x: (a[0] - q.w / 2 * S.map.sx).toFixed(1), y: (a[1] - q.h / 2 * S.map.sy).toFixed(1), width: (q.w * S.map.sx).toFixed(1), height: (q.h * S.map.sy).toFixed(1) }));
      }
      let t = ''; try { t = o.describe ? String(o.describe(S) || '') : ''; } catch (e) { t = ''; }
      t = t || name + (P ? '.' : '. Shown from ' + show(r[0]) + ' to ' + show(r[1]) + (o.valueUnit ? ' ' + o.valueUnit : '') + '.');
      if (state.textContent !== t) state.textContent = t;
    }
    // world (the image's unit) and screen (pixels of the host)
    S.toScreen = (x, y) => { const M = S.map, b = S.G.image, g = M.g; return [b.x + (x - g.x0 + g.dx / 2) * M.sx, g.up ? b.y + b.h - (y - g.y0 + g.dy / 2) * M.sy : b.y + (y - g.y0 + g.dy / 2) * M.sy]; };
    S.toWorld = (px, py) => { const M = S.map, b = S.G.image, g = M.g; return [g.x0 - g.dx / 2 + (px - b.x) / M.sx, g.y0 - g.dy / 2 + (g.up ? b.y + b.h - py : py - b.y) / M.sy]; };
    S.at = (x, y) => { const g = grid(), i = Math.round((x - g.x0) / g.dx), j = Math.round((y - g.y0) / g.dy); return i < 0 || j < 0 || i >= g.nx || j >= g.ny ? NaN : g.v[j * g.nx + i]; };
    // again: the picture once more (a new size, theme, window or region); redraw: the page's own call, whose values may be new ones
    // in the same array, so the averaged copy is made again too
    const again = S.again = () => { if (!S.dead && !raf) raf = frame(draw); };
    S.redraw = () => { small = null; again(); };
    S.drawNow = draw;
    S.setLabel = t => { name = clean(t); cv.setAttribute('aria-label', name + (o.keys ? '. ' + o.keys : '')); again(); return S; };
    S.set = patch => { patch = patch || {}; if (patch.image && patch.image.stamp === undefined) small = null; Object.assign(o, patch); if (patch.label || patch.keys !== undefined) S.setLabel(patch.label || name); again(); return S; };
    S.setWindow = (W, L) => S.set({ W: W === null ? null : +W, L: L === null ? null : +L });
    S.setRoi = list => S.set({ roi: list });
    S.geom = () => { if (!S.G || raf) { if (raf) { try { cancelAnimationFrame(raf); } catch (e) { /* gone */ } } draw(); } return S.G; };
    S.opts = o;
    const key = ev => { if (o.onKey && o.onKey(ev, S) === true) ev.preventDefault(); };
    let held = false;
    const call = (kind, ev) => { if (!o.onPointer || !S.G) return false; const b = host.getBoundingClientRect(); return o.onPointer(kind, S.toWorld(ev.clientX - b.left - host.clientLeft, ev.clientY - b.top - host.clientTop), ev); };
    cv.addEventListener('keydown', key);
    if (o.onPointer) {
      cv.addEventListener('pointerdown', ev => { if (call('down', ev) === true) { held = true; try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* not essential */ } } });
      cv.addEventListener('pointermove', ev => call(held ? 'move' : 'hover', ev));
      for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, ev => { if (held) call('up', ev); held = false; });
      cv.addEventListener('pointerleave', ev => { if (!held) call('leave', ev); });
      cv.style.touchAction = o.drag === false ? 'pan-y' : 'none';
    }
    const ro = sizeWatch(host, again), offTheme = BL.onTheme(again);
    document.addEventListener('bl:stagebudget', again);
    S.destroy = () => { S.dead = true; if (ro) ro.disconnect(); document.removeEventListener('bl:stagebudget', again); offTheme(); offLeave(); };
    const offLeave = ui.onLeave(S.destroy);
    draw(); again();
    return S;
  };
  // imagePane(o) -> { el, id, title, image (the ui.stage.image), tools, setWindow(W, L), setTitle(t), set(patch), geom(), redraw(), destroy() }
  // One image as a pane of the stage: the title band carries its name and, in the mono face, the window and level (W 400  L 40);
  // its tools stand at the band's right end and drop to a row of their own where they would meet the band. o is ui.stage.image's,
  // with id, title, level (a heading level, 3), minW (the least width in px two panes stand side by side at, 320; min and max are the
  // image's lowest and highest value), tools (nodes), wl: false (no read-outs) or a node of the page's own. Put el in a stage
  // body, or give the object to wb.panes([pane, ...]) as it is.
  ui.imagePane = function (o) {
    o = o || {};
    const id = o.id || uid('pane'), title = h('h' + (o.level || 3), { class: 'eyebrow wb-pane-name', id: id + '-title', text: o.title || 'Image' });
    const wl = o.wl === false || o.plot && !o.wl ? null : h('span', { class: 'wl', id: id + '-wl' }, o.wl && o.wl.nodeType ? o.wl : null);
    const tools = h('div', { class: 'wb-pane-tools', id: id + '-tools', role: 'group', 'aria-label': (o.title || 'Image') + ' tools', hidden: !(o.tools && o.tools.length) }, o.tools || null);
    const box = h('div', { class: 'wb-pane-box', id: id + '-box' });
    const el = h('section', { class: 'wb-pane img', id: id, 'aria-labelledby': id + '-title' }, h('div', { class: 'wb-pane-title' }, title, wl, tools), box);
    const S = ui.stage.image(box, Object.assign({}, o, { id: id, label: o.label || o.title }));
    const P = { el: el, id: id, title: o.title || 'Image', image: S, tools: tools, min: o.minW || 320, caption: null };
    const paint = () => {
      if (!wl || (o.wl && o.wl.nodeType)) return;
      const q = S.opts, u = q.valueUnit ? ' ' + q.valueUnit : ''; BL.clear(wl);
      if (!windowed(q)) return;
      wl.appendChild(h('span', { 'aria-hidden': 'true' }, 'W ', h('b', { text: fmt.sig(q.W, 4) }))); wl.appendChild(h('span', { 'aria-hidden': 'true' }, 'L ', h('b', { text: minus(fmt.sig(q.L, 4)) })));
      wl.appendChild(h('span', { class: 'sr', text: 'Window ' + fmt.sig(q.W, 4) + u + ', level ' + minus(fmt.sig(q.L, 4)) + u }));
    };
    P.set = patch => { S.set(patch); paint(); return P; };
    P.setWindow = (W, L) => { S.setWindow(W, L); paint(); return P; };
    // the name in the band, of the tools and (unless o.label names it) of the image; the stage's switch hears it (P.onTitle, wb.panes)
    P.setTitle = t => { P.title = t; title.textContent = t; tools.setAttribute('aria-label', t + ' tools'); if (!o.label) S.setLabel(t); if (P.onTitle) P.onTitle(t); return P; };
    P.geom = S.geom; P.redraw = S.redraw; P.onShow = () => S.again(); P.destroy = () => S.destroy();
    paint();
    return P;
  };

  // chain({ id, label, title, factors, result, unknown, rows, onCheck }) -> { el, set(id, term), check(answers), reset(), checked() }
  // A set-up with nothing to draw: its formula, lit, on the stage. Each factor is a read-out, its value first, then its name and
  // where it comes from, the operators between them, the result after "=". A term: { id, name, value, unit, source, op } with op the
  // sign before it ('×' by default; '÷', '+', '−'). unknown names the term, or the terms, the trainee is asked for ('result', or a factor's
  // id): a dashed open slot until check(). check(answer) (one unknown) or check({ id: answer }) puts the trainee's own answer in its
  // slot, in the accent, and calls onCheck(answers, chain), which may give { id: { source: 'Worked: 90.6 s' } } to say more in a term;
  // an answer is a text, or a term's { value, unit, source }, and yours: false marks a worked value that is not the trainee's.
  // rows: [{ title, factors, result, unknown }, ...] writes several lines, one after the other. A term without an id is f1, f2, ... or
  // result; with several rows r1-f1, r1-result, r2-f1, ... A row's result also answers to those names when it has an id of its own
  // ('result' alone, outside a row's unknown, is then the last row's). An unknown that check() gives no answer for stays an open slot. The stage body is as tall as the
  // chain (never --stage-h). Below 600 px (times the text size) a line becomes a column sum, one factor a row; below 304 px of
  // its own width each value stands over its name.
  const OP_WORD = { '\u00d7': 'times', '\u00b7': 'times', '\u00f7': 'divided by', '/': 'divided by', '+': 'plus', '\u2212': 'minus', '-': 'minus', '=': 'equals' };
  ui.chain = function (o) {
    o = o || {};
    const id = o.id || uid('chain'), rows = o.rows || [{ title: o.title, factors: o.factors, result: o.result, unknown: o.unknown }], T = new Map(), ALSO = new Map();
    const find = k => T.get(String(k)) || ALSO.get(String(k)) || null;
    let done = false;
    const el = h('div', { class: 'chain', id: id, role: 'group', 'aria-label': o.label || 'The chain of factors', 'data-cols': 'line', 'data-state': 'open' });
    const op = (s, cls) => h('span', { class: 'chain-op' + (cls ? ' ' + cls : '') }, h('span', { 'aria-hidden': 'true', text: s }), h('span', { class: 'sr', text: ' ' + (OP_WORD[s] || s) + ' ' }));
    function paint(t) {
      const slot = t.open && !t.fill, v = t.fill ? Object.assign({}, t.term, t.fill) : t.term, own = !!(t.fill && t.open && t.fill.yours !== false);
      t.el.className = 'chain-f' + (slot ? ' slot' : own ? ' yours' : '');
      BL.clear(t.el);
      t.el.appendChild(h('span', { class: 'chain-k' }, v.name && v.name.nodeType ? v.name.cloneNode(true) : String(v.name || '')));
      t.el.appendChild(h('span', { class: 'chain-v' }, slot ? [h('span', { 'aria-hidden': 'true', text: '?' }), h('span', { class: 'sr', text: ' to find' })] : minus(v.value === undefined || v.value === null ? '' : v.value), v.unit ? h('span', { class: 'chain-u' }, '\u00a0' + v.unit) : null));
      if (v.source) t.el.appendChild(h('span', { class: 'chain-s' }, v.source && v.source.nodeType ? v.source : String(v.source)));
    }
    rows.forEach((r, ri) => {
      const asked = [].concat(r.unknown === undefined || r.unknown === null ? [] : r.unknown).map(String), fs = h('div', { class: 'chain-fs' }), pre = rows.length > 1 ? 'r' + (ri + 1) + '-' : '';
      const term = (f, dflt) => {
        const fid = String(f.id || pre + dflt), names = dflt === 'result' ? [fid, pre + 'result', 'result'] : [fid], t = { id: fid, term: f, open: names.some(k => asked.indexOf(k) >= 0), fill: null, el: h('div', { id: id + '-' + safeId(fid) }) };
        T.set(fid, t); for (const k of names) ALSO.set(k, t); paint(t); return t.el;
      };
      if (r.title) el.appendChild(h('div', { class: 'chain-h' }, h('span', { class: 'eyebrow', text: r.title })));
      (r.factors || []).forEach((f, i) => { if (i) fs.appendChild(op(f.op || '\u00d7')); fs.appendChild(term(f, 'f' + (i + 1))); });
      el.appendChild(h('div', { class: 'chain-row' }, fs, r.result ? [op('=', 'eq'), term(r.result, 'result')] : null));
    });
    const api = { el: el, term: k => { const t = find(k); return t ? t.el : null; }, checked: () => done };
    // set(id, { value, unit, source, name }): a new value in a term (a control changed); an open slot stays open
    api.set = (k, term) => { const t = find(k); if (!t) return api; t.term = Object.assign({}, t.term, typeof term === 'object' && term ? term : { value: term }); paint(t); return api; };
    api.check = answers => {
      const open = Array.from(T.values()).filter(t => t.open), one = open.length === 1 && (answers === null || typeof answers !== 'object' || (answers.value !== undefined && !T.has('value')));
      const A = one ? { [open[0].id]: answers } : answers || {};
      done = true; el.setAttribute('data-state', 'checked');
      for (const k of Object.keys(A)) { const t = find(k), v = typeof A[k] === 'object' && A[k] ? A[k] : { value: A[k] }; if (t && v.value !== undefined && v.value !== null && v.value !== '') t.fill = Object.assign({ yours: true }, v); }
      let more = null; if (typeof o.onCheck === 'function') { try { more = o.onCheck(one ? answers : A, api); } catch (e) { console.error(e); } }
      if (more && typeof more === 'object') for (const k of Object.keys(more)) { const t = find(k); if (t && more[k]) { if (t.fill) Object.assign(t.fill, more[k]); else if (t.open) t.fill = Object.assign({ yours: false }, more[k]); else t.term = Object.assign({}, t.term, more[k]); } }
      T.forEach(paint);
      return api;
    };
    api.reset = () => { done = false; el.setAttribute('data-state', 'open'); T.forEach(t => { t.fill = null; paint(t); }); return api; };
    const fit = () => { const w = el.clientWidth; if (!w) return; const k = ui.px(1), c = w < 304 * k ? 'stack' : w < 600 * k ? 'sum' : 'line'; if (el.getAttribute('data-cols') !== c) el.setAttribute('data-cols', c); };
    sizeWatch(el, fit); document.addEventListener('bl:stagebudget', fit); ui.onLeave(() => document.removeEventListener('bl:stagebudget', fit));
    frame(fit);
    return api;
  };

  // choice({ id, label, labelledBy, options: [{ id, body, key }], onPick, value, check }) -> { el, value, pick(id), mark(correct, picked, explainId),
  // reset() }: one answer out of several, as a radio group of rows at least 48 px high that wrap their words. The chosen row has a
  // filled key and the word "Chosen"; the arrow keys, Home and End move the choice. check is the page's Check button: Enter on the
  // chosen row moves the focus to it, so the ring stands on what comes next and never doubles as the mark of the choice.
  // mark(correct, picked, explainId) (correct: an id or a list) says "Your answer" and "Correct answer" in words and an icon,
  // sets aria-disabled (never disabled) on every row, and names the explanation (aria-describedby). body is a text or a node.
  ui.choice = function (o) {
    o = o || {};
    const id = o.id || uid('choice'), byId = typeof o.label === 'object' && o.label && o.label.id ? o.label.id : o.labelledBy || null;
    let val = o.value === undefined ? null : o.value, marked = false, last = null;
    const same = (a, b) => a !== null && b !== null && String(a) === String(b);
    const el = h('div', { class: 'opts ui-opts', id: id, role: 'radiogroup', 'aria-labelledby': byId, 'aria-label': byId ? null : String(o.label || 'Answers') });
    const R = (o.options || []).map((p, i) => {
      const say = h('span', { class: 'opt-say' }), body = h('span', { class: 'opt-body' }, p.body && p.body.nodeType ? p.body : String(p.body === undefined || p.body === null ? '' : p.body));
      const row = h('div', { class: 'opt', id: id + '-' + safeId(p.id), role: 'radio', 'aria-checked': 'false', tabindex: '-1', 'data-v': String(p.id) }, h('span', { class: 'key', text: p.key || 'ABCDEFGHIJ'.charAt(i) }), body, say);
      row.addEventListener('click', () => { if (!marked) { pick(p.id, true); row.focus({ preventScroll: true }); } });
      el.appendChild(row);
      return { id: p.id, row: row, say: say };
    });
    const put = (r, icon, word) => { BL.clear(r.say); if (!word) return; if (icon) r.say.appendChild(ui.icon(icon, { size: 16, stroke: 2.2 })); r.say.appendChild(h('span', { text: word })); };
    const stop = r => { for (const x of R) x.row.tabIndex = x === r ? 0 : -1; };
    function paint() {
      const cur = R.find(r => same(r.id, val)) || null;
      for (const r of R) { const on = r === cur; r.row.setAttribute('aria-checked', String(on)); if (!marked) { r.row.className = 'opt'; r.row.removeAttribute('aria-disabled'); put(r, null, on ? 'Chosen' : ''); } }
      stop(cur || R[0]);
    }
    function pick(v, fire) { if (marked || !R.some(r => same(r.id, v)) && v !== null) return; const moved = !same(v, val); val = v; paint(); if (fire && moved && typeof o.onPick === 'function') o.onPick(val, api); }
    el.addEventListener('keydown', ev => {
      const i = R.findIndex(r => r.row === (ev.target.closest && ev.target.closest('.opt'))); if (i < 0 || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const k = ev.key, n = R.length; let j = -1;
      if (k === 'ArrowDown' || k === 'ArrowRight') j = (i + 1) % n; else if (k === 'ArrowUp' || k === 'ArrowLeft') j = (i - 1 + n) % n; else if (k === 'Home') j = 0; else if (k === 'End') j = n - 1;
      if (j >= 0) { ev.preventDefault(); pick(R[j].id, true); if (marked) stop(R[j]); R[j].row.focus(); return; }
      if (k === ' ') { ev.preventDefault(); pick(R[i].id, true); return; }
      if (k === 'Enter') { ev.preventDefault(); if (marked) return; if (!same(val, R[i].id)) pick(R[i].id, true); const b = typeof o.check === 'function' ? o.check() : o.check; if (b && b.focus) b.focus(); }
    });
    const api = { el: el, pick: v => pick(v, true), marked: () => last };
    api.mark = (correct, picked, explainId) => {
      const right = [].concat(correct === undefined ? [] : correct); if (picked !== undefined) val = picked;
      marked = true; last = { correct: right, picked: val };
      el.setAttribute('aria-disabled', 'true'); if (explainId) el.setAttribute('aria-describedby', explainId); else el.removeAttribute('aria-describedby');
      paint();
      for (const r of R) {
        const ok = right.some(x => same(x, r.id)), mine = same(r.id, val);
        r.row.className = 'opt ' + (ok ? 'right' : mine ? 'wrong' : 'rest'); r.row.setAttribute('aria-disabled', 'true');
        put(r, ok ? 'check' : mine ? 'close' : null, ok && mine ? 'Your answer, correct' : ok ? 'Correct answer' : mine ? 'Your answer' : '');
      }
      return api;
    };
    api.reset = () => { marked = false; last = null; val = null; el.removeAttribute('aria-disabled'); el.removeAttribute('aria-describedby'); paint(); return api; };
    Object.defineProperty(api, 'value', { enumerable: true, get: () => val, set: v => pick(v, false) });
    paint();
    return api;
  };

  // arrive(heading, said) -> heading: a part of the page has changed in place (the next question, a finished paper): the focus goes
  // to its heading and the sentence is said once; the same sentence again on the same page says nothing
  ui.arrive = function (head, said) {
    if (!head) return null;
    if (!head.hasAttribute('tabindex')) head.setAttribute('tabindex', '-1');
    try { head.focus(); } catch (e) { /* the sentence is still said */ }
    const t = String(said === undefined || said === null ? '' : said).trim();
    if (t && t !== ARRIVED.said) { ARRIVED.said = t; ui.announce(t); }
    return head;
  };
  // keepFocus(fn) -> what fn returns: runs fn, which builds a part of the page again, and puts the focus back on the element with the
  // same id (an input keeps its caret or its selection). With nothing of that id left the focus is left where it is.
  ui.keepFocus = function (fn) {
    const a = document.activeElement, id = a && a !== document.body ? a.id : ''; let from = null, to = null, dir = 'none';
    if (id) { try { from = a.selectionStart; to = a.selectionEnd; dir = a.selectionDirection || 'none'; } catch (e) { from = null; } }
    const back = () => {
      if (!id) return;
      const b = document.getElementById(id); if (!b || document.activeElement === b) return;
      try { b.focus({ preventScroll: true }); if (from !== null && from !== undefined && b.setSelectionRange) { const n = String(b.value || '').length; b.setSelectionRange(Math.min(from, n), Math.min(to, n), dir); } } catch (e) { /* a kind of input without a caret */ }
    };
    const r = typeof fn === 'function' ? fn() : undefined;
    if (r && typeof r.then === 'function') return r.then(v => { back(); return v; });
    back();
    return r;
  };
  // roving(host, selector, { onActivate, onMove }) -> { items(), current(), to(i), sync(), off() }: many parts, one Tab stop. The arrow keys move
  // (left and up back, right and down on, no wrap), Home and End go to the ends; Enter (and Space) calls onActivate(el, ev). Parts
  // added, taken away, hidden or disabled later (the attributes hidden and disabled) are taken in by themselves.
  ui.roving = function (host, selector, o) {
    o = o || {};
    const items = () => Array.from(host.querySelectorAll(selector)).filter(e => { const x = e.closest('[hidden]'); return !e.disabled && !(x && x !== host && host.contains(x)); });
    let cur = null;
    const sync = () => { const L = items(); if (L.indexOf(cur) < 0) cur = L.find(e => e.getAttribute('tabindex') === '0') || L[0] || null; for (const e of L) { const t = e === cur ? '0' : '-1'; if (e.getAttribute('tabindex') !== t) e.setAttribute('tabindex', t); } return cur; };
    const to = i => { const L = items(); if (!L.length) return null; cur = L[clamp(i, 0, L.length - 1)]; sync(); try { cur.focus(); } catch (e) { /* not in the page */ } if (o.onMove) o.onMove(cur); return cur; };
    const own = t => items().find(e => e === t || e.contains(t)) || null;
    const onKey = ev => {
      const e = own(ev.target); if (!e || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const i = items().indexOf(e), k = ev.key;
      const j = k === 'ArrowRight' || k === 'ArrowDown' ? i + 1 : k === 'ArrowLeft' || k === 'ArrowUp' ? i - 1 : k === 'Home' ? 0 : k === 'End' ? 1e9 : null;
      if (j !== null) { ev.preventDefault(); to(j); return; }
      if ((k === 'Enter' || k === ' ') && o.onActivate) { ev.preventDefault(); o.onActivate(e, ev); }
    };
    const onIn = ev => { const e = own(ev.target); if (e && e !== cur) { cur = e; sync(); } };
    host.addEventListener('keydown', onKey); host.addEventListener('focusin', onIn);
    let mo = null; try { if (window.MutationObserver) { mo = new MutationObserver(sync); mo.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled'] }); } } catch (e) { mo = null; }
    sync();
    return { items: items, current: () => cur, to: to, sync: sync, off() { host.removeEventListener('keydown', onKey); host.removeEventListener('focusin', onIn); if (mo) mo.disconnect(); } };
  };

  // item({ glyph, title, meta, state, action, density, id, desc, level, href, onOpen, snippet, progress, foot, class, titleClass })
  // One item card: Questions, Missions, Challenges, Assignments, search and the tutorials list use it and
  // nothing else. density: 'row' (48 px), 'card' (132 px, the default) or 'feature' (200 px, with the section's lit window).
  // glyph: a section id (its glyph; its lit window on a feature), an icon name, or a node. title: the heading (h<level>, level 3
  // by default); with href it is a link, with onOpen a button (the action happens in place); either is stretched over the
  // whole card. Nothing interactive sits inside it: action (a node, or { label, icon, kind, href, onClick, id }) is a sibling
  // above the stretched link. state: a word and an icon, never colour alone: 'done' | 'due' | 'missed' | 'started' or
  // { word, icon, kind }. meta: a quiet line (text, node or a list joined by " · "); desc: the description; snippet: a line of
  // matched text (search); progress (0..1): a thin bar. Returns the article.
  const ITEM_STATE = { done: ['check', 'Done'], due: ['bolt', 'Due'], missed: ['info', 'Missed'], started: ['play', 'Started'], locked: ['lock', 'Locked'], new: ['star', 'New'] };
  function itemGlyph(g, size, feature) {
    if (!g) return null;
    if (g.nodeType) return g;
    const s = String(g);
    try {
      if (BL.meta && BL.meta(s)) {
        if (feature && BL.litWindow) { const w = BL.litWindow(s, { size: 168 }); w.classList.add('item-lit'); w.setAttribute('aria-hidden', 'true'); return w; }
        if (BL.glyph) { const e = BL.glyph(s, { size: size }); e.classList.add('item-gl'); e.setAttribute('aria-hidden', 'true'); return e; }
      }
      if (ui.ICONS.indexOf(s) >= 0) return ui.icon(s, { size: size > 20 ? 20 : size, class: 'item-ic' });
    } catch (e) { /* no glyph */ }
    return null;
  }
  ui.item = function (o) {
    o = o || {};
    const density = o.density === 'row' || o.density === 'feature' ? o.density : 'card', id = o.id || null;
    const lv = Math.max(2, Math.min(6, +o.level || 3));
    const tid = id ? id + '-t' : uid('item-t');
    let link = null;
    if (o.href) link = h('a', { class: 'item-link', href: String(o.href) }, String(o.title || ''));
    else if (typeof o.onOpen === 'function') { link = h('button', { type: 'button', class: 'item-link' }, String(o.title || '')); link.addEventListener('click', ev => o.onOpen(ev)); }
    const title = h('h' + lv, { class: 'item-title' + (o.titleClass ? ' ' + o.titleClass : ''), id: tid }, link || String(o.title || ''));
    const st = o.state ? (typeof o.state === 'string' ? Object.assign({ kind: o.state }, ITEM_STATE[o.state] ? { icon: ITEM_STATE[o.state][0], word: ITEM_STATE[o.state][1] } : { word: o.state }) : o.state) : null;
    const state = st && (st.word || st.node) ? h('span', { class: 'item-state' + (st.kind ? ' ' + st.kind : '') }, st.icon && ui.ICONS.indexOf(st.icon) >= 0 ? ui.icon(st.icon, { size: 16 }) : null, st.node || null, st.word ? h('span', { text: st.word }) : null) : null;
    const metaKids = o.meta === undefined || o.meta === null || o.meta === '' ? null : Array.isArray(o.meta) ? o.meta.filter(x => x !== null && x !== undefined && x !== '').reduce((a, x, i) => a.concat(i ? [' · ', x] : [x]), []) : o.meta;
    const meta = metaKids ? h('p', { class: 'item-meta' }, metaKids) : null;
    const desc = o.desc ? h('p', { class: 'item-text' }, o.desc.nodeType ? o.desc : String(o.desc)) : null;
    const snip = o.snippet ? h('p', { class: 'item-snippet' }, o.snippet.nodeType ? o.snippet : String(o.snippet)) : null;
    let action = null;
    if (o.action && o.action.nodeType) action = o.action;
    else if (o.action) {
      const A = o.action;
      action = A.href ? h('a', { class: 'btn small' + (A.kind ? ' ' + A.kind : ''), href: A.href, id: A.id || null }, A.icon ? ui.icon(A.icon, { size: 16 }) : null, h('span', { class: 'btn-label', text: A.label || '' }))
        : ui.button({ id: A.id, label: A.label, icon: A.icon, kind: A.kind, size: A.size || 'small', ariaLabel: A.ariaLabel, onClick: A.onClick });
    }
    if (action) action.classList.add('item-action');
    let bar = null;
    if (o.progress !== undefined && o.progress !== null && isFinite(+o.progress)) { bar = h('span', { class: 'bar thin item-bar', role: 'presentation' }, h('i')); bar.firstChild.style.width = Math.round(100 * Math.max(0, Math.min(1, +o.progress))) + '%'; }
    const gl = itemGlyph(o.glyph, density === 'row' ? 24 : 20, density === 'feature');
    const el = h('article', { class: 'item is-' + density + (link ? ' has-link' : '') + (o.class ? ' ' + o.class : ''), id: id, 'data-density': density, 'aria-labelledby': tid });
    if (density === 'row') {
      el.appendChild(gl || h('span', { class: 'item-gl', 'aria-hidden': 'true' }));
      el.appendChild(h('div', { class: 'item-body' }, title, meta, desc, snip, o.body || null));
      el.appendChild(bar || h('span', { class: 'item-bar-none', 'aria-hidden': 'true' }));
      el.appendChild(h('div', { class: 'item-end' }, state, action, o.foot || null));
    } else if (density === 'feature') {
      if (gl) el.appendChild(gl);
      el.appendChild(h('div', { class: 'item-body' }, state, title, desc, snip, o.body || null, bar, h('div', { class: 'item-foot' }, action, meta, o.foot || null)));
    } else {
      el.appendChild(h('div', { class: 'item-top' }, gl, title));
      el.appendChild(h('div', { class: 'item-mid' }, desc, snip, meta, o.body || null, bar));
      el.appendChild(h('div', { class: 'item-foot' }, state || h('span'), action, o.foot || null));
    }
    return el;
  };

  // ================================================================ engagement: stars, celebrations, predictions, the mission dock
  // stars(n, { max, size, id, class }): n of max stars, the earned ones filled; one image with a name for screen readers
  ui.stars = function (n, o) {
    o = o || {};
    const max = o.max || 3, k = Math.max(0, Math.min(max, Math.round(+n || 0)));
    const el = h('span', { class: 'ui-stars' + (k ? ' got' : '') + (o.class ? ' ' + o.class : ''), id: o.id || null, role: 'img', 'aria-label': k + ' of ' + max + (max === 1 ? ' star' : ' stars') });
    for (let i = 0; i < max; i++) el.appendChild(ui.icon(i < k ? 'star-fill' : 'star', { size: o.size || 16, class: i < k ? 'on' : null }));
    return el;
  };

  // celebrate(el, 'small' | 'big', { origin }): a quiet success mark on an element, over in about a second. Small: one soft ring.
  // Big: a ring, a slight lift and a brief ring of sparks (from origin, default el), like a flash on a detector. With reduced
  // motion: a static highlight for a moment and nothing that moves.
  ui.celebrate = function (el, kind, o) {
    if (!el || !el.classList) return el;
    const big = kind === 'big', still = reduced(), all = ['ui-cel', 'ui-cel-small', 'ui-cel-big', 'ui-cel-still'];
    el.classList.remove.apply(el.classList, all);
    try { void el.offsetWidth; } catch (e) { /* reading the width restarts the animation in a browser */ }
    el.classList.add('ui-cel', still ? 'ui-cel-still' : big ? 'ui-cel-big' : 'ui-cel-small');
    clearTimeout(el._celT);
    el._celT = setTimeout(() => el.classList.remove.apply(el.classList, all), still ? 1800 : big ? 1300 : 850);
    if (big && !still) sparks((o && o.origin) || el);
    return el;
  };
  function sparks(el) {
    let r = null; try { r = el.getBoundingClientRect(); } catch (e) { r = null; }
    if (!r || !(r.width > 0) || !document.body) return;
    const vw = window.innerWidth || 1280, vh = window.innerHeight || 800;
    const x = Math.max(28, Math.min(vw - 28, r.left + r.width / 2)), y = Math.max(28, Math.min(vh - 28, r.top + Math.min(r.height / 2, 44)));
    const box = h('div', { class: 'ui-sparks', 'aria-hidden': 'true' });
    box.style.left = Math.round(x) + 'px'; box.style.top = Math.round(y) + 'px';
    for (let i = 0; i < 12; i++) { const s = h('i', { class: i % 3 ? null : 'alt' }); s.style.setProperty('--a', (i * 30 + 15) + 'deg'); s.style.setProperty('--d', (i % 2 ? 70 : 0) + 'ms'); box.appendChild(s); }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 1100);
  }

  // predict({ id, prompt, unit, tolerance, relative, format, label, onReveal }): predict, observe, explain. Asks for a number before
  // the run; reveal(actual) then shows how close it was on a small scale, with the tolerance band round the measured value.
  // tolerance is absolute, in the unit, unless relative is true: then it is a fraction of the measured value (0.05 is 5 %; a
  // number above 1 is read as per cent). With no tolerance, 10 % of the measured value. A number typed but not locked in is
  // taken when the result arrives. Returns { el, reveal(actual) -> { predicted, actual, error, rel, ok, level }, reset(), value(), lock(v) }.
  const predictSubs = new Set();
  ui.predict = function (o) {
    o = o || {};
    const id = o.id || uid('predict'), unit = o.unit ? String(o.unit) : '';
    const show = v => (o.format ? o.format(v) : fmt.sig(v, 3));
    const withUnit = v => show(v) + (unit ? (unit === '%' ? ' %' : ' ' + unit) : '');
    const t0 = +o.tolerance, rel = !!o.relative || !(t0 > 0), relTol = o.relative && t0 > 0 ? (t0 > 1 ? t0 / 100 : t0) : 0.1;
    const tolOf = a => (rel ? Math.abs(a) * relTol : t0);
    const input = h('input', { class: 'input num ui-num', id: id + '-input', type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', 'aria-labelledby': id + '-prompt', 'aria-describedby': id + '-result', placeholder: 'Your guess' });
    // the check button is quiet and aria-disabled (never disabled) until the box holds a number; a press then does nothing
    const lockBtn = ui.button({ id: id + '-lock', label: 'Lock in', size: 'small', onClick: () => { if (state !== 'open') unlock(); else if (isFinite(num(input.value))) lock(); else readySync(); } });
    const out = h('div', { class: 'ui-predict-out', id: id + '-result' });     // said through the announcer, not a live region
    const prompt = h('p', { class: 'ui-predict-q', id: id + '-prompt' }, o.prompt && o.prompt.nodeType ? o.prompt : String(o.prompt || 'What do you expect to see?'));
    const el = h('div', { class: 'ui-predict', id: id, 'data-state': 'open', role: 'group', 'aria-labelledby': id + '-kicker' },
      h('div', { class: 'ui-predict-head' }, ui.icon('target', { size: 16 }), h('span', { class: 'ui-predict-kicker', id: id + '-kicker', text: o.label || 'Predict first' })),
      prompt, h('div', { class: 'ui-predict-row' }, h('span', { class: 'ui-numbox wide' }, input, unit ? h('span', { class: 'ui-unit', text: unit }) : null), lockBtn), out);
    let pred = null, state = 'open', counted = false, last = null;
    const setState = s => { state = s; el.setAttribute('data-state', s); readySync(); };
    function readySync() {
      const off = state === 'open' && !isFinite(num(input.value));
      if (off === (lockBtn.getAttribute('aria-disabled') === 'true')) return;
      if (off) lockBtn.setAttribute('aria-disabled', 'true'); else lockBtn.removeAttribute('aria-disabled');
      lockBtn.classList.toggle('quiet', off);
    }
    input.addEventListener('input', readySync); input.addEventListener('change', readySync);
    readySync();
    const note = (cls, kids, so) => { BL.clear(out); out.appendChild(h('p', { class: cls || null }, kids)); ui.announce(out.textContent, so); };
    function lock(v, quiet) {
      const x = v !== undefined ? +v : num(input.value);
      if (!isFinite(x)) { note('ui-predict-hint', 'Type a number first, then lock it in.'); try { input.focus(); } catch (e) { /* ignore */ } return false; }
      pred = x; counted = false; input.value = show(x); input.disabled = true; lockBtn.setLabel('Change'); setState('locked');
      if (!quiet) note('ui-predict-hint', ['Locked in: ', h('b', { text: withUnit(x) }), '. Now run it and see.']);
      try { if (BL.activity) BL.activity.mark('predict'); } catch (e) { /* the streak is a convenience */ }
      return true;
    }
    function unlock() { pred = null; input.disabled = false; lockBtn.setLabel('Lock in'); setState('open'); BL.clear(out); try { input.focus(); } catch (e) { /* ignore */ } }
    input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); lock(); } });
    function scale(p, a, T) {
      let lo = Math.min(p, a - T), hi = Math.max(p, a + T); const pad = (hi - lo) * 0.14 || Math.abs(a) * 0.1 || 1; lo -= pad; hi += pad;
      const at = v => Math.max(0, Math.min(100, 100 * (v - lo) / (hi - lo)));
      const pin = (cls, v, text) => { const x = at(v), i = h('span', { class: 'ui-predict-pin ' + cls + (x < 14 ? ' at-l' : x > 86 ? ' at-r' : '') }, h('i'), h('em', { text: text })); i.style.left = x.toFixed(2) + '%'; return i; };
      const band = h('span', { class: 'ui-predict-band' }); band.style.left = at(a - T).toFixed(2) + '%'; band.style.width = Math.max(0.5, at(a + T) - at(a - T)).toFixed(2) + '%';
      return h('div', { class: 'ui-predict-scale', 'aria-hidden': 'true' }, h('span', { class: 'ui-predict-track' }), band, pin('is-act', a, 'Measured'), pin('is-you', p, 'You'));
    }
    function reveal(actual) {
      const a = +actual;
      if (!isFinite(a)) return null;
      if (pred === null && state === 'open') { const typed = num(input.value); if (isFinite(typed)) lock(typed, true); }
      if (pred === null) {
        note(null, [h('b', { text: 'Measured: ' + withUnit(a) + '. ' }), 'Lock in a prediction before the next run and see how close you get.'], { keep: true, tag: 'predict-' + id });
        return (last = { predicted: null, actual: a, error: null, rel: null, ok: null, level: null });
      }
      const T = tolOf(a), err = pred - a, ae = Math.abs(err), relE = a !== 0 ? ae / Math.abs(a) : (ae === 0 ? 0 : Infinity);
      const level = ae <= T * (1 + 1e-9) ? 'good' : ae <= 2 * T ? 'close' : 'off';
      const alreadySaid = state === 'revealed' && last && last.predicted === pred && last.actual === a;
      setState('revealed'); lockBtn.setLabel('Change'); input.disabled = true;
      const verdict = { good: ['check', 'Well judged', 'good'], close: ['info', 'Close', 'accent'], off: ['warning', 'Some way off', 'warn'] }[level];
      BL.clear(out);
      out.appendChild(h('div', { class: 'ui-predict-verdict is-' + level }, ui.badge(verdict[1], verdict[2] === 'accent' ? 'accent' : verdict[2]), ' ',
        h('span', { class: 'ui-predict-nums' }, 'You said ', h('b', { text: withUnit(pred) }), '; measured ', h('b', { text: withUnit(a) }),
          ae === 0 ? '.' : ': ' + withUnit(ae) + (err > 0 ? ' high' : ' low') + (isFinite(relE) && a !== 0 ? ' (' + fmt.sig(100 * relE, 2) + ' %)' : '') + '.')));
      if (!alreadySaid) ui.announce(out.textContent, { keep: true, tag: 'predict-' + id });
      out.appendChild(scale(pred, a, T));
      out.appendChild(h('div', { class: 'ui-predict-foot' }, h('span', { class: 'ui-predict-hint', text: 'Counted as close within ± ' + withUnit(T) + '.' }),
        ui.button({ id: id + '-again', label: 'Predict again', kind: 'quiet', size: 'small', icon: 'repeat', onClick: () => { api.reset(); try { input.focus(); } catch (e) { /* the card is open again */ } } })));
      last = { predicted: pred, actual: a, error: err, rel: relE, ok: level === 'good', level: level };
      if (!counted) {
        counted = true;
        try {
          let r = BL.store.get('predict', null); if (!r || typeof r !== 'object' || Array.isArray(r)) r = {};
          if (!r.by || typeof r.by !== 'object' || Array.isArray(r.by)) r.by = {};
          r.n = (r.n || 0) + 1; if (level === 'good') r.good = (r.good || 0) + 1;
          const e = r.by[id] || (r.by[id] = { n: 0, good: 0 }); e.n++; if (level === 'good') e.good++; e.t = Date.now();
          const ks = Object.keys(r.by); if (ks.length > 300) { ks.sort((x, y) => (r.by[x].t || 0) - (r.by[y].t || 0)); for (const k of ks.slice(0, ks.length - 300)) delete r.by[k]; }
          BL.store.set('predict', r);
        } catch (e) { /* a record that cannot be kept is not fatal */ }
        if (level === 'good') ui.celebrate(el, 'small');
        for (const f of Array.from(predictSubs)) { try { f(Object.assign({ id: id }, last)); } catch (e) { console.error(e); } }
      }
      if (o.onReveal) { try { o.onReveal(last); } catch (e) { console.error(e); } }
      return last;
    }
    const api = { el: el, reveal: reveal, lock: lock, value: () => pred, state: () => state, last: () => last,
      reset() { pred = null; counted = false; last = null; input.disabled = false; input.value = ''; lockBtn.setLabel('Lock in'); setState('open'); BL.clear(out); } };
    el.predict = api;
    return api;
  };
  // predictMark(chart, guess): a prediction with a place on a chart: the one-point series "Your prediction",
  // drawn as a diamond. guess is { x, y } or [x, y]. With a chart (BL.Chart) it replaces any earlier mark in the chart's data and
  // draws again; a guess that is not a number takes the mark away. Returns the series (or null).
  const PRED_NAME = 'Your prediction';
  ui.predictMark = function (chart, guess) {
    const g = Array.isArray(guess) ? { x: +guess[0], y: +guess[1] } : guess && typeof guess === 'object' ? { x: +guess.x, y: +guess.y } : null;
    const ok = !!(g && isFinite(g.x) && isFinite(g.y));
    const series = ok ? { name: PRED_NAME, pts: [[g.x, g.y]], type: 'line', width: 0, markers: 'diamond', prediction: true } : null;
    if (chart && chart.spec && typeof chart.set === 'function') {
      const sp = Object.assign({}, chart.spec), list = (sp.series || []).filter(x => !(x && (x.prediction || x.name === PRED_NAME)));
      if (series) list.push(series);
      sp.series = list; sp.keepZoom = true;
      try { chart.set(sp); } catch (e) { console.error(e); }
    }
    return series;
  };
  // every prediction scored anywhere: predict.on(fn) -> unsubscribe; predict.stats() -> { n, good }
  ui.predict.on = fn => { if (typeof fn === 'function') predictSubs.add(fn); return () => predictSubs.delete(fn); };
  ui.predict.stats = () => { const r = BL.store.get('predict', null) || {}; return { n: r.n || 0, good: r.good || 0 }; };

  // The missions: their results in words, their cards, their stars and the strip of a mission under way (missionDock, further down).
  const LEVEL = { 1: 'Level 1', 2: 'Level 2', 3: 'Level 3' };
  const missionResult = r => {
    if (!r) return '';
    const v = r.value === null || r.value === undefined || r.value === '' ? '' : typeof r.value === 'number' ? fmt.sig(r.value, 3) + (r.unit ? (r.unit === '%' ? ' %' : ' ' + r.unit) : '') : String(r.value) + (r.unit ? ' ' + r.unit : '');
    return r.note ? r.note + (v ? ': ' + v : '') : v ? 'Result: ' + v : 'Goal met';
  };
  ui.missionResult = missionResult;
  // "2 of 3 steps taken": the steps the trainee took in the run (a completion ticks none; only BL.missions.step does)
  const stepsTaken = (m, st) => st.steps.filter(Boolean).length + ' of ' + m.steps.length + ' steps taken';
  ui.missionStepsTaken = stepsTaken;
  const sectionTitle = sid => { const s = (BL.sections ? BL.sections(null, true) : []).find(x => x.id === sid); return s ? s.title : sid; };
  // missionCard(m, { idPrefix, primary, context, onStart, link }): one mission as an item card (ui.item): its level and goal, the
  // stars and a word for its state, the best result and a button. The title links to the mission's lab (link: false, inside that
  // lab's own mission list, leaves it plain). A mission that runs on its own (auto) links to its page from its button instead.
  ui.missionCard = function (m, o) {
    o = o || {};
    const M = BL.missions, s = M.state(m.id), pre = o.idPrefix || 'mission', bid = pre + '-go-' + safeId(m.id);
    const running = s.active && !s.result;
    let btn;
    if (m.auto) btn = h('a', { class: 'btn small' + (o.primary ? ' primary' : ''), href: '#' + m.section, id: bid }, ui.icon('arrow-right', { size: 16 }), h('span', { class: 'btn-label', text: 'Open ' + sectionTitle(m.section) }));
    else btn = ui.button({ id: bid, size: 'small', kind: o.primary || running ? 'primary' : null, icon: running ? 'arrow-right' : s.done ? 'repeat' : 'play',
      label: running ? 'Resume' : s.done ? (s.stars < 3 && m.stars.length > s.stars ? 'Try for more stars' : 'Play again') : s.started ? 'Start again' : 'Start',
      onClick: () => { if (o.onStart) o.onStart(m); if (running) BL.go(m.section + (m.preset ? '-' + m.preset : '')); else M.start(m.id); } });
    const prog = !s.done && s.progress > 0 ? h('div', { class: 'ms-card-prog' }, h('span', { class: 'bar', role: 'presentation' }, h('i')), h('span', { class: 'ms-count', text: s.note || Math.round(100 * s.progress) + '%' })) : null;
    if (prog) prog.firstChild.firstChild.style.width = Math.round(100 * s.progress) + '%';
    // a finished run held in the record (not a replay begun and left): which steps the trainee took, in words and as dots ("2 of 3 steps taken")
    const taken = m.steps.length && s.result ? stepsTaken(m, s) : null;
    const stepsLine = taken ? h('div', { class: 'ms-card-prog ms-card-steps' }, h('span', { class: 'ms-card-best', text: taken }),
      h('span', { class: 'ms-dots', 'aria-hidden': 'true' }, m.steps.map((t, i) => h('i', { class: s.steps[i] ? 'on' : null })))) : null;
    const best = s.best && (s.best.value !== null || s.best.note) ? h('p', { class: 'ms-card-best', text: 'Best: ' + missionResult(s.best) }) : null;
    const word = s.done ? { kind: 'done', icon: 'check', word: 'Done' } : running ? { kind: 'due', icon: 'play', word: 'Under way' } : s.started ? { kind: 'started', icon: 'play', word: 'Started' } : null;
    const state = { kind: word ? word.kind : null, word: word ? word.word : null, icon: word ? word.icon : null, node: ui.stars(s.stars, { size: 14 }) };
    const card = ui.item({ density: 'card', id: pre + '-card-' + safeId(m.id), level: o.level || 4, glyph: BL.meta && BL.meta(m.section) ? m.section : 'flag', title: m.title, titleClass: 'ms-card-t',
      href: o.link === false || m.auto ? null : '#' + m.section, desc: m.goal ? h('span', { class: 'ms-card-g', text: m.goal }) : null,
      meta: [(o.context ? o.context + ' · ' : '') + LEVEL[m.level]], body: [prog, stepsLine, best].filter(Boolean), state: state, action: btn,
      class: 'ms-card' + (s.done ? ' is-done' : '') + (s.active ? ' is-active' : '') });
    card.setAttribute('data-mission', m.id);
    return card;
  };
  // missionStrip(section, { id }): the missions of a learning page (they count by themselves) as one quiet line of chips with
  // their stars and progress; each chip leads to the missions page
  ui.missionStrip = function (section, o) {
    o = o || {};
    const M = BL.missions, list = M ? M.list(section) : [];
    if (!list.length) return null;
    return h('div', { class: 'ms-strip', id: o.id || section + '-mission-strip', role: 'group', 'aria-label': 'Missions on this page' }, h('span', { class: 'ms-kicker' }, ui.icon('flag', { size: 14 }), ' Missions'),
      list.map(m => { const s = M.state(m.id); return h('a', { class: 'ms-chip' + (s.done ? ' is-done' : ''), href: BL.views.missions ? '#missions' : '#' + m.section, title: m.goal || m.title, 'data-mission': m.id },
        ui.stars(s.stars, { size: 12 }), h('span', { text: m.title }), !s.done && s.note ? h('span', { class: 'ms-chip-n', text: s.note }) : null); }));
  };
  // ring(fraction, { size, stroke, label, text, id, class }): a progress ring, one arc on a track, with the number in the middle.
  // The arc grows from nothing when it first appears (not with reduced motion).
  ui.ring = function (f, o) {
    o = o || {};
    const v = Math.max(0, Math.min(1, +f || 0)), size = o.size || 56, sw = o.stroke || (size >= 52 ? 5 : 4), r = (size - sw) / 2 - 0.5, c = 2 * Math.PI * r, mid = size / 2;
    const svg = document.createElementNS(SVGNS, 'svg');
    for (const [k, val] of [['viewBox', '0 0 ' + size + ' ' + size], ['width', size], ['height', size], ['aria-hidden', 'true'], ['focusable', 'false']]) svg.setAttribute(k, String(val));
    const circ = cls => { const e = document.createElementNS(SVGNS, 'circle'); for (const [k, val] of [['cx', mid], ['cy', mid], ['r', r.toFixed(2)], ['fill', 'none'], ['stroke-width', sw], ['class', cls]]) e.setAttribute(k, String(val)); return e; };
    svg.appendChild(circ('ui-ring-track'));
    const arc = circ('ui-ring-arc');
    arc.setAttribute('transform', 'rotate(-90 ' + mid + ' ' + mid + ')'); arc.setAttribute('stroke-linecap', v > 0.004 ? 'round' : 'butt');
    const final = (c * v).toFixed(2) + ' ' + c.toFixed(2);
    if (v > 0.004) { if (!reduced() && o.animate !== false) { arc.setAttribute('stroke-dasharray', '0 ' + c.toFixed(2)); requestAnimationFrame(() => requestAnimationFrame(() => arc.setAttribute('stroke-dasharray', final))); } else arc.setAttribute('stroke-dasharray', final); svg.appendChild(arc); }
    const el = h('span', { class: 'ui-ring' + (o.class ? ' ' + o.class : ''), id: o.id || null, role: 'img', 'aria-label': o.label || Math.round(100 * v) + ' %' }, svg, h('span', { class: 'ui-ring-v', text: o.text !== undefined ? String(o.text) : Math.round(100 * v) + '%' }));
    el.style.width = size + 'px'; el.style.height = size + 'px';
    return el;
  };
  // missionDock(section): the section's missions as the guide strip. Idle, the dock element
  // exists but is hidden, and dock.button (a quiet "Missions 0/4" button, which the workbench puts at the right end of the stage
  // toolbar) opens the mission cards in a sheet. While a mission is active or just done, the dock is one line of 40 px or more (it grows with the text):
  // the kind (a badge), the mission, its place in mono ("1 of 3 steps"), the next step cut to one line, the steps as dots,
  // "Whole step" and a close. "Whole step" opens the goal, the checklist, the stars and the hint as a casework layer under the
  // strip (a bottom sheet on a phone), not a dialog: Escape closes it and the focus goes back to "Whole step". Done, the strip
  // carries data-state="done": a tick and the stars (shown at once; the motion file draws them), the result, the next mission.
  // Ids: -toggle ("Whole step"), -body (the layer), -steps, -step-i, -complete, -stars, -result, -next, -replay, -stop, -open,
  // -btn, -live.
  ui.missionDock = function (section, o) {
    o = o || {};
    const M = BL.missions;
    if (!M || !section || !M.list(section).length) return null;
    const id = o.id || section + '-missions', seq = BL.navSeq;
    const inner = h('div', { class: 'ms-inner' }), live = h('div', { class: 'sr', 'aria-hidden': 'true', id: id + '-live' });     // a record of the last line said; the announcer speaks it
    const dock = h('section', { class: 'ms-dock guide', id: id, 'data-section': section, hidden: true }, inner, live);
    const btn = ui.button({ id: id + '-btn', label: 'Missions', icon: 'flag', kind: 'quiet', size: 'small', class: 'ms-tool' });
    btn.setAttribute('aria-haspopup', 'dialog');
    let open = null, raf = 0, sheet = null, cheer = null, off = null, twin = false, offLayer = null, giveFocus = false;
    const secTitle = sectionTitle;
    const say = (t, so) => { live.textContent = t; if (t) ui.announce(t, so); };
    const current = () => { const a = M.active(), m = a ? M.get(a) : null; return m && m.section === section ? m : null; };
    const go = m => { M.start(m.id); };
    const starsWhy = (m, got) => h('ul', { class: 'ms-crit' }, m.stars.map((t, i) => h('li', { class: got > i ? 'on' : null },
      h('span', { class: 'ms-crit-tick', 'aria-hidden': 'true' }, got > i ? ui.icon('check', { size: 13, stroke: 2.6 }) : null), ui.stars(i + 1, { max: i + 1, size: 13 }), h('span', { text: t }))));
    // in the page the bar already has the Start button, so no card repeats it as a primary; in a sheet the first open one leads
    function cards(list, inSheet) {
      const firstOpen = inSheet ? list.find(m => !M.state(m.id).done) : null;
      return h('div', { class: 'ms-list items cards', id: id + '-list' }, list.map(m => ui.missionCard(m, { idPrefix: id, primary: m === firstOpen, link: false })));
    }
    // pid: the id prefix; the sheet uses its own, so the strip and the sheet never hold the same ids twice
    function detail(m, st, pid, withStop) {
      return h('div', { class: 'ms-detail' },
        h('div', { class: 'ms-col' }, m.goal ? h('p', { class: 'ms-goal' }, h('b', { text: 'Goal. ' }), m.goal) : null,
          m.steps.length ? h('ol', { class: 'ms-steps', id: pid + '-steps', 'aria-label': 'Steps' }, m.steps.map((t, i) => h('li', { class: st.steps[i] ? 'on' : null, id: pid + '-step-' + i },
            h('span', { class: 'ms-tick', 'aria-hidden': 'true' }, st.steps[i] ? ui.icon('check', { size: 14, stroke: 2.6 }) : h('span', { text: String(i + 1) })), h('span', { text: t }), h('span', { class: 'sr', text: st.steps[i] ? ' (done)' : ' (to do)' })))) : null,
          st.note ? h('p', { class: 'ms-note', id: pid + '-note', text: st.note }) : null),
        h('div', { class: 'ms-col' }, m.stars.length ? h('div', { class: 'ms-sub' }, h('div', { class: 'ms-kicker', text: 'Stars' }), starsWhy(m, st.stars)) : null,
          m.hint ? ui.disclosure('A hint', h('p', { text: m.hint }), { id: pid + '-hint', class: 'ms-hint' }) : null,
          withStop ? h('div', { class: 'ms-row' }, stopButton(pid)) : null));
    }
    const stopButton = pid => ui.button({ id: pid + '-stop', label: 'Stop', kind: 'quiet', size: 'small', icon: 'close', title: 'Stop this mission', onClick: () => { M.stop(); } });
    const learnOf = m => m.learn ? String(m.learn).replace(/^\s*why\s*:\s*/i, '') : '';
    const doneKicker = (r, st) => r.stars === 3 ? 'Full marks' : r.stars + ' of 3 stars' + (st.stars > r.stars ? ' (your best is ' + st.stars + ')' : '');
    // in the strip (inStrip) Next mission is a plain button: the stage keeps the page's one primary
    function doneActions(m, st, pid, inStrip) {
      const r = st.result, nx = M.next(m.id);
      return [nx ? ui.button({ id: pid + '-next', label: 'Next mission: ' + nx.title + (nx.section !== section ? ' (' + secTitle(nx.section) + ')' : ''), kind: inStrip ? null : 'primary', size: 'small', icon: 'arrow-right', onClick: () => go(nx) }) : null,
        r.stars < 3 && m.stars.length > r.stars ? ui.button({ id: pid + '-replay', label: 'Try for ' + (r.stars + 1) + ' stars', size: 'small', icon: 'repeat', onClick: () => go(m) }) : null,
        ui.button({ id: pid + '-close', label: nx ? 'Not now' : 'Close', kind: 'quiet', size: 'small', onClick: () => { M.stop(); } })];
    }
    // the reasons: which steps were taken, why the stars were given, and why it matters
    function doneBody(m, st, pid) {
      const learn = learnOf(m);
      const taken = m.steps.length ? h('div', { class: 'ms-sub' }, h('div', { class: 'ms-kicker', id: pid + '-steps-taken', text: stepsTaken(m, st) }),
        h('ol', { class: 'ms-steps', id: pid + '-steps', 'aria-label': 'Steps' }, m.steps.map((t, i) => h('li', { class: st.steps[i] ? 'on' : null, id: pid + '-step-' + i },
          h('span', { class: 'ms-tick', 'aria-hidden': 'true' }, st.steps[i] ? ui.icon('check', { size: 14, stroke: 2.6 }) : h('span', { text: String(i + 1) })), h('span', { text: t }), h('span', { class: 'sr', text: st.steps[i] ? ' (taken)' : ' (not taken)' }))))) : null;
      return h('div', { class: 'ms-complete ms-complete-more' }, taken, m.stars.length ? starsWhy(m, st.result.stars) : null, learn ? ui.callout('note', h('p', { text: learn }), { title: 'Why it matters', id: pid + '-learn' }) : null);
    }
    // in the sheet: the whole result card
    function complete(m, st, pid) {
      const r = st.result;
      return h('div', { class: 'ms-complete', id: pid + '-complete' },
        h('div', { class: 'ms-complete-head' }, ui.stars(r.stars, { size: 30, id: pid + '-stars', class: 'ms-bigstars' }), h('div', { class: 'ms-complete-text' }, h('div', { class: 'ms-kicker', text: doneKicker(r, st) }),
          h('p', { class: 'ms-result', id: pid + '-result', text: missionResult(r) }))),
        doneBody(m, st, pid), h('div', { class: 'ms-row' }, doneActions(m, st, pid)));
    }
    function content(list, cur, st, inSheet) {
      if (inSheet) return cur && st.result ? complete(cur, st, id + '-sh') : cur ? detail(cur, st, id + '-sh', true) : cards(list, true);
      return cur && st.result ? doneBody(cur, st, id) : cur ? detail(cur, st, id, false) : cards(list, false);
    }
    function openSheet() {
      if (!sheet) sheet = ui.modal({ id: id + '-sheet', title: '', sheet: true, class: 'ms-sheet', onClose: () => { sheetBody = null; render(); } });
      sheetBody = h('div', { class: 'ms-sheet-body' });
      BL.clear(sheet.body); sheet.body.appendChild(sheetBody);
      sheet.open(); render(); return current();
    }
    btn.addEventListener('click', () => { if (sheet && sheet.isOpen) return; openSheet(); });
    let sheetBody = null;
    // the whole step: open or closed; Escape (the layer) closes it and the focus goes back to "Whole step"
    function setOpen(v, focusBack) { open = !!v; giveFocus = !!focusBack; render(); }
    // lend the button (see render): to the toolbar's end group; when the page emptied it, the workbench's own end group is put
    // back (what the page had put in it went with the page's tools), so the toolbar's fold, scroll padding and Missions word see
    // it. With no toolbar in the dock's page, to the page head's eyebrow (as calmL2.missionsToHead), else to a holder (#<id>-lent,
    // no strip) just before the dock. The button keeps its id, its class and its sheet.
    function lend() {
      const page = dock.closest('.wrap') || dock.parentNode, tb = page && page.querySelector('.wb-toolbar');
      let to = tb ? tb.querySelector('.wb-toolbar-end') : null;
      if (tb && !to) {
        to = KIT_END.get(tb) || null;
        if (to) { for (const c of Array.from(to.children)) if (c !== btn) c.remove(); }
        else to = h('div', { class: 'wb-toolbar-end', id: tb.id ? tb.id + '-end' : id + '-toolbar-end' });
        tb.appendChild(to);
      }
      const eb = !tb && page ? page.querySelector('header .wb-eyebrow') : null;
      if (!to && eb) { eb.classList.add('has-tool'); to = eb; }
      btn.setAttribute('data-lent', '');
      if (to) { if (btn.parentNode !== to) to.appendChild(btn); if (lent && lent.isConnected) lent.remove(); return; }
      if (!lent) lent = h('div', { class: 'ms-lent', id: id + '-lent' });
      const at = dock.parentNode && dock.parentNode.classList && dock.parentNode.classList.contains('wb-guide') ? dock.parentNode : dock;
      if (at.parentNode && lent.nextSibling !== at) at.parentNode.insertBefore(lent, at);
      if (btn.parentNode !== lent) lent.appendChild(btn);
    }
    let lent = null;
    function render() {
      raf = 0;
      if (!dock.isConnected && BL.navSeq !== seq && dock._seen) { if (off) off(); return; }
      if (dock.isConnected) dock._seen = true;
      const ae = document.activeElement, keepId = ae && ae !== document.body && dock.contains(ae) ? ae.id : null;   // focus inside the dock survives the re-render
      const list = M.list(section);
      if (offLayer) { offLayer(); offLayer = null; }
      if (!list.length) { BL.clear(inner); dock.hidden = true; btn.hidden = true; syncGuideSlot(dock.parentNode); return; }
      btn.hidden = twin;
      const cur = current(), st = cur ? M.state(cur.id) : null, sum = M.summary(list), runDone = !!(st && st.result);
      // no idle line: idle, the missions are the toolbar's "Missions n/m". A page that empties its stage toolbar (and with it
      // the end group that held the button) or mounts the dock with no toolbar loses that way in, so the same button is lent:
      // to the end of the toolbar of the dock's own page when it has one, else to a holder just before the dock
      const orphan = dock.isConnected && (!btn.isConnected || btn.hasAttribute('data-lent'));
      if (orphan && !twin) lend();
      dock._orphan = orphan;
      dock.hidden = !cur || twin;
      // the word and the count apart: a toolbar short of room drops the word (kept as hidden text), never the count
      const msN = sum.done + '/' + sum.total;
      if (btn.textContent !== 'Missions ' + msN) { btn.setLabel(''); const lb = btn.querySelector('.btn-label'); if (lb) { lb.appendChild(h('span', { class: 'ms-word', 'data-v4-allow-clip': '', text: 'Missions' })); lb.appendChild(document.createTextNode(' ')); lb.appendChild(h('span', { class: 'ms-n', text: msN })); } }
      btn.title = sum.done + ' of ' + sum.total + ' missions done in this section';
      if (open === null) open = false;
      if (!cur) open = false;
      BL.clear(inner);
      dock.className = 'ms-dock guide' + (cur ? (runDone ? ' is-done' : ' is-active') : '') + (open ? ' is-open' : '');
      if (cur) dock.setAttribute('data-state', runDone ? 'done' : 'active'); else dock.removeAttribute('data-state');
      const title = cur ? cur.title : '';
      const line = h('div', { class: 'ms-bar', id: cur && runDone ? id + '-complete' : null });
      if (cur) {
        line.appendChild(h('span', { class: 'ms-ic', 'aria-hidden': 'true' }, ui.icon(runDone ? 'check' : 'flag', { size: 18, stroke: runDone ? 2.4 : 1.8, class: runDone ? 'ms-done-tick' : null })));
        line.appendChild(h('span', { class: 'chip ms-badge', text: 'Mission' }));
        line.appendChild(h('h3', { class: 'ms-title t', id: id + '-title', 'data-v4-allow-clip': 'cut to one line; Whole step has it all', title: title, text: title }));
        if (!runDone) {
          const nTaken = st.steps.filter(Boolean).length;
          line.appendChild(h('span', { class: 'at ms-count', text: cur.steps.length ? nTaken + ' of ' + cur.steps.length + ' steps' : (st.note || (st.progress > 0 ? Math.round(100 * st.progress) + '%' : 'Under way')) }));
          const nextI = cur.steps.length ? st.steps.findIndex(x => !x) : -1;
          const sayText = nextI >= 0 ? cur.steps[nextI] : cur.goal || '';
          line.appendChild(h('p', { class: 'say', 'data-v4-allow-clip': 'cut to one line; Whole step has it all', title: sayText || null }, nextI >= 0 ? h('b', { text: 'Next: ' }) : null, sayText));
          if (cur.steps.length) line.appendChild(h('span', { class: 'dots', role: 'img', 'aria-label': 'Steps: ' + nTaken + ' of ' + cur.steps.length + ' done' }, cur.steps.map((s, i) => h('i', { class: st.steps[i] ? 'done' : i === nextI ? 'now' : null }))));
          else { const pb = h('span', { class: 'ms-prog', role: 'progressbar', 'aria-label': 'Mission progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(100 * st.progress)) }, h('i')); pb.firstChild.style.width = Math.round(100 * st.progress) + '%'; line.appendChild(pb); }
        } else {
          line.appendChild(h('span', { class: 'ms-kicker at', text: doneKicker(st.result, st) }));
          line.appendChild(ui.stars(st.result.stars, { size: 18, id: id + '-stars', class: 'ms-bigstars' + (cheer && cheer.kind === 'done' && !reduced() ? ' pop' : '') }));
          line.appendChild(h('p', { class: 'say ms-result', 'data-v4-allow-clip': 'cut to one line; Why has it all', id: id + '-result', title: missionResult(st.result), text: missionResult(st.result) }));
          for (const b of doneActions(cur, st, id, true)) if (b && b.id !== id + '-close') line.appendChild(b);
        }
        const tog = ui.button({ id: id + '-toggle', label: runDone ? 'Why' : 'Whole step', size: 'small', onClick: () => setOpen(!open, false) });
        tog.setAttribute('aria-expanded', String(!!open)); tog.setAttribute('aria-controls', id + '-body');
        line.appendChild(tog);
        line.appendChild(runDone ? ui.button({ id: id + '-close', icon: 'close', kind: 'quiet', size: 'small', class: 'x', ariaLabel: 'Close the finished mission', onClick: () => { M.stop(); } })
          : ui.button({ id: id + '-stop', icon: 'close', kind: 'quiet', size: 'small', class: 'x', ariaLabel: 'Stop this mission', onClick: () => { M.stop(); } }));
      }
      inner.appendChild(line);
      // the older phone button: its id is kept (it opens the missions sheet), but the strip itself now fits a phone in two rows
      const ph = h('button', { type: 'button', class: 'ms-phone', id: id + '-open', 'aria-haspopup': 'dialog', hidden: true }, h('span', { text: 'Missions' }));
      ph.addEventListener('click', openSheet);
      inner.appendChild(ph);
      // the whole step: a casework layer under the strip
      const stepH = cur ? h('div', { class: 'ms-step-h' }, h('p', { class: 'eyebrow ms-kicker' }, h('span', { text: runDone ? 'Mission complete' : 'Mission' }), h('span', { 'aria-hidden': 'true', text: '·' }), h('span', { text: LEVEL[cur.level] })),
        h('h4', { class: 'ms-step-title', id: id + '-body-title', text: title }),
        ui.button({ id: id + '-body-close', icon: 'close', kind: 'quiet', size: 'small', ariaLabel: 'Close the whole step', onClick: () => setOpen(false, true) })) : null;
      let prog = null;
      if (cur && !runDone) { prog = h('span', { class: 'ms-prog', role: 'progressbar', 'aria-label': 'Mission progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(100 * st.progress)) }, h('i')); prog.firstChild.style.width = Math.round(100 * st.progress) + '%'; }
      const body = h('section', { class: 'ms-body ms-step casework', 'data-v4-allow-clip': 'scrolls on its own', id: id + '-body', hidden: !open, 'aria-labelledby': cur ? id + '-body-title' : null }, stepH, prog && cur.steps.length ? prog : null);
      const inSheet = !!(sheet && sheet.isOpen && sheetBody);
      if (!inSheet) body.appendChild(content(list, cur, st));
      if (cur && !runDone) body.appendChild(h('div', { class: 'ms-step-foot' }, h('span', { class: 'ms-count', text: cur.steps.length ? stepsTaken(cur, st).replace(' taken', ' done') : 'Under way' }),
        h('span', { class: 'end' }, ui.button({ id: id + '-body-done', label: 'Back to the lab', size: 'small', onClick: () => setOpen(false, true) }))));
      inner.appendChild(body);
      if (open && cur && dock.isConnected) offLayer = ui.layers.push(body, { kind: 'step', close: why => setOpen(false, why === 'escape' || why === 'button') });
      if (inSheet) {
        BL.clear(sheetBody); sheetBody.appendChild(content(list, cur, st, true));
        const tt = document.getElementById(id + '-sheet-title'); if (tt) tt.textContent = cur ? (runDone ? 'Mission complete' : cur.title) : 'Missions: ' + secTitle(section);
      }
      syncGuideSlot(dock.parentNode);
      if (giveFocus) { giveFocus = false; const t = document.getElementById(id + '-toggle'); if (t) { try { t.focus(); } catch (e) { /* ignore */ } } }
      else if (keepId !== null && ae && !ae.isConnected) { const again = keepId ? document.getElementById(keepId) : null; const to = again && again.offsetParent !== null ? again : btn.isConnected && !btn.hidden ? btn : null; if (to && to.focus) to.focus(); }
      if (cheer) {
        const c = cheer; cheer = null;
        // a small celebration only for a first completed run or a goal met for the first time (the complete
        // event's first or better); a replay that meets no new goal and a step show their tick and nothing more
        if (c.kind === 'done' && c.first) ui.celebrate(line, 'small');
      }
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(render); };
    off = M.on(ev => {
      if (!dock.isConnected) { if (BL.navSeq !== seq) off(); return; }
      const mine = !!(ev.mission && ev.mission.section === section);
      if (!mine && ev.type !== 'start' && ev.type !== 'stop' && ev.type !== 'reset') return;
      if (ev.type === 'complete' && mine) { cheer = { kind: 'done', first: !!(ev.first || ev.better) }; say('Mission complete: ' + ev.mission.title + '. ' + ev.stars + ' of 3 stars.', { keep: true, tag: 'mission' }); }
      if (ev.type === 'step' && mine) say('Step done: ' + (ev.mission.steps[ev.index] || ''));
      if (ev.type === 'start' || ev.type === 'stop') open = false;
      if (ev.type === 'start' && mine && sheet && sheet.isOpen) { try { sheet.close(); } catch (e) { /* the strip shows anyway */ } }
      schedule();
    });
    ui.onLeave(off);
    // one dock per section on a page: a second workbench of the same section (a page built of tabs) shows none
    requestAnimationFrame(() => { if (!dock.isConnected) return; if (!btn.isConnected) render(); const all = Array.from(document.querySelectorAll('.ms-dock[data-section="' + section + '"]')).filter(x => x.isConnected); if (all.length > 1 && all[0] !== dock) { twin = true; dock.hidden = true; btn.hidden = true; if (off) off(); syncGuideSlot(dock.parentNode); } });
    dock.render = render; dock.openSheet = openSheet; dock.button = btn; dock.setOpen = setOpen;
    render();
    return dock;
  };
  // the guide slot of a workbench shows only while something in it shows
  function syncGuideSlot(slot) {
    if (!slot || !slot.children) return;
    if (slot.classList && slot.classList.contains('wb-guide')) { const any = Array.from(slot.children).some(c => !c.hidden); if (slot.hidden === any) slot.hidden = !any; }
    // a strip is named by its title while it has one (an idle strip holds none, and names no missing id)
    for (const c of Array.from(slot.children)) {
      if (!c.id || c.localName !== 'section' || !c.matches('.ms-dock, .tut-guide')) continue;
      const t = c.querySelector('[id="' + c.id + '-title"]');
      if (t) { if (c.getAttribute('aria-labelledby') !== t.id) c.setAttribute('aria-labelledby', t.id); } else if (c.hasAttribute('aria-labelledby')) c.removeAttribute('aria-labelledby');
    }
  }

  // guide: a tutorial step that sends the trainee to a lab rides in that lab's guide strip.
  //   guide.set({ lab, id, title, n, of, body, action, kind, tutorial, prev, onLeave })   the step; lab is the section it shows on
  //   (next is taken as another name for action, and onClick for run)
  //   guide.clear()      no step;   guide.current() -> the step or null
  // Every change is told as the event "bl:guide" on document (detail: the step or null). body is the whole step (text or a node);
  // action { label, run } its main button (the next step); prev { label, run } the step before; onLeave() what "Leave" does
  // (else guide.clear()). kind is the badge word ("Tutorial" unless given). The step stays across pages until it is cleared.
  let GUIDE = null;
  const guideFire = () => { try { document.dispatchEvent(new CustomEvent('bl:guide', { detail: GUIDE })); } catch (e) { /* an old browser: the strip renders on the next page */ } };
  ui.guide = {
    set(o) { o = o || {}; GUIDE = Object.assign({ kind: 'Tutorial' }, o, { lab: o.lab ? String(o.lab) : '', n: +o.n || 1, of: Math.max(+o.of || 1, +o.n || 1) }); guideFire(); return GUIDE; },
    clear() { if (!GUIDE) return; GUIDE = null; guideFire(); },
    current() { return GUIDE; },
  };
  // guideStrip(section, wbId): the strip of a tutorial step on one workbench; it renders when the step changes and lets go of the
  // event when its page has gone. Ids: <wb>-guide (on the bench bench-guide-strip), -guide-title, -guide-whole (the button), -guide-step (the layer), -guide-leave.
  function guideStrip(section, wid) {
    const gid = wid + (wid === 'bench' ? '-guide-strip' : '-guide'), seq = BL.navSeq;      // on the bench #bench-guide is its own Guide panel
    // the strip is a guide strip (.ms-dock.guide) only while a step for this section is under way; else an empty hidden holder
    const el = h('section', { class: 'tut-guide', id: gid, hidden: true });
    let open = false, offLayer = null, giveFocus = false;
    const textOf = b => !b ? '' : b.nodeType ? (b.textContent || '') : String(b);
    function render() {
      if (offLayer) { offLayer(); offLayer = null; }
      const G = GUIDE, on = !!(G && G.lab && G.lab === section);
      const ae = document.activeElement, keepId = ae && ae !== document.body && el.contains(ae) && ae.id ? ae.id : null;   // the focus survives the re-render
      BL.clear(el);
      el.hidden = !on;
      el.className = on ? 'ms-dock guide tut-guide' : 'tut-guide';
      if (!on) { open = false; el.removeAttribute('data-state'); syncGuideSlot(el.parentNode); return; }
      el.setAttribute('data-state', G.done ? 'done' : 'active');
      const kind = String(G.kind || 'Tutorial'), say = textOf(G.say || G.body).replace(/\s+/g, ' ').trim();
      const leaveLabel = 'Leave the ' + kind.toLowerCase();
      const leave = () => { if (typeof G.onLeave === 'function') { try { G.onLeave(); } catch (e) { console.error(e); } } else ui.guide.clear(); };
      const whole = ui.button({ id: gid + '-whole', label: 'Whole step', size: 'small', onClick: () => { open = !open; render(); } });
      whole.setAttribute('aria-expanded', String(open)); whole.setAttribute('aria-controls', gid + '-step');
      const dots = h('span', { class: 'dots', role: 'img', 'aria-label': 'Steps: step ' + G.n + ' of ' + G.of });
      for (let i = 1; i <= G.of; i++) dots.appendChild(h('i', { class: i < G.n ? 'done' : i === G.n ? 'now' : null }));
      el.appendChild(h('div', { class: 'ms-bar' }, h('span', { class: 'ms-ic', 'aria-hidden': 'true' }, ui.icon('book', { size: 18 })), h('span', { class: 'chip ms-badge', text: kind }),
        h('h3', { class: 'sr', id: gid + '-title', text: kind + ': ' + (G.title || '') }),
        h('span', { class: 'at', text: 'Step ' + G.n + ' of ' + G.of }), h('p', { class: 'say', 'data-v4-allow-clip': 'cut to one line; Whole step has it all', title: say || null }, G.title ? h('b', { text: String(G.title).replace(/\.?$/, '.') + ' ' }) : null, say),
        dots, whole, ui.button({ id: gid + '-leave', icon: 'close', kind: 'quiet', size: 'small', class: 'x', ariaLabel: leaveLabel, onClick: leave })));
      const body = G.body && G.body.nodeType ? G.body : h('div', { class: 'prose' }, String(G.body || '').split(/\n\s*\n/).filter(Boolean).map(p => h('p', { text: p })));
      const close = ui.button({ id: gid + '-step-close', icon: 'close', kind: 'quiet', size: 'small', ariaLabel: 'Close the whole step', onClick: () => { open = false; giveFocus = true; render(); } });
      const act = (a, primary) => a ? ui.button({ id: gid + (primary ? '-step-next' : '-step-prev'), label: a.label || (primary ? 'Next step' : 'Previous step'), kind: primary ? 'primary' : 'quiet', size: 'small', icon: primary ? 'chevron-right' : 'chevron-left', onClick: () => { const f = typeof a.run === 'function' ? a.run : a.onClick; try { if (typeof f === 'function') f(); } catch (e) { console.error(e); } } }) : null;
      const step = h('section', { class: 'ms-step casework', 'data-v4-allow-clip': 'scrolls on its own', id: gid + '-step', hidden: !open, 'aria-labelledby': gid + '-step-title' },
        h('div', { class: 'ms-step-h' }, h('p', { class: 'eyebrow ms-kicker' }, h('span', { text: kind }), G.tutorial ? h('span', { 'aria-hidden': 'true', text: '·' }) : null, G.tutorial ? h('span', { text: String(G.tutorial) }) : null),
          h('h4', { class: 'ms-step-title', id: gid + '-step-title', text: G.title || ('Step ' + G.n) }), close),
        body, h('div', { class: 'ms-step-foot' }, act(G.prev, false), h('span', { class: 'end' }, ui.button({ label: leaveLabel, kind: 'quiet', size: 'small', onClick: leave }), act(G.action || G.next, true))));
      el.appendChild(step);
      if (open && el.isConnected) offLayer = ui.layers.push(step, { kind: 'step', close: why => { open = false; giveFocus = why === 'escape'; render(); } });
      syncGuideSlot(el.parentNode);
      if (giveFocus) { giveFocus = false; const w = document.getElementById(gid + '-whole'); if (w) try { w.focus(); } catch (e) { /* ignore */ } }
      else if (keepId && ae && !ae.isConnected) { const again = document.getElementById(keepId); const to = again && again.getClientRects().length ? again : on ? document.getElementById(gid + '-whole') : null; if (to) try { to.focus(); } catch (e) { /* ignore */ } }
    }
    const offGuide = () => { document.removeEventListener('bl:guide', onGuide); PAGE_OFF.delete(offGuide); };
    const onGuide = () => { if (!el.isConnected && el._seen && BL.navSeq !== seq) { offGuide(); return; } if (el.isConnected) el._seen = true; open = false; render(); };
    document.addEventListener('bl:guide', onGuide);
    PAGE_OFF.add(offGuide);      // the page's change lets it go, whether or not a step was told while the strip was in the page
    el.render = render;
    render();
    return el;
  }

  // ================================================================ the command palette (Ctrl+K or Cmd+K, the "/" key, or the search button)
  // The one search. With src/mods/search.js loaded, its results fill the list, kept in kind order: sections, set-ups, tutorials,
  // lessons, lesson text, question stems. A page that loads no search file lists titles only (paletteItems and paletteFilter).
  const KIND_ORDER = { Action: 0, Section: 0, 'Set-up': 1, Tutorial: 2, Lesson: 3, Module: 3, 'Lesson text': 4, Question: 5 };
  // more rows from other packages: palette.addSource(fn) (fn() gives { kind, title, sub, route } rows), palette.addAction({ id,
  // label, keys, run }) (a row that runs instead of opening a page) and palette.setPreview(fn) (fn(row) hears the active row)
  const PAL_SRC = [], PAL_ACT = [];
  let palPreview = null;
  function palExtra() {
    const out = [];
    for (const a of PAL_ACT) out.push({ kind: 'Action', title: a.label, sub: a.keys || '', route: 'action-' + a.id, run: a.run });
    for (const fn of PAL_SRC) { try { for (const r of fn() || []) if (r && r.title && r.route) out.push({ kind: r.kind || 'Section', title: String(r.title), sub: r.sub || '', route: String(r.route) }); } catch (e) { console.error(e); } }
    return out;
  }
  ui.paletteItems = function () {
    const out = [], gname = {}, secs = BL.sections ? BL.sections(null, true) : [];
    for (const g of BL.GROUPS || []) gname[g[0]] = g[1];
    for (const s of secs) if (BL.views[s.id]) out.push({ kind: 'Section', title: s.title, sub: gname[s.group] || '', route: s.id });
    for (const v of Object.keys(BL.PRESETS || {})) {
      if (!BL.views[v]) continue;
      const sec = secs.find(s => s.id === v);
      for (const p of BL.PRESETS[v]) if (!p.hidden) out.push({ kind: 'Set-up', title: p.title, sub: sec ? sec.title : v, route: v + '-' + p.id });
    }
    if (BL.views.tutorial) for (const t of BL.TUTORIALS || []) out.push({ kind: 'Tutorial', title: t.title, sub: t.minutes ? t.minutes + ' min' : '', route: 'tutorial-' + t.id });
    const area = {}; for (const a of BL.AREAS || []) area[a[0]] = a[1];
    if (BL.views.module) for (const m of BL.MODULES || []) out.push({ kind: 'Lesson', title: m.title, sub: area[m.area] || '', route: 'module-' + m.id });
    for (const r of palExtra()) out.push(r);
    return out.filter(x => /^[a-z]+(-[a-z0-9-]+)?$/.test(x.route));
  };
  // score of an item against a query: 0 means no match; every word of the query must appear somewhere
  ui.paletteScore = function (it, q) {
    const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return 1 + (3 - (KIND_ORDER[it.kind] || 0));
    const t = it.title.toLowerCase(), hay = (t + ' ' + it.sub + ' ' + it.kind + ' ' + it.route).toLowerCase();
    let s = 0;
    for (const w of words) {
      if (hay.indexOf(w) < 0) return 0;
      const ti = t.indexOf(w);
      s += ti === 0 ? 30 : ti > 0 && /[^a-z0-9]/.test(t.charAt(ti - 1)) ? 20 : ti > 0 ? 10 : 4;
    }
    return s + (3 - (KIND_ORDER[it.kind] || 0)) * 2 - Math.min(10, t.length / 12);
  };
  ui.paletteFilter = function (items, q, n) {
    return items.map(it => [ui.paletteScore(it, q), it]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0] || (KIND_ORDER[a[1].kind] - KIND_ORDER[b[1].kind]) || a[1].title.localeCompare(b[1].title)).slice(0, n || 60).map(x => x[1]);
  };
  // The palette's styles are in src/styles/75-palette.css.
  const PAL = { m: null, input: null, list: null, count: null, say: null, items: [], shown: [], active: 0, opener: null };
  const PER = { section: 6, setup: 6, tutorial: 5, lesson: 5, text: 5, question: 5 };
  const RECENT_KEY = 'cmdkRecent';
  let palSayT = 0;
  // The one speaker for the palette is PAL.say, a live region inside the dialog (the page behind a modal dialog is hidden from
  // assistive technology, so a region outside it would not be heard). It is filled when the typing pauses, with the count and
  // the spelling note. The visible count (PAL.count) is not live.
  function palSay(text) {
    clearTimeout(palSayT);
    if (!PAL.say) return;
    if (!text) { PAL.say.textContent = ''; return; }
    palSayT = setTimeout(() => { if (PAL.say) PAL.say.textContent = text; }, 350);
  }
  function palFind(qt) {
    if (BL.search && BL.search.search) {
      try {
        const r = BL.search.search(qt, { per: PER }), rows = [];
        for (const g of r.groups) for (const it of g.items) rows.push({ kind: g.one, title: it.title, sub: it.sub, route: it.route, snippet: it.snippet });
        return { rows: ui.paletteFilter(palExtra(), qt, 8).concat(rows), corrected: r.corrected || [] };
      } catch (e) { /* the title-only list below still works */ }
    }
    return { rows: ui.paletteFilter(PAL.items, qt, 60), corrected: [] };
  }
  function palRecents() {
    const list = BL.store.get(RECENT_KEY, []), out = [], seen = new Set();
    for (const r of Array.isArray(list) ? list : []) if (r && typeof r.r === 'string' && !/^action-/.test(r.r) && !seen.has(r.r)) { seen.add(r.r); out.push({ kind: r.k || 'Section', title: r.t || r.r, sub: r.s || '', route: r.r }); }
    if (BL.places) for (const p of BL.places()) { if (out.length >= 6) break; if (seen.has(p.r)) continue; const it = PAL.items.find(x => x.route === p.r); if (it) { seen.add(p.r); out.push(it); } }
    return out.slice(0, 6);
  }
  function palRender() {
    const q = PAL.input.value, qt = q.trim();
    let rows, note = '';
    if (!qt) rows = palRecents();
    else { const f = palFind(qt); rows = f.rows; if (f.corrected.length) note = 'Showing results for ' + f.corrected.map(c => '“' + c[1] + '”').join(', ') + ' (you typed ' + f.corrected.map(c => '“' + c[0] + '”').join(', ') + ').'; }
    PAL.shown = rows;
    PAL.active = Math.min(PAL.active, Math.max(0, rows.length - 1));
    BL.clear(PAL.list);
    if (!qt && rows.length) PAL.list.appendChild(h('li', { class: 'cmdk-head', role: 'presentation', 'aria-hidden': 'true', text: 'Recent' }));
    if (note) PAL.list.appendChild(h('li', { class: 'cmdk-note', role: 'presentation', text: note }));
    if (!rows.length) PAL.list.appendChild(h('li', { class: 'cmdk-empty', role: 'presentation', text: qt ? 'Nothing matches “' + q + '”. Try fewer words or another spelling.' : 'Type to search sections, set-ups, tutorials, lessons and questions. For example: gamma index, inverse square.' }));
    rows.forEach((it, i) => {
      if (qt && i > 0 && rows[i - 1].kind !== it.kind) PAL.list.appendChild(h('li', { class: 'cmdk-sep', role: 'presentation', 'aria-hidden': 'true' }));
      const sn = it.snippet;
      const li = h('li', { role: 'option', id: 'cmdk-opt-' + i, class: 'cmdk-opt', 'aria-selected': String(i === PAL.active), 'data-route': it.route, 'data-kind': it.kind },
        h('span', { class: 'cmdk-kind', text: it.kind }),
        h('span', { class: 'cmdk-main' }, h('span', { class: 'cmdk-title', text: it.title }), sn ? h('span', { class: 'cmdk-snip' }, sn[0], sn[1] ? h('mark', { text: sn[1] }) : null, sn[2]) : null),
        it.sub ? h('span', { class: 'cmdk-sub', text: it.sub }) : null);
      li.addEventListener('pointermove', () => { if (PAL.active !== i) { PAL.active = i; palMark(); } });
      li.addEventListener('click', () => palGo(i));
      PAL.list.appendChild(li);
    });
    PAL.input.setAttribute('aria-expanded', String(rows.length > 0));
    palMark();
    const n = rows.length;
    PAL.count.textContent = qt ? n + (n === 1 ? ' result' : ' results') : n ? n + ' recent' : '';
    palSay(qt ? PAL.count.textContent + (note ? '. ' + note : '') : '');
  }
  function palMark() {
    for (const li of PAL.list.children) {
      if (li.getAttribute('role') !== 'option') continue;
      const i = +String(li.id || '').replace('cmdk-opt-', '');
      li.setAttribute('aria-selected', String(i === PAL.active));
      if (i === PAL.active) { try { li.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ } }
    }
    if (PAL.shown.length) PAL.input.setAttribute('aria-activedescendant', 'cmdk-opt-' + PAL.active); else PAL.input.removeAttribute('aria-activedescendant');
    if (palPreview) { try { palPreview(PAL.shown[PAL.active] || null); } catch (e) { console.error(e); } }
  }
  function palGo(i) {
    const it = PAL.shown[i]; if (!it) return;
    // an action runs and is not kept among the recent places (it has no address to go back to)
    if (typeof it.run === 'function') { PAL.m.close('go'); try { it.run(); } catch (e) { console.error(e); } return; }
    const old = BL.store.get(RECENT_KEY, []);
    BL.store.set(RECENT_KEY, [{ r: it.route, k: it.kind, t: it.title.length > 90 ? it.title.slice(0, 90) + '…' : it.title, s: it.sub || '' }].concat((Array.isArray(old) ? old : []).filter(x => x && x.r !== it.route && !/^action-/.test(String(x.r)))).slice(0, 8));
    PAL.m.close('go');
    BL.go(it.route);
  }
  ui.palette = {
    open(q) {
      if (!PAL.m) {
        const mac = /Mac|iPhone|iPad/.test(String(navigator.platform || navigator.userAgent || '')), K = mac ? '⌘ K' : 'Ctrl K';
        PAL.input = h('input', { class: 'cmdk-input', id: 'cmdk-input', type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'cmdk-list', 'aria-haspopup': 'listbox', 'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false', placeholder: 'Search sections, set-ups, tutorials, lessons and questions', 'aria-label': 'Search Beamline Lab' });
        PAL.list = h('ul', { class: 'cmdk-list', id: 'cmdk-list', role: 'listbox', 'aria-label': 'Results' });
        PAL.count = h('span', { class: 'cmdk-count' });
        PAL.say = h('span', { class: 'sr', id: 'cmdk-say', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
        PAL.input.addEventListener('input', () => { PAL.active = 0; palRender(); });
        PAL.input.addEventListener('keydown', ev => {
          const n = PAL.shown.length;
          if (ev.key === 'ArrowDown') { ev.preventDefault(); if (n) { PAL.active = (PAL.active + 1) % n; palMark(); } }
          else if (ev.key === 'ArrowUp') { ev.preventDefault(); if (n) { PAL.active = (PAL.active - 1 + n) % n; palMark(); } }
          else if (ev.key === 'Enter') { ev.preventDefault(); palGo(PAL.active); }
          else if (ev.key === 'Escape') { ev.preventDefault(); PAL.m.close('escape'); }
          else if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && String(ev.key).toLowerCase() === 'k') { ev.preventDefault(); PAL.m.close('escape'); }
          else if (ev.key === 'Tab') { ev.preventDefault(); try { PAL.input.focus(); } catch (e) { /* ignore */ } }   // the box is the only stop: focus stays inside the dialog
        });
        const keys = [['↑ ↓', 'move'], ['Enter', 'open'], ['Esc', 'close'], [K, 'open or close'], ['/', 'open'], ['?', 'all shortcuts']];
        const foot = h('div', { class: 'cmdk-foot' }, h('ul', { class: 'cmdk-keys', 'aria-label': 'Keyboard shortcuts' }, keys.map(k => h('li', null, h('kbd', { text: k[0] }), ' ' + k[1]))), PAL.count, PAL.say);
        PAL.m = ui.modal({ id: 'cmdk', title: 'Search', onClose: why => { const o = PAL.opener; PAL.opener = null; if (why !== 'go' && o && o !== document.body && o.isConnected !== false && document.activeElement !== o) { try { o.focus(); } catch (e) { /* ignore */ } } }, body: h('div', { class: 'cmdk' }, h('div', { class: 'cmdk-search' }, ui.icon('search'), PAL.input), PAL.list, foot) });
        PAL.m.el.classList.add('cmdk-dialog');
        PAL.m.el.setAttribute('role', 'dialog'); PAL.m.el.setAttribute('aria-modal', 'true'); PAL.m.el.setAttribute('aria-label', 'Search Beamline Lab'); PAL.m.el.removeAttribute('aria-labelledby');
      }
      if (!PAL.m.isOpen) PAL.opener = document.activeElement;
      PAL.items = ui.paletteItems(); PAL.active = 0; PAL.input.value = q || '';
      PAL.m.open(); palRender();
      try { PAL.input.focus(); } catch (e) { /* ignore */ }
      return PAL;
    },
    close() { if (PAL.m) PAL.m.close('api'); },
    isOpen() { return !!(PAL.m && PAL.m.isOpen); },
    addSource(fn) { if (typeof fn !== 'function') return null; PAL_SRC.push(fn); return () => { const i = PAL_SRC.indexOf(fn); if (i >= 0) PAL_SRC.splice(i, 1); }; },
    addAction(a) { if (!a || !a.id || typeof a.run !== 'function' || PAL_ACT.some(x => x.id === a.id)) return null; const A = { id: safeId(a.id).toLowerCase().replace(/_/g, '-'), label: a.label || a.id, keys: a.keys || '', run: a.run }; PAL_ACT.push(A); return () => { const i = PAL_ACT.indexOf(A); if (i >= 0) PAL_ACT.splice(i, 1); }; },
    setPreview(fn) { palPreview = typeof fn === 'function' ? fn : null; },
    // what was registered so far, for search.js to take over when it replaces this palette (a registration made before it
    // loads is not lost): sources() the functions given to addSource, actions() the actions given to addAction
    sources() { return PAL_SRC.slice(); },
    actions() { return PAL_ACT.map(a => ({ id: a.id, label: a.label, keys: a.keys, run: a.run })); },
    state: PAL,
  };

  // ================================================================ layers, keys, tiers and the simulator page
  // ui.px(n): a pixel size scaled by the text size the person chose (html data-text in per cent, else the --ts token).
  ui.px = function (n) {
    let t = NaN;
    try { t = parseFloat(document.documentElement.getAttribute('data-text')) / 100; if (!(t > 0)) t = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ts')); } catch (e) { t = NaN; }
    return (+n || 0) * (t > 0 && isFinite(t) ? t : 1);
  };
  // Width tiers of the page area (#view), from one ResizeObserver: compact < 600, medium < 900, expanded < 1280, wide < 1700,
  // ultra. #view carries data-tier; ui.tier() gives it; ui.onTier(fn) hears a change (and returns its off).
  const TIERS = [['compact', 600], ['medium', 900], ['expanded', 1280], ['wide', 1700], ['ultra', Infinity]];
  const tierS = { now: null, subs: new Set() };
  const tierOf = w => { for (const t of TIERS) if (w < t[1]) return t[0]; return 'ultra'; };
  function tierSet(w) {
    if (!(w > 0)) return;
    const t = tierOf(w), v = BL.$('view');
    if (v && v.getAttribute('data-tier') !== t) v.setAttribute('data-tier', t);
    if (t === tierS.now) return;
    tierS.now = t;
    for (const fn of Array.from(tierS.subs)) { try { fn(t); } catch (e) { console.error(e); } }
  }
  ui.tier = function () { if (!tierS.now) { const v = BL.$('view'); tierSet((v && v.clientWidth) || window.innerWidth || 1280); } return tierS.now; };
  ui.onTier = fn => { tierS.subs.add(fn); return () => tierS.subs.delete(fn); };

  // Layers: what Escape closes, innermost first (menus, pop-overs, sheets, the drawer).
  //   push(el, { close(why), kind })  an open layer (also push({ el, close, kind }), the kit's own form); returns its remove()
  //   remove(el)                      takes it off the stack (by its element, or by the object pushed)
  //   top()                           the innermost live layer as { el, close, kind }, or null; list() all of them
  //   closeAll(kind)                  closes every layer of that kind, or every layer when no kind is given
  //   push(el, { ..., stay: true })   a layer that stays across pages: closeAll() with no kind (a page change) leaves it open;
  //                                   Escape and closeAll(its kind) still close it (the display sheet, the guide's whole step)
  // A layer whose element has left the page or is hidden no longer counts. With no close, closing hides the element.
  const LAYERS = [];
  const layerLive = L => !!(L && L.el && L.el.isConnected !== false && !L.el.hidden);
  const layerFind = x => LAYERS.findIndex(L => L === x || L.el === x || (x && x.el && L.el === x.el));
  ui.layers = {
    push(a, o) {
      const isEl = !!(a && a.nodeType === 1);
      const el = isEl ? a : a && a.el; if (!el) return () => {};
      o = isEl ? (o || {}) : a;
      const L = isEl ? { el: el, close: typeof o.close === 'function' ? o.close : () => { el.hidden = true; }, kind: o.kind || '', stay: !!o.stay } : a;
      if (!isEl && !('kind' in L)) L.kind = '';
      if (!isEl && o && o.stay && !('stay' in L)) L.stay = true;
      ui.layers.remove(el); LAYERS.push(L);
      return () => ui.layers.remove(L);
    },
    remove(x) { let i; while ((i = layerFind(x)) >= 0) LAYERS.splice(i, 1); },
    top() { for (let i = LAYERS.length - 1; i >= 0; i--) { if (layerLive(LAYERS[i])) return LAYERS[i]; LAYERS.splice(i, 1); } return null; },
    list() { return LAYERS.filter(layerLive); },
    closeAll(kind) {
      for (const L of LAYERS.slice().reverse()) {
        if (kind && L.kind !== kind) continue;
        if (!kind && L.stay) continue;      // a page change leaves a layer that stays across pages open
        const i = LAYERS.indexOf(L); if (i >= 0) LAYERS.splice(i, 1);
        try { L.close(kind ? 'kind' : 'all'); } catch (e) { console.error(e); }
      }
    },
  };
  // a layer that animates: data-state="enter" while it opens, "exit" while it closes; removed at once when no animation runs
  // (an exit may name the animation of the entrance, reversed: the name is taken off for a moment, so the browser starts it again)
  function layerOut(el, done) {
    el.setAttribute('data-state', 'exit');
    try { if (!reduced()) { el.style.animationName = 'none'; void el.offsetWidth; el.style.removeProperty('animation-name'); } } catch (e) { /* it then ends where it stands */ }
    let ms = 0;
    try { if (!reduced()) { el.style.animationName = 'none'; void el.offsetWidth; el.style.removeProperty('animation-name'); } } catch (e) { /* it then ends where it stands */ }
    try { const cs = getComputedStyle(el), d = String(cs.animationDuration || '0s').split(',')[0].trim(); ms = /ms$/.test(d) ? parseFloat(d) : parseFloat(d) * 1000; if (cs.animationName === 'none' || !isFinite(ms)) ms = 0; } catch (e) { ms = 0; }
    if (!(ms > 0) || reduced()) { done(); return; }
    let fin = false; const end = () => { if (fin) return; fin = true; done(); };
    el.addEventListener('animationend', ev => { if (ev.target === el) end(); }); setTimeout(end, ms + 60);
  }
  ui.layerOut = layerOut;

  // Keyboard shortcuts: one listener on the document (bubble phase). ui.keys.add({ id, keys: 'Ctrl+K' | ['r', 'Shift+r'],
  // when(ev), run(ev), label, where, global }) returns its remove(), or null (with a console note) when a key already has an
  // owner or is a function key or Alt with an arrow. A registration made while a page is open belongs to that page and goes
  // when the page changes (global: true keeps it). Ctrl stands for Ctrl or Cmd. A key press already handled (defaultPrevented)
  // or made inside an open dialog is left alone (inDialog: true lets it act there); a single key (no Ctrl or Alt) does nothing
  // while a person types (typing: true lets it act) or while any dialog is open (inDialog: true lets it act). ui.keys.list() gives { id, keys, label, where } of each; ui.keys.describe(...) adds a line that only
  // describes keys handled elsewhere (the keys dialog lists them).
  const KEYS = [], KDESC = [];
  const KEYNAME = { esc: 'escape', return: 'enter', spacebar: ' ', space: ' ', del: 'delete', left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown' };
  function keyNorm(s) {
    const parts = String(s).trim().split(/\s*\+\s*|\s+/).filter(Boolean);
    let ctrl = false, shift = false, alt = false, key = '';
    for (const p of parts) {
      const l = p.toLowerCase();
      if (l === 'ctrl' || l === 'control' || l === 'cmd' || l === 'meta' || l === 'mod') ctrl = true; else if (l === 'shift') shift = true; else if (l === 'alt' || l === 'option') alt = true;
      else key = KEYNAME[l] || l;
    }
    return (ctrl ? 'ctrl+' : '') + (alt ? 'alt+' : '') + (shift ? 'shift+' : '') + key;
  }
  function keyOfEvent(ev) {
    let k = String(ev.key || ''); if (!k) return '';
    k = k.length === 1 ? k.toLowerCase() : (KEYNAME[k.toLowerCase()] || k.toLowerCase());
    return ((ev.ctrlKey || ev.metaKey) ? 'ctrl+' : '') + (ev.altKey ? 'alt+' : '') + (ev.shiftKey ? 'shift+' : '') + k;
  }
  const keyRefused = k => /(^|\+)f\d{1,2}$/.test(k) || /alt\+.*arrow/.test(k);
  const kstate = { viewOpen: false };
  const singleKeysOn = () => { try { return BL.store.get('keys1', true) !== false; } catch (e) { return true; } };
  ui.keys = {
    add(o) {
      o = o || {};
      const keys = (Array.isArray(o.keys) ? o.keys : [o.keys]).filter(Boolean).map(keyNorm);
      if (!o.id || !keys.length || typeof o.run !== 'function') { console.warn('BL.ui.keys.add: needs an id, keys and run'); return null; }
      for (const k of keys) {
        if (keyRefused(k)) { console.warn('BL.ui.keys.add: ' + o.id + ' may not use ' + k + ' (no function keys, no Alt with an arrow)'); return null; }
        const other = KEYS.find(r => r.keys.indexOf(k) >= 0);
        if (other) { console.warn('BL.ui.keys.add: ' + k + ' already belongs to ' + other.id + '; ' + o.id + ' was not added'); return null; }
      }
      if (KEYS.some(r => r.id === o.id)) { console.warn('BL.ui.keys.add: the id ' + o.id + ' is taken'); return null; }
      const R = { id: o.id, keys: keys, when: o.when, run: o.run, label: o.label || '', where: o.where || 'Everywhere', view: !o.global && kstate.viewOpen, inDialog: !!o.inDialog, typing: !!o.typing, show: (Array.isArray(o.keys) ? o.keys : [o.keys]).map(String) };
      KEYS.push(R);
      return () => { const i = KEYS.indexOf(R); if (i >= 0) KEYS.splice(i, 1); };
    },
    list() { return KEYS.map(r => ({ id: r.id, keys: r.show.slice(), label: r.label, where: r.where })).concat(KDESC.map(d => ({ id: d.id, keys: d.keys.slice(), label: d.label, where: d.where, described: true }))); },
    describe(o) {
      o = o || {}; if (!o.id) return null;
      const i = KDESC.findIndex(d => d.id === o.id); if (i >= 0) KDESC.splice(i, 1);
      const D = { id: o.id, keys: (Array.isArray(o.keys) ? o.keys : [o.keys]).filter(Boolean).map(String), label: o.label || '', where: o.where || '', view: !o.global && kstate.viewOpen };
      KDESC.push(D);
      return () => { const j = KDESC.indexOf(D); if (j >= 0) KDESC.splice(j, 1); };
    },
    norm: keyNorm,
    // single(): whether single-key shortcuts act (store key keys1, on by default); single(on) sets it. A character key
    // (r, Shift r, /, ?, [, ], ., f, t) does nothing while it is off; keys with Ctrl, Escape, Enter and the arrows still act.
    single(on) { if (on !== undefined) BL.store.set('keys1', !!on); return singleKeysOn(); },
    isSingle: k => { const n = keyNorm(k); return !/^(ctrl|alt)\+/.test(n) && n.replace(/^shift\+/, '').length === 1; },
  };
  // app.js sets BL.ui.keys = { open, close, isOpen } (the keys dialog): those join the registry instead of replacing it
  { const KR = ui.keys; Object.defineProperty(ui, 'keys', { configurable: true, enumerable: true, get: () => KR, set: v => { if (v && typeof v === 'object' && v !== KR) for (const k of Object.keys(v)) if (!(k in KR) || ['open', 'close', 'isOpen'].indexOf(k) >= 0) KR[k] = v[k]; } }); }
  const typingIn = t => !!(t && t.closest && (t.isContentEditable || t.closest('input, textarea, select, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="searchbox"], [role="spinbutton"]')));
  // Ctrl Enter takes the key the box would have read as Enter, so a value typed and not yet entered (no Enter or Tab) would be
  // left out of the run: the focused box is committed first, as leaving it would (its change event fires), and keeps the focus.
  function commitTyped() {
    const a = document.activeElement;
    if (!a || !(a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file)$/i.test(a.type || '')))) return;
    try { a.blur(); a.focus({ preventScroll: true }); } catch (e) { /* the run goes ahead with what the box last committed */ }
  }
  function keyDispatch(ev) {
    if (ev.defaultPrevented) return;
    const k = keyOfEvent(ev); if (!k) return;
    const dlg = openDialog(), t = ev.target, inDlg = !!(dlg && t && dlg.contains && dlg.contains(t));
    const single = !/^(ctrl|alt)\+/.test(k), charKey = single && k.replace(/^shift\+/, '').length === 1;
    // a character key acts only while single-key shortcuts are on (keys1), and never while the focus is in an open layer
    if (charKey) {
      if (!singleKeysOn()) return;
      const L = ui.layers.top(); if (L && t && L.el.contains && L.el.contains(t)) return;
    }
    for (const R of KEYS.slice()) {
      if (R.keys.indexOf(k) < 0) continue;
      if (inDlg && !R.inDialog) return;
      // a dialog and typing are two checks: inDialog lets a key act while a dialog is open; typing: true lets a single key act
      // while a text field has the focus (it then checks the field itself)
      if (single && dlg && !R.inDialog) return;
      if (single && typingIn(t) && !R.typing) return;
      if (R.when && !R.when(ev)) return;
      let r; try { r = R.run(ev); } catch (e) { console.error(e); }
      if (r !== false) ev.preventDefault();
      return;
    }
  }

  // The simulator page: the workbench of the open page (null elsewhere), its primary action and its regions.
  const SIM = { wb: null, info: null };
  const fireWb = (info, extra) => {
    let p = null; try { p = info.primary(); } catch (e) { p = null; }
    if (p && p.isConnected !== false) info.lastPrimary = p; else p = info.lastPrimary || p || null;     // leaving: the last primary seen
    try { document.dispatchEvent(new CustomEvent('bl:workbench', { detail: Object.assign({ id: info.id, wb: info.wbId, primary: p, busy: info.busy }, extra || {}) })); } catch (e) { /* the event is for listeners that may not exist */ }
  };
  ui.workbenchNow = () => SIM.info;
  const REGIONS = [['rail', 'Set up'], ['stage', 'Stage'], ['tiles', 'Read-outs'], ['panels', 'Analysis']];
  // the region elements of the open simulator (null when not a simulator page)
  const regionEls = () => { const I = SIM.info; if (!I || !I.wb) return null; const W = I.wb; return { rail: W.railEl, stage: W.stageEl, tiles: W.tiles, panels: W.panels }; };
  // go to one region by name (the skip links); false when the page has no such region
  function regionTo(name) {
    const els = regionEls(), el = els && els[name], r = REGIONS.find(x => x[0] === name);
    if (!el || el.isConnected === false || el.closest('[hidden]') || (name === 'tiles' && !el.firstElementChild)) return false;
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    try { el.focus({ preventScroll: false }); } catch (e) { el.focus(); }
    ui.announce(r ? r[1] : name);
    return true;
  }
  ui.regionTo = regionTo;
  function regionGo(step) {
    const I = SIM.info; if (!I || !I.wb) return false;
    const els = regionEls();
    const live = REGIONS.filter(r => { const e = els[r[0]]; return e && e.isConnected !== false && !e.closest('[hidden]') && (r[0] !== 'tiles' || e.firstElementChild) && (r[0] !== 'panels' || e.firstElementChild); });
    if (!live.length) return false;
    const a = document.activeElement, cur = live.findIndex(r => els[r[0]].contains(a));
    const n = live[((cur < 0 ? (step > 0 ? -1 : 0) : cur) + step + live.length) % live.length], el = els[n[0]];
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    try { el.focus({ preventScroll: false }); } catch (e) { el.focus(); }
    ui.announce(n[1]);
    return true;
  }

  // sheet({ id, title, side: 'bottom' | 'right', body, host, onClose }): a panel that is not modal (a labelled region): the page
  // behind it stays usable. open(opener) puts it in the page right after o.host, else after the opener (after the toolbar when
  // the opener is a tool), and moves the focus to its heading; Escape or the close button shuts it and gives the focus back.
  // While open it sets --sheet-h on the page (0px when shut) so content can keep clear of it.
  // Returns { el, body, open, close, isOpen, onClose }.
  ui.sheet = function (o) {
    o = o || {};
    const id = o.id || uid('sheet'), subs = [];
    const title = h('h2', { class: 'ui-sheet-title', id: id + '-title', tabindex: '-1', text: o.title || '' });
    const S = { isOpen: () => open };
    const x = ui.button({ id: id + '-close', icon: 'close', kind: 'quiet', size: 'small', ariaLabel: 'Close', onClick: () => S.close('button') });
    const body = h('div', { class: 'ui-sheet-body', id: id + '-body' }, o.body || null);
    const el = h('section', { class: 'ui-sheet side-' + (o.side === 'right' ? 'right' : 'bottom'), id: id, role: 'region', 'aria-labelledby': id + '-title', hidden: true }, h('div', { class: 'ui-sheet-head' }, title, x), body);
    let open = false, prev = null, ro = null;
    const L = { el: el, kind: 'sheet', close: why => S.close(why) };
    const setH = () => { try { const v = open && o.side !== 'right' ? Math.round(el.getBoundingClientRect().height) + 'px' : '0px'; if (document.documentElement.style.getPropertyValue('--sheet-h') !== v) { document.documentElement.style.setProperty('--sheet-h', v); if (ui.stageBudget) ui.stageBudget(); } } catch (e) { /* ignore */ } };
    S.el = el; S.body = body;
    S.onClose = fn => { subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; };
    if (o.onClose) subs.push(o.onClose);
    S.open = function (opener) {
      if (open) return S;
      prev = opener || document.activeElement; open = true;
      {
        let at = o.host || opener || null;
        if (at && at.closest && at.closest('.wb-toolbar')) at = at.closest('.wb-toolbar');
        if (at && at.parentNode && at.isConnected !== false) { if (at.nextSibling !== el) at.parentNode.insertBefore(el, at.nextSibling); }
        else if (!el.isConnected) (BL.$('app') || document.body).appendChild(el);
      }
      el.classList.toggle('casework', !!(el.parentNode && el.parentNode.closest && el.parentNode.closest('.screen')));
      el.hidden = false; el.setAttribute('data-state', 'enter');
      ui.layers.push(L); setH();
      try { if (window.ResizeObserver) { ro = new ResizeObserver(setH); ro.observe(el); } } catch (e) { ro = null; }
      try { title.focus(); } catch (e) { /* ignore */ }
      return S;
    };
    S.close = function (why) {
      if (!open) return;
      open = false; ui.layers.remove(L); if (ro) { ro.disconnect(); ro = null; }
      const back = prev; prev = null;
      layerOut(el, () => { if (!open) { el.hidden = true; el.removeAttribute('data-state'); } });
      setH();
      if (back && back.focus && back.isConnected !== false && !(back.closest && back.closest('[hidden]'))) { try { back.focus(); } catch (e) { /* ignore */ } }
      for (const fn of subs.slice()) { try { fn(why); } catch (e) { console.error(e); } }
    };
    return S;
  };

  // ================================================================ the controls sheet
  // Where the dock is not beside the stage and the bottom bar shows (below 1024 px wide and 480 px high), the bar's Controls key
  // opens the dock itself as a sheet that is not modal: at the medium tier a left sheet of 320 px beside the page; at the compact
  // tier a bottom sheet of half the window over the bar (Taller: 85 %), with the stage pinned under the top bar in the half above,
  // so a slider and the picture share the screen. html[data-sheet="controls"] marks it and --sheet-h on html is its height. The
  // bottom sheet folds to its 44 px handle when the focus moves to anything but the sheet, the stage or the bars (the Results key
  // folds it first); with nothing pinned, the page keeps clear of the folded handle. Escape or Close shuts it and gives the
  // focus back to the key. The dock keeps its ids (<id>-rail, <id>-rail-toggle); the sheet's own controls are <id>-sheet-taller,
  // -sheet-reset, -sheet-close and -sheet-grip. Names: ui.controlsSheet.open(opener), close(o), fold(), unfold(), taller(on),
  // isOpen(), isFolded(), side().
  const CS = { open: false, folded: false, tall: false, side: '', W: null, opener: null, layer: null, railWas: true, stageH: null, offTier: null, head: null, leaving: null };
  const csRoot = () => document.documentElement;
  const csTier = () => (ui.tier ? ui.tier() : '');
  const csBarOn = () => csRoot().getAttribute('data-tabbar') === 'on';
  const csCan = () => csBarOn() && (csTier() === 'compact' || csTier() === 'medium');
  const csPx = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  function csHead(W) {
    const id = W.railEl.id.replace(/-rail$/, ''), head = W.railEl.querySelector('.wb-rail-head');
    if (!head) return null;
    if (CS.head && CS.head.wb === W) return CS.head;
    const old = head.querySelector('.sheet-acts'); if (old) old.remove();
    // the grip is the look of a handle; the fold button beside the title folds the sheet to it and opens it again
    const gripLook = h('span', { class: 'sheet-grip', 'aria-hidden': 'true' });
    const grip = ui.button({ id: id + '-sheet-fold', icon: 'chevron-down', size: 'small', kind: 'quiet', class: 'sheet-fold', ariaLabel: 'Fold the controls', onClick: () => { if (CS.folded) unfold(true); else fold(); } });
    grip.setAttribute('aria-expanded', 'true'); grip.setAttribute('aria-controls', id + '-rail-body');
    const tallBtn = ui.button({ id: id + '-sheet-taller', label: 'Taller', size: 'small', kind: 'quiet', icon: 'expand', onClick: () => taller(!CS.tall) });
    tallBtn.setAttribute('aria-pressed', 'false');
    const resetSrc = () => document.getElementById(id + '-setup-reset');
    const reset = ui.button({ id: id + '-sheet-reset', label: 'Reset', size: 'small', kind: 'quiet', icon: 'reset', onClick: () => { const r = resetSrc(); if (r) r.click(); } });
    const close = ui.button({ id: id + '-sheet-close', icon: 'close', size: 'small', kind: 'quiet', class: 'sheet-close', ariaLabel: 'Close the controls', onClick: () => csClose({ focus: true }) });
    const acts = h('div', { class: 'sheet-acts' }, tallBtn, reset, close);
    const oldG = head.querySelectorAll('.sheet-grip, .sheet-fold'); for (const g of Array.from(oldG)) g.remove();
    head.insertBefore(gripLook, head.firstChild); head.appendChild(grip); head.appendChild(acts);
    CS.head = { wb: W, grip: grip, taller: tallBtn, reset: reset, close: close, acts: acts, resetSrc: resetSrc, title: head.querySelector('.wb-rail-title') };
    return CS.head;
  }
  // the room above a bottom sheet for the stage, pinned under the top bar; nothing is pinned below 480 px of window or under a
  // sheet that leaves less than 240 px. The budget --stage-h is the room less the stage's own chrome (toolbar, status, foot), and
  // the stage body is capped to it (.wb[data-ctl-cap]): a stage that stacks more than one picture (the tank: the side view over
  // the measured curve) shows the first and scrolls the rest inside its body, so the whole stage fits the room and is pinned.
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  function csUncap(W) {
    if (!W) return;
    W.root.removeAttribute('data-ctl-cap');
    const body = W.stage; if (body && body.hasAttribute('data-ctl-tab')) { body.removeAttribute('data-ctl-tab'); body.removeAttribute('tabindex'); body.removeAttribute('role'); body.removeAttribute('aria-label'); }
  }
  function csPin() {
    const W = CS.W; if (!W) return;
    const wb = W.root, st = W.stageEl, body = W.stage;
    const unpin = () => { if (CS.ro) { try { CS.ro.disconnect(); } catch (e) { /* gone */ } CS.ro = null; } wb.removeAttribute('data-ctl-pin'); csUncap(W); if (CS.stageH !== null) { if (CS.stageH) wb.style.setProperty('--stage-h', CS.stageH); else wb.style.removeProperty('--stage-h'); CS.stageH = null; try { if (ui.stageBudget) ui.stageBudget(); } catch (e) { /* the pictures size on their own */ } } csRoot().style.removeProperty('scroll-padding-top'); };
    if (!CS.open || CS.side !== 'bottom' || CS.folded || CS.tall || (window.innerHeight || 0) < 480) { unpin(); return; }
    const cs = getComputedStyle(csRoot()), topH = csPx(cs.getPropertyValue('--top-h')) || 48;
    // the top the sheet will have: it comes in by a short rise, and the rectangle of a moving element is where it is now
    let rise = 0; try { rise = new DOMMatrixReadOnly(getComputedStyle(W.railEl).transform).m42 || 0; } catch (e) { rise = 0; }
    const sheetTop = W.railEl.getBoundingClientRect().top - rise, room = Math.floor(sheetTop - topH);
    if (room < 240) { unpin(); return; }
    if (CS.stageH === null) CS.stageH = wb.style.getPropertyValue('--stage-h') || '';
    const chrome = Math.max(0, st.getBoundingClientRect().height - body.getBoundingClientRect().height);
    const cap = Math.max(160, Math.floor(room - chrome));
    wb.style.setProperty('--stage-h', cap + 'px');
    wb.setAttribute('data-ctl-cap', '');
    // pinned only when the stage fits the room as it now stands; the pictures measure again on bl:stagebudget, so the fit is
    // checked again whenever the stage changes size while the sheet is open (a ResizeObserver, as display.js does)
    const fit = () => {
      if (!CS.open || CS.folded || CS.tall || CS.W !== W) return;
      const hgt = st.getBoundingClientRect().height, fits = hgt > 0 && hgt <= room + 1;
      if (fits) { wb.setAttribute('data-ctl-pin', ''); csRoot().style.setProperty('scroll-padding-top', Math.ceil(topH + hgt) + 'px'); }
      else { wb.removeAttribute('data-ctl-pin'); csRoot().style.removeProperty('scroll-padding-top'); }
      // a body that now scrolls and holds nothing a key can reach is itself a Tab stop with a name, so its rest can be scrolled
      const scrolls = body.scrollHeight > body.clientHeight + 1;
      if (scrolls && !body.querySelector(FOCUSABLE) && !body.hasAttribute('tabindex')) { body.setAttribute('tabindex', '0'); body.setAttribute('role', 'region'); body.setAttribute('aria-label', 'Stage: scroll for the rest of the pictures'); body.setAttribute('data-ctl-tab', ''); }
      else if (!scrolls && body.hasAttribute('data-ctl-tab')) { body.removeAttribute('data-ctl-tab'); body.removeAttribute('tabindex'); body.removeAttribute('role'); body.removeAttribute('aria-label'); }
      // the stage's top goes under the top bar, so the picture is what shows above the sheet (pinned or not)
      if (!CS.scrolled) { CS.scrolled = true; try { const t = st.getBoundingClientRect().top; if (Math.abs(t - topH) > 2) window.scrollTo({ top: Math.max(0, window.scrollY + t - topH), behavior: 'auto' }); } catch (e) { /* the sheet still works */ } }
    };
    if (CS.ro && CS.roEl !== st) { try { CS.ro.disconnect(); } catch (e) { /* gone */ } CS.ro = null; }
    if (!CS.ro && window.ResizeObserver) { try { CS.ro = new ResizeObserver(() => requestAnimationFrame(fit)); CS.ro.observe(st); CS.roEl = st; } catch (e) { CS.ro = null; } }
    requestAnimationFrame(() => { fit(); try { if (ui.stageBudget) ui.stageBudget(); } catch (e) { /* the pictures size on their own */ } });
  }
  function csSize() {
    const r = csRoot();
    if (!CS.open) { r.style.removeProperty('--sheet-h'); return; }
    if (CS.side === 'left') r.style.setProperty('--sheet-h', '0px');
    else r.style.setProperty('--sheet-h', CS.folded ? '44px' : CS.tall ? 'calc(85dvh - var(--tab-h))' : 'calc(50dvh - var(--tab-h))');
    const H = CS.head;
    if (H) {
      H.taller.setAttribute('aria-pressed', String(CS.tall)); H.taller.setLabel(CS.tall ? 'Shorter' : 'Taller');
      H.grip.setAttribute('aria-expanded', String(!CS.folded)); H.grip.setAttribute('aria-label', CS.folded ? 'Show the controls' : 'Fold the controls'); H.grip.setAttribute('title', CS.folded ? 'Show the controls' : 'Fold the controls');
      const ic = H.grip.querySelector('svg'); if (ic) ic.style.transform = CS.folded ? 'rotate(180deg)' : '';
      const rs = H.resetSrc(); H.reset.hidden = !rs || rs.hidden;   // follows Reset set-up, shown only where it restores
      H.taller.hidden = CS.side !== 'bottom';      // the left sheet is as tall as the window already: no Taller there
    }
    W_rail(el => { el.classList.toggle('is-folded', CS.folded); el.classList.toggle('tall', CS.tall); });
    csPin();
  }
  const W_rail = fn => { if (CS.W && CS.W.railEl) fn(CS.W.railEl); };
  function csKey(on) { const k = document.getElementById('tab-controls'); if (k) { k.setAttribute('aria-expanded', String(!!on)); if (CS.W) { const b = CS.W.railEl.querySelector('.wb-rail-body'); k.setAttribute('aria-controls', b && b.id ? b.id : CS.W.railEl.id); } } }
  // the focus left the sheet, the stage and the bars: the sheet folds and what took the focus is brought into view
  // Keep a transient message clear of the control reached by the keyboard.
  function toastFocus(ev) {
    const box = document.getElementById('toasts'), t = ev.target;
    if (!box || !t || !t.getBoundingClientRect || box.contains(t)) return;
    frame(() => {
      if (document.activeElement !== t) return;
      box.classList.remove('is-above-focus'); box.style.removeProperty('max-height'); box.style.removeProperty('overflow-y');
      const r = t.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (r.width && r.height && b.width && b.height && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top) {
        const top = document.querySelector('.top'), safeTop = (top ? top.getBoundingClientRect().bottom : 0) + 16;
        const above = Math.max(0, r.top - safeTop - 8), below = Math.max(0, b.bottom - r.bottom - 8);
        if (Math.max(above, below) < 36) return;     // a page-sized focus region leaves no clear place for a message
        box.classList.toggle('is-above-focus', above >= below);
        box.style.maxHeight = Math.max(above, below) + 'px'; box.style.overflowY = 'auto';
      }
    });
  }
  function csFocus(ev) {
    if (!CS.open || CS.folded || CS.side !== 'bottom' || !CS.W) return;
    const t = ev.target; if (!t || !t.closest) return;
    const bar = ui.tabbar && ui.tabbar.el;
    if (CS.W.railEl.contains(t) || CS.W.stageEl.contains(t) || t.closest('.top, #top') || (bar && bar.contains(t))) return;
    fold();
    requestAnimationFrame(() => requestAnimationFrame(() => { try { if (document.activeElement === t) t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ } }));
  }
  function csOpen(opener) {
    const I = SIM.info, W = I && I.wb;
    if (!W || !W.railEl || !W.root.isConnected || !csCan()) return false;
    if (!W.rail || !W.rail.firstElementChild) return false;      // a dock with nothing in it is never opened as an empty sheet
    if (CS.open && CS.W === W) { if (CS.folded) unfold(true); else csTitle(); return true; }
    if (CS.open) csClose({ focus: false });
    if (CS.leaving) CS.leaving();
    try { if (ui.display && ui.display.isOpen && ui.display.isOpen()) ui.display.close({ focus: false }); } catch (e) { /* the display sheet closes itself */ }
    CS.W = W; CS.open = true; CS.folded = false; CS.tall = false; CS.scrolled = false; CS.side = csTier() === 'compact' ? 'bottom' : 'left';
    CS.opener = opener && opener.focus ? opener : document.activeElement;
    const tog = W.railEl.querySelector('.wb-rail-toggle');
    CS.railWas = !W.railEl.classList.contains('is-collapsed');
    W.setRail(true);
    csHead(W);
    W.railEl.classList.add('is-sheet', 'bsheet'); W.railEl.classList.toggle('side-left', CS.side === 'left'); W.railEl.classList.toggle('side-bottom', CS.side === 'bottom');
    W.railEl.setAttribute('data-state', 'enter');
    if (tog) tog.setAttribute('aria-expanded', 'true');
    const r = csRoot(); r.setAttribute('data-sheet', 'controls'); r.setAttribute('data-sheet-side', CS.side);
    CS.layer = { el: W.railEl, kind: 'sheet', close: why => { if (why === 'kind') fold(); else csClose({ focus: why === 'escape' || why === 'button' }); } };
    ui.layers.push(CS.layer);
    csKey(true);
    // another sheet (Display) takes html[data-sheet]: this one closes properly, so the next Controls opens it afresh in view
    if (!CS.sheetMo && window.MutationObserver) { try { CS.sheetMo = new MutationObserver(() => { const own = r.getAttribute('data-sheet') === 'controls'; if (CS.open && !own) csClose({ focus: false }); else if (CS.leaving && !own) CS.leaving(); }); CS.sheetMo.observe(r, { attributes: true, attributeFilter: ['data-sheet'] }); } catch (e) { CS.sheetMo = null; } }
    if (!CS.offTier) CS.offTier = ui.onTier(() => { if (CS.open && (!csCan() || (csTier() === 'compact' ? 'bottom' : 'left') !== CS.side)) csClose({ focus: false }); });
    csSize();
    csTitle();
    return true;
  }
  function csTitle() { const t = CS.head && CS.head.title; if (!t) return; if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1'); try { t.focus({ preventScroll: true }); } catch (e) { t.focus(); } }
  function fold() { if (!CS.open || CS.side !== 'bottom' || CS.folded) return; CS.folded = true; csSize(); }
  function unfold(focus) { if (!CS.open || !CS.folded) return; CS.folded = false; const r = csRoot(); if (r.getAttribute('data-sheet') !== 'controls') { r.setAttribute('data-sheet', 'controls'); r.setAttribute('data-sheet-side', CS.side); } csSize(); if (focus) csTitle(); }
  function taller(on) { if (!CS.open || CS.side !== 'bottom') return; CS.tall = !!on; if (CS.folded) CS.folded = false; csSize(); }
  // the sheet's own exit (.wb-rail.is-sheet[data-state="exit"]): the dock keeps the sheet's place until it has ended, then goes back
  // into the page. Only for a sheet the trainee closes; one that gives way to another sheet, another width or another page goes
  // at once. isOpen() is false from the start, and the focus is back on the key that opened it
  function csClose(o) {
    if (!CS.open) { if (CS.leaving && !(o && o.focus)) CS.leaving(); return; }
    const W = CS.W, back = CS.opener, rail = W && W.railEl;
    const swift = !(o && o.focus) || !rail || !rail.isConnected || CS.folded;
    CS.open = false; CS.folded = false; CS.tall = false;
    if (CS.layer) ui.layers.remove(CS.layer); CS.layer = null;
    csPin();
    const railWas = CS.railWas; let offPage = null;
    const gone = () => {
      if (CS.leaving !== gone) return;
      CS.leaving = null; if (offPage) offPage();
      if (rail) {
        rail.classList.remove('is-sheet', 'bsheet', 'side-left', 'side-bottom', 'is-folded', 'tall'); rail.removeAttribute('data-state'); rail.removeAttribute('inert');
        if (!railWas) W.setRail(false);
      }
      // another sheet may have come meanwhile: its mark and its height are not this one's to take away
      const r = csRoot(), now = r.getAttribute('data-sheet');
      if (!now || now === 'controls') { r.removeAttribute('data-sheet'); r.removeAttribute('data-sheet-side'); csSize(); }
    };
    CS.leaving = gone; csKey(false);
    CS.W = null; CS.opener = null;
    if (swift) gone();
    else { rail.setAttribute('inert', ''); offPage = ui.onLeave(gone); layerOut(rail, gone); }
    if (o && o.focus) { const k = back && back.isConnected !== false && back.getClientRects && back.getClientRects().length ? back : document.getElementById('tab-controls'); if (k) { try { k.focus(); } catch (e) { /* ignore */ } } }
  }
  ui.controlsSheet = { open: csOpen, close: csClose, fold: fold, unfold: unfold, taller: taller, isOpen: () => CS.open, isFolded: () => CS.folded, side: () => (CS.open ? CS.side : ''), can: csCan };
  // a page may build its workbench again in place (a choice that changes what the dock holds). The sheet then goes over to the new
  // dock as it stood, before anything is painted; a dock with nothing in it closes it (last: the second and last look)
  function csFollow(W, last) {
    if (!CS.open || CS.W === W || (CS.W && CS.W.root.isConnected)) return true;
    const key = CS.opener, was = CS.folded, tall = CS.tall;
    if (!W.rail || !W.rail.firstElementChild) { if (last) csClose({ focus: false }); return last; }
    if (!csOpen(key)) { csClose({ focus: false }); return true; }
    W.railEl.removeAttribute('data-state'); if (tall) taller(true); if (was) fold();
    PLACE.sheet = true;
    return true;
  }
  // The keyboard keeps its place. A page may build its dock, or itself, again when a control changes or a calculation ends; the
  // control that had the focus is then gone and the browser drops the focus. As soon as the page has a control with the same id
  // again, it gets the focus and is brought into view. Not after a press beside the control, nor when another page has opened.
  // While the sheet has not gone over to the new dock yet, csFollow comes first.
  const PLACE = { el: null, seq: 0, sheet: false };
  function placeSeen(ev) { const t = ev.target; if (PLACE.el && !PLACE.el.isConnected && CS.head && t === CS.head.title) return; PLACE.el = t && t.id ? t : null; PLACE.seq = BL.navSeq; }
  function placeLeft(ev) { if (PLACE.el && !PLACE.el.contains(ev.target)) PLACE.el = null; }
  function placeKeep() {
    if (CS.open && CS.W && !CS.W.root.isConnected) return;
    const p = PLACE.el, a = document.activeElement, title = PLACE.sheet && CS.head && a === CS.head.title; PLACE.sheet = false;
    if (!p || p.isConnected || PLACE.seq !== BL.navSeq || (a && a !== document.body && !title)) return;
    const e = document.getElementById(p.id); if (!e || e.disabled || !e.getClientRects || !e.getClientRects().length) return;
    try { e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (er) { /* it stays where the browser put it */ }
  }
  // the bottom bar's Controls key: the sheet takes it where it can; elsewhere (false) the bar opens the dock in the page
  function controlsKey(key) {
    if (CS.open && !CS.folded) { csClose({ focus: true }); return true; }
    return csOpen(key) ? true : false;
  }
  function csWire() {
    if (ui.tabbar && ui.tabbar.onControls !== controlsKey) ui.tabbar.onControls = controlsKey;
  }

  // heading levels and group names in the page: no heading skips a level under the one it belongs to (tidyPage says how);
  // a radio group with no name takes the name of its field or block, or a heading or label right before it. An icon-only
  // button with no short name gets one (data-short: its name up to a bracket or a colon, one word if longer than two) for the
  // labels-on setting.
  // "Zoom in (Ctrl and the wheel, or +)" gives "Zoom in", "More: load my own scans" "More", "Fit to the picture" "Fit"
  const shortName = t => { const s = String(t || '').split(/\s*[(:]/)[0].replace(/[.,;\s]+$/, '').trim(), w = s.split(/\s+/); return w.length > 2 ? w[0] : s; };
  // tables: every table is named (its caption, else the heading just before it, else its columns); a
  // header cell has a scope; from six columns the first column is frozen and from five the table can turn into label-and-value
  // records at the compact tier (each cell carries its column's name in data-label, which the records show); a control in a cell
  // with no name of its own is named "<row header>, <column>". A table marks data-frozen="no" or data-stack="no" to opt out.
  const ctlName = el => {
    if (el.getAttribute('aria-labelledby')) return true;
    const al = el.getAttribute('aria-label'); if (al && al !== el.getAttribute('data-cell-name')) return true;
    try { if (el.labels && Array.from(el.labels).some(l => (l.textContent || '').trim())) return true; } catch (e) { /* no labels list */ }
    if (el.title) return true;
    if (/^(button|a)$/i.test(el.localName) || el.getAttribute('role') === 'button') return !!(el.textContent || '').trim();
    return false;
  };
  const cellText = c => { if (!c) return ''; const f = c.querySelector('input, select, textarea'); const t = (c.textContent || '').replace(/\s+/g, ' ').trim(); return t || (f && f.value ? String(f.value) : ''); };
  function tableName(t) {
    if (t.getAttribute('aria-label') || t.getAttribute('aria-labelledby')) return;
    const cap = t.querySelector(':scope > caption'); if (cap && (cap.textContent || '').trim()) return;
    let n = t.closest('.scroll-x, .ui-table-wrap, .tbl-wrap') || t, found = null;
    for (let up = 0; up < 4 && n && !found; up++) {
      for (let p = n.previousElementSibling; p && !found; p = p.previousElementSibling) {
        if (/^h[2-6]$/i.test(p.localName) || p.getAttribute('role') === 'heading') found = p;
        else if (p.matches && p.matches('table, .scroll-x, .ui-table-wrap')) break;
        else { const hd = p.querySelector && p.querySelector('h2, h3, h4, h5, h6, .ui-panel-title, .ui-group-title'); if (hd && p.matches('header, .ui-panel-head, .ui-group-head, .panel-head')) found = hd; }
      }
      n = n.parentElement; if (n && n.matches && n.matches('main, #view, .wb-body')) break;
      if (!found && n) { const own = n.matches('section, article, .panel, .ui-panel, .ui-group') && n.querySelector(':scope > header h2, :scope > header h3, :scope > header h4, :scope > .ui-panel-head .ui-panel-title, :scope > .ui-group-title, :scope > h2, :scope > h3, :scope > h4'); if (own) found = own; }
    }
    if (found && (found.textContent || '').trim()) { if (!found.id) found.id = uid('tname'); t.setAttribute('aria-labelledby', found.id); return; }
    const heads = Array.from(t.querySelectorAll('thead th')).map(x => (x.textContent || '').trim()).filter(Boolean);
    t.setAttribute('aria-label', heads.length ? 'Table of ' + heads.slice(0, 3).join(', ') + (heads.length > 3 ? ' and more' : '') : 'Table');
  }
  // a symbol or a unit keeps its case inside capitals (a table's header, the name of a read-out or of a picture): a word with a Greek
  // letter, a micro sign, a superscript or subscript, a single lower-case letter other than "a", a word in mixed case (cGy, mAs, keV,
  // CTDIvol, Dmax) or a unit of length, mass or time is wrapped in span.sym. Only plain text is touched; it reads the same after
  const symWord = (w, before) => {
    const t = String(w).replace(/^[(\[]+|[)\],.:;]+$/g, '');
    if (/[\u0370-\u03ff\u00b5\u00b2\u00b3\u00b9\u2070-\u209f]/.test(t) || /^[b-z]$/.test(t) || /^(Gy|Sv|Bq|Hz|Pa|eV|Ci)$/.test(t) || /^[A-Za-z](max|min|mean|ref|eff)$/.test(t)) return true;
    if (/^(?:[cmkn]m|[km]g|[mn]s|m[lL])(?:\/|$)/.test(t) || (/\d$/.test(before || '') && /^(?:min|dm|mol)$/.test(t))) return true;
    return /[a-z]/.test(t) && /[A-Z]/.test(t) && !/^[A-Z][a-z'\u2019-]*$/.test(t);     // mixed case that is not a capitalised word
  };
  function symSplit(el) {
    if (!el || !el.firstChild || Array.from(el.childNodes).some(n => n.nodeType !== 3)) return;
    const parts = (el.textContent || '').split(/(\s+)/), is = parts.map((w, i) => !!w.trim() && symWord(w, parts[i - 2]));
    if (is.indexOf(true) < 0) return;
    const frag = document.createDocumentFragment();
    parts.forEach((w, i) => { if (is[i]) frag.appendChild(h('span', { class: 'sym', text: w })); else if (w) frag.appendChild(document.createTextNode(w)); });
    el.textContent = ''; el.appendChild(frag);
  }
  function symHead(th) { if (th.hasAttribute('data-sym')) return; symSplit(th); for (const s of Array.from(th.querySelectorAll('span:not(.u):not(.sym)'))) symSplit(s); th.setAttribute('data-sym', ''); }
  function tidyTables(root) {
    for (const t of Array.from(root.querySelectorAll('table'))) {
      if (t.closest('[data-tidy="no"]')) continue;
      tableName(t);
      const hr = t.tHead && t.tHead.rows.length ? t.tHead.rows[t.tHead.rows.length - 1] : null;
      if (!hr) continue;
      for (const th of Array.from(t.tHead.querySelectorAll('th'))) { if (!th.getAttribute('scope')) th.setAttribute('scope', th.colSpan > 1 ? 'colgroup' : 'col'); symHead(th); }
      const labels = [];
      // a unit stands in an element of its own (span.u): in one line of text it follows in brackets
      const headText = th => { const u = th.querySelector('.u'); if (!u || !/\S/.test(u.textContent)) return th.textContent || ''; const c = th.cloneNode(true), v = c.querySelector('.u'), t = v.textContent.trim(); v.textContent = ' ' + (/^\(.*\)$/.test(t) ? t : '(' + t + ')') + ' '; return c.textContent; };
      for (const th of Array.from(hr.cells)) { const txt = headText(th).replace(/\s+/g, ' ').trim(); for (let k = 0; k < (th.colSpan || 1); k++) labels.push(txt); }
      const n = labels.length;
      if (n >= 6 && t.getAttribute('data-frozen') !== 'no') t.classList.add('frozen');
      const stack = n >= 5 && t.getAttribute('data-stack') !== 'no';
      t.classList.toggle('stackable', stack);
      // at the compact tier the header row of a stackable table is visually hidden (each value carries its column's name): a
      // deliberate clip for the page test, as .sr is
      if (stack && t.tHead && !t.tHead.hasAttribute('data-v4-allow-clip')) t.tHead.setAttribute('data-v4-allow-clip', 'visually hidden at the compact tier, where each value shows its column name');
      if (stack && t.getAttribute('role') !== 'table') {      // explicit roles: a table laid out as records keeps its meaning
        t.setAttribute('role', 'table');
        for (const g of Array.from(t.querySelectorAll(':scope > thead, :scope > tbody, :scope > tfoot'))) g.setAttribute('role', 'rowgroup');
      }
      let rowN = 0;
      for (const tb of Array.from(t.tBodies)) for (const tr of Array.from(tb.rows)) {
        if (stack) { tr.setAttribute('role', 'row'); }
        if (!tr.querySelector(':scope > th[scope="rowgroup"]')) rowN++;
        const rh = tr.querySelector(':scope > th[scope="row"]') || tr.cells[0], rhText = cellText(rh);
        let col = 0;
        for (const c of Array.from(tr.cells)) {
          const lab = labels[col] || ''; col += c.colSpan || 1;
          if (stack) {
            c.setAttribute('role', c.localName === 'th' ? (c.getAttribute('scope') === 'row' ? 'rowheader' : 'columnheader') : 'cell');
            if (c.colSpan > 1 || !lab) c.removeAttribute('data-label'); else if (c.getAttribute('data-label') !== lab) c.setAttribute('data-label', lab);
          }
          if (!lab) continue;
          for (const f of Array.from(c.querySelectorAll('input:not([type="hidden"]), select, textarea, button, [role="combobox"], [role="checkbox"], [role="switch"]'))) {
            if (ctlName(f)) continue;
            // a control in the row's own header cell is named by its column and the row's place ("Symbol, row 2")
            const nm = c === rh ? lab + ', row ' + rowN : (rhText ? rhText + ', ' : '') + lab;
            if (f.getAttribute('aria-label') !== nm) { f.setAttribute('aria-label', nm); f.setAttribute('data-cell-name', nm); }
          }
        }
      }
      if (stack) for (const th of Array.from(hr.cells)) th.setAttribute('role', 'columnheader');
      if (stack && t.tHead) for (const tr of Array.from(t.tHead.rows)) tr.setAttribute('role', 'row');
    }
  }
  ui.tidyTables = tidyTables;
  // A number never parts from its unit at the end of a line, nor from the multiplication sign between two numbers: the space between
  // them is a no-break space. ui.joinUnits(text) gives a string so joined; joinWords(root) joins the words of the page's heads,
  // purposes, hints, notes, captions, tables, status lines, read-outs, prediction questions and set-up names, text node by text node, in the page
  // only (no stored string changes, no element is made). A text already joined is left as it is, so a second pass changes nothing.
  ui.joinUnits = BL.noBreak;      // core.js
  const WORDS = '.wb-title, .wb-subtitle, .wb-purpose, .wb-words, .wb-statusline .txt, .wb-pane-caption, .ui-hint, .ui-hintline-text, .ui-notice, .ui-callout-body, .ui-tile-sub, .ui-predict-q, .ui-predict-nums, .setup-open .nm, .setup-open .nm-short, .setup-opt .t, .setup-opt .hint, .ui-tile-num, .ui-tile-unit, .ui-tile-label, .tbl td, .tbl th, dl.kv dd, figcaption, .cap, p.small, .small.dim, .prose p, .prose li, .wb-panels p, .wb-panels li, .wb-about p, .wb-about li, .wb-rail p, .wb-stage-foot';
  const joined = new WeakMap();      // text node -> its text when last looked at
  function joinWords(root) {
    for (const el of Array.from(root.querySelectorAll(WORDS))) {
      if (el.classList.contains('ui-tile-num') && el.textContent.length > 13) continue;      // 8.09 × 1.62 × 1.62 may break at a multiplication sign, not inside a number
      const walk = at => {
        for (const n of Array.from(at.childNodes || [])) {
          if (n.nodeType === 1) { if (!/^(?:textarea|select|script|style|svg|math)$/i.test(n.localName)) walk(n); continue; }
          const v = n.nodeValue; if (n.nodeType !== 3 || typeof v !== 'string' || joined.get(n) === v) continue;
          const t = ui.joinUnits(v); if (t !== v) n.nodeValue = t;
          joined.set(n, t);
        }
      };
      walk(el);
    }
  }
  // A symbol typed with an underscore (k_Q, N_D,w, mu_en) is set with its subscript lowered, and a spelled Greek letter in it as the letter,
  // in every text of a page that is laid out: no stored string changes. Names of files and of values in a program (a_beams.js, bound_incoh) are
  // no symbols: a symbol is one letter, or a spelled Greek one, and what is under it. Text that is typed, copied or drawn stays, and so does a
  // part that carries data-raw
  const RAWSYM = /(^|[^A-Za-z0-9_.#-])(theta|alpha|beta|mu|[A-Za-z\u0370-\u03ff\u00b5])_([A-Za-z0-9\u0370-\u03ff]{1,10}(?:,[A-Za-z0-9]{1,4})*)(?![A-Za-z0-9_]|\.[a-z]{2})|(\))_([A-Za-z0-9]{1,6}(?:,[A-Za-z0-9]{1,4})*)(?![A-Za-z0-9_])/g;
  const SPELLED = { theta: '\u03b8', alpha: '\u03b1', beta: '\u03b2', mu: '\u03bc' };
  function lowerSubs(root) {
    if (typeof document.createTreeWalker !== 'function') return;
    const tw = document.createTreeWalker(root, 4), hits = [];
    for (let n = tw.nextNode(); n; n = tw.nextNode()) if (n.nodeValue.indexOf('_') > 0) hits.push(n);
    for (const n of hits) {
      const p = n.parentElement, v = n.nodeValue, frag = document.createDocumentFragment(); let at = 0;
      if (!p || p.closest('code, pre, kbd, samp, script, style, svg, math, textarea, select, option, [contenteditable="true"], [data-raw], [aria-live]:not([aria-live="off"])')) continue;
      for (const m of v.matchAll(RAWSYM)) {
        if (m[1] === '/' && /[a-z]{2}$/.test(v.slice(0, m.index))) continue;      // a folder before it: the name of a file
        frag.appendChild(document.createTextNode(v.slice(at, m.index) + (m[4] ? ')' : m[1] + (SPELLED[m[2]] || m[2]))));
        frag.appendChild(h('sub', { text: m[4] ? m[5] : m[3] })); at = m.index + m[0].length;
      }
      if (at) { if (at < v.length) frag.appendChild(document.createTextNode(v.slice(at))); p.replaceChild(frag, n); }
    }
  }
  function tidyPage(root) {
    root = root || BL.$('view'); if (!root || !root.querySelectorAll) return;
    // no level is skipped: a heading stands one level under the one it belongs to (the last one before it with a lower number), or at
    // its own level where that is higher up. The words and the look stay; only the level that is read out changes (aria-level). A level
    // the page itself gives (aria-level without the kit's mark) is kept
    const over = [];
    // a heading not laid out (hidden, in a closed dialog, or under display: none) is left out of the count
    const laidOut = (() => { try { return document.documentElement.getClientRects().length > 0; } catch (e) { return false; } })();
    for (const x of Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]'))) {
      if (x.closest('[hidden], dialog')) continue;
      if (laidOut) { let gone = false; try { gone = x.getClientRects().length === 0; } catch (e) { gone = false; } if (gone) continue; }
      const tag = /^H[1-6]$/i.test(x.tagName) ? +x.tagName[1] : 0, given = x.hasAttribute('aria-level') && !(tag && x.hasAttribute('data-kit-level'));
      const own = given || !tag ? parseInt(x.getAttribute('aria-level'), 10) || tag || 2 : tag;
      while (over.length && over[over.length - 1].own >= own) over.pop();
      const top = over[over.length - 1], want = given || !tag || !top ? own : Math.min(own, top.want + 1);
      if (!given && tag) {
        if (want !== own) { if (x.getAttribute('aria-level') !== String(want)) x.setAttribute('aria-level', String(want)); x.setAttribute('data-kit-level', '1'); }
        else if (x.hasAttribute('data-kit-level')) { x.removeAttribute('aria-level'); x.removeAttribute('data-kit-level'); }
      }
      over.push({ own: own, want: want });
    }
    for (const g of Array.from(root.querySelectorAll('[role="radiogroup"], [role="group"].ui-seg'))) {
      if (g.getAttribute('aria-label') || g.getAttribute('aria-labelledby')) continue;
      // the field's label (BL.ui or the older BL.field), else the title of its block, else a heading or label just before it
      const f = g.closest('.ui-field, .field'), lab = f && (f.querySelector('.ui-label') || Array.from(f.children).find(c => c.localName === 'label'));
      const grp = !lab && g.closest('.ui-group, .ui-panel'), gt = grp && grp.querySelector('.ui-group-title, .ui-panel-title');
      const pv = g.previousElementSibling, near = !lab && !gt && pv && /^(h[2-6]|label|legend)$/i.test(pv.localName) && (pv.textContent || '').trim() ? pv : null;
      const src = lab || gt || near;
      if (src) { if (!src.id) src.id = uid('name'); g.setAttribute('aria-labelledby', src.id); }
      else if (g.title) g.setAttribute('aria-label', g.title);
      else {      // no name anywhere near (a section to name it in the sweep): say what the choice is between
        const opts = Array.from(g.querySelectorAll('[role="radio"], button')).map(b => (b.textContent || '').trim()).filter(Boolean);
        if (opts.length > 1) g.setAttribute('aria-label', 'Choose one: ' + opts.slice(0, -1).join(', ') + ' or ' + opts[opts.length - 1]);
      }
    }
    for (const b of Array.from(root.querySelectorAll('.btn.icon-only[aria-label]:not([data-short])'))) { const s = shortName(b.getAttribute('aria-label')); if (s) b.setAttribute('data-short', s); }
    try { tidyTables(root); } catch (e) { console.error(e); }
    try { for (const e of Array.from(root.querySelectorAll('.ui-tile-label > span:first-child, .wb-pane-name'))) symSplit(e); joinWords(root); lowerSubs(root); } catch (e) { console.error(e); }
  }
  ui.tidyPage = tidyPage;
  let tidyT = 0;
  const tidySoon = () => { if (tidyT) return; tidyT = requestAnimationFrame(() => { tidyT = 0; tidyPage(); }); };

  // ================================================================ start-up wiring: palette keys, top-bar buttons, theme, navigation polish
  const THEMES = [['auto', 'contrast', 'Theme follows the system'], ['light', 'sun', 'Light theme'], ['dark', 'moon', 'Dark theme']];
  function applyTheme(t) {
    const root = document.documentElement;
    if (t === 'light' || t === 'dark') root.setAttribute('data-theme', t); else root.removeAttribute('data-theme');
  }
  function themeButton() {
    const b = h('button', { type: 'button', class: 'top-btn', id: 'top-theme', 'data-short': 'Theme' });
    const paint = () => { const t = BL.store.get('theme', 'auto'), d = THEMES.find(x => x[0] === t) || THEMES[0]; BL.clear(b); b.appendChild(ui.icon(d[1])); b.setAttribute('aria-label', d[2] + '. Change theme'); b.title = d[2]; };
    b.addEventListener('click', () => { const t = BL.store.get('theme', 'auto'), i = THEMES.findIndex(x => x[0] === t), n = THEMES[(i + 1) % THEMES.length][0]; BL.store.set('theme', n); applyTheme(n); paint(); });
    paint();
    return b;
  }
  // Tabs that scroll sideways fade at the edge where more tabs are hidden (data-more = 'l', 'r' or 'lr').
  function edges(el) {
    const sl = el.scrollLeft || 0, max = (el.scrollWidth || 0) - (el.clientWidth || 0), v = (sl > 2 ? 'l' : '') + (sl < max - 2 ? 'r' : '');
    if ((el.getAttribute('data-more') || '') !== v) { if (v) el.setAttribute('data-more', v); else el.removeAttribute('data-more'); }
    // a row that scrolls on purpose (ui.tabs) is a deliberate clip while it overflows, and only then
    if (el.classList.contains('ui-tabs') && el.getAttribute('data-scroll') !== 'no') {
      const over = max > 1;
      if (over && !el.hasAttribute('data-v4-allow-clip')) el.setAttribute('data-v4-allow-clip', 'scrolls sideways with faded edges');
      else if (!over && el.hasAttribute('data-v4-allow-clip')) el.removeAttribute('data-v4-allow-clip');
    }
  }
  ui.edges = edges;
  // The current section is kept in sight in the sidebar's own scroll.
  function revealCurrent() {
    const nav = BL.$('nav'), a = nav && nav.querySelector('.side-link[aria-current="page"]');
    if (!a || !nav.clientHeight || a.closest('[hidden]')) return;
    try { const r = a.getBoundingClientRect(), n = nav.getBoundingClientRect(); if (r.top < n.top + 8) nav.scrollTop -= n.top + 8 - r.top; else if (r.bottom > n.bottom - 8) nav.scrollTop += r.bottom - n.bottom + 8; } catch (e) { /* ignore */ }
  }
  // Below 1024 px the sidebar is a drawer: the menu button opens it; Escape, the close button, the backdrop or following a
  // link closes it. While it is open the page behind is inert and Tab cycles inside the drawer.
  const DRAWER = '(max-width: 1023.98px)';
  function drawer() {
    const side = BL.$('side'), btn = BL.$('top-menu'), shut = BL.$('side-close'), scrim = BL.$('side-scrim'), shell = BL.$('shell');
    if (!side) return null;
    const isDrawer = () => { try { return !!(window.matchMedia && window.matchMedia(DRAWER).matches); } catch (e) { return false; } };
    const focusables = () => Array.from(side.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')).filter(e => !e.closest('[hidden]'));
    let open = false, animT = 0, backTo = null;
    const D = { el: side, kind: 'drawer', close: () => set(false, true) };
    function set(on, focusBack) {
      const d = isDrawer();
      on = !!on && d;
      if (on !== open && d) { document.documentElement.classList.add('drawer-anim'); clearTimeout(animT); animT = setTimeout(() => document.documentElement.classList.remove('drawer-anim'), 400); }
      open = on;
      side.classList.toggle('is-open', on);
      if (btn) btn.setAttribute('aria-expanded', String(on));
      if (scrim) scrim.hidden = !on;
      if (shell) { if (on) shell.setAttribute('inert', ''); else shell.removeAttribute('inert'); }
      if (d && !on) side.setAttribute('inert', ''); else side.removeAttribute('inert');
      if (on) { side.setAttribute('role', 'dialog'); side.setAttribute('aria-modal', 'true'); } else { side.removeAttribute('role'); side.removeAttribute('aria-modal'); }
      document.documentElement.classList.toggle('drawer-open', on);
      if (on) { revealCurrent(); const cur = side.querySelector('.side-link[aria-current="page"], .nav-row[aria-current="page"], .nav-row[aria-current="true"]'), f = cur && !cur.closest('[hidden]') ? cur : focusables()[0]; try { (f || side).focus(); } catch (e) { /* ignore */ } }
      else if (focusBack) { const t = backTo && backTo.focus && backTo.isConnected !== false && !(backTo.closest && backTo.closest('[hidden]')) ? backTo : btn; if (t) { try { t.focus(); } catch (e) { /* ignore */ } } }
      if (!on) backTo = null;
      if (on) ui.layers.push(D); else ui.layers.remove(D);
    }
    if (btn) btn.addEventListener('click', () => set(!open));
    if (shut) shut.addEventListener('click', () => set(false, true));
    if (scrim) scrim.addEventListener('click', () => set(false, true));
    side.addEventListener('click', ev => {
      const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!a || !open) return;
      set(false);
      const v = BL.$('view');      // the page that opens takes the focus, so the keyboard carries on from there
      if (v) setTimeout(() => { try { if (v.contains(document.activeElement) && document.activeElement !== v) return; v.setAttribute('tabindex', '-1'); v.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 0);
    });
    side.addEventListener('keydown', ev => {
      if (!open) return;
      if (ev.key === 'Escape') { ev.preventDefault(); set(false, true); return; }
      if (ev.key !== 'Tab') return;
      const f = focusables(); if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    });
    window.addEventListener('hashchange', () => { if (open) set(false); });
    try { window.matchMedia(DRAWER).addEventListener('change', () => set(false)); } catch (e) { /* older browsers: the drawer closes on navigation */ }
    set(false);
    // open(opener): the focus goes back to opener (else the menu button) when the drawer closes
    return { open: opener => { backTo = opener && opener.focus ? opener : null; set(true); }, close: () => set(false, true), isOpen: () => open };
  }
  ui.install = function () {
    if (ui.installed) return;
    ui.installed = true;
    applyTheme(BL.store.get('theme', 'auto'));
    document.documentElement.setAttribute('data-motion', BL.store.get('motion', 'system'));
    // "Skip to main content": the first stop for the keyboard. It moves the focus to the page itself and leaves the address
    // alone (#view is not a route).
    let skip = BL.$('skip-link');
    const app0 = BL.$('app') || document.body;
    if (!skip && app0) { skip = h('a', { class: 'skip-link', id: 'skip-link', href: '#view', text: 'Skip to main content' }); app0.insertBefore(skip, app0.firstChild); }
    if (skip && !skip.dataset.wired) {
      skip.dataset.wired = '1';
      skip.addEventListener('click', ev => { ev.preventDefault(); const v = BL.$('view'); if (!v) return; v.setAttribute('tabindex', '-1'); try { v.focus({ preventScroll: false }); } catch (e) { v.focus(); } });
    }
    // on a simulator page three more skip links follow it: the stage, the read-outs and set up (shown by html[data-page])
    if (skip && skip.parentNode && !BL.$('skip-stage')) {
      let at = skip;
      for (const [rid, name, text] of [['skip-stage', 'stage', 'Skip to the stage'], ['skip-tiles', 'tiles', 'Skip to the read-outs'], ['skip-rail', 'rail', 'Skip to set up']]) {
        const a = h('a', { class: 'skip-link kit-skip', id: rid, href: '#view', 'data-region': name, text: text });
        a.addEventListener('click', ev => { ev.preventDefault(); if (!regionTo(name)) { const v = BL.$('view'); if (v) { v.setAttribute('tabindex', '-1'); v.focus(); } } });
        at.parentNode.insertBefore(a, at.nextSibling); at = a;
      }
    }
    const topIn = document.querySelector('.top-in'), meta = BL.$('top-meta');
    let tools = BL.$('top-tools');
    if (!tools && topIn) { tools = h('div', { class: 'top-tools', id: 'top-tools' }); if (meta && meta.parentNode === topIn) topIn.insertBefore(tools, meta); else topIn.appendChild(tools); }
    if (tools && !BL.$('top-search')) tools.appendChild(h('button', { type: 'button', class: 'top-search', id: 'top-search', 'aria-label': 'Search (Ctrl+K): find a section, set-up, tutorial, lesson or question','aria-keyshortcuts': 'Control+K Meta+K' }, ui.icon('search'), h('span', { class: 'top-search-text', text: 'Search' }), h('kbd', { class: 'top-kbd', text: /Mac|iPhone|iPad/.test(String(navigator.platform || navigator.userAgent || '')) ? '⌘ K' : 'Ctrl K' })));
    const sb = BL.$('top-search'); if (sb && !sb.dataset.wired) { sb.dataset.wired = '1'; sb.addEventListener('click', () => ui.palette.open()); }
    if (tools && !BL.$('top-motion')) {
      const mb = h('button', { type: 'button', class: 'top-btn', id: 'top-motion', 'data-short': 'Motion', hidden: true, 'aria-pressed': 'false', 'aria-label': 'Pause motion', title: 'Pause the motion on this page' }, ui.icon('pause'));
      mb.addEventListener('click', () => ui.setMotionPaused(!BL.store.get('motionPaused', false)));
      tools.appendChild(mb);
    }
    if (tools && !BL.$('top-theme')) tools.appendChild(themeButton());
    paintMotion();
    const menuBtn = BL.$('top-menu'), closeBtn = BL.$('side-close');
    if (menuBtn && !menuBtn.firstChild) menuBtn.appendChild(ui.icon('menu', { size: 20 }));
    if (closeBtn && !closeBtn.firstChild) closeBtn.appendChild(ui.icon('close', { size: 20 }));
    ui.drawer = drawer();
    // the keys of the kit: Ctrl K (search), Escape (the innermost layer), Ctrl Enter (the page's primary action), r and
    // Shift r (the regions of a simulator page)
    document.addEventListener('keydown', keyDispatch);
    // the controls sheet: the bottom bar's Controls key (phonebar.js loads after the kit, so the hook is set once it is there),
    // the fold when the focus leaves, and the room for the pinned stage when the window changes
    csWire(); requestAnimationFrame(csWire); setTimeout(csWire, 0);
    document.addEventListener('focusin', csFocus, true);
    document.addEventListener('focusin', toastFocus, true);
    document.addEventListener('focusin', placeSeen, true); document.addEventListener('pointerdown', placeLeft, true);
    try { new MutationObserver(() => { if (PLACE.el && !PLACE.el.isConnected) placeKeep(); }).observe(document.body, { childList: true, subtree: true }); } catch (e) { /* no observer: the focus stays where the browser puts it */ }
    window.addEventListener('resize', () => { if (CS.open) csSize(); });
    ui.keys.add({ id: 'kit-search', keys: 'Ctrl+K', global: true, inDialog: true, label: 'Open or close search', run: () => { if (ui.palette.isOpen()) ui.palette.close(); else ui.palette.open(); } });
    ui.keys.add({ id: 'kit-escape', keys: 'Escape', global: true, inDialog: true, typing: true, label: 'Close the open menu, pop-over or sheet',
      when: ev => { const L = ui.layers.top(), dlg = openDialog(); return !!L && (!dlg || dlg.contains(L.el)) && !(dlg && ev.target && !dlg.contains(ev.target)); },
      run: () => { const L = ui.layers.top(); if (L) L.close('escape'); } });
    ui.keys.add({ id: 'kit-primary', keys: 'Ctrl+Enter', global: true, label: 'Run the main action of the page', where: 'Simulators',
      when: () => { const b = SIM.info && SIM.info.primary(); return !!(b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !b.closest('[hidden]')); },
      run: () => { commitTyped(); SIM.info.primary().click(); } });
    ui.keys.add({ id: 'kit-region', keys: ['r', 'Shift+r'], global: true, label: 'Move to the next or previous part of the page: set up, stage, read-outs, analysis', where: 'Simulators',
      when: () => !!SIM.info, run: ev => regionGo(ev.shiftKey ? -1 : 1) });
    const view0 = BL.$('view');
    if (view0) {
      try { if (window.ResizeObserver) new ResizeObserver(en => { const r = en && en[0] && en[0].contentRect; tierSet(r && r.width ? r.width : view0.clientWidth); }).observe(view0); } catch (e) { /* ui.tier() measures on demand */ }
      try { if (window.MutationObserver) new MutationObserver(tidySoon).observe(view0, { childList: true, subtree: true }); } catch (e) { /* tidied when a page opens */ }
    }
    // the motion setting can change from anywhere (the settings page writes html data-motion): listeners hear it
    try {
      if (window.MutationObserver) new MutationObserver(() => { paintMotion(); const p = ui.motionPaused(); for (const fn of Array.from(motion.subs)) { try { fn(p); } catch (e) { console.error(e); } } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    } catch (e) { /* ui.motionPaused() is read every frame anyway */ }
    // the display button and the sidebar switch: made here, shown by the packages that give them their work
    if (tools && !BL.$('top-display')) {
      const db = h('button', { type: 'button', class: 'top-btn', id: 'top-display', 'data-short': 'Display', hidden: true, 'aria-label': 'Display settings', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, ui.icon('display'));
      db.addEventListener('click', () => { if (typeof ui.display === 'function') ui.display(db); });
      tools.insertBefore(db, BL.$('top-theme') || null);
    }
    // short names for the labels-on setting (the full name stays the accessible name)
    setTimeout(() => { const hb = BL.$('top-help'); if (hb && !hb.hasAttribute('data-short')) hb.setAttribute('data-short', 'Help'); }, 0);
    // the sidebar switch: html[data-side] is auto (the default: a rail in a lab and on All labs, open elsewhere), open or rail
    // (store key side). Nothing stored: the attribute is left as the pre-paint script left it (unset means auto). The button
    // folds or unfolds the sidebar as it is shown now and is pressed while the rail shows.
    const sideT = BL.$('side-toggle');
    if (sideT && !sideT.dataset.wired) {
      sideT.dataset.wired = '1';
      const root = document.documentElement;
      const sideNow = () => { const s = BL.store.get('side', null); return s === 'open' || s === 'rail' ? s : 'auto'; };
      const railShown = () => {
        const w = window.innerWidth || 1280; if (w < 1024) return false; if (w < 1280) return true;
        const s = sideNow(); return s === 'rail' || (s === 'auto' && /^(simulator|launcher)$/.test(root.getAttribute('data-page') || ''));
      };
      const paintSide = () => { const s = sideNow(); if (s === 'auto') { if (root.getAttribute('data-side') !== 'auto' && root.hasAttribute('data-side')) root.setAttribute('data-side', 'auto'); } else if (root.getAttribute('data-side') !== s) root.setAttribute('data-side', s); sideT.setAttribute('aria-pressed', String(railShown())); };
      sideT.addEventListener('click', () => { BL.store.set('side', railShown() ? 'open' : 'rail'); paintSide(); });
      try { if (window.MutationObserver) new MutationObserver(paintSide).observe(root, { attributes: true, attributeFilter: ['data-page'] }); } catch (e) { /* painted on each click */ }
      window.addEventListener('resize', paintSide);
      paintSide();
    }
    // the mount points of the page: the display panel and the bottom bar, empty and hidden until display.js and phonebar.js fill them
    ui.mounts = { display: BL.$('display') || null, tabbar: BL.$('tabbar') || null };
    const top = document.querySelector('.top');
    if (top && window.ResizeObserver) new ResizeObserver(() => { try { document.documentElement.style.setProperty('--top-h', Math.round(top.getBoundingClientRect().height) + 'px'); } catch (e) { /* ignore */ } }).observe(top);
    // faded edges on tabs that scroll: on scroll, on resize, and (at most every 250 ms) when the page changes
    document.addEventListener('scroll', ev => { const t = ev.target; if (t && t.classList && t.classList.contains('tabs')) edges(t); }, true);
    let edgeTimer = 0;
    const edgesSoon = () => { if (edgeTimer) return; edgeTimer = setTimeout(() => { edgeTimer = 0; const v = BL.$('view'); if (v) for (const t of v.querySelectorAll('.tabs')) edges(t); }, 250); };
    window.addEventListener('resize', edgesSoon);
    try { if (window.MutationObserver && BL.$('view')) new MutationObserver(edgesSoon).observe(BL.$('view'), { childList: true, subtree: true }); } catch (e) { /* ignore */ }
    window.addEventListener('hashchange', () => setTimeout(revealCurrent, 0));
    setTimeout(revealCurrent, 0);
    // a mission finished where its dock is out of sight, or a learning-page mission (which has no dock), is told in a toast
    if (BL.missions) BL.missions.on(ev => {
      if (ev.type !== 'complete' || !ev.mission) return;
      const d = ev.mission.auto ? null : document.querySelector('.ms-dock[data-section="' + ev.mission.section + '"]');
      let seen = false;
      if (d && d.isConnected && !d.hidden) { try { const r = d.getBoundingClientRect(); seen = r.bottom > 0 && r.top < (window.innerHeight || 800); } catch (e) { seen = true; } }
      if (!seen) ui.missionToast(ev);
    });
  };
  // missionToast(ev): "Mission complete. <title>" with its stars and a link to the missions, through BL.toast, so it is one of the two
  // messages that show at a time and waits its turn with the others. Returns the toast (null while it waits)
  ui.missionToast = function (ev) {
    if (!ev || !ev.mission) return null;
    const text = (ev.first === false ? 'Mission improved. ' : 'Mission complete. ') + ev.mission.title;
    const dress = t => {      // when it comes up, at once or after its wait
      const m = t && !t.classList.contains('ms-toast') && t.querySelector('.toast-msg'); if (!m) return;
      t.classList.add('ms-toast'); const ic = t.querySelector('.toast-ic'); if (ic) ic.remove(); m.append(' ', ui.stars(ev.stars, { size: 15 }));
    };
    const t = BL.toast(text, { kind: 'done', action: BL.views.missions ? { label: 'Missions', href: '#missions' } : null, ms: BL.views.missions ? undefined : 5200, onShow: dress });
    ui.announce(text, { keep: true, tag: 'mission' });
    dress(t);
    return t;
  };
  // the palette and the top-bar buttons are put in place when the program starts (app.js calls BL.start)
  const start0 = BL.start;
  BL.start = function () { try { ui.install(); } catch (e) { console.error(e); } return start0.apply(this, arguments); };
})();
