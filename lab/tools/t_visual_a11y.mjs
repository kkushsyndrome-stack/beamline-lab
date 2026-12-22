// Keyboard and teardown behaviour of the replay: focus stays in the dialog when a control cannot act, the table region
// keeps its own keys, reduced motion gives a reason for Play being off, and an error while the replay is torn down
// still unmounts the bench and clears its recorder.
import assert from 'node:assert/strict';
import {boot,makeEvent} from './dom.mjs';
const app=boot({mods:['mods/visual.js','mods/visual_plane.js','mods/visual_transport.js','mods/visual_field.js'],quiet:true,strict:true});
const {bench:b,B,visual:V}=app.BL;
const said=[]; const announce=app.BL.ui.announce; app.BL.ui.announce=t=>{said.push(t); return announce(t);};
function openReplay(scene) {
  app.visit('bench-'+scene);
  b.show.live=false; b.show.tracks=true; b.clearTallies(); B.seed(9);
  b.run(12); app.pump(40,16);
  assert(!b.running,'run finished');
  app.click('#bench-replay');
  assert(V.active,'viewer opened');
}
// 6. a fault in the field glyph drawing must not stop the bench: it falls back to the old glyphs
{
  const real=app.BL.visualField;
  app.visit('bench-orbits'); b.show.field=true;
  app.BL.visualField={...real,draw(){ throw new Error('glyph fault'); }};
  b.needDraw=true; b.sk.drawNow(); app.pump(3,16);
  assert(b.fieldSyms && b.fieldSyms.length>0,'the old glyphs were prepared as the fallback');
  app.BL.visualField=real;
  assert.deepEqual(app.errors,[]);
}
openReplay('shower');
const s=V.active, key=(el,k)=>el.dispatchEvent(makeEvent('keydown',{key:k,bubbles:true}));
// 2. focus: stepping back to the first segment must not move focus off the button
app.input('#ve-scrub','2');
const prev=app.$('#ve-prev'); prev.focus();
app.click('#ve-prev');
assert.equal(s.index,1);
assert.equal(prev.getAttribute('aria-disabled'),'true');
assert(!prev.disabled,'the previous button is aria-disabled, not disabled, so it keeps focus');
assert.equal(app.document?.activeElement??globalThis.document.activeElement,prev,'focus stays on the button');
app.click('#ve-prev'); assert.equal(s.index,1,'a click on a control that cannot act does nothing');
// 3. keys inside the table region are left alone
app.click('#ve-table');
const box=app.$('#ve-table-box'); assert(!box.hidden);
assert.equal(app.$('#ve-table').getAttribute('aria-expanded'),'true');
assert.equal(app.text('#ve-table'),'Show as table','the label is fixed');
const at=s.index; key(box,'End'); key(box,'ArrowRight');
assert.equal(s.index,at,'End and ArrowRight in the table do not move the replay');
key(app.$('#ve-stage'),'End'); assert.equal(s.index,s.data.length/5,'End on the stage still does');
// 8. summary and caption
const text=app.$('#ve-summary').textContent;
assert(/segments? \(/.test(text) && /\d,\d{3} |\d electrons?/.test(text),text);
app.click('#ve-q0');
assert(/electron only/.test(app.$('#ve-table-box').querySelector('caption').textContent),'the caption follows the filter');
app.click('#ve-all');
// reduced motion: Space says why Play is off
app.BL.ui.setMotionPaused(true);
said.length=0; key(app.$('#ve-stage'),'Space'); app.$('#ve-stage').dispatchEvent(makeEvent('keydown',{key:' ',code:'Space',bubbles:true}));
app.pump(20,16);
assert(said.some(t=>/reduced motion is on/.test(t)),said.join(' | '));
assert(!said.includes('Paused.'));
app.BL.ui.setMotionPaused(false);
app.click('#ve-return');
// 4. an error while the replay is torn down still unmounts the bench
openReplay('orbits');
const canvas=app.$('#ve-fallback')||app.$('#ve-lines');
canvas.remove=()=>{ throw new Error('teardown fault'); };
const rec=b.historyRecorder; assert(rec);
const warn=console.warn; console.warn=()=>{};
const before=app.errors.length;
try { app.visit('tank'); } catch (e) { /* the page's own leave logs it */ }
console.warn=warn;
assert.equal(b.mounted,false,'the bench is unmounted although the replay failed to release');
assert.equal(b.historyRecorder,null,'the recorder is cleared');
assert(!app.$('#bench-replay'),'the launcher is removed');
app.errors.length=before;
console.log('PASS focus stays, table keys, labels, reduced-motion reason, and teardown that throws still unmounts the bench');
process.exit(0);
