// Wave 2a, owner R (the record), items 1 to 5.   node tools/t_w2a_record.mjs
//   5. A number the program cannot read is told beside the field: a message, aria-invalid on the field, aria-describedby to the
//      message, all cleared by a good entry; the assignment's check result is said once through the status region.
//   1. A written answer in a practical is compared with the model answer and self-marked; only a mark of covered or partly counts.
//   2. A module's practical share is the share of its practical questions that are secure (a right number 1, covered 1, partly 0.5).
//   3. An optional learner name or ID, kept in the progress file only when the trainee ticks the box.
//   4. A summary by learning outcome, from the one mapping the Curriculum map uses, with a CSV.
import { boot } from './dom.mjs';
import { readFileSync } from 'node:fs';
let fails = 0, checks = 0;
const ok = (cond, what, info) => { checks++; if (!cond) { fails++; console.log('FAIL  ' + what + (info !== undefined ? '   ' + info : '')); } else console.log('ok    ' + what + (info !== undefined ? '   ' + info : '')); };

const app = boot({ mods: 'all', content: 'all', quiet: true });
const mine = app.errors.filter(e => ['mods/plan.js', 'mods/learn.js', 'mods/about.js', 'assign.js', 'syllabus.js'].indexOf(e.file) >= 0);
if (mine.length) { console.log(mine); process.exit(1); }
for (const e of app.errors.filter(e => mine.indexOf(e) < 0)) console.log('note: ' + e.file + ' did not load (not part of this test)');
const BL = app.BL, S = BL.syllabus;
const J = x => JSON.stringify(x);
const reset = () => { BL.store.reset(); BL.store.set('role', 'romp'); };
const attr = (sel, k) => { const e = app.$(sel); return e ? e.getAttribute(k) : undefined; };

// the status region: collect what the page says through it
const said = [];
const realAnn = BL.ui.announce, realRes = BL.ui.announceResults;
BL.ui.announce = (t, o) => { said.push(String(t)); };
BL.ui.announceResults = t => { said.push(String(t)); };

// ---------- 5. unreadable numbers: the message beside the field, in a practical and in an assignment ----------
BL.addTutorial({ id: 'tw2a5', title: 'Number test tutorial', area: 'beams', level: 1, minutes: 5, summary: 'S', modules: ['photons'], steps: [
  { h: 'One', body: 'b', ask: { q: 'Number', ans: 1.5, tol: 0.15, unit: 'cm' } },
  { h: 'Two', body: 'b', ask: { q: 'Say why', model: '<p>the model</p>' } }], wrap: 'Take away' });
{
  reset(); app.visit('tutorial-tw2a5');
  const f = '#tut-in-0-0', msg = '#tut-err-0-0';
  ok(!app.$(msg) && attr(f, 'aria-invalid') === null && attr(f, 'aria-describedby') === null, 'practical: before any entry the number box has no message, no aria-invalid and no aria-describedby');
  said.length = 0;
  app.input(f, 'abc'); app.click('#tut-check-0-0');
  ok(!!app.$(msg) && /number/i.test(app.text(msg)), 'practical: an unreadable entry puts a message beside the field', app.$(msg) ? app.text(msg) : 'no #tut-err-0-0');
  ok(attr(f, 'aria-invalid') === 'true' && attr(f, 'aria-describedby') === 'tut-err-0-0', 'practical: the field is aria-invalid and aria-describedby points to the message', attr(f, 'aria-invalid') + ' / ' + attr(f, 'aria-describedby'));
  ok(said.filter(t => /number/i.test(t)).length === 1, 'practical: the message is also said once through the status region', J(said));
  ok(!BL.store.get('tutorials', {}).tw2a5.a['0.0'].n, 'practical: an unreadable entry is not counted as an attempt');
  app.input(f, ''); app.click('#tut-check-0-0');
  ok(!!app.$(msg) && attr(f, 'aria-invalid') === 'true', 'practical: an empty entry is also told beside the field');
  app.input(f, '1,6'); app.click('#tut-check-0-0');
  ok(!app.$(msg) && attr(f, 'aria-invalid') === null && attr(f, 'aria-describedby') === null, 'practical: a readable entry clears the message, aria-invalid and aria-describedby');
  app.input(f, '9'); app.click('#tut-check-0-0');
  ok(!app.$(msg) && attr(f, 'aria-invalid') === null, 'practical: a readable but wrong number is not an invalid entry (the feedback says so)');
}
{
  // the assignment: the first step of "hvl" (a number)
  reset(); app.visit('assignment-hvl');
  const f = '#as-hvl-0', msg = '#as-err-hvl-0';
  ok(!app.$(msg) && attr(f, 'aria-invalid') === null && attr(f, 'aria-describedby') === null, 'assignment: before any entry the number box has no message, no aria-invalid and no aria-describedby');
  said.length = 0;
  app.input(f, 'abc'); app.click('#as-check-hvl-0');
  ok(!!app.$(msg) && /number/i.test(app.text(msg)), 'assignment: an unreadable entry puts a message beside the field', app.$(msg) ? app.text(msg) : 'no #as-err-hvl-0');
  ok(attr(f, 'aria-invalid') === 'true' && attr(f, 'aria-describedby') === 'as-err-hvl-0', 'assignment: the field is aria-invalid and aria-describedby points to the message');
  ok(said.filter(t => /number/i.test(t)).length === 1, 'assignment: the message is said once through the status region', J(said));
  app.input(f, '100'); app.click('#as-check-hvl-0');
  ok(!app.$(msg) && attr(f, 'aria-invalid') === null && attr(f, 'aria-describedby') === null, 'assignment: a readable entry clears the message, aria-invalid and aria-describedby');
  ok(said.some(t => /^Step 1: your answer agrees$/.test(t)), 'assignment: the check result is said through the polite status region (one queue)', J(said));
  app.input('#as-hvl-1', 'abc'); app.click('#as-check-hvl-1');
  ok(!!app.$('#as-err-hvl-1') && attr('#as-hvl-1', 'aria-invalid') === 'true', 'assignment: the second step keeps its own message');
}

// ---------- 1. a written answer is compared with the model answer and self-marked ----------
// Before: a written answer counted once it held 12 letters or digits, and the model answer opened without an answer. Now it opens by
// "Compare with the model answer" (once 12 letters or digits are written) or "Show the model answer without answering" (recorded as
// seen first), the page shows both answers together, asks for a self-mark, and only a mark of covered or partly counts.
BL.addTutorial({ id: 'tw2a1', title: 'Written marks test', area: 'beams', level: 1, minutes: 5, summary: 'S', modules: ['photons'], steps: [
  { h: 'One', body: 'b', ask: { q: 'Say why one', model: '<p>MODELONE words</p>' } },
  { h: 'Two', body: 'b', ask: { q: 'Say why two', model: '<p>MODELTWO words</p>' } }], wrap: 'Take away' });
const TUT1 = () => BL.TUTORIALS.find(t => t.id === 'tw2a1');
const rec1 = () => (BL.store.get('tutorials', {}).tw2a1 || { a: {} });
{
  const L = BL.learn, done1 = () => rec1().done === true, stepDone = k => L.stepDone(TUT1(), rec1(), k);
  const wrapAfter = (a, mkA, b, mkB) => {          // type, compare, mark on step 1 and step 2, then open the take-away
    reset(); app.visit('tutorial-tw2a1');
    app.input('#tut-text-0-0', a); app.click('#tut-model-0-0'); if (mkA !== null && mkA !== undefined && app.$('#tut-mark-0-0-' + mkA)) app.click('#tut-mark-0-0-' + mkA);
    app.click('#tut-rail-1');
    app.input('#tut-text-1-0', b); app.click('#tut-model-1-0'); if (mkB !== null && mkB !== undefined && app.$('#tut-mark-1-0-' + mkB)) app.click('#tut-mark-1-0-' + mkB);
    app.click('#tut-rail-wrap');
  };
  reset(); app.visit('tutorial-tw2a1');
  const SENT = 'Write your answer, then compare it with the model answer and mark it yourself; the mark is not checked.';
  ok(app.text('#tut-hint-0-0') === SENT, 'the line under the box says it in one sentence', app.text('#tut-hint-0-0'));
  ok(!!app.$('#tut-model-0-0') && /Compare with the model answer/.test(app.text('#tut-model-0-0')) && !!app.$('#tut-peek-0-0') && /Show the model answer without answering/.test(app.text('#tut-peek-0-0')), 'the box offers "Compare with the model answer" and "Show the model answer without answering"');
  ok(!app.$('#tut-mark-0-0') && !app.$('#tut-compare-0-0'), 'before the model answer is open there is no self-mark and no comparison');

  // one character
  app.input('#tut-text-0-0', 'a'); app.click('#tut-model-0-0');
  ok(!app.$('#tut-compare-0-0') && !app.$('#tut-mark-0-0') && !!app.$('#tut-gate-0-0') && /words of your own/.test(app.text('#tut-gate-0-0')), 'one character: "Compare" does not open the model answer and says what is needed', app.$('#tut-gate-0-0') ? app.text('#tut-gate-0-0') : 'no #tut-gate-0-0');
  ok(!stepDone(0) && !(rec1().a['0.0'] || {}).shown, 'one character: nothing is recorded as answered or shown');
  app.input('#tut-text-0-0', 'abcdefghijk'); app.click('#tut-model-0-0');
  ok(!app.$('#tut-compare-0-0'), 'eleven letters still do not open it');

  // twelve letters, no mark
  app.input('#tut-text-0-0', 'abcdefghijkl'); app.click('#tut-model-0-0');
  ok(!!app.$('#tut-compare-0-0') && /abcdefghijkl/.test(app.text('#tut-compare-0-0')) && /MODELONE/.test(app.text('#tut-compare-0-0')), 'twelve letters: the model answer opens beside the trainee\'s own answer', app.$('#tut-compare-0-0') ? app.text('#tut-compare-0-0').slice(0, 80) : 'none');
  ok(!!app.$('#tut-mark-0-0-2') && !!app.$('#tut-mark-0-0-1') && !!app.$('#tut-mark-0-0-0') && /I covered it/.test(app.text('#tut-mark-0-0-2')) && /Partly/.test(app.text('#tut-mark-0-0-1')) && /I missed it/.test(app.text('#tut-mark-0-0-0')), 'the self-mark is three plain buttons: I covered it, Partly, I missed it');
  ok(!stepDone(0) && rec1().a['0.0'].mk === undefined, 'twelve letters with no mark: the question does not count', J(rec1().a['0.0']));
  // each mark
  app.click('#tut-mark-0-0-2');
  let e = rec1().a['0.0'];
  ok(e.mk === 2 && typeof e.mt === 'number' && !e.sf && stepDone(0), 'marked covered: saved as mk 2 with the time, and the step counts', J(e));
  ok(attr('#tut-mark-0-0-2', 'aria-checked') === 'true' && attr('#tut-mark-0-0-1', 'aria-checked') === 'false', 'the chosen mark is shown (aria-checked)');
  app.click('#tut-mark-0-0-1');
  ok(rec1().a['0.0'].mk === 1 && stepDone(0) && S.askCredit({ ask: 1 }, null) === 0 && S.askCredit(TUT1().steps[0].ask, rec1().a['0.0']) === 0.5, 'the trainee can change it: partly counts, worth one half', J(rec1().a['0.0']));
  app.click('#tut-mark-0-0-0');
  ok(rec1().a['0.0'].mk === 0 && !stepDone(0) && S.askCredit(TUT1().steps[0].ask, rec1().a['0.0']) === 0, 'I missed it: saved as 0 and does not count');
  app.click('#tut-mark-0-0-2');
  ok(stepDone(0) && S.askCredit(TUT1().steps[0].ask, rec1().a['0.0']) === 1, 'changed back to covered: counts, worth one');
  ok(/self-marked/i.test(app.text('#tut-marked-0-0')), 'the page calls the mark self-marked', app.$('#tut-marked-0-0') ? app.text('#tut-marked-0-0') : 'no #tut-marked-0-0');
  // the model answer can be hidden again; the mark stays
  app.click('#tut-model-0-0');
  ok(!app.$('#tut-compare-0-0') && rec1().a['0.0'].mk === 2 && stepDone(0), 'hiding the model answer keeps the mark');

  // seen first, then marked covered
  reset(); app.visit('tutorial-tw2a1');
  app.click('#tut-peek-0-0');
  ok(!!app.$('#tut-compare-0-0') && /MODELONE/.test(app.text('#tut-compare-0-0')) && rec1().a['0.0'].shown === true && rec1().a['0.0'].sf === true, '"Show the model answer without answering" opens it and records that it was seen first', J(rec1().a['0.0']));
  ok(!stepDone(0), 'seen first and not yet marked: does not count');
  app.click('#tut-mark-0-0-2');
  e = rec1().a['0.0'];
  ok(e.mk === 2 && e.sf === true && stepDone(0) && S.askCredit(TUT1().steps[0].ask, e) === 0.5, 'seen first, then marked covered: counts at most as partly (credit 0.5)', J(e));
  ok(/partly/i.test(app.text('#tut-marked-0-0')) && /first/i.test(app.text('#tut-marked-0-0')), 'and says why', app.text('#tut-marked-0-0'));
  // an older record: the answer was shown but nothing was written (stored as { shown: true }), then marked covered: seen first, at most partly
  { const q = TUT1().steps[0].ask;
    ok(S.askCredit(q, { shown: true, mk: 2 }) === 0.5 && S.askCredit(q, { shown: true, text: 'short', mk: 2 }) === 0.5 && S.askCredit(q, { shown: true, text: 'a written answer of some length', mk: 2 }) === 1, 'an older record shown but not written, marked covered, counts as partly (0.5); written first (12 or more letters or digits), it counts 1');
    reset(); BL.store.set('tutorials', { _f: {}, tw2a1: { step: 0, max: 0, a: { '0.0': { shown: true } } } }); app.visit('tutorial-tw2a1');
    app.click('#tut-mark-0-0-2');
    ok(S.askCredit(q, rec1().a['0.0']) === 0.5 && /partly/i.test(app.text('#tut-marked-0-0')) && /first/i.test(app.text('#tut-marked-0-0')), 'on the page, an older shown-only answer marked "I covered it" is told it counts as partly', app.text('#tut-marked-0-0') + ' ' + J(rec1().a['0.0'])); }
  app.click('#tut-mark-0-0-0');
  ok(!stepDone(0), 'seen first, then marked missed: does not count');

  // finishing the tutorial needs at least half of the questions answered and marked
  wrapAfter('abcdefghijkl', null, 'xyz', null);
  ok(!done1(), 'twelve letters and no mark anywhere: the tutorial is not finished');
  wrapAfter('abcdefghijkl', 0, 'abcdefghijkl', 0);
  ok(!done1(), 'both marked "I missed it": not finished');
  wrapAfter('abcdefghijkl', 1, 'xyz', null);
  ok(done1() && (BL.store.get('modules', {}).photons || {}).tutorial === true, 'one of the two marked partly (half of the questions): finished, and its module credited');
  wrapAfter('abcdefghijkl', 2, 'xyz', null);
  ok(done1(), 'one of the two marked covered: finished');

  // an older record that finished the tutorial stays finished
  reset();
  BL.store.set('tutorials', { tw2a1: { step: 0, max: 1, done: true, a: { '0.0': { text: 'x' } } }, _f: {} });
  app.visit('tutorial-tw2a1'); app.click('#tut-rail-wrap');
  ok(done1() && /Finished/.test(app.text('#tut-progress')), 'an older record already finished stays finished, with a one-character answer and no mark', app.text('#tut-progress'));
  // an older unfinished record with a twelve-letter answer and no mark
  reset();
  BL.store.set('tutorials', { tw2a1: { step: 0, max: 1, done: false, a: { '0.0': { text: 'abcdefghijkl', shown: true } } }, _f: {} });
  app.visit('tutorial-tw2a1');
  ok(!stepDone(0) && !!app.$('#tut-note-0-0') && app.text('#tut-note-0-0') === 'Compare with the model answer to count this answer.', 'an older unfinished record with twelve letters and no mark: the answer no longer counts, and the box says how to count it', app.$('#tut-note-0-0') ? app.text('#tut-note-0-0') : 'no #tut-note-0-0');
  app.click('#tut-rail-wrap');
  ok(!done1(), 'and it does not finish the tutorial');
  // the page shows both answers stacked below 768 px
  const css = readFileSync(new URL('../src/mods/learn.js', import.meta.url), 'utf8');
  ok(/\.tut-compare\s*\{[^}]*display:\s*grid/.test(css) && /@media \(max-width: 767px\)[^}]*\.tut-compare/.test(css), 'the comparison is side by side and stacks below 768 px (CSS)');
}

// ---------- 2. a module's practical share: the mean over its tutorials of (finished ? questions secure / questions : 0) ----------
// Before: the share of the module's tutorials finished (or all of it once any tutorial set the module flag), so right and wrong
// numbers counted alike. Now: every question is worth up to 1 (a right number 1; covered 1; partly 0.5) and counts only once its tutorial
// is finished; a finished tutorial keeps its flag for the plan's tick, but the flag alone no longer gives the module full credit.
BL.addModule({ id: 'tw2amod', area: 'beams', title: 'Practical share test', blurb: 'b', topics: [], lesson: [], facts: [], refs: [] });
BL.addTutorial({ id: 'tw2aA', title: 'Practical A', area: 'beams', level: 1, minutes: 5, summary: 'S', modules: ['tw2amod'], steps: [
  { h: 'One', body: 'b', ask: { q: 'Number', ans: 1, tol: 0.1 } },
  { h: 'Two', body: 'b', ask: { q: 'Say why', model: 'm' } }], wrap: 'w' });
BL.addTutorial({ id: 'tw2aB', title: 'Practical B', area: 'beams', level: 1, minutes: 5, summary: 'S', modules: ['tw2amod'], steps: [
  { h: 'One', body: 'b', ask: [{ q: 'Number', ans: 2, tol: 0.1 }, { q: 'Number', ans: 3, tol: 0.1 }] }], wrap: 'w' });
BL.addModule({ id: 'tw2amod2', area: 'beams', title: 'No-question practical test', blurb: 'b', topics: [], lesson: [], facts: [], refs: [] });
BL.addTutorial({ id: 'tw2aC', title: 'Practical C', area: 'beams', level: 1, minutes: 5, summary: 'S', modules: ['tw2amod2'], steps: [{ h: 'Look', body: 'b' }], wrap: 'w' });
{
  const M1 = S.all().find(m => m.id === 'tw2amod'), M2 = S.all().find(m => m.id === 'tw2amod2');
  const tutorialAsksOf = t => { const out = []; (t.steps || []).forEach((s, k) => [].concat(s.ask || []).forEach((q, i) => out.push({ key: k + '.' + i, q: q, numeric: q.ans !== undefined && q.ans !== null && isFinite(Number(q.ans)) }))); return out; };
  const N = (ok, n) => ({ v: '1', ok: ok, n: n || 1 }), W = (mk, extra) => Object.assign({ text: 'a written answer of some length', shown: true, mk: mk, mt: 1 }, extra);
  const put = (tuts, mods) => { reset(); BL.store.set('tutorials', Object.assign({ _f: {} }, tuts || {})); BL.store.set('modules', mods || {}); };
  // a module with only these two parts, the lesson (0.2, unread) and the practical (0.2): value = share / 2
  const val = () => BL.moduleProgress(M1).value, near = (a, b) => Math.abs(a - b) < 1e-9;
  put({});
  ok(near(S.practicalShare(M1).share, 0) && S.practicalShare(M1).items === 2 && S.practicalShare(M1).questions === 4, 'the module has four practical questions (two tutorials)', J(S.practicalShare(M1)));
  put({ tw2aA: { done: true, a: { '0.0': N(true), '1.0': W(2) } }, tw2aB: { done: true, a: { '0.0': N(true), '0.1': N(true) } } });
  ok(near(S.practicalShare(M1).share, 1) && near(val(), 0.5), 'both tutorials finished, all four secure (three right numbers, one covered): share (1 + 1) / 2 = 1, module value 0.5', 'share ' + S.practicalShare(M1).share + ', value ' + val());
  put({ tw2aA: { done: true, a: { '0.0': N(false) } }, tw2aB: { done: true, a: { '0.0': N(false, 2), '0.1': N(false) } } });
  ok(near(S.practicalShare(M1).share, 0) && near(val(), 0), 'numbers all wrong: share 0', 'share ' + S.practicalShare(M1).share);
  put({ tw2aA: { done: true, a: { '0.0': N(false) } }, tw2aB: { done: true, a: { '0.0': N(true, 2), '0.1': N(false) } } });
  ok(near(S.practicalShare(M1).share, 0.25) && near(val(), 0.125), 'one number wrong then right (latest check right), two wrong: tutorial A 0, tutorial B 1/2: share 1/4, module value 0.125', 'share ' + S.practicalShare(M1).share + ', value ' + val());
  put({ tw2aA: { done: true, a: { '0.0': N(true), '1.0': W(1) } }, tw2aB: { done: true, a: { '0.0': N(true, 3) } } });
  ok(near(S.practicalShare(M1).share, (1.5 / 2 + 1 / 2) / 2), 'a right number and a written answer marked partly (A: 1.5 / 2), one of two numbers right (B: 1 / 2): share (0.75 + 0.5) / 2', String(S.practicalShare(M1).share));
  put({ tw2aA: { done: true, a: { '1.0': W(2, { sf: true }) } } });
  ok(near(S.practicalShare(M1).share, 0.5 / 2 / 2), 'a written answer marked covered after the model answer was seen first counts as partly: (0.5 / 2) / 2', String(S.practicalShare(M1).share));
  put({ tw2aA: { done: true, a: { '1.0': W(0) } } });
  ok(near(S.practicalShare(M1).share, 0), 'a written answer marked "I missed it" counts nothing');
  put({ tw2aA: { done: true, a: { '1.0': { text: 'abcdefghijkl', shown: true } } } });
  ok(near(S.practicalShare(M1).share, 0), 'an unmarked written answer (an older record) counts nothing');
  put({ tw2aA: { done: true, a: { '0.0': { v: '1', n: 1 } } } });
  ok(near(S.practicalShare(M1).share, 0), 'a number typed and not yet checked counts nothing');
  // answers in a tutorial that is not finished count nothing, so a right number there never makes a module rise
  put({ tw2aA: { a: { '0.0': N(true), '1.0': W(2) } }, tw2aB: { a: { '0.0': N(true), '0.1': N(true) } } });
  ok(near(S.practicalShare(M1).share, 0) && near(val(), 0) && S.practicalShare(M1).qCredit === 0, 'all four secure but neither tutorial finished: share 0, module value 0, never a rise', 'share ' + S.practicalShare(M1).share + ', value ' + val());
  put({ tw2aA: { done: true, a: { '0.0': N(true), '1.0': W(2) } }, tw2aB: { a: { '0.0': N(true), '0.1': N(true) } } });
  ok(near(S.practicalShare(M1).share, 0.5) && near(val(), 0.25), 'only tutorial A finished, all right in both: share 1/2 (the share of finished tutorials, no more), module value 0.25', 'share ' + S.practicalShare(M1).share);
  put({}, { tw2amod: { tutorial: true } });
  ok(near(S.practicalShare(M1).share, 0), 'the module flag set and no answers stored: share 0');
  // the module-wide tutorial flag set by finishing one tutorial does not lift the gate for the other
  put({ tw2aA: { done: true, a: { '0.0': N(true), '1.0': W(2) } }, tw2aB: { a: { '0.0': N(true), '0.1': N(true) } } }, { tw2amod: { tutorial: true } });
  ok(near(S.practicalShare(M1).share, 0.5) && S.practicalShare(M1).qCredit === 2, 'tutorial A finished (and the module flag set), a right number in tutorial B not finished: B counts nothing, share 1/2', 'share ' + S.practicalShare(M1).share + ', secure ' + S.practicalShare(M1).qCredit);
  // a finished flag: kept for the plan's tick and the tutorial page, but it no longer gives the module credit
  put({ tw2aA: { done: true, a: { '0.0': N(false), '1.0': { text: 'abcdefghijkl' } } }, tw2aB: { done: true, a: {} } }, { tw2amod: { tutorial: true } });
  const pF = BL.moduleProgress(M1);
  ok(near(S.practicalShare(M1).share, 0) && pF.tutorials === 2 && pF.tutorialsDone === 2 && S.tutorialDone('tw2aA', {}) && S.tutorialDone('tw2aB', {}), 'both tutorials finished with wrong numbers, an unmarked answer and none stored: the flags stay (2 of 2 finished, the plan ticks) and the practical share is 0', J({ done: pF.tutorialsDone, share: S.practicalShare(M1).share }));
  // the study plan's tick still follows the finished flag
  const P = BL.plan; P.clock = () => new Date(2026, 11, 1, 9, 0, 0).getTime();
  P.build({ start: '2026-12-01', hours: 6, targets: [{ id: 'g1', title: 'Written examination', date: '2027-03-15', kind: 'exam' }] });
  const ti = P.get().items.find(x => x.kind === 'tutorial');
  if (ti) { const tid = ti.ref, was = BL.store.get('tutorials', {}); BL.store.set('tutorials', Object.assign({}, was, { [tid]: { done: true, a: {} } })); ok(P.isDone(ti), 'the study plan still ticks a finished tutorial whatever its answers', tid); }
  // a tutorial with no questions is one item, finished or not
  put({ tw2aC: { done: true } });
  ok(near(S.practicalShare(M2).share, 1) && S.practicalShare(M2).items === 1 && near(BL.moduleProgress(M2).value, 0.5), 'a tutorial with no questions counts as finished by its flag: share 1', String(S.practicalShare(M2).share));
  put({});
  ok(near(S.practicalShare(M2).share, 0), 'and 0 when it is not finished');

  // the rule sentence and the module page say it
  ok(/practical question counts when its number was right or you marked your own written answer as covered \(half for partly\) once you have finished its tutorial/.test(S.progressRule) && (S.progressRule.match(/[.!?](\s|$)/g) || []).length === 1, 'PROGRESS_RULE says it in one sentence', S.progressRule);
  { const T = BL.TUTORIALS.find(t => (t.modules || []).indexOf('incidents') >= 0 && tutorialAsksOf(t).some(x => x.numeric)), a = tutorialAsksOf(T).find(x => x.numeric);
    const MI = S.all().find(m => m.id === 'incidents'), nq = S.practicalShare(MI).questions;
    put({ [T.id]: { done: true, a: { [a.key]: N(true) } } });
    app.visit('module-incidents');
    ok(new RegExp('Practical questions secure: 1 of ' + nq + '\\b').test(app.text('#mod-ticks')), 'the module page shows "Practical questions secure: 1 of ' + nq + '"', app.text('#mod-ticks').replace(/\s+/g, ' ').slice(0, 260)); }

  // ---- records saved by 5b6a888 (the rule before this item): how far does any module move? ----
  // The earlier module figure, written out: the same parts as now, the practical part being the flag or the share of tutorials finished.
  const oldTut = m => { const st = BL.store.get('tutorials', {}), p = flagsIn(m), tuts = S.tutorialsFor(m), td = tuts.filter(t => S.tutorialDone(t.id, p)).length; return tuts.length ? (p.tutorial === true ? 1 : td / tuts.length) : null; };
  function flagsIn(m) { const all = BL.store.get('modules', {}), p = {}, ids = [String(m.id)].concat(S.all().filter(o => o.supersededBy && String(o.supersededBy) === String(m.id)).map(o => o.id)); for (const id of ids) { const o = all[id]; if (o) for (const k of Object.keys(o)) { if (k === 't') p.t = Math.max(p.t || 0, o.t || 0); else if (o[k]) p[k] = o[k]; } } return p; }
  function beforeValue(m) {
    const p = flagsIn(m), as = BL.store.get('assign', {}) || {}, q = S.questionStats(S.topicsOf(m)), parts = [];
    const hasLab = (m.scenes || []).length + (m.links || []).length > 0, nAs = (m.assign || []).length, adone = (m.assign || []).filter(a => as[a] && as[a].done).length;
    parts.push([0.2, p.end ? 1 : 0]);
    if (hasLab || nAs) parts.push([0.25, ((hasLab ? (p.lab ? 1 : 0) : 0) + (nAs ? adone / nAs : 0)) / ((hasLab ? 1 : 0) + (nAs ? 1 : 0))]);
    if (q.total) parts.push([0.35, Math.min(1, q.secure / Math.min(q.total, 20))]);
    const t = oldTut(m); if (t !== null) parts.push([0.2, t]);
    let w = 0, v = 0; for (const x of parts) { w += x[0]; v += x[0] * x[1]; }
    return w ? Math.min(1, v / w) : 0;
  }
  const real = () => S.all().filter(m => !m.supersededBy && !/^tw2a/.test(m.id));
  const compare = label => {
    let rose = 0, fell = 0, same = 0, worst = 0, worstId = '', sum = 0, n = 0, maxRise = 0, riseId = '';
    for (const m of real()) { n++; const o = beforeValue(m), nw = BL.moduleProgress(m).value; if (nw > o + 1e-12) { rose++; if (nw - o > maxRise) { maxRise = nw - o; riseId = m.id; } } else if (nw < o - 1e-12) { fell++; sum += o - nw; if (o - nw > worst) { worst = o - nw; worstId = m.id; } } else same++; }
    return { label: label, n: n, rose: rose, maxRise: +maxRise.toFixed(3), riseId: riseId, fell: fell, same: same, worst: worst, worstId: worstId, mean: fell ? sum / fell : 0 };
  };
  // (a) the trainee finished every tutorial the way the old page allowed: at least half the questions answered, the numbers right,
  //     written answers of twelve letters and no mark; the module flag set as the old page set it
  { const tuts = {}, mods = {};
    for (const t of BL.TUTORIALS) { const a = {}; tutorialAsksOf(t).forEach(x => { a[x.key] = x.numeric ? { v: String(x.q.ans), ok: true, n: 1 } : { text: 'a written answer of twelve or more letters', shown: true }; }); tuts[t.id] = { step: 0, max: 0, done: true, a: a }; for (const id of t.modules || []) mods[id] = Object.assign(mods[id] || {}, { tutorial: true, t: 1 }); }
    reset(); BL.store.set('tutorials', Object.assign({ _f: {} }, tuts)); BL.store.set('modules', mods);
    const r = compare('every tutorial finished, numbers right, written answers unmarked');
    console.log('      ' + J(r));
    ok(r.rose === 0 && r.fell > 0, 'older record (a): no module rises; ' + r.fell + ' of ' + r.n + ' fall (largest fall ' + r.worst.toFixed(3) + ' on ' + r.worstId + ', mean ' + r.mean.toFixed(3) + '), ' + r.same + ' unchanged', J(r)); }
  // (b) finished flags with no stored answers (the older page kept answers, but a file may not)
  { const tuts = {}, mods = {};
    for (const t of BL.TUTORIALS) { tuts[t.id] = { step: 0, max: 0, done: true, a: {} }; for (const id of t.modules || []) mods[id] = Object.assign(mods[id] || {}, { tutorial: true, t: 1 }); }
    reset(); BL.store.set('tutorials', Object.assign({ _f: {} }, tuts)); BL.store.set('modules', mods);
    const r = compare('every tutorial finished, no answers stored');
    console.log('      ' + J(r));
    ok(r.rose === 0 && r.fell > 0, 'older record (b), flags with no stored answers: no module rises; ' + r.fell + ' of ' + r.n + ' fall (largest fall ' + r.worst.toFixed(3) + ' on ' + r.worstId + ', mean ' + r.mean.toFixed(3) + ')', J(r)); }
  // (c) finished flags with every number wrong
  { const tuts = {}, mods = {};
    for (const t of BL.TUTORIALS) { const a = {}; tutorialAsksOf(t).forEach(x => { if (x.numeric) a[x.key] = { v: '0', ok: false, n: 2 }; }); tuts[t.id] = { step: 0, max: 0, done: true, a: a }; for (const id of t.modules || []) mods[id] = Object.assign(mods[id] || {}, { tutorial: true, t: 1 }); }
    reset(); BL.store.set('tutorials', Object.assign({ _f: {} }, tuts)); BL.store.set('modules', mods);
    const r = compare('every tutorial finished, every number wrong');
    console.log('      ' + J(r));
    ok(r.rose === 0 && r.fell > 0, 'older record (c), finished with every number wrong: no module rises; ' + r.fell + ' of ' + r.n + ' fall (largest fall ' + r.worst.toFixed(3) + ' on ' + r.worstId + ')', J(r)); }
  // (d) nothing finished, but right numbers recorded in unfinished tutorials: the old rule gave these nothing and so does the new one
  { const tuts = {};
    for (const t of BL.TUTORIALS) { const a = {}; tutorialAsksOf(t).forEach(x => { if (x.numeric) a[x.key] = { v: String(x.q.ans), ok: true, n: 1 }; }); tuts[t.id] = { step: 0, max: 1, done: false, a: a }; }
    reset(); BL.store.set('tutorials', Object.assign({ _f: {} }, tuts));
    const r = compare('no tutorial finished, every number right');
    console.log('      ' + J(r));
    ok(r.rose === 0 && r.fell === 0, 'older record (d), numbers right in unfinished tutorials: no module rises or falls (' + r.rose + ' rise, ' + r.fell + ' fall of ' + r.n + ')', J(r)); }
  // (e) a record that has no tutorial answers at all (older programs, other files)
  { reset(); BL.store.set('modules', { photons: { read: true, end: true, lab: true, t: 1 } });
    const r = compare('no tutorial records'); ok(r.rose === 0 && r.fell === 0, 'an older record with no tutorial answers: no module moves', J(r)); }
}

// ---------- 3. an optional learner name or ID ----------
// Before: the printed summary had a blank "Name" line and the file carried no name. Now the About page's progress section has a field,
// the printed line shows the name, and the progress file carries it only when the box "Put my name in the file" is ticked.
{
  const sentinel = 'Pat Example 4471';
  const hash32 = s => { let a = 2166136261; for (let i = 0; i < s.length; i++) { a ^= s.charCodeAt(i); a = Math.imul(a, 16777619) >>> 0; } return ('00000000' + a.toString(16)).slice(-8); };
  const sheetSign = () => app.text('#about-sign');
  const shownFile = () => app.$('#about-export-text').value;
  reset(); BL.store.set('quiz', { seen: { 'x-1': { n: 1, ok: 1, last: 1 } }, sa: {}, calc: {} });
  app.visit('about-progress');
  ok(/goes into a progress file while the box under Export is ticked; untick it to hand in a file with no name/.test(app.text('#about-progress-name')) && !/only if you tick/.test(app.text('#about-progress-name')), 'the hint under the name field says the box starts ticked and can be unticked', app.text('#about-progress-name'));
  ok(!!app.$('#about-name') && /Your name or trainee ID \(optional\)/.test(app.text('#about-progress-name')) , 'the progress section has a field "Your name or trainee ID (optional)"', app.$('#about-progress-name') ? app.text('#about-progress-name') : 'no #about-progress-name');
  ok(attr('#about-name', 'maxlength') === '80', 'the field takes at most 80 characters');
  ok(/Name: _{6,}/.test(sheetSign()) && !app.$('#about-name-in-file') && BL.store.get('learner', null) === null, 'with no name: the printed summary keeps the blank Name line, there is no box, nothing is saved', sheetSign());
  ok(shownFile().indexOf('learner') < 0, 'with no name: the progress file holds no learner key');
  // a name
  app.input('#about-name', '  ' + sentinel + '  ');
  ok(J(BL.store.get('learner', null)) === J({ name: sentinel }), 'a name is saved under the store key learner as { name } and nothing else', J(BL.store.get('learner', null)));
  ok(sheetSign().indexOf('Name: ' + sentinel) === 0 && !/Name: _/.test(sheetSign()) && /Date: _{6,}/.test(sheetSign()), 'the printed summary shows the name in place of the blank (the date line stays blank)', sheetSign());
  const box = app.$('#about-name-in-file');
  ok(!!box && box.checked === true && /Put my name in the file/.test(app.text('#about-export-name-box')), 'once a name is given the box "Put my name in the file" appears, ticked', box ? String(box.checked) : 'no box');
  let txt = shownFile(), parsed = BL.about.parseProgress(txt);
  ok(parsed.ok && parsed.state.learner && parsed.state.learner.name === sentinel && J(Object.keys(parsed.state.learner)) === J(['name']), 'ticked: the file carries the name inside state, as { name }', J(parsed.state && parsed.state.learner));
  ok(parsed.ok && parsed.env.check === hash32(J(parsed.state)) && parsed.env.check === hash32(J(JSON.parse(txt).state)), 'ticked: the file\'s check value matches its contents');
  app.$('#about-name-in-file').checked = false; app.fire('#about-name-in-file', 'change');
  txt = shownFile(); parsed = BL.about.parseProgress(txt);
  ok(txt.indexOf(sentinel) < 0 && txt.indexOf('"learner"') < 0 && parsed.ok && !('learner' in parsed.state) && parsed.env.check === hash32(J(parsed.state)), 'unticked: the key is left out of the file, and the check value still matches', 'learner in state: ' + (parsed.ok && 'learner' in parsed.state));
  ok(app.$('#about-name-in-file').checked === false, 'the box stays unticked when the page redraws');
  ok(J(BL.store.get('learner', null)) === J({ name: sentinel }) && sheetSign().indexOf(sentinel) >= 0, 'unticking does not remove the name from this device or from the printed summary');
  app.$('#about-name-in-file').checked = true; app.fire('#about-name-in-file', 'change');
  ok(shownFile().indexOf(sentinel) >= 0, 'ticked again: the name is back in the file');
  // never in a file name, a route or a page title
  const link = app.$('#about-export-link');
  ok(!/Pat|4471/.test((link && link.getAttribute('download')) || '') && !/Pat|4471/.test(app.window.location.hash) && !/Pat|4471/.test(app.window.document.title || ''), 'the name is in no file name, route or page title', (link && link.getAttribute('download')) + ' | ' + app.window.location.hash + ' | ' + app.window.document.title);
  // 80 characters, no more
  app.input('#about-name', 'n'.repeat(120));
  ok(BL.store.get('learner', {}).name.length === 80 && J(Object.keys(BL.store.get('learner', {}))) === J(['name']), 'a name is cut at 80 characters', String(BL.store.get('learner', {}).name.length));
  // the pure function: a name goes into a file only when asked
  const full = { quiz: { seen: {}, sa: {}, calc: {} }, learner: { name: 'Sam T' } };
  const eNo = BL.about.buildExport(full, new Date(2026, 11, 16)), eYes = BL.about.buildExport(full, new Date(2026, 11, 16), { name: true });
  ok(!('learner' in eNo.state) && eYes.state.learner && eYes.state.learner.name === 'Sam T' && eNo.check === hash32(J(eNo.state)) && eYes.check === hash32(J(eYes.state)) && J(full.learner) === J({ name: 'Sam T' }), 'buildExport leaves the name out unless asked, and does not change the state it is built from');
  const eBlank = BL.about.buildExport({ learner: { name: '   ' } }, new Date(), { name: true });
  ok(!('learner' in eBlank.state), 'a blank name is never written');
  // no name again
  app.input('#about-name', '');
  ok(/Name: _{6,}/.test(sheetSign()) && !app.$('#about-name-in-file') && BL.store.get('learner', null) === null, 'a cleared name brings the blank line back, removes the box and the saved key', sheetSign());
  ok(shownFile().indexOf('"learner"') < 0, 'and the file holds no learner key');
  // looking at a file shows the name; importing brings it back
  const withName = BL.about.buildExport({ quiz: { seen: {}, sa: {}, calc: {} }, learner: { name: 'Look Name' } }, new Date(2026, 11, 16), { name: true });
  app.visit('about-progress');
  app.$('#about-import-text').value = J(withName); app.click('#about-look-text');
  ok(/Look Name/.test(app.text('#about-import-preview')), '"Look at a file" shows the name in the file', app.text('#about-import-preview').slice(0, 120));
  const without = BL.about.buildExport({ quiz: { seen: {}, sa: {}, calc: {} } }, new Date(2026, 11, 16));
  app.$('#about-import-text').value = J(without); app.click('#about-look-text');
  ok(!/Name in the file/.test(app.text('#about-import-preview')) || /no name/i.test(app.text('#about-import-preview')), '"Look at a file" says there is no name when the file holds none', app.text('#about-import-preview').slice(0, 160));
  app.$('#about-import-text').value = J(withName); app.click('#about-import-text-go'); app.click('#about-import-confirm');
  ok((BL.store.get('learner', {}) || {}).name === 'Look Name', 'importing a file that carries a name puts it back on this device');
  // erasing the progress on this device erases the name and empties the field
  app.input('#about-name', 'Erase Me'); app.click('#about-erase'); app.click('#about-erase-confirm');
  ok(BL.store.get('learner', null) === null && app.$('#about-name').value === '' && /Name: _{6,}/.test(sheetSign()), 'erasing progress on this device also erases the name and empties the field');
  // a damaged learner entry is refused like the other parts
  const bad = JSON.parse(J(withName)); bad.state.learner = 'text'; bad.check = hash32(J(bad.state));
  ok(!BL.about.parseProgress(J(bad)).ok, 'a file whose learner entry is not an object is not accepted');
}

// ---------- 4. a summary an educator can read by learning outcome ----------
// Before: the summary was by module and gave counts only. Now one row per learning outcome of a curriculum, in its own order, from the
// mapping the Curriculum map page uses, with lessons read, questions attempted and secure, practical questions secure and the
// latest date; on the About page as a table with a curriculum chooser, as a CSV, and in "Look at a file".
{
  const C = BL.CURRICULA, MAP = BL.learn.mapIndex();
  const NINE = ['teap', 'abr', 'aapm', 'dimp_teap', 'dimp_abr', 'dimp_aapm', 'hp_iaea', 'hp_abhp', 'hp_anz'];
  const idsOf = k => { const out = []; C[k].areas.forEach(a => a.topics.forEach(t => t.los.forEach(l => out.push(l.id)))); return out; };
  ok(typeof S.byOutcome === 'function' && typeof S.outcomeCurricula === 'function' && NINE.every(k => C[k] && C[k].areas.length), 'BL.syllabus.byOutcome and outcomeCurricula exist, and the program holds all nine curricula', Object.keys(C).join(' '));
  // the curricula offered follow the pathway in the record
  ok(J(S.outcomeCurricula({ role: 'romp' })) === J(['teap', 'abr', 'aapm']) && J(S.outcomeCurricula({ role: 'dimp' })) === J(['dimp_teap', 'dimp_abr', 'dimp_aapm']) && J(S.outcomeCurricula({ role: 'hp' })) === J(['hp_iaea', 'hp_abhp', 'hp_anz']), 'the curricula offered: romp teap abr aapm; dimp dimp_teap dimp_abr dimp_aapm; hp hp_iaea hp_abhp hp_anz');
  ok(J(S.outcomeCurricula({})) === J(NINE) && J(S.outcomeCurricula(null)) === J(NINE), 'with no pathway in the record all nine are offered');
  // every outcome id exists in BL.CURRICULA and every module named exists; one row per outcome in the curriculum's own order
  let bad = [], total = 0;
  for (const k of NINE) {
    const rows = S.byOutcome({}, k), want = idsOf(k); total += rows.length;
    if (J(rows.map(r => r.id)) !== J(want)) bad.push(k + ': rows are not the outcomes in order');
    for (const r of rows) { if (want.indexOf(r.id) < 0) bad.push(k + ' ' + r.id + ' not in BL.CURRICULA'); for (const m of r.modules) if (!BL.MODULES.some(x => x.id === m)) bad.push(k + ' ' + r.id + ' names a module that does not exist: ' + m); if (J(r.modules) !== J(MAP.idx[k][r.id].mods)) bad.push(k + ' ' + r.id + ' disagrees with the Curriculum map'); }
  }
  ok(bad.length === 0, 'for all nine curricula: one row per outcome in the curriculum\'s own order (' + total + ' rows), every id is in BL.CURRICULA, every module named exists, and the modules are those of the Curriculum map index', bad.slice(0, 3).join('; '));
  // the Curriculum map page shows the same modules for an outcome
  app.visit('map-teap');
  { const r0 = S.byOutcome({}, 'teap').filter(r => r.modules.length)[5], el = app.$('.map-lo[data-lo="' + r0.id + '"]'), hrefs = el ? el.querySelectorAll('a.map-chip').map(a => a.getAttribute('href').replace('#module-', '')) : [];
    ok(!!el && J(hrefs) === J(r0.modules), 'the Curriculum map page lists the same modules for ' + r0.id, J(hrefs) + ' vs ' + J(r0.modules)); }
  // an empty record: zeros, no date
  { const r = S.byOutcome({}, 'teap').find(x => x.modules.length);
    ok(r.read === 0 && r.attempted === 0 && r.secure === 0 && r.practicalSecure === 0 && r.last === '' && r.total > 0 && r.moduleCount >= 1, 'an empty record gives zeros and no date, with the totals of the modules', J(r)); }

  // a hand-built record for each pathway: three named outcomes whose one module has its own questions and a practical
  const hasPred = m => BL.MODULES.some(o => o.supersededBy && String(o.supersededBy) === String(m.id));
  const qsOfMod = m => BL.BANK.filter(q => (m.topics && m.topics.length ? m.topics : [m.id]).indexOf(q.t) >= 0);
  const tutsOfMod = m => BL.TUTORIALS.filter(t => (t.modules || []).indexOf(m.id) >= 0 || (m.tutorials || []).indexOf(t.id) >= 0);
  const asksOfTut = t => { const out = []; (t.steps || []).forEach((s, k) => [].concat(s.ask || []).forEach((q, i) => out.push({ key: k + '.' + i, q: q, numeric: q.ans !== undefined && q.ans !== null && isFinite(Number(q.ans)) }))); return out; };
  const loText = (k, id) => { let t = null; C[k].areas.forEach(ar => ar.topics.forEach(tp => tp.los.forEach(l => { if (l.id === id) t = l.text; }))); return t; };
  // the latest date is the local calendar day (syllabus isoDate), so the expected dates are worked out in the zone the test runs in
  // (2023-11-14 and 2023-11-20 at UTC; a day later east of about UTC+5.5 for the second)
  const localDay = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const T1 = 1700000000000, T2 = 1700500000000, D1 = localDay(T1), D2m = localDay(T2 + 5000000);
  function qualifying(k, n) {
    const out = [], seen = new Set();
    for (const id of idsOf(k)) {
      const mods = MAP.idx[k][id].mods; if (mods.length !== 1 || seen.has(mods[0])) continue;
      const m = BL.MODULES.find(x => x.id === mods[0]); if (!m || m.supersededBy || hasPred(m)) continue;
      const qs = qsOfMod(m).filter(q => !q.kind || q.kind === 'mc'), ts = tutsOfMod(m), asks = [].concat(...ts.map(asksOfTut));
      if (qs.length < 3 || !asks.some(a => a.numeric) || !asks.some(a => !a.numeric)) continue;
      seen.add(m.id); out.push({ id: id, m: m, qs: qs, ts: ts, asks: asks }); if (out.length === n) break;
    }
    return out;
  }
  for (const [role, k] of [['romp', 'teap'], ['dimp', 'dimp_teap'], ['hp', 'hp_iaea']]) {
    const picks = qualifying(k, 3);
    ok(picks.length === 3, role + ': three outcomes of ' + k + ' with one module each, its questions and a practical to test with: ' + picks.map(p => p.id + ' (' + p.m.id + ')').join(', '));
    const rec = { role: role, modules: {}, quiz: { seen: {}, sa: {}, wp: {}, calc: {}, srs: {}, papers: [] }, tutorials: {} };
    picks.forEach((p, j) => {
      if (j < 2) rec.modules[p.m.id] = { end: true, read: true, t: T1 };                                   // outcomes 1 and 2: the lesson is read
      if (j === 0) { rec.quiz.seen[p.qs[0].id] = { n: 1, ok: 1, last: 1, t: T1 }; rec.quiz.seen[p.qs[1].id] = { n: 2, ok: 1, last: 1, t: T2 }; rec.quiz.seen[p.qs[2].id] = { n: 1, ok: 0, last: 0, t: T1 }; }   // 3 attempted, 2 secure, latest T2
      if (j === 1) { rec.quiz.seen[p.qs[0].id] = { n: 3, ok: 1, last: 0, t: T1 }; }                                 // 1 attempted, 0 secure (the latest answer was wrong)
      const num = p.asks.find(a => a.numeric), wr = p.asks.find(a => !a.numeric), tut = p.ts.find(t => asksOfTut(t).some(a => a.q === num.q));
      const tw = p.ts.find(t => asksOfTut(t).some(a => a.q === wr.q));
      if (j === 0) { rec.tutorials[tut.id] = { done: true, a: { [num.key]: { v: '1', ok: true, n: 1 } } }; rec.tutorials[tw.id] = Object.assign(rec.tutorials[tw.id] || {}, { done: true, a: Object.assign((rec.tutorials[tw.id] || { a: {} }).a, { [wr.key]: { text: 'twelve letters here', shown: true, mk: 1, mt: T2 + 5000000 } }) }); }   // practical: a right number (1) and a written answer marked partly (0.5)
    });
    const exp = picks.map((p, j) => {
      const qn = p.qs.length, all = qsOfMod(p.m).length;
      return { id: p.id, read: j < 2 ? 1 : 0, attempted: j === 0 ? 3 : j === 1 ? 1 : 0, secure: j === 0 ? 2 : 0, total: all, practicalSecure: j === 0 ? 1.5 : 0, practicalTotal: [].concat(...p.ts.map(asksOfTut)).length, last: j === 0 ? D2m : j === 1 ? D1 : '' };
    });
    // the latest date of the first outcome is the written mark's time (T2 + 5,000,000 ms), the local day of that time
    const rows = S.byOutcome(rec, k);
    for (const e of exp) {
      const r = rows.find(x => x.id === e.id), p = picks.find(x => x.id === e.id);
      ok(!!r && r.read === e.read && r.moduleCount === 1 && r.attempted === e.attempted && r.secure === e.secure && r.total === e.total && r.practicalSecure === e.practicalSecure && r.practicalTotal === e.practicalTotal && r.last === e.last && J(r.modules) === J([p.m.id]) && r.text === loText(k, e.id),
        role + ' ' + e.id + ': read ' + e.read + ', attempted ' + e.attempted + ', secure ' + e.secure + ' of ' + e.total + ', practical ' + e.practicalSecure + ' of ' + e.practicalTotal + ', latest ' + (e.last || 'none') + ', text from BL.CURRICULA', J(r));
    }
    // an outcome that no pick touches stays at zero
    const other = rows.find(r => picks.every(p => p.id !== r.id) && r.modules.length && r.modules.every(m => !rec.modules[m] && picks.every(p => p.m.id !== m)));
    ok(!other || (other.read === 0 && other.attempted === 0 && other.practicalSecure === 0), role + ': an outcome the record does not touch stays at zero');
  }
}

// ---- the About page: the table, the chooser, the CSV, "Look at a file" ----
{
  const C = BL.CURRICULA;
  const parseCsv = text => {                          // a small CSV reader that understands quotes (UTF-8 text in, rows out)
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\r') { /* the newline follows */ }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  };
  const NOTE_HAS = t => /self-kept record of practice/.test(t) && /this program.s own/.test(t) && /cannot show who did the work/.test(t);
  // a record with a pathway: some work in the first module of the first outcome that has one
  reset(); BL.store.set('role', 'romp');
  const first = S.byOutcome({ role: 'romp' }, 'teap').find(r => r.modules.length), m1 = first.modules[0];
  BL.store.set('modules', { [m1]: { end: true, read: true, t: 1700000000000 } });
  app.visit('about-progress');
  ok(!!app.$('#about-lo') && /By learning outcome/.test(app.text('#about-lo-summary')), 'the progress page has a "By learning outcome" section', app.$('#about-lo') ? app.text('#about-lo-summary') : 'no #about-lo');
  app.$('#about-lo').open = true;
  ok(NOTE_HAS(app.text('#about-lo-note')) && !/\b(I|we|our)\b/.test(app.text('#about-lo-note')), 'a plain first line says it is a self-kept record of practice, the mapping is this program\'s own, and it cannot show who did the work', app.text('#about-lo-note'));
  const opts = app.$$('#about-lo-cur option').map(o => o.value);
  ok(J(opts) === J(['teap', 'abr', 'aapm']), 'the chooser offers the curricula of the pathway in the record (romp)', J(opts));
  const nRows = app.$$('#about-lo-table tbody tr').length;
  ok(nRows === S.byOutcome({ role: 'romp' }, 'teap').length, 'the table has one row per outcome of the first curriculum (' + nRows + ')', String(nRows));
  ok(app.text('#about-lo-table').indexOf(first.id) >= 0 && app.text('#about-lo-table').indexOf(first.text.slice(0, 20)) >= 0, 'rows carry the outcome id and its text');
  app.input('#about-lo-cur', 'abr');
  ok(app.$$('#about-lo-table tbody tr').length === S.byOutcome({ role: 'romp' }, 'abr').length, 'choosing another curriculum redraws the table (abr: ' + app.$$('#about-lo-table tbody tr').length + ' rows)');
  // the CSV
  const saved = []; const realSave = BL.save; BL.save = async (name, data, mime) => { saved.push({ name: name, data: data, mime: mime }); return true; };
  app.input('#about-lo-cur', 'teap'); app.click('#about-lo-csv');
  const file = saved[0];
  ok(!!file && /\.csv$/.test(file.name) && /csv/.test(file.mime) && /utf-8/i.test(file.mime), 'Save as CSV saves a .csv file, typed as UTF-8 text', file ? file.name + ' ' + file.mime : 'nothing saved');
  const csv = file ? file.data.replace(/^﻿/, '') : '', crows = parseCsv(csv);
  ok(crows.length === 2 + S.byOutcome({ role: 'romp' }, 'teap').length, 'the CSV has the plain first line, one header row, and one row per outcome (' + crows.length + ' lines)', String(crows.length));
  ok(crows[0].length === 1 && NOTE_HAS(crows[0][0]), 'the CSV\'s first line is the same plain note', crows[0] && crows[0][0]);
  ok(crows[1].every(h => h.length) && crows.slice(1).every(r => r.length === crows[1].length) && /\(count\)/.test(crows[1].join('|')) && /date/i.test(crows[1].join('|')), 'every row has as many cells as the header, and the headers carry their units', crows[1].join(' | '));
  ok(crows[2].indexOf(first.id) >= 0 && crows[2].indexOf('1') >= 0, 'the first outcome row is the first outcome', crows[2].join(' | ').slice(0, 100));
  ok(file && /^beamline-lab-outcomes-teap-\d{4}-\d{2}-\d{2}\.csv$/.test(file.name), 'the CSV file name carries the curriculum and the date only', file && file.name);
  const csvFn = BL.about.outcomeCsv && BL.about.outcomeCsv({ role: 'romp' }, 'teap');
  ok(typeof csvFn === 'string' && parseCsv(csvFn.replace(/^﻿/, '')).length === crows.length, 'BL.about.outcomeCsv(state, key) gives the same lines');
  // a name in the record never reaches the CSV
  BL.store.set('learner', { name: 'Zed Surname 99' }); app.visit('about-progress'); app.$('#about-lo').open = true; saved.length = 0; app.click('#about-lo-csv');
  ok(saved[0] && saved[0].data.indexOf('Zed') < 0 && saved[0].name.indexOf('Zed') < 0, 'a name in the record is not written into the CSV or its file name');
  BL.store.set('learner', undefined);
  BL.save = realSave;
  ok(!!app.$('#about-print') && !!app.$('#about-sheet-table'), 'the print button and the summary by module are still there');
  // no pathway: all nine
  BL.store.reset(); app.visit('about-progress'); app.$('#about-lo').open = true;
  ok(app.$$('#about-lo-cur option').length === 9, 'with no pathway in the record the chooser offers all nine curricula');
  // Look at a file: the curricula follow the file's pathway
  const fileDimp = BL.about.buildExport({ role: 'dimp', modules: { [first.modules[0]]: { end: true } }, quiz: { seen: {}, sa: {}, calc: {} } }, new Date(2026, 11, 16));
  app.visit('about-progress'); app.$('#about-import-text').value = J(fileDimp); app.click('#about-look-text');
  ok(!!app.$('#about-import-lo') && J(app.$$('#about-import-lo-cur option').map(o => o.value)) === J(['dimp_teap', 'dimp_abr', 'dimp_aapm']) && app.$$('#about-import-lo-table tbody tr').length === S.byOutcome({ role: 'dimp' }, 'dimp_teap').length, '"Look at a file" shows the table for the pathway of the file (dimp)', app.$('#about-import-lo') ? app.$$('#about-import-lo-cur option').length + ' options' : 'no #about-import-lo');
  ok(NOTE_HAS(app.text('#about-import-lo-note')) && !!app.$('#about-import-lo-csv'), 'and carries the same plain first line and a CSV button');
}

// ---------- the end ----------
BL.ui.announce = realAnn; BL.ui.announceResults = realRes;
console.log('\n' + (fails ? fails + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed'));
process.exit(fails ? 1 : 0);
