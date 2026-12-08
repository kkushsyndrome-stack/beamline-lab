// Wave 1, owner B (the record), item 3: the whole-program mission test.   node tools/t_w1_missions.mjs
//   For every mission of every section (BL.missions.list(null, true): every pathway), on a first-run program (one program per
//   section; the saved state, the missions and the page are reset before each mission):
//   open the page at the mission's set-up, press "start the mission", let the page settle (about four seconds of simulated
//   frames, with real time given to timers), touch nothing, and check that nothing was credited: no step, no progress, no
//   result, no completion, on this mission or on any other. Stars must come from what the trainee does.
//   Every mission that fails is printed with what it credited. The test fails if any does (review R7 D1: the water tank
//   scanned by itself on entry and handed out two stars). Pages that are not mine are reported, never edited.
//   Options: --only <id> runs one mission; --verbose prints the passes as well.
import { boot } from './dom.mjs';
const args = process.argv.slice(2), arg = k => (args.indexOf(k) >= 0 ? args[args.indexOf(k) + 1] : null);
const only = arg('--only'), child = arg('--child'), verbose = args.indexOf('--verbose') >= 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Settling: at least 200 frames of 16 ms (3.2 s of simulated time) and at least 0.6 s of real time, and for as long as the engine
// has a run in progress (BL.sim.cur) up to 400 frames. A page that runs a simulation spends real time inside its frames (each frame
// gives it a budget of the real clock). The water tank has its own slower scan (about 3.4 s of real time), so its section always
// gets the full 400 frames and 4 s. Frames are pumped in batches of 20 with a short real pause between batches (a pause after every
// frame costs about 15 ms each on Windows, which made the whole test take 8 minutes).
const FRAMES = 200, MAX_FRAMES = 400, BATCH = 20, DT = 16, MIN_REAL_MS = 600, SLOW = { tank: 4000 };

// The whole list runs on one program (booting costs about 2 s); before every mission the saved state and the missions are reset
// and the page is left. `--child <section>` runs one section alone, in this process.
const first = boot({ mods: 'all', content: 'all', quiet: true });
const list = first.BL.missions.list(null, true).map(m => ({ id: m.id, section: m.section, preset: m.preset, auto: m.auto, steps: m.steps.length, title: m.title }));

// what a mission's record shows as credited
function credited(BL, id) {
  const s = BL.missions.state(id), out = [];
  if (s.done) out.push('completed with ' + s.stars + (s.stars === 1 ? ' star' : ' stars'));
  else if (s.result) out.push('a result of ' + s.result.stars + ' star(s)');
  const ticked = s.steps.map((v, i) => (v ? i + 1 : 0)).filter(Boolean);
  if (ticked.length) out.push('step' + (ticked.length > 1 ? 's ' : ' ') + ticked.join(', ') + ' ticked');
  if (s.progress > 0 && !s.done && !ticked.length) out.push('progress ' + Math.round(100 * s.progress) + '%' + (s.note ? ' (' + s.note + ')' : ''));
  return out;
}

async function settle(app, section) {
  const t0 = Date.now(), slow = SLOW[section] || 0, floor = slow ? MAX_FRAMES : FRAMES;
  for (let i = 0; ; i += BATCH) {
    const real = Date.now() - t0, busy = !!(app.BL.sim && app.BL.sim.cur) && i < MAX_FRAMES;
    if (i >= floor && real >= Math.max(MIN_REAL_MS, slow) && !busy) break;
    app.pump(BATCH, DT); await sleep(1);
  }
}

// the program of this process, booted on first use; testOne resets it to a first run
let shared = first;
function program() { return shared || (shared = boot({ mods: 'all', content: 'all', quiet: true })); }
function firstRun(app) {
  const BL = app.BL;
  try { app.visit('home'); BL.missions.stop(); BL.store.reset(); BL.missions.reset(); BL.setRole(undefined, true); app.visit('home'); } catch (e) { /* a first run has nothing saved */ }
  app.errors.length = 0;
}

async function testOne(m) {
  const app = program(), BL = app.BL;
  firstRun(app);
  const route = m.section + (m.preset ? '-' + m.preset : ''), problems = [];
  try {
    app.visit(route);                                   // the page at the mission's set-up
    if (!BL.missions.start(m.id)) problems.push('the mission would not start');
    await settle(app, m.section);                       // touch nothing
  } catch (e) { problems.push('the page threw: ' + String(e && e.message || e).slice(0, 100)); }
  const viewErr = app.errors.filter(e => /^view:/.test(e.file)).map(e => e.file + ': ' + String(e.error && e.error.message || e.error).slice(0, 80));
  const own = credited(BL, m.id), others = [];
  for (const o of BL.MISSIONS) { if (o.id === m.id) continue; const c = credited(BL, o.id); if (c.length) others.push(o.id + ' (' + c.join(', ') + ')'); }
  if (own.length) problems.push('credited ' + own.join('; '));
  if (others.length) problems.push('also credited other missions: ' + others.join('; '));
  if (viewErr.length) problems.push('view error: ' + viewErr.join('; '));
  return { route: route, problems: problems };
}

if (child) {                                            // one section, in this process
  let bad = 0;
  for (const m of list.filter(x => x.section === child && (!only || x.id === only))) {
    const t0 = Date.now(), r = await testOne(m);
    if (r.problems.length) { bad++; console.log('FAIL  ' + m.id + '  [#' + r.route + ']  ' + r.problems.join(' | ')); }
    else if (verbose) console.log('ok    ' + m.id + '  [#' + r.route + ']  ' + (Date.now() - t0) + ' ms');
  }
  if (child === 'machines' && !only) {                  // the test must be able to fail: armed by a key press, a mission that has its goal met by default does credit
    const app = program(), BL = app.BL; firstRun(app);
    app.visit('machines-bev'); BL.missions.start('machines-field'); app.fire('#view', 'keydown'); await settle(app, 'machines');
    const c = credited(BL, 'machines-field');
    if (!c.length) { bad++; console.log('FAIL  self-check: machines-field credited nothing after a key press, so this test could not catch an unarmed mission'); }
    else if (verbose) console.log('ok    self-check: after a key press machines-field credits (' + c.join('; ') + ')');
  }
  process.exit(bad ? 1 : 0);
}

const todo = only ? list.filter(m => m.id === only) : list;
if (!todo.length) { console.log('FAIL  no mission' + (only ? ' called ' + only : '')); process.exit(1); }
console.log(todo.length + ' missions to test in ' + new Set(todo.map(m => m.section)).size + ' sections (' + list.filter(m => m.auto).length + ' automatic, ' + list.filter(m => !m.auto).length + ' started by the trainee)');
const bad = [];
for (const m of todo) {
  const t0 = Date.now(), r = await testOne(m);
  if (r.problems.length) { bad.push({ id: m.id, section: m.section }); console.log('FAIL  ' + m.id + '  [#' + r.route + ']  ' + r.problems.join(' | ')); }
  else if (verbose) console.log('ok    ' + m.id + '  [#' + r.route + ']  ' + (Date.now() - t0) + ' ms');
}
if (!only) {                                            // the test must be able to fail: armed by a key press, a mission that has its goal met by default does credit
  const app = program(), BL = app.BL; firstRun(app);
  app.visit('machines-bev'); BL.missions.start('machines-field'); app.fire('#view', 'keydown'); await settle(app, 'machines');
  const c = credited(BL, 'machines-field');
  if (!c.length) { bad.push({ id: 'self-check', section: 'machines' }); console.log('FAIL  self-check: machines-field credited nothing after a key press, so this test could not catch an unarmed mission'); }
  else if (verbose) console.log('ok    self-check: after a key press machines-field credits (' + c.join('; ') + ')');
}
if (bad.length) {
  const by = {}; for (const b of bad) (by[b.section] = by[b.section] || []).push(b.id);
  console.log('\nFailing missions by section:');
  for (const k of Object.keys(by).sort()) console.log('  ' + k + ': ' + by[k].join(', '));
}
console.log('\n' + (bad.length ? bad.length + ' of ' + todo.length + ' missions credit something before the trainee acts' : 'all ' + todo.length + ' missions award nothing until the trainee acts'));
process.exit(bad.length ? 1 : 0);
