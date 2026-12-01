"""Independent recalculation of every number in the c_particles package (lessons and bank).
Run: py -3 tools/rv_c_particles.py   (prints each quantity; asserts the values the text states)."""
import math

MP = 938.272      # proton rest energy, MeV
ME = 0.511        # electron rest energy, MeV
MEV = 1.602e-13   # J per MeV
QE = 1.602e-19    # C
ok = True


def chk(label, got, want, tol):
    global ok
    good = abs(got - want) <= tol
    ok = ok and good
    print(f"{'OK ' if good else 'BAD'} {label}: computed {got:.6g}, text {want}")


def R(E):
    return 0.0022 * E ** 1.77


def E_of(Rcm):
    return (Rcm / 0.0022) ** (1 / 1.77)


def bethe(T, I=75e-6):
    g = 1 + T / MP
    b2 = 1 - 1 / g ** 2
    tmax = 2 * ME * b2 * g * g / (1 + 2 * g * ME / MP + (ME / MP) ** 2)
    S = 0.307075 * 0.5551 / b2 * (0.5 * math.log(2 * ME * b2 * g * g * tmax / I ** 2) - b2)
    return S, math.sqrt(b2), tmax


print('--- protonphysics lesson ---')
for E, t in [(70, 4.1), (150, 15.6), (200, 26.0), (230, 33.3), (250, 38.6)]:
    chk(f'range {E} MeV (cm)', R(E), t, 0.06)
S150, b150, tm150 = bethe(150)
S10, b10, _ = bethe(10)
S1, _, _ = bethe(1)
chk('beta 150', b150, 0.507, 0.001)
chk('S/rho 150 (MeV cm2/g)', S150, 5.4, 0.06)
chk('Tmax 150 (MeV)', tm150, 0.35, 0.01)
chk('beta 10', b10, 0.145, 0.001)
chk('S/rho 10', S10, 46, 0.8)
chk('ratio S10/S150', S10 / S150, 8.4, 0.15)
chk('Bethe 1 MeV (keV/um), uncorrected', S1 / 10, 27, 1.0)
chk('lateral spread 2% of R150 (mm)', 0.02 * R(150) * 10, 3, 0.15)
chk('straggling 1% R150 (mm)', 0.01 * R(150) * 10, 1.6, 0.05)
chk('nuclear loss 150', 1 - math.exp(-0.011 * R(150)), 0.16, 0.005)
chk('nuclear loss 200', 1 - math.exp(-0.011 * R(200)), 0.25, 0.005)
chk('54/1.1', 54 / 1.1, 49.1, 0.05)
chk('NNT', 1 / 0.06, 16.7, 0.05)
chk('carbon 150 MeV/u range', R(150) / 3, 5.2, 0.05)
chk('carbon 200 MeV/u LET keV/um', 36 * 4.49 / 10, 16, 0.3)
sw = 1.137 - 4.3e-5 * 10 + 1.84e-3 / 10
chk('s_w,air(10)', sw, 1.137, 0.0005)
chk('(sW)p/(sW)Co', sw * 34.23 / (1.133 * 33.97), 1.011, 0.0005)
# residual range of a 1 MeV proton (for the LET wording): integrate 1/S from 0.05 to 1 MeV with Bethe (rough)
rr, e, de = 0.0, 0.05, 0.001
while e < 1.0:
    rr += de / bethe(e + de / 2)[0]
    e += de
print(f'    residual range of a 1 MeV proton (Bethe, from 50 keV) ~ {rr*1e4:.0f} um; 4 MeV:', end=' ')
rr4, e = rr, 1.0
while e < 4.0:
    rr4 += de / bethe(e + de / 2)[0]
    e += de
print(f'{rr4*1e4:.0f} um; LET at 4 MeV {bethe(4)[0]/10:.1f} keV/um')

print('--- protonsystems lesson ---')
N = 2.0 * 0.15 / (120 * MEV)
chk('protons for 2 Gy in 0.15 kg', N, 1.6e10, 0.05e10)
chk('charge nC', N * QE * 1e9, 2.5, 0.02)
chk('nozzle current pA', N * QE / 60 * 1e12, 42, 0.5)
chk('extracted nA', N * QE / 60 / 0.12 * 1e9, 0.35, 0.005)
chk('power at extraction W', N * QE / 60 / 0.12 * 250e6, 0.087, 0.001)
chk('gamma 230', 1 + 230 / MP, 1.245, 0.001)
chk('quadrature sigma', math.hypot(4, 3), 5, 1e-9)
chk('80-20 of Gaussian edge / sigma', 2 * 0.8416212, 1.683, 0.001)
chk('penumbra mm', 1.683 * 5, 8.4, 0.02)
chk('margin 12 cm (cm)', 0.035 * 12 + 0.1, 0.52, 1e-9)
chk('bone shift (mm)', 2.0 * (1.60 - 1.50) * 10, 2.0, 1e-9)
chk('dose ratio', 0.80 / 0.30, 2.7, 0.05)

print('--- mrlinac lesson ---')
pc = lambda T: math.sqrt(T * T + 2 * T * ME)
r = lambda T, B: pc(T) / (299.8 * B) * 1000
chk('pc 1 MeV', pc(1), 1.42, 0.005)
chk('r 1 MeV 1.5 T', r(1, 1.5), 3.2, 0.05)
chk('r 1 MeV 0.35 T', r(1, 0.35), 13.6, 0.06)
chk('r 0.5 MeV 1.5 T', r(0.5, 1.5), 1.9, 0.05)
chk('r 2 MeV 1.5 T', r(2, 1.5), 5.5, 0.05)
g = 1 + 1 / ME
f = QE * 1.5 / (2 * math.pi * g * 9.109e-31)
chk('f GHz', f / 1e9, 14.2, 0.05)
chk('period ps', 1 / f * 1e12, 70, 0.5)
chk('NR underestimate', 1 - math.sqrt(2 * ME * 1) / pc(1), 0.29, 0.005)
chk('ratio radii', 1.5 / 0.35, 4.29, 0.01)
chk('MR dose example Gy', 18.50 * 0.05400 * 0.986 * 0.994, 0.979, 0.0005)

print('--- bank: multiple choice ---')
chk('par-003 key', 2.0e9 * 5.4 * MEV * 1000, 1.73, 0.005)
chk('par-003 grams', 2.0e9 * 5.4 * MEV, 0.00173, 0.000005)
chk('par-003 energy', 2.0e9 * 150 * MEV * 1000, 48, 0.1)
chk('par-003 eV', 2.0e9 * 5.4 * 1.602e-19 * 1000 * 1e6, 1.7, 0.05)  # in micro-Gy
chk('par-007 inverted', 1 / (sw * 34.23 / (1.133 * 33.97)), 0.989, 0.0005)
chk('par-007 s only', sw / 1.133, 1.003, 0.0005)
chk('par-007 W only', 34.23 / 33.97, 1.008, 0.0005)
chk('par-008', R(150) * 12 / 36, 5.2, 0.05)
chk('par-013 linear', 1.683 * 7, 11.8, 0.05)
chk('par-013 air only', 1.683 * 4, 6.7, 0.05)
chk('par-016', (0.035 * 12.0 + 0.1) * 10, 5.2, 1e-9)
chk('par-019 wrong reference', 0.10 / 1.5 * 20, 1.3, 0.05)
chk('par-021 r', r(1, 1.5), 3.2, 0.05)
chk('par-021 NR', math.sqrt(2 * ME) / (299.8 * 1.5) * 1000, 2.2, 0.06)
chk('par-021 diameter', 2 * r(1, 1.5), 6.3, 0.05)
d = 18.50 * 0.05400
chk('par-027 key', d * 0.986 * 0.994, 0.979, 0.0005)
chk('par-027 no kB', d * 0.986, 0.985, 0.0005)
chk('par-027 divide', d * 0.986 / 0.994, 0.991, 0.0005)
chk('par-027 no kQ', d * 0.994, 0.993, 0.0005)

print('--- bank: worked problems ---')
chk('p01 a', R(160), 17.53, 0.005)
chk('p01 b', E_of(14.0), 140.9, 0.05)
chk('p01 c E', E_of(R(160) - 3.0), 143.9, 0.05)
chk('p01 c loss', 160 - E_of(R(160) - 3.0), 16.1, 0.05)
chk('p01 d mm', 0.011 * R(160) * 10, 1.9, 0.05)
Dp = 60 / 1.1
chk('p02 a', Dp, 54.55, 0.005)
chk('p02 a/fx', Dp / 30, 1.818, 0.0005)
chk('p02 b', Dp * 1.2, 65.5, 0.05)
chk('p02 c', Dp * 1.04, 56.7, 0.05)
chk('p02 c %', (Dp * 1.04 / 60 - 1) * 100, -5.5, 0.05)
chk('p02 d', 54 / 1.1 * 1.2, 58.9, 0.05)
D1 = 1e9 * 5.4 * MEV * 1000
chk('p03 a', D1, 0.865, 0.0005)
chk('p03 b', math.exp(-0.011 * 15), 0.848, 0.0005)
chk('p03 c', 2.0 / 3.4 / D1 * 1e9 / 1e8, 6.80, 0.005)
chk('p04 a', R(200), 26.02, 0.005)
chk('p04 b', R(200) / 3, 8.67, 0.005)
chk('p04 c', 36 * 4.49, 161.6, 0.05)
chk('p04 d C /1e7', 1 / (36 * 4.49 * MEV * 1000) / 1e7, 3.86, 0.005)
chk('p04 d p /1e9', 1 / (4.49 * MEV * 1000) / 1e9, 1.39, 0.005)
chk('p05 a /1e10', N / 1e10, 1.56, 0.005)
chk('p05 d extraction mW', N * QE / 60 / 0.12 * 250e6 * 1e3, 86.8, 0.05)
chk('p05 d nozzle mW', N * QE / 60 * 150e6 * 1e3, 6.25, 0.005)
m = 0.035 * 14 + 0.1
chk('p06 a', m, 0.59, 1e-9)
chk('p06 b with', E_of(14 + m), 144.2, 0.05)
chk('p06 c worst', 14 + m + 0.035 * (14 + m) + 0.1, 15.20, 0.005)
chk('p07 Emin', E_of(8.0), 102.7, 0.05)
chk('p07 Emax', E_of(14.0), 140.9, 0.05)
chk('p07 step', (E_of(14) - E_of(8)) / 12, 3.2, 0.03)
chk('p07 first step (low energy)', E_of(8.5) - E_of(8.0), 3.6, 0.05)
chk('p07 last step (high energy)', E_of(14.0) - E_of(13.5), 2.9, 0.05)
chk('p07 field s', 13 * 600 * 0.005 + 12 * 1.0, 51, 1e-9)
chk('p08 a 0.5', r(0.5, 1.5), 1.94, 0.005)
chk('p08 a 2.0', r(2, 1.5), 5.47, 0.005)
chk('p08 d 0.35', 2 * r(1, 0.35), 27.1, 0.05)
kTP = (273.2 + 21.5) / (273.2 + 20) * (101.3 / 100.6)
kpol = (18.62 + 18.54) / (2 * 18.62)
Mc = 18.62 * kTP * kpol * 1.003
Dm = Mc * 0.05360 * 0.986 * 0.994
chk('p09 kTP', kTP, 1.0121, 0.00005)
chk('p09 kpol', kpol, 0.99785, 0.000005)
chk('p09 Mcorr', Mc, 18.861, 0.0005)
chk('p09 D', Dm, 0.9908, 0.00005)
chk('p09 dev %', (Dm - 1) * 100, -0.92, 0.005)
before = [5 * 8 * 6, 3 * 7 * 7, 6 * 6 * 3, 2 * 9 * 4]
after = [5 * 8 * 3, 3 * 7 * 3, 4 * 6 * 2, 2 * 9 * 1]
chk('p10 before', sum(before), 567, 0)
chk('p10 after', sum(after), 249, 0)
chk('p10 fall %', (1 - sum(after) / sum(before)) * 100, 56, 0.2)
print('ALL OK' if ok else 'SOME CHECKS FAILED')
