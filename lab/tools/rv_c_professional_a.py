"""Independent re-derivation of the worked problems and numerical items of package c_professional_a (reviewer script)."""
import math
print('--- lesson numbers')
print('random 2%/sqrt30 =', 2 / math.sqrt(30))
print('RPN 3*9*6', 3*9*6, ' 3*9*2', 3*9*2)
print('CO 72*70 mL =', 72*70/1000, 'L/min; MV 14*0.5 =', 14*0.5)
print('lung frac free 450/2550 =', 450/2550, ' DIBH 450/4800 =', 450/4800, ' FRC+TV/2 =', 2.3+0.25)
print('vertebrae', 7+12+5)
print('--- pfa-010')
for k, (o, s, d) in {'A': (4, 8, 5), 'B': (6, 5, 6), 'C': (3, 10, 7)}.items():
    print(k, o*s*d)
print('210/160', 210/160, ' (210-160)/210', 50/210)
print('--- pfa-023')
edv, esv = 150, 60
print('SV', edv-esv, 'EF', (edv-esv)/edv, 'ESV/EDV', esv/edv, 'SV/ESV', (edv-esv)/esv, '(EDV-ESV)/EDV')
print('--- pfa-p01')
fm = {1: (3, 9, 6), 2: (4, 8, 4), 3: (5, 6, 5)}
r = {k: o*s*d for k, (o, s, d) in fm.items()}; print(r, sorted(r, key=r.get, reverse=True))
new = 3*9*2; print('new', new, 'reduction %', 100*(r[1]-new)/r[1])
print('--- pfa-p02')
d = 2.0*1.05; print('d', d, 'excess', 6*(d-2.0))
tot = 24*2.0 + 6*d; print('total', tot, 'pct', 100*(tot-60)/60)
rem = (60-6*d)/24; print('remaining per fx', rem, 'pct', 100*(rem-2)/2)
ab = 3.0
eq = lambda n, dd: n*dd*(dd+ab)/(2+ab)
print('EQD2 6 high', eq(6, d), 'planned 6', eq(6, 2.0), 'whole', eq(6, d)+eq(24, 2.0), 'pct', 100*(eq(6, d)+eq(24, 2.0)-60)/60)
print('if 5% applied to whole course: 63 Gy; wrongly 5%; right 1.0%')
print('--- pfa-p03')
TV, IRV, ERV, RV = .5, 3.0, 1.1, 1.2
IC = TV+IRV; FRC = ERV+RV; VC = IRV+TV+ERV; TLC = VC+RV
print('IC', IC, 'FRC', FRC, 'VC', VC, 'TLC', TLC)
print('MV', 12*.6, 'AV', 12*(.6-.15), 'DS frac', .15/.6)
fb = FRC+.6/2; dibh = FRC+2.5
print('FB', fb, 'DIBH', dibh, 'ratio', dibh/fb, 'TLC ok', dibh < TLC)
print('frac FB', 100*.42/fb, 'DIBH', 100*.42/dibh)
print('--- pfa-p04')
t = (-32, 58, -140); i = (-10, 40, -150)
dl = [a-b for a, b in zip(t, i)]; print('delta', dl)
print('3D', math.sqrt(sum(x*x for x in dl)), 'axial', math.hypot(dl[0], dl[1]))
print('--- FMEA lesson reduction', (162-54)/162)
