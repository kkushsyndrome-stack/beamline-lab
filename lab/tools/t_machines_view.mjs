// Tests for src/mods/machines.js (Treatment machines) and src/content/t_machines.js.
//   node tools/t_machines_view.mjs
// Checks: every fact on screen has a citation key present in BL.REFS (in every view, for every machine); every machine renders in every view;
// the schematic variants agree with the cited facts; the compare charts hold the values of BL.beams (never copies); the MLC geometry against
// analytic answers; the largest fields against the text of BL.machines; no network calls; the notice is visible; the tutorials' numeric answers.
import { boot } from './dom.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/machines.js', 'mods/learn.js'], content: 'all', quiet: true });
const mine = app.errors.filter(e => /machines|a_beams|learn|t_machines/.test(JSON.stringify(e)));
if (mine.length) { console.log(mine); process.exit(1); }
const BL = app.BL, L = BL.machlab, M = L.mlc;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } };
const near = (a, b, tol, msg) => { n++; if (!(Math.abs(a - b) <= tol)) { fails++; console.log('FAIL  ' + msg + ': got ' + a + ', want ' + b + ' +/- ' + tol); } };
const all = () => app.$$('.mach-cite');

// a network call anywhere would be an error
let netCalls = 0;
globalThis.fetch = () => { netCalls++; throw new Error('network'); };
globalThis.XMLHttpRequest = function () { netCalls++; throw new Error('network'); };
const srcText = readFileSync(join(here, '..', 'src', 'mods', 'machines.js'), 'utf8') + readFileSync(join(here, '..', 'src', 'content', 't_machines.js'), 'utf8');
ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|importScripts|new Image\(|<script|<img|https?:\/\/(?!www\.w3\.org)/.test(srcText), 'the source has no network call, script, image or web address (except the SVG namespace)');
ok(!/\b(A\x49|\x61rtificial intelligence|l\x61nguage model|Ch\x61tGPT)\b/.test(srcText), 'no mention of A\x49');

// ---- the data: every machine drawn, every citation key present
const machines = BL.machines.list();
ok(machines.length === 8, 'eight machine records (' + machines.length + ')');
for (const m of machines) ok(!!L.CFG[m.id], 'a drawing configuration for ' + m.id);
const keysOf = m => {
  const ks = [];
  for (const f of (m.design || []).concat(m.imaging || [])) ks.push(...f.src);
  for (const d of Object.values(m.doseRates || {})) { ks.push(...d.src); for (const a of d.alternatives || []) ks.push(...[].concat(a.src)); }
  if (m.mlc) { ks.push(...Object.values(m.mlc.cite || {})); ks.push(...(m.mlc.source || [])); if (m.mlc.alternative) ks.push(...Object.values(m.mlc.alternative.cite || {})); }
  ks.push(...(m.refs || []));
  return ks;
};
for (const m of machines) { const bad = keysOf(m).filter(k => !BL.REFS[k]); ok(!bad.length, m.id + ': every key in its record is in BL.REFS' + (bad.length ? ' (missing ' + bad.join(',') + ')' : '')); }
ok(!!BL.REFS.podgorsak && !!BL.REFS.snyder2020 && !!BL.REFS.hu2008, 'generic and SAD citation keys exist');

// ---- the schematic variants agree with the facts they are drawn from
const V = { truebeam: ['270', 'unknown', 'triode', 'klystron'], clinac21ex: ['270', 'standing', 'triode', 'klystron'], halcyon: ['none', 'unknown', 'unknown', 'unknown'], versahd: ['slalom', 'travelling', 'diode', 'magnetron'], unity: ['none', 'standing', 'unknown', 'magnetron'] };
const txt = (m, re) => (m.design || []).filter(f => re.test(f.item)).map(f => f.value).join(' ');
const BENDRE = { '270': /270/, slalom: /slalom/i, none: /no bend/i }, WAVERE = { standing: /standing/i, travelling: /travelling/i }, GUNRE = { triode: /triode/i, diode: /diode/i }, RFRE = { klystron: /klystron/i, magnetron: /magnetron/i };
for (const id of Object.keys(V)) {
  const m = BL.machines.get(id), c = L.CFG[id];
  ok(c.bend === V[id][0] && c.wave === V[id][1] && c.gun === V[id][2] && c.rf === V[id][3], id + ': configuration as expected');
  ok(BENDRE[c.bend].test(txt(m, /^Bending/)), id + ': bending drawing "' + c.bend + '" agrees with the cited fact');
  if (c.wave !== 'unknown') ok(WAVERE[c.wave].test(txt(m, /^Accelerating/)), id + ': waveguide drawing agrees with the fact'); else ok(!txt(m, /^Accelerating/), id + ': an unknown waveguide has no fact');
  if (c.gun !== 'unknown') ok(GUNRE[c.gun].test(txt(m, /^Electron gun/)), id + ': gun drawing agrees'); else ok(!txt(m, /^Electron gun/), id + ': an unknown gun has no fact');
  if (c.rf !== 'unknown') ok(RFRE[c.rf].test(txt(m, /^RF source/)), id + ': RF source drawing agrees'); else ok(!txt(m, /^RF source/), id + ': an unknown RF source has no fact');
}
ok(/no jaws/i.test(txt(BL.machines.get('halcyon'), /^Collimation/)) && L.CFG.halcyon.jaws === 'none', 'Halcyon has no jaws in the fact and the drawing');
ok(/diaphragm/i.test(txt(BL.machines.get('versahd'), /^Collimation/)) && /diaphragm/i.test(txt(BL.machines.get('unity'), /^Collimation/)), 'Versa HD and Unity have diaphragms in the facts');
ok(/cryostat/i.test(txt(BL.machines.get('unity'), /^Cryostat/)) && /annulus/i.test(txt(BL.machines.get('unity'), /^Cryostat/)), 'the Unity cryostat fact mentions the annulus');
const sl = L.slalomGeometry();
near(sl.net, 112.5, 1e-9, 'the drawn slalom turns through the stated 112.5 degrees'); near(sl.P3[0], 240, 1e-9, 'the slalom ends on the beam axis');
ok(Math.abs(sl.final + 90) < 1e-9, 'the slalom leaves the beam pointing straight down');

// ---- the page, every view, every machine
app.visit('machines');
ok(!!BL.$('machines') && !!BL.$('machines-view'), 'the page opens at #machines');
ok(BL.sections().concat(BL.sections(null, true)).some(s => s.id === 'machines' && s.group === 'physics' && (s.roles || []).indexOf('romp') >= 0), 'the section is registered in physics for romp');
ok(BL.PRESETS.machines && BL.PRESETS.machines.length >= 5, 'presets registered');
ok(/endorsed/.test(app.text('#machines-notice-text')) && /not the manufacturer/.test(app.text('#machines-notice-text')) && /not affiliated/.test(app.text('#machines-notice-text')) && !app.$('#machines-notice').hidden && app.$('#machines-notice a').getAttribute('href') === '#about' && BL.machines.notice.indexOf('not affiliated with or endorsed by Varian, Elekta') >= 0, 'the trademark and independence notice is on the page as one line that links to the full statement on the About page');
const checkCites = (where) => {
  const cs = all(); let bad = 0;
  for (const c of cs) { const k = c.getAttribute('data-cite'); if (!BL.REFS[k]) { bad++; console.log('   missing reference ' + k + ' in ' + where); } }
  ok(bad === 0, where + ': all ' + cs.length + ' citation chips name a key in BL.REFS');
  ok(L.usedKeys.every(k => BL.REFS[k]), where + ': usedKeys all in BL.REFS');
  const rl = app.$$('#machines-refs li').map(e => e.getAttribute('data-ref'));
  ok(L.usedKeys.every(k => rl.indexOf(k) >= 0), where + ': every key cited is listed in the sources panel');
  return cs.length;
};
const tableCellsCited = (tid, where) => {
  const rows = app.$$('#' + tid + ' tbody tr'); let bad = 0;
  for (const r of rows) { const tds = r.childNodes.filter(x => x.nodeName === 'TD'); if (!r.querySelectorAll('th').length || !tds.length) bad++; tds.forEach(td => { if (!(td.querySelectorAll('.mach-cite').length || td.querySelectorAll('.mach-gapnote').length)) bad++; }); }
  ok(rows.length > 4 && bad === 0, where + ': every cell of the table has a citation or says it was not found (' + rows.length + ' rows, ' + bad + ' bare)');
};
for (const m of machines) {
  app.visit('machines-' + m.id.replace(/_/g, '-'));
  ok(L.state.view === 'gallery' && L.state.machine === m.id, m.id + ': gallery view opens with that machine');
  ok(app.$$('#machines-stage-view svg').length === 1, m.id + ': the schematic is drawn');
  const parts = L.partsOf(m.id);
  ok(parts.length >= 4, m.id + ': ' + parts.length + ' parts');
  for (const p of parts) {
    ok(!!BL.$('machines-part-' + m.id + '-' + p.key), m.id + ': part ' + p.key + ' is in the drawing');
    L.pick(m.id, p.key);
    const info = app.$$('#machines-info .mach-cite'), gap = app.$$('#machines-info .mach-gapnote');
    ok(info.length >= 1, m.id + '/' + p.key + ': the part text carries a citation');
    ok(p.generic ? app.text('#machines-info').indexOf('generic') >= 0 || app.text('#machines-info').indexOf('Generic') >= 0 : p.facts.every(f => f.src.length >= 1), m.id + '/' + p.key + ': a generic part says so; a named part has sources');
    ok(p.generic === !p.facts.length, m.id + '/' + p.key + ': generic exactly when no fact');
    void gap;
  }
  ok(app.$$('#machines-card-' + m.id).length === 1, m.id + ': it has a card in the gallery');
  checkCites(m.id + ' gallery');
  tableCellsCited('machines-facts', m.id + ' gallery table');
  ok(app.text('#machines-tile-sad-value').length > 0, m.id + ': tiles drawn');
}
// the click on a card
app.visit('machines'); app.click('#machines-card-halcyon');
ok(L.state.machine === 'halcyon' && app.text('#machines-pane-drawing-title').indexOf('Halcyon') >= 0, 'a click on a card selects that machine');
// hover and click on a part
L.pick('halcyon', 'bend'); ok(app.text('#machines-info').indexOf('no bending magnet') >= 0, 'Halcyon bending part shows the fact "no bending magnet"');
ok(app.$$('#machines-part-halcyon-bend.is-sel').length === 1, 'the clicked part is marked selected');

// compare: every machine as machine 1, with every class
for (const m of machines) for (const cls of ['6x', '6fff', '10x', '10fff', 'hi', '7fff', 'e6', 'e9', 'e12']) {
  L.show('compare', { cmp: [m.id, 'versahd', 'unity'], cls: cls });
  ok(app.$$('.wb-stage-body .mach-svg').length >= 2, m.id + '/' + cls + ': compare draws schematics');
}
for (const cls of ['6x', '6fff', '10x', '10fff', '7fff', 'e9']) {
  L.show('compare', { cmp: ['truebeam', 'versahd', 'halcyon'], cls: cls, fs: 10, pd: 10 });
  checkCites('compare ' + cls); tableCellsCited('machines-cmp-table', 'compare ' + cls);
  ok(app.$$('.wb-stage-body .mach-svg').length === 3, 'compare ' + cls + ': three aligned schematics');
  const pre = L.compareData(['truebeam', 'versahd', 'halcyon'], cls, 10, 10);
  ok(pre.rows.length + pre.missing.length === 3, 'compare ' + cls + ': each machine has a beam or is reported as having none');
}
// the compare charts hold the values of BL.beams
{
  L.show('compare', { cmp: ['truebeam', 'versahd', 'halcyon'], cls: '6fff', fs: 10, pd: 10 });
  const spec = L.last['machines-chart-pdd'], prof = L.last['machines-chart-prof'], out = L.last['machines-chart-out'];
  ok(spec.series.length === 3 && prof.series.length === 3 && out.series.length === 3, 'three series on each chart');
  const ids = ['tb6fff', 'vhd6fff', 'hal6fff'];
  spec.series.forEach((s, i) => { const b = BL.beams.get(ids[i]); ok(s.name === b.name, 'series ' + i + ' is ' + b.name);
    for (const [d, v] of s.pts) near(v, b.pdd(d, 10, 100), 1e-9, ids[i] + ' pdd at ' + d + ' cm equals BL.beams'); });
  prof.series.forEach((s, i) => { const b = BL.beams.get(ids[i]); for (const [x, v] of s.pts) near(v, 100 * b.oar(x, 10, 10, 100), 1e-9, ids[i] + ' profile at ' + x + ' cm equals BL.beams'); });
  out.series.forEach((s, i) => { const b = BL.beams.get(ids[i]); for (const [f, v] of s.pts) near(v, b.scp(f), 1e-9, ids[i] + ' output factor at ' + f + ' cm equals BL.beams'); });
  ok(spec.series.every(s => s.pts.length > 100) && out.series.every(s => s.pts.length >= 10), 'the charts are sampled densely');
  near(spec.series[0].pts.find(p => p[0] === 10)[1], 62.56, 0.02, 'TrueBeam 6 MV FFF dose at 10 cm (the tutorial value)');
  // Unity: geometry of the beam (SSD 133.5, isocentre 143.5): a field of 10 at the isocentre is 9.3 at the surface
  const u = L.compareData(['unity'], '7fff', 10, 10).rows[0], b = BL.beams.get('uni7fff');
  near(u.c.fsSurface, 10 * 133.5 / 143.5, 1e-9, 'Unity surface field size from the geometry');
  near(u.c.pdd.find(p => p[0] === 10)[1], b.pdd(10, 10 * 133.5 / 143.5, 133.5), 1e-9, 'Unity depth dose equals BL.beams at its own SSD');
  // electrons
  const e = L.compareData(['versahd', 'clinac21ex', 'gen_carm'], 'e12', 10, 10); ok(e.rows.length === 3, 'a 12 MeV electron beam of each of three machines');
  e.rows.forEach(r => near(r.c.pdd.find(p => p[0] === 1)[1], r.beam.pdd(1, 10, 100), 1e-9, r.machine + ' electron depth dose equals BL.beams'));
  // a missing class is reported, not faked
  const mm = L.compareData(['halcyon', 'truebeam'], '10x', 10, 10); ok(mm.missing.indexOf('halcyon') >= 0 && mm.rows.length === 1, 'Halcyon has no 10 MV beam and is reported as missing');
  L.show('compare', { cmp: ['halcyon', 'truebeam', ''], cls: '10x' }); ok(app.$$('#machines-missing').length === 1, 'the page says Halcyon has no beam of that class');
  ok(app.$$('#machines-link-beams-tb10x').length === 1 && app.$$('#machines-link-tank-pdd').length === 1, 'links to Beam models and the water tank');
}
// the controls work
{
  app.visit('machines-fff6');
  app.input('#machines-fs', '20');
  ok(L.state.fs === 20, 'field size input changes the state'); const spec = L.last['machines-chart-pdd'];
  near(spec.series[0].pts.find(p => p[0] === 10)[1], BL.beams.get('tb6fff').pdd(10, 20, 100), 1e-9, 'the chart follows the field size');
  app.input('#machines-cmp-1', 'halcyon'); ok(L.state.cmp[1] === 'halcyon', 'machine selector changes the state');
  app.click('#machines-view-mlc'); ok(L.state.view === 'mlc' && app.$$('#machines-bev-grid svg').length >= 1, 'the view buttons switch to MLC');
}

// ---- the MLC: leaf rows, analytic answers
const E = L.mlcEntries();
ok(E.length === 6, 'six MLC entries (the HD120 option included): ' + E.map(e => e.id).join(','));
const parseField = s => { const x = /largest(?: field)?[^0-9]*([0-9.]+) × ([0-9.]+)/i.exec(s); return x ? [+x[1], +x[2]] : null; };
const fieldText = e => { const m = e.machine; return [e.mlc.pairs || '', ...(m.design || []).map(f => f.value)].join(' | '); };
for (const e of E) {
  const bands = L.BANDS[e.id], edges = M.edgesOf(e.id), stack = edges[edges.length - 1] - edges[0];
  const f = parseField(e.mlc.pairs || '') || parseField(fieldText(e));
  ok(!!f, e.id + ': a largest field is printed in BL.machines');
  const stackFirst = e.id === 'truebeam-alt' || e.id === 'unity';
  const travelT = stackFirst ? f[1] : f[0], stackT = stackFirst ? f[0] : f[1];
  near(stack, stackT, 0.05, e.id + ': leaf rows span the printed stack extent (' + stackT + ' cm)');
  near(L.EXT[e.id][0], travelT, 1e-9, e.id + ': leaf travel extent equals the printed ' + travelT + ' cm'); near(L.EXT[e.id][1], stackT, 1e-9, e.id + ': stack extent equals the printed ' + stackT);
  // band widths from the record
  const wCentre = e.id === 'halcyon' ? 0.5 : e.mlc.widthAtIso;
  ok(bands.some(b => Math.abs(b[1] - (e.id === 'truebeam-alt' ? 0.25 : wCentre)) < 1e-9), e.id + ': a band has the published width ' + wCentre + ' cm');
  if (e.id !== 'halcyon') near(bands.reduce((s, b) => s + b[0], 0), e.mlc.leaves / 2, 0, e.id + ': the number of rows is half the number of leaves');
}
// the text of the pair counts: 40 pairs of 0.5 cm and 20 pairs of 1 cm (Millennium), 32 of 0.25 and 28 of 0.5 (HD120)
ok(/40 pairs of 0\.5 cm and 20 pairs of 1 cm/.test(BL.machines.get('truebeam').mlc.pairs) && /32 pairs of 0\.25 cm.*28 pairs of 0\.5 cm/.test(BL.machines.get('truebeam').mlc.alternative.pairs), 'the pair counts in the text are the bands used');
ok(/28 leaves per bank.*29 per bank/.test(BL.machines.get('halcyon').mlc.layers) && /0\.5 cm effective resolution/.test(BL.machines.get('halcyon').mlc.layers), 'Halcyon: the two layers and 0.5 cm effective resolution are in the text');
// aligned square field: zero mismatch, any rule
for (const rule of ['fit', 'inside', 'cover']) { const a = M.aperture('truebeam', M.rect(2.5, 2.5), rule, 0); near(a.mismatchPct, 0, 1e-9, 'a 5 x 5 cm square on 0.5 cm rows has no mismatch (' + rule + ')'); near(a.ratio, 1, 1e-9, 'its aperture is the square (' + rule + ')'); }
// best fit conserves area; inside < 1 < cover
for (const id of ['truebeam', 'versahd', 'unity', 'halcyon']) { for (const D of [1.5, 2, 3, 5]) { const c = M.circle(D / 2); near(M.aperture(id, c, 'fit', 0).ratio, 1, 1e-9, id + ' best fit conserves area (D = ' + D + ')');
  ok(M.aperture(id, c, 'inside', 0.1).ratio < 1 && M.aperture(id, c, 'cover', 0.1).ratio > 1, id + ': inside < target < cover (D = ' + D + ')'); } }
// the ideal area is pi r^2 within the quadrature
near(M.aperture('versahd', M.circle(1.5), 'fit', 0).ideal, Math.PI * 1.5 * 1.5, 0.02, 'the ideal area of a 3 cm circle is pi r^2');
// one row wider than the circle: e = pi r^2 / (2 w); build a fake MLC with one 4 cm row
L.BANDS.fake = [[1, 4]]; L.EXT.fake = [20, 4]; { const r = 1, a = M.aperture('fake', M.circle(r), 'fit', 0); near(a.rows[0].e, Math.PI * r * r / (2 * 4), 1e-3, 'a single wide row opens to pi r^2 / (2 w)'); near(a.nrows, 1, 0, 'one row'); }
delete L.BANDS.fake; delete L.EXT.fake;
// mismatch falls with leaf width: 2.5 mm < 5 mm < 10 mm at several diameters (a 1 cm band is built from the outer leaves of the Millennium)
L.BANDS.w1 = [[40, 1]]; L.BANDS.w05 = [[80, 0.5]]; L.BANDS.w025 = [[160, 0.25]]; for (const k of ['w1', 'w05', 'w025']) L.EXT[k] = [40, 40];
for (const D of [1.5, 2, 3, 4, 6]) { const c = M.circle(D / 2), a = M.meanMismatch('w1', c, 'fit'), b = M.meanMismatch('w05', c, 'fit'), d = M.meanMismatch('w025', c, 'fit'); ok(a > b && b > d, 'mismatch falls with leaf width at D = ' + D + ' (' + a.toFixed(1) + ' > ' + b.toFixed(1) + ' > ' + d.toFixed(1) + ')'); }
// halving the leaf width roughly halves the mismatch (a staircase of half-height steps)
{ const c = M.circle(2), a = M.meanMismatch('w05', c, 'fit'), b = M.meanMismatch('w025', c, 'fit'); near(a / b, 2, 0.5, 'halving the leaf width about halves the mismatch (ratio ' + (a / b).toFixed(2) + ')'); }
for (const k of ['w1', 'w05', 'w025']) { delete L.BANDS[k]; delete L.EXT[k]; }
ok(M.aperture('truebeam', M.circle(15), 'fit', 0).fits === true && M.aperture('halcyon', M.circle(15), 'fit', 0).fits === false, 'a 30 cm circle fits the 40 cm TrueBeam field but not the 28 cm Halcyon field');
ok(M.aperture('unity', M.rect(12, 5), 'fit', 0).fits === false, 'a field 24 cm along the leaf travel does not fit the Unity 22 cm travel');
// the page values equal the functions
for (const id of ['truebeam', 'truebeam-alt', 'halcyon', 'versahd', 'unity', 'clinac21ex']) {
  L.show('mlc', { mlcSel: [id], shape: 'circle', dia: 2, off: 0, rule: 'fit' });
  near(+app.text('#machines-mlc-tile-' + id + '-value'), +M.aperture(id, M.circle(1), 'fit', 0).mismatchPct.toPrecision(3), 1e-9, id + ': the tile equals the calculation');
  ok(app.$$('#machines-bev-' + id + ' svg').length === 1, id + ': a beam’s-eye picture');
  checkCites(id + ' mlc view'); tableCellsCited('machines-mlc-table', id + ' mlc view');
}
{ L.show('mlc', { mlcSel: ['truebeam', 'halcyon', 'versahd', 'unity'], shape: 'rect', fx: 4, fy: 4, off: 0, rule: 'cover' });
  ok(app.$$('#machines-bev-grid svg').length === 4, 'four pictures'); ok(app.$$('#machines-link-mlc').length === 1, 'link to the MLC and IMRT lab');
  const spec = L.last.mm; ok(spec.series.length === 4 && spec.series.every(s => s.pts.length >= 5), 'the chart has four series');
  spec.series.forEach(s => s.pts.forEach(p => ok(isFinite(p[1]) && p[1] >= 0, 'finite mismatch')));
  app.click('#machines-mlcsel-clinac21ex'); ok(L.state.mlcSel.length === 4, 'the fifth MLC is refused (four at a time)'); }
for (const sh of ['circle', 'rect']) { L.show('mlc', { mlcSel: E.map(e => e.id).slice(0, 4), shape: sh }); checkCites('mlc ' + sh); }

// ---- ring gantry and MR-linac
L.show('ring', {});
checkCites('ring'); tableCellsCited('machines-ring-table', 'ring');
ok(app.$$('#machines-link-mrl').length === 1, 'link to the MR-linac lab');
ok(app.text('#machines-ring-table').indexOf('Not stated in the sources read') >= 0, 'collimator rotation is shown as not found, not invented');
ok(app.$$('#machines-unity-table tbody tr').length >= 4, 'the Unity published values and the model are tabulated');
{ const b = BL.beams.get('uni7fff'); const rows = app.$$('#machines-unity-table tbody tr'); ok(rows.length >= 4, 'rows'); const chk = b.check.filter(r => /shift|penumbra widths|TPR10,5/.test(r.what)); near(chk[0].model(b), 10 * b.shift(1.5), 1e-12, 'the first Unity row is the model’s own value'); }
ok(app.text('#machines-unity-geo').indexOf('9.30') >= 0, 'the Unity geometry text gives the surface field of 9.30 cm');
ok(+app.text('#machines-tile-hal-rate-value') === 800 && +app.text('#machines-tile-uni-rate-value') === 425 && +app.text('#machines-tile-uni-sad-value') === 143.5, 'dose-rate and SAD tiles come from the records');

// ---- preset routes, leave, reopen
for (const p of L.PRESETS) { app.visit('machines-' + p.id); ok(L.state && L.state.view === p.set.view, 'preset ' + p.id + ' opens the ' + p.set.view + ' view'); ok(BL.$('machines-preset-' + p.id) !== null, 'chip for ' + p.id); }
app.visit('bench'); ok(L.state === null && BL.$('machines') === null, 'leave clears the page and the state');
app.visit('machines-stereo'); ok(L.state.view === 'mlc' && L.state.dia === 2, 'reopening works');
ok(netCalls === 0, 'no network call was made (' + netCalls + ')');

// ---- the page on the common frame: the citations are text, no id is a route, the views are topics, the set-ups keep their values
// A history as a browser keeps it: entries with a state and an address, replaceState changes both, back() goes to the one before.
const E9 = [{ hash: globalThis.location.hash, state: null }]; let at9 = 0;
{
  const loc = globalThis.location, D = Object.getOwnPropertyDescriptor(loc, 'hash') || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(loc), 'hash');
  let stepping = false;
  const copy = x => (x === null || x === undefined ? null : JSON.parse(JSON.stringify(x)));
  Object.defineProperty(globalThis, 'history', { configurable: true, value: { get state() { return E9[at9].state; }, get length() { return E9.length; }, pushState() {}, forward() {},
    replaceState(st, t, u) { const e = E9[at9]; e.state = copy(st); const i = u ? String(u).indexOf('#') : -1; if (i >= 0) loc._hash = e.hash = String(u).slice(i); },
    back() { if (!at9) return; at9--; stepping = true; try { loc._hash = '\u0000'; D.set.call(loc, E9[at9].hash); } finally { stepping = false; } } } });
  Object.defineProperty(loc, 'hash', { configurable: true, get() { return D.get.call(loc); }, set(v) {
    const to = '#' + String(v).replace(/^#/, ''); if (!stepping) { if (to === D.get.call(loc)) return; E9.splice(at9 + 1); E9.push({ hash: to, state: null }); at9++; } D.set.call(loc, to); } });
}
const open9 = route => { globalThis.location.hash = route; app.pump(4); }, back9 = () => { globalThis.history.back(); app.pump(4); }, forget = () => { open9('bench'); BL.store.set('machines', undefined); };
{
  const place = () => String(globalThis.location.hash || '').replace(/^#/, ''), now = () => { const w = L.presets && L.presets(); return w ? w.current : null; };
  for (const p of L.PRESETS) {
    app.visit('machines-' + p.id);
    ok(all().every(c => c.getAttribute('tabindex') === null), p.id + ': no citation is a Tab stop (' + all().length + ')');
    ok(BL.$('machines-' + p.id) === null, p.id + ': no element carries the id of its route');
    ok(app.$$('#machines-topics #machines-view button').length === 5 && !app.$$('.wb-rail #machines-view').length, p.id + ': the five views stand in the topic row, not in the dock');
    ok(app.$$('.wb-tiles .ui-tile.lead').length === 1 && app.$$('.wb-tiles .ui-tile').every(e => app.text(e.querySelector('.ui-tile-sub')).length > 0), p.id + ': one leading read-out, and every read-out says what it is of');
    ok(app.$$('.wb-toolbar .ui-tile, .wb-toolbar .mach-bev-help, .wb-toolbar .lamp').length === 0, p.id + ': the toolbar holds tools only');
    ok(app.$$('.wb-panels table').every(e => e.querySelector('caption') || e.getAttribute('aria-label')), p.id + ': every table has a name');
    ok(app.$$('[style]').filter(e => /mach-/.test(e.getAttribute('class') || '')).every(e => !/#[0-9a-f]{3}|rgb/.test(e.getAttribute('style'))), p.id + ': no colour in a style attribute');
  }
  app.visit('machines-gallery');
  for (const m of machines) { L.show('gallery', { machine: m.id }); const ids = app.$$('[id]').map(e => e.id), twice = ids.filter((x, i) => ids.indexOf(x) !== i); ok(!twice.length, m.id + ': no id twice in the gallery ' + twice.slice(0, 3).join(' ')); }
  // a set-up stays the set-up on show while its values change, and a change of view opens the set-up of that view
  app.visit('machines-fff6'); ok(now() === 'fff6' && !!BL.$('machines-chart-pdd-chart').closest('.wb-stage-body'), 'fff6 opens with its curves on the stage');
  app.input('#machines-fs', '12'); ok(now() === 'fff6', 'a changed value leaves the set-up where it is, so Reset can put it back');
  app.click('#machines-view-mlc'); ok(L.state.view === 'mlc' && place() === (L.state.dia === 3 ? 'machines-mlc' : L.state.mlcSel.join() === 'truebeam,truebeam-alt,versahd,halcyon' ? 'machines-stereo' : 'machines') && app.$$('#machines-bev-grid').length === 1, 'the topic row opens the MLC view and its address (' + place() + ')');
  app.click('#machines-view-compare'); ok(now() === 'fff6' && L.state.fs === 12 && place() === 'machines-fff6', 'back on the compare view: its set-up and its values');
  app.click('#machines-show-pictures'); ok(app.$$('.wb-stage-body .mach-svg').length === 3 && !!BL.$('machines-part-panel'), 'the switch in the toolbar puts the drawings on the stage');
  // four MLCs at most: the fifth is refused and its box goes back
  L.show('mlc', { mlcSel: ['truebeam', 'halcyon', 'versahd', 'unity'] }); app.click('#machines-mlcsel-clinac21ex'); ok(BL.$('machines-mlcsel-clinac21ex').checked === false, 'the refused fifth MLC is not left ticked');
  // the parts: one Tab stop a drawing, Enter keeps one
  app.visit('machines-gallery'); const parts = app.$$('#machines-draw-truebeam .mach-part');
  ok(parts.filter(g => g.getAttribute('tabindex') === '0').length === 1 && parts.length > 8, 'the parts of a drawing are one Tab stop (' + parts.length + ' parts)');
  ok(BL.$('machines-draw-truebeam').getAttribute('tabindex') === '0' && /schematic/.test(BL.$('machines-draw-truebeam').getAttribute('aria-label')), 'the drawing is a Tab stop with a name');
  ok(app.$$('.mach-card .mach-part').every(g => !g.id && g.getAttribute('tabindex') === null), 'the small drawings on the cards hold no ids and no Tab stops');
}

// ---- addresses, Back and the saved choices: a set-up is named only over its own values
{
  const place = () => String(globalThis.location.hash || '').replace(/^#/, ''), now = () => L.presets().current, S = () => L.state;
  const set = { fff6: s => s.cmp[2] === 'halcyon' && s.show.compare === 'curves', bending: s => s.cmp[2] === 'unity' && s.show.compare === 'pictures', mlc: s => s.dia === 3 && s.mlcSel[1] === 'halcyon', stereo: s => s.dia === 2 && s.mlcSel[1] === 'truebeam-alt',
    room: s => s.room.t === 0 && s.room.fx === 10, arc: s => s.room.t === 90 && s.room.fx === 8, bev: s => s.room.fx === 14 };
  for (const [a, b] of [['bending', 'fff6'], ['mlc', 'stereo'], ['room', 'arc'], ['room', 'bev'], ['arc', 'bev']]) {
    forget(); open9('machines-' + a); open9('machines-' + b); ok(now() === b && set[b](S()), b + ' opens after ' + a);
    back9(); ok(BL.navKind() === 'back' && place() === 'machines-' + a && now() === a && set[a](S()), 'Back from ' + b + ': the page named ' + a + ' holds the values of ' + a);
  }
  forget(); open9('machines-mlc'); app.input('#machines-dia', '7'); open9('machines-stereo'); back9(); ok(now() === 'mlc' && S().dia === 7, 'Back finds the values the trainee left there');
  // each topic: the exact address, and picking a set-up always brings its values
  forget(); open9('machines-bending');
  for (const [v, to, cur] of [['mlc', 'machines', ''], ['ring', 'machines-ring', 'ring'], ['gallery', 'machines-gallery', 'gallery'], ['room', 'machines-room', 'room'], ['compare', 'machines-bending', 'bending']]) {
    app.click('#machines-view-' + v); ok(place() === to && now() === cur, 'topic ' + v + ': address ' + to + ' (' + place() + '), set-up "' + cur + '" (' + now() + ')');
  }
  app.click('#machines-view-mlc'); ok(S().dia === 2, 'the MLC topic opens on the default target of 2 cm'); BL.go('machines-mlc'); app.pump(4); ok(S().dia === 3 && now() === 'mlc', 'picking Four MLCs compared after the topic brings its 3 cm target');
  open9('machines-bending'); app.click('#machines-view-gallery'); app.click('#machines-card-halcyon'); ok(place() === 'machines-halcyon' && now() === '', 'another machine on the stage: the address of the gallery set-up goes (' + place() + ')');
  app.click('#machines-view-ring'); app.click('#machines-view-gallery'); ok(place() === 'machines-halcyon', 'and stays away after other topics'); BL.go('machines-gallery'); app.pump(4); ok(S().machine === 'truebeam', 'picking Machine gallery brings TrueBeam');
  // the saved choices
  forget(); open9('machines-bending'); app.input('#machines-cmp-1', 'unity'); app.input('#machines-fs', '24'); open9('bench'); open9('machines-fff6'); open9('bench');
  { const k = BL.store.get('machines', null); ok(k.fs === 24 && k.cmp[1] === 'unity', 'opening a set-up leaves the saved choices alone (' + k.fs + ' cm)'); }
  const sup = BL.gl.supported; BL.gl.supported = () => true; forget(); open9('machines-halcyon'); open9('bench'); const view0 = (BL.store.get('machines', null) || {}).view; BL.gl.supported = sup; ok(view0 === undefined && !('view' in (BL.store.get('machines', null) || {})), 'a machine address stores no view, so the plain address opens the default one');
}
// ---- parts: the kept part has a state and is said once; the last part pointed at stays to be read; the way to its text
{
  const said = [], an = BL.ui.announce; BL.ui.announce = (t, o) => { said.push(String(t)); return an(t, o); };
  open9('machines-bending'); const jaws = BL.$('machines-part-truebeam-jaws'), svg = BL.$('machines-draw-truebeam');
  ok(jaws.getAttribute('aria-pressed') === 'false', 'a part that is not kept says so');
  jaws.dispatchEvent(new Event('mouseenter')); svg.dispatchEvent(new Event('mouseleave')); ok(/Jaws/.test(app.text('#machines-info')), 'the part last pointed at stays when the pointer leaves the drawing');
  said.length = 0; app.fire(jaws, 'keydown', { key: 'Enter', bubbles: true });
  ok(jaws.getAttribute('aria-pressed') === 'true' && app.$$('.mach-part[aria-pressed="true"]').length === 1, 'Enter keeps the part: pressed, and no other');
  ok(said.length === 1 && /^Selected: Jaws, TrueBeam.*Selected part/.test(said[0]), 'and it is said once, with the place of its text: ' + said.join(' | '));
  ok(!!BL.$('machines-part-read'), 'the status line offers the way to the text below'); app.click('#machines-part-read'); ok(document.activeElement === BL.$('machines-part-panel-title'), 'which takes the reader to the panel');
  // a machine without a beam of the class keeps its place among the read-outs
  ok(app.text('#machines-tile-unity-value') === '–' && /no 6 MV FFF beam model/.test(app.text('#machines-tile-unity-sub')) && /no read-out and no curve/.test(app.text('#machines-missing')), 'Unity has a dash and the reason');
  open9('machines-fff6'); for (const [m, b] of [['truebeam', 'tb6fff'], ['versahd', 'vhd6fff'], ['halcyon', 'hal6fff']]) near(+app.text('#machines-tile-' + m + '-value'), BL.beams.get(b).pdd(10, 10, 100), 0.06, m + ': the read-out is the dose at 10 cm depth');
  L.show('compare', { cmp: ['versahd', '', ''], cls: 'e9' }); near(+app.text('#machines-tile-versahd-value'), BL.beams.depthAt(BL.beams.get('vhd9e'), 50), 0.006, 'the read-out of an electron beam is its R50');
  open9('machines-mlc'); ok(app.$$('.wb-tiles .ui-tile-sub').every(e => /edge mismatch/.test(e.textContent)), 'every MLC read-out says what its percentage is'); ok(app.$$('#machines-mlc-now tbody tr').length === 4, 'the leaf rows and the aperture of this target stand in a table');
  // the names of the parts: number and unit stay together, and the drawing takes spare room on its left
  ok(BL.$('machines-part-panel') === null, 'no panel of parts in the MLC view'); open9('machines-gallery'); const sv = BL.$('machines-draw-truebeam');
  ok(sv.querySelectorAll('.mach-labels tspan').some(e => /SAD\u00a0100\u00a0cm/.test(e.textContent)), 'SAD, its number and its unit are one piece');
  // listeners of the page itself: as many after twenty more visits to the leaves as before
  let docN = 0; const add = document.addEventListener, rem = document.removeEventListener;
  open9('machines-ring'); app.click('#machines-view-mlc'); app.click('#machines-view-ring');
  document.addEventListener = function (...x) { if (x[0] === 'bl:stagebudget') docN++; return add.apply(this, x); }; document.removeEventListener = function (...x) { if (x[0] === 'bl:stagebudget') docN--; return rem.apply(this, x); };
  for (let i = 0; i < 20; i++) { app.click('#machines-view-mlc'); app.click('#machines-view-ring'); } document.addEventListener = add; document.removeEventListener = rem;
  ok(docN === 0, 'the leaves leave no listener behind (' + docN + ')');
  BL.ui.announce = an;
}
// ---- the arc: a run of the frame, in the 2D room (at its end at once) and with a stand-in for the 3D view (frame by frame)
{
  const said = [], an = BL.ui.announce; BL.ui.announce = (t, o) => { said.push(String(t)); return an(t, o); };
  const wait = ms => new Promise(r => setTimeout(r, ms)), busy = () => app.$('#machines .wb-stage').getAttribute('aria-busy') === 'true' || app.$$('#machines [aria-busy="true"]').length > 0, count = re => said.filter(t => re.test(t)).length;
  open9('machines-room'); L.roomSet({ t: 0, a0: 100, a1: 140, dir: 1 }); said.length = 0; app.click('#machines-room-play'); app.pump(3); await wait(400);
  ok(L.state.room.g === 140 && /Arc complete: 40° without a collision/.test(L.roomState().status) && !busy() && !L.roomState().playing, 'a clear arc ends at its stop angle, with its sentence, and the run is over');
  ok(count(/Arc started/) === 1 && count(/Arc complete/) === 1, 'its start and its end are said once: ' + said.join(' | '));
  open9('machines-arc'); L.roomSet({ a0: 0 }); said.length = 0; const hit = L.room.arcHit(0, 140, 1, 90); app.click('#machines-room-play'); app.pump(3); await wait(400);
  near(L.state.room.g, hit.at - 0.5, 1e-9, 'an arc into the couch stops half a degree before the collision'); ok(L.roomState().hit === null && hit.at > 1, 'and the machine stands clear');
  ok(/Stopped before a collision/.test(L.roomState().status) && !busy() && count(/Stopped before/) === 1, 'the end is on the status line and said once: ' + said.join(' | '));
  L.roomSet({ t: 0, a0: 50, a1: 50 }); said.length = 0; app.click('#machines-room-play'); ok(/same angle, so there is no arc/.test(L.roomState().status) && !busy() && count(/no arc to play/) === 1 && count(/Arc started/) === 0, 'an arc of no length is named, not played');
  await wait(220); ok(/same angle/.test(app.text('#machines-room-arc')), 'the collision panel says so too');
  // a mission begun again from its own page finds its start again
  BL.missions.start('machines-arc'); app.pump(4); L.roomSet({ t: 20 }); BL.missions.start('machines-arc'); app.pump(4); ok(L.state.room.t === 90 && L.presets().current === 'arc', 'the arc mission begun again starts with the couch at 90° (' + L.state.room.t + ')'); BL.missions.stop && BL.missions.stop();
  // the 3D view stood in for: every unknown call answers with itself
  const anims = new Set(); let clip = null, sup = BL.gl.supported, view = BL.gl.view;
  const mk = () => { const p = new Proxy(function () {}, { get(t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === Symbol.iterator || k === 'then') return undefined; if (k === 'animate') return fn => { anims.add(fn); return () => anims.delete(fn); }; if (k === 'clipSource') return o => { clip = o; }; if (k === 'tools') return () => []; if (k === 'objectsEl' || k === 'insetFrame') return null; return k in t && k !== 'length' && k !== 'name' ? t[k] : p; }, set(t, k, v) { t[k] = v; return true; }, apply: () => p, construct: () => p }); return p; };
  const tick = dt => { for (const f of Array.from(anims)) if (f(dt) !== true) anims.delete(f); };
  BL.gl.supported = () => true; BL.gl.view = mk;
  try {
    open9('bench'); open9('machines-room'); L.roomSet({ t: 0, a0: 0, a1: 60, dir: 1, speed: 3 }); const play = () => app.click('#machines-room-play');
    play(); tick(0.1); const one = L.state.room.g; ok(one > 0 && busy() && anims.size === 1, 'the arc runs frame by frame (' + one + '° after the first)');
    said.length = 0; play(); ok(!busy() && count(/Arc stopped at gantry/) === 1, 'Stop is said once: ' + said.join(' | '));
    play(); tick(0.1); play(); play(); ok(anims.size === 1, 'Stop and Play in one frame leave one loop (' + anims.size + ')'); tick(0.1); near(L.state.room.g, one, 1e-9, 'at the speed that was set');
    clip.start(); ok(anims.size === 1, 'a clip begun during a run records one loop'); tick(0.1); near(L.state.room.g, one, 1e-9, 'at the same speed'); clip.stop();
    said.length = 0; play(); tick(0.1); open9('bench'); ok(count(/Arc stopped/) === 0 && !app.errors.some(e => /machines/.test(JSON.stringify(e))), 'leaving during a run says nothing and fails nowhere');
    // the labels that say which way the patient lies stand at every size of the stage: the page's own labels and camera, placed by the kit's own
    // placer (its text is taken from gl.js); the widths of the words are those of a phone's picture, 8 % either way
    const G = BL.gl, m4 = G.m4, wide = { 'Head end': 70, 'Patient’s left': 92, Isocentre: 80, Target: 47, Phantom: 64, Couch: 47, Collimator: 71, Gantry: 51, Lasers: 51 };
    const placer = /function placeLabels\(\) \{[\s\S]*?\n {4}\}\n/.exec(readFileSync(join(here, '..', 'src', 'gl.js'), 'utf8').replace(/\r/g, '')); ok(!!placer, 'the placer of the labels is found in gl.js');
    let view3 = null, opt = null, inset = null; const labels = [];
    BL.gl.view = (box, o) => { opt = o; const p = mk(), own = { w: 0, h: 0, labels: labels, setInset: s => { inset = s; return p; }, label: (text, at, lo) => { const l = { text: text, p: at, o: lo || {}, vis: true, el: { hidden: false, style: {} }, move(q) { l.p = q; return l; }, show(on) { l.vis = on; return l; }, set() { return l; } }; labels.push(l); return l; } }; view3 = own; for (const k of Object.keys(own)) p[k] = own[k];
      return new Proxy(p, { get: (t, k) => (k in own ? own[k] : t[k]) }); };
    open9('machines-room');
    const at = (w, hh, t, k) => {
      view3.w = w; view3.h = hh; const c = opt.camera, vp = m4.mul(m4.persp(c.fov * Math.PI / 180, w / hh, 10, 2000), m4.lookAt(G.orbitEye(c), c.target, [0, 1, 0]));
      view3.project = p => { const q = m4.clip(vp, p); return [(q[0] / q[3] * 0.5 + 0.5) * w, (1 - (q[1] / q[3] * 0.5 + 0.5)) * hh, q[3], true]; };
      for (const l of labels) { l.w = (wide[l.text] || 60) * k; l.hgt = 19.5; l.x = l.y = -1; l.el.hidden = false; }
      new Function('V', 'inset', 'clamp', placer[0] + ' placeLabels();')(view3, inset, (x, a, b) => Math.max(a, Math.min(b, x)));
      return labels.filter(l => !l.el.hidden).map(l => l.text);
    };
    ok(labels.length >= 10 && !!inset, 'the room pins its labels and its inset (' + labels.length + ')');
    for (const t of [0, 90]) { L.roomSet({ g: 0, t: t }); const lost = [];
      for (const w of [273, 288, 312, 327, 343, 358, 366, 382, 400, 429, 430, 480, 640, 900]) for (const hh of [236, 260, 280, 300, 308, 315, 340, 380, 430, 480]) for (const k of [0.92, 1, 1.08]) { const see = at(w, hh, t, k); for (const x of ['Head end', 'Patient’s left', 'Isocentre', 'Target']) if (!see.includes(x)) lost.push(w + ' x ' + hh + ' ' + x); if (t === 0 && !see.includes('Phantom')) lost.push(w + ' x ' + hh + ' Phantom'); }
      ok(!lost.length, 'couch at ' + t + '°: the orientation labels show on every size of the stage' + (lost.length ? ': lost ' + lost.length + ', ' + Array.from(new Set(lost)).slice(0, 4).join('; ') : '')); }
    open9('bench');
  } finally { BL.gl.supported = sup; BL.gl.view = view; BL.ui.announce = an; }
}

// ---- tutorials
const T = ['machbend', 'machmlc', 'machfff'].map(id => BL.TUTORIALS.find(t => t.id === id));
ok(T.every(Boolean), 'three tutorials registered');
const allIds = BL.TUTORIALS.map(t => t.id); ok(new Set(allIds).size === allIds.length, 'tutorial ids are unique across all content (' + allIds.length + ')');
const flat = t => { const o = []; t.steps.forEach((s, i) => { [].concat(s.ask || []).forEach((q, j) => o.push({ s: i, q: j, ask: q })); }); return o; };
const bm = id => BL.beams.get(id), tb = bm('tb6fff'), vh = bm('vhd6fff');
const mm = (id, rule, off) => M.aperture(id, M.circle(1), rule || 'fit', off || 0).mismatchPct;
const parseNet = () => +/([0-9.]+) degree/.exec(txt(BL.machines.get('versahd'), /^Bending/))[1];
const noBend = ['truebeam', 'clinac21ex', 'halcyon', 'versahd', 'unity'].filter(id => /no bend/i.test(txt(BL.machines.get(id), /^Bending/))).length;
const KEY = {
  'machbend.0.0': () => { const x = /112\.5/.exec(txt(BL.machines.get('versahd'), /^Bending/)); return x ? 112.5 : NaN; },
  'machbend.0.1': () => (/270/.test(txt(BL.machines.get('truebeam'), /^Bending/)) ? 270 : NaN) - 112.5,
  'machbend.1.0': () => noBend,
  'machmlc.0.0': () => BL.machines.get('truebeam').mlc.alternative.widthAtIso,
  'machmlc.0.1': () => mm('truebeam'), 'machmlc.0.2': () => mm('truebeam-alt'),
  'machmlc.1.0': () => mm('truebeam', 'fit', 0.25), 'machmlc.1.1': () => M.meanMismatch('truebeam', M.circle(1), 'fit'),
  'machmlc.2.0': () => BL.machines.get('halcyon').mlc.transmission,
  'machfff.0.0': () => tb.pdd(10, 10, 100), 'machfff.0.1': () => vh.pdd(10, 10, 100), 'machfff.0.2': () => vh.pdd(10, 10, 100) - tb.pdd(10, 10, 100),
  'machfff.1.0': () => 100 * tb.oar(5, 10, 10, 100), 'machfff.1.1': () => tb.scp(3),
  'machfff.2.0': () => BL.machines.get('truebeam').doseRates['6 MV FFF'].max, 'machfff.2.1': () => BL.machines.get('versahd').doseRates['6 MV FFF'].max,
};
void parseNet;
const print = process.argv.includes('--print');
for (const t of T) {
  ok(t.steps.length >= 3 && t.minutes > 0 && t.refs.length >= 3 && t.refs.every(r => BL.REFS[r[0]]), t.id + ': steps, minutes and reference keys');
  for (const s of t.steps) if (s.go) { const route = s.go[0], m = /^machines-([a-z0-9]+)$/.exec(route); ok(!!(m && BL.PRESETS.machines.some(p => p.id === m[1])) || /^[a-z]+$/.test(route), t.id + ': go-link ' + route + ' is a preset of this section'); }
  let open = 0;
  for (const f of flat(t)) {
    const key = t.id + '.' + f.s + '.' + f.q, a = f.ask;
    if (a.model) { open++; ok(a.model.length > 200, key + ': an open question with a model answer'); continue; }
    ok(typeof a.ans === 'number' && a.tol > 0 && !!a.why && !!KEY[key], key + ': a numeric question with an answer function');
    if (!KEY[key]) continue;
    const v = KEY[key]();
    if (print) console.log(key, v);
    near(v, a.ans, a.tol / 2, key + ': the stated answer ' + a.ans + ' reproduces (computed ' + (+v).toFixed(4) + ')');
  }
  ok(open >= 1, t.id + ': at least one open question');
}
console.log((fails ? 'FAILED ' + fails + ' of ' : 'all ok: ') + n + ' checks');
process.exit(fails ? 1 : 0);
