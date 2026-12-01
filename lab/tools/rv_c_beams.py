"""Independent review recomputation for package c_beams (bank/q_c_beams.json, src/content/c_beams.js).
Run: py -3 tools/rv_c_beams.py   Every number is recomputed from the data in the question or lesson text."""
import math, statistics as st

def show(label, v, unit=''):
    print(f'{label:58s} {v:.5g} {unit}')

print('--- MCQ')
show('bem-007 MU = 200/(0.968*0.655)', 200 / (0.968 * 0.655), 'MU')
show('bem-007 no Scp 200/0.655', 200 / 0.655, 'MU')
show('bem-007 no PDD 200/0.968', 200 / 0.968, 'MU')
show('bem-007 200/0.67', 200 / 0.67, 'MU')
show('bem-008 TPR20,10', 1.2661 * 0.574 - 0.0595)
show('bem-008 no offset', 1.2661 * 0.574)
show('bem-011 R90 16/4', 16 / 4, 'cm'); show('bem-011 16/3', 16 / 3, 'cm')
show('bem-015 Ep0', 0.22 + 1.98 * 6.0 + 0.0025 * 36, 'MeV')
show('bem-015 with 1.09', 0.22 + 1.09 * 6.0 + 0.0025 * 36, 'MeV')
show('bem-015 2.33*6', 2.33 * 6, 'MeV')
E0 = 2.33 * 4.8
show('bem-016 E0', E0, 'MeV'); show('bem-016 E(2)', E0 * (1 - 2 / 6), 'MeV'); show('bem-016 lost', E0 * 2 / 6, 'MeV')
show('bem-016 2.4*4.8', 2.4 * 4.8, 'MeV')
show('bem-024 gradient 60/6 *1', 60 / 6 * 1.0, '%')
show('bem-025 gamma', math.hypot(1.5 / 2, 1.0 / 2))
mu = math.log(1 / 0.574) / 10
show('bem-026 rate %/mm', mu * 10, '%/mm'); show('bem-026 error', (math.exp(mu * 0.186) - 1) * 100, '%')

print('--- lesson numbers')
show('4A/P 8x15', 4 * 120 / 46, 'cm')
F = (121.5 / 130) ** 2 / (101.5 / 110) ** 2
show('Mayneord F', F); show('PDD at SSD 120', 67.0 * F, '%')
show('TMR from PDD', 0.670 * (110 / 101.5) ** 2 * 1.000 / 1.004)
show('TMR with Sp(10.15)=1.0006', 0.670 * (110 / 101.5) ** 2 * 1.0006 / 1.004)
show('lesson MU SSD 105', 180 / (1.028 * 0.764 * (101.5 / 106.5) ** 2 * 0.70 * 0.97), 'MU')
R50 = 1.029 * 4.62 - 0.06
show('R50 from I50 4.62', R50, 'cm'); show('E0', 2.33 * R50, 'MeV'); show('dref', 0.6 * R50 - 0.1, 'cm')
show('Ep0 for Rp 4.8', 0.22 + 1.98 * 4.8 + 0.0025 * 4.8 ** 2, 'MeV')
show('CET depth', 1.0 + 3.0 * 0.26, 'cm')
show('electron gap fv 86', (86 / 91) ** 2); show('nominal (100/105)^2', (100 / 105) ** 2)
show('nominal referred to dmax 2.6 (102.6/107.6)^2', (102.6 / 107.6) ** 2)
show('gamma 1.5%,1mm / 2%,2mm', math.hypot(0.75, 0.5))
show('Farmer shift 0.6*3.1', 0.6 * 3.1, 'mm')

print('--- worked problems')
# p01
dpm = (101.5 / 121.5) ** 2
show('p01 dose/MU at dmax SSD120', dpm); show('p01 MU', 200 / (dpm * 0.67 * F), 'MU')
# p02
isf = (101.5 / 106.5) ** 2
show('p02 ISF', isf); show('p02 open', 1.028 * 0.764 * isf); show('p02 MU', 180 / (1.028 * 0.764 * isf * 0.70 * 0.97), 'MU')
# p03
eq = 4 * 120 / 46; fr = (eq - 10) / 2
Sc = 1 + fr * 0.011; Sp = 1 + fr * 0.008; T = 0.805 + fr * 0.007
show('p03 eq sq', eq, 'cm'); show('p03 frac', fr); show('p03 Sc', Sc); show('p03 Sp', Sp); show('p03 TMR', T)
show('p03 dose/MU', Sc * Sp * T * 0.98); show('p03 MU', 200 / (Sc * Sp * T * 0.98), 'MU')
# p04
show('p04 ISF', (110 / 101.5) ** 2); show('p04 TMR', 0.670 * (110 / 101.5) ** 2 / 1.004); show('p04 no Sp', 0.670 * (110 / 101.5) ** 2)
# p05
a = 200 / 0.714; b = 200 / 0.857
show('p05 water MU', a); show('p05 rad depth', 3 + 6 * 0.25 + 3, 'cm'); show('p05 rad MU', b)
show('p05 TPS vs water %', (236 - a) / a * 100); show('p05 TPS vs rad %', (236 - b) / b * 100)
# p06
m = 100 / 0.780
A = m * 1.0 * (100 / 91.5) ** 2; B = m * 0.553 * (100 / 108.5) ** 2
show('p06 MU/field', m); show('p06 A', A); show('p06 B', B); show('p06 sum', A + B); show('p06 % of 200', (A + B) / 2)
# p07
show('p07 R50', R50); show('p07 E0', 2.33 * R50); show('p07 dref', 0.6 * R50 - 0.1); show('p07 typical E0 2.33*4.8', 2.33 * 4.8)
# p08
g = [0, 5, 10, 15]; I = [1.000, 0.893, 0.803, 0.725]
y = [math.sqrt(1 / v) for v in I]
n = len(g); gm = sum(g) / n; ym = sum(y) / n
bb = sum((gi - gm) * (yi - ym) for gi, yi in zip(g, y)) / sum((gi - gm) ** 2 for gi in g); aa = ym - bb * gm
fv = aa / bb
print('p08 sqrt values', [round(v, 4) for v in y])
show('p08 slope /cm', bb); show('p08 intercept', aa); show('p08 fv = a/b (to dmax point)', fv, 'cm')
show('p08 SSDeff = fv - dmax 2.6', fv - 2.6, 'cm')
show('p08 gap factor', (fv / (fv + 5)) ** 2); show('p08 nominal at dmax', (102.6 / 107.6) ** 2)
show('p08 ratio nominal/eff -1 %', ((102.6 / 107.6) ** 2 / (fv / (fv + 5)) ** 2 - 1) * 100)
# p09
D = 200 / 0.9; gf = (86.1 / 91.1) ** 2
show('p09 Dmax', D); show('p09 gap', gf); show('p09 dose/MU', 0.985 * gf); show('p09 MU', D / (0.985 * gf))
show('p09 nominal (100/105)^2 MU', D / (0.985 * (100 / 105) ** 2)); show('p09 nominal dmax-referred MU', D / (0.985 * (102.6 / 107.6) ** 2))
# p10
show('p10 weq', 1 + 3 * 0.26); show('p10 interp', 90 - 10 * (4.0 - 3.7) / (4.1 - 3.7))
# p11
r = 37 / 65; t = 1.2661 * r - 0.0595; rate = math.log(1 / r) / 10
show('p11 PDD20,10', r); show('p11 TPR', t); show('p11 TPR diff %', (t - 0.666) / 0.666 * 100)
show('p11 PDD deficit %', (66.1 - 65.0) / 66.1 * 100); show('p11 rate %/mm', rate * 10); show('p11 depth err mm', (66.1 - 65.0) / 66.1 * 100 / (rate * 10))
show('p11 published PDD20,10 from TPR 0.666', (0.666 + 0.0595) / 1.2661)
# p12
x = [0.8012, 0.8031, 0.7995, 0.8040, 0.8008, 0.8022, 0.7987, 0.8027]
mn = st.mean(x); sd = st.stdev(x); se = sd / math.sqrt(len(x))
show('p12 mean', mn); show('p12 sd', sd); show('p12 sd %', sd / mn * 100); show('p12 sem', se); show('p12 sem %', se / mn * 100)
show('p12 diff', 0.812 - mn); show('p12 diff %', (0.812 - mn) / mn * 100); show('p12 diff/sem', (0.812 - mn) / se)
