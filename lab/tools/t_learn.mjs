// Tests for src/mods/learn.js: tutorial runner, return bar, library, curriculum map.   node tools/t_learn.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/learn.js'], content: ['content/00_refs.js', 'content/00_curricula.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, L = BL.learn;
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok    ' : 'FAIL  ') + msg); if (!c) fails++; };
const hash = () => app.window.location.hash;

// numeric checking at the tolerance edge, decimal commas, units
const q = { ans: 1.5, tol: 0.15 };
ok(L.check(q, '1.65').ok, 'accepts the upper edge 1.65 (1.5 + 0.15)');
ok(L.check(q, '1.35').ok, 'accepts the lower edge 1.35');
ok(!L.check(q, '1.66').ok && !L.check(q, '1.34').ok, 'rejects just outside the tolerance');
ok(L.check(q, '1,6').ok, 'accepts a decimal comma');
ok(L.check(q, '1.6 cm').ok && L.check(q, '1.6cm').ok, 'accepts a trailing unit');
ok(L.check({ ans: -2, tol: 0.1 }, '−2.05').ok, 'accepts the typographic minus');
ok(L.check(q, 'abc').bad && L.check(q, '').bad, 'text and empty input are not answers');
ok(L.check({ ans: 100 }, '101.9').ok && !L.check({ ans: 100 }, '102.1').ok, 'default tolerance is 2% of the answer');

// a tutorial set for the tests: one with questions, one with none, one with no steps
BL.addTutorial({ id: 'tqa', title: 'Test tutorial', area: 'beams', level: 2, minutes: 5, summary: 'S', modules: ['m1'], steps: [
  { h: 'One', body: 'b', go: ['bench-pdd', 'Go'], ask: { q: 'Q', ans: 1.5, tol: 0.15, unit: 'cm', why: 'because' } },
  { h: 'Two', body: 'b', ask: { q: 'Open', model: 'the model' } },
  { h: 'Three', body: 'b' }], wrap: 'Take away', refs: [['podgorsak', 'Chapter 6'], ['nosuchkey', 'x']] });
BL.addTutorial({ id: 'tnone', title: 'No questions', area: 'physics', level: 1, steps: [{ h: 'Only', body: 'b' }], wrap: 'w' });
BL.addTutorial({ id: 'tempty', title: 'No steps', area: 'physics', level: 1, wrap: 'w' });
BL.addModule({ id: 'm1', area: 'beams', title: 'M one', blurb: 'b', topics: [], lo: ['3.1.1'], refs: [['podgorsak', 'Chapter 6'], ['khan', ''], ['ghostkey', 'Chapter 2']], abr: 'sentence', scenes: [], assign: [], tutorials: [] });
const touched = [];
BL.touchModule = (id, what) => touched.push(id + ':' + what);

app.visit('tutorials');
ok(app.$$('.tut-grid a.card').length >= 5, 'list shows the tutorials (' + app.$$('.tut-grid a.card').length + ')');
app.input('#tut-search', 'no questions');
ok(app.$$('.tut-grid a.card').length === 1, 'search filters the list');
app.input('#tut-search', 'zzzz');
ok(!!app.$('#tut-empty'), 'an empty result says so');
app.input('#tut-search', '');
app.input('#tut-f-area', 'beams');
ok(app.$$('.tut-grid a.card').every(a => a.getAttribute('href') !== '#tutorial-tnone'), 'area filter');
app.input('#tut-f-area', ''); app.input('#tut-f-level', '2');
ok(app.$$('.tut-grid a.card').some(a => a.getAttribute('href') === '#tutorial-tqa'), 'level filter keeps level 2');
app.input('#tut-f-level', '');

// the runner
app.visit('tutorial-tqa');
ok(app.$$('#tut-step').length === 1 && app.$$('.tut-rail button').length === 4, 'runner shows step 1 and a rail of 3 steps plus the wrap-up');
const said = []; const realAnn = BL.ui.announceResults; BL.ui.announceResults = t => { said.push(t); };
app.input('#tut-in-0-0', '1.7'); app.click('#tut-check-0-0');
ok(said.length === 1 && /Not within/.test(said[0]), 'a graded tutorial answer is announced once through the status region (' + said.join(' | ') + ')');
ok(app.text('#tut-fb-0-0').indexOf('Not within') >= 0, 'a wrong answer is rejected');
ok(app.text('#tut-fb-0-0').indexOf('because') >= 0, 'the why is shown after an answer');
app.input('#tut-in-0-0', '1,6'); app.click('#tut-check-0-0');
ok(app.text('#tut-fb-0-0').indexOf('Correct') >= 0, 'retry with a comma decimal at the edge is accepted');
ok(said.length === 2 && said[1] === 'Correct', 'a right tutorial answer is announced as Correct'); BL.ui.announceResults = realAnn;
const saved = BL.store.get('tutorials', {});
ok(saved.tqa && saved.tqa.a['0.0'].ok === true && saved.tqa.a['0.0'].v === '1,6', 'answer saved in the store under the tutorial id');
ok(L.stepDone(BL.TUTORIALS.find(t => t.id === 'tqa'), saved.tqa, 0), 'step 1 counts as done');
app.click('#tut-next');
ok(app.text('#tut-step').indexOf('Step 2 of 3') >= 0, 'next goes to step 2');
app.input('#tut-text-1-0', 'my own words here'); app.click('#tut-model-1-0');
ok(!!app.$('#tut-compare-1-0') && app.text('#tut-compare-1-0').indexOf('the model') >= 0, 'model answer on request, beside the trainee\'s own answer');
app.visit('tutorials'); app.visit('tutorial-tqa');
ok(app.text('#tut-step').indexOf('Step 2 of 3') >= 0, 'step restored after leaving');
ok(app.$('#tut-text-1-0').value === 'my own words here', 'written answer restored');
app.click('#tut-rail-0');
ok(app.$('#tut-in-0-0').value === '1,6' && app.text('#tut-fb-0-0').indexOf('Correct') >= 0, 'numeric answer restored');
app.click('#tut-next'); app.click('#tut-next'); app.click('#tut-next');
ok(!!app.$('#tut-wrapup') && app.text('#tut-wrapup').indexOf('Take away') >= 0, 'wrap-up page reached');
ok(app.text('#tut-reading').indexOf('Chapter 6') >= 0 && app.text('#tut-reading').indexOf('Unknown reference') >= 0, 'reading list resolves keys and flags an unknown one');
ok(BL.store.get('tutorials', {}).tqa.done === true, 'done flag saved');
ok(touched.indexOf('m1:tutorial') >= 0, 'touchModule called for the tutorial\'s modules');
app.visit('tutorials');
ok(app.text('#tut-tqa').indexOf('Done') >= 0, 'list shows the done mark');
app.click('#tut-f-notdone');
ok(app.$$('.tut-grid a.card').every(a => a.getAttribute('href') !== '#tutorial-tqa'), '"not done" filter hides it');
app.click('#tut-f-notdone');

// no questions, and no steps
app.visit('tutorial-tnone');
ok(!app.$('.tut-ask') && !!app.$('#tut-next'), 'a tutorial with no questions runs');
app.click('#tut-next');
ok(!!app.$('#tut-wrapup') && !app.$('#tut-score'), 'and finishes without a score line');
app.visit('tutorial-tempty');
ok(!!app.$('#tut-wrapup'), 'a tutorial with no steps opens on its wrap-up');
app.visit('tutorial-nonesuch');
ok(app.text('#view').indexOf('no tutorial called') >= 0, 'unknown tutorial id says so');

// the return bar
const bar = () => app.$('#learn-back');
app.visit('tutorial-tqa'); app.click('#tut-rail-0');
app.click('#tut-go');
ok(hash() === '#bench-pdd', 'go opens the simulator route (' + hash() + ')');
app.pump(2);
ok(bar() && !bar().hidden && /Back to the tutorial: step 1 of 3/.test(app.text('#learn-back-go')), 'return bar shows "' + (bar() ? app.text('#learn-back-go') : 'nothing') + '"');
app.visit('library');
ok(!bar().hidden, 'return bar stays on other pages');
app.click('#learn-back-go'); app.pump(2);
ok(bar().hidden, 'bar hides when the trainee is back on the tutorial');
ok(!BL.store.get('tutorials', {})._back, 'and the return point is cleared');
app.click('#tut-go'); app.pump(2); app.click('#learn-back-x'); app.pump(1);
ok(bar().hidden && !BL.store.get('tutorials', {})._back, 'dismiss removes the bar and the return point');

// library
app.visit('library');
ok(app.$$('.lib-entry[data-ref]').length === 0 && app.$$('.grp').length >= 2, 'the library opens collapsed: nothing is listed until a group is opened');
app.click('#lib-show-all');
const keys = Object.keys(BL.REFS), cited = [...L.citedKeys()];
ok(app.$$('.lib-entry[data-ref]').length === keys.length, 'library lists every registry entry once (' + keys.length + ')');
const ghost = app.$$('[data-unknown]').map(e => e.getAttribute('data-unknown'));
ok(cited.filter(k => !BL.REFS[k]).every(k => ghost.indexOf(k) >= 0) && ghost.indexOf('ghostkey') >= 0 && ghost.indexOf('nosuchkey') >= 0, 'unknown cited keys are flagged: ' + ghost.join(', '));
ok(app.text('#lib-podgorsak').indexOf('Module: M one') >= 0 && app.text('#lib-podgorsak').indexOf('Chapter 6') >= 0, 'an entry lists who cites it and where');
ok(app.text('#lib-podgorsak').indexOf('Free to download from the publisher') >= 0, 'free mark shown');
BL.addRefs({ unchecked1: { kind: 'paper', cite: 'Nobody (2000). X.', checked: false } });
app.visit('library'); app.click('#lib-show-all');
ok(app.text('#lib-unchecked1').indexOf('Citation not checked') >= 0, 'unchecked citations say so');
app.input('#lib-search', 'zzzzzz'); ok(app.$$('.lib-entry[data-ref]').length === 0, 'library search');
app.input('#lib-search', '');
app.visit('library-plan-beams');
ok(app.$$('.lib-entry[data-ref]').length >= 3 && app.text('#lib-plan-intro').indexOf('cite') >= 0, 'reading plan for an area lists its documents');
const order = app.$$('.lib-entry[data-ref]').map(e => e.getAttribute('data-ref'));
ok(order.indexOf('podgorsak') >= 0 && order.indexOf('podgorsak') < order.indexOf('khan'), 'in the order of the module refs');

// the map
for (const path of ['teap', 'abr', 'aapm']) {
  app.visit('map-' + path);
  const C = BL.CURRICULA[path], ids = [];
  C.areas.forEach(a => a.topics.forEach(t => t.los.forEach(l => ids.push(l.id))));
  const shown = app.$$('.map-lo').map(e => e.getAttribute('data-lo'));
  const dup = shown.filter((x, i) => shown.indexOf(x) !== i);
  ok(shown.length === ids.length && dup.length === 0 && ids.every(i => shown.indexOf(i) >= 0), path + ': all ' + ids.length + ' ids shown exactly once');
  const unc = app.$$('[data-un]').length, S = L.mapStats(path, L.mapIndex());
  ok(unc === S.uncovered.length && S.covered + unc === S.total, path + ': ' + S.covered + ' covered + ' + unc + ' uncovered = ' + S.total + ' (planned ' + S.planned + ')');
}
ok(L.mapIndex().idx.teap['3.1.1'].mods.indexOf('m1') >= 0, 'a module\'s lo list puts it against its outcome');
ok(Object.keys(BL.CURRICULA_PLAN).length === 59, 'plan has 59 modules');
const everyPlanned = ['teap', 'abr', 'aapm'].every(p => { const ix = L.mapIndex().idx[p]; return Object.keys(ix).every(id => ix[id].planned.length); });
ok(everyPlanned, 'every id in the data file is in the plan');
console.log(fails ? fails + ' CHECK(S) FAILED' : 'all learn checks passed');
process.exit(fails ? 1 : 0);
