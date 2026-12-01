"""Arithmetic checks for the c_hp_shield package (modules hpshieldcalc, hpsourcecontrol, hpnonionizing).
Run: py -3 tools/t_c_hp_shield.py   Prints each check and exits 1 on the first failure. It does not write the bank file.
Constants labelled typical are teaching values given in the question stems, not quotations."""
import math, sys

n_ok = 0
def chk(name, got, want, tol=0.005):
    """relative tolerance tol (or absolute if want == 0)"""
    global n_ok
    ok = abs(got - want) <= (tol * abs(want) if want else tol)
    print(('ok   ' if ok else 'FAIL ') + name + ': got %.6g, expected %.6g' % (got, want))
    if not ok:
        sys.exit(1)
    n_ok += 1

# ---------------------------------------------------------------- hpshieldcalc
# lesson 1: Gamma of Cs-137 from the 662 keV line only (derivation; typical tabulated value about 0.077 includes Ba K X-rays)
n, E, mu_en = 0.851, 0.6617, 0.0293          # photons per decay, MeV, mu_en/rho air cm2/g (typical NIST-type value)
flux = 1e6 * n / (4 * math.pi * 1e4)           # photons /cm2/s at 1 m per MBq
kerma_h = flux * E * 1.602e-13 * mu_en * 1000 * 3600 * 1e6   # uGy/h at 1 m per MBq
chk('Cs-137 Gamma from 662 keV line (uGy m2 MBq-1 h-1)', kerma_h, 0.0757, 0.01)
# lesson 1: 37 GBq Cs-137 at 2 m, Gamma 0.077
chk('37 GBq Cs-137 at 2 m (uGy/h)', 37000 * 0.077 / 4, 712.25, 1e-4)
# lesson 2: HVL, TVL
chk('TVL/HVL', math.log(10) / math.log(2), 3.3219, 1e-4)
chk('mean free path/HVL', 1 / math.log(2), 1.4427, 1e-4)
# lesson 2 worked: lead 5.7 cm TVL at 6 MV; 3 TVL
chk('3 TVL in lead 5.7 cm (cm)', 3 * 5.7, 17.1, 1e-6)
# lesson 3: line source 2 GBq, L = 1 m, d = 1 m, Gamma 0.31
G = 0.31
theta = 2 * math.atan(0.5 / 1.0)
line_1m = G * (2000 / 1.0) / 1.0 * theta
point_1m = G * 2000 / 1.0
chk('line source angle (rad)', theta, 0.9273, 1e-3)
chk('line source dose rate at 1 m (uGy/h)', line_1m, 574.9, 2e-3)
chk('same activity as a point (uGy/h)', point_1m, 620.0, 1e-6)
theta2 = 2 * math.atan(0.5 / 0.25)
line_025 = G * 2000 / 0.25 * theta2
chk('line source at 0.25 m (uGy/h)', line_025, 8 * 2000 * G / 1 * 0 + G * 2000 / 0.25 * 2.2143, 2e-3)
print('   point-source value at 0.25 m would be', G * 2000 / 0.0625)
# disc source (lesson 3): K = pi Gamma S ln(1 + R^2/d^2); S = 0.5 MBq/cm2? use S = 100 MBq/m2, R = 1 m, d = 1 m
S, R, d = 100.0, 1.0, 1.0
disc = math.pi * G * S * math.log(1 + R * R / (d * d))
chk('disc source on axis (uGy/h)', disc, 67.5, 2e-3)
# lesson 4: beta range and bremsstrahlung (P-32 Emax 1.71 MeV)
def beta_range(E):   # Katz-Penfold, g/cm2, 0.01 < E < 2.5 MeV
    return 0.412 * E ** (1.265 - 0.0954 * math.log(E))
Rp = beta_range(1.71)
chk('P-32 range (g/cm2)', Rp, 0.790, 2e-3)
chk('P-32 range in perspex 1.19 g/cm3 (cm)', Rp / 1.19, 0.664, 3e-3)
chk('Sr-90/Y-90 Emax 2.28 MeV range (g/cm2)', beta_range(2.28), 1.1, 0.03)
print('   range rule R = 0.5 Emax for 1.71 MeV:', 0.5 * 1.71)
Y = lambda Z, E: 3.5e-4 * Z * E
chk('brems fraction in lead for 1.71 MeV', Y(82, 1.71), 0.0491, 2e-3)
chk('brems fraction in perspex (Z 6)', Y(6, 1.71), 0.00359, 2e-3)
# lesson 5 neutrons
chk('fluence rate 2e6 n/s at 1 m (n/cm2/s)', 2e6 / (4 * math.pi * 1e4), 15.915, 1e-3)
dose_uSv_h = 2e6 / (4 * math.pi * 1e4) * 400e-12 * 3600 * 1e6
chk('neutron dose rate at 1 m (uSv/h)', dose_uSv_h, 22.9, 3e-3)
chk('100 n/cm2/s x 400 pSv cm2 (uSv/h)', 100 * 400e-12 * 3600 * 1e6, 144, 1e-6)
chk('removal thickness for factor 9.17, Sigma 0.10/cm (cm)', math.log(dose_uSv_h / 2.5) / 0.10, 22.2, 5e-3)
# lesson 6 activation: saturation fraction after one half-life = 0.5; Mn-56 style
chk('fraction of saturation after 1 half-life', 1 - math.exp(-math.log(2)), 0.5, 1e-9)
chk('fraction of saturation after 3 half-lives', 1 - 2 ** -3, 0.875, 1e-9)

# --- MCQ
chk('MCQ7 Co-60 5 GBq at 2 m (uGy/h)', 5000 * 0.31 / 4, 387.5, 1e-9)
att = 600 / 2.5
chk('MCQ8 attenuation factor', att, 240, 1e-9)
chk('MCQ8 HVLs', math.log2(att), 7.907, 1e-3)
chk('MCQ8 thickness HVL 1.2 cm', math.log2(att) * 1.2, 9.49, 2e-3)
chk('MCQ8 wrong: log10 with HVL (cm)', math.log10(att) * 1.2, 2.86, 3e-3)
chk('MCQ8 wrong: ln(240) HVLs (cm)', math.log(att) * 1.2, 6.58, 3e-3)
chk('MCQ9 perspex thickness (cm)', beta_range(1.71) / 1.19, 0.664, 3e-3)

# --- WP p01: Cs-137 40 GBq at 1.5 m, limit 7.5 uSv/h
A, Gam, dd = 40000.0, 0.077, 1.5
unsh = A * Gam / dd ** 2
chk('p01 unshielded (uGy/h)', unsh, 1368.9, 1e-3)
chk('p01 time to 1 mSv (min)', 1000 / unsh * 60, 43.83, 2e-3)
F = unsh / 7.5
chk('p01 attenuation factor', F, 182.5, 1e-3)
nH = math.log2(F)
chk('p01 number of HVL', nH, 7.51, 2e-3)
chk('p01 thickness HVL 0.65 cm (cm)', nH * 0.65, 4.88, 3e-3)
chk('p01 thickness by TVL 2.16 cm (cm)', math.log10(F) * 2.16, 4.88, 5e-3)
chk('p01 lead mass per m2 (kg/m2)', 4.9 * 1e-2 * 11350, 556, 1e-2)
# --- p02 line source
chk('p02 line at 1 m', line_1m, 574.9, 2e-3)
chk('p02 ratio line/point at 1 m', line_1m / point_1m, 0.9273, 1e-3)
chk('p02 line at 0.25 m', line_025, G * 2000 / 0.25 * 2 * math.atan(2), 1e-9)
print('   p02 line at 0.25 m =', line_025, ' point =', G * 2000 / 0.0625, ' ratio', line_025 / (G * 2000 / 0.0625))
# --- p03 P-32 1 GBq
Pbeta = 1e9 * 0.695 * 1.602e-13
chk('p03 beta power (W)', Pbeta, 1.113e-4, 2e-3)
chk('p03 brems power in lead (uW)', Pbeta * Y(82, 1.71) * 1e6, 5.47, 5e-3)
chk('p03 brems power in perspex (uW)', Pbeta * Y(6, 1.71) * 1e6, 0.400, 5e-3)
chk('p03 ratio', Y(82, 1.71) / Y(6, 1.71), 13.67, 3e-3)
# --- p04 neutrons
chk('p04 attenuation needed', dose_uSv_h / 2.5, 9.16, 3e-3)

# ---------------------------------------------------------------- hpsourcecontrol
# MCQ7: 60 m3, 6 ACH, 120 MBq, 30 min
C0 = 120 / 60
chk('MCQ ventilation C0 (MBq/m3)', C0, 2.0, 1e-9)
chk('MCQ ventilation after 30 min', C0 * math.exp(-6 * 0.5), 0.0996, 3e-3)
chk('MCQ ventilation wrong 1 change', C0 * math.exp(-1), 0.736, 3e-3)
# MCQ8: two HEPA at 99.97 %
pen = 1 - 0.9997
chk('MCQ two HEPA DF', 1 / pen ** 2, 1.11e7, 1e-2)
chk('MCQ one HEPA DF', 1 / pen, 3333, 1e-3)
# MCQ9
chk('MCQ DAC-h with APF 10', 6 * 5 / 10, 3.0, 1e-9)
chk('MCQ 8 h at 3 DAC fraction of 2000 DAC-h', 24 / 2000, 0.012, 1e-9)
# WP p01 ventilation
V, ACH = 90.0, 8.0
Q = V * ACH
chk('p01 airflow (m3/h)', Q, 720, 1e-9)
chk('p01 airflow (m3/min)', Q / 60, 12.0, 1e-9)
Css = 0.60 / (Q / 60)   # MBq/m3
chk('p01 steady concentration (MBq/m3)', Css, 0.05, 1e-9)
DAC = 20e-3             # MBq/m3 (20 kBq/m3, given)
chk('p01 DAC fraction', Css / DAC, 2.5, 1e-9)
chk('p01 DAC-h in 4 h', 4 * Css / DAC, 10.0, 1e-9)
chk('p01 with APF 10', 4 * Css / DAC / 10, 1.0, 1e-9)
chk('p01 clearance time to 1 DAC (min)', math.log(Css / DAC) / ACH * 60, 6.87, 3e-3)
chk('p01 time to 0.01 of steady (h)', math.log(100) / ACH, 0.5756, 2e-3)
chk('p01 fraction of ALI for 10 DAC-h', 10 / 2000, 0.005, 1e-9)
# WP p02 criticality
chk('p02 M at k 0.92', 1 / (1 - 0.92), 12.5, 1e-9)
chk('p02 M at k 0.98', 1 / (1 - 0.98), 50, 1e-9)
chk('p02 M at k 0.995', 1 / (1 - 0.995), 200, 1e-9)
chk('p02 total neutron rate k 0.92 (n/s)', 1e4 / (1 - 0.92), 1.25e5, 1e-9)
chk('p02 count rate k 0.97 from 80 at 0.90', 80 * (1 / 0.03) / (1 / 0.10), 266.7, 1e-3)

# ---------------------------------------------------------------- hpnonionizing
hc = 1239.84   # eV nm
chk('photon energy 308 nm (eV)', hc / 308, 4.03, 3e-3)
chk('photon energy 300 nm (eV)', hc / 300, 4.133, 1e-3)
chk('wavelength for 12.4 eV (nm)', hc / 12.4, 100, 1e-3)
chk('wavelength for 10 eV (nm)', hc / 10, 124, 1e-3)
chk('532 nm photon (eV)', hc / 532, 2.33, 3e-3)
chk('MCQ S from E = 40 V/m (W/m2)', 40 ** 2 / 377, 4.24, 3e-3)
chk('MCQ wrong: E/377', 40 / 377, 0.106, 1e-2)
chk('MCQ wrong: 2E2/377', 2 * 40 ** 2 / 377, 8.49, 3e-3)
chk('S from E = 61 V/m (W/m2) ICNIRP occupational 30-400 MHz', 61 ** 2 / 377, 9.87, 3e-3)
chk('S from E = 27.7 V/m (public)', 27.7 ** 2 / 377, 2.035, 3e-3)
chk('E for S = 2 W/m2', math.sqrt(2 * 377), 27.46, 3e-3)
chk('MCQ OD', math.log10(6400 / 25), 2.408, 3e-3)
chk('MCQ ln wrong', math.log(256), 5.545, 3e-3)
# WP p01 laser
P, a, th, MPE = 0.5, 2e-3, 1e-3, 25.0
Dallowed = math.sqrt(4 * P / (math.pi * MPE))
nohd = (Dallowed - a) / th
chk('p01 allowed beam diameter (m)', Dallowed, 0.1596, 2e-3)
chk('p01 NOHD (m)', nohd, 157.6, 3e-3)
E0 = 4 * P / (math.pi * a ** 2)
chk('p01 irradiance at the aperture (W/m2)', E0, 1.5915e5, 1e-3)
chk('p01 OD at the aperture', math.log10(E0 / MPE), 3.80, 3e-3)
chk('MPE 0.25 s visible: 18 t^0.75 / t', 18 * 0.25 ** 0.75 / 0.25, 25.45, 3e-3)
# lesson: retinal gain (typical): pupil 7 mm, spot 10 um
chk('retinal gain', (7e-3 / 10e-6) ** 2, 4.9e5, 1e-2)
# lesson: UV time
chk('UV allowed time (s)', 30 / 0.05, 600, 1e-9)
# lesson: UV effective sum
chk('UV effective irradiance example', 0.20 * 0.30 + 0.5 * 0.05, 0.085, 1e-9)
# WP p02 RF
Pt, Gn = 50.0, 6.0
EIRP = Pt * Gn
r_pub = math.sqrt(EIRP / (4 * math.pi * 2.0))
r_occ = math.sqrt(EIRP / (4 * math.pi * 10.0))
chk('p02 EIRP (W)', EIRP, 300, 1e-9)
chk('p02 public distance (m)', r_pub, 3.455, 2e-3)
chk('p02 occupational distance (m)', r_occ, 1.545, 2e-3)
chk('p02 E at public distance (V/m)', math.sqrt(2.0 * 377), 27.46, 3e-3)
chk('p02 average EIRP duty 0.5 (W)', EIRP * 0.5, 150, 1e-9)
chk('p02 public distance at duty 0.5 (m)', math.sqrt(EIRP * 0.5 / (4 * math.pi * 2.0)), 2.443, 2e-3)
chk('p02 ratio of distances sqrt(5)', r_pub / r_occ, math.sqrt(5), 1e-9)
chk('p02 S at 1.5 m from 300 W EIRP (W/m2)', EIRP / (4 * math.pi * 1.5 ** 2), 10.61, 3e-3)
# lesson: multiple-field sum
chk('sum of ratios', 4.0 / 10.0 + 3.0 / 10.0 + 2.0 / 10.0, 0.9, 1e-9)
# lesson: inverse square for a lamp
chk('lamp irradiance 4 W/m2 at 1 m to 2 m', 4 / 4, 1.0, 1e-9)
# lesson: whole-body SAR from absorbed power
chk('SAR from 20 W absorbed in 70 kg', 20 / 70, 0.2857, 1e-3)
print('\n%d checks passed' % n_ok)
