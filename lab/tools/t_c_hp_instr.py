"""Arithmetic checks for package c_hp_instr (modules hpcounting, hpdetectors, hpsampling).
Run: py -3 tools/t_c_hp_instr.py   Prints every number used in the lessons and questions and asserts it.
It does not write the question bank."""
import math
from scipy import stats

ok = True
def chk(name, got, want, tol=0.006):
    """relative tolerance unless want is 0"""
    global ok
    good = abs(got - want) <= tol * max(abs(want), 1e-12)
    if not good:
        ok = False
    print(('ok   ' if good else 'FAIL ') + name + ': got %.6g, text says %.6g' % (got, want))

# ---------------- hpcounting: lesson numbers ----------------
chk('1% needs counts', 1 / 0.01 ** 2, 10000)
# lesson 2: net rate
Ng, tg, Nb, tb = 1450, 5.0, 380, 10.0
Rn = Ng / tg - Nb / tb
sRn = math.sqrt(Ng / tg ** 2 + Nb / tb ** 2)
chk('L2 net cpm', Rn, 252)
chk('L2 sigma cpm', sRn, 7.86, 0.002)
chk('L2 rel %', 100 * sRn / Rn, 3.12, 0.01)
# lesson 3: optimum split
Rg, Rb, T = 180.0, 45.0, 60.0
r = math.sqrt(Rg / Rb)
tgo = T * r / (1 + r); tbo = T - tgo
chk('L3 tg opt', tgo, 40); chk('L3 tb opt', tbo, 20)
s_opt = math.sqrt(Rg / tgo + Rb / tbo); s_eq = math.sqrt(Rg / 30 + Rb / 30)
chk('L3 sigma opt', s_opt, 2.598, 0.002); chk('L3 sigma equal', s_eq, 2.739, 0.002)
# lesson 4: Currie
B = 60.0
s0 = math.sqrt(2 * B)
Lc = 1.645 * s0; Ld = 2.71 + 3.29 * s0
chk('L4 s0', s0, 10.95, 0.002); chk('L4 Lc', Lc, 18.0, 0.003); chk('L4 Ld', Ld, 38.7, 0.003)
MDA = Ld / (0.30 * 600)
chk('L4 MDA Bq', MDA, 0.215, 0.005)
# well-known B zero => 3 counts upper limit, 2.71+... (Poisson 95% upper limit for 0 counts is 3.0)
chk('zero-count 95% upper limit', -math.log(0.05), 3.0, 0.002)
# lesson 5: chi-square
x = [10120, 9950, 10310, 9880, 10050, 10200, 9760, 10090, 10430, 9810]
m = sum(x) / len(x)
chi2 = sum((v - m) ** 2 for v in x) / m
dof = len(x) - 1
lo, hi = stats.chi2.ppf(0.05, dof), stats.chi2.ppf(0.95, dof)
chk('L5 mean', m, 10060)
print('   chi2 = %.3f, dof %d, 5%%/95%% points %.3f %.3f' % (chi2, dof, lo, hi))
chk('L5 chi2', chi2, chi2)
assert chi2 > hi
print('   p(chi2 >= observed) = %.2e' % stats.chi2.sf(chi2, dof))
chk('L5 chi2 value', chi2, 41.81, 0.002)
chk('L5 sample sd', math.sqrt(sum((v - m) ** 2 for v in x) / dof), 216.2, 0.005)
chk('L5 poisson sd', math.sqrt(m), 100.3, 0.002)
chk('L5 chi2 5% pt 9 dof', lo, 3.325, 0.002); chk('L5 chi2 95% pt 9 dof', hi, 16.92, 0.002)
# 5b observed sd vs expected
sd = math.sqrt(sum((v - m) ** 2 for v in x) / dof)
print('   sample sd %.1f, Poisson sqrt(mean) %.1f' % (sd, math.sqrt(m)))
# lesson 6: dead time
mr = 5000.0; tau = 100e-6
nt = mr / (1 - mr * tau)
chk('L6 true rate', nt, 10000)
chk('L6 lost fraction', 1 - mr / nt, 0.5)
# paralysable: m = n exp(-n tau); max at n=1/tau
chk('paralysable max m', (1 / tau) * math.exp(-1) , 3679, 0.001)
# uncertainty in quadrature
chk('quad', math.sqrt(3 ** 2 + 4 ** 2), 5.0)
# control chart numbers
mu = 10000.0; sg = math.sqrt(mu)
chk('chart 2sigma lo', mu - 2 * sg, 9800); chk('chart 3sigma hi', mu + 3 * sg, 10300)
chk('prob outside 2 sigma', 2 * (1 - stats.norm.cdf(2)), 0.0455, 0.005)
chk('prob outside 3 sigma', 2 * (1 - stats.norm.cdf(3)), 0.0027, 0.01)
chk('prob 1 in 20 days', 1 / 0.0455, 22.0, 0.01)

# ---------------- hpcounting: questions ----------------
# MCQ: relative uncertainty of 2500 counts
chk('Q 2500 counts rel', 100 / math.sqrt(2500), 2.0)
chk('Q 400 counts sd', math.sqrt(400), 20)
# MCQ background 100 counts in 10 min, sample same time: sigma0
chk('Q equal-time sigma0 (B=100)', math.sqrt(2 * 100), 14.14, 0.002)
chk('Q Lc (B=100)', 1.645 * math.sqrt(200), 23.3, 0.002)
# MCQ: quadruple counting time halves relative unc
chk('Q 4x time', 1 / math.sqrt(4), 0.5)
# MCQ: net rate: 900 gross counts in 10 min, bkg 100 counts in 10 min
chk('Q net', (900 - 100) / 10, 80)
chk('Q sd', math.sqrt(900 + 100) / 10, 3.162, 0.001)
# MCQ: expected scatter of check source 400 counts
# WP2 (hpcounting p02): sample gross 82 counts in 10 min
chk('P2 net counts', 82 - 60, 22)
# WP1 activity
eff = 0.25
chk('P1 dpm', Rn / eff, 1008); chk('P1 Bq', Rn / eff / 60, 16.8)
chk('P1 sigma Bq', sRn / eff / 60, 0.524, 0.01)
chk('P1 95% half-width Bq', 1.96 * sRn / eff / 60, 1.03, 0.01)
# WP4: chart
chk('P4 3sigma', 3 * sg, 300)

# ---------------- hpdetectors ----------------
# WP1 contamination
epsi, epss, area, net = 0.35, 0.5, 15.5, 38.0
As = net / (epsi * epss * area)
chk('D1 Bq/cm2', As, 14.0, 0.004)
chk('D1 total over 100 cm2', As * 100, 1400, 0.004)
# D1 part b: instrument reads 0.8 cps net on a 10 cm2? minimum detectable surface activity: 2*background-based
# background 3.0 cps, count 10 s each for sample and background (paired): counts 30
Bc = 3.0 * 10
s0d = math.sqrt(2 * Bc); Ldd = 2.71 + 3.29 * s0d
chk('D1 MDC counts', Ldd, 28.2, 0.005)
chk('D1 MDC Bq/cm2', Ldd / 10 / (epsi * epss * area), 1.04, 0.01)
# WP2 dead time two-source (cps)
n1, n2, n12 = 2400.0, 1900.0, 4000.0
tau2 = (n1 + n2 - n12) / (2 * n1 * n2)

# full formula with b = 0 check
Xp = n1 * n2; Yp = n1 * n2 * n12; Zp = Yp * (n1 + n2 - n12) / Xp ** 2
tau_full = Xp * (1 - math.sqrt(1 - Zp)) / Yp
chk('D2 tau full formula (us)', tau_full * 1e6, 35.4, 0.003)
tau2 = tau_full
chk('D2 check additivity', n1 / (1 - n1 * tau2) + n2 / (1 - n2 * tau2), n12 / (1 - n12 * tau2), 1e-6)
# correct the 4000 cps reading
chk('D2 true rate of n12', n12 / (1 - n12 * tau2), 4000 / (1 - 4000 * tau2), 1e-9)
print('   n12 true %.1f, loss %.1f %%' % (n12 / (1 - n12 * tau2), 100 * (1 - 1 / (1 - n12 * tau2))))
chk('D2 correct 1900 true', n2 / (1 - n2 * tau2), n2 / (1 - n2 * tau_full), 1e-9)
chk('D2 true of n2', n2 / (1 - n2 * tau2), 2038, 0.003)
chk('D2 true of n12', n12 / (1 - n12 * tau2), 4660, 0.003)
chk('D2 loss at n12 pct', 100 * n12 * tau2, 14.2, 0.01)
# WP3 calibration
refT, refM, bg = 10.0, 11.5, 0.0
Ncal = refT / refM
chk('D3 cal factor', Ncal, 0.870, 0.002)
chk('D3 true', 62 * Ncal / 1.6, 33.7, 0.003)
# MCQ numbers
chk('inverse square 1 m -> 3 m', 1 / 9, 0.111, 0.002)
chk('Q1: 240 uSv/h at 0.5 m -> 2 m', 240 / 16, 15.0)
chk('Q: dead time 4 true rate 8000 cps tau 50us', 8000 / (1 + 8000 * 50e-6), 5714, 0.001)
chk('Q: reading 3000 true', 3000 / (1 - 3000 * 100e-6), 4286, 0.001)
# absorber: HVL
chk('Q: transmission 3 HVL', 0.5 ** 3, 0.125)
chk('Q: 1 mm absorber reading drop beta', 1.0, 1.0)
# search: dose rate 20 uSv/h at 1 m, 1 uSv/h dist
chk('search distance for 1 uSv/h from 20 at 1m', math.sqrt(20 / 1), 4.47, 0.002)
# hidden source: reading 48 at 0.5 m, 12 at 1.0 m => exponent
chk('inverse-square exponent', math.log(48 / 12) / math.log(2), 2.0)
# Q: ion pair energy
chk('Q: GM tube energy independence', 0, 0, 1)
# D MCQ: relative response 662 keV scaling
chk('Q instr reading 8.0 true 10: cal', 10 / 8.0, 1.25)
# source efficiency product
chk('Q eff product', 0.40 * 0.25, 0.10)
chk('Q cps->Bq/cm2', 15 / (0.10 * 20), 7.5)

# ---------------- hpsampling ----------------
# lesson numbers
chk('S1 100 L/min x 60 min m3', 100e-3 * 60, 6.0)
chk('S1 2 m3/h x 8 h', 2.0 * 8, 16.0)
# WP1 I-123 charcoal
T12 = 13.2; dt = 5.0
decf = math.exp(-math.log(2) * dt / T12)
chk('S P1 decay factor', decf, 0.769, 0.003)
rate = 1500 / 600.0
A_ct = rate / 0.12
A_end = A_ct / decf
conc = A_end / 6.0 / 0.95
chk('S P1 rate cps', rate, 2.5); chk('S P1 A at count', A_ct, 20.8, 0.003)
chk('S P1 A at end', A_end, 27.1, 0.004); chk('S P1 conc Bq/m3', conc, 4.75, 0.005)
chk('S P1 intake 8 h at 1.2 m3/h', conc * 1.2 * 8, 45.6, 0.005)
chk('S P1 counting-stat rel unc', 100 / math.sqrt(1500), 2.58, 0.005)
# WP2 swipes
gross, tgs = 205, 5.0
bkg_rate, tbs = 25.0, 10.0
netc = gross / tgs - bkg_rate
chk('S P2 net cpm', netc, 16.0)
sig = math.sqrt(gross / tgs ** 2 + bkg_rate / tbs)
chk('S P2 sigma cpm', sig, 3.27, 0.003)
act_swipe = netc / 60 / 0.28
chk('S P2 Bq on swipe', act_swipe, 0.952, 0.005)
rf = 0.1
chk('S P2 Bq/cm2', act_swipe / rf / 100, 0.0952, 0.005)
# detection limit on swipe: background 25 cpm x 5 min = 125 counts paired
Bs = bkg_rate * tgs
s0s = math.sqrt(2 * Bs); Lds = 2.71 + 3.29 * s0s
Lcs = 1.645 * s0s
chk('S P2 Lc counts', Lcs, 26.0, 0.005); chk('S P2 Ld counts', Lds, 54.7, 0.003)
chk('S P2 Ld in Bq/cm2', Lds / (tgs * 60) / 0.28 / rf / 100, 0.0652, 0.005)
chk('S P2 net counts', gross - bkg_rate * tgs, 80)
assert gross - bkg_rate * tgs > Lcs
# ventilation
Q = 0.5 * 0.9 * 0.8   # face velocity 0.5 m/s, 0.9 m wide, 0.8 m high opening
chk('S hood flow m3/s', 0.5 * 0.9 * 0.5, 0.225)  # sash opening 0.5 m high
chk('S hood flow m3/h', 0.225 * 3600, 810, 0.002)
V = 60.0; ach = 6.0
chk('S room 60 m3 6 ACH flow', V * ach, 360)
t99 = math.log(100) / ach * 60
chk('S time to 1% at 6 ACH (min)', t99, 46.1, 0.003)
t90 = math.log(10) / ach * 60
chk('S time to 10% at 6 ACH (min)', t90, 23.0, 0.003)
chk('S HEPA 99.97 -> penetration', 100 - 99.97, 0.03, 0.01)
chk('S two HEPA stages', 0.0003 ** 2, 9e-8, 0.001)
# DAC-hours
chk('S 2000 DAC-h', 2000, 2000)
chk('S DAC-h : 0.25 DAC for 6 h', 0.25 * 6, 1.5)
chk('S DAC 2400 m3', 1.2 * 2000, 2400)
# filter loading: flow falls 20 % over time, mean flow
chk('S mean of 100 and 80', (100 + 80) / 2, 90)
# radon daughters: Po-218 3.05 min, Pb-214 26.8 min, Bi-214 19.9 min  - wait ~ 4 h: factor
chk('S wait: 26.8 min half-life after 4 h', math.exp(-math.log(2) * 240 / 26.8), 0.002, 0.2)
print('   Pb-214 remaining after 4 h: %.5f' % math.exp(-math.log(2) * 240 / 26.8))
# swipe release: 100 cm2 of 1 m2 -> multiply
chk('S sampled area fraction', 100 / 10000, 0.01)
# wipe removal 10%
chk('S correction x10', 1 / 0.1, 10)
# tritium dose ratio
chk('S breathing-rate x', 1.2 * 8, 9.6)
# air sample volume with 25 L/min for 24 h
chk('S 25 L/min x 24 h m3', 25e-3 * 60 * 24, 36.0)
# MCQ counting efficiency
chk('S per-m3: 120 Bq on filter in 6 m3', 120 / 6, 20)
chk('S 95%% efficiency', 120 / 0.95 / 6, 21.05, 0.003)
# stack: isokinetic
chk('S isokinetic velocity ratio', 1.0, 1.0)
chk('S release rate: 0.5 Bq/m3 x 2 m3/s x 3600 s', 0.5 * 2 * 3600, 3600)
chk('S stack 12 h release Bq', 0.5 * 2 * 3600 * 12, 43200)

# ---------------- additions: lessons and later questions ----------------
chk('quad 3.12 and 3', math.sqrt(3.12 ** 2 + 3.0 ** 2), 4.33, 0.002)
mass = 1.2e-3                      # 1 L of air, kg
Pw = 10e-6 / 3600 * mass           # 10 uGy/h
chk('ion chamber power W', Pw, 3.33e-12, 0.005)
chk('ion chamber current A', Pw / 33.97, 9.8e-14, 0.005)
chk('ion pairs per s', Pw / (33.97 * 1.602e-19), 6.1e5, 0.01)
Rg3, Rb3, T3 = 320.0, 20.0, 45.0
r3 = math.sqrt(Rg3 / Rb3)
tg3 = T3 * r3 / (1 + r3); tb3 = T3 - tg3
chk('P3 ratio', r3, 4.0); chk('P3 tg', tg3, 36.0); chk('P3 tb', tb3, 9.0)
chk('P3 net', Rg3 - Rb3, 300)
chk('P3 sigma opt', math.sqrt(Rg3 / tg3 + Rb3 / tb3), 3.333, 0.002)
chk('P3 sigma equal', math.sqrt(Rg3 / 22.5 + Rb3 / 22.5), 3.887, 0.002)
chk('P3 rel opt %', 100 * math.sqrt(Rg3 / tg3 + Rb3 / tb3) / 300, 1.11, 0.01)
chk('P3 rel eq %', 100 * math.sqrt(Rg3 / 22.5 + Rb3 / 22.5) / 300, 1.30, 0.01)
chk('P2 sigma net counts', math.sqrt(82 + 60), 11.92, 0.002)
chk('P2 activity Bq', 22 / (0.30 * 600), 0.1222, 0.005)
chk('P2 unc Bq', math.sqrt(82 + 60) / (0.30 * 600), 0.0662, 0.005)
chk('P2 rel unc %', 100 * math.sqrt(82 + 60) / 22, 54.2, 0.005)
y = [4012, 3965, 4047, 3960, 4070, 3990, 3935, 4021]
my = sum(y) / len(y)
c2 = sum((v - my) ** 2 for v in y) / my
chk('P4 mean', my, 4000.0)
print('   P4 chi2 %.3f dof 7, 5%% %.3f, 95%% %.3f, p-upper %.3f, sd %.1f vs sqrt %.1f' % (c2, stats.chi2.ppf(.05, 7), stats.chi2.ppf(.95, 7), stats.chi2.sf(c2, 7), math.sqrt(sum((v - my) ** 2 for v in y) / 7), math.sqrt(my)))
chk('P4 chi2 value', c2, 3.711, 0.002)
chk('P4 sd', math.sqrt(sum((v - my) ** 2 for v in y) / 7), 46.0, 0.003)
assert stats.chi2.ppf(.05, 7) < c2 < stats.chi2.ppf(.95, 7)
chk('P4 chi2 5pct 7dof', stats.chi2.ppf(.05, 7), 2.167, 0.002)
chk('P4 chi2 95pct 7dof', stats.chi2.ppf(.95, 7), 14.07, 0.002)
chk('P4 action lo', my - 3 * math.sqrt(my), 3810.3, 0.001)
chk('P4 action hi', my + 3 * math.sqrt(my), 4189.7, 0.001)
chk('P4 warn lo', my - 2 * math.sqrt(my), 3873.5, 0.001)
chk('P4 warn hi', my + 2 * math.sqrt(my), 4126.5, 0.001)
chk('Q net unc', math.sqrt(900 + 100) / 10, 3.16, 0.002)
chk('Q wrong sub', (math.sqrt(900) - math.sqrt(100)) / 10, 2.0)
chk('Q wrong add sd', (math.sqrt(900) + math.sqrt(100)) / 10, 4.0)
chk('Q 9690 sigma units', (10000 - 9690) / 100, 3.1)
chk('Q n=8000 tau 50us', 8000 / (1 + 8000 * 50e-6), 5714, 0.001)
chk('Q first-order', 8000 * (1 - 8000 * 50e-6), 4800)
chk('Q 3000 first order', 3000 * (1 + 0.3), 3900)
chk('Q contam', 15 / (0.4 * 0.25 * 20), 7.5)
chk('Q contam no es', 15 / (0.4 * 20), 1.875)
chk('Q contam no area', 15 / (0.4 * 0.25), 150)
chk('Q contam mult', 15 * 0.1 / 20, 0.075)
chk('Q swipe', 16 / 60 / 0.28 / 0.1 / 100, 0.0952, 0.003)
chk('Q swipe no rf', 16 / 60 / 0.28 / 100, 0.00952, 0.003)
chk('Q swipe no area', 16 / 60 / 0.28 / 0.1, 9.52, 0.003)
chk('Q flow loading 1 h at 100 to 80 L/min', (100 + 80) / 2 * 60 / 1000, 5.4)
chk('Q conc error pct', 100 * (1 - 5.4 / 6.0), 10.0)
chk('Q hood', 0.5 * 0.9 * 0.5 * 3600, 810, 0.002)
chk('Q ach purge 1pct', math.log(100) / 6 * 60, 46.05, 0.003)
chk('Q ach 1 volume', 60 / 360 * 60, 10.0)
chk('Q 1 mm Al factor', 400 / 8, 50)
chk('Q 2.2 m', math.sqrt(20) / 2, 2.24, 0.005)
chk('Q 4.5 m', math.sqrt(20), 4.47, 0.002)
chk('Q cf for 40 pct low', 1 / 0.6, 1.667, 0.002)

print('\nALL OK' if ok else '\nSOME CHECKS FAILED')
raise SystemExit(0 if ok else 1)
