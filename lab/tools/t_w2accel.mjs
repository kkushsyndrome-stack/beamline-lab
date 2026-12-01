// Tests for src/content/t_w2accel.js: schema, unique ids, and every numeric answer reproduced through BL.accel and the page.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/accel.js'], content: 'all', quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, A = BL.accel;
let fails = 0;
const ok = (n, c, i) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + n + (i !== undefined ? '   ' + i : '')); };
const T = BL.TUTORIALS.filter(t => /^w2acc/.test(t.id));
ok('three tutorials with the w2acc prefix', T.length === 3, T.map(t => t.id).join(', '));
const all = BL.TUTORIALS.map(t => t.id); ok('tutorial ids are unique', new Set(all).size === all.length);
const presets = new Set((BL.PRESETS.accel || []).map(p => p.id));
let bad = 0, asks = 0;
for (const t of T) for (const s of t.steps) {
  if (s.go && !presets.has(s.go[0].replace(/^accel-/, ''))) { bad++; console.log('     bad go-link', s.go[0]); }
  for (const a of [].concat(s.ask || [])) { asks++; if (a.ans === undefined && !a.model) bad++; }
}
ok('go-links name accel presets; every question has an answer or model', bad === 0, asks + ' questions');
const R = {};
R['w2accradius:0'] = A.bendRadius(6, 0.5) * 100; R['w2accradius:1a'] = A.bendRadius(18, 0.5) * 100; R['w2accradius:1b'] = A.pcOf(18) / (299.792458 * A.bendRadius(6, 0.5));
R['w2acclength:0a'] = A.lengthFor(6, 70, 2, 'sw') * 100; R['w2acclength:0b'] = A.lengthFor(6, 40, 2, 'tw', 1.26) * 100; R['w2acclength:1'] = R['w2acclength:0b'] / R['w2acclength:0a'];
R['w2accafc:0'] = (2998e6 - A.resFreq(2998e6, 4)) / 1e3; R['w2accafc:1'] = 100 * A.resp(A.resFreq(2998e6, 4) - 2998e6, 2998e6, 6000);
const want = [['w2accradius:0', 4.33, 0.03], ['w2accradius:1a', 12.34, 0.1], ['w2accradius:1b', 1.425, 0.015], ['w2acclength:0a', 25.7, 0.3], ['w2acclength:0b', 55.2, 0.6], ['w2acclength:1', 2.15, 0.03], ['w2accafc:0', 198, 3], ['w2accafc:1', 61.5, 1]];
for (const [k, v, tol] of want) ok('answer ' + k + ' = ' + v, Math.abs(R[k] - v) <= tol, R[k].toFixed(4));
for (const p of ['bending', 'waveguide', 'rfsources']) { const e0 = app.errors.length; app.visit('accel-' + p); app.pump(5); ok('page opens: accel-' + p, app.errors.length === e0 && !!app.document.getElementById('accel')); }
console.log(fails ? fails + ' failed' : 'all checks passed');
process.exit(fails ? 1 : 0);
