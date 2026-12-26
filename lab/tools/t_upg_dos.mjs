// Tests for src/content/t_upg_dos.js (reference dosimetry, monitor units, small fields, kilovoltage: own-data tutorials): schema, routes, and every
// numeric answer reproduced through the sections' own pure functions.   node tools/t_upg_dos.mjs
import { boot } from './dom.mjs';
import fs from 'node:fs';
const contentDir = new URL('../src/content/', import.meta.url);
const tFiles = fs.readdirSync(contentDir).filter(f => /^t_.*\.js$/.test(f)).map(f => 'content/' + f);
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/dosimetry.js', 'mods/mucalc.js', 'mods/small.js', 'mods/kv.js', 'mods/learn.js'], content: ['content/00_refs.js'].concat(tFiles), quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, D = BL.dosimetry, C = BL.mucalc, SM = BL.small, K = BL.kv;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const close = (a, b, tol) => Math.abs(a - b) <= tol;
const src = fs.readFileSync(new URL('../src/content/t_upg_dos.js', import.meta.url), 'utf8');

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
  ok((t.refs || []).every(r => BL.REFS[r[0]]), t.id + ': every reference key is registered');
  for (const s of t.steps) if (s.go) {
    const [route] = s.go, view = route.split('-')[0], pre = route.split('-').slice(1).join('-');
    ok(!!BL.views[view] && (!pre || (BL.PRESETS[view] || []).some(p => p.id === pre) || /^(hvl|databook)$/.test(pre)), t.id + ': link #' + route + ' goes to a page' + (pre ? ' and a preset' : ''));
  }
}
const ans = (id, i) => { const t = BL.TUTORIALS.find(x => x.id === id); const a = []; for (const s of t.steps) for (const k of asksOf(s)) if (k.ans !== undefined) a.push(k); return a[i]; };
const chk = (id, i, value, label) => { const a = ans(id, i); ok(close(value, a.ans, a.tol), id + ' answer ' + i + ' (' + label + '): page value ' + +value.toPrecision(5) + ' against ' + a.ans + ' +- ' + a.tol); };

// ---- upgdosown
{
  const I = D.ownSample('trs398', 'photon'), R = D.ownSheet(I);
  chk('upgdosown', 0, I.T, 'water temperature'); chk('upgdosown', 1, R.N.ktp, 'k_TP'); chk('upgdosown', 2, R.N.kpol, 'k_pol'); chk('upgdosown', 3, R.N.ks, 'k_s'); chk('upgdosown', 4, R.N.kq, 'k_Q'); chk('upgdosown', 5, R.N.out, 'dose per MU at dmax');
  ok(close(I.P, 102.34, 0.001) && close(I.pddz, 66.2, 0.001) && close(R.N.Dz, 0.6529, 5e-4), 'upgdosown: the quoted pressure, PDD and dose at 10 cm are those of the example');
  const S = D.makeSession({ protocol: 'trs398', radiation: 'photon', beam: 'x6', seed: 398, mode: 'study', refSetup: true }); ok(close(D.target(S), 0.9875, 5e-4), 'upgdosown: the quoted hidden output of session 398 is 0.9875 (' + D.target(S).toFixed(4) + ')');
}
// ---- upgmuown
{
  const o = { model: 'x6', norm: 'TMR', d: 10, fx: 10, fy: 15, D: 200 };
  chk('upgmuown', 0, C.eqSquare(10, 15), 'equivalent square'); const base = C.muSAD(o); chk('upgmuown', 1, base.mu, 'model MU');
  C.setMine(C.sampleMine('x6', 'TMR').rows, C.sampleFactors('x6').rows, 'TMR', 'sample');
  const a = C.muSAD(Object.assign({ mine: C.mine.book }, o)); chk('upgmuown', 2, a.mu, 'MU with your data'); chk('upgmuown', 3, 100 * (a.mu / base.mu - 1), 'difference, per cent');
  const f = k => base.factors.find(x => x.sym === k).val; ok(close(f("D′0"), 1.0283, 5e-5) && close(f('Sc'), 1.01, 5e-5) && close(f('Sp'), 1.002, 5e-5) && close(f('TMR'), 0.784, 5e-5) && close(base.rate, 0.8159, 5e-5), 'upgmuown: the factors quoted for the model are the page\'s');
  C.clearMine();
}
// ---- upgsmallown
{
  const smp = SM.ownSample('x6'), names = Array.from(new Set(smp.rows.map(r => r[0])));
  const res = { name: 'sample', rows: smp.rows, map: { det: { values: smp.rows.map(r => r[0]) }, field: { values: smp.rows.map(r => r[1]) }, val: { values: smp.rows.map(r => r[2]) } } };
  SM.ownIngest(res, false); ok(SM.own.chamber === names[0] && SM.own.ref === 10 && SM.own.int === 4, 'upgsmallown: after loading the sample the chamber, reference and intermediate fields are the ones the steps use');
  const o = SM.ownOutput({ rows: SM.own.rows, classOf: SM.own.classOf, chamber: SM.own.chamber, int: SM.own.int, ref: SM.own.ref, beam: 'x6' });
  const row = (nm, s) => o.detectors.find(d => d.name === nm).rows.find(r => r.s === s);
  chk('upgsmallown', 0, row(names[0], 0.6).direct, 'chamber plain ratio'); chk('upgsmallown', 1, row(names[0], 0.6).directVol, 'chamber after volume averaging'); chk('upgsmallown', 2, row(names[0], 0.6).model, 'model 0.6 cm'); chk('upgsmallown', 3, row('Unshielded diode', 1).chainVol, 'diode daisy-chain at 1 cm');
  ok(close(row(names[0], 0.6).diff, -2.6, 0.1) && close(row('Unshielded diode', 1).model, 0.762, 5e-4), 'upgsmallown: the quoted 2.6% shortfall and 0.762 model value are the page\'s');
  SM.ownClear();
}
// ---- upgkvown
{
  const spec = K.qBeam('k100').beam, r = K.ownHVL({ rows: K.ownHVLSample(spec, 'aluminium').rows, material: 'aluminium', spec: spec });
  chk('upgkvown', 0, r.hvl1, 'HVL1'); chk('upgkvown', 1, r.hvl2, 'HVL2'); chk('upgkvown', 2, r.hc, 'homogeneity coefficient');
  ok(close(r.truth.hvl1, 2.08, 0.005) && close(r.t25, 5.8, 0.02) && close(r.truth.hc, 0.562, 0.002), 'upgkvown: the quoted model HVL1, quarter-value thickness and model coefficient are the page\'s');
  const sc = K.scenario('air', 'k70', 1), t = K.ownTG61({ qid: 'k70', NK: sc.NK, T: sc.T, P: sc.P, Pu: 'kPa', T0: sc.T0, P0: sc.P0, readings: sc.readings.join(', '), V1: sc.V1, V2: sc.V2, Mneg: sc.Mneg, M2: sc.M2, pst: 1 });
  chk('upgkvown', 3, t.N.kTP, 'k_TP'); chk('upgkvown', 4, t.N.kion, 'k_ion'); chk('upgkvown', 5, t.N.D0, 'dose rate at the surface');
  ok(close(sc.T, 23.7, 0.05) && close(sc.P, 100.4, 0.05) && close(sc.NK, 45.21, 0.01) && close(t.N.Mcorr, 75.77, 0.02), 'upgkvown: the room, N_K and corrected reading quoted are the example\'s');
}
console.log(fails ? fails + ' of ' + n + ' FAILED' : 'all ' + n + ' checks passed');
process.exit(fails ? 1 : 0);
