// Regression digests after the independently audited D-20 attenuation correction.
import { boot } from '../../../../tools/dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/kv.js'], quiet: true }), BL = app.BL;
if (app.errors.length) throw new Error(JSON.stringify(app.errors));
const sig = pts => { const s = JSON.stringify(pts.map(p => p.map(v => typeof v === 'number' && isFinite(v) ? Number(v.toPrecision(8)) : 'gap'))); let a = 2166136261; for (const ch of s) { a ^= ch.charCodeAt(0); a = Math.imul(a, 16777619) >>> 0; } return pts.length + ':' + a.toString(16); };
let got = {}; const set0 = BL.Chart.prototype.set, all = {};
BL.Chart.prototype.set = function(s) { for (const q of s?.series || []) if (q.pts?.length) got[(s.label || '?') + ' | ' + q.name] = sig(q.pts); return set0.apply(this, arguments); };
for (const r of ['kv', 'kv-spectrum', 'kv-hvl', 'kv-bone', 'kv-lead']) { got = {}; for (const x of [r].concat(({ 'kv-bone': 'kv-lead', 'kv-lead': 'kv-bone' })[r] || [])) { BL.store.reset(); app.visit(x); app.pump(4); } all[r] = got; }
console.log(JSON.stringify(all, null, 2));
