"""Arithmetic checks for package c_hp_dosim (modules hpextdose and hpintdose).
Recomputes every number used in the lessons and in the worked problems and MCQs, and checks that the rounded value appears in the
bank text. Reads bank/q_c_hp_dosim.json; it does not write it.   Run: py -3 tools/t_c_hp_dosim.py
"""
import json, math, os, re, sys
sys.stdout.reconfigure(encoding="utf8")

here = os.path.dirname(os.path.abspath(__file__))
bank = {q['id']: q for q in json.load(open(os.path.join(here, '..', 'bank', 'q_c_hp_dosim.json'), encoding='utf8'))}
lesson = open(os.path.join(here, '..', 'src', 'content', 'c_hp_dosim.js'), encoding='utf8').read()
bad = 0

def text(i):
    q = bank[i]
    return ' '.join([q.get('q', ''), ' '.join(q.get('o', [])), ' '.join(q.get('steps', [])), q.get('ans', ''), q.get('x', '')])

def chk(label, value, shown, where):
    """value: computed number; shown: string that must appear in the text of item `where` (or in the lessons if where == 'L')."""
    global bad
    src = lesson if where == 'L' else text(where)
    ok = shown in src
    print(('ok   ' if ok else 'FAIL ') + label + ' = ' + repr(value) + '   ["' + shown + '" in ' + where + ']')
    if not ok: bad += 1

def near(label, a, b, tol):
    global bad
    ok = abs(a - b) <= tol
    print(('ok   ' if ok else 'FAIL ') + label + ' %.6g vs %.6g' % (a, b))
    if not ok: bad += 1

ln2 = math.log(2)

# ---- hpextdose -------------------------------------------------------------------------------------------------------
# hdo-006: TLD, net 80 - 5 = 75 nC x 0.020
chk('hdo-006 dose mSv', (80 - 5) * 0.020, '1.50 mSv', 'hdo-006')
# hdo-007: five-year allowance
chk('hdo-007 remaining', 5 * 20 - (22 + 18 + 25 + 16), '19 mSv', 'hdo-007')
# hdo-011: inverse square
r4 = 20 / 4 ** 2; t = 0.1 / r4 * 60
chk('hdo-011 time min', t, '4.8 min', 'hdo-011'); chk('hdo-011 linear', 0.1 / (20 / 4) * 60, '1.2 min', 'hdo-011')
chk('hdo-011 at 1 m', 0.1 / 20 * 60, '0.3 min', 'hdo-011')
# hdo-p01: two-badge algorithm
E = 0.5 * 0.8 + 0.025 * 12.4
chk('p01 E', E, '0.71 mSv', 'hdo-p01'); chk('p01 annual E', 4 * E, '2.84 mSv', 'hdo-p01')
chk('p01 fraction', 4 * E / 20, '14%', 'hdo-p01'); chk('p01 collar annual', 4 * 12.4, '49.6 mSv', 'hdo-p01')
chk('p01 ratio', 4 * 12.4 / 20, '2.5 times', 'hdo-p01'); chk('p01 glasses', 4 * 12.4 / 4, '12.4 mSv', 'hdo-p01')
chk('p01 glasses fraction', 12.4 / 20, '62%', 'hdo-p01'); chk('p01 collar/E', 12.4 / E, 'factor of three', 'hdo-p01')
# hdo-p02: TLD chip
net = 118.6 - 6.1; corr = net / 0.82; dose = corr * 0.0215
chk('p02 net', net, '112.5 nC', 'hdo-p02'); chk('p02 corr', corr, '137.2 nC', 'hdo-p02'); chk('p02 dose', dose, '2.95 mSv', 'hdo-p02')
chk('p02 annual', 4 * dose, '11.8 mSv', 'hdo-p02'); chk('p02 fraction', 4 * dose / 20, '59%', 'hdo-p02')
chk('p02 unc', 0.15 * dose, '0.44 mSv', 'hdo-p02'); chk('p02 low end', dose - 0.15 * dose, '2.5 mSv', 'hdo-p02')
# hdo-p03: Co-60 reconstruction
r1 = 0.31 * 370; r45 = r1 / 4.5 ** 2; d12 = r45 * 12 / 60
chk('p03 rate 1 m', r1, '114.7 mSv/h', 'hdo-p03'); chk('p03 rate 4.5 m', r45, '5.66 mSv/h', 'hdo-p03'); chk('p03 dose', d12, '1.13 mSv', 'hdo-p03')
chk('p03 badge excess', 1.2 / d12 - 1, '6%', 'hdo-p03')
chk('p03 4.0 m', d12 * (4.5 / 4.0) ** 2, '1.43 mSv', 'hdo-p03'); chk('p03 +27%', (4.5 / 4.0) ** 2 - 1, '+27%', 'hdo-p03')
chk('p03 5.0 m', d12 * (4.5 / 5.0) ** 2, '0.92 mSv', 'hdo-p03'); chk('p03 -19%', (4.5 / 5.0) ** 2 - 1, '19%', 'hdo-p03')
chk('p03 distance', 4.5 * math.sqrt(d12 / 0.1), '15.1 m', 'hdo-p03')

# ---- hpintdose -------------------------------------------------------------------------------------------------------
chk('hdo-017 DAC', 2.0e6 / 2400, '833 Bq', 'hdo-017'); chk('hdo-017 wrong a', 2.0e6 / 2000, '1000 Bq', 'hdo-017')
chk('hdo-017 wrong c', 2.0e6 / 1200, '1670 Bq', 'hdo-017')
chk('hdo-018 Teff', 1 / (1 / 10 + 1 / 40), '8 d', 'hdo-018')
chk('hdo-021 dose', 4.0e4 * 1.3e-8 * 1e3, '0.52 mSv', 'hdo-021')
chk('hdo-022 sum', (8 + 7) / 20, '75%', 'hdo-022')
# hdo-p04: DAC-hours
ALI = 1.0e6; DAC = ALI / 2400
unprot = 25 * 150; prot = 15 * 150 / 10; tot = unprot + prot; dach = tot / DAC; intake = 1.2 * tot; e50 = 20e-3 / ALI; E4 = intake * e50
chk('p04 DAC', DAC, '417 Bq', 'hdo-p04'); chk('p04 unprot', unprot, '3750', 'hdo-p04'); chk('p04 prot', prot, '225', 'hdo-p04'); chk('p04 total', tot, '3975', 'hdo-p04')
chk('p04 DAC-h', dach, '9.5 DAC-h', 'hdo-p04'); chk('p04 intake', intake, '4770 Bq', 'hdo-p04'); chk('p04 e50', e50, '2.0 × 10<sup>−8</sup>', 'hdo-p04')
chk('p04 dose', E4, '0.095 mSv', 'hdo-p04'); chk('p04 check', dach / 2000 * 20, '0.095 mSv', 'hdo-p04'); chk('p04 frac', E4 / 20e-3, '0.48%', 'hdo-p04')
near('p04 two routes agree', E4, dach / 2000 * 20e-3, 1e-9)
# hdo-p05: tritiated water
lam = ln2 / 10; C0 = 85 / math.exp(-lam * 3); I5 = C0 * 42; E5 = I5 * 1e3 * 1.8e-11
chk('p05 lambda', lam, '0.0693', 'hdo-p05'); chk('p05 C0', C0, '104.6 kBq/L', 'hdo-p05'); chk('p05 exp', math.exp(-lam * 3), '0.8123', 'hdo-p05')
chk('p05 intake', I5, '4.4 MBq', 'hdo-p05'); chk('p05 dose uSv', E5 * 1e6, '79 µSv', 'hdo-p05'); chk('p05 time', math.log(C0 / 1) / lam, '67 d', 'hdo-p05')
# hdo-p06: radioiodine thyroid
Teff = 1 / (1 / 8.02 + 1 / 80); ret = 0.30 * math.exp(-ln2 * 4 / Teff); I6 = 5200 / ret; E6 = I6 * 7.6e-9; ALI6 = 20e-3 / 7.6e-9
chk('p06 Teff', Teff, '7.29 d', 'hdo-p06'); chk('p06 retention', ret, '0.205', 'hdo-p06'); chk('p06 intake', I6, '2.54 × 10<sup>4</sup>', 'hdo-p06')
chk('p06 dose', E6 * 1e3, '0.19 mSv', 'hdo-p06'); chk('p06 ALI', ALI6, '2.63 × 10<sup>6</sup>', 'hdo-p06'); chk('p06 frac', I6 / ALI6, '0.96%', 'hdo-p06')
# hdo-p07: public water
I7 = 20 * 730; E7 = I7 * 1.3e-8; C1 = 1e-3 / (730 * 1.3e-8)
chk('p07 intake', I7, '1.46 × 10<sup>4</sup>', 'hdo-p07'); chk('p07 dose', E7 * 1e3, '0.19 mSv', 'hdo-p07'); chk('p07 conc', C1, '105 Bq/L', 'hdo-p07')

# ---- numbers in the lessons -------------------------------------------------------------------------------------------
# Air breathed in a working year; DAC-hour per ALI; 1 DAC-h as a dose for a 20 mSv ALI
chk('air per year', 2000 * 1.2, '2400 m<sup>3</sup>', 'L'); chk('DAC-h dose', 20 / 2000 * 1000, '10 µSv', 'L'); chk('five-year margin', 100 - 81, '19 mSv', 'L')
# Point-source dose-rate constants worked from physics: Cs-137 and Co-60, per GBq at 1 m
MEV = 1.602e-13  # J per MeV
def kerma_rate(photons, mu_en_rho_air):  # photons: [(E MeV, yield)], mu_en/rho in cm2/g; result in uGy/h per GBq at 1 m
    phi = 1e9 / (4 * math.pi * 100 ** 2)
    return sum(phi * y * E * mu for (E, y), mu in zip(photons, mu_en_rho_air)) * MEV / 1e-3 * 3600 * 1e6
cs = kerma_rate([(0.662, 0.851)], [0.0293]); co = kerma_rate([(1.173, 0.999), (1.332, 1.0)], [0.0270, 0.0265])
print('Cs-137 uGy/h per GBq at 1 m %.1f ; Co-60 %.1f' % (cs, co))
chk('Cs-137 constant', cs, '0.076 mGy', 'L'); chk('Co-60 constant', co, '0.31 mGy', 'L')
# Annualising a quarterly result; pulsed-field duty factor; 100 GBq Co-60 at 2 m; 370 GBq at 4.5 m
chk('quarterly to annual', 4 * 2.0, '8 mSv', 'L'); chk('collar annual', 4 * 12.4, '49.6 mSv', 'L')
duty = 4e-6 * 200; chk('duty factor', duty, '8 × 10<sup>−4</sup>', 'L'); chk('in-pulse rate', 5 / duty, '6250 µSv/h', 'L')
chk('Co-60 100 GBq at 2 m', 0.31 * 100 / 4, '7.75 mGy/h', 'L'); chk('time to 1 mSv', 1 / 7.75 * 60, '7.7 min', 'L')
chk('reconstruction', 0.31 * 370 / 4.5 ** 2 * 0.2, '1.13 mSv', 'L')
chk('TVL in HVL', math.log2(10), '3.32', 'L')
# internal: DAC, DAC-hour doses, example intakes
chk('Cs ingestion', 5000 * 1.3e-8 * 1e6, '65 µSv', 'L'); chk('ALI example', 20e-3 / 1e-8, '2.0 × 10<sup>6</sup>', 'L')
chk('DAC example', 2.0e6 / 2400, '833 Bq/m<sup>3</sup>', 'L'); chk('DAC-h 50 mSv', 50 / 2000 * 1000, '25 µSv', 'L')
chk('20 DAC-h', 40 * 0.5 / 2000, '1%', 'L'); chk('20 DAC-h dose', 40 * 0.5 / 2000 * 20, '0.2 mSv', 'L')
chk('water dose', 20 * 730 * 1.3e-8 * 1e3, '0.19 mSv', 'L'); chk('water conc', 1e-3 / (730 * 1.3e-8), '105 Bq/L', 'L')
chk('sum 8+7', (8 + 7) / 20, '75%', 'L')
# Poisson: relative uncertainty of a TLD/background-limited count
chk('Poisson 100 counts', 1 / math.sqrt(100), '10%', 'L')
# 1/Teff and retention
chk('Teff', 1 / (1 / 8.02 + 1 / 80), '7.3 d', 'L')
# intake from a whole body count
chk('Cs-137 retention 30 d', math.exp(-ln2 * 30 / 110), '0.83', 'L')
chk('intake from count', 2500 / math.exp(-ln2 * 30 / 110), '3.0 kBq', 'L')
chk('dose from count', 2500 / math.exp(-ln2 * 30 / 110) * 1.3e-8 * 1e6, '39 µSv', 'L')

print('\n%d failing' % bad)
sys.exit(1 if bad else 0)
