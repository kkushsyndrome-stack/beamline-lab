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
  for (const r of rows) { const tds = r.childNodes.filter(x => x.nodeName === 'TD'); tds.slice(1).forEach(td => { if (!(td.querySelectorAll('.mach-cite').length || td.querySelectorAll('.mach-gapnote').length)) bad++; }); }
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
ok(L.state.machine === 'halcyon' && app.text('#machines-stage-title').indexOf('Halcyon') >= 0, 'a click on a card selects that machine');
// hover and click on a part
L.pick('halcyon', 'bend'); ok(app.text('#machines-info').indexOf('no bending magnet') >= 0, 'Halcyon bending part shows the fact "no bending magnet"');
ok(app.$$('#machines-part-halcyon-bend.is-sel').length === 1, 'the clicked part is marked selected');

// compare: every machine as machine 1, with every class
for (const m of machines) for (const cls of ['6x', '6fff', '10x', '10fff', 'hi', '7fff', 'e6', 'e9', 'e12']) {
  L.show('compare', { cmp: [m.id, 'versahd', 'unity'], cls: cls });
  ok(app.$$('#machines-stage-row svg').length >= 2, m.id + '/' + cls + ': compare draws schematics');
}
for (const cls of ['6x', '6fff', '10x', '10fff', '7fff', 'e9']) {
  L.show('compare', { cmp: ['truebeam', 'versahd', 'halcyon'], cls: cls, fs: 10, pd: 10 });
  checkCites('compare ' + cls); tableCellsCited('machines-cmp-table', 'compare ' + cls);
  ok(app.$$('#machines-stage-row svg').length === 3, 'compare ' + cls + ': three aligned schematics');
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
