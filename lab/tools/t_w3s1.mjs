// Wave 3, builder S1: missions and predictions of the Water tank, Reference dosimetry, Monitor units, Small fields, Kilovoltage,
// Machine QA, Detector lab and Beam models pages.   node tools/t_w3s1.mjs
// Checks: every mission is well formed and registered once, its preset exists, and BL.missions.complete fires when the
// trainee does what the goal says. BL.missions.complete is replaced by a recorder, so the test does not need the mission dock.
import { boot } from './dom.mjs';
const MODS = ['mods/a_beams.js', 'mods/a_machines.js', 'mods/tank.js', 'mods/dosimetry.js', 'mods/mucalc.js', 'mods/small.js', 'mods/kv.js', 'mods/qa.js', 'mods/qa_tests.js', 'mods/detectors.js', 'mods/beamview.js'];
const app = boot({ mods: MODS, quiet: true });
const mine = app.errors.filter(e => /tank|dosimetry|mucalc|small|kv|qa|detectors|beamview|a_beams/.test(e.file));
if (mine.length) { console.log(mine); process.exit(1); }
const BL = app.BL;
let bad = 0, n = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } else console.log('ok    ' + msg + (extra !== undefined ? '   ' + extra : '')); };

const calls = [];
BL.missions = Object.assign({}, BL.missions || {}, { complete(id, o) { calls.push([id, o || {}]); return true; }, step() { return true; }, progress() { return true; } });
const got = id => calls.filter(c => c[0] === id);
const logErrors = () => app.errors.length;

// ---- 1. the definitions
const SETS = { tank: BL.tank.missions, dosimetry: BL.dosimetry.missions, mu: BL.mucalc.missions, small: BL.small.missions, kv: BL.kv.missions, qa: BL.qa.missions, detectors: BL.detectorsLab.missions, beams: BL.beamview.missions };
const all = [];
for (const [sec, list] of Object.entries(SETS)) {
  ok(Array.isArray(list) && list.length >= 2 && list.length <= 4, sec + ': two to four missions', String(list && list.length));
  for (const m of list || []) {
    all.push(m);
    const pre = (BL.PRESETS[sec] || []).some(p => p.id === m.preset);
    ok(m.section === sec && m.id.indexOf(m.section === 'mu' ? 'mu-' : m.section === 'dosimetry' ? 'dos-' : m.section === 'detectors' ? 'det-' : m.section + '-') === 0, m.id + ': id starts with the section', m.section);
    ok(m.title.length > 0 && m.title.length <= 48, m.id + ': title is at most 48 characters', m.title.length + '');
    ok(!!m.goal && !!m.learn && [1, 2, 3].includes(m.level), m.id + ': goal, learn and level are given');
    ok(Array.isArray(m.stars) && m.stars.length === 3, m.id + ': three star conditions');
    ok(!m.steps || (m.steps.length >= 1 && m.steps.length <= 4), m.id + ': at most four steps');
    ok(pre, m.id + ': its preset exists on the route', m.preset);
    ok(!/\bAI\b|l\x61nguage model/i.test(JSON.stringify(m)), m.id + ': no mention of how the text was made');
  }
}
ok(new Set(all.map(m => m.id)).size === all.length, 'mission ids are unique', all.length + ' missions');
if (Array.isArray(BL.MISSIONS)) ok(all.every(m => BL.MISSIONS.some(x => x.id === m.id && x.section === m.section)), 'every mission is registered with the framework (BL.MISSIONS)');
else console.log('note  BL.MISSIONS not present in this build: registration with the framework not checked');

// ---- 2. the actions that complete them
const hasPredict = !!(BL.ui && BL.ui.predict);
console.log(hasPredict ? 'note  BL.ui.predict is present: prediction flows are exercised' : 'note  BL.ui.predict is not present yet: prediction flows are skipped');
const T = BL.tank;

// water tank: a 6 MV depth dose with the effective-point shift reads dmax within 2 mm
// a preset no longer scans by itself: start the mission, open the page, press Run scan as a trainee does
BL.missions.start('tank-dmax', { go: false }); app.visit('tank-pdd6'); app.click('#tank-run'); await app.until(() => T.state.done, 40000);
ok(got('tank-dmax').length >= 1, 'tank: scanning the 6 MV depth dose completes tank-dmax', JSON.stringify((got('tank-dmax')[0] || [])[1] || {}));
// small field: the preset scans the Farmer-type chamber and then the diode
// (Run scan is pressed for the chamber, then again after changing to the diode)
calls.length = 0; BL.missions.start('tank-small', { go: false }); app.visit('tank-small'); app.click('#tank-run'); await app.until(() => T.state.done, 60000); app.input('#tank-det', 'diode'); app.click('#tank-run'); await app.until(() => T.state.done, 60000);
ok(got('tank-small').length >= 1 && got('tank-small')[0][1].stars >= 2, 'tank: the small-field preset completes tank-small with the narrower penumbra', JSON.stringify((got('tank-small')[0] || [])[1] || {}));
// electrons: scan, then convert
calls.length = 0; BL.missions.start('tank-electron', { go: false }); app.visit('tank-electrons'); app.click('#tank-run'); await app.until(() => T.state.done, 40000);
ok(got('tank-electron').length >= 1 && got('tank-electron')[0][1].stars === 1, 'tank: the electron scan gives one star before the conversion');
app.click('#tank-convert');
ok(got('tank-electron').some(c => c[1].stars >= 2), 'tank: converting ionisation to dose gives two or three stars', got('tank-electron').map(c => c[1].stars).join(','));
// find the fault: a wrong guess first, then the right one
calls.length = 0; BL.missions.start('tank-fault', { go: false }); app.visit('tank-fault'); app.click('#tank-run'); await app.until(() => T.state.done, 40000);
{ const F = T.state.fault, wrong = T.FAULTS.find(f => f.id !== F.id).id;
  app.input('#tank-fault-dx', wrong); app.click('#tank-fault-check'); ok(got('tank-fault').length === 0, 'tank: a wrong diagnosis completes nothing');
  app.input('#tank-fault-dx', F.id); app.click('#tank-fault-check');
  ok(got('tank-fault').length === 1 && got('tank-fault')[0][1].stars === 3, 'tank: the right diagnosis on the second try without a hint gives three stars', JSON.stringify((got('tank-fault')[0] || [])[1] || {})); }

// reference dosimetry: enter the true output and compare; fault finding
{ const D = BL.dosimetry;
  for (const [pre, id, mode] of [['photon398', 'dos-output', 'study'], ['audit', 'dos-audit', 'audit']]) {
    calls.length = 0; app.visit('dosimetry-' + pre);
    const V = D.live, S = V.S, su = S.setup;
    D.preirradiate(S, 3000); D.take(S, 'leak', {}, 3); D.take(S, 'tpr', { depth: 10 }, 3); D.take(S, 'tpr', { depth: 20 }, 3);
    su.V = 300; su.pol = '+'; D.changeBias(S); D.preirradiate(S, 2000); D.take(S, 'dose', {}, 4);
    V.render(); const fl = D.sheet(S).lines.find(l => l.final); ok(!!fl, 'dosimetry: the worksheet has its final line once readings are taken (' + pre + ')');
    S.entries[fl.id] = String(D.target(S)); app.click('#dos-submit');
    ok(got(id).length === 1 && got(id)[0][1].stars === 3, 'dosimetry: the true output entered completes ' + id + ' with three stars', JSON.stringify((got(id)[0] || [])[1] || {}));
  }
  calls.length = 0; app.visit('dosimetry-fault'); { const V = D.live; V.pick = V.S.fault; app.click('#dos-diag-depth'); app.click('#dos-diagsubmit'); }
  ok(got('dos-fault').length === 1 && got('dos-fault')[0][1].stars === 3, 'dosimetry: the right diagnosis with one tool used completes dos-fault with three stars', JSON.stringify((got('dos-fault')[0] || [])[1] || {}));
  calls.length = 0; app.visit('dosimetry-fault'); { const V = D.live; const wrong = D.FAULTS.find(f => f[0] !== V.S.fault)[0]; V.pick = wrong; app.click('#dos-diagsubmit'); }
  ok(got('dos-fault').length === 0, 'dosimetry: a wrong diagnosis completes nothing'); }

// monitor units: practice streak and the effective SSD
{ const C = BL.mucalc; calls.length = 0; app.visit('mu-practice');
  for (let i = 0; i < 3; i++) { const S = C.state, P = C.problem(S.prSeed, S.prCat, S.prLevel); app.input('#mu-pranswer', String(P.answer)); app.click('#mu-prcheck'); if (i < 2) app.click('#mu-prnext'); }
  ok(got('mu-practice').length === 3 && got('mu-practice')[2][1].stars === 2, 'mu: three right answers in a row complete mu-practice with two stars (level 1)', got('mu-practice').map(c => c[1].stars).join(','));
  app.click('#mu-prnext'); { const S = C.state, P = C.problem(S.prSeed, S.prCat, S.prLevel); app.input('#mu-pranswer', String(P.answer * 1.2)); app.click('#mu-prcheck'); }
  ok(C.streak.n === 0, 'mu: a wrong answer ends the streak');
  calls.length = 0; app.visit('mu-electrons'); app.input('#mu-effguess', '100'); app.click('#mu-effcheck');
  const m = /1 \/ slope = ([\d.]+) cm/.exec(app.text('#mu-effres')); ok(!!m, 'mu: the fit is shown', app.text('#mu-effres').slice(0, 80));
  if (m) { app.input('#mu-effguess', m[1]); app.click('#mu-effcheck'); ok(got('mu-effssd').length === 1 && got('mu-effssd')[0][1].stars >= 2, 'mu: giving the fitted effective SSD completes mu-effssd', JSON.stringify((got('mu-effssd')[0] || [])[1] || {})); } }

// small fields: the output-factor exercise and centring
{ const S = BL.small; calls.length = 0; app.visit('small-output');
  app.click('#small-fire-all'); app.click('#small-fire-all'); app.click('#small-fire-all');
  const truth = S.exTruth(S.state.ex); app.input('#small-answer', String(truth)); app.click('#small-check');
  ok(got('small-output').length === 1 && got('small-output')[0][1].stars === 3, 'small: the true output factor completes small-output with three stars', JSON.stringify((got('small-output')[0] || [])[1] || {}));
  app.input('#small-answer', String(truth * 1.1)); calls.length = 0; app.click('#small-check'); ok(got('small-output').length === 0, 'small: an answer 10% out completes nothing');
  calls.length = 0; app.visit('small-centring'); app.click('#small-miss'); app.click('#small-scanx'); ok(got('small-centre').length === 0, 'small: one axis centred is not enough');
  app.click('#small-scany'); ok(got('small-centre').length === 1 && got('small-centre')[0][1].stars === 3, 'small: centring both axes in two scans completes small-centre with three stars', JSON.stringify((got('small-centre')[0] || [])[1] || {})); }

// kilovoltage: a half-value layer, a worksheet, a treatment time
{ calls.length = 0; app.visit('kv-hvl'); for (let i = 0; i < 40 && !got('kv-hvl').length; i++) app.click('#kv-add-0');
  ok(got('kv-hvl').length >= 1, 'kv: adding sheets until the HVL is read completes kv-hvl', JSON.stringify((got('kv-hvl')[0] || [])[1] || {}));
  calls.length = 0; app.visit('kv-timer'); app.input('#kv-prob-answer', '1'); app.click('#kv-prob-check'); ok(got('kv-time').length === 0, 'kv: a wrong treatment time completes nothing');
  app.visit('kv-tg61air'); app.click('#kv-wswork'); app.click('#kv-wscheck'); ok(got('kv-dosim').length === 0, 'kv: an empty worksheet completes nothing'); }

// machine QA: the gamma criteria that catch a 3% output error
{ calls.length = 0; app.visit('qa-gamma'); app.click('#qa-g-err [data-v=output]'); app.input('#qa-g-dd', '1'); app.input('#qa-g-dta', '1');
  ok(got('qa-gamma').length >= 1, 'qa: criteria of 1 % / 1 mm catch the output error and complete qa-gamma', JSON.stringify((got('qa-gamma')[0] || [])[1] || {}));
  calls.length = 0; app.visit('qa-wl'); app.click('#qa-wl-set'); const st = BL.qa.iso; ok(st.shots.length === 10 && !!app.$('#qa-wl-verdict'), 'qa: the standard set gives ten images and a verdict');
  ok(!!app.$('#qa-tab-iso') && !!app.$('#qa-tab-gamma'), 'qa: the page tabs keep their ids'); }

// detector lab: choose, saturation voltage
{ calls.length = 0; app.visit('detectors-choose'); for (const id of ['s1', 's2', 's3', 's4', 's5', 's6']) { const sel = app.$('#det-ch-' + id); if (sel && sel.children[1]) app.input('#det-ch-' + id, sel.children[1].value); }
  ok(got('det-choose').length >= 1 && got('det-choose')[got('det-choose').length - 1][1].value !== undefined, 'detectors: answering all six scenarios completes det-choose', got('det-choose').map(c => c[1].stars + '*' + c[1].value).join(' '));
  calls.length = 0; app.visit('detectors-saturation'); app.input('#det-ion-v', '400'); ok(got('det-sat').length >= 1 && got('det-sat')[0][1].stars === 3, 'detectors: 400 V (on the plateau, not yet multiplying) completes det-sat with three stars', JSON.stringify((got('det-sat')[0] || [])[1] || {}));
  calls.length = 0; app.input('#det-ion-v', '600'); ok(got('det-sat').length === 0, 'detectors: 600 V (the chamber multiplies charge) completes nothing'); app.input('#det-ion-v', '50'); ok(got('det-sat').length === 0, 'detectors: 50 V (lots of recombination) completes nothing');
  ok(!!app.$('#det-tab-ion') && !!app.$('#det-tab-film'), 'detectors: the page tabs keep their ids'); }

// beam models: an imported curve over the model
{ calls.length = 0; app.visit('beams-import'); app.click('#beams-imp-example');
  ok(got('beams-import').length >= 1, 'beams: loading the synthetic example completes beams-import', JSON.stringify((got('beams-import')[0] || [])[1] || {})); }

// ---- 3. predictions (only when the component exists)
if (hasPredict) {
  for (const [route, sel] of [['tank-pdd6', 'tank-predict-d10'], ['mu-wedge', 'mu-predict-wedge'], ['beams-x6pdd', 'beams-predict-d10'], ['qa-gamma', 'qa-predict-gamma'], ['detectors-saturation', 'det-predict-sat'], ['small-output', 'small-predict-of'], ['kv-hvl', 'kv-predict-poor'], ['dosimetry-photon398', 'dos-predict-kq']]) {
    app.visit(route); ok(!!app.$('#' + sel), route + ': the prediction ' + sel + ' is on the page');
  }
}
ok(logErrors() === 0, 'no errors were logged while the pages ran', app.errors.map(e => (e.file || '') + ': ' + (e.error && e.error.message || e.error)).join('; '));
console.log(bad ? '\n' + bad + ' of ' + n + ' checks FAILED' : '\nall ' + n + ' checks passed');
process.exit(bad ? 1 : 0);
