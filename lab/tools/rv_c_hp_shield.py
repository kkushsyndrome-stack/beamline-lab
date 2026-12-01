"""Independent recomputation of every number in package c_hp_shield (review, 1 December 2026).
Run: py -3 tools/rv_c_hp_shield.py   It reads nothing and writes nothing; it prints each check and FAIL on a mismatch."""
from math import log, log2, log10, exp, atan, pi, sqrt

bad = 0
def chk(name, got, want, rel=0.01):
    global bad
    ok = abs(got - want) <= rel * abs(want)
    if not ok:
        bad += 1
    print(('ok   ' if ok else 'FAIL ') + f'{name}: {got:.6g} (text {want:g})')

KP = lambda E: 0.412 * E ** (1.265 - 0.0954 * log(E))   # Katz-Penfold range, g/cm2
MeV = 1.602e-13

# ---- lessons, hpshieldcalc
chk('Cs-137 37 GBq at 2 m', 37000 * 0.077 / 4, 712)
g = 0.851 * 0.6617 * MeV * 0.00293 / (4 * pi) * 1e6 * 3600 * 1e6   # uGy m2 / (MBq h)
chk('Gamma Cs-137 from 662 keV line', g, 0.076, 0.02)
chk('HVL mu=0.5', log(2) / 0.5, 1.39); chk('TVL mu=0.5', log(10) / 0.5, 4.61)
chk('TVL/HVL', log(10) / log(2), 3.32); chk('mfp/HVL', 1 / log(2), 1.44)
chk('e^-5 %', 100 * exp(-5), 0.67)
chk('3 TVL lead 6 MV', 3 * 5.7, 17.1)
th1 = 2 * atan(0.5 / 1); chk('theta d=1', th1, 0.927)
chk('line d=1', 0.31 * 2000 * th1 / 1, 575); chk('point d=1', 0.31 * 2000, 620)
th2 = 2 * atan(0.5 / 0.25); chk('theta d=0.25', th2, 2.214)
chk('line d=0.25', 0.31 * 2000 * th2 / 0.25, 5490); chk('point d=0.25', 0.31 * 2000 / 0.0625, 9920)
chk('point/line d=0.25', 9920 / (0.31 * 2000 * th2 / 0.25), 1.8, 0.02)
chk('disc S=100 R=d=1 Co-60', pi * 0.31 * 100 * log(2), 67.5)
chk('KP P-32', KP(1.71), 0.790); chk('perspex P-32 cm', KP(1.71) / 1.19, 0.66)
for E in (1.0, 1.5, 1.71, 2.27, 2.5):
    print(f'     0.5 Emax / KP at {E} MeV = {0.5 * E / KP(E):.3f}')
chk('KP C-14 0.156 MeV mm perspex', 10 * KP(0.156) / 1.19, 0.24, 0.05)
chk('Y lead P-32 %', 100 * 3.5e-4 * 82 * 1.71, 4.9); chk('Y perspex %', 100 * 3.5e-4 * 6 * 1.71, 0.36)
chk('100 n/cm2/s x 400 pSv cm2 uSv/h', 100 * 400 * 3600 / 1e6, 144)
phi = 2e6 / (4 * pi * 100 ** 2); chk('phi 1 m', phi, 15.9); chk('H 1 m', phi * 400 * 3600 / 1e6, 22.9)
chk('water thickness', log(22.9 / 2.5) / 0.10, 22, 0.02)
chk('saturation 1,2,3 T', 1 - 0.5, 0.5); chk('2T', 1 - 0.25, 0.75); chk('3T', 1 - 0.125, 0.875)
chk('stay time h', 0.3e3 / 120, 2.5)
chk('lead 1 cm kg/m2', 0.01 * 11350, 113.5); chk('lead 5 cm', 0.05 * 11350, 570, 0.01)

# ---- bank, hpshieldcalc
chk('hsh-007', 0.31 * 5000 / 4, 388, 0.002); chk('hsh-007 d', 0.31 * 5000 / 2, 775); chk('hsh-007 d3', 0.31 * 5000 / 8, 194, 0.002)
chk('hsh-008', log2(240) * 1.2, 9.5); chk('hsh-008 log10', log10(240) * 1.2, 2.9, 0.02); chk('hsh-008 ln', log(240) * 1.2, 6.6); chk('nHVL', log2(240), 7.9)
chk('hsh-009', KP(1.71) / 1.19, 0.66); chk('hsh-009 x rho', KP(1.71) * 1.19, 0.94)
chk('hsh-010 mean life/T', 1 / log(2), 1.44); chk('1-e^-1', 1 - exp(-1), 0.632)
A = 0.077 * 40000 / 1.5 ** 2
chk('p01 a', A, 1369); chk('p01 b min', 60 * 1000 / A, 43.8); chk('p01 F', A / 7.5, 182.5)
chk('p01 n', log2(A / 7.5), 7.51); chk('p01 x', log2(A / 7.5) * 0.65, 4.88)
chk('p01 TVL route', log10(A / 7.5) * 0.65 * log(10) / log(2), 4.88); chk('p01 TVL', 0.65 * 3.32, 2.16)
chk('p01 d', 0.049 * 11350, 556)
chk('p02 ratio a', th1, 0.93, 0.01)
P = 1e9 * 0.695 * MeV; chk('p03 a W', P, 1.11e-4)
chk('p03 b uW', 1e6 * P * 3.5e-4 * 82 * 1.71, 5.5, 0.01); chk('p03 c uW', 1e6 * P * 3.5e-4 * 6 * 1.71, 0.40, 0.01)
chk('p03 ratio', 82 / 6, 13.7, 0.01); chk('p03 E^x', 1.71 ** (1.265 - 0.0954 * log(1.71)), 1.918, 0.001)
chk('p04 area', 4 * pi * 100 ** 2, 1.257e5, 0.001); chk('p04 pSv/s', phi * 400, 6366, 0.001)
chk('p04 ratio', phi * 400 * 3600e-6 / 2.5, 9.17, 0.005); chk('p04 x', log(phi * 400 * 3600e-6 / 2.5) / 0.1, 22.2, 0.01)

# ---- hpsourcecontrol
chk('vent one-off', 2 * exp(-3), 0.10, 0.01); chk('hsh-017 e^-1', 2 * exp(-1), 0.74, 0.01); chk('2/6', 2 / 6, 0.33, 0.02)
chk('HEPA two', 1 / 0.0003 ** 2, 1.1e7, 0.02); chk('HEPA one', 1 / 0.0003, 3.3e3, 0.02); chk('sum of DFs', 2 / 0.0003, 6.7e3, 0.01)
chk('DAC-h', 6 * 5 / 10, 3); chk('ALI %', 100 * 3 / 2000, 0.15)
chk('p05 Q', 90 * 8 / 60, 12); chk('p05 C', 0.6 / 12 * 1000, 50); chk('p05 DAC', 50 / 20, 2.5)
chk('p05 c', 2.5 * 4 / 2000 * 100, 0.5); chk('p05 e min', log(2.5) / 8 * 60, 6.9, 0.01)
for k, M in ((0.92, 12.5), (0.98, 50), (0.995, 200), (0.90, 10), (0.97, 33.3)):
    chk(f'M k={k}', 1 / (1 - k), M, 0.002)
chk('p06 counts', 80 * (1 / 0.03) / (1 / 0.10), 267, 0.002)

# ---- hpnonionizing
hc = 1239.84
for lam, E in ((300, 4.13), (532, 2.33), (100, 12.4), (308, 4.0), (1240, 1.0), (1.24, 1000), (0.0124, 1e5)):
    chk(f'E {lam} nm', hc / lam, E, 0.01)
chk('SAR 20/70', 20 / 70, 0.29, 0.02); chk('retina gain', (7e-3 / 10e-6) ** 2, 4.9e5)
chk('MPE 0.25 s', 18 * 0.25 ** 0.75 / 0.25, 25, 0.02)
D = sqrt(4 * 0.5 / (pi * 25)); chk('NOHD D', D, 0.160); chk('NOHD', (D - 0.002) / 0.001, 158)
E0 = 4 * 0.5 / (pi * 0.002 ** 2); chk('E0', E0, 1.59e5); chk('OD beam', log10(E0 / 25), 3.80, 0.002)
E7 = 0.5 / (pi * 0.0035 ** 2); chk('E over 7 mm', E7, 1.3e4, 0.01); chk('OD 7 mm', log10(E7 / 25), 2.7, 0.01)
chk('hsh-028', log10(6400 / 25), 2.41, 0.002); chk('ln 256', log(256), 5.5, 0.01)
chk('UV 0.05', 30 / 0.05, 600); chk('UV 0.5', 30 / 0.5, 60); chk('IR 1/d2', 4 / 4, 1)
chk('hsh-027', 40 ** 2 / 377, 4.24, 0.002); chk('E/377', 40 / 377, 0.11, 0.05); chk('peak', (40 * sqrt(2)) ** 2 / 377, 8.5, 0.01)
chk('61 V/m', 61 ** 2 / 377, 9.9); chk('27.7 V/m', 27.7 ** 2 / 377, 2.04)
chk('r public', sqrt(300 / (4 * pi * 2)), 3.45); chk('r occ', sqrt(300 / (4 * pi * 10)), 1.55)
chk('ratio', sqrt(5), 2.24); chk('r duty', sqrt(150 / (4 * pi * 2)), 2.44); chk('E at r', sqrt(2 * 377), 27.5)
chk('lambda 100 MHz', 3e8 / 100e6, 3)
print('FAILURES:', bad)
