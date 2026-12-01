"""Independent recomputation of every number in package c_radbio (bank/q_c_radbio.json and src/content/c_radbio.js).
Run: py -3 tools/rv_c_radbio.py   (prints each quantity; nothing is read from the package files)."""
from math import exp, log, log10, sqrt, erf

def Phi(t): return 0.5 * (1 + erf(t / sqrt(2)))
def S(a, b, d): return exp(-(a * d + b * d * d))
def bed(D, d, ab): return D * (1 + d / ab)
def eqd2(D, d, ab): return D * (d + ab) / (2 + ab)
def p(name, *v): print(f'{name:<44}', *[f'{x:.6g}' if isinstance(x, float) else x for x in v])

print('--- lessons, cellradbio')
p('temperature rise 4 Gy in water (K)', 4 / 4186.0)
s2 = S(0.30, 0.030, 2); p('S(2) a=.30 b=.030', s2); p('S2^30, decades', s2 ** 30, -log10(s2 ** 30))
p('DSB at 2 Gy for 20-40 per Gy', 2 * 20, 2 * 40)
p('Tpot 0.8*10/0.2 h', 0.8 * 10 / 0.2)
p('1 Gy/h in Gy/min', 1 / 60)
p('OH diffusion length, D=2e-9 m2/s, 1 ns and 1 us (nm)', sqrt(6 * 2e-9 * 1e-9) * 1e9, sqrt(6 * 2e-9 * 1e-6) * 1e9)

print('--- lessons, fractionation')
p('BED 60/30 ab3', bed(60, 2, 3)); p('BED 60/20 ab3, EQD2', bed(60, 3, 3), eqd2(60, 3, 3))
p('BED 60/20 ab10, EQD2', bed(60, 3, 10), eqd2(60, 3, 10))
mu = 1e9 * s2 ** 30; p('TCP N=1e9 60 Gy: mu, TCP', mu, exp(-mu))
t = (22 - 30) / (0.3 * 30); p('LKB t, NTCP', t, Phi(t))
p('HDR 4x7 EQD2_10', eqd2(28, 7, 10))
p('gap 0.9*7 BED, EQD2, fractions', 0.9 * 7, 0.9 * 7 / 1.2, 0.9 * 7 / 2.4)

print('--- lessons, radiationrisk')
p('10 mSv * 0.05', 0.010 * 0.05, 1 / (0.010 * 0.05))
p('worker 14+18+22+9, remaining', 14 + 18 + 22 + 9, 100 - 63)
p('nurse 30uSv/h@1m, 0.5m 1h, x6 (mSv), risk', 30 * 4 * 1, 30 * 4 * 6 / 1000, 30 * 4 * 6e-6 * 0.05, 1 / (30 * 4 * 6e-6 * 0.05))
p('heritable/cancer 5/0.2', 5 / 0.2)

print('--- MCQ')
p('rbi-004 S(4), no beta, beta*D', S(.3, .03, 4), exp(-1.2), exp(-(1.2 + .03 * 4)))
p('rbi-008 D0 ln10, ln2, 3 D0 factor', 1.5 * log(10), 1.5 * log(2), exp(3))
p('rbi-011 Tpot, no lambda, 0.8*10, /(1-LI)', 0.8 * 10 / 0.2, 10 / 0.2, 0.8 * 10, 0.8 * 10 / 0.8)
d = 40 / 15; p('rbi-014 BED3, EQD2_3, EQD2_10', bed(40, d, 3), eqd2(40, d, 3), eqd2(40, d, 10))
p('rbi-016 TCP, 1-mu, exp(-1/mu)', exp(-0.3), 1 - 0.3, exp(-1 / 0.3))
p('rbi-022 A10 B10 A3 B3', bed(55, 2.75, 10), bed(60, 2, 10), bed(55, 2.75, 3), bed(60, 2, 3))
E = .12 * 20 + .12 * 10 + .04 * 2 + .12 * 8
p('rbi-025 E, sum, mean, no remainder', E, 40.0, 10.0, E - .12 * 8)
p('rbi-030 risk, 1 in', .01 * .05, 1 / (.01 * .05))
p('rbi-032 remaining, leaving oldest out', 100 - 63, 100 - (18 + 22 + 9))

print('--- rbi-p01')
a, b = 0.25, 0.025
s = S(a, b, 2); s30 = s ** 30
D = (-a + sqrt(a * a + 4 * b * log(100))) / (2 * b)
p('ab, S2, S30, decades', a / b, s, s30, -log10(s30))
p('D(0.01), check S', D, S(a, b, D))
p('Gy per decade fractionated, single', 60 / -log10(s30), D / 2)

print('--- rbi-p02')
sa = S(.3, .03, 2); sh = S(.3, .03, 2 / 2.8)
tot = .85 * sa ** 30 + .15 * sh ** 30
p('Sa, Sh', sa, sh); p('Sa^30, Sh^30, total', sa ** 30, sh ** 30, tot)
p('hypoxic share of survivors', .15 * sh ** 30 / tot)
mix = .85 * sa + .15 * sh
p('mix S1, S1^30, ratio', mix, mix ** 30, tot / mix ** 30)
p('decades no reox, fully oxic', -log10(tot), -log10(sa ** 30))

print('--- rbi-p03')
tp = 0.8 * 12 / 0.25
p('Tpot h, d', tp, tp / 24); p('phi', 1 - tp / 192)
K = log(2) / (0.3 * tp / 24); p('K BED/day, EQD2/day (ab10)', K, K / 1.2)

print('--- rbi-p04')
for n, (DD, nf) in zip('ABC', [(50, 25), (40, 15), (26, 5)]):
    dd = DD / nf
    p(n + ' BED3 EQD2_3 BED10 EQD2_10', bed(DD, dd, 3), eqd2(DD, dd, 3), bed(DD, dd, 10), eqd2(DD, dd, 10))

print('--- rbi-p05')
dl = bed(24, 2, 3); pl = bed(66, 2, 3); per = bed(2.5, 2.5, 3)
p('delivered, planned, remaining, per fr, n', dl, pl, pl - dl, per, (pl - dl) / per)
p('total D, BED3, BED10 new, BED10 orig, fall %', 24 + 37.5, dl + 15 * per, bed(24, 2, 10) + bed(37.5, 2.5, 10), bed(66, 2, 10),
  100 * (1 - (bed(24, 2, 10) + bed(37.5, 2.5, 10)) / bed(66, 2, 10)))

print('--- rbi-p06')
p('BED lost, EQD2, fractions, 3 fr BED', .9 * 7, .9 * 7 / 1.2, .9 * 7 / 2.4, 3 * 2.4)

print('--- rbi-p07')
s30 = sa ** 30; s35 = sa ** 35
p('S30, mu, TCP', s30, 1e9 * s30, exp(-1e9 * s30))
p('S35, mu, TCP', s35, 1e9 * s35, exp(-1e9 * s35))
p('N50', log(2) / s30); p('dose ratio', 70 / 60)

print('--- rbi-p08')
p('EBRT EQD2_10, EQD2_3', eqd2(45, 1.8, 10), eqd2(45, 1.8, 3))
p('HDR EQD2_10, rectum EQD2_3', eqd2(28, 7, 10), eqd2(16.8, 4.2, 3))
p('totals, margin', eqd2(45, 1.8, 10) + eqd2(28, 7, 10), eqd2(45, 1.8, 3) + eqd2(16.8, 4.2, 3), 70 - (eqd2(45, 1.8, 3) + eqd2(16.8, 4.2, 3)))

print('--- rbi-p09')
t = (22 - 30) / 9; p('(a) t, NTCP', t, Phi(t))
de = sqrt(.5 * 1600 + .5 * 100); t2 = (de - 30) / 9; p('(b) Deff, t, NTCP', de, t2, Phi(t2))
t3 = (25 - 30) / 9; p('(c) t, NTCP, ratio', t3, Phi(t3), Phi(t2) / Phi(t3))

print('--- rbi-p10')
f = 50 * .8; p('dose, shielded, risk, 1 in', f, f * .6, f * .6e-3 * .06, 1 / (f * .6e-3 * .06))

print('--- rbi-p11')
r = 30 * 4; p('rate, per patient, annual uSv, % of 1 mSv', r, r * 1, r * 6, r * 6 / 10)
p('patients within 1 mSv, dose for 8', 1000 / r, 8 * r)
p('risk, 1 in', r * 6e-6 * .05, 1 / (r * 6e-6 * .05))
