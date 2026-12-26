// The water tank's screen, in a real browser on the built page: the picture drawn true (one scale above and below
// the surface, straight edges at the true divergence, no break, the SSD's line to the pane's top edge), the run (one key that reads
// Run scan or Stop, never disabled, a progress bar, start and end said once, the focus kept, the stage's height kept), the
// prediction (a diamond on the curve before the scan, a tag with the difference after it), the trace (the datum on the picture
// within 1 px of the depth it names), the tables ("out" in words), the statement about names, a set-up change with Back, the
// display settings (motion, text size, marks) and the small windows (320 x 640, spacing of WCAG 1.4.12: nothing cut, no scroll).
//   node tools/t_v4_tank.mjs [--page <file or URL>]     (about 2 minutes; skipped with a note when there is no Edge or Chrome)
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); } };
const argv = process.argv.slice(2), pi = argv.indexOf('--page');
const page = pi >= 0 && argv[pi + 1] ? argv[pi + 1] : join(lab, 'beamline-lab.html');
let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
if (!B || (!/^https?:/i.test(page) && !existsSync(page))) { console.log('note: no Edge or Chrome (or no built page), so the tank checks were not run'); process.exit(0); }

const s = await B.launch({ width: 1440, height: 900, dpr: 1 });
// This part observes a scan in progress. Desktop systems with reduced motion finish it synchronously.
// Set the browser preference explicitly. The reduced-motion case is exercised in t_v4_tank.
await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
const J = async expr => JSON.parse(await s.eval('Promise.resolve(' + expr + ').then(v => JSON.stringify(v === undefined ? null : v))'));
const size = async (w, h) => { await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 }); await s.wait(150); };
const KEYS = { Tab: [9, 'Tab'], Enter: [13, 'Enter'], Escape: [27, 'Escape'], Home: [36, 'Home'], ArrowLeft: [37, 'ArrowLeft'], ArrowRight: [39, 'ArrowRight'] };
const press = async (k, mods = 0) => {
  const nm = KEYS[k] || [k.toUpperCase().charCodeAt(0), 'Key' + k.toUpperCase()], text = k === 'Enter' ? '\r' : k.length === 1 ? k : undefined;
  await s.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code: nm[1], windowsVirtualKeyCode: nm[0], modifiers: mods, text });
  await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: nm[1], windowsVirtualKeyCode: nm[0], modifiers: mods }); await s.wait(120);
};
const type = async t => { for (const c of t) await s.send('Input.dispatchKeyEvent', { type: 'char', text: c }); await s.wait(200); };
// a fresh store, then the route; every sentence of the one announcer is kept in window.__said
const fresh = async (route, store) => {
  await s.open(page, 'home');
  await s.eval("(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true); " + (store || '') + " BL.store.flush(); return true; })()");
  await s.open(page, route); await s.waitFor("!!document.getElementById('tank-run')", 20000); await s.wait(900);
  await s.eval("(() => { window.__said = []; const a = document.getElementById('announcer'); if (a) new MutationObserver(() => { const t = a.textContent.trim(); if (t) __said.push(t); }).observe(a, { childList: true, characterData: true, subtree: true }); return true; })()");
};
const done = () => s.waitFor('BL.tank.state.done && !BL.tank.state.running', 90000).then(() => s.wait(900));
const scan = async () => { await s.eval("(document.getElementById('tank-run').click(), true)"); await done(); };
const count = (l, re) => l.filter(t => re.test(t)).length;

try {
  // ---------------------------------------------------------------- 1. the picture is drawn true (1440 x 900)
  await fresh('tank-pdd6');
  const pic = await J(`(() => { const g = BL.tank.scene, cv = document.getElementById('tank-cv'), r = cv.getBoundingClientRect(), st = document.getElementById('tank-stage-body').getBoundingClientRect();
    const half = d => g.beamAt(d) - g.axis; return { s: g.s, surface: g.surface, y10: g.depthY(10) - g.surface, y30: g.depthY(30) - g.depthY(20), h0: half(0), h10: half(10), h30: half(30), jaw: g.jaw - g.axis, head: g.head, top: r.top - st.top, small: g.small, water: g.water, dimX: g.dimX, h: r.height }; })()`);
  ok(Math.abs(pic.y10 - 10 * pic.s) < 0.01 && Math.abs(pic.y30 - 10 * pic.s) < 0.01, 'one scale through the water', pic);
  ok(Math.abs(pic.h0 / pic.s - 5) < 1e-6 && Math.abs((pic.h10 - pic.h0) / pic.s - 0.5) < 1e-6 && Math.abs(pic.h30 / pic.h0 - 1.3) < 1e-6, 'the field is 10 cm wide at the surface, widens 0.05 cm a cm of depth and is 1.3 times as wide at 30 cm', pic);
  { const d = (pic.head - pic.surface) / pic.s; ok(Math.abs(pic.jaw / pic.s - 5 * (100 + d) / 100) < 1e-6, 'the same straight edge above the water: it starts at the jaws on the line it keeps in the water', pic); }
  ok(Math.abs(pic.top) <= 1, 'the picture reaches the pane\'s top edge', pic.top);
  ok(pic.water >= 0.55, 'the water takes most of the picture', pic.water);
  // the pixels: the beam edge at 12 heights from the jaws to the floor stands on one line; the SSD's line is unbroken from the top edge to the surface; nothing crosses the beam in air
  const px = await J(`(() => { const g = BL.tank.scene, cv = document.getElementById('tank-cv'), c = cv.getContext('2d'), k = cv.width / cv.clientWidth;
    const at = (x, y) => { const d = c.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data; return d[0] + d[1] + d[2]; };
    const edge = []; for (let i = 1; i < 13; i++) { const y = g.head + 4 + (g.depthY(32) - g.head - 6) * i / 13, d = (y - g.surface) / g.s, x = g.beamAt(d); let best = -1, bx = 0; for (let q = -6; q <= 6; q++) { const v = at(x + q, y) - (at(x + q - 2, y) + at(x + q + 2, y)) / 2; if (v > best) { best = v; bx = q; } } edge.push([Math.round(y), bx, Math.round(best)]); }
    let gaps = 0; for (let y = 1; y < g.surface - 3; y++) { let hit = false; for (let q = -1; q <= 1; q++) if (at(g.dimX + q, y) > 420) hit = true; if (!hit) gaps++; }
    let cross = 0; const x0 = g.axis + 0.42 * (g.beamAt(0) - g.axis);      // beside the resting detector, clear of the reference detector
      for (let y = Math.round(g.head) + 6; y < g.surface - 4; y++) { const v = at(x0, y); if (Math.abs(v - at(x0, y - 1)) > 40) cross++; }
    return { edge, gaps, cross }; })()`);
  ok(px.edge.every(e => Math.abs(e[1]) <= 1), 'the drawn edge follows the true line to within a pixel at 12 heights', px.edge);
  ok(px.gaps === 0, 'the line of the SSD runs unbroken from the pane\'s top edge to the surface', px.gaps);
  ok(px.cross <= 1, 'nothing crosses the beam between the head and the water', px.cross);
  const words = await J("(() => { const st = document.getElementById('tank-cv'); return { aria: st.getAttribute('aria-label'), tab: st.tabIndex, d: (document.getElementById(st.getAttribute('aria-describedby') || '') || {}).textContent || '' }; })()");
  ok(/SSD of 100\scm|SSD 100\scm/.test(words.aria + words.d) && words.tab === 0, 'the picture is focusable and its sentence names the SSD', words);

  // ---------------------------------------------------------------- 2. the run, from the keyboard
  const h0 = await J("document.getElementById('tank-stage-body').getBoundingClientRect().height");
  await s.eval("(document.getElementById('tank-run').focus(), true)"); await press('Enter'); await s.wait(1500);
  const mid = await J(`(() => { const b = document.getElementById('tank-run'), p = document.querySelector('#tank [role="progressbar"]'); return { text: b.textContent.trim(), dis: b.disabled || b.getAttribute('aria-disabled'), busy: !!document.querySelector('#tank .wb-stage[aria-busy="true"]'), bar: p && { now: +p.getAttribute('aria-valuenow'), hid: p.hidden, name: p.getAttribute('aria-label') || p.getAttribute('aria-valuetext') }, tab: (document.getElementById('tab-run') || {}).textContent, foc: document.activeElement.id }; })()`);
  ok(mid.text === 'Stop' && !mid.dis, 'while the beam is on the key reads Stop and is not disabled', mid);
  ok(mid.busy && mid.bar && !mid.bar.hid && mid.bar.now > 0, 'the stage is busy and the run line is a progress bar with a value', mid);
  ok(mid.foc === 'tank-run', 'the focus stays on the key', mid.foc);
  await done();
  const end = await J("({ said: __said, foc: document.activeElement.id || document.activeElement.tagName, h: document.getElementById('tank-stage-body').getBoundingClientRect().height, text: document.getElementById('tank-run').textContent.trim(), tiles: [...document.querySelectorAll('#tank .wb-tiles .ui-tile')].map(t => t.textContent), run: BL.store.get('lastRun', null) })");
  ok(count(end.said, /^Scan started/) === 1, '"Scan started" is said once', end.said);
  ok(count(end.said, /^Scan finished: /) === 1 && end.said.length <= 3, '"Scan finished: ..." is said once', end.said);
  ok(end.foc !== 'BODY', 'after the run the focus is not on the body', end.foc);
  ok(Math.abs(end.h - h0) <= 8, 'the stage keeps its height through a run', [h0, end.h]);
  // This scan estimates its maximum from the sampled curve. A noiseless 10 x 10 cm
  // reference scan gives 66.3421% after the beam update (continuous peak 66.2113%).
  const truth = await J('BL.tank.state.last.truthAnalysis.d10');
  ok(Number.isFinite(truth) && truth.toFixed(1) === '66.3' && end.tiles.some(t => /^Dose at 10 cm.*true\s66\.3\s?%/.test(t)) &&
    end.tiles.every(t => /true\s/.test(t)), 'every tile keeps its line with the true value', { truth, tiles: end.tiles });
  ok(end.run && end.run.id === 'tank' && end.run.series.length === 2 && end.run.lead.length === 3 && end.run.series.every(q => !q.dash), 'the run is kept for the home page: two curves in the kit\'s own forms and three figures', end.run && end.run.series.map(q => [q.name, q.dash]));
  ok(end.tiles.every(t => { const m = /([\d.]+)(?: cm| %)?true ([\d.]+)(?: cm| %)?, difference ([+−]?)([\d.]+)/.exec(t); return !m || Math.abs(Math.abs(m[1] - m[2]) - m[4]) < 1e-9; }) && end.tiles.some(t => /difference/.test(t)), 'the stated difference is that of the two numbers beside it', end.tiles);
  // a scan taken out of the log while another runs: the run goes on to its end, and the focus stays in the log or goes to the key
  await s.eval("(document.getElementById('tank-run').click(), true)"); await s.wait(1000);
  await s.eval("(() => { const b = document.getElementById('tank-del-1'); b.focus(); b.click(); return true; })()"); await s.wait(300);
  const del = await J("({ run: BL.tank.state.running, log: BL.tank.state.log.length, foc: document.activeElement.id, key: document.getElementById('tank-run').textContent.trim() })");
  await done().catch(() => {}); const del2 = await J("({ run: BL.tank.state.running, done: BL.tank.state.done, log: BL.tank.state.log.length, key: document.getElementById('tank-run').textContent.trim(), busy: !!document.querySelector('#tank .wb-stage[aria-busy=\"true\"]'), fin: __said.filter(t => /^Scan finished: /.test(t)).length })");
  ok(del.run && del.log === 0 && del.foc === 'tank-run' && del.key === 'Stop', 'a scan taken out of the log during a run leaves the run alone and the focus on the key', del);
  ok(!del2.run && del2.done && del2.log === 1 && del2.key === 'Run scan' && !del2.busy && del2.fin === 2, 'and that run ends with its result', del2);
  // the run stopped by its own key
  await s.eval("(document.getElementById('tank-run').click(), true)"); await s.wait(1200); await s.eval("(document.getElementById('tank-run').click(), true)"); await s.wait(500);
  const stop = await J("({ run: BL.tank.state.running, text: document.getElementById('tank-run').textContent.trim(), busy: !!document.querySelector('#tank .wb-stage[aria-busy=\"true\"]') })");
  ok(!stop.run && stop.text === 'Run scan' && !stop.busy, 'the same key stops the scan', stop);

  // ---------------------------------------------------------------- 3. the prediction: the diamond before, the tag after
  await fresh('tank-pdd6');
  await s.eval("(document.getElementById('tank-predict-d10-input').focus(), true)"); await type('75');
  const PRED = "(() => { const sp = document.getElementById('tank-chart').blChart.spec, p = sp.series.find(q => q.prediction), F = (sp.marks || []).map(m => m.label || ''); const T = BL.tank.predTag(), g = document.getElementById('tank-chart').blChart.geo; return { p: p && p.pts[0], size: p && p.markerSize, color: p && p.color, marks: F, tag: T && T.text, gap: T && T.box && Math.round(Math.max(T.box[0] - T.at[0], T.at[0] - T.box[2])), dy: T && T.box && Math.round(Math.abs((T.box[1] + T.box[3]) / 2 - T.at[1])), clear: T && T.box && !(g.tags || []).some(q => T.box[0] < q.x1 && q.x0 < T.box[2] && T.box[1] < q.y1 && q.y0 < T.box[3]), foc: document.activeElement.id }; })()";
  const p0 = await J(PRED); ok(p0.p && p0.p[0] === 10 && p0.p[1] === 75 && p0.size >= 7 && p0.color === '--screen-ink' && /^Your prediction 75\.0 %$/.test(p0.tag), 'the guess stands on the chart as it is typed: a large diamond in the stage\'s ink with its words beside it', p0);
  await s.eval("(document.getElementById('tank-predict-d10-lock').click(), true)"); await s.wait(300);
  await scan();
  const p1 = await J(PRED); const true10 = await J('BL.tank.state.last.analysis.d10');
  ok(p1.p && p1.p[1] === 75 && p1.color === p0.color && p1.tag === 'Your prediction 75.0 %, ' + (75 - true10).toFixed(1) + ' points above' && p1.gap >= 5 && p1.gap <= 16 && p1.dy <= 16 && p1.clear, 'after the scan the diamond stands unchanged and the tag beside it gives the difference', p1);

  // ---------------------------------------------------------------- 4. the trace: the datum on the picture, the sentence
  await s.eval("(document.getElementById('tank-chart').blChart.canvas.focus(), true)"); await press('t'); await s.wait(700); await press('Home');
  let worst = 0, sent = '', tag = '';
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 3; j++) await press('ArrowRight', 8);
    await s.wait(500);
    const t = await J(`(() => { const N = BL.trace.now(), g = BL.tank.scene, cv = document.getElementById('tank-cv').getBoundingClientRect(), L = document.querySelector('#tank-datum line'), r = L && L.getBoundingClientRect();
      return { x: N.x, y: g.depthY(N.x), at: r && r.top + r.height / 2 - cv.top, w: r && r.width, tag: (document.getElementById('tank-datum-tag') || {}).textContent, sentence: N.sentence() }; })()`);
    worst = Math.max(worst, t.at === null || !(t.w > 50) ? 99 : Math.abs(t.at - t.y)); sent = t.sentence || ''; tag = t.tag;
  }
  ok(worst <= 1, 'the datum stands within 1 px of the depth the trace names', [worst, tag]);
  ok(/cm/.test(sent) && /%/.test(sent), 'the trace\'s sentence names the depth and the dose with their units', sent);

  // ---------------------------------------------------------------- 5. the table, the statement, the headings
  const tab = await J(`(() => { const L = BL.tank.state.last, rows = [...document.querySelectorAll('#tank-analysis tbody tr')].map(r => r.textContent.replace(/\\s+/g, ' ').trim()); const N = document.getElementById('tank-notice'), t = document.getElementById('tank-notice-text'), cs = getComputedStyle(t), p = N.parentNode.getBoundingClientRect(), b = N.getBoundingClientRect(); return { rows, clamp: cs.webkitLineClamp, over: t.scrollHeight - t.clientHeight, nw: b.width, pw: p.width, vis: b.height > 0 }; })()`);
  ok(tab.rows.some(r => /Dose at 0\.5\scm depth/.test(r) && / ?out$/i.test(r)) && tab.rows.some(r => /Dose at 10\scm/.test(r) && !/out$/i.test(r)), 'a difference beyond its limit carries the word "out"; one within it does not', tab.rows);
  ok(tab.vis && tab.over <= 1 && (tab.clamp === 'none' || !tab.clamp) && tab.nw > tab.pw * 0.8, 'the statement about names is full width and never cut', tab);

  // the verdicts: an output factor half of the true one differs, in the tile as in the table; no value reads as minus zero
  const conf = c => "BL.store.set('tank', { cfg: Object.assign({}, BL.tank.DEF, " + c + ") });";
  await fresh('tank', conf("{ type: 'point' }")); await scan();
  const of = await J("({ t: document.getElementById('tank-tile-of').textContent, rows: [...document.querySelectorAll('#tank-analysis tbody tr')].map(r => r.textContent.replace(/\\s+/g, ' ').trim()) })");
  ok(/Differs/.test(of.t) && /true 0\.\d+, difference −0\.\d+/.test(of.t) && / ?out$/i.test(of.rows[0]), 'field sizes: the first read-out says how far the output factor is from the true one and that it differs, as the table does', of);
  await fresh('tank-small'); await scan();
  const neg = await J("[...document.querySelectorAll('#tank .ui-tile-value, #tank-analysis td')].map(e => e.textContent.trim()).filter(t => /^[-−+]0(\\.0+)?(?![\\d.])/.test(t) || /^-/.test(t))"); ok(!neg.length, 'no value reads as minus zero, and a minus is a true minus', neg);

  // ---------------------------------------------------------------- 5b. the words of the picture: a wide field, a water level set too high, the groups
  const PIC = "(() => { const g = BL.tank.scene, W = Object.fromEntries(g.words.map(q => [q[0], q[1]])); return { dimX: g.dimX, head: g.headBox, inset: g.insetBox, W, name: document.getElementById('tank-cv').getAttribute('aria-label') }; })()";
  const ssdOwn = g => { const k = Object.keys(g.W).find(t => /100\scm$/.test(t)); return !!k && g.W[k][2] <= g.dimX && g.dimX - g.W[k][2] < 14; };
  await fresh('tank'); const w1 = await J(PIC);
  ok(ssdOwn(w1) && w1.W.Lasers && w1.W['Reference detector'] && w1.dimX < w1.head[0] && /beam’s-eye view/.test(w1.name), 'the SSD stands at its own line, left of the head, and the lasers and the reference detector are named', w1);
  await fresh('tank', conf('{ fx: 40, fy: 40 }')); const w2 = await J(PIC);
  ok(ssdOwn(w2) && w2.dimX < w2.head[0] && w2.head[1] < w2.inset[0] && w2.W.Lasers, 'a 40 cm field: the line of the SSD and its words stay left of the head, and the head is clear of the beam\'s-eye view', w2);
  await fresh('tank', conf('{ wlevel: 1 }')); const w3 = await J("(() => { const g = BL.tank.scene, b = (g.words.find(q => /^Reference/.test(q[0])) || [])[1]; return { b, l: (g.words.find(q => q[0] === 'Lasers') || [])[1], water: g.depthY(-1), s: g.surface }; })()");
  ok(w3.b && w3.b[3] <= w3.water + 1 && w3.l && w3.l[3] <= w3.water, 'with the water 1 cm too high the names of the reference detector and the lasers stand above the water', w3);
  const grp = await J("({ scan: document.getElementById('tank-g-scan').open, sums: ['scan', 'display', 'detector', 'tank', 'ref'].map(k => document.getElementById('tank-g-' + k + '-t').getAttribute('data-sum')) })");
  ok(grp.scan && grp.sums.every(Boolean), 'the scan\'s group is open beside the stage, and every folded group says what it holds', grp);

  // ---------------------------------------------------------------- 6. a changed set-up: the choice, and Back keeps the values
  await fresh('tank-pdd6'); await scan();
  await s.eval("(() => { const i = document.getElementById('tank-fx'); i.value = '15'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()"); await s.wait(400);
  const fx = () => J('BL.tank.state.cfg.fx');
  const f0 = await fx(); await s.eval("BL.go('tank-prof6')"); await s.wait(900);
  await s.eval('(history.back(), true)'); await s.wait(1200);
  ok(f0 === 15 && (await fx()) === 15, 'Back to a changed set-up keeps the changed value', [f0, await fx()]);

  // ---------------------------------------------------------------- 7. motion off (the program's own setting): the scan ends at once, the diamond and tag stand
  await fresh('tank-pdd6', "BL.store.set('motion', 'reduce');");
  ok((await J("document.documentElement.getAttribute('data-motion')")) === 'reduce', 'the program\'s own motion setting is on');
  await s.eval("(document.getElementById('tank-predict-d10-input').focus(), true)"); await type('60'); await s.eval("(document.getElementById('tank-predict-d10-lock').click(), true)");
  const still = await J("(() => { document.getElementById('tank-run').click(); return { d: BL.tank.state.done, r: BL.tank.state.running, n: BL.tank.state.log.length }; })()"); await s.wait(700);
  const p2 = await J(PRED);
  ok(still.d && !still.r && still.n === 1, 'with motion off the result appears at once', still);
  ok(p2.p && p2.p[1] === 60 && /^Your prediction 60\.0 %, [\d.]+ points below$/.test(p2.tag), 'and the diamond and its tag simply stand there', p2);
  const said = await J('__said'); ok(count(said, /^Scan finished: /) === 1, '"Scan finished" is said once with motion off too', said);

  // ---------------------------------------------------------------- 8. text at 150 %, marks always
  await fresh('tank'); const small = await J("({ f: Math.min(...BL.tank.fonts), px: BL.ui.px(1) })");
  await fresh('tank', "BL.store.set('text', '150');"); const big = await J("({ f: Math.min(...BL.tank.fonts), px: BL.ui.px(1), sw: document.documentElement.scrollWidth - innerWidth })");
  ok(big.px === 1.5 && Math.abs(big.f / small.f - 1.5) < 0.02 && big.sw <= 0, 'at 150 % text the words on the picture are 1.5 times as tall', [small, big]);
  await fresh('tank', "BL.store.set('marks', 'always');"); await scan();
  const mk = await J("({ a: document.documentElement.getAttribute('data-marks'), f: [...document.getElementById('tank-chart').blChart.formsNow().values()].map(v => v.marker || v.mark || null) })");
  ok(mk.a === 'always' && mk.f.filter(Boolean).length >= 2, 'with chart marks set to always every curve carries a marker', mk);

  // ---------------------------------------------------------------- 9. the small windows
  const CUT = `(() => { const b = document.querySelector('#tank-pane-curve .wb-pane-box'), p = document.querySelector('#tank-pane-picture .wb-pane-box'), o = e => e && e.clientHeight ? e.scrollHeight - e.clientHeight : 0; const st = document.querySelector('#tank .wb-stage').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth - innerWidth, curve: o(b), pic: o(p), txt: [...document.querySelectorAll('#tank-status-text, #tank .ui-tile-value, #tank .ui-tile-sub, #tank-notice-text')].filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e => e.id || e.className), right: Math.round(st.right) - innerWidth, bar: (() => { const t = document.getElementById('tank-toolbar'), r = t.getBoundingClientRect(), w = document.getElementById('tank-pane-switch').getBoundingClientRect(), e = t.querySelector('.wb-toolbar-end').getBoundingClientRect(); return { over: t.scrollWidth - t.clientWidth, sw: [Math.round(w.left - r.left), Math.round(e.left - w.right)] }; })(), plot: b && b.clientHeight ? document.getElementById('tank-chart').blChart.mainH : null, eye: /beam’s-eye/.test(document.getElementById('tank-cv').getAttribute('aria-label')) === BL.tank.scene.inset, ssd: (() => { const g = BL.tank.scene, q = g.words.find(q => /100 cm$/.test(q[0])); return !!q && q[1][2] <= g.dimX && g.dimX - q[1][2] < 14; })() }; })()`;
  for (const [w, h, st, nm] of [[320, 640, '', ''], [375, 812, '', ''], [375, 812, "BL.store.set('space', 'roomy');", ' roomy'], [375, 812, 'wcag', ' with the WCAG spacing'], [375, 812, "BL.store.set('text', '150');", ' at 150 % text'], [320, 640, "BL.store.set('text', '150');", ' at 150 % text']]) {
    await size(w, h); await fresh('tank-pdd6', st === 'wcag' ? '' : st);
    if (st === 'wcag') { await s.eval("(() => { const q = document.createElement('style'); q.textContent = '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important } p { margin-bottom: 2em !important }'; document.head.appendChild(q); dispatchEvent(new Event('resize')); return true; })()"); await s.wait(500); }
    const a = await J(CUT), h1 = await J("document.getElementById('tank-stage-body').getBoundingClientRect().height"); await scan(); const b = await J(CUT), h2 = await J("document.getElementById('tank-stage-body').getBoundingClientRect().height");
    ok(a.sw <= 0 && a.pic <= 1 && b.sw <= 0 && b.curve <= 1 && !b.txt.length && b.right <= 0, w + ' x ' + h + nm + ': nothing is cut and nothing scrolls sideways, before and after a scan', [a, b]);
    ok(Math.abs(h2 - h1) <= 8, w + ' x ' + h + nm + ': the stage keeps its height', [h1, h2]);
    ok([a, b].every(q => q.bar.over <= 1 && q.bar.sw[0] >= 0 && q.bar.sw[1] >= 0), w + ' x ' + h + nm + ': no choice of the pane switch is cut and the toolbar does not scroll', [a.bar, b.bar]);
    ok(b.plot >= 240, w + ' x ' + h + nm + ': the plot is at least 240 px high', b.plot);
    ok(a.eye && a.ssd, w + ' x ' + h + nm + ': the SSD stands at its own line, and the picture\'s name says the beam\'s-eye view only when it is drawn', [a.eye, a.ssd]);
    if (await s.eval("document.getElementById('tank-toolbar').classList.contains('tank-ms-in-menu')")) { await s.eval("(document.getElementById('tank-more').click(), true)"); await s.wait(300); ok(await s.eval("(() => { const b = document.getElementById('tank-more-missions'); if (b) b.click(); return !!b; })()"), w + ' x ' + h + nm + ': Missions is in the More menu', ''); await s.wait(400); ok(await s.eval("!!document.querySelector('dialog[open], .ui-modal[open], [role=\"dialog\"]')"), 'and opens from it'); await press('Escape'); }
  }
  // the Trace button while the side view shows: the curve comes forward with the focus on it
  await size(375, 812); await fresh('tank-pdd6'); await scan(); await s.eval("(document.querySelectorAll('#tank-pane-switch button')[0].click(), true)"); await s.wait(300);
  await s.eval("(document.getElementById('tank-trace').click(), true)"); await s.wait(700);
  const tr = await J("({ open: BL.trace.now().open, curve: document.getElementById('tank-chart').getClientRects().length > 0, foc: document.activeElement === document.getElementById('tank-chart').blChart.canvas })");
  ok(tr.open && tr.curve && tr.foc, 'on a phone the Trace button brings the curve forward and puts the focus on it', tr);
  // the picture says so in words the button on screen carries
  await size(375, 812); await fresh('tank'); const hint = await J("({ p: document.getElementById('tank-probe').textContent, t: (document.getElementById('tab-run') || {}).textContent })");
  ok(/Press Run\.$/.test(hint.p) && /Run/.test(hint.t || ''), 'on a phone the line names the key of the bottom bar', hint);

  // ---------------------------------------------------------------- 10. the whole window: picture, curve and readings side by side, the strip under them
  await size(1440, 900); await fresh('tank-pdd6'); await scan();
  await s.eval("(document.getElementById('tank-expand').click(), true)"); await s.wait(500);
  await s.eval("(document.getElementById('tank-chart').blChart.canvas.focus(), true)"); await press('t'); await s.wait(500); await s.eval("(() => { const b = document.getElementById('tank-trace-table'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); return true; })()"); await s.wait(800);
  const full = await J(`(() => { const R = e => { if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }; const tb = [...document.querySelectorAll('#tank .wb-stage table, #tank .wb-stage [class*="trace"] table')].find(t => t.getBoundingClientRect().width > 60); return { a: R(document.getElementById('tank-pane-picture')), b: R(document.getElementById('tank-pane-curve')), t: R(tb && tb.parentNode), s: R(document.querySelector('#tank .wb-tiles')), H: innerHeight }; })()`);
  ok(full.a && full.b && full.t && full.s && full.a[2] <= full.b[0] + 2 && full.b[2] <= full.t[0] + 2 && full.s[1] >= full.a[3] - 2 && full.s[3] <= full.H + 2, 'in the full window the picture, the curve and the readings stand side by side with the strip under them', full);
  ok(!s.errors().length, 'no error in the page', s.errors().slice(0, 3));
} finally { await s.close(); }
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
