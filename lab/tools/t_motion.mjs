import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/motion.js'] });
const errs = () => app.errors.filter(e => /motion|a_beams/.test(String(e.file)) || !e.file);
if (errs().length) { console.log(errs()); process.exit(1); }
if (app.errors.length) console.log('note: another file failed to load (not mine): ' + app.errors.map(e => e.file).join(', '));
const BL = app.BL, M = BL.motion;
let bad = 0;
const check = (name, ok, info) => { console.log((ok ? 'ok    ' : 'FAIL  ') + name + (info ? '  ' + info : '')); if (!ok) bad++; };

// 1. zero random error, sharp edge, 3D: margin for 90% equals 2.5 Sigma
for (const S of [1, 2.5, 4]) {
  const pop = M.population({ P: 20000, N: 1, dim: 3, Sigma: S, sigma: 0, seed: 5 });
  const m = M.marginFor(pop, { R: 20, sigp: 0 }, 0.9);
  check('3D sharp, sigma=0, Sigma=' + S + ': margin = 2.5 Sigma', Math.abs(m / S - 2.5) < 0.05, 'margin ' + m.toFixed(3) + ' mm, ratio ' + (m / S).toFixed(3));
}
check('kfactor chi3 90%', Math.abs(M.kfactor(3, 0.9) - 2.5003) < 0.01, M.kfactor(3, 0.9).toFixed(4) + '; 1D ' + M.kfactor(1, 0.9).toFixed(4) + ', 2D ' + M.kfactor(2, 0.9).toFixed(4));
{ const pop = M.population({ P: 20000, N: 1, dim: 3, Sigma: 3, sigma: 0, seed: 6 }); const m = M.marginFor(pop, { R: 20, sigp: 3.2 }, 0.9); check('with penumbra, sigma=0: margin = 2.5 Sigma', Math.abs(m / 3 - 2.5) < 0.06, m.toFixed(3)); }
{ const pop = M.population({ P: 4000, N: 60, dim: 3, Sigma: 2, sigma: 3, seed: 8 }); const m = M.marginFor(pop, { R: 20, sigp: 3 }, 0.9), r = M.recipe(2, 3, 3, { N: 60 });
  console.log('info  N=60 Sigma=2 sigma=3 sigp=3: simulated ' + m.toFixed(2) + ', simple ' + r.simple.toFixed(2) + ', penumbra ' + r.withPenumbra.toFixed(2) + ', few ' + r.fewFractions.toFixed(2));
  check('simulated margin within 1 mm of recipe with penumbra and N', Math.abs(m - r.fewFractions) < 1.0); }
{ const a = M.marginFor(M.population({ P: 3000, N: 30, Sigma: 2, sigma: 4, seed: 9 }), { R: 20, sigp: 3 }, 0.9), b = M.marginFor(M.population({ P: 3000, N: 3, Sigma: 2, sigma: 4, seed: 9 }), { R: 20, sigp: 3 }, 0.9); check('fewer fractions need more margin', b > a + 0.5, 'N=30 ' + a.toFixed(2) + ', N=3 ' + b.toFixed(2)); }
{ const rs = M.residual(M.population({ P: 4000, N: 30, Sigma: 2.5, sigma: 3, seed: 3 })); check('residual Sigma and sigma recovered', Math.abs(rs.Sigma - 2.5) < 0.1 && Math.abs(rs.sigma - 3) < 0.05, rs.Sigma.toFixed(2) + ' ' + rs.sigma.toFixed(2)); }
{ const o = { P: 1500, N: 30, Sigma: 3, sigma: 3, intra: 1, meas: 0.8, seed: 12 }, co = { R: 20, sigp: 3 }, res = {};
  for (const s of ['none', 'nal', 'enal', 'online']) { const pop = M.population(Object.assign({}, o, { strategy: s, alpha: 0, thr: 0 })); res[s] = { m: M.marginFor(pop, co, 0.9), rs: M.residual(pop), im: pop.images }; }
  console.log('info  ' + Object.keys(res).map(k => k + ': M ' + res[k].m.toFixed(1) + ' Sig ' + res[k].rs.Sigma.toFixed(2) + ' sig ' + res[k].rs.sigma.toFixed(2) + ' img ' + res[k].im.toFixed(1)).join(' | '));
  check('imaging reduces the margin: none > NAL >= on-line', res.none.m > res.nal.m && res.nal.m >= res.online.m - 0.2 && res.none.m > res.online.m);
  check('on-line removes random error, NAL does not', res.online.rs.sigma < 0.5 * res.none.rs.sigma && res.nal.rs.sigma > 0.9 * res.none.rs.sigma); }
// blur widens the 20-80 penumbra in quadrature
{ const E = M.edge(3), xs = [], ys = []; for (let x = -60; x <= 60; x += 0.1) { xs.push(x); ys.push(E(Math.abs(x) - 30)); }
  const p0 = M.penumbra({ x: xs, y: ys }); const p1 = M.penumbra(M.blur({ x: xs, y: ys }, 4));
  const pred = Math.hypot(p0.w2080, 1.6832 * 4);
  check('penumbra of unblurred = 1.683 sigmap', Math.abs(p0.w2080 - 1.6832 * 3) < 0.1, p0.w2080.toFixed(3));
  check('blur widens the 20-80 penumbra in quadrature', Math.abs(p1.w2080 - pred) / pred < 0.01, 'measured ' + p1.w2080.toFixed(3) + ', predicted ' + pred.toFixed(3)); }
{ const bp = M.beamPenumbra('x6', 5, 10); check('beam penumbra readable', bp && bp.sigma > 1 && bp.sigma < 6, bp ? bp.sigma.toFixed(2) + ' mm (' + bp.model + ')' : 'null'); }
// gating
{ const tr = M.breath({ A: 15, tau: 4, n: 2, irr: 0, dur: 60, seed: 2 });
  for (const mode of ['phase', 'amp']) { const g = M.gate(tr, 1, mode); const sdAll = Math.sqrt(Array.from(tr.p).reduce((s, v) => s + Math.pow(v - Array.from(tr.p).reduce((a, b) => a + b, 0) / tr.p.length, 2), 0) / (tr.p.length - 1)); check('gating window of the full cycle (' + mode + '): duty 1 and the ungated motion', g.duty === 1 && g.pos.length === tr.p.length && Math.abs(g.sd - sdAll) < 1e-9, 'duty ' + g.duty + ', sd ' + g.sd.toFixed(3)); }
  const g3 = M.gate(tr, 0.3, 'phase'); check('30% phase window: duty about 0.3, less motion', Math.abs(g3.duty - 0.3) < 0.03 && g3.range[1] - g3.range[0] < 0.4 * 15, 'duty ' + g3.duty.toFixed(3) + ', range ' + (g3.range[1] - g3.range[0]).toFixed(2));
  const opts = M.breathingOptions(tr, { R: 15, sigp: 3, gateWin: 0.3 }), by = id => opts.find(o => o.id === id);
  console.log('info  M95: ' + opts.map(o => o.id + ' ' + o.M95.toFixed(1) + ' geo ' + o.geo.toFixed(1)).join(', '));
  check('margin ordering: free > ITV (cover every sample) > mid-ventilation (95% dose) > gating', by('free').M95 > by('itv').geo && by('itv').geo > by('mid').M95 && by('mid').M95 > by('gate').M95); }
// interplay
{ const o = { W: 60, gap: 10, speed: 20, sigp: 3, A: 10, tau: 4, n: 2, irr: 0, dt: 0.02, ys: [-20, -10, 0, 10, 20] };
  const exp = M.interplayExpected(o), r = M.rng(77); let acc = o.ys.map(() => 0), single = 0; const K = 1500;
  for (let k = 0; k < K; k++) { const d = M.interplay(Object.assign({}, o, { phase0: r.u() })).dose; d.forEach((v, i) => acc[i] += v / K); if (k < 30) single += d.reduce((s, v) => s + (v - 1) * (v - 1), 0) / d.length / 30; }
  const diff = Math.sqrt(acc.reduce((s, v, i) => s + (v - exp.dose[i]) * (v - exp.dose[i]), 0) / acc.length);
  check('interplay mean over random phases equals the blurred dose', diff < 0.01, 'rms diff ' + diff.toFixed(4) + '; single-fraction rms ' + Math.sqrt(single).toFixed(3) + '; expected ' + exp.dose.map(v => v.toFixed(3)).join(' '));
  const narrow = M.interplayStats(Object.assign({}, o, { W: 80, gap: 4, ys: null }), 8).singleRms, wide = M.interplayStats(Object.assign({}, o, { W: 80, gap: 24, ys: null }), 8).singleRms;
  check('single-fraction error is smaller for a longer time under the aperture', wide < narrow, 'gap 4 mm ' + narrow.toFixed(3) + ', gap 24 mm ' + wide.toFixed(3));
  const st = M.interplayStats(Object.assign({}, o, { ys: null }), 25); check('error falls with fractions', st.avgRms[24] < 0.5 * st.avgRms[0], st.avgRms[0].toFixed(3) + ' -> ' + st.avgRms[24].toFixed(3)); }
// 4D CT
{ const reg = M.fourd({ irr: 0, R: 15, A: 15, mode: 'phase' }), irr = M.fourd({ irr: 0.25, R: 15, A: 15, mode: 'phase', seed: 3 });
  const spread = f => Math.max(...f.bins.map(b => Math.abs(b.volErr)));
  console.log('info  max volume error regular ' + spread(reg).toFixed(3) + ', irregular ' + spread(irr).toFixed(3) + '; MIP length ' + reg.mipLength + ' vs ' + reg.trueRange);
  check('regular breathing gives small artefacts, irregular larger', spread(irr) > spread(reg) && spread(reg) < 0.25);
  check('MIP length close to full excursion (regular)', Math.abs(reg.mipLength - reg.trueRange) < 6); }
// rotations
{ const r = M.rot6([100, 0, 0], [0, 0, 1]); check('1 degree at 100 mm = 2 d sin(theta/2)', Math.abs(r.disp - 2 * 100 * Math.sin(0.5 * Math.PI / 180)) < 1e-9, r.disp.toFixed(4) + ' mm');
  check('rotation about the isocentre leaves the isocentre fixed', M.rot6([0, 0, 0], [2, 1, 3]).disp < 1e-12);
  check('align on target A: A has zero displacement', M.rot6([10, 20, 30], [1, 1, 1], null, [10, 20, 30]).disp < 1e-9); }
{ const c = M.combine([{ Sig: [3, 0, 0], sig: [0, 4, 0] }, { Sig: [4, 0, 0], sig: [0, 3, 0] }], 3); check('quadrature sum', Math.abs(c.Sigma[0] - 5) < 1e-12 && Math.abs(c.sigma[1] - 5) < 1e-12 && Math.abs(c.margin[0] - 12.5) < 1e-9, 'Sigma ' + c.Sigma[0] + ' sigma ' + c.sigma[1] + ' margin ' + c.margin[0]); }
{ const a = M.adaptive({ F: 10, drift: 6, margin: 5 }); console.log('info  adaptive none ' + a.none.toFixed(2) + ' replan ' + a.replan.toFixed(2)); check('re-plan recovers coverage', a.replan > a.none); }
// pages
for (const r of ['motion', 'motion-population', 'motion-recipe', 'motion-combine', 'motion-igrt', 'motion-breathing', 'motion-gating', 'motion-interplay', 'motion-fourd', 'motion-rotation', 'motion-adaptive']) {
  const t0 = Date.now(); let ok = true; try { app.visit(r); } catch (e) { ok = false; console.log(e.stack); }
  check('page #' + r + ' opens', ok && !errs().length && app.document.getElementById('view').childNodes.length > 0, (Date.now() - t0) + ' ms');
}
app.visit('motion-population'); app.input('#mo-pSigma', '0'); app.input('#mo-pSp', '0'); app.input('#mo-pN', '1');
check('UI: inputs redraw', app.text('#motion .wb-tiles').length > 0 && errs().length === 0);
for (const t of ['recipe', 'combine', 'igrt', 'breath', 'inter', 'fourd', 'rot', 'adapt', 'pop']) { app.click('#mo-tab-' + t); }
app.visit('motion-combine'); app.input('#mo-cmb-0-0', '5'); check('UI: combine edit', errs().length === 0);
app.visit('motion-gating'); check('gating preset selects the gate option', BL.store.get('motionLab', {}).bSel === 'gate');
// the page on the workbench: every set-up has its picture on the stage, one main button at most, a line under every number of the
// strip, and nothing of the page's own that speaks beside the frame
for (const r of ['population', 'recipe', 'combine', 'igrt', 'breathing', 'gating', 'interplay', 'fourd', 'rotation', 'adaptive', 'own'].map(p => 'motion-' + p)) {
  app.visit(r); app.pump(3);
  const v = app.document.getElementById('view'), q = s => Array.from(v.querySelectorAll(s));
  check(r + ': the stage holds a picture', q('.wb-stage canvas').length > 0 || q('.wb-stage .chart').length > 0);
  check(r + ': at most one main button in the toolbar, and none in the panels of the page', q('.wb-toolbar .btn.primary').length <= 1 && q('.wb-rail .btn.primary').length === 0);
  check(r + ': every number of the strip has its line', q('.wb-tiles .ui-tile').length > 0 && q('.wb-tiles .ui-tile').every(t => { const s = t.querySelector('.ui-tile-sub'); return s && s.textContent.trim().length > 0; }), q('.wb-tiles .ui-tile').map(t => (t.querySelector('.ui-tile-sub') || { textContent: '-' }).textContent).join(' | '));
  check(r + ': the first number leads', q('.wb-tiles .ui-tile')[0] === v.querySelector('.wb-tiles .ui-tile.lead') || q('.wb-tiles .ui-tile.lead').length === 1);
  check(r + ': no live region in the panels or the dock', q('.wb-panels > :not(#mrl-ere-bench) [role="status"], .wb-panels > :not(#mrl-ere-bench) [aria-live="polite"], .wb-rail > .ui-group [role="status"]').filter(e => !e.closest('.ui-predict')).length === 0);
}
// a press on a page's name keeps what was typed; a link or the list of set-ups starts the page afresh
app.visit('motion-population'); app.input('#mo-pSig', '4.5'); app.click('#mo-tab-recipe'); app.pump(3); app.click('#mo-tab-pop'); app.pump(3);
check('a page named in the row opens with the values left there', app.document.getElementById('mo-pSig').value === '4.5', app.document.getElementById('mo-pSig').value);
app.visit('motion-population'); check('a link opens the page with its starting values', app.document.getElementById('mo-pSig').value === '2.5', app.document.getElementById('mo-pSig').value);
{ const b = app.document.getElementById('mo-pred-pop-lock'); const off = b.getAttribute('aria-disabled') === 'true' && !b.disabled; app.input('#mo-pred-pop-input', '7'); check('the prediction is quiet until a number is typed', off && b.getAttribute('aria-disabled') !== 'true', b.className); }
{ const el = app.document.getElementById('mo-pSig'); app.input('#mo-pSig', '3'); check('a change of a number keeps the control in the page (the focus stays)', app.document.getElementById('mo-pSig') === el); }
app.visit('motion-nothing'); check('a set-up that does not exist opens the page and says so', !!app.document.getElementById('unknown-arg') && !!app.document.getElementById('mo-tab'));
check('nothing is written under the key of the Motion setting', typeof BL.store.get('motion', 'none') === 'string', JSON.stringify(BL.store.get('motion', 'none')));
// ---- the name of the set-up, the mark and "Reset set-up" when values are kept: with a history that keeps the state of its entries, as in a browser (a new entry has none)
{ const real = globalThis.history; const H = { pushState() { H.state = null; }, replaceState(s) { if (s && s.bl !== undefined) H.state = s; }, back() {}, forward() {}, state: null, length: 1 };
  Object.defineProperty(globalThis, 'history', { value: H, configurable: true, writable: true });
  const $ = id => app.document.getElementById(id), val = id => { const e = $(id); return e ? e.value : 'absent'; }, rest = async () => { for (let i = 0; i < 12; i++) { app.pump(8); await new Promise(r => setTimeout(r, 15)); } };
  const go = async r => { H.state = null; app.visit(r); await rest(); }, tab = async id => { H.state = null; app.click('#' + id); await rest(); };
  const buttons = () => Array.from(app.document.querySelectorAll('#view button')), named = () => buttons().map(b => b.getAttribute('aria-label') || '').find(t => /^Set-up: /.test(t)) || '';
  const reset = async () => { const b = buttons().find(x => /Reset set-up/.test(x.textContent || '')); if (!b || b.hidden) return false; b.click(); await rest(); return true; };
  await go('motion-population'); check('motion-population: a link opens the set-up under its name', val('mo-pSig') === '2.5' && /Population/.test(named()), val('mo-pSig') + ' ' + named());
  app.input('#mo-pSig', '4.5'); await rest(); await tab('mo-tab-recipe'); await tab('mo-tab-pop');
  check('motion-population: opened by its page name it keeps the typed value and claims no set-up', val('mo-pSig') === '4.5' && named() === '', val('mo-pSig') + ' ' + named());
  await go('motion'); check('#motion: the bare address does the same', val('mo-pSig') === '4.5' && named() === '', val('mo-pSig') + ' ' + named());
  await go('motion-population'); check('motion-population: the list or a link starts it afresh', val('mo-pSig') === '2.5' && /Population/.test(named()), val('mo-pSig') + ' ' + named());
  await tab('mo-tab-recipe'); await tab('mo-tab-pop'); app.input('#mo-pSig', '4.5'); await rest();
  check('motion-population: opened unchanged by its page name it has its name, a typed value marks it changed, and Reset puts it back', /Population/.test(named()) && /changed/.test(named()) && await reset() && val('mo-pSig') === '2.5', val('mo-pSig') + ' ' + named());
  await tab('mo-tab-recipe'); await tab('mo-tab-pop'); app.input('#mo-pSig', '4.5'); await rest(); await tab('mo-tab-recipe'); await tab('mo-tab-pop'); app.visit('motion-population'); await rest();
  check('motion-population: the list starts it afresh also from the address the page name gave', val('mo-pSig') === '2.5' && /Population/.test(named()), val('mo-pSig') + ' ' + named());
  // the table of components is not in the dock: its cells go back with the rest, on the first Reset and on every later one
  await go('motion-combine'); app.input('#mo-cmb-0-0', '5'); await rest(); check('the table of components: Reset gives the starting value', val('mo-cmb-0-0') === '5' && await reset() && val('mo-cmb-0-0') === '2', val('mo-cmb-0-0'));
  app.input('#mo-cmb-0-0', '7'); await rest(); await reset(); check('and again on the same entry', val('mo-cmb-0-0') === '2', val('mo-cmb-0-0'));
  app.input('#mo-cmb-0-0', '6'); await rest(); await go('motion-combine'); check('a link opens the table with its starting values', val('mo-cmb-0-0') === '2', val('mo-cmb-0-0'));
  // the list of penumbras fills the box; a typed width shows as the trainee's own; Reset puts both back
  await go('motion-population'); const own = val('mo-pen-pSp'); app.input('#mo-pen-pSp', 'sharp'); await rest(); const a = val('mo-pSp'); app.input('#mo-pSp', '4'); await rest();
  check('the list of penumbras: Sharp edge gives 0 mm, a typed width shows as typed', own === 'own' && a === '0' && val('mo-pen-pSp') === 'own', own + ' ' + a + ' ' + val('mo-pen-pSp'));
  app.input('#mo-pen-pSp', 'lung'); await rest(); const l = val('mo-pSp'); await reset(); check('and Reset gives the starting width', +l > 0 && val('mo-pSp') === '3' && val('mo-pen-pSp') === 'own', l + ' ' + val('mo-pSp'));
  Object.defineProperty(globalThis, 'history', { value: real, configurable: true, writable: true }); }
// 9. the few-fraction wording must match the sign the page computes (page ranges: Σ, σ, σp 0 to 10 mm, 600 patients, seed 11)
{ const fs = await import('node:fs'), src = fs.readFileSync(new URL('../src/mods/motion.js', import.meta.url), 'utf8');
  const ext = {};
  for (const N of [1, 2, 5, 10, 40]) { let lo = 1e9, hi = -1e9;
    for (const S of [0, 1, 2.5, 5, 10]) for (const g of [1, 3, 6, 10]) for (const sp of [0, 3, 6, 10]) {
      const d = M.recipe(S, g, sp, { N }).fewFractions - M.marginFor(M.population({ P: 600, N, Sigma: S, sigma: g, seed: 11 }), { R: 20, sigp: sp }, 0.9);
      lo = Math.min(lo, d); hi = Math.max(hi, d); }
    ext[N] = [lo, hi]; }
  console.log('info  recipe minus simulation (mm), min and max: ' + Object.keys(ext).map(n => 'N=' + n + ' ' + ext[n][0].toFixed(2) + ' / ' + ext[n][1].toFixed(2)).join('; '));
  check('fractions row: at 1 and 2 fractions the recipe is not below the simulation', ext[1][0] > -1.2 && ext[2][0] > -0.4 && ext[1][1] > 5 && ext[2][1] > 5);
  check('fractions row: from 5 fractions it falls well below the simulation for large random error', ext[5][0] < -3 && ext[10][0] < -6 && ext[40][0] < -4);
  check('page text does not claim the fractions row errs on the safe side', !/errs on the safe side/.test(src) && !/close to the simulation from about five/.test(src)); }
console.log(bad ? bad + ' CHECK(S) FAILED' : 'ALL CHECKS PASSED');
process.exit(bad ? 1 : 0);
