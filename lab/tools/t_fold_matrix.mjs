// The Windows matrix must check every first-view route, exactly once per size.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { lab } from './files.mjs';
import { boot } from './dom.mjs';
import { LABS, SIZES, FOLD_PARTS, setupRoutes, foldPart } from './t_v4_fold.mjs';

const { BL, errors } = boot({ mods: 'all', content: 'all', quiet: true });
assert.equal(errors.length, 0, 'all lab modules must load');
const routes = setupRoutes(LABS, BL.PRESETS);
const expected = new Set(LABS);
for (const s of LABS) for (const p of BL.PRESETS[s] || []) if (!p.hidden) expected.add(s + '-' + p.id);
assert.equal(routes.length, expected.size, 'duplicate setup route');
assert.deepEqual(new Set(routes), expected);
assert.deepEqual(foldPart(routes, null), routes);
for (const spec of ['0/2', '3/2', '1/0', '', 'one', '1/' + (routes.length + 1)]) {
  assert.throws(() => foldPart(routes, spec), /Invalid or empty/);
}
const workflow = readFileSync(join(lab, '..', '.github', 'workflows', 'browser.yml'), 'utf8');
const matrix = workflow.match(/^\s*group:\s*\[([^\]]+)\]/m)[1].split(',').map(s => s.trim());
const groups = spawnSync(process.execPath, ['tools/browser_tests.mjs', '--list'], { cwd: lab, encoding: 'utf8' });
assert.equal(groups.status, 0, groups.stderr);
const entries = groups.stdout.trim().split(/\r?\n/).map(line => line.split(': '));
assert.deepEqual(matrix.sort(), entries.map(e => e[0]).sort(), 'all browser test groups in the workflow');
const folds = entries.filter(([g]) => g.startsWith('fold-'));
assert.equal(folds.length, FOLD_PARTS);
const selected = [];
for (const [g, command] of folds) {
  const shard = g.slice(5) + '/' + FOLD_PARTS;
  assert.equal(command, 't_v4_fold.mjs --setups --shard ' + shard);
  const subset = foldPart(routes, shard);
  assert.ok(subset.length && subset.length <= Math.ceil(routes.length / FOLD_PARTS));
  selected.push(...subset);
}
assert.deepEqual(selected.sort(), [...expected].sort(), 'the matrix contains every setup exactly once');
console.log(matrix.length + ' groups, ' + FOLD_PARTS + ' first-view groups cover ' + routes.length +
  ' routes at ' + SIZES.length + ' sizes (' + routes.length * SIZES.length + ' visits)');
process.exit(0);
