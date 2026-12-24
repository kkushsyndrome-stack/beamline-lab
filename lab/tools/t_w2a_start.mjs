// Wave 2a, M0, item 2: "Start puts the page back to the mission's set-up".   node tools/t_w2a_start.mjs
//   node tools/t_w2a_start.mjs --only <section or mission id>   runs one section (or one mission); the page owners use it
//   --verbose prints the passes; --serial uses one process; --json <file> writes every record (a scratch file, never in the project)
//   For every mission the trainee starts (the automatic learning missions are never started, so they are not tested here), two runs,
//   each on a first-run program (the saved state, the missions and the page are reset first):
//     reference run: open the mission's route, press Start, let the page settle; record every control in #view (inputs, selects,
//                    text areas, tick boxes, and the pressed, checked or selected state of buttons);
//     disturbed run: open the route and let it settle; change every control that can be changed (numbers to a different value in
//                    range, selects to another option, tick boxes flipped, one other button of each segmented control pressed,
//                    text boxes and text areas given other text); let the page settle; press Start; let it settle again.
//   What must hold, and what the test reports (the case names are used in reviews/w2a_missions_before.md):
//     start      every control equals its reference value after Start, except the display-only controls on DISPLAY_ONLY below;
//     credit     nothing is credited to this mission or to any other right after Start (settings made before Start are not the
//                trainee's work);
//     key        and still nothing after one unrelated key press on #view;
//     d          and nothing after every control of the page is re-entered at its present value (case (d) of t_w1_missions.mjs).
//                A mission on the known-gap list of t_w1_missions.mjs (read from that file, never copied; it is not changed here) may
//                still tick a step or show part progress in case d: the test says so instead of failing, and fails when such a
//                mission gives a star or a completion.
//   Self-check (a synthetic section each; they exist only in this test): one that keeps a setting across visits and ignores
//   Start must be flagged for "start"; one that puts its setting back when the mission starts must pass.
//   Limit: a setting that a page keeps in module-level state survives from one mission to the next in the same process, so it can
//   reach the reference run (tank-fault is flagged in a full run and clean alone). A failure that does not reproduce with --only
//   is a sign that the page keeps a setting across visits; the full run is the authority.
//   The run is split over two processes (this one and one child) so that it stays well inside eight minutes.
//   Nothing here edits a page: a page that fails is reported to its owner.
import { boot } from './dom.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const args = process.argv.slice(2), arg = k => (args.indexOf(k) >= 0 ? args[args.indexOf(k) + 1] : null);
const only = arg('--only'), childPart = arg('--part'), jsonOut = arg('--json'), verbose = args.indexOf('--verbose') >= 0, serial = args.indexOf('--serial') >= 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Settling as in t_w1_missions.mjs: frames of 16 ms in batches of 20 with a short real pause between batches; a run in progress
// (BL.sim.cur) is waited for, up to 400 frames; the water tank has its own slower scan and always gets the long settle.
const FRAMES = 200, MAX_FRAMES = 400, BATCH = 20, DT = 16, MIN_REAL_MS = 600, SLOW = { tank: 4000 };
const SHORT_FRAMES = 60, SHORT_REAL_MS = 250;

// ---- the display-only controls (the allow-list). A control may differ from its reference after Start only if it is here, only
// in the missions named, and for the reason given. Each reason names the line of page code (as it stands at 8d3c36f; find it by the
// name if lines have moved) that shows the mission's goal, steps and progress never read the control.
const DISPLAY_ONLY = [
  { ctl: /-pane-layout-(single|two|four)$/, missions: /./,
    why: 'how many pictures the stage shows at once (src/ui.js, ui.panes). The choice is kept for the section (store key panes) and no mission reads it.' },
  { ctl: /^seg-brush-\d+$/, missions: /^bench-/,
    why: 'the bench brush size (src/panels.js, ids seg-brush-N, writes bench.brush). bench.brush is read only in src/bench.js where a stroke is painted (about 645 "const n = this.shape === \'brush\' ? this.brush : 1" and about 676 "o = Math.floor(this.brush / 2)"). The bench missions are judged by BL.benchEvaluate (src/labs.js 214 to 220) from the finished run (rec) and the session runs, never from the brush.' },
  { ctl: /^tg-mirror$/, missions: /^bench-/,
    why: 'the bench mirror switch (src/panels.js 461, writes bench.mirror). bench.mirror is read only in src/bench.js about 670 "if (this.mirror && this.setCell(x, ny - 1 - y, tool)) ch = true", inside the painting of a stroke; the rules of src/labs.js 214 to 220 read the finished run only.' },
  { ctl: /^kv-qrail$/, missions: /^kv-(dosim|time)$/,
    why: 'the rail quality of the Kilovoltage page (src/mods/kv.js, "kv-qrail", writes st.qid and the beam on the Beam page). kv-dosim reads st.wq and st.wseed ("scenario(chain, st.wq, st.wseed)", about 1117) and kv-time reads st.pseed ("problem(st.pseed)", about 1155); scenario() and problem() read no st.qid and no st.kvp, and dosimMission and timeMission (about 1105 and 1146) read only the worksheet and the answer. (kv-hvl is not on this list: its page does read the beam.)' },
  { ctl: /^mrl-tab$/, missions: /^mrl-edge$/,
    why: 'the page selector of the MR-linac page (src/mods/mrl.js, "mrl-tab", writes st.tab through show()). mrl-edge is judged inside the QA check (about 935, "EDGE[r[0]]" and S2.done) from the test chosen and the deviation typed there; st.tab is read only to choose which page to build (about 958, 971, 980, 998). (mrl-radius and mrl-return are not on this list: their presets set the page.)' },
  { ctl: /^mrphys-spins-trace$/, missions: /^mrphys-spins-(ninety|null|mystery)$/,
    why: 'the "Trace the tip of M" switch of the spin page (src/mods/mrphys_spins.js 324, writes V.view.trace). V.view.trace is read only to build the drawn path (about 471 "if (V.view.trace)", then D.trace in the 3D and 2D drawing); the three missions are judged from the flip angle, the signal read at TI and the echo log (about 523 to 536 and 579 to 590), which never read V.view.' },
];
const allowedFor = (mid, ctl) => DISPLAY_ONLY.some(a => a.ctl.test(ctl) && a.missions.test(mid));

// the known-gap list is read from t_w1_missions.mjs, so that the two tests cannot disagree and this one never changes it
function readKnownGap() {
  const src = fs.readFileSync(new URL('./t_w1_missions.mjs', import.meta.url), 'utf8'), m = /KNOWN_STEP_ONLY_GAP\s*=\s*\[([^\]]*)\]/.exec(src);
  return m ? (m[1].match(/'([^']+)'/g) || []).map(s => s.slice(1, -1)) : [];
}
const KNOWN_GAP = readKnownGap();

const first = boot({ mods: 'all', content: 'all', quiet: true });
const list = first.BL.missions.list(null, true).filter(m => !m.auto).map(m => ({ id: m.id, section: m.section, preset: m.preset, auto: false, steps: m.steps.length, title: m.title }));

async function settle(app, section, short) {
  const t0 = Date.now(), slow = SLOW[section] || 0, floor = slow ? MAX_FRAMES : short ? SHORT_FRAMES : FRAMES, realMin = slow ? slow : short ? SHORT_REAL_MS : MIN_REAL_MS;
  for (let i = 0; ; i += BATCH) {
    const real = Date.now() - t0, busy = !!(app.BL.sim && app.BL.sim.cur) && i < MAX_FRAMES;
    if (i >= floor && real >= realMin && !busy) break;
    app.pump(BATCH, DT); await sleep(1);
  }
}
// The tank's find-the-fault page opens a fault from a rotation whose start is drawn once for each saved record (tank.js, faultSeed): a first run here
// sets that start, so the reference run and the disturbed run open the same fault.
function firstRun(app) {
  const BL = app.BL;
  try { app.visit('home'); BL.missions.stop(); BL.store.reset(); BL.missions.reset(); BL.store.set('tank', { fo: 3, fn: 0 }); BL.setRole(undefined, true); app.visit('home'); } catch (e) { /* a first run has nothing saved */ }
  app.errors.length = 0;
}
// what a mission's record shows as credited (as in t_w1_missions.mjs)
function credited(BL, id) {
  const s = BL.missions.state(id), out = [];
  if (s.done) out.push('completed with ' + s.stars + (s.stars === 1 ? ' star' : ' stars'));
  else if (s.result) out.push('a result of ' + s.result.stars + ' star(s)');
  const ticked = s.steps.map((v, i) => (v ? i + 1 : 0)).filter(Boolean);
  if (ticked.length) out.push('step' + (ticked.length > 1 ? 's ' : ' ') + ticked.join(', ') + ' ticked');
  if (s.progress > 0 && !s.done && !ticked.length) out.push('progress ' + Math.round(100 * s.progress) + '%' + (s.note ? ' (' + s.note + ')' : ''));
  return out;
}
function allCredited(BL, id) {
  const probs = [], own = credited(BL, id);
  if (own.length) probs.push('credited ' + own.join('; '));
  const others = [];
  for (const o of BL.MISSIONS) { if (o.id === id) continue; const c = credited(BL, o.id); if (c.length) others.push(o.id + ' (' + c.join(', ') + ')'); }
  if (others.length) probs.push('also credited other missions: ' + others.join('; '));
  return probs;
}

const view = app => app.document.getElementById('view');
const all = (app, sel) => { const r = view(app); return r ? Array.from(r.querySelectorAll(sel)) : []; };
// every control of #view and its value; a control without an id cannot be matched and is left out
function snapshot(app) {
  const o = {};
  for (const c of all(app, 'input').concat(all(app, 'select'), all(app, 'textarea'))) {
    if (!c.id) continue;
    const t = (c.getAttribute && c.getAttribute('type')) || c.type || '';
    o[c.id] = (t === 'checkbox' || t === 'radio') ? 'checked:' + !!c.checked : String(c.value);
  }
  for (const b of all(app, 'button')) {
    if (!b.id) continue;
    const p = b.getAttribute('aria-pressed'), k = b.getAttribute('aria-checked'), s = b.getAttribute('aria-selected');
    if (p !== null && p !== undefined) o[b.id] = 'pressed:' + p; else if (k !== null && k !== undefined) o[b.id] = 'checked:' + k; else if (s !== null && s !== undefined) o[b.id] = 'selected:' + s;
  }
  return o;
}
// change every control that can be changed; returns how many were changed
function disturb(app) {
  let n = 0;
  for (const c of all(app, 'input').concat(all(app, 'select'), all(app, 'textarea'))) {
    try {
      const t = String((c.getAttribute && c.getAttribute('type')) || c.type || '').toLowerCase(), tag = String(c.tagName || '').toLowerCase();
      if (c.disabled || (c.getAttribute && c.getAttribute('disabled') !== null && c.getAttribute('disabled') !== undefined) || t === 'file' || t === 'search' || t === 'button' || t === 'radio') continue;
      if (t === 'checkbox') { c.checked = !c.checked; app.fire(c, 'input'); app.fire(c, 'change'); n++; continue; }
      if (tag === 'select') { const os = c.options || [], cur = c.value, alt = os.find(o => o.value !== cur && !o.disabled); if (alt) { app.input(c, alt.value); n++; } continue; }
      const v = parseFloat(c.value);
      if (!isFinite(v)) {                                                   // a text box or a text area: other text
        if (tag === 'textarea' || t === 'text' || t === '') { app.input(c, String(c.value || '') + 'x'); n++; }
        continue;
      }
      const mn = parseFloat(c.getAttribute('min')), mx = parseFloat(c.getAttribute('max')), st = parseFloat(c.getAttribute('step'));
      let nv;
      if (isFinite(mn) && isFinite(mx) && mx > mn) { const f = (v - mn) / (mx - mn); nv = mn + (mx - mn) * (f > 0.5 ? 0.25 : 0.75); if (isFinite(st) && st > 0) nv = mn + Math.round((nv - mn) / st) * st; }
      else nv = v === 0 ? 1 : v * 1.25;
      nv = +nv.toPrecision(6); if (nv === v) continue;
      app.input(c, String(nv)); n++;
    } catch (e) { /* a control that left the page */ }
  }
  // one segmented control at a time: press a button of the group that is not the pressed one
  for (const g of all(app, '.ui-seg').concat(all(app, '.seg'))) {
    try { const bs = Array.from(g.querySelectorAll('button')).filter(b => !b.disabled); const alt = bs.find(b => b.getAttribute('aria-pressed') === 'false' || b.getAttribute('aria-checked') === 'false'); if (alt && bs.length > 1) { alt.click(); app.pump(1); n++; } } catch (e) { /* ignore */ }
  }
  return n;
}
// re-enter every control at its present value (as case (d) of t_w1_missions.mjs): no button pressed, no value changed
function reenter(app) {
  for (const c of all(app, 'input').concat(all(app, 'select'), all(app, 'textarea'))) { try { const v = c.value; app.fire(c, 'input'); app.fire(c, 'change'); if (c.value !== v) c.value = v; } catch (e) { /* gone */ } }
}

// One mission, both runs. Returns a record (see the header for the cases).
async function testOne(app, m) {
  const BL = app.BL, route = m.section + (m.preset ? '-' + m.preset : ''), rec = { id: m.id, section: m.section, route: route };
  let ref = null;
  firstRun(app);
  try { app.visit(route); BL.missions.start(m.id); await settle(app, m.section, false); ref = snapshot(app); rec.refControls = Object.keys(ref).length; }
  catch (e) { rec.threw = 'the reference run threw: ' + String(e && e.message || e).slice(0, 100); return rec; }
  firstRun(app);
  try {
    app.visit(route); await settle(app, m.section, true);
    rec.changed = disturb(app); await settle(app, m.section, true);
    const before = snapshot(app);
    rec.moved = Object.keys(ref).filter(k => before[k] !== undefined && before[k] !== ref[k]).length;     // controls that differ from the reference before Start
    rec.credBeforeStart = allCredited(BL, m.id);
    if (!BL.missions.start(m.id)) { rec.threw = 'the mission would not start'; return rec; }
    await settle(app, m.section, false);
    const after = snapshot(app), diff = Object.keys(ref).filter(k => after[k] !== undefined && after[k] !== ref[k]);
    rec.notRestored = diff.filter(k => !allowedFor(m.id, k)).map(k => k + ': ' + ref[k] + ' -> ' + after[k]);
    rec.allowedDiff = diff.filter(k => allowedFor(m.id, k)).map(k => k + ': ' + ref[k] + ' -> ' + after[k]);
    rec.missing = Object.keys(ref).filter(k => after[k] === undefined).length;
    rec.credStart = allCredited(BL, m.id);
    app.fire('#view', 'keydown', { key: 'Shift', code: 'ShiftLeft', shiftKey: true }); await settle(app, m.section, true);
    rec.credKey = allCredited(BL, m.id);
    reenter(app); await settle(app, m.section, true);
    rec.credD = allCredited(BL, m.id);
    rec.viewErrs = app.errors.filter(e => /^view:/.test(e.file)).map(e => e.file + ': ' + String(e.error && e.error.message || e.error).slice(0, 80)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 2);
  } catch (e) { rec.threw = 'the page threw: ' + String(e && e.message || e).slice(0, 100); }
  return rec;
}

const isStarOrDone = t => /completed with|a result of/.test(t);
// sort a record: the failing cases, and whether a known-gap mission shows only its gap
function judge(r) {
  const fails = {};
  if (r.threw) fails.run = [r.threw];
  if (r.notRestored && r.notRestored.length) fails.start = [r.notRestored.length + ' control(s) not put back by Start: ' + r.notRestored.slice(0, 6).join('; ') + (r.notRestored.length > 6 ? '; and ' + (r.notRestored.length - 6) + ' more' : '')];
  if (r.credStart && r.credStart.length) fails.credit = r.credStart;
  if (r.credKey && r.credKey.length) fails.key = r.credKey;
  const gap = KNOWN_GAP.indexOf(r.id) >= 0;
  if (r.credD && r.credD.length && !(gap && !r.credD.some(isStarOrDone))) fails.d = r.credD;
  if (r.viewErrs && r.viewErrs.length) fails.page = r.viewErrs;
  return { fails: fails, knownGap: gap && r.credD && r.credD.length && !r.credD.some(isStarOrDone) ? r.credD : null };
}

// ---- the work list, split in two by cost (the water tank is slow); both processes compute the same split
function split(todo) {
  const cost = m => (SLOW[m.section] ? 6 : 1);
  const parts = [[], []], load = [0, 0];
  for (const m of todo.slice().sort((x, y) => cost(y) - cost(x) || (x.id < y.id ? -1 : 1))) { const k = load[0] <= load[1] ? 0 : 1; parts[k].push(m); load[k] += cost(m); }
  const pos = new Map(todo.map((m, i) => [m.id, i]));
  return parts.map(p => p.sort((x, y) => pos.get(x.id) - pos.get(y.id)));
}
async function runList(app, ms) {
  const recs = [];
  for (const m of ms) {
    const t0 = Date.now(), r = await testOne(app, m); recs.push(r);
    if (verbose && !Object.keys(judge(r).fails).length) console.log('ok    ' + m.id + '  [#' + r.route + ']  ' + (Date.now() - t0) + ' ms');
  }
  return recs;
}
const todoList = () => list.filter(m => !only || m.id === only || m.section === only);

// ---- the self-check: two synthetic sections, one that keeps a setting across visits (and ignores Start), one that puts it back
function registerSynthetic(BL) {
  const h = BL.h;
  for (const [sec, id] of [['zkeep', 'zkeep-m'], ['zreset', 'zreset-m']]) if (!BL.missions.get(id)) BL.addMission({ id: id, section: sec, title: 'Synthetic: ' + sec, goal: 'Test only.', level: 1, steps: ['One', 'Two'], stars: ['One', 'Two', 'Three'] });
  let kept = '5';                                              // lives outside the page: survives every visit
  BL.views.zkeep = {
    enter(root) {
      const inp = h('input', { id: 'zkeep-in', type: 'number', min: '0', max: '10', step: '0.5', value: kept });
      inp.addEventListener('change', () => { kept = inp.value; });
      root.appendChild(h('div', { class: 'wrap' }, inp));
    },
    leave() {},
  };
  BL.views.zreset = {
    _off: null,
    enter(root) {
      const inp = h('input', { id: 'zreset-in', type: 'number', min: '0', max: '10', step: '0.5', value: '5' });
      root.appendChild(h('div', { class: 'wrap' }, inp));
      this._off = BL.missions.on(e => { if (e.type === 'start' && e.id === 'zreset-m') inp.value = '5'; });   // Start puts the set-up back
    },
    leave() { if (this._off) this._off(); this._off = null; },
  };
  return { keep: { id: 'zkeep-m', section: 'zkeep', preset: null, auto: false, steps: 2, title: 'Synthetic' }, reset: { id: 'zreset-m', section: 'zreset', preset: null, auto: false, steps: 2, title: 'Synthetic' } };
}

if (childPart !== null) {                                       // the second process: one half of the list, no self-check
  const ms = split(todoList())[+childPart];
  const recs = await runList(first, ms);
  console.log('CHILD-DONE ' + JSON.stringify(recs));
  process.exit(0);
}

const todo = todoList();
if (!todo.length && !only) { console.log('FAIL  no mission to test'); process.exit(1); }
if (!todo.length) { console.log('FAIL  no mission or section called ' + only); process.exit(1); }
const t0 = Date.now();
console.log(todo.length + ' missions to test in ' + new Set(todo.map(m => m.section)).size + ' sections (started by the trainee); each is run twice: a reference run and a disturbed run; ' + DISPLAY_ONLY.length + ' kinds of display-only control are allowed');
const parts = split(todo);
let childOut = '', childDone = null;
if (!serial && parts[1].length) {
  const ch = spawn(process.execPath, [process.argv[1], '--part', '1'].concat(only ? ['--only', only] : [], verbose ? ['--verbose'] : []), { stdio: ['ignore', 'pipe', 'inherit'] });
  childDone = new Promise(res => { ch.stdout.on('data', d => { childOut += d; }); ch.on('close', c => res(c)); });
}
const recs = await runList(first, serial ? todo : parts[0]);
if (childDone) {
  const code = await childDone, lines = childOut.split(/\r?\n/);
  for (const ln of lines) if (ln && !ln.startsWith('CHILD-DONE')) console.log(ln);
  const done = lines.find(l => l.startsWith('CHILD-DONE'));
  if (code !== 0 || !done) recs.push({ id: 'child process', section: 'harness', route: '', threw: 'the second process did not finish (exit ' + code + ')' });
  else for (const r of JSON.parse(done.slice(11))) recs.push(r);
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(recs, null, 1));

// ---- the results
const bad = [], gap = [], summary = { notRestored: 0, onlyAllowed: 0, credStart: 0, credKey: 0, credD: 0, nothingChanged: 0, starsBeforeStart: [] };
let clean = 0;
for (const r of recs) {
  const j = judge(r), cs = Object.keys(j.fails);
  if (r.changed === 0) summary.nothingChanged++;
  if (r.notRestored && r.notRestored.length) summary.notRestored++; else if (r.allowedDiff && r.allowedDiff.length) summary.onlyAllowed++;
  if (r.credStart && r.credStart.length) summary.credStart++;
  if (r.credKey && r.credKey.length) summary.credKey++;
  if (r.credD && r.credD.length) { summary.credD++; if (r.credD.some(isStarOrDone)) summary.starsBeforeStart.push(r.id + ' (' + r.credD.filter(isStarOrDone).join('; ') + ')'); }
  if (cs.length) {
    bad.push({ id: r.id, section: r.section, cases: cs });
    console.log('FAIL  ' + r.id + '  [#' + r.route + ']  ' + cs.map(c => 'case ' + c + ': ' + j.fails[c].join(' | ')).join('  ||  '));
  } else if (j.knownGap) gap.push({ r: r, d: j.knownGap });
  else clean++;
}
if (gap.length) {
  console.log('\nKnown gap (on the list of t_w1_missions.mjs): these still tick a step or show part progress when every control is re-entered, and give no star and no completion:');
  for (const g of gap) console.log('  ' + g.r.id + ' [#' + g.r.route + ']: ' + g.d.join(' | '));
}
console.log('\nDisplay-only controls that differed after Start and were allowed: ' + recs.filter(r => r.allowedDiff && r.allowedDiff.length).length + ' missions');
console.log('Controls: Start left a control unrestored (not display-only) in ' + summary.notRestored + ' missions; only display-only controls differed in ' + summary.onlyAllowed + '; nothing could be changed before Start in ' + summary.nothingChanged);
console.log('Credit: right after Start ' + summary.credStart + ' missions; after one key press ' + summary.credKey + '; after re-entering every control ' + summary.credD + (summary.starsBeforeStart.length ? ' (stars or a completion: ' + summary.starsBeforeStart.join(', ') + ')' : ''));

// ---- the self-check, on the first process after the real run
let selfBad = 0;
if (!only) {
  const app = first, syn = registerSynthetic(app.BL), res = {};
  for (const k of ['keep', 'reset']) { const r = await testOne(app, syn[k]); res[k] = { rec: r, fails: judge(r).fails }; }
  const k = res.keep, s = res.reset;
  if (!(k.rec.changed > 0)) { selfBad++; console.log('FAIL  self-check: the synthetic page that keeps its setting had nothing to change'); }
  if (!k.fails.start) { selfBad++; console.log('FAIL  self-check: the synthetic section that keeps a setting across visits and ignores Start was not flagged, so this test could not catch such a section (' + JSON.stringify(k.rec.notRestored) + ')'); }
  if (Object.keys(s.fails).length) { selfBad++; console.log('FAIL  self-check: the synthetic section that puts its setting back on Start was flagged (' + JSON.stringify(s.fails) + '), so this test blames a section that is right'); }
  if (!selfBad) console.log('self-check: the synthetic section that keeps a setting across visits is flagged (' + k.fails.start[0].slice(0, 60) + '...) and the one that puts it back on Start passes');
}
if (bad.length) {
  const by = {}; for (const b of bad) (by[b.section] = by[b.section] || []).push(b.id + ' [' + b.cases.join(', ') + ']');
  console.log('\nFailing missions by section:');
  for (const k of Object.keys(by).sort()) console.log('  ' + k + ': ' + by[k].join(', '));
}
const secs = Math.round((Date.now() - t0) / 1000);
console.log('\n' + clean + ' clean, ' + gap.length + ' with a known step-only gap, ' + bad.length + ' failing' + (selfBad ? '; the self-check failed' : '') + '  (' + todo.length + ' missions, run time ' + secs + ' s)');
process.exit(bad.length || selfBad ? 1 : 0);
