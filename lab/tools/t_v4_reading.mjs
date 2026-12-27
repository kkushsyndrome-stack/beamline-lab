// The reading frame of a lesson (src/syllabus.js readingFrame and BL.views.module, src/styles/70-reading.css), and the neutral thin bars of BL.pg.bars:
//   node tools/t_v4_reading.mjs [--page <built page or URL>]
// In a real browser (Edge or Chrome through tools/browser.mjs; the built page ../beamline-lab.html by default):
//   - module-photonbeams at 1440 x 900: outline 208 px, text at most 68ch at 17 px and 1.65, blocks 256 px, gap 32, the three columns
//     in the middle of the page; at 1920 x 1080: 232, 70ch, 272, gap 48;
//   - the order in the page: h1, outline, Contents bar, text, blocks, what follows; one h1, the sections h2, nothing skipped;
//   - a "Try it" link in the first view at every size; the links stand beside the text (disclosures closed) and under their headings;
//   - aria-current="location" follows the scroll, once; an outline link puts its heading clear of the top bar with the focus on it;
//   - readAt: written for the section being read, never for the first, cleared at the end; "You stopped at" on coming back by a link,
//     with the same heading on Home; its button goes there; Back shows no new card and restores the place, six times of six; a look at
//     the end and then reading on from further up keeps the place; a jump holds its section only until the page moves again;
//   - at a section with terms, at 1440 x 900: the first term is in the window, two at most, and the cards keep their width;
//   - 375 x 812: 38 to 45 characters a line on average, Contents one Tab from the h1, a menu of the sections, blocks after the text;
//     320 x 640 and 150 % with Roomy spacing and WCAG spacing at 1440 and 375: nothing cut, nothing wider than the window;
//   - every lesson: no "Try it" link or card leads to a page that is not a lab, no card repeats its title, no two terms share a sentence,
//     and the headings that once carried a wrong link carry none; a symbol (k with its subscript) keeps its case;
//   - at 375 px every link of the frame is 36 px high; a tutorial's title stands over its text;
//   - every table in a named box that takes the focus; ten lessons: the words on the page, without its figures, are the words of the lesson;
//   - BL.pg.bars: { tone: 'neutral', thin: true } draws --ink-3 on an 8 px --line track, a full bar fills it, and the numbers' column is
//     as wide as the longest number.
// Expected output: one line per failure, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1). Without Edge or
// Chrome, or without a built page, it says so and exits 0. Time: about two minutes.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), at = argv.indexOf('--page');
const PAGE = at >= 0 && argv[at + 1] ? argv[at + 1] : join(HERE, '..', 'beamline-lab.html');
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
if (!B) { console.log('note: no Edge or Chrome found, so the checks are skipped'); process.exit(0); }
if (!/^https?:/i.test(PAGE) && !existsSync(resolve(PAGE))) { console.log('note: no built page at ' + PAGE + ' (run node build.mjs), so the checks are skipped'); process.exit(0); }

const S = await B.launch({ width: 1440, height: 900 });
const size = async (w, h) => {
  await S.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
  await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
};
const J = async expr => { const t = await S.eval('(async () => JSON.stringify(await (' + expr + ')))()'); return t === undefined ? undefined : JSON.parse(t); };
const go = async (route, ms) => { await S.eval("(() => { BL.go('" + route + "'); return true; })()"); await sleep(ms || 500); };
const key = async k => { const c = { Tab: 9, Enter: 13, Escape: 27, ArrowDown: 40 }[k]; for (const type of ['keyDown', 'keyUp']) await S.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: c, ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); await sleep(120); };
const L = 'module-photonbeams', RESET = "(() => { BL.store.reset(); BL.store.set('tourDone', true); BL.store.set('roleSkip', true); BL.setRole('romp', false); BL.store.set('theme', 'dark'); sessionStorage.clear(); BL.store.flush(); return true; })()";
// the browser hands a page's saves to the next page's process late: without the wait an emptied store comes back over new saves
const clean = async () => { await S.eval(RESET); await sleep(3000); };
const BOX = `(() => { const q = s => document.querySelector(s), r = e => { const b = e.getBoundingClientRect(); return { x: b.left, w: b.width, y: b.top, h: b.height }; };
  const p = q('#syl-sec-0 .prose p'), cs = getComputedStyle(p), g = document.createElement('span'); g.textContent = '0'.repeat(20); p.appendChild(g); const ch = g.getBoundingClientRect().width / 20; g.remove();
  const v = r(q('#view')), t = [...document.querySelectorAll('#mod-try a, .rd-try-line a, .syl-see')].filter(a => { const b = a.getBoundingClientRect(); return b.width > 1 && b.top >= 48 && b.bottom <= innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tab-h')) || 0); });
  return { cols: q('#mod').getAttribute('data-cols'), spine: r(q('#mod-spine')), main: r(q('.rd-main')), side: r(q('#mod-toc')), ch: p.getBoundingClientRect().width / ch, fs: parseFloat(cs.fontSize), lh: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize), view: v, clientW: document.documentElement.clientWidth, scrollW: document.documentElement.scrollWidth, tries: t.length, sub: r(q('#mod-sub')) }; })()`;
const near = (a, b, t) => Math.abs(a - b) <= t;

try {
  await size(1440, 900); await S.open(PAGE, 'home'); await clean();

  // ---- 1. the columns ----
  await go(L, 700);
  for (const [w, hh, sp, ch, si, gap] of [[1440, 900, 208, 68, 256, 32], [1920, 1080, 232, 70, 272, 48]]) {
    await size(w, hh); await sleep(400);
    const m = await J(BOX), left = m.spine.x - m.view.x, right = m.view.x + m.view.w - (m.side.x + m.side.w);
    ok(near(m.spine.w, sp, 1) && near(m.side.w, si, 1), w + ' px: the outline is ' + sp + ' px and the blocks ' + si + ' px', { outline: m.spine.w, blocks: m.side.w });
    ok(m.ch <= ch + 0.5 && m.ch > 50 && m.fs === 17 && near(m.lh, 1.65, 0.01), w + ' px: the text is at most ' + ch + 'ch at 17 px, line height 1.65', { ch: m.ch, fs: m.fs, lh: m.lh });
    ok(near(m.main.x - m.spine.x - m.spine.w, gap, 1) && near(m.side.x - m.main.x - m.main.w, gap, 1), w + ' px: a gap of ' + gap + ' px on both sides of the text');
    ok(near(left, right, 2), w + ' px: the columns stand in the middle of the page', { left, right });
    ok(m.sub.h === 0, w + ' px: with the outline beside the text there is no Contents bar');
    ok(m.tries >= 1, w + ' px: a way into a lab is in the first view', String(m.tries));
  }

  // ---- 2. the order and the outline of the page ----
  await size(1440, 900); await sleep(300);
  const o = await J(`(() => { const q = s => document.querySelector(s), hs = [...document.querySelectorAll('#view h1, #view h2, #view h3')].filter(x => x.offsetParent), all = [...document.querySelectorAll('#view *')], i = s => all.indexOf(q(s));
    return { order: [i('h1'), i('#mod-spine'), i('#mod-contents'), i('#mod-lesson'), i('#mod-toc'), i('#mod-practise')], h1: hs.filter(x => x.tagName === 'H1').length, first: hs[0].tagName, h2: document.querySelectorAll('#mod-lesson > .syl-sec > h2').length, h3: document.querySelectorAll('#mod-lesson > .syl-sec > h3').length, n: BL.MODULES.find(x => x.id === 'photonbeams').lesson.length,
      links: document.querySelectorAll('#mod-spine a').length, open: document.querySelectorAll('#mod-toc details[open]:not(#mod-terms-all)').length, tuts: document.querySelectorAll('#mod-toc #mod-tutorials li').length, sims: document.querySelectorAll('#mod-toc #mod-sims li').length, cards: document.querySelectorAll('#mod-try .rd-try').length, after: document.querySelectorAll('.mod-after .mod-link').length, see: document.querySelectorAll('.syl-see').length, ids: ['mod-try', 'mod-questions', 'mod-terms', 'mod-outcomes', 'mod-read', 'mod-prev', 'mod-next', 'mod-assign'].filter(k => !document.getElementById(k)) }; })()`);
  ok(o.order.every((x, i) => x >= 0 && (!i || x > o.order[i - 1])), 'order in the page: h1, outline, Contents, text, blocks, what follows', o.order);
  ok(o.h1 === 1 && o.first === 'H1' && o.h2 === o.n && o.h3 === 0, 'one h1, first; the sections are h2', { h1: o.h1, h2: o.h2, h3: o.h3 });
  ok(o.links === o.n, 'the outline lists every section');
  ok(o.tuts > 10 && o.sims > 5 && o.open === 0 && o.after === 0 && o.cards === 2 && o.see >= 4, 'the links are beside the text under closed disclosures, two as cards, some under their headings; none in a list after the text', o);
  ok(o.ids.filter(k => k !== 'mod-prev').length === 0, 'the ids of the page are there', o.ids);

  // ---- 3. the outline follows the scroll; a link of it goes to its heading ----
  const cur = "(() => { const a = document.querySelectorAll('#mod-spine a[aria-current]'); return { n: a.length, v: a[0] && a[0].getAttribute('aria-current'), i: a[0] && +a[0].dataset.i, at: document.getElementById('mod-at').textContent, w: document.querySelector('#mod-readline i').getBoundingClientRect().width }; })()";
  const c0 = await J(cur), seen = [];
  for (const i of [2, 5, 7, 3]) { await S.eval("window.scrollTo(0, document.querySelector('#syl-sec-" + i + "').getBoundingClientRect().top + scrollY - 100)"); await sleep(200); const c = await J(cur); seen.push(c); ok(c.n === 1 && c.v === 'location' && c.i === i, 'scrolled to section ' + (i + 1) + ', the outline marks it, and only it', c); }
  ok(c0.i === 0 && c0.w < 2 && seen[2].w > seen[0].w && /^Section 8 of/.test(seen[2].at), 'the reading line grows with what has been read', [c0.w, seen[0].w, seen[2].w]);
  await S.eval("document.querySelector('#mod-spine a[data-i=\"6\"]').click()"); await sleep(400);
  const g = await J("(() => { const x = document.querySelector('#syl-sec-6 h2'), t = document.querySelector('.top').getBoundingClientRect().bottom, r = x.getBoundingClientRect(); return { clear: r.top - t, focus: document.activeElement === x, route: location.hash }; })()");
  ok(g.clear >= 4 && g.clear < 60 && g.focus && g.route === '#' + L, 'an outline link: the heading is clear of the top bar and has the focus; the address stays', g);

  // a jump holds its section; when the page then moves in any other way than by hand (find in page, a screen reader), the mark follows
  await S.eval("document.querySelector('#mod-spine a[data-i=\"8\"]').click()"); await sleep(900); const h0 = await J(cur);
  await S.eval("window.scrollTo(0, document.querySelector('#syl-sec-1').getBoundingClientRect().top + scrollY - 100)"); await sleep(300); const h1 = await J(cur);
  ok(h0.i === 8 && h1.i === 1, 'a jump holds its section until the page moves again, by hand or not', [h0.i, h1.i]);
  // the terms of the section, in the window; the cards keep their width when they come and go
  const ts = "(() => { const t = [...document.querySelectorAll('#mod-terms .rd-terms > div')].filter(x => x.offsetParent), c = document.querySelector('.rd-try.is-lit').getBoundingClientRect(), q = document.querySelector('#mod-questions'); return { n: t.length, bottom: t[0] ? t[0].getBoundingClientRect().bottom : 0, card: c.width, ask: q.getBoundingClientRect().bottom, vh: innerHeight }; })()";
  const t1 = await J(ts); await S.eval("window.scrollTo(0, 0)"); await sleep(300); const t0 = await J(ts);
  ok(t1.n >= 1 && t1.n <= 2 && t1.bottom <= t1.vh - 8, '1440 px, section 2: its first term is in the window, two at most', t1);
  ok(t0.n === 0 && Math.abs(t0.card - t1.card) < 0.5, 'the cards keep their width when terms come and go', [t0, t1]);
  await S.eval("document.querySelector('#mod-spine a[data-i=\"6\"]').click()"); await sleep(400);

  // ---- 4. where you stopped ----
  await sleep(1000);
  const kept = await J("BL.store.get('readAt', {}).photonbeams");
  ok(kept && kept.i === 6 && kept.id === 'syl-sec-6' && kept.title && kept.t > 0, 'readAt holds the section being read', kept);
  const title = await S.eval("BL.MODULES.find(x => x.id === 'photonbeams').lesson[6][0].replace(/<[^>]*>/g, '')");
  await go('home', 900);
  const home = await S.eval("document.getElementById('home-today').textContent");
  ok(home.indexOf(title) >= 0, 'Home names the same heading', home.slice(0, 200));
  await go(L, 500);
  const st = await J("(() => { const s = document.getElementById('mod-stopped'); return s ? { text: s.textContent, y: scrollY, mark: (document.querySelector('.rd-mark') || {}).textContent, inView: s.getBoundingClientRect().bottom < innerHeight } : null; })()");
  ok(st && st.y === 0 && st.inView && st.text.indexOf('You stopped at ' + title) === 0 && /You stopped here/.test(st.mark), 'back by a link: the page opens at its top and says where the reading stopped', st);
  await S.eval("document.getElementById('mod-stopped-go').click()"); await sleep(400);
  const j = await J("(() => { const x = document.querySelector('#syl-sec-6 h2'); return { clear: x.getBoundingClientRect().top - document.querySelector('.top').getBoundingClientRect().bottom, focus: document.activeElement === x }; })()");
  ok(j.clear >= 4 && j.clear < 60 && j.focus, 'its button goes to that heading', j);
  await go('home', 400); await go(L, 1300); await go('home', 400);
  ok((await J("BL.store.get('readAt', {}).photonbeams.i")) === 6, 'a look at the top of the lesson does not lose the place');

  // a look at the end, then reading on from section 4: the place is section 4
  await go(L, 500); await S.eval("document.getElementById('mod-end').scrollIntoView()"); await sleep(1100);
  const e0 = await J("BL.store.get('readAt', {}).photonbeams || null");
  await S.eval("window.scrollTo(0, document.querySelector('#syl-sec-3').getBoundingClientRect().top + scrollY - 90)"); await sleep(1100);
  await go('home', 500); await go(L, 500);
  const e1 = await J("({ kept: BL.store.get('readAt', {}).photonbeams || null, card: (document.getElementById('mod-stopped') || {}).textContent || '' })"), t4 = await S.eval("BL.MODULES.find(x => x.id === 'photonbeams').lesson[3][0].replace(/<[^>]*>/g, '')");
  ok(e0 === null && e1.kept && e1.kept.i === 3 && e1.card.indexOf('You stopped at ' + t4) === 0, 'a look at the end and then reading on from section 4: the place kept is section 4', { e0, e1 });

  // ---- 5. Back restores the place: six of six, with and without the card, from pages of both kinds ----
  let good = 0; const off = [];
  for (const [y, to] of [[900, 'home'], [2600, 'tank'], [4100, 'map'], [1500, 'tutorials'], [5200, 'module-electronbeams'], [3300, 'bench-pdd']]) {
    await go(L, 450); await S.eval('window.scrollTo(0, ' + y + ')'); await sleep(250); const y0 = await S.eval('scrollY');
    await go(to, 500); await S.eval('history.back()'); await sleep(700);
    const y1 = await S.eval('scrollY'); if (Math.abs(y1 - y0) <= 2 && y0 > 0) good++; else off.push([to, y0, y1]);
  }
  ok(good === 6, 'Back restores the place in the lesson, 6 of 6', { good, off });
  // the end of the lesson clears the place
  await S.eval("document.getElementById('mod-end').scrollIntoView()"); await sleep(1100);
  ok(await S.eval("!BL.store.get('readAt', {}).photonbeams && BL.store.get('modules', {}).photonbeams.read === true"), 'the end of the lesson clears the place and counts it as read');
  await go('home', 300); await go(L, 400);
  ok(await S.eval("!document.getElementById('mod-stopped')"), 'a lesson read to its end offers no place to carry on from');

  // ---- 6. a phone ----
  // Also open a saved lesson. Its two actions must fit above the bottom bar
  // without pushing the first table out of view on a short phone.
  await go('home'); await size(320, 640);
  await S.eval("BL.store.set('readAt', { photonbeams: { i: 5, id: 'syl-sec-5', t: Date.now() } }); true");
  await go(L);
  await S.waitFor('!!document.getElementById("mod-stopped-go")');
  const resume = await J(`(() => {
    const rect = s => document.querySelector(s).getBoundingClientRect();
    const lab = rect('.rd-try-line a'), carry = rect('#mod-stopped-go'), row = rect('#mod-lesson table tr');
    const bottom = innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tab-h')) || 0);
    return { atTop: scrollY === 0, targets: [lab, carry].every(r => r.top >= 48 && r.bottom <= bottom && r.height >= 36),
      headerBottom: row.bottom, bottom };
  })()`);
  ok(resume.atTop && resume.targets && resume.headerBottom <= resume.bottom,
    '320 px: lab link, saved place and first table heading fit above the phone bar', resume);
  await S.eval("document.getElementById('mod-stopped-go').click()");
  await S.waitFor('document.activeElement === document.querySelector("#syl-sec-5 h2")');
  await go('home');
  await clean(); await size(375, 812); await S.open(PAGE, L); await sleep(600);
  const ph = await J(BOX), lines = await J(`(() => { const out = []; for (const p of [...document.querySelectorAll('.syl-lesson .prose > p')].slice(0, 6)) { const t = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), by = {}, R = document.createRange(); let x; while ((x = t.nextNode())) for (let i = 0; i < x.length; i++) { R.setStart(x, i); R.setEnd(x, i + 1); const b = R.getClientRects()[0]; if (b) { const k = Math.round((b.bottom) / 28); by[k] = (by[k] || 0) + 1; } } out.push(...Object.values(by).filter(v => v > 12).slice(0, -1)); } return out; })()`);
  const mean = lines.reduce((a, b) => a + b, 0) / lines.length;
  ok(mean >= 38 && mean <= 45, '375 px: a line holds 38 to 45 characters on average', { mean, lines: lines.length });
  ok(ph.cols === '1' && ph.scrollW <= ph.clientW && ph.spine.w === 0 && ph.sub.h >= 36 && ph.tries >= 1, '375 px: one column, the Contents bar, a way into a lab in the first view, nothing wider than the window', ph);
  await S.eval("(() => { const x = document.querySelector('h1'); x.setAttribute('tabindex', '-1'); x.focus(); return true; })()"); await key('Tab');
  const f1 = await S.eval('document.activeElement.id');
  ok(f1 === 'mod-contents', '375 px: Contents is one Tab from the h1', f1);
  await key('Enter');
  const mn = await J("(() => { const m = document.getElementById('mod-contents-menu'); return { n: m ? m.querySelectorAll('.ui-menu-item').length : 0, cur: m ? m.querySelectorAll('[aria-current]').length : 0 }; })()");
  ok(mn.n === o.n && mn.cur === 1, 'Contents lists every section and marks the current one', mn);
  await key('Escape'); ok((await S.eval('document.activeElement.id')) === 'mod-contents', 'Escape closes it and gives the focus back');
  await S.eval("document.getElementById('mod-contents').click()"); await sleep(150); await S.eval("document.querySelectorAll('#mod-contents-menu .ui-menu-item')[4].click()"); await sleep(400);
  const pj = await J("(() => { const x = document.querySelector('#syl-sec-4 h2'), s = document.getElementById('mod-sub').getBoundingClientRect(); return { clear: x.getBoundingClientRect().top - s.bottom, stuck: Math.abs(s.top - document.querySelector('.top').getBoundingClientRect().bottom) }; })()");
  ok(pj.clear >= 0 && pj.clear < 60 && pj.stuck < 2, '375 px: the heading stands clear of the Contents bar, which stays under the top bar', pj);
  ok(await S.eval("document.getElementById('mod-toc').getBoundingClientRect().top > document.getElementById('mod-lesson').getBoundingClientRect().bottom"), '375 px: the blocks come after the text');

  // every link of the frame is as tall as a finger needs, those of the lists too
  await S.eval("document.querySelectorAll('#mod-toc details').forEach(d => { d.open = true; }), true"); await sleep(200);
  const tall = await J("[...document.querySelectorAll('#mod .syl-see, #mod .rd-try-line, #mod-toc .mod-link, #mod-toc .rd-try, #mod-toc summary, #mod-toc .btn, #mod .rd-foot a')].map(a => [Math.round(a.getBoundingClientRect().height * 10) / 10, a.textContent.slice(0, 30)])");
  ok(tall.length > 40 && tall.every(x => x[0] >= 36), '375 px: every link of the frame is at least 36 px high (' + tall.length + ' of them)', tall.filter(x => x[0] < 36).slice(0, 5));
  ok(await S.eval("document.querySelector('#mod-toc').getBoundingClientRect().bottom <= document.querySelector('.mod-after').getBoundingClientRect().top"), '375 px: the labs and the questions come before the next lesson');

  // ---- 7. nothing cut: 320 px, 150 % with Roomy spacing, WCAG spacing ----
  const WCAG = "(() => { const s = document.createElement('style'); s.id = 'wcag'; s.textContent = '#view * { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } #view p { margin-bottom: 2em !important; }'; document.head.appendChild(s); return true; })()";
  const cut = `(() => { const bad = []; for (const e of document.querySelectorAll('#mod *')) { if (!e.offsetParent || e.closest('.scroll-x, .sr, svg, .rd-at')) continue; const c = getComputedStyle(e); if (!e.childNodes.length || ![...e.childNodes].some(x => x.nodeType === 3 && x.data.trim())) continue;
      const r = e.getBoundingClientRect(); if ((c.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) || (c.overflowY === 'hidden' && e.scrollHeight > e.clientHeight + 2) || r.right > document.documentElement.clientWidth + 1) bad.push(e.className + ':' + e.textContent.slice(0, 30)); }
    return { wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, bad: bad.slice(0, 5) }; })()`;
  for (const [w, hh, how] of [[320, 640, ''], [1440, 900, 'roomy'], [375, 812, 'roomy'], [1440, 900, 'wcag'], [375, 812, 'wcag']]) {
    await size(w, hh); await S.open(PAGE, L); await sleep(400);
    if (how === 'roomy') {
      const gapOf = "(() => { const p = document.querySelector('#syl-sec-0 .prose p:nth-of-type(2)') || document.querySelector('#syl-sec-1 .prose p:nth-of-type(2)'), c = getComputedStyle(p); return parseFloat(c.lineHeight) / parseFloat(c.fontSize) + parseFloat(c.marginTop) / parseFloat(c.fontSize); })()", g0 = await S.eval(gapOf);
      await S.eval("(() => { const d = document.documentElement; d.setAttribute('data-text', '150'); d.setAttribute('data-space', 'roomy'); return true; })()"); await sleep(200);
      const g1 = await S.eval(gapOf); ok(g1 > g0 + 0.05, w + ' px: Roomy does open the lines or the paragraphs', [g0, g1]);
    } else if (how === 'wcag') await S.eval(WCAG);
    await sleep(400); const c = await J(cut);
    ok(c.wide <= 0 && !c.bad.length, w + ' px' + (how === 'roomy' ? ', 150 % and Roomy' : how ? ', WCAG spacing' : '') + ': nothing cut and nothing wider than the window', c);
  }

  // ---- 8. tables, and the words of ten lessons ----
  await size(1440, 900); await S.open(PAGE, L); await sleep(300);
  const ten = await J(`(async () => { const live = BL.syllabus.visible(true), pick = live.filter((m, i) => i % Math.floor(live.length / 10) === 0).slice(0, 10), out = [], norm = s => s.replace(/\\s+/g, ' ').trim(); let tables = 0, bare = 0, unnamed = 0;
    for (const m of pick) { BL.go('module-' + m.id); await new Promise(r => setTimeout(r, 120)); m.lesson.forEach((s, i) => { const d = document.createElement('div'); d.innerHTML = s[1]; const p0 = document.querySelector('#syl-sec-' + i + ' > .prose'), p = p0 && p0.cloneNode(true); if (p) p.querySelectorAll('.lf').forEach(e => e.remove()); if (!p || norm(p.textContent).replace(/ /g, '') !== norm(d.textContent).replace(/ /g, '') || document.querySelector('#syl-sec-' + i + ' > h2').innerText.trim() === '') out.push(m.id + ' ' + i); });
      for (const t of document.querySelectorAll('#mod-lesson table')) { tables++; const b = t.closest('.scroll-x'); if (!b || b.tabIndex !== 0) bare++; else if (!b.getAttribute('aria-label')) unnamed++; } }
    return { n: pick.length, out, tables, bare, unnamed }; })()`);
  ok(ten.n === 10 && !ten.out.length, 'ten lessons: the words on the page are the words of the lesson', ten.out);
  ok(ten.tables > 2 && !ten.bare && !ten.unnamed, 'every table is in a named box that takes the focus', ten);

  // ---- 8b. every lesson: what its links and terms are ----
  const every = await J(`(async () => { const live = BL.syllabus.visible(true), out = { n: 0, away: [], twice: [], same: [], wrong: [], see: 0, cards: 0, terms: 0, most: 0, nolab: [] }, low = s => s.replace(/\\s+/g, ' ').trim().toLowerCase();
    const NONE = ['Requirements, process maps and fault trees', 'Risk analysis: process maps, FMEA and fault trees', 'A map of the quantities used in diagnostic imaging', 'Managing high readings and special cases', 'Cone-beam CT', 'Dental cone-beam CT, tomosynthesis and long-length imaging'];
    const lab = a => { const s = /^#([a-z]+)/.exec(a.getAttribute('href'))[1], M = BL.meta(s); return !!M && (M.kind === 'simulator' || s === 'beams' || s === 'uncert'); };
    for (const m of live) { BL.go('module-' + m.id); for (let k = 0; k < 60; k++) { await new Promise(r => setTimeout(r, 20)); const t = document.querySelector('#mod-title'); if (location.hash === '#module-' + m.id && t && t.textContent === m.title) break; } out.n++;
      for (const a of document.querySelectorAll('.syl-see:not([href^="#tutorial-"]), .rd-try-line a')) { out.see++; if (!lab(a)) out.away.push(m.id + ' ' + a.getAttribute('href')); }
      const C = [...document.querySelectorAll('#mod-try .rd-try-t')]; out.cards += C.length; if (!C.length) out.nolab.push(m.id);
      for (const a of C) { if (!lab(a) && !/^#tutorial-/.test(a.getAttribute('href'))) out.away.push(m.id + ' card ' + a.getAttribute('href')); const s = a.parentNode.querySelector('.rd-try-s'); if (s && low(s.textContent) === low(a.textContent)) out.twice.push(m.id + ' ' + a.textContent); }
      const D = [...document.querySelectorAll('.rd-terms dd')].map(x => x.textContent); out.terms += D.length; out.most = Math.max(out.most, ...D.map(x => x.length)); if (new Set(D).size !== D.length) out.same.push(m.id);
      for (const x of document.querySelectorAll('#mod-lesson > .syl-sec')) { const h = x.querySelector('h2'), a = x.querySelector('.syl-see:not([href^="#tutorial-"])'); if (h && a && NONE.indexOf(h.textContent) >= 0) out.wrong.push(h.textContent + ' -> ' + a.textContent); } }
    return out; })()`);
  ok(every.n > 100 && !every.away.length && every.see > 100 && every.cards > 200, 'every lesson (' + every.n + '): each "Try it" link and card opens a lab', { n: every.n, see: every.see, cards: every.cards, away: every.away.slice(0, 5) });
  ok(!every.wrong.length && !every.twice.length, 'no wrong link under the headings that had one, no card that repeats its title', { wrong: every.wrong, twice: every.twice.slice(0, 5) });
  ok(every.terms > 100 && !every.same.length && every.most <= 200, 'the terms (' + every.terms + '): one a sentence, 200 characters at most', { same: every.same, most: every.most });
  const sym = await J("BL.syllabus.termsOf('<p>The <b>k<sub>Q</sub></b> is the factor that corrects for the beam quality of the user.</p><p>A <b>half-value layer</b> is the thickness that halves the air kerma rate of a beam.</p><p>Here <b>half-value layer</b> means the thickness that halves the air kerma rate. <b>n</b> = 3 is a number and no term at all here.</p><p><b>Copper</b>, before use, is cleaned with care by the user.</p>').map(t => [t.t, t.html])");
  ok(JSON.stringify(sym) === JSON.stringify([['k Q', 'k<sub>Q</sub>'], ['half-value layer', 'Half-value layer']]), 'a term is the subject of a sentence that defines it; a symbol keeps its case', sym);
  await go('tutorial-attenlead', 600);
  const tu = await J("(() => { const a = document.querySelector('#tut-page .rd-title').getBoundingClientRect().left, b = document.querySelector('#tut-page .rd-body').getBoundingClientRect().left; return [a, b, document.querySelector('#tut-page .wb-eyebrow').getBoundingClientRect().left, document.querySelector('#tut-page .rd-lead').getBoundingClientRect().left]; })()");
  ok(tu.every(x => Math.abs(x - tu[1]) <= 1), 'a tutorial: the line above the title, the title and the lead start where the text does', tu);
  await go(L, 500);

  // ---- 9. the thin neutral bars ----
  const bars = await J(`(() => { const host = document.querySelector('#mod-lesson'), v = (el, p) => getComputedStyle(el)[p], tok = t => { const x = document.createElement('i'); x.style.color = 'var(' + t + ')'; host.appendChild(x); const c = getComputedStyle(x).color; x.remove(); return c; };
    const a = BL.pg.bars([{ label: 'Area one', value: 1, text: '12 of 12' }, { label: 'Area two', value: 0.5, text: '6 of 12' }, { label: 'Area three', value: 0, text: '0' }], { tone: 'neutral', thin: true }), b = BL.pg.bars([{ label: 'A', value: 0.3, text: '3' }]); host.appendChild(a); host.appendChild(b);
    const tr = [...a.querySelectorAll('.hb-track')], num = [...a.querySelectorAll('.hb-n')], R = document.createRange(); R.selectNodeContents(num[0]);
    const out = { h: tr.map(x => x.offsetHeight), full: tr[0].firstChild.offsetWidth === tr[0].clientWidth, half: tr[1].firstChild.offsetWidth / tr[1].clientWidth, none: tr[2].firstChild.offsetWidth, fill: v(tr[0].firstChild, 'backgroundColor') === tok('--ink-3'), track: v(tr[0], 'backgroundColor') === tok('--line'), alpha: v(tr[0].firstChild, 'opacity'), num: num.map(x => x.offsetWidth), text: R.getBoundingClientRect().width, w: tr.map(x => x.offsetWidth), plain: b.querySelector('.hb-track').offsetHeight, plainFill: v(b.querySelector('i'), 'backgroundColor') === tok('--s1') };
    a.remove(); b.remove(); return out; })()`);
  ok(bars.h.every(x => x === 8) && bars.fill && bars.track && bars.alpha === '1', 'neutral and thin: --ink-3 on an 8 px track of --line', bars);
  ok(bars.full && Math.abs(bars.half - 0.5) < 0.02 && bars.none === 0, 'a full bar fills its track, a half one half of it', bars);
  ok(bars.num.every(x => Math.abs(x - bars.text) <= 1.5) && new Set(bars.w).size === 1, 'the numbers\' column is as wide as the longest number, and every track starts and ends together', bars);
  ok(bars.plain === 12 && bars.plainFill, 'without the options a bar is as before');
  // Compact tutorials expose the full step names. Selecting an option alone
  // should never move the user, and jumping to the end cannot award credit.
  await size(320, 640); await go('tutorial-attenlead', 600);
  await S.eval("document.getElementById('tut-step-choice').focus(); true");
  await key('ArrowDown');
  const picker = await J(`(() => {
    const p = document.getElementById('tut-step-choice'), heading = document.getElementById('tut-step-title');
    const current = document.getElementById('tut-rail-0').getAttribute('aria-current') === 'step';
    return { visible: p.getBoundingClientRect().height >= 24, names: Array.from(p.options, o => o.text),
      held: p.value === '1' && current && heading.isConnected && document.activeElement === p, count: document.querySelectorAll('#tut-page .tut-rail button').length };
  })()`);
  ok(picker.visible && picker.held && picker.names.length === picker.count && picker.names.every(x => x.length > 4),
    'compact tutorial: every step has a name, and browsing the options keeps the current step', picker);
  await key('Tab'); await key('Enter'); await sleep(350);
  ok(await S.eval("document.getElementById('tut-step-choice').value === '1' && document.activeElement.id === 'tut-step-title' && document.getElementById('tut-rail-1').getAttribute('aria-current') === 'step'"),
    'Go opens the selected step, synchronises the outline and focuses its heading');
  await S.eval("(() => { const p = document.getElementById('tut-step-choice'); p.selectedIndex = p.options.length - 1; document.getElementById('tut-step-go').click(); return true; })()");
  await sleep(300);
  ok(await S.eval("!!document.getElementById('tut-wrapup') && !document.getElementById('tut-done-mark')"),
    'jumping to the reading without answering the questions does not complete a tutorial');
  await go('questions-dash', 600);
  await S.eval("document.getElementById('quiz-dash-rules-summary').focus(); true"); await key('Enter'); await sleep(200);
  ok(await S.eval("document.getElementById('quiz-dash-rules').open && document.getElementById('quiz-dash-rule').textContent === BL.syllabus.progressRule"),
    'the compact record keeps the full progress rule available by keyboard');
  const errs = S.errors().filter(e => !/favicon/.test(e)); ok(!errs.length, 'no error was logged', errs.slice(0, 3));
} finally { await S.close(); }
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
