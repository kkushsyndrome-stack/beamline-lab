# Reviewer of this item: broad parallel cobalt-60 beam on 50 cm of water, tissue-air ratio by a separate photon calculation.
# Shares no code with the program; both use the NIST coefficients (page saved from physics.nist.gov, ComTab/water). Klein-Nishina
# from the formula, photoelectric = NIST mu_en minus the Klein-Nishina transfer; coherent scatter left out.
# Collision kerma by the expected-value estimator in slabs of 2 cm; dose = kerma x beta (beta printed separately).
#   python tar_kerma.py water.html [histories] [seed] [mu scale]
import sys, re, math, time
import numpy as np
html = open(sys.argv[1], encoding='latin-1').read()
rows = [tuple(map(float, m)) for m in re.findall(r'(\d\.\d+E[+-]\d+)\s+(\d\.\d+E[+-]\d+)\s+(\d\.\d+E[+-]\d+)', re.sub(r'<[^>]+>', ' ', html))]
rows = sorted(set(rows)); Eg = np.log([r[0] for r in rows]); MU = np.log([r[1] for r in rows]); EN = np.log([r[2] for r in rows])
mu_nist = lambda E: np.exp(np.interp(np.log(E), Eg, MU)); en_nist = lambda E: np.exp(np.interp(np.log(E), Eg, EN))
N = int(float(sys.argv[2])) if len(sys.argv) > 2 else 400000; rng = np.random.default_rng(int(sys.argv[3]) if len(sys.argv) > 3 else 2026)
scale = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
ME = 0.51099895; NE = 6.02214076e23 * 10 / 18.01528; RE2 = (2.8179403262e-13) ** 2
def kn(E):                                             # total and energy-transfer cross-section per gram of water
    k = E / ME; a = 1 + 2 * k; l = np.log(a)
    s = 2 * math.pi * RE2 * ((1 + k) / k ** 2 * (2 * (1 + k) / a - l / k) + l / (2 * k) - (1 + 3 * k) / a ** 2)
    ss = math.pi * RE2 * (l / k ** 3 + 2 * (1 + k) * (2 * k * k - 2 * k - 1) / (k * k * a * a) + 8 * k * k / (3 * a ** 3))
    return s * NE, (s - ss) * NE
gE = np.exp(np.linspace(math.log(0.011), math.log(1.34), 700)); s0, st = kn(gE); tau = np.clip(en_nist(gE) - st, 0, None); tau[gE > 0.3] = 0
lg = np.log(gE); f_s = lambda E: np.interp(np.log(E), lg, s0); f_t = lambda E: np.interp(np.log(E), lg, tau)
def compton(E):                                        # energy fraction and cosine, rejection on the exact formula
    out = np.empty_like(E); todo = np.arange(E.size)
    while todo.size:
        e = E[todo]; k = e / ME; lo = 1 / (1 + 2 * k); r1, r2, r3 = rng.random((3, todo.size))
        a1 = np.log(1 / lo); a2 = 0.5 * (1 - lo * lo); first = r1 < a1 / (a1 + a2)
        ep = np.where(first, np.exp(-a1 * r2), np.sqrt(lo * lo + (1 - lo * lo) * r2)); t = (1 - ep) / (k * ep); g = 1 - ep * t * (2 - t) / (1 + ep * ep)
        ok = r3 < g; out[todo[ok]] = ep[ok]; todo = todo[~ok]
    k = E / ME; return out, 1 - (1 - out) / (k * out)
L = 50.0; depth = (0.6, 5, 10, 15, 20); half = (0.2, 1, 1, 1, 1); lines = np.array([1.173, 1.332]); nb = 20; res = np.zeros((nb, len(depth))); t0 = time.process_time()
for b in range(nb):
    n = N // nb; E = lines[rng.integers(0, 2, n)]; z = np.zeros(n); u = np.ones(n); w = np.ones(n)
    for order in range(60):
        S = f_s(E); m = (S + f_t(E)) * scale
        for j, (d, hw) in enumerate(zip(depth, half)):
            a, c = d - hw, d + hw
            up = u > 0; au = np.maximum(np.abs(u), 1e-6)
            s1 = np.where(up, np.maximum(a - z, 0), np.maximum(z - c, 0)) / au; s2 = np.where(up, np.maximum(c - z, 0), np.maximum(z - a, 0)) / au
            res[b, j] += np.sum(w * E * en_nist(E) * (np.exp(-m * s1) - np.exp(-m * s2)) / m) / (c - a) / n
        x = -np.log(rng.random(E.size)) / m; z = z + u * x; keep = (z > 0) & (z < L); E, z, u, w = E[keep], z[keep], u[keep], w[keep]
        if E.size == 0: break
        w = w * f_s(E) / (f_s(E) + f_t(E)); r, c = compton(E); E = E * r
        ph = 2 * math.pi * rng.random(E.size); u = u * c + np.sqrt(np.maximum(0, 1 - u * u)) * np.sqrt(np.maximum(0, 1 - c * c)) * np.cos(ph)
        keep = (E > 0.012) & (w > 1e-3); E, z, u, w = E[keep], z[keep], u[keep], w[keep]
        if E.size == 0: break
K0 = np.mean(lines * en_nist(lines))
print('histories', N, 'CPU s %.1f' % (time.process_time() - t0), ' free air %.6f MeV/g; mu scale %.3f; mu %.4f per cm' % (K0, scale, np.mean((f_s(lines) + f_t(lines)) * scale)))
for j, d in enumerate(depth):
    v = res[:, j] / K0; print('depth %4.1f  collision-kerma ratio %.4f +- %.4f   x beta 1.004: %.3f   and / 0.985: %.3f' % (d, v.mean(), v.std(ddof=1) / math.sqrt(nb), 1.004 * v.mean(), 1.004 * v.mean() / 0.985))
