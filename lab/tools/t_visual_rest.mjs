// The bench loop rests. Decoration (the live trickle, the track fades, an idle redraw) asks for no frames while the canvas is out of
// view, the tab is hidden, motion is paused or reduced, or a modal dialog that does not hold the canvas is open; it draws one still
// frame first and wakes when the cause ends. A requested run is a computation: it keeps calling BL.sim.frame() every frame in all
// of those states (except a hidden tab), draws nothing while it is not watched, and draws once at its end.
import assert from 'node:assert/strict';
import {boot,makeEvent} from './dom.mjs';
const app=boot({mods:['mods/visual.js','mods/visual_plane.js','mods/visual_transport.js','mods/visual_field.js'],quiet:true,strict:true});
const {bench:b,B,ui}=app.BL, BL=app.BL;
// a controllable IntersectionObserver, in place before the bench mounts
const watchers=[];
globalThis.IntersectionObserver=class{constructor(cb){this.cb=cb;this.els=new Set();watchers.push(this);}observe(el){this.els.add(el);}unobserve(el){this.els.delete(el);}disconnect(){this.els.clear();this.gone=true;}};
const see=on=>{for(const w of watchers) if(!w.gone) for(const el of w.els) w.cb([{target:el,isIntersecting:on,intersectionRatio:on?1:0}],w);};
let frames=0,draws=0,sims=0;
const wrap=(o,k,f)=>{const real=o[k];o[k]=function(...a){f();return real.apply(this,a);};};
app.visit('bench-shower');
wrap(b,'frame',()=>frames++); wrap(b.sk,'drawNow',()=>draws++); wrap(BL.sim,'frame',()=>sims++);
b.show.live=true; b.show.tracks=true;
const reset=()=>{frames=draws=sims=0;};
const hide=on=>{document.hidden=on; document.dispatchEvent(makeEvent('visibilitychange'));};
const awake=()=>{reset(); app.pump(4,16); return frames;};
const rests=name=>{app.pump(3,16); reset(); app.pump(12,16); assert.equal(frames,0,name+': no frame is asked for'); assert.equal(b.rest.id(),0,name+': no frame is pending');};
assert(b.rest,'the bench has a loop');
assert(awake()>=3,'watched and idle, the loop runs');
assert.equal(ui.motionPaused(),false);
function idleCase(name,on,off){
  on(); rests(name); off(); assert(awake()>=3,name+': wakes when the cause ends');
}
idleCase('out of view',()=>see(false),()=>see(true));
idleCase('hidden tab',()=>hide(true),()=>hide(false));
idleCase('pause motion',()=>ui.setMotionPaused(true),()=>ui.setMotionPaused(false));
let m;
idleCase('replay dialog',()=>{m=ui.modal({id:'rest-dlg',title:'x',body:'y'}); m.open();},()=>m.close());
// the one still frame: resting draws the current state first
see(false); app.pump(3,16); reset(); b.needDraw=false; see(true); app.pump(2,16); assert(draws>=1,'back in view draws the picture again');
// a person's action while resting still redraws at once
ui.setMotionPaused(true); rests('pause motion again'); reset(); b.needDraw=true; app.pump(2,16); assert(draws>=1,'a user action redraws at once under pause motion'); rests('and rests again');
ui.setMotionPaused(false); awake();
// a run: a computation
function runCase(name,on,off,drawsWhile){
  b.stop(); b.clearTallies(); b.show.live=false; app.pump(2,16);
  on(); app.pump(2,16);
  b.run(100000000); assert(b.running);
  reset(); const n0=b.W.nPrim, t0=app.text('#bench-tile-n .ui-tile-num');
  app.pump(40,16);
  assert(sims>=39,name+': BL.sim.frame is called every frame ('+sims+')');
  assert(b.W.nPrim>n0,name+': histories are counted');
  assert.notEqual(app.text('#bench-tile-n .ui-tile-num'),t0,name+': the read-out strip count keeps updating (the toolbar no longer carries it)');
  assert.equal(draws,drawsWhile,name+': canvas draws while running');
  assert.deepEqual(b.segs['-1'].length+b.segs['0'].length+b.segs['1'].length,0,name+': no tracks pile up unseen');
  reset(); b.stop(); app.pump(3,16);
  assert.equal(draws,1,name+': one draw at the end');
  assert.equal(sims,0,name+': a stopped run asks the simulation for nothing');
  off(); app.pump(3,16);
}
runCase('out of view',()=>see(false),()=>see(true),0);
runCase('pause motion',()=>ui.setMotionPaused(true),()=>ui.setMotionPaused(false),0);
runCase('replay dialog',()=>{m=ui.modal({id:'rest-dlg2',title:'x',body:'y'}); m.open();},()=>m.close(),0);
// reduced motion (the program's own setting, as the system's)
document.documentElement.setAttribute('data-motion','reduce');
runCase('reduced motion',()=>{ui.setMotionPaused(true);},()=>{},0);
document.documentElement.removeAttribute('data-motion'); ui.setMotionPaused(false);
// watched, a run draws as it goes
b.stop(); b.clearTallies(); app.pump(2,16); b.run(100000000); reset(); app.pump(30,16); assert(draws>=25,'watched, a run draws every frame'); assert(sims>=29);
// a hidden tab rests the run; showing it wakes it
hide(true); app.pump(3,16); reset(); app.pump(10,16); assert.equal(sims,0,'a run rests while the tab is hidden'); hide(false); app.pump(3,16); assert(sims>=2,'and goes on when it is shown');
b.stop(); app.pump(2,16);
// the kit's own cleanup: everything the loop added is removed when the bench unmounts
// (the kit shares one observer between its loops, so the canvas must no longer be watched by any)
const cv=b.canvas; assert(watchers.some(x=>x.els.has(cv)),'the canvas is watched while mounted');
b.unmount(); assert(!watchers.some(x=>x.els.has(cv)),'the observer lets go of the canvas');
reset(); app.pump(5,16); assert.equal(frames,0,'an unmounted bench asks for no frames');
assert.deepEqual(app.errors,[]); assert.deepEqual(app.consoleErrors,[]);
console.log('PASS the bench loop rests when idle and unwatched, keeps a run going, wakes on the end of each cause, and cleans up');
process.exit(0);
