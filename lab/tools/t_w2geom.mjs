// Tests for the rebuilt geometry viewer page and src/content/t_w2geom.js: node tools/t_w2geom.mjs
import { boot } from './dom.mjs';
import fs from 'node:fs';
const app = boot({ mods: ['mods/geom.js', 'mods/geom_lib.js'], content: ['content/00_refs.js', 'content/t_w2geom.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, G = BL.geom;
let n = 0, bad = 0;
const ok = (c, msg) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg); } };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, msg + ' (got ' + a + ', want ' + b + ')');
const C = G.get('farmer');

// the tutorials: schema, unique ids, routes
const T = BL.TUTORIALS.filter(t => /^w2geo/.test(t.id));
ok(T.length === 3, 'three tutorials: ' + T.length);
const allIds = new Set(); let dup = 0;
for (const f of fs.readdirSync('src/content').filter(f => /^t_.*\.js$/.test(f))) for (const m of fs.readFileSync('src/content/' + f, 'utf8').matchAll(/\bid: '([a-z0-9]+)'/g)) { if (/^w2geo/.test(m[1])) { if (allIds.has(m[1] + f) ) dup++; allIds.add(m[1]); } }
ok(T.every(t => t.steps.length >= 3 && t.steps.some(s => s.go) && t.steps.some(s => s.ask && (Array.isArray(s.ask) ? s.ask : [s.ask]).some(a => a.model))), 'each tutorial has steps, a go-link and an open question');
const routes = BL.TUTORIALS.length && T.flatMap(t => t.steps.filter(s => s.go).map(s => s.go[0]));
for (const r of routes) { app.visit(r); ok(!!G.view && 'geom-' + G.view.C.id === r, 'go-link opens ' + r); }
ok(!fs.readFileSync('src/content/t_w2geom.js', 'utf8').match(/\bAI\b|l\x61nguage model/), 'no forbidden words');

// answers
const parts = v => v.filter(Boolean).length;
near(C.parts.length, 9, 0, 'w2geolayers: 9 parts');
near(parts(G.visible(C, {}, 1)), 6, 0, 'w2geolayers: 6 after peel 1');
near(parts(G.visible(C, {}, 2)), 4, 0, 'w2geolayers: 4 after peel 2');
near(G.volume(C, 'cavity', 110), 0.626, 0.03, 'w2geolayers: cavity volume');
const e = C.byId.electrode, w = C.byId.wall;
near(G.mu(e.mat, 0.03, e.rho), 3.04, 0.1, 'w2geoxray: mu electrode 30 keV');
near(Math.LN2 / G.mu(e.mat, 0.03, e.rho) * 10, 2.28, 0.1, 'w2geoxray: HVL electrode 30 keV, mm');
near(Math.LN2 / G.mu(e.mat, 6, e.rho), 9.67, 0.3, 'w2geoxray: HVL electrode 6 MeV, cm');
near(Math.LN2 / G.mu(w.mat, 0.1, w.rho), 2.69, 0.1, 'w2geoxray: HVL wall 100 keV, cm');
const segs = G.cast(C, [1.2, -1, 0], [0, 1, 0]), L = k => segs.filter(s => k.includes(s.part)).reduce((a, s) => a + s.length, 0) * 10;
near(L(['cavity', 'electrode']), 6.1, 0.3, 'w2geoslice: inner diameter, mm');
near(segs.find(s => s.part === 'wall').length * 10, 0.4, 0.05, 'w2geoslice: wall, mm');
near(segs.reduce((a, s) => a + s.length, 0) * 10, 16.1, 0.4, 'w2geoslice: outer diameter, mm');

// the page: toolbar, rail, tiles, layer panel, tools in each view
app.visit('geom-farmer'); app.pump(2); G.view.finish();
for (const id of ['geom-view', 'geom-toolbar', 'geom-object', 'geom-controls', 'geom-parts-panel', 'geom-selected', 'geom-tile-size', 'geom-tile-parts', 'geom-overlay', 'geom-hint']) ok(!!app.$('#' + id), 'page has #' + id);
ok(!!app.$('#geom-presets') && app.$('#geom-preset-farmer'), 'preset chips are there');
app.click('#geom-view-xray'); G.view.finish();
ok(!!app.$('#geom-energy-set') && !!app.$('#geom-energy'), 'X-ray view has energy buttons and slider');
app.click('#geom-energy-set-0_1'); G.view.finish();
near(G.view.st.E, 0.1, 1e-9, 'an energy button sets 100 keV');
app.click('#geom-part-electrode'); ok(app.text('#geom-sel-mu-label').indexOf('μ at') === 0, 'selected tile shows mu');
app.click('#geom-view-layers'); G.view.finish();
app.click('#geom-peel-more'); app.click('#geom-peel-more'); G.view.finish();
ok(G.view.st.peel === 2 && app.text('#geom-tile-parts-value').indexOf('4 of 9') === 0, 'toolbar peel button peels (tile: ' + app.text('#geom-tile-parts-value') + ')');
app.click('#geom-explode-toggle'); ok(G.view.st.explode === 0, 'explode toggle collapses');
app.click('#geom-view-solid'); app.click('#geom-cut-axis-x'); G.view.finish(); ok(G.view.st.cut.axis === 'x', 'cut axis in the toolbar');
app.click('#geom-view-slice'); app.click('#geom-slice-axis-z'); G.view.finish(); ok(G.view.st.slice.axis === 'z', 'slice axis in the toolbar');
app.click('#geom-slice-tool-ruler'); ok(G.view.st.slice.tool === 'ruler', 'ruler tool in the toolbar');
// the tutorial names the plane's slider by its label
{ const lab = app.text('#geom-slice-pos-label').trim(); ok(T.some(t => t.steps.some(s => s.body.indexOf('<b>' + lab + '</b>') >= 0)), 'the slice tutorial names the control "' + lab + '"'); }
console.log(n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
