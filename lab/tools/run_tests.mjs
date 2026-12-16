// Runs every section's own test (tools/t_*.mjs), the question-bank check and the smoke test, two at a time,
// and prints one line per test.   node tools/run_tests.mjs [--full] [--loose] [--list] [--no-build] [name-filter]
//   --full    also the three physics suites (test_engine.mjs, test_lab.mjs, test_levels.mjs; slow)
//   --loose   the smoke test reports broken cross-links as notes (strict is the default; --strict is still accepted)
//   --list    print the tests that would run, and run none
//   --no-build  skip the `node build.mjs` that otherwise runs first (several tests read the built page; CI builds before it calls this)
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { lab } from './files.mjs';

export const PHYSICS = ['test_engine.mjs', 'test_lab.mjs', 'test_levels.mjs'];
// The list of [command, arguments, name] for the given arguments.
export function testList(args) {
  const full = args.includes('--full'), loose = args.includes('--loose'), filt = args.find(a => !a.startsWith('--'));
  const tests = readdirSync(join(lab, 'tools')).filter(f => /^t_.*\.mjs$/.test(f) && (!filt || f.includes(filt))).map(f => ['node', ['tools/' + f], f]);
  tests.push(['node', ['tools/check_bank.mjs'], 'check_bank'], ['node', ['tools/smoke.mjs'].concat(loose ? ['--loose'] : []), 'smoke']);
  if (full) for (const f of PHYSICS) if (!filt || f.includes(filt)) tests.push(['node', [f], f]);
  return tests;
}

async function main() {
  const args = process.argv.slice(2), tests = testList(args);
  if (args.includes('--list')) { for (const t of tests) console.log(t[0] + ' ' + t[1].join(' ')); return 0; }
  if (!args.includes('--no-build')) {
    const b = spawnSync(process.execPath, ['build.mjs'], { cwd: lab, encoding: 'utf8' });
    if (b.status !== 0) { console.error('run_tests: the build (node build.mjs) failed, so no test was run (use --no-build to skip it)\n' + ((b.stdout || '') + (b.stderr || '') + (b.error ? String(b.error) : '')).trim().split('\n').slice(-15).join('\n')); return 1; }
  }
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
  return bad ? 1 : 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(await main());
