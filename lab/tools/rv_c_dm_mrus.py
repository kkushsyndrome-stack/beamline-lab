"""Reviewer's independent arithmetic for package c_dm_mrus (mrsequences, mrsafety, usphysics).
Every number in the multiple-choice items, worked problems and lesson worked examples is recomputed here from the data in the
text, with a tight tolerance chosen from the number of figures quoted (half a unit in the last figure written).
Run: py -3 tools/rv_c_dm_mrus.py   (it does not read or write the bank or the lesson file)
"""
import math
import sys

bad = 0
G = 42.577e6  # Hz/T, hydrogen, gamma over 2 pi


def chk(name, got, want, digits):
    """digits = number of decimal places written in the text; pass when got rounds to want."""
    global bad
    ok = abs(got - want) <= 0.5 * 10 ** (-digits) + 1e-12
    if not ok:
        bad += 1
    print(('ok    ' if ok else 'FAIL  ') + name + ': computed ' + format(got, '.6g') + ', text ' + str(want))


def se(pd, t1, t2, tr, te):
    return pd * (1 - math.exp(-tr / t1)) * math.exp(-te / t2)


# ---------------------------------------------------------------- mrsequences, lesson
chk('f 1.5 T MHz', G * 1.5 / 1e6, 63.9, 1)
chk('f 3 T MHz', G * 3 / 1e6, 127.7, 1)
a = se(1, 600, 80, 500, 15); b = se(1, 1000, 100, 500, 15)
chk('L1 SA', a, 0.469, 3); chk('L1 SB', b, 0.339, 3); chk('L1 A/B', a / b, 1.38, 2)
a2 = se(1, 600, 80, 3000, 100); b2 = se(1, 1000, 100, 3000, 100)
chk('L1 B/A T2w', b2 / a2, 1.23, 2)
chk('L2 slice mm', 1500 / (G * 0.012) * 1e3, 2.94, 2)
bwp = G * 0.006 * 0.240 / 256
chk('L2 pixel BW Hz (239.5 written as 240)', bwp, 239.5, 0)
sh15 = 3.5e-6 * G * 1.5
chk('L2 shift 1.5 T Hz (223.5 written as 223)', sh15, 223.5, 0)
chk('L2 shift pixels', sh15 / bwp, 0.93, 2)
chk('L2 pixel mm', 240 / 256, 0.94, 2)
chk('L3 dk', 1 / 0.24, 4.17, 2)
chk('L3 SNR R2 g1.2', 1 / (1.2 * math.sqrt(2)), 0.59, 2)
chk('L4 SE time', 4 * 256 * 2, 2048, 0); chk('L4 TSE 16', 2048 / 16, 128, 0)
chk('L4 STIR TI', 250 * math.log(2), 173, 0)
chk('L4 FLAIR TI inf', 4000 * math.log(2), 2770, -1)
ti = 4000 * math.log(2 / (1 + math.exp(-9000 / 4000)))
chk('L4 FLAIR TI TR9000', ti, 2372, 0)
e1 = math.exp(-50 / 900)
chk('L5 E1', e1, 0.946, 3); chk('L5 Ernst', math.degrees(math.acos(e1)), 18.9, 1)
chk('L6 5->2.5 mm SNR', 2.5 / 5, 0.5, 1); chk('L6 phase 256->512 SNR', math.sqrt(2) / 2, 0.71, 2)
chk('L6 BW/2 SNR', math.sqrt(2), 1.41, 2)
chk('L6 shift pix 200 Hz', sh15 / 200, 1.1, 1); chk('L6 shift pix 100 Hz', sh15 / 100, 2.2, 1)
chk('L6 slot', 30 - (18.5 + 6), 5.5, 1)
chk('L7 opposed TE ms', 1 / (2 * sh15) * 1e3, 2.2, 1)
chk('L7 Gd T1 ms', 1000 / (1 + 4 * 0.5 * 1), 333, 0)  # 1/T1 = 1 + 2 = 3 per s
chk('L7 Gd mL', 0.1 * 70 / 0.5, 14, 0)
chk('L8 PC phase deg', 180 * 40 / 100, 72, 0)
chk('L9 ADC e-3', math.log(1000 / 300) / 1000 * 1e3, 1.20, 2)
chk('L9 NAA-Cho 3 T Hz (2.0 to 3.2 ppm)', 1.2 * G * 3 / 1e6, 153, 0)
chk('L9 NAA-Cho 1.5 T Hz', 1.2 * G * 1.5 / 1e6, 77, 0)

# ---------------------------------------------------------------- mrsequences, bank
chk('dmu-006 shift at 450 Hz/pix', 223 / 450, 0.5, 1)
chk('dmu-006 shift at 3 T Hz', 223 * 2, 446, 0)
chk('dmu-007 Ernst', math.degrees(math.acos(math.exp(-40 / 800))), 18.0, 1)
chk('dmu-007 86 deg distractor', 90 * math.exp(-0.05), 85.6, 1)
chk('dmu-008 NEX', (6 / 3) ** 2, 4, 0)
chk('dmu-010 ADC e-3', math.log(800 / 300) / 1000 * 1e3, 0.98, 2)
chk('dmu-010 log10 distractor', math.log10(800 / 300) / 1000 * 1e3, 0.43, 2)
chk('dmu-010 ratio distractor', 800 / 300 / 1000 * 1e3, 2.7, 1)
chk('dmu-010 inverse distractor', 300 / 800 / 1000 * 1e3, 0.38, 2)
chk('dmu-p01 A T1w', se(0.7, 600, 80, 500, 15), 0.328, 3)
chk('dmu-p01 B T1w', se(1, 4000, 2000, 500, 15), 0.117, 3)
chk('dmu-p01 ratio', se(0.7, 600, 80, 500, 15) / se(1, 4000, 2000, 500, 15), 2.8, 1)
chk('dmu-p01 A T2w', se(0.7, 600, 80, 4000, 100), 0.200, 3)
chk('dmu-p01 B T2w', se(1, 4000, 2000, 4000, 100), 0.601, 3)
chk('dmu-p01 ratio T2w', se(1, 4000, 2000, 4000, 100) / se(0.7, 600, 80, 4000, 100), 3.0, 1)
chk('dmu-p02 readout BW', 200 * 256, 51200, 0)
chk('dmu-p02 G mT/m', 51200 / (G * 0.24) * 1e3, 5.0, 1)
chk('dmu-p02 pixel phase mm', 240 / 192, 1.25, 2)
chk('dmu-p02 shift 3 T Hz', 3.5e-6 * G * 3, 447, 0)
chk('dmu-p02 shift 3 T pix', 3.5e-6 * G * 3 / 200, 2.2, 1)
chk('dmu-p02 slice mm', 1000 / (G * 0.010) * 1e3, 2.35, 2)
chk('dmu-p02 time s', 0.6 * 192 * 2, 230, 0)
chk('dmu-p02 TSE s', 0.6 * 192 * 2 / 8, 29, 0)
t1n = 1 / (1 / 1.0 + 4.0 * 0.3)
chk('dmu-p03 T1 ms', t1n * 1e3, 455, 0)
s0 = 1 - math.exp(-0.5 / 1.0); s1 = 1 - math.exp(-0.5 / t1n)
chk('dmu-p03 S before', s0, 0.393, 3); chk('dmu-p03 S after', s1, 0.667, 3)
chk('dmu-p03 enhancement %', (s1 - s0) / s0 * 100, 69.6, 1)

# ---------------------------------------------------------------- mrsafety, lesson
chk('S1 1 T in gauss -> 0.5 mT', 0.5e-3 * 1e4, 5, 0)
chk('S2 0.5 mT line (4 mT at 3 m)', 3.0 * (4 / 0.5) ** (1 / 3), 6.0, 1)
chk('S3 E at edge V/m', 0.15 / 2 * 20, 1.5, 1)
chk('S3 PNS 0.5 ms', 20 * (1 + 0.4 / 0.5), 36, 0); chk('S3 PNS 0.2 ms', 20 * (1 + 0.4 / 0.2), 60, 0)
chk('S4 SAR 160 W 80 kg', 160 / 80, 2.0, 1); chk('S4 SED 10 min', 2.0 * 600, 1200, 0)
chk('S4 dT 4 W/kg 15 min', 4 * 900 / 3600, 1.0, 1)
chk('S4 B1rms', 12 * math.sqrt(0.04), 2.4, 1)
chk('S5 30 T/m in G/cm', 30 * 100, 3000, 0)
chk('S6 0.5 mT line (2 mT at 4 m)', 4.0 * (2 / 0.5) ** (1 / 3), 6.35, 2)
chk('S6 field at 5.5 m', 2.0 * (4.0 / 5.5) ** 3, 0.77, 2)
rho_l, rho_g = 125.0, 101325 * 4.0026e-3 / (8.314462 * 293.15)
chk('S7 gas density', rho_g, 0.166, 3); chk('S7 expansion', rho_l / rho_g, 750, -1)
chk('S7 1500 L gas m3', 1500 * 751 / 1000, 1100, -2)
chk('S8 dose mL', 0.1 * 70 / 0.5, 14, 0)
chk('S9 gain', (3000 / 30) ** 2, 1e4, 0)
area = lambda d_cm: math.pi * (d_cm / 2) ** 2
chk('S9 cornea W/cm2', 1e-3 / area(0.1), 0.13, 2)
chk('S9 retina W/cm2', 1e-3 / area(20e-4), 320, -1)

# ---------------------------------------------------------------- mrsafety, bank
chk('dmu-017 E', 0.2 / 2 * 30, 3.0, 1)
chk('dmu-017 emf distractor', math.pi * 0.2 ** 2 * 30, 3.8, 1)
chk('dmu-017 r2 distractor', 0.2 ** 2 / 2 * 30, 0.6, 1)
chk('dmu-018 B1rms', 10 * math.sqrt(0.10), 3.2, 1)
chk('dmu-p04 SAR', 150 / 75, 2.0, 1); chk('dmu-p04 SED', 2.0 * 480, 960, 0)
chk('dmu-p04 dT', 960 / 3600, 0.27, 2); chk('dmu-p04 3 T SAR', 2.0 * 4, 8.0, 1)
chk('dmu-p04 flip x', math.sqrt(1 / 4), 0.5, 1); chk('dmu-p04 TR x2', 2.0 / 2, 1.0, 1)
chk('dmu-p05 r', 4.0 * (2.0 / 0.5) ** (1 / 3), 6.35, 2)
chk('dmu-p05 B at 5.5', 2.0 * (4.0 / 5.5) ** 3, 0.77, 2)
chk('dmu-p05 expansion', 125 / 0.1664, 751, 0)
chk('dmu-p05 gas m3', 1600 * (125 / 0.1664) / 1000, 1200, -1)
chk('dmu-p05 rooms', 1600 * (125 / 0.1664) / 1000 / 80, 15, 0)

# ---------------------------------------------------------------- usphysics, lesson
c = 1540.0
chk('U1 wavelength mm 5 MHz', c / 5e6 * 1e3, 0.308, 3)
chk('U1 us per cm', 2 * 0.01 / c * 1e6, 13, 0)
chk('U1 depth cm at 65 us', c * 65e-6 / 2 * 100, 5.0, 1)
R = lambda z1, z2: ((z2 - z1) / (z2 + z1)) ** 2
chk('U2 fat-muscle %', R(1.34, 1.70) * 100, 1.4, 1)
chk('U2 fat-muscle dB', 10 * math.log10(R(1.34, 1.70)), -18.5, 1)
chk('U2 liver-bone %', R(1.65, 7.8) * 100, 42, 0)
chk('U2 tissue-air %', R(1.65, 0.0004) * 100, 99.9, 1)
chk('U2 critical angle', math.degrees(math.asin(1540 / 3500)), 26, 0)
chk('U3 30 dB', 0.5 * 5 * 12, 30, 0); chk('U3 amplitude ratio', 10 ** (-30 / 20), 0.032, 3)
chk('U3 depth limit', 80 / (2 * 0.5 * 3.5), 23, 0)
chk('U4 thickness mm', 4000 / (2 * 5e6) * 1e3, 0.4, 1)
chk('U4 R no match %', R(33, 1.5) * 100, 83, 0)
chk('U4 match Z', math.sqrt(33 * 1.5), 7.0, 1)
chk('U4 match thickness mm', 2500 / 5e6 / 4 * 1e3, 0.125, 3)
lam3 = c / 3e6 * 1e3
chk('U5 lambda 3 MHz mm', lam3, 0.51, 2)
chk('U5 near field cm', 10 ** 2 / (4 * lam3) / 10, 4.9, 1)
chk('U5 divergence deg', math.degrees(math.asin(1.22 * lam3 / 10)), 3.6, 1)
chk('U5 axial mm', 2 * (c / 5e6 * 1e3) / 2, 0.31, 2)
chk('U5 lateral mm f4', 4 * c / 5e6 * 1e3, 1.2, 1)
prf = c / (2 * 0.15)
chk('U6 PRF max kHz', prf / 1e3, 5.1, 1); chk('U6 fps 128', prf / 128, 40, 0); chk('U6 fps 3 foci', prf / 384, 13, 0)
chk('U7 Doppler Hz', 2 * 5e6 * 0.5 * 0.5 / c, 1620, -1)
chk('U7 65 vs 60 deg %', (1 - math.cos(math.radians(65)) / math.cos(math.radians(60))) * 100, 15.5, 1)
chk('U7 vmax m/s', c * 4000 / (4 * 3e6 * 0.5), 1.03, 2)
chk('U8 speed error cm', 3 * 1540 / 1450, 3.19, 2); chk('U8 error mm', (3 * 1540 / 1450 - 3) * 10, 1.9, 1)
chk('U8 SWE 2 m/s kPa', 3 * 1000 * 2.0 ** 2 / 1e3, 12, 0); chk('U8 SWE 1 m/s kPa', 3 * 1000 * 1.0 / 1e3, 3, 0)
d6 = 0.3 * 5 * 4
chk('U9 derate dB', d6, 6, 0); chk('U9 I derated', 85 * 10 ** (-d6 / 10), 21, 0)
chk('U9 MI', 2.0 / math.sqrt(4), 1.0, 1); chk('U9 TIS', 42 * 5 / 210, 1.0, 1)

# ---------------------------------------------------------------- usphysics, bank
chk('dmu-026 depth cm', c * 104e-6 / 2 * 100, 8.0, 1)
chk('dmu-027 dB', 0.5 * 3 * 14, 21, 0); chk('dmu-027 intensity %', 10 ** (-2.1) * 100, 0.8, 1)
chk('dmu-028 fD Hz', 2 * 4e6 * 0.8 * 0.5 / c, 2080, -1)
chk('dmu-028 no cos', 2 * 4e6 * 0.8 / c, 4160, -1)
chk('dmu-028 no 2', 4e6 * 0.8 * 0.5 / c, 1039, 0)
chk('dmu-028 cos30', 2 * 4e6 * 0.8 * math.cos(math.radians(30)) / c, 3599, 0)
chk('dmu-029 MI', 1.8 / math.sqrt(3.2), 1.0, 1)
chk('dmu-029 /f', 1.8 / 3.2, 0.56, 2); chk('dmu-029 x f', 1.8 * 3.2, 5.8, 1)
chk('dmu-p06 thickness', 4000 / (2 * 5e6) * 1e3, 0.4, 1)
chk('dmu-p06 PZT wavelength mm', 4000 / 5e6 * 1e3, 0.8, 1)
chk('dmu-p06 R', R(33, 1.5), 0.83, 2)
chk('dmu-p06 Z match', math.sqrt(33 * 1.5), 7.0, 1)
lam = c / 5e6 * 1e3
chk('dmu-p06 near field cm', 12 ** 2 / (4 * lam) / 10, 11.7, 1)
chk('dmu-p06 axial', 2 * lam / 2, 0.31, 2)
chk('dmu-p06 lateral', lam * 36 / 12, 0.92, 2)
chk('dmu-p07 PRF max kHz', c / (2 * 0.12) / 1e3, 6.4, 1)
chk('dmu-p07 round trip us', 2 * 0.12 / c * 1e6, 156, 0)
chk('dmu-p07 fps', c / (2 * 0.12) / 200, 32, 0)
chk('dmu-p07 vmax', c * 5000 / (4 * 3e6 * 0.5), 1.28, 2)
fd = 2 * 3e6 * 1.6 * 0.5 / c
chk('dmu-p07 fD Hz', fd, 3117, 0); chk('dmu-p07 aliased', fd - 5000, -1883, 0)
chk('dmu-p07 70 deg fD', 2 * 3e6 * 1.6 * math.cos(math.radians(70)) / c, 2132, 0)
chk('dmu-p07 PRF needed', 2 * fd, 6234, 0)
chk('dmu-p08 derate dB', 0.3 * 5 * 4.0, 6.0, 1)
ispta = 85 * 10 ** (-0.6)
chk('dmu-p08 intensity factor', 10 ** -0.6, 0.251, 3); chk('dmu-p08 ISPTA.3', ispta, 21.4, 1)
chk('dmu-p08 pressure factor', 10 ** (-6 / 20), 0.501, 3)
pr3 = 2.6 * 10 ** (-6 / 20)
chk('dmu-p08 pr.3', pr3, 1.30, 2); chk('dmu-p08 MI', pr3 / math.sqrt(5), 0.58, 2)
chk('dmu-p08 TIS', 60 * 5 / 210, 1.43, 2)
chk('dmu-p08 ISPTA.3 / 94 %', ispta / 94 * 100, 23, 0)  # share of the fetal and other level (Table 3)
chk('dmu-p08 ISPTA.3 / 17', ispta / 17, 1.26, 2)
chk('dmu-p08 excess dB over 17', 10 * math.log10(ispta / 17), 1.0, 1)
chk('dmu-p08 ISPTA.3 / 430 %', ispta / 430 * 100, 5, 0)

# ---------------------------------------------------------------- added sections and corrected items
chk('speckle SNR sqrt(pi/(4-pi))', math.sqrt(math.pi / (4 - math.pi)), 1.91, 2)
chk('QA wire error %', (10.3 - 10.0) / 10.0 * 100, 3, 0)
chk('low field fat shift 0.2 T Hz', 3.5e-6 * G * 0.2, 30, 0)
chk('low field fat shift 0.5 T Hz', 3.5e-6 * G * 0.5, 75, 0)
chk('7 T RF wavelength in tissue cm (eps_r 50)', 3e8 / (G * 7) / math.sqrt(50) * 100, 14, 0)
pr3b = 2.6 * 10 ** (-6 / 20)
chk('dmu-p08 MI / 0.23', pr3b / math.sqrt(5) / 0.23, 2.5, 1)
red = 20 * math.log10(pr3b / math.sqrt(5) / 0.23)
chk('dmu-p08 reduction dB for MI 0.23', red, 8.1, 1)
chk('dmu-p08 intensity after reduction', 85 * 10 ** -0.6 * 10 ** (-red / 10), 3.3, 1)

print('FAILURES:', bad)
sys.exit(1 if bad else 0)
