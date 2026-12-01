# Independent re-computation (reviewer) of every numerical item of package c_machines.
# Run: py -3 tools/rv_c_machines.py   Prints each result; written without reference to the author's script.
import math
from math import log, log2, exp, sqrt, pi
me = 0.51099895; c = 2.99792458e8

def pc(T): return sqrt(T * T + 2 * T * me)
def hdr(s): print('\n== ' + s)

hdr('lesson numbers')
print('lambda 2856 MHz (cm):', c / 2856e6 * 100)
print('spacing lambda/3, lambda/2 (cm):', c / 2856e6 * 100 / 3, c / 2856e6 * 100 / 2)
for T, lab in ((0.025, '25 keV'), (6.0, '6 MeV')):
    g = 1 + T / me; print('beta at', lab, sqrt(1 - 1 / g / g))
print('gradient (MV/m):', (6 - 0.025) / 0.30)
print('Brho 6 MeV:', pc(6.0) * 1e6 / c, 'pc', pc(6.0), 'B for 0.1 m (T):', pc(6.0) * 1e6 / c / 0.1)
print('r at 6.12 MeV (cm):', 10 * pc(6.12) / pc(6.0), 'pc6.12', pc(6.12), 'T/pc', 6 / pc(6.0), '1-T/pc', 1 - 6 / pc(6.0))
print('arc 270 deg r=0.1 (m):', 0.75 * 2 * pi * 0.1)
print('ODI: invsq dmax', 1 - (101.5 / 103.5) ** 2, 'no dmax', 1 - (100 / 102) ** 2, 'field', 10 * 1.02)
print('mean energy fraction check: 1/3 of 6 =', 6 / 3)

hdr('mac-p02')
duty = 250 * 4e-6; print('duty', duty, 'Pmean RF W', 2e6 * duty)
print('peak beam MW', 0.090 * 6.0, 'mean W', 0.090 * 6.0e6 * duty, 'frac', 0.090 * 6 / 2.0)
print('mean I uA', 0.090 * duty * 1e6, 'Q nC', 0.090 * 4e-6 * 1e9, 'N', 0.090 * 4e-6 / 1.602176634e-19)
print('heat W', 0.8 * 0.090 * 6e6 * duty)

hdr('mac-017 / p04 lead')
n = log2(1 / 0.035); print('n', n, 'cm', n * 1.3, 'TVL 1.3 HVL', 1.3 * log2(10), '5%:', log2(20) * 1.3, '7 HVL', 7 * 1.3, 'trans 7 HVL', 0.5 ** 7)
s = 0.30; SSD = 100; d = 10
P = lambda SDD: s * (SSD + d - SDD) / SDD
print('P jaw', P(51), 'P tray', P(65), 'reduction', 1 - P(65) / P(51), 'aperture', 10 * 65 / 100)
print('lead 5% HVL1.2', log2(20) * 1.2, 'alloy', log2(20) * 1.2 * 11.35 / 9.4, 'ratio', 11.35 / 9.4)
print('lead 6 MV HVL 1.2-1.5 for 5%:', log2(20) * 1.2, log2(20) * 1.5, 'x1.207:', log2(20) * 1.2 * 1.207, log2(20) * 1.5 * 1.207)

hdr('mac-018 dose per pulse')
print('MU/pulse', 600 / 60 / 360, 'cGy', 600 / 60 / 360, 'x4 (2400 MU/min, same PRF)', 2400 / 60 / 360, '600/360', 600 / 360, '600/360/360', 600 / 360 / 360)

hdr('mac-019 TPR')
print('TPR', 1.2661 * 0.567 - 0.0595, 'no const', 1.2661 * 0.567, 'plus', 1.2661 * 0.567 + 0.0595)

hdr('mac-p03 sliding window')
rate = 400 / 60; v = 2.0; G = 1.0; dlg = 0.15; tr = 0.016; L = 15.0
te = (G + dlg) / v; MUg = rate * te; Tt = (L + G) / v; MUt = rate * Tt
cover = Tt - te; MUc = rate * cover; MUtr = tr * MUc
print('t_exposed', te, 'MU gap', MUg, 'T sweep', Tt, 'MU total', MUt, 'covered time', cover, 'MU covered', MUc, 'MU trans', MUtr, 'pct of gap', MUtr / MUg * 100)
print('1 mm error', 0.1 / 1.15 * 100, 'no DLG short by', (dlg / 1.15) * 100)
# alternative: transmission through total beam (whole sweep)
print('trans over whole delivery', tr * MUt, tr * MUt / MUg * 100)

hdr('cobalt')
lam = log(2) / 5.27
print('per month %', (1 - exp(-lam / 12)) * 100, 'per year %', (1 - exp(-lam)) * 100)
print('0.1%/month half-life (y):', log(2) / (-log(1 - 0.001)) / 12, '5%/month half-life (months):', log(2) / (-log(0.95)))
print('decay 3 y', exp(-lam * 3), 1.30 * exp(-lam * 3), '1 y:', 1.30 * exp(-lam), '6 y:', 1.30 * exp(-lam * 6), 'half', 1.30 / 2)
D = exp(-lam * 2.4); r = 1.45 * D
print('p05 decay', D, 'rate dmax', r, 'rate 5cm', r * 0.8, 'time', 2 / (r * 0.8), 'timer', 2 / (r * 0.8) - 0.010, 'timer s', (2 / (r * 0.8) - 0.010) * 60)
t0 = 2 / (1.45 * 0.8); print('uncorrected time', t0, 'dose delivered', t0 * r * 0.8, 'underdose %', (1 - t0 * r * 0.8 / 2) * 100)
print('5000 Ci TBq', 5000 * 0.037, '10000 Ci', 10000 * 0.037, '200 TBq Ci', 200 / 0.037)
print('Co-60 mean E', (1.173 + 1.332) / 2)

hdr('tomotherapy')
pitch = 0.287; fw = 2.5
print('mcq29 mm/s', pitch * fw / 20 * 10, 'per rot mm', pitch * fw * 10)
trav = 12 + fw; nrot = trav / (pitch * fw)
print('p06 travel', trav, 'rot', nrot, 'time s', nrot * 16, 'min', nrot * 16 / 60, 'speed mm/s', pitch * fw / 16 * 10)
print('pitch .43 time s', trav / (0.43 * fw) * 16, 'min', trav / (0.43 * fw) * 16 / 60)
print('leaf width 64 leaves at 40 cm field', 40 / 64)

hdr('IORT')
for E in (4, 6, 9, 12): print(E, 'R90 E/4', E / 4, 'R80 E/3', E / 3, 'Rp E/2', E / 2, 'lead mm E/2', E / 2)
print('dose per pulse example conv 6 Gy/min? 1000MU/min @ 360 Hz cGy', 1000 / 60 / 360, ' IORT 10 Gy/min @ 100 Hz cGy', 1000 / 60 / 100)

hdr('FFF dose rate factors')
print('6FFF 1400/600', 1400 / 600, '10FFF 2400/600', 2400 / 600, 'Versa 2000/600', 2000 / 600, '2400/500', 2400 / 500)

hdr('Boron')
print('B-10 thermal xs 3840 b; E alpha+Li 2.31 MeV (94%) / 2.79 MeV (6%)')
