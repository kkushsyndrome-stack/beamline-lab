// Runs every section's own test (tools/t_*.mjs), the question-bank check and the smoke test, two at a time,
// and prints one line per test.   node tools/run_tests.mjs [--strict] [name-filter]
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { lab } from './files.mjs';
const args = process.argv.slice(2), strict = args.includes('--strict'), filt = args.find(a => !a.startsWith('--'));
const tests = readdirSync(join(lab, 'tools')).filter(f => /^t_.*\.mjs$/.test(f) && (!filt || f.includes(filt))).map(f => ['node', ['tools/' + f], f]);
tests.push(['node', ['tools/check_bank.mjs'], 'check_bank'], ['node', ['tools/smoke.mjs'].concat(strict ? ['--strict'] : []), 'smoke']);
const out = [];
function one(t) {
  return new Promise(res => {
    const t0 = Date.now(), p = spawn(t[0], t[1], { cwd: lab });
    let log = '';
    p.stdout.on('data', d => { log += d; }); p.stderr.on('data', d => { log += d; });
    const kill = setTimeout(() => { p.kill(); log += '\nTIMED OUT after 15 minutes'; }, 900000);
    p.on('close', code => { clearTimeout(kill); out.push({ name: t[2], code, s: (Date.now() - t0) / 1000, tail: log.trim().split('\n').slice(-3).join(' | ') }); res(); });
  });
}
const queue = tests.slice();
await Promise.all([0, 1].map(async () => { while (queue.length) await one(queue.shift()); }));
out.sort((a, b) => a.name.localeCompare(b.name));
for (const r of out) console.log((r.code === 0 ? 'pass ' : 'FAIL ') + r.name.padEnd(24) + String(r.s.toFixed(0) + ' s').padStart(6) + '  ' + r.tail.slice(0, 220));
const bad = out.filter(r => r.code !== 0).length;
console.log('\n' + (out.length - bad) + ' of ' + out.length + ' passed');
process.exit(bad ? 1 : 0);
