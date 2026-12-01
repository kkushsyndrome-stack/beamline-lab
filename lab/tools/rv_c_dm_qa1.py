"""Independent recomputation of every number in package c_dm_qa1 (examiner's check; writes nothing)."""
import math
import statistics as st

ok = True


def chk(name, value, expect, tol=0.006):
    global ok
    good = abs(value - expect) <= tol * max(1.0, abs(expect))
    ok &= good
    print(('ok   ' if good else 'FAIL ') + name + ': computed %.5g, text %.5g' % (value, expect))


# ---- GSDF (DICOM PS3.14 / TG18 eq. 6) ----
A, B, C, D, E, F, G, H, K, M = (-1.3011877, -2.584019e-2, 8.0242636e-2, -1.0320229e-1, 1.3646699e-1,
                                2.8745620e-2, -2.5468404e-2, -3.1978977e-3, 1.2992634e-4, 1.3635334e-3)


def lum(j):
    x = math.log(j)
    num = A + C * x + E * x ** 2 + G * x ** 3 + M * x ** 4
    den = 1 + B * x + D * x ** 2 + F * x ** 3 + H * x ** 4 + K * x ** 5
    return 10 ** (num / den)


def jidx(L):
    lo, hi = 1.0, 1023.0
    for _ in range(80):
        mid = (lo + hi) / 2
        if lum(mid) < L:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


# ---- qaxray lesson ----
r = [0.512, 0.508, 0.515, 0.511, 0.509]
chk('mean', st.mean(r), 0.511)
chk('sd', st.stdev(r), 0.0027, 0.03)
chk('CV', st.stdev(r) / st.mean(r), 0.0054, 0.02)
a, b = 1.02 / 10, 2.00 / 20
chk('kerma per mAs a', a, 0.102)
chk('kerma per mAs b', b, 0.100)
chk('linearity', abs(a - b) / (a + b), 0.0099, 0.01)


def hvl(x0, xa, ta, xb, tb):
    return (ta * math.log(2 * xb / x0) - tb * math.log(2 * xa / x0)) / math.log(xb / xa)


h = hvl(8.00, 4.65, 2.0, 3.62, 3.0)
chk('lesson HVL', h, 2.60, 0.005)
chk('lesson mu per mm', math.log(2) / 2.60, 0.27, 0.01)
h2 = hvl(12.80, 7.20, 2.0, 5.55, 3.0)
chk('p01 HVL', h2, 2.45, 0.003)
chk('p01 mu per mm', math.log(2) / h2, 0.283, 0.005)
chk('p01 transmission 2.5 mm', math.exp(-math.log(2) / h2 * 2.5), 0.49, 0.01)
chk('p01 mu 1.9 mm', math.log(2) / 1.9, 0.365, 0.005)
lin = 2.0 + (7.20 - 12.80 / 2) / (7.20 - 5.55) * 1.0
chk('p01 linear interpolation HVL', lin, 2.48, 0.005)
chk('p01 fall per mm 0-2', math.log(12.80 / 7.20) / 2, 0.288, 0.005)
chk('p01 fall per mm 2-3', math.log(7.20 / 5.55), 0.260, 0.005)
chk('p01 ln 2Xb/X0 x 2', 2.0 * math.log(11.10 / 12.80), -0.2850, 0.003)
chk('p01 ln 2Xa/X0 x 3', 3.0 * math.log(14.40 / 12.80), 0.3533, 0.003)
chk('collimation total %SID', (0.9 + 0.6) / 100 * 100, 1.5)
chk('DI -', 10 * math.log10(1.0), 0.0)
chk('DI +1 signal %', (10 ** 0.1 - 1) * 100, 26, 0.02)
chk('DI -1 signal %', (1 - 10 ** -0.1) * 100, 21, 0.03)
chk('DI 320/400', 10 * math.log10(320 / 400), -0.97, 0.005)
chk('EI 320/400 under %', (1 - 320 / 400) * 100, 20)
chk('fluoro inverse square', 18 * (60 / 85) ** 2, 8.97, 0.003)
chk('CT ROI 10%', 0.10 * 200, 20)
chk('CT ROI 40%', 0.40 * 200, 80)
chk('CT noise band lo', 4.0 * 0.75, 3.0)
chk('CT noise band hi', 4.0 * 1.25, 5.0)
chk('noise 1/sqrt2', 1 / math.sqrt(2), 0.71, 0.01)
chk('reject rate', 14 / 220 * 100, 6.4, 0.01)
# mammography window
chk('mam lo', 29 / 100 + 0.03, 0.32)
chk('mam hi', 29 / 100 + 0.30, 0.59)

# ---- qaxray bank ----
chk('dqa-006 L', abs(0.100 - 0.093) / (0.100 + 0.093), 0.036, 0.01)
chk('dqa-006 /first', 0.007 / 0.100, 0.070)
chk('dqa-006 /second', 0.007 / 0.093, 0.073, 0.01)
chk('dqa-007 DI', 10 * math.log10(400 / 250), 2.0, 0.03)
chk('dqa-007 ratio', 400 / 250, 1.6)
chk('dqa-011 exposure', 25 / 1480 * 100, 1.7, 0.01)
chk('dqa-011 total', 96 / 1480 * 100, 6.5, 0.01)
chk('dqa-011 positioning', 41 / 1480 * 100, 2.8, 0.012)
chk('dqa-011 share', 25 / 96 * 100, 26, 0.01)
chk('dqa-005 cv', st.stdev(r) / st.mean(r), 0.0054, 0.02)
# p02
chk('p02 repeat', 42 / 1040 * 100, 4.0, 0.01)
chk('p02 thickness error', 51 - 45, 6)
# p03
chk('p03 CT number diff', 4.2 - 0.5, 3.7)
chk('p03 noise pct', (5.3 - 4.0) / 4.0 * 100, 32.5, 0.005)
for e, t_ in zip([1.9, 3.1, 6.0, -6.6], [2.3, 1.1, 1.8, 10.8]):
    chk('p03 edge %.1f' % e, abs(4.2 - e), t_)
chk('p03 CTDI pct measured', (12.0 - 9.4) / 9.4 * 100, 27.7, 0.005)
chk('p03 CTDI pct displayed', (12.0 - 9.4) / 12.0 * 100, 21.7, 0.005)

# ---- qamrus lesson ----
gam = 42.576e6
chk('Larmor 3T MHz', gam * 3.0 / 1e6, 127.73, 0.001)
chk('1 ppm 3T Hz', gam * 3.0 / 1e6, 127.7, 0.002)
chk('FWHM 30 Hz at 3T ppm', 30 / (gam * 3.0), 0.23e-6, 0.02)
chk('drift ppm/day', 67 / (gam * 3.0) * 1e6, 0.52, 0.01)
for ang, v in [(20, 0.34), (50, 0.77), (90, 1.0), (130, 0.77)]:
    chk('sin %d' % ang, math.sin(math.radians(ang)), v, 0.01)
chk('GD 1.6%', 100 * (190 - 187.0) / 187.0, 1.6, 0.01)
chk('slice thickness G, df', 2130 / (gam * 10e-3) * 1e3, 5.0, 0.005)
chk('ramps 52.0 47.5', 52.0 * 47.5 / (5 * (52.0 + 47.5)), 4.96, 0.002)
chk('NEMA SNR', math.sqrt(2) * 812.6 / 5.9, 194.8, 0.002)
chk('ACR pixel mm', 250 / 256, 0.98, 0.005)
# ultrasound
lam = 1540 / 5e6 * 1e3
chk('lambda 5 MHz mm', lam, 0.308, 0.005)
chk('SPL 3 cycles mm', 3 * lam, 0.92, 0.005)
chk('axial res mm', 3 * lam / 2, 0.46, 0.005)
chk('depth over-read', 1540 / 1450, 1.062, 0.002)
chk('Doppler shift Hz', 2 * 5e6 * 0.5 * math.cos(math.radians(60)) / 1540, 1623, 0.002)
chk('string -8%', (0.46 - 0.50) / 0.50 * 100, -8)
chk('angle error 60 v 70', math.cos(math.radians(60)) / math.cos(math.radians(70)), 1.46, 0.003)
# display
chk('worked Lmax prime', 380 + 0.35, 380.35)
chk('worked Lmin prime', 0.82 + 0.35, 1.17)
chk('worked LR prime', 380.35 / 1.17, 325, 0.005)
j100, j350 = jidx(100), jidx(350)
chk('GSDF j(100)', j100, 476, 0.004)
chk('GSDF j(350)', j350, 653, 0.004)
chk('GSDF diff', j350 - j100, 177, 0.01)
for Lx in (100, 5):
    dj = (lum(jidx(Lx) + 0.5) - lum(jidx(Lx) - 0.5)) / Lx * 100
    print('     one JND at %g cd/m2 = %.3f %% of luminance' % (Lx, dj))
j_lo, j_hi = jidx(1.17), jidx(380.35)
chk('p05 j(1.17)', j_lo, 78.2, 0.003)
chk('p05 j(380.35)', j_hi, 665.3, 0.003)
chk('p05 span', j_hi - j_lo, 587, 0.003)
chk('p05 per step', (j_hi - j_lo) / 255, 2.3, 0.01)
chk('p05 lamb limit', 0.25 * 0.82, 0.205)
chk('Rd example lux', 0.25 * 1.0 / 0.02, 12.5)
chk('dqa-019 Lmin/1.5', 0.9 / 1.5, 0.6)
chk('p05 lamb limit 2', 0.82 / 1.5, 0.55, 0.005)
chk('nonuniformity', 200 * (168 - 141) / (168 + 141), 17.5, 0.005)
print('     GSDF range: L(1)=%.4f, L(1023)=%.1f' % (lum(1), lum(1023)))

# ---- qamrus bank ----
chk('dqa-013', 30 / (gam * 1.5) * 1e6, 0.47, 0.01)
chk('dqa-013 alt', 30 / gam * 1e6, 0.70, 0.01)
chk('dqa-013 alt 3T', 30 / (gam * 3) * 1e6, 0.23, 0.02)
chk('dqa-013 1ppm 1.5T Hz', gam * 1.5 / 1e6, 63.9, 0.002)
chk('dqa-015 PIU', 100 * (1 - (1050 - 940) / (1050 + 940)), 94.5, 0.002)
chk('dqa-015 /Smax', 100 * (1 - (1050 - 940) / 1050), 89.5, 0.002)
chk('dqa-015 ratio', 100 * 1050 / 940, 111.7, 0.002)
chk('dqa-019 Lmax', 350 + 0.7, 350.7)
chk('dqa-019 Lmin', 0.9 + 0.7, 1.6)
chk('dqa-019 LR', 350.7 / 1.6, 219, 0.003)
chk('dqa-019 no ambient', 350 / 0.9, 389, 0.003)
chk('dqa-020', 100 * 1540 / 1450, 106, 0.01)
chk('dqa-020 inv', 100 * 1450 / 1540, 94, 0.005)
# p04
chk('p04 thickness', 52.0 * 47.5 / (5 * 99.5), 4.96, 0.002)
chk('p04 thickness %', (4.9648 - 5) / 5 * 100, -0.7, 0.05)
chk('p04 SNR', math.sqrt(2) * 812.6 / 5.9, 194.8, 0.002)
chk('p04 PIU', 100 * (1 - (612 - 523) / (612 + 523)), 92.2, 0.002)
chk('p04 ghost', abs((3.0 + 3.4) - (5.8 + 6.2)) / (2 * 800) * 100, 0.35, 0.01)
chk('p04 GD', 100 * (190 - 187.5) / 187.5, 1.33, 0.005)

print('\nALL OK' if ok else '\nFAILURES')
