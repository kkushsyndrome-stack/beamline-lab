"""Independent review arithmetic for package c_dm_xray (xraygen, radiography, dxdetectors).
Recomputes every number in the multiple-choice items, worked problems and lesson worked numbers. Prints a table."""
import math

rows = []


def chk(label, got, want, tol=0.006):
    ok = abs(got - want) <= tol * max(1.0, abs(want))
    rows.append((label, got, want, 'ok' if ok else 'MISMATCH'))


ln, log10, e, sqrt = math.log, math.log10, math.exp, math.sqrt
sind = lambda d: math.sin(math.radians(d))

# ---------------- xraygen lesson
chk('yield 1e-9*74*80000 (%)', 1e-9 * 74 * 80000 * 100, 0.6, 0.02)
chk('ripple 80*(1-0.035)', 80 * (1 - 0.035), 77.2)
chk('HU 90*320*0.2*1.35', 90 * 320 * 0.2 * 1.35, 7776)
chk('stored after 10', 120000 + 10 * 7776, 197760)
chk('fraction of 300000 (%)', 197760 / 300000 * 100, 65.9)
chk('eff focal 10 sin12', 10 * sind(12), 2.08)
chk('eff focal 10 sin7', 10 * sind(7), 1.22)
chk('3 HVL transmission (%)', 0.5 ** 3 * 100, 12.5)
chk('ESAK 48*25*(100/75)^2*1.35', 48 * 25 * (100 / 75) ** 2 * 1.35, 2880)
chk('1.15^2', 1.15 ** 2, 1.32)
m = [4.02, 4.10, 4.06]
mu = sum(m) / 3
sd = sqrt(sum((x - mu) ** 2 for x in m) / 2)
chk('mean', mu, 4.06)
chk('sd', sd, 0.04)
chk('cv (%)', sd / mu * 100, 0.99)
# new lesson numbers (review additions)
chk('Compton 60 keV at 90 deg', 60 / (1 + 60 / 511 * (1 - math.cos(math.radians(90)))), 53.7)
chk('Compton 60 keV at 180 deg', 60 / (1 + 60 / 511 * 2), 48.6)
chk('HU to J (single phase rms) 1 HU', 1 / sqrt(2), 0.707)
chk('generator 100 kV 800 mA (kW)', 100 * 800 / 1000, 80)

# ---------------- xraygen MCQ
chk('dxa-008', 40 * 12 / 1.8 ** 2, 148.1)
chk('dxa-008 d1', 40 * 12 / 1.8, 266.7)
chk('dxa-008 d2 inverse cube', 40 * 12 / 1.8 ** 3, 82.3)
chk('dxa-009', 20 * (70 / 85) ** 2, 13.56)
chk('dxa-009 linear', 20 * 70 / 85, 16.47)
chk('dxa-009 linear inverted', 20 * 85 / 70, 24.29)
chk('dxa-009 square inverted (not offered)', 20 * (85 / 70) ** 2, 29.49)
chk('dxa-009 kV rise (%)', (85 / 70 - 1) * 100, 21.4)
chk('dxa-010', 100 * 200 * 0.5 * 1.35, 13500)
chk('dxa-010 d 1.41', 100 * 200 * 0.5 * 1.41, 14100)
chk('dxa-010 d 1s', 100 * 200 * 1 * 1.35, 27000)

# ---------------- xraygen worked problems
chk('p01 a', 90 * 320 * 0.20 * 1.35, 7776)
chk('p01 b', (120000 + 77760) / 300000 * 100, 65.92)
chk('p01 c', 197760 - 90 * 700, 134760)
chk('p01 d', 40000 / (90 * 320 * 1.35), 1.029)
pts = [(0, 100), (1, 80), (2, 64.5), (3, 52.5), (4, 43), (5, 35), (6, 29), (8, 20), (10, 14)]


def tlog(level):
    for (t0, y0), (t1, y1) in zip(pts, pts[1:]):
        if y0 >= level >= y1:
            return t0 + (t1 - t0) * ln(y0 / level) / ln(y0 / y1)


def ylog(t):
    for (t0, y0), (t1, y1) in zip(pts, pts[1:]):
        if t0 <= t <= t1:
            return y0 * e((t - t0) / (t1 - t0) * ln(y1 / y0))


h1 = tlog(50)
h2t = tlog(25)
chk('p02 HVL1', h1, 3.24)
chk('p02 t(25)', h2t, 6.80)
chk('p02 HVL2', h2t - h1, 3.55)
chk('p02 HC', h1 / (h2t - h1), 0.91)
chk('p02 mu (mm-1)', ln(2) / h1, 0.214)
chk('p02 2*HVL1', 2 * h1, 6.49)
chk('p02 T(2 HVL1)', ylog(2 * h1), 26.5)
chk('p03 incident', 48 * 25 * (100 / 75) ** 2, 2133)
chk('p03 ESAK', 48 * 25 * (100 / 75) ** 2 * 1.35, 2880)
y90 = 48 * (90 / 80) ** 2
chk('p03 Y90', y90, 60.75)
chk('p03 incident 90', y90 * 15 * (100 / 75) ** 2, 1620)
chk('p03 ESAK 90', y90 * 15 * (100 / 75) ** 2 * 1.35, 2187)
chk('p03 ratio', 2187 / 2880, 0.759)

# ---------------- radiography lesson
chk('e^-4 (%)', e(-4) * 100, 1.83)
chk('SPR3 contrast', 1 / 4, 0.25)
chk('grid lesson transmitted', (0.6 * 1 + 0.1 * 4) / 5, 0.2)
chk('grid lesson K', (0.6 / (0.6 + 0.4)) / (1 / 5), 3.0)
chk('airgap M 180', 180 / 165, 1.09)
chk('airgap M 100', 100 / 85, 1.18)
chk('lesson M', 100 / 70, 1.43)
chk('lesson Ug', 0.3 * 30 / 70, 0.13, 0.03)
chk('Nyquist 0.15', 1 / 0.3, 3.33)
chk('SID mAs 1.8^2', 1.8 ** 2, 3.24)
chk('entrance ratio', 3.24 * (80 / 160) ** 2, 0.81)
chk('AEC time', 2.5 / 12.5, 0.2)
chk('DI +1 factor', 10 ** 0.1, 1.26)
chk('DI +3 factor', 10 ** 0.3, 2.0)
chk('DI 300/400', 10 * log10(0.75), -1.25)
chk('sqrt 0.75', sqrt(0.75), 0.866)
chk('BMD', 3.6 / 4.0, 0.90)
chk('T-score', (0.90 - 1.05) / 0.12, -1.25)
chk('LSC factor 1.96*sqrt2', 1.96 * sqrt(2), 2.77)
chk('LSC 1.0% precision', 2.77 * 1.0, 2.77)
chk('pano magnification 1.25 vertical', 1.25, 1.25)

# ---------------- radiography MCQ
chk('dxa-016', 10 ** 0.3, 1.995)
chk('dxa-018', 0.6 * 10 / 90, 0.0667)
chk('dxa-018 SID slip', 0.6 * 10 / 100, 0.060)
chk('dxa-018 0.667 = 0.6*10/9', 0.6 * 10 / 9, 0.667)
chk('dxa-019', (180 / 100) ** 2 * (80 / 160) ** 2, 0.81)
chk('dxa-019 d', (100 / 180) ** 2, 0.309)
chk('dxa-020', 4 * 5, 20)

# ---------------- radiography worked problems
P, S, Tp, Ts = 1, 3, 0.70, 0.10
tr = (Tp * P + Ts * S) / (P + S)
chk('p04 transmission', tr, 0.25)
chk('p04 B', 1 / tr, 4.0)
chk('p04 SPR grid', Ts * S / (Tp * P), 0.4286)
chk('p04 SF no grid', S / (P + S), 0.75)
chk('p04 SF grid', Ts * S / (Tp * P + Ts * S), 0.30)
chk('p04 C no grid', 1 / (1 + 3), 0.25)
chk('p04 C grid', 1 / (1 + 0.3 / 0.7), 0.70)
chk('p04 K', 0.70 / 0.25, 2.8)
chk('p04 selectivity', 0.7 / 0.1, 7.0)
chk('p04 mAs', 8 * 4, 32)
M = 150 / 130
chk('p05 M', M, 1.154)
chk('p05 image', 5 * M, 5.77)
ug = 1.0 * (M - 1)
chk('p05 Ug', ug, 0.154)
chk('p05 total', sqrt(ug ** 2 + 0.15 ** 2), 0.215)
ug2 = 0.6 * (M - 1)
chk('p05 Ug 0.6', ug2, 0.092)
chk('p05 total 0.6', sqrt(ug2 ** 2 + 0.15 ** 2), 0.176)
chk('p05 reduction (%)', (1 - sqrt(ug2 ** 2 + 0.0225) / sqrt(ug ** 2 + 0.0225)) * 100, 18.0)
chk('p05 e', (100 / 150) ** 2, 0.444)
chk('p06 DI1', 10 * log10(1250 / 800), 1.94)
chk('p06 DI2', 10 * log10(500 / 800), -2.04)
chk('p06 over (%)', (1250 / 800 - 1) * 100, 56.25)
chk('p06 mAs1', 12.5 * 800 / 1250, 8.0)
chk('p06 mAs2', 6.3 * 800 / 500, 10.08)
chk('p06 SNR', sqrt(500 / 800), 0.79)

# ---------------- dxdetectors lesson
chk('CsI 600um', 1 - e(-45 * 0.06), 0.933)
chk('CsI 150um', 1 - e(-45 * 0.015), 0.491)
chk('fill factor', (0.125 / 0.15) ** 2, 0.694)
chk('DQE0 bound', 0.93 * 0.85, 0.79)
chk('a-Se pairs', 60000 / 50, 1200)
chk('Nyquist 0.2', 1 / 0.4, 2.5)
chk('Nyquist 0.1', 1 / 0.2, 5.0)
chk('sinc at Nyquist', math.sin(math.pi / 2) / (math.pi / 2), 0.637)
chk('II gain', (23 / 2.5) ** 2 * 50, 4232)
chk('II mag', (15 / 2.5) ** 2, 36)
chk('flat-field corr', 800 / 1400 * 1300, 742.9)
chk('no gain step error (%)', (800 / 742.857 - 1) * 100, 7.7)
chk('lesson DQE(1) example', 0.8 ** 2 / (75000 * 1.6e-5), 0.533)

# ---------------- dxdetectors MCQ
chk('dxa-028', 1 / (2 * 0.15), 3.33)
chk('dxa-028 fs', 1 / 0.15, 6.67)
chk('dxa-028 half', 1 / 0.6, 1.67)
chk('dxa-029', (23 / 2.5) ** 2 * 50, 4232)
chk('dxa-029 d linear', 23 / 2.5 * 50, 460)
chk('dxa-029 d mag', (15 / 2.5) ** 2 * 50, 1800)
chk('dxa-030', 1 - e(-2.7), 0.933)
chk('dxa-030 0.6 cm', 1 - e(-27), 1.0)
chk('dxa-030 1-1/e', 1 - e(-1), 0.632)

# ---------------- dxdetectors worked problems
q = 30000 * 2.5
chk('p07 q', q, 75000)
d1 = 0.8 ** 2 / (q * 1.6e-5)
d3 = 0.35 ** 2 / (q * 0.7e-5)
chk('p07 DQE1', d1, 0.533)
chk('p07 DQE3', d3, 0.233)
chk('p07 NEQ1', q * d1, 40000)
chk('p07 NEQ3', q * d3, 17500)
chk('p07 DQE low', 0.64 / (15000 * 1.0e-4), 0.427)
chk('p07 quantum NNPS', 1.6e-5 * 5, 8.0e-5)
chk('p07 NNPS rise', 1.0e-4 / 1.6e-5, 6.25)
chk('p08 a', (1450 - 100) / (2000 - 100) * 1800, 1278.9)
chk('p08 b (%)', (1350 / 1278.947 - 1) * 100, 5.56)
chk('p08 c', (1270 + 1285 + 1262 + 1291) / 4, 1277)

bad = 0
for lab, got, want, st in rows:
    print(f'{lab:38s} {got:14.5g} {want:12.5g}  {st}')
    bad += st != 'ok'
print(f'{len(rows)} checks, {bad} mismatches')
