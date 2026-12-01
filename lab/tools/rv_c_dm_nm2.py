"""Independent re-computation of every number in package c_dm_nm2 (review script; does not touch the bank).
Run: py -3 tools/rv_c_dm_nm2.py
Half-lives from the LNHB tables in the notes folder: F-18 1.82890 h, Tc-99m 6.0067 h, I-131 8.0233 d, Y-90 2.6684 d.
"""
import math

LN2 = math.log(2)
F18, TC, I131, Y90 = 1.82890, 6.0067, 8.0233, 2.6684   # F18, TC in h; I131, Y90 in d
EJ = 1.602e-13                                          # J per MeV
fails = []


def chk(name, got, want, tol=0.006):
    ok = abs(got - want) <= tol * max(abs(want), 1e-12)
    print(('ok   ' if ok else 'FAIL ') + name + ': got %.5g, text %.5g' % (got, want))
    if not ok:
        fails.append(name)


print('--- nmquant lessons')
chk('sens 37 MBq 1.11e6/300s', 1110000 / 300 / 37.0, 100)
chk('conjugate view MBq', math.sqrt(180 * 80 * math.exp(0.15 * 20)) / 100, 5.38)
chk('transmission 10 cm 140 keV', math.exp(-1.5), 0.22, 0.02)
chk('transmission 10 cm 511 keV', math.exp(-0.96), 0.38, 0.01)
chk('dead time loss', 1 - math.exp(-1e5 * 1e-6), 0.095)
lam_tc = LN2 / (TC * 60)
res = 3.2 * math.exp(lam_tc * 20)
chk('residual back-decayed', res, 3.33, 0.01)
net = 148.0 - res
chk('net into phantom', net, 144.7)
at_scan = net * math.exp(-lam_tc * 90)
chk('at scan 121.7', at_scan, 121.7)
conc = at_scan / 6800
chk('conc MBq/mL', conc, 0.01789)
chk('cps/mL', 0.115 / 0.064, 1.797)
CF = (0.115 / 0.064) / conc
chk('CF', CF, 100.4)
lesion = 0.250 / 0.064 / CF
chk('lesion MBq/mL', lesion, 0.0389)
chk('lesion RC', lesion / 0.70, 0.0556)
chk('lesion activity', lesion / 0.70 * 18, 1.00)
chk('SUV 8 kBq/mL 300 MBq 75 kg', 8000 / (300e6 / 75000), 2.0)
chk('Ki', 0.08 * 0.04 / 0.16, 0.020)
chk('DICOM 1840*12.5', 1840 * 12.5, 23000)
chk('DMSA left %', 4800 / 8000 * 100, 60)
f18_60 = 2 ** (-60 / (F18 * 60))
print('F-18 remaining after 60 min: %.5f' % f18_60)
chk('F-18 remaining %', f18_60 * 100, 68.5, 0.002)
chk('noise 10000', 100 / math.sqrt(10000), 1.0)
chk('noise 400', 100 / math.sqrt(400), 5.0)
chk('half time noise', 1 / math.sqrt(0.5) - 1, 0.41, 0.02)

print('--- nmquant MC / wp')
chk('mc008 SUV', 6000 / (240e6 / 60000), 1.5)
chk('mc010 activity', 300 * f18_60, 205, 0.003)
chk('mc010 90 min', 300 * 2 ** (-90 / (F18 * 60)), 170, 0.003)
lam18 = LN2 / (F18 * 60)       # per min
s = 320 * math.exp(-lam18 * 10)
r = 14 * math.exp(lam18 * 5)
chk('p01 syringe at 09:00', s, 300.4)
chk('p01 residual at 09:00', r, 14.45)
a0 = s - r
chk('p01 net', a0, 286.0)
a10 = a0 * math.exp(-lam18 * 60)
chk('p01 at 10:00', a10, 195.8)
suv = 12.4e3 * 78000 / (a10 * 1e6)
chk('p01 SUV', suv, 4.94)
suv_d = 12.4e3 * 78000 / 320e6
chk('p01 SUV d', suv_d, 3.02)
chk('p01 under %', (suv - suv_d) / suv * 100, 39, 0.02)
chk('p01 residual only SUV', 12.4e3 * 78000 / (a0 * 1e6), 3.38)
# p02
lam = LN2 / (TC * 60)
res2 = 4.1 * math.exp(lam * 15)
net2 = 185.0 - res2
a2 = net2 * math.exp(-lam * 90)
chk('p02 residual', res2, 4.22)
chk('p02 at scan', a2, 152.05)
c2 = a2 / 5600
cps_ml = 0.135 / 0.125
CF2 = cps_ml / c2
chk('p02 CF', CF2, 39.8)
t_ml = 0.410 / 0.125 / CF2
chk('p02 tumour MBq/mL raw', t_ml, 0.0825)
chk('p02 tumour MBq/mL RC', t_ml / 0.8, 0.1031)
chk('p02 tumour MBq', t_ml / 0.8 * 12.0, 1.24)
chk('p02 no RC', t_ml * 12.0, 0.99)
# p03 Patlak
pts = [(1, .33), (3, .49), (10, .80), (20, 1.05), (30, 1.30), (40, 1.55)]


def fit(p):
    n = len(p)
    sx = sum(x for x, _ in p); sy = sum(y for _, y in p)
    sxx = sum(x * x for x, _ in p); sxy = sum(x * y for x, y in p)
    m = (n * sxy - sx * sy) / (n * sxx - sx * sx)
    return m, (sy - m * sx) / n


m4, b4 = fit(pts[2:])
m6, b6 = fit(pts)
chk('p03 slope last four', m4, 0.025)
chk('p03 intercept', b4, 0.55)
print('p03 all six points: slope %.4f intercept %.3f (early points RAISE the slope)' % (m6, b6))
chk('p03 MRglu', m4 * 5.4 / 0.80, 0.169)

print('--- nmtherapy')
teff = I131 * 6.0 / (I131 + 6.0)
chk('Teff I-131 / 6 d', teff, 3.43)
chk('thyroid 5.55 MBq/g', 5.55 * 30 / 0.55, 303)
chk('Y-90 two half-lives', 2 * Y90, 5.34)
print('Y-90 remaining after 5 half-lives: %.4f (13.3 d)' % 2 ** -5)
chk('Lu-177 a week', 2 ** (-7 / 6.65), 0.48)
chk('A-tilde 100 MBq U .5 Teff 4 d', 1.4427 * 4 * 0.5 * 100, 288.5)
At = 30 * 1.4427 * 100
chk('tumour A-tilde', At, 4328)
S = 0.147 * EJ / 0.010 * 1e6 * 3600
chk('S tumour mGy/MBq h', S * 1e3, 8.48)
chk('tumour dose Gy', At * S, 36.7)
chk('release 40 uSv/h 96 h', 40 * 1.4427 * 96 * 0.25, 1385)
chk('nurse 10 min', 20 * 4 * 10 / 60, 13.3)
chk('30 uSv/h 5 d', 30 * 1.4427 * 120 * 0.25, 1298)
chk('limit for 1 mSv', 1000 / (1.4427 * 120 * 0.25), 23.1)
chk('E=1', 30 * 1.4427 * 120, 5194)
print('Y-90 Gy kg / GBq (E=0.9337 MeV): %.2f ; (0.93 MeV): %.2f' % (
    1e9 * 1.4427 * Y90 * 86400 * 0.9337 * EJ, 1e9 * 1.4427 * Y90 * 86400 * 0.93 * EJ))
print('--- nmtherapy MC / wp')
chk('mc019 lung', 2.0 * 0.06 * 49.7 / 1.0, 6.0, 0.01)
chk('mc019 no shunt', 2.0 * 49.7, 99, 0.01)
chk('mc019 half mass', 2.0 * 0.06 * 49.7 / 0.5, 12, 0.01)
chk('mc020 no occ', 40 * 1.4427 * 96, 5540)
chk('mc020 no 1.4427', 40 * 96 * 0.25, 960)
chk('mc020 physical', 40 * 1.4427 * I131 * 24 * 0.25, 2780, 0.01)
teff4 = I131 * 6.0 / (I131 + 6.0)
U = 0.55
Atil = 1.4427 * teff4 * U
chk('p04 Teff', teff4, 3.433)
chk('p04 A-tilde per MBq', Atil, 2.724)
dec = Atil * 86400 * 1e6
chk('p04 decays', dec, 2.353e11)
E = 0.182 * EJ
chk('p04 J/MBq', dec * E, 6.86e-3)
dpm = dec * E / 0.025
chk('p04 Gy/MBq', dpm, 0.2745)
chk('p04 activity', 120 / dpm, 437)
chk('p04 +10%', 120 / (dpm * 1.1), 397)
l = math.log(148 / 77.7) / 72
chk('p05 lambda', l, 0.008949)
chk('p05 Teff', LN2 / l, 77.5)
a0k = 148 * math.exp(l * 24)
chk('p05 A0', a0k, 183.5)
atk = a0k / l
chk('p05 A-tilde', atk, 20500)
Sk = 0.147 * EJ / 0.310 * 1e6 * 3600 * 1e3
chk('p05 S mGy/MBq h', Sk, 0.2735)
Dk = atk * Sk / 1e3
chk('p05 dose per cycle', Dk, 5.61)
print('p05 cycles in 23 Gy: %.2f' % (23 / Dk))
print('p05 biological half-life from Teff=77.45 h and Tp=159.5 h: %.0f h' % (1 / (1 / 77.45 - 1 / (6.647 * 24))))

print('--- nmprotection')
chk('F-18 370 MBq at 10 cm', 0.143 * 370 / 0.01 / 1000, 5.29)
chk('at 30 cm', 0.143 * 370 / 0.09 / 1000, 0.588)
lam = LN2 / F18
chk('lambda F-18 /h', lam, 0.379)
teffp = (1 - math.exp(-lam)) / lam
chk('t_eff 1 h', teffp, 0.832)
chk('dose 1 h 1 m', 0.143 * 370 * teffp, 44)
chk('wipe net cps', 400 / 60, 6.67)
chk('wipe Cs', 400 / 60 / 0.25 / 0.10 / 100, 2.67)
chk('10 half-lives F-18', 10 * F18, 18.3)
chk('10 half-lives Tc', 10 * TC, 60.1)
chk('10 half-lives I-131', 10 * I131, 80.2)
chk('waste factor', 450 / 0.8, 562.5)
chk('waste half-lives', math.log2(562.5), 9.14)
chk('waste hold h', math.log2(562.5) * TC, 54.9)
chk('therapy room rate', 0.06 * 3700 / 2.5 ** 2, 35.5)
lamr = LN2 / 60
integ = (1 - math.exp(-lamr * 72)) / lamr
chk('integral 72 h', integ, 48.9)
dr = 0.06 * 3700 / 2.5 ** 2 * integ
chk('unshielded I-131 room', dr, 1736)
B = 300 / dr
chk('B', B, 0.173)
n = math.log10(1 / B)
chk('TVL count', n, 0.763, 0.01)
print('concrete thickness: TVL 22 cm -> %.1f cm ; TVL 12 cm -> %.1f cm' % (n * 22, n * 12))
chk('fixed spot factor', math.log2(10), 3.32)
chk('fixed spot days', math.log2(10) * I131, 26.7)
chk('GM probe', 130 / (0.15 * 20), 43, 0.01)
chk('syringe 30 s', 0.588 * 30 / 3600 * 1000, 4.9)

print('--- nmprotection MC / wp')
chk('mc027 net cps', 540 / 60, 9.0)
chk('mc027 Cs', 540 / 60 / 0.2 / 0.1 / 100, 4.5)
chk('mc027 cpm as cps', 540 / 0.2 / 0.1 / 100, 270)
chk('mc027 swab Bq', 540 / 60 / 0.2, 45)
chk('mc027 no removal frac', 540 / 60 / 0.2 / 100, 0.45)
chk('mc028 factor', math.log2(740), 9.53)
chk('mc028 hold', math.log2(740) * F18, 17.4)
chk('mc029 no decay', 0.143 * 370, 53)
chk('mc029 end activity', 0.143 * 370 * math.exp(-lam), 36, 0.01)
chk('p07 per patient', 0.143 * 370 * teffp / 4, 11.0)
w = 25 * 0.143 * 370 * teffp / 4
chk('p07 weekly uSv', w, 275)
B7 = 20 / w
chk('p07 B', B7, 0.0727)
n7 = math.log10(1 / B7)
chk('p07 TVLs', n7, 1.139)
chk('p07 mm Pb', n7 * 17, 19.4)
w0 = 25 * 0.143 * 370 / 4
chk('p07 no decay weekly', w0, 331)
print('p07 no decay: B %.4f, %.1f mm' % (20 / w0, math.log10(w0 / 20) * 17))
chk('p09 48 h MBq', 450 * 2 ** (-48 / TC), 1.77)
chk('p09 48 h Bq/g', 450 * 2 ** (-48 / TC) * 1e6 / 8000, 221)
chk('p09 ten half-lives Bq/g', 450 / 1024 * 1e6 / 8000, 54.9)
chk('p08 start-rate x72', 35.5 * 72, 2556)
chk('p08 ratio', 35.5 * 72 / dr, 1.5, 0.03)

print('--- reference values read in this review (NIST XCOM tables, 1 Dec 2026)')
# concrete (ordinary) mu/rho at 0.3 and 0.4 MeV: 0.1097, 0.09783 cm2/g; lead at 0.5 MeV 0.1614 cm2/g
mur = math.exp(math.log(0.1097) + (math.log(0.364 / 0.3) / math.log(0.4 / 0.3)) * (math.log(0.09783) - math.log(0.1097)))
mu = mur * 2.35
print('364 keV concrete 2.35 g/cm3: mu/rho %.4f cm2/g, narrow-beam TVL %.1f cm' % (mur, math.log(10) / mu))
print('511 keV lead: narrow-beam TVL %.1f mm' % (math.log(10) / (0.1614 * 11.35) * 10))
print('\nFAILS:', fails or 'none')
