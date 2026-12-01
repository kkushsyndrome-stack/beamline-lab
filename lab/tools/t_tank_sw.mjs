// Computes the water-to-air restricted (Spencer-Attix, Delta = 10 keV) stopping-power ratio against depth in electron beams from the
// engine's own electron fluence, and fits s(z/R50) for the water tank. node tools/t_tank_sw.mjs [histories]
import '../src/engine.js';
const B = globalThis.BeamEngine, M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
const N = process.argv[2] ? +process.argv[2] : 60000, DELTA = 0.010, K = 0.1535;
const beams = [['e6', 6, 2.35], ['e12', 12, 4.95], ['e20', 20, 8.3]];   // nominal MeV, R50 cm (typical values; mean surface energy 2.33 R50)
const shift = (m, E) => { const b2 = 1 - 1 / Math.pow(1 + E / 0.511, 2); return K * m.zOverA / b2 * Math.log(B.DCUT / DELTA); };
const out = {};
for (const [id, nom, r50] of beams) {
  const E0 = 2.33 * r50, rp = 1.271 * r50 - 0.23, rows = [];
  for (const u of [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.0, 1.1, 1.2]) {
    const z = u * r50, th = Math.max(0.1, 0.05 * r50), h = 0.05, nx = Math.round((rp + 2) / h), W = B.createWorld(nx, 40, h);
    W.mat.fill(M.water.index); W.mirrorY = true;
    for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < nx; ix++) { const x = (ix + 0.5) * h; if (x >= z && x < z + th) W.reg[iy * nx + ix] = 1; }
    W.fluReg = 1; B.seed(7 + Math.round(u * 10));
    B.run(W, { q: -1, E: E0, x: 1e-6, y: 1, width: 2 }, N);
    let sw = 0, sa = 0, n = 0;
    for (let i = 0; i < B.NG - 1; i++) { const f = W.fluE[i]; if (!f) continue; const Em = Math.sqrt(B.EGRID[i] * B.EGRID[i + 1]); if (Em < 2 * DELTA) continue; sw += f * (B.tab(M.water.lColE, Em) - shift(M.water, Em)); sa += f * (B.tab(M.air.lColE, Em) - shift(M.air, Em)); n++; }
    rows.push([u, sw / sa]); console.log(id, 'z/R50', u, 'z', z.toFixed(2), 's', (sw / sa).toFixed(4));
  }
  // quadratic least squares in u
  let S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], T = [0, 0, 0];
  for (const [u, s] of rows) { const p = [1, u, u * u]; for (let i = 0; i < 3; i++) { T[i] += p[i] * s; for (let j = 0; j < 3; j++) S[i][j] += p[i] * p[j]; } }
  const det3 = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det3(S), co = [0, 1, 2].map(k => det3(S.map((row, i) => row.map((v, j) => (j === k ? T[i] : v)))) / d);
  const res = Math.max(...rows.map(([u, s]) => Math.abs(s - (co[0] + co[1] * u + co[2] * u * u))));
  out[id] = { r50, co: co.map(v => +v.toFixed(4)), maxres: +res.toFixed(4) }; console.log(id, JSON.stringify(out[id]));
}
