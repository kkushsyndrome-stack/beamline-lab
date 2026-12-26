// Normal page mount, real trace callback, no workers or uncontrolled scoring.
import assert from 'node:assert/strict';
import {boot,makeEvent} from './dom.mjs';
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
assert.deepEqual(app.errors,[]); assert.deepEqual(app.consoleErrors,[]);
console.log('PASS complete-history capacity guard and presentation controls');
process.exit(0);
