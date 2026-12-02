// A read-only companion to the scored plane. No calls to the transport engine from the drawing path.
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, ui = BL.ui;
  const f = n => BL.fmt.sig(n, 4);
  const materials = () => BL.B.MATS;
  function sample(world, row) {
    const runs = [];
    for (let x = 0; x < world.nx; x++) {
      const i = row * world.nx + x, mat = world.mat[i], reg = world.reg[i], bz = world.bz[i];
      const last = runs[runs.length - 1];
      if (last && last.mat === mat && last.reg === reg && last.bz === bz) last.end = x + 1;
      else runs.push({ start:x, end:x + 1, mat, reg, bz });
    }
    return runs;
  }
  function labelRegion(scene, n) {
    const r = (scene.regions || []).find(item => item.id === n);
    return r && r.name || (n ? 'Region ' + n : 'Unassigned');
  }
  // Merge contiguous equal values without rounding magnetic fields or changing material/region indices.
  function encode(values) {
    const runs = [];
    for (const value of values) {
      const last = runs[runs.length - 1];
      if (last && last[0] === value) last[1]++;
      else runs.push([value,1]);
    }
    return runs;
  }
  function download(b, log) {
    const w = b.W;
    const record = { format:'Beamline Lab bench snapshot 1', version:BL.VERSION, build:BL.BUILD, time:new Date().toISOString(),
      scene:b.scene.id, title:b.scene.title, source:b.src, beams:b.beams, historyCount:w.nPrim,
      model:'2D material grid with 3D particle directions', grid:{ nx:w.nx, ny:w.ny, cellSizeCm:w.h,
        order:'Row-major, x fastest. Arrays use [value, repeat count].', material:encode(w.mat), region:encode(w.reg), bzTesla:encode(w.bz) },
      materialKey:materials().map(m=>[m.index,m.key]), regions:b.scene.regions || [], transport:{},
      deposition:{ unit:'MeV per cell, total across histories', values:Array.from(w.edep) }, events:log.slice(),
      randomState:'The transport engine does not expose an exact replay seed for this run.' };
    for (const key of ['ecut','thMax','mirrorY','pt','fluReg','specMax','cspecMax','cspecU','colW']) record.transport[key] = w[key];
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(record)],{type:'application/json'}));
      const a = h('a',{href:url,download:'beamline-'+b.scene.id+'-snapshot.json'});
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),3000);
    } catch (e) { BL.toast('The snapshot could not be saved in this browser.'); }
  }
  function inspection(b, host) {
    const status = h('span',{class:'lab-run-status',role:'status'});
    const meta = h('span',{class:'lab-run-meta'});
    const progress = h('progress',{max:'1',value:'0','aria-label':'Requested run progress',hidden:true});
    const toggle = ui.button({label:'Inspect setup',icon:'layers',size:'small',kind:'quiet',onClick:()=>{
      panel.hidden = !panel.hidden; toggle.setAttribute('aria-expanded',String(!panel.hidden)); if (!panel.hidden) rebuild();
    }});
    const log = [];
    const panel = h('section',{class:'lab-inspector',id:'bench-inspection-panel',hidden:true,'aria-label':'Geometry and run inspection'});
    toggle.setAttribute('aria-controls',panel.id); toggle.setAttribute('aria-expanded','false');
    const bar = h('div',{class:'lab-run-strip'},status,progress,meta,toggle);
    const row = h('input',{type:'range',min:0,step:1,id:'bench-section-row'});
    const plane = h('canvas',{class:'lab-section-canvas',role:'img','aria-label':'Oblique view of the material grid and selected section'});
    const yLabel = h('output',{'for':row.id});
    const table = h('div',{class:'lab-section-table'}), checks = h('dl',{class:'lab-checks'});
    const journal = h('ol',{class:'lab-journal','aria-label':'Run events'});
    panel.appendChild(h('div',{class:'lab-section-head'},h('h3',{text:'Material section'}),ui.button({label:'Save snapshot',icon:'download',size:'small',onClick:()=>download(b,log)})));
    panel.appendChild(h('div',{class:'lab-section-grid'},h('div',{},plane,h('label',{class:'lab-slice-control',for:row.id},'Slice position',row,yLabel)),checks));
    panel.appendChild(table); panel.appendChild(journal);
    host.appendChild(bar); host.appendChild(panel);
    let cache = null, job = null, phase = '', lastCount = -1, transient = false;
    const add = (event) => {
      if (!b.W) return;
      log.push({time:new Date().toISOString(), event, histories:b.W.nPrim});
      if (log.length > 64) log.shift();
      if (!panel.hidden) drawLog();
    };
    function drawLog() {
      BL.clear(journal);
      for (const x of log.slice(-4).reverse()) journal.appendChild(h('li',{},h('time',{text:x.time.slice(11,19)+' UTC'}),' · '+x.event+' · '+BL.fmt.int(x.histories)+' histories'));
    }
    function geometry() {
      const w = b.W, m = materials(), n = w.nx*w.ny;
      const off = document.createElement('canvas'); off.width=w.nx; off.height=w.ny;
      const ctx=off.getContext('2d'), pix=ctx.createImageData(w.nx,w.ny);
      const palette=m.map(v=>ui.matRGB ? ui.matRGB(v.key) : BL.matColor(v.key));
      const colours=palette.map(v=>Array.isArray(v) ? v : (String(v).match(/[\d.]+/g)||[]).map(Number));
      let valid = w.mat.length===n, fieldValid = true;
      const used=new Set(), scored=new Set();
      for (let i=0;i<n;i++) {
        const key=w.mat[i], col=colours[key]||[128,128,128]; valid=valid&&!!m[key]; fieldValid=fieldValid&&Number.isFinite(w.bz[i]);
        used.add(key); if (w.reg[i]) scored.add(w.reg[i]);
        const at=i*4; for(let k=0;k<3;k++) pix.data[at+k]=col[k]; pix.data[at+3]=255;
      }
      ctx.putImageData(pix,0,0);
      return {image:off, valid, fieldValid, used, scored};
    }
    function draw() {
      const w=b.W;
      if (!w||panel.hidden||!cache) return;
      const y=Math.min(w.ny-1,Math.max(0,Number(row.value)||0)), runs=sample(w,y);
      const width=Math.max(180,plane.clientWidth||460), height=Math.min(250,Math.max(150,width*.41)), dpr=Math.min(3,window.devicePixelRatio||1);
      plane.width=Math.round(width*dpr);plane.height=Math.round(height*dpr);plane.style.height=height+'px';
      const c=plane.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);
      const tone=t=>BL.css(t);
      c.fillStyle=tone('--screen');c.fillRect(0,0,width,height);
      const scale=Math.min((width-50)/(w.nx+.42*w.ny),(height-65)/(.65*w.ny));
      const dx=scale*.42,dy=scale*.65,span=w.nx*scale,ox=(width-span-w.ny*dx)/2,oy=(height-w.ny*dy)/2-3;
      const X=(x,j)=>ox+x*scale+(w.ny-j)*dx, Y=j=>oy+j*dy;
      c.save();c.transform(scale,0,-dx,dy,X(0,0),oy);c.imageSmoothingEnabled=false;c.drawImage(cache.image,0,0);c.restore();
      c.lineWidth=1;c.strokeStyle=tone('--screen-dim');c.beginPath();
      for(const [i,p] of [[0,0],[w.nx,0],[w.nx,w.ny],[0,w.ny],[0,0]]) c.lineTo(X(i,p),Y(p));c.stroke();
      const chosen=y+.5; c.strokeStyle=tone('--lamp');c.setLineDash([4,3]);c.beginPath();c.moveTo(X(0,chosen)-5,Y(chosen));c.lineTo(X(w.nx,chosen)+5,Y(chosen));c.stroke();c.setLineDash([]);
      c.font='12px '+tone('--font-m');c.fillStyle=tone('--screen-ink');c.fillText(f(w.nx*w.h)+' × '+f(w.ny*w.h)+' cm',12,18);
      c.fillStyle=tone('--screen-dim');c.fillText('XY grid · oblique view',12,height-10);
      yLabel.textContent=f(chosen*w.h)+' cm'; row.setAttribute('aria-valuetext',yLabel.textContent);
      BL.clear(table);
      table.appendChild(ui.table({columns:[{key:'span',label:'X interval (cm)'},{key:'material',label:'Material'},{key:'reg',label:'Scoring region'},{key:'field',label:'Bz (T)',num:true}],
        rows:runs.map(r=>({span:f(r.start*w.h)+' – '+f(r.end*w.h),material:materials()[r.mat]?.name||'Unknown',reg:labelRegion(b.scene,r.reg),field:f(r.bz)}))}));
    }
    function rebuild() {
      if (panel.hidden||!b.W) return;
      const w=b.W; cache=geometry();
      BL.clear(checks);
      const check=(key,value)=>{checks.appendChild(h('dt',{text:key}));checks.appendChild(h('dd',{text:value}));};
      check('Grid',w.nx+' × '+w.ny+' cells · '+f(w.h)+' cm');check('Materials',cache.valid?cache.used.size+' assigned':'Check material indices');
      check('Source',b.beams.length ? (BL.QNAME[b.src.q]||'Configured source')+' · '+(b.src.spec||f(b.src.E)+' MeV'):'No beam configured');
      check('Magnetic field',cache.fieldValid?'Finite across grid':'Check field values');
      check('Scoring',cache.scored.size+' named/indexed regions · cell deposition');
      check('Engine',typeof BL.B.run==='function'?'Local Monte Carlo':'Unavailable');
      row.max=String(w.ny-1); draw(); drawLog();
    }
    function refresh() {
      const w=b.W;if (!w) return;
      if (w.nPrim<lastCount) reset();
      lastCount=w.nPrim;
      const live=b.show.live, rate=b.running?BL.sim.rate():0;
      const title=b.running?'Run in progress':phase || (live?'Live sampling':'Configured');
      const progressText=job?BL.fmt.int(job.scored)+' / '+BL.fmt.int(job.target-job.start)+' requested':'';
      if (status.textContent!==title) status.textContent=title;
      bar.setAttribute('data-state',b.running?'active':phase==='Run complete'?'done':'idle');
      if (job && b.running) job.scored=Math.max(0,w.nPrim-job.start);
      progress.hidden=!job;
      if (job) progress.value=Math.min(1,job.scored/Math.max(1,job.target-job.start));
      const executor=b.running&&BL.sim.cur?.threaded?' · '+BL.sim.threads+' local workers':'';
      const eta=b.running&&rate>0?' · ~'+Math.ceil(Math.max(0,job.target-w.nPrim)/rate)+' s left':'';
      meta.textContent=job?(b.running?BL.fmt.int(job.scored)+' / '+BL.fmt.int(job.target-job.start)+' requested':progressText)+eta+executor+(!b.running&&live?' · live sampling continues':''):
        live?'Preview histories contribute to the tallies':'Ready for a measurement';
    }
    function reset() { job=null;phase='';lastCount=-1;transient=false; }
    function changed() { reset();cache=null;log.length=0;if(b.W) row.value=String(Math.floor(b.W.ny/2));add('Configuration loaded');rebuild();refresh(); }
    const off=[b.on('scene',changed),b.on('edit',changed),b.on('source',changed),b.on('resetCounts',()=>{reset();add('Counts reset');refresh();}),
      b.on('state',()=>{
        if (b.running && BL.sim.cur) {const j=BL.sim.cur;job={start:j.n0,target:j.target,scored:0};phase='';transient=true;add('Run started');}
        else if (transient&&job) { job.scored=b.W.nPrim-job.start;phase='Run stopped';transient=false;add(phase); }
        refresh();
      }),b.on('done',()=>{if(job) job.scored=b.W.nPrim-job.start;phase='Run complete';transient=false;add(phase);refresh();}),b.on('update',refresh)];
    row.addEventListener('input',draw);
    const observer=window.ResizeObserver?new ResizeObserver(()=>{if(!panel.hidden)draw();}):null;
    if(observer) observer.observe(plane.parentNode);
    changed();
    return ()=>{off.forEach(unsub=>unsub());if(observer)observer.disconnect();bar.remove();panel.remove();};
  }
  ui.benchInspection=inspection;
})();
