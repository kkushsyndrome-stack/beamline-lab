"""Independent review recomputation for package c_dm_nm1 (src/content/c_dm_nm1.js, bank/q_c_dm_nm1.json).
Run from the lab folder: py -3 tools/rv_c_dm_nm1.py
Every number is recomputed from the data given in the question or lesson text, with units. It does not write the bank."""
import math

ln2 = math.log(2)


def show(label, v, unit=''):
    print(f'{label:64s} {v:12.5g} {unit}')


def dec(A0, t, T):
    return A0 * 2 ** (-t / T)


print('--- radionuclides lesson')
show('F-18 740 MBq after 90 min', dec(740, 90, 109.77), 'MBq')
show('decay factor', 2 ** (-90 / 109.77))
show('Teff Tc 6 h, Tb 24 h', 1 / (1 / 6 + 1 / 24), 'h')
show('Teff I-131 8.02 d, Tb 80 d', 1 / (1 / 8.02 + 1 / 80), 'd')
show('HVL water 0.154', ln2 / 0.154, 'cm')
show('transmission 8 cm, 0.154', math.exp(-0.154 * 8))
lp, ld = ln2 / 66.0, ln2 / 6.0
show('t_max generator', math.log(ld / lp) / (ld - lp), 'h')
show('ld/(ld-lp)', ld / (ld - lp))


def tc(Amo, t, f=0.88):
    return f * Amo * ld / (ld - lp) * (math.exp(-lp * t) - math.exp(-ld * t))


show('Mo-99 left at 24 h from 20 GBq', 20 * math.exp(-lp * 24), 'GBq')
show('Tc-99m at 24 h from 20 GBq Mo', tc(20, 24), 'GBq')
show('85% eluted', 0.85 * tc(20, 24), 'GBq')
show('3 h later', 0.85 * tc(20, 24) * 2 ** (-0.5), 'GBq')
res = 0.15 * tc(20, 24)
mo24 = 20 * math.exp(-lp * 24)
show('second elution 24 h on', res * 2 ** -4 + tc(mo24, 24), 'GBq')
show('Tc/Mo ratio at t_max (before branching)', 1.0)
show('Tc/Mo (asymptote) before branching', ld / (ld - lp))
sf = 1 - 2 ** (-60 / 109.77)
show('sat factor 60 min', sf)
show('F-18 EOB', 2.0 * 50 * sf, 'GBq')
show('F-18 at delivery', 2.0 * 50 * sf * 2 ** (-120 / 109.77), 'GBq')
show('RCP', 100 * 9700 / (9700 + 260 + 140), '%')
show('decay linearity 24 h', dec(1000, 24, 6.0), 'MBq')
show('66.0 dev', (66.0 / 62.5 - 1) * 100, '%')
show('well counter 200 kcps tau 1 us', 200e3 / (1 + 0.2), 'cps')
show('loss', 100 * (1 - 1 / 1.2), '%')
show('true from 90 kcps, tau 4 us', 90e3 / (1 - 90e3 * 4e-6), 'cps')
show('quadrature 0.5,1,1.5,2', math.sqrt(0.25 + 1 + 2.25 + 4), '%')
show('expanded', 2 * math.sqrt(7.5), '%')
print('secular equilibrium Ga-68 growth after 4 h (fraction of eq.)', 1 - 2 ** (-240 / 67.71))
print('Rb-82 growth fraction after 7 half-lives', 1 - 2 ** -7)
print('7 Ga-68 half-lives (h)', 7 * 67.71 / 60)

print('--- gammaspect lesson')
show('FWHM 9.5% of 140.5', 0.095 * 140.5, 'keV')
show('res at 364 keV', 9.5 * math.sqrt(140.5 / 364), '%')
show('20% window', 140.5 * 0.9, 'keV')
show('20% window hi', 140.5 * 1.1, 'keV')
show('3 keV drift', 100 * 3 / 140.5, '%')
d, L, mu, t, K = 1.5, 25.0, 2.7, 0.2, 0.26
Le = L - 2 / mu
Rc = lambda z, d=d, Le=Le: d * (Le + z) / Le
show('Leff', Le, 'mm')
show('Rc 100 mm', Rc(100), 'mm')
show('Rc 200 mm', Rc(200), 'mm')
g = K ** 2 * (d / Le) ** 2 * (d / (d + t)) ** 2
show('g x 1e4', g * 1e4)
show('Rsys 100 mm', math.hypot(3.5, Rc(100)), 'mm')
Le2 = 50 - 2 / mu
show('Rc L=50 at 100 mm', d * (Le2 + 100) / Le2, 'mm')
g2 = K ** 2 * (d / Le2) ** 2 * (d / (d + t)) ** 2
show('sens ratio L=50', g2 / g)
show('tmin', 6 * d / (mu * (L - 3 / mu)), 'mm')
show('integral uniformity', 100 * (1120 - 980) / (1120 + 980), '%')
show('TEW scatter', (600 / 3 + 100 / 3) * 28 / 2)
show('TEW primary', 12000 - (600 / 3 + 100 / 3) * 28 / 2)
show('narrow-beam 8 cm 0.154', math.exp(-0.154 * 8))
show('broad 8 cm 0.12', math.exp(-0.12 * 8))
GM = math.sqrt(40000 * 10000)
show('GM', GM)
show('exp(-mu T/2)', math.exp(-0.12 * 10))
show('activity MBq', GM / math.exp(-0.12 * 10) / 150, 'MBq')
show('Nyquist 4.8 mm', 1 / 9.6, '1/mm')
show('pixel for 14 mm', 14 / 3, 'mm')
show('views 128', 128 * math.pi / 2)
show('mu 40 HU', 0.154 * 1.04)
show('ACF 10 cm 0.160', math.exp(1.60))
show('ACF 10 cm 0.154', math.exp(1.54))
show('shortfall', 100 * (1 - math.exp(1.54) / math.exp(1.60)), '%')
show('mu error', 100 * (0.160 - 0.154) / 0.160, '%')
show('mu error rel to 0.154', 100 * (0.160 - 0.154) / 0.154, '%')

print('--- petphysics lesson')
show('noncollinearity 80 cm', 0.0022 * 800, 'mm')
q = math.sqrt(2.0 ** 2 + 1.76 ** 2 + 0.5 ** 2)
show('quadrature', q, 'mm')
show('x1.25', 1.25 * q, 'mm')
show('LYSO 20 mm', 1 - math.exp(-0.87 * 2), '')
show('LYSO 20 mm coinc', (1 - math.exp(-1.74)) ** 2)
show('LYSO 10 mm', 1 - math.exp(-0.87))
show('LYSO 10 mm coinc', (1 - math.exp(-0.87)) ** 2)
show('att length', 1 / 0.87, 'cm')
show('randoms', 2 * 2.5e-9 * 1e4 * 1e4, '/s')
show('ACF 30 cm', math.exp(0.0958 * 30))
show('survival 30 cm', math.exp(-0.0958 * 30))
show('ACF 20 cm', math.exp(0.0958 * 20))
ms = 0.0958 * 1.04
ml = 0.0958 * 0.3
show('mu soft', ms)
show('mu lung -700', ml)
li = ms * 20 + ml * 10
show('line integral 15+5 soft, 10 lung', li)
show('ACF', math.exp(li))
c = 29.9792458
for dt in (0.4, 0.25, 0.5, 0.3):
    show(f'TOF {dt} ns', c * dt / 2, 'cm')
show('var gain 35/6.0', 35 / 6.0)
show('SNR gain', math.sqrt(35 / 6.0))
T, S, R = 300e3, 100e3, 150e3
show('SF', S / (T + S))
show('NEC k=2', T * T / (T + S + 2 * R) / 1e3, 'kcps')
show('NEC k=1', T * T / (T + S + R) / 1e3, 'kcps')
show('counts 3 min', T * T / (T + S + 2 * R) * 180)
show('rel noise %', 100 / math.sqrt(T * T / (T + S + 2 * R) * 180))

print('--- multiple choice')
show('001 2mec2', 2 * 0.511)
show('003 Teff', 1 / (1 / 6 + 1 / 12), 'h')
show('005 tmax', math.log(ld / lp) / (ld - lp), 'h')
show('006 740 after 4 h', dec(740, 4, 6.0), 'MBq')
show('006 e^-4/6', 740 * math.exp(-4 / 6))
show('006 linear', 740 * (1 - 4 / 6))
show('010 quadrature', math.sqrt(1 + 4 + 4))
show('010 mean', (1 + 2 + 2) / 3)
show('014 R', 2.0 * (30 + 150) / 30, 'mm')
show('014 wrong d z/L', 2.0 * 150 / 30)
cs = (500 / 4 + 100 / 4) * 28 / 2
show('017 scatter', cs)
show('017 primary', 9000 - cs)
show('017 no 1/2', 9000 - cs * 2)
show('017 no widths', 9000 - 600 / 2)
show('017 no wm', 9000 - cs / 14 )
show('020 water factor', math.exp(1.54))
show('020 tissue factor', math.exp(1.60))
show('020 shortfall', 100 * (1 - math.exp(1.54) / math.exp(1.60)), '%')
show('024 ACF 24 cm', math.exp(0.0958 * 24))
show('024 12 cm', math.exp(0.0958 * 12))
show('024 with 0.154', math.exp(0.154 * 24))
show('026 dx 300 ps', 30 * 0.3 / 2, 'cm')
show('026 /4', 30 * 0.3 / 4)
show('030 randoms', 2 * 3e-9 * 20e3 * 5e3, '/s')

print('--- worked problems')
print('p01')
show('a', tc(20, 24))
show('b', 0.85 * tc(20, 24))
show('c', 0.85 * tc(20, 24) * 2 ** (-3 / 6))
show('d at elution kBq/MBq', 900 / (0.85 * tc(20, 24) * 1000))
show('d at 11:00', 900 / (0.85 * tc(20, 24) * 1000) * 2 ** (-3 / 66) / 2 ** (-3 / 6))
print('p02')
for tt, r in ((6, 505), (12, 249), (24, 66.0)):
    e = dec(1000, tt, 6.0)
    show(f'p02 t={tt}', 100 * (r / e - 1), '%')
print('p03')
show('sat', sf)
show('EOB', 2 * 50 * sf)
show('delivery', 2 * 50 * sf * 2 ** (-120 / 109.77))
show('draw', 370 / 2 ** (-30 / 109.77))
show('patients', 2 * 50 * sf * 2 ** (-120 / 109.77) * 1000 / (370 / 2 ** (-30 / 109.77)))
print('p04')
d, L, mu, t = 1.2, 30.0, 2.7, 0.15
Le = L - 2 / mu
show('Leff', Le)
show('Rc 150', d * (Le + 150) / Le)
show('Rsys', math.hypot(3.8, d * (Le + 150) / Le))
g = K ** 2 * (d / Le) ** 2 * (d / (d + t)) ** 2
show('g x1e5', g * 1e5)
show('tmin', 6 * d / (mu * (L - 3 / mu)))
Le2 = 60 - 2 / mu
show('Leff 60', Le2)
show('Rc 60', d * (Le2 + 150) / Le2)
show('Rsys 60', math.hypot(3.8, d * (Le2 + 150) / Le2))
show('ratio', (Le / Le2) ** 2)
show('Rc reduction', 100 * (1 - d * (Le2 + 150) / Le2 / (d * (Le + 150) / Le)), '%')
print('p05 (as written, C = 9.0 cps/MBq; and with 90)')
sa = (900 / 3 + 120 / 3) * 14
sp = (330 / 3 + 60 / 3) * 14
pa, pp = (15000 - sa) / 60, (4800 - sp) / 60
show('scatter ant', sa)
show('scatter post', sp)
show('prim ant cps', pa)
show('prim post cps', pp)
gm = math.sqrt(pa * pp)
show('GM', gm)
tr = math.exp(-0.12 * 22 / 2)
show('trans', tr)
show('corr rate', gm / tr)
show('activity C=9', gm / tr / 9.0)
show('activity C=90', gm / tr / 90.0)
print('p06')
show('pixel', 400 / 128, 'mm')
show('limit', 16 / 3)
show('pixel 64', 400 / 64)
show('patient px', 300 / 3.125)
show('proj', math.pi / 2 * 96)
show('time min', 76 * 25 / 60)
show('Nyquist', 1 / (2 * 3.125))
show('0.6', 0.6 / (2 * 3.125))
print('p07')
ms, ml = 0.0958 * 1.04, 0.0958 * 0.25
show('mu soft', ms)
show('mu lung', ml)
li = ms * 20 + ml * 12
show('integral', li)
show('ACF', math.exp(li))
show('survive %', 100 / math.exp(li))
show('water 32', math.exp(0.0958 * 32))
show('ratio', math.exp(0.0958 * 32) / math.exp(li))
err = (ms - ml) * 3
show('error integral', err)
show('applied factor', math.exp(-err))
print('p08')
for k, (T, S, R) in enumerate(((120, 40, 30), (240, 80, 120))):
    show(f'NEC {k}', T * T / (T + S + 2 * R))
    show(f'true fraction {k}', 100 * T / (T + S + R), '%')
    show(f'SF {k}', 100 * S / (T + S), '%')
show('ratio', (240 ** 2 / 560) / (120 ** 2 / 220))
show('noise ratio', math.sqrt((120 ** 2 / 220) / (240 ** 2 / 560)))
show('trues-only noise', 1 / math.sqrt(2))
print('p09')
dx = 29.98 * 0.45 / 2
show('dx', dx)
show('var gain 40', 40 / dx)
show('SNR gain', math.sqrt(40 / dx))
show('time', 10 / (40 / dx), 'min')
show('child var', 20 / dx)
show('child SNR', math.sqrt(20 / dx))
show('D for 4', 4 * dx)

print('--- added by review')
show('Ga-68 regrown after 4 h (T = 67.71 min)', 100 * (1 - 2 ** (-240 / 67.71)), '%')
show('ring acceptance D 80, L 20', 20 / math.sqrt(20 ** 2 + 80 ** 2))
show('ring acceptance D 80, L 100', 100 / math.sqrt(100 ** 2 + 80 ** 2))
show('ratio', (100 / math.sqrt(100 ** 2 + 80 ** 2)) / (20 / math.sqrt(20 ** 2 + 80 ** 2)))
show('SNR 2500 v 2000', 500 / math.sqrt(4500))
show('contrast', 100 * 500 / 2000, '%')
show('lesson Rc L=50 mm at 100 mm (text now 4.5)', 1.5 * (50 - 2 / 2.7 + 100) / (50 - 2 / 2.7), 'mm')
show('dna-020 mu difference, % of 0.160', 100 * 0.006 / 0.160)
