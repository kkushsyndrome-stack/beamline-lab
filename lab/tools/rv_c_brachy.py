"""Independent review arithmetic for package c_brachy (bank/q_c_brachy.json and src/content/c_brachy.js).
Recomputes every numerical MCQ, worked problem and lesson example from the data given in the stem.
Run from the lab folder:  py -3 tools/rv_c_brachy.py
"""
import math

T_IR, T_I, T_PD = 73.83, 59.4, 17.0
LN2 = math.log(2)
# g_L fit 2 for the mHDR-v2 (CLRP 2008, notes published_beam_data.md 5.3), r in cm
A = [9.9261E-01, 7.8168E-03, -2.1387E-04, -2.2267E-04, 1.4463E-05, -2.8518E-07]
def g(r): return sum(c * r ** i for i, c in enumerate(A))
def dec(s, d, t=T_IR): return s * 0.5 ** (d / t)

def p(label, v, fmt='{:.4f}'): print(f'{label:<48s}', fmt.format(v))

print('--- radial dose function (fit 2)')
for r in (0.5, 1, 2, 2.236, 3, 4, 5, 6, 8, 10):
    p(f'g({r})', g(r))
print('min/max g on 1..5 cm', min(g(1 + i / 100) for i in range(401)), max(g(1 + i / 100) for i in range(401)))

print('--- MCQ')
p('bra-002 daily loss %', 100 * (1 - 0.5 ** (1 / T_IR)))
p('bra-002 fraction left at 90 d / 120 d / 150 d', dec(1, 90)); p('', dec(1, 120)); p('', dec(1, 150))
p('bra-005 key', dec(40800, 29), '{:.1f}')
p('bra-005 e^-t/T', 40800 * math.exp(-29 / T_IR), '{:.1f}')
p('bra-005 linear', 40800 * (1 - 0.5 * 29 / T_IR), '{:.1f}')
p('bra-005 T in weeks', 40800 * 0.5 ** (29 / (7 * T_IR)), '{:.1f}')
p('bra-005 29 weeks', dec(40800, 29 * 7), '{:.1f}')
B = 0.02 / 0.90
p('bra-019 TVL', 15 * math.log10(1 / B)); p('bra-019 HVL', 15 * math.log2(1 / B)); p('bra-019 ln', 15 * math.log(1 / B))
d20 = 38.0 * (1 / 0.5) ** 2 * 90 / 3600
p('bra-020 key mSv', d20); p('no r', 38 * 90 / 3600); p('factor 2', 38 * 2 * 90 / 3600); p('180 s', 38 * 4 * 180 / 3600)
p('bra-026', 0.943 / 100)
p('bra-028 EQD2', 30 * (6 + 10) / 12); p('late', 30 * (6 + 3) / 5)
p('bra-031 r for 12 Gy/h, 40800 U (cm)', math.sqrt(40800 * 1.109 / 1200))
p('bra-031 Gy/min at 1 cm', 40800 * 1.109 / 100 / 60)
p('bra-032 exact %', 100 * ((2.0 / 1.9) ** 2 - 1))
tau = T_I * 24 / LN2
p('bra-035 tau h', tau); p('rate cGy/h', 14500 / tau); p('half-life', 14500 / (T_I * 24)); p('half tau', 14500 / (tau / 2)); p('2 tau', 14500 / (2 * tau))
p('bra-042', 2 ** (14 / T_I)); p('e', math.exp(14 / T_I)); p('1+t/2T', 1 + 14 / (2 * T_I)); p('1+t/T', 1 + 14 / T_I); p('1+ln2 t/T', 1 + LN2 * 14 / T_I)

print('--- worked problems')
s56 = dec(40800, 56); p('p01 a', s56, '{:.1f}'); p('p01 frac', s56 / 40800)
p('p01 c days', T_IR * math.log2(40800 / 15000))
ptp = (273.15 + 23.4) / (273.15 + 22.0) * 101.325 / 100.2
sk = 39.46 * 1038.4 * ptp * 1.002
p('p02 PTP', ptp, '{:.5f}'); p('p02 SK', sk, '{:.1f}')
cert = dec(44600, 12); p('p02 cert decayed', cert, '{:.1f}'); p('p02 diff %', 100 * (sk - cert) / cert)
p('p02 rate cGy/h', sk * 1.109, '{:.1f}'); p('cGy/s', sk * 1.109 / 3600)
p('p03 MBq', 40800 / 0.111, '{:.0f}'); p('Ci', 40800 / 0.111 / 1000 / 37); p('3 m', 40.8 / 9)
f = 0.5 ** (3 / T_IR); p('p04 factor', f); p('1/f', 1 / f); p('per day %', 100 * (1 / 0.5 ** (1 / T_IR) - 1))
Bp = 0.02 * 3.2 ** 2 / (40.8 * 2.5 * 0.25); n = math.log10(1 / Bp)
p('p05 B', Bp, '{:.5f}'); p('n', n); p('t cm', 15 * n)
B20 = 10 ** (-20 / 15); wk = 40.8 * 2.5 / 3.2 ** 2 * B20 * 0.25
p('p05 B20', B20); p('week', wk); p('ratio', wk / 0.02); p('year', wk * 50)
ph1 = 36.5 * 20 / 3600 / 1.5 ** 2; ph2 = 36.5 * 45 / 3600 / 0.4 ** 2
p('p06 ph1', ph1); p('ph2', ph2); p('total', 2 * ph1 + ph2); p('% of 20', 100 * (2 * ph1 + ph2) / 20)
r7 = 38500 * 1.109 * g(2.0) / 4; p('p07 g(2) from fit', g(2.0))
r7 = 38500 * 1.109 * 1.0058 / 4; p('p07 rate cGy/h', r7, '{:.2f}')
t7 = 700 / r7; p('t h', t7, '{:.5f}'); p('t s', t7 * 3600, '{:.1f}')
r7b = r7 * 1.02; t7b = 700 / r7b; p('2% high rate', r7b, '{:.2f}'); p('t s', t7b * 3600, '{:.1f}'); p('t h', t7b, '{:.5f}')
p('true dose Gy', r7 / 100 * t7b); p('err %', 100 * (r7 * t7b / 700 - 1))
eq = lambda n_, d, ab: n_ * d * (d + ab) / (2 + ab)
p('p08 ebrt10', eq(25, 1.8, 10)); p('hdr10', eq(4, 7, 10)); p('sum', eq(25, 1.8, 10) + eq(4, 7, 10))
p('p08 ebrt3', eq(25, 1.8, 3)); p('hdr3', eq(4, 4.2, 3)); p('sum', eq(25, 1.8, 3) + eq(4, 4.2, 3))
ro = math.sqrt(5); p('p09 r outer', ro)
p('g(2.236) fit', g(ro)); p('g(2) fit', g(2))
do = 36200 * 1.109 * 1.0069 * 12 / 3600 / 5; dc = 36200 * 1.109 * 1.0058 * 18 / 3600 / 4
p('p09 outer cGy', do); p('centre', dc); p('total', 2 * do + dc); p('diff %', 100 * (106.2 - (2 * do + dc)) / (2 * do + dc))
# check of anisotropy at the outer dwells: angle from the source axis
p('p09 polar angle outer (deg)', math.degrees(math.atan2(2, 1)))
c = math.sqrt(4 + 100 + 25 + 4); p('p10 k1', c); p('k2', 2 * c); p('share', 100 / 133)
p('p11 tau', tau); p('Dinf Gy', 7.05 * tau / 100); p('30 d %', 100 * (1 - 0.5 ** (30 / T_I))); p('90 d %', 100 * (1 - 0.5 ** (90 / T_I)))
p('90% days', tau * math.log(10) / 24)
s12 = 0.527 * 0.5 ** (6 / T_I); p('p12 cert now', s12); p('diff %', 100 * (0.497 - s12) / s12); p('total', 88 * s12); p('meas total', 88 * 0.497)
d13 = 2.0 * tau / 1000; p('p13 full mSv', d13); p('x0.25', d13 * 0.25); p('0.5 m', d13); p('% of 5', 100 * d13 * 0.25 / 5)

print('--- lesson numbers')
p('Pd tau d', T_PD / LN2); p('Pd 90% d', T_PD / LN2 * math.log(10))
p('Ir 370 GBq -> U', 370e3 * 0.111, '{:.0f}')
p('I-125 HVL fraction 1 cm water at 28 keV (mu=0.43/cm)', 1 - math.exp(-0.43))
p('linac 6 Gy/min vs 40.8 mGy/h', 360 / 0.0408)
p('linac 1 Gy/min vs 40.8 mGy/h', 60 / 0.0408)
for mm, r in ((2, 1), (2, 2), (3, 2)):
    p(f'{mm} mm shift at {r} cm, exact %', 100 * ((r / (r - mm / 10)) ** 2 - 1))
p('I-125 seeds total U 70x0.4 / 120x0.7', 70 * 0.4); p('', 120 * 0.7)
p('Ir-192 A/D, 370 GBq / 80 GBq', 370 / 80)
