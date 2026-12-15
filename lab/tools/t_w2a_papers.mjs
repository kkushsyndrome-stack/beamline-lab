// Tests for the papers of the diagnostic imaging and health physics pathways (wave 2a, Q item 2), on the real bank.
//   node tools/t_w2a_papers.mjs
// Unlike tools/t_quiz.mjs this keeps the bank the program loads. The set of questions each paper can use is worked out here, from
// BL.CURRICULA_PLAN and the curriculum data, without the program's own grouping code, and compared with what the program does.
import { boot } from './dom.mjs';

const app = boot({ mods: 'all', content: 'all', quiet: true });
if (app.errors.length) { for (const e of app.errors) console.log('LOAD FAILED', e.file, String((e.error && e.error.stack) || e.error).split('\n').slice(0, 3).join(' | ')); process.exit(1); }
const BL = app.BL, Q = BL.quiz, C = BL.CURRICULA, P = BL.CURRICULA_PLAN;
let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL  ' + msg); } };
const say = s => console.log(s);
const rng = seed => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const $ = s => app.$(s);

const ix = Q.index();
ok(ix.all.length > 2000 && ix.wp.length === 325, 'the real bank is loaded (' + ix.all.length + ' items, ' + ix.wp.length + ' worked problems)');

// ---------- the pool of each pathway, and what the old papers did with it ----------
const pathPool = role => ix.all.filter(q => BL.syllabus.topicServes(q.t, role));
const wr = a => a.filter(q => Q.kindOf(q) !== 'mcq'), mc = a => a.filter(q => Q.kindOf(q) === 'mcq');
const share = (n, d) => n + ' of ' + d;
const POOL = { romp: pathPool('romp'), dimp: pathPool('dimp'), hp: pathPool('hp') };
{
  const r = POOL.romp;
  ok(wr(r).length === 356 && wr(r).filter(q => Q.kaGroup(q) !== null).length === 263, 'radiation oncology: 263 of 356 written and worked items in an ACPSEM Key Area, unchanged (' + share(wr(r).filter(q => Q.kaGroup(q) !== null).length, wr(r).length) + ')');
  ok(mc(r).length === 901 && mc(r).filter(q => Q.abr1Group(q)).length === 901, 'radiation oncology: 901 of 901 multiple choice items in an ABR Part 1 group, unchanged');
  ok(mc(r).filter(q => Q.abr2Group(q)).length === 793, 'radiation oncology: 793 in an ABR Part 2 group, unchanged');
  for (const role of ['dimp', 'hp']) {
    const p = POOL[role];
    say('before, ' + role + ': ' + share(wr(p).filter(q => Q.kaGroup(q) !== null).length, wr(p).length) + ' written and worked items in a (radiation oncology) Key Area; ' + share(mc(p).filter(q => Q.abr1Group(q)).length, mc(p).length) + ' multiple choice items in an ABR Part 1 group');
  }
}

// ---------- the sets each paper can use, worked out independently ----------
// modules that list a topic (a module with no topics lists its own id), and the plan items of one curriculum for a topic
const modsOf = {};
for (const m of BL.MODULES) for (const t of (Array.isArray(m.topics) && m.topics.length ? m.topics : [m.id])) (modsOf[t] = modsOf[t] || []).push(m.id);
const planIds = (q, cur) => { const s = new Set(); for (const id of modsOf[q.t] || []) for (const x of (P[id] && P[id][cur]) || []) s.add(x); return Array.from(s); };
const los = {};      // curriculum -> id -> { area, topic, exam, spec }
for (const cur of ['dimp_teap', 'dimp_abr', 'hp_abhp']) { los[cur] = {}; for (const a of C[cur].areas) for (const t of a.topics || []) for (const l of t.los || []) los[cur][l.id] = { area: a.id, topic: t.id, exam: l.exam, spec: l.spec }; }
// the Stage C lists, as printed in the framework on 8 December (exams.written): DR and NM
const STAGE_C = {
  DR: { topics: ['4.2', '4.6', '5.1', '6.1', '6.3', '9.1', '9.2', '9.5'], los: ['8.1.2', '9.4.1'], not: ['6.1.2'] },
  NM: { topics: ['4.2', '5.1', '6.1', '6.3', '8.2', '9.1', '9.2', '9.5', '10.1', '10.4'], los: ['8.1.3'], not: ['6.1.2'] },
};
const inStageC = (spec, id) => { const L = los.dimp_teap[id], S = STAGE_C[spec], other = spec === 'DR' ? 'NM' : 'DR'; if (!L || L.spec === other || S.not.indexOf(id) >= 0) return false; return S.topics.indexOf(id.split('.').slice(0, 2).join('.')) >= 0 || S.los.indexOf(id) >= 0; };
const SETS = {
  'dimp-a': { kind: 'mcq', role: 'dimp', has: q => planIds(q, 'dimp_teap').some(id => los.dimp_teap[id] && los.dimp_teap[id].exam === true) },
  'dimp-abr2': { kind: 'mcq', role: 'dimp', has: q => planIds(q, 'dimp_abr').some(id => /^M\d\./.test(id)) },
  'dimp-dr': { kind: 'written', role: 'dimp', has: q => planIds(q, 'dimp_teap').some(id => inStageC('DR', id)) },
  'dimp-nm': { kind: 'written', role: 'dimp', has: q => planIds(q, 'dimp_teap').some(id => inStageC('NM', id)) },
  'dimp-oral': { kind: 'oral', role: 'dimp', has: q => planIds(q, 'dimp_abr').some(id => /^Q\d\./.test(id)) },
  'hp-1': { kind: 'mcq', role: 'hp', has: q => planIds(q, 'hp_abhp').some(id => /^ABHP:([1-5]\.|RN$)/.test(id)) },
  'hp-2': { kind: 'written', role: 'hp', has: q => planIds(q, 'hp_abhp').some(id => /^ABHP:([1-5]\.|RN$)/.test(id)) },
};

// ---------- 1. which papers exist ----------
const defs = {};
for (const role of ['romp', 'dimp', 'hp']) defs[role] = Q.pathwayPapers(role);
ok(Array.isArray(defs.dimp) && Array.isArray(defs.hp) && Array.isArray(defs.romp), 'the program lists the papers of each pathway');
ok(defs.dimp.map(d => d.id).sort().join() === ['dimp-a', 'dimp-abr2', 'dimp-dr', 'dimp-nm', 'dimp-oral'].sort().join(), 'diagnostic imaging has Stage A, Stage C (radiography and nuclear medicine), ABR Part 2 and oral papers: ' + defs.dimp.map(d => d.id).join(' '));
ok(defs.hp.map(d => d.id).sort().join() === ['hp-1', 'hp-2'].join(), 'health physics has a Part I-style block and a Part II-style written paper: ' + defs.hp.map(d => d.id).join(' '));
ok(defs.romp.length === 0, 'radiation oncology keeps its three existing papers and gets no new definition');
ok(defs.dimp.every(d => d.role === 'dimp' && /\S/.test(d.title)) && defs.hp.every(d => d.role === 'hp' && /\S/.test(d.title)), 'every paper names its pathway and has a title');

// ---------- 2. every paper builds, with items in every group it names ----------
const RO_LABELS = ['Key Area 2 Radiation safety and protection', 'Key Area 3 Dosimetry', 'Key Area 4 Linear accelerator-based treatment', 'Key Area 5 MV external beam treatment planning', 'Key Area 6 Superficial and orthovoltage therapy', 'Key Area 7 Imaging for radiation oncology', 'Key Area 9 Brachytherapy'];
const all = [].concat(defs.dimp, defs.hp);
for (const d of all) {
  const pool = POOL[d.role].filter(q => (d.kind === 'mcq') === (Q.kindOf(q) === 'mcq'));
  ok(d.groups.length >= 2, d.id + ': names ' + d.groups.length + ' groups (' + d.groups.map(g => g.name).join('; ') + ')');
  ok(d.groups.every(g => /\S/.test(g.name) && !RO_LABELS.some(l => g.name === l)), d.id + ': group names come from its own curriculum, not from radiation oncology Key Areas');
  const b = Q.buildPathwayPaper(d, pool, { marks: d.kind === 'mcq' ? 60 : 100, rng: rng(11) });
  const got = new Set(b.items.map(q => d.group(q)));
  ok(b.items.length > 0 && b.items.every(q => d.group(q) !== null && d.group(q) !== undefined), d.id + ': builds ' + b.items.length + ' items, every one in a group');
  ok(d.groups.every(g => got.has(g.key)), d.id + ': has items in every group it names (' + got.size + ' of ' + d.groups.length + ')');
  ok(new Set(b.items.map(q => q.id)).size === b.items.length, d.id + ': no item is repeated');
  if (d.kind !== 'oral') ok(d.kind === 'mcq' ? b.items.length === 60 : (b.marks <= 100 && b.marks >= 96), d.id + ': the size is as asked (' + (d.kind === 'mcq' ? b.items.length + ' questions' : b.marks + ' marks') + ')');
  for (const q of b.items) if (d.kind === 'mcq' ? Q.kindOf(q) !== 'mcq' : Q.kindOf(q) === 'mcq') { ok(false, d.id + ': wrong kind of item ' + q.id); break; }
  // a paper is built from the same group function the results page uses
  ok(typeof d.groupName(b.items[0] && d.group(b.items[0])) === 'string', d.id + ': every group has a name');
}
// weights: health physics follows the domain percentages the data prints (25, 20, 20, 20, 15)
{
  const d = defs.hp.find(x => x.id === 'hp-1'), pool = mc(POOL.hp);
  ok(JSON.stringify(d.groups.map(g => Math.round(100 * g.w))) === '[25,20,20,20,15]', 'hp-1: domain weights are the printed percentages (' + d.groups.map(g => Math.round(100 * g.w)) + ')');
  const b = Q.buildPathwayPaper(d, pool, { marks: 40, rng: rng(5) }), n = {};
  for (const q of b.items) n[d.group(q)] = (n[d.group(q)] || 0) + 1;
  ok(d.groups.every(g => Math.abs((n[g.key] || 0) - 40 * g.w) <= 1), 'hp-1: a 40-question block follows the weights within one question (' + d.groups.map(g => n[g.key] || 0) + ')');
  const w = defs.hp.find(x => x.id === 'hp-2'), bw = Q.buildPathwayPaper(w, wr(POOL.hp), { marks: 100, rng: rng(6) }), m = {};
  for (const q of bw.items) m[w.group(q)] = (m[w.group(q)] || 0) + Q.marksOf(q);
  ok(w.groups.every(g => Math.abs((m[g.key] || 0) - 100 * g.w) <= 12), 'hp-2: marks follow the weights within a question or two (' + w.groups.map(g => m[g.key] || 0) + ')');
}
// the oral takes two prompts from each of its five categories
{
  const d = defs.dimp.find(x => x.id === 'dimp-oral'), o = Q.buildPathwayPaper(d, wr(POOL.dimp), { rng: rng(3) }), n = {};
  for (const q of o.items) n[d.group(q)] = (n[d.group(q)] || 0) + 1;
  ok(o.items.length === 10 && d.groups.length === 5 && d.groups.every(g => n[g.key] === 2), 'dimp-oral: ten prompts, two from each of five categories (' + d.groups.map(g => n[g.key] || 0) + ')');
}

// ---------- 3. coverage: the set worked out independently equals what falls in a group ----------
const AFTER = {};
for (const d of all) {
  const spec = SETS[d.id], pool = POOL[d.role].filter(q => (d.kind === 'mcq') === (Q.kindOf(q) === 'mcq')), want = pool.filter(spec.has), got = pool.filter(q => d.group(q) !== null && d.group(q) !== undefined);
  const wantIds = new Set(want.map(q => q.id)), gotIds = new Set(got.map(q => q.id));
  const missing = want.filter(q => !gotIds.has(q.id)).length, extra = got.filter(q => !wantIds.has(q.id)).length;
  ok(want.length > 20, d.id + ': the independent set is not trivial (' + want.length + ')');
  ok(missing === 0 && extra === 0, d.id + ': ' + share(got.length, pool.length) + ' in a group; the independent set is ' + share(want.length, pool.length) + ' (' + missing + ' missing, ' + extra + ' extra)');
  AFTER[d.id] = share(got.length, pool.length);
}
for (const role of ['dimp', 'hp']) say('after, ' + role + ': ' + defs[role].map(d => d.id + ' ' + AFTER[d.id]).join('; '));

// the Stage C lists are read from the framework's own text
{
  const t = C.dimp_teap.exams.written;
  ok(/DR:/.test(t) && /NM:/.test(t), 'the framework text names a DR list and an NM list');
  const dr = defs.dimp.find(x => x.id === 'dimp-dr'), nm = defs.dimp.find(x => x.id === 'dimp-nm');
  ok(JSON.stringify(dr.groups.map(g => g.key)) !== JSON.stringify(nm.groups.map(g => g.key)) || dr.groups.length > 0, 'the radiography and nuclear medicine lists give their own groups (' + dr.groups.length + ' and ' + nm.groups.length + ')');
  ok(nm.groups.some(g => /10/.test(g.key)) && !dr.groups.some(g => /10/.test(g.key)), 'Key Area 10 is on the nuclear medicine list only (the radiography list says it is not applicable)');
  ok(!defs.dimp.some(d => /stage b/i.test(d.title)), 'no Stage B paper: the framework does not print its written scope');
}

// ---------- 4. the menu: which papers show ----------
const BOXES = ['quiz-paper-1', 'quiz-paper-2', 'quiz-paper-3', 'quiz-paper-d1', 'quiz-paper-d2', 'quiz-paper-d3', 'quiz-paper-h1', 'quiz-paper-h2'];
const boxes = () => BOXES.filter(id => $('#' + id));
BL.store.set('quizOpts', {}); BL.store.set('quizOff', []);
app.visit('questions');
ok(JSON.stringify(boxes()) === JSON.stringify(['quiz-paper-1', 'quiz-paper-2', 'quiz-paper-3', 'quiz-paper-d1', 'quiz-paper-d2', 'quiz-paper-d3', 'quiz-paper-h1', 'quiz-paper-h2']), 'with no pathway chosen every paper shows: ' + boxes().join(' '));
BL.setRole('dimp', false); app.visit('questions');
ok(JSON.stringify(boxes()) === JSON.stringify(['quiz-paper-d1', 'quiz-paper-d2', 'quiz-paper-d3']), 'pathway diagnostic imaging: only its papers show: ' + boxes().join(' '));
ok(!$('#go-paper-acpsem') && !$('#go-oral-abr') && !!$('#go-paper-dimp-a') && !!$('#go-paper-dimp-dr') && !!$('#go-paper-dimp-nm') && !!$('#go-paper-dimp-abr2') && !!$('#go-oral-dimp'), 'the radiation oncology buttons are gone and the diagnostic imaging ones are there');
BL.setRole('hp', false); app.visit('questions');
ok(JSON.stringify(boxes()) === JSON.stringify(['quiz-paper-h1', 'quiz-paper-h2']), 'pathway health physics: only its papers show: ' + boxes().join(' '));
BL.setRole('romp', false); app.visit('questions');
ok(JSON.stringify(boxes()) === JSON.stringify(['quiz-paper-1', 'quiz-paper-2', 'quiz-paper-3']), 'pathway radiation oncology: its three papers show, as before: ' + boxes().join(' '));
BL.setRole('dimp', true); app.visit('questions');
ok(boxes().length === 8, 'with "show everything" on, all papers show (' + boxes().length + ')');
ok(/own choices|own mapping|this program/i.test(app.text('#quiz-papers')) && /not official/i.test(app.text('#quiz-papers')), 'the menu says the lengths, timings and mapping are the program’s own and that these are not official papers');

// ---------- 5. a paper runs from the menu to the results ----------
async function runPaper(role, buttonId, label, hasNum) {
  BL.setRole(role, false); app.visit('questions');
  app.click('#' + buttonId);
  const n = Q.lastItems.length;
  ok(n > 5, label + ': starts with ' + n + ' items');
  if (Q.lastItems.every(q => Q.kindOf(q) === 'mcq')) {
    for (let i = 0; i < n; i++) { app.click('#opt-' + (i % 4)); if (!$('#paper-next').disabled) app.click('#paper-next'); }
    app.click('#paper-hand'); if (!$('#exam-score')) app.click('#paper-hand');
  } else if (buttonId.indexOf('oral') >= 0) {
    for (let i = 0; i < n; i++) { app.click('#oral-show'); app.click('#pt-0'); app.click('#oral-next'); }
  } else {
    for (let i = 0; i < n; i++) { app.input('#exam-text', 'answer ' + i); if (!$('#paper-next').disabled) app.click('#paper-next'); }
    app.click('#paper-hand');
    const boxesOn = app.$$('input[type=checkbox]').filter(b => /^mk-/.test(b.id)); for (const b of boxesOn.slice(0, 8)) b.click();
    app.click('#exam-finish');
  }
  ok(!!$('#exam-score'), label + ': reaches the results page (' + ($('#exam-score') && $('#exam-score').textContent) + ')');
  ok(!!$('#exam-by-group'), label + ': the results break the marks down by the paper’s own groups');
  const txt = app.text('#exam-by-group');
  ok(!RO_LABELS.some(l => txt.indexOf(l) >= 0), label + ': the group table names no radiation oncology Key Area');
  ok(/official/.test(app.text('.pg-sub')), label + ': the result says it is not an official paper');
  return txt;
}
await runPaper('dimp', 'go-paper-dimp-a', 'diagnostic imaging Stage A-style block');
await runPaper('dimp', 'go-paper-dimp-abr2', 'diagnostic imaging ABR Part 2-style block');
const tDr = await runPaper('dimp', 'go-paper-dimp-dr', 'diagnostic imaging Stage C-style paper, radiography list');
ok(/Key Area \d/.test(tDr), 'the Stage C results name Key Areas of the diagnostic imaging framework (' + tDr.slice(0, 80) + ')');
await runPaper('dimp', 'go-paper-dimp-nm', 'diagnostic imaging Stage C-style paper, nuclear medicine list');
await runPaper('dimp', 'go-oral-dimp', 'diagnostic imaging ABR DMP-style oral');
await runPaper('hp', 'go-paper-hp-1', 'health physics Part I-style block');
const tHp = await runPaper('hp', 'go-paper-hp-2', 'health physics Part II-style written paper');
ok(/Domain \d/.test(tHp), 'the Part II-style results name the ABHP domains (' + tHp.slice(0, 80) + ')');
ok(Q.rec().papers.some(p => p.kind === 'dimp-a') && Q.rec().papers.some(p => p.kind === 'hp-2'), 'the papers are kept in the history');

// ---------- 6. an oral that cannot fill its categories is short, and is not topped up from outside them ----------
{
  const d = defs.dimp.find(x => x.id === 'dimp-oral'), inCat = wr(POOL.dimp).filter(q => d.group(q) !== null);
  const o = Q.buildPathwayPaper(d, wr(POOL.dimp), { rng: rng(2) });
  ok(o.items.length === 10 && o.short === 0 && o.items.every(q => d.group(q) !== null), 'dimp-oral: a full pool gives ten prompts, all in a category');
  const few = Q.buildPathwayPaper(d, inCat.slice(0, 6).concat(wr(POOL.dimp).filter(q => d.group(q) === null).slice(0, 20)), { rng: rng(2) });
  ok(few.items.length === 6 && few.short === 4 && few.items.every(q => d.group(q) !== null), 'dimp-oral: six prompts in categories plus twenty outside them gives six prompts and is four short (' + few.items.length + ', short ' + few.short + ')');
  const byTopic = {}; for (const q of inCat) byTopic[q.t] = (byTopic[q.t] || 0) + 1;
  const t = Object.keys(byTopic).find(k => byTopic[k] >= 1 && byTopic[k] < 10), off = Array.from(ix.byTopic.keys()).filter(k => k !== t);
  BL.store.set('quizOff', off); BL.setRole('dimp', false); app.visit('questions'); app.click('#go-oral-dimp');
  ok(Q.lastItems.length === byTopic[t] && Q.lastItems.every(q => d.group(q) !== null), 'dimp-oral from the menu with one topic ticked: only its ' + byTopic[t] + ' prompts in a category (' + Q.lastItems.length + ')');
  ok(!!$('#oral-short') && /short/i.test(app.text('#oral-short')), 'dimp-oral: the page says the oral is short (' + ($('#oral-short') && app.text('#oral-short')) + ')');
  BL.store.set('quizOff', []);
}

say('\n' + checks + ' checks, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
