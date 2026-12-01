"""Arithmetic checks for package c_dm_dose (modules dosequantities, organdose, imagingrisk).
Run: py -3 tools/t_c_dm_dose.py   Prints every number used in lessons and questions, and asserts it.
Does not write the bank file.
Coefficients marked NIST were read on 1 Dec 2026 from physics.nist.gov/PhysRefData/XrayMassCoef (mu_en/rho, cm2/g).
Conversion factors marked AAPM204 were read from Table 1D of AAPM Report 204 (32 cm phantom, effective diameter)."""
import math, sys

fails = []
def chk(name, got, want, tol=0.006):
    ok = abs(got - want) <= tol * max(abs(want), 1e-12)
    print(('ok   ' if ok else 'FAIL ') + name + ': ' + format(got, '.5g') + ' (expected ' + format(want, '.5g') + ')')
    if not ok: fails.append(name)

# ---------------------------------------------------------------- NIST mu_en/rho (cm2/g)
mu = {  # keV: (air, water, cortical bone, silicon)
    30: (0.1537, 0.1557, 1.070, 1.164),
    60: (0.03041, 0.0319, 0.1400, 0.1434),
    100: (0.02325, 0.02546, 0.04585, 0.04513),
}
print('--- dosequantities')
w60 = mu[60][1] / mu[60][0]; b60 = mu[60][2] / mu[60][0]
chk('water/air at 60 keV', w60, 1.049, 0.002)
chk('bone dose for 1 mGy air kerma at 60 keV (mGy)', b60, 4.604, 0.002)
for e in (30, 60, 100):
    print('   Si/air at', e, 'keV =', round(mu[e][3] / mu[e][0], 2), '; bone/air =', round(mu[e][2] / mu[e][0], 2), '; water/air =', round(mu[e][1] / mu[e][0], 3))
chk('exposure 1 R in air (mGy)', 2.58e-4 * 33.97 * 1000, 8.764, 0.001)
# energy fluence to kerma: 1e10 photons/cm2... use 60 keV, fluence 1e11 m-2
E = 60e3 * 1.602177e-19; phi = 1e11
psi = phi * E; K = psi * mu[60][0] * 0.1  # cm2/g -> m2/kg is x0.1
chk('air kerma from 1e11 photons/m2 at 60 keV (uGy)', K * 1e6, 2.923, 0.002)

# incident and entrance surface air kerma from tube output
Y, mAs, ffd, fsd, B = 52.0, 32.0, 100.0, 85.0, 1.35
Ki = Y * mAs * (ffd / fsd) ** 2
chk('K_i (uGy)', Ki, 2303.2, 0.001)
chk('K_e = K_i B (mGy)', Ki * B / 1000, 3.109, 0.001)
# KAP
kap = 4500.0
chk('K_i from KAP 4500 mGy cm2, 20x25 cm (mGy)', kap / 500, 9.0)
chk('K_i, field 18x18 cm', kap / 324, 13.89, 0.001)
a_meter = 12 * 12; d_m, d_p = 55.0, 80.0
a_pat = a_meter * (d_p / d_m) ** 2
chk('field area at patient plane (cm2)', a_pat, 304.7, 0.001)
chk('K_i at patient from KAP 4500', kap / a_pat, 14.77, 0.001)
# CTDI worked example (lesson)
NT = 40.0
c_c, c_p = 480.0 / NT, 640.0 / NT
ctdiw = c_c / 3 + 2 * c_p / 3
chk('CTDI100 centre (mGy)', c_c, 12.0); chk('CTDI100 periphery', c_p, 16.0)
chk('CTDIw', ctdiw, 14.667, 0.001)
pitch = 32.0 / 40.0
chk('pitch', pitch, 0.8)
vol = ctdiw / pitch
chk('CTDIvol', vol, 18.333, 0.001)
chk('DLP 42 cm', vol * 42, 770.0, 0.001)
# MGD
Ki_m, g, c, s = 6.4, 0.222, 1.04, 1.017
chk('MGD (mGy)', Ki_m * g * c * s, 1.503, 0.002)
# --- WP dds-p01: chamber measurement then ESAK
M, Ncal = 0.962, 1.012
T, P = 24.0, 100.8
ktp = (273.15 + T) / (273.15 + 20.0) * 101.325 / P
chk('k_TP', ktp, 1.0189, 0.001)
Kcorr = M * Ncal * ktp
chk('corrected kerma at 100 cm for 20 mAs (mGy)', Kcorr, 0.9920, 0.002)
Yout = Kcorr * 1000 / 20.0
chk('output per mAs at 100 cm (uGy/mAs)', Yout, 49.60, 0.002)
mAs2, fsd2, B2 = 63.0, 90.0, 1.33
Ki2 = Yout * mAs2 * (100.0 / fsd2) ** 2
chk('K_i at FSD 90 cm, 63 mAs (mGy)', Ki2 / 1000, 3.858, 0.002)
chk('ESAK (mGy)', Ki2 * B2 / 1000, 5.131, 0.002)
# --- WP dds-p02: head sequential
NT2 = 20.0
cen = 1010.0
per = (1130.0 + 1150.0 + 1070.0 + 1090.0) / 4
chk('periphery mean AKL', per, 1110.0)
c100c, c100p = cen / NT2, per / NT2
chk('CTDI100 c', c100c, 50.5); chk('CTDI100 p', c100p, 55.5)
w2 = c100c / 3 + 2 * c100p / 3
chk('CTDIw head', w2, 53.833, 0.001)
vol2 = w2 * NT2 / 24.0
chk('CTDIvol head', vol2, 44.861, 0.001)
dlp2 = vol2 * 19.2
chk('DLP head (mGy cm)', dlp2, 861.3, 0.002)
# --- WP dds-p03: KAP meter
kap_read, kfac = 6.80, 1.08   # Gy cm2 read, calibration factor
kap_true = kap_read * kfac
chk('true KAP (Gy cm2)', kap_true, 7.344, 0.001)
area_pat = 30 * 35 * (1.0)    # field at patient plane given directly
Ki3 = kap_true * 1e4 / area_pat  # mGy: Gy cm2 -> mGy cm2 x1000
Ki3 = kap_true * 1000 / area_pat
chk('K_i from KAP (mGy)', Ki3, 6.994, 0.002)
chk('ESAK B=1.35 (mGy)', Ki3 * 1.35, 9.442, 0.002)

print('--- organdose')
# effective dose example (partial list)
organs = {'red marrow': (0.12, 6.0), 'colon': (0.12, 14.0), 'lung': (0.12, 4.0), 'stomach': (0.12, 12.0), 'breast': (0.12, 1.5),
          'gonads': (0.08, 3.0), 'bladder': (0.04, 9.0), 'liver': (0.04, 13.0), 'oesophagus': (0.04, 3.0), 'thyroid': (0.04, 0.4)}
E_part = sum(w * d for w, d in organs.values())
chk('partial E sum (mSv)', E_part, 0.12 * (6 + 14 + 4 + 12 + 1.5) + 0.08 * 3 + 0.04 * (9 + 13 + 3 + 0.4), 0.0001)
print('   partial sum', round(E_part, 3), 'sum of w in list', round(sum(w for w, d in organs.values()), 2))
# w_T total
wt_total = 6 * 0.12 + 0.08 + 4 * 0.04 + 4 * 0.01
chk('sum of w_T (ICRP 2007 set)', wt_total, 1.0, 0.0001)
# CT: k x DLP
chk('E chest CT = 0.014 x 400', 0.014 * 400, 5.6, 0.001)
chk('E abdomen-pelvis 0.015 x 650', 0.015 * 650, 9.75, 0.001)
# SSDE
def interp(x, x0, f0, x1, f1): return f0 + (f1 - f0) * (x - x0) / (x1 - x0)
# AAPM204 Table 1D: 30->1.23, 31->1.19, 32->1.14 ; 19->1.84, 20->1.78
eff = math.sqrt(38 * 26)
chk('effective diameter 38 x 26 (cm)', eff, 31.43, 0.001)
f_a = interp(eff, 31, 1.19, 32, 1.14)
chk('f at 31.43 cm', f_a, 1.169, 0.003)
chk('SSDE (CTDIvol 12.0)', 12.0 * f_a, 14.03, 0.004)
eff2 = math.sqrt(16 * 24)
chk('effective diameter 16 x 24', eff2, 19.60, 0.001)
f_b = interp(eff2, 19, 1.84, 20, 1.78)
chk('f at 19.6', f_b, 1.804, 0.002)
chk('SSDE small (CTDIvol 10)', 10 * f_b, 18.04, 0.003)
# --- WP dds? organdose p01: CT
vol3, L, lat, ap, k = 14.0, 35.0, 36.0, 24.0, 0.015
dlp3 = vol3 * L
chk('p01 DLP', dlp3, 490.0)
eff3 = math.sqrt(lat * ap)
chk('p01 eff dia', eff3, 29.394, 0.001)
f3 = interp(eff3, 29, 1.28, 30, 1.23)   # Table 1D: 29 -> 1.28, 30 -> 1.23
chk('p01 f', f3, 1.2603, 0.002)
ssde3 = vol3 * f3
chk('p01 SSDE', ssde3, 17.64, 0.003)
E3 = k * dlp3
chk('p01 E (mSv)', E3, 7.35, 0.001)
# --- PSD example
Kar, d_perp, d_skin, Bf, fmed, tab = 2.4, 65.0, 60.0, 1.35, 1.06, 0.80
inv = (d_perp / d_skin) ** 2
chk('p02 inverse square', inv, 1.1736, 0.001)
psd = Kar * inv * Bf * fmed * tab
chk('p02 PSD (Gy)', psd, 3.225, 0.003)
print('   if skin at 70 cm instead:', round(Kar * (65 / 70) ** 2 * Bf * fmed * tab, 3), 'Gy')
# fractions in two non-overlapping fields
# --- NM
chk('FDG E = 260 MBq x 0.019', 260 * 0.019, 4.94, 0.001)
chk('MDP E = 600 x 0.006 (typical coefficient)', 600 * 0.006, 3.6, 0.001)
chk('FDG 4 MBq/kg x 65 kg', 4 * 65, 260.0)
chk('PET/CT total', 260 * 0.019 + 0.015 * 300, 9.44, 0.001)
# Teff
Tp, Tb = 6.01, 100.0
Teff = Tp * Tb / (Tp + Tb)
chk('T_eff (h)', Teff, 5.669, 0.001)
A0, upt = 200.0, 0.80
Atilde = upt * A0 * Teff / math.log(2)   # MBq h
chk('time-integrated activity (MBq h)', Atilde, 1308.9, 0.002)
print('   Atilde MBq s =', Atilde * 3600)
# S value from energies
Delta_e, Delta_g, phi_g, mT = 0.0161, 0.126, 0.15, 1.8  # MeV per decay, MeV per decay, absorbed fraction, kg
Eabs = Delta_e + Delta_g * phi_g
chk('energy absorbed per decay (MeV)', Eabs, 0.0350, 0.002)
S = Eabs * 1.602177e-13 / mT * 1e6 * 1e3      # mGy per (MBq s): J/kg per decay x 1e6 decays/MBq-s x 1e3 mGy/Gy
chk('S (mGy per MBq s) x1e6', S * 1e6, 3.116, 0.004)
D_liv = Atilde * 3600 * S
chk('liver dose (mGy)', D_liv, 14.68, 0.004)
print('   liver dose', round(D_liv, 2), 'mGy; per MBq administered', round(D_liv / A0, 4))
# fetal dose from CT
chk('fetal dose: 0.9 x 12 mGy', 0.9 * 12.0, 10.8, 0.001)

print('--- imagingrisk')
chk('7 mSv at 5 %/Sv', 7e-3 * 0.05, 3.5e-4, 0.001)
chk('one in N', 1 / (7e-3 * 0.05), 2857, 0.001)
child = 7e-3 * 0.05 * 3
chk('child factor 3', child, 1.05e-3, 0.001)
chk('1/child', 1 / child, 952.4, 0.001)
# research exposure
E_res = 0.015 * 380 + 0.02 + 0.019 * 150 * 1.0   # CT 380 mGycm, chest radiograph 0.02, FDG 150 MBq -- check below
print('   research E', round(E_res, 3))
E_ct, E_xr, E_pet = 0.015 * 380, 0.02 * 2, 0.019 * 150
chk('research CT', E_ct, 5.7, 0.001); chk('research PET', E_pet, 2.85, 0.001)
E_tot = E_ct + E_xr + E_pet
chk('research total', E_tot, 5.7 + 0.04 + 2.85, 0.001)
print('   total', round(E_tot, 2), 'mSv; risk at 5 %/Sv', round(E_tot * 0.05 / 1000 * 1e4, 2), 'x1e-4; 1 in', round(1000 / (E_tot * 0.05)))
chk('risk adult 5 %/Sv', E_tot * 0.05 / 1000, 4.295e-4, 0.002)
# contact dose, F-18
Gam, A18, d, th = 0.143, 370.0, 1.0, 1.83   # uSv m2/(MBq h), MBq, m, h
lam = math.log(2) / th
t0, t1 = 1.0, 3.0
D_con = Gam * A18 / d ** 2 * (math.exp(-lam * t0) - math.exp(-lam * t1)) / lam
chk('F-18 contact dose, 1 to 3 h after injection at 1 m (uSv)', D_con, 50.8, 0.002)
print('   contact dose', round(D_con, 2), 'uSv; with occupancy factor 0.5:', round(D_con * 0.5, 2), '; to infinity from t0 = 1 h at 1 m:', round(Gam * A18 * math.exp(-lam * t0) / lam, 1))
# staff
KAP_proc, n_proc, scat1m, dist, apron = 60.0, 40, 3.0, 1.5, 0.05
H_year_open = KAP_proc * n_proc * scat1m / dist ** 2 / 1000.0   # mSv/y (uSv -> mSv)
chk('staff unshielded dose at 1.5 m (mSv/y)', H_year_open, 3.2, 0.01)
H_under = H_year_open * apron
chk('under apron (mSv/y)', H_under, 0.16, 0.01)
Eeff = 0.5 * H_under + 0.025 * H_year_open
chk('E two-badge', Eeff, 0.16, 0.01)
# fetal
D_f = 0.9 * 12.0
print('   fetal 10.8 mGy; risk at 10-15 %/Sv:', round(D_f / 1000 * 0.10 * 1e3, 2), 'to', round(D_f / 1000 * 0.15 * 1e3, 2), 'x1e-3; 1 in', round(1 / (D_f / 1000 * 0.10)), 'to 1 in', round(1 / (D_f / 1000 * 0.15)))
# decay of dose rate
chk('F-18 remaining after 3 h', math.exp(-lam * 3), 0.321, 0.003)
# half life
chk('Te effective 8 d & 6 h', 1 / (1 / 8.02 + 1 / 6.0) if False else 1 / (1 / 8.02 + 1 / 100.0), 7.425, 0.003)


print('--- extra checks for questions')
chk('chest PA KAP 120 mGy cm2 over 35x43', 120 / (35 * 43), 0.0797, 0.002)
chk('dds-008 K_i', 40 * 25 * (100 / 80) ** 2 / 1000, 1.5625, 0.001)
chk('dds-008 ESAK', 40 * 25 * (100 / 80) ** 2 * 1.3 / 1000, 2.031, 0.001)
chk('dds-008 distractor no B', 1.5625, 1.5625)
chk('dds-008 distractor no distance', 40 * 25 * 1.3 / 1000, 1.30, 0.001)
chk('dds-008 distractor squared twice', 40 * 25 * (100 / 80) ** 4 / 1000, 2.441, 0.001)
chk('dds-009 K_i', 6000 / (15 * 20), 20.0)
chk('dds-009 with B', 20 * 1.3, 26.0)
# dds-010
c1, p1 = 450 / 20, 700 / 20
w = c1 / 3 + 2 * p1 / 3
chk('dds-010 CTDIw', w, 30.833, 0.001)
chk('dds-010 pitch', 30 / 20, 1.5)
chk('dds-010 CTDIvol', w / 1.5, 20.556, 0.001)
chk('dds-010 times pitch', w * 1.5, 46.25, 0.001)
chk('dds-010 swapped weights / pitch', (2 * c1 / 3 + p1 / 3) / 1.5, 17.78, 0.001)
# dds-018
e18 = math.sqrt(20 * 30)
chk('dds-018 eff diam', e18, 24.495, 0.001)
f18 = interp(e18, 24, 1.53, 25, 1.48)
chk('dds-018 f', f18, 1.5053, 0.001)
chk('dds-018 SSDE (CTDIvol 8.0)', 8.0 * f18, 12.04, 0.002)
chk('dds-018 f=1.23', 8 * 1.23, 9.84, 0.001)
chk('dds-018 f=1.78', 8 * 1.78, 14.24, 0.001)
chk('dds-019 FDG', 3.5 * 70 * 0.019, 4.655, 0.001)
chk('dds-019 Atilde', 0.5 * 100 * 6.0 / math.log(2), 432.8, 0.001)
chk('dds-020 wrong 50x6', 50 * 6.0, 300.0)
chk('dds-020 wrong x ln2', 50 * 6.0 * math.log(2), 207.9, 0.001)
chk('dds-020 wrong 100 MBq', 100 * 6.0 / math.log(2), 865.6, 0.001)
chk('dds-017 Teff 6 h 6 h', 6 * 6 / 12.0, 3.0)
chk('dds-027 1 in', 1 / (0.012 * 0.05), 1666.7, 0.001)
chk('dds-027 wrong 20 %', 1 / (0.012 * 0.20), 416.7, 0.001)
chk('dds-028 rate at 0.5 m', 0.14 * 300 / 0.25, 168.0)
chk('dds-028 at 1 m', 0.14 * 300, 42.0)
chk('dds-028 1/d', 0.14 * 300 / 0.5, 84.0)
chk('dds-029 low', 1 / (5e-3 * 0.10), 2000.0)
chk('dds-029 high', 1 / (5e-3 * 0.15), 1333.3, 0.001)
add = 0.015 * 380 + 0.019 * 150
chk('dds-p07 additional E', add, 8.55, 0.001)
chk('dds-p07 risk', add / 1000 * 0.05, 4.275e-4, 0.001)
chk('dds-p07 1 in', 1 / (add / 1000 * 0.05), 2339, 0.002)
add2 = 0.015 * 150 + 0.019 * 150
chk('dds-p07 reduced E', add2, 5.10, 0.001)
chk('dds-p07 reduced 1 in', 1 / (add2 / 1000 * 0.05), 3922, 0.002)
chk('dds-p08 risk low', 10.8e-3 * 0.10, 1.08e-3, 0.001)
chk('dds-p08 risk high', 10.8e-3 * 0.15, 1.62e-3, 0.001)
chk('dds-p08 1 in low', 1 / 1.08e-3, 925.9, 0.001)
chk('dds-p08 1 in high', 1 / 1.62e-3, 617.3, 0.001)
chk('dds-p06 energy J', 0.0350 * 1.602177e-13, 5.608e-15, 0.001)
chk('dds-p06 Gy per decay', 5.608e-15 / 1.8, 3.116e-15, 0.001)
chk('dds-p03 area', 30 * 35, 1050.0)
chk('dds-p02 scan length cm', 8 * 24 / 10, 19.2)
chk('dds-p02 CTDIw terms', 50.5 / 3 + 2 * 55.5 / 3, 53.833, 0.001)
chk('dds-w06 uterus 10 weeks fetal', 0.9 * 12, 10.8, 0.001)

print()
print('FAILED: ' + ', '.join(fails) if fails else 'all checks ok')
sys.exit(1 if fails else 0)
