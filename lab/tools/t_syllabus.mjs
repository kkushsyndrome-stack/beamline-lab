// Tests for src/syllabus.js (home, module pages, progress) and src/mods/search.js.   node tools/t_syllabus.mjs
import { boot, makeEvent } from './dom.mjs';
let fails = 0, checks = 0;
const ok = (cond, what) => { checks++; if (!cond) { fails++; console.log('FAIL  ' + what); } else console.log('ok    ' + what); };
const throwsNot = (fn, what) => { try { fn(); ok(true, what); } catch (e) { ok(false, what + ' threw ' + (e && e.message)); } };

const app = boot({ mods: ['mods/search.js'], content: ['content/00_refs.js', 'content/00_curricula.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, S = BL.syllabus;
const count = sel => app.$$(sel).length;
const noErr = (before, what) => ok(app.errors.length === before && app.consoleErrors.length === 0, what + ': no error logged');
const letters = n => { let s = ''; do { s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } while (n > 0); return s; };

// ---- the built-in twelve ----
app.visit('home');
ok(count('.module') === 0 && app.$$('.syl-body').every(b => b.hidden), 'the syllabus starts collapsed');
app.click('#home-expand');
ok(count('.module') === 12, 'home shows the 12 built-in modules once expanded (' + count('.module') + ')');
// with no pathway chosen the hero is the chooser and choosing is the one action (SPEC section 4); once a pathway is chosen the hero has the Start
ok(!!app.$('#role-chooser') && !app.$('#home-start') && !app.$('#home-continue'), 'with no pathway chosen the hero is the chooser: no Start and no Continue line');
BL.setRole('romp', false); BL.store.set('roleSkip', true); app.visit('home');
ok(!!app.$('#home-start') && !app.$('#home-continue'), 'home has one Start before any progress, and no Continue line');
BL.setRole(null, false); BL.store.set('roleSkip', false); app.visit('home');
ok(BL.MODULES.every(m => m.area && Array.isArray(m.refs)), 'every built-in module has an area and refs');
ok(['photons', 'electrons', 'kerma', 'cavity', 'refdos', 'linac', 'xbeams', 'ebeams', 'protons', 'fields', 'shielding', 'montecarlo'].every(id => BL.MODULES.some(m => m.id === id)), 'all twelve ids present');
const areaOf = Object.fromEntries(BL.MODULES.map(m => [m.id, m.area]));
ok(areaOf.photons === 'physics' && areaOf.kerma === 'dosimetry' && areaOf.linac === 'machines' && areaOf.xbeams === 'beams' && areaOf.protons === 'particles' && areaOf.shielding === 'protection' && areaOf.montecarlo === 'physics', 'built-in areas as briefed');
app.visit('module-photons');
ok(/Photon interactions/.test(app.text('#mod-title')), 'module page shows the title');
ok(count('.syl-sec') === 4, 'module page shows 4 lesson sections');
ok(/Chapter 1/.test(app.text('#mod-refs')) && /Podgorsak/.test(app.text('#mod-refs')), 'reading list resolved to the full citation (when refs are loaded)' + (BL.REFS.podgorsak ? '' : ' [refs not loaded in this run]'));

// ---- 0 modules ----
const saved = BL.MODULES.slice();
BL.MODULES.length = 0;
let e0 = app.errors.length;
throwsNot(() => app.visit('home'), 'home renders with 0 modules');
ok(!!app.$('#home-empty'), 'home says no modules are loaded');
throwsNot(() => app.visit('module-photons'), 'module page with 0 modules does not throw');
ok(/No module called/.test(app.text('#view')), 'unknown module gives a message');
ok(S.overall([]) === 0, 'overall progress of nothing is 0, not NaN');
noErr(e0, '0 modules');
saved.forEach(m => BL.MODULES.push(m));

// ---- 80 fake modules in every area, some with missing fields ----
const areas = BL.AREAS.map(a => a[0]).concat(['nonesuch', undefined]);
for (let i = 0; i < 80; i++) {
  const id = 'fake' + letters(i), full = i % 3 === 0;
  const m = { id: id, area: areas[i % areas.length] };
  if (full) Object.assign(m, { title: 'Fake module ' + i, blurb: 'Blurb ' + i, topics: ['t' + id], teap: 'TEAP sentence ' + i, abr: 'ABR sentence ' + i, lo: ['3.1.' + (i % 9 + 1)],
    lesson: [['Heading A', 'Text <b>one</b> ' + (i === 3 ? 'zyxquark ' : '') + 'and <table class="tbl"><tr><td>1</td></tr></table>'], ['B', 'two'], ['C', 'three'], ['D', 'four'], ['E', 'five']], facts: ['f1'],
    links: [['bench', 'Open the bench']], scenes: ['nosuchscene'], assign: ['nosuchassign'], tutorials: ['nosuchtut'], refs: [['nosuchkey', 'somewhere'], ['podgorsak', 'Chapter 2']] });
  else if (i % 3 === 1) Object.assign(m, { title: 'Sparse ' + i });          // only id, area and title
  BL.MODULES.push(m);
}
e0 = app.errors.length;
throwsNot(() => app.visit('home'), 'home renders with 92 modules');
noErr(e0, 'home with 92 modules');
const t0 = Date.now();
app.click('#home-expand');
ok(count('.module') === 92, 'all 92 cards present once every area is expanded (' + count('.module') + ')');
ok(count('.syl-area') >= 14, 'one section per area plus the unknown-area group (' + count('.syl-area') + ')');
console.log('      (expand all: ' + (Date.now() - t0) + ' ms)');
app.click('#home-collapse');
ok(count('.module') === 0 && app.$$('.syl-body').length >= 14 && app.$$('.syl-body').every(b => b.hidden), 'collapse all hides every body and builds no cards');
let bad = 0;
for (const m of BL.MODULES) { try { app.visit('module-' + m.id); if (!app.$('#mod-title')) bad++; } catch (e) { bad++; console.log('   threw on ' + m.id + ': ' + e.message); } }
ok(bad === 0 && app.errors.length === e0, 'all 92 module pages open (' + bad + ' bad)');
app.visit('module-fakea');
ok(/Citation not found/.test(app.text('#mod-refs')), 'unknown reference key is marked "citation not found"');
ok(/no questions/i.test(app.text('#mod-questions')), 'unknown topic shows no questions, no error');
{ const lm = BL.MODULES.find(x => Array.isArray(x.lesson) && x.lesson.filter(q => q && q[0]).length >= 3);
  app.visit('module-' + lm.id);
  const cb = app.$('#mod-contents');
  ok(!!cb && !cb.hidden, 'long lesson: the Contents button on the module page is visible', lm.id);
  app.click('#mod-contents');
  ok(app.$$('#mod-contents-menu .ui-menu-item').length >= 3, 'long lesson: the Contents menu lists 3 or more headings', String(app.$$('#mod-contents-menu .ui-menu-item').length));
  app.fire(app.$$('#mod-contents-menu .ui-menu-item')[0], 'keydown', { key: 'Escape' });
  ok(app.$$('#mod-outcomes li').length >= 1 || /No TEAP outcome/.test(app.text('#mod-outcomes')), 'the learning outcomes sit open in the Next block, not folded', String(app.$$('#mod-outcomes li').length));
  ok(!!app.$('#mod-practise #mod-outcomes') && !app.$('#mod-more #mod-outcomes'), 'the outcomes are in the Next block and not inside the fold'); }
ok(!!app.$('#mod-next') && !app.$('#mod-prev') || !!app.$('#mod-prev'), 'previous / next within the area');

// ---- replacement by id, shown once; supersession ----
BL.addModule({ id: 'photons', area: 'physics', title: 'Photon interactions replaced', blurb: 'new', topics: ['photon'], lesson: [['H', 'x']], facts: [], refs: [] });
BL.MODULES.push({ id: 'photons', area: 'physics', title: 'Photon interactions replaced again', topics: [], lesson: [], facts: [], refs: [] });   // a raw duplicate
app.visit('home'); app.click('#home-expand');
ok(count('#mod-photons') === 1, 'a module with a repeated id shows once');
ok(/replaced again/.test(app.text('#mod-photons')), 'the later definition wins');
ok(S.visible().filter(m => m.id === 'photons').length === 1, 'visible() holds one photons');
const beforeSup = S.visible().length;
BL.addModule({ id: 'particleint', area: 'physics', title: 'Charged-particle and neutron interactions', topics: ['charged'], lesson: [['H', 'x']], facts: [], refs: [] });
app.visit('home'); app.click('#home-expand');
ok(count('#mod-electrons') === 0 && count('#mod-particleint') === 1, 'the superseded built-in is left out when its successor exists');
ok(S.visible().length === beforeSup, 'visible count: one in, one out');
app.visit('module-electrons');
ok(/Charged-particle and neutron/.test(app.text('#mod-title')), 'the old address opens the successor');
BL.store.set('modules', {}); BL.touchModule('electrons', 'read');
ok(BL.moduleProgress(BL.MODULES.find(m => m.id === 'particleint')).read === true, 'progress under the old id counts for the successor');
ok(BL.moduleProgress(BL.MODULES.find(m => m.id === 'electrons')).read === true, 'the superseded module reports its successor\'s progress');

// ---- pathway switch, remembered areas ----
BL.store.set('syllabus', {});
app.visit('home');
const titleOf = id => BL.MODULES.find(m => m.id === id);
BL.addModule({ id: 'pathmod', area: 'beams', title: 'Path module', blurb: 'b', topics: [], teap: 'TEAPSENTENCE', abr: 'ABRSENTENCE', lesson: [], facts: [], refs: [] });
app.visit('home'); app.click('#home-expand');
ok(/TEAPSENTENCE/.test(app.text('#mod-pathmod')) && !/ABRSENTENCE/.test(app.text('#mod-pathmod')), 'TEAP pathway shows the teap sentence');
app.click('#home-pathway [data-v=abr]');
ok(/ABRSENTENCE/.test(app.text('#mod-pathmod')) && !/TEAPSENTENCE/.test(app.text('#mod-pathmod')), 'ABR pathway shows the abr sentence');
ok(BL.store.get('syllabus', {}).pathway === 'abr', 'pathway is remembered in the store');
app.click('#home-pathway [data-v=teap]');
app.click('#area-beams');
ok(BL.store.get('syllabus', {}).open.beams === false, 'collapsing an area is remembered');
app.visit('home');
ok(app.$('#area-body-beams').hidden === true && app.$('#area-beams').getAttribute('aria-expanded') === 'false', 'a collapsed area stays collapsed after reopening the page');
ok(count('#area-body-beams .module') === 0, 'a collapsed area does not build its cards');
app.click('#area-beams');
ok(count('#area-body-beams .module') > 0 && app.$('#area-body-beams').hidden === false, 'opening an area builds its cards');

// ---- order: section D then pathway ----
BL.CURRICULA_PLAN = { zzc: { area: 'beams', lo: [], abr: [], aapm: [] }, zzb: { area: 'beams', lo: [], abr: [], aapm: [] } };
BL.MODULES.length = 0;
for (const id of ['other', 'zzb', 'zzc']) BL.MODULES.push({ id: id, area: 'beams', title: id, topics: [], lesson: [], facts: [], refs: [] });
ok(S.orderIn(S.visible(), 'teap').map(m => m.id).join() === 'zzc,zzb,other', 'within an area: the order of section D, then the others');
delete BL.CURRICULA_PLAN;

// ---- progress is kept in the store and survives a reload ----
BL.MODULES.length = 0; saved.forEach(m => BL.MODULES.push(m));
BL.store.set('modules', {}); BL.store.set('quiz', {});
const ph = BL.MODULES.find(m => m.id === 'photons');
const p0 = BL.moduleProgress(ph).value;
BL.touchModule('photons', 'read'); BL.touchModule('photons', 'lab');
const bank = BL.BANK.filter(q => q.t === 'photon' && q.kind !== 'sa').slice(0, 10), seen = {};
for (const q of bank) seen[q.id] = { n: 1, ok: 1, last: 1 };
BL.store.set('quiz', { seen: seen, sa: {}, calc: {} });
const p1 = BL.moduleProgress(ph);
ok(p1.value > p0 && p1.read && p1.lab && p1.tried >= bank.length, 'progress rises with reading, practice and questions (' + p0.toFixed(2) + ' to ' + p1.value.toFixed(2) + ', tried ' + p1.tried + ')');
BL.addTutorial({ id: 'tuta', title: 'A tutorial', modules: ['photons'], steps: [] });
const p2 = BL.moduleProgress(ph);
ok(p2.tutorials === 1 && p2.value < p1.value, 'a tutorial that is not done lowers the share');
BL.store.set('tutorials', { tuta: { done: true } });
ok(BL.moduleProgress(ph).value > p2.value && BL.moduleProgress(ph).tutorialsDone === 1, 'a finished tutorial raises it');
const keep = BL.moduleProgress(ph).value;
BL.store.flush();
const BL1 = BL;
const app2 = boot({ mods: ['mods/search.js'], content: ['content/00_refs.js'], quiet: true });   // a fresh page load reads localStorage again
const ph2 = app2.BL.MODULES.find(m => m.id === 'photons');
ok(app2.BL !== BL1 && app2.BL.moduleProgress(ph2).read && app2.BL.moduleProgress(ph2).lab, 'read and lab flags survive a reload of the store');
ok(app2.BL.moduleProgress(ph2).tried === p1.tried, 'questions tried survive a reload (' + app2.BL.moduleProgress(ph2).tried + ')');
{ const a = app2; a.visit('home'); ok(/Continue: /.test(a.text('#home-continue')) || /Next: /.test(a.text('#home-continue')), 'home after reload has a continue button'); }

// ---- search ----
const A = app2, B2 = A.BL;
B2.addModule({ id: 'searchmod', area: 'qa', title: 'Searchable module', topics: ['searchtopic'], lesson: [['Quirky heading', 'The word wibblewobble occurs only in this lesson, with ionization too.']], facts: ['a fact'], refs: [] });
B2.addTutorial({ id: 'quokka', title: 'Quokka calibration walk', summary: 'Walk the quokka.', modules: ['searchmod'], steps: [{ h: 'Step', body: 'x' }] });
B2.BANK.push({ id: 'zz-001', t: 'searchtopic', lv: 2, q: 'Which detector shows the frobnicate effect most strongly?', o: ['a', 'b', 'c', 'd'], a: 0, x: 'x' });
const R = B2.search;
ok(R.search('wibblewobble').groups.some(g => g.kind === 'text' && g.items[0].href === '#module-searchmod'), 'search finds a word in a lesson');
ok(R.search('quokka').groups.some(g => g.kind === 'tutorial' && g.items[0].href === '#tutorial-quokka'), 'search finds a tutorial title');
ok(R.search('frobnicate').groups.some(g => g.kind === 'question' && g.items[0].href === '#questions-searchtopic'), 'search finds a question stem and links to its topic');
ok(R.search('qqzzxxvv').total === 0, 'nonsense returns nothing');
ok(R.search('').total === 0 && R.search('   ').total === 0 && R.search('%%%').total === 0, 'empty and punctuation-only queries return nothing and do not throw');
ok(R.search('ionisation').groups.some(g => g.kind === 'text'), 'spelling variant: ionisation finds ionization');
ok(R.search('searchable').groups[0].kind === 'lesson', 'a title match is listed in the Lessons group, first');
ok(R.search('depth').groups.length > 1, 'groups by kind (' + R.search('depth').groups.map(g => g.kind + ' ' + g.total).join(', ') + ')');
ok(R.search('photon').groups.find(g => g.kind === 'lesson').items[0].title.toLowerCase().indexOf('photon') >= 0, 'a title hit ranks first');
// 2000 questions
for (let i = 0; i < 2000; i++) B2.BANK.push({ id: 'big-' + i, t: 'searchtopic', lv: 1, q: 'Question number ' + i + ' about dose, kerma and the ' + letters(i) + ' chamber with a stem of ordinary length.', o: ['a', 'b', 'c', 'd'], a: 0, x: 'x' });
let tt = Date.now(); const r1 = R.search('kerma chamber'); const tFirst = Date.now() - tt;
tt = Date.now(); for (let i = 0; i < 20; i++) R.search('kerma ' + letters(i * 7)); const tAvg = (Date.now() - tt) / 20;
ok(r1.total > 1000 && tFirst < 1500 && tAvg < 60, 'with 2,300+ questions: first query incl. index build ' + tFirst + ' ms, later queries ' + tAvg.toFixed(1) + ' ms');
// #search is kept as a plain results page from the same engine, and opens the palette (the one search box)
const PAL = () => A.BL.ui.palette;
A.visit('search-wibblewobble');
ok(!!A.$('#search-results') && !PAL().isOpen(), 'the results page opens for an address like #search-wibblewobble, with the palette closed');
ok(!!A.$('#search-g-text') && A.$$('#search-g-text a').length === 1, 'the page lists the hit as a link');
// an address holds any query: Greek and accented letters go in and come back, words with a u and digits stay as they are
for (const [q, back] of [['μ/ρ', 'μ ρ'], ['π', 'π'], ['Ångström', 'ångström'], ['gamma index', 'gamma index'], ['cu1234', 'cu1234']]) {
  const was = A.window.history.replaceState; A.window.history.replaceState = (s, t, u) => { if (u && String(u).charAt(0) === '#') A.window.location._hash = String(u); };
  A.input('#search-q', q); A.fire('#search-form', 'submit'); const at = A.window.location.hash.slice(1); A.window.history.replaceState = was;
  A.visit(at); ok(/^search-[a-z0-9-]+$/.test(at) && A.$('#search-q').value === back, 'the address of a search for “' + q + '” brings it back (' + at + ', “' + A.$('#search-q').value + '”)');
}
A.visit('search-qqzzxxvv');
ok(!!A.$('#search-none'), 'the page says nothing was found');
A.visit('search-quokka');
ok(!!A.$('#search-g-tutorial') && !PAL().isOpen(), 'an address like #search-quokka runs the search');
{ // the page's own box and rows
  const box = A.$('#search-q'), lab = A.$$('label').find(l => l.getAttribute('for') === 'search-q');
  ok(!!box && box.value === 'quokka' && !!lab && /Words to find/.test(lab.textContent), 'the page has a labelled box that holds the words');
  ok(A.$$('#search-g-tutorial article.item').length === 1 && A.$$('#view h1').length === 1 && A.$$('#search-results h2').length >= 1 && A.$$('#search-results article h3').length >= 1, 'results are item rows, under a heading for each kind');
  ok(A.$('#search-results').getAttribute('aria-live') === null, 'the results are not a live region');
  // a tab writes its address with history.replaceState (BL.link), which this harness leaves empty: here it moves the hash, with no event, as a browser does
  A.window.history.replaceState = (s, t, u) => { if (u && String(u).charAt(0) === '#') A.window.location._hash = String(u); };
  A.input('#search-q', 'wibblewobble'); A.fire('#search-form', 'submit');
  ok(A.window.location.hash === '#search-wibblewobble' && !!A.$('#search-g-text') && !A.$('#search-g-tutorial') && /wibblewobble/.test(A.text('#search-page-title')), 'a new search is made in place and the address follows (' + A.window.location.hash + ')');
}
ok(R.search('wibblewobble').lessons === 1, 'the engine says how many lessons match, each counted once');
A.visit('search');
ok(PAL().isOpen() && PAL().state.input.value === '' && !!A.$('#search-hint'), 'a bare #search opens the palette, empty');
PAL().close();
A.visit('home'); A.input('#home-search', 'quokka'); A.fire('#home-search', 'keydown', { key: 'Enter' });
ok(A.window.location.hash === '#home' && PAL().isOpen() && PAL().state.input.value === 'quokka' && Array.from(PAL().state.list.querySelectorAll('[role="option"]')).some(o => o.getAttribute('data-route') === 'tutorial-quokka'),
  'the home search box opens the palette with the typed words, which lists the tutorial (' + A.window.location.hash + ')');
PAL().close();
// the / key (a registered key of app.js; search.js has no key listener of its own). The program booted first in this process is still
// listening on the same document, so its single-key shortcuts are put off: the key then reaches the program under test.
BL1.store.set('keys1', false);
A.visit('home');
A.fire('body', 'keydown', { key: '/' });
ok(PAL().isOpen() && A.window.location.hash === '#home', 'the / key opens the palette (' + A.window.location.hash + ')');
PAL().state.input.value = 'ab';
A.document.dispatchEvent(makeEvent('keydown', { key: '/', target: PAL().state.input }));
ok(PAL().isOpen() && PAL().state.input.value === 'ab', 'the / key typed in the palette box does nothing');
PAL().close();
A.visit('home');
A.fire('#home-search', 'keydown', { key: '/' });
ok(A.window.location.hash === '#home' && !PAL().isOpen(), 'the / key typed in a field is left alone (' + A.window.location.hash + ')');
ok(!B2.sections().some(s => s.id === 'search'), 'search has no tab of its own');

// ---- the "last" date of an outcome row is the local calendar day ----
// At 2026-12-22T20:00:00Z it is already 23 December in Brisbane (UTC+10): a lesson read then shows 2026-12-23 as its outcome's last date.
{
  const TZ0 = process.env.TZ, keepLearn = BL.learn, t = Date.parse('2026-12-22T20:00:00Z');
  process.env.TZ = 'Australia/Brisbane';
  try {
    BL.CURRICULA.__tz = { title: 'Zone test', areas: [{ title: 'A', topics: [{ id: 'T1', title: 'T', los: [{ id: 'Z1', text: 'Read the photon lesson.' }] }] }] };
    BL.learn = Object.assign({}, keepLearn || {}, { mapIndex: () => ({ idx: { __tz: { Z1: { mods: ['photons'] } } } }) });
    const rows = S.byOutcome({ modules: { photons: { read: true, end: true, t: t } } }, '__tz');
    ok(new Date(t).getDate() === 23 && rows.length === 1 && rows[0].last === '2026-12-23', 'the "last" date of an outcome row is the local day (2026-12-23 in Brisbane at 20:00 UTC on the 22nd), got ' + (rows[0] && rows[0].last));
  } finally {
    delete BL.CURRICULA.__tz; BL.learn = keepLearn;
    if (TZ0 === undefined) delete process.env.TZ; else process.env.TZ = TZ0;
  }
}

// ---- one first lesson on Home, and Continue never leads to a lesson read to its end ----
{
  const app = boot({ content: ['content/00_refs.js', 'content/00_curricula.js', 'content/c_physics.js'], quiet: true }), BL = app.BL, Y = BL.syllabus;
  if (!BL.views.plan) BL.views.plan = { title: 'Study plan', enter() {} };
  const href = s => { const e = app.$(s); return e ? e.getAttribute('href') : ''; }, set = (m, v, run) => { BL.store.set('modules', m); BL.store.set('visits', v); BL.store.set('lastRun', run); BL.store.flush(); app.visit('labs'); app.visit('home'); };
  BL.store.reset(); BL.setRole('romp', false); app.visit('home');
  const L = Y.flat('teap'), first = L[0], links = app.$$('#home-first-hour a').map(a => a.getAttribute('href'));
  ok(first.id !== 'photons' && href('#home-plan .now .home-plan-i') === '#module-' + first.id && links[0] === '#module-' + first.id && links.indexOf('#questions-' + Y.topicsOf(first)[0]) > 0, 'a new ROMP trainee: "A first hour" names the hero\'s first lesson and its questions (' + links.join(' ') + ')');
  // a stored run stands under Done, so a lesson just read is on no stop: Continue passes it over, in BL.resume and so everywhere
  const now = Date.now(), run = { id: 'bench', title: 'Bench', when: now, series: [{ name: 'a', pts: [[0, 1], [1, 2]] }] }, vis = (r, i) => ({ r: r, t: now - 1000 * i, d: 9000 }), A = L[0], B = L[1], C = L[2];
  BL.touchModule(A.id, 'read');      // the first lesson read: Home is no longer a newcomer's
  set({ [A.id]: { opened: true, read: true, end: true, t: now }, [C.id]: { opened: true, t: now - 9000 } }, [vis('module-' + A.id, 1), vis('module-' + C.id, 2)], run);
  ok(!!Y.isRead && Y.isRead(A.id) && !Y.isRead(C.id) && !Y.isRead('no-such-lesson'), 'isRead: a lesson read to its end, one only opened, one that does not exist');
  ok(BL.resume() && BL.resume().r === 'module-' + C.id && href('#nav-resume') === '#module-' + C.id && href('#home-continue') === '#module-' + C.id, 'the newest place is a lesson read to its end: Continue is the place before it, on Home and in the sidebar (' + href('#home-continue') + ', ' + href('#nav-resume') + ')');
  set({ [A.id]: { opened: true, read: true, end: true, t: now } }, [vis('module-' + A.id, 1)], run);
  ok(BL.resume() === null && href('#nav-resume') === '#module-' + B.id && /^Start: /.test(app.$('#nav-resume').getAttribute('aria-label')) && href('#home-continue') === '#plan', 'with only that lesson opened the sidebar starts the next lesson, and Home, which offers it already, links the study plan (' + href('#nav-resume') + ', ' + href('#home-continue') + ')');
  app.visit('module-' + B.id); ok(BL.resume() === null && href('#nav-resume') === '#module-' + C.id, 'on the next lesson itself the row names the one after it, not the page that is open');
  // every lesson read to its end: nothing is offered as a lesson to continue
  const all = {}; for (const m of L) all[m.id] = { opened: true, read: true, end: true, lab: true, tutorial: true, t: now - 50 };
  set(all, [vis('module-' + A.id, 1)], run);
  ok(!!Y.nextLesson && Y.nextLesson('') === null && app.text('#home-continue') === 'See your study plan' && !app.$('#home-continue-s') && href('#nav-resume') === '#plan', 'every lesson read: Home and the sidebar lead to the study plan, not back to a lesson that is done (' + app.text('#home-continue') + ', ' + href('#nav-resume') + ')');
  set(all, [vis('module-' + A.id, 1), vis('module-no-such', 2), vis('challenge-' + BL.G.LEVELS[0].id, 3)], run);
  ok(href('#home-continue') === '#challenge-' + BL.G.LEVELS[0].id && /^Continue: /.test(app.text('#home-continue')) && !app.$('#home-continue-s'), 'every lesson read, another place visited: Continue is that place (' + app.text('#home-continue') + ')');
  ok(app.errors.length === 0, 'Continue: no error logged');
}

console.log('\n' + (fails ? fails + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed'));
process.exit(fails ? 1 : 0);
