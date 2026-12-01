"""Independent review arithmetic for package c_hp_dosim (bank/q_c_hp_dosim.json and src/content/c_hp_dosim.js).
Recomputes every number in the questions and lessons from the stated data. Prints each check; exits 1 on any failure.
Run from the lab folder: py -3 tools/rv_c_hp_dosim.py"""
import math, sys

fails = 0
def chk(name, got, want, rtol=0.01):
    global fails
    ok = abs(got - want) <= rtol * abs(want) if want else abs(got) < 1e-12
    if not ok:
        fails += 1
    print(('ok  ' if ok else 'FAIL') + f' {name}: computed {got:.6g}, text {want:.6g}')

ln2 = math.log(2)

# ---------------- multiple choice ----------------
# hdo-006 TLD
chk('hdo-006 key', (80 - 5) * 0.020, 1.5)
chk('hdo-006 no control', 80 * 0.020, 1.6)
chk('hdo-006 control added', 85 * 0.020, 1.7)
chk('hdo-006 divided', 75 / 0.020, 3750)
# hdo-007 five-year averaging
chk('hdo-007 remaining', 5 * 20 - (22 + 18 + 25 + 16), 19)
# hdo-011 inverse square (minutes)
r4 = 20 / 4**2
chk('hdo-011 rate at 4 m', r4, 1.25)
chk('hdo-011 key min', 0.1 / r4 * 60, 4.8)
chk('hdo-011 inverse law min', 0.1 / (20 / 4) * 60, 1.2)
chk('hdo-011 at 1 m min', 0.1 / 20 * 60, 0.3)
chk('hdo-011 decimal-hour slip (0.08 h read as 8 min)', 0.1 / r4 * 100, 8)
# hdo-017 DAC
chk('hdo-017 key', 2.0e6 / 2400, 833, 0.001)
chk('hdo-017 hours only', 2.0e6 / 2000, 1000)
chk('hdo-017 rate x 1000', 2.0e6 / 1200, 1670, 0.005)
# hdo-018 effective half-life
chk('hdo-018 key', 1 / (1 / 10 + 1 / 40), 8)
chk('hdo-018 mean', (10 + 40) / 2, 25)
chk('hdo-018 sum', 10 + 40, 50)
# hdo-021
chk('hdo-021 key mSv', 40e3 * 1.3e-8 * 1e3, 0.52)
# hdo-022
chk('hdo-022 total', 8 + 7, 15); chk('hdo-022 fraction %', 15 / 20 * 100, 75)

# ---------------- worked problems ----------------
# hdo-p01
E = 0.5 * 0.8 + 0.025 * 12.4
chk('p01 E period', E, 0.71); chk('p01 E year', 4 * E, 2.84); chk('p01 % of 20', 4 * E / 20 * 100, 14, 0.02)
chk('p01 collar year', 4 * 12.4, 49.6); chk('p01 ratio to 20', 49.6 / 20, 2.5, 0.01)
chk('p01 glasses', 49.6 / 4, 12.4); chk('p01 glasses %', 12.4 / 20 * 100, 62)
chk('p01 collar / E factor', 12.4 / E, 17.5, 0.01)
# hdo-p02 (control chip of the same relative sensitivity)
net = 118.6 - 6.1; corr = net / 0.82; H = corr * 0.0215
chk('p02 net nC', net, 112.5); chk('p02 corrected nC', corr, 137.2, 0.001); chk('p02 H mSv', H, 2.95, 0.002)
chk('p02 annual', 4 * H, 11.8, 0.003); chk('p02 % of 20', 4 * H / 20 * 100, 59, 0.005)
chk('p02 u', 0.15 * H, 0.44, 0.01); chk('p02 lower end', H - 0.15 * H, 2.5, 0.01)
# hdo-p03
d1 = 0.31 * 370; d45 = d1 / 4.5**2; D = d45 * 0.2
chk('p03 rate 1 m', d1, 114.7); chk('p03 rate 4.5 m', d45, 5.66, 0.002); chk('p03 dose', D, 1.13, 0.003)
chk('p03 badge excess %', (1.2 / D - 1) * 100, 6, 0.05)
chk('p03 at 4.0 m', D * (4.5 / 4.0)**2, 1.43, 0.003); chk('p03 +%', ((4.5 / 4.0)**2 - 1) * 100, 27, 0.02)
chk('p03 at 5.0 m', D * (4.5 / 5.0)**2, 0.92, 0.003); chk('p03 -%', (1 - (4.5 / 5.0)**2) * 100, 19, 0.01)
chk('p03 sqrt', math.sqrt(D / 0.1), 3.36, 0.003); chk('p03 d for 0.1 mSv', 4.5 * math.sqrt(D / 0.1), 15.1, 0.005)
# hdo-p04
DAC = 1.0e6 / 2400; expo = 25 * 150 + 15 * 150 / 10
chk('p04 DAC', DAC, 417, 0.002); chk('p04 Bq h/m3', expo, 3975); chk('p04 DAC-h', expo / DAC, 9.5, 0.01)
I4 = 1.2 * expo; e4 = 0.020 / 1.0e6
chk('p04 intake', I4, 4770); chk('p04 e50', e4, 2.0e-8); chk('p04 E mSv', I4 * e4 * 1e3, 0.095, 0.01)
chk('p04 via DAC-h', expo / DAC / 2000 * 20, 0.095, 0.01); chk('p04 % of 20', I4 * e4 * 1e3 / 20 * 100, 0.48, 0.01)
# hdo-p05 tritiated water
lam = ln2 / 10; C0 = 85 / math.exp(-lam * 3); I5 = C0 * 42 * 1e3
chk('p05 lambda', lam, 0.0693, 0.001); chk('p05 exp', math.exp(-lam * 3), 0.8123, 0.0005); chk('p05 C0', C0, 104.6, 0.001)
chk('p05 intake MBq', I5 / 1e6, 4.39, 0.002); chk('p05 E uSv', I5 * 1.8e-11 * 1e6, 79, 0.01)
chk('p05 1/lambda', 1 / lam, 14.43, 0.001); chk('p05 ln', math.log(C0), 4.65, 0.002); chk('p05 t to 1 kBq/L', math.log(C0) / lam, 67, 0.01)
# hdo-p06 iodine
Teff = 1 / (1 / 8.02 + 1 / 80); f4 = 0.30 * math.exp(-ln2 * 4 / Teff); I6 = 5200 / f4
chk('p06 1/Teff', 1 / Teff, 0.1372, 0.001); chk('p06 Teff', Teff, 7.29, 0.002); chk('p06 exponent', ln2 * 4 / Teff, 0.380, 0.003)
chk('p06 exp', math.exp(-ln2 * 4 / Teff), 0.684, 0.002); chk('p06 f(4)', f4, 0.205, 0.003); chk('p06 intake', I6, 2.54e4, 0.003)
chk('p06 E mSv', I6 * 7.6e-9 * 1e3, 0.19, 0.02); ALI6 = 0.020 / 7.6e-9
chk('p06 ALI', ALI6, 2.63e6, 0.002); chk('p06 % ALI', I6 / ALI6 * 100, 0.96, 0.01)
chk('p06 wrong divisor underestimate %', (1 - (5200 / 0.30) / I6) * 100, 32, 0.02)
# hdo-p07 drinking water
I7 = 20 * 730
chk('p07 intake', I7, 1.46e4); chk('p07 E mSv', I7 * 1.3e-8 * 1e3, 0.19, 0.01); chk('p07 C for 1 mSv', 1e-3 / (730 * 1.3e-8), 105, 0.005)

# ---------------- lessons ----------------
chk('ext L1 annualised', 2 * 4, 8)
chk('ext L2 fifth year', 100 - (22 + 18 + 25 + 16), 19)
chk('ext L4 duty factor', 4e-6 * 200, 8e-4); chk('ext L4 in-pulse uSv/h', 5 / 8e-4, 6250)
chk('ext L5 collar annual', 4 * 12.4, 49.6)
chk('ext L6 neutron 1 MeV mSv', 1e6 * 400e-12 * 1e3, 0.4); chk('ext L6 thermal mSv', 1e6 * 10e-12 * 1e3, 0.01)
chk('ext L7 TVL/HVL', math.log2(10), 3.32, 0.001)
chk('ext L7 Co-60 at 2 m', 0.31 * 100 / 4, 7.75); chk('ext L7 time min', 1 / 7.75 * 60, 7.7, 0.01)
chk('ext L8 reconstruction', 0.31 * 370 / 4.5**2 * 0.2, 1.13, 0.003); chk('ext L8 1/sqrt(100)', 1 / math.sqrt(100), 0.10)
# check-source decay (new section): Cs-137 half-life 30.018 a (LNHB, notes)
f5 = 2 ** (-5 / 30.018)
chk('ext L9 decay factor 5 a', f5, 0.891, 0.001); chk('ext L9 expected', 1000 * f5, 891, 0.001); chk('ext L9 deviation %', (820 / (1000 * f5) - 1) * 100, -8, 0.03)
# air-kerma rate constants from first principles (mu_en/rho air, typical NIST-type values)
def gamma(lines):  # lines: (yield, E MeV, mu_en/rho cm2/g) -> mGy h-1 GBq-1 at 1 m
    s = sum(y * E * mu for y, E, mu in lines)
    return s / (4 * math.pi * 1e4) * 1.602e-13 * 1e3 * 3600 * 1e9 * 1e3
chk('ext L7 Gamma Cs-137', gamma([(0.8501, 0.6617, 0.02931)]), 0.076, 0.02)
chk('ext L7 Gamma Co-60', gamma([(0.9985, 1.1732, 0.02700), (0.99983, 1.3325, 0.02624)]), 0.31, 0.02)
# internal lessons
chk('int L1 65 uSv', 5000 * 1.3e-8 * 1e6, 65)
chk('int L2 ALI', 0.020 / 1e-8, 2.0e6); chk('int L2 DAC', 2.0e6 / 2400, 833, 0.001)
chk('int L2 uSv per DAC-h (20)', 20 / 2000 * 1e3, 10); chk('int L2 uSv per DAC-h (50)', 50 / 2000 * 1e3, 25)
chk('int L4 Teff I-131', 1 / (1 / 8.02 + 1 / 80), 7.3, 0.005)
ret = math.exp(-ln2 * 30 / 110)
chk('int L5 retention', ret, 0.83, 0.005); chk('int L5 intake kBq', 2500 / ret / 1e3, 3.0, 0.01); chk('int L5 E uSv', 2500 / ret * 1.3e-8 * 1e6, 39, 0.01)
chk('int L6 DAC-h', 40 * 0.5, 20); chk('int L6 % ALI', 20 / 2000 * 100, 1); chk('int L6 mSv', 20 / 2000 * 20, 0.2)
chk('int L7 sum', 8 + 7, 15)
chk('int L8 public', 20 * 730 * 1.3e-8 * 1e3, 0.19, 0.01); chk('int L8 C', 1e-3 / (730 * 1.3e-8), 105, 0.005)
# new section: organ contribution and detection limit
chk('int L9 thyroid contribution mSv', 0.04 * 5, 0.2)
chk('int L9 min detectable intake', 100 / 0.5, 200); chk('int L9 dose uSv', 200 * 1.3e-8 * 1e6, 2.6)

print(f'{fails} failing')
sys.exit(1 if fails else 0)
