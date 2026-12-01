/* Beamline Lab beam models: one small interface that every simulator uses for "what does this machine deliver in water".
   FIRST VERSION: smooth analytic stand-ins with typical values. The numbers are being replaced by models matched to
   published data; the interface below does not change.

   BL.beams.list()            all models
   BL.beams.get(id)           one model, or null
   BL.beams.add(model)        register or replace a model

   A model:
     id, name, kind ('photon' | 'electron'), fff, nominal (MV or MeV), machine, sad (cm), ssd0 (the usual SSD, cm), B (tesla),
     matched (one sentence: what the numbers are matched to), refs (keys in BL.REFS), spectrum (key in BL.SPECTRA or null),
     quality: { tpr2010, dd10x } for photons, { R50, Rp, E0 } for electrons,
     cal: { ssd, depth, fs }           1 MU gives 1 cGy at this point,
     dmax(fs)                          cm,
     pdd(d, fs, ssd)                   % of the maximum on the axis; fs is the side of the square field at the surface, cm,
     tpr(d, fs)                        photons: ratio to 10 cm depth, fs at the point of measurement,
     oar(x, d, fs, ssd)                dose x cm off the axis at depth d, relative to the axis at that depth; fs is the field width at the isocentre distance,
     scp(fs), sc(fs), sp(fs)           output factors relative to 10 cm x 10 cm,
     dose(x, y, d, o)                  cGy per MU in water; o = { fx, fy (cm at the isocentre distance), ssd }.
*/
(function () {
  'use strict';
  const BL = window.BL, models = [];
  const erf = x => { const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); };
  BL.erf = erf;
  BL.beams = {
    list() { return models.slice(); },
    get(id) { return models.find(m => m.id === id) || null; },
    add(m) { const at = models.findIndex(x => x.id === m.id); if (at >= 0) models[at] = m; else models.push(m); return m; },
  };

  function photon(p) {
    // attenuation beyond the maximum: exp(-mu D - nu D^2), fitted to the 10 and 20 cm points of the 10 x 10 field at ssd0
    const f0 = p.ssd0, L10 = -Math.log(p.d10 / 100 / Math.pow((f0 + p.dm) / (f0 + 10), 2)), L20 = -Math.log(p.d20 / 100 / Math.pow((f0 + p.dm) / (f0 + 20), 2));
    const D1 = 10 - p.dm, D2 = 20 - p.dm, nu = (L20 / D2 - L10 / D1) / (D2 - D1), mu = L10 / D1 - nu * D1;
    const m = {
      id: p.id, name: p.name, kind: 'photon', fff: !!p.fff, nominal: p.mv, machine: p.machine || 'Generic C-arm linac', sad: p.sad || 100, ssd0: f0, B: p.B || 0,
      matched: p.matched || 'Typical values for this class of beam; a stand-in until the matched model is loaded.', refs: p.refs || [], spectrum: p.spectrum || null,
      quality: { tpr2010: 1.2661 * p.d20 / p.d10 - 0.0595, dd10x: p.d10 }, cal: { ssd: f0, depth: p.dm, fs: 10 },
      dmax(fs) { return Math.max(0.3, p.dm * (1 - 0.06 * Math.log(Math.max(2, fs || 10) / 10))); },
      pdd(d, fs, ssd) {
        const s = Math.max(1, fs || 10), f = ssd || f0, dm = m.dmax(s), ds = Math.min(95, p.ds * (1 + 0.5 * Math.log(Math.max(s, 3) / 10) / Math.log(4)));
        if (d <= dm) { const u = Math.max(0, d) / dm; return 100 - (100 - ds) * Math.pow(1 - u, 2.5); }
        const D = d - dm, grow = 1 + 0.076 * (D / 10) * Math.log(s / 10);
        return 100 * Math.pow((f + dm) / (f + d), 2) * Math.exp(-mu * D - nu * D * D) * Math.max(0.2, grow);
      },
      tpr(d, fs) {
        const f = m.sad, tmr = (dd, s) => m.pdd(dd, s * f / (f + dd), f) / 100 * Math.pow((f + dd) / (f + m.dmax(s)), 2);
        return tmr(d, fs || 10) / tmr(10, fs || 10);
      },
      sc(fs) { return Math.pow(Math.max(1, fs) / 10, 0.03); },
      scp(fs) { const s = Math.max(0.5, fs); return Math.pow(s / 10, 0.065) * (s < 3 ? 1 - 0.25 * Math.pow((3 - s) / 3, 2) : 1); },
      sp(fs) { return m.scp(fs) / m.sc(fs); },
      shape(r) { return p.fff ? Math.exp(-Math.pow(Math.abs(r) / p.cone, 1.3)) : 1 + (p.horn || 0.02) * Math.pow(Math.min(Math.abs(r), 22) / 20, 2); },
      oar(x, d, fs, ssd) {
        const f = ssd || f0, mag = (f + d) / m.sad, half = 0.5 * (fs || 10) * mag, sig = (p.pen || 0.25) + 0.012 * d, a = Math.abs(x);
        const edge = 0.5 * (1 + erf((half - a) / (sig * Math.SQRT2))), leak = 0.008 + 0.0015 * d * Math.sqrt((fs || 10) / 10) * Math.exp(-Math.max(0, a - half) / 6);
        return leak + (1 - leak) * edge * m.shape(a / mag) / m.shape(0);
      },
      dose(x, y, d, o) {
        o = o || {}; const fx = o.fx || 10, fy = o.fy || fx, f = o.ssd || f0, eq = 2 * fx * fy / (fx + fy), dm = m.dmax(eq);
        return m.scp(eq) * m.pdd(d, eq * f / m.sad, f) / 100 * Math.pow((f0 + dm) / (f + dm), 2) * m.oar(x, d, fx, f) * m.oar(y, d, fy, f);
      },
    };
    return BL.beams.add(m);
  }
  function electron(p) {
    const w = (p.rp - p.r50) / 2, fall = d => 1 / (1 + Math.exp((d - p.r50) / w)), f100 = fall(p.r100);
    const m = {
      id: p.id, name: p.name, kind: 'electron', fff: false, nominal: p.mev, machine: 'Generic C-arm linac', sad: 100, ssd0: 100, B: 0,
      matched: 'Typical values for this class of beam; a stand-in until the matched model is loaded.', refs: [], spectrum: null,
      quality: { R50: p.r50, Rp: p.rp, E0: 2.33 * p.r50 }, cal: { ssd: 100, depth: p.r100, fs: 10 },
      dmax() { return p.r100; },
      pdd(d, fs, ssd) {
        const f = ssd || 100, isl = Math.pow((f + p.r100) / (f + Math.max(0, d)), 2) / Math.pow((100 + p.r100) / (100 + Math.max(0, d)), 2);
        if (d <= p.r100) return (p.ds + (100 - p.ds) * Math.pow(Math.sin(Math.PI / 2 * Math.max(0, d) / p.r100), 1.5)) * isl;
        return (p.tail + (100 - p.tail) * fall(d) / f100) * isl;
      },
      tpr() { return NaN; }, sc() { return 1; }, sp(fs) { return m.scp(fs); },
      scp(fs) { const s = Math.max(1, fs), need = 0.6 * p.rp + 1; return s >= need ? 1 + 0.01 * Math.log(s / 10) : Math.pow(s / need, 0.5); },
      oar(x, d, fs, ssd) {
        const f = ssd || 100, half = 0.5 * (fs || 10) * (f + d) / 100, sig = 0.25 + 0.9 * d / Math.sqrt(p.mev) * 0.35, a = Math.abs(x);
        return 0.004 * p.tail + (1 - 0.004 * p.tail) * 0.5 * (1 + erf((half - a) / (sig * Math.SQRT2)));
      },
      dose(x, y, d, o) { o = o || {}; const fx = o.fx || 10, fy = o.fy || fx, f = o.ssd || 100, eq = 2 * fx * fy / (fx + fy); return m.scp(eq) * m.pdd(d, eq, f) / 100 * Math.pow((100 + p.r100) / (f + p.r100), 2) * m.oar(x, d, fx, f) * m.oar(y, d, fy, f); },
    };
    return BL.beams.add(m);
  }
  BL.beams.makePhoton = photon; BL.beams.makeElectron = electron;

  photon({ id: 'x6', name: '6 MV', mv: 6, ssd0: 100, dm: 1.5, d10: 66.5, d20: 38.3, ds: 22, spectrum: 'mv6' });
  photon({ id: 'x6fff', name: '6 MV FFF', mv: 6, fff: true, ssd0: 100, dm: 1.4, d10: 63.4, d20: 35.0, ds: 28, cone: 28, spectrum: 'fff6' });
  photon({ id: 'x10', name: '10 MV', mv: 10, ssd0: 100, dm: 2.3, d10: 73.5, d20: 46.4, ds: 17, spectrum: 'mv10' });
  photon({ id: 'x10fff', name: '10 MV FFF', mv: 10, fff: true, ssd0: 100, dm: 2.2, d10: 71.0, d20: 43.3, ds: 22, cone: 18, spectrum: 'fff10' });
  photon({ id: 'x15', name: '15 MV', mv: 15, ssd0: 100, dm: 2.9, d10: 76.7, d20: 50.0, ds: 15, spectrum: 'mv15' });
  photon({ id: 'x18', name: '18 MV', mv: 18, ssd0: 100, dm: 3.3, d10: 79.0, d20: 52.5, ds: 14, spectrum: 'mv18' });
  photon({ id: 'x7mrl', name: '7 MV FFF at 1.5 T', mv: 7, fff: true, machine: 'Generic 1.5 T MR-linac', sad: 143.5, ssd0: 133.5, B: 1.5, dm: 1.3, d10: 69.5, d20: 41.7, ds: 30, cone: 40 });
  photon({ id: 'co60', name: 'Cobalt-60', mv: 1.25, machine: 'Generic cobalt unit', sad: 100, ssd0: 100, dm: 0.5, d10: 58.7, d20: 29.3, ds: 30, pen: 0.7, spectrum: 'co60' });
  electron({ id: 'e6', name: '6 MeV electrons', mev: 6, r50: 2.35, rp: 2.9, r100: 1.3, ds: 75, tail: 0.5 });
  electron({ id: 'e9', name: '9 MeV electrons', mev: 9, r50: 3.55, rp: 4.4, r100: 2.0, ds: 78, tail: 1 });
  electron({ id: 'e12', name: '12 MeV electrons', mev: 12, r50: 4.95, rp: 6.0, r100: 2.7, ds: 85, tail: 1.5 });
  electron({ id: 'e16', name: '16 MeV electrons', mev: 16, r50: 6.6, rp: 8.0, r100: 3.0, ds: 90, tail: 3 });
  electron({ id: 'e20', name: '20 MeV electrons', mev: 20, r50: 8.3, rp: 10.0, r100: 2.5, ds: 92, tail: 4.5 });
})();
