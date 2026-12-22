/* Beamline Lab questions: an examination trainer.
 * Three kinds of item share one bank (BL.BANK): multiple choice, written answers ('sa') and worked problems ('wp').
 * Practice modes give feedback at once; the papers are timed, give none until the end, and are practice in the style
 * of the ACPSEM and ABR examinations, not official papers. Wrong and flagged items come back on a simple schedule.
 * The pure parts (topics, numeric answers, the schedule, paper builders, statistics) are on BL.quiz and are tested
 * in tools/t_quiz.mjs. Saved under the store key 'quiz': { seen, sa, wp, srs, calc, papers }. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const DAY = 86400000;
  const Q = BL.quiz = { rng: Math.random, tickMs: 1000, tickStep: 1, active: null };
  const rnd = () => Q.rng();

  // ---------- topics: names and areas ----------
  // The 36 older keys keep a name and area of their own. At run time a topic takes the title and area of the syllabus
  // module that lists it (BL.MODULES); anything the program does not know is shown under "Other".
  const FALLBACK = [['atomic', 'Atoms, nuclei and decay', 'physics'], ['photon', 'Photon interactions', 'physics'], ['charged', 'Charged-particle interactions', 'physics'],
    ['mc', 'Monte Carlo methods', 'physics'], ['quantities', 'Quantities, kerma and equilibrium', 'dosimetry'], ['cavity', 'Cavity theory and detectors', 'dosimetry'],
    ['refdos', 'Reference dosimetry', 'dosimetry'], ['detectors', 'Detectors and phantoms', 'dosimetry'], ['smallfield', 'Small-field dosimetry', 'dosimetry'],
    ['linac', 'The linear accelerator', 'machines'], ['machines', 'Treatment machines', 'machines'], ['xbeam', 'Photon beams', 'beams'], ['ebeam', 'Electron beams', 'beams'],
    ['planning', 'Treatment planning', 'planning'], ['algorithms', 'Dose calculation algorithms', 'planning'], ['imrt', 'Intensity-modulated radiotherapy', 'delivery'],
    ['igrt', 'Image guidance and motion', 'delivery'], ['srs', 'Stereotactic radiosurgery and SBRT', 'delivery'], ['special', 'Special techniques', 'delivery'],
    ['brachy', 'Brachytherapy', 'brachy'], ['ct', 'CT for radiotherapy', 'imaging'], ['mri', 'MRI for radiotherapy', 'imaging'], ['nucmed', 'Nuclear medicine and PET', 'imaging'],
    ['kv', 'Kilovoltage therapy', 'kv'], ['proton', 'Proton beams', 'particles'], ['mrl', 'Dose in magnetic fields', 'particles'], ['shield', 'Shielding', 'protection'],
    ['protection', 'Radiation protection', 'protection'], ['qa', 'Quality assurance', 'qa'], ['commissioning', 'Commissioning', 'qa'], ['safety', 'Patient safety and incidents', 'qa'],
    ['radbio', 'Radiobiology', 'radbio'], ['stats', 'Statistics', 'professional'], ['informatics', 'Informatics', 'professional'], ['professional', 'Professional practice', 'professional'],
    ['clinical', 'Clinical oncology', 'professional']];
  // Key Areas of the ACPSEM framework that an older topic belongs to, used only when its module is not loaded (from the learning-outcome ids in the notes).
  const KA_FB = { shield: [2], protection: [2], safety: [2], cavity: [3], refdos: [3], detectors: [3], smallfield: [3], linac: [4], machines: [4], commissioning: [4], qa: [4], igrt: [4], ebeam: [4],
    xbeam: [3, 4, 5], planning: [5], algorithms: [5], imrt: [5], srs: [5], special: [5], radbio: [5], kv: [6], ct: [7], mri: [7], brachy: [9] };
  const OWN = new Set();                    // topic entries made here (not by another file), which a module may rename
  for (const t of FALLBACK) if (!BL.TOPICS.some(x => x[0] === t[0])) { BL.addTopic(t[0], t[1], t[2]); OWN.add(BL.TOPICS.find(x => x[0] === t[0])); }
  const titleCase = k => String(k).replace(/^./, c => c.toUpperCase());
  let rsig = '', INFO = {};
  function resolve() {
    const mods = BL.MODULES || [], bank = BL.BANK || [], sig = mods.length + ':' + BL.TOPICS.length + ':' + bank.length;
    if (sig === rsig) return INFO;
    const fm = {};
    for (const m of mods) for (const t of m.topics || []) {
      const e = fm[t] || (fm[t] = { name: m.title, area: m.area, ka: new Set() });
      for (const lo of m.lo || []) { const d = parseInt(String(lo), 10); if (d >= 1 && d <= 10) e.ka.add(d); }
    }
    const areaOk = a => (BL.AREAS || []).some(x => x[0] === a);
    for (const key of Object.keys(fm)) {
      const cur = BL.TOPICS.find(x => x[0] === key);
      if (!cur || OWN.has(cur)) { BL.addTopic(key, fm[key].name || titleCase(key), areaOk(fm[key].area) ? fm[key].area : 'other'); OWN.add(BL.TOPICS.find(x => x[0] === key)); }
    }
    const known = new Set(BL.TOPICS.map(x => x[0]));
    for (const q of bank) if (q && typeof q.t === 'string' && !known.has(q.t)) { known.add(q.t); BL.addTopic(q.t, titleCase(q.t), 'other'); OWN.add(BL.TOPICS.find(x => x[0] === q.t)); }
    INFO = {};
    for (const t of BL.TOPICS) {
      const ka = fm[t[0]] && fm[t[0]].ka.size ? Array.from(fm[t[0]].ka).sort((a, b) => a - b) : (KA_FB[t[0]] || []);
      INFO[t[0]] = { key: t[0], name: t[1], area: areaOk(t[2]) ? t[2] : 'other', ka: ka };
    }
    rsig = mods.length + ':' + BL.TOPICS.length + ':' + bank.length;
    return INFO;
  }
  function topicInfo(key) { resolve(); return INFO[key] || { key: key, name: titleCase(key), area: 'other', ka: [] }; }
  const areaList = () => (BL.AREAS || []).concat([['other', 'Other']]);
  const areaName = k => { const a = areaList().find(x => x[0] === k); return a ? a[1] : 'Other'; };
  Q.topicInfo = topicInfo; Q.areaName = areaName; Q.areaList = areaList; Q.resolve = resolve;

  // ---------- the bank ----------
  const kindOf = q => (q.kind === 'sa' ? 'sa' : q.kind === 'wp' ? 'wp' : 'mcq');
  const KIND = { mcq: 'Multiple choice', sa: 'Written', wp: 'Worked problem' }, LEVEL = ['', 'Recall', 'Understanding', 'Reasoning'];
  const marksOf = q => (kindOf(q) === 'mcq' ? 1 : kindOf(q) === 'sa' ? (q.marks || q.points.length) : (q.marks || Math.max(2, Math.min(10, q.steps.length))));
  function validItem(q) {
    if (!q || typeof q.id !== 'string' || typeof q.q !== 'string' || typeof q.t !== 'string') return false;
    if (q.kind === 'sa') return Array.isArray(q.points) && q.points.length > 0;
    if (q.kind === 'wp') return Array.isArray(q.steps) && q.steps.length > 0 && typeof q.ans === 'string';
    return Array.isArray(q.o) && q.o.length >= 2 && Number.isInteger(q.a) && q.a >= 0 && q.a < q.o.length;
  }
  let IDX = null;
  function index() {
    const b = BL.BANK || [];
    if (IDX && IDX.ref === b && IDX.len === b.length) return IDX;
    const ix = { ref: b, len: b.length, all: [], byId: new Map(), byTopic: new Map(), mcq: [], sa: [], wp: [], bad: 0, txt: null };
    for (const q of b) {
      if (!validItem(q) || ix.byId.has(q.id)) { ix.bad++; continue; }
      ix.all.push(q); ix.byId.set(q.id, q); ix[kindOf(q)].push(q);
      if (!ix.byTopic.has(q.t)) ix.byTopic.set(q.t, []);
      ix.byTopic.get(q.t).push(q);
    }
    IDX = ix; resolve();
    return ix;
  }
  const stripTags = s => String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  Q.kindOf = kindOf; Q.marksOf = marksOf; Q.index = index;

  function shuffle(a, rf) { const f = rf || rnd; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  const range = n => Array.from({ length: n }, (_, i) => i);

  // ---------- the record ----------
  let writes = 0;
  function rec() {
    let r = BL.store.get('quiz', null);
    if (!r || typeof r !== 'object' || Array.isArray(r)) r = {};
    for (const k of ['seen', 'sa', 'wp', 'srs', 'calc']) if (!r[k] || typeof r[k] !== 'object' || Array.isArray(r[k])) r[k] = {};
    if (!Array.isArray(r.papers)) r.papers = [];
    return r;
  }
  const save = r => { writes++; BL.store.set('quiz', r); };
  function flag(id, on) { const r = rec(), s = r.seen[id] || { n: 0, ok: 0 }; s.flag = !!on; r.seen[id] = s; save(r); }
  // What one item's history says: n attempts, v the score summed over them (a partial counts a half), last = 1 if the latest was right.
  function perf(q, r) {
    const k = kindOf(q);
    if (k === 'mcq') { const s = r.seen[q.id]; return s && s.n ? { n: s.n, v: s.ok || 0, last: s.last ? 1 : 0 } : null; }
    if (k === 'wp') { const s = r.wp[q.id]; return s && s.n ? { n: s.n, v: (s.ok || 0) + 0.5 * (s.part || 0), last: s.last === 2 ? 1 : 0 } : null; }
    const s = r.sa[q.id];
    if (!s || !s.marks) return null;
    return { n: s.n || 1, v: s.frac !== undefined ? s.frac : s.score / s.marks, last: s.score / s.marks >= 0.8 ? 1 : 0 };
  }
  const flagged = (q, r) => !!(r.seen[q.id] && r.seen[q.id].flag);

  // ---------- spaced repetition ----------
  // A wrong or partly right answer puts the item in box 0, due at once. Each later right answer moves it up one box and
  // sets the next review further off: after 1, 3, 7, 16 and 35 days. A right answer from box 5 retires it. A wrong answer sends it back to box 0.
  const SRS_DAYS = [0, 1, 3, 7, 16, 35];
  function srsNext(e, grade, now) {
    if (grade === 2) {
      if (!e) return null;
      if (e.done) return e;
      if (e.box >= SRS_DAYS.length - 1) return { box: e.box, done: true, due: null, n: (e.n || 0) + 1 };
      const b = e.box + 1;
      return { box: b, due: now + SRS_DAYS[b] * DAY, n: (e.n || 0) + 1 };
    }
    if (grade === 1) {
      if (!e || e.done) return { box: 0, due: now + DAY, n: (e && e.n || 0) + 1 };
      return { box: e.box, due: now + Math.max(1, SRS_DAYS[e.box]) * DAY, n: (e.n || 0) + 1 };
    }
    return { box: 0, due: now, n: (e && e.n || 0) + 1 };
  }
  function record(q, grade, extra) {
    const r = rec(), now = Date.now(), k = kindOf(q);
    if (k === 'mcq') { const s = r.seen[q.id] || { n: 0, ok: 0 }; s.n++; if (grade === 2) s.ok++; s.last = grade === 2 ? 1 : 0; s.t = now; r.seen[q.id] = s; }
    else if (k === 'wp') { const s = r.wp[q.id] || { n: 0, ok: 0, part: 0 }; s.n++; if (grade === 2) s.ok++; else if (grade === 1) s.part++; s.last = grade; s.t = now; r.wp[q.id] = s; }
    else {
      const m = marksOf(q), score = extra && extra.score !== undefined ? extra.score : Math.round(grade / 2 * m), o = r.sa[q.id] || {};
      const n = o.n || (o.marks ? 1 : 0), frac = o.frac !== undefined ? o.frac : (o.marks ? o.score / o.marks : 0);
      r.sa[q.id] = { score: score, marks: m, t: now, n: n + 1, frac: frac + score / m };
    }
    const nx = srsNext(r.srs[q.id], grade, now);
    if (nx) r.srs[q.id] = nx;
    save(r);
    try { if (BL.activity) BL.activity.mark('question'); } catch (e) { /* the streak is a convenience */ }
  }
  const gradeOfFraction = f => (f >= 0.8 ? 2 : f >= 0.5 ? 1 : 0);
  // one plain sentence through the page's one status region (a screen reader hears a result without searching for it)
  const announce = t => { try { if (BL.ui && BL.ui.announceResults) BL.ui.announceResults(t); } catch (e) { /* the page still shows the result */ } };
  // Items due for review by the end of the local day containing `now`: scheduled ones, plus older records of wrong answers made before the schedule existed.
  function dueItems(now) {
    const r = rec(), ix = index(), t = now === undefined ? Date.now() : now, e = new Date(t); e.setHours(23, 59, 59, 999);
    const end = e.getTime(), out = [];
    for (const id of Object.keys(r.srs)) { const s = r.srs[id], q = ix.byId.get(id); if (q && s && !s.done && typeof s.due === 'number' && s.due <= end) out.push({ q: q, due: s.due }); }
    for (const id of Object.keys(r.seen)) { const s = r.seen[id], q = ix.byId.get(id); if (q && !r.srs[id] && s && s.n && !s.last) out.push({ q: q, due: s.t || 0 }); }
    for (const id of Object.keys(r.sa)) { const s = r.sa[id], q = ix.byId.get(id); if (q && !r.srs[id] && s && s.marks && s.score / s.marks < 0.5) out.push({ q: q, due: s.t || 0 }); }
    return out.sort((a, b) => a.due - b.due).map(x => x.q);
  }
  BL.quizDue = () => dueItems().length;
  Q.srsNext = srsNext; Q.SRS_DAYS = SRS_DAYS; Q.record = record; Q.dueItems = dueItems; Q.flag = flag; Q.rec = rec;

  // ---------- numeric answers ----------
  // The first number in a string, with the size of its last quoted digit: "12.4 cm" is 12.4 with unit 0.1; "3.2 × 10<sup>-4</sup>" is 3.2e-4 with unit 1e-5.
  function leadingNumber(str, decimalComma) {
    let s = String(str === undefined || str === null ? '' : str).replace(/^\s*(?:<[^>]+>\s*)*/, '').replace(/[−–]/g, '-').replace(/^[≈~]\s*/, '').replace(/&minus;/g, '-');
    if (decimalComma) s = s.replace(/^(\s*[+-]?\s*\d+),(\d{1,2})(?!\d)/, '$1.$2');
    s = s.replace(/\s*[x×*]\s*10\s*<sup>\s*([+-]?\d+)\s*<\/sup>/i, 'e$1').replace(/\s*[x×*]\s*10\s*\^\s*\{?\s*([+-]?\d+)\s*\}?/i, 'e$1');
    const m = /^\s*([+-]?)\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:\s*[eE]\s*([+-]?\d+))?/.exec(s);
    if (!m) return null;
    const mant = m[2].replace(/,/g, '');
    const ex = m[3] ? parseInt(m[3], 10) : 0, dec = mant.indexOf('.') >= 0 ? mant.length - mant.indexOf('.') - 1 : 0;
    const value = (m[1] === '-' ? -1 : 1) * parseFloat(mant + 'e' + ex);
    if (!isFinite(value)) return null;
    return { value: value, unit: Math.pow(10, ex - dec) };
  }
  // Compares what the trainee typed with the quoted answer: right if within 2% or one unit in the last quoted digit, whichever is larger.
  function numericCheck(ans, input) {
    const a = leadingNumber(ans, false);
    if (!a) return null;
    const t = leadingNumber(input, true);
    if (!t) return { valid: false };
    const tol = Math.max(0.02 * Math.abs(a.value), a.unit);
    return { valid: true, ok: Math.abs(t.value - a.value) <= tol * (1 + 1e-9), tol: tol, value: t.value, expected: a.value };
  }
  Q.leadingNumber = leadingNumber; Q.numericCheck = numericCheck;
  // One entry of a worked problem's `num` list { label, v, unit, tol?, tolWhy? }: v is the number as printed in the answer, so its quoted digits set the
  // tolerance as above, unless the entry gives its own absolute tolerance `tol`.
  function entryCheck(e, input) {
    const a = e && typeof e.v === 'string' ? leadingNumber(e.v, false) : null;
    if (!a) return null;
    const t = leadingNumber(input, true);
    if (!t) return { valid: false };
    const tol = e.tol > 0 ? e.tol : Math.max(0.02 * Math.abs(a.value), a.unit);
    return { valid: true, ok: Math.abs(t.value - a.value) <= tol * (1 + 1e-9), tol: tol, value: t.value, expected: a.value };
  }
  // The usable entries of an item's `num` list, or null when the item has none (then it behaves as before). An empty list (`numNone`) gives [].
  const numEntries = q => (q && Array.isArray(q.num) ? q.num.filter(e => e && typeof e.v === 'string' && leadingNumber(e.v, false)) : null);
  Q.entryCheck = entryCheck; Q.numEntries = numEntries;
  // An unreadable number is reported beside its box: the box is marked invalid and points at the message; a good entry clears both.
  const NUM_HELP = 'Type a number, for example 1.37 or 3.2 × 10^-5.';
  function numFlag(box, msg, bad) {
    if (bad) { box.setAttribute('aria-invalid', 'true'); if (msg && msg.id) box.setAttribute('aria-describedby', msg.id); }
    else { box.removeAttribute('aria-invalid'); box.removeAttribute('aria-describedby'); }
  }
  const numMsg = () => [BL.ui.badge('Type a number', 'warn'), h('span', { class: 'small muted', text: ' ' + NUM_HELP })];
  Q.numFlag = numFlag; Q.numMsg = numMsg;

  // ---------- statistics ----------
  function topicKeys() { const ix = index(); const s = new Set(BL.TOPICS.map(t => t[0])); for (const k of ix.byTopic.keys()) s.add(k); for (const m of BL.MODULES || []) for (const t of m.topics || []) s.add(t); return s; }
  const zeroRec = () => ({ total: 0, tried: 0, right: 0, attempts: 0, correct: 0, due: 0, mcq: 0, sa: 0, wp: 0 });
  let memo = null;
  function computeStats() {
    const ix = index(), r = rec(), out = {}, dueSet = new Set(dueItems().map(q => q.id));
    for (const k of topicKeys()) out[k] = zeroRec();
    let total = 0, tried = 0, right = 0, attempts = 0, correct = 0, due = 0;
    for (const q of ix.all) {
      const o = out[q.t] || (out[q.t] = zeroRec()), p = perf(q, r);
      o.total++; o[kindOf(q)]++; total++;
      if (p) { o.tried++; tried++; if (p.last) { o.right++; right++; } o.attempts += p.n; o.correct += p.v; attempts += p.n; correct += p.v; }
      if (dueSet.has(q.id)) { o.due++; due++; }
    }
    const topics = new Proxy(out, { get: (o, k) => (k in o || typeof k !== 'string' ? o[k] : zeroRec()) });
    return { topics: topics, total: total, tried: tried, right: right, attempts: attempts, correct: correct, due: due, written: Object.keys(r.sa).length, worked: Object.keys(r.wp).length,
      calc: r.calc || {}, flagged: ix.all.filter(q => flagged(q, r)).length, kinds: { mcq: ix.mcq.length, sa: ix.sa.length, wp: ix.wp.length } };
  }
  // Progress by topic: items in the bank, tried, right at the last attempt, attempts, correct (a partial counts a half), due for review.
  BL.quizStats = function () {
    const r = rec(), sig = [r, writes, (BL.BANK || []).length, (BL.MODULES || []).length, BL.TOPICS.length, Math.floor(Date.now() / 60000)].join('|');
    if (memo && memo.sig === sig && memo.r === r) return memo.val;
    const val = computeStats(); memo = { sig: sig, r: r, val: val };
    return val;
  };
  // Accuracy by area and topic, weakest first.
  function dashboard() {
    const st = BL.quizStats(), ix = index(), r = rec(), byArea = {}, rows = [];
    for (const k of Object.keys(st.topics)) {
      const t = st.topics[k];
      if (!t.total) continue;
      const info = topicInfo(k), acc = t.attempts ? t.correct / t.attempts : null;
      rows.push({ key: k, name: info.name, area: info.area, total: t.total, tried: t.tried, attempts: t.attempts, acc: acc, smooth: (t.correct + 1) / (t.attempts + 2), due: t.due });
      const a = byArea[info.area] || (byArea[info.area] = { key: info.area, name: areaName(info.area), total: 0, tried: 0, attempts: 0, correct: 0, due: 0 });
      a.total += t.total; a.tried += t.tried; a.attempts += t.attempts; a.correct += t.correct; a.due += t.due;
    }
    const areas = areaList().map(x => byArea[x[0]]).filter(Boolean).map(a => Object.assign(a, { acc: a.attempts ? a.correct / a.attempts : null }));
    const weakest = rows.filter(x => x.attempts > 0).sort((a, b) => a.smooth - b.smooth);
    const lv = { 1: { n: 0, v: 0 }, 2: { n: 0, v: 0 }, 3: { n: 0, v: 0 } };
    for (const q of ix.mcq) { const p = perf(q, r); if (p && lv[q.lv]) { lv[q.lv].n += p.n; lv[q.lv].v += p.v; } }
    return { areas: areas, topics: rows.sort((a, b) => a.name.localeCompare(b.name)), weakest: weakest, levels: lv, totals: st };
  }
  Q.dashboard = dashboard;
  const pctText = (v, n) => (n ? Math.round(100 * v / n) + '%' : 'none yet');
  function exportText(now) {
    const t = now === undefined ? Date.now() : now, d = new Date(t), st = BL.quizStats(), db = dashboard(), r = rec(), ix = index();
    const p2 = n => String(n).padStart(2, '0'), stamp = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
    const L = ['Beamline Lab: question record', 'Exported ' + stamp + ' (local time)', '',
      'Bank: ' + st.total + ' items (' + st.kinds.mcq + ' multiple choice, ' + st.kinds.sa + ' written, ' + st.kinds.wp + ' worked problems) in ' + db.topics.length + ' topics.',
      'Attempted: ' + st.tried + ' of ' + st.total + ' (' + pctText(st.tried, st.total) + '). Accuracy over all attempts: ' + pctText(st.correct, st.attempts) + ' in ' + st.attempts + ' attempts.',
      'Secure (the latest answer was right): ' + st.right + '. Due for review today: ' + st.due + '. Flagged: ' + st.flagged + '.', ''];
    L.push('By area (items | tried | accuracy | due)');
    for (const a of db.areas) L.push('  ' + a.name + ' | ' + a.total + ' | ' + a.tried + ' | ' + pctText(a.correct, a.attempts) + ' | ' + a.due);
    L.push('', 'By topic, weakest first, then topics not started (items | tried | accuracy | due)');
    const started = db.topics.filter(x => x.attempts > 0).sort((a, b) => a.smooth - b.smooth), notStarted = db.topics.filter(x => !x.attempts);
    for (const x of started.concat(notStarted)) L.push('  ' + x.name + ' [' + x.key + '] | ' + x.total + ' | ' + x.tried + ' | ' + (x.attempts ? Math.round(100 * x.acc) + '%' : 'not started') + ' | ' + x.due);
    L.push('', 'Multiple choice by level');
    for (const k of [1, 2, 3]) L.push('  ' + LEVEL[k] + ' | ' + pctText(db.levels[k].v, db.levels[k].n) + ' of ' + db.levels[k].n + ' attempts');
    const drills = Object.keys(r.calc || {});
    if (drills.length) { let n = 0, ok = 0; for (const k of drills) { n += r.calc[k].n || 0; ok += r.calc[k].ok || 0; } L.push('', 'Calculation drills: ' + ok + ' right of ' + n + ' (' + pctText(ok, n) + ') across ' + drills.length + ' drill types.'); }
    if (r.papers.length) {
      L.push('', 'Timed papers and orals (most recent last)');
      for (const p of r.papers.slice(-20)) { const pd = new Date(p.t); L.push('  ' + pd.getFullYear() + '-' + p2(pd.getMonth() + 1) + '-' + p2(pd.getDate()) + ' | ' + p.title + ' | ' + p.score + ' of ' + p.max + ' (' + pctText(p.score, p.max) + ')' + (p.secs ? ' | ' + Math.round(p.secs / 60) + ' min' : '') + (p.tx === 0 ? ' | untimed' : p.tx ? ' | ' + p.tx + ' times the standard time' : '')); }
    }
    const fl = ix.all.filter(q => flagged(q, r)).map(q => q.id);
    if (fl.length) L.push('', 'Flagged items: ' + fl.join(', '));
    L.push('', 'Practice in the style of the examinations; none of these are official papers.');
    return L.join('\n');
  }
  Q.exportText = exportText;

  // ---------- search ----------
  function search(text, pool) {
    const ix = index(), words = String(text || '').toLowerCase().split(/\s+/).filter(w => w.length > 1);
    if (!words.length) return [];
    if (!ix.txt) { ix.txt = new Map(); for (const q of ix.all) ix.txt.set(q.id, stripTags(q.q).toLowerCase()); }
    return (pool || ix.all).filter(q => { const s = ix.txt.get(q.id) || stripTags(q.q).toLowerCase(); return words.every(w => s.indexOf(w) >= 0); });
  }
  Q.search = search;

  // ---------- building papers ----------
  // Draws items round the groups, never twice the same item, never taking an item that would pass the mark target; so the total is at most the target and
  // within the smallest remaining item of it. group(q) is a key, or null to leave the item out.
  function buildPaper(pool, o) {
    const rf = o.rng || rnd, target = o.marks, grp = o.group || (() => 'all'), mk = o.markOf || marksOf, groups = new Map(), seen = new Set();
    for (const q of shuffle(pool.slice(), rf)) {
      if (seen.has(q.id)) continue; seen.add(q.id);
      const g = grp(q); if (g === null || g === undefined) continue;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(q);
    }
    const keys = shuffle(Array.from(groups.keys()), rf), out = [], used = new Set();
    let total = 0, progressed = true;
    if (o.weights) {
      // weighted: each step takes from the group furthest below its share of the target (o.weights: key -> share, adding to 1)
      const got = {};
      while (total < target) {
        let pick = null, gap = -Infinity;
        for (const k of keys) {
          const list = groups.get(k), left = target - total, at = list.findIndex(q => !used.has(q.id) && mk(q) <= left);
          if (at < 0) continue;
          const g = (o.weights[k] || 0) * target - (got[k] || 0);
          if (g > gap + 1e-9) { gap = g; pick = { k: k, at: at }; }
        }
        if (!pick) break;
        const q = groups.get(pick.k).splice(pick.at, 1)[0]; used.add(q.id); out.push(q); total += mk(q); got[pick.k] = (got[pick.k] || 0) + mk(q);
      }
      progressed = false;
    }
    while (total < target && progressed) {
      progressed = false;
      for (const k of keys) {
        if (total >= target) break;
        const list = groups.get(k), left = target - total, at = list.findIndex(q => !used.has(q.id) && mk(q) <= left);
        if (at < 0) continue;
        const q = list.splice(at, 1)[0]; used.add(q.id); out.push(q); total += mk(q); progressed = true;
      }
    }
    const order = o.order || (g => g);
    out.sort((a, b) => { const x = order(grp(a)), y = order(grp(b)); return x < y ? -1 : x > y ? 1 : 0; });
    return { items: out, marks: total, groups: keys.length };
  }
  // A list of items by quota: quotas = [{ n, test(q) }]; items are never repeated; a short quota is topped up from anything left over.
  function buildQuota(pool, quotas, rf) {
    const r = rf || rnd, left = shuffle(pool.slice(), r), out = [], used = new Set(); let short = 0;
    for (const qt of quotas) {
      let got = 0;
      for (const q of left) { if (got >= qt.n) break; if (!used.has(q.id) && qt.test(q)) { used.add(q.id); out.push(q); got++; } }
      short += qt.n - got;
    }
    for (const q of left) { if (short <= 0) break; if (!used.has(q.id)) { used.add(q.id); out.push(q); short--; } }
    return { items: out, short: short };
  }
  Q.buildPaper = buildPaper; Q.buildQuota = buildQuota;

  // Content areas for the ABR-style papers. These are this program's own mapping of its areas onto the content headings in the ABR guides; it is approximate.
  const ABR1 = { physics: 'G1', dosimetry: 'G2', imaging: 'G3', machines: 'G5', beams: 'G5', planning: 'G5', delivery: 'G5', brachy: 'G5', kv: 'G5', particles: 'G5', protection: 'G6', qa: 'G6', professional: 'G7', radbio: 'C2' };
  const ABR1_NAME = { G1: 'Atomic and nuclear physics, interactions, dosimetry concepts', G2: 'Instrumentation and measurement', G3: 'Imaging physics', G5: 'Therapeutic medical physics', G6: 'Protection, safety and quality', G7: 'Mathematics, statistics and informatics', C2: 'Radiation biology' };
  const ABR2 = { dosimetry: 'P1', beams: 'P1', machines: 'P2', particles: 'P2', kv: 'P2', imaging: 'P3', qa: 'P3', professional: 'P3', planning: 'P4', delivery: 'P4', brachy: 'P5', protection: 'P5', radbio: 'P5' };
  const ABR2_TOPIC = { shield: 'P3', roomshielding: 'P3', linacshielding: 'P3' };
  const ABR2_NAME = { P1: 'Reference and relative dosimetry', P2: 'Treatment machines', P3: 'Therapy imaging, room design, safety, data, professionalism', P4: 'Treatment planning', P5: 'Brachytherapy, protection, radiobiology' };
  const ABRO = { dosimetry: 'O1', beams: 'O1', machines: 'O2', particles: 'O2', kv: 'O2', imaging: 'O2', planning: 'O3', delivery: 'O3', brachy: 'O4', protection: 'O4', radbio: 'O4', qa: 'O5', professional: 'O5' };
  const ABRO_TOPIC = { shield: 'O4', roomshielding: 'O4', linacshielding: 'O4' };
  const ABRO_NAME = { O1: 'Reference and relative dosimetry', O2: 'Treatment machines, therapy imaging', O3: 'Treatment planning, uncertainties', O4: 'Brachytherapy, room shielding, protection, radiobiology', O5: 'Patient safety, data, professionalism' };
  const KA_NAME = { 2: 'Radiation safety and protection', 3: 'Dosimetry', 4: 'Linear accelerator-based treatment', 5: 'MV external beam treatment planning', 6: 'Superficial and orthovoltage therapy', 7: 'Imaging for radiation oncology', 9: 'Brachytherapy' };
  const WRITTEN_KA = [2, 3, 4, 5, 6, 7, 9], CT_TOPICS = ['ct', 'ctsim'];
  const kaGroup = q => { const ka = topicInfo(q.t).ka.filter(k => WRITTEN_KA.indexOf(k) >= 0); return ka.length ? ka[0] : null; };
  const abr1Group = q => ABR1[topicInfo(q.t).area] || null;
  const abr2Group = q => ABR2_TOPIC[q.t] || ABR2[topicInfo(q.t).area] || null;
  const abrOGroup = q => ABRO_TOPIC[q.t] || ABRO[topicInfo(q.t).area] || null;
  function buildOral(pool, style, rf) {
    if (style === 'acpsem') {
      const inKA = (q, ks) => topicInfo(q.t).ka.some(k => ks.indexOf(k) >= 0 && (k !== 7 || CT_TOPICS.indexOf(q.t) >= 0));
      return buildQuota(pool, [2, 3, 4, 5].map(k => ({ n: 2, test: q => inKA(q, [k]) })).concat([{ n: 2, test: q => inKA(q, [6, 9, 7]) }]), rf);
    }
    return buildQuota(pool, ['O1', 'O2', 'O3', 'O4', 'O5'].map(g => ({ n: 2, test: q => abrOGroup(q) === g })), rf);
  }
  Q.buildOral = buildOral; Q.kaGroup = kaGroup; Q.abr1Group = abr1Group; Q.abr2Group = abr2Group; Q.abrOGroup = abrOGroup;

  // ---------- papers of the diagnostic imaging and health physics pathways ----------
  // The modules of these pathways carry no ACPSEM radiation oncology Key Areas in their `lo`, so their papers read the program's own plan of which
  // curriculum items each module covers (BL.CURRICULA_PLAN) and the curricula themselves (BL.CURRICULA). A question belongs to the modules that list its
  // topic; the plan items those modules carry for one curriculum put it in a group: the Key Area that holds the item (dimp_teap, the number before the
  // first point of the outcome id), the ABR category (dimp_abr: M1 to M5 for Part 2, Q1 to Q5 for the oral) or the ABHP domain (hp_abhp: ABHP:1.4 is in
  // Domain 1). Where items fall in several groups the group holding most of them wins, a tie going to the earlier one. A question whose modules carry no
  // item of the curriculum is in no group and is left out. The names are the curriculum's own titles. Lengths, timings and the spread are this program's own.
  const CIDX = new Map();
  function curIndex(key) {
    const c = (BL.CURRICULA || {})[key];
    if (!c || !Array.isArray(c.areas)) return null;
    const hit = CIDX.get(key);
    if (hit && hit.cur === c) return hit;
    const lo = new Map();
    for (const a of c.areas) for (const t of a.topics || []) for (const l of t.los || []) if (l && l.id !== undefined) lo.set(String(l.id), { id: String(l.id), area: a, topic: t, spec: l.spec, exam: l.exam });
    const e = { cur: c, lo: lo }; CIDX.set(key, e); return e;
  }
  let MT = null, MTref = null, MTlen = -1;
  function modulesOfTopic(t) {
    const mods = BL.MODULES || [];
    if (!MT || MTref !== mods || MTlen !== mods.length) { MT = new Map(); for (const m of mods) for (const tp of (Array.isArray(m.topics) && m.topics.length ? m.topics : [m.id]).map(String)) { if (!MT.has(tp)) MT.set(tp, []); MT.get(tp).push(m.id); } MTref = mods; MTlen = mods.length; }
    return MT.get(t) || [];
  }
  function planItems(topic, cur) {
    const out = [], plan = BL.CURRICULA_PLAN || {};
    for (const id of modulesOfTopic(topic)) { const p = plan[id]; if (p && Array.isArray(p[cur])) for (const x of p[cur]) out.push(String(x)); }
    return out;
  }
  // The Stage C written lists, read from the framework's own text (exams.written): "DR: Topic 4.2, 4.6; Topic 5.1 (DR LOs); Topic 6.1 (except LO 6.1.2), 6.3; LO 8.1.2; ...
  // KA 10 N/A. NM: ...". Topics have two numbers, outcomes three. Anything after "The Stage B" is not a list.
  function stageCLists(text) {
    const t = String(text || '').replace(/The Stage B[\s\S]*$/, ''), d = t.search(/\bDR:/), n = t.search(/\bNM:/);
    if (d < 0 || n < 0) return null;
    const parse = str => {
      const not = [], rest = str.replace(/except LO\s+(\d+\.\d+\.\d+)/g, (m, x) => { not.push(x); return ''; }), ids = rest.match(/\d+\.\d+(?:\.\d+)?/g) || [];
      return { topics: ids.filter(x => x.split('.').length === 2), los: ids.filter(x => x.split('.').length === 3), not: not };
    };
    return { DR: parse(d < n ? t.slice(d, n) : t.slice(d)), NM: parse(n < d ? t.slice(n, d) : t.slice(n)) };
  }
  const kaLabel = a => String(a.id).replace(/^KA\s*/i, 'Key Area ') + ' ' + a.title;
  const PD = new Map();
  function pathwayPapers(role) {
    if (role !== 'dimp' && role !== 'hp') return [];
    const ix = index(), hit = PD.get(role);
    if (hit && hit.ref === ix.ref && hit.len === ix.len && hit.cur === BL.CURRICULA && hit.mods === (BL.MODULES || []).length) return hit.defs;
    const serves = t => !BL.syllabus || !BL.syllabus.topicServes || BL.syllabus.topicServes(t, role);
    const mk = o => {
      const cx = curIndex(o.cur); if (!cx) return null;
      const cands = o.candidates(cx), pos = new Map(cands.map((g, i) => [g.key, i])), memo = new Map();
      const group = q => {
        if (memo.has(q.id)) return memo.get(q.id);
        const n = new Map();
        for (const id of planItems(q.t, o.cur)) { const l = cx.lo.get(id), k = l ? o.pick(l) : null; if (k !== null && k !== undefined && pos.has(k)) n.set(k, (n.get(k) || 0) + 1); }
        let best = null;
        for (const [k, c] of n) if (best === null || c > n.get(best) || (c === n.get(best) && pos.get(k) < pos.get(best))) best = k;
        memo.set(q.id, best); return best;
      };
      // only a heading some question of the pathway reaches is named: a paper never names a group it cannot fill
      const reach = new Set();
      for (const q of ix.all) if ((o.kind === 'mcq') === (kindOf(q) === 'mcq') && serves(q.t)) { const g = group(q); if (g !== null) reach.add(g); }
      const groups = cands.filter(g => reach.has(g.key)), names = new Map(groups.map(g => [g.key, g.name]));
      const wsum = groups.reduce((a, g) => a + (g.w || 0), 0), weights = wsum > 0 ? {} : null;
      if (weights) for (const g of groups) weights[g.key] = (g.w || 0) / wsum;
      const order = k => (pos.has(k) ? pos.get(k) : 99);
      return { id: o.id, role: role, kind: o.kind, title: o.title, cur: o.cur, groups: groups, group: group, groupName: k => (names.has(k) ? names.get(k) : 'Other'), order: order, weights: weights, groupLabel: o.groupLabel };
    };
    const defs = [];
    const add = o => { const d = mk(o); if (d && d.groups.length) defs.push(d); };
    if (role === 'dimp') {
      const tc = (BL.CURRICULA || {}).dimp_teap, lists = stageCLists(tc && tc.exams && tc.exams.written);
      const areaKeys = (cx, pred) => cx.cur.areas.filter(a => (a.topics || []).some(t => (t.los || []).some(l => pred(cx.lo.get(String(l.id)))))).map(a => ({ key: a.id, name: kaLabel(a) }));
      // Stage A: the Key Areas flagged for the examination, and within them the outcomes flagged for it (Key Area 7 only in part: the specialty-specific outcomes are not on it)
      const stageA = l => !!l && l.exam === true && l.area.exam === true;
      add({ id: 'dimp-a', kind: 'mcq', cur: 'dimp_teap', title: 'ACPSEM DIMP-style Stage A block', candidates: cx => areaKeys(cx, stageA), pick: l => (stageA(l) ? l.area.id : null), groupLabel: 'By Key Area' });
      add({ id: 'dimp-abr2', kind: 'mcq', cur: 'dimp_abr', title: 'ABR DMP-style Part 2 block', candidates: cx => { const a = cx.cur.areas.find(x => /^Part 2/.test(x.id)); return a ? a.topics.map(t => ({ key: t.id, name: t.id + ' ' + t.title })) : []; }, pick: l => (/^Part 2/.test(l.area.id) ? l.topic.id : null) });
      const onList = spec => l => {
        if (!lists || !l || l.spec === (spec === 'DR' ? 'NM' : 'DR')) return false;
        const S = lists[spec], topic = l.id.split('.').slice(0, 2).join('.');
        return S.not.indexOf(l.id) < 0 && (S.topics.indexOf(topic) >= 0 || S.los.indexOf(l.id) >= 0);
      };
      for (const [spec, label] of [['DR', 'radiography list'], ['NM', 'nuclear medicine list']]) {
        const on = onList(spec);
        add({ id: spec === 'DR' ? 'dimp-dr' : 'dimp-nm', kind: 'written', cur: 'dimp_teap', title: 'ACPSEM DIMP-style Stage C written paper (' + label + ')', candidates: cx => areaKeys(cx, on), pick: l => (on(l) ? l.area.id : null), groupLabel: 'By Key Area' });
      }
      add({ id: 'dimp-oral', kind: 'oral', cur: 'dimp_abr', title: 'ABR DMP-style oral', candidates: cx => { const a = cx.cur.areas.find(x => /^Oral/.test(x.id)); return a ? a.topics.map(t => ({ key: t.id, name: t.id + ' ' + t.title })) : []; }, pick: l => (/^Oral/.test(l.area.id) ? l.topic.id : null), groupLabel: 'By category' });
    } else {
      const doms = cx => cx.cur.areas.filter(a => typeof a.pct === 'number').map(a => ({ key: a.id, name: a.id + ' ' + a.title, w: a.pct / 100 }));
      const dom = l => (typeof l.area.pct === 'number' ? l.area.id : null);
      add({ id: 'hp-1', kind: 'mcq', cur: 'hp_abhp', title: 'ABHP Part I-style block', candidates: doms, pick: dom });
      add({ id: 'hp-2', kind: 'written', cur: 'hp_abhp', title: 'ABHP Part II-style written paper', candidates: doms, pick: dom, groupLabel: 'By domain' });
    }
    PD.set(role, { ref: ix.ref, len: ix.len, cur: BL.CURRICULA, mods: (BL.MODULES || []).length, defs: defs });
    return defs;
  }
  // A pathway paper from a pool of the right kind: o.marks (the size), o.rng. Multiple choice counts a question as a mark; an oral takes two prompts from each category.
  function buildPathwayPaper(def, pool, o) {
    o = o || {};
    // an oral is never topped up from outside its categories: if a category cannot be filled the oral is short
    if (def.kind === 'oral') { const r = buildQuota(pool.filter(q => def.group(q) !== null && def.group(q) !== undefined), def.groups.map(g => ({ n: 2, test: q => def.group(q) === g.key })), o.rng); return { items: r.items, marks: 0, short: def.groups.length * 2 - r.items.length }; }
    return buildPaper(pool, { marks: o.marks, group: def.group, rng: o.rng, markOf: def.kind === 'mcq' ? () => 1 : undefined, weights: def.weights, order: def.order });
  }
  Q.pathwayPapers = pathwayPapers; Q.buildPathwayPaper = buildPathwayPaper;

  // ---------- drawing a practice set ----------
  // Favours items due for review, last answered wrong, or never tried.
  function draw(pool, n) {
    const r = rec(), due = new Set(dueItems().map(q => q.id));
    const w = pool.map(q => { const p = perf(q, r); return { q: q, w: (due.has(q.id) ? 8 : !p ? 3 : p.last ? 1 : 5) * (0.5 + rnd()) }; });
    w.sort((a, b) => b.w - a.w);
    return shuffle(w.slice(0, n).map(x => x.q));
  }
  Q.draw = draw;

  // ---------- missions of the question pages (they count whatever page the trainee is on: auto) ----------
  if (BL.addMission) {
    BL.addMission({ id: 'questions-tenrow', section: 'questions', title: 'Ten in a row', level: 1, auto: true,
      goal: 'Answer ten questions right in a row, in a practice set or in rapid fire.', stars: ['Ten in a row', 'Fifteen in a row', 'Twenty in a row'],
      learn: 'A run of right answers across topics is a fair sign that the ideas have settled, not just the last thing you read.' });
    BL.addMission({ id: 'questions-rapid', section: 'questions', title: 'Finish a rapid-fire round', level: 1, auto: true,
      goal: 'Twenty quick multiple-choice questions, each explained as soon as you answer.', stars: ['Finish the round', '15 or more right', '18 or more right'],
      learn: 'Quick retrieval with instant correction fixes a wrong idea before it sets; the questions you missed come back in your review.' });
    BL.addMission({ id: 'questions-review', section: 'questions', title: 'Clear the day’s review', level: 2, auto: true,
      goal: 'Answer every question that is due for review today.',
      learn: 'Spaced review is the cheapest way to keep what you have learned: a few minutes today saves an hour before the examination.' });
    BL.addMission({ id: 'questions-paper', section: 'questions', title: 'Sit a timed paper', level: 3, auto: true,
      goal: 'Finish a timed paper or an oral-style set, then read its breakdown by area.', stars: ['Finish one', 'Score 50 % or more', 'Score 70 % or more'],
      learn: 'Timed practice shows which areas cost you marks under pressure; the breakdown tells you where to spend the next week.' });
  }
  const mission = (fn, id, a, b) => { try { if (BL.missions && BL.missions[fn]) BL.missions[fn](id, a, b); } catch (e) { /* missions are optional */ } };

  // ---------- style ----------
  BL.addStyle('quiz', `
    .qz-modes { display: flex; flex-direction: column; }
    .qz-mode { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px var(--sp-5); align-items: center; padding: 14px 0; border-top: 1px solid var(--line); }
    .qz-mode > .row:last-child { grid-column: 2; grid-row: 1 / span 3; align-self: center; }
    .qz-hero .qz-mode { border-top: 0; padding: var(--sp-4) 0; } .qz-hero .qz-mode-h h3 { font-size: var(--t-xl); }
    .qz-hero .qz-mode .btn { min-height: 44px; padding-inline: 28px; }
    #quiz-search-panel, #quiz-review, #quiz-papers, #quiz-topics-disc { border-top: 1px solid var(--line); padding-top: var(--sp-4); }
    @media (max-width: 560px) { .qz-mode { grid-template-columns: minmax(0, 1fr); } .qz-mode > .row:last-child { grid-column: 1; grid-row: auto; } }
    .qz-mode-h { display: flex; align-items: center; gap: 10px; }
    .qz-mode-h h3 { font-size: var(--t-l); }
    .qz-mi { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--r-s); background: var(--tint); color: var(--accent); }
    .qz-mode p { color: var(--ink-2); font-size: var(--t-m); }
    .qz-paper { display: flex; flex-direction: column; gap: 10px; padding: 4px 0 10px; }
    .qz-paper h4 { font-size: var(--t-m); }
    #quiz-papers .ui-disc { border: 0; border-top: 1px solid var(--line); border-radius: 0; background: transparent; box-shadow: none; }
    #quiz-papers .ui-disc:first-of-type { border-top: 0; }
    .pg sub, .pg sup, .qz-card sub, .qz-card sup, .opt sub, .opt sup, .explain sub, .explain sup, .q-stem sub, .q-stem sup { font-size: max(var(--t-xs), .8em); line-height: 0; }
    .qz-modes, .qz-mode, .quiz-hit, .qz-chips { min-width: 0; }
    .qz-chips .chip { white-space: normal; text-align: left; }
    .qz-mode .btn, .quiz-hit .btn { white-space: normal; height: auto; }
    .topic-row .btn { white-space: normal; height: auto; text-align: right; justify-content: flex-end; }
    .topic-row label { min-width: 0; overflow-wrap: anywhere; }
    .quiz-area { display: flex; align-items: center; gap: 10px; padding: 10px 0 4px; border-top: 1px solid var(--line); }
    .quiz-area:first-child { border-top: 0; } .quiz-area b { font-family: var(--font-d); font-weight: 600; letter-spacing: .02em; }
    .topic-row { display: grid; grid-template-columns: minmax(0, 1fr) 70px auto; gap: 8px; align-items: center; padding: 3px 0 3px 26px; }
    .topic-row .bar { height: 5px; }
    @media (max-width: 560px) { .topic-row { grid-template-columns: minmax(0, 1fr) auto; } .topic-row .bar { display: none; } }
    .quiz-nav { display: flex; flex-wrap: wrap; gap: 6px; max-width: 860px; }
    .quiz-nav .btn { min-width: 40px; padding: 3px 8px; font-family: var(--font-m); }
    .quiz-nav .btn.has-answer { border-color: var(--accent); background: var(--tint); }
    .quiz-nav .btn.to-review { border-style: dashed; border-color: var(--warn); }
    .quiz-nav .btn.primary { background: var(--accent); color: var(--on-accent); }
    .quiz-clock { font-family: var(--font-m); font-size: calc(22px * var(--ts)); font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
    .qz-clock { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border: 1px solid var(--line-2); border-radius: var(--r); background: var(--surface); color: var(--ink-2); }
    .qz-clock.low { border-color: var(--warn); background: var(--warn-bg); color: var(--warn); } .qz-clock.low .quiz-clock { color: var(--warn); }
    .qz-top { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; max-width: 860px; }
    .qz-top .grow { flex: 1 1 260px; min-width: 0; }
    .qz-top h3 { font-size: var(--t-xl); }
    .qz-prog { display: flex; flex-direction: column; gap: 6px; max-width: 860px; }
    .qz-card { max-width: 860px; padding: 22px 24px; gap: 16px; }
    @media (max-width: 560px) { .qz-card { padding: 16px; } }
    .qz-card .q-stem { font-size: calc(17px * var(--ts)); line-height: 1.6; max-width: none; }
    .qz-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .qz-card .opt, .card .opts .opt { grid-template-columns: 28px minmax(0, 1fr) auto; align-items: center; padding: 12px 14px; font-size: var(--t-m); }
    .qz-card .opt .key { flex: none; }
    .opt .qz-ic { margin-left: auto; display: none; align-items: center; } .opt.right .qz-ic, .opt.wrong .qz-ic { display: inline-flex; }
    .opt.right .qz-ic { color: var(--good); } .opt.wrong .qz-ic { color: var(--bad); }
    .opt { grid-template-columns: 28px minmax(0, 1fr) auto; }
    .opt[aria-pressed="true"] { border-color: var(--accent); background: var(--tint); box-shadow: inset 3px 0 0 var(--accent); }
    .opt:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
    .qz-explain { display: flex; flex-direction: column; gap: 10px; }
    .qz-hint { color: var(--ink-3); font-size: var(--t-s); }
    .qz-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; max-width: 860px; }
    .quiz-hit { display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--line); }
    .quiz-mark { border: 1px solid var(--line); border-radius: var(--r); padding: 14px 16px; background: var(--surface); box-shadow: var(--e1); max-width: 860px; }
    .quiz-given { white-space: pre-wrap; background: var(--well); border-radius: var(--r-s); padding: 8px 10px; color: var(--ink-2); }
    .qz-res { display: grid; grid-template-columns: minmax(0, 1fr) minmax(320px, 460px); gap: var(--sp-4); align-items: start; }
    @media (max-width: 960px) { .qz-res { grid-template-columns: minmax(0, 1fr); } }
    .qz-score { font-family: var(--font-m); font-weight: 500; font-variant-numeric: tabular-nums; }
    .qz-wp .step { margin-top: 0; }
    .qz-num-row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 6px var(--sp-4); }
    .qz-nv { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 36px; font-size: var(--t-s); }
    .qz-wp .steps { gap: 10px; }
    /* the streak in a practice set, rapid fire, and what moved at the end of a set */
    .qz-streak { display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 2px 12px 2px 9px; border: 1px solid var(--line-2); border-radius: 999px; background: var(--surface); color: var(--ink-2); font-family: var(--font-d); font-weight: 600; font-size: calc(13.5px * var(--ts)); letter-spacing: .02em; white-space: nowrap; }
    .qz-streak b { font-family: var(--font-m); font-weight: 500; font-size: calc(15px * var(--ts)); color: var(--ink); min-width: 1.2em; text-align: center; }
    .qz-streak .ui-icon { color: var(--ink-3); }
    .qz-streak.hot { border-color: color-mix(in srgb, var(--star) 60%, transparent); background: color-mix(in srgb, var(--star) 12%, var(--surface)); }
    .qz-streak.hot .ui-icon { color: var(--star); }
    .qz-streak .dim { font-family: var(--font-b); font-weight: 400; font-size: calc(12.5px * var(--ts)); letter-spacing: 0; }
    .qz-auto { display: inline-flex; align-items: center; gap: 8px; font-size: var(--t-s); color: var(--ink-3); }
    .qz-auto-bar { position: relative; display: inline-block; width: 64px; height: 4px; border-radius: 2px; background: var(--well); overflow: hidden; }
    .qz-auto-bar > i { position: absolute; inset: 0; background: var(--accent); transform-origin: left; animation: qz-auto var(--qz-auto, 1.6s) linear forwards; }
    @keyframes qz-auto { from { transform: scaleX(1); } to { transform: scaleX(0); } }
    .qz-why > summary { cursor: pointer; color: var(--accent); font-size: var(--t-s); }
    .qz-rapid .qz-card { transition: box-shadow var(--t-mid) var(--ease); }
    .qz-moved { display: flex; flex-direction: column; gap: 2px; }
    .qz-mv { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 4px 12px; padding: 7px 0; border-top: 1px solid var(--line); font-size: var(--t-s); }
    .qz-mv:first-child { border-top: 0; }
    .qz-mv .qz-mv-n { font-family: var(--font-m); font-variant-numeric: tabular-nums; color: var(--ink-2); white-space: nowrap; }
    .qz-mv .chip { min-width: 64px; justify-content: center; }
    .qz-mv-h { font-family: var(--font-d); font-weight: 600; font-size: var(--t-xs); letter-spacing: .09em; text-transform: uppercase; color: var(--ink-3); padding-top: 10px; }
  `);

  // ---------- saved choices ----------
  function offSet() {
    let off = BL.store.get('quizOff', null);
    if (!Array.isArray(off)) {                       // an older save listed the topics that were ticked: untick the old topics it left out
      const old = BL.store.get('quizTopics', null);
      off = Array.isArray(old) ? FALLBACK.map(t => t[0]).filter(k => old.indexOf(k) < 0) : [];
    }
    return new Set(off);
  }
  const saveOff = s => BL.store.set('quizOff', Array.from(s));
  const optsOf = () => Object.assign({ level: 2, marks: 60, size: 40, think: 60, time: 1 }, BL.store.get('quizOpts', {}));
  const saveOpt = (k, v) => { const o = optsOf(); o[k] = v; BL.store.set('quizOpts', o); };
  // The time choice (WCAG 2.2.1): standard, 1.25 times, 1.5 times, or untimed (0). It applies to every timed paper and to the think time of an oral.
  const TIME_ITEMS = [[1, 'Standard'], [1.25, '1.25 times'], [1.5, '1.5 times'], [0, 'Untimed']];
  const timeOpt = () => { const t = Number(optsOf().time); return t === 0 || t === 1.25 || t === 1.5 ? t : 1; };
  // minutes allowed for a standard length of `std` minutes under factor f (null when untimed); whole minutes, rounded up
  const minutesFor = (std, f) => (f === 0 ? null : Math.ceil(std * f - 1e-9));
  const timeText = (f, minutes) => (f === 0 ? 'untimed' : f === 1 ? 'standard (' + minutes + ' minutes)' : f + ' times the standard time (' + minutes + ' minutes)');
  const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  // ---------- views ----------
  let cleanup = null;
  const stopAll = () => { if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } cleanup = null; } Q.active = null; };
  BL.views.questions = {
    enter(root, arg) {
      const wrap = h('div', { class: 'wrap pg' });
      root.appendChild(wrap);
      const ix = index();
      if (arg === 'due') { const d = dueItems(); if (d.length) return session(wrap, shuffle(d.slice()).slice(0, 20), { title: 'Due for review', review: true }); BL.toast('Nothing is due for review today.'); return menu(wrap); }
      if (arg === 'rapid') { const p = ix.mcq.filter(q => !BL.syllabus || !BL.syllabus.topicServes || BL.showAll() || BL.syllabus.topicServes(q.t)); if (p.length) return session(wrap, draw(p, 20), { title: 'Rapid fire', rapid: true }); }
      if (arg === 'dash') return dashboardView(wrap);
      if (arg && ix.byTopic.has(arg)) { const all = ix.byTopic.get(arg), m = all.filter(q => kindOf(q) === 'mcq'); return session(wrap, draw(m.length >= 4 ? m : all, 10), { title: topicInfo(arg).name }); }
      menu(wrap);
    },
    leave() { stopAll(); },
  };

  const btn = (id, text, cls, fn, icon) => h('button', { class: 'btn' + (cls ? ' ' + cls : ''), type: 'button', id: id, on: { click: fn } }, icon ? BL.ui.icon(icon, { size: 16 }) : null, text);
  const ic = (n, s) => BL.ui.icon(n, { size: s || 16 });
  const callout2 = (title, html) => BL.ui.callout('note', h('p', { class: 'prose', html: html }), { title: title });
  // A segmented control with a label; the choice is saved as it is made.
  function segc(id, items, value, onPick, label) {
    return BL.ui.seg({ id: id, label: label, items: items.map(x => [x[0], x[1]]), value: value, onChange: v => onPick(v) });
  }
  const PGQ = () => BL.pg;

  // ---------- the menu ----------
  function menu(wrap) {
    stopAll();
    BL.clear(wrap);
    wrap.classList.add('pg');
    const ix = index(), st = BL.quizStats(), r = rec(), now = Date.now(), off = offSet(), opts = optsOf();
    const withItems = Array.from(ix.byTopic.keys());
    // pathway: topics of modules that do not serve the chosen pathway are left out unless the trainee asks for every topic
    const allRoles = !!BL.store.get('quizAllRoles', false), roleOn = !!(BL.role() && !BL.showAll() && !allRoles && BL.syllabus && BL.syllabus.topicServes);
    const hid = new Set(roleOn ? withItems.filter(k => !BL.syllabus.topicServes(k)) : []);
    const gone = k => off.has(k) || hid.has(k);
    const picked = () => new Set(withItems.filter(k => !gone(k)));
    const poolOf = kind => (kind ? ix[kind] : ix.all).filter(q => !gone(q.t));
    const nWp = ix.wp.length, nSa = ix.sa.length;
    wrap.appendChild(PGQ().head({ eyebrow: 'Questions', title: 'Examination trainer', lead: ix.all.length + ' original questions in ' + withItems.length + ' topics, none from a past paper. Feedback at once, no clock.' }));
    // the figures and the rule behind them appear with the first attempt: before that they would all be zero
    const active = !!(st.attempts || st.tried || st.due || st.flagged);
    wrap.appendChild(BL.ui.tiles([BL.ui.tile({ id: 'qz-t-tried', label: 'Attempted', value: st.tried + ' / ' + st.total }), BL.ui.tile({ id: 'qz-t-right', label: 'Secure', value: st.right + ' / ' + st.total, unit: '' }),
      BL.ui.tile({ id: 'qz-t-acc', label: 'Accuracy, all attempts', value: st.attempts ? Math.round(100 * st.correct / st.attempts) : '–', unit: st.attempts ? '%' : '', sub: st.attempts ? st.attempts + ' attempts' : '' }),
      BL.ui.tile({ id: 'qz-t-due', label: 'Due for review today', value: String(st.due), state: st.due ? 'warn' : '', stateLabel: 'Review' }), BL.ui.tile({ id: 'qz-t-flag', label: 'Flagged', value: String(st.flagged) })], { id: 'quiz-tiles' }));
    wrap.lastChild.hidden = !active;
    wrap.appendChild(h('p', { class: 'small dim', id: 'quiz-progress-rule', hidden: !active, text: BL.syllabus && BL.syllabus.progressRule ? BL.syllabus.progressRule : '' }));

    // search
    const hits = h('div', { id: 'quiz-hits' });
    const sbox = h('input', { class: 'input', type: 'search', id: 'quiz-search', placeholder: 'Search the question stems, for example “inverse square”', 'aria-label': 'Search questions' });
    const doSearch = () => {
      BL.clear(hits);
      const found = search(sbox.value, poolOf());
      if (!sbox.value.trim()) return;
      if (!found.length) { hits.appendChild(h('p', { class: 'small muted', text: 'No question stem has all of those words in the topics ticked.' })); return; }
      hits.appendChild(h('div', { class: 'row' }, h('span', { class: 'small muted', id: 'quiz-hit-count', text: found.length + ' match' + (found.length === 1 ? '' : 'es') + (found.length > 40 ? ', the first 40 shown' : '') }),
        btn('search-all', 'Practise these' + (found.length > 20 ? ' (20 of them)' : ''), 'small primary', () => session(wrap, shuffle(found.slice()).slice(0, 20), { title: 'Search: ' + sbox.value.trim() }))));
      found.slice(0, 40).forEach((q, i) => hits.appendChild(h('div', { class: 'quiz-hit' }, h('div', null, h('div', { class: 'qz-chips' }, h('span', { class: 'chip', text: KIND[kindOf(q)] }), h('span', { class: 'chip', text: topicInfo(q.t).name })),
        h('div', { class: 'small', text: stripTags(q.q).slice(0, 170) })), btn('search-go-' + i, 'Try', 'small', () => session(wrap, [q], { title: 'Search result' })))));
    };
    sbox.addEventListener('input', doSearch);

    const left = wrap, right = h('div', { class: 'qz-topics' });
    const mode = (title, text, controls, buttons, icon) => h('div', { class: 'qz-mode' }, h('div', { class: 'qz-mode-h' }, h('span', { class: 'qz-mi' }, ic(icon || 'play', 18)), h('h3', { text: title })), h('p', { text: text }), controls, h('div', { class: 'row' }, buttons));
    const need = (items, what) => { if (!items.length) { BL.toast('No ' + what + ' in the topics ticked.'); return false; } return true; };

    // practice
    const quick = mode('Quick ten', 'Ten multiple-choice questions from the topics ticked, leaning towards ones that are due, were wrong or are new. Each answer is explained at once.', null,
        btn('go-ten', 'Start', 'primary', () => { const p = poolOf('mcq'); if (need(p, 'multiple-choice questions')) session(wrap, draw(p, 10), { title: 'Quick ten' }); }, 'play'), 'play');
    const practice = h('div', { class: 'qz-modes' },
      mode('Rapid fire', 'Twenty quick multiple-choice questions and a streak to keep alive. A right answer moves on by itself; a wrong one stops and shows the worked explanation.',
        BL.ui.toggle({ id: 'quiz-auto', label: 'Move on by itself after a right answer', check: true, value: optsOf().auto !== false, onChange: v => saveOpt('auto', v) }),
        btn('go-rapid', 'Start', '', () => { const p = poolOf('mcq'); if (need(p, 'multiple-choice questions')) session(wrap, draw(p, 20), { title: 'Rapid fire', rapid: true }); }, 'play'), 'bolt'),
      mode('By level', 'Ten multiple-choice questions at one level: recall, understanding, or reasoning and calculation.',
        segc('quiz-level', [[1, 'Recall'], [2, 'Understanding'], [3, 'Reasoning']], opts.level, v => saveOpt('level', v)),
        btn('go-level', 'Start', '', () => { const lv = optsOf().level, p = poolOf('mcq').filter(q => q.lv === lv); if (need(p, LEVEL[lv].toLowerCase() + ' questions')) session(wrap, draw(p, 10), { title: LEVEL[lv] + ' questions' }); }, 'play'), 'layers'),
      mode('Worked problems', 'Exam-type calculations. Work on paper, enter your final number if you like, then reveal the solution a step at a time or all at once, and mark yourself.', null,
        btn('go-wp', 'Start (5 problems)', '', () => { const p = poolOf('wp'); if (need(p, 'worked problems')) session(wrap, draw(p, 5), { title: 'Worked problems' }); }, 'play'), 'ruler'),
      mode('Written answers', 'Short-answer prompts. Write your answer, then tick the marking points your answer made.', null,
        btn('go-written', 'Start (6 prompts)', '', () => { const p = poolOf('sa'); if (need(p, 'written questions')) session(wrap, draw(p, 6), { title: 'Written answers' }); }, 'play'), 'book'),
      mode('Calculation drills', 'One-line and two-step calculations with fresh numbers each time: decay, attenuation, inverse square, BED, monitor units, barrier thickness, margins, counting statistics. Type the answer; see the working.', null,
        btn('go-calc', 'Start', '', () => { const t = Array.from(picked()); BL.drillSession(wrap, t, () => menu(wrap)); }, 'play'), 'grid'));
    left.appendChild(h('section', { class: 'pg-sec qz-hero', id: 'quiz-start' }, quick));
    left.appendChild(h('section', { class: 'pg-sec' }, h('div', { class: 'pg-sec-h' }, h('h2', { text: 'Other ways to practise' })), practice));
    left.appendChild(BL.ui.panel('Search the questions', [sbox, hits], { id: 'quiz-search-panel' }));

    // review
    const wrong = ix.all.filter(q => { const p = perf(q, r); return p && !p.last; }), flaggedItems = ix.all.filter(q => flagged(q, r)), due = dueItems(now);
    left.appendChild(BL.ui.panel('Review', [h('p', { class: 'muted', text: 'An item you get wrong, or only partly right, is due again at once. Each time you then get it right it comes back later: after 1, 3, 7, 16 and 35 days, and after the fifth it retires. A wrong answer sends it back to the start. The count of items due today is on this page and on the home page.' }),
      h('div', { class: 'row' },
        btn('go-due', 'Due today (' + due.length + ')', due.length ? 'primary' : '', () => { if (!due.length) return BL.toast('Nothing is due for review today.'); session(wrap, shuffle(due.slice()).slice(0, 20), { title: 'Due for review', review: true }); }, 'reset'),
        btn('go-wrong', 'Mistakes (' + wrong.length + ')', '', () => { if (!wrong.length) return BL.toast('No mistakes on record.'); session(wrap, shuffle(wrong.slice()).slice(0, 20), { title: 'Review of mistakes' }); }),
        btn('go-flagged', 'Flagged (' + flaggedItems.length + ')', '', () => { if (!flaggedItems.length) return BL.toast('Nothing is flagged. Flag an item while you practise.'); session(wrap, shuffle(flaggedItems.slice()).slice(0, 20), { title: 'Flagged items' }); }),
        btn('go-dash', 'Dashboard', '', () => dashboardView(wrap), 'chart'),
        btn('go-export', 'Export the record', '', () => exportView(wrap), 'download'))], { id: 'quiz-review' }));

    // papers: the chosen pathway's own (every pathway's when "show everything" is on or none is chosen)
    const pathOnly = !!(BL.role() && !BL.showAll()), showRole = r => !pathOnly || BL.role() === r;
    const kaPool = ix.all.filter(q => kindOf(q) !== 'mcq' && !gone(q.t) && kaGroup(q) !== null);
    const paperBox = (title, id, ...kids) => BL.ui.disclosure(title, h('div', { class: 'qz-paper' }, kids), { id: id });
    const timeNow = () => timeOpt();
    const exTime = (std, f) => { const mn = minutesFor(std, f); return { minutes: mn, tx: f, timeText: timeText(f, mn) }; };
    const boxes = [];
    if (showRole('romp')) boxes.push(
      paperBox('ACPSEM-style written paper', 'quiz-paper-1', segc('quiz-marks', [[30, '30'], [60, '60'], [100, '100']], opts.marks, v => saveOpt('marks', v), 'Paper size, in marks (1.5 minutes a mark)'),
        h('p', { class: 'small muted', text: 'Written questions and worked problems from the Key Areas the ACPSEM written examinations cover (2, 3, 4, 5, 6, 7 and 9), spread across them, with marks. Self-marked against marking points.' }),
        h('div', { class: 'row' }, btn('go-paper-acpsem', 'Start the written paper', '', () => {
          if (!kaPool.length) return BL.toast('No written questions or worked problems in the Key Areas covered, in the topics ticked.');
          const m = optsOf().marks, b = buildPaper(kaPool, { marks: m, group: kaGroup }), t = exTime(m * 1.5, timeNow());
          writtenExam(wrap, Object.assign({ title: 'ACPSEM-style written paper', items: b.items, group: kaGroup, groupName: g => 'Key Area ' + g + ' ' + (KA_NAME[g] || ''), kind: 'acpsem' }, t));
        }, 'play'))),
      paperBox('ABR-style multiple-choice blocks', 'quiz-paper-2', segc('quiz-size', [[20, '20'], [40, '40'], [60, '60']], opts.size, v => saveOpt('size', v), 'Block size, in questions (1.5 minutes each)'),
        h('p', { class: 'small muted', text: 'ABR Part 1-style and Part 2-style: blocks of multiple-choice questions spread across content areas, no feedback until the end, then a breakdown by content area, topic and level. The content areas are this program’s approximate mapping of its topics onto the ABR content headings.' }),
        h('div', { class: 'row' }, btn('go-paper-abr1', 'Part 1-style block', '', () => mcqBlock('abr1'), 'play'), btn('go-paper-abr2', 'Part 2-style block', '', () => mcqBlock('abr2'), 'play'), btn('go-paper', 'Mixed block (all areas)', '', () => mcqBlock('mixed')))),
      paperBox('Oral-style prompts', 'quiz-paper-3', segc('quiz-think', [[30, '30'], [60, '60'], [120, '120']], opts.think, v => saveOpt('think', v), 'Think time before the marking points, in seconds'),
        h('p', { class: 'small muted', text: 'A written prompt as an examiner would ask it, time to think, then the marking points as a checklist. ACPSEM-style: ten prompts, two each from Key Areas 2, 3, 4 and 5 and two from Key Areas 6, 9 or 7 (CT only), as the ACPSEM handbook describes its oral examination. ABR-style: ten prompts over five categories.' }),
        h('div', { class: 'row' }, btn('go-oral-acpsem', 'ACPSEM-style oral', '', () => oralStart('acpsem'), 'play'), btn('go-oral-abr', 'ABR-style oral', '', () => oralStart('abr'), 'play'))));
    // diagnostic imaging and health physics: each paper is built only for an examination the curriculum data describes
    const dDefs = showRole('dimp') ? pathwayPapers('dimp') : [], hDefs = showRole('hp') ? pathwayPapers('hp') : [];
    const dOf = (list, id) => list.find(d => d.id === id);
    const sizeSeg = (id, v) => segc(id, [[20, '20'], [40, '40'], [60, '60']], opts.size, x => saveOpt('size', x), 'Block size, in questions (1.5 minutes each)');
    const marksSeg = id => segc(id, [[30, '30'], [60, '60'], [100, '100']], opts.marks, x => saveOpt('marks', x), 'Paper size, in marks (1.5 minutes a mark)');
    const goBtn = (d, id, text) => (d ? btn(id, text, '', () => pathStart(d), 'play') : null);
    if (dDefs.length) {
      const a = dOf(dDefs, 'dimp-a'), p2 = dOf(dDefs, 'dimp-abr2'), dr = dOf(dDefs, 'dimp-dr'), nm = dOf(dDefs, 'dimp-nm'), or = dOf(dDefs, 'dimp-oral');
      if (a || p2) boxes.push(paperBox('Diagnostic imaging multiple-choice blocks', 'quiz-paper-d1', sizeSeg('quiz-size-dimp'),
        h('p', { class: 'small muted', text: 'Multiple-choice questions spread over the content areas, no feedback until the end, then a breakdown by area, topic and level. The Stage A-style block uses the Key Areas the ACPSEM diagnostic imaging framework lists for its Stage A examination (Key Areas 1 to 3, and the outcomes of Key Area 7 that are not specific to one specialty); the ABR block uses the five Part 2 diagnostic medical physics content headings. Each question’s area comes from the syllabus module it belongs to, through this program’s own mapping of modules onto the curriculum.' }),
        h('div', { class: 'row' }, goBtn(a, 'go-paper-dimp-a', 'Stage A-style block'), goBtn(p2, 'go-paper-dimp-abr2', 'ABR Part 2-style block'))));
      if (dr || nm) boxes.push(paperBox('Diagnostic imaging written paper (Stage C style)', 'quiz-paper-d2', marksSeg('quiz-marks-dimp'),
        h('p', { class: 'small muted', text: 'Written questions and worked problems from the Key Areas on the framework’s Stage C written list for the specialty you choose: radiography (DR) or nuclear medicine (NM). Outcomes marked for the other specialty are left out. Self-marked against marking points. There is no Stage B paper: the framework does not print the scope of its Stage B written examination.' }),
        h('div', { class: 'row' }, goBtn(dr, 'go-paper-dimp-dr', 'Radiography list'), goBtn(nm, 'go-paper-dimp-nm', 'Nuclear medicine list'))));
      if (or) boxes.push(paperBox('Diagnostic imaging oral-style prompts', 'quiz-paper-d3', segc('quiz-think-dimp', [[30, '30'], [60, '60'], [120, '120']], opts.think, v => saveOpt('think', v), 'Think time before the marking points, in seconds'),
        h('p', { class: 'small muted', text: 'Ten written prompts, two from each of the five oral categories of the ABR diagnostic medical physics guide, with time to think and then the marking points as a checklist.' }),
        h('div', { class: 'row' }, goBtn(or, 'go-oral-dimp', 'ABR DMP-style oral'))));
    }
    if (hDefs.length) {
      const h1 = dOf(hDefs, 'hp-1'), h2 = dOf(hDefs, 'hp-2'), pc = d => d.groups.map(g => Math.round(100 * (g.w || 0))).join(', ');
      if (h1) boxes.push(paperBox('Health physics multiple-choice block (Part I style)', 'quiz-paper-h1', sizeSeg('quiz-size-hp'),
        h('p', { class: 'small muted', text: 'Multiple-choice questions over the ' + h1.groups.length + ' domains of practice in the ABHP examination guide, in the proportions the guide prints for its topics (' + pc(h1) + ' per cent). No feedback until the end, then a breakdown by domain, topic and level. Each question’s domain comes from its syllabus module, through this program’s own mapping.' }),
        h('div', { class: 'row' }, goBtn(h1, 'go-paper-hp-1', 'Part I-style block'))));
      if (h2) boxes.push(paperBox('Health physics written paper (Part II style)', 'quiz-paper-h2', marksSeg('quiz-marks-hp'),
        h('p', { class: 'small muted', text: 'Written questions and worked problems over the same domains in the same proportions, as the guide says Part II questions are selected. Part II has a core and a specialty section; this program does not model them. Self-marked against marking points.' }),
        h('div', { class: 'row' }, goBtn(h2, 'go-paper-hp-2', 'Part II-style paper'))));
    }
    const kinds = [showRole('romp') ? 'the ACPSEM and ABR' : null, dDefs.length ? 'the ACPSEM diagnostic imaging and ABR diagnostic medical physics' : null, hDefs.length ? 'the ABHP' : null].filter(Boolean);
    const papers = BL.ui.panel('Timed papers and orals, in the style of the examinations', [
      h('p', { class: 'muted', text: 'Timed, with no feedback until the end. Each is practice in the style of an examination described in ' + kinds.join(', ') + ' documents, drawn from this program’s questions and the topics ticked. They are not official papers. Lengths, timings and the spread over content areas are this program’s own choices.' }),
      segc('quiz-timex', TIME_ITEMS, timeNow(), v => saveOpt('time', Number(v)), 'Time allowed (standard is 1.5 minutes a mark or question)'),
      ...boxes], { id: 'quiz-papers' });
    left.appendChild(papers);

    function pathStart(def) {
      const o = optsOf(), f = timeNow(), pool = poolOf().filter(q => (def.kind === 'mcq') === (kindOf(q) === 'mcq'));
      if (def.kind === 'mcq') {
        const b = buildPathwayPaper(def, pool, { marks: o.size });
        if (!b.items.length) return BL.toast('No multiple-choice questions in the topics ticked for that block.');
        return mcqExam(wrap, Object.assign({ title: def.title, items: b.items, group: def.group, groupName: def.groupName, kind: def.id }, exTime(b.items.length * 1.5, f)));
      }
      if (def.kind === 'written') {
        const b = buildPathwayPaper(def, pool, { marks: o.marks });
        if (!b.items.length) return BL.toast('No written questions or worked problems for that paper in the topics ticked.');
        return writtenExam(wrap, Object.assign({ title: def.title, items: b.items, group: def.group, groupName: def.groupName, groupLabel: def.groupLabel, kind: def.id }, exTime(o.marks * 1.5, f)));
      }
      const b = buildPathwayPaper(def, pool, {});
      if (!b.items.length) return BL.toast('No written questions or worked problems in the topics ticked.');
      oral(wrap, { short: b.short, title: def.title, items: b.items, think: f === 0 ? null : Math.ceil(o.think * f - 1e-9), group: def.group, groupName: def.groupName, groupLabel: def.groupLabel, kind: def.id, tx: f, timeText: f === 0 ? 'untimed' : f === 1 ? 'standard (' + o.think + ' seconds to think)' : f + ' times the standard think time (' + Math.ceil(o.think * f - 1e-9) + ' seconds)' });
    }
    function mcqBlock(style) {
      const o = optsOf(), mc = poolOf('mcq'), f = timeNow();
      const grp = style === 'abr1' ? abr1Group : style === 'abr2' ? abr2Group : q => topicInfo(q.t).area;
      const names = style === 'abr1' ? ABR1_NAME : style === 'abr2' ? ABR2_NAME : null;
      const b = buildPaper(mc, { marks: o.size, group: grp, markOf: () => 1 });
      if (!b.items.length) return BL.toast('No multiple-choice questions in the topics ticked for that block.');
      const title = style === 'abr1' ? 'ABR Part 1-style block' : style === 'abr2' ? 'ABR Part 2-style block' : 'Mixed block';
      mcqExam(wrap, Object.assign({ title: title, items: b.items, group: grp, groupName: g => (names ? g + ' ' + (names[g] || '') : areaName(g)), kind: style }, exTime(b.items.length * 1.5, f)));
    }
    function oralStart(style) {
      const pool = ix.all.filter(q => kindOf(q) !== 'mcq' && !gone(q.t)), o = optsOf(), f = timeNow();
      const b = buildOral(pool, style);
      if (!b.items.length) return BL.toast('No written questions or worked problems in the topics ticked.');
      const grp = style === 'acpsem' ? kaGroup : abrOGroup, nm = style === 'acpsem' ? (g => (g === null ? 'Other' : 'Key Area ' + g + ' ' + (KA_NAME[g] || ''))) : (g => (g ? g + ' ' + (ABRO_NAME[g] || '') : 'Other'));
      const think = f === 0 ? null : Math.ceil(o.think * f - 1e-9);
      oral(wrap, { title: style === 'acpsem' ? 'ACPSEM-style oral' : 'ABR-style oral', items: b.items, think: think, group: grp, groupName: nm, kind: 'oral-' + style, tx: f, timeText: f === 0 ? 'untimed' : f === 1 ? 'standard (' + o.think + ' seconds to think)' : f + ' times the standard think time (' + think + ' seconds)' });
    }

    // topics, by area
    right.appendChild(BL.ui.disclosure('Choose the topics (' + (withItems.length - hid.size - Array.from(off).filter(k => withItems.indexOf(k) >= 0 && !hid.has(k)).length) + ' of ' + (withItems.length - hid.size) + ' ticked)', topicPanel(wrap, off, st, withItems.filter(k => !hid.has(k)), ix, hid.size), { id: 'quiz-topics-disc' }));
    left.appendChild(right);
    // the missions of this page and the limits come last: a quiet footer, not a stack of notices above the work
    const strip = BL.ui.missionStrip ? BL.ui.missionStrip('questions') : null; if (strip) left.appendChild(strip);
    left.appendChild(h('p', { class: 'small muted', id: 'quiz-limits', text: 'Limits: the papers here are practice in the style of the ACPSEM, ABR and ABHP examinations, built from this program’s own questions. They are not official papers, they do not predict a result, and their length and timing are this program’s own choices. You mark your own written work. ' + ix.mcq.length + ' questions are multiple choice with explanations, ' + nSa + ' are written answers with marking points and ' + nWp + ' are worked problems with step-by-step solutions.' }));
  }

  function topicPanel(wrap, off, st, withItems, ix, nHidden) {
    const body = h('div'), boxes = [];
    const byArea = {};
    for (const k of withItems) (byArea[topicInfo(k).area] = byArea[topicInfo(k).area] || []).push(k);
    const manyTopics = withItems.length > 40;
    const refresh = () => { for (const f of boxes) f(); };
    for (const a of areaList()) {
      const keys = (byArea[a[0]] || []).sort((x, y) => topicInfo(x).name.localeCompare(topicInfo(y).name));
      if (!keys.length) continue;
      const list = h('div'), acb = h('input', { type: 'checkbox', id: 'area-' + a[0], 'aria-label': 'Select every topic in ' + a[1] });
      let nItems = 0, nTried = 0, nDue = 0;
      const rows = [];
      for (const k of keys) {
        const s = st.topics[k], info = topicInfo(k), cb = h('input', { type: 'checkbox', id: 'topic-' + k });
        nItems += s.total; nTried += s.tried; nDue += s.due;
        cb.checked = !off.has(k);
        cb.addEventListener('change', () => { if (cb.checked) off.delete(k); else off.add(k); saveOff(off); refresh(); });
        rows.push(() => { cb.checked = !off.has(k); });
        const bar = PGQ().bar(s.total ? s.tried / s.total : 0); bar.title = s.tried + ' of ' + s.total + ' tried';
        const mix = [s.mcq ? s.mcq + ' MCQ' : '', s.sa ? s.sa + ' written' : '', s.wp ? s.wp + ' worked' : ''].filter(Boolean).join(', ');
        list.appendChild(h('div', { class: 'topic-row' }, h('label', { class: 'check', title: mix }, cb, info.name), bar,
          h('button', { class: 'btn quiet small', type: 'button', id: 'go-topic-' + k, title: 'Ten questions on this topic. ' + mix, text: (s.tried ? Math.round(100 * s.correct / Math.max(1, s.attempts)) + '% · ' + s.tried + '/' + s.total : s.total + ' items') + (s.due ? ' · ' + s.due + ' due' : ''),
            on: { click: () => { const all = ix.byTopic.get(k), m = all.filter(q => kindOf(q) === 'mcq'); session(wrap, draw(m.length >= 4 ? m : all, 10), { title: info.name }); } } })));
      }
      const setArea = () => { acb.checked = keys.every(k => !off.has(k)); acb.indeterminate = !acb.checked && keys.some(k => !off.has(k)); };
      boxes.push(() => { for (const f of rows) f(); setArea(); });
      acb.addEventListener('change', () => { for (const k of keys) { if (acb.checked) off.delete(k); else off.add(k); } saveOff(off); refresh(); });
      setArea();
      list.hidden = manyTopics;
      const tog = h('button', { class: 'btn quiet small', type: 'button', id: 'toggle-' + a[0], text: manyTopics ? 'Show' : 'Hide', 'aria-expanded': String(!manyTopics) });
      tog.addEventListener('click', () => { list.hidden = !list.hidden; tog.textContent = list.hidden ? 'Show' : 'Hide'; tog.setAttribute('aria-expanded', String(!list.hidden)); });
      body.appendChild(h('div', { class: 'quiz-area' }, acb, h('b', { text: a[1] }), h('span', { class: 'small dim grow', text: nItems + ' items · ' + nTried + ' attempted' + (nDue ? ' · ' + nDue + ' due' : '') }), tog));
      body.appendChild(list);
    }
    if (!withItems.length) body.appendChild(h('p', { class: 'muted', text: 'The question bank is empty.' }));
    const all = btn('quiz-all', 'All', 'quiet small', () => { off.clear(); saveOff(off); refresh(); }), none = btn('quiz-none', 'None', 'quiet small', () => { for (const k of withItems) off.add(k); saveOff(off); refresh(); });
    const roleNote = BL.role() && !BL.showAll() ? h('label', { class: 'check small', id: 'quiz-role-note' }, (() => { const c = h('input', { type: 'checkbox', id: 'quiz-allroles' }); c.checked = !!BL.store.get('quizAllRoles', false); c.addEventListener('change', () => { BL.store.set('quizAllRoles', c.checked); menu(wrap); }); return c; })(),
      nHidden ? 'Show the ' + nHidden + ' topics of other pathways' : 'Showing the topics of every pathway') : null;
    return BL.ui.panel('Topics', [roleNote, body, h('p', { class: 'small dim', text: 'Tick the topics the practice modes and papers draw from; “Select” an area with its box. The bar is how much of the topic you have tried; the figure is your accuracy over all attempts, then tried of total items. Click it for ten questions on that topic. Your ticks are saved.' })],
      { id: 'quiz-topics', actions: [all, none] });
  }

  // ---------- one item at a time ----------
  const ABC = 'ABCDEFGH';
  function renderMcq(q, host, o) {
    // o: { onAnswer(ok, choice), reveal: show the key at once, chosen, exam: no feedback, order }
    const order = o.order || shuffle(range(q.o.length));
    const stem = h('p', { class: 'q-stem', html: q.q }), box = h('div', { class: 'opts' }), exp = h('div', { class: 'explain stack', hidden: true });
    const btns = [];
    order.forEach((oi, k) => {
      const b = h('button', { class: 'opt', type: 'button', id: 'opt-' + k, 'data-i': String(oi) }, h('span', { class: 'key', text: ABC[k] }), h('span', { html: q.o[oi] }), h('span', { class: 'qz-ic', 'aria-hidden': 'true' }));
      b.addEventListener('click', () => choose(oi));
      btns.push(b); box.appendChild(b);
    });
    function show(choice) {
      for (const b of btns) {
        const i = +b.getAttribute('data-i'); b.disabled = true;
        const slot = b.lastChild;
        if (i === q.a) { b.classList.add('right'); slot.appendChild(BL.ui.icon('check', { size: 18, stroke: 2.4 })); slot.setAttribute('title', 'Correct answer'); }
        else if (i === choice) { b.classList.add('wrong'); slot.appendChild(BL.ui.icon('close', { size: 18, stroke: 2.4 })); slot.setAttribute('title', 'Your answer'); }
        else b.classList.add('faded');
      }
      BL.clear(exp);
      const see = SEE[q.t], good = choice === q.a;
      const why = h('div', { class: 'qz-explain' }, h('p', { class: 'prose', html: q.x || '' }), see ? h('p', { class: 'small' }, 'See it for yourself in ', h('a', { href: '#' + see[0], text: see[1] }), '.') : null);
      // rapid fire keeps a right answer short (the reason is one click away); a wrong one always shows the worked explanation
      exp.appendChild(BL.ui.callout(good ? 'good' : choice === undefined || choice === null ? 'note' : 'warn', o.compact && good ? h('details', { class: 'qz-why', id: 'quiz-why' }, h('summary', { text: 'Why it is right' }), why) : why,
        { title: good ? 'Correct' : choice === undefined || choice === null ? 'Not answered' : 'Not correct' }));
      exp.hidden = false;
    }
    function mark(oi) { for (const b of btns) { const on = +b.getAttribute('data-i') === oi; b.setAttribute('aria-pressed', String(on)); } }
    function choose(oi) {
      if (o.exam) { mark(oi); o.onAnswer(null, oi); return; }
      show(oi); announce(oi === q.a ? 'Correct' : 'Not quite: the answer is ' + ABC[order.indexOf(q.a)]); o.onAnswer(oi === q.a, oi);
    }
    host.appendChild(stem); host.appendChild(box); host.appendChild(exp);
    if (o.reveal) show(o.chosen);
    else if (o.exam && o.chosen !== undefined && o.chosen !== null) mark(o.chosen);
    return { order: order, pick: k => { if (btns[k] && !btns[k].disabled) btns[k].click(); } };
  }
  const SEE = { photon: ['bench-atten', 'the attenuation bench'], charged: ['bench-edepth', 'the electron depth-dose bench'], quantities: ['bench-kerma', 'kerma and dose on the bench'],
    cavity: ['chamber', 'the chamber lab'], refdos: ['chamber', 'the chamber lab'], linac: ['linac', 'the linac'], xbeam: ['bench-pdd', 'the depth-dose bench'], ebeam: ['bench-edepth', 'the electron bench'],
    proton: ['bench-bragg', 'the Bragg peak bench'], mrl: ['bench-ere', 'the electron return effect'], shield: ['bench-tvl', 'the barrier bench'], mc: ['chamber', 'the Fano test in the chamber lab'] };

  // A worked problem: stem, optional numeric answers, steps revealed one at a time, then a self-mark.
  // With a `num` list there is one box per final number; "Got it" waits until each is right in this attempt ("Partly" and "Not yet" never wait).
  // Without one, an answer that begins with a number gets the one optional box, as before.
  function renderWP(q, host, done) {
    const ents = numEntries(q), single = !ents && !!leadingNumber(q.ans, false), steps = q.steps, right = ents ? ents.map(() => false) : [];
    let shown = 0, gotBtn = null;
    const locked = () => right.some(x => !x);
    const lock = () => { if (gotBtn) { gotBtn.disabled = locked(); const hint = BL.$('wp-lock-hint'); if (hint) hint.hidden = !locked(); } };
    host.appendChild(h('p', { class: 'q-stem', html: q.q }));
    host.appendChild(h('textarea', { class: 'input', id: 'wp-work', rows: '5', placeholder: 'Work it out on paper, or here if you like. Nothing you type leaves this page.', 'aria-label': 'Your working' }));
    if (single) {
      const numBox = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: 'wp-answer', autocomplete: 'off', style: 'max-width:200px', 'aria-label': 'Your final numerical answer' }), verdict = h('div', { id: 'wp-verdict', role: 'status' });
      numBox.addEventListener('input', () => numFlag(numBox, verdict, false));
      host.appendChild(h('div', { class: 'row' }, h('div', { class: 'field' }, h('label', { for: 'wp-answer', text: 'Final answer, number only (optional)' }), numBox), btn('wp-check', 'Check my number', 'small', () => {
        const c = numericCheck(q.ans, numBox.value);
        BL.clear(verdict);
        if (!c || !c.valid) { numFlag(numBox, verdict, true); verdict.appendChild(h('span', null, numMsg())); return; }
        numFlag(numBox, verdict, false);
        verdict.appendChild(BL.ui.badge(c.ok ? 'Matches the quoted answer' : 'Does not match the quoted answer', c.ok ? 'good' : 'bad'));
        verdict.appendChild(h('span', { class: 'small muted', text: ' Accepted within 2% or the last quoted digit, in the units of the solution.' }));
      })));
      host.appendChild(verdict);
    } else if (ents && ents.length) {
      const boxes = [], verdicts = [];
      ents.forEach((e, k) => {
        const box = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: 'wp-num-' + k, autocomplete: 'off', style: 'max-width:200px', 'aria-label': (e.label ? 'Answer ' + e.label : 'Final answer') + (e.unit ? ', in ' + stripTags(e.unit) : '') }), vd = h('div', { id: 'wp-verdict-' + k, role: 'status', class: 'qz-nv' });
        box.addEventListener('input', () => { right[k] = false; numFlag(box, vd, false); BL.clear(vd); lock(); });
        boxes.push(box); verdicts.push(vd);
        host.appendChild(h('div', { class: 'qz-num-row' }, h('div', { class: 'field' }, h('label', { for: 'wp-num-' + k, text: e.label ? 'Answer ' + e.label : 'Final answer' }), h('div', { class: 'input-unit', style: 'max-width:300px' }, box, e.unit ? h('span', { html: e.unit }) : null)), vd));
      });
      host.appendChild(h('div', { class: 'row' }, btn('wp-check', ents.length > 1 ? 'Check my numbers' : 'Check my number', 'small', () => {
        ents.forEach((e, k) => {
          const c = entryCheck(e, boxes[k].value), vd = verdicts[k];
          BL.clear(vd);
          if (!c || !c.valid) { right[k] = false; numFlag(boxes[k], vd, true); vd.appendChild(h('span', null, numMsg())); return; }
          numFlag(boxes[k], vd, false); right[k] = c.ok;
          vd.appendChild(BL.ui.badge(c.ok ? 'Matches the quoted answer' : 'Does not match the quoted answer', c.ok ? 'good' : 'bad'));
        });
        lock();
      }), h('span', { class: 'small muted', text: 'Each number is accepted within 2% or the last quoted digit, in the units shown.' })));
    }
    const list = h('div', { class: 'steps', id: 'wp-steps' }), after = h('div', { class: 'stack', hidden: true });
    host.appendChild(list);
    const nextBtn = btn('wp-next', 'Show step 1 of ' + steps.length, 'small', () => reveal(shown + 1)), allBtn = btn('wp-all', 'Show the whole solution', 'small', () => reveal(steps.length));
    host.appendChild(h('div', { class: 'row' }, nextBtn, allBtn));
    host.appendChild(after);
    function reveal(upTo) {
      while (shown < upTo && shown < steps.length) { shown++; list.appendChild(h('div', { class: 'step done' }, h('h4', { text: 'Step ' + shown }), h('div', { class: 'prose', html: steps[shown - 1] }))); }
      if (shown >= steps.length) {
        nextBtn.hidden = true; allBtn.hidden = true;
        after.appendChild(callout2('Answer', q.ans));
        if (q.x) after.appendChild(h('div', { class: 'explain' }, h('div', { class: 'legend', text: 'Notes and common mistakes' }), h('p', { class: 'prose', html: q.x })));
        after.appendChild(h('div', { class: 'legend', text: 'How did it go? Be honest: this is how the item is scheduled for review.' }));
        const marks = [];
        const mk = (id, text, g, cls) => { const b = btn(id, text, cls, () => { if (b.disabled) return; for (const x of marks) x.disabled = true; done(g); }); marks.push(b); return b; };
        mk('wp-got', 'Got it', 2, 'primary'); mk('wp-part', 'Partly', 1); mk('wp-not', 'Not yet', 0);
        gotBtn = marks[0];
        after.appendChild(h('div', { class: 'row' }, marks));
        if (right.length) after.appendChild(h('p', { class: 'small muted', id: 'wp-lock-hint', text: 'Check your numbers above, and get each one right, to use “Got it”. “Partly” and “Not yet” are always open.' }));
        lock();
        after.hidden = false;
        announce('The whole solution is shown');
      } else nextBtn.textContent = 'Show step ' + (shown + 1) + ' of ' + steps.length;
    }
  }
  // A written question, marked by the candidate against the marking points.
  function renderSA(q, host, done) {
    host.appendChild(h('p', { class: 'q-stem', html: q.q }));
    const ta = h('textarea', { class: 'input', id: 'written-answer', rows: '8', placeholder: 'Write your answer as you would in the examination, about ' + (marksOf(q) * 20) + ' words. Nothing you type leaves this page.', 'aria-label': 'Your answer' });
    host.appendChild(ta);
    const after = h('div', { class: 'stack', hidden: true }), m = marksOf(q);
    const show = btn('written-mark', 'Show the marking points', 'primary', () => { after.hidden = false; show.hidden = true; ta.readOnly = true; announce('The marking points are shown'); });
    host.appendChild(h('div', null, show));
    const boxes = [], total = h('b', { class: 'num', id: 'written-total', text: '0 / ' + m });
    const score = () => Math.min(m, boxes.filter(b => b.checked).length);
    after.appendChild(h('div', { class: 'legend', text: 'Tick each point your answer made' }));
    q.points.forEach((p, k) => { const cb = h('input', { type: 'checkbox', id: 'pt-' + k }); cb.addEventListener('change', () => { total.textContent = score() + ' / ' + m; }); boxes.push(cb); after.appendChild(h('label', { class: 'check', style: 'align-items:flex-start' }, cb, h('span', { html: p }))); });
    after.appendChild(h('div', { class: 'row' }, h('span', { class: 'legend', text: 'Your mark' }), total));
    if (q.x) after.appendChild(callout2('A model answer', q.x));
    const rb = btn('written-done', 'Record my mark', 'primary', () => { rb.disabled = true; const s = score(); done(gradeOfFraction(s / m), { score: s }); });
    after.appendChild(h('div', { class: 'row' }, rb));
    host.appendChild(after);
  }
  // A finished item shown for review: no interaction. chosen: the option the trainee picked (multiple choice), if known.
  function reviewCard(q, chosen) {
    const c = h('div', { class: 'card pad stack' }), k = kindOf(q);
    if (k === 'mcq') { renderMcq(q, c, { reveal: true, chosen: chosen === undefined ? null : chosen, order: range(q.o.length), onAnswer() {} }); return c; }
    c.appendChild(h('div', { class: 'row' }, h('span', { class: 'chip', text: KIND[k] + ' · ' + marksOf(q) + ' marks' }), h('span', { class: 'chip', text: topicInfo(q.t).name })));
    c.appendChild(h('p', { class: 'q-stem', html: q.q }));
    if (k === 'sa') { c.appendChild(h('ul', null, q.points.map(p => h('li', { html: p })))); if (q.x) c.appendChild(callout2('A model answer', q.x)); }
    else { c.appendChild(h('ol', null, q.steps.map(p => h('li', { html: p })))); c.appendChild(callout2('Answer', q.ans)); if (q.x) c.appendChild(h('p', { class: 'small muted', html: q.x })); }
    return c;
  }

  // ---------- a practice set with feedback ----------
  // What a set may move: accuracy by topic, the review schedule, module progress. Taken before the set and compared after it.
  function snapshot(items) {
    const st = BL.quizStats(), r = rec(), topics = {}, srs = {}, mods = {};
    for (const q of items) {
      if (!topics[q.t]) { const t = st.topics[q.t]; topics[q.t] = { attempts: t.attempts, correct: t.correct, tried: t.tried, total: t.total }; }
      const e = r.srs[q.id]; srs[q.id] = e ? { box: e.box, done: !!e.done } : null;
    }
    try {
      if (BL.syllabus && BL.syllabus.visible && BL.moduleProgress) {
        const keys = Object.keys(topics);
        for (const m of BL.syllabus.visible(true)) { const tp = Array.isArray(m.topics) && m.topics.length ? m.topics.map(String) : [String(m.id)]; if (tp.some(t => keys.indexOf(t) >= 0)) mods[m.id] = { title: m.title || m.id, v: BL.moduleProgress(m).value }; }
      }
    } catch (e) { /* module progress is optional here */ }
    return { topics: topics, srs: srs, mods: mods, due: dueItems().length };
  }
  function movedSince(snap, items) {
    const st = BL.quizStats(), r = rec(), out = { topics: [], up: 0, retired: 0, again: 0, dueA: snap.due, dueB: dueItems().length, mods: [] };
    for (const t of Object.keys(snap.topics)) {
      const a = snap.topics[t], b = st.topics[t];
      out.topics.push({ key: t, name: topicInfo(t).name, a: a.attempts ? a.correct / a.attempts : null, b: b.attempts ? b.correct / b.attempts : null, tried: b.tried, total: b.total });
    }
    for (const q of items) {
      const a = snap.srs[q.id], e = r.srs[q.id];
      if (!e) continue;
      if (e.done && !(a && a.done)) out.retired++; else if (e.box === 0 && !e.done) out.again++; else if (!a || e.box > a.box) out.up++;
    }
    try {
      const all = BL.syllabus && BL.syllabus.all ? BL.syllabus.all() : [];
      for (const id of Object.keys(snap.mods)) { const m = all.find(x => String(x.id) === id); if (!m) continue; const v = BL.moduleProgress(m).value; if (Math.abs(v - snap.mods[id].v) > 0.004) out.mods.push({ id: id, name: snap.mods[id].title, a: snap.mods[id].v, b: v }); }
    } catch (e) { /* module progress is optional here */ }
    return out;
  }
  function movedPanel(mv, bestRun) {
    const pct = v => (v === null ? '–' : Math.round(100 * v) + '%');
    const delta = (a, b) => {
      if (a === null && b !== null) return BL.ui.badge('New', 'accent');
      if (a === null || b === null) return h('span');
      const d = Math.round(100 * b) - Math.round(100 * a);
      return d > 0 ? h('span', { class: 'chip good' }, BL.ui.icon('chevron-up', { size: 13, stroke: 2.4 }), '+' + d + ' pts') : d < 0 ? h('span', { class: 'chip warn' }, BL.ui.icon('chevron-down', { size: 13, stroke: 2.4 }), '−' + Math.abs(d) + ' pts') : h('span', { class: 'chip', text: 'No change' });
    };
    // the topics that moved most first; at most eight (the rest are in the table by topic)
    const size = t => (t.a === null ? (t.b === null ? -1 : 0.5) : t.b === null ? -1 : Math.abs(t.b - t.a));
    const tops = mv.topics.slice().sort((x, y) => size(y) - size(x)), shown = tops.slice(0, 8);
    const rows = [h('div', { class: 'qz-mv-h', text: 'Accuracy by topic, all attempts' + (tops.length > 8 ? ' (the eight that moved most)' : '') })];
    for (const t of shown) rows.push(h('div', { class: 'qz-mv', 'data-topic': t.key }, h('span', { text: t.name }), h('span', { class: 'qz-mv-n', text: pct(t.a) + ' → ' + pct(t.b) }), delta(t.a, t.b)));
    if (mv.mods.length) {
      rows.push(h('div', { class: 'qz-mv-h', text: 'Syllabus progress' }));
      for (const m of mv.mods) rows.push(h('div', { class: 'qz-mv' }, h('a', { href: '#module-' + m.id, text: m.name }), h('span', { class: 'qz-mv-n', text: pct(m.a) + ' → ' + pct(m.b) }), delta(m.a, m.b)));
    }
    const sched = [mv.up ? mv.up + ' moved up the review schedule' : '', mv.retired ? mv.retired + ' retired from it' : '', mv.again ? mv.again + ' come back at once' : ''].filter(Boolean);
    rows.push(h('div', { class: 'qz-mv-h', text: 'Review' }));
    rows.push(h('div', { class: 'qz-mv' }, h('span', { text: sched.length ? sched.join('; ') + '.' : 'Nothing moved in the review schedule.' }), h('span', { class: 'qz-mv-n', text: 'due today ' + mv.dueA + ' → ' + mv.dueB }), mv.dueB < mv.dueA ? BL.ui.badge('Fewer due', 'good') : h('span')));
    if (bestRun > 0) rows.push(h('div', { class: 'qz-mv-h', text: 'Streak' }), h('div', { class: 'qz-mv' }, h('span', { text: 'Longest run of right answers in this set' }), h('span', { class: 'qz-mv-n', text: bestRun + ' in a row' }), bestRun >= 10 ? BL.ui.badge('Ten in a row', 'good') : h('span')));
    return BL.ui.panel('What moved', h('div', { class: 'qz-moved', id: 'quiz-moved' }, rows), { id: 'quiz-moved-panel' });
  }
  function session(wrap, items, o) {
    o = o || {};
    if (!items.length) { BL.toast('No questions to show.'); return; }
    stopAll(); Q.lastItems = items;
    const back = o.back || (() => menu(wrap));
    let i = 0, answered = false, cur = null, run = 0, bestRun = 0, autoT = 0;
    const results = [], snap = snapshot(items), rapid = !!o.rapid, auto = rapid && optsOf().auto !== false;
    const head = h('div', { class: 'qz-prog' }), body = h('div', { class: 'card qz-card stack' }), foot = h('div', { class: 'qz-foot' });
    BL.clear(wrap); wrap.classList.toggle('qz-rapid', rapid); wrap.appendChild(head); wrap.appendChild(body); wrap.appendChild(foot);
    const stopAuto = () => { if (autoT) { clearTimeout(autoT); autoT = 0; const a = BL.$('quiz-auto-note'); if (a) a.remove(); } };
    const key = ev => {
      if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
      const k = String(ev.key || '').toLowerCase(), n = '12345678'.indexOf(k) >= 0 ? '12345678'.indexOf(k) : 'abcdefgh'.indexOf(k);
      if (n >= 0 && n < 8 && cur && !answered) { cur.pick(n); ev.preventDefault(); } else if ((k === 'enter' || k === 'arrowright') && answered) { next(); ev.preventDefault(); } else if (autoT) stopAuto();
    };
    document.addEventListener('keydown', key);
    cleanup = () => { stopAuto(); document.removeEventListener('keydown', key); };
    const streakChip = () => h('span', { class: 'qz-streak' + (run >= 5 ? ' hot' : ''), id: 'quiz-streak', title: 'Right answers in a row; your longest in this set is ' + bestRun }, BL.ui.icon('bolt', { size: 15 }), 'Streak', h('b', { text: String(run) }), bestRun > run ? h('span', { class: 'dim', text: 'best ' + bestRun }) : null);
    function show() {
      const q = items[i], k = kindOf(q), r = rec();
      answered = false; cur = null; stopAuto();
      BL.clear(head); BL.clear(body); BL.clear(foot);
      head.appendChild(h('div', { class: 'qz-top' }, h('div', { class: 'grow' }, h('div', { class: 'wb-eyebrow legend', text: o.title || 'Questions' }), h('h3', { id: 'quiz-count', text: 'Question ' + (i + 1) + ' of ' + items.length + (k === 'mcq' ? '' : ' · ' + marksOf(q) + ' marks') })),
        streakChip(), btn('quiz-quit', 'Leave', 'quiet small', back, 'close')));
      const pb = BL.pg.bar(i / items.length); pb.setAttribute('role', 'progressbar'); pb.setAttribute('aria-label', 'Questions answered'); pb.setAttribute('aria-valuenow', String(i)); pb.setAttribute('aria-valuemin', '0'); pb.setAttribute('aria-valuemax', String(items.length));
      head.appendChild(pb);
      const nextBtn = btn('quiz-next', i === items.length - 1 ? 'Finish' : 'Next', 'primary', next, 'arrow-right');
      nextBtn.disabled = true;
      let choice;
      const done = (grade, extra) => {
        if (answered) return; answered = true; record(q, grade, extra); results.push({ q: q, grade: grade, choice: choice }); nextBtn.disabled = false; nextBtn.focus();
        run = grade === 2 ? run + 1 : 0; bestRun = Math.max(bestRun, run);
        const chip = BL.$('quiz-streak'); if (chip) { chip.replaceWith(streakChip()); if (run && run % 5 === 0) BL.ui.celebrate(BL.$('quiz-streak'), 'small'); }
        if (run > 0 || grade < 2) mission('progress', 'questions-tenrow', Math.min(1, run / 10), run + ' in a row');
        if (run >= 10) mission('complete', 'questions-tenrow', { stars: run >= 20 ? 3 : run >= 15 ? 2 : 1, value: run, note: 'Right in a row' });
        if (auto && grade === 2 && i < items.length) {
          const ms = 1600, note = h('span', { class: 'qz-auto', id: 'quiz-auto-note' }, h('span', { class: 'qz-auto-bar', 'aria-hidden': 'true' }, h('i')), h('span', { text: 'Next in a moment' }), h('button', { type: 'button', class: 'btn small quiet', id: 'quiz-stay', text: 'Stay', on: { click: stopAuto } }));
          note.firstChild.firstChild.style.setProperty('--qz-auto', ms + 'ms');
          foot.insertBefore(note, nextBtn);
          autoT = setTimeout(() => { autoT = 0; next(); }, ms);
        }
      };
      body.appendChild(h('div', { class: 'qz-chips' }, h('span', { class: 'chip', text: KIND[k] }), h('span', { class: 'chip', text: topicInfo(q.t).name }), k === 'mcq' && LEVEL[q.lv] ? h('span', { class: 'chip', text: LEVEL[q.lv] }) : null));
      if (k === 'mcq') cur = renderMcq(q, body, { compact: rapid, onAnswer(ok, c) { choice = c; done(ok ? 2 : 0); } });
      else if (k === 'wp') renderWP(q, body, done); else renderSA(q, body, done);
      body.addEventListener('click', ev => { if (autoT && ev.target && ev.target.closest && ev.target.closest('summary, a, textarea')) stopAuto(); });
      const fb = h('input', { type: 'checkbox', id: 'quiz-flag' }); fb.checked = flagged(q, r); fb.addEventListener('change', () => { stopAuto(); flag(q.id, fb.checked); });
      foot.appendChild(h('label', { class: 'check small muted' }, fb, 'Flag to come back to'));
      foot.appendChild(h('span', { class: 'grow qz-hint', style: 'flex:1', text: k === 'mcq' ? 'Keys: A to D or 1 to 4 to answer, Enter for the next question.' : '' }));
      foot.appendChild(nextBtn);
      window.scrollTo(0, 0);
    }
    function next() { if (!answered) return; stopAuto(); i++; if (i >= items.length) summary(wrap, results, o.title, back, { snap: snap, bestRun: bestRun, rapid: rapid, review: !!o.review, items: items }); else show(); }
    show();
  }
  function summary(wrap, results, title, back, x) {
    stopAll();
    BL.clear(wrap); wrap.classList.remove('qz-rapid');
    x = x || {};
    const ok = results.filter(r => r.grade === 2).length, part = results.filter(r => r.grade === 1).length, by = {};
    for (const r of results) { const b = by[r.q.t] || (by[r.q.t] = [0, 0]); b[1]++; if (r.grade === 2) b[0]++; }
    // missions that a finished set can complete
    if (x.rapid && results.length >= 5 && results.length >= Math.min(20, (x.items || results).length)) mission('complete', 'questions-rapid', { stars: ok >= 18 ? 3 : ok >= 15 ? 2 : 1, value: ok, unit: 'of ' + results.length, note: 'Right' });
    if (x.review && results.length && !dueItems().length) mission('complete', 'questions-review', { stars: 3, value: results.length, note: 'Reviewed' });
    const head = h('header', { class: 'pg-head' }, h('div', { class: 'pg-head-main' }, h('div', { class: 'wb-eyebrow legend', text: title || 'Questions' }), h('h2', { class: 'pg-title', id: 'quiz-score', text: ok + ' of ' + results.length + ' right' + (part ? ' (' + part + ' partly)' : '') }),
      x.bestRun ? h('p', { class: 'pg-sub', id: 'quiz-best-run', text: 'Longest run: ' + x.bestRun + ' in a row.' }) : null));
    wrap.appendChild(head);
    wrap.appendChild(BL.ui.tiles([BL.ui.tile({ id: 'qz-s-right', label: 'Right', value: ok, state: ok === results.length ? 'good' : '' }), BL.ui.tile({ id: 'qz-s-part', label: 'Partly right', value: part }), BL.ui.tile({ id: 'qz-s-wrong', label: 'Not yet', value: results.length - ok - part }),
      BL.ui.tile({ id: 'qz-s-pct', label: 'Score', value: results.length ? Math.round(100 * ok / results.length) : 0, unit: '%' })]));
    if (results.length && ok === results.length) BL.ui.celebrate(head, 'big', { origin: BL.$('quiz-score') || head });
    const topicRows = Object.keys(by).map(t => ({ label: topicInfo(t).name, value: by[t][1] ? by[t][0] / by[t][1] : 0, text: by[t][0] + ' / ' + by[t][1] }));
    const tb = BL.ui.table({ id: 'quiz-by-topic', columns: [{ key: 't', label: 'Topic' }, { key: 'n', label: 'Right', num: true }], rows: Object.keys(by).map(t => [topicInfo(t).name, by[t][0] + ' / ' + by[t][1]]) });
    const missed = results.filter(r => r.grade < 2);
    let moved = null; try { if (x.snap) moved = movedPanel(movedSince(x.snap, x.items || results.map(r => r.q)), x.bestRun || 0); } catch (e) { console.error(e); }
    wrap.appendChild(h('div', { class: 'qz-res' },
      h('div', { class: 'stack' }, missed.length ? h('div', { class: 'wb-eyebrow legend', text: 'The ones to look at again (they will come back in the review schedule)' }) : BL.ui.callout('good', 'Nothing to review: every answer was right.'), missed.slice(0, 30).map(r => reviewCard(r.q, r.choice))),
      h('div', { class: 'stack' }, moved, BL.ui.panel('By topic', [PGQ().bars(topicRows, { label: 'Right answers by topic' }), tb], { id: 'quiz-topic-panel' }),
        h('div', { class: 'row' }, btn('quiz-again', 'Back to the question menu', 'primary', back || (() => menu(wrap))), x.rapid ? btn('quiz-rapid-again', 'Another round', '', () => BL.go('questions-rapid'), 'repeat') : null))));
    window.scrollTo(0, 0);
  }

  // ---------- timers ----------
  // total: seconds to count down from, or null for an untimed paper, which counts up (onTick gets the time taken) and never ends by itself.
  function startClock(total, onTick, onEnd) {
    let left = total === null ? Infinity : total, used = 0;
    const t = setInterval(() => {
      used += Q.tickStep;
      if (total === null) { onTick(used); return; }
      left -= Q.tickStep; onTick(Math.max(0, left)); if (left <= 0) { clearInterval(t); onEnd(); }
    }, Q.tickMs);
    return { stop: () => clearInterval(t), left: () => left, used: () => used };
  }
  const taken = (clk, total) => (total === null ? clk.used() : total - Math.max(0, clk.left()));
  // tx: the time choice used (a paper at standard time leaves it out, so older and standard records look the same)
  function recordPaper(kind, title, score, max, secs, tx) {
    const r = rec(), p = { t: Date.now(), kind: kind, title: title, score: score, max: max, secs: secs };
    if (tx !== undefined && tx !== 1) p.tx = tx;
    r.papers.push(p); if (r.papers.length > 40) r.papers = r.papers.slice(-40); save(r);
  }
  // The results page of a timed paper or oral: rows = [{ q, got, max }].
  // The results page of a timed paper or oral: rows = [{ q, got, max }].
  function examSummary(wrap, info) {
    stopAll(); BL.clear(wrap);
    const score = info.rows.reduce((a, x) => a + x.got, 0), max = info.rows.reduce((a, x) => a + x.max, 0), pc = max ? Math.round(100 * score / max) : 0;
    if (info.rows.length) mission('complete', 'questions-paper', { stars: pc >= 70 ? 3 : pc >= 50 ? 2 : 1, value: pc, unit: '%', note: info.title });
    wrap.appendChild(h('header', { class: 'pg-head' }, h('div', { class: 'pg-head-main' }, h('div', { class: 'wb-eyebrow legend', text: info.title }), h('h2', { class: 'pg-title', id: 'exam-score', text: score + ' of ' + max + (info.unit || ' marks') + ' (' + pc + '%)' }),
      h('p', { class: 'pg-sub', text: 'Practice in the style of the examination, not an official paper' + (info.secs ? '; time used ' + mmss(info.secs) : '') + '. ' + (info.timeText ? 'Time: ' + info.timeText + '. ' : '')
        + (info.nums ? 'Numbers right: ' + info.nums.reduce((a, x) => a + x.k, 0) + ' of ' + info.nums.reduce((a, x) => a + x.n, 0) + ' (the marks are your own). ' : '') + 'A percentage here does not predict a result.' }))));
    wrap.appendChild(BL.ui.tiles([BL.ui.tile({ id: 'qz-e-score', label: 'Score', value: score + ' / ' + max }), BL.ui.tile({ id: 'qz-e-pct', label: 'Percentage', value: pc, unit: '%' }),
      BL.ui.tile({ id: 'qz-e-items', label: info.unit && /question/.test(info.unit) ? 'Questions' : 'Items', value: info.rows.length }), info.secs ? BL.ui.tile({ id: 'qz-e-time', label: 'Time used', value: mmss(info.secs), unit: 'min' }) : null].filter(Boolean)));
    const tab = (name, keyOf, labelOf, id) => {
      const by = new Map();
      for (const x of info.rows) { const k = keyOf(x.q); const b = by.get(k) || { got: 0, max: 0, n: 0 }; b.got += x.got; b.max += x.max; b.n++; by.set(k, b); }
      const list = Array.from(by.entries()).sort((x, y) => (x[1].max ? x[1].got / x[1].max : 0) - (y[1].max ? y[1].got / y[1].max : 0));
      const rows = list.map(([k, b]) => [labelOf(k), b.got + ' / ' + b.max, (b.max ? Math.round(100 * b.got / b.max) : 0) + '%']);
      const bars = list.map(([k, b]) => ({ label: labelOf(k), value: b.max ? b.got / b.max : 0, text: (b.max ? Math.round(100 * b.got / b.max) : 0) + '%', sub: b.got + ' of ' + b.max })),
        t = BL.ui.table({ id: id, columns: [{ key: 'a', label: name.replace(/^By /, '') }, { key: 'b', label: 'Marks', num: true }, { key: 'c', label: 'Share', num: true }], rows: rows });
      return BL.ui.panel(name, [PGQ().bars(bars, { label: name }), t], { id: id + '-panel' });
    };
    const side = [];
    if (info.group) side.push(tab(info.groupLabel || 'By content area', q => { const g = info.group(q); return g === null || g === undefined ? 'other' : g; }, g => (g === 'other' ? 'Other' : info.groupName(g)), 'exam-by-group'));
    side.push(tab('By topic', q => q.t, k => topicInfo(k).name, 'exam-by-topic'));
    if (info.levels) side.push(tab('By level', q => q.lv, k => LEVEL[k] || 'Unknown', 'exam-by-level'));
    if (info.nums) side.push(BL.ui.panel('Numbers right', BL.ui.table({ id: 'exam-numbers', columns: [{ key: 'q', label: 'Question' }, { key: 'n', label: 'Numbers right', num: true }], rows: info.nums.map(x => ['Question ' + (x.j + 1), x.k + ' of ' + x.n]) }), { id: 'exam-numbers-panel' }));
    const missed = info.rows.filter(x => x.got < x.max).slice(0, 40);
    wrap.appendChild(h('div', { class: 'qz-res' }, h('div', { class: 'stack' }, h('div', { class: 'wb-eyebrow legend', text: missed.length ? 'Where marks were lost' : 'Full marks' }), missed.map(x => reviewCard(x.q, x.choice))),
      h('div', { class: 'stack' }, side, h('div', { class: 'row' }, btn('quiz-again', 'Back to the question menu', 'primary', () => menu(wrap)), btn('go-dash', 'Dashboard', '', () => dashboardView(wrap), 'chart')))));
    window.scrollTo(0, 0);
  }

  // ---------- a timed block of multiple-choice questions ----------
  function mcqExam(wrap, cfg) {
    stopAll(); Q.lastItems = cfg.items;
    const qs = cfg.items, n = qs.length, ans = new Array(n).fill(undefined), orders = qs.map(q => shuffle(range(q.o.length))), review = new Array(n).fill(false);
    const total = cfg.minutes === null || cfg.minutes === undefined ? null : cfg.minutes * 60;     // null: untimed
    let i = 0, finished = false, clk = null;
    const head = h('div', { class: 'qz-top' }), body = h('div', { class: 'card qz-card stack' }), nav = h('div', { class: 'quiz-nav', role: 'group', 'aria-label': 'Questions in this paper' }), foot = h('div', { class: 'qz-foot' });
    BL.clear(wrap); wrap.appendChild(head); wrap.appendChild(body); wrap.appendChild(foot); wrap.appendChild(nav);
    const clock = h('b', { class: 'quiz-clock', id: 'paper-clock', text: mmss(total === null ? 0 : total) }), lowSet = left => { if (total !== null && clock.parentNode && clock.parentNode.classList) clock.parentNode.classList.toggle('low', left <= 60); };
    const onTick = left => { clock.textContent = mmss(left); lowSet(left); };
    clk = startClock(total, onTick, () => hand(true));
    cleanup = () => clk.stop();
    Q.active = { kind: cfg.kind, hand: () => hand(true), answers: ans };
    function drawNav() {
      BL.clear(nav);
      qs.forEach((q, j) => nav.appendChild(h('button', { class: 'btn small' + (j === i ? ' primary' : '') + (ans[j] !== undefined ? ' has-answer' : '') + (review[j] ? ' to-review' : ''), type: 'button', id: 'nav-' + j, text: String(j + 1) + (ans[j] === undefined ? '' : ' ·') + (review[j] ? ' ?' : ''), on: { click: () => { i = j; drawQ(); } } })));
    }
    function drawQ() {
      BL.clear(head); BL.clear(body); BL.clear(foot);
      head.appendChild(h('div', { class: 'grow' }, h('div', { class: 'wb-eyebrow legend', text: cfg.title }), h('h3', { text: 'Question ' + (i + 1) + ' of ' + n }), h('div', { class: 'small dim', text: cfg.groupName(cfg.group(qs[i])) })));
      head.appendChild(h('div', { class: 'qz-clock', role: 'timer', 'aria-live': 'off' }, h('span', { class: 'small', text: total === null ? 'Time taken' : 'Time left' }), clock)); lowSet(clk ? clk.left() : 999);
      renderMcq(qs[i], body, { exam: true, order: orders[i], chosen: ans[i], onAnswer(ok, choice) { ans[i] = choice; drawNav(); } });
      const rv = h('input', { type: 'checkbox', id: 'paper-review' }); rv.checked = review[i]; rv.addEventListener('change', () => { review[i] = rv.checked; drawNav(); });
      foot.appendChild(btn('paper-prev', 'Previous', '', () => { i--; drawQ(); })); foot.lastChild.disabled = i === 0;
      foot.appendChild(btn('paper-next', 'Next', '', () => { i++; drawQ(); })); foot.lastChild.disabled = i === n - 1;
      foot.appendChild(h('label', { class: 'check small muted' }, rv, 'Mark for review'));
      foot.appendChild(h('span', { class: 'grow' }));
      foot.appendChild(btn('paper-hand', 'Hand in', 'primary', () => { const blank = ans.filter(a => a === undefined).length; if (blank && !foot.getAttribute('data-sure')) { foot.setAttribute('data-sure', '1'); BL.toast(blank + ' unanswered. Press Hand in again to finish anyway.'); return; } hand(false); }));
      drawNav(); window.scrollTo(0, 0);
    }
    function hand(timeUp) {
      if (finished) return; finished = true; clk.stop();
      const rows = qs.map((q, j) => { const ok = ans[j] === q.a; if (ans[j] !== undefined) record(q, ok ? 2 : 0); return { q: q, got: ok ? 1 : 0, max: 1, choice: ans[j] }; });
      const secs = taken(clk, total), sc = rows.reduce((a, x) => a + x.got, 0);
      recordPaper(cfg.kind, cfg.title, sc, n, secs, cfg.tx);
      examSummary(wrap, { title: cfg.title + (timeUp ? ' (time up)' : ''), rows: rows, secs: secs, unit: ' questions', group: cfg.group, groupName: cfg.groupName, levels: true, timeText: cfg.timeText });
    }
    drawQ();
  }

  // ---------- a timed written paper, self-marked ----------
  function writtenExam(wrap, cfg) {
    stopAll(); Q.lastItems = cfg.items;
    const qs = cfg.items, n = qs.length, total = cfg.minutes === null || cfg.minutes === undefined ? null : cfg.minutes * 60, texts = qs.map(() => ({ text: '', num: '', nums: [] }));
    if (!n) { BL.toast('Nothing to put in a paper.'); return menu(wrap); }
    let i = 0, finished = false, clk = null;
    const head = h('div', { class: 'qz-top' }), body = h('div', { class: 'card qz-card stack' }), nav = h('div', { class: 'quiz-nav', role: 'group', 'aria-label': 'Questions in this paper' }), foot = h('div', { class: 'qz-foot' });
    BL.clear(wrap); wrap.appendChild(head); wrap.appendChild(body); wrap.appendChild(foot); wrap.appendChild(nav);
    const clock = h('b', { class: 'quiz-clock', id: 'paper-clock', text: mmss(total === null ? 0 : total) }), lowSet = left => { if (total !== null && clock.parentNode && clock.parentNode.classList) clock.parentNode.classList.toggle('low', left <= 60); };
    clk = startClock(total, left => { clock.textContent = mmss(left); lowSet(left); }, () => hand(true));
    cleanup = () => clk.stop();
    Q.active = { kind: cfg.kind, hand: () => hand(true), texts: texts };
    const sumMarks = qs.reduce((a, q) => a + marksOf(q), 0);
    function drawNav() {
      BL.clear(nav);
      qs.forEach((q, j) => nav.appendChild(h('button', { class: 'btn small' + (j === i ? ' primary' : '') + (texts[j].text || texts[j].num || texts[j].nums.some(Boolean) ? ' has-answer' : ''), type: 'button', id: 'nav-' + j, text: String(j + 1), on: { click: () => { i = j; drawQ(); } } })));
    }
    function drawQ() {
      const q = qs[i], k = kindOf(q);
      BL.clear(head); BL.clear(body); BL.clear(foot);
      head.appendChild(h('div', { class: 'grow' }, h('div', { class: 'wb-eyebrow legend', text: cfg.title + ' · ' + sumMarks + ' marks' }), h('h3', { text: 'Question ' + (i + 1) + ' of ' + n + ' · ' + marksOf(q) + ' marks' }), h('div', { class: 'small dim', text: cfg.groupName(cfg.group(q)) })));
      head.appendChild(h('div', { class: 'qz-clock', role: 'timer', 'aria-live': 'off' }, h('span', { class: 'small', text: total === null ? 'Time taken' : 'Time left' }), clock)); lowSet(clk ? clk.left() : 999);
      body.appendChild(h('p', { class: 'q-stem', html: q.q }));
      const ta = h('textarea', { class: 'input', id: 'exam-text', rows: k === 'wp' ? '10' : '9', 'aria-label': 'Your answer', placeholder: k === 'wp' ? 'Show your working. Nothing you type leaves this page.' : 'Write your answer. About ' + (marksOf(q) * 20) + ' words. Nothing you type leaves this page.' });
      ta.value = texts[i].text; ta.addEventListener('input', () => { texts[i].text = ta.value; drawNav(); });
      body.appendChild(ta);
      const ents = k === 'wp' ? numEntries(q) : null;
      // a number that cannot be read is reported beside its box when the box is left; whether it is right is shown only after the paper
      const numBox = (id, label, aria, value, set, unit) => {
        const nb = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: id, autocomplete: 'off', style: 'max-width:200px', 'aria-label': aria }), msg = h('div', { id: id + '-msg', role: 'status', class: 'qz-nv' });
        nb.value = value; nb.addEventListener('input', () => { set(nb.value); numFlag(nb, msg, false); BL.clear(msg); drawNav(); });
        nb.addEventListener('change', () => { BL.clear(msg); if (nb.value.trim() && !leadingNumber(nb.value, true)) { numFlag(nb, msg, true); msg.appendChild(h('span', null, numMsg())); } else numFlag(nb, msg, false); });
        return h('div', { class: 'qz-num-row' }, h('div', { class: 'field' }, h('label', { for: id, text: label }), unit ? h('div', { class: 'input-unit', style: 'max-width:300px' }, nb, h('span', { html: unit })) : nb), msg);
      };
      if (ents && ents.length) ents.forEach((e, kk) => body.appendChild(numBox('exam-num-' + kk, e.label ? 'Answer ' + e.label : 'Final answer', (e.label ? 'Answer ' + e.label : 'Final answer') + (e.unit ? ', in ' + stripTags(e.unit) : ''), texts[i].nums[kk] || '', v => { texts[i].nums[kk] = v; }, e.unit)));
      else if (k === 'wp' && !ents && leadingNumber(q.ans, false)) body.appendChild(numBox('exam-num', 'Final answer, number only (optional)', 'Final numerical answer', texts[i].num, v => { texts[i].num = v; }));
      foot.appendChild(btn('paper-prev', 'Previous', '', () => { i--; drawQ(); })); foot.lastChild.disabled = i === 0;
      foot.appendChild(btn('paper-next', 'Next', '', () => { i++; drawQ(); })); foot.lastChild.disabled = i === n - 1;
      foot.appendChild(h('span', { class: 'grow' }));
      foot.appendChild(btn('paper-hand', 'Hand in and mark', 'primary', () => hand(false)));
      drawNav(); window.scrollTo(0, 0);
    }
    function hand(timeUp) {
      if (finished) return; finished = true; clk.stop();
      const secs = taken(clk, total);
      markPhase(timeUp, secs);
    }
    // After the paper: the marking points and steps as checklists. The candidate marks; the total is added up here.
    function markPhase(timeUp, secs) {
      BL.clear(wrap);
      const marks = qs.map(() => 0), totalEl = h('b', { class: 'num', id: 'exam-total', text: '0 / ' + sumMarks }), cards = [], numRes = [];
      const upd = () => { totalEl.textContent = marks.reduce((a, b) => a + b, 0) + ' / ' + sumMarks; };
      wrap.appendChild(h('div', null, h('div', { class: 'wb-eyebrow legend', text: cfg.title + (timeUp ? ' (time up)' : '') }), h('h2', { class: 'pg-title', text: 'Mark your own paper' }),
        h('p', { class: 'pg-lead', text: 'Tick each marking point your answer earned; do not give yourself a point for something you only half said. For a worked problem, tick the steps your working reached; the marks are shared across the steps. In the style of a written examination, not an official paper.' })));
      qs.forEach((q, j) => {
        const k = kindOf(q), m = marksOf(q), boxes = [], mk = h('b', { class: 'num', text: '0 / ' + m });
        const list = k === 'sa' ? q.points : q.steps;
        const calc = () => { const t = boxes.filter(b => b.checked).length; marks[j] = k === 'sa' ? Math.min(m, t) : Math.round(m * t / list.length); mk.textContent = marks[j] + ' / ' + m; upd(); };
        const card = h('div', { class: 'quiz-mark stack' }, h('div', { class: 'row' }, h('span', { class: 'chip', text: 'Question ' + (j + 1) }), h('span', { class: 'chip', text: m + ' marks' }), h('span', { class: 'chip', text: topicInfo(q.t).name })),
          h('p', { class: 'q-stem', html: q.q }), h('div', { class: 'legend', text: 'What you wrote' }), h('div', { class: 'quiz-given', text: texts[j].text.trim() || '(nothing written)' }));
        if (k === 'wp') {
          const ents = numEntries(q);
          if (ents && ents.length) {
            // each number's verdict beside the steps; the marks below stay the candidate's own
            let nOk = 0;
            ents.forEach((e, kk) => {
              const typed = String(texts[j].nums[kk] || '').trim(), c = typed ? entryCheck(e, typed) : null;
              if (c && c.valid && c.ok) nOk++;
              card.appendChild(h('div', { class: 'row', id: 'mk-num-' + j + '-' + kk }, h('span', { class: 'small' }, (e.label ? e.label + ' ' : '') + 'You entered ' + (typed ? typed + (e.unit ? ' ' : '') : 'nothing'), typed && e.unit ? h('span', { html: e.unit }) : null),
                !typed ? BL.ui.badge('No number entered', 'warn') : !c || !c.valid ? BL.ui.badge('Not a number', 'warn') : BL.ui.badge(c.ok ? 'Matches the quoted answer' : 'Does not match the quoted answer', c.ok ? 'good' : 'bad')));
            });
            numRes.push({ j: j, k: nOk, n: ents.length });
            card.appendChild(h('p', { class: 'small', id: 'mk-nums-' + j, text: 'Numbers right: ' + nOk + ' of ' + ents.length }));
          } else {
            const c = leadingNumber(q.ans, false) && texts[j].num.trim() ? numericCheck(q.ans, texts[j].num) : null;
            if (c && c.valid) card.appendChild(h('div', { class: 'row' }, BL.ui.badge(c.ok ? 'Your number matches the answer' : 'Your number does not match the answer', c.ok ? 'good' : 'bad'), h('span', { class: 'small muted', text: 'You entered ' + texts[j].num.trim() })));
          }
          card.appendChild(callout2('Answer', q.ans));
        }
        card.appendChild(h('div', { class: 'legend', text: k === 'sa' ? 'Marking points: tick those you made' : 'Steps of the solution: tick those your working reached' }));
        list.forEach((p, s) => { const cb = h('input', { type: 'checkbox', id: 'mk-' + j + '-' + s }); cb.addEventListener('change', calc); boxes.push(cb); card.appendChild(h('label', { class: 'check', style: 'align-items:flex-start' }, cb, h('span', { html: p }))); });
        if (q.x) card.appendChild(h('div', { class: 'explain' }, h('p', { class: 'prose', html: q.x })));
        card.appendChild(h('div', { class: 'row' }, h('span', { class: 'legend', text: 'Your mark' }), mk));
        cards.push(card); wrap.appendChild(card);
      });
      wrap.appendChild(h('div', { class: 'row card pad', style: 'position:sticky;bottom:12px;max-width:860px' }, h('span', { class: 'legend', text: 'Total' }), totalEl, h('span', { class: 'grow' }), btn('exam-finish', 'Finish and record', 'primary', () => {
        // the score stays the candidate's own; what goes into the question record is capped at "partly" when a number was not right
        const rows = qs.map((q, j) => { const m = marksOf(q), nr = numRes.find(x => x.j === j); let g = gradeOfFraction(marks[j] / m); if (nr && nr.k < nr.n) g = Math.min(g, 1); record(q, g, { score: marks[j] }); return { q: q, got: marks[j], max: m }; });
        recordPaper(cfg.kind, cfg.title, rows.reduce((a, x) => a + x.got, 0), sumMarks, secs, cfg.tx);
        examSummary(wrap, { title: cfg.title, rows: rows, secs: secs, group: cfg.group, groupName: cfg.groupName, groupLabel: cfg.groupLabel || 'By Key Area', timeText: cfg.timeText, nums: numRes.length ? numRes : null });
      })));
      window.scrollTo(0, 0);
    }
    drawQ();
  }

  // ---------- oral-style prompts ----------
  function oral(wrap, cfg) {
    stopAll(); Q.lastItems = cfg.items;
    const qs = cfg.items, n = qs.length, rows = [], t0 = Date.now(), shortBy = cfg.short > 0 ? cfg.short : 0, think = cfg.think === null || cfg.think === undefined ? null : cfg.think;       // think: seconds, or null when untimed
    let i = 0, clk = null;
    const head = h('div', { class: 'qz-top' }), body = h('div', { class: 'card qz-card stack' });
    BL.clear(wrap); wrap.appendChild(head); wrap.appendChild(body);
    cleanup = () => { if (clk) clk.stop(); };
    Q.active = { kind: cfg.kind };
    function drawQ() {
      const q = qs[i], k = kindOf(q), m = marksOf(q), list = k === 'sa' ? q.points : q.steps;
      if (clk) clk.stop();
      BL.clear(head); BL.clear(body);
      head.appendChild(h('div', { class: 'grow' }, h('div', { class: 'wb-eyebrow legend', text: cfg.title }), h('h3', { id: 'quiz-count', text: 'Prompt ' + (i + 1) + ' of ' + n }), h('div', { class: 'small dim', text: cfg.groupName(cfg.group(q)) })));
      head.appendChild(btn('quiz-quit', 'Leave', 'quiet small', () => menu(wrap), 'close'));
      if (shortBy) body.appendChild(h('p', { class: 'small muted', id: 'oral-short', text: 'This oral is short: the topics ticked have no more prompts in its categories, so it has ' + n + ' prompts, ' + shortBy + ' fewer than the full ten.' }));
      body.appendChild(h('div', { class: 'legend', text: 'The examiner asks' }));
      body.appendChild(h('p', { class: 'q-stem', html: q.q }));
      const thinkEl = h('b', { class: 'quiz-clock', id: 'oral-clock', text: mmss(think === null ? 0 : think) }), msg = h('span', { class: 'small muted', id: 'oral-msg', text: think === null ? 'Think, then answer aloud in full sentences, as you would to an examiner. There is no time limit; time so far:' : 'Think, then answer aloud in full sentences, as you would to an examiner. Time to think:' });
      body.appendChild(h('div', { class: 'row' }, msg, thinkEl));
      const after = h('div', { class: 'stack', hidden: true }), boxes = [], got = h('b', { class: 'num', id: 'oral-total', text: '0 / ' + list.length });
      const reveal = btn('oral-show', 'Show the marking points', 'primary', () => { clk.stop(); after.hidden = false; reveal.hidden = true; msg.textContent = 'Think time ended.'; });
      clk = startClock(think, left => { thinkEl.textContent = mmss(left); if (think !== null && left <= 0) msg.textContent = 'Time to answer aloud. When you have, show the marking points.'; }, () => {});
      body.appendChild(h('div', { class: 'row' }, reveal));
      after.appendChild(h('div', { class: 'legend', text: k === 'sa' ? 'Marking points: tick those your answer made' : 'Steps an examiner would expect: tick those you covered' }));
      list.forEach((p, s) => { const cb = h('input', { type: 'checkbox', id: 'pt-' + s }); cb.addEventListener('change', () => { got.textContent = boxes.filter(b => b.checked).length + ' / ' + list.length; }); boxes.push(cb); after.appendChild(h('label', { class: 'check', style: 'align-items:flex-start' }, cb, h('span', { html: p }))); });
      after.appendChild(h('div', { class: 'row' }, h('span', { class: 'legend', text: 'Points made' }), got));
      if (k === 'wp') after.appendChild(callout2('Answer', q.ans));
      if (q.x) after.appendChild(callout2(k === 'sa' ? 'A model answer' : 'Notes', q.x));
      after.appendChild(h('div', { class: 'row' }, btn('oral-next', i === n - 1 ? 'Finish' : 'Next prompt', 'primary', () => {
        const t = boxes.filter(b => b.checked).length, f = list.length ? t / list.length : 0;
        // no number is typed in an oral, so an item with a number list cannot be recorded as secure from it
        const ne = k === 'wp' ? numEntries(q) : null;
        record(q, ne && ne.length ? Math.min(gradeOfFraction(f), 1) : gradeOfFraction(f), { score: Math.min(m, Math.round(f * m)) });
        rows.push({ q: q, got: t, max: list.length });
        i++;
        if (i >= n) { const secs = Math.round((Date.now() - t0) / 1000); recordPaper(cfg.kind, cfg.title, rows.reduce((a, x) => a + x.got, 0), rows.reduce((a, x) => a + x.max, 0), secs, cfg.tx); examSummary(wrap, { title: cfg.title, rows: rows, unit: ' points', secs: secs, group: cfg.group, groupName: cfg.groupName, groupLabel: 'By area', timeText: cfg.timeText }); } else drawQ();
      })));
      body.appendChild(after);
      window.scrollTo(0, 0);
    }
    drawQ();
  }

  // ---------- dashboard and export ----------
  function dashboardView(wrap) {
    stopAll(); BL.clear(wrap);
    wrap.classList.add('pg');
    const d = dashboard(), r = rec(), st = d.totals;
    const pct = (v, n) => (n ? Math.round(100 * v / n) + '%' : '–');
    wrap.appendChild(PGQ().head({ eyebrow: 'Questions', title: 'Your record', lead: 'Accuracy counts every attempt, with a partly right worked problem or written answer counting a half. Weakest topics come first: the ranking leans towards the middle when there are few attempts, so one lucky answer does not hide a weak topic.' }));
    wrap.appendChild(BL.ui.tiles([BL.ui.tile({ id: 'qz-d-tried', label: 'Attempted', value: st.tried + ' / ' + st.total, sub: pct(st.tried, st.total) + ' of the bank' }),
      BL.ui.tile({ id: 'qz-d-acc', label: 'Accuracy, all attempts', value: st.attempts ? Math.round(100 * st.correct / st.attempts) : '–', unit: st.attempts ? '%' : '', sub: st.attempts + ' attempts' }),
      BL.ui.tile({ id: 'qz-d-due', label: 'Due for review today', value: String(st.due), state: st.due ? 'warn' : '', stateLabel: 'Review' }), BL.ui.tile({ id: 'qz-d-papers', label: 'Timed papers and orals', value: String(r.papers.length) })]));
    wrap.appendChild(h('p', { class: 'small dim', id: 'quiz-dash-rule', text: BL.syllabus && BL.syllabus.progressRule ? BL.syllabus.progressRule : '' }));
    const started = d.topics.filter(x => x.attempts > 0).sort((a, b) => a.smooth - b.smooth), notStarted = d.topics.filter(x => !x.attempts);
    const practise = x => btn('dash-go-' + x.key, 'Practise', 'quiet small', () => { const ix = index(), all = ix.byTopic.get(x.key), m = all.filter(q => kindOf(q) === 'mcq'); session(wrap, draw(m.length >= 4 ? m : all, 10), { title: x.name }); });
    const weak = d.weakest.slice(0, 6);
    const topicTable = BL.ui.table({ id: 'quiz-dash-topics', sortable: true, empty: 'No topics have questions yet.', columns: [{ key: 'name', label: 'Topic', wide: true }, { key: 'tried', label: 'Attempted', num: true, value: x => x._tried }, { key: 'acc', label: 'Accuracy', num: true, value: x => (x._acc === null ? -1 : x._acc) }, { key: 'due', label: 'Due', num: true, value: x => x._due }, { key: 'go', label: 'Practise', sort: false }],
      rows: started.concat(notStarted).map(x => ({ name: x.name, tried: x.tried + ' / ' + x.total, acc: x.attempts ? Math.round(100 * x.acc) + '%' : 'not started', due: String(x.due), go: practise(x), _tried: x.total ? x.tried / x.total : 0, _acc: x.attempts ? x.acc : null, _due: x.due })) });
    const areaBars = d.areas.map(a => ({ label: a.name, value: a.attempts ? a.correct / a.attempts : 0, light: !a.attempts, text: pct(a.correct, a.attempts), sub: a.tried + ' of ' + a.total + ' tried' + (a.due ? ' · ' + a.due + ' due' : '') }));
    const areaTable = BL.ui.table({ id: 'quiz-dash-areas', sortable: true, columns: [{ key: 'name', label: 'Area', wide: true }, { key: 'tried', label: 'Attempted', num: true, value: x => x._t }, { key: 'cov', label: 'Coverage', num: true, value: x => x._c }, { key: 'acc', label: 'Accuracy', num: true, value: x => x._a }, { key: 'due', label: 'Due', num: true, value: x => x._d }],
      rows: d.areas.map(a => ({ name: a.name, tried: a.tried + ' / ' + a.total, cov: pct(a.tried, a.total), acc: pct(a.correct, a.attempts), due: String(a.due), _t: a.tried, _c: a.total ? a.tried / a.total : 0, _a: a.attempts ? a.correct / a.attempts : -1, _d: a.due })) });
    const levelBars = [1, 2, 3].map(k => ({ label: LEVEL[k], value: d.levels[k].n ? d.levels[k].v / d.levels[k].n : 0, light: !d.levels[k].n, text: pct(d.levels[k].v, d.levels[k].n), sub: d.levels[k].n + ' attempts' }));
    const levelTable = BL.ui.table({ id: 'quiz-dash-levels', columns: [{ key: 'l', label: 'Level' }, { key: 'n', label: 'Attempts', num: true }, { key: 'p', label: 'Accuracy', num: true }], rows: [1, 2, 3].map(k => [LEVEL[k], String(d.levels[k].n), pct(d.levels[k].v, d.levels[k].n)]) });
    const recent = r.papers.slice(-10);
    const paperTable = recent.length ? BL.ui.table({ id: 'quiz-dash-papers', columns: [{ key: 'd', label: 'Date' }, { key: 't', label: 'Paper', wide: true }, { key: 's', label: 'Score', num: true }], rows: recent.slice().reverse().map(p => [new Date(p.t).toLocaleDateString('en-AU'), p.title, p.score + ' / ' + p.max + ' (' + pct(p.score, p.max) + ')']) }) : null;
    const trendBox = recent.length >= 2 ? h('div', { id: 'quiz-trend' }) : null;
    const left = h('div', { class: 'stack' }, BL.ui.panel('Weakest topics', weak.length ? [PGQ().bars(weak.map(x => ({ label: x.name, value: x.acc, text: Math.round(100 * x.acc) + '%', sub: x.attempts + ' attempts' })), { label: 'Weakest topics' }), h('p', { class: 'small dim', text: 'Use Practise in the table below.' })] : [h('p', { class: 'muted', text: 'Answer some questions and the topics that need work will appear here.' })], { id: 'quiz-weakest' }),
      BL.ui.panel('By topic, weakest first', topicTable, { id: 'quiz-topic-table-panel' }));
    const right = h('div', { class: 'stack' }, BL.ui.panel('By area', [areaBars.length ? PGQ().bars(areaBars, { label: 'Accuracy by area' }) : null, areaTable], { id: 'quiz-area-panel' }),
      BL.ui.panel('Multiple choice by level', [PGQ().bars(levelBars, { label: 'Accuracy by level' }), levelTable]),
      recent.length ? BL.ui.panel('Recent papers and orals', [trendBox, paperTable]) : null,
      h('div', { class: 'row' }, btn('quiz-again', 'Back to the question menu', 'primary', () => menu(wrap)), btn('go-export', 'Export the record', '', () => exportView(wrap), 'download')));
    wrap.appendChild(h('div', { class: 'split even' }, left, right));
    if (trendBox) {
      const chart = new BL.Chart(trendBox, { aspect: 0.4, maxH: 240, minH: 150 });
      chart.set({ x: { label: 'paper, oldest first', name: 'paper', min: 1, max: Math.max(2, recent.length) }, y: { label: 'Score (%)', unit: '%', min: 0, max: 100 }, series: [{ name: 'Score', color: '--s1', markers: true, pts: recent.map((p, i) => [i + 1, p.max ? 100 * p.score / p.max : 0]) }], label: 'Score of each recent paper or oral, as a percentage' });
      cleanup = () => chart.destroy();
    }
  }
  function exportView(wrap) {
    stopAll(); BL.clear(wrap);
    const text = exportText(), ta = h('textarea', { class: 'input', id: 'quiz-export-text', rows: '24', readOnly: true, 'aria-label': 'Your record as text', style: 'font-family:var(--font-m);font-size:calc(12.5px * var(--ts))' });
    ta.value = text;
    wrap.appendChild(PGQ().head({ eyebrow: 'Questions', title: 'Export your record', lead: 'Plain text, kept on this page only. Copy it into a log book or an email to your supervisor.' }));
    wrap.appendChild(BL.ui.panel('Record', [ta, h('div', { class: 'row' }, btn('quiz-copy', 'Copy to the clipboard', 'primary', () => BL.copy(text, 'Record copied'), 'copy'),
      btn('quiz-save', 'Save as a text file', '', () => { BL.save('beamline-lab-question-record.txt', text, 'text/plain').then(ok => { if (ok) BL.toast('Record saved'); }); }, 'download'), btn('quiz-again', 'Back to the question menu', '', () => menu(wrap)))], { id: 'quiz-export-panel' }));
  }
})();