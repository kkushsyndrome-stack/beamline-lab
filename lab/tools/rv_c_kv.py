"""Independent review recomputation for package c_kv (bank/q_c_kv.json, src/content/c_kv.js).
Run from the lab folder: py -3 tools/rv_c_kv.py
Every number is recomputed from the data given in the question or lesson text, with units."""
import math


def show(label, v, unit=''):
    print(f'{label:62s} {v:.5g} {unit}')


def ktp(T, P, T0=20.0, P0=101.325):
    return (273.15 + T) / (273.15 + T0) * (P0 / P)


def loglin(t1, r1, t2, r2, target):
    return t1 + (t2 - t1) * math.log(r1 / target) / math.log(r1 / r2)


print('--- lesson kvunits')
show('efficiency 74 x 100 kV', 1e-9 * 74 * 100e3 * 100, '%')
show('x-ray power 100 kV 10 mA', 1e-9 * 74 * 100e3 * 100e3 * 0.010, 'W')
show('effective spot 6 mm sin30', 6 * math.sin(math.radians(30)), 'mm')
show('penumbra 3 mm x (30-25)/25', 3 * (30 - 25) / 25, 'mm')
show('V^2 100->120', (120 / 100) ** 2)
show('mu_eff ln2/2.08', math.log(2) / 2.08, '/mm')
n = math.log(2.08 / 1.08) / math.log(100 / 70)
show('HVL exponent from vendor HVLs 70->100 kV (Sheu2015)', n)
show('HVL exponent from vendor HVLs 50->70 kV', math.log(1.08 / 0.51) / math.log(70 / 50))
show('HVL rise for kV 100->102 (n)', (1.02 ** n - 1) * 100, '%')
show('kV rise needed for HVL +10.6 %', (1.106 ** (1 / n) - 1) * 100, '%')

print('--- lesson kvdosimetry')
show('HC 2.08/2.75', 2.08 / 2.75)
k = ktp(21.0, 100.5)
show('kTP 21.0 C 100.5 kPa', k)
M = 12.00 * k
show('corrected reading', M, 'nC')
D = M * 46.0 * 1.001 * 1.019 * 1.135
show('D_w per 10 s', D, 'mGy'); show('rate', D * 6 / 1000, 'Gy/min')

m_air = 0.6e-6 * 1.205  # kg of air in 0.6 cm3
show('N_K estimate W/e / m_air (33.97 J/C)', 33.97 / m_air / 1e6, 'mGy/nC')
show('cross-calibration N_K,field 46.0 x 10.00/9.80', 46.0 * 10.00 / 9.80, 'mGy/nC')

print('--- lesson kvplanning')
show('inverse sq (15/17)^2', (15 / 17) ** 2); show('inverse sq (30/32)^2', (30 / 32) ** 2)
show('ratio', (30 / 32) ** 2 / (15 / 17) ** 2)
show('(30/27)^2', (30 / 27) ** 2)
show('lead 1.0 mm HVL 0.11 mm', 100 * 2 ** (-1.0 / 0.11), '%')
r = 4.2 * 0.99 * (20 / 21) ** 2 * 0.98
show('time example rate', r, 'Gy/min'); show('time', 4.0 / r * 60, 's')
show('50 % depth 100 kV 2 cm applicator, 60 % at 1 cm, 37 % at 2 cm', loglin(1, 60, 2, 37, 50), 'cm')
show('50 % depth 70 kV 1.5 cm applicator, 65.2 at 0.5, 46.5 at 1', loglin(0.5, 65.2, 1.0, 46.5, 50), 'cm')
show('50 % depth 50 kV 5 cm applicator (needs < 0.5): 100 at 0, 47.9 at 0.5', loglin(0, 100, 0.5, 47.9, 50), 'cm')

print('--- MCQ')
show('kvt-005 eta 150 kV', 1e-9 * 74 * 150e3 * 100, '%')
show('kvt-006 6 sin20', 6 * math.sin(math.radians(20)), 'mm')
show('kvt-006 6 cos20', 6 * math.cos(math.radians(20)), 'mm')
show('kvt-006 6/sin20', 6 / math.sin(math.radians(20)), 'mm')
for p in (1, 2, 3, 4):
    show(f'kvt-009 3.00 x 1.2^{p}', 3.0 * 1.2 ** p, 'Gy/min')
show('kvt-016 HC', 2.08 / 2.75); show('kvt-016 inverse', 2.75 / 2.08)
base = 15.0 * 46.5 * 1.002
show('kvt-017 full', base * 1.02 * 1.15 * 6 / 1000, 'Gy/min')
show('kvt-017 no Bw', base * 1.02 * 6 / 1000, 'Gy/min')
show('kvt-017 no mu', base * 1.15 * 6 / 1000, 'Gy/min')
show('kvt-017 per 10 s', base * 1.02 * 1.15 / 1000, 'Gy')
Ma, Mb, ta, tb = 36.42, 144.42, 30, 120
e = (Ma * tb - Mb * ta) / (Mb - Ma)
show('kvt-020 end error', e, 's')
show('kvt-020 sign-slip numerator', (Mb * ta - Ma * tb) / (Mb - Ma), 's')
show('kvt-024 relative rise', ((30 / 32) ** 2 / (15 / 17) ** 2 - 1) * 100, '%')
show('kvt-026 (30/27)^2', (30 / 27) ** 2); show('kvt-026 linear', 30 / 27); show('kvt-026 inverted', (27 / 30) ** 2)
show('kvt-029 2^-(0.5/0.15)', 100 * 2 ** (-0.5 / 0.15), '%')
show('kvt-029 1 mm at HVL 0.15', 100 * 2 ** (-1.0 / 0.15), '%')

print('--- worked problems')
s = 8.0 * math.sin(math.radians(30))
show('p01 spot', s, 'mm'); show('p01 penumbra', s * 4 / 26, 'mm')
Pin = 120e3 * 0.015; eta = 1e-9 * 74 * 120e3
show('p01 power in', Pin, 'W'); show('p01 eta', eta); show('p01 x-ray W', eta * Pin, 'W'); show('p01 heat W', Pin * (1 - eta), 'W')
rate = 3.0 * 1.44 * (30 / 25) ** 2
show('p02 rate', rate, 'Gy/min'); show('p02 time', 4 / rate * 60, 's')
k = ktp(23.5, 100.2)
show('p03 kTP', k)
M = 16.82 * k * 1.003 * 1.001
show('p03 M', M, 'nC')
Ka = M * 46.5 * 1.001; Kw = Ka * 1.019; Dw = Kw * 1.135
show('p03 Kair', Ka, 'mGy'); show('p03 Kw', Kw, 'mGy'); show('p03 Dw', Dw, 'mGy')
show('p03 rate', Dw * 6 / 1000, 'Gy/min'); show('p03 time', 2.0 / (Dw * 6 / 1000) * 60, 's')
h1 = loglin(1, 0.553, 1.5, 0.432, 0.5); t25 = loglin(2, 0.347, 3, 0.240, 0.25)
show('p04 HVL1', h1, 'mm Al'); show('p04 t25', t25, 'mm Al'); show('p04 HVL2', t25 - h1, 'mm Al'); show('p04 HC', h1 / (t25 - h1))
r = 5.10 / 60
show('p05 e', e, 's'); show('p05 nominal', 4 / r, 's'); show('p05 set', 4 / r - e, 's')
show('p05 error', e / (4 / r) * 100, '%'); show('p05 10 s', e / 10 * 100, '%')
show('p06 output change', (5.21 / 5.00 - 1) * 100, '%')
show('p06 kV (V^2)', 100 * 1.042 ** 0.5, 'kV'); show('p06 kV (V^3)', 100 * 1.042 ** (1 / 3), 'kV')
for h in (2.30, 2.15):
    show(f'p06 HVL change to {h}', (h / 2.08 - 1) * 100, '%')
for v in (100 * 1.042 ** (1 / 3), 100 * 1.042 ** 0.5):
    show(f'p06 predicted HVL rise at {v:.2f} kV, HVL ~ V^1.8', ((v / 100) ** 1.8 - 1) * 100, '%')
show('p06 kV for HVL +10.6 % with V^1.8', 100 * 1.106 ** (1 / 1.8), 'kV')
isq = (20 / 22) ** 2
rate = 5.00 * 0.994 * isq * 0.985
show('p07 isq', isq); show('p07 rate', rate, 'Gy/min')
show('p07 (a) nominal', 4 / rate * 60, 's'); show('p07 (a) set', 4 / rate * 60 - 0.2, 's')
show('p07 (b) surface dose', 4 / 0.652, 'Gy'); show('p07 (b) nominal', 4 / 0.652 / rate * 60, 's'); show('p07 (b) set', 4 / 0.652 / rate * 60 - 0.2, 's')
s70, s100 = 50 / 0.658, 50 / 0.75
p70, p100 = math.sqrt(48.0 * 26.4), math.sqrt(60 * 37)
show('p08 surface 70', s70, 'Gy'); show('p08 surface 100', s100, 'Gy')
show('p08 % at 1.5 cm 70', p70, '%'); show('p08 % at 1.5 cm 100', p100, '%')
show('p08 dose 1.5 cm 70', s70 * p70 / 100, 'Gy'); show('p08 dose 1.5 cm 100', s100 * p100 / 100, 'Gy')
show('p08 skin ratio', s70 / s100)
nh = math.log2(100)
show('p09 n HVL', nh); show('p09 t min', nh * 0.12, 'mm')
T = 2 ** (-1.0 / 0.12)
show('p09 T 1 mm', T); show('p09 dose', T * 4.0 * 1000, 'mGy'); show('p09 x10', T * 40 * 1000, 'mGy')
show('p10 near edge', (30 / 28) ** 2); show('p10 far edge', (30 / 33) ** 2); show('p10 spread', ((30 / 28) ** 2 - (30 / 33) ** 2) * 100, '%')
