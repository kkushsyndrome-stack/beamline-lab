// Pd-103 with its lines above 0.29 MeV: the coherent cone of the engine against atomic form factors.
//   node pd_ff.mjs <histories a case> <seed>
// A separate three-dimensional code (point source, water sphere of 20 cm radius, track-length kerma, no code shared with the program; the XCOM data and the line list are the same), with the
// energy range opened to 0.55 MeV so that the lines at 295, 357 and 497 keV can be run in the same code; the result is absolute per photon, so the groups add per decay.
import { readFileSync } from 'node:fs';
const [nn, sd] = process.argv.slice(2), N = +nn, H = new URL('xcom_between.txt', import.meta.url);
const X = {}; { let z = 0; for (const l of readFileSync(H, 'utf8').split(/\r?\n/)) { if (l.startsWith('# Z ')) X[z = +l.slice(4)] = []; else if (/^\d/.test(l)) X[z].push(l.split(' ').map(Number)); } }
const SOFT = [[39.76, .0016], [23.17, .0321], [22.72, .1731], [20.216, .5620], [20.074, .2312]], HIGH = [[294.98, .00003], [357.5, .00022], [497.1, .00004]], PER = 0.00029 / 0.77108;   // high photons per soft photon of the decay (program's list)
const CONS = { 3: .302, 5: .0887, 7: .0262, 10: .00615 };
let s0 = +sd >>> 0; const rnd = () => { s0 = (s0 + 0x6D2B79F5) >>> 0; let t = s0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
const W = { 1: 0.111898, 8: 0.888102 }, A = { 1: 1.00794, 8: 15.9994 }, NA = 6.02214076e23, RE2 = 7.94078e-26, ME = 510.99895, HC = 12.398420;
const TH = X[1].filter(p => p[0] < 0.6), TO = X[8].filter(p => p[0] < 0.6), M = 4000, L0 = Math.log(9.99), DL = (Math.log(520) - L0) / (M - 1);
const interp = (T, k, E) => { let j = 0; while (j < T.length - 2 && T[j + 1][0] < E) j++; const a = T[j], b = T[j + 1]; return a[k] * Math.pow(b[k] / a[k], Math.log(E / a[0]) / Math.log(b[0] / a[0])); };
const kn = (k, c) => { const r = 1 / (1 + k * (1 - c)); return r * r * (r + 1 / r - 1 + c * c) / 2; };
const sH = x => 1 - Math.pow(1 + Math.pow(2 * Math.PI * 0.529177 * x, 2), -4), sO = x => 1 - Math.pow(1 + (x / 0.26046) ** 2, -0.80006);
const CM = [[3.0485, 13.2771], [2.2868, 5.7011], [1.5463, 0.3239], [0.867, 32.9089]], fO = x => Math.max(0, CM.reduce((s, q) => s + q[0] * Math.exp(-q[1] * x * x), 0.2508)) / 8, fH = x => Math.pow(1 + Math.pow(2 * Math.PI * 0.529177 * x, 2), -2);
const cone = (sig, Z) => { const f = sig / (Math.PI * RE2 * Z * Z); if (f >= 8 / 3) return -1; let lo = 0, hi = 2; for (let k = 0; k < 60; k++) { const x = (lo + hi) / 2; if (2 * x - x * x + x * x * x / 3 < f) lo = x; else hi = x; } return 1 - (lo + hi) / 2; };
const F = n => new Float64Array(n), mu = F(M), pPE = F(M), pC = F(M), incO = F(M), cohO = F(M), tr = F(M), cH = F(M), cO = F(M);
for (let i = 0; i < M; i++) { const E = Math.exp(L0 + i * DL), e = Math.max(E / 1000, 0.01), k = E / ME, h = [1, 2, 3].map(q => W[1] * interp(TH, q, e)), o = [1, 2, 3].map(q => W[8] * interp(TO, q, e)), tot = h[0] + h[1] + h[2] + o[0] + o[1] + o[2];
  let sHs = 0, tHs = 0, sOs = 0, tOs = 0; const n = 400;
  for (let q = 0; q < n; q++) { const c = -1 + (q + .5) * 2 / n, d = kn(k, c), r = 1 / (1 + k * (1 - c)), x = Math.sqrt((1 - c) / 2) * E / HC; sHs += d * sH(x); tHs += d * sH(x) * (1 - r); sOs += d * sO(x); tOs += d * sO(x) * (1 - r); }
  mu[i] = tot; pPE[i] = (h[2] + o[2]) / tot; pC[i] = (h[1] + o[1]) / tot; incO[i] = o[1] / (h[1] + o[1]); cohO[i] = o[0] / (h[0] + o[0]); tr[i] = h[2] + o[2] + h[1] * tHs / sHs + o[1] * tOs / sOs;
  cH[i] = cone(h[0] / W[1] * A[1] / NA, 1); cO[i] = cone(o[0] / W[8] * A[8] / NA, 8); }
const R = [1, 3, 5, 7, 10], T = [.03, .1, .15, .2, .3], a2 = R.map((r, i) => (r - T[i]) ** 2), b2 = R.map((r, i) => (r + T[i]) ** 2), nR = R.length, B = 20;
const chord = (q2, b, c) => { const d = b * b - (c - q2); return d > 0 ? Math.sqrt(d) : -1; };
function run(src, mode) { const cum = [], w0 = src.reduce((q, l) => q + l[1], 0); let s1 = 0; for (const l of src) cum.push(s1 += l[1] / w0); const acc = [];
  for (let batch = 0; batch < B; batch++) { const D = F(nR);
    for (let h = 0; h < N / B; h++) { const u0 = rnd(); let l = 0; while (l < src.length - 1 && u0 > cum[l]) l++; let E = src[l][0], x = 0, y = 0, z = 0, w = 1, c = 2 * rnd() - 1, s = Math.sqrt(1 - c * c), f = 2 * Math.PI * rnd(), u = s * Math.cos(f), v = s * Math.sin(f), t = c;
      for (;;) { const g = (Math.log(E) - L0) / DL, i = g | 0, p = g - i, m = mu[i] + p * (mu[i + 1] - mu[i]), S = -Math.log(rnd()) / m, b = x * u + y * v + z * t, cc = x * x + y * y + z * z, tE = w * E * (tr[i] + p * (tr[i + 1] - tr[i]));
        for (let k = 0; k < nR; k++) { const ho = chord(b2[k], b, cc); if (ho < 0) continue; const hi = chord(a2[k], b, cc); D[k] += tE * (hi < 0 ? Math.max(0, Math.min(S, -b + ho) - Math.max(0, -b - ho)) : Math.max(0, Math.min(S, -b - hi) - Math.max(0, -b - ho)) + Math.max(0, Math.min(S, -b + ho) - Math.max(0, -b + hi))); }
        x += S * u; y += S * v; z += S * t; if (x * x + y * y + z * z > 400) break;
        const pe = pPE[i] + p * (pPE[i + 1] - pPE[i]), ps = pC[i] + p * (pC[i + 1] - pC[i]); w *= 1 - pe; if (w < 0.02) { if (rnd() > 0.2) break; w *= 5; } let ct;
        if (rnd() < ps / (1 - pe)) { const O = rnd() < incO[i], k = E / ME; for (;;) { ct = 2 * rnd() - 1; if (rnd() > kn(k, ct)) continue; const q = Math.sqrt((1 - ct) / 2) * E / HC; if (rnd() < (O ? sO(q) : sH(q))) break; } E = E / (1 + k * (1 - ct)); }
        else { const O = rnd() < cohO[i]; if (mode === 'cone') { const c0 = O ? cO[i] : cH[i]; do ct = c0 + (1 - c0) * rnd(); while (rnd() > (1 + ct * ct) / 2); }
          else { // form factors: sample q^2 = x^2 uniform is slow at high energy, so draw (1 - cos) with density 1/(a + 1 - cos)^2 where the energy is above 60 keV
            const hi = E > 60, a0 = hi ? 2 * (0.25 * HC / E) ** 2 : 0; for (;;) { if (hi) { const q = rnd(), y0 = 1 / a0, y1 = 1 / (a0 + 2), yy = y0 - q * (y0 - y1); ct = 1 - (1 / yy - a0); } else ct = 1 - 2 * rnd();
              const xx = Math.sqrt(Math.max(0, (1 - ct) / 2)) * E / HC, fo = O ? fO(xx) : fH(xx), pr = (1 + ct * ct) / 2 * fo * fo * (hi ? ((a0 + 1 - ct) / a0) ** 2 / 400 : 1); if (hi && pr > 1) { over++; } if (rnd() < pr) break; } } }
        if (E < 10) break; const st = Math.sqrt(Math.max(0, 1 - ct * ct)), ph = 2 * Math.PI * rnd(), cp = Math.cos(ph), sp = Math.sin(ph), q = Math.sqrt(Math.max(1e-12, 1 - t * t)); let nu, nv, nt;
        if (q > 1e-5) { nu = u * ct + st * (u * t * cp - v * sp) / q; nv = v * ct + st * (v * t * cp + u * sp) / q; nt = t * ct - st * q * cp; } else { nu = st * cp; nv = st * sp; nt = t > 0 ? ct : -ct; }
        const n2 = 1 / Math.sqrt(nu * nu + nv * nv + nt * nt); u = nu * n2; v = nv * n2; t = nt * n2; } }
    acc.push(R.map((r, k) => D[k] / (4 * Math.PI * 2 * T[k]) / (N / B))); }
  return acc; }
let over = 0;
const show = (name, acc) => { const g = acc.map(a => a.map(v => v / a[0])), mean = R.map((_, k) => acc.reduce((q, a) => q + a[k], 0) / acc.reduce((q, a) => q + a[0], 0)), se = R.map((_, k) => { const m = g.reduce((q, a) => q + a[k], 0) / B; return Math.sqrt(g.reduce((q, a) => q + (a[k] - m) ** 2, 0) / (B - 1) / B); });
  console.log(name.padEnd(58), R.slice(1).map((r, k) => r + ' cm ' + (mean[k + 1] / CONS[r]).toFixed(3) + ' (' + (se[k + 1] / CONS[r]).toFixed(3) + ')').join('   ')); };
const hi = run(HIGH, 'cone');            // coherent scattering is under 1 % of the total at these energies, so its angles do not matter for this group
for (const mode of ['cone', 'ff']) { const lo = run(SOFT, mode); show(mode + ', soft lines only', lo); for (const esc of [1, 0.6]) show(mode + ', with 295 to 497 keV, soft escape ' + esc, lo.map((a, i) => a.map((v, k) => v + PER / esc * hi[i][k]))); }
console.log('rejection weight above 1 (must be 0):', over, '| CPU', (process.cpuUsage().user / 1e6).toFixed(0), 's');
