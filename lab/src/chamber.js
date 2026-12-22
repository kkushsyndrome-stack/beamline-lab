/* Beamline Lab chamber lab: cavities on a fine-grid bench (the Fano test, a slab cavity, a Farmer-type chamber in
 * cross-section) and a reference-dosimetry session with a virtual electrometer and a checked worksheet. */
(function () {
  'use strict';
  // the toolbar's label and right-hand end (Missions, Focus) belong to the workbench: a tab change clears only what the tab put there
  const clearWb = w => { const keep = Array.from(w.toolbar.children).filter(c => /wb-toolbar-(label|end)/.test(c.className)); for (const r of [w.rail, w.toolbar, w.stage, w.tiles, w.panels]) BL.clear(r); for (const k of keep) w.toolbar.appendChild(k); };
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const S2 = BL.s2, stars = S2.stars;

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
    stars: ['Both ratios measured', 'The ratio is lower at 18 MV', 'Both within 3% of the restricted model proxy'] });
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
      source: { q: 0, spec: o.beam, geom: 'parallel', y: 0.5, width: 1, x: 0.0001 }, target: 30000000, show: { tracks: true, dose: true, lin: false } };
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
    const bench = BL.bench, setup = U.group('Set-up', [], { id: 'cav-g-setup' });
    const tMain = U.tile({ id: 'cav-tile-main', label: 'Dose ratio' }), tN = U.tile({ id: 'cav-tile-n', label: 'Histories' }), tU1 = U.tile({ id: 'cav-tile-u1', label: 'Cavity dose ±', unit: '%', sub: 'k = 1' }), tU2 = U.tile({ id: 'cav-tile-u2', label: 'Reference dose ±', unit: '%', sub: 'Conservative k = 1 bound' });
    for (const t of [tMain, tN, tU1, tU2]) wb.tiles.appendChild(t);
    const text = h('div', { class: 'stack', id: 'cav-text-body' }), theory = h('div', { class: 'stack', id: 'cav-theory-body' });
    const apparatus = h('div', { class: 'stack', id: 'cav-apparatus-body' });
    wb.panels.appendChild(U.panel('Apparatus and scoring · XY transport grid', [apparatus], { id: 'cav-apparatus', span: 'all' }));
    const spr = {};                      // slab runs this visit: ratio and uncertainty for each beam
    let pred = null, auditedWorld = null;
    const section = h('div', { class: 'chm-section', id: 'cav-section' });
    const transport = h('div', { id: 'cav-transport' });
    let apparatusStage = null, selectedRegion = 1, regionMap = new Map(), picture = 'apparatus';
    let picker = null, regionDetail = null, sourceNote = null, regionButtons = null;
    function showPicture(value) {
      picture = value; section.hidden = value !== 'apparatus'; transport.hidden = value !== 'transport';
      apparatusTools.hidden = value !== 'apparatus';
      for (const id of ['bench-zoom-in','bench-zoom-out','bench-fit','bench-png','bench-scale','bench-show-dose','bench-show-tracks','bench-show-iso']) {
        const button = BL.$(id);
        if (button) button.hidden = value !== 'transport';
      }
      display.set(value);
      if (value === 'apparatus' && apparatusStage) apparatusStage.redraw();
      if (value === 'transport' && bench.sk) { bench.fitWorld(); bench.needDraw = true; }
    }
    const display = U.tabs({ id: 'cav-display', label: 'Chamber display', sub: true, items: [['apparatus', 'Apparatus'], ['transport', 'Transport']], value: picture, onChange: showPicture });
    const apparatusTools = h('span', {class:'bench-tb-group',role:'group','aria-label':'Apparatus view tools'},
      ...[['zoom-in','Zoom in',1.25],['zoom-out','Zoom out',0.8],['fit','Fit apparatus',0]].map(([icon,label,factor]) =>
        U.button({icon,ariaLabel:label,title:label,kind:'quiet',size:'small',onClick:()=>factor ? apparatusStage.zoomAt(factor) : apparatusStage.fit()})),
      U.button({icon:'download',ariaLabel:'Save apparatus as PNG',title:'Save apparatus as PNG',kind:'quiet',size:'small',onClick:()=>{
        const filename='chamber-'+bench.scene.id+'-apparatus.png';
        apparatusStage.drawNow();
        apparatusStage.canvas.toBlob(blob=>{if(blob)BL.save(filename,blob,'image/png');},'image/png');
      }}));
    function selectRegion(id, say) {
      selectedRegion = +id;
      const R = regionMap.get(selectedRegion);
      if (picker) picker.set(String(selectedRegion));
      if (regionButtons) for (const b of regionButtons.querySelectorAll('button')) b.setAttribute('aria-pressed', String(+b.getAttribute('data-region') === selectedRegion));
      if (regionDetail) regionDetail.textContent = R && R.cells ? 'R' + selectedRegion + ' | ' + R.name + ' | ' + [...R.materials].join(', ') + ' | ' + R.cells + ' cells. Bounds ' + fmt.fix((R.x1-R.x0)*10,2) + ' x ' + fmt.fix((R.y1-R.y0)*10,2) + ' mm. Density ' + [...R.densities].join(', ') + ' g/cm3; mass per z length ' + fmt.sig(R.mass,4) + ' g/cm.' : 'R' + selectedRegion + ' is absent in this set-up.';
      const canvas = BL.$('cav-apparatus-canvas'); if (canvas) canvas.setAttribute('aria-label', 'Chamber apparatus: actual XY material and scoring cells. Selected region R' + selectedRegion + '. ' + (regionDetail ? regionDetail.textContent : ''));
      if (say && regionDetail && BL.ui && BL.ui.announce) BL.ui.announce(regionDetail.textContent);   // spoken once, when the trainee chooses; the visible text stays
      if (apparatusStage) apparatusStage.redraw();
    }
    function drawApparatus(c, S) {
      const W = bench.W; if (!W) return;
      const hcm = W.h, endX = W.nx*hcm, endY = W.ny*hcm, p = S.toScreen(0,0), q = S.toScreen(endX,endY), cell = S.len(hcm);
      const ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), line = BL.css('--screen-line'), focus = BL.css('--lamp');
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
      S.text(fano ? 'Electron births throughout the grid' : 'Parallel photon strip  +x',12,21,{color:focus,size:12});
      S.text(fano ? 'Mass-weighted; isotropic in 3D' : (bench.src.spec + ' spectrum | width ' + bench.src.width + ' cm'),12,40,{color:dim,size:12});
      if(!fano) { for(const frac of [.2,.5,.8]) {const yy=bench.src.y-bench.src.width/2+frac*bench.src.width,a=S.toScreen(0,yy);S.arrow(a[0]-24,a[1],a[0]+16,a[1],{color:focus,head:5});} }
      else { const a=S.toScreen(endX*.15,endY*.5);for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2])S.arrow(a[0],a[1],a[0]+Math.cos(angle)*14,a[1]+Math.sin(angle)*14,{color:focus,head:4}); }
      // Compact ID leaders terminate on real cells. Text labels never cover thin walls.
      let j=0;
      for(const [id,R] of regionMap) {if(!id||!R.cells)continue;const a=S.toScreen(R.anchor[0],R.anchor[1]),lx=S.w-29,ly=76+j*25;j++;
        c.strokeStyle=id===selectedRegion?focus:dim;c.lineWidth=id===selectedRegion?1.5:1;c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(lx-11,ly-4);c.lineTo(lx-3,ly-4);c.stroke();S.text('R'+id,lx,ly,{color:id===selectedRegion?focus:ink,size:12,mono:true});
      }
      S.dim(p[0],q[1]+24,q[0],q[1]+24,fmt.fix(endX,2)+' cm',{labelGap:13,size:12});
      S.text('x',q[0],q[1]+54,{align:'right',color:dim,size:12});
      S.text('y',p[0]-21,p[1]-9,{color:dim,size:12});
      S.arrow(p[0]-17,p[1],p[0]-17,q[1],{color:dim,width:1,head:5,both:true});
      c.save();c.translate(p[0]-26,(p[1]+q[1])/2);c.rotate(-Math.PI/2);S.text(fmt.fix(endY,2)+' cm',0,0,{color:ink,size:12,align:'center'});c.restore();
      const cavity=regionMap.get(1);if(cavity&&cavity.cells){const a=S.toScreen(cavity.x0,cavity.y0),b=S.toScreen(cavity.x1,cavity.y0);S.dim(a[0],p[1]-22,b[0],p[1]-22,(st.kind==='farmer'?'Cavity span ':'Gap ')+fmt.fix((cavity.x1-cavity.x0)*10,2)+' mm',{labelGap:-12,size:12,color:focus});}
    }
    function slice() {
      const W=bench.W;if(!W)return;
      regionMap=new Map();
      for(let id=0;id<=5;id++) {const def=bench.scene.regions.find(R=>R.id===id);regionMap.set(id,{name:def?def.name.replace(/^R\d+ . /,''):'Unscored transport medium',cells:0,mass:0,x0:Infinity,x1:0,y0:Infinity,y1:0,materials:new Set(),densities:new Set(),indices:[],anchor:null});}
      for(let i=0;i<W.reg.length;i++){const R=regionMap.get(W.reg[i]);if(!R)continue;const x=i%W.nx,y=Math.floor(i/W.nx),m=BL.B.MATS[W.mat[i]];R.cells++;R.mass+=m.rho*W.h*W.h;R.x0=Math.min(R.x0,x*W.h);R.x1=Math.max(R.x1,(x+1)*W.h);R.y0=Math.min(R.y0,y*W.h);R.y1=Math.max(R.y1,(y+1)*W.h);R.materials.add(m.key);R.densities.add(m.rho);R.indices.push(i);}
      for(const R of regionMap.values())if(R.cells){const cx=(R.x0+R.x1)/2,cy=(R.y0+R.y1)/2;let best=Infinity;for(const i of R.indices){const x=(i%W.nx+.5)*W.h,y=(Math.floor(i/W.nx)+.5)*W.h,d=(x-cx)**2+(y-cy)**2;if(d<best){best=d;R.anchor=[x,y];}}}
      BL.clear(section);
      sourceNote=h('p',{class:'chm-section-title',text:'XY section | '+W.nx+' x '+W.ny+' cells | '+fmt.fix(W.h*10,2)+' mm pitch'});section.appendChild(sourceNote);
      const canvas=h('canvas',{id:'cav-apparatus-canvas',role:'img',tabindex:'0'});section.appendChild(canvas);
      picker=U.select({id:'cav-section-region',label:'Selected region',value:String(selectedRegion),items:[['0','R0 - unscored medium']].concat(bench.scene.regions.map(R=>[String(R.id),R.name])),onChange:v=>selectRegion(v,true)});section.appendChild(picker);
      regionButtons=h('div',{class:'chm-region-buttons',role:'group','aria-label':'Select an actual scoring region'});
      for(const [id,R] of regionMap) if(R.cells)regionButtons.appendChild(h('button',{type:'button',class:'chm-region-button',id:id===0?'cav-run-0':'cav-region-'+id,'data-region':id,'aria-pressed':String(id===selectedRegion),on:{click:()=>selectRegion(id,true)}},'R'+id+' '+(id===0?'Medium':R.name)));
      section.appendChild(regionButtons);
      regionDetail=h('p',{id:'cav-section-detail',class:'chm-selection'});section.appendChild(regionDetail);
      section.appendChild(h('p',{class:'chm-section-note',text:'Equal scale in x and y. Select a region or click its cells. Dashed amber boundary = selection. Uniform in z; an extrusion would be schematic. Top and bottom boundaries mirror particles.'}));
      if(apparatusStage)apparatusStage.destroy();
      apparatusStage=U.stage(canvas,{world:{x0:0,x1:W.nx*W.h,y0:0,y1:W.ny*W.h},pad:{l:36,r:65,t:94,b:67},height:width=>Math.max(350,Math.min(510,(width-101)*W.ny/W.nx+161)),minH:350,maxH:510,draw:drawApparatus,onPointer:(kind,wp)=>{if(kind==='down'){const x=Math.floor(wp[0]/W.h),y=Math.floor(wp[1]/W.h);if(x>=0&&x<W.nx&&y>=0&&y<W.ny){selectRegion(W.reg[y*W.nx+x],true);return true;}}return false;}});
      selectRegion(selectedRegion);showPicture(picture);
    }
    function audit() {
      const W = bench.W; if (!W || W === auditedWorld) return; auditedWorld = W; BL.clear(apparatus);
      slice(Math.floor(W.ny/2));
      const source = bench.src, fano = source.geom === 'fano';
      apparatus.appendChild(h('p', { id: 'cav-geometry', text: W.nx + ' × ' + W.ny + ' actual cells · ' + fmt.fix(W.h * 10, 2) + ' mm pitch · x = 0–' + fmt.fix(W.nx * W.h, 2) + ' cm · y = 0–' + fmt.fix(W.ny * W.h, 2) + ' cm. The stage shows the transported XY slice. Any extrusion is schematic: uniform in z, with three-dimensional particle directions; no finite chamber length or end caps.' }));
      apparatus.appendChild(h('p', { id: 'cav-source-sampling', text: fano ? 'Electron source: all cells are sampled in proportion to density × cell area, uniformly within the selected cell; isotropic directions in 3D. Water gas density = ' + BL.B.MATS[BL.ID.vapour].rho + ' g/cm³; water = ' + BL.B.MATS[BL.ID.water].rho + ' g/cm³. Mirror boundaries in y; finite escape boundaries in x.' : 'Photon source: ' + source.spec + ' engine spectrum; uniform parallel strip at x = ' + source.x + ' cm, centred at y = ' + source.y + ' cm, width ' + source.width + ' cm. Mirror boundaries in y; finite escape boundaries in x.' }));
      const rows = [];
      for (const R of bench.scene.regions) {
        let cells = 0, mass = 0, x0 = Infinity, x1 = 0, y0 = Infinity, y1 = 0; const materials = new Set();
        for (let i = 0; i < W.reg.length; i++) if (W.reg[i] === R.id) { const x = i % W.nx, y = Math.floor(i / W.nx), m = BL.B.MATS[W.mat[i]]; cells++; mass += m.rho * W.h * W.h; materials.add(m.key); x0 = Math.min(x0, x); x1 = Math.max(x1, x+1); y0 = Math.min(y0, y); y1 = Math.max(y1, y+1); }
        rows.push({ id: 'R' + R.id, name: R.name.replace(/^R\d+ · /, ''), mat: cells ? [...materials].join(', ') : 'Absent', bounds: cells ? [x0,x1,y0,y1].map(v => fmt.fix(v*W.h, 3)).join(' / ') : '–', cells: cells, mass: cells ? fmt.sig(mass, 5) : '–' });
      }
      apparatus.appendChild(U.table({ id: 'cav-region-audit', columns: [{key:'id',label:'Region'}, {key:'name',label:'Scores'}, {key:'mat',label:'Material'}, {key:'bounds',label:'x min/max; y min/max (cm)'}, {key:'cells',label:'Cells',num:true}, {key:'mass',label:'Mass per z length (g/cm)',num:true}], rows }));
      apparatus.appendChild(h('p', { class: 'small dim', id: 'cav-method', text: 'Method: dose is scored energy divided by region mass per unit z length. Reference dose = (D2 m2 + D3 m3)/(m2 + m3). The engine estimates each energy-score standard error from batches of ' + BL.B.BATCH + ' histories. Cross-region covariance is not retained, so reference and ratio errors use first-order triangle bounds rather than assume independent scores. The uncertainty excludes geometry, stopping-power-model and other systematic errors; proxy uncertainty is not scored.' }));
      apparatus.appendChild(h('p', { class: 'small dim', text: 'R1 is the cavity score. R2 and R3 are pooled by scored mass for the reference. Material outside these labelled regions still transports particles. Changing any set-up choice stops the beam and clears every tally. Run adds histories; Clear starts a fresh sample.' }));
    }
    const kind = segR({ id: 'cav-kind', label: 'Experiment', items: [['fano', 'Fano test'], ['slab', 'Slab cavity'], ['farmer', 'Farmer-type chamber']], value: st.kind, onChange: k => { st.kind = k; load(); } }, () => load());
    wb.rail.appendChild(U.group('Experiment', [kind], { id: 'cav-g-kind' }));
    wb.rail.appendChild(setup);
    BL.calmL2.hint(wb, 'cav-try', 'choose Slab cavity and press Run: the ratio of water to gas dose settles as histories accumulate, and its uncertainty shrinks.');
    wb.panels.appendChild(U.panel('About this experiment', [text], { id: 'cav-text', span: 'all' }));
    wb.panels.appendChild(U.panel('What cavity theory predicts', [theory], { id: 'cav-theory', span: 'all' }));
    wb.toolbar.appendChild(display); wb.toolbar.appendChild(apparatusTools);
    wb.stage.appendChild(section); wb.stage.appendChild(transport);
    bench.mount(transport, { toolbar: wb.toolbar, footHost: transport });
    BL.calmL2.tidy(wb, 'cav', { ids: ['bench-clear', 'bench-png'], names: /^Save apparatus/ });       // Run stays first; the rest is in More
    const beams = [['co60', 'Cobalt-60'], ['mv6', '6 MV'], ['mv10', '10 MV'], ['mv18', '18 MV']].filter(b => BL.SPECTRA[b[0]]);
    const sg = (id, label, items, key, num) => segR({ id: id, label: label, items: items, value: st[key], size: 'small', onChange: v => { st[key] = num ? +v : v; load(); } }, () => load());
    function load() {
      BL.store.set('cavity', st);
      kind.set(st.kind);
      BL.clear(setup.body);
      const add = c => setup.body.appendChild(c);
      if (st.kind === 'fano') {
        add(sg('cav-e', 'Electron energy', [[0.3, '0.3 MeV'], [1, '1 MeV'], [3, '3 MeV']], 'E', true));
        add(sg('cav-gap', 'Gap', [[0.2, '2 mm'], [0.6, '6 mm']], 'gap', true));
        bench.load(fanoScene(st));
      } else if (st.kind === 'slab') {
        add(sg('cav-beam', 'Beam', beams, 'beam'));
        add(sg('cav-gas', 'Cavity gas', [['air', 'Air'], ['vapour', 'Water gas']], 'gas'));
        add(sg('cav-wall', 'Wall, 0.5 mm', [['water', 'None'], ['graphite', 'Graphite'], ['pmma', 'PMMA'], ['aluminium', 'Aluminium']], 'wall'));
        add(sg('cav-gap', 'Gap', [[0.2, '2 mm'], [0.6, '6 mm']], 'gap', true));
        bench.load(slabScene(st));
      } else {
        add(sg('cav-beam', 'Beam', beams, 'beam'));
        add(sg('cav-cwall', 'Wall, 0.5 mm', [['graphite', 'Graphite'], ['pmma', 'PMMA'], ['none', 'None']], 'cwall'));
        add(sg('cav-el', 'Central electrode', [['aluminium', 'Aluminium'], ['graphite', 'Graphite'], ['none', 'None']], 'electrode'));
        add(sg('cav-r', 'Cavity radius', [[0.3, '3 mm'], [0.15, '1.5 mm']], 'radius', true));
        bench.load(farmerScene({ beam: st.beam, wall: st.cwall, electrode: st.electrode, radius: st.radius }));
      }
      pred = st.kind === 'slab' && st.gas === 'air' ? S2.predict({ id: 'cav-predict', prompt: 'Predict the water-to-air dose ratio (a cavity diagnostic) for the beam you have chosen.', unit: '', tolerance: 0.03, relative: true }) : null;
      selectedRegion=1; picture='apparatus'; audit(); explain(); update();
    }
    function explain() {
      BL.clear(text);
      const T = { fano: ['The Fano test',
        'Electrons are born everywhere at a rate proportional to the mass there, in all directions. The cavity is filled with water at the density of air: the same atoms, 830 times fewer of them. The Fano theorem says the electron fluence spectrum, and so the dose, should then be the same under equilibrium in the gas as in the wall, whatever the size of the cavity.',
        'It is the standard test of an electron transport algorithm, because condensed-history steps tend to go wrong exactly at a boundary between a dense wall and a gas. A code that fails it cannot be trusted for chamber calculations. This engine’s answer, with its uncertainty, is in the tile above. The ideal benchmark is 1; the finite x boundaries and approximate transport can produce systematic departures. The 2% teaching criterion is not a certified accuracy bound.'],
      slab: ['A slab cavity in water',
        'An infinitely wide photon beam crosses water with a thin gas-filled gap in it, past the depth of maximum. The gap tests the Bragg–Gray small-cavity approximation; its validity depends on electron range, gap and wall material. The dose to the gas is that fluence times the stopping power of the gas.',
        'So dose to water = dose to gas × the water-to-gas stopping-power ratio. The ratio is worked out below from the electron fluence scored in the water beside the gap, with unrestricted and restricted mass stopping powers (the latter omits track-end terms). Try the wall materials: a wall that is not water-equivalent changes the electrons that reach the gas, which is what the wall correction factor accounts for. Water gas is a useful composition control, but this photon irradiation does not supply the uniform mass-weighted electron source required by the Fano test.'],
      farmer: ['A Farmer-type chamber, end on',
        'A cross-section through a cylindrical chamber with its axis pointing out of the screen: graphite wall, air cavity, central electrode. The beam comes from the left. The reading is compared with the dose to water at the same depth, well away from the chamber.',
        'The ratio divided by the restricted stopping-power proxy is only a model diagnostic. This extruded cross-section lacks a finite chamber length, end caps and stem, and it cannot determine a clinical overall perturbation correction. The cavity is small and nearly empty, so expect to wait: watch the uncertainty fall as one over the square root of the number of histories. This is why chamber simulations need hours on research codes.']}[st.kind];
      text.appendChild(h('h3', { text: T[0] })); text.appendChild(h('p', { class: 'prose', text: T[1] })); text.appendChild(h('p', { class: 'prose', text: T[2] }));
      if (pred && pred.el) text.appendChild(pred.el);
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
        const t = U.tiles([U.tile({ id: 'cav-spr-sa', label: 'Restricted stopping-power proxy', sub: 'cut-off ' + BL.B.DCUT * 1000 + ' keV', value: isFinite(sprR) ? fmt.fix(sprR, 3) : '–' }), U.tile({ id: 'cav-spr-bg', label: 'Bragg-Gray ratio', sub: 'unrestricted', value: isFinite(sprU) ? fmt.fix(sprU, 3) : '–' }),
          U.tile({ id: 'cav-spr-ratio', label: 'Measured / restricted proxy', value: ready && isFinite(sprR) ? fmt.fix(r / sprR, 3) : '–', sub: 'Diagnostic; proxy uncertainty not scored' })], { dense: true });
        theory.appendChild(t);
        if (ready && rel < 0.02) {
          if (pred && pred.locked()) pred.reveal(r);
          if (st.kind === 'slab' && st.gas === 'air' && st.wall === 'water' && st.gap === 0.2 && isFinite(sprR)) {
            spr[st.beam] = { r: r, sa: sprR };
            const a = spr.co60, b = spr.mv18;
            if (a && b) S2.done('chamber-spr', { stars: stars([true, a.r > b.r, Math.abs(a.r / a.sa - 1) < 0.03 && Math.abs(b.r / b.sa - 1) < 0.03]), value: a.r - b.r, unit: 'drop from cobalt-60 to 18 MV', note: fmt.fix(a.r, 3) + ' and ' + fmt.fix(b.r, 3) });
          }
        }
        theory.appendChild(h('p', { class: 'small dim', text: st.kind === 'farmer' ? 'The last number is a model diagnostic, not a clinical perturbation correction: the reference water is lateral to the cavity and the restricted fluence integral omits track-end terms.' : 'Both integrals use this engine’s electron fluence in R2 and its mass stopping powers. The restricted proxy omits the track-end contribution and is not a complete Spencer–Attix calculation. No protocol value or accuracy tolerance is validated here.' }));
      }
    }
    const off0 = bench.on('update', update);
    const offD = bench.on('done', () => { const W = bench.W, g = W ? bench.regionReading(1) : null; if (W) BL.calmL2.say('Run finished: ' + fmt.count(W.nPrim) + ' histories' + (g && isFinite(g.rel) ? ', statistical uncertainty of the cavity dose ' + fmt.fix(100 * g.rel, 2) + '%.' : '.')); });
    const off = () => { off0(); offD(); };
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
    const pion = S2.predict({ id: 'rd-predict', prompt: 'Predict the recombination correction for this pulsed beam: by how many percent does it raise the reading (for example 0.4 for P_ion = 1.004)?', unit: '%', tolerance: 0.3, relative: true });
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
    const sub = x => x.replace(/ (TP|pol|ion|s|Q|w|20,10|D,w)/g, '<sub>$1</sub>');
    function draw() {
      save();
      clearWb(wb);
      const t = truth(), d = t.d, day = st.day;
      const mine = day.log.filter(x => x.beam === st.beam), ex = expected();
      // rail: the protocol, the beam, the day, and the set-up
      wb.rail.appendChild(U.group('Session', [
        U.seg({ id: 'rd-protocol', label: 'Protocol', items: [['tg51', 'AAPM TG-51'], ['trs398', 'IAEA TRS-398']], value: st.protocol, size: 'small', onChange: p => { st.protocol = p; resetDay(); draw(); } }),
        U.seg({ id: 'rd-beam', label: 'Beam', items: Object.keys(DAYS).map(k => [k, DAYS[k].name]), value: st.beam, size: 'small', onChange: b => { st.beam = b; resetDay(); draw(); } }),
        U.button({ id: 'rd-newday', label: 'A new day (new numbers)', icon: 'reset', onClick: () => { st.day = newDay(); resetDay(); draw(); } })], { id: 'rd-g-session' }));
      wb.rail.appendChild(U.group('The set-up', [h('p', { class: 'small prose', text: 'A Farmer-type chamber (cavity radius 0.31 cm) with its centre at 10 cm depth in a water tank, SSD 100 cm, 10 × 10 cm² field, ' + d.name + ' beam. ' + (tg() ? 'Its certificate gives a cobalt-60 absorbed-dose-to-water coefficient at 22 °C and 101.33 kPa.' : 'Its certificate gives an absorbed-dose-to-water coefficient for cobalt-60 at 20 °C and 101.3 kPa.') + ' The chamber, the machine and the weather are invented for this exercise.' }),
        h('dl', { class: 'kv small', id: 'rd-setup' }, [['N D,w (cobalt-60)', fmt.fix(day.N, 3) + ' cGy/nC'], ['Water temperature', fmt.fix(day.T, 1) + ' °C'], ['Pressure', fmt.fix(day.P, 2) + ' kPa'], ['Electrometer factor', '1.000']].map(r => [h('dt', { text: r[0] }), h('dd', { text: r[1] })]))], { id: 'rd-g-setup' }));
      // toolbar and the electrometer on the stage
      const fire = v => U.button({ id: 'rd-fire-' + (v > 0 ? 'p' : 'n') + Math.abs(v), label: (v > 0 ? '+' : '−') + Math.abs(v) + ' V', icon: 'beam', onClick: () => { const m = reading(v); day.log.push({ beam: st.beam, v: v, m: m }); draw(); BL.calmL2.say('Reading ' + (v > 0 ? '+' : '−') + fmt.fix(Math.abs(m), 3) + ' nC per 100 MU at ' + (v > 0 ? '+' : '−') + Math.abs(v) + ' V'); } });
      wb.toolbar.appendChild(h('span', { class: 'wb-status' }, h('span', { class: 'lamp on' }, h('i'), 'Electrometer')));
      wb.toolbar.appendChild(h('span', { class: 'vr' }));
      wb.toolbar.appendChild(h('span', { class: 'small', style: 'color:var(--screen-dim)', text: 'Deliver 100 MU with the chamber at' }));
      wb.toolbar.appendChild(fire(300)); wb.toolbar.appendChild(fire(-300)); wb.toolbar.appendChild(fire(150));
      wb.toolbar.appendChild(h('span', { class: 'sep' }));
      if (mine.length) wb.toolbar.appendChild(U.button({ id: 'rd-clearlog', label: 'Clear the log', icon: 'reset', kind: 'quiet', size: 'small', onClick: () => { day.log = day.log.filter(x => x.beam !== st.beam); draw(); } }));
      const last = mine.length ? mine[mine.length - 1] : null;
      // the readout is not a live region: each reading is said once, through BL.calmL2.say, when it is taken
      wb.stage.appendChild(h('div', { class: 'chm-meter', id: 'rd-meter' },
        h('div', { class: 'chm-meter-k', text: 'Last reading' }), h('div', { class: 'chm-meter-v', id: 'rd-last', text: last ? (last.v > 0 ? '+' : '−') + fmt.fix(Math.abs(last.m), 3) : '–' }), h('div', { class: 'chm-meter-u', text: last ? 'nC per 100 MU at ' + (last.v > 0 ? '+' : '−') + Math.abs(last.v) + ' V' : 'Deliver 100 MU to take a reading' }),
        h('div', { class: 'chm-meter-n', text: mine.length + ' reading' + (mine.length === 1 ? '' : 's') + ' with the ' + d.name + ' beam' })));
      // tiles: the means you will use
      wb.tiles.appendChild(U.tile({ id: 'rd-tile-p300', label: 'Mean at +300 V', unit: 'nC', value: isFinite(mean(300)) ? fmt.fix(mean(300), 3) : '–', sub: day.log.filter(x => x.beam === st.beam && x.v === 300).length + ' readings' }));
      wb.tiles.appendChild(U.tile({ id: 'rd-tile-n300', label: 'Mean at −300 V', unit: 'nC', value: isFinite(mean(-300)) ? fmt.fix(mean(-300), 3) : '–', sub: day.log.filter(x => x.beam === st.beam && x.v === -300).length + ' readings' }));
      wb.tiles.appendChild(U.tile({ id: 'rd-tile-p150', label: 'Mean at +150 V', unit: 'nC', value: isFinite(mean(150)) ? fmt.fix(mean(150), 3) : '–', sub: day.log.filter(x => x.beam === st.beam && x.v === 150).length + ' readings' }));
      // panels: a line to start with, a prediction, the scan, the log, the worksheet, the protocol as printed
      BL.calmL2.hint(wb, 'rd-try', 'press +300 V, −300 V and +150 V a few times each (the toolbar above the meter), because the means are what the worksheet needs.');
      if (pion.el) wb.panels.appendChild(U.panel('Before you take readings', [pion.el], { id: 'rd-predict-panel', span: 'all' }));
      if (ex.have && pion.locked()) pion.reveal(100 * (ex.pion - 1));
      const rows = [['Depth of maximum', { mv6: '1.5', mv10: '2.4', mv18: '3.3' }[st.beam] + ' cm'], ['%dd(10), open beam', fmt.fix(d.dd10, 1) + '%'], ['PDD at 20 cm ÷ PDD at 10 cm', fmt.fix(d.pdd2010, 3)]];
      if (d.pb && tg()) rows.push(['%dd(10) with 1 mm lead foil at 50 cm', fmt.fix(d.pb, 1) + '%']);
      wb.panels.appendChild(U.panel('Depth-dose scan', [h('p', { class: 'small dim', text: 'Already shifted to the effective point of measurement.' }), h('dl', { class: 'kv' }, rows.map(r => [h('dt', { text: r[0] }), h('dd', { text: r[1] })]))], { id: 'rd-scan' }));
      wb.panels.appendChild(U.panel('Electrometer log', [mine.length ? U.table({ id: 'rd-log', columns: [{ key: 'run', label: 'Run', num: true }, { key: 'bias', label: 'Bias', num: true }, { key: 'mu', label: 'MU', num: true }, { key: 'rd', label: 'Reading', num: true }],
        rows: mine.map((x, i) => ({ run: String(i + 1), bias: (x.v > 0 ? '+' : '−') + Math.abs(x.v) + ' V', mu: '100', rd: (x.v > 0 ? '+' : '−') + fmt.fix(x.m, 3) + ' nC' })) }) : h('p', { class: 'small dim', text: 'No readings yet. Take at least one at each voltage; repeat them and use the means.' })], { id: 'rd-logpanel' }));
      const F = [['ptp', tg() ? 'P TP' : 'k TP', 'Temperature and pressure', 0.0006, 4], ['ppol', tg() ? 'P pol' : 'k pol', 'Polarity, from the ±300 V readings', 0.0008, 4], ['pion', tg() ? 'P ion' : 'k s', 'Recombination, from 300 V and 150 V (pulsed beam)', 0.0008, 4],
        ['M', 'M', 'Fully corrected reading, nC per 100 MU', 0.0015, 3], ['q', tg() ? '%dd(10)x' : 'TPR 20,10', 'Beam quality', tg() ? 0.003 : 0.004, tg() ? 1 : 3], ['kq', 'k Q', 'From the chamber’s table or fit below', 0.0012, 4],
        ['dw', 'D w at 10 cm', 'cGy per MU', 0.003, 4], ['dmax', 'D w at the depth of maximum', 'cGy per MU', 0.003, 4]];
      const sheet = h('div', { class: 'stack' }, h('p', { class: 'small muted', text: 'Work each line out from your own readings and type it in. Check compares it with the value that follows from those readings.' }));
      let all = true;
      for (const f of F) {
        const e = st.entries[f[0]] || {}, inp = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: 'ws-' + f[0], autocomplete: 'off', style: 'max-width:130px' });
        inp.value = e.v === undefined ? '' : e.v;
        inp.addEventListener('change', () => { st.entries[f[0]] = { v: inp.value }; save(); });
        const chip = e.ok === true ? U.badge('agrees', 'good') : e.ok === false ? U.badge('check again', 'bad') : null;
        if (e.ok !== true) all = false;
        sheet.appendChild(h('div', { class: 'row', style: 'align-items:flex-end' }, h('div', { class: 'field', style: 'flex:1;min-width:180px' }, h('label', { 'for': 'ws-' + f[0], html: sub(f[1]) }), h('span', { class: 'small dim', text: f[2] })), inp, h('span', { style: 'min-width:112px' }, chip)));
      }
      sheet.appendChild(h('div', { class: 'row' }, U.button({ id: 'ws-check', label: 'Check', kind: 'primary', icon: 'check', onClick: () => {
        if (!ex.have) { BL.toast('Take a reading at +300 V, −300 V and +150 V first.'); return; }
        for (const f of F) { const inp = BL.$('ws-' + f[0]), v = parseFloat(String(inp.value).replace(',', '.')); st.entries[f[0]] = { v: inp.value, ok: isFinite(v) ? Math.abs(v - ex[f[0]]) <= Math.abs(ex[f[0]]) * f[3] : undefined }; }
        st.checks = (st.checks || 0) + 1;
        const n300 = day.log.filter(x => x.beam === st.beam && x.v === 300).length, nm300 = day.log.filter(x => x.beam === st.beam && x.v === -300).length, e = st.entries;
        if (e.ppol && e.ppol.ok === true) S2.done('chamber-polarity', { stars: stars([true, n300 <= 3 && nm300 <= 3, !!(e.pion && e.pion.ok === true)]), value: ex.ppol, unit: 'polarity correction' });
        if (F.every(f => e[f[0]] && e[f[0]].ok === true)) S2.done('chamber-session', { stars: stars([true, st.checks <= 2, st.checks === 1]), value: ex.dmax, unit: 'cGy per MU at dmax', note: st.checks + ' check' + (st.checks === 1 ? '' : 's') });
        save();
        draw();
      } }), U.button({ id: 'ws-show', label: 'Show the working', icon: 'eye', kind: 'quiet', onClick: () => { if (!ex.have) { BL.toast('Take a reading at +300 V, −300 V and +150 V first.'); return; } st.shown = !st.shown; draw(); } })));
      if (all) sheet.appendChild(U.callout('good', 'Every line agrees. The machine is delivering ' + fmt.fix(ex.dmax, 3) + ' cGy per MU at the depth of maximum; a clinic would now adjust the monitor chamber gain so that this reads 1.000.'));
      wb.panels.appendChild(U.panel('Worksheet', [sheet], { id: 'rd-sheet', span: 'all' }));
      const li = tg() ? ['P<sub>TP</sub> = [(273.2 + T) ÷ 295.2] × [101.33 ÷ P]', 'P<sub>pol</sub> = |(M<sup>+</sup> − M<sup>−</sup>) ÷ (2M)|, with signed readings', 'P<sub>ion</sub> = (1 − V<sub>H</sub>/V<sub>L</sub>) ÷ (M<sub>H</sub>/M<sub>L</sub> − V<sub>H</sub>/V<sub>L</sub>) for a pulsed beam',
        'Below 10 MV, %dd(10)<sub>x</sub> = %dd(10). At 10 MV and above, with the foil at 50 cm: %dd(10)<sub>x</sub> = [0.8905 + 0.00150 %dd(10)<sub>Pb</sub>] × %dd(10)<sub>Pb</sub>', 'k<sub>Q</sub> = 0.9882 + 1.486 × 10<sup>−3</sup> %dd(10)<sub>x</sub> − 2.140 × 10<sup>−5</sup> (%dd(10)<sub>x</sub>)² for this chamber type (addendum, 63% to 86%)', 'D<sub>w</sub> = M k<sub>Q</sub> N<sub>D,w</sub>, with M = M<sub>raw</sub> P<sub>TP</sub> P<sub>ion</sub> P<sub>pol</sub> P<sub>elec</sub>']
        : ['k<sub>TP</sub> = [(273.2 + T) ÷ 293.2] × [101.3 ÷ P]', 'k<sub>pol</sub> = (|M<sup>+</sup>| + |M<sup>−</sup>|) ÷ (2M)', 'k<sub>s</sub> = 2.337 − 3.636 (M<sub>1</sub>/M<sub>2</sub>) + 2.299 (M<sub>1</sub>/M<sub>2</sub>)² for a pulsed beam with V<sub>1</sub>/V<sub>2</sub> = 2',
          'TPR<sub>20,10</sub> = 1.2661 × PDD<sub>20,10</sub> − 0.0595', 'k<sub>Q</sub> for this chamber type against TPR<sub>20,10</sub>: 0.62 → 0.998, 0.65 → 0.995, 0.68 → 0.993, 0.70 → 0.991, 0.72 → 0.989, 0.74 → 0.986, 0.76 → 0.982, 0.78 → 0.975, 0.80 → 0.969 (interpolate)', 'D<sub>w,Q</sub> = M<sub>Q</sub> N<sub>D,w</sub> k<sub>Q</sub>, with M<sub>Q</sub> = M k<sub>TP</sub> k<sub>s</sub> k<sub>pol</sub> k<sub>elec</sub>'];
      wb.panels.appendChild(U.panel(tg() ? 'TG-51, as printed' : 'TRS-398 (2000 edition), as printed', [h('ul', { class: 'prose small' }, li.map(x => h('li', { html: x }))),
        h('p', { class: 'small dim', text: 'Checked against the protocols on 1 December 2026. The 2024 revision of TRS-398 could not be read and its chamber data may differ. Not for clinical use.' })], { id: 'rd-ref', span: 'all' }));
      if (st.shown && ex.have) wb.panels.appendChild(U.panel('The working, from your readings', [h('dl', { class: 'kv' }, [['Mean reading at +300 V', fmt.fix(mean(300), 3) + ' nC'], ['at −300 V', fmt.fix(mean(-300), 3) + ' nC'], ['at +150 V', fmt.fix(mean(150), 3) + ' nC'], [tg() ? 'P TP' : 'k TP', fmt.fix(ex.ptp, 4)], [tg() ? 'P pol' : 'k pol', fmt.fix(ex.ppol, 4)], [tg() ? 'P ion' : 'k s', fmt.fix(ex.pion, 4)],
        ['M', fmt.fix(ex.M, 3) + ' nC'], [tg() ? '%dd(10)x' : 'TPR 20,10', fmt.fix(ex.q, tg() ? 1 : 3)], ['k Q', fmt.fix(ex.kq, 4)], ['D w at 10 cm', fmt.fix(ex.dw, 4) + ' cGy/MU'], ['D w at the depth of maximum', fmt.fix(ex.dmax, 4) + ' cGy/MU']].map(r => [h('dt', { text: r[0] }), h('dd', { text: r[1] })]))], { id: 'rd-working', span: 'all' }));
    }
    draw();
    return () => {};
  }

  BL.addStyle('chamber', '.chm-section{padding:12px;color:var(--screen-ink);min-width:0}.chm-section p{margin:4px 0 10px;font-size:var(--t-xs);overflow-wrap:anywhere}.chm-section-title{font-family:var(--font-m);color:var(--screen-dim)}.chm-section canvas{display:block;width:100%;max-width:100%;touch-action:pan-y}.chm-section .ui-label{color:var(--screen-ink)}.chm-section select.input{color:var(--screen-ink);background-color:var(--screen-3);border-color:var(--screen-line);color-scheme:dark}.chm-section select.input option{color:var(--screen-ink);background:var(--screen-3)}.chm-region-buttons{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.chm-region-button{min-height:36px;padding:5px 9px;border:1px solid var(--screen-line);border-radius:var(--r-xs);background:var(--screen-3);color:var(--screen-ink);font-size:var(--t-xs);cursor:pointer}.chm-region-button[aria-pressed=true]{border-color:var(--lamp);color:var(--lamp);border-style:dashed}.chm-region-button:focus-visible{outline:2px solid var(--focus);outline-offset:2px}.chm-selection{padding:10px;border-left:2px solid var(--lamp);background:var(--screen-2);font-family:var(--font-m);line-height:1.6}.chm-section-note{color:var(--screen-dim)}#cav-transport{min-width:0}#cav-display{flex-shrink:0}' + '.chm-meter{padding:26px 18px;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;min-height:180px;justify-content:center}.chm-meter-k{font-family:var(--font-d);text-transform:uppercase;letter-spacing:.12em;font-size:calc(12.5px * var(--ts));color:var(--screen-dim)}' +
    '.chm-meter-v{font-family:var(--font-m);font-variant-numeric:tabular-nums;font-size:clamp(calc(40px * var(--ts)),9vw,calc(72px * var(--ts)));line-height:1.1;color:var(--lamp);letter-spacing:-.01em}.chm-meter-u,.chm-meter-n{font-family:var(--font-m);font-size:calc(12.5px * var(--ts));color:var(--screen-dim)}');

  BL.addPresets('chamber', [{ id: 'fano', title: 'The Fano test' }, { id: 'slab', title: 'A slab cavity: stopping-power ratio' }, { id: 'farmer', title: 'A Farmer-type chamber, end on' }, { id: 'worksheet', title: 'A reference-dosimetry session' }]);
  let cleanup = null;
  BL.views.chamber = {
    enter(root, arg) {
      const U = BL.ui;
      if (arg === 'fano' || arg === 'slab' || arg === 'farmer') { BL.store.set('cavity', Object.assign({}, BL.store.get('cavity', {}), { kind: arg })); BL.store.set('chamberTab', 'cav'); }
      let tab = arg === 'worksheet' ? 'ref' : BL.store.get('chamberTab', 'cav');
      if (tab !== 'cav' && tab !== 'ref') tab = 'cav';
      const tabs = U.tabs({ id: 'chamber-tab', label: 'Chamber lab pages', items: [['cav', 'Cavities on the bench'], ['ref', 'A reference-dosimetry session']], value: tab, onChange: t => show(t) });
      const wb = U.workbench({ id: 'chamber', eyebrow: 'Ionisation chambers', title: 'From charge in a cavity to dose in water', stageTitle: 'Chamber lab', presets: { view: 'chamber', current: arg },
        purpose: 'Why an ionisation chamber measures dose to water, and what it takes to turn its charge into one: a cavity on the Monte Carlo bench, then a reference-dosimetry session with a virtual electrometer.',
        limits: 'The cavity bench is approximate 2D transport, uniform in z, with approximate coherent (Rayleigh) scattering angles and no fluorescence. Ratio uncertainties are conservative bounds from batch scores. Restricted stopping-power integrals omit track-end terms and are not protocol benchmarks. The session uses an invented chamber, machine and weather, and the protocol equations as printed in TG-51 and TRS-398 (2000 edition); not for clinical use.',
        about: [h('p', { text: 'The cavity tab runs the same Monte Carlo bench as the Bench page, set up as a Fano test, a thin gas slab or a Farmer-type chamber in cross-section; the reading is a ratio of doses with its statistical uncertainty. The session tab simulates the readings a chamber would give at different bias voltages on an invented day, including polarity and recombination effects, and checks your worksheet against the values that follow from your own readings.' })] });
      BL.calmL2.setup(wb);
      root.appendChild(wb.root);
      wb.root.insertBefore(tabs, wb.root.querySelector('.wb-body'));
      function show(t) {
        if (cleanup) { cleanup(); cleanup = null; }
        tab = t; BL.store.set('chamberTab', t);
        clearWb(wb);
        cleanup = t === 'cav' ? cavityTab(wb) : refdosTab(wb);
      }
      show(tab);
    },
    leave() { if (cleanup) { cleanup(); cleanup = null; } },
  };
})();
