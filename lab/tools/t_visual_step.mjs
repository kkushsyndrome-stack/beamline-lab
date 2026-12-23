// The replay's step switch: one segment, 2 % of them, or the next change of species; Shift takes five; the table follows.
import assert from 'node:assert/strict';
import {boot,makeEvent} from './dom.mjs';
const app=boot({mods:['mods/visual.js','mods/visual_plane.js','mods/visual_transport.js','mods/visual_field.js'],quiet:true,strict:true});
const {bench:b,visual:V,B}=app.BL;
app.visit('bench-shower'); b.show.live=false; b.clearTallies(); B.seed(9);
b.W.trace=b.addSeg; B.run(b.W,b.beams,12); b.W.trace=null; b.tick(performance.now()+400);
app.click('#bench-replay');
const s=V.active, total=s.data.length/5, q=n=>s.data[(n-1)*5], stage=app.$('#ve-stage');
const key=(k,shift)=>stage.dispatchEvent(makeEvent('keydown',{key:k,shiftKey:!!shift,bubbles:true}));
const to=n=>app.input('#ve-scrub',String(n)), pick=v=>app.click('#ve-step-'+v);
assert(total>60,'a history long enough to test: '+total);
// the runs of one species, worked out here on their own
const starts=[]; for(let n=1;n<=total;n++) if(n===1||q(n)!==q(n-1)) starts.push(n);
assert(starts.length>3,'the species changes: '+starts.length+' runs');
to(10); key('ArrowRight'); assert.equal(s.index,11); key('ArrowRight',true); assert.equal(s.index,16); key('ArrowLeft',true); assert.equal(s.index,11);
pick('pct'); const d=Math.max(1,Math.round(total*0.02));
to(10); app.click('#ve-next'); assert.equal(s.index,10+d); app.click('#ve-prev'); assert.equal(s.index,10);
to(total); key('ArrowRight',true); assert.equal(s.index,total); to(1); key('ArrowLeft',true); assert.equal(s.index,1);
pick('kind'); to(1);
for(const n of starts.slice(1)) { app.click('#ve-next'); assert.equal(s.index,n); }
app.click('#ve-next'); assert.equal(s.index,total,'after the last change: the end');
const last=starts.at(-1); if(total>last) { app.click('#ve-prev'); assert.equal(s.index,last,'back to the start of this run first'); }
for(const n of starts.slice(0,-1).reverse()) { app.click('#ve-prev'); assert.equal(s.index,n); }
// a key pressed on the switch chooses there and does not move the replay
const at=s.index; app.$('#ve-step-kind').dispatchEvent(makeEvent('keydown',{key:'ArrowRight',bubbles:true})); assert.equal(s.index,at);
// the table marks the segment shown, and a row chosen moves the replay
app.click('#ve-table'); const box=app.$('#ve-table-box'), on=()=>box.querySelectorAll('[aria-current]').map(e=>e.getAttribute('data-n'));
to(7); assert.deepEqual([...on()],['7']);
box.querySelector('[data-n="5"]').click(); assert.equal(s.index,5); assert.deepEqual([...on()],['5']);
// past a thousand segments the table shows the thousand that holds the one shown
to(total); assert.deepEqual([...on()],[String(total)]); assert.equal(box.querySelectorAll('[data-n]').length,total-Math.floor((total-1)/1000)*1000);
to(1000); assert.deepEqual([...on()],['1000']); to(1001); assert.deepEqual([...on()],['1001']);
app.click('#ve-q0'); assert.deepEqual([...on()],[String(s.index)],'the mark is there after a filter');
app.click('#ve-return');
console.log('replay steps: '+total+' segments, '+starts.length+' runs, all as expected');
