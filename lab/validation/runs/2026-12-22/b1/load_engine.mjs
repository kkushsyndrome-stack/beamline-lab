// Loads an engine.js for the measurement scripts of this folder. The first argument is the path of the engine (default:
// lab/src/engine.js). With hooks = true the text is patched in memory first: __H(kap, t, u, v) is called before every charged
// step (path t, tangent u, v, curvature kap per unit path) and __B(nIn) on every entry to the on-edge branch (nIn is the
// component of the tangent into the cell, so nIn > 0 is a tangent pointing into the cell). Nothing is written to disk.
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
export async function loadEngine(path, hooks) {
  const file = path || fileURLToPath(new URL('../../../../src/engine.js', import.meta.url));
  if (!hooks) { await import(pathToFileURL(file).href); return globalThis.BeamEngine; }
  let s = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const once = (a, b) => { const k = s.split(a).length - 1; if (k !== 1) throw new Error(k + ' matches for ' + a.slice(0, 50)); s = s.replace(a, () => b); };
  once('if (t === Infinity) { lose(W, E + rest, sp); return; }', 'if (globalThis.__H) globalThis.__H(kap, t, u, v);\n      if (t === Infinity) { lose(W, E + rest, sp); return; }');
  const a = 'const ye = !(tx < ty), nIn = ye ? (cv < 0 ? v : -v) : (cu < 0 ? u : -u);';
  if (s.includes(a)) s = s.split(a).join(a + ' if (globalThis.__B) globalThis.__B(nIn);');
  await import('data:text/javascript;base64,' + Buffer.from(s).toString('base64'));
  return globalThis.BeamEngine;
}
