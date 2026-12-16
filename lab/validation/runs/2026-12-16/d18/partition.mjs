const dom = process.argv[2];
const { boot } = await import(new URL('file:///' + dom.replace(/\\/g, '/')).href);
boot({ mods: ['mods/a_nm.js'], content: [], quiet: true });
const e = globalThis.BeamEngine, w = e.MATS.find(m => m.key === 'water'), f = (v, d) => (+v).toFixed(d);
console.log('keV  pC  pR  mu_tr/mu(coherent deposit-free)  mu_tr/mu(coherent absorbed)  NIST mu_en/mu  ratios new/NIST old/NIST');
for (const keV of [30, 60, 112.9, 140.5, 208.4, 364.5, 637]) {
  const E = keV / 1000, k = E / 0.51099895; let num = 0, den = 0; const K = 4000;
  for (let i = 0; i < K; i++) { const c = -1 + 2 * (i + 0.5) / K, eps = 1 / (1 + k * (1 - c)), d = eps * eps * (eps + 1 / eps - (1 - c * c)); num += d * (1 - eps); den += d; }
  const pC = e.tab(w.pC, E), pR = e.tab(w.pR, E), tr = 1 - pC - pR + pC * num / den, old = tr + pR, en = w.muEn(E) / w.muRho(E);
  console.log(keV, f(pC, 4), f(pR, 4), f(tr, 4), f(old, 4), f(en, 4), f(tr / en, 3), f(old / en, 3));
}
