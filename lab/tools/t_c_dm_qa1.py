"""Arithmetic checks for package c_dm_qa1 (modules qaxray and qamrus).
Run: py -3 tools/t_c_dm_qa1.py   It prints each value used in the lessons and questions and exits 1 if a check fails.
It does not write the bank file."""
import math, sys

fails = []
def chk(name, got, want, tol=0.0005):
    ok = abs(got - want) <= tol * max(1.0, abs(want))
    print(('ok   ' if ok else 'FAIL ') + name + ': ' + format(got, '.6g') + (' (want ' + format(want, '.6g') + ')' if not ok else ''))
    if not ok: fails.append(name)

# ------------------------------------------------------------ qaxray
# reproducibility: coefficient of variation of 5 readings (lesson)
r = [0.512, 0.508, 0.515, 0.511, 0.509]
m = sum(r) / len(r); s = math.sqrt(sum((x - m) ** 2 for x in r) / (len(r) - 1)); cv = s / m
print('CV lesson: mean %.4f s %.5f CV %.4f' % (m, s, cv)); chk('cv<0.01', cv, 0.00585, 0.02)

# linearity coefficient, lesson: 10 mAs 1.02 mGy and 20 mAs 2.00 mGy
a, b = 1.02 / 10, 2.00 / 20
L = abs(a - b) / (a + b); print('lesson linearity coefficient', L); chk('L lesson', L, 0.0099, 0.02)
# MCQ: 0.100 and 0.093 mGy/mAs
a, b = 0.100, 0.093
chk('L mcq', abs(a - b) / (a + b), 0.0363, 0.01)
print('  distractors: diff/mean', abs(a - b) / ((a + b) / 2), ' diff', abs(a - b), ' diff/a', abs(a - b) / a)

# HVL interpolation formula
def hvl(X0, ta, Xa, tb, Xb):
    return (ta * math.log(2 * Xb / X0) - tb * math.log(2 * Xa / X0)) / math.log(Xb / Xa)
# lesson example: X0 8.00, 2.0 mm -> 4.65 (just above half? 4.65>4.00), 3.0 mm -> 3.62
h1 = hvl(8.00, 2.0, 4.65, 3.0, 3.62); print('HVL lesson', h1)
# problem p01: X0 = 12.80 mGy, 2.0 mm 7.42, 3.0 mm 5.60? half = 6.40
X0, ta, Xa, tb, Xb = 12.80, 2.0, 7.42, 3.0, 5.60
h = hvl(X0, ta, Xa, tb, Xb); print('HVL p01', h)
mu = math.log(2) / h; print('mu p01 /mm', mu, '/cm', mu * 10)
# transmission through 2.5 mm Al of this beam (exponential assumption)
print('transmission 2.5 mm', math.exp(-mu * 2.5))
# linear interpolation error compare
lin = ta + (Xa - X0 / 2) / (Xa - Xb) * (tb - ta); print('linear interp HVL', lin)

# collimation: SID 100 cm, 2% of SID
print('2% SID at 100 cm =', 0.02 * 100, 'cm; at 180 cm', 0.02 * 180)
# misalignment example: edges offset 0.9 cm on one side, 0.6 on opposite, sum 1.5 cm at SID 100 -> 1.5% SID
print('sum misalignment % SID', 1.5 / 100 * 100)

# exposure index deviation index
DI = lambda EI, EIT: 10 * math.log10(EI / EIT)
chk('DI lesson 320/400', DI(320, 400), -0.969, 0.01)
chk('DI mcq 400/250', DI(400, 250), 2.041, 0.01)
print('  10^(0.1)=', 10 ** 0.1, ' DI +1 = ', (10 ** 0.1 - 1) * 100, '% over; DI -1 ', (1 - 10 ** -0.1) * 100, '% under; DI +3', 10 ** 0.3)
print('  mcq distractors ratio', 400 / 250, ' log10', math.log10(400 / 250))
# detector kerma of 400/250: if EI proportional to detector air kerma, kerma ratio 1.6
# fluoroscopy: inverse square
rate = 18.0 * (60 / 85) ** 2; print('fluoro rate at 85 cm from 18 at 60', rate)
chk('fluoro', rate, 8.97, 0.002)
# mammography HVL window
for kv, C in ((28, 0.30), (29, 0.30), (30, 0.30), (26, 0.12)):
    print('mammo window kV %d: %.2f to %.2f mm Al' % (kv, kv / 100 + 0.03, kv / 100 + C))
# p02 mammography case: 29 kV W/Rh measured 0.55: window 0.32 to 0.59
# MCQ: 29 kV W/Rh measured 0.62 -> outside upper 0.59
print('mcq mammo window', 0.29 + 0.03, 0.29 + 0.30)
# compression thickness: displayed 51 vs slab 45 mm => +6
print('thickness error', 51 - 45)
# CT
print('ROI 10% of 200 mm', 0.10 * 200, ' 40%', 0.40 * 200)
# CT p03
base_num, centre = 0.5, 4.2; print('CT number shift', centre - base_num)
edges = [1.9, 3.1, 6.0, -6.6]; print('uniformity diffs', [round(abs(centre - e), 1) for e in edges])
nb, nm = 4.0, 5.3; print('noise change %', (nm - nb) / nb * 100, ' limits', nb * 0.75, nb * 1.25)
disp, meas = 12.0, 9.4; print('CTDIvol displayed vs measured % of measured', (disp - meas) / meas * 100, '% of displayed', (disp - meas) / disp * 100)
# CT mcq: shift 3 HU, noise +20%, uniformity 8 HU -> all within
print('CT mcq noise 4.0 -> ', 4.0 * 1.20)
# reject analysis
print('reject lesson 14/220 =', 14 / 220 * 100)
print('reject mcq total', 96 / 1480 * 100, ' exposure', 25 / 1480 * 100, ' pos', 41 / 1480 * 100, ' 25/96', 25 / 96 * 100)
# MGD acceptable table: 45 mm PMMA / 53 mm breast 2.5 mGy accept, 2.0 achievable
# CT noise rule: noise ~ 1/sqrt(mAs) : doubling mAs
print('noise factor for mAs x2', 1 / math.sqrt(2))

# ------------------------------------------------------------ qamrus
gam = 42.576e6  # Hz per tesla
print('Larmor 1.5 T', gam * 1.5 / 1e6, 'MHz; 3 T', gam * 3 / 1e6, 'MHz')
chk('ppm lesson', 30 / (gam * 3) * 1e6, 0.2349, 0.002)
chk('ppm mcq', 30 / (gam * 1.5) * 1e6, 0.4698, 0.002)
print('  mcq distractors: 30/42.576e6 ppm ', 30 / 42.576e6 * 1e6, '; Hz/T/1.5', 30 / (gam / 1e6 * 1.5), ' 30/1.5', 30 / 1.5)
# drift: 3 T, centre frequency change 67 Hz in 24 h
print('drift ppm', 67 / (gam * 3) * 1e6, ' 1 ppm at 3 T =', gam * 3 / 1e6, 'Hz')
# slice thickness from bandwidth
G = 0.010  # T/m
BW = 2130.0
print('thickness mm', BW / (gam * G) * 1000)
print('BW for 5 mm @ 10 mT/m', 0.005 * gam * G)
# ACR slice thickness
def st(a, b): return 0.2 * a * b / (a + b)
print('ST lesson a=b=25', st(25, 25), ' a=52.0 b=47.5', st(52.0, 47.5), ' a=57 b=57', st(57, 57))
print('ST p01 (lesson ramp 1 vs 2)')
# NEMA SNR lesson
print('NEMA SNR lesson S=400 sigma_d=2.5', math.sqrt(2) * 400 / 2.5)
print('single-image SNR 0.655 S/sd : S=400, sd_bkg=2.0', 0.655 * 400 / 2.0)
# p01 data
S, sd = 812.6, 5.9; print('NEMA p01', math.sqrt(2) * S / sd)
Smax, Smin = 1050, 940; PIU = 100 * (1 - (Smax - Smin) / (Smax + Smin)); print('PIU mcq', PIU)
chk('PIU mcq', PIU, 94.47, 0.001)
print('  distractors: no 1-', 100 * (Smax - Smin) / (Smax + Smin), ' wrong /Smax', 100 * (1 - (Smax - Smin) / Smax))
Smax, Smin = 612, 523
print('PIU p01', 100 * (1 - (Smax - Smin) / (Smax + Smin)))
# ghosting
SFE1, SFE2, SPE1, SPE2, Sm = 3.0, 3.4, 5.8, 6.2, 800.0
print('GR p01', abs((SFE1 + SFE2) - (SPE1 + SPE2)) / (2 * Sm) * 100, '%')
# geometric distortion
GD = lambda act, meas: 100 * (act - meas) / meas
print('GD lesson 190 vs 187.0', GD(190, 187.0), ' diff mm', 3.0)
print('GD p01 190 vs 188.0', GD(190, 188.0), ' 148 vs 145.9', GD(148, 145.9))
print('GD mcq-less')
print('pixel size 250/256', 250 / 256, ' 220/256', 220 / 256, ' 250/128', 250 / 128)
# flip angle gain: signal vs angle
for a_ in (20, 50, 80, 90, 100, 130, 160): print('  sin', a_, round(math.sin(math.radians(a_)), 3))
# p01 transmitter gain: manual 5% criterion; auto-prescan gain 148 vs manual 154 (units) -> 4.1% of?
print('gain diff', (154 - 148) / 148 * 100)

# ultrasound
print('lambda 5 MHz', 1540 / 5e6 * 1000, 'mm; SPL 3 cycles', 3 * 1540 / 5e6 * 1000, 'axial res', 1.5 * 1540 / 5e6 * 1000)
chk('distance err', 1540 / 1450, 1.0621, 0.001)
print('  distance err % ', (1540 / 1450 - 1) * 100, ' wrong sign', (1450 / 1540 - 1) * 100)
# depth: phantom true depth 100 mm read: 106.2
print('displayed depth for true 100 mm (c=1450 vs 1540)', 100 * 1540 / 1450)
fd = lambda f0, v, th, c=1540.0: 2 * f0 * v * math.cos(math.radians(th)) / c
print('fd 5 MHz 0.5 m/s 60 deg', fd(5e6, 0.5, 60))
print('fd 4 MHz 0.8 m/s 45 deg', fd(4e6, 0.8, 45))
print('angle error 70 vs 60', math.cos(math.radians(60)) / math.cos(math.radians(70)))
print('angle error 65 vs 60', math.cos(math.radians(60)) / math.cos(math.radians(65)))
# string phantom: speed 0.40 m/s, angle 60, f0 4 MHz -> fd; measured velocity reading
print('fd 4 MHz 0.40 60', fd(4e6, 0.40, 60))
v_from_fd = lambda f, f0, th, c=1540.0: f * c / (2 * f0 * math.cos(math.radians(th)))
print('v from fd 1000 Hz 4 MHz 60', v_from_fd(1000, 4e6, 60))
print('p02 US: phantom string speed 0.50 m/s measured 0.46: error', (0.46 - 0.50) / 0.50 * 100)
print('depth of penetration: attenuation 0.5 dB/cm/MHz at 5 MHz: dB/cm', 0.5 * 5, ' round trip 18 cm', 0.5 * 5 * 2 * 9)
print('  dB loss to 9 cm deep: ', 0.5 * 5 * 2 * 9)

# displays: GSDF fit (TG-18 eq 6)
A = dict(a=-1.3011877, b=-2.584019e-2, c=8.0242636e-2, d=-1.0320229e-1, e=1.3646699e-1, f=2.8745620e-2,
         g=-2.5468404e-2, h=-3.1978977e-3, k=1.2992634e-4, m=1.3635334e-3)
def logL(j):
    x = math.log(j)
    num = A['a'] + A['c'] * x + A['e'] * x ** 2 + A['g'] * x ** 3 + A['m'] * x ** 4
    den = 1 + A['b'] * x + A['d'] * x ** 2 + A['f'] * x ** 3 + A['h'] * x ** 4 + A['k'] * x ** 5
    return num / den
def Lj(j): return 10 ** logL(j)
def J(L):
    lo, hi = 1.0, 1023.0
    for _ in range(80):
        mid = (lo + hi) / 2
        if Lj(mid) < L: lo = mid
        else: hi = mid
    return (lo + hi) / 2
chk('GSDF j=1', Lj(1), 0.05, 0.01)
print('GSDF j=1023', Lj(1023))
print('J(100)', J(100), ' J(350)', J(350), ' J(1)', J(1.0))
Lmax, Lmin, Lamb = 380.0, 0.82, 0.35
Lpmax, Lpmin = Lmax + Lamb, Lmin + Lamb
print("L'max", Lpmax, "L'min", Lpmin, "LR'", Lpmax / Lpmin)
print('Lamb limits: 0.25 Lmin', 0.25 * Lmin, ' Lmin/1.5', Lmin / 1.5, " 0.2 L'min", 0.2 * Lpmin, " L'min/2.5", Lpmin / 2.5)
jmax, jmin = J(Lpmax), J(Lpmin); print('JND index at', Lpmin, Lpmax, jmin, jmax, 'span', jmax - jmin, 'per 8-bit step', (jmax - jmin) / 255, ' per 10-bit', (jmax - jmin) / 1023)
# mcq: Lmax 350, Lmin 0.9, Lamb 0.7
print('MCQ LR\'', (350 + 0.7) / (0.9 + 0.7), ' no ambient', 350 / 0.9)
print('MCQ distractor: Lmax/Lmin+Lamb', 350 / (0.9 + 0.7), ' (L)/(Lmin) w/ ambient only max', (350 + 0.7) / 0.9)
# uniformity
nu = lambda mx, mn: 200 * (mx - mn) / (mx + mn)
print('non-uniformity p02', nu(168.0, 141.0), ' vs', nu(171.0, 129.0))
print('non-uniformity test 380, 300', nu(380, 300))
print('relative to centre (Lmax-Lmin)/Lmean?', (168 - 141) / 154.5 * 100)
# luminance from illuminance: reflection
print('diffuse reflection: R 0.01 cd/m2 per lux, 25 lux', 0.01 * 25)
# 3:1 contrast: JND to contrast threshold
print('luminance step per JND at 100 cd/m2', (Lj(J(100) + 1) - 100) / 100 * 100, '%')
print('luminance step per JND at 5 cd/m2', (Lj(J(5) + 1) - 5) / 5 * 100, '%')

print()
if fails:
    print('FAILED:', fails); sys.exit(1)
print('all checks ok')

# ---- extra checks added for the question bank (printed after the main run)
if True:
    import math
    X0, ta, Xa, tb, Xb = 12.80, 2.0, 7.42, 3.0, 5.60
    n1 = ta * math.log(2 * Xb / X0); n2 = tb * math.log(2 * Xa / X0)
    print('p01 num terms', n1, n2, 'num', n1 - n2, 'den', math.log(Xb / Xa), 'HVL', (n1 - n2) / math.log(Xb / Xa))
    print('p01 ratios 2Xb/X0', 2 * Xb / X0, '2Xa/X0', 2 * Xa / X0, ' Xb/Xa', Xb / Xa)
    hv = (n1 - n2) / math.log(Xb / Xa); print('p01 mu', math.log(2) / hv, 'T(2.5)', math.exp(-math.log(2) / hv * 2.5), 'HVL=1.9 -> mu', math.log(2) / 1.9)
    print('p02 repeat 21/520', 21 / 520 * 100, ' MGD 2.3 vs', 2.5, 2.0)
    print('GD 190 vs 187.5', 100 * (190 - 187.5) / 187.5, ' diff mm', 190 - 187.5)
    print('PIU p01 612/523', 100 * (1 - (612 - 523) / (612 + 523)))
    print('ST pct err', (4.9648 - 5) / 5 * 100)
    print('CT p03 CTDI err of measured', (12.0 - 9.4) / 9.4 * 100)
    print('p05 uniformity', 200 * (168 - 141) / (168 + 141), ' lamb ratio 0.35/0.82', 0.35 / 0.82)
    print('JND span', 665.34 - 78.15, (665.34 - 78.15) / 255)
