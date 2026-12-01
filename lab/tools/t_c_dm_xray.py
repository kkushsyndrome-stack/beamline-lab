"""Arithmetic checks for the package c_dm_xray (modules xraygen, radiography, dxdetectors).
Every number used in a lesson worked example, a question or a solution is computed or asserted here.
It does not write the bank file.  Run: py -3 tools/t_c_dm_xray.py
"""
import math

fails = []


def chk(name, got, want, tol=0.005):
    ok = abs(got - want) <= tol * max(abs(want), 1e-12) if want != 0 else abs(got) < 1e-9
    print(('ok   ' if ok else 'FAIL ') + name + ': ' + format(got, '.6g') + ' (want ' + format(want, '.6g') + ')')
    if not ok:
        fails.append(name)


# ---------------------------------------------------------------- xraygen
print('--- xraygen')
# line focus: effective length = actual length x sin(theta)
chk('eff focal 10 mm track 12 deg', 10 * math.sin(math.radians(12)), 2.079, 0.002)
chk('eff focal 10 mm track 7 deg', 10 * math.sin(math.radians(7)), 1.219, 0.002)
chk('eff focal 8 mm track 10 deg', 8 * math.sin(math.radians(10)), 1.389, 0.002)
# heat units, kV mA s x waveform factor
chk('HU 3-phase 100 kV 200 mA 0.5 s', 100 * 200 * 0.5 * 1.35, 13500)
chk('HU 1-phase 80 kV 400 mA 0.1 s', 80 * 400 * 0.1 * 1.0, 3200)
# WP x01: 10 exposures 90 kV 320 mA 0.20 s, three phase 1.35
hu1 = 90 * 320 * 0.20 * 1.35
chk('HU one exposure x01', hu1, 7776)
chk('HU 10 exposures x01', 10 * hu1, 77760)
# cooling of anode 300 kHU capacity: start 60 kHU stored, add 77.76, cooling 20 HU/s? (kept simple, below)
store0 = 120000.0
cap = 300000.0
chk('stored after run x01', store0 + 10 * hu1, 197760)
# cool for 90 s at 700 HU/s (assumed mean rate)
chk('stored after cooling x01', store0 + 10 * hu1 - 90 * 700, 134760)
chk('percent of capacity after run', 100 * (store0 + 10 * hu1) / cap, 65.92, 0.002)
# single-phase equivalent of same exposure (factor 1.0): max mA time
# max exposure time at 90 kV 320 mA for the rating HU limit of 40,000 HU single exposure (3-phase)
chk('max time for 40 kHU at 90 kV 320 mA', 40000 / (90 * 320 * 1.35), 1.0288, 0.002)

# HVL from transmission data (log-linear interpolation), x02
# readings (relative air kerma) for added Al thickness in mm
data = [(0.0, 100.0), (1.0, 80.0), (2.0, 64.5), (3.0, 52.5), (4.0, 43.0), (5.0, 35.0), (6.0, 29.0), (8.0, 20.0), (10.0, 14.0)]


def thick_at(frac, d):
    target = d[0][1] * frac
    for (t0, k0), (t1, k1) in zip(d, d[1:]):
        if k0 >= target >= k1:
            return t0 + (t1 - t0) * (math.log(k0) - math.log(target)) / (math.log(k0) - math.log(k1))
    raise ValueError


h1 = thick_at(0.5, data)
chk('HVL1 x02', h1, 3.24, 0.005)
t25 = thick_at(0.25, data)
h2 = t25 - h1
print('t(25%)', t25, 'HVL1', h1, 'HVL2', h2)
chk('HVL2 x02', h2, 3.55, 0.005)
chk('homogeneity coefficient', h1 / h2, 0.913, 0.005)
chk('mu from HVL1 3.2 mm (per mm)', math.log(2) / 3.2, 0.2166, 0.002)
chk('trans at 3 HVL1', 100 * 0.5 ** 3, 12.5)
# check the percentages
print('transmission at 3.3 mm approx', 52.5 + (43.0 - 52.5) * 0.3)

# x03: technique conversion, output ~ kV^2
chk('output ratio 70->85 kV squared', (85 / 70) ** 2, 1.4745, 0.001)
chk('mAs to keep tube output 70->85', 20 * (70 / 85) ** 2, 13.56, 0.002)
chk('15% rule factor (1.15)^2', 1.15 ** 2, 1.3225)
# x03 numbers: output at 1 m 80 kV: 48 uGy/mAs; use 25 mAs at 80 kV, FSD 75 cm; BSF 1.35
Y80 = 48.0
Ki = Y80 * 25 * (100 / 75) ** 2
chk('incident kerma x03', Ki, 2133.3, 0.001)
chk('ESAK x03 (BSF 1.35)', Ki * 1.35, 2880.0, 0.001)
# change to 90 kV with Y proportional kV^2 and 15 mAs, FSD 75
Y90 = Y80 * (90 / 80) ** 2
chk('Y90', Y90, 60.75, 0.001)
Ki2 = Y90 * 15 * (100 / 75) ** 2
chk('incident kerma 90 kV 15 mAs', Ki2, 1620.0, 0.001)
chk('ESAK 90 kV 15 mAs', Ki2 * 1.35, 2187.0, 0.001)
chk('ESAK ratio', Ki2 / Ki, 0.759, 0.002)
# MCQ inverse square: 40 uGy/mAs at 1 m (as stated), 12 mAs, at 1.8 m
chk('MCQ inverse square', 40 * 12 / 1.8 ** 2, 148.15, 0.001)
# Efficiency
chk('efficiency 74 * 1e-9 * 80000', 1e-9 * 74 * 80000, 0.00592, 0.002)
# second MCQ: kV 70 -> 85 output
# Fano-like: exponent check not needed
# Tungsten K edge / Mo
print('W K edge 69.5 keV, Mo K lines about 17.5 and 19.6 keV (typical, typical text values)')

# ---------------------------------------------------------------- radiography
print('--- radiography')
# MCQ geometric unsharpness: f 0.6, SID 100, OID 10
SID, OID = 100.0, 10.0
SOD = SID - OID
M = SID / SOD
chk('M', M, 1.1111, 0.001)
chk('Ug MCQ', 0.6 * (M - 1), 0.0667, 0.005)
chk('Ug alt formula f*OID/SOD', 0.6 * OID / SOD, 0.0667, 0.005)
# MCQ SID change: SID 100 -> 180, thickness 20 cm
r = (180 / 100) ** 2 * (80 / 160) ** 2
chk('ESAK ratio SID change', r, 0.81, 0.001)
chk('mAs ratio', (180 / 100) ** 2, 3.24)
chk('mAs 10 -> ', 10 * 3.24, 32.4)
# Bucky: 4 mAs no grid, B = 5
chk('mAs with grid', 4 * 5, 20)
# DI
chk('DI 2x target', 10 * math.log10(2), 3.0103, 0.002)
chk('DI 1250/800', 10 * math.log10(1250 / 800), 1.938, 0.002)
chk('DI 400 vs 800', 10 * math.log10(400 / 800), -3.0103, 0.002)
chk('EI factor for DI +1', 10 ** 0.1, 1.2589, 0.001)
chk('EI factor for DI -2', 10 ** -0.2, 0.631, 0.002)
# WP r01: grid
P, S = 1.0, 3.0
Tp, Ts = 0.70, 0.10
Tt = (Tp * P + Ts * S) / (P + S)
chk('Tt', Tt, 0.25)
chk('Bucky B', 1 / Tt, 4.0)
chk('SPR no grid', S / P, 3.0)
chk('SPR with grid', Ts * S / (Tp * P), 0.42857, 0.001)
chk('scatter fraction no grid', S / (P + S), 0.75)
chk('scatter fraction grid', Ts * S / (Tp * P + Ts * S), 0.30)
C0 = 1 / (1 + S / P)
C1 = 1 / (1 + Ts * S / (Tp * P))
chk('contrast factor no grid', C0, 0.25)
chk('contrast factor grid', C1, 0.7)
chk('CIF', C1 / C0, 2.8)
chk('selectivity', Tp / Ts, 7.0)
chk('mAs 8 mAs x B', 8 * 4.0, 32.0)
# if mAs 8 w/o grid; with grid receptor dose same: 32 mAs; ESAK ratio 4
# r01 extra: Grid ratio, h 1.6 mm, D 0.20 mm -> 8:1
chk('grid ratio', 1.6 / 0.20, 8.0)
# cut-off angle of lead strips for 8:1 (tan theta = D/h)
chk('critical angle deg', math.degrees(math.atan(1 / 8)), 7.125, 0.002)
# Grid line frequency 40 lines/cm: strip+interspace pitch 0.25 mm
chk('pitch 40 lines/cm', 10 / 40, 0.25)
# r02: geometry, SID 150, OID 20, f 1.0 mm, object 5 mm, pixel pitch 0.15
SID, OID, f, obj, pitch = 150.0, 20.0, 1.0, 5.0, 0.15
SOD = SID - OID
M = SID / SOD
chk('M r02', M, 1.1538, 0.001)
chk('Ug r02', f * (M - 1), 0.1538, 0.001)
chk('image size r02', obj * M, 5.769, 0.001)
Ud = pitch  # detector blur taken as pixel pitch, referred to the receptor
Ut = math.sqrt((f * (M - 1)) ** 2 + Ud ** 2)
chk('total blur quadrature r02', Ut, 0.2149, 0.002)
chk('referred to object', Ut / M, 0.1862, 0.003)
# smaller focus 0.6 mm
Ug06 = 0.6 * (M - 1)
Ut06 = math.sqrt(Ug06 ** 2 + Ud ** 2)
chk('Ug 0.6', Ug06, 0.0923, 0.001)
chk('Ut 0.6', Ut06, 0.1761, 0.002)
# air gap: OID 20 vs 0; mAs change to keep receptor dose when SID 150 -> 120? skip
# magnification dose: receptor dose with SID 150 vs 100 for same mAs
chk('rec dose ratio 100->150', (100 / 150) ** 2, 0.4444, 0.001)
# MTF cutoff limit by Nyquist
chk('Nyquist 0.15 mm', 1 / (2 * 0.15), 3.333, 0.001)
# r03: exposure index problem. EI measured 1250, target 800, DI action levels given
DI = 10 * math.log10(1250 / 800)
chk('DI r03', DI, 1.94, 0.003)
# to reach the target, change mAs factor 800/1250
chk('mAs factor', 800 / 1250, 0.64)
chk('mAs 12.5 -> ', 12.5 * 0.64, 8.0)
# second image EI 500 vs target 800: DI
chk('DI 500/800', 10 * math.log10(500 / 800), -2.041, 0.003)
chk('mAs scale 800/500', 800 / 500, 1.6)
chk('mAs 6.3 * 1.6', 6.3 * 1.6, 10.08, 0.001)
# quantum noise: SNR ~ sqrt(dose): at EI 500 relative to 800
chk('SNR ratio 500/800', math.sqrt(500 / 800), 0.7906, 0.001)
chk('SNR ratio 1250/800', math.sqrt(1250 / 800), 1.25, 0.001)
# dose area product check: not used
# DXA: areal BMD = BMC / area, 3.6 g over 4.0 cm2 = 0.9 g/cm2
chk('areal BMD', 3.6 / 4.0, 0.9)
# Air gap: scatter angle; skip

# ---------------------------------------------------------------- dxdetectors
print('--- dxdetectors')
chk('Nyquist 0.15 mm pitch', 1 / (2 * 0.15), 3.333, 0.001)
chk('Nyquist 0.2 mm pitch', 1 / (2 * 0.2), 2.5)
chk('Nyquist 0.1 mm', 1 / (2 * 0.1), 5.0)
# II gain: D_in 23 cm, D_out 2.5 cm, flux gain 50
mg = (23 / 2.5) ** 2
chk('minification gain', mg, 84.64, 0.001)
chk('brightness gain', mg * 50, 4232, 0.001)
# magnification mode: input diameter 23 -> 15 cm, minification falls
chk('minification 15 cm', (15 / 2.5) ** 2, 36.0)
chk('ratio of minification 15 vs 23', (15 / 23) ** 2, 0.4253, 0.002)
# absorption efficiency mu 1/ cm: CsI 600 um, mu = 45 cm^-1 -> eta
mu, t = 45.0, 0.06
chk('eta CsI 600 um mu 45', 1 - math.exp(-mu * t), 0.9328, 0.001)
mu2, t2 = 45.0, 0.015
chk('eta 150 um', 1 - math.exp(-mu2 * t2), 0.4912, 0.002)
# CR plate lower: mu 25 /cm, 0.3 mm?
chk('eta mu 25 t 0.03', 1 - math.exp(-25 * 0.03), 0.5276, 0.002)
# a-Se 500 um at mu 8.0 /cm? mu(Se) at 60 keV ~ ; used just as given: 0.05 cm
chk('eta a-Se mu 8 t 0.05', 1 - math.exp(-8 * 0.05), 0.3297, 0.002)
# WP d01 DQE
q = 30000.0 * 2.5   # photons/mm2 (assumed 30000 /mm2/uGy), 2.5 uGy
chk('q', q, 75000)
d1 = 0.80 ** 2 / (q * 1.6e-5)
chk('DQE(1)', d1, 0.5333, 0.001)
d3 = 0.35 ** 2 / (q * 0.7e-5)
chk('DQE(3)', d3, 0.2333, 0.001)
chk('NEQ(1)', q * d1, 40000, 0.001)
chk('NEQ(3)', q * d3, 17500, 0.001)
# if kerma falls to 0.5 uGy (5x lower) and NNPS rises to 4.0e-5 at 1 lp/mm: DQE?
q2 = 30000.0 * 0.5
chk('q2', q2, 15000)
d1b = 0.80 ** 2 / (q2 * 5.0e-5)
chk('DQE(1) low dose', d1b, 0.8533, 0.001)
# not physical?  use NNPS 1.0e-4:
d1c = 0.80 ** 2 / (q2 * 8.0e-5)
chk('DQE(1) low dose NNPS 8e-5', d1c, 0.5333, 0.001)
# Detectability SNR ratio: SNR^2 = NEQ * (something); relative SNR ~ sqrt(NEQ)
chk('relative SNR from NEQ ratio', math.sqrt(40000 / 17500), 1.5119, 0.001)
# d02 flat field correction
raw, dark, flat, meanflat = 1450.0, 100.0, 2000.0, 1800.0
corr = (raw - dark) / (flat - dark) * meanflat
chk('flat-field corrected', corr, 1278.9, 0.001)
# gain map value for this pixel
chk('gain of pixel', (flat - dark) / meanflat, 1.0556, 0.001)
# defective pixel replaced by mean of 4 neighbours
nb = [1270, 1285, 1262, 1291]
chk('neighbour mean', sum(nb) / 4, 1277.0, 0.001)
# quantum noise before/after correction: fractional SD
# raw offset-only corrected value
chk('offset only', raw - dark, 1350)
# MCQ photon counting: pulse height proportional to energy; energy-integrating weights photons by E
chk('energy weight ratio 60 vs 30 keV', 60 / 30, 2.0)
# MCQ: indirect panel with pitch 0.15 mm and fill factor: 0.15 mm pitch, 0.125 mm active
chk('fill factor', (0.125 / 0.15) ** 2, 0.6944, 0.001)

print('--- lesson numbers')
chk('primary transmission 20 cm, mu 0.2', math.exp(-0.2 * 20), 0.0183, 0.01)
# lesson grid: SPR 4, Tp 0.6, Ts 0.1
Tt = (0.6 * 1 + 0.1 * 4) / 5
chk('lesson Bucky', 1 / Tt, 5.0)
chk('lesson contrast with grid', 0.6 / (0.6 + 0.4), 0.6)
chk('lesson contrast no grid', 1 / 5, 0.2)
chk('lesson CIF', 0.6 / 0.2, 3.0)
chk('lesson air gap M', 180 / 165, 1.0909, 0.001)
chk('lesson Ug f 0.3 SID 100 OID 30', 0.3 * 30 / 70, 0.12857, 0.001)
chk('lesson M 100/70', 100 / 70, 1.4286, 0.001)
chk('lesson AEC time', 2.5 / 12.5, 0.2)
chk('lesson DI 300/400', 10 * math.log10(300 / 400), -1.249, 0.003)
chk('lesson T-score', (0.90 - 1.05) / 0.12, -1.25)
chk('sinc(0.5)', math.sin(math.pi / 2) / (math.pi / 2), 0.6366, 0.001)
chk('DQE0 bound eta x Swank', 0.9328 * 0.85, 0.7929, 0.001)
chk('pairs a-Se 60 keV at 50 eV', 60000 / 50, 1200)
chk('lesson flat field', (900 - 100) / (1500 - 100) * 1300, 742.86, 0.001)
chk('2 HVL transmission', 100 * 0.25, 25)
chk('HU factor 1.41 constant potential', 70 * 500 * 0.1 * 1.41, 4935)
chk('K edge W minus 60 kV gap', 69.5 - 60, 9.5)
chk('ratio inverse square 2x distance', 1 / 4, 0.25)
chk('II 15 cm mode brightness', (15 / 2.5) ** 2 * 50, 1800)

print('--- extra checks for the bank and the lessons')
import statistics
vals = [4.02, 4.10, 4.06]
chk('mean of three', statistics.mean(vals), 4.06, 0.001)
chk('SD of three', statistics.stdev(vals), 0.04, 0.001)
chk('CV percent', 100 * statistics.stdev(vals) / statistics.mean(vals), 0.985, 0.01)
chk('ripple 3.5 percent at 80 kVp', 80 * (1 - 0.035), 77.2, 0.001)
chk('air gap 100 cm SID 15 cm', 100 / 85, 1.1765, 0.001)
# transmission at twice HVL1 from the x02 data (log interpolation between 6 and 8 mm)
tt = 2 * h1
k = 29.0 * (20.0 / 29.0) ** ((tt - 6.0) / 2.0)
chk('transmission at 2 x HVL1 (percent)', k, 26.5, 0.02)
chk('Ug reduction 1.0 to 0.6 mm', (1.0 - 0.6) * (M - 1) if False else 1.0 * (150 / 130 - 1) - 0.6 * (150 / 130 - 1), 0.0615, 0.01)
q2 = 30000.0 * 0.5
chk('DQE(1) 0.5 uGy NNPS 1e-4', 0.64 / (q2 * 1.0e-4), 0.4267, 0.001)
chk('offset-only error percent', 100 * (1350 - corr) / corr, 5.56, 0.01)
chk('SNR ratio from NEQ', math.sqrt(17500 / 40000), 0.6614, 0.001)
chk('II 23 cm minification times 9.2', 23 / 2.5 * 50, 460, 0.001)
chk('1 - exp(-45*0.6) (t wrongly in cm)', 1 - math.exp(-45 * 0.6), 1.0, 0.001)
chk('1 - exp(-1)', 1 - math.exp(-1), 0.632, 0.002)
chk('ESAK ratio 2 sig', 2187.0 / 2880.0, 0.759, 0.002)
chk('Ki/ESAK confusion 267', 40 * 12 / 1.8, 266.7, 0.001)
chk('inverse cube', 40 * 12 / 1.8 ** 3, 82.3, 0.002)
chk('mAs linear ratio', 20 * 70 / 85, 16.47, 0.001)
chk('mAs linear ratio 85/70', 20 * 85 / 70, 24.29, 0.001)
chk('0.6 x 10/100', 0.6 * 10 / 100, 0.06)
chk('0.6 x 10/9', 0.6 * 10 / 9, 0.6667, 0.001)
chk('0.31 case', 1 / 3.24, 0.3086, 0.001)
chk('DI +3 factor', 10 ** 0.3, 1.995, 0.001)
chk('SNR 75 pct', math.sqrt(0.75), 0.866, 0.001)

print()
print('FAILED: ' + ', '.join(fails) if fails else 'all checks passed')
raise SystemExit(1 if fails else 0)
