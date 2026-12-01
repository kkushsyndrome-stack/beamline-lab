"""Independent review check of every number in src/content/c_dm_dose.js and bank/q_c_dm_dose.json.
Reviewer's own arithmetic; it reads nothing and writes nothing. Run: py -3 tools/rv_c_dm_dose.py
Coefficients: NIST XCOM mass energy-absorption tables (cm2/g), and AAPM Report 204 Table 1D, both read 1 Dec 2026."""
import math, sys

bad = []
def chk(label, got, stated, tol):
    ok = abs(got - stated) <= tol
    print(('ok  ' if ok else 'BAD ') + f'{label}: computed {got:.6g}, stated {stated}')
    if not ok: bad.append(label)

# NIST mu_en/rho (cm2/g), read 1 Dec 2026
air = {30: 0.1537, 60: 0.03041, 100: 0.02325}
water = {30: 0.1557, 60: 0.03190, 100: 0.02546}
bone = {60: 0.1400, 100: 0.04585}
si = {30: 1.164, 60: 0.1434, 100: 0.04513}
def f204(d):  # AAPM 204 32 cm fit; Table 1D values checked against the printed table
    return 3.704369 * math.exp(-0.03671937 * d)
table1d = {16: 2.06, 20: 1.78, 24: 1.53, 25: 1.48, 29: 1.28, 30: 1.23, 31: 1.19, 32: 1.14, 40: 0.85}

print('--- dosequantities lesson')
chk('water/air 60 keV', water[60] / air[60], 1.05, 0.005)
chk('bone/air 60 keV', bone[60] / air[60], 4.60, 0.01)
chk('bone/air 100 keV', bone[100] / air[100], 1.97, 0.01)
chk('water/air 100 keV', water[100] / air[100], 1.10, 0.006)
chk('1 R in mGy air kerma', 2.58e-4 * 33.97 * 1000, 8.76, 0.005)
chk('chest PKA mean Ki', 120 / (35 * 43), 0.080, 0.0005)
chk('10x10 Ki', 120 / 100, 1.2, 1e-9)
ki = 52 * 32 * (100 / 85) ** 2
chk('Ki output example uGy', ki, 2303, 0.6); chk('Ke', ki * 1.35 / 1000, 3.11, 0.005)
chk('KAP 4500/500', 4500 / 500, 9.0, 1e-9)
a = 144 * (80 / 55) ** 2
chk('area at 80 cm', a, 305, 0.5); chk('Ki from area', 4500 / a, 14.8, 0.05)
cw = 480 / 40 / 3 + 2 * 640 / 40 / 3
chk('CTDIw', cw, 14.7, 0.05); chk('CTDIvol', cw / 0.8, 18.3, 0.05); chk('DLP', cw / 0.8 * 42, 770, 1)
chk('MGD', 6.4 * 0.222 * 1.04 * 1.017, 1.50, 0.005)
chk('Si/air 30', si[30] / air[30], 7.6, 0.05); chk('Si/air 60', si[60] / air[60], 4.7, 0.05); chk('Si/air 100', si[100] / air[100], 1.9, 0.05)
chk('water/air 30', water[30] / air[30], 1.01, 0.005)
ktp = (273.15 + 24) / (273.15 + 20) * 101.325 / 100.8
chk('kTP', ktp, 1.019, 0.0005); K = 0.962 * 1.012 * ktp
chk('K', K, 0.992, 0.0005); chk('Y uGy/mAs', K / 20 * 1000, 49.6, 0.05)

print('--- organdose lesson')
chk('sum wT', 0.12 * 6 + 0.08 + 0.04 * 4 + 0.01 * 4, 1.0, 1e-9)
p1 = 0.12 * (6 + 14 + 4 + 12 + 1.5); p2 = 0.08 * 3; p3 = 0.04 * (9 + 13 + 3 + 0.4)
chk('0.12 group', p1, 4.5, 1e-9); chk('gonads', p2, 0.24, 1e-9); chk('0.04 group', p3, 1.0, 0.02); chk('partial E', p1 + p2 + p3, 5.76, 0.005)
for d, v in table1d.items(): chk(f'AAPM204 fit vs Table 1D at {d} cm', f204(d), v, 0.006)
de = math.sqrt(38 * 26); chk('eff diam 38x26', de, 31.4, 0.05)
f = 1.19 + (de - 31) * (1.14 - 1.19); chk('f interp', f, 1.17, 0.005); chk('SSDE', f * 12.0, 14.0, 0.05)
de2 = math.sqrt(16 * 24); chk('eff diam 16x24', de2, 19.6, 0.05)
f2 = 1.84 + (de2 - 19) * (1.78 - 1.84); chk('f at 19.6', f2, 1.80, 0.005); chk('SSDE slim at 12 mGy (f rounded 1.80)', round(f2, 2) * 12.0, 21.6, 0.05)
chk('E lumbar', 1.6 * 0.25, 0.40, 1e-9)
psd = 2.4 * (65 / 60) ** 2 * 1.35 * 1.06 * 0.80; chk('PSD', psd, 3.2, 0.05)
chk('FDG E', 4 * 65 * 0.019, 4.9, 0.05); chk('CT E', 300 * 0.015, 4.5, 1e-9); chk('PET/CT total', 4 * 65 * 0.019 + 4.5, 9.4, 0.05)
chk('bone scan', 600 * 0.006, 3.6, 1e-9)
teff = 6.01 * 100 / 106.01; chk('Teff', teff, 5.67, 0.005)
A = 0.80 * 200 * teff / math.log(2); chk('A tilde MBq h', A, 1309, 1); chk('A tilde MBq s', A * 3600 / 1e6, 4.71, 0.005)
e = 0.0161 + 0.15 * 0.126; chk('MeV per decay', e, 0.0350, 0.00005)
S = e * 1.602e-13 / 1.8 * 1e6 * 1000; chk('S mGy per MBq s (x1e6)', S * 1e6, 3.12, 0.005)
D = A * 3600 * S; chk('liver dose', D, 14.7, 0.05); chk('per MBq', D / 200, 0.073, 0.0005)
chk('fetal 0.9x12', 0.9 * 12, 10.8, 1e-9)

print('--- imagingrisk lesson')
r = 0.007 * 0.05; chk('1 in N for 7 mSv', 1 / r, 2900, 60); chk('child x3', 1 / (3 * r), 950, 10)
Er = 380 * 0.015 + 2 * 0.02 + 150 * 0.019; chk('research E', Er, 8.6, 0.05); chk('risk', 8.6e-3 * 0.05, 4.3e-4, 1e-6); chk('1 in', 1 / (Er * 1e-3 * 0.05), 2300, 50)
lam = math.log(2) / 1.83; dr = 0.143 * 370
chk('F-18 rate', dr, 52.9, 0.05)
chk('F-18 dose 1-3 h', dr * (math.exp(-lam) - math.exp(-3 * lam)) / lam, 50.8, 0.1)
un = 60 * 40 * 3 / 1.5 ** 2; chk('staff unshielded uSv', un, 3200, 1e-6); chk('apron', un * 0.05 / 1000, 0.16, 1e-9)
chk('Niklason E', 0.5 * 0.16 + 0.025 * 3.2, 0.16, 1e-9)
chk('fetal low', 1 / (10.8e-3 * 0.10), 930, 5); chk('fetal high', 1 / (10.8e-3 * 0.15), 620, 5)
chk('10 mGy at 10% per Sv, 1 in', 1 / (0.010 * 0.10), 1000, 1e-6)

print('--- MCQ')
k = 40 * 25 * (100 / 80) ** 2
chk('008 key', k * 1.3 / 1000, 2.03, 0.005); chk('008 no B', k / 1000, 1.56, 0.005); chk('008 no ISL', 40 * 25 * 1.3 / 1000, 1.30, 1e-9); chk('008 ISL twice', 40 * 25 * (100 / 80) ** 4 / 1000, 2.44, 0.005)
chk('009 key', 6000 / 300, 20, 1e-9); chk('009 xB', 20 * 1.3, 26, 1e-9)
w = 450 / 20 / 3 + 2 * 700 / 20 / 3
chk('010 CTDIw', w, 30.8, 0.05); chk('010 key', w / 1.5, 20.6, 0.05); chk('010 x pitch', w * 1.5, 46.3, 0.05); chk('010 swap', (2 * 450 / 20 / 3 + 700 / 20 / 3) / 1.5, 17.8, 0.05)
chk('017', 1 / (1 / 6 + 1 / 6), 3, 1e-9)
de = math.sqrt(20 * 30); f = 1.53 + (de - 24) * (1.48 - 1.53)
chk('018 diam', de, 24.5, 0.01); chk('018 key', 8 * f, 12.0, 0.05); chk('018 30 cm', 8 * 1.23, 9.8, 0.05); chk('018 20 cm', 8 * 1.78, 14.2, 0.05)
chk('019 key', 3.5 * 70 * 0.019, 4.7, 0.05); chk('019 double', 2 * 3.5 * 70 * 0.019, 9.3, 0.05)
chk('020 key', 0.5 * 100 * 6 / math.log(2), 433, 0.5); chk('020 no ln2', 0.5 * 100 * 6, 300, 1e-9); chk('020 x ln2', 0.5 * 100 * 6 * math.log(2), 208, 0.5); chk('020 whole', 100 * 6 / math.log(2), 866, 0.5)
chk('027 key 1 in', 1 / (0.012 * 0.05), 1700, 40); chk('027 20%', 1 / (0.012 * 0.20), 420, 5)
chk('028 key', 0.14 * 300 / 0.25, 168, 1e-9); chk('028 1 m', 0.14 * 300, 42, 1e-9); chk('028 /d', 0.14 * 300 / 0.5, 84, 1e-9); chk('028 x d2', 0.14 * 300 * 0.25, 10.5, 1e-9)
chk('029 low', 1 / (0.005 * 0.10), 2000, 1e-6); chk('029 high', 1 / (0.005 * 0.15), 1300, 40)

print('--- written')
chk('w06 fetal', 0.9 * 12, 11, 0.25); chk('w06 1 in (10%)', 1 / (11e-3 * 0.10), 900, 15); chk('w06 1 in (15%)', 1 / (11e-3 * 0.15), 600, 10)

print('--- worked problems')
chk('p01 kTP', ktp, 1.019, 0.0005); chk('p01 Y', K / 20 * 1000, 49.6, 0.05)
ki = 49.6 * 63 * (100 / 90) ** 2; chk('p01 Ki uGy', ki, 3858, 1); chk('p01 Ke', ki / 1000 * 1.33, 5.13, 0.005)
pm = (1130 + 1150 + 1070 + 1090) / 4; chk('p02 pmean', pm, 1110, 1e-9)
cw = 1010 / 20 / 3 + 2 * pm / 20 / 3; chk('p02 CTDIw', cw, 53.8, 0.05); cv = cw * 20 / 24
chk('p02 CTDIvol', cv, 44.9, 0.05); chk('p02 DLP', cv * 19.2, 861, 1); chk('p02 DLP via NT', cw * 2.0 * 8, 861, 1)
P = 6.80 * 1.08; chk('p03 PKA', P, 7.34, 0.005); chk('p03 Ki', P * 1000 / 1050, 6.99, 0.005); chk('p03 Ke', P * 1000 / 1050 * 1.35, 9.44, 0.005)
de = math.sqrt(36 * 24); f = 1.28 + (de - 29) * (1.23 - 1.28)
chk('p04 diam', de, 29.4, 0.05); chk('p04 f', f, 1.26, 0.005); chk('p04 SSDE', f * 14, 17.6, 0.05); chk('p04 E', 0.015 * 490, 7.35, 1e-9); chk('p04 rise %', (f - 1) * 100, 26, 0.6)
s = 2.4 * (65 / 60) ** 2
chk('p05 ISL', (65 / 60) ** 2, 1.174, 0.0005); chk('p05 step2', s, 2.82, 0.005); chk('p05 step3', s * 1.35, 3.80, 0.005); chk('p05 step4', s * 1.35 * 1.06, 4.03, 0.005); chk('p05 PSD', s * 1.35 * 1.06 * 0.8, 3.22, 0.005)
J = e * 1.602e-13; chk('p06 J per decay x1e15', J * 1e15, 5.61, 0.005); chk('p06 Gy per decay x1e15', J / 1.8 * 1e15, 3.12, 0.006)
E7 = 0.015 * 380 + 0.019 * 150; chk('p07 E', E7, 8.55, 1e-9); chk('p07 risk', E7e := E7 * 1e-3 * 0.05, 4.3e-4, 0.03e-4); chk('p07 1 in', 1 / E7e, 2300, 50)
E7b = 0.015 * 150 + 0.019 * 150; chk('p07c E', E7b, 5.10, 1e-9); chk('p07c risk', E7b * 1e-3 * 0.05, 2.6e-4, 0.06e-4); chk('p07c 1 in', 1 / (E7b * 1e-3 * 0.05), 3900, 30); chk('p07 drop %', (1 - E7b / E7) * 100, 40, 0.5)
chk('p08 low', 10.8e-3 * 0.10, 1.08e-3, 1e-9); chk('p08 high', 10.8e-3 * 0.15, 1.62e-3, 1e-9)

print('\n' + ('ALL OK' if not bad else 'FAILED: ' + ', '.join(bad)))
sys.exit(1 if bad else 0)
