// The figures of the lessons (src/mods/figures.js, src/content/f_*.js, src/styles/71-figures.css):
//   node tools/t_v4_figures.mjs [--page <built page or URL>] [--only <regex on the lesson's id>] [--data] [--shots <folder>] [--with <file>] [--places]
// Part 1, in the stand-in page of tools/dom.mjs, every figure:
//   - its lesson is there and is not replaced by another, and exactly one section has the title it names;
//   - it can be made: every value of its curves and pictures is a finite number, the points picked out lie inside the plot, it takes less
//     than 400 ms of the processor (ten times the time wanted, since other programs may share it);
//   - the caption is one to three sentences and ends with a full stop; the words hold numbers of the program and nothing undefined;
//   - the way into the lab leads to a page, and to a set-up that is there;
//   - a drawing for a plate 300 px and 690 px wide keeps its lettering inside;
//   - the paragraph it stands after begins as tools/v4_figure_places.json says and does not end with a colon (--places writes that file anew).
// Part 2, in a real browser (Edge or Chrome; left out with --data), at 1440 x 900 and 375 x 812: each lesson shows its figures in order,
//   numbered from 1; each plate is filled and as wide as the text; no lettering is cut by the plate or lies on other lettering; nothing is
//   wider than the window; leaving the lesson ends its charts. The wall of all figures (Library, Figures) has a plate for each: those in
//   view are filled, one far away is given back, the search and the area narrow it, and a plate opens its lesson at the figure. --shots writes a picture of each figure (<lesson>-<n>__<W>x<H>.png).
// Expected output: one line per failure, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1). Without a browser part 2
// is left out. --with <file> tests the figures of a file that is not in src/content yet, and only those (part 1 alone). Time: a few seconds, and about 3 s a figure in the browser.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boot } from './dom.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const PAGE = String(flag('page', join(HERE, '..', 'beamline-lab.html'))), ONLY = flag('only', null) ? new RegExp(String(flag('only'))) : null, SHOTS = flag('shots', null) ? resolve(String(flag('shots'))) : null;
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); } return !!c; };

// ---------------------------------------------------------------- part 1: the data of every figure
const own = Object.getOwnPropertyDescriptors(globalThis);      // the stand-in page brings an Event, timers and more of its own: part 2 needs the real ones
const realErr = console.error; console.error = () => {};
boot({ mods: 'all', content: 'all', start: false, quiet: true });
console.error = realErr;
const BL = globalThis.BL, FIG = BL.figures, F = FIG.tools, M = Object.values(BL.MODULES), WITH = flag('with', null), old = WITH ? FIG.all().length : 0;
if (WITH) (0, eval)(readFileSync(resolve(String(WITH)), 'utf8'));
const all = FIG.all().slice(old).filter(f => !ONLY || ONLY.test(f.lesson));
const finite = pts => pts.every(p => p.every(v => isFinite(v)));
const goodRoute = r => {
  const m = /^([a-z0-9]+)(?:-(.+))?$/i.exec(String(r)); if (!m || !(BL.views[m[1]] || BL.sections(undefined, true).some(s => s.id === m[1]))) return false;
  if (!m[2]) return true;
  if (m[1] === 'module') return M.some(x => x.id === m[2]);
  if (m[1] === 'tutorial') return (BL.TUTORIALS || []).some(t => t.id === m[2]);
  return (BL.PRESETS[m[1]] || []).some(p => String(p.id) === m[2]) || (BL.mrphys && m[1] === 'mrphys' && BL.mrphys.parts().some(p => m[2] === p.id || m[2].indexOf(p.id + '-') === 0));
};
// the paragraphs of a section as the page makes them; a figure stands after number `after`. tools/v4_figure_places.json keeps how that paragraph
// begins, so a figure that has moved because a lesson was rewritten is found here and not by a reader
const PLACES = join(HERE, 'v4_figure_places.json'), places = {}, known = !WITH && existsSync(PLACES) ? JSON.parse(readFileSync(PLACES, 'utf8')) : null;
const blocks = html => {
  const L = [], re = /<(\/?)([a-z][a-z0-9]*)\b[^>]*?(\/?)>/gi, src = BL.syllabus.splitLongHtml(html); let depth = 0, from = 0, m;
  while ((m = re.exec(src))) {
    if (/^(br|sub|sup|b|i|em|strong|span|a|code|img|hr)$/i.test(m[2])) continue;
    if (m[1]) { if (--depth === 0) L.push(FIG.plain(src.slice(from, re.lastIndex))); } else if (!m[3]) { if (!depth) from = m.index; depth++; }
  }
  return L.length ? L : [FIG.plain(src)];     // a section of one bare text is one paragraph
};
let slow = [], charted = null;
for (const f of all) {
  const who = f.lesson + ' / ' + FIG.plain(f.section), mod = M.find(m => m.id === f.lesson);
  if (!ok(mod && !mod.supersededBy, who + ': its lesson is there and is the one in use', mod ? 'replaced by ' + mod.supersededBy : 'no such lesson')) continue;
  const secs = (mod.lesson || []).filter(s => FIG.plain(s[0]) === FIG.plain(f.section));
  ok(secs.length === 1, who + ': one section has this title', secs.length + ' found; the titles are: ' + (mod.lesson || []).map(s => FIG.plain(s[0])).join(' | '));
  if (secs.length === 1) {
    const n1 = f.after === undefined ? 1 : f.after, B = blocks(secs[0][1]), at = B[n1 - 1], next = B[n1], key = f.lesson + ' / ' + FIG.plain(f.section) + ' / ' + (f.n || all.filter(q => q.lesson === f.lesson && q.section === f.section).indexOf(f) + 1);
    if (ok(at !== undefined, who + ': its paragraph is there', 'after ' + n1 + ' of ' + B.length)) {
      places[key] = at.slice(0, 48);
      ok(!/:$/.test(at) || n1 === B.length, who + ': it does not part a sentence from what it announces', at.slice(-60) + ' | ' + String(next).slice(0, 40));
      if (known && !flag('places', null)) ok(known[key] === places[key], who + ': the paragraph before it still begins as it did (look at the page; if the place is right: --places)', { was: known[key], is: places[key] });
    }
  }
  const cap = FIG.plain(f.caption), sents = cap.split(/[.](?:\s|$)/).filter(Boolean).length;
  ok(/\.$/.test(cap) && sents <= 3 && cap.length <= 340, who + ': the caption is one to three sentences', cap);
  ok(!f.lab || goodRoute(f.lab), who + ': the way into the lab is there', f.lab);
  let d = null; const t0 = process.cpuUsage();
  try { d = f.draw(F); } catch (e) { ok(false, who + ': it can be made', e && e.message); continue; }
  const t1 = process.cpuUsage(t0), ms = (t1.user + t1.system) / 1000; slow.push([ms, who]);
  ok(ms < 400, who + ': it is made at once', Math.round(ms) + ' ms');
  const kinds = [d.chart, d.pictures, d.svg].filter(Boolean).length; ok(kinds === 1, who + ': one kind of picture', kinds);
  if (d.chart) charted = charted || f.lesson;
  if (d.chart) for (const s of [].concat(d.chart)) {
    ok(s.series && s.series.length && s.series.every(q => q.pts && q.pts.length > 0 && finite(q.pts)), who + ': every value of the curves is a number');
    ok(s.x && s.y && (s.x.label || s.x.name) && (s.y.label || s.y.name), who + ': both axes have a name');
    ok(s.series.length < 2 || s.series.every(q => q.name), who + ': two or more curves are named');
    const xs = s.series.flatMap(q => q.pts.map(p => p[0])), lo = s.x.min !== undefined ? s.x.min : Math.min(...xs), hi = s.x.max !== undefined ? s.x.max : Math.max(...xs);
    ok((s.rings || []).every(q => s.series[q.s || 0] && q.x >= lo && q.x <= hi && isFinite(F.at(s.series[q.s || 0].pts, q.x)) && (q.value || q.text)), who + ': the points picked out are on their curves', s.rings);
    if (s.y.log) ok(s.series.some(q => q.pts.some(p => p[1] > 0)), who + ': a logarithmic axis has values above zero');
  }
  if (d.pictures) ok(d.pictures.length <= 4 && d.pictures.every(p => p.title && p.data && p.data.length === p.w * p.h && p.hi > p.lo && Array.from(p.data).every(v => isFinite(v))), who + ': every picture is whole');
  if (d.svg) for (const w of [300, 690]) {
    const v = d.svg(w, 1); ok(v && v.h >= 80 && v.h <= 460 && !/NaN|undefined|Infinity/.test(v.body), who + ': the drawing ' + w + ' px wide is whole', v && v.h);
    const xs = [...String(v && v.body).matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)"/g)].map(q => [+q[1], +q[2]]);
    const out = q => !(q[0] >= 0 && q[0] <= w && q[1] >= 11 && q[1] <= v.h - 2); ok(!xs.some(out), who + ': the lettering ' + w + ' px wide stands inside', xs.filter(out));
  }
  ok(d.words && /class="num"/.test(d.words) && !/NaN|undefined|Infinity|–<\/span>/.test(d.words), who + ': the words hold numbers, all of them known', FIG.plain(d.words || ''));
}
slow = slow.sort((a, b) => b[0] - a[0]).slice(0, 3);
console.log('note: ' + all.length + ' figures in ' + new Set(all.map(f => f.lesson)).size + ' lessons' + (slow.length ? '; the slowest: ' + slow.map(s => s[1] + ' ' + Math.round(s[0]) + ' ms').join(', ') : ''));

if (flag('places', null) && !WITH && !ONLY) { writeFileSync(PLACES, JSON.stringify(places, null, 1) + '\n'); console.log('note: ' + Object.keys(places).length + ' places written'); }

// ---------------------------------------------------------------- part 2: on the page
for (const k of Reflect.ownKeys(globalThis)) { const d = Object.getOwnPropertyDescriptor(globalThis, k); if (d.configurable && own[k] && (d.value !== own[k].value || d.get !== own[k].get)) Object.defineProperty(globalThis, k, own[k]); }
let B = null;
if (!flag('data', false) && !WITH) {
  try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
  if (!B) console.log('note: no Edge or Chrome found, so the figures are not looked at');
  else if (!/^https?:/i.test(PAGE) && !existsSync(resolve(PAGE))) { console.log('note: no built page at ' + PAGE + ' (run node build.mjs)'); B = null; }
}
if (B && all.length) {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const sleep = ms => new Promise(r => setTimeout(r, ms)), S = await B.launch({ width: 1440, height: 900 });
  const J = async e => { const t = await S.eval('(async () => JSON.stringify(await (' + e + ')))()'); return t === undefined ? undefined : JSON.parse(t); };
  // what is wrong with one figure, read on the page
  const LOOK = `(id => { const g = document.getElementById(id), out = [], R = e => e.getBoundingClientRect(), p = R(g.querySelector('.lf-plate')), prose = R(g.parentNode);
    if (Math.abs(p.width - prose.width) > 2) out.push('the plate is ' + Math.round(p.width) + ' px wide, the text ' + Math.round(prose.width));
    if (p.height < 100) out.push('the plate is ' + Math.round(p.height) + ' px high');
    for (const el of g.querySelectorAll('.lf-chart')) { const c = el.blFigure; if (!c || !c.geo || !c.geo.ok) out.push('a chart is not drawn'); if (el.classList.contains('is-tagged') && (el.blUnnamed || []).length) out.push('without a name: ' + el.blUnnamed.join(', ')); }
    for (const c of g.querySelectorAll('.lf-pic canvas')) if (R(c).width < 90) out.push('a picture is ' + Math.round(R(c).width) + ' px wide');
    const t = [...g.querySelectorAll('.lf-svg text')].map(e => ({ s: e.textContent, b: R(e) })).filter(x => x.b.width > 0);
    for (const x of t) if (x.b.left < p.left + 2 || x.b.right > p.right - 2 || x.b.top < p.top || x.b.bottom > p.bottom) out.push('cut by the plate: ' + x.s);
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const a = t[i].b, b = t[j].b; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) out.push('on one another: ' + t[i].s + ' | ' + t[j].s); }
    for (const e of g.querySelectorAll('.lf-foot, .lf-words, .lf-pic-t, .lf-pic-n, .btn')) if (e.scrollWidth > e.clientWidth + 1) out.push('text is cut: ' + e.textContent.slice(0, 40));
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('the page is wider than the window');
    return out; })`;
  try {
    for (const [W, H] of [[1440, 900], [375, 812]]) {
      await S.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 768 });
      await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
      await S.open(PAGE, 'about');
      await S.eval("(() => { BL.store.reset(); BL.store.set('tourDone', true); BL.store.set('roleSkip', true); BL.store.set('navAll', true); BL.setRole('romp', true); BL.store.set('theme', 'dark'); return true; })()");
      await S.open(PAGE, 'about'); await sleep(500);
      for (const id of [...new Set(all.map(f => f.lesson))]) {
        const want = all.filter(f => f.lesson === id).length; await S.eval("(() => { BL.go('module-" + id + "'); return true; })()"); await sleep(500);
        const ids = await J("[...document.querySelectorAll('.lf')].map(e => e.id)");
        ok(ids.length === want && ids.every((x, i) => x === 'fig-' + id + '-' + (i + 1)), W + ' x ' + H + ', ' + id + ': its ' + want + ' figures stand in order', ids);
        for (const g of ids) {
          await S.eval("(() => { document.getElementById('" + g + "').scrollIntoView({ block: 'center', behavior: 'instant' }); return true; })()"); await sleep(250);
          const wrong = await J(LOOK + "('" + g + "')"); ok(!wrong.length, W + ' x ' + H + ', ' + g + ': the figure is whole', wrong);
          if (SHOTS) {
            const b = await J("(e => { const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; })(document.getElementById('" + g + "'))");
            const r = await S.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: Math.max(0, b.x - 8), y: Math.max(0, b.y - 8), width: b.w + 16, height: b.h + 16, scale: 1 } });
            writeFileSync(join(SHOTS, g.replace(/^fig-/, '') + '__' + W + 'x' + H + '.png'), Buffer.from(r.data, 'base64'));
          }
        }
      }
      // leaving a lesson ends its charts
      if (charted) {
        await S.eval("(() => { BL.go('module-" + charted + "'); return true; })()"); await sleep(400);
        const dead = await J("(async () => { const c = [...document.querySelectorAll('.lf-chart')].map(e => e.blFigure); BL.go('about'); await new Promise(r => setTimeout(r, 300)); return c.map(x => !!x.dead); })()");
        ok(dead.length && dead.every(Boolean), W + ' x ' + H + ': leaving the lesson ends its charts', dead);
      }
      // the wall of all figures
      if (!ONLY) {
        const at = W + ' x ' + H + ', the wall: ', go = r => S.eval("(() => { BL.go('" + r + "'); return true; })()");
        const full = () => J("(async () => { const t0 = performance.now(); let open; do { await new Promise(r => setTimeout(r, 100)); open = [...document.querySelectorAll('.lf-tile')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && !e.querySelector('.lf-tile-p').firstElementChild; }).length; } while (open && performance.now() - t0 < 12000); return open; })()");
        await go('library-figures'); await sleep(600);
        const tiles = await J("[...document.querySelectorAll('.lf-tile')].map(e => e.getAttribute('href') + '|' + e.querySelector('.lf-tile-t').textContent)");
        ok(tiles.length === all.length, at + 'every figure has its plate', tiles.length + ' of ' + all.length);
        ok(await full() === 0, at + 'every plate in view is filled');
        ok(await J("document.documentElement.scrollWidth <= innerWidth + 1"), at + 'nothing is wider than the window');
        await S.eval("(() => { window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); return true; })()"); await sleep(600);
        ok(await full() === 0, at + 'and so they are at the end of the page');
        ok(await J("!document.querySelector('.lf-tile .lf-tile-p').firstElementChild"), at + 'a plate far away is given back');
        const find = (q, a) => J("(async () => { const i = document.getElementById('fig-search'); i.value = " + JSON.stringify(q) + "; i.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 200)); return { n: document.querySelectorAll('.lf-tile').length, says: document.getElementById('fig-count').textContent, all: !!document.getElementById('fig-all') }; })()");
        const some = await find('oxygen'), none = await find('zzqx');
        ok(some.n > 0 && some.n < all.length && some.says.indexOf(some.n + ' of ' + all.length) === 0, at + 'a word narrows it', some);
        ok(none.n === 0 && none.all, at + 'a word that is nowhere leaves a way back', none);
        await S.eval("(() => { document.getElementById('fig-all').click(); return true; })()"); await sleep(300);
        ok(await J("document.querySelectorAll('.lf-tile').length") === all.length, at + 'and the way back shows all of them');
        const k = Math.floor(tiles.length / 2), which = await J("(async () => { const t = document.querySelectorAll('.lf-tile')[" + k + "], c = t.getAttribute('href') + '|' + t.querySelector('.lf-tile-t').textContent; t.click(); await new Promise(r => setTimeout(r, 1500)); const f = document.activeElement, r = f.getBoundingClientRect(), sec = f.closest('.syl-sec'), hd = sec && sec.querySelector('h2, h3'); return { c: c, now: location.hash + '|' + (hd ? hd.textContent.trim() : ''), id: f.id, seen: r.top < innerHeight - 80 && r.bottom > 80 }; })()");
        ok(/^fig-/.test(which.id) && which.seen && which.now.indexOf(which.c.split('|')[0]) === 0, at + 'a plate opens its lesson at the figure', which);
      }
    }
    const errs = S.errors().filter(e => !/favicon/i.test(e)); ok(!errs.length, 'no error on the pages', errs.slice(0, 5));
  } finally { await S.close(); }
}
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
