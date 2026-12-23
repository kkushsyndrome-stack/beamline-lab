// The settling wave, package s-shell: six small faults of the shell, each with its own check.   node tools/t_v4_settle_shell.mjs [--page <built page or URL>]
//   1. Display and access at 375 x 812: every control of the sheet, reached by Tab and by Shift+Tab, stands fully in view between the
//      sheet's head and its sticky foot (the foot used to cover three of the twenty-one).
//   2. Importing a progress file whose display settings differ puts them on the screen at once (no reload): the attributes on html,
//      the sheet's own controls and the top bar's theme button. Erasing does the same.
//   3. When an import is confirmed or cancelled the focus lands on the page's result line, a visible element, not on the body.
//   4. The exported progress file carries no lastRun (the last run is a place on the Home page, not progress); a file that has one
//      is still imported, and its last run comes back.
//   5. All labs: a filter and a chip set, a section opened, Back: the same filter, the same chip and the same rows. A step to
//      All labs that is not a Back starts clean.
//   6. display.js has no labMotion branch (the Motion and margins lab keeps its numbers under motionLab since cf0de46): not in the
//      source, not in the built page; the Reduce motion choice still writes the store and html. t_motion_setting.mjs and
//      t_v4_display.mjs are run beside this test.
//   8. A progress file made by 3.0.2 (the Motion setting spread as letters inside the Motion lab's object under 'motion') is put right
//      on import: the screen shows Reduce motion at once, the lab's numbers move to motionLab and survive a later choice in the sheet
//      and a reload.
//   9. Enter on "Erase progress on this device" puts the focus on "Keep it" (not on the body); Cancel and Keep it return the focus
//      to the control that began the action.
//  10. All labs keeps its filter in the history entry, so it also survives a reload before Back.
//   7. The display sheet's layer is pushed with { stay: true }: a page change (ui.layers.closeAll()) leaves it on the stack at once,
//      with no later push of it again.
// Needs the built page (node build.mjs) and Edge or Chrome; the real-browser checks are skipped without them. About 1 minute.
// Expected output: one line per failure, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), at = argv.indexOf('--page');
const PAGE = at >= 0 && argv[at + 1] ? argv[at + 1] : join(HERE, '..', 'beamline-lab.html');
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ------------------------------------------------------------------ 6. the source (no browser needed)
{
  const src = readFileSync(join(HERE, '..', 'src', 'mods', 'display.js'), 'utf8');
  ok(!/labMotion/.test(src), 'display.js has no labMotion branch left');
  ok(!/motionLab/.test(src), 'display.js no longer copies the lab\'s numbers to motionLab (motion.js puts an old store right on loading)');
  ok(/stay: true/.test(src) && !/ui\.layers\.push\(L\)/.test(src), 'display.js pushes its layer with stay: true and does not push it again on a page change');
  const about = readFileSync(join(HERE, '..', 'src', 'mods', 'about.js'), 'utf8');
  ok(/delete st\.lastRun/.test(about), 'about.js leaves lastRun out of the exported file');
}

let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
const isUrl = /^https?:/i.test(PAGE);
if (!B) console.log('note: no Edge or Chrome found, so the checks in a real browser are skipped');
else if (!isUrl && !existsSync(resolve(PAGE))) console.log('note: no built page at ' + PAGE + ' (run node build.mjs), so the checks in a real browser are skipped');
else {
  const S = await B.launch({ width: 1440, height: 900 });
  const SETUP = (extra) => "(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true); BL.store.set('theme', 'dark');" + (extra || '') + " BL.store.flush(); return true; })()";
  const size = async (w, h) => {
    await S.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await sleep(150);
  };
  const fresh = async (route, extra) => {
    await S.eval(SETUP(extra));
    await S.open(PAGE, route);
    await S.waitFor("document.getElementById('view') && document.getElementById('view').children.length > 0 && !document.getElementById('boot')", 10000).catch(() => {});
    await sleep(600);
  };
  const KEY = { Tab: [9, 'Tab'] };
  const key = async (k, mods = 0) => {
    const d = KEY[k], base = { key: k, code: d[1], windowsVirtualKeyCode: d[0], nativeVirtualKeyCode: d[0], modifiers: mods };
    await S.send('Input.dispatchKeyEvent', Object.assign({ type: 'rawKeyDown' }, base));
    await S.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
    await sleep(60);
  };
  const J = async expr => JSON.parse(await S.eval('(async () => JSON.stringify(await (' + expr + ')))()'));
  const openSheet = async () => { await S.eval("(() => { const b = document.getElementById('top-display'); if (!BL.ui.display.isOpen()) { b.focus(); b.click(); } return true; })()"); await sleep(300); };
  try {
    await S.open(PAGE, 'home');
    // ---------------------------------------------------------------- 1. the sticky foot covers no focused control
    for (const [w, h, big] of [[375, 812, false], [375, 700, false], [375, 812, true]]) {
      await size(w, h);
      await fresh('home', big ? "BL.store.set('text', '150'); BL.store.set('space', 'roomy');" : '');
      await openSheet();
      // where the focused control stands against the sheet's head and foot (the foot is sticky from 700 px of window height)
      const where = "(() => { const a = document.activeElement, d = document.getElementById('display'); if (!a || !d.contains(a) || a.id === 'disp-h') return null; const r = a.getBoundingClientRect(), hd = d.querySelector('.dsp-head').getBoundingClientRect(), ft = d.querySelector('.dsp-foot').getBoundingClientRect(), inBody = !!a.closest('.dsp-body'); return { id: a.id, inBody: inBody, top: Math.round(r.top), bottom: Math.round(r.bottom), headBottom: Math.round(hd.bottom), footTop: Math.round(ft.top), stuck: getComputedStyle(d.querySelector('.dsp-foot')).position === 'sticky' }; })()";
      const seen = [];
      for (let i = 0; i < 40; i++) {
        await key('Tab');
        const p = await J(where); if (!p) break; seen.push(p);
      }
      const body = seen.filter(p => p.inBody);
      const tag = w + ' x ' + h + (big ? ' with 150 % text and Roomy' : '');
      ok(body.length >= 12, 'at ' + tag + ' Tab visits the controls of the sheet', body.length);
      ok(seen.length && seen[0].stuck === (h >= 700), 'at ' + tag + ' the foot is sticky from 700 px of window height', seen[0]);
      const hidden = body.filter(p => p.bottom > p.footTop + 0.5 || p.top < p.headBottom - 0.5);
      ok(hidden.length === 0, 'at ' + tag + ' every control reached by Tab stands between the sheet\'s head and its foot', hidden);
      // and back the other way: Shift+Tab from the last control to the first
      const back = [];
      for (let i = 0; i < 40; i++) {
        await key('Tab', 8);
        const p = await J(where); if (!p) break; back.push(p);
      }
      const hiddenB = back.filter(p => p.inBody && (p.bottom > p.footTop + 0.5 || p.top < p.headBottom - 0.5));
      ok(hiddenB.length === 0, 'at ' + tag + ' every control reached by Shift+Tab stands between the sheet\'s head and its foot', hiddenB);
    }
    // ---------------------------------------------------------------- 1b. a larger text size moves the rows: the chosen button stays in sight
    for (const [w, h] of [[375, 812], [360, 640], [320, 640]]) {
      await size(w, h);
      await fresh('home');
      await openSheet();
      await S.eval("(() => { const b = [...document.querySelectorAll('#display [role=\"radio\"]')].find(x => /150/.test(x.textContent)); b.focus(); b.click(); return true; })()");
      await sleep(400);
      const p = await J("(() => { const a = document.activeElement, d = document.getElementById('display'), q = s => d.querySelector(s).getBoundingClientRect(); if (!a || !d.contains(a)) return null; const r = a.getBoundingClientRect(), dr = d.getBoundingClientRect(), stuck = getComputedStyle(d.querySelector('.dsp-foot')).position === 'sticky'; return { text: a.textContent, size: BL.ui.display.get('text'), top: r.top, bottom: r.bottom, over: Math.max(dr.top, q('.dsp-head').bottom), under: Math.min(innerHeight, dr.bottom, stuck ? q('.dsp-foot').top : Infinity) }; })()");
      ok(p && p.size === '150' && /150/.test(p.text) && p.top >= p.over - 0.5 && p.bottom <= p.under + 0.5, 'at ' + w + ' x ' + h + ' choosing 150 % text leaves the chosen button in sight, clear of the sheet\'s head and foot', p);
    }
    await size(1440, 900);

    // ---------------------------------------------------------------- 7. the layer stays across a page change
    await fresh('home');
    await openSheet();
    const lay = await J("(() => { const L = BL.ui.layers; L.closeAll(); const top = L.top(); const now = !!top && top.el.id === 'display'; return new Promise(res => setTimeout(() => { const t2 = L.top(); res({ now: now, later: !!t2 && t2.el.id === 'display', open: BL.ui.display.isOpen(), listed: L.list().filter(x => x.el.id === 'display').length }); }, 50)); })()");
    ok(lay.now && lay.later && lay.open && lay.listed === 1, 'a page change (layers.closeAll()) leaves the display sheet on the stack at once, once, and open', lay);
    const lay2 = await J("(() => { BL.ui.layers.closeAll('sheet'); return { open: BL.ui.display.isOpen() }; })()");
    ok(lay2.open === false, 'closeAll of its own kind still closes the display sheet', lay2);
    await S.eval("BL.go('tank'); true"); await sleep(500);
    await openSheet();
    await S.eval("BL.go('home'); true"); await sleep(500);
    const lay3 = await J("({ open: BL.ui.display.isOpen(), shown: !document.getElementById('display').hidden, esc: (() => { const L = BL.ui.layers.top(); return !!L && L.el.id === 'display'; })() })");
    ok(lay3.open && lay3.shown && lay3.esc, 'the display sheet is still open, and the top layer, after the route changes', lay3);
    await closeIfOpen();

    // ---------------------------------------------------------------- 2, 3, 4. the progress file
    const FILE = state => JSON.stringify({ app: 'beamline-lab', format: 1, exported: '2026-12-23T00:00:00.000Z', version: '3.0.2', state: state });
    const setText = async (text) => { await S.eval('(() => { const t = document.getElementById("about-import-text"); t.value = ' + JSON.stringify(text) + '; t.dispatchEvent(new Event("input", { bubbles: true })); return true; })()'); };
    const clickId = async id => { await S.eval('(() => { const b = document.getElementById(' + JSON.stringify(id) + '); b.focus(); b.click(); return true; })()'); await sleep(150); };
    const SETTINGS = { text: '150', space: 'roomy', size: 'large', contrast: 'more', theme: 'light', labels: 'on', marks: 'always', map: 'even', side: 'rail', keys1: false, motion: 'reduce', motionPaused: true };
    const ATTRS = "(() => { const h = document.documentElement, g = n => h.getAttribute(n); return { text: g('data-text'), space: g('data-space'), size: g('data-size'), contrast: g('data-contrast'), theme: g('data-theme'), labels: g('data-labels'), marks: g('data-marks'), map: g('data-map'), side: g('data-side'), keys1: g('data-keys1'), motion: g('data-motion'), paused: g('data-motion-paused'), topTheme: (document.getElementById('top-theme') || {}).getAttribute ? document.getElementById('top-theme').getAttribute('aria-label') : null, got: ['text', 'space', 'size', 'contrast', 'theme', 'labels', 'marks', 'map', 'side', 'keys1', 'motion', 'motionPaused'].map(k => BL.ui.display.get(k)) }; })()";
    await fresh('about-progress');
    await setText(FILE(Object.assign({ levels: { l1: 2 } }, SETTINGS)));
    await clickId('about-import-text-go');
    const before = await J(ATTRS);
    ok(before.text !== '150' && before.theme === 'dark', 'before the import the screen shows the old settings', before);
    await clickId('about-import-confirm');
    const after = await J(ATTRS);
    ok(after.text === '150' && after.space === 'roomy' && after.size === 'large' && after.contrast === 'more' && after.theme === 'light' && after.labels === 'on' && after.marks === 'always' && after.map === 'even' && after.side === 'rail' && after.keys1 === 'off' && after.motion === 'reduce' && after.paused === 'true',
      'after an import the screen shows the imported display settings at once, with no reload', after);
    ok(/Light theme/.test(String(after.topTheme)), 'after an import the top bar\'s theme button shows the imported theme', after.topTheme);
    ok(JSON.stringify(after.got) === JSON.stringify(['150', 'roomy', 'large', 'more', 'light', 'on', 'always', 'even', 'rail', false, 'reduce', true]), 'ui.display.get reads the imported values', after.got);
    // 3. the focus
    const foc = await J("(() => { const a = document.activeElement; const r = a ? a.getBoundingClientRect() : { width: 0, height: 0 }; return { body: a === document.body || a === document.documentElement, id: a && a.id, tag: a && a.tagName, visible: !!a && a.getClientRects().length > 0 && r.width > 0 && r.height > 0 && !a.closest('[hidden]'), text: a && a.textContent ? a.textContent.slice(0, 60) : '' }; })()");
    ok(!foc.body && foc.visible, 'after an import is confirmed document.activeElement is a visible element, not the body', foc);
    ok(/imported/i.test(foc.text), 'the focus is on the result line, which says the progress was imported', foc);
    // cancel does the same
    await setText(FILE({ levels: { l1: 1 } })); await clickId('about-import-text-go'); await clickId('about-import-cancel');
    const foc2 = await J("(() => { const a = document.activeElement; return { body: a === document.body || a === document.documentElement, id: a && a.id, visible: !!a && a.getClientRects().length > 0 && !a.closest('[hidden]') }; })()");
    ok(!foc2.body && foc2.visible && foc2.id === 'about-import-text-go', 'after an import is cancelled the focus returns to the button that began it', foc2);
    // 9. erase: opening the question, keeping, and confirming
    await S.eval("(() => { const b = document.getElementById('about-erase'); b.focus(); b.click(); return true; })()"); await sleep(150);
    const ask = await J("(() => { const a = document.activeElement; return { id: a && a.id, body: a === document.body }; })()");
    ok(ask.id === 'about-erase-cancel' && !ask.body, 'after the erase question opens the focus is on Keep it, not on the body', ask);
    await clickId('about-erase-cancel');
    const kept = await J("(() => { const a = document.activeElement; return { id: a && a.id, text: document.getElementById('about-progress-status').textContent }; })()");
    ok(kept.id === 'about-erase' && /Nothing was erased/.test(kept.text), 'after Keep it the focus returns to the erase button, and the result line says nothing was erased', kept);
    // erase puts the defaults on the screen at once
    await clickId('about-erase'); await clickId('about-erase-confirm');
    const erased = await J(ATTRS);
    const foc3 = await J("(() => { const a = document.activeElement; return { id: a && a.id, body: a === document.body }; })()");
    ok(foc3.id === 'about-progress-status' && !foc3.body, 'after an erase is confirmed the focus is on the result line, not on the body', foc3);
    ok(erased.text === '100' && erased.contrast === 'standard' && erased.theme === null && erased.paused === 'false' && erased.keys1 === 'on', 'after an erase the screen shows the default settings at once', erased);

    // 4. lastRun
    await fresh('about-progress', "BL.store.set('lastRun', { id: 'tank', setup: 'pdd', title: 'Water tank', when: 1700000000000, lead: [{ label: 'R50', value: 6.5, unit: 'cm' }] }); BL.store.set('levels', { l1: 3 });");
    const ex = await J("(() => { const t = document.getElementById('about-export-text'); const f = JSON.parse(t.value); return { has: Object.prototype.hasOwnProperty.call(f.state, 'lastRun'), levels: !!f.state.levels, stored: !!BL.store.get('lastRun', null), keys: Object.keys(f.state) }; })()");
    ok(ex.stored && ex.levels && !ex.has, 'the exported progress file holds no lastRun key (and still holds the progress)', ex);
    const older = { levels: { l1: 2 }, lastRun: { id: 'tank', setup: 'pdd', title: 'Water tank', when: 1700000000000, lead: [{ label: 'R50', value: 6.5, unit: 'cm' }] } };
    await setText(FILE(older)); await clickId('about-import-text-go'); await clickId('about-import-confirm');
    const imp = await J("({ lastRun: BL.store.get('lastRun', null), levels: BL.store.get('levels', null), ok: !document.getElementById('about-import-error') })");
    ok(imp.ok && imp.lastRun && imp.lastRun.id === 'tank' && imp.levels && imp.levels.l1 === 2, 'an import of an older file that has a lastRun still works, and the last run comes back', imp);

    // ---------------------------------------------------------------- 8. a progress file made by 3.0.2
    const OLD = { levels: { l1: 1 }, motion: { 0: 'r', 1: 'e', 2: 'd', 3: 'u', 4: 'c', 5: 'e', tab: 'gate', pSig: 4.5 } };
    await fresh('about-progress');
    await setText(FILE(OLD)); await clickId('about-import-text-go'); await clickId('about-import-confirm');
    const o1 = await J("({ attr: document.documentElement.getAttribute('data-motion'), motion: BL.store.get('motion', null), lab: BL.store.get('motionLab', null), btn: !!document.getElementById('side-motion-reduce') && document.getElementById('side-motion-reduce').getAttribute('aria-pressed') })");
    ok(o1.attr === 'reduce' && o1.motion === 'reduce', 'an imported 3.0.2 file with the Motion choice spread as letters shows Reduce motion at once', o1);
    ok(o1.lab && o1.lab.pSig === 4.5 && o1.lab.tab === 'gate' && o1.lab[0] === undefined, 'the Motion lab\'s numbers are moved to motionLab on import', o1);
    await S.eval("BL.ui.display.set('motion', 'system'); true"); await sleep(100);
    const o2 = await J("({ attr: document.documentElement.getAttribute('data-motion'), motion: BL.store.get('motion', null), lab: BL.store.get('motionLab', null) })");
    ok(o2.motion === 'system' && o2.lab && o2.lab.pSig === 4.5, 'a later choice of Follow the system leaves the lab\'s numbers where they are', o2);
    await S.eval("BL.store.flush(); true");
    await S.open(PAGE, 'motion'); await sleep(800);
    const o3 = await J("({ lab: BL.store.get('motionLab', null), motion: BL.store.get('motion', null) })");
    ok(o3.lab && o3.lab.pSig === 4.5 && o3.motion === 'system', 'after a reload and opening the Motion lab its numbers are still there', o3);
    // a file that already has motionLab keeps that one, and a plain string setting is left alone
    await fresh('about-progress');
    await setText(FILE({ motion: { 0: 'r', 1: 'e', 2: 'd', 3: 'u', 4: 'c', 5: 'e', pSig: 1 }, motionLab: { pSig: 7 } })); await clickId('about-import-text-go'); await clickId('about-import-confirm');
    const o4 = await J("({ attr: document.documentElement.getAttribute('data-motion'), lab: BL.store.get('motionLab', null) })");
    ok(o4.attr === 'reduce' && o4.lab && o4.lab.pSig === 7, 'a file that has both keeps its motionLab', o4);

    // ---------------------------------------------------------------- 5. All labs: the filter survives Back
    await fresh('labs');
    await S.waitFor("document.getElementById('labs-filter')", 8000);
    const rows = "(() => Array.from(document.querySelectorAll('li.labs-tile')).filter(li => !li.hidden).map(li => li.getAttribute('data-labs-id')).join(','))()";
    const all0 = await S.eval(rows);
    await S.eval("(() => { const i = document.getElementById('labs-filter'); i.value = 'dose'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()"); await sleep(200);
    await S.eval("document.getElementById('labs-chip-path').click(); true"); await sleep(200);
    const set0 = await J("({ q: document.getElementById('labs-filter').value, chip: document.querySelector('.labs-chip[aria-pressed=\"true\"]').id, rows: " + rows + ", result: document.getElementById('labs-result').textContent })");
    ok(set0.rows && set0.rows !== all0 && set0.chip === 'labs-chip-path', 'the filter and the chip narrow the rows (so the Back check means something)', { all: all0.split(',').length, set: set0.rows.split(',').length });
    await S.eval("(() => { const a = document.querySelector('li.labs-tile:not([hidden]) a[href]'); a.click(); return true; })()");
    await S.waitFor("!document.getElementById('labs-filter')", 8000); await sleep(400);
    await S.eval('history.back(); true');
    await S.waitFor("document.getElementById('labs-filter')", 8000); await sleep(500);
    const set1 = await J("({ q: document.getElementById('labs-filter').value, chip: document.querySelector('.labs-chip[aria-pressed=\"true\"]').id, rows: " + rows + ", result: document.getElementById('labs-result').textContent, shown: !document.getElementById('labs-result').hidden })");
    ok(set1.q === set0.q && set1.chip === set0.chip && set1.rows === set0.rows && set1.result === set0.result, 'All labs with a filter set, a lab opened, then Back: the same filter, the same chip and the same rows', { before: set0, after: set1 });
    // the filter lives in the history entry: a reload of the page before Back keeps it
    await S.eval("(() => { const a = document.querySelector('li.labs-tile:not([hidden]) a[href]'); a.click(); return true; })()");
    await S.waitFor("!document.getElementById('labs-filter')", 8000); await sleep(400);
    await S.eval('location.reload(); true'); await sleep(1500);
    await S.waitFor("window.BL && BL.route && document.getElementById('view') && document.getElementById('view').children.length > 0", 15000); await sleep(500);
    await S.eval('history.back(); true');
    await S.waitFor("document.getElementById('labs-filter')", 8000); await sleep(500);
    const set1b = await J("({ q: document.getElementById('labs-filter').value, chip: document.querySelector('.labs-chip[aria-pressed=\"true\"]').id, rows: " + rows + " })");
    ok(set1b.q === set0.q && set1b.chip === set0.chip && set1b.rows === set0.rows, 'All labs with a filter set, a lab opened, the page reloaded, then Back: the same filter, chip and rows', { before: set0.rows.split(',').length, after: set1b });
    // not on Back: a fresh visit starts clean
    await S.eval("BL.go('home'); true"); await sleep(500);
    await S.eval("BL.go('labs'); true"); await S.waitFor("document.getElementById('labs-filter')", 8000); await sleep(300);
    const set2 = await J("({ q: document.getElementById('labs-filter').value, chip: document.querySelector('.labs-chip[aria-pressed=\"true\"]').id, rows: " + rows + " })");
    ok(set2.q === '' && set2.chip === 'labs-chip-all' && set2.rows === all0, 'a new visit to All labs (not Back) starts with no filter', set2);

    // ---------------------------------------------------------------- 6. Reduce motion still writes the store and html
    await fresh('home');
    const red = await J("(() => { BL.ui.display.set('motion', 'reduce'); const a = { attr: document.documentElement.getAttribute('data-motion'), store: BL.store.get('motion'), reduced: BL.ui.reduced() }; BL.ui.display.set('motion', 'system'); return Object.assign(a, { attr2: document.documentElement.getAttribute('data-motion'), store2: BL.store.get('motion'), reduced2: BL.ui.reduced() }); })()");
    ok(red.attr === 'reduce' && red.store === 'reduce' && red.reduced && red.attr2 === 'system' && red.store2 === 'system', 'the Reduce motion choice writes the store and html and can be put back', red);
    const built = readFileSync(isUrl ? join(HERE, '..', 'beamline-lab.html') : resolve(PAGE), 'utf8');
    ok(!/labMotion/.test(built), 'the built page has no labMotion');
    const errs = await S.errors();
    ok(!errs.length, 'no script error', JSON.stringify(errs).slice(0, 300));
  } finally { await S.close(); }

  async function closeIfOpen() { await S.eval('(() => { if (BL.ui.display.isOpen()) BL.ui.display.close(); return true; })()'); await sleep(150); }
}
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
