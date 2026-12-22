// The real Run path: the bench's own Run button starts a measurement, the tick feeds the recorder, the History replay
// button opens the viewer, and the viewer draws the magnetic-field glyphs through BL.visualField.draw.
import assert from 'node:assert/strict';
import {boot} from './dom.mjs';
const app=boot({mods:['mods/visual.js','mods/visual_plane.js','mods/visual_transport.js','mods/visual_field.js'],quiet:true,strict:true});
const {bench:b,B}=app.BL;
for (const scene of ['shower','orbits','ere']) {
  app.visit('bench-'+scene);
  if (scene==='ere') b.load(app.BL.resolveScene(app.BL.sceneById(scene),'b15'));
  b.show.live=false; b.show.tracks=true;
  b.clearTallies(); B.seed(9);
  assert(app.$('#bench-replay'),'launcher beside Run');
  assert.equal(app.$('#bench-replay').previousElementSibling,app.$('#bench-run'),'launcher follows the Run button');
  assert.equal(app.BL.ui.benchReplay,undefined,'launcher is not registered on BL.ui');
  assert.equal(typeof app.BL.visual.benchReplay,'function');
  app.click('#bench-replay'); // nothing recorded yet: a hint, not a viewer
  assert(!app.$('#ve-replay[open]') && !app.BL.visual.active);
  const rec=b.historyRecorder; assert(rec);
  app.click('#bench-run');
  assert(b.running,'Run button starts the measurement');
  app.pump(8,16);
  app.click('#bench-run');
  assert(!b.running,'second press stops it');
  assert(rec.histories.length>0,'tick-driven run recorded histories');
  const spy=[], real=app.BL.visualField;
  app.BL.visualField={...real,draw:(...a)=>{spy.push(a);return real.draw(...a);}};
  const before={n:b.W.nPrim,edep:b.W.edep.slice()};
  app.click('#bench-replay');
  const s=app.BL.visual.active;
  assert(s,'viewer opened through the button');
  assert.equal(app.$('#ve-count').tagName,'SPAN');
  assert(app.$('#ve-summary').textContent.length>20 && /History \d+ has/.test(app.$('#ve-summary').textContent));
  assert.equal(app.$('#ve-stage').getAttribute('aria-describedby'),'ve-summary');
  assert(spy.length>0,'replay called BL.visualField.draw');
  app.click('#ve-table'); assert(!app.$('#ve-table-box').hidden);
  const rows=app.$('#ve-table-box').querySelectorAll('tbody tr').length;
  assert(rows>0 && rows<=1000);
  app.click('#ve-return');
  assert.equal(app.BL.visual.active,null);
  assert.equal(b.replayOpen,false);
  assert.equal(b.W.nPrim,before.n); assert.deepEqual(b.W.edep,before.edep);
  app.BL.visualField=real;
  console.log('PASS',scene,'Run button, recorder, launcher, viewer, field draw spy ('+spy.length+' calls), table');
}
app.visit('bench-pdd'); assert(!app.$('#bench-replay'));
assert.deepEqual(app.errors,[]); assert.deepEqual(app.consoleErrors,[]);
process.exit(0);
