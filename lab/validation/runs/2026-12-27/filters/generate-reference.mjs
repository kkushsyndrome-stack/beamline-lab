// Reproduce the compact offline fixture from user-supplied official XCOM 3.1 files.
// Usage: node lab/validation/runs/2026-12-27/filters/generate-reference.mjs <directory containing MDATX3.*>
// No engine routines or network access are used in this reference calculation.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const here = new URL('./', import.meta.url), lab = new URL('../../../../', import.meta.url);
const rawDir = process.argv[2];
if (!rawDir) throw new Error('Pass a directory containing the original NIST XCOM 3.1 MDATX3 files. See README.md.');
const read = p => fs.readFileSync(new URL(p, here), 'utf8');
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const anchors = JSON.parse(read('anchors.json'));
function spline(points) {
  const x = points.map(p => Math.log(p[0])), y = points.map(p => Math.log(p[1]));
  const n = x.length, z = Array(n).fill(0), u = Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const s = (x[i] - x[i - 1]) / (x[i + 1] - x[i - 1]), p = s * z[i - 1] + 2;
    z[i] = (s - 1) / p;
    u[i] = (6 * ((y[i + 1] - y[i]) / (x[i + 1] - x[i]) - (y[i] - y[i - 1]) / (x[i] - x[i - 1])) / (x[i + 1] - x[i - 1]) - s * u[i - 1]) / p;
  }
  for (let i = n - 2; i >= 0; i--) z[i] = z[i] * z[i + 1] + u[i];
  return E => {
    const e = Math.log(E); let i = 0;
    while (i < n - 2 && x[i + 1] <= e) i++;
    const h = x[i + 1] - x[i], a = (x[i + 1] - e) / h, b = (e - x[i]) / h;
    return Math.exp(a * y[i] + b * y[i + 1] + ((a * a * a - a) * z[i] + (b * b * b - b) * z[i + 1]) * h * h / 6);
  };
}
function element(Z) {
  const filename = `MDATX3.${String(Z).padStart(3, '0')}`;
  const bytes = fs.readFileSync(path.join(rawDir, filename)), lines = bytes.toString('utf8').trim().split(/\r?\n/);
  const mass = +lines[0].trim().split(/\s+/)[1];
  const [nEdges, n] = lines[1].trim().split(/\s+/).map(Number);
  const ids = nEdges ? lines[2].trim().split(/\s+/).map(Number) : [];
  const edge = nEdges ? +(Number(lines[4].trim().split(/\s+/)[0]) / 1e6).toPrecision(12) : 0;
  const raw = lines.slice(nEdges ? 5 : 2).join(' ').trim().split(/\s+/).map(Number);
  const energy = raw.slice(0, n).map(e => +(e / 1e6).toPrecision(12));
  const cols = [1, 2, 3].map(k => raw.slice(k * n, (k + 1) * n)), factor = .60221367 / mass;
  const drop = ids.map(i => i - 2), points = k => energy.map((e, i) => [e, cols[k][i]]);
  const scattering = k => points(k).filter((_, i) => !drop.includes(i));
  const coh = spline(scattering(0)), inc = spline(scattering(1));
  const upperPhoto = spline(points(2).slice(nEdges ? ids[0] - 1 : 0));
  const tail = raw.slice(6 * n), count = nEdges ? tail[0] : 0;
  const sizes = tail.slice(1, 1 + count), total = sizes.reduce((s, n) => s + n, 0);
  const shellE = tail.slice(1 + count, 1 + count + total), shellP = tail.slice(1 + count + total);
  const lower = []; let offset = 0;
  for (const size of sizes) {
    lower.push(shellE.slice(offset, offset + size).map((e, i) => [e, shellP[offset + i]])); offset += size;
  }
  const photo = E => {
    if (E >= edge) return upperPhoto(E);
    const pts = lower.find(p => E <= p.at(-1)[0]) || lower.at(-1); let i = 0;
    while (i < pts.length - 2 && pts[i + 1][0] <= E) i++;
    const a = pts[i], b = pts[i + 1];
    return a[1] * Math.pow(b[1] / a[1], Math.log(E / a[0]) / Math.log(b[0] / a[0]));
  };
  return { filename, sha256: hash(bytes), edge,
    coh: scattering(0).filter(p => p[0] >= .008 && p[0] <= .2).map(([e, v]) => [e, +((v * factor).toPrecision(8))]),
    inc: scattering(1).filter(p => p[0] >= .008 && p[0] <= .2).map(([e, v]) => [e, +((v * factor).toPrecision(8))]),
    at: E => ({ total: factor * (coh(E) + inc(E) + photo(E)), inc: factor * inc(E), pe: factor * photo(E) }) };
}
function comptonShare(E) {
  const k = E / .51099895; let s = 0, t = 0;
  for (let i = 0; i < 400; i++) {
    const c = -1 + (i + .5) / 200, r = 1 / (1 + k * (1 - c)), d = r * r * (r + 1 / r - 1 + c * c);
    s += d; t += d * (1 - r);
  }
  return t / s;
}
const materials = {}, hashes = {};
for (const [key, a] of Object.entries(anchors.materials)) {
  const ref = element(a.Z), en = a.en.split(';').map(p => p.split(' ').map(Number)), mu = a.mu.split(';').map(p => p.split(' ').map(Number));
  hashes[ref.filename] = ref.sha256;
  const G = (E, low = false) => { const q = ref.at(low ? E * (1 - 1e-8) : E); return q.pe + q.inc * comptonShare(E); };
  const energyAbsorption = E => {
    let j = 0; while (j < en.length - 2 && en[j + 1][0] <= E) j++;
    const a = en[j], b = en[j + 1], qa = a[1] / G(a[0]), qb = b[1] / G(b[0], true);
    return G(E) * (qa + (qb - qa) * (1 / E - 1 / a[0]) / (1 / b[0] - 1 / a[0]));
  };
  const next = ref.edge ? mu.find(p => p[0] > ref.edge * 1.001)[0] : 0;
  const edgeE = ref.edge ? [ref.edge * (1 - 1e-5), ref.edge * (1 - 1e-8), ref.edge, ref.edge * (1 + 1e-8), ref.edge * (1 + 1e-5), ...Array.from({ length: 9 }, (_, i) => ref.edge * Math.pow(next / ref.edge, (i + 1) / 10))] : [];
  const row = E => [E, ref.at(E).total, energyAbsorption(E)];
  materials[key] = { Z: a.Z, edge: ref.edge, coh: ref.coh, inc: ref.inc, held: anchors.energies.map(row), edgeChecks: edgeE.map(row) };
}
const expected = JSON.parse(read('raw-hashes.json'));
for (const [filename, value] of Object.entries(expected)) if (hashes[filename] !== value) throw new Error(`Source hash mismatch: ${filename}`);
const fixture = { schema: 1, units: 'MeV, cm2/g, cm2/g', rows: ['energy', 'total attenuation', 'modeled energy absorption'], source: 'NIST XCOM 3.1 raw data; JavaScript reference evaluation, not FORTRAN execution or measured truth', materials };
fs.writeFileSync(new URL('reference.json', here), JSON.stringify(fixture, (_, v) => typeof v === 'number' ? +v.toPrecision(13) : v) + '\n');
console.log('Reproduced reference.json from nine hash-verified raw element files.');
