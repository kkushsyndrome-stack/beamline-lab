// Tests of MR physics lab parts 1 and 6 (src/mods/mrphys_contrast.js and src/mods/mrphys_fast.js): the pure functions against results
// that can be stated, and every set-up and mission driven through the page.
//   node tools/t_mrphys_p1.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/mrphys.js', 'mods/mrphys_bloch.js', 'mods/mrphys_contrast.js', 'mods/mrphys_fast.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, mr = BL.mr, C = mr.contrast, F = mr.fast, $ = s => app.$(s);
let pass = 0, fail = 0;
const check = (ok, what, detail) => { if (ok) pass++; else fail++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (detail !== undefined && detail !== '' ? '  [' + detail + ']' : '')); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const noNewErrors = (fn, what) => { const a = app.errors.length, c = app.consoleErrors.length; fn(); const ok = app.errors.length === a && app.consoleErrors.length === c; check(ok, what, ok ? '' : app.consoleErrors.slice(c).concat(app.errors.slice(a).map(x => String(x.error && x.error.stack))).join(' | ').slice(0, 500)); };
const done = async (fn, ms) => app.until(fn, ms || 15000);
const val = id => app.text('#' + id);

BL.missions.reset();
check(!!C && !!F && typeof C.contrastMap === 'function' && typeof F.scanInfo === 'function', 'BL.mr.contrast and BL.mr.fast exist');
check(BL.mrphys.problems().length === 0, 'BL.mrphys.problems() is empty with both parts loaded', BL.mrphys.problems().join(' | '));
const ids = BL.mrphys.parts().map(p => p.id).join();
check(/contrast/.test(ids) && /fast/.test(ids), 'both parts are registered', ids);
check(BL.PRESETS.mrphys.filter(p => /^contrast-|^fast-/.test(p.id)).map(p => p.id).join() === 'contrast-t1w,contrast-t2w,contrast-flair,contrast-stir,fast-tse,fast-epi,fast-time', 'the seven set-ups are registered as presets');
check(BL.MISSIONS.filter(m => /^mrphys-(contrast|fast)-/.test(m.id)).length === 6 && BL.MISSIONS.filter(m => /^mrphys-(contrast|fast)-/.test(m.id)).every(m => m.section === 'mrphys' && m.stars.length === 3 && m.steps.length <= 4 && m.title.length <= 48), 'six missions, section mrphys, three star criteria each, at most four steps, titles up to 48 characters');
check([1, 2, 3].every(l => BL.MISSIONS.some(m => /^mrphys-contrast-/.test(m.id) && m.level === l)) && [1, 2, 3].every(l => BL.MISSIONS.some(m => /^mrphys-fast-/.test(m.id) && m.level === l)), 'each part has missions at levels 1, 2 and 3');

// ================================================================ part 1: pure functions
console.log('\n-- part 1: pure functions');
const set15 = C.tissueSet(1.5), set3 = C.tissueSet(3);
const ph = mr.phantom('head', 128);
{
  const les = C.tissueSet(1.5, { t1: 1500, t2: 111, pd: 0.5 });
  check(les.lesion.t1 === 1500 && les.lesion.t2 === 111 && les.lesion.pd === 0.5 && les.wm.t1 === mr.tissue('wm', 1.5).t1 && mr.tissue('lesion', 1.5).t1 !== 1500, 'tissueSet edits only the lesion and leaves the engine table alone');
}
// the null time: zero signal in the rendered image, equal to the engine's value
for (const [key, TR, TE] of [['csf', 9000, 100], ['fat', 3500, 40], ['wm', 3000, 20], ['gm', 6000, 30], ['lesion', 5000, 60]]) {
  const ti = mr.tiNull(set15[key].t1, TR), tab = C.nullTable(set15, TR, TE).find(r => r.key === key);
  const img = C.image(ph, set15, { kind: 'ir', TR, TI: ti, TE }), lab = ph.keys.indexOf(key);
  let worst = 0, n = 0, other = 0;
  for (let i = 0; i < img.length; i++) { if (ph.labels[i] === lab) { worst = Math.max(worst, Math.abs(img[i])); n++; } else if (ph.labels[i] > 0 && ph.keys[ph.labels[i]] !== 'bone') other = Math.max(other, Math.abs(img[i])); }
  check(n > 20 && worst < 1e-12 && other > 1e-3 && tab.ti === ti, 'TI = ' + ti.toFixed(1) + ' ms nulls ' + key + ' in the rendered image (' + n + ' pixels, max |S| ' + worst.toExponential(1) + ') and equals BL.mr.tiNull', 'other tissues up to ' + other.toFixed(3));
}
{
  const ti = mr.tiNull(set15.csf.t1, Infinity);
  check(near(ti, set15.csf.t1 * Math.LN2, 1e-9) && near(C.nullTable(set15, 1e9, 0).find(r => r.key === 'csf').ti, set15.csf.t1 * Math.LN2, 1e-6), 'null time tends to T1 ln 2 for a long TR');
  const t = C.nullTable(set15, 800, 500).find(r => r.key === 'csf'), t2 = C.nullTable(set15, 9000, 100).find(r => r.key === 'csf');
  check(t.fits === false && t2.fits === true, 'a null time that cannot fit before the next excitation is flagged', 'TI ' + t.ti.toFixed(0) + ' ms + TE 500 ms against TR 800 ms');
}
// spin echo tends to the proton density map
{
  const img = C.image(ph, set15, { kind: 'se', TR: 1e7, TE: 0.001 }), pdm = mr.render(ph, k => (set15[k] ? set15[k].pd : 0));
  let worst = 0; for (let i = 0; i < img.length; i++) worst = Math.max(worst, Math.abs(img[i] - pdm[i]));
  check(worst < 1e-4, 'spin-echo image at TR = 1e7 ms, TE = 0.001 ms equals the proton-density map', 'max difference ' + worst.toExponential(2));
}
// magnitude = |real|
{
  let worst = 0, nneg = 0;
  for (let TI = 20; TI < 3000; TI += 37) for (const k of Object.keys(set15)) { const r = mr.ir(set15[k], 4000, TI, 30), m = mr.irMag(set15[k], 4000, TI, 30), s = mr.signal(set15[k], C.seqFor({ kind: 'ir', TR: 4000, TE: 30, TI }, 'mag')); worst = Math.max(worst, Math.abs(Math.abs(r) - m), Math.abs(m - s)); if (r < 0) nneg++; }
  check(worst < 1e-12 && nneg > 20, 'magnitude inversion-recovery signal is the absolute value of the real one (seqFor mag and real), with ' + nneg + ' negative real values checked');
}
// the contrast map against a brute-force search
for (const [a, b, seq, rg] of [['wm', 'gm', { kind: 'se' }, { trMin: 100, trMax: 6000, teMin: 5, teMax: 200 }], ['csf', 'wm', { kind: 'se' }, { trMin: 100, trMax: 6000, teMin: 5, teMax: 200 }], ['gm', 'wm', { kind: 'ir', TI: 450 }, { trMin: 600, trMax: 9000, teMin: 5, teMax: 150 }], ['lesion', 'wm', { kind: 'irmag', TI: 400 }, { trMin: 600, trMax: 9000, teMin: 5, teMax: 150 }]]) {
  const o = Object.assign({ nx: 40, ny: 30 }, rg), m = C.contrastMap(set15, a, b, seq, o);
  let best = -1, bt = 0, be = 0; const dx = (rg.trMax - rg.trMin) / 40, dy = (rg.teMax - rg.teMin) / 30;
  for (let j = 0; j < 30; j++) for (let i = 0; i < 40; i++) {
    const tr = rg.trMin + (i + 0.5) * dx, te = rg.teMin + (j + 0.5) * dy;
    if (te > 0.5 * tr || (seq.TI && tr < seq.TI + te)) continue;
    const s = Object.assign({}, seq, { TR: tr, TE: te }), d = Math.abs(mr.signal(set15[a], s) - mr.signal(set15[b], s));
    if (d > best) { best = d; bt = tr; be = te; }
  }
  check(near(m.best.value, best, 1e-12) && near(m.best.tr, bt, 1e-9) && near(m.best.te, be, 1e-9) && near(m.max, best, 1e-6), 'contrast map maximum for ' + a + ' against ' + b + ' (' + seq.kind + ') agrees with a brute-force search', 'TR ' + bt.toFixed(0) + ' ms, TE ' + be.toFixed(1) + ' ms, ' + best.toFixed(4));
}
{
  const o = { trMin: 100, trMax: 6000, teMin: 5, teMax: 200, nx: 40, ny: 30, scanLines: 128, nex: 1 }, d = C.contrastMap(set15, 'gm', 'wm', { kind: 'se' }, Object.assign({ metric: 'diff' }, o)), e = C.contrastMap(set15, 'gm', 'wm', { kind: 'se' }, Object.assign({ metric: 'eff' }, o));
  let bf = -1, btr = 0; for (let j = 0; j < 30; j++) for (let i = 0; i < 40; i++) { const tr = 100 + (i + 0.5) * 5900 / 40, te = 5 + (j + 0.5) * 195 / 30; if (te > 0.5 * tr) continue; const s = { kind: 'se', TR: tr, TE: te }, v = Math.abs(mr.signal(set15.gm, s) - mr.signal(set15.wm, s)) / Math.sqrt(tr * 128 / 1000); if (v > bf) { bf = v; btr = tr; } }
  check(e.best.tr < 0.6 * d.best.tr && near(e.best.value, bf, 1e-12) && near(e.best.tr, btr, 1e-9), 'the per-unit-time map prefers a shorter TR than the plain difference map and matches a brute-force search', 'TR ' + e.best.tr.toFixed(0) + ' ms against ' + d.best.tr.toFixed(0) + ' ms');
}
// scan time, SNR and contrast per unit time on hand-worked cases
check(C.scanTimeMs(500, 128, 2) === 128000 && C.scanTimeMs(4000, 256, 1) === 1024000 && C.scanTimeMs(3.5, 100, 3) === 1050, 'scan time = TR x lines x averages (500 x 128 x 2 = 128 s; 4000 x 256 = 1024 s)');
check(near(C.relSNR(1, 4, 64), 200 * Math.SQRT2, 1e-9) && near(C.relSNR(0.5, 1, 128), 50, 1e-9) && near(C.relSNR(-0.25, 1, 256), 25 / Math.SQRT2, 1e-9), 'relative SNR at a fixed field of view: S = 1, 4 averages, 64 lines gives 200 sqrt(2) = 283; |S| = 0.5 at 128 lines gives 50; a signed -0.25 at 256 lines gives 17.7');
check(near(C.relSNR(1, 1, 256) / C.relSNR(1, 1, 128), Math.SQRT1_2, 1e-12) && near(C.relSNR(1, 1, 64) / C.relSNR(1, 1, 128), Math.SQRT2, 1e-12), 'part 1: 128 to 256 lines gives 1/sqrt(2) = 0.707 of the signal-to-noise, and 128 to 64 gives sqrt(2) = 1.414');
check(near(C.efficiency(0.2, 4000), 0.1, 1e-12) && near(C.efficiency(0.3, 1e6), 0.3 / Math.sqrt(1000), 1e-12) && near(C.efficiency(0.2, 16000, 4), 0.1, 1e-12), 'contrast per unit time = contrast x sqrt(averages) / sqrt(time in s): 0.2 in 4 s is 0.1, and so is 0.2 in 16 s with 4 averages');
{
  const d = 0.12, a1 = C.efficiency(d, C.scanTimeMs(400, 128, 1), 1), a4 = C.efficiency(d, C.scanTimeMs(400, 128, 4), 4);
  check(near(a1, a4, 1e-12) && near(C.relSNR(1, 4, 128) / Math.sqrt(C.scanTimeMs(300, 128, 4)), C.relSNR(1, 1, 128) / Math.sqrt(C.scanTimeMs(300, 128, 1)), 1e-9), 'contrast per unit time does not change with the number of averages (contrast-to-noise grows as sqrt(n), time as n)');
}
// weighting in words
{
  const w = (TR, TE) => C.weighting(set15, { kind: 'se', TR, TE }).label;
  check(w(450, 12) === 'T1 weighted' && w(4000, 100) === 'T2 weighted' && w(4000, 12) === 'Proton density weighted' && /oppose/.test(w(450, 100)), 'weighting words: (450, 12) T1; (4000, 100) T2; (4000, 12) proton density; (450, 100) opposing effects', [w(450, 12), w(4000, 100), w(4000, 12), w(450, 100)].join(' | '));
  const fl = C.weighting(set15, { kind: 'irmag', TR: 9000, TE: 100, TI: mr.tiNull(set15.csf.t1, 9000) });
  check(fl.nulled.join() === 'csf' && /cerebrospinal fluid nulled/.test(fl.label), 'the fluid-nulled set-up is described as nulling cerebrospinal fluid', fl.label);
  const st = C.weighting(set15, { kind: 'irmag', TR: 3500, TE: 40, TI: mr.tiNull(set15.fat.t1, 3500) });
  check(st.nulled.join() === 'fat', 'the fat-nulled set-up is described as nulling fat', st.label);
}
// the magnitude pitfall: two tissues equally bright, one inverted
{
  const xs = C.irAmbiguity(set15.fat, set15.wm, 3500, 40);
  const a = mr.ir(set15.fat, 3500, xs[0], 40), b = mr.ir(set15.wm, 3500, xs[0], 40), ma = mr.irMag(set15.fat, 3500, xs[0], 40), mb = mr.irMag(set15.wm, 3500, xs[0], 40);
  check(xs.length >= 1 && a * b < 0 && near(ma, mb, 1e-9) && Math.abs(a) > 0.05, 'fat and white matter are equally bright in magnitude at TI = ' + xs[0].toFixed(1) + ' ms although their real signs differ', 'real ' + a.toFixed(4) + ' and ' + b.toFixed(4));
  check(C.irAmbiguity(set15.wm, set15.wm, 3500, 40).length === 0, 'a tissue never cancels itself: no crossing for identical tissues');
}
// noise: a nulled tissue is not black in the magnitude image
{
  const ti = mr.tiNull(set15.csf.t1, 9000), clean = C.image(ph, set15, { kind: 'ir', TR: 9000, TI: ti, TE: 100 }), sg = 0.03, nz = C.noisy(clean, sg, 5), lab = ph.keys.indexOf('csf');
  const mask = new Uint8Array(clean.length); let n = 0; for (let i = 0; i < mask.length; i++) if (ph.labels[i] === lab) { mask[i] = 1; n++; }
  const sm = mr.stats(nz.mag, mask), sr = mr.stats(nz.real, mask), se = mr.RICIAN.sd * sg / Math.sqrt(n);
  check(near(sm.mean, mr.RICIAN.mean * sg, 4 * se) && near(sr.mean, 0, 4 * sg / Math.sqrt(n)), 'noise on the nulled fluid: magnitude mean ' + (sm.mean / sg).toFixed(3) + ' sigma (theory 1.2533), real mean ' + (sr.mean / sg).toFixed(3) + ' sigma (theory 0), ' + n + ' pixels');
  const again = C.noisy(clean, sg, 5);
  check(again.mag[1000] === nz.mag[1000] && again.real[5000] === nz.real[5000], 'noise is seeded: the same seed gives the same image');
}
{
  const T1w = { kind: 'se', TR: 450, TE: 12 }, T2w = { kind: 'se', TR: 4000, TE: 100 };
  const a15 = C.signals(set15, T1w), a3 = C.signals(set3, T1w), b15 = C.signals(set15, T2w), b3 = C.signals(set3, T2w);
  check(a15.wm > 1.1 * a15.gm && a3.wm > 1.1 * a3.gm && a15.csf < a15.gm && a3.csf < a3.gm, 'T1-weighted spin echo, tissue table read at run time: white matter brighter than grey by ' + (100 * (a15.wm / a15.gm - 1)).toFixed(0) + ' % at 1.5 T and ' + (100 * (a3.wm / a3.gm - 1)).toFixed(0) + ' % at 3 T, fluid darker than both');
  check(b15.gm > b15.wm && b3.gm > b3.wm && ['wm', 'gm', 'fat', 'muscle', 'lesion'].every(k => b15.csf > b15[k] && b3.csf > b3[k]), 'T2-weighted spin echo at both fields: grey matter brighter than white, fluid the brightest tissue');
}

// ================================================================ part 1: the page
console.log('\n-- part 1: the page');
for (const id of ['contrast-t1w', 'contrast-t2w', 'contrast-flair', 'contrast-stir']) {
  noNewErrors(() => app.visit('mrphys-' + id), 'set-up ' + id + ' opens without errors');
  const cur = C.current();
  check(!!$('#mrphys-contrast-img-canvas') && !!$('#mrphys-contrast-map-canvas') && !!$('#mrphys-contrast-chart') && !!$('#mrphys-contrast-t-contrast-value') && !!cur && Object.keys(cur.signals).length === 6, id + ': image, map, chart, tiles and six tissue signals are present');
  {
    const m = cur.map, w = m.stage.world(), cv = m.stage.canvas, S0 = m.stage, inside = (x, y) => x >= 0 && y >= 0 && x <= S0.w && y <= S0.h;
    const op = S0.toScreen(cur.S.TR, cur.S.TE), bp = S0.toScreen(m.best.tr, m.best.te), lo = S0.toScreen(m.range.trMin, m.range.teMin), hi = S0.toScreen(m.range.trMax, m.range.teMax);
    check(w.x0 === m.range.trMin && w.x1 === m.range.trMax && w.y0 === m.range.teMin && w.y1 === m.range.teMax && inside(op[0], op[1]) && inside(bp[0], bp[1]) && inside(lo[0], lo[1]) && inside(hi[0], hi[1]) && hi[0] > lo[0] && hi[1] < lo[1], id + ': the contrast map stage world equals its TR and TE range, and the operating point and the best point map inside the canvas', 'op ' + op.map(v => v.toFixed(0)) + ' best ' + bp.map(v => v.toFixed(0)) + ' canvas ' + S0.w + 'x' + S0.h);
  }
  const ir = /flair|stir/.test(id);
  check((!!$('#mrphys-contrast-imgreal') && !!$('#mrphys-lab-pane-real')) === ir, id + ': the real image is shown only for inversion recovery');
}
{
  app.visit('mrphys-contrast-t1w'); app.pump(4);
  check(val('mrphys-contrast-t-weight-value') === 'T1-weighted' && /^115/.test(val('mrphys-contrast-t-time-value')), 'T1-weighted set-up: tile says T1 weighted; scan time 450 x 128 x 2 = 115 s', val('mrphys-contrast-t-time-value'));
  const c0 = C.current(), nowSig = c0.signals;
  app.input('#mrphys-contrast-tr', '4000'); app.input('#mrphys-contrast-te', '15');
  const s = C.current().signals, set = C.tissueSet(1.5), ref = C.signals(set, { kind: 'se', TR: 4000, TE: 15 });
  check(near(s.wm, ref.wm, 1e-12) && near(s.csf, ref.csf, 1e-12) && val('mrphys-contrast-t-weight-value') === 'Proton density-weighted', 'typing TR = 4000 ms and TE = 15 ms changes the signals to the engine\'s and the weighting to proton density', 'wm ' + s.wm.toFixed(4));
  app.click('#mrphys-contrast-quick-t2w');
  check(C.current().S.TR === 4000 && C.current().S.TE === 100 && val('mrphys-contrast-t-weight-value') === 'T2-weighted', 'quick-set T2 weighted sets TR 4000 ms and TE 100 ms');
  app.click('#mrphys-contrast-quick-t1w');
  check(C.current().S.TR === 450 && C.current().S.TE === 12, 'quick-set T1 weighted sets TR 450 ms and TE 12 ms');
  // the page's main action: the same three quick sets in turn, each named before it is pressed
  { const next = $('#mrphys-contrast-next'), seen = []; for (let i = 0; i < 3; i++) { const said = next.textContent.trim(); app.click('#mrphys-contrast-next'); seen.push(said + ' > ' + C.current().S.TR + '/' + C.current().S.TE + ' ' + val('mrphys-contrast-t-weight-value')); }
    check(seen.join('; ') === 'Show T2-weighted > 4000/100 T2-weighted; Show proton density > 4000/12 Proton density-weighted; Show T1-weighted > 450/12 T1-weighted', 'the main action walks through the three weightings, and its label names the one that comes', seen.join('; ')); }
  check($('#mrphys-contrast-open-basic').getAttribute('href') === '#imaging-contrast' && !!$('#mrphys-contrast-open-basic').closest('#mrphys-contrast-tissue-panel'), 'the link to the MR and PET page stands at the end of the Tissues panel');
  app.click('#mrphys-contrast-b0-b3');
  const s3 = C.signals(C.tissueSet(3), { kind: 'se', TR: 450, TE: 12 });
  check(near(C.current().signals.wm, s3.wm, 1e-12) && C.current().S.B0 === 3, 'choosing 3 T switches the tissue table (engine values at 3 T)');
  app.click('#mrphys-contrast-b0-b15');
  app.input('#mrphys-contrast-les-t1', '2000'); app.input('#mrphys-contrast-les-t2', '200');
  const le = C.tissueSet(1.5, { t1: 2000, t2: 200, pd: C.tissueSet(1.5).lesion.pd });
  check(near(C.current().signals.lesion, C.signals(le, { kind: 'se', TR: 450, TE: 12 }).lesion, 1e-12), 'editing the lesion T1 and T2 changes the lesion signal as the equation says');
  app.input('#mrphys-contrast-nex', '4');
  check(val('mrphys-contrast-t-time-value') === '3 min 50 s', 'four averages double the scan time to 450 x 128 x 4 = 230 s (3 min 50 s)', val('mrphys-contrast-t-time-value'));
  const a = Number(val('mrphys-contrast-t-perTime-value')); app.input('#mrphys-contrast-nex', '1'); const b = Number(val('mrphys-contrast-t-perTime-value'));
  check(a > 0 && near(a, b, 1e-9 + 1e-3 * a), 'the contrast-per-unit-time tile does not change with the averages', a + ' and ' + b);
  app.click('#mrphys-lab-setup-reset'); app.pump(8);
  check(C.current().S.TR === 450 && C.current().S.nex === 2 && C.current().S.B0 === 1.5, 'Reset set-up restores the set-up values');
  // chart tissue limit
  app.click('#mrphys-contrast-shown-fat'); app.click('#mrphys-contrast-shown-muscle');
  check(C.current().S.shown.length <= 4 && C.current().S.shown.length >= 1, 'at most four tissues stay on the chart', C.current().S.shown.join());
  app.click('#mrphys-contrast-sweep-TE');
  check(C.current().S.sweep === 'TE', 'the chart can be swept against TE');
  app.input('#mrphys-contrast-tis-a', 'fat'); app.input('#mrphys-contrast-tis-b', 'csf');
  check(near(Number(val('mrphys-contrast-t-contrast-value')), Math.abs(C.current().signals.fat - C.current().signals.csf), 5e-3), 'the contrast tile follows tissues A and B');
  check(!!$('#mrphys-contrast-map-note') && /Best on the map/.test(val('mrphys-contrast-map-note')), 'the contrast map reports its best (TR, TE)', val('mrphys-contrast-map-note'));
  app.click('#mrphys-contrast-bright-pick-csf'); app.click('#mrphys-contrast-bright-check');
  check(/Not quite|Right/.test(val('mrphys-contrast-bright-result')), 'the brightest-tissue choice is checked', val('mrphys-contrast-bright-result').slice(0, 70));
}
{
  // the fluid-nulled set-up: prediction, null, real against magnitude
  app.visit('mrphys-contrast-flair');
  const tiN = mr.tiNull(C.tissueSet(1.5).csf.t1, 9000), tiN6 = mr.tiNull(C.tissueSet(1.5).csf.t1, 6000);
  check(C.current().S.TI === Math.round(tiN) && Math.abs(C.current().mag.csf) < 2e-3 && /CSF nulled/.test(val('mrphys-contrast-t-weight-value')), 'the fluid-nulled set-up opens at the null computed from the table (TI ' + C.current().S.TI + ' ms): fluid signal ' + C.current().mag.csf.toExponential(1));
  const nullRow = Number(val('mrphys-contrast-null-csf').replace(/[^0-9.]/g, ''));
  check(near(nullRow, tiN, 1.5), 'the null-point table lists the fluid null time (' + val('mrphys-contrast-null-csf') + ')');
  const promptBefore = val('mrphys-contrast-pred-prompt');
  app.input('#mrphys-contrast-pred-input', String(Math.round(tiN6 * 1.2))); app.click('#mrphys-contrast-pred-lock'); app.click('#mrphys-contrast-pred-show');
  check(/Some way off|Close|Well judged/.test(val('mrphys-contrast-pred-result')) && C.current().S.TR === 6000 && C.current().S.TI === Math.round(tiN6) && /changed to 6000/.test(promptBefore), 'the prediction is about TR changing to 6000 ms; it is scored and TR and TI move to the new null (' + Math.round(tiN6) + ' ms)', val('mrphys-contrast-pred-result').slice(0, 80));
  const cur = C.current();
  check(Math.abs(cur.mag.csf) < 2e-3 && /CSF nulled/.test(val('mrphys-contrast-t-weight-value')), 'at that TI the fluid signal is about zero and the weighting tile says it is nulled', 'S = ' + cur.mag.csf.toExponential(2));
  // the real image has negative values before the null and the magnitude image none
  app.input('#mrphys-contrast-ti', '1000');
  const c2 = C.current(); let mn = 0, mnm = 0; for (let i = 0; i < c2.imgReal.length; i++) { mn = Math.min(mn, c2.imgReal[i]); } for (let i = 0; i < c2.img.length; i++) mnm = Math.min(mnm, c2.img[i]);
  check(mn < -0.05 && mnm >= 0, 'before the null the real image has negative pixels (' + mn.toFixed(3) + ') and the magnitude image has none');
  app.click('#mrphys-contrast-irmode-real');
  check(C.current().S.irmode === 'real' && C.current().signals.csf < 0, 'the tiles and chart can follow the real image: fluid is negative before its null');
  check(/inverted/.test(val('mrphys-contrast-amb-text')) && /TI =/.test(val('mrphys-contrast-amb-list')), 'the pitfall panel names the inverted tissue and lists the crossings', val('mrphys-contrast-amb-list').slice(0, 80));
}

// ================================================================ part 1: the contrast map by keyboard (WCAG 2.1.1)
console.log('\n-- part 1: the contrast map by keyboard');
{
  const say = () => (app.document.getElementById('announcer') || { textContent: '' }).textContent;
  const key = (k, o) => app.fire('#mrphys-contrast-map-canvas', 'keydown', Object.assign({ key: k, code: k }, o || {}));
  app.visit('mrphys-contrast-t1w');
  const cv = $('#mrphys-contrast-map-canvas');
  check(cv.getAttribute('tabindex') === '0' && /arrow keys move the operating point/i.test(cv.getAttribute('aria-label') || '') && /Operating point TR 450 ms, TE 12 ms/.test(val('mrphys-contrast-map-canvas-state')) && !!$('#mrphys-contrast-tr') && !!$('#mrphys-contrast-te'), 'map: the picture can be focused (tabindex 0), its name says the arrow keys move the point, and the TR and TE boxes beside it set the same two values', cv.getAttribute('aria-label'));
  check(C.current().S.TR === 450 && C.current().S.TE === 12, 'map: the T1-weighted set-up opens at TR 450 ms, TE 12 ms');
  key('ArrowRight'); check(C.current().S.TR === 470 && C.current().S.TE === 12, 'map: ArrowRight raises TR by 5 % (rounded to 10 ms: 450 to 470)', 'TR ' + C.current().S.TR);
  key('ArrowLeft'); key('ArrowLeft'); check(C.current().S.TR === 430, 'map: ArrowLeft lowers TR (470 to 450 to 430)', 'TR ' + C.current().S.TR);
  app.input('#mrphys-contrast-tr', '450'); key('ArrowUp'); check(C.current().S.TE === 17 && C.current().S.TR === 450, 'map: ArrowUp raises TE by 5 ms and leaves TR alone', 'TE ' + C.current().S.TE);
  key('ArrowDown'); check(C.current().S.TE === 12, 'map: ArrowDown lowers TE by 5 ms');
  key('ArrowRight', { shiftKey: true }); check(C.current().S.TR === 450 + 5 * 20, 'map: Shift with ArrowRight takes five steps (450 to 550 ms)', 'TR ' + C.current().S.TR);
  app.input('#mrphys-contrast-tr', '20'); key('ArrowRight'); const stuck = C.current().S.TR; key('ArrowRight');
  check(stuck === 30 && C.current().S.TR === 40, 'map: at the shortest TR the arrow keys still move it (20, 30, 40 ms: a step is never less than 10 ms)', 'TR ' + stuck + ', ' + C.current().S.TR);
  app.input('#mrphys-contrast-tr', '450'); app.input('#mrphys-contrast-te', '12');
  key('ArrowRight'); for (let i = 0; i < 20 && !/TR 470 ms/.test(say()); i++) await app.sleep(100);          // what was said just before (the restored set-up, the verdict) is heard first
  check(/TR 470 ms, TE 12 ms\. Contrast [0-9.]+ between white matter and (CSF|cerebrospinal fluid)\./i.test(say()), 'map: a key press says the new point and the contrast through the live region', say());
  const n0 = say(); app.fire('#mrphys-contrast-map-canvas', 'keydown', { key: 'a', code: 'KeyA' }); app.fire('#mrphys-contrast-map-canvas', 'keydown', { key: 'ArrowUp', ctrlKey: true });
  check(C.current().S.TE === 12 && C.current().S.TR === 470, 'map: other keys, and an arrow with Ctrl, do nothing');
}

// ================================================================ part 1: missions
console.log('\n-- part 1: missions');
{
  BL.missions.reset();
  for (const id of ['contrast-t1w', 'contrast-t2w', 'contrast-flair', 'contrast-stir']) { app.visit('mrphys-' + id); app.input('#mrphys-contrast-te', '20'); }
  check(BL.MISSIONS.filter(m => /^mrphys-(contrast|fast)-/.test(m.id)).every(m => !BL.missions.state(m.id).done), 'a default page hands out no stars: opening and changing set-ups with no mission started completes nothing');
  BL.missions.start('mrphys-contrast-reverse', { go: false });
  app.visit('mrphys-contrast-t2w');
  check(!BL.missions.state('mrphys-contrast-reverse').done, 'with the mission active but nothing changed, the page does not complete it');
  app.input('#mrphys-contrast-tr', '4000'); app.input('#mrphys-contrast-te', '100');
  check(BL.missions.state('mrphys-contrast-reverse').steps.every(v => v === false), 'reverse: entering the starting TR 4000 ms and TE 100 ms again ticks no step', BL.missions.state('mrphys-contrast-reverse').steps.join());
  app.input('#mrphys-contrast-tr', '2000');
  check(BL.missions.state('mrphys-contrast-reverse').steps.join() === 'true,false,false' && !BL.missions.state('mrphys-contrast-reverse').done, 'reverse: TR 2000 ms ticks the first step only', BL.missions.state('mrphys-contrast-reverse').steps.join());
  app.input('#mrphys-contrast-te', '40');
  check(BL.missions.state('mrphys-contrast-reverse').steps.join() === 'true,true,false', 'reverse: TE 40 ms ticks the second step; the weighting tile does not read T1 weighted yet', BL.missions.state('mrphys-contrast-reverse').steps.join() + ' / ' + val('mrphys-contrast-t-weight-value'));
  app.click('#mrphys-contrast-quick-t1w');
  const s = BL.missions.state('mrphys-contrast-reverse');
  check(s.steps.join() === 'true,true,true' && val('mrphys-contrast-t-weight-value') === 'T1-weighted', 'reverse: the T1 quick-set ticks the third step (the tile reads T1 weighted)', s.steps.join());
  check(s.done && s.stars === 3, 'mission "Turn the fluid dark": the T1 quick-set, 450 x 128 x 1 = 58 s, earns three stars', 'stars ' + s.stars + ', ' + (s.result && s.result.note));
  BL.missions.stop();
  // the fluid null mission
  BL.missions.start('mrphys-contrast-nullfluid', { go: false });
  app.visit('mrphys-contrast-flair');
  check(!BL.missions.state('mrphys-contrast-nullfluid').done, 'mission "Null the fluid": opening at the null and touching only TE completes nothing');
  app.input('#mrphys-contrast-te', '90');
  check(!BL.missions.state('mrphys-contrast-nullfluid').done, 'a change that leaves TR alone does not complete it');
  const n6 = mr.tiNull(C.tissueSet(1.5).csf.t1, 6000);
  app.input('#mrphys-contrast-tr', '6000');
  check(!BL.missions.state('mrphys-contrast-nullfluid').done, 'after TR moves to 6000 ms the old TI no longer nulls the fluid, nothing completes');
  app.input('#mrphys-contrast-ti', String(Math.round(n6) + 35));
  const s1 = BL.missions.state('mrphys-contrast-nullfluid');
  check(s1.done && s1.stars >= 1, 'mission "Null the fluid": 35 ms off the new null earns stars (fluid at ' + (s1.result ? s1.result.value.toFixed(1) : '?') + ' % of white matter)', 'stars ' + s1.stars);
  app.input('#mrphys-contrast-ti', String(Math.round(n6)));
  const s2 = BL.missions.state('mrphys-contrast-nullfluid');
  check(s2.stars === 3, 'and the calculated null time earns three stars', 'stars ' + s2.stars);
  BL.missions.stop();
  // the twins puzzle
  app.visit('mrphys-contrast-stir');
  check(C.current().S.TI === Math.round(mr.tiNull(C.tissueSet(1.5).fat.t1, 3500)) && Math.abs(C.current().mag.fat) < 2e-3 && /fat nulled/.test(val('mrphys-contrast-t-weight-value')), 'the fat-nulled set-up opens at the null computed from the table (TI ' + C.current().S.TI + ' ms)');
  BL.missions.start('mrphys-contrast-twins', { go: false });
  app.visit('mrphys-contrast-stir');
  app.input('#mrphys-contrast-ti', String(C.current().S.TI)); app.click('#mrphys-contrast-irmode-real');
  check(BL.missions.state('mrphys-contrast-twins').steps.every(v => v === false), 'twins: entering the starting TI again, and switching to the real image, ticks no step (TI is still at the fat null)', BL.missions.state('mrphys-contrast-twins').steps.join());
  app.click('#mrphys-contrast-irmode-mag');
  app.input('#mrphys-contrast-ti', '100');
  check(!BL.missions.state('mrphys-contrast-twins').done && BL.missions.state('mrphys-contrast-twins').steps[0] === true, 'twins mission: TI = 100 ms is not a crossing, nothing completes, but moving TI off the null ticks the first step', BL.missions.state('mrphys-contrast-twins').steps.join());
  const x = C.irAmbiguity(C.tissueSet(1.5).fat, C.tissueSet(1.5).wm, 3500, 40)[0];
  app.click('#mrphys-contrast-amb-go');
  const s3 = BL.missions.state('mrphys-contrast-twins');
  check(s3.done && s3.stars === 3 && C.current().S.TI === Math.round(x), 'twins mission: the crossing button sets TI = ' + Math.round(x) + ' ms and earns three stars', 'stars ' + s3.stars);
  check(s3.steps.join() === 'true,true,false', 'twins: at the crossing the first two steps are ticked (the signs are opposite); the third waits for the real image', s3.steps.join());
  app.click('#mrphys-contrast-irmode-real');
  check(BL.missions.state('mrphys-contrast-twins').steps.join() === 'true,true,true', 'twins: switching to the real image at the crossing ticks the third step', BL.missions.state('mrphys-contrast-twins').steps.join());
  BL.missions.stop();
  // Start puts the part back: the field strength is the one thing the part keeps between visits
  BL.missions.stop(); BL.missions.reset();
  app.visit('mrphys-contrast-t2w'); app.click('#mrphys-contrast-b0-b3');
  check(C.current().S.B0 === 3, 'the contrast page keeps the field strength between visits (3 T chosen)');
  app.visit('mrphys-contrast-t1w'); check(C.current().S.B0 === 3, 'and a visit with no mission started still opens at 3 T');
  BL.missions.start('mrphys-contrast-reverse'); app.pump(3);
  check(C.current().S.B0 === 1.5 && BL.missions.state('mrphys-contrast-reverse').steps.every(v => v === false), 'starting a contrast mission puts the field back to 1.5 T, with no step ticked', 'B0 ' + C.current().S.B0);
  BL.missions.stop();
  noNewErrors(() => app.visit('mrphys'), 'leaving part 1 for the overview raises no errors');
  check(C.current() === null, 'part 1 clears its state on leave');
}

// ================================================================ part 6: pure functions
console.log('\n-- part 6: pure functions');
{
  const a = F.scanInfo({ TR: 4000, ny: 256, nex: 2, etl: 16 });
  check(a.ms === 128000 && a.shots === 16 && a.lines === 256, 'turbo spin echo: TR 4000 ms x 256 lines x 2 averages / 16 = 128 s');
  const b = F.scanInfo({ TR: 10, ny: 192, nex: 1, etl: 1, R: 2, pf: 0.75 });
  check(b.lines === 72 && b.ms === 720, 'gradient echo: TR 10 ms, 192 lines, factor 2 and partial Fourier 0.75 gives 72 lines and 0.72 s');
  const c = F.scanInfo({ TR: 5, ny: 128, nz: 64, nex: 1, etl: 1 });
  check(near(c.ms, 40960, 1e-9), '3D gradient echo: 5 ms x 128 x 64 = 40.96 s');
  check(F.scanTime({ TR: 3000, ny: 96, etl: 96 }) === 3000 && F.scanTime({ TR: 3000, ny: 96, etl: 48 }) === 6000, 'echo planar: one shot is one TR (3 s); two shots 6 s');
  check(F.scanTime({ TR: 4000, ny: 250, etl: 16 }) === 64000, 'lines that do not divide the train need whole excitations: 250 / 16 -> 16 shots, 64 s');
  const d = F.scanInfo({ TR: 4000, ny: 256, nex: 1, etl: 16, slices: 30, sliceMs: 175 });
  check(d.slicesPerTR === 22 && d.concatenations === 2 && d.ms === 128000, 'thirty slices of 175 ms do not fit in one 4000 ms TR (22 fit): the examination is repeated, 2 x 64 s = 128 s');
  check(F.scanInfo({ TR: 4000, ny: 256, nex: 1, etl: 16, slices: 20, sliceMs: 175 }).ms === 64000 && F.sliceMs('tse', { etl: 16, esp: 10 }) === 175, 'twenty slices fit: 64 s; a train of 16 echoes at 10 ms occupies 175 ms of the TR');
  check(near(F.snrFactor({ nex: 1, ny: 128 }), 1, 1e-12) && near(F.snrFactor({ nex: 4, ny: 128 }), 2, 1e-12) && near(F.snrFactor({ nex: 1, ny: 128, R: 4 }), 0.5, 1e-12) && near(F.snrFactor({ nex: 1, ny: 256, pf: 0.5 }), 0.5, 1e-12) && near(F.snrFactor({ nex: 1, ny: 128, R: 2 }, 1.25), Math.sqrt(0.5) / 1.25, 1e-12), 'signal-to-noise: sqrt(averages) up, sqrt(R) and sqrt(partial Fourier) down, 1 / g, and sqrt(128 / lines): 256 lines with partial Fourier 0.5 gives 0.5');
  check(near(F.snrFactor({ nex: 1, ny: 256 }) / F.snrFactor({ nex: 1, ny: 128 }), Math.SQRT1_2, 1e-12) && near(F.snrFactor({ nex: 1, ny: 64 }) / F.snrFactor({ nex: 1, ny: 128 }), Math.SQRT2, 1e-12), 'part 6: 128 to 256 lines gives 1/sqrt(2); 128 to 64 gives sqrt(2)');
  check(near(F.snrFactor({ nex: 1, ny: 128, nz: 64 }), 1, 1e-12) && near(F.snrFactor({ nex: 1, ny: 128, nz: 256 }), 0.5, 1e-12) && near(F.snrFactor({ nex: 2, ny: 256, nz: 160, R: 2 }), Math.sqrt(2 / 2) * Math.SQRT1_2 * Math.sqrt(64 / 160), 1e-12), '3D with the slab thickness fixed: 64 to 256 partitions gives 1/2 (thinner voxels); 2 averages, 256 lines, 160 partitions, R = 2 gives 0.447');
}
{
  // turbo spin echo: ordering and effective TE
  let allOk = true, lines = 0;
  for (const [ny, etl, nc] of [[128, 16, 1], [128, 16, 10], [128, 8, 8], [256, 32, 17], [64, 4, 2], [128, 1, 1], [128, 128, 64]]) {
    const o = F.tseOrder(ny, etl, nc), cnt = new Map(); for (const e of o.echoOf) cnt.set(e, (cnt.get(e) || 0) + 1);
    const evenly = [...cnt.values()].every(v => v === o.shots) && cnt.size === o.blocks;
    allOk = allOk && o.echoOf[ny >> 1] === Math.min(nc, o.blocks) && o.centreEcho === Math.min(nc, o.blocks) && evenly && near(F.effectiveTE(ny, etl, 7.5, nc), Math.min(nc, o.blocks) * 7.5, 1e-12); lines++;
  }
  check(allOk, 'the effective TE is the echo that fills the centre line, and every echo fills the same number of lines (' + lines + ' cases)');
  const o = F.tseOrder(128, 16, 1), e0 = o.echoOf[64], eNear = [o.echoOf[64 + 8], o.echoOf[64 - 8]].sort((a, b) => a - b);
  check(e0 === 1 && eNear.join() === '2,3', 'with the first echo in the centre, the neighbouring blocks get echoes 2 and 3', 'neighbours ' + eNear.join());
  const w = F.tseWeights(F.tseOrder(128, 16, 10), 10, 80);
  check(near(w[64], Math.exp(-100 / 80), 1e-12) && F.tseWeights(o, 10, Infinity).every(v => v === 1), 'the centre line carries exp(-TE_eff / T2); an infinite T2 weights every line 1');
}
{
  // blur: grows with echo train length and with shorter T2, and equals the unblurred width for a very long T2
  const R = [1, 2, 4, 8, 16, 32, 64].map(e => F.tsePsf(128, e, 10, 72, 1).ratio);
  check(R[0] === 1 && R.every((v, i) => i === 0 || v >= R[i - 1] - 1e-12) && R[6] > R[3] && R[3] > R[1], 'point-spread width grows with echo train length (ratios ' + R.map(v => v.toFixed(2)).join(', ') + ')');
  const T = [2000, 300, 100, 50, 25].map(t2 => F.tsePsf(128, 16, 10, t2, 1).ratio);
  check(T.every((v, i) => i === 0 || v > T[i - 1]) && T[4] > 2, 'and with shorter T2 (ratios ' + T.map(v => v.toFixed(2)).join(', ') + ' for T2 = 2000, 300, 100, 50, 25 ms)');
  const L = F.tsePsf(128, 32, 10, 1e12, 1), Z = F.tsePsf(128, 32, 10, Infinity, 1);
  check(near(L.ratio, 1, 1e-6) && near(L.fwhm, L.fwhm0, 1e-6) && Z.ratio === 1, 'for a very long T2 the width equals the unblurred width', L.fwhm.toFixed(6) + ' against ' + L.fwhm0.toFixed(6));
  const m = F.tsePsf(128, 16, 10, 100, 8), s = F.tsePsf(128, 16, 10, 100, 1);
  check(s.ratio > m.ratio, 'a centre echo in the middle of the train blurs less than the first echo in the centre (' + m.ratio.toFixed(2) + ' against ' + s.ratio.toFixed(2) + ')');
}
{
  // the weighted image: sharp when nothing decays, equal to the spin echo image when the train has one echo
  const set = C.tissueSet(1.5), ph64 = mr.phantom('head', 64), amp = {}; for (const k of Object.keys(set)) amp[k] = set[k].pd;
  const job = F.runJob(F.weightedImageJob(ph64, amp, () => new Float64Array(64).fill(1))), ref = mr.render(ph64, k => (amp[k] === undefined ? 0 : amp[k]));
  let worst = 0; for (let i = 0; i < ref.length; i++) worst = Math.max(worst, Math.abs(job.mag[i] - ref[i]));
  check(job.done && worst < 1e-6, 'with unit weights the sum of per-tissue k-spaces gives back the rendered image', 'max difference ' + worst.toExponential(2));
  const j1 = F.runJob(F.tseImageJob(ph64, set, { TR: 4000, etl: 1, esp: 40, nCentre: 1 })), id = F.idealSpinEchoImage(ph64, set, 4000, 40);
  let w2 = 0; for (let i = 0; i < id.length; i++) w2 = Math.max(w2, Math.abs(j1.mag[i] - id[i]));
  check(w2 < 1e-6, 'a train of one echo is the plain spin echo image at TE = echo spacing', 'max difference ' + w2.toExponential(2));
  const amps = {}; for (const k of Object.keys(set)) amps[k] = set[k].pd * (1 - Math.exp(-4000 / set[k].t1));
  check(near(amps.wm * F.tseWeights(F.tseOrder(128, 16, 10), 10, set.wm.t2)[64], mr.se(set.wm, 4000, 100, { simple: true }), 1e-12), 'the centre-line signal equals the spin echo signal at the effective TE');
  // the sum of the pixels is the centre of k-space, so the complex image sums to the ideal spin echo image at the effective TE
  const j10 = F.runJob(F.tseImageJob(ph64, set, { TR: 4000, etl: 16, esp: 10, nCentre: 10 })), id10 = F.idealSpinEchoImage(ph64, set, 4000, 100);
  let s1 = 0, s2 = 0; for (let i = 0; i < id10.length; i++) { s1 += j10.image.re[i]; s2 += id10[i]; }
  check(near(s1, s2, 1e-6 * s2), 'the pixels of the turbo image add up to those of the ideal spin echo image at the effective TE (the centre of k-space is the centre echo)', s1.toFixed(4) + ' against ' + s2.toFixed(4));
  const j16 = F.runJob(F.tseImageJob(ph64, set, { TR: 4000, etl: 16, esp: 10, nCentre: 1 })), idl = F.idealSpinEchoImage(ph64, set, 4000, 10);
  let dd = 0; for (let i = 0; i < idl.length; i++) dd = Math.max(dd, Math.abs(j16.mag[i] - idl[i]));
  check(dd > 0.02, 'a long train with the first echo in the centre blurs the picture: max change ' + dd.toFixed(3) + ' of a peak of ' + Math.max.apply(null, idl).toFixed(2));
}
{
  // echo planar: bandwidth and displacement
  check(near(F.epiBandwidthPE(96, 0.5), 1000 / 48, 1e-12) && near(F.epiBandwidthPE(128, 0.6, 2), 1000 * 2 / (128 * 0.6), 1e-12), 'phase-encode bandwidth per pixel = 1 / (lines x echo spacing): 96 lines at 0.5 ms is 20.83 Hz');
  check(near(F.epiShiftPixels(100, 96, 0.5), 4.8, 1e-12) && near(F.epiShiftPixels(100, 96, 0.5, 2), 2.4, 1e-12) && near(F.epiShiftPixels(100, 96, 0.5), 100 / F.epiBandwidthPE(96, 0.5), 1e-12), 'displacement in pixels = off-resonance x lines x echo spacing: 100 Hz, 96 lines, 0.5 ms is 4.8 pixels (2.4 with parallel imaging factor 2)');
  const nx = 32, ny = 64, img = new Float64Array(nx * ny); img[20 * nx + 10] = 2; img[21 * nx + 10] = 1;
  const sh = new Float32Array(nx * ny).fill(F.epiShiftPixels(100, 64, 0.6)), out = F.epiDistort(img, nx, ny, sh);
  let sum = 0, mom = 0; for (let j = 0; j < ny; j++) { sum += out[j * nx + 10]; mom += j * out[j * nx + 10]; }
  const c0 = (20 * 2 + 21 * 1) / 3, expected = F.epiShiftPixels(100, 64, 0.6);
  check(near(sum, 3, 1e-12) && near(mom / sum - c0, expected, 1e-6), 'the distorted object keeps its total signal and its centroid moves by ' + expected.toFixed(3) + ' pixels', 'moved ' + (mom / sum - c0).toFixed(6));
  const sh0 = new Float32Array(nx * ny).fill(3), o3 = F.epiDistort(img, nx, ny, sh0);
  check(o3[23 * nx + 10] === 2 && o3[24 * nx + 10] === 1 && o3[20 * nx + 10] === 0, 'a whole-pixel shift moves the pixels exactly');
  const sq = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let x = 0; x < nx; x++) sq[j * nx + x] = j <= 20 ? 2 : 0; img.fill(0); for (let j = 19; j < 24; j++) img[j * nx + 10] = 1;
  const pile = F.epiDistort(img, nx, ny, sq); let mx = 0, tot = 0; for (let j = 0; j < ny; j++) { mx = Math.max(mx, pile[j * nx + 10]); tot += pile[j * nx + 10]; }
  check(near(tot, 5, 1e-12) && mx > 1.9, 'where the shift changes along the phase direction the signal piles up (peak ' + mx.toFixed(2) + ' from 1) and the total is kept');
  const ph3 = mr.phantom('head', 128), m15 = F.offResonanceMap(ph3, 1.5, 2), m3 = F.offResonanceMap(ph3, 3, 2);
  let p15 = 0, p3 = 0; for (let i = 0; i < m15.length; i++) { p15 = Math.max(p15, m15[i]); p3 = Math.max(p3, m3[i]); }
  check(p15 <= 2 * mr.larmor(1.5) + 1e-3 && p15 > 0.97 * 2 * mr.larmor(1.5) && near(p3 / p15, 2, 1e-4), 'the field-error map peaks at ppm x Larmor frequency (' + p15.toFixed(1) + ' Hz for 2 ppm at 1.5 T) and doubles at 3 T');
  check(near(F.epiDwellUs(0.6, 128), 3.75, 1e-12) && near(F.timingToPixels(7.5, 0.6, 128), 2, 1e-12), 'read dwell time 0.8 x 0.6 ms / 128 = 3.75 us; a 7.5 us timing error is 2 pixels');
  const b = [0.4, 0.6, 0.8, 1.0].map(e => F.epiPsf(128, e, 50, 1).ratio), t = [200, 80, 40, 20].map(t2 => F.epiPsf(128, 0.6, t2, 1).ratio), r = [1, 2, 4].map(R => F.epiPsf(128, 0.8, 30, R).ratio);
  check(b.every((v, i) => i === 0 || v > b[i - 1]) && t.every((v, i) => i === 0 || v > t[i - 1]) && r[0] > r[1] && r[1] > r[2] && near(F.epiPsf(128, 0.6, 1e12, 1).ratio, 1, 1e-6), 'T2* blur grows with echo spacing and shorter T2*, falls with parallel imaging, and is the unblurred width when T2* is very long');
}
{
  // the half-field-of-view ghost
  const nx = 64, ny = 64, img = new Float64Array(nx * ny); img[20 * nx + 30] = 1;
  const k = mr.toKspace(img, nx, ny), run = o => F.runJob(F.ghostJob(k, nx, ny, o));
  const g0 = run({ epsPx: 0, phiDeg: 0 });
  let gm = 0; for (let i = 0; i < nx * ny; i++) gm = Math.max(gm, Math.hypot(g0.ghost.re[i], g0.ghost.im[i]));
  check(g0.ratio === 0 && gm < 1e-12, 'with no misalignment the ghost is zero (ratio ' + g0.ratio + ', max ' + gm.toExponential(1) + ')');
  const g1 = run({ epsPx: 0, phiDeg: 60 });
  let best = -1, at = -1; for (let i = 0; i < nx * ny; i++) { const m = Math.hypot(g1.ghost.re[i], g1.ghost.im[i]); if (m > best) { best = m; at = i; } }
  const gy = Math.floor(at / nx), gx = at % nx, mm = Math.hypot(g1.main.re[20 * nx + 30], g1.main.im[20 * nx + 30]);
  check(gy === (20 + ny / 2) % ny && gx === 30, 'the ghost sits half the field of view away from the object: row ' + gy + ' for an object at row 20 of 64, same column', 'at (' + gx + ', ' + gy + ')');
  check(near(g1.ratio, Math.tan(30 * Math.PI / 180), 1e-9) && near(best / mm, Math.tan(Math.PI / 6), 1e-9), 'with a constant phase error of 60 degrees the ghost to object ratio is tan(30 degrees) = 0.577', 'got ' + g1.ratio.toFixed(6));
  let lin = 0; for (let i = 0; i < nx * ny; i++) { lin = Math.max(lin, Math.abs(g1.total.re[i] - g1.main.re[i] - g1.ghost.re[i]), Math.abs(g1.total.im[i] - g1.main.im[i] - g1.ghost.im[i])); }
  check(lin < 1e-12, 'the image is the object plus the ghost (main + ghost = total to ' + lin.toExponential(1) + ')');
  const e = [0.05, 0.1, 0.2, 0.4].map(eps => run({ epsPx: eps, phiDeg: 0 }).ratio), p = [10, 30, 60, 90].map(phi => run({ epsPx: 0, phiDeg: phi }).ratio);
  check(e.every((v, i) => i === 0 || v > e[i - 1]) && e[0] > 0 && p.every((v, i) => i === 0 || v > p[i - 1]), 'the ghost grows with the timing error (' + e.map(v => (100 * v).toFixed(1)).join(', ') + ' % for 0.05 to 0.4 pixel) and the phase error (' + p.map(v => (100 * v).toFixed(1)).join(', ') + ' %)');
  const gn = run({ epsPx: 0, phiDeg: -60 });
  check(near(gn.ratio, g1.ratio, 1e-9), 'the ghost level does not depend on the sign of the error');
}

// ================================================================ part 6: the page
console.log('\n-- part 6: the page');
const ready = async () => { await done(() => { const c = F.current(); return c && c.done !== false; }); app.pump(2); };
{
  noNewErrors(() => app.visit('mrphys-fast-tse'), 'turbo spin echo set-up opens without errors');
  await ready();
  const c = F.current();
  check(c.done && c.image && c.image.length === 128 * 128 && c.te === 10 && !!$('#mrphys-fast-img-canvas') && !!$('#mrphys-fast-decay') && !!$('#mrphys-fast-psf'), 'the image is computed (in slices through ctx.work) and the charts and views exist');
  check(val('mrphys-fast-t-time-value') === '64 s' && /16 times faster/.test(val('mrphys-fast-t-time-sub')), 'default protocol: 4000 ms x 8 shots x 2 averages = 64 s', val('mrphys-fast-t-time-value'));
  app.input('#mrphys-fast-nc', '10'); await ready();
  check(F.current().te === 100 && val('mrphys-fast-t-te-value') === '100', 'choosing echo 10 of 16 at 10 ms spacing makes the effective TE 100 ms', val('mrphys-fast-t-te-value'));
  const set = C.tissueSet(1.5), again = F.runJob(F.tseImageJob(mr.phantom('head', 128), set, { TR: 4000, etl: 16, esp: 10, nCentre: 10 }));
  let same = 0; for (let i = 0; i < again.mag.length; i++) same = Math.max(same, Math.abs(again.mag[i] - F.current().image[i]));
  check(same < 1e-6, 'the image on the page is the pure function\'s image for the same settings (max difference ' + same.toExponential(1) + ')');
  app.input('#mrphys-fast-etl', '32'); await ready();
  check(F.current().S.etl === 32 && F.current().info.shots === 4 && val('mrphys-fast-t-time-value') === '32 s', 'a train of 32 gives 4 shots and 32 s', val('mrphys-fast-t-time-value'));
  app.input('#mrphys-fast-nex', '1'); await ready();
  check(val('mrphys-fast-t-time-value') === '16 s', 'one average halves it again to 16 s');
  const ratios = []; for (const etl of [4, 16, 64]) { app.input('#mrphys-fast-etl', String(etl)); app.input('#mrphys-fast-nc', '1'); ratios.push(F.current().psf.ratio); }
  await ready();
  check(ratios[0] < ratios[1] && ratios[1] < ratios[2] && near(Number(val('mrphys-fast-t-fwhm-value')), F.current().psf.fwhm, 0.06), 'the point-spread tile follows the train: ratios ' + ratios.map(v => v.toFixed(2)).join(', ') + ' for 4, 16, 64 echoes', val('mrphys-fast-t-fwhm-value'));
  app.input('#mrphys-fast-tissue', 'csf'); await ready();
  check(F.current().psf.ratio < 1.5 && /cerebrospinal/.test(val('mrphys-fast-t-fwhm-sub')), 'fluid, with its very long T2, blurs far less than grey matter on the same train', F.current().psf.ratio.toFixed(2));
  app.input('#mrphys-fast-pred-input', '30'); app.click('#mrphys-fast-pred-lock'); app.click('#mrphys-fast-pred-show');
  check(/Well judged|Close|Some way off/.test(val('mrphys-fast-pred-result')), 'the scan-time prediction is scored', val('mrphys-fast-pred-result').slice(0, 70));
  app.pump(8); app.click('#mrphys-lab-setup-reset'); app.pump(8); await ready();
  check(F.current().S.nCentre === 1 && F.current().S.etl === 16 && F.current().S.nex === 2, 'Reset set-up restores the turbo set-up');
}
{
  noNewErrors(() => app.visit('mrphys-fast-epi'), 'echo planar set-up opens without errors');
  await ready();
  const c = F.current();
  check(c.done && near(c.shift, F.epiShiftPixels(1.5 * mr.larmor(1.5), 128, 0.6), 1e-9) && near(Number(val('mrphys-fast-t-shift-value')), c.shift, 0.01) && near(Number(val('mrphys-fast-t-bw-value')), 1000 / (128 * 0.6), 0.1), 'displacement tile = 1.5 ppm x 63.9 MHz / (1000 / (128 x 0.6 ms)) = ' + c.shift.toFixed(2) + ' pixels', val('mrphys-fast-t-shift-value'));
  app.click('#mrphys-fast-r-2'); await ready();
  check(near(F.current().shift, c.shift / 2, 1e-9), 'parallel imaging factor 2 halves the displacement');
  app.click('#mrphys-fast-b0-b3'); await ready();
  check(near(F.current().shift, c.shift, 1e-9), 'at 3 T the factor-2 displacement returns to the 1.5 T value (twice the off-resonance)');
  app.click('#mrphys-fast-r-1'); app.click('#mrphys-fast-b0-b15');
  app.input('#mrphys-fast-ppm', '0'); await ready();
  check(F.current().shift === 0, 'no field error, no displacement');
  app.input('#mrphys-fast-err-us', '0'); app.input('#mrphys-fast-err-deg', '0'); await ready();
  check(F.current().ghostRatio === 0 && val('mrphys-fast-t-ghost-value') === '0', 'with no odd-even error the ghost level is 0 %', val('mrphys-fast-t-ghost-value'));
  app.input('#mrphys-fast-err-deg', '60'); await ready();
  check(near(F.current().ghostRatio, Math.tan(Math.PI / 6), 1e-6) && near(Number(val('mrphys-fast-t-ghost-value')), 57.7, 0.1), 'a 60 degree phase error gives a 57.7 % ghost through the page', val('mrphys-fast-t-ghost-value'));
  app.input('#mrphys-fast-cor-deg', '60'); await ready();
  check(F.current().ghostRatio < 1e-9, 'a matching correction removes it');
  const imgE = F.current().image; let gy = 0, mx = 0; // the object is at the centre: look for the ghost row away from the object
  app.pump(8); app.click('#mrphys-lab-setup-reset'); app.pump(8); await ready();
  app.input('#mrphys-fast-pred-input', '7'); app.click('#mrphys-fast-pred-lock'); app.click('#mrphys-fast-pred-show');
  check(/Well judged|Close|Some way off/.test(val('mrphys-fast-pred-result')), 'the displacement prediction is scored', val('mrphys-fast-pred-result').slice(0, 70));
  check(near(F.current().epsRes, F.timingToPixels(6, 0.6, 128), 1e-9) && F.current().phiRes === 15, 'the residual errors are cause minus correction (6 us = 1.6 pixels; 15 degrees)');
}
{
  noNewErrors(() => app.visit('mrphys-fast-time'), 'scan-time calculator opens without errors');
  const c = F.current();
  check(c.info.ms === 128000 && val('mrphys-fast-t-time-value') === '2 min 08 s' && c.te === 100 && c.train === 160, 'starting protocol: 128 s, effective TE 100 ms, train 160 ms', val('mrphys-fast-t-time-value'));
  const rows = app.$$('#mrphys-fast-cmp tbody tr');
  const sec = k => Number(val('mrphys-fast-cmp-' + k));
  const hand = { se: 500 * 256 * 1 * 1, tse: 4000 * 16 * 2 * 1, gre: 8 * 256 * 1 * 1, epi: 3000 * 1 * 1 * 1, gre3d: 6 * 256 * 160 };
  const slice = { se: F.scanInfo(Object.assign({}, F.KINDS.se, { sliceMs: F.sliceMs('se', F.KINDS.se) })).concatenations, gre: F.scanInfo(Object.assign({}, F.KINDS.gre, { sliceMs: F.sliceMs('gre', F.KINDS.gre) })).concatenations };
  check(rows.length === 5 && near(sec('tse'), 128, 0.01) && near(sec('gre3d'), 6 * 256 * 160 / 1000, 0.01) && near(sec('epi'), 3 * F.scanInfo(Object.assign({}, F.KINDS.epi, { sliceMs: F.sliceMs('epi', F.KINDS.epi) })).concatenations, 0.01) && near(sec('se'), 128 * slice.se, 0.01) && near(sec('gre'), 8 * 256 / 1000 * slice.gre, 0.01), 'the comparison table lists five sequences with hand-worked times (TSE 128 s, 3D GRE 245.76 s)', ['se', 'tse', 'gre', 'epi', 'gre3d'].map(k => k + ' ' + sec(k)).join(', '));
  app.click('#mrphys-fast-c-r-2');
  check(near(sec('tse'), 64, 0.01) && F.current().info.ms === 64000 && near(F.current().snr, Math.SQRT1_2, 1e-9), 'parallel imaging factor 2 halves the turbo time to 64 s and the signal-to-noise falls to 71 %');
  app.click('#mrphys-fast-c-pf-0_75');
  check(F.current().info.lines === 96 && near(F.current().info.ms, 48000, 1e-9), 'partial Fourier 0.75 on top: 96 lines, 48 s');
  app.input('#mrphys-fast-kind', 'gre3d');
  check(F.current().S.nz === 160 && near(F.current().info.ms, 6 * Math.ceil(256 * 0.75 / 2) * 160, 1e-6), 'switching to 3D gradient echo loads its protocol: 6 ms x 96 lines x 160 partitions = 92.16 s', mmss(F.current().info.ms));
  app.pump(8); app.click('#mrphys-lab-setup-reset'); app.pump(8);
  app.input('#mrphys-fast-pred-input', '128'); app.click('#mrphys-fast-pred-lock'); app.click('#mrphys-fast-pred-show');
  check(/Well judged/.test(val('mrphys-fast-pred-result')), 'a correct prediction of the scan time is Well judged', val('mrphys-fast-pred-result').slice(0, 60));
  check(!!$('#mrphys-fast-k-canvas') && /lines/.test(val('mrphys-fast-k-note')), 'the k-space picture shows which lines are acquired');
}
function mmss(ms) { return F.timeText(ms); }

// ================================================================ part 6: missions
console.log('\n-- part 6: missions');
{
  BL.missions.reset();
  for (const id of ['fast-tse', 'fast-epi', 'fast-time']) { app.visit('mrphys-' + id); await ready(); app.input('#mrphys-fast-' + (id === 'fast-tse' ? 'nex' : id === 'fast-epi' ? 'ppm' : 'c-nex'), id === 'fast-epi' ? '1' : '3'); await ready(); }
  check(BL.MISSIONS.filter(m => /^mrphys-fast-/.test(m.id)).every(m => !BL.missions.state(m.id).done), 'a default page hands out no stars: changing every part 6 set-up with no mission started completes nothing');
  BL.missions.start('mrphys-fast-centre', { go: false });
  app.visit('mrphys-fast-tse'); await ready();
  check(!BL.missions.state('mrphys-fast-centre').done, 'centre mission: active but untouched, nothing completes');
  app.input('#mrphys-fast-nc', '1'); app.input('#mrphys-fast-nex', '2'); app.input('#mrphys-fast-tr', '4000'); await ready();
  check(BL.missions.state('mrphys-fast-centre').steps.every(v => v === false) && BL.missions.state('mrphys-fast-centre').progress === 0, 'centre mission: entering the starting values again (centre echo 1, 2 averages, TR 4000 ms) ticks no step and shows no progress', JSON.stringify(BL.missions.state('mrphys-fast-centre').steps) + ' ' + BL.missions.state('mrphys-fast-centre').progress);
  app.input('#mrphys-fast-nc', '5'); await ready();
  const a0 = BL.missions.state('mrphys-fast-centre');
  check(!a0.done && a0.steps.join() === 'true,false,false' && Math.abs(a0.progress - (1 - 50 / 90)) < 0.01, 'centre mission: centre echo 5 (effective TE 50 ms) ticks the first step only, and progress is the share of the way from 10 ms to 100 ms', a0.steps.join() + ' ' + a0.progress.toFixed(3));
  app.input('#mrphys-fast-nc', '10'); await ready();
  const a = BL.missions.state('mrphys-fast-centre');
  check(a.done && a.stars === 1, 'centre mission: effective TE 100 ms with the 64 s default earns one star', 'stars ' + a.stars);
  app.input('#mrphys-fast-nex', '1'); await ready();
  const b = BL.missions.state('mrphys-fast-centre');
  check(b.stars === 3, 'and one average (32 s, grey matter blur ' + F.tsePsf(128, 16, 10, C.tissueSet(1.5).gm.t2, 10).ratio.toFixed(2) + ') earns three', 'stars ' + b.stars);
  check(a.steps.join() === 'true,true,false' && b.steps.join() === 'true,true,true', 'centre mission: effective TE 100 ms ticks the second step and the 32 s scan the third (a completion ticks none)', a.steps.join() + ' / ' + b.steps.join());
  BL.missions.stop();
  BL.missions.start('mrphys-fast-ghost', { go: false });
  app.visit('mrphys-fast-epi'); await ready();
  check(!BL.missions.state('mrphys-fast-ghost').done && F.current().ghostRatio > 0.1, 'ghost mission: the starting ghost is large (' + (100 * F.current().ghostRatio).toFixed(0) + ' %) and the mission is open');
  app.input('#mrphys-fast-cor-us', '6'); await ready();
  const g1 = BL.missions.state('mrphys-fast-ghost');
  app.input('#mrphys-fast-cor-deg', '15'); await ready();
  const g2 = BL.missions.state('mrphys-fast-ghost');
  check(g2.done && g2.stars === 3, 'ghost mission: matching the timing and the phase corrections to the cause earns three stars', 'after timing alone ' + (g1.done ? g1.stars + ' star(s)' : 'not done') + '; ghost ' + (100 * F.current().ghostRatio).toExponential(1) + ' %');
  BL.missions.stop();
  BL.missions.start('mrphys-fast-race', { go: false });
  app.visit('mrphys-fast-time');
  check(!BL.missions.state('mrphys-fast-race').done, 'race mission: untouched, nothing completes');
  app.input('#mrphys-fast-c-tr', '4000'); app.input('#mrphys-fast-c-nex', '2'); app.input('#mrphys-fast-c-etl', '16');
  check(BL.missions.state('mrphys-fast-race').steps.every(v => v === false) && BL.missions.state('mrphys-fast-race').progress === 0, 'race mission: entering the starting values again ticks no step (the effective TE and the echo train are in range from the start) and shows no progress', JSON.stringify(BL.missions.state('mrphys-fast-race').steps) + ' ' + BL.missions.state('mrphys-fast-race').progress);
  app.click('#mrphys-fast-c-pf-0_75');
  const rp = BL.missions.state('mrphys-fast-race');
  check(!rp.done && rp.steps.join() === 'true,false,false' && Math.abs(rp.progress - (128000 - F.current().info.ms) / 38000) < 0.01 && rp.progress > 0.5 && rp.progress < 1, 'race mission: partial Fourier 0.75 (96 s) is under two minutes only: the first step, and progress is the share of the way from 128 s to 90 s', rp.steps.join() + ' ' + rp.progress.toFixed(3) + ' ' + F.current().info.ms);
  app.click('#mrphys-fast-c-pf-1');
  app.input('#mrphys-fast-c-nex', '1');
  const r1 = BL.missions.state('mrphys-fast-race');
  check(r1.done && r1.stars === 2 && F.current().info.ms === 64000, 'race mission: one average gives 64 s with 71 % signal-to-noise, two stars', 'stars ' + r1.stars);
  check(r1.steps.join() === 'true,true,true', 'race mission: the three steps are taken at 64 s with the effective TE and the train in range', r1.steps.join());
  // the trap: a longer train in a shorter spacing, but the slices no longer fit in the TR
  app.input('#mrphys-fast-c-etl', '32'); app.input('#mrphys-fast-c-esp', '6'); app.input('#mrphys-fast-c-nc', '17');
  const trap = F.current();
  check(trap.info.concatenations === 2 && trap.info.ms === 64000 && trap.te === 102 && trap.train === 192, 'trap: train 32 at 6 ms spacing occupies 207 ms, so only 19 of the 20 slices fit in 4000 ms and the scan repeats: still 64 s', 'slices per TR ' + trap.info.slicesPerTR);
  app.input('#mrphys-fast-c-tr', '4200');
  const win = F.current();
  check(win.info.concatenations === 1 && near(win.info.ms, 33600, 1e-6) && BL.missions.state('mrphys-fast-race').stars === 3, 'lengthening TR to 4200 ms fits all the slices: 33.6 s with the contrast and train limits kept, three stars', 'stars ' + BL.missions.state('mrphys-fast-race').stars);
  BL.missions.stop();
  noNewErrors(() => app.visit('mrphys'), 'leaving part 6 for the overview raises no errors');
  check(F.current() === null, 'part 6 clears its state on leave');
  noNewErrors(() => { app.visit('mrphys-fast-epi'); app.visit('mrphys-contrast-t2w'); app.visit('mrphys-fast-tse'); app.pump(3); }, 'changing quickly between parts, with jobs running, raises no errors');
  await ready();
}

{
  const app2 = boot({ mods: ['mods/mrphys.js', 'mods/mrphys_bloch.js', 'mods/mrphys_contrast.js', 'mods/mrphys_fast.js', 'mods/mrphys_artefacts.js'], quiet: true });
  const B = app2.BL.mr, A = B.artefacts;
  if (A && A.snrRel) {
    const rel = (ny, nex) => A.snrRel({ px: 240 / 128, py: 240 / ny, nx: 128, ny: ny, nex: nex || 1, bw: 1 });
    check(near(rel(256) / rel(128), B.fast.snrFactor({ nex: 1, ny: 256 }) / B.fast.snrFactor({ nex: 1, ny: 128 }), 1e-12) && near(rel(256) / rel(128), B.contrast.relSNR(1, 1, 256) / B.contrast.relSNR(1, 1, 128), 1e-12) && near(rel(64) / rel(128), Math.SQRT2, 1e-12), 'the same change in lines agrees with BL.mr.artefacts.snrRel (0.707 for 128 to 256; 1.414 for 128 to 64)');
    check(near(rel(128, 4) / rel(128, 1), B.fast.snrFactor({ nex: 4, ny: 128 }), 1e-12), 'and four averages agree with it (2)');
  } else check(false, 'BL.mr.artefacts.snrRel is available for the cross-check');
}

// ---------------------------------------------------------------- the page's main action never answers for the trainee
{
  const W = app.window || globalThis, B = W.BL || BL, d = W.document || document, ms = B.missions;
  for (const part of B.MRPARTS || []) for (const q of part.presets) {
    ms.reset(); const own = ms.list('mrphys', true).filter(m => m.preset === q.id).map(m => m.id); if (own.length) { app.visit('mrphys'); ms.start(own[0], { go: false }); }
    app.visit('mrphys-' + q.id); app.pump(20); const b = ['.wb-toolbar', '.wb-stage', '.wb-rail'].map(c => d.querySelector('#mrphys-lab ' + c + ' .btn.primary')).find(Boolean), word = b ? b.textContent.trim() : '';
    if (b && !/^Load/.test(word)) { b.click(); app.pump(3); }
    const st = own.map(id => ms.state(id));
    check(!/check|mark|record|name it|diagnos|answer|peaks/i.test(word) && st.every(s => !s.done && !s.stars), q.id + ': the main action' + (word ? ' ("' + word + '")' : ' (none)') + ' is not an answer and scores nothing', st.map(s => (s.done ? 'done' : 'open')).join());
  }
  ms.reset();
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
