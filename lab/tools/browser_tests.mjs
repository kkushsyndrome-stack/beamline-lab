// The tests that open a real browser, in groups of about ten minutes, for machines that run them side by side.
//   node tools/browser_tests.mjs <group> [<group> ...]     node tools/browser_tests.mjs --list
// Each test runs once and prints one line; its whole output goes to browser-logs/. A test that fails is run a second time alone: one that passes then is
// named as unsteady, one that fails again makes the command fail. The machine needs Edge or Chrome (tools/browser.mjs finds it; BL_BROWSER names another).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';
import { findBrowser } from './browser.mjs';
import { FOLD_PARTS } from './t_v4_fold.mjs';

// Bench alone has over fifty routes. Spread its long simulations across jobs
// and keep both viewport checks for each route together.
const folds = Object.fromEntries(Array.from({ length: FOLD_PARTS }, (_, i) =>
  ['fold-' + (i + 1), ['t_v4_fold.mjs --setups --shard ' + (i + 1) + '/' + FOLD_PARTS]]));

export const GROUPS = {
  'settle-1': ['t_v4_settle.mjs --only reach', 't_v4_settle.mjs --only keys'],
  'settle-2': ['t_v4_settle.mjs --only reset'],
  'settle-3': ['t_v4_settle.mjs --only place', 't_v4_settle.mjs --only controls', 't_v4_settle.mjs --only listen'],
  kit: ['t_v4_kit.mjs', 't_v4_kit2.mjs'],
  'kit-3': ['t_v4_kit3.mjs', 't_v4_first.mjs', 't_v4_motion.mjs', 't_v4_cascade.mjs'],
  frame: ['t_v4_workbench.mjs', 't_v4_labs.mjs'],
  ...folds,
  charts: ['t_v4_chart.mjs', 't_v4_type.mjs'],
  shell: ['t_v4_nav.mjs', 't_v4_palette.mjs', 't_v4_phone.mjs', 't_v4_display.mjs', 't_v4_home.mjs', 't_v4_meta.mjs', 't_v4_settle_shell.mjs', 't_v4_settle_search.mjs'],
  stage: ['t_v4_stage.mjs', 't_gl.mjs', 't_visual_bench_frame.mjs', 't_visual_colour.mjs', 't_visual_rest_page.mjs', 't_motion_setting.mjs', 't_linac_drawing.mjs'],
  studio: ['t_studio_room.mjs --software', 't_ct_studio.mjs --software', 't_studio_tracks.mjs --software',
    't_tank_studio.mjs --browser --software', 't_tank_studio.mjs --browser --no-webgl',
    't_studio_recovery.mjs', 't_studio_access.mjs --software',
    't_desktop_models.mjs --software', 't_desktop_workbench.mjs',
    't_desktop_imaging.mjs', 't_desktop_imaging.mjs --no-webgl'],
  reading: ['t_calm2_a11y.mjs', 't_v4_learn.mjs', 't_v4_quiz.mjs', 't_v4_quiz_narrow.mjs', 't_v4_reading.mjs'],
  figures: ['t_v4_figures.mjs'],
  access: ['t_v4_access.mjs', 't_v4_access_repairs.mjs'],
  instruments: ['t_brachy_a19.mjs --page beamline-lab.html', 't_hpfield_display.mjs', 't_accel.mjs --page', 't_bench_stage.mjs', 't_hpdose.mjs', 't_v4_tank.mjs'],
  'pages-1': ['pages 0 4'], 'pages-2': ['pages 1 4'], 'pages-3': ['pages 2 4'], 'pages-4': ['pages 3 4'],
  memory: ['t_v4_setup_return.mjs', 't_v4_memory.mjs --all', 't_v4_state.mjs'],
};
// "pages 1 4": the second quarter of all routes of the page test, against its known faults
function command(t) {
  const shard = /^pages (\d+) (\d+)$/.exec(t);
  if (!shard) return ['tools/' + t.split(' ')[0], ...t.split(' ').slice(1)];
  const list = spawnSync(process.execPath, ['tools/t_v4_pages.mjs', '--all', '--list'],
    { cwd: lab, encoding: 'utf8', timeout: 120000 });
  if (list.status !== 0) throw list.error || new Error('Cannot list routes: ' + list.stderr);
  const routes = [...list.stdout.matchAll(/^route: (\S+)/gm)].map(m => m[1]);
  const own = routes.filter((_, i) => i % Number(shard[2]) === Number(shard[1]));
  if (!own.length || own.some(r => !/^[\w-]+$/.test(r))) throw new Error('Empty or invalid route group: ' + t);
  console.log(t + ' checks ' + own.length + ' of ' + routes.length + ' routes');
  return ['tools/t_v4_pages.mjs', '--all', '--only', '^(' + own.join('|') + ')$', '--against', 'tools/v4_pages_baseline.json'];
}

const args = process.argv.slice(2), known = new Set(Object.values(GROUPS).flat().map(t => t.split(' ')[0]).filter(t => t !== 'pages'));
const left = readdirSync(join(lab, 'tools')).filter(f => /^t_.*\.mjs$/.test(f) && /browser\.mjs/.test(readFileSync(join(lab, 'tools', f), 'utf8')) && !known.has(f) && f !== 't_v4_pages.mjs');
if (left.length) { console.error('these browser tests are in no group: ' + left.join(', ')); process.exit(2); }
if (!args.length || args[0] === '--list') {
  for (const [g, l] of Object.entries(GROUPS)) console.log(g + ': ' + l.join(', '));
  process.exit(0);
}
if (!findBrowser() || !existsSync(join(lab, 'beamline-lab.html'))) {
  console.error('Build the page and provide Edge or Chrome before running the browser tests.');
  process.exit(2);
}
if (args.some(g => !Object.hasOwn(GROUPS, g))) { console.error('Unknown browser group'); process.exit(2); }
const out = join(lab, 'browser-logs'); mkdirSync(out, { recursive: true }); let bad = 0;
for (const g of args) {
  for (const t of GROUPS[g]) {
    const cmd = command(t);
    const run = n => { const t0 = Date.now(), p = spawnSync(process.execPath, cmd, { cwd: lab, encoding: 'utf8', timeout: 2400000, maxBuffer: 1 << 28 }), log = (p.stdout || '') + (p.stderr || '') + (p.error ? '\n' + p.error : '');
      writeFileSync(join(out, (t + (n ? ' again' : '')).replace(/[^a-z0-9_]+/gi, '_').slice(0, 80) + '.txt'), log); return { code: p.status, s: Math.round((Date.now() - t0) / 1000), log }; };
    const first = run(0), r = first.code === 0 ? first : run(1);
    console.log((r.code === 0 ? (first === r ? 'pass     ' : 'unsteady ') : 'FAILED   ') + String(first.s).padStart(5) + ' s  ' + t);
    if (first.code !== 0) console.log(first.log.trim().split('\n').filter(l => /fail|error|not ok/i.test(l)).slice(0, 12).map(l => '      ' + l.slice(0, 300)).join('\n'));
    if (r !== first && r.code === 0) console.log('::warning::Passed only on retry: ' + t);
    if (r.code !== 0) { console.error(r.log.slice(-1200)); bad++; }
  }
}
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
