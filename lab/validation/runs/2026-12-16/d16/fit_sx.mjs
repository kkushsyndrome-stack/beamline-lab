// Fits S(x,Z)/Z = 1 - (1 + (x/b)^2)^-p per element to the XCOM incoherent totals held in src/engine.js (INCOH), so that
// Klein-Nishina x S/Z integrated over angle reproduces them from 0.01 to 1 MeV. Hydrogen is not fitted: it uses the exact
// hydrogen-atom form, b = 1/(2 pi a0), p = 4, and is only compared. Run from lab: node validation/runs/2026-12-16/d16/fit_sx.mjs
import { readFileSync } from 'node:fs';
const src = readFileSync('src/engine.js', 'utf8');
const grab = name => { const i = src.indexOf('const ' + name + ' = '); const s = src.indexOf(name === 'COH_E' ? "'" : '{', i); const e = name === 'COH_E' ? src.indexOf("'", s + 1) + 1 : src.indexOf('};', s) + 1; return (0, eval)('(' + src.slice(s, e) + ')'); };
const COH_E = grab('COH_E').split(' ').map(Number), INCOH = grab('INCOH'), ZA = grab('Z_OVER_A');
const NA = 6.02214076e23, RE = 2.8179403262e-13, ME = 0.51099895, HC = 0.0123984198, A0 = 0.529177210903; // MeV angstrom; angstrom
const pts = Z => { const p = INCOH[Z].split(' | '), a = p[0].split(' ').map((v, i) => [COH_E[i], +v]); if (p[1]) for (const s of p[1].split(' ')) { const q = s.split(':'); a.push([+q[0], +q[1]]); } return a.sort((x, y) => x[0] - y[0]); };
const K = 400, nodes = []; for (let i = 0; i < K; i++) { const t = (i + 0.5) / K; nodes.push(t); }
// cm2/g from KN x S/Z, integrating in u = (1 - c)/2 in [0, 1] with a substitution that resolves small angles: u = t^4
function sigma(Z, E, S) {
  const k = E / ME; let s = 0;
  for (const t of nodes) { const u = t ** 4, du = 4 * t ** 3 / K, c = 1 - 2 * u, P = 1 / (1 + k * (1 - c)), d = 0.5 * RE * RE * P * P * (P + 1 / P - (1 - c * c)); s += d * S(Math.sqrt(u) * E / HC) * 2 * Math.PI * 2 * du; }
  return s * Z * NA / (Z / ZA[Z]);
}
const form = (b, p) => x => 1 - Math.pow(1 + (x / b) ** 2, -p);
const err = (Z, S) => { let w = 0, mx = 0, n = 0; for (const [E, v] of pts(Z)) if (E <= 1.0001) { const r = Math.log(sigma(Z, E, S) / v); w += r * r; n++; if (Math.abs(r) > Math.abs(mx)) mx = r; } return { rms: Math.sqrt(w / n), max: mx }; };
const out = {};
console.log('# fit_sx.mjs  S/Z = 1 - (1 + (x/b)^2)^-p, x = sin(theta/2)/lambda in 1/angstrom; residual of KN x S/Z against XCOM incoherent, 0.01 to 1 MeV');
console.log('Z   b (1/A)   p      rms %   max %   (KN free, no S: max %)');
for (const Z of Object.keys(INCOH).map(Number)) {
  let best;
  if (Z === 1) best = { b: 1 / (2 * Math.PI * A0), p: 4 };
  else {
    best = { b: 1, p: 1, e: Infinity };
    for (let lb = -1.5; lb <= 1.5; lb += 0.05) for (let lp = -1.5; lp <= 1.5; lp += 0.05) { const b = 10 ** lb, p = 10 ** lp, e = err(Z, form(b, p)).rms; if (e < best.e) best = { b, p, e }; }
    let st = 0.025; for (let it = 0; it < 60; it++) { let imp = false; for (const [db, dp] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const b = best.b * 10 ** (db * st), p = best.p * 10 ** (dp * st), e = err(Z, form(b, p)).rms; if (e < best.e) { best = { b, p, e }; imp = true; } } if (!imp) st /= 2; }
  }
  const r = err(Z, form(best.b, best.p)), r0 = err(Z, () => 1);
  out[Z] = [+best.b.toPrecision(5), +best.p.toPrecision(5)];
  console.log(String(Z).padEnd(4), best.b.toFixed(4).padStart(8), best.p.toFixed(4).padStart(7), (100 * r.rms).toFixed(2).padStart(7), (100 * r.max).toFixed(2).padStart(7), '  ', (100 * r0.max).toFixed(1));
}
console.log('SX = ' + JSON.stringify(out));
