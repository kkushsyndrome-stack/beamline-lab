# Arithmetic checks for the package c_dm_nm1 (radionuclides, gammaspect, petphysics).
# Run from the lab folder:  py -3 tools/t_c_dm_nm1.py
# Prints each number used in lessons and questions and checks it against the rounded value written there.
# It does not write the bank file.
import math
ln2 = math.log(2)
bad = 0


def chk(name, val, expect, tol=0.005):
    global bad
    ok = (abs(val - expect) <= tol * max(abs(expect), 1e-12)) if tol else (val == expect)
    print(('ok   ' if ok else 'FAIL ') + name + ' = ' + format(val, '.6g') + '  (text: ' + str(expect) + ')')
    if not ok:
        bad += 1


def lam(T):
    return ln2 / T


def decay(A0, t, T):
    return A0 * math.exp(-ln2 * t / T)


# ---------------- radionuclides
chk('Teff 6 h, 24 h', 1 / (1 / 6 + 1 / 24), 4.8)
chk('F18 740 after 90 min', decay(740, 90, 109.77), 419, 0.003)
chk('F18 decay factor 90 min', math.exp(-ln2 * 90 / 109.77), 0.567, 0.002)
chk('I131 Teff', 1 / (1 / 8.02 + 1 / 80), 7.29, 0.005)
chk('2mec2', 2 * 0.511, 1.022, 0.001)
T1, T2 = 66.0, 6.0
l1, l2 = lam(T1), lam(T2)


def tc(A1, t, br=0.88):
    return br * A1 * l2 / (l2 - l1) * (math.exp(-l1 * t) - math.exp(-l2 * t))


chk('Tc at 24 h from 20 GBq Mo', tc(20, 24), 13.84, 0.005)
tmax = math.log(l2 / l1) / (l2 - l1)
chk('tmax (Tc growth)', tmax, 22.8, 0.005)
chk('Mo99 after 24 h', decay(20, 24, T1), 15.5, 0.005)
chk('eluted 85%', 0.85 * tc(20, 24), 11.76, 0.005)
chk('eluted decayed 3 h', 0.85 * tc(20, 24) * math.exp(-ln2 * 3 / 6), 8.32, 0.005)
res = 0.15 * tc(20, 24)
mo24 = 20 * math.exp(-l1 * 24)
Tc_next = res * math.exp(-l2 * 24) + tc(mo24, 24)
chk('Tc at second elution 24 h later', Tc_next, 10.88, 0.005)
chk('eq ratio Tc/Mo', 1 / (1 - T2 / T1), 1.10, 0.005)
chk('Mo breakthrough kBq limit', 0.15 * 8320, 1248, 0.001)
sf = 1 - math.exp(-ln2 * 60 / 109.77)
chk('sat factor 60 min', sf, 0.315, 0.005)
chk('F18 produced', 2.0 * 50 * sf, 31.5, 0.005)
chk('F18 sat 120 min', 1 - math.exp(-ln2 * 120 / 109.77), 0.531, 0.005)
chk('batch after 120 min', 31.5 * math.exp(-ln2 * 120 / 109.77), 14.8, 0.01)
chk('RCP', 100 * 9700 / (9700 + 260 + 140), 96.0, 0.003)
for t in (6, 12, 24):
    print('  expected Tc at', t, 'h:', round(decay(1000, t, 6.0), 1))
chk('exp 24 h', decay(1000, 24, 6.0), 62.5, 0.001)
chk('dev 24 h read 66.0', (66.0 / 62.5 - 1) * 100, 5.6, 0.005)
chk('Co-57 after 100 d', decay(185, 100, 271.7), 143.4, 0.003)
chk('bias', (8.35 / 8.64 - 1) * 100, -3.36, 0.01)
u = math.sqrt(0.5 ** 2 + 1.0 ** 2 + 1.5 ** 2 + 2.0 ** 2)
chk('combined u', u, 2.74, 0.005)
chk('expanded k=2', 2 * u, 5.48, 0.005)
NA = 6.02214076e23
chk('Tc99m atoms per GBq', 1e9 / lam(6.0067 * 3600), 3.12e13, 0.01)
chk('Tc99m mass per GBq (g)', 1e9 / lam(6.0067 * 3600) / NA * 99, 5.1e-9, 0.02)
chk('well counter observed', 200e3 / (1 + 200e3 * 1e-6), 166.7e3, 0.002)
chk('true from observed', 90e3 / (1 - 90e3 * 4e-6), 140.6e3, 0.003)
chk('counts 10000 rel unc %', 100 / math.sqrt(10000), 1.0, 0.001)
chk('I123 after 6.6 h', decay(1, 6.6, 13.2), 0.707, 0.002)
chk('Ge68 after 365 d', math.exp(-ln2 * 365 / 271), 0.393, 0.01)
chk('Lu177 after 3 d', math.exp(-ln2 * 3 / 6.65), 0.732, 0.005)
chk('2^-10', 2 ** -10, 0.000977, 0.005)
chk('Tc 740 after 4 h', decay(740, 4, 6.0), 466, 0.003)
chk('draw for 3.5 h', 400 / math.exp(-ln2 * 3.5 / 6.0), 599.6, 0.003)

# ---------------- gammaspect
chk('FWHM 9.5% of 140.5', 0.095 * 140.5, 13.3, 0.005)
chk('res at 364 keV', 9.5 * math.sqrt(140.5 / 364), 5.9, 0.01)
chk('20% window lo', 140.5 * 0.9, 126.5, 0.002)
chk('20% window hi', 140.5 * 1.1, 154.6, 0.002)
d, L, mu, t = 1.5, 25.0, 2.7, 0.2
Le = L - 2 / mu
chk('Leff', Le, 24.26, 0.002)
z = 100.0
Rc = d * (Le + z) / Le
chk('Rc at 10 cm', Rc, 7.68, 0.003)
Ri = 3.5
chk('Rsys', math.sqrt(Ri ** 2 + Rc ** 2), 8.44, 0.004)
K = 0.26
g = K ** 2 * (d / Le) ** 2 * (d / (d + t)) ** 2
chk('g x1e4', g * 1e4, 2.01, 0.01)
tmin = 6 * d / (mu * (L - 3 / mu))
chk('septal min t', tmin, 0.14, 0.01)
Rc20 = d * (Le + 200) / Le
chk('Rc at 20 cm', Rc20, 13.88, 0.003)
chk('Rsys 20 cm', math.sqrt(Ri ** 2 + Rc20 ** 2), 14.3, 0.005)
Le50 = 50 - 2 / mu
Rc50 = d * (Le50 + z) / Le50
chk('Rc L=50 mm', Rc50, 4.55, 0.005)
g50 = K ** 2 * (d / Le50) ** 2 * (d / (d + t)) ** 2
chk('sens ratio', g50 / g, 0.2425, 0.01)
chk('integral uniformity', 100 * (1120 - 980) / (1120 + 980), 6.67, 0.002)
chk('nonparalysable', 200e3 / (1 + 200e3 * 1e-6), 166.7e3, 0.002)
chk('paralysable', 200e3 * math.exp(-0.2), 163.7e3, 0.002)
Cm, Cl, Cu, wm, wl, wu = 12000, 600, 100, 28, 3, 3
S = (Cl / wl + Cu / wu) * wm / 2
chk('TEW scatter', S, 3266.7, 0.001)
chk('TEW primary', Cm - S, 8733, 0.001)
chk('HVL water 140', ln2 / 0.154, 4.50, 0.005)
chk('transmission 8 cm narrow', math.exp(-0.154 * 8), 0.292, 0.005)
chk('transmission 8 cm broad 0.12', math.exp(-0.12 * 8), 0.383, 0.005)
GM = math.sqrt(40000 * 10000)
chk('GM', GM, 20000, 0.001)
chk('e^{-muT/2}', math.exp(-0.12 * 20 / 2), 0.301, 0.005)
chk('GM/trans', GM / math.exp(-0.12 * 20 / 2), 66400, 0.005)
chk('activity MBq', GM / math.exp(-0.12 * 20 / 2) / 150.0, 442.8, 0.005)
chk('Nyquist cyc/mm 4.8 mm', 1 / (2 * 4.8), 0.104, 0.005)
chk('pixel for FWHM 14 / 3', 14 / 3, 4.67, 0.005)
chk('projections 128 pi/2', 128 * math.pi / 2, 201, 0.005)
chk('cutoff 0.5 Nyq', 0.5 / (2 * 4.8), 0.052, 0.01)
chk('OSEM updates', 4 * 8, 32, 0)
mu_w140 = 0.154
chk('mu HU40', mu_w140 * 1.04, 0.160, 0.005)
chk('attenuation 10 cm', math.exp(-0.160 * 10), 0.202, 0.01)
chk('ACF', 1 / math.exp(-0.160 * 10), 4.95, 0.01)
chk('noise sqrt2', math.sqrt(2), 1.414, 0.001)
chk('e^{mu r}', math.exp(0.12 * 10), 3.32, 0.005)
chk('15% window width', 0.15 * 140.5, 21.1, 0.005)
chk('shift', 3 / 140.5 * 100, 2.14, 0.01)
chk('NaI interact', 1 - math.exp(-2.9 * 0.95), 0.937, 0.005)

# ---------------- petphysics
chk('noncollinearity 80 cm mm', 0.0022 * 800, 1.76, 0.003)
chk('noncollinearity 70 cm mm', 0.0022 * 700, 1.54, 0.003)
dcr = 4.0
sysf = 1.25 * math.sqrt((dcr / 2) ** 2 + 0.5 ** 2 + (0.0022 * 800) ** 2)
chk('sys FWHM', sysf, 3.4, 0.01)
chk('quadrature', math.sqrt((dcr / 2) ** 2 + (0.0022 * 800) ** 2 + 0.5 ** 2), 2.72, 0.01)
chk('LYSO 20 mm single', 1 - math.exp(-0.87 * 2.0), 0.824, 0.003)
chk('LYSO coincidence', (1 - math.exp(-0.87 * 2.0)) ** 2, 0.679, 0.005)
chk('LYSO 10 mm single', 1 - math.exp(-0.87), 0.581, 0.005)
chk('LYSO 10 mm coinc', (1 - math.exp(-0.87)) ** 2, 0.338, 0.005)
chk('attn length LYSO cm', 1 / 0.87, 1.15, 0.005)
chk('randoms per LOR', 2 * 2.5e-9 * 1e4 * 1e4, 0.5, 0.001)
chk('ACF 30 cm water', math.exp(0.0958 * 30), 17.7, 0.005)
chk('ACF 20 cm water', math.exp(0.0958 * 20), 6.79, 0.005)
chk('mu soft HU40', 0.0958 * 1.04, 0.0996, 0.003)
chk('ACF 20 cm HU40', math.exp(0.0996 * 20), 7.33, 0.005)
muL = 0.0958 * (1 - 0.7)
chk('mu lung -700', muL, 0.0287, 0.005)
tot = 0.0996 * 15 + muL * 10 + 0.0996 * 5
chk('line integral', tot, 2.28, 0.01)
chk('ACF mixed', math.exp(tot), 9.8, 0.01)
chk('survival both', math.exp(-0.0958 * 10) * math.exp(-0.0958 * 20), math.exp(-0.0958 * 30), 1e-9)
chk('single photon 10 cm', math.exp(-0.958), 0.384, 0.005)
chk('coincidence survive 30 cm', math.exp(-0.0958 * 30), 0.0565, 0.005)
c = 29.9792458
chk('dx 400 ps', c * 0.4 / 2, 6.0, 0.003)
chk('dx 500 ps', c * 0.5 / 2, 7.5, 0.002)
chk('dx 250 ps', c * 0.25 / 2, 3.75, 0.002)
chk('SNR gain', math.sqrt(35 / 6.0), 2.42, 0.005)
chk('var gain', 35 / 6.0, 5.83, 0.005)
chk('TOF dt for 3 cm', 2 * 3 / c * 1000, 200, 0.005)
T_, S_, R_ = 300e3, 100e3, 150e3
chk('NEC k=2 kcps', T_ ** 2 / (T_ + S_ + 2 * R_) / 1e3, 128.6, 0.003)
chk('NEC k=1', T_ ** 2 / (T_ + S_ + R_) / 1e3, 163.6, 0.003)
chk('SF', 100 * S_ / (T_ + S_), 25.0, 0.001)
chk('NEC counts 3 min', 128.6e3 * 180, 2.31e7, 0.003)
chk('rel noise %', 100 / math.sqrt(2.31e7), 0.0208, 0.01)
chk('true fraction', 100 * T_ / 550e3, 54.5, 0.005)
chk('F18 decay 60', math.exp(-ln2 * 60 / 109.77), 0.685, 0.003)
chk('F18 370 at 60 min', 370 * math.exp(-ln2 * 60 / 109.77), 253.5, 0.003)
chk('BGO 30 mm', 1 - math.exp(-0.96 * 3.0), 0.944, 0.005)


# ---------------- question bank numbers (multiple choice, written, worked)
chk('q Teff 6,12', 1 / (1 / 6 + 1 / 12), 4.0)
chk('q Tc 740 after 4 h', 740 * 2 ** (-4 / 6), 466)
chk('q wrong e^-4/6', 740 * math.exp(-4 / 6), 380)
chk('q linear', 740 * (1 - 4 / 6), 247, 0.01)
chk('q quadrature 1,2,2', math.sqrt(1 + 4 + 4), 3.0)
chk('q TEW scatter', (500 / 4 + 100 / 4) * 28 / 2, 2100)
chk('q TEW primary', 9000 - 2100, 6900)
chk('q TEW no half', 9000 - (500 / 4 + 100 / 4) * 28, 4800)
chk('q TEW no width', 9000 - (500 + 100) / 2, 8700)
chk('q TEW no wm', 9000 - (500 / 4 + 100 / 4) / 2, 8925)
chk('q Rc', 2.0 * (30 + 150) / 30, 12.0)
chk('q Rc wrong', 2.0 * 150 / 30, 10.0)
chk('q ctac water 10 cm', math.exp(1.54), 4.66, 0.002)
chk('q ctac HU40 10 cm', math.exp(1.60), 4.95, 0.002)
chk('q ctac shortfall %', 100 * (1 - math.exp(1.54) / math.exp(1.60)), 5.8, 0.01)
chk('q ACF 24', math.exp(0.0958 * 24), 10.0, 0.005)
chk('q single photon 12', math.exp(0.0958 * 12), 3.16, 0.005)
chk('q wrong 140 keV', math.exp(0.154 * 24), 40.3, 0.005)
chk('q TOF 300', c * 0.3 / 2, 4.5, 0.002)
chk('q TOF no half', c * 0.3, 9.0, 0.002)
chk('q randoms', 2 * 3e-9 * 2e4 * 5e3, 0.6)
chk('q randoms no 2', 3e-9 * 2e4 * 5e3, 0.3)
chk('q randoms tau 6', 2 * 6e-9 * 2e4 * 5e3, 1.2)
# p01 generator
x = tc(20, 24)
chk('p01 Mo at 24 h', 20 * math.exp(-l1 * 24), 15.5, 0.005)
chk('p01 Tc', x, 13.84, 0.002)
chk('p01 eluted', 0.85 * x, 11.76, 0.002)
chk('p01 at 3 h', 0.85 * x * 2 ** (-3 / 6), 8.32, 0.002)
chk('p01 breakthrough kBq/MBq', 900 / (0.85 * x * 1000), 0.0765, 0.005)
chk('p01 ratio at 11:00', 900 / (0.85 * x * 1000) * 2 ** (-3 / 66) / 2 ** (-3 / 6), 0.105, 0.005)
chk('p01 Mo decay 3 h', 2 ** (-3 / 66), 0.969, 0.002)
# p02 linearity
for tt, rr, dv in ((6, 505, 1.0), (12, 249, -0.4), (24, 66.0, 5.6)):
    chk('p02 dev %d h' % tt, 100 * (rr / (1000 * 2 ** (-tt / 6)) - 1), dv, 0.01)
# p03 F-18 batch
A_eob = 2.0 * 50 * (1 - 2 ** (-60 / 109.77))
chk('p03 EOB', A_eob, 31.5, 0.002)
chk('p03 delivery', A_eob * 2 ** (-120 / 109.77), 14.8, 0.002)
dr = 370 / 2 ** (-30 / 109.77)
chk('p03 draw per patient', dr, 447, 0.002)
chk('p03 patients', A_eob * 2 ** (-120 / 109.77) * 1000 / dr, 33.06, 0.002)
# p04 collimator
d4, L4, mu4, t4, z4, Ri4 = 1.2, 30.0, 2.7, 0.15, 150.0, 3.8
Le4 = L4 - 2 / mu4
Rc4 = d4 * (Le4 + z4) / Le4
g4 = 0.26 ** 2 * (d4 / Le4) ** 2 * (d4 / (d4 + t4)) ** 2
chk('p04 Leff', Le4, 29.26, 0.001)
chk('p04 Rc', Rc4, 7.35, 0.002)
chk('p04 Rsys', math.hypot(Ri4, Rc4), 8.28, 0.002)
chk('p04 g x1e5', g4 * 1e5, 8.99, 0.002)
chk('p04 tmin', 6 * d4 / (mu4 * (L4 - 3 / mu4)), 0.092, 0.005)
Le5 = 60 - 2 / mu4
Rc5 = d4 * (Le5 + z4) / Le5
g5 = 0.26 ** 2 * (d4 / Le5) ** 2 * (d4 / (d4 + t4)) ** 2
chk('p04 Rc L60', Rc5, 4.24, 0.002)
chk('p04 g ratio L60', g5 / g4, 0.244, 0.005)
chk('p04 Rsys L60', math.hypot(Ri4, Rc5), 5.69, 0.002)
# p05 conjugate view with TEW
sa = (900 / 3 + 120 / 3) * 28 / 2
sp = (330 / 3 + 60 / 3) * 28 / 2
chk('p05 scatter ant', sa, 4760)
chk('p05 scatter post', sp, 1820)
ia, ip = (15000 - sa) / 60, (4800 - sp) / 60
chk('p05 ant cps', ia, 170.7, 0.002)
chk('p05 post cps', ip, 49.67, 0.002)
gm5 = math.sqrt(ia * ip)
chk('p05 GM', gm5, 92.07, 0.002)
chk('p05 trans', math.exp(-0.12 * 22 / 2), 0.267, 0.003)
chk('p05 corrected', gm5 / math.exp(-0.12 * 22 / 2), 344.6, 0.002)
chk('p05 activity MBq', gm5 / math.exp(-0.12 * 22 / 2) / 9.0, 38.3, 0.002)
# p06 SPECT sampling
chk('p06 pixel limit', 16 / 3, 5.33, 0.002)
chk('p06 pixel 128 / 40 cm', 400 / 128, 3.125, 0)
chk('p06 pixel 64 / 40 cm', 400 / 64, 6.25, 0)
chk('p06 object pixels', 300 / 3.125, 96, 0)
chk('p06 views', math.pi / 2 * 96, 151, 0.002)
chk('p06 Nyquist', 1 / (2 * 3.125), 0.16, 0)
chk('p06 cutoff', 0.6 / (2 * 3.125), 0.096, 0.001)
chk('p06 time min', 76 * 25 / 60, 31.7, 0.002)
# p07 PET attenuation
ms7 = 0.0958 * 1.04
ml7 = 0.0958 * (1 - 0.75)
I7 = ms7 * 20 + ml7 * 12
chk('p07 mu soft', ms7, 0.0996, 0.002)
chk('p07 mu lung', ml7, 0.02395, 0.001)
chk('p07 line integral', I7, 2.280, 0.001)
chk('p07 ACF', math.exp(I7), 9.78, 0.002)
chk('p07 transmitted %', 100 * math.exp(-I7), 10.2, 0.005)
chk('p07 all soft ACF', math.exp(ms7 * 32), 24.2, 0.002)
chk('p07 water ACF', math.exp(0.0958 * 32), 21.4, 0.003)
dI7 = (ms7 - ml7) * 3
chk('p07 misreg deficit', dI7, 0.227, 0.005)
chk('p07 misreg factor', math.exp(-dI7), 0.797, 0.002)
# p08 NEC
for T8, S8, R8, nk1, nk2 in ((120e3, 40e3, 30e3, 75.8, 65.5), (240e3, 80e3, 120e3, 130.9, 102.9)):
    chk('p08 NEC k1 %d' % (T8 / 1e3), T8 ** 2 / (T8 + S8 + R8) / 1e3, nk1, 0.002)
    chk('p08 NEC k2 %d' % (T8 / 1e3), T8 ** 2 / (T8 + S8 + 2 * R8) / 1e3, nk2, 0.002)
N1 = 120e3 ** 2 / (120e3 + 40e3 + 60e3)
N2 = 240e3 ** 2 / (240e3 + 80e3 + 240e3)
chk('p08 NEC ratio', N2 / N1, 1.571, 0.002)
chk('p08 noise ratio', math.sqrt(N1 / N2), 0.798, 0.002)
chk('p08 trues ratio', 2, 2, 0)
chk('p08 true fraction low', 100 * 120 / (120 + 40 + 30), 63.2, 0.002)
chk('p08 true fraction high', 100 * 240 / (240 + 80 + 120), 54.5, 0.002)
# p09 TOF
dx9 = c * 0.45 / 2
chk('p09 dx', dx9, 6.75, 0.002)
chk('p09 var gain', 40 / dx9, 5.93, 0.002)
chk('p09 SNR gain', math.sqrt(40 / dx9), 2.44, 0.003)
chk('p09 child var', 20 / dx9, 2.97, 0.003)
chk('p09 child SNR', math.sqrt(20 / dx9), 1.72, 0.003)
chk('p09 equal-noise time 10 min', 10 / (40 / dx9), 1.69, 0.003)
chk('p09 D for gain 4', 4 * dx9, 27.0, 0.003)

print('FAILURES', bad)
raise SystemExit(1 if bad else 0)
