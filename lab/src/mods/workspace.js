// Shared instrument controls. These read presentation preferences and simulation state only.
(function () {
  'use strict';
  const BL = window.BL, ui = BL.ui, h = BL.h;
  const ns = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    return node;
  }
  // Three original pathway marks: a collimated treatment field, a CT gantry, and a survey chamber.
  ui.pathwayDrawing = function (role) {
    const figure = svg('svg', { viewBox: '0 0 230 74', class: 'lab-pathway-art', 'aria-hidden': 'true' });
    const path = (d, style = {}) => figure.appendChild(svg('path', Object.assign({ d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linejoin': 'round' }, style)));
    const datum = { opacity: .41, 'stroke-dasharray': '2 4' };
    path('M8 60H222M115 5V70', datum);
    if (role === 'romp') {
      path('M78 9L115 4 151 13 114 20ZM78 9V18L114 30 151 22V13M114 20V30M86 22V28L113 37 141 29V24');
      path('M105 34L84 59 113 67 151 57 122 34', { fill: 'currentColor', 'fill-opacity': .10 });
      path('M113 38V65M84 59L114 51 151 57', datum);
    } else if (role === 'dimp') {
      for (const [cx,cy,rx,ry] of [[111,33,30,27],[121,30,30,27],[111,33,17,16]]) figure.appendChild(svg('ellipse',{cx,cy,rx,ry,fill:'none',stroke:'currentColor','stroke-width':1.4}));
      path('M89 53L86 63H131L139 51M111 40L170 50 161 55 104 43ZM160 55V62L171 59V50');
    } else {
      path('M70 42L120 27Q126 25 129 31L131 37Q133 43 127 45L78 60ZM72 42Q80 43 81 52L78 60M116 29Q125 30 127 45M130 35C145 29 144 58 155 51');
      path('M150 23L174 16 181 42 156 49ZM155 26L171 22 173 32 158 36ZM160 40L165 39');
      path('M44 38Q52 44 51 54M50 34Q61 43 59 57', datum);
    }
    return figure;
  };
  const layoutKey = 'instrumentLayout';
  const STEPS = [264, 296, 360];
  function readLayout() {   // a stored rail side is ignored: the rail is always on the left now; no stored width = the tier's own
    const p = BL.store.get(layoutKey, {}) || {};
    const w = Number(p.width);
    return { dock: null, width: w >= 220 && w <= 410 ? Math.round(w) : null };
  }
  // ctx: { id, toolbar, end, links, under, sync } from the workbench: the stage title labels the toolbar, Focus joins the
  // right-hand end of it, and "Results" and "Model limits" are two quiet links in the line under the stage.
  // The grip (.lab-split, role separator) sits in the gap between the dock and the stage with a 24 px hit area: the arrow keys
  // resize by 12 px (Home and End go to the ends), a click or Enter steps the dock through 264, 296 and 360 px, a drag sets
  // any width from 220 to 410. A width the trainee chose is stored (instrumentLayout); without one the tier's own (--dock-w)
  // stands. CSS hides the grip whenever the dock is not beside the stage.
  ui.instrumentLayout = function (body, rail, main, root, stage, result, about, o, ctx) {
    ctx = ctx || {};
    const id = ctx.id || root.id;
    const prefs = readLayout();
    const right = () => body.classList.contains('rail-right');
    const now = () => prefs.width || Math.round(rail.getBoundingClientRect().width) || 296;
    function width(value, persist) {
      prefs.width = Math.max(220, Math.min(410, Math.round(value)));
      body.style.setProperty('--instrument-rail', prefs.width + 'px');
      say();
      if (persist) BL.store.set(layoutKey, { width: prefs.width });
      if (ui.stageBudget) ui.stageBudget();
    }
    function say() {
      const w = prefs.width || now();
      divider.setAttribute('aria-valuenow', String(w));
      divider.setAttribute('aria-valuetext', 'Controls ' + w + ' pixels wide');
    }
    const divider = h('div', { class: 'lab-split', id: id + '-split', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-controls': rail.id || null,
      'aria-label': 'Resize controls', 'aria-valuemin': '220', 'aria-valuemax': '410', title: 'Click or press Enter to change the width of the controls; the arrow keys resize them' });
    body.insertBefore(divider, rail);
    // the grip has a value from the start: the dock's width as drawn (measured once the page is in place), said in pixels
    const tell = w => { divider.setAttribute('aria-valuenow', String(w)); divider.setAttribute('aria-valuetext', 'Controls ' + w + ' pixels wide' + (prefs.width ? '' : ', set by the window')); };
    if (prefs.width) width(prefs.width, false);
    else {
      tell(296);
      requestAnimationFrame(() => requestAnimationFrame(() => { const w = Math.round(rail.getBoundingClientRect().width); if (!prefs.width && w >= 220 && w <= 410) tell(w); }));
    }
    const stepOn = () => { const w = now(), next = STEPS.find(s => s > w + 1); width(next || STEPS[0], true); };
    let drag = null, moved = false;
    divider.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      try { divider.setPointerCapture(e.pointerId); } catch (er) { /* a drag without capture still works inside the grip */ }
      drag = { x: e.clientX, width: now() }; moved = false; e.preventDefault();
    });
    divider.addEventListener('pointermove', e => { if (!drag) return; const d = e.clientX - drag.x; if (Math.abs(d) > 3) moved = true; if (moved) width(drag.width + d * (right() ? -1 : 1), false); });
    for (const event of ['lostpointercapture', 'pointercancel', 'pointerup']) divider.addEventListener(event, () => {
      if (!drag) return;
      const was = moved; drag = null;
      if (was) width(prefs.width, true);
    });
    divider.addEventListener('click', () => { if (moved) { moved = false; return; } stepOn(); try { divider.focus({ preventScroll: true }); } catch (e) { /* ignore */ } });
    divider.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stepOn(); return; }
      const w = now(), step = right() ? -12 : 12;
      const sizes = { ArrowLeft: w - step, ArrowRight: w + step, Home: 220, End: 410 };
      if (e.key in sizes) { e.preventDefault(); width(sizes[e.key], true); }
    });
    // Full window (SPEC section 9, L06): #<id>-expand and the key f. The class lab-focused on the workbench root is kept (the stage
    // team's code may read it); html[data-focus="stage"] is what the style sheet (69-immersive.css) keys on.
    const expand = ui.button({ id: id + '-expand', icon: 'expand', size: 'small', kind: 'quiet', pressed: false, ariaLabel: 'Full window', title: 'Full window (f)',
      onClick: () => full(!isFull()) });
    expand.setAttribute('aria-keyshortcuts', 'f');
    const jump = (text, target) => h('button',{type:'button',class:'lab-jump',text,on:{click:() => {
      target.setAttribute('tabindex','-1'); target.focus({preventScroll:true}); target.scrollIntoView({block:'start',behavior:ui.reduced()?'auto':'smooth'});
    }}});
    const tbLabel = ctx.toolbar && o.stageTitle ? h('span', { class: 'wb-toolbar-label', id: id + '-toolbar-label', text: o.stageTitle }) : null;
    if (tbLabel) ctx.toolbar.insertBefore(tbLabel, ctx.toolbar.firstChild);
    if (ctx.end) ctx.end.appendChild(expand);
    if (ctx.links) { ctx.links.appendChild(jump('Results', result)); ctx.links.appendChild(jump('Model limits', about)); if (ctx.sync) ctx.sync(); }
    // "Controls" (amendment 12.8): where the dock is not beside the stage and there is no bottom bar, the toolbar carries a button
    // that brings the dock to the trainee (opens it, moves the focus to its heading). Made only when the tier first needs it, or
    // when the full window first opens (there it opens the dock as a panel at the left); CSS shows it only there.
    let ctl = null;
    const needCtl = t => t === 'compact' || t === 'medium';
    function makeCtl() {
      if (ctl || !ctx.end) return;
      ctl = ui.button({ id: id + '-dock-open', icon: 'controls', label: 'Controls', size: 'small', kind: 'quiet', class: 'wb-controls', onClick: () => {
        if (isFull()) { dockPanel(!dockOpen, true); return; }
        const tog = rail.querySelector('.wb-rail-toggle'); if (tog && tog.getAttribute('aria-expanded') !== 'true') tog.click();
        const t = rail.querySelector('.wb-rail-title') || rail;
        if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
        try { t.focus({ preventScroll: true }); rail.scrollIntoView({ block: 'start', behavior: ui.reduced() ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
      } });
      // at compact the word is hidden text beside the icon (the name stays text): data-v4-allow-clip marks that clip as meant
      const lw = ctl.querySelector('.btn-label'); if (lw) lw.setAttribute('data-v4-allow-clip', '');
      ctx.end.insertBefore(ctl, ctx.end.firstChild);
    }
    if (ui.tier && needCtl(ui.tier()) && ui.onTier) makeCtl();
    if (ui.onTier) ui.onLeave(ui.onTier(t => { if (needCtl(t)) makeCtl(); }));

    // ---- the full window. The stage column (#<id>-main: toolbar, run line, stage body, status line, then the strip, the words and
    // the prediction) is fixed to the window and scrolls itself; the shell, the head, the dock, the analysis and about are not
    // displayed, so nothing there takes the focus. --stage-h there is 100dvh less the toolbar, the status line and the strip
    // (168 px) and what the page adds beyond them (--wb-extra), at least 240 px (69-immersive.css); the change is one
    // bl:stagebudget. It is a layer (ui.layers, kind "full"): Escape closes what is inside it first, one thing a press. The
    // layer's element is a mark that never holds the focus, so f still acts while the focus is in the full window.
    const docEl = document.documentElement;
    const mark = h('span', { class: 'wb-layer-mark', id: id + '-full-mark', 'aria-hidden': 'true' });
    const dockMark = h('span', { class: 'wb-layer-mark', id: id + '-dock-mark', 'aria-hidden': 'true' });
    root.appendChild(mark); root.appendChild(dockMark);
    let fullOff = null, dockOff = null, dockOpen = false, scrollY0 = 0;
    const isFull = () => root.classList.contains('lab-focused') && docEl.getAttribute('data-focus') === 'stage';
    const shown = el => !!(el && el.isConnected && el.getClientRects().length);
    const focusTo = el => { try { el.focus({ preventScroll: true }); return document.activeElement === el; } catch (e) { return false; } };
    // the button's face: an icon alone, or (in the full window) the icon, the words and the key that leaves; its name stays
    // "Full window" and its state is aria-pressed (a pressed tool never folds into More, so the way out stays in the row)
    function paintExpand(on) {
      expand.classList.remove('is-wordless'); expand._kitRetitle = null; expand._kitWrote = undefined;      // a new face: the toolbar works its word out again
      expand.setPressed(on);
      expand.title = on ? 'Leave the full window (Escape or f)' : 'Full window (f)';
      expand.classList.toggle('icon-only', !on); expand.classList.toggle('wb-expand-on', on);
      BL.clear(expand);
      expand.appendChild(ui.icon(on ? 'collapse' : 'expand', { size: 16 }));
      if (on) { expand.appendChild(h('span', { class: 'btn-label', 'data-v4-allow-clip': '', text: 'Full window' })); expand.appendChild(h('kbd', { class: 'wb-key', 'aria-hidden': 'true', text: 'Esc' })); }
    }
    // the Controls panel of the full window: the dock as a solid 320 px panel at the left (casework), a layer of its own
    const dockClose = ui.button({ id: id + '-dock-close', icon: 'close', size: 'small', kind: 'quiet', ariaLabel: 'Close the controls', class: 'wb-dock-close', onClick: () => dockPanel(false, true) });
    { const head = rail.querySelector('.wb-rail-head'); if (head) head.appendChild(dockClose); }
    // The panel is not modal, so the focus may leave it; where it would land on the stage column (or on anything the panel covers)
    // the panel folds first, as the compact sheet does, so no focused control is ever hidden under it (WCAG 2.4.11). The Controls
    // button itself, when the panel does not cover it, keeps the panel: pressing it closes the panel.
    const covered = el => { const a = el.getBoundingClientRect(), b = rail.getBoundingClientRect(); return a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5; };
    function onDocFocus(ev) {
      const t = ev.target;
      if (!dockOpen || !t || t === document || t === document.body || !t.getBoundingClientRect || rail.contains(t)) return;
      if (t === ctl && !covered(t)) return;
      if (main.contains(t) || covered(t)) dockPanel(false, false);
    }
    function dockPanel(on, by) {
      on = !!on && isFull();
      if (on === dockOpen) return;
      dockOpen = on;
      rail.classList.toggle('is-full-dock', on); rail.classList.toggle('casework', on);
      if (ctl) { ctl.setAttribute('aria-expanded', String(on)); if (on) ctl.setAttribute('aria-controls', rail.id); else ctl.removeAttribute('aria-controls'); }
      if (on) document.addEventListener('focusin', onDocFocus, true); else document.removeEventListener('focusin', onDocFocus, true);
      if (on) {
        dockOff = ui.layers.push({ el: dockMark, kind: 'dock', close: () => dockPanel(false, true) });
        const t = rail.querySelector('.wb-rail-title') || rail;
        if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
        focusTo(t);
      } else {
        if (dockOff) { const f = dockOff; dockOff = null; f(); }
        const a = document.activeElement;
        if (by && (!a || a === document.body || rail.contains(a)) && ctl && shown(ctl)) focusTo(ctl);
      }
    }
    // While the full window is open: the guide strip (a mission or a tutorial step) stands fixed above the stage column, which
    // starts under it (--wb-full-top, whole pixels); while the strip and the prediction slot are both empty (before the first run)
    // the stage budget leaves out --strip-h (class wb-full-bare); each change is one bl:stagebudget. The toolbar's label names the
    // lab and its set-up, since the head is kept for speech only.
    let fullRO = null, syncT = 0, label0 = null, fullH = '';
    const byId = s => document.getElementById(id + s);
    const tall = el => !!(el && el.isConnected && !el.hidden && el.getBoundingClientRect().height >= 1);
    function fullSync() {
      syncT = 0;
      if (!isFull()) return;
      let changed = false;
      const g = byId('-guide-slot'), top = (g && g.getClientRects().length ? Math.round(g.getBoundingClientRect().height) : 0) + 'px';
      if (root.style.getPropertyValue('--wb-full-top') !== top) { root.style.setProperty('--wb-full-top', top); changed = true; }
      const bare = !tall(byId('-strip')) && !tall(byId('-predict-slot'));
      if (root.classList.contains('wb-full-bare') !== bare) { root.classList.toggle('wb-full-bare', bare); changed = true; }
      // the full window's stage budget on the stage column (inline: only 00-tokens.css declares custom properties in a style file)
      const main = byId('-main'), sh = 'max(240px, calc(100dvh - var(--tb-h) - var(--status-h)' + (bare ? '' : ' - var(--strip-h)') + ' - var(--wb-extra, 0px)))';
      if (main && fullH !== sh) { main.style.setProperty('--stage-h', sh); fullH = sh; changed = true; }
      if (changed && ui.stageBudget) ui.stageBudget();
    }
    const syncSoon = () => { if (!syncT) syncT = requestAnimationFrame(fullSync); };
    function setupName() {
      const c = root.querySelector('.wb-head .ui-chips-row [aria-current]:not([aria-current="false"]), .wb-head .ui-chips-row .is-on, .wb-head .ui-chips-row .on');
      return c ? c.textContent.trim() : '';
    }
    function watchFull(on) {
      if (fullRO) { fullRO.disconnect(); fullRO = null; }
      if (syncT) { cancelAnimationFrame(syncT); syncT = 0; }
      if (on) {
        if (typeof window.ResizeObserver === 'function') { fullRO = new ResizeObserver(syncSoon); for (const s of ['-guide-slot', '-strip', '-predict-slot']) { const el = byId(s); if (el) fullRO.observe(el); } }
        fullSync();
        if (tbLabel) {
          const t1 = root.querySelector('.wb-head h1'), nm = setupName(), lab = t1 ? t1.textContent.trim() : '';
          if (lab) { label0 = tbLabel.textContent; tbLabel.textContent = lab + (nm ? ' · ' + nm : ''); }
        }
      } else {
        root.style.removeProperty('--wb-full-top'); root.classList.remove('wb-full-bare');
        { const main = byId('-main'); if (main) main.style.removeProperty('--stage-h'); fullH = ''; }
        if (tbLabel && label0 !== null) { tbLabel.textContent = label0; label0 = null; }
      }
    }
    function full(on, why) {
      on = !!on;
      if (on === isFull()) return;
      const a = document.activeElement;
      if (on) {
        if (FULL.exit && FULL.root !== root) FULL.exit();
        scrollY0 = window.scrollY || 0;
        // the kit's controls sheet (a phone or tablet) closes first: the full window has its own Controls panel, and the sheet's
        // head and casework would be drawn into it
        if (ui.controlsSheet && ui.controlsSheet.isOpen && ui.controlsSheet.isOpen()) ui.controlsSheet.close({ focus: false });
        makeCtl();
        root.classList.add('lab-focused'); docEl.setAttribute('data-focus', 'stage');
        watchFull(true);
        FULL.root = root; FULL.exit = () => full(false);
        paintExpand(true);
        fullOff = ui.layers.push({ el: mark, kind: 'full', close: w => full(false, w) });
        // the focus stays where it was when that is still shown (the button itself, the stage); from a part now hidden it goes to
        // the button
        // (a button folded into More comes back once the toolbar refolds: a pressed tool never folds, so it is tried again then)
        if (!a || a === document.body || !shown(a)) {
          if (!focusTo(expand)) requestAnimationFrame(() => requestAnimationFrame(() => { const b = document.activeElement; if (isFull() && (!b || b === document.body || !shown(b))) focusTo(expand); }));
        }
        ui.announce('Full window. Escape leaves.');
      } else {
        dockPanel(false, false);
        watchFull(false);
        root.classList.remove('lab-focused');
        if (FULL.root === root || !FULL.root || !FULL.root.isConnected) { docEl.removeAttribute('data-focus'); FULL.root = null; FULL.exit = null; }
        paintExpand(false);
        if (fullOff) { const f = fullOff; fullOff = null; f(); }
        if (root.isConnected) {
          const y = scrollY0; try { window.scrollTo(0, y); } catch (e) { /* the page keeps its place as best it can */ }
          if (!a || a === document.body || !shown(a)) focusTo(expand);
          if (why !== 'all' && why !== 'kind') ui.announce('Full window closed.');
        }
      }
      if (ui.stageBudget) ui.stageBudget();
      // the toolbar folds again once the window's layout has settled (Controls shows, the row's width changes): a class on the
      // end group is a change of its tools, which the kit's fold watches
      if (ctx.end) { const e = ctx.end; requestAnimationFrame(() => requestAnimationFrame(() => e.classList.toggle('is-full', isFull()))); }
    }
    // a lab whose stage section is not shown (it lays out its own pictures) has no full window: f does nothing there
    CTRL.set(root, { full: full, isFull: isFull, expand: expand, can: () => isFull() || shown(stage), dock: on => dockPanel(on, true), dockOpen: () => dockOpen });
    return ctx.toolbar;
  };
  // the full window of the open simulator: ui.fullWindow() tells whether it is open; ui.fullWindow(on) opens or leaves it
  const CTRL = new WeakMap(), FULL = { root: null, exit: null };
  const ctrlNow = () => { const I = ui.workbenchNow && ui.workbenchNow(); const r = I && I.wb && I.wb.root; return r && r.isConnected ? CTRL.get(r) || null : null; };
  ui.fullWindow = function (on) {
    const C = ctrlNow();
    if (!arguments.length) return !!(C && C.isFull());
    if (!C || (on && !C.can())) return false;
    C.full(!!on); return C.isFull();
  };
  ui.fullWindow.dock = on => { const C = ctrlNow(); if (!C) return false; if (on !== undefined) C.dock(!!on); return C.dockOpen(); };
  // a full window left behind by a page that has gone (the layer stack closes it on a page change; this is the safety net)
  document.addEventListener('bl:workbench', ev => {
    const d = ev.detail || {};
    if (FULL.root && !FULL.root.isConnected) { FULL.root = null; FULL.exit = null; document.documentElement.removeAttribute('data-focus'); }
    if (d.leaving && FULL.exit && FULL.root && !FULL.root.isConnected) FULL.exit();
  });
  // f: the full window of the open simulator, or back (a single key: off with the single-key switch, never while typing)
  if (ui.keys && ui.keys.add) ui.keys.add({ id: 'stage-full', keys: 'f', global: true, label: 'Full window: the stage alone, or back to the page', where: 'Simulators',
    when: () => { const C = ctrlNow(); return !!(C && C.can()); }, run: () => { const C = ctrlNow(); if (!C) return false; C.full(!C.isFull()); } });
})();
