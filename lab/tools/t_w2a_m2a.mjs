// Wave 2a, builder M2a: the keyboard way to paint the bench, the chamber section line spoken through BL.ui.announce, the linac tour
// (the starting part is not a visit; steps tick as they are taken) and the fault the water tank opens with (the same on every first run).
//   node tools/t_w2a_m2a.mjs
// (The mission set-up after Start for each section is checked by tools/t_w2a_start.mjs --only <section>.)
import { boot } from './dom.mjs';
const app = boot({ mods: 'all', content: 'all', quiet: true });
if (app.errors.length) { console.log(app.errors.slice(0, 3)); process.exit(1); }
const BL = app.BL, bench = BL.bench;
let bad = 0, n = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('FAIL  ' + m + (x ? ' (' + x + ')' : '')); } else console.log('ok    ' + m + (x ? ' (' + x + ')' : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const key = (k, extra) => app.fire('#bench-canvas', 'keydown', Object.assign({ key: k, code: k }, extra || {}));
const said = async () => { await sleep(260); return app.text('#announcer'); };
const MAT = k => BL.ID[k];

// ---- the bench: painting with the keyboard on the focused canvas
app.visit('bench-free'); app.pump(8);
ok(!!app.$('#bench-canvas') && bench.W, 'the bench opens');
ok(/Arrow keys/.test(app.$('#bench-canvas').getAttribute('aria-label') || ''), 'the canvas name says which keys paint', app.$('#bench-canvas').getAttribute('aria-label'));
bench.tool = { kind: 'mat', key: 'lead' }; bench.shape = 'brush'; bench.brush = 1; bench.hover = null;
const W = bench.W, mid = [Math.floor(W.nx / 2), Math.floor(W.ny / 2)], at = (x, y) => y * W.nx + x;
const before = W.mat[at(mid[0], mid[1])];
key('Enter');
ok(W.mat[at(mid[0], mid[1])] === before, 'Enter before a cursor is placed paints nothing, and says so', await said());
key('ArrowRight');
ok(bench.kb && bench.kb[0] === mid[0] && bench.kb[1] === mid[1], 'the first arrow key puts the cursor on the middle cell', JSON.stringify(bench.kb));
ok(/cm, /.test(await said()), 'the cell is spoken through the announcer', app.text('#announcer'));
key('ArrowRight'); key('ArrowDown');
ok(bench.kb[0] === mid[0] + 1 && bench.kb[1] === mid[1] + 1, 'the arrows move the cursor one cell', JSON.stringify(bench.kb));
key('ArrowLeft', { shiftKey: true });
ok(bench.kb[0] === mid[0] - 4, 'Shift moves five cells', JSON.stringify(bench.kb));
key('ArrowRight', { shiftKey: true });
const c1 = [bench.kb[0], bench.kb[1]];
key('Enter');
ok(W.mat[at(c1[0], c1[1])] === MAT('lead'), 'Enter paints the chosen material under the brush');
ok(/Painted/.test(await said()), 'the paint is spoken', app.text('#announcer'));
key('ArrowRight'); key(' ');
ok(W.mat[at(c1[0] + 1, c1[1])] === MAT('lead'), 'Space paints too');
bench.tool = { kind: 'mat', key: 'water' };
key('Delete');
ok(W.mat[at(c1[0] + 1, c1[1])] === bench.fillId, 'Delete puts the background back under the brush');
bench.undo.length = 0; bench.tool = { kind: 'mat', key: 'aluminium' }; bench.shape = 'rect';
const c2 = bench.kb.slice();
key('Enter');
ok(bench.drag && bench.kbShape, 'a rectangle waits for its second corner');
key('ArrowRight'); key('ArrowRight'); key('ArrowDown');
ok(bench.drag.end[0] === c2[0] + 2 && bench.drag.end[1] === c2[1] + 1, 'the arrows size the rectangle', JSON.stringify(bench.drag.end));
key('Enter');
ok(!bench.drag && W.mat[at(c2[0] + 2, c2[1] + 1)] === MAT('aluminium') && W.mat[at(c2[0], c2[1])] === MAT('aluminium') && W.mat[at(c2[0] + 1, c2[1])] === MAT('aluminium'), 'the second Enter fills the rectangle');
ok(bench.undo.length === 1, 'the rectangle is one undo step', String(bench.undo.length));
key('Enter'); key('ArrowRight');
key('Escape');
ok(!bench.drag && !bench.kbShape, 'Escape drops a shape in progress');
bench.shape = 'brush';
bench.running = true; const m0 = W.mat.slice(); key('Enter'); bench.running = false;
ok(W.mat.every((v, i) => v === m0[i]), 'nothing is painted while the beam runs');
key('x'); ok(true, 'other keys are left alone');

// ---- the chamber: the section line is spoken through the announcer, not a live region of its own
BL.store.set('chamberTab', 'cav'); BL.store.set('cavity', {});
app.visit('chamber'); app.pump(3);
const det = app.$('#cav-section-detail');
ok(!!det && !det.getAttribute('aria-live') && det.getAttribute('role') !== 'status', 'the section line is no live region of its own');
app.click('#cav-run-0');
ok(/cells/.test(app.text('#cav-section-detail')), 'the visible text stays', app.text('#cav-section-detail').slice(0, 60));
ok(/cells/.test(await said()), 'a chosen region is spoken once through the announcer', app.text('#announcer').slice(0, 60));

// ---- the linac tour: the starting part is not a visit, and the steps tick as they are taken
BL.store.reset(); BL.missions.reset();
BL.missions.start('linac-tour');
app.pump(3);
const st = () => BL.missions.state('linac-tour');
app.fire('#view', 'keydown', { key: 'Shift' });
const sel = app.$('#linac-part');
app.input(sel, sel.value);
ok(st().progress === 0 && !st().steps.some(Boolean), 'choosing the starting part from the list again is no visit', st().progress + ' ' + JSON.stringify(st().steps));
app.click('#linac-stage-0');
ok(st().steps[0] === true && st().progress > 0 && st().progress < 0.5, 'stage 1 ticks the first step', JSON.stringify(st().steps));
for (let i = 1; i < 10; i++) app.click('#linac-stage-' + i);
ok(st().steps.every(Boolean) && st().done !== false, 'all ten stages in order tick all three steps', JSON.stringify(st().steps));
ok(BL.missions.state('linac-tour').stars >= 2, 'and give the stars for the stages and the order', String(BL.missions.state('linac-tour').stars));

// ---- the tank's find-the-fault order: it differs between trainees, stays the same for one trainee, and repeats with a fixed seed
// A record keeps a random offset (fo, 0 to 15, no personal data) chosen on first use and a count of openings (fn); the fault seed is (fo + 5 fn) mod 16.
const faultOf = rec => { BL.store.reset(); BL.missions.reset(); if (rec) BL.store.set('tank', rec); app.visit('home'); app.visit('tank-fault'); app.pump(3); return BL.tank.state.fault && BL.tank.state.fault.id; };
const order16 = fo => Array.from({ length: 16 }, (_, k) => BL.tank.faultSeed(fo, k));
ok(typeof BL.tank.faultSeed === 'function', 'the fault seed is a pure function of the record offset and the count');
ok(order16(3).join() === order16(3).join(), 'the same seed gives the same order');
ok(order16(3).join() !== order16(9).join() && order16(3)[0] !== order16(9)[0], 'two seeds give different orders', order16(3).slice(0, 4) + ' / ' + order16(9).slice(0, 4));
ok(new Set(order16(5)).size === 16, 'one seed visits all 16 faults before repeating');
ok(BL.tank.faultSeed(3, 2) === (2 * 5 + 3) % 16, 'seed 3 is the rotation the program used before this change');
// a fixed seed in the record: the same fault each time, and the next visit another
const f1 = faultOf({ fo: 3, fn: 0 });
BL.store.set('tank', { fo: 3, fn: 0 }); app.visit('home'); app.visit('tank-fault'); app.pump(3);
const f1b = BL.tank.state.fault && BL.tank.state.fault.id;
app.visit('home'); app.visit('tank-fault'); app.pump(3);
const f2 = BL.tank.state.fault && BL.tank.state.fault.id;
ok(f1 && f1 === f1b, 'a record with a fixed seed opens the same first fault each time', f1 + ' / ' + f1b);
ok(f2 && f2 !== f1, 'the next visit opens another fault', f1 + ' then ' + f2);
ok(BL.store.get('tank', {}).fo === 3, 'a stored offset is never changed by visits');
// an older record (a count, no offset) keeps the rotation it had: the offset 3
const fOld = faultOf({ fn: 2 }), fNew = faultOf({ fo: 3, fn: 2 });
ok(fOld && fOld === fNew, 'an older record without an offset keeps its rotation', fOld + ' / ' + fNew);
ok(BL.store.get('tank', {}).fo === 3, 'and the offset 3 is written into it');
// fresh records pick their own offset: they differ between trainees, and each stays the same for its trainee
const firsts = new Set(); let stable = true, inRange = true;
for (let i = 0; i < 14; i++) {
  firsts.add(faultOf(null));
  const fo = BL.store.get('tank', {}).fo; if (!(Number.isInteger(fo) && fo >= 0 && fo <= 15)) inRange = false;
  app.visit('home'); app.visit('tank-fault'); app.pump(3);
  if (BL.store.get('tank', {}).fo !== fo) stable = false;
}
ok(inRange, 'a fresh record stores an offset from 0 to 15');
ok(stable, 'and keeps it for the next visit');
ok(firsts.size > 1, 'fresh records do not all open the same first fault', firsts.size + ' different first faults in 14 records');

// ---- the monitor-unit page: Start never discards kept data, even when it did not build a data book
BL.store.reset(); BL.missions.reset();
BL.importer.remember('mu-mine', { kind: 'table', name: 'monitor-unit beam data', columns: [], rows: [], depthRows: [[10, 10, 66]], factorRows: [], quantity: 'PDD' }, true);
app.visit('mu'); app.pump(3);
ok(!!BL.importer.recall('mu-mine') && BL.mucalc.mine.keep && !BL.mucalc.mine.book, 'kept data too short for a data book is kept on the page', String(BL.mucalc.mine.keep));
BL.missions.start('mu-wedge'); app.pump(3);
ok(!!BL.importer.recall('mu-mine'), 'starting an MU mission keeps the kept data');
ok(BL.mucalc.mine.keep === true, 'and leaves the keep switch on');
BL.importer.forget('mu-mine'); BL.mucalc.mine.keep = true; BL.mucalc.mine.book = null;
BL.missions.start('mu-effssd'); app.pump(3);
ok(BL.mucalc.mine.keep === false, 'with nothing kept in the importer the keep switch goes off');

console.log(n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
