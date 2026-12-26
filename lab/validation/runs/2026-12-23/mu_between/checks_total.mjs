// node checks_total.mjs <engine.js>   two checks of the total that the audit did not make
//  1. every point of every NIST table in the engine, edges and the points between edges included, against XCOM at the same energy (xcom_between.txt);
//  2. blind check: the total of every material at 71 new energies (xcom_blind.txt), read after the engine was changed.
import { readFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const here = f => new URL(f, import.meta.url), eng = process.argv[2], src = readFileSync(eng, 'utf8'), pc = v => (100 * v).toFixed(2) + ' %';
globalThis.window = globalThis; await import(pathToFileURL(eng).href); const B = globalThis.BeamEngine;
const X = {}; let z = 0; for (const l of readFileSync(here('xcom_between.txt'), 'utf8').split(/\r?\n/)) { const m = l.match(/^# Z (\d+)/); if (m) X[z = +m[1]] = []; else if (l && l[0] !== '#') X[z].push(l.split(' ').map(Number)); }
const comps = {}; for (const b of src.split(/\{ key: '/).slice(1)) { const k = b.match(/^\w+/)[0], c = b.match(/comp: (\{[^}]*\})/); if (c && !comps[k]) comps[k] = eval('(' + c[1] + ')'); }
let n = 0, skip = 0; const far = [];
const test = (name, t, c) => { const T = t.split(';').map(p => p.split(' ').map(Number)); T.forEach((p, i) => { const low = T[i + 1] && T[i + 1][0] === p[0]; let x = 0;
  for (const Z of Object.keys(c)) { const r = X[Z].filter(q => Math.abs(q[0] / p[0] - 1) < 6e-4), d = Math.min(...r.map(q => Math.abs(q[0] / p[0] - 1))), q = r.filter(v => Math.abs(v[0] / p[0] - 1) === d); if (!q.length) { skip++; return; } x += c[Z] * (low ? q[0] : q[q.length - 1])[5]; }
  n++; far.push([Math.abs(p[1] / x - 1), name + ' ' + p[0] + ' MeV: NIST table ' + p[1] + ', XCOM ' + +x.toPrecision(4) + ', ' + pc(p[1] / x - 1)]); }); };
for (const m of B.MATS) if (m.muSrc && m.muSrc.length === 1 && comps[m.key]) test(m.key, m.muSrc[0], comps[m.key]);
for (const Z of Object.keys(B.ELEMENT_MU)) test('element ' + Z, B.ELEMENT_MU[Z], { [Z]: 1 });
far.sort((a, b) => b[0] - a[0]); console.log('table points compared ' + n + ' (' + skip + ' points between L edges are not on the pages); over 0.2 %: ' + far.filter(f => f[0] > .002).length); for (const f of far.slice(0, 6)) console.log('  ' + f[1]);
const Y = {}, ED = {}; let EN = []; for (const l of readFileSync(here('xcom_blind.txt'), 'utf8').split(/\r?\n/)) { if (l[0] === 'E') EN = l.slice(2).split(' ').map(Number); else if (l[0] === 'Z') { const [a, b] = l.split(' | '), q = a.split(' '); Y[+q[0].slice(1)] = q.slice(1).map(Number); ED[+q[0].slice(1)] = (b || '').trim().split(' ').filter(Boolean).map(Number); } }
let k = 0; const over = [], all = []; console.log('blind check, worst per material (as read; as used in transport)');
for (const m of B.MATS) { const c = comps[m.key]; if (!m.muRho || !m.rho || !c) continue; let w = [0, 0], t = [0, 0];
  EN.forEach((E, i) => { if (Object.keys(c).some(Z => ED[Z].some(e => Math.abs(E / e - 1) < .005))) return; let x = 0; for (const Z of Object.keys(c)) x += c[Z] * Y[Z][i]; k++;
    const a = m.muRho(E) / x - 1, b = (m.edgeCell[B.gi(E) | 0] ? m.muX(E) : B.tab(m.mu, E)) / m.rho / x - 1; if (Math.abs(a) > Math.abs(w[1])) w = [E, a]; if (Math.abs(b) > Math.abs(t[1])) t = [E, b]; if (Math.abs(a) > .01 || Math.abs(b) > .01) over.push(m.key + ' ' + E + ' MeV ' + pc(a)); else all.push(Math.abs(a)); });
  console.log('  ' + m.key.padEnd(10), String(w[0]).padEnd(8), pc(w[1]).padEnd(9), String(t[0]).padEnd(8), pc(t[1])); }
console.log(k + ' material-energy pairs, over 1 %: ' + over.length + (over.length ? ' (' + over.join('; ') + ')' : '') + '; largest of the others ' + pc(Math.max(...all)));
