// Checks the typed-number field `num` of the worked problems in the bank (wave 2a, Q item 1; filled in by N).
//   node tools/t_w2a_num.mjs
// Every worked problem carries `num` (one entry per numeric final answer, in the order of `ans`) or an empty `num` with a
// `numNone` reason. All items were revised in December 2026, after the numbers were added; so of the bank as it stood before only
// the ids, the kind, the topic and the number of items are compared: a trainee's record of answers hangs on these.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

// The commit the bank is compared with: the last one before `num` was added.
const BASE_REF = '8d3c36f844e721f9a0f7dec95a6b6d21ec78946d';

const here = dirname(fileURLToPath(import.meta.url)), lab = join(here, '..'), bankDir = join(lab, 'bank');
console.log('comparing ids, kinds and topics with the bank at ' + BASE_REF.slice(0, 7));

let checks = 0; const fails = new Map();
const ok = (cond, kind, msg) => { checks++; if (!cond && kind !== 'x') { if (!fails.has(kind)) fails.set(kind, []); fails.get(kind).push(msg); } };

// ---------- the reading rule, written to match leadingNumber in src/quiz.js ----------
// Text as the number reader sees it: typographic minus signs plain, "× 10<sup>n</sup>" and "x 10^n" as e-notation, other tags removed.
function norm(s) {
  return String(s === undefined || s === null ? '' : s).replace(/&minus;/g, '-').replace(/[−–]/g, '-')
    .replace(/\s*[x×*]\s*10\s*<sup>\s*([+-]?\d+)\s*<\/sup>/gi, 'e$1').replace(/\s*[x×*]\s*10\s*\^\s*\{?\s*([+-]?\d+)\s*\}?/gi, 'e$1')
    .replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}
const LABELS = /\((?:[a-z]|[ivx]+)\)/g;
// All the problems an entry list can have: returns a list of faults (empty when the entry list is sound).
function faults(item) {
  const out = [], ans = norm(item.ans), n = item.num;
  if (n === undefined) { if (item.numNone !== undefined) out.push('numNone without num'); else out.push('has no num or numNone'); return out; }
  if (!Array.isArray(n)) return ['num is not an array'];
  if (!n.length) { if (typeof item.numNone !== 'string' || !item.numNone.trim()) out.push('an empty num needs a numNone reason'); return out; }
  if (item.numNone !== undefined) out.push('numNone beside a non-empty num');
  // A box says which quantity it is for: `of`, plain words; two boxes of one item never look the same.
  const seen = new Set();
  n.forEach((e, k) => { const l = e.label || '', o = e.of || '', name = (l.split(' ')[0] + ' ' + (o || l)).toLowerCase(), at = k + 1;
    if (n.length > 1 && !o && !/[a-z]{4}|[A-Z]{2}/.test(l)) out.push('entry ' + at + ': one of several boxes without a name (of)');
    if (seen.has(name)) out.push('entry ' + at + ': a second box with the name "' + (o || l) + '"'); seen.add(name);
    if (o && (o.length > 60 || /[<>=]/.test(o) || o.trim() !== o)) out.push('entry ' + at + ': the name "' + o + '" is longer than 60 characters or holds < > =');
    if (/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]/.test(e.v) || /\d[ \u00a0\u2009\u202f]\d{3}/.test(e.v)) out.push('entry ' + at + ': write "' + e.v + '" with <sup>, or with commas between thousands'); });
  const parts = new Set(ans.match(LABELS) || []);
  let from = 0;
  n.forEach((e, k) => {
    const at = k + 1;
    if (!e || typeof e !== 'object') { out.push('entry ' + at + ' is not an object'); return; }
    if (typeof e.v !== 'string' || !e.v.trim()) { out.push('entry ' + at + ' has no v'); return; }
    if (typeof e.unit !== 'string' || typeof e.label !== 'string') out.push('entry ' + at + ' needs a string label and unit');
    const v = norm(e.v), i = ans.indexOf(v, from);
    if (i < 0) { out.push('entry ' + at + ': "' + e.v + '" is not in ans after the previous entry (missing or out of order)'); return; }
    const end = i + v.length, unit = norm(e.unit || '');
    if (unit) { const j = ans.indexOf(unit, end); if (j < 0 || j - end > 3) out.push('entry ' + at + ': unit "' + e.unit + '" does not follow the number within three characters'); }
    if (parts.size && !parts.has(String(e.label || '').trim())) out.push('entry ' + at + ': label "' + e.label + '" is not a part label of ans');
    if (e.tol !== undefined && (!(e.tol > 0) || typeof e.tolWhy !== 'string' || !e.tolWhy.trim())) out.push('entry ' + at + ': tol must be positive and come with tolWhy');
    from = end;
  });
  return out;
}

// ---------- the rule itself, on hand-made items ----------
{
  const t = (item, want, msg) => ok(JSON.stringify(faults(item)) === JSON.stringify(want), 'rule', msg + ' (got ' + JSON.stringify(faults(item)) + ')');
  t({ ans: '1.37 mSv/h', num: [{ label: '', v: '1.37', unit: 'mSv/h' }] }, [], 'one number with no part labels');
  t({ ans: '(a) 1.37 mSv/h; (b) 2.5 × 10<sup>−3</sup> Gy', num: [{ label: '(a)', v: '1.37', unit: 'mSv/h', of: 'dose rate' }, { label: '(b)', v: '2.5 × 10<sup>−3</sup>', unit: 'Gy', of: 'dose' }] }, [], 'two parts with an exponent');
  t({ ans: '(a) 1.37 mSv/h; (b) 5 Gy', num: [{ label: '(b)', v: '5', unit: 'Gy', of: 'dose' }, { label: '(a)', v: '1.37', unit: 'mSv/h', of: 'dose rate' }] }, ['entry 2: "1.37" is not in ans after the previous entry (missing or out of order)'], 'entries out of order are caught');
  t({ ans: '(a) 1.37 mSv/h', num: [{ label: '(c)', v: '1.37', unit: 'mSv/h' }] }, ['entry 1: label "(c)" is not a part label of ans'], 'a label that ans does not have is caught');
  t({ ans: '12.4 cm of lead and then some words', num: [{ label: '', v: '12.4', unit: 'mm' }] }, ['entry 1: unit "mm" does not follow the number within three characters'], 'a wrong unit is caught');
  t({ ans: 'Report and disclose', num: [], numNone: 'the answer is words' }, [], 'an empty num with a reason is sound');
  t({ ans: 'Report and disclose', num: [] }, ['an empty num needs a numNone reason'], 'an empty num without a reason is caught');
  t({ ans: '5 Gy', num: [{ label: '', v: '5', unit: 'Gy', tol: 0.1 }] }, ['entry 1: tol must be positive and come with tolWhy'], 'tol without tolWhy is caught');
  t({ ans: '5 Gy' }, ['has no num or numNone'], 'an item with neither is caught');
  t({ ans: '5 Gy; 6 Gy', num: [{ label: '', v: '5', unit: 'Gy', of: 'dose at 1 m' }, { label: '', v: '6', unit: 'Gy' }] }, ['entry 2: one of several boxes without a name (of)'], 'a box without a name is caught');
  t({ ans: '5 Gy; 6 Gy', num: [{ label: '', v: '5', unit: 'Gy', of: 'dose' }, { label: '', v: '6', unit: 'Gy', of: 'Dose' }] }, ['entry 2: a second box with the name "Dose"'], 'two boxes with one name are caught');
  t({ ans: '5 × 10⁴ m', num: [{ label: '', v: '5 × 10⁴', unit: 'm' }] }, ['entry 1: write "5 × 10⁴" with <sup>, or with commas between thousands'], 'raised characters are caught');
}

// ---------- the bank ----------
const git = f => execFileSync('git', ['show', BASE_REF + ':lab/bank/' + f], { cwd: lab, encoding: 'utf8', maxBuffer: 1 << 28 });
// The comparison with the base commit needs the project's git history. A shallow clone (as continuous integration
// makes) or a copy without git has no base commit, so there the comparison is skipped and the test says so; every
// other check still runs.
let haveBase = true;
try { execFileSync('git', ['cat-file', '-e', BASE_REF + '^{commit}'], { cwd: lab, stdio: 'ignore' }); } catch (e) { haveBase = false; }
if (!haveBase) console.log('the base commit ' + BASE_REF.slice(0, 7) + ' is not in this checkout (a shallow clone, or no git), so the comparison with it is skipped');
let wpCount = 0, withNum = 0, withNone = 0, compared = 0;
for (const f of readdirSync(bankDir).filter(x => x.endsWith('.json')).sort()) {
  const now = JSON.parse(readFileSync(join(bankDir, f), 'utf8'));
  let was = null;
  if (haveBase) { try { was = JSON.parse(git(f)); } catch (e) { ok(false, 'base', f + ': not readable at ' + BASE_REF + ' (' + String(e.message).split('\n')[0] + ')'); } }
  const byId = new Map((was || []).map(q => [q.id, q]));
  if (was) ok(was.length === now.length, 'other fields', f + ': the number of items changed (' + was.length + ' before, ' + now.length + ' now)');
  if (was) for (const q of was) ok(now.some(x => x.id === q.id), 'other fields', q.id + ': gone from the bank');
  for (const q of now) {
    if (q.kind !== 'wp') { ok(q.num === undefined && q.numNone === undefined, 'other fields', q.id + ': only worked problems may carry num'); }
    else {
      wpCount++;
      if (q.num !== undefined) { if (q.num.length) withNum++; }
      if (q.numNone !== undefined) withNone++;
      const fl = faults(q);
      ok(fl.length === 0, 'x', '');
      for (const m of fl) ok(false, m === 'has no num or numNone' ? m : 'an entry or its reason is wrong', q.id + ': ' + m);
    }
    if (!was) continue;
    const b = byId.get(q.id);
    if (!b) { ok(false, 'other fields', q.id + ': not in the bank at the base commit'); continue; }
    compared++;
    ok(q.kind === b.kind && q.t === b.t, 'other fields', q.id + ': kind or topic differs from the base commit');
  }
}
ok(wpCount > 300, 'bank', 'expected more than 300 worked problems (found ' + wpCount + ')');
console.log(wpCount + ' worked problems; ' + withNum + ' with entries, ' + withNone + ' with numNone; ' + compared + ' items compared with the base commit');

// ---------- the verdict ----------
let bad = 0;
for (const [kind, list] of fails) {
  bad += list.length;
  console.log('FAIL  ' + kind + ': ' + list.length + (kind === 'has no num or numNone' ? ' (the lines N adds)' : ''));
  for (const m of list.slice(0, 4)) console.log('        ' + m);
}
console.log(checks + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
