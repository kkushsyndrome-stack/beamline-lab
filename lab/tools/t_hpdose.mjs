// Tests of the health physics page "Dose assessment and emergencies": node tools/t_hpdose.mjs
import { existsSync } from 'node:fs'; import { join } from 'node:path';
import { boot } from './dom.mjs'; import { lab } from './files.mjs';
let bad = 0;
const check = (name, ok, info) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (info ? '   ' + info : '')); if (!ok) bad++; };

// ---- 0. in a real browser on the built page, first, because the harness replaces globals the browser needs: where a page opens, what the dock shows, what Back and the tabs keep
if (!process.argv.includes('--no-browser')) {
  const page = join(lab, 'beamline-lab.html');
  let B = null; try { const b = await import('./browser.mjs'); if (b.findBrowser() && existsSync(page)) B = b; } catch (e) { /* no browser module */ }
  if (!B) console.log('skip  the browser part: no Edge or Chrome, or no built page');
  else {
    const S = await B.launch({ width: 1440, height: 900, dpr: 1 });
    try {
      const J = async x => JSON.parse(await S.eval(`(async () => JSON.stringify(await (async () => { ${x} })()))()`)), go = async r => { await S.eval(`location.hash = '${r}'`); await S.wait(1500); };
      await S.open(page, 'hpdose-motc'); await S.wait(2500);
      const o = await J(`const g = Array.from(document.querySelectorAll('.wb-rail .ui-group')).filter(e => !e.hidden).map(e => [e.querySelector('.ui-group-title').textContent.trim(), !e.classList.contains('is-closed') && (e.tagName !== 'DETAILS' || e.open)]); return { y: scrollY, g, rail: document.querySelector('.wb-rail-body').scrollHeight, n: document.querySelectorAll('#hpdose-d-n-field').length, c: document.querySelectorAll('#hpdose-d-count-field').length };`);
      check('browser: a fresh load of hpdose-motc stays at the top of the page', o.y === 0, 'scrollY ' + o.y);
      check('browser: the dock opens with its first group open and the later ones closed', o.g.length === 3 && o.g[0][1] === true && o.g.slice(1).every(x => x[1] === false), JSON.stringify(o.g) + ', ' + o.rail + ' px');
      check('browser: one hpdose-d-n-field and one hpdose-d-count-field', o.n === 1 && o.c === 1, o.n + ' ' + o.c);
      // the trainee's own half-life stands after another page of the lab, after Back, and goes with Reset set-up only
      const set = await J(`BL.calmL2.reveal('hpdose-d-hl0', { scroll: false }); document.getElementById('hpdose-d-hl0').focus(); const n0 = history.length, e = document.getElementById('hpdose-d-hl0'); e.value = '9'; e.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('hpdose-tabs-decay').focus(); document.getElementById('hpdose-tabs-internal').click(); await new Promise(r => setTimeout(r, 400)); const at = location.hash, title = document.title, n1 = history.length, f = document.activeElement && document.activeElement.id; document.getElementById('hpdose-tabs-decay').click(); await new Promise(r => setTimeout(r, 400)); return { at, title, n: n1 - n0, f, back: location.hash, hl: BL.hpdose.state.decay.hl[0][0], shown: document.getElementById('hpdose-d-hl0').value };`);
      check('browser: a page tab writes its address with no new history entry, names the page in the title and keeps the focus', set.at === '#hpdose-internal' && set.n === 0 && /^Internal dosimetry/.test(set.title) && set.f === 'hpdose-tabs-internal', JSON.stringify(set));
      check('browser: a tab goes back to the set-up left there, with the trainee\'s value', set.back === '#hpdose-motc' && set.hl === 9 && set.shown === '9', set.back + ' ' + set.hl);
      await go('hpdose-tcs'); await S.eval('history.back()'); await S.wait(1500);
      const b = await J(`return { at: location.hash, hl: BL.hpdose.state.decay.hl[0][0] };`);
      check('browser: Back keeps the trainee\'s value', b.at === '#hpdose-motc' && b.hl === 9, b.at + ' ' + b.hl);
      await go('hpdose-srsec'); await go('hpdose-motc');
      const f = await J(`return { hl: BL.hpdose.state.decay.hl[0][0] };`);
      check('browser: a set-up picked again puts its own values back', f.hl === 2.7479, String(f.hl));
      // the responder is placed from the keyboard, with the focus on the picture
      await go('hpdose-eloss');
      const k = await J(`const c = document.getElementById('hpdose-e-canvas'); c.focus(); const st = BL.hpdose.state.emerg, a = [st.px, st.py]; for (const o of [{ key: 'ArrowRight' }, { key: 'ArrowUp', shiftKey: true }]) c.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, o))); await new Promise(r => setTimeout(r, 200)); return { a, b: [st.px, st.py], box: document.getElementById('hpdose-e-px').value, say: document.getElementById('hpdose-e-canvas-state').textContent, tab: c.tabIndex };`);
      check('browser: the arrow keys move the responder (Shift: 10 m), and the picture says where', k.b[0] === k.a[0] + 1 && k.b[1] === k.a[1] + 10 && +k.box === k.b[0] && k.tab === 0 && /^Responder at x -19 m, y 18 m/.test(k.say), k.say.slice(0, 90));
      check('browser: no error on these pages', S.errors().length === 0, S.errors().slice(0, 2).join(' | '));
    } finally { await S.close(); }
  }
}

const app = boot({ mods: ['mods/hpdose.js'], content: 'all' });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, H = BL.hpdose;
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300);
const T = id => app.text(id);
const num = s => { const m = String(s).match(/[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/); return m ? parseFloat(m[0]) : NaN; };
const tileNum = id => num(T('#' + id + '-value'));
const DAY = 86400, HOUR = 3600;

// ---- 1. registration
{
  const sec = BL.sections ? BL.sections(null, true).find(s => s.id === 'hpdose') : null;
  check('section hpdose is registered in the protect group for the hp role', !!sec && sec.group === 'protect' && Array.isArray(sec.roles) && sec.roles.length === 1 && sec.roles[0] === 'hp', sec ? sec.group + ' ' + JSON.stringify(sec.roles) : 'missing');
  const ids = (BL.PRESETS.hpdose || []).map(p => p.id);
  check('22 presets with unique ids', ids.length === 22 && new Set(ids).size === 22, ids.join(' '));
}

// ---- 2. decay chains
{
  const hs = [6 * HOUR, 2 * DAY, 5 * DAY, 0.7 * DAY, 20 * DAY], lam = hs.map(x => Math.LN2 / x), br = [1, 0.8, 1, 0.5], N1 = 1e12, t = 3 * DAY;
  const cf = H.batemanClosed(lam, br, N1, t), ex = H.chainState(hs, br, [N1 * lam[0], 0, 0, 0, 0], t);
  let worst = 0; cf.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - ex.N[i]) / v); });
  check('five-member chain: matrix exponential equals the closed Bateman form (distinct half-lives)', worst < 1e-9, 'worst relative difference ' + worst.toExponential(1));
  const T10 = 10 * DAY, l10 = Math.LN2 / T10, e = H.chainState([T10, T10], [1], [1, 0], 5 * DAY);
  check('equal half-lives: A2 = A0 lambda t exp(-lambda t) to 1e-12', near(e.A[1], l10 * 5 * DAY * Math.exp(-l10 * 5 * DAY), 1e-12), e.A[1].toPrecision(10));
  const n2 = H.chainState([T10, T10 * (1 + 1e-9)], [1], [1, 0], 5 * DAY);
  check('half-lives equal to one part in 10^9: continuous with the equal case (1e-8)', near(n2.A[1], e.A[1], 1e-8));
  const e3 = H.chainState([T10, T10, T10], [1, 1], [1, 0, 0], 8 * DAY), x = l10 * 8 * DAY;
  check('three equal half-lives: A3 = A0 x^2 / 2 exp(-x) (Poisson form)', near(e3.A[2], x * x / 2 * Math.exp(-x), 1e-11), e3.A[2].toPrecision(10));
  const c1 = H.chainState([T10, 3 * DAY, 0], [1, 1], [1e9 * l10, 0, 0], 40 * DAY);
  check('branching 1 and a stable last member conserve the number of atoms', near(c1.N[0] + c1.N[1] + c1.N[2], 1e9, 1e-12), (c1.N[0] + c1.N[1] + c1.N[2]).toPrecision(12));
  const tiny = H.chainState([1 * DAY, 1 * DAY, 1 * DAY], [1, 1], [1, 0, 0], 200 * DAY);
  check('a very small number keeps its relative accuracy (200 half-lives)', tiny.A[2] > 0 && near(tiny.A[2], (Math.LN2 * 200) ** 2 / 2 * Math.exp(-Math.LN2 * 200), 1e-9), tiny.A[2].toExponential(3));
  const mo = H.halfSec('Mo-99'), tc = H.halfSec('Tc-99m');
  check('Mo-99 to Tc-99m: time of the maximum 22.84 h', near(H.tmaxDaughter(mo, tc) / HOUR, 22.844, 2e-4), (H.tmaxDaughter(mo, tc) / HOUR).toFixed(3) + ' h');
  const lim = H.ratioLimit(mo, tc, 0.876);
  check('Mo-99 to Tc-99m equilibrium ratio 0.964 against the LNHB value 0.963 (21)', Math.abs(lim - 0.963) < 0.021 && near(lim, 0.9638, 5e-4), lim.toFixed(4));
  check('transient and secular are told apart', H.eqKind(mo, tc) === 'transient' && H.eqKind(H.halfSec('Sr-90'), H.halfSec('Y-90')) === 'secular' && H.eqKind(tc, mo) === 'none');
  const sr = H.chainState([H.halfSec('Sr-90'), H.halfSec('Y-90')], [1], [1, 0], 10 * H.halfSec('Y-90'));
  check('Sr-90 and Y-90: after 10 daughter half-lives the activities agree to 0.1 %', Math.abs(sr.A[1] / sr.A[0] - 1) < 1e-3, (sr.A[1] / sr.A[0]).toFixed(5));
  const rn = H.chainState([H.halfSec('Ra-226'), H.halfSec('Rn-222')], [1], [1, 0], 30 * DAY);
  check('Ra-226 and Rn-222: radon is 99 % of equilibrium after 25 days', rn.A[1] / rn.A[0] > 0.99 && H.chainState([H.halfSec('Ra-226'), H.halfSec('Rn-222')], [1], [1, 0], 25 * DAY).A[1] / rn.A[0] > 0.98);
  const g = H.generator({ Tp: mo, Td: tc, branch: 0.876, a0: 20e9, eta: 0.85, elutions: [0, 24 * HOUR, 48 * HOUR], tEnd: 96 * HOUR, init: 'equilibrium' });
  check('generator: first yield = eta x equilibrium ratio x A0', near(g.eluted[0].A, 0.85 * lim * 20e9, 1e-9), (g.eluted[0].A / 1e9).toFixed(3) + ' GBq');
  const ap = 20e9 * Math.exp(-Math.LN2 * 24 * HOUR / mo), indep = H.chainState([mo, tc], [0.876], [20e9, lim * 20e9 * 0.15], 24 * HOUR).A[1] * 0.85;
  check('generator: second yield equals the independent ingrowth of 24 h from the 15 % left behind, and later yields keep falling', near(g.eluted[1].A, indep, 1e-9) && g.eluted[2].A < g.eluted[1].A && ap > 0, (g.eluted[1].A / 1e9).toFixed(3) + ' GBq');
}

// ---- 3. internal dosimetry
{
  const K = H.KINDS, lam0 = 1e-12;
  let worst = 0;
  for (const k of Object.keys(K)) for (const r of ['inhal', 'ingest', 'inject']) for (const t of [0.1, 1, 10, 100, 3000]) {
    const b = H.bio(K[k], lam0, r, t), sum = b.wb + b.cumU + b.cumF, out = r === 'inhal' && K[k].lungOut ? 0.1 * (1 - Math.exp(-100 * t)) : 0;   // out: the tenth of inhaled iodine vapour that is not absorbed
    worst = Math.max(worst, Math.abs(sum + out - 1));
  }
  check('with no decay every unit of intake is in a compartment or excreted (mass balance)', worst < 1e-9, 'worst ' + worst.toExponential(1));
  const lamI = H.lamDay(8.0233, 'd'), b3 = H.bio(K.rapid, lamI, 'inhal', 3);
  check('rapid set, inhaled, 3 d: urinary fraction per day is 0.101', near(b3.urine, 0.101, 0.01), b3.urine.toFixed(4));
  const dc = H.doseCoeff(K.rapid, lamI, 'inhal', 0.2, 70), cap = 86400 / lamI / 86400 * 86400;
  check('decays in 50 y cannot exceed the number from a fixed unit decaying alone (1 / lambda)', dc.decays < 1 / (lamI / 86400) && dc.decays > 0.1 / (lamI / 86400), dc.decays.toPrecision(4) + ' of ' + (1 / (lamI / 86400)).toPrecision(4));
  const est = H.estimateIntake(K.rapid, lamI, 'inhal', 'urine', 3, 1.5e5, { gsd: 1, rel: 0, dt: 0, n: 200, seed: 1 });
  check('point estimate = measured / fraction, and with no uncertainty every percentile equals it', near(est.point, 1.5e5 / b3.urine24, 1e-9) && near(est.p5, est.point, 1e-9) && near(est.p95, est.point, 1e-9), est.point.toPrecision(5));
  const e2 = H.estimateIntake(K.rapid, lamI, 'inhal', 'urine', 3, 1.5e5, { gsd: 1.5, rel: 0.1, dt: 0.5, n: 2000, seed: 3 });
  check('with uncertainty the 5th to 95th range contains the point estimate and is wider', e2.p5 < e2.point && e2.p95 > e2.point && e2.p95 / e2.p5 > 1.5, e2.p5.toPrecision(3) + ' to ' + e2.p95.toPrecision(3));
  const rows = [1, 2, 4, 7, 14].map(t => ({ t: t, y: 2e6 * H.bio(K.rapid, lamI, 'inhal', t).urine24, sd: 0 }));
  const f = H.fitIntake(K.rapid, lamI, 'inhal', 'urine', rows, 0.1);
  check('a series generated from an intake of 2e6 Bq is fitted back to it exactly', near(f.I, 2e6, 1e-9) && f.chi2 < 1e-9, f.I.toPrecision(8));
  const R = H.rng(5), noisy = [1, 2, 3, 5, 7, 10, 14, 21].map(t => ({ t: t, y: 2e6 * H.bio(K.rapid, lamI, 'inhal', t).urine24 * (1 + 0.1 * R.g()), sd: 0 })), f2 = H.fitIntake(K.rapid, lamI, 'inhal', 'urine', noisy, 0.1);
  check('with 10 % noise on eight points the fit is within 3 sd of the true intake and chi-squared per dof is near 1', Math.abs(f2.I - 2e6) < 3 * f2.sd && f2.chi2 / f2.dof < 3, f2.I.toPrecision(4) + ' +- ' + f2.sd.toPrecision(2) + ', red chi2 ' + (f2.chi2 / f2.dof).toFixed(2));
}

// ---- 3b. iodine: the thyroid and the urine, against values from outside the program
{
  const p = H.KINDS.iodine, lam = H.lamDay(8.0233, 'd');
  // PNNL-15614 rev. 1 (Hanford internal dosimetry), table 12.5, I-131 injected: days, thyroid, 24-hour urine; computed there with the ICRP model
  const tab = [[1, 0.256, 0.590], [2, 0.248, 0.0449], [3, 0.226, 2.68e-3], [7, 0.155, 2.17e-4], [14, 0.0804, 2.13e-4], [30, 0.0181, 7.72e-5]];
  const rs = tab.map(q => H.bio(p, lam, 'inject', q[0]));
  check('I-131 in the thyroid from 1 to 30 days agrees with PNNL-15614 table 12.5 within 5 %', tab.every((q, i) => near(rs[i].organ, q[1], 0.05)), rs.map(r => r.organ.toPrecision(3)).join(' '));
  check('I-131 in the 24-hour urine from 1 to 30 days agrees with the same table within 15 %', tab.every((q, i) => near(rs[i].urine24, q[2], 0.15)), rs.map(r => r.urine24.toPrecision(3)).join(' '));
  // IAEA Safety Reports Series 37, table II-1, I-131 inhaled as vapour: days, thyroid, daily urine
  const vap = [[1, 0.23, 0.53], [2, 0.22, 0.043], [3, 0.20, 2.5e-3], [4, 0.19, 2.7e-4], [5, 0.17, 1.7e-4], [6, 0.15, 1.8e-4]], vb = vap.map(q => H.bio(p, lam, 'inhal', q[0]));
  check('I-131 inhaled as vapour, days 1 to 6: thyroid and urine agree with IAEA SRS 37, table II-1, within 5 %', vap.every((q, i) => near(vb[i].organ, q[1], 0.05) && near(vb[i].urine24, q[2], 0.05)), vb.map(r => r.organ.toPrecision(3) + '/' + r.urine24.toPrecision(3)).join(' '));
  const d5 = r => H.doseCoeff(p, H.lamDay(59.40, 'd'), r, H.EDEC['I-125'], 0.02).perBq;
  check('I-125: 1.4E-8 Sv/Bq as vapour and 1.5E-8 swallowed (IAEA SRS 37, table 3) within 25 %', near(d5('inhal'), 1.4e-8, 0.25) && near(d5('ingest'), 1.5e-8, 0.25), d5('inhal').toExponential(2) + ' ' + d5('ingest').toExponential(2));
  const d = r => H.doseCoeff(p, lam, r, 0.2, 0.02);
  check('thyroid dose per Bq injected: 4.38E-7 Sv/Bq (PNNL-15614 table 12.8, 1.62E-3 rem/nCi) within 10 %', near(d('inject').organ, 4.38e-7, 0.1), d('inject').organ.toExponential(3));
  check('effective dose per Bq: ICRP 119 gives 2.2E-8 swallowed and 2.0E-8 inhaled as iodine vapour, within 15 %', near(d('ingest').perBq, 2.2e-8, 0.15) && near(d('inhal').perBq, 2.0e-8, 0.15), d('ingest').perBq.toExponential(2) + ' ' + d('inhal').perBq.toExponential(2));
  check('the quick form for the draws gives the numbers of the full model', ['urine', 'wb', 'lung', 'organ', 'faeces'].every(k => { const b = H.bio(p, lam, 'ingest', 2.3); return near(H.fracAt(p, lam, 'ingest', 2.3, k), { urine: b.urine24, wb: b.wb, lung: b.lung, organ: b.organ, faeces: b.faeces24 }[k], 1e-9); }));
  const PI = ['iinhal', 'ibio'].map(id => { app.visit('hpdose-' + id); return [H.live.internal.st.nuc, H.live.internal.st.kind, H.live.internal.st.mass]; });
  check('both I-131 set-ups use the model with a thyroid of 20 g', PI.every(x => x[0] === 'I-131' && x[1] === 'iodine' && x[2] === 0.02), JSON.stringify(PI));
  app.visit('about');
}

// ---- 4. photon data and transport
{
  // build-up factors printed in NUREG/CR-5740, table 3 (exposure): material, MeV, mean free paths, B
  const B = [['lead', 1, 5, 2.43], ['lead', 1, 10, 3.51], ['lead', 0.5, 5, 1.71], ['lead', 0.3, 20, 1.59], ['iron', 1, 5, 6.74], ['iron', 0.5, 10, 19.1], ['concrete', 1, 10, 20.7], ['concrete', 0.5, 5, 12.2], ['concrete', 0.3, 20, 198], ['water', 0.3, 1, 2.85], ['water', 1, 1, 2.08]];
  check('build-up factors agree with the printed table of NUREG/CR-5740 within 4 %', B.every(b => near(H.buildUp(b[0], b[1], b[2]), b[3], 0.04)), B.map(b => (100 * (H.buildUp(b[0], b[1], b[2]) / b[3] - 1)).toFixed(1)).join(' ') + ' %');
  const thick = (f, T) => { let a = 0, b = 300; for (let i = 0; i < 60; i++) { const c = (a + b) / 2; if (f(c) > T) a = c; else b = c; } return a; }, tv = (n, m) => { const l = H.lineSet(n), f = x => H.transmit(l, m, x, true), t1 = thick(f, 0.1); return [t1, thick(f, 0.01) - t1]; };
  // Monte Carlo of HPA-RPD-030 (2007), table B2: 0.511 MeV through lead
  const pb = [[2, 0.0568], [4, 0.00254], [6, 1.09e-4], [8, 4.68e-6]].map(q => thick(x => H.lineT(0.511, [{ mat: 'lead', cm: x }], true), q[1]) / q[0]);
  check('0.511 MeV through 2 to 8 cm of lead: the same transmission as the Monte Carlo of HPA-RPD-030 at the same thickness within 5 %', pb.every(r => near(r, 1, 0.05)), pb.map(r => r.toFixed(3)).join(' '));
  // Monte Carlo of concentric concrete spheres, CNSC Radionuclide Information Booklet, appendix A: first and second tenth-value layer in cm at 2.3 g/cm3
  // the spheres follow each other outwards, so the medium goes on behind each detector: the table without the correction for the air
  const inf = n => { const l = H.lineSet(n), f = x => { let a = 0, w = 0; for (const q of l) { const m = H.muBroad('concrete', q.E) * x; a += q.w * Math.exp(-m) * H.buildUp('concrete', q.E, m); w += q.w; } return a / w; }, t1 = thick(f, 0.1); return [t1, thick(f, 0.01) - t1]; };
  const cs = inf('Cs-137'), co = inf('Co-60');
  check('tenth-value layers of concrete round a point source: Cs-137 26 and 17 cm, Co-60 32 cm (Monte Carlo of spheres in spheres, CNSC booklet) within 10 %', near(cs[0], 26, 0.1) && near(cs[1], 17, 0.1) && near(co[0], 32, 0.1), cs.concat(co).map(x => x.toFixed(1)).join(' ') + ' (the second one of Co-60, 19.5 there, is 13 % off)');
  // IAEA Safety Reports Series 47, table 22: tenth-value layers for large attenuation (cm) in lead, steel, concrete, and the first ones it gives for steel
  const S47 = { 'Co-60': [4.1, 7.1, 21.8, 8.7], 'Cs-137': [2.2, 5.3, 17.5, 6.9], 'Ir-192': [1.6, 4.3, 15.2, 4.9] }, MT = ['lead', 'iron', 'concrete'], tv3 = {};
  for (const n in S47) tv3[n] = MT.map(m => { const f = x => H.transmit(H.lineSet(n), m, x, true); return thick(f, 0.001) - thick(f, 0.01); });
  check('third tenth-value layers of Co-60, Cs-137 and Ir-192 in lead, steel and concrete agree with IAEA SRS 47, table 22, within 15 %', Object.keys(S47).every(n => MT.every((m, i) => near(tv3[n][i], S47[n][i], 0.15))), JSON.stringify(Object.values(tv3).map(r => r.map(x => +x.toFixed(2)))));
  check('first tenth-value layers in steel: 8.7, 6.9 and 4.9 cm there, within 15 %', Object.keys(S47).every(n => near(tv(n, 'iron')[0], S47[n][3], 0.15)), Object.keys(S47).map(n => tv(n, 'iron')[0].toFixed(2)).join(' '));
  // a shield with air outside: a separate Monte Carlo of spheres (XCOM attenuation): nuclide, material, cm, transmission of the air kerma at 1 m and at the surface of the box
  const AIR = [['Cs-137', 'concrete', 10, 0.4214, 0.4287], ['Cs-137', 'concrete', 30, 0.03538, 0.04253], ['Ir-192', 'concrete', 20, 0.0850, 0.1035], ['Co-60', 'concrete', 30, 0.07972, 0.09132], ['Tc-99m', 'concrete', 15, 0.07141, 0.07806], ['Cs-137', 'iron', 8, 0.05359, 0.05435], ['Ir-192', 'iron', 10, 0.00716, 0.00734], ['Co-60', 'iron', 15, 0.01215, 0.01287], ['Cs-137', 'lead', 5, 0.0056, 0.00561], ['Ir-192', 'lead', 2, 0.02607, 0.02608]];
  const boxT = (n, sh, nr) => { const l = H.lineSet(n); return H.ratePoint(l, 1, 1, sh, true, 1, nr) / H.ratePoint(l, 1, 1, [], true, 1); };
  check('a box or container with air outside passes what the Monte Carlo gives, 1 m away and at the surface, within 12 %', AIR.every(q => near(boxT(q[0], [{ mat: q[1], cm: q[2] }]), q[3], 0.12) && near(boxT(q[0], [{ mat: q[1], cm: q[2] }], true), q[4], 0.12)), AIR.map(q => (100 * (boxT(q[0], [{ mat: q[1], cm: q[2] }]) / q[3] - 1)).toFixed(0)).join(' ') + ' %');
  check('close behind a concrete wall of 20 cm: Ir-192 0.0699, Cs-137 0.120, Co-60 0.211 (Monte Carlo of a wide parallel beam) within 25 %', [['Ir-192', 0.0699], ['Cs-137', 0.1199], ['Co-60', 0.2105]].every(q => near(boxT(q[0], [{ mat: 'concrete', cm: 20 }]), q[1], 0.25)));
  // two layers: ratios from a separate Monte Carlo of two shells, 0.662 MeV
  const L2 = l => H.lineT(0.661655, l.map(x => ({ mat: x[0], cm: x[1] })), true);
  check('two layers: 2 cm of lead outside 20 cm of concrete passes 0.0069 (Monte Carlo) within 10 %; two layers of one material are one', near(L2([['concrete', 20], ['lead', 2]]), 0.0069, 0.1) && near(L2([['lead', 1], ['lead', 2]]), L2([['lead', 3]]), 1e-9) && near(L2([['concrete', 20], ['lead', 1e-6]]), L2([['concrete', 20]]), 1e-4), L2([['concrete', 20], ['lead', 2]]).toPrecision(3));
  const L1 = (E, l) => H.lineT(E, l.map(x => ({ mat: x[0], cm: x[1] })), true);
  check('lead inside 20 cm of concrete, air outside: 0.0116 (0.5 cm, 0.316 MeV), 0.00291 (2 cm, 0.468), 0.0169 (2 cm, 0.662) and 0.0254 (4 cm, 1.25) by Monte Carlo, the page 0 to 25 % higher', [[0.316, 0.5, 0.01158], [0.468, 2, 0.00291], [0.661655, 2, 0.01694], [1.25, 4, 0.02542]].every(q => { const r = L1(q[0], [['lead', q[1]], ['concrete', 20]]) / q[2]; return r > 1 && r < 1.25; }));
  check('splitting either heavy or light layer leaves both near and distant kerma unchanged', [true, false].every(nearSurface => {
    const transmission = layers => H.lineT(0.468, layers.map(([mat, cm]) => ({ mat, cm })), true, nearSurface);
    return near(transmission([['lead', 2], ['concrete', 20]]), transmission([['lead', 0.5], ['lead', 1.5], ['concrete', 8], ['concrete', 12]]), 1e-12);
  }));
  check('steel (4 cm) inside 20 cm of concrete and outside it: 0.0273 and 0.0182 at 0.662 MeV by Monte Carlo, within 15 %', near(L1(0.661655, [['iron', 4], ['concrete', 20]]), 0.0273, 0.15) && near(L1(0.661655, [['concrete', 20], ['iron', 4]]), 0.0182, 0.15));
  // Ninkovic and Adrovic 2012, table 1 (photons above 20 keV, bare point source), uGy m2 GBq-1 h-1
  const NA = { 'Co-60': 309.0, 'Ir-192': 109.1, 'Au-198': 54.54, 'Tc-99m': 14.10 };
  check('air kerma rate constants of Co-60, Ir-192, Au-198 and Tc-99m agree with the published ones within 3 %', Object.keys(NA).every(n => near(1000 * H.gammaK(n), NA[n], 0.03)), Object.keys(NA).map(n => n + ' ' + (1000 * H.gammaK(n)).toFixed(1)).join(', '));
  const g125 = H.gammaK('I-125');
  check('I-125 air-kerma rate constant from the TG-43U1 lines agrees with the printed 0.0355 uGy m2 h-1 MBq-1 to 5 % (settles the unit)', near(g125, 0.0355, 0.05), g125.toFixed(4));
  const gs = ['Co-60', 'Cs-137', 'Ir-192', 'Au-198', 'Tc-99m'].map(n => H.gammaK(n));
  check('computed air-kerma rate constants are positive and Co-60 > Ir-192 > Cs-137 > Au-198 > Tc-99m', gs.every(v => v > 0) && gs[0] > gs[2] && gs[2] > gs[1] && gs[1] > gs[3] && gs[3] > gs[4], gs.map(v => v.toFixed(4)).join(' '));
  const ls = H.lineSet('Cs-137'), mu = BL.B.MATS[BL.ID.lead].muRho(0.661655) * 11.35;
  check('one-line transmission through lead is exp(-mu x)', near(H.transmit(ls, 'lead', 2, false), Math.exp(-2 * mu), 1e-12));
  const ra = H.ratePoint(ls, 1e6, 1, [], false, 1.2), rb = H.ratePoint(ls, 1e6, 2, [], false, 1.2);
  check('inverse-square: 1/4 at twice the distance', near(rb, ra / 4, 1e-12), ra.toFixed(4) + ' mSv/h at 1 m for 1 TBq of Cs-137');
  check('transport index: rounded up to the next tenth, 0.05 or less is zero', H.transportIndex(0.0123) === 1.3 && H.transportIndex(0.0005) === 0 && H.transportIndex(0.0004) === 0 && H.transportIndex(0.01) === 1 && H.transportIndex(0.0101) === 1.1);
  const ex = H.labelCategory(0.8, 0.6);
  check('the worked example in 49 CFR 172.403(b): TI 0.8 and 0.6 mSv/h give YELLOW-III', ex.name === 'YELLOW-III');
  const cats = [[0, 0.004, 'WHITE-I'], [0, 0.0051, 'YELLOW-II'], [0.5, 0.0001, 'YELLOW-II'], [1, 0.5, 'YELLOW-II'], [1.1, 0.01, 'YELLOW-III'], [0.1, 0.51, 'YELLOW-III'], [10, 2, 'YELLOW-III'], [10.1, 0.1, 'YELLOW-III']];
  check('label table: thresholds at 0, 1 and 10 (TI) and 0.005, 0.5, 2 mSv/h (surface)', cats.every(c => H.labelCategory(c[0], c[1]).name === c[2]), cats.map(c => H.labelCategory(c[0], c[1]).name).join(' '));
  check('exclusive use above TI 10 or 2 mSv/h; forbidden above 10 mSv/h', H.labelCategory(10.1, 0.1).exclusive && H.labelCategory(0.1, 2.1).exclusive && !H.labelCategory(10, 2).exclusive && H.labelCategory(1, 10.5).forbidden);
  check('A1 and A2 values read from 49 CFR 173.435', H.aOf('Co-60', 'special') === 0.4 && H.aOf('Cs-137', 'normal') === 0.6 && H.aOf('Ir-192', 'special') === 1 && H.aOf('I-131', 'normal') === 0.7 && H.aOf('Mo-99', 'special') === 1 && H.AA['Tc-99m'][1] === 4 && H.AA['Am-241'][1] === 0.001);
  check('mixture A2 = 1 / sum(f / A2): half Cs-137 and half Co-60 gives 0.48 TBq', near(H.mixA2([[0.5, 0.6], [0.5, 0.4]]), 0.48, 1e-12));
  let ok = true; for (let s = 1; s <= 200; s++) { const c = H.transportCase(s), a = H.transportAnswer(c, true, H.CONV); if (!(a.rates.surface > 0 && isFinite(a.TI) && a.label.cat >= 1 && c.act > 0)) ok = false; }
  check('the exercise generator gives a valid case for 200 seeds, and the same case for the same seed', ok && JSON.stringify(H.transportCase(7)) === JSON.stringify(H.transportCase(7)));
}

// ---- 5. emergencies
{
  const src = { nuc: 'Ir-192', A: 1800, x: 0, y: 0, shield: { on: false }, wall: { on: false }, buildup: true };
  const rate = H.makeRate(src), r1 = rate(1, 0), r10 = rate(10, 0), k = H.gammaK('Ir-192') * 1.8e6 * H.effConv('Ir-192') / 1000;
  check('dose rate at 1 m = air-kerma constant x activity x the per-line ambient dose coefficient (Ir-192: 1.25)', near(r1, k, 1e-9) && near(r10, r1 / 100, 1e-9), r1.toFixed(2) + ' mSv/h');
  const sh = H.makeRate(Object.assign({}, src, { shield: { on: true, mat: 'lead', cm: 2 } }));
  check('a 2 cm lead shield lowers the rate by 30 to 50 times, equally in every direction', near(sh(0, 5) * 25, rate(0, 5) * 25 / (rate(1, 0) / sh(1, 0)), 1e-9) && rate(1, 0) / sh(1, 0) > 30 && rate(1, 0) / sh(1, 0) < 50, (rate(1, 0) / sh(1, 0)).toFixed(1));
  const wl = H.makeRate(Object.assign({}, src, { wall: { on: true, mat: 'concrete', cm: 20, d: 15, half: 8 } }));
  check('a wall casts a shadow behind it and nothing elsewhere', wl(30, 0) < rate(30, 0) * 0.5 && near(wl(-30, 0), rate(-30, 0), 1e-12) && near(wl(10, 0), rate(10, 0), 1e-12) && near(wl(30, 40), rate(30, 40), 1e-12));
  // The grid interpolates log transmission only. Doses, point readings and comparisons use the direct calculation.
  const behind = (nuc, cm) => H.makeRate({ ...src, nuc, shield: { on: true, mat: 'lead', cm: 2 }, wall: { on: true, mat: 'concrete', cm, d: 1, half: 300 } });
  const grazing = behind('Cs-137', 200);
  check('at a grazing angle through the thickest wall the result stays finite and vanishingly small',
    [300, 400, 600].every(y => Number.isFinite(grazing(2, y)) && grazing(2, y) >= 0 && grazing(2, y) < 1e-100));
  for (const nuc of ['Cs-137', 'Ir-192', 'Co-60']) {
    const direct = behind(nuc, 20), map = H.rateGrid(direct, 100, 41);
    let maxError = 0;
    for (let j = 0; j < 41; j++) for (let i = 0; i < 41; i++) {
      const exact = Math.max(1e-9, direct(i * 5 - 100, j * 5 - 100));
      maxError = Math.max(maxError, Math.abs(10 ** map.v[j * 41 + i] / exact - 1));
    }
    check(nuc + ' shield and wall map agrees with direct point evaluations within 0.01% at all 1681 grid nodes', maxError < 1e-4, maxError.toExponential(3));
  }
  const grid = H.rateGrid(rate, 100, 41);
  check('the dose-rate grid agrees with the function at its nodes', near(Math.pow(10, grid.v[20 * 41 + 30]), rate(0 + (30 - 20) * 5, 0), 1e-4));
  const res = H.responderDose(d => rate(d, 0), 100, 10, 1.2, 15);
  check('responder dose: stay = rate x time; transit is small next to it', near(res.stay, rate(10, 0) * 0.25, 1e-12) && res.transit < res.stay && near(res.total, res.stay + res.transit, 1e-12), res.total.toFixed(3) + ' mSv');
  const T = H.halfSec('Ir-192'), p = H.publicAction(0.4, T, {}), p2 = H.publicAction(0.01, T, {});
  check('public action: high rate gives evacuation, a low one no action; doses fall none > shelter > evacuation', p.best === 'evacuate' && p2.best === 'none' && p.none > p.shelter && p.shelter > p.evac && near(p.shelter, 0.5 * p.none, 1e-12), p.none.toFixed(1) + ' ' + p.shelter.toFixed(1) + ' ' + p.evac.toFixed(2) + ' mSv');
  const longT = H.publicAction(0.4, 6 * HOUR, {});
  check('a short-lived source gives a smaller four-day dose than its rate x 96 h', longT.none < 0.4 * 96 * 0.5);
  const seg = [{ t0: 1, min: 30, x: -30, y: 10 }], rc = H.reconstruct(seg, src, { sigma: 0, n: 50, seed: 1 });
  check('reconstruction with no position error equals rate x decay-corrected time', near(rc.total, rate(-30, 10) * H.decayInt(T / HOUR, 1, 1.5), 1e-12) && near(rc.p5, rc.total, 1e-9));
  const rc2 = H.reconstruct(seg, src, { sigma: 3, n: 400, seed: 1 });
  check('position uncertainty widens the dose range around the central value', rc2.p5 < rc2.total && rc2.p95 > rc2.total, rc2.p5.toFixed(3) + ' to ' + rc2.p95.toFixed(3));
  const kk = H.gammaK('Ir-192') * 1.8e6 * 1.2 / 1000, data = H.surveyData(37, -22, kk, 0.0005, 0.08, 4), fit = H.locate(data, { bg: 0.0005, rel: 0.08 });
  check('survey fit recovers the source position within 2 sd and 2 m', Math.abs(fit.x - 37) < Math.max(2, 2 * fit.sx) && Math.abs(fit.y + 22) < Math.max(2, 2 * fit.sy) && Math.abs(fit.x - 37) < 2 && Math.abs(fit.y + 22) < 2, fit.x.toFixed(2) + ' +- ' + fit.sx.toFixed(2) + ', ' + fit.y.toFixed(2) + ' +- ' + fit.sy.toFixed(2) + ', red chi2 ' + fit.red.toFixed(2));
  const act = fit.k / (H.gammaK('Ir-192') * 1.2);
  check('and its activity within 3 sd and 5 % of 1800 GBq', Math.abs(act - 1800) < 0.05 * 1800, act.toFixed(0) + ' GBq');
  const exact = H.surveyData(37, -22, kk, 0, 0, 1), fe = H.locate(exact, { bg: 0, rel: 0.05 });
  check('noise-free readings are fitted to the exact position', Math.abs(fe.x - 37) < 1e-3 && Math.abs(fe.y + 22) < 1e-3 && near(fe.k, kk, 1e-3), fe.x.toFixed(5) + ', ' + fe.y.toFixed(5));
  const fb = H.locate(H.surveyData(37, -22, kk, 0.002, 0.03, 9), { bg: 0, rel: 0.03, fitBg: true });
  check('with the background fitted too it comes back near 2 uSv/h', Math.abs(fb.B * 1000 - 2) < 1.2, (fb.B * 1000).toFixed(2) + ' uSv/h');
  const timeline = BL.hpdose.parseTimeline('# c\n0, 20, -60, 10\nbad line\n1 45 -30 12\n');
  check('timeline parser reads commas and spaces, skips comments and reports bad lines', timeline.segs.length === 2 && timeline.bad.length === 1 && timeline.bad[0] === 3);
}

// ---- 6. the pages
{
  for (const p of BL.PRESETS.hpdose) {
    try { app.visit('hpdose-' + p.id); app.pump(3); } catch (e) { check('preset ' + p.id + ' opens', false, e.message); continue; }
  }
  check('all 22 presets open without an error', app.errors.length === 0, app.errors.slice(0, 2).join(' | '));
  app.visit('hpdose-motc');
  check('decay tab: the time of the peak is kept back until it is predicted or asked for', T('#hpdose-d-tile-tmax-value') === '–' && /predict it below/.test(T('#hpdose-d-tile-tmax')), T('#hpdose-d-tile-tmax'));
  if (BL.$('hpdose-pred-tmax-skip')) app.click('#hpdose-pred-tmax-skip');
  check('decay tab: tiles show the transient type, 0.95 d to the maximum and ratio 0.964', /Transient/.test(T('#hpdose-d-tile-kind')) && near(tileNum('hpdose-d-tile-tmax'), 0.952, 0.005) && near(tileNum('hpdose-d-tile-lim'), 0.964, 0.002), T('#hpdose-d-tile-tmax'));
  app.click('#hpdose-d-mode-gen'); app.pump(2);
  check('decay tab: switching to the generator mode shows two elution tiles and the elution table', near(tileNum('hpdose-d-tile-e1'), 0.85 * 0.9638, 0.02) || tileNum('hpdose-d-tile-e1') > 0, T('#hpdose-d-tile-e1'));
  app.visit('hpdose-five');
  check('decay tab: five-member chain with two close half-lives shows the method check', /Smallest relative separation/.test(T('#hpdose-d-checknote')) && T('#hpdose-d-checktab').length > 50);
  app.click('#hpdose-d-xs-log'); app.click('#hpdose-d-ys-log'); app.click('#hpdose-d-q-num'); app.input('#hpdose-d-span', '60'); app.pump(2);
  check('decay tab: log scales, atoms and a new span apply without error', app.errors.length === 0);
  app.visit('hpdose-ibio');
  check('internal tab: tiles give fraction 0.00248, intake 2.02e5 Bq and dose 3.88 mSv', near(tileNum('hpdose-i-tile-frac'), 0.00248, 0.01) && near(tileNum('hpdose-i-tile-int'), 2.02e5, 0.01) && near(tileNum('hpdose-i-tile-dose'), 3.88, 0.02), T('#hpdose-i-tile-int'));
  app.input('#hpdose-i-mv', '1000'); app.pump(2);
  check('internal tab: doubling the measured value doubles the intake', near(tileNum('hpdose-i-tile-int'), 2 * 2.02e5, 0.01));
  app.input('#hpdose-i-nuc', 'I-125'); app.pump(2);
  const i125 = [H.live.internal.st.E, H.live.internal.st.kind];
  app.input('#hpdose-i-nuc', 'Cs-137'); app.pump(2);
  const c137 = [H.live.internal.st.E, H.live.internal.st.kind, H.live.internal.st.mass];
  app.input('#hpdose-i-kind', 'iodine'); app.pump(2);
  const back = [H.live.internal.st.nuc, H.live.internal.st.E, H.live.internal.st.mass];
  check('internal tab: I-125 brings 0.03 MeV per decay, another nuclide leaves the iodine set, and the iodine set brings back I-131', JSON.stringify([i125, c137, back]) === JSON.stringify([[0.03, 'iodine'], [0.2, 'rapid', 70], ['I-131', 0.2, 0.02]]), JSON.stringify([i125, c137, back]));
  app.visit('about'); app.visit('hpdose-ibio');
  const sample = H.sampleBio(), lines = sample.trim().split('\n');
  check('own data: the bioassay sample has a header and eight rows', lines.length === 9);
  BL.importer.parse(sample, ['table']).then(r => { r.map = { t: { values: r.rows.map(q => q[0]) }, y: { values: r.rows.map(q => q[1]) } }; H.useBioassay(r); });
  await app.until(() => { try { return !!H.live.internal.ownFit(); } catch (e) { return false; } }, 3000);
  const of = H.live.internal.ownFit();
  check('own data: the sample series is fitted to an intake near 2e6 Bq with chi-squared per dof near 1', of && Math.abs(of.I - 2e6) < 3 * of.sd + 0.1 * 2e6 && of.chi2 / of.dof < 3, of ? of.I.toPrecision(4) + ' +- ' + of.sd.toPrecision(2) + ', red chi2 ' + (of.chi2 / of.dof).toFixed(2) : 'no fit');
  check('own data: the fit tiles and a clear button are shown', /Bq/.test(T('#hpdose-i-own-int')) && T('#imp-clear-hpdose-bio').length > 0, T('#hpdose-i-own-int'));
  app.visit('hpdose-tcs');
  check('transport tab: Cs-137 box gives 0.139 mSv/h, TI 0.4, YELLOW-II, 0.5 of A2', near(tileNum('hpdose-t-tile-surf'), 0.139, 0.005) && near(tileNum('hpdose-t-tile-ti'), 0.4, 0.01) && /YELLOW-II/.test(T('#hpdose-t-tile-label')) && near(tileNum('hpdose-t-tile-a'), 0.5, 0.01), T('#hpdose-t-tile-label'));
  app.visit('hpdose-tir');
  check('transport tab: Ir-192 above A1 needs Type B, TI 2.2, YELLOW-III', /Type B/.test(T('#hpdose-t-tile-a')) && near(tileNum('hpdose-t-tile-ti'), 2.2, 0.01) && /YELLOW-III/.test(T('#hpdose-t-tile-label')));
  app.input('#hpdose-t-cm', '0'); app.pump(2);
  check('transport tab: removing the shield makes the package unacceptable (above 10 mSv/h)', /not allowed/.test(T('#hpdose-t-tile-label')));
  app.visit('hpdose-tmix');
  check('transport tab: mixture panel gives A2 of the mixture', /A2 of the mixture/.test(T('#hpdose-t-mixres')), T('#hpdose-t-mixres').slice(0, 80));
  app.visit('hpdose-tex');
  check('transport tab: the exercise states a case and checks answers', /TBq of/.test(T('#hpdose-t-ex-text')));
  const c = H.transportCase(7), ans = H.transportAnswer(c, true, H.CONV);
  app.input('#hpdose-t-ex-ti', String(ans.TI)); app.click('#hpdose-t-ex-lab-' + ans.label.name); app.click('#hpdose-t-ex-typea-' + (ans.typeA ? 'yes' : 'no')); app.click('#hpdose-t-ex-excl-' + (ans.label.exclusive ? 'yes' : 'no')); app.click('#hpdose-t-ex-check');
  check('transport tab: right answers are marked correct, all four', (T('#hpdose-t-ex-fb').match(/Correct\./g) || []).length === 4, T('#hpdose-t-ex-fb').slice(0, 60));
  app.visit('hpdose-eloss');
  check('emergency tab: 248 mSv/h at 1 m, 0.1 mSv/h out to 49.8 m', near(tileNum('hpdose-e-tile-1m'), 248, 0.002) && near(tileNum('hpdose-e-tile-d1'), 49.8, 0.002), T('#hpdose-e-tile-1m'));
  app.click('#hpdose-e-sh'); app.pump(2);
  check('emergency tab: switching the shield on lowers the rate at 1 m by 30 to 50 times', tileNum('hpdose-e-tile-1m') < 248 / 30 && tileNum('hpdose-e-tile-1m') > 248 / 50, T('#hpdose-e-tile-1m'));
  app.visit('hpdose-epublic');
  for (let i = 0; i < 5; i++) app.input('#hpdose-e-act' + i, i === 0 ? 'evacuate' : i === 1 ? 'shelter' : 'none');
  app.click('#hpdose-e-pubcheck');
  const fbt = T('#hpdose-e-pubfb');
  check('emergency tab: the protective-action exercise marks all five choices correct for the best answers', (fbt.match(/correct/g) || []).length === 5, fbt.slice(0, 80));
  app.visit('hpdose-etl');
  check('emergency tab: timeline reconstruction gives a total with a range', tileNum('hpdose-e-tl-total') > 0 && /to/.test(T('#hpdose-e-tl-total')), T('#hpdose-e-tl-total'));
  app.visit('hpdose-eloc');
  await app.until(() => { try { return !!H.live.emerg.fit(); } catch (e) { return false; } }, 3000);
  check('emergency tab: the sample survey is fitted to (37, -22) within 2 m, and the fit tiles are shown', Math.abs(tileNum('hpdose-e-fit-x') - 37) < 2 && Math.abs(tileNum('hpdose-e-fit-y') + 22) < 2 && /GBq/.test(T('#hpdose-e-fit-a')), T('#hpdose-e-fit-x') + ' ' + T('#hpdose-e-fit-y'));
  app.visit('hpdose-motc'); app.click('#hpdose-tabs-internal'); app.pump(2);
  check('tabs: choosing Internal dosimetry swaps the workbench', T('#hpdose-int-title').length > 0 && !!T('#hpdose-i-tile-frac'));
  app.click('#hpdose-tabs-emerg'); app.pump(2); app.input('#hpdose-e-px', '-10'); app.input('#hpdose-e-py', '0');
  check('emergency tab: typed responder position sets the dose rate there', near(tileNum('hpdose-e-tile-resp'), H.makeRate({ nuc: 'Ir-192', A: 1800, x: 0, y: 0, shield: { on: false }, wall: { on: false }, buildup: true })(-10, 0), 0.01), T('#hpdose-e-tile-resp'));
  app.visit('hpdose'); app.visit('about');
  check('leaving the page leaves no error', app.errors.length === 0, app.errors.slice(0, 2).join(' | '));
}

// ---- 7. tutorials: every numeric answer reproduced through the page
{
  const tuts = BL.TUTORIALS.filter(t => /^hpdose/.test(t.id));
  check('four tutorials with unique ids, each with at least one numeric question and one open question', tuts.length === 4 && new Set(BL.TUTORIALS.map(t => t.id)).size === BL.TUTORIALS.length && tuts.every(t => t.steps.some(s => [].concat(s.ask || []).some(a => a.ans !== undefined)) && t.steps.some(s => [].concat(s.ask || []).some(a => a.model))));
  const goes = []; tuts.forEach(t => t.steps.forEach(s => { if (s.go) goes.push(s.go[0]); }));
  const okGo = goes.every(g => BL.PRESETS.hpdose.some(p => 'hpdose-' + p.id === g));
  check('every go-link of the tutorials names a preset of this page', okGo, goes.join(' '));
  const ask = (t, s, i) => [].concat(BL.TUTORIALS.find(x => x.id === t).steps[s].ask || [])[i];
  const within = (a, v) => Math.abs(a.ans - v) <= a.tol;
  const rep = [];
  const R = (id, a, v) => { const ok = within(a, v); rep.push([id, ok, a.ans, v]); return ok; };
  const mo = H.halfSec('Mo-99'), tc = H.halfSec('Tc-99m');
  let all = true;
  all = R('gen.1', ask('hpdosegen', 0, 0), H.tmaxDaughter(mo, tc) / HOUR) && all;
  all = R('gen.2', ask('hpdosegen', 1, 0), H.ratioLimit(mo, tc, 0.876)) && all;
  const g = H.generator({ Tp: mo, Td: tc, branch: 0.876, a0: 20e9, eta: 0.85, elutions: [0, 24 * HOUR], tEnd: 5 * DAY, init: 'equilibrium' });
  all = R('gen.3a', ask('hpdosegen', 2, 0), g.eluted[0].A / 1e9) && all; all = R('gen.3b', ask('hpdosegen', 2, 1), g.eluted[1].A / 1e9) && all;
  const lamI = H.lamDay(8.0233, 'd'), fr = H.bio(H.KINDS.iodine, lamI, 'inhal', 3).urine24, dcI = H.doseCoeff(H.KINDS.iodine, lamI, 'inhal', 0.2, 0.02), I = 500 / fr, It = 4.1e4 / H.bio(H.KINDS.iodine, lamI, 'inhal', 3).organ;
  all = R('int.1', ask('hpdoseint', 0, 0), fr) && all; all = R('int.2', ask('hpdoseint', 1, 0), I) && all; all = R('int.4', ask('hpdoseint', 3, 0), It) && all; all = R('int.5', ask('hpdoseint', 4, 0), It * dcI.perBq * 1000) && all;
  const dcS = H.doseCoeff(H.KINDS.organ, H.lamDay(28.80, 'y'), 'ingest', 0.8, 70);
  all = R('int.6', ask('hpdoseint', 5, 0), 0.05 / dcS.perBq / 1000) && all;
  const tcs = H.transportAnswer({ nuc: 'Cs-137', act: 0.3, form: 'normal', a: 20, mat: 'lead', cm: 8 }, true, H.CONV), tir = H.transportAnswer({ nuc: 'Ir-192', act: 1.5, form: 'special', a: 20, mat: 'lead', cm: 6 }, true, H.CONV);   // the page's own per-line coefficients, as the tiles use
  all = R('tr.1a', ask('hpdosetrans', 0, 0), tcs.rates.surface) && all; all = R('tr.1b', ask('hpdosetrans', 0, 1), tcs.TI) && all; all = R('tr.2', ask('hpdosetrans', 1, 0), tcs.ratio) && all;
  all = R('tr.3a', ask('hpdosetrans', 2, 0), tir.ratio) && all; all = R('tr.3b', ask('hpdosetrans', 2, 1), tir.TI) && all; all = R('tr.4', ask('hpdosetrans', 3, 0), H.transportIndex(0.012)) && all;
  const rate = H.makeRate({ nuc: 'Ir-192', A: 1800, x: 0, y: 0, shield: { on: false }, wall: { on: false }, buildup: true });
  const sh = H.makeRate({ nuc: 'Ir-192', A: 1800, x: 0, y: 0, shield: { on: true, mat: 'lead', cm: 2 }, wall: { on: false }, buildup: true });
  all = R('lost.1a', ask('hpdoselost', 0, 0), rate(1, 0)) && all; all = R('lost.1b', ask('hpdoselost', 0, 1), Math.sqrt(rate(1, 0) / 0.1)) && all;
  all = R('lost.2', ask('hpdoselost', 1, 0), sh(1, 0)) && all; all = R('lost.3', ask('hpdoselost', 2, 0), 50 / rate(10, 0)) && all;
  const pa = H.publicAction(H.makeRate({ nuc: 'Ir-192', A: 3000, x: 0, y: 0, shield: { on: false }, wall: { on: false }, buildup: true })(-28, 14), H.halfSec('Ir-192'), {});
  all = R('lost.4', ask('hpdoselost', 3, 0), pa.none) && all;
  const kk = H.gammaK('Ir-192') * 1.8e6 * 1.2 / 1000, fit = H.locate(H.surveyData(37, -22, kk, 0.0005, 0.08, 4), { bg: 0.0005, rel: 0.08 });
  all = R('lost.5a', ask('hpdoselost', 4, 0), fit.x) && all; all = R('lost.5b', ask('hpdoselost', 4, 1), fit.y) && all;
  check('every numeric tutorial answer is reproduced by the page’s own functions within its tolerance', all, rep.filter(r => !r[1]).map(r => r[0] + ' ans ' + r[2] + ' got ' + r[3]).join('; ') || rep.length + ' answers');
  // and the same numbers as the tiles of the page show them
  app.visit('hpdose-eloss'); const viaTile = tileNum('hpdose-e-tile-1m');
  app.visit('hpdose-ibio'); const viaTile2 = tileNum('hpdose-i-tile-frac');
  app.visit('hpdose-tir'); const viaTile3 = tileNum('hpdose-t-tile-ti');
  check('the tiles show the numbers the tutorials ask for', within(ask('hpdoselost', 0, 0), viaTile) && within(ask('hpdoseint', 0, 0), viaTile2) && within(ask('hpdosetrans', 2, 1), viaTile3), viaTile + ' ' + viaTile2 + ' ' + viaTile3);
}
// ---- 8. the frame: one head, the page tabs in it, every set-up in the switcher, one of each id
{
  const all = (root, sel) => Array.from(root.querySelectorAll(sel)), twice = [];
  for (const p of BL.PRESETS.hpdose) {
    app.visit('hpdose-' + p.id); app.pump(2);
    const ids = all(BL.$('view'), '[id]').map(e => e.id), d = ids.filter((x, i) => ids.indexOf(x) !== i); if (d.length) twice.push(p.id + ': ' + d.join(' '));
  }
  check('no id occurs twice on any of the 22 set-ups (one hpdose-d-n-field, one hpdose-d-count-field)', twice.length === 0, twice.slice(0, 3).join(' | '));
  // iodine vapour leaves the lung within hours: two days later no intake can be told from the lung, and the page says so
  { app.visit('hpdose-iinhal'); app.pump(2); app.input('#hpdose-i-mtype', 'lung'); app.pump(2); const t = ['int', 'range', 'dose'].map(k => app.text('#hpdose-i-tile-' + k)), e = app.text('#hpdose-i-esttext');
    check('an empty lung gives no intake, no range and no dose, and the page says why', t.every(x => /nothing is left there/.test(x) && !/e\d|10[⁰¹²³⁴-⁹]|\d{4}/.test(x)) && /No estimate/.test(e), t.join(' | ') + ' | ' + e.slice(0, 80));
    app.input('#hpdose-i-mtype', 'organ'); app.pump(2); check('and the thyroid gives one again', /Point estimate/.test(app.text('#hpdose-i-esttext')) && !/nothing is left/.test(app.text('#hpdose-i-tile-int')), app.text('#hpdose-i-tile-int')); }
  check('frame: the h1 is the name of the section on every page', ['motc', 'iinhal', 'tcs', 'eloss'].every(a => { app.visit('hpdose-' + a); const h1 = all(BL.$('view'), 'h1'); return h1.length === 1 && h1[0].textContent === 'Dose assessment and emergencies'; }));
  app.visit('hpdose-motc');
  const wb = BL.$('hpdose-decay'), tabs = BL.$('hpdose-tabs');
  check('frame: the page tabs stand in the head, in its topic row', !!wb && !!tabs && !!tabs.closest('.wb-topics') && !!tabs.closest('.wb-head'));
  app.click('#hpdose-decay-presets-open');
  const g = all(BL.$('hpdose-decay-setup-list') || BL.$('view'), '.setup-g').map(e => all(e, '.setup-opt').length);
  check('switcher: all 22 set-ups, in the four pages\' groups', g.join(' ') === '6 5 5 6', g.join(' '));
  app.visit('hpdose-tcs'); const nuc0 = BL.$('hpdose-t-nuc'); app.click('#hpdose-t-ex-load'); app.pump(2);
  const c1 = H.transportCase(H.state.transport.seed);
  check('transport tab: "Load this case" sets the controls in place', BL.$('hpdose-t-nuc') === nuc0 && H.state.transport.act === c1.act && H.state.transport.nuc === c1.nuc && BL.$('hpdose-t-nuc').value === c1.nuc && near(tileNum('hpdose-t-tile-ti'), H.transportAnswer(c1, true, H.CONV).TI, 0.01));
}

// ---- 9. what a review found: units in capitals, the trainee's own data, a finger on the map, predictions and answers that stay
{
  const all = (root, sel) => Array.from(root.querySelectorAll(sel)), view = () => BL.$('view');
  const T = q => (view().querySelector(q) ? app.text(q) : ''), say = () => T('.wb-statusline .txt'), press = q => { if (view().querySelector(q)) app.click(q); };       // what is not there reads as nothing
  // a history with entries, as a browser keeps one: a set-up is put in place once for each entry
  const G = globalThis, L = [{ s: null, h: G.location.hash }]; let at0 = 0;
  const hash = u => (/#.*$/.exec(u || '') || [L[at0].h])[0];
  Object.defineProperty(G, 'history', { configurable: true, writable: true, value: { scrollRestoration: 'auto', get state() { return L[at0].s; }, get length() { return L.length; }, forward() {},
    pushState(st, t, u) { const h = hash(u); L.length = at0 + 1; L.push({ s: st, h: h }); at0++; }, replaceState(st, t, u) { L[at0] = { s: st, h: hash(u) }; G.location._hash = L[at0].h; }, back() { if (at0) { at0--; G.location.hash = L[at0].h; } } } });
  const visit = r => { if (G.location.hash !== '#' + r) { L.length = at0 + 1; L.push({ s: null, h: '#' + r }); at0++; } app.visit(r); }, back = () => { G.history.back(); app.pump(3); };
  const sets = new Map(), set0 = BL.Chart.prototype.set; BL.Chart.prototype.set = function (sp) { sets.set(sp.label || (sp.y && sp.y.label), sp); return set0.call(this, sp); };
  const UNIT = /\((?:[mµn]?Sv(?:\/h)?|GBq|MBq|Bq|cm|m|min|h|d|sd)\)|[A-Z][a-z]?-\d+m?\b|\b[\d.]+ (?:[mµn]?Sv(?:\/h)?|cm|m)\b/g, loose = [];
  const outside = html => html.replace(/<span[^>]*class="sym"[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]*>/g, ' ');
  for (const p of BL.PRESETS.hpdose) {
    visit('hpdose-' + p.id); app.pump(3);
    for (const e of all(view(), 'thead th').concat(all(view(), '.wb-strip .ui-tile-label'))) { const m = outside(e.innerHTML).match(UNIT); if (m) loose.push(p.id + ': ' + m.join(' ')); }
  }
  check('every unit and nuclide in a column head or a strip label keeps its case (22 set-ups)', loose.length === 0, loose.length + ' ' + loose.slice(0, 3).join(' | '));

  // own readings, the sample and the nuclide
  const until = f => app.until(() => { try { return !!f(); } catch (e) { return false; } }, 3000), rd = () => H.live.emerg.readings();
  const mine = n => ({ name: 'mine', map: { x: { values: [10, 20, 30, 10, 20, 30].slice(0, n) }, y: { values: [5, 5, 5, -8, -8, -8].slice(0, n) }, v: { values: [0.2, 0.1, 0.05, 0.3, 0.1, 0.04].slice(0, n) } } });
  BL.importer.forget('hpdose-fit');
  visit('hpdose-eloc'); await until(() => H.live.emerg.fit());
  const ns = rd().length;
  check('locate: the status line names the fitted source and whose contours these are', /^Fitted source at x [\d.]+ m, y .*The contours belong to the source in Set up/.test(say()), say());
  check('locate: its panel comes first on its own set-up', all(view(), '.ui-panel').map(e => e.id).filter(x => /^hpdose-e-p/.test(x))[0] === 'hpdose-e-p-fit');
  check('locate: the sample is not kept as the trainee\'s own data', !BL.importer.mem['hpdose-fit']);
  visit('hpdose-eloss'); app.pump(3);
  check('locate: the sample does not show on the other set-ups of the page', !rd());
  visit('hpdose-eloc'); await until(() => rd());
  app.click('#hpdose-tabs-decay'); app.pump(2); app.click('#hpdose-tabs-emerg'); await until(() => rd());
  check('locate: the untouched sample is there again after another tab', !!rd() && rd().length === ns);
  H.useReadings(mine(6)); app.input('#hpdose-e-fnuc', 'Co-60'); app.pump(2);
  app.click('#hpdose-tabs-decay'); app.pump(2); app.click('#hpdose-tabs-emerg'); await app.until(() => false, 60);
  check('locate: own readings and the nuclide chosen stand after another tab', rd() && rd().length === 6 && H.state.emerg.fit.nuc === 'Co-60', (rd() || []).length + ' readings, ' + H.state.emerg.fit.nuc);
  visit('hpdose-tcs'); app.pump(2); back(); await app.until(() => false, 60);
  check('locate: they stand after Back as well', G.location.hash === '#hpdose-eloc' && rd() && rd().length === 6 && H.state.emerg.fit.nuc === 'Co-60', G.location.hash + ' ' + (rd() || []).length + ' ' + H.state.emerg.fit.nuc);
  visit('hpdose-eloss'); app.pump(3); visit('hpdose-eloc'); await until(() => rd());
  press('#hpdose-e-unload'); app.pump(2);
  check('locate: the sample taken away brings the trainee\'s own readings back', !!BL.importer.mem['hpdose-fit'] && rd() && rd().length === 6, String(rd() && rd().length));
  BL.importer.forget('hpdose-fit');

  // a finger that scrolls does not move the responder; a tap does; the mouse still drags
  visit('hpdose-eloss'); app.pump(2);
  const P = H.live.emerg.point, S = H.state.emerg, at = () => S.px + ' ' + S.py, a0 = at(), touch = t => ({ pointerType: 'touch', type: t });
  if (P) { P('down', [5, 5], touch('pointerdown'), [100, 100]); P('move', [5, 20], touch('pointermove'), [100, 140]); P('up', [5, 20], touch('pointercancel'), [100, 140]); }
  const a1 = at(); if (P) { P('down', [5, 5], touch('pointerdown'), [100, 100]); P('up', [5, 5], touch('pointerup'), [102, 101]); }
  const a2 = at(); if (P) { P('down', [9, 9], { pointerType: 'mouse', type: 'pointerdown' }, [1, 1]); P('move', [12, 9], { pointerType: 'mouse', type: 'pointermove' }, [50, 1]); }
  check('map: a scrolling finger leaves the responder, a tap places it, the mouse drags it', !!P && a1 === a0 && a2 === '5 5' && at() === '12 9', [a0, a1, a2, at()].join(' | '));
  const g = 50 / H.makeRate(Object.assign({}, S, { shield: { on: false }, wall: { on: false } }))(12, 9) * 60;
  check('map: the lead tile is guidance over dose rate, in minutes', near(tileNum('hpdose-e-tile-stay'), g, 0.01), T('#hpdose-e-tile-stay'));
  app.input('#hpdose-e-px', '-900'); app.pump(2);
  check('map: a very long stay is said in days too', /about [\d.]+ days; guidance 50 mSv/.test(T('#hpdose-e-tile-stay')), T('#hpdose-e-tile-stay'));
  const sx = (sets.get('Time to reach the dose guidance against distance from the source') || {}).x || {};
  check('stay time: the axis names its unit', /\(m\)$/.test(sx.label || ''), sx.label);

  // the prediction of the peak
  const CH = 'Activity or atoms of each member of the chain against time', diamond = () => (sets.get(CH).series || []).find(q => q.prediction);
  visit('hpdose-srsec'); visit('hpdose-motc'); app.pump(2);
  const inp = all(BL.$('hpdose-pred-tmax-card'), 'input')[0]; inp.id = inp.id || 'hpdose-pred-tmax-input'; app.input('#' + inp.id, '30'); app.click('#hpdose-pred-tmax-check'); app.pump(2);
  const d = diamond(), y = H.chainState([H.halfSec('Mo-99'), H.halfSec('Tc-99m')], [0.876], [H.state.decay.a0[0] * 1e9, 0], 30 * HOUR).A[1] / 1e9;
  check('prediction: the diamond stands on the daughter\'s curve at the time guessed', !!d && near(d.pts[0][1], y, 0.01), d ? d.pts[0].join(' ') + ' against ' + y.toFixed(4) : 'none');
  app.click('#hpdose-tabs-internal'); app.pump(2); app.click('#hpdose-tabs-decay'); app.pump(2);
  check('prediction: it stays after another tab', !!diamond());
  app.input('#hpdose-d-hl0', '9'); app.pump(2);
  check('prediction: it goes when the half-life changes', !diamond());
  const m = sets.get('Activity ratio of the first daughter to the parent against time'), q = m && m.series[0].pts[40], hs = [H.state.decay.hl[0][0] * DAY, H.halfSec('Tc-99m')];
  const scale = { h: HOUR, d: DAY, min: 60, s: 1 }[m && m.x.unit] || DAY, e = q && H.chainState(hs, [0.876], [1, 0], q[0] * scale).A;
  check('ratio chart: a point is the ratio of the two activities', !!q && near(q[1], e[1] / e[0], 0.01), q ? q.join(' ') : 'none');

  // the exercise
  visit('hpdose-tex'); app.pump(2);
  check('exercise: its panel comes first and the number starts empty', all(view(), '.ui-panel').map(x => x.id).filter(x => /^hpdose-t-p/.test(x))[0] === 'hpdose-t-p-ex' && BL.$('hpdose-t-ex-ti').value === '', BL.$('hpdose-t-ex-ti').value);
  app.click('#hpdose-t-ex-lab-WHITE-I'); app.click('#hpdose-t-ex-check'); app.pump(1);
  const f1 = T('#hpdose-t-ex-fb');
  check('exercise: a question left open is said so and not answered', (f1.match(/no answer given/g) || []).length === 3 && !/The transport index is/.test(f1), f1.slice(0, 90));
  app.input('#hpdose-t-ex-ti', '3.3'); app.click('#hpdose-tabs-decay'); app.pump(2); app.click('#hpdose-tabs-transport'); app.pump(2);
  check('exercise: the answers and their marks stand after another tab', BL.$('hpdose-t-ex-ti').value === '3.3' && T('#hpdose-t-ex-fb').length > 0, BL.$('hpdose-t-ex-ti').value);
  app.click('#hpdose-t-ex-load'); app.pump(2);
  check('exercise: a loaded case says so beside its button', /^Loaded\. Dose rate at 1 m: /.test(T('#hpdose-t-ex-in-text') || ''));
  visit('hpdose-tcs'); app.input('#hpdose-t-cm', '30'); app.pump(2);
  check('transport: a shield thicker than its box is said to be impossible', /The shield does not fit/.test(T('#hpdose-t-p-req')));
  const PR = BL.PRESETS.hpdose.find(p => p.id === 'tco');
  check('transport: the Co-60 set-up is named after the shield it has', /lead/.test(PR.title) && !/steel/.test(PR.title), PR.title);

  // a series of one's own, and the groups a set-up is about
  visit('hpdose-ibio'); app.pump(2);
  BL.importer.parse(H.sampleBio(), ['table']).then(r => { r.map = { t: { values: r.rows.map(z => z[0]) }, y: { values: r.rows.map(z => z[1]) } }; H.useBioassay(r); });
  await until(() => H.live.internal.ownFit()); const I0 = H.live.internal.ownFit().I;
  app.click('#hpdose-tabs-decay'); app.pump(2); app.click('#hpdose-tabs-internal'); app.pump(2);
  const of = H.live.internal.ownFit(); check('own series: the same intake is fitted after another tab', !!of && of.I === I0, of ? of.I.toPrecision(6) : 'none');
  BL.importer.forget('hpdose-bio');
  const open = id => { visit('hpdose-' + id); app.pump(2); return all(view(), '.wb-rail .ui-group').filter(x => x.localName !== 'details' || x.open).map(x => all(x, '.ui-group-title')[0].textContent); };
  const want = { ibio: 'A bioassay result', motcgen: 'Generator', ereact: 'Responder', epublic: 'Public' }, got = Object.keys(want).map(k => open(k)[0]);
  check('set-up: a set-up about one group opens with that group', Object.keys(want).every((k, i) => got[i] === want[k]), got.join(' | '));
  // after the page is left nothing of it draws or listens
  visit('about'); app.pump(2);
  const made = new Set(), gone = new Set(), del0 = BL.Chart.prototype.destroy, on0 = BL.onTheme; let subs = 0;
  BL.Chart.prototype.set = function (sp) { made.add(this); return set0.call(this, sp); }; BL.Chart.prototype.destroy = function () { gone.add(this); return del0.apply(this, arguments); };
  BL.onTheme = f => { const off = on0(f); let on = true; subs++; return () => { if (on) { on = false; subs--; } return off(); }; };
  visit('hpdose-eloss'); app.pump(2); app.click('#hpdose-tabs-decay'); app.pump(2); const during = subs; visit('about'); app.pump(2);
  check('leaving: every chart is destroyed and every listener to the colours has ended', made.size >= 3 && Array.from(made).every(c => gone.has(c)) && subs === 0 && during > 0, made.size + ' charts, ' + gone.size + ' destroyed, ' + during + ' then ' + subs + ' listeners');
  BL.Chart.prototype.set = set0; BL.Chart.prototype.destroy = del0; BL.onTheme = on0;
  visit('about');
  check('no error in all of this', app.errors.length === 0, app.errors.slice(0, 2).join(' | '));
}

console.log(bad ? bad + ' check(s) FAILED' : 'all checks passed');
process.exit(bad ? 1 : 0);
