// An independent three-dimensional photon Monte Carlo for a point source in a water sphere (radius 20 cm). No code shared with the program:
// own log-log tables of the parts at the energies of xcom_between.txt, own sampling, track-length kerma in spherical shells, no line source and no inversion.
// Shared with the engine on purpose: the kind of physics (Compton without Doppler broadening, no form of molecular interference) and the S(x) fit of oxygen.
//   node point3d.mjs <6711|i125|pd103|200> <on|off> <cone|ff> <histories> <seed>
import { readFileSync } from 'node:fs';
const [id, opt, cohMode, nn, sd] = process.argv.slice(2), bound = opt === 'on', N = +nn;
const here = f => new URL(f, import.meta.url);
const SRC = { 6711: [[35.49, .0419], [31.70, .0280], [30.98, .1253], [27.473, .4009], [27.202, .2089], [25.46, .0089], [24.94, .0345], [22.163, .1034], [21.990, .0482]],
  i125: [[27.202, .406], [27.472, .757], [30.98, .202], [31.71, .0439], [35.492, .0668]], 200: [[39.76, .0016], [23.17, .0321], [22.72, .1731], [20.216, .5620], [20.074, .2312]],
  pd103: [[20.074, .224], [20.216, .423], [22.72, .104], [23.18, .0194], [39.75, .00068]] }[id];
const CONS = id === '6711' || id === 'i125' ? { 0.5: 1.071, 1.5: .908, 2: .814, 3: .632, 5: .364, 7: .199, 10: .0803 } : { 0.5: 1.30, 1.5: .749, 2: .555, 3: .302, 5: .0887, 7: .0262, 10: .00615 };
// random numbers: mulberry32
let s0 = +sd >>> 0; const rnd = () => { s0 = (s0 + 0x6D2B79F5) >>> 0; let t = s0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
// cross-sections on a fine grid of ln E, 9.99 to 40.5 keV
const W = { 1: 0.111898, 8: 0.888102 }, A = { 1: 1.00794, 8: 15.9994 }, NA = 6.02214076e23, RE2 = 7.94078e-26, ME = 510.99895, HC = 12.398420;
const X = {}; { let z = 0; for (const l of readFileSync(here('xcom_between.txt'), 'utf8').split(/\r?\n/)) { if (l.startsWith('# Z ')) X[z = +l.slice(4)] = []; else if (/^\d/.test(l)) X[z].push(l.split(' ').map(Number)); } }
const raw = Z => X[Z].filter(p => p[0] <= 0.0451);          // E in MeV, coherent, incoherent, photoelectric, cm2/g
const interp = (T, k, E) => { let j = 0; while (j < T.length - 2 && T[j + 1][0] < E) j++; const a = T[j], b = T[j + 1]; return a[k] * Math.pow(b[k] / a[k], Math.log(E / a[0]) / Math.log(b[0] / a[0])); };
const TH = raw(1), TO = raw(8), M = 1500, L0 = Math.log(9.99), DL = (Math.log(40.5) - L0) / (M - 1);
const kn = (k, c) => { const r = 1 / (1 + k * (1 - c)); return r * r * (r + 1 / r - 1 + c * c) / 2; };
const sH = x => 1 - Math.pow(1 + Math.pow(2 * Math.PI * 0.529177 * x, 2), -4), sO = x => 1 - Math.pow(1 + (x / 0.26046) ** 2, -0.80006);
const CM = [[3.0485, 13.2771], [2.2868, 5.7011], [1.5463, 0.3239], [0.867, 32.9089]], fO = x => Math.max(0, CM.reduce((s, q) => s + q[0] * Math.exp(-q[1] * x * x), 0.2508)) / 8, fH = x => Math.pow(1 + Math.pow(2 * Math.PI * 0.529177 * x, 2), -2);
const mu = new Float64Array(M), pPE = new Float64Array(M), pC = new Float64Array(M), incO = new Float64Array(M), cohO = new Float64Array(M), tr = new Float64Array(M), cH = new Float64Array(M), cO = new Float64Array(M);
const zed = { 1: 1, 8: 8 }, cone = (sig, Z) => { const f = sig / (Math.PI * RE2 * Z * Z); if (f >= 8 / 3) return -1; let lo = 0, hi = 2; for (let k = 0; k < 60; k++) { const x = (lo + hi) / 2; if (2 * x - x * x + x * x * x / 3 < f) lo = x; else hi = x; } return 1 - (lo + hi) / 2; };
for (let i = 0; i < M; i++) { const E = Math.exp(L0 + i * DL), e = Math.max(E / 1000, 0.01), k = E / ME;
  const h = [1, 2, 3].map(q => W[1] * interp(TH, q, e)), o = [1, 2, 3].map(q => W[8] * interp(TO, q, e)), tot = h[0] + h[1] + h[2] + o[0] + o[1] + o[2];
  let sig = 0, st = 0, sHs = 0, tHs = 0, sOs = 0, tOs = 0; const n = 400;
  for (let q = 0; q < n; q++) { const c = -1 + (q + .5) * 2 / n, d = kn(k, c), r = 1 / (1 + k * (1 - c)), x = Math.sqrt((1 - c) / 2) * E / HC; sig += d; st += d * (1 - r); sHs += d * sH(x); tHs += d * sH(x) * (1 - r); sOs += d * sO(x); tOs += d * sO(x) * (1 - r); }
  const free = 2 * Math.PI * RE2 * sig * 2 / n * NA * (W[1] / A[1] + 8 * W[8] / A[8]);
  const inc = bound ? h[1] + o[1] : free, coh = h[0] + o[0], pe = tot - inc - coh;
  mu[i] = tot; pPE[i] = pe / tot; pC[i] = inc / tot; incO[i] = o[1] / (h[1] + o[1]); cohO[i] = o[0] / coh; tr[i] = pe + (bound ? h[1] * tHs / sHs + o[1] * tOs / sOs : inc * st / sig);
  cH[i] = cone(h[0] / W[1] * A[1] / NA, 1); cO[i] = cone(o[0] / W[8] * A[8] / NA, 8); }
const R = [0.5, 1, 1.5, 2, 3, 5, 7, 10], T = [.02, .03, .05, .06, .1, .15, .2, .3], a2 = R.map((r, i) => (r - T[i]) ** 2), b2 = R.map((r, i) => (r + T[i]) ** 2), RW2 = 400, nR = R.length;
const cumS = []; { let s = 0; const w = SRC.reduce((q, l) => q + l[1], 0); for (const l of SRC) { s += l[1] / w; cumS.push(s); } }
const B = 20, acc = []; let D = new Float64Array(nR);
const chord = (q2, b, c) => { const d = b * b - (c - q2); return d > 0 ? Math.sqrt(d) : -1; };       // half chord of the sphere of radius^2 q2
for (let batch = 0; batch < B; batch++) { D.fill(0);
  for (let h = 0; h < N / B; h++) {
    let u0 = rnd(), l = 0; while (l < SRC.length - 1 && u0 > cumS[l]) l++; let E = SRC[l][0], x = 0, y = 0, z = 0, w = 1, c = 2 * rnd() - 1, s = Math.sqrt(1 - c * c), f = 2 * Math.PI * rnd(), u = s * Math.cos(f), v = s * Math.sin(f), t = c;
    for (;;) {
      const g = (Math.log(E) - L0) / DL, i = g | 0, p = g - i, m = mu[i] + p * (mu[i + 1] - mu[i]), S = -Math.log(rnd()) / m, b = x * u + y * v + z * t, cc = x * x + y * y + z * z, tE = w * E * (tr[i] + p * (tr[i + 1] - tr[i]));
      for (let k = 0; k < nR; k++) { const ho = chord(b2[k], b, cc); if (ho < 0) continue; const hi = chord(a2[k], b, cc); let len = 0;
        if (hi < 0) len = Math.max(0, Math.min(S, -b + ho) - Math.max(0, -b - ho)); else len = Math.max(0, Math.min(S, -b - hi) - Math.max(0, -b - ho)) + Math.max(0, Math.min(S, -b + ho) - Math.max(0, -b + hi)); D[k] += tE * len; }
      x += S * u; y += S * v; z += S * t; if (x * x + y * y + z * z > RW2) break;
      w *= 1 - (pPE[i] + p * (pPE[i + 1] - pPE[i])); if (w < 0.02) { if (rnd() > 0.2) break; w *= 5; }
      const ps = pC[i] + p * (pC[i + 1] - pC[i]), pe = pPE[i] + p * (pPE[i + 1] - pPE[i]); let ct;
      if (rnd() < ps / (1 - pe)) { const O = rnd() < incO[i], k = E / ME; for (;;) { ct = 2 * rnd() - 1; if (rnd() > kn(k, ct)) continue; if (!bound) break; const X = Math.sqrt((1 - ct) / 2) * E / HC; if (rnd() < (O ? sO(X) : sH(X))) break; } E = E / (1 + k * (1 - ct)); }
      else { const O = rnd() < cohO[i]; if (cohMode === 'cone') { const c0 = O ? cO[i] : cH[i]; do ct = c0 + (1 - c0) * rnd(); while (rnd() > (1 + ct * ct) / 2); } else for (;;) { ct = 1 - 2 * Math.pow(rnd(), cohMode === 'ff' ? 1 : 1); if (rnd() > (1 + ct * ct) / 2) continue; const F = O ? fO(Math.sqrt((1 - ct) / 2) * E / HC) : fH(Math.sqrt((1 - ct) / 2) * E / HC); if (rnd() < F * F) break; } }
      if (E < 10) break;
      const st = Math.sqrt(Math.max(0, 1 - ct * ct)), ph = 2 * Math.PI * rnd(), cp = Math.cos(ph), sp = Math.sin(ph), q = Math.sqrt(Math.max(1e-12, 1 - t * t)); let nu, nv, nt;
      if (q > 1e-5) { nu = u * ct + st * (u * t * cp - v * sp) / q; nv = v * ct + st * (v * t * cp + u * sp) / q; nt = t * ct - st * q * cp; } else { nu = st * cp; nv = st * sp; nt = t > 0 ? ct : -ct; }
      const nn2 = 1 / Math.sqrt(nu * nu + nv * nv + nt * nt); u = nu * nn2; v = nv * nn2; t = nt * nn2; } }
  acc.push(R.map((r, k) => D[k] / (4 * Math.PI * 2 * T[k]))); }            // r^2 D: divided by 4 pi dr
const g = acc.map(a => a.map(v => v / a[1])), mean = R.map((_, k) => acc.reduce((q, a) => q + a[k], 0) / acc.reduce((q, a) => q + a[1], 0)), se = R.map((_, k) => { const m = g.reduce((q, a) => q + a[k], 0) / B; return Math.sqrt(g.reduce((q, a) => q + (a[k] - m) ** 2, 0) / (B - 1) / B); });
console.log('point source, own code:', id, 'bound', opt, 'coherent', cohMode, N, 'histories, seed', sd, '| g / consensus g_L:', R.map((r, k) => CONS[r] ? r + ' cm ' + (mean[k] / CONS[r]).toFixed(3) + ' (' + (se[k] / CONS[r]).toFixed(4) + ')' : '').filter(Boolean).join('  '), '| cpu', (process.cpuUsage().user / 1e6).toFixed(0), 's');
