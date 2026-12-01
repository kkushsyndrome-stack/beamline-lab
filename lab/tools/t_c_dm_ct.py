"""Arithmetic checks for the c_dm_ct package (modules ctphysics and ctdosimetry).
Run: py -3 tools/t_c_dm_ct.py        It prints every number used in the lessons, questions and worked problems,
and exits with code 1 if a check fails. It does not write the bank file.
Sources read on 1 Dec 2026: AAPM Report 204 (2011) Appendix A, Table 1D and Table 2D, section 7 examples;
AAPM Report 220 (2014) Dw equation; AAPM Report 96 (2008) equations and Table 3 (k-factors)."""
import math, sys

fails = 0
def check(name, got, want, tol=0.0):
    global fails
    ok = abs(got - want) <= tol
    print(('ok   ' if ok else 'FAIL ') + name + ': got %.6g, want %.6g' % (got, want))
    if not ok: fails += 1

def show(name, v): print('     ' + name + ' = ' + (('%.6g' % v) if isinstance(v, float) else str(v)))

# ---------------- Report 204 fits (Appendix A, eq A-1) -----------------------------------------------------------
def f32(d): return 3.704369 * math.exp(-0.03671937 * d)      # 32 cm PMMA reference, Figure 4
def f16(d): return 1.874799 * math.exp(-0.03871313 * d)      # 16 cm PMMA reference, Figure 6
# the fit reproduces the printed tables (read from Table 1D and 2D)
for d, t in [(8, 2.76), (12, 2.38), (16, 2.06), (20, 1.78), (25, 1.48), (28, 1.32), (30, 1.23), (32, 1.14), (35, 1.02), (40, 0.85), (45, 0.71)]:
    check('Table 1D vs fit at %d cm' % d, f32(d), t, 0.012)
for d, t in [(8, 1.38), (10, 1.27), (12, 1.18), (16, 1.01), (20, 0.86), (25, 0.71), (31, 0.56)]:
    check('Table 2D vs fit at %d cm' % d, f16(d), t, 0.012)

print('\n--- Report 204 worked examples as printed ---')
check('Example 1: 5.40 x 2.50', 5.40 * 2.50, 13.5, 0.01)       # printed as 13 mGy
check('Example 2: 9.29 x 1.08', 9.29 * 1.08, 10.03, 0.01)      # printed as 10 mGy
check('effective diameter AP 9.9 x LAT 12.3', math.sqrt(9.9 * 12.3), 11.03, 0.01)
check('effective diameter from AP x LAT 30 x 40', math.sqrt(30 * 40), 34.64, 0.01)

# ---------------- CTDI chain ---------------------------------------------------------------------------------------
print('\n--- Lesson: CTDI chain ---')
nT = 40.0                                   # mm, 64 x 0.625
check('nT 64 x 0.625', 64 * 0.625, 40.0)
pitch = 36.0 / nT; show('pitch for 36 mm feed', pitch)
check('table speed at 0.5 s rotation (mm/s)', 36.0 / 0.5, 72.0)
check('time to scan 600 mm (s)', 600 / 72.0, 8.3333, 0.001)
w = lambda c, p: c / 3 + 2 * p / 3
check('CTDIw = 1/3 centre + 2/3 periphery (16, 30)', w(16, 30), 25.333, 0.001)
check('relative area of the outer annulus of a 32 cm phantom beyond 1 cm in depth (outer 2 cm band area fraction)',
      1 - (14 / 16) ** 2, 0.2344, 0.001)

print('\n--- Worked problem dct-p04 (ctdosimetry): pencil chamber to DLP ---')
nT = 40.0
centre_meter = 6.8
periph = [12.6, 12.0, 12.8, 12.2]
c100c = centre_meter * 100 / nT
c100p = sum(periph) / 4 * 100 / nT
ctdiw = w(c100c, c100p)
pitchp = 0.9
ctdivol = ctdiw / pitchp
dlp = ctdivol * 42
show('CTDI100,c', c100c); show('CTDI100,p mean', c100p); show('CTDIw', ctdiw); show('CTDIvol', ctdivol); show('DLP', dlp)
check('CTDI100,c', c100c, 17.0, 1e-9); check('CTDI100,p', c100p, 31.0, 1e-9)
check('CTDIw', ctdiw, 26.3333, 0.001); check('CTDIvol', ctdivol, 29.259, 0.001); check('DLP', dlp, 1228.9, 0.1)
# fraction of the CTDIw from the periphery
show('periphery share of CTDIw', (2 * c100p / 3) / ctdiw)

print('\n--- Worked problem dct-p05: Dw and SSDE in a thorax ---')
A = 760.0; mean_hu = -310.0; ctdi32 = 8.0
Dw = 2 * math.sqrt((mean_hu / 1000 + 1) * A / math.pi)
Deff = 2 * math.sqrt(A / math.pi)
fDw = f32(Dw); fDe = f32(Deff)
show('Dw', Dw); show('Deff', Deff); show('f(Dw)', fDw); show('f(Deff)', fDe)
show('SSDE with Dw', fDw * ctdi32); show('SSDE with Deff', fDe * ctdi32)
show('underestimate if Deff used (%)', (1 - fDe / fDw) * 100)
show('Deff / Dw', Deff / Dw)
show('Table 1D at 26 and 31 for reference', (1.43, 1.19))

print('\n--- Worked problem dct-p06: the phantom must be known (child) ---')
lat, ap = 19.0, 14.0
D = math.sqrt(lat * ap); show('Deff child', D)
dlp_c = 6.0 * 22
show('DLP', dlp_c)
show('E = 0.020 x DLP (5 y, abdomen and pelvis, 16 cm basis)', 0.020 * dlp_c)
show('SSDE if CTDIvol 6.0 is for 16 cm phantom', f16(D) * 6.0)
show('SSDE if the same 6.0 mGy were for 32 cm phantom', f32(D) * 6.0)
show('ratio', f32(D) / f16(D))
show('f16(16.3), f32(16.3), table 1D at 16 and 17', (f16(16.3), f32(16.3)))

print('\n--- Worked problem dct-p07: fetal dose ---')
ct1 = 14.0; ratio1 = 0.8
fd1 = ct1 * ratio1
fd2 = 2 * fd1
chest = 9.0 * 0.01
show('fetal dose one phase', fd1); show('two phases', fd2); show('CT chest fetal', chest)
show('fraction of 100 mGy (two phases)', fd2 / 100)
show('chest as fraction of abdominal single phase', chest / fd1)

print('\n--- MCQ numbers (ctdosimetry) ---')
check('dd-09 SSDE 12 x 1.32', 12 * 1.32, 15.84, 0.001); show('with fit at 28', 12 * f32(28))
check('dd-10 E chest 650 x 0.014', 650 * 0.014, 9.1, 1e-9); show('abdomen k 0.015', 650 * 0.015); show('head k', 650 * 0.0021)
check('dd-11 5-year chest 120 x 0.018', 120 * 0.018, 2.16, 1e-9); show('adult k', 120 * 0.014); show('0 y k', 120 * 0.039)
show('neonate: SSDE 3.0 x f32(12 cm) table 2.38', 3.0 * 2.38); show('neonate fit', 3.0 * f32(12))
show('ratio 2.38 : factor (2-3 range check)', 2.38)
show('thorax Deff over Dw 4.3 to 21.5 percent range, f32 ratio at 30 vs 25 cm', f32(25) / f32(30))
show('DLP for scan length 35 cm at CTDIvol 10', 350)
show('k x DLP examples: 0.0021*850 (head)', 0.0021 * 850)

print('\n--- Lesson ctdosimetry: Dw and SSDE examples ---')
show('f32 at 20,25,30,35,40', [round(f32(x), 3) for x in (20, 25, 30, 35, 40)])
show('SSDE small adult 22 cm, CTDIvol 15', 15 * f32(22)); show('large 38 cm, CTDIvol 15', 15 * f32(38))
show('f32(38)/f32(22)', f32(38) / f32(22))
show('factor between 10 and 40 cm (per 30 cm)', f32(10) / f32(40))
show('exp factor per cm (percent change)', (math.exp(-0.03671937) - 1) * 100)
show('10 cm of extra diameter changes the factor by', f32(30) / f32(40))

print('\n--- ctphysics ---')
check('pitch MC: 20 x 0.8/1.2', 20 * 0.8 / 1.2, 13.333, 0.001)
check('pitch 0.6 to 1.2 halves CTDIvol', 0.6 / 1.2, 0.5)
check('noise reduce 20 percent => mAs factor', 1 / 0.8 ** 2, 1.5625, 1e-9)
check('noise vs mAs doubling', 1 / math.sqrt(2), 0.7071, 0.0001)
check('noise 5 mm to 2.5 mm', math.sqrt(2), 1.4142, 0.0001)
check('temporal single 0.35', 0.35 / 2 * 1000, 175.0); check('temporal dual 0.35', 0.35 / 4 * 1000, 87.5)

print('\n--- dct-p01 (ctphysics) noise, thickness and mAs ---')
sd0, t0, mas0 = 8.0, 5.0, 200.0
sd_thin = sd0 * math.sqrt(t0 / 1.25)
check('SD at 1.25 mm, same mAs', sd_thin, 16.0, 1e-9)
check('mAs to restore 8 HU at 1.25 mm', mas0 * (sd_thin / 8.0) ** 2, 3200.0 / 1 * 0.25, 1e-6)  # = 800
mas_12 = mas0 * (sd_thin / 12.0) ** 2
show('mAs for 12 HU at 1.25 mm', mas_12)
show('mAs for 10 HU at 2.5 mm: SD at 2.5 mm same mAs', sd0 * math.sqrt(t0 / 2.5))
show('dose factor if SD 12 HU', mas_12 / mas0)

print('\n--- dct-p02 (ctphysics) cardiac temporal resolution ---')
for T in (0.28, 0.33):
    show('T=%.2f half-scan ms, quarter ms' % T, (T / 2 * 1000, T / 4 * 1000))
T = 0.28; hr = 75; RR = 60.0 / hr * 1000
show('RR ms', RR)
single, dual = T / 2 * 1000, T / 4 * 1000
v = 50.0  # mm/s given as data
show('fraction of RR single, dual', (single / RR, dual / RR))
show('blur mm single, dual', (v * single / 1000, v * dual / 1000))
show('blur at 140 ms for a 3 mm vessel (ratio)', v * single / 1000 / 3)
# helical pitch for gated: pitch limit 0.2 typical, dose
show('CTDIw 25 at pitch 0.2 => CTDIvol', 25 / 0.2)

print('\n--- dct-p03 (ctphysics) iodine enhancement ---')
conc, rate, co = 300.0, 4.0, 100.0           # mgI/mL, mL/s, mL/s (6 L/min)
iodine_rate = conc * rate; show('iodine rate mg/s', iodine_rate)
cb = iodine_rate / co; show('blood iodine concentration mgI/mL', cb)
hu_per = 25.0
enh = cb * hu_per; show('enhancement HU', enh)
need = 300.0 / hu_per; show('needed conc mgI/mL', need)
need_rate_mL = need * co / conc; show('needed rate mL/s at 300 mgI/mL', need_rate_mL)
dur = 20.0; vol = need_rate_mL * dur; show('volume mL', vol); show('iodine g', vol * conc / 1000)
show('baseline 40 HU plus enhancement', 40 + enh)
show('at 5 L/min (83.33 mL/s): needed rate', need * (5000 / 60) / conc)
show('rate that gives 300 HU if CO 4 L/min', need * (4000 / 60) / conc)

print('\n--- lesson numbers ---')
mu = 0.19  # cm^-1 typical effective, 70 keV water ~0.1937
check('10 cm extra water transmission factor', math.exp(mu * 10), 6.686, 0.01)
show('15 cm extra', math.exp(mu * 15))
show('20 percent more lateral width 30 -> 36 cm', math.exp(mu * 6))
# half scan fan: 180 + fan angle
fan = 50.0; show('half-scan angular range deg for 50 deg fan', 180 + fan); show('T x (180+fan)/360 for T 0.5 s', 0.5 * (180 + fan) / 360 * 1000)
# in-plane sampling: detector 0.6 mm at isocentre
show('Nyquist at 0.6 mm sampling (lp/cm)', 0.5 / 0.06)
show('Nyquist at 0.5 mm sampling (lp/cm)', 0.5 / 0.05)
# Radon: a 500 matrix, projections
show('views needed ~ pi/2 x channels (channels 900)', math.pi / 2 * 900)
# coverage
check('coverage 80 x 0.5', 80 * 0.5, 40.0)
check('320 x 0.5', 320 * 0.5, 160.0)
check('table feed at pitch 1.375 and nT 40', 1.375 * 40, 55.0)
show('pitch 0.2 cardiac, nT 40: feed mm/rot', 0.2 * 40)
show('dose ratio pitch 0.2 vs 1.0 for same mA', 1.0 / 0.2)
# dual energy: iodine K edge and mean energies
show('K-edge of iodine keV (from c_physics table)', 33.2)
# bowtie
# water-equivalent: CT numbers
for name, mu_r in [('fat 0.9 g/cm3 approx -100 HU check mu ratio', 0.9)]:
    show(name, 1000 * (mu_r * 0.97 - 1))
# SD target: CNR example
cnr = 40.0 / 8.0; show('CNR 40 HU contrast, 8 HU noise', cnr)
show('CNR after halving dose', 40 / (8 * math.sqrt(2)))
# Poisson photons
show('relative noise when detected photons fall 6.69x', math.sqrt(6.686))
# AEC: dose proportional to mAs; attenuation of lateral 40 vs 30
print('\nFAILED CHECKS: %d' % fails)
sys.exit(1 if fails else 0)
