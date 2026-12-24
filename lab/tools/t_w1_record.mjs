// Wave 1, owner B (the record), items 1 and 2.   node tools/t_w1_record.mjs
//   1. Progress must not count attendance: a lesson is read at its end, a question is secure when its latest answer was right,
//      "attempted" and "secure" are separate figures, older saved progress loads and never rises, the plan ticks follow the
//      same rule, a tutorial is not finished by reaching its take-away, and the page states the rule in one sentence.
//   2. Own data kept on this device is not written into the exported progress file unless the trainee ticks a box that says what
//      it contains; an older file that holds such data still imports.
// Before this change (review R5 D2): opening a lesson set "read", and ten wrong answers gave 45 % on a module with a lesson,
// questions and a practical. Each check below fails on that code.
import { boot } from './dom.mjs';
let fails = 0, checks = 0;
const ok = (cond, what, info) => { checks++; if (!cond) { fails++; console.log('FAIL  ' + what + (info !== undefined ? '   ' + info : '')); } else console.log('ok    ' + what + (info !== undefined ? '   ' + info : '')); };

const app = boot({ mods: 'all', content: 'all', quiet: true });
const mine = app.errors.filter(e => ['mods/plan.js', 'mods/learn.js', 'mods/about.js', 'import.js', 'syllabus.js'].indexOf(e.file) >= 0);
if (mine.length) { console.log(mine); process.exit(1); }
for (const e of app.errors.filter(e => mine.indexOf(e) < 0)) console.log('note: ' + e.file + ' did not load (not part of this test)');
const BL = app.BL, P = BL.plan, S = BL.syllabus, Q = BL.quiz;
const J = x => JSON.stringify(x);
const reset = () => { BL.store.reset(); BL.store.set('role', 'romp'); };
const sentences = t => (String(t).trim().match(/[.!?](\s|$)/g) || []).length;

// a capture of the end-of-lesson watcher: the page asks an IntersectionObserver to watch the marker after the lesson
const watchers = [];
globalThis.IntersectionObserver = class { constructor(cb) { this.cb = cb; this.off = false; watchers.push(this); } observe(el) { this.el = el; } disconnect() { this.off = true; } unobserve() {} takeRecords() { return []; } };
const reach = (visible) => { const w = watchers[watchers.length - 1]; w.cb([{ isIntersecting: visible, target: w.el }], w); };

// ---- a module with a lesson, questions and a practical, and the questions of its topics
const bank = id => BL.BANK.find(q => q.id === id);
const qsOf = m => { const out = []; for (const t of (m.topics || [m.id])) { const c = S.counts(t); for (const id of c.mc) out.push(bank(id)); } return out.filter(Boolean); };
const M = S.all().filter(m => !m.supersededBy && Array.isArray(m.topics) && m.topics.length && qsOf(m).length >= 12 && (m.links || []).length + (m.scenes || []).length > 0)[0];
if (!M) { console.log('FAIL  no module with 12 multiple-choice questions and a practical to test with'); process.exit(1); }
const qs = qsOf(M).slice(0, 10);
const weightsOf = p => 0.2 + ((M.links || []).length + (M.scenes || []).length + (M.assign || []).length ? 0.25 : 0) + (p.total ? 0.35 : 0) + (p.tutorials ? 0.2 : 0);
console.log('module under test: ' + M.id + ' (' + qsOf(M).length + ' multiple-choice questions in its topics)');

// ---------- 1a. opening a lesson is not reading it ----------
reset();
app.visit('module-' + M.id);
let p = BL.moduleProgress(M);
ok(p.value === 0 && p.read === false && p.opened === true, 'opening a lesson: progress stays 0, the lesson is "opened" and not "read"', 'value ' + p.value + ', read ' + p.read + ', opened ' + p.opened);
ok(!BL.missions.state('home-firstlesson').done, 'opening a lesson does not complete "Read your first lesson"');
const w0 = watchers[watchers.length - 1];
ok(!!w0 && w0.el && w0.el.id === 'mod-end', 'the page watches a marker after the last line of the lesson (#mod-end)');
ok(/not yet read to the end/.test(app.text('#mod-progress-panel')), 'the progress panel says the lesson is opened, not yet read to the end');
reach(false);
ok(!BL.moduleProgress(M).read, 'the marker out of view credits nothing');

// ---------- 1b. reaching the end counts ----------
reach(true);
p = BL.moduleProgress(M);
const w1 = weightsOf(p);
ok(p.read === true && Math.abs(p.value - 0.2 / w1) < 1e-9, 'scrolling to the end of the lesson: read, worth 0.20 of the module weight', 'value ' + p.value.toFixed(4) + ', expected ' + (0.2 / w1).toFixed(4));
ok(BL.missions.state('home-firstlesson').done, 'reaching the end completes "Read your first lesson"');
ok(/Lesson read to the end/.test(app.text('#mod-progress-panel')), 'the progress panel updates when the end is reached');
ok(watchers[watchers.length - 1].off === true, 'the watcher stops once the end is reached');
app.visit('module-' + M.id); const wA = watchers[watchers.length - 1]; app.visit('home');
ok(wA.off === true, 'leaving the page stops its watcher');

// ---------- 1c. ten wrong answers are attempted, not progress; right ones are secure; the latest answer decides ----------
reset(); BL.touchModule(M.id, 'opened');
const before = BL.moduleProgress(M).value;
for (const q of qs) Q.record(q, 0);
p = BL.moduleProgress(M);
ok(p.attempted === 10 && p.tried === 10 && p.secure === 0 && p.value === before, 'ten wrong answers: attempted 10, secure 0, progress unchanged', 'value ' + before + ' -> ' + p.value + ' (the old rule gave +' + (0.35 * 10 / Math.min(p.total, 20) / weightsOf(p)).toFixed(2) + ')');
for (const q of qs) Q.record(q, 2);
p = BL.moduleProgress(M);
const gain = 0.35 * Math.min(1, 10 / Math.min(p.total, 20)) / weightsOf(p);
ok(p.secure === 10 && p.attempted === 10 && Math.abs(p.value - gain) < 1e-9, 'the same ten answered right: secure 10, progress rises by the question share', 'value ' + p.value.toFixed(4) + ', expected ' + gain.toFixed(4));
Q.record(qs[0], 0);
p = BL.moduleProgress(M);
ok(p.secure === 9 && p.attempted === 10, 'a right answer followed by a wrong one is attempted but not secure (the latest attempt decides)');
Q.record(qs[0], 2);
ok(BL.moduleProgress(M).secure === 10, 'and secure again after a right answer');

// the figures a trainee sees: attempted and secure are separate
app.visit('module-' + M.id);
ok(new RegExp('attempted: 10 of \\d+; secure: 10 of \\d+').test(app.text('#mod-progress-panel')), 'the module page shows "attempted" and "secure" separately', app.text('#mod-progress-panel').replace(/\s+/g, ' ').slice(0, 160));
app.visit('home');
ok(/Questions attempted/.test(app.text('#home-tiles')) && /Questions secure/.test(app.text('#home-tiles')), 'the home page shows "attempted" and "secure" tiles');

// ---------- 1d. saved progress from before the change loads and never rises ----------
// The formula as it was before 7 Dec 2026: read = page opened (flag read), questions = any answered, whatever the answer.
function oldValue(m) {
  const all = BL.store.get('modules', {}), ids = [m.id].concat(S.all().filter(o => o.supersededBy && String(o.supersededBy) === String(m.id)).map(o => o.id));
  const p = {}; for (const id of ids) { const o = all[id]; if (o) for (const k of Object.keys(o)) if (o[k]) p[k] = o[k]; }
  const rec = BL.store.get('quiz', {}) || {}, seen = rec.seen || {}, sa = rec.sa || {}, as = BL.store.get('assign', {}) || {};
  let tot = 0, tried = 0; const topics = Array.isArray(m.topics) && m.topics.length ? m.topics.map(String) : [String(m.id)];
  for (const t of topics) { const c = S.counts(t); for (const k of ['mc', 'sa', 'wp']) for (const id of c[k]) { tot++; if ((seen[id] && seen[id].n) || sa[id]) tried++; } }
  const hasLab = (m.scenes || []).length + (m.links || []).length > 0, nAs = (m.assign || []).length, adone = (m.assign || []).filter(a => as[a] && as[a].done).length, parts = [[0.2, p.read ? 1 : 0]];
  if (hasLab || nAs) parts.push([0.25, ((hasLab ? (p.lab ? 1 : 0) : 0) + (nAs ? adone / nAs : 0)) / ((hasLab ? 1 : 0) + (nAs ? 1 : 0))]);
  if (tot) parts.push([0.35, Math.min(1, tried / Math.min(tot, 20))]);
  const tuts = S.tutorialsFor(m), td = tuts.filter(t => S.tutorialDone(t.id, p)).length;
  if (tuts.length) parts.push([0.2, p.tutorial === true ? 1 : td / tuts.length]);
  let w = 0, v = 0; for (const x of parts) { w += x[0]; v += x[0] * x[1]; }
  return w ? Math.min(1, v / w) : 0;
}
reset();
{
  const mods = {}, seen = {}, sa = {};
  for (const m of S.all()) { mods[m.id] = { read: true, lab: true, t: 1700000000000 }; }
  let i = 0;
  for (const q of BL.BANK) { if (q.kind === 'sa') continue; i++; if (q.kind === 'wp') continue; seen[q.id] = i % 3 === 0 ? { n: 2, ok: 2, t: 1700000000000 } : i % 3 === 1 ? { n: 1, ok: 0, last: 0, t: 1700000000000 } : { n: 3, ok: 2, last: 1, t: 1700000000000 }; }
  for (const q of BL.BANK) if (q.kind === 'sa') sa[q.id] = { score: 1, marks: 5, t: 1700000000000, n: 1, frac: 0.2 };
  BL.store.set('modules', mods); BL.store.set('quiz', { seen: seen, sa: sa, wp: {}, srs: {}, calc: {}, papers: [] });
  let rose = 0, fell = 0, same = 0, worst = 0, n = 0;
  for (const m of S.all()) { if (m.supersededBy) continue; n++; const o = oldValue(m), nw = BL.moduleProgress(m).value; if (nw > o + 1e-12) rose++; else if (nw < o - 1e-12) { fell++; worst = Math.max(worst, o - nw); } else same++; }
  ok(n > 50 && rose === 0, 'an older saved record loads and no module\'s progress rises (' + n + ' modules: ' + fell + ' fall, ' + same + ' unchanged, none rise; largest fall ' + worst.toFixed(2) + ')');
  ok(fell > 0, 'older records that only opened lessons and answered wrongly fall to the honest figure');
  // the older record is read from storage, not from a fresh state: round trip through a progress file
  const env = BL.about.buildExport(BL.about.readAll(), new Date(2026, 11, 7));
  const parsed = BL.about.parseProgress(JSON.stringify(env));
  ok(parsed.ok && Object.keys(parsed.state.modules).length === S.all().length, 'a file with the older records still imports');
}

// ---------- 1e. the study plan ticks by the same rule ----------
reset();
P.clock = () => new Date(2026, 11, 1, 9, 0, 0).getTime();
P.build({ start: '2026-12-01', hours: 6, targets: [{ id: 'g1', title: 'Written examination', date: '2027-03-15', kind: 'exam' }] });
const pl = P.get(), mi = pl.items.find(x => x.kind === 'module'), mod1 = S.all().find(x => String(x.id) === mi.ref);
BL.touchModule(mi.ref, 'opened');
ok(!P.isDone(mi), 'plan: opening a module does not tick its reading item');
BL.touchModule(mi.ref, 'read');
ok(P.isDone(mi), 'plan: reaching the end of the lesson ticks it');
const qi = pl.items.find(x => x.kind === 'questions' && qsOf({ topics: [x.ref] }).length >= 10), qset = qsOf({ topics: [qi.ref] }).slice(0, 10);
for (const q of qset) Q.record(q, 0);
ok(!P.isDone(qi), 'plan: ten wrong answers do not tick a question set');
for (const q of qset) Q.record(q, 2);
ok(P.isDone(qi), 'plan: ten right at the latest answer tick it');
Q.record(qset[0], 0);
ok(!P.isDone(qi), 'plan: one of them answered wrong again takes the tick back');
app.visit('plan');
ok(/scrolled to its end/.test(app.text('#plan-tick-rule')) && sentences(app.text('#plan-tick-rule')) === 1, 'the plan page states the tick rule in one sentence', app.text('#plan-tick-rule').slice(0, 80) + '...');

// ---------- 1f. a tutorial is not finished by reaching its take-away ----------
BL.addTutorial({ id: 'tw1rec', title: 'Record test tutorial', area: 'beams', level: 1, minutes: 5, summary: 'S', modules: ['photons'], steps: [
  { h: 'One', body: 'b', ask: { q: 'Number', ans: 1.5, tol: 0.15, unit: 'cm' } },
  { h: 'Two', body: 'b', ask: { q: 'Say why', model: 'the model' } }], wrap: 'Take away' });
reset();
app.visit('tutorial-tw1rec');
app.click('#tut-rail-wrap');
let ts = BL.store.get('tutorials', {}).tw1rec || {};
ok(!!app.$('#tut-wrapup') && !ts.done && !((BL.store.get('modules', {}).photons || {}).tutorial), 'jumping to the take-away does not finish the tutorial or credit its module', 'done ' + ts.done);
app.click('#tut-rail-0'); app.input('#tut-in-0-0', '9'); app.click('#tut-check-0-0'); app.click('#tut-rail-1'); app.click('#tut-model-1-0');
app.click('#tut-rail-wrap');
ts = BL.store.get('tutorials', {}).tw1rec || {};
ok(!ts.done, 'a wrong number and a look at the model answer do not finish it');
app.click('#tut-rail-0'); app.input('#tut-in-0-0', '1.5'); app.click('#tut-check-0-0'); app.click('#tut-rail-wrap');
ts = BL.store.get('tutorials', {}).tw1rec || {};
ok(ts.done === true && (BL.store.get('modules', {}).photons || {}).tutorial === true, 'one right number out of two questions (half) finishes it and credits the module');

// ---------- 1f2. a written answer counts once it holds at least 12 letters or digits (W1R-13) ----------
// Before: any text counted, so one character per question worked a tutorial through. Until written answers are compared with the
// model answer, the box asks for a few words and says that the answer is not marked.
BL.addTutorial({ id: 'tw1wr', title: 'Written answers test', area: 'beams', level: 1, minutes: 5, summary: 'S', modules: ['photons'], steps: [
  { h: 'One', body: 'b', ask: { q: 'Say why one', model: 'the model one' } },
  { h: 'Two', body: 'b', ask: { q: 'Say why two', model: 'the model two' } }], wrap: 'Take away' });
{
  const doneNow = () => (BL.store.get('tutorials', {}).tw1wr || {}).done === true;
  const wrapAfter = (a, b) => { reset(); app.visit('tutorial-tw1wr'); app.input('#tut-text-0-0', a); app.click('#tut-rail-1'); app.input('#tut-text-1-0', b); app.click('#tut-rail-wrap'); };
  reset(); app.visit('tutorial-tw1wr');
  ok(!!app.$('#tut-hint-0-0') && app.text('#tut-hint-0-0') === 'Write your answer, then compare it with the model answer and mark it yourself; the mark is not checked.', 'the written box says what it needs and that the mark is the trainee\'s own', app.$('#tut-hint-0-0') ? app.text('#tut-hint-0-0') : 'no #tut-hint-0-0');
  wrapAfter('a', 'b');
  ok(!doneNow(), 'one character in each written box does not finish the tutorial');
  wrapAfter('abcdefghijk', 'abcdefghijk');
  ok(!doneNow(), 'eleven letters in each box does not finish it');
  wrapAfter('a b c d e f g h i j k !!!', '..........  ,,,,,,,');
  ok(!doneNow(), 'spaces and punctuation are not counted (eleven letters, and only punctuation)');
  wrapAfter('abcdefghijkl', 'xyz');
  ok(!doneNow(), 'twelve letters in one of the two boxes with no mark do not finish it (the answer is compared with the model answer and marked: t_w2a_record.mjs)');
  wrapAfter('123456789012', 'x');
  ok(!doneNow(), 'twelve digits with no mark do not finish it either');
  reset(); app.visit('tutorial-tw1wr'); app.input('#tut-text-0-0', '123456789012'); app.click('#tut-model-0-0'); app.click('#tut-mark-0-0-1'); app.click('#tut-rail-wrap');
  ok(doneNow(), 'twelve digits, compared with the model answer and marked partly (half of the questions): finishes it');
  // an older record that finished it with a short answer stays finished, on the page and in the saved state
  reset();
  BL.store.set('tutorials', { tw1wr: { step: 0, max: 1, done: true, a: { '0.0': { text: 'x' } } }, _f: {} });
  app.visit('tutorial-tw1wr'); app.click('#tut-rail-wrap');
  ok(doneNow() && /Finished/.test(app.text('#tut-progress')), 'a tutorial already recorded as finished stays finished, with a one-character answer', app.text('#tut-progress'));
}

// ---------- 1g. the rule on the home and module pages, in one sentence ----------
reset(); app.visit('home');
ok(sentences(app.text('#home-progress-rule')) === 1 && /scroll to its end/.test(app.text('#home-progress-rule')) && /latest answer/.test(app.text('#home-progress-rule')), 'the home page states the rule in one sentence', app.text('#home-progress-rule').slice(0, 90) + '...');
app.visit('module-' + M.id);
ok(app.text('#mod-progress-rule') === S.progressRule && sentences(S.progressRule) === 1, 'the module page states the same sentence');

// ---------- 1h. one counting rule, and each page says which set it counts (W1R-10, W1F-05) ----------
// Before: the About page counted only multiple-choice records as tried, the home page also written and worked answers (24 against 18),
// and later, with a pathway chosen, the home page counted the pathway's questions and the About page the whole bank under one label
// (3 / 1016 against 5 / 2033). Now one function, BL.syllabus.countRecord, counts; the home page says "your pathway"; the About page
// gives "your pathway" (equal to the home page) and "whole bank" (equal to the Questions page).
{
  reset();
  const inPath = q => S.topicServes(q.t), kindOf = q => (q.kind === 'sa' ? 'sa' : q.kind === 'wp' ? 'wp' : 'mc');
  const pick = (k, n, inside) => BL.BANK.filter(q => kindOf(q) === k && inPath(q) === inside).slice(0, n);
  const mc = pick('mc', 6, true), sa = pick('sa', 3, true), wp = pick('wp', 2, true), outMc = pick('mc', 3, false), outSa = pick('sa', 1, false);
  const rec = { seen: {}, sa: {}, wp: {}, srs: {}, calc: {}, papers: [] };
  mc.forEach((q, j) => { rec.seen[q.id] = j < 2 ? { n: 2, ok: 2, last: true } : { n: 3, ok: 0, last: false }; });     // 2 secure, 4 attempted
  sa.forEach((q, j) => { rec.sa[q.id] = j === 0 ? { score: 5, marks: 5 } : { score: 1, marks: 5 }; });                   // 1 secure (80 % or more), 2 attempted
  wp.forEach((q, j) => { rec.wp[q.id] = j === 0 ? { n: 1, ok: 1, last: 2 } : { n: 2, ok: 0, last: 0 }; });                // 1 secure, 1 attempted
  outMc.forEach((q, j) => { rec.seen[q.id] = j === 0 ? { n: 1, ok: 1, last: true } : { n: 1, ok: 0, last: false }; });    // outside the pathway: 1 secure, 2 attempted
  outSa.forEach(q => { rec.sa[q.id] = { score: 1, marks: 5 }; });                                                           // and 1 attempted
  const attempted = mc.length + sa.length + wp.length, secure = 2 + 1 + 1, allAttempted = attempted + outMc.length + outSa.length, allSecure = secure + 1;
  ok(mc.length === 6 && sa.length === 3 && wp.length === 2 && outMc.length === 3 && outSa.length === 1, 'the hand-built record has multiple-choice, written and worked answers, inside and outside the pathway', mc.length + ' + ' + sa.length + ' + ' + wp.length + ' in; ' + outMc.length + ' + ' + outSa.length + ' out');
  BL.store.set('quiz', rec);
  const pair = (txt, label) => { const m = new RegExp(label + '\\s*(\\d+) / (\\d+)').exec(txt.replace(/\s+/g, ' ')); return m ? [+m[1], +m[2]] : null; };
  const both = (txt, suffix) => ({ attempted: pair(txt, 'Questions attempted' + suffix), secure: pair(txt, 'Questions secure' + suffix) });
  app.visit('home');
  const home = both(app.text('#home-tiles'), ', your pathway|\\(your pathway\\)|');
  const homePath = both(app.text('#home-tiles'), ' \\(your pathway\\)');
  ok(!!homePath.attempted && homePath.attempted[0] === attempted && homePath.secure[0] === secure && homePath.attempted[1] === S.questionPool().questions.length, 'home page: the pathway’s set is named, and the figures count it (' + attempted + ' attempted, ' + secure + ' secure; written and worked answers count)', J(homePath));
  app.visit('about-progress');
  const sheet = app.text('#about-sheet'), aPath = both(sheet, ', your pathway'), aAll = both(sheet, ', whole bank');
  ok(!!aPath.attempted && J(aPath) === J(homePath), 'About page: the “your pathway” line equals the home page’s numerator and denominator', J(aPath));
  ok(!!aAll.attempted && aAll.attempted[0] === allAttempted && aAll.secure[0] === allSecure && aAll.attempted[1] === BL.BANK.length, 'About page: the “whole bank” line counts every answer, inside and outside the pathway', J(aAll));
  app.visit('questions');
  ok(Q && app.$('#qz-t-tried') && J(pair(app.text('#qz-t-tried'), 'Attempted')) === J(aAll.attempted) && /Attempted/.test(app.text('#qz-t-tried')) && /Secure/.test(app.text('#qz-t-right')) && !/Tried|Right at last/.test(app.text('#view')), 'the Questions page says Attempted and Secure, and its attempted figure equals the whole-bank line', app.text('#qz-t-tried'));
  ok(app.text('#quiz-progress-rule') === S.progressRule, 'the Questions page states the same one-sentence rule');
  const st = BL.about.readAll(), file = BL.about.parseProgress(JSON.stringify(BL.about.buildExport(st, new Date(2026, 11, 8))));
  const sum = BL.about.summarise(file.state);
  ok(J([sum.q.attempted, sum.q.secure]) === J([allAttempted, allSecure]) && !!sum.q.pathway && J([sum.q.pathway.attempted, sum.q.pathway.secure, sum.q.pathway.total]) === J([attempted, secure, homePath.attempted[1]]), 'the progress file’s summary carries both lines', J({ all: [sum.q.attempted, sum.q.secure], path: sum.q.pathway }));
  app.visit('about-progress');
  app.$('#about-import-text').value = JSON.stringify(BL.about.buildExport(st, new Date(2026, 11, 8))); app.click('#about-look-text');
  ok(J(both(app.text('#about-import-preview'), ', pathway of the file')) === J(aPath) && !/Questions tried/.test(sheet + app.text('#about-import-preview')), 'the preview of the file shows the same lines, and no page says “tried”');
  const rows = BL.MODULES.filter(m => !m.supersededBy).map(m => [m, BL.moduleProgress(m), sum.rows.find(r => r.id === m.id)]);
  const bad = rows.filter(([m, p, r]) => !r || r.attempted !== p.attempted || r.secure !== p.secure || r.total !== p.total);
  ok(rows.length > 50 && bad.length === 0, 'every module row on the About page counts as the module page does (attempted, secure, total)', bad.length ? bad.slice(0, 3).map(([m, p, r]) => m.id + ' ' + J({ about: r && [r.attempted, r.secure, r.total], module: [p.attempted, p.secure, p.total] })).join('; ') : rows.length + ' modules');
  ok(typeof S.countRecord === 'function' && J(S.countRecord(rec, BL.BANK)) === J({ total: BL.BANK.length, attempted: allAttempted, secure: allSecure }), 'BL.syllabus.countRecord(record, questions) is the one counting function', typeof S.countRecord === 'function' ? J(S.countRecord(rec, BL.BANK)) : 'missing');
}

// ---------- 2. own data stays out of the progress file unless the trainee ticks the box ----------
const MARK = 'SECRETMEASUREMENT';
const own = { owndata: { tank: JSON.stringify({ kind: 'table', name: MARK, columns: [], rows: [[1, 2]] }) }, beams: { tab: 'x', kept: [{ name: MARK, x: [1, 2], y: [3, 4] }] }, ctcal: { source: 'own phantom', points: [[0, 0]], measured: [[0, MARK]] } };
const prog = { quiz: { seen: { 'x-1': { n: 1, ok: 1, last: 1 } }, sa: {}, calc: {} }, modules: { photons: { read: true, end: true } }, ctcal0: 1 };
const full = Object.assign({}, prog, own), snapshot = JSON.stringify(full);
let env = BL.about.buildExport(full, new Date(2026, 11, 7));
let text = JSON.stringify(env);
ok(text.indexOf(MARK) < 0 && !env.state.owndata && !(env.state.beams && 'kept' in env.state.beams) && !env.state.ctcal, 'by default the export holds none of the three places own data is kept', Object.keys(env.state).join(','));
ok(env.state.beams && env.state.beams.tab === 'x' && env.state.quiz && env.state.modules && env.ownData === false, 'it keeps the progress and the page settings (beams.tab), and says it holds no own data');
ok(JSON.stringify(full) === snapshot, 'building an export does not change the state it is built from');
const simCal = BL.about.buildExport(Object.assign({}, prog, { ctcal: { points: [[0, 0]], kvp: 120 } }), new Date());
ok(!!simCal.state.ctcal, 'a CT calibration made from the program\'s own simulation is not own data and stays');
env = BL.about.buildExport(full, new Date(2026, 11, 7), { ownData: true });
ok(JSON.stringify(env).indexOf(MARK) >= 0 && !!env.state.owndata && env.state.beams.kept.length === 1 && !!env.state.ctcal && env.ownData === true, 'with the box ticked the file carries all three and says so');
ok(BL.about.parseProgress(JSON.stringify(env)).ok && BL.about.parseProgress(JSON.stringify(BL.about.buildExport(full, new Date()))).ok, 'both files pass the importer\'s checks');
// a file made before this change: own data inside, no ownData field, the old check value
const oldEnv = { app: 'beamline-lab', format: 1, exported: '2026-11-20T10:00:00.000Z', version: '2.0', build: null, state: full }; oldEnv.check = (() => { let a = 2166136261; const s = JSON.stringify(full); for (let i = 0; i < s.length; i++) { a ^= s.charCodeAt(i); a = Math.imul(a, 16777619) >>> 0; } return ('00000000' + a.toString(16)).slice(-8); })();
const pr = BL.about.parseProgress(JSON.stringify(oldEnv));
ok(pr.ok && !!pr.state.owndata && pr.state.beams.kept.length === 1, 'an older progress file that holds own data still imports, own data and all');

// the page: the box appears only when own data is kept, says what it holds, and rebuilds the file
reset(); app.visit('about-progress');
ok(!app.$('#about-export-own'), 'no box when nothing is kept on this device');
BL.importer.remember('tank', { kind: 'table', name: MARK, columns: [{ name: 'x' }], rows: [[1], [2]] }, true);
BL.store.set('quiz', { seen: { 'x-1': { n: 1, ok: 1, last: 1 } }, sa: {}, calc: {} });
app.visit('about-progress');
const box = app.$('#about-export-own');
ok(!!box && box.checked === false, 'when own data is kept the export page shows an unticked box');
ok(/Include my own measured data/.test(app.text('#about-export-own-box')) && /files and tables loaded into the simulators/.test(app.text('#about-export-own-box')) && /characters/.test(app.text('#about-export-own-box')) && /instructor/.test(app.text('#about-export-own-box')), 'the box says what it contains, how large it is and who should not get it', app.text('#about-export-own-box').slice(0, 100) + '...');
let shown = app.$('#about-export-text').value;
ok(shown.indexOf(MARK) < 0 && /"ownData": false/.test(shown) && shown.indexOf('"quiz"') >= 0, 'unticked: the file text holds the progress and not the own data');
app.$('#about-export-own').checked = true; app.fire('#about-export-own', 'change');
shown = app.$('#about-export-text').value;
ok(shown.indexOf(MARK) >= 0 && /"ownData": true/.test(shown) && app.$('#about-export-own').checked === true, 'ticked: the file text now holds the own data and says so');
app.$('#about-export-own').checked = false; app.fire('#about-export-own', 'change');
ok(app.$('#about-export-text').value.indexOf(MARK) < 0, 'unticked again: it is out of the file');
// importing a file that holds own data tells the trainee, and importing an older one works through the page
app.$('#about-import-text').value = JSON.stringify(oldEnv); app.click('#about-look-text');
ok(!!app.$('#about-import-preview') && !!app.$('#about-import-own') && /measured data its owner chose to keep/.test(app.text('#about-import-own')), 'looking at an older file that holds own data says so');
app.$('#about-import-text').value = JSON.stringify(oldEnv); app.click('#about-import-text-go'); app.click('#about-import-confirm');
ok(Object.keys(BL.store.get('owndata', {})).indexOf('tank') >= 0 && JSON.stringify(BL.store.get('owndata', {})).indexOf(MARK) >= 0, 'importing the older file restores its own data on this device');

console.log('\n' + (fails ? fails + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed'));
process.exit(fails ? 1 : 0);
