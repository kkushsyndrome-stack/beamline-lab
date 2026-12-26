// The bottom bar for phones and tablets, in a real browser:
//   - below 1024 px with a window at least 480 px high the bar shows (html[data-tabbar="on"], --tab-h its height, at least 56 px),
//     five keys of equal width, each at least 64 x 48 px at 320, one word a key, a nav landmark named "Quick actions", the page
//     in view with aria-current; at 150 % text the bar grows and no word is cut;
//   - #top-menu and #top-search are not displayed and not focusable while it shows; the top bar is not cut at 320; help is the
//     first row of the drawer's foot below 640 px;
//   - Tab through home at 375 x 812: no focused element lies under the bar or the top bar (and the walk reaches the bar);
//   - #tab-run on tank, tps and bench: "Run", its name adds the primary's own label, a press runs wb.primary(); the toolbar's
//     primary is quiet, icon-only with its words kept as its own text, and still a direct child of the toolbar;
//   - #tab-run driven by the event bl:workbench alone, with no workbench in the page: Run, Stop while busy, aria-disabled while
//     the primary is, a press presses the primary, no primary means four keys and no Run (body[data-norun]);
//   - #tab-controls opens the controls, #tab-results folds an open sheet and focuses the read-outs in view, #tab-setups opens
//     the switcher, #tab-menu opens the drawer with the focus inside and Escape gives it back; after a tank scan Results
//     focuses the read-outs and carries the place marker (data-here) while they are in view;
//   - under 480 px of height (812 x 375, 320 x 256): no bar, nothing sticky, #top-menu and #top-search back, and at 812 x 375 the
//     tank picture shows at least 200 px;
//   - BL.ui.actionbar(el): the bar hides and --tab-h holds the action bar's height; off() brings the bar back;
//   - forced colours: the Run key and the place marker keep a visible system colour; the focused Run key shows a ring outside its
//     fill in dark, light and forced colours (3 : 1 against the bar);
//   - Set-ups keeps its slot in every lab (Run is the middle key): Escape returns the focus to it with the page unmoved; on the
//     bench it focuses the Experiment select; Run from the foot of the tank brings the stage into view; a right sheet ends at
//     the bar; the filled Run key keeps a key's size on a tablet.
//   node tools/t_v4_phone.mjs [--page <file or URL>]   (about 60 s; skipped with a note when there is no Edge or Chrome or no page)
// Expected output: one line per failed check, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } };
const argv = process.argv.slice(2), pi = argv.indexOf('--page');
const page = pi >= 0 && argv[pi + 1] ? argv[pi + 1] : join(lab, 'beamline-lab.html');
let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
if (!B || (!/^https?:/i.test(page) && !existsSync(page))) { console.log('note: no Edge or Chrome (or no built page), so the bottom bar was not checked'); process.exit(0); }

const s = await B.launch({ width: 375, height: 812, dpr: 1 });
// This part observes a scan in progress. Desktop systems with reduced motion finish it synchronously.
// Set the browser preference explicitly. The reduced-motion case is exercised in t_v4_tank.
await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
const size = async (w, h) => { await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 }); await s.wait(120); };
const J = async expr => JSON.parse(await s.eval('Promise.resolve(' + expr + ').then(v => JSON.stringify(v))'));
const press = async (k, mods = 0) => {
  const named = { Tab: [9, 'Tab'], Enter: [13, 'Enter'], Escape: [27, 'Escape'] }, nm = named[k];
  await s.send('Input.dispatchKeyEvent', { type: k === 'Enter' ? 'keyDown' : 'rawKeyDown', key: k, code: nm[1], windowsVirtualKeyCode: nm[0], nativeVirtualKeyCode: nm[0], modifiers: mods, text: k === 'Enter' ? '\r' : undefined });
  await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: nm[1], windowsVirtualKeyCode: nm[0], nativeVirtualKeyCode: nm[0], modifiers: mods });
};
// a fresh page: the saved state cleared, pathway ROMP with every section, the tour done; text size and theme as asked
const fresh = async (route, o = {}) => {
  await s.open(page, 'home');
  await s.eval("(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.setRole('romp', true); " + (o.text ? "BL.store.set('text', '" + o.text + "'); " : '') + "BL.store.flush(); return true; })()");
  await s.open(page, route);
  await s.waitFor("document.getElementById('view') && document.getElementById('view').children.length > 0", 15000).catch(() => { });
  await s.wait(o.wait || 600);
};
// the bar as it stands: its keys that show, their boxes and words, --tab-h, the landmark
const BAR = `(() => { const nav = document.getElementById('tabbar'), cs = nav ? getComputedStyle(nav) : null, r = nav ? nav.getBoundingClientRect() : null;
  const keys = nav ? [...nav.children].filter(k => k.getClientRects().length).map(k => { const b = k.getBoundingClientRect(), w = k.querySelector('.tab-word');
    return { id: k.id, tag: k.tagName, void: k.hasAttribute('data-void') && getComputedStyle(k).visibility === 'hidden', w: Math.round(b.width * 10) / 10, h: Math.round(b.height), word: w ? w.textContent : '', cut: w ? w.scrollWidth > w.clientWidth + 1 || w.getBoundingClientRect().right > b.right + 0.5 || w.getBoundingClientRect().left < b.left - 0.5 : true,
      cur: k.getAttribute('aria-current'), exp: k.getAttribute('aria-expanded'), dis: k.getAttribute('aria-disabled'), busy: k.getAttribute('aria-busy'), name: (k.textContent || '').replace(/\\s+/g, ' ').trim() }; }) : [];
  return { on: document.documentElement.getAttribute('data-tabbar'), shown: !!(cs && cs.display !== 'none' && r.height > 0), h: r ? Math.round(r.height) : 0, bottom: r ? Math.round(r.bottom) : 0, top: r ? Math.round(r.top) : 0,
    tabH: getComputedStyle(document.documentElement).getPropertyValue('--tab-h').trim(), tag: nav ? nav.tagName : '', label: nav ? nav.getAttribute('aria-label') : '', keys,
    menuShown: (() => { const m = document.getElementById('top-menu'); return !!m && getComputedStyle(m).display !== 'none' && m.getClientRects().length > 0; })(),
    searchShown: (() => { const m = document.getElementById('top-search'); return !!m && getComputedStyle(m).display !== 'none' && m.getClientRects().length > 0; })(),
    norun: document.body.hasAttribute('data-norun'), spb: getComputedStyle(document.documentElement).scrollPaddingBottom }; })()`;
// whether the focused element lies under the bottom bar, the top bar or an open sheet: points of its visible part are tested
// with elementFromPoint; a bar that holds the element itself does not count
const COVERED = `(() => { const a = document.activeElement; if (!a || a === document.body || a === document.documentElement) return null;
  const bars = [document.getElementById('tabbar'), document.querySelector('header.top')].concat([...document.querySelectorAll('.ui-sheet:not([hidden])')]).filter(b => b && b.getClientRects().length && !b.contains(a));
  const r = a.getBoundingClientRect(), L = Math.max(0, r.left), R = Math.min(innerWidth, r.right), T = Math.max(0, r.top), Bm = Math.min(innerHeight, r.bottom);
  const id = a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') + (a.className && typeof a.className === 'string' ? '.' + a.className.trim().split(/\\s+/)[0] : '');
  if (R - L < 1 || Bm - T < 1) return { id, hit: 0, tot: 0, off: true };
  let hit = 0, tot = 0; for (let i = 1; i <= 3; i++) for (let j = 1; j <= 3; j++) { const e = document.elementFromPoint(L + (R - L) * i / 4, T + (Bm - T) * j / 4); tot++; if (e && bars.some(b => b.contains(e))) hit++; }
  return { id, hit, tot, inBar: !!a.closest('#tabbar') }; })()`;

try {
  // ------------------------------------------------------------------ 1. home at 375 x 812: the bar, its keys, the top bar
  await fresh('home');
  const b1 = await J(BAR);
  ok(b1.on === 'on' && b1.shown && b1.bottom === 812, 'at 375 x 812 the bar shows along the foot with html[data-tabbar="on"]', JSON.stringify({ on: b1.on, shown: b1.shown, bottom: b1.bottom }));
  ok(b1.h >= 56 && parseFloat(b1.tabH) === b1.h, 'the bar is at least 56 px and --tab-h is its height', b1.h + ' / ' + b1.tabH);
  ok(b1.tag === 'NAV' && b1.label === 'Quick actions', 'the bar is a nav landmark named "Quick actions"', b1.tag + ' ' + b1.label);
  ok(b1.keys.map(k => k.id).join() === 'tab-home,tab-labs,tab-next,tab-search,tab-menu', 'pages: Home, Labs, Next, Search, Menu in that order', b1.keys.map(k => k.id).join());
  ok(b1.keys.every(k => /^[A-Za-z-]+$/.test(k.word)) && b1.keys.every(k => Math.abs(k.w - b1.keys[0].w) < 1), 'each key is one word, all of equal width', JSON.stringify(b1.keys.map(k => [k.word, k.w])));
  ok(b1.keys.find(k => k.id === 'tab-home').cur === 'page' && b1.keys.filter(k => k.cur).length === 1, 'Home carries aria-current="page" on home, and no other key does', JSON.stringify(b1.keys.map(k => k.cur)));
  ok(!b1.menuShown && !b1.searchShown, '#top-menu and #top-search are not displayed while the bar shows', JSON.stringify({ m: b1.menuShown, s: b1.searchShown }));
  ok(parseFloat(b1.spb) === b1.h + 12, 'scroll-padding-bottom is --tab-h + --sheet-h + 12 px', b1.spb);
  const nx = await J(`(() => { const a = document.getElementById('tab-next'), r = document.getElementById('nav-resume'); return { href: a.getAttribute('href'), name: a.textContent.replace(/\\s+/g, ' ').trim(), want: r ? r.getAttribute('href') : null }; })()`);
  ok(nx.want && nx.href === nx.want && /^Next: \S/.test(nx.name), 'Next leads where Continue does and its name begins with "Next"', JSON.stringify(nx));
  // Tab through home: no focused element under a bar; the top-menu and search are never reached
  let stops = 0, covered = [], reachedBar = false, hiddenHit = false;
  for (; stops < 250; stops++) {
    await press('Tab');
    const f = await J(COVERED);
    if (!f) continue;
    if (/#top-menu|#top-search/.test(f.id)) hiddenHit = true;
    if (f.inBar) { reachedBar = true; break; }
    if (f.hit) covered.push(f.id + ' ' + f.hit + '/' + f.tot);
  }
  ok(reachedBar && stops > 12, 'Tab walks home at 375 x 812 down to the bar (' + stops + ' stops)', stops);
  ok(!covered.length, 'Tab through home at 375 x 812: no focused element is under the bar or the top bar', covered.slice(0, 6).join('; '));
  ok(!hiddenHit, '#top-menu and #top-search are not focusable while the bar shows');
  // and back up with Shift Tab: nothing under the top bar
  let upCovered = [];
  for (let i = 0; i < 40; i++) { await press('Tab', 8); const f = await J(COVERED); if (f && f.hit) upCovered.push(f.id); }
  ok(!upCovered.length, 'Shift Tab back up home: no focused element is under the top bar', upCovered.slice(0, 6).join('; '));

  // Menu: the drawer opens with the focus inside; Escape closes it and the focus is back on Menu
  await fresh('home');
  await s.eval("document.getElementById('tab-menu').focus(), document.getElementById('tab-menu').click()"); await s.wait(350);
  const dm = await J(`({ open: document.getElementById('side').classList.contains('is-open'), inside: document.getElementById('side').contains(document.activeElement), exp: document.getElementById('tab-menu').getAttribute('aria-expanded'), foot: (() => { const f = document.getElementById('side-foot'); const kids = f ? [...f.children].filter(k => k.getClientRects().length) : []; kids.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top); return kids[0] ? kids[0].id || kids[0].className : ''; })() })`);
  ok(dm.open && dm.inside && dm.exp === 'true', '#tab-menu opens the drawer with the focus inside it and aria-expanded true', JSON.stringify(dm));
  ok(dm.foot === 'side-help', 'help is the first row of the drawer foot at 375', dm.foot);
  await press('Escape'); await s.wait(350);
  const dm2 = await J(`({ open: document.getElementById('side').classList.contains('is-open'), at: document.activeElement && document.activeElement.id, exp: document.getElementById('tab-menu').getAttribute('aria-expanded') })`);
  ok(!dm2.open && dm2.at === 'tab-menu' && dm2.exp === 'false', 'Escape closes the drawer and the focus returns to #tab-menu', JSON.stringify(dm2));

  // ------------------------------------------------------------------ 2. 320 x 640: sizes, the top bar
  await size(320, 640); await fresh('tank');
  const b2 = await J(BAR);
  ok(b2.keys.length === 5 && b2.keys.every(k => k.w >= 64 && k.h >= 48), 'at 320 x 640 five keys, each at least 64 x 48 px', JSON.stringify(b2.keys.map(k => [k.id, k.w, k.h])));
  const top320 = await J(`(() => { const t = document.querySelector('header.top'), W = document.documentElement.clientWidth, out = [];
    for (const e of t.querySelectorAll('button, a[href], .crumbs li.is-last > *')) { if (!e.getClientRects().length || getComputedStyle(e).display === 'none' || e.closest('.sr')) continue; const r = e.getBoundingClientRect(); if (r.width < 1) continue;
      if (r.right > W + 0.5 || r.left < -0.5 || e.scrollWidth > e.clientWidth + 1) out.push((e.id || e.className) + ' ' + Math.round(r.left) + '-' + Math.round(r.right) + ' ' + e.scrollWidth + '/' + e.clientWidth); }
    return out; })()`);
  ok(!top320.length, 'at 320 nothing in the top bar on tank is cut or outside the window (the page name included)', top320.join('; '));
  for (const r of ['tank-pdd6', 'module-photonbeams']) {
    await fresh(r);
    const cut = await J(`(() => { const e = document.querySelector('.crumbs li.is-last > *'); return e ? { cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, t: e.textContent.trim(), top: Math.round(document.querySelector('header.top').getBoundingClientRect().height) } : null; })()`);
    ok(cut && !cut.cut && cut.top <= 56, 'at 320 the page name in the top bar is whole on ' + r + ' (two lines at most) and the top bar keeps its height', JSON.stringify(cut));
  }
  // a name too long for two lines ends in an ellipsis, and nothing of its third line shows under them
  await size(375, 812); await fresh('small-own');
  const third = await J(`(() => { const e = document.querySelector('.crumbs li.is-last > *'), g = document.createRange(); g.selectNodeContents(e); const b = e.getBoundingClientRect(), L = [...g.getClientRects()];
    return { lines: L.length, seen: L.filter(r => r.top < b.bottom - 2 && r.bottom > b.bottom + 2).map(r => Math.round(10 * (b.bottom - r.top)) / 10), h: Math.round(b.height) }; })()`);
  ok(third.lines >= 3 && !third.seen.length, 'at 375 a page name of three lines shows two whole lines and no edge of the third', JSON.stringify(third));

  // ------------------------------------------------------------------ 3. labs: Run on tank, tps and bench
  await size(375, 812);
  for (const [route, prim] of [['tank', 'tank-run'], ['tps', 'tps-calc'], ['bench', 'bench-run']]) {
    await fresh(route, { wait: 900 });
    await s.waitFor("!!document.getElementById('tab-run') && !document.getElementById('tab-run').hidden", 8000).catch(() => { });
    const b = await J(BAR);
    const run = b.keys.find(k => k.id === 'tab-run');
    ok(b.keys.map(k => k.id).join() === 'tab-controls,tab-setups,tab-run,tab-results,tab-menu' && b.keys.every(k => !k.void), route + ': the lab keys Controls, Set-ups, Run, Results, Menu, all five live', b.keys.map(k => k.id + (k.void ? '(void)' : '')).join());
    ok(b.keys.length === 5 && b.keys[2].id === 'tab-run' && b.keys.every(k => Math.abs(k.w - b.keys[0].w) < 1), route + ': Run is the middle of five keys of equal width', JSON.stringify(b.keys.map(k => [k.id, k.w])));
    const pr = await J(`(() => { const p = document.getElementById('${prim}'), tb = p && p.closest('.wb-toolbar'), cs = p ? getComputedStyle(p) : null, l = p && p.querySelector('.btn-label'), lr = l ? l.getBoundingClientRect() : null;
      const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), probe = document.createElement('i'); probe.style.color = acc; document.body.appendChild(probe); const accRgb = getComputedStyle(probe).color; probe.remove();
      return { child: !!p && !!tb && p.parentNode === tb, bg: cs && cs.backgroundColor, acc: accRgb, label: l ? l.textContent : null, labelHidden: !!lr && lr.width <= 1 && lr.height <= 1, own: p ? p.textContent.replace(/\\s+/g, ' ').trim() : '' }; })()`);
    ok(run && run.word === 'Run' && pr.own && run.name === (pr.own.toLowerCase() === 'run' ? 'Run' : 'Run: ' + pr.own), route + ': #tab-run reads "Run" and its name adds the primary\'s own label', JSON.stringify({ run: run && run.name, own: pr.own }));
    ok(pr.child, route + ': the primary is still a direct child of the toolbar');
    ok(pr.bg !== pr.acc, route + ': the toolbar primary is quiet while the bar shows (one accent Run a screen)', pr.bg + ' vs accent ' + pr.acc);
    ok(pr.labelHidden && pr.label && pr.label.length > 1, route + ': the toolbar primary shows only its icon and keeps its words as its own text', JSON.stringify(pr));
  }
  // a press of #tab-run runs the tank's scan through its primary
  await fresh('tank', { wait: 900 });
  const runT = await J(`(async () => { const p = document.getElementById('tank-run'); let clicks = 0; p.addEventListener('click', () => clicks++); document.getElementById('tab-run').click(); await new Promise(r => setTimeout(r, 300)); return { clicks, running: !!(BL.tank && BL.tank.state && BL.tank.state.running) }; })()`);
  ok(runT.clicks === 1 && runT.running, 'tank: a press of #tab-run presses the Run button and the scan starts', JSON.stringify(runT));
  const runT2 = await J(`(() => { const r = document.getElementById('tab-run'); return { dis: r.getAttribute('aria-disabled'), name: r.textContent.replace(/\\s+/g, ' ').trim() }; })()`);
  ok(runT2.dis === null && /^Stop/.test(runT2.name), 'tank: while the scan runs the key reads Stop, as the primary does, and is live', JSON.stringify(runT2));
  // after the scan: Results takes the focus to the read-outs, and carries the place marker while they are in view
  await s.waitFor("!BL.tank.state.running && document.getElementById('tank-tiles').children.length > 0", 60000).catch(() => { });
  const rd = await J(`(async () => { scrollTo(0, 0); await new Promise(r => setTimeout(r, 200)); const k = document.getElementById('tab-results'), before = k.hasAttribute('data-here');
    k.click(); await new Promise(r => setTimeout(r, 600)); const a = document.activeElement, r = a.getBoundingClientRect(), bar = document.getElementById('tabbar').getBoundingClientRect().top, top = document.querySelector('header.top').getBoundingClientRect().bottom;
    return { before, here: k.hasAttribute('data-here'), cur: k.getAttribute('aria-current'), at: a.id, inView: r.top >= top - 1 && r.top < bar - 20, mark: getComputedStyle(k, '::before').height, dis: document.getElementById('tab-run').getAttribute('aria-disabled') }; })()`);
  ok(/^tank-tiles(-title)?$/.test(rd.at) && rd.inView, 'tank after a scan: #tab-results focuses the read-outs, in view', JSON.stringify(rd));
  ok(!rd.before && rd.here && rd.cur === null && rd.mark === '3px', 'Results carries the place marker (data-here, not aria-current) while the read-outs are in view', JSON.stringify(rd));
  ok(rd.dis === null, 'tank after the scan: #tab-run is live again', JSON.stringify(rd));

  // bench turns its own Run into Stop (setLabel): the key follows, still live, and a second press stops it
  await fresh('bench', { wait: 900 });
  const bn = await J(`(async () => { const k = () => { const r = document.getElementById('tab-run'); return { word: r.querySelector('.tab-word').textContent, name: r.textContent.replace(/\\s+/g, ' ').trim(), busy: r.getAttribute('aria-busy'), dis: r.getAttribute('aria-disabled') }; };
    const a = k(); document.getElementById('tab-run').click(); await new Promise(r => setTimeout(r, 400)); const b = k(); document.getElementById('tab-run').click(); await new Promise(r => setTimeout(r, 400)); return { a, b, c: k() }; })()`);
  ok(bn.a.word === 'Run' && bn.b.word === 'Stop' && bn.b.name === 'Stop' && bn.b.busy === 'true' && bn.b.dis === null && bn.c.word === 'Run', 'bench: Run, then Stop (live, aria-busy) while it measures, then Run again after a second press', JSON.stringify(bn));
  // Controls, Results, Set-ups on tank
  await fresh('tank', { wait: 900 });
  const ctl = await J(`(async () => { const k = document.getElementById('tab-controls'), t = document.getElementById('tank-rail-toggle'); const before = t.getAttribute('aria-expanded'); k.click(); await new Promise(r => setTimeout(r, 200));
    const top = document.querySelector('header.top').getBoundingClientRect().bottom, bar = document.getElementById('tabbar').getBoundingClientRect().top, r = t.getBoundingClientRect();
    // on a phone the controls open as a bottom sheet (ui.controlsSheet) whose in-page toggle is hidden: the focus goes to
    // the sheet's title, inside the rail, and that is what must be in view between the bars
    const f = document.activeElement, rail = document.getElementById('tank-rail'), inSheet = rail.classList.contains('is-sheet') && rail.contains(f), fr = inSheet ? f.getBoundingClientRect() : r;
    return { before, after: t.getAttribute('aria-expanded'), key: k.getAttribute('aria-expanded'), ctrl: k.getAttribute('aria-controls'), focus: document.activeElement === t || inSheet, inView: fr.top >= top - 1 && fr.bottom <= bar + 1 }; })()`);
  ok(ctl.after === 'true' && ctl.key === 'true' && ctl.focus && ctl.inView && ctl.ctrl === 'tank-rail-body', '#tab-controls opens the controls, focuses them in view and shows aria-expanded', JSON.stringify(ctl));
  const res = await J(`(async () => { const sh = BL.ui.sheet({ id: 't-phone-sheet', title: 'A sheet' }); sh.open(document.getElementById('tank-run')); await new Promise(r => setTimeout(r, 100)); const was = sh.isOpen(), shB = sh.el.getBoundingClientRect().bottom, barT = document.getElementById('tabbar').getBoundingClientRect().top;
    document.getElementById('tab-results').click(); await new Promise(r => setTimeout(r, 250)); const a = document.activeElement, r = a.getBoundingClientRect();
    const top = document.querySelector('header.top').getBoundingClientRect().bottom, bar = document.getElementById('tabbar').getBoundingClientRect().top;
    return { was, onBar: Math.abs(shB - barT) < 1.5, closed: !sh.isOpen(), at: a.id, inView: r.top >= top - 1 && r.top < bar - 20 }; })()`);
  ok(res.was && res.onBar, 'an open sheet stands on the bar, not under it', JSON.stringify(res));
  ok(res.closed && /^tank-(tiles-title|tiles|panels-title|stage)$/.test(res.at) && res.inView, '#tab-results folds the open sheet, then focuses the read-outs (with none yet, the analysis by its heading, or the stage) in view', JSON.stringify(res));
  const su = await J(`(async () => { document.getElementById('tab-setups').click(); await new Promise(r => setTimeout(r, 250)); const b = document.getElementById('tank-presets-open'); const pc = b && b.getAttribute('aria-controls'), m = (pc && document.getElementById(pc)) || document.querySelector('.ui-menu:not([hidden])');
    return { exp: b && b.getAttribute('aria-expanded'), key: document.getElementById('tab-setups').getAttribute('aria-expanded'), inMenu: !!m && m.contains(document.activeElement) }; })()`);
  ok(su.exp === 'true' && su.key === 'true' && su.inMenu, '#tab-setups opens the switcher\'s list with the focus in it', JSON.stringify(su));
  await press('Escape'); await s.wait(150);
  // Set-ups from the keyboard, scrolled down the page: Escape closes the list, the focus comes back to #tab-setups and the page
  // is where it was (at 375 the list is a sheet at the foot; at 768 it drops from the switcher's button, brought into view)
  for (const [w, h] of [[375, 812], [768, 1024]]) {
    await size(w, h); await fresh('tank', { wait: 900 });
    await s.eval('scrollTo(0, 600)'); await s.wait(200);
    await s.eval("document.getElementById('tab-setups').focus()"); await press('Enter'); await s.wait(250);
    const o = await J(`({ exp: document.getElementById('tank-presets-open').getAttribute('aria-expanded'), inMenu: !!document.activeElement.closest('.ui-menu') || (() => { const pc = document.getElementById('tank-presets-open').getAttribute('aria-controls'), m = pc && document.getElementById(pc); return !!m && !m.hidden && m.contains(document.activeElement); })(), pop: document.getElementById('tab-setups').getAttribute('aria-haspopup'), swPop: document.getElementById('tank-presets-open').getAttribute('aria-haspopup') })`);
    await press('Escape'); await s.wait(250);
    const c = await J(`({ at: document.activeElement && document.activeElement.id, sy: Math.round(scrollY), exp: document.getElementById('tab-setups').getAttribute('aria-expanded') })`);
    ok(o.exp === 'true' && o.inMenu && o.pop === o.swPop, 'at ' + w + ': Enter on #tab-setups opens the list with the focus in it; the key\'s aria-haspopup is the switcher\'s own', JSON.stringify(o));
    ok(c.at === 'tab-setups' && Math.abs(c.sy - 600) <= 1 && c.exp === 'false', 'at ' + w + ': Escape closes the list, the focus is back on #tab-setups and the page has not moved', JSON.stringify(c));
  }
  await size(375, 812);
  // the bench has no switcher: Set-ups brings its Experiment select into view with the focus on it
  await fresh('bench', { wait: 900 });
  await s.eval('scrollTo(0, 900)'); await s.wait(200);
  const bs = await J(`(async () => { const k = document.getElementById('tab-setups'); k.click(); await new Promise(r => setTimeout(r, 300)); const a = document.activeElement, r = a.getBoundingClientRect();
    const top = document.querySelector('header.top').getBoundingClientRect().bottom, bar = document.getElementById('tabbar').getBoundingClientRect().top; return { at: a.id, tag: a.tagName, inView: r.top >= top - 1 && r.bottom <= bar + 1, name: k.textContent.replace(/\\s+/g, ' ').trim() }; })()`);
  ok(bs.tag === 'SELECT' && bs.at === 'scene-select' && bs.inView && /^Set-ups: \S/.test(bs.name), 'bench: Set-ups focuses the Experiment select, in view, and names it', JSON.stringify(bs));
  // Run pressed from the foot of the tank brings the stage into view before the scan starts; the focus stays on the key
  await fresh('tank', { wait: 900 });
  await s.eval('scrollTo(0, document.documentElement.scrollHeight)'); await s.wait(250);
  const rf0 = await J(`Math.round(document.getElementById('tank-stage').getBoundingClientRect().bottom)`);
  await s.eval("document.getElementById('tab-run').focus()"); await press('Enter'); await s.wait(400);
  const rf = await J(`(() => { const st = document.getElementById('tank-stage').getBoundingClientRect(), tb = document.querySelector('#tank-stage .wb-toolbar').getBoundingClientRect(), top = document.querySelector('header.top').getBoundingClientRect().bottom, bar = document.getElementById('tabbar').getBoundingClientRect().top;
    return { tb: [Math.round(tb.top), Math.round(tb.bottom)], top: Math.round(top), bar: Math.round(bar), seen: Math.round(Math.min(st.bottom, bar) - Math.max(st.top, top)), at: document.activeElement.id, run: BL.tank.state.running }; })()`);
  ok(rf0 < 0 && rf.tb[0] >= rf.top - 1 && rf.tb[1] <= rf.bar && rf.seen >= 240 && rf.at === 'tab-run' && rf.run, 'tank: Run pressed from the foot shows the toolbar and at least 240 px of the stage, the scan starts and the focus stays on the key', JSON.stringify({ rf0, rf }));
  await s.waitFor("!BL.tank.state.running", 60000).catch(() => { });
  // the focus ring of the filled Run key: outside the fill, a gap in the bar's colour, a ring of 3 : 1 or more against the bar
  const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => { x = +x / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const RING = `(() => { const r = document.getElementById('tab-run'), k = r.querySelector('.tab-key'), cs = getComputedStyle(k); return { fv: r.matches(':focus-visible'), shadow: cs.boxShadow, os: cs.outlineStyle, ow: parseFloat(cs.outlineWidth), oc: cs.outlineColor, off: parseFloat(cs.outlineOffset), keyOutline: getComputedStyle(r).outlineStyle, fill: cs.backgroundColor, bar: getComputedStyle(document.getElementById('tabbar')).backgroundColor }; })()`;
  for (const theme of ['dark', 'light']) {
    await s.open(page, 'home'); await s.eval("(() => { BL.store.set('theme', '" + theme + "'); BL.store.flush(); return true; })()"); await s.open(page, 'tank'); await s.wait(900);
    await s.eval("document.getElementById('tab-setups').focus()"); await press('Tab');
    const g = await J(RING), m = g.shadow.match(/(rgba?\([^)]*\)) 0px 0px 0px (\d+)px, (rgba?\([^)]*\)) 0px 0px 0px (\d+)px/);
    ok(g.fv && m && m[1] === g.bar && +m[2] >= 2 && +m[4] - +m[2] >= 3 && cr(m[3], g.bar) >= 3 && g.keyOutline === 'none', theme + ': the focused Run key has a ring outside its fill, a 2 px gap in the bar\'s colour and a ring of at least 3 px and 3 : 1 against the bar' + (m ? ' (' + cr(m[3], g.bar).toFixed(2) + ' : 1)' : ''), JSON.stringify(g));
  }
  await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
  await s.open(page, 'tank'); await s.wait(900);
  await s.eval("document.getElementById('tab-setups').focus()"); await press('Tab');
  const gf = await J(RING);
  ok(gf.fv && gf.os === 'solid' && gf.ow >= 3 && gf.off >= 2 && cr(gf.oc, gf.bar) >= 3 && gf.oc !== gf.fill, 'forced colours: the focused Run key has a system-colour ring outside its fill, 3 : 1 or more against the bar', JSON.stringify(gf));
  await s.send('Emulation.setEmulatedMedia', { features: [] });
  await s.open(page, 'home'); await s.eval("(() => { BL.store.set('theme', 'dark'); BL.store.flush(); return true; })()");

  // ------------------------------------------------------------------ 4. the event alone, with no workbench in the page
  await fresh('home');
  const ev = await J(`(async () => { const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30))); const p = document.createElement('button'); p.className = 'btn primary'; p.innerHTML = '<span class="btn-label">Measure</span>'; let clicks = 0; p.addEventListener('click', () => clicks++); document.body.appendChild(p);
    const fire = d => document.dispatchEvent(new CustomEvent('bl:workbench', { detail: d })); const k = () => { const r = document.getElementById('tab-run'); return { shown: !r.hidden, word: r.querySelector('.tab-word').textContent, name: r.textContent.replace(/\\s+/g, ' ').trim(), dis: r.getAttribute('aria-disabled'), busy: r.getAttribute('aria-busy'), keys: [...document.getElementById('tabbar').children].filter(x => !x.hidden).map(x => x.id + (x.hasAttribute('data-void') && getComputedStyle(x).visibility === 'hidden' ? '(void)' : '')).join(), norun: document.body.hasAttribute('data-norun') }; };
    const wb = !!(BL.ui.workbenchNow && BL.ui.workbenchNow());
    fire({ id: 'x', wb: 'x', primary: p, busy: false }); await tick(); const a = k(); document.getElementById('tab-run').click(); const c1 = clicks;
    p.setAttribute('aria-disabled', 'true'); fire({ id: 'x', wb: 'x', primary: p, busy: true }); await tick(); const b = k(); document.getElementById('tab-run').click(); const c2 = clicks;
    p.removeAttribute('aria-disabled'); fire({ id: 'x', wb: 'x', primary: p, busy: true }); await tick(); const c = k(); document.getElementById('tab-run').click(); const c3 = clicks;
    fire({ id: 'x', wb: 'x', primary: p, busy: false }); await tick(); const d = k();
    // a primary that runs nothing: its own icon and the short word it carries, never "Run"; with no such word there is no key
    const q = document.createElement('button'); q.className = 'btn primary'; q.innerHTML = '<svg data-icon="layers"></svg><span class="btn-label">Load a file of your own</span>'; q.addEventListener('click', () => clicks++); document.body.appendChild(q);
    fire({ id: 'x', wb: 'x', primary: q, busy: false }); await tick(); const g = k(); q.setAttribute('data-short', 'Load'); await tick(); const g2 = k(); g2.icon = (document.querySelector('#tab-run svg[data-icon]') || { getAttribute() { return ''; } }).getAttribute('data-icon'); document.getElementById('tab-run').click(); const c4 = clicks; q.remove();
    fire({ id: 'y', wb: 'y', primary: null, busy: false }); await tick(); const e = k();
    fire({ id: 'y', wb: 'y', primary: null, busy: false, leaving: true }); await tick(); const f = k(); p.remove();
    return { wb, a, c1, b, c2, c, c3, d, e, f, g, g2, c4 }; })()`);
  ok(!ev.wb, 'the event test runs with no workbench in the page');
  ok(ev.a.shown && ev.a.word === 'Run' && ev.a.name === 'Run: Measure' && ev.a.dis === null && ev.a.keys === 'tab-controls,tab-setups(void),tab-run,tab-results,tab-menu' && ev.c1 === 1, 'the event alone: Run shows in the middle (Set-ups keeps an empty slot: no switcher), its name adds the primary\'s label, a press presses the primary', JSON.stringify(ev.a) + ' clicks ' + ev.c1);
  ok(ev.b.word === 'Stop' && ev.b.busy === 'true' && ev.b.dis === 'true' && ev.c2 === 1, 'busy with the primary aria-disabled: Stop, aria-busy, aria-disabled, and a press does nothing', JSON.stringify(ev.b) + ' clicks ' + ev.c2);
  ok(ev.c.word === 'Stop' && ev.c.dis === null && ev.c3 === 2, 'busy with a live primary (a Run that became Stop): Stop, and a press still presses it', JSON.stringify(ev.c) + ' clicks ' + ev.c3);
  ok(ev.d.word === 'Run' && ev.d.busy === null, 'not busy again: Run', JSON.stringify(ev.d));
  ok(!ev.g.shown && ev.g.norun, 'a primary that is no run and carries no short word: no key, body[data-norun]', JSON.stringify(ev.g));
  ok(ev.g2.shown && !ev.g2.norun && ev.g2.word === 'Load' && ev.g2.name === 'Load: Load a file of your own' && ev.g2.icon === 'layers' && ev.c4 === 3, 'with data-short it lends the key its word and its icon, and a press presses it', JSON.stringify(ev.g2) + ' clicks ' + ev.c4);
  ok(!ev.e.shown && ev.e.norun && ev.e.keys === 'tab-controls,tab-setups(void),tab-results,tab-menu', 'a lab with no primary: four slots and no Run, body[data-norun], the other keys keep their order', JSON.stringify(ev.e));
  ok(ev.f.keys === 'tab-home,tab-labs,tab-next,tab-search,tab-menu' && !ev.f.norun, 'leaving: the page keys come back', JSON.stringify(ev.f));

  // ------------------------------------------------------------------ 5. 150 % text: the bar grows and no word is cut
  for (const [w, h] of [[375, 812], [320, 640]]) {
    await size(w, h);
    await fresh('tank', { wait: 900 });
    const a = await J(BAR);
    await fresh('tank', { text: '150', wait: 900 });
    const b = await J(BAR);
    ok(b.h > a.h && parseFloat(b.tabH) === b.h, 'at ' + w + ' x ' + h + ' and 150 % text the bar grows (' + a.h + ' to ' + b.h + ' px)', JSON.stringify({ a: a.h, b: b.h, t: b.tabH }));
    ok(b.keys.length >= 4 && b.keys.every(k => !k.cut), 'at ' + w + ' x ' + h + ' and 150 % text no word of the bar is cut', JSON.stringify(b.keys.map(k => [k.word, k.cut, k.w])));
  }

  // ------------------------------------------------------------------ 5b. a choice in the toolbar keeps one row, however long its words
  await size(375, 812);
  for (const r of ['motion', 'ct', 'tps', 'mlc']) {
    await fresh(r, { wait: 900 });
    const q = await J(`Array.from(document.querySelectorAll('.wb-toolbar .seg')).filter(e => e.getClientRects().length).map(e => ({ n: e.querySelectorAll('button').length, tops: new Set(Array.from(e.querySelectorAll('button')).filter(b => b.getClientRects().length).map(b => Math.round(b.getBoundingClientRect().top))).size }))`);
    ok(q.every(x => x.tops <= 1), 'at 375 x 812 a choice in the toolbar of ' + r + ' stands in one row', JSON.stringify(q));
  }

  // ------------------------------------------------------------------ 6. a short window: no bar, nothing sticky
  for (const [w, h] of [[812, 375], [320, 256]]) {
    await size(w, h); await fresh('tank', { wait: 900 });
    const b = await J(BAR);
    const st = await J(`(() => { const out = []; for (const e of document.querySelectorAll('body *')) { const cs = getComputedStyle(e), p = cs.position; if (p === 'sticky' && cs.top === 'auto' && cs.bottom === 'auto') continue; if ((p === 'sticky' || p === 'fixed') && e.getClientRects().length && e.getBoundingClientRect().height > 0 && !e.closest('#side, .skip-link, #toasts, #announcer') && !e.matches('.skip-link, #toasts, #announcer, .sr') && getComputedStyle(e).visibility !== 'hidden') out.push((e.id || e.className || e.tagName) + ':' + p); } return out; })()`);
    ok(b.on === null && !b.shown && (b.tabH === '0px' || b.tabH === '0'), 'at ' + w + ' x ' + h + ' there is no bar and --tab-h is 0', JSON.stringify({ on: b.on, shown: b.shown, t: b.tabH }));
    ok(!st.length, 'at ' + w + ' x ' + h + ' nothing is pinned or sticky', st.join('; '));
    ok(b.menuShown && b.searchShown, 'at ' + w + ' x ' + h + ' #top-menu and #top-search are back', JSON.stringify({ m: b.menuShown, s: b.searchShown }));
    if (w === 812) {
      const pic = await J(`(() => { const c = document.querySelector('#tank-stage canvas, .wb-stage canvas'); c.scrollIntoView({ block: 'start' }); const r = c.getBoundingClientRect(); return { h: Math.round(Math.min(innerHeight, r.bottom) - Math.max(0, r.top)), ch: Math.round(r.height) }; })()`);
      ok(pic.h >= 200, 'at 812 x 375 at least 200 px of the tank picture is in view', JSON.stringify(pic));
    }
  }

  // ------------------------------------------------------------------ 7. a page's own action bar
  await size(375, 812); await fresh('home');
  const ab = await J(`(async () => { const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:72px'; document.body.appendChild(el); const t = BL.ui.actionbar(el); await new Promise(r => setTimeout(r, 120));
    const nav = document.getElementById('tabbar'), a = { attr: document.documentElement.getAttribute('data-actionbar'), bar: getComputedStyle(nav).display, tabH: getComputedStyle(document.documentElement).getPropertyValue('--tab-h').trim() };
    t.off(); el.remove(); await new Promise(r => setTimeout(r, 120)); const b = { attr: document.documentElement.getAttribute('data-actionbar'), bar: getComputedStyle(nav).display, tabH: getComputedStyle(document.documentElement).getPropertyValue('--tab-h').trim() }; return { a, b }; })()`);
  ok(ab.a.attr === 'on' && ab.a.bar === 'none' && ab.a.tabH === '72px', 'BL.ui.actionbar(el): html[data-actionbar], the bar hides and --tab-h holds the action bar\'s 72 px', JSON.stringify(ab.a));
  ok(ab.b.attr === null && ab.b.bar !== 'none' && parseFloat(ab.b.tabH) >= 56, 'off(): the bar is back with its own height', JSON.stringify(ab.b));

  // ------------------------------------------------------------------ 8. 768 x 1024: the bar on a tablet; 1024: none
  await size(768, 1024); await fresh('home');
  const tb = await J(BAR);
  ok(tb.shown && tb.keys.length === 5 && tb.h >= 56, 'at 768 x 1024 the bar shows with five keys', JSON.stringify({ shown: tb.shown, n: tb.keys.length, h: tb.h }));
  // a tablet lab: the filled Run key keeps a key's size (it grows with the text, not with the window), and a sheet on the right
  // stands above the bar, so every key stays on top at its centre
  await fresh('tank', { wait: 900 });
  const tk = await J(`(async () => { const k = document.querySelector('#tab-run .tab-key').getBoundingClientRect(), c = document.getElementById('tab-run').getBoundingClientRect();
    const sh = BL.ui.sheet({ id: 't-phone-right', title: 'A sheet on the right', side: 'right' }); sh.open(document.getElementById('tank-run')); await new Promise(r => setTimeout(r, 300));
    const hits = {}; for (const e of document.querySelectorAll('#tabbar > .tab')) { if (e.hidden || getComputedStyle(e).visibility === 'hidden') continue; const b = e.getBoundingClientRect(), x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); hits[e.id] = !!x && e.contains(x); }
    const sb = sh.el.getBoundingClientRect(), bt = document.getElementById('tabbar').getBoundingClientRect().top; sh.close('test');
    return { key: Math.round(k.width), cell: Math.round(c.width), centred: Math.abs((k.left + k.right) / 2 - (c.left + c.right) / 2) < 1, hits, sheetBottom: Math.round(sb.bottom), barTop: Math.round(bt) }; })()`);
  ok(tk.key <= 96 && tk.key >= 64 && tk.centred && tk.cell > tk.key, 'at 768 the filled Run key is at most 96 px wide at 100 % text, centred in its cell', JSON.stringify(tk));
  ok(Object.keys(tk.hits).length === 5 && Object.values(tk.hits).every(Boolean) && tk.sheetBottom <= tk.barTop + 1, 'at 768 a sheet on the right ends at the bar and every key stays on top', JSON.stringify(tk));
  await size(1024, 768); await fresh('home');
  const dk = await J(BAR);
  ok(!dk.shown && dk.on === null, 'at 1024 x 768 there is no bar', JSON.stringify({ shown: dk.shown, on: dk.on }));

  // ------------------------------------------------------------------ 9. forced colours: the Run key and the place marker keep a system colour
  await size(375, 812);
  await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
  await fresh('tank', { wait: 900 });
  const fc = await J(`(() => { const k = document.querySelector('#tab-run .tab-key'), cs = getComputedStyle(k); document.getElementById('tab-controls').setAttribute('aria-expanded', 'true'); const m = getComputedStyle(document.getElementById('tab-controls'), '::before'); return { bg: cs.backgroundColor, fg: cs.color, mark: m.backgroundColor, h: m.height }; })()`);
  ok(fc.bg !== 'rgba(0, 0, 0, 0)' && fc.bg !== fc.fg && fc.mark !== 'rgba(0, 0, 0, 0)' && fc.h === '3px', 'forced colours: the Run key is filled with a system colour and the place marker shows', JSON.stringify(fc));
  await s.send('Emulation.setEmulatedMedia', { features: [] });

  const errs = s.errors().filter(e => !/favicon/.test(e));
  ok(!errs.length, 'no console error on the pages opened', errs.slice(0, 3).join(' | '));
} catch (e) { ok(false, 'the checks could not run: ' + (e && e.message)); }
finally { try { await s.close(); } catch (e) { /* gone */ } }
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
