// What the open replay writes to the page each frame. The picture and the marker move every frame; the numbers beside them are
// text, which costs layout, so playing writes them about ten times a second, writes nothing that has not changed, and is exact at every stop.
import assert from 'node:assert/strict';
import {boot} from './dom.mjs';
const app=boot({mods:['mods/visual.js','mods/visual_plane.js','mods/visual_transport.js','mods/visual_field.js'],quiet:true,strict:true});
const {bench:b,B,visual:V}=app.BL;
app.visit('bench-shower');
b.show.live=false; b.clearTallies(); B.seed(9);
const w=b.W; w.trace=b.addSeg; B.run(w,b.beams,12); w.trace=null;
app.click('#bench-replay');
const s=V.active; assert(s && s.data.length/5>20,'a history long enough to play');
const writes={}, watch=id=>{const e=app.$(id); let v=e.textContent; const real=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'textContent')||Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Object.getPrototypeOf(e)),'textContent');
  writes[id]=0; Object.defineProperty(e,'textContent',{configurable:true,get(){return real.get.call(this);},set(x){writes[id]++;real.set.call(this,x);}});};
for(const id of ['#ve-x','#ve-count','#ve-status']) watch(id);
const final=s.data.length/5;
// rewind, then play: 16 ms frames
app.input('#ve-scrub','1'); assert.equal(s.index,1);
for(const k of Object.keys(writes)) writes[k]=0;
app.click('#ve-play');
app.pump(25,16);                           // 400 ms of playback
assert(s.index>1,'it played');
const playing=app.$('#ve-play').getAttribute('aria-pressed')==='true';
assert(playing,'still playing after 400 ms'); { assert(writes['#ve-x']<=6,'the readout is written about ten times a second while playing ('+writes['#ve-x']+' in 25 frames)'); assert(writes['#ve-count']<=6); }
// stop: exact
app.click('#ve-play');
const n=s.index,i=(n-1)*5;
assert.equal(app.text('#ve-x'),s.data[i+3].toFixed(4),'the x readout is exact when playback stops');
assert.equal(app.text('#ve-count'),app.BL.fmt.int(n)+' / '+app.BL.fmt.int(final));
// an unchanged draw writes no text
for(const k of Object.keys(writes)) writes[k]=0;
app.click('#ve-detail'); app.click('#ve-full');
assert.equal(writes['#ve-x']+writes['#ve-count']+writes['#ve-status'],0,'a redraw of the same segment writes no text');
// seek is exact at once
app.input('#ve-scrub','3'); assert.equal(app.text('#ve-count'),'3 / '+app.BL.fmt.int(final));
// play to the end: exact at the end
app.click('#ve-play'); app.pump(900,16);
assert.equal(s.index,final,'playback reaches the end'); assert.equal(app.text('#ve-count'),app.BL.fmt.int(final)+' / '+app.BL.fmt.int(final),'the count is exact at the end');
assert.deepEqual(app.errors,[]); assert.deepEqual(app.consoleErrors,[]);
console.log('PASS replay text writes: throttled while playing, exact at stops, none when unchanged');
process.exit(0);
