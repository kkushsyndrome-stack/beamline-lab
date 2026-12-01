// node tools/tpsc_comm.mjs <beam> <algo> [verbose]
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/tps_calc.js'], quiet: true });
const T = app.BL.tpscalc, [beam = 'x6', algo = 'ccc', v] = process.argv.slice(2);
const t0 = performance.now();
const rows = T.commission(beam, null, algo);
const bad = rows.filter(r => !r.pass);
console.log(`${beam} ${algo}: ${rows.length - bad.length}/${rows.length} pass, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
for (const r of (v ? rows : bad)) console.log(`  ${r.pass ? 'ok ' : 'BAD'} ${r.test} | ${r.where} | meas ${r.measured} calc ${r.calculated} diff ${r.diff} (tol ${r.tol})`);
process.exit(0);
