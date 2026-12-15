// Counterfactual for the coherent-scattering change of 14 Dec 2026: runs a check with the engine as it is ('coh') or with
// every material's coherent share pR set to zero ('nocoh'), which books coherent events as absorption as the engine did
// before (total attenuation, Compton and pair shares are unchanged by the change). Seeds are set explicitly.
//   node tools/coh_counterfactual.mjs <coh|nocoh> <part|thin|ir|skin> [histories] [seeds]
import { boot } from './dom.mjs';
const [mode, task, nArg, sArg] = process.argv.slice(2);
const app = boot({ mods: ['mods/hpfield.js', 'mods/uncert.js', 'mods/brachy.js', 'mods/brachy_data.js'], content: [], quiet: true });
const BL = app.BL, B = BL.B, P = BL.hpfield, X = BL.brachy;
if (mode === 'nocoh') for (const m of B.MATS) if (m && m.pR) m.pR = new Float64Array(m.pR.length);
const f = (x, d = 4) => Number(x).toFixed(d), ms = a => { const m = a.reduce((p, q) => p + q, 0) / a.length, sd = Math.sqrt(a.reduce((p, q) => p + (q - m) ** 2, 0) / (a.length - 1)); return [m, sd, sd / Math.sqrt(a.length)]; };
const t0 = Date.now(), nS = +(sArg || 5), say = s => console.log(mode + ' ' + task + ': ' + s);
// Ir-192 photon lines (keV, per 100 decays), the main ones
const IR = [[0.2058, 3.3], [0.2960, 28.7], [0.3085, 30.0], [0.3165, 82.9], [0.4681, 47.8], [0.4844, 3.2], [0.5886, 4.5], [0.6044, 8.2], [0.6125, 5.3]];
if (task === 'part') {
  const share = (key, E) => { const m = B.MATS[BL.ID[key]], i = Math.round(B.gi(E)); return { mu: P.mu1(key, E), pR: m.pR ? m.pR[i] : 0, pC: m.pC[i], pP: m.pP[i] }; };
  for (const E of [0.662, ...IR.map(l => l[0])]) { const s = share('lead', E); say(`lead ${f(E, 4)} MeV: mu ${f(s.mu, 3)} /cm, pR ${f(s.pR)}, pC ${f(s.pC)}, mu_coh ${f(s.mu * s.pR)} /cm, mu_coh*0.1cm ${f(s.mu * s.pR * 0.1)}, mu_coh*2.2cm ${f(s.mu * s.pR * 2.2, 3)}, mu*2.2cm ${f(s.mu * 2.2, 2)}`); }
  // dose-weighted transmission with and without the coherent part of mu through 2.2 cm lead (weights y E mu_en(water) exp(-mu t))
  let a = 0, b = 0; for (const [E, y] of IR) { const s = share('lead', E), we = y * E * P.mu1('water', E); a += we * Math.exp(-s.mu * 2.2); b += we * Math.exp(-s.mu * (1 - s.pR) * 2.2); }
  say(`Ir-192, 2.2 cm lead: narrow-beam T with full mu / T with mu less coherent = 1 / ${f(b / a, 3)}`);
  for (const E of [0.05, 0.1, 0.15, 0.2, 0.3, 0.35]) { const s = share('water', E); say(`water ${f(E, 3)} MeV: pR ${f(s.pR)}, pC ${f(s.pC)}, photoelectric ${f(1 - s.pR - s.pC - s.pP)}`); }
} else if (task === 'thin' || task === 'ir') {
  const n = +(nArg || 80000), Bs = [];
  for (let k = 0; k < nS; k++) Bs.push(P.slabMC(task === 'thin' ? { nuc: 'cs137', mat: 'lead', t: 0.1, n: n + (mode === 'nocoh' ? 1 : 0), seed: 12345 + 1000 * k } : { nuc: 'ir192', mat: 'lead', t: 2.2, n: n + (mode === 'nocoh' ? 1 : 0), seed: 12345 + 1000 * k }).B);
  const [m, sd, se] = ms(Bs);
  say(`${n} histories, ${nS} seeds: B ${Bs.map(x => f(x, 3)).join(' ')}; mean ${f(m)}, sd ${f(sd)}, s.e. ${f(se)}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
} else if (task === 'skin') {
  const n = +(nArg || 400000), s2 = [], s3 = [], d2 = [];
  for (let k = 0; k < nS; k++) {
    B.seed(24 + k); const jb = X.beyondJob({ kind: 'skin', nuc: 'ir192', depth: 1.0 }, n, 4); while (jb.step(2000) < 1);
    const pbs = X.beyondProfiles(jb, { kind: 'skin', depth: 1.0 });
    s2.push(pbs[0].pts.find(p => p[0] === 2)[1]); s3.push(pbs[0].pts.find(p => p[0] === 3)[1]); d2.push(pbs[1].pts.find(p => p[0] === 2)[1]);
  }
  const a = ms(s2), b = ms(s3), c = ms(d2);
  say(`${n} histories, seeds 24..${23 + nS}: side 2 cm ${s2.map(x => f(x, 3)).join(' ')} mean ${f(a[0])} sd ${f(a[1])} s.e. ${f(a[2])}; side 3 cm mean ${f(b[0])} sd ${f(b[1])}; down 2 cm mean ${f(c[0])} sd ${f(c[1])}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
