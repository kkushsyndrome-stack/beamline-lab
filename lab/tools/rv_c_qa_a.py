# Independent recomputation for package c_qa_a (review pass). Run: py -3 tools/rv_c_qa_a.py
import math
import numpy as np
def show(n, v): print(f'{n:34s} {v}')
# lesson linacacceptance worked number
pdd = 38.9/67.1; tpr = 1.2661*pdd - 0.0595
show('PDD20,10', round(pdd, 4)); show('TPR20,10', round(tpr, 4))
kq = 0.993 + (0.68 - tpr)/(0.68-0.65)*(0.995-0.993); show('kQ NE2571 interp', round(kq, 5))
show('p02 dev from 0.680 %', round((tpr-0.680)/0.680*100, 3))
# mcq009
t9 = 1.2661*36.4/65.0 - 0.0595; show('qaa-009 TPR', round(t9, 4)); show('qaa-009 no-subtract', round(1.2661*36.4/65.0, 3))
# mcq010
show('qaa-010 transmission %', 0.0132/2.40*100)
# mcq011
k = (0.3850-0.2235)/4; show('qaa-011 DLG', round(0.2235/k-4, 3)); show('qaa-011 slope', round(k, 5))
# alt DLG from 8 mm point
show('qaa-011 DLG check 8mm', round(0.3850/k-8, 3))
# kTP
f = (273.2+18.0)/(273.2+22.0)*101.33/102.2; show('qaa-020 kTP', round(f, 4)); show('qaa-020 inverse', round(1/f, 4))
# quadrature
show('qaa-022', round(math.sqrt(0.4**2+0.5**2+0.3**2), 4))
# CTDI
w = 18.0/3+2*22.5/3; show('qaa-030 CTDIw', w); show('qaa-030 vol', w/0.8)
show('qaa-030 w*pitch', w*0.8); show('qaa-030 /pitch twice', w/0.64); show('qaa-030 simple mean', (18+22.5)/2)
show('qaa-030 swapped weights /pitch', (2*18/3+22.5/3)/0.8)
show('qaa-031 0.5deg at 100mm', round(100*math.sin(math.radians(0.5)), 4))
show('qaa-032 magnitude', round(math.sqrt(.8**2+.6**2+.5**2), 4)); show('qaa-032 linear', .8+.6+.5)
show('qaa-033 %', round(0.049*12*0.01*100, 4)); show('qaa-033 exact 1-exp', round((1-math.exp(-0.049*12*0.01))*100, 4))
# p01
g = np.array([2,4,6,8,10.]); M = np.array([.1450,.2235,.3050,.3850,.4640])
a, b = np.polyfit(g, M, 1); show('p01 slope', round(a, 6)); show('p01 intercept', round(b, 5)); show('p01 DLG', round(b/a, 4))
show('p01 sums', (g.sum(), M.sum(), (g*g).sum(), (g*M).sum()))
show('p01 transmission %', round((0.46+0.52+0.50)/3/100*100, 4))
# DLG sensitivity lesson: 1 mm error in 10 mm gap, DLG 1.6
show('lesson gap error %', round(1/(10+1.6)*100, 2))
# p03
tf = (273.2+25.1)/(273.2+22.0); pf = 101.33/100.9; kt = tf*pf
show('p03 tf pf kTP', (round(tf, 4), round(pf, 4), round(kt, 4))); show('p03 corrected', round(0.985*kt, 4)); show('p03 wrong dir', round(0.985/kt, 4))
# p04
mu = np.array([2,5,10,50,200.]); rd = np.array([.0201,.0524,.1049,.5238,2.0905])
ref = rd[-1]/200; dev = (rd/mu/ref-1)*100; show('p04 ref', round(ref, 6)); show('p04 dev %', np.round(dev, 2))
show('p04 per MU', np.round(rd/mu, 6))
# qaa-021 check logic
for m, d, lim in [(3, 4.2, 5), (5, 2.6, 2), (10, 1.1, 2)]: show(f'qaa-021 {m} MU', 'pass' if abs(d) <= lim else 'FAIL')
# p05
wk = np.arange(9.); y = np.array([100.0,100.1,100.2,100.5,100.6,100.9,101.0,101.2,101.4])
s, c = np.polyfit(wk, y, 1); show('p05 slope, intercept', (round(s, 4), round(c, 3)))
show('p05 fit wk8', round(c+8*s, 3)); show('p05 week to 102', round((102-c)/s, 2)); show('p05 after last', round((102-(c+8*s))/s, 2))
show('p05 sums', (wk.sum(), y.sum(), (wk*wk).sum(), (wk*y).sum()))
# p06
for L in (15, 25): show(f'p06 {L} cm %', round(0.049*L*0.007*100, 4))
# lesson water HU 15 cm
# p07
v = math.sqrt(.6**2+.9**2+.7**2); r = 120*math.sin(math.radians(.5)); show('p07 vector, rot, quad, linear', (round(v, 4), round(r, 4), round(math.hypot(v, r), 4), round(v+r, 4)))
# flatness of gap/depth statements
show('1 mm SDD at 100 cm %', round(((100/100.1)**2-1)*100, 3))
# PDD slope 6 MV 5 to 10 cm (handbook 86, 67): % per mm
show('PDD slope %/mm 5-10 cm', round((86-67)/50, 3)); show('relative slope at 10 cm %/mm', round((86-67)/50/67*100, 3))
# mu x for 6 MV: mu water at ~2 MeV 0.0494 cm2/g (NIST not in notes; typical) -> only typical
# Nakao check: tolerance rho for 2% over 20 cm water: dI/I = mu x drho
show('Nakao check 20 cm soft tissue drho', round(0.02/(0.049*20), 4)); show('Nakao check 10 cm lung', round(0.02/(0.049*0.385*10), 4))
# new lesson numbers
show('CBCT dose none', '')
