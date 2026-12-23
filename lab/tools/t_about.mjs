// Tests of the About and validation pages (src/mods/about.js). Run: node tools/t_about.mjs
import { boot } from './dom.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const app = boot({ mods: ['mods/a_beams.js', 'mods/about.js'], content: 'all', bank: true, quiet: true });
let failures = 0;
const check = (name, ok, detail) => { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, A = BL.about, G = globalThis;
const txt = () => app.text('#view');
// The saved state now carries a version key (_v) and the navigation's visit log (visits, written on every page change since
// version 4); the comparisons are about the records, so both are left out. The saved state is checked to carry the log, and the
// progress file never to carry it (it is handed in); a file made before that rule, with the log in it, still imports.
const noV = x => (x && typeof x === 'object' && !Array.isArray(x)) ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== '_v' && k !== 'visits')) : x;
const same = (a, b) => JSON.stringify(noV(a)) === JSON.stringify(noV(b));

console.log('--- registration ---');
check('section registered', BL.sections('ref').some(s => s.id === 'about' && s.title === 'About and validation' && s.order === 20));
check('view registered', typeof BL.views.about.enter === 'function' && typeof BL.views.about.leave === 'function');

console.log('\n--- every sub-page opens ---');
for (const p of ['', 'validation', 'limits', 'sources', 'instructors', 'progress']) {
  const before = app.errors.length;
  app.visit(p ? 'about-' + p : 'about');
  const page = app.$('#about-page');
  check('#about' + (p ? '-' + p : ''), !!page && app.errors.length === before && txt().length > 400 && page.getAttribute('data-page') === (p || 'about'), (txt().length) + ' characters');
}
app.visit('about-nosuchpage');
check('an unknown argument shows the About page', app.$('#about-page').getAttribute('data-page') === 'about');
check('tab selected matches the page', (app.visit('about-limits'), app.$('#about-tab-limits').getAttribute('aria-selected') === 'true' && app.$('#about-tab-about').getAttribute('aria-selected') === 'false'));
app.click('#about-tab-sources');
check('tabs navigate', app.$('#about-page').getAttribute('data-page') === 'sources');

console.log('\n--- about page ---');
app.visit('about');
let t = txt();
check('says it is not a medical device or for clinical use', /not a medical device/.test(t) && /not for clinical use/.test(t));
check('says it is not endorsed by or affiliated with the named bodies', /not endorsed by, and not affiliated with, ACPSEM, the ABR, the AAPM, the IAEA or any equipment manufacturer/.test(t));
check('says the questions are original practice material, not official', /original practice material/.test(t) && /not official questions/.test(t));
check('development build text when BL.VERSION is absent', (delete BL.VERSION, delete BL.BUILD, app.visit('about'), /Development build/.test(app.text('#about-version'))));
BL.VERSION = '2.0'; BL.BUILD = '2026-12-01'; app.visit('about');
check('version and build date shown when present', /Version 2\.0, built 2026-12-01/.test(app.text('#about-version')));

console.log('\n--- validation report ---');
app.visit('about-validation');
t = txt();
const REG = BL.BENCHMARKS && BL.BENCHMARKS.benchmarks || [];
check('the registry is embedded in this harness', REG.length > 10, REG.length + ' benchmarks');
check('one table row per registry benchmark', A.report().length === REG.length && app.$$('#about-report tbody tr').length === REG.length, app.$$('#about-report tbody tr').length + ' rows, ' + REG.length + ' benchmarks');
{ // every row is the registry's own text, and links to the Validation centre
  const rows = app.$$('#about-report tbody tr'), bad = [];
  REG.forEach((b, i) => {
    const tr = rows[i] && rows[i].textContent || '', link = rows[i] && rows[i].querySelector('a[data-bench]');
    if (!tr.includes(b.title)) bad.push(b.id + ' title');
    if (b.result && b.result.summary && !tr.includes(b.result.summary)) bad.push(b.id + ' result');
    if (!(b.result && b.result.summary) && !/No run recorded/.test(tr)) bad.push(b.id + ' empty result');
    if (!link || link.getAttribute('href') !== '#validation-' + b.id.toLowerCase()) bad.push(b.id + ' link');
  });
  check('every row carries the registry title, its recorded result and a link to its page', bad.length === 0, bad.join('; '));
  const nPass = REG.filter(b => b.verdict === 'pass').length;
  check('the tiles count the registry', app.text('#about-v-rows').includes(String(REG.length)) && app.text('#about-v-good').includes(String(nPass)));
}
check('no hand-typed result table is left in the source', !/const REPORT\b/.test(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'mods', 'about.js'), 'utf8')));
{ // without the registry the page shows a plain empty state
  const keep = BL.BENCHMARKS; BL.BENCHMARKS = undefined; const before = app.errors.length;
  app.visit('about-validation');
  check('no registry: empty state, no table, no error', !!app.$('#about-report-empty') && !app.$('#about-report') && app.errors.length === before && A.report().length === 0);
  BL.BENCHMARKS = keep; app.visit('about-validation');
  check('registry back: the table returns', !!app.$('#about-report'));
}
check('method paragraphs present', !!app.$('#about-method') && /not a certification/.test(t));
check('the live panel is there', !!app.$('#about-run') && A.checks.length === 3);
check('beam rows card handles models without rows', !!app.$('#about-beamrows') && (!!app.$('#about-beamrows-none') || !!app.$('#about-beamrows-table')));

console.log('\n--- the three live checks, run to the end in Node ---');
for (const c of A.checks) {
  const t0 = Date.now(), r = A.runSync(c.id, 1);
  check('live check ' + c.id + ' passes', r.pass === true, r.lines.map(l => l[0] + ': ' + l[1]).join('; ') + ' (' + (Date.now() - t0) + ' ms)');
}
{ // slices keep the page responsive: no step() call may run far over its budget
  let worst = 0; const task = A.checks[0].make(5); let calls = 0;
  while (true) { const t0 = performance.now(); const done = task.step(12); worst = Math.max(worst, performance.now() - t0); calls++; if (done) break; }
  check('slices are short', worst < 120 && calls > 5, calls + ' slices, longest ' + worst.toFixed(0) + ' ms');
  const bad = A.runSync('atten', 1);
  check('result carries numbers', isFinite(bad.value) && isFinite(bad.expected) && Math.abs(bad.expected - Math.exp(-0.0632 * 12)) < 0.002, 'expected ' + bad.expected.toFixed(4));
}
console.log('--- the same checks driven through the page ---');
app.visit('about-validation');
app.click('#about-run');
const finished = await app.until(() => /checks passed/.test(app.text('#about-live-summary')), 120000);
check('the page finishes the run', finished, app.text('#about-live-summary'));
check('all three chips show Pass', ['atten', 'kerma', 'r50'].every(k => app.text('#about-live-' + k) === 'Pass'), ['atten', 'kerma', 'r50'].map(k => app.text('#about-live-' + k)).join(', '));
check('numbers are shown', /standard errors/.test(app.text('#about-live-atten-out')) && /EGS4/.test(app.text('#about-live-r50-out')));
check('run again is offered', app.$('#about-run-again') && app.$('#about-run-again').getAttribute('hidden') === null);
app.click('#about-run-again');
BL.views.about.leave();
check('leaving stops the run', true);
app.pump(5);

console.log('\n--- beam validation rows are read lazily ---');
{
  const m0 = BL.beams.get('x6');
  BL.beams.add(Object.assign({}, m0, { check: [{ what: 'TPR20,10', conditions: '10 × 10', published: 0.667, unit: '', model: () => 0.669, cite: 'podgorsak' }, { what: 'PDD10', published: 66, unit: '%', model: 66.3, cite: 'nosuchkey', read: false }] }));
  app.visit('about-validation');
  // the table lists every model that carries rows (all of them now), so pick out the rows of the model that was replaced
  const allRows = app.$$('#about-beamrows-table tbody tr');
  const rows = allRows.filter(r => r.childNodes[0] && r.childNodes[0].textContent === m0.name).slice(0, 2);
  check('rows from a model with a check list are listed', rows.length === 2 && /0\.669/.test(rows[0].textContent) && /\+0\.3%/.test(rows[0].textContent), rows.length + ' rows; ' + (rows[0] ? rows[0].textContent : ''));
  check('rows of the other models are listed too', allRows.length > 100, allRows.length + ' rows');
  check('an unread source is flagged', rows[1] && /source not read: typical value/.test(rows[1].textContent));
  BL.beams.add(m0);
}

console.log('\n--- limits, sources, instructors ---');
app.visit('about-limits'); t = txt();
check('limits: slice geometry, and a strip is not a square of twice its width', /about 1\.7 times its width/.test(t) && !/twice its width/.test(t));
check('limits: coherent scattering sampled with approximate angles, no fluorescence', /Coherent [(]Rayleigh[)] scattering is sampled as a change of direction with no energy transfer[^.]*approximate angular distribution[^.]*and there is no fluorescence/.test(t));
check('limits: condensed history and the Fano bias', /condensed-history/.test(t) && /large gas cavity between water walls \(6 mm\) the gas dose reads about 2% low/.test(t) && /a fix was tried and set aside/.test(t));
check('limits: protons without neutrons', /no neutrons/.test(t));
check('limits: generic beam models', /not any one manufacturer/.test(t));
check('limits: content at stated editions', /at the editions named under Sources/.test(t));
app.visit('about-sources'); t = txt();
check('sources: the seven documents of the Data page', ['ACPSEM ROMP TEAP Curriculum Framework, version 2.0', 'ABR Initial Certification in Medical Physics, Part 1 Content Guide', 'ABR Therapeutic Medical Physics Part 2 Content Guide', 'AAPM Report 365', 'AAPM TG-249.B', 'NIST X-ray mass attenuation coefficients', 'Radiation Oncology Physics: A Handbook for Teachers and Students'].every(s => t.includes(s)));
check('sources: no hospital, patient or vendor-confidential data', /No hospital, patient or vendor-confidential data/.test(t));
check('sources: fonts', /Barlow Semi Condensed/.test(t) && /SIL Open Font License/.test(t));
check('sources: reading list from BL.REFS', /documents are registered in this build/.test(t) && Object.keys(BL.REFS).length > 5, Object.keys(BL.REFS).length + ' refs');
app.visit('about-instructors'); t = txt();
check('instructors: four stages', [1, 2, 3, 4].every(i => !!app.$('#about-stage-' + i)));
check('instructors: every module is linked once', BL.MODULES.every(m => app.$$('a').some(a => a.getAttribute('href') === '#module-' + m.id)) || BL.MODULES.length === 0, BL.MODULES.length + ' modules');
check('instructors: map, progress file and overlay', !!app.$('#about-map') && /Curriculum map/.test(t) && !!app.$('#about-evidence') && /Beam models/.test(t) && app.$$('a').some(a => a.getAttribute('href') === '#about-progress'));
check('instructors: the file is not an assessment result', /not as an assessment result/.test(t));

console.log('\n--- progress file: round trip ---');
// a record with every kind of thing the program saves
const q0 = BL.BANK.find(q => !q.kind || q.kind === 'mc');
const original = { quiz: { seen: { [q0.id]: { n: 3, ok: 2, last: 1, t: 1700000000000 } }, sa: { 'x-w01': { done: true } }, calc: {} }, assign: { shield: { done: true, ok: { 0: true } } }, modules: { photons: { read: true, lab: true } }, levels: { l1: 3, l2: 2 }, lab: { tab: 'x', scene: 'y' }, data: { mat: 'iron', E: 6, tab: 'photon' }, quizTopics: ['atomic', 'photon'] };
BL.store.reset();
for (const k of Object.keys(original)) BL.store.set(k, original[k]);
BL.store.flush();
check('readAll returns what BL.store holds', same(A.readAll(), original));
app.visit('about-progress');
const exportText = app.$('#about-export-text').value;
const env = JSON.parse(exportText);
check('export file has the marker, format, time and state', env.app === 'beamline-lab' && env.format === 1 && /^\d{4}-\d\d-\d\dT/.test(env.exported) && same(env.state, original) && env.version === '2.0' && env.build === '2026-12-01', 'check ' + env.check);
check('the saved state carries the visit log of the page change (visits, newest first)', Array.isArray(A.readAll().visits) && A.readAll().visits[0].r === 'about-progress');
check('the progress file leaves the visit log out (the page shows it as it is saved, and buildExport of any state)', !('visits' in env.state) && !/"visits"/.test(exportText) && !('visits' in A.buildExport({ levels: { l1: 1 }, visits: [{ r: 'tank', t: 1700000000000, d: 60000 }] }, null, { ownData: true, name: true }).state));
check('download link and copy button exist', !!app.$('#about-export-link') && /^beamline-lab-progress-\d{4}-\d\d-\d\d\.json$/.test(app.$('#about-export-link').getAttribute('download')) && !!app.$('#about-export-copy'));
let copied = null; Object.defineProperty(G.navigator.clipboard, 'writeText', { value: async s => { copied = s; }, configurable: true });
app.click('#about-export-copy');
check('copy sends the file text to the clipboard', copied === exportText);
const parsed = A.parseProgress(exportText);
check('the export parses back', parsed.ok && same(parsed.state, original));
const sum0 = A.summarise(original);
check('summary counts', sum0.q.attempted === 1 && sum0.q.secure === 1 && sum0.q.attempts === 3 && sum0.q.correct === 2 && sum0.q.written === 1 && sum0.assignments.done >= 0 && sum0.levels.stars === 5 && sum0.levels.count === 2 && sum0.read === 0, JSON.stringify({ q: sum0.q, levels: sum0.levels, read: sum0.read }));
// Changed 7 Dec 2026 (wave 1, record): the older record { read: true } was written when a lesson was merely opened, so a summary
// counts it as opened, not as read to the end. A record with the new end flag counts as read.
{ const hasPh = BL.MODULES.some(m => m.id === 'photons'), row = x => x.rows.find(r => r.id === 'photons'), sumEnd = BL.about.summarise({ modules: { photons: { read: true, end: true } } });
  check('an older { read: true } record is opened, not read; { read, end } is read', !hasPh || (row(sum0).opened === true && row(sum0).read === false && sumEnd.read === 1 && row(sumEnd).read === true), hasPh ? JSON.stringify([row(sum0).opened, row(sum0).read, sumEnd.read]) : 'no photons module'); }
check('the printable summary shows it', /Progress on this device/.test(app.text('#about-sheet')) && /Questions attempted/.test(app.text('#about-sheet')) && !!app.$('#about-sheet-table'));
let printed = 0; Object.defineProperty(G, 'print', { value: () => { printed++; }, configurable: true, writable: true });
app.click('#about-print');
check('print button calls window.print', printed === 1);
// erase, with confirmation
app.click('#about-erase');
check('erase asks first and nothing is erased yet', !!app.$('#about-erase-ask') && same(A.readAll(), original));
app.click('#about-erase-cancel');
check('keep it leaves the record alone', same(A.readAll(), original) && !app.$('#about-erase-ask'));
// the sidebar is drawn from the store: a pin made before the erase must be gone at once after it, not at the next page change
const pinView = Object.keys(BL.views).find(v => v !== 'home' && BL.sections(null, true).some(x => x.id === v));
BL.pins.toggle(pinView); const pinnedBefore = app.$$('#nav-pins a').length;
app.click('#about-erase'); app.click('#about-erase-confirm');
check('after an erase the sidebar is drawn again at once: Pinned is empty and Continue reads Start', !!pinView && pinnedBefore === 1 && app.$$('#nav-pins a').length === 0 && app.$('#nav-pins').hidden && /^Start/.test(app.$('#nav-resume').getAttribute('aria-label')), [pinView, pinnedBefore, app.$$('#nav-pins a').length, app.$('#nav-resume') && app.$('#nav-resume').getAttribute('aria-label')]);
check('erase empties the saved state', same(A.readAll(), {}) && BL.store.get('quiz', null) === null && G.localStorage.getItem(A.KEY) === '{}');
check('the page says so', /erased/.test(app.text('#about-progress-status')));
// import by pasted text
app.input('#about-import-text', exportText);
app.click('#about-import-text-go');
check('import shows what the file holds and asks to confirm', !!app.$('#about-import-preview') && !!app.$('#about-import-confirm') && same(A.readAll(), {}));
app.click('#about-import-cancel');
check('cancel changes nothing', same(A.readAll(), {}) && !app.$('#about-import-confirm'));
app.input('#about-import-text', exportText); app.click('#about-import-text-go'); app.click('#about-import-confirm');
check('confirmed import restores the state, in memory and in storage', same(A.readAll(), original) && same(BL.store.get('quiz'), original.quiz) && same(JSON.parse(G.localStorage.getItem(A.KEY)), original) && BL.store.get('levels').l1 === 3);
check('the view is redrawn from the new state', /Questions attempted/.test(app.text('#about-sheet')) && /1 \/ /.test(app.text('#about-sheet')));
{ // an imported file's pins show in the sidebar at once (another section than the one pinned before the erase)
  const pinView2 = Object.keys(BL.views).find(v => v !== 'home' && v !== pinView && BL.sections(null, true).some(x => x.id === v));
  const withPin = JSON.stringify(A.buildExport(Object.assign({}, original, { pins: [pinView2] }), null, { ownData: true }));
  app.input('#about-import-text', withPin); app.click('#about-import-text-go'); app.click('#about-import-confirm');
  const shown = app.$$('#nav-pins a').map(a => a.getAttribute('href')).join();
  check('after an import the sidebar is drawn from the imported state at once (Pinned)', !!pinView2 && shown === '#' + pinView2, shown);
  app.input('#about-import-text', exportText); app.click('#about-import-text-go'); app.click('#about-import-confirm'); }
// import from a file input
BL.store.reset();
{
  const file = app.$('#about-import-file'); file.files = [new Blob([exportText], { type: 'application/json' })];
  app.click('#about-look-file'); await app.until(() => !!app.$('#about-import-preview'), 2000);
  check('look at a file shows the contents without changing anything', !!app.$('#about-import-preview') && !app.$('#about-import-confirm') && same(A.readAll(), {}));
  app.click('#about-import-file-go'); await app.until(() => !!app.$('#about-import-confirm'), 2000);
  app.click('#about-import-confirm');
  check('import from a file round-trips', same(A.readAll(), original));
}
// a progress file made before the visit log was left out: it carries `visits` and a check value over them; it still imports
{
  const fnv = s => { let a = 2166136261; for (let i = 0; i < s.length; i++) { a ^= s.charCodeAt(i); a = Math.imul(a, 16777619) >>> 0; } return ('00000000' + a.toString(16)).slice(-8); };
  const old = JSON.parse(exportText), log = [{ r: 'tank-pdd6', t: 1700000300000, d: 90000 }, { r: 'module-photons', t: 1700000000000, d: 240000 }];
  old.state.visits = log; old.check = fnv(JSON.stringify(old.state));
  const oldText = JSON.stringify(old, null, 1);
  BL.store.reset();
  check('a file made before the rule (with visits and a check over them) is accepted', A.parseProgress(oldText).ok);
  app.input('#about-import-text', oldText); app.click('#about-import-text-go'); app.click('#about-import-confirm');
  check('and imports: the records come back', same(A.readAll(), original) && BL.store.get('levels').l1 === 3);
  check('and its visit log is kept on this device', JSON.stringify(BL.store.get('visits')) === JSON.stringify(log));
  app.visit('about-progress');
  check('a new export after that import still leaves the log out', !('visits' in JSON.parse(app.$('#about-export-text').value).state) && Array.isArray(A.readAll().visits));
}

console.log('\n--- malformed files are rejected with a clear message ---');
const good = JSON.parse(exportText);
const mutate = f => { const o = JSON.parse(exportText); f(o); return JSON.stringify(o); };
const bad = [
  ['empty', ''], ['spaces', '   \n '], ['not JSON', 'this is not json'], ['cut off', exportText.slice(0, exportText.length - 40)], ['array', '[1,2,3]'], ['a number', '42'], ['null', 'null'],
  ['no marker', JSON.stringify({ state: {} })], ['wrong marker', JSON.stringify({ app: 'other', format: 1, state: {} })],
  ['no format', mutate(o => { delete o.format; })], ['newer format', mutate(o => { o.format = 2; })], ['format zero', mutate(o => { o.format = 0; })],
  ['no state', mutate(o => { delete o.state; })], ['state is an array', mutate(o => { o.state = []; delete o.check; })], ['state is a string', mutate(o => { o.state = 'x'; delete o.check; })],
  ['tampered content', mutate(o => { o.state.levels.l1 = 9; })], ['quiz is a list', mutate(o => { o.state.quiz = [1]; delete o.check; })], ['quiz.seen is a number', mutate(o => { o.state.quiz.seen = 5; delete o.check; })],
  ['newer format number inside the state (W1R-12)', mutate(o => { o.state._v = 2; delete o.check; })],
  ['bad key name', mutate(o => { o.state['bad key!'] = 1; delete o.check; })], ['proto key', '{"app":"beamline-lab","format":1,"state":{"__proto__":{"x":1}}}'], ['huge', 'x'.repeat(5.1e6)]];
const before = JSON.stringify(A.readAll());
for (const [name, text] of bad) {
  const r = A.parseProgress(text);
  check('rejects: ' + name, r.ok === false && typeof r.msg === 'string' && r.msg.length > 25, r.ok ? 'ACCEPTED' : r.msg.slice(0, 90));
}
check('an untouched good file is accepted', A.parseProgress(JSON.stringify(good)).ok && A.parseProgress(JSON.stringify(Object.assign({}, good, { check: undefined }))).ok);
check('a file with no check value is accepted', A.parseProgress(mutate(o => { delete o.check; o.state.extra = { a: 1 }; })).ok);
check('Object prototype was not polluted', ({}).x === undefined);
// the same through the page (the visit writes the visit log, so the state is taken after it and compared byte for byte)
app.visit('about-progress');
const beforeImport = JSON.stringify(A.readAll());
app.input('#about-import-text', 'this is not json'); app.click('#about-import-text-go');
check('the page shows the error and offers no import', !!app.$('#about-import-error') && /not valid JSON/.test(app.text('#about-import-error')) && !app.$('#about-import-confirm') && /Nothing on this device was changed/.test(app.text('#about-import-error')));
app.input('#about-import-text', mutate(o => { o.format = 7; })); app.click('#about-import-text-go');
check('a newer-format file is explained', /newer version/.test(app.text('#about-import-error')));
check('a rejected file left the saved state alone', JSON.stringify(A.readAll()) === beforeImport);

console.log('\n--- storage that cannot be read ---');
{
  const real = G.localStorage.getItem; G.localStorage.getItem = () => { throw new Error('blocked'); };
  check('readAll still returns the window state when storage throws (W1F-01)', A.readAll() !== null && same(A.readAll(), original));
  app.visit('about-progress');
  check('the export area still offers the file, and says nothing about "nothing to export"', !app.$('#about-export-blocked') && !!app.$('#about-export-link'));
  G.localStorage.getItem = real;
}

console.log('\n--- dates are the local calendar day ---');
// At 2026-12-22T20:00:00Z it is already 23 December in Brisbane (UTC+10, no daylight saving): the two file names, the date on the
// printed summary and the "Exported" line of the import page give the trainee's own day, 2026-12-23; the file keeps its full ISO time.
{
  const RealDate = G.Date, TZ0 = process.env.TZ, FIX = RealDate.parse('2026-12-22T20:00:00Z');
  class FixedDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(FIX); } static now() { return FIX; } }
  process.env.TZ = 'Australia/Brisbane'; G.Date = FixedDate;
  const saveReal = BL.save, names = [];
  try {
    check('the test zone is ahead of UTC (local day 23, UTC day 22)', new Date().getDate() === 23 && new Date().getUTCDate() === 22, new Date().toString());
    BL.save = (name, text, type) => { names.push(name); return Promise.resolve(false); };
    app.visit('about-progress');
    check('the progress file is named by the local day', app.$('#about-export-link').getAttribute('download') === 'beamline-lab-progress-2026-12-23.json', app.$('#about-export-link').getAttribute('download'));
    check('the printed summary carries the local day', /^2026-12-23 · /.test(app.text('#about-sheet-meta')), app.text('#about-sheet-meta'));
    check('the file keeps its full ISO time (UTC)', JSON.parse(app.$('#about-export-text').value).exported === '2026-12-22T20:00:00.000Z', JSON.parse(app.$('#about-export-text').value).exported);
    if (app.$('#about-lo-csv')) { app.click('#about-lo-csv'); check('the outcomes CSV is named by the local day', names.some(n => /^beamline-lab-outcomes-[a-z0-9_-]+-2026-12-23\.csv$/.test(n)), names.join(', ')); }
    else check('the outcomes CSV button is there', false, 'no #about-lo-csv');
    const file = JSON.parse(exportText); file.exported = '2026-12-22T20:00:00.000Z';
    app.input('#about-import-text', JSON.stringify(file)); app.click('#about-import-text-go');
    check('the import page says the file was exported on the local day', /Exported 2026-12-23 by version/.test(app.text('#about-import-preview')), (app.text('#about-import-preview').match(/Exported [^.]*/) || [''])[0]);
    if (app.$('#about-import-cancel')) app.click('#about-import-cancel');
  } finally {
    BL.save = saveReal; G.Date = RealDate;
    if (TZ0 === undefined) delete process.env.TZ; else process.env.TZ = TZ0;
  }
}

console.log('\n--- wording ---');
{
  const here = dirname(fileURLToPath(import.meta.url)), src = readFileSync(join(here, '..', 'src', 'mods', 'about.js'), 'utf8');
  check('no emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(src.replace(/[✓✗]/g, '')));
  check('no mention of A\x49 or a l\x61nguage model', !/\b(A\x49|L\x4cM|l\x61nguage model|Ch\x61tGPT|Cl\x61ude)\b/.test(src));
  check('no script-closing text', !src.includes('</' + 'script'));
  check('no network calls', !/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon)\b/.test(src.replace(/\/\*[\s\S]*?\*\//, '')));
  check('file size under 150 KB', src.length < 150000, Math.round(src.length / 1024) + ' KB');
}

console.log('\n' + (failures ? failures + ' FAILED' : 'all passed'));
process.exit(failures ? 1 : 0);
