// The one list of source files, in load order. build.mjs and tools/dom.mjs both use it.
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const lab = join(dirname(fileURLToPath(import.meta.url)), '..');
export const src = join(lab, 'src');
export const BASE = ['core.js', 'ui.js', 'gl.js', 'gl_scene.js', 'import.js', 'spectra.js', 'bench.js', 'panels.js', 'labs.js', 'linac.js', 'chamber.js', 'quiz.js', 'drills.js', 'assign.js', 'syllabus.js', 'data.js', 'challenges.js'];
const dir = d => (existsSync(join(src, d)) ? readdirSync(join(src, d)).filter(f => f.endsWith('.js')).sort().map(f => d + '/' + f) : []);
// base files, then src/mods/*.js, then src/content/*.js, then app.js (which starts the program)
export function sources() { return BASE.filter(f => existsSync(join(src, f))).concat(dir('mods'), dir('content'), ['app.js']); }
