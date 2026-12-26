// Chart version 2: one plot for the whole program. The line forms (a lab's dashes stand, the kit's dashes for
// series with none, markers wherever two series share a dash, data-marks="always"), the crosshair (onCursor, cursorTo, a layer
// for Escape), the zoom buttons, the chart menu (BL.ui.menu) by keyboard, the stage cap (--stage-h, panes, bl:stagebudget,
// compact 240 px, screen by default on a dark stage), the lit plate, lean plots, log ticks, text size, forced colours and the
// empty chart. Also the repairs after review: the crosshair's layer leaves with it, the reading is said once per new x and
// never from a redraw, Reset keeps the focus, the chart's zoom names, the difference panel's scale, the legend's rows, the
// chip clear of the mark tags, point-only swatches, Zoom in on an empty chart, and uncert's own legend keys.
//   node tools/t_v4_chart.mjs          (about 40 s; needs a built page: node build.mjs; the real-browser part is skipped with a
//                                       note when there is no Edge or Chrome)
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } };
const J = s => JSON.parse(s);

// ------------------------------------------------------------------ the real browser first (dom.mjs replaces globals it needs)
let realBrowser = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) realBrowser = b; } catch (e) { /* no browser module */ }
const page = join(lab, 'beamline-lab.html');
if (!realBrowser || !existsSync(page)) console.log('note: no Edge or Chrome (or no built page), so the checks in a real browser are skipped');
else {
  let s = await realBrowser.launch({ width: 1440, height: 900, dpr: 1 });
  // Observe the scan between Run and Stop. A reduced-motion scan completes synchronously.
  await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  const press = async (k, mods = 0) => {
    const named = { Tab: [9, 'Tab'], Enter: [13, 'Enter'], Escape: [27, 'Escape'], ArrowDown: [40, 'ArrowDown'], ArrowUp: [38, 'ArrowUp'], ArrowRight: [39, 'ArrowRight'], ArrowLeft: [37, 'ArrowLeft'], Home: [36, 'Home'], End: [35, 'End'] };
    const nm = named[k], vk = nm ? nm[0] : k.toUpperCase().charCodeAt(0), code = nm ? nm[1] : 'Key' + k.toUpperCase();
    const text = k.length === 1 && !(mods & 2) ? k : (k === 'Enter' && !(mods & 2) ? '\r' : undefined);
    await s.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code: code, windowsVirtualKeyCode: vk, modifiers: mods, text: text });
    await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: code, windowsVirtualKeyCode: vk, modifiers: mods });
    await s.wait(150);
  };
  const lum = c2 => { const m2 = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(c2 || ''); if (!m2) return null; const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(+m2[1]) + 0.7152 * f(+m2[2]) + 0.0722 * f(+m2[3]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return x === null || y === null ? 0 : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // in the page: labels of a chart that overlap (boxes of drawn tick labels)
  const OVERLAP = `(g => { const L = (g && g.labels) || [], out = []; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5) out.push(a.t + '/' + b.t); } return out; })`;
  const open = async (route, theme) => {
    await s.open(page, route); await s.waitFor('!!document.querySelector("#view .chart canvas, #view canvas")', 20000);
    if (theme) await s.eval(`(() => { document.documentElement.setAttribute('data-theme', '${theme}'); return true; })()`);
    await s.wait(400);
  };
  try {
    // ---- the tank after a scan: the lab's dashes stand, markers where two dashes are alike
    await open('tank');
    const zi0 = await s.eval(`(() => document.querySelector('#tank-chart').blChart.zoomInBtn.getAttribute('aria-disabled'))()`);
    const scan = async () => { await s.eval("document.getElementById('tank-run').click()"); await s.waitFor("/readings in/.test((document.getElementById('tank-probe') || {}).textContent || '') || (document.querySelector('#tank-chart').blChart.spec || { series: [] }).series.length > 1", 60000).catch(() => {}); await s.wait(2500); };
    await scan();
    const zi1 = await s.eval(`(() => document.querySelector('#tank-chart').blChart.zoomInBtn.getAttribute('aria-disabled'))()`);
    ok(zi0 === 'true' && zi1 === 'false', 'Zoom in is unavailable on an empty chart and live once it has data', JSON.stringify([zi0, zi1]));
    { const lr = J(await s.eval(`(() => { const c = document.querySelector('#tank-chart'), lb = Array.from(c.querySelectorAll('.chart-legend > button')); return JSON.stringify({ rows: new Set(lb.map(b => Math.round(b.getBoundingClientRect().top))).size, names: lb.map(b => b.textContent.trim()), width: Math.round(c.getBoundingClientRect().width) }); })()`));
      ok(lr.names.length >= 2 && lr.rows <= 2, 'after one scan the tank legend takes at most two rows at 1440 x 900: the tools float beside its first row', JSON.stringify(lr)); }
    const tk = J(await s.eval(`(() => { const ch = document.querySelector('#tank-chart').blChart; const f = ch.formsNow(), out = [];
      for (const x of ch.spec.series) { const g = f.get(x); out.push({ name: x.name, lab: x.dash === undefined ? null : x.dash, dash: g ? g.dash : null, marker: g ? g.marker || null : null }); }
      return JSON.stringify({ screen: ch.screen, rows: out, csv: ch.csv().split('\\n')[0] }); })()`));
    ok(tk.rows.length > 0 && tk.rows.every(r => r.lab === null || JSON.stringify(r.lab) === JSON.stringify(r.dash)), 'tank: every dash the lab set is drawn as it is', JSON.stringify(tk.rows));
    { const look = d => (!d || !d.length ? 'solid' : d.length >= 4 ? 'dashdot' : d[0] >= 4 ? 'dashed' : 'dotted'), seen = {};
      for (const r of tk.rows.filter(r => r.dash)) (seen[look(r.dash)] = seen[look(r.dash)] || []).push(r);
      ok(Object.values(seen).every(g => g.length < 2 || new Set(g.map(r => r.marker)).size === g.length && g.every(r => r.marker)), 'tank: series that share a dash each take a different marker', JSON.stringify(seen)); }

    // ---- shared dash: two solid series take markers in the plot and the legend; data-marks="always" marks every series
    const sh = J(await s.eval(`(() => { const host = document.createElement('div'); host.id = 'tc-two'; host.style.width = '720px'; document.getElementById('view').prepend(host);
      const ch = new BL.Chart(host, {}); ch.set({ label: 'Two solid', x: { name: 'x', unit: 'cm' }, y: { name: 'y', unit: '%' }, series: [{ name: 'A', dash: [], pts: [[0, 1], [1, 2], [2, 3]] }, { name: 'B', dash: [], pts: [[0, 2], [1, 3], [2, 1]] }, { name: 'C', dash: [6, 3], pts: [[0, 3], [1, 1], [2, 2]] }] });
      const f = ch.formsNow(), ms = ch.spec.series.map(x => (f.get(x) || {}).marker || null), lg = Array.from(host.querySelectorAll('.chart-legend button')).map(b => !!b.querySelector('svg path'));
      document.documentElement.setAttribute('data-marks', 'always'); ch.drawLegend(); const f2 = ch.formsNow(), all = ch.spec.series.map(x => (f2.get(x) || {}).marker || null), lg2 = Array.from(host.querySelectorAll('.chart-legend button')).map(b => !!b.querySelector('svg path'));
      document.documentElement.removeAttribute('data-marks'); ch.drawLegend();
      const dashes = ch.spec.series.map(x => f2.get(x).dash.join(','));
      ch.destroy(); host.remove(); return JSON.stringify({ ms: ms, lg: lg, all: all, lg2: lg2, dashes: dashes }); })()`));
    ok(sh.ms[0] && sh.ms[1] && sh.ms[0] !== sh.ms[1] && !sh.ms[2], 'two solid series each take a different marker; a series with its own dash takes none', JSON.stringify(sh.ms));
    ok(sh.lg[0] && sh.lg[1] && !sh.lg[2], 'the legend shows the same markers', JSON.stringify(sh.lg));
    ok(sh.all.every(Boolean) && sh.lg2.every(Boolean), 'data-marks="always" puts a marker on every series, in the plot and the legend', JSON.stringify(sh.all));
    ok(sh.dashes.join('|') === '||6,3', 'the markers leave the dashes as they were', sh.dashes.join('|'));
    // ---- dash: true, as a stored run says it: a line, one point, points only, bars; drawn on screen, read by the cursor and saved
    const dt = J(await s.eval(`(async () => { const host = document.createElement('div'); host.style.width = '720px'; document.getElementById('view').prepend(host); let err = '', r = null, form = null;
      try { const ch = new BL.Chart(host, {}); ch.set({ label: 'Stored', x: { name: 'x', unit: 'cm' }, y: { name: 'y', unit: '%' }, series: [{ name: 'A', dash: false, pts: [[0, 1], [1, 2], [2, 3]] }, { name: 'B', dash: true, pts: [[0, 2], [1, 3], [2, 1]] }, { name: 'C', dash: true, pts: [[1, 2]] }, { name: 'D', dash: true, type: 'bars', pts: [[0, 1], [1, 2]] }] });
        form = ch.formsNow().get(ch.spec.series[1]).dash.join(','); ch.draw(); ch.cursorTo(1); r = ch.lastCursor ? ch.lastCursor.rows.length : 0; ch.destroy(); } catch (e) { err = String(e); }
      host.remove(); return JSON.stringify({ err: err, rows: r, form: form }); })()`));
    ok(!dt.err && dt.rows >= 3 && dt.form === '6,4', 'a series with dash: true is dashed, and one point or bars with it do no harm', JSON.stringify(dt));

    // ---- onCursor and cursorTo: the table's values at that x
    const cu = J(await s.eval(`(async () => { const ch = document.querySelector('#tank-chart').blChart, got = []; const off = ch.onCursor(r => got.push(r));
      ch.canvas.focus(); return JSON.stringify({ n: got.length }); })()`));
    await press('Home'); await press('ArrowRight'); await press('ArrowRight');
    // the value of each row: the table's value where the series has a point at that x, else the line between its points
    const cu2 = J(await s.eval(`(() => { const ch = document.querySelector('#tank-chart').blChart, r = ch.lastCursor, t = ch.rows(), all = ch.spec.series.concat(ch.spec.diff ? ch.spec.diff.series : []);
      const want = r ? r.rows.map(q => { const x = all.find(z => z.name === q.name); if (!x) return null; const i = t.head.findIndex(hh => hh.indexOf(q.name) === 0);
        const inTable = t.same ? (t.rows.find(w => w[0] === r.x) || [])[i] : (t.rows.find(w => String(w[0]).indexOf(q.name) === 0 && w[1] === r.x) || [])[2];
        return { name: q.name, y: q.y, table: inTable === undefined ? null : inTable, line: BL.chartTicks.valueAt(x.pts, r.x, x.type) }; }) : [];
      return JSON.stringify({ r: r, want: want, layer: !!(BL.ui.layers.list().find(L => L.el === ch.el)) }); })()`));
    ok(cu.n === 0 && !!cu2.r && cu2.r.rows.length > 0 && typeof cu2.r.xText === 'string', 'arrow keys move the crosshair and onCursor hears { x, xText, rows }', JSON.stringify(cu2.r).slice(0, 200));
    { const w = cu2.want, eq = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
      ok(w.length > 0 && w.some(q => q && q.table !== null) && w.every(q => q && (q.table !== null ? eq(q.y, q.table) : eq(q.y, q.line))), 'the rows carry the table’s values at that x', JSON.stringify(w)); }
    ok(cu2.r && cu2.r.rows.every(q => 'marker' in q && typeof q.yText === 'string'), 'each row has name, y, yText and marker');
    ok(cu2.layer, 'the crosshair is a layer while it shows');
    const ct = J(await s.eval(`(() => { const ch = document.querySelector('#tank-chart').blChart; let heard = null; const off = ch.onCursor(r => { heard = r; }); const back = ch.cursorTo(5.03); off();
      const g = ch.geo, px = ch.hover && ch.hover[0]; return JSON.stringify({ heard: heard && heard.x, back: back && back.x, px: px, want: g && ch.xToPx(heard ? heard.x : 0) }); })()`));
    ok(ct.heard !== null && Math.abs(ct.heard - 5.03) < 0.5 && ct.back === ct.heard && Math.abs(ct.px - ct.want) < 1, 'cursorTo(x) moves the crosshair to the nearest data x and fires onCursor', JSON.stringify(ct));
    // a pointer move fires it too
    { const b = J(await s.eval(`(() => { const r = document.querySelector('#tank-chart canvas').getBoundingClientRect(), g = document.querySelector('#tank-chart').blChart.geo; return JSON.stringify({ x: r.left + g.L + g.pw * 0.6, y: r.top + g.T + g.ph * 0.5 }); })()`));
      await s.eval(`(() => { const ch = document.querySelector('#tank-chart').blChart; ch.clearCursor(); window.__tcHeard = 0; window.__tcOff = ch.onCursor(r => { if (r) window.__tcHeard++; }); return true; })()`);
      await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.x, y: b.y }); await s.wait(150);
      await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.x + 30, y: b.y }); await s.wait(150);
      const heard = J(await s.eval(`(() => { window.__tcOff(); return JSON.stringify(window.__tcHeard); })()`));
      ok(heard >= 1, 'a pointer move over the plot fires onCursor', heard);
      await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); await s.wait(100); }

    // ---- Escape: with the menu open one Escape closes the menu and the crosshair stays; the next clears the crosshair
    await s.eval(`(() => { const ch = document.querySelector('#tank-chart').blChart; ch.canvas.focus(); return true; })()`);
    await press('End');
    await s.eval(`(() => { const ch = document.querySelector('#tank-chart').blChart; ch.menuBtn.focus(); return true; })()`);
    await press('Enter');
    const e1 = J(await s.eval(`JSON.stringify((() => { const ch = document.querySelector('#tank-chart').blChart; return { open: !ch.menu.hidden, cur: !!ch.hover, inMenu: !!(document.activeElement && document.activeElement.closest('.chart-menu')) }; })())`));
    await press('Escape');
    const e2 = J(await s.eval(`JSON.stringify((() => { const ch = document.querySelector('#tank-chart').blChart; return { open: !ch.menu.hidden, cur: !!ch.hover, back: document.activeElement === ch.menuBtn }; })())`));
    await press('Escape');
    const e3 = J(await s.eval(`JSON.stringify((() => { const ch = document.querySelector('#tank-chart').blChart; return { cur: !!ch.hover, tip: ch.tip.hidden }; })())`));
    ok(e1.open && e1.cur && e1.inMenu, 'Enter on the chart button opens the menu with the focus in it; the crosshair shows', JSON.stringify(e1));
    ok(!e2.open && e2.cur && e2.back, 'one Escape closes the menu, gives the focus back to its button and leaves the crosshair', JSON.stringify(e2));
    ok(!e3.cur && e3.tip, 'the next Escape clears the crosshair', JSON.stringify(e3));

    // ---- zoom by the three buttons, no drag; the range said once
    const zm = J(await s.eval(`(async () => { const ch = document.querySelector('#tank-chart').blChart, said = []; const a0 = BL.ui.announce; BL.ui.announce = t => { said.push(t); return a0(t); };
      const zIn = ch.zoomInBtn, zOut = ch.zoomOutBtn, zr = ch.resetBtn, w = !!ch.zoomX;
      zIn.click(); const z1 = ch.zoomX && ch.zoomX.slice(), s1 = said.filter(t => /^Zoomed/.test(t)).length, rs = !zr.hidden;
      zIn.click(); const z2 = ch.zoomX && ch.zoomX.slice(); zOut.click(); const z3 = ch.zoomX && ch.zoomX.slice();
      zr.click(); const z4 = ch.zoomX, rh = zr.hidden, dis = zOut.getAttribute('aria-disabled');
      BL.ui.announce = a0;
      return JSON.stringify({ w: w, z1: z1, z2: z2, z3: z3, z4: z4, s1: s1, rs: rs, rh: rh, dis: dis, said: said, names: [zIn.getAttribute('aria-label'), zOut.getAttribute('aria-label'), zr.getAttribute('aria-label')] }); })()`));
    ok(!zm.w && zm.z1 && zm.z2 && zm.z2[1] - zm.z2[0] < zm.z1[1] - zm.z1[0] && zm.z3 && zm.z3[1] - zm.z3[0] > zm.z2[1] - zm.z2[0] && zm.z4 === null, 'Zoom in, Zoom out and Reset zoom work by button, with no drag', JSON.stringify(zm));
    ok(zm.s1 === 1 && /from .* to /.test(zm.said[0] || ''), 'a zoom says the range once', JSON.stringify(zm.said));
    ok(zm.rs && zm.rh && zm.dis === 'true', 'Reset zoom shows only while zoomed; Zoom out is unavailable at the whole range', JSON.stringify(zm));
    ok(zm.names.join('|') === 'Zoom in on the chart|Zoom out of the chart|Show the whole chart', 'the zoom buttons are named for the chart, apart from the stage toolbar\u2019s', zm.names.join('|'));
    { const nm = J(await s.eval(`JSON.stringify(Array.from(document.querySelectorAll('#view button')).filter(b => b.offsetParent).map(b => b.getAttribute('aria-label') || b.textContent.trim()))`));
      const dup = nm.filter((t, i) => t && /zoom/i.test(t) && nm.indexOf(t) !== i);
      ok(dup.length === 0, 'no two zoom buttons on the tank page share a name', JSON.stringify(nm.filter(t => /zoom|whole/i.test(t)))); }

    // ---- Reset by the keyboard keeps the focus on the chart's tools (the button hides itself)
    await s.eval(`(() => { const ch = document.querySelector('#tank-chart').blChart; ch.zoomInBtn.click(); ch.resetBtn.focus(); return true; })()`);
    await press('Enter');
    const rz = J(await s.eval(`JSON.stringify((() => { const ch = document.querySelector('#tank-chart').blChart, a = document.activeElement; return { zoom: ch.zoomX, body: !a || a === document.body, onIn: a === ch.zoomInBtn }; })())`));
    ok(rz.zoom === null && !rz.body && rz.onIn, 'Reset pressed with Enter shows the whole range and the focus goes to Zoom in, not to the page', JSON.stringify(rz));

    // ---- Escape and the crosshair's layer: it leaves with the crosshair, so a layer under it still closes
    const LOW = `(() => { window.__lowClosed = 0; const low = document.createElement('div'); low.id = 'tc-low'; document.body.appendChild(low); const off = BL.ui.layers.push(low, { kind: 'test-lower', close: () => { window.__lowClosed++; off(); low.remove(); } }); return true; })()`;
    const LAYERS = `JSON.stringify({ kinds: BL.ui.layers.list().map(L => L.kind), low: window.__lowClosed, tip: document.querySelector('#tank-chart').blChart.tip.hidden, cur: !!document.querySelector('#tank-chart').blChart.hover })`;
    // the focus leaves the chart for a plain button outside it
    const AWAY = `(() => { let b = document.getElementById('tc-away'); if (!b) { b = document.createElement('button'); b.id = 'tc-away'; b.type = 'button'; b.textContent = 'Elsewhere'; document.getElementById('view').appendChild(b); } b.focus(); return document.activeElement === b; })()`;
    await s.eval(LOW); await s.eval(`(() => { document.querySelector('#tank-chart').blChart.canvas.focus(); return true; })()`);
    await press('ArrowRight'); await press('ArrowRight');
    const ly0 = J(await s.eval(LAYERS));
    await s.eval(AWAY); await s.wait(200);
    const ly1 = J(await s.eval(LAYERS));
    await press('Escape'); await press('Escape');
    const ly2 = J(await s.eval(LAYERS));
    ok(ly0.kinds.indexOf('cursor') >= 0 && !ly1.cur && ly1.tip && ly1.kinds.indexOf('cursor') < 0, 'a crosshair made by keys goes, with its layer, when the focus leaves the chart', JSON.stringify([ly0, ly1]));
    ok(ly2.low === 1 && ly2.kinds.indexOf('cursor') < 0, 'then Escape closes the layer under it', JSON.stringify(ly2));
    // a crosshair placed by cursorTo stays when the focus moves; Escape clears it and takes its layer, the next closes the one under
    await s.eval(LOW); await s.eval(`(() => { document.querySelector('#tank-chart').blChart.cursorTo(10); return true; })()`); await s.eval(AWAY); await s.wait(200);
    const ly3 = J(await s.eval(LAYERS)); await press('Escape'); const ly4 = J(await s.eval(LAYERS)); await press('Escape'); const ly5 = J(await s.eval(LAYERS));
    ok(ly3.cur && ly3.kinds.indexOf('cursor') >= 0, 'a crosshair placed by cursorTo stays when the focus moves elsewhere', JSON.stringify(ly3));
    ok(!ly4.cur && ly4.tip && ly4.kinds.indexOf('cursor') < 0 && ly4.low === 0, 'one Escape clears it and its layer leaves the stack', JSON.stringify(ly4));
    ok(ly5.low === 1 && ly5.kinds.indexOf('cursor') < 0, 'the next Escape closes the layer under it', JSON.stringify(ly5));
    // a pointer move that replaces a keyboard crosshair leaves no layer behind
    await s.eval(`(() => { document.querySelector('#tank-chart').blChart.canvas.focus(); return true; })()`); await press('ArrowRight');
    { const b = J(await s.eval(`(() => { const r = document.querySelector('#tank-chart canvas').getBoundingClientRect(), g = document.querySelector('#tank-chart').blChart.geo; return JSON.stringify({ x: r.left + g.L + g.pw * 0.5, y: r.top + g.T + g.ph * 0.5 }); })()`));
      await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.x, y: b.y }); await s.wait(150);
      const lp = J(await s.eval(LAYERS)); ok(lp.kinds.indexOf('cursor') < 0, 'a pointer move that takes over a keyboard crosshair leaves no layer behind', JSON.stringify(lp));
      await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); await s.wait(100); }

    // ---- speech: once for each new x by keys; never from a redraw, a new data set, cursorTo or a scan
    await s.eval(`(() => { window.__said = []; window.__a0 = BL.ui.announce; BL.ui.announce = t => { window.__said.push(t); return window.__a0(t); }; document.querySelector('#tank-chart').blChart.canvas.focus(); return true; })()`);
    await press('Home'); await press('ArrowRight'); await press('Home'); await press('Home');
    const sp1 = J(await s.eval(`JSON.stringify(window.__said.filter(t => /^depth /i.test(t)))`));
    await s.eval(`(() => { const ch = document.querySelector('#tank-chart').blChart; window.__said = []; for (let i = 0; i < 5; i++) ch.set(ch.spec); ch.draw(); ch.cursorTo(12); for (let i = 0; i < 5; i++) ch.set(ch.spec); window.dispatchEvent(new Event('resize')); return true; })()`); await s.wait(300);
    const sp2 = J(await s.eval(`JSON.stringify(window.__said.filter(t => /^depth /i.test(t)))`));
    await s.eval(`(() => { const ch = document.querySelector('#tank-chart').blChart; ch.clearCursor(); ch.canvas.focus(); return true; })()`); await press('ArrowRight');
    await s.eval(AWAY); await s.eval(`(() => { window.__said = []; return true; })()`);
    await s.eval("document.getElementById('tank-run').click()"); await s.wait(600);
    const scanning = await s.eval(`(() => /^Stop/.test(document.getElementById('tank-run').textContent.trim()))()`);
    await s.waitFor(`!/^Stop/.test(document.getElementById('tank-run').textContent.trim())`, 90000).catch(() => {}); await s.wait(800);
    const sp3 = J(await s.eval(`JSON.stringify(window.__said.filter(t => /^depth /i.test(t)))`));
    await s.eval(`(() => { BL.ui.announce = window.__a0; return true; })()`);
    ok(sp1.length === 3, 'the reading is said once for each new x by keys (Home, Right, Home, Home: three)', JSON.stringify(sp1));
    ok(sp2.length === 0, 'redraws, new data, a resize and cursorTo say nothing', JSON.stringify(sp2));
    ok(scanning && sp3.length === 0, 'after the focus leaves the chart a whole scan says no reading', JSON.stringify({ scanning: scanning, said: sp3.slice(0, 3) }));

    // ---- the chip keeps clear of the mark tags, at the far right and the far left of the curve
    { const CH = `JSON.stringify((() => { const ch = document.querySelector('#tank-chart').blChart, t = ch.tip, g = ch.geo, x0 = t.offsetLeft, y0 = t.offsetTop - ch.canvas.offsetTop, x1 = x0 + t.offsetWidth, y1 = y0 + t.offsetHeight;
        const hit = (g.tags || []).filter(q => q.x0 < x1 && x0 < q.x1 && q.y0 < y1 && y0 < q.y1).length; return { shown: !t.hidden, hit: hit, tags: (g.tags || []).length, box: [x0, y0, x1, y1].map(Math.round), inPlot: y0 >= g.T - 0.5 && y1 <= g.bottom + 0.5 }; })())`;
      const cs = [];
      for (const x of [1e9, -1e9, 1.5]) { await s.eval(`(() => { document.querySelector('#tank-chart').blChart.cursorTo(${x}); return true; })()`); await s.wait(100); cs.push(J(await s.eval(CH))); }
      await s.eval(`(() => { document.querySelector('#tank-chart').blChart.clearCursor(); return true; })()`);
      ok(cs.every(c => c.shown && c.hit === 0 && c.inPlot), 'the crosshair chip covers no mark tag and stays in the plot (far right, far left, at the peak)', JSON.stringify(cs)); }

    // ---- the stage: a screen by default, the cap, a pane, bl:stagebudget; outside the stage maxH 320 stands
    const st = J(await s.eval(`(async () => { const fr = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const spec = { label: 'Stage', x: { name: 'x', unit: 'cm' }, y: { name: 'y', unit: '%' }, series: [{ name: 'A', pts: [[0, 1], [10, 50], [20, 30]] }] };
      const scr = document.createElement('div'); scr.className = 'screen'; scr.style.cssText = 'position:absolute;left:0;top:0;width:900px'; document.body.appendChild(scr);
      const body = document.createElement('div'); body.className = 'wb-stage-body'; body.style.setProperty('--stage-h', '560px'); scr.appendChild(body);
      const box = document.createElement('div'); box.style.width = '880px'; body.appendChild(box);
      const ch = new BL.Chart(box, { aspect: 0.95, maxH: 320 }); ch.set(spec); await fr();
      const r1 = { screen: ch.screen, cls: box.classList.contains('on-screen'), ch: box.getBoundingClientRect().height, cv: ch.canvas.getBoundingClientRect().height };
      body.style.setProperty('--stage-h', '420px'); document.dispatchEvent(new CustomEvent('bl:stagebudget')); await fr(); await fr();
      const r2 = { ch: box.getBoundingClientRect().height, cv: ch.canvas.getBoundingClientRect().height };
      ch.destroy(); box.remove();
      const pane = document.createElement('div'); pane.className = 'wb-pane'; pane.style.cssText = 'height:420px;width:600px'; body.appendChild(pane);
      const pb = document.createElement('div'); pane.appendChild(pb); const cp = new BL.Chart(pb, { aspect: 0.4 }); cp.set(spec); await fr();
      const r3 = { ch: pb.getBoundingClientRect().height, pane: pane.getBoundingClientRect().height };
      cp.destroy(); scr.remove();
      const out = document.createElement('div'); out.style.cssText = 'position:absolute;left:0;top:0;width:1000px'; document.body.appendChild(out);
      const co = new BL.Chart(out, {}); co.set(spec); await fr(); const r4 = { cv: co.canvas.getBoundingClientRect().height, screen: co.screen }; co.destroy(); out.remove();
      return JSON.stringify({ r1: r1, r2: r2, r3: r3, r4: r4 }); })()`));
    ok(st.r1.screen && st.r1.cls, 'a chart in a dark stage body takes the stage colours with no option set', JSON.stringify(st.r1));
    ok(st.r1.cv > 320 && st.r1.ch <= 560 + 0.5, 'in a stage body maxH 320 gives way and the chart stays within --stage-h', JSON.stringify(st.r1));
    ok(st.r2.ch <= 420 + 0.5 && st.r2.ch < st.r1.ch, 'bl:stagebudget: the chart measures again when --stage-h changes', JSON.stringify(st.r2));
    ok(Math.abs(st.r3.ch - st.r3.pane) <= 4, 'a chart in a pane fills it', JSON.stringify(st.r3));
    ok(Math.abs(st.r4.cv - 320) < 1 && !st.r4.screen, 'outside a stage a chart keeps maxH 320 and paper colours', JSON.stringify(st.r4));
    // the tank curve under the stage budget, set here as the workbench sets it
    const tc = J(await s.eval(`(async () => { const st = document.createElement('style'); st.id = 'tc-stage-h'; st.textContent = ':root{--wb-head-h:84px;--stage-h:clamp(240px, calc(100dvh - var(--top-h) - var(--tab-h) - var(--wb-head-h) - var(--wb-guide-h, 0px) - var(--wb-chrome)), 760px)}'; document.head.appendChild(st);
      document.dispatchEvent(new CustomEvent('bl:stagebudget')); await new Promise(r => setTimeout(r, 200));
      const c = document.querySelector('#tank-chart'), p = document.createElement('div'); p.style.cssText = 'position:absolute;height:var(--stage-h)'; c.appendChild(p); const sh = p.getBoundingClientRect().height; p.remove();
      const g = c.blChart.geo, low = g.labels.filter(l => l.axis === 'y' && l.y0 > g.T + g.ph).map(l => l.t);
      const lb = Array.from(c.querySelectorAll('.chart-legend > button')), rows = new Set(lb.map(b => Math.round(b.getBoundingClientRect().top))).size, names = lb.map(b => b.textContent.trim());
      const out = { inBody: !!c.closest('.wb-stage-body'), stageH: sh, chartH: c.getBoundingClientRect().height, canvasH: c.querySelector('canvas').getBoundingClientRect().height, low: low, rows: rows, names: names, width: c.getBoundingClientRect().width }; st.remove(); document.dispatchEvent(new CustomEvent('bl:stagebudget')); return JSON.stringify(out); })()`));
    ok(!tc.inBody || (tc.canvasH > 320 && tc.chartH <= tc.stageH + 0.5), 'the tank curve at 1440 x 900 is taller than 320 px and no taller than --stage-h', JSON.stringify(tc));
    ok(tc.low.length >= 2, 'under the cap the difference panel still labels at least two ticks', JSON.stringify(tc));

    // ---- a lit plate: two series of 64 points on stage tokens, no tools, role img with its name, not a Tab stop
    const pl = J(await s.eval(`(async () => { const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:460px;height:260px'; host.className = 'screen'; document.body.appendChild(host);
      const box = document.createElement('div'); host.appendChild(box);
      const xs = Array.from({ length: 64 }, (_, i) => i * 0.5), ch = new BL.Chart(box, { plate: true, label: 'Your last run: water tank, depth dose' });
      ch.set({ x: xs, xAxis: { name: 'Depth', unit: 'cm' }, yAxis: { name: 'Dose', unit: '%' }, series: [{ name: 'Measured', y: xs.map(x => 100 * Math.exp(-0.05 * x)) }, { name: 'True dose', y: xs.map(x => 98 * Math.exp(-0.05 * x)) }] });
      const cv = ch.canvas, r = { role: cv.getAttribute('role'), name: cv.getAttribute('aria-label'), tab: cv.tabIndex, tabAttr: cv.hasAttribute('tabindex'), tools: box.querySelectorAll('.chart-tools, button').length,
        n: ch.spec.series.map(q => q.pts.length), screen: ch.screen, col2: ch.col(undefined, 1), ss4: BL.css('--ss4'), dash2: (ch.formsNow().get(ch.spec.series[1]) || {}).dash, lean: ch.geo && ch.geo.lean, table: !!box.querySelector('.chart-table-wrap') };
      ch.destroy(); host.remove(); return JSON.stringify(r); })()`));
    ok(pl.role === 'img' && pl.name === 'Your last run: water tank, depth dose', 'a plate is role img with the given name', JSON.stringify(pl));
    ok(pl.tab < 0 && !pl.tabAttr && pl.tools === 0 && !pl.table, 'a plate has no tools and is not a Tab stop', JSON.stringify(pl));
    ok(pl.n.join(',') === '64,64' && pl.screen, 'a plate draws the two series of 64 points it was handed, on stage tokens', JSON.stringify(pl));
    ok(pl.col2 === pl.ss4 && pl.dash2 && pl.dash2.length > 0 && pl.lean, 'on a plate the second series is --ss4 and dashed; the plate is lean', JSON.stringify(pl));

    // ---- lean plots, log ticks, the empty chart
    const ln = J(await s.eval(`(async () => { const mk = (w, spec) => { const b = document.createElement('div'); b.style.cssText = 'position:absolute;left:0;top:0;width:' + w + 'px'; document.body.appendChild(b); const ch = new BL.Chart(b, {}); ch.set(spec); const g = ch.geo; const r = { lean: g.lean, labels: g.labels.map(l => l.t), overlap: ${OVERLAP}(g) }; ch.destroy(); b.remove(); return r; };
      const sp = { label: 'Lean', x: { name: 'Depth', label: 'Depth', unit: 'cm' }, y: { name: 'Dose', label: 'Dose', unit: '%' }, series: [{ name: 'A', pts: [[0, 40], [1.5, 100], [30, 20]] }] };
      const narrow = mk(380, sp), wide = mk(900, sp);
      const lg = { label: 'Log', x: { name: 'x' }, y: { name: 'y', log: true }, series: [{ name: 'S', pts: Array.from({ length: 40 }, (_, i) => [i, Math.pow(10, -i / 4)]) }] };
      const b = document.createElement('div'); b.style.cssText = 'position:absolute;left:0;top:0;width:700px'; document.body.appendChild(b); const ch = new BL.Chart(b, { aspect: 0.2, minH: 140, maxH: 140 }); ch.set(lg);
      const ys = ch.geo.labels.filter(l => l.axis === 'y').map(l => (l.y0 + l.y1) / 2).sort((p, q) => p - q), gaps = ys.slice(1).map((v, i) => v - ys[i]);
      const per = ch.geo.ph / Math.log10(ch.spec.series[0].pts[0][1] / ch.spec.series[0].pts[39][1]);
      ch.destroy(); b.remove();
      const e = document.createElement('div'); e.style.cssText = 'position:absolute;left:0;top:0;width:600px;background:#000'; document.body.appendChild(e);
      const ce = new BL.Chart(e, {}); ce.set({ label: 'Nothing yet', x: { name: 'x' }, y: { name: 'y' }, series: [] });
      const cv = ce.canvas, c2 = cv.getContext('2d'), mid = c2.getImageData(Math.round(cv.width * 0.3), Math.round(cv.height * 0.45), Math.round(cv.width * 0.4), Math.round(cv.height * 0.1)).data; let ink = 0; for (let i = 3; i < mid.length; i += 4) if (mid[i] > 0) ink++;
      const ax = c2.getImageData(Math.round(ce.geo.L * (cv.width / cv.clientWidth)), Math.round(cv.height * 0.5), 2, 2).data[3];
      const er = { role: cv.getAttribute('role'), name: cv.getAttribute('aria-label'), sum: ce.sum.textContent, ink: ink, axis: ax, desc: cv.getAttribute('aria-describedby') === ce.sum.id };
      ce.showTable(true); er.table = /No data/.test(ce.tableBox.textContent); ce.destroy(); e.remove();
      return JSON.stringify({ narrow: narrow, wide: wide, gaps: gaps, per: per, empty: er }); })()`));
    ok(ln.narrow.lean && !ln.wide.lean, 'a plot narrower than 420 px is lean, a wide one is not', JSON.stringify([ln.narrow.lean, ln.wide.lean]));
    ok(ln.narrow.labels.some(t => /\u00a0cm$/.test(t)) && ln.narrow.labels.some(t => /\d%$/.test(t)) && !ln.wide.labels.some(t => /cm$/.test(t)), 'a lean plot writes the unit on the last tick of each axis', JSON.stringify(ln.narrow.labels));
    ok(ln.narrow.overlap.length === 0 && ln.wide.overlap.length === 0, 'no tick labels overlap', JSON.stringify([ln.narrow.overlap, ln.wide.overlap]));
    ok(ln.per < 40 && ln.gaps.length > 0 && Math.min.apply(null, ln.gaps) >= 24, 'log ticks: with decades under 40 px the labels skip decades and stand at least 24 px apart', JSON.stringify({ per: ln.per, gaps: ln.gaps }));
    ok(ln.empty.role === 'img' && ln.empty.name === 'Nothing yet' && ln.empty.desc && /No data yet/.test(ln.empty.sum) && ln.empty.table, 'an empty chart keeps its role, name, summary and table', JSON.stringify(ln.empty));
    ok(ln.empty.ink > 0 && ln.empty.axis > 0, 'an empty chart draws its axes and one sentence', JSON.stringify(ln.empty));

    // ---- the menu by keyboard on the stage in light: arrows move, Enter chooses, focus returns to the button; contrast
    await open('tank', 'light'); await scan();
    const mb = async () => s.eval(`(() => { const ch = document.querySelector('#tank-chart').blChart; ch.menuBtn.focus(); return true; })()`);
    const where = async () => J(await s.eval(`JSON.stringify((() => { const ch = document.querySelector('#tank-chart').blChart, a = document.activeElement; return { open: !ch.menu.hidden, onBtn: a === ch.menuBtn, item: a && a.closest('.chart-menu') ? a.textContent.trim() : null, table: !ch.tableBox.hidden }; })())`));
    await mb(); await press('Enter');
    const k1 = await where(); await press('ArrowDown'); const k2 = await where(); await press('ArrowUp'); const k3 = await where();
    const col = J(await s.eval(`JSON.stringify((() => { const a = document.activeElement, m = a.closest('.chart-menu'), cs = getComputedStyle(a); let bg = cs.backgroundColor; if (/rgba\\(0, 0, 0, 0\\)|transparent/.test(bg)) bg = getComputedStyle(m).backgroundColor; return { fg: cs.color, bg: bg, mbg: getComputedStyle(m).backgroundColor }; })())`));
    ok(k1.open && /Copy data as CSV/.test(k1.item || ''), 'Enter opens the chart menu on its first item', JSON.stringify(k1));
    ok(/Download as PNG/.test(k2.item || '') && /Copy data as CSV/.test(k3.item || ''), 'ArrowDown and ArrowUp move through it', JSON.stringify([k2, k3]));
    ok(ratio(col.fg, col.bg) >= 4.5 && ratio(col.fg, col.mbg) >= 4.5, 'on the stage in light the menu text is at least 4.5:1', JSON.stringify(col) + ' ' + ratio(col.fg, col.bg).toFixed(2));
    await press('Escape'); const k4 = await where();
    ok(!k4.open && k4.onBtn, 'Escape closes it and the focus returns to the menu button', JSON.stringify(k4));
    await press('Enter'); await press('ArrowDown'); await press('ArrowDown'); await press('Enter'); const k5 = await where();
    ok(!k5.open && k5.onBtn && k5.table, 'Enter on "Show the data as a table" shows it and the focus returns to the button', JSON.stringify(k5));
    await press('Enter'); await press('Enter'); const k6 = await where();
    ok(!k6.open && k6.onBtn, 'Copy data as CSV returns the focus to the button', JSON.stringify(k6));
    await press('Enter'); await press('ArrowDown'); await press('Enter'); await s.wait(300); const k7 = await where();
    ok(!k7.open && k7.onBtn, 'Download as PNG returns the focus to the button', JSON.stringify(k7));

    // ---- text at 150 %: tick text 18 px, no overlap on the tank and radiobiology charts
    for (const route of ['tank', 'radbio']) {
      await open(route, 'dark'); if (route === 'tank') await scan();
      await s.eval(`(() => { document.documentElement.setAttribute('data-text', '150'); return true; })()`); await s.wait(600);
      const t = J(await s.eval(`JSON.stringify(Array.from(document.querySelectorAll('#view .chart')).filter(c => c.blChart && c.blChart.geo && c.offsetWidth).map(c => ({ px: c.blChart.geo.tickPx, overlap: ${OVERLAP}(c.blChart.geo), n: c.blChart.geo.labels.length })))`));
      ok(t.length > 0 && t.every(c => Math.abs(c.px - 18) < 0.01), route + ': at data-text=150 the tick text is 18 px', JSON.stringify(t.map(c => c.px)));
      ok(t.every(c => c.overlap.length === 0 && c.n > 2), route + ': no tick labels overlap at 150 %', JSON.stringify(t.map(c => c.overlap)));
    }

    // ---- a series drawn as points only shows a marker in its legend swatch, no line (radiobiology)
    await open('radbio', 'dark');
    { const pt = J(await s.eval(`JSON.stringify((() => { const out = []; for (const c of document.querySelectorAll('#view .chart')) { const ch = c.blChart; if (!ch || !ch.spec) continue;
        for (const x of ch.spec.series) { if (!x.name) continue; const dots = (x.width !== undefined && x.width < 0.5) || !(x.pts && x.pts.length > 1); const b = Array.from(c.querySelectorAll('.chart-legend > button')).find(q => q.textContent.trim() === x.name); if (!b) continue;
          out.push({ name: x.name, dots: dots, line: !!b.querySelector('svg line'), mark: !!b.querySelector('svg path') }); } } return out; })())`));
      const d = pt.filter(q => q.dots);
      ok(d.length > 0 && d.every(q => !q.line && q.mark) && pt.filter(q => !q.dots).every(q => q.line), 'a points-only series shows its marker and no line in the legend; a line series shows its line', JSON.stringify(pt)); }
    // ---- uncert's own plotter draws its legend keys on the canvas now: each key is drawn once on a spare canvas and measured
    await open('uncert-fit', 'dark');
    { const uk = J(await s.eval(`(async () => { const P = BL.uncert.UPlot.prototype, sw = P.swatch, out = [];
        P.swatch = function (c, l, x, y) { const k = document.createElement('canvas'); k.width = 60; k.height = 40; const q = k.getContext('2d', { willReadFrequently: true }); sw.call(this, q, l, 10, 20.5); const d = q.getImageData(0, 0, 60, 40).data; let a = 60, b = -1, e = 40, f = -1;
          for (let i = 0; i < 2400; i++) if (d[4 * i + 3] > 40) { const u = i % 60, v = (i - u) / 60; a = Math.min(a, u); b = Math.max(b, u); e = Math.min(e, v); f = Math.max(f, v); }
          out.push([l.t === 'pts' ? 'pts' : 'key', b - a + 1, f - e + 1]); return sw.call(this, c, l, x, y); };
        window.dispatchEvent(new Event('resize')); for (const c of document.querySelectorAll('#view canvas')) { const st = c.parentNode; st.style.width = '96%'; } await new Promise(r => setTimeout(r, 900)); P.swatch = sw; return JSON.stringify(out); })()`));
      ok(uk.length > 0 && uk.some(q => q[0] === 'key') && uk.every(q => (q[0] === 'key' ? q[1] >= 16 && q[2] >= 3 : q[1] >= 7 && q[2] >= 7)), 'uncert-fit: every legend key of its own plotter is at least 16 x 3 px (a point key 7 x 7)', JSON.stringify(uk)); }

    // ---- forced colours: system colours, series told apart by dash or marker
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    await open('tank', 'dark'); await s.wait(300);
    const fc = J(await s.eval(`JSON.stringify((() => { const ch = document.querySelector('#tank-chart').blChart; ch.draw(); const p = document.createElement('span'); p.style.color = 'CanvasText'; document.body.appendChild(p); const ct = getComputedStyle(p).color; p.remove();
      const f = ch.formsNow(), keys = ch.spec.series.filter(x => x.pts && x.pts.length > 1).map(x => { const g = f.get(x) || {}; return (g.dash || []).join(',') + '/' + (g.marker || ''); });
      return { forced: ch.forced, col: ch.col('--s1', 0), ct: ct, keys: keys }; })())`));
    ok(fc.forced && fc.col === fc.ct, 'in forced colours the series are drawn in the system text colour', JSON.stringify(fc));
    ok(new Set(fc.keys).size === fc.keys.length, 'in forced colours every series is told apart by its dash or marker', JSON.stringify(fc.keys));
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'none' }] });

    ok(s.errors().length === 0, 'no errors in the page', s.errors().slice(0, 3).join(' | '));
    await s.close(); s = null;

    // ---- compact: the first picture of a stage is at least 240 px
    s = await realBrowser.launch({ width: 375, height: 812, dpr: 1 });
    await open('tank', 'dark');
    const cm = J(await s.eval(`(async () => { const fr = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const scr = document.createElement('div'); scr.className = 'screen'; const body = document.createElement('div'); body.className = 'wb-stage-body'; body.style.setProperty('--stage-h', '300px'); scr.appendChild(body); document.getElementById('view').prepend(scr);
      const box = document.createElement('div'); body.appendChild(box); const ch = new BL.Chart(box, { aspect: 0.3, minH: 120 });
      ch.set({ label: 'First', x: { name: 'x' }, y: { name: 'y' }, series: [{ name: 'A', pts: [[0, 1], [1, 2]] }] }); await fr();
      const r = { tier: BL.ui.tier(), h: ch.canvas.getBoundingClientRect().height }; ch.destroy(); scr.remove(); return JSON.stringify(r); })()`));
    ok(cm.tier !== 'compact' || cm.h >= 240, 'at the compact tier the first picture of a stage is at least 240 px', JSON.stringify(cm));
    ok(s.errors().length === 0, 'no errors in the page at 375 px', s.errors().slice(0, 3).join(' | '));
  } catch (e) { ok(false, 'the real-browser checks ran to the end', e && e.stack); }
  finally { if (s) await s.close(); }
}

// ------------------------------------------------------------------ the stand-in page: the line forms by rule
{
  const { boot } = await import('./dom.mjs');
  const app = boot({ quiet: true });
  const BL = app.BL, LF = BL.chartTicks.lineForms;
  const A = { name: 'A', pts: [[0, 1], [1, 2]], width: 2.6 }, B = { name: 'B', pts: [[0, 1], [1, 2]] }, C = { name: 'C', dash: [6, 4], pts: [[0, 1], [1, 2]] };
  const D = { name: 'D', pts: [[0, 1], [1, 2]] }, E = { name: 'E', dash: [2, 3], pts: [[0, 1], [1, 2]] }, bar = { name: 'bars', type: 'bars', pts: [[0, 1], [1, 2]] }, one = { name: 'one', pts: [[0, 1]] };
  const f = LF([A, B, C, D, E, bar, one], false);
  ok(f.get(A).dash.length === 0 && f.get(C).dash.join(',') === '6,4' && f.get(E).dash.join(',') === '2,3', 'the widest series with no dash is solid; the lab’s dashes stand');
  ok(f.get(B).dash.length === 4, 'a series with no dash takes a kit dash no other series has the look of', JSON.stringify(f.get(B).dash));
  ok(!!f.get(D).marker && !!f.get(C).marker && f.get(D).marker !== f.get(C).marker, 'with the kit’s dashes used up a series shares the least-used look and both take different markers', JSON.stringify([f.get(C), f.get(D)]));
  ok(!f.has(bar) && !f.has(one), 'bars and one-point series keep their own look');
  const g = LF([{ name: 'M', markers: 'square', dash: [], pts: [[0, 1], [1, 2]] }, { name: 'N', dash: [], pts: [[0, 1], [1, 2]] }], false);
  const gm = Array.from(g.values()).map(x => x.marker);
  ok(gm[0] === 'square' && gm[1] && gm[1] !== 'square', 'a lab’s own marker stands and the kit picks another', JSON.stringify(gm));
  const h = LF([A, C], true);
  ok(Array.from(h.values()).every(x => !!x.marker), 'always: every line series is marked');
  ok(app.errors.length === 0, 'no errors on the stand-in page', app.errors.join(' | '));
}

console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
