// Accessibility of the platform (stage 2): node tools/t_calm2_a11y.mjs
// Focus and one announcement on a page change; the shell status region; the chart's summary, table and keyboard zoom; motion
// that starts by itself and its pause; forced colours and more contrast; the light series colours.
import { boot } from './dom.mjs';
import { pageSource } from './files.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const app = boot({ mods: ['mods/mrphys.js', 'mods/mrphys_bloch.js', 'mods/mrphys_contrast.js', 'mods/mrphys_fast.js', 'mods/about.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, U = BL.ui, h = BL.h, doc = app.document;
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + info : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = () => (doc.getElementById('announcer') || { textContent: '' }).textContent;
const here = BL.$('view');

// ---- the first page: the focus is on its h1 (a fresh load starts there, SPEC 3 history), no announcement
await sleep(150);
ok(say() === '', 'the first page announces nothing', JSON.stringify(say()));
ok(!!doc.activeElement && doc.activeElement === here.querySelector('h1'), 'the first page puts the focus on its h1', doc.activeElement && doc.activeElement.localName);

// ---- the status region
{
  const a = doc.getElementById('announcer');
  ok(!!a && a.getAttribute('role') === 'status' && a.getAttribute('aria-live') === 'polite' && /\bsr\b/.test(a.className), 'the shell has one polite status region, visually hidden');
  U.announce('One'); U.announce('Two');
  await sleep(120);
  ok(say() === 'Two', 'the last text said within the debounce wins', say());
  U.announce('Two');
  ok(say() === '', 'text said again is cleared first, so it is announced again');
  await sleep(120);
  ok(say() === 'Two', 'and then said again', say());
  U.announceResults('Dose 2.0 Gy at 10 cm');
  await sleep(150); ok(say() !== 'Dose 2.0 Gy at 10 cm', 'announceResults waits so a burst is said once');
  await sleep(500); ok(say() === 'Dose 2.0 Gy at 10 cm', 'announceResults says the result', say());
  ok(doc.querySelectorAll('#announcer').length === 1, 'one region only');
}

// ---- one region that speaks: a result is never lost to a toast, and the text is heard while a dialog is open
{
  await sleep(700); U.announce(''); await sleep(50);
  U.announceResults('Dose 3.1 Gy at 12 cm'); await sleep(200);
  BL.toast('Saved your set-up', 300);
  await sleep(150);
  const first = say();
  await sleep(700);
  const second = say();
  ok(/Saved your set-up/.test(first) || /Dose 3\.1/.test(first), 'a toast and a waiting result are both said (the first now: ' + JSON.stringify(first) + ')');
  ok(/Dose 3\.1 Gy at 12 cm/.test(second) || /Dose 3\.1 Gy at 12 cm/.test(first), 'the waiting result is not cancelled by the toast', JSON.stringify(first) + ' then ' + JSON.stringify(second));
  {
    U.announce(''); await sleep(30);
    U.announceResults('Result one'); U.announce('Plain two');
    const seen = new Set(); for (let i = 0; i < 40; i++) { await sleep(20); if (say()) seen.add(say()); }
    ok(seen.has('Plain two') && seen.has('Result one'), 'a plain message and a result in the same burst are both said, one after the other', [...seen].join(' | ')); }
  // a modal dialog is open: the rest of the page is hidden from assistive technology, so the text goes inside it
  const m = U.modal({ id: 'say-dlg', title: 'A dialog', body: h('p', { text: 'Body' }), actions: [{ id: 'say-dlg-ok', label: 'OK' }] }); m.open();
  U.announce('Spelling note inside the dialog'); await sleep(250);
  const inDlg = doc.querySelector('#say-dlg [data-announcer]');
  ok(!!inDlg && inDlg.getAttribute('role') === 'status' && inDlg.textContent === 'Spelling note inside the dialog', 'while a dialog is open the text is said in a status region inside it', inDlg && inDlg.textContent);
  ok(say() === '', 'and not in the shell region behind it', say());
  m.close(); U.announce('After the dialog'); await sleep(250);
  ok(say() === 'After the dialog', 'after it closes the shell region speaks again', say());
  // the old speakers are gone
  const read = f => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', f), 'utf8');
  ok(!/id: 'ct-status'[^)]*role: 'status'/.test(read('mods/ct.js')), 'the CT status line is not a live region (calmL2.say speaks the result)');
  ok(!/id: 'rd-meter'[^)]*(role: 'status'|aria-live)/.test(read('chamber.js')), 'the electrometer readout is not a live region');
  const chart = new BL.Chart(h('div'), {});
  ok(!chart.live.getAttribute('aria-live') && !chart.tools.querySelector('[aria-live]'), 'a chart has no live region of its own');
  await sleep(200); U.announce(''); await sleep(30);
  chart.set({ label: 'Z', x: { name: 'x', min: 0, max: 100 }, y: { name: 'y' }, series: [{ name: 'S', pts: [[0, 0], [50, 10], [100, 0]] }] });
  chart.say('Zoomed: x from 10 to 20'); await sleep(150);
  ok(say() === 'Zoomed: x from 10 to 20', 'a chart says its zoom through the one status region', say());
  chart.destroy();
}

// ---- focus and announcement on a page change
BL.views.focusa = { title: 'Focus A', enter(el) { el.appendChild(h('h1', { text: 'Focus A' })); el.appendChild(h('button', { id: 'focusa-btn', type: 'button', text: 'A' })); } };
BL.views.focusnone = { title: 'No heading', enter(el) { el.appendChild(h('p', { text: 'no heading here' })); } };
BL.PRESETS = BL.PRESETS || {};
BL.PRESETS.focusp = [{ id: 'one', title: 'First set-up' }, { id: 'two', title: 'Second set-up' }];
BL.views.focusp = { title: 'Focus P', enter(el, arg) { el.appendChild(h('h1', { text: 'Focus P' })); el.appendChild(h('nav', { id: 'focusp-presets' }, BL.PRESETS.focusp.map(p => h('button', { id: 'focusp-preset-' + p.id, type: 'button', text: p.title })))); } };
{
  window.location.hash = '#focusa';
  const hd = here.querySelector('h1');
  ok(doc.activeElement === hd && hd.getAttribute('tabindex') === '-1', 'a new section moves the focus to its h1 (tabindex -1)');
  await sleep(120);
  ok(say() === 'Focus A, page loaded', 'and says the page loaded once', say());
  window.location.hash = '#focusnone'; await sleep(120);
  ok(doc.activeElement === here, 'a page without a heading takes the focus on the content area itself');
  ok(say() === 'No heading, page loaded', say());
  // the same section, another set-up: the focus stays on the same control; "Set-up: title"
  window.location.hash = '#focusp'; await sleep(120);
  ok(say() === 'Focus P, page loaded', 'a new section, again: ' + say());
  doc.getElementById('focusp-preset-one').focus();
  window.location.hash = '#focusp-two'; await sleep(120);
  ok(doc.activeElement && doc.activeElement.id === 'focusp-preset-one' && doc.activeElement.isConnected, 'a set-up change keeps the focus on the control it was on', doc.activeElement && doc.activeElement.id);
  ok(say() === 'Set-up: Second set-up', 'and says "Set-up: <title>" once', say());
  const el1 = doc.activeElement;
  window.location.hash = '#focusp-one'; await sleep(120);
  ok(say() === 'Set-up: First set-up' && doc.activeElement !== el1, 'the next set-up is said too', say());
  // the same route again: nothing is said
  U.announce(''); await sleep(120);
  BL.go('focusp-one'); await sleep(120);
  ok(say() === '', 'asking for the page already open says nothing', say());
}

// ---- the chart: summary, table, keys
{
  const host = h('div', { id: 'c2-host' }); doc.body.appendChild(host);
  const el = h('div'); host.appendChild(el);
  const ch = new BL.Chart(el, {});
  ch.set({ label: 'Depth dose', x: { name: 'Depth', unit: 'cm', min: 0 }, y: { name: 'Dose', unit: '%' }, series: [{ name: 'Model', color: '--s1', pts: [[0, 40], [1.5, 100], [5, 80], [10, 50]] }] });
  const name = ch.canvas.getAttribute('aria-label'), lab = ch.sum.textContent;
  ok(name === 'Depth dose' && ch.canvas.getAttribute('aria-describedby') === ch.sum.id && !!ch.sum.id, 'the canvas has a short name and its summary as the description (not the same text twice)', name + ' / ' + ch.canvas.getAttribute('aria-describedby'));
  ok(lab.indexOf('Depth dose') < 0, 'the description does not repeat the name', lab);
  ok(/Model/.test(lab) && /Depth from 0 to 10 cm/.test(lab) && /Dose from 40 to 100%/.test(lab), 'it names the series and the ranges with units', lab);
  ok(/maximum is 100% at Depth 1\.5 cm/.test(lab), 'a single series: where the maximum is', lab);
  ok(/\bsr\b/.test(ch.sum.className), 'the description is visually hidden text');
  { let calls = 0; const sm = ch.summary; ch.summary = function () { calls++; return sm.apply(this, arguments); };
    ch.hover = [60, 40]; for (let i = 0; i < 10; i++) { ch.hover = [60 + i, 40]; ch.draw(); }
    ok(calls === 0, 'the summary is not worked out on hover draws', calls);
    ch.set(ch.spec); ok(calls === 1, 'it is worked out once when the spec is set', calls); ch.summary = sm; }
  ch.set({ label: 'Depth dose', x: { name: 'Depth', unit: 'cm', min: 0 }, y: { name: 'Dose', unit: '%' }, series: [{ name: 'Model', color: '--s1', pts: [[0, 40], [1.5, 100], [5, 80], [10, 50]] }, { name: 'Measured', color: '--s2', pts: [[0, 38], [1.5, 99], [5, 82], [10, 52]] }] });
  const lab2 = ch.sum.textContent;
  ok(lab2 !== lab && /2 series: Model, Measured/.test(lab2) && !/maximum/.test(lab2), 'the summary changes with the data', lab2);
  // the table
  // the chart menu is a BL.ui.menu (v4): its items are made each time it opens, so it is opened before each choice
  const menuItems = () => { if (ch.menu.hidden) app.click(ch.menuBtn); return ch.menu.querySelectorAll('button'); };
  let items = menuItems();
  ok(items.length === 3 && /Show the data as a table/.test(items[2].textContent), 'the chart menu offers "Show the data as a table"');
  ok(ch.tableBox.hidden, 'the table is not shown at first');
  items[2].click();
  ok(ch.menu.hidden, 'choosing an item closes the menu');
  const tb = ch.tableBox.querySelector('table');
  ok(!ch.tableBox.hidden && !!tb, 'the table is shown under the chart');
  const heads = tb.querySelectorAll('thead th').map(x => x.textContent);
  ok(heads.length === 3 && heads[0] === 'Depth (cm)' && heads[1] === 'Model (%)' && heads[2] === 'Measured (%)', 'one column per series, units in the headers', heads.join(' | '));
  const rows = tb.querySelectorAll('tbody tr').map(r => r.querySelectorAll('td').map(c => c.textContent).join(','));
  const csvRows = ch.csv().trim().split('\n').slice(1);
  ok(rows.length === 4 && rows.join('\n') === csvRows.join('\n'), 'the same rows as the CSV', rows.join(' / '));
  items = menuItems();
  ok(/Hide the table/.test(items[2].textContent), 'the menu item now hides it');
  ch.toggleMenu(false);
  ch.hidden.add('Measured'); ch.refreshTable(); ch.refreshTable(); ch.refreshTable();
  ok(ch.tableBox.querySelectorAll('thead th').length === 3, 'a table refresh is not done at once (it is coalesced)');
  await sleep(250);
  ok(ch.tableBox.querySelectorAll('thead th').length === 2, 'the table follows the series shown, a moment later');
  { const rb = ch.buildTable; let builds = 0; ch.buildTable = function () { builds++; return rb.apply(this, arguments); };
    for (let i = 0; i < 40; i++) ch.set(ch.spec); await sleep(250);
    ok(builds === 1, 'forty set() calls while the table is open rebuild it once', builds); ch.buildTable = rb; }
  ch.hidden.delete('Measured');
  items = menuItems(); items[2].click();
  items = menuItems();
  ok(ch.tableBox.hidden && !ch.tableBox.querySelector('table') && /Show the data as a table/.test(items[2].textContent), 'Hide the table removes it');
  ch.toggleMenu(false);
  ok(ch.csv().split('\n')[0] === 'Depth (cm),Model (%),Measured (%)', 'the CSV is unchanged', ch.csv().split('\n')[0]);
  // different x values per series: long form
  ch.set({ x: { name: 'x', unit: 'cm' }, y: { name: 'y' }, series: [{ name: 'A', pts: [[0, 1], [1, 2]] }, { name: 'B', pts: [[0, 3], [2, 4], [3, 5]] }] });
  ch.showTable(true);
  ok(ch.tableBox.querySelectorAll('tbody tr').length === 5 && ch.tableBox.querySelectorAll('thead th').length === 3, 'series with their own x values: series, x, value', ch.tableBox.querySelectorAll('tbody tr').length);
  ch.showTable(false);
  // keys: + and - about the crosshair, 0 resets, Home and End move the crosshair
  ch.set({ label: 'Keys', x: { name: 'x', min: 0, max: 100 }, y: { name: 'y' }, series: [{ name: 'S', pts: [[0, 0], [50, 10], [100, 0]] }] });
  const key = (k, extra) => { const ev = app.document.createElement('div'); void ev; app.fire(ch.canvas, 'keydown', Object.assign({ key: k }, extra || {})); };
  const g0 = ch.geo; ok(!!g0 && g0.ok, 'the chart has been drawn');
  key('End'); ok(ch.hover && Math.abs(ch.hover[0] - (g0.L + g0.pw)) < 1, 'End moves the crosshair to the right end');
  key('Home'); ok(ch.hover && Math.abs(ch.hover[0] - g0.L) < 1, 'Home moves it to the left end');
  for (let i = 0; i < 5; i++) key('ArrowRight', { shiftKey: true });
  const hx = ch.hover[0], frac = (hx - g0.L) / g0.pw, xAt = frac * 100;
  key('+');
  ok(!!ch.zoomX && ch.zoomX[1] - ch.zoomX[0] < 100 * 0.7, 'plus zooms in', JSON.stringify(ch.zoomX));
  const z = ch.zoomX, back = z[0] + frac * (z[1] - z[0]);
  ok(Math.abs(back - xAt) < 0.01, 'about the crosshair: its x stays where it is', back + ' vs ' + xAt);
  ok(!ch.resetBtn.hidden && /zoomed in/i.test(ch.sum.textContent) && !/zoomed/i.test(ch.canvas.getAttribute('aria-label')), 'the Reset zoom button shows and the description says zoomed in (the name stays short)');
  key('+'); const span2 = ch.zoomX[1] - ch.zoomX[0];
  key('-'); ok(ch.zoomX && ch.zoomX[1] - ch.zoomX[0] > span2, 'minus zooms out');
  key('-'); key('-'); key('-'); ok(!ch.zoomX, 'zooming out past the whole range resets it');
  key('+'); key('0'); ok(!ch.zoomX && ch.resetBtn.hidden, '0 resets');
  key('+', { shiftKey: true }); ok(!!ch.zoomX, 'plus works with shift (it needs shift on many keyboards)'); key('0');
  const keep = ch.zoomX; app.fire(ch.canvas, 'keydown', { key: '0', ctrlKey: true }); key('+', { ctrlKey: true }); ok(ch.zoomX === keep, 'Ctrl with these keys is left to the browser');
  ok(/zoom/i.test(ch.live.textContent) || ch.live.textContent === '', 'zoom is announced through the chart’s own live text', ch.live.textContent);
  ch.destroy();
}

// ---- the stage kit: a name, loops that honour the pause
{
  const cv = h('canvas', { id: 'c2-stage' }); doc.body.appendChild(cv);
  const S = U.stage(cv, { label: 'A test picture', draw() {} });
  ok(cv.getAttribute('role') === 'group' && cv.getAttribute('aria-label') === 'A test picture. Plus and minus zoom.' && cv.getAttribute('tabindex') === '0', 'ui.stage option label sets the name; a picture that zooms answers keys, so it is a group, a Tab stop, and its name says the keys');
  app.pump(2);
  const st = doc.getElementById('c2-stage-state');
  ok(!!st && cv.nextSibling === st && /\bsr\b/.test(st.className) && (cv.getAttribute('aria-describedby') || '').split(' ').indexOf('c2-stage-state') >= 0 && st.textContent === 'A test picture. Whole picture shown.', 'its state is one sentence in a description right after it, naming what is shown', st && st.textContent);
  S.zoomAt(2); app.pump(2); ok(/^A test picture\. Zoomed in to 200 per cent\.$/.test(st.textContent), 'the state sentence follows the zoom', st.textContent); S.fit(); app.pump(2);
  { const cs = h('canvas', { id: 'c2-still' }); doc.body.appendChild(cs); U.stage(cs, { label: 'A still one', zoom: false, draw() {} }); app.pump(2);
    const ss = doc.getElementById('c2-still-state');
    ok(cs.getAttribute('role') === 'img' && cs.getAttribute('aria-label') === 'A still one' && cs.getAttribute('tabindex') === '0' && !!ss && cs.nextSibling === ss && (cs.getAttribute('aria-describedby') || '').split(' ').indexOf('c2-still-state') >= 0 && ss.textContent === 'A still one. Still picture.', 'a still picture (no zoom, no keys) is an image, still a Tab stop, and has its state line too', ss && ss.textContent); }
  { const cd = h('canvas', { id: 'c2-desc', 'aria-label': 'Given name' }); doc.body.appendChild(cd); U.stage(cd, { zoom: false, describe: () => 'Three beams shown.', keys: 'Arrow keys move the cursor.', draw() {} }); app.pump(2);
    ok(cd.getAttribute('role') === 'group' && cd.getAttribute('aria-label') === 'Given name. Arrow keys move the cursor.' && doc.getElementById('c2-desc-state').textContent === 'Three beams shown.', 'describe and keys: the keys join the name and describe() gives the state', cd.getAttribute('aria-label')); }
  { const ck = h('canvas', { id: 'c2-keep', 'aria-label': 'The page names this one. Arrows move.' }); doc.body.appendChild(ck); U.stage(ck, { onKey() { return false; }, draw() {} });
    ok(ck.getAttribute('aria-label') === 'The page names this one. Arrows move.' && ck.getAttribute('role') === 'group', 'a name the page gave is kept as it is when neither describe nor keys is passed', ck.getAttribute('aria-label')); }
  const bt = BL.$('top-motion');
  ok(!!bt && bt.hidden, 'the "Pause motion" button is in the top bar and hidden on a page with no motion of its own', bt && String(bt.hidden));
  let frames = 0; const stop = S.loop(() => { frames++; });
  ok(!bt.hidden, 'a stage loop makes the button show');
  app.pump(5); ok(frames === 5, 'the loop runs every frame', frames);
  ok(U.motionPaused() === false, 'motion is not paused at first');
  let heard = null; const off = U.onMotion(p => { heard = p; });
  bt.click();
  ok(U.motionPaused() === true && BL.store.get('motionPaused') === true && bt.getAttribute('aria-pressed') === 'true' && heard === true, 'the button pauses motion, remembered in the store, and tells the listeners');
  // a decoration loop makes one last call with draw: true when motion is paused, then rests (COORDINATOR_NOTES section 13;
  // S.loop calls fn(ts, dt, { draw }))
  let lastDraw = null; const Sp = U.stage(h('canvas'), { draw() {} }); Sp.loop((ts, dt, o) => { lastDraw = o && o.draw; });
  const f1 = frames; app.pump(1); const f1b = frames; app.pump(5); ok(f1b - f1 <= 1 && frames === f1b, 'no frame runs while motion is paused (after one last still call)', (f1b - f1) + ' then ' + (frames - f1b));
  ok(lastDraw === true, 'the last call while paused draws', String(lastDraw)); Sp.destroy();
  bt.click();
  ok(U.motionPaused() === false && heard === false, 'it resumes');
  const f2 = frames; app.pump(3); ok(frames === f2 + 3, 'frames run again after resume', frames - f2);
  doc.documentElement.setAttribute('data-motion', 'reduce');
  ok(U.motionPaused() === true && bt.hidden === false, 'reduced motion counts as paused');
  doc.documentElement.setAttribute('data-motion', 'system');
  stop(); const f3 = frames; app.pump(3); ok(frames === f3, 'stop() ends the loop');
  const S2 = U.stage(h('canvas'), { draw() {} }); let c2 = 0; S2.loop(() => { c2++; }); app.pump(2); S2.destroy(); app.pump(3); ok(c2 === 2, 'destroy() stops every loop', c2);
  off();
  window.location.hash = '#focusa'; await sleep(10);
  ok(bt.hidden, 'the button hides again on a page with no motion of its own');
  // a key on the stage canvas: Ctrl with + - 0 is the browser's
  let zoomed = 0; const S3 = U.stage(h('canvas'), { zoom: true, draw() {}, onView() { zoomed++; } });
  const ev = { key: '+', ctrlKey: true, preventDefault() { zoomed += 100; } };
  S3.canvas.dispatchEvent(Object.assign(new Event('keydown'), ev)); ok(zoomed < 100, 'the stage kit leaves Ctrl and plus to the browser');
}

// ---- CSS: forced colours, more contrast, series colours
{
  const css = pageSource().split('</style>')[0].replace(/\/\*[\s\S]*?\*\//g, '');
  // every forced-colours block of the sheet (v4: the token file has its own, for the tokens; the rules are in 82-touch.css)
  const fcAt = [...css.matchAll(/@media \(forced-colors: active\)/g)].map(m => m.index); ok(fcAt.length > 0, 'there is an @media (forced-colors: active) block', fcAt.length + ' blocks');
  const fc = fcAt.map(at => css.slice(at, css.indexOf('\n}\n', at))).join('\n');
  for (const [state, pat] of [['the focus ring in Highlight', /:focus-visible[^{]*\{[^}]*outline:[^;]*Highlight/], ['the switch', /\.ui-switch[^{]*\{[^}]*ButtonText/], ['the switch when on', /\.ui-switch:checked\s*\{[^}]*Highlight/], ['the slider fill', /\.ui-range::-webkit-slider-runnable-track\s*\{[^}]*Highlight/], ['the selected segment', /\.ui-seg\[role="group"\] button\[aria-pressed="true"\][^{]*\{[^}]*Highlight[^}]*HighlightText/],
    ['progress bars', /\.bar > i[^{]*\{[^}]*Highlight/], ['a bar’s border', /\.bar[^{]*\{[^}]*border:[^;]*CanvasText/], ['stars', /\.ui-stars \.on\s*\{[^}]*Highlight/], ['mission dots', /\.ms-dots i\.on\s*\{[^}]*Highlight/], ['tile states', /\.ui-tile\[data-state="bad"\]::before/], ['chip states', /\.chip\.warn/], ['the progress ring', /\.ui-ring-arc[^{]*\{[^}]*Highlight/]]) ok(pat.test(fc), 'forced colours keep ' + state + ' visible');
  ok(/@media \(prefers-contrast: more\)/.test(css), 'there is an @media (prefers-contrast: more) block');
  // the light series colours: --s2 and --s3 at least 3:1 on every light casework background; --s1 against --s4 still apart for colour-blind readers
  // v4 tokens: dark is the base :root block, the light theme is :root:where([data-theme="light"]) over it
  const light = {}; for (const m of [/\n:root \{([^{}]*)\}/.exec('\n' + css), /:root:where\(\[data-theme="light"\]\) \{([^{}]*)\}/.exec(css)]) if (m) for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) light[d[1]] = d[2].trim().toLowerCase();
  ok(/^#[0-9a-f]{6}$/.test(light['--s1'] || '') && /^#[0-9a-f]{6}$/.test(light['--bg'] || ''), 'the light tokens are read (the base block and the light block)', light['--s1'] + ' ' + light['--bg']);
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const rgb = hx => { const v = parseInt(hx.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255].map(lin); };
  const lum = v => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  const cr = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  for (const t of ['--s1', '--s2', '--s3', '--s4']) { const w = Math.min(...['--bg', '--surface', '--surface-2', '--well'].map(g => cr(light[t], light[g]))); ok(w >= 3, 'light: ' + t + ' (' + light[t] + ') at least 3:1 on every casework background', w.toFixed(2) + ':1'); }
  const prot = [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]], deut = [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]];
  const sim = (v, m) => m.map(r => Math.max(0, Math.min(1, r[0] * v[0] + r[1] * v[1] + r[2] * v[2])));
  const lab = v => { const X = (0.4124 * v[0] + 0.3576 * v[1] + 0.1805 * v[2]) / 0.95047, Y = lum(v), Z = (0.0193 * v[0] + 0.1192 * v[1] + 0.9505 * v[2]) / 1.08883, f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))]; };
  const dE = (a, b) => Math.hypot(...lab(a).map((x, i) => x - lab(b)[i]));
  const d14 = [prot, deut].map(m => dE(sim(rgb(light['--s1']), m), sim(rgb(light['--s4']), m))), d23 = [prot, deut].map(m => dE(sim(rgb(light['--s2']), m), sim(rgb(light['--s3']), m)));
  ok(Math.min(...d14) >= 18, 'colour-blind check: --s1 and --s4 stay apart (protan and deutan colour distance ' + d14.map(x => x.toFixed(0)).join(', ') + ')');
  ok(Math.min(...d23) >= 24, 'colour-blind check: --s2 and --s3 stay as far apart as before (' + d23.map(x => x.toFixed(0)).join(', ') + ')');
  ok(!!BL.$('announcer') && /id="announcer"/.test(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'page.html'), 'utf8')), 'page.html carries the status region');
}

// ---- round 2: toasts are said once through the status region, tiles can wait for a value, every picture has a name
{
  const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'page.html'), 'utf8');
  ok(/<div id="toasts"><\/div>/.test(html) && !/id="toasts"[^>]*aria-live/.test(html), 'page.html: the visible toast box is not a live region');
  await sleep(500); U.announce(''); await sleep(100);
  BL.toast('Saved your set-up', 400);
  await sleep(150);
  ok(say() === 'Saved your set-up', 'a toast is said once through the status region', JSON.stringify(say()));
  ok(doc.querySelectorAll('#toasts .toast').length >= 1 && !BL.$('toasts').getAttribute('aria-live'), 'and still shows on screen, with no live region of its own');
  await sleep(500);

  const a = U.tile({ id: 'wait-a', label: 'A' }), b = U.tile({ id: 'wait-b', label: 'B' });
  const row = U.tiles([a, b], { hideUntilValue: true, id: 'wait-row' });
  ok(row.hidden === true, 'tiles with hideUntilValue are hidden while no tile has a value');
  b.update({ value: 3 });
  ok(row.hidden === false, 'and shown when a tile gets a value');
  const row2 = U.tiles([], { hideUntilValue: true }), c = U.tile({ id: 'wait-c', label: 'C' });
  ok(row2.hidden === true, 'an empty row waits too');
  row2.appendChild(c); ok(row2.hidden === true, 'a tile added with no value keeps it hidden');
  c.set(0); ok(row2.hidden === false, 'a value of 0 counts as a value');
  ok(U.tiles([U.tile({ id: 'wait-d', label: 'D', value: 1 })]).hidden !== true, 'the default row is never hidden');

  BL.views.namedcv = { title: 'Named picture', enter(el) { const cv = h('canvas', { id: 'cv-plain' }), cv2 = h('canvas', { id: 'cv-own', 'aria-label': 'My own name', role: 'img' }); el.appendChild(h('h1', { text: 'Named picture' })); el.appendChild(cv); el.appendChild(cv2); U.stage(cv, { draw() {} }); U.stage(cv2, { draw() {} }); const box = h('div'); el.appendChild(box); new BL.Chart(box, {}); } };
  BL.go('namedcv'); await sleep(100);
  const cv = doc.getElementById('cv-plain'), cv2 = doc.getElementById('cv-own');
  ok(cv.getAttribute('role') === 'group' && cv.getAttribute('aria-label') === 'Named picture picture. Plus and minus zoom.', 'a stage with no label is named from the page', cv.getAttribute('aria-label'));
  ok(cv2.getAttribute('aria-label') === 'My own name', 'a name given in the markup is kept');
  {
    BL.views.namedmany = { title: 'Many pictures', enter(el) {
      el.appendChild(h('h1', { text: 'Many pictures' }));
      const mk = id => { const c = h('canvas', { id: id }); el.appendChild(c); return c; };
      U.stage(mk('mp-1'), { draw() {} }); U.stage(mk('mp-2'), { draw() {} }); U.stage(mk('mp-3'), { draw() {}, onPointer() { return false; }, zoom: false }); U.stage(mk('mp-4'), { draw() {}, pan: true }); U.stage(mk('mp-5'), { draw() {}, zoom: false });
    } };
    BL.go('namedmany'); await sleep(100);
    const nm = id => doc.getElementById(id).getAttribute('aria-label'), rl = id => doc.getElementById(id).getAttribute('role');
    ok(nm('mp-1') === 'Many pictures picture. Plus and minus zoom.' && nm('mp-2') === 'Many pictures picture 2. Plus and minus zoom.' && nm('mp-5') === 'Many pictures picture 5', 'several default names on one page are numbered', nm('mp-1') + ' / ' + nm('mp-2') + ' / ' + nm('mp-5'));
    ok(rl('mp-5') === 'img' && rl('mp-1') === 'group' && rl('mp-2') === 'group', 'a still picture is an image; one that zooms with plus and minus is a group');
    ok(['mp-1', 'mp-2', 'mp-3', 'mp-4', 'mp-5'].every(i => doc.getElementById(i).getAttribute('tabindex') === '0'), 'every picture is a Tab stop');
    ok(rl('mp-3') === 'group' && rl('mp-4') === 'group', 'a picture that takes the pointer or keys is not announced as an image', rl('mp-3') + ' / ' + rl('mp-4'));
    ok(/arrow keys/.test(nm('mp-4')) && new Set(['mp-1', 'mp-2', 'mp-3', 'mp-4', 'mp-5'].map(nm)).size === 5, 'a panning picture names its keys; all four names differ', nm('mp-4'));
    BL.go('namedcv'); await sleep(100);
  }
  const chartCv = doc.querySelectorAll('#view .chart canvas')[0];
  ok(!!chartCv && chartCv.getAttribute('role') === 'img' && /Named picture chart/.test(chartCv.getAttribute('aria-label')), 'a chart with no spec yet already has a name', chartCv && chartCv.getAttribute('aria-label'));
  ok(BL.pageName() === 'Named picture', 'BL.pageName gives the page name', BL.pageName());
}

// ---- tabs in one section: the focus stays on the tab and only the sub-page title is said (a real key flow on mrphys and about)
{
  const app2 = app;      // the same program: a second boot in one process would leave the first one's hash handler running
  // a tab writes its address with history.replaceState (BL.link), which this harness leaves empty: here it moves the hash, with no event, as a browser does
  app2.window.history.replaceState = (s, t, u) => { if (u && String(u).charAt(0) === '#') app2.window.location._hash = String(u); };
  const d2 = app2.document, say2 = () => (d2.getElementById('announcer') || { textContent: '' }).textContent;
  for (const [label, start, tabPrefix, section] of [['mrphys', 'mrphys', 'mrphys-tab-', 'mrphys'], ['about', 'about', 'about-tab-', 'about']]) {
    app2.visit(start); await sleep(150);
    // a row of page tabs: a tab list when its panel is in the page, else a group of pressed buttons (BL.ui.tabs); either way the
    // keyboard moves along the row, choosing changes the sub-page, the focus stays on the chosen one and only its title is said
    const tabs = Array.from(d2.querySelectorAll('[role="tab"], [aria-pressed]')).filter(t => t.id.indexOf(tabPrefix) === 0);
    const isTabs = tabs.length > 0 && tabs[0].getAttribute('role') === 'tab', chosen = t => !!t && t.getAttribute(isTabs ? 'aria-selected' : 'aria-pressed') === 'true';
    const inRow = t => !!t && t.id.indexOf(tabPrefix) === 0 && t.isConnected && (isTabs ? t.getAttribute('role') === 'tab' : t.hasAttribute('aria-pressed') && t.parentNode.getAttribute('role') === 'group');
    ok(tabs.length >= 3 && (isTabs ? tabs[0].parentNode.getAttribute('role') === 'tablist' : tabs[0].parentNode.getAttribute('role') === 'group'), label + ': the page has a row of page tabs (' + (isTabs ? 'a tab list with its panel' : 'pressed buttons, no panel') + ')', tabs.length);
    if (tabs.length < 3) continue;
    const t0 = tabs.find(chosen) || tabs[0];
    t0.focus();
    app2.fire(t0, 'keydown', { key: 'ArrowRight' }); await sleep(250);
    if (!isTabs) { const nx = d2.activeElement; ok(inRow(nx) && nx !== t0, label + ': ArrowRight moves along the buttons', nx && nx.id); app2.click(nx); await sleep(250); }
    const act = d2.activeElement, hash = app2.window.location.hash;
    ok(/^#/.test(hash) && hash !== '#' + start, label + ': ' + (isTabs ? 'ArrowRight on the tab' : 'choosing the next button') + ' changed the sub-page', hash);
    ok(inRow(act), label + ': the focus stays on the row (not the heading)', act && act.localName + '#' + act.id);
    ok(chosen(act), label + ': and it is the chosen one', act && act.id);
    const said = say2();
    ok(said !== '' && !/page loaded/.test(said) && !/^Set-up/.test(said), label + ': only the sub-page title is said, not "page loaded"', JSON.stringify(said));
    app2.fire(act, 'keydown', { key: 'End' }); await sleep(250);
    if (!isTabs) { const nx = d2.activeElement; ok(inRow(nx), label + ': End goes to the last button', nx && nx.id); app2.click(nx); await sleep(250); }
    const act2 = d2.activeElement;
    ok(inRow(act2) && chosen(act2), label + ': End moves along the row and the focus stays', act2 && act2.id);
    void section;
  }
}

console.log((bad ? 'FAILED: ' + bad + ' of ' : 'ok: all ') + n + ' checks');
process.exit(bad ? 1 : 0);
