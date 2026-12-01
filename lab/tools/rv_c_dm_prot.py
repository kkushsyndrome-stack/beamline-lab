"""Independent re-derivation (review) of every number in package c_dm_prot. Run: py -3 tools/rv_c_dm_prot.py
Does not touch the bank or the content files."""
import math

def ax(B, a, b, g):
    return 1 / (a * g) * math.log((B ** (-g) + b / a) / (1 + b / a))

def aB(x, a, b, g):
    return ((1 + b / a) * math.exp(a * g * x) - b / a) ** (-1 / g)

PB = (2.264, 12.67, 0.560)   # NCRP 147 Table B.1, lead, Rad Room (chest bucky)
def hl(n): print('==', n)

hl('lesson inverse square')
print(0.28 / 9)
hl('MCQ 007, 008')
print(4.5 / 2.5 ** 2, 0.02 / 0.2 * 16 / 20, 0.02 * 16 / 20, 0.02 * 0.2 * 16 / 20, 0.02 / 0.2 * 4 / 20)
hl('MCQ 009'); print(0.6 * 550 + 0.4 * 1100, 0.2 * 550 + 0.8 * 1100)
hl('p01')
B = 0.02 * 3.2 ** 2 / (2.3 * 120); print('B', B)
x = ax(B, *PB); print('x total', x, 'net', x - 0.85)
print('B(1.58)', aB(1.58, *PB), 'B(1.58+0.85)', aB(2.43, *PB), 'N max', 0.02 * 3.2 ** 2 / (2.3 * aB(2.43, *PB)))
print('B^-g', B ** -0.56, 'prefactor', 1 / (2.264 * 0.56))
print('Nmax without preshield (1.58 only)', 0.02 * 3.2 ** 2 / (2.3 * aB(1.58, *PB)))
print('0.79 + 0.85 =', 0.79 + 0.85, 'B', aB(1.64, *PB), 'N', 0.02 * 3.2 ** 2 / (2.3 * aB(1.64, *PB)), '; 0.79 alone, total', aB(0.79, *PB))
print('report example check x(B=1.25e-3 @100 kV)')
hl('p02')
Kb = 1.2 * 3e-4 * 770; Kh = 9e-5 * 1680
print(Kb, Kh, 100 * Kb + 20 * Kh, (100 * Kb + 20 * Kh) / 16)
Kw = (100 * Kb + 20 * Kh) / 16
print('B req', 0.02 / Kw, 'TVL', math.log10(Kw / 0.02))
for Bb in (2.0e-3, 3.0e-3):
    print('Bb', Bb, 'behind', Kw * Bb, 'factor', 0.02 / (Kw * Bb))
hl('lesson CT example')
Kb = 1.2 * 3e-4 * 550 * 1.4; Kh = 9e-5 * 1200 * 1.4
Kw = (150 * Kb + 30 * Kh) / 9; print(Kb, Kh, Kw, 0.02 / Kw, math.log10(Kw / 0.02))
hl('p03')
unsh = 110 / 9; Bm = 0.35 / unsh; print(unsh, Bm)
per = 0.034 / 9 * Bm; print(per, 0.08 / per, 120 * per, 120 * per / 0.08)
print('direct', 0.08 * 9 / (0.034 * Bm))
hl('staff')
m, tau = 3000, 200e-6; print(m / (1 - m * tau), m * (1 + m * tau), 3000 / 0.6)
print(0.5 * (0.8 / 1.6) ** 2, 0.15 * 5, sum([14, 18, 22, 9, 12]) / 5)
hl('p11'); E = 0.5 * 0.18 + 0.025 * 3.2; print(E, 4 * E, 12.8 / (4 * E))
hl('p12'); h = 300 * 12 / 60; print(h, 0.45 * h, 0.45 * h * 0.1, 0.9 * h, 0.9 * h * 0.04, 2.7 / 20)
hl('clinical')
print(740 * 2 ** (-3 / 6.01), 740 * math.exp(-3 / 6.01), 740 - 740 * 2 ** (-3 / 6.01), 2 ** (-3 / 6.01))
print(70 * 370 / 1000, 5 * 370 / 1000, 370 / 70, 70 / 370, 70 / 5)
print('lesson contrast', 60 * 350 / 1000, 60 / 4, 4 * 350 / 1000)
print('F18 75 min', 2 ** (-75 / 110), 2 ** (-75 / 109.8), 'F18 2 h', 2 ** (-120 / 109.8))
f = 2 ** (-75 / 109.8); print('p21 f', f, 450 * f, 450 * f / 5, 240 / (450 * f / 5), 240 * 0.019, 450 * f - 240)
print('2h after 09:15', 2 ** (-120 / 109.8))
print('Tc 3h lesson 71%', 2 ** (-3 / 6.01), 'x740', 740 * 2 ** (-3 / 6.01))
hl('review additions')
print('contamination A_s', (120 - 6) / (0.20 * 15))
print('HVL, TVL lead chest-bucky', math.log(2) / 2.264, math.log(10) / 2.264, 'initial slope', 2.264 + 12.67)
print('p21 check: 08:00 volume', 240 / 90, 'delivers', 240 / 90 * 56.0558, 'fraction', 240 / 90 * 56.0558 / 240)
print('p02 with B=3e-3: behind', 1.9215 * 3e-3, 'factor', 0.02 / (1.9215 * 3e-3))
print('MCQ 009 distractors', 550 * 1.6, 0.2 * 550 + 0.8 * 1100)
print('Poisson 100 -> %', 100 ** -0.5 * 100, '400 ->', 400 ** -0.5 * 100)
