// The navigation of version 4 (core.js, SPEC section 3): node tools/t_v4_nav.mjs [--page <built page or URL>]
//   1. in a real browser (Edge or Chrome through tools/browser.mjs, the built page ../beamline-lab.html by default):
//      a fresh load starts at the top with the focus on the h1 (the routes of A-06 among others); Back and Forward put the
//      scroll position and the focus back; the rail is 64 px at 100 % text and 96 px at 150 %, its short names are never cut,
//      and at 1024 x 768 it scrolls and every item is reached by Tab in view; the fly-out opens, moves with the arrows, Home
//      and End, closes on Escape and when Tab leaves it (landing on the next rail button), is out of the accessibility tree
//      closed and has text of at least 4.5:1 in light, and its current row is readable in forced colours; Home, All labs and
//      Continue carry their words in the rail; the rail fades at its foot while it scrolls; the foot (Display and access, which holds Reduce motion) is a
//      fly-out of the rail's More button, reached by Tab at 1024 x 768; at 150 % text the brand name stays clear of the toggle
//      and Continue's place has a row of its own; the crumb menu's rows are 40 px; a set-up chosen by address keeps the focus
//      on the h1; at 375 and 320 x 256 the crumb's last part is one line; the sidebar and view widths at 1440 x 900; a change
//      of html data-text clears BL.css and redraws a chart. Without a browser these are skipped with a note.
//   2. in the stand-in browser (tools/dom.mjs): the ids above the groups, one aria-current, the groups and their lists, the
//      breadcrumb and its area menu (none on Home), the window title, the lost page (search, five different names, the old
//      name "syllabus") and BL.unknownArg (its line spoken as a sentence of its own; an unknown area), the visit log (seeded
//      from a 3.0.2 store, capped at 200, a visit under 5 s kept out of Recent), pins (at once, and after a reload), BL.link
//      (with a name; never for another view), BL.setTitle, BL.navKind, the progress chip at 0 %, "Start" for a newcomer, and
//      the page test's --only (a plain name alone, a pattern with the set-ups, no match exits 1).
// Expected output: one line per failure, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1). Time: about a minute.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), at = argv.indexOf('--page');
const PAGE = at >= 0 && argv[at + 1] ? argv[at + 1] : join(HERE, '..', 'beamline-lab.html');
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme || 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  };
  const fresh = async (route, o = {}) => {
    await S.eval(SETUP(o.theme, o.extra));
    await S.open(PAGE, route);
    await S.waitFor("document.getElementById('view') && document.getElementById('view').children.length > 0 && !document.getElementById('boot')", 10000).catch(() => {});
    await sleep(o.wait || 700);
  };
  const key = async (k, shift) => {
    const vk = { Tab: 9, ArrowDown: 40, ArrowUp: 38, Home: 36, End: 35, Escape: 27, Enter: 13, ' ': 32 }[k];
    const base = { key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: shift ? 8 : 0 };
    await S.send('Input.dispatchKeyEvent', Object.assign(k === 'Enter' ? { type: 'keyDown', text: '\r', unmodifiedText: '\r' } : k === ' ' ? { type: 'keyDown', text: ' ', unmodifiedText: ' ' } : { type: 'rawKeyDown' }, base));
    await S.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
    await sleep(40);
  };
  const J = async expr => JSON.parse(await S.eval('JSON.stringify(' + expr + ')'));
  try {
    await size(1440, 900);
    await S.open(PAGE, 'home'); await sleep(400);
    // a. a fresh load: at the top, the focus on the h1 (the routes of A-06 and a few more)
    for (const r of ['bench-atten', 'machines-room', 'small-own', 'about-limits', 'plan-month', 'hpdose-motc', 'tank', 'labs-beamlab', 'nosuchpage']) {
      await fresh(r);
      // one area of All labs (labs-<area>, SPEC section 4) puts the focus on its rack's heading, in view, instead of the h1
      if (r === 'labs-beamlab') {
        await sleep(900);
        const g = await J("(() => { const hd = document.getElementById('labs-h-beamlab'), b = hd ? hd.getBoundingClientRect() : null; return { f: !!hd && document.activeElement === hd, inView: !!b && b.top >= 0 && b.bottom <= innerHeight, at: document.activeElement && document.activeElement.tagName, kind: BL.navKind() }; })()");
        ok(g.f && g.inView && g.kind === 'load', 'a fresh load of #labs-beamlab puts the focus on the Beam lab heading, in view (navKind load)', g);
        continue;
      }
      const f = await J("(() => { const a = document.activeElement, h = [...document.querySelectorAll('h1')].find(e => e.getClientRects().length); return { y: scrollY, h1: !!h && a === h, at: a && a.tagName, kind: BL.navKind() }; })()");
      ok(f.y === 0 && f.h1 && f.kind === 'load', 'a fresh load of #' + r + ' is at the top with the focus on the h1 (navKind load)', f);
    }
    // b. history: a lesson scrolled to 3000 px, then Data, then Back; then Forward
    await fresh('module-photonbeams');
    ok(await S.eval("history.scrollRestoration") === 'manual', 'history.scrollRestoration is manual');
    // scrolled to 3000 px, the focus on a link or button in view there (the nearest one below when none is in view)
    const mark = await J(`(() => { scrollTo(0, 3000); const v = document.getElementById('view'), all = [...v.querySelectorAll('a[href], button, summary')].filter(e => e.getClientRects().length && !e.closest('[hidden]'));
      let e = all.find(x => { const b = x.getBoundingClientRect(); return b.top > 80 && b.bottom < innerHeight - 20; });
      if (!e) { e = all.find(x => x.getBoundingClientRect().top + scrollY > 3000); if (e) scrollTo(0, Math.round(e.getBoundingClientRect().top + scrollY - 300)); }
      if (e) e.focus({ preventScroll: true }); return { y: Math.round(scrollY), tag: e && e.tagName, text: e && e.textContent.trim().slice(0, 40), focused: document.activeElement === e }; })()`);
    ok(mark.focused && mark.y >= 2700, 'the lesson scrolls to about 3000 px and a link there takes the focus', mark);
    await sleep(600);
    await S.eval("location.hash = 'data'"); await sleep(900);
    ok(await S.eval('BL.navKind()') === 'push' && await S.eval('scrollY') === 0, 'a new page (push) starts at the top');
    await S.eval('scrollTo(0, 400)'); await sleep(600);
    await S.eval('history.back()'); await sleep(1600);
    const back = await J("(() => { const a = document.activeElement; return { kind: BL.navKind(), route: BL.route().name, y: scrollY, tag: a && a.tagName, text: a && a.textContent.trim().slice(0, 40) }; })()");
    ok(back.route === 'module' && back.kind === 'back', 'Back returns to the lesson as a step back (navKind back)', back);
    ok(Math.abs(back.y - mark.y) <= 40, 'Back: the scroll position is within 40 px of where it was (' + mark.y + ')', back.y);
    ok(back.tag === mark.tag && back.text === mark.text, 'Back: the focus is where it was', { was: mark, now: back });
    await S.eval('history.forward()'); await sleep(1600);
    const fwd = await J("(() => ({ kind: BL.navKind(), route: BL.route().name, y: scrollY }))()");
    ok(fwd.route === 'data' && fwd.kind === 'back' && Math.abs(fwd.y - 400) <= 40, 'Forward: the data page comes back at its own scroll position (400 px)', fwd);
    // b2. a reload keeps the place (as 3.0.2 did): the lesson scrolled to 1500 px and reloaded comes back at 1500 px; so does
    //     Back to it after leaving the page for another document. A fresh load with no saved place stays at the top (a. above).
    const built = "window.BL && BL.route && document.getElementById('view') && document.getElementById('view').children.length > 0 && !document.getElementById('boot')";
    await fresh('module-photonbeams');
    await S.eval('scrollTo(0, 1500)'); await sleep(700);
    const y15 = await S.eval('Math.round(scrollY)');
    await S.send('Page.reload', {}); await sleep(400);
    await S.waitFor(built, 15000).catch(() => {}); await sleep(1800);
    const rl = await J("(() => ({ kind: BL.navKind(), route: BL.route().name, y: Math.round(scrollY) }))()");
    ok(y15 >= 1450 && rl.route === 'module' && rl.kind === 'load' && Math.abs(rl.y - y15) <= 40, 'a reload of the lesson scrolled to ' + y15 + ' px comes back at that place (navKind load)', rl);
    await S.send('Page.navigate', { url: 'about:blank' }); await sleep(600);
    await S.eval('history.back()').catch(() => {}); await sleep(400);
    await S.waitFor(built, 15000).catch(() => {}); await sleep(1800);
    const lb = await J("(() => ({ route: BL.route().name, y: Math.round(scrollY) }))()").catch(e => ({ err: e.message }));
    ok(lb.route === 'module' && Math.abs(lb.y - y15) <= 40, 'leaving the page for another document and pressing Back comes back at ' + y15 + ' px', lb);
    // c. the rail at 1440 x 900: 64 px, 96 px at 150 % text; no short name cut
    for (const t of ['100', '150']) {
      await fresh('tank', { extra: t === '100' ? '' : " BL.store.set('text', '150');" });
      const r = await J(`(() => { const side = document.getElementById('side'), cut = [...document.querySelectorAll('#nav .nav-short')].filter(e => e.getClientRects().length && (e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 1)).map(e => e.textContent);
        return { form: document.documentElement.getAttribute('data-side-now'), w: Math.round(side.getBoundingClientRect().width), names: document.querySelectorAll('#nav .nav-short').length, shown: [...document.querySelectorAll('#nav .nav-short')].filter(e => e.getClientRects().length).length, cut }; })()`);
      ok(r.form === 'rail' && r.w === (t === '100' ? 64 : 96), 'the rail on a lab at ' + t + ' % text is ' + (t === '100' ? 64 : 96) + ' px wide', r);
      ok(r.names >= 9 && r.shown === r.names && !r.cut.length, 'at ' + t + ' % every short name shows and none is cut', r);
      const solo = await J("['nav-home', 'nav-labs', 'nav-resume'].map(id => { const e = document.querySelector('#' + id + ' .nav-label'); return { id, text: e && e.textContent, shown: !!e && e.getClientRects().length > 0, cut: !!e && (e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 1) }; })");
      ok(solo.every(s => s.shown && !s.cut && s.text), 'at ' + t + ' % Home, All labs and Continue carry their word under the icon in the rail, none cut', solo);
      if (t === '100') { const rc = await J("(() => { const b = document.getElementById('nav-g-beamlab'), others = [...document.querySelectorAll('#nav [data-g]')].filter(x => x !== b && x.hasAttribute('aria-current')).length, a = document.querySelector('#nav [aria-current=\"page\"]'); return { cur: b.getAttribute('aria-current'), others, pageShown: !!a && a.getClientRects().length > 0 }; })()");
        ok(rc.cur === 'true' && !rc.others && !rc.pageShown, 'in the rail the current area button (Beam lab on tank) carries aria-current="true" while the page\'s own link is hidden', rc); }
      if (t === '100') { const lin = await J("[...document.querySelectorAll('#nav [data-g]')].filter(b => !b.getAttribute('aria-label').toLowerCase().includes(b.querySelector('.nav-short').textContent.toLowerCase())).map(b => b.getAttribute('aria-label'))");
        ok(!lin.length, 'each rail group button\'s name holds the short name it shows (label in name)', lin); }
    }
    // d. 1024 x 768: the rail scrolls; every item is reached by Tab with the focused item in view
    await size(1024, 768);
    const scr = "(() => { const n = document.getElementById('nav'); return { form: document.documentElement.getAttribute('data-side-now'), sh: n.scrollHeight, ch: n.clientHeight, ov: getComputedStyle(n).overflowY }; })()";
    await fresh('tank');
    const sc0 = await J(scr);
    ok(sc0.form === 'rail' && /auto|scroll/.test(sc0.ov), 'at 1024 x 768 a lab shows the rail, and the rail scrolls when its items are taller than the window', sc0);
    await fresh('tank', { extra: " BL.store.set('text', '150');" });
    const sc = await J(scr);
    ok(sc.form === 'rail' && sc.sh > sc.ch && /auto|scroll/.test(sc.ov), 'at 1024 x 768 and 150 % text the rail is taller than the window and scrolls', sc);
    await S.eval("document.getElementById('nav-home').focus(); true");
    const want = await J("[...document.querySelectorAll('#nav a[href], #nav button')].filter(e => e.getClientRects().length).map(e => e.id || e.getAttribute('href'))");
    const seen = [], outOfView = [];
    for (let i = 0; i < want.length + 2; i++) {
      const f = await J("(() => { const a = document.activeElement, n = document.getElementById('nav'); if (!n.contains(a)) return null; const b = a.getBoundingClientRect(), nb = n.getBoundingClientRect(); return { id: a.id || a.getAttribute('href'), inView: b.top >= nb.top - 1 && b.bottom <= nb.bottom + 1 }; })()");
      if (!f) break;
      seen.push(f.id); if (!f.inView) outOfView.push(f.id);
      await key('Tab');
    }
    ok(want.every(id => seen.includes(id)), 'Tab reaches every item of the scrolling rail (' + want.length + ')', want.filter(id => !seen.includes(id)));
    ok(!outOfView.length, 'each rail item is in view when it has the focus', outOfView);
    // the rail scrolls with a fade at its foot while there is more below, none at the end
    const fade = async () => J("(() => { const n = document.getElementById('nav'); return { cls: n.classList.contains('is-more-below'), after: getComputedStyle(n, '::after').content }; })()");
    await S.eval("document.getElementById('nav').scrollTop = 0; true"); await sleep(150); const f0 = await fade();
    await S.eval("document.getElementById('nav').scrollTop = 1e5; true"); await sleep(150); const f1 = await fade();
    ok(f0.cls && f0.after !== 'none' && !f1.cls, 'the scrolling rail shows a fade at its foot while there is more below, and none at its end', [f0, f1]);
    // the sidebar's foot in the rail: More opens it as a fly-out; Display and access (where Reduce motion, #side-motion, moved) is reached by Tab; Escape returns to More
    await fresh('tank');
    await S.eval("document.getElementById('nav-more').focus(); true");
    await key('Enter'); await sleep(200);
    const m0 = await J("(() => { const f = document.getElementById('side-foot'), b = document.getElementById('nav-more'); return { exp: b.getAttribute('aria-expanded'), ctl: b.getAttribute('aria-controls'), open: getComputedStyle(f).display !== 'none' && /flyout/.test(f.className), name: b.getAttribute('aria-label'), h: Math.round(b.getBoundingClientRect().height) }; })()");
    ok(m0.exp === 'true' && m0.ctl === 'side-foot' && m0.open && /^More/.test(m0.name) && m0.h >= 40, 'at 1024 x 768 the rail\'s More button (at least 40 px tall) opens the sidebar foot as a fly-out', m0);
    let motion = null;
    for (let i = 0; i < 8 && !motion; i++) { const id = await S.eval('document.activeElement && document.activeElement.id'); if (id === 'side-display') motion = await J("(() => { const b = document.activeElement.getBoundingClientRect(); return { id: document.activeElement.id, inView: b.top >= 0 && b.bottom <= innerHeight && b.width > 0 }; })()"); else await key('Tab'); }
    ok(!!motion && motion.inView, 'Display and access (#side-display, the way to Reduce motion) is reached by Tab in the rail at 1024 x 768, in view', motion);
    { const rm = await J("(() => { const b = document.getElementById('side-display'); return { name: b && b.textContent.trim(), inSheet: !!document.querySelector('#display #side-motion[role=radiogroup]') }; })()");
      ok(rm.name === 'Display and access' && rm.inSheet, 'the foot names it Display and access, and Reduce motion (#side-motion) is in that sheet', rm); }
    await key('Escape'); await sleep(120);
    const m1 = await J("(() => ({ focus: document.activeElement.id, exp: document.getElementById('nav-more').getAttribute('aria-expanded'), shown: getComputedStyle(document.getElementById('side-foot')).display }))()");
    ok(m1.focus === 'nav-more' && m1.exp === 'false' && m1.shown === 'none', 'Escape closes the foot fly-out and returns the focus to More; closed, the foot is out of the accessibility tree', m1);
    // "Show all sections" used by Space inside the fly-out redraws the sidebar: the fly-out stays open and the focus stays on it
    const allState = "(() => { const f = document.getElementById('side-foot'), a = document.activeElement; return { focus: a && a.id, open: getComputedStyle(f).display !== 'none' && /flyout/.test(f.className), exp: document.getElementById('nav-more').getAttribute('aria-expanded'), all: !!BL.store.get('navAll', false) }; })()";
    await key('Enter'); await sleep(200);
    await S.eval("document.getElementById('side-showall').focus(); true"); const sa0 = await J(allState);
    await key(' '); await sleep(200); const sa1 = await J(allState);
    await key(' '); await sleep(200); const sa2 = await J(allState);
    ok(sa1.focus === 'side-showall' && sa1.open && sa1.exp === 'true' && sa1.all === !sa0.all && sa2.focus === 'side-showall' && sa2.open && sa2.all === sa0.all,
      'Space on "Show all sections" in the rail\'s More fly-out switches it and leaves the fly-out open with the focus on the switch', [sa0, sa1, sa2]);
    await key('Escape'); await sleep(120);
    // e. the fly-out (1440 x 900, dark, then light for the contrast)
    await size(1440, 900);
    // the sidebar folds to the rail before a simulator is built: #mlc opened from Home draws its leaf picture at the width it is
    // shown (drawn width = shown width x the pixel ratio), not at the width before the fold
    await fresh('home'); await S.eval("location.hash = 'mlc'; true");
    await S.waitFor("!!document.querySelector('#view canvas.mlc-img')", 15000).catch(() => {}); await sleep(900);
    const lv = await J("(() => { const c = Array.from(document.querySelectorAll('#view canvas.mlc-img')).find(x => x.getClientRects().length); return c ? { id: c.id, drawn: c.width, shown: c.getBoundingClientRect().width, dpr: devicePixelRatio, side: document.documentElement.getAttribute('data-side-now') } : null; })()");
    ok(!!lv && lv.side === 'rail' && Math.abs(lv.drawn - lv.shown * lv.dpr) <= 1, '#mlc opened from Home at 1440 x 900: the leaf picture\'s drawn width equals its shown width times the pixel ratio (the sidebar folded before it measured)', lv);
    await fresh('tank');
    const closed0 = await J("(() => { const l = document.getElementById('nav-list-beamlab'); return { hidden: l.hidden, display: getComputedStyle(l).display }; })()");
    ok(closed0.hidden && closed0.display === 'none', 'a closed list is display: none (out of the accessibility tree)', closed0);
    await S.eval("document.getElementById('nav-g-beamlab').focus(); true");
    await key('Enter'); await sleep(200);
    const o1 = await J("(() => { const l = document.getElementById('nav-list-beamlab'), b = document.getElementById('nav-g-beamlab'); return { open: !l.hidden && getComputedStyle(l).display !== 'none', cls: l.className, exp: b.getAttribute('aria-expanded'), focus: l.contains(document.activeElement), at: document.activeElement.getAttribute('data-s'), w: Math.round(l.getBoundingClientRect().width), left: Math.round(l.getBoundingClientRect().left) }; })()");
    ok(o1.open && /flyout/.test(o1.cls) && /casework/.test(o1.cls) && o1.exp === 'true' && o1.focus, 'a rail group button opens its own list as a fly-out (.casework), expanded, with the focus inside', o1);
    ok(o1.at === 'tank' && o1.w >= 248 && o1.left >= 64, 'the focus starts on the current section; the fly-out is at least 248 px wide, beside the rail', o1);
    const at = async () => S.eval("document.activeElement.getAttribute('data-s') || document.activeElement.id");
    await key('ArrowDown'); const a1 = await at();
    await key('ArrowUp'); const a2 = await at();
    await key('End'); const a3 = await at();
    await key('Home'); const a4 = await at();
    const ids = await J("[...document.querySelectorAll('#nav-list-beamlab a')].map(a => a.getAttribute('data-s'))");
    ok(a1 === ids[ids.indexOf('tank') + 1] && a2 === 'tank' && a3 === ids[ids.length - 1] && a4 === ids[0], 'ArrowDown, ArrowUp, End and Home move in the fly-out', [a1, a2, a3, a4]);
    await key('Escape'); await sleep(100);
    const e1 = await J("(() => ({ hidden: document.getElementById('nav-list-beamlab').hidden, focus: document.activeElement.id, exp: document.getElementById('nav-g-beamlab').getAttribute('aria-expanded') }))()");
    ok(e1.hidden && e1.focus === 'nav-g-beamlab' && e1.exp === 'false', 'Escape closes the fly-out and returns the focus to its button', e1);
    await key('Enter'); await sleep(150); await key('End'); await key('Tab'); await sleep(150);
    const t1 = await J("(() => ({ hidden: document.getElementById('nav-list-beamlab').hidden, focus: document.activeElement.id }))()");
    ok(t1.hidden && t1.focus === 'nav-g-planning', 'Tab past the last link closes the fly-out and lands on the next rail button', t1);
    await fresh('tank', { theme: 'light' });
    await S.eval("document.getElementById('nav-g-beamlab').click(); true"); await sleep(200);
    const con = await J(`(() => { const rgb = s => (s.match(/[\\d.]+/g) || []).slice(0, 3).map(Number), lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; const [r, g, b] = c.map(f); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const l = document.getElementById('nav-list-beamlab'), bg = rgb(getComputedStyle(l).backgroundColor), out = [];
      for (const e of l.querySelectorAll('.side-lt, .flyout-name, .flyout-count')) { let c = getComputedStyle(e).backgroundColor, p = e; while (p && /rgba\\(0, 0, 0, 0\\)|transparent/.test(c)) { p = p.parentElement; c = p ? getComputedStyle(p).backgroundColor : ''; }
        const L1 = lum(rgb(getComputedStyle(e).color)), L2 = lum(rgb(c || getComputedStyle(l).backgroundColor)); out.push(+((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)).toFixed(2)); }
      return { theme: document.documentElement.getAttribute('data-theme'), min: Math.min(...out), n: out.length }; })()`);
    ok(con.theme === 'light' && con.n >= 8 && con.min >= 4.5, 'the fly-out text is at least 4.5:1 in light', con);
    // forced colours: the current section of an open fly-out keeps its name readable (HighlightText on Highlight)
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'forced-colors', value: 'active' }] });
    await fresh('tank');
    await S.eval("document.getElementById('nav-g-beamlab').click(); true"); await sleep(200);
    const fc = await J(`(() => { const rgb = s => (s.match(/[\\d.]+/g) || []).slice(0, 3).map(Number), lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; const [r, g, b] = c.map(f); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const a = document.querySelector('#nav-list-beamlab a[aria-current="page"]'), t = a && a.querySelector('.side-lt'); if (!a || !t) return { found: false };
      const L1 = lum(rgb(getComputedStyle(t).color)), L2 = lum(rgb(getComputedStyle(a).backgroundColor));
      return { found: true, forced: matchMedia('(forced-colors: active)').matches, color: getComputedStyle(t).color, bg: getComputedStyle(a).backgroundColor, ratio: +((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)).toFixed(2) }; })()`);
    ok(fc.found && fc.forced && fc.ratio >= 4.5, 'in forced colours the current section of the open fly-out is readable (at least 4.5:1 against its own ground)', fc);
    await size(1440, 900);
    // the open sidebar at 150 % text: the brand name never runs under the toggle; Continue's place is not squeezed into a column
    await fresh('home', { extra: " BL.store.set('text', '150'); BL.store.set('visits', [{ r: 'tank-pdd6', t: Date.now() - 1000, d: 60000 }]);" });
    const hd = await J("(() => { const n = document.querySelector('.side-head .brand-name').getBoundingClientRect(), t = document.getElementById('side-toggle').getBoundingClientRect(), e = document.querySelector('#nav-resume .nav-end'); return { gap: Math.round(t.left - n.right), end: e ? Math.round(e.getBoundingClientRect().width) : 0, text: e && e.textContent }; })()");
    ok(hd.gap >= 0 && hd.end >= 150, 'at 150 % text the brand name stays clear of the sidebar toggle and Continue\'s place has a full row under its label', hd);
    // the crumb's area menu has rows as tall as the fly-out's (40 px)
    await fresh('tank');
    await S.eval("document.getElementById('crumb-area').click(); true"); await sleep(200);
    const mh = await J("[...document.querySelectorAll('#crumb-menu .ui-menu-item')].map(i => Math.round(i.getBoundingClientRect().height))");
    ok(mh.length >= 8 && mh.every(x => x >= 40), 'the crumb\'s area menu rows are at least 40 px tall', mh);
    // a set-up changed by its address while the focus is on the h1: the focus stays on the (new) h1, not on the body
    await fresh('tank');
    await S.eval("location.hash = 'tank-pdd6'; true"); await sleep(900);
    const fh = await J("(() => ({ tag: document.activeElement && document.activeElement.tagName, id: document.activeElement && document.activeElement.id }))()");
    ok(fh.tag === 'H1', 'a set-up chosen by address with the focus on the h1 keeps the focus on the new h1', fh);
    // at compact the crumb's last part keeps to one line, and the top bar to its height
    for (const [w, h] of [[375, 812], [320, 256]]) {
      await size(w, h);
      await fresh('tank-pdd6');
      const cr = await J("(() => { const s = document.querySelector('#crumbs li.is-last > *'), lh = parseFloat(getComputedStyle(s).lineHeight) || 20; return { h: Math.round(s.getBoundingClientRect().height), lh: Math.round(lh), top: Math.round(document.querySelector('.top').getBoundingClientRect().height), text: s.textContent }; })()");
      ok(cr.h <= cr.lh * 1.5 + 8 && cr.top <= 56, 'at ' + w + ' x ' + h + ' the crumb\'s last part is one line and the top bar keeps its height', cr);
    }
    await size(1440, 900);
    // f. the widths at 1440 x 900 with the sidebar on auto (scroll bars hidden, so the window is 1440 wide)
    await S.send('Emulation.setScrollbarsHidden', { hidden: true }).catch(() => {});
    const widths = {};
    for (const r of ['tank', 'home', 'beams']) {
      await fresh(r);
      widths[r] = await J("(() => { const g = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gutter')); return { form: document.documentElement.getAttribute('data-side-now'), side: Math.round(document.getElementById('side').getBoundingClientRect().width), view: Math.round(document.getElementById('view').getBoundingClientRect().width - 2 * g), sg: (() => { const H = document.documentElement, vw = () => document.getElementById('view').getBoundingClientRect().width, w1 = vw(); H.style.scrollbarGutter = 'auto'; const w0 = vw(); H.style.scrollbarGutter = ''; return Math.round(w0 - w1); })() }; })()");
    }
    // a simulator page keeps its scrollbar's gutter (scrollbar-gutter: stable, COORDINATOR_NOTES section 13): the view is 1328 px
    // less the width that gutter takes (measured by turning it off: 0 to 20 px), which a hidden scrollbar still keeps
    ok(widths.tank.form === 'rail' && widths.tank.side === 64 && widths.tank.sg >= 0 && widths.tank.sg <= 20 && widths.tank.view === 1328 - widths.tank.sg, 'in a lab the sidebar is the rail and the view is 1328 px inside its gutters (less the scrollbar gutter)', widths.tank);
    ok(widths.home.form === 'open' && widths.home.side === 248 && widths.home.view === 1144, 'on Home the sidebar is 248 px and the view 1144 px inside its gutters', widths.home);
    ok(widths.beams.form === 'rail', 'beams (a simulator called "reference" in the facts) gets the rail', widths.beams);
    // g. html data-text clears BL.css and redraws a chart (a canvas pixel differs)
    await fresh('home');
    const px = JSON.parse(await S.eval(`(async () => {
      const box = document.createElement('div'); box.style.width = '600px'; document.getElementById('view').prepend(box);
      const c = new BL.Chart(box, {}); c.set({ x: { label: 'Depth', unit: 'cm' }, y: { label: 'Dose', unit: '%' }, series: [{ name: 'A', pts: [[0, 50], [5, 100], [10, 80], [20, 50]] }] });
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const cv = box.querySelector('canvas'), read = () => cv.toDataURL();
      const before = read(), ts0 = BL.css('--ts');
      document.documentElement.setAttribute('data-text', '150');
      await new Promise(r => setTimeout(r, 120)); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      return JSON.stringify({ differs: read() !== before, ts0: ts0, ts1: BL.css('--ts') }); })()`));
    ok(px.differs && px.ts0 !== px.ts1, 'a change of html data-text clears BL.css (--ts ' + px.ts0 + ' to ' + px.ts1 + ') and redraws a chart (its pixels differ)', px);
    ok(!S.errors().length, 'no console error in the browser checks', S.errors().slice(0, 3));
  } catch (e) { ok(false, 'the browser checks ran to the end', String(e && e.message || e).slice(0, 300)); }
  finally { try { await S.close(); } catch (e) { /* gone */ } }
}

// ------------------------------------------------------------------ 2. the stand-in browser
const { boot } = await import('./dom.mjs');
const KEY = 'beamline-lab-v1';
const DAY = 86400000, NOW = Date.now();
{
  const app = boot({ mods: 'all', content: 'all', quiet: true }), BL = app.BL, doc = app.document;
  const $ = s => app.$(s), $$ = s => app.$$(s);
  ok(!app.errors.length, 'the program starts', app.errors.slice(0, 2));
  ok(BL.navKind() === 'load', 'the first page is a load');
  BL.setRole('romp', true);
  app.visit('tank'); ok(BL.navKind() === 'push', 'a new address is a push');
  // the rows above the groups, in order
  const nav = $('#nav'), order = [...nav.querySelectorAll('#nav-home, #nav-labs, #nav-resume, #nav-pins, #nav-recent, [data-g]')].map(e => e.id);
  ok(order.slice(0, 5).join() === 'nav-home,nav-labs,nav-resume,nav-pins,nav-recent' && /^nav-g-/.test(order[5] || ''), '#nav-home, #nav-labs, #nav-resume, #nav-pins and #nav-recent sit above the nine groups', order.slice(0, 7).join());
  const groups = $$('#nav [data-g]');
  ok(groups.length === 9 && groups.every(b => b.getAttribute('aria-controls') === 'nav-list-' + b.getAttribute('data-g') && !!doc.getElementById('nav-list-' + b.getAttribute('data-g'))), 'every #nav-g-<g> keeps aria-controls="nav-list-<g>" and the list is in the page');
  ok(groups.every(b => b.getAttribute('aria-label') === BL.GROUPS.find(g => g[0] === b.getAttribute('data-g'))[1] && b.querySelector('.nav-short').textContent === BL.meta.group(b.getAttribute('data-g')).short), 'each group button keeps its full name as its name and carries the short name of the section facts');
  ok($$('#nav a[data-s]').length === BL.sections(null, true).filter(s => BL.views[s.id]).length, 'one a[data-s] per section (home as #nav-home)');
  const cur = r => { app.visit(r); return $$('#nav [aria-current="page"]').map(e => e.id || e.getAttribute('data-s')); };
  ok(cur('labs').join() === 'nav-labs', 'on All labs exactly one aria-current, on #nav-labs');
  ok(cur('home').join() === 'nav-home', 'on Home exactly one aria-current, on #nav-home');
  ok(cur('tank-pdd6').join() === 'tank', 'on a set-up exactly one aria-current, on its section');
  ok(cur('nosuchpage').length === 0 && $$('#nav [aria-current]').length === 0, 'on the lost page no aria-current');
  // search and the pathway chooser belong to Home without being it: Home, and nothing else, says so. A lesson stands in no list of
  // the sidebar: its area (Learn), and nothing else, says so
  for (const [r, mark] of [['search', 'nav-home'], ['role', 'nav-home'], ['module-photonbeams', 'nav-g-learn']]) { app.visit(r); const c = $$('#nav [aria-current]').map(e => (e.id || e.getAttribute('data-s')) + '=' + e.getAttribute('aria-current')); ok(c.join() === mark + '=true', 'on ' + r + ' #' + mark + ' alone is marked, aria-current="true"', c.join()); }
  { app.visit('tank'); const b = $('#nav-g-beamlab'), was = b.getAttribute('aria-current');
    app.click('#nav-g-beamlab'); const closed = [b.getAttribute('aria-current'), $('#nav-list-beamlab').hidden];
    app.click('#nav-g-beamlab'); const opened = [b.getAttribute('aria-current'), $('#nav-list-beamlab').hidden];
    app.visit('tank'); const redrawn = $('#nav-g-beamlab').getAttribute('aria-current'); app.click('#nav-g-beamlab');
    // a page change inside the area (no visit through Home, which would open the area's list again) draws the list closed
    app.window.location.hash = 'tank-pdd6'; app.pump(2);
    const kept = $('#nav-g-beamlab').getAttribute('aria-current'); app.click('#nav-g-beamlab');
    ok(was === null && closed[0] === 'true' && closed[1] === true && opened[0] === null && opened[1] === false && redrawn === null && kept === 'true' && $$('#nav [data-g][aria-current]').length === 0,
      'the open sidebar: the current area\'s button carries aria-current="true" only while its list is closed (also when drawn closed), and no other button does', { was, closed, opened, redrawn, kept }); }
  // names, crumb, title
  ok($('#nav-home').textContent.trim() === 'Home' && $('#nav a[data-s="bench"]').textContent.trim() === 'Monte Carlo bench', 'the sidebar names come from the section facts: "Home", "Monte Carlo bench"');
  ok(BL.sections(null, true).length === 43 && BL.sections(null, true).find(s => s.id === 'home').title === 'Home', 'BL.sections keeps its 43 entries; home is registered as Home (SPEC 14, b2-motion), the other titles are the facts\' business');
  app.visit('tank-pdd6');
  const pre = BL.PRESETS.tank.find(p => p.id === 'pdd6');
  const parts = [$('#crumb-area') && $('#crumb-area').textContent.trim(), ($('#crumbs .crumb-sec a') || {}).textContent, ($('#crumb-here') || {}).textContent];
  ok(parts[0] === 'Beam lab' && parts[1] === 'Water tank' && parts[2] === BL.noBreak(pre.title) && parts[2].replace(/\u00a0/g, ' ') === pre.title && /^6.MV depth dose/.test(parts[2]), 'on tank-pdd6 the crumb reads "Beam lab", "Water tank", "6 MV depth dose…"', parts.join(' | '));
  { // a number stays with its unit and on both sides of a multiplication sign; the words are the same, and twice is as once
    const nb = String.fromCharCode(160), x = String.fromCharCode(215), one = BL.noBreak('6 MV depth dose, 10 ' + x + ' 10 cm'), want = '6' + nb + 'MV depth dose, 10' + nb + x + nb + '10' + nb + 'cm';
    ok(one === want && BL.noBreak(one) === want && BL.noBreak('2 fields, 3 beams at 90 degrees') === '2 fields, 3 beams at 90 degrees' && BL.noBreak(null) === '', 'BL.noBreak keeps "6 MV" and "10 x 10 cm" on one line and touches nothing else', JSON.stringify(one));
    ok(!/\d (MV|cm)|\d \u00d7/.test($('#crumb-here').textContent), 'the crumb and the title bar never part a number from its unit', $('#crumb-here').textContent); }
  ok($('#crumb-here').getAttribute('aria-current') === 'page' && $$('#crumbs [aria-current]').length === 1, 'the crumb\'s last part is the page (aria-current), once');
  ok(doc.title === pre.title + ' · Water tank · Beamline Lab', 'the window title is "<set-up> · <section> · Beamline Lab"', doc.title);
  app.click('#crumb-area');
  const items = $$('#crumb-menu .ui-menu-item'), beam = BL.sections('beamlab').filter(s => BL.views[s.id]);
  ok(items.length === beam.length + 1 && items.slice(0, -1).every((it, i) => it.getAttribute('href') === '#' + beam[i].id && !!it.querySelector('.crumb-gl svg')) && items[items.length - 1].getAttribute('href') === '#labs-beamlab',
    'the area menu lists the Beam lab sections with their glyphs, then "All of this area" (#labs-beamlab)', items.map(i => i.getAttribute('href')).join());
  ok($('#crumb-area').getAttribute('aria-expanded') === 'true', 'the area button is a menu button, expanded while open');
  const m = BL.MODULES.find(x => x.id === 'photonbeams') || BL.MODULES[0];
  app.visit('module-' + m.id);
  ok(!/Syllabus|Home/.test(app.text('#crumbs')) && ($('#crumb-here') || {}).textContent === m.title && /Learn/.test(app.text('#crumbs')), 'on a lesson the crumb names the lesson, not "Syllabus"', app.text('#crumbs'));
  ok(doc.title === m.title + ' · Beamline Lab', 'a lesson\'s window title', doc.title);
  // lost and unknownArg
  app.visit('nosuchpage');
  ok(BL.route().name === 'lost' && /Page not found/.test(app.text('#view h1')) && app.text('#lost-near-h') === 'Good places to go' && $$('#lost-list li a').map(a => a.getAttribute('href')).join() === '#home,#labs,#questions,#tutorials', '#nosuchpage is like no page: the lost view shows four good places to go, not a guess', $$('#lost-list li a').map(a => a.getAttribute('href')).join());
  ok(BL.sections(null, true).length === 43 && !BL.sections(null, true).some(s => s.id === 'lost' || s.id === 'labs'), 'lost and labs are views without a section (43 stay 43)');
  { // an address with escapes is read as typed: #Water%20tank asks for "Water tank"
    app.visit('Water%20tank'); const lead = app.text('.lost-lead'), srch = $('#lost-search') ? $('#lost-search').textContent : '', near = $$('#lost-list a').map(a => a.getAttribute('href'));
    ok(BL.route().name === 'lost' && lead.indexOf('#Water tank') >= 0 && /Water tank/.test(srch) && !/%20/.test(lead + srch) && near.indexOf('#tank') >= 0, 'the lost page decodes escapes: #Water%20tank searches for "Water tank" and finds the water tank', { lead, srch, near }); }
  app.visit('nosuchpage');
  const lostNames = $$('#lost-list .lost-name').map(e => e.textContent.toLowerCase());
  ok(!!$('#lost-search') && /nosuchpage/.test($('#lost-search').textContent) && new Set(lostNames).size === lostNames.length, 'the lost page offers a search for the asked words, and the places it names have different names', lostNames.join(' | '));
  app.visit('syllabus');
  ok(($('#lost-list a') || { getAttribute: () => '' }).getAttribute('href') === '#home', 'the old name "syllabus" finds Home first', $$('#lost-list a').map(a => a.getAttribute('href')).join());
  app.visit('labs-nosuch');
  ok(!/nosuch/.test(app.text('#crumbs')) && /All labs/.test(app.text('#crumbs')) && /“nosuch” was not found/.test(app.text('#unknown-arg')), 'an unknown area is All labs, and the crumb does not show the raw argument', app.text('#crumbs'));
  app.visit('home');
  ok(!$('#crumb-area') && app.text('#crumbs').trim() === 'Home', 'on Home the crumb reads Home alone', app.text('#crumbs'));
  // the unknown-argument line is spoken as a sentence of its own after the page's words
  const said = [], an0 = BL.ui.announce; BL.ui.announce = function (t, o) { said.push(String(t)); return an0.call(this, t, o); };
  app.visit('mu'); app.visit('tank-nosuchsetup');
  BL.ui.announce = an0;
  ok(said.some(s => /^Water tank, page loaded\. The set-up “nosuchsetup” was not found/.test(s)), 'the page announcement and the unknown set-up line are two sentences', said.slice(-1)[0]);
  app.visit('tank-nosucsetup'.replace('nosucsetup', 'nosuchsetup'));
  ok(BL.route().name === 'tank' && /Water tank/.test(app.text('#view h1')) && /“nosuchsetup” was not found in Water tank/.test(app.text('#unknown-arg')), '#tank-nosuchsetup opens the tank and one line says the set-up was not found', app.text('#unknown-arg'));
  let calls = 0; const ua = BL.unknownArg; BL.unknownArg = function () { calls++; return ua.apply(this, arguments); };
  app.visit('tank'); app.visit('tank-another'); app.visit('tank-pdd6');
  ok(calls === 1, 'the tank view calls BL.unknownArg itself, once for an unknown set-up and not for a known one', calls);
  BL.unknownArg = ua;
  ok(!$('#unknown-arg'), 'a known set-up shows no such line');
  // BL.link and BL.setTitle
  app.visit('tank');
  let hc = 0, enters = 0; const onHc = () => { hc++; }; app.window.addEventListener('hashchange', onHc);
  const ent = BL.views.tank.enter; BL.views.tank.enter = function () { enters++; return ent.apply(this, arguments); };
  const v0 = BL.visits().length;
  ok(BL.link('tank-pdd6') === true && hc === 0 && enters === 0, 'BL.link writes the address without entering the view again or firing hashchange');
  ok(($('#crumb-here') || {}).textContent === BL.noBreak(pre.title) && doc.title === pre.title + ' · Water tank · Beamline Lab' && BL.visits()[0].r === 'tank-pdd6' && BL.visits().length === v0 + 1, 'BL.link updates the crumb\'s last part and the window title and logs the visit');
  ok(BL.link('nosuch') === false, 'BL.link refuses a route no view has');
  const h0 = app.window.location.hash;
  ok(BL.link('mu') === false && app.window.location.hash === h0 && /^Water tank/.test(app.text('#crumbs .crumb-sec')), 'BL.link refuses the route of another view (a page change is BL.go): the address and the crumb stay', app.window.location.hash);
  BL.views.tank.enter = ent; app.window.removeEventListener('hashchange', onHc);
  app.visit('about');
  ok(BL.link('about-limits', 'What the simulator does not do') === true && doc.title.indexOf('What the simulator does not do · ') === 0 && ($('#crumb-here') || {}).textContent === 'What the simulator does not do', 'BL.link(route, name) names the page by the name given', doc.title);
  app.visit('tank-pdd6');
  BL.setTitle('Question 3 of 10');
  ok(doc.title === 'Question 3 of 10 · Water tank · Beamline Lab' && $('#crumb-here').textContent === 'Question 3 of 10', 'BL.setTitle puts the page\'s state in front of the title and in the crumb', doc.title);
  BL.setTitle(''); ok(doc.title === pre.title + ' · Water tank · Beamline Lab', 'BL.setTitle("") gives the page\'s own name back', doc.title);
  // visits: the cap, the 5 s rule, Recent
  for (let i = 0; i < 500; i++) app.visit(i % 2 ? 'mu' : 'small');
  ok(BL.visits().length === 200, 'after 500 visits the log holds the newest 200', BL.visits().length);
  { // a challenge has a name, so it can be Continue's place and a row of Recent
    const L = BL.G && BL.G.LEVELS && BL.G.LEVELS[1], cr = L ? 'challenge-' + L.id : '';
    if (L) { BL.store.set('visits', []); app.visit(cr); BL.store.set('visits', BL.visits().map(v => v.r === cr ? Object.assign({}, v, { d: 60000 }) : v)); app.visit('data'); }
    const res = BL.resume();
    ok(!!L && !!res && res.r === cr && res.name === L.title && /^Continue/.test($('#nav-resume').getAttribute('aria-label')) && $('#nav-resume').getAttribute('aria-label').indexOf(L.title) >= 0,
      'a challenge (challenge-<id>) is named by its title, so Continue leads back to it', res); }
  { // the same page again (the same address, the page drawn again for a pathway change) goes on with its visit: no second row
    BL.store.set('visits', []); app.visit('mu'); const a = BL.visits(), top = a[0];
    BL.go('mu'); const b = BL.visits();
    app.visit('home'); const c = BL.visits(); BL.setRole(BL.role()); const d = BL.visits();
    ok(top && top.r === 'mu' && b.length === a.length && b[0].t === top.t && c[0].r === 'home' && d.length === c.length && d[0].t === c[0].t && d.filter(v => v.r === 'home').length === c.filter(v => v.r === 'home').length,
      'the same address again and a pathway change log no second visit of the page', { a: a.map(v => v.r), b: b.map(v => v.r), c: c.map(v => v.r), d: d.map(v => v.r) }); }
  const t = Date.now();
  BL.store.set('visits', [{ r: 'home', t: t, d: 0 }, { r: 'kv', t: t - 1000, d: 8000 }, { r: 'qa', t: t - 9000, d: 1200 }, { r: 'tank', t: t - 20000, d: 6000 }, { r: 'tps', t: t - 30000, d: 7000 }, { r: 'questions', t: t - 40000, d: 9000 }]);
  app.visit('data');
  const rec = $$('#nav-recent a').map(a => a.getAttribute('href'));
  ok(JSON.stringify(rec) === JSON.stringify(['#tank', '#tps', '#questions']), 'a visit under 5 s (qa, 1.2 s) does not enter #nav-recent; Recent shows the next three, newest first', rec.join());
  ok($('#nav-resume').getAttribute('href') === '#kv' && !rec.includes('#kv'), 'Continue is the newest place, and Recent leaves it out', $('#nav-resume').getAttribute('href'));
  ok(JSON.stringify(BL.places().map(p => p.r)) === JSON.stringify(['kv', 'qa', 'tank', 'tps']) && BL.places().every(p => Object.keys(p).sort().join() === 'r,t'), 'BL.places() keeps its shape: [{ r, t }], places of the labs only, newest first', JSON.stringify(BL.places()));
  // pins: at once, and after a reload
  app.visit('home');
  ok(BL.pins.toggle('tank') === true && $$('#nav-pins a').map(a => a.getAttribute('href')).join() === '#tank' && !$('#nav-pins').hidden, 'pinning adds to #nav-pins at once');
  ok(BL.pins.has('tank') && BL.pins.list().join() === 'tank', 'BL.pins.has and BL.pins.list');
  app.visit('labs');
  ok($('#labs-pin-tank').getAttribute('aria-pressed') === 'true' && $('#labs-pin-mu').getAttribute('aria-pressed') === 'false', 'All labs shows the pin state on each tile');
  app.click('#labs-pin-mu');
  ok(BL.pins.list().join() === 'tank,mu' && $('#labs-pin-mu').getAttribute('aria-pressed') === 'true' && $$('#nav-pins a').length === 2, 'a pin button on All labs pins at once (sidebar and button)');
  BL.store.flush();
  const saved = app.window.localStorage.getItem(KEY);
  // the progress chip at 0 %
  const chip = $('#top-progress');
  // nothing done yet: the word alone, with no empty track beside it; something done: the bar
  ok(!chip || (/^Start/.test(chip.textContent.trim()) ? !chip.querySelector('.top-prog') : !!chip.querySelector('.top-prog > i')), 'the progress chip draws its bar only once there is something in it', chip && chip.innerHTML);
  ok(!chip || (/^Start/.test(chip.textContent.trim()) ? /^Start/.test(chip.getAttribute('aria-label')) : chip.getAttribute('aria-label').indexOf(chip.textContent.trim().replace(/\s+/g, ' ')) === 0), '#top-progress: its name begins with its visible words', chip && (chip.textContent + ' / ' + chip.getAttribute('aria-label')));
  { // the first lesson read: a share under 0.5 % reads 1 %, not "Start"
    const m0 = BL.syllabus.flat('teap')[0]; BL.touchModule(m0.id, 'read'); BL.setRole(BL.role());
    const c = $('#top-progress'), t = c ? c.textContent.trim().replace(/\s+/g, ' ') : '';
    ok(!!c && t === '1% done' && /^1% done/.test(c.getAttribute('aria-label')), 'after the first lesson the progress chip reads "1% done", not "Start"', c && (t + ' / ' + c.getAttribute('aria-label'))); }
  if (app.close) app.close();
  const app2 = boot({ mods: 'all', content: 'all', quiet: true, storage: { [KEY]: saved } });
  ok(app2.BL.pins.list().join() === 'tank,mu' && app2.$$('#nav-pins a').length === 2, 'the pins survive a reload');
  if (app2.close) app2.close();
}
{
  // a store saved by 3.0.2: places and cmdkRecent, no visit log
  const old = { role: 'romp', navAll: true, roleSkip: true, tourDone: true,
    places: [{ r: 'tank-pdd6', t: NOW - 2 * DAY }, { r: 'module-photonbeams', t: NOW - 3 * DAY }, { r: 'chamber', t: NOW - 5 * DAY }],
    cmdkRecent: [{ r: 'mu', k: 'Section', t: 'Monitor units', s: 'Beam lab' }, { r: 'questions', k: 'Section', t: 'Questions', s: 'Assess' }],
    modules: { radiation: { opened: true, t: NOW - 4 * DAY } } };
  const app = boot({ mods: 'all', content: 'all', quiet: true, storage: { [KEY]: JSON.stringify(old) } }), BL = app.BL;
  ok(app.$('#nav-resume') && app.$('#nav-resume').getAttribute('href') === '#tank-pdd6' && /6\u00a0MV depth dose/.test(app.text('#nav-resume')), 'a 3.0.2 store gives a filled Continue on first opening (its newest place)', app.$('#nav-resume') && app.text('#nav-resume'));
  const rec = app.$$('#nav-recent a').map(a => a.getAttribute('href'));
  ok(rec.length === 3 && !app.$('#nav-recent').hidden && rec[0] === '#module-photonbeams', 'and a filled Recent', rec.join());
  const v = BL.visits().map(x => x.r);
  ok(['tank-pdd6', 'module-photonbeams', 'chamber', 'mu', 'questions', 'module-radiation'].every(r => v.includes(r)) && v.indexOf('mu') > v.indexOf('chamber'), 'the visit log is seeded once from places, cmdkRecent and the lesson records (the palette rows kept in order, oldest)', v.join());
  ok(JSON.stringify(BL.store.get('places')) === JSON.stringify(old.places), 'the old keys are left as they were');
  if (app.close) app.close();
}
{
  // a newcomer: nothing opened yet, so the row reads Start and leads to the lesson Home suggests first
  const app = boot({ mods: 'all', content: 'all', quiet: true, storage: { [KEY]: JSON.stringify({ roleSkip: true, tourDone: true }) } }), BL = app.BL;
  const row = app.$('#nav-resume'), first = BL.syllabus.flat('teap')[0];
  ok(!!row && /^Start/.test(app.text('#nav-resume')) && row.getAttribute('aria-label') === 'Start: ' + first.title && row.getAttribute('href') === '#module-' + first.id, 'with nothing opened the Continue row reads "Start" and names the first lesson', row && row.getAttribute('aria-label'));
  if (app.close) app.close();
}
// the page test: --only takes a plain route name as that route alone, and a pattern unanchored as in 3.0.2 (set-ups included)
{
  const list = args => { const r = spawnSync(process.execPath, [join(HERE, 't_v4_pages.mjs'), '--list', '--page', PAGE].concat(args), { encoding: 'utf8', timeout: 120000 }); const out = (r.stdout || '') + (r.stderr || ''); return { skip: /^skip/m.test(out), status: r.status, routes: (out.match(/^route: .+$/mg) || []).map(l => l.slice(7).trim()) }; };
  const a = list(['--all', '--only', '^(tank)']), b = list(['--only', 'labs']);
  if (a.skip) console.log('note: t_v4_pages skipped, so its --only checks are too');
  else {
    ok(a.status === 0 && a.routes.includes('tank') && a.routes.includes('tank-pdd6'), 't_v4_pages --all --only "^(tank)" takes tank and its set-up route tank-pdd6', a.routes.join());
    ok(b.status === 0 && b.routes.join() === 'labs', 't_v4_pages --only labs runs that route alone', b.routes.join());
  }
}
// the page test: --only with no match fails
{
  const r = spawnSync(process.execPath, [join(HERE, 't_v4_pages.mjs'), '--only', 'nosuchroute', '--page', PAGE], { encoding: 'utf8', timeout: 120000 });
  const out = (r.stdout || '') + (r.stderr || '');
  if (/^skip/m.test(out)) console.log('note: t_v4_pages skipped (' + out.trim().split('\n')[0] + ')');
  else ok(r.status === 1 && /matches no route/.test(out), 't_v4_pages --only nosuchroute exits 1 and says so', out.trim().split('\n').slice(-2).join(' | '));
}

console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
