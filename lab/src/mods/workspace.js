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
  function readLayout() {
    const p = BL.store.get(layoutKey, {}) || {};
    return { dock: ['left','right'].includes(p.dock) ? p.dock : null, width: Math.max(220, Math.min(410, Number(p.width) || 270)) };
  }
  ui.instrumentLayout = function (body, rail, main, root, stage, result, about, o) {
    const prefs = readLayout();
    const right = () => body.classList.contains('rail-right');
    if (prefs.dock) body.classList.toggle('rail-right', prefs.dock === 'right');
    function width(value, persist) {
      prefs.width = Math.max(220, Math.min(410, Math.round(value)));
      body.style.setProperty('--instrument-rail', prefs.width + 'px');
      divider.setAttribute('aria-valuenow', String(prefs.width));
      divider.setAttribute('aria-valuetext', prefs.width + ' pixels');
      if (persist) BL.store.set(layoutKey, prefs);
    }
    const divider = h('div', { class: 'lab-split', role: 'separator', tabindex: '0', 'aria-orientation':'vertical',
      'aria-label':'Resize controls', 'aria-valuemin':'220','aria-valuemax':'410', title:'Drag to resize controls, or use the arrow keys' });
    body.insertBefore(divider, main);
    width(prefs.width, false);
    let drag = null;
    divider.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      divider.setPointerCapture(e.pointerId); drag = { x:e.clientX, width:prefs.width }; e.preventDefault();
    });
    divider.addEventListener('pointermove', e => { if (drag) width(drag.width + (e.clientX - drag.x) * (right() ? -1 : 1), false); });
    for (const event of ['lostpointercapture','pointercancel']) divider.addEventListener(event, () => {
      if (drag) width(prefs.width, true); drag = null;
    });
    divider.addEventListener('keydown', e => {
      const step = right() ? -12 : 12;
      const sizes = { ArrowLeft:prefs.width-step, ArrowRight:prefs.width+step, Home:220, End:410 };
      if (e.key in sizes) { e.preventDefault(); width(sizes[e.key], true); }
    });
    const dock = ui.button({icon:'settings', size:'small', kind:'quiet', class:'lab-dock', ariaLabel:'Move controls to the opposite side', onClick:() => {
      body.classList.toggle('rail-right'); prefs.dock = right() ? 'right' : 'left'; BL.store.set(layoutKey,prefs); dock.title = right() ? 'Dock controls on the left' : 'Dock controls on the right';
    }});
    dock.title = right() ? 'Dock controls on the left' : 'Dock controls on the right';
    const focus = ui.button({icon:'eye',size:'small',kind:'quiet',pressed:false,ariaLabel:'Focus the experiment',onClick:() => {
      const on = root.classList.toggle('lab-focused'); focus.setPressed(on); focus.title = on ? 'Restore workspace' : 'Focus the experiment';
    }});
    const jump = (text, target) => h('button',{type:'button',class:'lab-jump',text,on:{click:() => {
      target.setAttribute('tabindex','-1'); target.focus({preventScroll:true}); target.scrollIntoView({block:'start',behavior:ui.reduced()?'auto':'smooth'});
    }}});
    const nav = h('nav',{class:'lab-instrument-bar','aria-label':'Experiment workspace'},ui.icon('scan',{size:16}),
      h('strong',{text:o.stageTitle || 'Experiment'}),jump('Results',result),jump('Model limits',about),dock,focus);
    stage.parentNode.insertBefore(nav,stage);
    return nav;
  };
})();
