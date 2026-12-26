// node mutants.mjs   does tools/t_mu_between.mjs notice a broken engine? Copies are made from the engine text and kept in the temporary folder only.
import { tmpdir } from 'node:os'; import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs'; import { spawnSync } from 'node:child_process';
const W = fileURLToPath(new URL('../../../../', import.meta.url)).replace(/\\/g, '/'), T = tmpdir().replace(/\\/g, '/') + '/';
const src = readFileSync(W + 'src/engine.js', 'utf8');
const rep = (s, a, b) => { if (!s.includes(a)) throw Error('text not found: ' + a.slice(0, 60)); return s.replace(a, b); };
const EN = "if (enSrc) { m.muEn = absorptionOf(parseMu(enSrc), muRho, incohRho); m.enSrc = enSrc; }", TOT = 'muRho = totalOf(pts, cohRho, incohRho);';
const M = {
  'A  mu_en read log-log again (the old fault) in every material but water': rep(src, EN, "if (enSrc) { const ep = parseMu(enSrc), good = absorptionOf(ep, muRho, incohRho); m.muEn = d.key === 'water' ? good : E => muAt(ep, E); m.enSrc = enSrc; }"),
  'B  mu_en of water read log-log again above 40 keV': rep(src, EN, "if (enSrc) { const ep = parseMu(enSrc), good = absorptionOf(ep, muRho, incohRho); m.muEn = E => E > 0.04 ? muAt(ep, E) : good(E); m.enSrc = enSrc; }"),
  'C  total read log-log again (the old fault) in air, lung, bone, concrete': rep(src, TOT, "{ const good = totalOf(pts, cohRho, incohRho); muRho = ['air', 'lung', 'bone', 'concrete'].includes(d.key) ? E => muAt(pts, E) : good; muRho.rest = good.rest; }"),
  'D  total 10 % too high between the points of the intervals 1-1.25, 1.5-2, 3-4, 5-6, 6-8, 15-20 MeV': rep(src, TOT, "{ const good = totalOf(pts, cohRho, incohRho); muRho = E => { for (const q of [[1, 1.25], [1.5, 2], [3, 4], [5, 6], [6, 8], [15, 20]]) if (E > q[0] * 1.001 && E < q[1] * 0.999) return 1.1 * good(E); return good(E); }; muRho.rest = good.rest; }"),
  'E  control: water total 2 % high at 24 keV': rep(src, TOT, "{ const good = totalOf(pts, cohRho, incohRho); muRho = E => good(E) * (d.key === 'water' && E > 0.021 && E < 0.029 ? 1.02 : 1); muRho.rest = good.rest; }"),
  'F  a table that ends below 1 MeV read with the branch above 1 MeV (no guard)': rep(src, "return i < 0 ? n : i; }", "return i; }"),
  'G  copper without its XCOM value at 12.25 keV': rep(src, ", muMore: '0.01225 128.4'", ''),
  'H  mu_en of lead and tungsten log-log above 1 MeV': rep(src, EN, "if (enSrc) { const ep = parseMu(enSrc), good = absorptionOf(ep, muRho, incohRho); m.muEn = E => E > 1 && (d.key === 'lead' || d.key === 'tungsten') ? muAt(ep, E) : good(E); m.enSrc = enSrc; }"),
};
globalThis.window = globalThis;
for (const k of Object.keys(M).filter(q => !process.argv[2] || process.argv[2].includes(q[0]))) { const f = T + 'mut_' + k[0] + '.js'; writeFileSync(f, M[k]);
  const r = spawnSync('node', [W + 'tools/t_mu_between.mjs'], { env: Object.assign({}, process.env, { ENGINE: f }), encoding: 'utf8' });
  console.log(k + '\n     exit', r.status, '|', (r.stdout.match(/FAIL.*/g) || ['no check fails']).slice(0, 2).join(' / '), '|', r.stdout.trim().split('\n').pop(), r.stderr.slice(0, 200)); }
