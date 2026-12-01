import { readFileSync } from 'node:fs'; import vm from 'node:vm';
const BL = { REFS: {}, addRefs() {} };
vm.runInNewContext(readFileSync('src/mods/a_beams.js', 'utf8'), { window: { BL }, Math, console });
for (const m of BL.beams.list()) {
  const rows = m.check.filter(r => !r.info), rd = rows.filter(r => r.read);
  let w = null; for (const r of rows) { if (r.bound) continue; const d = r.model(m) - r.published, rel = Math.abs(d) / Math.abs(r.published) * 100; if (!w || rel > w.rel) w = { rel, what: r.what + ' [' + r.conditions + ']', d, pub: r.published, unit: r.unit }; }
  console.log(m.id, 'rows', m.check.length, 'tested', rows.length, 'read', rd.length, 'typical', rows.length - rd.length, 'info', m.check.length - rows.length, '| worst', w.rel.toFixed(1) + '%', w.what, 'diff', w.d.toFixed(3), w.unit);
  console.log('   tpr2010', (m.quality.tpr2010 || NaN).toFixed(3), 'dd10x', (m.quality.dd10x || NaN).toFixed(1), 'dmax10', m.dmax(10).toFixed(2));
}
