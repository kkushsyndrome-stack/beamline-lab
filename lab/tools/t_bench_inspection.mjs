import assert from 'node:assert/strict';
import { boot } from './dom.mjs';

const app = boot({mods:['mods/bench_inspection.js'],quiet:true});
app.visit('bench-free');
const {bench, B} = app.BL;
// on a page with a frame the frame speaks: the run's words stand in its status line, with no strip, no second progress line and no live region
const one = s => app.document.querySelector(s);
assert(!one('.lab-run-strip'), 'a framed page has no run strip');
assert(one('.wb-statusline .lab-run-meta'), 'the run words stand in the status line of the frame');
assert(!one('.lab-run-status').getAttribute('role'), 'the run words are no live region on a framed page');
assert(!one('.lab-frame-run progress'), 'the only progress line is the one of the frame');
// the inspection opens under the picture, not over it, and closes again
const panel = one('#bench-inspection-panel'), tool = one('#lab-inspect');
assert(panel.hidden && panel.parentNode.classList.contains('wb-panels'), 'the inspection stands with the panels');
app.click('#lab-inspect'); assert(!panel.hidden); assert.equal(tool.getAttribute('aria-expanded'), 'true');
assert(one('#bench-section-row'), 'the slice has a labelled control'); assert.match(panel.textContent, /X interval/);
app.click('#lab-inspect-close'); assert(panel.hidden); assert.equal(tool.getAttribute('aria-expanded'), 'false');
bench.show.live = false;
bench.clearTallies();
B.seed(17);
B.run(bench.W,bench.beams,30);
bench.run(11);
await app.until(()=>!bench.running);
const text = () => app.text('.lab-run-meta');
assert.match(text(), /12 scored \/ 11 requested.*1 extra/);
const completed = text();
B.run(bench.W,bench.beams,50);
bench.emit('update');
assert.equal(text(),completed);
bench.run(1000000);
bench.setSource({...bench.src,E:2,spec:null});
assert(bench.running);
assert.equal(app.BL.sim.cur.n0,0);
assert.match(text(), /requested/);
bench.stop();
assert.equal(app.text('.lab-run-status'),'Run stopped');
// a stop is said once, through the frame's announcer; an edit or a reset that starts the run again says nothing of a stop
{
  const ui = app.BL.ui, said = [], say = ui.announce, stops = () => said.filter(t => /^Run stopped/.test(t)), tick = () => new Promise(r => setTimeout(r, 5));
  await tick(); ui.announce = t => { said.push(String(t)); return say(t); };
  bench.run(1000000); await tick(); bench.stop(); await tick();
  assert.equal(stops().length, 1, 'the stop is said once: ' + said.join(' | ')); assert.match(stops()[0], /^Run stopped: [\d, ]+ of 1.?000.?000 histories\.$/);
  said.length = 0; bench.run(1000000); bench.clearTallies(); await tick(); assert(bench.running); assert.equal(stops().length, 0, 'counts reset during a run: no stop is said');
  bench.stop(); bench.resetScene(); await tick(); assert.equal(stops().length, 0, 'the scene was put back at once: nothing is said'); ui.announce = say;
}
// after a run the words tell why the counts go on, and they rest with the motion
{
  const ui = app.BL.ui, extra = () => app.text('.lab-run-extra'), paused = ui.motionPaused; bench.clearTallies(); bench.show.live = true; bench.run(11); await app.until(() => !bench.running); bench.emit('update');
  assert.match(extra(), /live sampling continues/); ui.motionPaused = () => true; bench.emit('update'); assert(!/continues/.test(extra()), 'paused motion rests the live sampling');
  bench.clearTallies(); bench.emit('update'); assert.match(text(), /Ready for a measurement/); ui.motionPaused = paused; bench.show.live = false;
}
bench.resetScene();
assert(!bench.running);
assert.equal(bench.W.nPrim,0);
assert(!text().includes('requested'));
app.visit('home');
const bare = app.document.createElement('div'); app.document.body.appendChild(bare); bench.mount(bare);
assert(one('.lab-run-strip [role="status"]') && one('.lab-run-strip progress'), 'a page without a frame keeps its strip and its status region');
bench.unmount(); assert(!one('.lab-run-strip'));
// the table is the row of cells the slider names, the panel can save its snapshot, and nothing of the page is watched after it
{
  const Real = window.MutationObserver, live = new Set(); window.MutationObserver = class { observe(el, o) { if (o && (o.attributeFilter || []).includes('data-sheet')) live.add(this); } disconnect() { live.delete(this); } takeRecords() { return []; } };
  app.visit('bench-atten'); const b = app.BL.bench, w = b.W; app.click('#lab-inspect'); assert(live.size >= 1);
  assert([...one('#bench-inspection-panel').querySelectorAll('button')].some(x => /Save snapshot/.test(x.textContent)), 'Save snapshot is in the panel');
  const matsAt = y => { const out = []; for (let x = 0; x < w.nx; x++) { const i = y * w.nx + x, l = [w.mat[i], w.reg[i], w.bz[i]].join(); if (out[out.length - 1] !== l) out.push(l); } return out; };
  let y = 0; for (let j = 1; j < w.ny; j++) if (matsAt(j).join('|') !== matsAt(j - 1).join('|')) { y = j; break; }
  assert(y > 0, 'the scene has a row that differs from the one before');
  for (const row of [y - 1, y]) { app.input('#bench-section-row', String((row + .5) * w.h)); assert.equal(one('.lab-section-table').querySelectorAll('tbody tr').length, matsAt(row).length, 'the table is that of row ' + row); const cells = [...one('.lab-section-table').querySelectorAll('tbody tr')].map(t => t.children[1].textContent); assert.deepEqual(cells, matsAt(row).map(l => B.MATS[+l.split(',')[0]].name)); }
  const mine = live.size; app.visit('home'); assert(live.size < mine || live.size === 0, 'the watcher of the sheet ends with the page'); window.MutationObserver = Real;
}
assert.deepEqual(app.errors,[]);
assert.deepEqual(app.consoleErrors,[]);
console.log('Requested increment, overshoot, frozen completion, source restart, stop and geometry reset passed.');
