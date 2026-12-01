"""Independent review recomputation for package c_dosimetry_a (lessons and bank/q_c_dosimetry_a.json).

Written by the examiner, independent of tools/t_c_dosimetry_a.py.  Each line prints a quantity with its unit so it can
be compared by eye with the bank and the lessons.  Protocol values are those recorded in the notes
(reference_checks.md: TG-51 A1-A8, TRS-398 2000 B1-B7; published_brachy_kv_ct_2.md: Sr-90 half-life 28.80 a).
Run:  py -3 tools/rv_c_dosimetry_a.py
"""
import math

def p(label, val, unit=''):
    print('%-58s %.6g %s' % (label, val, unit))

def ptp51(T, P):          # TG-51 Eq. 10
    return (273.2 + T) / 295.2 * 101.33 / P

def ktp398(T, P):         # TRS-398 Eq. 11 with 20 C, 101.3 kPa
    return (273.2 + T) / 293.2 * 101.3 / P

def pion_pulsed(MH, ML, r):
    return (1 - r) / (MH / ML - r)

def pion_cont(MH, ML, r):
    return (1 - r * r) / (MH / ML - r * r)

def ks3(q):               # TRS-398 pulsed, V1/V2 = 3
    return 1.198 - 0.875 * q + 0.677 * q * q

print('== MCQ ==')
m = 0.600e-6 * 1.197                       # kg
p('005 mass of air', m, 'kg')
p('005 Q = D m /(W/e)', 1.00 * m / 33.97 * 1e9, 'nC')
p('005 distractor: x W/e', m * 33.97 * 1e6, 'uC')
p('005 distractor: 0.600 g', 0.600e-3 / 33.97 * 1e6, 'uC')
p('005 new distractor: cm3 taken as 1e-3 m3', 0.600e-3 * 1.197 / 33.97 * 1e6, 'uC')
I = 20.5 * 3.0 / 60                          # nA
p('006 signal current', I, 'nA')
p('006 leakage fraction', 1.5e-3 / I * 100, '%')
p('006 distractor 1 Gy/min', 1.5e-3 / (20.5 / 60) * 100, '%')
p('006 distractor divide by 60 twice', 1.5e-3 / (I / 60) * 100, '%')
k = ptp51(19.5, 99.00)
p('007 P_TP', k)
p('007 change, both corrections', (14.52 * k / 14.63 - 1) * 100, '%')
p('007 raw change', (14.52 / 14.63 - 1) * 100, '%')
p('007 T only', (14.52 * (273.2 + 19.5) / 295.2 / 14.63 - 1) * 100, '%')
p('007 P only', (14.52 * 101.33 / 99.0 / 14.63 - 1) * 100, '%')
p('017 counts for 0.5%', 1 / 0.005 ** 2)
p('017 time', 1 / 0.005 ** 2 / (2500 / 60) / 60, 'min')
nod = math.log10(52300 / 41000)
p('018 net OD', nod)
p('018 dose', nod / 0.0920, 'Gy')
p('018 distractor ln', math.log(52300 / 41000) / 0.092, 'Gy')
p('018 distractor fraction', (52300 - 41000) / 52300 / 0.092, 'Gy')
p('018 distractor slope/netOD', 0.092 / nod, 'Gy')
p('019 ratio', (2330 / 1.197) * (33.97 / 3.6))
p('019 density only', 2330 / 1.197)
p('019 divide', (2330 / 1.197) / (33.97 / 3.6))
p('019 0.03 mm3 diode equivalent chamber volume', 0.03 * (2330 / 1.197) * (33.97 / 3.6) / 1000, 'cm3')
R50 = 1.029 * 5.50 - 0.06
p('023 R50', R50, 'cm'); p('023 dref', 0.6 * R50 - 0.1, 'cm')
p('023 distractor 0.6 I50 - 0.1', 0.6 * 5.5 - 0.1, 'cm'); p('023 distractor no -0.1', 0.6 * R50, 'cm'); p('023 R50/2', R50 / 2, 'cm')
p('025 P_pol', (15.11 + 15.19) / (2 * 15.19))
u = math.sqrt(0.6**2 + 0.7**2 + 0.3**2 + 0.3**2 + 0.2**2)
p('026 combined', u, '%'); p('026 sum of squares', 0.6**2 + 0.7**2 + 0.3**2 + 0.3**2 + 0.2**2); p('026 linear sum', 0.6 + 0.7 + 0.3 + 0.3 + 0.2, '%')
p('027 kQ(0.665)', 0.995 + (0.665 - 0.65) / 0.03 * (0.993 - 0.995))

print('== lessons ==')
p('ionch: Q per Gy', m / 33.97 * 1e9, 'nC'); p('ionch: current at 4 Gy/min', m / 33.97 * 1e9 * 4 / 60, 'nA')
p('ionch: 1.5 pA fraction', 1.5e-3 / (m / 33.97 * 1e9 * 4 / 60) * 100, '%')
p('ionch: P_TP(23.5, 100.2)', ptp51(23.5, 100.2))
p('ionch: P_ion(25.00, 24.80, 3)', pion_pulsed(25.00, 24.80, 3))
p('ionch: shift 0.6 x 3.1 mm', 0.6 * 3.1, 'mm')
p('ionch: PDD change for 1.86 mm, mu_eff 0.055/cm', (1 - math.exp(-0.055 * 0.186)) * 100, '%')
p('ionch: air density 22 C, 101.33 kPa (dry)', 101330 * 0.0289647 / (8.314462 * 295.15), 'kg m-3')
p('ionch: Sr-90 decay per year (T1/2 28.80 a)', (1 - math.exp(-math.log(2) / 28.80)) * 100, '%')
p('det: Si/air charge ratio', (2330 / 1.197) * (33.97 / 3.6))
p('det: net OD 52000/31000', math.log10(52000 / 31000))
p('refdos: D example', 15.50e-9 * 4.763e7 * 0.9912, 'Gy')
pdd2010 = 44.0 / 73.5; tpr = 1.2661 * pdd2010 - 0.0595
p('refdos: PDD20,10', pdd2010); p('refdos: TPR20,10', tpr)
p('refdos: kQ interp 0.68-0.70', 0.993 + (tpr - 0.68) / 0.02 * (0.991 - 0.993))
R50 = 1.029 * 5.50 - 0.06; p('refdos: R50', R50, 'cm'); p('refdos: dref', 0.6 * R50 - 0.1, 'cm')
p('refdos: combined u', u, '%'); p('refdos: expanded', 2 * u, '%')

print('== p01 ==')
ptp = ptp51(22.6, 99.80); ppol = (24.96 + 25.05) / (2 * 24.96); pion = pion_pulsed(24.96, 24.62, 3)
q = 24.96 / 24.62; ks = ks3(q)
M = 24.96 * ptp * pion * ppol
p('P_TP', ptp); p('P_pol', ppol); p('M_H/M_L', q); p('P_ion', pion); p('k_s TRS', ks); p('diff %', (pion / ks - 1) * 100)
p('M corrected', M, 'nC'); p('overall', M / 24.96); p('continuous misuse', pion_cont(24.96, 24.62, 3)); p('error %', (pion_cont(24.96, 24.62, 3) / pion - 1) * 100)

print('== p02 ==')
p('(a) 300/150', pion_cont(19.900, 19.608, 2)); p('(b) 300/100', pion_cont(19.900, 19.139, 3))
xs = [1 / 300**2, 1 / 150**2, 1 / 100**2]; ys = [1 / 19.900, 1 / 19.608, 1 / 19.139]
n = 3; mx = sum(xs) / n; my = sum(ys) / n
sl = sum((a - mx) * (b - my) for a, b in zip(xs, ys)) / sum((a - mx) ** 2 for a in xs); ic = my - sl * mx
p('slope', sl, 'nC-1 V2'); p('intercept', ic, 'nC-1'); p('M_sat', 1 / ic, 'nC'); p('P_ion extrap', 1 / ic / 19.900)
for a, b in zip(xs, ys): print('   point', '%.4e' % a, '%.5f' % b)

print('== p03 ==')
mu = math.log(66.8 / 38.4) / 10.0; f = math.exp(-mu * 0.186)
p('mu', mu, 'cm-1'); p('factor', f); p('PDD10', 66.8 * f, '%'); p('PDD20', 38.4 * f, '%')
p('overstatement pp', 66.8 - 66.8 * f); p('overstatement %', (1 / f - 1) * 100); p('ratio', 38.4 / 66.8)

print('== p04 ==')
ys = [14.63, 14.60, 14.51, 14.40]; ts = [0, 1, 2, 3]
for y in ys[1:]: p('change', (y / 14.63 - 1) * 100, '%')
mt = 1.5; my = sum(ys) / 4
sl = sum((t - mt) * (y - my) for t, y in zip(ts, ys)) / sum((t - mt) ** 2 for t in ts); ic = my - sl * mt
p('slope', sl, 'nC/yr'); p('intercept', ic, 'nC'); p('t at 1%', (0.99 * 14.63 - ic) / sl, 'yr')
p('leak post', 4.2 / (20.5 * 3 / 60 * 1000) * 100, '%'); p('leak pre', 0.3 / (20.5 * 3 / 60 * 1000) * 100, '%')

print('== p05 ==')
cal = [(0, 0), (0.5, 0.048), (1.0, 0.093), (2.0, 0.172), (3.0, 0.240)]
def dose(od):
    for (d0, o0), (d1, o1) in zip(cal, cal[1:]):
        if o0 <= od <= o1: return d0 + (od - o0) / (o1 - o0) * (d1 - d0)
for lab, pv, plan in (('A', 41100, 0.95), ('B', 36700, 1.58)):
    od = math.log10(50400 / pv); d = dose(od)
    p(lab + ' net OD', od); p(lab + ' dose', d, 'Gy'); p(lab + ' diff', (d / plan - 1) * 100, '%')

print('== p06 ==')
cf = 2.00 / (41.5 - 0.9); d = (33.4 - 0.9) * cf
p('cal factor', cf, 'Gy/nC'); p('uncorr', d, 'Gy'); p('ECC', d * 1.03, 'Gy'); p('fade', d * 1.03 / 0.98, 'Gy'); p('dev', (d * 1.03 / 0.98 / 1.70 - 1) * 100, '%')

print('== p07 ==')
r = 1.725 * 105.6; ct = 1 / (1 + 0.003 * 8.5)
p('M N', r, 'cGy'); p('C_T', ct)
D = r * 1.016 * 0.994 * ct * 0.988; D0 = r * 1.016 * 0.994 * 0.988
p('D', D, 'cGy'); p('dev', (D / 175 - 1) * 100, '%'); p('no T', D0, 'cGy'); p('dev no T', (D0 / 175 - 1) * 100, '%')

print('== p08 ==')
tpr = 1.2661 * (46.0 / 73.8) - 0.0595; kq = 0.989 + (tpr - 0.72) / 0.02 * (0.986 - 0.989)
ktp = ktp398(21.8, 100.4); q = 15.402 / 15.236; ks = ks3(q); kp = (15.402 + 15.470) / (2 * 15.402)
M = 15.402 * ktp * ks * kp; Dw = M * 1e-9 * 4.763e7 * kq
p('TPR', tpr); p('kQ', kq); p('kTP', ktp); p('M1/M2', q); p('ks', ks); p('kpol', kp); p('M', M, 'nC')
p('Dw per 100 MU', Dw, 'Gy'); p('Dw with kQ 0.9875', M * 1e-9 * 4.763e7 * 0.9875, 'Gy'); p('dmax', Dw / 0.738, 'cGy/MU'); p('dev', (Dw / 0.738 - 1) * 100, '%')

print('== p09 ==')
D = 15.236e-9 * 4.763e7 * 0.9875; N = D / (15.198e-9 * 0.9862); D2 = 15.31e-9 * N * 0.9862
p('D', D, 'Gy'); p('N_fld', N, 'Gy/C'); p('D monthly', D2, 'Gy'); p('change', (D2 / D - 1) * 100, '%'); p('reading ratio', (15.31 / 15.198 - 1) * 100, '%')
p('kQ ratio', 0.9875 / 0.9862)

print('== p10 ==')
R50 = 1.029 * 6.20 - 0.06; dref = 0.6 * R50 - 0.1; pgr = 23.42 / 23.60; kr = 0.9905 + 0.0710 * math.exp(-R50 / 3.67)
M = 23.60 * 1.0010 * 1.0022 * 0.9995; D = M * 1e-9 * pgr * kr * 0.903 * 4.700e7
p('R50', R50, 'cm'); p('dref', dref, 'cm'); p('Pgr', pgr); p('kR50', kr); p('M', M, 'nC'); p('D per 100 MU', D, 'Gy'); p('dmax', D / 0.992, 'cGy/MU')
p('mean energy 2.33 R50', 2.33 * R50, 'MeV')

print('== p11 ==')
U = math.sqrt(2.2**2 + 2.0**2); p('U diff', U, '%'); p('En', 1.7 / U)
