// Tests of the MR physics lab shell (src/mods/mrphys.js): the section, the overview, the page tabs, routing of #mrphys,
// #mrphys-<part> and #mrphys-<preset>, leave hygiene and the shared drawing helpers. Fake parts are registered here.
//   node tools/t_mrphys_shell.mjs           the shell alone, with fake parts
//   node tools/t_mrphys_shell.mjs --all     the shell with every src/mods/mrphys*.js part file on disk: loading, problems(),
//                                           the order of the parts, and every route opening and leaving cleanly
import { boot } from './dom.mjs';
import { readdirSync } from 'node:fs';
const ALL = process.argv.includes('--all');
const mods = ALL ? readdirSync(new URL('../src/mods/', import.meta.url)).filter(f => /^mrphys.*\.js$/.test(f)).sort().map(f => 'mods/' + f) : ['mods/mrphys.js', 'mods/mrphys_bloch.js'];
mods.unshift('mods/a_meta.js');      // the section's name (the h1), so the part's title stands under it as it does in the program
const app = boot({ mods: mods, quiet: true });
if (app.errors.length && !ALL) { console.log(app.errors); process.exit(1); }
const BL = app.BL, $ = s => app.$(s);
let pass = 0, fail = 0;
const check = (ok, what, detail) => { if (ok) pass++; else fail++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (detail !== undefined && detail !== '' ? '  [' + detail + ']' : '')); };
const noNewErrors = (fn, what) => { const a = app.errors.length, c = app.consoleErrors.length; fn(); const ok = app.errors.length === a && app.consoleErrors.length === c; check(ok, what, ok ? '' : app.errors.slice(a).map(x => String(x.error && x.error.stack || x.error)).concat(app.consoleErrors.slice(c)).join(' | ').slice(0, 400)); };
const hash = () => app.window.location.hash;

if (ALL) {
  check(app.errors.length === 0, 'every part file loads: ' + mods.join(', '), app.errors.map(e => e.file + ': ' + String(e.error && e.error.message || e.error)).join(' | '));
  const parts = BL.mrphys.parts(), probs = BL.mrphys.problems();
  check(probs.length === 0, 'BL.mrphys.problems() is empty with every part loaded', probs.join(' | '));
  check(parts.map(p => p.id).join() === BL.mrphys.PLAN.map(p => p.id).join() && parts.every((p, i) => p.order === i + 1), 'the nine parts are registered in the planned order', parts.map(p => p.order + ' ' + p.id + ' (' + p.presets.length + ' set-ups)').join(', '));
  noNewErrors(() => app.visit('mrphys'), 'the overview opens');
  check(app.$$('#mrphys-path li.is-missing').length === 0 && app.$$('#mrphys-tab [role=tab]').length === parts.length + 1, 'the overview lists every part as live, and there is one tab per part');
  let routes = 0, bad = []; const frame = [];      // frame: what every page of the lab owes the workbench
  for (const p of parts) for (const r of [p.id].concat(p.presets.map(s => s.id))) {
    const a = app.errors.length, c = app.consoleErrors.length;
    app.visit('mrphys-' + r); app.pump(40);
    const cur = BL.mrphys.current(), wb = $('#mrphys-lab.wb'), pre = r === p.id ? p.presets[0] && p.presets[0].id : r;
    const chips = app.$$('#mrphys-presets a.ui-chip').map(x => x.getAttribute('data-preset'));
    const ok = app.errors.length === a && app.consoleErrors.length === c && cur && cur.part === p.id && cur.preset === pre && !!wb && wb.getAttribute('data-part') === p.id && app.$$('.wb').length === 1 &&
      $('#mrphys-lab .wb-eyebrow').textContent === 'Imaging lab' && $('#mrphys-lab .wb-purpose').textContent.indexOf('Part ' + p.order + ' of 9. ') === 0 && $('#mrphys-' + p.id + '-title').textContent === p.title && $('#mrphys-tab-' + p.id).getAttribute('aria-selected') === 'true' &&
      chips.join() === parts.reduce((a, x) => a.concat(x.presets.map(s => s.id)), []).join() && !!$('#mrphys-lab-setup-prev') &&
      (!pre || $('#mrphys-preset-' + pre).getAttribute('aria-current') === 'true');
    routes++;
    app.pump(20);
    const tiles = app.$$('#mrphys-lab .ui-tile'), noSub = tiles.filter(t => { const s = t.querySelector('.ui-tile-sub'); return !s || !s.textContent.trim(); });
    const live = app.$$('#mrphys-lab [aria-live], #mrphys-lab [role=status]');
    const pic = app.$$('#mrphys-lab-stage-body canvas').length, panes = app.$$('#mrphys-lab-stage-body .wb-pane').length, setReset = !!$('#mrphys-lab-setup-reset'), line = $('#mrphys-lab-status-text');
    if (!tiles.length || noSub.length || live.length || !pic || !panes || !setReset || !line || !line.textContent.trim()) frame.push('#mrphys-' + r + ': ' + tiles.length + ' read-outs, without a second line ' + noSub.map(t => t.id).join(' ') + ', live ' + live.map(e => e.id || e.className).join(' ') + ', pictures ' + pic + ', panes ' + panes + ', Reset ' + setReset + ', line ' + (line ? line.textContent : 'none'));
    if (!ok) bad.push('#mrphys-' + r + ': ' + app.errors.slice(a).map(x => String(x.error && x.error.message || x.error)).concat(app.consoleErrors.slice(c)).join(' | ').slice(0, 200));
  }
  app.visit('home'); app.pump(40);
  check(bad.length === 0, 'every part and set-up route opens in the one workbench with its part number, title and tab, every set-up of the lab in the switcher, and without errors', routes + ' routes' + (bad.length ? '; ' + bad.join(' || ') : ''));
  check(frame.length === 0, 'every page has a picture on its stage in a named pane, read-outs that each keep a second line, a line under the picture, Reset set-up, and no live region of its own', frame.length ? frame.join(' || ') : routes + ' routes');
  check(BL.mrphys.current() === null, 'leaving the lab leaves no part open');
  console.log((fail ? 'SHELL TESTS (ALL PARTS) FAILED: ' : 'shell tests with all parts ok: ') + pass + ' passed, ' + fail + ' failed.');
  process.exit(fail ? 1 : 0);
}

// ---------------------------------------------------------------- the section and its navigation entry
const sec = BL.sections('imaging', true).find(s => s.id === 'mrphys');
check(!!sec && sec.title === 'MR physics lab' && sec.order === 35 && sec.group === 'imaging', 'section mrphys, "MR physics lab", Imaging lab group, order 35');
check(!!sec && JSON.stringify(sec.roles) === '["dimp","romp","hp"]' && ['dimp', 'romp', 'hp'].every(r => BL.serves(sec, r)), 'the section serves the dimp, romp and hp pathways', sec && sec.roles.join(', '));
for (const role of ['hp', 'romp', 'dimp']) {
  BL.setRole(role, false); app.visit('mrphys');
  const a = $('#nav-list-imaging a[data-s=mrphys]');
  check(!!a && a.textContent === 'MR physics lab' && a.getAttribute('aria-current') === 'page' && a.getAttribute('href') === '#mrphys', 'navigation entry under Imaging lab for the ' + role + ' pathway, marked current');
}
BL.setRole('romp', false);

// ---------------------------------------------------------------- no part registered yet
check(Array.isArray(BL.MRPARTS) && BL.MRPARTS.length === 0 && BL.mrphys.problems().length === 0, 'the registry exists and is empty, with no problems reported');
noNewErrors(() => app.visit('mrphys'), 'the overview opens with no part registered, without errors');
check(!!$('#mrphys-overview') && !!$('#mrphys-tab-overview') && app.$$('#mrphys-tab button').length === 1 && $('#mrphys-tab').getAttribute('role') === 'tablist' && $('#mrphys-tab-overview').getAttribute('aria-controls') === 'mrphys-tab-panel' && !!$('#mrphys-tab-panel'), 'the overview has its page tabs (only "Overview" so far; a tab list over the page body)');
check(app.$$('#mrphys-path li').length === 9 && app.$$('#mrphys-path li.is-missing').length === 9 && $('#mrphys-ov-contrast').textContent.indexOf('Image and contrast') >= 0, 'the path lists the nine planned parts, all marked as not in this build');
check(!!$('#mrphys-reading') && $('#mrphys-reading').textContent.indexOf('MRI from Picture to Proton') >= 0, 'the overview names the recommended reading');
noNewErrors(() => app.visit('mrphys-contrast'), 'a part route that is not registered opens the overview, without errors');
check(!!$('#mrphys-overview') && /The part or set-up “contrast” was not found in MR physics lab/.test($('#unknown-arg').textContent), 'and says the part is not in this build');

// ---------------------------------------------------------------- fake parts, registered as a part file would
const log = [];
const H = {};       // the helpers the fake part made on its last visit
const fake = {
  id: 'testpart', order: 5, title: 'Test part', tab: 'Test',
  blurb: 'A part that exists only in this test.', purpose: 'Checks the shell contract.', limits: 'It models nothing.',
  about() { return [BL.h('p', { id: 'mrphys-testpart-aboutp', text: 'About the test part.' })]; },
  presets: [{ id: 'testpart-one', title: 'First set-up' }, { id: 'testpart-two', title: 'Second set-up', hint: 'The second one' }],
  enter(wb, presetId, ctx) {
    log.push('enter ' + presetId);
    ctx.set('visits', ctx.get('visits', 0) + 1);
    const mr = BL.mr, ph = mr.phantom('head', 64), img = mr.render(ph, { wm: 0.7, gm: 0.8, csf: 1, fat: 0.9, muscle: 0.6, lesion: 0.85 });
    H.view = ctx.own(BL.mrphys.imageView(wb.stage, { id: 'mrphys-testpart-img', label: 'Head slice', unit: 'a.u.' }));
    H.view.set({ data: img, nx: 64, ny: 64, dx: ph.dx });
    wb.rail.appendChild(BL.ui.group('Display', [H.view.controls()]));
    H.kv = ctx.own(BL.mrphys.kspaceView(wb.stage, { id: 'mrphys-testpart-k' }));
    H.kv.set(mr.toKspace(img, 64, 64), 64, 64); H.kv.mask(mr.lineMask(64, { R: 2 })); H.kv.rows([32]);
    H.sd = ctx.own(BL.mrphys.seqDiagram(null, { id: 'mrphys-testpart-seq' }));
    H.sd.set(BL.mrphys.seq.spinEcho({ TE: 20, TR: 500 }));
    wb.panels.appendChild(BL.ui.panel('Sequence', H.sd.el, { id: 'mrphys-testpart-seqp' }));
    wb.panels.appendChild(BL.ui.panel('Tissues', BL.mrphys.legend(['wm', 'gm', 'csf'], { id: 'mrphys-testpart-legend', values: { wm: '0.70' } }), { id: 'mrphys-testpart-legp' }));
    H.ctx = ctx; H.wb = wb;
    return function leave() { log.push('leave ' + presetId); };
  },
};
const other = {
  id: 'otherpart', order: 1, title: 'Other part', blurb: 'Registered later, shown first.', purpose: 'Order test.', limits: 'None.',
  presets: [{ id: 'otherpart-a', title: 'A' }, { id: 'otherpart-b', title: 'B' }],
  enter(wb, presetId) { log.push('enter ' + presetId); return () => log.push('leave ' + presetId); },
};
(BL.MRPARTS = BL.MRPARTS || []).push(fake);
(BL.MRPARTS = BL.MRPARTS || []).push(other);
BL.addMission({ id: 'mrphys-testpart-race', section: 'mrphys', title: 'Race the test clock', goal: 'Open the second set-up.', level: 1, preset: 'testpart-two', steps: ['Open it'], stars: ['Opened'] });

const pre = (BL.PRESETS.mrphys || []).map(p => p.id);
check(pre.join() === 'otherpart-a,otherpart-b,testpart-one,testpart-two', 'BL.addPresets("mrphys", ...) holds every part\'s set-ups, in part order, as soon as a part is pushed', pre.join(', '));
check(BL.mrphys.problems().length === 0, 'BL.mrphys.problems() is empty for well-formed parts', BL.mrphys.problems().join(' | '));
check(BL.mrphys.parts().map(p => p.id).join() === 'otherpart,testpart', 'parts are ordered by their order field, not by registration');
const bad = { id: 'Bad-Part', presets: [] }, half = { id: 'halfpart', order: 1, presets: [{ id: 'wrongprefix-x', title: 'x' }] };
BL.MRPARTS.push(bad, half);
const probs = BL.mrphys.problems();
check(probs.some(p => /Bad-Part/.test(p)) && probs.some(p => /should begin with "halfpart-"/.test(p)) && probs.some(p => /halfpart has no enter/.test(p)) && probs.some(p => /share order 1/.test(p)) && probs.some(p => /1 set-ups/.test(p)),
  'problems() reports a bad id, a set-up without the part prefix, a missing enter, a shared order and too few set-ups', probs.length + ' problems');
BL.MRPARTS.splice(BL.MRPARTS.indexOf(bad), 1); BL.MRPARTS.splice(BL.MRPARTS.indexOf(half), 1); BL.mrphys.sync();
check(BL.mrphys.problems().length === 0 && BL.PRESETS.mrphys.length === 4, 'removing them leaves a clean registry');

// ---------------------------------------------------------------- the overview lists the parts
noNewErrors(() => app.visit('mrphys'), 'the overview opens with two parts registered');
const li = app.$$('#mrphys-path > li').map(x => x.getAttribute('data-part'));
check(li.indexOf('otherpart') === 0 && li.indexOf('contrast') === 1 && li.indexOf('testpart') === li.indexOf('kspace') + 1 && li.indexOf('artefacts') === li.indexOf('testpart') + 1 && li.length === 11,
  'the path shows the registered parts in order among the planned ones (a registered part first on a shared order)', li.join(', '));
const link = $('#mrphys-ov-testpart-link');
check(!!link && link.getAttribute('href') === '#mrphys-testpart' && $('#mrphys-ov-testpart').textContent.indexOf('A part that exists only in this test.') >= 0, 'the overview lists the fake part with its link and blurb');
check(!$('#mrphys-ov-testpart').classList.contains('is-missing') && $('#mrphys-ov-spins').classList.contains('is-missing'), 'registered parts are live; planned parts not yet built are marked');
check(/Missions done: 0 of 1/.test($('#mrphys-ov-testpart-missions').textContent) && /Set-ups opened: 0 of 2/.test($('#mrphys-ov-testpart-setups').textContent), 'the overview shows set-ups opened and missions done per part');
check(!!$('#mrphys-start') && $('#mrphys-start').getAttribute('href') === '#mrphys-otherpart' && /Start here/.test($('#mrphys-start-box').textContent), 'a newcomer gets "Start here", pointing at the first part');
const tabs = app.$$('#mrphys-tab button').map(b => b.id);
check(tabs.join() === 'mrphys-tab-overview,mrphys-tab-otherpart,mrphys-tab-testpart' && $('#mrphys-tab-testpart').textContent === 'Test', 'page tabs: overview, then the parts in order (with the short tab label)', tabs.join(', '));
check(!!$('#mrphys-tile-parts') && /2 of 9/.test($('#mrphys-tile-parts').textContent), 'the overview tiles count the parts in this build');

// ---------------------------------------------------------------- routes: #mrphys-<part> and #mrphys-<preset>
log.length = 0;
noNewErrors(() => app.visit('mrphys-testpart'), '#mrphys-testpart opens without errors');
check(log.join() === 'enter testpart-one', '#mrphys-testpart opens the part at its first set-up', log.join(', '));
check(app.$$('.wb').length === 1 && $('#mrphys-lab').getAttribute('data-part') === 'testpart' && $('#mrphys-lab .wb-eyebrow').textContent === 'Imaging lab' && /^Part 5 of 9\. /.test($('#mrphys-lab .wb-purpose').textContent) && $('#mrphys-testpart-title').textContent === 'Test part', 'one workbench, the area above the title, "Part 5 of 9" in the purpose line and the part named under the title');
check($('#mrphys-preset-testpart-one').getAttribute('aria-current') === 'true' && !!$('#mrphys-preset-testpart-two') && !!$('#mrphys-preset-otherpart-a') && $('#mrphys-preset-testpart-one').getAttribute('href') === '#mrphys-testpart-one', 'the switcher holds every part\'s set-ups, linking to #mrphys-<preset>, with the open one marked');
app.click('#mrphys-presets-open'); app.pump(2);
{ const t = $('#mrphys-lab-setup-panel').textContent, a = t.indexOf('Other part'), b = t.indexOf('Test part'); check(a >= 0 && b > a && app.$$('#mrphys-lab-setup-panel .setup-opt').length === 4, 'its list stands under the names of the parts'); }
app.click('#mrphys-presets-open'); app.pump(2);
check($('#mrphys-tab-testpart').getAttribute('aria-selected') === 'true' && app.$$('#mrphys-tab [aria-selected="true"]').length === 1 && !!$('#mrphys-missions') && !!$('#mrphys-testpart-limits') && !!$('#mrphys-next') && !!$('#mrphys-prev'), 'the tab is selected; the mission dock, the limits and previous and next links are there');
check($('#mrphys-testpart-limits').textContent === 'It models nothing.' && !!$('#mrphys-testpart-aboutp'), 'the part\'s limits and about() reach the workbench');
log.length = 0;
noNewErrors(() => app.visit('mrphys-testpart-two'), '#mrphys-testpart-two opens without errors');
check(log.join() === 'leave testpart-one,enter testpart-two', 'a change of set-up calls leave, then enter with the new set-up', log.join(', '));
check($('#mrphys-preset-testpart-two').getAttribute('aria-current') === 'true' && $('#mrphys-preset-testpart-one').getAttribute('aria-current') === null, 'the chip of the open set-up is marked current');
log.length = 0;
app.click('#mrphys-preset-testpart-one');
check(hash() === '#mrphys-testpart-one' && log.join() === 'leave testpart-two,enter testpart-one', 'clicking a set-up chip changes the route, calls leave, then enter', hash() + ': ' + log.join(', '));

// ---------------------------------------------------------------- ctx: saved state and leave hygiene
const ctx = H.ctx, st0 = BL.store.get('mrphys', {});
check(ctx.part === 'testpart' && ctx.n === 5 && ctx.total === 9 && ctx.preset === 'testpart-one' && ctx.presetInfo.title === 'First set-up' && ctx.href('testpart-two') === '#mrphys-testpart-two', 'ctx names the part, its number, the set-up and makes links');
check(st0.parts && st0.parts.testpart && st0.parts.testpart.visits === 3 && ctx.get('visits') === 3, 'ctx.get and ctx.set keep a part\'s values under the store key "mrphys"', 'visits ' + (st0.parts && st0.parts.testpart && st0.parts.testpart.visits));
check(st0.seen && st0.seen['testpart-one'] && st0.seen['testpart-two'] && st0.last === 'testpart-one', 'the shell records the set-ups opened and the last one');
let ran = 0, steps = 0; ctx.frame(() => ran++); const job = ctx.work(() => { steps++; return false; }, { budget: 0.01 });
app.pump(2); const stepsBefore = steps;
check(ran === 1 && stepsBefore > 0 && !job.done, 'ctx.frame and ctx.work run while the part is open', 'work steps ' + stepsBefore);
ctx.frame(() => ran++);
const viewStage = H.view.stage, kStage = H.kv.stage, sdStage = H.sd.stage;
log.length = 0;
app.click('#mrphys-tab-otherpart');
check(hash() === '#mrphys-otherpart' && log.join() === 'leave testpart-one,enter otherpart-a', 'a change of part (by its tab) calls leave, then the new part\'s enter', log.join(', '));
app.pump(3);
check(ran === 1 && steps === stepsBefore && !ctx.alive(), 'frames and work slices scheduled through ctx stop on leave', 'frames ' + ran + ', work steps ' + steps);
check(viewStage.dead && kStage.dead && sdStage.dead, 'helpers handed to ctx.own are destroyed on leave');
log.length = 0;
app.visit('home');
check(log.join() === 'leave otherpart-a', 'a change of route away from the lab calls leave', log.join(', '));

// ---------------------------------------------------------------- missions start on their set-up
app.visit('mrphys');
log.length = 0;
BL.missions.start('mrphys-testpart-race'); app.pump(2);
app.fire('#view', 'keydown'); // a mission credits nothing until the trainee has acted after Start: one trusted key press stands for that
check(hash() === '#mrphys-testpart-two' && log.join() === 'enter testpart-two', 'starting a mission opens its set-up through the route', hash());
BL.missions.complete('mrphys-testpart-race', { stars: 2 });
app.visit('mrphys');
check(/Missions done: 1 of 1/.test($('#mrphys-ov-testpart-missions').textContent) && /Set-ups opened: 2 of 2/.test($('#mrphys-ov-testpart-setups').textContent) && $('#mrphys-ov-testpart').classList.contains('is-seen'), 'the overview then shows the mission done and the set-ups opened');
check(/Carry on/.test($('#mrphys-start-box').textContent) && $('#mrphys-start').getAttribute('href') === '#mrphys-testpart-two', 'a returning trainee is offered "Carry on" at the last set-up');
BL.missions.stop();

// ---------------------------------------------------------------- the shared helpers (made by the fake part)
noNewErrors(() => app.visit('mrphys-testpart-one'), 'the fake part opens again');
const v = H.view;
check(!!$('#mrphys-testpart-img-canvas') && /^(img|group)$/.test($('#mrphys-testpart-img-canvas').getAttribute('role')) && !!$('#mrphys-testpart-img-canvas').getAttribute('aria-label') && v.window().lo === 0 && v.window().hi > 0.8 && v.window().hi <= 1, 'imageView: a labelled canvas with an automatic window', JSON.stringify(v.window()));
v.probe(20, 30);
check(/pixel 20, 30/.test($('#mrphys-testpart-img-readout').textContent) && /mm/.test($('#mrphys-testpart-img-readout').textContent), 'imageView: the pixel read-out gives position in mm and the value', $('#mrphys-testpart-img-readout').textContent);
const w0 = v.window(); app.input('#mrphys-testpart-img-ww', '50'); const w1 = v.window();
check(Math.abs((w1.hi - w1.lo) - 0.5 * (w0.hi - w0.lo)) < 1e-9 && Math.abs((w1.hi + w1.lo) - (w0.hi + w0.lo)) < 1e-9, 'imageView: the window-width slider narrows the window about the same level');
app.click('#mrphys-testpart-img-auto');
check(Math.abs(v.window().hi - w0.hi) < 1e-12, 'imageView: Auto window restores the automatic window');
v.canvas.dispatchEvent(Object.assign(new app.window.KeyboardEvent('keydown'), { key: 'ArrowRight' })); app.pump(1);
check(/pixel 21, 30/.test($('#mrphys-testpart-img-readout').textContent), 'imageView: arrow keys move the read-out pixel');
H.kv.probe(10, 33);
check(/not acquired/.test($('#mrphys-testpart-k-readout').textContent) && /ky -1/.test($('#mrphys-testpart-k-readout').textContent), 'kspaceView: the read-out names the line and whether it was acquired', $('#mrphys-testpart-k-readout').textContent);
check(H.kv.valueAt(32, 32) > H.kv.valueAt(2, 2) && H.kv.valueAt(32, 32) > 0, 'kspaceView: the log magnitude peaks at the centre of k-space');
H.sd.highlight(['pe']); H.sd.cursor(10);
app.pump(2);
const lab = $('#mrphys-testpart-seq-canvas').getAttribute('aria-label') + ': ' + $('#mrphys-testpart-seq-canvas-state').textContent;
check(/highlighted: Phase encode/.test(lab) && /cursor at 10 ms/.test(lab) && /RF, Slice, Phase, Read, Signal/.test(lab), 'seqDiagram: rows, a highlighted segment and the time cursor are described', lab);
// at 375 px: the axis title has its own line below the tick labels, and a label at the cursor (t = 0) is moved beside it
H.sd.canvas.width = 375;
H.sd.set({ duration: 20, items: [{ row: 'rf', t0: 0, t1: 0.5, kind: 'hard', amp: 0.6, key: 'p90', label: '90 degrees' }, { row: 'gro', t0: 2, t1: 8, kind: 'trap', amp: 0.5, key: 'ro', label: 'Read' }] });
H.sd.highlight(['p90', 'ro']); H.sd.cursor(0); H.sd.stage.drawNow();
{
  const L = H.sd.layout, lab = L && L.labels.find(x => x.text === '90 degrees'), rd = L && L.labels.find(x => x.text === 'Read');
  check(!!L && H.sd.stage.w === 375 && L.title && L.title.y0 >= L.tickBottom + 4, 'seqDiagram at 375 px: the axis title sits on its own line below the tick labels', L && JSON.stringify(L.title) + ', ticks end at ' + L.tickBottom);
  check(!!lab && (lab.x0 >= L.cursor + 5 || lab.x1 <= L.cursor - 5) && lab.x0 >= 58 && lab.x1 <= 375, 'seqDiagram at 375 px: a label at the time cursor is drawn beside it, inside the plot', lab && 'label ' + lab.x0.toFixed(1) + ' to ' + lab.x1.toFixed(1) + ', cursor ' + L.cursor.toFixed(1));
  H.sd.cursor(5); H.sd.stage.drawNow();
  const rd2 = H.sd.layout.labels.find(x => x.text === 'Read'), cx = H.sd.layout.cursor;
  check(!!rd && !(rd2.x0 < cx + 5 && rd2.x1 > cx - 5), 'seqDiagram: a label moves aside when the cursor passes through it', 'Read ' + rd2.x0.toFixed(1) + ' to ' + rd2.x1.toFixed(1) + ', cursor ' + cx.toFixed(1));
}
const se = BL.mrphys.seq.spinEcho({ TE: 20, TR: 500 }), ge =BL.mrphys.seq.gradientEcho({ TE: 5, TR: 12, flip: 15 }), ir = BL.mrphys.seq.inversionRecovery({ TI: 2400, TE: 100, TR: 9000 });
const echoT = s => { const it = s.items.find(x => x.key === 'echo'), rf = s.items.find(x => x.key === 'rf90'); return (it.t0 + it.t1) / 2 - (rf.t0 + rf.t1) / 2; };
check(Math.abs(echoT(se) - 20) < 1e-9 && Math.abs(echoT(ge) - 5) < 1e-9 && Math.abs(echoT(ir) - 100) < 1e-9, 'sequence builders put the echo at TE after the excitation');
check(['rf90', 'rf180', 'ss', 'ssr', 'pe', 'rop', 'ro', 'echo', 'adc'].every(k => se.items.some(x => x.key === k)) && ge.items.some(x => x.key === 'spoil') && !ge.items.some(x => x.key === 'rf180') && ir.items.some(x => x.key === 'rfinv') && ir.axis === false, 'spin echo, gradient echo and inversion recovery carry the documented keys');
check(!!$('#mrphys-testpart-legend-wm') && /White matter/.test($('#mrphys-testpart-legend-wm').textContent) && /0\.70/.test($('#mrphys-testpart-legend-wm').textContent) && !!$('#mrphys-testpart-legend-wm .mrphys-sw'), 'legend: swatch, name and value per tissue');
check(/^#|^rgb/.test(BL.mrphys.tissueColor('csf')) || BL.mrphys.tissueColor('csf').length > 0, 'tissueColor gives a colour for canvas drawing', BL.mrphys.tissueColor('csf'));
check(/Medicines and Healthcare products Regulatory Agency/.test(BL.mrphys.citeText('mhra2026', 'Table A2.3')) && /Table A2\.3$/.test(BL.mrphys.citeText('mhra2026', 'Table A2.3')) && BL.mrphys.typical().textContent === 'typical', 'cite, citeText and typical');
const aw = BL.mrphys.autoWindow(Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 100]));
check(aw.lo === 0 && aw.hi > 0 && aw.hi <= 100, 'autoWindow keeps 0 as the low end for non-negative data', JSON.stringify(aw));

// ---------------------------------------------------------------- robustness: unknown set-ups and a part that fails
noNewErrors(() => app.visit('mrphys-testpart-nothing'), 'an unknown set-up of a known part opens the part');
check(log[log.length - 1] === 'enter testpart-one' && /The set-up “testpart-nothing” was not found in MR physics lab/.test($('#unknown-arg').textContent), 'it shows the first set-up and says the set-up was not found');
const broken = { id: 'brokenpart', order: 7, title: 'Broken', blurb: 'b', purpose: 'p', limits: 'l', presets: [{ id: 'brokenpart-a', title: 'A' }, { id: 'brokenpart-b', title: 'B' }], enter() { throw new Error('deliberate test failure'); } };
BL.MRPARTS.push(broken);
const ce = app.consoleErrors.length, ee = app.errors.length;
app.visit('mrphys-brokenpart');
check(app.errors.length === ee && app.consoleErrors.length === ce + 1 && /This part failed to open \(deliberate test failure\)/.test($('#view').textContent) && !!$('#mrphys-tab-testpart'), 'a part whose enter throws is reported in its page and logged; the tabs still work');
BL.MRPARTS.splice(BL.MRPARTS.indexOf(broken), 1); BL.mrphys.sync();
// every route the lab offers opens cleanly
let opened = 0;
const routes = ['mrphys'].concat(BL.mrphys.parts().map(p => 'mrphys-' + p.id), (BL.PRESETS.mrphys || []).map(p => 'mrphys-' + p.id));
noNewErrors(() => { for (const r of routes) { app.visit(r); app.pump(3); if (app.$('#view').childNodes.length) opened++; } app.visit('home'); }, 'every route of the lab opens and closes without errors');
check(opened === routes.length, 'all ' + routes.length + ' routes rendered a page', opened + ' of ' + routes.length);

console.log((fail ? 'SHELL TESTS FAILED: ' : 'shell tests ok: ') + pass + ' passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
