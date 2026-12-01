"""Arithmetic checks for the package c_hp_emerg (modules hpemergency, hpaccidents, hptraining).
Every number used in a lesson, question or solution is recomputed here. It does not write the bank file.
Run: py -3 tools/t_c_hp_emerg.py   (exit code 1 if a check fails)"""
import math, sys
bad = 0
def chk(name, got, want, tol=0.01):
    global bad
    ok = abs(got - want) <= tol * abs(want) if want else abs(got) < 1e-12
    if not ok:
        bad += 1
    print(('ok   ' if ok else 'FAIL ') + name + ': ' + format(got, '.6g') + ' (expected ' + format(want, '.6g') + ')')

# ---- hpemergency lessons
chk('inverse square 50 mSv/h at 1 m -> 2 m', 50 / 4, 12.5)
chk('stay time to 10 mSv at 12.5 mSv/h, minutes', 10 / 12.5 * 60, 48)
chk('HVL: 4 HVL attenuation', 0.5 ** 4, 0.0625)
chk('I-131 8.0 d: fraction left after 16 d', 0.5 ** (16 / 8.0), 0.25)
chk('turn-back: 20 mSv alarm at 40 mSv/h in minutes', 20 / 40 * 60, 30)
chk('collective dose 2000 people x 0.5 mSv, person-Sv', 2000 * 0.5e-3, 1.0)
chk('dose rate ratio 3 m vs 1 m', 1 / 9, 0.1111)
# mcq hem-008: 60 mSv/h at 1 m, 3 m, 6 min
chk('hem-008 dose mSv', 60 / 9 * 0.1, 0.667)
# mcq hem-009: milk 4000 Bq/L -> 1000 Bq/L, T1/2 8.0 d
chk('hem-009 halving times', math.log(4000 / 1000) / math.log(2), 2)
chk('hem-009 days', 2 * 8.0, 16)
# mcq hem-005 thresholds are text only

# ---- p01 responder dose control
r1 = 40.0
r15 = r1 / 1.5 ** 2
chk('p01 rate at 1.5 m mSv/h', r15, 17.78)
chk('p01 4 min dose mSv', r15 * 4 / 60, 1.185)
t_each = 5.0 / r15 * 60
chk('p01 minutes per person for 5 mSv', t_each, 16.875)
chk('p01 people for 30 min', math.ceil(30 / t_each), 2, 0.0001)
chk('p01 dose each if 15 min', r15 * 15 / 60, 4.44)
chk('p01 rate at 0.3 m mSv/h', r1 / 0.3 ** 2, 444.4)
chk('p01 dose per minute at 0.3 m', r1 / 0.3 ** 2 / 60, 7.41)

# ---- p02 ground deposition projection
H0 = 30.0  # microSv/h
Teff = 2.0  # y
lam = math.log(2) / Teff
yh = 8760.0
integ = (1 - math.exp(-lam * 1.0)) / lam * yh
chk('p02 lambda per y', lam, 0.3466)
chk('p02 integral hours-equivalent', integ, 7403, 0.001)
D = H0 * integ * 0.4 / 1000.0
chk('p02 projected first-year dose mSv', D, 88.83, 0.002)
H_oil = 100.0 * 1000.0 / (0.4 * integ)
chk('p02 OIL dose rate microSv/h', H_oil, 33.77, 0.002)
chk('p02 margin', 100.0 / D, 1.1257, 0.003)

# ---- p03 criticality quick sort, inverse square
d0, D0 = 2.0, 8.0
for d, want in ((4, 2.0), (7, 0.653), (10, 0.32)):
    chk('p03 dose at %d m' % d, D0 * (d0 / d) ** 2, want, 0.005)
chk('p03 distance for 1 Gy', d0 * math.sqrt(D0 / 1.0), 5.657, 0.002)

# ---- hpaccidents mcq
chk('hem-011 P(OR)', 1 - (1 - 1e-3) * (1 - 2e-3), 2.998e-3, 0.001)
chk('hem-011 top', 1e-2 * (1 - (1 - 1e-3) * (1 - 2e-3)), 3.0e-5, 0.002)
q, beta = 0.02, 0.1
pair = beta * q + ((1 - beta) * q) ** 2
chk('hem-017 pair failure', pair, 2.324e-3, 0.001)
chk('hem-017 naive', q * q, 4e-4)
chk('hem-018 per year', 4e-4 * 5e-3 * 250, 5e-4)
chk('hem-018 per entry', 4e-4 * 5e-3, 2e-6)

# ---- p04 fault tree
G1 = 1 - (1 - 1e-3) * (1 - 5e-4)
G2 = 2e-2 * 0.1
T = G1 * G2
chk('p04 G1', G1, 1.4995e-3, 0.0005)
chk('p04 G2', G2, 2e-3)
chk('p04 T per entry', T, 3.0e-6, 0.001)
chk('p04 T per year 600', T * 600, 1.8e-3, 0.001)
G2b = 2e-2 * 2e-2 * 0.1
chk('p04 G2 with independent second monitor', G2b, 4e-5)
chk('p04 T independent', G1 * G2b, 6.0e-8, 0.001)
pair = beta * 2e-2 + ((1 - beta) * 2e-2) ** 2
chk('p04 pair with beta 0.1', pair, 2.324e-3, 0.001)
G2c = pair * 0.1
chk('p04 G2 common cause', G2c, 2.324e-4, 0.001)
Tc = G1 * G2c
chk('p04 T common cause', Tc, 3.485e-7, 0.002)
chk('p04 T common cause per year', Tc * 600, 2.09e-4, 0.003)
chk('p04 reduction factor naive', T / Tc, 8.61, 0.005)

# ---- p05 treatment time check
Do, Dot, PDD, OF, TF = 2.00, 0.85, 0.68, 0.98, 0.97
t = Do / (Dot * PDD * OF * TF)
chk('p05 manual time min', t, 3.640, 0.002)
chk('p05 TPS time 7.28 / manual', 7.28 / t, 2.0, 0.003)
chk('p05 deviation percent', (7.28 / t - 1) * 100, 100, 0.003)
chk('p05 delivered dose per fraction', Do * 7.28 / t, 4.0, 0.003)
chk('p05 delivered over 20 fractions Gy', 20 * Do * 7.28 / t, 80.0, 0.003)
chk('p05 prescribed over 20 fractions', 20 * Do, 40.0)
# tolerance: 5 percent action level on 3.64 min is 0.18 min
chk('p05 5% band minutes', 0.05 * t, 0.182, 0.01)

# ---- hptraining
chk('hem-026 normalised gain', (70 - 40) / (100 - 40), 0.5)
chk('hem-027 D index', (8 - 3) / 10, 0.5)
pre, post, mx = 11.2, 19.4, 25
g = (post - pre) / (mx - pre)
chk('p06 normalised gain', g, 0.594, 0.003)
chk('p06 difficulty', 12 / 20, 0.60)
chk('p06 discrimination', (5 - 2) / 6, 0.5)
ang = [0.8, 0.6, 0.7, 0.5, 0.9]
chk('p06 Angoff sum', sum(ang), 3.5)
chk('p06 Angoff percent', sum(ang) / 5 * 100, 70)
# lesson numbers
chk('lesson: 3 hours session, 24 trainees, groups of 6 -> 4 groups', 24 / 6, 4)
chk('lesson: 2 mSv/year natural vs 0.1 mSv, ratio days', 0.1 / 2.4 * 365.25, 15.2, 0.01)
chk('lesson: dose limit 20 mSv/y over 5 y', 20 * 5, 100)

print('\n' + ('all checks passed' if not bad else str(bad) + ' check(s) FAILED'))
sys.exit(1 if bad else 0)
