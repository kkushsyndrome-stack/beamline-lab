// Tests of the mission framework (core.js), the mission dock, predictions and celebrations (ui.js), the streak, and the
// missions hub.   node tools/t_missions.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/about.js', 'mods/learn.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, M = BL.missions, U = BL.ui, h = BL.h, doc = app.document;
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + info : '')); } };
const $ = s => app.$(s), $$ = s => app.$$(s);
const events = []; const offEv = M.on(ev => events.push(ev.type + ':' + (ev.id || '')));

// ---- a test section with a workbench and set-ups
BL.addSection('beamlab', 'mtest', 'Mission test bench', 99);
BL.addPresets('mtest', [{ id: 'p1', title: 'First set-up' }, { id: 'p2', title: 'Second set-up' }]);
let entered = [];
BL.views.mtest = { enter(root, arg) { entered.push(arg || ''); const wb = U.workbench({ id: 'mtest', eyebrow: 'Test', title: 'Mission test bench', purpose: 'A page for the tests.', presets: { view: 'mtest', current: arg } }); root.appendChild(wb.root); BL.mtestWb = wb; }, leave() {} };
BL.addSection('beamlab', 'mnone', 'No missions here', 98);
BL.views.mnone = { enter(root) { const wb = U.workbench({ id: 'mnone', title: 'Nothing' }); root.appendChild(wb.root); }, leave() {} };

// ---- registration
let threw = 0; try { BL.addMission({ section: 'mtest', title: 'x' }); } catch (e) { threw++; } try { BL.addMission({ id: 'mtest-bad', title: 'x' }); } catch (e) { threw++; } try { BL.addMission({ id: 'mtest-bad2', section: 'Bad Section' }); } catch (e) { threw++; }
ok(threw === 3, 'a mission needs an id and a section that is a route name');
BL.addMission({ id: 'mtest-two', section: 'mtest', title: 'Second mission', goal: 'Do the second thing.', level: 2, preset: 'p2', learn: 'Why: because.' });
BL.addMission({ id: 'mtest-one', section: 'mtest', title: 'Flatten a 20 Ã— 20 field', goal: 'Scan a profile and read its flatness.', level: 1, preset: 'p1',
  steps: ['Choose 6 MV', 'Set 20 Ã— 20', 'Run a crossline scan'], hint: 'Flatness is measured over the central 80 % of the field.', learn: 'Why: the horns come from the flattening filter.', stars: ['Scan done', 'Flatness within 0.5 %', 'Under 3 minutes'] });
BL.addMission({ id: 'mtest-hp', section: 'mtest', title: 'Health physics only', level: 1, roles: ['hp'] });
BL.addMission({ id: 'mtest-odd', section: 'mtest', title: 'Odd level', level: 7, steps: 'not a list' });
const odd = M.get('mtest-odd');
ok(odd.level === 1 && Array.isArray(odd.steps) && odd.steps.length === 0 && odd.stars.length === 0 && odd.preset === null, 'a mission is normalised: level 1 to 3, steps and stars are lists');
BL.addMission({ id: 'mtest-odd', section: 'mtest', title: 'Odd level, replaced', level: 3 });
ok(BL.MISSIONS.filter(m => m.id === 'mtest-odd').length === 1 && M.get('mtest-odd').title === 'Odd level, replaced', 'a mission with the same id replaces the old one');
const ids = () => M.list('mtest').map(m => m.id).join(',');
ok(ids() === 'mtest-one,mtest-hp,mtest-two,mtest-odd', 'list(section): sorted by level, then the order of registration', ids());
BL.setRole('romp', false);
ok(ids() === 'mtest-one,mtest-two,mtest-odd' && M.list('mtest', true).length === 4, 'list follows the pathway (a mission for HP only is left out for ROMP), unless every is asked', ids());
BL.setRole(undefined, true); ok(M.list('mtest').length === 4, '"show all sections" shows every mission'); BL.setRole('romp', false);
ok(M.list(null).every(m => BL.serves(m)) && M.list(null).length >= 3, 'list() with no section lists every mission for the pathway');

// ---- state, start, step, progress, complete
let s = M.state('mtest-one');
ok(!s.started && !s.done && s.stars === 0 && s.best === null && s.progress === 0 && s.steps.length === 3 && s.steps.every(x => !x) && !s.active && M.active() === null, 'a mission starts empty');
ok(M.step('mtest-one', 0) === false && M.progress('mtest-one', 0.5) === false && M.complete('mtest-one', { stars: 3 }) === false && !M.state('mtest-one').done, 'step, progress and complete are quiet when the mission is not active');
ok(M.start('mtest-one', { go: false }) === true && M.active() === 'mtest-one' && M.state('mtest-one').started && M.state('mtest-one').active, 'start makes it the active mission');
app.fire('#view', 'keydown'); // a mission credits nothing until the trainee has acted after Start: one trusted key press stands for that
ok(M.step('mtest-one', 0) === true && M.step('mtest-one', 0) === false && M.step('mtest-one', 9) === false && M.step('mtest-one', -1) === false, 'step ticks once; out-of-range steps are ignored');
s = M.state('mtest-one'); ok(s.steps.join() === 'true,false,false' && Math.abs(s.progress - 1 / 3) < 1e-9, 'one of three steps is a third of the way', s.progress);
ok(M.progress('mtest-one', 0.8, '2 of 3 depths') === true && M.state('mtest-one').progress === 0.8 && M.state('mtest-one').note === '2 of 3 depths', 'progress takes a fraction and a note');
M.progress('mtest-one', 7); ok(M.state('mtest-one').progress === 1 || M.state('mtest-one').progress <= 1, 'progress is clamped to 1');
ok(M.progress('mtest-one', NaN) === false && M.progress('mtest-one', null) === false, 'progress ignores a non-number');
ok(M.complete('mtest-one', { stars: 2, value: 0.42, unit: '%', note: 'Flatness' }) === true, 'complete while active');
s = M.state('mtest-one');
ok(s.done && s.stars === 2 && s.best.value === 0.42 && s.best.unit === '%' && s.result.stars === 2 && s.progress === 1 && s.steps.join() === 'true,false,false', 'the result is kept: done, stars, best; only the step taken is ticked (a completion ticks none)');
ok(M.complete('mtest-one', { stars: 2 }) === false && M.complete('mtest-one', { stars: 1 }) === false, 'complete is idempotent: the same or fewer stars change nothing');
ok(M.complete('mtest-one', { stars: 3, value: 0.3, unit: '%', note: 'Flatness' }) === true && M.state('mtest-one').stars === 3 && M.state('mtest-one').best.value === 0.3, 'more stars in the same run are kept as the best');
ok(M.complete('mtest-one', { stars: 9 }) === false && M.state('mtest-one').stars === 3, 'stars are at most 3');
ok(U.missionResult(M.state('mtest-one').best) === 'Flatness: 0.3 %' && U.missionResult({ value: null, note: '' }) === 'Goal met', 'the result line reads naturally');
M.start('mtest-one', { go: false });
app.fire('#view', 'keydown'); // a mission credits nothing until the trainee has acted after Start: one trusted key press stands for that
s = M.state('mtest-one'); ok(s.done && s.stars === 3 && s.result === null && s.steps.every(x => !x) && s.progress === 0, 'a replay starts a new run and keeps the best');
ok(M.complete('mtest-one', { stars: 1 }) === true && M.state('mtest-one').stars === 3 && M.state('mtest-one').result.stars === 1, 'a weaker replay is recorded for the run but the best stays');
M.start('mtest-two', { go: false });
app.fire('#view', 'keydown'); // a mission credits nothing until the trainee has acted after Start: one trusted key press stands for that
ok(M.active() === 'mtest-two' && !M.state('mtest-one').active, 'one mission is active at a time');
ok(M.complete('mtest-two') === true && M.state('mtest-two').stars === 3, 'a mission with no star criteria gives full stars');
M.start('mtest-odd', { go: false }); M.stop(); ok(M.active() === null, 'stop leaves no mission active');
BL.addMission({ id: 'mtest-crit', section: 'mtest', title: 'With criteria', stars: ['a', 'b', 'c'] }); M.start('mtest-crit', { go: false }); app.fire('#view', 'keydown'); // a mission credits nothing until the trainee has acted after Start: one trusted key press stands for that
M.complete('mtest-crit');
ok(M.state('mtest-crit').stars === 1, 'a mission with star criteria and no stars given earns one star'); M.stop();
// auto missions count whatever is active
BL.addMission({ id: 'tutorials-autotest', section: 'tutorials', title: 'An automatic one', auto: true, stars: ['one'] });
ok(M.progress('tutorials-autotest', 0.5, '1 of 2') === true && M.complete('tutorials-autotest', { stars: 1 }) === true && M.state('tutorials-autotest').done && M.active() === null, 'an auto mission listens without being started');
// next and summary
ok(M.next('mtest-one') && M.next('mtest-one').id === 'mtest-odd', 'next suggests an open mission in the same section first', M.next('mtest-one') && M.next('mtest-one').id);
const sum = M.summary(M.list('mtest'));
ok(sum.total === 4 && sum.done === 3 && sum.stars === 3 + 3 + 1 && sum.max === 12 && sum.three === 2, 'summary counts missions done and stars', JSON.stringify(sum));
ok(events.indexOf('start:mtest-one') >= 0 && events.indexOf('step:mtest-one') >= 0 && events.indexOf('complete:mtest-one') >= 0 && events.indexOf('stop:mtest-odd') >= 0, 'events are sent for start, step, complete and stop');
offEv(); const before = events.length; M.start('mtest-two', { go: false }); M.stop(); ok(events.length === before, 'on() returns an unsubscribe function');
// saved in the store and in the progress file
BL.store.flush();
const saved = JSON.parse(app.window.localStorage.getItem('beamline-lab-v1'));
ok(saved.missions && saved.missions.m['mtest-one'].st === 3 && saved.missions.m['mtest-one'].d > 0, 'missions are saved under the store key "missions"');
const file = JSON.stringify(BL.about.buildExport());
const parsed = BL.about.parseProgress(file);
ok(parsed.ok && parsed.state.missions && parsed.state.missions.m['mtest-one'].st === 3, 'the progress file carries the missions');
M.reset(); ok(!M.state('mtest-one').done && M.active() === null, 'reset forgets the records');
BL.about.applyState(parsed.state); ok(M.state('mtest-one').stars === 3 && M.state('mtest-two').done, 'importing the file brings the missions back');
M.reset('mtest-two'); ok(!M.state('mtest-two').done && M.state('mtest-one').done, 'reset(id) forgets one mission');

// ---- the streak
{
  const A = BL.activity, real = A.clock, D = 86400000, base = new Date(2026, 11, 1, 10, 0, 0).getTime();
  BL.store.set('activity', {});
  A.clock = () => base; ok(A.streak().current === 0 && !A.streak().today, 'no activity: no streak');
  A.mark('test'); ok(A.streak().current === 1 && A.streak().today, 'one day of activity is a streak of one');
  A.clock = () => base + D; ok(A.streak().current === 1 && !A.streak().today, 'the next morning the streak is still alive until the day ends');
  A.mark('test'); A.clock = () => base + 2 * D; A.mark('test');
  ok(A.streak().current === 3 && A.streak().best === 3, 'three days in a row', JSON.stringify(A.streak()));
  A.clock = () => base + 4 * D; ok(A.streak().current === 0, 'a day missed ends the streak'); A.mark('test');
  ok(A.streak().current === 1 && A.streak().best === 3, 'a new streak starts; the best is kept');
  A.clock = real;
}

// ---- the dock on a workbench
BL.store.set('missions', {});
app.visit('mtest');
const dock = () => $('#mtest-missions');
ok(!!dock() && dock().getAttribute('data-section') === 'mtest', 'the workbench adds the mission dock for its section');
// the dock sits in the frame's guide slot, which is the next element after the page head
ok(dock().parentNode === $('#mtest-guide-slot') && dock().parentNode.parentNode === BL.mtestWb.root && dock().parentNode.previousSibling === BL.mtestWb.head && BL.mtestWb.dock === dock(), 'the dock sits under the page head');
ok(dock().hidden === true && !!$('#mtest-missions-btn') && !!$('#mtest-toolbar-end') && $('#mtest-missions-btn').parentNode === $('#mtest-toolbar-end'), 'idle: no dock line; the dock exists but is hidden, and its button is in the stage toolbar');
ok(/Missions 0\/4/.test(app.text('#mtest-missions-btn')) && $('#mtest-missions-btn').getAttribute('aria-haspopup') === 'dialog', 'idle: the toolbar button says how many missions are done');
app.click('#mtest-missions-btn'); app.pump(1);   // what a trainee sees: the first card in the opened missions sheet
ok(!!$('#mtest-missions-sheet') && /Flatten a 20/.test(app.text('#mtest-missions-sheet .ms-card-t')) && /0\/4/.test(app.text('#mtest-missions-btn')), 'idle: the next mission is named at the top of the missions sheet, with how many are done', app.text('#mtest-missions-sheet .ms-card-t'));
app.click('#mtest-missions-sheet-close'); app.pump(1);
ok($('#mtest-missions-body').hidden && !$('#mtest-missions-toggle') && !$('#mtest-missions-start'), 'idle: no strip, so no toggle and no Start of its own (the idle line is the toolbar button and its sheet)');
app.click('#mtest-missions-btn'); app.pump(1);     // the idle toggle and Start moved into the Missions button's sheet
ok(!!$('#mtest-missions-sheet') && $$('#mtest-missions-list .ms-card').length === 4 && !!$('#mtest-missions-go-mtest-one') && $('#mtest-missions-go-mtest-one').classList.contains('primary'), 'the Missions button opens the missions as cards with start buttons, the next one leading');
ok(!$('#mtest-missions-card-mtest-hp'), 'the dock follows the pathway');
app.click('#mtest-missions-go-mtest-one'); app.pump(1);
ok(!$('#mtest-missions-sheet') || $('#mtest-missions-sheet').open !== true, 'starting a mission from the sheet closes the sheet: the strip takes over');
app.fire('#view', 'keydown'); // a mission credits nothing until the trainee has acted after Start: one trusted key press stands for that
ok(app.window.location.hash === '#mtest-p1' && entered[entered.length - 1] === 'p1' && M.active() === 'mtest-one', 'Start makes it active and loads its set-up', app.window.location.hash);
ok(/is-active/.test(dock().className) && dock().hidden === false && $('#mtest-missions-body').hidden && $('#mtest-missions-toggle').getAttribute('aria-expanded') === 'false', 'active: a slim bar shows, with the checklist one click away');
app.click('#mtest-missions-toggle');
ok(/is-active/.test(dock().className) && /Mission/.test(app.text('#mtest-missions')) && $$('#mtest-missions-steps li').length === 3 && !$('#mtest-missions-body').hidden, 'active: the checklist is open under the line');
ok(/0 of 3 steps/.test(app.text('#mtest-missions')) && $('#mtest-missions .ms-prog').getAttribute('aria-valuenow') === '0', 'active: steps and progress are shown');
M.step('mtest-one', 1); app.pump(2);
ok(/on/.test($('#mtest-missions-step-1').className) && !/on/.test($('#mtest-missions-step-0').className || '') && /1 of 3 steps/.test(app.text('#mtest-missions')), 'a ticked step shows at once');
ok(/Step done/.test(app.text('#mtest-missions-live')), 'the tick is announced to screen readers');
ok(!/ui-cel/.test($('#mtest-missions-step-1').className) && !/ui-cel/.test(($('#mtest-missions .ms-bar') || {}).className || ''), 'a ticked step shows its tick and nothing more (SPEC section 12: a small celebration only for a first completed run)');
M.progress('mtest-one', 0.6); app.pump(2); ok($('#mtest-missions .ms-prog').getAttribute('aria-valuenow') === '67' || $('#mtest-missions .ms-prog').getAttribute('aria-valuenow') === '60', 'progress shows on the bar', $('#mtest-missions .ms-prog').getAttribute('aria-valuenow'));
ok(!!$('#mtest-missions-hint') && /central 80/.test(app.text('#mtest-missions-hint')) && /Flatness within 0.5/.test(app.text('#mtest-missions-body')), 'the hint and the star criteria are shown');
M.complete('mtest-one', { stars: 2, value: 0.42, unit: '%', note: 'Flatness' }); app.pump(2);
ok(/is-done/.test(dock().className) && !!$('#mtest-missions-complete') && $('#mtest-missions-stars').getAttribute('aria-label') === '2 of 3 stars', 'complete: the stars are shown');
ok(/Flatness: 0.42 %/.test(app.text('#mtest-missions-result')) && /horns come from/.test(app.text('#mtest-missions-learn')) && !/Why:/.test(app.text('#mtest-missions-learn')), 'complete: the result and why it matters');
ok(/Mission complete/.test(app.text('#mtest-missions-live')) && /ui-cel/.test($('#mtest-missions-complete').className), 'complete: announced and celebrated');
ok(!!$('#mtest-missions-next') && /Next mission/.test(app.text('#mtest-missions-next')) && !!$('#mtest-missions-replay'), 'complete: the next mission is suggested, and a replay for more stars');
app.click('#mtest-missions-next');
ok(M.active() !== 'mtest-one' && M.active() !== null && /is-active/.test(dock().className), 'Next mission starts the next one', M.active());
app.click('#mtest-missions-stop'); ok(M.active() === null && !/is-active/.test(dock().className), 'Stop this mission returns to the list');
M.start('mtest-one', { go: false }); app.fire('#view', 'keydown'); app.pump(2); M.complete('mtest-one', { stars: 3, value: 0.3, unit: '%', note: 'Flatness' }); app.pump(2);
ok(dock().getAttribute('data-state') === 'done' && !!$('#mtest-missions-complete') && /ui-cel/.test($('#mtest-missions-complete').className), 'a replay that meets a better goal (3 stars after 2) shows the tick and stars and is celebrated (SPEC section 12: a met goal)', $('#mtest-missions-complete') && $('#mtest-missions-complete').className);
app.click('#mtest-missions-close'); M.start('mtest-one', { go: false }); app.fire('#view', 'keydown'); app.pump(2); M.complete('mtest-one', { stars: 3, value: 0.3, unit: '%', note: 'Flatness' }); app.pump(2);
ok(dock().getAttribute('data-state') === 'done' && !!$('#mtest-missions-complete') && !/ui-cel/.test($('#mtest-missions-complete').className), 'a replay completed again that meets no new goal shows the tick and stars, with no celebration (not a first completed run)', $('#mtest-missions-complete') && $('#mtest-missions-complete').className);
M.stop(); app.pump(1);
// phone: one button that opens a sheet
ok(!!$('#mtest-missions-open') && $('#mtest-missions-open').getAttribute('aria-haspopup') === 'dialog', 'phones get one button for the dock');
app.click('#mtest-missions-open'); app.pump(1);
ok(!!$('#mtest-missions-sheet') && $('#mtest-missions-sheet').open === true && $$('#mtest-missions-sheet .ms-card').length === 4 && /Missions/.test(app.text('#mtest-missions-sheet-title')), 'the button opens the missions in a sheet');
ok($$('[id="mtest-missions-list"]').length === 1, 'the sheet and the page never hold the same ids twice');
app.click('#mtest-missions-sheet-close'); ok(!$('#mtest-missions-sheet'), 'the sheet closes');
app.click('#mtest-missions-btn'); app.pump(1);
ok(!!$('#mtest-missions-sheet') && $('#mtest-missions-sheet').open === true && $$('#mtest-missions-sheet .ms-card').length === 4, 'the Missions button in the toolbar opens the mission cards');
app.click('#mtest-missions-sheet-close'); ok(!$('#mtest-missions-sheet'), 'and it closes again');
// no dock where there is nothing to show
app.visit('mnone'); ok(!$('.ms-dock'), 'a section with no missions has no dock');
const wbx = U.workbench({ id: 'mx', title: 'x', missions: false, presets: { view: 'mtest' } }); ok(wbx.dock === null && !wbx.root.querySelector('.ms-dock'), 'missions: false leaves the dock out');
// two workbenches of one section on a page: one dock shows
BL.views.mtwo = { enter(root) { const a = U.workbench({ id: 'mta', title: 'A', missions: 'mtest' }), b = U.workbench({ id: 'mtb', title: 'B', missions: 'mtest' }); root.appendChild(a.root); root.appendChild(b.root); } };
app.visit('mtwo'); app.pump(2);
ok($$('.ms-dock').every(d => d.hidden) && $$('.ms-tool').filter(b => !b.hidden).length === 1, 'two workbenches of one section show one Missions button between them (no dock while idle)');
M.start('mtest-one', { go: false }); app.pump(2);
ok($$('.ms-dock').filter(d => !d.hidden).length === 1, 'two workbenches of one section show one dock between them, once a mission is under way'); M.stop();
// a mission completed where no dock is in sight is told in a toast (it stays until dismissed; two show at a time, so the ones before it go first)
const clearToasts = () => { for (let i = 0; i < 12 && $('#toasts .toast-x'); i++) { $('#toasts .toast-x').click(); app.pump(2); } };
clearToasts();
M.complete('tutorials-autotest', { stars: 1 }); const nt = $('#toasts').childNodes.length; BL.addMission({ id: 'tutorials-auto2', section: 'tutorials', title: 'Another automatic one', auto: true }); M.complete('tutorials-auto2');
ok($('#toasts').childNodes.length === nt + 1 && /Mission complete/.test($('#toasts').lastChild.textContent) && !!$('#toasts').lastChild.querySelector('[role="img"]'), 'an auto mission completed elsewhere shows a toast with its stars');

// ---- predictions
{
  const host = h('div'); doc.body.appendChild(host);
  const P = U.predict({ id: 'pr1', prompt: 'Where is the maximum?', unit: 'cm', tolerance: 0.3 }); host.appendChild(P.el);
  ok(!!$('#pr1') && !!$('#pr1-input') && $('#pr1-input').getAttribute('aria-labelledby') === 'pr1-prompt' && app.text('#pr1-prompt') === 'Where is the maximum?' && $('#pr1').getAttribute('data-state') === 'open', 'predict: a labelled number box with a prompt');
  app.click('#pr1-lock'); ok(P.value() === null && $('#pr1-lock').getAttribute('aria-disabled') === 'true' && !$('#pr1-lock').disabled && $('#pr1').getAttribute('data-state') === 'open' && app.text('#pr1-result') === '', 'predict: with an empty box the lock is aria-disabled and a press does nothing');
  app.fire('#pr1-input', 'keydown', { key: 'Enter' }); ok(P.value() === null && /Type a number/.test(app.text('#pr1-result')), 'predict: Enter in an empty box asks for a number');
  app.input('#pr1-input', '1,5'); app.click('#pr1-lock');
  ok(P.value() === 1.5 && $('#pr1-input').disabled && $('#pr1').getAttribute('data-state') === 'locked' && /Locked in/.test(app.text('#pr1-result')), 'predict: a decimal comma is read and the guess is locked');
  let r = P.reveal(1.42);
  ok(r.level === 'good' && r.ok && Math.abs(r.error - 0.08) < 1e-9 && $('#pr1').getAttribute('data-state') === 'revealed', 'predict: within the tolerance is well judged');
  ok(/Well judged/.test(app.text('#pr1-result')) && /measured/.test(app.text('#pr1-result')) && !!$('#pr1 .ui-predict-scale') && !!$('#pr1-again'), 'predict: the verdict in words, the numbers and the scale');
  ok(/ui-cel/.test($('#pr1').className), 'predict: a good call is celebrated');
  const st0 = U.predict.stats(); P.reveal(1.42); ok(U.predict.stats().n === st0.n, 'predict: revealing again does not count twice');
  app.click('#pr1-again'); ok(P.value() === null && $('#pr1-input').value === '' && !$('#pr1-input').disabled, 'predict: Predict again clears it');
  P.lock(2.5); r = P.reveal(1.6); ok(r.level === 'off' && /Some way off/.test(app.text('#pr1-result')) && /high/.test(app.text('#pr1-result')), 'predict: far off says so, and which way');
  P.reset(); P.lock(1.95); ok(P.reveal(1.6).level === 'close', 'predict: within twice the tolerance is close');
  const R = U.predict({ id: 'pr2', prompt: 'Output?', unit: '%', tolerance: 0.05, relative: true }); host.appendChild(R.el);
  R.lock(104); ok(R.reveal(100).level === 'good', 'predict: a relative tolerance is a fraction of the measured value'); R.reset(); R.lock(106); ok(R.reveal(100).level === 'close', 'predict: 6 % off with 5 % tolerance is close');
  const R2 = U.predict({ id: 'pr3', prompt: 'x', tolerance: 5, relative: true }); R2.lock(104); ok(R2.reveal(100).level === 'good', 'predict: a relative tolerance above 1 is read as per cent');
  const R3 = U.predict({ id: 'pr4', prompt: 'x' }); R3.lock(108); ok(R3.reveal(100).level === 'good', 'predict: with no tolerance, 10 %');
  const R4 = U.predict({ id: 'pr5', prompt: 'x', unit: 'MU' }); host.appendChild(R4.el);
  ok(R4.reveal(250).predicted === null && /Measured: 250 MU/.test(app.text('#pr5-result')), 'predict: a reveal with no guess shows the value and asks for a guess next time');
  app.input('#pr5-input', '240'); ok(R4.reveal(250).predicted === 240, 'predict: a number typed but not locked in is taken when the result arrives');
  ok(R4.reveal('abc') === null, 'predict: a reveal that is not a number is ignored');
  let heard = null; const offP = U.predict.on(x => { heard = x; }); const R5 = U.predict({ id: 'pr6', prompt: 'x', tolerance: 1 }); R5.lock(3); R5.reveal(3.5); offP();
  ok(heard && heard.id === 'pr6' && heard.ok === true, 'predict: every scored prediction is heard by predict.on');
  ok(U.predict.stats().n >= 6 && U.predict.stats().good >= 3, 'predict: a record of predictions is kept', JSON.stringify(U.predict.stats()));
}

// ---- celebrations
{
  const el = h('div', { id: 'cel' }); doc.body.appendChild(el);
  U.celebrate(el, 'small'); ok(/ui-cel-small/.test(el.className), 'celebrate small: one ring');
  U.celebrate(el, 'big'); ok(/ui-cel-big/.test(el.className) && !/ui-cel-small/.test(el.className), 'celebrate big replaces small');
  const mm = app.window.matchMedia; app.window.matchMedia = q => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
  U.celebrate(el, 'big'); ok(/ui-cel-still/.test(el.className) && !/ui-cel-big/.test(el.className), 'with reduced motion: a static highlight only');
  app.window.matchMedia = mm;
  ok(U.celebrate(null) === null, 'celebrate ignores a missing element');
  const st = U.stars(2); ok(st.getAttribute('aria-label') === '2 of 3 stars' && st.querySelectorAll('.on').length === 2 && st.childNodes.length === 3, 'stars: an image with a name, the earned ones marked');
}

// ---- the missions hub
{
  BL.store.set('missions', {}); BL.store.set('missionsHub', {});
  ok(BL.sections(null, true).some(s => s.id === 'missions' && s.group === 'assess'), 'the hub is a section of the assess group');
  app.visit('missions');
  ok(!!$('#missions-hub') && /Missions/.test(app.text('#missions-title')) && !!$('#mh-t-done') && !!$('#mh-t-stars') && !!$('#mh-t-streak'), 'the hub opens with its numbers');
  const rows = $$('.mh-area-h');
  ok(rows.length >= 2 && !!$('#mh-g-learning') && !!$('#mh-g-beamlab'), 'one row per area: learning, then the simulator areas', rows.map(r => r.id).join(','));
  ok(!!$('#mh-suggested') && !!$('#mh-suggest'), 'with no mission under way, one is suggested');
  const openAreas = () => $$('.mh-area-h').filter(r => r.getAttribute('aria-expanded') === 'true').length;
  ok(openAreas() === 0 && $$('.ms-card').length === 0, 'the areas are closed while a mission is suggested above them, so it is not shown twice', openAreas());
  M.start('mtest-one', { go: false }); app.visit('missions'); ok(!$('#mh-suggested') && openAreas() === 1, 'with a mission under way none is suggested, and one area is open at first', openAreas());
  M.stop(); BL.store.set('missions', {}); app.visit('missions');
  const bl = $('#mh-g-beamlab');
  if (bl.getAttribute('aria-expanded') !== 'true') app.click(bl);
  ok(bl.getAttribute('aria-expanded') === 'true' && $$('#mh-g-beamlab-body .ms-card').length > 0 && BL.store.get('missionsHub').open.beamlab === true, 'an area opens onto its missions, and the choice is kept');
  app.click('#mh-go-mtest-one'); ok(M.active() === 'mtest-one' && app.window.location.hash === '#mtest-p1', 'Start on a card starts the mission on its simulator');
app.fire('#view', 'keydown'); // a mission credits nothing until the trainee has acted after Start: one trusted key press stands for that
  M.complete('mtest-one', { stars: 3 }); app.visit('missions');
  ok(!!$('#mh-active') && /Finished/.test(app.text('#mh-active')), 'the mission under way (or just finished) is shown first');
  app.visit('missions-done'); ok($$('.ms-card').every(c => /is-done/.test(c.className)) && $$('.ms-card').length >= 1, 'the Done filter shows finished missions only');
  ok(/1 of /.test(app.text('#mh-count')), 'the count follows the filter', app.text('#mh-count'));
  M.stop();
}

// ---- learning missions: the tutorial runner and its completion card
{
  ok(!!M.get('tutorials-first') && !!M.get('tutorials-three') && !!M.get('tutorials-clean') && !!M.get('questions-tenrow') && !!M.get('questions-rapid') && !!M.get('home-firstlesson') && !!M.get('missions-callit'), 'the learning pages register their missions');
  BL.store.set('tutorials', {});
  BL.addTutorial({ id: 'mtut', title: 'Mission test tutorial', area: 'beams', level: 1, minutes: 10, summary: 's', steps: [
    { h: 'One', body: 'b', go: ['mtest-p1', 'Open'], ask: { q: 'Q1', ans: 2, tol: 0.1, unit: 'cm' } }, { h: 'Two', body: 'b', ask: { q: 'Q2', ans: 5, tol: 0.5 } }], wrap: 'What it teaches.' });
  app.visit('tutorial-mtut');
  ok(!!$('#tut-progress') && /0 of 2 steps done/.test(app.text('#tut-progress')) && /min left/.test(app.text('#tut-progress')) && $('#tut-progress .bar').getAttribute('role') === 'progressbar', 'the runner shows the steps done and the minutes left');
  app.click('#tut-rail-wrap'); ok(!$('#tut-done-mark') && /Take-away/.test(app.text('#tut-wrapup')) && !M.state('tutorials-first').done, 'jumping to the take-away is not a finish');
  app.click('#tut-rail-0'); app.input('#tut-in-0-0', '2'); app.click('#tut-check-0-0');
  ok(/1 of 2 steps done/.test(app.text('#tut-progress')), 'a right answer counts the step as done');
  app.click('#tut-next'); ok(/tut-enter-next/.test($('#tut-step').className), 'the next step slides in from the side it comes from');
  app.click('#tut-prev'); ok(/tut-enter-prev/.test($('#tut-step').className), 'and the previous one from the other side');
  app.click('#tut-next'); app.input('#tut-in-1-0', '5.2'); app.click('#tut-check-1-0'); app.click('#tut-next');
  ok(!!$('#tut-done-mark') && /Tutorial complete/.test(app.text('#tut-wrapup')) && /What it teaches/.test(app.text('#tut-wrapup')) && /2 of 2/.test(app.text('#tut-score')), 'the completion card: complete, what was learned, the score');
  ok(!!$('#tut-next-list') && !!$('#tut-next-mission') && !!$('#tut-next-questions'), 'the completion card says what to do next: a mission on the simulator it used, questions');
  ok(M.state('tutorials-first').done && M.state('tutorials-clean').done && M.state('tutorials-clean').stars === 3 && /1 of 3/.test(M.state('tutorials-three').note), 'finishing completes the tutorial missions (a clean sheet, first time: three stars)', JSON.stringify(M.state('tutorials-clean')));
  app.click('#tut-next-mission'); ok(M.active() === 'mtest-two' || (M.active() && M.get(M.active()).section === 'mtest'), 'the mission suggestion starts a mission there', M.active());
  M.stop();
}

// ---- questions: rapid fire, the streak, what moved, ten in a row
{
  BL.store.set('quiz', {});
  app.visit('questions-rapid');
  const Q = BL.quiz, items = Q.lastItems;
  ok(items.length === 20 && items.every(q => !q.kind) && /Rapid fire/.test(app.text('#view')) && !!$('#quiz-streak'), 'rapid fire: twenty multiple-choice questions with a streak');
  const answer = right => { const q = items.find(x => app.$('.q-stem') && app.$('.q-stem').innerHTML === x.q) || items[0]; const b = app.$$('.opt').find(o => (+o.getAttribute('data-i') === q.a) === right); app.click(b); };
  for (let i = 0; i < 12; i++) { answer(true); if (i === 0) ok(!!$('#quiz-auto-note') && !!$('#quiz-stay') && /Correct/.test(app.text('#view')) && !!$('#quiz-why'), 'a right answer is short (the reason one click away) and moves on by itself'); app.click('#quiz-next'); }
  ok(/12/.test(app.text('#quiz-streak')) && M.state('questions-tenrow').done && M.state('questions-tenrow').stars === 1, 'twelve right in a row: the streak shows it and Ten in a row is complete');
  answer(false);
  ok(!$('#quiz-auto-note') && /Not correct/.test(app.text('#view')) && !$('#quiz-why') && /0/.test(app.text('#quiz-streak')) && /best 12/.test(app.text('#quiz-streak')), 'a wrong answer stops, shows the worked explanation and resets the streak');
  for (let i = 13; i < 20; i++) { app.click('#quiz-next'); answer(true); }
  app.click('#quiz-next');
  ok(/19 of 20 right/.test(app.text('#quiz-score')) && /12 in a row/.test(app.text('#quiz-best-run')), 'the end of the set: the score and the longest run');
  ok(!!$('#quiz-moved') && /Accuracy by topic/.test(app.text('#quiz-moved')) && /due today/.test(app.text('#quiz-moved')) && $$('#quiz-moved .qz-mv[data-topic]').length <= 8, 'what moved: accuracy by topic (at most eight), the review schedule');
  ok(M.state('questions-rapid').done && M.state('questions-rapid').stars === 3, 'a round with 19 right completes the rapid-fire mission with three stars');
  ok($$('.opt.wrong').length === 1, 'the missed question shows the answer that was chosen');
}

// ---- home: today, continue, progress (streak, milestones, a ring per area)
{
  app.visit('home');
  ok(!!$('#home-today') && $$('#home-plan .home-plan-i').length >= 1 && /About \d+ minutes/.test(app.text('#home-today-min')) && !!app.text('#home-today-title'), 'home: today is a short plan with its minutes (since b1-home the minutes are in the line above the next step, #home-today-min)', app.text('#home-today-min') + ' | ' + app.text('#home-today-title'));
  ok(!!$('#home-progress') && !!$('#home-streak') && !!$('#home-milestones') && $$('#home-rings .home-ring').length === BL.syllabus.byArea(BL.syllabus.visible(), 'teap').length, 'home: a streak, milestones and a ring per area');
  ok(/First question right/.test(app.text('#home-milestones')) && !!$('#home-ms-next'), 'home: milestones reached, and the next one with how far to go');
  ok(!$('#home-first') && !$('#home-first-hour'), 'home: the first-hour list is for trainees who have not begun');
  const r0 = $$('#home-rings .home-ring')[0]; app.click(r0); ok(BL.store.get('syllabus', {}).open[r0.id.replace('home-ring-', '')] === true, 'a ring opens its area in the syllabus below');
  M.start('mtest-two', { go: false }); app.visit('home');
  ok(/Carry on: Second mission/.test(app.text('#home-plan')), 'today offers the mission under way');
  app.click('#home-plan-mission'); ok(app.window.location.hash === '#mtest-p2', 'and carries on with it'); M.stop();
}

// ---- the tour and the keyboard shortcuts
{
  BL.store.set('tourDone', false); app.visit('home');
  const T = BL.ui.tour; T.start();
  ok(T.isOpen() && !!$('#tour-card') && $('#tour-card').getAttribute('role') === 'dialog' && $('#shell').hasAttribute('inert') && /Every section/.test(app.text('#tour-title')), 'the tour opens on the navigation; the page behind is inert');
  app.fire('#tour-card', 'keydown', { key: 'ArrowRight' }); ok(T.step() === 1 && /Display and access/.test(app.text('#tour-title')), 'the arrow key moves on');
  app.fire('#tour-card', 'keydown', { key: 'ArrowLeft' }); ok(T.step() === 0, 'and back');
  ok(T.steps().length >= 3 && T.steps()[T.steps().length - 1].final, 'the tour ends on Run (four cards: menu, display, set-ups, Run)');
  app.click('#tour-skip'); ok(!T.isOpen() && !$('#tour') && !$('#shell').hasAttribute('inert') && BL.store.get('tourDone') === true, 'Skip leaves it, the page is usable, and it is not shown again by itself');
  const keyDown = k => { const ev = { type: 'keydown', key: k, bubbles: true, cancelable: true, defaultPrevented: false, target: app.document.body, ctrlKey: false, metaKey: false, altKey: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} }; app.document.dispatchEvent(ev); };
  keyDown('?');
  ok(BL.ui.keys.isOpen() && !!$('#keys-list') && /Search sections, set-ups, tutorials, lessons and questions/.test(app.text('#keys-list')), 'the ? key opens the keyboard shortcuts');
  keyDown('?'); ok(!BL.ui.keys.isOpen(), 'and closes them');
  ok(!!$('#top-help'), 'the top bar has a help button for the tour and the shortcuts');
  app.click('#top-help'); ok(!!$('#help-menu') && /Take the tour/.test(app.text('#help-menu')) && /Keyboard shortcuts/.test(app.text('#help-menu')), 'the help menu offers the tour and the shortcuts');
  app.fire(app.$$('#help-menu .ui-menu-item')[0], 'keydown', { key: 'Escape' });
}
ok(app.errors.length === 0 && app.consoleErrors.length === 0, 'no errors collected', JSON.stringify(app.errors.slice(0, 2)) + app.consoleErrors.slice(0, 2).join(' | '));
console.log(bad ? 'FAILED ' + bad + ' of ' + n + ' checks' : 'all ' + n + ' checks passed');
process.exit(bad ? 1 : 0);
