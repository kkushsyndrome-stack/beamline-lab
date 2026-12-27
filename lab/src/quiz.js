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
    s = s.replace(/10([⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)/, (m, p) => '10^' + p.replace('⁻', '-').replace('⁺', '').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)));   // raised digits
    s = s.replace(/^(\s*[+-]?\s*\d{1,3})((?:[ \u00a0\u2009\u202f]\d{3})+)(?!\d)/, (m, a, z) => a + z.replace(/\D/g, ''));   // a space between thousands
    if (decimalComma) s = s.replace(/^(\s*[+-]?\s*\d+),(\d{1,2})(?!\d)/, '$1.$2');
    s = s.replace(/\s*[x×*·⋅]\s*10\s*<sup>\s*([+-]?\d+)\s*<\/sup>/i, 'e$1').replace(/\s*[x×*·⋅]\s*10\s*\^\s*\{?\s*([+-]?\d+)\s*\}?/i, 'e$1');
    const m = /^\s*([+-]?)\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:\s*[eE]\s*([+-]?\d+))?/.exec(s);
    if (!m) return null;
    const mant = m[2].replace(/,/g, '');
    const ex = m[3] ? parseInt(m[3], 10) : 0, dec = mant.indexOf('.') >= 0 ? mant.length - mant.indexOf('.') - 1 : 0;
    const value = (m[1] === '-' ? -1 : 1) * parseFloat(mant + 'e' + ex);
    if (!isFinite(value)) return null;
    return { value: value, unit: Math.pow(10, ex - dec) };
  }
  // The words beside an answer box: "Answer (a): dose rate at 2 m". `of` names the quantity in plain words when an item has several boxes.
  const entryName = e => { const m = /^(\([a-z0-9]{1,4}\))\s*(.*)$/i.exec(e.label || ''), p = m ? 'Answer ' + m[1] : '', o = e.of || (m ? m[2] : e.label) || ''; return p && o ? p + ': ' + o : o ? o[0].toUpperCase() + o.slice(1) : p || 'Final answer'; };
  Q.entryName = entryName;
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

  // ---------- style (the look is in styles/50-questions.css) ----------
  // Only the timed rule stays here until the motion file takes it over: the bar of "Next in a moment" in rapid fire.
  BL.addStyle('quiz', `
    .qz-auto-bar > i { position: absolute; inset: 0; background: var(--accent); transform-origin: left; animation: qz-auto var(--qz-auto, 1.6s) linear forwards; }
    @keyframes qz-auto { from { transform: scaleX(1); } to { transform: scaleX(0); } }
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
  // Every state of the page (the hub, a question, results, a paper, the record) is built into the view's root (host). Each has one
  // h1; when a state comes up in place of another the focus goes to that h1 and the state is said once (BL.ui.arrive).
  let cleanup = null, hostNow = null, entering = false, barOff = null;
  const dropBar = () => { if (barOff) { const f = barOff; barOff = null; try { f(); } catch (e) { /* the bar has gone with the page */ } } };
  const stopAll = () => { dropBar(); if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } cleanup = null; } Q.active = null; };
  // Work that is under way: a set or a paper that the trainee can come back to. LIVE is on the page now; KEPT was left by a link, the
  // sidebar or a paper's own Leave, and the hub offers the way back. { title, paper, where(), pause(), resume(host) }. In memory only.
  let LIVE = null, KEPT = null;
  const keepLive = () => { const x = LIVE; LIVE = null; if (!x) return null; try { x.pause(); } catch (e) { /* nothing to stop */ } if (KEPT && KEPT.paper && !x.paper) return null; KEPT = x; return x; };
  const begin = x => { LIVE = x; if (!KEPT || !KEPT.paper || x.paper) KEPT = null; };

  const PAPER_KEPT = 'Your paper is kept, with its clock stopped. Go back to it from Questions.';

  function topicSession(host, key) {
    const all = index().byTopic.get(key); if (!all) return false;
    const m = all.filter(q => kindOf(q) === 'mcq'), go = () => session(host, draw(m.length >= 4 ? m : all, 10), { title: topicInfo(key).name, again: go });
    go(); return true;
  }
  BL.views.questions = {
    enter(root, arg) {
      hostNow = root; entering = true;
      try {
        const ix = index();
        if (arg === 'due') { const d = dueItems(); if (d.length) return session(root, shuffle(d.slice()).slice(0, 20), { title: 'Due for review', review: true }); BL.toast('Nothing is due for review today.'); return menu(root); }
        if (arg === 'rapid') { const p = ix.mcq.filter(q => !BL.syllabus || !BL.syllabus.topicServes || BL.showAll() || BL.syllabus.topicServes(q.t)); if (p.length) return session(root, draw(p, 20), { title: 'Rapid fire', rapid: true }); }
        if (arg === 'dash') return dashboardView(root);
        if (arg && ix.byTopic.has(arg)) { topicSession(root, arg); return; }
        menu(root);
        if (arg && arg !== 'rapid' && topicInfo(arg).area === 'other' && BL.unknownArg) BL.unknownArg('questions', arg, 'topic');
      } finally { entering = false; }
    },
    leave() {
      const x = keepLive(); stopAll(); hostNow = null;
      if (x && x.paper) BL.toast(PAPER_KEPT, 5000);
    },
  };
  // open(what): starts one question by its id, or a way of practising ('ten', 'rapid', 'level', 'worked', 'written', 'calc', 'due',
  // 'wrong', 'flagged'), on the Questions page that is open. One question by id is taken from the whole bank, whatever topics are
  // ticked, and changes no saved choice. A timed paper on the page is kept, its clock stopped. Returns true when it started. (search.js can call this in place of pressing buttons.)
  Q.open = function (what) {
    const host = hostNow; if (!host) return false;
    const q = index().all.find(x => x.id === what), paper = LIVE && LIVE.paper ? LIVE : null;
    const go = q ? () => session(host, [q], { title: 'One question' }) : Object.prototype.hasOwnProperty.call(MODES, String(what)) ? MODES[what] : null;
    if (!go || go(host) === false) return false;
    if (paper) { try { paper.pause(); } catch (e) { /* nothing to stop */ } KEPT = paper; BL.toast(PAPER_KEPT, 5000); }      // a paper on the page is kept, as it is when the page is left
    return true;
  };

  const btn = (id, text, cls, fn, icon) => h('button', { class: 'btn' + (cls ? ' ' + cls : ''), type: 'button', id: id, on: { click: fn } }, icon ? BL.ui.icon(icon, { size: 16 }) : null, h('span', { class: 'btn-label', text: text }));
  const callout2 = (title, html) => BL.ui.callout('note', h('p', { class: 'prose', html: html }), { title: title });
  // A segmented control with a label (or only a name for speech); the choice is saved as it is made.
  const segc = (id, items, value, onPick, label, name) => BL.ui.seg({ id: id, label: label || null, ariaLabel: name || null, items: items.map(x => [x[0], x[1]]), value: value, onChange: v => onPick(v) });
  const PGQ = () => BL.pg;
  const many = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');

  // the page as a wrap, and the runner's centred column in it
  const surface = host => { BL.clear(host); const w = h('div', { class: 'wrap quiz-page' }); host.appendChild(w); return w; };
  const column = host => { const c = h('div', { class: 'quiz', id: 'quiz' }); surface(host).appendChild(c); return c; };
  function arrive(head, said) {
    if (entering) return;             // the frame moves the focus and says the page when a page opens
    try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
    BL.ui.arrive(head, said);
  }
  const quizHead = o => h('header', { class: 'quiz-head' },
    h('div', { class: 'quiz-head-main' }, o.eyebrow ? h('div', { class: 'wb-eyebrow', text: o.eyebrow }) : null, h('h1', { class: 'quiz-title', id: o.id || null, tabindex: '-1', text: o.title }), o.sub ? h('p', { class: 'quiz-sub' + (o.subClass ? ' ' + o.subClass : ''), text: o.sub }) : null),
    o.end ? h('div', { class: 'quiz-end' }, o.end) : null);
  // a section of the page with its own h2; note: a line beside it; tools: controls at its end
  function part(id, title, kids, o) {
    o = o || {};
    return h('section', { class: 'quiz-part', id: id, 'aria-labelledby': id + '-h' },
      h('div', { class: 'quiz-part-h' }, h('h2', { id: id + '-h', text: title }), o.note ? h('span', { class: 'quiz-part-note', text: o.note }) : null, o.tools ? h('div', { class: 'quiz-part-tools' }, o.tools) : null), kids);
  }
  // The bar of a question: Check, then Next. On a phone and a small tablet it takes the place of the bottom bar.
  const BAR_AT = '(max-width: 1023.98px) and (min-height: 480px)';
  function questionBar(col, kids) {
    dropBar();
    const el = h('div', { class: 'quizbar', id: 'quiz-bar', role: 'group', 'aria-label': 'Answer and move on' }, kids);
    col.appendChild(el);
    let A = null, mq = null;
    const sync = () => {
      const on = !!(mq && mq.matches) && el.isConnected !== false;
      if (on && !A && BL.ui.actionbar) A = BL.ui.actionbar(el); else if (!on && A) { A.off(); A = null; }
      el.classList.toggle('is-fixed', !!A);
      const focus = document.activeElement;
      let content = col.querySelector(':scope > .quiz-scroll');
      if (A && !content) {
        content = h('div', { class: 'quiz-scroll' });
        for (const child of Array.from(col.children)) if (child !== el) content.appendChild(child);
        col.insertBefore(content, el);
      } else if (!A && content) {
        for (const child of Array.from(content.children)) col.insertBefore(child, content);
        content.remove();
      }
      if (focus && focus.isConnected && document.activeElement !== focus && focus.focus) focus.focus({ preventScroll: true });
    };
    try { mq = window.matchMedia ? window.matchMedia(BAR_AT) : null; if (mq && mq.addEventListener) mq.addEventListener('change', sync); } catch (e) { mq = null; }
    sync();
    barOff = () => { try { if (mq && mq.removeEventListener) mq.removeEventListener('change', sync); } catch (e) { /* ignore */ } if (A) { A.off(); A = null; } };
    return el;
  }
  // The rule over a set: one mark a question. Right is a full bar, partly right is filled to the middle, wrong is a broken bar, the
  // question on the page is an outline of double weight and the ones to come are a thin outline: told apart without colour.
  function progressRule(marks, i, n) {
    const cnt = g => marks.filter(x => x === g).length, words = marks.length + ' of ' + n + ' answered' + (marks.length ? ': ' + cnt(2) + ' right, ' + (cnt(1) ? cnt(1) + ' partly right, ' : '') + cnt(0) + ' not right' : '');
    return h('div', { class: 'quiz-rule' + (n > 24 ? ' tight' : ''), id: 'quiz-progress-rule', role: 'img', 'aria-label': words }, range(n).map(k => h('i', { 'data-state': k < marks.length ? (marks[k] === 2 ? 'right' : marks[k] === 1 ? 'part' : 'wrong') : k === i ? 'now' : 'todo' })));
  }
  Q.runner = { head: quizHead, bar: questionBar, arrive: arrive, button: btn, live: () => { LIVE = null; } };      // the calculation drills (drills.js) are built with the same parts
  // the syllabus module that teaches a topic
  const lessonFor = t => (BL.MODULES || []).find(m => m && m.title && (Array.isArray(m.topics) && m.topics.length ? m.topics.map(String) : [String(m.id)]).indexOf(t) >= 0) || null;
  const AREA_ICON = { physics: 'atom', dosimetry: 'chamber', machines: 'settings', beams: 'beam', planning: 'layers', delivery: 'target', brachy: 'seed', imaging: 'image', kv: 'bolt', particles: 'atom', protection: 'shield', qa: 'clipboard', radbio: 'flask', professional: 'book' };
  const topicIcon = t => AREA_ICON[topicInfo(t).area] || 'book';

  // ---------- the pool: the topics ticked, inside the chosen pathway ----------
  function pool() {
    const ix = index(), off = offSet(), keys = Array.from(ix.byTopic.keys());
    // pathway: topics of modules that do not serve the chosen pathway are left out unless the trainee asks for every topic
    const allRoles = !!BL.store.get('quizAllRoles', false), roleOn = !!(BL.role() && !BL.showAll() && !allRoles && BL.syllabus && BL.syllabus.topicServes);
    const hid = new Set(roleOn ? keys.filter(k => !BL.syllabus.topicServes(k)) : []), gone = k => off.has(k) || hid.has(k);
    return { ix: ix, off: off, hid: hid, keys: keys, gone: gone, picked: () => keys.filter(k => !gone(k)), of: kind => (kind ? ix[kind] : ix.all).filter(q => !gone(q.t)) };
  }
  const need = (items, what) => { if (!items.length) { BL.toast('No ' + what + ' in the topics ticked.'); return false; } return true; };
  const wrongItems = () => { const r = rec(); return index().all.filter(q => { const p = perf(q, r); return p && !p.last; }); };
  const flaggedItems = () => { const r = rec(); return index().all.filter(q => flagged(q, r)); };
  // the ways to practise; each reads the ticks and the saved choices at the moment it starts, and gives false when it cannot
  const MODES = {
    ten: host => { const p = pool().of('mcq'); if (!need(p, 'multiple-choice questions')) return false; session(host, draw(p, 10), { title: 'Quick ten', again: () => MODES.ten(host) }); },
    rapid: host => { const p = pool().of('mcq'); if (!need(p, 'multiple-choice questions')) return false; session(host, draw(p, 20), { title: 'Rapid fire', rapid: true }); },
    level: host => { const lv = optsOf().level, p = pool().of('mcq').filter(q => q.lv === lv); if (!need(p, LEVEL[lv].toLowerCase() + ' questions')) return false; session(host, draw(p, 10), { title: LEVEL[lv] + ' questions', again: () => MODES.level(host) }); },
    worked: host => { const p = pool().of('wp'); if (!need(p, 'worked problems')) return false; session(host, draw(p, 5), { title: 'Worked problems', again: () => MODES.worked(host) }); },
    written: host => { const p = pool().of('sa'); if (!need(p, 'written questions')) return false; session(host, draw(p, 6), { title: 'Written answers', again: () => MODES.written(host) }); },
    calc: host => { const t = pool().picked(); stopAll(); LIVE = null; BL.setTitle('Calculation drills'); BL.drillSession(surface(host), t, () => menu(host)); },
    due: host => { const d = dueItems(); if (!d.length) { BL.toast('Nothing is due for review today.'); return false; } session(host, shuffle(d.slice()).slice(0, 20), { title: 'Due for review', review: true }); },
    wrong: host => { const w = wrongItems(); if (!w.length) { BL.toast('No mistakes on record.'); return false; } session(host, shuffle(w.slice()).slice(0, 20), { title: 'Review of mistakes' }); },
    flagged: host => { const f = flaggedItems(); if (!f.length) { BL.toast('Nothing is flagged. Flag an item while you practise.'); return false; } session(host, shuffle(f.slice()).slice(0, 20), { title: 'Flagged items' }); },
  };

  // ---------- the hub ----------
  function menu(host) {
    LIVE = null; stopAll(); hostNow = host;
    const P = pool(), ix = P.ix, st = BL.quizStats(), opts = optsOf(), due = dueItems();
    const page = BL.ui.page({ id: 'questions-page', section: 'questions', title: 'Questions', purpose: 'Examination trainer. ' + BL.fmt.int(ix.all.length) + ' original questions in ' + BL.fmt.int(P.keys.length) + ' topics, none from a past paper. Feedback at once, no clock.' });
    const body = page.body, title = page.root.querySelector('h1');
    BL.clear(host); host.appendChild(page.root); page.root.classList.add('quiz-hub');
    if (!entering) BL.setTitle('');

    // work left part way through
    if (KEPT) {
      const x = KEPT;
      body.appendChild(BL.ui.item({ id: 'quiz-resume', density: 'row', level: 2, glyph: 'reset', title: x.title, meta: x.where(),
        desc: x.paper ? 'Not finished. The clock stopped when you left. It is kept until you start another paper or close the program.' : 'Not finished.',
        foot: [btn('go-resume', 'Go back to it', 'small primary', () => { KEPT = null; x.resume(host); }), btn('go-resume-drop', 'Drop it', 'small quiet', () => { KEPT = null; menu(host); })] }));
    }
    // where to start: the review when something is due, else ten questions; and the numbers beside it once there are some
    const active = !!(st.attempts || st.tried || st.due || st.flagged), tenText = () => h('span', null, 'Ten multiple-choice questions from ', h('span', { id: 'quiz-ten-from', text: tenFrom(P.keys.filter(k => !P.hid.has(k)), P.off) }), ', leaning towards ones that are due, were wrong or are new. Each answer is explained at once.');
    const lead = KEPT ? '' : 'primary';       // one main button: with work to go back to, that is the one
    const dueTopics = Array.from(new Set(due.map(q => topicInfo(q.t).name)));
    const first = due.length
      ? BL.ui.item({ id: 'quiz-start', density: 'feature', level: 2, glyph: 'questions', state: { kind: 'due', icon: 'reset', word: 'Due today' }, title: 'Review the ' + (due.length === 1 ? 'question that is' : due.length + ' questions that are') + ' due',
        desc: (due.length === 1 ? 'It is from ' : 'They are from ') + (dueTopics.length <= 3 ? dueTopics.join(dueTopics.length > 2 ? ', ' : ' and ') : dueTopics.length + ' topics') + '. A question you get right comes back later each time; one you miss is due again at once.',
        meta: due.length > 20 ? 'Twenty at a time' : null, action: btn('go-due', 'Start the review', lead, () => MODES.due(host), 'play') })
      : BL.ui.item({ id: 'quiz-start', density: 'feature', level: 2, glyph: 'questions', title: 'Quick ten', desc: tenText(), action: btn('go-ten', 'Start', lead, () => MODES.ten(host), 'play') });
    const tiles = BL.ui.tiles([BL.ui.tile({ id: 'qz-t-tried', label: 'Attempted', value: st.tried + ' / ' + st.total }), BL.ui.tile({ id: 'qz-t-right', label: 'Secure', value: st.right + ' / ' + st.total, unit: '' }),
      BL.ui.tile({ id: 'qz-t-acc', label: 'Accuracy, all attempts', value: st.attempts ? Math.round(100 * st.correct / st.attempts) : '–', unit: st.attempts ? '%' : '' }),
      BL.ui.tile({ id: 'qz-t-due', label: 'Due for review today', value: String(st.due) })], { id: 'quiz-tiles' });
    tiles.hidden = !active;
    body.appendChild(h('div', { class: 'quiz-first' + (active ? ' has-nums' : '') }, first, tiles));

    // ways to practise
    const toPapers = () => { const t = BL.$('quiz-papers-h'); if (!t) return; BL.ui.arrive(t); try { t.scrollIntoView({ block: 'start' }); } catch (e) { /* the focus has brought it into view */ } };
    const way = (key, id, name, desc, glyph, meta, extra) => BL.ui.item({ id: 'way-' + key, title: name, desc: desc, glyph: glyph, body: extra || null, meta: meta || null, onOpen: () => MODES[key](host), action: { id: id, label: 'Start', icon: 'play', onClick: () => MODES[key](host) } });
    body.appendChild(part('quiz-ways', 'Ways to practise', h('div', { class: 'items cards' },
      due.length ? way('ten', 'go-ten', 'Quick ten', tenText(), 'target') : null,
      way('rapid', 'go-rapid', 'Rapid fire', 'Twenty quick multiple-choice questions and a streak to keep alive. A right answer moves on by itself; a wrong one stops and shows the worked explanation.', 'bolt', null,
        BL.ui.toggle({ id: 'quiz-auto', label: 'Move on by itself after a right answer', check: true, value: opts.auto !== false, onChange: v => saveOpt('auto', v) })),
      way('level', 'go-level', 'By level', 'Ten multiple-choice questions at one level: recall, understanding, or reasoning and calculation.', 'layers', null,
        segc('quiz-level', [[1, 'Recall'], [2, 'Understanding'], [3, 'Reasoning']], opts.level, v => saveOpt('level', v), null, 'Level of the ten questions')),
      way('worked', 'go-wp', 'Worked problems', 'Exam-type calculations. Work on paper, enter your final number if you like, then reveal the solution a step at a time or all at once, and mark yourself.', 'ruler', 'Five problems'),
      way('written', 'go-written', 'Written answers', 'Short-answer prompts. Write your answer, then tick the marking points your answer made.', 'book', 'Six prompts'),
      way('calc', 'go-calc', 'Calculation drills', 'One-line and two-step calculations with fresh numbers each time: decay, attenuation, inverse square, BED, monitor units, barrier thickness, margins, counting statistics. Type the answer; see the working.', 'grid', 'As many as you like'),
      due.length ? null : BL.ui.item({ id: 'way-papers', title: 'Timed papers', glyph: 'clipboard', desc: 'A written paper, a multiple-choice block or an oral in the style of the examinations, with a clock and no feedback until the end.', onOpen: toPapers, action: { id: 'go-papers', label: 'Choose', icon: 'arrow-right', onClick: toPapers } }))));

    body.appendChild(byTopic(host, P, st));
    body.appendChild(searchPart(host));

    // review: what is not already offered at the top
    const wrong = wrongItems(), flags = flaggedItems();
    body.appendChild(part('quiz-review', 'Review', [
      h('p', { class: 'quiz-text', text: 'An item you get wrong, or only partly right, is due again at once. Each time you then get it right it comes back later: after 1, 3, 7, 16 and 35 days, and after the fifth it retires. A wrong answer sends it back to the start. The count of items due today is on this page and on the home page.' }),
      h('div', { class: 'row' },
        due.length ? null : btn('go-due', 'Due today (0)', '', () => MODES.due(host), 'reset'),
        btn('go-wrong', 'Mistakes (' + wrong.length + ')', '', () => MODES.wrong(host), 'repeat'),
        btn('go-flagged', 'Flagged (' + flags.length + ')', '', () => MODES.flagged(host), 'flag'),
        btn('go-dash', 'Your record', '', () => dashboardView(host), 'chart'),
        btn('go-export', 'Export the record', '', () => exportView(host), 'download'))]));

    body.appendChild(papersPart(host, P, opts));

    // the missions of this page, what counts as done and the limits come last: a quiet footer, not a stack of notices above the work
    const strip = BL.ui.missionStrip ? BL.ui.missionStrip('questions') : null; if (strip) body.appendChild(strip);
    body.appendChild(h('p', { class: 'small muted', id: 'quiz-progress-rule', hidden: !active, text: BL.syllabus && BL.syllabus.progressRule ? BL.syllabus.progressRule : '' }));
    body.appendChild(h('p', { class: 'small muted', id: 'quiz-limits', text: 'Limits: the papers here are practice in the style of the ACPSEM, ABR and ABHP examinations, built from this program’s own questions. They are not official papers, they do not predict a result, and their length and timing are this program’s own choices. You mark your own written work. ' + ix.mcq.length + ' questions are multiple choice with explanations, ' + ix.sa.length + ' are written answers with marking points and ' + ix.wp.length + ' are worked problems with step-by-step solutions.' }));
    arrive(title, 'Questions');
  }

  // where the questions come from, in words: every topic while none is unticked, else how many are ticked
  const tenFrom = (keys, off) => { const n = keys.filter(k => !off.has(k)).length; return n === keys.length ? 'all topics' : n ? 'the ' + (n === 1 ? 'one topic' : BL.fmt.int(n) + ' topics') + ' you chose' : 'the topics you choose under By topic'; };

  // By topic: the topics as rows, the ones with something due and the weakest first, a box to find one, and the ticks that
  // the ways to practise and the papers draw from.
  function byTopic(host, P, st) {
    const keys = P.keys.filter(k => !P.hid.has(k)), S = k => st.topics[k] || zeroRec(), FEW = 6, acc = s => (s.attempts ? s.correct / s.attempts : 2);
    const order = keys.slice().sort((a, b) => S(b).due - S(a).due || (S(b).tried > 0) - (S(a).tried > 0) || acc(S(a)) - acc(S(b)) || topicInfo(a).name.localeCompare(topicInfo(b).name));
    const row = k => {
      const s = S(k);
      return BL.ui.item({ id: 'quiz-topic-' + k, density: 'row', glyph: topicIcon(k), title: topicInfo(k).name, href: '#questions-' + k, progress: s.total && s.tried ? s.tried / s.total : null,
        meta: [many(s.total, 'question'), s.tried ? s.tried + ' answered' : null, s.attempts ? Math.round(100 * s.correct / s.attempts) + '% right' : null],
        state: s.due ? { kind: 'due', icon: 'reset', word: s.due + ' due' } : s.total && s.right === s.total ? { kind: 'done', icon: 'check', word: 'Secure' } : null });
    };
    let all = false, sayT = 0;
    const list = h('div', { class: 'items rows', id: 'quiz-topic-list' }), none = h('p', { class: 'quiz-text', id: 'quiz-topic-none', hidden: true });
    const find = h('input', { class: 'input', type: 'search', id: 'quiz-topic-find', placeholder: 'Find a topic', 'aria-label': 'Find a topic' });
    const more = btn('quiz-topic-more', 'Show all', 'small', () => { all = !all; fill(); BL.ui.announce(all ? 'All ' + keys.length + ' topics shown' : 'The first ' + FEW + ' topics shown'); });
    more.setAttribute('aria-controls', 'quiz-topic-list');
    function fill() {
      const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean), hit = words.length ? order.filter(k => { const t = (topicInfo(k).name + ' ' + areaName(topicInfo(k).area)).toLowerCase(); return words.every(w => t.indexOf(w) >= 0); }) : order;
      BL.clear(list); for (const k of words.length || all ? hit : hit.slice(0, FEW)) list.appendChild(row(k));
      none.hidden = hit.length > 0; none.textContent = hit.length ? '' : keys.length ? 'No topic has those words in its name.' : 'The question bank is empty.';
      more.hidden = words.length > 0 || keys.length <= FEW; more.lastChild.textContent = all ? 'Show fewer' : 'Show all ' + keys.length; more.setAttribute('aria-expanded', String(all));
      return hit.length;
    }
    find.addEventListener('input', () => { const n = fill(); clearTimeout(sayT); sayT = setTimeout(() => { if (find.isConnected !== false && find.value.trim()) announce(many(n, 'topic')); }, 500); });
    fill();
    const label = n => 'Choose the topics to draw from (' + n + ' of ' + keys.length + ' ticked)', lab = h('span', { id: 'quiz-topics-count', text: label(keys.filter(k => !P.off.has(k)).length) });
    return part('quiz-by-topic', 'By topic', [list, none, h('div', { class: 'row' }, more), BL.ui.disclosure(lab, topicPanel(host, P.off, st, keys, P.hid.size, n => { lab.textContent = label(n); const from = BL.$('quiz-ten-from'); if (from) from.textContent = tenFrom(keys, P.off); }), { id: 'quiz-topics-disc' })], { note: String(keys.length), tools: find });
  }

  // the ticks: one box for an area, one for each of its topics
  function topicPanel(host, off, st, withItems, nHidden, onCount) {
    const body = h('div', { class: 'quiz-areas' }), boxes = [], byArea = {};
    for (const k of withItems) (byArea[topicInfo(k).area] = byArea[topicInfo(k).area] || []).push(k);
    const manyTopics = withItems.length > 40;
    const refresh = () => { for (const f of boxes) f(); onCount(withItems.filter(k => !off.has(k)).length); };
    for (const a of areaList()) {
      const keys = (byArea[a[0]] || []).sort((x, y) => topicInfo(x).name.localeCompare(topicInfo(y).name));
      if (!keys.length) continue;
      const list = h('div', { class: 'quiz-topics', id: 'topics-' + a[0], role: 'group', 'aria-label': a[1] }), rows = [];
      let nItems = 0, nTried = 0, nDue = 0;
      for (const k of keys) {
        const s = st.topics[k];
        nItems += s.total; nTried += s.tried; nDue += s.due;
        const t = BL.ui.toggle({ id: 'topic-' + k, label: topicInfo(k).name, check: true, value: !off.has(k), onChange: v => { if (v) off.delete(k); else off.add(k); saveOff(off); refresh(); } });
        rows.push(() => { t.input.checked = !off.has(k); });
        list.appendChild(h('div', { class: 'topic-row' }, t, h('span', { class: 'topic-mix', text: [s.mcq ? s.mcq + ' multiple choice' : '', s.sa ? s.sa + ' written' : '', s.wp ? s.wp + ' worked' : ''].filter(Boolean).join(', ') })));
      }
      const area = BL.ui.toggle({ id: 'area-' + a[0], label: a[1], check: true, value: true, onChange: v => { for (const k of keys) { if (v) off.delete(k); else off.add(k); } saveOff(off); refresh(); } });
      const setArea = () => { area.input.checked = keys.every(k => !off.has(k)); area.input.indeterminate = !area.input.checked && keys.some(k => !off.has(k)); };
      boxes.push(() => { for (const f of rows) f(); setArea(); });
      setArea();
      list.hidden = manyTopics;
      const word = h('span', { text: manyTopics ? 'Show' : 'Hide' }), tog = h('button', { class: 'btn quiet small', type: 'button', id: 'toggle-' + a[0], 'aria-expanded': String(!manyTopics), 'aria-controls': 'topics-' + a[0] }, word, h('span', { class: 'sr', text: ' the topics of ' + a[1] }));
      tog.addEventListener('click', () => { list.hidden = !list.hidden; word.textContent = list.hidden ? 'Show' : 'Hide'; tog.setAttribute('aria-expanded', String(!list.hidden)); });
      body.appendChild(h('div', { class: 'quiz-area' }, area, h('span', { class: 'quiz-area-n', text: many(nItems, 'item') + ' · ' + nTried + ' attempted' + (nDue ? ' · ' + nDue + ' due' : '') }), tog));
      body.appendChild(list);
    }
    if (!withItems.length) body.appendChild(h('p', { class: 'quiz-text', text: 'The question bank is empty.' }));
    const all = btn('quiz-all', 'Tick all', 'small', () => { off.clear(); saveOff(off); refresh(); BL.ui.announce('Every topic ticked'); }), none = btn('quiz-none', 'Untick all', 'small', () => { for (const k of withItems) off.add(k); saveOff(off); refresh(); BL.ui.announce('No topic ticked'); });
    const roleNote = BL.role() && !BL.showAll() ? h('div', { id: 'quiz-role-note' }, BL.ui.toggle({ id: 'quiz-allroles', check: true, value: !!BL.store.get('quizAllRoles', false), label: nHidden ? 'Show the ' + nHidden + ' topics of other pathways' : 'Showing the topics of every pathway',
      onChange: v => { BL.store.set('quizAllRoles', v); menu(host); const d = BL.$('quiz-topics-disc'), c = BL.$('quiz-allroles'); if (d) d.open = true; if (c) c.focus(); } })) : null;
    return h('div', { id: 'quiz-topics', class: 'quiz-topic-panel' }, h('p', { class: 'quiz-text', text: 'The ways to practise and the papers draw from the topics ticked here. The box beside an area ticks all of its topics. Your ticks are saved.' }),
      h('div', { class: 'row' }, all, none), roleNote, body);
  }

  // search in the question stems. search.js reads the hits: each .quiz-hit has the stem in a .small and its first button opens it.
  function searchPart(host) {
    const hits = h('div', { id: 'quiz-hits', class: 'quiz-hits' });
    const sbox = h('input', { class: 'input', type: 'search', id: 'quiz-search', placeholder: 'Words in the question', 'aria-label': 'Search the questions' });
    let sayT = 0;
    const doSearch = () => {
      BL.clear(hits); clearTimeout(sayT);
      const text = sbox.value.trim(), found = search(sbox.value, pool().of());
      if (!text) return;
      sayT = setTimeout(() => { if (sbox.isConnected !== false) announce(found.length ? many(found.length, 'question') + ' found' : 'No question found'); }, 500);
      if (!found.length) { hits.appendChild(h('p', { class: 'quiz-text', text: 'No question stem has all of those words in the topics ticked.' })); return; }
      hits.appendChild(h('div', { class: 'row' }, h('span', { class: 'small muted', id: 'quiz-hit-count', text: found.length + ' match' + (found.length === 1 ? '' : 'es') + (found.length > 40 ? ', the first 40 shown' : '') }),
        btn('search-all', 'Practise these' + (found.length > 20 ? ' (20 of them)' : ''), 'small', () => session(host, shuffle(found.slice()).slice(0, 20), { title: 'Search: ' + text }))));
      const list = h('div', { class: 'items rows' }); hits.appendChild(list);
      found.slice(0, 40).forEach((q, i) => {
        const go = () => session(host, [q], { title: 'One question' });
        list.appendChild(BL.ui.item({ id: 'quiz-hit-' + i, class: 'quiz-hit', density: 'row', glyph: topicIcon(q.t), title: topicInfo(q.t).name, onOpen: go, meta: KIND[kindOf(q)] + (kindOf(q) === 'mcq' && LEVEL[q.lv] ? ', ' + LEVEL[q.lv].toLowerCase() : ''),
          desc: h('span', { class: 'small', text: stripTags(q.q).slice(0, 170) }), action: { id: 'search-go-' + i, label: 'Try', onClick: go } }));
      });
    };
    sbox.addEventListener('input', doSearch);
    return part('quiz-search-panel', 'Search the questions', [h('div', { class: 'quiz-find' }, sbox), hits]);
  }

  // papers: the chosen pathway's own (every pathway's when "show everything" is on or none is chosen)
  function papersPart(host, P, opts) {
    const ix = P.ix, gone = P.gone, poolOf = P.of;
    const pathOnly = !!(BL.role() && !BL.showAll()), showRole = r => !pathOnly || BL.role() === r;
    const kaNow = () => ix.all.filter(q => kindOf(q) !== 'mcq' && !gone(q.t) && kaGroup(q) !== null);
    const paperBox = (title, id, ...kids) => BL.ui.disclosure(title, h('div', { class: 'qz-paper' }, kids), { id: id });
    const timeNow = () => timeOpt();
    const exTime = (std, f) => { const mn = minutesFor(std, f); return { minutes: mn, tx: f, timeText: timeText(f, mn) }; };
    const boxes = [];
    if (showRole('romp')) boxes.push(
      paperBox('ACPSEM-style written paper', 'quiz-paper-1', segc('quiz-marks', [[30, '30'], [60, '60'], [100, '100']], opts.marks, v => saveOpt('marks', v), 'Paper size, in marks (1.5 minutes a mark)'),
        h('p', { class: 'quiz-text', text: 'Written questions and worked problems from the Key Areas the ACPSEM written examinations cover (2, 3, 4, 5, 6, 7 and 9), spread across them, with marks. Self-marked against marking points.' }),
        h('div', { class: 'row' }, btn('go-paper-acpsem', 'Start the written paper', '', () => {
          const kaPool = kaNow(); if (!kaPool.length) return BL.toast('No written questions or worked problems in the Key Areas covered, in the topics ticked.');
          const m = optsOf().marks, b = buildPaper(kaPool, { marks: m, group: kaGroup }), t = exTime(m * 1.5, timeNow());
          writtenExam(host, Object.assign({ title: 'ACPSEM-style written paper', items: b.items, group: kaGroup, groupName: g => 'Key Area ' + g + ' ' + (KA_NAME[g] || ''), kind: 'acpsem' }, t));
        }, 'play'))),
      paperBox('ABR-style multiple-choice blocks', 'quiz-paper-2', segc('quiz-size', [[20, '20'], [40, '40'], [60, '60']], opts.size, v => saveOpt('size', v), 'Block size, in questions (1.5 minutes each)'),
        h('p', { class: 'quiz-text', text: 'ABR Part 1-style and Part 2-style: blocks of multiple-choice questions spread across content areas, no feedback until the end, then a breakdown by content area, topic and level. The content areas are this program’s approximate mapping of its topics onto the ABR content headings.' }),
        h('div', { class: 'row' }, btn('go-paper-abr1', 'Part 1-style block', '', () => mcqBlock('abr1'), 'play'), btn('go-paper-abr2', 'Part 2-style block', '', () => mcqBlock('abr2'), 'play'), btn('go-paper', 'Mixed block (all areas)', '', () => mcqBlock('mixed')))),
      paperBox('Oral-style prompts', 'quiz-paper-3', segc('quiz-think', [[30, '30'], [60, '60'], [120, '120']], opts.think, v => saveOpt('think', v), 'Think time before the marking points, in seconds'),
        h('p', { class: 'quiz-text', text: 'A written prompt as an examiner would ask it, time to think, then the marking points as a checklist. ACPSEM-style: ten prompts, two each from Key Areas 2, 3, 4 and 5 and two from Key Areas 6, 9 or 7 (CT only), as the ACPSEM handbook describes its oral examination. ABR-style: ten prompts over five categories.' }),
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
        h('p', { class: 'quiz-text', text: 'Multiple-choice questions spread over the content areas, no feedback until the end, then a breakdown by area, topic and level. The Stage A-style block uses the Key Areas the ACPSEM diagnostic imaging framework lists for its Stage A examination (Key Areas 1 to 3, and the outcomes of Key Area 7 that are not specific to one specialty); the ABR block uses the five Part 2 diagnostic medical physics content headings. Each question’s area comes from the syllabus module it belongs to, through this program’s own mapping of modules onto the curriculum.' }),
        h('div', { class: 'row' }, goBtn(a, 'go-paper-dimp-a', 'Stage A-style block'), goBtn(p2, 'go-paper-dimp-abr2', 'ABR Part 2-style block'))));
      if (dr || nm) boxes.push(paperBox('Diagnostic imaging written paper (Stage C style)', 'quiz-paper-d2', marksSeg('quiz-marks-dimp'),
        h('p', { class: 'quiz-text', text: 'Written questions and worked problems from the Key Areas on the framework’s Stage C written list for the specialty you choose: radiography (DR) or nuclear medicine (NM). Outcomes marked for the other specialty are left out. Self-marked against marking points. There is no Stage B paper: the framework does not print the scope of its Stage B written examination.' }),
        h('div', { class: 'row' }, goBtn(dr, 'go-paper-dimp-dr', 'Radiography list'), goBtn(nm, 'go-paper-dimp-nm', 'Nuclear medicine list'))));
      if (or) boxes.push(paperBox('Diagnostic imaging oral-style prompts', 'quiz-paper-d3', segc('quiz-think-dimp', [[30, '30'], [60, '60'], [120, '120']], opts.think, v => saveOpt('think', v), 'Think time before the marking points, in seconds'),
        h('p', { class: 'quiz-text', text: 'Ten written prompts, two from each of the five oral categories of the ABR diagnostic medical physics guide, with time to think and then the marking points as a checklist.' }),
        h('div', { class: 'row' }, goBtn(or, 'go-oral-dimp', 'ABR DMP-style oral'))));
    }
    if (hDefs.length) {
      const h1 = dOf(hDefs, 'hp-1'), h2 = dOf(hDefs, 'hp-2'), pc = d => d.groups.map(g => Math.round(100 * (g.w || 0))).join(', ');
      if (h1) boxes.push(paperBox('Health physics multiple-choice block (Part I style)', 'quiz-paper-h1', sizeSeg('quiz-size-hp'),
        h('p', { class: 'quiz-text', text: 'Multiple-choice questions over the ' + h1.groups.length + ' domains of practice in the ABHP examination guide, in the proportions the guide prints for its topics (' + pc(h1) + ' per cent). No feedback until the end, then a breakdown by domain, topic and level. Each question’s domain comes from its syllabus module, through this program’s own mapping.' }),
        h('div', { class: 'row' }, goBtn(h1, 'go-paper-hp-1', 'Part I-style block'))));
      if (h2) boxes.push(paperBox('Health physics written paper (Part II style)', 'quiz-paper-h2', marksSeg('quiz-marks-hp'),
        h('p', { class: 'quiz-text', text: 'Written questions and worked problems over the same domains in the same proportions, as the guide says Part II questions are selected. Part II has a core and a specialty section; this program does not model them. Self-marked against marking points.' }),
        h('div', { class: 'row' }, goBtn(h2, 'go-paper-hp-2', 'Part II-style paper'))));
    }
    // the bodies whose examinations the papers shown here follow
    const follows = n => (showRole('romp') && n !== 'ABHP') || dDefs.concat(hDefs).some(d => d.title.indexOf(n) >= 0), bodies = ['ACPSEM', 'ABR', 'ABHP'].filter(follows).map(n => 'the ' + n), named = bodies.length > 1 ? bodies.slice(0, -1).join(', ') + ' or ' + bodies[bodies.length - 1] : bodies.join('');
    return part('quiz-papers', 'Timed papers and orals, in the style of the examinations', [
      h('p', { class: 'quiz-text', text: 'Timed, with no feedback until the end. Each is practice in the style of an examination of ' + named + ', as its public documents describe it. The questions are this program’s own, from the topics ticked. They are not official papers. Lengths, timings and the spread over content areas are this program’s own choices.' }),
      segc('quiz-timex', TIME_ITEMS, timeNow(), v => saveOpt('time', Number(v)), 'Time allowed (standard is 1.5 minutes a mark or question)'),
      h('div', { class: 'quiz-boxes' }, boxes)]);

    function pathStart(def) {
      const o = optsOf(), f = timeNow(), pool = poolOf().filter(q => (def.kind === 'mcq') === (kindOf(q) === 'mcq'));
      if (def.kind === 'mcq') {
        const b = buildPathwayPaper(def, pool, { marks: o.size });
        if (!b.items.length) return BL.toast('No multiple-choice questions in the topics ticked for that block.');
        return mcqExam(host, Object.assign({ title: def.title, items: b.items, group: def.group, groupName: def.groupName, kind: def.id }, exTime(b.items.length * 1.5, f)));
      }
      if (def.kind === 'written') {
        const b = buildPathwayPaper(def, pool, { marks: o.marks });
        if (!b.items.length) return BL.toast('No written questions or worked problems for that paper in the topics ticked.');
        return writtenExam(host, Object.assign({ title: def.title, items: b.items, group: def.group, groupName: def.groupName, groupLabel: def.groupLabel, kind: def.id }, exTime(o.marks * 1.5, f)));
      }
      const b = buildPathwayPaper(def, pool, {});
      if (!b.items.length) return BL.toast('No written questions or worked problems in the topics ticked.');
      oral(host, { short: b.short, title: def.title, items: b.items, think: f === 0 ? null : Math.ceil(o.think * f - 1e-9), group: def.group, groupName: def.groupName, groupLabel: def.groupLabel, kind: def.id, tx: f, timeText: f === 0 ? 'untimed' : f === 1 ? 'standard (' + o.think + ' seconds to think)' : f + ' times the standard think time (' + Math.ceil(o.think * f - 1e-9) + ' seconds)' });
    }
    function mcqBlock(style) {
      const o = optsOf(), mc = poolOf('mcq'), f = timeNow();
      const grp = style === 'abr1' ? abr1Group : style === 'abr2' ? abr2Group : q => topicInfo(q.t).area;
      const names = style === 'abr1' ? ABR1_NAME : style === 'abr2' ? ABR2_NAME : null;
      const b = buildPaper(mc, { marks: o.size, group: grp, markOf: () => 1 });
      if (!b.items.length) return BL.toast('No multiple-choice questions in the topics ticked for that block.');
      const title = style === 'abr1' ? 'ABR Part 1-style block' : style === 'abr2' ? 'ABR Part 2-style block' : 'Mixed block';
      mcqExam(host, Object.assign({ title: title, items: b.items, group: grp, groupName: g => (names ? g + ' ' + (names[g] || '') : areaName(g)), kind: style }, exTime(b.items.length * 1.5, f)));
    }
    function oralStart(style) {
      const pool = ix.all.filter(q => kindOf(q) !== 'mcq' && !gone(q.t)), o = optsOf(), f = timeNow();
      const b = buildOral(pool, style);
      if (!b.items.length) return BL.toast('No written questions or worked problems in the topics ticked.');
      const grp = style === 'acpsem' ? kaGroup : abrOGroup, nm = style === 'acpsem' ? (g => (g === null ? 'Other' : 'Key Area ' + g + ' ' + (KA_NAME[g] || ''))) : (g => (g ? g + ' ' + (ABRO_NAME[g] || '') : 'Other'));
      const think = f === 0 ? null : Math.ceil(o.think * f - 1e-9);
      oral(host, { title: style === 'acpsem' ? 'ACPSEM-style oral' : 'ABR-style oral', items: b.items, think: think, group: grp, groupName: nm, kind: 'oral-' + style, tx: f, timeText: f === 0 ? 'untimed' : f === 1 ? 'standard (' + o.think + ' seconds to think)' : f + ' times the standard think time (' + think + ' seconds)' });
    }
  }

  // ---------- one item at a time ----------
  const ABC = 'ABCDEFGH';
  const SEE = { photon: ['bench-atten', 'the attenuation bench'], charged: ['bench-edepth', 'the electron depth-dose bench'], quantities: ['bench-kerma', 'kerma and dose on the bench'],
    cavity: ['chamber', 'the chamber lab'], refdos: ['chamber', 'the chamber lab'], linac: ['linac', 'the linac'], xbeam: ['bench-pdd', 'the depth-dose bench'], ebeam: ['bench-edepth', 'the electron bench'],
    proton: ['bench-bragg', 'the Bragg peak bench'], mrl: ['bench-ere', 'the electron return effect'], shield: ['bench-tvl', 'the barrier bench'], mc: ['chamber', 'the Fano test in the chamber lab'] };
  // where to go for more on a question: its lesson, and its simulator
  function readMore(q) {
    const m = lessonFor(q.t), see = SEE[q.t]; if (!m && !see) return null;
    return h('p', { class: 'quiz-links' }, m ? h('a', { href: '#module-' + m.id }, BL.ui.icon('book', { size: 16 }), h('span', { text: 'Read: ' + m.title })) : null, see ? h('a', { href: '#' + see[0] }, BL.ui.icon('labs', { size: 16 }), h('span', { text: 'See it in ' + see[1] })) : null);
  }
  // A multiple-choice question: the stem, and its options as one named radio group (BL.ui.choice).
  // o: { id: the group's id and the start of its rows' (default "opt": #opt-0 to #opt-3), order: the options' order, chosen: the option picked,
  //   check: the button Enter goes to, onPick(option, place), compact: a right answer keeps its reason one click away }
  // Returns { order, group, places, picked(), pick(place), reveal(option) }.
  function renderMcq(q, host, o) {
    const order = o.order || shuffle(range(q.o.length)), id = o.id || 'opt', at = oi => (oi === undefined || oi === null ? null : String(order.indexOf(oi)));
    const stem = h('p', { class: 'q-stem', id: id + '-stem', html: q.q }), exp = h('div', { class: 'quiz-explain', id: id === 'opt' ? 'quiz-explain' : id + '-explain', hidden: true });
    const ch = BL.ui.choice({ id: id, labelledBy: stem.id, value: at(o.chosen), check: o.check || null, options: order.map((oi, k) => ({ id: String(k), key: ABC[k], body: h('span', { html: q.o[oi] }) })), onPick: v => { if (o.onPick) o.onPick(order[+v], +v); } });
    Array.from(ch.el.childNodes).forEach((row, k) => row.setAttribute('data-i', String(order[k])));
    host.appendChild(stem); host.appendChild(ch.el); host.appendChild(exp);
    function reveal(choice) {
      const none = choice === undefined || choice === null, good = choice === q.a;
      ch.mark(at(q.a), at(choice), exp.id);
      const why = h('div', { class: 'quiz-why' }, h('p', { class: 'prose', html: q.x || '' }), readMore(q));
      BL.clear(exp);
      // rapid fire keeps a right answer short (the reason is one click away); a wrong one always shows the worked explanation
      exp.appendChild(BL.ui.callout(good ? 'good' : none ? 'note' : 'bad', o.compact && good ? BL.ui.disclosure('Why it is right', why, { id: 'quiz-why' }) : why, { title: good ? 'Correct' : none ? 'Not answered' : 'Not correct' }));
      exp.hidden = false;
    }
    return { order: order, group: ch, places: order.length, explain: exp, picked: () => (ch.value === null ? null : order[+ch.value]), pick: k => { if (k < order.length) ch.pick(String(k)); }, reveal: reveal };
  }

  // a button that waits or has been used is aria-disabled, never disabled: it keeps the focus and can still be reached and read
  const isOff = b => b.getAttribute('aria-disabled') === 'true', setOff = (b, on) => { if (on) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled'); };
  // the ticks of a self-marked answer, each with its whole line as the label
  const tickLine = (id, html, onChange) => { const cb = h('input', { type: 'checkbox', class: 'ui-check', id: id, on: { change: onChange } }); return { box: cb, el: h('label', { class: 'check quiz-tick' }, cb, h('span', { html: html })) }; };

  // A worked problem: stem, optional numeric answers, steps revealed one at a time, then a self-mark.
  // With a `num` list there is one box per final number; "Got it" waits until each is right in this attempt ("Partly" and "Not yet" never wait).
  // Without one, an answer that begins with a number gets the one optional box, as before.
  // offer(label, fn): the step that is wanted now, for the bar of a phone.
  function renderWP(q, host, done, offer) {
    const ents = numEntries(q), single = !ents && !!leadingNumber(q.ans, false), steps = q.steps, right = ents ? ents.map(() => false) : [];
    let shown = 0, gotBtn = null, marked = false;
    const locked = () => right.some(x => !x);
    const lock = () => { if (gotBtn) { setOff(gotBtn, marked || locked()); const hint = BL.$('wp-lock-hint'); if (hint) hint.hidden = !locked(); } };
    host.appendChild(h('p', { class: 'q-stem', html: q.q }));
    host.appendChild(h('textarea', { class: 'input', id: 'wp-work', rows: '5', placeholder: 'Work it out on paper, or here if you like. Nothing you type leaves this page.', 'aria-label': 'Your working' }));
    if (single) {
      const numBox = h('input', { class: 'input num quiz-num', type: 'text', inputmode: 'decimal', id: 'wp-answer', autocomplete: 'off', 'aria-label': 'Your final numerical answer' }), verdict = h('div', { id: 'wp-verdict', role: 'status', class: 'quiz-verdict' });
      numBox.addEventListener('input', () => numFlag(numBox, verdict, false));
      host.appendChild(h('div', { class: 'quiz-num-row' }, h('div', { class: 'field' }, h('label', { for: 'wp-answer', text: 'Final answer, number only (optional)' }), numBox), btn('wp-check', 'Check my number', '', () => {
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
        const box = h('input', { class: 'input num quiz-num', type: 'text', inputmode: 'decimal', id: 'wp-num-' + k, autocomplete: 'off', 'aria-label': entryName(e) + (e.unit ? ', in ' + stripTags(e.unit) : '') }), vd = h('div', { id: 'wp-verdict-' + k, role: 'status', class: 'quiz-verdict' });
        box.addEventListener('input', () => { right[k] = false; numFlag(box, vd, false); BL.clear(vd); lock(); });
        boxes.push(box); verdicts.push(vd);
        host.appendChild(h('div', { class: 'quiz-num-row' }, h('div', { class: 'field' }, h('label', { for: 'wp-num-' + k, text: entryName(e) }), h('div', { class: 'input-unit' }, box, e.unit ? h('span', { html: e.unit }) : null)), vd));
      });
      host.appendChild(h('div', { class: 'row' }, btn('wp-check', ents.length > 1 ? 'Check my numbers' : 'Check my number', '', () => {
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
    const stepWord = () => 'Show step ' + (shown + 1) + ' of ' + steps.length, stepOn = () => { reveal(shown + 1); if (shown < steps.length) try { list.lastChild.scrollIntoView({ block: 'center' }); } catch (e) { /* the page can still be scrolled */ } };
    const list = h('div', { class: 'steps', id: 'wp-steps' }), after = h('div', { class: 'quiz-after', hidden: true });
    host.appendChild(list);
    const nextBtn = btn('wp-next', stepWord(), '', () => reveal(shown + 1)), allBtn = btn('wp-all', 'Show the whole solution', '', () => reveal(steps.length));
    host.appendChild(h('div', { class: 'row' }, nextBtn, allBtn));
    host.appendChild(after);
    offer(stepWord(), stepOn);
    function reveal(upTo) {
      while (shown < upTo && shown < steps.length) { shown++; list.appendChild(h('div', { class: 'step done' }, h('h2', { class: 'step-h', text: 'Step ' + shown }), h('div', { class: 'prose', html: steps[shown - 1] }))); }
      if (shown >= steps.length) {
        nextBtn.hidden = true; allBtn.hidden = true;
        after.appendChild(callout2('Answer', q.ans));
        if (q.x) after.appendChild(callout2('Notes and common mistakes', q.x));
        const more = readMore(q); if (more) after.appendChild(more);
        const how = h('h2', { class: 'quiz-h', id: 'wp-how', tabindex: '-1', text: 'How did it go?' });
        after.appendChild(how); after.appendChild(h('p', { class: 'quiz-text', text: 'Be honest: this is how the item is scheduled for review.' }));
        const marks = [];
        const mk = (id, text, g, cls) => { const b = btn(id, text, cls, () => { if (marked) return; if (isOff(b)) { const hint = BL.$('wp-lock-hint'); if (hint) BL.ui.announce(hint.textContent); return; } marked = true; for (const x of marks) setOff(x, true); done(g); }); marks.push(b); return b; };
        mk('wp-got', 'Got it', 2, 'primary'); mk('wp-part', 'Partly', 1); mk('wp-not', 'Not yet', 0);
        gotBtn = marks[0];
        after.appendChild(h('div', { class: 'row' }, marks));
        if (right.length) { gotBtn.setAttribute('aria-describedby', 'wp-lock-hint'); after.appendChild(h('p', { class: 'small muted', id: 'wp-lock-hint', text: 'Check your numbers above, and get each one right, to use “Got it”. “Partly” and “Not yet” are always open.' })); }
        lock();
        after.hidden = false;
        const toMarks = said => { BL.ui.arrive(how, said); try { gotBtn.parentNode.scrollIntoView({ block: 'center' }); } catch (e) { /* the page can still be scrolled */ } };
        offer('Mark it', () => toMarks('How did it go?'));
        toMarks('The whole solution is shown. How did it go?');     // the two buttons have gone: the focus goes on to the self-mark
      } else { offer(stepWord(), stepOn); nextBtn.lastChild.textContent = stepWord(); announce('Step ' + shown + ' of ' + steps.length + ' shown'); }
    }
  }
  // A written question, marked by the candidate against the marking points.
  function renderSA(q, host, done, offer) {
    const m = marksOf(q), boxes = [];
    host.appendChild(h('p', { class: 'q-stem', html: q.q }));
    const ta = h('textarea', { class: 'input', id: 'written-answer', rows: '8', placeholder: 'Write your answer as you would in the examination, about ' + (m * 20) + ' words. Nothing you type leaves this page.', 'aria-label': 'Your answer' });
    host.appendChild(ta);
    const after = h('div', { class: 'quiz-after', hidden: true }), tick = h('h2', { class: 'quiz-h', tabindex: '-1', text: 'Tick each point your answer made' });
    const open = () => { after.hidden = false; show.hidden = true; ta.readOnly = true; offer('Record my mark', keep); BL.ui.arrive(tick, 'The marking points are shown'); };
    const keep = () => { if (isOff(rb)) return; setOff(rb, true); const s = score(); done(gradeOfFraction(s / m), { score: s }); };
    const show = btn('written-mark', 'Show the marking points', 'primary', open);
    offer('Show the marking points', open);
    host.appendChild(h('div', { class: 'row' }, show));
    const total = h('b', { class: 'num', id: 'written-total', text: '0 / ' + m }), score = () => Math.min(m, boxes.filter(b => b.checked).length);
    after.appendChild(tick);
    q.points.forEach((p, k) => { const t = tickLine('pt-' + k, p, () => { total.textContent = score() + ' / ' + m; }); boxes.push(t.box); after.appendChild(t.el); });
    after.appendChild(h('div', { class: 'quiz-total' }, h('span', { text: 'Your mark' }), total));
    if (q.x) after.appendChild(callout2('A model answer', q.x));
    const more = readMore(q); if (more) after.appendChild(more);
    const rb = btn('written-done', 'Record my mark', 'primary', keep);
    after.appendChild(h('div', { class: 'row' }, rb));
    host.appendChild(after);
  }
  // A finished item shown for review: no interaction. chosen: the option the trainee picked (multiple choice), if known.
  let reviewN = 0;
  function reviewCard(q, chosen) {
    const c = h('div', { class: 'quiz-review-body' }), k = kindOf(q);
    if (k === 'mcq') { renderMcq(q, c, { id: 'rv' + (++reviewN), chosen: chosen === undefined ? null : chosen, order: range(q.o.length) }).reveal(chosen); return c; }
    c.appendChild(h('p', { class: 'q-stem', html: q.q }));
    if (k === 'sa') { c.appendChild(h('ul', null, q.points.map(p => h('li', { html: p })))); if (q.x) c.appendChild(callout2('A model answer', q.x)); }
    else { c.appendChild(h('ol', null, q.steps.map(p => h('li', { html: p })))); c.appendChild(callout2('Answer', q.ans)); if (q.x) c.appendChild(h('p', { class: 'small muted', html: q.x })); }
    const more = readMore(q); if (more) c.appendChild(more);
    return c;
  }
  // The questions of a finished set or paper as rows that open onto the question: rows = [{ q, choice, n, state: 'right' | 'part' | 'wrong', word }]
  const STATE_ICON = { right: 'check', part: 'next', wrong: 'close' };
  const reviewRows = rows => h('div', { class: 'quiz-items' }, rows.map(r => BL.ui.disclosure(h('span', { class: 'quiz-item' }, h('span', { class: 'quiz-item-n', text: String(r.n) }), h('span', { class: 'quiz-item-t' }, h('span', { class: 'quiz-item-q', html: r.q.q }), h('span', { class: 'quiz-item-m', text: topicInfo(r.q.t).name + (kindOf(r.q) === 'mcq' && LEVEL[r.q.lv] ? ' · ' + LEVEL[r.q.lv] : ' · ' + KIND[kindOf(r.q)]) })),
    h('span', { class: 'quiz-item-s ' + r.state }, BL.ui.icon(STATE_ICON[r.state], { size: 16, stroke: 2.2 }), h('span', { text: r.word }))), reviewCard(r.q, r.choice), { id: 'quiz-item-' + r.n, class: 'quiz-item-d' })));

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
    const rows = [h('h3', { class: 'qz-mv-h', text: 'Accuracy by topic, all attempts' + (tops.length > 8 ? ' (the eight that moved most)' : '') })];
    for (const t of shown) rows.push(h('div', { class: 'qz-mv', 'data-topic': t.key }, h('span', { text: t.name }), h('span', { class: 'qz-mv-n', text: pct(t.a) + ' → ' + pct(t.b) }), delta(t.a, t.b)));
    if (mv.mods.length) {
      rows.push(h('h3', { class: 'qz-mv-h', text: 'Syllabus progress' }));
      for (const m of mv.mods) rows.push(h('div', { class: 'qz-mv' }, h('a', { href: '#module-' + m.id, text: m.name }), h('span', { class: 'qz-mv-n', text: pct(m.a) + ' → ' + pct(m.b) }), delta(m.a, m.b)));
    }
    const sched = [mv.up ? mv.up + ' moved up the review schedule' : '', mv.retired ? mv.retired + ' retired from it' : '', mv.again ? mv.again + ' come back at once' : ''].filter(Boolean);
    rows.push(h('h3', { class: 'qz-mv-h', text: 'Review' }));
    rows.push(h('div', { class: 'qz-mv' }, h('span', { text: sched.length ? sched.join('; ') + '.' : 'Nothing moved in the review schedule.' }), h('span', { class: 'qz-mv-n', text: 'due today ' + mv.dueA + ' → ' + mv.dueB }), mv.dueB < mv.dueA ? BL.ui.badge('Fewer due', 'good') : h('span')));
    if (bestRun > 0) rows.push(h('h3', { class: 'qz-mv-h', text: 'Streak' }), h('div', { class: 'qz-mv' }, h('span', { text: 'Longest run of right answers in this set' }), h('span', { class: 'qz-mv-n', text: bestRun + ' in a row' }), bestRun >= 10 ? BL.ui.badge('Ten in a row', 'good') : h('span')));
    return part('quiz-moved-panel', 'What moved', h('div', { class: 'qz-moved', id: 'quiz-moved' }, rows));
  }
  // o: { title, rapid, review, again: starts another set of the same kind, back }
  function session(host, items, o) {
    o = o || {};
    if (!items.length) { BL.toast('No questions to show.'); return; }
    stopAll(); Q.lastItems = items;
    const n = items.length, results = [], snap = snapshot(items), rapid = !!o.rapid, auto = rapid && optsOf().auto !== false, name = o.title || 'Questions';
    let H = host, i = 0, answered = false, run = 0, bestRun = 0, autoT = 0, foot = null, nextBtn = null, rule = null;
    const back = () => { LIVE = null; if (o.back) o.back(); else menu(H); };
    const stopAuto = () => { if (autoT) { clearTimeout(autoT); autoT = 0; const a = BL.$('quiz-auto-note'); if (a) { const had = a.contains(document.activeElement), nx = BL.$('quiz-next'); a.remove(); if (had && nx) nx.focus({ preventScroll: true }); } } };
    const mount = () => { cleanup = stopAuto; BL.setTitle(name); };
    const me = { title: name, paper: false, where: () => 'Question ' + Math.min(n, i + 1 + (answered ? 1 : 0)) + ' of ' + n, pause: stopAuto, resume(x) { H = x; stopAll(); begin(me); mount(); if (answered) step(); else show(); } };
    begin(me); mount();
    const streakChip = () => h('span', { class: 'quiz-streak' + (run >= 5 ? ' hot' : ''), id: 'quiz-streak', hidden: !rapid && bestRun < 2, title: 'Right answers in a row; your longest in this set is ' + bestRun }, BL.ui.icon('bolt', { size: 16 }), h('span', { class: 'quiz-streak-w', text: 'Streak ' }), h('b', { text: String(run) }), bestRun > run ? h('span', { class: 'dim', text: ' best ' + bestRun }) : null);
    function show() {
      const q = items[i], k = kindOf(q), r = rec(), at = 'Question ' + (i + 1) + ' of ' + n;
      let cur = null;
      answered = false; stopAuto();
      const col = column(H), head = quizHead({ eyebrow: name, id: 'quiz-count', title: at + (k === 'mcq' ? '' : ' · ' + marksOf(q) + ' marks'), end: [streakChip(), btn('quiz-quit', 'Leave', 'quiet', back)] });
      rule = progressRule(results.map(x => x.grade), i, n);
      const body = h('div', { class: 'quiz-body' }), hint = h('p', { class: 'quiz-hint', id: 'quiz-hint' });
      col.appendChild(head); col.appendChild(rule);
      col.appendChild(h('div', { class: 'quiz-tags' }, h('span', { class: 'quiz-tag', text: KIND[k] }), k === 'mcq' && LEVEL[q.lv] ? h('span', { class: 'quiz-tag', text: LEVEL[q.lv] }) : null, h('span', { class: 'quiz-topic', text: topicInfo(q.t).name })));
      col.appendChild(body);
      const word = i === n - 1 ? 'Finish' : k === 'mcq' ? 'Next question' : 'Next';
      const wait = k === 'mcq' ? 'Choose an answer first' : k === 'wp' ? 'Show the solution and mark yourself first' : 'Show the marking points and record your mark first';
      nextBtn = btn('quiz-next', word, 'primary', () => { if (!answered) { BL.ui.announce(wait); return; } next(); });
      nextBtn.appendChild(BL.ui.icon('arrow-right', { size: 16 }));
      if (k !== 'mcq') nextBtn.setAttribute('aria-disabled', 'true');
      const check = k === 'mcq' ? btn('quiz-check', 'Check', 'primary', () => { if (cur.picked() === null) { BL.ui.announce(wait); return; } answer(); }) : null;
      // on a phone the bar holds the step that is wanted now (show a step, mark it) until the item is marked; then Next
      let actFn = null; const actBtn = k === 'mcq' ? null : btn('quiz-act', '', 'primary', () => { if (actFn) actFn(); });
      const offer = (label, fn) => { actFn = fn; actBtn.lastChild.textContent = label; };
      let choice;
      const done = (grade, extra) => {
        if (answered) return; answered = true; record(q, grade, extra); results.push({ q: q, grade: grade, choice: choice });
        run = grade === 2 ? run + 1 : 0; bestRun = Math.max(bestRun, run);
        const chip = BL.$('quiz-streak'); if (chip) { chip.replaceWith(streakChip()); if (run && run % 5 === 0) BL.ui.celebrate(BL.$('quiz-streak'), 'small'); }
        const fresh = progressRule(results.map(x => x.grade), -1, n); rule.replaceWith(fresh); rule = fresh;
        if (run > 0 || grade < 2) mission('progress', 'questions-tenrow', Math.min(1, run / 10), run + ' in a row');
        if (run >= 10) mission('complete', 'questions-tenrow', { stars: run >= 20 ? 3 : run >= 15 ? 2 : 1, value: run, note: 'Right in a row' });
        nextBtn.hidden = false; nextBtn.removeAttribute('aria-disabled'); if (check) check.hidden = true; if (actBtn) actBtn.hidden = true;
        hint.textContent = '';
        if (cur) nextBtn.setAttribute('aria-describedby', cur.explain.id);
        nextBtn.focus({ preventScroll: true });
        // what the answer brought is in view: the explanation, and the button under it when the bar is part of the page
        try { const see = foot.classList.contains('is-fixed') ? (cur ? cur.explain : null) : foot; if (see && see.scrollIntoView) see.scrollIntoView({ block: 'nearest' }); } catch (e) { /* the page can still be scrolled */ }
        if (auto && grade === 2) {
          const ms = 1600, note = h('span', { class: 'qz-auto', id: 'quiz-auto-note' }, h('span', { class: 'qz-auto-bar', 'aria-hidden': 'true' }, h('i')), h('span', { text: 'Next in a moment' }), btn('quiz-stay', 'Stay', 'small quiet', () => { stopAuto(); nextBtn.focus({ preventScroll: true }); }));
          note.firstChild.firstChild.style.setProperty('--qz-auto', ms + 'ms');
          foot.insertBefore(note, nextBtn);
          autoT = setTimeout(() => { autoT = 0; next(); }, ms);
        }
      };
      function answer() {
        choice = cur.picked(); if (answered || choice === null) return;
        const ok = choice === q.a; cur.reveal(choice);
        announce(ok ? 'Correct' : 'Not correct. The answer is ' + ABC[cur.order.indexOf(q.a)]);
        done(ok ? 2 : 0);
      }
      if (k === 'mcq') {
        cur = renderMcq(q, body, { compact: rapid, check: check, onPick() { check.removeAttribute('aria-disabled'); if (!rapid) hint.textContent = 'Press Check when you are sure.'; } });
        // rapid fire: a click on an option, or its letter, answers at once; the arrow keys only choose, and Check answers
        if (rapid) cur.group.el.addEventListener('click', ev => { if (!answered && ev.target && (!ev.target.closest || ev.target.closest('.opt'))) answer(); });
      } else if (k === 'wp') renderWP(q, body, done, offer); else renderSA(q, body, done, offer);
      const letters = cur ? 'A to ' + ABC[cur.places - 1] + ' or 1 to ' + cur.places : '', keysOn = !!(BL.ui.keys && BL.ui.keys.single && BL.ui.keys.single());
      if (cur) hint.textContent = rapid ? 'Click an answer to give it.' + (keysOn ? ' Keys: ' + letters + '.' : '') : 'Choose an answer, then check it.' + (keysOn ? ' Keys: ' + letters + ', then Enter.' : '');
      // the letter and digit keys belong to the question: they act only with the focus inside it, and not when single keys are turned off
      col.addEventListener('keydown', ev => {
        if (autoT && !((ev.target === nextBtn || ev.target.id === 'quiz-stay') && (ev.key === 'Enter' || ev.key === ' ')) && ev.key !== 'Tab' && ev.key !== 'Shift') stopAuto();
        if (!cur || answered || ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey || !(BL.ui.keys && BL.ui.keys.single && BL.ui.keys.single())) return;
        if (ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName || '')) return;
        const c = String(ev.key || '').toLowerCase(); if (c.length !== 1) return;
        const p = '12345678'.indexOf(c) >= 0 ? '12345678'.indexOf(c) : 'abcdefgh'.indexOf(c);
        if (p < 0 || p >= cur.places) return;
        ev.preventDefault(); cur.pick(p);
        if (rapid) answer(); else { const row = BL.$('opt-' + p); if (row) row.focus(); }
      });
      col.addEventListener('click', ev => { if (autoT && ev.target && ev.target.closest && ev.target.closest('summary, a, textarea')) stopAuto(); });
      const fb = h('input', { type: 'checkbox', class: 'ui-check', id: 'quiz-flag', on: { change: () => { stopAuto(); flag(q.id, fb.checked); } } }); fb.checked = flagged(q, r);
      const flagEl = h('label', { class: 'check quiz-flag' }, fb, h('span', { text: 'Flag to come back to' }));
      if (check) { nextBtn.hidden = true; check.setAttribute('aria-disabled', 'true'); }
      col.appendChild(h('div', { class: 'quiz-foot' }, flagEl, hint));
      foot = questionBar(col, [check, actBtn, nextBtn]);
      arrive(head.querySelector('h1'), at);
    }
    function step() { i++; if (i >= n) { LIVE = null; summary(H, results, name, back, { snap: snap, bestRun: bestRun, rapid: rapid, review: !!o.review, items: items, again: o.again }); } else show(); }
    function next() { if (!answered) return; stopAuto(); step(); }
    show();
  }
  function summary(host, results, title, back, x) {
    stopAll(); x = x || {};
    const n = results.length, ok = results.filter(r => r.grade === 2).length, some = results.filter(r => r.grade === 1).length, by = {};
    for (const r of results) { const b = by[r.q.t] || (by[r.q.t] = [0, 0]); b[1]++; if (r.grade === 2) b[0]++; }
    // missions that a finished set can complete
    if (x.rapid && n >= 5 && n >= Math.min(20, (x.items || results).length)) mission('complete', 'questions-rapid', { stars: ok >= 18 ? 3 : ok >= 15 ? 2 : 1, value: ok, unit: 'of ' + n, note: 'Right' });
    if (x.review && n && !dueItems().length) mission('complete', 'questions-review', { stars: 3, value: n, note: 'Reviewed' });
    const missed = results.filter(r => r.grade < 2), said = ok + ' of ' + n + ' right' + (some ? ' (' + some + ' partly)' : '');
    let mv = null; try { if (x.snap) mv = movedSince(x.snap, x.items || results.map(r => r.q)); } catch (e) { console.error(e); }
    BL.setTitle(title + ', results');
    const col = column(host), head = quizHead({ eyebrow: title, id: 'quiz-score', title: said, end: [btn('quiz-again', 'Back to Questions', 'quiet', back || (() => menu(host)))] });
    col.appendChild(head); col.appendChild(progressRule(results.map(r => r.grade), -1, n));
    const line = missed.length ? (missed.length === 1 ? 'One to look at again. It comes' : missed.length + ' to look at again. They come') + ' back in your review.' : 'Nothing to review: every answer was right.';
    const redo = missed.length ? btn('quiz-review-missed', missed.length === 1 ? 'Try the one you missed again' : 'Try the ' + missed.length + ' you missed again', 'primary', () => session(host, shuffle(missed.map(r => r.q)), { title: 'The ones you missed' }), 'repeat') : null;
    const more = x.rapid ? btn('quiz-rapid-again', 'Another round', missed.length ? '' : 'primary', () => MODES.rapid(host), 'play') : x.again ? btn('quiz-more', 'Another set', missed.length ? '' : 'primary', () => x.again(), 'play') : null;
    col.appendChild(h('div', { class: 'quiz-scorebox' }, h('div', { class: 'quiz-pct', id: 'qz-s-score', 'aria-hidden': 'true' }, h('b', { text: String(ok) }), h('span', { text: '/' + n })),
      h('div', { class: 'quiz-scoretext' }, h('p', { text: line }), x.bestRun ? h('p', { class: 'quiz-sub', id: 'quiz-best-run', text: 'Longest run: ' + x.bestRun + ' in a row.' }) : null, redo || more ? h('div', { class: 'row' }, redo, more) : null)));
    if (n && ok === n) BL.ui.celebrate(head, 'big', { origin: head });
    const topicRows = Object.keys(by).map(t => ({ label: topicInfo(t).name, value: by[t][1] ? by[t][0] / by[t][1] : 0, text: by[t][0] + ' of ' + by[t][1] }));
    col.appendChild(part('quiz-topic-panel', 'By topic', PGQ().bars(topicRows, { label: 'Right answers by topic', id: 'quiz-results-by-topic' }), { note: 'Right, of those asked' }));
    if (n) col.appendChild(part('quiz-each', n === 1 ? 'The question' : 'The ' + n + ' questions', reviewRows(results.map((r, j) => ({ q: r.q, choice: r.choice, n: j + 1, state: r.grade === 2 ? 'right' : r.grade === 1 ? 'part' : 'wrong', word: r.grade === 2 ? 'Right' : r.grade === 1 ? 'Partly' : 'Missed' })))));
    if (mv) col.appendChild(movedPanel(mv, x.bestRun || 0));
    arrive(head.querySelector('h1'), said);
  }

  // ---------- timers ----------
  // total: seconds to count down from, or null for an untimed paper, which counts up (onTick gets the time taken) and never ends by itself.
  // stop() and go() hold it and let it run on; the time while it is held does not count.
  function startClock(total, onTick, onEnd) {
    let left = total === null ? Infinity : total, used = 0, t = 0, over = false;
    const tick = () => {
      used += Q.tickStep;
      if (total === null) { onTick(used); return; }
      left -= Q.tickStep; onTick(Math.max(0, left)); if (left <= 0) { clearInterval(t); t = 0; over = true; onEnd(); }
    };
    const go = () => { if (!t && !over) t = setInterval(tick, Q.tickMs); };
    go();
    return { stop: () => { clearInterval(t); t = 0; }, go: go, left: () => left, used: () => used };
  }
  const taken = (clk, total) => (total === null ? clk.used() : total - Math.max(0, clk.left()));
  // The clock of a paper: a word and the time. It says itself twice: at five minutes and at one minute left.
  function paperClock(total) {
    const time = h('b', { class: 'quiz-clock', id: 'paper-clock', text: mmss(total === null ? 0 : total) }), el = h('div', { class: 'qz-clock', role: 'timer', 'aria-live': 'off' }, h('span', { text: total === null ? 'Time taken' : 'Time left' }), time), said = {};
    return { el: el, tick(s) {
      time.textContent = mmss(s); if (total === null) return;
      el.classList.toggle('low', s <= 60);
      for (const m of [5, 1]) if (s <= m * 60 && total > m * 60 && !said[m]) { said[m] = true; if (s > 0) BL.ui.announce(m === 1 ? 'One minute left' : 'Five minutes left'); }
    } };
  }
  // tx: the time choice used (a paper at standard time leaves it out, so older and standard records look the same)
  function recordPaper(kind, title, score, max, secs, tx) {
    const r = rec(), p = { t: Date.now(), kind: kind, title: title, score: score, max: max, secs: secs };
    if (tx !== undefined && tx !== 1) p.tx = tx;
    r.papers.push(p); if (r.papers.length > 40) r.papers = r.papers.slice(-40); save(r);
  }
  // A paper's own Leave: the paper is kept with its clock stopped, and the hub offers the way back.
  const leavePaper = host => { const x = keepLive(); menu(host); if (x) BL.ui.announce('Paper kept, clock stopped. The way back is at the top of this page.'); };

  // The results page of a timed paper or oral: rows = [{ q, got, max }].
  function examSummary(host, info) {
    stopAll(); LIVE = null;
    const score = info.rows.reduce((a, x) => a + x.got, 0), max = info.rows.reduce((a, x) => a + x.max, 0), pc = max ? Math.round(100 * score / max) : 0, said = score + ' of ' + max + (info.unit || ' marks') + ' (' + pc + '%)';
    if (info.rows.length) mission('complete', 'questions-paper', { stars: pc >= 70 ? 3 : pc >= 50 ? 2 : 1, value: pc, unit: '%', note: info.title });
    BL.setTitle(info.title + ', results');
    const w = surface(host); w.classList.add('quiz-wide');
    const head = quizHead({ eyebrow: info.title, id: 'exam-score', title: said, subClass: 'pg-sub', sub: 'Practice in the style of the examination, not an official paper' + (info.secs ? '; time used ' + mmss(info.secs) : '') + '. ' + (info.timeText ? 'Time: ' + info.timeText + '. ' : '')
      + (info.nums ? 'Numbers right: ' + info.nums.reduce((a, x) => a + x.k, 0) + ' of ' + info.nums.reduce((a, x) => a + x.n, 0) + ' (the marks are your own). ' : '') + 'A percentage here does not predict a result.',
      end: [btn('go-dash', 'Your record', '', () => dashboardView(host), 'chart'), btn('quiz-again', 'Back to Questions', '', () => menu(host))] });
    w.appendChild(head);
    w.appendChild(BL.ui.tiles([BL.ui.tile({ id: 'qz-e-score', label: 'Score', value: score + ' / ' + max }), BL.ui.tile({ id: 'qz-e-pct', label: 'Percentage', value: pc, unit: '%' }),
      BL.ui.tile({ id: 'qz-e-items', label: info.unit && /question/.test(info.unit) ? 'Questions' : 'Items', value: info.rows.length }), info.secs ? BL.ui.tile({ id: 'qz-e-time', label: 'Time used', value: mmss(info.secs), unit: 'min' }) : null].filter(Boolean)));
    const tab = (name, keyOf, labelOf, id) => {
      const by = new Map();
      for (const x of info.rows) { const k = keyOf(x.q); const b = by.get(k) || { got: 0, max: 0, n: 0 }; b.got += x.got; b.max += x.max; b.n++; by.set(k, b); }
      const share = b => (b.max ? b.got / b.max : 0), list = Array.from(by.entries()).sort((x, y) => share(x[1]) - share(y[1]));
      const bars = list.map(([k, b]) => ({ label: labelOf(k), value: share(b), text: Math.round(100 * share(b)) + '%', sub: b.got + ' of ' + b.max })),
        t = BL.ui.table({ id: id, columns: [{ key: 'a', label: name.replace(/^By /, '') }, { key: 'b', label: 'Marks', num: true }, { key: 'c', label: 'Share', num: true }], rows: list.map(([k, b]) => [labelOf(k), b.got + ' / ' + b.max, Math.round(100 * share(b)) + '%']) });
      return part(id + '-panel', name, [PGQ().bars(bars, { label: name }), BL.ui.disclosure('As a table', t)]);
    };
    const side = [];
    if (info.group) side.push(tab(info.groupLabel || 'By content area', q => { const g = info.group(q); return g === null || g === undefined ? 'other' : g; }, g => (g === 'other' ? 'Other' : info.groupName(g)), 'exam-by-group'));
    side.push(tab('By topic', q => q.t, k => topicInfo(k).name, 'exam-by-topic'));
    if (info.levels) side.push(tab('By level', q => q.lv, k => LEVEL[k] || 'Unknown', 'exam-by-level'));
    if (info.nums) side.push(part('exam-numbers-panel', 'Numbers right', BL.ui.table({ id: 'exam-numbers', columns: [{ key: 'q', label: 'Question' }, { key: 'n', label: 'Numbers right', num: true }], rows: info.nums.map(x => ['Question ' + (x.j + 1), x.k + ' of ' + x.n]) })));
    const missed = info.rows.map((x, j) => Object.assign({ n: j + 1 }, x)).filter(x => x.got < x.max);
    w.appendChild(h('div', { class: 'quiz-two' }, part('exam-missed', missed.length ? 'Where marks were lost' : 'Full marks', missed.length ? reviewRows(missed.slice(0, 40).map(x => ({ q: x.q, choice: x.choice, n: x.n, state: x.got > 0 ? 'part' : 'wrong', word: info.levels ? 'Missed' : x.got + ' of ' + x.max }))) : h('p', { class: 'quiz-text', text: 'Every mark was earned.' }), { note: missed.length > 40 ? 'The first 40 of ' + missed.length : null }),
      h('div', { class: 'quiz-side' }, side)));
    arrive(head.querySelector('h1'), said);
  }

  // The numbers of a paper's questions: the one on the page is current; each says whether it is answered and marked for review.
  function paperNav(qs, now, has, rev, go) {
    return h('nav', { class: 'quiz-nav', 'aria-label': 'Questions in this paper' }, qs.map((q, j) => {
      const on = j === now, a = has(j), r = rev(j);
      return h('button', { class: 'quiz-nav-b' + (a ? ' has-answer' : '') + (r ? ' to-review' : ''), type: 'button', id: 'nav-' + j, 'aria-current': on ? 'true' : null, 'aria-label': 'Question ' + (j + 1) + (a ? ', answered' : ', not answered') + (r ? ', marked for review' : ''), on: { click: () => go(j) } }, String(j + 1), r ? BL.ui.icon('flag', { size: 12 }) : null);
    }));
  }

  // ---------- a timed block of multiple-choice questions ----------
  function mcqExam(host, cfg) {
    stopAll(); Q.lastItems = cfg.items;
    const qs = cfg.items, n = qs.length, ans = new Array(n).fill(undefined), orders = qs.map(q => shuffle(range(q.o.length))), review = new Array(n).fill(false);
    const total = cfg.minutes === null || cfg.minutes === undefined ? null : cfg.minutes * 60;     // null: untimed
    let H = host, i = 0, finished = false, sure = false;
    const face = paperClock(total), clk = startClock(total, face.tick, () => hand(true));
    const mount = () => { cleanup = clk.stop; Q.active = { kind: cfg.kind, hand: () => hand(true), answers: ans }; BL.setTitle(cfg.title); };
    const me = { title: cfg.title, paper: true, where: () => 'Question ' + (i + 1) + ' of ' + n + ' · ' + ans.filter(a => a !== undefined).length + ' answered · ' + (total === null ? mmss(clk.used()) + ' taken' : mmss(clk.left()) + ' left'), pause: clk.stop, resume(x) { H = x; stopAll(); begin(me); mount(); clk.go(); drawQ(); } };
    begin(me); mount();
    function drawQ() {
      sure = false;
      const at = 'Question ' + (i + 1) + ' of ' + n, col = column(H), head = quizHead({ eyebrow: cfg.title, id: 'quiz-count', title: at, sub: cfg.groupName(cfg.group(qs[i])), end: [face.el, btn('quiz-quit', 'Leave', 'quiet', () => leavePaper(H))] });
      const body = h('div', { class: 'quiz-body' }), note = h('p', { class: 'quiz-hint', id: 'paper-note' });
      let nav = null;
      const drawNav = () => { const x = paperNav(qs, i, j => ans[j] !== undefined, j => review[j], j => { i = j; drawQ(); }); if (nav) nav.replaceWith(x); nav = x; return x; };
      const nextBtn = btn('paper-next', 'Next', 'primary', () => { i++; drawQ(); }), handBtn = btn('paper-hand', 'Hand in', i === n - 1 ? 'primary' : '', () => {
        const blank = ans.filter(a => a === undefined).length;
        if (blank && !sure) { sure = true; note.textContent = many(blank, 'question') + ' not answered. Press Hand in again to finish anyway.'; BL.ui.announce(note.textContent); return; }
        hand(false);
      });
      const cur = renderMcq(qs[i], body, { order: orders[i], chosen: ans[i], check: i === n - 1 ? handBtn : nextBtn, onPick(oi) { ans[i] = oi; sure = false; note.textContent = ''; drawNav(); } });
      col.addEventListener('keydown', ev => {
        if (ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey || !(BL.ui.keys && BL.ui.keys.single && BL.ui.keys.single()) || (ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName || ''))) return;
        const c = String(ev.key || '').toLowerCase(); if (c.length !== 1) return;
        const p = '12345678'.indexOf(c) >= 0 ? '12345678'.indexOf(c) : 'abcdefgh'.indexOf(c); if (p < 0 || p >= cur.places) return;
        ev.preventDefault(); cur.pick(p); const row = BL.$('opt-' + p); if (row) row.focus();
      });
      const rv = h('input', { type: 'checkbox', class: 'ui-check', id: 'paper-review', on: { change: () => { review[i] = rv.checked; drawNav(); } } }); rv.checked = review[i];
      const prevBtn = btn('paper-prev', 'Previous', '', () => { i--; drawQ(); });
      prevBtn.disabled = i === 0; nextBtn.disabled = i === n - 1; if (i === n - 1) nextBtn.classList.remove('primary');
      col.appendChild(head); col.appendChild(body);
      col.appendChild(h('div', { class: 'quiz-foot' }, h('label', { class: 'check quiz-flag' }, rv, h('span', { text: 'Mark for review' })), note));
      questionBar(col, [prevBtn, nextBtn, handBtn]);
      col.appendChild(drawNav());
      arrive(head.querySelector('h1'), at);
    }
    function hand(timeUp) {
      if (finished) return; finished = true; clk.stop();
      const rows = qs.map((q, j) => { const ok = ans[j] === q.a; if (ans[j] !== undefined) record(q, ok ? 2 : 0); return { q: q, got: ok ? 1 : 0, max: 1, choice: ans[j] }; });
      const secs = taken(clk, total), sc = rows.reduce((a, x) => a + x.got, 0);
      recordPaper(cfg.kind, cfg.title, sc, n, secs, cfg.tx);
      examSummary(H, { title: cfg.title + (timeUp ? ' (time up)' : ''), rows: rows, secs: secs, unit: ' questions', group: cfg.group, groupName: cfg.groupName, levels: true, timeText: cfg.timeText });
    }
    drawQ();
  }

  // ---------- a timed written paper, self-marked ----------
  function writtenExam(host, cfg) {
    stopAll(); Q.lastItems = cfg.items;
    const qs = cfg.items, n = qs.length, total = cfg.minutes === null || cfg.minutes === undefined ? null : cfg.minutes * 60, texts = qs.map(() => ({ text: '', num: '', nums: [] })), ticks = qs.map(() => ({}));
    if (!n) { BL.toast('Nothing to put in a paper.'); return menu(host); }
    let H = host, i = 0, marking = null;
    const face = paperClock(total), clk = startClock(total, face.tick, () => hand(true)), sumMarks = qs.reduce((a, q) => a + marksOf(q), 0);
    const mount = () => { cleanup = clk.stop; Q.active = { kind: cfg.kind, hand: () => hand(true), texts: texts }; BL.setTitle(cfg.title); };
    const me = { title: cfg.title, paper: true, where: () => (marking ? 'Handed in, ready for you to mark' : 'Question ' + (i + 1) + ' of ' + n + ' · ' + (total === null ? mmss(clk.used()) + ' taken' : mmss(clk.left()) + ' left')), pause: clk.stop, resume(x) { H = x; stopAll(); begin(me); mount(); if (marking) markPhase(); else { clk.go(); drawQ(); } } };
    begin(me); mount();
    const has = j => !!(texts[j].text || texts[j].num || texts[j].nums.some(Boolean));
    function drawQ() {
      const q = qs[i], k = kindOf(q), at = 'Question ' + (i + 1) + ' of ' + n, col = column(H);
      const head = quizHead({ eyebrow: cfg.title + ' · ' + sumMarks + ' marks', id: 'quiz-count', title: at + ' · ' + marksOf(q) + ' marks', sub: cfg.groupName(cfg.group(q)), end: [face.el, btn('quiz-quit', 'Leave', 'quiet', () => leavePaper(H))] }), body = h('div', { class: 'quiz-body' });
      let nav = null;
      const drawNav = () => { const x = paperNav(qs, i, has, () => false, j => { i = j; drawQ(); }); if (nav) nav.replaceWith(x); nav = x; return x; };
      body.appendChild(h('p', { class: 'q-stem', html: q.q }));
      const ta = h('textarea', { class: 'input', id: 'exam-text', rows: k === 'wp' ? '10' : '9', 'aria-label': 'Your answer', placeholder: k === 'wp' ? 'Show your working. Nothing you type leaves this page.' : 'Write your answer. About ' + (marksOf(q) * 20) + ' words. Nothing you type leaves this page.' });
      ta.value = texts[i].text; ta.addEventListener('input', () => { const was = has(i); texts[i].text = ta.value; if (was !== has(i)) drawNav(); });
      body.appendChild(ta);
      const ents = k === 'wp' ? numEntries(q) : null;
      // a number that cannot be read is reported beside its box when the box is left; whether it is right is shown only after the paper
      const numBox = (id, label, aria, value, set, unit) => {
        const nb = h('input', { class: 'input num quiz-num', type: 'text', inputmode: 'decimal', id: id, autocomplete: 'off', 'aria-label': aria }), msg = h('div', { id: id + '-msg', role: 'status', class: 'quiz-verdict' });
        nb.value = value; nb.addEventListener('input', () => { set(nb.value); numFlag(nb, msg, false); BL.clear(msg); drawNav(); });
        nb.addEventListener('change', () => { BL.clear(msg); if (nb.value.trim() && !leadingNumber(nb.value, true)) { numFlag(nb, msg, true); msg.appendChild(h('span', null, numMsg())); } else numFlag(nb, msg, false); });
        return h('div', { class: 'quiz-num-row' }, h('div', { class: 'field' }, h('label', { for: id, text: label }), unit ? h('div', { class: 'input-unit' }, nb, h('span', { html: unit })) : nb), msg);
      };
      if (ents && ents.length) ents.forEach((e, kk) => body.appendChild(numBox('exam-num-' + kk, entryName(e), entryName(e) + (e.unit ? ', in ' + stripTags(e.unit) : ''), texts[i].nums[kk] || '', v => { texts[i].nums[kk] = v; }, e.unit)));
      else if (k === 'wp' && !ents && leadingNumber(q.ans, false)) body.appendChild(numBox('exam-num', 'Final answer, number only (optional)', 'Final numerical answer', texts[i].num, v => { texts[i].num = v; }));
      const prevBtn = btn('paper-prev', 'Previous', '', () => { i--; drawQ(); }), nextBtn = btn('paper-next', 'Next', i === n - 1 ? '' : 'primary', () => { i++; drawQ(); });
      prevBtn.disabled = i === 0; nextBtn.disabled = i === n - 1;
      col.appendChild(head); col.appendChild(body);
      questionBar(col, [prevBtn, nextBtn, btn('paper-hand', 'Hand in and mark', i === n - 1 ? 'primary' : '', () => hand(false))]);
      col.appendChild(drawNav());
      arrive(head.querySelector('h1'), at);
    }
    function hand(timeUp) {
      if (marking) return; clk.stop();
      marking = { timeUp: timeUp, secs: taken(clk, total) };
      markPhase();
    }
    // After the paper: the marking points and steps as checklists. The candidate marks; the total is added up here.
    function markPhase() {
      const marks = qs.map(() => 0), totalEl = h('b', { class: 'num', id: 'exam-total', text: '0 / ' + sumMarks }), numRes = [], col = column(H);
      const upd = () => { totalEl.textContent = marks.reduce((a, b) => a + b, 0) + ' / ' + sumMarks; };
      const head = quizHead({ eyebrow: cfg.title + (marking.timeUp ? ' (time up)' : ''), title: 'Mark your own paper', sub: 'Tick each marking point your answer earned; do not give yourself a point for something you only half said. For a worked problem, tick the steps your working reached; the marks are shared across the steps. In the style of a written examination, not an official paper.', end: [btn('quiz-quit', 'Leave', 'quiet', () => leavePaper(H))] });
      col.appendChild(head);
      qs.forEach((q, j) => {
        const k = kindOf(q), m = marksOf(q), boxes = [], mk = h('b', { class: 'num', text: '0 / ' + m }), list = k === 'sa' ? q.points : q.steps;
        const calc = () => { const t = boxes.filter(b => b.checked).length; marks[j] = k === 'sa' ? Math.min(m, t) : Math.round(m * t / list.length); mk.textContent = marks[j] + ' / ' + m; upd(); };
        const card = h('section', { class: 'quiz-mark', 'aria-labelledby': 'mk-h-' + j }, h('div', { class: 'quiz-part-h' }, h('h2', { id: 'mk-h-' + j, text: 'Question ' + (j + 1) }), h('span', { class: 'quiz-part-note', text: m + ' marks · ' + topicInfo(q.t).name })),
          h('p', { class: 'q-stem', html: q.q }), h('h3', { class: 'quiz-h', text: 'What you wrote' }), h('div', { class: 'quiz-given', text: texts[j].text.trim() || '(nothing written)' }));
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
        card.appendChild(h('h3', { class: 'quiz-h', text: k === 'sa' ? 'Marking points: tick those you made' : 'Steps of the solution: tick those your working reached' }));
        list.forEach((p, s) => { const t = tickLine('mk-' + j + '-' + s, p, () => { ticks[j][s] = t.box.checked; calc(); }); t.box.checked = !!ticks[j][s]; boxes.push(t.box); card.appendChild(t.el); });
        if (q.x) card.appendChild(callout2('Notes', q.x));
        card.appendChild(h('div', { class: 'quiz-total' }, h('span', { text: 'Your mark' }), mk));
        if (boxes.some(b => b.checked)) calc();
        col.appendChild(card);
      });
      questionBar(col, [h('span', { class: 'quiz-total' }, h('span', { text: 'Total' }), totalEl), btn('exam-finish', 'Finish and record', 'primary', () => {
        // the score stays the candidate's own; what goes into the question record is capped at "partly" when a number was not right
        const rows = qs.map((q, j) => { const m = marksOf(q), nr = numRes.find(x => x.j === j); let g = gradeOfFraction(marks[j] / m); if (nr && nr.k < nr.n) g = Math.min(g, 1); record(q, g, { score: marks[j] }); return { q: q, got: marks[j], max: m }; });
        recordPaper(cfg.kind, cfg.title, rows.reduce((a, x) => a + x.got, 0), sumMarks, marking.secs, cfg.tx);
        examSummary(H, { title: cfg.title, rows: rows, secs: marking.secs, group: cfg.group, groupName: cfg.groupName, groupLabel: cfg.groupLabel || 'By Key Area', timeText: cfg.timeText, nums: numRes.length ? numRes : null });
      })]).classList.add('is-sticky');
      arrive(head.querySelector('h1'), marking.timeUp ? 'Time is up. Mark your own paper' : 'Mark your own paper');
    }
    drawQ();
  }

  // ---------- oral-style prompts ----------
  function oral(host, cfg) {
    stopAll(); Q.lastItems = cfg.items;
    const qs = cfg.items, n = qs.length, rows = [], shortBy = cfg.short > 0 ? cfg.short : 0, think = cfg.think === null || cfg.think === undefined ? null : cfg.think;       // think: seconds, or null when untimed
    let H = host, i = 0, clk = null, t0 = Date.now(), away = 0;
    const mount = () => { cleanup = () => { if (clk) clk.stop(); }; Q.active = { kind: cfg.kind }; BL.setTitle(cfg.title); };
    const me = { title: cfg.title, paper: true, where: () => 'Prompt ' + (i + 1) + ' of ' + n, pause() { if (clk) clk.stop(); away = Date.now(); }, resume(x) { H = x; stopAll(); if (away) t0 += Date.now() - away; begin(me); mount(); drawQ(); } };
    begin(me); mount();
    function drawQ() {
      const q = qs[i], k = kindOf(q), m = marksOf(q), list = k === 'sa' ? q.points : q.steps, at = 'Prompt ' + (i + 1) + ' of ' + n;
      if (clk) clk.stop();
      const col = column(H), body = h('div', { class: 'quiz-body' }), head = quizHead({ eyebrow: cfg.title, id: 'quiz-count', title: at, sub: cfg.groupName(cfg.group(q)), end: [btn('quiz-quit', 'Leave', 'quiet', () => leavePaper(H))] });
      col.appendChild(head); col.appendChild(body);
      if (shortBy) body.appendChild(h('p', { class: 'quiz-text', id: 'oral-short', text: 'This oral is short: the topics ticked have no more prompts in its categories, so it has ' + n + ' prompts, ' + shortBy + ' fewer than the full ten.' }));
      body.appendChild(h('div', { class: 'wb-eyebrow', text: 'The examiner asks' }));
      body.appendChild(h('p', { class: 'q-stem', html: q.q }));
      const thinkEl = h('b', { class: 'quiz-clock', id: 'oral-clock', text: mmss(think === null ? 0 : think) }), msg = h('span', { id: 'oral-msg', text: think === null ? 'Think, then answer aloud in full sentences, as you would to an examiner. There is no time limit; time so far:' : 'Think, then answer aloud in full sentences, as you would to an examiner. Time to think:' });
      body.appendChild(h('div', { class: 'quiz-think' }, msg, thinkEl));
      const after = h('div', { class: 'quiz-after', hidden: true }), boxes = [], got = h('b', { class: 'num', id: 'oral-total', text: '0 / ' + list.length }), tick = h('h2', { class: 'quiz-h', tabindex: '-1', text: k === 'sa' ? 'Marking points: tick those your answer made' : 'Steps an examiner would expect: tick those you covered' });
      const nextBtn = btn('oral-next', i === n - 1 ? 'Finish' : 'Next prompt', 'primary', () => {
        const t = boxes.filter(b => b.checked).length, f = list.length ? t / list.length : 0;
        // no number is typed in an oral, so an item with a number list cannot be recorded as secure from it
        const ne = k === 'wp' ? numEntries(q) : null;
        record(q, ne && ne.length ? Math.min(gradeOfFraction(f), 1) : gradeOfFraction(f), { score: Math.min(m, Math.round(f * m)) });
        rows.push({ q: q, got: t, max: list.length });
        i++;
        if (i >= n) { const secs = Math.round((Date.now() - t0) / 1000); recordPaper(cfg.kind, cfg.title, rows.reduce((a, x) => a + x.got, 0), rows.reduce((a, x) => a + x.max, 0), secs, cfg.tx); examSummary(H, { title: cfg.title, rows: rows, unit: ' points', secs: secs, group: cfg.group, groupName: cfg.groupName, groupLabel: 'By area', timeText: cfg.timeText }); } else drawQ();
      });
      const reveal = btn('oral-show', 'Show the marking points', 'primary', () => { clk.stop(); after.hidden = false; reveal.hidden = true; nextBtn.hidden = false; msg.textContent = 'Think time ended.'; BL.ui.arrive(tick, 'The marking points are shown'); });
      nextBtn.hidden = true;
      clk = startClock(think, left => { thinkEl.textContent = mmss(left); if (think !== null && left <= 0) { msg.textContent = 'Time to answer aloud. When you have, show the marking points.'; announce('Time to answer aloud'); } }, () => {});
      after.appendChild(tick);
      list.forEach((p, s) => { const t = tickLine('pt-' + s, p, () => { got.textContent = boxes.filter(b => b.checked).length + ' / ' + list.length; }); boxes.push(t.box); after.appendChild(t.el); });
      after.appendChild(h('div', { class: 'quiz-total' }, h('span', { text: 'Points made' }), got));
      if (k === 'wp') after.appendChild(callout2('Answer', q.ans));
      if (q.x) after.appendChild(callout2(k === 'sa' ? 'A model answer' : 'Notes', q.x));
      body.appendChild(after);
      questionBar(col, [reveal, nextBtn]);
      arrive(head.querySelector('h1'), at);
    }
    drawQ();
  }

  // ---------- your record and its export ----------
  const recordPage = (host, id, title, purpose, back) => {
    LIVE = null; stopAll();
    const p = BL.ui.page({ id: id, title: title, eyebrow: 'Questions', purpose: purpose, glyph: 'questions', actions: [back] });
    BL.clear(host); host.appendChild(p.root); p.root.classList.add('quiz-wide'); BL.setTitle(title);
    return p;
  };
  function dashboardView(host) {
    const d = dashboard(), r = rec(), st = d.totals, pct = (v, n) => (n ? Math.round(100 * v / n) + '%' : '–');
    const p = recordPage(host, 'quiz-record', 'Your record', 'Accuracy counts every attempt, with a partly right worked problem or written answer counting a half. Weakest topics come first: the ranking leans towards the middle when there are few attempts, so one lucky answer does not hide a weak topic.', btn('quiz-again', 'Back to Questions', '', () => menu(host))), w = p.body;
    w.appendChild(BL.ui.tiles([BL.ui.tile({ id: 'qz-d-tried', label: 'Attempted', value: st.tried + ' / ' + st.total, sub: pct(st.tried, st.total) + ' of the bank' }),
      BL.ui.tile({ id: 'qz-d-acc', label: 'Accuracy, all attempts', value: st.attempts ? Math.round(100 * st.correct / st.attempts) : '–', unit: st.attempts ? '%' : '', sub: st.attempts + ' attempts' }),
      BL.ui.tile({ id: 'qz-d-due', label: 'Due for review today', value: String(st.due) }), BL.ui.tile({ id: 'qz-d-papers', label: 'Timed papers and orals', value: String(r.papers.length) })], { id: 'quiz-dash-totals', dense: true }));
    if (BL.syllabus && BL.syllabus.progressRule) w.appendChild(BL.ui.disclosure('How progress is counted',
      h('p', { class: 'small dim', id: 'quiz-dash-rule', text: BL.syllabus.progressRule }), { id: 'quiz-dash-rules' }));
    const started = d.topics.filter(x => x.attempts > 0).sort((a, b) => a.smooth - b.smooth), notStarted = d.topics.filter(x => !x.attempts);
    const practise = x => { const b = btn('dash-go-' + x.key, 'Practise', 'quiet small', () => topicSession(host, x.key)); b.appendChild(h('span', { class: 'sr', text: ' ' + x.name })); return b; };
    const weak = d.weakest.slice(0, 6);
    const topicTable = (id, list) => BL.ui.table({ id: id, sortable: true, empty: 'No topic started yet.', columns: [{ key: 'name', label: 'Topic', wide: true }, { key: 'tried', label: 'Attempted', num: true, value: x => x._tried }, { key: 'acc', label: 'Accuracy', num: true, value: x => (x._acc === null ? -1 : x._acc) }, { key: 'due', label: 'Due', num: true, value: x => x._due }, { key: 'go', label: 'Practise', sort: false }],
      rows: list.map(x => ({ name: x.name, tried: x.tried + ' / ' + x.total, acc: x.attempts ? Math.round(100 * x.acc) + '%' : 'not started', due: String(x.due), go: practise(x), _tried: x.total ? x.tried / x.total : 0, _acc: x.attempts ? x.acc : null, _due: x.due })) });
    const areaBars = d.areas.map(a => ({ label: a.name, value: a.attempts ? a.correct / a.attempts : 0, light: !a.attempts, text: pct(a.correct, a.attempts), sub: a.tried + ' of ' + a.total + ' tried' + (a.due ? ' · ' + a.due + ' due' : '') }));
    const areaTable = BL.ui.table({ id: 'quiz-dash-areas', sortable: true, columns: [{ key: 'name', label: 'Area', wide: true }, { key: 'tried', label: 'Attempted', num: true, value: x => x._t }, { key: 'cov', label: 'Coverage', num: true, value: x => x._c }, { key: 'acc', label: 'Accuracy', num: true, value: x => x._a }, { key: 'due', label: 'Due', num: true, value: x => x._d }],
      rows: d.areas.map(a => ({ name: a.name, tried: a.tried + ' / ' + a.total, cov: pct(a.tried, a.total), acc: pct(a.correct, a.attempts), due: String(a.due), _t: a.tried, _c: a.total ? a.tried / a.total : 0, _a: a.attempts ? a.correct / a.attempts : -1, _d: a.due })) });
    const levelBars = [1, 2, 3].map(k => ({ label: LEVEL[k], value: d.levels[k].n ? d.levels[k].v / d.levels[k].n : 0, light: !d.levels[k].n, text: pct(d.levels[k].v, d.levels[k].n), sub: d.levels[k].n + ' attempts' }));
    const levelTable = BL.ui.table({ id: 'quiz-dash-levels', columns: [{ key: 'l', label: 'Level' }, { key: 'n', label: 'Attempts', num: true }, { key: 'p', label: 'Accuracy', num: true }], rows: [1, 2, 3].map(k => [LEVEL[k], String(d.levels[k].n), pct(d.levels[k].v, d.levels[k].n)]) });
    const recent = r.papers.slice(-10);
    const paperTable = recent.length ? BL.ui.table({ id: 'quiz-dash-papers', columns: [{ key: 'd', label: 'Date' }, { key: 't', label: 'Paper', wide: true }, { key: 's', label: 'Score', num: true }], rows: recent.slice().reverse().map(p => [new Date(p.t).toLocaleDateString('en-AU'), p.title, p.score + ' / ' + p.max + ' (' + pct(p.score, p.max) + ')']) }) : null;
    const trendBox = recent.length >= 2 ? h('div', { id: 'quiz-trend' }) : null;
    w.appendChild(h('div', { class: 'quiz-two' },
      h('div', { class: 'quiz-side' }, weak.length ? part('quiz-weakest', 'Weakest topics', [PGQ().bars(weak.map(x => ({ label: x.name, value: x.acc, text: Math.round(100 * x.acc) + '%', sub: x.attempts + ' attempts' })), { label: 'Weakest topics' }), h('p', { class: 'quiz-text', text: 'Practise a topic from the table below.' })]) : null,
        part('quiz-topic-table-panel', 'By topic, weakest first', [topicTable('quiz-dash-topics', started), notStarted.length ? BL.ui.disclosure('Topics not started (' + notStarted.length + ')', topicTable('quiz-dash-topics-new', notStarted), { id: 'quiz-dash-new' }) : null])),
      h('div', { class: 'quiz-side' }, part('quiz-area-panel', 'By area', [areaBars.length ? PGQ().bars(areaBars, { label: 'Accuracy by area' }) : null, BL.ui.disclosure('As a table', areaTable)]),
        part('quiz-level-panel', 'Multiple choice by level', [PGQ().bars(levelBars, { label: 'Accuracy by level' }), BL.ui.disclosure('As a table', levelTable)]),
        recent.length ? part('quiz-paper-panel', 'Recent papers and orals', [trendBox, paperTable]) : null,
        h('div', { class: 'row' }, btn('go-export', 'Export the record', '', () => exportView(host), 'download')))));
    if (trendBox) {
      const chart = new BL.Chart(trendBox, { aspect: 0.4, maxH: 240, minH: 150 });
      chart.set({ x: { label: 'paper, oldest first', name: 'paper', min: 1, max: Math.max(2, recent.length) }, y: { label: 'Score (%)', unit: '%', min: 0, max: 100 }, series: [{ name: 'Score', color: '--s1', markers: true, pts: recent.map((p, i) => [i + 1, p.max ? 100 * p.score / p.max : 0]) }], label: 'Score of each recent paper or oral, as a percentage' });
      cleanup = () => chart.destroy();
    }
    arrive(p.root.querySelector('h1'), 'Your record');
  }
  function exportView(host) {
    const text = exportText(), ta = h('textarea', { class: 'input quiz-export', id: 'quiz-export-text', rows: '24', readOnly: true, 'aria-label': 'Your record as text' });
    ta.value = text;
    const p = recordPage(host, 'quiz-export', 'Export your record', 'Plain text, kept on this page only. Copy it into a log book or an email to your supervisor.', btn('quiz-again', 'Back to Questions', '', () => menu(host)));
    p.body.appendChild(h('div', { class: 'row' }, btn('quiz-copy', 'Copy to the clipboard', 'primary', () => BL.copy(text, 'Record copied'), 'copy'),
      btn('quiz-save', 'Save as a text file', '', () => { BL.save('beamline-lab-question-record.txt', text, 'text/plain').then(ok => { if (ok) BL.toast('Record saved'); }); }, 'download')));
    p.body.appendChild(ta);
    arrive(p.root.querySelector('h1'), 'Export your record');
  }
})();
