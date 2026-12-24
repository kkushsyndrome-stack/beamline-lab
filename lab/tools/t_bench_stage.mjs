// The curve under a flat picture on the Monte Carlo bench (src/bench.js, BL.benchStage) and the words of the picture.
//   node tools/t_bench_stage.mjs [--node]        (--node: the layout functions only, no browser)
// Without a browser: the heights of picture and curve for the shapes of the scenes, and the numbers of a crowded axis.
// In a browser, on the built page: the 14 flat scenes show picture and curve at 1440 x 900 and the others only their picture; the plot of a
// depth curve ends where the scene ends (1 px) at three sizes and two text sizes; no two words of a picture overlap on any scene; on a phone the
// eight flattest show both above the bar; one cursor for both, gone with the pointer; the focus stays; nothing is left after 20 visits and 40 changes.
// Expected output: a line a check group, then "ok: all N checks" or "FAILED: k of N checks". About 5 minutes with the browser.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lab } from './files.mjs';

const FLAT = ['edepth', 'kerma', 'interface', 'bone-slab', 'spoiler', 'oblique', 'bolus-photon', 'e-oblique', 'e-bolus', 'block', 'compensator', 'pp-chamber', 'p-shifter', 'laminated'];
const FLATTEST = ['bolus-photon', 'laminated', 'pp-chamber', 'e-oblique', 'e-bolus', 'oblique', 'kerma', 'interface'];
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('FAIL  ' + m + (x !== undefined ? '   ' + x : '')); } };
const end = () => { console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks'); process.exit(bad ? 1 : 0); };

// the browser part runs beside this one, in a process of its own: the stand-in page of dom.mjs takes the names of the browser's events
if (!process.argv.includes('--browser')) {
// ================================================================ the layout, without a browser
const { boot, makeEvent } = await import('./dom.mjs');
// the observers of data-sheet, so that a check can say that the sheet has closed
const watching = new Set();
const app = boot({ mods: ['mods/scenes2.js'], quiet: true }), BL = app.BL, L = BL.benchStage;
ok(!!(L && L.fit && L.ticks && L.curveOf), 'BL.benchStage holds the layout of the stage');
if (!L) end();
const shape = id => { const g = BL.sceneById(id).grid || [160, 100, 0.25]; return g[1] / g[0]; }, pad = { l: 42, r: 16, t: 24, b: 45 };
const flatest = FLAT.slice().sort((a, b) => shape(a) - shape(b)).slice(0, 8);
ok(flatest.slice().sort().join() === FLATTEST.slice().sort().join(), 'the eight flattest scenes', flatest.join());
const at = (id, o) => L.fit(Object.assign({ cw: 990, pad, ratio: shape(id), room: 530, ts: 1 }, o));
ok(at('pdd', { cw: 329, room: 700, phone: 44, first: true }).curve === 0 && at('compensator', { room: 491 }).curve === 190, 'on a phone only a flat scene has its curve under it; a compensator gives up width for it', JSON.stringify(at('compensator', { room: 491 })));
for (const id of FLAT) {
  const r = at(id);
  ok(r.curve >= 190 && r.curve <= 380 && r.pic >= 120 && r.pic + r.curve <= 530, id + ': picture and curve share the stage of a desk', JSON.stringify(r));
  ok(BL.benchStage.curveOf(BL.sceneById(id).instruments) !== null, id + ' has a curve for the stage');
}
for (const s of BL.SCENES) if (FLAT.indexOf(s.id) < 0) ok(at(s.id).curve === 0, s.id + ' keeps the stage it had', JSON.stringify(at(s.id)));
for (const id of flatest) { const r = at(id, { cw: 329, room: 425, phone: 62, first: true }); ok(r.curve >= 302 && r.spare === 0, id + ': on a phone the curve has the height of a first picture', JSON.stringify(r)); }
{ const p = (room, first, head) => at('bolus-photon', { cw: 329, room, phone: head || 44, first: !!first }); ok(p(404, true).curve === 284 && p(403, true).curve === 0 && p(310).curve === 190 && p(309).curve === 0 && p(327, false, 62).curve === 0 && p(328, false, 62).curve === 208, 'a phone of less than 812 px takes the least of a desk, with a second row of the key where there is one', JSON.stringify([p(404, true), p(310), p(328, false, 62)])); }
ok(at('edepth', { full: true, room: 900 }).curve === 520 && at('edepth', { room: 900 }).curve === 380, 'the curve ends at 380 px, at 520 px in the full window');
ok(at('edepth', { room: 900, ts: 1.5 }).curve === 570, 'the largest curve grows with the text', at('edepth', { room: 900, ts: 1.5 }).curve);
ok(at('edepth', { room: 0 }).curve === 0 && at('edepth', { room: Infinity }).curve === 0 && at('edepth', { room: 240 }).curve === 0, 'no room, no curve');
ok(L.natural(990, pad, 0.01) === 120, 'a picture is at least 120 px high');
for (const [w, room] of [[990, 530], [700, 400], [329, 440]]) for (const id of FLAT) { const a = at(id, { cw: w, room }), b = at(id, { cw: w, room }); ok(JSON.stringify(a) === JSON.stringify(b) && (a.curve === 0 || a.pic + a.curve <= room), id + ': one answer for one room (' + w + ' x ' + room + ')'); }
ok(L.curveOf(['regions', 'profile', 'depth']) === 'depth' && L.curveOf(['regions', 'profile']) === 'profile' && L.curveOf(['regions', 'spectrum']) === 'spectrum' && L.curveOf(['ledger', 'regions']) === null, 'the main curve is the depth curve, else the first chart');
// the numbers of an axis
const t = (a, b, per, need) => L.ticks(a, b, per, () => need);
ok(t(0, 0.4, 72, 15).length === 1 && t(0, 0.4, 72, 15)[0] === 0.4, 'a band of 29 px has room for one number, the largest', JSON.stringify(t(0, 0.4, 72, 15)));
ok(JSON.stringify(t(0, 25, 20, 15)) === '[0,5,10,15,20,25]', 'an axis with room keeps its numbers');
for (const [a, b, per] of [[0, 5, 4.4], [0, 2, 12], [0, 12.5, 8], [3.3, 9.1, 11], [0, 40, 7]]) { const v = t(a, b, per, 15); ok(v.length >= 1 && v.every((x, i) => i === 0 || (x - v[i - 1]) * per >= 15 - 1e-9), 'numbers stand 15 px apart from ' + a + ' to ' + b, JSON.stringify(v)); }
{ const M = globalThis.MutationObserver; globalThis.MutationObserver = window.MutationObserver = class extends M { constructor(f) { super(f); this.told = f; } observe(el, o) { if (o && o.attributeFilter && o.attributeFilter.join() === 'data-sheet') watching.add(this.told); return super.observe && super.observe(el, o); } disconnect() { watching.delete(this.told); return super.disconnect && super.disconnect(); } }; }
// the page: the curve comes and goes with the room, and the strip opens with the scene's own number
app.visit('bench-edepth'); app.pump(3);
ok(app.errors.length === 0, 'the bench opens', JSON.stringify(app.errors).slice(0, 200));
{ const b = BL.bench, box = () => app.$('#bench-ins-depth').querySelector('.chart'), state = () => [app.$('#bench-curve').hidden, box().hidden, app.$('#bench-depth-where').hidden, !!b.curve.chart.spec].join();
  ok(state() === 'false,true,false,true', 'with room the curve stands on the stage and its panel says so', state());
  Object.defineProperty(b.curve.room, 'offsetHeight', { configurable: true, value: 240 }); b.sk.drawNow(); ok(state() === 'true,false,true,true' && b.curveH === 0 && !b.curve.box.style.getPropertyValue('--stage-h'), 'without room it goes back to its panel', state());
  delete b.curve.room.offsetHeight; b.sk.drawNow(); ok(state() === 'false,true,false,true', 'and returns with the room', state()); }
{ const b = BL.bench; BL.B.seed(3); b.show.live = false; b.clearTallies(); BL.B.run(b.W, b.beams, 6000); b.statTick(); b.emit('update');
  ok(app.text('#bench-tile-lead-label') === 'R50' && app.text('#bench-tile-lead-value') === app.text('#bench-depth-r50-value') && /\d/.test(app.text('#bench-tile-lead-value')), 'the first read-out is R50, the number of the depth panel', app.text('#bench-tile-lead-label') + ' ' + app.text('#bench-tile-lead-value'));
  const words = Array.from(app.$('#bench-tiles').children).map(e => e.id); ok(words.join() === 'bench-tile-lead,bench-tile-n,bench-tile-peak,bench-tile-src', 'then the histories, the peak dose and the source', words.join());
  b.clearTallies(); ok(app.text('#bench-tile-lead-value') === '–', 'no number before there are histories'); }
// ---- one scale, one cursor, the read-outs and the counts, on the stand-in page
{
  const b = BL.bench, C = () => b.curve.chart, hist = k => { BL.B.run(b.W, b.beams, k); b.statTick(); b.emit('update'); }, near = (x, y, d) => Math.abs(x - y) <= d;
  // the stand-in canvas has no layout of its own: it takes the width of the page's other elements
  const wide = w => Object.defineProperty(b.canvas, 'clientWidth', { configurable: true, value: w });
  const open = (id, k) => { app.visit('bench-' + id); wide(960); app.pump(3); b.show.live = false; b.clearTallies(); BL.B.seed(3); if (k) hist(k); b.sk.drawNow(); };
  const state = () => JSON.stringify({ linked: b.linked, mark: b.mark, cursor: C().lastCursor && C().lastCursor.x, hover: !!C().hover }), gone = () => b.mark === null && !b.linked && !C().hover && !C().lastCursor;
  const finger = { pointerType: 'touch', button: 0, preventDefault() {} }, key = k => b.key({ key: k, preventDefault() {} });
  for (const id of ['edepth', 'bolus-photon']) {
    open(id, 5000); const g = C().geo, x0 = b.scene.depth.x0, st = b.sk, L = b.W.nx * b.W.h, mid = b.W.ny * b.W.h / 2;
    ok(near(g.x0, -x0, 1e-9) && near(g.x1, L - x0, 1e-9) && near(st.toScreen(0, 0)[0], g.L, 1) && near(st.toScreen(L, 0)[0], g.L + g.pw, 1), id + ': the plot runs over the whole scene, edge on edge', JSON.stringify([g.x0, g.x1, x0, L, g.L, st.toScreen(0, 0)[0]]));
    // new data under a resting pointer, finger or keyboard cursor change nothing about whose cursor it is
    b.pointer('hover', [x0 + 2, mid], {}); hist(3000); ok(b.linked && b.mark === null && !!C().lastCursor, id + ': new data leave the cursor of the picture where it is', state());
    b.pointer('leave', [x0 + 2, mid], {}); ok(gone(), id + ': and it goes with the pointer', state());
    b.pointer('hover', [x0 + 2, mid], {}); hist(3000); b.pointer('hover', [x0 + 2, -1], {}); ok(gone(), id + ': also when the pointer goes to the margin', state());
    b.pointer('hover', [x0 + 2, mid], {}); hist(3000); key('Escape'); ok(gone(), id + ': and with Escape', state());
    C().stepCursor('ArrowRight', false); hist(3000); ok(b.mark !== null && !b.linked, id + ': a cursor made on the curve marks the picture, also after new data', state()); C().clearCursor(); ok(gone(), id + ': and takes its mark along', state());
  }
  open('edepth', 5000); key('ArrowRight'); hist(3000); b.canvas.dispatchEvent(makeEvent('blur')); ok(gone(), 'the cell cursor of the keys goes with the focus, also after new data', state());
  // the mark is a thin line with a dark edge
  { const c = b.sk.ctx, real = c.stroke, css = BL.css, seen = []; BL.css = t => t; C().stepCursor('ArrowRight', false); c.stroke = function () { seen.push([c.strokeStyle, c.lineWidth]); return real.apply(c, arguments); }; b.sk.drawNow(); c.stroke = real; BL.css = css; C().clearCursor();
    const i = seen.findIndex(q => q[0] === '--screen-datum' && q[1] === 1); ok(i > 0 && seen[i - 1][0] === '--screen' && seen[i - 1][1] === 3, 'the line in the picture has a dark edge', JSON.stringify(seen.slice(-6))); }
  // one zoom: the curve's own zoom is the picture's, and no reset leaves the two apart
  const L = b.W.nx * b.W.h, same = () => { b.needDraw = true; b.sk.drawNow(); const g = C().geo, st = b.sk; return near(st.toScreen(g.x0, 0)[0], g.L, 1) && near(st.toScreen(g.x1, 0)[0], g.L + g.pw, 1); }, seen = () => JSON.stringify([C().geo.x0, C().geo.x1, C().zoomX, b.sk.view]);
  C().zoomBy(1 / 2, null); ok(b.sk.zoomed() && C().geo.x1 - C().geo.x0 < 0.6 * L && same(), 'the zoom of the curve zooms the picture with it', seen());
  C().resetZoom(); ok(!b.sk.zoomed() && C().zoomX === null && same(), 'and its reset brings both back', seen());
  b.sk.zoomAt(3); b.sk.drawNow(); C().zoomX = null; C().dirty = true; C().draw(); ok(same() && C().zoomX, 'a curve that lost its range takes that of the picture again', seen()); b.sk.fit(); b.sk.drawNow();
  { const g = C().geo; C().zoomTo(g.L + 0.25 * g.pw, g.L + 0.5 * g.pw); ok(same() && near(C().geo.x0, 0.25 * L, 0.02 * L) && near(C().geo.x1, 0.5 * L, 0.02 * L), 'a drag over the curve shows that range in both', seen()); b.sk.fit(); b.sk.drawNow(); }
  // the first read-out: the scene's own number, called an estimate before a full run
  const lead = p => app.text('#bench-tile-lead-' + p), full = () => { const W = b.W, was = W.nPrim; W.nPrim = b.scene.target || 500000; b.emit('update'); const t = lead('sub'); W.nPrim = was; return t; };
  open('bolus-photon', 5000); ok(lead('label') === 'Depth of maximum' && lead('value') === app.text('#bench-depth-dmax-value') && /^still settling: press Run/.test(lead('sub')), 'photons: the depth of the maximum, still settling after 5,000 histories', [lead('label'), lead('value'), lead('sub')].join(' | '));
  ok(full() === 'along the beam', 'a full run takes the warning away', full());
  open('bragg', 4000); ok(lead('label') === 'Peak depth' && lead('value') === app.text('#bench-depth-peak-value') && /\d/.test(lead('value')), 'protons: the depth of the peak', lead('label') + ' ' + lead('value'));
  open('harden', 30000); ok(/^Mean energy/.test(lead('label')) && /\d/.test(lead('value')) && lead('value') === app.text('#bench-spectrum-mean3-value'), 'a spectrum: its mean energy', lead('label') + ' ' + lead('value'));
  open('kv-lead', 5000); { const r = b.regionReading(b.scene.regions[0].id); ok(lead('label') === b.scene.regions[0].name && lead('value') === BL.fmt.pct(r.share), 'a region: the share of the first one', lead('label') + ' ' + lead('value') + ' ' + BL.fmt.pct(r.share)); }
  open('compensator', 4000); { const id = b.scene.regions[0].id, real = b.regionReading; b.regionReading = r => Object.assign(real.call(b, r), { dose: 0.392716, rel: 0.021 }); b.emit('update'); const t = lead('value'), table = app.text('#bench-reg-dose-' + id); delete b.regionReading;
    ok(t === '0.393' && table === '0.3927' && /±/.test(lead('sub')), 'a dose in the first read-out has three figures and its uncertainty; the table keeps four', [t, table, lead('sub')].join(' | ')); }
  open('shower', 4200); ok(/\d/.test(lead('value')), 'a scene that paints no region gives the first line of its energy account', lead('label') + ' ' + lead('value'));
  // the line under the picture: what a finger does is said and read where it is put down
  const probe = () => app.text('#bench-probe'); open('edepth', 0); const ask = probe();
  b.pointer('hover', [2, 1], {}); const read = probe(); b.pointer('leave', [2, 1], {}); ok(/^Point at the bench/.test(ask) && /Water/.test(read) && probe() === ask, 'the instruction returns when the pointer has left', [ask, read, probe()].join(' | '));
  open('hetero', 3000); b.touch = true; if (b.ask) b.ask(); ok(/also builds/.test(probe()), 'where the bench can be changed a touch is said to build', probe());
  { const W = b.W, i = b.edit.findIndex((v, k) => v && BL.B.MATS[W.mat[k]].name === 'Water'), p = [(i % W.nx + 0.5) * W.h, (Math.floor(i / W.nx) + 0.5) * W.h]; b.pointer('down', p, finger); const t = probe(); b.pointer('up', p, finger); b.pointer('leave', p, finger); app.pump(3); ok(/Water/.test(t) && probe() === t && b.hover === null && gone(), 'a still finger reads, and the reading stays when it lifts', t + ' | ' + probe()); }
  b.touch = false; if (b.ask) b.ask();
  // "build here" and its leader keep off the colour key
  for (const w of [609, 329]) { open('bolus-photon', 3000); wide(w); Object.defineProperty(b.curve.room, 'offsetHeight', { configurable: true, value: w > 400 ? 290 : 420 }); b.sk.drawNow(); b.renderDose();
    const st = b.sk, c = st.ctx, words = [], lines = [], rt = st.text, rm = c.moveTo, rl = c.lineTo; let at = null; c.moveTo = function (x, y) { at = [x, y]; return rm.apply(c, arguments); }; c.lineTo = function (x, y) { if (c.strokeStyle === 'rgba(223,231,243,0.7)' && at && at[0] === x) lines.push([x, Math.min(at[1], y), Math.max(at[1], y)]); return rl.apply(c, arguments); };
    st.text = function (s, x, y, t) { const tw = rt.call(st, s, x, y, t), a = t && t.align, bl = t && t.baseline, f = 12; words.push([s, a === 'center' ? x - tw / 2 : a === 'right' ? x - tw : x, bl === 'top' ? y : bl === 'middle' ? y - f / 2 : bl === 'bottom' ? y - f : y - 0.8 * f, tw, f]); return tw; };
    st.drawNow(); st.text = rt; c.moveTo = rm; c.lineTo = rl;
    // the key is one row: its words and the bar between them
    const key = words.filter(q => /^(Dose|0\.1|0|100%)/.test(q[0])), box = key.length ? [Math.min(...key.map(q => q[1])), Math.min(...key.map(q => q[2])), Math.max(...key.map(q => q[1] + q[3])), Math.max(...key.map(q => q[2] + q[4]))] : null;
    ok(box && !lines.some(l => l[0] > box[0] - 1 && l[0] < box[2] + 1 && l[1] < box[3] && l[2] > box[1]), 'bolus-photon at ' + w + ': the leader of "build here" keeps off the colour key', JSON.stringify([box, lines])); delete b.curve.room.offsetHeight; }
  // a phone's open sheet holds the counts; they are written once when it closes. The rate says what it counts and is empty at rest
  const html = document.documentElement, tier = BL.ui.tier, rate = BL.sim.rate, line = () => app.$('#bench-rate-now'); open('edepth', 1000); b.writeCounts();
  ok(line().hidden && line().textContent === '', 'no rate at rest', line().textContent);
  BL.ui.tier = () => 'compact'; html.setAttribute('data-sheet', 'controls'); const before = b.nOut.textContent; BL.B.run(b.W, b.beams, 2000); b.dirty = true; b.lastDose = -1e9; b.tick(performance.now(), {}); ok(b.nOut.textContent === before, 'the counts wait while a phone sheet is open', before + ' ' + b.nOut.textContent);
  let writes = 0; const real = b.writeCounts; b.writeCounts = function () { writes++; return real.call(b); }; html.removeAttribute('data-sheet'); for (const f of watching) f(); ok(writes === 1 && b.nOut.textContent === BL.fmt.int(b.W.nPrim), 'and are written once when it closes', writes + ' ' + b.nOut.textContent); delete b.writeCounts;
  BL.sim.rate = () => 16000; b.running = true; b.writeCounts(); const phone = line().textContent; BL.ui.tier = tier; b.writeCounts(); const desk = line().textContent; b.running = false; BL.sim.rate = rate; b.writeCounts();
  ok(phone === '16 k histories/s' && /^16 k histories per second/.test(desk) && line().hidden, 'the rate says that it counts histories', phone + ' | ' + desk);
  // what the page leaves behind
  { const c = b.curve.chart; b.unmount(); ok(c.dead, 'the bench ends its own curve'); } open('edepth', 0); const last = b.curve.chart; app.visit('about'); ok(last.dead && b.curve === null && b.sheetMo === null, 'the curve ends with the page');
}
console.log('layout: ' + n + ' checks, ' + bad + ' failed');
if (process.argv.includes('--node')) end();
const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--browser'], { stdio: 'inherit', windowsHide: true });
ok(r.status === 0, 'the browser part passes'); end();
}

// ================================================================ the built page in a browser
let Br = null; try { Br = await import('./browser.mjs'); if (!Br.findBrowser()) Br = null; } catch (e) { Br = null; }
const page = join(lab, 'beamline-lab.html');
if (!Br || !existsSync(page)) { console.log('note: no Edge or Chrome (or no built page): the picture was not measured'); end(); }
const S = await Br.launch({ width: 1440, height: 900 });
const size = async (w, h) => { await S.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await S.wait(250); };
const J = async e => JSON.parse(await S.eval('(async () => JSON.stringify(await (' + e + ')))()'));
const FRAMES = k => `new Promise(r => { let i = 0; (function f() { ++i > ${k} ? r(true) : requestAnimationFrame(f); })(); })`;
// open a scene, give it a few thousand histories and let the layout settle
const show = (id, k) => J(`(async () => { if (location.hash !== '#bench-${id}') BL.go('bench-${id}'); for (let i = 0; i < 100 && !(BL.bench.scene && BL.bench.scene.id === '${id}' && BL.bench.mounted); i++) await new Promise(r => setTimeout(r, 30));
  const b = BL.bench; b.show.live = false; b.clearTallies(); BL.B.seed(5); BL.B.run(b.W, b.beams, ${k || 4000}); b.statTick(); b.dirty = true; b.lastDose = 0; b.needDraw = true; await ${FRAMES(6)}; b.emit('update'); await ${FRAMES(3)}; return true; })()`);
const EDGES = `(() => { const b = BL.bench, st = b.sk, p = b.curve && !b.curve.pane.hidden, cv = b.canvas.getBoundingClientRect(), W = b.W; if (!p) return { curve: 0, pic: Math.round(cv.height) };
  const g = b.curve.chart.geo, c = b.curve.chart.canvas.getBoundingClientRect(), x0 = b.scene.depth ? b.scene.depth.x0 : 0;
  return { curve: Math.round(b.curve.pane.getBoundingClientRect().height), plot: Math.round(c.height), pic: Math.round(cv.height), kind: b.curveKind, l: c.left + g.L - cv.left - st.toScreen(0, 0)[0], r: c.left + g.L + g.pw - cv.left - st.toScreen(W.nx * W.h, 0)[0], ok: g.ok,
    from: g.x0 + x0, to: g.x1 - W.nx * W.h + x0, picTop: cv.top + scrollY, bottom: c.bottom + scrollY, where: !document.getElementById('bench-' + b.curveKind + '-where').hidden }; })()`;
// every word of the picture with its box; the pairs that lie on one another
const WORDS = `(() => { const st = BL.bench.sk, real = st.text, all = []; const px = BL.ui.px;
  st.text = function (s, x, y, t) { const w = real.call(st, s, x, y, t), f = px(Math.max(12, (t && t.size) || 12)), a = t && t.align, b = t && t.baseline; const l = a === 'center' ? x - w / 2 : a === 'right' ? x - w : x, top = b === 'top' ? y : b === 'middle' ? y - f / 2 : b === 'bottom' ? y - f : y - 0.8 * f; all.push([String(s), l, top, w, f]); return w; };
  const iso = BL.bench.show.iso; let out = [];
  for (const on of [false, true]) { BL.bench.show.iso = on; BL.bench.lastDose = 0; BL.bench.renderDose(); all.length = 0; st.drawNow();
    const v = all.filter(q => q[1] + q[3] > 0 && q[1] < st.w && q[2] + q[4] > 0 && q[2] < st.h);
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) { const a = v[i], b = v[j]; if (Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) > 1 && Math.min(a[2] + a[4], b[2] + b[4]) - Math.max(a[2], b[2]) > 1) out.push(a[0] + ' on ' + b[0]); }
    for (const q of v) if (q[1] < -1 || q[1] + q[3] > st.w + 1 || q[2] < -1) out.push(q[0] + ' is cut'); }
  st.text = real; BL.bench.show.iso = iso; return [...new Set(out)]; })()`;
try {
  // what a page leaves behind is counted from its first line on
  await S.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const C = window.__left = { on: 0, ro: 0, get mo() { let k = 0; for (const o of live) if (o.__at.some(w => { const t = w.deref(); return t && (t === document || t.isConnected); })) k++; return k; } }, live = new Set(); for (const T of [window, document]) { const a = T.addEventListener, r = T.removeEventListener, held = []; T.addEventListener = function (k, f, o) { const c = !!(o === true || (o && o.capture)); if (f && !(o && o.once) && !held.some(h => h[0] === k && h[1] === f && h[2] === c)) { held.push([k, f, c]); C.on++; } return a.apply(this, arguments); }; T.removeEventListener = function (k, f, o) { const c = !!(o === true || (o && o.capture)), i = held.findIndex(h => h[0] === k && h[1] === f && h[2] === c); if (i >= 0) { held.splice(i, 1); C.on--; } return r.apply(this, arguments); }; }
    // an observer of the page's own nodes goes with them: counted are those that watch something which is still there
    { const K = window.MutationObserver; window.MutationObserver = class extends K { observe(t) { (this.__at = this.__at || []).push(new WeakRef(t)); live.add(this); return super.observe.apply(this, arguments); } disconnect() { this.__at = []; live.delete(this); return super.disconnect(); } }; }
    { const K = window.ResizeObserver; window.ResizeObserver = class extends K { observe() { if (!this.__on) { this.__on = true; C.ro++; } return super.observe.apply(this, arguments); } disconnect() { if (this.__on) { this.__on = false; C.ro--; } return super.disconnect(); } }; } })()` });
  await S.open(page, 'bench-pdd');
  const scenes = await J('BL.SCENES.map(s => s.id)');
  ok(FLAT.every(id => scenes.indexOf(id) >= 0), 'the flat scenes are on the page');
  for (const [w, h] of [[1440, 900], [1024, 768], [375, 812]]) {
    await size(w, h); const shown = [], over = [];
    for (const id of scenes) {
      await show(id); const e = await J(EDGES), name = id + ' at ' + w; if (e.curve) shown.push(id);
      if (w === 1440) ok(!!e.curve === (FLAT.indexOf(id) >= 0), name + (FLAT.indexOf(id) >= 0 ? ' shows picture and curve' : ' keeps its picture alone'), JSON.stringify(e));
      if (e.curve) {
        ok(e.where && e.ok && e.plot >= 100, name + ': the panel says where the curve is, and the plot has data and height', JSON.stringify(e));
        if (e.kind === 'depth') ok(Math.abs(e.l) <= 1 && Math.abs(e.r) <= 1 && Math.abs(e.from) < 1e-9 && Math.abs(e.to) < 1e-9, name + ': the plot ends where the scene ends', JSON.stringify(e));
      }
      const o = await J(WORDS); if (o.length) over.push(id + ': ' + o.slice(0, 4).join(', '));
      ok(o.length === 0, name + ': no two words of the picture overlap', o.slice(0, 6).join(' | '));
    }
    console.log(w + ' x ' + h + ': curve on the stage in ' + shown.length + ' scenes (' + shown.join(' ') + '); words that meet in ' + over.length);
    const phones = [];
    if (w === 375) for (const id of FLATTEST) {
      await show(id);
      const v = await J(`(async () => { const W = BL.ui.workbenchNow().wb, cs = getComputedStyle(document.documentElement), topH = parseFloat(cs.getPropertyValue('--top-h')) || 48; scrollTo(0, 0); await ${FRAMES(2)}; scrollTo(0, Math.max(0, W.toolbar.getBoundingClientRect().top - topH)); await ${FRAMES(3)};
        const p = BL.bench.canvas.getBoundingClientRect(), c = BL.bench.curve.chart.canvas.getBoundingClientRect(), y = scrollY; return { top: p.top, foot: c.bottom, plot: c.height, view: innerHeight - (parseFloat(cs.getPropertyValue('--tab-h')) || 0), topH, unscrolled: c.bottom + y }; })()`);
      phones.push(id + ' ' + Math.round(v.view - v.foot) + '/' + Math.round(v.view - v.unscrolled));
      ok(v.top >= v.topH - 1 && v.foot <= v.view + 1 && v.plot > 200, id + ' at 375: picture and curve above the bar', JSON.stringify(v));
    }
    // the check is made as the first-view rule of a phone asks (the toolbar at the top bar); the second number is without any scrolling
    if (phones.length) console.log('375 x 812, px left above the bar under the curve, toolbar at the top / page not scrolled: ' + phones.join(', '));
  }
  // text at 150 %
  await S.eval(`document.documentElement.setAttribute('data-text', '150'); BL.ui.stageBudget(); true`);
  for (const [w, h] of [[1440, 900], [1024, 768], [375, 812]]) { await size(w, h); const got = [];
    for (const id of FLAT) { await show(id); const e = await J(EDGES), o = await J(WORDS); if (e.curve) got.push(id); if (e.curve && e.kind === 'depth') ok(Math.abs(e.l) <= 1 && Math.abs(e.r) <= 1, id + ' at ' + w + ', text 150 %: the plot ends where the scene ends', JSON.stringify(e)); ok(o.length === 0, id + ' at ' + w + ', text 150 %: no two words overlap', o.slice(0, 6).join(' | ')); }
    console.log(w + ' x ' + h + ', text 150 %: curve on the stage in ' + got.length + ' of the flat scenes'); }
  await S.eval(`document.documentElement.removeAttribute('data-text'); BL.ui.stageBudget(); true`); await size(1440, 900);
  // one cursor for both
  await show('edepth');
  const cur = await J(`(async () => { const b = BL.bench, st = b.sk, c = b.curve.chart, r = b.canvas.getBoundingClientRect(), q = c.canvas.getBoundingClientRect(), out = {}, x0 = b.scene.depth.x0;
    const said = []; const real = BL.ui.announce; BL.ui.announce = t => { said.push(t); return real.apply(BL.ui, arguments); };
    const go = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, pointerId: 1, pointerType: 'mouse' }));
    const p = st.toScreen(x0 + 2, b.W.ny * b.W.h / 2); go(b.canvas, 'pointermove', r.left + p[0], r.top + p[1]); await ${FRAMES(3)}; out.fromPicture = c.lastCursor && c.lastCursor.x; out.line = b.mark;
    go(b.canvas, 'pointerleave', 0, 0); await ${FRAMES(3)}; out.left = c.hover; out.leftSaid = c.lastCursor;
    go(c.canvas, 'pointermove', q.left + c.xToPx(3), q.top + 40); await ${FRAMES(3)}; out.fromCurve = b.mark; go(c.canvas, 'pointerleave', 0, 0); await ${FRAMES(3)}; out.gone = b.mark; out.said = said.length;
    c.canvas.focus(); c.canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await ${FRAMES(3)}; out.byKey = b.mark; out.keySaid = said.length; b.btnRun.focus(); await new Promise(r => setTimeout(r, 60)); out.keyGone = b.mark; BL.ui.announce = real; return out; })()`);
  ok(Math.abs(cur.fromPicture - 2) < 0.11 && cur.line === null, 'pointing at the picture moves the cursor of the curve', JSON.stringify(cur));
  ok(cur.left === null && cur.leftSaid === null, 'it goes when the pointer leaves the picture', JSON.stringify(cur));
  ok(Math.abs(cur.fromCurve - 3) < 0.11 && cur.gone === null, 'pointing at the curve marks the place in the picture, and the mark goes with the pointer', JSON.stringify(cur));
  ok(cur.said === 0 && cur.keySaid === 1 && cur.byKey !== null && cur.keyGone === null, 'a pointer says nothing, a key says the reading once', JSON.stringify(cur));
  // zoomed in, the plot shows the depths over it
  const zoom = await J(`(async () => { const b = BL.bench, st = b.sk; st.zoomAt(3); await ${FRAMES(4)}; const g = b.curve.chart.geo, x0 = b.scene.depth.x0, a = st.toScreen(g.x0 + x0, 0)[0] - g.L, e = st.toScreen(g.x1 + x0, 0)[0] - g.L - g.pw, h = b.curveH; st.fit(); await ${FRAMES(4)}; return [a, e, h, b.curve.chart.zoomX, b.curveH]; })()`);
  ok(Math.abs(zoom[0]) <= 1 && Math.abs(zoom[1]) <= 1 && zoom[3] === null && zoom[2] === zoom[4], 'the zoomed picture and the curve show the same depths, and Fit brings both back', JSON.stringify(zoom));
  // the layout follows the window and the focus stays
  const foc = await J(`(async () => { const b = BL.bench, c = b.curve.chart, out = []; c.canvas.focus(); const at = () => { const a = document.activeElement; return a === c.canvas ? 'stage' : a && a.closest && a.closest('#bench-ins-depth') ? 'panel' : a ? a.id || a.tagName : ''; };
    const W = BL.ui.workbenchNow().wb.stage; W.style.setProperty('--stage-h', '240px'); BL.ui.stageBudget(); await ${FRAMES(6)}; out.push(at(), b.curveH); W.style.removeProperty('--stage-h'); BL.ui.stageBudget(); await ${FRAMES(6)}; out.push(at(), b.curveH > 0); return out; })()`);
  ok(foc[0] === 'panel' && foc[1] === 0 && foc[2] === 'stage' && foc[3] === true, 'the focus stays on the curve when it goes to its panel and comes back', JSON.stringify(foc));
  const still = await J(`(async () => { const b = BL.bench, seen = new Set(); for (let i = 0; i < 40; i++) { await ${FRAMES(1)}; b.needDraw = true; seen.add(b.curveH + ' ' + b.sk.h + ' ' + b.curve.chart.lastH); } return [...seen]; })()`);
  ok(still.length === 1, 'the heights settle in one pass and stay', JSON.stringify(still));
  const full = await J(`(async () => { const b = BL.bench, was = [b.curveH, b.sk.w], x = BL.ui.workbenchNow().wb.expand || document.getElementById('bench-expand'); x.click(); await new Promise(r => setTimeout(r, 500)); const mid = [b.curveH, b.sk.w, document.documentElement.getAttribute('data-focus')]; x.click(); await new Promise(r => setTimeout(r, 500)); return { was, mid, back: [b.curveH, b.sk.w], focus: document.activeElement && document.activeElement.id }; })()`);
  ok(full.mid[2] === 'stage' && full.mid[1] > full.was[1] && full.mid[0] > 0 && full.back.join() === full.was.join(), 'the full window has its own heights, and the way back is the same', JSON.stringify(full));
  // 20 visits and 40 changes of the experiment
  const COUNT = `(async () => { BL.go('home'); await new Promise(r => setTimeout(r, 500)); return Object.assign({ nodes: document.querySelectorAll('*').length, canvases: document.querySelectorAll('canvas').length, subs: Object.values(BL.bench.subs).reduce((a, s) => a + s.size, 0), curve: BL.bench.curve }, __left); })()`;
  const visits = k => J(`(async () => { for (let i = 0; i < ${k}; i++) { for (const id of ['edepth', 'pdd', 'laminated']) { BL.go('bench-' + id); await new Promise(r => setTimeout(r, 90)); } BL.go('home'); await new Promise(r => setTimeout(r, 90)); } return true; })()`);
  await visits(2); const a = await J(COUNT); await visits(20); const b = await J(COUNT);
  ok(b.on <= a.on && b.ro <= a.ro && b.mo <= a.mo && b.nodes <= a.nodes && b.canvases <= a.canvases && b.subs <= a.subs && !b.curve, '20 visits with 60 experiments leave nothing behind', JSON.stringify([a, b]));
  console.log('left after two rounds and after 22: ' + JSON.stringify([a, b]));
  const errs = S.errors(); ok(errs.length === 0, 'no error on the page', errs.slice(0, 3).join(' | '));
} catch (e) { ok(false, 'the browser part ran to its end', e.message); } finally { await S.close(); }
end();
