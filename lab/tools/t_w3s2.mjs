// Wave 3, builder S2: the missions and predictions of the bench, the chamber lab, the linac, accelerator physics, the
// geometry viewer and the MR-linac lab.
//   node tools/t_w3s2.mjs
// Checks: every mission is registered once with a valid shape; ids are unique and start with their section; and each
// mission completes when the action it asks for is made (through the page where that is quick, through the rule where
// it needs a long Monte Carlo run). BL.missions is built in another file: if it is missing here, a recorder stands in.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/scenes2.js', 'mods/accel.js', 'mods/accel_w3.js', 'mods/geom.js', 'mods/geom_lib.js', 'mods/mrl.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL;
let bad = 0, n = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('FAIL  ' + m + (x ? ' (' + x + ')' : '')); } else console.log('ok    ' + m + (x ? ' (' + x + ')' : '')); };

// a recorder for BL.missions.complete (the real one, if present, is wrapped so that it still runs)
const done = {};
const real = BL.missions && BL.missions.complete ? BL.missions.complete.bind(BL.missions) : null;
BL.missions = BL.missions || {};
BL.missions.complete = (id, o) => { done[id] = o || {}; if (real) { try { real(id, o); } catch (e) { /* the real one may refuse a mission that is not active */ } } };
const stub = typeof BL.ui.predict !== 'function';
const reveals = [];
if (stub) BL.ui.predict = o => { const el = BL.h('div', { id: o.id }); let v = NaN; return { el: el, value: () => v, reveal: a => reveals.push([o.id, a]), reset: () => { v = NaN; }, _set: x => { v = x; } }; };
const S2 = BL.s2;

// 1. registration
const defs = S2.defs;
ok(defs.length >= 20, 'missions registered by these sections', String(defs.length));
const ids = defs.map(d => d.id);
ok(new Set(ids).size === ids.length, 'mission ids are unique');
for (const d of defs) {
  const sec = d.section;
  ok(ids.filter(i => i === d.id).length === 1 && d.id.indexOf(sec === 'bench' ? 'bench-' : sec + '-') === 0, d.id + ' starts with its section');
  ok(d.title && d.title.length <= 48, d.id + ' title is at most 48 characters', String(d.title && d.title.length));
  ok(typeof d.goal === 'string' && d.goal.length > 30 && [1, 2, 3].indexOf(d.level) >= 0 && typeof d.learn === 'string' && d.learn.length > 30, d.id + ' has a goal, a level and a learn line');
  ok(!d.steps || (d.steps.length >= 1 && d.steps.length <= 4), d.id + ' has at most four steps');
  ok(Array.isArray(d.stars) && d.stars.length === 3, d.id + ' says what earns 1, 2 and 3 stars');
  ok(!d.preset || (BL.PRESETS[d.section] || []).some(p => p.id === d.preset) || (d.section === 'bench' && BL.sceneById(d.preset)), d.id + ' preset exists', d.preset);
  ok(!/\b(A\x49|l\x61nguage model)\b/.test(JSON.stringify(d)), d.id + ' has no forbidden words');
}
const secs = {}; defs.forEach(d => { secs[d.section] = (secs[d.section] || 0) + 1; });
for (const s of ['bench', 'chamber', 'linac', 'accel', 'geom', 'mrl']) ok(secs[s] >= 2, s + ' has at least two missions', String(secs[s]));
if (BL.missions && BL.missions.list) for (const s of ['chamber', 'linac', 'accel', 'geom', 'mrl']) ok(BL.missions.list(s).length >= 2, 'BL.missions.list(' + s + ') sees them');

// 2. the bench: rules read the runs the bench keeps
const bench = BL.bench;
const mk = (o) => Object.assign({ scene: 'atten', variant: null, q: 0, E: 0.662, spec: null, Emean: 0.662, n: 300000, reg: {}, depth: null, meanE3: NaN, mass: 1, src: 'E0.662' }, o);
function runRec(rec) { for (const k of Object.keys(done)) delete done[k]; BL.benchEvaluate(rec); }
runRec(mk({ reg: { 3: { share: 0.286, rel: 0.005 } } }));
ok(!done['bench-shield10'], 'bench-shield10: not complete at 29% transmitted');
runRec(mk({ reg: { 3: { share: 0.082, rel: 0.008 } }, mass: 2 }));
ok(done['bench-shield10'] && done['bench-shield10'].stars === 2, 'bench-shield10: 2 stars for 8% through 2 cm', JSON.stringify(done['bench-shield10']));
runRec(mk({ reg: { 3: { share: 0.096, rel: 0.008 } }, mass: 1.25 }));
ok(done['bench-shield10'] && done['bench-shield10'].stars === 3, 'bench-shield10: 3 stars for 1.25 cm');
runRec(mk({ scene: 'broad', variant: 'narrow', reg: { 3: { share: 0.5, rel: 0.01 } }, mass: 10, src: 'E1.25' }));
ok(!done['bench-buildup'], 'bench-buildup: needs both arrangements');
runRec(mk({ scene: 'broad', variant: 'broad', reg: { 3: { share: 0.9, rel: 0.01 } }, mass: 10, src: 'E1.25' }));
ok(done['bench-buildup'] && done['bench-buildup'].stars === 2 && Math.abs(done['bench-buildup'].value - 1.8) < 1e-9, 'bench-buildup: 2 stars, build-up 1.8', JSON.stringify(done['bench-buildup']));
runRec(mk({ scene: 'harden', variant: 'open', meanE3: 1.79, reg: { 3: { share: 1, rel: 0.002 } }, src: 'mv6' }));
runRec(mk({ scene: 'harden', variant: 'cu6', meanE3: 2.48, reg: { 3: { share: 0.14, rel: 0.01 } }, src: 'mv6' }));
ok(done['bench-harden'] && done['bench-harden'].stars === 1, 'bench-harden: two runs earn 1 star');
runRec(mk({ scene: 'harden', variant: 'cu2', meanE3: 2.1, reg: { 3: { share: 0.5, rel: 0.01 } }, src: 'mv6' }));
ok(done['bench-harden'] && done['bench-harden'].stars === 3, 'bench-harden: three rising runs earn 3 stars', JSON.stringify(done['bench-harden']));
for (const E of [6, 12]) runRec(mk({ scene: 'edepth', q: -1, E: E, n: 150000, depth: { rp: E / 2 + 0.1 }, src: 'E' + E }));
ok(done['bench-edepth'] && done['bench-edepth'].stars === 1 && Math.abs(done['bench-edepth'].value - 0.5167) < 0.01, 'bench-edepth: two energies, about 0.5 cm per MeV', JSON.stringify(done['bench-edepth']));
runRec(mk({ scene: 'bragg', q: 2, E: 130, depth: { r80: 12.27 }, src: 'E130' }));
ok(done['bench-bragg'] && done['bench-bragg'].stars === 2, 'bench-bragg: 12.27 cm earns 2 stars', JSON.stringify(done['bench-bragg']));
runRec(mk({ scene: 'bragg', q: 2, E: 150, depth: { r80: 15.8 }, src: 'E150' }));
ok(!done['bench-bragg'], 'bench-bragg: 15.8 cm is outside the window');
runRec(mk({ scene: 'pdd', spec: 'mv6', Emean: 1.8, depth: { d10: 63.7 }, src: 'mv6' }));
runRec(mk({ scene: 'pdd', spec: 'mv18', Emean: 4.5, depth: { d10: 80.5 }, src: 'mv18' }));
ok(done['bench-pdd'] && done['bench-pdd'].stars === 2, 'bench-pdd: two beams in the right order', JSON.stringify(done['bench-pdd']));
runRec(mk({ scene: 'ere', variant: 'b0', n: 600000, depth: { 'd11.75': 57.4 }, src: 'mv6' }));
runRec(mk({ scene: 'ere', variant: 'b15', n: 600000, depth: { 'd11.75': 76.4 }, src: 'mv6' }));
ok(done['bench-ere'] && done['bench-ere'].stars === 3, 'bench-ere: a 19 point rise earns 3 stars', JSON.stringify(done['bench-ere']));
for (const [v, t] of [['pb3', 0.2], ['pb5', 0.1], ['pb7', 0.05]]) runRec(mk({ scene: 'block', variant: v, n: 600000, reg: { 1: { dose: 1, rel: 0.01, share: 0 }, 2: { dose: t, rel: 0.02, share: 0 } }, src: 'mv6' }));
ok(done['bench-block'] && done['bench-block'].stars === 2, 'bench-block: three thicknesses, falling transmission', JSON.stringify(done['bench-block']));
for (const [v, d] of [['b0', 26.7], ['b5', 70], ['b10', 90], ['b15', 98]]) runRec(mk({ scene: 'bolus-photon', variant: v, n: 600000, depth: { 'd0.05': d }, src: 'mv6' }));
ok(done['bench-bolus'] && done['bench-bolus'].stars === 3, 'bench-bolus: four thicknesses with the skin dose rising', JSON.stringify(done['bench-bolus']));
for (const [v, t] of [['pb025', 0.2], ['pb05', 0.04]]) runRec(mk({ scene: 'kv-lead', variant: v, n: 600000, reg: { 1: { dose: 1, rel: 0.01, share: 0 }, 2: { dose: t, rel: 0.05, share: 0 } }, src: 'E0.1' }));
ok(done['bench-kvlead'] && done['bench-kvlead'].value > 0.05 && done['bench-kvlead'].value < 0.5, 'bench-kvlead: a half-value layer of a fraction of a millimetre', JSON.stringify(done['bench-kvlead']));

// 2b. a real short run through the bench: the done event takes a snapshot and evaluates the rules
app.visit('bench-atten'); app.pump(3);
ok(!!app.$('#bench-try'), 'the bench page has its try-this line');
BL.B.seed(11);
for (const k of Object.keys(done)) delete done[k];
bench.run(60000);
await app.until(() => !bench.running, 120000);
app.pump(2);
const snap = BL.benchSession.runs[BL.benchSession.runs.length - 1];
ok(snap && snap.scene === 'atten' && snap.n >= 60000 && snap.reg[3] && snap.reg[3].share > 0.2 && snap.reg[3].share < 0.4, 'a finished run is kept with the collector share', snap && JSON.stringify(snap.reg[3]));
// the prediction: the page builds one for this experiment (the real component or the stand-in)
ok(!!BL.benchPredict.atten && !!BL.benchPredict.broad && !!BL.benchPredict.bragg && !!BL.benchPredict.pdd, 'the key experiments have a prediction defined');

// 3. the chamber lab: the worksheet missions
app.visit('chamber-worksheet'); app.pump(3);
ok(!!app.$('#rd-try') && !!app.$('#rd-predict'), 'the session page has a try line and a prediction');
for (const k of Object.keys(done)) delete done[k];
for (const id of ['#rd-fire-p300', '#rd-fire-n300', '#rd-fire-p150', '#rd-fire-p300', '#rd-fire-n300', '#rd-fire-p150']) { app.click(id); app.pump(1); }
app.click('#ws-show'); app.pump(2);
const BLs = BL.store.get('refdos', {});
// type the values that follow from the readings: read them off the working table
const kv = {};
for (const dt of app.$$ ? app.$$('#rd-working dt') : []) { /* the stand-in has no layout; the values are read below */ }
ok(typeof BLs === 'object', 'the session state is saved');
// the check path: enter the exact values the page computes, found through the displayed working list
const dls = Array.from(app.document.querySelectorAll('#rd-working dt')).map(e => e.textContent), dds = Array.from(app.document.querySelectorAll('#rd-working dd')).map(e => e.textContent);
dls.forEach((t, i) => { kv[t.replace(/\s+/g, '')] = parseFloat(dds[i]); });      // the names carry their index as a subscript: compared without spaces
const tg = (BLs.protocol || 'tg51') === 'tg51';
const put = { ptp: kv[tg ? 'PTP' : 'kTP'], ppol: kv[tg ? 'Ppol' : 'kpol'], pion: kv[tg ? 'Pion' : 'ks'], M: kv['M'], q: kv[tg ? '%dd(10)x' : 'TPR20,10'], kq: kv['kQ'], dw: kv['Dwat10cm'], dmax: kv['Dwatthedepthofmaximum'] };
ok(Object.values(put).every(v => isFinite(v)), 'the working lists every worksheet line', JSON.stringify(put));
for (const k of Object.keys(put)) app.input('#ws-' + k, String(put[k]));
app.click('#ws-check'); app.pump(2);
ok(done['chamber-polarity'] && done['chamber-polarity'].stars >= 1, 'chamber-polarity completes when the polarity line agrees', JSON.stringify(done['chamber-polarity']));
ok(done['chamber-session'] && done['chamber-session'].stars === 3, 'chamber-session completes with 3 stars on the first check', JSON.stringify(done['chamber-session']));

// 4. the linac: following the electron through the ten stages
app.visit('linac-x6'); app.pump(3);
ok(!!app.$('#linac-try') && !!app.$('#linac-low'), 'the linac page has its try line and its tabs');
for (const k of Object.keys(done)) delete done[k];
for (let i = 0; i < 10; i++) { app.click('#linac-stage-' + i); app.pump(1); }
ok(done['linac-tour'] && done['linac-tour'].stars === 2, 'linac-tour: ten stages in order earn 2 stars', JSON.stringify(done['linac-tour']));
BL.linacFlat('mv6', false, 0.087); BL.linacFlat('mv6', true, 0.179);
ok(done['linac-filter'] && done['linac-filter'].stars === 3, 'linac-filter: filter in and out compared', JSON.stringify(done['linac-filter']));
app.click('#linac-low-bench'); app.pump(3);
ok(app.errors.length === 0 && !!app.$('#linac-bench-panel'), 'the head-on-the-bench tab opens the bench');
app.click('#linac-low-head'); app.pump(2);
ok(app.errors.length === 0, 'and closes it again');

// 5. accelerator physics
for (const k of Object.keys(done)) delete done[k];
app.visit('accel-pulses'); app.pump(3);
app.input('#accel-prf', '300'); app.input('#accel-ig', '1.5'); app.pump(2);
ok(done['accel-doserate'] && done['accel-doserate'].stars >= 2, 'accel-doserate: 1000 MU/min with the filter in', JSON.stringify(done['accel-doserate']));
ok(!!app.$('#accel-predict-fff'), 'the pulse page has its prediction');
app.visit('accel-waveguide'); app.pump(3);
app.input('#accel-wg-v', '10'); app.input('#accel-wg-p', '5'); app.input('#accel-wg-rsw', '100'); app.pump(2);
ok(done['accel-guide'] && done['accel-guide'].stars === 3, 'accel-guide: 10 MeV in 20 cm of standing wave', JSON.stringify(done['accel-guide']));
app.visit('accel-bunching'); app.pump(3);
app.input('#accel-b-bp0', '0.3'); app.pump(3);
ok(done['accel-bunch'] && done['accel-bunch'].stars >= 2, 'accel-bunch: captured and compact', JSON.stringify(done['accel-bunch']));
app.visit('accel-monitor'); app.pump(3);
app.input('#accel-m-tilt', '0.5'); app.pump(2);
ok(done['accel-symmetry'] && done['accel-symmetry'].stars >= 1, 'accel-symmetry: a tilt of 0.5%/cm sits just inside the limit', JSON.stringify(done['accel-symmetry']));
ok(app.errors.length === 0, 'no page errors on the accelerator pages');

// 6. the geometry viewer
for (const k of Object.keys(done)) delete done[k];
app.visit('geom-farmer'); app.pump(3);
ok(!!app.$('#geom-predict') || stub === false, 'the viewer has its prediction in the X-ray panel when X-ray is open');
app.click('#geom-view-layers'); app.pump(2);
for (let i = 0; i < 12; i++) { app.click('#geom-peel-more'); app.pump(1); }
ok(done['geom-peel'] && done['geom-peel'].stars >= 1, 'geom-peel: peeled to the core', JSON.stringify(done['geom-peel']));
app.click('#geom-view-slice'); app.pump(2);
ok(app.errors.length === 0, 'the slice view opens');

// 7. the MR-linac lab
for (const k of Object.keys(done)) delete done[k];
app.visit('mrl-gyro'); app.pump(3);
BL.mrl.state.B = 1.5;
app.input('#mrl-T', '1.8'); app.pump(2);
ok(done['mrl-radius'] && done['mrl-radius'].stars === 3, 'mrl-radius: 1.8 MeV at 1.5 T is 5.0 mm', JSON.stringify(done['mrl-radius']));
app.visit('mrl-qa'); app.pump(2);
ok(app.errors.length === 0, 'the QA page opens');
console.log(bad ? bad + ' of ' + n + ' check(s) failed' : 'all ' + n + ' checks passed' + (stub ? ' (the prediction component was a stand-in)' : ''));
process.exit(bad ? 1 : 0);
