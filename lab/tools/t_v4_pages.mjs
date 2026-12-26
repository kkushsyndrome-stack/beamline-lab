// A real-browser regression net for the interface redesign: every route, several window sizes, light and dark. It drives headless
// Edge or Chrome through tools/browser.mjs (Node built-ins only) and runs the same in-page checks on every page.
//   node tools/t_v4_pages.mjs [--page <file or URL>] [--all] [--only <regex>] [--sizes 1440x900,375x812] [--themes dark,light]
//                             [--json <file>] [--baseline <file>] [--against <file>] [--spacing wcag]
//   --page      the built page: a file (default ../beamline-lab.html) or a URL such as http://127.0.0.1:8791/preview.html
//   --all       every section (BL.GROUPS, BL.sections(group, true): all pathways), one set-up route per section that has presets,
//               a lesson and a tutorial, All labs (labs), one area of it (labs-beamlab), role, a search with a query, parts of the plan,
//               About and Questions, one benchmark, one assignment, one challenge, and a wrong address (nosuchpage, the lost
//               page); sizes 1440x900 1024x768 768x1024 375x812 320x640 in dark, and 1440x900 and 375x812 in light.
//               Without --all: a quick set of 12 routes (home tank bench machines-room tps mrphys detectors questions
//               module-photonbeams plan about uncert) at 1440x900 and 375x812, dark.
//   --only      a plain route name runs that route alone (labs: only labs, not labs-beamlab); anything else is a regular
//               expression matched anywhere in the route name, as in 3.0.2 (^(small|kv) takes small, small-<set-up>, kv and
//               kv-<set-up>), among all the routes of --all; none matching: the test fails, exit 1. Sizes follow --all as usual
//   --list      print the routes that would run (one "route: <name>" line each) and stop, exit 0 (with --only: what it selects)
//   --sizes WxH,WxH   and   --themes dark,light  replace the sets
//   --spacing wcag   the text spacing of WCAG 1.4.12 is forced on every page (line height 1.5, letter spacing 0.12em, word
//               spacing 0.16em, 2em after a paragraph, all !important) and only text that is cut or text boxes that overlap are
//               reported (checks spacing-clipped, spacing-overlap). A report: it is not held against a baseline and exits 0.
//   --json      write every failure found (not only new ones) to this file
//   --baseline  write the failures of this run to a file (the known state of a page), then exit 0
//   --against   fail only on failures that are not in that file (a new fault); list those that have gone (fixed). The quick run
//               uses tools/v4_pages_baseline.json automatically when it exists (and --all does too, unless --baseline is given).
// Before each route the saved state is cleared, the pathway set to ROMP with "Show all sections" on, the tour marked done and the
// theme set; the route is then loaded fresh and given time to settle. Checks (each failure line: route, size, theme, check, what):
//   console   a console error, an uncaught exception or a BL.loadErrors entry
//   wide      the page is wider than the window (the elements that stick out are named)
//   shape     main#view is empty; not exactly one visible h1; the title does not name the page
//   fold      the h1, or the first picture, control or table of the page, starts below the first view
//   clipped   text cut by overflow hidden/clip or an ellipsis (scroll size over box by more than 1 px), except the ALLOW list below
//   overlap   two interactive elements of the first view overlap by more than 2 px, or one sits outside the window sideways; the
//             part of a box that shows is measured (cut by every ancestor that scrolls or clips, as in the spacing check)
//   target    an interactive element of the first view under 24 x 24 px (links in running text left out); at 375 and 320 wide the
//             top-bar controls, and the drawer's controls once the drawer is opened (route "(drawer)"), need 36 px in one dimension
//   fontsize  visible HTML text under 12 px computed (SVG text and canvases are not seen)
//   capitals  a unit, a quantity or a symbol shown in capitals by the style: µSv would read MSV, k would read K
//   fresh     a fresh load is not at the top of the page (scrollY 0) or the focus is not on the page's h1 (measured before the
//             test scrolls; an id equal to the route makes the browser jump to it). Two pages have a heading of their own for it: the
//             pathway chooser (role: its question, #role-title), the search (its box, #cmdk-input) and an area of All labs (its rack's heading)
//   shell     #side or #top-menu missing, #crumbs empty, no #skip-link, no main landmark, or not exactly one aria-current="page" in #nav
//   covered   Tab from the h1 through the page (real key presses, at most 160 stops, until the focus reaches the bottom bar or
//             leaves the page): a focused element that lies, wholly or in part, under the bottom bar (nav#tabbar), the top bar or
//             an open sheet (points of its visible part tested with elementFromPoint; a bar that holds the element does not count;
//             an element taller than the room between the bars counts only when wholly covered). Every route, every size
//   The drawer's targets (route "(drawer)") are measured after opening it as a person would: #tab-menu while the bottom bar
//   shows, else #top-menu.
// Output: one line per failure, then "ok: N checks on R routes" or "FAILED: k new failures"; exit code 1 on a new failure. With
// no Edge or Chrome (or no page) it prints a note and exits 0. Time: about 3 s a route and size; the quick set about a minute,
// --all (81 routes, 7 sizes and themes) about 11 minutes. Next: fix the pages named, or after a deliberate change write a
// new baseline with  --all --baseline tools/v4_pages_baseline.json  (the page it is written against is named inside the file).
import { launch, findBrowser } from './browser.mjs';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf('--' + n); return i < 0 ? null : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const ALL = flag('all') === true;
const ONLY_RAW = flag('only');
// a plain route name (letters, digits, hyphens) is that route alone; anything else is a regular expression, unanchored as in 3.0.2
const ONLY = typeof ONLY_RAW === 'string' ? (/^[a-z0-9-]+$/.test(ONLY_RAW) ? { test: r => r === ONLY_RAW } : new RegExp(ONLY_RAW)) : null;
const PAGE = typeof flag('page') === 'string' ? flag('page') : join(HERE, '..', 'beamline-lab.html');
const DEFAULT_BASE = join(HERE, 'v4_pages_baseline.json');
const BASELINE_OUT = typeof flag('baseline') === 'string' ? resolve(flag('baseline')) : null;
const AGAINST = typeof flag('against') === 'string' ? resolve(flag('against')) : (!BASELINE_OUT && flag('spacing') !== 'wcag' && existsSync(DEFAULT_BASE) ? DEFAULT_BASE : null);
const JSON_OUT = typeof flag('json') === 'string' ? resolve(flag('json')) : null;
const QUICK_ROUTES = ['home', 'tank', 'bench', 'machines-room', 'tps', 'mrphys', 'detectors', 'questions', 'module-photonbeams', 'plan', 'about', 'uncert'];
const SPACING = flag('spacing') === 'wcag';
// an overlap of two elements is the same fault whichever comes first in the page: its key names the pair in sorted order
const pairKey = (check, sel) => /overlap$/.test(check) && typeof sel === 'string' && sel.indexOf(' x ') > 0 ? sel.split(' x ').sort().join(' x ') : sel;
const keyOf = k => { const a = String(k).split('|'); if (a.length >= 5) a[4] = pairKey(a[0], a.slice(4).join('|')); return a.slice(0, 5).join('|'); };
// WCAG 1.4.12 Text Spacing, forced over the page's own rules
const SPACING_CSS = '*, *::before, *::after { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
const parseSizes = s => s.split(',').map(x => { const [w, h] = x.split('x').map(Number); return { w, h }; });
const SIZES_ALL = parseSizes('1440x900,1024x768,768x1024,375x812,320x640');
let combos;                                         // [{ w, h, theme }]
{
  const th = typeof flag('themes') === 'string' ? flag('themes').split(',') : null;
  if (typeof flag('sizes') === 'string') combos = parseSizes(flag('sizes')).flatMap(s => (th || ['dark']).map(t => ({ ...s, theme: t })));
  else if (ALL) combos = th ? SIZES_ALL.flatMap(s => th.map(t => ({ ...s, theme: t })))
    : [...SIZES_ALL.map(s => ({ ...s, theme: 'dark' })), { w: 1440, h: 900, theme: 'light' }, { w: 375, h: 812, theme: 'light' }];
  else combos = parseSizes('1440x900,375x812').flatMap(s => (th || ['dark']).map(t => ({ ...s, theme: t })));
}

// ---------------------------------------------------------------- the allow-list for check "clipped": [selector test, reason]
// Each entry is a CSS selector the in-page check passes to element.matches; an element that matches is not reported.
const ALLOW_CLIPPED = [
  ['.sr, .sr *', 'the visually hidden class: clipped to 1 px on purpose, read only by screen readers'],
  ['.wb-purpose.is-clamped', 'the purpose line is clamped to one line on purpose; a "Show more" control reveals the rest (also checked in the page)'],
  ['.skip-link', 'the skip link is moved out of the window until it takes focus'],
  ['canvas, svg, img, video', 'a picture crops its own contents; it holds no HTML text'],
  ['[data-v4-allow-clip]', 'a marker a page may carry for a deliberate clip, with the reason in its source'],
  ['html[data-tabbar="on"] body:not([data-norun]) .wb-toolbar > .btn.primary > .btn-label', 'while the bottom bar shows its Run, the toolbar\'s primary shows only its icon; its words stay as its own text, visually hidden like .sr'],
  ['html:is([data-text="125"], [data-text="150"]) #view[data-tier="compact"] .home-search > .btn > .btn-label', 'with larger text the search button of a phone\'s Home shows only its icon; its word stays as its name, visually hidden like .sr'],
  // only below 360 px of window width (see allowNow): at 375 px the word has room and must show in full
  ['#view[data-tier="compact"] .home-search > .btn > .btn-label', 'on the narrowest phones and with larger text the search button of Home shows only its icon; its word stays as its name, visually hidden like .sr'],
  ['#view[data-tier="compact"] .wb-pane.img:not(.show-name) .wb-pane-name', 'on a phone the pane switch names the picture, so the name in the pane itself is visually hidden like .sr (62-kit2.css)'],
];

// ---------------------------------------------------------------- the in-page half (serialised and run in the page)
function inPage(opt) {
  const W = document.documentElement.clientWidth, H = innerHeight, out = [], R = opt.route;
  const add = (check, sel, what) => out.push({ check, sel, what });
  const vis = el => { try { if (!el.checkVisibility({ checkVisibilityCSS: true })) return false; } catch (e) { if (!el.getClientRects().length) return false; }
    const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
  const side = document.getElementById('side');
  const sideOff = (() => { if (!side) return false; const b = side.getBoundingClientRect(); return b.right <= 1 || b.left >= W - 1 || !vis(side); })();
  const inClosedDrawer = el => sideOff && !!side && side.contains(el);
  const sel = el => { if (!el || !el.tagName) return '?'; const t = el.tagName.toLowerCase(); if (el.id) return t + '#' + el.id.replace(/-\d+$/, '-N');   // a counter in an id changes with the order of building
    const c = [...el.classList].filter(x => !/^(is-|on$|open$)/.test(x)).slice(0, 2); let s = t + (c.length ? '.' + c.join('.') : '');
    const p = el.parentElement; if (p && p.id) s = '#' + p.id.replace(/-\d+$/, '-N') + ' > ' + s; else if (p && p.classList.length) s = p.tagName.toLowerCase() + '.' + p.classList[0] + ' > ' + s; return s; };
  const txt = el => (el.innerText || el.textContent || el.getAttribute('aria-label') || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const inScroller = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p);
    if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  const view = document.getElementById('view');

  // a. console errors are added by the caller. b. width
  const docW = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0);
  if (docW > W + 1) {
    const bad = [...document.querySelectorAll('body *')].filter(e => { const b = e.getBoundingClientRect(); return b.right > W + 1 && b.width > 0 && vis(e) && !inClosedDrawer(e) && !inScroller(e) && !e.closest('.sr') && getComputedStyle(e).position !== 'fixed'; });
    const tops = bad.filter(e => !bad.some(o => o !== e && o.contains(e))).slice(0, 4);
    add('wide', '', 'page is ' + docW + ' px wide in a ' + W + ' px window (+' + (docW - W) + '); sticks out: ' + (tops.map(e => sel(e) + ' to ' + Math.round(e.getBoundingClientRect().right)).join('; ') || 'no element found'));
  }
  // c. shape
  if (!view || !view.children.length || !(view.innerText || '').trim()) add('shape', 'main#view', 'main#view is empty');
  const h1s = [...document.querySelectorAll('h1')].filter(vis);
  if (h1s.length !== 1) add('shape', 'h1', h1s.length + ' visible h1 elements (want 1)' + (h1s.length ? ': ' + h1s.map(txt).join(' / ') : ''));
  if (!/\S.*(\||·) Beamline Lab$/.test(document.title)) add('shape', 'title', 'the title does not name the page: "' + document.title + '"');
  // d. fold
  const h1 = h1s[0];
  if (h1) { const b = h1.getBoundingClientRect(); if (b.top > H - 40) add('fold', sel(h1), 'the h1 starts at ' + Math.round(b.top) + ' px, below the first view (' + H + ' px)'); }
  if (view) {
    const task = [...view.querySelectorAll('canvas, .wb-stage, input:not([type=hidden]), select, textarea, table, [role=tablist], [role=radiogroup], [role=radio], [role=slider], [role=switch], [role=checkbox], .ui-tabs, .ui-stage')].find(e => vis(e) && !e.closest('.sr'));
    if (task) { const b = task.getBoundingClientRect(); if (b.top + scrollY > H - 40) add('fold', sel(task), 'the first picture or control starts at ' + Math.round(b.top + scrollY) + ' px, below the first view (' + H + ' px)'); }
  }
  // e. clipped text
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('script,style,svg,canvas')) continue;
    const s = getComputedStyle(el), clips = /(hidden|clip)/.test(s.overflowX + ' ' + s.overflowY), ell = s.textOverflow === 'ellipsis';
    if (!clips && !ell) continue;
    if (el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1) continue;
    if (!vis(el) || inClosedDrawer(el) || !(el.innerText || '').trim()) continue;
    if (opt.allow.some(a => { try { return el.matches(a); } catch (e) { return false; } })) continue;
    const dx = el.scrollWidth - el.clientWidth, dy = el.scrollHeight - el.clientHeight;
    add('clipped', sel(el), 'text is cut: ' + (dx > 1 ? 'by ' + dx + ' px sideways ' : '') + (dy > 1 ? 'by ' + dy + ' px downwards ' : '') + '("' + txt(el) + '")');
  }
  // f, g. interactive elements of the first view
  const isel = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=link], [role=menuitem], [role=switch], [role=checkbox], [role=radio], [role=slider], [role=option]';
  const inFirst = el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < H; };
  const ints = [...document.querySelectorAll(isel)].filter(el => {
    if (!vis(el) || !inFirst(el) || el.closest('.sr') || el.classList.contains('skip-link') || inClosedDrawer(el)) return false;
    if (getComputedStyle(el).opacity === '0' || el.disabled && el.type === 'hidden') return false;
    const b = el.getBoundingClientRect(); if (b.width <= 1 || b.height <= 1) return false;
    return true; });
  const inText = el => { if (el.tagName !== 'A') return false; const p = el.closest('p, li, dd, td, .prose, .callout, .wb-purpose, blockquote'); if (!p) return false;
    const rest = (p.innerText || '').replace(el.innerText || '', '').replace(/\s+/g, ' ').trim(); return rest.length > 12; };
  // a part of a drawing that is a button takes a press on its .zone: its name may reach over a neighbour without taking a press there
  const own = el => (el instanceof SVGElement && el.querySelector(':scope > .zone')) || el;
  const rects = ints.map(el => ({ el, b: own(el).getBoundingClientRect() }));
  // the part of a box that shows: cut by every ancestor that scrolls or clips (a control rail scrolled by its page, a tab strip)
  // A pair made of one key of the bottom bar (nav#tabbar, fixed along the foot of the window) and one page element is not an
  // overlap: the page scrolls under the bar by design, and whether the focus can land under it is the check "covered". Two page
  // elements, or two keys of the bar, that overlap each other are still reported, wherever they are.
  const tbar = document.getElementById('tabbar'), inBar = e => !!(tbar && tbar.contains(e));
  // an open modal window (the search, at its address) lies over a page nobody can reach: its controls are held against each other
  const inTop = e => !!e.closest('dialog:modal');
  const shown = el => { const r = el.getBoundingClientRect(); let L = r.left, T = r.top, R = r.right, B = r.bottom;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue; const q = p.getBoundingClientRect(); L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom); }
    return { left: L, top: T, right: R, bottom: B }; };
  for (const r of rects) r.s = shown(own(r.el));
  const stickyIn = el => { for (let p = el; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.position === 'sticky') return p; if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') return null; } return null; };
  const underSticky = (top, low) => { const st = stickyIn(top); if (!st || st.contains(low)) return false; const sc = st.parentElement; if (!sc || !sc.contains(low)) return false; const cs = getComputedStyle(sc); return (cs.overflowX === 'auto' || cs.overflowX === 'scroll') && sc.scrollWidth > sc.clientWidth + 1; };
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], c = rects[j]; if (a.el.contains(c.el) || c.el.contains(a.el)) continue;
    if (inBar(a.el) !== inBar(c.el) || inTop(a.el) !== inTop(c.el)) continue;
    if ((a.el.tagName === 'INPUT' && c.el.tagName === 'LABEL') || (c.el.tagName === 'INPUT' && a.el.tagName === 'LABEL')) continue;
    // a tool scrolled under the held (position: sticky) part of the row that scrolls it lies beneath that part, not beside it: the
    // workbench toolbar holds its primary and its end group in sight while the rest scrolls
    if (underSticky(a.el, c.el) || underSticky(c.el, a.el)) continue;
    const ox = Math.min(a.s.right, c.s.right) - Math.max(a.s.left, c.s.left), oy = Math.min(a.s.bottom, c.s.bottom) - Math.max(a.s.top, c.s.top);
    if (ox > 2 && oy > 2) add('overlap', sel(a.el) + ' x ' + sel(c.el), '"' + txt(a.el) + '" and "' + txt(c.el) + '" overlap by ' + Math.round(ox) + ' x ' + Math.round(oy) + ' px');
  }
  // a check box or a radio button is pressed through the label beside it as well: the two together are the target
  const hitOf = r => { const el = r.el; if (el.tagName !== 'INPUT' || !/^(checkbox|radio)$/.test(el.type) || !el.labels) return r.b; let L = r.b.left, T = r.b.top, R = r.b.right, B = r.b.bottom;
    for (const l of el.labels) { const q = l.getBoundingClientRect(); if (!q.width || !q.height || !vis(l) || q.left > R + 12 || q.right < L - 12 || q.top > B + 4 || q.bottom < T - 4) continue; L = Math.min(L, q.left); T = Math.min(T, q.top); R = Math.max(R, q.right); B = Math.max(B, q.bottom); }
    return { width: R - L, height: B - T }; };
  for (const r of rects) {
    if ((r.b.right > W + 1 || r.b.left < -1) && !inScroller(r.el)) add('overlap', sel(r.el), '"' + txt(r.el) + '" sits outside the window sideways (' + Math.round(r.b.left) + ' to ' + Math.round(r.b.right) + ' of ' + W + ')');
    const t = hitOf(r); if (t.width < 23.9 || t.height < 23.9) {      // (a part of a drawing is scaled: 23.97 px is 24)
      if (inText(r.el)) continue; add('target', sel(r.el), '"' + txt(r.el) + '" is ' + Math.round(t.width) + ' x ' + Math.round(t.height) + ' px (want 24 x 24)'); }
  }
  if (W <= 420) for (const el of document.querySelectorAll('header.top button, header.top a[href], header.top [role=button]')) {
    if (!vis(el) || el.closest('.sr')) continue; const b = el.getBoundingClientRect();
    if (Math.max(b.width, b.height) < 36) add('target', sel(el), 'top-bar control "' + txt(el) + '" is ' + Math.round(b.width) + ' x ' + Math.round(b.height) + ' px (want 36 in one dimension on a phone)');
  }
  // h. font size
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue; const p = n.parentElement; if (!p || seen.has(p)) continue;
    if (p.closest('script,style,svg,canvas,noscript,.sr,[hidden]') || !vis(p) || inClosedDrawer(p)) continue;
    const fs = parseFloat(getComputedStyle(p).fontSize); if (fs >= 12) continue;
    seen.add(p); add('fontsize', sel(p), 'text is ' + fs + ' px ("' + n.textContent.trim().slice(0, 30) + '")');
  }
  // i. capitals: a unit, a quantity or a symbol set in capitals says something else (µSv becomes MSV, 1000 times as much)
  const UNIT = /[\u00b5\u03b1-\u03c9]|(^|[\s(\d\/\u00b7\u00d7,;])(mSv|mGy|cGy|dGy|nGy|pGy|Gy|Sv|keV|MeV|eV|kVp?|mAs?|mm|cm|dm|nm|km|ms|ns|min|kg|mg|kBq|MBq|GBq|TBq|Bq|kHz|MHz|Hz|mT|dB|pC|nC|ml|mL|kPa|hPa|Pa|mol|mrad)(?=$|[\s),;:.\/\u00b7\u00d7\u00b2\u00b3\u207b\u00b9\d^])|\([smhdgu]\)/;
  const caps = new Set(), tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const p = n.parentElement, t = n.textContent.trim(); if (!t || !p || caps.has(p)) continue;
    const small = p.matches('sub, sup, .sym') ? /[a-z]/.test(t) : UNIT.test(t); if (!small || p.closest('script,style,svg,canvas,noscript,.sr,[hidden]')) continue;
    if (getComputedStyle(p).textTransform !== 'uppercase' || !vis(p) || inClosedDrawer(p)) continue;
    caps.add(p); add('capitals', sel(p), 'a unit or a symbol is set in capitals: "' + t.slice(0, 40) + '"');
  }
  // j. shell
  if (!side && !document.getElementById('top-menu')) add('shell', '#side', '#side and #top-menu are both missing');
  else if (W < 1024 && !document.getElementById('top-menu')) add('shell', '#top-menu', 'no drawer button on a narrow window');
  const cr = document.getElementById('crumbs'); if (!cr || !(cr.textContent || '').trim()) add('shell', '#crumbs', '#crumbs is missing or has no text');
  if (!document.getElementById('skip-link')) add('shell', '#skip-link', 'no #skip-link');
  if (!document.querySelector('main, [role=main]')) add('shell', 'main', 'no main landmark');
  if (opt.inSection) { const n = document.querySelectorAll('#nav [aria-current="page"]').length; if (n !== 1) add('shell', '#nav', n + ' elements in #nav have aria-current="page" (want 1)'); }
  return out;
}

// text boxes of the first view that overlap (for --spacing wcag): the shown part of the boxes of elements that hold text of
// their own, not nested in one another, overlapping by more than 2 px both ways
function textOverlap() {
  const out = [], H = innerHeight, W = document.documentElement.clientWidth;
  const own = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  const vis = el => { try { if (!el.checkVisibility({ checkVisibilityCSS: true })) return false; } catch (e) { if (!el.getClientRects().length) return false; } const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
  const sel = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id.replace(/-\d+$/, '-N') : el.classList.length ? '.' + [...el.classList].filter(x => !/^is-/.test(x)).slice(0, 2).join('.') : '');
  // the part of a box that shows: cut by every ancestor that clips (a scrolling sidebar, a tab strip)
  const shown = el => { const r = el.getBoundingClientRect(); let L = r.left, T = r.top, R = r.right, B = r.bottom;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue; const q = p.getBoundingClientRect(); L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom); }
    return { left: L, top: T, right: R, bottom: B, width: R - L, height: B - T }; };
  // a pair made of one word of the bottom bar and one page text is not an overlap (the page scrolls under the bar by design)
  const tbar = document.getElementById('tabbar'), inBar = e => !!(tbar && tbar.contains(e)), inTop = e => !!e.closest('dialog:modal');
  const els = [...document.querySelectorAll('body *')].filter(el => !el.closest('script,style,svg,canvas,.sr,[hidden],.skip-link') && own(el) && vis(el)).map(el => ({ el, b: shown(el) })).filter(o => o.b.width > 0 && o.b.height > 0)
    .filter(o => o.b.bottom > 0 && o.b.top < H && o.b.left < W && o.b.right > 0 && getComputedStyle(o.el).position !== 'fixed').slice(0, 600);
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i], c = els[j]; if (a.el.contains(c.el) || c.el.contains(a.el)) continue;
    if (inBar(a.el) !== inBar(c.el) || inTop(a.el) !== inTop(c.el)) continue;
    const ox = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left), oy = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top);
    if (ox > 2 && oy > 2) out.push({ sel: sel(a.el) + ' x ' + sel(c.el), what: '"' + (a.el.textContent || '').trim().slice(0, 24) + '" and "' + (c.el.textContent || '').trim().slice(0, 24) + '" overlap by ' + Math.round(ox) + ' x ' + Math.round(oy) + ' px' });
  }
  return out.slice(0, 30);
}

// the drawer's controls on a phone: open it, measure the links and buttons, close it
function drawerCheck() {
  // the drawer's opener: the bottom bar's Menu while the bar shows (#top-menu is not displayed then), else the top bar's menu button
  const out = [], tb = document.getElementById('tab-menu'), b0 = tb && tb.offsetParent ? tb : document.getElementById('top-menu');
  if (!b0 || !b0.offsetParent) { out.push({ check: 'shell', sel: '#tab-menu', what: 'nothing opens the drawer at this width (#tab-menu and #top-menu are both hidden)' }); return out; }
  b0.click();
  const side = document.getElementById('side'); if (!side) return out;
  for (const el of side.querySelectorAll('a[href], button')) {
    const b = el.getBoundingClientRect(); if (b.width <= 0 || b.height <= 0 || b.bottom < 0 || b.top > innerHeight) continue;
    if (Math.max(b.width, b.height) < 36) out.push({ check: 'target', sel: el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.classList[0] ? '.' + el.classList[0] : '') + '[' + (el.getAttribute('data-s') || (el.textContent || '').trim().slice(0, 20)) + ']', what: 'drawer control is ' + Math.round(b.width) + ' x ' + Math.round(b.height) + ' px (want 36 in one dimension)' });
  }
  const c = document.getElementById('side-close'); if (c) c.click();
  return out;
}

// the element that has the focus: is it under the bottom bar, the top bar or an open sheet? (null: the focus is on no element)
function coveredNow() {
  const a = document.activeElement; if (!a || a === document.body || a === document.documentElement) return null;
  const sel = a.tagName.toLowerCase() + (a.id ? '#' + a.id.replace(/-\d+$/, '-N') : a.classList.length ? '.' + [...a.classList].filter(x => !/^is-/.test(x)).slice(0, 2).join('.') : '');
  const top = document.querySelector('header.top'), bar = document.getElementById('tabbar');
  const bars = [bar, top].concat([...document.querySelectorAll('.ui-sheet:not([hidden])')]).filter(b => b && b.getClientRects().length && !b.contains(a));
  const r = a.getBoundingClientRect(), L = Math.max(0, r.left), R = Math.min(innerWidth, r.right), T = Math.max(0, r.top), B = Math.min(innerHeight, r.bottom);
  if (R - L < 1 || B - T < 1) return { sel, hit: 0, inBar: !!(bar && bar.contains(a)) };
  let hit = 0, tot = 0;
  for (let i = 1; i <= 3; i++) for (let j = 1; j <= 3; j++) { const e = document.elementFromPoint(L + (R - L) * i / 4, T + (B - T) * j / 4); tot++; if (e && bars.some(b => b.contains(e))) hit++; }
  // the room between the bars: an element taller than it cannot be shown whole, so it counts only when wholly covered
  const tb = top && getComputedStyle(top).position !== 'static' && top.getBoundingClientRect().bottom > 0 ? top.getBoundingClientRect().bottom : 0;
  const bb = bar && bar.getClientRects().length && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : innerHeight;
  const fits = r.height <= bb - tb;
  return { sel, hit: fits ? hit : (hit === tot ? hit : 0), tot, inBar: !!(bar && bar.contains(a)), top: Math.round(r.top), bottom: Math.round(r.bottom) };
}
const MAX_TAB = 160;

// ---------------------------------------------------------------- main
const t0 = Date.now();
const isUrl = /^https?:/i.test(PAGE);
if (!findBrowser()) { console.log('skip  v4 page checks: no Edge or Chrome found'); process.exit(0); }
if (!isUrl && !existsSync(resolve(PAGE))) { console.log('skip  v4 page checks: no built page at ' + PAGE); process.exit(0); }
const SETUP = t => "(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true); BL.store.set('theme', '" + t + "'); BL.store.flush(); return true; })()";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const failures = [], seenKeys = new Set(); let checks = 0; const ranCells = new Set(), routesRun = new Set();
let S = null;
try {
  S = await launch({ width: combos[0].w, height: combos[0].h });
  await S.open(PAGE, 'home'); await sleep(500);
  // discovery
  let routes;
  if (ALL || ONLY) {
    routes = JSON.parse(await S.eval(`JSON.stringify((() => {
      const out = [], seen = new Set(), add = r => { if (!seen.has(r)) { seen.add(r); out.push(r); } };
      for (const g of BL.GROUPS) for (const s of BL.sections(g[0], true)) { if (!BL.views[s.id]) continue; add(s.id);
        const p = (BL.PRESETS[s.id] || [])[0]; if (p && /^[a-z]+-[a-z0-9-]+$/.test(s.id + '-' + p.id)) add(s.id + '-' + p.id); }
      if (BL.MODULES.length) add('module-' + (BL.MODULES.find(m => m.id === 'photonbeams') || BL.MODULES[0]).id);
      if (BL.TUTORIALS.length) add('tutorial-' + BL.TUTORIALS[0].id);
      if (BL.views.labs) { add('labs'); add('labs-beamlab'); }
      // the views no section owns (the pathway chooser, the search page with a query) and the parts of the pages that have parts
      for (const r of ['role', 'search-gamma-index', 'plan-month', 'about-limits', 'about-access', 'questions-ten', 'questions-dash']) if (BL.views[r.split('-')[0]]) add(r);
      const bm = ((BL.BENCHMARKS || {}).benchmarks || [])[1]; if (bm && BL.views.validation) add('validation-' + String(bm.id).toLowerCase());
      if (BL.views.assignment && (BL.ASSIGNMENTS || []).length) add('assignment-' + BL.ASSIGNMENTS[0].id);
      if (BL.views.challenge && BL.G && (BL.G.LEVELS || []).length) add('challenge-' + BL.G.LEVELS[0].id);
      add('nosuchpage');
      return out; })())`));
    for (const q of QUICK_ROUTES) if (!routes.includes(q)) routes.push(q);
  } else routes = QUICK_ROUTES.slice();
  if (ONLY) routes = routes.filter(r => ONLY.test(r));
  if (!routes.length) { console.log('FAILED: --only ' + flag('only') + ' matches no route'); try { await S.close(); } catch (e) { /* gone */ } process.exit(1); }
  if (flag('list') === true) { for (const r of routes) console.log('route: ' + r); console.log('list: ' + routes.length + ' routes'); try { await S.close(); } catch (e) { /* gone */ } process.exit(0); }
  const sections = new Set(await S.eval('BL.sections(null, true).map(s => s.id)'));
  console.log('v4 pages: ' + routes.length + ' routes, ' + combos.length + ' size and theme sets, page ' + (isUrl ? PAGE : resolve(PAGE)));
  const allowNow = w => ALLOW_CLIPPED.filter(a => w < 360 || a[0].indexOf('#view[data-tier="compact"] .home-search') !== 0).map(a => a[0]);
  let drawerDone = new Set();
  for (const c of combos) {
    await S.send('Emulation.setDeviceMetricsOverride', { width: c.w, height: c.h, deviceScaleFactor: 1, mobile: c.w < 768 });
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: c.theme }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    const size = c.w + 'x' + c.h, allow = allowNow(c.w);
    for (const route of routes) {
      const rec = (check, selr, what) => { selr = pairKey(check, selr); const key = [check, route, size, c.theme, check === 'wide' || check === 'console' || check === 'shape' && selr === 'h1' ? '' : selr].join('|');
        if (seenKeys.has(key)) return; seenKeys.add(key); failures.push({ key, check, route, size, theme: c.theme, sel: selr, what }); };
      ranCells.add(route + '|' + size + '|' + c.theme); routesRun.add(route);
      try {
        await S.eval(SETUP(c.theme));
        await S.open(PAGE, route);
        await S.eval('document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true');
        await S.waitFor("document.getElementById('view') && document.getElementById('view').children.length > 0", 8000).catch(() => { });
        await sleep(450);
        // fresh load: at the top, the focus on the h1 (before anything here scrolls or presses). One area of All labs (labs-<area>,
        // an area's page) is an exception: its rack's heading (#labs-h-<area>) takes the focus, in view under the top bar.
        // The pathway chooser (role) is another: its question, "Choose your pathway" (#role-title), is the page's heading to a reader. The
        // address of the search opens its window with the focus in the box.
        if (!SPACING) {
          const area = /^labs-([a-z]+)$/.exec(route);
          if (area) await sleep(900);
          const fr = JSON.parse(await S.eval("JSON.stringify((() => { const a = document.activeElement, h = [...document.querySelectorAll('h1')].find(e => e.getClientRects().length); return { y: Math.round(scrollY), h1: !!h && a === h, at: a ? a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') : 'none' }; })())"));
          checks++;
          if (area) {
            const ar = JSON.parse(await S.eval("JSON.stringify((() => { const hd = document.getElementById('labs-h-" + area[1] + "'), bar = document.querySelector('header.top'); if (!hd) return { f: false, inView: false }; const b = hd.getBoundingClientRect(), top = bar ? bar.getBoundingClientRect().bottom : 0; return { f: document.activeElement === hd, inView: b.top >= top - 1 && b.bottom <= innerHeight }; })())"));
            if (!ar.f) rec('fresh', 'focus', 'a fresh load of an area leaves the focus on ' + fr.at + ' (want #labs-h-' + area[1] + ')');
            if (!ar.inView) rec('fresh', 'scroll', 'a fresh load of an area leaves its heading out of view (scrollY ' + fr.y + ')');
          } else {
            if (fr.y !== 0) rec('fresh', 'scroll', 'a fresh load is scrolled to ' + fr.y + ' px (want 0)');
            const want = { role: 'h2#role-title', search: 'input#cmdk-input' }[route];
            if (want ? fr.at !== want : !fr.h1) rec('fresh', 'focus', 'a fresh load leaves the focus on ' + fr.at + ' (want ' + (want || 'the h1') + ')');
          }
        }
        if (await S.eval("document.documentElement.getAttribute('data-theme')") !== c.theme) { try { await S.setTheme(c.theme); await sleep(150); } catch (e) { /* reported by the colour checks */ } }
        if (SPACING) { await S.eval('(() => { const s = document.createElement("style"); s.id = "t-spacing-wcag"; s.textContent = ' + JSON.stringify(SPACING_CSS) + '; document.head.appendChild(s); return true; })()'); await sleep(350); }
        await S.eval('scrollTo(0, 0)');
        // a. console
        const errs = S.errors(), le = await S.eval('(window.BL && BL.loadErrors || []).map(String)');
        checks++; for (const e of errs.concat(le.map(x => 'BL.loadErrors: ' + x))) rec('console', '', e.slice(0, 200));
        const rt = await S.eval('BL.route().name');
        const found = JSON.parse(await S.eval('JSON.stringify((' + inPage.toString() + ')(' + JSON.stringify({ route, allow, inSection: sections.has(rt) }) + '))'));
        checks += 8;
        if (SPACING) {
          for (const f of found) if (f.check === 'clipped') rec('spacing-clipped', f.sel, f.what);
          for (const f of JSON.parse(await S.eval('JSON.stringify((' + textOverlap.toString() + ')())'))) rec('spacing-overlap', f.sel, f.what);
          checks++;
          continue;
        }
        for (const f of found) rec(f.check, f.sel, f.what);
        // covered: Tab from the h1 (where a fresh load puts the focus) through the page
        {
          checks++;
          await S.eval("(() => { const h = [...document.querySelectorAll('h1')].find(e => e.getClientRects().length); if (h && document.activeElement !== h) { if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } scrollTo(0, 0); return true; })()");
          let seen = 0;
          for (let i = 0; i < MAX_TAB; i++) {
            await S.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
            await S.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
            const f = JSON.parse(await S.eval('JSON.stringify((' + coveredNow.toString() + ')())'));
            if (!f) { if (seen) break; continue; }
            seen++;
            if (f.inBar) break;
            if (f.hit) rec('covered', f.sel, 'the focused element lies under a bar (' + f.hit + ' of ' + f.tot + ' points; ' + f.top + ' to ' + f.bottom + ' px in a ' + c.h + ' px window)');
          }
          await S.eval('scrollTo(0, 0)');
        }
        if (c.w <= 420 && !drawerDone.has(size + c.theme)) {
          drawerDone.add(size + c.theme); checks++;
          const d = JSON.parse(await S.eval('JSON.stringify((' + drawerCheck.toString() + ')())'));
          for (const f of d) { const key = [f.check, '(drawer)', size, c.theme, f.sel].join('|'); if (!seenKeys.has(key)) { seenKeys.add(key); failures.push({ key, check: f.check, route: '(drawer)', size, theme: c.theme, sel: f.sel, what: f.what }); } }
          ranCells.add('(drawer)|' + size + '|' + c.theme);
        }
      } catch (e) { rec('console', '', 'the route could not be checked: ' + String(e.message).slice(0, 160)); }
    }
  }
} catch (e) {
  console.log('FAILED: the test could not run: ' + e.message);
  try { if (S) await S.close(); } catch (e2) { /* gone */ }
  process.exit(1);
}
try { await S.close(); } catch (e) { /* gone */ }

// ---------------------------------------------------------------- report
const secs = ((Date.now() - t0) / 1000).toFixed(0) + ' s';
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ page: PAGE, made: new Date().toISOString(), failures }, null, 1));
if (BASELINE_OUT) {
  writeFileSync(BASELINE_OUT, JSON.stringify({ page: PAGE, made: new Date().toISOString(), sets: combos.map(c => c.w + 'x' + c.h + ' ' + c.theme), routes: [...routesRun], failures }, null, 1));
  const by = {}; for (const f of failures) by[f.check] = (by[f.check] || 0) + 1;
  console.log('baseline written: ' + BASELINE_OUT + ' (' + failures.length + ' failures: ' + Object.entries(by).map(([k, v]) => k + ' ' + v).join(', ') + '), ' + checks + ' checks on ' + routesRun.size + ' routes, ' + secs);
  process.exit(0);
}
if (SPACING) {
  for (const f of failures) console.log('REPORT  ' + f.route + '  ' + f.size + '  ' + f.theme + '  ' + f.check + '  ' + f.what + (f.sel ? '  [' + f.sel + ']' : ''));
  console.log('spacing wcag: ' + failures.length + ' text boxes cut or overlapping on ' + routesRun.size + ' routes (a report, not held against a baseline)  (' + secs + ')');
  process.exit(0);
}
let shown = failures, gone = [];
if (AGAINST) {
  const base = JSON.parse(readFileSync(AGAINST, 'utf8')), known = new Set(base.failures.map(f => keyOf(f.key)));
  shown = failures.filter(f => !known.has(f.key));
  gone = base.failures.filter(f => ranCells.has(f.route + '|' + f.size + '|' + f.theme) && !seenKeys.has(keyOf(f.key)));
}
for (const f of shown) console.log('FAIL  ' + f.route + '  ' + f.size + '  ' + f.theme + '  ' + f.check + '  ' + f.what + (f.sel ? '  [' + f.sel + ']' : ''));
for (const f of gone.slice(0, 40)) console.log('fixed ' + f.route + '  ' + f.size + '  ' + f.theme + '  ' + f.check + '  ' + (f.sel || f.what).slice(0, 80));
if (gone.length > 40) console.log('fixed ... and ' + (gone.length - 40) + ' more');
const by = {}; for (const f of failures) by[f.check] = (by[f.check] || 0) + 1;
console.log('known + new failures by check: ' + (Object.entries(by).map(([k, v]) => k + ' ' + v).join(', ') || 'none') + (AGAINST ? '  (baseline ' + AGAINST.split(/[\\/]/).pop() + ', ' + gone.length + ' fixed)' : ''));
console.log((shown.length ? 'FAILED: ' + shown.length + ' new failure' + (shown.length === 1 ? '' : 's') : 'ok: ' + checks + ' checks on ' + routesRun.size + ' routes') + '  (' + secs + ')');
process.exit(shown.length ? 1 : 0);
