/* Beamline Lab calculation drills: each one draws fresh numbers, takes a typed answer and shows the working.
 * A drill is { id, t (topic), gen() -> { q, ans, unit, x, tol (relative, default 0.015) } }. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h;
  const R = (a, b, step) => { const n = Math.round((b - a) / step); return +(a + step * Math.floor(Math.random() * (n + 1))).toFixed(6); };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const s = (x, n) => BL.fmt.sig(x, n || 3), f = (x, d) => Number(x).toFixed(d);
  const D = BL.DRILLS;           // other files may add drills with BL.addDrill; the session reads this list when it starts
  const add = (id, t, gen) => BL.addDrill({ id: id, t: t, gen: gen });

  // ---------- atoms and decay ----------
  const NUC = [['cobalt-60', 5.27, 'years'], ['iridium-192', 73.8, 'days'], ['caesium-137', 30.1, 'years'], ['iodine-125', 59.4, 'days']];
  add('decay', 'atomic', () => { const n = pick(NUC), A0 = R(50, 400, 10), t = +(n[1] * R(0.3, 2.5, 0.1)).toFixed(1), A = A0 * Math.pow(2, -t / n[1]);
    return { q: `A ${n[0]} source (half-life ${n[1]} ${n[2]}) has an activity of ${A0} GBq. What is its activity ${t} ${n[2]} later?`, ans: A, unit: 'GBq',
      x: `A = A<sub>0</sub> × 2<sup>−t/T½</sup> = ${A0} × 2<sup>−${t}/${n[1]}</sup> = ${A0} × ${s(Math.pow(2, -t / n[1]), 4)} = <b>${s(A, 3)} GBq</b>.` }; });
  add('meanlife', 'atomic', () => { const n = pick(NUC), tau = n[1] / Math.LN2;
    return { q: `What is the mean life of ${n[0]}, whose half-life is ${n[1]} ${n[2]}?`, ans: tau, unit: n[2], x: `Mean life τ = T½ ÷ ln 2 = ${n[1]} ÷ 0.693 = <b>${s(tau, 3)} ${n[2]}</b>. It is the time for the activity to fall to 1/e (37%).` }; });
  add('decaytime', 'atomic', () => { const n = pick(NUC), fr = pick([0.9, 0.75, 0.5, 0.25, 0.1]), t = n[1] * Math.log(1 / fr) / Math.LN2;
    return { q: `How long does it take for the activity of a ${n[0]} source (half-life ${n[1]} ${n[2]}) to fall to ${fr * 100}% of its present value?`, ans: t, unit: n[2],
      x: `t = T½ × ln(1/${fr}) ÷ ln 2 = ${n[1]} × ${s(Math.log(1 / fr), 4)} ÷ 0.693 = <b>${s(t, 3)} ${n[2]}</b>.` }; });
  add('curie', 'atomic', () => { const c = R(1, 12, 0.5);
    return { q: `An old source certificate gives an activity of ${c} Ci. What is that in GBq?`, ans: c * 37, unit: 'GBq', x: `1 Ci = 3.7 × 10<sup>10</sup> Bq = 37 GBq, so ${c} Ci = <b>${s(c * 37, 3)} GBq</b>.` }; });

  // ---------- photons ----------
  const MAT = [['lead', 11.35, 0.0710, '1 MeV'], ['water', 1.0, 0.0707, '1 MeV'], ['concrete', 2.35, 0.0637, '1 MeV'], ['iron', 7.87, 0.0600, '1 MeV'], ['lead', 11.35, 0.0588, '1.25 MeV'], ['water', 1.0, 0.0632, '1.25 MeV']];
  add('transmission', 'photon', () => { const m = pick(MAT), x = m[0] === 'water' ? R(5, 25, 1) : m[0] === 'concrete' ? R(5, 30, 5) : R(0.5, 5, 0.5), mu = m[1] * m[2], T = Math.exp(-mu * x);
    return { q: `A narrow beam of ${m[3]} photons passes through ${x} cm of ${m[0]} (density ${m[1]} g/cm³, μ/ρ = ${m[2]} cm²/g). What percentage of the photons emerge without interacting?`, ans: 100 * T, unit: '%',
      x: `μ = (μ/ρ) × ρ = ${m[2]} × ${m[1]} = ${s(mu, 3)} cm⁻¹. Transmission = e<sup>−μx</sup> = e<sup>−${s(mu * x, 3)}</sup> = <b>${s(100 * T, 3)}%</b>.` }; });
  add('hvl', 'photon', () => { const m = pick(MAT), mu = m[1] * m[2], hvl = Math.LN2 / mu;
    return { q: `For ${m[3]} photons in ${m[0]} (density ${m[1]} g/cm³), μ/ρ = ${m[2]} cm²/g. What is the narrow-beam half-value layer?`, ans: hvl, unit: 'cm',
      x: `μ = ${m[2]} × ${m[1]} = ${s(mu, 3)} cm⁻¹; HVL = ln 2 ÷ μ = 0.693 ÷ ${s(mu, 3)} = <b>${s(hvl, 3)} cm</b>. The mean free path is 1/μ = ${s(1 / mu, 3)} cm.` }; });
  add('mufrom', 'photon', () => { const x = R(1, 6, 0.5), I0 = R(80, 200, 5), T = R(0.2, 0.7, 0.05), I = +(I0 * T).toFixed(1), mu = Math.log(I0 / I) / x;
    return { q: `In narrow-beam geometry a detector reads ${I0} with no absorber and ${I} behind ${x} cm of a material. What is the half-value layer of the material for this beam?`, ans: Math.LN2 / mu, unit: 'cm',
      x: `μ = ln(${I0}/${I}) ÷ ${x} = ${s(mu, 3)} cm⁻¹, so HVL = 0.693 ÷ μ = <b>${s(Math.LN2 / mu, 3)} cm</b>. (This assumes one energy; for a spectrum the second half-value layer would be thicker.)` }; });
  add('nhvl', 'photon', () => { const fac = pick([20, 50, 100, 500, 1000, 5000]), hvl = R(1, 6, 0.5), n = Math.log2(fac);
    return { q: `A barrier must reduce a narrow-beam intensity by a factor of ${fac}. The half-value layer is ${hvl} cm. What thickness is needed, taking the half-value layer as constant?`, ans: n * hvl, unit: 'cm',
      x: `Number of half-value layers = log<sub>2</sub>(${fac}) = ${s(n, 4)}; thickness = ${s(n, 4)} × ${hvl} = <b>${s(n * hvl, 3)} cm</b>. In tenth-value layers: ${s(Math.log10(fac), 3)} TVL, each 3.32 HVL.` }; });
  add('compton', 'photon', () => { const E = pick([0.2, 0.5, 0.662, 1, 1.25, 2, 6]), th = pick([30, 45, 60, 90, 120, 180]), c = Math.cos(th * Math.PI / 180), E1 = E / (1 + E / 0.511 * (1 - c));
    return { q: `A ${E} MeV photon is Compton scattered through ${th}°. What is the energy of the scattered photon? (m<sub>e</sub>c² = 0.511 MeV)`, ans: E1, unit: 'MeV',
      x: `hν′ = hν ÷ [1 + (hν/0.511)(1 − cos θ)] = ${E} ÷ [1 + ${s(E / 0.511, 4)} × ${s(1 - c, 3)}] = <b>${s(E1, 3)} MeV</b>. The electron takes the other ${s(E - E1, 3)} MeV. However high the photon energy, the photon scattered at 90° cannot exceed 0.511 MeV, nor at 180° exceed 0.255 MeV.` }; });
  add('comptonedge', 'photon', () => { const E = pick([0.3, 0.662, 1.173, 1.332, 2, 4, 6]), a = E / 0.511, T = E * 2 * a / (1 + 2 * a);
    return { q: `What is the largest kinetic energy a ${E} MeV photon can give an electron in a single Compton scattering? (m<sub>e</sub>c² = 0.511 MeV)`, ans: T, unit: 'MeV',
      x: `The maximum is at 180° back-scatter: T<sub>max</sub> = hν × 2α ÷ (1 + 2α), with α = hν/0.511 = ${s(a, 4)}. T<sub>max</sub> = ${E} × ${s(2 * a, 4)} ÷ ${s(1 + 2 * a, 4)} = <b>${s(T, 3)} MeV</b>. This is the Compton edge of a pulse-height spectrum.` }; });
  add('pairke', 'photon', () => { const E = pick([2, 3, 4, 6, 10, 15, 18]);
    return { q: `A ${E} MeV photon undergoes pair production in the field of a nucleus. What total kinetic energy is shared by the electron and the positron?`, ans: E - 1.022, unit: 'MeV',
      x: `The rest energy of the pair, 2 × 0.511 = 1.022 MeV, has to be created: ${E} − 1.022 = <b>${s(E - 1.022, 4)} MeV</b>. When the positron stops and annihilates, the 1.022 MeV reappears as two 0.511 MeV photons.` }; });

  // ---------- charged particles ----------
  add('radfrac', 'charged', () => { const m = pick([['tungsten', 74], ['lead', 82], ['copper', 29], ['water (effective Z about 7.4)', 7.4], ['aluminium', 13]]), E = pick([2, 6, 10, 15, 20]), r = m[1] * E / 800;
    return { q: `Using S<sub>rad</sub>/S<sub>col</sub> ≈ ZE/800 (E in MeV), what percentage of the total stopping power of a ${E} MeV electron in ${m[0]}${m[0].indexOf('Z') < 0 ? ' (Z = ' + m[1] + ')' : ''} is radiative?`, ans: 100 * r / (1 + r), unit: '%', tol: 0.02,
      x: `S<sub>rad</sub>/S<sub>col</sub> ≈ ${m[1]} × ${E} ÷ 800 = ${s(r, 3)}. Fraction of the total = ${s(r, 3)} ÷ (1 + ${s(r, 3)}) = <b>${s(100 * r / (1 + r), 3)}%</b>. This is the split at ${E} MeV; over the whole track the radiation yield is lower.` }; });
  add('rangecm', 'charged', () => { const m = pick([['aluminium', 2.70], ['bone', 1.92], ['lung', 0.26], ['lead', 11.35], ['PMMA', 1.19]]), rg = pick([[6, 3.05], [10, 4.98], [20, 9.32]]), k = m[0] === 'lead' ? 1.6 : m[0] === 'aluminium' ? 1.15 : 1.0, t = rg[1] * k / m[1];
    return { q: `The CSDA range of ${rg[0]} MeV electrons in ${m[0]} is ${s(rg[1] * k, 3)} g/cm². What is that as a thickness of ${m[0]} of density ${m[1]} g/cm³?`, ans: t, unit: 'cm',
      x: `Thickness = (range in g/cm²) ÷ density = ${s(rg[1] * k, 3)} ÷ ${m[1]} = <b>${s(t, 3)} cm</b>. Ranges in g/cm² change slowly from one material to the next; ranges in cm change with density.` }; });
  add('protonrange', 'proton', () => { const E = pick([70, 100, 120, 150, 180, 200, 230]), Rg = 0.0022 * Math.pow(E, 1.77);
    return { q: `Using R ≈ 0.0022 × E<sup>1.77</sup> (R in cm of water, E in MeV), estimate the range of ${E} MeV protons in water.`, ans: Rg, unit: 'cm', x: `R ≈ 0.0022 × ${E}<sup>1.77</sup> = 0.0022 × ${s(Math.pow(E, 1.77), 4)} = <b>${s(Rg, 3)} cm</b>.` }; });
  add('protonenergy', 'proton', () => { const d = R(5, 30, 1), E = Math.pow(d / 0.0022, 1 / 1.77);
    return { q: `A target’s distal edge lies ${d} cm deep in water. Using R ≈ 0.0022 × E<sup>1.77</sup> cm, what proton energy has that range?`, ans: E, unit: 'MeV', x: `E = (R ÷ 0.0022)<sup>1/1.77</sup> = (${s(d / 0.0022, 4)})<sup>0.565</sup> = <b>${s(E, 3)} MeV</b>.` }; });
  add('wet', 'proton', () => { const m = pick([['cortical bone', 1.72], ['lung', 0.26], ['PMMA', 1.16], ['aluminium', 2.11]]), t = R(1, 6, 0.5), sh = t * (m[1] - 1);
    return { q: `${t} cm of ${m[0]} (stopping power relative to water ${m[1]}) replaces ${t} cm of water in the path of a proton beam. By how much does the range change? Give a pull-back as a negative number.`, ans: -sh, unit: 'cm', tol: 0.02,
      x: `Water-equivalent thickness = ${t} × ${m[1]} = ${s(t * m[1], 3)} cm in place of ${t} cm, so the range in the patient changes by −(${s(t * m[1], 3)} − ${t}) = <b>${s(-sh, 3)} cm</b>${sh < 0 ? ' (the beam goes deeper)' : ' (the beam stops short)'}.` }; });
  add('nuclear', 'proton', () => { const d = R(5, 30, 1), fr = Math.pow(0.99, d);
    return { q: `If about 1% of the primary protons are removed by nuclear interactions in each centimetre of water, what percentage is left at ${d} cm depth?`, ans: 100 * fr, unit: '%', x: `0.99<sup>${d}</sup> = <b>${s(100 * fr, 3)}%</b> (e<sup>−0.01 × ${d}</sup> gives nearly the same). This loss is one reason the peak-to-entrance ratio falls with range.` }; });

  // ---------- quantities ----------
  add('kcol', 'quantities', () => { const m = pick([[1.25, 0.0297], [6, 0.0181], [2, 0.0261], [0.1, 0.0255]]), phi = pick([1e9, 2e9, 5e9, 1e10]), K = phi * m[0] * m[1] * 1.602e-10;
    return { q: `A fluence of ${s(phi / 1e9, 2)} × 10<sup>9</sup> photons/cm² of ${m[0]} MeV photons crosses a point in water, where μ<sub>en</sub>/ρ = ${m[1]} cm²/g. What is the collision kerma? (1 MeV/g = 1.602 × 10<sup>−10</sup> Gy)`, ans: 1000 * K, unit: 'mGy',
      x: `Energy fluence Ψ = ${s(phi / 1e9, 2)} × 10<sup>9</sup> × ${m[0]} = ${s(phi * m[0], 3)} MeV/cm². K<sub>col</sub> = Ψ × μ<sub>en</sub>/ρ = ${s(phi * m[0] * m[1], 3)} MeV/g = <b>${s(1000 * K, 3)} mGy</b>. Under charged-particle equilibrium this is also the dose.` }; });
  add('dwair', 'quantities', () => { const m = pick([[0.0297, 0.0267, '1.25 MeV'], [0.0255, 0.0233, '100 keV'], [0.0181, 0.0165, '6 MeV']]), Da = R(0.5, 3, 0.1);
    return { q: `At a point where charged-particle equilibrium holds, the dose to a small mass of air is ${Da} Gy in a ${m[2]} photon beam. What would the dose to a small mass of water be at the same point? (μ<sub>en</sub>/ρ: water ${m[0]}, air ${m[1]} cm²/g)`, ans: Da * m[0] / m[1], unit: 'Gy', tol: 0.01,
      x: `Same photon fluence, so the doses are in the ratio of μ<sub>en</sub>/ρ: D<sub>water</sub> = ${Da} × ${m[0]} ÷ ${m[1]} = <b>${s(Da * m[0] / m[1], 3)} Gy</b>.` }; });
  add('exposure', 'quantities', () => { const X = R(1, 9, 0.5);
    return { q: `An exposure of ${X} × 10<sup>−4</sup> C/kg is measured in air. What is the dose to air under charged-particle equilibrium? (W/e = 33.97 J/C)`, ans: X * 1e-4 * 33.97 * 1000, unit: 'mGy',
      x: `D<sub>air</sub> = X × W/e = ${X} × 10<sup>−4</sup> × 33.97 = ${s(X * 1e-4 * 33.97, 3)} J/kg = <b>${s(X * 1e-4 * 33.97 * 1000, 3)} mGy</b>.` }; });
  add('calor', 'quantities', () => { const Dg = R(1, 10, 1);
    return { q: `A water calorimeter absorbs ${Dg} Gy. What temperature rise does it measure, if all the energy appears as heat? (Specific heat of water 4186 J kg⁻¹ K⁻¹)`, ans: Dg / 4186 * 1e3, unit: 'mK',
      x: `ΔT = D ÷ c = ${Dg} ÷ 4186 = ${s(Dg / 4186, 3)} K = <b>${s(Dg / 4186 * 1e3, 3)} mK</b>: about a quarter of a millikelvin per gray, which is why calorimetry belongs to standards laboratories.` }; });
  add('charge', 'cavity', () => { const V = pick([0.6, 0.125, 0.3, 0.015]), Dg = R(1, 3, 0.5), m = V * 1.204e-6, Q = Dg * m / 33.97;
    return { q: `An ionisation chamber has a collecting volume of ${V} cm³ of air (density 1.204 mg/cm³). How much charge of one sign is collected when the dose to that air is ${Dg} Gy? (W/e = 33.97 J/C)`, ans: Q * 1e9, unit: 'nC',
      x: `Mass of air = ${V} × 1.204 × 10<sup>−6</sup> kg = ${s(m, 3)} kg. Q = D × m ÷ (W/e) = ${Dg} × ${s(m, 3)} ÷ 33.97 = <b>${s(Q * 1e9, 3)} nC</b>. Small chambers give small signals.` }; });
  add('braggray', 'cavity', () => { const b = pick([['cobalt-60', 1.133], ['6 MV', 1.120], ['10 MV', 1.106], ['18 MV', 1.093]]), Dg = R(0.5, 2, 0.05);
    return { q: `In a ${b[0]} beam the dose to the air of a small cavity in water is ${Dg} Gy. Taking the water-to-air stopping-power ratio as ${b[1]} and ignoring perturbations, what is the dose to water at that point?`, ans: Dg * b[1], unit: 'Gy', tol: 0.01,
      x: `Bragg-Gray: D<sub>water</sub> = D<sub>air</sub> × (S/ρ)<sub>water,air</sub> = ${Dg} × ${b[1]} = <b>${s(Dg * b[1], 4)} Gy</b>. The ratio falls as beam energy rises, because of the density effect in water. (The ratios quoted are typical values.)` }; });

  // ---------- reference dosimetry ----------
  add('ptp51', 'refdos', () => { const T = R(18, 26, 0.5), P = R(98, 103.5, 0.1), v = (273.2 + T) / 295.2 * 101.33 / P;
    return { q: `TG-51: the water temperature is ${T} °C and the pressure ${f(P, 1)} kPa. What is P<sub>TP</sub>?`, ans: v, unit: '', tol: 0.002, dp: 4,
      x: `P<sub>TP</sub> = [(273.2 + ${T}) ÷ (273.2 + 22.0)] × [101.33 ÷ ${f(P, 1)}] = ${s((273.2 + T) / 295.2, 5)} × ${s(101.33 / P, 5)} = <b>${f(v, 4)}</b>. TG-51 refers readings to 22 °C and 101.33 kPa.` }; });
  add('ktp398', 'refdos', () => { const T = R(18, 26, 0.5), P = R(98, 103.5, 0.1), v = (273.2 + T) / 293.2 * 101.3 / P;
    return { q: `TRS-398: the chamber cavity is at ${T} °C and the pressure is ${f(P, 1)} kPa. What is k<sub>TP</sub>, for reference conditions of 20 °C and 101.3 kPa?`, ans: v, unit: '', tol: 0.002, dp: 4,
      x: `k<sub>TP</sub> = [(273.2 + ${T}) ÷ (273.2 + 20)] × [101.3 ÷ ${f(P, 1)}] = <b>${f(v, 4)}</b>. The same reading corrected to 22 °C (TG-51) would be 0.7% smaller, so the calibration certificate and the correction must use the same reference temperature.` }; });
  add('ppol', 'refdos', () => { const Mp = R(15, 25, 0.01), d = R(-0.012, 0.012, 0.001), Mn = +(Mp * (1 + d)).toFixed(3), v = Math.abs((Mp + Mn) / (2 * Mp));
    return { q: `A chamber reads +${f(Mp, 3)} nC at the polarity used routinely and −${f(Mn, 3)} nC with the polarity reversed. What is the polarity correction (TG-51 P<sub>pol</sub>, TRS-398 k<sub>pol</sub>)?`, ans: v, unit: '', tol: 0.002, dp: 4,
      x: `P<sub>pol</sub> = |M<sup>+</sup> − M<sup>−</sup>| ÷ (2M), with the signed readings: (${f(Mp, 3)} + ${f(Mn, 3)}) ÷ (2 × ${f(Mp, 3)}) = <b>${f(v, 4)}</b>. Both protocols give the same number: the mean of the two magnitudes over the routine one.` }; });
  add('pion', 'refdos', () => { const VH = 300, VL = pick([150, 100]), MH = R(15, 25, 0.01), p = R(1.002, 1.012, 0.001), r = VH / VL, ratio = 1 + (p - 1) * (r - 1) / p, ML = +(MH / ratio).toFixed(3), mr = MH / ML, v = (1 - r) / (mr - r);
    return { q: `Pulsed beam, two-voltage method (TG-51): the raw reading is ${f(MH, 3)} nC at ${VH} V and ${f(ML, 3)} nC at ${VL} V. What is P<sub>ion</sub> at ${VH} V?`, ans: v, unit: '', tol: 0.0015, dp: 4,
      x: `P<sub>ion</sub> = (1 − V<sub>H</sub>/V<sub>L</sub>) ÷ (M<sub>H</sub>/M<sub>L</sub> − V<sub>H</sub>/V<sub>L</sub>) = (1 − ${r}) ÷ (${f(mr, 5)} − ${r}) = <b>${f(v, 4)}</b>. For a continuous beam (cobalt-60) the voltage ratio would be squared.` }; });
  add('pioncont', 'refdos', () => { const VH = 300, VL = 150, MH = R(15, 25, 0.01), ML = +(MH / R(1.001, 1.004, 0.0005)).toFixed(3), mr = MH / ML, v = (1 - 4) / (mr - 4);
    return { q: `Cobalt-60 (a continuous beam), two-voltage method (TG-51): the raw reading is ${f(MH, 3)} nC at 300 V and ${f(ML, 3)} nC at 150 V. What is P<sub>ion</sub> at 300 V?`, ans: v, unit: '', tol: 0.0015, dp: 4,
      x: `Continuous beam: P<sub>ion</sub> = [1 − (V<sub>H</sub>/V<sub>L</sub>)²] ÷ [M<sub>H</sub>/M<sub>L</sub> − (V<sub>H</sub>/V<sub>L</sub>)²] = (1 − 4) ÷ (${f(mr, 5)} − 4) = <b>${f(v, 4)}</b>.` }; });
  add('ks398', 'refdos', () => { const k = pick([[2, 2.337, -3.636, 2.299, 150], [3, 1.198, -0.875, 0.677, 100]]), mr = R(1.003, 1.02, 0.001), v = k[1] + k[2] * mr + k[3] * mr * mr;
    return { q: `TRS-398, pulsed beam: readings at 300 V and ${k[4]} V are in the ratio M<sub>1</sub>/M<sub>2</sub> = ${f(mr, 3)}. With a<sub>0</sub> = ${k[1]}, a<sub>1</sub> = ${k[2]}, a<sub>2</sub> = ${k[3]} for V<sub>1</sub>/V<sub>2</sub> = ${k[0]}, what is k<sub>s</sub>?`, ans: v, unit: '', tol: 0.0015, dp: 4,
      x: `k<sub>s</sub> = a<sub>0</sub> + a<sub>1</sub>(M<sub>1</sub>/M<sub>2</sub>) + a<sub>2</sub>(M<sub>1</sub>/M<sub>2</sub>)² = ${k[1]} + (${k[2]} × ${f(mr, 3)}) + (${k[3]} × ${f(mr * mr, 5)}) = <b>${f(v, 4)}</b>. For small corrections k<sub>s</sub> − 1 ≈ (M<sub>1</sub>/M<sub>2</sub> − 1) ÷ (V<sub>1</sub>/V<sub>2</sub> − 1) = ${f((mr - 1) / (k[0] - 1), 4)}.` }; });
  add('tpr', 'refdos', () => { const p10 = R(63, 81, 0.5), rr = R(0.56, 0.66, 0.005), p20 = +(p10 * rr).toFixed(1), v = 1.2661 * p20 / p10 - 0.0595;
    return { q: `For a 10 × 10 cm² field at SSD 100 cm the percentage depth dose is ${p10}% at 10 cm and ${p20}% at 20 cm. Estimate TPR<sub>20,10</sub>.`, ans: v, unit: '', tol: 0.004, dp: 3,
      x: `TPR<sub>20,10</sub> = 1.2661 × PDD<sub>20,10</sub> − 0.0595 = 1.2661 × ${f(p20 / p10, 4)} − 0.0595 = <b>${f(v, 3)}</b> (TRS-398). The ratio of depth doses is not itself the tissue-phantom ratio, because it contains the inverse-square fall-off.` }; });
  add('ddx', 'refdos', () => { const d = R(73, 86, 0.5), v = (0.8905 + 0.0015 * d) * d;
    return { q: `TG-51, a beam of 10 MV or more: with a 1 mm lead foil 50 cm from the phantom surface, %dd(10)<sub>Pb</sub> = ${d}%. What is %dd(10)<sub>x</sub>?`, ans: v, unit: '%', tol: 0.004,
      x: `%dd(10)<sub>x</sub> = [0.8905 + 0.00150 × %dd(10)<sub>Pb</sub>] × %dd(10)<sub>Pb</sub> = [0.8905 + ${f(0.0015 * d, 4)}] × ${d} = <b>${f(v, 1)}%</b>. The foil swamps the electron contamination with a known amount, which the formula then removes. (Valid for %dd(10)<sub>Pb</sub> of 73% or more.)` }; });
  add('r50', 'refdos', () => { const i50 = R(2.2, 8, 0.1), r50 = 1.029 * i50 - 0.06, dref = 0.6 * r50 - 0.1;
    return { q: `An electron beam’s depth-ionisation curve falls to 50% at I<sub>50</sub> = ${f(i50, 1)} cm. What is the reference depth d<sub>ref</sub> for calibration?`, ans: dref, unit: 'cm', tol: 0.01,
      x: `R<sub>50</sub> = 1.029 × I<sub>50</sub> − 0.06 = ${f(r50, 2)} cm (for I<sub>50</sub> between 2 and 10 cm). d<sub>ref</sub> = 0.6 × R<sub>50</sub> − 0.1 = <b>${f(dref, 2)} cm</b>. The same relations appear in TG-51 and TRS-398.` }; });
  add('kr50', 'refdos', () => { const r50 = R(2.2, 8.8, 0.2), v = 0.9905 + 0.0710 * Math.exp(-r50 / 3.67);
    return { q: `TG-51: what is k′<sub>R50</sub> for a Farmer-type cylindrical chamber in an electron beam with R<sub>50</sub> = ${f(r50, 1)} cm?`, ans: v, unit: '', tol: 0.002, dp: 4,
      x: `k′<sub>R50</sub> = 0.9905 + 0.0710 × e<sup>−R50/3.67</sup> = 0.9905 + 0.0710 × ${s(Math.exp(-r50 / 3.67), 4)} = <b>${f(v, 4)}</b> (cylindrical chambers, R<sub>50</sub> from 2 to 9 cm).` }; });
  add('kqfit', 'refdos', () => { const d = R(64, 85, 0.5), v = 0.9882 + 1.486e-3 * d - 2.140e-5 * d * d;
    return { q: `The TG-51 addendum gives k<sub>Q</sub> = A + B × 10<sup>−3</sup> × %dd(10)<sub>x</sub> + C × 10<sup>−5</sup> × (%dd(10)<sub>x</sub>)². For one Farmer-type chamber A = 0.9882, B = 1.486, C = −2.140. What is k<sub>Q</sub> at %dd(10)<sub>x</sub> = ${d}%?`, ans: v, unit: '', tol: 0.0015, dp: 4,
      x: `k<sub>Q</sub> = 0.9882 + 1.486 × 10<sup>−3</sup> × ${d} − 2.140 × 10<sup>−5</sup> × ${d}² = 0.9882 + ${f(1.486e-3 * d, 4)} − ${f(2.140e-5 * d * d, 4)} = <b>${f(v, 4)}</b>. The fit is valid from 63% to 86%.` }; });
  add('dosefull', 'refdos', () => { const M = R(13, 16, 0.01), ptp = R(0.985, 1.02, 0.001), pion = R(1.002, 1.008, 0.001), ppol = R(0.998, 1.003, 0.001), pel = 1.000, kq = R(0.968, 0.995, 0.001), N = R(5.2, 5.5, 0.01), pdd = R(66, 80, 0.5);
    const Mc = M * ptp * pion * ppol * pel, Dw = Mc * kq * N, per = Dw / 100, dm = per / (pdd / 100);
    return { q: `100 MU gives a raw reading of ${f(M, 2)} nC at 10 cm depth (SSD 100 cm, 10 × 10 cm²). P<sub>TP</sub> = ${f(ptp, 3)}, P<sub>ion</sub> = ${f(pion, 3)}, P<sub>pol</sub> = ${f(ppol, 3)}, P<sub>elec</sub> = 1.000, k<sub>Q</sub> = ${f(kq, 3)}, N<sub>D,w</sub> = ${f(N, 2)} cGy/nC, and the percentage depth dose at 10 cm is ${pdd}%. What is the dose per monitor unit at the depth of maximum?`, ans: dm, unit: 'cGy/MU', tol: 0.004, dp: 3,
      x: `M = ${f(M, 2)} × ${f(ptp, 3)} × ${f(pion, 3)} × ${f(ppol, 3)} × 1.000 = ${f(Mc, 3)} nC. D<sub>w</sub> at 10 cm = M × k<sub>Q</sub> × N<sub>D,w</sub> = ${f(Mc, 3)} × ${f(kq, 3)} × ${f(N, 2)} = ${f(Dw, 2)} cGy, that is ${f(per, 4)} cGy/MU. At the depth of maximum: ${f(per, 4)} ÷ ${f(pdd / 100, 3)} = <b>${f(dm, 3)} cGy/MU</b>.` }; });

  // ---------- photon beams ----------
  add('isl', 'xbeam', () => { const d1 = pick([80, 100]), d2 = pick([110, 120, 150, 200, 300]), r = R(200, 600, 50);
    return { q: `The dose rate in air on the axis is ${r} cGy/min at ${d1} cm from the source. What is it at ${d2} cm, ignoring attenuation and scatter in air?`, ans: r * (d1 / d2) * (d1 / d2), unit: 'cGy/min',
      x: `Inverse square: ${r} × (${d1}/${d2})² = ${r} × ${s((d1 / d2) * (d1 / d2), 4)} = <b>${s(r * (d1 / d2) * (d1 / d2), 3)} cGy/min</b>.` }; });
  add('mayneord', 'xbeam', () => { const b = pick([[1.5, 67], [0.5, 59], [2.5, 74]]), f1 = 100, f2 = pick([80, 120, 140, 200]), d = 10, F = Math.pow((f2 + b[0]) / (f1 + b[0]), 2) * Math.pow((f1 + d) / (f2 + d), 2);
    return { q: `A beam has a percentage depth dose of ${b[1]}% at 10 cm for SSD 100 cm (depth of maximum ${b[0]} cm). Use the Mayneord factor to estimate it at SSD ${f2} cm for the same field size at the surface.`, ans: b[1] * F, unit: '%', tol: 0.006,
      x: `F = [(f<sub>2</sub> + d<sub>m</sub>)/(f<sub>1</sub> + d<sub>m</sub>)]² × [(f<sub>1</sub> + d)/(f<sub>2</sub> + d)]² = (${f2 + b[0]}/${f1 + b[0]})² × (${f1 + d}/${f2 + d})² = ${s(F, 4)}. New value = ${b[1]} × ${s(F, 4)} = <b>${f(b[1] * F, 1)}%</b>. The factor corrects only the inverse-square part, so it slightly overestimates the change for large fields.` }; });
  add('eqsq', 'xbeam', () => { const a = R(4, 12, 1), b = R(14, 30, 2), e = 2 * a * b / (a + b);
    return { q: `What is the equivalent square of a ${a} × ${b} cm² rectangular field, by the area-to-perimeter rule?`, ans: e, unit: 'cm', x: `Side = 4 × area ÷ perimeter = 2ab ÷ (a + b) = 2 × ${a} × ${b} ÷ ${a + b} = <b>${s(e, 3)} cm</b>. The rule works because fields with the same area-to-perimeter ratio have similar scatter on the axis; it becomes less accurate for very elongated fields.` }; });
  add('mussd', 'xbeam', () => { const Dp = R(150, 300, 10), pdd = R(60, 85, 0.5), scp = R(0.96, 1.05, 0.005), mu = Dp / (1.0 * scp * pdd / 100);
    return { q: `SSD set-up at 100 cm. The machine gives 1.000 cGy/MU at the depth of maximum for a 10 × 10 cm² field at SSD 100 cm. Prescribed: ${Dp} cGy at a depth where the percentage depth dose is ${pdd}%; the total scatter factor for the field is ${f(scp, 3)}. How many monitor units?`, ans: mu, unit: 'MU', tol: 0.006,
      x: `MU = D ÷ (output × S<sub>c,p</sub> × PDD/100) = ${Dp} ÷ (1.000 × ${f(scp, 3)} × ${f(pdd / 100, 3)}) = <b>${f(mu, 0)} MU</b>.` }; });
  add('musad', 'xbeam', () => { const Dp = R(150, 300, 10), tmr = R(0.65, 0.92, 0.005), scp = R(0.96, 1.05, 0.005), mu = Dp / (scp * tmr);
    return { q: `Isocentric set-up. The machine gives 1.000 cGy/MU at the isocentre at the depth of maximum for a 10 × 10 cm² field. Prescribed: ${Dp} cGy at the isocentre, where TMR = ${f(tmr, 3)}; total scatter factor ${f(scp, 3)}. How many monitor units?`, ans: mu, unit: 'MU', tol: 0.006,
      x: `MU = D ÷ (output × S<sub>c,p</sub> × TMR) = ${Dp} ÷ (1.000 × ${f(scp, 3)} × ${f(tmr, 3)}) = <b>${f(mu, 0)} MU</b>. No inverse-square term is needed, because the point of calculation is at the calibration distance.` }; });
  add('penumbra', 'xbeam', () => { const sz = pick([0.2, 0.3, 1.5, 2]), scd = pick([40, 45, 50]), ssd = 100, d = pick([0, 5, 10, 20]), p = sz * (ssd + d - scd) / scd;
    return { q: `A source ${sz} cm across is collimated by an edge ${scd} cm from it. What is the width of the geometric penumbra at ${d ? d + ' cm depth with' : 'the surface, with'} SSD ${ssd} cm?`, ans: p * 10, unit: 'mm', tol: 0.02,
      x: `By similar triangles, P = s × (SSD + d − SCD) ÷ SCD = ${sz} × (${ssd + d} − ${scd}) ÷ ${scd} = ${s(p, 3)} cm = <b>${s(p * 10, 3)} mm</b>. A cobalt source of 1.5 to 2 cm gives a penumbra of centimetres; a linac focal spot of a few millimetres gives millimetres.` }; });
  add('diverge', 'xbeam', () => { const fs = R(5, 30, 1), d = pick([5, 10, 15, 20]), v = fs * (100 + d) / 100;
    return { q: `A field is ${fs} cm wide at the surface, 100 cm from the source. How wide is it at ${d} cm depth?`, ans: v, unit: 'cm', x: `The edges diverge from the source: ${fs} × (100 + ${d}) ÷ 100 = <b>${s(v, 3)} cm</b>.` }; });
  add('wedgemu', 'xbeam', () => { const mu = R(80, 250, 5), wf = R(0.25, 0.75, 0.01);
    return { q: `An open field needs ${mu} MU. The same dose is to be given through a wedge whose wedge factor is ${f(wf, 2)}. How many monitor units?`, ans: mu / wf, unit: 'MU', tol: 0.006, x: `The wedge transmits ${f(wf * 100, 0)}% on the axis, so MU = ${mu} ÷ ${f(wf, 2)} = <b>${f(mu / wf, 0)} MU</b>.` }; });

  // ---------- electron beams ----------
  add('e0', 'ebeam', () => { const r50 = R(1.8, 8, 0.1);
    return { q: `An electron beam has R<sub>50</sub> = ${f(r50, 1)} cm in water. Estimate its mean energy at the surface.`, ans: 2.33 * r50, unit: 'MeV', x: `Ē<sub>0</sub> = 2.33 MeV/cm × R<sub>50</sub> = 2.33 × ${f(r50, 1)} = <b>${s(2.33 * r50, 3)} MeV</b>.` }; });
  add('ez', 'ebeam', () => { const E = pick([6, 9, 12, 15, 18]), rp = E / 2, z = +(rp * R(0.2, 0.8, 0.1)).toFixed(1), v = E * (1 - z / rp);
    return { q: `An electron beam has a mean energy of ${E} MeV at the surface and a practical range of ${rp} cm. Estimate the mean energy at ${z} cm depth.`, ans: v, unit: 'MeV', x: `Ē<sub>z</sub> = Ē<sub>0</sub> × (1 − z/R<sub>p</sub>) = ${E} × (1 − ${z}/${rp}) = <b>${s(v, 3)} MeV</b>. This is the energy to use when choosing internal shielding at that depth.` }; });
  add('eshield', 'ebeam', () => { const E = R(3, 14, 0.5);
    return { q: `Electrons reaching a shield have a mean energy of ${E} MeV. Using the rule of about 0.5 mm of lead per MeV, plus 1 mm for safety, what thickness of lead is needed?`, ans: 0.5 * E + 1, unit: 'mm', x: `0.5 mm × ${E} + 1 mm = <b>${s(0.5 * E + 1, 3)} mm</b>. Thinner than that and the lead mostly adds bremsstrahlung and scatter; too close to the skin and backscatter from the lead raises the dose upstream.` }; });
  add('epick', 'ebeam', () => { const d = R(1.5, 4.5, 0.1);
    return { q: `A target extends to ${f(d, 1)} cm depth and must lie within the 90% isodose. Using R<sub>90</sub> ≈ E/4 cm, what is the lowest electron energy that will do?`, ans: 4 * d, unit: 'MeV', tol: 0.02, x: `E ≈ 4 × ${f(d, 1)} = <b>${s(4 * d, 3)} MeV</b>; in practice choose the next available energy above it.` }; });
  add('essd', 'ebeam', () => { const fe = R(82, 95, 1), g = pick([5, 10, 15]), dm = pick([1.5, 2, 2.5]), v = Math.pow((fe + dm) / (fe + dm + g), 2);
    return { q: `An electron beam has an effective SSD of ${fe} cm and a depth of maximum of ${dm} cm. By what factor does the output fall if the patient is ${g} cm further away than standard?`, ans: v, unit: '', tol: 0.006, dp: 3,
      x: `Inverse square from the effective source: [(${fe} + ${dm}) ÷ (${fe} + ${dm} + ${g})]² = <b>${f(v, 3)}</b>. The effective SSD is shorter than the nominal 100 cm because the electrons scatter in the foils and air.` }; });

  // ---------- magnetic fields ----------
  add('radius', 'mrl', () => { const T = pick([0.5, 1, 2, 4, 6]), Bf = pick([0.35, 0.5, 1.0, 1.5]), p = Math.sqrt(T * T + 2 * T * 0.511), r = p / (2.998 * Bf);
    return { q: `What is the radius of curvature in vacuum of an electron of kinetic energy ${T} MeV moving at right angles to a ${Bf} T field? Use r [cm] = p [MeV/c] ÷ (2.998 B [T]) and pc = √(T² + 2T × 0.511).`, ans: r * 10, unit: 'mm',
      x: `pc = √(${T}² + 2 × ${T} × 0.511) = ${s(p, 4)} MeV. r = ${s(p, 4)} ÷ (2.998 × ${Bf}) = ${s(r, 3)} cm = <b>${s(r * 10, 3)} mm</b>. In water the electron scatters long before it completes a turn; in air it does not.` }; });

  // ---------- shielding ----------
  add('primary', 'shield', () => { const b = pick([['6 MV', 37, 33], ['10 MV', 41, 37], ['15 MV', 44, 41], ['18 MV', 45, 43]]), P = pick([[0.1, 'a controlled area (0.1 mSv/week)'], [0.02, 'an uncontrolled area (0.02 mSv/week)']]), W = pick([500, 750, 1000]), U = 0.25, T = pick([1, 0.2, 0.05]), d = R(5, 8, 0.5);
    const Bt = P[0] * 1e-3 * d * d / (W * U * T), n = -Math.log10(Bt), t = b[1] + (n - 1) * b[2];
    return { q: `Primary barrier for ${b[0]} protecting ${P[1]}: workload ${W} Gy/week at 1 m, use factor 0.25, occupancy ${T}, distance ${d} m. With TVL<sub>1</sub> = ${b[1]} cm and TVL<sub>e</sub> = ${b[2]} cm of concrete (NCRP 151), what thickness is needed?`, ans: t, unit: 'cm', tol: 0.01,
      x: `B = P d² ÷ (W U T) = ${P[0]} × 10<sup>−3</sup> × ${d}² ÷ (${W} × 0.25 × ${T}) = ${s(Bt, 3)}. n = −log<sub>10</sub>B = ${s(n, 4)} tenth-value layers. Thickness = TVL<sub>1</sub> + (n − 1) × TVL<sub>e</sub> = ${b[1]} + ${s(n - 1, 4)} × ${b[2]} = <b>${f(t, 0)} cm</b>.` }; });
  add('leakage', 'shield', () => { const P = pick([0.1, 0.02]), W = pick([500, 1000]), T = pick([1, 0.2]), d = R(4, 7, 0.5), Bt = P * 1e-3 * d * d / (1e-3 * W * T), n = -Math.log10(Bt);
    return { q: `Leakage through a secondary barrier: design goal ${P} mSv/week, workload ${W} Gy/week, occupancy ${T}, distance ${d} m from the target. Head leakage is 0.1% of the useful beam. How many tenth-value layers does the barrier need for leakage alone?`, ans: n, unit: 'TVL', tol: 0.01,
      x: `B<sub>L</sub> = P d² ÷ (10<sup>−3</sup> W T) = ${P} × 10<sup>−3</sup> × ${d}² ÷ (10<sup>−3</sup> × ${W} × ${T}) = ${s(Bt, 3)}; n = −log<sub>10</sub>B<sub>L</sub> = <b>${s(n, 3)} TVL</b>. No use factor appears: leakage goes in every direction whenever the beam is on.` }; });
  add('imrt', 'shield', () => { const W = pick([400, 500, 600]), frac = pick([0.5, 0.75, 1]), C = pick([3, 4, 5]), WL = W * (1 - frac) + W * frac * C;
    return { q: `A linac delivers ${W} Gy/week at the isocentre, ${frac * 100}% of it with intensity-modulated fields that need ${C} times the monitor units of conventional fields for the same dose. What workload should be used for the leakage calculation?`, ans: WL, unit: 'Gy/week',
      x: `Leakage follows monitor units, not dose: W<sub>L</sub> = ${W} × ${f(1 - frac, 2)} + ${W} × ${frac} × ${C} = <b>${s(WL, 4)} Gy/week</b>. The primary and patient-scatter workloads stay at ${W} Gy/week.` }; });

  // ---------- Monte Carlo ----------
  add('mcn', 'mc', () => { const u1 = pick([2, 1.5, 1, 0.8]), u2 = pick([0.5, 0.3, 0.2, 0.1]), N = pick([1, 2, 5, 10]);
    return { q: `A simulation of ${N} million histories gives a statistical uncertainty of ${u1}%. How many million histories are needed for ${u2}%?`, ans: N * (u1 / u2) * (u1 / u2), unit: 'million',
      x: `Uncertainty falls as 1/√N, so N<sub>2</sub> = N<sub>1</sub> × (u<sub>1</sub>/u<sub>2</sub>)² = ${N} × (${u1}/${u2})² = <b>${s(N * (u1 / u2) * (u1 / u2), 3)} million</b>.` }; });
  add('mceff', 'mc', () => { const s1 = R(0.8, 2, 0.1), t1 = R(10, 60, 5), s2 = +(s1 * R(0.4, 0.9, 0.1)).toFixed(2), t2 = +(t1 * R(0.6, 2.5, 0.1)).toFixed(0), g = (s1 * s1 * t1) / (s2 * s2 * t2);
    return { q: `Without variance reduction a run reaches ${f(s1, 1)}% uncertainty in ${t1} minutes. With it, a run reaches ${f(s2, 2)}% in ${t2} minutes. By what factor has the efficiency ε = 1/(s²T) improved?`, ans: g, unit: '', tol: 0.02,
      x: `ε<sub>2</sub>/ε<sub>1</sub> = (s<sub>1</sub>² T<sub>1</sub>) ÷ (s<sub>2</sub>² T<sub>2</sub>) = (${f(s1, 1)}² × ${t1}) ÷ (${f(s2, 2)}² × ${t2}) = <b>${s(g, 3)}</b>. A technique that lowers the variance but costs more time than it saves has a factor below 1.` }; });
  add('mcpath', 'mc', () => { const xi = R(0.05, 0.95, 0.05), mu = pick([0.0707, 0.0632, 0.0494, 0.80]), sp = -Math.log(xi) / mu;
    return { q: `A photon’s distance to its next interaction is sampled as s = −ln(ξ)/μ. With μ = ${mu} cm⁻¹ and a random number ξ = ${f(xi, 2)}, what distance is sampled?`, ans: sp, unit: 'cm',
      x: `s = −ln(${f(xi, 2)}) ÷ ${mu} = ${s(-Math.log(xi), 4)} ÷ ${mu} = <b>${s(sp, 3)} cm</b>. Averaged over many random numbers this gives the mean free path, 1/μ = ${s(1 / mu, 3)} cm.` }; });

  // ---------- the calculations behind the newer drills, kept apart so that each can be tested against a hand-worked case ----------
  const M = BL.drillMath = {
    decay: (A0, t, T) => A0 * Math.pow(2, -t / T),
    pointRate: (Sk, lam, r) => Sk * lam / (r * r),                    // Sk in U (cGy cm² h⁻¹), Λ in cm⁻², r in cm: cGy/h
    dwellSeconds: (Gy, Sk, lam, r) => Gy * 100 / M.pointRate(Sk, lam, r) * 3600,
    permanentDose: (rate0, halfLifeDays) => rate0 * halfLifeDays * 24 / Math.LN2 / 100,   // cGy/h and days: total dose in Gy
    bed: (n, d, ab) => n * d * (1 + d / ab),
    eqd2: (n, d, ab) => n * d * (d + ab) / (2 + ab),
    sameBedDose: (bed, n, ab) => (-ab + Math.sqrt(ab * ab + 4 * ab * bed / n)) / 2,
    survival: (a, b, D) => Math.exp(-a * D - b * D * D),
    muSad: (D, sc, sp, tmr, wf, tf, oar) => D / (sc * sp * tmr * wf * tf * oar),
    muSsd: (D, scp, pdd, ssd, ssd0, dm) => D / (scp * pdd / 100 * Math.pow((ssd0 + dm) / (ssd + dm), 2)),
    tvlThickness: (B, t1, te) => { const n = -Math.log10(B); return n <= 1 ? n * t1 : t1 + (n - 1) * te; },
    tvlTransmission: (t, t1, te) => (t <= t1 ? Math.pow(10, -t / t1) : Math.pow(10, -(1 + (t - t1) / te))),
    scatterB: (P, dsca, dsec, a, W, T, F) => P * dsca * dsca * dsec * dsec * 400 / (a * W * T * F),
    huMu: (hu, muw) => muw * (1 + hu / 1000),
    huRed: hu => (hu <= 0 ? 1 + 0.001 * hu : 1 + 0.0005 * hu),
    vanHerk: (Sigma, sigma) => 2.5 * Sigma + 0.7 * sigma,
    quad: (...a) => Math.sqrt(a.reduce((q, x) => q + x * x, 0)),
    poissonPct: N => 100 / Math.sqrt(N),
    countsFor: pct => Math.pow(100 / pct, 2),
    netRate: (g, tg, b, tb) => g / tg - b / tb,
    netSd: (g, tg, b, tb) => Math.sqrt(g / (tg * tg) + b / (tb * tb)),
  };

  // ---------- brachytherapy ----------
  const UNIT = '(1 U = 1 μGy m² h⁻¹ = 1 cGy cm² h⁻¹)';
  add('bdecay', 'brachysources', () => { const S0 = R(20000, 50000, 1000), t = R(10, 120, 5), S = M.decay(S0, t, 73.8);
    return { q: `An iridium-192 source (half-life 73.8 days) had an air-kerma strength of ${S0} U when it was calibrated. What is its air-kerma strength ${t} days later? ${UNIT}`, ans: S, unit: 'U',
      x: `S<sub>K</sub> = S<sub>K,0</sub> × 2<sup>−t/T½</sup> = ${S0} × 2<sup>−${t}/73.8</sup> = ${S0} × ${s(Math.pow(2, -t / 73.8), 4)} = <b>${s(S, 4)} U</b>. The dose rate at any distance falls by the same factor.` }; });
  add('bisl', 'brachysources', () => { const r1 = R(150, 900, 10) / 100, d = R(2, 6, 0.5), v = r1 / (d * d);
    return { q: `A point-like iridium-192 source gives ${f(r1, 2)} Gy/h at 1 cm in water. Treating it as a point source and ignoring attenuation and scatter in the tissue, what is the dose rate at ${d} cm?`, ans: v, unit: 'Gy/h',
      x: `Inverse square: ${f(r1, 2)} × (1 ÷ ${d})² = ${f(r1, 2)} ÷ ${s(d * d, 4)} = <b>${s(v, 3)} Gy/h</b>. Close to a source this is the dominant effect: moving a point from 1 cm to 2 cm cuts the dose rate to a quarter. Tissue attenuation and scatter roughly compensate each other over a few centimetres for this isotope, but not for a low-energy one.` }; });
  add('bkerma', 'brachysources', () => { const S = R(20000, 50000, 1000), lam = pick([1.10, 1.11, 1.12]), r = R(0.5, 4, 0.5), v = M.pointRate(S, lam, r);
    return { q: `A point source has an air-kerma strength of ${S} U ${UNIT} and a dose-rate constant of ${f(lam, 2)} cGy h⁻¹ U⁻¹ (that is, ${f(lam, 2)} cm⁻² at the reference distance of 1 cm). Taking the radial dose function and anisotropy as 1 and the geometry function as 1/r², what is the dose rate in water at ${r} cm?`, ans: v / 100, unit: 'Gy/h',
      x: `Ḋ(r) = S<sub>K</sub> × Λ × (1 cm ÷ r)² = ${S} × ${f(lam, 2)} ÷ ${s(r * r, 3)} = ${s(v, 4)} cGy/h = <b>${s(v / 100, 3)} Gy/h</b>.` }; });
  add('btime', 'brachyplanning', () => { const S = R(20000, 50000, 1000), lam = 1.11, r = R(1, 3, 0.5), D = R(2, 8, 0.5), t = M.dwellSeconds(D, S, lam, r);
    return { q: `A single dwell position of a point-like iridium-192 source (air-kerma strength ${S} U ${UNIT}, dose-rate constant ${lam} cGy h⁻¹ U⁻¹) is to give ${D} Gy at ${r} cm. Using the inverse square law only, how long must the source dwell?`, ans: t, unit: 's',
      x: `Dose rate = ${S} × ${lam} ÷ ${s(r * r, 3)} = ${s(M.pointRate(S, lam, r), 4)} cGy/h = ${s(M.pointRate(S, lam, r) / 3600, 4)} cGy/s. Time = ${D * 100} cGy ÷ ${s(M.pointRate(S, lam, r) / 3600, 4)} cGy/s = <b>${s(t, 3)} s</b>. A real plan sums many dwell positions, and the source decays between treatments.` }; });
  add('permimp', 'ldrbrachy', () => { const iso = pick([['iodine-125', 59.4], ['palladium-103', 17.0]]), r0 = R(4, 20, 0.5), D = M.permanentDose(r0, iso[1]);
    return { q: `A permanent implant of ${iso[0]} (half-life ${iso[1]} days) starts at an initial dose rate of ${r0} cGy/h at a point in the target. Ignoring any other effect, what total dose will the point receive as the source decays away completely?`, ans: D, unit: 'Gy',
      x: `Total dose = initial dose rate × mean life = ${r0} cGy/h × (${iso[1]} × 24 h ÷ 0.693) = ${r0} × ${s(iso[1] * 24 / Math.LN2, 4)} cGy = ${s(r0 * iso[1] * 24 / Math.LN2, 4)} cGy = <b>${s(D, 3)} Gy</b>. The mean life is 1.44 half-lives, which is why a permanent implant delivers its dose over several half-lives.` }; });

  // ---------- radiobiology ----------
  add('bed', 'fractionation', () => { const n = pick([5, 10, 15, 20, 25, 30, 33, 35]), d = pick([1.8, 2, 2.5, 3, 4, 5, 6, 8]), ab = pick([2, 3, 3.5, 10]), v = M.bed(n, d, ab);
    return { q: `A course gives ${n} fractions of ${d} Gy. What is the biologically effective dose (BED) for tissue with α/β = ${ab} Gy, ignoring repopulation?`, ans: v, unit: 'Gy',
      x: `BED = n d (1 + d ÷ (α/β)) = ${n} × ${d} × (1 + ${d} ÷ ${ab}) = ${n * d} × ${s(1 + d / ab, 4)} = <b>${s(v, 4)} Gy</b> (sometimes written Gy<sub>${ab}</sub>).` }; });
  add('eqd2', 'fractionation', () => { const n = pick([5, 8, 10, 15, 20, 25]), d = pick([2.5, 3, 4, 5, 6, 8]), ab = pick([2, 3, 10]), v = M.eqd2(n, d, ab);
    return { q: `${n} fractions of ${d} Gy are given. What is the equivalent dose in 2 Gy fractions (EQD2) for tissue with α/β = ${ab} Gy?`, ans: v, unit: 'Gy',
      x: `EQD2 = n d (d + α/β) ÷ (2 + α/β) = ${n * d} × (${d} + ${ab}) ÷ (${2 + ab}) = ${n * d} × ${s((d + ab) / (2 + ab), 4)} = <b>${s(v, 4)} Gy</b>. Check: BED = ${s(M.bed(n, d, ab), 4)} Gy, and EQD2 = BED ÷ (1 + 2/${ab}).` }; });
  add('bedequiv', 'fractionation', () => { const n1 = pick([20, 25, 30, 33]), d1 = pick([2, 2.5]), n2 = pick([3, 5, 8, 10]), ab = pick([3, 10]), bed = M.bed(n1, d1, ab), d2 = M.sameBedDose(bed, n2, ab);
    return { q: `A schedule of ${n1} × ${d1} Gy is to be replaced by ${n2} fractions with the same BED, for α/β = ${ab} Gy. What dose per fraction is needed?`, ans: d2, unit: 'Gy', tol: 0.01,
      x: `BED of the first schedule = ${n1} × ${d1} × (1 + ${d1}/${ab}) = ${s(bed, 4)} Gy. For ${n2} fractions: ${n2} d (1 + d/${ab}) = ${s(bed, 4)}, a quadratic d² + ${ab}d − ${s(ab * bed / n2, 4)} = 0, so d = [−${ab} + √(${ab}² + 4 × ${s(ab * bed / n2, 4)})] ÷ 2 = <b>${s(d2, 3)} Gy</b>. Total dose ${s(n2 * d2, 3)} Gy.` }; });
  add('lqsurv', 'cellradbio', () => { const a = pick([0.15, 0.2, 0.3, 0.4]), b = pick([0.02, 0.03, 0.05]), D = pick([2, 4, 6, 8]), v = M.survival(a, b, D);
    return { q: `In the linear-quadratic model a cell line has α = ${a} Gy⁻¹ and β = ${b} Gy⁻². What fraction of cells survive a single dose of ${D} Gy?`, ans: v, unit: '', dp: 4, tol: 0.015,
      x: `S = exp(−αD − βD²) = exp(−${a} × ${D} − ${b} × ${D}²) = exp(−${s(a * D + b * D * D, 4)}) = <b>${s(v, 3)}</b>. The α/β ratio here is ${s(a / b, 3)} Gy, the dose at which the linear and quadratic contributions to cell killing are equal.` }; });

  // ---------- monitor units ----------
  add('mufull', 'xbeam', () => { const D = R(150, 300, 10), sc = R(0.97, 1.04, 0.005), sp = R(0.97, 1.03, 0.005), tmr = R(0.7, 0.92, 0.005), wf = pick([1, 0.62, 0.7, 0.85]), tf = pick([1, 0.97, 0.98]), oar = R(0.98, 1.04, 0.005), mu = M.muSad(D, sc, sp, tmr, wf, tf, oar);
    return { q: `Isocentric set-up, calibration 1.000 cGy/MU at the depth of maximum in a 10 × 10 cm² field at the isocentre. Prescription ${D} cGy at the isocentre. Collimator scatter factor ${f(sc, 3)}, phantom scatter factor ${f(sp, 3)}, TMR ${f(tmr, 3)}, wedge factor ${f(wf, 2)}, tray factor ${f(tf, 2)}, off-axis ratio ${f(oar, 3)}. How many monitor units?`, ans: mu, unit: 'MU', tol: 0.006,
      x: `MU = D ÷ (S<sub>c</sub> × S<sub>p</sub> × TMR × WF × TF × OAR) = ${D} ÷ (${f(sc, 3)} × ${f(sp, 3)} × ${f(tmr, 3)} × ${f(wf, 2)} × ${f(tf, 2)} × ${f(oar, 3)}) = ${D} ÷ ${s(sc * sp * tmr * wf * tf * oar, 5)} = <b>${f(mu, 0)} MU</b>.` }; });
  add('mussdfull', 'xbeam', () => { const D = R(150, 300, 10), scp = R(0.97, 1.04, 0.005), pdd = R(60, 88, 0.5), ssd = pick([90, 95, 105, 110, 120]), dm = pick([1.5, 2]), mu = M.muSsd(D, scp, pdd, ssd, 100, dm);
    return { q: `SSD technique at SSD ${ssd} cm. The machine gives 1.000 cGy/MU at the depth of maximum (${dm} cm) for 10 × 10 cm² at SSD 100 cm. Prescription ${D} cGy at a depth where the percentage depth dose for this SSD and field is ${pdd}%. The total scatter factor for the field is ${f(scp, 3)}. Allow for the distance from the source to the depth of maximum. How many monitor units?`, ans: mu, unit: 'MU', tol: 0.008,
      x: `Inverse-square factor = [(100 + ${dm}) ÷ (${ssd} + ${dm})]² = ${s(Math.pow((100 + dm) / (ssd + dm), 2), 4)}. MU = D ÷ (S<sub>c,p</sub> × PDD/100 × ISF) = ${D} ÷ (${f(scp, 3)} × ${f(pdd / 100, 3)} × ${s(Math.pow((100 + dm) / (ssd + dm), 2), 4)}) = <b>${f(mu, 0)} MU</b>.` }; });

  // ---------- shielding ----------
  add('tvlthick', 'shield', () => { const t1 = pick([37, 41, 44, 45]), te = pick([33, 37, 41, 43]), B = pick([2e-2, 5e-3, 1e-3, 2e-4, 5e-5, 1e-5]), t = M.tvlThickness(B, t1, te), n = -Math.log10(B);
    return { q: `A concrete barrier must transmit a fraction ${B} of the radiation. The first tenth-value layer is ${t1} cm and the equilibrium tenth-value layer ${te} cm. What thickness is needed?`, ans: t, unit: 'cm', tol: 0.01,
      x: `n = −log<sub>10</sub>(${B}) = ${s(n, 4)} tenth-value layers. Thickness = TVL<sub>1</sub> + (n − 1) × TVL<sub>e</sub> = ${t1} + ${s(n - 1, 4)} × ${te} = <b>${f(t, 1)} cm</b>. The first layer is thicker because the beam is softened as it goes through.` }; });
  add('tvltrans', 'shield', () => { const t1 = pick([37, 41, 44]), te = pick([33, 37, 41]), t = R(80, 200, 5), B = M.tvlTransmission(t, t1, te);
    return { q: `A concrete barrier is ${t} cm thick. For the beam, the first tenth-value layer is ${t1} cm and the equilibrium tenth-value layer ${te} cm. What fraction of the radiation does it transmit?`, ans: B, unit: '', tol: 0.03, dp: 6,
      x: `Layers beyond the first = (${t} − ${t1}) ÷ ${te} = ${s((t - t1) / te, 4)}; total = ${s(1 + (t - t1) / te, 4)} tenth-value layers. Transmission = 10<sup>−${s(1 + (t - t1) / te, 4)}</sup> = <b>${s(B, 3)}</b>.` }; });
  add('scatterbarrier', 'shield', () => { const P = pick([1e-4, 2e-5]), ds = pick([1, 1.2]), dd = R(3, 6, 0.5), a = pick([1e-3, 5e-4, 2e-4]), W = pick([500, 1000]), T = pick([1, 0.2]), F = pick([400, 1600]), B = M.scatterB(P, ds, dd, a, W, T, F), n = -Math.log10(B);
    return { q: `Patient-scatter barrier: design goal ${P} Gy/week, workload ${W} Gy/week at 1 m, occupancy ${T}, field area ${F} cm², scatter fraction a = ${a} (for the angle concerned, at 1 m from a 400 cm² field), distance from the source to the patient ${ds} m, from the patient to the point ${dd} m. Using B = P d<sub>sca</sub>² d<sub>sec</sub>² × 400 ÷ (a W T F), how many tenth-value layers does the barrier need for scatter alone?`, ans: n, unit: 'TVL', tol: 0.015,
      x: `B = ${P} × ${ds}² × ${dd}² × 400 ÷ (${a} × ${W} × ${T} × ${F}) = ${s(B, 3)}. n = −log<sub>10</sub>B = <b>${s(n, 3)} TVL</b>. The scattered radiation is assumed to have the same energy as the useful beam, which is on the safe side for the larger angles.` }; });
  add('roomtvl', 'roomshielding', () => { const D = pick([5, 20, 80, 300]), P = pick([0.02, 0.1, 1]), tvl = pick([0.9, 1.6, 4.2, 6.5]), n = Math.log10(D / P), t = n * tvl;
    return { q: `The unshielded dose at a point beyond a wall would be ${D} mSv in a year. The design limit there is ${P} mSv a year. The tenth-value layer of the wall material for the radiation is ${tvl} cm. What thickness is needed?`, ans: t, unit: 'cm', tol: 0.015,
      x: `Reduction needed = ${D} ÷ ${P} = ${s(D / P, 4)}, which is ${s(n, 4)} tenth-value layers. Thickness = ${s(n, 4)} × ${tvl} cm = <b>${s(t, 3)} cm</b>. The TVL is a property of the material and the beam quality, and is given here.` }; });

  // ---------- CT ----------
  add('humu', 'ctsim', () => { const muw = pick([0.18, 0.19, 0.2, 0.21]), hu = R(-900, 1200, 50), v = M.huMu(hu, muw);
    return { q: `A scanner defines the CT number as HU = 1000 × (μ − μ<sub>w</sub>) ÷ μ<sub>w</sub>. At the effective energy of the scan μ<sub>w</sub> = ${muw} cm⁻¹. A voxel reads ${hu} HU. What is its linear attenuation coefficient?`, ans: v, unit: 'cm⁻¹', tol: 0.01, dp: 4,
      x: `μ = μ<sub>w</sub> × (1 + HU ÷ 1000) = ${muw} × (1 + ${hu} ÷ 1000) = ${muw} × ${s(1 + hu / 1000, 4)} = <b>${s(v, 3)} cm⁻¹</b>. Air (−1000 HU) has μ close to zero; water is 0 HU by definition.` }; });
  add('hured', 'ctsim', () => { const hu = R(-900, 1200, 50), v = M.huRed(hu);
    return { q: `A simplified CT-number calibration for planning gives relative electron density = 1 + 0.001 × HU for HU of 0 or less, and 1 + 0.0005 × HU above 0. What relative electron density does a voxel of ${hu} HU have?`, ans: v, unit: '', tol: 0.01, dp: 3,
      x: `${hu <= 0 ? 'HU ≤ 0: 1 + 0.001 × (' + hu + ')' : 'HU > 0: 1 + 0.0005 × ' + hu} = <b>${f(v, 3)}</b>. A real calibration is measured for each scanner and tube voltage with a phantom of known inserts; this line only shows how the conversion is used.` }; });

  // ---------- margins and set-up ----------
  add('vanherk', 'positioning', () => { const S = R(1, 4, 0.5), sg = R(1, 4, 0.5), v = M.vanHerk(S, sg);
    return { q: `A population has a total systematic set-up error (standard deviation Σ) of ${S} mm and a total random error (σ) of ${sg} mm. Using the margin recipe M = 2.5Σ + 0.7σ, what CTV-to-PTV margin is needed?`, ans: v, unit: 'mm',
      x: `M = 2.5 × ${S} + 0.7 × ${sg} = ${s(2.5 * S, 3)} + ${s(0.7 * sg, 3)} = <b>${s(v, 3)} mm</b>. The recipe aims to give at least 95% of the CTV the 95% dose for 90% of patients. Systematic errors count for far more than random ones.` }; });
  add('quadsum', 'positioning', () => { const a = R(1, 3, 0.5), b = R(1, 3, 0.5), c = R(0.5, 2.5, 0.5), v = M.quad(a, b, c);
    return { q: `Three independent systematic errors have standard deviations of ${a} mm (set-up), ${b} mm (delineation) and ${c} mm (organ motion). What is the combined systematic standard deviation?`, ans: v, unit: 'mm',
      x: `Independent standard deviations add in quadrature: Σ = √(${a}² + ${b}² + ${c}²) = √${s(a * a + b * b + c * c, 4)} = <b>${s(v, 3)} mm</b>. The sum of the three, ${s(a + b + c, 3)} mm, would overstate it.` }; });

  // ---------- counting statistics ----------
  add('poisson', 'statistics', () => { const N = pick([100, 400, 900, 2500, 10000, 40000, 160000]), v = M.poissonPct(N);
    return { q: `A counter records ${N} counts. What is the relative standard deviation of that count, assuming Poisson statistics?`, ans: v, unit: '%',
      x: `σ = √N = √${N} = ${s(Math.sqrt(N), 4)}. Relative σ = 1 ÷ √N = 100% ÷ ${s(Math.sqrt(N), 4)} = <b>${s(v, 3)}%</b>.` }; });
  add('countsneeded', 'statistics', () => { const p = pick([10, 5, 2, 1, 0.5, 0.2]), v = M.countsFor(p);
    return { q: `How many counts must be collected for a relative standard deviation of ${p}%? (Poisson statistics, no background.)`, ans: v, unit: 'counts',
      x: `Relative σ = 1 ÷ √N, so N = (100% ÷ ${p}%)² = ${s(100 / p, 4)}² = <b>${s(v, 4)} counts</b>. Halving the uncertainty needs four times the counts.` }; });
  add('netrate', 'statistics', () => { const g = R(500, 4000, 100), tg = pick([50, 100, 200]), b = R(100, 800, 50), tb = pick([100, 200, 600]), v = M.netRate(g, tg, b, tb);
    return { q: `${g} counts are recorded in ${tg} s with a source in place, and ${b} counts in ${tb} s with it removed. What is the net count rate?`, ans: v, unit: 'counts/s',
      x: `Net rate = ${g} ÷ ${tg} − ${b} ÷ ${tb} = ${s(g / tg, 4)} − ${s(b / tb, 4)} = <b>${s(v, 4)} counts/s</b>.` }; });
  add('netsd', 'statistics', () => { const g = R(500, 4000, 100), tg = pick([50, 100, 200]), b = R(100, 800, 50), tb = pick([100, 200, 600]), v = M.netSd(g, tg, b, tb);
    return { q: `${g} counts are recorded in ${tg} s with a source in place, and ${b} counts in ${tb} s with it removed. What is the standard deviation of the net count rate? (Poisson counts.)`, ans: v, unit: 'counts/s',
      x: `σ² = G ÷ t<sub>g</sub>² + B ÷ t<sub>b</sub>² = ${g} ÷ ${tg * tg} + ${b} ÷ ${tb * tb} = ${s(g / (tg * tg), 4)} + ${s(b / (tb * tb), 4)} = ${s(g / (tg * tg) + b / (tb * tb), 4)}. σ = <b>${s(v, 3)} counts/s</b>. The variances of the two rates add, even though one is subtracted.` }; });

  // ---------- the drill session ----------
  const DNAMES = { brachysources: 'Brachytherapy sources', brachyplanning: 'Brachytherapy planning', ldrbrachy: 'Low-dose-rate brachytherapy', fractionation: 'Clinical radiobiology', cellradbio: 'Cellular radiobiology',
    roomshielding: 'Room shielding', ctsim: 'CT simulation', positioning: 'Positioning and margins', statistics: 'Statistics and counting' };
  const nameOf = k => { const q = BL.quiz && BL.quiz.topicInfo ? BL.quiz.topicInfo(k) : null; return q && q.area !== 'other' ? q.name : (DNAMES[k] || (q ? q.name : k)); };
  // The drills of one sitting, built into wrap with the question runner's own parts (BL.quiz.runner): a column with the count as its
  // h1, the question, one box for the number, and a bar with Check and then Another. Enter in the box checks, and then goes on.
  BL.drillSession = function (wrap, topics, back) {
    let pool = D.filter(d => topics.indexOf(d.t) >= 0);
    if (!pool.length) { pool = D.slice(); BL.toast('No calculation drills for the topics ticked: showing drills from every topic.'); }
    let done = 0, right = 0, last = null;
    const Qz = BL.quiz, R = Qz.runner;
    Qz.active = null;
    function next() {
      let d; do { d = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && d === last);
      last = d;
      const p = d.gen(), tol = p.tol || 0.015, at = 'Calculation ' + (done + 1);
      const col = h('div', { class: 'quiz', id: 'quiz' }), body = h('div', { class: 'quiz-body' });
      const head = R.head({ eyebrow: 'Calculation drills', id: 'drill-count', title: at, sub: nameOf(d.t) + (done ? ' · ' + right + ' of ' + done + ' right so far' : ' · Work it out, then type the answer'), end: [R.button('drill-quit', 'Leave', 'quiet', back)] });
      BL.clear(wrap); wrap.appendChild(col); col.appendChild(head); col.appendChild(body);
      body.appendChild(h('p', { class: 'q-stem', id: 'drill-stem', html: p.q }));
      const inp = h('input', { class: 'input num quiz-num', type: 'text', inputmode: 'decimal', id: 'drill-answer', autocomplete: 'off', 'aria-label': 'Your answer' + (p.unit ? ', in ' + p.unit : '') });
      const bad = h('div', { id: 'drill-num-msg', role: 'status', class: 'quiz-verdict' });
      inp.addEventListener('input', () => { BL.clear(bad); Qz.numFlag(inp, bad, false); });
      const out = h('div', { class: 'quiz-explain', id: 'drill-explain', hidden: true }), check = R.button('drill-check', 'Check', 'primary', submit);
      body.appendChild(h('div', { class: 'quiz-num-row' }, h('div', { class: 'field' }, h('label', { for: 'drill-answer', text: 'Your answer' }), h('div', { class: 'input-unit' }, inp, p.unit ? h('span', { text: p.unit }) : null)), bad));
      body.appendChild(out);
      body.appendChild(h('p', { class: 'small dim', text: 'Limits. The numbers are chosen for practice. A factor that looks like measured data (a dose-rate constant, a tenth-value layer, a scatter fraction) is a typical value and is given in the question; real work uses the values for your own machine, source and protocol.' }));
      const bar = R.bar(col, [check]);
      inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); if (out.hidden) submit(); else next(); } });
      R.arrive(head.querySelector('h1'), at + '. ' + nameOf(d.t));
      function submit() {
        // the same reader as the worked problems: a decimal comma, a typographic minus and "3.2 × 10^-5" are understood
        const rd = Qz.leadingNumber(inp.value, true), v = rd ? rd.value : NaN;
        BL.clear(bad);
        if (!isFinite(v)) { Qz.numFlag(inp, bad, true); bad.appendChild(h('span', null, Qz.numMsg())); inp.focus(); return; }
        Qz.numFlag(inp, bad, false);
        const ok = Math.abs(v - p.ans) <= Math.max(Math.abs(p.ans) * tol, 1e-9);
        done++; if (ok) right++;
        const r = BL.store.get('quiz', null) || { seen: {}, sa: {}, calc: {} };
        r.calc = r.calc || {}; const c = r.calc[d.id] || { n: 0, ok: 0 }; c.n++; if (ok) c.ok++; c.t = Date.now(); r.calc[d.id] = c; BL.store.set('quiz', r);
        inp.readOnly = true; check.hidden = true; out.hidden = false;
        out.appendChild(BL.ui.callout(ok ? 'good' : 'bad', [h('p', { class: 'small', text: 'Your answer: ' + inp.value + (p.unit ? ' ' + p.unit : '') }), h('p', { class: 'prose', html: p.x })], { title: ok ? 'Correct' : 'Not within ' + (tol * 100).toFixed(1) + '%' }));
        const nb = R.button('drill-next', 'Another', 'primary', next, 'arrow-right'); nb.setAttribute('aria-describedby', 'drill-explain');
        bar.appendChild(nb);
        nb.focus({ preventScroll: true });
        try { const see = bar.classList.contains('is-fixed') ? out : bar; if (see.scrollIntoView) see.scrollIntoView({ block: 'nearest' }); } catch (e) { /* the page can still be scrolled */ }
        BL.ui.announceResults(ok ? 'Correct' : 'Not within ' + (tol * 100).toFixed(1) + ' percent of the answer');
      }
    }
    next();
  };
})();
