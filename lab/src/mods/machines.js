/* Beamline Lab treatment machines: how real machine families differ, built only on the published facts in BL.machines.
 * Every fact shown carries its citation (a key in BL.REFS); a part of a drawing for which BL.machines holds no fact is drawn dashed and
 * labelled generic. Nothing here is a manufacturer drawing: the schematics are drawn from the cited facts, not to scale.
 *
 * BL.machlab   what the tests reach for: the state, partsOf(id), compareData(...), the MLC calculations (mlc.*), the list of
 *              citation keys put on screen (usedKeys), and show(view, opts) to open a view from a test.
 * Views: gallery (schematics by vendor), compare (two or three machines side by side), mlc (leaf design and a circular target),
 *        ring (Halcyon and Unity); and room (the generic 3D treatment room).  Route: #machines, #machines-<preset>, #machines-<machine>.
 * The page stands on the common frame: the views are its topics, the drawings and charts its panes, the arc of the room its run.
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const NS = 'http://www.w3.org/2000/svg';
  const ui = () => BL.ui;
  const lab = BL.machlab = { state: null, last: null, usedKeys: [] };

  // ---- svg helper -------------------------------------------------------------------------------------------------------------------
  function S(tag, attrs) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') e.textContent = String(v); else if (k === 'on') { for (const ev of Object.keys(v)) e.addEventListener(ev, v[ev]); } else e.setAttribute(k, String(v));
    }
    const add = c => { if (Array.isArray(c)) c.forEach(add); else if (c) e.appendChild(c); };
    for (let i = 2; i < arguments.length; i++) add(arguments[i]);
    return e;
  }

  // ---- citations --------------------------------------------------------------------------------------------------------------------
  // A citation is plain text, not a stop on the way through the page: every source named is written out in full in the list at the end.
  const keyLabel = k => { const s = String(k).replace(/([a-z])(\d)/, '$1 $2'); return s.charAt(0).toUpperCase() + s.slice(1); };
  const refFull = k => { const r = BL.REFS && BL.REFS[k]; return r && r.cite ? r.cite : 'This source (' + k + ') is not in this build’s reading list.'; };
  function cite(key, where) {
    if (lab.usedKeys.indexOf(key) < 0) lab.usedKeys.push(key);
    return h('span', { class: 'mach-cite', 'data-cite': key, title: refFull(key) + (where ? ' (' + where + ')' : ''), text: keyLabel(key) + (where ? ', ' + where : '') });
  }
  const cites = (keys, where) => { const u = []; for (const k of [].concat(keys || [])) if (k && u.indexOf(k) < 0) u.push(k); return u.map(k => cite(k, where)); };
  const STATUS = { read: 'read in the source', handout: 'teaching handout', inferred: 'inferred', model: 'Monte Carlo model, not a drawing', derived: 'from a paper using manufacturer information, other machine', generic: 'generic', gap: 'not found' };
  const statusChip = s => h('span', { class: 'chip' + (s === 'read' ? ' good' : s === 'gap' || s === 'generic' ? '' : ' warn'), 'data-status': s, text: STATUS[s] || s });

  // ---- what each machine draws as ----------------------------------------------------------------------------------------------------
  const VENDORS = [['Varian', ['truebeam', 'clinac21ex', 'halcyon']], ['Elekta', ['versahd', 'unity']], ['Generic', ['gen_carm', 'gen_mrl', 'gen_co60']]];
  // The variant of each element that the drawing shows. For a named machine each variant is tested against the cited fact (tools/t_machines_view.mjs).
  const CFG = {
    truebeam: { bend: '270', wave: 'unknown', gun: 'triode', rf: 'klystron', ff: 'switch', jaws: 'jaws' },
    clinac21ex: { bend: '270', wave: 'standing', gun: 'triode', rf: 'klystron', ff: 'yes', jaws: 'jaws' },
    halcyon: { bend: 'none', wave: 'unknown', gun: 'unknown', rf: 'unknown', ff: 'none', jaws: 'none', mlc: 'dual', extra: ['gantry', 'stopper'] },
    versahd: { bend: 'slalom', wave: 'travelling', gun: 'diode', rf: 'magnetron', ff: 'switch', jaws: 'diaphragm' },
    unity: { bend: 'none', wave: 'standing', gun: 'unknown', rf: 'magnetron', ff: 'none', jaws: 'diaphragm', extra: ['gantry', 'cryo'] },
    gen_carm: { bend: '270', wave: 'unknown', gun: 'unknown', rf: 'unknown', ff: 'switch', jaws: 'jaws', generic: true },
    gen_mrl: { bend: 'none', wave: 'unknown', gun: 'unknown', rf: 'unknown', ff: 'none', jaws: 'diaphragm', extra: ['gantry', 'cryo'], generic: true },
    gen_co60: { cobalt: true, generic: true },
  };
  lab.CFG = CFG;
  const PNAME = { rf: 'RF source', gun: 'Electron gun', wave: 'Accelerating structure', bend: 'Bending system', target: 'Target', primary: 'Primary collimator', ff: 'Flattening filter',
    monitor: 'Monitor chambers', jaws: 'Jaws', mlc: 'Multileaf collimator', gantry: 'Gantry', cryo: 'Cryostat', stopper: 'Beam stopper',
    cohead: 'Shielded source head', cosource: 'Cobalt-60 source', coshutter: 'Source drawer and shutter', cocoll: 'Collimator' };
  const PF = { rf: /^RF source/, gun: /^Electron gun/, wave: /^Accelerating structure/, bend: /^Bending system/, target: /^Target$|^Treatment head/, primary: /^Primary collimator|^Treatment head/,
    ff: /^FFF production|^Flattening filter|^Primary collimator and flattening|^Energies with and without/, monitor: /^Monitor chamber/, jaws: /^Collimation|^MLC position|^Treatment head/,
    gantry: /^Gantry|^Cryostat/, cryo: /^Cryostat/, stopper: /^Bending system/ };
  const PGAP = { rf: /RF source/i, gun: /electron gun/i, wave: /waveguide/i, bend: /bending/i, target: /target/i, primary: /target and flattening|target/i, ff: /flattening/i, monitor: /monitor chamber/i };
  const PGEN = {
    rf: 'The microwave source. A klystron amplifies a low-power drive signal; a magnetron generates the microwaves itself. Either one sends short, powerful pulses to the accelerating structure.',
    gun: 'A heated cathode that releases electrons in short bursts, injected into the accelerating structure in step with the microwave pulses. A triode gun has a control grid that sets the current; a diode gun has none.',
    wave: 'A copper structure of many small cavities in which the microwave field accelerates the electrons. In a travelling-wave guide the wave runs along with the bunches; in a standing-wave guide forward and reflected waves form a fixed pattern.',
    bend: 'Magnets that turn the electron beam towards the target. Because the electrons do not all have the same energy, the magnet system also brings them back to one spot (it is achromatic). A machine whose accelerator lies along the beam needs none.',
    target: 'A high-atomic-number target in which the electrons are stopped and produce bremsstrahlung x-rays; in electron modes it is moved out of the beam.',
    primary: 'A thick block with a conical hole that sets the largest field and absorbs radiation going in other directions.',
    ff: 'A cone of metal that evens out the intensity across the field, at the cost of dose rate. A flattening-filter-free beam omits it and is forward-peaked.',
    monitor: 'Sealed ionisation chambers in the beam that measure the output in monitor units and check symmetry; two independent channels back each other up.',
    jaws: 'Pairs of thick blocks that set a rectangular field. A diaphragm does the same job for one direction only.',
    mlc: 'Many narrow tungsten leaves, each driven in and out of the beam, that shape the field.',
    gantry: 'The structure that carries the head around the patient so that the beam can come from any angle.',
    cryo: 'The cryostat holds the superconducting magnet of the MRI scanner at its working temperature.',
    stopper: 'A block opposite the source that absorbs the beam that passes through the patient.',
    cohead: 'A thick shield of dense metal (typically lead or depleted uranium) around the sealed cobalt-60 source, which decays all the time, so the head must shield it when the beam is off.',
    cosource: 'A sealed capsule of cobalt-60 that emits gamma rays of 1.17 and 1.33 MeV; there is no accelerator, no RF source and no target.',
    coshutter: 'Moves the source from its shielded position to the beam position (a drawer) or opens a shutter. The beam cannot be switched off electrically.',
    cocoll: 'Adjustable blocks that set the field. The source is much larger than a linac focal spot, so the penumbra is wider.',
  };
  const GENERIC_REF = 'podgorsak';

  function mlcFact(m) {
    const c = m.mlc; if (!c) return null;
    const keys = [c.cite && c.cite.model, c.cite && c.cite.leaves, c.cite && c.cite.widthAtIso].filter(Boolean);
    return { item: 'Multileaf collimator', value: c.model + ': ' + c.leaves + ' leaves, ' + fmt.sig(c.widthAtIso, 4) + ' cm wide at the isocentre.', src: keys.length ? keys : (c.source || []), status: 'read' };
  }
  // the parts of one machine, in drawing order, each with its cited facts (or none: then it is generic)
  function partsOf(id) {
    const m = BL.machines.get(id), cfg = CFG[id];
    if (!m || !cfg) return [];
    let keys;
    if (cfg.cobalt) keys = ['cosource', 'cohead', 'coshutter', 'cocoll'];
    else { keys = ['rf', 'gun', 'wave', 'bend', 'target', 'primary', 'ff', 'monitor', 'jaws', 'mlc'].concat(cfg.extra || []); }
    return keys.map(key => {
      let facts = PF[key] ? (m.design || []).filter(f => PF[key].test(f.item)) : [];
      if (key === 'mlc') { const f = mlcFact(m); facts = f ? [f] : []; }
      if (cfg.generic) facts = [];
      const gap = (m.gaps || []).filter(g => PGAP[key] && PGAP[key].test(g));
      let name = PNAME[key];
      if (key === 'jaws') name = cfg.jaws === 'none' ? 'No jaws' : cfg.jaws === 'diaphragm' ? 'Diaphragm' : 'Jaws';
      if (key === 'bend') name = cfg.bend === 'none' ? 'No bending magnet' : cfg.bend === '270' ? 'Bending magnet, 270 degrees' : 'Bending magnet, slalom';
      if (key === 'ff') name = cfg.ff === 'none' ? 'No flattening filter' : 'Flattening filter';
      if (key === 'gantry') name = id === 'unity' || id === 'gen_mrl' ? 'Ring gantry' : id === 'halcyon' ? 'Ring gantry' : PNAME.gantry;
      return { key: key, name: name, facts: facts, generic: !facts.length, gap: gap, desc: PGEN[key] };
    });
  }
  lab.partsOf = partsOf;

  // ---- the schematic ------------------------------------------------------------------------------------------------------------------
  const AX = 240, VW = 360, VY = -12, VH = 460, YT = 148, YISO = 402, LX = 8;
  function waveguide(variant, len, t) {
    const out = [S('rect', { x: 0, y: -t / 2, width: len, height: t, rx: 3, class: 'mach-shape' })];
    if (variant === 'standing') for (let x = 9; x < len - 4; x += 15) out.push(S('ellipse', { cx: x + 3, cy: 0, rx: 5.5, ry: t / 2 - 4, class: 'mach-detail' }));
    else if (variant === 'travelling') for (let x = 8; x < len - 3; x += 8) out.push(S('line', { x1: x, y1: -t / 2 + 2, x2: x, y2: t / 2 - 2, class: 'mach-detail' }));
    return out;
  }
  function slalomGeometry() {
    // start of the guide, tilted 22.5 degrees up so that a net turn of 112.5 degrees leaves the beam pointing straight down
    const d2r = Math.PI / 180, x0 = 40, y0 = 120, len = 150, a0 = 22.5;
    const P0 = [x0 + len * Math.cos(a0 * d2r), y0 - len * Math.sin(a0 * d2r)];
    const P1 = [P0[0] + 14 * Math.cos(a0 * d2r), P0[1] - 14 * Math.sin(a0 * d2r)];
    const a1 = a0 - 90, v1 = [Math.cos(a1 * d2r), -Math.sin(a1 * d2r)];
    const P2 = [P1[0] + 24 * v1[0], P1[1] + 24 * v1[1]];
    const a2 = a1 + 60, v2 = [Math.cos(a2 * d2r), -Math.sin(a2 * d2r)];
    const L2 = (AX - P2[0]) / v2[0];
    const P3 = [P2[0] + L2 * v2[0], P2[1] + L2 * v2[1]];
    return { x0: x0, y0: y0, len: len, a0: a0, P0: P0, P1: P1, P2: P2, P3: P3, final: a2 - 82.5, net: a0 - (a2 - 82.5) };
  }
  lab.slalomGeometry = slalomGeometry;

  // The names of the parts for a letter size of fs drawing units (12 px on the screen, whatever the drawing's scale): one column down the
  // left edge, each name beside its part with a line to it, wrapped where its room ends and moved apart where two would touch; the
  // names of the parts above the target stand where they are given. spare: the drawing units the pane has free beside the drawing; the
  // picture grows into them on the left, so that long names (large text, a phone) keep to one line and clear of the shapes.
  function layLabels(svg, fs, spare) {
    const cw = 0.54 * fs, lh = 1.18 * fs, col = svg._col || [];
    const wide = Math.max(0, ...col.map(l => l.text.length * cw + 14 - (l.to[0] - LX))), grow = Math.round(Math.max(0, Math.min(spare || 0, wide))), X = LX - grow;
    svg.setAttribute('viewBox', -grow + ' ' + VY + ' ' + (VW + grow) + ' ' + VH);
    const wrap = (text, w) => { const out = []; let cur = ''; for (const q of text.split(' ')) { const n = cur ? cur + ' ' + q : q; if (cur && n.length * cw > w) { out.push(cur); cur = q; } else cur = n; } out.push(cur); return out; };
    const put = (l, x, y) => { BL.clear(l.el); l.lines.forEach((q, i) => l.el.appendChild(S('tspan', { x: x, y: (y + i * lh).toFixed(1), text: q }))); };
    let low = -Infinity;
    for (const l of svg._free || []) { l.lines = wrap(l.text, l.w); const y = Math.max(l.y, VY + 0.95 * fs); put(l, l.edge ? X : l.x, y); if (l.left) low = Math.max(low, y + (l.lines.length - 1) * lh); }
    for (const l of col) { l.lines = wrap(l.text, l.to[0] - X - 12); l.top = Math.max(l.y - (l.lines.length - 1) * lh / 2, low + lh); low = l.top + (l.lines.length - 1) * lh; }
    let room = VY + VH - 6;
    for (let i = col.length - 1; i >= 0; i--) { const l = col[i], h1 = (l.lines.length - 1) * lh; l.top = Math.min(l.top, room - h1); room = l.top - lh; }
    for (const l of col) {
      put(l, X, l.top);
      const x1 = X + Math.max.apply(null, l.lines.map(q => q.length * cw + q.replace(/[^A-Z]/g, '').length * 0.14 * fs)) + 5, y1 = l.top + (l.lines.length - 1) * lh / 2 - 0.34 * fs, on = l.to[0] - x1 > 6;
      l.lead.setAttribute('visibility', on ? 'visible' : 'hidden');
      if (on) for (const [k, v] of [['x1', x1], ['y1', y1], ['x2', l.to[0]], ['y2', l.to[1]]]) l.lead.setAttribute(k, v.toFixed(1));
    }
  }

  function schematic(id, o) {
    o = o || {};
    const m = BL.machines.get(id), cfg = CFG[id];
    const svg = S('svg', { viewBox: '0 ' + VY + ' ' + VW + ' ' + VH, class: 'mach-svg' + (o.small ? ' small' : '') + (o.labels === false ? ' nolabels' : ''), role: o.small ? null : 'img', 'aria-hidden': o.small ? 'true' : null, preserveAspectRatio: 'xMidYMid meet',
      'aria-label': o.small ? null : m ? 'Schematic of the beam-generation chain of ' + m.vendor + ' ' + m.model + ', not to scale' : 'Schematic' });
    if (!m || !cfg) return svg;
    const parts = partsOf(id), byKey = {}; parts.forEach(p => { byKey[p.key] = p; });
    const inter = !!o.onPart;
    const els = svg._parts = [];
    function P(key, shapes, label) {
      const p = byKey[key]; if (!p) return null;
      const g = S('g', { class: 'mach-part' + (p.generic ? ' mach-gen' : ''), id: inter ? 'machines-part-' + id + '-' + key : null, 'data-part': key, 'data-machine': id,
        tabindex: inter ? '-1' : null, role: inter ? 'button' : null, 'aria-label': inter ? p.name + (p.generic ? ', generic element' : ', from cited sources') : null }, shapes);
      g.appendChild(S('rect', { x: 0, y: 0, width: 0, height: 0, class: 'mach-hit' }));
      if (inter) {
        g.addEventListener('mouseenter', () => o.onPart(id, key, false));
        g.addEventListener('focus', () => o.onPart(id, key, false));
        g.addEventListener('click', () => o.onPart(id, key, true));      // Enter and Space: ui.roving (drawing(), below)
      }
      els.push(g);
      return g;
    }
    const T = (text, x, y, anchor, cls) => S('text', { x: x, y: y, class: 'mach-lbl' + (cls ? ' ' + cls : ''), 'data-px': 12, 'text-anchor': anchor || 'start', text: text });
    const up = [], down = [], free = svg._free = [], col = svg._col = [];
    // a name at a place of its own (w: the width it may take before it wraps; left: it stands in the way of the column), and one in the column
    const at = (text, x, y, w, anchor, left) => free.push({ text: text, x: x, y: y, w: w, left: left, el: T('', x, y, anchor) });
    const by = (text, y, tx, ty) => col.push({ text: text, y: y, to: [tx, ty], el: T('', LX, y), lead: S('line', { class: 'mach-lead' }) });
    // ---------- the cobalt unit ----------
    if (cfg.cobalt) {
      down.push(S('polygon', { points: AX + ',130 ' + (AX - 62) + ',' + YISO + ' ' + (AX + 62) + ',' + YISO, class: 'mach-beam' }));
      down.push(S('line', { x1: AX, y1: 20, x2: AX, y2: YISO, class: 'mach-axis' }));
      down.push(P('cohead', [S('rect', { x: AX - 74, y: 30, width: 148, height: 104, rx: 10, class: 'mach-shape heavy' })]));
      down.push(P('cosource', [S('rect', { x: AX - 8, y: 86, width: 16, height: 22, rx: 3, class: 'mach-shape' })]));
      down.push(P('coshutter', [S('rect', { x: AX - 40, y: 138, width: 80, height: 10, rx: 2, class: 'mach-shape' })]));
      down.push(P('cocoll', [S('polygon', { points: (AX - 78) + ',200 ' + (AX - 20) + ',200 ' + (AX - 30) + ',250 ' + (AX - 78) + ',250', class: 'mach-shape' }), S('polygon', { points: (AX + 78) + ',200 ' + (AX + 20) + ',200 ' + (AX + 30) + ',250 ' + (AX + 78) + ',250', class: 'mach-shape' })]));
      by('Source head', 64, AX - 74, 60); by('Source', 100, AX - 8, 97); by('Drawer, shutter', 146, AX - 40, 143); by('Collimator', 228, AX - 78, 224);
    } else {
      // ---------- the beam outline, the axis, the isocentre ----------
      down.push(S('polygon', { points: AX + ',' + (YT + 4) + ' ' + (AX - 62) + ',' + YISO + ' ' + (AX + 62) + ',' + YISO, class: 'mach-beam' }));
      down.push(S('line', { x1: AX, y1: YT, x2: AX, y2: YISO, class: 'mach-axis' }));
      // ---------- the chain above the target ----------
      const wv = cfg.wave, rfName = cfg.rf === 'klystron' ? 'Klystron' : cfg.rf === 'magnetron' ? 'Magnetron' : 'RF source';
      const guide = wv === 'standing' ? 'Standing-wave guide' : wv === 'travelling' ? 'Travelling-wave guide' : 'Guide: type not published';
      const rfBox = (x, y, w) => S('rect', { x: x, y: y, width: w, height: 26, rx: 4, class: 'mach-shape' });
      const gunShape = (x, y, vertical) => {
        const w = vertical ? 26 : 22, hh = vertical ? 16 : 22;
        const s = [S('rect', { x: x, y: y, width: w, height: hh, rx: 3, class: 'mach-shape' })];
        if (cfg.gun === 'triode') s.push(vertical ? S('line', { x1: x + 4, y1: y + hh - 5, x2: x + w - 4, y2: y + hh - 5, class: 'mach-detail' }) : S('line', { x1: x + w - 6, y1: y + 3, x2: x + w - 6, y2: y + hh - 3, class: 'mach-detail' }));
        return s;
      };
      if (cfg.bend === '270') {
        up.push(S('path', { d: 'M40 78 L266 78 A26 26 0 1 0 240 52 L240 ' + YT, class: 'mach-ebeam' }));
        up.push(P('rf', [rfBox(24, 12, 98), S('line', { x1: 62, y1: 38, x2: 62, y2: 66, class: 'mach-axis solid' }), T(rfName, 73, 29, 'middle', 'in')]));
        up.push(P('gun', gunShape(14, 67, false)));
        up.push(P('wave', S('g', { transform: 'translate(40 78)' }, waveguide(wv, 190, 24))));
        up.push(P('bend', [S('circle', { cx: 266, cy: 52, r: 34, class: 'mach-shape' }), T('270°', 266, 57, 'middle', 'in')]));
        at('Gun', 8, 62, 50); at(guide, 40, 108, AX - 52, 'start', true); at('Bending magnet', 356, 8, 200, 'end');
      } else if (cfg.bend === 'slalom') {
        const g = slalomGeometry();
        up.push(S('path', { d: 'M' + g.x0 + ' ' + g.y0 + ' L' + g.P1[0].toFixed(1) + ' ' + g.P1[1].toFixed(1) + ' L' + g.P2[0].toFixed(1) + ' ' + g.P2[1].toFixed(1) + ' L' + g.P3[0].toFixed(1) + ' ' + g.P3[1].toFixed(1) + ' L' + AX + ' ' + YT, class: 'mach-ebeam' }));
        up.push(P('rf', [rfBox(24, 38, 98), S('line', { x1: 62, y1: 64, x2: 62, y2: 106, class: 'mach-axis solid' }), T(rfName, 73, 55, 'middle', 'in')]));
        up.push(P('gun', S('g', { transform: 'translate(' + g.x0 + ' ' + g.y0 + ') rotate(' + (-g.a0) + ')' }, S('g', { transform: 'translate(-24 -11)' }, gunShape(0, 0, false)))));
        up.push(P('wave', S('g', { transform: 'translate(' + g.x0 + ' ' + g.y0 + ') rotate(' + (-g.a0) + ')' }, waveguide(wv, g.len, 24))));
        up.push(P('bend', [g.P1, g.P2, g.P3].map(p => S('circle', { cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: 11, class: 'mach-shape' }))));
        at('Gun', 8, 104, 50); at(guide, 66, 144, AX - 84, 'start', true); at('Slalom magnets, 112.5° net', 356, 8, 190, 'end');
      } else {
        up.push(S('line', { x1: AX, y1: 18, x2: AX, y2: YT, class: 'mach-ebeam' }));
        up.push(P('rf', [rfBox(88, 24, 98), S('line', { x1: 186, y1: 42, x2: AX - 12, y2: 42, class: 'mach-axis solid' }), T(rfName, 137, 41, 'middle', 'in')]));
        up.push(P('gun', gunShape(AX - 13, 6, true)));
        up.push(P('wave', S('g', { transform: 'translate(' + AX + ' 34) rotate(90)' }, waveguide(wv, 100, 24))));
        up.push(P('bend', [S('rect', { x: 34, y: 103, width: 188, height: 25, rx: 4, class: 'mach-shape tag' }), T('No bending magnet', 128, 120, 'middle', 'in')]));
        at('Gun', AX - 18, 18, 60, 'end'); at(guide, AX - 18, 72, 214, 'end');
      }
      // ---------- the head, downwards ----------
      down.push(P('target', [S('rect', { x: AX - 10, y: YT - 4, width: 20, height: 9, rx: 2, class: 'mach-shape heavy' })]));
      down.push(P('primary', [S('polygon', { points: (AX - 46) + ',160 ' + (AX - 7) + ',160 ' + (AX - 16) + ',192 ' + (AX - 46) + ',192', class: 'mach-shape' }), S('polygon', { points: (AX + 46) + ',160 ' + (AX + 7) + ',160 ' + (AX + 16) + ',192 ' + (AX + 46) + ',192', class: 'mach-shape' })]));
      const ffShape = [S('polygon', { points: AX + ',198 ' + (AX - 24) + ',226 ' + (AX + 24) + ',226', class: 'mach-shape' + (cfg.ff === 'none' ? ' ghost' : '') })];
      down.push(P('ff', ffShape));
      down.push(P('monitor', [S('rect', { x: AX - 28, y: 233, width: 56, height: 3, class: 'mach-shape' }), S('rect', { x: AX - 28, y: 240, width: 56, height: 3, class: 'mach-shape' })]));
      const jawsCls = 'mach-shape' + (cfg.jaws === 'none' ? ' ghost' : '');
      down.push(P('jaws', [S('polygon', { points: (AX - 74) + ',252 ' + (AX - 18) + ',252 ' + (AX - 24) + ',288 ' + (AX - 74) + ',288', class: jawsCls }), S('polygon', { points: (AX + 74) + ',252 ' + (AX + 18) + ',252 ' + (AX + 24) + ',288 ' + (AX + 74) + ',288', class: jawsCls })]));
      const leafR = (x0, x1, y, hgt) => S('rect', { x: x0, y: y, width: x1 - x0, height: hgt, rx: 3, class: 'mach-shape' });
      const mlcShapes = cfg.mlc === 'dual'
        ? [leafR(AX - 96, AX - 18, 295, 8), leafR(AX + 18, AX + 96, 295, 8), leafR(AX - 96, AX - 10, 304, 8), leafR(AX + 10, AX + 96, 304, 8)]
        : [leafR(AX - 96, AX - 14, 298, 12), leafR(AX + 14, AX + 96, 298, 12)];
      down.push(P('mlc', mlcShapes));
      if (byKey.cryo) {
        down.push(P('cryo', [S('rect', { x: AX - 100, y: 322, width: 56, height: 58, rx: 10, class: 'mach-shape heavy' }), S('rect', { x: AX + 44, y: 322, width: 56, height: 58, rx: 10, class: 'mach-shape heavy' }),
          S('rect', { x: AX - 44, y: 346, width: 88, height: 6, class: 'mach-shape ghost' })]));
        by('Cryostat, thin annulus', 354, AX - 100, 349);
      }
      if (byKey.stopper) { down.push(P('stopper', [S('rect', { x: AX - 46, y: 428, width: 92, height: 14, rx: 3, class: 'mach-shape heavy' })])); by('Beam stopper', 439, AX - 46, 435); }
      if (byKey.gantry) { down.push(P('gantry', [S('rect', { x: 344, y: 28, width: 12, height: 404, rx: 6, class: 'mach-shape' }), S('rect', { x: 8, y: 28, width: 0, height: 0, class: 'mach-hit' })])); at('Ring gantry', 356, 18, 200, 'end'); }
      by('Target', 156, AX - 10, 148); by('Primary collimator', 180, AX - 46, 176); by(cfg.ff === 'none' ? 'No filter (FFF)' : 'Flattening filter', 214, AX - 20, 216); by('Monitor chambers', 242, AX - 28, 238);
      by(cfg.jaws === 'none' ? 'No jaws' : cfg.jaws === 'diaphragm' ? 'Diaphragm' : 'Jaws', 274, AX - 74, 270); by(cfg.mlc === 'dual' ? 'MLC, two layers' : 'MLC', 308, AX - 96, 304);
    }
    // isocentre
    const iso = S('g', { class: 'mach-iso' }, S('circle', { cx: AX, cy: YISO, r: 6, class: 'mach-isoc' }), S('line', { x1: AX - 10, y1: YISO, x2: AX + 10, y2: YISO, class: 'mach-isoc' }), S('line', { x1: AX, y1: YISO - 10, x2: AX, y2: YISO + 10, class: 'mach-isoc' }));
    by('Isocentre' + (m.sad ? ', SAD\u00a0' + fmt.sig(m.sad, 4) + '\u00a0cm' : ''), 406, AX - 12, YISO);
    at('Not to scale', LX, 0, 220); free[free.length - 1].edge = true; free[free.length - 1].el.classList.add('tiny');
    col.sort((a, b) => a.y - b.y);
    svg.appendChild(S('g', { class: 'mach-layer' }, down.filter(Boolean)));
    svg.appendChild(S('g', { class: 'mach-layer' }, up.filter(Boolean)));
    svg.appendChild(iso);
    if (!o.small) { svg.appendChild(S('g', { class: 'mach-labels' }, col.map(l => l.lead), col.concat(free).map(l => l.el))); layLabels(svg, 13); }
    lab.lastSvg = svg;
    return svg;
  }
  lab.schematic = schematic;

  // ---- the view state ----------------------------------------------------------------------------------------------------------------
  const VIEWS = [['room', '3D room'], ['gallery', 'Gallery'], ['compare', 'Compare'], ['mlc', 'MLC'], ['ring', 'Ring and MR-linac']];
  const CLASSES = [['6x', '6 MV flattened'], ['6fff', '6 MV FFF'], ['10x', '10 MV flattened'], ['10fff', '10 MV FFF'], ['hi', '15 or 18 MV flattened'], ['7fff', '7 MV FFF (MR-linac)'], ['e6', '6 MeV electrons'], ['e9', '9 MeV electrons'], ['e12', '12 MeV electrons']];
  // the 3D room opens first where the browser can draw it; without WebGL 2 (and in the Node harness) the gallery does
  const DEF = () => ({ view: BL.gl && BL.gl.supported() ? 'room' : 'gallery', machine: 'truebeam', cmp: ['truebeam', 'versahd', ''], cls: '6fff', fs: 10, pd: 10, labels: true,
    mlcSel: ['truebeam', 'halcyon', 'versahd', 'unity'], shape: 'circle', dia: 2, fx: 4, fy: 4, off: 0, rule: 'fit', pin: null, room: RDEF(), show: {} });
  // show: what the stage of the compare and MLC views opens with, the pictures or the curves
  const PRESETS = [
    { id: 'room', title: '3D treatment room', set: { view: 'room' }, room: {} },
    { id: 'arc', title: 'A non-coplanar arc and the couch', set: { view: 'room' }, room: { g: 100, t: 90, c: 0, a0: 100, a1: 140, dir: 1, fx: 8, fy: 8, shape: 'jaws' } },
    { id: 'bev', title: 'Collimator and the beam’s-eye view', set: { view: 'room' }, room: { g: 0, t: 0, c: 0, fx: 14, fy: 14, shape: 'jaws', bev: true } },
    { id: 'gallery', title: 'Machine gallery', set: { view: 'gallery', machine: 'truebeam' } },
    { id: 'bending', title: 'Bending systems: 270 degrees, slalom, none', set: { view: 'compare', cmp: ['truebeam', 'versahd', 'unity'], cls: '6fff', fs: 10 }, show: 'pictures' },
    { id: 'fff6', title: '6 MV FFF beams of three machines', set: { view: 'compare', cmp: ['truebeam', 'versahd', 'halcyon'], cls: '6fff', fs: 10, pd: 10 }, show: 'curves' },
    { id: 'mlc', title: 'Four MLCs compared', set: { view: 'mlc', mlcSel: ['truebeam', 'halcyon', 'versahd', 'unity'], shape: 'circle', dia: 3, off: 0, rule: 'fit' }, show: 'pictures' },
    { id: 'stereo', title: 'MLC choice for a 2 cm target', set: { view: 'mlc', mlcSel: ['truebeam', 'truebeam-alt', 'versahd', 'halcyon'], shape: 'circle', dia: 2, off: 0, rule: 'fit' }, show: 'pictures' },
    { id: 'ring', title: 'Halcyon and Unity', set: { view: 'ring' } },
  ];
  lab.PRESETS = PRESETS; lab.CLASSES = CLASSES;
  let ST = null;               // the open page: { root, wb, charts, ... }

  // ---- beams for the compare view ---------------------------------------------------------------------------------------------------
  function classOf(b) {
    if (!b) return null;
    if (b.kind === 'electron') { const x = b.id.match(/^vhd(\d+)e$/) || b.id.match(/^c21e(\d+)$/) || b.id.match(/^e(\d+)$/); return x ? 'e' + x[1] : null; }
    const e = +(b.id.match(/(\d+)/) || [0, 0])[1];
    if (e >= 15) return 'hi';
    if (/mrl/.test(b.id) || e === 7) return '7fff';
    return e + (/fff/.test(b.id) ? 'fff' : 'x');
  }
  function beamFor(machId, cls) {
    const m = BL.machines.get(machId); if (!m) return null;
    for (const id of m.beams) { const b = BL.beams.get(id); if (b && classOf(b) === cls) return b; }
    return null;
  }
  const RATE_MODE = { '6x': '6 MV', '6fff': '6 MV FFF', '10x': '10 MV', '10fff': '10 MV FFF', '7fff': '7 MV FFF' };
  function rateFor(m, cls) { const k = RATE_MODE[cls]; return k && m.doseRates && m.doseRates[k] ? Object.assign({ mode: k }, m.doseRates[k]) : null; }
  function geo(b) { const m = BL.machines.get(b.machineId || b.machine); const sad = b.sad || (m && m.sad) || 100, ssd = b.ssd0 || 100; return { sad: sad, ssd: ssd, k: ssd / sad }; }
  const PD_FS = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40];
  // Depth doses, a profile and output factors of one beam, read from the beam model (never copied).
  function curves(b, fs, pd) {
    const g = geo(b), el = b.kind === 'electron', fsS = el ? fs : fs * g.k;
    const top = el ? Math.max(4, (b.quality && b.quality.Rp ? b.quality.Rp : 6) + 2) : 30, pdd = [];
    for (let d = 0; d <= Math.min(3, top) + 1e-9; d += 0.1) pdd.push([+d.toFixed(2), b.pdd(d, fsS, g.ssd)]);
    for (let d = 3.25; d <= top + 1e-9; d += el ? 0.1 : 0.25) pdd.push([+d.toFixed(2), b.pdd(d, fsS, g.ssd)]);
    const dep = el ? b.dmax(fsS) : pd, X = fs / 2 + 4, prof = [];
    for (let x = -X; x <= X + 1e-9; x += 0.25) prof.push([+x.toFixed(2), 100 * b.oar(x, dep, fs, g.ssd)]);
    const out = []; for (const f of PD_FS) { const v = b.scp(f); if (isFinite(v)) out.push([f, v]); }
    return { pdd: pdd, prof: prof, out: out, depth: dep, top: top, fsSurface: fsS, ssd: g.ssd };
  }
  lab.curves = curves;
  function compareData(ids, cls, fs, pd) {
    const rows = [], missing = [];
    ids.filter(Boolean).forEach(id => { const b = beamFor(id, cls); if (!b) { missing.push(id); return; } rows.push({ machine: id, beam: b, c: curves(b, fs, pd) }); });
    return { rows: rows, missing: missing };
  }
  lab.compareData = compareData; lab.beamFor = beamFor; lab.classOf = classOf; lab.rateFor = rateFor;

  // ---- the MLC calculations ------------------------------------------------------------------------------------------------------------
  // Leaf rows (in cm at the isocentre) of each MLC, from the published pair counts and widths (checked against BL.machines text in the test).
  // Halcyon is given as its effective rows: two staggered layers of 1 cm leaves.
  const BANDS = {
    truebeam: [[10, 1], [40, 0.5], [10, 1]], clinac21ex: [[10, 1], [40, 0.5], [10, 1]], 'truebeam-alt': [[14, 0.5], [32, 0.25], [14, 0.5]],
    halcyon: [[56, 0.5]], versahd: [[80, 0.5]], unity: [[80, 0.7175]],
  };
  // largest field {along the leaf travel, along the leaf stack}, cm at the isocentre (from the text of BL.machines; the test parses it again)
  const EXT = { truebeam: [40, 40], clinac21ex: [40, 40], 'truebeam-alt': [40, 22], halcyon: [28, 28], versahd: [40, 40], unity: [22, 57.4] };
  lab.BANDS = BANDS; lab.EXT = EXT;
  function mlcEntries() {
    const out = [];
    for (const m of BL.machines.list()) {
      if (!m.mlc) continue;
      out.push({ id: m.id, machine: m, mlc: m.mlc, label: m.model + ': ' + m.mlc.model });
      if (m.mlc.alternative) out.push({ id: m.id + '-alt', machine: m, mlc: Object.assign({ source: m.mlc.alternative.source }, m.mlc.alternative), label: m.model + ': ' + m.mlc.alternative.model + ' option' });
    }
    return out;
  }
  lab.mlcEntries = mlcEntries;
  function edgesOf(id) {
    const bands = BANDS[id]; if (!bands) return [];
    const total = bands.reduce((s, b) => s + b[0] * b[1], 0), e = [-total / 2];
    for (const [n, w] of bands) for (let i = 0; i < n; i++) e.push(e[e.length - 1] + w);
    return e;
  }
  const NIN = 64;
  // A target: { kind: 'circle', r } or { kind: 'rect', hx, hy }, centred at (0, off) in cm. Rows are set by `rule`:
  // fit (open area per row equals the target's), inside (aperture inside the target) or cover (aperture covers it).
  function aperture(id, shape, rule, off) {
    const edges = edgesOf(id), rows = [], ext = EXT[id] || [Infinity, Infinity];
    const half = y => { const t = y - (off || 0); if (shape.kind === 'circle') return Math.abs(t) < shape.r ? Math.sqrt(shape.r * shape.r - t * t) : 0; return Math.abs(t) <= shape.hy ? shape.hx : 0; };
    const yTop = (off || 0) + (shape.kind === 'circle' ? shape.r : shape.hy), yBot = (off || 0) - (shape.kind === 'circle' ? shape.r : shape.hy);
    let area = 0, ideal = 0, xor = 0;
    for (let i = 0; i + 1 < edges.length; i++) {
      const y0 = edges[i], y1 = edges[i + 1];
      if (y1 <= yBot + 1e-12 || y0 >= yTop - 1e-12) continue;
      let sum = 0, mn = Infinity, mx = 0; const dy = (y1 - y0) / NIN, f = [];
      for (let k = 0; k < NIN; k++) { const v = half(y0 + (k + 0.5) * dy); f.push(v); sum += v; if (v < mn) mn = v; if (v > mx) mx = v; }
      const mean = sum / NIN, e = rule === 'inside' ? mn : rule === 'cover' ? mx : mean;
      let x = 0; for (const v of f) x += Math.abs(v - e);
      rows.push({ y0: y0, y1: y1, e: e });
      area += 2 * e * (y1 - y0); ideal += 2 * mean * (y1 - y0); xor += 2 * x * dy;
    }
    const bx = shape.kind === 'circle' ? shape.r : shape.hx, by = shape.kind === 'circle' ? shape.r : shape.hy;
    const fits = 2 * bx <= ext[0] + 1e-9 && (off === undefined ? 2 * by : 2 * (Math.abs(off) + by)) <= ext[1] + 1e-9;
    return { rows: rows, area: area, ideal: ideal, xor: xor, ratio: ideal > 0 ? area / ideal : NaN, mismatchPct: ideal > 0 ? 100 * xor / ideal : NaN, nrows: rows.length, fits: fits };
  }
  // the mismatch averaged over eight positions of the target across one centimetre of the leaf stack, which removes the accident of where the edges fall
  function meanMismatch(id, shape, rule) { let s = 0; const N = 8; for (let k = 0; k < N; k++) s += aperture(id, shape, rule, k / N).mismatchPct; return s / N; }
  lab.mlc = { edgesOf: edgesOf, aperture: aperture, meanMismatch: meanMismatch, circle: r => ({ kind: 'circle', r: r }), rect: (hx, hy) => ({ kind: 'rect', hx: hx, hy: hy }) };

  // ---- fact cells and tables --------------------------------------------------------------------------------------------------------
  function factNodes(m, facts, o) {
    o = o || {};
    return facts.map(f => h('div', { class: 'mach-fact' }, h('span', { class: 'mach-fact-v', text: f.value }), ' ', cites(f.src), f.status && f.status !== 'read' ? [' ', statusChip(f.status)] : null, f.applies ? h('span', { class: 'mach-fact-n', text: ' Applies to: ' + f.applies + '.' }) : null));
  }
  const NOTFOUND = (txt) => h('span', { class: 'mach-gapnote', 'data-gap': '1', text: txt || 'Not found in the sources read.' });
  const GENERICNOTE = () => h('span', { class: 'mach-gapnote mach-generic', 'data-generic': '1' }, 'Generic machine: ', h('span', { text: 'no machine-specific fact; typical of linacs' }), ' ', cite(GENERIC_REF, 'Chapter 5'));
  function factsFor(m, re) { return (m.design || []).filter(f => re.test(f.item)); }
  function cellFor(m, re, gapRe) {
    if (CFG[m.id] && CFG[m.id].generic) return GENERICNOTE();
    const f = factsFor(m, re);
    if (f.length) return h('div', null, factNodes(m, f));
    const g = (m.gaps || []).filter(x => gapRe && gapRe.test(x));
    return NOTFOUND(g.length ? 'Looked for and not found: ' + g.join('; ') + '.' : 'Not found in the sources read.');
  }
  function rateCell(m) {
    if (CFG[m.id] && CFG[m.id].generic) return GENERICNOTE();
    const ks = Object.keys(m.doseRates || {}); if (!ks.length) return NOTFOUND('No dose rate was read.');
    return h('div', null, ks.map(k => { const d = m.doseRates[k]; return h('div', { class: 'mach-fact' }, h('span', { class: 'mach-fact-v', text: k + ': up to ' + d.max + ' ' + d.unit + (d.range ? ' (' + d.range + ')' : '') }), ' ', cites(d.src),
      d.conflict ? [' ', statusChip('inferred'), h('span', { class: 'mach-fact-n', text: ' ' + (d.note || 'Sources disagree.') })] : null,
      (d.alternatives || []).map(a => h('div', { class: 'mach-fact-n' }, 'Also: ' + a.max + ' ' + a.unit + (a.note ? ' (' + a.note + ')' : '') + ' ', cites(a.src)))); }));
  }
  function sadCell(m) {
    if (CFG[m.id] && CFG[m.id].generic) return h('div', null, h('span', { class: 'mach-fact-v', text: fmt.sig(m.sad, 4) + ' cm' }), ' ', h('span', { class: 'mach-gapnote mach-generic', 'data-generic': '1', text: 'typical; generic' }), ' ', cite(GENERIC_REF, 'Chapter 5'));
    const k = { halcyon: ['saini2021'], unity: ['snyder2020', 'woodings2021', 'roberts2021', 'powers2022'], truebeam: ['beyer2013'], clinac21ex: ['hu2008'], versahd: ['narayanasamy2016'] }[m.id] || [];
    return h('div', null, h('span', { class: 'mach-fact-v', text: fmt.sig(m.sad, 4) + ' cm' }), ' ', cites(k), m.sadNote ? h('span', { class: 'mach-fact-n', text: ' ' + m.sadNote.charAt(0).toUpperCase() + m.sadNote.slice(1) + '.' }) : null);
  }
  function beamsCell(m) {
    const ph = m.beams.map(id => BL.beams.get(id)).filter(Boolean);
    return h('div', null, ph.map(b => h('div', { class: 'mach-fact' }, h('a', { href: '#beams-' + b.id, class: 'mach-link', text: b.name }), ' ', cites((b.refs || []).slice(0, 3)))));
  }
  function mlcCell(m) {
    const c = m.mlc;
    if (CFG[m.id] && CFG[m.id].generic) return GENERICNOTE();
    if (!c) return NOTFOUND('No MLC facts.');
    return h('div', null, h('span', { class: 'mach-fact-v', text: c.model + ', ' + c.leaves + ' leaves, ' + fmt.sig(c.widthAtIso, 4) + ' cm at the isocentre' }), ' ', cites([c.cite && c.cite.model, c.cite && c.cite.leaves, c.cite && c.cite.widthAtIso]));
  }
  const IMG = m => (m.imaging && m.imaging.length ? h('div', null, factNodes(m, m.imaging)) : (CFG[m.id] && CFG[m.id].generic ? GENERICNOTE() : NOTFOUND('No imaging facts were read.')));
  const FACT_ROWS = [
    ['RF source', m => cellFor(m, PF.rf, PGAP.rf)], ['Electron gun', m => cellFor(m, PF.gun, PGAP.gun)], ['Accelerating structure', m => cellFor(m, PF.wave, PGAP.wave)],
    ['Bending system', m => cellFor(m, PF.bend, PGAP.bend)], ['Target and treatment head', m => cellFor(m, /^Target$|^Treatment head|^Primary collimator|^Head geometry/, PGAP.target)],
    ['Flattening filter or FFF', m => cellFor(m, PF.ff, PGAP.ff)], ['Monitor chamber', m => cellFor(m, PF.monitor, PGAP.monitor)], ['Jaws and collimation', m => cellFor(m, PF.jaws, /collimat/i)],
    ['Multileaf collimator', mlcCell], ['Source to axis distance', sadCell], ['Dose rate', rateCell], ['Imaging', IMG], ['Beam models in this program', beamsCell],
  ];
  lab.FACT_ROWS = FACT_ROWS;
  function partInfo(id, key) {
    const m = BL.machines.get(id), p = partsOf(id).find(x => x.key === key);
    if (!m || !p) return h('p', { class: 'muted', text: 'Select a part of the drawing.' });
    const kids = [h('h4', { class: 'mach-info-t', id: 'machines-info-title', text: m.vendor + ' ' + m.model + ': ' + p.name })];
    if (p.generic) {
      kids.push(h('p', null, statusChip('generic'), ' ', h('span', { text: CFG[id] && CFG[id].generic ? 'Part of a generic teaching machine, not any manufacturer’s design.' : 'Drawn as a typical element: no fact about this part of this machine was found in the sources read.' })));
      kids.push(h('p', { text: p.desc }));
      kids.push(h('p', { class: 'mach-fact-n' }, 'General background: ', cite(GENERIC_REF, 'Chapter 5')));
      if (p.gap.length) kids.push(h('p', { class: 'mach-gapnote', 'data-gap': '1', text: 'Looked for and not found: ' + p.gap.join('; ') + '.' }));
    } else {
      kids.push(h('p', null, 'Drawn from the facts below, which are cited from the sources named.'));
      kids.push(h('div', { class: 'stack mach-facts' }, factNodes(m, p.facts)));
      p.facts.forEach(f => { if (f.note) kids.push(h('p', { class: 'mach-fact-n', text: f.note })); });
    }
    return h('div', { class: 'stack', id: 'machines-info-body' }, kids);
  }
  lab.partInfo = partInfo;

  // ---- the page -----------------------------------------------------------------------------------------------------------------------
  const refItems = () => lab.usedKeys.map(k => h('li', { 'data-ref': k }, h('b', { text: keyLabel(k) + '. ' }), refFull(k)));
  function refsPanel() { return ui().panel('Sources cited on this page', h('ol', { class: 'mach-refs', id: 'machines-refs' }, refItems()), { id: 'machines-refs-panel', span: 'all' }); }
  function updateRefs() { const ol = BL.$('machines-refs'); if (ol) { BL.clear(ol); refItems().forEach(li => ol.appendChild(li)); } }
  const sel = (id, label, value, onChange, extra) => {
    const groups = VENDORS.map(([v, ids]) => ({ group: v, items: ids.map(i => { const m = BL.machines.get(i); return m ? [i, m.model] : null; }).filter(Boolean) }));
    return ui().select({ id: id, label: label, items: (extra || []).concat(groups), value: value, onChange: onChange });
  };
  function machName(id) { const m = BL.machines.get(id); return m ? (m.vendor === 'Generic' ? m.model : m.vendor + ' ' + m.model) : id; }
  const modelName = id => { const m = BL.machines.get(id); return m ? m.model : id; };

  const SAVEKEY = 'machines', clone = x => JSON.parse(JSON.stringify(x)), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // What a page held, by history entry, while the program is open: Back finds the page as it was left. The saved choices (SAVEKEY) are
  // apart from this: they change when the trainee changes something here, not when a link opens a set-up.
  const HELD = new Map(), placeNow = () => String(location.hash || '').replace(/^#/, '');
  const entryNo = () => { try { const e = history.state; return e && e.bl !== undefined && e.bl !== null ? String(e.bl) : ''; } catch (e) { return ''; } };
  function hold() {
    const n = entryNo(); if (!n) return;
    const v = clone(ST.s); delete v.pin; HELD.delete(n); HELD.set(n, { at: placeNow(), s: v });
    if (HELD.size > 80) HELD.delete(HELD.keys().next().value);
  }
  function save() { try { const s = Object.assign({}, ST.s); delete s.pin; BL.store.set(SAVEKEY, s); } catch (e) { /* storage may be off */ } trueName(); hold(); }
  // what one view put up and has to take down: its charts, drawings and watchers
  function dropView() {
    for (const f of ST.offs.splice(0)) { try { f(); } catch (e) { console.error(e); } }
    for (const c of ST.charts.splice(0)) { try { c.destroy(); } catch (e) { /* gone */ } }
    ST.parts = []; ST.draws = []; ST.info = ST.panes = null;
  }
  const presetOf = id => PRESETS.find(p => p.id === id) || null;
  // the set-up whose values the page holds now for a view, or ''
  const holds = (p, s) => !!p && Object.keys(p.set).every(k => k === 'view' || same(s[k], p.set[k])) && (!p.room || same(Object.assign(RDEF(), p.room), s.room));
  function matching(s, view) { const p = PRESETS.find(q => q.set.view === view && holds(q, s)); return p ? p.id : ''; }
  // The set-up a view is named after: the one the page opened with (its values may have been changed since; Reset set-up puts them
  // back), else one whose values are all here.
  function setupOf(v) { const p = presetOf(ST.home); return p && p.set.view === v ? p.id : matching(ST.s, v); }
  // The address of the view on show. A set-up's address stands only over that set-up: the one the page was opened at, or one whose
  // values are all here. Else it is the machine's, the view's own, or the plain address, which opens the saved choices.
  function address() {
    const s = ST.s, v = s.view, p = presetOf(ST.presets.current), named = !!p && (p.id === ST.opened || holds(p, s));
    const arg = named ? p.id : v === 'gallery' ? s.machine.replace(/_/g, '-') : presetOf(v) ? '' : v, to = 'machines' + (arg ? '-' + arg : '');
    if (to !== placeNow()) BL.link(to, named ? p.title : (VIEWS.find(x => x[0] === v) || [])[1]);
  }
  // after a change: a set-up named only because its values were all here is no longer named when they are not
  function trueName() {
    const s = ST.s, P = ST.presets, at = presetOf(placeNow().replace(/^machines-/, ''));
    if (P.current && P.current !== ST.home && !holds(presetOf(P.current), s)) { P.current = matching(s, s.view); if (ST.wb.chips && ST.wb.chips.setCurrent) ST.wb.chips.setCurrent(P.current || null); }
    if (at && at.id !== ST.opened && !(at.set.view === s.view && holds(at, s))) address();
  }

  function build(root, arg) {
    const s = Object.assign(DEF(), BL.store.get(SAVEKEY, null) || {}), U = ui(), was = HELD.get(entryNo());
    s.room = Object.assign(RDEF(), s.room && typeof s.room === 'object' ? s.room : {}); if (!s.show || typeof s.show !== 'object') s.show = {};
    const pre = presetOf(arg), key = String(arg || '').replace(/-/g, '_'), mach = !pre && arg && BL.machines.get(key) ? key : '', view = !pre && !mach && VIEWS.some(v => v[0] === arg) ? arg : '';
    // the address names the place; the values of a set-up go in when it opens, and are as this place last held them on the way back
    s.view = pre ? pre.set.view : mach ? 'gallery' : view || s.view;
    const apply = () => {
      if (pre) { Object.assign(s, clone(pre.set)); s.show = Object.assign({}, s.show, { [pre.set.view]: pre.show || 'pictures' }); if (pre.room) s.room = Object.assign(RDEF(), clone(pre.room)); }
      else if (mach) s.machine = mach;
    };
    lab.state = s;
    ST = { s: s, root: root, charts: [], parts: [], draws: [], offs: [], panels: [], later: [], home: '', opened: pre ? pre.id : '', info: null, panes: null, presets: { view: 'machines', current: pre ? pre.id : '' } };
    const wb = ST.wb = U.workbench({ id: 'machines', eyebrow: 'Physics lab', title: 'Treatment machines',
      purpose: 'Turn a generic linac, its collimator and the couch in a 3D room, then see how real machine families differ: how each makes its beam, what its collimator is, and what that does to the beam. Every fact is shown with its source.',
      presets: ST.presets,
      limits: 'The drawings are schematics of the beam-generation chain, made from facts printed in published papers and a teaching handout, not from manufacturers’ drawings, and are not to scale. A dashed outline means this part is shown as a typical element because nothing about it was found for that machine. The beams are this program’s models matched to published values; they have no statistical uncertainty, and where a model is matched to measurements the match is within the tolerances listed on the Beam models page.',
      about: [h('p', { text: 'Machine facts come from BL.machines, which holds only what was read in a paper or a teaching handout, with the source of each fact and a list of what was looked for and not found. A fact marked “teaching handout” is a statement about a manufacturer’s linacs in general. A fact marked “inferred” is a conclusion from such a statement, flagged as one.' }),
        h('p', { text: 'The beams in the compare charts are the same models as on the Beam models page, read through the beam interface; this page copies none of their numbers. Leaf rows in the MLC view follow the pair counts and widths published for each MLC; the effect of leaf width on a circular target is a geometric calculation, not a dose calculation: it shows how closely the leaf edges can follow the target outline, and does not include leaf transmission, the rounded leaf end, or the tongue-and-groove effect.' }),
        h('p', { text: 'A part of the schematic is clickable. Hover or focus shows a part; a click or Enter keeps it selected.' })] });
    BL.calmL2.setup(wb, { fold: true });
    root.appendChild(wb.root);
    const took = wb.setup(arg, apply);
    if (!took) { if (was && was.at === placeNow()) { Object.assign(s, clone(was.s)); s.room = Object.assign(RDEF(), s.room); if (arg) s.view = pre ? pre.set.view : mach ? 'gallery' : view || s.view; } else apply(); }
    // a mission begun again from the page it runs on finds its own start
    if (!took && pre && BL.navKind && BL.navKind() === 'push' && BL.missions && MISSION_START[BL.missions.active()] === pre.id && !BL.missions.armed()) apply();
    if (arg && !pre && !mach && !view && BL.unknownArg) BL.unknownArg('machines', arg);
    if (!BL.machines.get(s.machine)) s.machine = 'truebeam';
    if (!VIEWS.some(v => v[0] === s.view)) s.view = DEF().view;
    s.pin = null;
    if (!pre) { ST.presets.current = matching(s, s.view); if (wb.chips && wb.chips.setCurrent) wb.chips.setCurrent(ST.presets.current || null); }
    ST.home = ST.presets.current;
    if (pre && pre.room && BL.calmL2.reveal) ST.revealT = setTimeout(() => BL.calmL2.reveal(Object.keys(pre.room).map(k => 'machines-room-' + k), { scroll: false }), 0);   // a set-up opens the groups holding the controls it sets
    wb.notice(U.notice({ id: 'machines-notice', textId: 'machines-notice-text' }));      // the trademark and independence notice
    wb.topics(U.tabs({ id: 'machines-view', label: 'What to look at', items: VIEWS, value: s.view, panel: false, onChange: v => openView(v) }));
    ST.railBody = h('div', { class: 'stack', id: 'machines-railbody' }); wb.rail.appendChild(ST.railBody);
    render(true); hold();
    return wb;
  }
  // another view, in place: the address, the switcher and the dock go with it; its values are the ones last set there
  function openView(v) {
    const s = ST.s, wb = ST.wb; if (s.view === v) return;
    s.view = v; s.pin = null;
    const id = ST.presets.current = setupOf(v);
    address();
    if (wb.chips && wb.chips.setCurrent) wb.chips.setCurrent(id || null);
    save(); render(true);
  }

  // One pass puts up the stage, then the read-outs, then the analysis. The panels are gathered first and changed in one go, so the page
  // never gets shorter under a reader further down.
  const pan = n => { ST.panels.push(n); return n; }, later = f => ST.later.push(f);
  function render(full) {
    const s = ST.s, wb = ST.wb;
    dropView(); roomDestroy(); lab.usedKeys = []; ST.panels = []; ST.later = [];
    wb.clearOwn(); wb.panes(null); BL.clear(wb.stage); wb.trace(null); wb.words(null); wb.status(null);
    if (full) BL.clear(ST.railBody);
    ({ room: viewRoom, gallery: viewGallery, compare: viewCompare, mlc: viewMlc, ring: viewRing })[s.view](full);
    pan(refsPanel());
    BL.clear(wb.panels); for (const p of ST.panels) wb.panels.appendChild(p);
    for (const f of ST.later) f();
    lab.last = lab.last || {};
  }
  const redraw = () => { save(); ui().keepFocus(() => render(false)); };
  // the first group of a dock stays open; the later ones start closed
  const dock = groups => groups.forEach((g, i) => { if (!i) g.setAttribute('data-fold-open', ''); ST.railBody.appendChild(g); });

  // the pictures of the stage, side by side where they fit; the switch between them has short words, so that all of it is seen on a phone
  // (the kit asks for the width of two before it shows three or more; here three stand in one row, so each asks for half as much again)
  function panes(list) {
    const P = ST.wb.panes(list.map(p => ({ id: p.id, title: p.title, el: p.el, min: ui().px(p.min || 300) * (list.length > 2 ? 1.5 : 1) })), { layouts: [list.length > 2 ? 'four' : list.length > 1 ? 'two' : 'single'] });
    list.forEach((p, i) => { const b = p.short && BL.$('machines-pane-switch-' + i); if (b) { b.textContent = p.short; if (p.short !== p.title) b.setAttribute('aria-label', p.short + ': ' + p.title); } });
    return P;
  }
  // which of the two things a view can show stands on the stage: the pictures or the curves
  function showSwitch(first, second, inDock) {
    if (!inDock && BL.$('machines-show')) return null;       // it stands in the dock
    const sg = ui().seg({ id: 'machines-show', [inDock ? 'label' : 'ariaLabel']: 'On the stage', size: 'small', items: [['pictures', first], ['curves', second]], value: ST.s.show[ST.s.view] === 'curves' ? 'curves' : 'pictures', onChange: v => { ST.s.show[ST.s.view] = v; redraw(); } });
    return inDock ? sg : ST.wb.own(sg);
  }
  // a phone has no room in its toolbar for this choice and the pane switch of three machines together, so there it stands first in the dock
  const compact = () => !!(ui().tier && ui().tier() === 'compact');
  // a chart on the stage (it fills its pane) or in a panel of the analysis; lab.last keeps what it was given
  const PANEL_CHART = { aspect: 0.6, maxH: 320, minH: 210 }, STAGE_CHART = { aspect: 0.6, minH: 160, fill: true };
  function chartIn(box, spec, o, key, main) {
    const c = new BL.Chart(box, o); ST.charts.push(c); c.set(spec); lab.last[key] = spec;
    if (main) ST.wb.trace({ chart: c });
  }

  // --- showing a part: the pointer or the focus previews, a click or Enter keeps
  function partOf(ref) { const p = ref && partsOf(ref.id).find(x => x.key === ref.key); return p ? Object.assign({ id: ref.id }, p) : null; }
  const partSentence = p => (p ? p.name + ', ' + modelName(p.id) + ': ' + (CFG[p.id].generic ? 'part of a generic machine' : p.generic ? 'typical element, not found for this machine' : 'from cited sources') : '');
  const isPin = (id, key) => { const p = ST.s.pin; return !!p && p.id === id && p.key === key; };
  const markPins = () => { for (const g of ST.parts) { const on = isPin(g.getAttribute('data-machine'), g.getAttribute('data-part')); g.classList.toggle('is-sel', on); g.setAttribute('aria-pressed', String(on)); } for (const d of ST.draws) d.say(); };
  // where the text of the picked part stands: null when it is in sight beside the drawing, else a way to it (the panel under the
  // read-outs, or on a narrow stage the other pane)
  function partPlace() {
    if (BL.$('machines-part-panel')) return () => ui().arrive(BL.$('machines-part-panel-title'));
    const sw = BL.$('machines-pane-switch'); if (!sw || sw.hidden || !ST.panes) return null;
    return () => { ST.panes.show(1); ui().arrive(BL.$('machines-pane-part-title')); };
  }
  function partStatus(p, pinned) {
    const t = (pinned ? 'Selected: ' : '') + partSentence(p), go = pinned && partPlace();
    ST.wb.status(go ? h('span', null, t + ' ', h('button', { type: 'button', class: 'mach-read', id: 'machines-part-read', text: 'Read about it', on: { click: go } })) : t);
  }
  function showPart(id, key, pin) {
    if (!ST || !ST.info) return;
    if (pin) ST.s.pin = { id: id, key: key };
    BL.clear(ST.info); ST.info.appendChild(partInfo(id, key)); ST.info.scrollTop = 0; updateRefs();
    const p = partOf({ id: id, key: key });
    if (pin) { markPins(); ui().announce('Selected: ' + partSentence(p) + '. Its text is under “Selected part”.'); }
    partStatus(p, isPin(id, key));
  }
  // one machine's drawing on the stage: the picture is a Tab stop with a name and a state, its parts are one more, moved in with the arrow keys
  function drawing(id) {
    const svg = schematic(id, { onPart: showPart, labels: ST.s.labels }), n = (svg._parts || []).length; let R = null;
    ST.parts.push.apply(ST.parts, svg._parts || []);
    const D = ui().stage.svg(svg, { id: 'machines-draw-' + id, label: machName(id) + ', schematic of the beam-generation chain, not to scale', keys: 'The arrow keys move between the parts and Enter keeps one', minH: 200, maxH: 760,
      describe: () => { const k = ST && ST.s.pin && ST.s.pin.id === id ? partOf(ST.s.pin) : null; return n + ' parts. ' + (k ? 'Selected: ' + partSentence(k) + '.' : 'No part is selected.'); },
      draw: d => layLabels(svg, d.px(12), d.scale ? d.w / d.scale - VW : 0),
      onKey: ev => { if (ev.target !== svg || !R || !/^Arrow(Right|Down|Left|Up)$/.test(ev.key)) return false; R.to(0); return true; } });
    R = ui().roving(svg, '.mach-part', { onActivate: g => showPart(id, g.getAttribute('data-part'), true) });
    svg.addEventListener('mouseleave', () => { const p = ST && ST.s.pin; if (p) showPart(p.id, p.key, false); });       // without a kept part the last one pointed at stays, to be read
    ST.draws.push(D); ST.offs.push(() => { R.off(); D.destroy(); });
    return D.el;
  }
  // the text of the selected part; first is the part it opens with
  function partBox(first) {
    const p = ST.s.pin || first;
    ST.info = h('div', { id: 'machines-info', class: 'mach-info' }, p && p.key ? partInfo(p.id, p.key) : null);
    ST.wb.status('Pick a part of the drawing to read about it');
    return ST.info;
  }
  const labelsToggle = () => ui().toggle({ id: 'machines-labels', label: 'Part names', value: ST.s.labels, onChange: v => { ST.s.labels = v; redraw(); } });
  const KEYS = [['solid', 'Solid outline: from a cited source for this machine.'], ['dash', 'Dashed outline: typical element, not found for this machine (generic).'], ['ghost', 'Ghost: absent in this design.']];
  const legend = () => h('span', { class: 'mach-legend' }, KEYS.map(k => h('span', null, h('span', { class: 'mach-key ' + k[0], 'aria-hidden': 'true' }), ' ' + k[1])));

  // ===== the gallery =====
  function viewGallery(full) {
    const s = ST.s, wb = ST.wb, U = ui(), m = BL.machines.get(s.machine);
    if (full) dock([U.group('Machine', [sel('machines-machine', 'Machine', s.machine, v => { s.machine = v; s.pin = null; redraw(); }), h('p', { class: 'ui-hint', text: 'Or pick a card in the gallery below.' }), labelsToggle()])]);
    const info = partBox({ id: s.machine, key: (partsOf(s.machine)[0] || {}).key });
    info.setAttribute('tabindex', '0'); info.setAttribute('role', 'region'); info.setAttribute('aria-label', 'Selected part');
    ST.panes = panes([{ id: 'drawing', title: machName(s.machine) + (m.platform ? ' (' + m.platform + ')' : ''), short: 'Drawing', el: h('div', { id: 'machines-stage-view' }, drawing(s.machine)) }, { id: 'part', title: 'Selected part', short: 'Part', el: info }]);
    markPins(); if (s.pin) partStatus(partOf(s.pin), true); wb.hint(legend());
    // read-outs
    const rates = Object.keys(m.doseRates || {}).map(k => m.doseRates[k].max);
    wb.strip.set([U.tile({ id: 'machines-tile-sad', label: 'Source to axis distance', value: m.sad, unit: 'cm', format: x => fmt.sig(x, 4), sub: 'Model record; see the table for the source' }),
      U.tile({ id: 'machines-tile-beams', label: 'Beam models', value: m.beams.length, unit: '', sub: 'matched to published data' }),
      U.tile({ id: 'machines-tile-rate', label: 'Highest dose rate listed', value: rates.length ? Math.max.apply(null, rates) : '–', unit: rates.length ? 'MU/min' : '', sub: rates.length ? 'cited in the table below' : 'none read for this machine' }),
      U.tile({ id: 'machines-tile-mlc', label: 'MLC leaves', value: m.mlc ? m.mlc.leaves : '–', unit: '', sub: m.mlc ? m.mlc.model : 'none' })], { lead: 0 });
    // design facts table
    const name = 'Design facts and sources: ' + machName(s.machine);
    pan(U.panel(name, U.table({ id: 'machines-facts', caption: name, columns: [{ key: 'item', label: 'Item', rowHeader: true }, { key: 'v', label: 'What was found, with its source', wide: true }], rows: FACT_ROWS.map(r => [r[0], r[1](m)]), long: false }), { id: 'machines-facts-panel', span: 'all' }));
    if (m.notes) pan(U.panel('Notes on this machine', h('p', { text: m.notes }), { id: 'machines-notes' }));
    if (m.gaps && m.gaps.length) pan(U.panel('Looked for and not found', h('ul', { id: 'machines-gaps' }, m.gaps.map(g => h('li', { text: g }))), { id: 'machines-gaps-panel' }));
    // the gallery by vendor: a card puts its machine on the stage and takes the reader there
    const pick = id => { s.machine = id; s.pin = null; const f = BL.$('machines-machine-field'); if (f && f.set) f.set(id); save(); render(false); U.arrive(BL.$('machines-pane-drawing-title'), machName(id) + ' is on the stage'); };
    const cards = VENDORS.map(([vend, ids]) => h('section', { class: 'mach-vendor', id: 'machines-vendor-' + vend.toLowerCase(), 'aria-label': vend }, h('h4', { text: vend === 'Generic' ? 'Generic (no manufacturer)' : vend }),
      h('div', { class: 'mach-cards' }, ids.map(id => { const mm = BL.machines.get(id); if (!mm) return null;
        const b = h('button', { type: 'button', class: 'mach-card' + (id === s.machine ? ' is-on' : ''), id: 'machines-card-' + id, 'aria-pressed': String(id === s.machine), on: { click: () => pick(id) } });
        b.appendChild(schematic(id, { small: true })); b.appendChild(h('span', { class: 'mach-card-t', text: mm.model })); b.appendChild(h('span', { class: 'mach-card-s small dim', text: mm.platform + (mm.sad ? ', SAD ' + fmt.sig(mm.sad, 4) + ' cm' : '') })); return b; }))));
    pan(U.panel('Machine gallery by vendor', h('div', { class: 'stack' }, cards), { id: 'machines-gallery-panel', span: 'all' }));
  }

  // two or three machines side by side: their drawings on the stage, the picked part in the analysis
  function drawings(ids, first) {
    const info = partBox(first);
    panes(ids.map(id => ({ id: id.replace(/_/g, '-'), title: machName(id), short: modelName(id), el: drawing(id) })));
    markPins(); ST.wb.hint(legend());
    pan(ui().panel('Selected part', info, { id: 'machines-part-panel', span: 'all' }));
    if (ST.s.pin) later(() => partStatus(partOf(ST.s.pin), true));
  }

  // ===== compare =====
  function viewCompare(full) {
    const s = ST.s, wb = ST.wb, U = ui(), curvesOn = s.show[s.view] === 'curves';
    if (full) {
      const none = [['', 'None']];
      dock([U.group('Machines to compare', [compact() ? showSwitch('Drawings', 'Curves', true) : null,
        sel('machines-cmp-0', 'Machine 1', s.cmp[0] || 'truebeam', v => { s.cmp[0] = v; redraw(); }), sel('machines-cmp-1', 'Machine 2', s.cmp[1] || 'versahd', v => { s.cmp[1] = v; redraw(); }),
        sel('machines-cmp-2', 'Machine 3 (optional)', s.cmp[2] || '', v => { s.cmp[2] = v; redraw(); }, none), labelsToggle()]),
      U.group('Beam and field', [
        U.select({ id: 'machines-cls', label: 'Energy and mode', items: CLASSES, value: s.cls, onChange: v => { s.cls = v; redraw(); } }),
        U.slider({ id: 'machines-fs', label: 'Field size at the isocentre', min: 3, max: 40, step: 1, value: s.fs, unit: 'cm', onChange: v => { s.fs = +v; redraw(); } }),
        U.slider({ id: 'machines-pd', label: 'Profile depth (photons)', min: 1.5, max: 20, step: 0.5, value: s.pd, unit: 'cm', onChange: v => { s.pd = +v; redraw(); } })])]);
    }
    showSwitch('Drawings', 'Curves');
    const ids = s.cmp.filter(Boolean).filter((x, i, a) => a.indexOf(x) === i && BL.machines.get(x)), data = compareData(ids, s.cls, s.fs, s.pd), clsName = (CLASSES.find(c => c[0] === s.cls) || [0, s.cls])[1];
    if (s.pin && ids.indexOf(s.pin.id) < 0) s.pin = null;
    // the curves: two on the stage, or all three in the analysis
    lab.last = {};
    const el = data.rows.length && data.rows[0].beam.kind === 'electron', topD = data.rows.reduce((a, r) => Math.max(a, r.c.top), 0) || 30, dTxt = el ? 'at each beam’s depth of maximum' : 'at ' + s.pd + ' cm depth';
    const spec = (key, o) => Object.assign({ series: data.rows.map((r, i) => ({ name: compact() ? r.beam.name.replace(' ' + clsName, '') : r.beam.name, color: U.SERIES[i], dash: i === 0 ? null : i === 1 ? [6, 3] : [2, 3], pts: r.c[key], width: 2 })), legendAlways: true, empty: 'No beam of this class for the chosen machines.' }, o);
    const CH = [['machines-chart-pdd', 'Depth dose (' + s.fs + ' × ' + s.fs + ' cm at the isocentre)', 'Depth dose', spec('pdd', { x: { label: 'Depth', unit: 'cm', min: 0, max: topD }, y: { label: 'Dose', unit: '% of maximum', min: 0, max: 105 }, label: 'Depth doses of the chosen beams from the beam models' })],
      ['machines-chart-prof', 'Profile ' + dTxt, 'Profile', spec('prof', { x: { label: 'Off-axis distance', unit: 'cm' }, y: { label: 'Dose relative to the axis', unit: '%', min: 0 }, label: 'Off-axis profiles of the chosen beams from the beam models' })],
      ['machines-chart-out', 'Output factor against field size', 'Output', spec('out', { x: { label: 'Field side at the isocentre', unit: 'cm', min: 0 }, y: { label: 'Output factor, relative to 10 × 10 cm', unit: '', min: 0.6 }, label: 'Output factors of the chosen beams from the beam models' })]];
    const boxOf = c => h('div', { id: c[0] + '-chart' }), on = curvesOn ? 2 : 0;
    if (curvesOn) {
      const bx = CH.slice(0, on).map(boxOf);
      panes(bx.map((b, i) => ({ id: CH[i][0].replace('machines-chart-', ''), title: CH[i][1], short: CH[i][2], el: b, min: 340 })));
      wb.status(clsName + ', ' + s.fs + ' × ' + s.fs + ' cm at the isocentre'); wb.hint('The curves are this program’s beam models, matched to published values.');
      bx.forEach((b, i) => later(() => chartIn(b, CH[i][3], STAGE_CHART, CH[i][0], !i)));
    } else drawings(ids, ids[0] ? { id: ids[0], key: (partsOf(ids[0])[0] || {}).key } : null);
    // read-outs: the depth dose at 10 cm, or R50, of each machine
    // (a machine without such a beam keeps its place, with a dash and the reason)
    const lead = Math.max(0, ids.findIndex(id => data.missing.indexOf(id) < 0));
    wb.strip.set(ids.map((id, i) => { const r = data.rows.find(q => q.machine === id), tile = o => U.tile(Object.assign({ id: 'machines-tile-' + id, label: machName(id) }, o));
      if (!r) return tile({ value: null, sub: 'no ' + clsName + ' beam model' });
      const e = r.beam.kind === 'electron';
      return tile({ value: e ? BL.beams.depthAt(r.beam, 50) : r.beam.pdd(10, r.c.fsSurface, r.c.ssd), unit: e ? 'cm' : '%', sub: e ? 'R50 for a ' + s.fs + ' cm applicator' : 'dose at 10 cm depth' + (i === lead ? ', ' + s.fs + ' × ' + s.fs + ' cm at the isocentre' : '') }); }), { lead: lead });
    if (data.missing.length) wb.words(h('span', { id: 'machines-missing', text: data.missing.map(machName).join(', ') + (data.missing.length > 1 ? ' have' : ' has') + ' no beam model of this class (' + clsName + ') in this program, so ' + (data.missing.length > 1 ? 'they have' : 'it has') + ' no read-out and no curve.' }));
    CH.slice(on).forEach((c, i) => { const b = boxOf(c); pan(U.panel(c[1], b, { id: c[0] })); later(() => chartIn(b, c[3], PANEL_CHART, c[0], !curvesOn && !i)); });
    // the numbers
    const trows = data.rows.map(r => { const b = r.beam, m = BL.machines.get(r.machine), rate = rateFor(m, s.cls), el2 = b.kind === 'electron';
      return { machine: machName(r.machine), beam: h('span', null, h('a', { href: '#beams-' + b.id, class: 'mach-link', id: 'machines-link-beams-' + b.id, text: b.name })), dmax: b.dmax(r.c.fsSurface),
        d10: el2 ? NaN : b.pdd(10, r.c.fsSurface, r.c.ssd), tpr: el2 ? NaN : b.tpr(20, 10), r50: el2 ? BL.beams.depthAt(b, 50) : NaN, sc3: b.scp(3), sc30: b.scp(30),
        rate: rate ? h('span', null, rate.max + ' ' + rate.unit + ' ', cites(rate.src)) : '–' }; });
    pan(U.panel('The beams compared', U.table({ id: 'machines-beams-table', caption: 'The beams compared', columns: [{ key: 'machine', label: 'Machine', rowHeader: true }, { key: 'beam', label: 'Beam' },
      { key: 'dmax', label: 'Depth of maximum (cm)', num: true, format: x => fmt.fix(x, 2) }, { key: 'd10', label: 'Dose at 10 cm (%)', num: true, format: x => fmt.fix(x, 1) }, { key: 'tpr', label: 'TPR20,10', num: true, format: x => fmt.fix(x, 3) },
      { key: 'r50', label: 'R50 (cm)', num: true, format: x => fmt.fix(x, 2) }, { key: 'sc3', label: 'Output, 3 × 3 cm', num: true, format: x => fmt.fix(x, 3) }, { key: 'sc30', label: 'Output, 30 × 30 cm', num: true, format: x => fmt.fix(x, 3) }, { key: 'rate', label: 'Highest dose rate listed' }], rows: trows }), { id: 'machines-beams-panel', span: 'all' }));
    // facts side by side
    const cols = [{ key: 'item', label: 'Design fact', rowHeader: true }].concat(ids.map((id, i) => ({ key: 'm' + i, label: machName(id), wide: true })));
    pan(U.panel('Design facts side by side', U.table({ id: 'machines-cmp-table', caption: 'Design facts side by side', stack: true, columns: cols, rows: FACT_ROWS.map(r => [r[0]].concat(ids.map(id => r[1](BL.machines.get(id))))), long: false }), { id: 'machines-cmp-facts', span: 'all' }));
    const links = [h('a', { class: 'btn small', href: '#tank-pdd6', id: 'machines-link-tank-pdd', text: 'Water tank: 6 MV depth dose' }), h('a', { class: 'btn small', href: '#tank-fff', id: 'machines-link-tank-fff', text: 'Water tank: FFF profile' })];
    data.rows.forEach(r => links.push(h('a', { class: 'btn small', href: '#beams-' + r.beam.id, text: 'Beam models: ' + r.beam.name })));
    pan(U.panel('Go further', [h('div', { class: 'mach-links' }, links), h('p', { class: 'small dim', text: 'The water-tank presets use this program’s generic 6 MV and 6 MV FFF beams; the Beam models page opens any of the beams above.' })], { id: 'machines-links', span: 'all' }));
  }

  // ===== MLC =====
  const RULES = [['fit', 'Best fit'], ['inside', 'Inside the target'], ['cover', 'Cover the target']];
  function shapeOf(s) { return s.shape === 'circle' ? lab.mlc.circle(s.dia / 2) : lab.mlc.rect(s.fx / 2, s.fy / 2); }
  // half the side of a picture, in cm: the target with 1.5 cm round it
  function bevHalf(s) { const sh = shapeOf(s); return Math.max(3, (sh.kind === 'circle' ? sh.r : Math.max(sh.hx, sh.hy)) + 1.5 + Math.abs(s.off)); }
  // one MLC's leaves round the target in a square of side px on the screen, its upper left corner at x, y of the sheet
  function bevSvg(entry, s, ap, x, y, side, plain) {
    const sh = shapeOf(s), W = bevHalf(s), px = 2 * W / side, fs = ui().px(12) * px;
    const svg = S('svg', { x: x.toFixed(1), y: y.toFixed(1), width: side.toFixed(1), height: side.toFixed(1), viewBox: [-W, -W, 2 * W, 2 * W].join(' '), class: 'mach-bev' });
    svg.appendChild(S('rect', { x: -W, y: -W, width: 2 * W, height: 2 * W, class: 'mach-bev-open' }));
    for (const r of ap.rows) {
      const y0 = Math.max(-W, -r.y1), y1 = Math.min(W, -r.y0); if (y1 <= y0) continue;
      svg.appendChild(S('rect', { x: -W, y: y0.toFixed(4), width: Math.max(0, W - r.e).toFixed(4), height: (y1 - y0).toFixed(4), class: 'mach-bev-leaf' }));
      svg.appendChild(S('rect', { x: r.e.toFixed(4), y: y0.toFixed(4), width: Math.max(0, W - r.e).toFixed(4), height: (y1 - y0).toFixed(4), class: 'mach-bev-leaf' }));
    }
    // rows outside the target are closed: draw the leaves meeting at the axis
    const edges = edgesOf(entry.id), covered = ap.rows.length ? [ap.rows[0].y0, ap.rows[ap.rows.length - 1].y1] : [0, 0];
    for (let i = 0; i + 1 < edges.length; i++) { const y0 = edges[i], y1 = edges[i + 1]; if ((y1 <= covered[0] + 1e-9 || y0 >= covered[1] - 1e-9) && y1 > -W && y0 < W) { const a = Math.max(y0, -W), b = Math.min(y1, W); svg.appendChild(S('rect', { x: -W, y: (-b).toFixed(4), width: 2 * W, height: (b - a).toFixed(4), class: 'mach-bev-leaf' })); } }
    for (const c of ['mach-bev-edge', 'mach-bev-target']) svg.appendChild(sh.kind === 'circle' ? S('circle', { cx: 0, cy: -s.off, r: sh.r, class: c }) : S('rect', { x: -sh.hx, y: -sh.hy - s.off, width: 2 * sh.hx, height: 2 * sh.hy, class: c }));
    if (plain) return svg;
    // the scale: a bar of 1 cm on a dark plate, so that it reads on the leaves
    const by = W - 7 * px;
    svg.appendChild(S('rect', { x: -W, y: by - fs - 7 * px, width: Math.max(1, 2.5 * fs) + 12 * px, height: fs + 14 * px, class: 'mach-bev-plate' }));
    svg.appendChild(S('line', { x1: -W + 6 * px, y1: by, x2: -W + 6 * px + 1, y2: by, class: 'mach-bev-scale' }));
    svg.appendChild(S('text', { x: -W + 6 * px, y: by - 5 * px, 'font-size': fs.toFixed(4), class: 'mach-lbl', text: '1 cm' }));
    return svg;
  }
  // the pictures of the chosen MLCs on one sheet of w × hgt px: as many columns as give the largest pictures, each with its name under it
  function bevSheet(aps, s, w, hgt) {
    const n = aps.length, fs = ui().px(12), lh = 1.25 * fs, gap = 12, svg = S('svg', { viewBox: '0 0 ' + w + ' ' + hgt, id: 'machines-bev-grid', class: 'mach-svg' });
    if (!n) { svg.appendChild(S('text', { x: w / 2, y: hgt / 2, 'text-anchor': 'middle', class: 'mach-lbl', 'data-px': 12, text: 'Choose at least one MLC.' })); return svg; }
    const wrap = (text, room) => { const out = []; let cur = ''; for (const q of text.split(' ')) { const t = cur ? cur + ' ' + q : q; if (cur && t.length * 0.56 * fs > room) { out.push(cur); cur = q; } else cur = t; } out.push(cur); return out; };
    let B = null;
    for (let c = 1; c <= n; c++) {
      const cw = (w - gap) / c - gap, rows = Math.ceil(n / c), caps = aps.map(a => wrap(a.e.label, cw)), ch = Math.max.apply(null, caps.map(q => q.length)) * lh + 6, side = Math.min(cw, (hgt - gap) / rows - gap - ch);
      if (!B || side > B.side) B = { c: c, cw: cw, rows: rows, caps: caps, ch: ch, side: side };
    }
    const side = Math.max(60, B.side), dx = Math.min(B.cw, Math.max(side, 220)) + gap, y0 = Math.max(gap / 2, (hgt - B.rows * (side + B.ch + gap)) / 2);
    // on small pictures the plate of the scale would cover the target's edge: one scale stands beside the first picture, for all of them
    const beside = side < 10 * fs && dx - side >= 4.5 * fs, half = beside ? bevHalf(s) : 0;
    aps.forEach((a, i) => {
      const r = Math.floor(i / B.c), inRow = Math.min(B.c, n - r * B.c), cx = w / 2 + (i % B.c - (inRow - 1) / 2) * dx, y = y0 + r * (side + B.ch + gap);
      svg.appendChild(S('g', { id: 'machines-bev-' + a.e.id }, bevSvg(a.e, s, a.ap, cx - side / 2, y, side, beside), S('text', { 'text-anchor': 'middle', class: 'mach-lbl', 'data-px': 12 }, B.caps[i].map((t, k) => S('tspan', { x: cx.toFixed(1), y: (y + side + (k + 1) * lh).toFixed(1), text: t })))));
      if (beside && !i) { const x0 = cx + side / 2 + 8, y1 = y + side - 4; svg.appendChild(S('g', { id: 'machines-bev-scale' }, S('line', { x1: x0.toFixed(1), y1: y1.toFixed(1), x2: (x0 + side / (2 * half)).toFixed(1), y2: y1.toFixed(1), class: 'mach-bev-scale' }), S('text', { x: x0.toFixed(1), y: (y1 - 5).toFixed(1), class: 'mach-lbl', 'data-px': 12, text: '1 cm' }))); }
    });
    return svg;
  }
  // a sheet laid out for the room it has, and again when that room or the text size changes
  function sheetIn(box, make) {
    let cur = null, key = [0, 0, 0], raf = 0, ro = null;
    const go = () => {
      raf = 0; const w = box.clientWidth || 1000, hgt = box.clientHeight || 400, ts = ui().px(100);
      if (cur && Math.abs(w - key[0]) < 0.03 * w && Math.abs(hgt - key[1]) < 0.03 * hgt && ts === key[2]) return;
      const had = cur && document.activeElement === cur.svg; if (cur) { cur.destroy(); cur.el.remove(); }
      key = [w, hgt, ts]; cur = make(w, hgt); box.appendChild(cur.el); if (had) cur.svg.focus({ preventScroll: true });
    };
    const soon = () => { if (!raf) raf = requestAnimationFrame(go); };
    go(); if (window.ResizeObserver) { ro = new ResizeObserver(soon); ro.observe(box); }
    document.addEventListener('bl:stagebudget', soon); const offTheme = BL.onTheme(soon);
    ST.offs.push(() => { if (ro) ro.disconnect(); if (raf) cancelAnimationFrame(raf); document.removeEventListener('bl:stagebudget', soon); offTheme(); if (cur) cur.destroy(); });
  }
  function viewMlc(full) {
    const s = ST.s, wb = ST.wb, U = ui(), ents = mlcEntries(), curvesOn = s.show[s.view] === 'curves';
    if (full) {
      const four = (e, v) => {
        const i = s.mlcSel.indexOf(e.id);
        if (v && i < 0) { if (s.mlcSel.length >= 4) { BL.toast('Four at a time: turn one off first.'); const f = BL.$('machines-mlcsel-' + e.id + '-field'); if (f && f.set) f.set(false); return; } s.mlcSel.push(e.id); }
        if (!v && i >= 0) s.mlcSel.splice(i, 1);
        redraw();
      };
      dock([U.group('Target', [U.seg({ id: 'machines-shape', label: 'Shape', items: [['circle', 'Circle'], ['rect', 'Rectangle']], value: s.shape, size: 'small', onChange: v => { s.shape = v; save(); U.keepFocus(() => render(true)); } }),
        s.shape === 'circle' ? U.slider({ id: 'machines-dia', label: 'Diameter', min: 0.5, max: 10, step: 0.1, value: s.dia, unit: 'cm', onChange: v => { s.dia = +v; redraw(); } })
          : [U.slider({ id: 'machines-fx', label: 'Width, along the leaf travel', min: 0.5, max: 20, step: 0.1, value: s.fx, unit: 'cm', onChange: v => { s.fx = +v; redraw(); } }), U.slider({ id: 'machines-fy', label: 'Height, across the leaves', min: 0.5, max: 20, step: 0.1, value: s.fy, unit: 'cm', onChange: v => { s.fy = +v; redraw(); } })],
        U.slider({ id: 'machines-off', label: 'Target position across the leaves', min: -1, max: 1, step: 0.05, value: s.off, unit: 'cm', onChange: v => { s.off = +v; redraw(); } }),
        U.seg({ id: 'machines-rule', label: 'Where the leaf edges are set', items: RULES, value: s.rule, size: 'small', onChange: v => { s.rule = v; redraw(); } })]),
      U.group('MLCs to compare (up to four)', ents.map(e => U.toggle({ id: 'machines-mlcsel-' + e.id, label: e.label, check: true, value: s.mlcSel.indexOf(e.id) >= 0, onChange: v => four(e, v) })))]);
    }
    showSwitch('Leaves', 'Mismatch curve');
    const sh = shapeOf(s), sel2 = ents.filter(e => s.mlcSel.indexOf(e.id) >= 0), aps = sel2.map(e => ({ e: e, ap: aperture(e.id, sh, s.rule, s.off) })), rule = (RULES.find(r => r[0] === s.rule) || [0, ''])[1];
    const size = s.shape === 'circle' ? 'circle of ' + fmt.sig(s.dia, 3) + ' cm' : 'rectangle of ' + fmt.sig(s.fx, 3) + ' × ' + fmt.sig(s.fy, 3) + ' cm';
    // the chart: mismatch against diameter
    const series = sel2.map((e, i) => { const pts = []; for (let D = 1; D <= 10.001; D += 0.5) { const r = D / 2; if (EXT[e.id] && D <= Math.min(EXT[e.id][0], EXT[e.id][1]) + 1e-9) pts.push([+D.toFixed(2), meanMismatch(e.id, lab.mlc.circle(r), s.rule)]); } return { name: compact() ? e.label.split(': ').pop() : e.label, color: U.SERIES[i], dash: i === 0 ? null : i === 1 ? [6, 3] : i === 2 ? [2, 3] : [8, 3, 2, 3], pts: pts, width: 2 }; });
    const mm = { x: { label: 'Target diameter', unit: 'cm', min: 0, max: 10 }, y: { label: 'Edge mismatch', unit: '% of target area', min: 0 }, series: series, legendAlways: true, label: 'Edge mismatch of a circular target against diameter for the chosen MLCs', empty: 'Choose at least one MLC.' };
    const box = h('div', { id: 'machines-chart-mm-chart' }), mmTitle = 'Edge mismatch of a circular target against its diameter';
    lab.last = {};
    if (curvesOn) panes([{ id: 'mm', title: mmTitle, el: box }]);
    else {
      const sheet = h('div', { class: 'mach-fill' }); panes([{ id: 'leaves', title: 'Leaves round the target', el: sheet }]);
      sheetIn(sheet, (w, hgt) => U.stage.svg(bevSheet(aps, s, w, hgt), { label: 'Beam’s-eye view of the leaves round the target', minH: 160, maxH: 760,
        describe: () => 'Target: ' + size + '. ' + (aps.length ? aps.map(a => a.e.label + ': ' + a.ap.nrows + ' leaf rows, ' + fmt.sig(a.ap.mismatchPct, 3) + ' % of the target area is wrong').join('; ') + '.' : 'No MLC is chosen.') }));
    }
    later(() => chartIn(box, mm, curvesOn ? STAGE_CHART : { aspect: 0.5, maxH: 320, minH: 210 }, 'mm', true));
    wb.status('Target: ' + size + '. Leaf edges: ' + rule.charAt(0).toLowerCase() + rule.slice(1));
    wb.hint('Beam’s-eye view: leaves in grey, target dashed, light field in the open aperture.');
    wb.strip.set(aps.map((a, i) => U.tile({ id: 'machines-mlc-tile-' + a.e.id, label: a.e.label, value: a.ap.mismatchPct, unit: '%', format: x => fmt.sig(x, 3), state: a.ap.fits ? '' : 'warn', stateLabel: 'Outside the field',
      sub: (i ? 'edge mismatch; ' : 'edge mismatch, of the target area; ') + a.ap.nrows + ' leaf rows' })), { lead: 0 });
    if (aps.length) pan(U.panel('This target on each MLC', U.table({ id: 'machines-mlc-now', caption: 'This target on each MLC', columns: [{ key: 'm', label: 'MLC', rowHeader: true }, { key: 'n', label: 'Leaf rows', num: true }, { key: 'x', label: 'Edge mismatch (% of the target area)', num: true, format: x => fmt.sig(x, 3) }, { key: 'r', label: 'Aperture area / target area', num: true, format: x => fmt.sig(x, 3) }],
      rows: aps.map(a => ({ m: a.e.label, n: a.ap.nrows, x: a.ap.mismatchPct, r: a.ap.ratio })) }), { id: 'machines-mlc-now-panel', span: 'all' }));
    pan(U.panel(mmTitle, [curvesOn ? null : box, h('p', { class: 'small dim', text: 'For each MLC the mismatch is averaged over eight positions of the target across one centimetre of the leaf stack. It is the area where the aperture and the circle disagree, as a percentage of the circle’s area, with the leaf edges set by the rule under “Where the leaf edges are set”. The effect scales with the leaf width and with the perimeter, so the percentage falls with diameter.' })], { id: 'machines-chart-mm', span: 'all' }));
    // the specification table
    const cols = [{ key: 'item', label: 'Property', rowHeader: true }].concat(ents.map(e => ({ key: e.id, label: e.label, wide: true })));
    const C = (e, field, fmtFn, unit) => { const c = e.mlc, val = c[field]; if (val === null || val === undefined) return NOTFOUND('Not found in the sources read.'); const k = c.cite && c.cite[field]; return h('span', null, h('span', { class: 'mach-fact-v', text: (fmtFn ? fmtFn(val) : String(val)) + (unit || '') }), ' ', k ? cite(k) : null); };
    const rowsDef = [['Leaves', 'leaves', null, ''], ['Width at the isocentre', 'widthAtIso', v => fmt.sig(v, 4), ' cm'], ['Leaf end', 'endShape', null, ''], ['Leaf end radius', 'endRadius', v => fmt.sig(v, 3), ' cm'],
      ['Transmission', 'transmission', v => fmt.sig(v, 3), ' %'], ['Dosimetric leaf gap', 'dlg', v => fmt.sig(v, 3), ' mm'], ['Tongue and groove', 'tongueGroove', null, ''], ['Maximum leaf speed', 'maxSpeed', v => fmt.sig(v, 3), ' cm/s'], ['Pairs and largest field', 'pairs', null, '']];
    const spec = rowsDef.map(r => [r[0]].concat(ents.map(e => C(e, r[1], r[2], r[3]))));
    spec.push(['Notes (transmission and gap)'].concat(ents.map(e => { const t = [e.mlc.transmissionNote, e.mlc.dlgNote].filter(Boolean).join(' ');
      return t ? h('span', { class: 'small' }, t, ' ', cites([e.mlc.cite && e.mlc.cite.transmission, e.mlc.cite && e.mlc.cite.dlg].filter(Boolean))) : NOTFOUND('No notes on transmission or the leaf gap.'); })));
    pan(U.panel('MLC design side by side', U.table({ id: 'machines-mlc-table', caption: 'MLC design side by side', columns: cols, rows: spec, long: false }), { id: 'machines-mlc-spec', span: 'all', help: 'Transmission is the average dose through the leaves as a percentage of the open field. The dosimetric leaf gap is the offset between the light-field gap and the radiation gap that a planning system needs because of the rounded leaf end; it is a planning-system setting for most machines here, not a physical constant.' }));
    pan(U.panel('Go further', [h('div', { class: 'mach-links' }, h('a', { class: 'btn small', href: '#mlc', id: 'machines-link-mlc', text: 'MLC and IMRT lab' }), h('a', { class: 'btn small', href: '#beams-x6', text: 'Beam models' })),
      h('p', { class: 'small dim', text: 'A circle of 2 cm diameter is a typical radiosurgery target; the calculation is purely geometric, so it compares the leaf designs, not the dose they give.' })], { id: 'machines-mlc-links', span: 'all' }));
  }

  // ===== ring gantry and MR-linac =====
  function viewRing(full) {
    const wb = ST.wb, U = ui();
    if (full) dock([U.group('Machines', [h('p', { class: 'ui-hint', text: 'This view sets the Halcyon ring gantry and the Unity MR-linac beside a C-arm machine (TrueBeam).' }), labelsToggle()])]);
    drawings(['halcyon', 'unity', 'truebeam'], { id: 'halcyon', key: 'bend' });
    const hal = BL.machines.get('halcyon'), uni = BL.machines.get('unity'), rec = 'source in the table below';
    wb.strip.set([U.tile({ id: 'machines-tile-hal-rate', label: 'Halcyon dose rate', value: hal.doseRates['6 MV FFF'].max, unit: 'MU/min', sub: '6 MV FFF, at 100 cm SSD' }),
      U.tile({ id: 'machines-tile-uni-rate', label: 'Unity dose rate', value: uni.doseRates['7 MV FFF'].max, unit: 'MU/min', sub: '7 MV FFF; pulses at ' + uni.doseRates['7 MV FFF'].pulseRepetitionHz + ' Hz' }),
      U.tile({ id: 'machines-tile-hal-sad', label: 'Halcyon source to axis', value: hal.sad, unit: 'cm', format: x => fmt.sig(x, 4), sub: rec }),
      U.tile({ id: 'machines-tile-uni-sad', label: 'Unity source to axis', value: uni.sad, unit: 'cm', format: x => fmt.sig(x, 4), sub: 'beam model SSD ' + fmt.sig(BL.beams.get('uni7fff').ssd0, 4) + ' cm' })], { lead: 0 });
    const tb = BL.machines.get('truebeam');
    const R = (item, fn) => [item, fn(hal), fn(uni), fn(tb)];
    const rows = [
      R('Gantry', m => cellFor(m, /^Gantry|^Cryostat/, /gantry/i)), R('Bending system', m => cellFor(m, PF.bend, PGAP.bend)), R('Accelerating structure', m => cellFor(m, PF.wave, PGAP.wave)),
      R('Jaws and collimation', m => cellFor(m, PF.jaws, /collimat/i)), R('Multileaf collimator', mlcCell),
      ['MLC details', h('div', null, factNodes(hal, [{ value: hal.mlc.layers, src: [hal.mlc.cite.layers], status: 'read' }, { value: 'Overtravel ' + hal.mlc.overtravel + ' ' + hal.mlc.overtravelUnit + ' across the central axis; leaf height ' + hal.mlc.height + ' ' + hal.mlc.heightUnit + '.', src: [hal.mlc.cite.overtravel, hal.mlc.cite.height], status: 'read' }])),
        h('div', null, factNodes(uni, [{ value: 'Nominal leaf pitch 0.7175 cm; about 0.72 cm at the isocentre. Leaf speed, end shape and transmission were not found.', src: uni.mlc.source, status: 'read' }])), mlcCell(tb)],
      ['Collimator rotation', NOTFOUND('Not stated in the sources read, so not shown.'), NOTFOUND('Not stated in the sources read, so not shown.'), NOTFOUND('Not stated in the sources read, so not shown.')],
      R('Flattening filter or FFF', m => cellFor(m, PF.ff, PGAP.ff)), R('Source to axis distance', sadCell), R('Dose rate', rateCell), R('Imaging', IMG),
      R('Monitor chamber', m => cellFor(m, PF.monitor, PGAP.monitor)), ['Couch', NOTFOUND('Not found in the sources read.'), cellFor(uni, /^Couch/, null), NOTFOUND('Not found in the sources read.')],
      ['Pulse rate', NOTFOUND('Not found in the sources read.'), cellFor(uni, /^Pulse rate/, null), NOTFOUND('Not found in the sources read.')] ];
    pan(U.panel('What changes from a C-arm', U.table({ id: 'machines-ring-table', caption: 'What changes from a C-arm', stack: true, long: false, columns: [{ key: 'i', label: 'Item', rowHeader: true }, { key: 'h', label: 'Halcyon (ring gantry)', wide: true }, { key: 'u', label: 'Unity (MR-linac)', wide: true }, { key: 't', label: 'TrueBeam (C-arm), for reference', wide: true }], rows: rows }), { id: 'machines-ring-facts', span: 'all' }));
    // what the 1.5 T field does to the beam: the published values and the model, from BL.beams
    const b = BL.beams.get('uni7fff'), chk = (b.check || []).filter(r => /shift|penumbra widths|TPR10,5/.test(r.what));
    const trows = chk.map(r => ({ what: r.what, cond: r.conditions, pub: r.published, model: r.model(b), unit: r.unit, src: h('span', null, cites(r.cite)) }));
    pan(U.panel('The 1.5 T field and the Unity beam: published values and the model', U.table({ id: 'machines-unity-table', caption: 'The 1.5 T field and the Unity beam: published values and the model', columns: [{ key: 'what', label: 'Quantity', rowHeader: true }, { key: 'cond', label: 'Conditions' }, { key: 'pub', label: 'Published', num: true, format: x => fmt.sig(x, 3) }, { key: 'model', label: 'Model', num: true, format: x => fmt.sig(x, 3) }, { key: 'unit', label: 'Unit' }, { key: 'src', label: 'Source' }], rows: trows }),
      { id: 'machines-unity-checks', span: 'all', help: 'The beam model is matched to these published numbers; the table shows both so that you can see how far the model is from each. The sideways shift of the profile in the magnetic field is a published effect of the field on the secondary electrons.' }));
    const g = geo(b);
    pan(U.panel('Geometry of the Unity beam model', h('p', { id: 'machines-unity-geo', text: 'The model beam works at a source-to-surface distance of ' + fmt.sig(g.ssd, 4) + ' cm with the isocentre ' + fmt.sig(g.sad, 4) + ' cm from the source. A 10 × 10 cm field at the isocentre is therefore ' + fmt.fix(10 * g.k, 2) + ' × ' + fmt.fix(10 * g.k, 2) + ' cm on the surface, a scale of ' + fmt.fix(g.k, 3) + '. The surface distance is the one of the matched depth-dose row (Woodings 2021); the distances come from the model record.' }), { id: 'machines-unity-geo-panel' }));
    pan(U.panel('Go further', [h('div', { class: 'mach-links' }, h('a', { class: 'btn small', href: '#mrl', id: 'machines-link-mrl', text: 'MR-linac lab' }), h('a', { class: 'btn small', href: '#beams-uni7fff', id: 'machines-link-uni', text: 'Beam models: Unity 7 MV FFF' }), h('a', { class: 'btn small', href: '#beams-hal6fff', text: 'Beam models: Halcyon 6 MV FFF' }), h('a', { class: 'btn small', href: '#mlc', text: 'MLC and IMRT lab' })),
      h('p', { class: 'small dim', text: 'Where a cell says “not found” the sources read did not give the fact; it is shown that way rather than guessed.' })], { id: 'machines-ring-links', span: 'all' }));
  }

  // ===== the 3D treatment room =====
  // A generic C-arm linac drawn for this program (not any manufacturer's machine) in a room, with gantry, collimator and couch
  // rotation on IEC 61217 scales as this program reads them (gantry 90° puts the source on the right of someone at the foot of
  // the couch facing the gantry, the patient's left for a patient lying head first on their back; a positive couch angle swings
  // the foot of the couch to that side; a positive collimator angle turns the field anticlockwise in the beam's-eye view). The
  // beam is shaped by the jaws or a generic MLC; the light field and the lasers fall on the surfaces; a collision check between
  // gantry and couch is made of boxes. All sizes are typical, in cm. Room axes: x to the right facing the gantry, y up, z
  // towards the foot of the couch; the isocentre is the origin.
  const D2R = Math.PI / 180;
  const RM = { sad: 100, floor: -130, leafW: 1, leafN: 40, margin: 0.5 };
  function RDEF() {
    const guide = typeof document === 'undefined' || document.documentElement?.dataset?.desktop !== 'studio';
    return { g: 0, c: 0, t: 0, fx: 10, fy: 10, shape: 'jaws', margin: 0.5, a0: 100, a1: 140, dir: 1, speed: 3, lasers: guide, field: true, labels: guide, bev: guide };
  }
  // collision boxes [centre, half sizes]: in the gantry frame (head above the isocentre at gantry 0) and in the couch frame
  const GBOX = [[[0, 87, -3], [36, 29, 37]], [[0, 50, 0], [29.5, 8, 29.5]], [[0, 108, -88], [30, 16, 57]]];
  const GNAME = ['treatment head', 'collimator', 'gantry arm'];
  const PHA = 17, PHB = 11, PHL = 70, TGT = [5, 2.4, 2.2], TGT_ROT = 30;       // the phantom (elliptic cylinder) and the target (ellipsoid, turned 30°)
  const CBOX = [[[0, -13.5, 45], [26, 2.5, 105]], [[0, -46, 105], [24, 24, 25]], [[0, -99.5, 100], [32, 29.5, 40]]]
    .concat([30, 45, 60].map(a => [[0, 0, 0], [PHA * Math.cos(a * D2R), PHB * Math.sin(a * D2R), PHL / 2]]));
  const CNAME = ['couch top', 'couch column', 'couch base', 'phantom', 'phantom', 'phantom'];
  const GL3 = () => BL.gl;
  const gantryM = g => GL3().m4.RZ(-g * D2R);
  const couchM = t => GL3().m4.RY(t * D2R);
  // beam frame (origin at the isocentre, z towards the source, x and y along the jaws) to room
  const beamM = (g, c) => { const m = GL3().m4; return m.chain(m.RZ(-g * D2R), m.frame([1, 0, 0], [0, 0, -1], [0, 1, 0]), m.RZ(c * D2R)); };
  const norm360 = a => ((a % 360) + 360) % 360;
  function obb(M, b, grow) {
    const m = GL3().m4, v = GL3().v3;
    return { c: m.apply(M, b[0]), u: [v.norm(m.dir(M, [1, 0, 0])), v.norm(m.dir(M, [0, 1, 0])), v.norm(m.dir(M, [0, 0, 1]))], e: [b[1][0] + grow, b[1][1] + grow, b[1][2] + grow] };
  }
  // separating-axis test of two oriented boxes (the three face normals of each and the nine cross products)
  function sat(A, B) {
    const R = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Q = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], d = [B.c[0] - A.c[0], B.c[1] - A.c[1], B.c[2] - A.c[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { R[i][j] = dot(A.u[i], B.u[j]); Q[i][j] = Math.abs(R[i][j]) + 1e-7; }
    const t = [dot(d, A.u[0]), dot(d, A.u[1]), dot(d, A.u[2])];
    for (let i = 0; i < 3; i++) if (Math.abs(t[i]) > A.e[i] + B.e[0] * Q[i][0] + B.e[1] * Q[i][1] + B.e[2] * Q[i][2]) return false;
    for (let j = 0; j < 3; j++) if (Math.abs(t[0] * R[0][j] + t[1] * R[1][j] + t[2] * R[2][j]) > A.e[0] * Q[0][j] + A.e[1] * Q[1][j] + A.e[2] * Q[2][j] + B.e[j]) return false;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const i1 = (i + 1) % 3, i2 = (i + 2) % 3, j1 = (j + 1) % 3, j2 = (j + 2) % 3;
      if (Math.abs(t[i2] * R[i1][j] - t[i1] * R[i2][j]) > A.e[i1] * Q[i2][j] + A.e[i2] * Q[i1][j] + B.e[j1] * Q[i][j2] + B.e[j2] * Q[i][j1]) return false;
    }
    return true;
  }
  // the first gantry part that touches a couch part at gantry g and couch t (with the gantry parts grown by grow cm), or null
  function collide(g, t, grow) {
    const GM = gantryM(g), CM = couchM(t), cb = CBOX.map(b => obb(CM, b, 0));
    for (let i = 0; i < GBOX.length; i++) { const A = obb(GM, GBOX[i], grow || 0); for (let j = 0; j < cb.length; j++) if (sat(A, cb[j])) return { gi: i, ci: j, what: GNAME[i] + ' and ' + CNAME[j], at: GL3().v3.lerp(A.c, cb[j].c, 0.5) }; }
    return null;
  }
  // the gap between the gantry and the couch (cm, to about 0.1 cm; boxes grown evenly, so it errs on the safe side); Infinity above 60
  function clearance(g, t) { if (collide(g, t, 0)) return 0; let lo = 0, hi = 60; if (!collide(g, t, hi)) return Infinity; for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; if (collide(g, t, m)) hi = m; else lo = m; } return (lo + hi) / 2; }
  const arcSpan = (a0, a1, dir) => (dir > 0 ? norm360(a1 - a0) : norm360(a0 - a1));
  // the first gantry angle on the arc where the gantry meets the couch, checked every half degree: { at, what } or null
  function arcHit(a0, a1, dir, t) { const sp = arcSpan(a0, a1, dir); for (let s = 0; s <= sp + 1e-9; s += 0.5) { const g = norm360(a0 + dir * s), c = collide(g, t, 0); if (c) return Object.assign({}, c, { at: g, done: s, point: c.at }); } return null; }   // at: the gantry angle of the first collision (collide's own `at`, a point in the room, is kept as `point`)
  function arcClear(a0, a1, dir, t) { const sp = arcSpan(a0, a1, dir); let m = Infinity, at = a0; for (let s = 0; s <= sp + 1e-9; s += 1) { const g = norm360(a0 + dir * s), c = clearance(g, t); if (c < m) { m = c; at = g; } } return { min: m, at: at }; }
  // the mission's arc runs from gantry 100° to 140°: the largest couch angle between 0° and 90° at which it is clear
  let limitCache = null;
  function arcLimit() { if (limitCache !== null) return limitCache; let best = 0; for (let t = 0; t <= 90.0001; t += 0.5) if (!arcHit(100, 140, 1, t)) best = t; return (limitCache = best); }
  // the target seen from the source: its outline (convex hull of the projected ellipsoid) on the isocentre plane, in the
  // collimator frame at collimator angle c (cm)
  function hull2(P) {
    const p = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    lo.pop(); up.pop(); return lo.concat(up);
  }
  function targetHull(g, c, t) {
    const m = GL3().m4, inv = m.inv(beamM(g, c)), TM = m.chain(couchM(t), m.RY(TGT_ROT * D2R), m.S(TGT[0], TGT[1], TGT[2])), pts = [];
    for (let i = 1; i < 12; i++) for (let j = 0; j < 24; j++) {
      const ph = Math.PI * i / 12, th = 2 * Math.PI * j / 24, q = m.apply(inv, m.apply(TM, [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)])), k = RM.sad / (RM.sad - q[2]);
      pts.push([q[0] * k, q[1] * k]);
    }
    return hull2(pts);
  }
  const rot2 = (P, a) => { const c = Math.cos(a), s = Math.sin(a); return P.map(p => [c * p[0] + s * p[1], -s * p[0] + c * p[1]]); };
  // does the field cover the target with the margin? and the smallest symmetric jaw field that would, over all collimator angles
  function fieldCover(R) {
    const H = targetHull(R.g, R.c, R.t), m = RM.margin;
    let ux = 0, uy = 0; for (const p of H) { ux = Math.max(ux, Math.abs(p[0])); uy = Math.max(uy, Math.abs(p[1])); }
    const ok = ux + m <= R.fx / 2 + 1e-9 && uy + m <= R.fy / 2 + 1e-9;
    const H0 = targetHull(R.g, 0, R.t);
    let best = Infinity, bestC = 0;
    for (let a = 0; a < 180; a += 1) { const Q = rot2(H0, a * D2R); let x = 0, y = 0; for (const p of Q) { x = Math.max(x, Math.abs(p[0])); y = Math.max(y, Math.abs(p[1])); } const A = 4 * (x + m) * (y + m); if (A < best) { best = A; bestC = a; } }
    return { ok: ok, area: R.fx * R.fy, best: best, bestC: bestC, need: [2 * (ux + m), 2 * (uy + m)] };
  }
  // the aperture on the isocentre plane, collimator frame: jaws [x1, x2, y1, y2]; leaves (pairs, cm) when the MLC is fitted
  function roomAperture(R) {
    if (R.shape !== 'target') return { jaws: [-R.fx / 2, R.fx / 2, -R.fy / 2, R.fy / 2], leaves: null };
    const H = targetHull(R.g, R.c, R.t), mg = R.margin, n = RM.leafN, L = new Float32Array(2 * n);
    let X1 = Infinity, X2 = -Infinity, Y1 = Infinity, Y2 = -Infinity;
    for (let i = 0; i < n; i++) {
      const v0 = -n * RM.leafW / 2 + i * RM.leafW, v1 = v0 + RM.leafW, a = v0 - mg, b = v1 + mg;
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < H.length; k++) {                     // the outline's extent in x within the band a..b
        const p = H[k], q = H[(k + 1) % H.length];
        if (p[1] >= a && p[1] <= b) { lo = Math.min(lo, p[0]); hi = Math.max(hi, p[0]); }
        for (const yy of [a, b]) if ((p[1] - yy) * (q[1] - yy) < 0) { const x = p[0] + (yy - p[1]) / (q[1] - p[1]) * (q[0] - p[0]); lo = Math.min(lo, x); hi = Math.max(hi, x); }
      }
      if (hi > lo) { L[2 * i] = lo - mg; L[2 * i + 1] = hi + mg; X1 = Math.min(X1, lo - mg); X2 = Math.max(X2, hi + mg); Y1 = Math.min(Y1, v0); Y2 = Math.max(Y2, v1); }
      else { L[2 * i] = 0; L[2 * i + 1] = 0; }
    }
    if (!(X2 > X1)) return { jaws: [0, 0, 0, 0], leaves: L };
    return { jaws: [X1 - 0.3, X2 + 0.3, Y1, Y2], leaves: L };       // the jaws follow the leaves
  }
  // the outline of the aperture as polygons (one for each run of open leaf pairs whose openings overlap)
  function aperturePolys(ap) {
    const j = ap.jaws;
    if (!(j[1] > j[0] && j[3] > j[2])) return [];
    if (!ap.leaves) return [[[j[0], j[2]], [j[1], j[2]], [j[1], j[3]], [j[0], j[3]]]];
    const polys = []; let grp = [];
    const flush = () => { if (grp.length) { const P = []; for (const q of grp) P.push([q.r, q.a], [q.r, q.b]); for (let k = grp.length - 1; k >= 0; k--) P.push([grp[k].l, grp[k].b], [grp[k].l, grp[k].a]); polys.push(P); } grp = []; };
    for (let i = 0; i < RM.leafN; i++) {
      const v0 = -RM.leafN * RM.leafW / 2 + i * RM.leafW, a = Math.max(v0, j[2]), b = Math.min(v0 + RM.leafW, j[3]);
      if (b <= a) continue;
      const l = Math.max(ap.leaves[2 * i], j[0]), r = Math.min(ap.leaves[2 * i + 1], j[1]);
      if (r <= l + 1e-6) { flush(); continue; }
      const p = grp[grp.length - 1]; if (p && (l >= p.r || r <= p.l)) flush();
      grp.push({ a: a, b: b, l: l, r: r });
    }
    flush();
    return polys;
  }
  lab.room = { RM: RM, GBOX: GBOX, CBOX: CBOX, collide: collide, clearance: clearance, arcHit: arcHit, arcClear: arcClear, arcLimit: arcLimit, beamM: beamM, gantryM: gantryM, couchM: couchM, targetHull: targetHull, fieldCover: fieldCover, aperture: roomAperture, aperturePolys: aperturePolys, sat: sat, obb: obb, RDEF: RDEF };

  // ---- the page of the room
  let RV = null;        // { v (3D view) or st2 (2D stage), nodes, labels, tiles, play, ... }
  function roomDestroy() {
    if (!RV) return;
    if (RV.v) RV.v.destroy(); if (RV.st2) RV.st2.destroy();
    clearTimeout(RV.mt); clearTimeout(RV.ct);
    const on = !!RV.play; RV = null;
    if (on && ST) ST.wb.busy(false, { done: false });
  }
  function viewRoom(full) {
    const s = ST.s, R = s.room, wb = ST.wb, U = ui();
    RV = { play: null, nodes: {}, labels: {}, tiles: {}, apKey: '', hit: null };
    if (full) {
      const set = (k, v) => roomSet({ [k]: v });
      const C = RV.ctl = {};
      C.g = U.slider({ id: 'machines-room-g', label: 'Gantry angle', min: 0, max: 359, step: 1, value: R.g, unit: '°', onChange: v => set('g', v), help: 'IEC 61217 as this program reads it: 0° is a beam from above; the angle grows clockwise as seen from the foot of the couch, so 90° puts the source on your right as you face the gantry (the patient’s left for a patient lying head first on their back).' });
      C.a0 = U.number({ id: 'machines-room-a0', label: 'Arc start', value: R.a0, min: 0, max: 359, step: 1, unit: '°', onChange: v => set('a0', norm360(v)) });
      C.a1 = U.number({ id: 'machines-room-a1', label: 'Arc stop', value: R.a1, min: 0, max: 359, step: 1, unit: '°', onChange: v => set('a1', norm360(v)) });
      C.dir = U.seg({ id: 'machines-room-dir', label: 'Arc direction', items: [[1, 'Clockwise'], [-1, 'Anticlockwise']], value: R.dir, size: 'small', onChange: v => set('dir', +v) });
      C.speed = U.seg({ id: 'machines-room-speed', label: 'Arc speed', items: [[1, '6°/s'], [3, '18°/s'], [10, '60°/s']], value: R.speed, size: 'small', onChange: v => set('speed', +v), help: 'A gantry turns at up to about 6° per second (typical, about one turn a minute). The faster settings only make the arc quicker to watch.' });
      C.c = U.slider({ id: 'machines-room-c', label: 'Collimator angle', min: 0, max: 359, step: 1, value: R.c, unit: '°', onChange: v => set('c', v), help: 'The collimator turns the jaws and leaves about the beam axis. A positive angle turns the field anticlockwise in the beam’s-eye view.' });
      C.shape = U.seg({ id: 'machines-room-shape', label: 'Field shaping', items: [['jaws', 'Jaws only'], ['target', 'MLC fitted to the target']], value: R.shape, size: 'small', onChange: v => set('shape', v) });
      C.fx = U.slider({ id: 'machines-room-fx', label: 'Field width, X jaws', min: 1, max: 40, step: 0.5, value: R.fx, unit: 'cm', onChange: v => set('fx', v) });
      C.fy = U.slider({ id: 'machines-room-fy', label: 'Field length, Y jaws', min: 1, max: 40, step: 0.5, value: R.fy, unit: 'cm', onChange: v => set('fy', v) });
      C.margin = U.slider({ id: 'machines-room-margin', label: 'Leaf margin round the target', min: 0, max: 2, step: 0.1, value: R.margin, unit: 'cm', onChange: v => set('margin', v), help: 'A generic MLC of 40 leaf pairs, 1 cm wide at the isocentre. Each pair opens to the target’s outline in the beam’s-eye view plus this margin; the jaws follow the leaves.' });
      C.t = U.slider({ id: 'machines-room-t', label: 'Couch angle', min: -90, max: 90, step: 1, value: R.t, unit: '°', onChange: v => set('t', v), help: 'The couch turns about a vertical axis through the isocentre. Here −90° to 0° stand for 270° to 360° on the IEC scale.' });
      C.las = U.toggle({ id: 'machines-room-lasers', label: 'Lasers', value: R.lasers, onChange: v => set('lasers', v) });
      C.fld = U.toggle({ id: 'machines-room-field', label: 'Light field', value: R.field, onChange: v => set('field', v) });
      C.bev = U.toggle({ id: 'machines-room-bev', label: 'Beam’s-eye view', value: R.bev, onChange: v => set('bev', v) });
      C.lab = U.toggle({ id: 'machines-room-labels', label: 'Labels', value: R.labels, onChange: v => set('labels', v) });
      dock([U.group('Gantry and arc', [C.g, h('div', { class: 'mach-two' }, C.a0, C.a1), C.dir, C.speed]), U.group('Collimator and field', [C.c, C.shape, C.fx, C.fy, C.margin]),
        U.group('Couch', [C.t, U.button({ id: 'machines-room-home', label: 'Gantry, collimator and couch to 0°', size: 'small', kind: 'quiet', icon: 'reset', onClick: () => { roomSet({ g: 0, c: 0, t: 0 }, true); } })]), U.group('Show', [C.las, C.fld, C.bev, C.lab])]);
    }
    // toolbar: play the arc, the beam's-eye inset, then the view tools. The arc is a run (it ends, and its end is the result): the frame's
    // lamp and run line show it going, and the status line says what it met.
    RV.playBtn = U.button({ id: 'machines-room-play', label: 'Play arc', icon: 'play', kind: 'primary', onClick: () => { if (!RV.play) return arcPlay(); arcStop('stopped'); U.announce(RV.status.textContent); } });      // the frame says how a run ended; that the trainee stopped it is said here
    RV.status = h('span', { id: 'machines-room-status', text: 'Beam off' }); wb.status(RV.status);
    wb.own(RV.playBtn);
    if (BL.desktop?.explainRoom) {
      const explain = U.button({ id: 'machines-room-explain', label: 'Explain', kind: 'quiet', size: 'small',
        onClick: () => BL.desktop.explainRoom() });
      explain.setAttribute('aria-haspopup', 'dialog');
      explain.title = 'Explore the beam, collimator leaves and field shape';
      wb.own(explain);
    }
    const holder = h('div', { class: 'mach-room', id: 'machines-room-view' });
    wb.stage.appendChild(holder);
    const v = BL.gl && BL.gl.view(holder, { id: 'machines-3d', studio: true, aspect: 0.62, minH: 300, maxH: 760, fill: true, radius: 430, dprMax: 2,
      camera: { target: [0, -21, -46], dist: 723, yaw: 41, pitch: 14, fov: 36, minDist: 40, maxDist: 1500, minPitch: -12, maxPitch: 89 },
      shadows: { center: [0, -55, -40], radius: 340, dir: [0.18, 1, 0.32] }, fog: [520, 1500, 0.5], label: 'Treatment room in 3D' });
    if (v) {
      RV.v = v; roomScene(v); roomAccess(v);
      if (v.gl && BL.studio && BL.studio.room) {
        const nodes = RV.nodes;
        wb.own(BL.studio.attach(v, 'machines-room-studio', (B, scene, software) =>
          BL.studio.room(B, scene, software, nodes, () => RV?.preview?.room || ST.s.room, v)));
      }
      RV.insetBtn = wb.own(U.button({ id: 'machines-room-inset', label: 'Inset', kind: 'quiet', size: 'small', title: 'Show or hide the beam’s-eye view in the corner', pressed: R.bev, onClick: () => roomSet({ bev: !ST.s.room.bev }) }));
      // the zoom buttons stand last: where the row is narrow the frame moves the last plain buttons into More first, so View and Save stay
      const tb = v.tools('machines-3d', 'treatment-room.png'), zoom = b => /-zoom-(in|out)$/.test(b.id);
      for (const b of tb.filter(q => !zoom(q)).concat(tb.filter(zoom))) wb.own(b);
      const vb = tb.find(b => /-views$/.test(b.id)); if (vb) vb.insertBefore(U.icon('eye', { size: 16 }), vb.firstChild);       // a narrow row hides the words of its tools: View keeps a picture, as Save does
      if (v.objectsEl) pan(h('div', { class: 'screen mach-objs' }, v.objectsEl));       // the list of parts stands with the analysis, so the picture has the whole stage
    } else {
      if (BL.gl) holder.appendChild(BL.gl.note('This browser does not offer WebGL 2, so the room is drawn in 2D: seen from the foot of the couch and from above.', { id: 'machines-room-note' }));
      const cv = h('canvas', { id: 'machines-room-2d' });
      holder.appendChild(cv);
      RV.st2 = U.stage(cv, { world: { x0: 0, x1: 100, y0: 0, y1: 50 }, aspect: 0.5, minH: 240, maxH: 480, zoom: false, pad: 0, draw: room2d, label: 'The room in 2D: gantry, couch and beam seen from the foot of the couch and from above', describe: () => (RV && ST ? roomSentence() : '') });
    }
    wb.hint(h('span', { id: 'machines-room-foot', text: 'Generic linac, schematic: not any manufacturer’s machine. Sizes are typical, in centimetres.' }));
    ST.offs.push(U.onMotion(() => { if (RV && RV.play && !RV.play.force && U.motionPaused()) RV.play.step(1e9); }));      // motion paused: the arc goes to its end at once
    // tiles
    const T = RV.tiles;
    T.g = U.tile({ id: 'machines-room-tile-g', label: 'Gantry', unit: '°', format: x => fmt.fix(x, 0), help: 'The angle of IEC 61217: at 0° the beam comes from above.' });
    T.c = U.tile({ id: 'machines-room-tile-c', label: 'Collimator', unit: '°', format: x => fmt.fix(x, 0) });
    T.t = U.tile({ id: 'machines-room-tile-t', label: 'Couch (IEC)', unit: '°', format: x => fmt.fix(x, 0), help: 'The angle of IEC 61217. Left and right are as seen facing the gantry.' });
    T.cl = U.tile({ id: 'machines-room-tile-clear', label: 'Gap between gantry and couch', unit: 'cm', help: 'The smallest gap between the treatment head (or the collimator or arm) and the couch top, column, base or phantom, from boxes drawn round each part. A real check uses the machine’s own models and a dry run.' });
    wb.strip.set([T.cl, T.g, T.c, T.t], { lead: 0 });
    // panels
    RV.arcOut = h('div', { id: 'machines-room-arc' });
    pan(U.panel('Collision check for the arc', [RV.arcOut, h('p', { class: 'small dim', text: 'The arc is checked every half degree before it plays; while it plays the gap is measured at every frame. The parts are boxes drawn round the head, the collimator, the gantry arm, the couch top, the column, the base and the phantom, so the gap shown errs on the safe side by up to a few centimetres at the corners.' })], { id: 'machines-room-arc-panel' }));
    pan(U.panel('Reading the room', [h('ul', { class: 'mach-room-list' },
      h('li', null, h('b', { text: 'Gantry: ' }), 'turns the head round the patient on an axis through the isocentre. 0° is a beam from above; 90° comes in from the right as you face the gantry from the foot of the couch.'),
      h('li', null, h('b', { text: 'Collimator: ' }), 'turns the jaws and leaves about the beam axis, so a field can be lined up with an elongated target.'),
      h('li', null, h('b', { text: 'Couch: ' }), 'turns about a vertical axis through the isocentre. A turned couch with an arc gives a non-coplanar beam, which spreads the entrance dose but brings the head close to the couch.'),
      h('li', null, h('b', { text: 'Isocentre and lasers: ' }), 'the three red lines are where the laser planes through the isocentre fall on the surfaces; the light field is the shape of the beam drawn in light.'),
      h('li', null, h('b', { text: 'Beam’s-eye view: ' }), 'the inset looks from the source down the beam: the field outline turns with the collimator.')),
      h('p', { class: 'small dim' }, 'A generic C-arm linac, drawn for this page: ', cite(GENERIC_REF, 'Chapter 5'), ' describes the parts of a medical linac in general. The beam is drawn as a glow so you can see where it goes; radiation itself is invisible.')], { id: 'machines-room-read', span: 'all' }));
    roomSet({}, false, true);
  }
  // ---- the 3D scene
  function roomScene(v) {
    const G = BL.gl, g = G.geo, m = G.m4, F = RM.floor, N = RV.nodes, Lb = RV.labels;
    const hw = { spec: [0.32, 46], rim: 0.16, lasers: false };
    const mk = (geom, mat, local, frame) => { const n = v.mesh(geom, Object.assign({}, hw, mat)); n.local = local || m.id(); n.frame = frame || 'room'; return n; };
    // the room: floor, two walls (the lasers fall on these, on the couch top and on the phantom)
    N.floor = mk(g.plane(1100, 1100, 1, 1), { color: '#161e2a', grid: [50, 0.34], spec: [0.12, 16], rim: 0, cast: false, lasers: true }, m.T(0, F, 0));
    N.wallB = mk(g.plane(1100, 380, 1, 1), { color: '#1b2533', spec: [0.04, 8], rim: 0, cast: false, lasers: true }, m.chain(m.T(0, F + 190, -340), m.RX(Math.PI / 2)));
    N.wallL = mk(g.plane(380, 1100, 1, 1), { color: '#19222f', spec: [0.04, 8], rim: 0, cast: false, lasers: true }, m.chain(m.T(-440, F + 190, 0), m.RZ(-Math.PI / 2)));
    // the gantry stand (fixed) and the rotating parts
    N.stand = mk(g.roundBox(210, 262, 112, 14, 6), { color: '#cfd4da' }, m.T(0, F + 131, -206));
    N.drum = mk(g.merge([[g.cylinder(112, 112, 8, 96), m.RX(Math.PI / 2)], [g.torus(104, 1.4, 96, 8), m.chain(m.T(0, 0, 4.1), m.RX(Math.PI / 2))]]), { color: '#bfc5cc', layer: 'main' }, m.T(0, 0, -146), 'gantry');
    N.arm = mk(g.roundBox(60, 32, 114, 10), { color: '#d6dade', layer: 'main' }, m.T(0, 108, -88), 'gantry');
    N.head = mk(g.roundBox(72, 58, 74, 14), { color: '#dde1e5', layer: 'main' }, m.T(0, 87, -3), 'gantry');
    N.band = mk(g.roundBox(72.8, 4, 74.8, 1.8), { color: '#8f99a5', layer: 'main' }, m.T(0, 66, -3), 'gantry');
    N.coll = mk(g.lathe([[0, 42], [24, 42], [28.5, 43.6], [30.2, 49], [31.6, 57.6], [27, 58.4]], 72), { color: '#b3bac3', layer: 'main' }, m.id(), 'coll');
    N.win = mk(g.merge([[g.cylinder(19, 19, 0.3, 48), m.T(0, 41.7, 0)]]), { color: '#0c1118', mode: 'flat', layer: 'main' }, m.id(), 'coll');
    N.cross = mk(g.merge([[g.box(36, 0.3, 0.7), m.T(0, 41.45, 0)], [g.box(0.7, 0.3, 36), m.T(0, 41.45, 0)]]), { color: '#5d6878', mode: 'flat', layer: 'main' }, m.id(), 'coll');
    // the couch and the phantom
    N.turn = mk(g.cylinder(120, 120, 1.2, 96), { color: '#283040', spec: [0.2, 30], rim: 0 }, m.T(0, F + 0.6, 0), 'couch');
    N.ring = mk(g.torus(120, 0.8, 120, 6), { color: '#4f5a6c', rim: 0 }, m.T(0, F + 1.2, 0), 'couch');
    N.base = mk(g.roundBox(64, 59, 80, 8), { color: '#c3c8ce' }, m.T(0, -99.5, 100), 'couch');
    N.column = mk(g.roundBox(48, 48, 50, 6), { color: '#a7aeb7' }, m.T(0, -46, 105), 'couch');
    N.top = mk(g.roundBox(52, 5, 210, 2.2, 4), { color: '#2a2f37', spec: [0.5, 70], field: true, lasers: true }, m.T(0, -13.5, 45), 'couch');
    N.rails = mk(g.merge([[g.box(1.6, 2.6, 200), m.T(-26.7, -13.5, 45)], [g.box(1.6, 2.6, 200), m.T(26.7, -13.5, 45)]]), { color: '#6a7380' }, m.id(), 'couch');
    N.phantom = mk(g.merge([[g.cylinder(1, 1, PHL, 96), m.chain(m.S(PHA, PHB, 1), m.RX(Math.PI / 2))]]), { color: '#8fbbe8', alpha: 0.5, spec: [0.9, 90], rim: 0.55, field: true, lasers: true, cast: false, order: 1 }, m.id(), 'couch');
    N.target = mk(g.sphere(1, 40, 20), { color: '#ff6b81', emit: '#ff6b81', emitK: 0.22, spec: [0.6, 60], cast: false }, m.chain(m.RY(TGT_ROT * D2R), m.S(TGT[0], TGT[1], TGT[2])), 'couch');
    // the isocentre: a small glowing point
    N.iso = v.points(G.pts().add([0, 0, 0], [1, 1, 1], 0.95, 9).done(), { depthTest: false });
    // labels pinned to parts: [anchor in its frame, frame, options]
    const L = (key, text, p, frame, o) => { Lb[key] = v.label(text, p, o); Lb[key].anchor = p; Lb[key].frame = frame; };
    // Use the space either side of the apparatus for callouts. On narrow
    // stages the inset leaves less room to the right of the head end.
    const small = () => v.w > 0 && v.w < 460, wide = () => v.w >= 610 && v.h >= 325;
    L('gantry', 'Gantry', [0, 118, -40], 'gantry', { leader: true, get dy() { return wide() ? -32 : -8; }, priority: 4 });
    L('coll', 'Collimator', [31, 48, 0], 'coll', { leader: true, align: 'left', get dx() { return wide() ? 53 : 6; }, dy: -10, priority: 4 });
    L('couch', 'Couch', [26, -60, 112], 'couch', { leader: true, align: 'left', get dx() { return wide() ? 36 : 6; }, dy: 9, priority: 4 });
    L('phantom', 'Phantom', [-PHA, 6, 22], 'couch', { leader: true, align: 'right', get dx() { return wide() ? -70 : -6; }, get dy() { return small() ? 8 : wide() ? -28 : -8; }, priority: 4.5 });
    L('iso', 'Isocentre', [0, 0, 0], 'room', { leader: true, align: 'left', get dx() { return wide() ? 82 : 12; }, dy: 18, class: 'lamp', priority: 6 });
    L('target', 'Target', [-TGT[0], 1, 0], 'couch', { leader: true, align: 'right', get dx() { return wide() ? -84 : -12; }, dy: 4, priority: 5 });
    // these two tell the trainee which way the patient lies (a mission rests on them), so they go before the names of the machine's
    // parts; on a small stage the head end's stands to the left, clear of the inset
    L('left', 'Patient’s left', [PHA + 1, -2, 26], 'couch', { leader: true, align: 'left', get dx() { return wide() ? 65 : 6; }, get dy() { return small() ? 44 : wide() ? 56 : 34; }, class: 'dim', priority: 5.8 });
    L('head', 'Head end', [0, PHB + 1, -PHL / 2], 'couch', { leader: true, get align() { return small() ? 'right' : 'left'; }, get dx() { return small() ? -6 : wide() ? 64 : 6; }, get dy() { return small() ? -10 : 6; }, class: 'dim', priority: 5.7 });
    L('lasers', 'Lasers', [-439, 6, 28], 'room', { class: 'dim', priority: 1 });
    L('warn', 'Collision', [0, 0, 0], 'room', { class: 'warn', priority: 10, always: true }); Lb.warn.show(false);
    // the inset: looking from the source along the beam (the field turns with the collimator; the patient does not)
    RV.insetSpec = { title: 'Beam’s-eye view', rect: (w, hh) => { const sz = Math.round(Math.max(118, Math.min(250, w * 0.3, hh * 0.44))); return { x: w - sz - 10, y: 10, w: sz, h: sz }; },
      camera: () => { const R = ST.s.room, B0 = beamM(R.g, 0), src = m.apply(B0, [0, 0, RM.sad]), up = m.dir(B0, [0, 1, 0]), half = insetHalf();
        return { eye: src, target: [0, 0, 0], up: up, fov: 2 * Math.atan(half / RM.sad) / D2R, near: 30, far: 420 }; } };
  }
  // The half width, in cm at the isocentre, of what the beam's-eye inset shows (the camera looks from the source at the isocentre plane).
  function insetHalf() { const ap = RV && RV.ap, j = ap ? ap.jaws : [-5, 5, -5, 5]; return Math.max(7, Math.min(24, Math.max(-j[0], j[1], -j[2], j[3]) * 1.45 + 2)); }
  // The inset is the brightest thing on the page: a dark film goes over it and the field's outline over the film, in the accent colour,
  // as an SVG in the inset's frame (the jaws, and the leaf edges when the aperture is leaf-shaped, turned with the collimator). Its unit
  // square is the frame: x cm at the isocentre is x / half of half the width, and the camera turns with the gantry but not the collimator.
  function roomInsetOutline() {
    const v = RV && RV.v, f = v && v.insetFrame && v.insetFrame();
    if (!f) return;
    const R = ST.s.room, ap = RV.ap, half = insetHalf(), a = R.c * D2R, ca = Math.cos(a), sa = Math.sin(a), NS = 'http://www.w3.org/2000/svg';
    const el = (name, at) => { const e = document.createElementNS(NS, name); for (const k of Object.keys(at)) e.setAttribute(k, at[k]); return e; };
    const pts = P => P.map(q => { const X = q[0] * ca - q[1] * sa, Y = q[0] * sa + q[1] * ca; return (+(X / half).toFixed(5)) + ',' + (+(-Y / half).toFixed(5)); }).join(' ');
    const off = getComputedStyle(f).boxSizing === 'border-box' ? 1 : 0;           // the picture starts at the frame's outer edge
    const svg = el('svg', { class: 'mach-inset-out', viewBox: '-1 -1 2 2', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false', 'data-half': String(half) });
    svg.style.left = svg.style.top = (-off) + 'px'; svg.style.width = svg.style.height = 'calc(100% + ' + 2 * off + 'px)';
    svg.appendChild(el('rect', { class: 'mach-film', x: -1, y: -1, width: 2, height: 2 }));
    const j = ap.jaws;
    if (j[1] > j[0] && j[3] > j[2]) {
      svg.appendChild(el('polygon', { class: 'mach-out-jaws' + (ap.leaves ? ' dashed' : ''), 'data-kind': 'jaws', points: pts([[j[0], j[2]], [j[1], j[2]], [j[1], j[3]], [j[0], j[3]]]) }));
      if (ap.leaves) for (const P of aperturePolys(ap)) svg.appendChild(el('polygon', { class: 'mach-out-leaves', 'data-kind': 'leaves', points: pts(P) }));
    }
    f.classList.add('mach-inset');
    f.appendChild(svg);
  }
  // the light field on the surfaces (brighter while its entry in the list is hovered or focused)
  function roomField() {
    const v = RV.v, R = RV.preview?.room || ST.s.room, ap = RV.preview?.ap || RV.ap, m = BL.gl.m4, Bm = beamM(R.g, R.c);
    v.setField(R.field && ap.jaws[1] > ap.jaws[0] ? { src: m.apply(Bm, [0, 0, RM.sad]), inv: m.inv(Bm), sad: RM.sad, jaws: ap.jaws, leaves: ap.leaves, leafW: RM.leafW, leafN: RM.leafN, col: RV.fldHl ? BL.gl.col('--lightfield') : undefined } : null);
  }
  // ---- scene access: the parts that can be picked, the list of objects in the page, viewpoints and the clip
  function roomAccess(v) {
    const N = RV.nodes, m = BL.gl.m4, R = () => ST.s.room, f0 = x => fmt.fix(x, 0), size = () => { const j = RV.ap ? RV.ap.jaws : [0, 0, 0, 0]; return fmt.fix(j[1] - j[0], 1) + ' × ' + fmt.fix(j[3] - j[2], 1) + ' cm'; };
    const PK = { gantry: { id: 'gantry', name: 'Gantry' }, head: { id: 'head', name: 'Collimator head' }, couch: { id: 'couch', name: 'Couch' }, phantom: { id: 'phantom', name: 'Phantom' }, target: { id: 'target', name: 'Target', front: true } };
    const parts = { gantry: ['stand', 'drum', 'arm'], head: ['head', 'band', 'coll', 'win', 'cross'], couch: ['turn', 'ring', 'base', 'column', 'top', 'rails'], phantom: ['phantom'], target: ['target'] };
    for (const id of Object.keys(parts)) for (const k of parts[id]) v.markPick(N[k], PK[id]);
    v.objectInfo('gantry', { position: () => [0, 0, -146], state: () => 'angle ' + f0(R().g) + '° (IEC 61217)' });
    v.objectInfo('head', { state: () => 'collimator ' + f0(R().c) + '°, field ' + size() + ' at the isocentre' });
    v.objectInfo('couch', { position: () => m.apply(couchM(R().t), [0, -13.5, 45]), state: () => 'angle ' + f0(norm360(R().t)) + '° (IEC), top 52 cm wide' });
    v.objectInfo('phantom', { state: () => 'elliptic cylinder, ' + f0(2 * PHA) + ' × ' + f0(2 * PHB) + ' cm, ' + f0(PHL) + ' cm long' });
    v.objectInfo('target', { state: () => 'ellipsoid, ' + fmt.fix(2 * TGT[0], 1) + ' × ' + fmt.fix(2 * TGT[1], 1) + ' × ' + fmt.fix(2 * TGT[2], 1) + ' cm, in the phantom' });
    v.objectInfo('beam', { state: () => (RV.play ? 'beam on, arc running' : 'beam off') + ', field ' + size() });
    v.objectInfo('lasers', { name: 'Lasers', virtual: true, position: () => [0, 0, 0], state: () => (R().lasers ? 'on: three planes through the isocentre' : 'off'),
      highlight: L => { const l = RV.labels.lasers; if (l) { l.set('Lasers', L ? 'lamp' : 'dim'); l.show(R().labels || L > 0); } } });
    v.objectInfo('field', { name: 'Light field', virtual: true, position: () => [0, 0, 0], state: () => (R().field ? 'on: ' + size() + ' at the isocentre' : 'off'),
      highlight: L => { RV.fldHl = L > 0; if (RV.ap) roomField(); } });
    // Beam's-eye: the source is inside the head, so its casing is hidden while the camera is in it. Leaving the viewpoint (by
    // moving the camera by hand, or another viewpoint) gives the beam its glow back; the casing comes back once the camera is
    // out of the head's box, so a small turn from the source never puts the camera inside a solid casing.
    let bevOut = false;
    const casing = () => {
      if (!bevOut) return;
      const b = BL.gl.nodeBounds(N.head), e = BL.gl.orbitEye(v.cam), inside = !!b && [0, 1, 2].every(a => e[a] > b.lo[a] - 3 && e[a] < b.hi[a] + 3);
      if (!inside) { bevOut = false; for (const k of parts.head) N[k].show(true); }
    };
    v.afterDraw.push(casing);
    v.presets(['front', 'side', 'top', { id: 'bev', label: 'Beam’s-eye', sub: 'From the source, along the beam', title: 'Look along the beam from the source, for the gantry and couch angles now (the collimator’s turn shows in the inset)',
      enter: () => { bevOut = false; RV.bevOn = true; beamGlow(); for (const k of parts.head) N[k].show(false); }, leave: () => { RV.bevOn = false; beamGlow(); bevOut = true; casing(); },
      camera: () => { const Rm = R(), Bm = beamM(Rm.g, Rm.c), a = BL.gl.viewAngles(m.dir(Bm, [0, 0, 1])); return { target: m.apply(Bm, [0, 0, RM.sad - 70]), dist: 70, yaw: a.yaw, pitch: a.pitch }; } }]);
    v.clipSource({ seconds: 40, fps: 30, file: 'treatment-room-arc', title: 'Record the arc as a video and save it', start: () => { arcStop('stopped'); arcPlay(true); }, isDone: () => !RV || !RV.play, stop: () => arcStop('stopped') });
    v.enableObjects({ units: 'cm', axes: 'Positions are in centimetres from the isocentre: x to the right and y up as seen from the foot of the couch, z towards the foot of the couch.' });
  }
  // the beam's glow: brighter while the beam is on (the arc running), faint while the camera looks down it from the source
  const BEAM_GLOW = { off: 0.95, on: 1.7, bev: 0.1 };
  function beamGlow() { const n = RV && RV.nodes.beam; if (n) n.set({ alpha: RV.bevOn ? BEAM_GLOW.bev : RV.play ? BEAM_GLOW.on : BEAM_GLOW.off }); }
  // the beam (a glowing frustum from just below the collimator to 75 cm past the isocentre) and the beam's-eye overlay
  function roomBeam(ap) {
    const v = RV.v, G = BL.gl, polys = aperturePolys(ap), zt = RM.sad - 56, zb = -75, kt = (RM.sad - zt) / RM.sad, kb = (RM.sad - zb) / RM.sad;
    const pos = [], nrm = [], idx = [];
    for (const P of polys) for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) continue;
      const q = [[a[0] * kt, a[1] * kt, zt], [b[0] * kt, b[1] * kt, zt], [b[0] * kb, b[1] * kb, zb], [a[0] * kb, a[1] * kb, zb]];
      const n = G.v3.norm(G.v3.cross(G.v3.sub(q[1], q[0]), G.v3.sub(q[3], q[0]))), base = pos.length / 3;
      for (const p of q) { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geom = { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(pos.length / 3 * 2), idx: new Uint32Array(idx) };
    if (RV.nodes.beam) RV.nodes.beam.setData(geom); else RV.nodes.beam = v.mesh(geom, { mode: 'glow', color: '--lamp', alpha: 0.95, layer: 'main', pick: { id: 'beam', name: 'Beam', weak: true } });
    // overlay for the beam's-eye view: the aperture outline (lamp colour on a dark edge), the jaws (dashed when leaves shape the
    // field) and the crosshair with 1 cm ticks, dark like its shadow in a light field
    const S = G.segs(), lamp = G.col('--lamp'), dark = G.col('#0b1018'), dim = G.col('--screen-dim');
    for (const P of polys) S.path(P.map(p => [p[0], p[1], 0]), dark, 0.75, 4.6, true);
    for (const P of polys) S.path(P.map(p => [p[0], p[1], 0]), lamp, 1, 2, true);
    const j = ap.jaws, W = 22;
    S.add([-W, 0, 0], [W, 0, 0], dark, 0.8, 1.2); S.add([0, -W, 0], [0, W, 0], dark, 0.8, 1.2);
    for (let t = -20; t <= 20; t++) if (t) { const k = t % 5 ? 0.25 : 0.6; S.add([t, -k, 0], [t, k, 0], dark, 0.8, 1.2); S.add([-k, t, 0], [k, t, 0], dark, 0.8, 1.2); }
    const sj = G.segs(); if (ap.leaves && j[1] > j[0]) sj.path([[j[0], j[2], 0], [j[1], j[2], 0], [j[1], j[3], 0], [j[0], j[3], 0]], dim, 0.9, 1.4, true);
    if (RV.nodes.bevLines) RV.nodes.bevLines.setData(S.done()); else RV.nodes.bevLines = v.lines(S.done(), { layer: 'inset', depthTest: false });
    if (RV.nodes.bevJaws) RV.nodes.bevJaws.setData(sj.done()); else RV.nodes.bevJaws = v.lines(sj.done(), { layer: 'inset', depthTest: false, dash: [0.8, 0.6] });
  }
  const roomApKey = r => JSON.stringify([r.shape, r.fx, r.fy, r.margin, r.shape === 'target' ? [r.g, r.c, r.t] : 0]);
  // Everything that follows a change to the actual setup.
  function roomSet(patch, save2, first) {
    if (!RV) return;
    const R = ST.s.room;
    Object.assign(R, patch || {});
    R.g = norm360(R.g); R.c = norm360(R.c);
    if (save2 !== false) save();
    if (patch && RV.ctl) { for (const k of ['g', 'c', 't', 'bev']) if (k in patch && RV.ctl[k] && RV.ctl[k].value !== R[k]) RV.ctl[k].value = R[k]; }
    const ap = RV.ap = roomAperture(R);
    if (RV.ctl) { RV.ctl.fx.setDisabled(R.shape === 'target'); RV.ctl.fy.setDisabled(R.shape === 'target'); RV.ctl.margin.hidden = R.shape !== 'target'; }
    const hit = collide(R.g, R.t, 0), gap = hit ? 0 : clearance(R.g, R.t);
    if (RV.insetBtn) RV.insetBtn.setPressed(R.bev);
    RV.hit = hit;
    RV.preview = null;
    drawRoomPose(R, ap, hit, first);
    roomReadouts(R, ap, hit, gap, first);
  }
  // The explainer reuses exactly this projection, without changing settings,
  // the reported clearance, the learner's records or the running mission.
  function drawRoomPose(R, ap, hit, first) {
    const apKey = roomApKey(R);
    if (RV.v) {
      const v = RV.v, m = BL.gl.m4, GM = gantryM(R.g), CM = couchM(R.t), CO = m.mul(GM, m.RY(R.c * D2R)), Bm = beamM(R.g, R.c), N = RV.nodes;
      const frameM = f => (f === 'gantry' ? GM : f === 'coll' ? CO : f === 'couch' ? CM : null);
      for (const k of Object.keys(N)) { const n = N[k]; if (!n.local) continue; const F = frameM(n.frame); n.setM(F ? m.mul(F, n.local) : n.local); }
      if (apKey !== RV.apKey) { RV.apKey = apKey; roomBeam(ap); }
      N.beam.setM(Bm); N.bevLines.setM(Bm); N.bevJaws.setM(Bm);
      N.beam.set({ glow: m.apply(Bm, [0, 0, RM.sad]).concat([70]) });
      v.setLasers(R.lasers ? { iso: [0, 0, 0] } : null);
      roomField();
      // The inset's camera reads the live gantry angle on every draw. Keep
      // its frame and vector overlay while the projected aperture is unchanged.
      const insetKey = R.bev ? R.c + '/' + apKey : '';
      if (insetKey !== RV.insetKey) {
        RV.insetKey = insetKey;
        v.setInset(R.bev ? RV.insetSpec : null);
        roomInsetOutline();
      }
      // collision: the parts that touch glow red
      const red = '#ff4d5e', gN = [N.head, N.coll, N.arm], cN = [N.top, N.column, N.base, N.phantom, N.phantom, N.phantom];
      for (const n of gN.concat(cN)) n.set({ emit: null });
      if (hit) { gN[hit.gi].set({ emit: red, emitK: 0.55 }); cN[hit.ci].set({ emit: red, emitK: 0.55 }); }
      const Lb = RV.labels;
      for (const k of Object.keys(Lb)) { const l = Lb[k]; if (k === 'warn') continue; const F = frameM(l.frame); l.move(F ? m.apply(F, l.anchor) : l.anchor); l.show(R.labels); }
      Lb.warn.move(hit ? hit.at : [0, 0, 0]); Lb.warn.set(hit ? 'Collision: ' + hit.what : 'Collision'); Lb.warn.show(!!hit);
      Lb.target.show(R.labels); Lb.left.show(R.labels);
      v.setLabel(RV.preview ? 'Gantry preview at ' + fmt.fix(R.g, 0) + '°' : 'Treatment room in 3D: ' + roomSentence());
      if (first) v.setHome({});
      v.updateObjects();
    } else if (RV.st2) RV.st2.redraw();
  }
  lab.previewRoomAngle = function (angle) {
    if (!BL.desktop || !RV || !ST || RV.play) return null;
    if (angle === null) {
      if (RV.preview) {
        RV.preview = null;
        drawRoomPose(ST.s.room, RV.ap, RV.hit, false);
      }
      return null;
    }
    if (!Number.isFinite(angle) || angle < 0 || angle > 360) return null;
    const room = { ...ST.s.room, g: norm360(angle), bev: false, labels: false, lasers: false, field: true };
    const ap = roomAperture(room), hit = collide(room.g, room.t, 0);
    RV.preview = { room, ap, hit };
    drawRoomPose(room, ap, hit, false);
    return { angle: room.g, collision: hit ? hit.what : '' };
  };
  function roomReadouts(R, ap, hit, gap, first) {
    // tiles and the state line
    const T = RV.tiles;
    T.g.update({ value: R.g, sub: '0° is a beam from above' }); T.c.update({ value: R.c, sub: 'field ' + fmt.fix(ap.jaws[1] - ap.jaws[0], 1) + ' × ' + fmt.fix(ap.jaws[3] - ap.jaws[2], 1) + ' cm' }); T.t.update({ value: norm360(R.t), sub: R.t ? (R.t > 0 ? 'foot swung ' + fmt.fix(R.t, 0) + '° to the right' : 'foot swung ' + fmt.fix(-R.t, 0) + '° to the left') : 'along the gantry axis' });
    T.cl.update(hit ? { value: 0, state: 'bad', stateLabel: 'Collision', sub: hit.what } : { value: isFinite(gap) ? fmt.fix(gap, 1) : '> 60', state: gap >= 10 ? 'good' : 'warn', stateLabel: gap >= 10 ? 'Clear' : 'Close', sub: gap < 10 ? 'less than 10 cm: check with care' : 'from the boxes round each part' });
    if (!RV.play) setStatus(hit ? 'Collision: ' + hit.what : BL.desktop ? 'Beam off · Path preview' : 'Beam off', hit ? ['Collision', 'bad'] : null);
    // the arc ahead: checked when its settings or the couch change (after a pause while a slider moves)
    clearTimeout(RV.ct); RV.ct = setTimeout(roomArcInfo, first ? 0 : 160);
    clearTimeout(RV.mt); RV.mt = setTimeout(() => roomMissions('set'), 450);
  }
  // the room as one sentence: the name of the picture and its state
  function roomSentence() { const R = ST.s.room, j = RV.ap.jaws; return 'gantry ' + fmt.fix(R.g, 0) + '°, collimator ' + fmt.fix(R.c, 0) + '°, couch ' + fmt.fix(norm360(R.t), 0) + '°, field ' + fmt.fix(j[1] - j[0], 1) + ' by ' + fmt.fix(j[3] - j[2], 1) + ' cm' + (RV.hit ? '. The ' + RV.hit.what + ' collide.' : '.'); }
  // the words of the status line; chip: [text, kind] or none
  function setStatus(t, chip) {
    if (!RV) return; const key = chip ? chip.join('|') : '';
    RV.status.textContent = t;
    if (key !== RV.chip) { RV.chip = key; ST.wb.status(RV.status, chip ? { chip: { text: chip[0], kind: chip[1] } } : {}); }
  }
  function roomArcInfo() {
    if (!RV || !RV.arcOut) return;
    const R = ST.s.room, hit = arcHit(R.a0, R.a1, R.dir, R.t), cl = arcClear(R.a0, R.a1, R.dir, R.t), sp = arcSpan(R.a0, R.a1, R.dir);
    BL.clear(RV.arcOut);
    if (!sp) { RV.arcOut.appendChild(h('p', { id: 'machines-room-arc-verdict', text: NOARC })); return; }
    RV.arcOut.appendChild(h('p', null, h('b', { text: 'Arc ' + fmt.fix(R.a0, 0) + '° to ' + fmt.fix(R.a1, 0) + '°, ' + (R.dir > 0 ? 'clockwise' : 'anticlockwise') + ' (' + fmt.fix(sp, 0) + '°), couch at ' + fmt.fix(norm360(R.t), 0) + '°: ' }),
      hit ? h('span', { class: 'mach-bad-t', id: 'machines-room-arc-verdict', text: 'the ' + hit.what + ' would collide at gantry ' + fmt.fix(hit.at, 1) + '°.' }) : h('span', { id: 'machines-room-arc-verdict', text: 'clear all the way; the smallest gap is ' + (isFinite(cl.min) ? fmt.fix(cl.min, 1) + ' cm at gantry ' + fmt.fix(cl.at, 0) + '°' : 'over 60 cm') + '.' })));
  }
  // ---- the arc: one run. It starts with the frame's run state and ends with it, and the frame says the end once.
  const NOARC = 'Start and stop are the same angle, so there is no arc to play.';
  const playFace = on => RV.playBtn.setLabel(on ? 'Stop' : 'Play arc', on ? 'stop' : 'play');
  function arcPlay(force) {
    if (!RV || RV.play) return;
    const R = ST.s.room, wb = ST.wb, sp = arcSpan(R.a0, R.a1, R.dir), pre = arcHit(R.a0, R.a1, R.dir, R.t);
    if (!sp) { roomSet({ g: R.a0 }, true); setStatus(NOARC, RV.hit ? ['Collision', 'bad'] : null); ui().announce(NOARC); return; }
    const running = () => { setStatus('Arc running: gantry ' + fmt.fix(ST.s.room.g, 0) + '°'); wb.busy(true, { value: RV.play.s, max: sp || 1 }); };
    RV.play = { s: 0, span: sp, hit: pre, force: !!force };
    wb.busy(true, { label: 'Arc', stop: true, lamp: 'Beam on', value: 0, max: sp || 1 });
    playFace(true); beamGlow();
    roomSet({ g: R.a0 }, true); running();
    const step = RV.play.step = ds => {
      const P = RV && RV.play; if (!P) return false;
      const R2 = ST.s.room, next = Math.min(P.span, P.s + ds);
      if (P.hit && next >= P.hit.done) { roomSet({ g: norm360(R2.a0 + R2.dir * Math.max(0, P.hit.done - 0.5)) }, true); arcStop('hit', 'Stopped before a collision: ' + P.hit.what + ' at ' + fmt.fix(P.hit.at, 1) + '°'); return false; }
      P.s = next; roomSet({ g: norm360(R2.a0 + R2.dir * next) }, false);
      if (next >= P.span - 1e-9) { save(); arcStop('clear', 'Arc complete: ' + fmt.fix(P.span, 0) + '° without a collision'); roomMissions('arc'); return false; }
      running(); return true;
    };
    if ((ui().motionPaused() && !force) || !RV.v) { step(1e9); return; }
    RV.stopLoop = RV.v.animate(dt => step(6 * R.speed * dt));
  }
  // how: 'clear', 'hit' (stopped before a collision) or 'stopped' (by the trainee, or by the end of a clip)
  function arcStop(how, msg) {
    if (!RV || !RV.play) return;
    RV.play = null; if (RV.stopLoop) { RV.stopLoop(); RV.stopLoop = null; }       // a run started in the same frame must not find this one's loop
    beamGlow(); playFace(false); save();
    setStatus(msg || 'Arc stopped at gantry ' + fmt.fix(ST.s.room.g, 0) + '°', how === 'hit' ? ['Not clear', 'bad'] : how === 'clear' ? ['Arc clear', 'good'] : null);
    ST.wb.busy(false, how === 'stopped' ? { done: false } : { say: msg + '.' });
  }
  // ---- missions of the room
  // the starting set-ups of the two missions below, read from their presets (PRESETS 'bev' and 'arc')
  const BEV_START_AREA = 14 * 14, ARC_START_COUCH = 90, MISSION_START = { 'machines-lateral': 'room', 'machines-field': 'bev', 'machines-arc': 'arc' };
  function roomMissions(why) {
    if (!RV || !BL.missions) return;
    const M = BL.missions, act = M.active(), R = ST.s.room;
    if (act === 'machines-lateral') {
      const d = Math.abs(((R.g - 90 + 540) % 360) - 180);
      if (d <= 20) M.step(act, 0);
      if (d <= 5) { M.step(act, 1); M.complete(act, { stars: d <= 1 ? (R.c === 0 && R.t === 0 ? 3 : 2) : 1, value: R.g, unit: '°', note: 'Gantry angle' }); }
    } else if (act === 'machines-field') {
      // The set-up the mission starts from is the 'bev' preset: a 14 × 14 cm field, which already covers the target with the
      // margin. So covering the target is not the task by itself: the trainee has to cover it with a field smaller than that
      // one (by turning the collimator and closing the jaws in), and nothing is credited while the field is still as large as
      // at the start.
      if (R.c !== 0) M.step(act, 0);
      const f = fieldCover(R);
      if (f.ok && f.area < BEV_START_AREA - 1e-9) { M.step(act, 1); const r = f.area / f.best; M.complete(act, { stars: r <= 1.06 ? 3 : r <= 1.25 ? 2 : 1, value: f.area, unit: 'cm²', note: 'Field area (smallest that covers: ' + fmt.fix(f.best, 0) + ' cm²)' }); }
      else if (!f.ok) M.progress(act, R.c ? 0.4 : 0.1, 'The target is not inside the field with a 0.5 cm margin yet');
    } else if (act === 'machines-arc') {
      // The 'arc' preset starts with the couch at 90°, so the couch has to be turned away from 90° (not just be non-zero).
      if (R.t !== ARC_START_COUCH) M.step(act, 0);
      const right = Math.min(R.a0, R.a1) === 100 && Math.max(R.a0, R.a1) === 140 && arcSpan(R.a0, R.a1, R.dir) === 40;
      if (why === 'arc' && right && R.t >= 10) {
        M.step(act, 1); const lim = arcLimit(), d = lim - R.t;
        M.complete(act, { stars: d <= 1 ? 3 : d <= 5 ? 2 : 1, value: R.t, unit: '°', note: 'Couch angle for a clear arc (the limit is about ' + fmt.fix(lim, 0) + '°)' });
      }
    }
  }
  // ---- the 2D view, when there is no WebGL: from the foot of the couch, and from above
  function room2d(c, S) {
    if (!RV) return;
    const R = RV.preview?.room || ST.s.room, w = S.w, hh = S.h, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), lamp = BL.css('--lamp'), bad = BL.css('--laser'), m = BL.gl.m4;
    const k = Math.min(w / 2 / 330, hh / 300), hit = RV.preview ? RV.preview.hit : RV.hit;
    const pane = (ox, oy, proj, title) => {
      const P = (p, M) => { const q = proj(M ? m.apply(M, p) : p); return [ox + q[0] * k, oy - q[1] * k]; };
      const boxPoly = (M, b) => { const pts = []; for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) pts.push(P([b[0][0] + sx * b[1][0], b[0][1] + sy * b[1][1], b[0][2] + sz * b[1][2]], M)); return hull2(pts); };
      const fill = (pts, col, st) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.fillStyle = col; c.fill(); c.strokeStyle = st; c.lineWidth = 1.2; c.stroke(); };
      const GM = gantryM(R.g), CM = couchM(R.t), Bm = beamM(R.g, R.c), src = P([0, 0, RM.sad], Bm), j = RV.preview?.ap.jaws || RV.ap?.jaws || [-5, 5, -5, 5];
      CBOX.forEach((b, i) => fill(boxPoly(CM, b), i >= 3 ? BL.css('--water') : BL.css('--screen-3'), hit && hit.ci === i ? bad : dim));
      c.strokeStyle = lamp; c.globalAlpha = 0.8; c.lineWidth = 1.2;
      for (const x of [j[0], j[1]]) { const a = P([x * 1.75, 0, -75], Bm); c.beginPath(); c.moveTo(src[0], src[1]); c.lineTo(a[0], a[1]); c.stroke(); }
      c.globalAlpha = 1;
      GBOX.forEach((b, i) => fill(boxPoly(GM, b), BL.css('--lamp-off'), hit && hit.gi === i ? bad : ink));
      const o = P([0, 0, 0]); c.strokeStyle = bad; c.lineWidth = 1; c.beginPath(); c.moveTo(o[0] - 7, o[1]); c.lineTo(o[0] + 7, o[1]); c.moveTo(o[0], o[1] - 7); c.lineTo(o[0], o[1] + 7); c.stroke();
      S.text(title, ox, 18, { size: 12, align: 'center', color: dim });
    };
    pane(w * 0.27, hh * 0.47, p => [p[0], p[1]], 'Seen from the foot of the couch');
    pane(w * 0.74, hh * 0.5, p => [p[0], -p[2]], 'Seen from above (gantry at the top)');
    S.text('Gantry ' + fmt.fix(R.g, 0) + '°   Collimator ' + fmt.fix(R.c, 0) + '°   Couch ' + fmt.fix(norm360(R.t), 0) + '°' + (hit ? '   Collision: ' + hit.what : ''), 12, hh - 12, { size: 12, color: hit ? bad : ink });
  }
  if (BL.addMission) {
    BL.addMission({ id: 'machines-lateral', section: 'machines', title: 'Aim a beam at the patient’s left side', level: 1, roles: ['romp'], preset: 'room',
      goal: 'In the 3D room, turn the gantry until the beam enters the phantom from the patient’s left. The patient lies head first towards the gantry, face up.',
      steps: ['Turn the gantry towards the side', 'Line the beam up with the patient’s left'], hint: 'Watch where the light field lands on the phantom. The labels show the patient’s left and the head end.',
      learn: 'On IEC 61217 scales the gantry angle grows clockwise as seen from the foot of the couch, so 90° puts the source on the right of someone standing there: for a patient lying head first on their back, that is the patient’s left.',
      stars: ['Within 5° of a true lateral', 'Within 1°', 'Collimator and couch left at 0°'] });
    BL.addMission({ id: 'machines-field', section: 'machines', title: 'Fit the field to an elongated target', level: 2, roles: ['romp'], preset: 'bev',
      goal: 'The field starts at 14 × 14 cm, which covers the target with room to spare. With the jaws only, cover the target with a 0.5 cm margin in the beam’s-eye view using a smaller field, and as small a field as you can.',
      steps: ['Turn the collimator', 'Cover the target with a 0.5 cm margin using a field smaller than 14 × 14 cm'], hint: 'The target is longer one way. Line the jaws up with its long axis first, then close them in until the outline in the inset just clears it.',
      learn: 'Turning the collimator lines the jaws up with an elongated target, so the same margin needs a smaller field and less normal tissue is in the beam. A multileaf collimator goes further and follows the outline itself.',
      stars: ['Target covered by a field smaller than 14 × 14 cm', 'Field no more than 25% larger than the smallest that covers', 'Within 6% of the smallest'] });
    BL.addMission({ id: 'machines-arc', section: 'machines', title: 'Clear the couch for a 40° non-coplanar arc', level: 3, roles: ['romp'], preset: 'arc',
      goal: 'The arc runs from gantry 100° to 140°. At couch 90° the head hits the couch. Find the couch angle closest to 90° at which the whole arc runs clear, and play it.',
      steps: ['Turn the couch away from 90°', 'Play the arc without a collision'], hint: 'The Collision check panel tells you, before you play, where the arc would stop. Halve the step as you close in on the limit.',
      learn: 'Non-coplanar arcs spread the entrance dose, but the head sweeps close to the couch. In the clinic, keep a margin of several centimetres and do a dry run: immobilisation, the couch top and the patient are bigger than any model.',
      stars: ['A clear arc with the couch turned at least 10°', 'Within 5° of the limit', 'Within 1° of the limit'] });
  }

  // ---- styles --------------------------------------------------------------------------------------------------------------------------
  const CSS = `
/* the frame: three drawings stand in one row */
#machines .wb-stage-body[data-layout="four"] { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: minmax(0, 1fr); }
#machines .wb-stage-body[data-layout="four"] .wb-pane { border-top: 0; } #machines .wb-stage-body[data-layout="four"] .wb-pane:nth-child(n + 2) { border-left: 1px solid var(--screen-line); }
#machines-pane-layout { display: none; }
#machines-pane-switch { flex-wrap: nowrap; max-width: none; }
@media (min-width: 1024px) { #machines:not(.lab-focused) .wb-stage-body.has-panes { height: calc(var(--stage-h) + var(--sp-2)); } }
@media (max-width: 767px) { #machines .wb-stage-body.has-panes { min-height: calc(312px * var(--ts)); } }
@media (max-width: 359px) { #machines .wb-stage-body.has-panes { min-height: calc(352px * var(--ts)); } }
@media (min-width: 1024px) { #machines:not(.lab-focused) .mach-room { padding-block: var(--sp-1); } }
.mach-fill { height: 100%; }
/* the drawings */
.mach-svg .mach-shape { fill: var(--screen-3); stroke: var(--screen-ink); stroke-width: 1.3; }
.mach-svg .mach-shape.heavy { fill: var(--screen-line); }
.mach-svg .mach-shape.tag { fill: var(--screen-2); }
.mach-svg .mach-shape.ghost { fill: none; stroke-dasharray: 2 4; stroke: var(--screen-dim); }
.mach-svg .mach-gen .mach-shape { stroke-dasharray: 5 3; stroke: var(--screen-dim); }
.mach-svg .mach-detail { fill: none; stroke: var(--screen-dim); stroke-width: 1; }
.mach-svg .mach-ebeam { fill: none; stroke: var(--ss1); stroke-width: 2.2; stroke-linejoin: round; }
.mach-svg .mach-axis { stroke: var(--screen-dim); stroke-width: 1; stroke-dasharray: 3 4; }
.mach-svg .mach-axis.solid { stroke-dasharray: none; stroke: var(--screen-ink); }
.mach-svg .mach-beam { fill: var(--lightfield); opacity: 0.13; stroke: none; }
.mach-svg .mach-isoc { fill: none; stroke: var(--laser); stroke-width: 1.4; }
.mach-svg .mach-lead { stroke: var(--screen-ctl); stroke-width: 1; vector-effect: non-scaling-stroke; }
.mach-lbl { fill: var(--screen-ink); font-family: var(--font-b); pointer-events: none; }
.mach-lbl.tiny { fill: var(--screen-dim); }
.mach-svg.nolabels .mach-labels, .mach-svg.small .mach-lbl { display: none; }
.mach-svg .mach-hit { fill: transparent; }
.mach-svg .mach-part { cursor: pointer; outline: none; }
.mach-svg .mach-part:hover .mach-shape, .mach-svg .mach-part:focus .mach-shape, .mach-svg .mach-part.is-sel .mach-shape { stroke: var(--screen-accent); stroke-width: 2.4; }
.mach-svg .mach-part.is-sel .mach-shape:not(.ghost) { fill: var(--screen-tint); }
.mach-svg .mach-part:focus-visible { outline: var(--focus-w) solid var(--focus); outline-offset: var(--focus-off); }
/* facts and their sources */
.mach-cite { display: inline-block; font-size: var(--t-xs); padding: 0 var(--sp-1); margin: 0 var(--sp-0); border: 1px solid var(--line-2); border-radius: var(--r-xs); background: var(--surface-2); color: var(--ink-2); white-space: nowrap; cursor: help; }
.mach-fact { margin: 0 0 var(--sp-1); } .mach-fact:last-child { margin-bottom: 0; }
.mach-fact-v { color: var(--ink); } .mach-fact-n { color: var(--ink-2); font-size: var(--t-s); }
.mach-gapnote { color: var(--ink-3); font-size: var(--t-s); font-style: italic; }
.mach-info-t { margin: 0; font-family: var(--font-d); font-size: var(--t-l); }
.mach-read { min-height: 24px; padding: 0 var(--sp-1); border: 0; background: none; color: var(--screen-accent); font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.mach-read:focus-visible { outline: var(--focus-w) solid var(--focus); outline-offset: 0; border-radius: var(--r-xs); }
.wb-stage .mach-info { box-sizing: border-box; height: 100%; overflow-y: auto; padding: var(--sp-1) var(--sp-3) var(--sp-3); color: var(--screen-ink); font-size: var(--t-m); }
.wb-stage .mach-info:focus-visible { outline: var(--focus-w) solid var(--focus); outline-offset: calc(-1 * var(--focus-w)); }
.wb-stage .mach-info p { margin: 0; }
.wb-stage .mach-fact-v { color: var(--screen-ink); } .wb-stage .mach-fact-n, .wb-stage .mach-gapnote { color: var(--screen-dim); }
.wb-stage .mach-cite { background: var(--screen-2); border-color: var(--screen-line); color: var(--screen-ink); }
.mach-legend { display: inline-flex; flex-wrap: wrap; gap: var(--sp-1) var(--sp-3); align-items: center; }
.mach-key { display: inline-block; width: var(--sp-5); height: var(--sp-3); border: 1.5px solid var(--ink-2); border-radius: var(--sp-0); vertical-align: middle; }
.mach-key.dash { border-style: dashed; border-color: var(--ink-3); } .mach-key.ghost { border-style: dotted; border-color: var(--ink-3); background: none; }
.mach-refs { margin: 0; padding-left: var(--sp-5); font-size: var(--t-s); color: var(--ink-2); } .mach-refs li { margin-bottom: var(--sp-1); overflow-wrap: anywhere; }
.mach-link { color: var(--accent); }
.mach-links { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
/* the gallery's cards */
.mach-vendor h4 { margin: 0 0 var(--sp-2); font-family: var(--font-d); font-size: var(--t-l); }
.mach-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr)); gap: var(--sp-2); }
.mach-card { display: flex; flex-direction: column; gap: var(--sp-1); align-items: stretch; text-align: left; padding: var(--sp-2); background: var(--surface); border: 1px solid var(--line-2); border-radius: var(--r); cursor: pointer; color: var(--ink); font: inherit; }
.mach-card:hover { border-color: var(--accent); } .mach-card.is-on { border-color: var(--accent); box-shadow: 0 0 0 2px var(--tint); }
.mach-card:focus-visible { outline: var(--focus-w) solid var(--focus); outline-offset: var(--focus-off); }
.mach-card .mach-svg { display: block; width: 100%; height: 120px; background: var(--screen); border-radius: var(--r-s); }
.mach-card-t { font-family: var(--font-d); font-size: var(--t-m); }
/* the leaves */
.mach-bev .mach-bev-open { fill: var(--lightfield); opacity: 0.55; }
.mach-bev .mach-bev-leaf { fill: var(--screen-3); stroke: var(--screen-ctl); stroke-width: 1; vector-effect: non-scaling-stroke; }
.mach-bev .mach-bev-edge { fill: none; stroke: var(--screen); stroke-width: 4; vector-effect: non-scaling-stroke; }
.mach-bev .mach-bev-target { fill: none; stroke: var(--screen-datum); stroke-width: 2; stroke-dasharray: 6 4; vector-effect: non-scaling-stroke; }
.mach-bev .mach-bev-plate { fill: var(--screen); }
.mach-svg .mach-bev-scale { stroke: var(--screen-ink); stroke-width: 2; vector-effect: non-scaling-stroke; }
/* the 3D room */
.mach-room { position: relative; }
.mach-objs { grid-column: 1 / -1; }
.mach-inset .gl-inset-cap { z-index: 2; left: 6px; top: 6px; max-width: calc(100% - 12px); white-space: normal; overflow-wrap: anywhere; text-transform: none; letter-spacing: 0; padding: 2px 7px; border-radius: 4px; background: var(--screen-2); color: var(--screen-ink); font-size: calc(12px * var(--ts, 1)); }
.mach-inset-out { position: absolute; z-index: 1; overflow: hidden; border-radius: 6px; pointer-events: none; }
.mach-inset-out .mach-film { fill: var(--screen); fill-opacity: 0.55; }
.mach-inset-out polygon { fill: none; stroke: var(--screen-accent); stroke-width: 1.5; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.mach-inset-out polygon.dashed { stroke-dasharray: 5 3; }
.mach-room canvas#machines-room-2d { display: block; width: 100%; }
.mach-two { display: grid; grid-template-columns: 1fr 1fr; gap: var(--sp-2) var(--sp-3); }
.mach-two .ui-field { min-width: 0; }
.mach-room-list { margin: 0; padding-left: var(--sp-5); display: flex; flex-direction: column; gap: var(--sp-1); color: var(--ink-2); }
.mach-room-list b { color: var(--ink); font-weight: 600; }
.mach-bad-t { color: var(--bad); font-weight: 600; }
`;

  // ---- the view ------------------------------------------------------------------------------------------------------------------------
  BL.views.machines = {
    enter(root, arg) {
      BL.addStyle('machines', CSS);
      if (!BL.machines || !BL.beams) { root.appendChild(h('div', { class: 'wrap' }, h('div', { class: 'callout warn' }, h('p', { text: 'The machine data are not part of this build, so there is nothing to show here.' })))); return; }
      build(root, arg);
    },
    leave() { if (!ST) return; clearTimeout(ST.revealT); dropView(); roomDestroy(); ST = null; lab.state = null; },
  };
  // open a view from a test or a script, without going through the address
  lab.show = function (view, o) { if (!ST) return null; Object.assign(ST.s, o || {}, { view: view, pin: null }); const tb = BL.$('machines-view'); if (tb && tb.set) tb.set(view); render(true); return ST.s; };
  lab.presets = () => (ST ? ST.presets : null);       // the set-up on show, as the frame reads it
  lab.rerender = function (o) { if (!ST) return; Object.assign(ST.s, o || {}); render(true); };
  lab.pick = function (id, key) { const g = BL.$('machines-part-' + id + '-' + key); if (g) { g.dispatchEvent(new Event('click')); } return !!g; };
  // the room from a test: set angles and field (as the controls do), play the arc to its end, read the page's own state
  lab.roomSet = function (p) { if (!RV) return null; roomSet(p || {}, true); return ST.s.room; };
  lab.roomPlay = function () { if (!RV) return null; arcPlay(); return lab.roomState(); };     // without WebGL (and with reduced motion) the arc runs to its end at once
  lab.roomState = () => (RV ? { inset: RV.insetSpec, room: ST.s.room, hit: RV.hit, ap: RV.ap, gl: !!RV.v, status: RV.status.textContent, playing: !!RV.play } : null);

  BL.addSection('physics', 'machines', 'Treatment machines', 22, ['romp']);
  BL.addPresets('machines', PRESETS.map(p => ({ id: p.id, title: p.title })));
})();
