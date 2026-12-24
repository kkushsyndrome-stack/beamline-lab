/* Beamline Lab: Display and access.
   aside#display ("Display and access") is the one sheet where a trainee sets the theme, text size, spacing, control size,
   contrast, motion, pause, words beside icons, chart marks, colour map, sidebar and single-key shortcuts. It is not modal:
   from 768 px it is a column beside the page (360 px; 400 px from 1280) and the page narrows beside it (10-shell's grid gains
   a column, 90-display.css), below 768 px a bottom sheet of 60 % of the window ("Smaller": 40 %) and the page is padded by its
   height (--sheet-h). Every change is written to html (data-*) and to the store at once, so the open page changes as it is
   chosen; page.html's pre-paint script puts the stored values on html before the first paint of the next load.
   Opened by #top-display, the palette ("Display and access"), the sidebar foot (#side-display, also in the drawer) or
   BL.ui.display(opener). Focus goes to its heading; Escape or Close shuts it and gives the focus back to the opener.
   Also here: the navigation keys through the one registry (ui.keys): "g h", "g l", "g c" (Home, All labs,
   Continue) and the backslash (the sidebar). "/" (search) and "?" (the keys sheet) are registered by app.js.
   Names: BL.ui.display(opener) opens or closes it; BL.ui.display.open(opener), .close({ focus }), .isOpen(), .reset(), .get(key),
   .set(key, value), .refresh() (puts the stored settings on the page, for a store replaced by an import or an erase), .settings (the
   twelve, in order). Store keys: theme, text, space, size, contrast, motion, motionPaused,
   labels, marks, map, side, keys1. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, ui = BL.ui;
  if (!BL || !ui || !BL.store) return;
  // search.js keeps a "/" listener of its own on the document unless this flag is set: "/" is a registered key here, so it
  // goes quiet with single-key shortcuts off
  BL.__searchKey = true;

  const root = document.documentElement;
  const coarse = () => { try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(pointer: fine)').matches); } catch (e) { return false; } };
  const NB = '\u00a0';
  // The twelve settings, in the order of the sheet. kind 'radio' is a radio group (one Tab stop, arrow keys),
  // 'switch' a button with role switch. attr: the attribute on html (null: written by its own code). read() keeps only the
  // values of the setting, so anything else stored under the key (the Motion and margins section keeps an object of its own
  // under 'motion' in a store saved by 3.0.2) reads as the default and is never written over by reading.
  const S = [
    { key: 'theme', id: 'disp-theme', label: 'Theme', hint: 'The stage stays dark in both.', kind: 'radio', def: 'auto',
      choices: [['auto', 'System'], ['light', 'Light'], ['dark', 'Dark']] },
    { key: 'text', id: 'disp-text', label: 'Text size', hint: 'Every word, chart label and picture label.', kind: 'radio', def: '100', attr: 'data-text',
      choices: [['100', '100' + NB + '%'], ['110', '110' + NB + '%'], ['125', '125' + NB + '%'], ['150', '150' + NB + '%']] },
    { key: 'space', id: 'disp-space', label: 'Spacing', hint: 'Lines, letters, words and paragraphs.', kind: 'radio', def: 'standard', attr: 'data-space',
      choices: [['standard', 'Standard'], ['roomy', 'Roomy']] },
    { key: 'size', id: 'disp-size', label: 'Control size', hint: 'Compact needs a mouse or a trackpad.', kind: 'radio', def: 'standard', attr: 'data-size',
      choices: [['standard', 'Standard'], ['large', 'Large'], ['compact', 'Compact']] },
    { key: 'contrast', id: 'disp-contrast', label: 'Contrast', hint: 'Stronger edges and text. It also follows the system.', kind: 'radio', def: 'standard', attr: 'data-contrast',
      choices: [['standard', 'Standard'], ['more', 'More']] },
    { key: 'motion', id: 'side-motion', label: 'Motion', hint: 'Reduce shows each result at once, with no travel.', kind: 'radio', def: 'system', attr: 'data-motion',
      choices: [['system', 'Follow the system'], ['reduce', 'Reduce']] },
    { key: 'motionPaused', id: 'disp-pause', label: 'Pause motion', hint: 'Stops every moving picture until you start it again.', kind: 'switch', def: false },
    { key: 'labels', id: 'disp-labels', label: 'Words beside icons', hint: 'Names the buttons that show only an icon.', kind: 'switch', def: 'off', attr: 'data-labels', on: 'on', off: 'off' },
    { key: 'marks', id: 'disp-marks', label: 'Chart marks', hint: 'Markers and dashes on every series, not colour alone.', kind: 'radio', def: 'auto', attr: 'data-marks',
      choices: [['auto', 'Automatic'], ['always', 'Always']] },
    { key: 'map', id: 'disp-map', label: 'Colour map', hint: 'For dose and image maps. The data do not change.', kind: 'radio', def: 'standard', attr: 'data-map',
      choices: [['standard', 'Standard'], ['even', 'Even steps'], ['grey', 'Grey']] },
    { key: 'side', id: 'disp-side', label: 'Sidebar', hint: 'From 1280 px wide. Automatic folds it to a rail in a lab and on All labs.', kind: 'radio', def: 'auto', attr: 'data-side',
      choices: [['auto', 'Automatic'], ['open', 'Open'], ['rail', 'Rail']] },
    { key: 'keys1', id: 'disp-keys', label: 'Single-key shortcuts', hint: null, kind: 'switch', def: true, attr: 'data-keys1' },
  ];
  const byKey = k => S.find(s => s.key === k);
  // the colour map row shows only once the kit's colour map offers choices (ui.colormap): a feature test, so this
  // file needs no change when it arrives. Its own choices are used when it names them.
  function mapChoices() {
    const cm = ui.colormap; if (!cm) return null;
    let c = null; try { c = typeof cm.choices === 'function' ? cm.choices() : cm.choices; } catch (e) { c = null; }
    if (!Array.isArray(c) || c.length < 2) return null;
    const names = { standard: 'Standard', even: 'Even steps', grey: 'Grey' };
    return c.map(x => Array.isArray(x) ? [String(x[0]), String(x[1] || names[x[0]] || x[0])] : x && typeof x === 'object' ? [String(x.value), String(x.label || names[x.value] || x.value)] : [String(x), names[x] || String(x)]);
  }

  function read(s) {
    const v = BL.store.get(s.key, undefined);
    if (s.kind === 'switch') {
      if (s.key === 'motionPaused') return v === true;
      if (s.key === 'keys1') return v !== false;
      return v === s.on ? s.on : s.off;
    }
    const ch = s.key === 'map' ? (mapChoices() || s.choices) : s.choices;
    return ch.some(c => c[0] === String(v)) ? String(v) : s.def;
  }
  // what the attribute on html says for a value (null: no attribute)
  function attrOf(s, v) {
    if (s.key === 'theme') return v === 'light' || v === 'dark' ? v : null;
    if (s.key === 'keys1') return v ? 'on' : 'off';
    if (s.key === 'motionPaused') return v ? 'true' : 'false';
    return String(v);
  }
  function paintAttr(s, v) {
    const name = s.key === 'theme' ? 'data-theme' : s.key === 'motionPaused' ? 'data-motion-paused' : s.attr;
    if (!name) return;
    const a = attrOf(s, v);
    if (a === null) { if (root.hasAttribute(name)) root.removeAttribute(name); } else if (root.getAttribute(name) !== a) root.setAttribute(name, a);
  }
  // the theme button of the top bar (ui.js themeButton) repaints itself only when pressed: its face follows the sheet here
  const THEMES = { auto: ['contrast', 'Theme follows the system'], light: ['sun', 'Light theme'], dark: ['moon', 'Dark theme'] };
  function paintTopTheme() {
    const b = BL.$('top-theme'); if (!b) return;
    const d = THEMES[read(byKey('theme'))] || THEMES.auto, label = d[1] + '. Change theme';
    if (b.getAttribute('aria-label') === label) return;
    BL.clear(b); b.appendChild(ui.icon(d[0])); b.setAttribute('aria-label', label); b.title = d[1];
  }
  // the sidebar toggle (ui.js) is pressed while the rail shows; it repaints on a page or size change, and here on a choice
  function paintToggle() {
    const t = BL.$('side-toggle'); if (!t) return;
    const w = window.innerWidth || 1280, s = read(byKey('side'));
    const rail = w < 1024 ? false : w < 1280 ? true : s === 'rail' || (s === 'auto' && /^(simulator|launcher)$/.test(root.getAttribute('data-page') || ''));
    t.setAttribute('aria-pressed', String(rail));
  }
  // set one setting: the store and html at once (and the code that owns it, where there is one)
  function set(key, v, o) {
    const s = byKey(key); if (!s) return;
    if (s.kind === 'switch') v = s.key === 'motionPaused' || s.key === 'keys1' ? !!v : (v === true || v === s.on ? s.on : s.off);
    else v = String(v);
    if (s.key === 'motionPaused') { if (read(s) !== v || o && o.force) ui.setMotionPaused(v); else paintAttr(s, v); }
    else if (s.key === 'keys1') { if (ui.keys && ui.keys.single) ui.keys.single(v); else BL.store.set('keys1', v); paintAttr(s, v); }
    else { BL.store.set(s.key, v); paintAttr(s, v); }
    if (s.key === 'theme') paintTopTheme();
    if (s.key === 'side') { if (BL.sideNow) BL.sideNow(); paintToggle(); }
    if (!(o && o.quiet)) { paint(); keepChosen(); }
  }
  // A larger text or button size moves the sheet's rows under the control just used. Its focus does not move, so the scroll
  // padding alone does not bring it back: on the next frame, with the new padding, it is scrolled clear of the head and the foot,
  // and again when the sheet itself changes height just after (the phone bar under it grows with the text, one frame later).
  let keepUntil = 0;
  function keepChosen() {
    if (!D.open || !window.requestAnimationFrame) return;
    keepUntil = Date.now() + 500; requestAnimationFrame(seeChosen);
  }
  function seeChosen() {
    const a = document.activeElement;
    if (!D.open || !D.el || !a || a === D.el || !D.el.contains(a) || !a.scrollIntoView) return;
    padScroll(); a.scrollIntoView({ block: 'nearest' });
  }
  // the page's attributes from the store, as the pre-paint script set them (and as they stay after any other code wrote one)
  function applyAll() { for (const s of S) paintAttr(s, read(s)); paintTopTheme(); }

  // ---------------------------------------------------------------- the sheet
  const D = { el: null, ctl: {}, rows: {}, open: false, opener: null, layer: null, ro: null };
  function row(s) {
    const lid = s.id + '-l', hid = s.id + '-hint';
    const hint = h('small', { class: 'dsp-hint', id: hid });
    if (s.hint) hint.textContent = s.hint;
    else {      // the switch of single keys names three of them
      hint.appendChild(document.createTextNode('Keys such as '));
      for (const [k, t] of [['/', ' for search, '], ['?', ' for every key and '], ['r', ' to move between the parts of a lab.']]) { hint.appendChild(h('kbd', { text: k })); hint.appendChild(document.createTextNode(t)); }
    }
    // the row's name alone names its control; the hint describes it (aria-describedby), so it is said once
    const lbl = h('span', { class: 'dsp-lbl' }, h('span', { class: 'dsp-name', id: lid, text: s.label }), hint);
    let ctl;
    if (s.kind === 'radio') {
      const choices = s.key === 'map' ? (mapChoices() || s.choices) : s.choices;
      ctl = ui.seg({ id: s.id, items: choices.map(c => ({ value: c[0], label: c[1], disabled: s.key === 'size' && c[0] === 'compact' && coarse() })), value: read(s), onChange: v => set(s.key, v) });
      ctl.group.classList.add('dsp-seg');
      ctl.group.setAttribute('aria-labelledby', lid); ctl.group.removeAttribute('aria-label');
      ctl.group.setAttribute('aria-describedby', hid);
    } else {
      const state = h('span', { class: 'dsp-state', 'aria-hidden': 'true' });
      const b = h('button', { type: 'button', class: 'dsp-switch', id: s.id, role: 'switch', 'aria-checked': 'false', 'aria-labelledby': lid, 'aria-describedby': hid }, h('span', { class: 'dsp-track', 'aria-hidden': 'true' }), state);
      b.addEventListener('click', () => set(s.key, !(s.key === 'labels' ? read(s) === 'on' : read(s))));
      ctl = { group: b, state: state, set: v => { const on = s.key === 'labels' ? v === 'on' : !!v; b.setAttribute('aria-checked', String(on)); state.textContent = on ? 'On' : 'Off'; } };
    }
    const r = h('div', { class: 'dsp-row is-' + s.kind, id: s.id + '-row', 'data-key': s.key }, lbl, s.kind === 'radio' ? ctl : ctl.group);
    if (s.key === 'keys1') r.appendChild(h('div', { class: 'dsp-more' }, ui.button({ id: 'disp-keys-list', label: 'Every shortcut', icon: 'keyboard', kind: 'quiet', size: 'small', onClick: () => { if (ui.keys && ui.keys.open) ui.keys.open(); } })));
    D.ctl[s.key] = ctl; D.rows[s.key] = r;
    return r;
  }
  function build() {
    if (D.el) return D.el;
    const el = (ui.mounts && ui.mounts.display) || BL.$('display') || (() => { const a = h('aside', { class: 'display', id: 'display', hidden: true }); (BL.$('app') || document.body).appendChild(a); return a; })();
    BL.clear(el);
    el.classList.add('display');
    el.removeAttribute('aria-label'); el.setAttribute('aria-labelledby', 'disp-h');
    const head = h('div', { class: 'dsp-head' },
      h('span', { class: 'sheet-grip', 'aria-hidden': 'true' }),
      h('h2', { class: 'dsp-title', id: 'disp-h', tabindex: '-1', text: 'Display and access' }),
      ui.button({ id: 'disp-smaller', label: 'Smaller', kind: 'quiet', size: 'small', class: 'dsp-smaller', pressed: false, onClick: (ev, b) => small(b.getAttribute('aria-pressed') !== 'true') }),
      ui.button({ id: 'disp-close', icon: 'close', kind: 'quiet', ariaLabel: 'Close Display and access', class: 'dsp-close', onClick: () => close('button') }));
    head.querySelector('#disp-close').setAttribute('data-short', 'Close');
    const body = h('div', { class: 'dsp-body', id: 'disp-body' }, S.map(row));
    const foot = h('div', { class: 'dsp-foot' }, h('p', { class: 'dsp-note', text: 'Applied at once and kept on this device.' }),
      ui.button({ id: 'disp-reset', label: 'Reset to defaults', onClick: () => reset() }));
    el.appendChild(head); el.appendChild(body); el.appendChild(foot);
    el.addEventListener('keydown', ev => {      // Escape from inside belongs to the sheet when no layer of its own is above it
      if (ev.key !== 'Escape' || ev.defaultPrevented || !D.open) return;
      const L = ui.layers && ui.layers.top && ui.layers.top();
      if (L && L.el !== el && L.el.contains && !L.el.contains(el)) return;
      ev.preventDefault(); close('escape');
    });
    D.el = el;
    paint();
    return el;
  }
  // the controls follow the store (and what other buttons did: the theme and pause buttons, the sidebar toggle, the keys)
  function paint() {
    if (!D.el) return;
    for (const s of S) { const c = D.ctl[s.key]; if (!c) continue; const v = read(s); if (s.kind === 'radio') { if (String(c.value) !== String(v)) c.set(v, false); } else c.set(v); }
    const cm = mapChoices(); if (D.rows.map) D.rows.map.hidden = !cm;
    const sz = D.ctl.size, cb = sz && sz.button && sz.button('compact');
    if (cb) { const no = coarse(); cb.disabled = no && read(byKey('size')) !== 'compact'; cb.title = no ? 'Compact needs a mouse or a trackpad' : ''; if (!cb.title) cb.removeAttribute('title'); }
  }
  function small(on) {
    const b = BL.$('disp-smaller'); if (b) b.setAttribute('aria-pressed', String(!!on));
    if (D.el) D.el.classList.toggle('is-small', !!on);
    measure(); budget();
  }
  // Below 768 px the sheet runs along the bottom (--sheet-h: how much of the window it covers). Under 480 px of window height
  // (a phone on its side, 400 % zoom) nothing is pinned: the sheet then stands in the page's flow after the
  // page, the page scrolls as one, and --sheet-h stays 0px. From 768 px it is a column and --sheet-h is 0px too.
  const mq = q => { try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return false; } };
  const asSheet = () => mq('(max-width: 767.98px)');
  const shortWin = () => mq('(max-height: 479.98px)');
  const pinned = () => asSheet() && !shortWin();
  function measure() {
    let v = '0px';
    if (D.open && D.el && pinned()) { try { v = Math.round(D.el.getBoundingClientRect().height) + 'px'; } catch (e) { v = '0px'; } }
    if (root.style.getPropertyValue('--sheet-h') !== v) root.style.setProperty('--sheet-h', v);
    padScroll();
    if (Date.now() < keepUntil) seeChosen();
    pinStage();
  }
  // The sheet scrolls as one under its sticky head and above its sticky foot, so a control focused by Tab must stop clear of both:
  // the scroll padding of the sheet (90-display.css) is their heights, as they stand (a wrapped note, larger text).
  function padScroll() {
    if (!D.el || !D.open) return;
    for (const [name, sel] of [['--dsp-head-h', '.dsp-head'], ['--dsp-foot-h', '.dsp-foot']]) {
      const e = D.el.querySelector(sel); let px = '';
      if (e) { try { px = Math.ceil(e.getBoundingClientRect().height) + 'px'; } catch (x) { px = ''; } }
      if (px && D.el.style.getPropertyValue(name) !== px) D.el.style.setProperty(name, px);
    }
  }
  // A sheet over a compact page: the stage budget (--stage-h on the workbench root) is
  // the room above the sheet, and the stage is pinned under the top bar only while it fits in that room (.wb[data-dsp-pin],
  // 90-display.css). A stage taller than the room is never pinned: it would cover the page between the top bar and the sheet,
  // and a control focused there would be hidden under it. While it is pinned, the page's scroll padding at the top grows by the
  // stage's height, so a focused control scrolls clear below the stage.
  let stageRo = null, stageEl = null;
  function pinStage() {
    const wb = document.querySelector('#view .wb');
    for (const w of document.querySelectorAll('#view .wb[data-dsp-cap]')) if (w !== wb || !D.open || !pinned()) { if (w.__dspStageH) w.style.setProperty('--stage-h', w.__dspStageH); else w.style.removeProperty('--stage-h'); w.__dspStageH = ''; w.removeAttribute('data-dsp-cap'); w.removeAttribute('data-dsp-pin'); }
    const st = wb && D.open && pinned() ? wb.querySelector('.wb-stage') : null;
    if (st !== stageEl) {
      if (stageRo) { try { stageRo.disconnect(); } catch (e) { /* gone */ } stageRo = null; }
      stageEl = st;
      if (st && window.ResizeObserver) { try { stageRo = new ResizeObserver(() => fitStage()); stageRo.observe(st); } catch (e) { stageRo = null; } }
    }
    if (wb && D.open && pinned()) {
      // the workbench's own budget (inline on its root) is kept and put back when the sheet closes
      if (!wb.hasAttribute('data-dsp-cap')) wb.__dspStageH = wb.style.getPropertyValue('--stage-h');
      // 96 px (a row and its room) of the page stays in sight between a pinned stage and the sheet, so a control reached by Tab is
      // never hidden; the picture keeps at least 160 px, and more with larger text
      wb.style.setProperty('--stage-h', 'max(calc(160px * var(--ts, 1)), calc(100dvh - var(--sheet-h) - var(--tab-h) - var(--top-h) - var(--tb-h) - var(--status-h) - var(--wb-extra, 0px) - 96px))');
      wb.setAttribute('data-dsp-cap', '');
    }
    fitStage();
  }
  function fitStage() {
    const wb = stageEl && stageEl.closest ? stageEl.closest('.wb') : null;
    let pad = '';
    if (wb && D.open && pinned()) {
      let fits = false, sh = 0;
      try {
        sh = stageEl.getBoundingClientRect().height;
        const cs = getComputedStyle(root), top = parseFloat(cs.getPropertyValue('--top-h')) || 48, sheet = parseFloat(cs.getPropertyValue('--sheet-h')) || 0, tab = parseFloat(cs.getPropertyValue('--tab-h')) || 0;
        fits = sh > 0 && sh <= (window.innerHeight || 0) - top - sheet - tab + 1;
        if (fits) pad = 'calc(var(--top-h) + ' + Math.ceil(sh) + 'px + var(--sp-3))';
      } catch (e) { fits = false; }
      if (fits) { if (!wb.hasAttribute('data-dsp-pin')) wb.setAttribute('data-dsp-pin', ''); } else if (wb.hasAttribute('data-dsp-pin')) wb.removeAttribute('data-dsp-pin');
    }
    if (pad) { if (root.style.getPropertyValue('scroll-padding-top') !== pad) root.style.setProperty('scroll-padding-top', pad); }
    else if (root.style.getPropertyValue('scroll-padding-top')) root.style.removeProperty('scroll-padding-top');
  }
  // the stage budget changed (a sheet opened or closed): one bl:stagebudget a frame, so stages and charts measure again
  let budgetRaf = 0;
  function budget() {
    if (budgetRaf) return;
    const go = () => { budgetRaf = 0; try { document.dispatchEvent(new CustomEvent('bl:stagebudget', { detail: { by: 'display', open: D.open } })); } catch (e) { /* no listener yet */ } fitStage(); };
    budgetRaf = window.requestAnimationFrame ? requestAnimationFrame(go) : setTimeout(go, 16);
  }
  function topBtn() { return BL.$('top-display'); }
  function open(opener) {
    build();
    if (D.open) { focusHead(); return api; }
    // from the drawer (below 1024 px): the drawer is modal, so it closes first and the menu button is the way back
    if (ui.drawer && ui.drawer.isOpen && ui.drawer.isOpen()) { ui.drawer.close(); if (opener && opener.closest && opener.closest('#side')) opener = BL.$('top-menu') || topBtn(); }
    // one sheet at a time: a lab's controls sheet gives its place (and --sheet-h) to this one, and so do a set-up list and the pathway menu
    try { if (ui.controlsSheet && ui.controlsSheet.isOpen()) ui.controlsSheet.close({ focus: false }); } catch (e) { /* it closes by itself when html[data-sheet] changes */ }
    if (asSheet()) { ui.layers.closeAll('setup'); if (ui.pathwayClose) ui.pathwayClose(); }
    D.opener = opener && opener.focus ? opener : document.activeElement;
    paint();
    D.open = true;
    D.el.hidden = false; D.el.setAttribute('data-state', 'enter');
    root.setAttribute('data-sheet', 'display');
    const tb = topBtn(); if (tb) { tb.setAttribute('aria-expanded', 'true'); tb.setAttribute('aria-controls', 'display'); }
    D.layer = { el: D.el, kind: 'sheet', stay: true, close: why => close(why) };
    ui.layers.push(D.layer);
    try { if (window.ResizeObserver && !D.ro) { D.ro = new ResizeObserver(() => measure()); D.ro.observe(D.el); for (const x of D.el.querySelectorAll('.dsp-head, .dsp-foot')) D.ro.observe(x); } } catch (e) { D.ro = null; }
    measure();
    // below 768 px on a lab: the picture comes up under the top bar, above the sheet, so a setting and what it changes share the screen
    if (pinned()) {
      const st = document.querySelector('#view .wb-stage');
      if (st) { try { const t = st.getBoundingClientRect().top, top = parseFloat(getComputedStyle(root).getPropertyValue('--top-h')) || 48; if (Math.abs(t - top) > 2) window.scrollTo({ top: Math.max(0, window.scrollY + t - top), behavior: 'auto' }); } catch (e) { /* the trainee scrolls */ } }
    }
    // in the page's flow (a short window) the heading is scrolled into view as it takes the focus
    focusHead(asSheet() && shortWin());
    budget();
    return api;
  }
  function focusHead(scroll) { const t = BL.$('disp-h'); if (t) { try { t.focus({ preventScroll: !scroll }); } catch (e) { t.focus(); } } }
  // a text box, number box or list box of the page keeps its own Escape (a number box puts back its last value)
  const pageField = a => !!(a && a.closest && !(D.el && D.el.contains(a)) && (a.isContentEditable || a.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select, [role="textbox"], [role="combobox"], [role="searchbox"], [role="spinbutton"]')));
  function close(why) {
    if (!D.open) return;
    const act = document.activeElement;
    if (why === 'escape' && pageField(act)) return;
    D.open = false;
    if (D.layer) ui.layers.remove(D.layer); D.layer = null;
    if (D.ro) { try { D.ro.disconnect(); } catch (e) { /* gone */ } D.ro = null; }
    const el = D.el, inside = !act || act === document.body || act === root || (el && el.contains(act));
    const done = () => { if (!D.open) { el.hidden = true; el.removeAttribute('data-state'); } };
    if (ui.layerOut) ui.layerOut(el, done); else done();
    if (root.getAttribute('data-sheet') === 'display') root.removeAttribute('data-sheet');
    measure();
    const tb = topBtn(); if (tb) { tb.setAttribute('aria-expanded', 'false'); tb.removeAttribute('aria-controls'); }
    const shown = x => !!(x && x.focus && x.isConnected !== false && !(x.closest && x.closest('[hidden], [inert]')) && x.getClientRects && x.getClientRects().length);
    const back = [D.opener, tb, BL.$('top-menu')].find(shown);
    D.opener = null;
    // the focus goes back to the opener only from inside the sheet (or from nowhere): a person working on the page keeps their place
    if (back && why !== 'quiet' && inside) { try { back.focus(); } catch (e) { /* ignore */ } }
    budget();
  }
  // On a phone (below 768 px) the two sheets along the foot give their place to whatever opens next: BL.ui.closeSheets() closes Display and
  // access and a lab's controls sheet (a folded one too) and leaves the focus where it is. On a wider window it does nothing.
  ui.closeSheets = function () {
    if (!asSheet()) return;
    try { if (ui.controlsSheet && ui.controlsSheet.isOpen()) ui.controlsSheet.close({ focus: false }); } catch (e) { /* none open */ }
    close('quiet');
  };
  // the set-up list of a lab opens from its own button and from the bottom bar's Set-ups; both end in a click on that button
  document.addEventListener('click', ev => { const t = ev.target; if (t && t.closest && t.closest('.ui-chips-open')) ui.closeSheets(); });
  function reset() {
    for (const s of S) set(s.key, s.def, { quiet: true });
    paint();
    ui.announce('Display and access: every setting is back to its default.');
  }
  // The saved settings were replaced under the page (a progress file imported, progress erased): the page takes them now, as a load
  // would (the pre-paint script's work, then the parts that paint themselves). Writes nothing it does not have to.
  function refresh() {
    for (const s of S) {
      const v = read(s);
      if (s.key === 'motionPaused') {
        if ((root.getAttribute('data-motion-paused') === 'true') !== v) {
          // the pause button, the loops and the pictures hear it through the motion subscribers; the store keeps what the file said
          const had = BL.store.get('motionPaused', undefined);
          ui.setMotionPaused(v);
          if (had === undefined) BL.store.set('motionPaused', undefined);
        } else paintAttr(s, v);
      } else paintAttr(s, v);
    }
    paintTopTheme();
    if (BL.sideNow) BL.sideNow();
    paintToggle();
    paint();
    return api;
  }
  const api = function (opener) { if (D.open) close('button'); else open(opener); return api; };
  // close(o): o.focus === false leaves the focus where it is (another sheet taking the place of this one)
  api.open = open; api.close = o => close(o && o.focus === false ? 'quiet' : 'button'); api.isOpen = () => D.open; api.reset = reset; api.refresh = refresh;
  api.get = k => { const s = byKey(k); return s ? read(s) : undefined; };
  api.set = (k, v) => set(k, v);
  api.settings = S.map(s => s.key);
  ui.display = api;

  // ---------------------------------------------------------------- keys (section 3): "g h", "g l", "g c", the backslash
  // ("/" and "?" are registered by app.js beside the keys sheet, so they are there on every page of the program)
  // Only "g" is held for good. It holds h, l and c for 1.2 s (as single keys of the registry, the same rules), and lets them go
  // when one of them acts or the time is up, so h, l and c stay free for any part that registers them (the quiz letters).
  const GO = [['h', 'Home', () => 'home'], ['l', 'All labs', () => 'labs'], ['c', 'Continue where you left off', () => { const p = BL.resume ? BL.resume() : null; return p && p.r ? p.r : 'home'; }]];
  let gOff = [], gTimer = 0;
  const gEnd = () => { for (const off of gOff) { try { off(); } catch (e) { /* gone */ } } gOff = []; if (gTimer) { clearTimeout(gTimer); gTimer = 0; } };
  const taken = k => { const n = ui.keys.norm(k); return ui.keys.list().some(e => !e.described && e.keys.some(x => ui.keys.norm(x) === n)); };
  ui.keys.add({ id: 'disp-go', keys: 'g', global: true, label: 'Go to a place: g then h (Home), l (All labs) or c (Continue)',
    run: () => {
      gEnd();
      for (const [k, label, to] of GO) {
        if (taken(k)) continue;
        const off = ui.keys.add({ id: 'disp-go-' + k, keys: k, global: true, label: label, run: () => { gEnd(); if (BL.go) BL.go(to()); } });
        if (off) gOff.push(off);
      }
      gTimer = setTimeout(gEnd, 1200);
    } });
  ui.keys.add({ id: 'disp-side', keys: '\\', global: true, label: 'Fold or unfold the sidebar',
    run: () => {
      const w = window.innerWidth || 1280;
      if (w >= 1280) { const t = BL.$('side-toggle'); if (t) t.click(); return; }
      if (w < 1024 && ui.drawer) { if (ui.drawer.isOpen()) ui.drawer.close(); else ui.drawer.open(document.activeElement); return; }
      return false;      // from 1024 to 1279 px the sidebar is always the rail
    } });
  // keys that parts of the program handle themselves: listed in the keys sheet, not listened for here
  const DESCRIBE = [
    ['ctl-seg', ['ArrowLeft', 'ArrowRight'], 'Move between the choices of a segmented control or a row of tabs', 'Controls'],
    ['ctl-step', ['ArrowUp', 'ArrowDown'], 'Step a slider or a number box (with Shift, ten steps)', 'Controls'],
    ['ctl-page', ['PageUp', 'PageDown'], 'Ten steps at a time', 'Controls'],
    ['ctl-ends', ['Home', 'End'], 'A slider to either end', 'Controls'],
    ['ctl-undo', ['Escape'], 'Put back the last value in a number box', 'Controls'],
    ['pic-zoom', ['+', '-', '0'], 'Zoom in, zoom out and fit a focused picture', 'Pictures and charts'],
    ['pic-wheel', ['Ctrl+wheel'], 'Zoom about the pointer (or pinch)', 'Pictures and charts'],
    ['pic-cross', ['ArrowLeft', 'ArrowRight'], 'Move the crosshair of a focused chart', 'Pictures and charts'],
    ['pic-drag', ['drag'], 'Across a chart: zoom in; a double-click resets it', 'Pictures and charts'],
    ['gl-turn', ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], 'Turn and tilt a focused 3D view', '3D views'],
    ['gl-move', ['Shift+ArrowLeft', 'Shift+ArrowRight', 'Shift+ArrowUp', 'Shift+ArrowDown'], 'Move the view sideways or up and down', '3D views'],
    ['gl-zoom', ['+', '-', 'PageUp', 'PageDown'], 'Zoom in and out', '3D views'],
    ['gl-reset', ['0', 'Home'], 'Back to the first view', '3D views'],
    ['gl-pointer', ['drag'], 'Turn; Shift or right-drag moves; Ctrl and the wheel, or pinch, zooms; a double-click resets', '3D views'],
    ['quiz-pick', ['a', 'b', 'c', 'd'], 'Answer a multiple-choice question (or 1 to 4) while it has the focus', 'Questions'],
    ['quiz-next', ['Enter'], 'Go to the next question', 'Questions'],
    ['bench-undo', ['Ctrl+z'], 'Undo a change to the geometry', 'Monte Carlo bench'],
    ['bench-redo', ['Ctrl+y'], 'Redo it', 'Monte Carlo bench'],
    ['tour-next', ['ArrowRight', 'Enter'], 'Next step', 'Tour'],
    ['tour-back', ['ArrowLeft'], 'Back a step', 'Tour'],
    ['tour-leave', ['Escape'], 'Leave the tour', 'Tour'],
  ];
  for (const d of DESCRIBE) ui.keys.describe({ id: d[0], keys: d[1], label: d[2], where: d[3], global: true });

  // ---------------------------------------------------------------- after start-up: the top bar button, the palette, the store
  function afterStart() {
    applyAll();
    const tb = topBtn();
    if (tb) {
      tb.hidden = false;
      tb.setAttribute('aria-label', 'Display and access'); tb.removeAttribute('aria-haspopup'); tb.setAttribute('aria-expanded', 'false');
      tb.title = 'Display and access: text size, contrast, motion and more';
      if (!tb.querySelector('.top-display-word')) tb.appendChild(h('span', { class: 'top-display-word', 'aria-hidden': 'true', text: 'Display' }));
    }
    // short names for words beside icons (the full name stays the accessible name)
    for (const [id, s] of [['top-menu', 'Menu'], ['side-close', 'Close'], ['side-toggle', 'Sidebar'], ['top-help', 'Help']]) { const b = BL.$(id); if (b && !b.getAttribute('data-short')) b.setAttribute('data-short', s); }
    const th = BL.$('top-theme'); if (th) th.addEventListener('click', () => setTimeout(paint, 0));
    const st = BL.$('side-toggle'); if (st) st.addEventListener('click', () => setTimeout(paint, 0));
    if (ui.onMotion) ui.onMotion(() => paint());
    if (ui.palette && ui.palette.addAction) ui.palette.addAction({ id: 'display', label: 'Display and access: text size, contrast, motion', keys: '', run: () => setTimeout(() => open(topBtn()), 0) });
    build();
    // the sheet keeps its size class with the window: a column from 768 px, a bottom sheet below
    for (const q of ['(max-width: 767.98px)', '(max-height: 479.98px)']) { try { window.matchMedia(q).addEventListener('change', () => { measure(); budget(); }); } catch (e) { /* measured on open */ } }
    window.addEventListener('hashchange', () => setTimeout(() => { if (D.open) { paint(); measure(); } }, 0));
  }
  const start0 = BL.start;
  BL.start = function () { const r = start0.apply(this, arguments); try { afterStart(); } catch (e) { console.error(e); } return r; };
})();
