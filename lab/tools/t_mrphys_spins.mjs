// Tests of the MR physics lab, part 2 "Spins and signal" (src/mods/mrphys_spins.js), driven through the page's own controls.
//   node tools/t_mrphys_spins.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/mrphys.js', 'mods/mrphys_bloch.js', 'mods/mrphys_spins.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, mr = BL.mr, SP = mr.spins, $ = s => app.$(s);
let pass = 0, fail = 0;
const check = (ok, what, detail) => { if (ok) pass++; else fail++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (detail !== undefined && detail !== '' ? '  [' + detail + ']' : '')); };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const tile = name => parseFloat($('#mrphys-spins-tile-' + name + '-value').textContent);
const pg = () => SP.page();
const ready = () => app.until(() => pg() && pg().ready, 20000);
const open = async preset => { app.visit('mrphys-' + preset); return ready(); };
const set = async (id, v) => { app.input('#mrphys-spins-' + id, String(v)); return ready(); };
const scrub = t => app.input('#mrphys-spins-scrub', String(t));
const playToEnd = async () => { app.click('#mrphys-spins-speed-4'); app.click('#mrphys-spins-play'); const ok = await app.until(() => pg() && !pg().playing, 30000); return ok; };
const e0 = app.errors.length, c0 = app.consoleErrors.length;

// ---------------------------------------------------------------- registration
const part = BL.mrphys.part('spins');
check(BL.mrphys.problems().length === 0, 'BL.mrphys.problems() is empty with part 2 registered', BL.mrphys.problems().join(' | '));
check(!!part && part.order === 2 && part.presets.map(p => p.id).join() === 'spins-fid,spins-inversion,spins-echo,spins-gre,spins-steady', 'part 2 registers its five set-ups in order');
const ms = BL.mrphys.missionsOf('spins');
check(ms.map(m => m.level).join() === '1,2,3' && ms.every(m => m.title.length <= 48 && m.stars.length === 3), 'three missions over levels 1, 2 and 3, each with three stars', ms.map(m => m.id).join(', '));

// ---------------------------------------------------------------- pure functions
check(Math.abs(SP.t2FromEchoes(40, Math.exp(-40 / 90), 120, Math.exp(-120 / 90)) - 90) < 1e-9, 't2FromEchoes recovers T2 from two exact echoes');
check(Math.abs(SP.zeroCrossing([0, 1, 2], [-1, -0.5, 0.5], 0, 2) - 1.5) < 1e-12 && SP.zeroCrossing([0, 1], [0.2, 0.4], 0, 1) === null, 'zeroCrossing interpolates, and reports none when there is none');
{
  const run = SP.simulate(Object.assign(SP.defaults('echo'), { TE: 50 }), 16), C = SP.clock(run);
  let worst = 0; for (const t of [0, 3.3, 25, 25.0001, 49.9, 50, run.duration]) worst = Math.max(worst, Math.abs(C.tOf(C.pOf(t)) - t));
  check(worst < 1e-6 && C.total > 0, 'the playback clock maps simulated time and playback time both ways', 'worst ' + worst.toExponential(2) + ' ms over ' + C.total.toFixed(2) + ' s of playback');
  // the echo forms because the simulated isochromats come back into phase
  const coh = s => { let x = 0, y = 0; for (let k = 0; k < run.m; k++) { const o = (s * run.m + k) * 3, r = Math.hypot(run.sub[o], run.sub[o + 1]) || 1; x += run.sub[o] / r; y += run.sub[o + 1] / r; } return Math.hypot(x, y) / run.m; };
  const sEcho = run.marks.find(m => m.label === 'echo').i, sMid = SP.sampleAt(run.t, 24.9);
  check(coh(sEcho) > 0.999 && coh(sMid) < 0.6, 'the drawn isochromats are spread before the 180 degree pulse and back in line at TE', 'phase coherence ' + coh(sMid).toFixed(3) + ' then ' + coh(sEcho).toFixed(4));
}

// ---------------------------------------------------------------- free induction decay
check(await open('spins-fid'), 'spins-fid opens and its simulation finishes');
check(!!$('#mrphys-spins-2d') && !!$('#mrphys-spins-glnote') && /WebGL 2/.test($('#mrphys-spins-glnote').textContent) && !pg().gl, 'without WebGL 2 the 2D view and its one-line note are shown');
check(!!$('#mrphys-spins-seq-canvas') && !!$('#mrphys-spins-chart') && !!$('#mrphys-spins-scrub') && !!$('#mrphys-spins-play') && !!$('#mrphys-spins-step') && !!$('#mrphys-spins-back') && !!$('#mrphys-spins-speed'), 'timeline (sequence diagram, chart, scrub) and play, step and speed controls are on the page');
await set('b1', 10); await set('tau', 0.4);
const fl = mr.flipFromB1(10, 0.4);
check(Math.abs(tile('flip') - fl) < 0.06, 'the flip-angle tile is gamma B1 tau', tile('flip') + ' vs ' + fl.toFixed(3) + ' deg');
app.input('#mrphys-spins-predict-input', '0.6'); app.click('#mrphys-spins-predict-lock');
let n = 0; while (!pg().passed.pulse && n++ < 80) app.click('#mrphys-spins-step');
check(pg().passed.pulse && n < 40, 'the step button moves through the pulse', n + ' steps');
const after = tile('after'), sinF = Math.abs(Math.sin(fl * Math.PI / 180));
check(rel(after, sinF) < 0.02, '|Mxy| just after the pulse agrees with |sin(flip)|', after + ' vs ' + sinF.toFixed(4));
check(/measured/i.test($('#mrphys-spins-predict-result').textContent) && /0\.587/.test($('#mrphys-spins-predict-result').textContent), 'the prediction of the 90 degree pulse length is revealed with the closed form 90 / (gamma B1)', $('#mrphys-spins-predict-result').textContent.slice(0, 90));
n = 0; let midMz = null; while (pg().t < pg().duration * 0.5 && n++ < 200) app.click('#mrphys-spins-step');
{
  const p = pg(), t = p.t, mz = tile('mz'), cfg = p.cfg, want = 1 - (1 - Math.cos(fl * Math.PI / 180)) * Math.exp(-(t - cfg.tau) / cfg.t1);
  midMz = mz;
  check(Math.abs(mz - want) < 0.006, 'part-way through the decay, the Mz tile follows 1 - (1 - cos flip) exp(-t/T1)', 't ' + t.toFixed(1) + ' ms: ' + mz + ' vs ' + want.toFixed(4));
  const mxy = tile('mxy'), w2 = sinF * Math.exp(-(t - cfg.tau) / cfg.t2s);
  check(Math.abs(mxy - w2) < 0.01, 'and the |Mxy| tile follows the T2* envelope', mxy + ' vs ' + w2.toFixed(4));
}
app.click('#mrphys-spins-back');
check(pg().t < pg().duration * 0.5 && tile('mz') <= midMz + 1e-9, 'the step-back button moves the cursor back');
scrub(pg().duration);
check(Math.abs(pg().t - pg().duration) < 1e-9, 'the scrub control moves the shared cursor to any time', pg().t.toFixed(2) + ' ms');
app.click('#mrphys-spins-frame-lab');
check(/laboratory frame/.test($('#mrphys-spins-2d-state').textContent) && /Laboratory frame/.test($('#mrphys-spins-foot').textContent), 'the laboratory frame can be chosen (precession slowed)');
app.click('#mrphys-spins-frame-rot');
app.click('#mrphys-spins-show-32'); await ready();
check(pg().run.m === 32 && pg().run.sub.length === pg().run.S * 32 * 3, 'the number of isochromats drawn can be changed; each drawn one has a full simulated time course', pg().run.S + ' samples');
// reduced motion: Play steps to the next moment of interest instead of animating
app.document.documentElement.setAttribute('data-motion', 'reduce');
app.click('#mrphys-spins-rewind');
const keys = pg().run.timeline.map(e => e.t1);
app.click('#mrphys-spins-play'); app.pump(3);
check(!pg().playing && keys.some(k => Math.abs(k - pg().t) < 1e-9) && pg().t > 0, 'with reduced motion, Play jumps to the next moment of interest and nothing animates', 't ' + pg().t.toFixed(3) + ' ms');
app.document.documentElement.removeAttribute('data-motion');
// the mission: find the 90 degree pulse
BL.missions.start('mrphys-spins-ninety'); await ready();
const tau90 = 90 / (0.36 * mr.GAMMA_BAR * 10);
await set('b1', 10); await set('tau', tau90.toFixed(3));
check(await playToEnd(), 'Play runs the simulation through to the end');
let st = BL.missions.state('mrphys-spins-ninety');
check(st.done && st.stars === 3, 'mission "Find the 90 degree pulse" is completed through the page, with three stars', 'flip ' + tile('flip') + ' deg, stars ' + st.stars);
BL.missions.stop();

// ---------------------------------------------------------------- recovery after inversion
check(await open('spins-inversion'), 'spins-inversion opens');
app.input('#mrphys-spins-predict-input', '600'); app.click('#mrphys-spins-predict-lock');
check(await playToEnd(), 'Play runs the inversion recovery to the end');
{
  const cfg = pg().cfg, z = tile('zero'), want = cfg.t1 * Math.LN2;
  check(rel(z, want) < 0.002 && Math.abs(want - mr.tiNull(cfg.t1, Infinity)) < 1e-9, 'the simulated zero crossing of Mz agrees with T1 ln 2', z + ' vs ' + want.toFixed(2) + ' ms');
  const rd = tile('read'), wr = Math.abs(1 - 2 * Math.exp(-cfg.TI / cfg.t1));
  check(Math.abs(rd - wr) < 2e-4, 'the signal after the readout at TI agrees with |1 - 2 exp(-TI/T1)|', rd + ' vs ' + wr.toFixed(4));
  check(/You said/.test($('#mrphys-spins-predict-result').textContent), 'the zero-crossing prediction is scored when the cursor reaches it');
}
BL.missions.start('mrphys-spins-null'); await ready();
const nst = () => BL.missions.state('mrphys-spins-null');
check(nst().steps.every(v => v === false) && nst().progress === 0, 'null mission: the page opens at white matter and TI 1.6 times its null, with no step ticked and no progress', nst().steps.join());
{ const ti0 = pg().cfg.TI; await set('ti', String(ti0)); await set('t1', String(pg().cfg.t1)); app.input('#mrphys-spins-tissue', 'wm'); await ready(); }
check(nst().steps.every(v => v === false), 'null mission: putting the present TI, T1 and tissue back ticks nothing (the page keeps no step it was opened at)', nst().steps.join());
app.input('#mrphys-spins-tissue', 'fat'); await ready();
check(nst().steps.join() === 'true,false,false', 'null mission: choosing another tissue ticks the first step only', nst().steps.join());
const tiFat = mr.tiNull(mr.tissue('fat', 1.5).t1, Infinity);
await set('ti', tiFat.toFixed(1));
scrub(pg().cfg.TI);
st = BL.missions.state('mrphys-spins-null');
check(st.steps.join() === 'true,true,true', 'null mission: playing to the readout ticks the second step, and a signal under 5 % of M0 the third', st.steps.join());
check(st.done && st.stars >= 2 && tile('read') < 0.02, 'mission "Null a tissue" is completed by choosing fat and TI at its null', 'TI ' + pg().cfg.TI + ' ms, signal ' + tile('read') + ', stars ' + st.stars);
BL.missions.stop();

// ---------------------------------------------------------------- spin echo
check(await open('spins-echo'), 'spins-echo opens');
{
  const cfg = pg().cfg;
  scrub(cfg.TE / 2 - 0.01);
  const half = tile('mxy');
  check(rel(half, Math.exp(-(cfg.TE / 2) / cfg.t2s)) < 0.05, 'just before the 180 degree pulse |Mxy| has fallen with T2* (within 5 % at two T2*, 2000 frequencies)', half + ' vs ' + Math.exp(-(cfg.TE / 2) / cfg.t2s).toFixed(4));
  scrub(cfg.TE);
  const echo = tile('echo'), want = Math.exp(-cfg.TE / cfg.t2);
  check(Math.abs(echo - want) < 2e-4, 'the echo amplitude agrees with exp(-TE/T2)', echo + ' vs ' + want.toFixed(4));
  check($('#mrphys-spins-tile-echo-sub').textContent.indexOf('exp(−TE/T2) = ' + want.toFixed(4)) >= 0 && pg().echoLog.length === 1, 'the closed form is shown beside it and the echo is logged', $('#mrphys-spins-tile-echo-sub').textContent);
}
// playback: a whole run takes about 20 s at 1x, and follows the wall clock when frames are slow
{
  const C = SP.clock(pg().run);
  check(Math.abs(C.total - 20) < 0.5, 'at the default speed (1x) a whole spin-echo run plays in about 20 s', C.total.toFixed(2) + ' s for ' + pg().run.duration.toFixed(0) + ' ms simulated');
  app.click('#mrphys-spins-rewind'); app.click('#mrphys-spins-speed-1'); app.click('#mrphys-spins-play'); app.pump(1, 16);
  const p0 = pg().p; app.pump(1, 400); const p1 = pg().p;
  check(p1 - p0 > 0.38 && p1 - p0 < 0.5, 'a slow frame (0.4 s) moves playback on by 0.4 s, so slow drawing does not stretch the run', 'moved ' + (p1 - p0).toFixed(3) + ' s');
  app.click('#mrphys-spins-play');
  check(!pg().playing, 'Play again pauses');
}
await set('te', 30);
app.input('#mrphys-spins-predict-input', String(Math.exp(-30 / pg().cfg.t2).toFixed(3))); app.click('#mrphys-spins-predict-lock');
scrub(30);
check(/Well judged/.test($('#mrphys-spins-predict-result').textContent), 'the echo-amplitude prediction is revealed and scored at the echo');
// the mystery sample
BL.missions.start('mrphys-spins-mystery'); await ready();
check(pg().cfg.tissue === 'mystery' && $('#mrphys-spins-t2-field').hidden && !$('#mrphys-spins-hidden').hidden, 'starting the mystery mission loads the hidden sample and hides its T1, T2 and T2*');
await set('te', 40); scrub(40);
check(/hidden/.test($('#mrphys-spins-tile-echo-sub').textContent), 'the closed form is hidden for the mystery sample');
await set('te', 140); scrub(140);
const log = pg().echoLog;
check(log.length === 2, 'two echoes at two echo times are logged in the table', log.map(e => e.te + ': ' + e.amp.toFixed(4)).join(', '));
const est = SP.t2FromEchoes(log[0].te, log[0].amp, log[1].te, log[1].amp);
app.input('#mrphys-spins-myt2', est.toFixed(0)); app.click('#mrphys-spins-check');
st = BL.missions.state('mrphys-spins-mystery');
check(st.done && st.stars === 3 && rel(est, pg().cfg.t2) < 0.01, 'mission "Measure the T2 of a mystery sample" is completed from the logged echoes', 'measured ' + est.toFixed(1) + ' ms, true ' + pg().cfg.t2 + ' ms, stars ' + st.stars);
BL.missions.stop();

// ---------------------------------------------------------------- gradient echo
check(await open('spins-gre'), 'spins-gre opens (8000 isochromats: 1000 frequencies at eight positions)');
{
  const cfg = pg().cfg;
  scrub(cfg.TE / 2);
  check(tile('mxy') < 0.1, 'the dephasing lobe of the read gradient has dephased the voxel by TE/2', '|Mxy| ' + tile('mxy'));
  scrub(cfg.TE);
  const echo = tile('echo'), want = Math.abs(Math.sin(cfg.flip * Math.PI / 180)) * Math.exp(-cfg.TE / cfg.t2s);
  check(rel(echo, want) < 0.03, 'the gradient-echo amplitude agrees with |sin a| exp(-TE/T2*) within 3 %', echo + ' vs ' + want.toFixed(4));
}
{
  // The worst chunk of a single run also measures whatever else the machine is doing, so the run is repeated up to
  // three times and the best run is judged against the same 4 ms limit. A real slowdown fails every run.
  const runs = [];
  for (let a = 0; a < 3; a++) {
    const plan = SP.plan(SP.defaults('gre')), ens = mr.ensemble(plan.ens), R = mr.runner(ens, plan.events, { dt: plan.dt }); let worst = 0;
    for (let k = 0; k < 30 && !R.done; k++) { const t0 = performance.now(); for (let j = 0; j < 10 && !R.done; j++) R.next(); worst = Math.max(worst, performance.now() - t0); }
    runs.push(worst); if (worst < 4) break;
  }
  check(Math.min(...runs) < 4, 'one chunk of the gradient-echo simulation (ten steps of 8000 isochromats) takes under 4 ms, so each 8 ms slice stays under 12 ms (best of up to three runs)', runs.map(w => w.toFixed(2)).join(', ') + ' ms');
}
await set('flip', 30); scrub(pg().cfg.TE);
check(rel(tile('echo'), 0.5 * Math.exp(-pg().cfg.TE / pg().cfg.t2s)) < 0.03, 'and at a 30 degree flip', String(tile('echo')));

// ---------------------------------------------------------------- small-angle train
check(await open('spins-steady'), 'spins-steady opens');
check(pg().cfg.n === 150, 'the train starts with 150 pulses');
for (const [flip, TR, np] of [[20, 10, 150], [8.6, 10, 300], [45, 25, 150]]) {
  await set('flip', flip); await set('tr', TR); await set('n', np);
  scrub(pg().duration);
  const cfg = pg().cfg, ss = tile('steady'), want = mr.gre({ pd: 1, t1: cfg.t1, t2: cfg.t2, t2s: cfg.t2s }, cfg.TR, 0, cfg.flip);
  check(rel(ss, want) < 0.01, 'steady state after ' + cfg.n + ' pulses of ' + cfg.flip + ' degrees, TR ' + cfg.TR + ' ms, agrees with the spoiled gradient echo equation', ss + ' vs ' + want.toFixed(4));
}
check(Math.abs(tile('ernst') - mr.ernst(25, pg().cfg.t1)) < 0.06, 'the Ernst-angle tile is acos(exp(-TR/T1))', tile('ernst') + ' deg');
check(tile('approach') > 0 && tile('approach') <= pg().cfg.n, 'the number of pulses to reach the steady state is shown', String(tile('approach')));

// ---------------------------------------------------------------- leave hygiene
app.visit('mrphys-spins-echo');                         // leave while a simulation is still being computed
app.visit('home'); app.pump(20);
check(SP.page() === null, 'leaving mid-computation leaves no page state behind');
await open('spins-fid'); app.click('#mrphys-spins-play'); app.pump(5);
const framesBefore = pg().frames;
app.visit('home'); app.pump(30);
check(SP.page() === null && !BL.mrphys.current(),'leaving while playing stops the animation (no page left to draw)', 'frames drawn before leaving ' + framesBefore);
check(app.errors.length === e0 && app.consoleErrors.length === c0, 'no errors were thrown or logged during the whole test', (app.errors.length - e0) + ' errors, ' + (app.consoleErrors.length - c0) + ' logged');

// ---------------------------------------------------------------- the page's main action never answers for the trainee
{
  const W = app.window || globalThis, B = W.BL || BL, d = W.document || document, ms = B.missions;
  for (const part of B.MRPARTS || []) for (const q of part.presets) {
    ms.reset(); const own = ms.list('mrphys', true).filter(m => m.preset === q.id).map(m => m.id); if (own.length) { app.visit('mrphys'); ms.start(own[0], { go: false }); }
    app.visit('mrphys-' + q.id); app.pump(20); const b = ['.wb-toolbar', '.wb-stage', '.wb-rail'].map(c => d.querySelector('#mrphys-lab ' + c + ' .btn.primary')).find(Boolean), word = b ? b.textContent.trim() : '';
    if (b && !/^Load/.test(word)) { b.click(); app.pump(3); }
    const st = own.map(id => ms.state(id));
    check(!/check|mark|record|name it|diagnos|answer|peaks/i.test(word) && st.every(s => !s.done && !s.stars), q.id + ': the main action' + (word ? ' ("' + word + '")' : ' (none)') + ' is not an answer and scores nothing', st.map(s => (s.done ? 'done' : 'open')).join());
  }
  ms.reset();
}

console.log((fail ? 'SPINS TESTS FAILED: ' : 'spins tests ok: ') + pass + ' passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
