// Tests for the study plan (src/mods/plan.js): planner, ticking off, re-plan, supervisor files, .ics output, due soon, the page.   node tools/t_plan.mjs
import { boot } from './dom.mjs';
let fails = 0, checks = 0;
const ok = (cond, what) => { checks++; if (!cond) { fails++; console.log('FAIL  ' + what); } else console.log('ok    ' + what); };

const app = boot({ mods: 'all', content: 'all', quiet: true });
// A file somebody else is still writing must not hide this test: only a load error in plan.js stops it.
const loadErr = app.errors.filter(e => e.file === 'mods/plan.js');
if (loadErr.length) { console.log(loadErr); process.exit(1); }
for (const e of app.errors.filter(e => e.file !== 'mods/plan.js')) console.log('note: ' + e.file + ' did not load (not part of this test)');
const BL = app.BL, P = BL.plan;
const NOW = new Date(2026, 11, 1, 9, 0, 0).getTime();     // Tuesday 1 December 2026, local time
P.clock = () => NOW;
const reset = () => { BL.store.reset(); BL.store.set('role', 'romp'); };
const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const weekOf = d => P.mondayOf(d);

// ---------- the planner ----------
reset();
const cfg = { pathway: 'romp', start: '2026-12-07', hours: 6, days: [1, 2, 3, 4, 5], include: {}, targets: [{ id: 'g1', title: 'Written examination', date: '2027-03-15', kind: 'exam' }, { id: 'g2', title: 'Oral', date: '2027-06-14', kind: 'oral' }] };
const g = P.generate(cfg);
ok(g.items.length > 20, 'the planner makes items for romp (' + g.items.length + ')');
ok(g.items.every(x => x.due >= cfg.start), 'no item is due before the start date');
const t1 = g.items.filter(x => x.target === 'g1'), t2 = g.items.filter(x => x.target === 'g2');
ok(t1.length > 0 && t1.every(x => x.due < '2027-03-15'), 'every item for the first target is due before it (' + t1.length + ' items)');
ok(t2.length > 0 && t2.every(x => x.due < '2027-06-14' && x.due > '2027-03-15'), 'every item for the second target is due between the targets (' + t2.length + ' items)');
const mocks = g.items.filter(x => x.kind === 'mock' && x.target === 'g1'), revs = g.items.filter(x => x.kind === 'revision' && x.target === 'g1');
ok(mocks.length === 2 && mocks.every(x => dayDiff(x.due, '2027-03-15') <= 14 && x.big), 'two mock papers sit in the 14 days before the examination, marked big');
ok(revs.length === 3, 'three revision blocks before the examination');
const content1 = t1.filter(x => ['module', 'tutorial', 'assignment', 'questions'].indexOf(x.kind) >= 0);
ok(content1.every(x => dayDiff(x.due, '2027-03-15') > 14 - 1), 'no content is placed inside the revision buffer');
const wk = {};
for (const [d, m] of Object.entries(g.load)) wk[weekOf(d)] = (wk[weekOf(d)] || 0) + m;
const maxWk = Math.max(...Object.values(wk));
ok(maxWk <= 6 * 60 + 1e-6, 'planned minutes in any week never exceed hours a week (max ' + Math.round(maxWk) + ' of ' + 6 * 60 + ' min)');
ok(Object.keys(g.load).every(d => cfg.days.indexOf(new Date(d + 'T12:00:00').getDay()) >= 0), 'work is placed only on the chosen study days');
const sumItems = g.items.reduce((s, x) => s + x.minutes, 0), sumLoad = Object.values(g.load).reduce((s, x) => s + x, 0);
ok(Math.abs(sumItems - sumLoad) < 1e-6, 'minutes loaded equal minutes of items (' + Math.round(sumItems) + ')');
const rv = g.items.filter(x => x.kind === 'review');
ok(rv.length >= 20 && new Set(rv.map(x => weekOf(x.due))).size === rv.length, 'one spaced-review item per week (' + rv.length + ')');
ok(g.items.every(x => !x.link || /^[a-z]+(-[a-z0-9-]+)?$/.test(x.link)), 'every link is a valid route');
const firstMod = g.items.find(x => x.kind === 'module');
ok(firstMod && firstMod.link === 'module-' + firstMod.ref, 'a module item links to #module-<id>');
ok(g.items.some(x => x.link && /^questions-/.test(x.link)) && g.items.some(x => /^assignment-/.test(x.link || '')) , 'question and assignment items carry their links');
// order: the first module belongs to the foundation area
const mods = P.modulesFor('romp');
ok(mods.length > 20 && mods[0].area === 'physics', 'the first module of romp is in the foundation area (' + mods[0].id + ')');
// too much to fit: the planner says so instead of overrunning
const tight = P.generate(Object.assign({}, cfg, { hours: 2, targets: [{ id: 'g1', title: 'Exam', date: '2027-02-01', kind: 'exam' }] }));
ok(tight.unplaced.length > 0 && tight.suggestHours > 2 && tight.items.every(x => x.due < '2027-02-01'), 'when it cannot fit, items are left out (' + tight.unplaced.length + ') with a suggested ' + tight.suggestHours + ' h a week, none past the target');
const wk2 = {}; for (const [d, m] of Object.entries(tight.load)) wk2[weekOf(d)] = (wk2[weekOf(d)] || 0) + m;
ok(Math.max(...Object.values(wk2)) <= 120 + 1e-6, 'a 2 h week is never exceeded');
const open = P.generate(Object.assign({}, cfg, { targets: [] }));
ok(open.unplaced.length === 0 && open.items.length >= g.items.length - 5, 'with no targets everything is placed');
const noMock = P.generate(Object.assign({}, cfg, { include: { mock: false } }));
ok(!noMock.items.some(x => x.kind === 'mock') && noMock.items.some(x => x.kind === 'revision'), 'mock papers can be left out');
const onlyMod = P.generate(Object.assign({}, cfg, { include: { tutorials: false, assignments: false, questions: false, review: false, mock: false } }));
ok(onlyMod.items.every(x => x.kind === 'module' || x.kind === 'revision') && onlyMod.items.some(x => x.kind === 'module'), 'what to include is respected');

// ---------- each role ----------
for (const role of ['romp', 'dimp', 'hp']) {
  const r = P.generate({ pathway: role, start: '2026-12-07', hours: 8, days: [1, 3, 5, 6], include: {}, targets: [{ id: 'e', title: 'Exam', date: '2027-05-03', kind: 'exam' }] });
  const modIds = r.items.filter(x => x.kind === 'module').map(x => x.ref);
  const mm = BL.syllabus.all();
  ok(r.items.length > 5 && modIds.length > 3, role + ': a plan is made (' + r.items.length + ' items, ' + modIds.length + ' modules)');
  ok(modIds.every(id => BL.serves(mm.find(m => String(m.id) === id), role)), role + ': every module serves the pathway');
  ok(Object.keys(r.load).every(d => [1, 3, 5, 6].indexOf(new Date(d + 'T12:00:00').getDay()) >= 0), role + ': only the chosen days are used');
}
const ro = P.generate({ pathway: 'romp', start: '2026-12-07', hours: 8, days: [1, 3], include: {}, targets: [] }).items.filter(x => x.kind === 'module').length;
const hpm = P.generate({ pathway: 'hp', start: '2026-12-07', hours: 8, days: [1, 3], include: {}, targets: [] }).items.filter(x => x.kind === 'module').length;
ok(ro !== hpm, 'romp and hp plan different module sets (' + ro + ' and ' + hpm + ')');

// ---------- build, done items, re-plan ----------
reset();
P.build({ start: '2026-12-01', hours: 6, targets: [{ id: 'g1', title: 'Written examination', date: '2027-03-15', kind: 'exam' }] });
let p = P.get();
ok(p.items.length > 20 && p.built === NOW, 'build stores the plan in BL.store');
ok(BL.store.get('plan').items.length === p.items.length, 'the plan is kept under BL.store "plan"');
const m1 = p.items.find(x => x.kind === 'module');
ok(!P.isDone(m1), 'a module not yet read is not done');
BL.touchModule(m1.ref, 'read');
ok(P.isDone(m1), 'reading a module ticks its item off');
const tut = p.items.find(x => x.kind === 'tutorial');
if (tut) { BL.store.set('tutorials', { [tut.ref]: { done: true } }); ok(P.isDone(tut), 'a finished tutorial ticks off'); } else ok(true, 'no tutorial item in this build (skipped)');
const asg = p.items.find(x => x.kind === 'assignment');
ok(!P.isDone(asg), 'an assignment not finished is not done');
BL.store.set('assign', { [asg.ref]: { done: true } });
ok(P.isDone(asg), 'a finished assignment ticks off');
const qs = p.items.find(x => x.kind === 'questions');
ok(!P.isDone(qs), 'a question set not yet tried is not done');
const ix = BL.syllabus.counts(qs.ref), ids = ix.mc.concat(ix.sa, ix.wp).slice(0, 10), seen = {}; ids.forEach(i => { seen[i] = { n: 1, ok: 1, last: 1 }; });
BL.store.set('quiz', { seen: seen, sa: {}, wp: {}, srs: {} });
ok(P.isDone(qs) === (ids.length >= Math.min(10, ix.mc.length + ix.sa.length + ix.wp.length)), 'ten questions tried ticks the question set off');
const rvw = p.items.find(x => x.kind === 'review');
ok(!P.isDone(rvw) && P.setDone(rvw.id, true) && P.isDone(P.get().items.find(x => x.id === rvw.id)), 'a manual item can be ticked by hand');

// re-plan from a later day
P.clock = () => new Date(2027, 0, 12, 9).getTime();
const mine = P.addItem('Commissioning report draft to supervisor', '2026-12-20', 120, true);
ok(mine && mine.by === 'me' && P.get().items.some(x => x.id === mine.id), 'the trainee can add their own item');
const before = P.get().items, overdueBefore = before.filter(x => x.by === 'plan' && !P.isDone(x) && x.due < '2027-01-12').length;
ok(overdueBefore > 5, 'a month later there are overdue planned items (' + overdueBefore + ')');
const doneIds = before.filter(x => x.by === 'plan' && P.isDone(x)).map(x => x.id);
P.replan();
p = P.get();
const stillOpen = p.items.filter(x => x.by === 'plan' && !P.isDone(x));
ok(stillOpen.length > 0 && stillOpen.every(x => x.due >= '2027-01-12'), 're-plan: no open planned item is left before today');
ok(doneIds.every(id => p.items.some(x => x.id === id)), 're-plan keeps the items that were done');
ok(p.items.find(x => x.id === mine.id).due === '2027-01-12', 're-plan moves the trainee\'s own overdue item to today');
ok(p.items.filter(x => x.by === 'plan' && P.isDone(x)).length === doneIds.length && new Set(p.items.map(x => x.id)).size === p.items.length, 're-plan makes no duplicates');
ok(p.items.filter(x => x.target === 'g1' && x.by === 'plan').every(x => x.due < '2027-03-15'), 're-plan still fits everything before the examination');
// dragging / editing a date
ok(P.setDue(mine.id, '2027-01-30') && P.get().items.find(x => x.id === mine.id).due === '2027-01-30' && !P.setDue(mine.id, 'nonsense'), 'a due date can be edited, and a bad one is refused');
ok(P.removeItem(mine.id) && !P.get().items.some(x => x.id === mine.id), 'an item can be removed');

// ---------- supervisor file: export, import, merge ----------
reset(); P.clock = () => NOW;
P.build({ start: '2026-12-01', hours: 6, targets: [] });
const modA = BL.syllabus.visible(true)[0], asgA = BL.ASSIGNMENTS[0];
const draft = { id: 'abc123', title: 'First-year tasks', note: 'Please do these before our meeting.', items: [
  { kind: 'module', ref: String(modA.id), title: 'Read: ' + modA.title, due: '2026-12-10', minutes: 45 },
  { kind: 'assignment', ref: asgA.id, title: 'Assignment: ' + asgA.title, due: '2026-12-15', minutes: 30, big: true },
  { kind: 'custom', title: 'Draft the commissioning report, with figures; send it', due: '2026-12-20', minutes: 180 },
  { kind: 'bogus', title: 'x', due: '2026-12-20' }, { kind: 'custom', title: '', due: '2026-12-20' }, { kind: 'custom', title: 'bad date', due: '2026-13-40' }] };
const file = P.exportSet(draft), text = JSON.stringify(file);
ok(file.format === 'beamline-lab-plan' && file.version === 1 && file.title === 'First-year tasks' && file.note.startsWith('Please') && file.items.length === 3, 'export: versioned, titled, with the note, invalid items dropped');
ok(!/name|email|trainee/i.test(Object.keys(file).join(' ')) && file.items.every(x => Object.keys(x).every(k => ['id', 'kind', 'ref', 'title', 'due', 'minutes', 'big', 'note'].indexOf(k) >= 0)), 'export carries no personal fields');
const nBefore = P.get().items.length;
const r1 = P.importSet(text);
p = P.get();
ok(r1.ok && r1.added === 3 && r1.updated === 0 && p.items.length === nBefore + 3, 'import adds the three items and keeps the existing ones');
const svItems = p.items.filter(x => x.by === 'supervisor');
ok(svItems.length === 3 && svItems.every(x => x.set === 'abc123'), 'imported items are marked as set by the supervisor');
ok(svItems.find(x => x.kind === 'module').link === 'module-' + modA.id && svItems.find(x => x.kind === 'assignment').big === true, 'imported items keep their links and the big flag');
ok(p.sets.length === 1 && p.sets[0].title === 'First-year tasks' && p.sets[0].n === 3, 'the set is listed');
P.setDone(svItems[2].id, true);
file.items[1].due = '2026-12-18'; file.items.push({ id: 'i9', kind: 'custom', title: 'New item', due: '2026-12-22', minutes: 20 });
const r2 = P.importSet(file);
p = P.get();
ok(r2.ok && r2.added === 1 && r2.updated === 3 && p.items.filter(x => x.by === 'supervisor').length === 4, 'importing again updates and does not duplicate');
ok(p.items.find(x => x.id === svItems[1].id).due === '2026-12-18', 'an updated due date arrives');
ok(p.items.find(x => x.id === svItems[2].id).done === true, 'a tick the trainee made survives the update');
ok(P.importSet('not json').ok === false && P.importSet('{"format":"other"}').ok === false && P.importSet({ format: 'beamline-lab-plan', version: 2, items: [] }).ok === false && P.importSet({ format: 'beamline-lab-plan', version: 1, items: [{ kind: 'x' }] }).ok === false, 'bad files are refused with a message');
const unk = P.importSet({ format: 'beamline-lab-plan', version: 1, id: 'zz9', title: 'T', items: [{ kind: 'module', ref: 'nosuchmodule', title: 'Read: something', due: '2026-12-30' }, { kind: 'custom', title: '<img src=x onerror=alert(1)>', due: '2026-12-30' }] });
ok(unk.ok && P.get().items.find(x => x.set === 'zz9' && x.title.indexOf('something') >= 0).kind === 'custom', 'a reference this build does not have becomes a plain item');
P.removeSet('zz9');
ok(!P.get().items.some(x => x.set === 'zz9') && P.get().sets.length === 1, 'a set can be removed');
ok(P.get().items.filter(x => x.by === 'plan').length === nBefore, 'the planner\'s own items are untouched by an import');

// ---------- a set that changes: an item keeps its id for life ----------
{ reset(); P.clock = () => NOW;
  const own = (t, d) => ({ kind: 'custom', title: t, due: d, minutes: 30 }), named = t => P.get().items.find(x => x.title === t);
  // a draft saved before the ids were kept: its files carried i1, i2, i3
  BL.store.set('plan', { sv: { id: 'setone', title: 'Set', note: '', items: [own('A', '2026-12-10'), own('B', '2026-12-11'), own('C', '2026-12-12')] } });
  const f1 = P.exportSet();
  ok(f1.items.map(x => x.id).join() === 'i1,i2,i3', 'a draft without ids is saved with the ids its older files carry');
  P.importSet(f1); P.setDone(named('A').id, true);
  const idB = named('B').id;
  app.visit('plan-supervisor'); app.click('#plan-sv-del-0');
  const f2 = P.exportSet(), r = P.importSet(f2);
  ok(f2.items.map(x => x.id).join() === 'i2,i3' && r.updated === 2 && r.added === 0, 'after the first item is removed the others keep their ids (' + f2.items.map(x => x.id).join() + ')');
  ok(!!named('B') && !P.isDone(named('B')) && !P.isDone(named('C')) && !named('A') && named('B').id === idB, 'the tick of the removed item does not move to the next item');
  app.input('#plan-sv-kind', 'custom'); app.input('#plan-sv-text', 'D'); app.input('#plan-sv-due', '2026-12-13'); app.click('#plan-sv-add');
  const f3 = P.exportSet(); app.click('#plan-sv-del-0'); const f4 = P.exportSet();
  ok(f3.items.length === 3 && new Set(f3.items.map(x => x.id)).size === 3 && f4.items.find(x => x.title === 'D').id === f3.items.find(x => x.title === 'D').id, 'an item added on the page gets an id of its own and keeps it');
  // a new set asks first
  app.click('#plan-sv-clear');
  ok(P.get().sv.items.length === 2 && !!app.$('#plan-sv-clear-ask') && app.document.activeElement === app.$('#plan-sv-clear-no'), 'Start a new set asks first, with the focus on the safe choice');
  app.click('#plan-sv-clear-no'); ok(P.get().sv.items.length === 2 && !app.$('#plan-sv-clear-ask'), 'and the set can be kept');
  app.click('#plan-sv-clear'); app.click('#plan-sv-clear-yes');
  ok(P.get().sv.items.length === 0 && P.get().sv.id !== 'setone', 'or a new set is started, with an id of its own');
  app.input('#plan-sv-due', '0002-01-12'); app.click('#plan-sv-add');
  ok(P.get().sv.items.length === 0, 'a year half typed is not a due date in a set');
}

// ---------- targets before the start, too few hours, work done before, items removed ----------
{ reset(); P.clock = () => NOW;
  const bad = { id: 'w', title: 'Written exam', date: '2026-02-10', kind: 'exam' }, base = { pathway: 'romp', start: '2026-12-01', hours: 6, days: [1, 2, 3, 4, 5], include: {} };
  const e1 = P.generate(Object.assign({}, base, { targets: [bad] }));
  ok(e1.notes.some(n => /Written exam.*10 Feb 2026.*not after the start/.test(n)) && e1.notes.some(n => /no examination in it/.test(n)), 'a target before the start is named, and the plan says it has no examination: ' + e1.notes.join(' '));
  const e2 = P.generate(Object.assign({}, base, { targets: [bad, { id: 'o', title: 'Oral', date: '2027-06-14', kind: 'oral' }] }));
  ok(e2.notes.some(n => /Written exam/.test(n)) && !e2.notes.some(n => /no examination/.test(n)), 'with another examination only the target is named');
  const e3 = P.generate(Object.assign({}, base, { targets: [{ id: 'a', title: 'Part 1', date: '2027-06-14', kind: 'exam' }, { id: 'b', title: 'Part 2', date: '2027-06-15', kind: 'exam' }] }));
  ok(e3.notes.some(n => /Part 2/.test(n)), 'a target with no free day before it is named');
  app.visit('plan-setup'); app.input('#plan-target-new-title', 'Written exam'); app.input('#plan-target-new-date', '2026-02-10'); app.click('#plan-target-add');
  ok(!app.$('#plan-target-early').hidden && /10 Feb 2026/.test(app.text('#plan-target-early')), 'the Set up page names it as soon as it is added');
  app.click('#plan-build');
  ok(/something to check|left out/.test(app.text('#plan-build-result')) && /no examination in it/.test(app.text('#plan-build-result')) && / warn/.test(app.$('#plan-build-result').className), 'the result of the build says so, as a warning');
  app.visit('plan'); ok(!!app.$('#plan-early') && /no examination in it/.test(app.text('#plan-early')), 'and so does the plan');
  const gid = P.get().targets[0].id;
  app.visit('plan-setup'); app.input('#plan-target-date-' + gid, '2027-02-10');
  ok(app.$('#plan-target-early').hidden, 'the message goes when the date is put right');
  app.click('#plan-build'); app.visit('plan'); ok(!app.$('#plan-early'), 'and the plan has its examination');
  P.clock = () => new Date(2027, 1, 20, 9).getTime(); P.replan(); app.visit('plan');
  ok(!app.$('#plan-early') && P.get().early.length === 0, 'an examination that has really gone by is no mistake: a re-plan says nothing');
  P.clock = () => new Date(2027, 1, 27, 9).getTime(); P.replan(); ok(P.get().early.length === 0, 'nor does the next one');
  // hours
  P.clock = () => NOW;
  const over = P.generate(Object.assign({}, base, { hours: 60, targets: [{ id: 'g', title: 'Exam', date: '2026-12-07', kind: 'exam' }] }));
  ok(over.unplaced.length > 0 && over.suggestHours === null && over.notes.some(n => /Even 60 hours a week would not fit everything/.test(n)), 'more than 60 hours is never advised; the page says that hours alone do not help (' + over.suggestHours + ')');
  // work finished before the plan
  reset(); const mods = P.modulesFor('romp').slice(0, 12); for (const m of mods) BL.touchModule(m.id, 'read');
  P.build({ start: '2026-12-01', hours: 6, targets: [] }); app.visit('plan');
  const hrs = parseFloat(app.text('#plan-tile-week-value'));
  ok(hrs > 0 && hrs <= 6.05 && P.get().items.filter(x => x.kind === 'module' && P.isDone(x)).length === 12, 'lessons read before the plan are ticked in it and are not hours of the first week (' + hrs + ' h)');
  ok(/12 done before the plan/.test(app.text('#plan-week-2026-11-30')) && /12 done before the plan/.test(P.text()), 'the week says how many were done before');
  ok(/Week of Mon 30 Nov 2026 /.test(P.text()) && !/Week of \w+ \d+ \w+ \(/.test(P.text()), 'every week in the copied text has its year');
  BL.store.set('plan', Object.assign(P.get(), { targets: [{ id: 'z', title: 'Oral', date: '2027-06-14', kind: 'oral' }] }));
  ok(/Targets: Oral Mon 14 Jun 2027\./.test(P.text()), 'and so has every target');
  // removed items
  const gone = P.get().items.filter(x => x.kind === 'module' && !P.isDone(x)).slice(0, 2).map(x => x.id).concat(P.get().items.find(x => x.before).id);
  for (const id of gone) P.removeItem(id);
  P.replan(); ok(gone.every(id => !P.get().items.some(x => x.id === id)), 'an item that was removed stays out when the plan is laid out again');
  app.visit('plan-setup'); ok(/3 items you removed are left out/.test(app.text('#plan-removed')), 'the Set up page says how many');
  app.click('#plan-removed-back'); app.click('#plan-build');
  ok(gone.every(id => P.get().items.some(x => x.id === id)) && !app.$('#plan-removed'), 'and brings them back');
}

// ---------- the .ics file ----------
function parseIcs(txt) {
  const out = { crlf: txt.endsWith('\r\n') && !/[^\r]\n/.test(txt), rawLines: txt.split('\r\n'), events: [], props: {} };
  out.rawLines.pop();
  const lines = [];
  for (const l of out.rawLines) { if (l.startsWith(' ') && lines.length) lines[lines.length - 1] += l.slice(1); else lines.push(l); }
  let ev = null, al = null;
  const unesc = s => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
  for (const l of lines) {
    const i = l.indexOf(':'), key = l.slice(0, i), val = l.slice(i + 1), name = key.split(';')[0];
    if (l === 'BEGIN:VEVENT') { ev = { alarms: [], p: {}, params: {} }; continue; }
    if (l === 'END:VEVENT') { out.events.push(ev); ev = null; continue; }
    if (l === 'BEGIN:VALARM') { al = {}; continue; }
    if (l === 'END:VALARM') { ev.alarms.push(al); al = null; continue; }
    if (al) { al[name] = val; al['params:' + name] = key; continue; }
    if (ev) { ev.p[name] = unesc(val); ev.params[name] = key; continue; }
    out.props[name] = val;
  }
  return out;
}
const bytes = s => Buffer.byteLength(s, 'utf8');
reset(); P.clock = () => NOW;
P.build({ start: '2026-12-01', hours: 6, targets: [{ id: 'g1', title: 'Written exam, part 1; paper A', date: '2027-03-15', kind: 'exam' }] });
P.importSet(text);
P.addItem('Élodie, the "report"; draft\\final, with a long, long, long title that must fold across several lines because it is far longer than seventy-five octets — ünïcödé ✓ ✓ ✓ ✓ ✓', '2026-12-09', 90, true);
const rem = { mode: 'allday', alarmTime: '09:00', alarms: ['day', 'eve', 'week'], scope: 'all' };
let q = P.get(); q.rem = Object.assign({}, q.rem, rem); BL.store.set('plan', q);
const f1 = P.ics({ now: NOW }), a = parseIcs(f1);
ok(a.crlf, 'every line ends in CRLF (no bare LF)');
ok(a.rawLines.every(l => bytes(l) <= 75), 'no physical line is longer than 75 octets (longest ' + Math.max(...a.rawLines.map(bytes)) + ')');
ok(a.rawLines.some(l => l.startsWith(' ')), 'long lines are folded with a leading space');
ok(f1.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && a.props.PRODID && a.props.CALSCALE === 'GREGORIAN', 'calendar header: VERSION, PRODID, CALSCALE');
const openN = P.get().items.filter(x => !P.isDone(x)).length;
ok(a.events.length === openN + 1, 'one event per open item plus the target (' + a.events.length + ' = ' + openN + ' + 1)');
ok(a.events.every(e => /^[0-9]{8}T[0-9]{6}Z$/.test(e.p.DTSTAMP) && e.p.UID && e.p.SUMMARY && /^\d+$/.test(e.p.SEQUENCE)), 'every event has DTSTAMP (UTC), UID, SUMMARY and SEQUENCE');
ok(a.events.every(e => e.params.DTSTART === 'DTSTART;VALUE=DATE' && /^\d{8}$/.test(e.p.DTSTART) && e.p.DTEND > e.p.DTSTART), 'all-day events use DATE values with the next day as the end');
const bigN = P.get().items.filter(x => !P.isDone(x) && (x.big || x.kind === 'mock')).length + 1;
const alarmN = a.events.reduce((s, e) => s + e.alarms.length, 0);
ok(alarmN === 2 * a.events.length + bigN, 'alarms: day and eve for every event, plus a week alarm for the ' + bigN + ' big ones (' + alarmN + ')');
const tg = a.events.find(e => e.p.UID === 'target-g1@beamline-lab');
ok(tg && tg.p.SUMMARY === 'Examination: Written exam, part 1; paper A' && tg.alarms.map(x => x.TRIGGER).sort().join() === '-P6DT15H,-PT15H,PT9H', 'the target has the right title (commas and semicolons survive escaping) and triggers: on the day 09:00, the day before, a week before');
ok(f1.includes('Written exam\\, part 1\\; paper A'), 'commas and semicolons are escaped in the file');
const mine2 = a.events.find(e => e.p.SUMMARY.startsWith('Élodie'));
ok(mine2 && mine2.p.SUMMARY.includes('"report"; draft\\final, with a long') && mine2.p.SUMMARY.length === 120, 'a long title with a backslash and quotes unfolds to the original (own item titles are cut at 120 characters)');
ok(mine2.alarms.length === 3 && mine2.alarms.every(x => x.ACTION === 'DISPLAY' && x.DESCRIPTION && /^-?P/.test(x.TRIGGER)), 'alarms are DISPLAY alarms with a description and a duration trigger');
const uids = a.events.map(e => e.p.UID);
ok(new Set(uids).size === uids.length, 'UIDs are unique');
const f2 = P.ics({ now: NOW + 86400000 }), b = parseIcs(f2);
ok(b.events.map(e => e.p.UID).join() === uids.join(), 'UIDs are identical across exports');
ok(b.events[0].p.DTSTAMP !== a.events[0].p.DTSTAMP, 'DTSTAMP changes with the export time');
// scopes
const sv = parseIcs(P.ics({ scope: 'supervisor', now: NOW }));
ok(sv.events.length === P.get().items.filter(x => x.by === 'supervisor' && !P.isDone(x)).length && sv.events.every(e => /^plan-sv-abc123/.test(e.p.UID)), 'supervisor scope: only the supervisor\'s open items');
const n4 = parseIcs(P.ics({ scope: 'next4', now: NOW }));
const lim = P.addDays(P.today(), 27);
ok(n4.events.length > 0 && n4.events.length < a.events.length && n4.events.every(e => { const d = e.p.DTSTART; const iso = d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6); return iso >= P.today() && iso <= lim; }), 'next four weeks: only items in that window (' + n4.events.length + ')');
// timed blocks
const tm = parseIcs(P.ics({ mode: 'timed', time: '19:00', alarmTime: '08:30', alarms: ['day'], now: NOW }));
ok(tm.events.filter(e => !e.p.UID.startsWith('target-')).every(e => e.params.DTSTART === 'DTSTART' && /^\d{8}T\d{6}$/.test(e.p.DTSTART)) && tm.events.filter(e => e.p.UID.startsWith('target-')).every(e => e.params.DTSTART === 'DTSTART;VALUE=DATE'), 'timed blocks use floating local date-times (no Z, no TZID); targets stay all-day');
const nonT = tm.events.filter(e => !e.p.UID.startsWith('target-'));
ok(nonT.every(e => /^\d{8}T\d{6}$/.test(e.p.DTEND) && e.p.DTEND > e.p.DTSTART), 'timed blocks end after they start');
const sameDay = {}; for (const e of nonT) (sameDay[e.p.DTSTART.slice(0, 8)] = sameDay[e.p.DTSTART.slice(0, 8)] || []).push(e);
const crowded = Object.values(sameDay).find(l => l.length > 1);
if (crowded) { crowded.sort((x, y) => (x.p.DTSTART < y.p.DTSTART ? -1 : 1)); ok(crowded.every((e, i) => i === 0 || e.p.DTSTART >= crowded[i - 1].p.DTEND), 'blocks on the same day do not overlap'); } else ok(true, 'no day has two blocks (skipped)');
const first = nonT[0], startMin = (+first.p.DTSTART.slice(9, 11)) * 60 + +first.p.DTSTART.slice(11, 13);
ok(first.alarms[0].TRIGGER === '-PT' + Math.floor((startMin - 510) / 60) + 'H' + ((startMin - 510) % 60 ? (startMin - 510) % 60 + 'M' : ''), 'a timed block\'s alarm is relative to its start, to fire at the chosen time (' + first.alarms[0].TRIGGER + ')');
ok(P.ics({ alarms: [], now: NOW }).indexOf('VALARM') < 0, 'no alarms when none are chosen');
// fold / escape unit checks
ok(P.fold('X:' + 'é'.repeat(60)).split('\r\n').every(l => bytes(l) <= 75), 'fold never splits a multi-byte character or exceeds 75 octets');
ok(P.fold('X:' + 'a'.repeat(73)) === 'X:' + 'a'.repeat(73) && P.fold('X:' + 'a'.repeat(74)).split('\r\n').length === 2, 'a 75-octet line stays whole; 76 folds');
ok(P.esc('a,b;c\\d\ne') === 'a\\,b\\;c\\\\d\\ne', 'escape handles comma, semicolon, backslash and newline');

// ---------- due soon ----------
reset(); P.clock = () => NOW;
BL.store.set('plan', { items: [
  { id: 'a', kind: 'custom', title: 'Overdue one', due: '2026-11-28', minutes: 30, by: 'me' }, { id: 'b', kind: 'custom', title: 'Tomorrow', due: '2026-12-02', minutes: 30, by: 'me', link: '' },
  { id: 'c', kind: 'module', ref: 'photons', title: 'Read: Photon interactions', due: '2026-12-08', minutes: 30, by: 'plan', link: 'module-photons' }, { id: 'd', kind: 'custom', title: 'Later', due: '2026-12-09', minutes: 30, by: 'me' },
  { id: 'e', kind: 'custom', title: 'Done and dusted', due: '2026-12-02', minutes: 30, by: 'me', done: true }] });
const d7 = P.dueSoon(7);
ok(d7.map(x => x.id).join() === 'a,b,c', 'dueSoon(7): overdue, tomorrow and day 7 are in, later and done are out (' + d7.map(x => x.id) + ')');
ok(d7[0].overdue === true && d7[0].daysLeft === -3 && d7[1].daysLeft === 1 && d7[2].link === '#module-photons', 'dueSoon reports overdue, days left and the link');
ok(P.dueSoon(0).map(x => x.id).join() === 'a' && P.dueSoon(1).map(x => x.id).join() === 'a,b' && P.dueSoon(30).length === 4, 'dueSoon(0), (1) and (30) count correctly');
BL.touchModule('photons', 'read');
ok(P.dueSoon(7).map(x => x.id).join() === 'a,b', 'a module read in the program drops out of dueSoon');
BL.store.reset(); ok(P.dueSoon(7).length === 0, 'dueSoon works with nothing saved');

// ---------- the page ----------
for (const role of ['romp', 'dimp', 'hp']) {
  BL.store.reset(); BL.store.set('role', role); P.clock = () => NOW;
  app.visit('plan');
  ok(!!app.$('#plan-page') && !!app.$('#plan-honest') && /cannot send email/.test(app.text('#plan-honest')), role + ': the page opens and says plainly that the calendar sends the reminders');
  ok(!!app.$('#plan-tile-due') && !!app.$('#plan-tabs') && !!app.$('#plan-soon'), role + ': tiles, tabs and the due-soon panel are there');
  ok(!!app.$('#plan-strip').hidden && !!app.$('#plan-soon').hidden && !!app.$('#plan-start-setup'), role + ': an empty plan shows its one button, no zeros and no empty list');
  app.visit('plan-setup');
  ok(!!app.$('#plan-pathway') && app.$('#plan-pathway').value === role, role + ': the pathway defaults to the chosen role');
  app.input('#plan-start', '2026-12-07'); app.input('#plan-hours', '5');
  app.input('#plan-target-new-title', 'Written examination'); app.input('#plan-target-new-date', '2027-04-20'); app.click('#plan-target-add');
  ok(P.get().targets.length === 1 && P.get().targets[0].date === '2027-04-20', role + ': a target is added');
  app.click('#plan-build');
  ok(!!app.$('#plan-build-result') && P.get().items.length > 5 && P.get().hours === 5, role + ': Build my plan makes the plan (' + P.get().items.length + ' items)');
  app.click('#plan-days-' + 6);
  app.visit('plan');
  { const near = app.$$('.plan-week').length, all = app.$('#plan-weeks'); ok(near >= 1 && near <= 5 && !!all, role + ': the weeks near today show first (' + near + '), with a button for the rest'); if (all) app.click('#plan-weeks');
    ok(!!app.$('#plan-weeks') && /near today/.test(app.$('#plan-weeks').textContent), role + ': and a press shows every week'); }
  ok(!!app.$('#plan-timeline') && app.$$('.plan-week').length > 5, role + ': the timeline shows weeks (' + app.$$('.plan-week').length + ')');
  const first = P.get().items.find(x => x.link);
  ok(!!app.$('#plan-item-' + first.id) && app.$('#plan-link-' + first.id).getAttribute('href') === '#' + first.link, role + ': an item shows with its link');
}
BL.store.reset(); BL.store.set('role', 'romp'); P.clock = () => NOW;
P.build({ start: '2026-12-01', hours: 6, targets: [{ id: 'g1', title: 'Exam', date: '2027-02-15', kind: 'exam' }] });
app.visit('plan');
{ const order = () => app.$$('#plan-page section').map(s => s.id).filter(i => i === 'plan-list' || i === 'plan-soon' || i === 'plan-addbox').join();
  ok(order() === 'plan-list,plan-soon,plan-addbox' && !app.$('#plan-strip').hidden, 'a built plan comes before what is due and the form (' + order() + ')');
  const n = P.dueSoon(7).length, more = app.$('#plan-soon-more');
  ok(n > 5 && app.$$('#plan-soon-list li').length === 5 && !!more, 'the first five of ' + n + ' due items show');
  ok(!app.$$('#plan-soon-list .chip.good').length, 'nothing that is still to do carries a tick');
  if (more) app.click('#plan-soon-more');
  ok(app.$$('#plan-soon-list li').length === n && !app.$('#plan-soon-more'), 'a press shows the rest');
  ok(/Mon 15 Feb 2027/.test(app.text('#plan-tile-next')), 'a target of another year shows its year (' + app.text('#plan-tile-next') + ')');
  app.visit('plan-month');
  ok(order() === 'plan-list,plan-soon,plan-addbox' && !!app.$('#plan-month-grid'), 'the month comes first at its own address');
  app.visit('plan'); }
const it0 = P.get().items.find(x => x.kind === 'review');
app.click('#plan-done-' + it0.id);
ok(P.get().items.find(x => x.id === it0.id).done === true, 'ticking the box marks the item done');
app.input('#plan-due-' + it0.id, '2026-12-30');
ok(P.get().items.find(x => x.id === it0.id).due === '2026-12-30', 'editing the date in the timeline moves the item');
// typed in the box itself: a browser sends "change" at each part that makes a whole date
{ const itT = P.get().items.find(x => x.due > '2026-12-07' && !P.isDone(x)), id = '#plan-due-' + itT.id, dueOf = () => P.get().items.find(x => x.id === itT.id).due, was = dueOf(), box = app.$(id), other = app.$('#plan-replan');
  box.focus(); app.input(id, '2026-12-01');
  ok(dueOf() === was && app.$(id) === box, 'a date is not taken while it is typed, and the row stays as it is');
  app.input(id, '2026-12-15'); app.fire(id, 'keydown', { key: 'Enter' });
  ok(dueOf() === '2026-12-15' && app.document.activeElement === app.$(id), 'Enter takes it, and the focus stays on the date');
  app.input(id, '2026-12-16'); other.focus(); const b1 = app.$(id); app.fire('body', 'pointerdown'); app.fire(id, 'blur'); await app.sleep(5);
  ok(dueOf() === '2026-12-16' && app.$(id) === b1, 'leaving the box takes it; the list waits while a button is pressed');
  app.fire('body', 'pointerup'); await app.sleep(5);
  ok(app.$(id) !== b1 && /16 Dec/.test(app.text('#plan-when-' + itT.id)), 'and is built again after the press');
  app.$(id).focus(); app.input(id, '0002-12-20'); const b2 = app.$(id); app.$('#plan-add').focus(); app.fire(id, 'blur'); await app.sleep(5);
  ok(dueOf() === '2026-12-16' && b2.value === '2026-12-16' && !P.setDue(itT.id, '0002-12-20') && !P.addItem('x', '0002-12-20'), 'a year half typed is not a date: the earlier date stays');
  app.$(id).focus(); app.input(id, '2027-06-17'); app.fire(id, 'keydown', { key: 'Enter' });
  ok(!app.$(id) && app.document.activeElement === app.$('#plan-list-title'), 'an item that moves to a week that is not shown hands the focus to the heading of the list');
  P.setDue(itT.id, '2026-12-16'); app.visit('plan');
  app.$(id).focus(); app.input(id, '2026-12-17'); app.visit('home'); ok(dueOf() === '2026-12-17', 'a date still in the box is taken when the page is left');
  app.visit('plan'); }
app.input('#plan-add-title', 'Ask supervisor about the audit'); app.input('#plan-add-due', '2026-12-18'); app.click('#plan-add');
ok(P.get().items.some(x => x.title === 'Ask supervisor about the audit' && x.by === 'me'), 'the add form adds an item of the trainee\'s own');
app.click('#plan-view-month');
ok(!!app.$('#plan-month-grid') && !!app.$('#plan-day-' + P.today()) && app.$$('.plan-cell').length >= 28, 'the month view draws the days');
app.click('#plan-month-next');
ok(/January 2027/.test(app.text('#plan-month-name')), 'the month view moves on');
app.click('#plan-replan');
ok(P.get().start === P.today(), 'Re-plan from today starts the plan today');
app.visit('plan-remind');
ok(!!app.$('#plan-ics') && !!app.$('#plan-howto-google') && !!app.$('#plan-howto-apple') && !!app.$('#plan-howto-outlook') && !!app.$('#plan-tz'), 'the reminders tab has the file button, three how-to cards and the time-zone note');
ok(/Google Calendar/.test(app.text('#plan-howto-google')) && /iPhone/.test(app.text('#plan-howto-apple')) && /Outlook/.test(app.text('#plan-howto-outlook')), 'the how-to cards name their calendars');
app.click('#plan-rem-mode-timed');
ok(P.get().rem.mode === 'timed', 'the calendar entry style is saved');
let saved = null; const realSave = BL.save; BL.save = async (name, data, mime) => { saved = { name, data, mime }; return true; };
const rev0 = P.get().rev;
app.click('#plan-ics'); await app.sleep(5);
ok(saved && saved.name === 'beamline-lab-study-plan.ics' && saved.mime === 'text/calendar' && saved.data.indexOf('BEGIN:VCALENDAR') === 0 && P.get().rev === rev0 + 1, 'the button saves the .ics through BL.save and bumps the version');
BL.save = realSave;
app.visit('plan-supervisor');
ok(!!app.$('#plan-sv-help') && !!app.$('#plan-sv-add') && !!app.$('#plan-sv-export'), 'the supervisor tab opens');
app.input('#plan-sv-name', 'Rotation 1'); app.input('#plan-sv-due', '2027-01-10'); app.click('#plan-sv-add');
ok(P.get().sv.items.length === 1 && P.get().sv.title === 'Rotation 1', 'a supervisor adds an item from the program\'s content');
app.input('#plan-sv-kind', 'custom'); app.input('#plan-sv-text', 'Bring your linac QA log'); app.input('#plan-sv-due', '2027-01-12'); app.click('#plan-sv-add');
ok(P.get().sv.items.length === 2 && P.get().sv.items[1].kind === 'custom', 'and a free-text item');
let out = null; BL.save = async (name, data) => { out = { name, data }; return true; };
app.click('#plan-sv-export'); await app.sleep(5);
const exported = out && JSON.parse(out.data);
ok(exported && exported.format === 'beamline-lab-plan' && exported.items.length === 2 && /\.json$/.test(out.name), 'the supervisor saves a plan file');
BL.save = realSave;
BL.store.reset(); BL.store.set('role', 'romp');
app.visit('plan');
app.input('#plan-import-text', out.data); app.click('#plan-import-go');
ok(P.get().items.filter(x => x.by === 'supervisor').length === 2 && /Imported/.test(app.text('#plan-import-result')) && P.get().sets.length === 1, 'a trainee imports the file on the Plan tab');
ok(app.$$('.chip.accent').some(c => /Set by supervisor/.test(c.textContent)), 'imported items are marked as set by the supervisor on screen');
app.click('#plan-set-remove-' + exported.id);
ok(P.get().items.length === 0 && P.get().sets.length === 0, 'removing the set takes its items away');
ok(app.errors.filter(e => e.file === 'view:plan' || String(e.error && e.error.stack).indexOf('mods/plan.js') >= 0 || /^$/.test(String(e.error && e.error.stack))).length === 0, 'no errors raised by the plan pages');

// the tabs write their address in place; a fresh view of each part has one of each id and none that is an address
// a tab writes its address with history.replaceState (BL.link), which this harness leaves empty: here it moves the hash, with no event, as a browser does
app.window.history.replaceState = (s, t, u) => { if (u && String(u).charAt(0) === '#') app.window.location._hash = String(u); };
app.visit('plan'); app.click('#plan-tabs-setup');
ok(app.window.location.hash === '#plan-setup' && !!app.$('#plan-start'), 'a tab writes its address (' + app.window.location.hash + ')');
for (const r of ['plan', 'plan-month', 'plan-setup', 'plan-remind', 'plan-supervisor']) {
  app.visit(r);
  const ids = app.$$('#view [id]').map(e => e.id), dup = ids.filter((x, i) => ids.indexOf(x) !== i), rt = ids.filter(x => /^plan(-(plan|month|setup|remind|supervisor))?$/.test(x));
  ok(!dup.length && !rt.length && app.$$('#view h1').length === 1 && app.text('#plan-page-title') === 'Study plan', '#' + r + ': one of each id, none equal to an address, one h1 (' + dup.concat(rt).join() + ')');
}

console.log('\n' + (checks - fails) + ' of ' + checks + ' checks passed' + (fails ? ', ' + fails + ' FAILED' : ''));
process.exit(fails ? 1 : 0);
