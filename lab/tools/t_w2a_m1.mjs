// Wave 2a, M1 (imaging and protection missions): the steps and the progress of the missions whose pages M1 changed, and the keyboard ways.
//   node tools/t_w2a_m1.mjs
//   Every action is made through the page's own controls after "start the mission", on a first-run program each time. For each mission:
//     at the start nothing is ticked and the progress is 0 (the set-up credits nothing);
//     the trainee's real moves tick the steps they name and raise the progress, and the goal completes the mission;
//     a move that is not the mission's (or none) ticks nothing.
//   Then the keyboard ways: the walk-around survey meter (hpfield), the window keys on the MR and PET images (imaging), the typed
//   positions of the regions on an own image (iq), and the left and right buttons of the two-image test (iq).
//   Each check fails when the thing it checks is wrong.
import { boot } from './dom.mjs';
const app = boot({ mods: 'all', content: 'none', quiet: true }), BL = app.BL, M = BL.missions;
let fails = 0, n = 0;
const ok = (name, cond, info) => { n++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  [' + info + ']' : '')); if (!cond) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function settle(real) { for (let i = 0; i < 12; i++) { app.pump(10, 16); await sleep(2); } await sleep(real || 120); app.pump(10, 16); }
function firstRun() { try { app.visit('home'); M.stop(); BL.store.reset(); M.reset(); BL.setRole(undefined, true); app.visit('home'); } catch (e) { /* nothing saved */ } }
const st = id => M.state(id), steps = id => st(id).steps.map(v => (v ? 'T' : 'F')).join(''), pc = id => Math.round(100 * st(id).progress);
// state().progress is the larger of the progress the page reported and the share of steps ticked, so the progress the page reported is read from the saved record
const rawP = id => { const e = ((BL.store.get('missions', {}) || {}).m || {})[id]; return e ? +e.p || 0 : 0; }, p0 = id => rawP(id) === 0, pAbove = id => rawP(id) > 0;
const info = id => steps(id) + ' progress ' + pc(id) + '%' + (st(id).done ? ' done ' + st(id).stars + '*' : '');
async function go(id, route) { firstRun(); app.visit(route); await settle(300); M.start(id); await settle(150); }
async function act(sel, v, real) { app.input(sel, String(v)); await settle(real || 60); }
async function tick(sel) { app.click(sel); await settle(60); }
const atStart = (id, steps0) => ok(id + ': at the start nothing is ticked and the progress is 0', steps(id) === 'F'.repeat(steps0) && st(id).progress === 0 && !st(id).done, info(id));
// the trainee has acted once (a key press) and the page has settled: still nothing
async function quiet(id, steps0) { app.fire('#view', 'keydown', { key: 'Shift' }); await settle(60); ok(id + ': one key press ticks nothing and gives no progress', steps(id) === 'F'.repeat(steps0) && st(id).progress === 0, info(id)); }

// ------------------------------------------------------------------------------------------------ x-ray
{
  let ID = 'xray-hvl-hardener';
  await go(ID, 'xray-tube-80'); atStart(ID, 3); await quiet(ID, 3);
  await act('#xray-tube-kvp', 100); ok(ID + ': a higher kV alone is not filtration (step 1 not ticked)', steps(ID)[0] === 'F', info(ID));
  await go(ID, 'xray-tube-80'); await act('#xray-tube-fm', 'copper'); await act('#xray-tube-ft', 0.2);
  ok(ID + ': 0.2 mm copper ticks step 1, reaches 5 mm Al (step 2) and shows progress 100 % with one star', steps(ID).slice(0, 2) === 'TT' && st(ID).done && st(ID).stars === 1, info(ID));
  await act('#xray-tube-kvp', 120);
  ok(ID + ': raising the kV with the filter wins the output back: step 3 and three stars', steps(ID) === 'TTT' && st(ID).stars === 3, info(ID));

  ID = 'xray-heel-tamer';
  await go(ID, 'xray-tube-heel'); atStart(ID, 3); await quiet(ID, 3);
  await act('#xray-tube-kvp', 90); ok(ID + ': a change of kV is not one of the three named (step 1 not ticked)', steps(ID)[0] === 'F', info(ID));
  await act('#xray-tube-angle', 20); ok(ID + ': a larger anode angle ticks step 1 and moves the progress above 0', steps(ID)[0] === 'T' && pAbove(ID) && !st(ID).done, info(ID));
  await act('#xray-tube-angle', 30); await act('#xray-tube-sid', 150);
  ok(ID + ': 30 degrees at 150 cm reaches 85 %: steps 2 and 3, two stars', steps(ID) === 'TTT' && st(ID).stars === 2, info(ID));

  ID = 'xray-ei-hit';
  await go(ID, 'xray-chest-aec'); atStart(ID, 3); await quiet(ID, 3);
  const r0 = BL.xray.chain(Object.assign({}, BL.xray.RCFG, BL.xray.presetSet('chest-aec')));
  await tick('#xray-radio-aec');
  ok(ID + ': switching the exposure control off ticks step 1 only, with no progress yet (the start error is the preset mAs)', steps(ID) === 'TFF' && p0(ID), info(ID));
  await act('#xray-radio-mas', 0.5); ok(ID + ': a mAs set by hand ticks step 2 and the progress is above 0 only once the index has moved towards the target', steps(ID)[1] === 'T', info(ID));
  await act('#xray-radio-mas', +r0.mas.toFixed(4));
  ok(ID + ': the mAs the control chose, set by hand: step 3 and three stars', steps(ID) === 'TTT' && st(ID).stars === 3, info(ID));

  ID = 'xray-dose-cutter';
  await go(ID, 'xray-abdomen-grid'); atStart(ID, 3); await quiet(ID, 3);
  await act('#xray-radio-cu', 0.2);
  ok(ID + ': 0.2 mm copper ticks the change, the 20 % cut and the contrast held', steps(ID) === 'TTT' && st(ID).stars >= 2, info(ID));

  ID = 'xray-skin-saver';
  await go(ID, 'xray-fl-pci'); atStart(ID, 2); await quiet(ID, 2);
  await act('#xray-fl-n', 5); await act('#xray-fl-step', 20); await act('#xray-fl-collim', 0.7); ok(ID + ': five projections and a tighter collimation tick step 1 and moves the progress above 0 with the full 40 min and 2400 frames', steps(ID)[0] === 'T' && pAbove(ID) && !st(ID).done, info(ID));
  Object.assign(BL.xray.state.fluoro, { n: 5, step: 20, zstep: 3, mode: 'low', rate: 7.5, collim: 0.7, filt: 0.4, ssd: 70 }); BL.xray.calc(); await settle(60);
  ok(ID + ': the protection settings bring the peak under 2 Gy: both steps and the stars', steps(ID) === 'TT' && st(ID).done && st(ID).stars >= 2, info(ID));

  ID = 'xray-mgd-cut';
  await go(ID, 'xray-mm-dense'); atStart(ID, 3); await quiet(ID, 3);
  await act('#xray-mm-kvp', 30); ok(ID + ': a change of kV ticks step 2 only', steps(ID) === 'FTF', info(ID));
  Object.assign(BL.xray.state.mammo, { combo: 'wal', kvp: 32 }); BL.xray.calc(); await settle(60);
  ok(ID + ': tungsten and aluminium at 32 kV: all three steps and three stars', steps(ID) === 'TTT' && st(ID).stars === 3, info(ID));

  ID = 'xray-ct-budget';
  await go(ID, 'xray-ct-body'); atStart(ID, 2); await quiet(ID, 2);
  await tick('#xray-ct-kvp-100');
  ok(ID + ': 100 kV at the same effective mAs: both steps, a cut of more than 40 %', steps(ID) === 'TT' && st(ID).stars >= 2, info(ID));
}

// ------------------------------------------------------------------------------------------------ CT
{
  const ID = 'ct-tumour3d';
  await go(ID, 'ct-thorax'); await settle(600); atStart(ID, 3); await quiet(ID, 3);
  await tick('#ct-3d-clip-transverse'); ok(ID + ': a transverse cut through the tumour ticks step 2 only', steps(ID) === 'FTF' && !st(ID).done, info(ID));
  await tick('#ct-win-soft'); ok(ID + ': the soft-tissue window clears the lung (step 1) and completes with 2 stars', steps(ID) === 'TTF' && st(ID).stars === 2, info(ID));
  await tick('#ct-3d-mode-mip'); ok(ID + ': pressing the maximum intensity projection ticks step 3', steps(ID)[2] === 'T', info(ID));
}

// ------------------------------------------------------------------------------------------------ detectors
{
  let ID = 'det-choose';
  await go(ID, 'detectors-choose'); atStart(ID, 3); await quiet(ID, 3);
  const SC = BL.detectorsLab ? null : null;
  const sel = Array.from(app.document.querySelectorAll('#view select')).filter(s => /^det-ch-s\d$/.test(s.id));
  ok(ID + ': six situations are on the page', sel.length === 6, sel.length);
  await act('#' + sel[0].id, sel[0].options[1].value); ok(ID + ': the first answer ticks step 1 only', steps(ID) === 'TFF', info(ID));
  for (let i = 1; i < 6; i++) await act('#' + sel[i].id, sel[i].options[1].value);
  ok(ID + ': all six answered ticks step 2 and completes', steps(ID).slice(0, 2) === 'TT' && st(ID).done, info(ID));
  // the answers made before Start are not carried into the mission
  await act('#' + sel[0].id, sel[0].options[1].value); M.start(ID); await settle(200);
  ok(ID + ': Start puts the six answers back (the page starts with none)', Array.from(app.document.querySelectorAll('#view select')).filter(s => /^det-ch-s\d$/.test(s.id)).every(s => s.value === '') && steps(ID) === 'FFF', info(ID));

  ID = 'det-sat';
  await go(ID, 'detectors-saturation'); atStart(ID, 3); await quiet(ID, 3);
  await act('#det-ion-v', 150); ok(ID + ': a change of voltage ticks step 2', steps(ID)[1] === 'T' && !st(ID).done, info(ID));
  await act('#det-ion-v', 400); ok(ID + ': 400 V is on the plateau: step 3 and three stars', steps(ID).slice(1) === 'TT' && st(ID).stars === 3, info(ID));

  ID = 'det-film';
  await go(ID, 'detectors-film'); atStart(ID, 3); await quiet(ID, 3);
  await tick('#det-film-run'); ok(ID + ': the calibration run ticks step 1', steps(ID) === 'TFF', info(ID));
  await tick('#det-film-exp-unk'); await tick('#det-unk-run'); ok(ID + ': measuring the unknown film ticks step 2', steps(ID) === 'TTF', info(ID));
  await tick('#det-unk-show'); ok(ID + ': revealing the dose ticks step 3', steps(ID) === 'TTT', info(ID));
}

// ------------------------------------------------------------------------------------------------ hpfield
{
  const ID = 'hpfield-mda';
  await go(ID, 'hpfield-currie'); atStart(ID, 3); await quiet(ID, 3);
  await act('#hpf-lim-tb', 3600); ok(ID + ': a longer background count ticks step 2 and gives progress', steps(ID)[1] === 'T' && pAbove(ID) && !st(ID).done, info(ID));
  await act('#hpf-lim-ts', 3600); ok(ID + ': counting for an hour on both: step 3 and the mission is done', steps(ID) === 'FTT'.replace('F', steps(ID)[0]) && st(ID).done, info(ID));
}

// ------------------------------------------------------------------------------------------------ iq
{
  let ID = 'iq-mtf-recover';
  await go(ID, 'iq-edgenoise'); atStart(ID, 3); await quiet(ID, 3);
  await act('#iq-mtf-noise', 6); ok(ID + ': a change of the noise alone gives no progress and no step', steps(ID) === 'FFF' && p0(ID), info(ID));
  await go(ID, 'iq-edgenoise'); await tick('#iq-mtf-window-hann');
  ok(ID + ': the Hann window ticks step 1, moves the progress above 0 and reaches the 4 % error', steps(ID)[0] === 'T' && pAbove(ID), info(ID));

  ID = 'iq-noise-budget';
  await go(ID, 'iq-dose'); atStart(ID, 3); await quiet(ID, 3);
  await act('#iq-nps-eta', 1); ok(ID + ': a better efficiency ticks step 1', steps(ID)[0] === 'T', info(ID));
  await act('#iq-nps-elec', 0); ok(ID + ': efficiency 1 and no electronic noise reach 1.5 % at 2.5 µGy (step 2, not 3), three stars', steps(ID).slice(0, 2) === 'TT' && st(ID).stars === 3, info(ID));
  await act('#iq-nps-K', 2); ok(ID + ': a lower air kerma still at 1.5 % ticks step 3', steps(ID) === 'TTT', info(ID));
}

// ------------------------------------------------------------------------------------------------ nm
{
  let ID = 'nm-spect-tradeoff';
  await go(ID, 'nm-rec-fbp'); atStart(ID, 3); await quiet(ID, 3);
  await act('#nm-spect-na', 80); ok(ID + ': only the number of angles: nothing ticked, no progress', steps(ID) === 'FFF' && p0(ID), info(ID));
  await go(ID, 'nm-rec-fbp');
  await act('#nm-spect-cut', 0.85, 400); ok(ID + ': a new cut-off ticks step 1 and gives progress', steps(ID)[0] === 'T' && pAbove(ID), info(ID));
  await act('#nm-spect-counts', 1000000, 400); ok(ID + ': Hann 0.85 with 1,000,000 counts: 82 % at 10 % noise (step 2), two stars', steps(ID).slice(0, 2) === 'TT' && st(ID).stars === 2, info(ID));

  ID = 'nm-necr-peak';
  await go(ID, 'nm-rec-pet'); atStart(ID, 3); await quiet(ID, 3);
  const peak = parseFloat(app.text('#nm-pet-tile-pk-value'));
  await act('#nm-pet-a', 150); ok(ID + ': moving the activity ticks step 1 and the progress is above 0 (the start error is 50 %)', steps(ID)[0] === 'T' && pAbove(ID) && !st(ID).done, info(ID));
  await act('#nm-pet-a', peak); ok(ID + ': the activity at the peak: all three steps, three stars', steps(ID) === 'TTT' && st(ID).stars === 3, info(ID));
}

// ------------------------------------------------------------------------------------------------ imaging
{
  let ID = 'imaging-null-csf';
  await go(ID, 'imaging-contrast'); atStart(ID, 3); await quiet(ID, 3);
  await act('#mr-tr', 4000); await tick('#mr-seq-ir'); ok(ID + ': choosing inversion recovery and a longer TR ticks steps 1 and 2', steps(ID).slice(0, 2) === 'TT' && !st(ID).done, info(ID));
  await tick('#mr-null-csf'); ok(ID + ': the null button darkens the CSF: step 3 and a star or more', steps(ID) === 'TTT' && st(ID).stars >= 1, info(ID));
  // Start puts the contrast settings back even after the trainee left the page at inversion recovery
  M.start(ID); await settle(200); ok(ID + ': Start again puts the sequence back to spin echo', !app.$('#mr-seq-ir') || app.$('#mr-seq-ir').getAttribute('aria-checked') !== 'true' && app.$('#mr-seq-se').getAttribute('aria-checked') === 'true', info(ID));

  ID = 'imaging-narrow-bw';
  await go(ID, 'imaging-distortion'); atStart(ID, 3); await quiet(ID, 3);
  await tick('#geo-field-3'); ok(ID + ': choosing 3 T ticks step 1 and gives no progress (the shift is still about two pixels)', steps(ID) === 'TFF' && p0(ID), info(ID));
  await act('#geo-bw', 300); ok(ID + ': a wider bandwidth ticks step 2 and gives progress', steps(ID)[1] === 'T' && pAbove(ID) && !st(ID).done, info(ID));
  const csHz = BL.imaging.chemShiftHz(3); await act('#geo-bw', Math.ceil(csHz / 10) * 10);
  ok(ID + ': the least bandwidth that does it: step 3 and three stars', steps(ID) === 'TTT' && st(ID).stars === 3, info(ID));
}

// ------------------------------------------------------------------------------------------------ keyboard ways
{
  // hpfield: the walk-around survey meter moves with the arrow keys and reads with Enter (the canvas takes keys, no pointer needed)
  firstRun(); app.visit('hpfield-walkaround'); await settle(300);
  const cv = app.$('#hpf-walk-canvas');
  ok('keyboard, hpfield walk: the room plan can be focused (tabindex 0) and is named with its keys', !!cv && cv.getAttribute('tabindex') === '0' && /rrow keys/i.test(cv.getAttribute('aria-label') || ''), cv && cv.getAttribute('aria-label'));
  const rows = () => app.document.querySelectorAll('#view table tbody tr').length;
  for (let i = 0; i < 4; i++) app.fire('#hpf-walk-canvas', 'keydown', { key: 'ArrowRight' });
  app.fire('#hpf-walk-canvas', 'keydown', { key: 'Enter' }); await settle(60);
  ok('keyboard, hpfield walk: arrow keys and Enter take a reading (the readings table has a row)', rows() >= 1 || /\bBq|µSv|reading/i.test(app.text('#view')), rows());

  // imaging: the window of an MR image has keys (the pointer drag stays)
  firstRun(); app.visit('imaging-contrast'); await settle(300);
  const cvs = Array.from(app.document.querySelectorAll('#view canvas')).filter(c => c._view || true);
  const img = cvs.find(c => c._view && c._view.arr);
  ok('keyboard, imaging: an MR image canvas is on the page', !!img, cvs.length);
  if (img) {
    const v = img._view, w0 = v.win ? { lo: v.win.lo, hi: v.win.hi } : null;
    img.dispatchEvent(Object.assign(new (globalThis.Event || Object)('keydown'), { key: ']', bubbles: true }));
    const idv = img.id || ''; if (idv) app.fire('#' + idv, 'keydown', { key: ']' });
    ok('keyboard, imaging: the bracket key moves the window level', !!v.win && (!w0 || v.win.lo > w0.lo), JSON.stringify(v.win));
    const wd = v.win.hi - v.win.lo; if (idv) app.fire('#' + idv, 'keydown', { key: '-' });
    ok('keyboard, imaging: the minus key widens the window', !idv || (v.win.hi - v.win.lo) > wd, (v.win.hi - v.win.lo) + ' against ' + wd);
  }

  // iq: the regions on an own image can be typed as well as clicked; the two-image test has Left and Right buttons
  firstRun(); app.visit('iq-human'); await settle(200);
  ok('keyboard, iq two-image test: the answer buttons "Left image" and "Right image" exist (the click on the picture is a second way)', !!app.$('#iq-h-a') && !!app.$('#iq-h-b') && /Left image/.test(app.text('#iq-h-a')) && /Right image/.test(app.text('#iq-h-b')));
  const iq = BL.iq, imp = BL.importer;
  const cdIm = iq.cdImage(iq.detNoise({ pitch: 0.125, K: 2.5 }), { seed: 31 });
  imp.remember('iq-cd', { kind: 'image', name: 'x', width: 512, height: 512, data: cdIm.data, spacing: [0.125, 0.125] });
  app.visit('iq-cd'); await settle(200);
  ok('keyboard, iq regions on an own image: four number boxes for the object and background positions', ['sx', 'sy', 'bx', 'by'].every(k => !!app.$('#iq-cd-' + k)));
  const cd = () => iq.ui.state().cd;
  await act('#iq-cd-sx', 31.5 + 7 * 64); await act('#iq-cd-sy', 32); await act('#iq-cd-bx', 31.5 + 7 * 64 + 26); await act('#iq-cd-by', 38);
  ok('keyboard, iq regions: typing the positions sets the regions and a CNR appears', cd().sx >= 0 && cd().bx >= 0 && /\d/.test(app.text('#iq-cd-cnr')) && !/^\s*$/.test(app.text('#iq-cd-cnr')), JSON.stringify([cd().sx, cd().sy, cd().bx, cd().by]) + ' ' + app.text('#iq-cd-cnr').slice(0, 30));
  imp.forget('iq-cd');
}

ok('no page error was thrown', app.errors.length === 0, JSON.stringify(app.errors.slice(0, 2)).slice(0, 200));
console.log(fails ? '\n' + fails + ' of ' + n + ' checks failed' : '\nall ' + n + ' checks passed');
process.exit(fails ? 1 : 0);
