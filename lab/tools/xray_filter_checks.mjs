// D-20 offline coefficient checks through the page's public material entry point.
// Reference provenance and the distinction between total and modeled mu_en:
// validation/runs/2026-12-27/filters/README.md.
import { readFileSync } from 'node:fs';
const folder = new URL('../validation/runs/2026-12-27/filters/', import.meta.url);
const fixture = JSON.parse(readFileSync(new URL('reference.json', folder), 'utf8'));
const anchors = JSON.parse(readFileSync(new URL('anchors.json', folder), 'utf8'));
const parse = text => text.split(';').map(p => p.split(' ').map(Number));
const worst = rows => rows.reduce((a, b) => Math.abs(a.error) > Math.abs(b.error) ? a : b);
const description = row => `${(100 * row.error).toFixed(6)}% at ${(1000 * row.E).toFixed(5)} keV`;

export function checkXrayFilters(BL, ok) {
  const X = BL.xray, totals = { heldTotal: 0, heldEn: 0, edgeTotal: 0, edgeEn: 0, anchors: 0, shape: 0, legacyMo: 0 };
  for (const [key, r] of Object.entries(fixture.materials)) {
    const m = X.mat(key), a = anchors.materials[key], table = BL.xrayData.tabs[key];
    const mp = parse(a.mu), ep = parse(a.en);
    ok(`D-20 ${key}: all published mu and mu_en rows retained`, table.mu === a.mu && table.en === a.en);
    ok(`D-20 ${key}: 77 distinct held energies`, r.held.length === 77 && new Set(r.held.map(p => p[0])).size === 77);
    const anchorErrors = mp.map((p, i) => {
      const low = i + 1 < mp.length && mp[i + 1][0] === p[0], E = p[0] * (low ? 1 - 1e-8 : 1);
      totals.anchors++;
      return Math.max(Math.abs(m.mu(E * 1000) / p[1] - 1), Math.abs(m.en(E * 1000) / ep[i][1] - 1)) / (low ? 1e-6 : 1e-12);
    });
    ok(`D-20 ${key}: every upper and lower anchor branch`, anchorErrors.every(e => e <= 1));
    ok(`D-20 ${key}: 8 and 200 keV domain guards`, m.mu(1) === mp[0][1] && m.en(1) === ep[0][1] && m.mu(500) === mp.at(-1)[1] && m.en(500) === ep.at(-1)[1]);
    if (key === 'mo') {
      // Its reference disagreement is unresolved. Guard the unchanged legacy path;
      // do not widen the eight-element accuracy gate to accommodate Mo.
      const legacy = [...r.held, ...r.edgeChecks].map(([E]) => {
        totals.legacyMo++;
        return Math.max(Math.abs(m.mu(E * 1000) / BL.B.muAt(mp, E) - 1), Math.abs(m.en(E * 1000) / BL.B.muAt(ep, E) - 1));
      });
      ok('D-20 Mo: no component tables or spline opt-in', !table.comp && !table.coh && !table.inc && !table.cubicAboveEdge);
      ok('D-20 Mo: legacy log-log path retained at all held and edge positions', legacy.every(e => e < 1e-12));
    } else {
      for (const part of ['coh', 'inc']) ok(`D-20 ${key}: ${part} scattering knots match hash-verified source at 8 significant figures`, JSON.stringify(parse(table[part])) === JSON.stringify(r[part]));
      for (const [label, rows] of [['held', r.held], ['edge', r.edgeChecks]]) {
        if (!rows.length) continue;
        for (const [kind, col] of [['mu', 1], ['en', 2]]) {
          const errors = rows.map(([E, mu, en]) => ({ E, error: m[kind](E * 1000) / (col === 1 ? mu : en) - 1 }));
          const countKey = label + (kind === 'mu' ? 'Total' : 'En'); totals[countKey] += errors.length;
          ok(`D-20 ${key}: ${rows.length} ${label} ${kind === 'mu' ? 'total' : 'modeled mu_en'} coefficients within 1%`, errors.every(r => Math.abs(r.error) < .01), description(worst(errors)));
        }
      }
      ok(`D-20 ${key}: explicit lower and upper K-edge probes`, !r.edge || (r.edgeChecks.length === 14 && r.edgeChecks[0][0] < r.edge && r.edgeChecks[1][0] < r.edge && r.edgeChecks[3][0] > r.edge && r.edgeChecks[4][0] > r.edge));
    }
    let valid = true, previous = Infinity, previousE = 0;
    for (let i = 0; i <= 10000; i++) {
      const E = .008 * Math.pow(25, i / 10000), mu = m.mu(E * 1000), en = m.en(E * 1000);
      const edgeJump = r.edge && previousE < r.edge && E >= r.edge;
      if (!(Number.isFinite(mu) && Number.isFinite(en) && mu > 0 && en > 0 && en <= mu && (mu <= previous || edgeJump))) valid = false;
      previous = mu; previousE = E; totals.shape++;
    }
    ok(`D-20 ${key}: 10001 finite positive points, mu_en <= total and no extra jumps`, valid);
  }
  ok('D-20 filters: actual independent coefficient comparison counts', totals.heldTotal === 616 && totals.heldEn === 616 && totals.edgeTotal === 98 && totals.edgeEn === 98, JSON.stringify(totals));
  return totals;
}
