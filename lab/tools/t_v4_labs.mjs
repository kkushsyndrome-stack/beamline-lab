// All labs (src/mods/launcher.js, SPEC section 4 "All labs"): node tools/t_v4_labs.mjs [--page <built page or URL>]
//   1. in a real browser (Edge or Chrome through tools/browser.mjs; the built page ../beamline-lab.html by default):
//      the one-view rule (at 1440 x 900 with the detail panel and at 1024 x 768 every lab is inside the window at scrollY 0;
//      at 1920 x 1080 every section is; at 150 % text with roomy spacing the tiles grow, nothing is cut or overlaps and the
//      page scrolls), the tile markup (no control inside another, the link named by the section and described by its blurb,
//      the pin "Pin Water tank" whose change is said once), the panel (it shows the Continue target on arrival, then the tile
//      that has the focus or was pressed, never one the pointer only passes over; every set-up in it is a link), the sheet
//      below 1100 px (#labs-su-<id>, Escape gives the focus back), the filters and their counts (the result said once), the
//      keys (one Tab stop a rack, arrows by what is seen across the columns, Enter opens, Tab reaches the panel's set-ups,
//      "." pins and is silent with single keys off), labs-beamlab (its heading takes the focus, the rack in view), no id equal
//      to a route, the phone sizes (chips wrap, nothing sideways, full tiles of at least 96 px with the whole blurb, 36 px
//      targets) and the lit windows (two colours, the pin glyph). Also: the panel follows the width of the view, not of the
//      window (1280 x 800 with the sidebar open: no panel, the sheet, every lab in view); the sheet is one element whatever is
//      opened, no key leaves the focus under it, Tab off its end goes on to the next rack and "." in it pins its lab; the set-up
//      list is one Tab stop with arrows; the last run (a synthetic lastRun) is drawn under its mark with lettered axes and the
//      stored read-outs; Home's tile counts what Home counts; every tile that is not a lab has a fact; a tutorial or lesson
//      visit counts for its section; the h1's name; an empty filter hides the panel and keeps the page's width; a newcomer's
//      panel shows the suggested mission's lab; nothing of the page leans on the old list's rules in 11-nav.css.
//      Without a browser these are skipped with a note.
//   2. in the stand-in browser (tools/dom.mjs): 42 sections once each (Home is not one of them), with glyph, name and set-up count from BL.meta; the
//      counts add up to BL.PRESETS; the racks in their order; the key "." in ui.keys; the filters; an unknown area.
// Expected output: one line per failure, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1). Time: about a minute.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), at = argv.indexOf('--page');
const PAGE = at >= 0 && argv[at + 1] ? argv[at + 1] : join(HERE, '..', 'beamline-lab.html');
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ORDER = ['physics', 'clinic', 'beamlab', 'protect', 'planning', 'imaging', 'ref', 'assess', 'learn'];

// ------------------------------------------------------------------ 1. the real browser (first: dom.mjs replaces globals the DevTools socket needs)
let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
const isUrl = /^https?:/i.test(PAGE);
if (!B) console.log('note: no Edge or Chrome found, so the checks in a real browser are skipped');
else if (!isUrl && !existsSync(resolve(PAGE))) console.log('note: no built page at ' + PAGE + ' (run node build.mjs), so the checks in a real browser are skipped');
else {
  const S = await B.launch({ width: 1440, height: 900 });
  const DAY = 86400000;
  // a returning trainee: three pins, five visits (a set-up of the water tank last, so Continue opens the tank)
  const RETURNING = "const now = Date.now(); BL.store.set('pins', ['tank', 'mu', 'data']); BL.store.set('visits', [{ r: 'tank-pdd6', t: now - " + DAY + ", d: 60000 }, { r: 'dosimetry', t: now - " + 2 * DAY + ", d: 60000 }, { r: 'mu', t: now - " + 3 * DAY + ", d: 60000 }, { r: 'bench', t: now - " + 4 * DAY + ", d: 60000 }, { r: 'questions', t: now - " + 5 * DAY + ", d: 60000 }, { r: 'tutorial-' + BL.TUTORIALS[0].id, t: now - " + 6 * DAY + ", d: 60000 }, { r: 'module-' + BL.MODULES[0].id, t: now - " + 7 * DAY + ", d: 60000 }]);";
  // a synthetic last run of the water tank in the form the workbench kit stores (test numbers, not a model's)
  const LASTRUN = "(() => { const pts = []; for (let i = 0; i < 64; i++) { const d = i * 0.5; pts.push([d, d < 1.5 ? 40 + 40 * d : 100 * Math.exp(-0.045 * (d - 1.5))]); } BL.store.set('lastRun', { id: 'tank', setup: 'pdd6', title: 'Water tank · 6 MV depth dose', when: Date.now() - " + DAY + ", lead: [{ label: 'Maximum at', value: '1.5', unit: 'cm' }, { label: 'At 10 cm', value: '68.2', unit: '%' }, { label: 'Ratio', value: '0.66', unit: '' }], x: { label: 'Depth', unit: 'cm' }, y: { label: 'Dose', unit: '%' }, series: [{ name: 'Measured', dash: false, pts: pts }] }); })();";
  const SETUP = (theme, extra) => "(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true); BL.store.set('theme', '" + (theme || 'dark') + "');" + (extra || '') + " BL.store.flush(); return true; })()";
  const size = async (w, h, theme) => {
    await S.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme || 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  };
  const fresh = async (route, o = {}) => {
    await S.eval(SETUP(o.theme, o.extra === undefined ? RETURNING : o.extra));
    await S.open(PAGE, route);
    await S.waitFor("document.getElementById('labs-bands') && !document.getElementById('boot')", 10000).catch(() => {});
    await sleep(o.wait || 900);
    // every call of the announcer is counted from here on
    await S.eval("(() => { window.__said = []; const a = BL.ui.announce; BL.ui.announce = function (t, o) { window.__said.push(String(t)); return a.apply(this, arguments); }; return true; })()");
  };
  const VK = { Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, Escape: 27, Enter: 13, '.': 190 };
  const key = async (k, shift) => {
    const vk = VK[k], base = { key: k, code: k === '.' ? 'Period' : k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: shift ? 8 : 0 };
    const down = k === 'Enter' ? { type: 'keyDown', text: '\r', unmodifiedText: '\r' } : k === '.' ? { type: 'keyDown', text: '.', unmodifiedText: '.' } : { type: 'rawKeyDown' };
    await S.send('Input.dispatchKeyEvent', Object.assign(down, base));
    await S.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
    await sleep(60);
  };
  const J = async expr => JSON.parse(await S.eval('JSON.stringify(' + expr + ')'));
  const said = () => J('window.__said.splice(0)');
  const focusId = () => J("(document.activeElement && document.activeElement.id) || (document.activeElement ? document.activeElement.tagName : '')");
  const INSIDE = "(sel => { const W = document.documentElement.clientWidth, H = innerHeight; return [...document.querySelectorAll(sel)].filter(li => !li.closest('[hidden]')).map(li => { const b = li.getBoundingClientRect(); return { id: li.getAttribute('data-labs-id'), in: b.width > 0 && b.top >= 0 && b.left >= 0 && b.bottom <= H + 0.5 && b.right <= W + 0.5 }; }); })";
  const LABS = "BL.meta.all().filter(m => m.setups > 0).map(m => m.id)";
  // the focused element lies under the open sheet (its centre is covered by #labs-sheet)
  const UNDER = "(() => { const s = document.getElementById('labs-sheet'), a = document.activeElement; if (!s || s.hidden || !a || a === document.body || s.contains(a)) return false; const r = a.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(e && s.contains(e)); })()";
  const DUPS = "(() => { const ids = [...document.querySelectorAll('[id]')].map(e => e.id); return ids.filter((x, i) => ids.indexOf(x) !== i); })()";
  const axName = async sel => { const d = await S.send('DOM.getDocument', { depth: 0 }), q = await S.send('DOM.querySelector', { nodeId: d.root.nodeId, selector: sel }); const ax = await S.send('Accessibility.getPartialAXTree', { nodeId: q.nodeId, fetchRelatives: false }); const n = (ax.nodes || []).find(x => !x.ignored) || {}; return n.name ? n.name.value : ''; };
  try {
    await size(1440, 900);
    await S.open(PAGE, 'home'); await sleep(400);

    // a. the one-view rule
    for (const [w, h, all] of [[1440, 900, false], [1024, 768, false], [1920, 1080, true]]) {
      await size(w, h); await fresh('labs');
      const r = await J('{ y: Math.round(scrollY), tiles: ' + INSIDE + "('li.labs-tile'), labs: " + LABS + ", panel: (() => { const a = document.getElementById('labs-detail'); return a ? Math.round(a.getBoundingClientRect().width) : 0; })() }");
      const inside = new Set(r.tiles.filter(t => t.in).map(t => t.id));
      const want = all ? r.tiles.map(t => t.id) : r.labs, out = want.filter(id => !inside.has(id));
      ok(r.y === 0 && out.length === 0 && r.labs.length === 31, 'at ' + w + ' x ' + h + ' every ' + (all ? 'section' : 'lab') + ' is inside the window at scrollY 0 (' + inside.size + ' tiles inside)', { y: r.y, out: out, labs: r.labs.length });
      if (w === 1440) ok(r.panel >= 300, 'at 1440 x 900 the detail panel shows beside the racks', r.panel);
      if (w === 1024) ok(r.panel === 0, 'at 1024 x 768 the detail panel is not shown (the sheet takes its place)', r.panel);
    }

    // a2. the panel follows the view's width: at 1280 x 800 with the sidebar open the view is under 1100 px
    await size(1280, 800); await fresh('labs', { extra: RETURNING + "BL.store.set('side', 'open');" });
    const so = await J('{ y: Math.round(scrollY), view: document.getElementById(\'view\').clientWidth, panel: document.querySelector(\'.labs-layout\').hasAttribute(\'data-panel\'), aside: Math.round(document.getElementById(\'labs-detail\').getBoundingClientRect().width), tiles: ' + INSIDE + "('li.labs-tile'), labs: " + LABS + ' }');
    const soIn = new Set(so.tiles.filter(t => t.in).map(t => t.id)), soOut = so.labs.filter(id => !soIn.has(id));
    ok(so.view < 1100 && !so.panel && so.aside === 0, 'at 1280 x 800 with the sidebar open (view ' + so.view + ' px) the detail panel is not shown', { view: so.view, panel: so.panel, aside: so.aside });
    ok(so.y === 0 && soOut.length === 0, 'at 1280 x 800 with the sidebar open every lab is inside the window at scrollY 0 (' + soIn.size + ' tiles inside)', soOut);
    await S.eval("document.getElementById('labs-su-tank').click(); true"); await sleep(300);
    ok(await J("(() => { const s = document.getElementById('labs-sheet'); return !!s && !s.hidden && document.getElementById('labs-su-tank').getAttribute('aria-expanded') === 'true'; })()"), 'at 1280 x 800 with the sidebar open #labs-su-tank opens the sheet');

    // b. the tile markup, the panel and the pin
    await size(1440, 900); await fresh('labs');
    const mk = await J(`(() => {
      const nested = [...document.querySelectorAll('#view a, #view button, #view input')].filter(e => e.parentElement && e.parentElement.closest('a, button')).length;
      const a = document.getElementById('labs-t-tank'), li = a.closest('li'), d = (a.getAttribute('aria-describedby') || '').split(' ').map(id => document.getElementById(id)).filter(Boolean).map(e => e.textContent.trim());
      const pin = document.getElementById('labs-pin-tank');
      return { nested, inLi: li && li.tagName === 'LI' && li.parentElement.tagName === 'UL', name: a.textContent.trim(), blurb: BL.meta('tank').blurb, desc: d, pinName: pin.getAttribute('aria-label'), pinIn: pin.parentElement === li, pressed: pin.getAttribute('aria-pressed'),
        icon: pin.querySelector('svg') ? pin.querySelector('svg').getAttribute('data-icon') : '', iconMu: document.querySelector('#labs-pin-bench svg').getAttribute('data-icon'),
        shown: BL.launcher.shown(), next: BL.launcher.next(), badge: !!li.querySelector('#labs-next'), stars: document.querySelectorAll('#view [data-icon="star"]').length,
        sus: [...document.querySelectorAll('#labs-detail ol a')].map(x => x.getAttribute('href')), presets: BL.PRESETS.tank.map(p => '#tank-' + p.id), bands: [...document.querySelectorAll('#labs-bands > section')].map(s => s.id) };
    })()`);
    ok(mk.nested === 0, 'no control inside another in the page', mk.nested);
    ok(mk.inLi && mk.name === 'Water tank' && mk.desc.indexOf(mk.blurb) >= 0, 'a tile is a link in a list item, named by the section and described by its blurb', mk);
    ok(mk.pinName === 'Pin Water tank' && mk.pinIn && mk.pressed === 'true' && mk.icon === 'pinned' && mk.iconMu === 'pin' && mk.stars === 0, 'the pin is a sibling named "Pin Water tank", pressed, with the filled pin glyph (hollow when off), never a star', mk);
    ok(mk.next === 'tank' && mk.shown === 'tank' && mk.badge, 'on arrival the panel shows the Continue target (the water tank), which carries the "Next step" mark', mk);
    ok(JSON.stringify(mk.sus) === JSON.stringify(mk.presets), 'every set-up of the shown lab is a link in the panel, in order', { got: mk.sus.length, want: mk.presets.length });
    ok(JSON.stringify(mk.bands) === JSON.stringify(ORDER.map(g => 'labsband-' + g)), 'the racks: the six lab areas, then reference, assessment and study', mk.bands);
    // the pointer passes over other tiles: the panel stays; a press on a tile shows it
    const box = await J("(() => { const b = document.querySelector('li[data-labs-id=mu]').getBoundingClientRect(), c = document.querySelector('li[data-labs-id=small]').getBoundingClientRect(); return [b.left + b.width * 0.8, b.top + b.height / 2, c.left + c.width * 0.8, c.top + c.height / 2]; })()");
    for (const [x, y] of [[box[0], box[1]], [box[2], box[3]]]) { await S.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x, y: y }); await sleep(80); }
    ok(await J('BL.launcher.shown()') === 'tank', 'a pointer passing over other tiles does not change the panel');
    await S.eval("document.querySelector('li[data-labs-id=mu]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); true");
    ok(await J('BL.launcher.shown()') === 'mu', 'a press on a tile shows it in the panel');
    await S.eval("document.getElementById('labs-t-small').focus(); true");
    ok(await J('BL.launcher.shown()') === 'small', 'the tile that takes the focus shows in the panel');
    await said();
    await S.eval("document.getElementById('labs-pin-small').click(); true"); await sleep(150);
    const p1 = await J("{ pressed: document.getElementById('labs-pin-small').getAttribute('aria-pressed'), panel: document.getElementById('labs-detail-pin').getAttribute('aria-pressed'), pins: BL.pins.list() }"), s1 = await said();
    ok(p1.pressed === 'true' && p1.panel === 'true' && p1.pins.indexOf('small') >= 0 && s1.length === 1 && s1[0] === 'Small fields pinned', 'pressing a pin sets aria-pressed (on the tile and in the panel) and says it once', { p1, s1 });
    await S.eval("document.getElementById('labs-pin-small').click(); true"); await sleep(100); await said();
    const h1 = await axName('h1.labs-title');
    ok(h1 === 'All labs, 42 sections', 'the h1 is named "All labs, 42 sections"', h1);
    const cap = await J("Object.fromEntries(['data', 'about', 'validation', 'map', 'library'].map(id => [id, document.getElementById('labs-t-' + id).closest('li').querySelector('.labs-fact').textContent.replace(/\\s+/g, ' ')]))");
    ok(cap.data === 'Tables and formulas' && cap.about === 'Limits and sources' && /^\d+ benchmarks$/.test(cap.validation) && /^\d+ curricula$/.test(cap.map) && /^[\d,]+ documents$/.test(cap.library), 'the pages that are no labs say what they hold', cap);
    const nofact = await J("[...document.querySelectorAll('li.labs-tile:not(.is-lab)')].filter(li => { const f = li.querySelector('.labs-fact'); return !f || !f.textContent.trim(); }).map(li => li.getAttribute('data-labs-id'))");
    ok(nofact.length === 0, 'every tile that is not a lab carries a fact', nofact);

    // c. filters
    const counts = await J(`(() => { const n = k => +document.querySelector('#labs-chip-' + k + ' .labs-chip-n').textContent;
      const labs = BL.sections(null, true).filter(s => s.id !== 'home'), path = labs.filter(s => BL.serves(s)).length, seen = new Set(BL.visits().map(v => BL.launcher.sectionOf(v.r)));
      return { all: n('all'), path: n('path'), pins: n('pins'), new: n('new'), wantPath: path, wantPins: BL.pins.list().length, wantNew: labs.filter(s => !seen.has(s.id)).length, menu: document.querySelector('#nav-labs').textContent.replace(/\\D/g, '') }; })()`);
    ok(counts.all === 42 && counts.menu === '42' && counts.path === counts.wantPath && counts.pins === counts.wantPins && counts.new === counts.wantNew, 'the menu and the chips count All 42, My pathway, Pinned and Not opened yet as the registries say', counts);
    const shownIds = "[...document.querySelectorAll('li.labs-tile')].filter(li => !li.closest('[hidden]')).map(li => li.getAttribute('data-labs-id'))";
    await S.eval("document.getElementById('labs-chip-pins').click(); true"); await sleep(200);
    const f1 = await J('{ ids: ' + shownIds + ", pins: BL.pins.list(), pressed: document.getElementById('labs-chip-pins').getAttribute('aria-pressed') }"), s2 = await said();
    ok(JSON.stringify(f1.ids.slice().sort()) === JSON.stringify(f1.pins.slice().sort()) && f1.pressed === 'true', 'Pinned shows the pinned sections only', f1);
    ok(s2.length === 1 && /^3 sections shown\.$/.test(s2[0]), 'the result count is said once', s2);
    await S.eval("document.getElementById('labs-chip-new').click(); true"); await sleep(200);
    const f2 = await J('{ ids: ' + shownIds + ', seen: BL.visits().map(v => v.r) }');
    ok(f2.ids.length === counts.wantNew && !f2.ids.some(id => f2.seen.some(r => r === id || r.indexOf(id + '-') === 0)), 'Not opened yet leaves out every section with a visit', f2.ids.length);
    ok(f2.ids.indexOf('tutorials') < 0 && f2.ids.indexOf('home') < 0 && f2.seen.some(r => /^tutorial-/.test(r)) && f2.seen.some(r => /^module-/.test(r)), 'a tutorial visit counts for Tutorials, and a lesson visit adds no tile', f2.ids);
    await S.eval("document.getElementById('labs-chip-path').click(); true"); await sleep(200);
    ok((await J(shownIds)).length === counts.wantPath, 'My pathway shows the sections of the pathway');
    await S.eval("(() => { document.getElementById('labs-chip-all').click(); document.getElementById('labs-filter').focus(); return true; })()");
    await said();
    for (const ch of 'dose') { await S.send('Input.insertText', { text: ch }); await sleep(40); }
    await sleep(1100);
    const f3 = await J('{ ids: ' + shownIds + ", res: document.getElementById('labs-result').textContent, lab: !!document.querySelector('label[for=labs-filter]') }"), s3 = await said();
    ok(f3.ids.length > 0 && f3.ids.length < 42 && f3.lab && s3.length === 1, 'typing filters the tiles and the result count is said once, after the typing', { n: f3.ids.length, s3 });
    await S.eval("(() => { const i = document.getElementById('labs-filter'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()"); await sleep(100);

    // d. keys
    await fresh('labs');
    const stops = await J("[...document.querySelectorAll('#labs-bands > section')].map(s => s.querySelectorAll('a[tabindex=\"0\"], button:not([tabindex=\"-1\"])').length)");
    ok(stops.every(x => x === 1), 'each rack is one Tab stop', stops);
    await S.eval("document.getElementById('labs-t-bench').focus(); true");
    const geo = id => J("(() => { const b = document.getElementById('" + id + "').closest('li').getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)]; })()");
    const g0 = await geo('labs-t-bench');
    await key('ArrowRight'); const r1 = await focusId(), g1 = await geo(r1);
    ok(/^labs-t-/.test(r1) && g1[0] > g0[0] + 100 && Math.abs(g1[1] - g0[1]) < 60, 'ArrowRight moves to the tile beside it in the next column', { r1, g0, g1 });
    await key('ArrowLeft'); ok(await focusId() === 'labs-t-bench', 'ArrowLeft comes back');
    await key('ArrowDown'); ok(await focusId() === 'labs-t-linac', 'ArrowDown moves down the column');
    // the foot of the first column (Brachytherapy) goes on to the top of the next
    await S.eval("document.getElementById('labs-t-brachy').focus(); true"); await key('ArrowDown');
    const r2 = await focusId(), g2 = await geo(r2), gb = await geo('labs-t-brachy');
    ok(g2[0] > gb[0] + 100 && g2[1] < gb[1], 'ArrowDown at the foot of a column goes to the top of the next', { r2, g2, gb });
    await key('ArrowUp'); ok(await focusId() === 'labs-t-brachy', 'ArrowUp at the top of a column goes back to the foot of the one before');
    // Tab from a tile reaches the panel: Open, the pin, the set-up list (one stop); Tab off the list goes on to the next rack
    const cur = "(() => { const a = document.activeElement; return { id: a.id, in: !!a.closest('#labs-detail ol'), href: a.getAttribute('href') || '', band: a.closest('section.labs-band') ? a.closest('section.labs-band').id : '' }; })()";
    const tankIds = await J("BL.PRESETS.tank.map(p => '#tank-' + p.id)");
    await S.eval("document.getElementById('labs-t-tank').focus(); true"); await key('Tab');
    const t1 = await focusId(); await key('Tab'); const tp = await focusId(); await key('Tab');
    const t2 = await J(cur);
    const stopsSu = await J("document.querySelectorAll('#labs-detail ol a[tabindex=\"0\"]').length + ' of ' + document.querySelectorAll('#labs-detail ol a').length");
    await key('Tab'); const t3 = await J(cur);
    ok(t1 === 'labs-detail-open' && tp === 'labs-detail-pin' && t2.in && t2.href === tankIds[0] && t3.band === 'labsband-protect' && /^labs-t-/.test(t3.id), 'Tab from a tile: Open, the pin, the set-up list as one stop, then the next rack', { t1, tp, t2, t3 });
    ok(stopsSu === '1 of ' + tankIds.length, 'the set-up list holds one Tab stop', stopsSu);
    await S.eval("document.getElementById('labs-t-tank').focus(); true"); await key('Tab'); await key('Tab'); await key('Tab');
    await key('ArrowDown'); const a1 = await J(cur); await key('End'); const a2 = await J(cur); await key('Home'); const a3 = await J(cur); await key('ArrowDown');
    ok(a1.href === tankIds[1] && a2.href === tankIds[tankIds.length - 1] && a3.href === tankIds[0], 'in the set-up list ArrowDown, End and Home move', { a1: a1.href, a2: a2.href, a3: a3.href });
    await key('Tab', true); const a4 = await focusId(); await key('Tab'); const a5 = await J(cur); await key('Tab'); const a6 = await J(cur);
    ok(a4 === 'labs-detail-pin' && a5.href === tankIds[1] && a6.band === 'labsband-protect', 'the list keeps the set-up last focused, and Tab leaves it from any set-up for the next rack', { a4, a5: a5.href, a6 });
    await S.eval("document.getElementById('labs-t-tank').focus(); true"); await key('Tab'); await key('Tab'); await key('Tab');
    await key('Tab', true); await key('Tab', true); await key('Tab', true);
    ok(await focusId() === 'labs-t-tank', 'Shift Tab from the panel comes back to the tile');
    // "." pins the tile in focus and says so once; with single keys off it does nothing
    await said(); await S.eval("document.getElementById('labs-t-kv').focus(); true"); await key('.'); await sleep(100);
    const d1 = await J("{ pins: BL.pins.list(), pressed: document.getElementById('labs-pin-kv').getAttribute('aria-pressed') }"), s4 = await said();
    ok(d1.pins.indexOf('kv') >= 0 && d1.pressed === 'true' && s4.length === 1 && s4[0] === 'Kilovoltage pinned', '"." pins the section in focus and says so once', { d1, s4 });
    await S.eval("BL.ui.keys.single(false); document.getElementById('labs-t-qa').focus(); true"); await key('.'); await sleep(100);
    ok((await J('BL.pins.list()')).indexOf('qa') < 0 && (await said()).length === 0, '"." does nothing with single keys off');
    await S.eval('BL.ui.keys.single(true); true');
    await S.eval("document.getElementById('labs-t-mu').focus(); true"); await key('Enter'); await sleep(600);
    ok(await J('BL.route().name') === 'mu', 'Enter on a tile opens its section');

    // e. the sheet below 1100 px
    await size(1024, 768); await fresh('labs');
    await S.eval("document.getElementById('labs-su-tank').focus(); document.getElementById('labs-su-tank').click(); true"); await sleep(300);
    const sh = await J("(() => { const s = document.getElementById('labs-sheet'), su = document.getElementById('labs-su-tank'); return { open: !!s && !s.hidden && s.getBoundingClientRect().width > 0, exp: su.getAttribute('aria-expanded'), ctl: su.getAttribute('aria-controls'), links: s ? [...s.querySelectorAll('ol a')].map(a => a.getAttribute('href')) : [], pin: s && s.querySelector('#labs-sheet-pin') ? s.querySelector('#labs-sheet-pin').getAttribute('aria-label') : '', title: s ? s.querySelector('h2').textContent : '', inLi: !!(s && s.closest('li')) }; })()");
    ok(sh.open && sh.exp === 'true' && sh.ctl === 'labs-sheet' && sh.links.length === mk.presets.length && sh.title === 'Water tank' && sh.pin === 'Pin Water tank' && !sh.inLi, 'below 1100 px #labs-su-tank opens the set-ups in a sheet (aria-expanded, every set-up a link, the pin)', sh);
    await key('Escape'); await sleep(300);
    ok(await focusId() === 'labs-su-tank' && await J("document.getElementById('labs-su-tank').getAttribute('aria-expanded')") === 'false', 'Escape closes the sheet and gives the focus back to the count');
    // "." in the sheet pins its lab (the water tank is pinned in the fixture: it unpins, then pins again), and says so once
    await S.eval("document.getElementById('labs-su-tank').click(); true"); await sleep(300);
    await S.eval("document.querySelector('#labs-sheet ol a').focus(); true"); await said(); await key('.'); await sleep(100);
    const dp1 = await J("BL.pins.list().indexOf('tank') >= 0"), sd1 = await said(); await key('.'); await sleep(100);
    const dp2 = await J("BL.pins.list().indexOf('tank') >= 0"), sd2 = await said();
    ok(!dp1 && dp2 && sd1.length === 1 && sd1[0] === 'Water tank unpinned' && sd2.length === 1, '"." in the sheet pins its lab and says so once', { dp1, dp2, sd1, sd2 });
    // no Shift Tab from the sheet leaves the focus under it
    const under = [];
    await S.eval("document.querySelector('#labs-sheet .ui-sheet-title').focus(); true");
    for (let i = 0; i < 3; i++) { await key('Tab', true); if (await J(UNDER)) under.push('shift ' + i + ': ' + await focusId()); }
    // Tab off the sheet's end goes on to the next rack, not to the end of the page
    await S.eval("document.getElementById('labs-su-tank').click(); true"); await sleep(300);
    await S.eval("(() => { const l = [...document.querySelectorAll('#labs-sheet ol a')].find(a => a.getAttribute('tabindex') === '0'); l.focus(); return true; })()");
    await key('Tab'); await sleep(300); const so1 = await J(cur), so1u = await J(UNDER); if (so1u) under.push('tab: ' + so1.id);
    ok(so1.band === 'labsband-protect' && /^labs-t-/.test(so1.id) && !(await J("!document.getElementById('labs-sheet').hidden")), 'Tab off the end of the sheet goes on to the next rack and the sheet closes', so1);
    // arrows in a rack after the focus left the sheet
    await S.eval("document.getElementById('labs-su-tank').click(); true"); await sleep(300);
    await S.eval("document.getElementById('labs-t-kv').focus(); true"); await sleep(300);
    for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowLeft']) { await key(k); if (await J(UNDER)) under.push(k + ': ' + await focusId()); }
    ok(under.length === 0, 'with the sheet open at 1024 x 768 no Shift Tab, Tab or arrow key leaves the focus on an element under the sheet', under);
    // five openings: one sheet, no id twice
    for (const id of ['tank', 'mu', 'small', 'tank', 'kv']) { await S.eval("(() => { const b = document.getElementById('labs-su-" + id + "'); b.focus(); b.click(); return true; })()"); await sleep(200); }
    const one = await J("{ n: document.querySelectorAll('#labs-sheet').length, title: document.getElementById('labs-sheet-title').textContent, pin: document.getElementById('labs-sheet-pin').getAttribute('aria-label') }"), dups = await J(DUPS);
    ok(one.n === 1 && one.title === 'Kilovoltage' && one.pin === 'Pin Kilovoltage' && dups.length === 0, 'after five set-up counts are opened there is one #labs-sheet and no id appears twice', { one, dups: dups.slice(0, 5) });
    await key('Escape'); await sleep(300);
    ok(await J("document.querySelectorAll('#labs-sheet').length") === 1 && (await J(DUPS)).length === 0, 'after Escape there is still one sheet and no id twice');

    // f. labs-beamlab, and no id equal to a route
    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await size(w, h); await fresh('labs-beamlab', { wait: 1500 });
      const bl = await J("(() => { const hd = document.getElementById('labs-h-beamlab'), b = hd.getBoundingClientRect(), top = document.querySelector('header.top').getBoundingClientRect().bottom; return { f: document.activeElement === hd, top: Math.round(b.top), bar: Math.round(top), H: innerHeight }; })()");
      ok(bl.f && bl.top >= bl.bar && bl.top < bl.H - 40, 'labs-beamlab at ' + w + ' x ' + h + ': the Beam lab heading has the focus and is in view under the top bar', bl);
    }
    const ids = await J("(() => { const groups = BL.GROUPS.map(g => g[0]); return [...document.querySelectorAll('[id]')].map(e => e.id).filter(id => BL.views[id] || groups.some(g => id === 'labs-' + g)); })()");
    ok(ids.length === 0, 'no element id equals a route string', ids);

    // g. phones: the chips wrap, nothing sideways, full tiles of at least 96 px with the whole blurb, 36 px targets
    for (const [w, h] of [[375, 812], [320, 640]]) {
      await size(w, h); await fresh('labs');
      const ph = await J(`(() => { const W = document.documentElement.clientWidth, chips = [...document.querySelectorAll('#labs-chips button')].map(b => Math.round(b.getBoundingClientRect().top));
        const tiles = [...document.querySelectorAll('li.labs-tile')], small = [...document.querySelectorAll('#labs-chips button, li.labs-tile button, #labs-filter')].map(e => [e.id, Math.round(e.getBoundingClientRect().height), Math.round(e.getBoundingClientRect().width)]).filter(x => x[1] < 36 || x[2] < 36);
        const clamp = [...document.querySelectorAll('.labs-blurb')].filter(p => { const s = getComputedStyle(p); return p.scrollHeight > p.clientHeight + 1 || (s.webkitLineClamp && s.webkitLineClamp !== 'none'); }).length;
        const wide = [...document.querySelectorAll('#view *')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > W + 1 || b.left < -1) && !e.closest('.sr'); }).map(e => e.id || e.className).slice(0, 4);
        return { docW: document.documentElement.scrollWidth, W, rows: new Set(chips).size, minTile: Math.min(...tiles.map(t => t.getBoundingClientRect().height)), small, clamp, wide }; })()`);
      ok(ph.docW <= ph.W && ph.wide.length === 0, 'at ' + w + ' x ' + h + ' nothing is cut at the side', ph);
      ok(ph.rows >= 2, 'at ' + w + ' x ' + h + ' the chips wrap', ph.rows);
      ok(ph.minTile >= 96 && ph.clamp === 0, 'at ' + w + ' x ' + h + ' every tile is at least 96 px with its whole blurb', ph);
      ok(ph.small.length === 0, 'at ' + w + ' x ' + h + ' the targets are at least 36 px', ph.small.slice(0, 6));
    }

    // h. 150 % text with roomy spacing: the tiles grow, nothing overlaps or is cut, the page scrolls
    for (const [w, h, attrs] of [[1440, 900, { 'data-text': '150', 'data-space': 'roomy' }], [1024, 768, { 'data-text': '150' }], [375, 812, { 'data-text': '150', 'data-space': 'roomy' }]]) {
      await size(w, h); await fresh('labs');
      for (const [k, v] of Object.entries(attrs)) await S.eval("document.documentElement.setAttribute('" + k + "', '" + v + "'); true");
      await sleep(500);
      const t = await J(`(() => { const tiles = [...document.querySelectorAll('li.labs-tile')], over = [], cut = [];
        for (const li of tiles) { const parts = [...li.querySelectorAll('.labs-a, .labs-su, .labs-pin, .labs-lit, .labs-next')].map(e => [e, e.getBoundingClientRect()]).filter(x => x[1].width > 0);
          for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) { const a = parts[i][1], b = parts[j][1], ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (ox > 1 && oy > 1) over.push(li.dataset.labsId + ':' + parts[i][0].className + ' x ' + parts[j][0].className); }
          const r = li.getBoundingClientRect(); for (const [e, b] of parts) if (b.right > r.right + 1 || b.bottom > r.bottom + 1) cut.push(li.dataset.labsId + ':' + e.className); }
        const heads = [...document.querySelectorAll('.labs-band-h')].filter(hd => { const t = hd.querySelector('.labs-band-t').getBoundingClientRect(), k = hd.querySelector('.labs-band-k'); if (!k) return false; const kb = k.getBoundingClientRect(); return Math.min(t.right, kb.right) - Math.max(t.left, kb.left) > 1 && Math.min(t.bottom, kb.bottom) - Math.max(t.top, kb.top) > 1; }).map(hd => hd.id);
        return { over: over.slice(0, 5), cut: cut.slice(0, 5), heads, scrolls: document.documentElement.scrollHeight > innerHeight, docW: document.documentElement.scrollWidth, W: document.documentElement.clientWidth, minH: Math.min(...tiles.map(li => li.getBoundingClientRect().height)) }; })()`);
      ok(t.over.length === 0 && t.cut.length === 0 && t.heads.length === 0 && t.docW <= t.W && t.scrolls, 'at ' + w + ' x ' + h + ' with ' + JSON.stringify(attrs) + ' nothing overlaps or is cut and the page scrolls', t);
    }

    // j. the last run on the panel's plate: under its mark, with lettered axes; the stored read-outs under it
    await size(1440, 900); await fresh('labs', { extra: RETURNING + LASTRUN });
    const lr = await J(`(() => { const m = document.querySelector('#labs-detail .labs-run-mark'), p = document.querySelector('#labs-detail .labs-plot'); if (!m || !p) return { none: true };
      const a = m.getBoundingClientRect(), pa = p.querySelector('.labs-plot-area, canvas') || p, b = pa.getBoundingClientRect(), L = BL.store.get('lastRun');
      return { overlap: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5 && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5, plotH: Math.round(b.height),
        ticks: [...p.querySelectorAll('.labs-tk')].map(t => t.textContent), chart: p.classList.contains('is-chart'),
        reads: [...document.querySelectorAll('#labs-detail .labs-read')].map(r => [r.querySelector('.labs-read-l').textContent, r.querySelector('.labs-read-v').textContent, (r.querySelector('.labs-read-u') || { textContent: '' }).textContent.trim()]),
        want: L.lead.map(r => [r.label, r.value, r.unit]) }; })()`);
    ok(!lr.none && !lr.overlap && lr.plotH >= 60, 'the last run: the mark does not overlap the plot', lr);
    ok(lr.chart || (lr.ticks.length === 4 && /%$/.test(lr.ticks[0]) && /cm$/.test(lr.ticks[3])), 'the last run: the axes are lettered with their units (or drawn by the plate chart)', lr.ticks);
    ok(JSON.stringify(lr.reads) === JSON.stringify(lr.want), 'the last run: the read-outs under the plate are the stored strings', { got: lr.reads, want: lr.want });

    // k. an area's address opens on that area: its rack's name has the focus and the accent rule, the panel shows a section of it
    for (const g of ['beamlab', 'planning', 'imaging']) {
      await fresh('labs-' + g);
      const a = await J("(() => { const b = document.querySelector('.labs-band.is-asked'), sh = BL.launcher.shown(), li = sh && document.getElementById('labs-t-' + sh).closest('section'), t = document.querySelector('.labs-a[tabindex=\"0\"]'); return { asked: b && b.id, at: document.activeElement.id, shown: sh, of: li && li.id, stop: t && t.closest('section').id, n: document.querySelectorAll('.labs-band.is-asked').length, rule: b ? getComputedStyle(b.querySelector('.labs-band-h')).boxShadow : '' }; })()");
      ok(a.asked === 'labsband-' + g && a.n === 1 && a.at === 'labs-h-' + g && a.of === 'labsband-' + g && a.stop === 'labsband-' + g && /3px 0px 0px 0px/.test(a.rule), 'labs-' + g + ' opens on its own rack: the name has the focus and the rule, the panel shows a section of it', a);
    }

    // l. a filter that matches nothing: the panel goes, the line is the state, the page keeps its width
    await size(1440, 900); await fresh('labs');
    const w0 = await J('document.documentElement.clientWidth');
    await S.eval("(() => { const i = document.getElementById('labs-filter'); i.value = 'zzqq'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()"); await sleep(200);
    const em = await J("{ W: document.documentElement.clientWidth, aside: Math.round(document.getElementById('labs-detail').getBoundingClientRect().width), empty: document.getElementById('labs-result').classList.contains('is-empty'), text: document.getElementById('labs-result').textContent, fs: parseFloat(getComputedStyle(document.getElementById('labs-result')).fontSize) }");
    ok(em.aside === 0 && em.empty && /No section matches/.test(em.text) && em.W === w0, 'a filter that matches nothing hides the panel, shows the empty state and keeps the page width', Object.assign({ w0 }, em));

    // m. a newcomer: the panel shows the lab of the suggested mission (the suggestion of 3.0.2), else the pathway's first lab
    await fresh('labs', { extra: '' });
    const nc = await J("{ shown: BL.launcher.shown(), sug: (BL.syllabus.suggestMission(BL.role()) || {}).section || null }");
    ok(nc.sug ? nc.shown === nc.sug : !!nc.shown, "a newcomer's panel shows the suggested mission's lab", nc);
    ok(!nc.sug || await J("document.getElementById('labs-next').textContent") === 'Suggested', 'with nothing opened yet the mark reads "Suggested", not "Next step"', nc);

    // n. the page has one set of rules: of the sheets before its own only the arrival mark names it, and with that taken out the
    //    computed styles are the same
    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await size(w, h); await fresh('labs');
      const LEAK = `(() => { const P = ['display', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-left-radius', 'background-color', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-left', 'row-gap', 'column-gap', 'width', 'height', 'color', 'overflow-wrap', 'font-size'];
        const els = ['li[data-labs-id=tank]', 'li[data-labs-id=data]', '#labs-pin-tank', '#labs-pin-data', '#labs-t-tank', '#labs-b-tank', '#labsband-beamlab', '#labs-su-tank', '.labs-txt'].map(s => document.querySelector(s)).filter(Boolean);
        return els.map(e => P.map(p => getComputedStyle(e)[p.replace(/-([a-z])/g, (m, c) => c.toUpperCase())]).join('|')); })()`;
      const before = await J(LEAK);
      const cut = await J(`(() => { const n = []; for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch (e) { continue; } const start = [...rules].findIndex(r => r.selectorText === '.labs-page'); if (start < 0) continue;
        for (let i = start - 1; i >= 0; i--) { const r = rules[i]; if (r.selectorText && /[.]labs-/.test(r.selectorText)) { n.push(r.selectorText); sh.deleteRule(i); } else if (r.cssRules) { for (let j = r.cssRules.length - 1; j >= 0; j--) if (r.cssRules[j].selectorText && /[.]labs-/.test(r.cssRules[j].selectorText)) { n.push(r.cssRules[j].selectorText); r.deleteRule(j); } } } } return n; })()`);
      await sleep(200);
      const after = await J(LEAK), diff = before.map((b, i) => b === after[i] ? null : i).filter(x => x !== null);
      ok(cut.every(x => /:focus/.test(x)) && diff.length === 0, 'at ' + w + ' x ' + h + ' no older rule lays out All labs (' + cut.length + ' earlier rule names it: the arrival mark) and it looks the same without', { cut, diff: diff.map(i => [before[i], after[i]]) });
    }

    // i. lit windows draw in two colours only
    await size(1440, 900); await fresh('labs');
    const lc = await J(`(() => { const probe = c => { const s = document.createElement('span'); s.style.color = 'var(' + c + ')'; document.querySelector('.labs-flow').appendChild(s); const v = getComputedStyle(s).color; s.remove(); return v; };
      const ok = new Set([probe('--screen-ink'), probe('--screen-accent')]), seen = new Set();
      for (const el of document.querySelectorAll('#view .gl-lit svg *')) { const s = getComputedStyle(el); for (const v of [s.stroke, s.fill]) if (v && v !== 'none' && !/rgba\\(.*,\\s*0\\)$/.test(v)) seen.add(v); }
      return { ok: [...ok], seen: [...seen] }; })()`);
    ok(lc.seen.length > 0 && lc.seen.every(c => lc.ok.indexOf(c) >= 0), 'the lit windows draw in --screen-ink and --screen-accent only', lc);
  } catch (e) {
    ok(false, 'the real-browser checks ran to the end', String(e && e.stack || e).slice(0, 400));
  } finally { await S.close(); }
}

// ------------------------------------------------------------------ 2. the stand-in browser
const { boot } = await import('./dom.mjs');
{
  const app = boot({ mods: 'all', content: 'all', quiet: true }), BL = app.BL, doc = app.document;
  const $ = s => doc.querySelector(s), $$ = s => doc.querySelectorAll(s);
  BL.store.set('roleSkip', true); BL.store.set('tourDone', true);
  app.visit('labs');
  const tiles = $$('li.labs-tile').map(li => li.getAttribute('data-labs-id'));
  const all = BL.sections(null, true).map(s => s.id).filter(id => id !== 'home');
  ok(tiles.length === 42 && new Set(tiles).size === 42 && tiles.indexOf('home') < 0 && all.every(id => tiles.indexOf(id) >= 0), 'all 42 sections appear once each, and Home is not among them', { n: tiles.length, missing: all.filter(id => tiles.indexOf(id) < 0) });
  const bad1 = [];
  let sum = 0;
  for (const id of tiles) {
    const m = BL.meta(id), li = $('#labs-t-' + id).closest('li'), su = $('#labs-su-' + id);
    if (!li.querySelector('.gl-lit')) bad1.push(id + ': no glyph');
    if ($('#labs-t-' + id).textContent.trim() !== m.title) bad1.push(id + ': name');
    const n = (BL.PRESETS[id] || []).length;      // what the lab lists
    if (n > 0) { sum += n; if (!su || su.querySelector('.labs-su-n').textContent !== String(n)) bad1.push(id + ': count'); }
    else if (su) bad1.push(id + ': a count without set-ups');
    if (m.setups !== (BL.PRESETS[id] || []).length) bad1.push(id + ': meta ' + m.setups + ' vs presets ' + (BL.PRESETS[id] || []).length);
  }
  const presets = Object.keys(BL.PRESETS).reduce((a, k) => a + BL.PRESETS[k].length, 0);
  ok(bad1.length === 0, 'every tile has its glyph, name and set-up count from BL.meta', bad1.slice(0, 6));
  ok(sum === presets && sum === 480, 'the set-up counts add up to BL.PRESETS (480)', { sum, presets });
  ok($$('#labs-bands > section').map(s => s.id).join() === ORDER.map(g => 'labsband-' + g).join(), 'the racks in their order', $$('#labs-bands > section').map(s => s.id));
  ok(!!$('#labs-filter') && !!$('label[for="labs-filter"]') && $$('#labs-chips button').length === 4 && $('#labs-chips').getAttribute('role') === 'group', 'the labelled filter and the four chips');
  ok(!!$('aside#labs-detail') && !!$('#labs-detail-open'), 'the detail panel with its Open link');
  const k = BL.ui.keys.list ? BL.ui.keys.list().find(x => x.id === 'labs-pin') : null;
  ok(!!k && JSON.stringify(k.keys).indexOf('.') >= 0, 'the key "." is in ui.keys (labs-pin)', k ? k.keys : null);
  // the chips in the stand-in
  BL.store.set('pins', ['tank', 'mu']); app.click('#labs-chip-pins');
  ok($$('li.labs-tile').filter(li => !li.hidden).map(li => li.getAttribute('data-labs-id')).sort().join() === 'mu,tank', 'Pinned shows the pinned sections');
  app.click('#labs-chip-all');
  ok($$('li.labs-tile').filter(li => !li.hidden).length === 42 && $$('section.labs-band').every(s => !s.hidden), 'All shows every section again');
  app.visit('labs-nosuch');
  ok(!!$('#unknown-arg') && $$('li.labs-tile').length === 42 && !$('.labs-band.is-asked'), 'an unknown area: the whole list and the line that names it');
  app.visit('labs-imaging');
  ok(!!$('#labsband-imaging') && $$('li.labs-tile').length === 42 && !$('#unknown-arg'), 'labs-imaging is a known area');
  const errs = app.errors ? app.errors.filter(e => /launcher|view:labs/.test(String(e.file))) : [];
  ok(errs.length === 0, 'no error from the launcher', errs.map(e => e.file + ' ' + (e.error && e.error.message)));
}

console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
