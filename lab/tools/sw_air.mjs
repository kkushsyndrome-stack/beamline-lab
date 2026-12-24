// Spencer-Attix water-to-air stopping-power ratio for cobalt-60, without random numbers, from the engine's own stopping powers.
//   node tools/sw_air.mjs
// Electrons are set moving in water by cobalt-60 photons (Klein-Nishina), slow down in water, and make delta rays (Moller),
// which slow down too. The ratio is the mean stopping power of water over that of air for this one fluence.
//   phi(T) S(T) = integral from T to Tmax of [ recoil electrons + delta rays born at T' ] dT'          (S: all collisions + radiative)
// Two definitions, which are different quantities:
//   (i)  the engine's (src/bench.js stoppingRatio, BM-CAV-001): cut-off 30 keV, restricted stopping powers, no track ends;
//   (ii) the published value's: cut-off 10 keV (IAEA TRS-398, 2000, p. 13), with the track-end term phi(D) S(D) D for
//        electrons that fall below the cut-off D. TRS-398 does not mention track ends: that they are in is assumed here,
//        and the line without them shows what this is worth.
// Reference: 1.133, standard uncertainty 0.5 % (TRS-398, 2000, section II.2.1, p. 175), for ICRU 37 data: water I = 75 eV.
// Rule (fixed before the run): (ii) at I = 75 eV within 0.5 % of 1.133.
// Sensitivities: I(water) = 78 eV (ICRU 90), and the spectrum of a real unit. Not judged by the rule.
// What is shared: the stopping powers are the engine's (src/engine.js is loaded as it is; for 78 eV and for the 10 keV
// cut-off only that one number is replaced in memory). The transport is not used, so this tests data and definition only,
// and of the data only what does not cancel between water and air: mainly the two mean excitation energies.
// The check line solves the same problem as the engine transports it: losses under the cut-off continuous, each
// larger one a separate event. Left out: pair production, photoelectrons and photons scattered in the water.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { join } from 'node:path';
import { lab } from './files.mjs';

const src = readFileSync(join(lab, 'src', 'engine.js'), 'utf8');
function engine(I, D) {
  const swap = (s, from, to) => { if (s.split(from).length !== 2) throw new Error('not found exactly once in src/engine.js: ' + from); return s.replace(from, to); };
  let s = swap(src, "key: 'water', name: 'Water', rho: 1.0, I: 75.0,", "key: 'water', name: 'Water', rho: 1.0, I: " + I + ',');
  s = swap(s, 'const DCUT = 0.030;', 'const DCUT = ' + D + ';');
  const c = vm.createContext({ console }); vm.runInContext(s, c);
  const B = c.BeamEngine, m = k => B.MATS.find(x => x.key === k);
  if (m('water').I !== I || B.DCUT !== D) throw new Error('the engine did not take the values');
  return { B, water: m('water'), air: m('air') };
}
const LINES = [[1.173, 1], [1.332, 1]];
// on-axis spectrum of a cobalt-60 unit, 10 x 10 cm2 (Mora, Maio and Rogers 1999, Table I: top of bin in MeV, fluence per MeV)
const UNIT = '.05 6.6e-8;.1 3.36e-7;.15 3.324e-6;.2 5.67e-6;.25 8.778e-6;.3 7.41e-6;.35 5.952e-6;.4 5.64e-6;.45 5.118e-6;.5 5.784e-6;.55 4.14e-6;.6 4.002e-6;.65 4.338e-6;.7 3.804e-6;.75 3.834e-6;.8 3.768e-6;.85 3.672e-6;.9 3.852e-6;.95 3.6e-6;1 3.684e-6;1.05 3.168e-6;1.1 3.696e-6;1.175 1.128e-4;1.2 1.434e-6;1.25 1.86e-6;1.335 1.131e-4'
  .split(';').map(s => s.split(' ').map(Number)).map(([t, p], i, b) => { const lo = i ? b[i - 1][0] : 0; return [t === 1.175 ? 1.173 : t === 1.335 ? 1.332 : 0.5 * (lo + t), p * (t - lo)]; });

function ratio(I, D, ends, lines, n = 1500) {
  const { B, water: w, air: a } = engine(I, D), ME = B.ME, Kz = 0.153537 * w.zOverA;
  const top = Math.max(...lines.map(l => { const k = l[0] / ME; return l[0] * 2 * k / (1 + 2 * k); }));
  const L0 = Math.log(D), dl = (Math.log(top) - L0) / n, T = Array.from({ length: n }, (_, i) => Math.exp(L0 + (i + 0.5) * dl)), dT = T.map(t => t * 2 * Math.sinh(dl / 2));
  // recoil electrons per MeV, Klein-Nishina, up to a constant
  const kn = t => lines.reduce((s, [E, f]) => { const k = E / ME; if (t >= E * 2 * k / (1 + 2 * k)) return s; const p = (E - t) / E, c = 1 - (1 / p - 1) / k; return s + f * (p + 1 / p - 1 + c * c) / (E * k); }, 0);
  // Moller: chance per g/cm2 and MeV that an electron of energy t sets one of energy e moving (e up to t/2)
  const mol = (t, e) => { const g = t / ME + 1, b2 = 1 - 1 / (g * g), x = e / t, tau = g - 1; return Kz / (b2 * t * t) * (1 / (x * x) + 1 / ((1 - x) * (1 - x)) + (tau / g) ** 2 - (2 * tau + 1) / (g * g) / (x * (1 - x))); };
  const S = T.map(t => B.tab(w.sColE, t) + B.tab(w.sRad, t)), Lc = T.map(t => B.tab(w.lColE, t) + B.tab(w.sRad, t)), q = T.map(kn);
  // main form: total stopping power, delta rays added to the source
  const phi = new Array(n).fill(0); let cum = 0;
  for (let i = n - 1; i >= 0; i--) {
    let s = q[i];
    for (let j = i + 1; j < n; j++) if (T[j] >= 2 * T[i]) s += phi[j] * mol(T[j], T[i]) * dT[j];
    phi[i] = (cum + 0.5 * s * dT[i]) / S[i]; cum += s * dT[i];
  }
  // check form: number balance at T with separate events above the cut-off (class II transport)
  const chk = new Array(n).fill(0); cum = 0;
  const prim = (t, lo) => { const hi = t / 2; if (lo >= hi) return 0; let s = 0; const m = 16, d = Math.log(hi / lo) / m; for (let k = 0; k < m; k++) { const e = lo * Math.exp((k + 0.5) * d); s += mol(t, e) * e * d; } return s; };
  if (n <= 400) for (let i = n - 1; i >= 0; i--) {
    let s = cum + 0.5 * q[i] * dT[i]; cum += q[i] * dT[i];
    for (let j = i + 1; j < n; j++) s += chk[j] * dT[j] * (prim(T[j], Math.max(T[i], D)) - prim(T[j], Math.max(T[j] - T[i], D)) * 1);
    chk[i] = s / Lc[i];
  }
  const avg = f => {
    let sw = 0, sa = 0;
    for (let i = 0; i < n; i++) { sw += f[i] * dT[i] * B.tab(w.lColE, T[i]); sa += f[i] * dT[i] * B.tab(a.lColE, T[i]); }
    if (ends) { const f0 = f[0] + (f[0] - f[1]) * 0.5; sw += f0 * B.tab(w.sColE, D) * D; sa += f0 * B.tab(a.sColE, D) * D; }
    return sw / sa;
  };
  return n <= 400 ? avg(chk) : avg(phi);
}
const line = (name, I, D, ends, lines) => { const r = ratio(I, D, ends, lines); console.log(`${name}: I(water) ${I} eV, cut-off ${D * 1000} keV, ${ends ? 'with' : 'no'} track ends: ${r.toFixed(4)}`); return r; };
const own = line('sw_air engine definition', 75, 0.030, false, LINES);
const pub = line('sw_air published definition', 75, 0.010, true, LINES);
const bare = line('sw_air published cut-off', 75, 0.010, false, LINES);
line('sw_air engine definition', 78, 0.030, false, LINES);
const p78 = line('sw_air published definition', 78, 0.010, true, LINES);
line('sw_air published definition, spectrum of a real unit', 75, 0.010, true, UNIT);
console.log(`check, class II form: engine definition ${ratio(75, 0.030, false, LINES, 400).toFixed(4)}, published definition ${ratio(75, 0.010, true, LINES, 400).toFixed(4)}`);
console.log(`half the grid: published definition ${ratio(75, 0.010, true, LINES, 750).toFixed(4)}`);
const dev = x => (x < 0 ? '-' : '+') + Math.abs(x).toFixed(2) + ' %';
console.log(`definition alone, (ii) over (i) at 75 eV: ${dev(100 * (pub / own - 1))}; 78 against 75 eV: ${dev(100 * (p78 / pub - 1))}`);
console.log(`track ends alone, at 10 keV and 75 eV: ${dev(100 * (pub / bare - 1))}`);
const r = 100 * (pub / 1.133 - 1), ok = Math.abs(r) <= 0.5;
console.log(`published definition at 75 eV against 1.133: ${dev(r)}; tolerance 0.5 %: ${ok ? 'inside' : 'OUTSIDE'}`);
process.exit(ok ? 0 : 1);
