# Independent examiner recalculation for package c_planning_a (bank/q_c_planning_a.json and src/content/c_planning_a.js).
# Run from the lab folder:  py -3 tools/rv_c_planning_a.py
import math

OUT = []


def show(name, val, unit=''):
    OUT.append(f'{name:42s} {val:.5g} {unit}')


# ---------------- lessons
show('tps lesson d_rad', 3 + 6 * 0.25 + 3, 'cm')
show('tps lesson EPL factor', math.exp(0.046 * (12 - 7.5)))
show('tps lesson MU', 200 / (1.0 * 1.020 * 0.790), 'MU')
show('MC voxel sqrt8', math.sqrt(8))
show('margin lesson', 2.5 * 2 + 0.7 * 3, 'mm')
show('Paddick lesson', 28 ** 2 / (30 * 40))
show('coverage lesson', 28 / 30)
show('HU lesson', 1000 * (0.0475 - 0.19) / 0.19, 'HU')
show('rotation lesson 1 deg 100 mm', 100 * math.tan(math.radians(1)), 'mm')
show('Dice lesson', 36 / 44)
show('equiv square 10x20 (added)', 2 * 10 * 20 / (10 + 20), 'cm')
show('ISF 100->110 SSD, dmax 1.5 (added)', ((100 + 1.5) / (110 + 1.5)) ** 2)

# ---------------- MCQs
show('pla-003 d_rad', 4 + 6 * 0.25 + 5, 'cm')
show('pla-003 distractor 0.75', 4 + 6 * 0.75 + 5, 'cm')
show('pla-005 sqrt8', math.sqrt(8))
show('pla-006 N', 4e7 * (2 / 1) ** 2)
show('pla-016 M', 2.5 * 1.6 + 0.7 * 2.4, 'mm')
show('pla-016 swapped', 2.5 * 2.4 + 0.7 * 1.6, 'mm')
show('pla-016 sum', 2.5 * (1.6 + 2.4), 'mm')
show('pla-019 wedge', 90 - 110 / 2, 'deg')
show('pla-021 E for R80=5', 3 * 5, 'MeV')
show('pla-027 disp', 120 * math.sin(math.radians(1.5)), 'mm')
show('pla-027 half angle', 120 * math.sin(math.radians(0.75)), 'mm')
show('pla-029 Dice', 60 / 76)
show('pla-029 Jaccard', 30 / 46)
show('pla-029 30/40, 30/36', 30 / 40)
show('pla-029 30/36', 30 / 36)
show('pla-030 range lo', 40 - 200, 'HU')
show('pla-033 HU', 1000 * (0.5 - 1), 'HU')

# ---------------- pla-p01
scp = 1.012 * 1.006
dpm = 1.000 * scp * 0.781 * 0.968
mu = 200 / dpm
show('p01 Scp', scp)
show('p01 D/MU', dpm, 'cGy/MU')
show('p01 MU', mu, 'MU')
show('p01 diff rel independent (rounded 260)', (268 - 260) / 260 * 100, '%')
show('p01 diff rel independent (unrounded)', (268 - mu) / mu * 100, '%')
show('p01 diff rel TPS (rounded 260)', (268 - 260) / 268 * 100, '%')

# ---------------- pla-p02
drad = 4 + 9 * 0.26 + 4
f = math.exp(0.046 * (17 - drad))
show('p02 d_rad', drad, 'cm')
show('p02 factor', f)
show('p02 corrected', 1.6 * f, 'Gy')
show('p02 true', 1.6 * f * 0.88, 'Gy')
show('p02 over', (1 / 0.88 - 1) * 100, '%')

# ---------------- pla-p03
TA = [59.0, 60.5, 61.0, 58.0, 62.0]; RA = [36, 44, 48, 30]
TB = [57.5, 59.0, 60.0, 58.5, 60.5]; RB = [33, 38, 41, 28]
for nm, T, R in (('A', TA, RA), ('B', TB, RB)):
    ft = sum((d - 60) ** 2 for d in T) / 5
    fr = sum(max(0, d - 40) ** 2 for d in R) / 4
    show(f'p03 F{nm}', ft + 0.5 * fr)
    show(f'p03 mean {nm}', sum(T) / 5, 'Gy')
    show(f'p03 mean {nm} pct', sum(T) / 5 / 60 * 100, '%')
show('p03 min B pct', 57.5 / 60 * 100, '%')

# ---------------- pla-p04
S = math.sqrt(1.8 ** 2 + 2.4 ** 2 + 1.0 ** 2); s = math.sqrt(2.2 ** 2 + 1.5 ** 2)
S2 = math.sqrt(0.5 ** 2 + 2.4 ** 2 + 1.0 ** 2)
show('p04 Sigma', S, 'mm'); show('p04 sigma', s, 'mm')
show('p04 M', 2.5 * S + 0.7 * s, 'mm'); show('p04 Sigma IG', S2, 'mm'); show('p04 M IG', 2.5 * S2 + 0.7 * s, 'mm')

# ---------------- pla-p05
for nm, mid, far in (('6', 62.0, 36.0), ('18', 77.0, 60.0)):
    r = (100 + far) / (2 * mid)
    show(f'p05 ratio {nm} MV', r * 100, '%'); show(f'p05 max {nm} MV', 200 * r, 'cGy')

# ---------------- pla-p06 (D98% corrected to 56.1 Gy, below the 95% isodose of 57.0 Gy)
TV, PIV, TVP = 48.0, 62.4, 45.6
show('p06 coverage', TVP / TV); show('p06 selectivity', TVP / PIV)
show('p06 Paddick', TVP ** 2 / (TV * PIV)); show('p06 RTOG', PIV / TV)
show('p06 HI (D98 56.1)', (63.9 - 56.1) / 61.2)
show('p06 HI (original D98 57.0)', (63.9 - 57.0) / 61.2)

# ---------------- pla-p07
show('p07 depth', 2.8 + 0.5, 'cm'); show('p07 dose at max', 2.5 / 0.9, 'Gy')
show('p07 Rp below skin 12 MeV', 6.0 - 0.5, 'cm'); show('p07 15 vs 12', 7.5 - 6.0, 'cm')

# ---------------- pla-p08
HU = [30, 40, 20, -700, -720, -710, -690, 10, 450, 500]
ED = [1 + h / 1000 if h <= 0 else 1 + 0.0006 * h for h in HU]
show('p08 sum ED', sum(ED), 'cm'); show('p08 delta', 2 * 0.0006 * 80, 'cm')
show('p08 dose change', (math.exp(-0.045 * 0.096) - 1) * 100, '%')

# ---------------- pla-p09
tr = math.sqrt(1.0 ** 2 + 0.8 ** 2 + 1.5 ** 2); rot = 90 * math.radians(1.2)
reg = math.sqrt(tr ** 2 + rot ** 2)
Sr = math.sqrt(3.0 ** 2 + reg ** 2)
show('p09 translation', tr, 'mm'); show('p09 rotation', rot, 'mm'); show('p09 combined (quadrature)', reg, 'mm')
show('p09 worst case (sum)', tr + rot, 'mm')
show('p09 Sigma', Sr, 'mm'); show('p09 M with', 2.5 * Sr + 0.7 * 2.5, 'mm'); show('p09 M without', 2.5 * 3 + 0.7 * 2.5, 'mm')
show('p09 increase', 2.5 * Sr - 7.5, 'mm')

print('\n'.join(OUT))
