// The benchmark of strips against squares (tools/strip_square.mjs, BM-GEOM-001) changes the engine's text in memory. This
// test only applies that change and starts the engine, without histories: a change in src/engine.js that no longer fits is
// found here and not at the next long run. The physics is checked by the tool itself ("check" and the runs).
//   node tools/t_strip_square.mjs
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lab, src } from './files.mjs';

let failures = 0;
const check = (name, ok, detail) => { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };
const before = readFileSync(join(src, 'engine.js'), 'utf8');
const r = spawnSync(process.execPath, [join(lab, 'tools', 'strip_square.mjs'), 'patch'], { encoding: 'utf8' });
check('the patch of strip_square.mjs fits src/engine.js and the patched engine starts', r.status === 0 && /^PASS the patch fits/.test(r.stdout), (r.stdout + r.stderr).trim().split('\n').slice(0, 6).join(' ').slice(0, 300));
check('src/engine.js is not changed by it', readFileSync(join(src, 'engine.js'), 'utf8') === before);
console.log(failures ? failures + ' failed' : 'all checks passed');
process.exit(failures ? 1 : 0);
