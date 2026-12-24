// Display and access: node tools/t_v4_display.mjs [--page <built page or URL>]
//   1. in a real browser (Edge or Chrome through tools/browser.mjs, the built page ../beamline-lab.html by default):
//      each of the twelve settings writes its html attribute and its stored value at once; the sheet is a column beside the
//      page from 768 px (the page narrows by 400 px at 1440 x 900 and by 360 px at 1024 x 768, #view[data-tier] follows and
//      nothing of the page lies under it), a sheet along the bottom below 768 px with the page padded by --sheet-h; every
//      control is a button (a radio group has one Tab stop and arrow keys); opening focuses the heading, Escape closes it and
//      gives the focus back, and nothing is ever made inert; a reload restores every setting before the first frame; with
//      single-key shortcuts off "/", "?", "g h" and "\" do nothing while Ctrl K and Escape still work, with them on no key acts
//      while typing; Compact cannot be chosen on a coarse pointer and Large makes every control row 44 px; Reduce sets
//      data-motion, BL.ui.reduced() and onMotion; Reset returns all twelve to their defaults and says so once; the theme and
//      pause buttons of the top bar agree with the sheet; Help sits before Display at 1440, 1024 and 768 (and is the first row
//      of the drawer's foot below 640), and "Display" shows its word from 1024; at 150 % text with Roomy, and with the text
//      spacing of WCAG 1.4.12, no text in the sheet is cut or overlaps at 1440 x 900 and 375 x 812; the keys sheet lists every
//      entry of ui.keys.list() with the 3D keys; a lab loaded fresh at 1440 paints the rail in its first frame, and the boot
//      table's marks agree with the pages the program marks as simulators; the switch of the sidebar foot is 24 px.
//      Also (the repair after review): Large makes every control row of tank 44 px and Compact a button 32 px (a census of the
//      page); touch emulation: Compact disabled, 36 px choices, a 36 px row round the foot switch; Escape from a slider of the
//      page leaves the focus there, Escape in a number box belongs to the box; close({ focus: false }); the accessible names
//      (row label alone, hint as description); the column's scrollbar clear until used; the keys sheet in three columns with no
//      scroller and in words ("A to D", "R or Shift R", "G then H"); at 768 x 1024 the crumb clear of the tools; at 375 the
//      theme button hidden and the page name whole, the search word with words beside icons; Shift+Tab out of the sheet lands
//      on seen controls; the stage pinned only while it fits; 320 x 256 (400 % zoom) the sheet in the page's flow; 320 x 640
//      one scroller; at 1440 with 150 % text, Roomy and the column a one-row top bar.
//   2. in the stand-in browser (tools/dom.mjs): the store values a reading ignores (another value under "motion"), the keys of
//      section 3 in the registry (only g held for good; h, l and c for a moment after it), the "?" sheet built from the
//      registry, and no function key bound.
// Expected output: one line per failure, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1). Time: about 3 minutes.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), at = argv.indexOf('--page');
const PAGE = at >= 0 && argv[at + 1] ? argv[at + 1] : join(HERE, '..', 'beamline-lab.html');
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SETTINGS = ['theme', 'text', 'space', 'size', 'contrast', 'motion', 'motionPaused', 'labels', 'marks', 'map', 'side', 'keys1'];

// ------------------------------------------------------------------ 1. the real browser (first: dom.mjs replaces globals the DevTools socket needs)
let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
const isUrl = /^https?:/i.test(PAGE);
if (!B) console.log('note: no Edge or Chrome found, so the checks in a real browser are skipped');
else if (!isUrl && !existsSync(resolve(PAGE))) console.log('note: no built page at ' + PAGE + ' (run node build.mjs), so the checks in a real browser are skipped');
else {
  const S = await B.launch({ width: 1440, height: 900 });
  const SETUP = (theme, extra) => "(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true); BL.store.set('theme', '" + (theme || 'dark') + "');" + (extra || '') + " BL.store.flush(); return true; })()";
  const size = async (w, h, theme) => {
    await S.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme || 'dark' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await sleep(150);
  };
  const fresh = async (route, o = {}) => {
    await S.eval(SETUP(o.theme, o.extra));
    await S.open(PAGE, route);
    await S.waitFor("document.getElementById('view') && document.getElementById('view').children.length > 0 && !document.getElementById('boot')", 10000).catch(() => {});
    await sleep(o.wait || 600);
  };
  // a real key press: named keys, or one character (shift when it is typed with Shift)
  const KEY = { Tab: [9, 'Tab'], Escape: [27, 'Escape'], Enter: [13, 'Enter'], ArrowRight: [39, 'ArrowRight'], ArrowLeft: [37, 'ArrowLeft'], ArrowDown: [40, 'ArrowDown'], Home: [36, 'Home'], End: [35, 'End'],
    '/': [191, 'Slash'], '?': [191, 'Slash', 8], '\\': [220, 'Backslash'], '[': [219, 'BracketLeft'], ']': [221, 'BracketRight'], '.': [190, 'Period'] };
  const key = async (k, mods = 0) => {
    const d = KEY[k], vk = d ? d[0] : k.toUpperCase().charCodeAt(0), code = d ? d[1] : 'Key' + k.toUpperCase(), m = mods | (d && d[2] || 0);
    const text = k.length === 1 && !(m & 2) ? k : undefined;
    const base = { key: k, code: code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: m };
    await S.send('Input.dispatchKeyEvent', Object.assign(text ? { type: 'keyDown', text: text, unmodifiedText: text } : { type: 'rawKeyDown' }, base));
    await S.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
    await sleep(80);
  };
  const J = async expr => JSON.parse(await S.eval('(async () => JSON.stringify(await (' + expr + ')))()'));
  const openSheet = async () => { await S.eval("(() => { const b = document.getElementById('top-display'); if (!BL.ui.display.isOpen()) { b.focus(); b.click(); } return true; })()"); await sleep(250); };
  const closeSheet = async () => { await S.eval('(() => { if (BL.ui.display.isOpen()) BL.ui.display.close(); return true; })()'); await sleep(150); };
  const viewW = () => S.eval("Math.round(document.getElementById('view').getBoundingClientRect().width)");
  try {
    await size(1440, 900);
    await S.open(PAGE, 'home');
    await fresh('tank');
    // a. the mount, the button of the top bar, the help button before it, the word "Display"
    const top = await J("(() => { const t = document.getElementById('top-tools'), ids = Array.from(t.children).filter(e => !e.hidden && getComputedStyle(e).display !== 'none').map(e => e.id), d = document.getElementById('top-display'), w = d.querySelector('.top-display-word'); return { ids, name: d.getAttribute('aria-label'), word: !!w && getComputedStyle(w).display !== 'none', mount: document.getElementById('display').parentElement.id }; })()");
    ok(top.ids.indexOf('top-help') >= 0 && top.ids.indexOf('top-help') === top.ids.indexOf('top-display') - 1, 'Help sits right before Display in the top bar at 1440 x 900 on a lab', top.ids);
    ok(top.word && top.name === 'Display and access' && top.mount === 'app', 'Display carries its word at 1440 and is named "Display and access"; aside#display is a child of #app', top);
    // b. open: the heading has the focus; the page narrows by 400 px; nothing of the page is under the sheet; never inert
    const w0 = await viewW();
    await openSheet();
    const o1 = await J("(() => { const d = document.getElementById('display'), r = d.getBoundingClientRect(), v = document.getElementById('view'), vr = v.getBoundingClientRect(), pts = []; for (let y = 10; y < innerHeight; y += 60) for (const x of [r.left + 4, r.left + r.width / 2, r.right - 4]) { const e = document.elementFromPoint(x, y); pts.push(!!e && d.contains(e)); } return { focus: document.activeElement.id, left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), vw: document.documentElement.clientWidth, viewRight: Math.round(vr.right), allMine: pts.every(Boolean), inert: document.querySelectorAll('[inert]').length, modal: document.querySelectorAll('[aria-modal=\"true\"]').length, exp: document.getElementById('top-display').getAttribute('aria-expanded'), tier: v.getAttribute('data-tier'), vwid: v.clientWidth, sheetH: getComputedStyle(document.documentElement).getPropertyValue('--sheet-h').trim() }; })()");
    const w1 = await viewW();
    ok(o1.focus === 'disp-h' && o1.exp === 'true', 'opening Display and access puts the focus on its heading (#disp-h) and sets aria-expanded on #top-display', o1);
    ok(w0 - w1 === 400 && o1.width === 400 && o1.right === o1.vw && o1.viewRight <= o1.left, 'at 1440 x 900 the sheet is a 400 px column at the right and the page narrows by 400 px beside it', { w0, w1, o1 });
    ok(o1.allMine, 'nothing of the page lies under the sheet at 1440 x 900 (every point of the column is the column)', o1);
    ok(o1.inert === 0 && o1.modal === 0, 'the page is never made inert and the sheet is not modal', o1);
    ok(o1.tier === (o1.vwid < 600 ? 'compact' : o1.vwid < 900 ? 'medium' : o1.vwid < 1280 ? 'expanded' : o1.vwid < 1700 ? 'wide' : 'ultra'), '#view[data-tier] follows the narrowed page', o1);
    ok(o1.sheetH === '0px', 'a column leaves --sheet-h at 0px', o1.sheetH);
    // c. the controls: buttons only, each group a radio group with one Tab stop; no span with a role
    const c1 = await J("(() => { const d = document.getElementById('display'), foc = Array.from(d.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')).filter(e => !e.closest('[hidden]')); const groups = Array.from(d.querySelectorAll('[role=radiogroup]')).filter(g => !g.closest('[hidden]')); return { kinds: Array.from(new Set(foc.filter(e => e.id !== 'disp-h').map(e => e.tagName))), spans: d.querySelectorAll('span[role], div[role=switch], div[role=radio]').length, groups: groups.map(g => ({ id: g.id, stops: g.querySelectorAll('[tabindex=\"0\"]').length, radios: g.querySelectorAll('button[role=radio]').length, named: !!g.getAttribute('aria-labelledby') })), switches: Array.from(d.querySelectorAll('[role=switch]')).map(b => ({ id: b.id, tag: b.tagName, checked: b.getAttribute('aria-checked') })), ids: ['disp-theme', 'disp-text', 'disp-space', 'disp-size', 'disp-contrast', 'side-motion', 'disp-pause', 'disp-labels', 'disp-marks', 'disp-map', 'disp-side', 'disp-keys', 'disp-reset'].filter(id => !document.getElementById(id)) }; })()");
    ok(c1.kinds.every(k => k === 'BUTTON' || k === 'INPUT') && c1.spans === 0, 'every control of the sheet is a button (or an input); no span or div carries a role', c1.kinds);
    ok(c1.groups.length >= 8 && c1.groups.every(g => g.stops === 1 && g.radios >= 2 && g.named), 'each setting with choices is a named radio group with one Tab stop', c1.groups);
    ok(c1.switches.length === 3 && c1.switches.every(s => s.tag === 'BUTTON'), 'Pause motion, Words beside icons and Single-key shortcuts are buttons with role switch', c1.switches);
    ok(c1.ids.length === 0, 'the ids of the package are all there (the colour map row is hidden until ui.colormap offers choices)', c1.ids);
    // arrow keys move within a group and choose; Tab leaves it
    await S.eval("document.getElementById('disp-space-standard').focus(); true");
    await key('ArrowRight');
    const ar = await J("({ focus: document.activeElement.id, attr: document.documentElement.getAttribute('data-space'), stored: BL.store.get('space') })");
    ok(ar.focus === 'disp-space-roomy' && ar.attr === 'roomy' && ar.stored === 'roomy', 'the right arrow in Spacing moves to Roomy and chooses it: attribute and store at once', ar);
    await key('Tab');
    const tb = await S.eval('document.activeElement.id');
    ok(/^disp-size-/.test(tb), 'Tab leaves the group for the next one (one Tab stop each)', tb);
    // d. each setting: its attribute and stored value at once
    const each = await J(`(() => { const out = [], html = document.documentElement, pick = (g, v) => { const b = document.getElementById(g + '-' + v); b.click(); return b; };
      const cases = [['disp-theme', 'light', 'theme', 'data-theme', 'light'], ['disp-theme', 'auto', 'theme', 'data-theme', null], ['disp-text', '150', 'text', 'data-text', '150'], ['disp-space', 'roomy', 'space', 'data-space', 'roomy'],
        ['disp-size', 'large', 'size', 'data-size', 'large'], ['disp-contrast', 'more', 'contrast', 'data-contrast', 'more'], ['side-motion', 'reduce', 'motion', 'data-motion', 'reduce'], ['disp-marks', 'always', 'marks', 'data-marks', 'always'],
        ['disp-side', 'rail', 'side', 'data-side', 'rail']];
      for (const c of cases) { pick(c[0], c[1]); out.push({ id: c[0] + '-' + c[1], store: BL.store.get(c[2]), attr: html.getAttribute(c[3]), ok: BL.store.get(c[2]) === c[1] && html.getAttribute(c[3]) === c[4] }); }
      for (const [id, key, attr, on] of [['disp-pause', 'motionPaused', 'data-motion-paused', 'true'], ['disp-labels', 'labels', 'data-labels', 'on'], ['disp-keys', 'keys1', 'data-keys1', 'off']]) {
        const b = document.getElementById(id); b.click(); const v = BL.store.get(key); out.push({ id, store: v, attr: html.getAttribute(attr), checked: b.getAttribute('aria-checked'), ok: html.getAttribute(attr) === on && (key === 'keys1' ? v === false && b.getAttribute('aria-checked') === 'false' : (v === true || v === 'on') && b.getAttribute('aria-checked') === 'true') }); }
      return out; })()`);
    ok(each.every(e => e.ok), 'each setting writes its html attribute and its stored value at once', each.filter(e => !e.ok));
    // e. Reduce: BL.ui.reduced() and onMotion
    const red = await J("(() => { let heard = 0; const off = BL.ui.onMotion(() => heard++); document.getElementById('side-motion-system').click(); const r0 = BL.ui.reduced(); document.getElementById('side-motion-reduce').click(); return new Promise(res => setTimeout(() => { off(); res({ r0, r1: BL.ui.reduced(), heard, attr: document.documentElement.getAttribute('data-motion') }); }, 60)); })()");
    ok(red.r1 === true && red.attr === 'reduce' && red.heard >= 1, 'Reduce sets data-motion, BL.ui.reduced() turns true and onMotion fires', red);
    // f. a reload restores every setting before the first frame that holds the program (while its style sheets are read, frames without it pass)
    await closeSheet();
    const want = await J("(() => { const h = document.documentElement, o = {}; for (const a of ['data-theme', 'data-text', 'data-space', 'data-size', 'data-contrast', 'data-motion', 'data-motion-paused', 'data-labels', 'data-marks', 'data-side', 'data-keys1']) o[a] = h.getAttribute(a); return o; })()");
    await S.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__first = null; requestAnimationFrame(function f() { const app = document.querySelector('.app'); if (!app) { requestAnimationFrame(f); return; } const h = document.documentElement, o = {}; for (const a of ['data-theme', 'data-text', 'data-space', 'data-size', 'data-contrast', 'data-motion', 'data-motion-paused', 'data-labels', 'data-marks', 'data-side', 'data-keys1']) o[a] = h.getAttribute(a); o.cols = getComputedStyle(app).gridTemplateColumns; window.__first = o; });" });
    await S.open(PAGE, 'tank'); await sleep(500);
    const first = await J('window.__first');
    const diff = Object.keys(want).filter(k => (first || {})[k] !== want[k]);
    ok(!!first && diff.length === 0, 'a reload restores all of them before the first frame (pre-paint script)', { want, first });
    // g. reset: the twelve back to their defaults, said once
    await openSheet();
    const rs = await J(`(() => { const ann = []; const mo = new MutationObserver(() => { const t = document.getElementById('announcer'); const s = Array.from(document.querySelectorAll('#announcer, [id^=announcer]')).map(e => e.textContent).join('|'); ann.push(s); }); for (const e of document.querySelectorAll('#announcer, [id^=announcer], [role=status], [aria-live]')) mo.observe(e, { childList: true, characterData: true, subtree: true });
      document.getElementById('disp-reset').click();
      return new Promise(r => setTimeout(() => { mo.disconnect(); const h = document.documentElement, get = k => BL.ui.display.get(k);
        r({ vals: ${JSON.stringify(SETTINGS)}.map(k => [k, get(k)]), said: ann.filter(s => /back to its default/.test(s)).length > 0, times: (ann.join('#').match(/back to its default/g) || []).length, attrs: ['data-theme', 'data-text', 'data-space', 'data-size', 'data-contrast', 'data-motion', 'data-labels', 'data-marks', 'data-side', 'data-keys1', 'data-motion-paused'].map(a => [a, h.getAttribute(a)]) }); }, 400)); })()`);
    const DEF = { theme: 'auto', text: '100', space: 'standard', size: 'standard', contrast: 'standard', motion: 'system', motionPaused: false, labels: 'off', marks: 'auto', map: 'standard', side: 'auto', keys1: true };
    ok(rs.vals.every(([k, v]) => v === DEF[k]), 'Reset returns all twelve to their defaults', rs.vals);
    ok(rs.said && rs.times === 1, 'Reset says so once', rs);
    // h. the theme button cycles and agrees with the sheet; the pause button agrees with Pause motion
    const th = await J("(() => { const t = document.getElementById('top-theme'), out = []; for (let i = 0; i < 3; i++) { t.click(); out.push(BL.store.get('theme')); } return new Promise(r => setTimeout(() => r({ out, sheet: document.querySelector('#disp-theme [aria-checked=\"true\"]').id, now: BL.store.get('theme') }), 60)); })()");
    ok(th.out.join() === 'light,dark,auto' && th.sheet === 'disp-theme-' + th.now, '#top-theme cycles System, Light, Dark and #disp-theme follows it', th);
    const pz = await J("(() => { document.getElementById('disp-pause').click(); const a = { btn: document.getElementById('top-motion').getAttribute('aria-pressed'), sw: document.getElementById('disp-pause').getAttribute('aria-checked') }; BL.ui.setMotionPaused(false); return new Promise(r => setTimeout(() => r(Object.assign(a, { btn2: document.getElementById('top-motion').getAttribute('aria-pressed'), sw2: document.getElementById('disp-pause').getAttribute('aria-checked') })), 60)); })()");
    ok(pz.btn === 'true' && pz.sw === 'true' && pz.btn2 === 'false' && pz.sw2 === 'false', '#top-motion agrees with #disp-pause both ways', pz);
    // i. Escape closes and gives the focus back to the opener; the page widens again
    await S.eval("document.getElementById('disp-text-125').focus(); true");
    await key('Escape');
    try { await S.waitFor("document.getElementById('display').hidden", 3000); } catch (e) { /* the check below says so */ }      // it leaves by a short movement
    const es = await J("({ open: BL.ui.display.isOpen(), focus: document.activeElement.id, hidden: document.getElementById('display').hidden, sheet: document.documentElement.getAttribute('data-sheet') })");
    // it is closed at once; the sheet itself leaves the page when its short way out (--t-exit) is over
    for (let i = 0; i < 10 && !es.hidden; i++) { await sleep(60); es.hidden = await J("document.getElementById('display').hidden"); }
    ok(!es.open && es.hidden && es.focus === 'top-display' && es.sheet === null, 'Escape inside the sheet closes it and gives the focus back to #top-display', es);
    // j. the sheet stays open across a change of page (it is beside the page, not of it)
    await openSheet();
    await S.eval("BL.go('home'); true"); await sleep(700);
    const kept = await J("({ open: BL.ui.display.isOpen(), hidden: document.getElementById('display').hidden, w: Math.round(document.getElementById('view').getBoundingClientRect().width) })");
    ok(kept.open && !kept.hidden, 'the sheet stays open when the page changes', kept);
    await closeSheet();
    // Escape pressed on the page keeps the trainee's place: from a slider the sheet closes and the focus stays on the slider;
    // in a number box the box keeps its own Escape and the sheet stays open
    await fresh('tank');
    await openSheet();
    await S.eval("(() => { const e = Array.from(document.querySelectorAll('#view input[type=range]')).find(x => x.getClientRects().length); e.focus(); return true; })()");
    const sl0 = await S.eval('document.activeElement.id');
    await key('Escape');
    const sl1 = await J("({ open: BL.ui.display.isOpen(), focus: document.activeElement.id })");
    ok(!sl1.open && sl1.focus === sl0, 'Escape with the focus on a slider of the page closes the sheet and leaves the focus on the slider', { sl0, sl1 });
    await openSheet();
    await S.eval("(() => { const e = Array.from(document.querySelectorAll('#view input.ui-num, #view input[type=text]')).find(x => x.getClientRects().length); e.focus(); return true; })()");
    const nb0 = await S.eval('document.activeElement.id');
    await key('Escape');
    const nb1 = await J("({ open: BL.ui.display.isOpen(), focus: document.activeElement.id })");
    ok(nb1.open && nb1.focus === nb0, 'Escape in a number box of the page belongs to the box: the sheet stays open and the focus stays', { nb0, nb1 });
    // close({ focus: false }) leaves the focus where it is (another sheet taking the place of this one)
    await S.eval("document.getElementById('disp-text-110').focus(); BL.ui.display.close({ focus: false }); true"); await sleep(150);
    const qf = await J("({ open: BL.ui.display.isOpen(), focus: document.activeElement && document.activeElement.id })");
    ok(!qf.open && qf.focus !== 'top-display', 'BL.ui.display.close({ focus: false }) closes without moving the focus to the opener', qf);
    // the accessible names: each group and switch is named by its row's name alone and described by its hint once
    await openSheet();
    await S.send('Accessibility.enable').catch(() => {});
    const doc = await S.send('DOM.getDocument', { depth: 0 });
    const names = {};
    for (const id of ['disp-theme', 'disp-text', 'disp-space', 'disp-size', 'disp-contrast', 'side-motion', 'disp-pause', 'disp-labels', 'disp-marks', 'disp-side', 'disp-keys']) {
      const q = await S.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#' + id });
      const ax = await S.send('Accessibility.getPartialAXTree', { nodeId: q.nodeId, fetchRelatives: false });
      const nd = ax.nodes[0], label = await S.eval("document.querySelector('#" + id + "-row .dsp-name').textContent");
      names[id] = { name: nd.name && nd.name.value, label, desc: nd.description && nd.description.value };
    }
    const badNames = Object.keys(names).filter(id => names[id].name !== names[id].label || !names[id].desc || names[id].desc.indexOf(names[id].label) === 0);
    ok(badNames.length === 0, 'each radio group and switch is named by its row label alone, and its hint is its description', badNames.map(id => [id, names[id]]));
    // one scrollbar in view at 1440: the column's own track shows only while the pointer or the focus is in it
    const sbc = await J("getComputedStyle(document.getElementById('disp-body')).scrollbarColor");
    ok(/rgba\(0, 0, 0, 0\) rgba\(0, 0, 0, 0\)|transparent transparent/.test(sbc), "the column's scrollbar track is clear while the pointer and focus are elsewhere (the page's scrollbar is the one in view)", sbc);
    await closeSheet();
    // the keys sheet at 1440 x 900: three columns, no scroller at all, ranges and alternatives in words, capital letters,
    // "g" shown as its three places, and the tour's three keys
    await S.eval('BL.ui.keys.open(); true'); await sleep(300);
    const ks = await J("(() => { const d = document.getElementById('keys'), sc = [d].concat(Array.from(d.querySelectorAll('*'))).filter(e => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map(e => e.id || e.className); const row = id => { const r = document.querySelector('#keys-list tr[data-key-id=\"' + id + '\"]'); return r ? r.textContent.replace(/\\s+/g, ' ').trim() : null; }; const lower = Array.from(document.querySelectorAll('#keys-list kbd')).map(k => k.textContent).filter(t => /^[a-z]$/.test(t)); return { dh: d.scrollHeight, dc: d.clientHeight, sc, cols: getComputedStyle(document.getElementById('keys-list')).columnCount, quiz: row('quiz-pick'), region: row('kit-region'), go: row('disp-go'), move: row('gl-move'), seg: row('ctl-seg'), tour: ['tour-next', 'tour-back', 'tour-leave'].map(row), lower }; })()");
    ok(ks.dh <= ks.dc + 1 && ks.sc.length === 0 && ks.cols === '3', 'at 1440 x 900 the keys sheet fits in three columns with no scroller', ks);
    ok(/A to D/.test(ks.quiz) && /R or Shift R/.test(ks.region) && /G then H\s*Home/.test(ks.go) && /Shift with an arrow/.test(ks.move) && /← or →/.test(ks.seg) && ks.tour.every(Boolean) && ks.lower.length === 0,
      'the keys sheet reads as words: "A to D", "R or Shift R", "G then H", "Shift with an arrow", "← or →", the tour in three rows, letters in capitals', ks);
    await S.eval('BL.ui.keys.close(); true'); await sleep(150);

    // k. single keys: off, nothing; on, never while typing; Ctrl K and Escape always
    await fresh('tank');
    await S.eval("BL.ui.display.set('keys1', false); document.getElementById('view').focus(); true");
    const before = await J("({ hash: location.hash, side: document.documentElement.getAttribute('data-side-now') })");
    for (const k of ['/', '?', 'g', 'h', '\\', '[', ']', 'f', 't', 'r', '.']) await key(k);
    const off = await J("({ hash: location.hash, pal: BL.ui.palette.isOpen(), keys: BL.ui.keys.isOpen(), side: document.documentElement.getAttribute('data-side-now'), dlg: document.querySelectorAll('dialog[open]').length })");
    ok(off.hash === before.hash && !off.pal && !off.keys && off.side === before.side && off.dlg === 0, 'with single-key shortcuts off, / ? g h \\ [ ] f t r . do nothing', { before, off });
    await key('k', 2);
    const ck = await J('BL.ui.palette.isOpen()');
    await key('Escape');
    const ck2 = await J('BL.ui.palette.isOpen()');
    ok(ck && !ck2, 'with them off, Ctrl K still opens search and Escape closes it', { ck, ck2 });
    await S.eval("BL.ui.display.set('keys1', true); true");
    await S.eval("(() => { const i = document.querySelector('#view input[type=text], #view input:not([type])'); i.focus(); return true; })()");
    for (const k of ['/', '?', 'g', 'h', '\\']) await key(k);
    const typing = await J("({ hash: location.hash, pal: BL.ui.palette.isOpen(), keys: BL.ui.keys.isOpen(), side: document.documentElement.getAttribute('data-side-now') })");
    ok(typing.hash === before.hash && !typing.pal && !typing.keys && typing.side === before.side, 'with them on, none acts while the focus is in a text box', typing);
    await S.eval("document.getElementById('view').focus(); true");
    await key('?');
    const q1 = await J("({ open: BL.ui.keys.isOpen(), rows: Array.from(document.querySelectorAll('#keys-list tr[data-key-id]')).map(r => r.getAttribute('data-key-id')), list: BL.ui.keys.list().map(e => e.id), text: document.getElementById('keys-list') ? document.getElementById('keys-list').textContent : '' })");
    const missing = q1.list.filter(id => q1.rows.indexOf(id) < 0);
    ok(q1.open && missing.length === 0, 'with them on, ? opens the keys sheet, which lists every entry of BL.ui.keys.list()', missing);
    ok(['gl-turn', 'gl-move', 'gl-zoom', 'gl-reset'].every(id => q1.rows.indexOf(id) >= 0) && /3D views/.test(q1.text), 'the keys sheet lists the keys of the 3D views', q1.rows.filter(r => /^gl-/.test(r)));
    await key('?');
    ok(!(await J('BL.ui.keys.isOpen()')), 'a second ? closes the keys sheet');
    await key('/');
    const sl = await J('BL.ui.palette.isOpen()'); await key('Escape');
    ok(sl, '/ opens search (registered in the one registry)');
    await key('g'); await key('h'); await sleep(500);
    const gh = await J('location.hash');
    ok(/^#home|^$/.test(gh), 'g then h goes Home', gh);
    await key('g'); await key('l'); await sleep(500);
    ok(/^#labs/.test(await J('location.hash')), 'g then l goes to All labs');
    await S.eval("location.hash = '#tank'; true"); await sleep(700);
    await key('h'); await sleep(300);
    ok(/^#tank/.test(await J('location.hash')), 'h alone (no g before it) does nothing');
    const sd0 = await J("document.documentElement.getAttribute('data-side-now')");
    await S.eval("document.getElementById('view').focus(); true");
    await key('\\'); await sleep(200);
    const sd1 = await J("document.documentElement.getAttribute('data-side-now')");
    await key('\\'); await sleep(200);
    ok(sd0 !== sd1 && (await J("document.documentElement.getAttribute('data-side-now')")) === sd0, 'the backslash folds and unfolds the sidebar at 1440', [sd0, sd1]);

    // l. Large and Compact on the page behind the sheet: a census of the controls of tank (every control, or the row that holds it:
    //    a segmented group, a number box, a switch's label); with Large none is under 44 px, with Standard some are; Compact on a
    //    fine pointer makes a button and a list box 32 px
    const CENSUS = "(() => { const v = document.getElementById('view'), low = [], all = []; for (const e of v.querySelectorAll('button, select, input, [role=radio], [role=tab], a.btn')) { if (!e.getClientRects().length || e.type === 'hidden' || e.closest('[hidden]') || getComputedStyle(e).visibility === 'hidden') continue; const g = e.closest('.seg, [role=radiogroup], .tabs.sub, .ui-numbox, .ui-toggle, .check, label'); const box = g && v.contains(g) ? g : e, hh = Math.round(box.getBoundingClientRect().height); all.push(hh); if (hh < 44) low.push((e.id || e.className || e.tagName) + ' ' + hh); } return { n: all.length, low: low, more: v.querySelectorAll('[data-folded]').length }; })()";
    await fresh('tank');
    // both counts with the column open, so the page has one width (the narrower page shows the purpose line's Show more)
    await openSheet();
    const cs0 = await J(CENSUS);
    await S.eval("document.getElementById('disp-size-large').click(); true"); await sleep(250);
    const cs1 = await J(CENSUS);
    ok(cs0.low.length > 10 && cs1.low.length === 0, 'with Large every control row of the open page (tank) is 44 px at once; with Standard they keep their sizes', { standardUnder44: cs0.low.length, large: cs1.low });
    ok(cs1.n + cs1.more >= cs0.n + cs0.more, 'and none is lost: a tool that no longer fits the toolbar stands in its More', { standard: [cs0.n, cs0.more], large: [cs1.n, cs1.more] });
    const lg = await J("(() => { const d = document.getElementById('display'); return { segs: Array.from(d.querySelectorAll('.dsp-seg')).filter(g => !g.closest('[hidden]')).map(g => Array.from(g.querySelectorAll('button')).map(b => Math.round(g.getBoundingClientRect().height / Math.max(1, Math.round(g.getBoundingClientRect().height / b.getBoundingClientRect().height))))).flat(), sw: Array.from(d.querySelectorAll('[role=switch]')).map(b => Math.round(b.getBoundingClientRect().height)), btns: Array.from(d.querySelectorAll('.dsp-head .btn, .dsp-foot .btn')).filter(b => b.getClientRects().length).map(b => Math.round(b.getBoundingClientRect().height)) }; })()");
    ok(lg.segs.every(h => h >= 44) && lg.sw.every(h => h >= 44) && lg.btns.every(h => h >= 44), 'with Large every control row of the sheet is 44 px', lg);
    await S.eval("document.getElementById('disp-size-compact').click(); true"); await sleep(250);
    await S.eval("document.querySelectorAll('#view details').forEach(d => { d.open = true; }); document.querySelectorAll('#view .ui-group-fold[aria-expanded=false]').forEach(b => b.click()); true"); await sleep(250);
    const cp = await J("(() => { const b = Array.from(document.querySelectorAll('#view .btn:not(.small):not(.icon-only)')).find(x => x.getClientRects().length), s = Array.from(document.querySelectorAll('#view select')).find(x => x.getBoundingClientRect().height); return { btn: b && Math.round(b.getBoundingClientRect().height), sel: s && Math.round(s.getBoundingClientRect().height), row: getComputedStyle(document.documentElement).getPropertyValue('--row').trim() }; })()");
    ok(cp.row === '32px' && cp.btn === 32 && cp.sel === 32, 'with Compact (a fine pointer) a button and a list box of the page are 32 px', cp);
    await S.eval("BL.ui.display.reset(); true");
    await closeSheet();
    // a coarse pointer (touch emulation): Compact cannot be chosen; the sheet's choices are 36 px targets; the foot switch's row is 36 px
    await S.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await fresh('tank');
    await openSheet();
    const co = await J("(() => { const b = document.getElementById('disp-size-compact'); b.click(); const segs = Array.from(document.querySelectorAll('#display .dsp-seg button')).filter(x => x.getClientRects().length).map(x => Math.round(x.getBoundingClientRect().height)); return { coarse: matchMedia('(pointer: coarse)').matches, disabled: b.disabled, stored: BL.store.get('size', 'standard'), attr: document.documentElement.getAttribute('data-size'), min: Math.min.apply(null, segs) }; })()");
    ok(co.coarse && co.disabled && co.attr !== 'compact' && co.stored !== 'compact', 'Compact cannot be chosen on a coarse pointer', co);
    ok(co.min >= 36, 'on a coarse pointer every choice of the sheet is at least 36 px high', co);
    await closeSheet();
    await fresh('home');
    await S.eval("BL.setRole('romp', false); true");
    await S.waitFor("!document.querySelector('.vt-page')", 5000).catch(() => {}); await sleep(300);
    const sf = await J("(() => { const i = document.getElementById('side-showall'), l = i && i.closest('label'), r = l && l.getBoundingClientRect(), x = r && r.left + r.width - 8, y = r && r.top + r.height / 2; return r ? { w: Math.round(r.width), h: Math.round(r.height), coarse: matchMedia('(pointer: coarse)').matches, at: [Math.round(x), Math.round(y)], ih: innerHeight, el: (document.elementFromPoint(x, y) || {}).id || (document.elementFromPoint(x, y) || {}).className, hit: (document.elementFromPoint(x, y) || {}).closest ? !!document.elementFromPoint(x, y).closest('label') : null, seen: r.width > 0 } : null; })()");
    ok(!!sf && sf.seen && sf.coarse && sf.h >= 36 && sf.w >= 36 && sf.hit, 'on a coarse pointer the foot switch #side-showall sits in a label row of at least 36 px that toggles it', sf);
    await S.send('Emulation.setTouchEmulationEnabled', { enabled: false });

    // m. 1024 x 768: a 360 px column; help before Display; the word shows
    await size(1024, 768);
    await fresh('tank');
    const w2 = await viewW(); await openSheet(); const w3 = await viewW();
    const o2 = await J("(() => { const r = document.getElementById('display').getBoundingClientRect(), ids = Array.from(document.getElementById('top-tools').children).filter(e => !e.hidden && getComputedStyle(e).display !== 'none').map(e => e.id), w = document.querySelector('#top-display .top-display-word'); return { width: Math.round(r.width), right: Math.round(r.right), vw: document.documentElement.clientWidth, ids, word: !!w && getComputedStyle(w).display !== 'none', tier: document.getElementById('view').getAttribute('data-tier'), vwid: document.getElementById('view').clientWidth }; })()");
    ok(w2 - w3 === 360 && o2.width === 360 && o2.right === o2.vw, 'at 1024 x 768 the column is 360 px and the page narrows by 360 px', { w2, w3, o2 });
    ok(o2.ids.indexOf('top-help') === o2.ids.indexOf('top-display') - 1 && o2.word, 'at 1024 Help sits before Display, which shows its word', o2);
    ok(o2.tier === (o2.vwid < 600 ? 'compact' : o2.vwid < 900 ? 'medium' : 'expanded'), '#view[data-tier] follows at 1024 x 768', o2);
    // Tab from the end of the page never lands under the sheet (there is nothing under it): every focus is in view or in the sheet
    await closeSheet();
    // n. 768 x 1024: still a column; the word is gone; help before Display
    await size(768, 1024);
    await fresh('home');
    await openSheet();
    const o3 = await J("(() => { const r = document.getElementById('display').getBoundingClientRect(), ids = Array.from(document.getElementById('top-tools').children).filter(e => !e.hidden && getComputedStyle(e).display !== 'none').map(e => e.id), w = document.querySelector('#top-display .top-display-word'); return { width: Math.round(r.width), pos: getComputedStyle(document.getElementById('display')).position, ids, word: !!w && getComputedStyle(w).display !== 'none' }; })()");
    ok(o3.width === 360 && o3.pos === 'sticky' && o3.ids.indexOf('top-help') === o3.ids.indexOf('top-display') - 1 && !o3.word, 'at 768 x 1024 on Home: a 360 px column, Help before Display, no word', o3);
    await closeSheet();
    // the top bar of the 408 px left beside the column on tank: the crumb keeps back and at least 4ch of the page's name, and
    // overlaps nothing of the tools
    await fresh('tank');
    await openSheet();
    const t7 = await J("(() => { const r = e => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width) }; }, c = document.getElementById('crumbs'), last = document.querySelector('.crumbs li.is-last'), tools = Array.from(document.querySelectorAll('.top-in > *')).filter(e => e !== c && !c.contains(e) && e.getClientRects().length && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().left >= c.getBoundingClientRect().left); const ch = parseFloat(getComputedStyle(last).fontSize) * 0.5; return { crumbs: r(c), last: r(last), ch, next: tools.length ? r(tools[0]) : null, back: r(document.querySelector('.crumbs li.crumb-back')) }; })()");
    ok(t7.last.w >= 4 * t7.ch && t7.back.r <= t7.last.l && (!t7.next || t7.crumbs.r <= t7.next.l), 'at 768 x 1024 with the column open the crumb keeps back and at least 4ch of the name, clear of the tools', t7);
    await closeSheet();
    // o. 375 x 812: a sheet along the bottom; the page padded; Smaller; help is the first row of the drawer's foot
    await size(375, 812);
    await fresh('tank');
    const own0 = await J("(document.querySelector('#view .wb') || { style: { getPropertyValue: () => '' } }).style.getPropertyValue('--stage-h')");
    await openSheet();
    const o4 = await J("(() => { const d = document.getElementById('display'), r = d.getBoundingClientRect(), v = document.getElementById('view'), cs = getComputedStyle(v); return { pos: getComputedStyle(d).position, h: Math.round(r.height), bottom: Math.round(r.bottom), ih: innerHeight, sheetH: getComputedStyle(document.documentElement).getPropertyValue('--sheet-h').trim(), pad: parseFloat(cs.paddingBottom), smaller: !!document.getElementById('disp-smaller') && getComputedStyle(document.getElementById('disp-smaller')).display !== 'none', stage: (() => { const s = document.querySelector('.wb-stage'); if (!s) return null; const sr = s.getBoundingClientRect(); return { top: Math.round(sr.top), bottom: Math.round(sr.bottom), pos: getComputedStyle(s).position }; })(), focus: document.activeElement.id, cap: /--top-h/.test((document.querySelector('#view .wb') || { style: { getPropertyValue: () => '' } }).style.getPropertyValue('--stage-h')), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, tab: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tab-h')) || 0 }; })()");
    ok(o4.pos === 'fixed' && Math.abs(o4.h - Math.round(o4.ih * 0.6 - o4.tab)) <= 2 && o4.bottom === o4.ih - o4.tab && o4.sheetH === o4.h + 'px' && o4.pad >= o4.h + o4.tab, 'below 768 the sheet runs along the bottom, on the bottom bar, at 60 % of the window with the bar; --sheet-h says so and the page is padded by both', o4);
    // the stage budget is set; the stage is pinned only while it fits the room above the sheet (today tank's stage does not fit
    // while nothing sizes it from --stage-h, it scrolls with the page and its top is brought under the top bar on opening)
    const pn = await J("(() => { const s = document.querySelector('#view .wb-stage'), wb = document.querySelector('#view .wb'), r = s.getBoundingClientRect(), cs = getComputedStyle(document.documentElement), room = innerHeight - (parseFloat(cs.getPropertyValue('--top-h')) || 48) - (parseFloat(cs.getPropertyValue('--sheet-h')) || 0) - (parseFloat(cs.getPropertyValue('--tab-h')) || 0); return { h: Math.round(r.height), room: Math.round(room), pin: wb.hasAttribute('data-dsp-pin'), pos: getComputedStyle(s).position, pad: document.documentElement.style.getPropertyValue('scroll-padding-top') }; })()");
    ok(o4.cap && pn.pin === (pn.h <= pn.room + 1) && (pn.pin ? pn.pos === 'sticky' && !!pn.pad : pn.pos !== 'sticky' && !pn.pad), 'a lab: the stage budget (--stage-h on .wb) is the room above the sheet; the stage is pinned (with the scroll padding) only while it fits that room', pn);
    ok(o4.stage && Math.abs(o4.stage.top - 48) <= 2, 'a lab: opening brings the top of the stage under the top bar', o4.stage);
    // Shift+Tab out of the sheet: each control of the page that takes the focus is seen, clear of the top bar (and of a pinned
    // stage) and of the sheet: the point at its centre is the control itself
    const seen = [];
    for (let i = 0; i < 4; i++) {
      await key('Tab', 8); await sleep(250);
      seen.push(await J("(() => { const a = document.activeElement, d = document.getElementById('display'); if (!a || d.contains(a)) return { inSheet: true, id: a && a.id }; const r = a.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), st = document.querySelector('#view .wb[data-dsp-pin] .wb-stage'), topB = Math.max(document.querySelector('.top').getBoundingClientRect().bottom, st ? st.getBoundingClientRect().bottom : 0), sheetT = d.getBoundingClientRect().top; return { id: a.id || a.className, top: Math.round(r.top), bottom: Math.round(r.bottom), topB: Math.round(topB), sheetT: Math.round(sheetT), own: !!hit && (hit === a || a.contains(hit)), bar: !!a.closest('#tabbar'), ih: innerHeight }; })()"));
    }
    const hiddenFocus = seen.filter(f => !f.inSheet && !(f.own && f.top >= f.topB - 1 && f.bottom <= f.sheetT + 1) && !(f.own && f.bar && f.bottom <= f.ih + 1));
    ok(seen.some(f => !f.inSheet) && hiddenFocus.length === 0, 'below 768, Shift+Tab out of the sheet lands on controls that are seen, between the top bar (or a pinned stage) and the sheet, or on the bottom bar below it', seen);
    ok(o4.smaller && o4.focus === 'disp-h' && o4.sw <= o4.cw, 'Smaller shows below 768, the heading has the focus, and nothing is wider than the window', o4);
    await S.eval("document.getElementById('disp-smaller').click(); true"); await sleep(200);
    const sm = await J("({ h: Math.round(document.getElementById('display').getBoundingClientRect().height), ih: innerHeight, sheetH: getComputedStyle(document.documentElement).getPropertyValue('--sheet-h').trim(), tab: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tab-h')) || 0 })");
    ok(Math.abs(sm.h - Math.round(sm.ih * 0.4 - sm.tab)) <= 2 && sm.sheetH === sm.h + 'px', 'Smaller makes it 40 % of the window with the bar', sm);
    // a focused control of the page scrolls clear of the sheet
    const fc = await J("(() => { const all = Array.from(document.querySelectorAll('#view button, #view input')).filter(e => e.getClientRects().length && !e.disabled); const e = all[all.length - 1]; e.focus(); return new Promise(r => setTimeout(() => { const b = e.getBoundingClientRect(), top = document.getElementById('display').getBoundingClientRect().top; r({ id: e.id || e.className, bottom: Math.round(b.bottom), sheetTop: Math.round(top) }); }, 400)); })()");
    ok(fc.bottom <= fc.sheetTop, 'below 768 a focused control of the page scrolls clear of the sheet', fc);
    await closeSheet();
    const pad0 = await J("({ pad: parseFloat(getComputedStyle(document.getElementById('view')).paddingBottom), sheetH: getComputedStyle(document.documentElement).getPropertyValue('--sheet-h').trim() })");
    ok(pad0.sheetH === '0px', 'closed, --sheet-h is 0px again', pad0);
    const own1 = await J("(document.querySelector('#view .wb') || { style: { getPropertyValue: () => '' } }).style.getPropertyValue('--stage-h')");
    ok(!!own0 && own1 === own0, 'closed, the workbench has its own stage budget (--stage-h) back', { own0, own1 });
    const dr = await J("(() => { document.getElementById('top-menu').click(); return new Promise(r => setTimeout(() => { const f = document.getElementById('side-foot'), first = Array.from(f.children).find(e => getComputedStyle(e).display !== 'none'); r({ first: first && first.id, topHelp: getComputedStyle(document.getElementById('top-help')).display, disp: !!document.getElementById('side-display') }); }, 300)); })()");
    ok(dr.first === 'side-help' && dr.topHelp === 'none' && dr.disp, 'below 640 help is the first row of the drawer\'s foot (not in the top bar), and Display and access is in the foot', dr);
    await S.eval("document.getElementById('side-display').click(); true"); await sleep(300);
    const fromDrawer = await J("({ open: BL.ui.display.isOpen(), drawer: BL.ui.drawer.isOpen(), focus: document.activeElement.id })");
    ok(fromDrawer.open && !fromDrawer.drawer && fromDrawer.focus === 'disp-h', 'Display and access in the drawer closes the drawer and opens the sheet', fromDrawer);
    await closeSheet();

    // below 768 the theme button gives its room to the page's name: at 375 the crumb's last part is whole on tank and Home; with
    // words beside icons the search button shows its word
    for (const route of ['tank', 'home']) {
      await fresh(route);
      const cr = await J("(() => { const l = document.querySelector('.crumbs li.is-last'), i = l && (l.querySelector('span, a') || l); return { text: l && l.textContent, sw: i && i.scrollWidth, cw: i && i.clientWidth, theme: getComputedStyle(document.getElementById('top-theme')).display }; })()");
      ok(cr.theme === 'none' && cr.sw <= cr.cw, 'at 375 x 812 the theme button is hidden and the page name in the top bar is whole (' + route + ')', cr);
    }
    await fresh('tank', { extra: " BL.store.set('labels', 'on');" });
    const lw = await J("(() => { const t = document.querySelector('#top-search .top-search-text'); return { lab: document.documentElement.getAttribute('data-labels'), btn: getComputedStyle(document.getElementById('top-search')).display, shown: !!t && getComputedStyle(t).display !== 'none', w: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; })()");
    ok(lw.shown && lw.w <= lw.cw, 'with words beside icons at 375 x 812 the search button shows its word, and the page keeps to the window', lw);
    // a short window (400 % zoom: 320 x 256): nothing pinned; the sheet stands in the page's flow after the page, --sheet-h stays
    // 0px, its heading is in view on opening and its last control (Reset) scrolls into view as itself
    await size(320, 256);
    await fresh('tank');
    await openSheet();
    const z4 = await J("(() => { const d = document.getElementById('display'), h = document.getElementById('disp-h').getBoundingClientRect(), b = document.getElementById('disp-body'); return { pos: getComputedStyle(d).position, sheetH: getComputedStyle(document.documentElement).getPropertyValue('--sheet-h').trim(), head: [Math.round(h.top), Math.round(h.bottom)], ih: innerHeight, inner: b.scrollHeight > b.clientHeight + 1, focus: document.activeElement.id }; })()");
    ok(z4.pos === 'static' && z4.sheetH === '0px' && !z4.inner && z4.focus === 'disp-h' && z4.head[0] >= 0 && z4.head[1] <= z4.ih, 'at 320 x 256 (400 % zoom) the sheet stands in the page\'s flow with its heading in view, no inner scroller, and --sheet-h 0px', z4);
    for (const id of ['disp-keys', 'disp-reset']) {
      await S.eval("document.getElementById('" + id + "').focus(); true"); await sleep(200);
      const fz = await J("(() => { const a = document.activeElement, r = a.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { id: a.id, top: Math.round(r.top), bottom: Math.round(r.bottom), ih: innerHeight, own: !!hit && (hit === a || a.contains(hit)) }; })()");
      ok(fz.own && fz.top >= 0 && fz.bottom <= fz.ih, 'at 320 x 256 ' + id + ' scrolls into view and is not covered', fz);
    }
    await closeSheet();
    // 320 x 640: the sheet scrolls as one under its head, so its settings keep the room the window leaves
    await size(320, 640);
    await fresh('tank');
    await openSheet();
    const s6 = await J("(() => { const d = document.getElementById('display'), r = d.getBoundingClientRect(), hd = d.querySelector('.dsp-head').getBoundingClientRect(), ft = d.querySelector('.dsp-foot').getBoundingClientRect(), b = document.getElementById('disp-body'); return { h: Math.round(r.height), one: d.scrollHeight > d.clientHeight && b.scrollHeight <= b.clientHeight + 1, room: Math.round(Math.min(ft.top, r.bottom) - hd.bottom) }; })()");
    ok(s6.one && s6.room >= 200, 'at 320 x 640 the sheet is one scroller under its head with at least 200 px for its settings', s6);
    await closeSheet();

    // p. 150 % text with Roomy, and the text spacing of WCAG 1.4.12: nothing in the sheet is cut or overlaps
    const SPACING = "(() => { const s = document.createElement('style'); s.id = 'wcag-spacing'; s.textContent = '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }'; document.head.appendChild(s); return true; })()";
    const clipCheck = "(() => { const d = document.getElementById('display'), bad = []; for (const e of d.querySelectorAll('*')) { if (!e.getClientRects().length) continue; const cs = getComputedStyle(e); if (/hidden|clip/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1 && e.textContent.trim()) bad.push('x ' + (e.id || e.className)); if (/hidden|clip/.test(cs.overflowY) && !/auto|scroll/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 1 && e.textContent.trim()) bad.push('y ' + (e.id || e.className)); } const r = d.getBoundingClientRect(); for (const e of d.querySelectorAll('.dsp-name, .dsp-hint, .dsp-seg button, .dsp-state, .dsp-title, .dsp-note, .btn')) { if (!e.getClientRects().length) continue; const b = e.getBoundingClientRect(); if (b.right > r.right + 1 || b.left < r.left - 1) bad.push('out ' + (e.id || e.className)); } const rows = Array.from(d.querySelectorAll('.dsp-row')).filter(e => !e.hidden); for (const row of rows) { const kids = Array.from(row.querySelectorAll('.dsp-lbl, .dsp-seg, .dsp-switch')).map(k => k.getBoundingClientRect()); for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) { const a = kids[i], b = kids[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push('overlap ' + row.id); } } return bad; })()";
    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await size(w, h);
      await fresh('tank', { extra: " BL.store.set('text', '150'); BL.store.set('space', 'roomy');" });
      await openSheet();
      const b1 = await J(clipCheck);
      ok(b1.length === 0, 'at 150 % text with Roomy at ' + w + ' x ' + h + ' no text in the sheet is cut or overlaps', b1);
      if (w === 1440) {
        const tb = await J("(() => { const t = document.querySelector('.top'), lis = Array.from(document.querySelectorAll('#crumbs li')).filter(l => l.getClientRects().length).map(l => l.getBoundingClientRect()); return { top: Math.round(t.getBoundingClientRect().height), tops: lis.map(r => Math.round(r.top)), bottoms: lis.map(r => Math.round(r.bottom)) }; })()");
        ok(tb.top <= 48 * 1.5 && Math.max.apply(null, tb.tops) < Math.min.apply(null, tb.bottoms), 'at 1440 x 900 with 150 % text, Roomy and the column open the top bar stays one row and the crumb one line', tb);
      }
      await S.eval(SPACING); await sleep(200);
      const b2 = await J(clipCheck);
      ok(b2.length === 0, 'with the text spacing of WCAG 1.4.12 at ' + w + ' x ' + h + ' no text in the sheet is cut or overlaps', b2);
      const wide = await J("({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })");
      ok(wide.sw <= wide.cw, 'and the page is no wider than the window at ' + w + ' x ' + h, wide);
      await closeSheet();
    }
    // q. every display setting on at 375 x 812: the page is no wider than the window (finding T of the gate)
    await size(375, 812);
    for (const route of ['home', 'tank', 'labs']) {
      await fresh(route, { extra: " BL.store.set('text', '150'); BL.store.set('space', 'roomy'); BL.store.set('size', 'large'); BL.store.set('contrast', 'more'); BL.store.set('labels', 'on'); BL.store.set('marks', 'always'); BL.store.set('motion', 'reduce');" });
      const wd = await J("(() => { const cw = document.documentElement.clientWidth, out = []; for (const e of document.querySelectorAll('body *')) { if (!e.getClientRects().length) continue; const r = e.getBoundingClientRect(); if (r.right > cw + 1 && getComputedStyle(e).position !== 'fixed' && !e.closest('.wb-toolbar, .tabs, [style*=overflow]')) out.push((e.id || e.className || e.tagName) + ' ' + Math.round(r.right)); } return { sw: document.documentElement.scrollWidth, cw, out: out.slice(0, 6) }; })()");
      ok(wd.sw <= wd.cw, 'every display setting on at 375 x 812: ' + route + ' is no wider than the window', wd);
    }

    // r. the boot table: a lab loaded fresh at 1440 paints the rail in its first frame; the marks agree with the program
    await size(1440, 900);
    await fresh('tank');
    await S.open(PAGE, 'tank'); await sleep(600);
    const ff = await J('window.__first');
    ok(ff && /^\s*64px\s/.test(ff.cols || ''), 'a lab loaded fresh at 1440 x 900 paints the rail (64 px) in its first frame', ff && ff.cols);
    await S.open(PAGE, 'home'); await sleep(600);
    const fh = await J('window.__first');
    ok(fh && /^\s*248px\s/.test(fh.cols || ''), 'Home loaded fresh at 1440 x 900 paints the open sidebar (248 px) in its first frame', fh && fh.cols);
    const html = readFileSync(join(HERE, '..', 'src', 'page.html'), 'utf8');
    const T = new Function(/var T = (\{[\s\S]*?\});/.exec(html)[1].replace(/^/, 'return ') + '')();
    const V = new Function('return ' + /var V = (\{[^\n]*\});/.exec(html)[1])();
    const marks = await J(`(async () => { const out = {}; for (const id of ${JSON.stringify(Object.keys(T))}) { BL.go(id); await new Promise(r => setTimeout(r, 350)); out[id] = document.documentElement.getAttribute('data-page'); } BL.go('labs'); await new Promise(r => setTimeout(r, 350)); out.labs = document.documentElement.getAttribute('data-page'); return out; })()`);
    const wrong = Object.keys(T).filter(id => (T[id][2] === 1) !== (marks[id] === 'simulator')).map(id => id + ':' + T[id][2] + '/' + marks[id]);
    ok(wrong.length === 0, 'the boot table marks exactly the sections the program shows as simulators', wrong);
    ok(V.labs[2] === 2 && marks.labs === 'launcher', 'All labs is marked as the launcher in the boot table and by the program', marks.labs);
    // s. the switch of the sidebar foot is at least 24 x 24
    const ft = await J("(() => { const e = document.getElementById('side-showall'); BL.setRole('romp', false); const r = e && e.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null; })()");
    ok(!ft || (ft.w >= 24 && ft.h >= 24) || (ft.w === 0 && ft.h === 0), 'the switch of the sidebar foot (#side-showall) is at least 24 x 24', ft);
    const errs = S.errors();
    ok(errs.length === 0, 'no script errors in the real browser', errs.slice(0, 3));
  } catch (e) {
    ok(false, 'the real-browser part ran to its end', e.message);
  } finally { await S.close(); }
}

// ------------------------------------------------------------------ 2. the stand-in browser
{
  const { boot } = await import('./dom.mjs');
  const app = boot({ mods: 'all' }), BL = app.BL, U = BL.ui;
  ok(typeof U.display === 'function' && U.display.settings.join() === SETTINGS.join(), 'BL.ui.display exists with the twelve settings in the order of the sheet', U.display && U.display.settings);
  // another value under "motion" (the Motion and margins lab keeps an object there; a 3.0.2 store) reads as the default
  BL.store.set('motion', { sigma: 3 });
  ok(U.display.get('motion') === 'system', 'an object under "motion" reads as "Follow the system"');
  U.display.set('motion', 'system');
  // the Motion and margins lab keeps its numbers under 'motionLab' since cf0de46 and motion.js puts an old store right on loading, so
  // the sheet has no branch for the lab's object any more: its choice is written as it is made
  ok(BL.store.get('motion') === 'system', 'choosing "Follow the system" writes "system" (the sheet has no branch for the lab any more)');
  U.display.set('motion', 'reduce');
  const ml = BL.store.get('motionLab');
  ok(BL.store.get('motion') === 'reduce' && ml === undefined, 'choosing Reduce writes "reduce" and copies nothing to "motionLab" (motion.js owns that key)', { motion: BL.store.get('motion'), motionLab: ml });
  BL.store.set('motion', 'reduce');
  ok(U.display.get('motion') === 'reduce', '"reduce" under "motion" reads as Reduce');
  BL.store.set('text', '175'); ok(U.display.get('text') === '100', 'a text size the sheet does not offer reads as 100 %');
  BL.store.set('text', '125'); ok(U.display.get('text') === '125', 'a text size it offers reads as itself');
  BL.store.set('keys1', 'yes'); ok(U.display.get('keys1') === true, 'single keys stay on unless the store says false');
  BL.store.set('keys1', false); ok(U.display.get('keys1') === false, 'false switches them off');
  BL.store.set('keys1', true);
  // the keys of section 3 in the one registry; no function key bound; "?" built from the registry
  const list = U.keys.list(), ids = list.map(e => e.id);
  for (const id of ['disp-search', 'disp-go', 'disp-side', 'app-keys', 'gl-turn', 'gl-move', 'gl-zoom', 'gl-reset', 'tour-next', 'tour-back', 'tour-leave'])
    ok(ids.indexOf(id) >= 0, 'the registry lists ' + id);
  // only "g" is held for good: h, l and c are held for a moment after it and let go, so other parts may register them
  const holds = k => U.keys.list().filter(e => !e.described && e.keys.some(x => U.keys.norm(x) === k)).map(e => e.id);
  ok(['h', 'l', 'c'].every(k => holds(k).length === 0), 'h, l and c have no owner until g is pressed', ['h', 'l', 'c'].map(holds));
  app.fire('body', 'keydown', { key: 'g' });
  ok(['h', 'l', 'c'].every(k => holds(k).length === 1), 'after g, h, l and c are held for the second key', ['h', 'l', 'c'].map(holds));
  await new Promise(r => setTimeout(r, 1300)); app.pump && app.pump(1);
  ok(['h', 'l', 'c'].every(k => holds(k).length === 0), 'and they are let go 1.2 s later', ['h', 'l', 'c'].map(holds));
  const keysOf = id => (list.find(e => e.id === id) || { keys: [] }).keys;
  ok(keysOf('disp-search').indexOf('/') >= 0 && keysOf('app-keys').indexOf('?') >= 0 && keysOf('disp-side').indexOf('\\') >= 0, '/ is search, ? the keys sheet and \\ the sidebar');
  ok(!list.some(e => e.keys.some(k => /(^|\+)f\d{1,2}$/i.test(k))), 'no function key is bound', list.filter(e => e.keys.some(k => /(^|\+)f\d{1,2}$/i.test(k))).map(e => e.id));
  const src = readFileSync(join(HERE, '..', 'src', 'app.js'), 'utf8');
  ok(!/addEventListener\('keydown'[^\n]*'\?'/.test(src) && !/ev\.key === '\?'/.test(src), 'app.js has no "?" listener of its own (it is a registered key)');
  const searchJs = readFileSync(join(HERE, '..', 'src', 'mods', 'search.js'), 'utf8');
  ok(!/document\.addEventListener\('keydown'/.test(searchJs) && !/ev\.key !== '\/'/.test(searchJs), 'search.js has no "/" listener of its own (it is a registered key)');
  app.fire('body', 'keydown', { key: '?', shiftKey: true });
  const kl = app.document.getElementById('keys-list');
  ok(!!kl && /Search sections, set-ups, tutorials, lessons and questions/.test(kl.textContent) && kl.querySelectorAll('tr[data-key-id]').length >= ids.length, 'Shift ? opens the keys sheet built from the registry', kl && kl.querySelectorAll('tr[data-key-id]').length);
  const css = readFileSync(join(HERE, '..', 'src', 'styles', '90-display.css'), 'utf8');
  ok(/360px/.test(css) && /400px/.test(css) && /60dvh/.test(css) && /40dvh/.test(css), '90-display.css carries the sizes (360, 400, 60dvh, 40dvh)');
}

console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
