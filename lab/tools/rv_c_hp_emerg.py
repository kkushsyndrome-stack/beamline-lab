"""Independent re-computation for the review of package c_hp_emerg (hpemergency, hpaccidents, hptraining).
Written by the reviewer without using tools/t_c_hp_emerg.py. Run: py -3 tools/rv_c_hp_emerg.py (exit 1 on a failure)."""
import math, sys
bad = 0

def chk(name, got, want, tol=0.005):
    global bad
    ok = abs(got - want) <= tol * abs(want)
    if not ok:
        bad += 1
    print(('ok   ' if ok else 'FAIL ') + name + ': got ' + format(got, '.6g') + ', want ' + format(want, '.6g'))

# ---------- multiple choice
chk('hem-008 dose, mSv (60 mSv/h at 1 m, 3 m, 6 min)', 60 / 3 ** 2 * 6 / 60, 0.6667)
chk('hem-008 distractor no-distance', 60 * 0.1, 6.0)
chk('hem-008 distractor /3', 60 / 3 * 0.1, 2.0)
chk('hem-008 distractor /27', 60 / 27 * 0.1, 0.2222)
chk('hem-009 half-lives for 4000 -> 1000', math.log2(4000 / 1000), 2.0)
chk('hem-009 days', 2 * 8.0, 16.0)
chk('hem-011 OR gate', 1 - (1 - 1e-3) * (1 - 2e-3), 2.998e-3, 0.001)
chk('hem-011 top event', 1e-2 * (1 - (1 - 1e-3) * (1 - 2e-3)), 3.0e-5, 0.003)
chk('hem-011 distractor all multiplied', 1e-2 * 1e-3 * 2e-3, 2e-8)
q, beta = 0.02, 0.1
chk('hem-017 beta pair', beta * q + ((1 - beta) * q) ** 2, 2.324e-3, 0.001)
chk('hem-017 ((1-b)q)^2', ((1 - beta) * q) ** 2, 3.24e-4)
chk('hem-017 ratio to q^2', (beta * q + ((1 - beta) * q) ** 2) / q ** 2, 5.81, 0.003)
chk('hem-018 per entry', 4e-4 * 5e-3, 2e-6)
chk('hem-018 per year', 4e-4 * 5e-3 * 250, 5e-4)
chk('hem-018 distractor sum x 250', (4e-4 + 5e-3) * 250, 1.35)
chk('hem-024 0.1 mSv in days of 2.4 mSv/y', 0.1 / 2.4 * 365.25, 15.22, 0.005)
chk('hem-026 normalised gain', (70 - 40) / (100 - 40), 0.5)
chk('hem-026 distractor 30/70', 30 / 70, 0.4286, 0.002)
chk('hem-026 distractor 30/40', 30 / 40, 0.75)
chk('hem-027 D', (8 - 3) / 10, 0.5)
chk('hem-027 difficulty (11/20)', 11 / 20, 0.55)

# ---------- hem-p01
r1 = 40.0
r = r1 / 1.5 ** 2
chk('p01 (a) rate at 1.5 m, mSv/h', r, 17.78, 0.002)
chk('p01 (b) 4 min dose, mSv', r * 4 / 60, 1.185, 0.002)
t = 5.0 / r * 60
chk('p01 (c) minutes per person', t, 16.875, 0.002)
chk('p01 (c) people (unrounded)', 30 / t, 1.778, 0.002)
chk('p01 (c) dose each for 15 min', r * 15 / 60, 4.444, 0.002)
chk('p01 (d) rate at 0.3 m', r1 / 0.3 ** 2, 444.4, 0.002)
chk('p01 (d) per minute', r1 / 0.3 ** 2 / 60, 7.407, 0.002)

# ---------- hem-p02
lam = math.log(2) / 2.0
integ_y = (1 - math.exp(-lam)) / lam
integ_h = integ_y * 8760
chk('p02 lambda per y', lam, 0.34657, 0.001)
chk('p02 integral years', integ_y, 0.8450, 0.002)
chk('p02 integral hours', integ_h, 7403, 0.002)
open_field = 30e-3 * integ_h
chk('p02 open-field dose mSv', open_field, 222.1, 0.002)
chk('p02 projected dose mSv', 0.4 * open_field, 88.8, 0.002)
chk('p02 margin to 100', 100 / (0.4 * open_field), 1.126, 0.003)
chk('p02 OIL uSv/h', 100e3 / (0.4 * integ_h), 33.8, 0.003)
chk('p02 error: no decay integral', 30e-3 * 8760 * 0.4, 105.1, 0.002)
chk('p02 e^-lambda', math.exp(-lam), 0.7071, 0.001)

# ---------- hem-p03
for d, want in ((4, 2.0), (7, 0.6531), (10, 0.32)):
    chk('p03 dose at %d m' % d, 8.0 * (2.0 / d) ** 2, want, 0.003)
chk('p03 1 Gy distance', 2.0 * math.sqrt(8.0), 5.657, 0.002)

# ---------- hem-p04
G1 = 1 - (1 - 1e-3) * (1 - 5e-4)
G2 = 2e-2 * 0.1
chk('p04 G1', G1, 1.4995e-3, 0.001)
chk('p04 G2', G2, 2.0e-3)
T = G1 * G2
chk('p04 top per entry', T, 2.999e-6, 0.001)
chk('p04 top per year', T * 600, 1.799e-3, 0.001)
chk('p04 years per event', 1 / (T * 600), 556, 0.005)
chk('p04 (b) top per entry', G1 * (2e-2) ** 2 * 0.1, 6.0e-8, 0.001)
chk('p04 (b) top per year', G1 * (2e-2) ** 2 * 0.1 * 600, 3.6e-5, 0.001)
pair = 0.1 * 2e-2 + (0.9 * 2e-2) ** 2
chk('p04 (c) pair', pair, 2.324e-3, 0.001)
Tc = G1 * pair * 0.1
chk('p04 (c) top per entry', Tc, 3.485e-7, 0.002)
chk('p04 (c) top per year', Tc * 600, 2.091e-4, 0.002)
chk('p04 (d) improvement with common cause', T / Tc, 8.61, 0.005)
chk('p04 (d) improvement if independent', T / (G1 * (2e-2) ** 2 * 0.1), 50.0, 0.003)

# ---------- hem-p05
t = 2.00 / (0.85 * 0.68 * 0.98 * 0.97)
chk('p05 (a) hand time min', t, 3.640, 0.001)
chk('p05 (b) ratio', 7.28 / t, 2.0, 0.002)
chk('p05 (b) 5 percent band min', 0.05 * t, 0.182, 0.005)
chk('p05 (b) excess over hand value in tolerance units', (7.28 - t) / (0.05 * t), 20.0, 0.005)
chk('p05 (c) dose per fraction', 2.0 * 7.28 / t, 4.0, 0.002)
chk('p05 (c) 20 fractions', 20 * 2.0 * 7.28 / t, 80.0, 0.002)

# ---------- hem-p06
chk('p06 (a) g', (19.4 - 11.2) / (25 - 11.2), 0.5942, 0.002)
chk('p06 (b) p', 12 / 20, 0.6)
chk('p06 (b) D', (5 - 2) / 6, 0.5)
chk('p06 (c) Angoff sum', sum([0.8, 0.6, 0.7, 0.5, 0.9]), 3.5)
chk('p06 (c) percent', sum([0.8, 0.6, 0.7, 0.5, 0.9]) / 5 * 100, 70.0)

# ---------- lessons: hpemergency
chk('L1 cordon: 12.5 mSv/h at 2 m', 50 / 2 ** 2, 12.5)
chk('L1 cordon: time for 1 mSv at 0.02 mSv/h, h', 1 / 0.02, 50.0)
chk('L1 cordon: radius m', 1.0 * math.sqrt(50 / 0.02), 50.0)
chk('L4 OIL: dose 89 mSv (as p02)', 0.4 * 30e-3 * integ_h, 88.8, 0.002)
chk('L5 turn-back: 20 mSv at 40 mSv/h, min', 20 / 40 * 60, 30.0)
chk('L6 milk 16 d', 8.0 * math.log2(4000 / 1000), 16.0)
chk('L6 hot spot 3 m', 60 / 9, 6.667, 0.002)
chk('L6 task dose 6 min', 60 / 9 * 0.1, 0.667, 0.002)
chk('L8 0.1 mSv vs background days', 0.1 / 2.4 * 365.25, 15.22, 0.005)
# new plume paragraph: ground-level release, centreline
Q, u, sy, sz = 1e6, 2.0, 80.0, 40.0
C = Q / (math.pi * u * sy * sz)
chk('plume centreline concentration, Bq/m3', C, 49.74, 0.002)
chk('plume inhaled per hour at 1.2 m3/h, Bq', C * 1.2, 59.7, 0.003)
chk('plume time-integrated for 1 h release, Bq s/m3', C * 3600, 1.791e5, 0.003)
# elevated release attenuation
chk('plume elevated H=40 m, sz=40: exp(-H^2/2sz^2)', math.exp(-40 ** 2 / (2 * 40 ** 2)), 0.6065, 0.002)

# ---------- lessons: hpaccidents
chk('A2 0.1 x 1e-2 x 1e-3', 0.1 * 1e-2 * 1e-3, 1e-6)
chk('A3 beta pair', 0.1 * 0.02 + (0.9 * 0.02) ** 2, 2.324e-3, 0.001)
chk('A3 ratio to naive', (0.1 * 0.02 + (0.9 * 0.02) ** 2) / 0.02 ** 2, 5.81, 0.003)
chk('A5 600 x 3e-6', 600 * 3e-6, 1.8e-3)
chk('A5 years', 1 / 1.8e-3, 555.6, 0.002)
chk('A6 8 Gy at 2 m -> 4 m', 8 * (2 / 4) ** 2, 2.0)
chk('A6 8 Gy at 2 m -> 7 m', 8 * (2 / 7) ** 2, 0.653, 0.003)
chk('A6 1 Gy distance', 2 * math.sqrt(8), 5.657, 0.002)
# Goiania source: 50.9 TBq, gamma constant 8.9e-2 mGy/h per GBq at 1 m (report table); report states 4.56 Gy/h
rate = 50.9e3 * 8.9e-2 / 1000.0
chk('Goiania dose rate at 1 m, Gy/h (A x gamma const)', rate, 4.53, 0.01)
chk('Goiania time to 1 Gy at 1 m from report 4.56 Gy/h, min', 1 / 4.56 * 60, 13.16, 0.003)
chk('Goiania 15 days between 13 and 28 Sept', 28 - 13, 15.0)
chk('Goiania 249 of 112000 per cent', 249 / 112000 * 100, 0.222, 0.01)
chk('A8 5 percent of 3.64 min', 0.05 * 3.64, 0.182, 0.005)
chk('A8 3.64 over tolerance', 3.64 / (0.05 * 3.64), 20.0)
chk('Panama 28 patients: 8 died, 5 probable radiation, survivors', 28 - 8, 20.0)

# ---------- lessons: hptraining
chk('T1 rotations: (180 - 30 - 30)/30', (180 - 30 - 30) / 30, 4.0)
chk('T1 groups 24/6', 24 / 6, 4.0)
chk('T3 22.5 min per objective', 90 / 4, 22.5)
chk('T4 1 mSv risk at 5 percent per Sv', 0.05 * 1e-3 * 1e5, 5.0)
chk('T6 gain 40 -> 70', (70 - 40) / (100 - 40), 0.5)
chk('T6 D', (8 - 3) / 10, 0.5)
chk('T7 5000 words at 250 per page', 5000 / 250, 20.0)
chk('T7 15 min at a slide a minute', 15 / 1.0, 15.0)

print('\n' + ('all checks passed' if not bad else str(bad) + ' check(s) FAILED'))
sys.exit(1 if bad else 0)
