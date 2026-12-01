import { readFileSync } from 'node:fs'; import vm from 'node:vm';
const BL = { REFS: {}, addRefs() {} };
vm.runInNewContext(readFileSync(process.argv[2], 'utf8'), { window: { BL }, Math, console });
for (const m of BL.beams.list()) {
  const rows = m.check, bad = rows.filter(r => !r.info && (r.bound === 'max' ? r.model(m) > r.published + r.tol : Math.abs(r.model(m) - r.published) > r.tol + 1e-9));
  console.log(m.id.padEnd(7), 'dmax10', m.dmax(10).toFixed(2), 'cal', m.cal.depth.toFixed(2), 'dose@cal', m.dose(0, 0, m.cal.depth, { fx: 10, ssd: m.cal.ssd }).toFixed(5), 'rows', rows.length, 'info', rows.filter(r => r.info).length, 'fail', bad.length);
  for (const r of bad) console.log('    FAIL', r.what, '|', r.conditions, '| pub', r.published, 'model', r.model(m).toFixed(3), 'tol', r.tol);
}
