/* Beamline Lab chamber lab: cavities on a fine-grid bench (the Fano test, a slab cavity, a Farmer-type chamber in
 * cross-section) and a reference-dosimetry session with a virtual electrometer and a checked worksheet. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const S2 = BL.s2, stars = S2.stars;
  // the four set-ups: [address, tab, title, title of the stage]
  const TABS = [['cav', 'Cavities on the bench'], ['ref', 'A reference-dosimetry session']];
  const SETUPS = [['fano', 'cav', 'The Fano test', 'Fano test'], ['slab', 'cav', 'A slab cavity: stopping-power ratio', 'Slab cavity'], ['farmer', 'cav', 'A Farmer-type chamber, end on', 'Farmer-type chamber'], ['worksheet', 'ref', 'A reference-dosimetry session', 'Reference dosimetry']]
    .map(x => ({ arg: x[0], tab: x[1], title: x[2], stage: x[3] }));
  const para = (cls, text, id) => h('p', { class: cls, id: id || null, text: text });

  // ---------- missions (wave 3) ----------
  S2.mission({ id: 'chamber-fano', section: 'chamber', title: 'Pass the Fano test', level: 2, preset: 'fano',
    goal: 'Run the Fano test until the gas-to-wall dose ratio is within 2% of 1 with an uncertainty under 1%.',
    steps: ['Choose Fano test', 'Press Run', 'Wait until the tile says Consistent'],
    hint: 'The uncertainty falls as one over the square root of the histories: four times the histories halves it.',
    learn: 'Under equilibrium with a uniform source per unit mass and the same composition at different densities, the ideal gas-to-wall dose ratio is 1: the cleanest test that a transport code handles a cavity boundary.',
    stars: ['Within 2% of 1', 'Within 1% of 1', 'Uncertainty under 0.5%'] });
  S2.mission({ id: 'chamber-spr', section: 'chamber', title: 'Measure how the stopping-power ratio falls', level: 3, preset: 'slab',
    goal: 'With an air-filled slab cavity, measure the water-to-air dose ratio for cobalt-60 and for 18 MV with a conservative statistical bound under 2%, then compare them.',
    steps: ['Choose Slab cavity with cobalt-60 and run', 'Choose 18 MV and run', 'Compare the two ratios'],
    hint: 'Stop each run when the uncertainty on the main tile is under 2%.',
    learn: 'Compare the measured water-to-air dose ratios with the engine stopping-power integrals. Their energy dependence tests the small-cavity approximation; neither is a validated protocol value.',
    stars: ['Both ratios measured', 'The ratio is lower at 18 MV', 'Both within 3% of the approximate restricted ratio'] });
  S2.mission({ id: 'chamber-polarity', section: 'chamber', title: 'Find the polarity effect', level: 2, preset: 'worksheet',
    goal: 'Take readings at +300 V and −300 V, work out the polarity correction, type it into the worksheet and have it agree.',
    steps: ['Take +300 V and −300 V readings', 'Calculate the polarity correction', 'Check the worksheet'],
    hint: 'Repeat each reading a few times and use the means: the readings differ by a small random amount.',
    learn: 'A chamber reads slightly differently with the two polarities because of charge collected outside the sensitive volume, so the reading is corrected by the mean of the two.',
    stars: ['Polarity line agrees', 'Within three readings of each polarity', 'Recombination line agrees as well'] });
  S2.mission({ id: 'chamber-session', section: 'chamber', title: 'Calibrate the machine', level: 3, preset: 'worksheet',
    goal: 'Fill in the whole worksheet from your readings so that every line agrees, and read off the dose per monitor unit.',
    steps: ['Take readings at three voltages', 'Work out every line', 'Press Check until all agree'],
    hint: 'Show the working only after your own first check.',
    learn: 'A reference calibration chains small corrections for the weather, polarity, recombination and beam quality; each is a fraction of a percent, but together they decide whether the output is right.',
    stars: ['Every line agrees', 'Within two checks', 'All right on the first check'] });

  // ---------- cavities on the bench ----------
  const FRONT = { co60: 1.5, mv6: 2.5, mv10: 3.5, mv18: 5 };
  function fanoScene(o) {
    const wall = o.E > 2 ? 1.9 : o.E > 0.7 ? 0.7 : 0.4, gap = o.gap, hh = 0.025;
    return { id: 'fano', title: 'The Fano test', grid: [Math.round((2 * wall + gap) / hh), 40, hh], fill: 'water', world: { mirrorY: true }, edit: 'none', lockSource: true,
      ops: [['mat', 'vapour', wall, wall + gap, 0, 1], ['reg', 1, wall, wall + gap, 0, 1], ['reg', 2, wall - 0.15, wall, 0, 1], ['reg', 3, wall + gap, wall + gap + 0.15, 0, 1]],
      regions: [{ id: 1, name: 'R1 · water gas' }, { id: 2, name: 'R2 · upstream wall' }, { id: 3, name: 'R3 · downstream wall' }], autoRegions: false,
      source: { q: -1, E: o.E, geom: 'fano' }, target: 4000000, show: { tracks: true, dose: true, lin: true } };
  }
  function slabScene(o) {
    const front = FRONT[o.beam], gap = o.gap, hh = 0.025, len = front + gap + 1.5, w = o.wall !== 'water' ? 0.05 : 0;
    const ops = [['mat', o.gas, front, front + gap, 0, 1], ['reg', 1, front, front + gap, 0, 1], ['reg', 2, front - 0.2 - w, front - w, 0, 1], ['reg', 3, front + gap + w, front + gap + w + 0.2, 0, 1]];
    if (w) { ops.push(['mat', o.wall, front - w, front, 0, 1]); ops.push(['mat', o.wall, front + gap, front + gap + w, 0, 1]); ops.push(['reg', 4, front - w, front, 0, 1], ['reg', 5, front + gap, front + gap + w, 0, 1]); }
    return { id: 'slab', title: 'A slab cavity', grid: [Math.round(len / hh), 40, hh], fill: 'water', world: { mirrorY: true, fluReg: 2 }, edit: 'none', lockSource: true, ops: ops,
      regions: [{ id: 1, name: 'R1 · cavity' }, { id: 2, name: 'R2 · upstream water' }, { id: 3, name: 'R3 · downstream water' }, { id: 4, name: 'R4 · front wall' }, { id: 5, name: 'R5 · rear wall' }], autoRegions: false,
      source: { q: 0, spec: o.beam, geom: 'parallel', y: 0.5, width: 1, x: 0.0001 }, target: 30000000, show: { tracks: true, dose: true, lin: true } };
  }
  function farmerScene(o) {
    const cx = FRONT[o.beam] + 1.5, cy = 1.5, r = o.radius, wt = 0.05, ops = [];
    if (o.wall !== 'none') ops.push(['disc', o.wall, cx, cy, r + wt]);
    ops.push(['disc', 'air', cx, cy, r]);
    if (o.electrode !== 'none') ops.push(['disc', o.electrode, cx, cy, 0.05]);
    ops.push(['regif', 1, 'air', cx - r - 0.1, cx + r + 0.1, cy - r - 0.1, cy + r + 0.1]);
    if (o.wall !== 'none') ops.push(['regif', 4, o.wall, cx-r-wt, cx+r+wt, cy-r-wt, cy+r+wt]);
    if (o.electrode !== 'none') ops.push(['regif', 5, o.electrode, cx-0.05, cx+0.05, cy-0.05, cy+0.05]);
    ops.push(['reg', 2, cx - 0.3, cx + 0.3, 0.1, 0.8]); ops.push(['reg', 3, cx - 0.3, cx + 0.3, 2.2, 2.9]);
    return { id: 'farmer', title: 'A Farmer-type chamber', grid: [Math.round((cx + 1.5) / 0.025), 120, 0.025], fill: 'water', world: { mirrorY: true, fluReg: 2 }, edit: 'none', lockSource: true, ops: ops,
      regions: [{ id: 1, name: 'R1 · air cavity' }, { id: 2, name: 'R2 · upper water' }, { id: 3, name: 'R3 · lower water' }, { id: 4, name: 'R4 · chamber wall' }, { id: 5, name: 'R5 · electrode' }], autoRegions: false,
      source: { q: 0, spec: o.beam, geom: 'parallel', y: 1.5, width: 3, x: 0.0001 }, target: 200000000, show: { tracks: true, dose: true, lin: false } };
  }
  // a segmented control that also restarts the experiment when the choice already chosen is pressed again
  function segR(o, again) {
    let fired = false;
    const s = BL.ui.seg(Object.assign({}, o, { onChange: v => { fired = true; o.onChange(v); } }));
    for (const it of o.items) { const b = s.button(it[0]); if (b) b.addEventListener('click', () => { if (!fired) again(); fired = false; }); }
    return s;
  }

  // ---------- cavities on the bench ----------
  function cavityTab(wb) {
    const U = BL.ui, st = Object.assign({ kind: 'slab', beam: 'co60', gas: 'air', wall: 'water', gap: 0.2, E: 1, radius: 0.3, cwall: 'graphite', electrode: 'aluminium' }, BL.store.get('cavity', {}));
    const bench = BL.bench;
    const tMain = U.tile({ id: 'cav-tile-main', label: 'Dose ratio' }), tN = U.tile({ id: 'cav-tile-n', label: 'Histories' }), tU1 = U.tile({ id: 'cav-tile-u1', label: 'Cavity dose ±', unit: '%', sub: 'k = 1' }), tU2 = U.tile({ id: 'cav-tile-u2', label: 'Reference dose ±', unit: '%', sub: 'Conservative k = 1 bound' });
    wb.strip.set([tMain, tN, tU1, tU2], { lead: 0 });
    const text = h('div', { class: 'stack', id: 'cav-text-body' }), theory = h('div', { class: 'stack', id: 'cav-theory-body' });
    const apparatus = h('div', { class: 'stack', id: 'cav-apparatus-body' }), chosen = h('div', { class: 'stack', id: 'cav-region-body' });
    const spr = {};                      // slab runs this visit: ratio and uncertainty for each beam
    let pred = null, auditedWorld = null, opened = false;
    const canvas = h('canvas', { id: 'cav-apparatus-canvas' });
    const section = h('div', { class: 'chm-pane', id: 'cav-section' }, canvas), transport = h('div', { class: 'chm-pane', id: 'cav-transport' });
    let apparatusStage = null, selectedRegion = 1, regionMap = new Map(), picture = 'apparatus', panes = null, benchFoot = [];
    // the two pictures: what the page puts in the toolbar and under the stage belongs to the one shown
    function tools() {
      const bn = picture === 'transport';
      apparatusTools.hidden = bn;
      for (const id of ['bench-zoom-in', 'bench-zoom-out', 'bench-fit', 'bench-png', 'bench-scale', 'bench-show-live', 'bench-show-dose', 'bench-show-tracks', 'bench-show-iso']) { const b = BL.$(id); if (b) b.hidden = !bn; }
      const g = BL.$('bench-show-dose') && BL.$('bench-show-dose').parentNode; if (g) { g.hidden = !bn; const v = g.previousElementSibling; if (v && v.classList.contains('vr')) v.hidden = !bn; }
      for (const e of benchFoot) e.classList.toggle('chm-off', !bn);
      if (!bn && apparatusStage) apparatusStage.redraw();
      if (bn && bench.sk) { bench.fitWorld(); bench.needDraw = true; if (st.kind === 'slab') lookAtCavity(); }
    }
    // the slab opens on the cavity and the two regions beside it, as large as the stage is high; Fit shows the whole slab
    function lookAtCavity() {
      const K = bench.sk, W = bench.W; if (!K || !W || picture !== 'transport') return;
      K.drawNow();                                            // measures the canvas, which had no size while it was hidden
      const parts = [1, 2, 3, 4, 5].map(i => regionMap.get(i)).filter(R => R && R.cells); if (!parts.length) return;
      const x0 = Math.min(...parts.map(R => R.x0)), x1 = Math.max(...parts.map(R => R.x1)), a = K.toScreen(x0, 0), b = K.toScreen(x1, W.ny * W.h), tall = b[1] - a[1], wide = b[0] - a[0], top = U.px(12) + 12, foot = U.px(24) + 21;
      if (!(tall > 0) || !(wide > 0)) return;
      const k = Math.min((K.h - top - foot) / tall, 0.8 * K.w / wide); if (!(k > 1.05)) return;
      K.view = { k: k, x: K.w / 2 - k * (a[0] + b[0]) / 2, y: top - k * a[1] }; K.redraw();
    }
    function showPicture(value) {
      const sw = BL.$(wb.root.id + '-pane-switch');
      if (sw && sw.set && picture !== value) sw.set(value === 'transport' ? '1' : '0', true);
      picture = value; tools();
    }
    const apparatusTools = h('span', { class: 'bench-tb-group', id: 'cav-apparatus-tools', role: 'group', 'aria-label': 'Apparatus view tools' });
    let picker = null, regionDetail = null, regionButtons = null;
    const regionLine = R => 'R' + selectedRegion + ' · ' + R.name + (R.cells ? ' · ' + [...R.materials].join(', ') : ' · absent in this set-up');
    function selectRegion(id, say) {
      selectedRegion = +id;
      const R = regionMap.get(selectedRegion);
      if (picker) picker.set(String(selectedRegion), false);
      if (regionButtons) for (const b of regionButtons.querySelectorAll('button')) b.setAttribute('aria-pressed', String(+b.getAttribute('data-region') === selectedRegion));
      if (regionDetail) regionDetail.textContent = R && R.cells ? 'R' + selectedRegion + ' | ' + R.name + ' | ' + [...R.materials].join(', ') + ' | ' + R.cells + ' cells. Bounds ' + fmt.fix((R.x1-R.x0)*10,2) + ' × ' + fmt.fix((R.y1-R.y0)*10,2) + ' mm. Density ' + [...R.densities].join(', ') + ' g/cm³; mass per z length ' + fmt.sig(R.mass,4) + ' g/cm.' : 'R' + selectedRegion + ' is absent in this set-up.';
      if (R) wb.status('Selected region: ' + regionLine(R));
      if (say && regionDetail && BL.ui && BL.ui.announce) BL.ui.announce(regionDetail.textContent);   // spoken once, when the trainee chooses; the visible text stays
      if (apparatusStage) apparatusStage.redraw();
    }
    function drawApparatus(c, S) {
      const W = bench.W; if (!W) return;
      const hcm = W.h, endX = W.nx*hcm, endY = W.ny*hcm, p = S.toScreen(0,0), q = S.toScreen(endX,endY), cell = S.len(hcm);
      const ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), line = BL.css('--screen-line'), focus = BL.css('--screen-accent'), beam = BL.css('--lamp');
      const t = U.px(12), row = k => Math.round(t * 1.6 + k * t * 1.45), names = { co60: 'Cobalt-60', mv6: '6 MV', mv10: '10 MV', mv18: '18 MV' };
      // Material rectangles are contiguous runs of actual cells, never idealised circles.
      c.save(); c.beginPath(); c.rect(p[0],p[1],q[0]-p[0],q[1]-p[1]); c.clip();
      for (let y=0;y<W.ny;y++) for (let x=0;x<W.nx;) {
        const m=W.mat[y*W.nx+x]; let stop=x+1; while(stop<W.nx && W.mat[y*W.nx+stop]===m) stop++;
        const a=S.toScreen(x*hcm,y*hcm); c.fillStyle=U.mat(BL.B.MATS[m].key); c.fillRect(a[0],a[1],(stop-x)*cell+.3,cell+.3); x=stop;
      }
      // Every score boundary is drawn; selection adds a thick dashed outline and a hatch.
      for (const [id,R] of regionMap) {
        if (!id || !R.cells) continue;
        c.strokeStyle = id===selectedRegion ? focus : ink; c.lineWidth=id===selectedRegion?2.5:1; c.setLineDash(id===selectedRegion?[5,3]:[2,3]);c.beginPath();
        for (const i of R.indices) {const x=i%W.nx,y=Math.floor(i/W.nx),a=S.toScreen(x*hcm,y*hcm),xx=a[0],yy=a[1];
          if(x===0||W.reg[i-1]!==id){c.moveTo(xx,yy);c.lineTo(xx,yy+cell)}
          if(x===W.nx-1||W.reg[i+1]!==id){c.moveTo(xx+cell,yy);c.lineTo(xx+cell,yy+cell)}
          if(y===0||W.reg[i-W.nx]!==id){c.moveTo(xx,yy);c.lineTo(xx+cell,yy)}
          if(y===W.ny-1||W.reg[i+W.nx]!==id){c.moveTo(xx,yy+cell);c.lineTo(xx+cell,yy+cell)}
        } c.stroke();c.setLineDash([]);
        if(id===selectedRegion) { c.strokeStyle=focus;c.globalAlpha=.35;c.lineWidth=1;c.beginPath();for(const i of R.indices) {const x=i%W.nx,y=Math.floor(i/W.nx);if((x+y)%5===0){const a=S.toScreen(x*hcm,y*hcm);c.moveTo(a[0],a[1]+cell);c.lineTo(a[0]+cell,a[1]);}}c.stroke();c.globalAlpha=1; }
      }
      c.restore();c.strokeStyle=line;c.lineWidth=1;c.strokeRect(p[0],p[1],q[0]-p[0],q[1]-p[1]);
      const fano=bench.src.geom==='fano';
      S.text(fano ? 'Electrons are born throughout the grid' : 'Parallel photon beam along +x', 12, row(0), { color: beam, size: 12 });
      S.text(fano ? 'in proportion to mass, in all directions' : (names[bench.src.spec] || bench.src.spec) + ' spectrum, ' + bench.src.width + ' cm wide', 12, row(1), { color: dim, size: 12 });
      if (!fano) { for (const frac of [.2,.5,.8]) { const yy = bench.src.y-bench.src.width/2+frac*bench.src.width, a = S.toScreen(0,yy); S.arrow(a[0]-20,a[1],a[0]+18,a[1],{color:beam,head:5}); } }
      else { const a = S.toScreen(endX*.15,endY*.5); for (const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2]) S.arrow(a[0],a[1],a[0]+Math.cos(angle)*14,a[1]+Math.sin(angle)*14,{color:beam,head:4}); }
      // Each region has its name on an upright leader below the picture, left to right: the outer names stand highest, so no
      // leader crosses a name or another leader. The round chamber has its regions one inside the other: names to the right, top to bottom.
      const R1 = [...regionMap].filter(e => e[0] && e[1].cells).map(e => ({ id: e[0], R: e[1], name: e[1].name.charAt(0).toUpperCase() + e[1].name.slice(1) }));
      const named = (r, x, y, align) => { const on = r.id === selectedRegion, w = S.textWidth(r.name, { size: 12 }) + 8, left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x; c.fillStyle = BL.css('--screen'); c.fillRect(left, y - t * 0.7, w, t * 1.4); S.text(r.name, left + 4, y, { color: on ? focus : ink, size: 12, baseline: 'middle', halo: false }); };
      const lead = (r, x0, y0, x1, y1) => { const on = r.id === selectedRegion; c.strokeStyle = on ? focus : dim; c.lineWidth = on ? 1.5 : 1; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
      if (st.kind === 'farmer') {
        const mid = regionMap.get(1), cx = (mid.x0 + mid.x1) / 2, cy = (mid.y0 + mid.y1) / 2, rad = (mid.x1 - mid.x0) / 2, right = S.toScreen(Math.max(...R1.map(r => r.R.x1)), 0)[0] + t * 1.6;
        const spot = { 1: [cx + 0.62 * rad, cy - 0.3 * rad], 2: null, 3: null, 4: [cx + (rad + 0.02) * 0.5, cy - (rad + 0.02) * 0.87], 5: [cx, cy] }, order = [2, 4, 1, 5, 3];
        R1.sort((u, v) => order.indexOf(u.id) - order.indexOf(v.id));
        const middle = R1.filter(r => spot[r.id]);
        for (const r of R1) { const w = spot[r.id] || [r.R.x1, (r.R.y0 + r.R.y1) / 2], a = S.toScreen(w[0], w[1]), y = spot[r.id] ? S.toScreen(0, cy)[1] + (middle.indexOf(r) - (middle.length - 1) / 2) * t * 1.6 : a[1]; lead(r, a[0], a[1], right, y); named(r, right, y, 'left'); }
      } else {
        R1.sort((u, v) => u.R.x0 - v.R.x0);
        const base = Math.min(q[1], S.h - PADS.b), n = R1.length;
        R1.forEach((r, k) => {
          const x = S.toScreen((r.R.x0 + r.R.x1) / 2, 0)[0]; if (x < 0 || x > S.w) return;
          const side = 2 * k - (n - 1), y = base + t * (1.3 + 1.4 * Math.min(k, n - 1 - k)), align = side < 0 ? 'right' : side > 0 ? 'left' : 'center';
          lead(r, x, base, x, align === 'center' ? y - t * 0.7 : y); named(r, x + (side < 0 ? -2 : side > 0 ? 2 : 0), y, align);
        });
      }
      const under = q[1] + t * (1.6 + 1.4 * nameRows());
      S.dim(p[0],under,q[0],under,fmt.fix(endX,2)+' cm',{labelGap:t+1,size:12});
      S.arrow(p[0]-t*1.8,p[1],p[0]-t*1.8,q[1],{color:dim,width:1,head:5,both:true});
      c.save(); c.translate(p[0]-t*2.3,(p[1]+q[1])/2); c.rotate(-Math.PI/2); S.text(fmt.fix(endY,2)+' cm',0,0,{color:ink,size:12,align:'center'}); c.restore();
      const cavity = regionMap.get(1); if (cavity && cavity.cells) { const a = S.toScreen(cavity.x0,cavity.y0), b = S.toScreen(cavity.x1,cavity.y0); S.dim(a[0],p[1]-t*1.1,b[0],p[1]-t*1.1,(st.kind==='farmer'?'Cavity span ':'Gap ')+fmt.fix((cavity.x1-cavity.x0)*10,2)+' mm',{labelGap:-t,size:12,color:focus}); }
    }
    // the rows of names under the picture: half as many as there are regions side by side; the round chamber has none there
    const nameRows = () => (st.kind === 'farmer' ? 0 : Math.ceil([...regionMap].filter(e => e[0] && e[1].cells).length / 2));
    // the apparatus stage fills the pane; its margins follow the text size
    const PADS = { get l() { return Math.round(U.px(12) * 3.4); }, get r() { return Math.round(U.px(12) * 3.8); }, get t() { return Math.round(U.px(12) * 7.2); }, get b() { return Math.round(U.px(12) * (3.4 + 1.4 * nameRows())); } };
    function slice() {

      const W=bench.W;if(!W)return;
      regionMap=new Map();
      for(let id=0;id<=5;id++) {const def=bench.scene.regions.find(R=>R.id===id);regionMap.set(id,{name:def?def.name.replace(/^R\d+ . /,''):'Unscored transport medium',cells:0,mass:0,x0:Infinity,x1:0,y0:Infinity,y1:0,materials:new Set(),densities:new Set(),indices:[],anchor:null});}
      for(let i=0;i<W.reg.length;i++){const R=regionMap.get(W.reg[i]);if(!R)continue;const x=i%W.nx,y=Math.floor(i/W.nx),m=BL.B.MATS[W.mat[i]];R.cells++;R.mass+=m.rho*W.h*W.h;R.x0=Math.min(R.x0,x*W.h);R.x1=Math.max(R.x1,(x+1)*W.h);R.y0=Math.min(R.y0,y*W.h);R.y1=Math.max(R.y1,(y+1)*W.h);R.materials.add(m.key);R.densities.add(m.rho);R.indices.push(i);}
      for(const R of regionMap.values())if(R.cells){const cx=(R.x0+R.x1)/2,cy=(R.y0+R.y1)/2;let best=Infinity;for(const i of R.indices){const x=(i%W.nx+.5)*W.h,y=(Math.floor(i/W.nx)+.5)*W.h,d=(x-cx)**2+(y-cy)**2;if(d<best){best=d;R.anchor=[x,y];}}}
      BL.clear(chosen);
      regionButtons = h('div', { class: 'row', role: 'group', 'aria-label': 'Select a scoring region' });
      for (const [id,R] of regionMap) if (R.cells) { const b = U.button({ id: id === 0 ? 'cav-run-0' : 'cav-region-' + id, label: 'R' + id + ' ' + (id === 0 ? 'Medium' : R.name), size: 'small', pressed: id === selectedRegion, onClick: () => selectRegion(id, true) }); b.setAttribute('data-region', id); regionButtons.appendChild(b); }
      regionDetail = h('p', { id: 'cav-section-detail', class: 'chm-selection' });
      for (const e of [regionButtons, regionDetail, para('small dim', 'Click the cells of a region in the picture, or choose it here or in the dock. The dashed line round it and the hatching mark the selection; the thin dashed lines are the other scoring regions. Equal scale in x and y. The set-up has the same shape at every depth into the screen. The top and bottom boundaries mirror particles.')]) chosen.appendChild(e);
      const world = { x0: 0, x1: W.nx*W.h, y0: 0, y1: W.ny*W.h };
      if (apparatusStage) { apparatusStage.setWorld(world); apparatusStage.fit(); }
      else {
        apparatusStage = U.stage(canvas, { world: world, pad: PADS, height: () => 720, draw: drawApparatus, keys: 'The Selected region list in the dock chooses a region; plus and minus zoom.', label: 'Chamber apparatus: the materials and the scoring regions, drawn cell by cell',
          describe: () => { const N = bench.W, R = regionMap.get(selectedRegion); return N ? N.nx + ' by ' + N.ny + ' cells of ' + fmt.fix(N.h*10,2) + ' mm. ' + (R ? 'Selected region ' + regionLine(R) + '.' : '') : ''; },
          onPointer: (kind, wp) => { if (kind !== 'down' || !bench.W) return false; const N = bench.W, x = Math.floor(wp[0]/N.h), y = Math.floor(wp[1]/N.h); if (x < 0 || x >= N.nx || y < 0 || y >= N.ny) return false; selectRegion(N.reg[y*N.nx+x], true); return true; } });
        for (const b of apparatusStage.tools('cav-apparatus')) apparatusTools.appendChild(b);
        apparatusTools.appendChild(U.button({ id: 'cav-apparatus-png', icon: 'download', ariaLabel: 'Save apparatus as PNG', kind: 'quiet', size: 'small', onClick: () => { const filename = 'chamber-' + bench.scene.id + '-apparatus.png'; apparatusStage.drawNow(); canvas.toBlob(blob => { if (blob) BL.save(filename, blob, 'image/png'); }, 'image/png'); } }));
      }
      selectRegion(selectedRegion);
    }
    function audit() {
      const W = bench.W; if (!W || W === auditedWorld) return; auditedWorld = W; BL.clear(apparatus);
      slice();
      const source = bench.src, fano = source.geom === 'fano';
      apparatus.appendChild(h('p', { id: 'cav-geometry', text: W.nx + ' × ' + W.ny + ' cells of ' + fmt.fix(W.h * 10, 2) + ' mm; x from 0 to ' + fmt.fix(W.nx * W.h, 2) + ' cm, y from 0 to ' + fmt.fix(W.ny * W.h, 2) + ' cm. The picture is the slice the particles cross. It has the same shape at every depth into the screen, and particles move in three dimensions; there is no chamber length and there are no end caps.' }));
      apparatus.appendChild(h('p', { id: 'cav-source-sampling', text: fano ? 'Electron source: all cells are sampled in proportion to density × cell area, uniformly within the selected cell; isotropic directions in 3D. Water gas density = ' + BL.B.MATS[BL.ID.vapour].rho + ' g/cm³; water = ' + BL.B.MATS[BL.ID.water].rho + ' g/cm³. Mirror boundaries in y; finite escape boundaries in x.' : 'Photon source: ' + source.spec + ' engine spectrum; uniform parallel strip at x = ' + source.x + ' cm, centred at y = ' + source.y + ' cm, width ' + source.width + ' cm. Mirror boundaries in y; finite escape boundaries in x.' }));
      const rows = [];
      for (const R of bench.scene.regions) {
        let cells = 0, mass = 0, x0 = Infinity, x1 = 0, y0 = Infinity, y1 = 0; const materials = new Set();
        for (let i = 0; i < W.reg.length; i++) if (W.reg[i] === R.id) { const x = i % W.nx, y = Math.floor(i / W.nx), m = BL.B.MATS[W.mat[i]]; cells++; mass += m.rho * W.h * W.h; materials.add(m.key); x0 = Math.min(x0, x); x1 = Math.max(x1, x+1); y0 = Math.min(y0, y); y1 = Math.max(y1, y+1); }
        rows.push({ id: 'R' + R.id, name: R.name.replace(/^R\d+ · /, ''), mat: cells ? [...materials].join(', ') : 'Absent', bounds: cells ? [x0,x1,y0,y1].map(v => fmt.fix(v*W.h, 3)).join(' / ') : '–', cells: cells, mass: cells ? fmt.sig(mass, 5) : '–' });
      }
      apparatus.appendChild(U.table({ id: 'cav-region-audit', columns: [{key:'id',label:'Region'}, {key:'name',label:'Scores'}, {key:'mat',label:'Material'}, {key:'bounds',label:'x min/max; y min/max (cm)'}, {key:'cells',label:'Cells',num:true}, {key:'mass',label:'Mass per z length (g/cm)',num:true}], rows }));
      apparatus.appendChild(h('p', { class: 'small dim', id: 'cav-method', text: 'Method: dose is scored energy divided by region mass per unit z length. Reference dose = (D2 m2 + D3 m3)/(m2 + m3). The engine estimates each energy-score standard error from batches of ' + BL.B.BATCH + ' histories. Cross-region covariance is not retained, so reference and ratio errors use first-order triangle bounds rather than assume independent scores. The uncertainty excludes geometry, stopping-power-model and other systematic errors; the uncertainty of the approximate restricted ratio is not scored.' }));
      apparatus.appendChild(h('p', { class: 'small dim', text: 'R1 is the cavity score. R2 and R3 are pooled by scored mass for the reference. Material outside these labelled regions still transports particles. Changing any set-up choice stops the beam and clears every tally. Run adds histories; Reset counts starts again from zero.' }));
    }
    const kind = segR({ id: 'cav-kind', ariaLabel: 'Experiment', items: [['fano', 'Fano test'], ['slab', 'Slab cavity'], ['farmer', 'Farmer-type chamber']], value: st.kind, size: 'small', onChange: k => go(k, 'cav-kind-' + k) }, () => load());
    wb.rail.appendChild(U.group('Experiment', [kind], { id: 'cav-g-kind' })).addEventListener('bl:control', ev => ev.stopPropagation(), true);   // it opens another set-up: that set-up is not "changed" by it
    const setup = U.group('Set-up', [], { id: 'cav-g-setup' });
    wb.rail.appendChild(setup);
    BL.calmL2.hint(wb, 'cav-try', st.kind === 'slab' ? 'predict the ratio, then press Run: it settles as histories accumulate, and its uncertainty shrinks.' : st.kind === 'fano' ? 'press Run, and wait until the ratio says Consistent.' : 'press Run, then swap the graphite wall for PMMA and compare.');
    wb.panels.appendChild(U.panel('What cavity theory predicts', [theory], { id: 'cav-theory', span: 'all' }));
    wb.panels.appendChild(U.panel('About this experiment', [text], { id: 'cav-text' }));
    wb.panels.appendChild(U.panel('Selected region', [chosen], { id: 'cav-region' }));
    wb.panels.appendChild(U.panel('Apparatus and scoring', [apparatus], { id: 'cav-apparatus', span: 'all' }));
    panes = wb.panes([{ id: 'apparatus', title: 'Apparatus', el: section, onShow: () => { picture = 'apparatus'; tools(); } }, { id: 'transport', title: 'Transport', el: transport, onShow: () => { picture = 'transport'; tools(); } }], { layouts: ['single'] });
    const under = new Set(wb.stageEl.children);
    bench.mount(transport, { toolbar: wb.toolbar, footHost: wb.stageEl, wb: wb, counters: false,
      doneText: () => { const W = bench.W, g = W ? bench.regionReading(1) : null; return W ? 'Run finished: ' + fmt.count(W.nPrim) + ' histories' + (g && isFinite(g.rel) ? ', statistical uncertainty of the cavity dose ' + fmt.fix(100 * g.rel, 2) + '%.' : '.') : ''; } });
    benchFoot = Array.from(wb.stageEl.children).filter(e => !under.has(e));
    wb.toolbar.appendChild(apparatusTools);
    BL.calmL2.tidy(wb, 'cav', { ids: ['bench-clear', 'bench-png', 'cav-apparatus-png'] });       // Run stays first; the rest is in More
    const beams = [['co60', 'Cobalt-60'], ['mv6', '6 MV'], ['mv10', '10 MV'], ['mv18', '18 MV']].filter(b => BL.SPECTRA[b[0]]);
    const sg = (id, label, items, key, num) => segR({ id: id, label: label, items: items, value: st[key], size: 'small', onChange: v => { st[key] = num ? +v : v; load(); } }, () => load());
    // the controls of the set-up, built once; which ones depends on the experiment
    const parts = st.kind === 'fano' ? [sg('cav-e', 'Electron energy', [[0.3, '0.3 MeV'], [1, '1 MeV'], [3, '3 MeV']], 'E', true), sg('cav-gap', 'Gap', [[0.2, '2 mm'], [0.6, '6 mm']], 'gap', true)]
      : st.kind === 'slab' ? [sg('cav-beam', 'Beam', beams, 'beam'), sg('cav-gas', 'Cavity gas', [['air', 'Air'], ['vapour', 'Water gas']], 'gas'), sg('cav-wall', 'Wall, 0.5 mm', [['water', 'None'], ['graphite', 'Graphite'], ['pmma', 'PMMA'], ['aluminium', 'Aluminium']], 'wall'), sg('cav-gap', 'Gap', [[0.2, '2 mm'], [0.6, '6 mm']], 'gap', true)]
        : [sg('cav-beam', 'Beam', beams, 'beam'), sg('cav-cwall', 'Wall, 0.5 mm', [['graphite', 'Graphite'], ['pmma', 'PMMA'], ['none', 'None']], 'cwall'), sg('cav-el', 'Central electrode', [['aluminium', 'Aluminium'], ['graphite', 'Graphite'], ['none', 'None']], 'electrode'), sg('cav-r', 'Cavity radius', [[0.3, '3 mm'], [0.15, '1.5 mm']], 'radius', true)];
    for (const p of parts) setup.body.appendChild(p);
    function load() {
      BL.store.set('cavity', st);
      bench.load(st.kind === 'fano' ? fanoScene(st) : st.kind === 'slab' ? slabScene(st) : farmerScene({ beam: st.beam, wall: st.cwall, electrode: st.electrode, radius: st.radius }));
      if (!picker) { picker = U.select({ id: 'cav-section-region', label: 'Selected region', value: String(selectedRegion), items: [['0', 'R0 · unscored medium']].concat(bench.scene.regions.map(R => [String(R.id), R.name])), onChange: v => selectRegion(v, true) }); wb.rail.appendChild(U.group('Picture', [picker], { id: 'cav-g-picture' })); }
      pred = st.kind === 'slab' && st.gas === 'air' ? S2.predict({ id: 'cav-predict', prompt: 'Predict the water-to-air dose ratio (a cavity diagnostic) for the beam you have chosen.', unit: '', tolerance: 0.03, relative: true }) : null;
      wb.predictSlot(pred && pred.el ? pred.el : null);
      selectedRegion = 1; auditedWorld = null; audit(); explain(); update();
      if (opened) tools(); else { opened = true; showPicture('apparatus'); }      // the first look is the apparatus; a changed set-up keeps the picture the trainee has
    }
    function explain() {
      BL.clear(text);
      const T = { fano: ['',
        'Electrons are born everywhere at a rate proportional to the mass there, in all directions. The cavity is filled with water at the density of air: the same atoms, 830 times fewer of them. The Fano theorem says the electron fluence spectrum, and so the dose, should then be the same under equilibrium in the gas as in the wall, whatever the size of the cavity.',
        'It is the standard test of an electron transport algorithm, because condensed-history steps tend to go wrong exactly at a boundary between a dense wall and a gas. A code that fails it cannot be trusted for chamber calculations. This engine’s answer, with its uncertainty, is in the read-outs above. The ideal benchmark is 1; the finite x boundaries and approximate transport can produce systematic departures. The 2% teaching criterion is not a certified accuracy bound.'],
      slab: ['',
        'An infinitely wide photon beam crosses water with a thin gas-filled gap in it, past the depth of maximum. The gap tests the Bragg–Gray small-cavity approximation; its validity depends on electron range, gap and wall material. The dose to the gas is that fluence times the stopping power of the gas.',
        'So dose to water = dose to gas × the water-to-gas stopping-power ratio. The ratio is worked out under “What cavity theory predicts” from the electron fluence scored in the water beside the gap, with unrestricted and restricted mass stopping powers (the latter omits track-end terms). Try the wall materials: a wall that is not water-equivalent changes the electrons that reach the gas, which is what the wall correction factor accounts for. Water gas is a useful composition control, but this photon irradiation does not supply the uniform mass-weighted electron source required by the Fano test.'],
      farmer: ['',
        'A cross-section through a cylindrical chamber with its axis pointing out of the screen: graphite wall, air cavity, central electrode. The beam comes from the left. The reading is compared with the dose to water at the same depth, well away from the chamber.',
        'The ratio divided by the approximate restricted ratio is only a model diagnostic. This extruded cross-section lacks a finite chamber length, end caps and stem, and it cannot determine a clinical overall perturbation correction. The cavity is small and nearly empty, so expect to wait: watch the uncertainty fall as one over the square root of the number of histories. This is why chamber simulations need hours on research codes.']}[st.kind];
      text.appendChild(h('p', { class: 'prose', text: T[1] })); text.appendChild(h('p', { class: 'prose', text: T[2] }));
    }
    function update() {
      const W = bench.W; if (!W) return;
      BL.clear(theory);
      const setLab = (t, x) => { const l = BL.$(t.id + '-label'); if (l) l.textContent = x; };
      const g = bench.regionReading(1), a = bench.regionReading(2), b = bench.regionReading(3);
      // Regions share histories; their covariance is not retained by the engine.
      // Pool energy/mass, then use the triangle bound on standard deviations.
      const ma = a.mass, mb = b.mass, w = (a.dose * ma + b.dose * mb) / (ma + mb);
      const wrel = w > 0 && isFinite(a.rel) && isFinite(b.rel) ? (a.rel * a.dose * ma + b.rel * b.dose * mb) / (ma + mb) / w : Infinity;
      const ready = W.nb >= 4 && g.dose > 0 && w > 0, rel = ready ? g.rel + wrel : Infinity;
      const pm = v => (ready ? '±' + fmt.fix(v, v < 0.01 ? 4 : 3) : '');
      tN.update({ value: fmt.count(W.nPrim), sub: bench.running ? 'beam on' : 'press Run for more' });
      tU1.update({ value: isFinite(g.rel) ? fmt.fix(100 * g.rel, 2) : '–' }); tU2.update({ value: isFinite(wrel) ? fmt.fix(100 * wrel, 2) : '–' });
      if (st.kind === 'fano') {
        const r = g.dose / w, okf = Math.abs(r - 1) < Math.max(0.02, 2.5 * r * rel);
        setLab(tMain, 'Gas ÷ wall dose'); tMain.update({ value: ready ? fmt.fix(r, 3) : '–', sub: ready ? pm(r * rel) + ' (conservative k = 1 bound); ideal benchmark = 1' : 'Press Run', state: ready ? (okf ? 'good' : 'warn') : '', stateLabel: okf ? 'Consistent' : 'Check' });
        if (ready && okf && Math.abs(r - 1) < 0.02 && r * rel < 0.01) { const dev = Math.abs(r - 1); S2.done('chamber-fano', { stars: stars([true, dev < 0.01, r * rel < 0.005]), value: r, unit: 'gas ÷ wall', note: '± ' + fmt.fix(r * rel, 4) }); }
        theory.appendChild(h('p', { class: 'prose', text: 'No stopping-power ratio is needed here: with the gas and wall of the same composition the ideal equilibrium benchmark is 1 by the Fano theorem.' }));
        if (ready) theory.appendChild(U.callout(okf ? 'good' : 'warn', okf ? 'Consistent with 1 within the statistical bound or 2% teaching criterion; this is not a validated accuracy claim.' : 'Outside the comparison criterion so far. More histories reduce random uncertainty; a persistent offset may reflect finite boundaries or approximate transport.'));
      } else {
        const r = w / g.dose, sprU = bench.stoppingRatio('water', st.kind === 'slab' ? st.gas : 'air', false), sprR = bench.stoppingRatio('water', st.kind === 'slab' ? st.gas : 'air', true);
        setLab(tMain, 'Water ÷ gas dose'); tMain.update({ value: ready ? fmt.fix(r, 3) : '–', sub: ready ? pm(r * rel) + ' (conservative k = 1 bound)' : 'Press Run', state: '' });
        const t = U.tiles([U.tile({ id: 'cav-spr-sa', label: 'Restricted stopping-power ratio (approximate)', sub: 'cut-off ' + BL.B.DCUT * 1000 + ' keV', value: isFinite(sprR) ? fmt.fix(sprR, 3) : '–' }), U.tile({ id: 'cav-spr-bg', label: 'Bragg–Gray ratio', sub: 'unrestricted', value: isFinite(sprU) ? fmt.fix(sprU, 3) : '–' }),
          U.tile({ id: 'cav-spr-ratio', label: 'Measured ÷ restricted ratio', value: ready && isFinite(sprR) ? fmt.fix(r / sprR, 3) : '–', sub: 'a check of the model, without the ratio’s own uncertainty' })], { dense: true });
        theory.appendChild(t);
        if (ready && rel < 0.02) {
          if (pred && pred.locked()) pred.reveal(r);
          if (st.kind === 'slab' && st.gas === 'air' && st.wall === 'water' && st.gap === 0.2 && isFinite(sprR)) {
            spr[st.beam] = { r: r, sa: sprR };
            const a = spr.co60, b = spr.mv18;
            if (a && b) S2.done('chamber-spr', { stars: stars([true, a.r > b.r, Math.abs(a.r / a.sa - 1) < 0.03 && Math.abs(b.r / b.sa - 1) < 0.03]), value: a.r - b.r, unit: 'drop from cobalt-60 to 18 MV', note: fmt.fix(a.r, 3) + ' and ' + fmt.fix(b.r, 3) });
          }
        }
        theory.appendChild(h('p', { class: 'small dim', text: st.kind === 'farmer' ? 'The last number is a model diagnostic, not a clinical perturbation correction: the reference water is lateral to the cavity and the restricted fluence integral omits track-end terms.' : 'Both integrals use this engine’s electron fluence in R2 and its mass stopping powers. The approximate restricted ratio omits the track-end contribution and is not a complete Spencer–Attix calculation. No protocol value or accuracy tolerance is validated here.' }));
      }
    }
    const off0 = bench.on('update', update);
    const off = () => { off0(); };
    const offState=bench.on('state',()=>{if(bench.running)showPicture('transport');});
    const offSource = bench.on('source', () => { if (pred) pred.reset(); auditedWorld = null; audit(); update(); });
    load();
    return () => { off(); offSource(); offState(); if(apparatusStage)apparatusStage.destroy(); bench.unmount(); };
  }

  // ---------- a reference-dosimetry session ----------
  // Chamber data as tabulated in the protocols for one Farmer-type chamber: TG-51 addendum fit and the TRS-398 (2000) row.
  const KQ398 = [[0.50, 1.005], [0.53, 1.004], [0.56, 1.002], [0.59, 1.000], [0.62, 0.998], [0.65, 0.995], [0.68, 0.993], [0.70, 0.991], [0.72, 0.989], [0.74, 0.986], [0.76, 0.982], [0.78, 0.975], [0.80, 0.969], [0.82, 0.961], [0.84, 0.949]];
  const kq398 = t => { for (let i = 0; i < KQ398.length - 1; i++) if (t >= KQ398[i][0] && t <= KQ398[i + 1][0]) { const f = (t - KQ398[i][0]) / (KQ398[i + 1][0] - KQ398[i][0]); return KQ398[i][1] + f * (KQ398[i + 1][1] - KQ398[i][1]); } return NaN; };
  const kq51 = d => 0.9882 + 1.486e-3 * d - 2.140e-5 * d * d;
  const DAYS = { mv6: { name: '6 MV', dd10: 66.6, pdd2010: 0.573, pb: null, pion: 1.004 }, mv10: { name: '10 MV', dd10: 73.6, pdd2010: 0.630, pb: 73.4, pion: 1.006 }, mv18: { name: '18 MV', dd10: 79.0, pdd2010: 0.663, pb: 79.3, pion: 1.008 } };
  function newDay() {
    const r = (a, b) => a + (b - a) * Math.random();
    return { T: +r(19, 25).toFixed(1), P: +r(99.2, 102.8).toFixed(2), N: +r(5.25, 5.45).toFixed(3), pol: +r(-0.0018, 0.0018).toFixed(4), out: +r(0.985, 1.015).toFixed(4), log: [], seed: Math.random() };
  }
  function refdosTab(wb) {
    const U = BL.ui, st = Object.assign({ protocol: 'tg51', beam: 'mv6', day: null, entries: {} }, BL.store.get('refdos', {}));
    if (!st.day) st.day = newDay();
    const save = () => BL.store.set('refdos', st);
    const pion = S2.predict({ id: 'rd-predict', prompt: h('span', null, 'Predict the recombination correction for this pulsed beam: by how many percent does it raise the reading (for example 0.4 for P', h('sub', { text: 'ion' }), ' = 1.004)?'), unit: '%', tolerance: 0.3, relative: true });
    const resetDay = () => { st.entries = {}; st.checks = 0; pion.reset(); };
    const tg = () => st.protocol === 'tg51';
    // what the chamber reads: the true dose, taken back through every correction
    function truth() {
      const d = DAYS[st.beam], day = st.day;
      const ddx = d.pb ? (0.8905 + 0.0015 * d.pb) * d.pb : d.dd10, tpr = 1.2661 * d.pdd2010 - 0.0595;
      const kq = tg() ? kq51(ddx) : kq398(tpr), T0 = tg() ? 22 : 20, P0 = tg() ? 101.33 : 101.3;
      const ptp = (273.2 + day.T) / (273.2 + T0) * P0 / day.P;
      const dose10 = day.out * d.dd10;                        // cGy per 100 MU at 10 cm
      return { ddx: ddx, tpr: tpr, kq: kq, ptp: ptp, dose10: dose10, d: d };
    }
    function reading(volts) {
      const t = truth(), day = st.day, c = (t.d.pion - 1) * 300, pion = 1 + c / Math.abs(volts), pol = 1 + (volts > 0 ? day.pol : -day.pol);
      const m = t.dose10 / (t.kq * day.N * t.ptp * pion) * pol;
      return m * (1 + (Math.random() - 0.5) * 0.0006);
    }
    function mean(v) { const a = st.day.log.filter(x => x.beam === st.beam && x.v === v).map(x => x.m); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : NaN; }
    function expected() {
      const t = truth(), mp = mean(300), mn = mean(-300), ml = mean(150);
      const ppol = (mp + mn) / (2 * mp), pion = tg() ? (1 - 2) / (mp / ml - 2) : 2.337 - 3.636 * (mp / ml) + 2.299 * (mp / ml) * (mp / ml);
      const M = mp * t.ptp * pion * ppol, dw = M * t.kq * st.day.N;
      return { ptp: t.ptp, ppol: ppol, pion: pion, M: M, q: tg() ? t.ddx : t.tpr, kq: t.kq, dw: dw / 100, dmax: dw / 100 / (t.d.dd10 / 100), have: isFinite(mp) && isFinite(mn) && isFinite(ml) };
    }
    const sub = x => x.replace(/ (TP|pol|ion|s|Q|w|20,10|D,w)/g, '<sub>$1</sub>'), volt = v => (v > 0 ? '+' : '−') + Math.abs(v), times = n => n + ' reading' + (n === 1 ? '' : 's');
    const kv = (rows, cls, id) => h('dl', { class: 'kv' + (cls || ''), id: id || null }, rows.map(r => [h('dt', { html: sub(r[0]) }), h('dd', { text: r[1] })]));
    const logOf = () => st.day.log.filter(x => x.beam === st.beam), count = v => logOf().filter(x => x.v === v).length;
    const FACTORS = () => [['ptp', tg() ? 'P TP' : 'k TP', 'Temperature and pressure', 0.0006, 4], ['ppol', tg() ? 'P pol' : 'k pol', 'Polarity, from the ±300 V readings', 0.0008, 4], ['pion', tg() ? 'P ion' : 'k s', 'Recombination, from 300 V and 150 V (pulsed beam)', 0.0008, 4],
      ['M', 'M', 'Fully corrected reading, nC per 100 MU', 0.0015, 3], ['q', tg() ? '%dd(10)x' : 'TPR 20,10', 'Beam quality', tg() ? 0.003 : 0.004, tg() ? 1 : 3], ['kq', 'k Q', 'From the chamber’s table or fit below', 0.0012, 4],
      ['dw', 'D w at 10 cm', 'cGy per MU', 0.003, 4], ['dmax', 'D w at the depth of maximum', 'cGy per MU', 0.003, 4]];
    // ---- the dock: the protocol, the beam, the day and the set-up
    const note = para('small prose', ''), certs = h('div');
    wb.rail.appendChild(U.group('Session', [
      U.seg({ id: 'rd-protocol', label: 'Protocol', items: [['tg51', 'AAPM TG-51'], ['trs398', 'IAEA TRS-398']], value: st.protocol, size: 'small', onChange: p => { st.protocol = p; resetDay(); fresh(); } }),
      U.seg({ id: 'rd-beam', label: 'Beam', items: Object.keys(DAYS).map(k => [k, DAYS[k].name]), value: st.beam, size: 'small', onChange: b => { st.beam = b; resetDay(); fresh(); } }),
      U.button({ id: 'rd-newday', label: 'A new day (new numbers)', icon: 'reset', onClick: () => { st.day = newDay(); resetDay(); fresh(); } })], { id: 'rd-g-session' }));
    wb.rail.appendChild(U.group('The set-up', [note, certs], { id: 'rd-g-setup' }));
    // ---- the toolbar: the three voltages; each reading is said once, when it is taken
    const fire = v => U.button({ id: 'rd-fire-' + (v > 0 ? 'p' : 'n') + Math.abs(v), label: volt(v) + ' V', ariaLabel: 'Deliver 100 MU at ' + volt(v) + ' V', icon: 'beam', kind: v === 300 ? 'primary' : undefined, size: 'small', onClick: () => {
      wb.busy(true, { label: 'Deliver 100 MU at ' + volt(v) + ' V' });
      const m = reading(v); st.day.log.push({ beam: st.beam, v: v, m: m }); draw();
      wb.busy(false, { say: 'Reading ' + (v > 0 ? '+' : '−') + fmt.fix(Math.abs(m), 3) + ' nC per 100 MU at ' + volt(v) + ' V.' });
    } });
    for (const v of [300, -300, 150]) wb.toolbar.appendChild(fire(v));
    const clear = U.button({ id: 'rd-clearlog', label: 'Clear the log', icon: 'reset', kind: 'quiet', size: 'small', onClick: () => { st.day.log = st.day.log.filter(x => x.beam !== st.beam); draw(); } });
    wb.toolbar.appendChild(clear);
    // ---- the stage: every reading taken with this beam
    const plotEl = h('div', { id: 'rd-meter', class: 'chm-plot' }); wb.stage.appendChild(plotEl);
    const plot = new BL.Chart(plotEl, { fill: true });
    const tiles = [U.tile({ id: 'rd-last', label: 'Last reading' }), U.tile({ id: 'rd-tile-p300', label: 'Mean at +300 V', unit: 'nC' }), U.tile({ id: 'rd-tile-n300', label: 'Mean at −300 V', unit: 'nC' }), U.tile({ id: 'rd-tile-p150', label: 'Mean at +150 V', unit: 'nC' })];
    wb.strip.set(tiles, { lead: 0 });
    // ---- under the stage: the scan, the log, the worksheet, the protocol as printed, the working
    const box = {}, panel = (title, key, id, o) => { box[key] = h('div', { class: 'stack' }); const p = U.panel(title, [box[key]], Object.assign({ id: id }, o)); wb.panels.appendChild(p); return p; };
    panel('Worksheet', 'sheet', 'rd-sheet', { span: 'all' }); panel('Depth-dose scan', 'scan', 'rd-scan'); panel('Electrometer log', 'log', 'rd-logpanel');
    const refPanel = panel('The protocol, as printed', 'ref', 'rd-ref', { span: 'all' }), workPanel = panel('The working, from your readings', 'work', 'rd-working', { span: 'all' });
    BL.calmL2.hint(wb, 'rd-try', 'press each of the three voltages a few times, because the means are what the worksheet needs.');
    if (pion.el) wb.predictSlot(pion.el);
    const chips = {}, inputs = {}; let verdict = null;
    const needs = () => { if (expected().have) return false; BL.toast('Take a reading at +300 V, −300 V and +150 V first.'); return true; };
    function check() {
      if (needs()) return;
      const F = FACTORS(), ex = expected(), e = st.entries;
      for (const f of F) { const v = parseFloat(String(inputs[f[0]].value).replace(',', '.')); e[f[0]] = { v: inputs[f[0]].value, ok: isFinite(v) ? Math.abs(v - ex[f[0]]) <= Math.abs(ex[f[0]]) * f[3] : undefined }; }
      st.checks = (st.checks || 0) + 1;
      const n300 = count(300), nm300 = count(-300);
      if (e.ppol && e.ppol.ok === true) S2.done('chamber-polarity', { stars: stars([true, n300 <= 3 && nm300 <= 3, !!(e.pion && e.pion.ok === true)]), value: ex.ppol, unit: 'polarity correction' });
      if (F.every(f => e[f[0]] && e[f[0]].ok === true)) S2.done('chamber-session', { stars: stars([true, st.checks <= 2, st.checks === 1]), value: ex.dmax, unit: 'cGy per MU at dmax', note: st.checks + ' check' + (st.checks === 1 ? '' : 's') });
      draw();
      BL.calmL2.say(F.filter(f => e[f[0]].ok === true).length + ' of ' + F.length + ' lines agree.');
    }
    // the parts that change only with the protocol, the beam or the day
    function fresh() {
      const d = DAYS[st.beam], day = st.day;
      note.textContent = 'A Farmer-type chamber (cavity radius 0.31 cm) with its centre at 10 cm depth in a water tank, SSD 100 cm, 10 × 10 cm² field, ' + d.name + ' beam. ' + (tg() ? 'Its certificate gives a cobalt-60 absorbed-dose-to-water coefficient at 22 °C and 101.33 kPa.' : 'Its certificate gives an absorbed-dose-to-water coefficient for cobalt-60 at 20 °C and 101.3 kPa.') + ' The chamber, the machine and the weather are invented for this exercise.';
      for (const k of ['scan', 'sheet', 'ref']) BL.clear(box[k]);
      BL.clear(certs); certs.appendChild(kv([['N D,w (cobalt-60)', fmt.fix(day.N, 3) + ' cGy/nC'], ['Water temperature', fmt.fix(day.T, 1) + ' °C'], ['Pressure', fmt.fix(day.P, 2) + ' kPa'], ['Electrometer factor', '1.000']], ' small', 'rd-setup'));
      const rows = [['Depth of maximum', { mv6: '1.5', mv10: '2.4', mv18: '3.3' }[st.beam] + ' cm'], ['%dd(10), open beam', fmt.fix(d.dd10, 1) + '%'], ['PDD at 20 cm ÷ PDD at 10 cm', fmt.fix(d.pdd2010, 3)]];
      if (d.pb && tg()) rows.push(['%dd(10) with 1 mm lead foil at 50 cm', fmt.fix(d.pb, 1) + '%']);
      box.scan.appendChild(para('small dim', 'Already shifted to the effective point of measurement.')); box.scan.appendChild(kv(rows));
      box.sheet.appendChild(para('small muted', 'Work each line out from your own readings and type it in. Check compares it with the value that follows from those readings.'));
      const lines = h('div', { class: 'chm-sheet' });
      for (const f of FACTORS()) {
        const e = st.entries[f[0]] || {}, inp = inputs[f[0]] = h('input', { class: 'input num chm-in', type: 'text', inputmode: 'decimal', id: 'ws-' + f[0], autocomplete: 'off', 'aria-describedby': 'ws-' + f[0] + '-what' });
        inp.value = e.v === undefined ? '' : e.v;
        inp.addEventListener('change', () => { st.entries[f[0]] = { v: inp.value }; save(); chip(f[0]); });
        chips[f[0]] = h('span', { class: 'chm-chip' });
        lines.appendChild(h('div', { class: 'chm-line' }, h('div', null, h('label', { 'for': 'ws-' + f[0], html: sub(f[1]) }), h('div', { class: 'small dim', id: 'ws-' + f[0] + '-what', text: f[2] })), inp, chips[f[0]]));
      }
      box.sheet.appendChild(lines);
      box.sheet.appendChild(h('div', { class: 'row' }, U.button({ id: 'ws-check', label: 'Check', icon: 'check', onClick: check }), U.button({ id: 'ws-show', label: 'Show the working', icon: 'eye', kind: 'quiet', onClick: () => { if (needs()) return; st.shown = !st.shown; draw(); } })));
      verdict = h('div'); box.sheet.appendChild(verdict);
      const head = refPanel.querySelector('h3'); if (head) head.textContent = tg() ? 'TG-51, as printed' : 'TRS-398 (2000 edition), as printed';
      const li = tg() ? ['P<sub>TP</sub> = [(273.2 + T) ÷ 295.2] × [101.33 ÷ P]', 'P<sub>pol</sub> = |(M<sup>+</sup> − M<sup>−</sup>) ÷ (2M)|, with signed readings', 'P<sub>ion</sub> = (1 − V<sub>H</sub>/V<sub>L</sub>) ÷ (M<sub>H</sub>/M<sub>L</sub> − V<sub>H</sub>/V<sub>L</sub>) for a pulsed beam',
        'Below 10 MV, for a beam with a flattening filter, %dd(10)<sub>x</sub> = %dd(10). At 10 MV and above (without a flattening filter: at every energy), with the foil at 50 cm: %dd(10)<sub>x</sub> = [0.8905 + 0.00150 %dd(10)<sub>Pb</sub>] × %dd(10)<sub>Pb</sub> if %dd(10)<sub>Pb</sub> is 73% or more; below 73%, %dd(10)<sub>x</sub> = %dd(10)<sub>Pb</sub>', 'k<sub>Q</sub> = 0.9882 + 1.486 × 10<sup>−3</sup> %dd(10)<sub>x</sub> − 2.140 × 10<sup>−5</sup> (%dd(10)<sub>x</sub>)² for this chamber type (addendum, 63% to 86%)', 'D<sub>w</sub> = M k<sub>Q</sub> N<sub>D,w</sub>, with M = M<sub>raw</sub> P<sub>TP</sub> P<sub>ion</sub> P<sub>pol</sub> P<sub>elec</sub>']
        : ['k<sub>TP</sub> = [(273.2 + T) ÷ 293.2] × [101.3 ÷ P]', 'k<sub>pol</sub> = (|M<sup>+</sup>| + |M<sup>−</sup>|) ÷ (2M)', 'k<sub>s</sub> = 2.337 − 3.636 (M<sub>1</sub>/M<sub>2</sub>) + 2.299 (M<sub>1</sub>/M<sub>2</sub>)² for a pulsed beam with V<sub>1</sub>/V<sub>2</sub> = 2',
          'TPR<sub>20,10</sub> = 1.2661 × PDD<sub>20,10</sub> − 0.0595', 'k<sub>Q</sub> for this chamber type against TPR<sub>20,10</sub>: 0.62 → 0.998, 0.65 → 0.995, 0.68 → 0.993, 0.70 → 0.991, 0.72 → 0.989, 0.74 → 0.986, 0.76 → 0.982, 0.78 → 0.975, 0.80 → 0.969 (interpolate)', 'D<sub>w,Q</sub> = M<sub>Q</sub> N<sub>D,w</sub> k<sub>Q</sub>, with M<sub>Q</sub> = M k<sub>TP</sub> k<sub>s</sub> k<sub>pol</sub> k<sub>elec</sub>'];
      box.ref.appendChild(h('ul', { class: 'prose small' }, li.map(x => h('li', { html: x }))));
      box.ref.appendChild(para('small dim', 'Checked against the protocols on 1 December 2026. They have not been checked against the 2024 revision of TRS-398, whose chamber data may differ. Not for clinical use.'));
      draw();
    }
    function chip(k) { const e = st.entries[k] || {}; BL.clear(chips[k]); if (e.ok === true) chips[k].appendChild(U.badge('agrees', 'good')); else if (e.ok === false) chips[k].appendChild(U.badge('check again', 'bad')); }
    // everything that follows from the readings
    function draw() {
      save();
      const mine = logOf(), ex = expected(), last = mine.length ? mine[mine.length - 1] : null, d = DAYS[st.beam];
      clear.hidden = !mine.length;
      const at = v => ({ value: isFinite(mean(v)) ? fmt.fix(mean(v), 3) : '–', sub: times(count(v)) });
      tiles[0].update({ value: last ? (last.v > 0 ? '+' : '−') + fmt.fix(Math.abs(last.m), 3) : '–', unit: last ? 'nC' : '', sub: last ? 'per 100 MU at ' + volt(last.v) + ' V' : 'Deliver 100 MU to take a reading' });
      tiles[1].update(at(300)); tiles[2].update(at(-300)); tiles[3].update(at(150));
      wb.status(times(mine.length) + ' with the ' + d.name + ' beam');
      const pts = v => mine.map((x, i) => [i + 1, Math.abs(x.m), x.v]).filter(p => p[2] === v).map(p => [p[0], p[1]]), n = Math.max(9.5, mine.length + 0.5);
      const ser = [[300, '--ss1', 'circle'], [-300, '--ss4', 'square'], [150, '--ss3', 'triangle']].map(q => ({ name: volt(q[0]) + ' V', color: q[1], markers: q[2], width: 0.01, pts: pts(q[0]) })).filter(x => x.pts.length);
      const all = mine.map(x => Math.abs(x.m)), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = Math.max(0.003 * hi, 0.15 * (hi - lo));
      plot.set({ x: { label: 'Reading number', name: 'Reading', min: 0.5, max: n }, y: Object.assign({ label: 'Size of the reading (nC per 100 MU)' }, mine.length ? { min: lo - pad, max: hi + pad } : { min: 0, max: 20 }), series: ser, legendAlways: true, empty: 'Deliver 100 MU to take a reading.', label: 'The readings of the electrometer in the order they were taken, without their sign' });
      if (ex.have && pion.locked()) pion.reveal(100 * (ex.pion - 1));
      BL.clear(box.log);
      box.log.appendChild(mine.length ? U.table({ id: 'rd-log', columns: [{ key: 'run', label: 'Run', num: true }, { key: 'bias', label: 'Bias', num: true }, { key: 'mu', label: 'MU', num: true }, { key: 'rd', label: 'Reading', num: true }],
        rows: mine.map((x, i) => ({ run: String(i + 1), bias: volt(x.v) + ' V', mu: '100', rd: (x.v > 0 ? '+' : '−') + fmt.fix(x.m, 3) + ' nC' })) }) : para('small dim', 'No readings yet. Take at least one at each voltage; repeat them and use the means.'));
      const F = FACTORS(); for (const f of F) chip(f[0]);
      BL.clear(verdict);
      if (F.every(f => (st.entries[f[0]] || {}).ok === true)) verdict.appendChild(U.callout('good', 'Every line agrees. The machine is delivering ' + fmt.fix(ex.dmax, 3) + ' cGy per MU at the depth of maximum; a clinic would now adjust the monitor chamber gain so that this reads 1.000.'));
      const open = !!(st.shown && ex.have); workPanel.hidden = !open; BL.clear(box.work); const sb = BL.$('ws-show'); if (sb && sb.setLabel) sb.setLabel(open ? 'Hide the working' : 'Show the working');
      if (open) box.work.appendChild(kv([['Mean reading at +300 V', fmt.fix(mean(300), 3) + ' nC'], ['at −300 V', fmt.fix(mean(-300), 3) + ' nC'], ['at +150 V', fmt.fix(mean(150), 3) + ' nC'], [tg() ? 'P TP' : 'k TP', fmt.fix(ex.ptp, 4)], [tg() ? 'P pol' : 'k pol', fmt.fix(ex.ppol, 4)], [tg() ? 'P ion' : 'k s', fmt.fix(ex.pion, 4)],
        ['M', fmt.fix(ex.M, 3) + ' nC'], [tg() ? '%dd(10)x' : 'TPR 20,10', fmt.fix(ex.q, tg() ? 1 : 3)], ['k Q', fmt.fix(ex.kq, 4)], ['D w at 10 cm', fmt.fix(ex.dw, 4) + ' cGy/MU'], ['D w at the depth of maximum', fmt.fix(ex.dmax, 4) + ' cGy/MU']]));
    }
    fresh();
    wb.trace({ chart: plot, datum: null });
    return () => { try { plot.destroy(); } catch (e) { /* the page is going */ } };
  }

  BL.addStyle('chamber', '.chm-pane,.chm-plot{min-width:0;width:100%}.chm-plot{height:100%}.chm-off{display:none!important}.chm-selection{margin:0;padding:var(--sp-2) var(--sp-3);border-left:2px solid var(--accent);background:var(--tint);font-family:var(--font-m);font-size:var(--t-xs);overflow-wrap:anywhere}' +
    'html[data-tabbar="on"] .wb-toolbar > #rd-fire-p300.btn.primary{padding-inline:var(--sp-3);gap:var(--sp-2)}html[data-tabbar="on"] .wb-toolbar > #rd-fire-p300.btn.primary > .btn-label{position:static;width:auto;height:auto;overflow:visible;clip-path:none}' +          // one of three voltages: beside -300 V and +150 V a glyph alone would not say which
    '#view:not([data-tier="compact"]) #chamber-lab{--wb-chrome:194px}' +          // with a tab row the stage would end just under half of the view: it takes the gap under the strip;
    '#chamber-lab .wb-pane-title{display:none}' +      // the switch in the toolbar names the picture; its room goes to the picture
    '.chm-sheet{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,calc(360px * var(--ts))),1fr));gap:var(--sp-2) var(--sp-5)}.chm-line{display:grid;grid-template-columns:minmax(0,1fr) calc(112px * var(--ts)) calc(100px * var(--ts));gap:var(--sp-3);align-items:center}.chm-line label{font-weight:600}.chm-in{width:100%}@media (max-width:560px){.chm-line{grid-template-columns:minmax(0,1fr) calc(100px * var(--ts))}.chm-chip:empty{display:none}}');

  BL.addPresets('chamber', SETUPS.map(x => ({ id: x.arg, title: x.title })));
  let cleanup = null, host = null;
  const close = () => { if (cleanup) { const f = cleanup; cleanup = null; try { f(); } catch (e) { console.error(e); } } };
  const setupOf = arg => SETUPS.find(x => x.arg === arg) || null, lastKind = () => { const x = setupOf(BL.store.get('cavity', {}).kind); return x && x.tab === 'cav' ? x : setupOf('slab'); };
  function show(root, x) {
    close(); BL.clear(root); host = root;
    if (x.tab === 'cav') BL.store.set('cavity', Object.assign({}, BL.store.get('cavity', {}), { kind: x.arg }));
    BL.store.set('chamberTab', x.tab);
    const U = BL.ui;
    const wb = U.workbench({ id: 'chamber-lab', section: 'chamber', eyebrow: 'Physics lab', title: 'Chamber lab', stageTitle: x.stage, presets: { view: 'chamber', current: x.arg },
      purpose: 'From charge in a cavity to dose in water: why an ionisation chamber measures dose to water, and what it takes to turn its charge into one. A cavity on the Monte Carlo bench, then a reference-dosimetry session with a virtual electrometer.',
      limits: 'The cavity bench is approximate 2D transport, uniform in z, with approximate coherent (Rayleigh) scattering angles and no fluorescence. Ratio uncertainties are conservative bounds from batch scores. Restricted stopping-power integrals omit track-end terms and are not protocol benchmarks. The session uses an invented chamber, machine and weather, and the protocol equations as printed in TG-51 and TRS-398 (2000 edition); not for clinical use.',
      about: [h('p', { text: 'The cavity tab runs the same engine as the Monte Carlo bench, set up as a Fano test, a thin gas slab or a Farmer-type chamber in cross-section; the reading is a ratio of doses with its statistical uncertainty. The session tab simulates the readings a chamber would give at different bias voltages on an invented day, including polarity and recombination effects, and checks your worksheet against the values that follow from your own readings.' })] });
    BL.calmL2.setup(wb);
    root.appendChild(wb.root);
    wb.setup(x.arg);
    const body = wb.root.querySelector('.wb-body'); if (body && !body.id) body.id = 'chamber-tab-panel';
    wb.topics(U.tabs({ id: 'chamber-tab', label: 'Chamber lab pages', items: TABS, value: x.tab, panel: body || undefined, onChange: t => go(t === 'ref' ? 'worksheet' : lastKind().arg, 'chamber-tab-' + t) }));
    cleanup = x.tab === 'cav' ? cavityTab(wb) : refdosTab(wb);
  }
  // another set-up, in place: its own bench and its own address; no new page in the history
  function go(arg, focusId) {
    const x = setupOf(arg), root = host; if (!x || !root) return;
    const a = document.activeElement, mine = !!(a && a !== document.body && root.contains(a));
    try { if (BL.ui.pageChanged) BL.ui.pageChanged(); } catch (e) { /* a convenience */ }
    show(root, x);
    try { BL.link('chamber-' + x.arg, x.title); } catch (e) { /* the address is a convenience */ }
    if (mine && focusId) { const n = BL.$(focusId); if (n) { try { n.focus({ preventScroll: true }); } catch (e) { /* not essential */ } } }
  }
  BL.views.chamber = {
    enter(root, arg) {
      show(root, setupOf(arg) || (BL.store.get('chamberTab', 'cav') === 'ref' ? setupOf('worksheet') : lastKind()));
      if (arg && !setupOf(arg)) BL.unknownArg('chamber', arg);
    },
    leave() { close(); host = null; },
  };
})();
