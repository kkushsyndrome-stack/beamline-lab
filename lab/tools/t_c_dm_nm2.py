"""Arithmetic checks for package c_dm_nm2 (modules nmquant, nmtherapy, nmprotection).
Every number that the lessons and the question bank print for a calculation is recomputed here. It does not write the bank.
Run: py -3 tools/t_c_dm_nm2.py
Half-lives read from LNHB tables (notes folder, published_brachy_kv_ct_2.md): F-18 1.82890 h, Tc-99m 6.0067 h, I-131 8.0233 d, Y-90 2.6684 d.
Everything else used as data (gamma constants, mean energies, TVLs, limits) is stated in the text as typical or as given in the problem.
"""
import math, sys
ok = True
def chk(name, val, expect, tol):
    global ok
    good = abs(val - expect) <= tol
    if not good: ok = False
    print(('ok   ' if good else 'FAIL ') + name + ' = ' + format(val, '.6g') + ' (expected ' + format(expect, '.6g') + ' +/- ' + str(tol) + ')')
LN2 = math.log(2)
T_F18 = 1.82890 * 60      # min
T_TC = 6.0067             # h
T_I131 = 8.0233           # d
T_Y90 = 2.6684            # d
MEV = 1.602176634e-13     # J per MeV

print('--- nmquant lessons')
chk('sensitivity cps/MBq', 1110000 / 300 / 37.0, 100.0, 0.01)
f = math.exp(-0.15 * 20)
A = math.sqrt(180 * 80 / f) / 100.0
chk('conjugate view activity MBq', A, 5.378, 0.002)
chk('140 keV transmission 10 cm, mu 0.15', math.exp(-1.5), 0.2231, 0.0001)
chk('511 keV transmission 10 cm, mu 0.096', math.exp(-0.96), 0.3829, 0.0001)
chk('paralysable dead-time loss, n 1e5 cps, tau 1 us', 1 - math.exp(-0.1), 0.0952, 0.0001)
chk('SUV example', 8000 * 75000 / 300e6, 2.0, 1e-9)
chk('Ki lesson K1 .08 k2 .12 k3 .04', 0.08 * 0.04 / (0.12 + 0.04), 0.02, 1e-9)
chk('stored 1840 x 12.5', 1840 * 12.5, 23000, 1e-9)
chk('split function', (5400 - 600) / ((5400 - 600) + (3600 - 400)), 0.6, 1e-9)
chk('F-18 fraction left after 60 min', 2 ** (-60 / T_F18), 0.6845, 0.0001)
chk('noise rise for half counts', 1 / math.sqrt(0.5) - 1, 0.4142, 0.0001)

print('--- nmquant worked P1: SUV with residual and decay')
lam = LN2 / T_F18
pre = 320 * math.exp(-lam * 10)          # assayed 08:50, inject 09:00
resid = 14 * math.exp(lam * 5)            # measured 09:05, back to 09:00
net0 = pre - resid
at_scan = net0 * math.exp(-lam * 60)      # scan 10:00
suv = 12.4e3 * 78000 / (at_scan * 1e6)
print('pre', pre, 'resid', resid, 'net at 09:00', net0, 'at 10:00', at_scan, 'SUV', suv)
naive = 12.4e3 * 78000 / (320e6)
print('naive SUV (no decay/residual)', naive)
SUV1 = suv
ptrue = 12.4e3 * 78000 / (net0 * 1e6)
print('SUV if not decayed to scan', ptrue)

print('--- nmquant worked P2: SPECT calibration')
lam_tc = LN2 / (T_TC * 60)
a_syr = 148.0 * math.exp(-lam_tc * 0)       # at 08:00
resid_tc = 3.2 * math.exp(lam_tc * 20)       # measured 08:20, to 08:00
net_tc0 = a_syr - resid_tc
vol_ml = 6800.0
scan_min = 90.0
net_tc_scan = net_tc0 * math.exp(-lam_tc * scan_min)
conc_scan = net_tc_scan / vol_ml                 # MBq/mL
voxel_ml = 0.4 ** 3
cps_per_voxel_phantom = 0.115
cf = cps_per_voxel_phantom / voxel_ml / conc_scan   # cps per mL per (MBq/mL)  -> (cps/mL)/(MBq/mL) = cps/MBq
print('net0', net_tc0, 'net at scan', net_tc_scan, 'conc MBq/mL', conc_scan, 'voxel mL', voxel_ml, 'CF cps/MBq', cf)
les_vox = 0.250
les_cps_per_ml = les_vox / voxel_ml
les_conc = les_cps_per_ml / cf                   # MBq/mL (measured)
rc = 0.70
les_true = les_conc / rc
les_act = les_true * 18.0
print('lesion measured conc MBq/mL', les_conc, 'true', les_true, 'activity in 18 mL MBq', les_act, 'kBq/mL', les_true * 1000)

print('--- nmquant worked P3: Patlak')
xs = [1, 3, 10, 20, 30, 40]
for x in (10, 20, 30, 40):
    y = 0.55 + 0.025 * x
    print(x, round(y, 3))
slope = (1.55 - 0.80) / (40 - 10)
chk('Patlak slope per min', slope, 0.025, 1e-9)
mr = slope * 5.4 / 0.8
print('MRglu (umol/min/mL tissue)', mr, ' per 100 g', mr * 100)
chk('MRglu', mr, 0.16875, 1e-6)
# the intercept
chk('Patlak intercept', 0.80 - 0.025 * 10, 0.55, 1e-9)

print('--- nmtherapy lessons')
teff = T_I131 * 6.0 / (T_I131 + 6.0)
chk('Teff I-131 with Tb 6 d', teff, 3.4328, 0.001)
chk('MBq per gram method', 5.55 * 30 / 0.55, 302.727, 0.01)
chk('Ra-223 55 kBq/kg x 80 kg MBq', 55 * 80 / 1000, 4.4, 1e-9)
chk('Lu 4 cycles GBq', 7.4 * 4, 29.6, 1e-9)
y90_e = 0.9337  # MeV mean beta energy per decay (ICRP 107 value, typical)
decays_per_GBq = 1e9 * T_Y90 * 86400 / LN2
e_J = decays_per_GBq * y90_e * MEV
chk('Y-90 J per GBq (Gy kg per GBq)', e_J, 49.7, 0.3)
lsf = 12000 / (12000 + 188000)
chk('lung shunt fraction', lsf, 0.06, 1e-9)
chk('lung dose Gy, 2 GBq, LSF 6%, 1.0 kg', 2.0 * lsf * e_J / 1.0, 5.96, 0.05)
chk('Atilde 100 MBq U .5 Teff 4 d (MBq d)', 1.4427 * 4 * 0.5 * 100, 288.5, 0.1)
lu_e = 0.147
s_tumour = lu_e * MEV / 0.010 * 1e6 * 3600   # Gy per MBq h
chk('Lu-177 10 g tumour S Gy/(MBq h)', s_tumour, 8.48e-3, 0.02e-3)
at_t = 30 * 100 * 1.4427
chk('tumour Atilde MBq h', at_t, 4328, 1)
print('tumour dose Gy', at_t * s_tumour)
chk('release example mSv', 40 * 1.4427 * 4 * 24 * 0.25 / 1000, 1.385, 0.002)
print('nurse dose uSv/day', 20 * (1 / 0.5) ** 2 * (10 / 60))
chk('nurse dose', 20 * 4 * (10 / 60), 13.33, 0.01)

print('--- nmtherapy worked P1: I-131 activity for target dose')
tp, tb = T_I131, 6.0
te = tp * tb / (tp + tb)
U = 0.55; m_kg = 0.025; D = 120.0; eb = 0.182
atilde_per_MBq_s = 1.4427 * te * U * 86400 * 1e6                # decays per MBq administered
d_per_MBq = atilde_per_MBq_s * eb * MEV / m_kg
A0 = D / d_per_MBq
print('Teff d', te, 'decays per MBq', atilde_per_MBq_s, 'Gy per MBq', d_per_MBq, 'A0 MBq', A0)
# with dose rate-of-uptake ignoring (instant uptake). Gamma add-on 10 per cent => reduction
print('A0 if gamma adds 10 %', D / (d_per_MBq * 1.10))

print('--- nmtherapy worked P2: Lu-177 kidney')
Ak24 = 0.020 * 7400
Ak96 = 0.0105 * 7400
lam_e = math.log(Ak24 / Ak96) / 72
teh = LN2 / lam_e
Ak0 = Ak24 * math.exp(lam_e * 24)
atl = Ak0 / lam_e
mk = 0.310
S = lu_e * MEV / mk * 1e6 * 3600
dose = atl * S
print('Ak24', Ak24, 'Ak96', Ak96, 'lam_e', lam_e, 'Teff h', teh, 'Ak0', Ak0, 'Atilde MBq h', atl, 'S Gy/MBqh', S, 'dose Gy', dose)
cyc = math.floor(23.0 / dose)
print('cycles within 23 Gy', cyc, 'cumulative', cyc * dose)
# physical-only comparison
lam_p = LN2 / (6.647 * 24)
print('Lu Teff vs phys: Teff h', teh, 'phys h', 6.647 * 24, 'biological h', 1 / (lam_e - lam_p) * LN2)

print('--- nmtherapy worked P3: release')
R0 = 30.0; Te = 5.0; E = 0.25
D_inf = R0 * 1.4427 * Te * 24 * E / 1000
print('dose to partner (mSv)', D_inf)
Rmax = 1000.0 / (1.4427 * Te * 24 * E)
print('max dose rate for 1 mSv uSv/h', Rmax)
print('dose with E 1 (mSv)', R0 * 1.4427 * Te * 24 / 1000)
print('dose if physical decay only (Tp 8.0233 d)', R0 * 1.4427 * T_I131 * 24 * E / 1000)
print('dose rate drop to 5 mSv', 5000 / (1.4427 * Te * 24 * E))

print('--- nmprotection lessons')
chk('F-18 point source 10 cm, 370 MBq, mSv/h', 0.143 * 370 / 0.1 ** 2 / 1000, 5.29, 0.01)
chk('F-18 point source 30 cm', 0.143 * 370 / 0.3 ** 2 / 1000, 0.588, 0.001)
print('wipe test lesson', (450 - 50) / 60 / 0.25 / 0.10 / 100)
chk('wipe test Bq/cm2', (450 - 50) / 60 / 0.25 / 0.10 / 100, 2.667, 0.001)
chk('Tc-99m 10 half-lives h', 10 * T_TC, 60.067, 0.001)
chk('F-18 10 half-lives h', 10 * 1.82890, 18.289, 0.001)
chk('I-131 10 half-lives d', 10 * T_I131, 80.233, 0.001)
lam_h = LN2 / 1.82890
eff_t = (1 - math.exp(-lam_h * 1.0)) / lam_h
chk('F-18 effective 1 h stay', eff_t, 0.832, 0.002)
chk('F-18 dose at 1 m per 370 MBq patient, uSv', 0.143 * 370 * eff_t / 1.0, 44.0, 0.3)
chk('TVL count 20 cm conc, TVL 22', 20 / 22.0, 0.909, 0.001)
chk('B for 0.909 TVL', 10 ** (-20 / 22.0), 0.1233, 0.0005)
chk('I-131 decay 400 to 40 Bq/cm2 days', math.log2(10) * T_I131, 26.65, 0.02)
chk('contamination 43 Bq/cm2', 130 / (0.15 * 20), 43.33, 0.01)

print('--- nmprotection worked P1: PET uptake room')
G = 0.143; A0p = 370.0; N = 25; t_u = 1.0; d = 2.0; P = 0.02; TVL_mm = 17.0
perpat_uSv = G * A0p * eff_t / d ** 2                          # uSv at d per patient (1 hr integrated)
wk_uSv = perpat_uSv * N
wk_mSv = wk_uSv / 1000
B = P / wk_mSv
n = -math.log10(B)
thick = n * TVL_mm
print('per patient uSv', perpat_uSv, 'weekly mSv', wk_mSv, 'B', B, 'n TVL', n, 'thickness mm Pb', thick)
print('if no decay (1 h x A0 x G)', G * A0p * 1.0 / d ** 2 * N / 1000)
# occupancy factor 1 and P=0.02 mSv/wk

print('--- nmprotection worked P2: I-131 therapy room wall')
G131 = 0.06; A131 = 3700.0; dd = 2.5; Teff_h = 60.0; stay = 72.0
lam_e2 = LN2 / Teff_h
integ = (1 - math.exp(-lam_e2 * stay)) / lam_e2
D_unsh_uSv = G131 * A131 / dd ** 2 * integ
print('integral h', integ, 'unshielded uSv', D_unsh_uSv)
Pc = 300.0   # uSv per admission
Bc = Pc / D_unsh_uSv
nc = -math.log10(Bc)
print('B', Bc, 'n', nc, 'thickness cm', nc * 22.0)
print('with occupancy 0.25 -> B', Pc / (D_unsh_uSv * 0.25), 'n', -math.log10(Pc / (D_unsh_uSv * 0.25)))

print('--- nmprotection worked P3: waste decay')
act = 450.0; mass_g = 8000.0; cl = 100.0
lim = cl * mass_g / 1e6
nh = math.log2(act / lim)
print('limit MBq', lim, 'half-lives', nh, 'hours', nh * T_TC, 'days', nh * T_TC / 24)
print('ten half-lives h', 10 * T_TC, ' activity after 10 hl MBq', act * 2 ** -10, 'conc Bq/g', act * 2 ** -10 * 1e6 / mass_g)
print('activity after 48 h MBq', act * 2 ** (-48 / T_TC), 'conc Bq/g', act * 2 ** (-48 / T_TC) * 1e6 / mass_g)

chk('technologist dose uSv per injection', 0.143 * 370 / 0.3 ** 2 * 30 / 3600, 4.9, 0.05)
print('--- other checks used in MCQs')
print('Tc-99m decay 24 h fraction', 2 ** (-24 / T_TC))
print('F-18 after 6 h fraction', 2 ** (-6 / 1.82890))
print('F-18 after 2 h', 2 ** (-120 / T_F18))
print('I-131 after 7 d fraction', 2 ** (-7 / T_I131))
print('Teff I-131 (Tb 80 d)', T_I131 * 80 / (T_I131 + 80))
print('Teff Tp 6.0067h, Tb 3 h', 6.0067 * 3 / (6.0067 + 3))
print('counts sqrt: 10000 counts relative SD', 1 / math.sqrt(10000), ' 400 counts', 1 / math.sqrt(400))
print('Poisson net: gross 2500 in 100 s, bkg 400 in 100 s: net cps', (2500 - 400) / 100, 'sd cps', math.sqrt(2500 + 400) / 100)
print('relative sd net', math.sqrt(2500 + 400) / 2100)
print('SUV 5 vs 150 kg: lean body scaling none')
print('SUV with weight 60 vs 90: C 6 kBq/mL, A 240 MBq', 6000 * 60000 / 240e6, 6000 * 90000 / 240e6)
print('SUV decay: scanned at 90 min instead of 60: C const -> A decays', 2 ** (-30 / T_F18))
print('partial volume RC 0.6 for true SUV 10 ->', 10 * 0.6)
print('Lu-177 after 7 days fraction', 2 ** (-7 / 6.647))
print('Y-90 activity after 5.3368 d', 2 ** (-5.3368 / T_Y90))
print('Mo-99/Tc generator: not computed')
print('exposure rate 1 mSv/h at 1 m -> 2 m', 1.0 / 4, ' at 0.5 m', 1.0 * 4)
print('thyroid uptake 24h: neck 1800 cps net, standard 2400 cps net (same geometry), -> uptake', 1800 / 2400)
print('tube TVL: 3 TVL', 10 ** -3, ' TVL from HVL 4.1', 4.1 * math.log2(10))
print('Lu-177 kidney BED not computed')
print('Ra-223 6 cycles x 55 kBq/kg x 80 kg MBq', 6 * 55 * 80 / 1000)
print('effective dose from I-131 etc not computed')
print('neck: LSF threshold example: 20% shunt GBq limit lung 30 Gy at 1 kg ->', 30 / (e_J * 0.20))
print('Lung dose 20 pct shunt, 2 GBq', 2 * 0.20 * e_J)
print('MIRD S for sphere energy: 0.147 MeV/ 1 g', 0.147 * MEV / 0.001 * 1e6 * 3600)
print('FDG: 4 MBq/kg x 70 kg', 4 * 70, ' 3 MBq/kg', 3 * 70)
print('rutland: 0')
print('GFR no')
print('CT component: 0')

print('--- bank: nmquant worked P2 (second data set, as printed in the bank)')
lam_t = LN2 / (T_TC * 60)
res0 = 4.1 * math.exp(lam_t * 15)
net = 185.0 - res0
scan = net * math.exp(-lam_t * 90)
conc = scan / 5600.0
vox = 0.5 ** 3
cfb = (0.135 / vox) / conc
tm = (0.410 / vox) / cfb
tt = tm / 0.80
print('resid at 13:00', res0, 'net', net, 'at 14:30', scan, 'conc MBq/mL', conc, 'voxel mL', vox, 'CF', cfb)
print('tumour measured MBq/mL', tm, 'recovered', tt, 'kBq/mL', tt * 1000, 'activity in 12 mL MBq', tt * 12.0)
print('--- bank MCQ numbers')
chk('SUV mcq', 6000 * 60000 / 240e6, 1.5, 1e-9)
chk('FDG 300 MBq after 60 min', 300 * 2 ** (-60 / T_F18), 205.4, 0.1)
chk('FDG 300 MBq after 90 min', 300 * 2 ** (-90 / T_F18), 169.9, 0.1)
chk('wipe mcq', (600 - 60) / 60 / 0.20 / 0.10 / 100, 4.5, 1e-9)
print('wipe if cpm used', (600 - 60) / 0.20 / 0.10 / 100)
chk('waste F-18 740 MBq to 1 MBq hours', math.log2(740) * 1.82890, 17.43, 0.01)
chk('PET 370 MBq 1 m uSv no decay', 0.143 * 370, 52.9, 0.05)
chk('PET 370 MBq final fraction', 0.143 * 370 * 2 ** (-60 / T_F18), 36.2, 0.05)
chk('lung dose 2 GBq LSF 6% mass 1 kg', 2 * 0.06 * e_J, 5.97, 0.01)
chk('lung dose no shunt', 2 * e_J, 99.5, 0.1)
chk('release no 1.4427', 40 * 96 * 0.25 / 1000, 0.96, 1e-9)
chk('release no E', 40 * 1.4427 * 96 / 1000, 5.54, 0.01)
chk('release Tp', 40 * 1.4427 * T_I131 * 24 * 0.25 / 1000, 2.78, 0.01)
chk('Teff 3.43', T_I131 * 6 / (T_I131 + 6), 3.43, 0.005)
chk('Tc-99m vial 60 min? decay Tc 1 h', 2 ** (-1 / T_TC), 0.8910, 0.0001)

chk('PET no-decay check weekly uSv', 25 * 0.143 * 370 / 4, 330.7, 0.1)
chk('PET no-decay thickness mm', -math.log10(0.02 / 0.3307) * 17, 20.7, 0.05)
chk('I-131 room start rate uSv/h', 0.06 * 3700 / 2.5 ** 2, 35.5, 0.05)
chk('I-131 room constant-rate overestimate', 35.52 * 72 / 1736.3, 1.47, 0.01)
chk('release E=1', 30 * 1.4427 * 120 / 1000, 5.19, 0.01)
chk('release 1 mSv rate', 1000 / (1.4427 * 120 * 0.25), 23.1, 0.05)
chk('Lu kidney cycles x dose', 4 * 5.6068, 22.43, 0.01)
print('ALL OK' if ok else 'SOME CHECKS FAILED')
sys.exit(0 if ok else 1)
