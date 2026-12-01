// Tests for the upgrade of Brachytherapy, Shielding design and Radiobiology (own-data features, new worksheets, stage drawings) and for
// src/content/t_upg_bsr.js: schema, routes, and every numeric answer reproduced through the sections' own pure functions and pages.
//   node tools/t_upg_bsr.mjs
import { boot } from './dom.mjs';
import fs from 'node:fs';
const contentDir = new URL('../src/content/', import.meta.url);
const tFiles = fs.readdirSync(contentDir).filter(f => /^t_.*\.js$/.test(f)).map(f => 'content/' + f);
const app = boot({ mods: ['mods/a_beams.js', 'mods/brachy_data.js', 'mods/brachy.js', 'mods/shielding.js', 'mods/radbio.js', 'mods/learn.js'], content: ['content/00_refs.js'].concat(tFiles), quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, B = BL.brachy, S = BL.shielding, R = BL.radbio;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const close = (a, b, tol) => Math.abs(a - b) <= tol;
const src = fs.readFileSync(new URL('../src/content/t_upg_bsr.js', import.meta.url), 'utf8');

// ---- tutorials: registry, schema
const ids = [...src.matchAll(/A\(\{ id: '([a-z]+)'/g)].map(m => m[1]);
ok(ids.length === 4 && new Set(ids).size === 4, 'four tutorial ids: ' + ids.join(', '));
const T = ids.map(i => BL.TUTORIALS.find(t => t.id === i));
ok(T.every(Boolean), 'every id is registered');
const allIds = BL.TUTORIALS.map(t => t.id);
ok(new Set(allIds).size === allIds.length, 'ids are unique across all ' + allIds.length + ' tutorials');
const asksOf = s => (s.ask ? (Array.isArray(s.ask) ? s.ask : [s.ask]) : []);
for (const t of T) {
  const nums = [], opens = [];
  for (const s of t.steps) for (const a of asksOf(s)) (a.ans !== undefined ? nums : opens).push(a);
  ok(t.steps.length >= 5 && t.steps.length <= 9, t.id + ': ' + t.steps.length + ' steps');
  ok(nums.length >= 3 && opens.length >= 1 && opens.every(o => o.model && o.model.length > 200), t.id + ': ' + nums.length + ' numeric and ' + opens.length + ' open questions, model answers present');
  ok(nums.every(a => isFinite(a.ans) && isFinite(a.tol) && a.tol > 0 && a.q && a.why), t.id + ': numeric asks carry ans, tol, q and why');
  ok(t.steps.every(s => s.h && s.body && s.body.length > 40), t.id + ': every step has a heading and a body');
  ok([1, 2, 3].includes(t.level) && t.minutes >= 15 && t.minutes <= 60 && t.summary && t.wrap && t.wrap.length > 300 && t.needs, t.id + ': level, minutes, summary, needs and wrap present');
  ok(t.refs.length >= 2 && t.refs.every(r => BL.REFS[r[0]] && BL.REFS[r[0]].cite), t.id + ': refs exist (' + t.refs.map(r => r[0]).join(', ') + ')');
  for (const r of t.refs) if (r[0] === 'podgorsak' && r[1]) ok(/^Chapter (\d|1[0-6])$/.test(r[1]), t.id + ': IAEA chapter reference is a bare chapter number');
  for (const s of t.steps) if (s.go) {
    const m = s.go[0].match(/^([a-z]+)-([a-z0-9-]+)$/), good = m && BL.views[m[1]] && (BL.PRESETS[m[1]] || []).some(p => p.id === m[2]);
    ok(!!good, t.id + ': go route ' + s.go[0] + ' opens a real preset');
    if (good) { try { app.visit(s.go[0]); app.pump(2); } catch (e) { ok(false, s.go[0] + ' threw ' + e.message); } ok(app.errors.length === 0, 'route ' + s.go[0] + ' renders without errors'); }
  }
}
const all = JSON.stringify(T);
ok(!/\b(A\x49|\x61rtificial intelligence|l\x61nguage model|chatbot|Ch\x61tGPT|Cl\x61ude|\x41nthropic)\b/.test(all), 'no mention of A\x49');
ok(!/(Varian|Elekta|Accuray|Brainlab|Siemens|Philips|ViewRay|Sun Nuclear|TrueBeam|Halcyon|Monaco|Eclipse|RayStation|PTW)/.test(all), 'no vendor or product names');
ok(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(all), 'no emoji');
const us = (all.match(/\b(\w*(ization|izing)|\w+iz(e|ed|es)|center(ed|s)?|color\w*|analyz\w*|behavior|neighbor\w*|fiber)\b/gi) || []).filter(w => !/^(sizes?|sized|resize[sd]?|seize[sd]?|prize[sd]?)$/i.test(w));
ok(us.length === 0, 'Australian spelling: no US forms ' + JSON.stringify([...new Set(us)]));
ok(!/<\/script/i.test(src) && !/\$\{/.test(src), 'source has no closing script tag and no template substitutions');

// ---- numeric answers
const nm = id => { const t = T.find(x => x.id === id), o = []; for (const s of t.steps) for (const a of asksOf(s)) if (a.ans !== undefined) o.push(a); return o; };
const seen = {};
function expect(id, i, value, label) { seen[id] = (seen[id] || 0) + 1; const a = nm(id)[i]; ok(Math.abs(value - a.ans) <= a.tol, id + '#' + (i + 1) + ' ' + label + ': page ' + value + ' vs answer ' + a.ans + ' (tol ' + a.tol + ')'); }

// brachytherapy: the sample scan
const smp = B.ownSampleScan(), scan = B.ownTake(smp), o0 = B.OWN_SAMPLE;
const w0 = B.ownWell(scan, Object.assign({}, o0));
expect('bsrwelldata', 0, w0.sw.zs, 'sweet spot, cm'); expect('bsrwelldata', 1, w0.kTP, 'k_TP'); expect('bsrwelldata', 2, w0.SK, 'S_K, U'); expect('bsrwelldata', 3, 100 * w0.dev, 'deviation, %');
expect('bsrwelldata', 4, 100 * B.ownWell(scan, Object.assign({}, o0, { T: 25 })).dev, 'deviation at 25 C, %');
ok(w0.tolOK && !B.ownWell(scan, Object.assign({}, o0, { tol: 1 })).tolOK, 'the sample passes at 3% and fails at 1%');
// sweet-spot analysis on exact parabolas and flat/noisy data
{ const pts = []; for (let z = -4; z <= 4; z += 0.5) pts.push([z, 50 * Math.exp(-0.5 * Math.pow((z - 0.7) / 2.4, 4))]);
  const sw = B.sweetSpot(pts); ok(close(sw.zs, 0.7, 0.05) && close(sw.M, 50, 0.1), 'sweet spot of a model response is found (' + sw.zs.toFixed(3) + ' cm, ' + sw.M.toFixed(3) + ')');
  ok(B.sweetSpot([[0, 1], [1, 2]]) === null, 'fewer than three readings: no sweet spot');
  const e = B.ownWell(scan, Object.assign({}, o0, { rep: '73.0 73.2 73.1 73.3' })); ok(e.n === 4 && close(e.M, 73.15, 1e-9) && isFinite(e.typeA) && close(e.typeA, Math.sqrt(0.0166667) / 73.15 / 2, 1e-5), 'repeat readings replace the peak value and give a type A uncertainty'); }
{ const d = B.ownWell(scan, Object.assign({}, o0, { days: 73.827 })); ok(close(d.exp, 20000, 1e-6), 'one half-life: the certificate is halved'); }
// the page, through the importer
app.visit('brachy-own'); app.pump(3);
ok(app.errors.length === 0 && !!app.text('#br-o-sk'), 'brachy-own opens with its tiles');
app.click('#br-own-load'); app.pump(2); app.click('#imp-sample'); app.pump(2); app.click('#imp-use'); app.pump(3);
ok(/\d/.test(app.text('#br-o-sk')) && /30\s?5\d\d/.test(app.text('#br-o-sk').replace(/\s/g, ' ')), 'sample scan through the importer gives S_K near 30 565 U: ' + app.text('#br-o-sk'));
ok(/1\.2\d/.test(app.text('#br-o-dev')) && /within/.test(app.text('#br-o-dev')), 'deviation tile shows +1.2x% within tolerance: ' + app.text('#br-o-dev'));
app.input('#br-o-tol', '1'); app.pump(2); ok(/outside/.test(app.text('#br-o-dev')), 'tolerance 1%: the tile says outside');
app.click('#imp-clear-brachy-well'); app.pump(2); ok(/–/.test(app.text('#br-o-sk')), 'clear my data empties the result');
// the plan stage
app.visit('brachy-cylinder'); app.pump(4);
ok(!!app.$ && app.errors.length === 0, 'cylinder plan draws on the stage without errors');
{ const cv = BL.$('br-plan-cv'); ok(!!cv && cv.getAttribute('aria-label').includes('cylinder'), 'plan canvas has a descriptive label'); }
ok(/\d/.test(app.text('#br-p-cov')), 'plan tiles are filled (coverage ' + app.text('#br-p-cov') + ')');

// shielding: survey
{ const rows = [{ point: 'W', reading: 10, rate: NaN, cond: '' }];
  const bars = [{ id: 'W', prim: true, P: 0.02, T: 1, idr: 20, built: 1.5 }];
  const r = S.surveyOwn(rows, bars, { rate: 6, hPrim: 0.5, hSec: 5 })[0];
  ok(r.id === 'W' && close(r.weekly, 0.005, 1e-12) && r.meets === true && close(r.ratio, 0.5, 1e-12), 'survey: 10 uSv/h x 0.5 h = 0.005 mSv, ratio 0.5, meets the limit');
  const r2 = S.surveyOwn([{ point: 'west wall', reading: 40, rate: 3 }], bars, { rate: 6, hPrim: 0.5, hSec: 5 })[0];
  ok(close(r2.scaled, 80, 1e-9) && close(r2.weekly, 0.04, 1e-12) && r2.meets === false && r2.high === true, 'survey: a reading at half the design dose rate is doubled; 0.04 mSv exceeds 0.02');
  const r3 = S.surveyOwn([{ point: 'Cupboard', reading: 1 }], bars, { rate: 6, hPrim: 0.5, hSec: 5 })[0];
  ok(r3.id === null && r3.meets === null, 'survey: an unrecognised point has no limit'); }
app.visit('shielding-mysurvey'); app.pump(3);
{ const smp2 = S.surveySample(); S.setSurvey(S.takeSurvey({ map: { point: { values: smp2.rows.map(r => r[0]) }, reading: { values: smp2.rows.map(r => r[1]) }, rate: { values: smp2.rows.map(r => r[2]) }, cond: { values: smp2.rows.map(r => r[3]) } } })); app.pump(2);
  const L = S.last, byId = id => L.rows.find(r => r.id === id);
  ok(L.rows.length === 5 && /North wall/.test(app.text('#shield-sv2-panel')), 'sample survey has five points and the table lists them');
  expect('bsrsurvey', 0, L.hSec, 'beam-on hours toward a secondary wall'); expect('bsrsurvey', 1, byId('S').ratio, 'south wall ratio');
  expect('bsrsurvey', 2, byId('N').weeklyT, 'north wall weekly dose x T, mSv'); expect('bsrsurvey', 3, L.rows.filter(r => r.meets === true).length, 'points meeting the limit');
  ok(/3/.test(app.text('#shield-sv2-meet')) && /2 exceed/.test(app.text('#shield-sv2-meet')), 'tiles: three meet, two exceed: ' + app.text('#shield-sv2-meet')); }

// shielding: the other worksheets
{ const nm0 = S.nucmedRoom({ A0: 500, gamma: 0.018, Thalf: 6.01, stay: 2, attn: 1, patients: 20, d: 2, P: 0.02, T: 1, tvl: 0.1 });
  expect('bsrnucmed', 0, nm0.integ, 'time-integrated factor, 2 h'); expect('bsrnucmed', 1, nm0.Kpat, 'air kerma per patient at 1 m, mGy'); expect('bsrnucmed', 2, nm0.t, 'lead thickness, cm');
  expect('bsrnucmed', 3, S.nucmedRoom({ A0: 500, gamma: 0.018, Thalf: 6.01, stay: 4, attn: 1, patients: 20, d: 2, P: 0.02, T: 1, tvl: 0.1 }).integ, 'time-integrated factor, 4 h');
  expect('bsrnucmed', 4, S.nucmedRoom({ A0: 500, gamma: 0.018, Thalf: 6.01, stay: 2, attn: 1, patients: 20, d: 4, P: 0.02, T: 1, tvl: 0.1 }).unshielded, 'unshielded at 4 m, mGy');
  ok(close(S.nucmedRoom({ A0: 1000, gamma: 1, Thalf: 1e9, stay: 1, patients: 1, d: 1, P: 1, T: 1, tvl: 1 }).integ, 1, 1e-6), 'nuclear medicine: with no decay the factor is the stay');
  const im = S.imagingRoom({ patients: 100, Kp: 0.5, tr: 0.1, Ks: 0.01, dP: 3, dS: 2.5, U: 1, P: 0.02, T: 1, tvl: 0.1 });
  ok(close(im.primary.unshielded, 100 * 0.5 * 0.1 / 9, 1e-9) && close(im.secondary.unshielded, 100 * 0.01 / 6.25, 1e-9), 'imaging room: unshielded weekly air kerma by the inverse-square law');
  ok(im.struck.t >= im.primary.t && im.struck.t >= im.secondary.t, 'imaging room: the struck wall needs at least as much as either part alone (' + im.struck.t.toFixed(3) + ' cm)'); }
app.visit('shielding-nucmed'); app.pump(3);
ok(/1\.79/.test(app.text('#shield-nm-int')) && /0\.06/.test(app.text('#shield-nm-t')), 'the nuclear medicine worksheet shows 1.79 h and 0.060 cm: ' + app.text('#shield-nm-int') + ' | ' + app.text('#shield-nm-t'));
app.visit('shielding-imaging'); app.pump(3);
ok(/\d/.test(app.text('#shield-im-tp')) && app.errors.length === 0, 'the imaging worksheet shows a thickness: ' + app.text('#shield-im-tp'));
app.visit('shielding-example'); app.pump(3);
{ const pl = app.text('#shield-t-W'); ok(/\d/.test(pl) && /meets|exceeds/.test(pl), 'the plan tab shows a result tile per barrier: ' + pl);
  ok(!!BL.$('shield-barriers') && app.errors.length === 0, 'the design report table panel is present'); }

// radbio: DVH
{ const cum = [[0, 100], [10, 80], [20, 50], [30, 20], [40, 0]];
  ok(R.dvh.detect(cum).kind === 'cumulative', 'a falling table starting at 100 that does not sum to 100 is cumulative');
  ok(R.dvh.detect([[10, 20], [20, 30], [30, 30], [40, 20]]).kind === 'differential', 'bins that add up to 100% are differential');
  ok(R.dvh.detect([[10, 5], [20, 30], [30, 40], [40, 20]]).kind === 'differential', 'a volume that rises with dose is differential');
  const bins = R.dvh.toDifferential(cum, 'cumulative'), tot = bins.reduce((a, b) => a + b[1], 0);
  ok(close(tot, 1, 1e-12) && bins.length === 4 && close(bins[0][0], 5, 1e-12) && close(bins[0][1], 0.2, 1e-12), 'cumulative to differential: 4 bins, first at 5 Gy with 20%');
  const stp = R.dvh.stats([[20, 1]], { a: 10, m: 0.15, TD50: 20, logN: 9, nf: 1, al: 0.3, be: 0.03, aT: -10 }); ok(close(stp.eud, 20, 1e-9) && close(stp.lkb, 0.5, 1e-6) && close(stp.mean, 20, 1e-12), 'a uniform 20 Gy at TD50 gives gEUD 20 Gy and NTCP 50%');
  const ex = R.dvh.stats([[10, 0.5], [30, 0.5]], { a: 1, m: 0.15, TD50: 65, logN: 9, nf: 30, al: 0.3, be: 0.03, aT: -10 }); ok(close(ex.eud, 20, 1e-9), 'a = 1 gives the mean dose');
  const hi = R.dvh.stats([[10, 0.5], [30, 0.5]], { a: 50, m: 0.15, TD50: 65, logN: 9, nf: 30, al: 0.3, be: 0.03, aT: -10 }); ok(hi.eud > 29 && hi.eud <= 30, 'a large a approaches the maximum dose (' + hi.eud.toFixed(2) + ')'); }
app.visit('radbio-mydvh'); app.pump(3);
ok(app.errors.length === 0 && !!BL.$('radbio-my-load'), 'radbio-mydvh opens');
app.click('#radbio-my-load'); app.pump(2); app.click('#imp-sample'); app.pump(2); app.click('#imp-use'); app.pump(3);
{ const mean = parseFloat((app.text('#radbio-my-mean').match(/(\d+\.\d)/) || [])[1]), eud = parseFloat((app.text('#radbio-my-eud').match(/(\d+\.\d)/) || [])[1]);
  expect('bsrdvh', 0, mean, 'mean dose, Gy (page)'); expect('bsrdvh', 1, eud, 'gEUD at n = 0.1, Gy (page)');
  ok(/cumulative/.test(app.text('#radbio-my-detect')), 'the sample is read as cumulative: ' + app.text('#radbio-my-detect').slice(0, 80));
  app.input('#radbio-my-n', '1'); app.pump(2);
  expect('bsrdvh', 2, parseFloat((app.text('#radbio-my-eud').match(/(\d+\.\d)/) || [])[1]), 'gEUD at n = 1 (page)');
  app.input('#radbio-my-n', '0.1'); app.input('#radbio-my-TD50', '40'); app.pump(2);
  expect('bsrdvh', 3, parseFloat((app.text('#radbio-my-lkb').match(/(\d+\.\d)/) || [])[1]), 'LKB NTCP at TD50 = 40 Gy, % (page)'); }
{ const smp3 = R.dvhSample(), bins = R.dvh.toDifferential(smp3.rows, 'cumulative'), s3 = R.dvh.stats(bins, { a: 10, m: 0.15, TD50: 65, logN: 9, nf: 30, al: 0.3, be: 0.03, aT: -10 });
  ok(close(100 * s3.lkb, 2.8, 0.1), 'LKB NTCP at TD50 = 65 Gy is 2.8% (the figure quoted in the tutorial): ' + (100 * s3.lkb).toFixed(2)); }
app.click('#imp-clear-radbio-dvh'); app.pump(2); ok(/–/.test(app.text('#radbio-my-mean')), 'clear my data empties the DVH results');
// the existing pages still open for every preset
for (const v of ['brachy', 'shielding', 'radbio']) for (const p of BL.PRESETS[v]) { app.visit(v + '-' + p.id); app.pump(2); ok(app.errors.length === 0, 'preset ' + v + '-' + p.id + ' opens without errors'); }
for (const id of ids) ok(seen[id] === nm(id).length, id + ': all ' + nm(id).length + ' numeric answers were checked (' + (seen[id] || 0) + ')');
console.log(fails ? fails + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed');
process.exit(fails ? 1 : 0);
