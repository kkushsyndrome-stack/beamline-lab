// Home, the launch pad (src/syllabus.js and src/styles/45-home.css; SPEC section 4 "Home"):
//   node tools/t_v4_home.mjs [--page <built page or URL>]
// In a real browser (Edge or Chrome through tools/browser.mjs; the built page ../beamline-lab.html by default):
//   - the kept ids of SPEC section 4 in their states (returning with a run, a new trainee, the chooser, a pathway still being written);
//   - the lit window with a stored last run (a synthetic water-tank depth dose, test numbers, not a model's): the plate's canvas is
//     drawn and named by the result sentence, the read-outs are mono with their units and equal the stored ones character for
//     character, the caption gives section, set-up and day, and "Open this set-up" opens tank-pdd6;
//   - with no run, the first figure of the lesson that comes next, whole inside the window and named; a lesson without a figure shows a
//     glyph at 148 px with a 2.5 px line; a lesson under way gives "Carry on reading: <lesson>" and the heading held in readAt;
//   - the trail: three stops on one line, nodes that differ by shape (also in greyscale and forced colours), names that begin Done,
//     Now and Then, across the card at 1440 x 900 and 1024 x 768, down it at 375 x 812;
//   - the newcomer: the chooser is the hero and the only action (no primary button), route role puts the focus on "Choose your
//     pathway", the pathway rows are in the first view at 375 x 812, the first-hour trail after choosing, and the first mission
//     (the water tank's behind a constant that is off, so the 3.0.2 suggestion);
//   - 1440 x 900: hero, progress and labs in the first view with one primary button; the labs start with the Continue target, then
//     the water tank, never the bench first; 1920 x 1080: a 1280 px page, centred, no line over 72ch;
//   - zeros are quiet for a new trainee (no "0%" at display size); 375 x 812: Start across the card in the first view, the labs two
//     a row; 320 x 640: nothing wider than the window; WCAG text spacing: the search hint and the trail are not cut;
//   - text equivalents and shapes of the squares and the trail, the hero a section with a heading, the Tab order the order seen;
//   - one next step, said once: a new trainee's first lesson is the one the shell's Continue row names; Continue never repeats the
//     hero's lesson; the Then stop names its lab as the sidebar does; "Syllabus done" never says "Not started" once a lesson is begun;
//     a new trainee's areas sit under a closed disclosure; the chooser rows are named "… physics ROMP" and described by their
//     frameworks, the eyebrow says "Step 1 of 3" or "Your pathway"; at 375 x 812 with touch the small targets are 36 px; at 150 %
//     text the curve fills the plate;
//   - the curve draws in once in --t-draw (at once under reduced motion), and coming back to home takes under 80 ms.
// Expected output: one line per failure, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1). Without Edge or
// Chrome, or without a built page, it says so and exits 0. Time: about a minute.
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
const isUrl = /^https?:/i.test(PAGE);
if (!B) { console.log('note: no Edge or Chrome found, so the checks are skipped'); process.exit(0); }
if (!isUrl && !existsSync(resolve(PAGE))) { console.log('note: no built page at ' + PAGE + ' (run node build.mjs), so the checks are skipped'); process.exit(0); }

const DAY = 86400000;
// the states (test values written to the store before the page loads)
const BASE = "BL.store.reset(); BL.store.set('tourDone', true);";
const ROMP = BASE + " BL.store.set('roleSkip', true); BL.setRole('romp', false);";
const LASTRUN_OBJ = "{ id: 'tank', setup: 'pdd6', title: 'Water tank · 6 MV depth dose', when: Date.now() - " + DAY + ", lead: [{ label: 'Maximum at', value: '1.5', unit: 'cm' }, { label: 'At 10 cm', value: '68.2', unit: '%' }, { label: 'Ratio', value: '0.66', unit: '' }], x: { label: 'Depth', unit: 'cm' }, y: { label: 'Dose', unit: '%' }, series: [{ name: 'Measured', dash: false, pts: (() => { const pts = []; for (let i = 0; i < 64; i++) { const d = i * 0.5; pts.push([d, d < 1.5 ? 40 + 40 * d : 100 * Math.exp(-0.045 * (d - 1.5))]); } return pts; })() }] }";
const LASTRUN = " BL.store.set('lastRun', " + LASTRUN_OBJ + ");";
// a trainee under way: a lesson opened (photons, stopped at its second section), visits (mu last, so Continue is the monitor units), pins
const UNDERWAY = " (() => { const now = Date.now(), D = " + DAY + ", d = {}; for (const k of [0, 1, 2]) d[BL.activity.day(now - k * D)] = 2; BL.store.set('activity', { d: d, best: 3 });" +
  " BL.store.set('visits', [{ r: 'mu', t: now - 3600000, d: 60000 }, { r: 'tank-pdd6', t: now - D, d: 60000 }, { r: 'module-photons', t: now - 2 * D, d: 60000 }]);" +
  " BL.store.set('pins', ['tank', 'data']); BL.store.set('modules', { photons: { read: true, t: now - 2 * D } }); BL.store.set('readAt', { photons: 'syl-sec-1' }); })();";

const S = await B.launch({ width: 1440, height: 900 });
const size = async (w, h, o = {}) => {
  await S.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
  await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: o.theme || 'dark' }, { name: 'prefers-reduced-motion', value: o.motion || 'reduce' }, { name: 'forced-colors', value: o.forced ? 'active' : 'none' }] });
};
const J = async expr => JSON.parse(await S.eval('JSON.stringify(' + expr + ')'));
const fresh = async (setup, route, wait) => {
  await S.eval('(() => { ' + setup + " BL.store.set('theme', 'dark'); BL.store.flush(); return true; })()");
  await S.open(PAGE, route || 'home');
  await S.waitFor("document.getElementById('home-today') && !document.getElementById('boot')", 10000).catch(() => {});
  await sleep(wait || 700);
};
const axName = async sel => {
  const d = await S.send('DOM.getDocument', { depth: 0 }), q = await S.send('DOM.querySelector', { nodeId: d.root.nodeId, selector: sel });
  if (!q.nodeId) return null;
  const ax = await S.send('Accessibility.getPartialAXTree', { nodeId: q.nodeId, fetchRelatives: false });
  const node = (ax.nodes || []).find(x => !x.ignored) || (ax.nodes || [])[0];
  return node ? { name: node.name ? node.name.value : '', description: node.description ? node.description.value : '', role: node.role ? node.role.value : '' } : null;
};
// the shape of a trail node, without its colour: border width, filled or not, a dot, a tick
const NODES = "[...document.querySelectorAll('#home-plan > li')].map(li => { const n = li.querySelector('.node'), s = getComputedStyle(n), a = getComputedStyle(n, '::after');" +
  " const fill = s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent'; return { cls: li.className, k: li.querySelector('.k').textContent, text: li.textContent.trim(), border: parseFloat(s.borderTopWidth) || 0, fill: fill, dot: a.content !== 'none' && a.content !== 'normal' && parseFloat(a.width) > 0, tick: !!n.querySelector('svg'), x: Math.round(li.getBoundingClientRect().left), y: Math.round(li.getBoundingClientRect().top) }; })";
const sig = x => [x.border, x.fill, x.dot, x.tick].join('/');

try {
  await size(1440, 900);
  await S.open(PAGE, 'home'); await sleep(300);
  await S.send('DOM.enable'); await S.send('Accessibility.enable');

  // ---- 2. the lit window draws the stored last run ----
  await fresh(ROMP + UNDERWAY + LASTRUN);
  const lw = await J(`(() => {
    const f = document.getElementById('home-continue-card'), c = f && f.querySelector('canvas'), stored = BL.store.get('lastRun');
    let lit = 0; try { const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data, r0 = d[0], g0 = d[1], b0 = d[2]; for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) > 60) lit++; } catch (e) { lit = -1; }
    const probe = document.createElement('span'); probe.style.fontFamily = 'var(--font-m)'; document.body.appendChild(probe); const mono = getComputedStyle(probe).fontFamily; probe.remove();
    const reads = [...f.querySelectorAll('.lw-read > div')].map(d => ({ label: d.querySelector('dt').textContent, value: d.querySelector('dd .num').textContent, unit: d.querySelector('dd .unit') ? d.querySelector('dd .unit').textContent : '', mono: getComputedStyle(d.querySelector('dd .num')).fontFamily === mono, umono: d.querySelector('dd .unit') ? getComputedStyle(d.querySelector('dd .unit')).fontFamily === mono : true }));
    return { has: !!c, role: c && c.getAttribute('role'), label: c && c.getAttribute('aria-label'), tab: c ? c.tabIndex : 0, lit: lit, reads: reads, stored: stored.lead, cap: f.querySelector('figcaption').textContent, href: (f.querySelector('#home-lw-open') || {}).getAttribute ? f.querySelector('#home-lw-open').getAttribute('href') : '', link: (f.querySelector('#home-lw-open') || {}).textContent || '', h: Math.round(f.getBoundingClientRect().height) };
  })()`);
  ok(lw.has && lw.role === 'img' && lw.tab < 0 && lw.lit > 50, 'the lit window draws the stored curve on a plate chart (a canvas with role img, not a Tab stop, not blank)', { role: lw.role, tab: lw.tab, lit: lw.lit });
  const sentence = 'Your last run, Water tank · 6 MV depth dose: Maximum at 1.5\u00a0cm, At 10 cm 68.2\u00a0%, Ratio 0.66.';
  ok(lw.label === sentence, 'the canvas is named by the result sentence, its values as stored', lw.label);
  ok(lw.reads.length === 3 && lw.reads.every((r, i) => r.label === lw.stored[i].label && r.value === lw.stored[i].value && r.unit === lw.stored[i].unit && r.mono && r.umono), 'the three read-outs equal the stored ones character for character, in mono with their units', lw.reads);
  ok(/Your last run/.test(lw.cap) && /Water tank · 6 MV depth dose/.test(lw.cap) && /yesterday/.test(lw.cap), 'the caption gives the section, the set-up and the day', lw.cap);
  ok(lw.href === '#tank-pdd6' && /Open this set-up/.test(lw.link) && lw.h >= 248, 'the window is at least 248 px high and "Open this set-up" goes to tank-pdd6', { href: lw.href, h: lw.h });
  await S.eval("document.getElementById('home-lw-open').click(); true"); await sleep(600);
  ok(await J('location.hash') === '#tank-pdd6', '"Open this set-up" opens the tank at its 6 MV depth dose', await J('location.hash'));

  // a run stored with a dashed second curve (the true dose beside the measured one) is drawn as well
  await fresh(ROMP + UNDERWAY + " BL.store.set('lastRun', (() => { const r = " + LASTRUN_OBJ + "; r.series.push({ name: 'True dose', dash: true, pts: r.series[0].pts.map(p => [p[0], p[1] * 0.9]) }); return r; })());");
  const dl = await J("(() => { const f = document.getElementById('home-continue-card'); return { canvas: !!(f && f.querySelector('.lw-chart canvas')), names: BL.store.get('lastRun').series.map(s => s.name + ' ' + s.dash) }; })()");
  ok(dl.canvas, 'the lit window draws a stored run whose second curve is dashed', dl);

  // ---- 1. the kept ids, in the returning state ----
  await fresh(ROMP + UNDERWAY + LASTRUN);
  const KEPT = ['today', 'plan', 'start', 'continue', 'continue-card', 'recent', 'featured', 'streak', 'tiles', 'milestones', 'rings', 'syllabus', 'areas', 'note', 'lead', 'search', 'expand', 'progress', 'progress-rule'];
  const kept = await J('(' + JSON.stringify(KEPT) + ').filter(k => !document.getElementById("home-" + k))');
  ok(kept.length === 0, 'a returning trainee: every kept id of SPEC section 4 is on the page', kept);
  const info = await J(`(() => { const t = id => (document.getElementById(id) || {}).textContent || '';
    return { tiles: t('home-tiles'), rule: t('home-progress-rule'), ms: t('home-milestones'), rings: document.querySelectorAll('#home-rings .home-ring').length, areas: BL.syllabus.byArea(BL.syllabus.visible(), 'teap').length,
      recent: t('home-recent'), cont: t('home-continue'), start: t('home-start'), lead: t('home-lead'), streak: (document.getElementById('home-streak') || {}).getAttribute ? document.getElementById('home-streak').getAttribute('aria-label') : '', syl: (document.querySelector('#home-syllabus .pg-sec-h') || {}).textContent || '' }; })()`);
  ok(/Questions attempted \(your pathway\)\s*\d+ \/ \d+/.test(info.tiles) && /Questions secure \(your pathway\)\s*\d+ \/ \d+/.test(info.tiles) && /Mission stars\s*\d+ \/ \d+/.test(info.tiles), 'the read-outs hold what 3.0.2 held: attempted, secure and mission stars, each "n / m"', info.tiles);
  ok(/scroll to its end/.test(info.rule) && /latest answer/.test(info.rule) && /Milestones · \d+ of 12/.test(info.ms) && /Next milestone/.test(info.ms), 'the progress rule and the milestones (reached and next) are kept', info.ms);
  ok(info.rings === info.areas && /Streak: \d+ days? in a row; best \d+/.test(info.streak), 'a row a syllabus area in #home-rings and the streak in words', { rings: info.rings, areas: info.areas, streak: info.streak });
  ok(/Monitor units|Water tank|Reference dosimetry/.test(info.recent) && /^(Continue|Next): /.test(info.cont) && /\d+ lessons in the ROMP pathway, in \d+ areas/.test(info.syl), 'Recent, Continue and the syllabus count are kept', { recent: info.recent.slice(0, 60), cont: info.cont, syl: info.syl.slice(0, 60) });

  // ---- 3. no run: the lesson's own figure, or a glyph at 148 px; a lesson under way: "Carry on reading" and the heading in readAt ----
  await fresh(ROMP + UNDERWAY);
  const nr = await J(`(() => { const m = BL.syllabus.all().find(x => x.id === 'photons'), sec = m && Array.isArray(m.lesson[1]) ? String(m.lesson[1][0]).replace(/<[^>]*>/g, '') : '';
    return { h2: document.getElementById('home-today-title').textContent, at: (document.getElementById('home-today-at') || {}).textContent || '', title: m ? m.title : '', sec: sec, n: m ? m.lesson.length : 0 }; })()`);
  ok(nr.h2 === 'Carry on reading: ' + nr.title, 'a lesson under way: the h2 reads "Carry on reading: <lesson>"', nr.h2);
  ok(nr.sec && nr.at === 'You stopped at ' + nr.sec + ', section 2 of ' + nr.n + '.', 'the line under it names the heading held in readAt', nr.at);
  const under = id => UNDERWAY.split('photons').join(id);
  const drawn = await J("BL.syllabus.visible().map(m => m.id).filter(id => BL.figures.of(id).length)"), bare = await J("BL.syllabus.visible().map(m => m.id).filter(id => !BL.figures.of(id).length)");
  for (const id of drawn.slice(0, 1).concat(drawn.slice(-1)).filter((x, i, a) => a.indexOf(x) === i)) for (const [w, h] of [[1440, 900], [375, 812]]) {
    await size(w, h); await fresh(ROMP + under(id)); await S.waitFor("document.querySelector('#home-continue-card .lf-cover canvas, #home-continue-card .lf-cover svg')", 6000).catch(() => {});
    const c = await J(`(() => { const p = document.querySelector('#home-continue-card .lw-plot'), n = p && [...p.querySelectorAll('.lf-cover canvas, .lf-cover .lf-svg > svg')]; if (!n || !n.length) return null;
      const b = p.getBoundingClientRect(), r = n.map(x => x.getBoundingClientRect()), secs = BL.syllabus.all().find(x => x.id === '${id}').lesson.map(s => BL.figures.plain(s[0]));
      return { inside: r.every(k => k.width > 60 && k.height > 60 && k.left >= b.left - 1 && k.right <= b.right + 1 && k.top >= b.top - 1 && k.bottom <= b.bottom + 1), named: n.every(x => x.getAttribute('role') === 'img' && (x.getAttribute('aria-label') || '').length > 5),
        cap: document.querySelector('#home-lw-cap b').textContent, sec: secs.indexOf(document.getElementById('home-lw-sub').textContent) >= 0, box: [Math.round(b.width), Math.round(b.height)], at: r.map(k => [k.left - b.left, k.top - b.top, k.width, k.height].map(Math.round)) }; })()`);
    ok(c && c.inside && c.named && c.sec && c.cap === 'From this lesson', 'at ' + w + ' x ' + h + ' with no stored run the window shows the first figure of the lesson ' + id + ', whole, named and with its section', c);
  }
  await size(1440, 900);
  if (bare.length) {
    await fresh(ROMP + under(bare[0]));
    const g = await J("(() => { const g = document.querySelector('#home-continue-card .lw-plot > svg.gl'), w = g ? g.getBoundingClientRect().width : 0; return { w: Math.round(w), line: g ? +g.getAttribute('stroke-width') * w / 24 : 0 }; })()");
    ok(g.w === 148 && Math.abs(g.line - 2.5) < 0.05, 'a lesson without a figure (' + bare[0] + '): a glyph at 148 px with a 2.5 px line', g);
  }

  // ---- 4. the trail ----
  for (const [w, h] of [[1440, 900], [1024, 768]]) {
    await size(w, h); await fresh(ROMP + UNDERWAY + LASTRUN);
    const t = await J(NODES), line = await J("[...document.querySelectorAll('#home-plan > li')].map(li => { const s = getComputedStyle(li, '::before'); return s.content !== 'none' ? Math.max(parseFloat(s.borderTopWidth) || 0, parseFloat(s.borderLeftWidth) || 0) : 0; })");
    ok(t.length === 3 && t.every(x => x.y === t[0].y) && t[0].x < t[1].x && t[1].x < t[2].x, 'at ' + w + ' x ' + h + ' the trail has three stops across the card', t.map(x => [x.x, x.y]));
    ok(line[0] === 2 && line[1] === 2 && line[2] === 0, 'at ' + w + ' x ' + h + ' the stops are joined by one 2 px line', line);
    ok(t.map(x => x.k).join() === 'Done,Now,Then' && t.every(x => x.text.indexOf(x.k) === 0) && new Set(t.map(sig)).size === 3, 'at ' + w + ' x ' + h + ' the stops read Done, Now, Then and their nodes differ by shape', t.map(sig));
  }
  const names = [];
  for (const sel of ['#home-plan > li:nth-child(1) .home-plan-i', '#home-plan > li:nth-child(2) .home-plan-i', '#home-plan > li:nth-child(3) .home-plan-i']) { const a = await axName(sel); names.push(a ? a.name : ''); }
  ok(/^Done\b/.test(names[0]) && /^Now\b/.test(names[1]) && /^Then\b/.test(names[2]), 'each stop\'s accessible name begins Done, Now or Then', names);
  // greyscale: the shapes are the same without colour; forced colours: the shapes stay
  await S.eval("document.documentElement.style.filter = 'grayscale(1)'; true");
  const grey = await J(NODES); ok(new Set(grey.map(sig)).size === 3, 'in greyscale the three nodes still differ by shape', grey.map(sig));
  await size(1440, 900, { forced: true }); await fresh(ROMP + UNDERWAY + LASTRUN);
  const fc = await J(NODES); ok(fc.length === 3 && new Set(fc.map(sig)).size === 3, 'in forced colours the three nodes still differ by shape', fc.map(sig));
  const fsq = await J("[...document.querySelectorAll('#home-streak .squares i')].map(i => { const s = getComputedStyle(i); return (s.backgroundColor !== 'rgba(0, 0, 0, 0)') + '/' + (parseFloat(s.borderTopWidth) || 0) + '/' + !!i.querySelector('svg'); })");
  ok(new Set(fsq).size >= 2 && fsq.some(x => /^true\/.*\/true$/.test(x)), 'in forced colours a studied day is a filled square with a tick, the others an outline', fsq);
  await size(375, 812); await fresh(ROMP + UNDERWAY + LASTRUN);
  const fold = await J("(() => { const d = document.getElementById('home-plan-fold'); return { open: d.open, line: d.querySelector('summary').textContent }; })()");
  await S.eval("document.getElementById('home-plan-fold').open = true; true"); await sleep(100);
  const v = await J(NODES);
  ok(!fold.open && /^Now: /.test(fold.line) && v.length === 3 && v.every(x => x.x === v[0].x) && v[0].y < v[1].y && v[1].y < v[2].y, 'at 375 x 812 the trail folds to one line, and opened it runs down the card', { fold: fold, xy: v.map(x => [x.x, x.y]) });

  // ---- 5. the newcomer ----
  await size(1440, 900); await fresh(BASE);
  const nc = await J(`(() => { const hero = document.getElementById('home-today'), prim = [...document.querySelectorAll('#view .btn.primary')].filter(b => b.getClientRects().length);
    return { isNew: hero.classList.contains('new'), chooser: !!hero.querySelector('#role-chooser') && !!hero.querySelector('#home-welcome'), rows: [...hero.querySelectorAll('.choose-row')].map(r => r.id), prim: prim.length, start: !!document.getElementById('home-start'),
      h: (document.getElementById('role-title') || {}).textContent, plate: (hero.querySelector('#home-continue-card figcaption') || {}).textContent || '' }; })()`);
  ok(nc.isNew && nc.chooser && nc.rows.join() === 'role-pick-romp,role-pick-dimp,role-pick-hp,role-all' && /Choose your pathway/.test(nc.h), 'an empty store: the hero is the chooser (#home-welcome), a row a pathway and "Show me everything"', nc);
  ok(nc.prim === 0 && !nc.start, 'choosing is the only action: no primary button and no Start on the page', nc.prim);
  ok(/Your first scan/.test(nc.plate) && !/Nothing yet/.test(nc.plate), 'the newcomer\'s plate says what will be drawn there ("Your first scan")', nc.plate);
  await fresh(ROMP, 'home'); await S.eval("BL.go('role'); true"); await sleep(900);
  const foc = await J("(() => { const a = document.activeElement; return { id: a && a.id, chooser: !!document.querySelector('#home-today.new #role-chooser') }; })()");
  ok(foc.chooser && foc.id === 'role-title', 'route role shows the chooser with the focus on "Choose your pathway"', foc);
  await size(375, 812); await fresh(BASE);
  const nc375 = await J(`(() => { const bar = document.getElementById('tabbar'), lim = bar && bar.getClientRects().length ? bar.getBoundingClientRect().top : innerHeight;
    return ['role-pick-romp', 'role-pick-dimp', 'role-pick-hp', 'role-all'].map(k => { const r = document.getElementById(k), b = r.getBoundingClientRect(), g = r.querySelector('.gl-lit').getBoundingClientRect(); return { k: k, bottom: Math.round(b.bottom), lit: Math.round(g.bottom), lim: Math.round(lim) }; }); })()`);
  ok(nc375.every(r => r.bottom <= r.lim && r.lit <= r.lim), 'at 375 x 812 the three pathway rows and "Show me everything", with their drawings, are in the first view', nc375);
  await size(1440, 900); await fresh(BASE);
  await S.eval("document.getElementById('role-pick-romp').click(); true"); await sleep(900);
  const after = await J(`(() => { const li = [...document.querySelectorAll('#home-plan > li > .home-plan-i')].map(l => l.getAttribute('aria-label')); const s = BL.syllabus.suggestMission('romp');
    return { li: li, first: !!document.getElementById('home-first-hour'), tankFirst: BL.syllabus.tankFirst, sug: s ? s.title : '', sugOff: (BL.syllabus.suggestMission('romp', { tankFirst: false }) || {}).id, sugId: s ? s.id : '', on: (BL.syllabus.suggestMission('romp', { tankFirst: true }) || {}).id, hp: (BL.syllabus.suggestMission('hp', { tankFirst: true }) || {}).id }; })()`);
  ok(after.li.length === 3 && /^Done: Pathway chosen: ROMP/.test(after.li[0]) && /^Now: Read: /.test(after.li[1]) && /^Then: /.test(after.li[2]) && after.first, 'after choosing, the first-hour trail: the pathway chosen, a first lesson, then a mission (and the numbered first hour below)', after.li);
  ok(after.tankFirst === false && after.sugId === after.sugOff && after.li[2].indexOf(after.sug) >= 0, 'the tank-first constant is off, so a ROMP trainee\'s first mission is the 3.0.2 suggestion', { sug: after.sug, then: after.li[2] });
  ok(after.on === 'tank-dmax' && after.hp !== 'tank-dmax', 'switched on, the first mission of a pathway with the Beam lab is the water tank\'s "Measure dmax of a 6 MV beam"', { romp: after.on, hp: after.hp });
  // DIMP: the welcome note of a pathway still being written keeps #home-welcome
  await fresh(BASE + " BL.store.set('roleSkip', true); BL.setRole('dimp', false);");
  ok(await J("!!document.querySelector('#home-welcome.callout, #home-welcome[data-role=dimp]') && !document.querySelector('#home-today.new')"), 'DIMP: #home-welcome is the note on the pathway, under a hero with its Start');

  // ---- 6. 1440 x 900: the first view, one primary button, the labs' order ----
  await size(1440, 900); await fresh(ROMP + UNDERWAY + LASTRUN);
  const fv = await J(`(() => { const top = id => Math.round(document.getElementById(id).getBoundingClientRect().top), bottom = id => Math.round(document.getElementById(id).getBoundingClientRect().bottom);
    const prim = [...document.querySelectorAll('#view .btn.primary')].filter(b => b.getClientRects().length);
    const ids = [...document.querySelectorAll('#home-featured .home-tile a[data-sec]')].map(a => a.getAttribute('data-sec'));
    return { hero: bottom('home-today'), prog: top('home-progress'), feat: top('home-featured'), tile: Math.round(document.querySelector('#home-featured .home-tile').getBoundingClientRect().bottom), prim: prim.length, ids: ids, next: BL.launcher ? BL.launcher.next() : null, last: (document.querySelector('#home-featured .home-tile:last-child') || {}).textContent || '' }; })()`);
  ok(fv.hero <= 900 && fv.prog < 900 && fv.feat < 900 && fv.tile <= 900 && fv.prim === 1, 'at 1440 x 900 the hero, the progress column and the first row of labs are in the first view, with one primary button', fv);
  ok(fv.ids[0] === fv.next && fv.ids[1] === 'tank' && fv.ids[0] !== 'bench' && /All labs/.test(fv.last) && /43/.test(fv.last), 'Labs for your pathway: the Continue target first, the water tank second, "All labs, 43" last', { ids: fv.ids, next: fv.next });
  await fresh(ROMP + " BL.store.set('visits', [{ r: 'bench', t: Date.now() - 60000, d: 60000 }]);");
  const fb = await J("[...document.querySelectorAll('#home-featured .home-tile a[data-sec]')].map(a => a.getAttribute('data-sec'))");
  ok(fb[0] !== 'bench' && fb[0] === 'tank' && fb.indexOf('bench') === 1, 'the bench is never first, even as the Continue target (the water tank leads)', fb);

  // ---- 7. 1920 x 1080: a 1280 px page, centred; no line over 72ch ----
  await size(1920, 1080); await fresh(ROMP + UNDERWAY + LASTRUN);
  const wide = await J(`(() => { const w = document.querySelector('.wrap.home'), s = getComputedStyle(w), r = w.getBoundingClientRect(), v = document.getElementById('view').getBoundingClientRect();
    const inner = Math.round(r.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)), cv = document.createElement('canvas').getContext('2d'), long = [];
    for (const el of w.querySelectorAll('*')) { if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || !el.getClientRects().length || el.closest('.sr, [hidden], svg')) continue; const st = getComputedStyle(el); if (st.display === 'inline') continue;
      cv.font = st.fontWeight + ' ' + st.fontSize + ' ' + st.fontFamily; const ch = cv.measureText('0').width, lim = 72 * ch + parseFloat(st.paddingLeft) + parseFloat(st.paddingRight) + 2; if (el.getBoundingClientRect().width > lim && el.textContent.trim().length > 72) long.push((el.id || el.className || el.tagName) + ' ' + Math.round(el.getBoundingClientRect().width) + '>' + Math.round(lim)); }
    return { inner: inner, left: Math.round(r.left - v.left), right: Math.round(v.right - r.right), long: long.slice(0, 6) }; })()`);
  ok(wide.inner === 1280 && Math.abs(wide.left - wide.right) <= 2, 'at 1920 x 1080 the page is 1280 px wide and centred in the view', wide);
  ok(wide.long.length === 0, 'at 1920 x 1080 no line of text is longer than 72ch', wide.long);

  // ---- 8. a new trainee: no 0% at display size; quiet zeros under "Your first lesson starts the count" ----
  await size(1440, 900); await fresh(ROMP);
  const z = await J(`(() => { const css = getComputedStyle(document.documentElement), tl = parseFloat(getComputedStyle(Object.assign(document.body.appendChild(document.createElement('span')), { style: 'font-size: var(--t-l)' })).fontSize);
    const ink3 = (() => { const p = document.body.appendChild(document.createElement('span')); p.style.color = 'var(--ink-3)'; const c = getComputedStyle(p).color; p.remove(); return c; })();
    const big = [...document.querySelectorAll('#view *')].filter(e => e.getClientRects().length && [...e.childNodes].some(n => n.nodeType === 3 && /(^|\\D)0\\s?%/.test(n.textContent)) && parseFloat(getComputedStyle(e).fontSize) > tl + 0.5).map(e => e.id || e.className);
    const zeros = [...document.querySelectorAll('#home-progress .zero, #home-tiles dd .num')].map(e => ({ t: e.textContent, c: getComputedStyle(e).color === ink3, s: Math.abs(parseFloat(getComputedStyle(e).fontSize) - tl) < 0.5 }));
    const lead = document.getElementById('home-first-count'); return { big: big, zeros: zeros, lead: lead ? lead.textContent : '', before: lead ? !!(lead.compareDocumentPosition(document.getElementById('home-tiles')) & 4) : false }; })()`);
  ok(z.big.length === 0, 'a new trainee sees no "0%" at display size', z.big);
  ok(z.lead === 'Your first lesson starts the count' && z.before && z.zeros.length >= 4 && z.zeros.every(x => x.c && x.s), 'the zeros are quiet (--ink-3 at --t-l) under "Your first lesson starts the count"', z);

  // ---- 9. small windows, text spacing ----
  await size(375, 812); await fresh(ROMP + UNDERWAY + LASTRUN);
  const sm = await J(`(() => { const b = document.getElementById('home-start').getBoundingClientRect(), act = document.querySelector('.hero-act'), a = act.getBoundingClientRect(), s = getComputedStyle(act), bar = document.getElementById('tabbar'), lim = bar && bar.getClientRects().length ? bar.getBoundingClientRect().top : innerHeight;
    const tiles = [...document.querySelectorAll('#home-featured .home-tile')].map(t => Math.round(t.getBoundingClientRect().top));
    return { w: Math.round(b.width), room: Math.round(a.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)), bottom: Math.round(b.bottom), lim: Math.round(lim), tiles: tiles.slice(0, 4), h1: (() => { const h = document.querySelector('#view h1'); const r = h.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); })() }; })()`);
  ok(Math.abs(sm.w - sm.room) <= 1 && sm.bottom <= sm.lim, 'at 375 x 812 Start runs across the card and is in the first view', sm);
  ok(sm.tiles[0] === sm.tiles[1] && sm.tiles[2] === sm.tiles[3] && sm.tiles[2] > sm.tiles[0], 'at 375 x 812 the labs are two a row', sm.tiles);
  ok(sm.h1 === '1x1', 'at the compact tier the h1 is for speech only (the top bar names the page)', sm.h1);
  await size(320, 640); await fresh(ROMP + UNDERWAY + LASTRUN);
  ok(await J('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'at 320 x 640 nothing is wider than the window', await J('[document.documentElement.scrollWidth, document.documentElement.clientWidth]'));
  // WCAG 1.4.12 text spacing (as tools/t_v4_pages.mjs --spacing wcag sets it): the search hint and the trail are not cut
  const SPACING = "(() => { const st = document.createElement('style'); st.textContent = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }'; document.head.appendChild(st); return true; })()";
  const CUT = "(sel => [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length && !e.closest('.sr')).filter(e => { const s = getComputedStyle(e); return (/hidden|clip/.test(s.overflowX + s.overflowY) || s.textOverflow === 'ellipsis') && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1); }).map(e => e.id || e.className))";
  for (const [w, h] of [[1440, 900], [375, 812], [320, 640]]) {
    await size(w, h); await fresh(ROMP + UNDERWAY + LASTRUN);
    await S.eval(SPACING); await S.eval("(() => { const d = document.getElementById('home-plan-fold'); if (d) d.open = true; return true; })()"); await sleep(200);
    const hint = await J("(() => { const e = document.getElementById('home-search-hint'); return { box: e.getClientRects().length, cut: e.scrollWidth > e.clientWidth + 1 }; })()");
    const desc = await axName('#home-search');
    ok(hint.box === 0 && desc && /Press \/ anywhere to search/.test(desc.description), 'with WCAG text spacing at ' + w + ' x ' + h + ' the search hint is not cut (it has no box) and still describes the search box', { hint: hint, desc: desc && desc.description });
    const cut = await J(CUT + "('#home-plan, #home-plan *')");
    ok(cut.length === 0, 'with WCAG text spacing at ' + w + ' x ' + h + ' no text of the trail (the mission stop included) is cut', cut);
  }

  // ---- 10. text equivalents, the hero's heading, the Tab order ----
  await size(1440, 900); await fresh(ROMP + UNDERWAY + LASTRUN);
  const eq = await J(`(() => { const sq = document.querySelector('#home-streak .squares'), hero = document.getElementById('home-today'), lb = (hero.getAttribute('aria-labelledby') || '').split(' ').map(id => document.getElementById(id));
    const area = document.querySelector('#home-areas .syl-area-h'), sqa = area.querySelector('.squares');
    return { streak: sq.getAttribute('role') + ': ' + sq.getAttribute('aria-label'), hero: hero.tagName, heading: lb.some(e => e && e.tagName === 'H2'), area: area.getAttribute('aria-label'), areaHidden: sqa && sqa.getAttribute('aria-hidden'), shapes: [...document.querySelectorAll('#home-areas .squares i')].map(i => i.className || 'none').filter((x, i, a) => a.indexOf(x) === i) }; })()`);
  ok(/^img: Studied on \d of the last 7 days/.test(eq.streak) && /\d+ modules?, \d+% done/.test(eq.area) && eq.areaHidden === 'true', 'the streak squares and the lesson squares have text equivalents (an image name; the area row\'s name)', eq);
  ok(eq.hero === 'SECTION' && eq.heading, 'the hero is a section named by its heading', eq.hero);
  const sqs = await J("(() => { const mk = c => { const s = document.createElement('span'); s.className = 'squares s12'; const i = document.createElement('i'); if (c) i.className = c; s.appendChild(i); document.getElementById('home-areas').appendChild(s); const st = getComputedStyle(i); const r = { bg: st.backgroundColor !== 'rgba(0, 0, 0, 0)', img: st.backgroundImage !== 'none', border: parseFloat(st.borderTopWidth) || 0 }; s.remove(); return r; }; return { none: mk(''), half: mk('half'), on: mk('on') }; })()");
  ok(!sqs.none.bg && !sqs.none.img && sqs.half.img && !sqs.half.bg && sqs.on.bg, 'lesson squares tell not begun (an outline), begun (half filled) and done (solid, with a tick) apart by shape', sqs);
  for (const [w, h] of [[1440, 900], [375, 812]]) {
    await size(w, h); await fresh(ROMP + UNDERWAY + LASTRUN);
    await S.eval("(() => { const d = document.getElementById('home-plan-fold'); if (d) d.open = true; return true; })()"); await sleep(100);
    const order = await J(`(() => { const f = [...document.querySelectorAll('#home-today a[href], #home-today button, #home-grid a[href], #home-grid button, .home-grid a[href], .home-grid button')].filter(e => (e.checkVisibility ? e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }) : e.getClientRects().length) && e.tabIndex >= 0 && !e.closest('summary'));
      const r = f.map(e => e.getBoundingClientRect()), bad = []; for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[j].bottom <= r[i].top - 1 && r[j].left < r[i].right - 1 && r[j].right > r[i].left + 1) bad.push((f[i].id || f[i].className) + ' before ' + (f[j].id || f[j].className));
      return { n: f.length, pos: [...document.querySelectorAll('#view [tabindex]')].filter(e => +e.getAttribute('tabindex') > 0).length, bad: bad.slice(0, 4) }; })()`);
    ok(order.pos === 0 && order.bad.length === 0, 'at ' + w + ' x ' + h + ' the Tab order is the order seen (no later control sits above an earlier one in its column)', order);
  }

  // ---- 12. one next step, said once: the first lesson, Continue, the names on the card ----
  // a new ROMP trainee: the hero's first lesson is the one the shell's Continue row names; the line under it says what the lesson is
  await size(1440, 900); await fresh(BASE);
  await S.eval("document.getElementById('role-pick-romp').click(); true"); await sleep(900);
  const one = await J(`(() => { const h2 = document.getElementById('home-today-title').textContent, nav = document.getElementById('nav-resume'), m = BL.syllabus.flat('teap')[0];
    return { h2: h2, nav: nav ? nav.getAttribute('href') : '', start: (document.querySelector('#home-plan .now .home-plan-i') || {}).getAttribute ? document.querySelector('#home-plan .now .home-plan-i').getAttribute('href') : '', at: (document.getElementById('home-today-at') || {}).textContent || '', n: m ? m.lesson.length : 0 }; })()`);
  ok(one.nav && one.start === one.nav && /^Start reading: /.test(one.h2), 'a new ROMP trainee: the hero\'s first lesson and the shell\'s Continue row name the same lesson', one);
  const hour = await J("(() => { const a = document.querySelector('#home-first-hour a'), now = document.querySelector('#home-plan .now .home-plan-i'); return { first: a ? a.getAttribute('href') : '', now: now ? now.getAttribute('href') : '' }; })()");
  ok(hour.first && hour.first === hour.now, 'a new ROMP trainee: "A first hour" begins with the lesson the hero names', hour);
  ok(new RegExp(' · ' + one.n + ' sections · about 15 minutes$').test(one.at), 'a lesson not yet begun: the line under the h2 gives its area, its sections and its minutes', one.at);
  // a returning trainee whose Continue target is the Now step: Continue goes somewhere else, never "Next:" under "Carry on reading"
  await fresh(ROMP + UNDERWAY + LASTRUN);
  const dup = await J(`(() => { const c = document.getElementById('home-continue'), now = document.querySelector('#home-plan .now .home-plan-i'), res = BL.resume();
    return { h2: document.getElementById('home-today-title').textContent, cont: c ? c.textContent : '', href: c ? c.getAttribute('href') : '', now: now ? now.getAttribute('href') : '', res: res ? '#' + res.r : '', h: c ? Math.round(c.getBoundingClientRect().height) : 0 }; })()`);
  ok(/^Carry on reading: /.test(dup.h2) && dup.href !== dup.now && !/^Next: /.test(dup.cont) && (dup.href === dup.res || dup.href === '#plan') && /^(Continue: |See your study plan)/.test(dup.cont), 'Continue never repeats the hero\'s lesson: it goes where the shell\'s Continue goes (or the study plan)', dup);
  // a stored run under Done and the newest lesson read to its end: neither Home nor the shell offers that lesson as the one to continue
  const readTo = await J(`(() => { const m = BL.syllabus.flat('teap')[0], p = Object.assign({}, BL.store.get('modules', {})), t = Date.now(); p[m.id] = { opened: true, read: true, end: true, t: t }; BL.store.set('modules', p);
    BL.store.set('visits', [{ r: 'module-' + m.id, t: t, d: 9000 }].concat(BL.store.get('visits', []) || [])); BL.go('labs'); return '#module-' + m.id; })()`);
  await sleep(500); await S.eval("BL.go('home'); true"); await sleep(900);
  const back = await J("(() => { const g = i => { const e = document.getElementById(i); return e ? e.getAttribute('href') : ''; }, r = BL.resume(); return { home: g('home-continue'), nav: g('nav-resume'), res: r ? '#' + r.r : '' }; })()");
  ok(back.nav && back.home !== readTo && back.nav !== readTo && back.res !== readTo, 'a lesson read to its end is not offered as the one to continue, on Home or in the sidebar', Object.assign({ read: readTo }, back));
  ok(dup.h >= 24, 'at 1440 x 900 Continue is a target of at least 24 px', dup.h);
  const card = await J(`(() => { const th = document.querySelector('#home-plan .then .home-plan-i'), m = BL.syllabus.suggestMission('romp'), mt = m && BL.meta ? BL.meta(m.section) : null;
    const dd = [...document.querySelectorAll('#home-tiles dd')].map(d => Math.round(d.getBoundingClientRect().bottom));
    return { s: th ? th.querySelector('.s').textContent : '', label: th ? th.getAttribute('aria-label') : '', meta: mt ? mt.title : '', goal: m ? m.goal || '' : '', syl: (document.querySelector('#home-t-syllabus .val') || {}).textContent || '', dd: dd }; })()`);
  ok(card.meta && card.s.indexOf(card.meta + ' · ') === 0 && (!card.goal || card.label.indexOf(card.goal) >= 0), 'the Then stop names its lab as the sidebar does, and its name carries the mission\'s goal', card);
  ok(card.syl && card.syl !== 'Not started', 'with a lesson begun, "Syllabus done" does not say "Not started"', card.syl);
  ok(card.dd.length === 3 && Math.max.apply(null, card.dd) - Math.min.apply(null, card.dd) <= 1, 'the three progress read-outs stand on one line', card.dd);
  // a new trainee: the areas not begun are under a closed disclosure, so the progress column stays short
  await fresh(ROMP);
  const rf = await J(`(() => { const d = document.querySelector('#home-rings details'), p = document.getElementById('home-progress').getBoundingClientRect(); return { open: d ? d.open : null, sum: d ? d.querySelector('summary').textContent : '', shown: [...document.querySelectorAll('#home-rings .home-ring')].filter(e => e.checkVisibility ? e.checkVisibility({ contentVisibilityAuto: true }) : e.getClientRects().length).length, h: Math.round(p.height) }; })()`);
  ok(rf.open === false && /none started yet/.test(rf.sum) && rf.shown === 0, 'a new trainee: every area sits under a closed disclosure ("none started yet"), no rows of 0 %', rf);
  // the chooser: the short name after a space in each row's name, the frameworks of 3.0.2 as its description; the eyebrow by state
  await fresh(BASE);
  const ax = await axName('#role-pick-romp'), cov = await J("(() => { const d = document.getElementById('role-pick-romp-d'); return d ? d.textContent : ''; })()");
  ok(ax && /physics ROMP/.test(ax.name) && /ACPSEM TEAP ROMP/.test(ax.description) && cov === ax.description, 'a pathway row is named "… physics ROMP …" and described by the frameworks it follows', ax);
  const eyeNew = await J("(() => ({ e: document.querySelector('#role-title .eyebrow').textContent, at: document.querySelector('#home-welcome .hero-at').textContent }))()");
  await fresh(ROMP, 'role'); await sleep(300);
  const eyeRole = await J("document.querySelector('#role-title .eyebrow').textContent");
  ok(eyeNew.e === 'Step 1 of 3' && /Then a first lesson and a first scan\.$/.test(eyeNew.at) && eyeRole === 'Your pathway', 'the chooser says "Step 1 of 3" and what follows to a newcomer, "Your pathway" to a trainee changing it', { eyeNew: eyeNew, eyeRole: eyeRole });
  // 375 x 812 with touch: the small targets are 36 px (--hit)
  await size(375, 812); await S.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await fresh(ROMP + UNDERWAY + LASTRUN);
  await S.eval("(() => { for (const d of document.querySelectorAll('#home-progress details')) d.open = true; return true; })()"); await sleep(150);
  const tgt = await J(`(() => { const hit = parseFloat(getComputedStyle(Object.assign(document.body.appendChild(document.createElement('i')), { style: 'position:absolute;height:var(--hit)' })).height);
    const m = sel => [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length).map(e => (e.id || e.className) + ' ' + Math.round(e.getBoundingClientRect().height)).filter(x => +x.split(' ').pop() < hit - 0.5);
    return { hit: hit, small: m('#home-continue, #home-rings .home-ring, #home-lw-open, #home-all-labs') }; })()`);
  await S.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  ok(tgt.hit >= 36 && tgt.small.length === 0, 'at 375 x 812 with touch, Continue, the area rows, "Open this set-up" and "All labs" are at least 36 px high', tgt);
  // 150 % text: the curve fills the plate, with no band of empty plate above the read-outs
  for (const [w, h] of [[1440, 900], [375, 812]]) {
    await size(w, h); await fresh(ROMP + UNDERWAY + LASTRUN);
    await S.eval("(document.documentElement.setAttribute('data-text', '150'), dispatchEvent(new Event('resize')), true)"); await sleep(800);
    const g = await J("(() => { const c = document.querySelector('#home-continue-card canvas').getBoundingClientRect(), r = document.getElementById('home-lw-read').getBoundingClientRect(); return { gap: Math.round(r.top - c.bottom), ch: Math.round(c.height) }; })()");
    ok(g.gap >= 0 && g.gap <= 16, 'at 150 % text at ' + w + ' x ' + h + ' the curve fills the plate (at most 16 px between the canvas and the read-outs)', g);
  }

  // ---- 11. motion and speed ----
  await size(1440, 900, { motion: 'no-preference' }); await fresh(ROMP + UNDERWAY + LASTRUN, 'home', 50);
  const m1 = await J("(() => { const p = document.querySelector('#home-continue-card .lw-plot'), c = p.querySelector('canvas'); return { draw: p.getAttribute('data-draw'), dur: getComputedStyle(c).transitionDuration, prop: getComputedStyle(c).transitionProperty, token: getComputedStyle(document.documentElement).getPropertyValue('--t-draw').trim() }; })()");
  await sleep(900);
  const m1b = await J("document.querySelector('#home-continue-card .lw-plot').getAttribute('data-draw') + ' ' + getComputedStyle(document.querySelector('#home-continue-card canvas')).clipPath");
  ok(m1.draw !== null && m1.prop.indexOf('clip-path') >= 0 && Math.abs(parseFloat(m1.dur) * 1000 - parseFloat(m1.token)) < 1 && /^done (none|inset\(0)/.test(m1b), 'the curve draws in once, across the plate in --t-draw (' + m1.token + ')', { m1: m1, end: m1b });
  await S.eval("BL.go('about'); true"); await sleep(400); await S.eval("BL.go('home'); true"); await sleep(400);
  ok(await J("document.querySelector('#home-continue-card .lw-plot').getAttribute('data-draw') === null"), 'coming back to home the same run is simply shown (it drew once)');
  await size(1440, 900, { motion: 'reduce' }); await fresh(ROMP + UNDERWAY + LASTRUN, 'home', 50);
  const m2 = await J("(() => { const c = document.querySelector('#home-continue-card canvas'); return getComputedStyle(c).transitionDuration; })()");
  ok(parseFloat(m2) === 0, 'under reduced motion the curve is simply shown (no transition time)', m2);
  // coming back to home: the whole page is rebuilt from the store; it stays under 80 ms (M-13)
  await S.eval("(() => { const v = BL.views.home, e = v.enter; window.__homeT = []; v.enter = function () { const t = performance.now(); const r = e.apply(this, arguments); window.__homeT.push(performance.now() - t); return r; }; return true; })()");
  for (let i = 0; i < 6; i++) { await S.eval("BL.go('about'); true"); await sleep(250); await S.eval("BL.go('home'); true"); await sleep(350); }
  const times = await J('window.__homeT.slice().sort((a, b) => a - b)');
  const med = times.length ? times[Math.floor(times.length / 2)] : Infinity;
  ok(times.length >= 5 && med < 80, 'coming back to home takes under 80 ms (median of ' + times.length + ': ' + med.toFixed(1) + ' ms)', times.map(t => +t.toFixed(1)));
  const errs = S.errors().filter(e => !/favicon/i.test(e));
  ok(errs.length === 0, 'no console error or exception on the way', errs.slice(0, 3));
} catch (e) {
  ok(false, 'the run finished without an exception', String(e && e.stack || e).slice(0, 600));
} finally {
  await S.close();
}
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
