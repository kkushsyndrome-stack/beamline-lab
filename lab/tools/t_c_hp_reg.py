"""Arithmetic checks for the c_hp_reg package (modules hpframework and hpprogramme).
Every number used in a lesson, question or worked solution is recomputed here. It reads nothing and writes nothing.
Run: py -3 tools/t_c_hp_reg.py   (exit code 1 on any failure)"""
import math, sys

fails = 0
def check(name, got, want, tol=1e-9):
    global fails
    ok = abs(got - want) <= tol * max(1.0, abs(want))
    print(('ok   ' if ok else 'FAIL ') + name + ': ' + repr(got) + ' (expected ' + repr(want) + ')')
    if not ok: fails += 1

# ---- hpframework lesson 3: five-year averaging
d = [12, 18, 25, 20, 22]
check('lesson mean', sum(d) / 5, 19.4); assert max(d) < 50

# ---- hpframework lesson 6: K-40 specific activity and KCl
NA = 6.02214076e23; abund = 0.0117e-2; Tyr = 1.248e9; yr = 3.15576e7; M = 39.0983
lam = math.log(2) / (Tyr * yr)
A_per_g_K = abund * NA / M * lam
check('K-40 Bq per g potassium (typical 31)', round(A_per_g_K, 1), 31.7, 0.01)
fracK = 39.0983 / (39.0983 + 35.453)
check('K fraction of KCl', round(fracK, 3), 0.524)
check('KCl Bq/g', round(A_per_g_K * fracK, 1), 16.6, 0.01)

# ---- hrg-001..010
d7 = [18, 20, 21, 19, 24]; check('hrg-007 mean', sum(d7) / 5, 20.4)
# hrg-008: Ra-226 0.8 Bq/g (below 1), K-40 12 Bq/g (above 10)
assert 0.8 < 1 and 12 > 10

# ---- hrg-p01
y = [30, 22, 18, 16, 12]
check('p01 sum', sum(y), 98); check('p01 mean', sum(y) / 5, 19.6)
nxt = 100 - sum(y[1:]); check('p01 max next year (five-year rule)', nxt, 32); assert nxt < 50
lens = [10, 12, 8, 9, 11]; check('p01 lens mean', sum(lens) / 5, 10)
pub_year = 0.4 + 0.3; check('p01 public sum', pub_year, 0.7)

# ---- hpprogramme lesson: pregnancy 0.25 mSv per month, 6.5 months
check('lesson preg', 0.25 * 6.5, 1.625)
# ---- records: born 1985, last assessment end 2040
check('hrg-013 age at last assessment', 2040 - 1985, 55)
check('hrg-013 30 years after', 2040 + 30, 2070); check('hrg-013 age 75 year', 1985 + 75, 2060)
# lesson: born 1980, last assessment 2030
check('lesson 30 yr', 2030 + 30, 2060); check('lesson age 75', 1980 + 75, 2055)
# ---- ALARA lesson: 2 mSv/h for 30 min; distance 0.5 m -> 1.0 m
check('lesson alara base', 2 * 0.5, 1.0); check('lesson alara far', 2 * 0.5 * (0.5 / 1.0) ** 2, 0.25)
# ---- hrg-018
check('hrg-018 dose at 1.5 m', round(4 * (0.5 / 1.5) ** 2 * 0.25, 3), 0.111)
check('hrg-018 linear mistake', round(4 / 3 * 0.25, 3), 0.333)
check('hrg-018 cube mistake', round(4 / 27 * 0.25, 3), 0.037)
check('hrg-018 no-change', 4 * 0.25, 1.0)
# ---- hrg-019
check('hrg-019 annualised', 4.8 * 4, 19.2)
# ---- hrg-p02 pregnancy
rem = 40 - 14; check('p02 weeks remaining', rem, 26)
proj = 0.35 * rem / 4; check('p02 projected', proj, 2.275)
check('p02 weekly allowance', round(1 / rem, 4), 0.0385)
check('p02 current weekly', 0.35 / 4, 0.0875)
check('p02 reduction needed (percent)', round((1 - 1 / proj) * 100, 1), 56.0, 0.01)
check('p02 permitted monthly (4 weeks)', round(4 / rem, 3), 0.154)
# ---- hrg-p03 job
rate = 1.2; t = 40 / 60
base = rate * t; check('p03 job at 0.5 m', base, 0.8)
far = rate * (0.5 / 1.5) ** 2 * t; check('p03 job at 1.5 m', round(far, 4), 0.0889)
check('p03 factor', (1.5 / 0.5) ** 2, 9)
check('p03 12 jobs near', round(12 * base, 2), 9.6); check('p03 12 jobs far', round(12 * far, 2), 1.07)
check('p03 12 jobs near as percent of 20', round(12 * base / 20 * 100, 0), 48)
check('p03 constraint use far', round(far / 0.2 * 100, 0), 44)

print('\nfailures:', fails)
sys.exit(1 if fails else 0)
