/* Beamline Lab: the bottom bar for phones and tablets (nav#tabbar). One Run under the thumb.
   It shows below 1024 px of window width when the window is at least 480 px high, and not in the full window or while a page
   shows its own action bar (BL.ui.actionbar). While it shows: html[data-tabbar="on"], and --tab-h on <html> is its measured
   height (56 px and the safe area at least; it grows with the text); --tab-h is 0px while it is hidden.
   Pages:  #tab-home, #tab-labs, #tab-next (the Continue target, in the accent), #tab-search, #tab-menu.
   A lab:  #tab-controls, #tab-setups, #tab-run, #tab-results, #tab-menu. Menu keeps its place at the end in both.
   #tab-run is driven by the event bl:workbench ({ id, wb, primary, busy, leaving }) alone. Where the primary is a run (its icon
   is play, scan or stop, and it is no link) it reads "Run", or "Stop" while busy (the event's busy, or a primary the lab has
   relabelled "Stop" itself, as the bench does); its name adds the primary button's own label; it is aria-disabled while the
   primary is (wb.busy sets that unless the Run has become a live Stop); a press presses wb.primary() (else the event's primary), after bringing the stage into view if it is out of sight. A primary that
   runs nothing (it loads a file, or changes one thing) lends the key its own icon and the short word it carries in data-short
   (at most nine letters: "Load"); with no such word, and in a lab with no primary, there are four keys and no Run
   (body[data-norun]), and the toolbar's button keeps its words. Set-ups keeps its slot in
   every lab: the switcher (found in the workbench's own head), else a set-up select of the head, else an empty slot (data-void),
   so Run stays in the middle and Menu at the end; focus comes back to Set-ups when the switcher's list closes. Results carries the
   place marker (data-here) while the read-outs are in view. The toolbar's own primary turns quiet and icon-only
   (92-phonebar.css): one accent Run a screen.
   Also here: BL.ui.actionbar(el) lets a page put its own bar (the quiz's Check and Next) in the bar's place.
   Published: BL.ui.tabbar = { el, shown(), mode(), refresh(), onControls } and BL.ui.actionbar(el) -> { off() }. */
(function () {
  'use strict';
  const BL = window.BL; if (!BL || !BL.ui) return;
  const ui = BL.ui, h = BL.h, $ = id => document.getElementById(id), root = document.documentElement;
  const BAR_MQ = '(max-width: 1023.98px) and (min-height: 480px)';
  const mq = q => { try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return false; } };

  // ---------------------------------------------------------------- state
  const S = { el: null, keys: {}, mode: '', shown: false, evt: null, primary: null, pObs: null, wbObs: null, wbFor: '', hereObs: null, fillObs: null, hereFor: null, action: null, ro: null, built: false };

  // one key of the bar: an icon over one word, and words for speech only after it (".sr")
  function key(id, icon, word, o) {
    o = o || {};
    const tag = o.href ? 'a' : 'button';
    const ic = h('span', { class: 'tab-ic', 'aria-hidden': 'true' }, ui.icon(icon, { size: 22 }));
    const w = h('span', { class: 'tab-word', text: word }), more = h('span', { class: 'sr tab-more' });
    const el = h(tag, { class: 'tab' + (o.cls ? ' ' + o.cls : ''), id: 'tab-' + id, href: o.href || null, type: o.href ? null : 'button', hidden: true },
      h('span', { class: 'tab-key' }, ic, w), more);
    el.icon = name => { if (ic.firstChild && ic.firstChild.getAttribute('data-icon') === name) return; BL.clear(ic); ic.appendChild(ui.icon(name, { size: 22 }) || ui.icon('arrow-right', { size: 22 })); };
    el.word = t => { if (w.textContent !== t) w.textContent = t; };
    el.more = t => { t = t ? ': ' + t : ''; if (more.textContent !== t) more.textContent = t; };
    if (o.onClick) el.addEventListener('click', ev => o.onClick(ev, el));
    return el;
  }
  function build() {
    const nav = $('tabbar'); if (!nav || S.built) return !!nav;
    S.built = true; S.el = nav;
    nav.setAttribute('aria-label', 'Quick actions');
    BL.clear(nav);
    const K = S.keys;
    K.home = key('home', 'home', 'Home', { href: '#home' });
    K.labs = key('labs', 'labs', 'Labs', { href: '#labs' });
    K.next = key('next', 'next', 'Next', { href: '#home', cls: 'tab-next' });
    K.search = key('search', 'search', 'Search', { onClick: () => { try { ui.palette.open(); } catch (e) { console.error(e); } } });
    K.search.setAttribute('aria-haspopup', 'dialog');
    K.controls = key('controls', 'controls', 'Controls', { onClick: pressControls });
    K.setups = key('setups', 'layers', 'Set-ups', { onClick: pressSetups });
    K.run = key('run', 'play', 'Run', { cls: 'tab-run', onClick: pressRun });
    K.results = key('results', 'results', 'Results', { onClick: pressResults });
    K.menu = key('menu', 'menu', 'Menu', { onClick: (ev, el) => { if (ui.drawer && ui.drawer.open) ui.drawer.open(el); paintMenu(); } });
    K.menu.setAttribute('aria-expanded', 'false');
    for (const k of ['home', 'labs', 'next', 'search', 'controls', 'setups', 'run', 'results', 'menu']) nav.appendChild(K[k]);
    // the drawer's state on Menu: the drawer is #side with class is-open
    const side = $('side');
    try { if (side && window.MutationObserver) new MutationObserver(paintMenu).observe(side, { attributes: true, attributeFilter: ['class'] }); } catch (e) { /* painted on each press */ }
    try { if (window.ResizeObserver) { S.ro = new ResizeObserver(measure); S.ro.observe(nav); } } catch (e) { S.ro = null; }
    return true;
  }
  function paintMenu() {
    const m = S.keys.menu, side = $('side'); if (!m) return;
    const open = !!(ui.drawer && ui.drawer.isOpen && ui.drawer.isOpen());
    m.setAttribute('aria-expanded', String(open));
    if (side) m.setAttribute('aria-controls', 'side'); else m.removeAttribute('aria-controls');
  }

  // ---------------------------------------------------------------- the height: --tab-h is what the bar (or a page's action bar) covers
  function measure() {
    let px = 0;
    const a = S.action;
    if (a && a.isConnected && root.hasAttribute('data-actionbar')) { const b = a.getBoundingClientRect(); px = b.height > 0 ? Math.ceil(b.height) : 0; }
    else if (S.shown && S.el) { const b = S.el.getBoundingClientRect(); px = b.height > 0 ? Math.ceil(b.height) : 0; }
    const v = px ? px + 'px' : '';
    if ((root.style.getPropertyValue('--tab-h') || '') !== v) { if (v) root.style.setProperty('--tab-h', v); else root.style.removeProperty('--tab-h'); }
  }

  // ---------------------------------------------------------------- which keys show
  const inLab = () => !!(S.evt && !S.evt.leaving) || root.getAttribute('data-page') === 'simulator';
  const wbId = () => { if (S.evt && !S.evt.leaving && S.evt.wb) return String(S.evt.wb); const I = ui.workbenchNow && ui.workbenchNow(); return I && I.wbId ? String(I.wbId) : ''; };
  const primaryNow = () => {
    const I = ui.workbenchNow && ui.workbenchNow();
    let p = null; try { p = I && I.primary ? I.primary() : null; } catch (e) { p = null; }
    if (p && p.isConnected !== false) return p;
    const q = S.evt && !S.evt.leaving ? S.evt.primary : null;
    return q && q.isConnected !== false ? q : null;
  };
  const shownEl = el => !!el && el.isConnected !== false && !el.hidden && !(el.closest && el.closest('[hidden]')) && el.getClientRects().length > 0;
  function wanted() {
    return !BL.desktop && mq(BAR_MQ) && root.getAttribute('data-focus') !== 'stage' && !root.hasAttribute('data-actionbar');
  }
  function refresh() {
    if (!build()) return;
    const on = wanted();
    if (on !== S.shown) {
      S.shown = on;
      S.el.hidden = !on;
      if (on) root.setAttribute('data-tabbar', 'on'); else root.removeAttribute('data-tabbar');
    }
    const lab = inLab(), K = S.keys;
    S.mode = lab ? 'lab' : 'pages';
    for (const k of ['home', 'labs', 'next', 'search']) K[k].hidden = lab;
    for (const k of ['controls', 'results']) K[k].hidden = !lab;
    K.menu.hidden = false;
    if (lab) paintLab(); else { K.setups.hidden = true; K.run.hidden = true; document.body.removeAttribute('data-norun'); paintPages(); }
    paintMenu();
    measure();
  }
  function paintPages() {
    const K = S.keys, r = BL.route ? BL.route() : { name: '' }, n = r.name || '';
    const cur = (el, on) => { if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); };
    cur(K.home, n === 'home' && !r.arg);
    cur(K.labs, n === 'labs');
    cur(K.search, n === 'search');
    // Next: where Continue in the sidebar goes (Start before anything was opened)
    const row = $('nav-resume');
    let href = row && row.getAttribute('href'), name = '';
    if (row) { const lab = String(row.getAttribute('aria-label') || '').replace(/^[^:]*:\s*/, ''); name = lab; }
    if (!href) { let res = null; try { res = BL.resume ? BL.resume() : null; } catch (e) { res = null; } if (res) { href = '#' + res.r; name = res.name; } }
    if (!href) { href = '#labs'; name = 'All labs'; }
    if (K.next.getAttribute('href') !== href) K.next.setAttribute('href', href);
    K.next.more(name);
  }
  // what Controls opens: the dock while it holds something (the kit's sheet, else the dock in the page); else the controls a page
  // put beside the frame (a page that takes only the workbench's head and dock: detectors, qa), the first brought into view
  // with the focus; else the controls a page keeps in its analysis (imaging), a select or a slider first; else, with a workbench
  // in the page, nothing, and the key is not offered (data-void: Run keeps the middle)
  const CTL = 'select, input:not([type="hidden"]), textarea, [role="radio"], [role="slider"], [role="switch"], [role="checkbox"], [role="spinbutton"]';
  const FRAME = '.wb-head, .wb-guide, .wb-main, .wb-wide, .wb-about, .wb-toolbar, .ms-dock, header, #tabbar';
  const textBox = e => e.tagName === 'INPUT' && /^(text|number|search|email|tel|url|password|)$/i.test(e.getAttribute('type') || '');
  function pageControl(id) {
    const I = ui.workbenchNow && ui.workbenchNow(), head = I && I.wb && I.wb.head;
    const host = head && head.isConnected ? (head.closest('.wrap') || $('view')) : (id && $(id)) || null;
    if (!host) return null;
    const all = Array.from(host.querySelectorAll(CTL)).filter(e => shownEl(e) && !e.disabled && !(e.closest && e.closest(FRAME)));
    if (!all.length) return null;
    const beside = all.filter(e => !(e.closest && e.closest('.wb-read'))), inRead = all.filter(e => beside.indexOf(e) < 0);
    // a choice before a text box (a box given the focus would raise a phone's keyboard); a radio stands for its group; in the
    // analysis a select or a slider before the image tools
    const list = beside.length ? beside : inRead;
    let c = (!beside.length ? list.find(e => e.tagName === 'SELECT' || (e.tagName === 'INPUT' && e.type === 'range') || e.getAttribute('role') === 'slider') : null) ||
      list.find(e => !textBox(e)) || list[0];
    const g = c.closest && c.closest('[role="radiogroup"]');
    if (g) c = g.querySelector('[aria-checked="true"]') || g.querySelector('[tabindex="0"]') || c;
    return c;
  }
  function ctlMode(id) {
    const body = id ? $(id + '-rail-body') : null;
    if (body && body.firstElementChild) return { kind: 'dock', body: body };
    const el = pageControl(id);
    if (el) return { kind: 'page', el: el };
    return ui.workbenchNow && ui.workbenchNow() ? null : { kind: 'none' };
  }
  function paintControls(id) {
    const K = S.keys, m = ctlMode(id);
    if (!m) { K.controls.setAttribute('data-void', ''); K.controls.removeAttribute('aria-expanded'); K.controls.removeAttribute('aria-controls'); return m; }
    K.controls.removeAttribute('data-void');
    if (m.kind === 'page') { K.controls.removeAttribute('aria-expanded'); K.controls.removeAttribute('aria-controls'); return m; }
    // Controls mirrors the dock's own toggle
    const tog = id ? $(id + '-rail-toggle') : null;
    K.controls.setAttribute('aria-expanded', String(!!tog && tog.getAttribute('aria-expanded') === 'true'));
    if (m.body) K.controls.setAttribute('aria-controls', m.body.id); else K.controls.removeAttribute('aria-controls');
    return m;
  }
  // the button that opens the lab's set-up list: by its usual id, else the one in the workbench's own head (a lab may name its switcher itself)
  function switcherOf(id) {
    const by = id ? $(id + '-presets-open') : null; if (by) return by;
    const I = ui.workbenchNow && ui.workbenchNow(), head = I && I.wb && I.wb.head;
    return head && head.isConnected && head.querySelector ? head.querySelector('.ui-chips-open') : null;
  }
  function paintLab() {
    const K = S.keys, id = wbId();
    // Controls: see ctlMode; Set-ups shows when the lab has a switcher
    const tog = id ? $(id + '-rail-toggle') : null, sw = switcherOf(id);
    paintControls(id);
    // Set-ups keeps its slot in every lab, so Run stays in the middle and Menu at the end: the switcher when there is one, else a
    // set-up select of the head (the bench's Experiment), else an empty slot (data-void: not seen, not reached, not read out)
    K.setups.hidden = false;
    const hasSw = !!(sw && shownEl(sw.closest('.ui-chips') || sw)), sel = hasSw ? null : headSelect(id);
    if (hasSw || sel) K.setups.removeAttribute('data-void'); else K.setups.setAttribute('data-void', '');
    if (hasSw) {
      const pop = sw.getAttribute('aria-haspopup');
      if (pop) K.setups.setAttribute('aria-haspopup', pop); else K.setups.removeAttribute('aria-haspopup');
      K.setups.setAttribute('aria-expanded', String(sw.getAttribute('aria-expanded') === 'true'));
      K.setups.more('');
    } else {
      K.setups.removeAttribute('aria-haspopup'); K.setups.removeAttribute('aria-expanded');
      K.setups.more(sel ? labelFor(sel) : '');
    }
    watchLab(id, tog, hasSw ? sw : null, id ? $(id + '-rail-body') : null);
    watchHere(id);
    paintRun();
  }
  // where the page is: Results carries the place marker (data-here, not aria-current: it is a place in the page, not a page)
  // while the read-outs stand in the middle half of the window, and only once they hold something: read-outs that a run fills
  // while they are already in view are marked at once
  function watchHere(id) {
    const strip = id ? $(id + '-tiles') : null;
    if (S.hereFor === strip) return;
    if (S.hereObs) { S.hereObs.disconnect(); S.hereObs = null; }
    if (S.fillObs) { S.fillObs.disconnect(); S.fillObs = null; }
    S.hereFor = strip; S.keys.results.removeAttribute('data-here');
    if (!strip || !window.IntersectionObserver) return;
    let inView = false;
    const paint = () => { if (inView && strip.firstElementChild !== null) S.keys.results.setAttribute('data-here', ''); else S.keys.results.removeAttribute('data-here'); };
    S.hereObs = new IntersectionObserver(es => { const e = es[es.length - 1]; inView = !!e && e.isIntersecting; paint(); }, { rootMargin: '-25% 0px -25% 0px' });
    S.hereObs.observe(strip);
    if (window.MutationObserver) { S.fillObs = new MutationObserver(paint); S.fillObs.observe(strip, { childList: true }); }
  }
  // the dock's toggle and the switcher change their own aria-expanded: the bar's keys follow
  // (a dock a lab fills later makes Controls live: its body's children are watched too)
  function watchLab(id, tog, sw, body) {
    if (S.wbFor === id + '|' + (tog ? 1 : 0) + (sw ? 1 : 0) + (body ? 1 : 0)) return;
    if (S.wbObs) { S.wbObs.disconnect(); S.wbObs = null; }
    S.wbFor = id + '|' + (tog ? 1 : 0) + (sw ? 1 : 0) + (body ? 1 : 0);
    if (!window.MutationObserver) return;
    S.wbObs = new MutationObserver(() => {
      if (S.mode !== 'lab') return;
      const K = S.keys;
      if (body) paintControls(id);
      else if (tog) K.controls.setAttribute('aria-expanded', String(tog.getAttribute('aria-expanded') === 'true'));
      if (sw && !K.setups.hasAttribute('data-void')) K.setups.setAttribute('aria-expanded', String(sw.getAttribute('aria-expanded') === 'true'));
      if (sw && sw.getAttribute('aria-expanded') !== 'true') setupsBack(sw);
    });
    for (const el of [tog, sw]) if (el) S.wbObs.observe(el, { attributes: true, attributeFilter: ['aria-expanded'] });
    if (body) S.wbObs.observe(body, { childList: true });
  }
  const labelOf = el => { if (!el) return ''; const l = el.querySelector && el.querySelector('.btn-label'); return String((l && l.textContent) || el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim(); };
  function paintRun() {
    const K = S.keys, p = primaryNow();
    if (p !== S.primary) watchPrimary(p);
    const what = p ? actOf(p) : null;
    S.runs = !!what && what.run;
    if (!what) { K.run.hidden = true; document.body.setAttribute('data-norun', ''); return; }
    document.body.removeAttribute('data-norun');
    K.run.hidden = false;
    // busy: the event says so, or the lab has turned its Run into a Stop itself (bench: setLabel('Stop'))
    const own = labelOf(p), busy = what.run && (!!(S.evt && !S.evt.leaving && S.evt.busy) || /^stop\b/i.test(own));
    const word = busy ? 'Stop' : what.word;
    K.run.word(word); K.run.icon(busy ? 'stop' : what.icon);
    K.run.more(own && own.toLowerCase() !== word.toLowerCase() ? own : '');
    if (busy) K.run.setAttribute('aria-busy', 'true'); else K.run.removeAttribute('aria-busy');
    const off = !!p.disabled || p.getAttribute('aria-disabled') === 'true';
    if (off) K.run.setAttribute('aria-disabled', 'true'); else K.run.removeAttribute('aria-disabled');
  }
  // What a primary does, for the bar's key: a run ("Run" with the play sign; "Pause" while something plays), another act under the
  // button's own icon and the short word in its data-short, or null (no key). A button with no icon is a run when its label says so.
  function actOf(p) {
    const ic = p.querySelector && p.querySelector('svg[data-icon]'), icon = ic ? ic.getAttribute('data-icon') : '', short = String(p.getAttribute('data-short') || '').trim();
    const link = p.tagName === 'A' && p.hasAttribute('href');
    if (short) return { run: false, word: short, icon: icon || 'arrow-right' };
    if (link) return null;
    if (icon === 'pause') return { run: true, word: 'Pause', icon: 'pause' };
    if (icon ? /^(play|scan|stop)$/.test(icon) : /^(run|stop|start|scan|play|calculate|measure)\b/i.test(labelOf(p))) return { run: true, word: 'Run', icon: 'play' };
    return null;
  }
  // the primary's own label, disabled state and class can change without an event (a lab renames its button while it scans)
  function watchPrimary(p) {
    if (S.pObs) { S.pObs.disconnect(); S.pObs = null; }
    S.primary = p;
    if (!p || !window.MutationObserver) return;
    S.pObs = new MutationObserver(() => { if (S.mode === 'lab') paintRun(); });
    S.pObs.observe(p, { attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'aria-label', 'class', 'data-short'], childList: true, subtree: true, characterData: true });
  }

  // ---------------------------------------------------------------- the lab's keys
  // Run: cause and effect share a view, so a Run pressed while the stage is out of sight (the trainee reading the analysis at
  // the foot) first brings the stage up under the top bar; the focus stays on the key. A Stop is pressed where it is.
  function pressRun(ev, el) {
    if (el.getAttribute('aria-disabled') === 'true') return;
    const p = primaryNow(); if (!p || p.disabled) return;
    const w = el.querySelector('.tab-word');
    if (!w || (S.runs && w.textContent === 'Run')) showStage();
    p.click();
  }
  const topEdge = () => { const t = document.querySelector('header.top'); if (!t || !t.getClientRects().length) return 0; const b = t.getBoundingClientRect(); return Math.max(0, b.bottom); };
  const footEdge = () => (window.innerHeight || 0) - (S.shown && S.el ? S.el.getBoundingClientRect().height : 0);
  function stageEl() {
    const id = wbId(); let st = id ? $(id + '-stage') : null;
    if (!st) { const I = ui.workbenchNow && ui.workbenchNow(); st = I && I.wb && I.wb.stageEl ? I.wb.stageEl : null; }
    return st && shownEl(st) ? st : null;
  }
  // the stage is in view when its toolbar is below the top bar and at least 240 px of it (all of it, if it is shorter, or as
  // much as the room between the bars) shows
  function stageSeen(st) {
    const b = st.getBoundingClientRect(), top = topEdge(), bot = footEdge();
    const tb = st.querySelector('.wb-toolbar'), tbOk = !tb || !tb.getClientRects().length || (tb.getBoundingClientRect().top >= top - 1 && tb.getBoundingClientRect().bottom <= bot + 1);
    const seen = Math.min(b.bottom, bot) - Math.max(b.top, top), want = Math.min(240, b.height, bot - top);
    return tbOk && seen >= want - 1;
  }
  function showStage() {
    const st = stageEl(); if (!st || stageSeen(st)) return;
    try { st.scrollIntoView({ block: 'start', behavior: 'auto' }); } catch (e) { /* the run still starts */ }
  }
  // in view: between the top bar and the bottom bar
  function inView(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const b = el.getBoundingClientRect(), top = document.querySelector('.top'), tb = top ? top.getBoundingClientRect().bottom : 0;
    const bot = (window.innerHeight || 0) - (S.shown && S.el ? S.el.getBoundingClientRect().height : 0);
    return b.height > 0 && b.top >= tb - 1 && b.top < bot - 24;
  }
  function bringTo(el) {
    try { el.scrollIntoView({ block: 'start', behavior: 'auto' }); } catch (e) { /* the focus still moves */ }
  }
  function focusTo(el) {
    if (!el) return false;
    if (!el.matches('a[href], button, input, select, textarea, [tabindex]')) el.setAttribute('tabindex', '-1');
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    bringTo(el);
    return document.activeElement === el;
  }
  // Controls: the dock opens (the Controls bar until the kit gives the compact sheet) and the focus goes to its toggle; a press
  // while it is open and in view folds it again
  function pressControls(ev, el) {
    if (el.hasAttribute('data-void')) return;
    const m = ctlMode(wbId());
    if (!m) { paintControls(wbId()); return; }
    if (m.kind === 'page') { focusTo(m.el); return; }      // the page's own controls: the first, in view, with the focus
    if (typeof S.onControls === 'function') { try { if (S.onControls(el) !== false) return; } catch (e) { console.error(e); } }
    const id = wbId(), tog = id ? $(id + '-rail-toggle') : null, rail = id ? $(id + '-rail') : null;
    if (!tog || !shownEl(tog)) { if (ui.regionTo && ui.regionTo('rail')) return; if (rail) focusTo(rail); return; }
    const open = tog.getAttribute('aria-expanded') === 'true';
    if (open && inView(tog)) { tog.click(); el.setAttribute('aria-expanded', 'false'); return; }
    if (!open) tog.click();
    focusTo(tog);
    el.setAttribute('aria-expanded', String(tog.getAttribute('aria-expanded') === 'true'));
  }
  // Set-ups: the switcher's own list opens. Below 560 px it is a sheet at the foot, so the page does not move; wider it drops
  // from the switcher's button, which is brought into view first. When the list closes (Escape, or a set-up picked) and the
  // focus is left on the switcher's button or nowhere, it comes back to #tab-setups, and the page goes back to where it was
  // if nothing was picked. With no switcher, a set-up select in the head (the bench's Experiment) takes the focus instead.
  function pressSetups(ev, el) {
    if (el.hasAttribute('data-void')) return;
    const id = wbId(), sw = switcherOf(id);
    if (!sw || !shownEl(sw.closest('.ui-chips') || sw)) {
      const sel = headSelect(id); if (!sel) return;
      focusTo(sel);
      try { if (sel.showPicker) sel.showPicker(); } catch (e) { /* the select has the focus: Space or a tap opens it */ }
      return;
    }
    if (sw.getAttribute('aria-expanded') === 'true') { sw.click(); return; }
    const x = window.scrollX, y = window.scrollY;
    if ((window.innerWidth || 0) >= 560 && !inView(sw)) bringTo(sw);
    S.back = { sw: sw, x: x, y: y, hash: location.hash };
    sw.click();
  }
  function setupsBack(sw) {
    const B = S.back; if (!B || B.sw !== sw) return;
    S.back = null;
    const back = () => {
      const a = document.activeElement, k = S.keys.setups;
      const lost = !a || a === document.body || a === document.documentElement || a === sw || !!(a.closest && a.closest('.ui-menu')) || a.isConnected === false;
      if (!lost || !k || !S.shown || k.hidden || k.hasAttribute('data-void')) return;
      // nothing picked: the page goes back to where it was (the switcher's button took the focus, and the page with it)
      if (location.hash === B.hash && (window.scrollY !== B.y || window.scrollX !== B.x)) { try { window.scrollTo(B.x, B.y); } catch (e) { /* the focus still comes back */ } }
      try { k.focus({ preventScroll: true }); } catch (e) { k.focus(); }
    };
    if (location.hash === B.hash) { setTimeout(back, 0); return; }
    // a set-up was picked: the page changes on the hashchange; the focus comes back once it has
    let done = false;
    const after = () => { if (done) return; done = true; window.removeEventListener('hashchange', after); setTimeout(back, 60); };
    window.addEventListener('hashchange', after);
    setTimeout(after, 400);
  }
  // a set-up select of the head: a select shown in the workbench's head (the bench's Experiment picker)
  function headSelect(id) {
    const st = id ? $(id + '-stage') : null, wbRoot = (id && $(id)) || (st && st.closest('.wb')) || $('view');
    const heads = wbRoot ? wbRoot.querySelectorAll('.wb-head select') : [];
    for (const s of heads) if (shownEl(s) && !s.disabled) return s;
    return null;
  }
  function labelFor(sel) {
    const l = sel.labels && sel.labels[0];
    return String((l && l.textContent) || sel.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
  }
  // Results: any open sheet folds, then the focus goes to the read-outs heading, brought into view
  function pressResults() {
    try { if (ui.layers && ui.layers.closeAll) ui.layers.closeAll('sheet'); } catch (e) { /* the focus still moves */ }
    // the heading of the read-outs, else the strip itself; with nothing in it yet, the analysis under it, else the stage
    const id = wbId(), laid = el => shownEl(el) && el.getClientRects().length > 0, full = el => laid(el) && !!el.firstElementChild;
    const head = id ? $(id + '-tiles-title') : null, strip = id ? $(id + '-tiles') : null;
    if (laid(head) || full(strip)) { focusTo(laid(head) ? head : strip); return; }
    const panels = id ? $(id + '-panels') : null, stage = id ? $(id + '-stage') : null;
    // the analysis by its heading ("Analysis", else the first heading laid out in it), never its bare box
    const ph = id ? $(id + '-panels-title') : null;
    const heading = full(panels) ? (laid(ph) ? ph : Array.from(panels.querySelectorAll('h2, h3, h4')).find(laid) || null) : null;
    const t = heading || (full(panels) ? panels : laid(stage) ? stage : null);
    if (t) focusTo(t); else if (ui.regionTo) ui.regionTo('stage');
    ui.announce('No read-outs yet. They appear after a run.');
  }

  // ---------------------------------------------------------------- a page's own action bar in the bar's place
  // BL.ui.actionbar(el): while el is in the page, html[data-actionbar="on"] hides the bottom bar and --tab-h holds el's height,
  // so the page keeps clear of it as it keeps clear of the bar. The bar itself (position, look) is the page's. Returns { off }.
  ui.actionbar = function (el) {
    if (!el) return { off: () => { } };
    S.action = el;
    root.setAttribute('data-actionbar', 'on');
    let ro = null;
    try { if (window.ResizeObserver) { ro = new ResizeObserver(measure); ro.observe(el); } } catch (e) { ro = null; }
    const off = () => { if (ro) { ro.disconnect(); ro = null; } if (S.action === el) { S.action = null; root.removeAttribute('data-actionbar'); refresh(); } };
    refresh();
    return { off: off };
  };

  // ---------------------------------------------------------------- wiring
  document.addEventListener('bl:workbench', ev => {
    const d = ev && ev.detail ? ev.detail : null;
    S.evt = d && !d.leaving ? d : null;
    if (d && d.leaving) watchPrimary(null);
    refresh();
  });
  let soon = 0;
  const later = () => { if (soon) return; soon = requestAnimationFrame(() => { soon = 0; if (S.action && !S.action.isConnected) { S.action = null; root.removeAttribute('data-actionbar'); } refresh(); }); };
  window.addEventListener('hashchange', () => setTimeout(later, 0));
  window.addEventListener('resize', later);
  try { const m = window.matchMedia(BAR_MQ); if (m && m.addEventListener) m.addEventListener('change', later); } catch (e) { /* the resize listener covers it */ }
  try { if (window.MutationObserver) new MutationObserver(later).observe(root, { attributes: true, attributeFilter: ['data-page', 'data-route', 'data-focus', 'data-actionbar'] }); } catch (e) { /* refreshed on each page change */ }
  // the sidebar is redrawn on each page change and pathway change: Next follows Continue
  const startAfter = () => { const nav = $('nav'); try { if (nav && window.MutationObserver) new MutationObserver(() => { if (S.mode === 'pages') later(); }).observe(nav, { childList: true }); } catch (e) { /* refreshed on each page change */ } refresh(); };
  const start0 = BL.start;
  BL.start = function () { const r = start0.apply(this, arguments); try { startAfter(); } catch (e) { console.error(e); } return r; };

  ui.tabbar = { get el() { return S.el; }, shown: () => S.shown, mode: () => S.mode, refresh: refresh, set onControls(fn) { S.onControls = fn; }, get onControls() { return S.onControls; } };
})();
