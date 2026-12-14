// Tenth-value layer from the slab readings that `node tools/truth.mjs tvl` prints.
//   node tools/tvl_derive.mjs validation/runs/<date>/truth_tvl.txt        prints the derived lines
//   node tools/tvl_derive.mjs validation/runs/<date>/truth_tvl.txt --append   puts them in the run file
// For each beam it fits ln(share) against slab thickness over 10 to 25 cm (beyond the build-up of the first
// slabs, before the counts run thin), weighting each slab by the relative uncertainty the run printed, and reports
// TVL = ln(10) / slope with its standard error. The fit is the only calculation; nothing else is added.
// With --append the block starts with a "# derived by" line (command, date, node version, hash of src/engine.js)
// and replaces an earlier derived block in the file, so running it again does not add a second one.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { lab } from './files.mjs';

const args = process.argv.slice(2).filter(a => a !== '--append');
const file = args[0];
if (!file) { console.log('usage: node tools/tvl_derive.mjs <run file> [--append]'); process.exit(1); }
const text = readFileSync(file, 'utf8');
const out = [];
for (const spec of ['mv6', 'mv18']) {
  const pts = [];
  for (const t of [10, 15, 20, 25]) {
    const m = new RegExp('^tvl ' + spec + ' t' + t + ': share ([0-9.eE+-]+) \\+- ([0-9.]+)%', 'm').exec(text);
    if (!m) { console.log('missing ' + spec + ' t' + t + ' in ' + file); process.exit(1); }
    pts.push({ x: t, y: Math.log(parseFloat(m[1])), s: parseFloat(m[2]) / 100 });
  }
  let S = 0, Sx = 0, Sy = 0, Sxx = 0, Sxy = 0;
  for (const p of pts) { const w = 1 / (p.s * p.s); S += w; Sx += w * p.x; Sy += w * p.y; Sxx += w * p.x * p.x; Sxy += w * p.x * p.y; }
  const D = S * Sxx - Sx * Sx, slope = (S * Sxy - Sx * Sy) / D, se = Math.sqrt(S / D);
  const tvl = Math.LN10 / -slope, unc = tvl * se / -slope;
  out.push('derived tvl ' + spec + ' (iron slab, fit over 10 to 25 cm): TVL ' + tvl.toFixed(2) + ' +- ' + unc.toFixed(2) + ' cm');
}
const hash = createHash('sha256').update(readFileSync(join(lab, 'src', 'engine.js'))).digest('hex');
const header = '# derived by node tools/tvl_derive.mjs ' + args.join(' ') + ' | ' + new Date().toISOString().slice(0, 10) + ' | ' + process.version + ' | sha256(src/engine.js) ' + hash;
console.log(out.join('\n'));
if (process.argv.includes('--append')) {
  const kept = text.split('\n').filter(l => !l.startsWith('# derived by ') && !l.startsWith('derived tvl ')).join('\n').replace(/\n+$/, '');
  writeFileSync(file, kept + '\n' + header + '\n' + out.join('\n') + '\n');
}
