// The full window and the trace: #<id>-expand and the key f (the stage column fixed to the window, its own
// scroll, the shell, head, dock and analysis not displayed, said once, Escape, f and the button leave, the focus stays), the
// Controls panel of the full window (solid, 320 px, casework, contrast in the light theme), the trace by keyboard (t, 2 % steps,
// Shift, Home, End, "One point", Alt with an arrow left alone), its bar and its one sentence (500 ms after the last key, once a
// position, through #announcer only), the table (the row at the cursor marked and in view, a focused row moves the cursor), a
// lab with no chart (no button) and with no datum (no picture line), the datum (drawn over the canvas, the canvas's pixels
// untouched, the dashed line at least 3:1 against its under-line wherever it crosses the picture, the tag on a solid plate),
// Escape in the order menu, trace, full window, motion, phone and text size, the keys f and t and the single-key switch.
// Since the repair: the head kept for speech only (one h1), the toolbar's label naming the lab, --stage-h before the first run,
// the Controls panel at 768, 375 and 320 px and the focus never under it, the readings table (272 px, 408 px at 150 % text, one
// number of decimals a column, heads of at most three lines, the marked row readable in forced colours), the phone toolbar and
// the trace in view on a phone, and the guide strip of a mission in the full window (shown, its Stop by Tab, nothing pinned at
// 320 x 256).
// The tank registers a trace. This test also registers one with a datum of its own (the depth
// of the reading as a line across the water).
//   node tools/t_v4_stage.mjs          (about 90 s; needs a built page: node build.mjs; the real-browser part is skipped with a
//                                       note when there is no Edge or Chrome)
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } };
const J = s => JSON.parse(s);

let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
const page = join(lab, 'beamline-lab.html');
if (!B || !existsSync(page)) console.log('note: no Edge or Chrome (or no built page), so the checks in a real browser are skipped');
else {
  const s = await B.launch({ width: 1440, height: 900, dpr: 1 });
  const ALT = 1, CTRL = 2, SHIFT = 8;
  const press = async (k, mods = 0, gap = 150) => {
    const named = { Tab: [9, 'Tab'], Enter: [13, 'Enter'], Escape: [27, 'Escape'], ArrowDown: [40, 'ArrowDown'], ArrowUp: [38, 'ArrowUp'], ArrowRight: [39, 'ArrowRight'], ArrowLeft: [37, 'ArrowLeft'], Home: [36, 'Home'], End: [35, 'End'] };
    const nm = named[k], vk = nm ? nm[0] : k.toUpperCase().charCodeAt(0), code = nm ? nm[1] : 'Key' + k.toUpperCase();
    const text = k.length === 1 && !(mods & (CTRL | ALT)) ? k : undefined;
    await s.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code: code, windowsVirtualKeyCode: vk, modifiers: mods, text: text });
    await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: code, windowsVirtualKeyCode: vk, modifiers: mods });
    await s.wait(gap);
  };
  const size = async (w, h, mobile) => { await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!mobile }); await s.wait(500); };
  const lum = c2 => { const m2 = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(c2 || ''); if (!m2) return null; const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(+m2[1]) + 0.7152 * f(+m2[2]) + 0.0722 * f(+m2[3]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return x === null || y === null ? 0 : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const L = rgb => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]); };
  const cr = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // in the page: what was said (BL.ui.announce, wrapped), the keys pressed, and the test's own datum for the tank
  const HOOK = `(() => { if (window.__said) return true; window.__said = []; window.__keys = []; const a = BL.ui.announce;
    BL.ui.announce = function (t, o) { window.__said.push({ t: String(t), at: performance.now() }); return a.apply(this, arguments); };
    window.addEventListener('keydown', ev => window.__keys.push({ k: ev.key, alt: ev.altKey, at: performance.now(), ev: ev }), true);
    window.__budget = 0; document.addEventListener('bl:stagebudget', () => { window.__budget++; });
    return true; })()`;
  const DATUM = `(() => { const cv = document.getElementById('tank-cv'), ch = document.querySelector('#tank-chart').blChart;
    window.__datum = r => { const cw = cv.clientWidth, chh = cv.clientHeight, aw = cw - 16, ah = chh - 40, k = Math.min(aw / 92, ah / 72), ox = 8 + (aw - 92 * k) / 2, oy = 30 + (ah - 72 * k) / 2;
      const y = oy + (r.x + 31) * k; return { canvas: cv, line: [ox + 12 * k, y, ox + 80 * k, y], ring: [ox + 46 * k, y], tag: r.xText + ' ' + (r.rows[0] ? r.rows[0].yText : '') }; };
    return true; })()`;
  const said = () => s.eval('JSON.stringify(window.__said.map(q => q.t))').then(J);
  const clearSaid = () => s.eval('(window.__said.length = 0, window.__keys.length = 0, window.__budget = 0, true)');
  const scan = async () => { await s.eval("document.getElementById('tank-run').click()"); await s.waitFor("/readings in/.test((document.getElementById('tank-probe') || {}).textContent || '')", 90000).catch(() => {}); await s.wait(1200); };
  const openTank = async theme => {
    await s.open(page, 'tank'); await s.waitFor('!!document.getElementById("tank-run") && !!document.getElementById("tank-expand")', 20000);
    if (theme) await s.setTheme(theme);
    await s.wait(400); await s.eval(HOOK); await s.eval(DATUM);
  };
  const isFull = () => s.eval("document.documentElement.getAttribute('data-focus') === 'stage' && document.getElementById('tank').classList.contains('lab-focused')");
  const act = () => s.eval("(a => a ? (a.id || a.tagName.toLowerCase() + (a.className && a.className.baseVal === undefined ? '.' + String(a.className).split(' ')[0] : '')) : '')(document.activeElement)");
  const traceNow = () => s.eval('JSON.stringify((t => t ? { open: t.open, x: t.x, mode: t.mode, table: t.table } : null)(BL.trace.now()))').then(J);
  const register = datum => s.eval(`(BL.ui.workbenchNow().wb.trace({ chart: document.querySelector('#tank-chart').blChart${datum ? ', datum: window.__datum' : ''} }), true)`);
  let label0 = null;
  try {
    // ================================================================ before a scan: the tank registers its own chart and datum (section 7 has a lab with none)
    await openTank('dark');
    ok(await s.eval("!!document.getElementById('tank-trace') && BL.ui.workbenchNow().wb.traces().length === 1"), 'the tank registers its curve and has its Trace button');
    { const b = J(await s.eval(`(() => { const b = document.getElementById('tank-expand'); return JSON.stringify({ in: b && b.parentNode.id, name: b && b.getAttribute('aria-label'), pressed: b && b.getAttribute('aria-pressed'), cls: b && b.className, last: b && b.parentNode.lastElementChild.id, title: b && b.title, keys: b && b.getAttribute('aria-keyshortcuts'), label: (document.getElementById('tank-toolbar-label') || {}).textContent }); })()`));
      ok(b.in === 'tank-toolbar-end' && b.name === 'Full window' && b.pressed === 'false' && /quiet/.test(b.cls) && /\(f\)/.test(b.title) && b.keys === 'f', '#tank-expand: a quiet button named "Full window" in the end group, not pressed, its key in its title and in aria-keyshortcuts', JSON.stringify(b));
      label0 = b.label; }
    { const k = J(await s.eval(`JSON.stringify(BL.ui.keys.list().filter(r => r.id === 'stage-full' || r.id === 'stage-trace').map(r => ({ id: r.id, keys: r.keys })))`));
      ok(k.length === 2 && k.some(r => r.id === 'stage-full' && JSON.stringify(r.keys).indexOf('"f"') >= 0) && k.some(r => r.id === 'stage-trace' && JSON.stringify(r.keys).indexOf('"t"') >= 0), 'f and t are in ui.keys.list()', JSON.stringify(k)); }
    // before the first run the strip is empty: the full window gives its share (--strip-h) to the stage, and takes it back,
    // in one bl:stagebudget, when the first result lands
    // (the tank's prediction stands in the strip's place before the first run, so it is taken out first)
    await s.eval("(BL.ui.workbenchNow().wb.predictSlot(null), document.getElementById('tank-expand').focus(), true)"); await press('f'); await s.wait(400);
    { const b0 = J(await s.eval("(() => { const probe = document.createElement('div'); probe.style.height = 'var(--stage-h)'; document.getElementById('tank-stage-body').appendChild(probe); const sh = probe.getBoundingClientRect().height; probe.remove(); const ex = parseFloat(getComputedStyle(document.getElementById('tank')).getPropertyValue('--wb-extra')) || 0; return JSON.stringify({ sh: Math.round(sh), ex, bare: document.getElementById('tank').classList.contains('wb-full-bare'), stageBottom: Math.round(document.getElementById('tank-stage').getBoundingClientRect().bottom) }); })()"));
      ok(b0.bare && Math.abs(b0.sh - Math.max(240, 900 - 72 - b0.ex)) <= 1, 'full window before the first run: --stage-h leaves out the empty strip (100dvh - 72 px - what the page adds)', JSON.stringify(b0)); }
    await press('f'); await s.wait(200);
    await scan();

    // ================================================================ 1. the full window at 1440 x 900
    await s.eval("document.getElementById('tank-expand').focus()"); await clearSaid();
    await press('f'); await s.wait(300);
    const f1 = J(await s.eval(`(() => { const r = e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
      const gone = sel => Array.from(document.querySelectorAll(sel)).every(e => !e.getClientRects().length);
      const hidden = ['#side', '#shell > .top', '#tank-rail', '#tank-read-col', '#tank-about', '#tabbar', '.skip-link'];
      const focusables = Array.from(document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')).filter(e => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length && !document.getElementById('tank-main').contains(e));
      const main = document.getElementById('tank-main'), st = document.getElementById('tank-stage'), strip = document.getElementById('tank-strip');
      const probe = document.createElement('div'); probe.style.height = 'var(--stage-h)'; document.getElementById('tank-stage-body').appendChild(probe); const sh = probe.getBoundingClientRect().height; probe.remove();
      const ex = parseFloat(getComputedStyle(document.getElementById('tank')).getPropertyValue('--wb-extra')) || 0;
      // the head is kept for speech only: 1 x 1 and clipped, its h1 the one h1 in the tree, nothing in it shown or focusable;
      // the guide strip (idle here: no mission) takes no room
      const head = document.querySelector('#tank .wb-head'), hb = head.getBoundingClientRect(), hc = getComputedStyle(head);
      const spoken = e => { for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden' || p.getAttribute('aria-hidden') === 'true') return false; } return true; };
      const h1s = Array.from(document.querySelectorAll('h1')).filter(spoken).map(e => e.textContent.trim());
      const headShown = Array.from(head.querySelectorAll('*')).filter(e => e.tagName !== 'H1' && e.getClientRects().length && (e.matches('a[href], button, input, select, textarea') || e.tabIndex >= 0)).map(e => e.id || e.className);
      const guideH = Math.round(document.getElementById('tank-guide-slot').getBoundingClientRect().height);
      return JSON.stringify({ main: r(main), cs: getComputedStyle(main).position, ov: getComputedStyle(main).overflowY, gone: hidden.filter(q => !gone(q)),
        head: { w: Math.round(hb.width), h: Math.round(hb.height), clip: hc.clipPath, h1s, headShown, guideH },
        label: (document.getElementById('tank-toolbar-label') || {}).textContent, outside: focusables.map(e => e.id || e.className).slice(0, 5), stripBelow: strip.getBoundingClientRect().top >= st.getBoundingClientRect().bottom - 1, stageH: Math.round(sh), want: Math.max(240, 900 - 168 - ex), bare: document.getElementById('tank').classList.contains('wb-full-bare'), act: document.activeElement.id, pressed: document.getElementById('tank-expand').getAttribute('aria-pressed') }); })()`));
    ok(await isFull(), 'f opens the full window (html[data-focus="stage"], .lab-focused kept on the root)');
    ok(JSON.stringify(f1.main) === '[0,0,1440,900]' && f1.cs === 'fixed' && f1.ov === 'auto', 'full window: the stage column is 1440 x 900, fixed to the window, with its own scroll', JSON.stringify(f1));
    ok(f1.gone.length === 0, 'full window: sidebar, top bar, dock, analysis, about and the bottom bar are not displayed', JSON.stringify(f1.gone));
    ok(f1.head.w <= 1 && f1.head.h <= 1 && /inset\(50%\)/.test(f1.head.clip) && f1.head.headShown.length === 0 && f1.head.guideH === 0, 'full window: the head is hidden but for speech (1 x 1, clipped, nothing in it shown or focusable); an idle guide strip takes no room', JSON.stringify(f1.head));
    ok(f1.head.h1s.length === 1 && f1.head.h1s[0] === 'Water tank', 'full window: exactly one h1 stays in the accessibility tree (the lab\'s name)', JSON.stringify(f1.head.h1s));
    ok(/^Water tank( · .+)?$/.test(f1.label || ''), 'full window: the toolbar\'s label names the lab (and its set-up)', f1.label);
    ok(f1.outside.length === 0, 'full window: nothing outside the stage column can take the focus', JSON.stringify(f1.outside));
    ok(f1.stripBelow, 'full window: the strip sits under the stage');
    ok(Math.abs(f1.stageH - f1.want) <= 1 && !f1.bare, 'full window: --stage-h is 100dvh - 168 px - what the page adds (at least 240 px)', JSON.stringify([f1.stageH, f1.want]));
    ok(f1.act === 'tank-expand' && f1.pressed === 'true', 'full window: the focus stays on the button, now pressed', JSON.stringify(f1));
    { const t = await said(), b = await s.eval('window.__budget');
      ok(t.length === 1 && /full window/i.test(t[0]), 'full window: the change is said once', JSON.stringify(t));
      ok(b >= 1 && b <= 3, 'full window: the change sends bl:stagebudget (at most once a frame)', b); }
    { const fm = J(await s.eval(`(() => { const out = []; let e = document.getElementById('view'); while (e && e !== document.documentElement) { const c = getComputedStyle(e); if (c.transform !== 'none' || c.filter !== 'none' || (c.contain && c.contain !== 'none') || c.containerType !== 'normal' || c.perspective !== 'none' || c.willChange === 'transform') out.push(e.id || e.className); e = e.parentElement; } return JSON.stringify(out); })()`));
      ok(fm.length === 0, 'full window: no ancestor of #view has a transform, filter or containment', JSON.stringify(fm)); }
    // leaving: Escape, f and the button, each said once, the focus on the button
    await clearSaid(); await press('Escape'); await s.wait(200);
    ok(!(await isFull()) && (await act()) === 'tank-expand' && (await said()).length === 1, 'Escape leaves the full window, said once, the focus on the button', JSON.stringify([await act(), await said()]));
    ok((await s.eval("document.getElementById('tank-toolbar-label').textContent")) === label0, 'leaving puts the toolbar\'s label back', label0);
    await press('f'); await s.wait(150); await clearSaid(); await press('f'); await s.wait(200);
    ok(!(await isFull()) && (await act()) === 'tank-expand' && (await said()).length === 1, 'f leaves the full window', JSON.stringify(await said()));
    const y0 = await s.eval('Math.round(window.scrollY)');
    await press('f'); await s.wait(150); await s.eval("document.getElementById('tank-expand').click()"); await s.wait(200);
    ok(!(await isFull()) && (await act()) === 'tank-expand', 'the same button leaves the full window');
    ok(Math.abs((await s.eval('Math.round(window.scrollY)')) - y0) <= 1, 'leaving puts the page back where it was', y0);

    // ================================================================ 4, 5, 7. the trace by keyboard, with no datum first
    await register(false);
    ok(await s.eval("!!document.getElementById('tank-trace') && document.getElementById('tank-trace').nextElementSibling === document.getElementById('tank-expand')"), 'a lab that registers a chart gets a Trace button, before the full window button');
    await s.eval("document.getElementById('tank-expand').focus()"); await press('f'); await s.wait(200); await clearSaid();
    await press('t'); await s.wait(800);
    { const t = J(await s.eval(`JSON.stringify({ act: document.activeElement === document.querySelector('#tank-chart').blChart.canvas, bar: !!document.getElementById('tank-tracebar'), datum: !!document.querySelector('#tank .wb-datum'), pressed: document.getElementById('tank-trace').getAttribute('aria-pressed') })`));
      ok(t.act && t.bar && t.pressed === 'true', 't opens the trace: the focus is on the chart and the bar is open', JSON.stringify(t));
      ok(!t.datum, 'a chart with no datum gets the bar and the sentence without the picture line');
      const w = await said(); ok(w.length === 1 && /^Trace on\. depth /i.test(w[0]), 'opening the trace says one sentence: the reading where it starts', JSON.stringify(w)); }
    const G = J(await s.eval(`(() => { const c = document.querySelector('#tank-chart').blChart, g = c.geo; return JSON.stringify({ x0: g.x0, x1: g.x1, grid: c.cursorGrid().filter(v => v >= g.x0 - 1e-12 && v <= g.x1 + 1e-12) }); })()`));
    const span = G.x1 - G.x0, stepMax = G.grid.reduce((m, v, i) => (i ? Math.max(m, v - G.grid[i - 1]) : m), 0);
    await press('Home'); const xh = (await traceNow()).x;
    ok(Math.abs(xh - G.grid[0]) < 1e-9, 'Home goes to the first point', JSON.stringify([xh, G.grid[0]]));
    await press('ArrowRight'); const xa = (await traceNow()).x;
    ok(Math.abs((xa - xh) - 0.02 * span) <= stepMax + 1e-9 && xa > xh, 'an arrow steps 2 % of the plot width (to the nearest point)', JSON.stringify([xh, xa, span, stepMax]));
    await press('ArrowRight', SHIFT); const xs = (await traceNow()).x;
    ok(Math.abs((xs - xa) - 0.1 * span) <= stepMax + 1e-9, 'Shift with an arrow steps five times as far', JSON.stringify([xa, xs, span]));
    await press('End'); const xe = (await traceNow()).x;
    ok(Math.abs(xe - G.grid[G.grid.length - 1]) < 1e-9, 'End goes to the last point', JSON.stringify([xe]));
    await press('ArrowLeft'); const xl = (await traceNow()).x;
    ok(xl < xe, 'the left arrow steps back');
    // Alt with an arrow: no handler acts
    await s.eval('window.__keys.length = 0');
    await press('ArrowLeft', ALT); await press('ArrowRight', ALT);
    { const r = J(await s.eval(`JSON.stringify({ x: BL.trace.now().x, prevented: window.__keys.filter(q => q.alt).map(q => q.ev.defaultPrevented) })`));
      ok(Math.abs(r.x - xl) < 1e-12 && r.prevented.length === 2 && r.prevented.every(p => p === false), 'no handler acts on Alt with an arrow (the cursor stays, the browser keeps the key)', JSON.stringify(r)); }
    // "One point"
    await s.eval("document.getElementById('tank-trace-step-point').click()"); await s.eval("document.querySelector('#tank-chart').blChart.canvas.focus()");
    ok((await traceNow()).mode === 'point' && await s.eval("document.getElementById('tank-trace-step-point').getAttribute('aria-checked') === 'true'"), 'the Step switch turns to "One point"');
    await press('Home'); await press('ArrowRight'); const xp1 = (await traceNow()).x; await press('ArrowRight'); const xp2 = (await traceNow()).x;
    ok(Math.abs(xp1 - G.grid[1]) < 1e-9 && Math.abs(xp2 - G.grid[2]) < 1e-9, 'with "One point" an arrow steps one data point', JSON.stringify([xp1, xp2, G.grid.slice(0, 3)]));
    await press('ArrowRight', SHIFT); const xp7 = (await traceNow()).x;
    ok(Math.abs(xp7 - G.grid[7]) < 1e-9, 'with "One point" Shift steps five points', JSON.stringify([xp7, G.grid[7]]));
    await s.eval("document.getElementById('tank-trace-step-pct').click()"); await s.eval("document.querySelector('#tank-chart').blChart.canvas.focus()");
    // 5. the bar and the one sentence
    await s.wait(700); await clearSaid();
    await press('ArrowRight', 0, 120); await press('ArrowRight', 0, 120); await press('ArrowRight', 0, 120);
    await s.wait(1400);
    { const r = J(await s.eval(`(() => { const k = window.__keys.filter(q => q.k === 'ArrowRight'), w = window.__said; const bar = document.getElementById('tank-tracebar');
        return JSON.stringify({ n: w.length, t: w.map(q => q.t), lag: w.length && k.length ? Math.round(w[0].at - k[k.length - 1].at) : null, ann: document.getElementById('announcer').textContent,
          live: bar.querySelectorAll('[aria-live], [role="status"], [role="alert"], output').length + (bar.hasAttribute('aria-live') || /status|alert/.test(bar.getAttribute('role') || '') ? 1 : 0),
          read: Array.from(bar.querySelectorAll('.trace-s')).map(e => ({ sw: !!e.querySelector('svg'), n: (e.querySelector('.trace-n') || {}).textContent, v: (e.querySelector('.trace-v') || {}).textContent })),
          x: (bar.querySelector('.trace-x') || {}).textContent }); })()`));
      ok(r.n === 1 && r.lag >= 480 && r.lag < 900, 'one sentence is said 500 ms after the last key', JSON.stringify(r));
      ok(r.n === 1 && /^Depth [\d.]+\u00a0cm: .+ [\d.−-]+\u00a0%/.test(r.t[0]), 'the sentence gives x and each series\' value with its unit (a no-break space between; it starts with a capital)', JSON.stringify(r.t));
      ok(r.live === 0, 'no element of the trace bar has aria-live or role=status');
      ok(/^Depth\s*[\d.]+\u00a0cm$/.test(r.x) && r.read.length >= 2 && r.read.every(q => q.sw && q.n && /\d\u00a0%$/.test(q.v)), 'the bar shows x and each series\' marker, name and value with units (joined by a no-break space)', JSON.stringify(r)); }
    await s.wait(1200);
    ok((await said()).length === 1, 'the sentence is said once for a position (nothing more while the cursor stays)', JSON.stringify(await said()));
    { await clearSaid(); const x0 = (await traceNow()).x; await press('ArrowLeft', 0, 100); await press('ArrowRight', 0, 100); await s.wait(900);
      ok((await traceNow()).x === x0 && (await said()).length === 0, 'back to the position already said: nothing is said again', JSON.stringify(await said())); }
    // a pointer over the chart moves the cursor and the bar follows; when it leaves, the trace's place comes back
    // 6. the table
    await s.eval("document.getElementById('tank-trace-table').click()"); await s.wait(400);
    { const r = J(await s.eval(`(() => { const t = document.getElementById('tank-tracetable'), x = BL.trace.now().x, on = t && t.querySelector('tr.is-on'), sc = t && t.querySelector('.trace-table-scroll');
        const rows = t ? Array.from(t.querySelectorAll('tbody tr[data-x]')) : [], near = rows.reduce((b, r) => Math.abs(+r.dataset.x - x) < Math.abs(+b.dataset.x - x) ? r : b, rows[0]);
        const rb = on && on.getBoundingClientRect(), sb = sc && sc.getBoundingClientRect(), hb = t && t.querySelector('thead').getBoundingClientRect();
        return JSON.stringify({ has: !!t, on: !!on, near: on === near, cur: on && on.getAttribute('aria-current'), inView: !!(rb && rb.top >= hb.bottom - 1 && rb.bottom <= sb.bottom + 1), pressed: document.getElementById('tank-trace-table').getAttribute('aria-pressed'), w: t && Math.round(t.getBoundingClientRect().width), bw: Math.round(document.getElementById('tank-stage-body').getBoundingClientRect().width) }); })()`));
      ok(r.has && r.pressed === 'true', 'Table on: the readings table opens', JSON.stringify(r));
      ok(r.on && r.near && r.cur === 'true' && r.inView, 'Table on: the row nearest the cursor is marked and scrolled into view', JSON.stringify(r));
      ok(Math.abs(r.w - Math.min(272, 0.36 * r.bw)) <= 2 && r.w === 272, 'the readings pane keeps min(272 px x text scale, 36 %): 272 px in the full window at 1440 x 900', JSON.stringify(r)); }
    // numbers are instruments: every cell of a column ends in the same number of decimals; heads are short (at most two lines of
    // name); the full series name stays as the head's text
    { const r = J(await s.eval(`(() => { const t = document.getElementById('tank-tracetable'), rows = Array.from(t.querySelectorAll('tbody tr'));
        const dec = v => (/\\.(\\d+)$/.exec(v) || [0, ''])[1].length;
        const cols = rows[0].cells.length, bad = [];
        for (let k = 0; k < cols; k++) { const ds = new Set(rows.map(tr => tr.cells[k].textContent).filter(v => /\\d/.test(v)).map(dec)); if (ds.size !== 1) bad.push([k, Array.from(ds)]); }
        const minus = rows.some(tr => Array.from(tr.cells).some(c => /-/.test(c.textContent)));
        const heads = Array.from(t.querySelectorAll('thead th')).map(th => { const n = th.querySelector('.trace-th-n'), lh = parseFloat(getComputedStyle(n).lineHeight) || 16; return { lines: Math.round(n.getBoundingClientRect().height / lh), text: th.textContent }; });
        return JSON.stringify({ bad, minus, heads, sample: rows.slice(0, 3).map(tr => tr.textContent) }); })()`));
      ok(r.bad.length === 0 && !r.minus, 'the readings table: each column keeps one number of decimals (and the minus is U+2212)', JSON.stringify(r));
      ok(r.heads.every(q => q.lines <= 3) && r.heads.some(q => /True dose \(beam model\)/.test(q.text)), 'the readings table: heads take at most three lines (the series names are not in capitals; a short form where there is one); the full name stays as text', JSON.stringify(r.heads)); }
    // forced colours: the marked row is Highlight with HighlightText, readable
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }, { name: 'prefers-color-scheme', value: 'dark' }] }); await s.wait(200);
    { const r = J(await s.eval(`(() => { const tr = document.querySelector('#tank-tracetable tr.is-on'); return JSON.stringify(Array.from(tr.cells).map(c => { const cs = getComputedStyle(c); return [cs.color, cs.backgroundColor]; })); })()`));
      ok(r.length > 1 && r.every(p => ratio(p[0], p[1]) >= 4.5), 'forced colours: the marked row\'s text keeps at least 4.5:1 against its background', JSON.stringify(r)); }
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await s.wait(200);
    await press('End'); await s.wait(200);
    ok(await s.eval(`(() => { const t = document.getElementById('tank-tracetable'), on = t.querySelector('tr.is-on'), sc = t.querySelector('.trace-table-scroll'), rb = on.getBoundingClientRect(), sb = sc.getBoundingClientRect(); return on === t.querySelector('tbody tr:last-child') && rb.bottom <= sb.bottom + 1 && rb.top >= sb.top; })()`), 'the marked row follows the cursor and stays in view');
    { const r = J(await s.eval(`(() => { const rows = document.querySelectorAll('#tank-tracetable tbody tr[data-x]'), tr = rows[Math.floor(rows.length / 3)]; tr.focus(); const c = document.querySelector('#tank-chart').blChart;
        return JSON.stringify({ want: +tr.dataset.x, x: BL.trace.now().x, cur: c.lastCursor && c.lastCursor.x, on: tr.classList.contains('is-on'), tab: tr.tabIndex }); })()`));
      ok(Math.abs(r.x - r.want) < 1e-9 && Math.abs(r.cur - r.want) < 1e-9 && r.on && r.tab === 0, 'focusing a table row moves the cursor there (cursorTo)', JSON.stringify(r)); }
    await press('ArrowDown'); await s.wait(100);
    ok(await s.eval("document.activeElement.matches('#tank-tracetable tr.is-on') && Math.abs(+document.activeElement.dataset.x - BL.trace.now().x) < 1e-9"), 'Down in the table moves to the next row and the cursor with it');
    await s.eval("document.getElementById('tank-trace-table').click()"); await s.wait(200);
    ok(await s.eval("!document.getElementById('tank-tracetable') && document.getElementById('tank-trace-table').getAttribute('aria-pressed') === 'false'"), 'Table off: the table goes');
    await s.eval("document.getElementById('tank-trace-close').click()"); await s.wait(200);
    ok(!(await traceNow()).open && await s.eval("!document.getElementById('tank-tracebar') && !document.querySelector('#tank-chart').blChart.lastCursor"), 'Close: the bar goes and the chart\'s cursor is cleared');
    ok(await isFull(), 'closing the trace leaves the full window open');

    // ================================================================ 8. the datum
    await register(true);
    await s.eval("document.getElementById('tank-expand').focus()"); await press('t'); await s.wait(400);
    await press('Home'); await press('ArrowRight', SHIFT); await press('ArrowRight', SHIFT); await s.wait(400);
    const px0 = await s.eval("document.getElementById('tank-cv').toDataURL()");
    { const r = J(await s.eval(`(() => { const d = document.querySelector('#tank .wb-datum'), tag = document.querySelector('#tank .wb-datum-tag'), cv = document.getElementById('tank-cv');
        if (!d) return JSON.stringify({ none: true });
        const a = d.getBoundingClientRect(), c = cv.getBoundingClientRect(), u = d.querySelector('.wb-datum-under'), l = d.querySelector('.wb-datum-line'), cs = getComputedStyle(l), us = getComputedStyle(u), ts = getComputedStyle(tag);
        const pr = document.createElement('i'); pr.style.color = 'var(--screen-2)'; document.body.appendChild(pr); const s2 = getComputedStyle(pr).color; pr.remove();
        return JSON.stringify({ over: Math.abs(a.left - c.left) < 1 && Math.abs(a.top - c.top) < 1 && Math.abs(a.width - c.width) < 1 && Math.abs(a.height - c.height) < 1, child: cv.contains(d), hidden: d.getAttribute('aria-hidden'), pe: getComputedStyle(d).pointerEvents,
          line: cs.stroke, lw: cs.strokeWidth, dash: cs.strokeDasharray, under: us.stroke, uw: us.strokeWidth, tagBg: ts.backgroundColor, s2: s2, tagText: tag.textContent, tagShown: !tag.hidden && tag.getClientRects().length > 0,
          y: +l.getAttribute('y1'), x1: +l.getAttribute('x1'), x2: +l.getAttribute('x2'), ring: d.querySelector('.wb-datum-ring') ? +d.querySelector('.wb-datum-ring').getAttribute('cx') : -99, tagBox: (b => [b.left - c.left, b.right - c.left])(tag.getBoundingClientRect()), cTop: c.top, cLeft: c.left }); })()`));
      ok(!r.none && r.over && !r.child && r.hidden === 'true' && r.pe === 'none', 'the datum is drawn by the kit over the lab\'s canvas (its own layer, hidden from the tree, no pointer)', JSON.stringify(r));
      ok(/^1px$/.test(r.lw) && /^3px$/.test(r.uw) && r.dash !== 'none', 'the datum: a 1 px dashed line on a 3 px under-line', JSON.stringify(r));
      ok(ratio(r.line, r.under) >= 3, 'the datum\'s line keeps at least 3:1 against its under-line (tokens)', ratio(r.line, r.under).toFixed(2));
      ok(r.tagShown && r.tagBg === r.s2 && /rgb\(/.test(r.tagBg), 'the datum\'s tag is on solid --screen-2', JSON.stringify([r.tagBg, r.s2, r.tagText]));
      // in the pixels: wherever the line crosses the picture (the light field, the lamp, the accent), a dash against the under-line
      // the 1 px line is the row at y (a half pixel); the under-line the rows above and below; the ring and the tag are left out
      const X0 = Math.ceil(r.cLeft + r.x1), Y0 = Math.floor(r.cTop + r.y) - 2;
      const png = await s.screenshot(null, { clip: { x: X0, y: Y0, w: Math.floor(r.x2 - r.x1) - 1, h: 5 } }), P = s.pixels(png);
      const at = (x, y) => { const i = (y * P.width + x) * 4; return [P.data[i], P.data[i + 1], P.data[i + 2]]; };
      let worst = Infinity, seen = 0;
      for (let x = 0; x < P.width; x++) {
        const cx = X0 + x - r.cLeft; if (Math.abs(cx - r.ring) < 11 || (cx > r.tagBox[0] - 2 && cx < r.tagBox[1] + 2)) continue;
        const line = at(x, 2), up = at(x, 1), dn = at(x, 3); if (L(line) < 0.5) continue; seen++; worst = Math.min(worst, cr(line, up), cr(line, dn)); }
      ok(seen > 10 && worst >= 3, 'the datum: every dash keeps at least 3:1 against its under-line in the drawn pixels', JSON.stringify({ seen, worst: +worst.toFixed(2), bare: { lightfield: +cr([255, 255, 255], [255, 231, 163]).toFixed(2), lamp: +cr([255, 255, 255], [242, 183, 89]).toFixed(2) } })); }
    // forced colours: the line in CanvasText on a Canvas under-line, the tag a plate of the system's colours
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }, { name: 'prefers-color-scheme', value: 'dark' }] }); await s.wait(200);
    { const r = J(await s.eval(`(() => { const d = document.querySelector('#tank .wb-datum'), l = getComputedStyle(d.querySelector('.wb-datum-line')), u = getComputedStyle(d.querySelector('.wb-datum-under')), t = getComputedStyle(document.querySelector('#tank .wb-datum-tag')); return JSON.stringify({ line: l.stroke, under: u.stroke, tagBg: t.backgroundColor, tagInk: t.color }); })()`));
      ok(ratio(r.line, r.under) >= 3 && ratio(r.tagInk, r.tagBg) >= 4.5, 'forced colours: the datum keeps its line against its under-line and its tag readable', JSON.stringify(r)); }
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await s.wait(200);
    await press('ArrowRight', SHIFT); await s.wait(400);
    ok(await s.eval("document.getElementById('tank-cv').toDataURL()") === px0, 'the datum changes none of the canvas\'s pixels (the picture is the same with the line moved)');

    // ================================================================ 9. Escape: the chart menu, the trace, the full window, one a press
    await s.eval("document.querySelector('#tank-chart').blChart.menuBtn.click()"); await s.wait(300);
    const st9 = async () => J(await s.eval(`JSON.stringify({ menu: document.querySelector('#tank-chart').blChart.M.isOpen(), trace: BL.trace.now().open, full: document.documentElement.getAttribute('data-focus') === 'stage' })`));
    const e0 = await st9(); await press('Escape'); const e1 = await st9(); await press('Escape'); const e2 = await st9(); await press('Escape'); const e3 = await st9();
    ok(e0.menu && e0.trace && e0.full && !e1.menu && e1.trace && e1.full && !e2.trace && e2.full && !e3.full, 'Escape closes the chart menu, the trace and the full window, in that order, one a press', JSON.stringify([e0, e1, e2, e3]));

    // ================================================================ 3. Controls in the full window (light theme)
    await s.setTheme('light'); await s.eval("document.getElementById('tank-expand').focus()"); await press('f'); await s.wait(300);
    await s.eval("document.getElementById('tank-dock-open').click()"); await s.wait(300);
    { const r = J(await s.eval(`(() => { const rl = document.getElementById('tank-rail'), b = rl.getBoundingClientRect(), cs = getComputedStyle(rl);
        const texts = Array.from(rl.querySelectorAll('.wb-rail-title, .ui-label, .ui-group-title, summary, .ui-hint, label')).filter(e => e.getClientRects().length && e.textContent.trim()).slice(0, 40);
        const bgOf = e => { while (e) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\\(0, 0, 0, 0\\)|transparent/.test(c)) return c; e = e.parentElement; } return 'rgb(255,255,255)'; };
        return JSON.stringify({ left: Math.round(b.left), top: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), pos: cs.position, bg: cs.backgroundColor, op: cs.opacity, bf: cs.backdropFilter || 'none', f: cs.filter, casework: rl.classList.contains('casework'),
          pairs: texts.map(e => [getComputedStyle(e).color, bgOf(e), e.textContent.trim().slice(0, 20)]), act: document.activeElement.id, z: +cs.zIndex, mainZ: +getComputedStyle(document.getElementById('tank-main')).zIndex }); })()`));
      ok(r.left === 0 && r.top === 0 && r.w === 320 && r.h === 900 && r.pos === 'fixed' && r.z > r.mainZ, 'full window: Controls opens the dock at the left as a 320 px panel over the stage', JSON.stringify(r));
      ok(r.casework && /^rgb\(/.test(r.bg) && r.op === '1' && r.bf === 'none' && r.f === 'none', 'the Controls panel is solid casework: no blur, no translucency', JSON.stringify([r.bg, r.op, r.bf, r.f, r.casework]));
      const low = r.pairs.filter(p => ratio(p[0], p[1]) < 4.5);
      ok(r.pairs.length > 3 && low.length === 0, 'light theme: the Controls panel\'s text keeps at least 4.5:1', JSON.stringify(low.slice(0, 4)));
      ok(r.act === 'tank-rail-title', 'Controls moves the focus to the panel\'s heading', r.act); }
    await press('Tab'); await s.wait(100);
    { const r = J(await s.eval(`(() => { const a = document.activeElement, rl = document.getElementById('tank-rail'), cs = getComputedStyle(a);
        const bgOf = e => { while (e) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\\(0, 0, 0, 0\\)|transparent/.test(c)) return c; e = e.parentElement; } return 'rgb(255,255,255)'; };
        const sh = /rgb[a]?\\([^)]*\\)/g, ring = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? cs.outlineColor : ((cs.boxShadow || '').match(sh) || []).pop();
        return JSON.stringify({ in: rl.contains(a), id: a.id, ring: ring || null, bg: bgOf(rl) }); })()`));
      ok(r.in && r.ring && ratio(r.ring, r.bg) >= 3, 'light theme: the focus ring in the Controls panel keeps at least 3:1', JSON.stringify([r, r.ring && ratio(r.ring, r.bg).toFixed(2)])); }
    await press('Escape'); await s.wait(200);
    ok(await s.eval("!document.getElementById('tank-rail').classList.contains('is-full-dock') && document.documentElement.getAttribute('data-focus') === 'stage' && document.activeElement.id === 'tank-dock-open'"), 'Escape closes the Controls panel first (the full window stays), the focus back on Controls');
    await press('Escape'); await s.wait(200);
    ok(!(await isFull()), 'a second Escape leaves the full window');
    await s.setTheme('dark');
    // the panel is not modal: the focus never lands under it. Tab on from its heading: while it is open every focused control is
    // inside it; once the focus leaves it for the stage column the panel folds first (WCAG 2.4.11). Run is the toolbar's stop.
    await s.eval("document.getElementById('tank-expand').focus()"); await press('f'); await s.wait(300);
    await s.eval("(document.getElementById('tank-run').focus(), true)"); await s.wait(100);
    for (const dir of [0, SHIFT]) {
      await s.eval("document.getElementById('tank-dock-open').click()"); await s.wait(300);
      const walk = []; let hidden = 0, folded = false;
      for (let i = 0; i < 120 && !folded; i++) {
        await press('Tab', dir, 30);
        const q = J(await s.eval(`(() => { const a = document.activeElement, rl = document.getElementById('tank-rail'), open = rl.classList.contains('is-full-dock');
          const b = a.getBoundingClientRect(), p = rl.getBoundingClientRect(), under = open && !rl.contains(a) && a !== document.body && b.left < p.right - 0.5 && b.right > p.left + 0.5 && b.top < p.bottom - 0.5 && b.bottom > p.top + 0.5;
          return JSON.stringify({ id: a.id || a.tagName, inRail: rl.contains(a), open, under, inMain: document.getElementById('tank-main').contains(a) }); })()`));
        walk.push(q.id); if (q.under || (q.open && q.inMain)) hidden++; if (!q.open) folded = true;
      }
      ok(hidden === 0 && folded, 'full window, Controls open: ' + (dir ? 'Shift+' : '') + 'Tab never lands under the panel; it folds when the focus leaves it for the stage column', JSON.stringify({ hidden, folded, walk: walk.slice(-4) }));
      ok(await isFull(), 'the panel folding on a focus move leaves the full window open');
    }
    await press('Escape'); await s.wait(200);
    // accept 3 at the medium and compact tiers: the same fixed panel at the left, its heading and Close in view, its body scrolls
    for (const [w, hh] of [[768, 1024], [375, 812], [320, 640]]) {
      await size(w, hh, w < 600); await s.wait(300);
      await s.eval("document.getElementById('tank-expand').focus()"); await press('f'); await s.wait(300);
      await s.eval("document.getElementById('tank-dock-open').click()"); await s.wait(400);
      const r = J(await s.eval(`(() => { const rl = document.getElementById('tank-rail'), R = e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
        const t = document.getElementById('tank-rail-title'), c = document.getElementById('tank-dock-close'), body = rl.querySelector('.wb-rail-body'), cs = getComputedStyle(rl);
        const inView = b => b[0] >= 0 && b[1] >= 0 && b[0] + b[2] <= innerWidth && b[1] + b[3] <= innerHeight;
        return JSON.stringify({ box: R(rl), pos: cs.position, title: R(t), close: R(c), tIn: inView(R(t)), cIn: inView(R(c)), ov: getComputedStyle(body).overflowY, scrolls: body.scrollHeight > body.clientHeight, sw: document.documentElement.scrollWidth, act: document.activeElement.id, tier: document.getElementById('view').getAttribute('data-tier') }); })()`));
      ok(r.pos === 'fixed' && JSON.stringify(r.box) === JSON.stringify([0, 0, Math.min(320, w), hh]), w + ' x ' + hh + ': Controls in the full window is a fixed panel at the left, min(320 px, the window) wide, the window high', JSON.stringify(r));
      ok(r.tIn && r.cIn && r.title[2] >= 24 && r.title[3] >= 16 && r.close[2] >= 24 && r.close[3] >= 24 && r.act === 'tank-rail-title', w + ' x ' + hh + ': the panel\'s heading (with the focus) and its Close are shown and in view', JSON.stringify(r));
      ok(r.ov === 'auto' && r.sw <= w, w + ' x ' + hh + ': the panel\'s body scrolls itself; nothing is wider than the window', JSON.stringify(r));
      await s.eval("document.getElementById('tank-dock-close').click()"); await s.wait(200);
      ok(await s.eval("!document.getElementById('tank-rail').classList.contains('is-full-dock') && document.activeElement.id === 'tank-dock-open'"), w + ' x ' + hh + ': Close folds the panel, the focus back on Controls');
      await press('Escape'); await s.wait(200);
    }
    await size(1440, 900, false);

    // ================================================================ 11. the single-key switch
    await s.eval("(BL.ui.keys.single(false), document.getElementById('tank-expand').focus(), true)");
    await press('f'); await press('t');
    ok(!(await isFull()) && !(await traceNow()).open, 'with single keys off, f and t do nothing');
    await s.eval('(BL.ui.keys.single(true), true)');

    // ================================================================ 10. motion: nothing in trace or full window moves under reduced motion
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'dark' }] });
    await s.eval("document.getElementById('tank-expand').focus()"); await press('f'); await press('t'); await s.wait(300);
    { const r = J(await s.eval(`(() => { const els = [document.getElementById('tank-main'), document.getElementById('tank-tracebar'), document.querySelector('#tank .wb-datum'), document.getElementById('tank-rail'), document.getElementById('tank-expand')].filter(Boolean);
        const moving = els.filter(e => { const c = getComputedStyle(e); return c.animationName !== 'none' || c.transitionDuration.split(',').some(d => parseFloat(d) > 0); }).map(e => e.id || e.className.baseVal || e.className);
        const anims = document.getAnimations().filter(a => { const t = a.effect && a.effect.target; return t && (document.getElementById('tank-main').contains(t) || document.getElementById('tank-rail').contains(t)) && a.playState === 'running'; }).length;
        return JSON.stringify({ moving, anims }); })()`));
      ok(r.moving.length === 0 && r.anims === 0, 'under reduced motion nothing in the trace or the full window animates', JSON.stringify(r)); }
    await press('t'); await press('f');
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });

    // ================================================================ 10. text at 150 %: the bar grows and nothing is clipped
    await s.eval("(document.documentElement.setAttribute('data-text', '150'), true)"); await s.wait(300);
    await s.eval("document.getElementById('tank-expand').focus()"); await press('f'); await press('t'); await s.wait(400);
    { const r = J(await s.eval(`(() => { const bar = document.getElementById('tank-tracebar'), b = bar.getBoundingClientRect(), st = document.getElementById('tank-stage').getBoundingClientRect();
        const clipped = Array.from(bar.querySelectorAll('*')).filter(e => e.getClientRects().length && !(e instanceof SVGElement) && (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible')).map(e => e.id || e.className);
        const out = Array.from(bar.querySelectorAll('button, .trace-x, .trace-s')).filter(e => { const r = e.getBoundingClientRect(); return r.right > b.right + 1 || r.left < b.left - 1 || r.bottom > b.bottom + 1; }).map(e => e.id || e.className);
        return JSON.stringify({ h: Math.round(b.height), inside: b.left >= st.left - 1 && b.right <= st.right + 1, clipped, out, sw: bar.scrollWidth, cw: bar.clientWidth }); })()`));
      ok(r.h >= 54 && r.inside && r.clipped.length === 0 && r.out.length === 0 && r.sw <= r.cw + 1, 'at 150 % text the bar grows and nothing in it is clipped', JSON.stringify(r)); }
    await s.eval("document.getElementById('tank-trace-table').click()"); await s.wait(400);
    { const r = J(await s.eval(`JSON.stringify({ w: Math.round(document.getElementById('tank-tracetable').getBoundingClientRect().width), bw: Math.round(document.getElementById('tank-stage-body').getBoundingClientRect().width) })`));
      ok(Math.abs(r.w - Math.min(408, 0.36 * r.bw)) <= 2, 'at 150 % text the readings pane is min(272 px x 1.5, 36 %)', JSON.stringify(r)); }
    await s.eval("document.getElementById('tank-trace-table').click()"); await s.wait(200);
    await press('t'); await press('f');
    await s.eval("(document.documentElement.removeAttribute('data-text'), true)"); await s.wait(200);

    // ================================================================ 10. the phone: the bar wraps inside the stage, 36 px targets
    // (one pane at a time here: the curve is brought forward first, since t works on a chart that is shown)
    await size(375, 812, true); await s.wait(400); await s.eval("(document.querySelectorAll('#tank-pane-switch button')[1].click(), true)"); await s.wait(300);
    await s.eval("document.getElementById('tank-expand').focus()"); await press('f'); await press('t'); await s.wait(500);
    { const r = J(await s.eval(`(() => { const bar = document.getElementById('tank-tracebar'), b = bar.getBoundingClientRect(), st = document.getElementById('tank-stage').getBoundingClientRect();
        const btns = Array.from(bar.querySelectorAll('button')).filter(e => e.getClientRects().length).map(e => { const q = e.getBoundingClientRect(); return [e.id || e.textContent.trim(), Math.round(q.width), Math.round(q.height)]; });
        const tops = new Set(Array.from(bar.children).map(e => Math.round(e.getBoundingClientRect().top)));
        return JSON.stringify({ inside: b.left >= st.left - 1 && b.right <= st.right + 1 && b.right <= innerWidth, rows: tops.size, small: btns.filter(q => q[1] < 36 || q[2] < 36), sw: bar.scrollWidth, cw: bar.clientWidth, full: document.documentElement.getAttribute('data-focus') }); })()`));
      ok(r.full === 'stage' && r.inside && r.rows >= 2 && r.sw <= r.cw + 1, 'at 375 x 812 the trace bar wraps and stays inside the stage', JSON.stringify(r));
      ok(r.small.length === 0, 'at 375 x 812 every target in the trace bar is at least 36 x 36', JSON.stringify(r.small)); }
    // after t on a phone: the toolbar (the way out, Run) and the bar's reading are both in the window; the toolbar fits its row
    { const r = J(await s.eval(`(() => { const tb = document.getElementById('tank-toolbar'), rd = document.querySelector('#tank-tracebar .trace-read'), ex = document.getElementById('tank-expand');
        const R = e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; }, inW = b => b[0] >= 0 && b[1] >= 0 && b[2] <= innerWidth && b[3] <= innerHeight;
        const lamp = document.querySelector('#tank-toolbar .wb-lamp-word, #tank-toolbar .wb-status, #tank-toolbar .lamp'), end = document.getElementById('tank-toolbar-end');
        const lb = lamp && lamp.getClientRects().length ? R(lamp) : null, eb = R(end);
        return JSON.stringify({ tb: R(tb), read: R(rd), tbIn: inW(R(tb)), readIn: inW(R(rd)), cut: tb.classList.contains('is-cut'), sw: tb.scrollWidth, cw: tb.clientWidth, lamp: lb, end: eb, overlap: !!(lb && lb[2] > eb[0] + 1 && lb[0] < eb[2]), ex: [Math.round(ex.getBoundingClientRect().width), Math.round(ex.getBoundingClientRect().height)] }); })()`));
      ok(r.tbIn && r.readIn, 'at 375 x 812, after t: the toolbar and the bar\'s reading are both in the window', JSON.stringify(r));
      ok(!r.cut && r.sw <= r.cw + 1 && !r.overlap, 'at 375 x 812 in the full window the toolbar fits its row: nothing cut, the lamp word not under the end group', JSON.stringify(r));
      ok(r.ex[0] >= 36 && r.ex[1] >= 36, 'at 375 x 812 the pressed Full window button is at least 36 x 36', JSON.stringify(r.ex)); }
    await press('t'); await press('f');
    // the kit's controls sheet open on the phone, then the full window: the sheet closes first, and the full
    // window's Controls panel has one head and one Close, not the sheet's as well
    await s.eval("document.getElementById('tab-controls').click()"); await s.wait(700);
    { const before = J(await s.eval("JSON.stringify({ open: !!(BL.ui.controlsSheet && BL.ui.controlsSheet.isOpen()), sheet: document.documentElement.getAttribute('data-sheet') })"));
      await s.eval("document.getElementById('tank-expand').focus()"); await press('f'); await s.wait(500);
      const r = J(await s.eval(`(() => { const rail = document.querySelector('#tank .wb-rail');
        return JSON.stringify({ full: document.documentElement.getAttribute('data-focus'), open: BL.ui.controlsSheet.isOpen(), sheet: document.documentElement.getAttribute('data-sheet'), sheetRail: rail.classList.contains('is-sheet') }); })()`));
      ok(before.open && before.sheet === 'controls' && r.full === 'stage' && !r.open && r.sheet === null && !r.sheetRail, 'at 375 x 812 the full window closes the kit\'s open controls sheet first', JSON.stringify([before, r]));
      await s.eval("document.getElementById('tank-dock-open').click()"); await s.wait(500);
      const q = J(await s.eval(`(() => { const rail = document.querySelector('#tank .wb-rail'), vis = e => e.getClientRects().length > 0;
        return JSON.stringify({ dock: rail.classList.contains('is-full-dock'), closes: Array.from(rail.querySelectorAll('button')).filter(b => vis(b) && /^Close/.test(b.getAttribute('aria-label') || b.textContent.trim())).map(b => b.id), sheetActs: Array.from(rail.querySelectorAll('.sheet-acts, .sheet-grip, .sheet-fold')).filter(vis).length }); })()`));
      ok(q.dock && q.closes.length === 1 && q.sheetActs === 0, 'at 375 x 812 the full window\'s Controls panel, opened after the sheet, has one Close and none of the sheet\'s tools', JSON.stringify(q));
      await s.eval("document.getElementById('tank-dock-open').click()"); await s.wait(300);
      await s.eval("document.getElementById('tank-expand').focus()"); await press('f'); await s.wait(300); }

    // ================================================================ 2. 320 x 256 (400 % zoom): the stage column scrolls itself
    // (under 480 px of height the fixed box that scrolls is the workbench root, so a mission's guide strip scrolls with the stage
    // column; SC finds the box: #tank-main where it is fixed, else the root)
    const SC = "(m => getComputedStyle(m).position === 'fixed' ? m : m.closest('.wb'))(document.getElementById('tank-main'))";
    await size(320, 256, false); await s.wait(400);
    // (the phone check brought the curve forward: back to the picture)
    await s.eval("(document.querySelectorAll('#tank-pane-switch button')[0].click(), true)"); await s.wait(300);
    // (the tank's prediction stands in the strip's place before the first run, so it is taken out first)
    await s.eval("(BL.ui.workbenchNow().wb.predictSlot(null), document.getElementById('tank-expand').focus(), true)"); await press('f'); await s.wait(400);
    { const r = J(await s.eval(`(() => { const m = ${SC}, cv = document.getElementById('tank-cv'), col = document.getElementById('tank-main');
        // pinned: fixed, or sticky against the window or the stage column (sticky inside the toolbar's own sideways scroll is not)
        const scroller = e => { let p = e.parentElement; while (p && p !== m) { const c = getComputedStyle(p); if (/auto|scroll|hidden/.test(c.overflowX + c.overflowY)) return p; p = p.parentElement; } return m; };
        const pinned = Array.from(m.querySelectorAll('*')).filter(e => { const p = getComputedStyle(e).position; return e.getClientRects().length && (p === 'fixed' || (p === 'sticky' && scroller(e) === m)); }).map(e => e.id || e.className);
        return JSON.stringify({ scrolls: m.scrollHeight > m.clientHeight + 10, ov: getComputedStyle(m).overflowY, col: m.contains(col), pic: Math.round(cv.getBoundingClientRect().height), pinned, w: Math.round(m.getBoundingClientRect().width), h: Math.round(m.getBoundingClientRect().height) }); })()`));
      ok(r.scrolls && r.ov === 'auto' && r.col && r.w === 320 && r.h === 256, '320 x 256: the stage column fills the window and scrolls itself (in a fixed box of the window)', JSON.stringify(r));
      ok(r.pic >= 240, '320 x 256: the picture keeps at least 240 px of height', r.pic);
      ok(r.pinned.length === 0, '320 x 256: nothing in the full window is pinned', JSON.stringify(r.pinned)); }
    { // Tab from the top of the stage column: the toolbar, the strip and the way out all come, and each is scrolled into view
      await s.eval("(" + SC + ".scrollTop = 0, document.getElementById('tank-toolbar').querySelector('[tabindex=\"0\"], button:not([tabindex])').focus(), true)");
      const seen = new Set(); let inView = true, stripSeen = false;
      for (let i = 0; i < 80; i++) {
        const r = J(await s.eval(`(() => { const a = document.activeElement, m = document.getElementById('tank-main'), b = a.getBoundingClientRect(); return JSON.stringify({ id: a.id, tb: !!a.closest('#tank-toolbar'), strip: !!a.closest('#tank-strip'), inMain: m.contains(a), vis: b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth }); })()`));
        if (!r.inMain) break;
        seen.add(r.id); if (r.strip) stripSeen = true; if (!r.vis) inView = false;
        await press('Tab', 0, 60);
      }
      const stripFocusable = await s.eval("Array.from(document.querySelectorAll('#tank-strip a[href], #tank-strip button, #tank-strip [tabindex]')).some(e => e.tabIndex >= 0 && e.getClientRects().length)");
      ok(Array.from(seen).some(id => /^tank-(run|expand|stop)$/.test(id)), '320 x 256: Tab reaches the toolbar (one stop)', JSON.stringify(Array.from(seen).slice(0, 12)));
      // the way out stands in the toolbar (a pressed tool never folds): Tab to the toolbar, then its arrow keys
      await s.eval("document.getElementById('tank-toolbar').querySelector('[tabindex=\"0\"]').focus()");
      let way = false; await press('End', 0, 80); for (let i = 0; i < 20 && !way; i++) { way = (await act()) === 'tank-expand'; if (!way) await press('ArrowLeft', 0, 80); }
      const wv = J(await s.eval("(b => JSON.stringify({ l: b.left, r: b.right, t: b.top, bt: b.bottom }))(document.getElementById('tank-expand').getBoundingClientRect())"));
      ok(way && wv.l >= 0 && wv.r <= 320 && wv.t >= 0 && wv.bt <= 256, '320 x 256: the way out is reached from the toolbar\'s Tab stop and is in view', JSON.stringify([way, wv]));
      ok(!stripFocusable || stripSeen, '320 x 256: Tab reaches the strip', JSON.stringify({ stripFocusable, stripSeen }));
      ok(inView, '320 x 256: each control the focus reaches is scrolled into view');
      const sv = J(await s.eval(`(() => { const m = ${SC}, st = document.getElementById('tank-strip'); m.scrollTop = m.scrollHeight; const b = st.getBoundingClientRect(); return JSON.stringify({ top: Math.round(b.top), bottom: Math.round(b.bottom), h: innerHeight }); })()`));
      ok(sv.top < sv.h && sv.bottom > 0, '320 x 256: scrolling the stage column brings the strip into view', JSON.stringify(sv)); }
    await s.eval("document.getElementById('tank-expand').focus()"); await press('f');
    await size(1440, 900, false);

    // ================================================================ the guide strip stays in the full window (a mission)
    await s.eval("document.getElementById('tank-missions-btn').click()"); await s.wait(500);
    const go = await s.eval("(b => b ? (b.click(), true) : false)(document.querySelector('[id^=\"tank-missions-go-\"]'))"); await s.wait(1200);
    if (!go) ok(false, 'a mission can be started on the tank (its button)');
    else {
      // starting a mission opens its sheet (a dialog): Escape closes it, then the full window opens
      if (await s.eval("!!document.querySelector('dialog[open]')")) { await press('Escape'); await s.wait(300); }
      ok(await s.eval("!document.querySelector('dialog[open]')"), 'the mission\'s sheet closes with Escape');
      await s.eval("document.getElementById('tank-expand').click()"); await s.wait(500);
      const r = J(await s.eval(`(() => { const g = document.getElementById('tank-guide-slot'), gb = g.getBoundingClientRect(), m = document.getElementById('tank-main').getBoundingClientRect();
        const stop = Array.from(g.querySelectorAll('button')).find(b => /stop/i.test(b.textContent + ' ' + (b.getAttribute('aria-label') || '')));
        return JSON.stringify({ gh: Math.round(gb.height), gt: Math.round(gb.top), mt: Math.round(m.top), mh: Math.round(m.height), stop: stop ? stop.id || 'yes' : null, stopShown: !!(stop && stop.getClientRects().length), text: g.textContent.trim().slice(0, 50) }); })()`));
      ok(r.gh > 20 && r.gt === 0 && Math.abs(r.mt - r.gh) <= 1 && Math.abs(r.mh - (900 - r.gh)) <= 1 && r.stopShown, 'full window during a mission: the guide strip stays at the top with its Stop, the stage column under it', JSON.stringify(r));
      // its Stop is reached by Tab (Shift+Tab back from the toolbar's stop)
      await s.eval("Array.from(document.querySelectorAll('#tank-toolbar button, #tank-toolbar [tabindex]')).find(e => e.tabIndex === 0 && e.getClientRects().length).focus()");
      let inGuide = false; for (let i = 0; i < 12 && !inGuide; i++) { await press('Tab', SHIFT, 60); inGuide = await s.eval("document.getElementById('tank-guide-slot').contains(document.activeElement)"); }
      let stopHit = false; for (let i = 0; i < 12 && inGuide && !stopHit; i++) { stopHit = await s.eval("(a => /stop/i.test(a.textContent + ' ' + (a.getAttribute('aria-label') || '')))(document.activeElement)"); if (!stopHit) await press('Tab', SHIFT, 60); }
      ok(inGuide && stopHit, 'full window during a mission: the guide strip\'s Stop is reached by Tab', JSON.stringify({ inGuide, stopHit, act: await act() }));
      // at 320 x 256 nothing is pinned: the guide strip scrolls away with the stage column
      await size(320, 256, false); await s.wait(400);
      { const r = J(await s.eval(`(() => { const g = document.getElementById('tank-guide-slot'), sc = ${SC}; const t0 = g.getBoundingClientRect().top; sc.scrollTop = 200; const t1 = g.getBoundingClientRect().top; sc.scrollTop = 0; return JSON.stringify({ pos: getComputedStyle(g).position, inSc: sc.contains(g), t0: Math.round(t0), t1: Math.round(t1), shown: g.getBoundingClientRect().height > 20 }); })()`));
        ok(r.pos === 'static' && r.inSc && r.shown && r.t1 < r.t0, '320 x 256 during a mission: the guide strip is shown and scrolls with the stage column (nothing pinned)', JSON.stringify(r)); }
      await size(1440, 900, false);
      await s.eval("document.getElementById('tank-expand').click()"); await s.wait(200);
    }

    // 7. The SAR model is traceable. The treatment room diagram has no chart.
    const traceState = async route => {
      await s.open(page, route); await s.waitFor("!!document.querySelector('#view .wb-toolbar-end')", 20000); await s.wait(400);
      return J(await s.eval(`(() => {
        const I = BL.ui.workbenchNow(), id = I && I.wbId, charts = I ? I.wb.traces() : [];
        return JSON.stringify({ id, trace: !!document.getElementById(id + '-trace'), expand: !!document.getElementById(id + '-expand'),
          traces: charts.length, label: charts[0]?.chart?.canvas?.getAttribute('aria-label') });
      })()`));
    };
    { const sar = await traceState('imaging-safety');
      ok(sar.id === 'imaging' && sar.expand && sar.trace && sar.traces === 1 && /SAR.*flip angle/i.test(sar.label),
        'imaging-safety: full window and Trace are available for the SAR curve', JSON.stringify(sar));
      const room = await traceState('machines-room');
      ok(room.id === 'machines' && room.expand && !room.trace && room.traces === 0,
        'machines-room: full window and no Trace button for the diagram without a chart', JSON.stringify(room));
      // a stage section that is not shown (here it is hidden by hand): f opens no full window
      await s.open(page, 'detectors'); await s.waitFor("!!document.querySelector('#view .wrap.wb')", 20000); await s.wait(400);
      await s.eval("(() => { for (const e of document.querySelectorAll('#view .wb-stage')) e.style.display = 'none'; return true; })()"); await s.wait(200);
      await s.eval("(document.activeElement && document.activeElement.blur && document.activeElement.blur(), document.body.focus(), true)"); await press('f'); await s.wait(200);
      ok(await s.eval("!document.documentElement.hasAttribute('data-focus') && !BL.ui.fullWindow()"), 'a lab whose stage section is not shown has no full window (f does nothing)'); }
    ok(s.errors().length === 0, 'no errors in the page', JSON.stringify(s.errors().slice(0, 3)));
  } catch (e) { bad++; n++; console.log('FAIL  the browser checks stopped: ' + (e && e.message ? e.message : e)); }
  finally { await s.close(); }
}
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
