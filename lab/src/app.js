/* Beamline Lab: start-up. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h;
  for (const k of ['home', 'module', 'linac', 'bench', 'chamber', 'questions', 'assignments', 'assignment', 'challenges', 'challenge', 'data']) {
    if (!BL.views[k]) BL.views[k] = { enter(root) { root.appendChild(h('div', { class: 'wrap' }, h('p', { class: 'muted', text: 'This section is not available in this build.' }))); } };
  }
  // the pathway button (with its menu), the due count and the progress chip at the right of the top bar; the sidebar footer
  BL.addStyle('topmeta', `
    .role-wrap { position: relative; }
    .top-pill { display: inline-flex; align-items: center; gap: 7px; height: var(--row); padding: 0 10px; border: 1px solid var(--line-2); border-radius: var(--r-s); background: var(--surface); color: var(--ink-2); font-family: var(--font-d); font-weight: 600; font-size: var(--t-m); letter-spacing: .03em; line-height: 1; white-space: nowrap; text-decoration: none; cursor: pointer; transition: border-color var(--t-fast) var(--ease), background-color var(--t-fast) var(--ease), color var(--t-fast) var(--ease); }
    a.top-pill { color: var(--ink-2); }
    .top-pill:hover { border-color: var(--ink-3); color: var(--ink); }
    .role-chip .ui-icon { color: var(--ink-3); }
    .role-chip[aria-expanded="true"] { border-color: var(--accent); background: var(--tint); color: var(--ink); }
    .role-caret { transition: transform var(--t-fast) var(--ease); }
    .role-chip[aria-expanded="true"] .role-caret { transform: rotate(180deg); }
    .top-due.warn { color: var(--warn); background: var(--warn-bg); border-color: transparent; }
    .top-due.accent { color: var(--accent); background: var(--tint); border-color: transparent; }
    .top-prog { display: inline-block; box-sizing: border-box; width: 32px; height: 8px; border: 1px solid var(--path-rest); border-radius: var(--r-xs); overflow: hidden; } .top-prog > i { display: block; height: 100%; background: var(--path); }
    @media (forced-colors: active) { .top-prog > i { forced-color-adjust: none; } }
    @media (max-width: 1279.98px) { #top-progress .top-prog-word { display: none; } }
    @media (max-width: 639.98px) { #top-progress { display: none; } }
    @media (max-width: 559.98px) { .role-chip > .ui-icon:first-child, .role-chip-text { display: none; } .role-chip::before { content: attr(data-short); } .top-pill { padding: 0 8px; } }
    /* no bottom bar to hold Menu and Search (a very short or zoomed window): the pathway's word gives its room to the page's name */
    @media (max-width: 399.98px) { html:not([data-tabbar="on"]) .role-chip::before { content: none; } html:not([data-tabbar="on"]) .role-chip > .ui-icon:first-child { display: inline-block; } html:not([data-tabbar="on"]) .role-chip .role-caret { display: none; } }
    .role-menu { position: absolute; right: 0; top: calc(100% + 6px); z-index: 60; width: 300px; max-width: calc(100vw - 24px); max-height: calc(100dvh - var(--top-h) - 16px); overflow-y: auto; overscroll-behavior: contain; padding: 8px; display: flex; flex-direction: column; gap: 2px; background: var(--surface); border: 1px solid var(--line-2); border-radius: var(--r); box-shadow: var(--e2); }
    @media (max-width: 559.98px) { .role-menu { position: fixed; left: 8px; right: 8px; top: auto; bottom: calc(8px + var(--tab-h)); width: auto; max-width: none; max-height: calc(100dvh - 16px - var(--tab-h)); padding-bottom: calc(8px + env(safe-area-inset-bottom, 0px)); border-radius: var(--r-l); box-shadow: var(--e3); } }
    .role-menu[hidden] { display: none; }
    .role-menu-h { padding: 4px 8px 6px; font-family: var(--font-d); font-weight: 600; font-size: var(--t-xs); text-transform: uppercase; letter-spacing: .09em; color: var(--ink-3); }
    .role-menu > * { flex: none; }
    .role-opt { display: flex; flex-direction: column; gap: 1px; width: 100%; text-align: left; padding: 8px 10px; border: 1px solid transparent; border-radius: var(--r-s); background: none; color: var(--ink); cursor: pointer; font: inherit; }
    .role-opt:hover, .role-opt:focus-visible { background: var(--well); }
    .role-opt[aria-checked="true"] { border-color: color-mix(in srgb, var(--accent) 45%, transparent); background: var(--tint); }
    .role-opt b { font-family: var(--font-d); font-size: calc(15px * var(--ts)); letter-spacing: .02em; }
    .role-opt .small { color: var(--ink-2); }
    .role-menu-foot { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; padding: 8px 8px 2px; border-top: 1px solid var(--line); }
    .role-menu-foot .small { color: var(--ink-3); } .role-menu-foot > a { display: flex; align-items: center; min-height: var(--row); }
    .side-path { color: var(--ink-3); line-height: 1.4; } .side-path b { color: var(--ink-2); font-weight: 600; }
  `);
  const roleChip = () => { const r = BL.role(), x = (BL.ROLES || []).find(y => y[0] === r); return x ? (x[2] || x[1]) : 'All'; };
  const roleShort = () => { const r = BL.role(); return r === 'hp' ? 'HP' : r ? String(r).toUpperCase() : 'All'; };
  function pathwayMenu() {
    const role = BL.role(), wrapEl = h('div', { class: 'role-wrap' });
    const btn = h('button', { class: 'top-pill role-chip', type: 'button', id: 'role-chip', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': 'role-menu', 'aria-label': 'Pathway: ' + roleChip() + '. Change pathway', title: 'Your pathway: the sections, syllabus and questions follow it', 'data-short': roleShort() },
      BL.ui.icon('layers', { size: 16 }), h('span', { class: 'role-chip-text', text: roleChip() }), BL.ui.icon('chevron-down', { size: 14, class: 'role-caret' }));
    const all = h('input', { type: 'checkbox', id: 'role-showall' });
    all.checked = BL.showAll(); all.disabled = !role;
    all.addEventListener('change', () => BL.setRole(undefined, all.checked));
    const opts = (BL.ROLES || []).map(x => h('button', { class: 'role-opt', type: 'button', role: 'menuitemradio', id: 'role-opt-' + x[0], 'aria-checked': String(role === x[0]), on: { click: () => { BL.store.set('roleSkip', true); BL.setRole(x[0], false); } } }, h('b', { text: x[2] || x[1] }), h('span', { class: 'small', text: x[1] })));
    const menu = h('div', { class: 'role-menu', id: 'role-menu', role: 'menu', 'aria-label': 'Pathway', hidden: true }, h('div', { class: 'role-menu-h', text: 'Your pathway' }), opts,
      h('div', { class: 'role-menu-foot' }, h('label', { class: 'check' }, all, 'Show every section'), h('span', { class: 'small', text: role ? 'Turn this on to see the sections of the other pathways as well.' : 'Every section is shown until you choose a pathway.' }),
        h('a', { class: 'small', href: '#role', id: 'role-open-chooser', text: 'Open the pathway chooser' })));
    // open, it is a layer (BL.ui.layers): Escape closes it wherever the focus is, and does nothing else with that press
    let offLayer = null;
    const set = (on, focusFirst) => {
      // on a phone the menu stands where the sheets stand, so an open sheet gives its place to it (a set-up list closes at any width)
      if (on) {
        const a = document.activeElement;
        if (BL.ui.closeSheets) BL.ui.closeSheets();
        if (BL.ui.layers) BL.ui.layers.closeAll('setup');
        if (!focusFirst && document.activeElement !== a) btn.focus({ preventScroll: true });
      }
      menu.hidden = !on; btn.setAttribute('aria-expanded', String(on));
      if (!on && offLayer) { const f = offLayer; offLayer = null; f(); }
      if (on && !offLayer && BL.ui.layers) offLayer = BL.ui.layers.push(menu, { kind: 'menu', close: why => { set(false); if (why === 'escape') btn.focus(); } });
      if (on && focusFirst) { const f = menu.querySelector('[aria-checked="true"]') || menu.querySelector('.role-opt'); if (f && f.focus) { f.focus(); if (f.scrollIntoView) f.scrollIntoView({ block: 'nearest' }); } }
    };
    btn.addEventListener('click', ev => { ev.stopPropagation(); set(menu.hidden, ev.detail === 0); });
    btn.addEventListener('keydown', ev => {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); set(true, true); }
      else if (ev.key === 'Escape' && !menu.hidden) { ev.preventDefault(); ev.stopPropagation(); set(false); }
    });
    menu.addEventListener('keydown', ev => {
      const items = Array.from(menu.querySelectorAll('.role-opt')), i = items.indexOf(document.activeElement);
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); set(false); btn.focus(); } else if (i >= 0 && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) { ev.preventDefault(); items[(i + (ev.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
    });
    menu.addEventListener('click', ev => { if (ev.target && ev.target.id === 'role-open-chooser') set(false); });
    wrapEl.appendChild(btn); wrapEl.appendChild(menu);
    wrapEl.close = () => set(false);
    return wrapEl;
  }
  let openMenu = null;
  // closes the pathway menu (a sheet that opens on a phone takes its place)
  BL.ui.pathwayClose = () => { if (openMenu && openMenu.close) openMenu.close(); };
  document.addEventListener('click', ev => { if (openMenu && openMenu.close && !(openMenu.contains && openMenu.contains(ev.target))) openMenu.close(); });
  // The sidebar footer: help (its first row in the drawer, below 640 px, where the top bar has no help button), which pathway
  // the sections follow, the switch that shows every section, and the way to Display and access (motion and every other display
  // setting are there). Built once, then updated in place, so the switch keeps the focus when it is used.
  let sideAll = null, sidePath = null;
  function sideFoot() {
    const box = BL.$('side-foot'); if (!box) return;
    if (!sideAll) {
      const help = BL.ui.button({ id: 'side-help', label: 'Help and shortcuts', icon: 'help', kind: 'quiet', size: 'small', class: 'side-help' });
      BL.ui.menu(help, { id: 'side-help-menu', label: 'Help', title: 'Help', items: () => helpItems() });
      sidePath = h('div', { class: 'side-path', id: 'side-path' });
      sideAll = BL.ui.toggle({ id: 'side-showall', label: 'Show all sections', onChange: v => BL.setRole(undefined, v) });
      const disp = BL.ui.button({ id: 'side-display', label: 'Display and access', icon: 'display', kind: 'quiet', size: 'small', class: 'side-display', onClick: (ev, b) => { if (BL.ui.display) BL.ui.display.open(b); } });
      BL.clear(box); box.appendChild(help); box.appendChild(sidePath); box.appendChild(sideAll); box.appendChild(disp);
      if (BL.VERSION) box.appendChild(h('div', { class: 'side-ver', text: 'Version ' + BL.VERSION + (BL.BUILD ? ', ' + BL.BUILD : '') }));
    }
    const role = BL.role();
    BL.clear(sidePath);
    const kids = role ? ['Sections for ', h('b', { text: roleChip() }), BL.showAll() ? ', with every other section shown.' : '. ', BL.showAll() ? '' : h('a', { href: '#role', text: 'Change pathway' })]
      : ['Every section is shown. ', h('a', { href: '#role', text: 'Choose your pathway' })];
    for (const k of kids) if (k) sidePath.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
    sideAll.hidden = !role; sideAll.value = BL.showAll();
  }
  function meta() {
    const box = BL.$('top-meta'); BL.clear(box);
    if (BL.syllabus && BL.syllabus.applyRoles) BL.syllabus.applyRoles();
    openMenu = pathwayMenu(); box.appendChild(openMenu);
    sideFoot();
    const due = BL.syllabus && BL.syllabus.dueItems ? BL.syllabus.dueItems(7) : null, nd = due ? due.over.length + due.soon.length : 0;
    if (nd) box.appendChild(h('a', { class: 'top-pill top-due ' + (due.over.length ? 'warn' : 'accent'), href: '#plan', id: 'top-due', title: due.over.length + ' overdue, ' + due.soon.length + ' due in the next 7 days', 'aria-label': nd + ' due: ' + due.over.length + ' overdue, ' + due.soon.length + ' in the next 7 days. Open the study plan', text: nd + ' due' }));
    const list = BL.syllabus && BL.syllabus.visible ? BL.syllabus.visible() : BL.MODULES;
    if (!list || !list.length || !BL.moduleProgress) return;
    const v = list.reduce((s, m) => s + BL.moduleProgress(m).value, 0) / list.length;
    // at 0 % the chip reads "Start"; its name begins with the words it shows (WCAG 2.5.3). Any work done shows at least 1 %, so
    // the first lesson (a share under 0.5 %) no longer reads "Start: none of the syllabus is done"
    const pc = v > 0 ? Math.max(1, Math.round(100 * v)) : 0;
    // the bar is drawn as on Home (solid for done, an outline for the rest), and only once there is something in it
    const pb = pc ? h('span', { class: 'top-prog', 'aria-hidden': 'true' }, h('i')) : null; if (pb) pb.firstChild.style.width = pc + '%';
    box.appendChild(h('a', { class: 'top-pill top-progress', href: '#home', id: 'top-progress', title: 'Share of the syllabus done on this device', 'aria-label': pc ? pc + '% done: the share of the syllabus done on this device' : 'Start: none of the syllabus is done on this device yet' },
      pb, pc ? pc + '%' : 'Start', pc ? h('span', { class: 'top-prog-word', text: ' done' }) : null));
  }
  // a change of pathway redraws the chip and the page when the page depends on it
  BL.onRole(() => {
    meta();
    const r = BL.route();
    if (['home', 'role', 'tutorials', 'map', 'search', 'module', 'library'].indexOf(r.name) >= 0 || (r.name === 'questions' && !r.arg)) BL.go(r.name + (r.arg ? '-' + r.arg : ''));
  });
  window.addEventListener('hashchange', () => setTimeout(meta, 0));
  // undo and redo on the bench
  document.addEventListener('keydown', ev => {
    const b = BL.bench;
    if (!b || !b.root || !b.W || (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName))) return;
    if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ev.key.toLowerCase() === 'z') { ev.preventDefault(); b.swapHistory(b.undo, b.redo); }
    else if ((ev.ctrlKey || ev.metaKey) && (ev.key.toLowerCase() === 'y' || (ev.shiftKey && ev.key.toLowerCase() === 'z'))) { ev.preventDefault(); b.swapHistory(b.redo, b.undo); }
  });
  // Which pathways each existing section serves (a section file may set its own roles with addSection's fifth argument).
  const R = { romp: ['romp'], rd: ['romp', 'dimp'], rh: ['romp', 'hp'], all: null };
  const ROLE_OF = { bench: R.all, linac: R.romp, accel: R.romp, geom: R.all, chamber: R.rh, detectors: R.all, particles: R.romp, mrl: R.romp,
    beams: R.romp, tank: R.romp, dosimetry: R.romp, mu: R.romp, small: R.romp, kv: R.romp, qa: R.romp,
    tps: R.romp, mlc: R.romp, ct: R.rd, imaging: R.rd, motion: R.romp, radbio: R.all, brachy: R.romp, shielding: R.all, uncert: R.all };
  for (const id of Object.keys(ROLE_OF)) if (BL.sections(null, true).some(s => s.id === id && !s.roles)) BL.sectionRoles(id, ROLE_OF[id]);
  // ---------- help: the keyboard shortcuts (the ? key), the first-run tour, and the help menu that opens both ----------
  const isMac = /Mac|iPhone|iPad/.test(String(navigator.platform || navigator.userAgent || ''));
  // The keys sheet (the ? key and Help, Keyboard shortcuts): built afresh at each opening from the one registry, ui.keys.list(),
  // so it lists every key the program listens for on this page (and the keys that parts handle themselves, ui.keys.describe:
  // the controls, charts, 3D views, questions, the bench and the tour), grouped by where they act.
  let keysModal = null;
  const KEY_NAMES = { ctrl: isMac ? '\u2318' : 'Ctrl', shift: 'Shift', alt: isMac ? 'Option' : 'Alt', escape: 'Esc', esc: 'Esc', enter: 'Enter', ' ': 'Space', space: 'Space',
    arrowleft: '\u2190', arrowright: '\u2192', arrowup: '\u2191', arrowdown: '\u2193', pageup: 'PgUp', pagedown: 'PgDn', home: 'Home', end: 'End', delete: 'Delete', backspace: 'Backspace', '-': '\u2212' };
  const WORDS = /^(drag|wheel|pinch|double-click)$/i;
  const WHERE_ORDER = ['Everywhere', 'Simulators', 'Controls', 'Pictures and charts', '3D views', 'Questions', 'Monte Carlo bench', 'Tour'];
  // one key combination ('Ctrl+K', 'Shift+r', 'ArrowLeft', 'Ctrl+wheel') as kbd elements
  function keyCombo(k) {
    const parts = String(k).split(/\+(?=.)/), out = [];
    parts.forEach((p, i) => {
      const l = p.toLowerCase(), word = WORDS.test(p), t = KEY_NAMES[l] || (p.length === 1 ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1));
      if (i) out.push(document.createTextNode(word ? ' + ' : ' '));
      out.push(word ? h('span', { class: 'keys-word', text: p.toLowerCase() }) : h('kbd', { text: t }));
    });
    return out;
  }
  const word = t => h('span', { class: 'keys-word', text: t });
  const single = k => /^[a-z0-9]$/i.test(k);
  // the keys of one entry, as a person reads them: a run of three or more letters or digits as "A to D", Shift with each of the
  // four arrows as "Shift with an arrow", two alternatives with "or", more of them side by side; a sign that some keyboards type
  // with Shift is registered both ways ('?' and 'Shift+?') and shown once
  function keysCell(keys) {
    const ks = keys.filter(k => !/^shift\+[^a-z0-9]$/i.test(k)), cell = h('span', { class: 'keys-k' });
    const add = nodes => { for (const x of nodes) cell.appendChild(x); };
    const run = ks.length >= 3 && ks.every(single) && ks.every((k, i) => !i || k.toLowerCase().charCodeAt(0) === ks[i - 1].toLowerCase().charCodeAt(0) + 1);
    if (run) { add(keyCombo(ks[0])); cell.appendChild(word(' to ')); add(keyCombo(ks[ks.length - 1])); return cell; }
    if (ks.length >= 2 && ks.every(k => /^shift\+arrow(left|right|up|down)$/i.test(k))) { cell.appendChild(h('kbd', { text: 'Shift' })); cell.appendChild(word(' with an arrow')); return cell; }
    ks.forEach((k, i) => { if (i) cell.appendChild(ks.length === 2 ? word(' or ') : document.createTextNode(' ')); cell.appendChild(h('span', { class: 'keys-combo' }, keyCombo(k))); });
    return cell;
  }
  function keysBody() {
    // the second keys of "g" are held only for a moment after it (display.js): they are shown under "g" itself
    const list = (BL.ui.keys && BL.ui.keys.list ? BL.ui.keys.list() : []).filter(e => !/^disp-go-[a-z]$/.test(e.id));
    const groups = new Map();
    for (const e of list) { const w = e.where || 'Everywhere'; if (!groups.has(w)) groups.set(w, []); groups.get(w).push(e); }
    const order = Array.from(groups.keys()).sort((x, y) => { const i = WHERE_ORDER.indexOf(x), j = WHERE_ORDER.indexOf(y); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || x.localeCompare(y); });
    const singleOff = BL.ui.keys && BL.ui.keys.single && !BL.ui.keys.single();
    const head = singleOff ? h('p', { class: 'keys-off', id: 'keys-off' }, 'Single-key shortcuts are off, so the keys shown with one letter or sign do nothing. Keys with Ctrl, Escape and the arrows still work. ',
      BL.ui.button({ id: 'keys-on', label: 'Turn them on', kind: 'quiet', size: 'small', class: 'keys-on', onClick: () => { BL.ui.keys.single(true); if (BL.ui.display) BL.ui.display.set('keys1', true); keysModal.close(); openKeys(); } })) : null;
    const GO = [['h', 'Home'], ['l', 'All labs'], ['c', 'Continue where you left off']];
    const row = (id, cell, label) => h('tr', { 'data-key-id': id }, h('td', null, cell), h('td', { text: label }));
    return h('div', { class: 'keys', id: 'keys-list' }, head, order.map(w => h('section', { class: 'keys-g', 'data-where': w }, h('h3', { text: w }),
      h('table', { class: 'tbl dense keys-t' }, h('tbody', null, groups.get(w).map(e => {
        // "g" is shown as its three places: g then h, g then l, g then c
        if (e.id === 'disp-go') return GO.map(([k, label], i) => row(i ? 'disp-go-' + k : e.id, h('span', { class: 'keys-k' }, h('kbd', { text: 'G' }), word(' then '), h('kbd', { text: k.toUpperCase() })), label));
        return row(e.id, keysCell(e.keys), e.label);
      }).flat())))));
  }
  function openKeys() {
    if (!keysModal) keysModal = BL.ui.modal({ id: 'keys', title: 'Keyboard shortcuts', wide: true, sheet: true, class: 'keys-dialog', body: h('div') });
    BL.clear(keysModal.body); keysModal.body.appendChild(keysBody());
    keysModal.open();
    return keysModal;
  }
  // "/" opens search from anywhere (search.js listens for it only when nothing has taken it: BL.__searchKey)
  BL.__searchKey = true;
  BL.ui.keys.add({ id: 'disp-search', keys: ['/', 'Shift+/'], global: true, label: 'Search sections, set-ups, tutorials, lessons and questions',
    when: () => !!(BL.ui.palette && !BL.ui.palette.isOpen()), run: () => BL.ui.palette.open() });
  // "?" opens and closes the sheet: one registered key (single keys off, typing or another dialog open: nothing happens). It acts
  // inside the keys sheet too (inDialog), so the check for typing is its own.
  BL.ui.keys.add({ id: 'app-keys', keys: ['?', 'Shift+?'], global: true, inDialog: true, label: 'Show this list of keys',
    when: ev => { const t = ev && ev.target; if (t && t.closest && (t.isContentEditable || t.closest('input, textarea, select, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="searchbox"], [role="spinbutton"]'))) return false;
      const d = Array.from(document.querySelectorAll('dialog')).filter(x => x.open || x.hasAttribute('open')); return !d.length || (keysModal && keysModal.isOpen && d.every(x => x === keysModal.el)); },
    run: () => { if (keysModal && keysModal.isOpen) keysModal.close(); else openKeys(); } });

  // The tour: after the pathway is chosen (and from the help menu), four short cards, each with its window on the thing it names
  // and at most 25 words: the menu (the sidebar or rail, else the bottom bar's Menu, else the top bar's), the Display button, the
  // first lab's set-up switcher, and last that lab's Run. The last card does not ask for Next: the page under it is live, the focus
  // is on Run, and pressing Run (by click, tap, Enter or Space, or Ctrl+Enter, the key for Run) ends the tour, so the first real
  // action comes inside the first minute. Every other card dims the page, which is inert, and traps the focus in the card. Arrow
  // keys move; Escape leaves from any card, and the focus goes back to where the tour was started, else to the page's heading. The
  // tour ends by itself when the page changes under it (a link, a key, the browser's Back). The last card is said once (the status
  // region) and described to Run; in a window too small for the card beside its hole the card takes a short form (one line, no
  // step count) and, failing that, scrolls inside the larger side. The tour never runs a simulation itself.
  const T = { el: null, hole: null, scrim: null, card: null, i: 0, steps: [], open: false, raf: 0, wait: 0, prev: null, onRun: null, watch: [], going: false, settle: 0, ro: null, pressed: false };
  const drawerMode = () => { try { return !!(window.matchMedia && window.matchMedia('(max-width: 1023.98px)').matches); } catch (e) { return false; } };
  const visibleEl = sel => { const e = typeof sel === 'string' ? document.querySelector(sel) : sel; if (!e || e.closest('[hidden]')) return null; try { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? e : null; } catch (er) { return e; } };
  const barOn = () => { try { return !!(BL.ui.tabbar && BL.ui.tabbar.shown()); } catch (e) { return false; } };
  // the simulator the tour opens: one built on the standard page head (set-ups bar, mission dock, results strip) for the pathway.
  // A lab with a Run (a workbench primary button) comes first on every pathway, so the last card can end on the trainee's own
  // first run; the health physics labs open on set-ups with no Run, so the tour names the set-up that has one (TOUR_SETUP). The CT
  // lab is named with its water cylinder, because the last card says what is scanned there and what is measured (TOUR_RUN: a lab's own
  // words for that card; key: the word on the button, Run on the phone's bar). The x-ray tube lab comes last: its button runs nothing.
  const TOUR_SIMS = { romp: ['tank', 'beams', 'tps', 'mlc', 'small', 'mu'], dimp: ['ct', 'iq', 'imaging', 'nm', 'xray'], hp: ['hpfield', 'shielding', 'hpdose', 'detectors'] };
  const TOUR_SETUP = { hpfield: 'slab', ct: 'water' };
  const TOUR_RUN = { ct: { word: 'Scan', title: 'Take your first scan', text: key => 'Press ' + key + ' to image a water cylinder. Region mean, below, is its mean CT number. Water should read about 0 HU.', short: key => 'Press ' + key + '. Region mean, below, is the mean CT number.' } };
  function tourSim() {
    const role = BL.role(), secs = BL.sections(null, true), feat = BL.syllabus && BL.syllabus.featured ? BL.syllabus.featured(role || 'romp', 12) : [];
    const ok = s => s && BL.views[s.id] && BL.sections(null).some(x => x.id === s.id), good = s => ok(s) && BL.missions && BL.missions.list(s.id).length && (BL.PRESETS[s.id] || []).length;
    const pref = (TOUR_SIMS[role] || TOUR_SIMS.romp).map(id => secs.find(s => s.id === id)).filter(Boolean);
    return pref.find(good) || feat.find(good) || pref.find(ok) || feat.find(ok) || null;
  }
  // the page the tour opens in that lab: the lab's own address, or the named set-up when its first one has no Run
  const tourGoOf = id => { const p = TOUR_SETUP[id]; return p && (BL.PRESETS[id] || []).some(x => x && x.id === p) ? id + '-' + p : id; };
  // the three places the tour points at that depend on the window: where Menu is, the set-up switcher, and Run
  const menuTarget = () => barOn() && visibleEl('#tab-menu') ? '#tab-menu' : drawerMode() ? '#top-menu' : '#nav';
  const switchTarget = () => ['#view [id$="-presets-open"]', '#view nav.ui-chips', '#view .wb-head'].find(s => visibleEl(s)) || '#view .wb-head';
  const runTarget = () => (barOn() && visibleEl('#tab-run') && document.querySelector('#tab-run').getAttribute('aria-disabled') !== 'true' ? '#tab-run' : (document.querySelector('#view .wb-toolbar .btn.primary') && visibleEl('#view .wb-toolbar .btn.primary') ? '#view .wb-toolbar .btn.primary' : null));
  // the word on the button the last card points at ("Run", "Scan", "Run scan"); while a run is under way the button says Stop, and
  // before the lab is open the word is the one given
  const runWord = (word = 'Run') => {
    const b = document.querySelector(runTarget() || '#tour-none'); if (!b) return word;
    const w = b.querySelector('.tab-word, .btn-label'), t = String((w || b).textContent || '').replace(/\s+/g, ' ').trim();
    return !t || /^(stop|pause)\b/i.test(t) ? word : t;
  };
  function tourSteps() {
    const sim = tourSim(), at = sim ? sim.id : null, onSim = () => at && BL.route().name === at, go = at ? tourGoOf(at) : null;
    const sidebar = () => menuTarget() === '#nav', own = TOUR_RUN[at] || null;
    const steps = [
      { route: 'home', target: menuTarget, title: 'Every section, by area',
        text: () => sidebar() ? 'The sidebar lists every lab, lesson and question set, grouped by area. Inside a lab it folds to a rail.' : 'Open Menu to reach every lab, lesson and question set, grouped by area.',
        short: () => sidebar() ? 'The sidebar lists every lab and lesson.' : 'Menu opens every lab and lesson.' },
      { route: 'home', target: () => visibleEl('#top-display') ? '#top-display' : menuTarget(), title: 'Display and access',
        text: 'Set text size, theme, contrast and motion here. Changes apply to every lab and are kept on this device.', short: 'Text size, theme, contrast and motion.' }];
    if (at) steps.push(
      { route: at, go: go, target: switchTarget, title: 'Set-ups', text: 'Each lab opens on a ready-made set-up. Pick another and the controls and the picture change together.', short: 'Pick another ready-made set-up.' },
      { route: at, go: go, target: runTarget, when: () => onSim() && !!runTarget(), final: true, title: own ? own.title : 'Take your first run', text: own ? () => own.text(runWord(own.word)) : () => 'Press ' + runWord() + '. The picture draws and the numbers appear below it. Change one control, then run again.', short: own ? () => own.short(runWord(own.word)) : () => 'Press ' + runWord() + '. The numbers appear below.' });
    return steps;
  }
  const tourText = (s, tight) => { const t = tight && s.short ? s.short : s.text; return typeof t === 'function' ? t() : t; };
  function tourBuild() {
    const card = T.card = h('div', { class: 'tour-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-title', 'aria-describedby': 'tour-text', id: 'tour-card', tabindex: '-1' });
    T.hole = h('div', { class: 'tour-hole', 'aria-hidden': 'true' });
    T.scrim = h('div', { class: 'tour-scrim', 'aria-hidden': 'true' });
    T.el = h('div', { class: 'tour', id: 'tour' }, T.scrim, T.hole, card);
    card.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') return;       // the document listener (tourKey) leaves the tour from any card, with the focus anywhere
      if ((ev.key === 'ArrowRight' || (ev.key === 'Enter' && ev.target === card)) && !T.steps[T.i].final && T.i < T.steps.length - 1) { ev.preventDefault(); tourGo(T.i + 1); }
      else if (ev.key === 'ArrowLeft' && T.i > 0) { ev.preventDefault(); tourGo(T.i - 1); }
      else if (ev.key === 'Tab') { const f = Array.from(card.querySelectorAll('button, a[href]')); if (!f.length || T.steps[T.i].final) return; const a = f[0], z = f[f.length - 1]; if (ev.shiftKey && document.activeElement === a) { ev.preventDefault(); z.focus(); } else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); } }
    });
  }
  // The keys that act from anywhere while the tour is open. Escape leaves from any card. On the last card the focus is on Run, outside
  // the card, so the card's own keys are carried here: Tab goes round Run, Back and Skip (never out to the dimmed page behind the
  // scrim) and the left arrow on Run is Back.
  function tourKey(ev) {
    if (!T.open || document.querySelector('dialog[open]')) return;      // a dialog opened over the tour (search, the keys) has its own keys
    if (ev.key === 'Escape' && !ev.defaultPrevented) { ev.preventDefault(); ev.stopPropagation(); tourEnd(); return; }
    const s = T.steps[T.i]; if (!s || !s.final || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const run = T.watch.length ? T.watch[0].e : null, a = document.activeElement;
    if (ev.key === 'ArrowLeft' && T.i > 0 && run && a === run) { ev.preventDefault(); tourGo(T.i - 1); return; }
    if (ev.key === 'Tab') {
      const ring = [run].concat(Array.from(T.card.querySelectorAll('button, a[href]'))).filter(Boolean), at = ring.indexOf(a);
      if (!ring.length) return;
      ev.preventDefault();
      const to = at < 0 ? ring[0] : ring[(at + (ev.shiftKey ? ring.length - 1 : 1)) % ring.length];
      try { to.focus({ preventScroll: true }); } catch (e) { to.focus(); }
    }
  }
  function tourPlace() {
    T.raf = 0;
    if (!T.open) return;
    const s = T.steps[T.i], vw = window.innerWidth || 1280, vh = window.innerHeight || 800, card = T.card, tx = card.querySelector('#tour-text');
    const sel = s && s.target ? (typeof s.target === 'function' ? s.target() : s.target) : null, el = sel ? visibleEl(sel) : null;
    let r = null; if (el) { try { r = el.getBoundingClientRect(); } catch (e) { r = null; } }
    const pad = 6, M = 12, g = 14, cw = Math.min(360, vw - 2 * M);
    const tight = on => { card.classList.toggle('is-tight', !!on); if (tx && s) { const t = tourText(s, !!on); if (tx.textContent !== t) tx.textContent = t; } };
    card.style.width = cw + 'px'; card.style.maxHeight = ''; tight(false);
    if (r && r.width > 0) {
      const L = Math.max(0, r.left - pad), Tt = Math.max(0, r.top - pad), R = Math.min(vw, r.right + pad), B = Math.min(vh, r.bottom + pad);
      T.hole.hidden = false; T.el.classList.add('has-hole');
      T.hole.style.left = L + 'px'; T.hole.style.top = Tt + 'px'; T.hole.style.width = Math.max(0, R - L) + 'px'; T.hole.style.height = Math.max(0, B - Tt) + 'px';
      // the dimmed layer has the hole cut out of it (one even dim from edge to edge, no huge shadow to be clipped), and on the last
      // card the page under it is live, so a press on Run goes through the hole to the button
      T.scrim.style.clipPath = 'polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ' + L + 'px ' + Tt + 'px, ' + L + 'px ' + B + 'px, ' + R + 'px ' + B + 'px, ' + R + 'px ' + Tt + 'px, ' + L + 'px ' + Tt + 'px)';
      const sB = vh - B - g - M, sT = Tt - g - M, sR = vw - R - g - M, sL = L - g - M, clampX = x => Math.max(M, Math.min(vw - cw - M, x));
      const side = ch => ch <= sB ? 'b' : ch <= sT ? 't' : (sR >= cw && ch <= vh - 2 * M) ? 'r' : (sL >= cw && ch <= vh - 2 * M) ? 'l' : '';
      let ch = card.offsetHeight || 220, at = side(ch);
      if (!at) {      // no room beside the hole: the short form, and failing that the larger side, the card scrolling inside it
        tight(true); ch = card.offsetHeight || 120; at = side(ch);
        if (!at) { at = sB >= sT ? 'b' : 't'; const room = Math.max(72, at === 'b' ? sB : sT); if (ch > room) { card.style.maxHeight = room + 'px'; ch = room; } }
      }
      const clampY = y => Math.max(M, Math.min(vh - ch - M, y));
      let left, top;
      if (at === 'b') { top = B + g; left = clampX(L); } else if (at === 't') { top = Math.max(M, Tt - g - ch); left = clampX(L); }
      else if (at === 'r') { left = R + g; top = clampY(Tt); } else { left = L - g - cw; top = clampY(Tt); }
      card.style.left = Math.round(left) + 'px'; card.style.top = Math.round(top) + 'px';
    } else {
      T.hole.hidden = true; T.el.classList.remove('has-hole'); T.scrim.style.clipPath = '';
      if (card.offsetHeight > vh - 2 * M) tight(true);
      card.style.left = Math.round((vw - cw) / 2) + 'px'; card.style.top = Math.round(Math.max(M, (vh - (card.offsetHeight || 240)) / 2)) + 'px';
    }
  }
  const tourSoon = () => { if (T.open && !T.raf) T.raf = requestAnimationFrame(tourPlace); };
  // the window or the layout changed (a phone turned, a window resized, the page's tier changed): place again, then once more when
  // the layout has settled; on the last card the Run may now be another button (the toolbar's, the bottom bar's), so it is looked for again
  function tourLayout() {
    T.settle = 0;
    if (!T.open || T.going) return;
    const s = T.steps[T.i]; if (!s) return;
    if (s.final) {
      const sel = typeof s.target === 'function' ? s.target() : s.target, run = sel ? visibleEl(sel) : null, cur = T.watch.length ? T.watch[0].e : null;
      if (run !== cur) {
        const a = document.activeElement, mine = !a || a === document.body || a === document.documentElement || (cur && cur.contains(a)) || !a.getClientRects().length || a.disabled;
        tourWatchRun(run);
        if (run && mine) { try { run.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      }
    }
    tourPlace();
  }
  function tourResized() {
    if (!T.open) return;
    tourSoon(); clearTimeout(T.settle);
    T.settle = setTimeout(() => { tourLayout(); T.settle = setTimeout(tourLayout, 450); }, 200);
  }
  // the page changed under the tour (a link, a key such as g h, the browser's Back) and the tour did not ask for it: it ends, and the
  // new page's own heading takes the focus
  function tourHash() {
    if (!T.open || T.going) return;
    const s = T.steps[T.i];
    if (!s || BL.route().name !== s.route) tourEnd({ keepFocus: true });
  }
  // the page is inert behind every card but the last; on the last it is live and the card is not modal
  function tourInert(on) {
    const shell = BL.$('shell'), side = BL.$('side');
    if (on) { if (shell) shell.setAttribute('inert', ''); if (side) side.setAttribute('inert', ''); }
    else { if (shell) shell.removeAttribute('inert'); if (side && !(BL.ui.drawer && drawerMode() && !BL.ui.drawer.isOpen())) side.removeAttribute('inert'); }
  }
  // the last card watches Run, and the page's own primary button too (Ctrl+Enter presses that one, which at a phone's width is not
  // the bottom bar's Run), and describes Run by the card's words so a screen reader hears them with the button
  function tourWatchRun(el) {
    tourUnwatch();
    if (!el) return;
    const els = [el];
    try { const I = BL.ui.workbenchNow(), p = I && I.primary && I.primary(); if (p && p !== el && p.isConnected) els.push(p); } catch (e) { /* the target alone */ }
    T.onRun = () => { T.pressed = true; setTimeout(tourEnd, 0); };       // the button's own handler runs first (capture on the element, then bubble), then the tour ends
    T.watch = els.map((e, k) => ({ e: e, d: k === 0 ? e.getAttribute('aria-describedby') : null }));
    els.forEach(e => e.addEventListener('click', T.onRun));
    const d = T.watch[0].d; el.setAttribute('aria-describedby', (d ? d + ' ' : '') + 'tour-text');
  }
  function tourUnwatch() {
    for (const w of T.watch) {
      if (T.onRun) w.e.removeEventListener('click', T.onRun);
      if (w.d === undefined || w.d === null) { if (w === T.watch[0]) w.e.removeAttribute('aria-describedby'); } else w.e.setAttribute('aria-describedby', w.d);
    }
    T.watch = []; T.onRun = null;
  }
  function tourDraw() {
    const s = T.steps[T.i], n = T.steps.length, card = T.card, inCard = card.contains(document.activeElement);
    BL.clear(card); card.style.visibility = '';
    const dots = h('div', { class: 'tour-dots', 'aria-hidden': 'true' }, T.steps.map((x, k) => h('i', { class: k === T.i ? 'on' : k < T.i ? 'past' : null })));
    card.appendChild(h('div', { class: 'tour-top' }, h('span', { class: 'tour-step', text: 'Step ' + (T.i + 1) + ' of ' + n }), dots));
    card.appendChild(h('h2', { class: 'tour-title', id: 'tour-title', text: s.title }));
    card.appendChild(h('p', { class: 'tour-text', id: 'tour-text', text: tourText(s, false) }));
    const row = h('div', { class: 'tour-row' });
    if (s.final) {
      if (T.i > 0) row.appendChild(BL.ui.button({ id: 'tour-back', label: 'Back', kind: 'quiet', onClick: () => tourGo(T.i - 1) }));
      row.appendChild(h('span', { class: 'grow' }));
      row.appendChild(BL.ui.button({ id: 'tour-skip', label: 'Skip the tour', kind: 'quiet', size: 'small', onClick: () => tourEnd() }));
    } else if (T.i === n - 1) {       // the last card when no Run closes the tour
      row.appendChild(BL.ui.button({ id: 'tour-done', label: 'Done', kind: 'primary', onClick: () => tourEnd() }));
      if (T.i > 0) row.appendChild(BL.ui.button({ id: 'tour-back', label: 'Back', kind: 'quiet', onClick: () => tourGo(T.i - 1) }));
    } else {
      row.appendChild(BL.ui.button({ id: 'tour-next', label: 'Next', kind: 'primary', icon: 'arrow-right', onClick: () => tourGo(T.i + 1) }));
      if (T.i > 0) row.appendChild(BL.ui.button({ id: 'tour-back', label: 'Back', kind: 'quiet', onClick: () => tourGo(T.i - 1) }));
      row.appendChild(h('span', { class: 'grow' }));
      row.appendChild(BL.ui.button({ id: 'tour-skip', label: 'Skip the tour', kind: 'quiet', size: 'small', onClick: () => tourEnd() }));
    }
    card.appendChild(row);
    card.setAttribute('aria-modal', s.final ? 'false' : 'true');
    tourInert(!s.final);
    T.el.classList.toggle('is-live', !!s.final);
    tourPlace();
    let f = card.querySelector('.btn.primary') || card;
    if (s.final) {
      const sel = typeof s.target === 'function' ? s.target() : s.target, run = sel ? visibleEl(sel) : null;
      if (run) { f = run; tourWatchRun(run); }
      // the focus leaves the card for Run, so the step is said here, with how to leave; the card's text is Run's description, so it is
      // heard with the button (and said here when there is no Run in sight)
      try { BL.ui.announce('Step ' + (T.i + 1) + ' of ' + n + '. ' + s.title + '. ' + (run ? '' : tourText(s, false) + ' ') + 'Press Escape to leave the tour.'); } catch (e) { /* the card is on screen */ }
    } else {
      tourUnwatch();
      // from card to card the focus stays inside the one dialog, whose new name and text a screen reader does not read by itself
      if (inCard) { try { BL.ui.announce('Step ' + (T.i + 1) + ' of ' + n + '. ' + s.title + '. ' + tourText(s, false)); } catch (e) { /* the card is on screen */ } }
    }
    try { f.focus({ preventScroll: true }); } catch (e) { try { f.focus(); } catch (e2) { /* ignore */ } }
  }
  // a last card with no Run to press (a lab with nothing to run) is left out: the tour then ends on the card before it, with Done
  function dropFinal() { if (T.steps.length > 1 && T.steps[T.steps.length - 1].final) T.steps.pop(); }
  function tourGo(k) {
    if (!T.open) return;
    k = Math.max(0, Math.min(T.steps.length - 1, k));
    let s = T.steps[k];
    if (s.final && s.when && BL.route().name === s.route && !s.when()) { dropFinal(); k = Math.min(k, T.steps.length - 1); s = T.steps[k]; }
    T.i = k;
    clearInterval(T.wait); tourUnwatch();
    if (s.route && (BL.route().name !== s.route || (s.go && s.go !== s.route && location.hash.replace(/^#/, '') !== s.go))) {
      T.card.style.visibility = 'hidden'; T.hole.hidden = true; T.el.classList.remove('has-hole'); T.scrim.style.clipPath = '';     // nothing stale while the page opens
      tourInert(true);
      T.going = true;      // the page change is the tour's own
      BL.go(s.go || s.route);
      let tries = 0;
      T.wait = setInterval(() => {
        tries++;
        const cur = T.steps[T.i], sel = cur && cur.target ? (typeof cur.target === 'function' ? cur.target() : cur.target) : null;
        if ((sel && visibleEl(sel)) || tries > 40) {
          clearInterval(T.wait);
          if (cur.final && cur.when && !cur.when()) { dropFinal(); T.i = T.steps.length - 1; }
          tourShow();
        }
      }, 50);
      return;
    }
    tourShow();
  }
  function tourShow() {
    T.going = false;
    const s = T.steps[T.i], sel = s.target ? (typeof s.target === 'function' ? s.target() : s.target) : null, el = sel ? visibleEl(sel) : null;
    if (el && el.scrollIntoView) { try { const r = el.getBoundingClientRect(), vh = window.innerHeight || 800; if (r.top < 60 || r.bottom > vh - 40) el.scrollIntoView({ block: r.height > vh * 0.6 ? 'start' : 'center', behavior: 'auto' }); } catch (e) { /* ignore */ } }
    tourDraw();
  }
  function tourStart() {
    if (T.open) return BL.ui.tour;
    if (BL.ui.drawer && BL.ui.drawer.isOpen()) BL.ui.drawer.close();
    if (!T.el) tourBuild();
    T.steps = tourSteps(); T.i = 0; T.open = true; T.pressed = false; T.going = false; T.prev = document.activeElement;
    document.body.appendChild(T.el);
    tourInert(true);
    document.documentElement.classList.add('tour-on');
    window.addEventListener('resize', tourResized); window.addEventListener('scroll', tourSoon, true);
    window.addEventListener('hashchange', tourHash); window.addEventListener('popstate', tourHash);
    document.addEventListener('keydown', tourKey, true);
    try { const v = BL.$('view'); if (window.ResizeObserver && v) { T.ro = new ResizeObserver(tourResized); T.ro.observe(v); } } catch (e) { T.ro = null; }
    tourGo(0);
    return BL.ui.tour;
  }
  // where the focus ends up when the tour ends: after a press on Run it stays on Run, unless that button is now held (a scan that has
  // started disables it, and the browser then drops the focus to the page); then, and on any other way out, it goes to where the tour was
  // started from if that is still there, else to the page's heading. Looked at again a moment later, as the browser drops it late.
  function tourFocusLost(a) { return !a || a === document.body || a === document.documentElement || !a.isConnected || a.disabled || !!a.closest('[hidden], [inert]') || !a.getClientRects().length; }
  function tourToHeading() {
    const h1 = document.querySelector('#view h1');
    if (h1) { try { if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  function tourEnd(opt) {
    if (!T.open) return;
    const keepFocus = !!(opt && opt.keepFocus);
    T.open = false; T.going = false; clearInterval(T.wait); clearTimeout(T.settle); T.settle = 0; if (T.raf) cancelAnimationFrame(T.raf); T.raf = 0; tourUnwatch();
    if (T.ro) { try { T.ro.disconnect(); } catch (e) { /* ignore */ } T.ro = null; }
    T.el.remove(); T.el.classList.remove('is-live'); T.scrim.style.clipPath = '';
    tourInert(false);
    document.documentElement.classList.remove('tour-on');
    window.removeEventListener('resize', tourResized); window.removeEventListener('scroll', tourSoon, true);
    window.removeEventListener('hashchange', tourHash); window.removeEventListener('popstate', tourHash);
    document.removeEventListener('keydown', tourKey, true);
    BL.store.set('tourDone', true);
    if (keepFocus) return;      // the page that opened has its own focus
    const a = document.activeElement, pressed = !!T.pressed; T.pressed = false;
    if (!(pressed && !tourFocusLost(a) && !T.el.contains(a))) {
      const back = !pressed && T.prev && T.prev.isConnected && T.prev !== document.body && !T.prev.closest('[hidden], [inert]') && !T.prev.disabled ? T.prev : null;
      if (back && back.focus) { try { back.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      if (tourFocusLost(document.activeElement)) tourToHeading();
    }
    const again = () => { if (!T.open && tourFocusLost(document.activeElement)) tourToHeading(); };
    requestAnimationFrame(() => requestAnimationFrame(again)); setTimeout(again, 400); setTimeout(again, 1500);
  }
  BL.ui.tour = { start: tourStart, end: tourEnd, isOpen: () => T.open, next: () => tourGo(T.i + 1), back: () => tourGo(T.i - 1), step: () => T.i, steps: () => T.steps.slice() };
  // Escape also dismisses the newest problem message when no menu, sheet or dialog is open (core.js listens; this is the line of the keys sheet)
  if (BL.ui.keys && BL.ui.keys.describe) BL.ui.keys.describe({ id: 'toast-escape', keys: ['Escape'], label: 'Dismiss a problem message when nothing else is open', where: 'Everywhere', global: true });
  BL.ui.keys = { open: openKeys, close: () => { if (keysModal) keysModal.close(); }, isOpen: () => !!(keysModal && keysModal.isOpen) };
  // the help menu: in the top bar (and in the navigation footer on a phone)
  const helpItems = () => [{ label: 'Take the tour', sub: 'Four steps: the menu, display settings, set-ups and your first run', onSelect: () => setTimeout(tourStart, 0) },
    { label: 'Keyboard shortcuts', sub: 'Or press ? on any page', onSelect: () => setTimeout(openKeys, 0) },
    BL.views.missions ? { label: 'Missions', sub: 'Every mission, with your stars', href: '#missions' } : null,
    BL.views.about ? { label: 'About this program and its limits', href: '#about' } : null,
    BL.views.about ? { label: 'Your progress file', sub: 'Save, move or hand in what you have done', href: '#about-progress' } : null].filter(Boolean);
  function helpButtons() {
    const tools = BL.$('top-tools');
    if (tools && !BL.$('top-help')) {
      // help stays in one place: before Display (and the theme) in the top bar from 640 px, on every page
      const b = h('button', { type: 'button', class: 'top-btn', id: 'top-help', 'data-short': 'Help', 'aria-label': 'Help: the tour and keyboard shortcuts', title: 'Help: the tour and keyboard shortcuts' }, BL.ui.icon('help'));
      tools.insertBefore(b, BL.$('top-display') || BL.$('top-theme') || null); BL.ui.menu(b, { id: 'help-menu', label: 'Help', title: 'Help', items: helpItems });
    }
  }
  // the tour's dim is one layer with the hole cut out of it; on the last card the page is live, so the tour's own box lets a press
  // through and only the dimmed part and the card take one.
  BL.addStyle('tour-live', `
    #tour .tour-scrim { background: var(--overlay); }
    #tour .tour-hole { box-shadow: 0 0 0 2px var(--accent), 0 0 0 calc(2px + var(--sp-1)) color-mix(in srgb, var(--accent) 25%, transparent); }
    #tour.is-live { pointer-events: none; }
    #tour.is-live .tour-scrim, #tour.is-live .tour-card { pointer-events: auto; }
    /* a window too small for the card beside its hole: the short form (no step count, one line, smaller room), which scrolls inside the
       larger side when even that does not fit */
    .tour-card.is-tight { gap: var(--sp-1); padding: var(--sp-2) var(--sp-3); }
    .tour-card.is-tight .tour-top { display: none; }
    .tour-card.is-tight .tour-title { font-size: var(--t-m); }
    .tour-card.is-tight .tour-text { font-size: var(--t-s); line-height: 1.35; }
    @media (forced-colors: active) { #tour .tour-hole { outline: 3px solid Highlight; outline-offset: 0; } }
  `);
  BL.addStyle('help', `
    @media (max-width: 639.98px) { #top-help { display: none; } }
    .side-foot .side-help { display: none; } @media (max-width: 639.98px) { .side-foot .side-help { display: inline-flex; align-self: flex-start; } }
  `);

  // Files that did not load (the build runs each file on its own, so the rest of the program starts): one line above every
  // page, naming them, until the trainee hides it. BL.loadErrors keeps the details for the About page.
  function loadNotice() {
    const errs = BL.loadErrors || [];
    if (!errs.length || BL.$('load-warn')) return;
    const box = h('div', { class: 'callout warn save-warn', id: 'load-warn', role: 'alert' },
      h('p', null, h('b', { text: errs.length === 1 ? 'One part of the program did not load. ' : errs.length + ' parts of the program did not load. ' }),
        'What they hold may be missing; the rest of the program works. Parts: ' + errs.map(e => e.file).join(', ') + ' (first error: ' + String(errs[0].message || '').slice(0, 140) + ').'),
      h('button', { type: 'button', class: 'btn small quiet', id: 'load-warn-close', text: 'Hide this', on: { click: () => { box.hidden = true; } } }));
    const shell = BL.$('shell'), view = BL.$('view');
    if (shell && view && view.parentNode === shell) shell.insertBefore(box, view); else document.body.appendChild(box);
  }

  window.Beamline = BL;
  BL.start();
  helpButtons();
  meta();
  try { loadNotice(); } catch (e) { console.error(e); }
})();
