"""Arithmetic checks for the package c_dm_iq (iqmetrics, imageproc, imageoptim).
Run: py -3 tools/t_c_dm_iq.py   (prints every number used in the lessons and the question bank; exit 1 on a failed check).
It does not write the bank file."""
import math, sys

fails = 0
def chk(name, got, want, tol=0.005):
    global fails
    ok = abs(got - want) <= tol * max(1.0, abs(want))
    print(('ok   ' if ok else 'FAIL ') + name + ': got %.6g, want %.6g' % (got, want))
    if not ok: fails += 1

def Phi(x): return 0.5 * (1 + math.erf(x / math.sqrt(2)))
def Phiinv(p):
    lo, hi = -10.0, 10.0
    for _ in range(200):
        mid = (lo + hi) / 2
        if Phi(mid) < p: lo = mid
        else: hi = mid
    return (lo + hi) / 2

print('--- iqmetrics')
# lesson: CNR worked
chk('CNR 120 vs 100, SD 8', (120 - 100) / 8, 2.5)
chk('contrast (120-100)/100', 20 / 100, 0.2)
# quantum noise: relative noise 1/sqrt(N); doubling dose
chk('relative noise doubling dose', 1 / math.sqrt(2), 0.7071)
# Poisson example: 10000 quanta per pixel -> 1 percent
chk('Poisson 1e4 quanta', 1 / math.sqrt(1e4), 0.01)
# Rose: SNR = C sqrt(A phi); disc 4 mm diameter, C = 0.05, phi = 2.0e4 photons/mm2 hmm choose
A = math.pi * 2.0 ** 2          # 4 mm diameter disc, mm2
phi = 1.0e4                     # photons per mm2 in the image
C = 0.05
snr = C * math.sqrt(A * phi)
print('Rose lesson: A = %.2f mm2, N = %.0f, SNR = %.2f' % (A, A * phi, snr))
# Rose requirement SNR 5 -> fluence needed
phi5 = (5 / (C * math.sqrt(A))) ** 2
print('fluence for SNR 5 at C=0.05, 4 mm disc: %.0f per mm2' % phi5)
# doubling diameter -> area x4 -> SNR x2
chk('doubling diameter SNR ratio', math.sqrt(4), 2.0)
# Nyquist
chk('Nyquist pitch 0.2 mm', 1 / (2 * 0.2), 2.5)
chk('Nyquist pitch 0.15 mm', 1 / (2 * 0.15), 3.3333)
chk('Nyquist pitch 0.1 mm', 1 / (2 * 0.1), 5.0)
# Gaussian LSF sigma 0.2 mm
sig = 0.2
f50 = math.sqrt(math.log(2) / (2 * math.pi ** 2)) / sig
f10 = math.sqrt(math.log(10) / (2 * math.pi ** 2)) / sig
chk('MTF 50 percent, sigma 0.2 mm', f50, 0.937, 0.002)
print('MTF 10 percent f = %.3f lp/mm; FWHM = %.3f mm; 1/FWHM = %.2f; 1/(2 sigma) = %.2f; 1/(2 pi sigma) = %.3f'
      % (f10, 2.3548 * sig, 1 / (2.3548 * sig), 1 / (2 * sig), 1 / (2 * math.pi * sig)))
# MTF at Nyquist for pitch 0.2 (2.5 lp/mm)
print('MTF at 2.5 lp/mm for sigma 0.2: %.4f' % math.exp(-2 * math.pi ** 2 * sig ** 2 * 2.5 ** 2))
# aperture sinc: pixel pitch d = 0.2 mm, MTF at Nyquist = sinc(0.5) = 2/pi
chk('sinc(0.5)', math.sin(math.pi * 0.5) / (math.pi * 0.5), 0.6366)
# white noise NPS
sd = 12.0; dx = 0.15
nps0 = sd ** 2 * dx * dx
print('white noise: sd %.1f, pixel %.2f mm -> NPS0 = %.4f units^2 mm^2' % (sd, dx, nps0))
chk('recover variance from NPS integral', nps0 * (1 / dx) ** 2, sd ** 2)   # integral over -fN..fN square: (2fN)^2 = (1/dx)^2
# DQE worked
MTF = 0.45; Ka = 2.5; q = 30000.0; NNPS = 7.0e-6
DQE = MTF ** 2 / (q * Ka * NNPS)
NEQ = MTF ** 2 / NNPS
chk('DQE(2 lp/mm)', DQE, 0.3857, 0.002)
chk('NEQ(2 lp/mm)', NEQ, 28929, 0.002)
chk('NEQ = q Ka DQE', q * Ka * DQE, NEQ)
print('NEQ at half dose %.0f; SNR ratio %.3f' % (NEQ / 2, 1 / math.sqrt(2)))
# the MCQ: NNPS doubled -> DQE halves
# DQE from SNR: SNRin^2 = q Ka ; SNRout^2 = DQE q Ka
print('zero-frequency: SNR_in^2 = %.0f, SNR_out^2 at DQE(0)=0.7: %.0f' % (q * Ka, 0.7 * q * Ka))
# PPV question
TP, FN, TN, FP = 45, 5, 80, 20
sens = TP / (TP + FN); spec = TN / (TN + FP); ppv = TP / (TP + FP); prev = (TP + FN) / (TP + FN + TN + FP)
chk('sensitivity', sens, 0.90); chk('specificity', spec, 0.80); chk('PPV', ppv, 0.6923, 0.002); chk('prevalence', prev, 0.3333, 0.002)
npv = TN / (TN + FN)
print('NPV %.3f' % npv)
# PPV at low prevalence (lesson): sens 0.9 spec 0.8 prevalence 0.05
p = 0.05
ppv_low = sens * p / (sens * p + (1 - spec) * (1 - p))
print('PPV at prevalence 0.05 = %.3f' % ppv_low)
# CNR/dose p01
chk('dose factor for CNR 3 -> 5', (5 / 3) ** 2, 2.7778)
print('CT noise: 10 HU at 200 mAs -> 7 HU needs %.1f mAs' % (200 * (10 / 7) ** 2))
print('CT noise 10 HU at 200 mAs; 120 mAs gives %.2f HU' % (10 * math.sqrt(200 / 120)))
# binormal
tpf = 0.84; fpf = 0.16
d = Phiinv(tpf) - Phiinv(fpf)
auc = Phi(d / math.sqrt(2))
print('binormal: z(0.84) = %.4f, d = %.3f, AUC = %.4f' % (Phiinv(tpf), d, auc))
# trapezoid AUC
pts = [(0, 0), (0.10, 0.55), (0.30, 0.80), (0.60, 0.95), (1, 1)]
a = sum((pts[i + 1][0] - pts[i][0]) * (pts[i + 1][1] + pts[i][1]) / 2 for i in range(len(pts) - 1))
print('trapezoid AUC = %.4f' % a)
# Youden J for those points
for fx, ty in pts: print('  FPF %.2f TPF %.2f J = %.2f' % (fx, ty, ty - fx))
# AUC from d' check: d'=1.0 -> 0.760; d'=2 -> 0.921
print('AUC d=1: %.3f, d=2: %.3f' % (Phi(1 / math.sqrt(2)), Phi(2 / math.sqrt(2))))
# shot noise: SNR for N photons
print('Photons for 5 percent noise: %d' % (1 / 0.05 ** 2))

print('--- imageproc')
# window
W, L = 350, 40
lo, hi = L - W / 2, L + W / 2
print('window 350/40: %g to %g HU' % (lo, hi))
g = (180 - lo) / W * 255
print('180 HU in window -> grey %.1f (round %d)' % (g, round(g)))
print('HU per grey level (8 bit, W=350): %.3f' % (W / 256))
# lung window
print('window 1500/-600: %g to %g' % (-600 - 750, -600 + 750))
# 12 bit
print('12-bit levels %d, 14-bit %d, 8-bit %d' % (2 ** 12, 2 ** 14, 2 ** 8))
# views
chk('views for N=512 parallel', math.pi / 2 * 512, 804.25, 0.001)
print('views for N=736: %.0f' % (math.pi / 2 * 736))
# imageproc p02
FOV = 400.0; N = 512
dx = FOV / N
print('ray spacing %.4f mm; Nyquist %.4f lp/mm; sampling freq %.4f /mm' % (dx, 1 / (2 * dx), 1 / dx))
f_in = 1.2
alias = abs(f_in - round(f_in * dx) / dx)
print('1.2 lp/mm aliased to %.4f lp/mm' % alias)
# fan etc. OSEM
print('OSEM 8 subsets x 3 iterations = %d updates; 16 x 2 = %d' % (8 * 3, 16 * 2))
# ramp filter value at Nyquist relative to f=0.5 Nyquist
# display
Lmax = 400.0; Lmin = 0.4; Lamb = 0.8
chk('LR no ambient', Lmax / Lmin, 1000)
chk('LR with ambient', (Lmax + Lamb) / (Lmin + Lamb), 334.0, 0.002)
# ambient from illuminance: Rd = 0.005 cd/m2 per lux hmm: L_amb = Rd * E
Rd = 0.01; E = 80
print('ambient luminance Rd*E = %.2f cd/m2' % (Rd * E))
# GSDF
a_, b_, c_, d_, e_, f_, g_, h_, k_, m_ = (-1.3011877, -2.5840191e-2, 8.0242636e-2, -1.0320229e-1, 1.3646699e-1,
                                       2.8745620e-2, -2.5468404e-2, -3.1978977e-3, 1.2992634e-4, 1.3635334e-3)
def Lj(j):
    x = math.log(j)
    num = a_ + c_ * x + e_ * x ** 2 + g_ * x ** 3 + m_ * x ** 4
    den = 1 + b_ * x + d_ * x ** 2 + f_ * x ** 3 + h_ * x ** 4 + k_ * x ** 5
    return 10 ** (num / den)
# table values read from DICOM PS3.14 2026e Annex B on 1 Dec 2026
for j, tab in [(1, 0.0500), (100, 1.8508), (500, 119.1326), (1023, 3993.404)]:
    chk('GSDF L(%d) vs table' % j, Lj(j), tab, 0.001)
def jnd(L):
    lo_, hi_ = 1.0, 1023.0
    for _ in range(100):
        mid = (lo_ + hi_) / 2
        if Lj(mid) < L: lo_ = mid
        else: hi_ = mid
    return (lo_ + hi_) / 2
Lmin2, Lmax2 = 0.5, 450.0
Lam = 0.01 * 25   # Rd 0.01 cd/m2 per lux, 25 lux
print('p01 display: Lmin %.2f Lmax %.1f; with ambient %.2f: Lmin %.2f Lmax %.2f' % (Lmin2, Lmax2, Lam, Lmin2 + Lam, Lmax2 + Lam))
print('  JND index of 0.5: %.1f, 450: %.1f -> span %.1f' % (jnd(Lmin2), jnd(Lmax2), jnd(Lmax2) - jnd(Lmin2)))
print('  with ambient: %.1f to %.1f -> span %.1f' % (jnd(Lmin2 + Lam), jnd(Lmax2 + Lam), jnd(Lmax2 + Lam) - jnd(Lmin2 + Lam)))
print('  LR %.1f -> %.1f' % (Lmax2 / Lmin2, (Lmax2 + Lam) / (Lmin2 + Lam)))
span0 = jnd(Lmax2) - jnd(Lmin2); span1 = jnd(Lmax2 + Lam) - jnd(Lmin2 + Lam)
print('  JND per 8-bit DDL step (256 levels): %.2f; with ambient %.2f' % (span0 / 255, span1 / 255))
print('  full GSDF span: 1022 steps; fraction of range used %.2f' % (span0 / 1022))
# contrast of 10 percent at 100 cd/m2: JND steps
print('JND at 100 cd/m2: %.1f ; at 110: %.1f' % (jnd(100), jnd(110)))
# DDL step for linear display versus gsdf: ratio of luminance steps at low end
print('L at 1/2 of JND span: %.2f cd/m2' % Lj((jnd(Lmin2) + jnd(Lmax2)) / 2))

print('--- imageoptim')
chk('mAs factor 12 -> 9 HU', (12 / 9) ** 2, 1.7778)
chk('NM time for half activity', 10 * 2, 20)
cnrA, dA, cnrB, dB = 2.0, 100.0, 1.8, 70.0
print('FOM A %.5f, FOM B %.5f, ratio %.3f' % (cnrA ** 2 / dA, cnrB ** 2 / dB, (cnrB ** 2 / dB) / (cnrA ** 2 / dA)))
# p01: CT
D0 = 12.0; s0 = 11.0
D1 = D0 * 0.6
s_fbp = s0 / math.sqrt(0.6)
s_ir = 10.5
D_equiv = D0 * (s0 / s_ir) ** 2
print('CT: dose 40 pct lower = %.1f mGy; FBP noise would be %.2f HU; IR measured %.1f HU; noise-equivalent FBP dose %.2f mGy; gain %.2f'
      % (D1, s_fbp, s_ir, D_equiv, D_equiv / D1))
# alt: noise vs slice thickness
print('noise slice 5 -> 2.5 mm factor %.3f' % math.sqrt(5 / 2.5))
print('mAs for 7.2 mGy if 12 mGy at 240 mAs: %.0f' % (240 * 0.6))
# p02: paediatric radiography
mu = 0.20   # per cm, typical effective value for soft tissue at about 70 kV (assumed, labelled typical)
tc, ta = 10.0, 20.0
ratio = math.exp(mu * (ta - tc))
print('thickness 10 vs 20 cm, mu 0.20/cm: entrance ratio (primary only) %.2f' % ratio)
mu2 = 0.17
print('mu 0.17: %.2f' % math.exp(mu2 * 10))
# child: 12 cm vs adult 22 cm at same detector dose: ratio
print('12 vs 22 cm: %.2f' % math.exp(mu * 10))
# entrance dose with kv change: assume dose ratio at same detector dose 0.7 when kV raised
# NM paediatric: weight-based
wt = 25; kbq = 3.0
print('NM: %.0f kg x %.1f MBq/kg = %.0f MBq' % (wt, kbq, wt * kbq))
# activity vs time: counts C = A t s; noise 1/sqrt(C)
print('relative noise if activity x0.7, time x1: %.3f; time needed for same noise: x%.3f' % (1 / math.sqrt(0.7), 1 / 0.7))
# NM p-like: halving activity, time x2, noise same; doubled time but patient motion
# effective dose 0.019 mSv/MBq (typical)
print('ED at 0.02 mSv/MBq: 370 MBq -> %.1f mSv; 185 MBq -> %.2f mSv' % (370 * 0.02, 185 * 0.02))
# time-of-flight gain: D / dx; D = 35 cm, dx = 7.5 cm (500 ps FWHM ~ 7.5 cm)
print('TOF gain D/dx = %.1f' % (35 / 7.5))
print('500 ps FWHM = %.1f cm' % (3e10 * 500e-12 / 2))
# noise vs counts
print('noise at 1e6 counts: %.3f pct' % (100 / math.sqrt(1e6)))
print('ALARA: 25 pct detector dose reduction -> noise up %.1f pct' % (100 * (1 / math.sqrt(0.75) - 1)))
chk('noise factor for +25 pct detector dose', 1/math.sqrt(1.25), 0.8944)
print('kVp: dose reduce 30 pct -> noise x %.3f' % (1 / math.sqrt(0.7)))

print('--- extra checks for the bank')
ppv84 = 0.84 * 0.05 / (0.84 * 0.05 + 0.16 * 0.95)
chk('PPV sens .84 spec .84 prevalence .05', ppv84, 0.2165, 0.003)
chk('grey for 60 HU, W350 L40', (60 + 135) / 350 * 255, 142.07, 0.001)
chk('grey for 180 HU wrong (level used as lower edge)', (180 - 40) / 350 * 255, 102.0, 0.001)
chk('entrance 20 cm, detector 2.5 uGy', 2.5 * math.exp(0.2 * 20), 136.5, 0.002)
chk('entrance 10 cm, detector 2.5 uGy', 2.5 * math.exp(0.2 * 10), 18.47, 0.002)
chk('child on adult technique, detector factor', math.exp(0.2 * 10), 7.389, 0.002)
chk('noise at 7.4 x detector dose', 1 / math.sqrt(7.389), 0.368, 0.005)
chk('B dose for CNR 2.0', 70 * (2.0 / 1.8) ** 2, 86.4, 0.002)
chk('CNR 3 -> 5 kerma', 2.0 * (5 / 3) ** 2, 5.556, 0.002)
chk('500 / 0.8 ambient mistake', 400 / 0.8, 500)

print('\nFAILS: %d' % fails)
sys.exit(1 if fails else 0)
