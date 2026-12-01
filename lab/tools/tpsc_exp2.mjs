import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/tps_calc.js'], quiet: true });
const T = app.BL.tpscalc, X = T._;
const id = 'x6', ph = X.phys(id), m = ph.m, ssd = ph.calSsd, base = T.defaults(id);
const want = (() => { const p = []; for (let x = -5; x <= 5; x += 0.02) p.push([x, m.oar(x, 10, 5, ssd)]); return X.penumbra(p); })();
console.log('want pen mm', (want * 10).toFixed(2));
const waterRaw = (S, algo, w, h) => { const job = T.waterJob(id, w, ssd, { depth: 36, h, half: 20 }); const S1 = Object.assign({}, S, { tune: 0 }); return { d: X.computeBeamRaw(job.grid, job.grid.rho, job.beams[0], ph, S1, algo, h), nx: job.grid.nx, h }; };
const row = (r, depth) => { const iy = Math.round(depth / r.h - 0.5), out = []; for (let ix = 0; ix < r.nx; ix++) out.push([(ix + 0.5 - r.nx / 2) * r.h, r.d[iy * r.nx + ix]]); return out; };
for (const algo of ['pbc', 'ccc']) for (const h of [0.25, 0.125]) for (const [ss, kw] of [[0, 1], [0, 0.5], [0, 0.3]]) {
  const S = Object.assign({}, base, { srcSize: ss, kernW: kw });
  const r = waterRaw(S, algo, 5, h), p = row(r, 10);
  console.log(algo, 'h', h, 'src', ss, 'kw', kw, 'pen mm (isocentre scale)', (X.penumbra(p) * 10 * 100 / (ssd + 10)).toFixed(2), 'pen raw', (X.penumbra(p) * 10).toFixed(2));
}
process.exit(0);
