// Accessibility of the frame, in a real browser: the rules a machine can count, on every page, and three walks with real keys.
//   node tools/t_v4_access.mjs [--page <built page or URL>] [--only <regex>] [--sizes 1440x900,375x812] [--part rules|layers|walks|forced|text]
//                              [--json <file>] [--strict]
//   --only    the routes of the first part that match (default: every section, one set-up of each, a lesson, a tutorial, All labs
//             and one area, the pathway chooser, search and a wrong address)
//   --part    one part alone (default: all five)
//   --json    write every fault found, the listed ones too
//   --strict  the faults inside the sections' own pages fail the test as well
// 1. rules    Hard zeros in the frame (top bar, sidebar, bottom bar, sheets) and on the frame's own pages, dark and light:
//               name       a control with no name (a button, a link, a box, a slider, a tab ...)
//               label      a form field with no label (its placeholder does not count)
//               radio      a group of radio buttons with no name
//               ref        an ARIA attribute that points at an id which is not on the page (aria-controls of a closed control may)
//               id         an id used twice
//               heading    a heading level left out (h2 to h4)
//               nested     a control inside a control
//               target     a control smaller than 24 x 24 px, its hit area counted (links in running text left out)
//               contrast   text under 4.5 to 1 (3 to 1 from 24 px, or from 18.7 px bold); text on a picture is not judged
//             The same faults inside a section's own page are printed as a list by route and do not fail the test: that page's
//             file mends them.
// 2. layers   The same zeros in what opens over a page: the drawer, the pathway menu, the search palette, Display and access, the
//             list of keys, the import window; and one sheet at a time on a phone. No live region in the frame but #announcer
//             (and the palette's own #cmdk-say).
// 3. walks    Real key presses: from Home to a laboratory through the sidebar, through the palette, and through the drawer and the
//             sheets on a phone. The focus is on a visible element at every step, never on the body.
// 4. forced   Forced colours from a dark and from a light system: every control that takes the focus shows a mark there, the chosen
//             state differs from the others, progress is drawn.
// 5. text     The frame's own pages at 320 x 640 and 375 x 812, at 150 % text with Roomy spacing: nothing wider than the window,
//             nothing cut.
// Needs the built page (node build.mjs) and Edge or Chrome; without them it prints a note and exits 0. About 6 minutes.
// Expected output: the list by route, one line per failure, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
// Next: mend the page named; run one route again with --part rules --only <route>.
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), flag = n => { const i = argv.indexOf('--' + n); return i < 0 ? null : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const PAGE = typeof flag('page') === 'string' ? flag('page') : join(HERE, '..', 'beamline-lab.html');
const PART = typeof flag('part') === 'string' ? flag('part') : '', ONLY = typeof flag('only') === 'string' ? new RegExp('^(' + flag('only') + ')$') : null;
const SIZES = (typeof flag('sizes') === 'string' ? flag('sizes') : '1440x900,375x812').split(',').map(s => s.split('x').map(Number));
const STRICT = flag('strict') === true, on = p => !PART || PART === p;
// the pages the frame's own files draw
const OWN = new Set(['home', 'labs', 'labs-beamlab', 'role', 'search', 'nosuchpage']);
let bad = 0, n = 0; const all = [], listed = new Map();
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + (typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 1200) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------- the rules (runs in the page). root: a selector, or null for the whole page
function rules(root) {
  const out = [], base = root ? document.querySelector(root) : document.body, W = innerWidth;
  if (!base) return [{ check: 'missing', where: 'frame', sel: root, what: 'not on the page' }];
  const view = document.getElementById('view');
  const vis = e => { try { if (!e.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) return false; } catch (x) { if (!e.getClientRects().length) return false; } const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.right > 0 && b.left < W; };
  const heard = e => !e.closest('[aria-hidden="true"], [inert]');
  const name1 = e => { if (!e || !e.tagName) return '?'; let s = e.tagName.toLowerCase(); if (e.id) return s + '#' + e.id; const c = [...e.classList].slice(0, 2); if (c.length) s += '.' + c.join('.'); const p = e.closest('[id]'); return (p && p !== e ? '#' + p.id + ' ' : '') + s; };
  const add = (check, e, what) => out.push({ check, where: view && view.contains(e) ? 'view' : 'frame', sel: name1(e), what: what || '' });
  const textOf = e => { let t = ''; for (const k of e.childNodes) { if (k.nodeType === 3) t += k.data; else if (k.nodeType === 1 && k.getAttribute('aria-hidden') !== 'true' && !/^(script|style)$/i.test(k.tagName)) t += ' ' + (k.getAttribute('aria-label') || k.getAttribute('alt') || (k.querySelector && k.tagName.toLowerCase() === 'svg' && k.querySelector('title') ? k.querySelector('title').textContent : textOf(k))); } return t.replace(/\s+/g, ' ').trim(); };
  const byIds = v => (v || '').split(/\s+/).filter(Boolean).map(i => document.getElementById(i)).filter(Boolean).map(x => x.getAttribute('aria-label') || textOf(x)).join(' ').trim();
  const labels = e => { try { return [...(e.labels || [])].map(textOf).join(' ').trim(); } catch (x) { return ''; } };
  const nameOf = e => byIds(e.getAttribute('aria-labelledby')) || (e.getAttribute('aria-label') || '').trim() || labels(e) || (/^(input|select|textarea)$/i.test(e.tagName) ? (/^(button|submit|reset)$/i.test(e.type) ? e.value : '') : textOf(e)) || (e.getAttribute('title') || '').trim();
  const CTL = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="slider"], [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="combobox"], [role="spinbutton"], [role="textbox"]';
  const ctl = [...base.querySelectorAll(CTL)].filter(e => vis(e) && heard(e));
  for (const e of ctl) {
    const field = /^(input|select|textarea)$/i.test(e.tagName) && !/^(button|submit|reset|image)$/i.test(e.type);
    if (!nameOf(e)) add(field ? 'label' : 'name', e, (e.outerHTML || '').slice(0, 90));
    // a control inside a control
    const up = e.parentElement && e.parentElement.closest('a[href], button, summary, [role="button"], [role="link"], [role="tab"], [role="option"], [role="menuitem"], [role="radio"], [role="switch"]');
    if (up && base.contains(up)) add('nested', e, 'inside ' + name1(up));
    // its size: the box, its own label, and a hit area drawn by a pseudo-element
    if (!e.disabled) {
      const b = e.getBoundingClientRect(); let x0 = b.left, x1 = b.right, y0 = b.top, y1 = b.bottom;
      const eat = r => { x0 = Math.min(x0, r.left); x1 = Math.max(x1, r.right); y0 = Math.min(y0, r.top); y1 = Math.max(y1, r.bottom); };
      if (/^input$/i.test(e.tagName) && /^(checkbox|radio)$/.test(e.type)) for (const l of e.labels || []) if (l.contains(e)) eat(l.getBoundingClientRect());
      for (const ps of ['::before', '::after']) { const s = getComputedStyle(e, ps); if (s.content !== 'none' && s.position === 'absolute' && s.display !== 'none') { const t = parseFloat(s.top), l = parseFloat(s.left), r = parseFloat(s.right), o = parseFloat(s.bottom); if (t < 0 || l < 0 || r < 0 || o < 0) eat({ left: b.left + Math.min(0, l || 0), right: b.right - Math.min(0, r || 0), top: b.top + Math.min(0, t || 0), bottom: b.bottom - Math.min(0, o || 0) }); } }
      const inText = e.tagName === 'A' && getComputedStyle(e).display === 'inline' && !!e.parentElement && (() => { const p = e.closest('p, li, dd, td, figcaption, small, .muted, span') || e.parentElement; return [...p.childNodes].some(k => k !== e && (k.textContent || '').trim().length > 1); })();
      const tiny = x1 - x0 < 23.5 || y1 - y0 < 23.5;
      if (tiny && !inText && b.width > 1.5 && b.height > 1.5 && !(e.closest('svg'))) add('target', e, Math.round(x1 - x0) + ' x ' + Math.round(y1 - y0) + ' px');
    }
  }
  // groups of radio buttons
  for (const g of base.querySelectorAll('[role="radiogroup"], [role="tablist"], [role="listbox"], [role="menu"], [role="dialog"], dialog[open]')) if (vis(g) && heard(g) && !(byIds(g.getAttribute('aria-labelledby')) || (g.getAttribute('aria-label') || '').trim())) add('radio', g, g.getAttribute('role') || 'dialog');
  const sets = new Map(); for (const r of base.querySelectorAll('input[type="radio"]')) if (vis(r)) { const k = r.name || '(no name)'; if (!sets.has(k)) sets.set(k, r); }
  for (const [k, r] of sets) { const g = r.closest('fieldset, [role="radiogroup"], [role="group"]'); if (!g || !(byIds(g.getAttribute('aria-labelledby')) || (g.getAttribute('aria-label') || '').trim() || (g.querySelector(':scope > legend') && textOf(g.querySelector(':scope > legend'))))) add('radio', r, 'the set "' + k + '" has no named group'); }
  // ARIA references
  for (const a of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-details', 'aria-errormessage', 'aria-flowto'])
    for (const e of base.querySelectorAll('[' + a + ']')) for (const id of e.getAttribute(a).split(/\s+/).filter(Boolean)) if (!document.getElementById(id) && !(a === 'aria-controls' && (e.getAttribute('aria-expanded') === 'false' || e.getAttribute('aria-selected') === 'false'))) add('ref', e, a + ' -> #' + id);
  if (!root) {
    const seen = new Map(); for (const e of document.querySelectorAll('[id]')) { if (seen.has(e.id)) { if (seen.get(e.id) === 1) add('id', e, '#' + e.id + ' twice'); seen.set(e.id, 2); } else seen.set(e.id, 1); }
    // headings, in the order of the page, from the page's h1
    let last = 0; for (const e of document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')) { if (!heard(e) || !vis(e) && !e.closest('.sr')) continue; const lv = +(e.getAttribute('aria-level') || e.tagName.slice(1)); if (e.closest('#side, #display, dialog, #tour')) continue; if (last && lv > last + 1) add('heading', e, 'h' + last + ' to h' + lv + ': ' + textOf(e).slice(0, 40)); last = lv; }
  }
  // contrast of text
  const cv = window.__ctx || (window.__ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })), memo = {};
  const rgb = c => { if (memo[c]) return memo[c]; const m = /^rgba?\(([^)]+)\)$/.exec(c); let v; if (m) { const p = m[1].split(/[ ,/]+/).map(Number); v = [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]]; } else { cv.canvas.width = cv.canvas.height = 1; cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; v = [d[0], d[1], d[2], d[3] / 255]; } return memo[c] = v; };
  const over = (f, b) => { const a = f[3]; return [0, 1, 2].map(i => f[i] * a + b[i] * (1 - a)).concat(1); };
  const lum = c => { const v = c.slice(0, 3).map(x => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ground = e => { const st = []; for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.backgroundImage !== 'none') return null; const c = rgb(s.backgroundColor); if (c[3] > 0) st.push(c); if (c[3] >= 1) break; if ((s.position === 'absolute' || s.position === 'fixed') && !(c[3] >= 1) && p.closest('.ui-stage, .wb-stage, .stage, figure')) return null; } let b = [255, 255, 255, 1]; if (!st.length || st[st.length - 1][3] < 1) b = rgb(getComputedStyle(document.documentElement).backgroundColor); while (st.length) b = over(st.pop(), b); return b; };
  const tw = document.createTreeWalker(base, NodeFilter.SHOW_TEXT), done = new Set();
  for (let t = tw.nextNode(); t; t = tw.nextNode()) {
    const e = t.parentElement; if (!t.data.trim() || !e || done.has(e)) continue; done.add(e);
    if (e.closest('script, style, svg, canvas, .sr, [aria-disabled="true"], :disabled, .skip-link, option') || !vis(e)) continue;
    let op = 1; for (let p = e; p; p = p.parentElement) op *= parseFloat(getComputedStyle(p).opacity);
    const s = getComputedStyle(e), g = ground(e); if (!g) continue;
    const f = rgb(s.color), c = over([f[0], f[1], f[2], f[3] * op], g), L1 = lum(c), L2 = lum(g), r = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05), px = parseFloat(s.fontSize), big = px >= 24 || px >= 18.66 && +s.fontWeight >= 700;
    if (r < (big ? 3 : 4.5) - 0.02) add('contrast', e, r.toFixed(2) + ' to 1: "' + t.data.trim().slice(0, 30) + '"');
  }
  return out;
}

const isUrl = /^https?:/i.test(PAGE);
let B = null; try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
if (!B) { console.log('skip  accessibility checks: no Edge or Chrome found'); process.exit(0); }
if (!isUrl && !existsSync(resolve(PAGE))) { console.log('skip  accessibility checks: no built page at ' + PAGE + ' (run node build.mjs)'); process.exit(0); }
const S = await B.launch({ width: 1440, height: 900 });
const J = async e => JSON.parse(await S.eval('(async () => JSON.stringify(await (' + e + ')))()') || 'null');
const size = async (w, h, theme = 'dark', forced = false) => {
  await S.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
  await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'forced-colors', value: forced ? 'active' : 'none' }] });
};
const fresh = async (route, extra = '', theme = 'dark') => {
  await S.eval("(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true); BL.store.set('theme', '" + theme + "');" + extra + " BL.store.flush(); return true; })()");
  await S.open(PAGE, route);
  await S.waitFor("document.getElementById('view') && document.getElementById('view').children.length > 0 && !document.getElementById('boot')", 12000).catch(() => {});
  await S.eval('document.fonts.ready.then(() => true)'); await sleep(450);
};
const KEY = { Tab: [9, 'Tab'], Enter: [13, 'Enter', '\r'], Escape: [27, 'Escape'], ArrowDown: [40, 'ArrowDown'], ArrowRight: [39, 'ArrowRight'], k: [75, 'KeyK'] };
const key = async (k, mods = 0) => { const d = KEY[k], b = { key: k, code: d[1], windowsVirtualKeyCode: d[0], nativeVirtualKeyCode: d[0], modifiers: mods };
  await S.send('Input.dispatchKeyEvent', { type: d[2] ? 'keyDown' : 'rawKeyDown', ...b, ...(d[2] ? { text: d[2], unmodifiedText: d[2] } : {}) }); await S.send('Input.dispatchKeyEvent', { type: 'keyUp', ...b }); await sleep(60); };
// where the focus is: its element, whether it is seen, and whether something else lies over its middle
const AT = '(' + (() => {
  // what a person sees of an element: outline, shadow, border, ground, underline, and where it stands (the skip link comes into view); an outline or shadow nobody can see counts as none
  const look = x => { const c = getComputedStyle(x), clear = v => /^rgba\([^)]*, 0\)$|transparent/.test(v); return [c.outlineStyle === 'none' || !(parseFloat(c.outlineWidth) > 0) || clear(c.outlineColor) ? 'none' : c.outlineStyle + c.outlineWidth + c.outlineColor, c.boxShadow, c.borderTopColor, c.borderBottomColor, c.borderLeftColor, c.backgroundColor, c.backgroundImage, c.textDecorationLine === 'none' ? 'none' : c.textDecorationLine + c.textDecorationColor, c.transform, c.top].join('|'); };
  const all = e => { const L = [e, ...e.children]; for (let p = e.parentElement, k = 0; p && p.id !== 'view' && p !== document.body && k < 3; p = p.parentElement, k++) L.push(p); return L.map(look).join('#'); };
  const a = document.activeElement, none = !a || a === document.body || a === document.documentElement, was = window.__was; let prev = null;
  // the element the focus has just left, compared with itself: did it look different while it had the focus? A slider's mark is on its
  // thumb, which a script cannot read: it is listed by name
  if (was && was.e !== a) prev = { id: was.id, text: was.text, mark: !was.e.isConnected || !was.e.getClientRects().length ? null : was.e.matches('input[type=range]') ? 'thumb' : all(was.e) !== was.all };
  if (none) { window.__was = null; return { body: true, prev }; }
  const b = a.getBoundingClientRect(), text = (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!was || was.e !== a) window.__was = { e: a, id: a.id, text, all: all(a) };
  return { id: a.id, tag: a.localName, cls: a.className && a.className.baseVal === undefined ? a.className : '', text, href: a.getAttribute('href') || '', prev,
    seen: b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth };
}).toString() + ')()';
const check = (found, route, set, always) => {
  for (const f of found) {
    const own = always || f.where === 'frame' || OWN.has(route); all.push({ route, set, own, ...f });
    if (own || STRICT) ok(false, route + ' ' + set + ': ' + f.check + ' ' + f.sel, f.what);
    else { if (!listed.has(route)) listed.set(route, new Map()); const m = listed.get(route), k = f.check + ' ' + f.sel; if (!m.has(k)) m.set(k, f.what + (f.check === 'contrast' ? ' (' + set + ')' : '')); }
  }
  n++;
};

try {
  await S.open(PAGE, 'home'); await sleep(500);
  // ---------------------------------------------------------------- 1. the rules, on every page
  if (on('rules')) {
    const routes = (await J("(() => { const out = [], add = r => { if (!out.includes(r)) out.push(r); }; add('home'); for (const g of BL.GROUPS) for (const s of BL.sections(g[0], true)) { if (!BL.views[s.id]) continue; add(s.id); const p = (BL.PRESETS[s.id] || [])[0]; if (p && /^[a-z]+-[a-z0-9-]+$/.test(s.id + '-' + p.id)) add(s.id + '-' + p.id); } add('module-photonbeams'); if (BL.TUTORIALS.length) add('tutorial-' + BL.TUTORIALS[0].id); add('labs'); add('labs-beamlab'); add('role'); add('search'); add('nosuchpage'); return out; })()")).filter(r => !ONLY || ONLY.test(r));
    for (const [w, h] of SIZES) {
      await size(w, h);
      for (let i = 0; i < routes.length; i++) {
        const route = routes[i];
        if (i % 12 === 0) { await size(w, h, 'dark'); await fresh(route); } else { await S.eval('BL.go(' + JSON.stringify(route) + '); true'); await sleep(420); }
        for (const theme of w >= 768 ? ['dark', 'light'] : ['dark']) {
          if (w >= 768) { await S.setTheme(theme); await size(w, h, theme); await S.eval("(() => { let s = document.getElementById('t-still'); if (!s) { s = document.createElement('style'); s.id = 't-still'; s.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }'; document.head.appendChild(s); } return true; })()"); await sleep(160); }
          check(await J('(' + rules.toString() + ')(null)'), route, w + 'x' + h + ' ' + theme);
        }
        const er = S.errors(); ok(er.length === 0, route + ' ' + w + 'x' + h + ': no error is logged', er.slice(0, 2)); if (er.length) await fresh(route);
      }
    }
    const kinds = {}; let k = 0; for (const [r, m] of listed) { console.log('listed  ' + r + ': ' + [...m].map(([a, b]) => a + (b ? ' [' + b + ']' : '')).slice(0, 12).join('; ') + (m.size > 12 ? '; and ' + (m.size - 12) + ' more' : '')); for (const a of m.keys()) { const c = a.split(' ')[0]; kinds[c] = (kinds[c] || 0) + 1; k++; } }
    console.log('listed  in all: ' + k + ' faults of the sections\' own pages on ' + listed.size + ' of ' + routes.length + ' routes ' + JSON.stringify(kinds));
  }

  // ---------------------------------------------------------------- 2. what opens over a page
  if (on('layers')) {
    const LIVE = "[...document.querySelectorAll('[aria-live]:not([aria-live=\"off\"]), [role=\"status\"], [role=\"alert\"], [role=\"log\"]')].filter(e => !document.getElementById('view').contains(e)).map(e => e.id || e.outerHTML.slice(0, 80))";
    for (const [w, h] of [[1440, 900], [375, 812], [320, 640]]) for (const theme of w > 1000 ? ['dark', 'light'] : ['dark']) {
      const set = w + 'x' + h + ' ' + theme; await size(w, h, theme); await fresh('tank', '', theme);
      ok((await J(LIVE)).every(i => i === 'announcer'), set + ': #announcer is the one live region of the frame', await J(LIVE));
      if (w < 1000) {
        await S.eval("(document.getElementById(document.documentElement.getAttribute('data-tabbar') === 'on' ? 'tab-menu' : 'top-menu')).click(); true"); await sleep(350);
        check(await J('(' + rules.toString() + ")('#side')"), 'the drawer', set, true); await key('Escape'); await sleep(250);
      }
      if (await J("(() => { const b = document.getElementById('role-chip'); if (!b || !b.getClientRects().length) return false; b.click(); return true; })()")) { await sleep(250); check(await J('(' + rules.toString() + ")('.role-menu')"), 'the pathway menu', set, true); await key('Escape'); await sleep(150); }
      await key('k', 2); await sleep(350); await S.send('Input.insertText', { text: 'photon' }); await sleep(500);
      check(await J('(' + rules.toString() + ")('#cmdk')"), 'the palette', set, true);
      ok((await J(LIVE)).every(i => i === 'announcer' || i === 'cmdk-say'), set + ': with the palette open, its own #cmdk-say is the only other live region', await J(LIVE));
      await key('Escape'); await sleep(250);
      await S.eval('BL.ui.display.open(); true'); await sleep(350); check(await J('(' + rules.toString() + ")('#display')"), 'Display and access', set, true);
      // one sheet at a time: the set-up sheet closes the display sheet, and the other way round
      if (w < 768) {
        await S.eval('BL.ui.controlsSheet.open(); true'); await sleep(350);
        const a = await J("({ d: BL.ui.display.isOpen(), c: BL.ui.controlsSheet.isOpen(), v: document.documentElement.getAttribute('data-sheet') })"); ok(!a.d && a.c, set + ': opening the set-up sheet closes Display and access', a);
        await S.eval('BL.ui.display.open(); true'); await sleep(350);
        const b = await J("({ d: BL.ui.display.isOpen(), c: BL.ui.controlsSheet.isOpen(), v: document.documentElement.getAttribute('data-sheet') })"); ok(b.d && !b.c && b.v === 'display', set + ': opening Display and access closes the set-up sheet', b);
      }
      await S.eval('BL.ui.display.close(); true'); await sleep(200);
      if (w < 768) {
        // every other pair: what opens second is alone, over everything, and its first control is the one a finger would meet
        const OPEN = { display: "BL.ui.display.open()", controls: "document.getElementById('tab-controls').click()", pathway: "document.getElementById('role-chip').click()", setups: "document.querySelector('#view .ui-chips-open').click()" };
        const NOW = "(() => { const shown = e => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; const o = { display: BL.ui.display.isOpen(), controls: BL.ui.controlsSheet.isOpen(), pathway: shown(document.querySelector('.role-menu')), setups: [...document.querySelectorAll('.setup-panel')].some(shown) }; const a = document.activeElement, b = a.getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { open: Object.keys(o).filter(k => o[k]), at: a.id || a.className || a.localName, hit: !!e && (a.contains(e) || e.contains(a) && e !== document.body && e !== document.documentElement), inside: b.top >= 0 && b.bottom <= innerHeight + 1 }; })()";
        for (const [one, two] of [['display', 'pathway'], ['pathway', 'display'], ['controls', 'pathway'], ['pathway', 'controls'], ['display', 'setups'], ['controls', 'setups'], ['setups', 'display'], ['setups', 'pathway']]) {
          await S.eval("BL.go('home'); true"); await sleep(300); await S.eval("BL.go('tank'); true"); await sleep(500);
          await S.eval(OPEN[one] + '; true'); await sleep(350); const x = await J(NOW); await S.eval(OPEN[two] + '; true'); await sleep(400); const y = await J(NOW);
          ok(x.open.join() === one && y.open.join() === two, set + ': ' + two + ' opened over ' + one + ' is the one open', { first: x.open, then: y.open }); ok(y.hit && y.inside, set + ': ' + two + ' over ' + one + ': the focused control is seen and can be pressed', y);
          if (two === 'setups') { const bar = await J("(() => { const t = document.querySelector('header.top'), b = t.getBoundingClientRect(), miss = []; for (let x = 6; x < b.width - 4; x += 12) { const e = document.elementFromPoint(x, b.top + b.height / 2); if (!e || !t.contains(e)) miss.push([x, e && (e.id || e.className)]); } return miss; })()"); ok(bar.length === 0, set + ': the open set-up list leaves the top bar whole', bar.slice(0, 4)); }
        }
        await S.eval("BL.go('home'); true"); await sleep(300); await S.eval("BL.go('tank'); true"); await sleep(400);
      }
      await S.eval('BL.ui.keys.open(); true'); await sleep(300);
      if (await J("!!document.querySelector('dialog#keys[open]')")) { check(await J('(' + rules.toString() + ")('dialog#keys')"), 'the list of keys', set, true); await key('Escape'); await sleep(200); }
      // on a phone the small controls of the pages take a finger 36 px high, and the page keeps its layout (the hit area is drawn outside them)
      if (w === 375) for (const [route, sel] of [['geom', '.geom-vis'], ['mrphys', '.wb-eyebrow a'], ['missions', '.mh-sec-h h3 a'], ['uncert', 'input[type="range"]:not(.ui-range)'], ['imaging', 'input[type="range"]:not(.ui-range)']]) {
        await S.eval('BL.go(' + JSON.stringify(route) + '); true'); await sleep(500);
        const hit = await J("(() => { const L = [...document.querySelectorAll('#view ' + " + JSON.stringify(sel) + ")].filter(e => e.getClientRects().length); return L.map(e => { const b = e.getBoundingClientRect(), s = getComputedStyle(e, '::after'), on = s.content !== 'none' && s.position === 'absolute'; return Math.round(b.height - (on ? Math.min(0, parseFloat(s.top)) + Math.min(0, parseFloat(s.bottom)) : 0)); }); })()");
        if (hit.length) ok(hit.every(v => v >= 36), route + ' at 375 px: ' + sel + ' takes a finger at least 36 px high', hit.slice(0, 6)); else console.log('note  ' + route + ' shows no ' + sel + ' on arrival');
      }
      // the import window: named, closed by a change of page and by Back
      await S.eval("BL.go('home'); true"); await sleep(450); await S.eval("BL.go('tank'); true"); await sleep(450);
      await S.eval("BL.importer.open({ onData() {} }); true"); await sleep(300); check(await J('(' + rules.toString() + ")('#imp-dialog')"), 'the import window', set, true);
      await S.eval('history.back(); true'); await sleep(600);
      const im = await J("({ open: !!document.getElementById('imp-dialog'), route: BL.route().name, body: document.activeElement === document.body })"); ok(!im.open && !im.body, set + ': Back closes the import window, and the focus is on the page', im);
      // a chart with a mark and a second panel: every upright line it draws stops short of the second panel's title
      const cut = await J(`(async () => { const P = CanvasRenderingContext2D.prototype, keep = { m: P.moveTo, l: P.lineTo, s: P.stroke, b: P.beginPath, t: P.fillText }, up = [], said = []; let at = null, path = [];
        P.beginPath = function () { path = []; return keep.b.call(this); }; P.moveTo = function (x, y) { at = [x, y]; return keep.m.call(this, x, y); };
        P.lineTo = function (x, y) { if (at && Math.abs(at[0] - x) < 0.01) path.push([x, Math.min(at[1], y), Math.max(at[1], y)]); at = [x, y]; return keep.l.call(this, x, y); };
        P.stroke = function () { up.push(...path); return keep.s.apply(this, arguments); };
        P.fillText = function (t, x, y) { const m = this.measureText(t), w = m.width, l = this.textAlign === 'right' ? x - w : this.textAlign === 'center' ? x - w / 2 : x; said.push([t, l, l + w, y - m.actualBoundingBoxAscent, y + m.actualBoundingBoxDescent]); return keep.t.apply(this, arguments); };
        const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:0;top:0;width:330px'; document.body.appendChild(box); const ch = new BL.Chart(box, {});
        try { ch.set({ label: 'Two panels', x: { name: 'x', unit: 'cm' }, y: { name: 'y', unit: '%' }, marks: [{ x: 0.6, label: 'mark' }], series: [{ name: 'A', pts: [[0, 1], [1, 2], [2, 3]] }], diff: { label: 'Measured minus true', name: 'difference', unit: '%', series: [{ name: 'D', pts: [[0, 0.1], [1, 0.2], [2, -0.1]] }] } }); await new Promise(r => setTimeout(r, 200)); }
        finally { P.moveTo = keep.m; P.lineTo = keep.l; P.stroke = keep.s; P.beginPath = keep.b; P.fillText = keep.t; ch.destroy(); box.remove(); }
        const t = said.filter(x => /^Measured minus true/.test(x[0])); return { titles: t.length, lines: up.length, through: up.filter(u => t.some(q => u[0] > q[1] && u[0] < q[2] && u[1] < q[4] - 1 && u[2] > q[3] + 1)) }; })()`);
      ok(cut.titles > 0 && cut.lines > 2 && cut.through.length === 0, set + ': no line of a chart runs through the title of its second panel', cut);
      if (w < 768) {
        // with a sheet over a phone page the picture's least height grows with the text
        await S.eval("BL.ui.display.set('text', '150'); BL.go('tank'); true"); await sleep(450);
        await S.eval("BL.ui.display.open(); true"); await sleep(450);
        const fl = await J("(() => { const wb = document.querySelector('#view .wb'), v = wb.style.getPropertyValue('--stage-h'), p = document.createElement('div'); p.style.cssText = 'position:absolute;height:' + ((/calc\\(160px[^)]*\\)*/.exec(v) || ['0px'])[0].replace(/,.*$/, '')); wb.appendChild(p); const r = { v, least: p.getBoundingClientRect().height, ts: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ts')) }; p.remove(); return r; })()");
        await S.eval("BL.ui.display.close(); BL.ui.display.set('text', '100'); true"); await sleep(300);
        ok(fl.ts === 1.5 && Math.abs(fl.least - 240) < 1, set + ': with a sheet open at 150 % text the picture keeps 240 px at least', fl);
        // read-outs that fill while they are in view mark the Results key at once, with no scroll
        const mk = await J("(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), k = document.getElementById('tab-results'), t = document.getElementById('tank-tiles'); const had = [...t.childNodes]; while (t.firstChild) t.removeChild(t.firstChild); await wait(200); t.style.minHeight = '60px'; const held = []; for (let e = t; e && e.id !== 'view'; e = e.parentElement) if (getComputedStyle(e).display === 'none' || e.hidden) { held.push([e, e.hidden]); e.hidden = false; e.style.setProperty('display', 'block', 'important'); } await wait(100); t.scrollIntoView({ block: 'center' }); await wait(500); const a = k.hasAttribute('data-here'), y = scrollY; t.appendChild(document.createElement('div')); await wait(120); const b = k.hasAttribute('data-here'), y2 = scrollY; const h = t.getClientRects().length; t.style.minHeight = ''; held.forEach(([e, v]) => { e.hidden = v; e.style.removeProperty('display'); }); while (t.firstChild) t.removeChild(t.firstChild); had.forEach(n => t.appendChild(n)); return { a, b, y, y2, h, held: held.map(x => x[0].id || x[0].className) }; })()");
        ok(!mk.a && mk.b && Math.abs(mk.y - mk.y2) < 2, set + ': read-outs that fill in view mark the Results key without a scroll', mk);
      } else {
        // the filter of All labs writes its history entry once the typing rests, and at once when something is opened
        await S.eval("BL.go('labs'); true"); await sleep(600);
        const hs = await J("(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), f = document.getElementById('labs-filter'), R = history.replaceState; let n = 0; history.replaceState = function () { n++; return R.apply(this, arguments); }; try { for (const v of ['t', 'ta', 'tan', 'tank']) { f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); await wait(40); } const typing = n; await wait(450); const rest = n; f.value = 'tan'; f.dispatchEvent(new Event('input', { bubbles: true })); const m = n; f.dispatchEvent(new Event('blur')); return { typing, rest, left: n - m }; } finally { history.replaceState = R; } })()");
        ok(hs.typing === 0 && hs.rest === 1 && hs.left === 1, set + ': All labs writes one history entry when the typing rests, and at once when the box is left', hs);
      }
      ok(S.errors().length === 0, set + ': no error is logged with the layers', S.errors().slice(0, 2));
    }
  }

  // the pathway menu fits a low window: it scrolls inside itself, and the chosen pathway is in view; the buttons of the top bar grow
  // with "Large" targets; a rack's name moves nothing when it takes the focus
  if (on('layers')) {
    for (const [w, h] of [[320, 256], [320, 480], [812, 375]]) {
      await size(w, h); await fresh('home', " BL.setRole('hp', true);");
      if (!await J("(() => { const b = document.getElementById('role-chip'); return !!b && b.getClientRects().length > 0; })()")) { console.log('note  no pathway button at ' + w + ' x ' + h); continue; }
      await S.eval("document.getElementById('role-chip').click(); true"); await sleep(300); await S.eval("(document.querySelector('.role-menu [aria-checked=\"true\"]') || document.querySelector('.role-menu .role-opt')).focus(); true"); await sleep(150);
      const m = await J("(() => { const e = document.querySelector('.role-menu'), b = e.getBoundingClientRect(), a = document.activeElement.getBoundingClientRect(), L = [...e.querySelectorAll('.role-opt')]; L[L.length - 1].focus(); const z = document.activeElement.getBoundingClientRect(), tip = document.querySelector('#tabbar') && document.documentElement.getAttribute('data-tabbar') === 'on' ? document.querySelector('#tabbar').getBoundingClientRect().top : innerHeight; return { top: Math.round(b.top), bottom: Math.round(b.bottom), foot: Math.round(tip), at: [Math.round(a.top), Math.round(a.bottom)], last: [Math.round(z.top), Math.round(z.bottom)], scrolls: e.scrollHeight > e.clientHeight }; })()");
      ok(m.top >= 0 && m.bottom <= m.foot + 1 && m.at[0] >= m.top - 1 && m.at[1] <= m.bottom + 1 && m.last[0] >= m.top - 1 && m.last[1] <= m.bottom + 1, 'the pathway menu at ' + w + ' x ' + h + ' is inside the window, and the focus stays in it', m);
    }
    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await size(w, h); await fresh('tank', " "); await S.eval("BL.ui.display.set('size', 'large'); true"); await sleep(300);
      // the area's name in the trail is a link in a line of words: 24 px is its rule
      const low = await J("[...document.querySelectorAll('header.top button, header.top a')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('#crumbs, .crumbs, .role-menu')).map(e => [e.id || e.className, Math.round(e.getBoundingClientRect().height)]).filter(x => x[1] < 44)");
      ok(low.length === 0, 'Large targets at ' + w + ' x ' + h + ': every button of the top bar is at least 44 px high', low); await S.eval("BL.ui.display.reset(); true");
    }
    await size(1440, 900); await fresh('labs-beamlab');
    const mv = await J("(async () => { const h = document.getElementById('labs-h-beamlab'), pos = () => [h, ...h.children].map(e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width].map(v => Math.round(v * 10) / 10).join(); }).join(' '); h.blur(); h.focus({ preventScroll: true, focusVisible: true }); await new Promise(r => setTimeout(r, 80)); const a = pos(), un = [...h.children].map(e => getComputedStyle(e).textDecorationLine); h.blur(); await new Promise(r => setTimeout(r, 80)); return { a, b: pos(), un, k: [...h.children].map(e => e.getAttribute('class')) }; })()");
    ok(mv.a === mv.b && mv.un.filter(x => x === 'underline').length === 1 && /labs-band-t/.test(mv.k[mv.un.indexOf('underline')]), 'a rack of All labs: the mark underlines its name alone and moves nothing', mv);
    const near = await J("(async () => { const r = {}; for (const q of ['nosuchpage', 'zzqx', 'watertank', 'photonbeam', 'mrfysics']) { BL.go(q); await new Promise(z => setTimeout(z, 250)); r[q] = [document.getElementById('lost-near-h').textContent, [...document.querySelectorAll('#lost-list a')].map(a => a.getAttribute('href')).join(' ')]; } return r; })()").catch(e => String(e));
    ok(near.nosuchpage && near.nosuchpage[0] === 'Good places to go' && near.nosuchpage[1] === '#home #labs #questions #tutorials' && near.zzqx[0] === 'Good places to go', 'a wrong address like nothing here offers four good places', near);
    ok(near.watertank && near.watertank[0] === 'Nearest matches' && /^#tank/.test(near.watertank[1]) && /module-photonbeams/.test(near.photonbeam[1]) && /mrphys/.test(near.mrfysics[1]), 'a near miss still finds the page meant', near);
  }

  // ---------------------------------------------------------------- 3. the walks
  if (on('walks')) {
    const steps = [], thumbs = new Set();
    // whether a step was marked is known when the focus has moved on: the element is then compared with itself
    const tell = a => { const p = a && a.prev; if (!p || p.mark === null) return; for (let i = steps.length - 1; i >= 0 && i >= steps.length - 3; i--) if (steps[i].id === p.id && steps[i].text === p.text && steps[i].mark === undefined) { steps[i].mark = p.mark; if (p.mark === 'thumb') thumbs.add(p.id || p.text); return; } };
    const step = async (what, k, mods) => { if (k) await key(k, mods); const a = await J(AT); tell(a); const { prev, ...rest } = a; steps.push({ what, ...rest }); return a; };
    const until = async (what, test, max = 60, k = 'Tab', mods = 0) => { for (let i = 0; i < max; i++) { const a = await step(what, k, mods); if (test(a)) return a; } return null; };
    const over = (walk, least = 5) => { ok(steps.every(a => !a.body), walk + ': the focus is on the body at no step', steps.filter(a => a.body).map(a => a.what)); ok(steps.every(a => a.body || a.seen), walk + ': the focused element is in view at every step', steps.filter(a => !a.body && !a.seen).slice(0, 4)); const told = steps.filter(a => a.mark !== undefined); ok(told.length >= least && told.every(a => a.mark), walk + ': every element looks different while it has the focus', told.filter(a => !a.mark).slice(0, 4)); console.log('walk  ' + walk + ': ' + steps.length + ' steps, ' + told.length + ' compared with the same element without the focus' + (thumbs.size ? '; sliders, whose thumb carries the mark: ' + [...thumbs].join(', ') : '')); steps.length = 0; thumbs.clear(); };
    // a. Home to a laboratory through the sidebar
    await size(1440, 900); await fresh('home');
    ok((await J(AT)).tag === 'h1', 'walk 1: a fresh Home has the focus on its h1');
    await until('back to the top', a => a.cls && /skip-link/.test(a.cls), 80, 'Tab', 8);
    const g = await until('to the Beam lab group', a => a.id === 'nav-g-beamlab'); ok(!!g, 'walk 1: Tab from the skip link reaches the Beam lab group');
    await step('open the group', 'Enter'); await sleep(200);
    if (await J("document.getElementById('nav-g-beamlab').getAttribute('aria-expanded')") !== 'true') await step('open the group', 'Enter');
    const t = await until('to Water tank', a => a.href === '#tank', 12); ok(!!t, 'walk 1: Tab reaches "Water tank" in the open list');
    await key('Enter'); await sleep(700); const h1 = await step('arrive'); ok(h1.id === 'tank-title', 'walk 1: Enter opens the page and the focus is on its heading', h1);
    ok(/Water tank/.test(await S.eval("document.getElementById('announcer').textContent")), 'walk 1: the arrival is announced', await S.eval("document.getElementById('announcer').textContent"));
    // the arrival mark: a bar under the words of the heading, no ring round it, in a colour that stands out, on no neighbour
    // (measured from the line the letters stand on: the title's box holds the bar and reaches lower than it)
    const m = await J("(() => { const e = document.getElementById('tank-title'), s = getComputedStyle(e), b = e.getBoundingClientRect(), bar = s.textDecorationLine === 'underline' && s.textDecorationThickness === '3px' && !/^rgba\\([^)]*, 0\\)$|transparent/.test(s.textDecorationColor), r = document.createRange(); r.selectNodeContents(e); const w = r.getBoundingClientRect().width; const z = document.createElement('span'); z.style.cssText = 'display:inline-block;width:0;height:0'; e.appendChild(z); const low = z.getBoundingClientRect().bottom + (parseFloat(s.textUnderlineOffset) || 0) + (parseFloat(s.textDecorationThickness) || 0); z.remove(); const near = [...document.querySelectorAll('#view .wb-head *, #view .wb-head')].filter(x => x !== e && !e.contains(x) && !x.contains(e) && x.getClientRects().length && getComputedStyle(x).position !== 'absolute' && [...x.childNodes].some(k => k.nodeType === 3 && k.data.trim())).filter(x => { const c = document.createRange(); c.selectNodeContents(x); return [...c.getClientRects()].some(q => { const lead = Math.max(0, (q.height - parseFloat(getComputedStyle(x).fontSize)) / 2); return q.left < b.right && q.right > b.left && q.top + lead < low + 1 && q.bottom - lead > low; }); }).map(x => x.id || x.className); return { bar, outline: s.outlineColor, near }; })()");
    ok(m.bar && /rgba\(0, 0, 0, 0\)|transparent/.test(m.outline) && m.near.length === 0, 'walk 1: the arrival mark underlines the words and touches no neighbour', m);
    over('walk 1, the sidebar');
    // b. the palette
    await fresh('home'); await key('Tab'); const from = await J(AT);
    await step('open the palette', 'k', 2); await sleep(300); ok((await J(AT)).id === 'cmdk-input', 'walk 2: Ctrl+K puts the focus in the search box', await J(AT));
    await step('close it', 'Escape'); await sleep(200); ok((await J(AT)).id === from.id && (await J(AT)).text === from.text, 'walk 2: Escape gives the focus back', [from, await J(AT)]);
    await step('open it again', 'k', 2); await sleep(250); await S.send('Input.insertText', { text: 'tretment machnes' }); await sleep(600);
    ok(/result/i.test(await S.eval("document.getElementById('cmdk-say').textContent")), 'walk 2: the number of results is said, a misspelling included', await S.eval("document.getElementById('cmdk-say').textContent"));
    await step('down', 'ArrowDown'); ok(await J("!!document.getElementById(document.getElementById('cmdk-input').getAttribute('aria-activedescendant'))"), 'walk 2: the arrows move the active option');
    await key('Enter'); await sleep(800); const p = await step('arrive'); ok(/^h[12]$/.test(p.tag) && await J("!document.querySelector('#cmdk[open]')"), 'walk 2: Enter opens the page, the palette is closed and the focus is on a heading', p);
    over('walk 2, the palette', 1);      // the palette closes under most of its steps: what is gone cannot be compared
    // c. the drawer and the sheets on a phone
    await size(375, 812); await fresh('tank'); await until('to Menu', a => a.id === 'tab-menu', 160);
    ok((await J(AT)).id === 'tab-menu', 'walk 3: Tab reaches Menu in the bottom bar', await J(AT));
    await step('open the drawer', 'Enter'); await sleep(350); ok(await J("document.getElementById('side').contains(document.activeElement)"), 'walk 3: the drawer takes the focus', await J(AT));
    let inside = true; for (let i = 0; i < 40; i++) { await step('in the drawer', 'Tab'); if (!await J("document.getElementById('side').contains(document.activeElement)")) inside = false; } ok(inside, 'walk 3: Tab keeps to the open drawer');
    await step('close the drawer', 'Escape'); await sleep(300); const b1 = await step('after the drawer'); ok(b1.id === 'tab-menu', 'walk 3: Escape gives the focus back to Menu', b1);
    for (const id of ['tab-controls', 'tab-display']) {
      if (!await J("!!document.getElementById('" + id + "') && document.getElementById('" + id + "').getClientRects().length > 0")) continue;
      await S.eval("document.getElementById('" + id + "').focus(); true"); await step('open ' + id, 'Enter'); await sleep(350); await step('in ' + id, 'Tab'); await step('in ' + id, 'Tab'); await step('close ' + id, 'Escape'); await sleep(300);
      const b2 = await step('after ' + id); ok(b2.id === id, 'walk 3: Escape gives the focus back to ' + id, b2);
    }
    await S.eval("document.getElementById('top-display') && document.getElementById('top-display').focus(); true");
    if ((await J(AT)).id === 'top-display') { await step('open the display sheet', 'Enter'); await sleep(350); for (let i = 0; i < 6; i++) await step('in the display sheet', 'Tab'); await step('close it', 'Escape'); await sleep(300); const b3 = await step('after the display sheet'); ok(b3.id === 'top-display', 'walk 3: Escape gives the focus back to the display button', b3); }
    over('walk 3, the drawer and the sheets');
  }

  // ---------------------------------------------------------------- 4. forced colours
  if (on('forced')) for (const theme of ['dark', 'light']) {
    await size(1440, 900, theme, true);
    for (const route of ['home', 'labs', 'module-photonbeams', 'questions']) {
      await fresh(route, " BL.store.set('mod-photonbeams', BL.store.get('mod-photonbeams', {}));", theme);
      ok(await J("matchMedia('(forced-colors: active)').matches"), route + ' forced colours, ' + theme + ': the browser forces them');
      const lost = []; let last = '';
      for (let i = 0; i < 45; i++) { await key('Tab'); const a = await J("(() => { const a = document.activeElement; if (!a || a === document.body) return { body: 1 }; let e = a; const mark = x => [null, '::after', '::before'].some(p => { const s = getComputedStyle(x, p); return (!p || s.content !== 'none') && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && !/^rgba\\(.*, 0\\)$|transparent/.test(s.outlineColor); }); let m = mark(a); for (let p = a.parentElement, k = 0; !m && p && k < 3; p = p.parentElement, k++) m = p.matches(':focus-within') && mark(p); return { m, at: a.localName + (a.id ? '#' + a.id : '.' + a.className) }; })()"); if (a.body || a.at === last) continue; last = a.at; if (!a.m) lost.push(a.at); }
      ok(lost.length === 0, route + ' forced colours, ' + theme + ': every control reached by Tab shows a ring', lost.slice(0, 6));
      // the selected states: the current row of the sidebar, a pressed or chosen button, the progress bar
      const st = await J("(() => { const px = (e, p) => { const s = getComputedStyle(e, p); return [s.backgroundColor, s.color, s.outlineStyle, s.borderColor, s.fontWeight, s.textDecorationLine, p ? s.content : ''].join('|'); }, out = []; const cur = document.querySelector('#nav .nav-row[aria-current], #nav .side-link[aria-current]'), other = document.querySelector('#nav .nav-row:not([aria-current])'); if (cur && other) out.push(['the current row', px(cur) + px(cur, '::before') !== px(other) + px(other, '::before')]); for (const g of document.querySelectorAll('#view [role=\"radiogroup\"], #view .ui-seg, #view .seg')) { if (!g.getClientRects().length) continue; const on = g.querySelector('[aria-checked=\"true\"], [aria-pressed=\"true\"]'), off = g.querySelector('[aria-checked=\"false\"], [aria-pressed=\"false\"]'); if (on && off) out.push([(g.id || g.className) + ' chosen', px(on) + px(on, '::before') !== px(off) + px(off, '::before')]); } for (const b of document.querySelectorAll('#view .bar > i')) if (b.getClientRects().length && b.parentElement.getClientRects().length && b.getBoundingClientRect().width > 1) { out.push(['progress in ' + (b.parentElement.closest('[id]') || {}).id, getComputedStyle(b).backgroundColor !== getComputedStyle(b.parentElement).backgroundColor]); } return out; })()");
      ok(st.every(x => x[1]), route + ' forced colours, ' + theme + ': chosen states and progress are told apart', st.filter(x => !x[1]));
    }
  }

  // ---------------------------------------------------------------- 5. small windows and large text
  if (on('text')) {
    for (const [w, h, set, tag] of [[320, 640, '', '100 %'], [320, 640, " BL.store.set('text', '150'); BL.store.set('space', 'roomy');", '150 %, Roomy'], [375, 812, " BL.store.set('text', '150'); BL.store.set('space', 'roomy');", '150 %, Roomy']]) {
      await size(w, h);
      for (const route of ['home', 'labs', 'labs-beamlab', 'role', 'search', 'module-photonbeams', 'nosuchpage', '(drawer)', '(display)']) {
        await fresh(route[0] === '(' ? 'home' : route, set);
        if (route === '(drawer)') { await S.eval("(document.getElementById(document.documentElement.getAttribute('data-tabbar') === 'on' ? 'tab-menu' : 'top-menu')).click(); true"); await sleep(350); }
        if (route === '(display)') { await S.eval('BL.ui.display.open(); true'); await sleep(350); }
        const r = await J("(() => { const W = document.documentElement.clientWidth, out = [], wide = document.documentElement.scrollWidth - W; const root = " + (route === '(drawer)' ? "document.getElementById('side')" : route === '(display)' ? "document.getElementById('display')" : 'document.body') + "; for (const e of root.querySelectorAll('*')) { if (e.closest('svg, script, style, .sr, .skip-link, canvas') || !e.checkVisibility()) continue; if (" + JSON.stringify(route) + "[0] !== '(' && e.closest('#side')) continue; const s = getComputedStyle(e), b = e.getBoundingClientRect(); if (!b.width || !b.height || b.width <= 1) continue; const own = [...e.childNodes].some(k => k.nodeType === 3 && k.data.trim()); if (own && /(hidden|clip)/.test(s.overflowX + s.overflowY) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && !e.closest('.crumbs, #crumbs, .wb-purpose.is-clamped')) out.push('cut ' + (e.id || e.className) + ' \"' + e.textContent.trim().slice(0, 30) + '\"'); if (own && (b.right > W + 1 || b.left < -1)) { let sc = false; for (let p = e.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) sc = true; if (!sc) out.push('outside ' + (e.id || e.className) + ' ' + Math.round(b.right)); } } return { wide, out: out.slice(0, 8) }; })()");
        ok(r.wide <= 1, route + ' at ' + w + ' x ' + h + ', ' + tag + ': no wider than the window', r.wide); ok(r.out.length === 0, route + ' at ' + w + ' x ' + h + ', ' + tag + ': no text is cut or outside', r.out);
        // the name of the page is readable in the top bar
        if (route[0] !== '(' && route !== 'home') { const c = await J("(() => { const e = document.querySelector('#crumbs .is-last'); if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { w: Math.round(b.width), text: e.textContent }; })()"); if (c) ok(c.w >= 90 || c.text.length < 12, route + ' at ' + w + ' x ' + h + ', ' + tag + ': the page\'s name has room in the top bar', c); }
      }
    }
  }
} catch (e) { ok(false, 'the test ran to its end', e && e.stack || e); } finally { await S.close(); }
if (typeof flag('json') === 'string') writeFileSync(resolve(flag('json')), JSON.stringify(all, null, 1));
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
