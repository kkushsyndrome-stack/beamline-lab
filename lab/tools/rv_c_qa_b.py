"""Independent re-computation (examiner's pass) of every number in bank/q_c_qa_b.json and the worked numbers in
src/content/c_qa_b.js. Reads nothing from the author's script. Run:  py -3 tools/rv_c_qa_b.py"""
import math, statistics as st
bad = 0
def chk(label, got, want, tol):
    global bad
    good = abs(got - want) <= tol
    if not good: bad += 1
    print(('ok   ' if good else 'FAIL ') + '%s: got %.5g, stated %.5g' % (label, got, want))

# ---------- lesson worked numbers
chk('lesson RED -850 HU', 0.5 * (1000 - 850) / 500, 0.15, 1e-12)
chk('lesson lung dose %', 8 * 0.01 * 4.0, 0.32, 1e-9)
mu = 150 / (1.010 * 0.850); chk('lesson MU', mu, 174.7, 0.05); chk('lesson MU diff %', (177 - mu) / mu * 100, 1.3, 0.05)
g = math.hypot(2.1 / 3, 1.0 / 2); chk('lesson gamma', g, 0.86, 0.005)
chk('lesson pass rate %', (1240 - 71) / 1240 * 100, 94.3, 0.05)
chk('lesson RPN 140', 4 * 7 * 5, 140, 0); chk('lesson RPN 42', 3 * 7 * 2, 42, 0); chk('lesson RPN drop %', (1 - 42 / 140) * 100, 70, 1e-9)
chk('lesson overdose Gy', 0.10 * 2.0 * 4, 0.8, 1e-12)
chk('lesson timed-unit time min', 200 / (85.0 * 0.800), 2.94, 0.005)
chk('lesson confidence limit', 0.4 + 1.5 * 0.8, 1.6, 1e-12)

# ---------- MCQ numerical items
chk('qab-005 shift mm', 4.5 / 3.0, 1.5, 1e-12)
chk('qab-009 confidence limit', 0.4 + 1.5 * 0.8, 1.6, 1e-12)
chk('qab-016 gamma', math.hypot(1.8 / 3, 1.2 / 2), 0.85, 0.005)
mu19 = 180 / (1.000 * 1.015 * 0.800 * 0.980); chk('qab-019 MU (key D 226)', mu19, 226.2, 0.05)
chk('qab-019 no tray', 180 / (1.015 * 0.8), 221.7, 0.05)
chk('qab-019 distractor 233 = OF inverted', 180 / (0.8 * 0.98 / 1.015), 233.0, 0.05)
chk('qab-019 distractor 143 = multiply', 180 * 1.015 * 0.8 * 0.98, 143.2, 0.05)
chk('qab-022 pass rate %', (1240 - 71) / 1240 * 100, 94.3, 0.05)
chk('qab-030 RPN new', 2 * 9 * 6, 108, 0); chk('qab-030 RPN old', 5 * 9 * 6, 270, 0)
chk('qab-030 distractor 90', 5 * 9 * 2, 90, 0)
r = [0.996, 1.002, 1.008, 1.014, 1.020]; step = (r[-1] - r[0]) / 4
chk('qab-031 next reading', r[-1] + step, 1.026, 1e-9)

# ---------- p01
chk('p01 A', (68.0 - 67.1) / 67.1 * 100, 1.34, 0.005)
chk('p01 B global', (78.4 - 80.1) / 83.5 * 100, -2.04, 0.005); chk('p01 B local', (78.4 - 80.1) / 80.1 * 100, -2.12, 0.005)
chk('p01 C local %', (33.6 - 28.0) / 28.0 * 100, 20.0, 0.05); chk('p01 C mm', (33.6 - 28.0) / 4.0, 1.4, 1e-9)
chk('p01 D global', (1.38 - 1.50) / 67.1 * 100, -0.18, 0.005); chk('p01 D local', (1.38 - 1.50) / 1.50 * 100, -8.0, 0.05)
chk('p01 E local', (75.9 - 71.5) / 71.5 * 100, 6.2, 0.05)
chk('p01 D fraction of CAX %', 1.50 / 67.1 * 100, 2.2, 0.05)

# ---------- p02
def red(hu, pts):
    for (h0, r0), (h1, r1) in zip(pts, pts[1:]):
        if h0 <= hu <= h1: return r0 + (r1 - r0) * (hu - h0) / (h1 - h0)
curve = [(-1000, 0.0), (-500, 0.5), (0, 1.0), (1000, 1.6)]
lung, bone = red(-720, curve), red(980, curve)
chk('p02 lung RED', lung, 0.280, 1e-9); chk('p02 lung err', lung - 0.29, -0.010, 1e-9); chk('p02 lung err %', (lung - 0.29) / 0.29 * 100, -3.4, 0.05)
chk('p02 bone RED', bone, 1.588, 1e-9); chk('p02 bone err', bone - 1.65, -0.062, 1e-9); chk('p02 bone err %', (bone - 1.65) / 1.65 * 100, -3.8, 0.05)
dz = 6 * (lung - 0.29) + 3 * (bone - 1.65); chk('p02 radiological depth cm', dz, -0.246, 1e-9)
chk('p02 dose effect %', -dz * 4.0, 0.98, 0.005)

# ---------- p03
den = 1.000 * 1.020 * 0.783 * 0.970; mu3 = 120 / den
chk('p03 denominator', den, 0.7747, 5e-5); chk('p03 MU', mu3, 154.9, 0.05); chk('p03 diff %', (151 - mu3) / mu3 * 100, -2.5, 0.05)
mu3b = 120 / (1.020 * 0.783); chk('p03 MU no tray', mu3b, 150.3, 0.06); chk('p03 diff no tray %', (151 - mu3b) / mu3b * 100, 0.5, 0.05)

# ---------- p04 (brute-force gamma, 1 mm samples)
ref_x, ref_d, Dmax = 10.0, 1.52, 2.00
ev = {8: 1.46, 9: 1.53, 10: 1.60, 11: 1.66, 12: 1.71}
def gam(dd):
    return {x: math.hypot((x - ref_x) / 2.0, (d - ref_d) / dd) for x, d in ev.items()}
G = gam(0.03 * Dmax); print('     p04 global gammas', {k: round(v, 3) for k, v in G.items()})
chk('p04 x=8', G[8], 1.414, 5e-4); chk('p04 x=9', G[9], 0.527, 5e-4); chk('p04 x=10', G[10], 1.333, 5e-4); chk('p04 x=11', G[11], 2.386, 5e-4); chk('p04 x=12', G[12], 3.321, 5e-4)
chk('p04 min global', min(G.values()), 0.527, 5e-4)
GL = gam(0.03 * ref_d); chk('p04 min local', min(GL.values()), 0.546, 5e-4)
chk('p04 dose diff alone %', (1.60 - 1.52) / 2.00 * 100, 4.0, 1e-9)
chk('p04 DTA mm', 10 - (8 + (1.52 - 1.46) / (1.53 - 1.46)), 1.14, 0.005)
chk('p04 pass rate', (150 - 7) / 150 * 100, 95.3, 0.05)

# ---------- p05
pl = [112.0, 98.5, 105.2, 87.3, 120.4]; me = [114.9, 101.2, 108.3, 89.8, 123.9]
d = [(m - p) / p * 100 for m, p in zip(me, pl)]; print('     p05 diffs', [round(x, 2) for x in d])
for got, want in zip(d, [2.59, 2.74, 2.95, 2.86, 2.91]): chk('p05 diff', got, want, 0.006)
chk('p05 mean', st.mean(d), 2.81, 0.005); chk('p05 sd (sample)', st.stdev(d), 0.15, 0.006)
dc = [(m / 1.019 - p) / p * 100 for m, p in zip(me, pl)]; print('     p05 corrected', [round(x, 2) for x in dc])
for got, want in zip(dc, [0.68, 0.83, 1.03, 0.95, 0.99]): chk('p05 corrected', got, want, 0.006)
chk('p05 corrected mean', st.mean(dc), 0.89, 0.005); chk('p05 corrected sd', st.stdev(dc), 0.14, 0.006)

# ---------- p06
chk('p06 FM1', 5 * 8 * 6, 240, 0); chk('p06 FM2', 3 * 9 * 7, 189, 0); chk('p06 FM3', 7 * 4 * 3, 84, 0)
chk('p06 FM1 new', 3 * 8 * 2, 48, 0); chk('p06 reduction %', (240 - 48) / 240 * 100, 80, 1e-9)

# ---------- p07
chk('p07 fraction dose', 2.0 * 1.15, 2.30, 1e-12); chk('p07 delivered', 6 * 2.3, 13.8, 1e-9); chk('p07 excess', 13.8 - 12.0, 1.8, 1e-9)
chk('p07 total', 13.8 + 19 * 2.0, 51.8, 1e-9); chk('p07 total %', 1.8 / 50 * 100, 3.6, 1e-9)
e10 = 6 * 2.3 * (2.3 + 10) / (2 + 10); e3 = 6 * 2.3 * (2.3 + 3) / (2 + 3)
chk('p07 EQD2 a/b10', e10, 14.145, 5e-4); chk('p07 excess 10', e10 - 12, 2.145, 5e-4)
chk('p07 EQD2 a/b3', e3, 14.628, 5e-4); chk('p07 excess 3', e3 - 12, 2.628, 5e-4)
chk('p07 remaining Gy', 50 - e3, 35.372, 5e-4); chk('p07 fractions', (50 - e3) / 2, 17.69, 0.005)
print('FAILURES: %d' % bad)
raise SystemExit(1 if bad else 0)
