// Wave 2a, builder M2b: the keyboard ways and the mission records of mlc.js, qa.js, uncert.js and mrl.js.   node tools/t_w2a_m2b.mjs
//   1. painting the drawn MLC pattern from the keyboard (arrow keys move a cell cursor on the focused target image, Space paints it,
//      Shift paints while moving), with the values read back from the page's state and the spoken text recorded;
//   2. marking the Winston-Lutz ball centre from the keyboard (arrow keys move a cursor, Space marks), and a mission completed that way;
//   3. each mission of the four pages: nothing credited at the start, progress 0 at the start, steps ticked only by what the trainee does,
//      the goal still reachable, and (mrl-edge) the tests bracketed before a restart forgotten.
import { boot } from './dom.mjs';
const app = boot({ mods: 'all', quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => (e.error && e.error.stack) || e.error)); process.exit(1); }
const BL = app.BL;
let bad = 0;
const ok = (c, msg, extra) => { if (!c) bad++; console.log((c ? 'ok    ' : 'FAIL  ') + msg + (extra !== undefined ? '   ' + extra : '')); };
const spoken = [];
const realAnnounce = BL.ui.announce;
BL.ui.announce = function (t, o) { spoken.push(String(t)); return realAnnounce.apply(this, arguments); };
const key = (sel, k, extra) => app.fire(sel, 'keydown', Object.assign({ key: k, code: k }, extra || {}));
const fresh = () => { BL.missions.stop(); BL.store.reset(); BL.missions.reset(); app.visit('home'); spoken.length = 0; };
const state = id => BL.missions.state(id);
const ticked = id => state(id).steps.map((v, i) => (v ? i : -1)).filter(i => i >= 0);
const arm = () => app.fire('#view', 'keydown', { key: 'Shift', code: 'ShiftLeft', shiftKey: true });

// ---- 1. the drawn MLC pattern, from the keyboard ----
{
  fresh();
  app.visit('mlc-sliding'); app.click('#mlc-pattern-custom'); app.pump(3);
  let can = app.document.getElementById('mlc-img-target');
  ok(can && can.getAttribute('tabindex') === '0', 'mlc: the drawn target image can take focus (tabindex 0)');
  ok(can && /arrow/i.test(can.getAttribute('aria-label') || '') && (can.getAttribute('aria-describedby') || '').split(' ')[0] === 'mlc-paint-help' && !!app.document.getElementById('mlc-paint-help'), 'mlc: the image says how to use the keys (name and a visible help line)');
  const NC = 20, cust = () => BL.mlc.ui.state.seq.custom;
  app.click('#mlc-brush-0'); app.pump(3);
  can = app.document.getElementById('mlc-img-target');
  app.fire(can, 'focus');
  const before0 = cust()[0];
  key(can, ' ');
  ok(cust()[0] === 0, 'mlc: Space paints the first cell (row 1, beamlet 1) with the brush (Off = 0)', 'was ' + before0 + ', now ' + cust()[0]);
  ok(spoken.some(t => /^Row 1 of 10, beamlet 1 of 20 set to off/.test(t)), 'mlc: the painted cell is spoken', spoken[spoken.length - 1]);
  app.click('#mlc-brush [data-v="0.7"]'); app.pump(3);
  can = app.document.getElementById('mlc-img-target'); app.fire(can, 'focus');
  for (let i = 0; i < 3; i++) key(can, 'ArrowRight');
  for (let i = 0; i < 2; i++) key(can, 'ArrowDown');
  ok(spoken.some(t => /^Row 3 of 10, beamlet 4 of 20, level/.test(t)), 'mlc: the arrow keys move the cell cursor and say where it is', spoken[spoken.length - 1]);
  const i34 = 2 * NC + 3, pre = cust()[i34];
  key(can, 'Enter');
  ok(cust()[i34] === 0.7 && pre !== 0.7, 'mlc: Enter paints the cell the cursor is on (row 3, beamlet 4) with Medium', 'was ' + pre + ', now ' + cust()[i34]);
  key(can, 'ArrowRight', { shiftKey: true });
  ok(cust()[i34 + 1] === 0.7, 'mlc: Shift with an arrow paints the next cell as it moves');
  const snap = cust().slice();
  for (let i = 0; i < 30; i++) key(can, 'ArrowLeft');
  key(can, 'ArrowLeft');
  ok(spoken[spoken.length - 1].indexOf('beamlet 1 of 20') >= 0 && cust().every((v, i) => v === snap[i]), 'mlc: the cursor stops at the edge and moving paints nothing');
  key(can, 'x');
  ok(cust().every((v, i) => v === snap[i]), 'mlc: another key does nothing');
}

// ---- 2. the Winston-Lutz ball centre, from the keyboard ----
{
  fresh();
  BL.missions.start('qa-wl-mark'); app.pump(2);
  ok(BL.qa.iso && BL.qa.iso.kind === 'wl', 'qa: the mission opens the Winston-Lutz page');
  arm();
  const mark0 = () => { const s = BL.qa.iso.shots[BL.qa.iso.sel]; return s && s.mark; };
  ok(ticked('qa-wl-mark').length === 0 && state('qa-wl-mark').progress === 0, 'qa-wl-mark: no step and no progress at the start');
  app.click('#qa-wl-shoot'); app.pump(3);
  ok(ticked('qa-wl-mark').join() === '0', 'qa-wl-mark: acquiring an image ticks step 1 only', 'ticked ' + ticked('qa-wl-mark').map(i => i + 1));
  let can = app.document.getElementById('qa-wl-canvas');
  ok(can.getAttribute('tabindex') === '0' && /arrow/i.test(can.getAttribute('aria-label') || ''), 'qa: the Winston-Lutz image can take focus and names its keys');
  app.fire(can, 'focus');
  ok(BL.qa.wlKey && BL.qa.wlKey.on && spoken.some(t => /^Cursor at/.test(t)), 'qa: focusing the image shows and says the cursor');
  key(can, 'ArrowRight'); key(can, 'ArrowRight'); key(can, 'ArrowUp');
  ok(Math.abs(BL.qa.wlKey.u - 0.5) < 1e-9 && Math.abs(BL.qa.wlKey.v - 0.25) < 1e-9, 'qa: each arrow moves the cursor by one pixel (0.25 mm)', BL.qa.wlKey.u + ', ' + BL.qa.wlKey.v);
  key(can, 'ArrowLeft', { shiftKey: true });
  ok(Math.abs(BL.qa.wlKey.u - (-0.5)) < 1e-9, 'qa: Shift with an arrow moves it by 1 mm', String(BL.qa.wlKey.u));
  ok(!mark0(), 'qa: moving the cursor marks nothing');
  // go to the tool's ball centre with the keys alone
  const s = BL.qa.iso.shots[BL.qa.iso.sel], px = s.img.px, kb = BL.qa.wlKey;
  const go = (axis, target) => { let guard = 0; while (Math.abs(kb[axis] - target) > px / 2 + 1e-9 && guard++ < 400) key(can, axis === 'u' ? (kb.u < target ? 'ArrowRight' : 'ArrowLeft') : (kb.v < target ? 'ArrowUp' : 'ArrowDown')); };
  go('u', s.res.ball.u); go('v', s.res.ball.v);
  ok(!mark0(), 'qa: still nothing marked before Space');
  key(can, ' ');
  const m = mark0();
  ok(!!m && Math.hypot(m[0] - s.res.ball.u, m[1] - s.res.ball.v) <= 0.2, 'qa: Space marks the ball centre where the cursor is (within 0.2 mm of the fitted centre)', m ? 'miss ' + Math.hypot(m[0] - s.res.ball.u, m[1] - s.res.ball.v).toFixed(2) + ' mm' : 'no mark');
  ok(spoken.some(t => /^Marked at .* mm from the tool/.test(t)), 'qa: the mark and its distance are spoken');
  ok(state('qa-wl-mark').done && ticked('qa-wl-mark').join() === '0,1,2', 'qa-wl-mark: completed from the keyboard alone, with all three steps ticked', 'stars ' + state('qa-wl-mark').stars + ', steps ' + ticked('qa-wl-mark').map(i => i + 1));
}

// ---- 3. the missions: the start credits nothing, progress runs from 0, steps are ticked by the trainee ----
{
  // mlc-dlg-round
  fresh(); BL.missions.start('mlc-dlg-round'); app.pump(2); arm();
  let s = state('mlc-dlg-round');
  ok(!s.done && s.progress === 0 && !ticked('mlc-dlg-round').length, 'mlc-dlg-round: nothing and progress 0 at the start');
  app.input('#mlc-endr', '12');
  s = state('mlc-dlg-round');
  ok(s.progress > 0.2 && s.progress < 0.8 && ticked('mlc-dlg-round').join() === '1' && !s.done, 'mlc-dlg-round: a radius of 12 cm gives part progress and ticks step 2 only', 'progress ' + s.progress.toFixed(2) + ', ' + s.note);
  app.input('#mlc-endr', '20');
  s = state('mlc-dlg-round');
  ok(s.done && s.stars >= 1 && ticked('mlc-dlg-round').join() === '1,2', 'mlc-dlg-round: 20 cm completes it; steps 2 and 3 ticked, step 1 (the prediction) was not taken', 'stars ' + s.stars);
  // mlc-gap-error
  fresh(); BL.missions.start('mlc-gap-error'); app.pump(2); arm();
  ok(!ticked('mlc-gap-error').length, 'mlc-gap-error: no step at the start');
  app.input('#mlc-gapd', '0.04');
  s = state('mlc-gap-error');
  ok(s.done && ticked('mlc-gap-error').join() === '1,2', 'mlc-gap-error: a gap error of 0.04 cm completes it, ticking "move the gap error" and "reads about 3 %"', ticked('mlc-gap-error').map(i => i + 1).join());
  // mlc-arc-limit
  fresh(); BL.missions.start('mlc-arc-limit'); app.pump(2); arm();
  ok(!ticked('mlc-arc-limit').length, 'mlc-arc-limit: no step at the start');
  app.input('#mlc-vdr', '100');
  s = state('mlc-arc-limit');
  ok(s.done && ticked('mlc-arc-limit').join() === '0,1', 'mlc-arc-limit: a dose rate of 100 completes it with both steps ticked');
  // mlc-catch-stuck
  fresh(); BL.missions.start('mlc-catch-stuck'); app.pump(2); arm();
  ok(!ticked('mlc-catch-stuck').length, 'mlc-catch-stuck: no step at the start (the injected error is a bank offset)');
  app.click('#mlc-err-stuck'); app.click('#mlc-crit-1-1');
  s = state('mlc-catch-stuck');
  ok(s.done && ticked('mlc-catch-stuck').join() === '1,2', 'mlc-catch-stuck: a stuck leaf at 1 % / 1 mm completes it', ticked('mlc-catch-stuck').map(i => i + 1).join());

  // uncert-budget-halve
  fresh(); BL.missions.start('uncert-budget-halve'); app.pump(2); arm();
  s = state('uncert-budget-halve');
  ok(!s.done && s.progress === 0 && !ticked('uncert-budget-halve').length, 'uncert-budget-halve: nothing and progress 0 at the start');
  app.input('#un-bud-a-0', String(+app.document.getElementById('un-bud-a-0').value * 0.8));
  s = state('uncert-budget-halve');
  ok(ticked('uncert-budget-halve').join() === '1' && !s.done, 'uncert-budget-halve: changing an input ticks step 2 only', 'progress ' + s.progress.toFixed(2));
  for (let i = 0; i < 12; i++) { if (!BL.$('un-bud-a-' + i)) break; app.input('#un-bud-a-' + i, '0.0001'); }
  s = state('uncert-budget-halve');
  ok(s.done && ticked('uncert-budget-halve').join() === '1,2', 'uncert-budget-halve: small inputs complete it, ticking steps 2 and 3', ticked('uncert-budget-halve').map(i => i + 1).join());
  // uncert-detect-time
  fresh(); BL.missions.start('uncert-detect-time'); app.pump(2); arm();
  ok(!state('uncert-detect-time').done && state('uncert-detect-time').progress === 0 && !ticked('uncert-detect-time').length, 'uncert-detect-time: nothing and progress 0 at the start');
  app.input('#un-ct-r', '0.8');
  s = state('uncert-detect-time');
  ok(s.progress > 0 && s.progress < 1 && ticked('uncert-detect-time').join() === '0' && !s.done, 'uncert-detect-time: a ratio of 0.8 gives part progress and ticks step 1', 'progress ' + s.progress.toFixed(2) + ', ' + s.note);
  app.input('#un-ct-r', '0.1');
  s = state('uncert-detect-time');
  ok(s.done && ticked('uncert-detect-time').join() === '0,1', 'uncert-detect-time: a ratio of 0.1 completes it');
  // uncert-roc-flags
  fresh(); BL.missions.start('uncert-roc-flags'); app.pump(2); arm();
  s = state('uncert-roc-flags');
  ok(!s.done && s.progress === 0 && !ticked('uncert-roc-flags').length, 'uncert-roc-flags: nothing and progress 0 at the start (the shortfall is the starting one)');
  app.input('#un-rc-thr', '94.9');
  s = state('uncert-roc-flags');
  ok(s.progress > 0 && ticked('uncert-roc-flags').join() === '1', 'uncert-roc-flags: moving the action level ticks step 2 and shows part progress', 'progress ' + s.progress.toFixed(2) + ', ' + s.note);
  app.input('#un-rc-thr', '94.2');
  s = state('uncert-roc-flags');
  ok(s.done && ticked('uncert-roc-flags').join() === '1,2', 'uncert-roc-flags: 94.2 % completes it');

  // qa-gamma and qa-wl-fix
  fresh(); BL.missions.start('qa-gamma'); app.pump(2); arm();
  ok(!state('qa-gamma').done && !ticked('qa-gamma').length && state('qa-gamma').progress === 0, 'qa-gamma: nothing at the start');
  app.click('#qa-g-err [data-v=output]');
  ok(ticked('qa-gamma').join() === '0', 'qa-gamma: choosing the output error ticks step 1 only');
  app.input('#qa-g-dd', '1'); app.input('#qa-g-dta', '1');
  s = state('qa-gamma');
  ok(s.done && ticked('qa-gamma').join() === '0,1,2', 'qa-gamma: criteria of 1 % / 1 mm complete it with all three steps ticked', ticked('qa-gamma').map(i => i + 1).join());
  fresh(); BL.missions.start('qa-wl-fix'); app.pump(2); arm();
  ok(!ticked('qa-wl-fix').length, 'qa-wl-fix: no step at the start');
  app.click('#qa-wl-set');
  ok(ticked('qa-wl-fix').join() === '0', 'qa-wl-fix: acquiring the standard set ticks step 1 only');
  app.input('#qa-wl-f-bx', String(BL.qa.iso.cfg.ball[0]));      // the same value again is not an edit
  ok(ticked('qa-wl-fix').join() === '0', 'qa-wl-fix: entering a fault at its present value ticks nothing');

  // mrl-edge: the tests bracketed before a restart are forgotten
  const openQa = () => { app.visit('mrl'); app.input('#mrl-tab', 'qa'); app.pump(2); arm(); };
  fresh(); BL.missions.start('mrl-edge', { go: false }); openQa();
  ok(!ticked('mrl-edge').length, 'mrl-edge: no step at the start');
  const bracket = (test, tol) => { app.input('#mrl-qa-test', test); app.input('#mrl-qa-val', String(0.9 * tol)); app.input('#mrl-qa-val', String(1.1 * tol)); };
  bracket('out-day', 3); bracket('out-wk', 2);
  s = state('mrl-edge');
  ok(!s.done && ticked('mrl-edge').join() === '0,1' && /^2 of 3/.test(s.note), 'mrl-edge: two tests bracketed give "2 of 3" and tick steps 1 and 2 only', 'progress ' + s.progress.toFixed(2) + ', ' + s.note);
  BL.missions.start('mrl-edge', { go: false }); openQa();
  ok(!ticked('mrl-edge').length, 'mrl-edge: a restart ticks nothing');
  bracket('out-yr', 1);
  s = state('mrl-edge');
  ok(!s.done && /^1 of 3/.test(s.note), 'mrl-edge: after a restart the earlier two tests do not count (1 of 3)', s.note);
  bracket('prof-m', 2); bracket('tpr', 1);
  ok(state('mrl-edge').done && ticked('mrl-edge').join() === '0,1,2', 'mrl-edge: three tests bracketed after the restart complete it, ticking all three steps');
  // the deviation at the page's own starting value of 1 is not an answer
  BL.missions.start('mrl-edge', { go: false }); openQa();
  app.input('#mrl-qa-test', 'out-yr');
  ok(!ticked('mrl-edge').some(i => i > 0), 'mrl-edge: choosing a test with the starting deviation of 1 brackets nothing', ticked('mrl-edge').map(i => i + 1).join());
}

BL.ui.announce = realAnnounce;
console.log(bad ? bad + ' check(s) FAILED' : 'all checks passed');
process.exit(bad ? 1 : 0);
