"""Arithmetic checks for src/content/c_hp_uses.js and bank/q_c_hp_uses.json (modules hpmedicaluse, hpindustrial, hpnuclear).
Run: py -3 tools/t_c_hp_uses.py     It recomputes every number used in the lessons and questions, asserts the value stated in the
text, and checks that stated values appear in the content files. It does not write any file."""
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
LAB = os.path.join(HERE, '..')
def rd(*p):
    f = os.path.join(LAB, *p)
    return open(f, encoding='utf8').read() if os.path.exists(f) else ''
JS = rd('src', 'content', 'c_hp_uses.js')
BANK = rd('bank', 'q_c_hp_uses.json')
fails = []
def chk(name, value, expect, tol=0.005):
    ok = abs(value - expect) <= tol * abs(expect)
    print(('ok   ' if ok else 'FAIL ') + name + ' = ' + format(value, '.5g') + ' (stated ' + format(expect, 'g') + ')')
    if not ok: fails.append(name)
def has(name, text):
    if not (JS and BANK): return
    if text not in JS + BANK:
        print('FAIL text not found: ' + name + ' -> ' + text); fails.append(name)
LN2 = math.log(2)
def half(t, T): return 2 ** (-t / T)
# Air-kerma rate constants, mGy m2 GBq-1 h-1 (typical, rounded). Check against exposure-rate constants in R cm2 mCi-1 h-1 (13.2, 4.8, 3.3, 0.6, 2.2, 18.4)
F = 8.76e-3 * 1e-4 / 0.037 * 1e3
G = {'Co60': 0.31, 'Ir192': 0.11, 'Cs137': 0.078, 'Tc99m': 0.014, 'I131': 0.052, 'F18': 0.14, 'Na24': 0.44}
for n, g in (('Co60', 13.2), ('Ir192', 4.8), ('Cs137', 3.3), ('Tc99m', 0.6), ('I131', 2.2), ('Na24', 18.4)):
    chk('Gamma_K ' + n + ' (rounded constant used in text)', g * F, G[n], 0.08)
# ---------------- hpmedicaluse
chk('M1 8 mSv in years of background', 8 / 2.4, 3.3, 0.02)
chk('M1 risk 8 mSv x 0.05 per Sv', 8e-3 * 0.05, 4e-4, 0.001)
dlp = 12 * 40; chk('M3 DLP mGy cm', dlp, 480, 0.001); chk('M3 effective dose mSv (k 0.015)', dlp * 0.015, 7.2, 0.001)
K_in = 150 / 150; chk('M2 incident air kerma Gy', K_in, 1.0, 0.001); chk('M2 skin dose with BSF 1.35', K_in * 1.35, 1.35, 0.001)
beam_h = 0.25 * 8 * 46; chk('p01 beam-on hours per year', beam_h, 92, 0.001)
lens = 1.5 * beam_h; chk('p01 unprotected eye dose mSv per year', lens, 138, 0.001)
chk('p01 required transmission to meet 20 mSv', 20 / lens, 0.145, 0.01); chk('p01 required reduction factor', lens / 20, 6.9, 0.01)
chk('p01 trunk under apron mSv (T=0.04)', lens * 0.04, 5.5, 0.01)
chk('M5 F-18 370 MBq after 60 min (MBq)', 370 * half(60, 109.77), 253, 0.01)
chk('M5 F-18 dose rate at 1 m for 0.3 GBq (uGy/h)', 0.14 * 0.3 * 1000, 42, 0.001)
chk('M5 at 2 m', 0.14 * 0.3 * 1000 / 4, 10.5, 0.001)
chk('M9 Tc-99m 480 MBq to below 1 MBq (h)', 6.01 * math.log2(480), 53.5, 0.005)
chk('M9 Tc-99m ten half-lives (h)', 6.01 * 10, 60.1, 0.001); chk('M9 2^-10', 2 ** -10, 1 / 1024, 0.001)
chk('M9 I-131 ten half-lives (d)', 8.02 * 10, 80.2, 0.001)
k1 = G['Ir192'] * 370; chk('M7 HDR 370 GBq air kerma rate at 1 m mGy/h', k1, 40.7, 0.001); chk('M7 at 0.5 m', k1 * 4, 163, 0.003)
chk('M7 30 s at 0.5 m (mGy)', k1 * 4 * 30 / 3600, 1.36, 0.005); chk('M7 at 2 m', k1 / 4, 10.2, 0.005)
tau = 5.0 * 24 / LN2; chk('p02 tau h', tau, 173.1, 0.001)
chk('p02 dose occupancy 0.25 (mSv)', 20 * 0.25 * tau / 1000, 0.87, 0.01)
chk('p02 dose occupancy 0.5 (mSv)', 20 * 0.5 * tau / 1000, 1.73, 0.005)
rate_ok = 1000 / (0.5 * tau); chk('p02 rate for 1 mSv at occupancy 0.5 (uSv/h)', rate_ok, 11.55, 0.005)
chk('p02 time to reach that rate (d)', 5.0 * math.log2(20 / rate_ok), 3.96, 0.01)
chk('M8 foetal 1 mSv over 5 months: mSv per month', 1 / 5, 0.2, 0.001)
# ---------------- hpindustrial
d1 = G['Ir192'] * 1850; chk('I1 Ir-192 1.85 TBq at 1 m mGy/h', d1, 203.5, 0.001)
r75 = math.sqrt(d1 * 1000 / 7.5); chk('I1 distance to 7.5 uSv/h (m)', r75, 164.7, 0.002)
chk('I1 with 25 mm lead (HVL 5 mm, 5 HVL) factor', 0.5 ** 5, 1 / 32, 0.001); chk('I1 distance with shield (m)', r75 / math.sqrt(32), 29.1, 0.005)
chk('I1 time to 20 mSv at 1 m unshielded (s)', 20 / d1 * 3600, 353.8, 0.005)
chk('I1 time to 1 mSv at 1 m (s)', 1 / d1 * 3600, 17.7, 0.005)
co = G['Co60'] * 1e6; chk('I2 1 PBq Co-60 at 1 m Gy/h', co / 1000, 310, 0.001)
chk('I2 time to 4 Gy (s)', 4 / (co / 1000) * 3600, 46.5, 0.005)
mu_w = 0.0632
chk('I2 water HVL (cm)', LN2 / mu_w, 10.97, 0.005)
chk('I2 transmission 5 m of water', math.exp(-mu_w * 500), 1.9e-14, 0.05)
chk('I2 unshielded at 5 m (no atten.) Gy/h', co / 1000 / 25, 12.4, 0.005)
cs = G['Cs137'] * 0.37; chk('I3 Cs-137 370 MBq at 1 m uGy/h', cs * 1000, 28.9, 0.005); chk('I3 at 0.5 m uGy/h', cs * 4 * 1000, 115.4, 0.005)
chk('I3 3 min at 0.5 m uGy', cs * 4 * 1000 * 3 / 60, 5.8, 0.01)
E = 59.54e3 * 1.602e-19; y = 0.359; mu_en = 0.0304
k = y / (4 * math.pi * 1e4) * E * mu_en * 1000
A = 37e3; kh = k * A * 3600; chk('I4 Am-241 37 kBq air kerma rate at 1 m (nGy/h)', kh * 1e9, 0.11, 0.05)
chk('I4 per year at 1 m (uGy)', kh * 8760 * 1e6, 0.96, 0.05)
Em = 1.71; R = 0.412 * Em ** (1.265 - 0.0954 * math.log(Em)); chk('I5 P-32 range g/cm2 (Katz-Penfold form)', R, 0.79, 0.01)
chk('I5 range in Perspex cm (rho 1.18)', R / 1.18, 0.67, 0.01); chk('I5 rule R=E/2 g/cm2 in Perspex cm', Em / 2 / 1.18, 0.72, 0.01)
C0 = 200e3 * half(6.0, 6.01); chk('p04 C0 kBq/mL', C0 / 1e3, 100.2, 0.003)
Q = 60 * C0 / 0.5; chk('p04 Q m3/min', Q / 1e6, 12.0, 0.003); chk('p04 Q m3/s', Q / 1e6 / 60, 0.200, 0.003)
chk('p04 activity injected 40 min MBq', 60 * 40 * C0 / 1e6, 240, 0.003)
# ---------------- hpnuclear
fis = 200e6 * 1.602e-19; rate_w = 1 / fis; chk('N1 fissions per s per W', rate_w, 3.12e10, 0.01)
chk('N1 20 MW fissions/s', 20e6 * rate_w, 6.2e17, 0.01)
lam = LN2 / (30.17 * 365.25 * 86400); Rcs = 100e6 * rate_w * 0.062; chk('N1 Cs-137 production atoms/s at 100 MW', Rcs, 1.9e17, 0.02)
chk('N1 Cs-137 activity after 1 y at 100 MW (PBq)', Rcs * (1 - math.exp(-lam * 365.25 * 86400)) / 1e15, 4.4, 0.03)
a238 = LN2 / (4.468e9 * 365.25 * 86400) * 6.022e23 / 238.05 / 1e3
chk('N3 U-238 specific activity kBq/g', a238, 12.4, 0.01)
w238, w235, w234 = 0.992745, 0.00720, 0.000054
tot = a238 * w238 + LN2 / (2.455e5 * 365.25 * 86400) * 6.022e23 / 234.04 / 1e3 * w234 + LN2 / (7.04e8 * 365.25 * 86400) * 6.022e23 / 235.04 / 1e3 * w235
chk('N3 natural uranium kBq/g (U-238 + U-234 + U-235)', tot, 25.4, 0.02)
chk('N3 Ra-226 (= U-238) activity in 1 kg of ore at 0.1 % U, kBq', a238 * w238 * 1e3 * 1e-3 * 1e-0 * 1e0, 12.3, 0.02)
base = 4 * 6 * 2.5; chk('p05 collective dose without shield', base, 60, 0.001)
setup = 2 * 1 * 2.5; after = 4 * 6 * 0.6; chk('p05 with shield (person-mSv)', setup + after, 19.4, 0.001)
chk('p05 stay time at 2.5 mSv/h for 5 mSv (h)', 5 / 2.5, 2.0, 0.001); chk('p05 time at 0.6 mSv/h for 5 mSv (h)', 5 / 0.6, 8.33, 0.005)
chk('p05 saving', base - setup - after, 40.6, 0.001)
TNa = 15.0; Asat = 5.0e9 * (1 - half(30, TNa)); chk('p06 Na-24 activity at end of irradiation (GBq)', Asat / 1e9, 3.75, 0.001)
A24 = Asat * half(24, TNa); chk('p06 after 24 h cooling (GBq)', A24 / 1e9, 1.24, 0.005)
chk('p06 fraction after 24 h', half(24, TNa), 0.330, 0.005)
dr = G['Na24'] * A24 / 1e9 / 0.25; chk('p06 dose rate at 0.5 m after 24 h (mGy/h)', dr, 2.18, 0.01)
Aneed = 0.025 * 0.25 / G['Na24']; chk('p06 activity for 25 uGy/h at 0.5 m (GBq)', Aneed, 0.0142, 0.01)
tc = TNa * math.log2(Asat / 1e9 / Aneed); chk('p06 cooling time total (h)', tc, 120.6, 0.01); chk('p06 cooling days', tc / 24, 5.0, 0.01)
chk('N9 Co-60 400 Bq/g to 0.1 Bq/g (y)', 5.27 * math.log2(4000), 63.1, 0.005)
chk('N9 half-lives', math.log2(4000), 11.97, 0.003)
chk('N8 concrete 2.0 m rho 2.35 (g/cm2)', 200 * 2.35, 470, 0.001)
chk('N8 transmission with lambda 100 g/cm2', math.exp(-4.7), 9.1e-3, 0.01)
chk('N8 TVL (g/cm2) for lambda 100', 100 * math.log(10), 230, 0.005)
# numbers used in distractors and in part (d)/(e) of the worked problems
chk('MCQ hus-009 half-lives 480 -> 1', math.log2(480), 8.91, 0.002)
chk('MCQ hus-017 per-second kerma mGy', 203.5 / 3600, 0.0565, 0.002); chk('MCQ hus-017 time at 2 m (s)', 17.7 * 4, 70.8, 0.002)
chk('MCQ hus-017 TBq entered as GBq (h)', 1 / (0.11 * 1.85), 4.9, 0.01)
chk('MCQ hus-010 divide slip', 1 / 1.35, 0.74, 0.01); chk('MCQ hus-010 multiply slip', 150 * 1.35, 202, 0.01); chk('MCQ hus-007 forgot length', 12 * 0.015, 0.18, 0.001)
chk('MCQ hus-019 Perspex rule cm', 1.71 / 2 / 1.18, 0.73, 0.01)
chk('MCQ hus-028 ln slip', 5.27 * math.log(4000), 43.7, 0.005); chk('MCQ hus-028 four half-lives', 5.27 * 4, 21.1, 0.005)
chk('MCQ hus-026 per watt', 1 / (200e6 * 1.602e-19), 3.12e10, 0.01); chk('MCQ hus-026 keV slip', 20e6 / (200e3 * 1.602e-19), 6.2e20, 0.01)
chk('MCQ hus-026 kW slip', 20e3 / (200e6 * 1.602e-19), 6.2e14, 0.01)
chk('p04 d Q if C 10 percent low (m3/min)', 12.0 / 0.9, 13.3, 0.005); chk('p04 d percent', (1 / 0.9 - 1) * 100, 11, 0.02)
chk('p05 e break-even installation (h)', (60 - 14.4) / 5, 9.1, 0.005); chk('p05 saving percent', 40.6 / 60 * 100, 68, 0.01)
chk('p03 c rate at 1 m behind shield mGy/h', 203.5 / 32, 6.36, 0.002)
chk('p06 d ratio', 0.0142 / 3.75, 0.00379, 0.01); chk('p06 d half-lives', math.log2(3.75 / 0.0142), 8.04, 0.01)
chk('MCQ hus-018 seconds', 4 / 310 * 3600, 46.5, 0.01); chk('MCQ hus-018 factor slip min', 4 / 31 * 60, 7.7, 0.01)
chk('hus-008 1 m 30 s', 40.7 * 30 / 3600, 0.34, 0.01); chk('hus-008 30 min', 163 * 0.5, 81, 0.01)
# every figure that the lessons and the answers quote must appear in the content files (a typing slip would show here)
for name, s in [('DLP', '480 mGy cm'), ('CT dose', '7.2 mSv'), ('eye dose', '138 mSv'), ('I-131 occupancy 0.25', '0.87 mSv'), ('I-131 occupancy 0.5', '1.73 mSv'),
                ('Ir-192 rate', '203.5 mGy'), ('boundary', '165 m'), ('shielded boundary', '29 m'), ('Co-60 time', '46 s'), ('tracer flow', '12.0 m<sup>3</sup>'),
                ('fission rate', '6.2 × 10<sup>17</sup>'), ('Cs-137 inventory', '4.4 PBq'), ('ALARA', '19.4 person-mSv'), ('Na-24 cooling', '121 h'), ('waste', '63 years'),
                ('U specific activity', '25.4 kBq'), ('concrete', '9.1 × 10<sup>−3</sup>'), ('Am-241', '0.11 nGy')]:
    has(name, s)
print('\nFAILED: ' + ', '.join(fails) if fails else '\nall arithmetic checks passed')
sys.exit(1 if fails else 0)
