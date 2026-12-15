// Wave 2a, M0, item 1 (W1F-08): a step is ticked only when the trainee takes it.   node tools/t_w2a_steps.mjs
//   A completion ticks no step; only BL.missions.step does. A synthetic mission of three steps is completed after one step: that
//   step alone is ticked, in state(id).steps and in the dock; the dock, the mission card and the missions page say "1 of 3 steps
//   taken" in words as well as ticks; the stars, the result line and a completed run's progress (1) do not change; a stored record
//   whose steps an older completion ticked loads as it is. Each check fails if the thing it checks is wrong.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/about.js', 'mods/learn.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, M = BL.missions, U = BL.ui;
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + info : '')); } else console.log('pass  ' + msg); };
const $ = s => app.$(s), $$ = s => app.$$(s);
const tx = sel => { const e = app.$(sel); return e ? e.textContent : ''; };
const trainee = () => app.fire('#view', 'keydown');       // a mission credits nothing until the trainee has acted after Start

// ---- a test section with a workbench (so that it has a dock) and three missions
BL.addSection('beamlab', 'wsteps', 'Steps test bench', 97);
BL.views.wsteps = { enter(root, arg) { const wb = U.workbench({ id: 'wsteps', eyebrow: 'Test', title: 'Steps test bench', purpose: 'A page for the tests.', presets: { view: 'wsteps', current: arg } }); root.appendChild(wb.root); }, leave() {} };
BL.addMission({ id: 'wsteps-three', section: 'wsteps', title: 'Three steps', goal: 'Take the steps.', level: 1, steps: ['First step', 'Second step', 'Third step'], learn: 'Why: because.', stars: ['One', 'Two', 'Three'] });
BL.addMission({ id: 'wsteps-none', section: 'wsteps', title: 'No steps', goal: 'Just do it.', level: 2 });
BL.addMission({ id: 'wsteps-old', section: 'wsteps', title: 'Done by an older program', goal: 'An old record.', level: 3, steps: ['A', 'B'], stars: ['One', 'Two'] });
M.reset();

// ---- the framework: complete ticks nothing
M.start('wsteps-three', { go: false }); trainee();
ok(M.step('wsteps-three', 0) === true, 'step 1 is taken by the trainee');
ok(M.complete('wsteps-three', { stars: 2, value: 4.2, unit: 'mm', note: 'Size' }) === true, 'the mission is completed after one of three steps');
let s = M.state('wsteps-three');
ok(s.steps.join() === 'true,false,false', 'state(id).steps: the step taken is ticked and the other two are not', s.steps.join());
ok(s.done && s.stars === 2 && s.result.stars === 2 && s.progress === 1, 'the completion stands: done, 2 stars, progress 1', JSON.stringify({ done: s.done, stars: s.stars, progress: s.progress }));
ok(M.step('wsteps-three', 1) === true && M.state('wsteps-three').steps.join() === 'true,true,false', 'a step taken after the completion is still ticked by step() alone');
ok(M.state('wsteps-three').progress === 1, 'the progress of a completed run stays 1');
// a completion with no step taken at all
M.start('wsteps-three', { go: false }); trainee();
M.complete('wsteps-three', { stars: 3 });
s = M.state('wsteps-three');
ok(s.steps.every(x => !x) && s.done && s.progress === 1 && s.result.stars === 3, 'completed with no step taken: no step ticked, progress 1, stars 3', s.steps.join());
// the saved record keeps the steps as they were taken
BL.store.flush();
const saved = JSON.parse(app.window.localStorage.getItem('beamline-lab-v1'));
ok(Array.isArray(saved.missions.m['wsteps-three'].k) && saved.missions.m['wsteps-three'].k.filter(Boolean).length === 0 && saved.missions.m['wsteps-three'].c.stars === 3, 'the saved record holds the steps taken (none), not a full list');
// a mission without steps completes as before
M.start('wsteps-none', { go: false }); trainee(); ok(M.complete('wsteps-none', { stars: 3 }) === true && M.state('wsteps-none').done && M.state('wsteps-none').steps.length === 0, 'a mission with no steps completes as before');
M.stop();

// ---- a stored record that an older completion ticked loads as it is
BL.store.set('missions', { active: null, m: { 'wsteps-old': { s: 1000, d: 2000, st: 2, b: { stars: 2, value: 1, unit: '', note: 'Old', t: 2000 }, k: [true, true], p: 1, c: { stars: 2, value: 1, unit: '', note: 'Old', t: 2000 } } } });
s = M.state('wsteps-old');
ok(s.steps.join() === 'true,true' && s.done && s.stars === 2 && s.progress === 1, 'an older record with every step ticked loads as it is', s.steps.join() + ' done ' + s.done);
const oldCard = U.missionCard(M.get('wsteps-old'), { idPrefix: 'w' });
ok(/2 of 2 steps taken/.test(oldCard.textContent), 'its card says 2 of 2 steps taken', oldCard.textContent);

// ---- the dock: a bar of one line, the words and ticks where the reasons are
M.reset(); BL.store.set('missions', {});
app.visit('wsteps');
const dockText = () => app.text('#wsteps-missions');
M.start('wsteps-three', { go: false }); trainee(); app.pump(3);
M.step('wsteps-three', 0); app.pump(3);
ok(/1 of 3 steps/.test(app.text('#wsteps-missions .ms-bar')), 'active: the bar counts the steps taken so far (1 of 3 steps)', app.text('#wsteps-missions .ms-bar'));
M.complete('wsteps-three', { stars: 2, value: 4.2, unit: 'mm', note: 'Size' }); app.pump(3);
ok(/is-done/.test($('#wsteps-missions').className) && !!$('#wsteps-missions-complete'), 'complete: the dock shows the finished mission');
const bar = $('#wsteps-missions .ms-bar'), barText = app.text('#wsteps-missions .ms-bar');
ok(!!bar && !/steps taken/.test(barText) && !!$('#wsteps-missions-stars') && /Size: 4.2 mm/.test(barText), 'complete: the bar stays one line (stars, result and buttons; the steps are with the reasons)', barText);
app.click('#wsteps-missions-toggle'); app.pump(2);
ok(!$('#wsteps-missions-body').hidden && /1 of 3 steps taken/.test(app.text('#wsteps-missions-body')), 'complete: the words "1 of 3 steps taken" sit in the details, with the reasons', app.text('#wsteps-missions-body'));
ok($$('#wsteps-missions-steps li').length === 3 && /on/.test($('#wsteps-missions-step-0').className || '') && !/\bon\b/.test($('#wsteps-missions-step-1').className || '') && !/\bon\b/.test($('#wsteps-missions-step-2').className || ''), 'complete: only the step taken is ticked in the dock list');
ok(/\(taken\)/.test(tx('#wsteps-missions-step-0')) && /not taken/.test(tx('#wsteps-missions-step-1')) && /not taken/.test(tx('#wsteps-missions-step-2')), 'complete: each step says taken or not taken in words');
ok(/Why it matters/.test(dockText()) && /because/.test(dockText()) && !!$('#wsteps-missions-learn'), 'complete: the reasons and "Why it matters" are still there');
ok(/Full marks|2 of 3 stars/.test(app.text('#wsteps-missions .ms-kicker')) && $('#wsteps-missions-stars').getAttribute('aria-label') === '2 of 3 stars', 'complete: the stars and the result line are unchanged');
// the phone sheet: the same words
app.click('#wsteps-missions-open'); app.pump(2);
ok(!!$('#wsteps-missions-sheet') && /1 of 3 steps taken/.test(app.text('#wsteps-missions-sheet')) && $$('#wsteps-missions-sh-steps li').length === 3, 'complete: the sheet says "1 of 3 steps taken" too');
app.click('#wsteps-missions-sheet-close'); app.pump(1);
// replay: a fresh checklist
M.start('wsteps-three', { go: false }); trainee(); app.pump(3);
ok(M.state('wsteps-three').steps.every(x => !x) && /0 of 3 steps/.test(app.text('#wsteps-missions .ms-bar')), 'a replay starts a fresh checklist (0 of 3 steps)');
M.stop();

// ---- the mission card
{
  M.reset('wsteps-three'); M.start('wsteps-three', { go: false }); trainee(); M.step('wsteps-three', 0); M.complete('wsteps-three', { stars: 2 }); M.stop();
  const card = U.missionCard(M.get('wsteps-three'), { idPrefix: 'w' }), none = U.missionCard(M.get('wsteps-none'), { idPrefix: 'w' });
  ok(/1 of 3 steps taken/.test(card.textContent) && /is-done/.test(card.className), 'a completed mission\'s card says "1 of 3 steps taken"', card.textContent);
  ok(!/steps taken/.test(U.missionCard(M.get('wsteps-old'), { idPrefix: 'w' }).textContent.replace(/2 of 2 steps taken/, '')) && !/steps taken/.test(none.textContent), 'a mission with no steps says nothing about steps');
  M.start('wsteps-three', { go: false }); const replay = U.missionCard(M.get('wsteps-three'), { idPrefix: 'w' }); M.stop();
  ok(!/steps taken/.test(replay.textContent), 'a replay begun and left says nothing about steps taken (its run is not finished)');
  M.reset('wsteps-three'); const fresh = U.missionCard(M.get('wsteps-three'), { idPrefix: 'w' });
  ok(!/steps taken/.test(fresh.textContent), 'a mission not yet done says nothing about steps taken');
}

// ---- the missions page
{
  M.reset(); BL.store.set('missions', {}); BL.store.set('missionsHub', {});
  M.start('wsteps-three', { go: false }); trainee(); M.step('wsteps-three', 2); M.complete('wsteps-three', { stars: 1 });
  app.visit('missions');
  ok(!!$('#mh-active') && /Finished/.test(app.text('#mh-active')) && /1 of 3 steps taken/.test(app.text('#mh-active')), 'the missions page: the finished mission says "1 of 3 steps taken"', app.text('#mh-active'));
  M.stop(); app.visit('missions-done');
  const c = $('#mh-card-wsteps-three');
  ok(!!c && /1 of 3 steps taken/.test(c.textContent), 'the missions page: its card says "1 of 3 steps taken"', c ? c.textContent : 'no card');
}

console.log('\n' + (bad ? bad + ' of ' + n + ' checks failed' : 'all ' + n + ' checks passed'));
process.exit(bad ? 1 : 0);
