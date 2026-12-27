// Tests for src/mods/learn.js: tutorial list and runner, a step in the guide strip of a lab, library, curriculum map.   node tools/t_learn.mjs
import { boot } from './dom.mjs';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/mods/learn.js', import.meta.url), 'utf8');
const app = boot({ mods: ['mods/learn.js'], content: ['content/00_refs.js', 'content/00_curricula.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, L = BL.learn;
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok    ' : 'FAIL  ') + msg); if (!c) fails++; };
const hash = () => app.window.location.hash;
const tutLinks = () => app.$$('#tut-list .item a.item-link');       // the cards of the list are item cards (BL.ui.item); the title is the link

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
ok(app.text('h1') === BL.sections(null, true).find(s => s.id === 'tutorials').title && app.text('h1') === 'Tutorials', 'the h1 of the list is its name in the sidebar (' + app.text('h1') + ')');
{
  const heads = app.$$('#tut-list .grp-h'), open = heads.filter(b => b.getAttribute('aria-expanded') === 'true'), bodyOf = b => app.$('#' + b.getAttribute('aria-controls'));
  ok(open.length === 1 && open[0] === heads[0] && heads.length >= 2, 'on arrival the first group is open and the others are closed (' + heads.length + ' groups)');
  ok(!bodyOf(heads[0]).hidden && bodyOf(heads[0]).querySelectorAll('.item').length > 0 && heads.slice(1).every(b => bodyOf(b).hidden), 'the open group shows its cards');
  ok(app.text('#tut-count').indexOf(BL.TUTORIALS.length + ' of ' + BL.TUTORIALS.length + ' tutorials') >= 0, 'the page says how many tutorials are shown of how many (' + app.text('#tut-count') + ')');
  app.click('#tut-expand'); ok(app.$$('#tut-list .grp-h').every(b => b.getAttribute('aria-expanded') === 'true'), '"Open all groups" opens every group');
  app.click('#tut-expand'); ok(app.$$('#tut-list .grp-h').every(b => b.getAttribute('aria-expanded') === 'false'), 'and closes them again');
  app.click('#tut-expand');
}
ok(tutLinks().length >= 5, 'list shows the tutorials (' + tutLinks().length + ')');
app.input('#tut-search', 'no questions');
ok(tutLinks().length === 1, 'search filters the list');
app.input('#tut-search', 'zzzz');
ok(!!app.$('#tut-empty'), 'an empty result says so');
app.input('#tut-search', '');
app.input('#tut-f-area', 'beams');
ok(tutLinks().every(a => a.getAttribute('href') !== '#tutorial-tnone'), 'area filter');
app.input('#tut-f-area', ''); app.input('#tut-f-level', '2');
ok(tutLinks().some(a => a.getAttribute('href') === '#tutorial-tqa'), 'level filter keeps level 2');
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
{ const h2 = [], realA = BL.ui.announce; BL.ui.announce = t => { h2.push(t); };
  ok(app.$('#tut-prev').getAttribute('aria-disabled') === 'true', 'Previous on the first step is a Tab stop that says it cannot act'); app.click('#tut-prev');
  ok(app.text('#tut-step').indexOf('Step 1 of 3') >= 0 && !h2.length, 'and does nothing');
  ok(app.$('#tut-in-0-0').getAttribute('aria-labelledby') === 'tut-q-0-0 tut-u-0-0' && !!app.$('#tut-q-0-0') && !!app.$('#tut-u-0-0') && app.$('#tut-ask-0-0').getAttribute('role') === 'group', 'the field is named by its question and its unit, in a named group');
  app.click('#tut-next');
  ok(h2.length === 1 && h2[0] === 'Step 2 of 3', 'the new step is said once (' + h2.join(' | ') + ')'); BL.ui.announce = realA;
  ok(app.document.activeElement === app.$('#tut-step-title') && app.text('#tut-step-title') === 'Two', 'and its heading has the focus'); }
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
ok(tutLinks().every(a => a.getAttribute('href') !== '#tutorial-tqa'), '"not done" filter hides it');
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
// starting again asks once more before it erases anything
app.visit('tutorial-tqa'); app.click('#tut-rail-wrap'); app.click('#tut-restart');
ok(!app.$('#tut-restart-ask').hidden && !!BL.store.get('tutorials', {}).tqa.a['0.0'], 'Start again asks first, and nothing is erased yet');
app.click('#tut-restart-no'); ok(app.$('#tut-restart-ask').hidden && !!BL.store.get('tutorials', {}).tqa.a['0.0'], 'keeping the answers keeps them');

// a step in the guide strip of the lab its link names (there is no return bar on the page any more)
const guide = () => BL.ui.guide.current(), back = () => BL.store.get('tutorials', {})._back;
app.visit('tutorial-tqa'); app.click('#tut-rail-0');
ok(!guide() && !back(), 'no step is in a guide strip before the trainee follows a link');
app.click('#tut-go');
ok(hash() === '#bench-pdd', 'go opens the simulator route (' + hash() + ')');
app.pump(2);
ok(guide() && guide().lab === 'bench' && guide().n === 1 && guide().of === 3 && guide().title === 'One' && guide().tutorial === 'Test tutorial', 'the step is published to the guide strip of that lab: step ' + (guide() ? guide().n + ' of ' + guide().of : 'nothing'));
ok(guide().say === 'Q', 'the one line of the closed strip is the question of the step, whole, not a cut piece of its text (' + guide().say + ')');
ok(guide().action.label === 'Back to the tutorial' && /b/.test(guide().body.textContent), 'with the text of the step and "Back to the tutorial"');
ok(back() && back().id === 'tqa' && back().step === 0, 'and saved, so it is there after a reload');
ok(app.$$('.learn-back').length === 0 && !/position:\s*fixed/.test(src.slice(src.indexOf("BL.addStyle('learn'"), src.indexOf('  `);'))), 'no fixed pill: nothing of these pages is fixed over another page');
// the strip itself, on a workbench whose section is the lab of the step
BL.addSection('beamlab', 'tlab', 'Test lab', 99);
BL.views.tlab = { enter(root) { root.appendChild(BL.ui.workbench({ id: 'tlab', section: 'tlab', title: 'Test lab', stage: { title: 'S' }, controls: [] }).root || BL.h('div')); }, leave() {} };
BL.addTutorial({ id: 'tlabtut', title: 'Lab tutorial', area: 'physics', level: 1, steps: [{ h: 'Read it', body: '<p>Read the dial.</p>', go: ['tlab', 'Open'], ask: { q: 'Dial?', ans: 4, tol: 0.1, unit: 'cm' } }, { h: 'Then', body: 'b' }], wrap: 'w' });
app.visit('tutorial-tlabtut'); app.click('#tut-go'); app.visit('tlab'); app.pump(2);
ok(!!app.$('#tlab-guide') && !app.$('#tlab-guide').hidden && /Read the dial/.test(app.text('#tlab-guide')) && /Step 1 of 2/.test(app.text('#tlab-guide')), 'the lab shows the step in its guide strip', app.text('#tlab-guide'));
app.click('#tlab-guide-whole');
ok(!!app.$('#tut-in-0-0'), 'the whole step holds its question too');
app.input('#tut-in-0-0', '4'); app.click('#tut-check-0-0');
ok(/Correct/.test(app.text('#tut-fb-0-0')) && BL.store.get('tutorials', {}).tlabtut.a['0.0'].ok === true, 'an answer given in the strip is checked and saved with the tutorial');
app.visit('library'); app.pump(2);
ok(!!guide() && !!back() && !app.$('#tut-return'), 'the step waits while the trainee is on another page, and nothing is drawn there');
app.visit('tlab'); app.pump(2); app.click('#tlab-guide-step-next'); app.pump(2);
ok(hash() === '#tutorial-tlabtut' && app.$('#tut-in-0-0').value === '4', '"Back to the tutorial" returns to the step, with the answer given in the lab');
ok(!guide() && !back(), 'and the step is out of the strip and of the record');
app.click('#tut-go'); app.visit('tlab'); app.pump(2); app.click('#tlab-guide-leave'); app.pump(2);
ok(!guide() && !back() && app.$('#tlab-guide').hidden, 'leaving clears the strip and the record');
// a page with no guide strip of its own: the same step as a line in the page, in the flow
BL.addSection('beamlab', 'tplain', 'Plain lab', 99);
BL.views.tplain = { enter(root) { root.appendChild(BL.h('div', { class: 'wrap' }, BL.h('header', null, BL.h('h1', { text: 'Plain lab' })), BL.h('p', { text: 'x' }))); }, leave() {} };
BL.TUTORIALS.find(t => t.id === 'tlabtut').steps[0].go = ['tplain', 'Open'];
app.visit('tutorial-tlabtut'); app.click('#tut-go'); app.pump(2); await new Promise(r => setTimeout(r, 20));
ok(!!app.$('#tut-return') && /Step 1 of 2/.test(app.text('#tut-return')) && /Read the dial/.test(app.text('#tut-return')) && !!app.$('#tut-return-go'), 'a page without a guide strip shows the step as a line under its heading');
app.click('#tut-return-leave'); app.pump(2);
ok(!app.$('#tut-return') && !back(), 'and lets it go on leave');
{
  // the page change of a browser: the new view is built a moment after the address has changed
  const wait = ms => new Promise(r => setTimeout(r, ms)); let used = 0, early = false;
  app.visit('tutorial-tlabtut'); await wait(20); app.pump(2);
  document.startViewTransition = fn => { used++; let end; const p = new Promise(r => { end = r; }); setTimeout(() => { early = !!app.$('#tut-return'); fn(); end(); }, 16); return { finished: p, ready: p, updateCallbackDone: p, skipTransition() {} }; };
  app.click('#tut-go'); for (let i = 0; i < 12; i++) { await wait(10); app.pump(1); }
  ok(used === 1 && app.text('h1') === 'Plain lab', 'the change to the lab was an animated one (' + used + ')');
  ok(!early, 'the step is not drawn into the page that is leaving');
  ok(!!app.$('#tut-return') && app.$('#view').contains(app.$('#tut-return')) && !!app.$('#tut-return-go'), 'after an animated page change the step and the way back stand in the new page');
  document.startViewTransition = undefined; await wait(20);
  app.click('#tut-return-go'); for (let i = 0; i < 4; i++) { await wait(10); app.pump(1); }
  ok(hash() === '#tutorial-tlabtut' && !app.$('#tut-return') && !back(), 'and its button goes back to the step');
}
BL.TUTORIALS.splice(BL.TUTORIALS.findIndex(t => t.id === 'tlabtut'), 1);

// library (BL.link writes the address in place; the stand-in page has no history, so what it is given is read here)
const links = [], realLink = BL.link; BL.link = (route, name) => { links.push(route); return realLink(route, name); };
app.visit('library');
ok(app.text('h1') === BL.sections(null, true).find(s => s.id === 'library').title && app.text('h1') === 'Library', 'the h1 of the library is its name in the sidebar');
{
  const heads = app.$$('#lib-groups .grp-h'), first = app.$$('#lib-groups .grp')[0];
  ok(heads.length >= 2 && heads[0].getAttribute('aria-expanded') === 'true' && heads.slice(1).every(b => b.getAttribute('aria-expanded') === 'false'), 'the library opens with its first kind open and the others closed');
  ok(app.$$('.lib-entry[data-ref]').length === 8 && first.querySelectorAll('.lib-entry[data-ref]').length === 8, 'eight documents are listed until more are asked for (' + app.$$('.lib-entry[data-ref]').length + ')');
  links.length = 0; app.click('#lib-tab-plan'); ok(/^library-plan-[a-z]+$/.test(links.join()) && !!app.$('#lib-plan-area'), 'the Reading plan tab writes the address (' + links.join() + ')');
  links.length = 0; app.click('#lib-tab-all'); ok(links.join() === 'library' && !!app.$('#lib-count'), 'and All documents puts it back');
  const same = Object.keys(BL.REFS).filter(k => L.citeParts(BL.REFS[k].cite).join('') !== BL.REFS[k].cite);
  ok(!same.length, 'setting a title in bold changes no word of a citation' + (same.length ? ': ' + same.slice(0, 5).join(', ') : ''));
  const bold = c => L.citeParts(c)[1];
  ok(bold('Nye J A, Dugas J P, et al. (2025). AAPM Task Group No. 249.B: essentials and guidelines. Journal of Applied Clinical Medical Physics 26(6).') === 'AAPM Task Group No. 249.B: essentials and guidelines.', 'a title does not end at "No."');
  ok(bold('Miften M et al. (2018). Tolerance limits: recommendations of AAPM Task Group No. 218. Medical Physics 45, e53–e83.') === 'Tolerance limits: recommendations of AAPM Task Group No. 218.', 'the number of the report belongs to its title');
  ok(bold('Joiner M C, van der Kogel A J (eds). Basic Clinical Radiobiology. CRC Press.') === 'Basic Clinical Radiobiology.', 'an editor is not a title');
  ok(bold('Chen X, et al. Technical Note: Dose effects of 1.5 T transverse magnetic field. Medical Physics 2016;43(8):4797.') === 'Technical Note: Dose effects of 1.5 T transverse magnetic field.', '"et al." is not a title');
  ok(bold('NEMA. Digital Imaging and Communications in Medicine (DICOM) Standard, NEMA PS3 (published also as ISO 12052). National Electrical Manufacturers Association, Rosslyn, Virginia. Republished several times a year.') === '', 'nor is a publisher: such a citation stays plain');
  const odd = Object.keys(BL.REFS).filter(k => /^et al\b|\(eds?\.?\)\.?$|\bNo\.$/.test(bold(BL.REFS[k].cite)));
  ok(!odd.length, 'no citation of the registry has such a title' + (odd.length ? ': ' + odd.join(', ') : ''));
}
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
{
  // on a phone the search and the documents come first, the numbers of the library after them; one order in the page for each width
  const at = () => Array.from(app.$('#lib-filters').parentNode.children).map(e => (e.id === 'lib-filters' ? 'search' : e.id === 'lib-groups' ? 'documents' : e.id === 'lib-note' ? 'note' : e.querySelector('#lib-count') ? 'count' : e.querySelector('#lib-t-docs') ? 'numbers' : '')).filter(Boolean).join();
  ok(at() === 'numbers,search,count,documents', 'on a wide page: the numbers, the search, the count, the documents (' + at() + ')');
  const tier = BL.ui.tier; BL.ui.tier = () => 'compact'; app.visit('library'); ok(at() === 'search,count,documents,numbers,note', 'on a phone: the search, the count, the documents, then the numbers and the note (' + at() + ')');
  BL.ui.tier = tier; app.visit('library'); app.click('#lib-show-all');
  const said = [], real = BL.ui.announceResults; BL.ui.announceResults = t => said.push(t);
  app.input('#lib-search', 'dosimetry'); ok(said.length >= 1 && said.every(t => t === app.text('#lib-count')), 'a search tells its count to the announcer (' + said[0] + ')');
  said.length = 0; app.visit('library'); app.visit('map'); app.visit('tutorials'); app.pump(2); ok(!said.length, 'and a page that opens says no count');
  ok(!/'aria-live'/.test(src), 'these pages have no live region of their own'); BL.ui.announceResults = real; app.visit('library'); app.click('#lib-show-all');
}
app.input('#lib-search', 'zzzzzz'); ok(app.$$('.lib-entry[data-ref]').length === 0, 'library search');
app.input('#lib-search', '');
app.visit('library-plan-beams');
ok(app.$$('.lib-entry[data-ref]').length >= 3 && app.text('#lib-plan-intro').indexOf('cite') >= 0, 'reading plan for an area lists its documents');
const order = app.$$('.lib-entry[data-ref]').map(e => e.getAttribute('data-ref'));
ok(order.indexOf('podgorsak') >= 0 && order.indexOf('podgorsak') < order.indexOf('khan'), 'in the order of the module refs');

// the map
app.visit('map');
ok(app.text('h1') === BL.sections(null, true).find(s => s.id === 'map').title && app.text('h1') === 'Curriculum map', 'the h1 of the map is its name in the sidebar');
links.length = 0; app.click('#map-tab-abr'); ok(links.join() === 'map-abr' && app.$('#map-tab-abr').getAttribute('aria-selected') === 'true' && app.$$('.map-lo').length > 0, 'a curriculum tab writes the address (' + links.join() + ')');
{
  const css = src.slice(src.indexOf("BL.addStyle('learn'"), src.indexOf('  `);')), bar = (/\.map-bar > i \{([^}]*)\}/.exec(css) || [])[1] || '';
  ok(/background: var\(--ink-3\)/.test(bar) && !/var\(--s\d/.test(css), 'the coverage bars are neutral ink: no series colour in the styles of these pages');
  ok(app.$$('.map-area').length === BL.CURRICULA.abr.areas.length && app.$$('.map-area').every(a => /\d+ of \d+/.test(a.textContent) && /Complete|missing/.test(a.textContent)), 'each area says its count and what is missing, in words');
  const id = BL.CURRICULA.abr.areas[0].topics[0].los[0].id.toLowerCase();
  app.input('#map-search', id); ok(app.$$('.map-lo').some(e => !e.hidden) && /items shown/.test(app.text('#map-shown')) && app.$$('.map-area').filter(a => !a.hidden).every(a => !a.querySelector('.map-body').hidden), 'a search opens the areas with a match and hides the others (' + app.text('#map-shown') + ')');
  app.input('#map-search', ''); ok(app.$$('.map-area').every(a => !a.hidden && a.querySelector('.map-body').hidden), 'and clearing it puts the rows back');
}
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
{
  const inPlace = ['teap', 'abr', 'aapm'].every(p => { app.visit('map-' + p); const n = app.$('#map-note'), t = BL.CURRICULA[p].note; return t ? !!n && n.localName === 'p' && n.textContent === t : !n; });
  ok(inPlace, 'what a list holds and leaves out stands open on the page of each curriculum');
  app.visit('map-teap'); ok(!!app.$('#map-t-planned') && /Planned only/.test(app.text('#map-coverage')), 'while a planned module is not written, "planned" is counted and can be chosen');
}
ok(/#tut-page \.tut-rail \{ display: flex;/.test(src), 'wide tutorials show a row of step buttons');
ok(/#view\[data-tier="compact"\] #tut-page \.tut-rail \{ display: none;/.test(src) &&
   /#view\[data-tier="compact"\] \.tut-step-picker \{ display: grid;/.test(src), 'compact tutorials replace the row with a step picker');
ok(L.mapIndex().idx.teap['3.1.1'].mods.indexOf('m1') >= 0, 'a module\'s lo list puts it against its outcome');
ok(Object.keys(BL.CURRICULA_PLAN).length === 59, 'plan has 59 modules');
const everyPlanned = ['teap', 'abr', 'aapm'].every(p => { const ix = L.mapIndex().idx[p]; return Object.keys(ix).every(id => ix[id].planned.length); });
ok(everyPlanned, 'every id in the data file is in the plan');
console.log(fails ? fails + ' CHECK(S) FAILED' : 'all learn checks passed');
process.exit(fails ? 1 : 0);
