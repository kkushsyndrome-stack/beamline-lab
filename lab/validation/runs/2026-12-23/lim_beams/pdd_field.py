# How much of the cobalt-60 excess is the spectrum? A separate photon Monte Carlo in three dimensions (reviewer of this item).
# It shares no code with the program; both use the NIST coefficients. A pencil beam in 50 cm of water; the dose on the axis
# of a field of side s equals the dose of the pencil summed over a square of side s (parallel beam). Depth dose at SSD 100
# from the tissue-air ratios with the field size at the depth, times ((100 + 0.5)/(100 + d))^2. Quantity: collision kerma
# (electrons not followed). Coherent scattering left out. Klein-Nishina from the formula. NIST table of water below: energy in
# MeV, mu/rho and mu_en/rho in cm2/g. Spectra: the two gamma lines, and the on-axis spectrum of a real unit, 10 x 10 cm2
# (Mora, Maio and Rogers 1999, Table I, first column).
#   python pdd_field.py <lines|unit|rest> [histories] [seed]      rest: the unit's spectrum without the two line bins
import sys, math, time
import numpy as np
NIST = [[0.01,5.329,4.944], [0.015,1.673,1.374], [0.02,0.8096,0.5503], [0.03,0.3756,0.1557], [0.04,0.2683,0.06947], [0.05,0.2269,0.04223], [0.06,0.2059,0.0319], [0.08,0.1837,0.02597],
        [0.1,0.1707,0.02546], [0.15,0.1505,0.02764], [0.2,0.137,0.02967], [0.3,0.1186,0.03192], [0.4,0.1061,0.03279], [0.5,0.09687,0.03299],
        [0.6,0.08956,0.03284], [0.8,0.07865,0.03206], [1,0.07072,0.03103], [1.25,0.06323,0.02965], [1.5,0.05754,0.02833]]
which = sys.argv[1]; N = int(float(sys.argv[2])) if len(sys.argv) > 2 else 4000000; SEED = int(sys.argv[3]) if len(sys.argv) > 3 else 11; rng = np.random.default_rng(SEED)
Eg, MU, EN = (np.log([r[i] for r in NIST]) for i in range(3))
en = lambda E: np.exp(np.interp(np.log(E), Eg, EN))
ME = 0.51099895; NE = 6.02214076e23 * 10 / 18.01528; RE2 = (2.8179403262e-13) ** 2
def kn(E):
    k = E / ME; a = 1 + 2 * k; l = np.log(a)
    s = 2 * math.pi * RE2 * ((1 + k) / k ** 2 * (2 * (1 + k) / a - l / k) + l / (2 * k) - (1 + 3 * k) / a ** 2)
    ss = math.pi * RE2 * (l / k ** 3 + 2 * (1 + k) * (2 * k * k - 2 * k - 1) / (k * k * a * a) + 8 * k * k / (3 * a ** 3))
    return s * NE, (s - ss) * NE
gE = np.exp(np.linspace(math.log(0.0101), math.log(1.34), 900)); s0, st = kn(gE); tau = np.clip(en(gE) - st, 0, None); tau[gE > 0.3] = 0; lg = np.log(gE)
fs = lambda E: np.interp(np.log(E), lg, s0); ft = lambda E: np.interp(np.log(E), lg, tau)
def compton(E):
    out = np.empty_like(E); todo = np.arange(E.size)
    while todo.size:
        k = E[todo] / ME; lo = 1 / (1 + 2 * k); r1, r2, r3 = rng.random((3, todo.size)); a1 = -np.log(lo); a2 = 0.5 * (1 - lo * lo)
        ep = np.where(r1 * (a1 + a2) < a1, np.exp(-a1 * r2), np.sqrt(lo * lo + (1 - lo * lo) * r2)); c = 1 - (1 / ep - 1) / k
        ok = r3 < 1 - ep * (1 - c * c) / (1 + ep * ep); out[todo[ok]] = ep[ok]; todo = todo[~ok]
    return out, 1 - (1 / out - 1) / (E / ME)
if which == 'lines': SP = [(1.173, 1.0), (1.332, 1.0)]
else:
    t = '.05 6.6e-8;.1 3.36e-7;.15 3.324e-6;.2 5.67e-6;.25 8.778e-6;.3 7.41e-6;.35 5.952e-6;.4 5.64e-6;.45 5.118e-6;.5 5.784e-6;.55 4.14e-6;.6 4.002e-6;.65 4.338e-6;.7 3.804e-6;.75 3.834e-6;.8 3.768e-6;.85 3.672e-6;.9 3.852e-6;.95 3.6e-6;1 3.684e-6;1.05 3.168e-6;1.1 3.696e-6;1.175 1.128e-4;1.2 1.434e-6;1.25 1.86e-6;1.335 1.131e-4'
    b = [tuple(map(float, q.split())) for q in t.split(';')]; SP = []
    for i, (e, p) in enumerate(b):
        lo = b[i - 1][0] if i else 0.0; SP.append(({1.175: 1.173, 1.335: 1.332}.get(e, 0.5 * (lo + e)), p * (e - lo)))
    lineK = [q for q in SP if q[0] in (1.173, 1.332)]; allK = SP
    if which == 'rest': SP = [q for q in SP if q[0] not in (1.173, 1.332)]
eS = np.array([s[0] for s in SP]); wS = np.array([s[1] for s in SP]); wS /= wS.sum(); muS = fs(eS) + ft(eS)
K0 = np.sum(wS * eS * en(eS)); prim = lambda d: np.sum(wS * eS * en(eS) * np.exp(-muS * d)) / K0
SL = [(0.5, 0.2), (0.625, 0.25), (5, 0.5), (10, 0.5), (15, 0.5), (20, 0.5)]; HB = 0.05; NH = 1400; NB = 20      # half-width bins of 0.05 cm to 70 cm, last bin: beyond
T = np.zeros((NB, len(SL), NH + 1)); t0 = time.process_time(); n = N // NB
for q in range(NB):
    E = eS[rng.choice(eS.size, n, p=wS)]; x = np.zeros(n); y = np.zeros(n); z = np.zeros(n); u = np.zeros(n); v = np.zeros(n); w = np.ones(n); wt = np.ones(n)
    # forced first collision inside 50 cm
    m = fs(E) + ft(E); P = 1 - np.exp(-m * 50); z = -np.log(1 - rng.random(n) * P) / m; wt *= P
    for order in range(80):
        S = fs(E); m = S + ft(E)
        if order:
            r = np.maximum(np.abs(x), np.abs(y)); i = np.minimum((r / HB).astype(np.int64), NH); dep = wt * E * en(E) / m
            for j, (d, h) in enumerate(SL):
                k = np.abs(z - d) < h; T[q, j] += np.bincount(i[k], dep[k], NH + 1) / (2 * h)
        wt = wt * S / m; ep, c = compton(E); E = E * ep; sn = np.sqrt(np.maximum(0, 1 - c * c)); ph = 2 * math.pi * rng.random(E.size); cp, sp = np.cos(ph), np.sin(ph)
        g = np.sqrt(np.maximum(1e-20, 1 - w * w)); near = g < 1e-6
        nu = np.where(near, sn * cp, sn * (u * w * cp - v * sp) / g + u * c); nv = np.where(near, sn * sp, sn * (v * w * cp + u * sp) / g + v * c); nw = np.where(near, c * np.sign(w), -sn * cp * g + w * c)
        kp = E > 0.0105; E, x, y, z, u, v, w, wt = E[kp], x[kp], y[kp], z[kp], nu[kp], nv[kp], nw[kp], wt[kp]
        s = -np.log(rng.random(E.size)) / (fs(E) + ft(E)); x = x + u * s; y = y + v * s; z = z + w * s
        kp = (z > 0) & (z < 50) & (wt > 1e-4); E, x, y, z, u, v, w, wt = E[kp], x[kp], y[kp], z[kp], u[kp], v[kp], w[kp], wt[kp]
        if E.size == 0: break
T /= n * K0; C = np.cumsum(T, axis=2)
def scat(j, side): p = side / 2 / HB; i = int(p); return C[:, j, i - 1] + (p - i) * T[:, j, i]
def tar(j, side): return prim(SL[j][0]) + (scat(j, side) if side < 130 else C[:, j, -1])
say = lambda a: '%.4f +- %.4f' % (a.mean(), a.std(ddof=1) / math.sqrt(NB))
print('%s: %d photons, seed %d, CPU %.0f s; mean mu %.4f per cm; free air %.5f MeV/g' % (which, N, SEED, time.process_time() - t0, -math.log(prim(10) / prim(0.5)) / 9.5, K0))
isq = lambda d: (100.5 / (100 + d)) ** 2
for s in (5, 10, 15, 20):
    top = tar(0, s * 1.005); print('%2d x %2d cm, SSD 100: depth dose at 10 cm %s %%, at 20 cm %s %%' % (s, s, say(100 * isq(10) * tar(3, s * 1.1) / top), say(100 * isq(20) * tar(5, s * 1.2) / top)))
if which == 'rest':
    kk = lambda S: sum(w * e * float(en(e)) for e, w in S); print('share of the free-air dose of the unit: rest %.4f; lines %.4f' % (1 - kk(lineK) / kk(allK), kk(lineK) / kk(allK)))
for j, s in ((0, 10.05), (3, 11), (3, 10), (5, 10), (5, 12)): print('tissue-air ratio at %.1f cm, side %.2f cm: %s' % (SL[j][0], s, say(tar(j, s))))
print('0 x 0: depth dose at 10 cm %.2f %%' % (100 * isq(10) * prim(10) / prim(0.5)))
print('TPR20,10, 10 x 10 cm at the point: %s' % say(tar(5, 10) / tar(3, 10)))
for j in (1, 2, 3, 4): print('depth %5.3f cm: tissue-air ratio (kerma) 10 x 10 %s; 122 x 122 %s; endless %s; endless over 122 x 122: %+.2f %%' % (SL[j][0], say(tar(j, 10)), say(tar(j, 122)), say(tar(j, 999)), 100 * (tar(j, 999).mean() / tar(j, 122).mean() - 1)))
