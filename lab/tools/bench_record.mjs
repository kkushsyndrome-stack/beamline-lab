// Fills the results of the benchmark registry from run files: the only way a result gets into
// lab/validation/benchmarks.json.   node tools/bench_record.mjs [date]
// For each benchmark with result.run, every pattern in result.match and in points[].match is searched in that run
// file. The matched line is stored as evidence; for a point, group 1 is the calculated value (kept with its text),
// group 2 its standard uncertainty unless ref_from says group 2 (or 3) is the reference; ref_unc_from names the group
// with the standard uncertainty of the reference. A pattern that matches
// nothing is an error: the registry is left unchanged and the script exits 1. A result with "report": true and no
// points is a reported value, not a pass: its summary is the matched run lines themselves.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

const file = join(lab, 'validation', 'benchmarks.json');
const R = JSON.parse(readFileSync(file, 'utf8'));
const date = process.argv[2] || new Date().toISOString().slice(0, 10);
// "absolute" residual: the difference in the quantity's own unit (percentage points for a percentage), not a relative percentage
const absDiff = (b, q) => { const d = Math.abs(q.calc - q.ref), u = b.y && typeof b.y.unit === 'string' ? b.y.unit : ''; return u === '%' ? d.toFixed(1) + ' %-points' : String(Number(d.toPrecision(2))) + (u ? ' ' + u : ''); };
const errors = [], cache = {}; let changed = 0;
const lineOf = (text, idx) => { const a = text.lastIndexOf('\n', idx) + 1, b = text.indexOf('\n', idx); return text.slice(a, b < 0 ? text.length : b).replace(/\r$/, ''); };
for (const b of R.benchmarks) {
  const r = b.result;
  if (!r || !r.run) continue;
  const before = JSON.stringify(Object.assign({}, r, { date: '' })) + JSON.stringify(b.points || []);
  const p = join(lab, r.run);
  if (!existsSync(p)) { errors.push(b.id + ': no run file ' + r.run); continue; }
  const text = cache[p] = cache[p] || readFileSync(p, 'utf8');
  const ev = [];
  for (const pat of r.match || []) {
    const re = new RegExp(pat, 'g'); let m, n = 0;
    while ((m = re.exec(text))) { ev.push(lineOf(text, m.index)); n++; if (!m[0].length) re.lastIndex++; }
    if (!n) errors.push(b.id + ': no line matches ' + pat);
  }
  for (const pt of b.points || []) {
    if (!pt.match) continue;
    const m = new RegExp(pt.match).exec(text);
    if (!m) { errors.push(b.id + ': point x = ' + pt.x + ' matches nothing: ' + pt.match); continue; }
    ev.push(lineOf(text, m.index));
    pt.calc_text = m[1]; pt.calc = parseFloat(m[1]);
    if (pt.ref_from) { pt.ref = parseFloat(m[pt.ref_from]); if (pt.ref_from === 3 && m[2] !== undefined) pt.calc_unc = parseFloat(m[2]); else delete pt.calc_unc; }
    else if (m[2] !== undefined) pt.calc_unc = parseFloat(m[2]);
    if (pt.ref_unc_from) pt.ref_unc = parseFloat(m[pt.ref_unc_from]);
  }
  const nLines = ev.length;
  r.evidence = Array.from(new Set(ev));
  if ((b.points || []).length) {
    const both = b.points.filter(q => typeof q.ref === 'number' && typeof q.calc === 'number');
    r.summary = both.map(q => (b.x && b.x.unit ? q.x + ' ' + b.x.unit : 'case ' + q.x) + ': ' + q.calc_text + (q.calc_unc !== undefined ? ' ± ' + q.calc_unc : '') + ' against ' + q.ref +
      ' (' + (q.calc >= q.ref ? '+' : '−') + (b.residual === 'absolute' ? absDiff(b, q) : Math.abs(100 * (q.calc / q.ref - 1)).toFixed(1) + ' %') + ')').join('; ');
  } else if (r.report) r.summary = r.evidence.map(l => l.replace(/\s+\([0-9]+ s\)$/, '')).join('; ');   // reported values with no pass or fail: the lines themselves
  else r.summary = nLines + ' line(s) of the run report the check as passed.';
  // a result that is the same as before keeps the date it was recorded on
  if (!r.date || JSON.stringify(Object.assign({}, r, { date: '' })) + JSON.stringify(b.points || []) !== before) { r.date = date; changed++; }
}
if (errors.length) { console.log(errors.join('\n')); console.log('registry NOT changed'); process.exit(1); }
writeFileSync(file, JSON.stringify(R, null, 1) + '\n');
console.log('recorded ' + R.benchmarks.filter(b => b.result && b.result.evidence).length + ' benchmark results; ' + changed + ' new or changed, dated ' + date);
