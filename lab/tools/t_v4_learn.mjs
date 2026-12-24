// The links between the labs and the lessons (src/mods/related.js, src/styles/67-learn.css):
//   node tools/t_v4_learn.mjs [--page <built page or URL>] [--counts]
// In the stand-in page (tools/dom.mjs), with every lesson and tutorial:
//   - the index is built at the first BL.related call, not at load, and once; nothing of the content is changed by it;
//   - every lab with a lesson link or a tutorial step to it gives at least one lesson or tutorial (--counts prints them), and each row
//     is true: the lesson links to the lab, a step of the tutorial opens it;
//   - a set-up puts the tutorials and lessons that use it first; a lesson gives its labs, tutorials and questions; an id with nothing
//     related, or no such id, gives four empty lists;
//   - every simulator page with something related has one Learn button (#<section>-learn) in the kit's slot; its menu lists lessons,
//     tutorials and "Ten questions on this", and every link opens; a page with nothing related has no button.
// In a real browser, if there is one and a page is built: on tank-pdd6 at 1440 x 900 and 375 x 812 the menu opens with Enter, its first
//   item has the focus, Escape gives the focus back, the menu is in the window; the head of no lab is taller for the
//   button (375, 320, 768, 1024 px), and nothing covers it; "All 43 lessons" opens the menu again with every one of them.
// Expected output: one line per failure, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1). Time: about two minutes.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boot } from './dom.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), at = argv.indexOf('--page');
const PAGE = at >= 0 && argv[at + 1] ? argv[at + 1] : join(HERE, '..', 'beamline-lab.html');
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); } };

// ---- a real browser (first: the stand-in page replaces Event, which the browser's socket needs) ----
let B = null; try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* none */ }
if (!B || (!/^https?:/i.test(PAGE) && !existsSync(resolve(PAGE)))) console.log('note: no browser or no built page, so the checks in a real browser are skipped');
else {
  const S = await B.launch({ width: 1440, height: 900 }), sleep = ms => new Promise(r => setTimeout(r, ms));
  const RESET = "(() => { BL.store.reset(); BL.store.set('tourDone', true); BL.store.set('roleSkip', true); BL.setRole('romp', false); BL.store.flush(); return true; })()";      // no first-visit card over the page
  const J = async e => JSON.parse(await S.eval('JSON.stringify(' + e + ')')), key = async (k, c) => { for (const type of ['keyDown', 'keyUp']) await S.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: c, ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); await sleep(250); };
  try {
    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await S.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
      await S.open(PAGE, 'tank-pdd6'); await sleep(900);
      const a = await J("(() => { const b = document.getElementById('tank-learn'), r = b.getBoundingClientRect(), hd = document.querySelector('.wb-head'), was = hd.offsetHeight; b.parentNode.style.display = 'none'; const without = hd.offsetHeight; b.parentNode.style.display = ''; b.focus(); return { w: r.width, h: r.height, right: r.right, was, without, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()");
      ok(a.h >= 36 && a.w >= 36 && a.right <= w && a.wide <= 0, w + ' px: the button is at least 36 px and inside the window', a);
      ok(a.was <= a.without + 2, w + ' px: the head is no taller for it', a);
      await key('Enter', 13);
      const m = await J("(() => { const m = document.getElementById('tank-learn-menu'), r = m.getBoundingClientRect(); return { n: m.querySelectorAll('.ui-menu-item').length, first: document.activeElement === m.querySelector('.ui-menu-item'), l: r.left, r: r.right, t: r.top, b: r.bottom, more: m.scrollHeight - m.clientHeight, role: m.getAttribute('role'), exp: document.getElementById('tank-learn').getAttribute('aria-expanded') }; })()");
      ok(m.n === 9 && m.first && m.exp === 'true' && m.role === 'menu', w + ' px: Enter opens the menu with the focus on its first item', m);
      ok(m.l >= 0 && m.r <= w && m.b <= h && m.more <= 1, w + ' px: the whole menu is in the window without a scroll', m);
      await key('Escape', 27);
      ok(await S.eval("document.activeElement.id === 'tank-learn' && document.getElementById('tank-learn').getAttribute('aria-expanded') === 'false'"), w + ' px: Escape closes it and gives the focus back');
    }
    // the rows that list everything: the menu opens again with all of them, the focus on the first
    await S.eval("BL.go('detectors'), true"); await sleep(700);
    await S.eval("document.getElementById('detectors-learn').click(), true"); await sleep(300);
    const row = await J("[...document.querySelectorAll('#detectors-learn-menu .ui-menu-item')].map(x => x.textContent)"), many = await J("[BL.related('detectors').lessons.length, BL.related('detectors').tutorials.length]");
    ok(row.indexOf('All ' + many[0] + ' lessons') === 3 && row.indexOf('All ' + many[1] + ' tutorials') === 7, 'detectors: after three lessons a row "All ' + many[0] + ' lessons", after three tutorials "All ' + many[1] + ' tutorials"', row);
    await S.eval("document.getElementById('detectors-learn-all-lessons').click(), true"); await sleep(400);
    const full = await J("({ n: document.querySelectorAll('#detectors-learn-menu .ui-menu-item[href^=\"#module-\"]').length, all: document.querySelectorAll('#detectors-learn-menu .ui-menu-item').length, on: document.activeElement.id, open: document.getElementById('detectors-learn').getAttribute('aria-expanded') })");
    ok(full.n === many[0] && full.all === many[0] && full.on === 'detectors-learn-l0' && full.open === 'true', 'it lists every lesson, and the focus is on the first', full);
    await key('Escape', 27); await S.eval("document.getElementById('detectors-learn').click(), true"); await sleep(300);
    ok((await J("document.querySelectorAll('#detectors-learn-menu .ui-menu-item').length")) === row.length, 'the next time the menu is the short one again'); await key('Escape', 27);
    // the head of every lab is as high with the button as without it, and the button can be pressed where it stands
    // once the page is on screen: its change has ended and two frames have been drawn, however busy the PC is
    const SHOWN = "(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), f = () => new Promise(r => requestAnimationFrame(() => r())); await w(150); for (let i = 0; i < 100 && (document.documentElement.classList.contains('vt-page') || !document.querySelector('#view .wb-head')); i++) { if (i > 25 && !document.querySelector('#view .wb-head')) break; await w(50); } await f(); await f(); await w(60); return true; })()";
    const heads = `(() => { const q = s => document.querySelector('#view ' + s), hd = q('.wb-head'), b = q('.wb-learn-btn'); if (!hd || !b) return null; const now = hd.offsetHeight, r = b.getBoundingClientRect(), top = document.querySelector('.top').getBoundingClientRect().bottom, at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const row = q('.wb-title-row'), was = row.className; row.classList.remove('learn-icon', 'learn-share', 'learn-tight', 'learn-top'); b.parentNode.style.display = 'none'; const without = hd.offsetHeight, t0 = q('.wb-title'), cut0 = t0.scrollWidth > t0.clientWidth + 1; b.parentNode.style.display = ''; row.className = was; const nm = q('.wb-title'); return { cut: nm.scrollWidth > nm.clientWidth + 1 && !cut0, set: was, grew: now - without, h: r.height, w: r.width, under: r.top < top, hit: b.contains(at) }; })()`;
    // one known growth: at 320 px the name "Nuclear medicine lab" takes a second line beside the button (14 px)
    const sims = await J("BL.meta.all().filter(m => m.kind === 'simulator' || m.id === 'beams').map(m => m.id)"), grew = [], unseen = []; let measured = 0;
    for (const [w, h] of [[375, 812], [320, 640], [768, 1024], [1024, 768]]) {
      await S.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 }); await S.open(PAGE, 'home'); await S.eval(RESET); await sleep(500);
      for (const id of sims) { await S.eval("BL.go('" + id + "'), true"); await S.eval(SHOWN); const m = await J(heads); if (!m) continue; measured++; if ((m.grew > 0 && !(w === 320 && id === 'nm' && m.grew <= 16)) || m.cut) grew.push(w + ' ' + id + ' +' + m.grew + (m.cut ? ' name cut' : '') + ' ' + m.set); if (m.under || !m.hit || m.h < 36 || m.w < 36) unseen.push(w + ' ' + id + ' ' + JSON.stringify(m)); }
    }
    ok(measured >= 4 * 28 && !grew.length, 'no lab head is taller for the button and no lab name is cut for it, at 375, 320, 768 and 1024 px (' + measured + ' heads; one known: nuclear medicine at 320 px, 14 px)', grew);
    ok(!unseen.length, 'the button is 36 px and nothing lies over it, in every one of them', unseen.slice(0, 5));
    const errs = S.errors().filter(e => !/favicon/.test(e)); ok(!errs.length, 'no error was logged in the browser', errs.slice(0, 3));
  } finally { await S.close(); }
}

// ---- the index, in the stand-in page ----
const app = boot({ mods: 'all', content: 'all', quiet: true }), BL = app.BL;
ok(typeof BL.related === 'function' && BL.related.builds() === 0, 'after start-up the index is not built yet', BL.related && BL.related.builds());
const digest = () => { let a = 0; const t = JSON.stringify([BL.MODULES, BL.TUTORIALS]) + BL.BANK.length; for (let i = 0; i < t.length; i++) a = (Math.imul(a, 31) + t.charCodeAt(i)) | 0; return a; };
const d0 = digest();
const live = BL.syllabus.visible(true), secOf = r => /^([a-z]+)/.exec(String(r))[1];
const labs = BL.meta.all().filter(m => BL.views[m.id] && (m.kind === 'simulator' || live.some(x => (x.links || []).some(l => secOf(l[0]) === m.id))) && !['atomnuc', 'nucmed'].includes(m.id)).map(m => m.id);
let none = []; const wrong = [], counts = [];
for (const id of labs) {
  const R = BL.related(id), links = live.filter(m => (m.links || []).some(l => secOf(l[0]) === id) || (id === 'bench' && (m.scenes || []).length)).map(m => m.id), tuts = BL.TUTORIALS.filter(t => (t.steps || []).some(s => s.go && secOf(s.go[0]) === id)).map(t => t.id);
  counts.push(id + ' ' + R.lessons.length + '/' + R.tutorials.length);
  if ((links.length || tuts.length) && !R.lessons.length && !R.tutorials.length) none.push(id);
  if (R.lessons.map(x => x.id).sort().join() !== links.sort().join() || R.tutorials.map(x => x.id).sort().join() !== tuts.sort().join()) wrong.push(id);
}
ok(labs.length >= 29 && !none.length, 'every lab the content links to gives a lesson or a tutorial (' + labs.length + ' labs)', none);
ok(!wrong.length, 'the lists are the lessons that link to the lab and the tutorials that open it, all of them and no others', wrong);
if (argv.includes('--counts')) console.log('lessons/tutorials: ' + counts.join(', '));
ok(BL.related.builds() === 1, 'the index is built once', String(BL.related.builds()));
const P = BL.related('tank-pdd6'), T = BL.related('tank');
ok(P.tutorials.length === T.tutorials.length && P.tutorials[0].here && P.tutorials.map(t => (t.here ? 1 : 0)).join('').match(/^1+0*$/), 'tank-pdd6: the tutorials that use the open set-up come first', P.tutorials.map(t => t.id + (t.here ? '*' : '')));
ok(P.tutorials.filter(t => t.here).every(t => BL.TUTORIALS.find(x => x.id === t.id).steps.some(s => s.go && s.go[0] === 'tank-pdd6')) && !T.tutorials.some(t => t.here), 'and each of them does open it');
ok(T.questions.length > 0 && T.questions[0].n > 0 && T.questions[0].title && /^questions-/.test(T.questions[0].route), 'tank: the questions of its first lesson', T.questions[0]);
const M = BL.related('module-photonbeams');
ok(M.labs.some(l => l.id === 'tank') && M.tutorials.length > 5 && M.questions.length && !M.lessons.length, 'a lesson gives its labs, tutorials and questions', [M.labs.length, M.tutorials.length, M.questions.length]);
for (const id of ['role', 'nosuch', 'module-nosuch', '', null]) { const R = BL.related(id); ok(Array.isArray(R.lessons) && !R.lessons.length && !R.tutorials.length && !R.questions.length && !R.labs.length, 'nothing related to ' + JSON.stringify(id) + ': four empty lists', R); }

// ---- the button and its menu, on every simulator page ----
const routeOk = r => { const m = /^([a-z]+)(?:-([a-z0-9-]+))?$/.exec(r || ''); if (!m || !BL.views[m[1]]) return false; if (m[1] === 'module') return BL.MODULES.some(x => x.id === m[2]); if (m[1] === 'tutorial') return BL.TUTORIALS.some(x => x.id === m[2]); if (m[1] === 'questions') return BL.BANK.some(q => q.t === m[2]); return true; };
let seen = 0; const no = [], dead = [], extra = [], bare = [];
for (const id of labs) {
  app.visit(id); app.pump(2);
  const slot = app.$('#view .wb-learn'); if (!slot) { if (BL.syllabus.isLab(id)) bare.push(id); continue; }      // not built on the workbench
  const R = BL.related(id), b = app.$('#' + id + '-learn');
  if (!R.lessons.length && !R.tutorials.length) { if (b) extra.push(id); continue; }
  if (!b || !slot.contains(b) || app.$$('#view .wb-learn-btn').length !== 1) { no.push(id); continue; }
  seen++; app.click('#' + id + '-learn');
  const items = app.$$('#' + id + '-learn-menu .ui-menu-item');
  if (items.length < 2 || items.filter(a => !/-learn-all-(lessons|tutorials)$/.test(a.id)).some(a => !routeOk(String(a.getAttribute('href')).slice(1)))) dead.push(id + ': ' + items.map(a => a.getAttribute('href')).join(' '));
  if (items[0]) app.fire(items[0], 'keydown', { key: 'Escape' });
}
ok(seen >= 28 && !no.length && !extra.length, 'one Learn button in the head of every lab with something related (' + seen + ')', { no, extra });
ok(!dead.length, 'every item of every menu opens a page', dead);
// known gaps: a page that is not built on the workbench has no slot
ok(bare.every(x => x === 'mrphys' || x === 'uncert'), 'only mrphys and uncert have something related and no place for the button', bare);
app.visit('role'); app.pump(2);
const wb0 = BL.ui.workbench({ id: 'tlearn', title: 'Test' }); ok(wb0.learn && !wb0.learn.firstChild, 'a section with nothing related: the slot stays empty, no Learn button');
app.visit('tank-pdd6'); app.pump(2); app.click('#tank-learn');
const rows = app.$$('#tank-learn-menu .ui-menu-item').filter(a => a.getAttribute('href')), kinds = rows.map(a => a.getAttribute('href').replace(/^#([a-z]+)-.*/, '$1')), txt = rows.map(a => a.textContent);
ok(kinds.join(' ').match(/^(module )+(tutorial )+questions$/), 'tank: lessons, then tutorials, then the questions', kinds.join(' '));
ok(/Ten questions on this/.test(txt[txt.length - 1]) && /uses this set-up/.test(txt[kinds.indexOf('tutorial')]), 'tank: the first tutorial says that it uses this set-up; the last item is "Ten questions on this"', txt);
ok(digest() === d0, 'no lesson, tutorial or question was changed');
ok(!app.errors.length, 'no error was logged', app.errors.slice(0, 2).map(e => String((e && e.error) || e)));

console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
