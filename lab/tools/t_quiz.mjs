// Tests for the examination trainer (src/quiz.js) and the calculation drills (src/drills.js).
//   node tools/t_quiz.mjs
// Loads the whole program, replaces the bank by a synthetic one of 2,000 mixed items (and a few unknown topics), then checks the
// pure parts against hand-worked cases and runs every mode of the menu from start to finish.
import { boot } from './dom.mjs';

const app = boot({ mods: 'all', content: 'all', quiet: true });
if (app.errors.length) { for (const e of app.errors) console.log('LOAD FAILED', e.file, String((e.error && e.error.stack) || e.error).split('\n').slice(0, 3).join(' | ')); process.exit(1); }
const BL = app.BL, Q = BL.quiz;
let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL  ' + msg); } };
const near = (a, b, rel, msg) => ok(Math.abs(a - b) <= Math.max(Math.abs(b) * rel, 1e-12), msg + ' (got ' + a + ', want ' + b + ')');
const say = s => console.log(s);

// ---------- a synthetic bank of 2,000 items ----------
// Topics: the 36 older keys, some syllabus-module keys, two test modules, and keys nobody knows.
const OLD = ['atomic', 'photon', 'charged', 'quantities', 'cavity', 'refdos', 'linac', 'xbeam', 'ebeam', 'proton', 'mrl', 'shield', 'mc', 'detectors', 'smallfield', 'machines', 'planning', 'algorithms', 'imrt', 'igrt', 'srs', 'special', 'brachy', 'ct', 'mri', 'nucmed', 'kv', 'protection', 'qa', 'commissioning', 'safety', 'radbio', 'stats', 'informatics', 'professional', 'clinical'];
BL.addModule({ id: 'tstmoda', area: 'dosimetry', title: 'Test module A', blurb: 'x', topics: ['tstone'], lo: ['3.1.1', '3.1.2'] });
BL.addModule({ id: 'tstmodb', area: 'planning', title: 'Test module B', blurb: 'x', topics: ['tsttwo', 'tstthree'], lo: ['5.1.1', '9.1.2'] });
BL.addModule({ id: 'tstmodc', area: 'qa', title: 'Test module C (no learning outcome)', blurb: 'x', topics: ['tstfour'], lo: [] });
const NEWKEYS = ['tstone', 'tsttwo', 'tstthree', 'tstfour', 'brachysources', 'fractionation', 'roomshielding', 'statistics', 'zzunknown', 'zzother'];
const TOPS = OLD.concat(NEWKEYS);
const synth = [];
let seq = 0;
for (let k = 0; k < 2000; k++) {
  const t = TOPS[k % TOPS.length], kind = k % 5 === 0 ? 'sa' : k % 5 === 1 ? 'wp' : 'mcq', id = 'sy-' + (kind === 'mcq' ? '' : kind === 'sa' ? 'w' : 'p') + String(++seq).padStart(4, '0');
  if (kind === 'mcq') synth.push({ id, t, lv: 1 + (k % 3), q: 'Synthetic multiple-choice stem number ' + k + ' about <b>topic ' + t + '</b> with the word inverse', o: ['<i>alpha</i> ' + k, 'beta ' + k, 'gamma ' + k, 'delta ' + k], a: k % 4, x: 'Because the key is option ' + (k % 4) + ' in this synthetic item.' });
  else if (kind === 'sa') { const m = 3 + (k % 6); synth.push({ id, t, kind: 'sa', marks: m, q: 'Synthetic written question ' + k + ': explain the effect of distance on a beam.', points: Array.from({ length: m }, (_, i) => 'Marking point ' + (i + 1) + ' for item ' + k), x: 'Model answer for synthetic item ' + k + '.' }); }
  else { const m = 4 + (k % 7), ans = k % 3 === 0 ? 'About three sentences, no number' : (10 + (k % 90)) + '.4 cm'; synth.push({ id, t, kind: 'wp', marks: m, q: 'Synthetic worked problem ' + k + ' with all the data given in the stem.', steps: Array.from({ length: 3 + (k % 4) }, (_, i) => 'Step ' + (i + 1) + ' of the working for item ' + k), ans, x: 'Note for item ' + k + '.' }); }
}
synth.push({ id: 'bad-001', t: 'atomic', q: 'a malformed item with no options at all' });          // must be ignored, not break anything
BL.BANK = synth;
const good = synth.filter(q => q.id !== 'bad-001');

// ---------- 1. topics: names and areas, lazily, with Other for the unknown ----------
{
  Q.resolve();
  const T = k => Q.topicInfo(k);
  ok(BL.TOPICS.length >= 36, 'the older topic keys are registered through BL.addTopic (' + BL.TOPICS.length + ')');
  ok(BL.TOPICS.every(t => Array.isArray(t) && t.length === 3), 'every BL.TOPICS entry is [key, name, area]');
  const want = { atomic: 'physics', photon: 'physics', charged: 'physics', mc: 'physics', quantities: 'dosimetry', cavity: 'dosimetry', refdos: 'dosimetry', detectors: 'dosimetry', smallfield: 'dosimetry', linac: 'machines', machines: 'machines',
    xbeam: 'beams', ebeam: 'beams', planning: 'planning', algorithms: 'planning', imrt: 'delivery', igrt: 'delivery', srs: 'delivery', special: 'delivery', brachy: 'brachy', ct: 'imaging', mri: 'imaging', nucmed: 'imaging', kv: 'kv',
    proton: 'particles', mrl: 'particles', shield: 'protection', protection: 'protection', qa: 'qa', commissioning: 'qa', safety: 'qa', radbio: 'radbio', stats: 'professional', informatics: 'professional', professional: 'professional', clinical: 'professional' };
  let bad = 0; for (const k of Object.keys(want)) if (!(T(k).area === want[k] || BL.MODULES.some(m => (m.topics || []).includes(k)))) bad++;
  ok(bad === 0, 'the 36 older keys keep their areas unless a loaded module claims them (' + bad + ' wrong)');
  ok(T('tstone').name === 'Test module A' && T('tstone').area === 'dosimetry', 'a topic takes the title and area of the module that lists it');
  ok(T('tsttwo').area === 'planning' && T('tstthree').area === 'planning', 'a module with two topics gives both its area');
  ok(T('zzunknown').area === 'other' && T('nothingatall').area === 'other', 'an unknown topic is shown under Other');
  ok(BL.TOPICS.some(t => t[0] === 'zzunknown' && t[2] === 'other'), 'an unknown bank topic is registered under Other');
  ok(Q.areaList().some(a => a[0] === 'other'), 'Other is among the areas');
  ok(JSON.stringify(T('tstone').ka) === '[3]' && JSON.stringify(T('tsttwo').ka) === '[5,9]', 'Key Areas come from the first digit of the module’s lo ids (' + T('tstone').ka + ' and ' + T('tsttwo').ka + ')');
  ok(JSON.stringify(T('tstfour').ka) === '[]', 'a module with no learning outcomes has no Key Area');
  ok(Q.index().all.length === 2000 && Q.index().bad === 1, 'the index holds the 2,000 valid items and skips the malformed one');
  say('topics ok: ' + BL.TOPICS.length + ' registered');
}

// ---------- 2. numeric acceptance at the tolerance edge ----------
{
  const C = (a, i) => Q.numericCheck(a, i);
  ok(C('100 cGy', '102').ok && C('100 cGy', '98').ok, '100: 102 and 98 are inside 2%');
  ok(!C('100 cGy', '102.01').ok && !C('100 cGy', '97.99').ok, '100: 102.01 and 97.99 are outside');
  ok(C('0.52 Gy', '0.5304').ok && !C('0.52 Gy', '0.531').ok, '0.52: the edge is 2% = 0.0104');
  ok(C('0.52 Gy', '0.51').ok, '0.52: one unit of the last quoted digit is accepted (0.51)');
  ok(C('12 cm', '13').ok && !C('12 cm', '13.01').ok, '12: the last quoted digit (1) is wider than 2% (0.24)');
  ok(C('3.2 × 10<sup>-4</sup> Gy', '3.3e-4').ok && !C('3.2 × 10<sup>-4</sup> Gy', '3.31e-4').ok, '3.2 × 10^-4: tolerance is one unit of the last digit, 1e-5');
  ok(C('3.2 × 10<sup>-4</sup> Gy', '3.3 x 10^-4').ok, 'typed 3.3 x 10^-4 is understood');
  ok(Math.abs(Q.leadingNumber('3.2 × 10<sup>−3</sup>').value - 3.2e-3) < 1e-15, 'a unicode minus in an exponent is understood');
  const near = (s, v, u) => { const a = Q.leadingNumber(s, true); return !!a && Math.abs(a.value - v) <= 1e-12 * Math.abs(v) && Math.abs(a.unit - u) <= 1e-9 * u; };
  ok(near('4.781 × 10⁷', 4.781e7, 1e4) && near('1.0 × 10⁻³', 1e-3, 1e-4) && near('2.9 · 10^4', 2.9e4, 1e3), 'raised digits and a middle dot in a power of ten are understood');
  ok(near('15 625', 15625, 1) && near('197\u00a0760 mAs', 197760, 1) && near('-1 234 567.5', -1234567.5, 0.1), 'a space between thousands is understood');
  ok(near('12 5', 12, 1) && near('1 2345', 1, 1) && near('0.5 100', 0.5, 0.1), 'a space that does not divide thousands ends the number');
  ok(Q.entryName({ label: '(a)', of: 'dose rate at 2 m' }) === 'Answer (a): dose rate at 2 m' && Q.entryName({ label: '', of: 'half-value layer' }) === 'Half-value layer' && Q.entryName({ label: '(b)' }) === 'Answer (b)' && Q.entryName({ label: '' }) === 'Final answer', 'an answer box says which quantity it is for');
  ok(Q.entryName({ label: 'CTDIw', of: 'weighted CTDI' }) === 'Weighted CTDI' && Q.entryName({ label: 'slice thickness' }) === 'Slice thickness' && Q.entryName({ label: 'T1 after contrast' }) === 'T1 after contrast' && Q.entryName({ label: '(c) expected number' }) === 'Answer (c): expected number', 'a label that is a name already is not doubled');
  ok(C('−5.0 cm', '-5.1').ok && !C('−5.0 cm', '-5.2').ok, 'negative answers: -5.0 accepts -5.1, not -5.2');
  ok(C('≈ 5 Gy', '5').ok, 'an approximately sign before the number is allowed');
  ok(C('1,250 MU', '1250').ok && C('1,250 MU', '1,250').ok, 'thousands separators are understood');
  ok(C('3.5 cm', '3,5').ok, 'a decimal comma is understood in what is typed');
  ok(C('3.5 cm', 'abc').valid === false, 'a non-number typed is reported as not valid');
  ok(C('The dose is 5 Gy', '5') === null && C('about 5', '5') === null && C('', '5') === null, 'an answer that does not begin with a number gets no numeric check');
  ok(C('5 fractions of 2 Gy', '5').ok, 'only the first number counts');
  say('numeric answers ok');
}

// ---------- 3. the spaced-repetition schedule ----------
{
  const now = 1.7e12, D = 86400000, S = Q.srsNext;
  ok(JSON.stringify(Q.SRS_DAYS) === '[0,1,3,7,16,35]', 'the schedule is 0, 1, 3, 7, 16, 35 days');
  ok(S(null, 2, now) === null, 'a right answer to an item not in the schedule adds nothing');
  let e = S(null, 0, now);
  ok(e.box === 0 && e.due === now, 'a wrong answer puts a new item in box 0, due at once');
  const days = [1, 3, 7, 16, 35];
  for (let b = 0; b < 5; b++) { e = S(e, 2, now); ok(e.box === b + 1 && e.due === now + days[b] * D, 'right answer moves box ' + b + ' to ' + (b + 1) + ', due in ' + days[b] + ' days'); }
  e = S(e, 2, now); ok(e.done === true && e.due === null, 'a right answer from box 5 retires the item');
  e = S({ box: 3, due: now, n: 4 }, 0, now); ok(e.box === 0 && e.due === now, 'a wrong answer from box 3 sends the item back to box 0');
  e = S({ box: 3, due: now, n: 4 }, 1, now); ok(e.box === 3 && e.due === now + 7 * D, 'a partly right answer keeps the box and waits its interval');
  e = S(null, 1, now); ok(e.box === 0 && e.due === now + D, 'a partly right new item is due in a day');
  e = S({ box: 5, done: true, due: null }, 0, now); ok(e.box === 0 && !e.done, 'a retired item that is later wrong comes back');
  // through the record
  BL.store.set('quiz', { seen: {}, sa: {}, calc: {} });
  const q = good.find(x => x.kind !== 'sa' && x.kind !== 'wp'), q2 = good.filter(x => !x.kind)[1];
  Q.record(q, 0);
  ok(Q.dueItems().some(x => x.id === q.id), 'a wrong answer puts the item in the due list');
  ok(BL.quizDue() >= 1, 'BL.quizDue() counts it');
  Q.record(q, 2);
  ok(!Q.dueItems().some(x => x.id === q.id), 'after a right answer it is no longer due today');
  ok(Q.dueItems(Date.now() + 2 * D).some(x => x.id === q.id), 'but it is due two days later');
  ok(!Q.dueItems(Date.now() + 0.5 * D).some(x => x.id === q.id) || new Date(Date.now() + 0.5 * D).getDate() !== new Date().getDate(), 'and not half a day later, on the same day');
  const r = Q.rec(); ok(r.seen[q.id].n === 2 && r.seen[q.id].ok === 1 && r.srs[q.id].box === 1, 'the record counts both attempts and holds box 1');
  Q.record(q2, 2); ok(!Q.rec().srs[q2.id], 'a first right answer leaves no schedule entry');
  say('spaced repetition ok');
}

// ---------- 4. paper builders ----------
{
  const rng = (seed => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const pool = good.filter(q => q.kind === 'sa' || q.kind === 'wp');
  for (const target of [30, 60, 100]) {
    const b = Q.buildPaper(pool, { marks: target, group: Q.kaGroup, rng: rng(7 + target) });
    const ids = b.items.map(q => q.id), sum = b.items.reduce((a, q) => a + Q.marksOf(q), 0);
    ok(sum === b.marks && sum <= target && sum >= target - 2, 'paper of ' + target + ' marks totals ' + sum);
    ok(new Set(ids).size === ids.length, 'no item is repeated in the ' + target + '-mark paper');
    ok(b.items.every(q => Q.kaGroup(q) !== null), 'every item is from a Key Area the written examinations cover');
    const kas = new Set(b.items.map(q => Q.kaGroup(q)));
    ok(kas.size >= (target >= 60 ? 4 : 3), 'the ' + target + '-mark paper spreads over ' + kas.size + ' Key Areas');
    const order = b.items.map(q => Q.kaGroup(q)); ok(order.every((v, i) => i === 0 || order[i - 1] <= v), 'items are listed in Key Area order');
  }
  const b1 = Q.buildPaper(pool, { marks: 60, group: Q.kaGroup, rng: rng(5) }), b2 = Q.buildPaper(pool, { marks: 60, group: Q.kaGroup, rng: rng(5) });
  ok(b1.items.map(q => q.id).join() === b2.items.map(q => q.id).join(), 'the same random seed gives the same paper');
  const only = pool.filter(q => q.t === 'shield'), b3 = Q.buildPaper(only, { marks: 60, group: Q.kaGroup, rng: rng(3) });
  ok(b3.items.length > 0 && b3.items.every(q => q.t === 'shield') && b3.marks <= 60, 'a paper built from one topic uses only that topic and respects the target (' + b3.marks + ' marks)');
  const tiny = Q.buildPaper(only.slice(0, 2), { marks: 100, group: Q.kaGroup, rng: rng(1) });
  ok(tiny.items.length === 2, 'a pool smaller than the target gives what there is, without repeats');
  ok(Q.buildPaper(good.filter(q => q.t === 'tstfour'), { marks: 30, group: Q.kaGroup }).items.length === 0, 'items with no Key Area never enter the written paper');
  const mc = good.filter(q => !q.kind), blk = Q.buildPaper(mc, { marks: 40, group: Q.abr1Group, markOf: () => 1, rng: rng(11) });
  ok(blk.items.length === 40 && new Set(blk.items.map(q => q.id)).size === 40, 'a 40-question block has 40 different questions');
  const areas = new Set(blk.items.map(q => Q.abr1Group(q))); ok(areas.size >= 5, 'a Part 1-style block covers ' + areas.size + ' content areas');
  const blk2 = Q.buildPaper(mc, { marks: 60, group: Q.abr2Group, markOf: () => 1, rng: rng(12) });
  ok(blk2.items.length === 60 && new Set(blk2.items.map(q => Q.abr2Group(q))).size === 5, 'a Part 2-style block of 60 covers all five content areas');
  // oral quotas
  const wr = good.filter(q => q.kind), oa = Q.buildOral(wr, 'acpsem', rng(9)), ids = oa.items.map(q => q.id);
  ok(oa.items.length === 10 && new Set(ids).size === 10 && oa.short === 0, 'the ACPSEM-style oral has ten different prompts');
  const cnt = k => oa.items.slice(0, 8).filter(q => Q.topicInfo(q.t).ka.includes(k)).length; ok([2, 3, 4, 5].every(k => cnt(k) >= 2), 'two prompts from each of Key Areas 2, 3, 4 and 5 are in the first eight');
  const ob = Q.buildOral(wr, 'abr', rng(9)); ok(ob.items.length === 10 && ['O1', 'O2', 'O3', 'O4', 'O5'].every(g => ob.items.filter(q => Q.abrOGroup(q) === g).length === 2), 'the ABR-style oral has two prompts from each of five categories');
  say('paper builders ok');
}

// ---------- 5. statistics, old records, export, search ----------
{
  BL.store.set('quiz', { seen: { [good.find(q => !q.kind).id]: { n: 2, ok: 1, last: 0, t: Date.now() - 5 * 86400000, flag: true } }, sa: { [good.find(q => q.kind === 'sa').id]: { score: 1, marks: 3, t: Date.now() } }, calc: { decay: { n: 3, ok: 2 } } });
  const st = BL.quizStats();
  ok(st.total === 2000 && st.tried === 2 && st.right === 0 && st.attempts === 3, 'an old record (no wp, srs or papers) loads: tried ' + st.tried + ', attempts ' + st.attempts);
  ok(st.due === 2, 'an old wrong answer and an old poor written mark are both due (' + st.due + ')');
  ok(st.flagged === 1 && st.calc.decay.n === 3, 'the old flag and the drill record are read');
  ok(st.topics['neverheardofit'].total === 0 && st.topics.atomic.total > 0, 'a topic nobody registered has a zero record, as the syllabus page expects');
  ok(Object.keys(st.topics).includes('tstone') && Object.keys(st.topics).includes('zzunknown'), 'the per-topic record covers module topics and unknown bank topics');
  const total = Object.keys(st.topics).reduce((a, k) => a + st.topics[k].total, 0); ok(total === 2000, 'topic totals add up to the bank (' + total + ')');
  Q.record(good.find(q => !q.kind), 2); ok(Q.rec().seen[good.find(q => !q.kind).id].n === 3, 'an old record can be added to');
  const d = Q.dashboard();
  ok(d.areas.length >= 10 && d.areas.some(a => a.key === 'other'), 'the dashboard lists the areas, with Other (' + d.areas.length + ')');
  ok(d.weakest.length >= 1 && d.weakest[0].acc !== null, 'the weakest topics list begins with a topic that has attempts');
  const txt = Q.exportText(1.78e12);
  ok(/Beamline Lab: question record/.test(txt) && /Bank: 2000 items/.test(txt) && /By topic/.test(txt) && /Flagged items: /.test(txt), 'the export names the bank, the topics and the flagged items');
  ok(!/undefined|NaN/.test(txt), 'the export has no undefined or NaN');
  ok(Q.search('inverse topic atomic').length > 0 && Q.search('inverse topic atomic').every(q => q.t === 'atomic'), 'search finds stems with all the words and ignores tags');
  ok(Q.search('zzzzqqq').length === 0 && Q.search('a').length === 0, 'search returns nothing for no match or a one-letter query');
  say('statistics and records ok');
}

// ---------- 6. every mode starts and finishes ----------
const $ = s => app.$(s), $$ = s => app.$$(s);
const saidQ = []; const realAnnQ = BL.ui.announceResults; BL.ui.announceResults = t => { saidQ.push(t); if (realAnnQ) realAnnQ.call(BL.ui, t); };
function answerCurrent() {
  if ($('#wp-all') && !$('#wp-all').hidden) { const n = $('#wp-answer'); if (n) { app.input('#wp-answer', '10.4'); app.click('#wp-check'); } app.click('#wp-next'); app.click('#wp-all'); app.click('#wp-got'); }
  else if ($('#written-mark') && !$('#written-mark').hidden) { app.click('#written-mark'); app.click('#pt-0'); app.click('#written-done'); }
  // a multiple-choice question: choose an option, then Check (rapid fire answers on the click itself)
  else if ($('#opt-0') && $('#opt-0').getAttribute('aria-disabled') !== 'true') { app.click('#opt-' + (Math.floor(Math.random() * 4))); if ($('#quiz-check') && !$('#quiz-check').hidden) app.click('#quiz-check'); }
}
// Next waits for the answer: out of sight for a multiple-choice question, aria-disabled for the two that are marked by the trainee
const waiting = b => b.hidden || b.getAttribute('aria-disabled') === 'true';
// a self-mark that waits or has been used says so with aria-disabled and never carries the native attribute, which would drop the focus
const off = s => { if ($(s).disabled) { ok(false, s + ' is never natively disabled'); } return $(s).getAttribute('aria-disabled') === 'true'; };
function runSession(label, max) {
  let steps = 0, n = 0;
  while (steps++ < (max || 400)) {
    const nx = $('#quiz-next');
    if (!nx) break;
    if (waiting(nx)) { app.click('#quiz-next'); ok($('#quiz-next') === nx && waiting(nx), label + ': Next does not pass an unanswered question'); answerCurrent(); } else { app.click('#quiz-next'); n++; }
  }
  ok(!!$('#quiz-score'), label + ': reaches the results page after ' + n + ' items');
  return n;
}
app.visit('questions');
ok(!!$('#go-ten') && !!$('#go-paper-acpsem') && !!$('#quiz-search'), 'the menu opens with its controls');
{
  const topicBoxes = app.$$('input[type=checkbox]').filter(b => b.id.startsWith('topic-')).length;
  ok(topicBoxes >= 40, 'the menu lists every topic that has items (' + topicBoxes + ' boxes)');
  ok(!!$('#area-other') && !!$('#area-dosimetry'), 'there is an Other group and a select box per area');
  // select area / saved choices
  app.click('#quiz-none'); ok(BL.store.get('quizOff', []).length === 46, 'None switches every topic off and saves it (' + BL.store.get('quizOff', []).length + ')');
  app.click('#area-dosimetry');
  ok($('#topic-cavity').checked && $('#topic-tstone').checked && !$('#topic-xbeam').checked, 'select area ticks every topic in the area and no others');
  app.click('#go-ten');
  ok(Q.lastItems.length === 10 && Q.lastItems.every(q => ['quantities', 'cavity', 'refdos', 'detectors', 'smallfield', 'tstone'].includes(q.t) && !q.kind), 'Quick ten draws only from the ticked area');
  runSession('quick ten');
  app.visit('questions'); ok($('#topic-cavity').checked && !$('#topic-xbeam').checked, 'the ticked topics are remembered when the page is opened again');
  app.click('#quiz-all');
}
{
  app.visit('questions'); app.click('#go-ten'); runSession('quick ten, all topics');
  app.visit('questions'); app.click('#quiz-level [data-v="3"]'); app.click('#go-level');
  ok(Q.lastItems.length === 10 && Q.lastItems.every(q => q.lv === 3), 'By level draws ten questions of level 3');
  runSession('by level');
  app.visit('questions'); app.click('#go-wp'); ok(Q.lastItems.length === 5 && Q.lastItems.every(q => q.kind === 'wp'), 'Worked problems draws five'); runSession('worked problems');
  app.visit('questions'); app.click('#go-written'); ok(Q.lastItems.length === 6 && Q.lastItems.every(q => q.kind === 'sa'), 'Written answers draws six'); runSession('written answers');
  app.visit('questions'); app.click('#go-wrong'); runSession('review of mistakes');
  app.visit('questions'); ok(BL.quizDue() > 0, 'there are items due after the sessions (' + BL.quizDue() + ')');
  app.click('#go-due'); ok(Q.lastItems.length > 0, 'Due today starts'); runSession('due today');
  app.visit('questions-due');
  ok(!!$('#quiz-next') || !!$('#go-due'), 'the route #questions-due starts the review or returns to the menu');
  app.visit('questions'); app.click('#go-flagged'); ok(!$('#quiz-score'), 'Flagged starts');
}
{
  // flag in a session, then find it under Flagged
  app.visit('questions'); app.click('#go-ten'); app.click('#quiz-flag');
  const id = Q.lastItems[0].id; ok(Q.rec().seen[id] && Q.rec().seen[id].flag === true, 'the flag checkbox saves');
  app.click('#quiz-quit'); ok(!!$('#go-ten'), 'Leave returns to the menu');
}
{
  // a worked problem in detail
  const query = 'synthetic worked problem', found = Q.search(query), at = found.slice(0, 40).findIndex(q => q.kind === 'wp' && /cm$/.test(q.ans)), wp = found[at];
  app.visit('questions'); app.input('#quiz-search', query); ok(app.$$('.quiz-hit').length === 40, 'search shows the first 40 matching stems');
  app.click('#search-go-' + at);
  ok($('#quiz-count').textContent.indexOf('marks') > 0, 'a worked problem shows its marks');
  ok(!!$('#wp-answer'), 'a worked problem with a numeric answer offers the number box');
  app.input('#wp-answer', String(Q.leadingNumber(wp.ans).value)); app.click('#wp-check'); ok(/Matches/.test(app.text('#wp-verdict')), 'the right number is accepted');
  app.input('#wp-answer', '999'); app.click('#wp-check'); ok(/Does not match/.test(app.text('#wp-verdict')), 'a wrong number is not accepted');
  const before = app.$$('.step').length; app.click('#wp-next'); ok(app.$$('.step').length === before + 1, '"Show step" reveals one step at a time');
  ok($('#wp-got') === null, 'the self-mark is not offered before the solution is complete');
  app.click('#wp-all'); ok(app.$$('.step').length === wp.steps.length && !!$('#wp-got'), 'the whole solution reveals all ' + wp.steps.length + ' steps and the self-mark');
  const cur = Q.lastItems[0];
  app.click('#wp-part'); ok(Q.rec().wp[cur.id].part === 1 && Q.rec().srs[cur.id], 'self-marking "partly" is recorded and scheduled');
}
{
  // timed papers
  for (const [id, label] of [['#go-paper-abr1', 'ABR Part 1-style'], ['#go-paper-abr2', 'ABR Part 2-style'], ['#go-paper', 'mixed block']]) {
    app.visit('questions'); app.click(id);
    const n = Q.lastItems.length; ok(n === 40 || n > 30, label + ' block starts with ' + n + ' questions');
    ok(/^\d+:\d\d$/.test($('#paper-clock').textContent), label + ': the clock is shown');
    let answered = 0;
    for (let i = 0; i < n; i++) { if (i % 3 !== 2) { app.click('#opt-' + (i % 4)); answered++; } if (!$('#paper-next').disabled) app.click('#paper-next'); }
    ok(!$('#explain') && app.$$('.opt.right').length === 0, label + ': no feedback is shown during the block');
    app.click('#paper-hand'); ok(!$('#exam-score'), label + ': handing in with blanks asks first'); app.click('#paper-hand');
    ok(!!$('#exam-score'), label + ': results page');
    ok(/of \d+ questions \(\d+%\)/.test($('#exam-score').textContent) && app.$$('table.tbl').length >= 3, label + ': the breakdown by content area, topic and level is shown');
  }
  ok(Q.rec().papers.length >= 3, 'each block is kept in the paper history (' + Q.rec().papers.length + ')');
  // the time runs out on its own
  app.visit('questions'); Q.tickMs = 4; Q.tickStep = 100000; app.click('#go-paper-abr1');
  const gotEnd = await app.until(() => $('#exam-score'), 30000); Q.tickMs = 1000; Q.tickStep = 1;
  ok(gotEnd && /time up/.test(app.text('.quiz-head')), 'when the time runs out the block is handed in');
}
{
  // the ACPSEM-style written paper
  app.visit('questions'); app.click('#quiz-marks [data-v="60"]'); app.click('#go-paper-acpsem');
  const n = Q.lastItems.length, tot = Q.lastItems.reduce((a, q) => a + Q.marksOf(q), 0);
  ok(tot <= 60 && tot >= 58 && n > 5, 'the written paper has ' + n + ' questions and ' + tot + ' marks for a 60-mark target');
  ok(new Set(Q.lastItems.map(q => q.id)).size === n && Q.lastItems.every(q => q.kind), 'no repeats; written and worked items only');
  for (let i = 0; i < n; i++) { app.input('#exam-text', 'my answer ' + i); if ($('#exam-num')) app.input('#exam-num', '12.4'); if (!$('#paper-next').disabled) app.click('#paper-next'); }
  app.click('#paper-hand');
  ok(!!$('#exam-total') && /^0 \/ \d+$/.test($('#exam-total').textContent), 'after handing in, the paper is marked by ticking');
  const boxes = app.$$('input[type=checkbox]').filter(b => /^mk-/.test(b.id)); ok(boxes.length > n, 'every question lists its marking points or steps (' + boxes.length + ')');
  for (const b of boxes.slice(0, 12)) b.click();
  const m = /^(\d+) \/ (\d+)$/.exec($('#exam-total').textContent); ok(m && +m[1] > 0 && +m[2] === tot, 'the mark total adds up from the ticks: ' + $('#exam-total').textContent);
  app.click('#exam-finish');
  ok(!!$('#exam-score') && /marks/.test($('#exam-score').textContent), 'written paper: results with a mark total (' + $('#exam-score').textContent + ')');
  ok(app.$$('table.tbl').length >= 2, 'written paper: breakdown by Key Area and topic');
  ok(Q.rec().papers.some(p => p.kind === 'acpsem'), 'written paper: kept in the history');
  // the clock ends a written paper too
  app.visit('questions'); Q.tickMs = 4; Q.tickStep = 100000; app.click('#go-paper-acpsem');
  const ended = await app.until(() => $('#exam-total'), 3000); Q.tickMs = 1000; Q.tickStep = 1; ok(ended, 'the written paper goes to marking when the time is up');
}
{
  // orals
  for (const [id, label] of [['#go-oral-acpsem', 'ACPSEM-style oral'], ['#go-oral-abr', 'ABR-style oral']]) {
    app.visit('questions'); app.click(id); const n = Q.lastItems.length;
    ok(n === 10, label + ' has ten prompts');
    ok(/^\d+:\d\d$/.test($('#oral-clock').textContent), label + ': think time is shown');
    ok(!$('#pt-0') || $('#pt-0').parentNode.parentNode.hidden !== false, label + ': marking points are hidden during think time');
    for (let i = 0; i < n; i++) { app.click('#oral-show'); app.click('#pt-0'); app.click('#oral-next'); }
    ok(!!$('#exam-score') && /points/.test($('#exam-score').textContent), label + ': checklist total (' + ($('#exam-score') && $('#exam-score').textContent) + ')');
  }
}
{
  // dashboard, export, routes
  app.visit('questions'); app.click('#go-dash'); ok(app.$$('table.tbl').length >= 3, 'the dashboard shows its tables');
  ok(!!$('#quiz-again'), 'the dashboard has a way back');
  const first = app.$$('button').find(b => b.id.startsWith('dash-go-')); first.click(); ok(!!$('#quiz-next'), 'Practise on the dashboard starts that topic');
  app.visit('questions'); app.click('#go-export'); ok($('#quiz-export-text').value.indexOf('Beamline Lab: question record') === 0, 'the export page shows the record as text');
  app.click('#quiz-copy');
  app.visit('questions-dash'); ok(app.$$('table.tbl').length >= 3, 'the route #questions-dash opens the dashboard');
  app.visit('questions-brachysources'); ok(/Question 1 of 10/.test($('#quiz-count').textContent), 'the route #questions-<topic> starts ten questions on that topic');
  ok(Q.lastItems.every(q => q.t === 'brachysources'), '... all from that topic');
  app.visit('questions-zzunknown'); ok(!!$('#quiz-next'), 'a topic nobody has heard of still starts');
  app.visit('questions-nosuchtopic'); ok(!!$('#go-ten'), 'a topic with no questions opens the menu');
  app.visit('questions'); app.click('#go-calc'); ok(!!$('#drill-answer'), 'Calculation drills start'); app.input('#drill-answer', '1'); app.click('#drill-check'); ok(!!$('#drill-next'), 'a drill shows its working after an answer');
  app.visit('home');
}

{
  // one question by its id, from the whole bank, with the ticks left as they are
  app.visit('questions'); app.click('#quiz-none'); const off = JSON.stringify(BL.store.get('quizOff', [])), one = good.find(q => !q.kind);
  ok(Q.open(one.id) === true && Q.lastItems.length === 1 && Q.lastItems[0].id === one.id && /^Question 1 of 1$/.test(app.text('#quiz-count')), 'BL.quiz.open(id) starts that one question, whatever is ticked');
  ok(JSON.stringify(BL.store.get('quizOff', [])) === off, '... and changes no saved choice');
  ok(Q.open('no-such-question') === false && !!$('#quiz-count'), 'BL.quiz.open gives false for an id it does not know, and leaves the page alone');
  app.visit('questions'); ok(!!$('#quiz-resume') && /One question/.test(app.text('#quiz-resume')), 'a set left by a link is offered again on the hub'); app.click('#go-resume-drop'); ok(!$('#quiz-resume'), 'and can be dropped');
  app.click('#quiz-all'); ok(Q.open('ten') === true && Q.lastItems.length === 10, "BL.quiz.open('ten') starts ten"); app.click('#quiz-quit'); ok(!$('#quiz-resume'), 'Leave ends a practice set for good');
  // a timed paper left part way is kept, with its answers and its clock
  app.click('#go-paper-abr1'); app.click('#opt-1'); app.click('#paper-next'); const clock = app.text('#paper-clock'), stem = $('.q-stem').innerHTML;
  app.visit('home'); app.visit('questions'); ok(/Question 2 of \d+/.test(app.text('#quiz-resume')) && /1 answered/.test(app.text('#quiz-resume')), 'a timed paper left by another route is kept');
  app.click('#go-ten'); app.click('#quiz-quit'); ok(!!$('#quiz-resume'), 'a practice set in between does not drop the paper');
  app.click('#go-resume'); ok($('.q-stem').innerHTML === stem && app.text('#paper-clock') === clock, 'the paper comes back at the same question with the time it had (' + clock + ')');
  app.click('#paper-prev'); ok($('#opt-1').getAttribute('aria-checked') === 'true', '... and its answers'); app.click('#paper-hand'); app.click('#paper-hand'); ok(!!$('#exam-score'), '... and can be handed in');
  app.visit('questions'); ok(!$('#quiz-resume'), 'a paper that is finished is not offered again');
  // another set opened over a running paper keeps the paper; an unknown name leaves it running
  app.click('#go-paper-abr1'); app.click('#opt-1'); const face = app.text('#paper-clock'), first = $('.q-stem').innerHTML; ok(Q.open('no-such-way') === false && !!$('#paper-clock') && Q.active && !!Q.active.hand, 'BL.quiz.open with a name it does not know leaves a running paper alone');
  ok(Q.open(one.id) === true && !$('#paper-clock') && !Q.active, 'BL.quiz.open over a running paper starts the question'); app.click('#quiz-quit');
  ok(/Question 1 of \d+/.test(app.text('#quiz-resume')) && /1 answered/.test(app.text('#quiz-resume')), '... and the paper is offered again on the hub'); ok(!/primary/.test($('#go-ten').className) && /primary/.test($('#go-resume').className), 'with work to go back to, that is the one main button');
  app.click('#go-resume'); ok($('.q-stem').innerHTML === first && $('#opt-1').getAttribute('aria-checked') === 'true' && app.text('#paper-clock') === face, '... at the same question, answer and time'); app.click('#quiz-quit'); app.click('#go-resume-drop'); ok(!$('#quiz-resume') && !!$('#quiz-start').querySelector('.btn.primary'), 'dropped, the first card has the main button again');
  const recNow = BL.store.get('quiz', {}); ok(!$('#go-papers') && !!$('#go-due') && !!$('#go-ten'), 'with something due the review comes first and Quick ten is one of the ways');
  BL.store.set('quiz', { seen: {}, sa: {}, calc: {} }); app.visit('home'); app.visit('questions'); ok(!$('#quiz-start').querySelector('#go-due') && !/primary/.test($('#go-due').className) && !!$('#quiz-start').querySelector('#go-ten') && /primary/.test($('#go-ten').className), 'with nothing due Quick ten is the first card and has the main button');
  // the hub's words follow the ticks, and the timed papers have their card
  ok(app.text('#quiz-ten-from') === 'all topics' && !!$('#go-papers'), 'the quick ten draws from all topics, and Timed papers has a card'); app.click('#quiz-none'); ok(/^the topics you choose/.test(app.text('#quiz-ten-from')), '... with nothing ticked it says where to choose'); app.click('#quiz-all'); ok(app.text('#quiz-ten-from') === 'all topics', '... and all again');
  const hp = !!$('#go-paper-hp-1') || !!$('#go-paper-hp-2'), says = app.text('#quiz-papers'); ok(says.indexOf('in the style of an examination of ' + (hp ? 'the ACPSEM, the ABR or the ABHP' : 'the ACPSEM or the ABR') + ', as its public documents describe it') >= 0, 'the papers name the bodies whose public documents they follow (health physics papers shown: ' + hp + '): ' + says.slice(0, 220));
  app.click('#go-papers'); ok(app.document.activeElement === $('#quiz-papers-h'), 'Choose goes to the timed papers'); BL.store.set('quiz', recNow);
  // the topics as rows, and the ticks with their names
  ok($$('#quiz-topic-list .item').length === 6 && $$('#quiz-topic-list a').every(a => /^#questions-/.test(a.getAttribute('href'))), 'By topic shows six topics as links'); app.click('#quiz-topic-more'); ok($$('#quiz-topic-list .item').length === 46, 'and all of them on request');
  app.input('#quiz-topic-find', 'zzzz'); ok($$('#quiz-topic-list .item').length === 0 && !$('#quiz-topic-none').hidden, 'a word in no topic says so');
  ok($$('#quiz-topics input').every(b => !!b.parentNode.textContent.trim() || !!b.getAttribute('aria-label')), 'every tick box has its name');
}

// ---------- 7. the drills ----------
{
  const ds = BL.DRILLS;
  ok(ds.length >= 55 + 20, 'the 55 older drills are kept and new ones added (' + ds.length + ')');
  ok(new Set(ds.map(d => d.id)).size === ds.length, 'drill ids are unique');
  const real = Math.random;
  let bad = 0, mism = 0, mismList = [];
  const topicsSeen = new Set();
  for (const d of ds) {
    topicsSeen.add(d.t);
    for (let k = 0; k < 150; k++) {
      let p;
      try { p = d.gen(); } catch (e) { bad++; console.log('  drill ' + d.id + ' threw: ' + e.message); break; }
      if (!(isFinite(p.ans)) || typeof p.q !== 'string' || typeof p.x !== 'string' || /NaN|undefined|Infinity/.test(p.q + p.x)) { bad++; console.log('  drill ' + d.id + ' bad output: ' + p.ans + ' ' + p.q.slice(0, 80)); break; }
      // the number printed in bold at the end of the working must be the answer, to the rounding shown
      const bolds = p.x.match(/<b>[^<]*<\/b>/g) || [], last = bolds.length ? bolds[bolds.length - 1].replace(/<\/?b>/g, '') : '', ln = Q.leadingNumber(last);
      if (ln && Math.abs(ln.value - p.ans) > Math.max(Math.abs(p.ans) * 0.012, ln.unit * 0.51)) { mism++; if (mismList.length < 6) mismList.push(d.id + ': ' + p.ans + ' vs ' + last); }
    }
  }
  ok(bad === 0, 'every drill generator runs 150 times with finite answers and clean text');
  ok(mism === 0, 'the answer in the working agrees with the answer checked (' + mism + ' differences ' + mismList.join('; ') + ')');
  ok(['brachysources', 'brachyplanning', 'ldrbrachy', 'fractionation', 'roomshielding', 'ctsim', 'positioning', 'statistics', 'cellradbio', 'shield', 'xbeam'].every(t => topicsSeen.has(t)), 'drills exist for the new areas');
  // hand-worked cases: with Math.random fixed at 0 every R() returns its minimum and every pick() its first choice
  const gen = id => { Math.random = () => 0; try { return ds.find(d => d.id === id).gen(); } finally { Math.random = real; } };
  const H = [['decay', 40.51126], ['meanlife', 7.603003], ['curie', 37], ['transmission', 66.83622], ['hvl', 0.8601442], ['nhvl', 4.321928], ['compton', 0.1900353], ['pairke', 0.978], ['isl', 105.7851], ['eqsq', 6.222222], ['diverge', 5.25], ['wedgemu', 320], ['primary', 159.066], ['e0', 4.194], ['mcn', 16],
    ['bdecay', 18207.07], ['permimp', 82.26824], ['bed', 17.1], ['eqd2', 14.0625], ['bedequiv', 6.801606], ['lqsurv', 0.2018965 * 0 + Math.exp(-(0.15 * 2 + 0.02 * 4))], ['poisson', 10], ['countsneeded', 100]];
  for (const [id, want] of H) near(gen(id).ans, want, 1e-4, 'drill ' + id + ' with the minimum numbers');
  // the newer calculations against numbers worked by hand
  const M = BL.drillMath;
  near(M.bed(30, 2, 10), 72, 1e-12, 'BED of 30 x 2 Gy at alpha/beta 10 is 72 Gy');
  near(M.bed(20, 3, 3), 120, 1e-12, 'BED of 20 x 3 Gy at alpha/beta 3 is 120 Gy');
  near(M.eqd2(20, 3, 3), 72, 1e-12, 'EQD2 of 20 x 3 Gy at alpha/beta 3 is 72 Gy');
  near(M.sameBedDose(72, 5, 10), 8, 1e-12, 'five fractions with the BED of 30 x 2 Gy (alpha/beta 10) need 8 Gy each');
  near(M.survival(0.2, 0.05, 4), Math.exp(-1.6), 1e-12, 'LQ survival at 4 Gy');
  near(M.pointRate(40000, 1.11, 2), 11100, 1e-12, 'point source: 40 000 U, 1.11 cm^-2, 2 cm gives 11 100 cGy/h');
  near(M.dwellSeconds(5, 40000, 1.11, 2), 500 / 11100 * 3600, 1e-12, 'dwell time for 5 Gy at 2 cm is 162.2 s');
  near(M.permanentDose(7, 59.4), 143.969, 1e-5, 'permanent I-125 implant: 7 cGy/h initial gives 144 Gy');
  near(M.decay(1000, 73.8, 73.8), 500, 1e-12, 'one half-life halves the strength');
  near(M.muSad(200, 1, 1, 0.8, 1, 1, 1), 250, 1e-12, 'MU for 200 cGy at TMR 0.8 is 250');
  near(M.muSad(200, 1.02, 0.98, 0.8, 0.85, 0.97, 1.0), 303.3354, 1e-6, 'MU with every factor');
  near(M.muSsd(200, 1, 80, 100, 100, 2), 250, 1e-12, 'SSD MU at the standard SSD with PDD 80% is 250');
  near(M.muSsd(200, 1, 80, 110, 100, 2), 301.4225, 1e-6, 'SSD MU at 110 cm allows for the inverse-square factor');
  near(M.tvlThickness(1e-5, 41, 37), 189, 1e-12, 'five TVLs: 41 + 4 x 37 = 189 cm');
  near(M.tvlThickness(1e-2, 41, 37), 78, 1e-12, 'two TVLs: 41 + 37 = 78 cm');
  near(M.tvlThickness(0.1, 41, 37), 41, 1e-12, 'one TVL is the first TVL');
  near(M.tvlTransmission(78, 41, 37), 1e-2, 1e-12, 'transmission through 78 cm is 1e-2');
  near(M.scatterB(1e-4, 1, 4, 1e-3, 500, 1, 400), 3.2e-3, 1e-12, 'patient-scatter barrier factor');
  near(M.huMu(-300, 0.2), 0.14, 1e-12, 'CT number -300 with mu_w 0.2 gives 0.14 per cm');
  near(M.huRed(-300), 0.7, 1e-12, 'relative electron density at -300 HU is 0.7'); near(M.huRed(1000), 1.5, 1e-12, 'and 1.5 at 1000 HU');
  near(M.vanHerk(2, 3), 7.1, 1e-12, 'margin recipe: 2.5 x 2 + 0.7 x 3 = 7.1 mm');
  near(M.quad(3, 4), 5, 1e-12, 'quadrature of 3 and 4 is 5'); near(M.quad(1, 2, 2), 3, 1e-12, 'quadrature of 1, 2 and 2 is 3');
  near(M.poissonPct(10000), 1, 1e-12, '10 000 counts: 1%'); near(M.countsFor(5), 400, 1e-12, '5% needs 400 counts');
  near(M.netRate(1000, 100, 400, 200), 8, 1e-12, 'net rate 10 - 2 = 8 per second'); near(M.netSd(1000, 100, 400, 200), Math.sqrt(0.11), 1e-12, 'its standard deviation is sqrt(0.11)');
  // extremes of the random draws
  for (const d of ds) { for (const v of [0, 0.9999999]) { Math.random = () => v; try { const p = d.gen(); if (!isFinite(p.ans)) { bad++; console.log('  drill ' + d.id + ' not finite at the extreme ' + v); } } catch (e) { bad++; console.log('  drill ' + d.id + ' threw at the extreme: ' + e.message); } finally { Math.random = real; } } }
  ok(bad === 0, 'every drill is finite at the smallest and largest random numbers');
  say('drills ok: ' + ds.length + ' generators');
}


// ---------- 8. wave 2a: typed numbers, drills, and the time choice ----------
{
  const attr = (sel, a) => { const e = $(sel); return e ? e.getAttribute(a) : undefined; };
  const wrapEl = () => $('.wrap');
  // drills read typed numbers with the same reader as the worked problems
  BL.DRILLS.push({ id: 'tstexp', t: 'zzdrill', gen: () => ({ q: 'A fixed drill for the test.', ans: 3.2e-5, unit: 'Gy', tol: 0.01, x: 'The answer is <b>3.2 × 10<sup>-5</sup> Gy</b>.' }) });
  app.visit('questions');
  BL.drillSession(wrapEl(), ['zzdrill'], () => {});
  app.input('#drill-answer', '3.2 × 10^-5'); app.click('#drill-check');
  ok(/Correct/.test(app.text('.wrap')) && !!$('#drill-next'), 'drills: "3.2 × 10^-5" is read as 3.2e-5, not as 3.2');
  BL.drillSession(wrapEl(), ['zzdrill'], () => {});
  app.input('#drill-answer', '3,2 × 10<sup>-5</sup>'); app.click('#drill-check');
  ok(/Correct/.test(app.text('.wrap')), 'drills: a decimal comma and a superscript exponent are read');
  BL.drillSession(wrapEl(), ['zzdrill'], () => {});
  app.input('#drill-answer', '3.2'); app.click('#drill-check');
  ok(/Not within/.test(app.text('.wrap')), 'drills: a plain 3.2 is no longer taken for 3.2 × 10^-5');
  BL.drillSession(wrapEl(), ['zzdrill'], () => {});
  app.input('#drill-answer', 'abc'); app.click('#drill-check');
  const dm = attr('#drill-answer', 'aria-describedby');
  ok(attr('#drill-answer', 'aria-invalid') === 'true' && dm && !!app.$('#' + dm) && /number/i.test(app.text('#' + dm)) && !$('#drill-next'), 'drills: an unreadable number is reported inline (aria-invalid, aria-describedby) and the drill stays open');
  app.input('#drill-answer', '3.2e-5'); app.click('#drill-check');
  ok(attr('#drill-answer', 'aria-invalid') === null && /Correct/.test(app.text('.wrap')), 'drills: a good entry clears the invalid state');
  BL.DRILLS.pop();
}
// the time choice, on the synthetic bank
{
  BL.store.set('quizOff', []); BL.store.set('quizOpts', {});
  app.visit('questions');
  const vals = ['1', '1.25', '1.5', '0'];
  ok(vals.every(v => !!$('#quiz-timex [data-v="' + v + '"]')), 'time choice: standard, 1.25 times, 1.5 times and untimed are offered beside the paper sizes');
  ok(/Standard/i.test(app.text('#quiz-timex')) && /Untimed/i.test(app.text('#quiz-timex')), 'time choice: the options are labelled');
  const clock = () => app.text('#paper-clock');
  const startWritten = f => { app.visit('questions'); app.click('#quiz-timex [data-v="' + f + '"]'); app.click('#quiz-marks [data-v="60"]'); app.click('#go-paper-acpsem'); };
  app.click('#quiz-timex [data-v="1.25"]');
  ok(BL.store.get('quizOpts', {}).time === 1.25, 'time choice: saved with the other options (quizOpts.time = ' + BL.store.get('quizOpts', {}).time + ')');
  app.visit('questions'); ok($('#quiz-timex [data-v="1.25"]').getAttribute('aria-checked') === 'true', 'time choice: the saved choice is shown again when the page is opened');
  startWritten('1'); ok(clock() === '90:00', 'time choice: standard gives 1.5 minutes a mark (' + clock() + ')');
  startWritten('1.25'); ok(clock() === '113:00', 'time choice: 1.25 times a 60-mark paper is 113 minutes (' + clock() + ')');
  startWritten('1.5'); ok(clock() === '135:00', 'time choice: 1.5 times is 135 minutes (' + clock() + ')');
  app.click('#paper-hand');
  // the result line names the time used
  const lastTime = () => app.text('.pg-sub');
  app.click('#exam-finish');
  ok(/1\.5 times the standard time/.test(lastTime()), 'time choice: the result line says which was used (' + lastTime() + ')');
  // an MCQ block
  app.visit('questions'); app.click('#quiz-timex [data-v="1.25"]'); app.click('#quiz-size [data-v="40"]'); app.click('#go-paper-abr1');
  ok(clock() === '75:00', 'time choice: a 40-question block at 1.25 times is 75 minutes (' + clock() + ')');
  app.click('#paper-hand'); app.click('#paper-hand');
  ok(/1\.25 times the standard time/.test(lastTime()), 'time choice: the block result line says 1.25 times (' + lastTime() + ')');
  // untimed: never ends by itself, and the time taken is still recorded
  app.visit('questions'); app.click('#quiz-timex [data-v="0"]'); app.click('#quiz-size [data-v="20"]'); Q.tickMs = 4; Q.tickStep = 100000;
  app.click('#go-paper-abr1');
  const ticked = await app.until(() => clock() !== '0:00', 5000);
  ok(ticked && !$('#exam-score') && !!$('#paper-hand'), 'time choice: an untimed paper keeps going after a tick that would have ended any timed paper (' + clock() + ')');
  ok(/Time taken/i.test(app.text('.qz-clock')) && /^\d+:\d\d$/.test(clock()) && clock() !== '0:00', 'time choice: an untimed paper shows the time taken so far (' + clock() + ')');
  app.click('#paper-hand'); app.click('#paper-hand'); Q.tickMs = 1000; Q.tickStep = 1;
  ok(/untimed/i.test(lastTime()) && !!$('#qz-e-time'), 'time choice: the untimed result says so and still shows the time used (' + lastTime() + ')');
  const lastPaper = Q.rec().papers[Q.rec().papers.length - 1];
  ok(lastPaper.secs > 0 && lastPaper.tx === 0, 'time choice: the time taken is recorded for an untimed paper (' + lastPaper.secs + ' s)');
  // orals: the think time is stretched, or counts up
  app.visit('questions'); app.click('#quiz-timex [data-v="1.5"]'); app.click('#quiz-think [data-v="60"]'); app.click('#go-oral-abr');
  ok(app.text('#oral-clock') === '1:30', 'time choice: think time of 60 seconds at 1.5 times is 1:30 (' + app.text('#oral-clock') + ')');
  app.visit('questions'); app.click('#quiz-timex [data-v="0"]'); app.click('#go-oral-abr');
  ok(/no time limit/i.test(app.text('#oral-msg')) && !!$('#oral-show'), 'time choice: an untimed oral has no think-time limit');
  app.visit('questions'); app.click('#quiz-timex [data-v="1"]');
}
// worked problems with typed numbers, on a hand-made bank
{
  const stem = 'qqzzhand';
  const wpNum = { id: 'tst-p01', t: 'planning', kind: 'wp', marks: 8, q: stem + ' first: three results are asked for, with all the data given in the stem.', steps: ['Step one of the working for the hand-made item', 'Step two of the working for the hand-made item', 'Step three of the working'],
    ans: '(a) 1.37 mSv h<sup>-1</sup>; (b) 25 µGy; (c) 3.2 × 10<sup>-4</sup> Gy', num: [{ label: '(a)', v: '1.37', unit: 'mSv h<sup>-1</sup>' }, { label: '(b)', v: '25', unit: 'µGy' }, { label: '(c)', v: '3.2 × 10<sup>-4</sup>', unit: 'Gy' }] };
  const wpOld = { id: 'tst-p02', t: 'planning', kind: 'wp', marks: 8, q: stem + ' second: one numeric answer and no num field in the item.', steps: ['Step one of the working for the second item', 'Step two of the working for the second item'], ans: '12.4 cm' };
  const wpNone = { id: 'tst-p03', t: 'planning', kind: 'wp', marks: 8, q: stem + ' third: the answer is in words and says so.', steps: ['Step one of the working for the third item', 'Step two of the working for the third item'], ans: 'Report and disclose', num: [], numNone: 'the answer is words' };
  const keep = BL.BANK; BL.BANK = [wpNum, wpOld, wpNone]; BL.store.set('quiz', { seen: {}, sa: {}, calc: {} }); BL.store.set('quizOff', []);
  const start = id => { app.visit('questions'); app.input('#quiz-search', stem); const at = Q.search(stem).findIndex(q => q.id === id); app.click('#search-go-' + at); };
  const attr = (sel, a) => { const e = $(sel); return e ? e.getAttribute(a) : undefined; };
  start('tst-p01');
  ok(!!$('#wp-num-0') && !!$('#wp-num-1') && !!$('#wp-num-2') && !$('#wp-answer'), 'num: one box per entry, and no single final-answer box');
  ok(/\(a\)/.test(app.text('.quiz-body')) && /mSv h/.test(app.text('.quiz-body')) && /µGy/.test(app.text('.quiz-body')), 'num: each box shows its label and its unit');
  ok(!/[<>]/.test(attr('#wp-num-0', 'aria-label')) && /mSv h/.test(attr('#wp-num-0', 'aria-label')), 'num: the box name uses the unit as plain text (' + attr('#wp-num-0', 'aria-label') + ')');
  ok(/<sup>/.test($('#wp-num-0').parentNode.lastChild.innerHTML || '') && !/<sup>/.test($('#wp-num-0').parentNode.lastChild.textContent || ''), 'num: a unit with markup is shown as formatted text, not as tags');
  ok(attr('#wp-verdict-0', 'role') === 'status' && attr('#wp-verdict-2', 'role') === 'status', 'num: a verdict has role="status"');
  app.click('#wp-all');
  ok(!!$('#wp-got') && off('#wp-got') && !off('#wp-part') && !off('#wp-not'), 'num: "Got it" is unavailable before the numbers are checked; "Partly" and "Not yet" are not');
  app.input('#wp-num-0', '9'); app.input('#wp-num-1', '9'); app.input('#wp-num-2', '9'); app.click('#wp-check');
  ok([0, 1, 2].every(k => /Does not match/.test(app.text('#wp-verdict-' + k))), 'num: three wrong numbers each get their own verdict beside the box');
  ok(off('#wp-got'), 'num: "Got it" stays unavailable while the numbers are wrong');
  app.input('#wp-num-0', '1.37'); app.input('#wp-num-1', '25.5'); app.input('#wp-num-2', '3.0 x 10^-4'); app.click('#wp-check');
  ok(/Matches/.test(app.text('#wp-verdict-0')) && /Matches/.test(app.text('#wp-verdict-1')) && /Does not match/.test(app.text('#wp-verdict-2')), 'num: 1.37 and 25.5 (within 2%) match, 3.0 × 10^-4 (two units out) does not');
  ok(off('#wp-got'), 'num: two of three right is not enough for "Got it"');
  app.input('#wp-num-1', 'abc'); app.click('#wp-check');
  const dm = attr('#wp-num-1', 'aria-describedby');
  ok(attr('#wp-num-1', 'aria-invalid') === 'true' && dm && !!app.$('#' + dm) && /number/i.test(app.text('#' + dm)), 'num: an unreadable number is reported inline (aria-invalid and aria-describedby, with text)');
  ok(off('#wp-got'), 'num: an unreadable number does not unlock "Got it"');
  app.input('#wp-num-1', '25'); app.input('#wp-num-2', '3,3 × 10<sup>-4</sup>'); app.click('#wp-check');
  ok(attr('#wp-num-1', 'aria-invalid') === null && attr('#wp-num-1', 'aria-describedby') === null, 'num: a good entry clears aria-invalid and aria-describedby');
  ok([0, 1, 2].every(k => /Matches/.test(app.text('#wp-verdict-' + k))) && !off('#wp-got'), 'num: with all three right "Got it" is available');
  app.click('#wp-got'); ok(Q.rec().wp['tst-p01'].ok === 1 && Q.rec().srs['tst-p01'] === undefined, 'num: "Got it" records a secure answer');
  ok(off('#wp-got') && off('#wp-part') && off('#wp-not'), 'num: after the mark the three buttons are used up'); app.click('#wp-not'); ok(Q.rec().wp['tst-p01'].ok === 1, 'num: ... and a second press changes nothing');
  // changing a number after the check locks it again until it is checked
  start('tst-p01'); app.click('#wp-all');
  app.input('#wp-num-0', '1.37'); app.input('#wp-num-1', '25'); app.input('#wp-num-2', '3.2e-4'); app.click('#wp-check'); ok(!off('#wp-got'), 'num: right numbers unlock "Got it" (second attempt)');
  app.input('#wp-num-2', '4'); ok(off('#wp-got'), 'num: editing a number locks "Got it" until it is checked again');
  app.click('#wp-part'); ok(Q.rec().wp['tst-p01'].part === 1, 'num: "Partly" is always available and is recorded');
  // an item with no num behaves as today
  start('tst-p02'); ok(!!$('#wp-answer') && !$('#wp-num-0'), 'no num: the single optional number box is kept');
  app.click('#wp-all'); ok(!off('#wp-got'), 'no num: "Got it" needs no check');
  app.input('#wp-answer', 'abc'); app.click('#wp-check');
  ok(attr('#wp-answer', 'aria-invalid') === 'true' && attr('#wp-verdict', 'role') === 'status', 'no num: the one box also reports an unreadable number inline, and its verdict has role="status"');
  start('tst-p03'); ok(!$('#wp-answer') && !$('#wp-num-0'), 'numNone: no number box when the answer is in words');
  app.click('#wp-all'); ok(!off('#wp-got'), 'numNone: "Got it" is available');
  // the timed written paper
  app.visit('questions'); app.click('#quiz-marks [data-v="30"]'); app.click('#go-paper-acpsem');
  const at = Q.lastItems.findIndex(q => q.id === 'tst-p01'), n = Q.lastItems.length;
  ok(at >= 0 && n === 3, 'paper: the hand-made items make a paper (' + n + ' items)');
  for (let j = 0; j < n; j++) { app.click('#nav-' + j); if (Q.lastItems[j].id === 'tst-p01') { ok(!!$('#exam-num-0') && !!$('#exam-num-1') && !!$('#exam-num-2') && !$('#exam-num'), 'paper: one box per entry, with its label and unit'); ok(!/[<>]/.test(attr('#exam-num-0', 'aria-label')), 'paper: the box name uses the unit as plain text (' + attr('#exam-num-0', 'aria-label') + ')'); ok(/<sup>/.test($('#exam-num-0').parentNode.lastChild.innerHTML || '') && !/<sup>/.test($('#exam-num-0').parentNode.lastChild.textContent || ''), 'paper: the unit beside the box is formatted text'); app.input('#exam-num-0', '1.37'); app.input('#exam-num-1', 'xyz'); app.input('#exam-num-2', '3.2 × 10^-4'); const d = attr('#exam-num-1', 'aria-describedby'); ok(attr('#exam-num-1', 'aria-invalid') === 'true' && d && !!app.$('#' + d), 'paper: an unreadable number is reported inline without saying whether numbers are right'); ok(!/match/i.test(app.text('.quiz-body')), 'paper: no verdict is shown during the paper'); app.input('#exam-num-1', '25'); ok(attr('#exam-num-1', 'aria-invalid') === null, 'paper: a good entry clears it'); } }
  app.click('#paper-hand');
  ok(!!$('#mk-nums-' + at), 'paper: the marking phase says how many numbers were right for the question that has them');
  ok(/numbers right: 3 of 3/i.test(app.text('#mk-nums-' + at)), 'paper: "numbers right: 3 of 3" (' + app.text('#mk-nums-' + at) + ')');
  ok([0, 1, 2].every(k => /Matches|match/.test(app.text('#mk-num-' + at + '-' + k))), 'paper: each number has its verdict beside the steps');
  { const row = $('#mk-num-' + at + '-0'); ok(!/<sup>/.test(row.firstChild.textContent) && /<sup>/.test(row.firstChild.innerHTML), 'paper: the "You entered" line shows the unit as formatted text'); }
  app.click('#exam-finish');
  ok(!!$('#exam-numbers') && /3 of 3/.test(app.text('#exam-numbers')), 'paper: the result page says "numbers right" for the question (' + app.text('#exam-numbers') + ')');
  ok(/numbers right: 3 of 3/i.test(app.text('.pg-sub')), 'paper: the result line gives the total of numbers right');
  // finding 3: in a paper or an oral an item with num is recorded as at most "partly" unless every number was right in this attempt
  const tickAll = () => { for (const b of app.$$('input[type=checkbox]')) if (/^mk-/.test(b.id)) b.click(); };
  const runPaper = nums => {
    BL.store.set('quiz', { seen: {}, sa: {}, calc: {} });
    app.visit('questions'); app.click('#quiz-marks [data-v="30"]'); app.click('#go-paper-acpsem');
    const n = Q.lastItems.length;
    for (let j = 0; j < n; j++) { app.click('#nav-' + j); if (nums && Q.lastItems[j].id === 'tst-p01') { app.input('#exam-num-0', '1.37'); app.input('#exam-num-1', '25'); app.input('#exam-num-2', '3.2e-4'); } if (Q.lastItems[j].id === 'tst-p02') app.input('#exam-num', '12.4'); }
    app.click('#paper-hand'); tickAll(); app.click('#exam-finish');
  };
  runPaper(false);
  ok(Q.rec().wp['tst-p01'].ok === 0 && Q.rec().wp['tst-p01'].part === 1 && Q.rec().wp['tst-p01'].last === 1, 'record: a paper with every step ticked but no number right records the item as partly, not secure (' + JSON.stringify(Q.rec().wp['tst-p01']) + ')');
  ok(Q.rec().wp['tst-p02'].last === 2 && Q.rec().wp['tst-p03'].last === 2, 'record: items without num are recorded as before (right)');
  ok(/Numbers right: 0 of 3/.test(app.text('.pg-sub')) && /\d+ of \d+ marks/.test(app.text('#exam-score')) && !/^0 of/.test(app.text('#exam-score')), 'record: the paper score and the numbers line are left alone (' + app.text('#exam-score') + ')');
  runPaper(true);
  ok(Q.rec().wp['tst-p01'].ok === 1 && Q.rec().wp['tst-p01'].last === 2, 'record: with all three numbers right the item is recorded as right');
  BL.store.set('quiz', { seen: {}, sa: {}, calc: {} });
  app.visit('questions'); app.click('#go-oral-abr');
  for (let i = 0, n = Q.lastItems.length; i < n; i++) { app.click('#oral-show'); for (const b of app.$$('input[type=checkbox]')) if (/^pt-/.test(b.id)) b.click(); app.click('#oral-next'); }
  ok(Q.rec().wp['tst-p01'].ok === 0 && Q.rec().wp['tst-p01'].part === 1 && Q.rec().wp['tst-p02'].last === 2, 'record: an oral with every step ticked records an item with num as partly, other items as before (' + JSON.stringify(Q.rec().wp['tst-p01']) + ')');
  BL.BANK = keep;
}

{
  // an older save that listed ticked topics, then an empty bank, then a bank that is not there at all
  BL.store.set('quizOff', undefined); BL.store.set('quizTopics', ['atomic', 'photon']);
  app.visit('questions');
  ok($('#topic-atomic').checked && !$('#topic-charged').checked && $('#topic-tstone').checked, 'an older list of ticked topics is read: the old topics it left out stay off, new topics are on');
  BL.store.set('quizOff', []);
  const keep = BL.BANK;
  for (const empty of [[], undefined, null]) {
    BL.BANK = empty; let threw = null;
    try { app.visit('questions'); app.click('#go-ten'); app.click('#go-paper-acpsem'); app.click('#go-oral-abr'); app.click('#go-wp'); app.click('#go-dash'); app.visit('questions-atomic'); BL.quizStats(); BL.quizDue(); Q.exportText(); } catch (e) { threw = e; }
    ok(!threw, 'an empty or missing bank breaks nothing (' + (threw ? threw.message : 'ok') + ')');
  }
  BL.BANK = keep;
}

// ---------- the rest of the program still opens ----------
{
  const before = app.errors.length;
  for (const r of ['home', 'questions', 'syllabus', 'assignments', 'challenges']) { try { app.visit(r); } catch (e) { ok(false, 'page ' + r + ' threw ' + e.message); } }
  ok(app.errors.length === before, 'other pages that read BL.quizStats still open with the 2,000-item bank');
  const some = BL.MODULES.slice(0, 5); for (const m of some) { try { app.visit('module-' + m.id); } catch (e) { ok(false, 'module page ' + m.id + ' threw ' + e.message); } }
  ok(app.errors.length === before, 'module pages open');
}
ok(saidQ.length > 0 && saidQ.every(t => typeof t === 'string' && t.length > 0 && t.length < 120), 'graded answers were announced through the one status region (' + saidQ.length + ' announcements, e.g. ' + JSON.stringify(saidQ[0]) + ')');
ok(saidQ.some(t => t === 'Correct' || /^Not quite: the answer is [A-E]$/.test(t)), 'a multiple choice answer is announced as Correct or Not quite with the letter');
say('\n' + checks + ' checks, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
