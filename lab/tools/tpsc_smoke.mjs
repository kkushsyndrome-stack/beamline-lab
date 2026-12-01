import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/tps_calc.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, T = BL.tpscalc;
console.log('algos', T.ALGOS.map(a => a.id).join(','), 'settings', T.SETTINGS.length);
console.log('beams', BL.beams.list().map(b => b.id + ':' + b.spectrum).join(' '), 'SPECTRA', Object.keys(BL.SPECTRA || {}).join(','));
for (const id of ['x6', 'x6fff', 'x10', 'x18', 'x7mrl']) {
  const t0 = performance.now();
  try { const d = T.defaults(id); console.log(id, JSON.stringify(d), ((performance.now() - t0) | 0) + ' ms'); } catch (e) { console.log(id, 'ERR', e.stack); }
}
process.exit(0);
