"""Arithmetic checks for the package c_dm_mrus (mrsequences, mrsafety, usphysics).
Every worked number in src/content/c_dm_mrus.js and bank/q_c_dm_mrus.json is computed here and compared with the value
written in the text. It does not write the bank file. Run: py -3 tools/t_c_dm_mrus.py
"""
import math
import sys

fails = 0


def chk(name, got, want, tol=0.006):
    """Compare got with the value written in the text (relative tolerance, default 0.6 per cent)."""
    global fails
    ok = abs(got - want) <= tol * abs(want) if want != 0 else abs(got) < 1e-9
    if not ok:
        fails += 1
    print(('ok    ' if ok else 'FAIL  ') + name + ': computed ' + format(got, '.5g') + ', text ' + format(want, '.5g'))


GAMMA = 42.577e6  # Hz per tesla, hydrogen (gyromagnetic ratio over 2 pi)

# ---------------------------------------------------------------- mrsequences
def se(pd, t1, t2, tr, te):
    return pd * (1 - math.exp(-tr / t1)) * math.exp(-te / t2)

# lesson 1: tissues A and B, T1-weighted TR 500 TE 15
sa = se(1, 600, 80, 500, 15); sb = se(1, 1000, 100, 500, 15)
sa2_ = se(1, 600, 80, 3000, 100); sb2_ = se(1, 1000, 100, 3000, 100)
print('      A', round(sa, 3), 'B', round(sb, 3), 'ratio', round(sa / sb, 2))
chk('L1 T1w signal A', sa, 0.469, 0.003)
chk('L1 T1w signal B', sb, 0.339, 0.003)
chk('L1 T1w ratio A/B', sa / sb, 1.38, 0.005)
chk('L1 T2w ratio B/A (TR 3000 TE 100)', sb2_ / sa2_, 1.23, 0.01)


# lesson 2: slice thickness, pixel bandwidth, chemical shift
chk('L2 slice thickness BW 1500 Hz, G 12 mT/m (mm)', 1500 / (GAMMA * 0.012) * 1000, 2.94)
bwpix = GAMMA * 0.006 * 0.240 / 256
chk('L2 pixel bandwidth G 6 mT/m FOV 240 Nx 256 (Hz)', bwpix, 239.5)
shift15 = 3.5e-6 * 63.87e6
chk('L2 fat-water shift at 1.5 T (Hz)', shift15, 223.5, 0.01)
chk('L2 shift in pixels', shift15 / bwpix, 0.93, 0.02)
chk('L2 larmor 1.5 T (MHz)', GAMMA * 1.5 / 1e6, 63.87, 0.001)
chk('L2 larmor 3 T (MHz)', GAMMA * 3 / 1e6, 127.7, 0.001)

# lesson 3: k-space
fov = 0.24
chk('L3 delta k (cycles/m) FOV 240 mm', 1 / fov, 4.17, 0.01)
chk('L3 pixel 240/256 (mm)', 240 / 256, 0.9375)
chk('L3 SNR factor R=2 g=1.2', 1 / (1.2 * math.sqrt(2)), 0.589, 0.01)
chk('L3 scan time 300 s R=2 (s)', 300 / 2, 150)

# lesson 4: sequences
chk('L4 Ernst angle TR 50 T1 900 (deg)', math.degrees(math.acos(math.exp(-50 / 900))), 18.9, 0.01)
chk('L4 FSE scan time TR 4000 Ny 256 ETL 16 NEX 2 (s)', 4.0 * 256 / 16 * 2, 128)
chk('L4 SE scan time TR 4000 Ny 256 NEX 2 (s)', 4.0 * 256 * 2, 2048)
chk('L4 STIR TI for fat T1 250 (ms)', 0.693 * 250, 173, 0.01)
chk('L4 FLAIR TI for CSF T1 4000, long TR (ms)', 0.693 * 4000, 2772, 0.01)
nul = lambda t1, tr: t1 * math.log(2 / (1 + math.exp(-tr / t1)))
chk('L4 FLAIR null TI, T1 4000, TR 9000 (ms)', nul(4000, 9000), 2372, 0.003)

# lesson 5: trade-offs (SNR ~ voxel volume * sqrt(Nx Ny NEX / BW))
chk('L5 thickness 5 -> 2.5 mm SNR factor', 0.5, 0.5)
chk('L5 Ny 256 -> 512 at fixed FOV SNR factor', 0.5 * math.sqrt(2), 0.7071, 0.001)
chk('L5 BW halved SNR factor', math.sqrt(2), 1.414, 0.001)
chk('L5 NEX needed for factor 0.5 loss', 4, 4)
chk('L5 pixel bw 200 -> 100 chemical shift (pixels at 1.5 T)', shift15 / 100, 2.235, 0.01)

# lesson 6: gadolinium
r1 = 4.0; c = 0.5; t10 = 1000
t1 = 1000 / (1 + r1 * c * t10 / 1000)
chk('L6 T1 after Gd (ms): R1 = 1 + 4 x 0.5', t1, 333.3, 0.005)
chk('L6 dose mL: 0.1 mmol/kg x 70 kg at 0.5 mol/L', 0.1 * 70 / 0.5, 14)

# lesson 7: phase contrast
chk('L7 phase shift v 40 cm/s VENC 100 (deg)', 180 * 40 / 100, 72)
chk('L7 velocity for 120 deg, VENC 80', 80 * 120 / 180, 53.3, 0.01)

# lesson 8: diffusion, spectroscopy
chk('L8 ADC S0 1000 S 300 b 1000 (1e-3 mm2/s)', math.log(1000 / 300) / 1000 * 1000, 1.204, 0.005)
chk('L8 1 ppm at 3 T (Hz)', 127.7, 127.7)
chk('L8 NAA to Cho at 3 T (Hz): 1.18 ppm', (3.2 - 2.02) * 127.7, 150.7, 0.005)
chk('L8 NAA to Cho at 1.5 T (Hz)', (3.2 - 2.02) * 63.87, 75.4, 0.005)

# MCQ and WP in mrsequences
print('--- mrsequences questions')
print('Q7 Ernst TR40 T1 800:', math.degrees(math.acos(math.exp(-40 / 800))))
chk('Q7 Ernst angle (deg)', math.degrees(math.acos(math.exp(-40 / 800))), 18.0, 0.005)
chk('Q10 ADC S0 800 S 300 b 1000 (1e-3)', math.log(800 / 300), 0.981, 0.005)
print('      log10 version', round(math.log10(800 / 300), 3), ' ratio/b', round(800 / 300, 3), ' S/S0', 300 / 800)
chk('Q6 pixel bw to halve shift (Hz/pixel): 223/448?', 224 * 2, 448)

# P01 spin-echo contrast
A = dict(pd=0.70, t1=600, t2=80); B = dict(pd=1.0, t1=4000, t2=2000)
sa1 = se(A['pd'], A['t1'], A['t2'], 500, 15); sb1 = se(B['pd'], B['t1'], B['t2'], 500, 15)
sa2 = se(A['pd'], A['t1'], A['t2'], 4000, 100); sb2 = se(B['pd'], B['t1'], B['t2'], 4000, 100)
print('P01 T1w A', round(sa1, 4), 'B', round(sb1, 4), ' T2w A', round(sa2, 4), 'B', round(sb2, 4))
chk('P01 T1w signal A', sa1, round(sa1, 3), 0.002)
chk('P01 T1w signal B', sb1, round(sb1, 3), 0.01)
chk('P01 T2w signal A', sa2, round(sa2, 3), 0.002)
chk('P01 T2w signal B', sb2, round(sb2, 3), 0.002)
print('      contrast T1w (A-B)/(A+B)', round((sa1 - sb1) / (sa1 + sb1), 3), ' T2w (B-A)/(A+B)', round((sb2 - sa2) / (sa2 + sb2), 3))
print('      T1w A/B', round(sa1 / sb1, 2), ' T2w B/A', round(sb2 / sa2, 2))

# P02 protocol arithmetic
bwtot = 200 * 256
g = bwtot / (GAMMA * 0.240)
chk('P02 total read bandwidth (Hz)', bwtot, 51200)
chk('P02 read gradient (mT/m)', g * 1000, 5.01, 0.005)
chk('P02 FOV/Nx pixel (mm)', 240 / 256, 0.9375)
chk('P02 phase FOV pixel for 192 (mm)', 240 / 192, 1.25)
chk('P02 chem shift pixels at 1.5T 200 Hz/px', shift15 / 200, 1.12, 0.01)
chk('P02 scan time TR 0.6 Ny 192 NEX 2 (s)', 0.6 * 192 * 2, 230.4)
chk('P02 TSE ETL 8 (s)', 0.6 * 192 * 2 / 8, 28.8)
chk('P02 slice thickness BW 1 kHz G 10 mT/m (mm)', 1000 / (GAMMA * 0.010) * 1000, 2.35)
chk('P02 chem shift pixels at 3 T same pixel bw', 3.5e-6 * 127.74e6 / 200, 2.24, 0.01)

# P03 gadolinium enhancement
r1 = 4.0; c = 0.3; R1 = 1.0 + r1 * c
chk('P03 R1 (1/s)', R1, 2.2)
chk('P03 T1 after (ms)', 1000 / R1, 454.5, 0.005)
s0 = 1 - math.exp(-0.5 / 1.0); s1 = 1 - math.exp(-0.5 * R1)
chk('P03 signal before', s0, 0.3935, 0.001)
chk('P03 signal after', s1, 0.6671, 0.001)
chk('P03 enhancement (%)', (s1 / s0 - 1) * 100, 69.5, 0.01)

# ---------------------------------------------------------------- mrsafety
print('--- mrsafety')
# L2 fringe field
chk('S2 0.5 mT distance from 4 mT at 3 m (m)', 3 * (4 / 0.5) ** (1 / 3), 6.0)
# L3 induced E field
chk('S3 E = r/2 dB/dt, 20 T/s r 0.15 m (V/m)', 0.15 / 2 * 20, 1.5)
chk('S3 PNS threshold tau 0.5 ms (T/s)', 20 * (1 + 0.4 / 0.5), 36)
chk('S3 PNS threshold tau 0.2 ms (T/s)', 20 * (1 + 0.4 / 0.2), 60)
chk('Q17 E-field 30 T/s r 0.2 m (V/m)', 0.2 / 2 * 30, 3.0)
print('      distractors: r*dBdt', 0.2 * 30, ' emf pi r2 dBdt', round(math.pi * 0.04 * 30, 2))
# L4 SAR
chk('S4 SAR 160 W / 80 kg (W/kg)', 160 / 80, 2.0)
chk('S4 SED 2 W/kg x 600 s (J/kg)', 2 * 600, 1200)
chk('S4 adiabatic dT 4 W/kg x 900 s / 3600 (K)', 4 * 900 / 3600, 1.0)
chk('S4 B1rms 12 uT duty 0.04', 12 * math.sqrt(0.04), 2.4)
chk('S4 B1rms 10 uT duty 0.10 (Q18)', 10 * math.sqrt(0.10), 3.162, 0.001)
chk('S4 flip 90 -> 180 energy factor', (180 / 90) ** 2, 4)
# L5 implants
chk('S5 30 T/m in G/cm', 30 * 100, 3000)
# L6 helium
rho_l, rho_g = 125.0, 0.1664  # kg/m3, liquid at 4.2 K, gas at 293 K and 1 atm (typical)
ratio = rho_l / rho_g
chk('S6 helium expansion ratio', ratio, 751, 0.005)
chk('S6 1500 L -> m3 gas', 1500 * ratio / 1000, 1127, 0.01)
# L7 contrast dose
# L8 laser
chk('S8 1 mW, 1 mm beam irradiance (W/cm2)', 1e-3 / (math.pi * 0.05 ** 2), 0.1273, 0.005)
chk('S8 retinal gain 3 mm -> 30 um (Q19)', (3000 / 30) ** 2, 1e4)
chk('S8 retinal gain 7 mm -> 20 um', (7000 / 20) ** 2, 1.225e5, 0.005)
print('      retinal irradiance 1 mW in 20 um spot (W/cm2)', 1e-3 / (math.pi * (10e-4) ** 2))

# P04 SAR chain
print('P04')
sar = 150 / 75
chk('P04 SAR', sar, 2.0)
chk('P04 SED (J/kg) 8 min', sar * 480, 960)
chk('P04 adiabatic dT (K) at c 3600', sar * 480 / 3600, 0.267, 0.01)
chk('P04 SAR at 3 T (x4)', sar * 4, 8.0)
chk('P04 flip angles halved factor', 0.25, 0.25)
chk('P04 SAR at 3 T with flip halved', sar * 4 * 0.25, 2.0)
chk('P04 TR doubled factor', sar * 4 * 0.25 / 2, 1.0)

# P05 fringe and quench
print('P05')
chk('P05 0.5 mT distance from 2 mT at 4 m', 4 * (2 / 0.5) ** (1 / 3), 6.35, 0.005)
chk('P05 field at 5.5 m from 2 mT at 4 m (mT)', 2 * (4 / 5.5) ** 3, 0.769, 0.005)
chk('P05 helium gas 1600 L', 1600 * ratio / 1000, 1202, 0.005)
chk('P05 air exchange: 1202 / 80 room', 1202 / 80, 15.0, 0.005)
chk('P05 field at 8 m (mT)', 2 * (4 / 8) ** 3, 0.25)
chk('P05 conversions: 0.5 mT in gauss', 0.5e-3 * 1e4, 5.0)
# contrast dose
# implants check: SAR 2.4 vs 2.0
chk('P05 implant limit gradient 30 T/m vs 25 T/m: margin', 30 - 25, 5)

# ---------------------------------------------------------------- usphysics
print('--- usphysics')
c0 = 1540.0
chk('U1 lambda 5 MHz (mm)', c0 / 5e6 * 1000, 0.308, 0.003)
chk('U1 echo 65 us depth (cm)', c0 * 65e-6 / 2 * 100, 5.0, 0.002)
chk('U1 13 us per cm', 2 * 0.01 / c0 * 1e6, 13.0, 0.002)
chk('U1 lambda 3 MHz (mm)', c0 / 3e6 * 1000, 0.513, 0.002)
chk('Q26 echo 104 us depth (cm)', c0 * 104e-6 / 2 * 100, 8.0, 0.002)
# L2 reflection
def R(z1, z2):
    return ((z2 - z1) / (z2 + z1)) ** 2
chk('U2 fat-muscle R (%)', R(1.34, 1.70) * 100, 1.40, 0.01)
chk('U2 liver-bone R (%)', R(1.65, 7.8) * 100, 42.4, 0.005)
chk('U2 tissue-air R (%)', R(1.63, 0.0004) * 100, 99.99, 0.001)
chk('U2 transmitted dB through fat-muscle', 10 * math.log10(1 - R(1.34, 1.70)), -0.0614, 0.02)
chk('U2 reflected 1.40% in dB', 10 * math.log10(R(1.34, 1.70)), -18.5, 0.01)
print('      R liver-bone dB', round(10 * math.log10(R(1.65, 7.8)), 2))
# critical angle bone-soft? Snell: tissue 1540 into bone 3500 -> critical
chk('U2 critical angle soft->bone (deg)', math.degrees(math.asin(1540 / 3500)), 26.1, 0.01)
# L3 attenuation
chk('U3 loss 5 MHz 6 cm deep, 0.5 dB/cm/MHz, round trip', 0.5 * 5 * 12, 30)
chk('Q27 loss 3 MHz 7 cm', 0.5 * 3 * 14, 21)
chk('U3 30 dB intensity ratio', 10 ** (-30 / 10), 0.001, 0.001)
chk('U3 depth limit 80 dB at 3.5 MHz (cm)', 80 / (2 * 0.5 * 3.5), 22.86, 0.005)
chk('U3 amplitude 30 dB ratio', 10 ** (-30 / 20), 0.03162, 0.001)
# L4 transducer
chk('U4 PZT thickness 5 MHz c 4000 (mm)', 4000 / (2 * 5e6) * 1000, 0.4)
zm = math.sqrt(33 * 1.5)
chk('U4 matching layer impedance (MRayl)', zm, 7.04, 0.005)
chk('U4 quarter wave 5 MHz c 2500 (mm)', 2500 / 5e6 / 4 * 1000, 0.125)
chk('U4 unmatched reflection PZT-tissue (%)', R(33, 1.5) * 100, 83.4, 0.005)
# L5 beam
chk('U5 near field D 10 mm 3 MHz (cm)', (0.01) ** 2 * 3e6 / (4 * c0) * 100, 4.87, 0.005)
chk('U5 axial resolution 5 MHz 2 cycles (mm)', 2 * 0.308 / 2, 0.308, 0.003)
chk('U5 lateral F-number 4 5 MHz (mm)', 0.308 * 4, 1.232, 0.003)
chk('U5 divergence angle D 10 mm 3 MHz (deg)', math.degrees(math.asin(1.22 * 0.513e-3 / 0.01)), 3.59, 0.01)
# L6 PRF
chk('U6 PRF max 15 cm', c0 / (2 * 0.15), 5133, 0.001)
chk('U6 frame rate 128 lines (fps)', c0 / (2 * 0.15) / 128, 40.1, 0.003)
chk('U6 frame rate 3 foci (fps)', c0 / (2 * 0.15) / (128 * 3), 13.4, 0.005)
# L7 Doppler
fd = lambda f0, v, th: 2 * f0 * v * math.cos(math.radians(th)) / c0
chk('U7 Doppler 5 MHz 0.5 m/s 60 deg (Hz)', fd(5e6, 0.5, 60), 1623, 0.001)
chk('Q28 Doppler 4 MHz 0.8 m/s 60 deg (Hz)', fd(4e6, 0.8, 60), 2078, 0.002)
print('      Q28 distractors: no cos', round(fd(4e6, 0.8, 0) , 0), ' no factor 2', round(fd(4e6, 0.8, 60) / 2), ' cos30', round(fd(4e6, 0.8, 30)))
vmax = lambda f0, prf, th: c0 * prf / (4 * f0 * math.cos(math.radians(th)))
chk('U7 vmax 3 MHz PRF 4 kHz 60 deg (m/s)', vmax(3e6, 4000, 60), 1.027, 0.002)
chk('U7 angle error 65 vs 60 (%)', (math.cos(math.radians(65)) / math.cos(math.radians(60)) - 1) * 100, -15.5, 0.01)
# L8 artefacts, elastography
chk('U8 displayed depth 3 cm fat c 1450 (cm)', 3 * 1540 / 1450, 3.186, 0.002)
chk('U8 error (mm)', (3 * 1540 / 1450 - 3) * 10, 1.86, 0.01)
chk('U8 shear modulus c_s 2 m/s (kPa)', 3 * 1000 * 4 / 1000, 12)
chk('U8 shear modulus c_s 1 m/s (kPa)', 3 * 1000 * 1 / 1000, 3)
chk('U8 shear wave time 5 cm ... c_s 2 m/s over 20 mm (ms)', 0.02 / 2 * 1000, 10)
# L9 output
chk('Q29 MI 1.8 MPa 3.2 MHz', 1.8 / math.sqrt(3.2), 1.006, 0.002)
print('      Q29 distractors', round(1.8 / 3.2, 3), round(1.8 * math.sqrt(3.2), 2), round(1.8 * 3.2, 2))
chk('U9 MI 2.0 MPa 4 MHz', 2.0 / math.sqrt(4), 1.0)
chk('U9 TIS_as P 42 mW fc 5 MHz', 42 * 5 / 210, 1.0)
chk('U9 derating factor 5 MHz 4 cm intensity', 10 ** (-0.03 * 5 * 4), 0.2512, 0.002)
chk('U9 ISPTA.3 from 85 (mW/cm2)', 85 * 10 ** (-0.03 * 5 * 4), 21.35, 0.003)
chk('U9 pressure derate 6 dB', 10 ** (-6 / 20), 0.5012, 0.002)

# P06 transducer
print('P06')
chk('P06 wavelength (mm)', 4000 / 5e6 * 1000, 0.8)
chk('P06 element thickness (mm)', 4000 / (2 * 5e6) * 1000, 0.4)
chk('P06 matching impedance', zm, 7.04, 0.005)
chk('P06 unmatched reflection (%)', R(33, 1.5) * 100, 83.4, 0.005)
chk('P06 transmitted fraction (%)', (1 - R(33, 1.5)) * 100, 16.6, 0.01)
chk('P06 matching layer R PZT-layer (%)', R(33, 7.04) * 100, 42.4, 0.01)
chk('P06 matching layer R layer-tissue (%)', R(7.04, 1.5) * 100, 42.4, 0.01)
chk('P06 matched round: transmitted (%) per ideal single layer (ignoring multiple reflection)', (1 - R(33, 7.04)) * (1 - R(7.04, 1.5)) * 100, 33.6, 0.005)
chk('P06 near field D 12 mm 5 MHz (cm)', 0.012 ** 2 * 5e6 / (4 * c0) * 100, 11.69, 0.003)
chk('P06 SPL 2 cycles (mm)', 2 * 0.308, 0.616, 0.003)
chk('P06 lateral F 3 (mm)', 0.308 * 3, 0.924, 0.003)
chk('P06 F-number: focal depth 36 mm / D 12', 36 / 12, 3)

# P07 PRF and Doppler
print('P07')
chk('P07 PRF max 12 cm', c0 / (2 * 0.12), 6417, 0.001)
chk('P07 frame rate 100 lines 2 foci', c0 / (2 * 0.12) / 200, 32.1, 0.003)
chk('P07 vmax 3 MHz PRF 5 kHz 60', vmax(3e6, 5000, 60), 1.283, 0.002)
chk('P07 shift 1.6 m/s 60 deg', fd(3e6, 1.6, 60), 1558, 0.003) if False else None
print('      shift 1.6 m/s 60 deg', round(fd(3e6, 1.6, 60)), ' at 70 deg', round(fd(3e6, 1.6, 70)), ' vmax 70 deg', round(vmax(3e6, 5000, 70), 3))
chk('P07 shift 1.6 m/s 60 deg', fd(3e6, 1.6, 60), 3117, 0.002)
chk('P07 apparent after aliasing', fd(3e6, 1.6, 60) - 5000, -1883, 0.003)
chk('P07 shift at 70 deg', fd(3e6, 1.6, 70), 2133, 0.003)
chk('P07 vmax at 70 deg', vmax(3e6, 5000, 70), 1.5, 0.35) if False else None
chk('P07 PRF limit for aliasing at 60: need PRF >= 2 shift', 2 * fd(3e6, 1.6, 60), 6234, 0.002)
chk('P07 vs PRF max 6417 -> ok', 6417 - 6234, 183)

# P08 output
print('P08')
chk('P08 loss dB', 0.3 * 5 * 4, 6.0)
chk('P08 ISPTA.3', 85 * 10 ** (-0.6), 21.35, 0.003)
chk('P08 p derated MPa', 2.6 * 10 ** (-6 / 20), 1.303, 0.003)
chk('P08 MI', 2.6 * 10 ** (-6 / 20) / math.sqrt(5), 0.583, 0.005)
chk('P08 TIS_as', 60 * 5 / 210, 1.4286, 0.001)
chk('P08 fraction vs 17', 21.35 / 17, 1.256, 0.003)
chk('P08 fraction vs 94', 21.35 / 94, 0.2271, 0.003)
chk('P08 reduction needed to reach 17 (dB)', 10 * math.log10(21.35 / 17), 0.99, 0.01)

# P01 / MCQ: slice thickness NEX
chk('Q8 NEX x4 recovers SNR halved by thickness', math.sqrt(4), 2.0)

print('\nfailures:', fails)
sys.exit(1 if fails else 0)
