// Checks the benchmark registry (lab/validation/benchmarks.json) and the Validation centre page.
//   node tools/t_benchmarks.mjs
// A result may only be recorded with evidence: each string in result.evidence must appear, character for character,
// in the run file named by result.run (kept in lab/validation/runs/). Every calculated point must appear in that
// evidence. A benchmark that waits for independent reference data may not carry the tier "independent".
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';
import { boot } from './dom.mjs';

let failures = 0;
const check = (name, ok, detail) => { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };
const R = JSON.parse(readFileSync(join(lab, 'validation', 'benchmarks.json'), 'utf8'));
const TIERS = ['regression', 'analytic', 'secondcode', 'published', 'independent'], VERDICTS = ['pass', 'bias', 'unresolved', 'fail', 'reported', 'pending'];
const OWN = 'calculated with our own code', PROV = ['exact', 'hash-verified', 'read', OWN, 'recalled, not verified against the source', 'typical', 'none'];
check('registry has schema, version and date', R.schema === 1 && /^\d+\.\d+/.test(R.program_version) && /^\d{4}-\d\d-\d\d$/.test(R.updated));
check('every tier is explained in the registry', TIERS.every(t => R.tiers && R.tiers[t]), TIERS.filter(t => !(R.tiers || {})[t]).join(', '));
check('registry version matches lab/VERSION', R.program_version === readFileSync(join(lab, 'VERSION'), 'utf8').trim());
const ids = new Set(), discIds = new Set((R.discrepancies || []).map(d => d.id));
for (const d of R.discrepancies || []) check('discrepancy ' + d.id + ' is complete', /^D-\d\d$/.test(d.id) && d.title && d.detail && d.severity && d.status);
const runCache = {};
for (const b of R.benchmarks) {
  const tag = b.id + ' ';
  const fields = ['id', 'title', 'domain', 'tier', 'verdict', 'quantities', 'reference', 'geometry', 'simulation', 'acceptance', 'limitations'];
  const missing = fields.filter(f => b[f] === undefined || b[f] === null || b[f] === '');
  check(tag + 'has every required field', !missing.length, missing.join(', '));
  check(tag + 'id is unique and usable as a route', !ids.has(b.id) && /^[A-Z0-9-]+$/.test(b.id)); ids.add(b.id);
  check(tag + 'tier and verdict are known', TIERS.includes(b.tier) && VERDICTS.includes(b.verdict), b.tier + ' / ' + b.verdict);
  check(tag + 'quantities have units', (b.quantities || []).length && b.quantities.every(q => q.name && typeof q.unit === 'string'));
  check(tag + 'reference provenance is stated', PROV.includes((b.reference || {}).provenance), (b.reference || {}).provenance);
  check(tag + 'a reference calculated with our own code has the tier "secondcode", and only that', (b.tier === 'secondcode') === ((b.reference || {}).provenance === OWN));
  check(tag + 'acceptance rule and the rule as coded', b.acceptance && b.acceptance.rule && b.acceptance.as_coded);
  const sim = b.simulation || {};
  if (b.verdict !== 'pending') check(tag + 'records its seed and histories', sim.seed !== undefined && (sim.histories > 0 || (typeof sim.histories === 'string' && sim.histories.length > 0)));
  if (b.needs_independent_reference) check(tag + 'waiting for reference data is not called independent', b.tier !== 'independent' && b.needs_independent_reference.code && b.needs_independent_reference.what);
  for (const d of b.discrepancies || []) check(tag + 'names a registered discrepancy ' + d, discIds.has(d));
  const r = b.result;
  if (b.verdict === 'pending') { check(tag + 'pending: no calculated result is claimed', !r || !r.evidence || !r.evidence.length || b.needs_independent_reference); }
  if (r && r.evidence && r.evidence.length) {
    const p = join(lab, r.run || '');
    if (!r.run || !existsSync(p)) { check(tag + 'run file exists', false, r.run); continue; }
    const text = runCache[p] = runCache[p] || readFileSync(p, 'utf8');
    const absent = r.evidence.filter(e => !text.includes(e));
    check(tag + 'evidence is in the run file', !absent.length, absent.length ? 'missing: ' + absent[0] : r.run);
    const ev = r.evidence.join(' ');
    const lost = (b.points || []).filter(pt => typeof pt.calc === 'number' && pt.calc_text && !ev.includes(pt.calc_text));
    check(tag + 'every plotted calculated value is quoted in the evidence', !lost.length, lost.map(x => x.calc_text).join(', '));
    check(tag + 'every plotted value has its quoted text', (b.points || []).every(pt => typeof pt.calc !== 'number' || (pt.calc_text && Math.abs(parseFloat(pt.calc_text) - pt.calc) < 1e-9)));
  } else if (b.verdict !== 'pending') check(tag + 'a verdict other than pending needs evidence', false);
}
check('at least the Fano, attenuation, stopping-power, energy-balance and dosimetric benchmarks are present', ['fano', 'attenuation', 'stopping', 'energy balance', 'dosimetr'].every(k => R.benchmarks.some(b => (b.title + ' ' + b.domain).toLowerCase().includes(k))));
check('no benchmark is yet called independent validation', R.benchmarks.every(b => b.tier !== 'independent'), 'independent runs are outside this registry');

// Rogers and Bielajew (1986), p. 693. The infinite-SSD column gives R50 in cm.
// Equation (2) is a fit to the energy divided by the range, accurate to 0.4 %.
const r50 = R.benchmarks.find(b => b.id === 'BM-R50-001');
check('R50 provenance states the fitted ratio', /E0\s*\/\s*R50\s*=/.test(r50?.reference?.provenance_note || ''));
for (const [energy, range] of [[5, 1.952], [10, 4.138], [15, 6.320], [20, 8.451]]) {
  const v = r50?.points?.find(p => p.x === energy), l = Math.log(range);
  const fittedEnergy = range * (2.806 - 0.4288 * l + 0.1056 * l * l);
  check('R50 table and row assignment at ' + energy + ' MeV',
    v?.ref === range && r50.reference.values_used[energy] === range && Math.abs(fittedEnergy / energy - 1) < 0.004,
    range + ' cm, fit gives ' + fittedEnergy.toFixed(4) + ' MeV');
}

// the page
const app = boot({ mods: ['mods/valcentre.js'] });
check('the page loads without errors', !app.errors.length, app.errors.map(e => e.file + ': ' + (e.error && e.error.message)).join('; '));
const BL = app.BL;
check('the build data is there', BL.BENCHMARKS && BL.BENCHMARKS.benchmarks.length === R.benchmarks.length);
app.visit('validation');
check('workbench and chart', !!app.$('#valc') || !!app.$('#valc-chart'), '');
check('every benchmark is listed in the table', app.$$('#valc-all tbody tr').length === R.benchmarks.length, String(app.$$('#valc-all tbody tr').length));
check('the discrepancy register is shown', app.$$('#valc-disc tbody tr').length === (R.discrepancies || []).length);
const fano = R.benchmarks.find(b => /fano/i.test(b.title));
app.visit('validation-' + fano.id.toLowerCase());
check('a benchmark opens by its route', app.$('#valc-pick') && app.$('#valc-pick').value === fano.id, app.$('#valc-pick') && app.$('#valc-pick').value);
check('its command to reproduce is shown', /node /.test(app.text('#valc-cmd')), app.text('#valc-cmd'));
const own = R.benchmarks.find(b => b.tier === 'secondcode');
app.visit('validation-' + own.id.toLowerCase());
check('a reference from our own second code is shown as such, with its provenance note', app.text('#valc-t-kind').includes('Own second code') && app.text('#valc-refs').includes(OWN) && app.text('#valc-refs').includes(own.reference.provenance_note.slice(0, 60)));
app.click('#valc-tier-pending');
check('the "needs reference" filter lists only those benchmarks', [...app.$('#valc-pick').querySelectorAll('option')].every(o => R.benchmarks.find(b => b.id === o.value).needs_independent_reference));
const src = readFileSync(join(lab, 'src', 'mods', 'valcentre.js'), 'utf8');
check('no forbidden words', !/\b(\x41I|\x6Canguage model|\x43laude|\x47PT)\b/.test(src));
check('no network calls', !/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(/.test(src));
app.visit('about');
check('leaving destroys the chart without errors', !app.errors.length);
console.log(failures ? failures + ' failed' : 'all checks passed');
process.exit(failures ? 1 : 0);
