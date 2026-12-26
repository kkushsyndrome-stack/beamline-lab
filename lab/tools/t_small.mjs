// Tests for src/mods/small.js (Small fields). Pure functions, the fitted spread functions against the engine, and the pages.
//   node tools/t_small.mjs          (the Monte Carlo part takes a few minutes; node tools/t_small.mjs fast skips it)
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/small.js'] });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, S = BL.small;
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
function erfNum(x) { let s = 0; const n = 20000, dx = x / n; for (let i = 0; i < n; i++) { const t = (i + 0.5) * dx; s += Math.exp(-t * t); } return 2 / Math.sqrt(Math.PI) * s * dx; }

// occlusion
const big = S.occlusion({ fwhm: 0.2, scd: 40, field: 10, shape: 'square' });
ok(near(big.axis, 1, 1e-9), 'no occlusion for a 10 cm field and a 2 mm source: axis ' + big.axis);
const pt = S.occlusion({ fwhm: 0, scd: 40, field: 0.5 });
ok(pt.axis === 1 && pt.penumbra === 0, 'point source: no occlusion, no geometric penumbra');
const sm = S.occlusion({ fwhm: 0.2, scd: 40, field: 0.3, shape: 'square' });
ok(sm.axis < 0.9 && sm.overlap, 'a 3 mm field and a 2 mm source: axis ' + sm.axis.toFixed(3) + ', penumbrae overlap');
const a1 = S.occlusion({ fwhm: 0.2, scd: 40, field: 0.5, shape: 'square' }), a2 = S.occlusion({ fwhm: 0.2, scd: 40, field: 0.5, shape: 'slit' });
ok(near(a1.axis, a2.axis * a2.axis, 1e-12), 'square = slit squared on the axis');
let mono = true, prev = 0;
for (const w of [0.1, 0.2, 0.4, 0.8, 1.6, 3]) { const v = S.occlusion({ fwhm: 0.2, scd: 40, field: w }).axis; if (v < prev) mono = false; prev = v; }
ok(mono, 'axis output rises monotonically with field width');

// volume averaging against the analytic integral of a Gaussian
{
  const sg = 0.4, W = 0.6, c = 0.15, g = x => Math.exp(-x * x / (2 * sg * sg));
  const an = sg * Math.sqrt(Math.PI / 2) * (erfNum((c + W / 2) / (sg * Math.SQRT2)) - erfNum((c - W / 2) / (sg * Math.SQRT2))) / W;
  const num = S.volumeAverage(g, W, c);
  ok(near(num, an, 1e-8), 'volume average of a Gaussian by a rectangle: ' + num.toFixed(9) + ' against analytic ' + an.toFixed(9));
  ok(near(S.volumeAverage(g, 0, c), g(c), 1e-12), 'zero-width detector returns the point value');
  const tbl = []; for (let x = -3; x <= 3.0001; x += 0.05) tbl.push([x, g(x)]);
  ok(near(S.volumeAverage(tbl, W, c), an, 1e-3), 'table profile gives the same average within 1e-3 (linear interpolation, 0.5 mm steps): ' + S.volumeAverage(tbl, W, c).toFixed(5));
  const e = S.avgEdge(0.1, 0.65, 1, 0.1), nn = S.volumeAverage(x => S.edge(x, 1, 0.1), 0.65, 0.1, 2000);
  ok(near(e, nn, 1e-5), 'closed-form edge average ' + e.toFixed(6) + ' against numeric ' + nn.toFixed(6));
}
{ const p = x => S.edge(x, 1, 0.1); ok(S.volumeAverage(p, 0.6, 0) < 1 && S.volumeAverage(p, 0.6, 0) > S.volumeAverage(p, 1.5, 0), 'a bigger detector reads less on a 1 cm field'); }

// equations of TRS-483 as coded
ok(near(S.lcpeRange(0.67), 8.369 * 0.67 - 4.382, 1e-12), 'r_LCPE(TPR 0.67) = ' + S.lcpeRange(0.67).toFixed(3) + ' cm');
ok(near(S.smallLimit(0.67, 0.5), 2 * S.lcpeRange(0.67) + 0.5, 1e-12), 'small-field limit = 2 r_LCPE + d');
ok(near(S.eqSquare({ a: 1.1, b: 0.9 }).s, Math.sqrt(0.99), 1e-12) && S.eqSquare({ a: 1.1, b: 0.9 }).ok, 'S_clin = sqrt(A B)');
ok(!S.eqSquare({ a: 2, b: 0.8 }).ok, 'rectangle with A/B outside 0.7 to 1.4 is flagged');
ok(near(S.eqSquare({ r: 0.5 }).s, 0.5 * Math.sqrt(Math.PI), 1e-12), 'circle: S_clin = r sqrt(pi)');
ok(near(S.tpr10(0.66, 10), 0.66, 1e-12) && S.tpr10(0.66, 5) > 0.66, 'hypothetical 10 x 10 TPR: unchanged at S = 10, higher than the msr-field value for a smaller msr field (less scatter lowers TPR20,10 there)');

// fitted spread functions: wide-field limit and trend with strip width
const K = S.KERNELS;
for (const k of Object.keys(K)) {
  const F = n => ({ kern: K[k], w: n, wy: Infinity, sp: 0, shape: 'strip' });
  const r = [0.4, 1, 2, 4, 8, 20].map(w => S.equilibrium(F(w)));
  ok(r[0] < 1 && r[0] < r[3] && r[1] < r[3] + 0.02 && r[4] > 0.99 && r[5] > 0.99 && r[5] < 1.01, 'equilibrium ' + k + ': ' + r.map(v => v.toFixed(3)).join(' '));
}

// Monte Carlo on-axis dose per unit fluence against strip width
if (process.argv[2] !== 'fast') {
  const t0 = Date.now();
  const sw = S.sweep('mv6', { histories: 120000, batch: 4000 });
  const rows = sw.rows;
  console.log('MC 6 MV, ' + sw.histories + ' histories, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s; dose per unit fluence on the axis at 10 cm (pGy cm2), +- 1 s.e. of batch means, and dose relative to the 4 cm strip');
  for (const r of rows) console.log('  strip ' + r.w + ' cm: ' + r.d.toFixed(4) + ' +- ' + r.ed.toFixed(4) + '   q ' + r.q.toFixed(4) + ' +- ' + r.eq.toFixed(4));
  const get = w => rows.find(r => r.w === w), d04 = get(0.4), d1 = get(1), d4 = get(4), d3 = get(3);
  ok(d04.q < d1.q && d1.q < d3.q, 'MC: dose falls for strips narrower than the lateral electron range (0.4 cm ' + d04.q.toFixed(3) + ', 1 cm ' + d1.q.toFixed(3) + ', 3 cm ' + d3.q.toFixed(3) + ')');
  ok(d3.q > 0.97 && d3.q / d1.q > 1.05, 'MC: flat within 3% from 3 to 4 cm, and 3 cm over 1 cm = ' + (d3.q / d1.q).toFixed(3));
  const F = w => ({ kern: K.mv6, w: w, wy: Infinity, sp: 0, shape: 'strip' });
  let worst = 0;
  for (const r of rows) worst = Math.max(worst, Math.abs(S.dose(F(r.w), 0, 0) / S.dose(F(4), 0, 0) / r.q - 1));
  ok(worst < 0.03, 'fitted model against the MC, ratio to the 4 cm strip: worst deviation ' + (100 * worst).toFixed(2) + '%');
  const ab = rows.map(r => Math.abs(S.dose(F(r.w), 0, 0) / r.d - 1));
  ok(Math.max.apply(null, ab) < 0.04, 'fitted model against the MC, absolute: per width (%) ' + ab.map(v => (100 * v).toFixed(1)).join(' '));
}

// pages
const routes = ['small', 'small-lcpe', 'small-occlusion', 'small-averaging', 'small-fwhm', 'small-detectors', 'small-output', 'small-centring', 'small-msr', 'small-own'];
for (const r of routes) { try { app.visit(r); ok(app.errors.length === 0, 'page opens: ' + r); } catch (e) { ok(false, r + ' threw ' + e.message); } }
const np = (BL.PRESETS && BL.PRESETS.small) ? BL.PRESETS.small.length : 0;
ok(np === 9, 'nine presets registered: the eight and the own-readings one (' + np + ')');
app.visit('small-occlusion'); app.input('#small-field', '0.3');
ok(app.errors.length === 0, 'no errors after editing a field');
app.visit('small-output'); app.click('#small-fire-all');
const ex = S.state.ex; ok(ex && Object.keys(ex.log).length >= 9, 'exercise: every reading taken (' + (ex ? Object.keys(ex.log).length : 0) + ' entries)');
const wk = S.exWork(ex), tr = S.exTruth(ex);
console.log('  exercise truth ' + tr.toFixed(4) + '; direct: ' + Object.keys(wk).map(k => k + ' ' + wk[k].direct.toFixed(3)).join(', ') + '; full: ' + Object.keys(wk).map(k => k + ' ' + wk[k].full.toFixed(3)).join(', '));
const dir = Object.keys(wk).map(k => wk[k].direct), spread = Math.max.apply(null, dir) / Math.min.apply(null, dir);
ok(spread > 1.05, 'three detectors give three different direct answers (spread ' + spread.toFixed(3) + ')');
ok(Math.abs(wk.ic125.full / tr - 1) < 0.1, 'corrected chamber value within 10% of the truth: ' + (wk.ic125.full / tr).toFixed(3));
{
  const F = S.fieldOf(K.mv6, 0.5, 0.15, 40), det = S.detectors.find(d => d.id === 'diodeu');
  const r0 = S.reading(det, F, 0, 0), l = [0.05, 0.1, 0.2].map(o => 1 - S.reading(det, F, o, 0) / r0);
  ok(l[0] < l[1] && l[1] < l[2] && l[2] > 0.02, 'centring error loses signal in a 0.5 cm field (0.5, 1, 2 mm: ' + l.map(v => (100 * v).toFixed(1) + '%').join(', ') + ')');
}

// the two read-outs a tutorial asks for by name, on the page it opens
{
  app.visit('small-lcpe'); ok(/^Fitted function/.test(app.text('#small-tile-fit')) && /^Wide strip \(4 cm\)/.test(app.text('#small-tile-wide')), 'Fitted function and Wide strip (4 cm) are read-outs of the equilibrium page');
  S.state.w = 0.4; app.click('#small-tab-output'); app.click('#small-tab-lcpe'); const n = id => parseFloat(app.text(id + '-value')), q = n('#small-tile-fit') / n('#small-tile-wide'); ok(Math.abs(q - 0.695) < 0.04, 'their ratio for the 0.4 cm strip is the answer of the tutorial: ' + q.toFixed(3));
}

// one page says one thing: the words of a page, its curves, its boxes and its run state agree with its read-outs
{
  let specs = {}; const set1 = BL.Chart.prototype.set; BL.Chart.prototype.set = function (s) { if (s && s.label) specs[s.label] = s; return set1.apply(this, arguments); };
  const curve = (label, name) => (specs[label] ? specs[label].series : []).find(q => q.name === name), FLU = 'Fluence across the field with a point source and with the real source';
  const fresh = r => { BL.store.reset(); specs = {}; app.visit(r); app.pump(2); };
  // occlusion: the sentence under the picture, and the height of the curve
  fresh('small-occlusion'); const said = () => app.text('#small-p-seen');
  ok(/already misses 9\.7% of the source/.test(said()) && !/whole source/.test(said()) && /9\.7/.test(app.text('#small-tile-occ')), 'occlusion: the untouched set-up says that the centre misses 9.7% of the source, as its read-out does');
  const peak = () => Math.max.apply(null, curve(FLU, 'Fluence, this source').pts.map(p => p[1])), share = () => parseFloat(app.text('#small-tile-share .ui-tile-num')) / 100;
  for (const s of ['square', 'slit', 'circle']) { app.click('#small-shape-' + s); ok(near(peak(), share(), 6e-4), 'occlusion, ' + s + ': the curve is as high at the centre as the share of the source seen (' + peak().toFixed(3) + ', ' + share().toFixed(3) + ')'); }
  app.click('#small-shape-square'); app.input('#small-field', '3'); ok(/sees the whole source/.test(said()) && share() === 1, 'occlusion: a 3 cm field sees the whole source');
  app.input('#small-field', '0.3'); ok(/no flat part left/.test(said()), 'occlusion: a 0.3 cm field has no flat part');
  // one stored field, one range of its box: the box of every topic shows the field the page calculates with
  for (const v of [10, 0.1]) { fresh('small-occlusion'); app.input('#small-field', String(v)); const bad = [];
    for (const t of ['averaging', 'fwhm', 'detectors', 'output', 'centring', 'msr', 'own']) { app.click('#small-tab-' + t); if (parseFloat(app.$('#small-field').value) !== S.state.field) bad.push(t + ' ' + app.$('#small-field').value + ' for ' + S.state.field); }
    ok(!bad.length && S.state.field === v, 'a field of ' + v + ' cm is the same in the box and in the calculation of every topic' + (bad.length ? ' (not: ' + bad.join(', ') + ')' : '')); }
  // the sweep belongs to its beam
  fresh('small-lcpe'); app.click('#small-sweep'); for (let i = 0; i < 400 && !/histories,/.test(app.text('#small-sweep-out')); i++) app.pump(1); app.click('#small-sweep');
  const b6 = S.state.beam, other = Array.from(app.$('#small-mbeam').querySelectorAll('option')).map(o => o.value).find(v => { const s = id => (BL.beams.list().find(b => b.id === id) || {}).spectrum; return s(v) && s(v) !== s(b6); });
  ok(/histories, .*6 MV/.test(app.text('#small-sweep-out')), 'the sentence of the sweep names its beam: ' + app.text('#small-sweep-out').slice(0, 60));
  app.input('#small-mbeam', other); ok(!/histories\W/.test(app.text('#small-sweep-out').replace('same histories.', '')), 'a sweep of another beam says nothing under the chart (' + other + ')');
  app.input('#small-mbeam', b6); ok(/histories, .*6 MV/.test(app.text('#small-sweep-out')), 'and comes back with its own beam');
  // one run takes over from the other: the run button can be pressed all the time
  { const off = () => app.$('#bench-run').getAttribute('aria-disabled') === 'true', lamp = () => app.$('#small-runlamp').getAttribute('data-lamp'), sleep = () => new Promise(r => setTimeout(r, 5));
    fresh('small-lcpe'); app.click('#small-sweep'); app.pump(3); app.click('#bench-run'); let held = false, dark = false;
    for (let i = 0; i < 60; i++) { app.pump(1); if (i % 10 === 0) await sleep(); held = held || off(); dark = dark || lamp() !== 'on'; }
    ok(/Stop/.test(app.text('#bench-run')) && /Run the sweep/.test(app.text('#small-sweep')) && !held && !dark, 'Run during a sweep ends the sweep, its Stop stays available and the lamp stays on');
    app.click('#small-sweep'); held = dark = false; for (let i = 0; i < 30; i++) { if (i % 5 === 0) await sleep(); app.pump(1); held = held || off(); dark = dark || lamp() !== 'on'; }
    ok(/Run/.test(app.text('#bench-run')) && /Stop the sweep/.test(app.text('#small-sweep')) && !held && !dark, 'a sweep started during a bench run leaves Run available'); app.click('#small-sweep'); }
  // more than three detectors, the first one read only in large fields
  { S.ownClear(); const rows = []; for (const [n, fs] of [['Farmer', [10, 6, 4]], ['Diode A', [10, 4, 1, 0.6]], ['Diode B', [10, 4, 1, 0.6]], ['Film', [10, 4, 1, 0.6]]]) for (const f of fs) rows.push([n, f, 50 + 5 * f]);
    const give = rs => S.ownIngest({ name: 'four', rows: rs, map: { det: { values: rs.map(r => r[0]) }, field: { values: rs.map(r => r[1]) }, val: { values: rs.map(r => r[2]) } } }, false), OF = 'Output factors from your readings against the model';
    fresh('small-lcpe'); give(rows); app.click('#small-tab-own'); const s = specs[OF].series, looks = q => [q.color, q.markers, q.dash].join();
    ok(s.length === 5 && s[0].pts[0][0] === 0.6 && s[0].pts.length === 5, 'own readings: all four detectors are drawn and the model line reaches the smallest field');
    ok(new Set(s.map(looks)).size === 5 && !app.document.getElementById('small-own-more'), 'own readings: no two detectors look alike');
    const many = []; for (let i = 1; i <= 7; i++) many.push(['Diode ' + i, 10, 100], ['Diode ' + i, 1, 70]); give(many); app.click('#small-tab-lcpe'); app.click('#small-tab-own');
    ok(specs[OF].series.length === 7 && /first 6 of 7 detectors/.test(app.text('#small-own-more')), 'own readings: with seven detectors the page says that six are drawn');
    // Session-only data are usable across topics, then forgotten on leaving the page.
    app.visit('home'); app.visit('small-own'); ok(S.own.rows.length === 0 && S.own.keep === false && !BL.importer.recall('small-own'), 'own readings: session-only data do not return after leaving the page'); S.ownClear(); }
  // the exercise answers a second guess too
  { fresh('small-output'); app.click('#small-fire-all'); const go = v => { app.input('#small-predict-of-input', v); app.click('#small-predict-of-lock'); app.click('#small-check'); return app.text('#small-predict-of-result'); };
    const one = go('0.7'); app.click('#small-predict-of-lock'); const two = go('0.8'); ok(/You said 0\.700/.test(one) && /You said 0\.800/.test(two), 'output factor: a guess made after Change gets its answer');
    app.click('#small-predict-of-again'); ok(/You said 0\.600/.test(go('0.6')), 'output factor: and one made after Predict again'); }
  // reference field: no negative range
  fresh('small-msr'); ok(!app.document.getElementById('small-msr-out') && parseFloat(app.text('#small-tile-rq .ui-tile-num')) > 0, 'reference: the untouched set-up is inside the formula');
  app.input('#small-s', '12'); app.input('#small-tprs', '0.5'); ok(/outside the formula/.test(app.text('#small-msr-out')) && !/\d/.test(app.text('#small-tile-rq .ui-tile-num') + app.text('#small-tile-farmer .ui-tile-num')), 'reference: outside the formula it says so and prints no range');
  BL.Chart.prototype.set = set1; BL.store.reset();
}

// your own readings (upgrade)
{
  const smp = S.ownSample('x6'), names = Array.from(new Set(smp.rows.map(r => r[0])));
  const out = S.ownOutput({ rows: smp.rows, classOf: {}, chamber: names[0], int: 4, ref: 10, beam: 'x6' });
  ok(out.ok && out.detectors.length === 3, 'the sample has three detectors and gives output factors');
  const sc = out.detectors.find(d => /scint/i.test(d.name));
  ok(sc.rows.every(r => !isFinite(r.diff) || Math.abs(r.diff) < 1.5), 'a scintillator (no correction in this model) matches the model within 1.5% at every field');
  const ic = out.detectors[0].rows.find(r => r.s === 0.6); ok(Math.abs(ic.directVol / ic.model - 1) < Math.abs(ic.direct / ic.model - 1) / 3, 'volume averaging moves a 0.125 cm3 chamber at 0.6 cm from ' + ic.direct.toFixed(3) + ' to ' + ic.directVol.toFixed(3) + ' (model ' + ic.model.toFixed(3) + ')');
  // the daisy-chain by hand: diode 4 cm -> 200, 1 cm -> 150; chamber 10 cm -> 100, 4 cm -> 98
  const rows = [['Chamber', 10, 100], ['Chamber', 4, 98], ['Diode', 4, 200], ['Diode', 1, 150], ['Diode', 10, 190]];
  const o = S.ownOutput({ rows: rows, classOf: { Chamber: 'ic125', Diode: 'diodeu' }, chamber: 'Chamber', int: 4, ref: 10, beam: 'x6', src: 0.15, scd: 40 });
  const d1 = o.detectors.find(d => d.name === 'Diode').rows.find(r => r.s === 1), K = S.KERNELS.mv6, F = s => S.fieldOf(K, s, 0.15, 40), det = S.detectors.find(x => x.id === 'diodeu');
  ok(near(d1.chain, 150 / 200 * 98 / 100, 1e-12), 'daisy-chain = M_d(1)/M_d(4) x M_c(4)/M_c(10) = ' + d1.chain.toFixed(4));
  ok(near(d1.chainVol, d1.chain * S.kvol(det, F(1)) / S.kvol(det, F(4)), 1e-12) && near(d1.direct, 150 / 190, 1e-12), 'the volume-averaging correction is k_vol(1 cm) / k_vol(4 cm) and the direct ratio is M(1)/M(10)');
  // implausible input
  let w = S.ownOutput({ rows: [['A', 10, 100], ['A', 400, 50]], chamber: '', int: 4, ref: 10, beam: 'x6' }); ok(w.warnings.some(x => /outside 0.3 to 40/.test(x)) && w.warnings.some(x => /No reference chamber/.test(x)), 'a field of 400 cm and a missing chamber are both flagged');
  w = S.ownOutput({ rows: [['A', 10, 100], ['A', 1, -3]], chamber: '', int: 4, ref: 10, beam: 'x6' }); ok(w.warnings.some(x => /zero or negative/.test(x)), 'a negative reading is flagged');
  w = S.ownOutput({ rows: [['A', 4, 100], ['A', 1, 70]], chamber: '', int: 4, ref: 10, beam: 'x6' }); ok(!w.ok && /reference field/.test(w.error), 'no reading at the reference field and no chain: no number, and the reason');
  ok(S.guessDet('PTW 60017 diode') === 'diodeu' && S.guessDet('Exradin W2 scintillator') === 'scint' && S.guessDet('PinPoint 31014') === 'ic015' && S.guessDet('Farmer') === 'farmer', 'detector names are matched to classes');
  // the page
  ok(S.machGroups(BL.beams.list().filter(b => b.kind === 'photon' && b.spectrum)).map(g => g.group).join('|').indexOf('Elekta Versa HD') > 0, 'the beam picker is grouped by machine');
  app.visit('small-own'); ok(!!app.document.getElementById('small-ownempty') && /TrueBeam 6 MV/.test(app.text('#small-mbeam')) && /not affiliated/.test(app.text('#small-machnote')), 'the own-readings page opens empty, with the grouped picker and the notice');
  S.ownIngest({ name: 'sample', rows: smp.rows, map: { det: { values: smp.rows.map(r => r[0]) }, field: { values: smp.rows.map(r => r[1]) }, val: { values: smp.rows.map(r => r[2]) } } }, false);
  app.click('#small-tab-lcpe'); app.click('#small-tab-own');
  ok(/Unshielded diode/.test(app.text('#small-owntable')) && !!app.document.getElementById('small-ownchart'), 'the page shows the table and the chart for the loaded readings');
  ok(app.text('#small-tile-fwhm').length > 3, 'the headline tiles are on the page');
  { const r = S.state.ownR.detectors.filter(d => d.name !== S.own.chamber).flatMap(d => d.rows).filter(x => isFinite(x.best)).sort((p, q) => p.s - q.s)[0];
    ok(app.text('#small-own-of').includes(r.best.toFixed(3)) && app.text('#small-own-of').includes('model ' + r.model.toFixed(3)) && app.text('#small-own-diff').includes(Math.abs(r.diff).toFixed(1)), 'the strip leads with the trainee\'s own output factor: ' + app.text('#small-own-of')); }
  // the hint follows the topic, and a topic without a line of its own shows none; what it promises is what the page does
  { const hint = id => { app.visit('small-' + id); app.pump(2); const e = app.document.getElementById('small-try'); return e && !e.hidden ? app.text(e) : ''; };
    ok(/0\.4 cm, then to 4 cm/.test(hint('lcpe')) && hint('occlusion') === '' && /0\.6 cm/.test(hint('averaging')) && hint('fwhm') === '' && /Load my readings/.test(hint('own')), 'each hint belongs to its topic');
    app.visit('small-averaging'); const kv = v => { app.input('#small-field', v); return parseFloat(app.text('#small-tile-kvol .ui-tile-num')); }, a = kv('1'), b = kv('0.6'); ok(b > a, 'averaging: a field of 0.6 cm raises the volume averaging, as the hint says (' + a + ' to ' + b + ')'); kv('1');
    app.visit('small-lcpe'); const t0 = app.text('#small-rtable'), top = app.text('#small-tile-eq'); ok(!app.$('#small-dsize').closest('.wb-rail') && !!app.$('#small-dsize').closest('#small-p-range'), 'the outer size d stands over the table it changes, not in the dock');
    app.input('#small-dsize', '1.5'); ok(app.text('#small-rtable') !== t0 && app.text('#small-tile-eq') === top && S.state.dsize === 1.5, 'the outer size d changes the table and nothing in the strip'); app.input('#small-dsize', '9'); ok(/^Detector outer size d takes a value from 0 to 3 cm/.test(app.text('#small-dsize-msg')), 'a size out of range is said by its name'); app.input('#small-dsize', '0.6');
    app.visit('small-own'); }
  app.click('#small-ownclear'); ok(S.own.rows.length === 0 && !!app.document.getElementById('small-ownempty'), 'Clear my data empties the page');
}

// Retention uses synthetic readings; no imported measurement files are involved.
{
  const rows = [['Synthetic chamber', 10, 100], ['Synthetic chamber', 4, 98], ['Synthetic diode', 10, 100], ['Synthetic diode', 4, 98], ['Synthetic diode', 1, 70]];
  const give = keep => S.ownIngest({ name: 'synthetic retention', rows, map: { det: { values: rows.map(r => r[0]) }, field: { values: rows.map(r => r[1]) }, val: { values: rows.map(r => r[2]) } } }, keep);
  const kept = () => BL.importer.kept().some(r => r.key === 'small-own');
  app.visit('small-own'); give(false); app.click('#small-tab-lcpe'); app.click('#small-tab-own');
  ok(S.own.rows.length === rows.length && !!S.state.ownR && !kept(), 'session-only readings and their comparison remain available across topics');
  app.visit('home');
  ok(!S.own.rows.length && !S.state.ownR && !S.own.name && !BL.importer.recall('small-own'), 'leaving clears session-only rows, name, cached comparison and importer memory');
  app.visit('small-own'); give(true); app.click('#small-tab-lcpe'); app.click('#small-tab-own');
  ok(app.$('#small-ownkeep').checked && kept(), 'explicit retention is shown by the small-field control');
  S.own.keep = false; app.visit('home');
  ok(kept(), 'leaving does not revoke stored readings because a working-state flag defaulted to false');
  BL.importer.mem = {}; app.visit('small-own');
  ok(S.own.rows.length === rows.length && S.own.keep && app.$('#small-ownkeep').checked, 'kept readings and consent are recalled from storage without an importer memory copy');
  app.click('#small-ownkeep');
  ok(!kept() && S.own.rows.length === rows.length && !!BL.importer.recall('small-own'), 'turning keep off removes the stored copy and leaves readings usable for this visit');
  app.click('#small-tab-lcpe'); app.click('#small-tab-own');
  ok(!!S.state.ownR && !!app.$('#small-owntable'), 'revoked readings still produce a comparison during the visit');
  app.visit('home'); app.visit('small-own');
  ok(!S.own.rows.length && !BL.importer.recall('small-own') && !S.own.keep, 'revoked readings are forgotten after leaving');
  give(false); app.click('#small-tab-lcpe'); app.click('#small-tab-own'); app.click('#small-ownkeep');
  ok(kept(), 'turning keep on persists readings already loaded during this visit');
  app.click('#small-ownclear');
  ok(!S.own.rows.length && !S.state.ownR && !kept() && !BL.importer.recall('small-own'), 'explicit Clear removes kept readings and the cached comparison');
  app.visit('home');
}

// every plotted value is the one the page plotted before its curves moved onto the stage (count and digest of each array, recorded on
// version 3.0.2's code): a curve may move or change its colour, never its data. One was changed on purpose since: the fluence of
// Occlusion now has the height of its own opening at the centre (a square), where it had that of a slit
{
  const digest = s => { let a = 2166136261; for (const ch of JSON.stringify(s)) { a ^= ch.charCodeAt(0); a = Math.imul(a, 16777619) >>> 0; } return a.toString(16); };
  const sig = pts => pts.length + ':' + digest(pts.map(p => p.map(v => (typeof v === 'number' && isFinite(v) ? Number(v.toPrecision(8)) : 'gap'))));
  const WAS = {
    'small': {"Dose on the axis per unit fluence against strip width | Fitted spread function":"79:c89a7061","Dose divided by collision kerma on the axis against strip width | Fitted spread functions":"79:aff4b9cd"},
    'small-own': {"stage profile | profile":"241:c0c945d6"},
    'small-lcpe': {"Dose on the axis per unit fluence against strip width | Fitted spread function":"79:c89a7061","Dose divided by collision kerma on the axis against strip width | Fitted spread functions":"79:aff4b9cd","stage profile | profile":"241:9544c17e"},
    'small-occlusion': {"Fluence across the field with a point source and with the real source | Point source":"241:a861d016","Fluence across the field with a point source and with the real source | Fluence, this source":"241:58b80cd6","Fluence across the field with a point source and with the real source | Dose at 10 cm, ÷ its centre":"241:77eb0f26","Output against field setting for four source sizes | 1 mm source":"59:fcb6061","Output against field setting for four source sizes | 2 mm source":"59:a24499e0","Output against field setting for four source sizes | 3 mm source":"59:8a6f18cb","Output against field setting for four source sizes | 4 mm source":"59:4fc87df4","stage profile | profile":"241:a96f64b4"},
    'small-averaging': {"True profile and the profile the detector records | Dose in water":"301:b004db7c","True profile and the profile the detector records | As this detector records it":"301:71e13e35","Volume-averaging correction against field size for four detectors | Chamber 0.125 cm³":"75:535e7001","Volume-averaging correction against field size for four detectors | Micro-chamber":"75:6fd477a2","Volume-averaging correction against field size for four detectors | Synthetic diamond":"75:dd894eab","Volume-averaging correction against field size for four detectors | Unshielded diode":"75:e86539a0","stage profile | profile":"241:c0c945d6"},
    'small-fwhm': {"Measured full width at half maximum against the collimator setting | FWHM = setting":"2:5be08d55","Measured full width at half maximum against the collimator setting | Dose at 10 cm depth":"59:8ca71c6e","Measured full width at half maximum against the collimator setting | Fluence in air":"59:8bb045dc","stage profile | profile":"241:9bd90aac"},
    'small-detectors': {"Model output correction factor against field size | Unshielded diode":"37:f55aa305","Model output correction factor against field size | Shielded diode":"37:3605d144","Model output correction factor against field size | Synthetic diamond":"37:50703fa8","Model output correction factor against field size | Film":"37:549b06be","stage profile | profile":"241:c0c945d6"},
    'small-output': {"stage profile | profile":"241:c0c945d6"},
    'small-centring': {"Reading against centring error for three field sizes | 0.5 cm field":"21:9837f1d3","Reading against centring error for three field sizes | 1 cm field":"21:40a952de","Reading against centring error for three field sizes | 2 cm field":"21:18fe6b3f","Scans through the present detector position | Cross-plane scan (x)":"201:c0febb6d","Scans through the present detector position | In-plane scan (y)":"201:58a2bb83","stage profile | profile":"241:9ba6b561"},
    'small-msr': {"stage profile | profile":"241:c0c945d6"} };
  let got = {}; const set0 = BL.Chart.prototype.set;
  BL.Chart.prototype.set = function (s) { for (const q of (s && s.series) || []) if (q.pts && q.pts.length) got[(s.label || '?') + ' | ' + q.name] = sig(q.pts); return set0.apply(this, arguments); };
  for (const r of Object.keys(WAS)) {
    got = {}; for (const x of [r]) { BL.store.reset(); app.visit(x); app.pump(4); }
    got['stage profile | profile'] = sig(S.stageSnapshot().pts);
    const off = Object.keys(WAS[r]).filter(k => got[k] !== WAS[r][k]); ok(!off.length, r + ': the ' + Object.keys(WAS[r]).length + ' plotted curves keep every value' + (off.length ? ' (not: ' + off.join('; ') + ')' : ''));
  }
  BL.Chart.prototype.set = set0;
}
ok(app.errors.length === 0, 'no page errors overall');
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
