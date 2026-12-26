// A read-only companion to the scored plane. No calls to the transport engine from the drawing path.
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, ui = BL.ui;
  const f = n => BL.fmt.sig(n, 4);
  // on a phone the run's words keep two lines of the status line, so the picture does not move when a run starts or ends
  BL.addStyle('bench-inspection', '.lab-frame-run{display:inline-flex;flex-wrap:wrap;gap:0 var(--sp-3);align-items:baseline}.lab-frame-run .lab-run-status::before{content:none}.lab-frame-run .lab-run-status:empty{display:none}.lab-frame-run,.lab-frame-run .lab-run-meta{min-width:0;max-width:100%}.lab-frame-run .lab-run-meta{flex:0 1 auto;font:inherit;color:inherit}' +
    '.bench-nums .lab-frame-run{margin-inline-start:var(--sp-3)}#view[data-tier="compact"] .bench-nums .lab-frame-run,#view:not([data-tier="wide"],[data-tier="ultra"]) .lab-run-extra{display:none}#view[data-tier="compact"] :is(.lab-frame-run,.bench-nums){min-height:calc(2em * var(--lh));align-content:flex-start}' +
    '#bench-inspection-panel[hidden]{display:none}#bench-inspection-panel>header{flex-wrap:wrap}#bench-inspection-panel .ui-panel-title{flex:1 0 auto;max-width:100%}#bench-inspection-panel .lab-slice{margin-top:var(--sp-3)}#bench-inspection-panel .lab-section-canvas{width:100%}');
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
    if (!n) return 'Cell score only';
    if (!r || !r.name) return 'R' + n;
    return r.name.startsWith('R' + n + ' · ') ? r.name : 'R' + n + ' · ' + r.name;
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
  function download(b, log, job, phase) {
    const w = b.W;
    if (b.changed || b.drag) { BL.toast('Finish the geometry edit before saving its scores.'); return; }
    const record = { format:'Beamline Lab bench snapshot 1', version:BL.VERSION, build:BL.BUILD, time:new Date().toISOString(),
      scene:b.scene.id, title:b.scene.title, source:b.src, beams:b.beams, historyCount:w.nPrim,
      model:'2D material grid with 3D particle directions', grid:{ nx:w.nx, ny:w.ny, cellSizeCm:w.h,
        order:'Row-major, x fastest. Arrays use [value, repeat count].', material:encode(w.mat), region:encode(w.reg), bzTesla:encode(w.bz) },
      materialKey:materials().map(m=>[m.index,m.key]), regions:b.scene.regions || [], transport:{},
      acquisition:job ? { status:phase || 'Run in progress', startHistories:job.start, requestedHistories:job.requested,
        scoredHistories:b.running ? w.nPrim-job.start : job.scored } : null,
      deposition:{ unit:'MeV per cell, total across histories', weighted:!!w.pt, values:Array.from(w.edep) }, events:log.slice(),
      randomState:'The transport engine does not expose an exact replay seed for this run.' };
    for (const key of ['ecut','thMax','mirrorY','pt','fluReg','specMax','cspecMax','cspecU','colW']) record.transport[key] = w[key];
    record.transport.scoresKerma = !!w.kerma;
    record.transport.scoresPlane = !!w.colN;
    BL.save('beamline-'+b.scene.id+'-snapshot.json',JSON.stringify(record),'application/json');
  }
  // On a page with a frame the frame speaks: its lamp, its run line and its announcer carry the run, so nothing here is a live region or a
  // second progress line; the frame's status line takes the counts of the run, a tool in the toolbar opens the inspection, and the
  // inspection stands with the other panels under the picture. A page without a frame keeps the strip with its own status region.
  function inspection(b, host) {
    const wb = b.wb || null;
    const status = h('span',{class:'lab-run-status',role:wb ? null : 'status'});
    const meta = h('span',{class:'lab-run-meta'}), over = h('span',{class:'lab-run-extra'});
    const progress = wb ? null : h('progress',{max:'1',value:'0','aria-label':'Requested run progress',hidden:true});
    const show = open => {
      if (open && wb && panel.parentNode !== wb.panels) wb.panels.insertBefore(panel, wb.panels.firstChild);
      panel.hidden = !open; toggle.setAttribute('aria-expanded',String(open)); if (panel.isConnected) toggle.setAttribute('aria-controls',panel.id);
      if (!open) return;
      rebuild();
      if (!wb) return;
      const title = document.getElementById('bench-inspection-panel-title');
      if (title) { title.setAttribute('tabindex','-1'); try { title.focus({preventScroll:true}); panel.scrollIntoView({block:'nearest'}); } catch (e) { /* the panel is on the page */ } }
    };
    const toggle = wb ? ui.button({id:'lab-inspect',icon:'eye',ariaLabel:'Inspect set-up',title:'Inspect set-up: the materials on one line of the grid, the checks and the run events',size:'small',kind:'quiet',onClick:()=>show(panel.hidden)})
      : ui.button({label:'Inspect set-up',icon:'layers',size:'small',kind:'quiet',onClick:()=>show(panel.hidden)});
    const log = [];
    const save = ui.button({label:'Save snapshot',icon:'download',size:'small',onClick:()=>download(b,log,job,phase)});
    const plane = h('canvas',{class:'lab-section-canvas'});
    const slice = h('div',{class:'lab-slice'});
    const table = h('div',{class:'lab-section-table'}), checks = h('dl',{class:'lab-checks'});
    const journal = h('ol',{class:'lab-journal','aria-label':'Run events'});
    const content = [h('div',{class:'lab-section-grid'},h('div',null,plane,slice),checks),table,journal];
    const panel = wb ? ui.panel('Material section',content,{id:'bench-inspection-panel',span:'all',actions:[save,ui.button({id:'lab-inspect-close',label:'Close',icon:'close',kind:'quiet',size:'small',onClick:()=>{ show(false); const more=wb.toolbar.querySelector('[aria-haspopup="menu"]'), back=toggle.getClientRects().length||!more?toggle:more; try { back.focus({preventScroll:true}); back.scrollIntoView({block:'nearest',inline:'nearest'}); } catch (e) { /* the page stays where it is */ } }})]})
      : h('section',{class:'lab-inspector',id:'bench-inspection-panel','aria-label':'Geometry and run inspection'},h('div',{class:'lab-section-head'},h('h3',{text:'Material section'}),save),content);
    panel.hidden = true;
    if (!wb) toggle.setAttribute('aria-controls',panel.id); toggle.setAttribute('aria-expanded','false');   // in the frame the panel joins the page at its first opening
    const bar = wb ? h('span',{class:'lab-frame-run'},status,meta) : h('div',{class:'lab-run-strip'},status,progress,meta,toggle);
    const counted = !!(wb && b.nums && b.nums.parentNode);
    if (wb) {
      if (counted) b.nums.appendChild(bar); else wb.status(bar);
      b.toolbar.appendChild(toggle); wb.panels.appendChild(panel);
    } else { host.appendChild(bar); host.appendChild(panel); }
    const pic = ui.stage(plane,{label:'Oblique view of the material grid and the selected section',zoom:false,minH:150,maxH:250,height:cw=>cw*.41,describe:()=>said,draw:(c,s)=>paint(c,s)});
    let row = 0, slider = null, sliderFor = '', said = '';
    let cache = null, tableRow = -1, job = null, phase = '';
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
      let valid = w.mat.length===n, fieldValid = w.bz.length===n, regionsValid = w.reg.length===n;
      let minField=Infinity, maxField=-Infinity;
      const used=new Set(), scored=new Set();
      for (let i=0;i<n;i++) {
        const key=w.mat[i], col=colours[key]||[128,128,128]; valid=valid&&!!m[key]; fieldValid=fieldValid&&Number.isFinite(w.bz[i]);
        minField=Math.min(minField,w.bz[i]); maxField=Math.max(maxField,w.bz[i]);
        regionsValid=regionsValid && w.reg[i]<=BL.B.NREG;
        used.add(key); if (w.reg[i]) scored.add(w.reg[i]);
        const at=i*4; for(let k=0;k<3;k++) pix.data[at+k]=col[k]; pix.data[at+3]=255;
      }
      ctx.putImageData(pix,0,0);
      return {image:off, valid, fieldValid, minField, maxField, regionsValid, used, scored};
    }
    // the slice is chosen in cm: the centre of a row of cells
    function pickSlice() {
      const w=b.W, key=w.ny+'|'+w.h;
      if (sliderFor===key) { slider.set((row+.5)*w.h); return; }
      sliderFor=key; BL.clear(slice);
      slider=ui.slider({id:'bench-section-row',label:'Slice position',unit:'cm',min:.5*w.h,max:(w.ny-.5)*w.h,step:w.h,value:(row+.5)*w.h,format:f,onChange:v=>{row=Math.min(w.ny-1,Math.max(0,Math.round(v/w.h-.5)));draw();}});
      slice.appendChild(slider);
    }
    function paint(c,s) {
      const w=b.W,width=s.w,height=s.h,tone=t=>BL.css(t);
      c.fillStyle=tone('--screen');c.fillRect(0,0,width,height);
      if (!w||!cache) return;
      const top=ui.px(12)+12,foot=ui.px(12)+14;
      const scale=Math.min((width-50)/(w.nx+.42*w.ny),(height-top-foot)/(.65*w.ny));
      const dx=scale*.42,dy=scale*.65,span=w.nx*scale,ox=(width-span-w.ny*dx)/2,oy=top+(height-top-foot-w.ny*dy)/2;
      const X=(x,j)=>ox+x*scale+(w.ny-j)*dx, Y=j=>oy+j*dy;
      c.save();c.transform(scale,0,-dx,dy,X(0,0),oy);c.imageSmoothingEnabled=false;c.drawImage(cache.image,0,0);c.restore();
      c.lineWidth=1;c.strokeStyle=tone('--screen-dim');c.beginPath();
      for(const [i,p] of [[0,0],[w.nx,0],[w.nx,w.ny],[0,w.ny],[0,0]]) c.lineTo(X(i,p),Y(p));c.stroke();
      const chosen=row+.5; c.lineWidth=2;c.strokeStyle=tone('--screen-accent');c.setLineDash([4,3]);c.beginPath();c.moveTo(X(0,chosen)-5,Y(chosen));c.lineTo(X(w.nx,chosen)+5,Y(chosen));c.stroke();c.setLineDash([]);
      s.text(f(w.nx*w.h)+' × '+f(w.ny*w.h)+' cm',12,ui.px(12)+5,{mono:true});
      s.text('XY grid, oblique view',12,height-8,{color:tone('--screen-dim')});
    }
    function draw() {
      const w=b.W;
      if (!w||panel.hidden||!cache) return;
      const y=row=Math.min(w.ny-1,Math.max(0,row));
      said='Slice at '+f((y+.5)*w.h)+' cm of '+f(w.ny*w.h)+' cm.';
      pic.redraw();
      if (tableRow===y) return;
      tableRow=y;
      const runs=sample(w,y);
      BL.clear(table);
      table.appendChild(ui.table({columns:[{key:'span',label:'X interval (cm)'},{key:'material',label:'Material'},{key:'reg',label:'Scoring region'},{key:'field',label:'Bz (T)',num:true}],
        rows:runs.map(r=>({span:f(r.start*w.h)+' – '+f(r.end*w.h),material:materials()[r.mat]?.name||'Unknown',reg:labelRegion(b.scene,r.reg),field:f(r.bz)}))}));
    }
    function rebuild() {
      if (panel.hidden||!b.W) return;
      const w=b.W; if (!cache) cache=geometry();
      BL.clear(checks);
      const check=(key,value)=>{checks.appendChild(h('dt',{text:key}));checks.appendChild(h('dd',{text:value}));};
      check('Grid',w.nx+' × '+w.ny+' cells · '+f(w.h)+' cm');check('Materials',cache.valid?cache.used.size+' assigned':'Check material indices');
      const energies=[];
      const sourcesValid=b.beams.length>0 && b.beams.every(beam=>{
        const lines=beam.lines || [[beam.E,1]];
        if (!(beam.q in BL.QNAME) || !lines.length || !lines.some(line=>line[1]>0)) return false;
        for (const [energy,weight] of lines) {
          if (!Number.isFinite(energy) || energy<=0 || !Number.isFinite(weight) || weight<0) return false;
          if (weight>0) energies.push(energy);
        }
        return true;
      });
      const range=(lo,hi,unit)=>f(lo)+(lo===hi?'':' to '+f(hi))+' '+unit;
      check('Source',sourcesValid ? [...new Set(b.beams.map(beam=>BL.QNAME[beam.q]))].join(' + ')+' · '+range(Math.min(...energies),Math.max(...energies),'MeV') : 'Check beam energies and weights');
      check('Magnetic field',cache.fieldValid?range(cache.minField,cache.maxField,'T'):'Check field values');
      check('Scoring',cache.regionsValid?cache.scored.size+(cache.scored.size===1?' region':' regions')+' + cell deposition':'Check region indices');
      check('Engine',typeof BL.B.run==='function'?'Local Monte Carlo':'Unavailable');
      pickSlice(); draw(); drawLog();
    }
    const put = (el,text) => { if (el._said!==text) { el._said=text; el.textContent=text; } };
    // while a phone's controls sheet is open the kit reads out every change of the status line, so the words of a run wait until it closes
    const held = () => { const v=document.getElementById('view'); return !!(wb && document.documentElement.hasAttribute('data-sheet') && v && v.getAttribute('data-tier')==='compact'); };
    function refresh() {
      const w=b.W;if (!w) return;
      const live=b.show.live&&!(ui.motionPaused&&ui.motionPaused()), rate=b.running?BL.sim.rate():0;
      if (job && b.running) job.scored=Math.max(0,w.nPrim-job.start);
      if (held()) return;
      const n=BL.fmt.int, eta=job&&b.running&&rate>0&&performance.now()-job.at>1500?' · ~'+Math.ceil(Math.max(0,job.requested-job.scored)/rate)+' s left':'';
      const extra=job && job.scored>job.requested?' · '+n(job.scored-job.requested)+' extra':'', idle=live?'Preview histories are added to the result':'Ready for a measurement';
      if (wb) {      // the lamp says that the beam is on, the run line how far it is, and the tiles or the counters how many histories there are
        put(status,b.running?'':phase);
        // where the page's own counters stand beside them, the words leave the counts to the counters
        if (counted) put(meta,!job?'':b.running?eta.slice(3):n(job.scored)+' scored');
        else put(meta,!job?idle:b.running?n(job.requested)+' requested'+eta:n(job.scored)+' scored / '+n(job.requested)+' requested');
        put(over,!job||b.running?'':(counted?'':extra)+(live?' · live sampling continues':'')); if (over.parentNode!==meta) meta.appendChild(over);
        return;
      }
      put(status,b.running?'Run in progress':phase || (live?'Live sampling':'Configured'));
      bar.setAttribute('data-state',b.running?'active':phase==='Run complete'?'done':'idle');
      progress.hidden=!job;
      if (job) {
        progress.value=Math.min(1,job.scored/job.requested);
        progress.setAttribute('aria-valuetext',n(job.scored)+' scored of '+n(job.requested)+' requested');
      }
      const executor=b.running&&BL.sim.cur?.threaded?' · '+BL.sim.threads+' local workers':'';
      put(meta,job?n(job.scored)+' scored / '+n(job.requested)+' requested'+extra+eta+executor+(!b.running&&live?' · live sampling continues':''):idle);
    }
    // the frame says nothing at a stop, so the stop is said here through its announcer; not when an edit starts the run again at once,
    // when the scene is replaced or when the page is left. A strip without a frame is a status region of its own.
    let gone=false;
    const sayStop = j => { if (wb && ui.announce) Promise.resolve().then(()=>{ if (!gone && job===j && phase==='Run stopped' && !b.running) ui.announce('Run stopped: '+BL.fmt.int(j.scored)+' of '+BL.fmt.int(j.requested)+' histories.'); }); };
    function reset() { job=null;phase=''; }
    function changed() { reset();cache=null;tableRow=-1;log.length=0;if(b.W) row=Math.floor(b.W.ny/2);add('Configuration loaded');rebuild();refresh(); }
    const off=[b.on('scene',changed),b.on('edit',changed),b.on('source',changed),b.on('resetCounts',()=>{reset();add('Counts reset');refresh();}),
      b.on('state',()=>{
        if (b.running && BL.sim.cur) {const j=BL.sim.cur;job={start:j.n0,requested:j.target-j.n0,scored:0,at:performance.now()};phase='';add('Run started');}
        else if (job && !phase) {
          job.scored=b.W.nPrim-job.start;phase='Run stopped';add(phase);
          // A design test announces its own cancellation. Capture the owner now,
          // before its deferred state handler clears busy and announces the result.
          if (!BL.challenge?.busy) sayStop(job);
        }
        refresh();
      }),b.on('done',()=>{if(job) job.scored=b.W.nPrim-job.start;phase='Run complete';add(phase);refresh();}),b.on('update',refresh)];
    if (ui.onMotion) off.push(ui.onMotion(refresh));      // the trickle rests while motion is paused, and the words follow
    // the sheet closes: the words catch up
    const sheet=wb&&window.MutationObserver?new MutationObserver(refresh):null;
    if(sheet) sheet.observe(document.documentElement,{attributes:true,attributeFilter:['data-sheet']});
    changed();
    return ()=>{gone=true;off.forEach(unsub=>unsub());if(sheet)sheet.disconnect();pic.destroy();bar.remove();panel.remove();toggle.remove();};
  }
  ui.benchInspection=inspection;
})();
