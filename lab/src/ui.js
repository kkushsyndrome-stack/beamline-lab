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
  // the sidebar takes its share of the width (the same widths as the CSS in page.html)
  const narrow = () => { try { return !!(window.matchMedia && window.matchMedia('(max-width: 999.98px), (min-width: 1024px) and (max-width: 1179.98px)').matches); } catch (e) { return false; } };
  ui.reduced = reduced; ui.uid = uid; ui.parse = num; ui.safeId = safeId;

  // ================================================================ the status region and motion that starts by itself
  // announce(text): one polite, visually hidden status region in the shell (#announcer, role=status). Page changes use it
  // (core.js), toasts (BL.toast, the mission toast), the chart's zoom and crosshair readouts, and so can a page:
  // announceResults(text) is for a result a person is waiting for (it waits 500 ms so a burst of updates is said once). It is
  // the only region that speaks: the visible #toasts box and the chart's own text are not live. Two queues of one message each:
  // a plain message (the last one said within 60 ms wins) and a result (the last one within 500 ms wins). A plain message never
  // cancels a waiting result, nor the other way round: both are said, the earlier due first, at least 150 ms apart (a message alone is never held back). Text said
  // again later is announced again (the region is emptied first). While a modal dialog is open the rest of the page is hidden
  // from assistive technology, so the text goes into a status region inside the open dialog (data-announcer) and not into
  // #announcer.
  const ann = { q: { p: null, r: null }, t: 0, clear: 0, gap: 0 };
  function announcer() {
    let el = BL.$('announcer'); if (el) return el;
    el = h('div', { id: 'announcer', class: 'sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
    (BL.$('app') || document.body).appendChild(el);
    return el;
  }
  function openDialog() {
    try { const all = Array.from(document.querySelectorAll('dialog')).filter(d => d.open === true || d.hasAttribute('open')); return all.length ? all[all.length - 1] : null; } catch (e) { return null; }
  }
  function annTarget() {      // the region to speak in now, and whether it was only just made (a new live region needs a moment before its text counts)
    const dlg = openDialog();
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
    const items = [ann.q.p, ann.q.r].filter(Boolean).sort((a, b) => a.due - b.due);
    if (!items.length) return;
    const it = items[0], now = Date.now(), at = Math.max(it.due, ann.gap);
    ann.t = setTimeout(() => {
      ann.t = 0;
      const tg = annTarget();
      if (tg.fresh) { it.due = Date.now() + 60; ann.t = setTimeout(annPump, 60); return; }
      ann.q[it.kind] = null; ann.gap = ann.q.p || ann.q.r ? Date.now() + 150 : 0;
      annWipe(); tg.el.textContent = it.msg;
      clearTimeout(ann.clear); ann.clear = setTimeout(annWipe, 10000);
      annPump();
    }, Math.max(0, at - now));
  }
  ui.announce = function (text, o) {
    const msg = String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim(), kind = o && o.delay > 60 ? 'r' : 'p';
    announcer(); annTarget();                  // the regions exist before text goes into them
    if (!msg) { ann.q.p = ann.q.r = null; clearTimeout(ann.t); clearTimeout(ann.clear); ann.t = 0; annWipe(); return; }
    clearTimeout(ann.clear); annWipe();
    ann.q[kind] = { kind: kind, msg: msg, due: Date.now() + (o && o.delay >= 0 ? o.delay : 60) };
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
  ui.pageChanged = function () { paintMotion(); };
  ui.toast = (t) => BL.toast(t);

  // value, set, onChange on any element
  function valued(el, get, put) {
    const subs = [];
    Object.defineProperty(el, 'value', { configurable: true, enumerable: true, get: get, set: v => put(v, false) });
    el.set = (v, fire) => put(v, !!fire);
    el.onChange = fn => { if (typeof fn === 'function') subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; };
    el.emit = (v, info) => { for (const f of subs.slice()) { try { f(v, el, info); } catch (e) { console.error(e); } } };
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
    compass: [C(12, 12, 9), P('M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z')], repeat: [P('M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19'), P('M16 3l3 3-3 3'), P('M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5'), P('M8 21l-3-3 3-3')],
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
    b.setLabel = t => { const l = b.querySelector('.btn-label'); if (l) l.textContent = t; else b.appendChild(h('span', { class: 'btn-label', text: t })); };
    b.setPressed = on => b.setAttribute('aria-pressed', String(!!on));
    return b;
  };

  // ================================================================ labelled fields
  function fieldBox(kind, o, id, control, extraHead, forId) {
    const lab = o.label ? h(forId ? 'label' : 'span', { class: 'ui-label', id: id + '-label', 'for': forId || null }, o.label) : null;
    const head = lab || o.help || extraHead ? h('div', { class: 'ui-field-head' }, lab, o.help ? ui.help(o.help, { label: textOf(o.label), id: id + '-help' }) : null, extraHead || null) : null;
    return h('div', { class: 'ui-field ui-' + kind + (o.class ? ' ' + o.class : ''), id: id + '-field' }, head, control, o.hint ? h('p', { class: 'ui-hint', id: id + '-hint', text: o.hint }) : null);
  }
  // field(label, control, { id, hint, help }): any control under a label (the replacement for BL.field)
  ui.field = function (label, control, o) {
    o = Object.assign({}, o, { label: label });
    const id = o.id || (control && control.id) || uid('field');
    return fieldBox('custom', o, id, control, null, control && /^(INPUT|SELECT|TEXTAREA)$/.test(control.tagName) ? control.id || null : null);
  };

  // A text box for numbers: accepts decimal commas and a Unicode minus; arrow keys step (Shift: 10 steps; PageUp and
  // PageDown: 10 steps); Escape puts back the last good value. commit(v) receives a finite number.
  function numBox(o, id, show, get, commit, nudge) {
    const inp = h('input', { class: 'input num ui-num', id: id, type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': o.hint ? id + '-hint' : null, 'aria-label': o.ariaLabel || null, style: o.width ? 'width:' + o.width : null });
    inp.addEventListener('change', () => { const v = num(inp.value); if (isFinite(v)) commit(v); else if (o.empty && String(inp.value).trim() === '') commit(null); else inp.value = show(get()); });
    inp.addEventListener('keydown', ev => {
      const k = ev.key; let d = 0;
      if (k === 'ArrowUp') d = 1; else if (k === 'ArrowDown') d = -1; else if (k === 'PageUp') d = 10; else if (k === 'PageDown') d = -10;
      else if (k === 'Escape') { inp.value = show(get()); return; }
      if (!d) return;
      ev.preventDefault();
      const cur = isFinite(num(inp.value)) ? num(inp.value) : get();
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
    const box = numBox(o, id, show, () => val, v => put(v, true), nudge);
    const valBox = h('span', { class: 'ui-numbox' }, box, o.unit ? h('span', { class: 'ui-unit', text: o.unit }) : null);
    function paint() {
      box.value = show(val); range.value = String(toPos(val));
      const lo = log ? 0 : min, hi = log ? N : max;
      range.style.setProperty('--fill', (hi > lo ? clamp((toPos(val) - lo) / (hi - lo) * 100, 0, 100) : 0).toFixed(2) + '%');
      range.setAttribute('aria-valuetext', show(val) + (o.unit ? ' ' + o.unit : ''));
    }
    function put(v, fire) {
      if (v === null || v === undefined || !isFinite(+v)) { paint(); return; }
      val = snap(+v); paint();
      if (fire && val !== last) { last = val; el.emit(val); } else if (!fire) last = val;
    }
    range.addEventListener('input', () => { const v = snap(fromPos(+range.value)); if (o.live === false) { val = v; box.value = show(v); return; } put(v, true); });
    range.addEventListener('change', () => put(fromPos(+range.value), true));
    range.addEventListener('keydown', ev => {
      const k = ev.key; let nv = null;
      if (k === 'ArrowUp' || k === 'ArrowRight') nv = nudge(val, ev.shiftKey ? 10 : 1); else if (k === 'ArrowDown' || k === 'ArrowLeft') nv = nudge(val, ev.shiftKey ? -10 : -1);
      else if (k === 'PageUp') nv = nudge(val, 10); else if (k === 'PageDown') nv = nudge(val, -10); else if (k === 'Home') nv = min; else if (k === 'End') nv = max;
      if (nv === null) return;
      ev.preventDefault(); put(nv, true);
    });
    const scale = o.scale === false ? null : h('div', { class: 'ui-scale', 'aria-hidden': 'true' }, h('span', { text: show(min) }), h('span', { text: show(max) + (o.unit ? ' ' + o.unit : '') }));
    const el = valued(fieldBox('slider', o, id, h('div', { class: 'ui-slider-track' }, range, scale), valBox, id), () => val, put);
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
    const box = numBox(o, id, show, () => val, v => put(v, true), (v, d) => clamp(+(v + d * step).toFixed(10), min, max));
    function put(v, fire) {
      if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) { if (!o.empty) { box.value = show(val); return; } val = null; }
      else if (!isFinite(+v)) { box.value = show(val); return; } else val = clamp(+v, min, max);
      box.value = show(val);
      if (fire && val !== last) { last = val; el.emit(val); } else if (!fire) last = val;
    }
    const ctl = o.unit ? h('span', { class: 'ui-numbox wide' }, box, h('span', { class: 'ui-unit', text: o.unit })) : box;
    const el = valued(o.label ? fieldBox('number', o, id, ctl, null, id) : h('span', { class: 'ui-field ui-number bare', id: id + '-field' }, ctl), () => val, put);
    el.input = box; el.setDisabled = d => { box.disabled = !!d; };
    box.value = show(val);
    if (o.onChange) el.onChange(o.onChange);
    return el;
  };

  // stepper({ id, label, value, min, max, step, unit, format, decimals, onChange }): a number between minus and plus buttons
  ui.stepper = function (o) {
    const id = o.id || uid('step'), inner = ui.number(Object.assign({}, o, { label: null, help: null, hint: null, id: id, onChange: null }));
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
      const b = h('button', { type: 'button', id: o.buttonId ? o.buttonId(v) : id + '-' + idOf(v), 'data-v': String(v), title: title || null, disabled: !arr && it.disabled ? true : null, role: multi ? null : 'radio' }, !arr && it.icon ? ui.icon(it.icon, { size: 16 }) : null, t === undefined || t === null ? String(v) : t);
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
    const el = valued(o.label || o.help || o.hint ? fieldBox('segf', o, id, box) : box, () => (multi ? val.slice() : val), (v, fire) => { if (multi) { val = Array.isArray(v) ? v.slice() : []; paint(); if (fire) el.emit(val.slice()); } else pick(v, fire); });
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
  // button (a sheet along the bottom of a phone screen). Items: { label, sub, href, current, preset, onSelect(ev) }.
  // The button gets aria-haspopup, aria-expanded and aria-controls. Focus moves to the current (or first) item; the arrow
  // keys, Home and End move; Escape closes and returns focus to the button; Tab or a click outside closes.
  // Returns { el, open(), close(returnFocus), isOpen(), button }.
  ui.menu = function (btn, o) {
    o = o || {};
    const id = o.id || uid('menu');
    const el = h('div', { class: 'ui-menu', id: id, role: 'menu', tabindex: '-1', 'aria-label': o.label || null });
    const scrim = h('div', { class: 'ui-menu-scrim', 'aria-hidden': 'true' });
    btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', id);
    let isOpen = false, opener = null;      // opener: the key press that opened the menu, which its own key handler ignores
    const M = { el: el, button: btn, isOpen: () => isOpen };
    const itemEls = () => Array.from(el.querySelectorAll('.ui-menu-item'));
    const sheet = () => (window.innerWidth || 1280) < 560;
    function build() {
      BL.clear(el);
      if (o.title) el.appendChild(h('div', { class: 'ui-menu-title', 'aria-hidden': 'true', text: o.title }));
      for (const it of (typeof o.items === 'function' ? o.items() : o.items) || []) {
        const b = h(it.href ? 'a' : 'button', { id: it.id || null, class: 'ui-menu-item', role: 'menuitem', tabindex: '-1', href: it.href || null, type: it.href ? null : 'button', 'aria-current': it.current ? 'true' : null, 'data-preset': it.preset !== undefined && it.preset !== null ? String(it.preset) : null },
          h('span', null, h('span', { class: 'ui-menu-label', text: it.label }), it.sub ? h('span', { class: 'ui-menu-sub', text: it.sub }) : null));
        b.addEventListener('click', ev => { close(false); if (it.onSelect) it.onSelect(ev); });
        el.appendChild(b);
      }
    }
    function place() {
      const sh = sheet();
      el.classList.toggle('is-sheet', sh);
      if (sh) { el.style.left = ''; el.style.top = ''; return; }
      let r; try { r = btn.getBoundingClientRect(); } catch (e) { r = { left: 0, right: 0, top: 0, bottom: 0 }; }
      const sx = window.scrollX || window.pageXOffset || 0, sy = window.scrollY || window.pageYOffset || 0;
      const vw = (document.documentElement && document.documentElement.clientWidth) || window.innerWidth || 1280, vh = window.innerHeight || 800;
      const w = el.offsetWidth || 260, hh = el.offsetHeight || 200;
      let left = r.left + sx; if (left + w > sx + vw - 8) left = Math.max(sx + 8, r.right + sx - w);
      const above = r.bottom + hh + 8 > vh && r.top - hh - 8 > 0;
      el.style.left = Math.round(left) + 'px'; el.style.top = Math.round(above ? r.top + sy - hh - 6 : r.bottom + sy + 6) + 'px';
    }
    const outside = ev => { if (!el.contains(ev.target) && !btn.contains(ev.target)) close(false); };
    const onResize = () => close(false);
    function onKey(ev) {
      if (!isOpen || ev === opener) return;
      if (ev.key === 'Escape') { ev.preventDefault(); if (ev.stopPropagation) ev.stopPropagation(); close(true); return; }
      if (ev.key === 'Tab') { close(false); return; }
      const items = itemEls(), i = items.indexOf(document.activeElement);
      let j = -1;
      if (ev.key === 'ArrowDown') j = i < 0 ? 0 : (i + 1) % items.length; else if (ev.key === 'ArrowUp') j = i < 0 ? items.length - 1 : (i - 1 + items.length) % items.length;
      else if (ev.key === 'Home') j = 0; else if (ev.key === 'End') j = items.length - 1;
      if (j >= 0 && items[j]) { ev.preventDefault(); items[j].focus(); }
    }
    function open(last) {
      if (isOpen) return M;
      build(); isOpen = true;
      if (sheet()) document.body.appendChild(scrim);
      document.body.appendChild(el); place();
      btn.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); window.addEventListener('resize', onResize);
      const items = itemEls(), cur = items.find(x => x.getAttribute('aria-current') === 'true'), f = last ? items[items.length - 1] : cur || items[0];
      try { (f || el).focus(); } catch (e) { /* focus is a nicety */ }
      if (o.onOpen) o.onOpen(M);
      return M;
    }
    function close(returnFocus) {
      if (!isOpen) return;
      isOpen = false; el.remove(); scrim.remove(); btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', onResize);
      if (returnFocus) { try { btn.focus(); } catch (e) { /* ignore */ } }
    }
    btn.addEventListener('click', ev => { ev.preventDefault(); if (isOpen) close(true); else open(); });
    btn.addEventListener('keydown', ev => { if (!isOpen && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) { ev.preventDefault(); opener = ev; open(ev.key === 'ArrowUp'); } });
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
      try { if (window.ResizeObserver) new ResizeObserver(() => { if (!fitFrame) fitFrame = requestAnimationFrame(() => { fitFrame = 0; fit(); }); }).observe(nav); } catch (e) { /* the chips still work, all on view */ }
      try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fit()); } catch (e) { /* ignore */ }
    }
    return nav;
  };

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

  // table({ id, columns: [{ key, label, labelHtml, num, format, html, value, cellId }], rows, sortable, caption, empty, dense })
  // rows are arrays (in column order) or objects (by key). Returns the scrolling wrapper; wrapper.setRows(rows).
  ui.table = function (o) {
    const id = o.id || uid('tbl'), cols = (o.columns || []).map(c => (typeof c === 'string' ? { label: c } : c));
    const t = h('table', { class: 'tbl ui-table' + (o.dense ? ' dense' : ''), id: id });
    if (o.caption) t.appendChild(h('caption', { class: o.showCaption ? 'ui-caption' : 'sr', text: o.caption }));
    const head = h('tr'), tb = h('tbody'), ths = [];
    let rows = [], sortBy = o.sortBy === undefined ? null : o.sortBy, dir = o.sortDir || 1;
    cols.forEach((c, i) => {
      const th = h('th', { scope: 'col', class: (c.num ? 'n' : '') + (c.wide ? ' w' : '') || null });
      const lab = c.labelHtml ? h('span', { html: c.labelHtml }) : h('span', { text: c.label === undefined ? '' : String(c.label) });
      if (o.sortable && c.sort !== false) {
        const b = h('button', { type: 'button', class: 'ui-sort', id: id + '-sort-' + (c.key || i) }, lab, ui.icon('chevron-down', { size: 14, class: 'ui-sort-ind' }));
        b.addEventListener('click', () => { if (sortBy === i) dir = -dir; else { sortBy = i; dir = 1; } render(); });
        th.appendChild(b);
      } else th.appendChild(lab);
      ths.push(th); head.appendChild(th);
    });
    t.appendChild(h('thead', null, head)); t.appendChild(tb);
    const cell = (r, c, i) => (Array.isArray(r) ? r[i] : r ? r[c.key] : undefined);
    const sortVal = (r, c, i) => {
      if (c.value) return c.value(r);
      const v = cell(r, c, i);
      if (typeof v === 'number') return v;
      const s = v && v.nodeType ? v.textContent : String(v === undefined || v === null ? '' : v), n = num(s.replace(/[^0-9eE+\-.,−]/g, ''));
      return c.num && isFinite(n) ? n : s.toLowerCase();
    };
    function render() {
      BL.clear(tb);
      const list = rows.slice();
      if (sortBy !== null && cols[sortBy]) { const c = cols[sortBy]; list.sort((a, b) => { const x = sortVal(a, c, sortBy), y = sortVal(b, c, sortBy); return (x < y ? -1 : x > y ? 1 : 0) * dir; }); }
      ths.forEach((th, i) => { if (o.sortable) th.setAttribute('aria-sort', i === sortBy ? (dir > 0 ? 'ascending' : 'descending') : 'none'); });
      if (!list.length && o.empty) tb.appendChild(h('tr', null, h('td', { colspan: String(cols.length), class: 'ui-empty', text: o.empty })));
      list.forEach((r, ri) => {
        const tr = h('tr', { 'data-row': r && r.rowId !== undefined ? String(r.rowId) : null });
        cols.forEach((c, i) => {
          const v = cell(r, c, i), cls = (c.num ? 'n' : '') + (c.wide ? ' w' : '') + (c.cls ? ' ' + (typeof c.cls === 'function' ? c.cls(r) : c.cls) : '');
          const attrs = { class: cls.trim() || null, id: c.cellId ? c.cellId(r, ri) : null };
          if (v && v.nodeType) tr.appendChild(h('td', attrs, v));
          else if (c.html && typeof v === 'string') tr.appendChild(h('td', Object.assign(attrs, { html: v })));
          else tr.appendChild(h('td', Object.assign(attrs, { text: v === undefined || v === null || (typeof v === 'number' && !isFinite(v)) ? '–' : c.format && typeof v === 'number' ? c.format(v) : String(v) })));
        });
        tb.appendChild(tr);
      });
    }
    const wrap = h('div', { class: 'scroll-x ui-table-wrap', id: id + '-wrap' }, t);
    wrap.table = t; wrap.setRows = r => { rows = Array.isArray(r) ? r : []; render(); return wrap; }; wrap.rows = () => rows.slice();
    wrap.setRows(o.rows);
    return wrap;
  };

  // ================================================================ explaining
  // help(text, { id, label }): an "i" button that opens a short explanation (a toggletip; Escape or a click outside closes it)
  ui.help = function (text, o) {
    o = o || {};
    const id = o.id || uid('help'), pid = id + '-pop', name = textOf(o.label);
    const pop = h('span', { class: 'ui-pop', id: pid, role: 'status', hidden: true });
    const btn = h('button', { type: 'button', class: 'ui-help', id: id, 'aria-label': name ? 'About ' + name : 'More information', 'aria-expanded': 'false', 'aria-controls': pid }, ui.icon('info', { size: 16 }));
    const wrap = h('span', { class: 'ui-helpwrap' }, btn, pop);
    let isOpen = false;
    const outside = ev => { if (!wrap.contains(ev.target)) set(false); };
    const esc = ev => { if (ev.key === 'Escape') { set(false); btn.focus(); } };
    function set(on) {
      if (on === isOpen) return;
      isOpen = on; btn.setAttribute('aria-expanded', String(on)); pop.hidden = !on; BL.clear(pop);
      if (on) {
        pop.appendChild(typeof text === 'string' ? document.createTextNode(text) : text && text.cloneNode ? text.cloneNode(true) : document.createTextNode(String(text)));
        let right = false; try { const r = wrap.getBoundingClientRect(); right = r.left + 300 > (window.innerWidth || 1280) - 16; } catch (e) { right = false; }
        pop.classList.toggle('right', right);
        document.addEventListener('pointerdown', outside); document.addEventListener('keydown', esc);
      } else { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', esc); }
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

  // tabs({ id, items: [[value, label], ...] or [{ value, label, icon }], value, label, sub, onChange }): a tablist with roving focus.
  // Tabs are id-value. el.panel is a tabpanel element (put the tab's content in it, or ignore it). Page tabs are underline
  // tabs; sub: true draws the second level as a small segmented control (never more than two levels in a page).
  ui.tabs = function (o) {
    const id = o.id || uid('tabs');
    const list = h('div', { class: 'tabs ui-tabs' + (o.sub ? ' sub' : ''), role: 'tablist', id: id, 'aria-label': o.label || null });
    const panel = h('div', { class: 'ui-tabpanel', role: 'tabpanel', id: id + '-panel', tabindex: '0' });
    let val = o.value;
    const btns = [];
    for (const it of o.items || []) {
      const arr = Array.isArray(it), v = arr ? it[0] : it.value, t = arr ? it[1] : it.label;
      const b = h('button', { type: 'button', role: 'tab', id: id + '-' + safeId(v), 'aria-controls': id + '-panel', 'data-v': String(v) }, !arr && it.icon ? ui.icon(it.icon, { size: 16 }) : null, t);
      b.addEventListener('click', () => select(v, true));
      btns.push([v, b]); list.appendChild(b);
    }
    function paint() {
      if (!btns.some(b => String(b[0]) === String(val)) && btns.length) val = btns[0][0];
      for (const [v, b] of btns) { const on = String(v) === String(val); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on) panel.setAttribute('aria-labelledby', b.id); }
    }
    function select(v, fire) { const changed = String(v) !== String(val); val = v; paint(); if (fire && changed) list.emit(v); }
    list.addEventListener('keydown', ev => {
      const i = btns.findIndex(b => b[1] === document.activeElement);
      if (i < 0) return;
      let j = -1;
      if (ev.key === 'ArrowRight') j = (i + 1) % btns.length; else if (ev.key === 'ArrowLeft') j = (i - 1 + btns.length) % btns.length; else if (ev.key === 'Home') j = 0; else if (ev.key === 'End') j = btns.length - 1;
      if (j < 0) return;
      ev.preventDefault(); btns[j][1].focus(); select(btns[j][0], true);
    });
    valued(list, () => val, select);
    list.panel = panel;
    paint();
    if (o.onChange) list.onChange(o.onChange);
    return list;
  };

  // modal({ id, title, body, actions: [{ id, label, kind, onClick (return false to keep it open) }], wide, sheet, class, onClose })
  // returns { el, body, open(), close(), isOpen }. A native dialog: focus is trapped, Escape closes, focus returns.
  // sheet: true makes it a sheet along the bottom of a phone screen (a centred dialog on wider screens).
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
      try { dlg.close(); } catch (e) { dlg.removeAttribute('open'); }
      dlg.remove();
      if (prev && prev.focus && prev.isConnected !== false) { try { prev.focus(); } catch (e) { /* the old focus may be gone */ } }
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
  // workbench({ id, eyebrow, title, purpose, presets: { view, current, items }, actions, railTitle, stageTitle, stage: 'screen' | 'surface',
  //   limits: 'one short paragraph', about: node(s), aboutTitle, railSide: 'left' })
  // returns { root, head, rail, stage, toolbar, tiles, panels, about, chips, hint, ... }: put groups in rail, the picture in stage, ...
  // The head is short: eyebrow, then the title with the set-ups as one menu button beside it, then the purpose on one line
  // ("Show more"). Missions are one quiet button at the right end of the stage toolbar; a slim bar shows only while one is
  // under way. Under the stage is one line: wb.hint(content) on the left, "Results" and "Model limits" links on the right.
  ui.workbench = function (o) {
    o = o || {};
    const id = o.id || uid('wb');
    const wrapChips = !!(o.presets && o.presets.wrap);
    const chips = o.presets ? ui.chips(Object.assign({ id: id + '-presets', menu: true }, o.presets)) : null;
    // the purpose is clamped to one line; "Show more" appears only when the text is longer than that (measured in the browser)
    const purpose = o.purpose ? h('p', { class: 'wb-purpose is-clamped', id: id + '-purpose', text: o.purpose }) : null;
    const moreText = h('span', { text: 'Show more' });
    const more = purpose ? h('button', { type: 'button', class: 'wb-more', id: id + '-purpose-more', 'aria-expanded': 'false', 'aria-controls': id + '-purpose', hidden: true }, moreText, ui.icon('chevron-down', { size: 14 })) : null;
    if (more) {
      more.addEventListener('click', () => { const on = more.getAttribute('aria-expanded') !== 'true'; more.setAttribute('aria-expanded', String(on)); purpose.classList.toggle('is-clamped', !on); moreText.textContent = on ? 'Show less' : 'Show more'; });
      const check = () => { if (more.getAttribute('aria-expanded') !== 'true' && purpose.isConnected) more.hidden = !(purpose.scrollHeight > purpose.clientHeight + 2); };
      let checkFrame = 0;      // on the next frame, so showing the button does not resize what is observed within the same frame
      try { if (window.ResizeObserver) new ResizeObserver(() => { if (!checkFrame) checkFrame = requestAnimationFrame(() => { checkFrame = 0; check(); }); }).observe(purpose); } catch (e) { /* the full text is one click away in the about section anyway */ }
      try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(check); } catch (e) { /* ignore */ }
    }
    const head = h('header', { class: 'wb-head' },
      h('div', { class: 'wb-head-main' }, o.eyebrow ? h('div', { class: 'wb-eyebrow', text: o.eyebrow }) : null,
        h('div', { class: 'wb-title-row' }, h('h1', { class: 'wb-title', id: id + '-title', text: o.title || '' }), wrapChips ? null : chips, o.actions ? h('div', { class: 'wb-head-actions' }, o.actions) : null),
        purpose ? h('div', { class: 'wb-purpose-row' }, purpose, more) : null), wrapChips ? chips : null);
    const railBody = h('div', { class: 'wb-rail-body', id: id + '-rail-body' });
    const tog = h('button', { type: 'button', class: 'wb-rail-toggle', id: id + '-rail-toggle', 'aria-expanded': 'true', 'aria-controls': id + '-rail-body' }, ui.icon('settings'), h('span', { class: 'grow', text: o.railTitle || 'Controls' }), ui.icon('chevron-down', { class: 'wb-rail-chev' }));
    const rail = h('aside', { class: 'wb-rail', id: id + '-rail', 'aria-label': o.railTitle || 'Controls' }, tog, railBody);
    const setRail = open => { tog.setAttribute('aria-expanded', String(open)); rail.classList.toggle('is-collapsed', !open); };
    tog.addEventListener('click', () => setRail(tog.getAttribute('aria-expanded') !== 'true'));
    if (narrow() && o.railStartsOpen !== true) setRail(false);
    // the mission dock: the section's missions. Idle it is hidden (its button is in the toolbar); under way it is a slim bar
    // between the page head and the controls. The section is o.missions (a route name; false for none), else the set-ups'
    // view, else the route being opened.
    let dock = null;
    if (o.missions !== false && BL.missions) {
      const sec = typeof o.missions === 'string' ? o.missions : (o.presets && o.presets.view) || (BL.route ? BL.route().name : '');
      try { dock = sec ? ui.missionDock(sec) : null; } catch (e) { console.error(e); dock = null; }
    }
    const end = h('div', { class: 'wb-toolbar-end', id: id + '-toolbar-end' }, dock && dock.button ? dock.button : null);
    const toolbar = h('div', { class: 'wb-toolbar', role: 'toolbar', id: id + '-toolbar', 'aria-label': (o.stageTitle || 'Picture') + ' tools' }, end);
    const stageBody = h('div', { class: 'wb-stage-body', id: id + '-stage-body' });
    const stage = h('section', { class: 'wb-stage ' + (o.stage === 'surface' ? 'surface' : 'screen'), id: id + '-stage', 'aria-label': o.stageTitle || 'Simulation' }, toolbar, stageBody);
    const tiles = h('div', { class: 'ui-tiles wb-tiles', id: id + '-tiles' });
    const panels = h('div', { class: 'wb-panels', id: id + '-panels' });
    const aboutBody = h('div', { class: 'prose stack' }, o.about || null);
    const about = h('section', { class: 'wb-about', id: id + '-about', 'aria-labelledby': id + '-about-title' },
      h('h3', { class: 'wb-about-title', id: id + '-about-title', text: o.aboutTitle || 'About this model and its limits' }),
      o.limits ? h('p', { class: 'wb-limits', id: id + '-limits', text: o.limits }) : null,
      ui.disclosure(o.aboutMore || 'How it works, and what it leaves out', aboutBody, { id: id + '-about-more', open: !!o.aboutOpen }));
    // the one line under the stage: the hint, and quiet links to the results and the model limits
    const hintSlot = h('div', { class: 'wb-hint-slot' }), links = h('nav', { class: 'wb-links', 'aria-label': 'On this page' });
    const under = h('div', { class: 'wb-under', id: id + '-under', hidden: true }, hintSlot, links);
    const syncUnder = () => { under.hidden = !(hintSlot.firstChild || links.firstChild); };
    let hintEl = null;
    const hint = content => {
      const none = content === undefined || content === null || content === false || content === '';
      if (hintEl) hintEl.set(none ? null : content); else if (!none) { hintEl = ui.hint(content, { id: id + '-hint' }); hintSlot.appendChild(hintEl); }
      if (hintEl) hintEl.hidden = none;
      syncUnder();
      return hintEl;
    };
    const main = h('div', { class: 'wb-main' }, stage, under, tiles, panels);
    const root = h('div', { class: 'wrap wb', id: id }, head, dock, h('div', { class: 'wb-body' + (o.railSide === 'right' ? ' rail-right' : '') }, rail, main), about);
    if (ui.instrumentLayout) ui.instrumentLayout(rail.parentNode, rail, main, root, stage, panels, about, o, { toolbar: toolbar, end: end, links: links, under: under, sync: syncUnder });
    return { root: root, head: head, rail: railBody, railEl: rail, stage: stageBody, stageEl: stage, toolbar: toolbar, tiles: tiles, panels: panels, about: aboutBody, aboutEl: about, chips: chips, setRail: setRail, dock: dock, hint: hint, under: under };
  };

  // reading({ id, eyebrow, title, lead, toc: true }) for lessons: returns { root, body, side, buildContents, contents }.
  // One meta line sits above the title: the eyebrow (a consumer may insert its own first in .rd-head) and, once buildContents()
  // has run, a "Contents" menu button built from the h3 headings of the body (a popover; a sheet on a phone), at every width.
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
    const root = h('div', { class: 'wrap rd', id: id }, h('header', { class: 'rd-head' }, o.eyebrow ? h('div', { class: 'wb-eyebrow', text: o.eyebrow }) : null, cbtn, h('h1', { class: 'rd-title', text: o.title || '' }), o.lead ? h('p', { class: 'rd-lead', text: o.lead }) : null),
      h('div', { class: 'rd-grid' }, body, o.toc === false ? null : side));
    const build = () => {
      heads = Array.from(body.querySelectorAll('h3'));
      heads.forEach((x, i) => { if (!x.id) x.id = id + '-s' + (i + 1); });
      cbtn.hidden = !heads.length;
    };
    return { root: root, body: body, side: side, buildContents: build, contents: cbtn };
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
  // colormap(name) returns f(t) -> [r, g, b] (0..255) for t in 0..1, with f.css(t), f.lut (256 x rgb), f.stops(n), f.kind
  ui.colormap = function (name) {
    if (mapCache[name]) return mapCache[name];
    const M = MAPS[name];
    if (!M) throw new Error('BL.ui.colormap: no map named "' + name + '"; use ' + Object.keys(MAPS).join(', '));
    const lut = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) { const c = M.f(i / 255); lut[3 * i] = c[0]; lut[3 * i + 1] = c[1]; lut[3 * i + 2] = c[2]; }
    const f = t => { const i = Math.round(255 * clamp(isFinite(t) ? t : 0, 0, 1)); return [lut[3 * i], lut[3 * i + 1], lut[3 * i + 2]]; };
    f.exact = t => M.f(clamp(t, 0, 1)); f.lut = lut; f.kind = M.kind; f.id = name;
    f.css = t => { const c = f(t); return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; };
    f.stops = n => { const out = []; for (let i = 0; i < (n || 8); i++) out.push(f.css(i / ((n || 8) - 1))); return out; };
    f.gradient = (dir, n) => 'linear-gradient(' + (dir || 'to right') + ',' + f.stops(n || 12).join(',') + ')';
    return (mapCache[name] = f);
  };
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
    // for the next one on the same page). A picture that takes the pointer or keys (onPointer, onKey, pan) is not announced as an
    // image: it is a group, and when the kit itself answers keys its name ends with them. A still picture stays role=img.
    {
      const live = !!(o.onPointer || o.onKey || o.pan);
      let name = o.label ? String(o.label) : canvas.getAttribute('aria-label');
      if (!name && !canvas.getAttribute('aria-labelledby')) {
        const base = (BL.pageName ? BL.pageName() : 'This page') + ' picture';
        let k = 1; try { for (const c of Array.from(document.querySelectorAll('canvas'))) if (c !== canvas && c.isConnected !== false) { const l = c.getAttribute('aria-label') || ''; if (l === base || (l.indexOf(base + ' ') === 0 && /^\d+$/.test(l.slice(base.length + 1)))) k++; } } catch (e) { k = 1; }
        name = k > 1 ? base + ' ' + k : base;
      }
      if (name && live) {
        const keys = o.pan ? 'Drag or use the arrow keys to move, plus and minus to zoom.' : o.zoom !== false ? 'Plus and minus zoom.' : '';
        if (keys && name.indexOf(keys) < 0) name = name.replace(/[.\s]+$/, '') + '. ' + keys;
      }
      if (name) canvas.setAttribute('aria-label', name);
      const had = canvas.getAttribute('role');
      if (!had || had === 'img') canvas.setAttribute('role', live ? 'group' : 'img');
    }
    if (o.zoom !== false || o.pan) { if (!canvas.hasAttribute('tabindex')) canvas.setAttribute('tabindex', '0'); }
    canvas.style.touchAction = o.pan ? 'none' : o.zoom !== false ? 'pan-x pan-y' : 'auto';
    const padOf = () => { const p = o.pad === undefined ? 12 : o.pad; return typeof p === 'number' ? { l: p, r: p, t: p, b: p } : Object.assign({ l: 0, r: 0, t: 0, b: 0 }, p); };
    function measure() {
      const parent = canvas.parentNode, cw = Math.max(160, Math.round(canvas.clientWidth || (parent && parent.clientWidth) || 640));
      let ch = o.height ? (typeof o.height === 'function' ? o.height(cw) : o.height) : cw * (o.aspect || 0.6);
      ch = Math.round(clamp(ch, o.minH || 160, o.maxH || 720));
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
    };
    S.redraw = function () { if (S.dead || S.raf) return; S.raf = requestAnimationFrame(() => S.drawNow()); };
    // loop(fn(ts, dt)): fn on every frame for motion the stage makes by itself. It tells the shell (so "Pause motion" shows),
    // runs no frame while motion is paused or the tab is hidden (the stage is drawn once more, still), and starts again on
    // resume. Returns stop(); destroy() stops every loop.
    S.loops = new Set();
    S.loop = function (fn) {
      let on = true, id = 0, last = 0;
      const tick = ts => { id = 0; if (!on || S.dead || ui.motionPaused()) return; if (!document.hidden) fn(ts, last ? ts - last : 0); last = ts; id = requestAnimationFrame(tick); };
      const start = () => { if (!id && on && !S.dead && !ui.motionPaused()) { last = 0; id = requestAnimationFrame(tick); } };
      const off = ui.onMotion(() => { if (ui.motionPaused()) { if (id) cancelAnimationFrame(id); id = 0; S.redraw(); } else start(); });
      const stop = () => { on = false; if (id) cancelAnimationFrame(id); id = 0; off(); S.loops.delete(stop); };
      S.loops.add(stop); ui.animates(); start();
      return stop;
    };

    // --- drawing helpers, in CSS pixels
    const fam = mono => (mono ? BL.css('--font-m') : BL.css('--font-b')) || (mono ? 'monospace' : 'sans-serif');
    S.font = (size, weight, mono) => (weight || 500) + ' ' + size + 'px ' + fam(mono);
    S.text = function (str, x, y, t) {
      t = t || {};
      const c = S.ctx, size = Math.max(11, t.size || 12);
      S.fonts.push(size);
      c.save();
      c.font = S.font(size, t.weight, t.mono); c.textAlign = t.align || 'left'; c.textBaseline = t.baseline || 'alphabetic';
      if (t.halo !== false) { c.lineJoin = 'round'; c.lineWidth = t.haloWidth || 3.5; c.strokeStyle = t.haloColor || BL.css('--screen') || '#070b12'; c.strokeText(String(str), x, y); }
      c.fillStyle = t.color || BL.css('--screen-ink') || '#dfe7f3'; c.fillText(String(str), x, y);
      const wdt = c.measureText(String(str)).width;
      c.restore();
      return wdt;
    };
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
      if (label) S.text(label, (a1[0] + a2[0]) / 2 + nx * (t.labelGap || 10), (a1[1] + a2[1]) / 2 + ny * (t.labelGap || 10), { size: t.size || 11, color: t.textColor || BL.css('--screen-ink'), align: 'center', baseline: 'middle', mono: true });
    };
    // scale bar: a nice length in world units (cm), drawn at (x, y) in pixels, at most maxPx long
    S.scaleBar = function (t) {
      t = t || {};
      const maxPx = t.maxPx || 110, per = S.len(1), L = ui.nice(maxPx / per), px = L * per, x = t.x === undefined ? 16 : t.x, y = t.y === undefined ? S.h - 18 : t.y, c = S.ctx, col = t.color || BL.css('--screen-ink');
      c.save(); c.strokeStyle = col; c.lineWidth = 2; c.lineCap = 'butt';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + px, y); c.moveTo(x + 0.5, y - 4); c.lineTo(x + 0.5, y + 4); c.moveTo(x + px - 0.5, y - 4); c.lineTo(x + px - 0.5, y + 4); c.stroke(); c.restore();
      const unit = t.unit || 'cm', lab = unit === 'cm' && L < 1 ? fmt.sig(L * 10, 2) + ' mm' : fmt.sig(L, 3) + ' ' + unit;
      S.text(lab, x + px / 2, y - 7, { size: 11, align: 'center', mono: true, color: col });
      return L;
    };
    // ticks along one edge of a world rectangle: axis({ edge: 'left' | 'bottom' | 'top' | 'right', from, to, step, at (world coordinate of the edge), label, unit })
    S.axis = function (t) {
      const c = S.ctx, col = t.color || BL.css('--screen-dim'), step = t.step || ui.nice((t.to - t.from) / 5), vert = t.edge === 'left' || t.edge === 'right';
      c.save(); c.strokeStyle = col; c.lineWidth = 1;
      for (let v = Math.ceil(t.from / step - 1e-9) * step; v <= t.to + 1e-9; v += step) {
        const p = vert ? S.toScreen(t.at, v) : S.toScreen(v, t.at), sg = t.edge === 'left' || t.edge === 'top' ? -1 : 1;
        c.beginPath(); if (vert) { c.moveTo(p[0], Math.round(p[1]) + 0.5); c.lineTo(p[0] + sg * 5, Math.round(p[1]) + 0.5); } else { c.moveTo(Math.round(p[0]) + 0.5, p[1]); c.lineTo(Math.round(p[0]) + 0.5, p[1] + sg * 5); } c.stroke();
        const txt = fmt.sig(+v.toFixed(10), 4);
        if (vert) S.text(txt, p[0] + sg * 8, p[1], { size: 11, align: sg < 0 ? 'right' : 'left', baseline: 'middle', mono: true, color: col, halo: false });
        else S.text(txt, p[0], p[1] + sg * 9, { size: 11, align: 'center', baseline: sg < 0 ? 'bottom' : 'top', mono: true, color: col, halo: false });
      }
      c.restore();
      if (t.label) { const e = vert ? S.toScreen(t.at, t.to) : S.toScreen(t.to, t.at); S.text(t.label + (t.unit ? ' (' + t.unit + ')' : ''), e[0] + (vert ? 0 : 0), e[1] + (vert ? -12 : 26), { size: 11, align: vert ? 'center' : 'right', color: col, halo: false }); }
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
      for (let i = 0; i <= 16; i++) g.addColorStop(i / 16, map.css(i / 16));
      c.save(); c.fillStyle = g; c.fillRect(x, y, w, hh); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, hh - 1); c.restore();
      for (const v of t.ticks || [lo, (lo + hi) / 2, hi]) {
        const f = (v - lo) / (hi - lo || 1);
        if (vert) S.text(fmt.sig(v, 3), x + w + 6, y + hh - f * hh, { size: 11, baseline: 'middle', mono: true, halo: false, color: BL.css('--screen-dim') });
        else S.text(fmt.sig(v, 3), x + f * w, y + hh + 13, { size: 11, align: 'center', mono: true, halo: false, color: BL.css('--screen-dim') });
      }
      if (t.label) S.text(t.label + (t.unit ? ' (' + t.unit + ')' : ''), x, y - 8, { size: 11, halo: false, color: BL.css('--screen-dim') });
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
    let ro = null, lastW = -1;
    if (window.ResizeObserver) { ro = new ResizeObserver(() => { const w = canvas.clientWidth || 0; if (Math.abs(w - lastW) > 0.5) { lastW = w; S.redraw(); } }); ro.observe(canvas.parentNode || canvas); }
    S.destroy = function () {
      S.dead = true; if (S.raf) cancelAnimationFrame(S.raf); offTheme(); if (ro) ro.disconnect(); for (const stop of Array.from(S.loops)) stop();
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('pointerleave', leave); canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('keydown', key);
    };
    // toolbar buttons for this stage: zoom in, zoom out, fit (ids prefix-zoom-in, prefix-zoom-out, prefix-fit)
    S.tools = function (prefix) {
      return [ui.button({ id: prefix + '-zoom-in', icon: 'zoom-in', kind: 'quiet', size: 'small', ariaLabel: 'Zoom in (Ctrl and the wheel, or +)', onClick: () => S.zoomAt(1.25) }),
        ui.button({ id: prefix + '-zoom-out', icon: 'zoom-out', kind: 'quiet', size: 'small', ariaLabel: 'Zoom out (or -)', onClick: () => S.zoomAt(0.8) }),
        ui.button({ id: prefix + '-fit', icon: 'fit', kind: 'quiet', size: 'small', ariaLabel: 'Fit to the picture (or 0)', onClick: () => S.fit() })];
    };
    measure();
    return S;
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
    const lockBtn = ui.button({ id: id + '-lock', label: 'Lock in', size: 'small', kind: 'primary', onClick: () => { if (state === 'open') lock(); else unlock(); } });
    const out = h('div', { class: 'ui-predict-out', id: id + '-result', role: 'status', 'aria-live': 'polite' });
    const prompt = h('p', { class: 'ui-predict-q', id: id + '-prompt' }, o.prompt && o.prompt.nodeType ? o.prompt : String(o.prompt || 'What do you expect to see?'));
    const el = h('div', { class: 'ui-predict', id: id, 'data-state': 'open', role: 'group', 'aria-labelledby': id + '-kicker' },
      h('div', { class: 'ui-predict-head' }, ui.icon('target', { size: 16 }), h('span', { class: 'ui-predict-kicker', id: id + '-kicker', text: o.label || 'Predict first' })),
      prompt, h('div', { class: 'ui-predict-row' }, h('span', { class: 'ui-numbox wide' }, input, unit ? h('span', { class: 'ui-unit', text: unit }) : null), lockBtn), out);
    let pred = null, state = 'open', counted = false, last = null;
    const setState = s => { state = s; el.setAttribute('data-state', s); };
    const note = (cls, kids) => { BL.clear(out); out.appendChild(h('p', { class: cls || null }, kids)); };
    function lock(v) {
      const x = v !== undefined ? +v : num(input.value);
      if (!isFinite(x)) { note('ui-predict-hint', 'Type a number first, then lock it in.'); try { input.focus(); } catch (e) { /* ignore */ } return false; }
      pred = x; counted = false; input.value = show(x); input.disabled = true; lockBtn.setLabel('Change'); setState('locked');
      note('ui-predict-hint', ['Locked in: ', h('b', { text: withUnit(x) }), '. Now run it and see.']);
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
      if (pred === null && state === 'open') { const typed = num(input.value); if (isFinite(typed)) lock(typed); }
      if (pred === null) {
        note(null, [h('b', { text: 'Measured: ' + withUnit(a) + '. ' }), 'Lock in a prediction before the next run and see how close you get.']);
        return (last = { predicted: null, actual: a, error: null, rel: null, ok: null, level: null });
      }
      const T = tolOf(a), err = pred - a, ae = Math.abs(err), relE = a !== 0 ? ae / Math.abs(a) : (ae === 0 ? 0 : Infinity);
      const level = ae <= T * (1 + 1e-9) ? 'good' : ae <= 2 * T ? 'close' : 'off';
      setState('revealed'); lockBtn.setLabel('Change'); input.disabled = true;
      const verdict = { good: ['check', 'Well judged', 'good'], close: ['info', 'Close', 'accent'], off: ['warning', 'Some way off', 'warn'] }[level];
      BL.clear(out);
      out.appendChild(h('div', { class: 'ui-predict-verdict is-' + level }, ui.badge(verdict[1], verdict[2] === 'accent' ? 'accent' : verdict[2]),
        h('span', { class: 'ui-predict-nums' }, 'You said ', h('b', { text: withUnit(pred) }), '; measured ', h('b', { text: withUnit(a) }),
          ae === 0 ? '.' : ': ' + withUnit(ae) + (err > 0 ? ' high' : ' low') + (isFinite(relE) && a !== 0 ? ' (' + fmt.sig(100 * relE, 2) + ' %)' : '') + '.')));
      out.appendChild(scale(pred, a, T));
      out.appendChild(h('div', { class: 'ui-predict-foot' }, h('span', { class: 'ui-predict-hint', text: 'Counted as close within ± ' + withUnit(T) + '.' }),
        ui.button({ id: id + '-again', label: 'Predict again', kind: 'quiet', size: 'small', icon: 'repeat', onClick: () => api.reset() })));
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
  // every prediction scored anywhere: predict.on(fn) -> unsubscribe; predict.stats() -> { n, good }
  ui.predict.on = fn => { if (typeof fn === 'function') predictSubs.add(fn); return () => predictSubs.delete(fn); };
  ui.predict.stats = () => { const r = BL.store.get('predict', null) || {}; return { n: r.n || 0, good: r.good || 0 }; };

  // missionDock(section): the missions of a section under the page head of its workbench (the workbench adds it; DESIGN.md).
  // One line when nothing is under way: how many missions are left, the stars so far and the next one to start. While a mission
  // runs: its title, its steps as they are ticked and its progress; below, the goal, the checklist, what earns each star and a
  // hint. When the goal is met: the stars, what it teaches and the next mission. On a phone the line is a button that opens the
  // same content as a sheet. It follows BL.missions events and lets go of them when its page has gone.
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
  // missionCard(m, { idPrefix, primary, context, onStart }): one mission as a card (level, stars, title, goal, best result and a
  // button). A mission that runs on its own (auto) links to its page instead of starting.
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
    return h('article', { class: 'ms-card' + (s.done ? ' is-done' : '') + (s.active ? ' is-active' : ''), id: pre + '-card-' + safeId(m.id), 'data-mission': m.id },
      h('div', { class: 'ms-card-top' }, h('span', { class: 'ms-level', text: (o.context ? o.context + ' · ' : '') + LEVEL[m.level] }), ui.stars(s.stars, { size: 14 })),
      h('h4', { class: 'ms-card-t', text: m.title }), m.goal ? h('p', { class: 'ms-card-g', text: m.goal }) : null, prog, stepsLine,
      s.best && (s.best.value !== null || s.best.note) ? h('p', { class: 'ms-card-best', text: 'Best: ' + missionResult(s.best) }) : null,
      h('div', { class: 'ms-card-foot' }, btn));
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
  // missionDock(section): the section's missions. Idle, the dock element exists but is hidden, and dock.button (a quiet
  // "Missions 0/4" button, which the workbench puts at the right end of the stage toolbar) opens the mission cards in a sheet.
  // While a mission is active or just done, the dock is a slim one-line bar (Details opens the checklist or the reasons
  // below it). Ids: -start, -toggle, -body, -steps, -step-i, -complete, -stars, -next, -replay, -stop, -open, -btn.
  ui.missionDock = function (section, o) {
    o = o || {};
    const M = BL.missions;
    if (!M || !section || !M.list(section).length) return null;
    const id = o.id || section + '-missions', seq = BL.navSeq;
    const inner = h('div', { class: 'ms-inner' }), live = h('div', { class: 'sr', 'aria-live': 'polite', id: id + '-live' });
    const dock = h('section', { class: 'ms-dock', id: id, 'data-section': section, 'aria-labelledby': id + '-title', hidden: true }, inner, live);
    const btn = ui.button({ id: id + '-btn', label: 'Missions', icon: 'flag', kind: 'quiet', size: 'small', class: 'ms-tool' });
    btn.setAttribute('aria-haspopup', 'dialog');
    let open = null, raf = 0, sheet = null, cheer = null, off = null, twin = false;
    const secTitle = sectionTitle;
    const say = t => { live.textContent = t; };
    const current = () => { const a = M.active(), m = a ? M.get(a) : null; return m && m.section === section ? m : null; };
    const go = m => { M.start(m.id); };
    const starsWhy = (m, got) => h('ul', { class: 'ms-crit' }, m.stars.map((t, i) => h('li', { class: got > i ? 'on' : null },
      h('span', { class: 'ms-crit-tick', 'aria-hidden': 'true' }, got > i ? ui.icon('check', { size: 13, stroke: 2.6 }) : null), ui.stars(i + 1, { max: i + 1, size: 13 }), h('span', { text: t }))));
    // in the page the bar already has the Start button, so no card repeats it as a primary; in a sheet the first open one leads
    function cards(list, inSheet) {
      const firstOpen = inSheet ? list.find(m => !M.state(m.id).done) : null;
      return h('div', { class: 'ms-list', id: id + '-list' }, list.map(m => ui.missionCard(m, { idPrefix: id, primary: m === firstOpen })));
    }
    // pid: the id prefix; the sheet uses its own, so the bar and the sheet never hold the same ids twice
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
    function doneActions(m, st, pid) {
      const r = st.result, nx = M.next(m.id);
      return [nx ? ui.button({ id: pid + '-next', label: 'Next mission: ' + nx.title + (nx.section !== section ? ' (' + secTitle(nx.section) + ')' : ''), kind: 'primary', size: 'small', icon: 'arrow-right', onClick: () => go(nx) }) : null,
        r.stars < 3 && m.stars.length > r.stars ? ui.button({ id: pid + '-replay', label: 'Try for ' + (r.stars + 1) + ' stars', size: 'small', icon: 'repeat', onClick: () => go(m) }) : null,
        ui.button({ id: pid + '-close', label: nx ? 'Not now' : 'Close', kind: 'quiet', size: 'small', onClick: () => { M.stop(); } })];
    }
    // under the bar: why the stars were given, and why it matters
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
    function render() {
      raf = 0;
      if (!dock.isConnected && BL.navSeq !== seq && dock._seen) { if (off) off(); return; }
      if (dock.isConnected) dock._seen = true;
      const ae = document.activeElement, keepId = ae && ae !== document.body && dock.contains(ae) ? ae.id : null;   // focus inside the dock survives the re-render
      const list = M.list(section);
      if (!list.length) { BL.clear(inner); dock.hidden = true; btn.hidden = true; return; }
      btn.hidden = twin;
      const cur = current(), st = cur ? M.state(cur.id) : null, sum = M.summary(list), runDone = !!(st && st.result);
      // a page that drops its stage (and with it the toolbar holding the button) keeps the idle line, so missions stay reachable
      const orphan = dock.isConnected && !btn.isConnected;
      dock.hidden = (!cur && !orphan) || twin;
      btn.setLabel('Missions ' + sum.done + '/' + sum.total);
      btn.title = sum.done + ' of ' + sum.total + ' missions done in this section';
      const nextOpen = cur ? null : list.find(m => !M.state(m.id).done);
      if (open === null) open = false;
      BL.clear(inner);
      dock.className = 'ms-dock' + (cur ? (runDone ? ' is-done' : ' is-active') : '') + (open ? ' is-open' : '');
      const kicker = cur ? (runDone ? 'Mission complete · ' + doneKicker(st.result, st) : 'Mission · ' + LEVEL[cur.level]) : 'Missions · ' + sum.done + ' of ' + sum.total + ' done';
      const title = cur ? cur.title : nextOpen ? nextOpen.title : 'All ' + sum.total + ' done here';
      const status = h('div', { class: 'ms-status' });
      if (cur && !runDone) {
        if (cur.steps.length) {
          status.appendChild(h('span', { class: 'ms-dots', 'aria-hidden': 'true' }, cur.steps.map((s, i) => h('i', { class: st.steps[i] ? 'on' : null }))));
          status.appendChild(h('span', { class: 'ms-count', text: st.steps.filter(Boolean).length + ' of ' + cur.steps.length + ' steps' }));
        } else status.appendChild(h('span', { class: 'ms-count', text: st.note || (st.progress > 0 ? Math.round(100 * st.progress) + '%' : 'Under way') }));
        const pb = h('span', { class: 'ms-prog', role: 'progressbar', 'aria-label': 'Mission progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(100 * st.progress)) }, h('i'));
        pb.firstChild.style.width = Math.round(100 * st.progress) + '%';
        status.appendChild(pb);
      } else if (cur) status.appendChild(ui.stars(st.result.stars, { size: 18, id: id + '-stars' }));
      else status.appendChild(h('span', { class: 'ms-total', title: 'Stars won in this section' }, ui.stars(sum.total ? Math.round(3 * sum.stars / sum.max) : 0, { size: 14 }), h('span', { text: sum.stars + ' of ' + sum.max })));
      const tog = ui.button({ id: id + '-toggle', label: open ? 'Hide' : cur ? (runDone ? 'Why' : 'Details') : 'All missions (' + list.length + ')', kind: 'quiet', size: 'small', icon: open ? 'chevron-up' : 'chevron-down', onClick: () => { open = !open; render(); } });
      tog.setAttribute('aria-expanded', String(!!open)); tog.setAttribute('aria-controls', id + '-body');
      const acts = h('div', { class: 'ms-acts' });
      if (nextOpen) acts.appendChild(ui.button({ id: id + '-start', label: 'Start', kind: 'primary', size: 'small', icon: 'play', onClick: () => go(nextOpen) }));
      if (cur && !runDone) acts.appendChild(stopButton(id));
      if (cur && runDone) for (const b of doneActions(cur, st, id)) if (b) acts.appendChild(b);
      acts.appendChild(tog);
      const icon = h('span', { class: 'ms-ic', 'aria-hidden': 'true' }, ui.icon(runDone ? 'star-fill' : cur ? 'target' : 'flag', { size: 18 }));
      const text = h('div', { class: 'ms-text' }, h('span', { class: 'ms-kicker', text: kicker }), h('h3', { class: 'ms-title', id: id + '-title', text: title }), cur && runDone ? h('span', { class: 'ms-result', id: id + '-result', text: missionResult(st.result) }) : null);
      inner.appendChild(h('div', { class: 'ms-bar', id: cur && runDone ? id + '-complete' : null }, icon, text, status, acts));
      // phones: the same line as one button that opens a sheet
      const ph = h('button', { type: 'button', class: 'ms-phone', id: id + '-open', 'aria-haspopup': 'dialog' }, icon.cloneNode(true),
        h('span', { class: 'ms-text' }, h('span', { class: 'ms-kicker', text: kicker }), h('span', { class: 'ms-title', text: title })),
        cur && !runDone ? h('span', { class: 'ms-count', text: cur.steps.length ? st.steps.filter(Boolean).length + '/' + cur.steps.length : Math.round(100 * st.progress) + '%' }) : cur ? ui.stars(st.result.stars, { size: 14 }) : h('span', { class: 'ms-count', text: sum.stars + '/' + sum.max }),
        ui.icon('chevron-up', { size: 16, class: 'ms-phone-chev' }));
      ph.addEventListener('click', openSheet);
      inner.appendChild(ph);
      const body = h('div', { class: 'ms-body', id: id + '-body', hidden: !open });
      const inSheet = !!(sheet && sheet.isOpen && sheetBody);
      if (!inSheet) body.appendChild(content(list, cur, st));
      inner.appendChild(body);
      if (inSheet) {
        BL.clear(sheetBody); sheetBody.appendChild(content(list, cur, st, true));
        const tt = document.getElementById(id + '-sheet-title'); if (tt) tt.textContent = cur ? (runDone ? 'Mission complete' : cur.title) : 'Missions: ' + secTitle(section);
      }
      if (keepId !== null && ae && !ae.isConnected) { const again = keepId ? document.getElementById(keepId) : null; const to = again && again.offsetParent !== null ? again : btn.isConnected && !btn.hidden ? btn : null; if (to && to.focus) to.focus(); }
      if (cheer) {
        const c = cheer; cheer = null;
        if (c.kind === 'big') {
          const card = document.getElementById(id + '-complete'), stars = document.getElementById(id + '-stars');
          if (stars && !reduced()) stars.classList.add('pop');
          ui.celebrate(card && card.offsetParent !== null ? card : dock, 'big', { origin: stars && stars.offsetParent !== null ? stars : dock });
        }
        else { const li = document.getElementById(id + '-step-' + c.index); ui.celebrate(li && li.offsetParent !== null ? li : status, 'small'); }
      }
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(render); };
    off = M.on(ev => {
      if (!dock.isConnected) { if (BL.navSeq !== seq) off(); return; }
      const mine = !!(ev.mission && ev.mission.section === section);
      if (!mine && ev.type !== 'start' && ev.type !== 'stop' && ev.type !== 'reset') return;
      if (ev.type === 'complete' && mine) { cheer = { kind: 'big' }; say('Mission complete: ' + ev.mission.title + '. ' + ev.stars + ' of 3 stars.'); }
      if (ev.type === 'step' && mine) { if (!cheer) cheer = { kind: 'step', index: ev.index }; say('Step done: ' + (ev.mission.steps[ev.index] || '')); }
      schedule();
    });
    // one dock per section on a page: a second workbench of the same section (a page built of tabs) shows none
    requestAnimationFrame(() => { if (!dock.isConnected) return; if (!btn.isConnected) render(); const all = Array.from(document.querySelectorAll('.ms-dock[data-section="' + section + '"]')).filter(x => x.isConnected); if (all.length > 1 && all[0] !== dock) { twin = true; dock.hidden = true; btn.hidden = true; if (off) off(); } });
    dock.render = render; dock.openSheet = openSheet; dock.button = btn;
    render();
    return dock;
  };

  // ================================================================ the command palette (Ctrl+K or Cmd+K, the "/" key, or the search button)
  // The one search. With src/mods/search.js loaded, its results fill the list, kept in kind order: sections, set-ups, tutorials,
  // lessons, lesson text, question stems. A page that loads no search file lists titles only (paletteItems and paletteFilter).
  const KIND_ORDER = { Section: 0, 'Set-up': 1, Tutorial: 2, Lesson: 3, Module: 3, 'Lesson text': 4, Question: 5 };
  ui.paletteItems = function () {
    const out = [], gname = {}, secs = BL.sections ? BL.sections(null, true) : [];
    for (const g of BL.GROUPS || []) gname[g[0]] = g[1];
    for (const s of secs) if (BL.views[s.id]) out.push({ kind: 'Section', title: s.title, sub: gname[s.group] || '', route: s.id });
    for (const v of Object.keys(BL.PRESETS || {})) {
      if (!BL.views[v]) continue;
      const sec = secs.find(s => s.id === v);
      for (const p of BL.PRESETS[v]) out.push({ kind: 'Set-up', title: p.title, sub: sec ? sec.title : v, route: v + '-' + p.id });
    }
    if (BL.views.tutorial) for (const t of BL.TUTORIALS || []) out.push({ kind: 'Tutorial', title: t.title, sub: t.minutes ? t.minutes + ' min' : '', route: 'tutorial-' + t.id });
    const area = {}; for (const a of BL.AREAS || []) area[a[0]] = a[1];
    if (BL.views.module) for (const m of BL.MODULES || []) out.push({ kind: 'Lesson', title: m.title, sub: area[m.area] || '', route: 'module-' + m.id });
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
  // The palette's styles are in page.html (the section "the command palette").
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
        return { rows: rows, corrected: r.corrected || [] };
      } catch (e) { /* the title-only list below still works */ }
    }
    return { rows: ui.paletteFilter(PAL.items, qt, 60), corrected: [] };
  }
  function palRecents() {
    const list = BL.store.get(RECENT_KEY, []), out = [], seen = new Set();
    for (const r of Array.isArray(list) ? list : []) if (r && typeof r.r === 'string' && !seen.has(r.r)) { seen.add(r.r); out.push({ kind: r.k || 'Section', title: r.t || r.r, sub: r.s || '', route: r.r }); }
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
  }
  function palGo(i) {
    const it = PAL.shown[i]; if (!it) return;
    const old = BL.store.get(RECENT_KEY, []);
    BL.store.set(RECENT_KEY, [{ r: it.route, k: it.kind, t: it.title.length > 90 ? it.title.slice(0, 90) + '…' : it.title, s: it.sub || '' }].concat((Array.isArray(old) ? old : []).filter(x => x && x.r !== it.route)).slice(0, 8));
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
    state: PAL,
  };

  // ================================================================ start-up wiring: palette keys, top-bar buttons, theme, navigation polish
  const THEMES = [['auto', 'contrast', 'Theme follows the system'], ['light', 'sun', 'Light theme'], ['dark', 'moon', 'Dark theme']];
  function applyTheme(t) {
    const root = document.documentElement;
    if (t === 'light' || t === 'dark') root.setAttribute('data-theme', t); else root.removeAttribute('data-theme');
  }
  function themeButton() {
    const b = h('button', { type: 'button', class: 'top-btn', id: 'top-theme' });
    const paint = () => { const t = BL.store.get('theme', 'auto'), d = THEMES.find(x => x[0] === t) || THEMES[0]; BL.clear(b); b.appendChild(ui.icon(d[1])); b.setAttribute('aria-label', d[2] + '. Change theme'); b.title = d[2]; };
    b.addEventListener('click', () => { const t = BL.store.get('theme', 'auto'), i = THEMES.findIndex(x => x[0] === t), n = THEMES[(i + 1) % THEMES.length][0]; BL.store.set('theme', n); applyTheme(n); paint(); });
    paint();
    return b;
  }
  // Tabs that scroll sideways fade at the edge where more tabs are hidden (data-more = 'l', 'r' or 'lr').
  function edges(el) {
    const sl = el.scrollLeft || 0, max = (el.scrollWidth || 0) - (el.clientWidth || 0), v = (sl > 2 ? 'l' : '') + (sl < max - 2 ? 'r' : '');
    if ((el.getAttribute('data-more') || '') !== v) { if (v) el.setAttribute('data-more', v); else el.removeAttribute('data-more'); }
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
    let open = false, animT = 0;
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
      if (on) { revealCurrent(); const cur = side.querySelector('.side-link[aria-current="page"]'), f = cur && !cur.closest('[hidden]') ? cur : focusables()[0]; try { (f || side).focus(); } catch (e) { /* ignore */ } }
      else if (focusBack && btn) { try { btn.focus(); } catch (e) { /* ignore */ } }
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
    return { open: () => set(true), close: () => set(false, true), isOpen: () => open };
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
    const topIn = document.querySelector('.top-in'), meta = BL.$('top-meta');
    let tools = BL.$('top-tools');
    if (!tools && topIn) { tools = h('div', { class: 'top-tools', id: 'top-tools' }); if (meta && meta.parentNode === topIn) topIn.insertBefore(tools, meta); else topIn.appendChild(tools); }
    if (tools && !BL.$('top-search')) tools.appendChild(h('button', { type: 'button', class: 'top-search', id: 'top-search', 'aria-label': 'Search (Ctrl+K): find a section, set-up, tutorial, lesson or question','aria-keyshortcuts': 'Control+K Meta+K' }, ui.icon('search'), h('span', { class: 'top-search-text', text: 'Search' }), h('kbd', { class: 'top-kbd', text: /Mac|iPhone|iPad/.test(String(navigator.platform || navigator.userAgent || '')) ? '⌘ K' : 'Ctrl K' })));
    const sb = BL.$('top-search'); if (sb && !sb.dataset.wired) { sb.dataset.wired = '1'; sb.addEventListener('click', () => ui.palette.open()); }
    if (tools && !BL.$('top-motion')) {
      const mb = h('button', { type: 'button', class: 'top-btn', id: 'top-motion', hidden: true, 'aria-pressed': 'false', 'aria-label': 'Pause motion', title: 'Pause the motion on this page' }, ui.icon('pause'));
      mb.addEventListener('click', () => ui.setMotionPaused(!BL.store.get('motionPaused', false)));
      tools.appendChild(mb);
    }
    if (tools && !BL.$('top-theme')) tools.appendChild(themeButton());
    paintMotion();
    const menuBtn = BL.$('top-menu'), closeBtn = BL.$('side-close');
    if (menuBtn && !menuBtn.firstChild) menuBtn.appendChild(ui.icon('menu', { size: 20 }));
    if (closeBtn && !closeBtn.firstChild) closeBtn.appendChild(ui.icon('close', { size: 20 }));
    ui.drawer = drawer();
    document.addEventListener('keydown', ev => {
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && String(ev.key).toLowerCase() === 'k') { ev.preventDefault(); if (ui.palette.isOpen()) ui.palette.close(); else ui.palette.open(); }
    });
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
  ui.missionToast = function (ev) {
    const box = BL.$('toasts'); if (!box || !ev || !ev.mission) return null;
    const t = h('div', { class: 'toast ms-toast' }, ui.stars(ev.stars, { size: 15 }), h('span', null, h('b', { text: ev.first === false ? 'Mission improved. ' : 'Mission complete. ' }), ev.mission.title),
      BL.views.missions ? h('a', { href: '#missions', text: 'Missions' }) : null);
    box.appendChild(t); setTimeout(() => t.remove(), 5200);
    ui.announce((ev.first === false ? 'Mission improved. ' : 'Mission complete. ') + ev.mission.title);
    return t;
  };
  // the palette and the top-bar buttons are put in place when the program starts (app.js calls BL.start)
  const start0 = BL.start;
  BL.start = function () { try { ui.install(); } catch (e) { console.error(e); } return start0.apply(this, arguments); };
})();
