// Re-run current application coefficient and caller measurements, without network access.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { boot } from '../../../../tools/dom.mjs';
const here = new URL('./', import.meta.url), lab = new URL('../../../../', import.meta.url);
const read = p => fs.readFileSync(new URL(p, here), 'utf8');
const fixture = JSON.parse(read('reference.json')), before = JSON.parse(read('caller-before.json'));
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/kv.js', 'mods/xray_data.js', 'mods/xray.js'], quiet: true }), X = app.BL.xray;
const worst = (rows, key) => rows.reduce((a, b) => Math.abs(a[key]) > Math.abs(b[key]) ? a : b);
const coefficients = {};
for (const [key, d] of Object.entries(fixture.materials)) {
  const m = X.mat(key), rows = d.held.map(([E, mu, en]) => ({ keV: E * 1000, totalPercent: 100 * (m.mu(E * 1000) / mu - 1), modeledEnPercent: 100 * (m.en(E * 1000) / en - 1) }));
  coefficients[key] = { count: rows.length, worstTotal: worst(rows, 'totalPercent'), worstModeledEn: worst(rows, 'modeledEnPercent'), totalOverOnePercent: rows.filter(r => Math.abs(r.totalPercent) > 1).length, modeledEnOverOnePercent: rows.filter(r => Math.abs(r.modeledEnPercent) > 1).length };
}
const callers = { mammo: {}, detectors: {} }, changes = { mammo: {}, detectors: {} };
for (const c of X.MAMMO_COMBOS) {
  const cfg = { ...X.MCFG, combo: c.id, kvp: c.kvp }, b = X.mammoBeam(cfg), m = X.mammo(cfg);
  callers.mammo[c.id] = { mean: X.meanEnergy(b), hvl: X.hvlAl(b).hvl1, kerma: X.kermaPerMAs(b), dgn: X.dgn(b, 4.5, .5), mgd: m.mgd, receiver: m.recvPerMAs };
  changes.mammo[c.id] = Object.fromEntries(Object.entries(callers.mammo[c.id]).map(([key, value]) => [key, 100 * (value / before.mammo[c.id][key] - 1)]));
}
for (const d of Object.values(X.DETECTORS)) {
  callers.detectors[d.id] = [12.25, 24.49, 34.64, 44.72, 69.28, 122.5].map(E => ({ E, absorb: X.absorb(d, d.cw, E) }));
  changes.detectors[d.id] = callers.detectors[d.id].map((r, i) => ({ keV: r.E, absolute: r.absorb - before.detectors[d.id][i].absorb, percent: 100 * (r.absorb / before.detectors[d.id][i].absorb - 1) }));
}
const hashes = Object.fromEntries(['src/engine.js', 'src/mods/xray.js', 'src/mods/xray_data.js'].map(p => [p, crypto.createHash('sha256').update(fs.readFileSync(new URL(p, lab))).digest('hex')]));
fs.writeFileSync(new URL('results.json', here), JSON.stringify({ hashes, coefficients, callers, changes }, null, 2) + '\n');
console.log('Recorded nine coefficient summaries, six mammography presets and three detector curves in results.json.');
process.exit(0);
