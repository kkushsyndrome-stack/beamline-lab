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
    const focus = ui.button({icon:'eye',size:'small',kind:'quiet',pressed:false,ariaLabel:'Focus the experiment',onClick:() => {
      const on = root.classList.toggle('lab-focused'); focus.setPressed(on); focus.title = on ? 'Restore workspace' : 'Focus the experiment';
      if (ui.stageBudget) ui.stageBudget();
    }});
    const jump = (text, target) => h('button',{type:'button',class:'lab-jump',text,on:{click:() => {
      target.setAttribute('tabindex','-1'); target.focus({preventScroll:true}); target.scrollIntoView({block:'start',behavior:ui.reduced()?'auto':'smooth'});
    }}});
    if (ctx.toolbar && o.stageTitle) ctx.toolbar.insertBefore(h('span', { class: 'wb-toolbar-label', id: id + '-toolbar-label', text: o.stageTitle }), ctx.toolbar.firstChild);
    if (ctx.end) ctx.end.appendChild(focus);
    if (ctx.links) { ctx.links.appendChild(jump('Results', result)); ctx.links.appendChild(jump('Model limits', about)); if (ctx.sync) ctx.sync(); }
    // "Controls" (amendment 12.8): where the dock is not beside the stage and there is no bottom bar, the toolbar carries a button
    // that brings the dock to the trainee (opens it, moves the focus to its heading). Made only when the tier first needs it;
    // CSS shows it only there.
    let ctl = null;
    const needCtl = t => t === 'compact' || t === 'medium';
    function makeCtl() {
      if (ctl || !ctx.end) return;
      ctl = ui.button({ id: id + '-dock-open', icon: 'controls', label: 'Controls', size: 'small', kind: 'quiet', class: 'wb-controls', onClick: () => {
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
    let seen = false;
    if (ui.onTier) { const off = ui.onTier(t => { if (root.isConnected) seen = true; else if (seen) { off(); return; } if (needCtl(t)) makeCtl(); }); }
    return ctx.toolbar;
  };
})();
