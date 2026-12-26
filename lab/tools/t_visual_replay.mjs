// Normal page mount, real trace callback, no workers or uncontrolled scoring.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {boot,bootPage,makeEvent} from './dom.mjs';

// Optional integration run after node build.mjs:
//   node tools/t_visual_replay.mjs --measurement [--workers]
// Drive the built Bench with its normal Run and replay controls. The DOM harness
// advances animation callbacks explicitly, so these results are never GPU timings.
if (process.argv.includes('--measurement')) {
  const workers=process.argv.includes('--workers');
  const page=bootPage(readFileSync(new URL('../Beamline-Lab-desktop.html',import.meta.url),'utf8'),{workers,quiet:true});
  const {bench, B, sim, visual}=page.BL;
  try {
    assert.deepEqual(page.BL.loadErrors,[]);
    for (const scene of workers ? ['shower','ere'] : ['orbits','shower']) {
      page.visit('bench-'+scene);
      if(scene==='ere') bench.load(page.BL.resolveScene(page.BL.sceneById(scene),'b15'));
      bench.show.live=false;
      bench.show.tracks=true;
      bench.syncToggles();
      bench.clearTallies();
      const w=bench.W, n=scene==='ere'?96:24, target=bench.scene.target;
      assert.equal(target,({orbits:2000,shower:30000,ere:8000000})[scene]);
      // Record a fixed set of main-thread histories first, then request the
      // full additional measurement. Workers use their original independent seeds.
      B.seed(9);
      const raw=Array.from({length:n},()=>[]);
      w.trace=(...segment)=>raw[w.nPrim-1].push(...segment);
      B.run(w,bench.beams,n);
      w.trace=null;
      let reference, next;
      if (!workers) {
        B.run(w,bench.beams,target);
        reference=structuredClone(w);
        next=Array.from({length:4},()=>B.rand());
      }
      bench.clearTallies();
      B.seed(9);
      w.trace=bench.addSeg;
      B.run(w,bench.beams,n);
      w.trace=null;
      const recorder=bench.historyRecorder;
      assert.deepEqual(recorder.histories.map(r=>r.samples),raw);
      const densest=raw.reduce((best,s,i)=>s.length>raw[best].length?i:best,0);
      let completions=0, composites=0;
      const off=bench.on('done',()=>completions++);
      const original=bench.sk.drawNow;
      bench.sk.drawNow=function(...args){composites++;return original.apply(this,args);};
      try {
        page.click('#bench-run');
        assert(bench.running);
        assert.equal(Boolean(sim.cur.threaded),workers);
        assert.equal(sim.cur.target,n+target);
        page.click('#bench-replay');
        page.input('#ve-history',String(densest+1));
        const state=visual.active, samples=state.data;
        assert.deepEqual(samples,raw[densest]);
        assert.equal(state.current.id,densest+1);
        assert.equal(page.text('#ve-source'),'Measurement continues on the bench');
        const covered=composites;
        page.click('#ve-play');
        let maxIndex=0;
        const finished=await page.until(()=>{
          assert.equal(visual.active,state);
          assert.equal(state.data,samples);
          maxIndex=Math.max(maxIndex,state.index);
          if(bench.running && state.index===samples.length/5) page.click('#ve-play');
          return !bench.running;
        },300000);
        assert(finished,scene+' measurement timeout');
        assert(maxIndex>1,'replay failed to advance');
        assert.equal(completions,1);
        assert.equal(sim.cur,null);
        assert.equal(composites,covered,'covered Bench painted');
        assert.equal(page.text('#ve-source'),'Bench sampling paused');
        assert.deepEqual(state.data,raw[densest]);
        assert.deepEqual(recorder.histories.slice(0,n).map(r=>r.samples),raw);
        assert(!recorder.overflow);
        assert(w.nPrim>=n+target);
        if(workers) {
          assert(!sim.failed);
          assert(sim.threads>0);
        } else {
          assert.deepEqual(w,reference,scene+' full world changed');
          assert.deepEqual(Array.from({length:4},()=>B.rand()),next,scene+' RNG changed');
        }
        const scored=w.nPrim;
        page.click('#ve-return');
        assert(!visual.active && !bench.replayOpen && !page.$('#ve-replay'));
        assert(composites>covered,'Bench failed to repaint on return');
        page.pump(3);
        assert.equal(w.nPrim,scored,'score changed after completion');
        assert.equal(completions,1);
        console.log('PASS',JSON.stringify({scene,workers:workers?sim.threads:0,initial:n,requested:target,
          scored:scored-n,selected:densest+1,segments:samples.length/5,retained:raw.reduce((sum,s)=>sum+s.length/5,0),
          parity:workers?'independent worker seeds, lifecycle only':'exact world and next four RNG draws'}));
      } finally {
        bench.sk.drawNow=original;
        off();
        if(bench.running) bench.stop();
      }
      page.visit('home');
      assert(!bench.historyRecorder && !visual.active);
    }
    assert.deepEqual(page.errors,[]);
    assert.deepEqual(page.consoleErrors,[]);
  } finally {
    page.stopWorkers();
  }
  process.exit(0);
}
const app=boot({mods:['mods/visual.js','mods/visual_plane.js','mods/visual_transport.js','mods/visual_field.js'],quiet:true,strict:true});
const {bench:b,visual:V,B}=app.BL;
const click=id=>app.click('#ve-'+id);
const r=V.createRecorder(2,3);
r.record(1,-1,0,0,1,0);
r.record(2,0,0,1,2,1); r.record(2,0,2,1,1,1); r.record(2,0,1,1,8,3);
assert(r.full && r.overflow);
assert.deepEqual(r.histories,[{id:1,samples:[-1,0,0,1,0]}]);
r.reset();
assert(!r.full && !r.overflow);
assert.deepEqual(V.settings({mode:'unknown',quality:'unknown'}),{mode:'Educational',quality:'High'});
assert.deepEqual(V.qualities.map(q=>V.resolution(q,1)),[0.85,1,1.5]);
for (const scene of ['shower','orbits','ere']) {
  app.visit('bench-'+scene);
  if (scene==='ere') b.load(app.BL.resolveScene(app.BL.sceneById(scene),'b15'));
  b.show.live=false;
  b.clearTallies(); B.seed(scene==='ere'?10:9);     // seed 10: electrons of two of the 96 histories come back into the water
  const w=b.W, recorded=b.historyRecorder;
  const n=scene==='ere'?96:12;
  w.trace=b.addSeg; B.run(w,b.beams,n); w.trace=null;
  const actual=structuredClone(recorded.histories);
  b.tick(performance.now()+400);
  const initial={edep:w.edep.slice(),dose:b.dimg.data.slice(),eIn:w.eIn,grid:w.mat.slice(),bz:w.bz.slice()};
  app.click('#bench-replay');
  const s=V.active;
  assert(s);
  assert.equal(app.text('#ve-backend'),'Canvas 2D');
  assert.equal(s.index,s.data.length/5);
  assert.deepEqual(s.data,actual.find(r=>r.id===s.current.id).samples);
  if(scene==='ere') {                               // it opens on an electron that leaves the water at x = 12 cm and comes back
    const back=actual.filter(({samples:q})=>{ let out=false; for(let j=0;j<q.length;j+=5) if(q[j]===-1) { if(q[j+1]===12 && q[j+3]>12) out=true; if(out && q[j+1]>12 && q[j+3]===12) return true; } return false; }).map(r=>r.id);
    assert(back.includes(s.current.id),`opened on history ${s.current.id}; these return: ${back}`);
  }
  const last=s.index;
  click('prev'); assert.equal(s.index,last-1);
  app.$('#ve-stage').dispatchEvent(makeEvent('keydown',{key:'ArrowLeft',bubbles:true}));
  assert.equal(s.index,last-2);
  click('next'); assert.equal(s.index,last-1);
  app.input('#ve-scrub','1'); assert.equal(s.index,1);
  click('full'); assert.equal(s.focus,'Full grid');
  const track=s.data.slice(), id=s.current.id;
  for (const mode of V.modes) for (const quality of V.qualities) {
    click(mode.toLowerCase()); app.input('#ve-quality',quality);
    assert.deepEqual(s.options,{mode,quality});
    assert.deepEqual(s.data,track);
    assert.equal(s.index,1);
  }
  click('q0');
  for(let i=0;i<s.data.length;i+=5) assert.equal(s.data[i],-1);
  assert.equal(s.data.length/5,s.current.counts[0]);
  click('all'); assert.deepEqual(s.data,track);
  click('following'); assert.notEqual(s.current.id,id);
  click('prior'); assert.equal(s.current.id,id);
  click('play'); assert.equal(app.text('#ve-play'),'Pause');
  app.BL.ui.setMotionPaused(true); assert.equal(app.text('#ve-play'),'Play'); assert.equal(app.$('#ve-play').getAttribute('aria-disabled'),'true');
  app.BL.ui.setMotionPaused(false);
  assert.deepEqual(recorded.histories,actual);
  assert.deepEqual({edep:w.edep,dose:b.dimg.data,eIn:w.eIn,grid:w.mat,bz:w.bz},initial);
  assert.equal(w.nPrim,n);
  b.clearTallies();
  assert.equal(V.active,null); assert.equal(recorded.histories.length,0);
  app.visit('bench-pdd');
  assert.equal(b.historyRecorder,null); assert(!app.$('#bench-replay'));
  console.log('PASS',scene,'record, replay, filters, 9 presentation/quality pairs, motion, unchanged dose, cleanup');
}
// Exercise the default segment budget with actual shower callbacks. Give the
// isolated recorder a high history limit to reach its segment boundary first.
// Normal Bench selection for this scene remains capped at 24 histories.
app.visit('bench-shower');
b.show.live=false;
b.clearTallies();
B.seed(9);
const dense=V.createRecorder(1024), raw=[];
const w=b.W;
w.trace=(...s)=>{
  const id=w.nPrim;
  if(raw.length<id) raw.push({id,samples:[]});
  raw[id-1].samples.push(...s);
  dense.record(id,...s);
};
try { B.run(w,b.beams,160); } finally { w.trace=null; }
assert.equal(w.nPrim,160);
assert(dense.full && dense.overflow);
const kept=dense.histories.length;
assert(kept>0 && kept<raw.length);
assert.deepEqual(dense.histories,raw.slice(0,kept));
const segments=dense.histories.reduce((n,r)=>n+r.samples.length/5,0);
assert(segments<=240000 && segments+raw[kept].samples.length/5>240000);
console.log('PASS dense shower',kept,'whole histories,',segments,'segments. First rejected history had',raw[kept].samples.length/5,'segments.');
dense.reset();
assert.equal(dense.histories.length,0);
assert(!dense.overflow && !dense.full);
app.visit('home');
assert.deepEqual(app.errors,[]); assert.deepEqual(app.consoleErrors,[]);
console.log('PASS complete-history capacity guard and presentation controls');
process.exit(0);
